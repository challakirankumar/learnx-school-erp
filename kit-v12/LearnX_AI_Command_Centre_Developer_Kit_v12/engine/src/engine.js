// The Command Centre engine. Interpretation (LLM) produces { function, args }; everything below is deterministic code.
// Every run ends in a true state (SUCCEEDED / FAILED / CANCELLED / EXPIRED / AWAITING_APPROVER) — never stuck "Pending".
import { CCError, validate, uuid, envelope, makeClock, sha256 } from './core.js';
import { createModules } from './modules.js';
import { createAdapters } from './adapters.js';
import { createConnectors } from './connectors.js';
import { createLedger, applyPatch } from './ledger.js';
import { capabilityProfile, preflight, assertPreflight, approvalFor } from './access.js';
import { resolveScope } from './resolve.js';
import { USERS, SCHOOL_POLICY, CAMPUSES } from './fixtures.js';
import DEFINITIONS from './registry.data.js';
import { renderOutput, renderWorkOrder } from './outputs.js';
import { createVault } from './docs/vault.js';
import { specFromRun, SCHOOLS } from './docs/spec.js';
import { FORMAT_ALIASES } from './docs/render.js';

/** Registry from definitions (bundled from kit/registry/*.json). Invalid definitions fail at start-up. */
export function loadRegistry(defs = DEFINITIONS) {
  const fns = new Map();
  for (const d of defs) {
    for (const k of ['name', 'version', 'module', 'action_class', 'connector', 'permission', 'scope', 'input_schema']) if (!d[k]) throw new Error(`${d.name ?? '?'}: missing ${k}`);
    if (d.input_schema.additionalProperties !== false) throw new Error(`${d.name}: input_schema must be strict (additionalProperties false)`);
    for (const f of d.preview?.editable ?? []) if (!(f in (d.input_schema.properties ?? {}))) throw new Error(`${d.name}: editable field ${f} is not in the input schema`);
    fns.set(d.name, d);
  }
  return { get: n => { const f = fns.get(n); if (!f) throw new CCError('CC-NOT-ENABLED', `Unknown command ${n}`); return f; }, list: () => [...fns.values()] };
}

export function createEngine({ start = '2026-11-17T15:29:00Z', policy = {}, definitions, liveClock = false, store = null, verifyOtp = null, vaultSecret = null } = {}) {
  const clock = makeClock(start, { live: liveClock });
  const pol = { ...SCHOOL_POLICY, ...policy };
  const modules = createModules();
  const adapters = createAdapters(modules);
  const connectors = createConnectors(modules);
  const registry = loadRegistry(definitions);
  const ledger = createLedger(clock, { onChange: id => store?.markDirty(id) });
  /** OTP gate: demo codes by default; with sign-in on, the approver's authenticator code (see auth.js). */
  const otpOk = async (user, code) => verifyOtp ? verifyOtp(user, code) : code === user.otp;
  const idem = new Map();          // Idempotency-Key → result
  const notifications = [];
  const approvalTokens = new Map();
  connectors.runContractTests(clock.iso());
  // Edition 10 · Document Vault: every answer and every completed piece of work is filed as a structured document.
  const vault = createVault({ clock, secret: vaultSecret ?? 'learnx-demo-vault-key' }); modules.vault = vault;
  /** Step-up for sensitive actions. CONFIRM (default): a typed confirmation + reason, no OTP needed. AUTHENTICATOR: the
   *  approver's authenticator code. SMS_OTP: a code by SMS — and if SMS is not connected, it falls back to CONFIRM, so
   *  work is never blocked by an OTP that cannot be delivered. Set by the Super Admin (Settings → Approvals). */
  const stepUp = () => { const m = pol.stepUp ?? 'CONFIRM'; return m === 'SMS_OTP' && connectors.status('comms.sms') !== 'GREEN' ? 'CONFIRM' : m; };
  async function stepUpOk(user, { otp, confirm }, what = 'this') {
    const m = stepUp();
    if (m === 'CONFIRM') {
      if (confirm === true || confirm === 'true') return { method: 'CONFIRM' };
      if (otp) { if (await otpOk(user, otp)) return { method: 'OTP' }; throw new CCError('CC-PERMISSION', 'That code is not correct. You can also just tick “I confirm”.'); }
      throw new CCError('CC-CONFIRM-REQUIRED', `Please confirm ${what}: tick “I confirm” (and add a short reason for the audit trail).`);
    }
    if (!otp) throw new CCError('CC-OTP-REQUIRED', m === 'AUTHENTICATOR' ? 'Enter the 6-digit code from your authenticator app.' : 'Enter the OTP sent to your phone.');
    if (!(await otpOk(user, otp))) throw new CCError('CC-PERMISSION', 'That code is not correct.');
    return { method: m };
  }
  const schoolFor = run => { const ids = run.scope?.campusIds ?? []; if (ids.length && ids.every(c => c === 'ngb')) { const sc = modules.db.rc.school; return { ...SCHOOLS.ngb, name: sc.name, lines: [sc.address, sc.motto ? `“${sc.motto}”` : null].filter(Boolean), theme: sc.theme ?? SCHOOLS.ngb.theme, logo: sc.logo ?? null }; } return SCHOOLS.bnr; };
  const docCtx = run => ({ nameOf: id => userById(id)?.name ?? id, proof: ledger.verify(run.id), now: clock.iso(), campuses: CAMPUSES, school: schoolFor(run) });
  const specOf = run => specFromRun(run, docCtx(run));
  /** File the run's document (idempotent per run + state). Returns the vault entry, or null when there is nothing to file. */
  function fileDoc(run, origin = 'auto') {
    const spec = specOf(run); if (!spec) return null;
    const final = run.status === 'SUCCEEDED' || run.status === 'UNDONE';
    const d = vault.file(spec, { run, origin, version: final || run.answer ? 0 : run.previews.length });
    if (!run.docs?.includes(d.id)) { (run.docs ??= []).push(d.id); ledger.append(run.id, 'DOCUMENT_FILED', { document: d.doc_no, kind: d.kind, status: d.status, sha256: d.sha256 }); }
    return d;
  }
  const docView = d => d && ({ ...vault.summary(d), links: vault.links(d.id) });

  const userById = id => Object.values(USERS).find(u => u.id === id);
  const stats = user => () => ({
    awaitingMe: [...ledger.runs.values()].filter(r => r.status === 'AWAITING_APPROVER' && r.approval?.approver?.id === user.id).length,
    red: Object.entries(connectors.board()).filter(([, v]) => v.status !== 'GREEN').map(([k]) => k),
  });
  const ctxFor = (run, user = userById(run.userId)) => ({ clock, scope: run.scope, user, utterance: run.utterance ?? '', capabilities: () => api.capabilities(user), stats: stats(user) });

  function buildPreview(run, user, source = 'SYSTEM', diff = null, edits = null) {
    const fn = registry.get(run.fn); const ad = adapters[run.fn];
    if (edits) run.resolved = ad.applyEdits ? ad.applyEdits(run.resolved, edits, ctxFor(run)) : { ...run.resolved, ...edits };
    const { model, checks } = ad.preview(run.resolved, ctxFor(run));
    const p = ledger.addPreview(run, model, checks, source, diff);
    run.approval = approvalFor(fn, user, pol, model);      // re-evaluated on the real preview (amount, recipients)
    return p;
  }

  async function execute(run, user, key) {
    if (key && idem.has(key)) return idem.get(key);
    const fn = registry.get(run.fn); const ad = adapters[run.fn];
    const writesBefore = modules.db.writes;
    ledger.transition(run, 'EXECUTING');
    try {
      assertPreflight(preflight(user, fn, connectors, pol));                        // checked again before execution
      const live = ad.preview(run.resolved, ctxFor(run));                           // re-validate on live data
      if (sha256(live.model) !== ledger.current(run).sha256) {
        ledger.transition(run, 'PREPARING', { reason: 'STALE' });
        const p = ledger.addPreview(run, live.model, live.checks, 'REFRESH');
        ledger.transition(run, 'PREVIEW_READY');
        throw new CCError('CC-STALE', 'The data changed since your preview. Here is the updated one.', { detail: `New preview v${p.version}` });
      }
      if (!live.checks.valid) throw new CCError('CC-VALIDATION', live.checks.errors.join('; '));
      const res = ad.execute(run.resolved, ctxFor(run), live.model);
      ledger.provenanceWrite(run, res.records, run.fn === 'update_transaction' ? 'UPDATED' : ['send_fee_reminders', 'generate_document'].includes(run.fn) ? 'SENT' : 'CREATED');
      run.result = res;
      const verified = ad.verify(res, ctxFor(run), run.resolved);
      ledger.append(run.id, 'EXECUTED', { records: res.records, effects: res.effects, verified });
      run.result.verified = verified;
      ledger.transition(run, 'SUCCEEDED', { verified });
      notifications.push({ to: run.userId, type: 'DONE', run: run.runNo, text: res.effects?.[0], at: clock.iso() });
      let doc = null; try { doc = fileDoc(run, 'completed-work'); } catch { /* a document problem never undoes saved work */ }
      const out = { run: summary(run), result: { ...res, verified, label: 'Generated by LearnX AI Command Centre', undo: !!ad.undo }, document: docView(doc) };
      if (key) idem.set(key, out);
      return out;
    } catch (e) {
      if (e.code === 'CC-STALE') throw e;
      const nothingWritten = modules.db.writes === writesBefore;                     // checked, not assumed
      const err = e instanceof CCError ? e : new CCError('CC-INTERNAL', 'Something went wrong on our side.');
      ledger.transition(run, 'FAILED', { code: err.code, nothingWritten });
      ledger.append(run.id, 'FAILED', { code: err.code, message: err.message, nothingWritten });
      err.extra.nothingWritten = nothingWritten; throw err;
    }
  }
  const api = {
    clock, policy: pol, modules, registry, connectors, ledger, notifications,
    user: key => USERS[key], userById, store,
    /** Everything outside the ledger that must survive a restart (reference kit: stand-in module data + engine extras). */
    snapshot: () => ({ modules: modules.db, engine: { notifications, idem: [...idem], approvalTokens: [...approvalTokens], policy: { stepUp: pol.stepUp ?? 'CONFIRM', dualControl: pol.dualControl } } }),
    async persist() { if (store) await store.flush(api); },
    async restore() {
      if (!store) return { runs: 0 };
      const { runs, proofs, docs } = await store.load(); ledger.restore(runs, proofs);
      if (docs.modules) for (const [k, v] of Object.entries(docs.modules)) { const cur = modules.db[k]; if (cur && typeof cur === 'object' && !Array.isArray(cur) && ['ops', 'rc'].includes(k)) Object.assign(cur, v); else modules.db[k] = v; }
      if (docs.engine?.policy) Object.assign(pol, docs.engine.policy);
      if (store.loadDocuments) vault.restore(await store.loadDocuments());
      if (docs.engine) { notifications.splice(0, notifications.length, ...docs.engine.notifications); idem.clear(); for (const [k, v] of docs.engine.idem) idem.set(k, v); approvalTokens.clear(); for (const [k, v] of docs.engine.approvalTokens) approvalTokens.set(k, v); }
      return { runs: runs.length, proof_events: proofs.length, modules: Object.keys(docs) };
    },
    capabilities: user => capabilityProfile(user, registry, connectors, pol),

    /** Start a run from an interpreted intent. READ answers instantly; others return a plan for Gate 1. */
    async start(user, { fn: name, args, campus = 'ALL', utterance = '', channel = 'api', client = null, sources = null, intake = null }) {
      const fn = registry.get(name);
      const pf = preflight(user, fn, connectors, pol); assertPreflight(pf);
      const errs = validate(fn.input_schema, args);
      if (errs.length) throw new CCError('CC-VALIDATION', errs.join('; '));
      const scope = resolveScope(fn, campus, user);
      const run = ledger.create(user, fn, args, scope, utterance, { channel, client });
      run.preflight = pf; run.channel = channel; run.client = client; run.intake = intake;
      run.sources = sources ?? Object.fromEntries(Object.keys(args).map(k => [k, channel === 'mcp' ? 'agent' : 'typed']));
      const ad = adapters[name];
      try { run.resolved = ad.resolve ? ad.resolve(args, { ...ctxFor(run, user), scope }) : args; }
      catch (e) { ledger.transition(run, 'FAILED', { code: e.code ?? 'CC-INTERNAL', nothingWritten: true }); e.extra = { ...(e.extra ?? {}), nothingWritten: true }; e.run = run; throw e; }
      if (run.resolved.campus_id && !scope.campusId) run.scope = { ...scope, campusId: run.resolved.campus_id };
      ledger.transition(run, 'INTERPRETED');
      if (fn.action_class === 'READ' && !pol.readRequiresPlan) {
        ledger.transition(run, 'EXECUTING');
        try {
          const answer = ad.read(run.resolved, ctxFor(run, user));
          run.answer = answer;
          ledger.append(run.id, 'ANSWERED', { headline: answer.headline, lineage: answer.lineage });
          ledger.transition(run, 'SUCCEEDED', { kind: 'ANSWER' });
          let doc = null; if (!['BRIEFING', 'CAPABILITIES'].includes(answer.kind) && (answer.table?.length || answer.spec || answer.receipt)) { try { doc = fileDoc(run, 'answer'); } catch { /* answer still shown */ } }
          return { run: summary(run), preflight: pf, answer, document: docView(doc) };
        } catch (e) { ledger.transition(run, 'FAILED', { code: e.code ?? 'CC-INTERNAL', nothingWritten: true }); throw e; }
      }
      ledger.transition(run, 'PLAN_PROPOSED', { approval: pf.approval?.gates });
      run.approval = pf.approval;
      return { run: summary(run), preflight: pf,
        plan: { steps: [{ seq: 1, function: `${fn.name}@${fn.version}`, module: fn.module, target: run.resolved.label ?? run.resolved.grade_label ?? null }],
          checks: { permission: 'ok', approval: run.approval.gates, approver: run.approval.approver ?? null }, actions: ['plan/approve', 'plan/reject'] } };
    },

    approvePlan(user, runId, { via = null } = {}) {
      const run = ledger.get(runId); own(run, user);
      ledger.approve(run, 'PLAN', user, via ? { via } : {}); ledger.transition(run, 'PREPARING');
      const p = buildPreview(run, user); ledger.transition(run, 'PREVIEW_READY');
      return { run: summary(run), preview: p, approval: run.approval };
    },
    rejectPlan(user, runId) { const run = ledger.get(runId); own(run, user); ledger.transition(run, 'CANCELLED', { by: user.id }); return { run: summary(run) }; },

    /** Edit by click / text / voice → structured patch → re-validate → new version with diff. */
    editPreview(user, runId, ops, source = 'TEXT') {
      const run = ledger.get(runId); own(run, user);
      if (!['PREVIEW_READY', 'AWAITING_APPROVER'].includes(run.status)) throw new CCError('CC-BAD-STATE', 'Nothing to edit right now.');
      const fn = registry.get(run.fn);
      const patch = applyPatch(fn, ledger.current(run).model, ops);
      const wasAwaiting = run.status === 'AWAITING_APPROVER';
      ledger.transition(run, 'PREPARING', { edit: patch.summary });
      for (const d of patch.diff) run.sources[d.field] = `edited (${String(source).toLowerCase()})`;
      const p = buildPreview(run, user, source, patch.diff, Object.fromEntries(patch.diff.map(d => [d.field, d.to])));
      ledger.transition(run, 'PREVIEW_READY');
      if (wasAwaiting && patch.material) ledger.append(run.id, 'APPROVAL_RESET', { reason: 'material change', summary: patch.summary });
      return { run: summary(run), preview: p, change: patch.summary, material: patch.material, approvalReset: wasAwaiting && patch.material };
    },

    /** Gate 2 (and OTP for Super Admin sensitive actions). Routes to an approver when required. */
    async approvePreview(user, runId, { sha256, idempotencyKey, otp, reason, confirm, via = null } = {}) {
      if (idempotencyKey && idem.has(idempotencyKey)) return idem.get(idempotencyKey);
      const run = ledger.get(runId); own(run, user);
      if (run.status !== 'PREVIEW_READY') throw new CCError('CC-BAD-STATE', `Run is ${run.status}`);
      const cur = ledger.current(run);
      if (clock.now().getTime() > cur.expiresAt) { ledger.transition(run, 'EXPIRED'); throw new CCError('CC-EXPIRED', 'This preview expired for safety. Refresh it?'); }
      if (sha256 && sha256 !== cur.sha256) throw new CCError('CC-STALE', 'You approved an older version of the preview.');
      const gates = run.approval.gates;
      let su = null;
      if (gates.includes('OTP')) su = await stepUpOk(user, { otp, confirm }, user.roles.includes('VISITOR') ? 'your details' : 'this action');   // checked before anything is recorded
      ledger.approve(run, 'PREVIEW', user, { preview_sha256: cur.sha256, version: cur.version, ...(via ? { via } : {}) });
      if (gates.includes('OTP')) ledger.approve(run, su.method === 'CONFIRM' ? 'CONFIRM_SELF' : 'OTP_SELF', user, { reason: reason ?? null, method: su.method,
        note: user.roles.includes('VISITOR') ? (su.method === 'CONFIRM' ? 'Visitor confirmed the details (phone not verified by OTP)' : 'Phone verified by OTP') : `Self-approved by ${user.roles[0].split('_').map(w => w[0] + w.slice(1).toLowerCase()).join(' ')} with ${su.method === 'CONFIRM' ? 'typed confirmation' : 'OTP'}`, ...(via ? { via } : {}) });
      if (gates.includes('APPROVER')) {
        ledger.transition(run, 'AWAITING_APPROVER', { approver: run.approval.approver });
        notifications.push({ to: run.approval.approver.id, type: 'APPROVAL_REQUEST', run: run.runNo, at: clock.iso() });
        notifications.push({ to: user.id, type: 'SUBMITTED', run: run.runNo, approver: run.approval.approver.name, at: clock.iso() });
        const out = { run: summary(run), waitingFor: run.approval.approver };
        if (idempotencyKey) idem.set(idempotencyKey, out);
        return out;
      }
      return execute(run, user, idempotencyKey);
    },

    /** Gate 3: maker-checker. The requester can never approve their own run here. */
    async approverDecision(approver, runId, { decision, comment, otp, confirm } = {}) {
      const run = ledger.get(runId);
      if (run.status !== 'AWAITING_APPROVER') throw new CCError('CC-BAD-STATE', `Run is ${run.status}`);
      if (approver.id === run.userId) throw new CCError('CC-SELF-APPROVAL', 'You cannot approve your own request.');
      const ok = approver.roles.includes(run.approval.approverRole) || approver.roles.includes('SUPER_ADMIN');
      if (!ok) throw new CCError('CC-PERMISSION', 'Only the assigned approver can decide this request.');
      if (decision === 'REJECT') { ledger.approve(run, 'APPROVER', approver, { decision, comment }); ledger.transition(run, 'CANCELLED', { by: approver.id, comment }); notifications.push({ to: run.userId, type: 'REJECTED', run: run.runNo, comment }); return { run: summary(run) }; }
      const su = run.module === 'finance' ? await stepUpOk(approver, { otp, confirm }, 'this money action') : null;
      ledger.approve(run, 'APPROVER', approver, { decision: 'APPROVED', comment, ...(su ? { method: su.method } : {}) });
      notifications.push({ to: run.userId, type: 'APPROVED', run: run.runNo, by: approver.name });
      return execute(run, approver.id === run.userId ? approver : USERS_BY_ID(run.userId), `${run.id}:approver`);
    },

    /** Undo / reverse a completed run through the module (reversal entry, recall…). Leaves proof. */
    undo(user, runId) {
      const run = ledger.get(runId); own(run, user);
      if (run.status !== 'SUCCEEDED' || !adapters[run.fn].undo) throw new CCError('CC-BAD-STATE', 'This run cannot be undone here.');
      const r = adapters[run.fn].undo(run.result, run.resolved, ctxFor(run, user));
      ledger.append(run.id, 'UNDO', r); ledger.transition(run, 'UNDONE', { by: user.id });
      try { fileDoc(run, 'void'); } catch { /* ignore */ }
      return { run: summary(run), effects: r.effects };
    },
    runDetail: runId => detail(ledger.get(runId)),
    /** Edition 12: a READ answer without creating a run (MCP resources). Same permission check as a run. */
    answerFor(user, name, args = {}) { if (!api.capabilities(user).tools.includes(name)) throw new CCError('CC-PERMISSION', `${name} is not available to you.`); const fn = registry.get(name); if (fn.action_class !== 'READ') throw new CCError('CC-VALIDATION', `${name} is not a question`);
      return adapters[name].read(args, { clock, scope: { campusIds: user.campusIds, aggregate: true }, user, utterance: '', capabilities: () => api.capabilities(user), stats: stats(user) }); },
    vault,
    // ── Edition 10 · documents & exports ──
    /** The document for a run as it stands now (draft while previewing, final when done), filed in the vault. */
    document(runId) { const run = ledger.get(runId); const d = fileDoc(run, 'on-demand'); if (!d) throw new CCError('CC-VALIDATION', 'This run has no document yet.'); return { document: docView(d), spec: d.spec }; },
    /** Render a run's document straight to a file (authenticated download). */
    exportRun(runId, format) { const f = FORMAT_ALIASES[String(format).toLowerCase()]; if (!f) throw new CCError('CC-VALIDATION', `I can export PDF, Excel, CSV or a print view; "${format}" isn't one of them.`); const run = ledger.get(runId); const d = fileDoc(run, 'export'); if (!d) throw new CCError('CC-VALIDATION', 'There is nothing to export for this run yet.'); ledger.append(run.id, 'EXPORTED', { document: d.doc_no, format: f }); return vault.render(d.id, f); },
    documents: (user, q = {}) => vault.list(user, { q: q.q, kind: q.kind, limit: Number(q.limit ?? 50), all: user.roles.includes('SUPER_ADMIN') }),
    documentById(user, id) { const d = vault.get(id); if (d.user_id !== user.id && !user.roles.some(r => ['SUPER_ADMIN', 'PRINCIPAL'].includes(r)) && !d.campus_ids.some(c => user.campusIds.includes(c) && user.roles.includes('ACCOUNTANT'))) throw new CCError('CC-PERMISSION', 'This document belongs to someone else.'); return { document: docView(d), spec: d.spec }; },
    documentFile(user, id, format) { api.documentById(user, id); const f = FORMAT_ALIASES[String(format).toLowerCase()]; if (!f) throw new CCError('CC-VALIDATION', `Unknown format ${format}`); return vault.render(vault.get(id).id, f); },
    /** Public, signed download (new tab, phone, email link): the token is the permission. */
    download: (id, format, q) => vault.open(id, FORMAT_ALIASES[String(format).toLowerCase()] ?? format, q),
    // ── Edition 10 · approval settings (Super Admin) ──
    settings: () => ({ stepUp: pol.stepUp ?? 'CONFIRM', effective: stepUp(), sms_connected: connectors.status('comms.sms') === 'GREEN', options: [
      { value: 'CONFIRM', label: 'Typed confirmation + reason', note: 'No OTP needed. Recommended until SMS or authenticator codes are set up.' },
      { value: 'AUTHENTICATOR', label: 'Authenticator app code', note: 'Google / Microsoft Authenticator, Authy. Works offline; set up at first sign-in.' },
      { value: 'SMS_OTP', label: 'OTP by SMS', note: 'Needs the SMS gateway. If it is not connected, approvals fall back to typed confirmation.' }], dualControl: pol.dualControl }),
    updateSettings(user, { stepUp: m, dualControl } = {}) {
      if (!user.roles.includes('SUPER_ADMIN')) throw new CCError('CC-PERMISSION', 'Only the Super Admin can change approval settings.');
      if (m && !['CONFIRM', 'AUTHENTICATOR', 'SMS_OTP'].includes(m)) throw new CCError('CC-VALIDATION', 'Choose CONFIRM, AUTHENTICATOR or SMS_OTP.');
      if (m) pol.stepUp = m; if (Array.isArray(dualControl)) pol.dualControl = dualControl.filter(n => { try { return !!registry.get(n); } catch { return false; } });
      notifications.push({ to: user.id, type: 'SETTINGS', text: `Approvals now use: ${pol.stepUp}`, at: clock.iso() });
      return api.settings();
    },
    runs(user) { const all = user.roles.some(r => ['SUPER_ADMIN', 'PRINCIPAL'].includes(r)); return [...ledger.runs.values()].filter(r => all || r.userId === user.id).reverse().map(r => ({ ...summary(r), at: r.history[0].at, utterance: r.utterance, by: userById(r.userId)?.name, channel: r.channel ?? 'api', client: r.client?.name ?? null, label: r.resolved?.label ?? null, proof_ok: ledger.verify(r.id).ok })); },
    inbox(user) { return [...ledger.runs.values()].filter(r => r.status === 'AWAITING_APPROVER' && (r.approval?.approver?.id === user.id)).map(r => detail(r)); },
    notificationsFor: user => notifications.filter(n => n.to === user.id).slice(-20).reverse(),
    output(runId, format, query = {}) { const r = ledger.get(runId); r._proof = ledger.proofs.get(r.id); if (format === 'html' && adapters[r.fn].print && (r.result || r.previews.length)) return { contentType: 'text/html; charset=utf-8', filename: `${r.runNo}-${r.fn}.html`, body: adapters[r.fn].print(r) };
      if (['pdf', 'xlsx', 'excel', 'csv', 'xls'].includes(format)) return api.exportRun(runId, format === 'xls' ? 'xlsx' : format);
      if (format === 'html' && r.previews.at(-1)?.model?.type !== 'document' && !adapters[r.fn].print) return api.exportRun(runId, 'html');
      if (['reportcards', 'broadsheet', 'broadsheet_csv'].includes(format)) { const o = adapters[r.fn].output?.(r, format, query); if (!o) throw new CCError('CC-VALIDATION', 'This run has no report cards to print.'); return o; } if (format === 'workorder') return renderWorkOrder(detail(r), { users: Object.fromEntries(Object.values(USERS).map(u => [u.name, u])), campuses: CAMPUSES }); return renderOutput(r, format, { proof: ledger.verify(r.id), user: userById(r.userId), campuses: CAMPUSES }); },
    /** One-time approval links for humans (MCP URL elicitation, WhatsApp/SMS deep links). The AI never holds the OTP. */
    issueApprovalToken(user, runId, kind = 'preview') {
      const run = ledger.get(runId);
      const t = uuid().replace(/-/g, '');
      approvalTokens.set(t, { runId, userId: user.id, kind, expiresAt: clock.now().getTime() + pol.previewTtlMs, used: false });
      ledger.append(runId, 'APPROVAL_LINK_ISSUED', { kind, for: user.id });
      return t;
    },
    approvalByToken(t) {
      const a = approvalTokens.get(t);
      if (!a || a.used || clock.now().getTime() > a.expiresAt) throw new CCError('CC-EXPIRED', 'This approval link has expired or was already used. Ask for a fresh one.');
      const u = userById(a.userId);
      return { kind: a.kind, user: { name: u.name, roles: u.roles }, run: detail(ledger.get(a.runId)), step_up: stepUp() };
    },
    async decideByToken(t, { decision, otp, reason, comment, confirm }) {
      const a = approvalTokens.get(t);
      if (!a || a.used || clock.now().getTime() > a.expiresAt) throw new CCError('CC-EXPIRED', 'This approval link has expired or was already used. Ask for a fresh one.');
      const u = userById(a.userId); const run = ledger.get(a.runId);
      let out;
      if (decision === 'DECLINE') { out = a.kind === 'approver' ? await api.approverDecision(u, run.id, { decision: 'REJECT', comment }) : api.cancel(u, run.id); }
      else if (a.kind === 'approver') out = await api.approverDecision(u, run.id, { decision: 'APPROVE', otp, comment, confirm });
      else out = await api.approvePreview(u, run.id, { sha256: ledger.current(run).sha256, otp, reason, confirm, idempotencyKey: `${run.id}:link:${t.slice(0, 8)}`, via: 'approval-link' });
      a.used = true;
      return out;
    },
    cancel(user, runId) { const run = ledger.get(runId); own(run, user); ledger.transition(run, 'CANCELLED', { by: user.id }); return { run: summary(run) }; },

    /** Reconciler: no run stays stuck. EXECUTING/PREPARING > 5 min → FAILED with reason and proof. */
    reconcile() {
      const now = clock.now().getTime(); const fixed = [];
      for (const r of ledger.runs.values()) if (['EXECUTING', 'PREPARING', 'RECEIVED'].includes(r.status) && now - r.updatedAt > pol.stuckRunMs) {
        r.status = 'FAILED'; r.history.push({ status: 'FAILED', at: clock.iso(), reason: 'RECONCILED_STUCK' });
        ledger.append(r.id, 'RECONCILED', { reason: 'stuck > 5 min', nothingWritten: true }); fixed.push(r.runNo);
      }
      return fixed;
    },

    envelope,
    proof: runId => ({ events: ledger.proofs.get(runId) ?? [], verify: ledger.verify(runId) }),
  };
  function USERS_BY_ID(id) { return Object.values(USERS).find(u => u.id === id); }
  function own(run, user) { if (run.userId !== user.id) throw new CCError('CC-PERMISSION', 'This run belongs to someone else.'); }
  /** Live trace: the same stages the user sees in the trace pane, derived from run history + proof. */
  function trace(run) {
    const h = s => run.history.find(x => x.status === s)?.at ?? null;
    const failed = run.status === 'FAILED'; const p = ledger.current(run);
    const isRead = run.actionClass === 'READ';
    const u = userById(run.userId);
    const st = [
      { stage: 'Understood', at: h('RECEIVED'), detail: `${run.fn}@${run.fnVersion} · ${run.module}` },
      { stage: 'Checked you', at: h('INTERPRETED'), detail: `${u?.roles.join(', ')} · ${run.preflight?.outcome ?? ''}${run.approval?.gates?.length ? ' · gates ' + run.approval.gates.join(' → ') : ' · no approval needed'}` },
      { stage: 'Gathered data', at: h('INTERPRETED'), detail: run.answer?.lineage ? `${run.answer.lineage.source}` : run.resolved?.label ?? Object.entries(run.resolved ?? {}).filter(([k]) => /_name|_label/.test(k)).map(([, v]) => v).join(' · ') },
      { stage: 'Checked data', at: isRead ? h('EXECUTING') : p?.at ?? null, detail: isRead ? 'Read-only · numbers from module reports' : p ? (p.checks.valid ? 'Valid' : 'Problems: ' + p.checks.errors.join('; ')) + (p.checks.duplicate ? ' · possible duplicate' : '') : '' },
      { stage: isRead ? 'Built answer' : 'Built preview', at: isRead ? h('SUCCEEDED') : p?.at ?? null, detail: isRead ? run.answer?.headline?.display ?? '' : p ? `v${p.version} · ${p.sha256.slice(0, 10)}…` : '' },
      ...(isRead ? [] : [
        { stage: 'Approvals', at: run.approvals.at(-1)?.at ?? null, detail: run.approvals.map(a => `${a.gate} by ${userById(a.user)?.name}`).join(' · ') || (run.approval?.gates ?? []).join(' → ') },
        { stage: 'Saving', at: h('EXECUTING'), detail: run.result ? run.result.records.map(r => r.label).join(', ') : '' },
        { stage: 'Verified', at: run.history.find(x => x.status === 'SUCCEEDED')?.verified ? h('SUCCEEDED') : null, detail: run.history.find(x => x.status === 'SUCCEEDED')?.verified ? 'Post-conditions checked' : '' },
        { stage: 'Delivered', at: h('SUCCEEDED'), detail: run.result?.effects?.join(' · ') ?? '' },
      ]),
    ];
    let active = st.findIndex(x => !x.at);
    return st.map((x, i) => ({ ...x, state: x.at ? 'done' : failed && i === active ? 'failed' : i === active && !['CANCELLED', 'EXPIRED', 'UNDONE'].includes(run.status) ? 'active' : 'pending' }));
  }
  function detail(run) {
    const def = registry.get(run.fn);
    return { ...summary(run), channel: run.channel ?? 'api', client: run.client ?? null, sources: run.sources ?? {}, intake: run.intake ?? null, utterance: run.utterance, args: run.args, label: run.resolved?.label ?? null, description: def.description, fields: def.preview ?? { editable: [], locked: [], material: [] }, module: run.module, by: userById(run.userId)?.name, at: run.history[0].at,
      preflight: run.preflight ?? null, approval: run.approval ?? null, history: run.history, approvals: run.approvals.map(a => ({ ...a, name: userById(a.user)?.name })),
      preview: ledger.current(run) ?? null, versions: run.previews.map(p => ({ version: p.version, source: p.source, diff: p.diff, at: p.at, sha256: p.sha256 })),
      answer: run.answer ?? null, result: run.result ? { ...run.result, label: 'Generated by LearnX AI Command Centre', undo: !!adapters[run.fn].undo && run.status === 'SUCCEEDED' } : null,
      trace: trace(run), proof: ledger.verify(run.id), document: run.docs?.length ? docView(vault.get(run.docs.at(-1))) : null, step_up: run.approval?.gates?.includes('OTP') ? stepUp() : null };
  }
  function summary(run) { return { id: run.id, run_no: run.runNo, function: run.fn, status: run.status, action_class: run.actionClass, scope: run.scope }; }
  function pick(o, keys) { return Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k))); }
  return api;
}
export { uuid };
