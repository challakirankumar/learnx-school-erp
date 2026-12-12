// Conversation layer: turns what the user says into engine calls, and engine results into cards the Canvas renders.
// It keeps context ("them" = last result set), asks only for missing REQUIRED fields (with tappable options),
// chains a read before a write when needed ("remind class 8 parents" = find Class 8 dues → reminders), and turns
// every engine error into something the user can act on (did-you-mean, which campus, who can do it).
import { CCError, envelope } from './core.js';
import { parseAmount, parseDateRange } from './interpreter.js';
import { smallTalk, splitCommandFollowUp, didYouMean, tidy, cancelIntent, goAheadIntent, isPureFollowUp, splitCommands, refineFollowUp, resolveDayWords } from './understand.js';
import { PARTIES, ACCOUNTS, HEADS, CAMPUSES, TODAY } from './fixtures.js';

const QUESTIONS = {
  party_ref: ['Who was it paid to?', () => PARTIES.map(p => ({ value: p.name, label: p.name })), 'Or type a new payee'],
  amount_paise: ['What is the amount?', () => [], 'e.g. 2,550'],
  mode: ['How was it paid?', () => ['CASH', 'UPI', 'CHEQUE', 'ONLINE'].map(v => ({ value: v, label: v[0] + v.slice(1).toLowerCase() }))],
  account_ref: ['From which account?', (c) => ACCOUNTS.filter(a => !c || a.campus === c || !c).map(a => ({ value: a.name, label: a.name }))],
  head_ref: ['Which expense head?', () => HEADS.map(h => ({ value: h.name, label: h.name }))],
  reason: ['What is the reason for this change? (it goes on the audit trail)', () => [], 'e.g. pump bill was ₹2,550'],
  voucher_ref: ['Which voucher?', () => [], 'e.g. V-57'],
  channel: ['Which channel?', () => [{ value: 'WHATSAPP', label: 'WhatsApp' }, { value: 'SMS', label: 'SMS' }, { value: 'EMAIL', label: 'Email' }]],
  class_ref: ['Which class?', (campus, c, engine) => { const ng = engine.modules.results.classes(c?.user?.campusIds ?? []); return ng.length ? ng.map(x => ({ value: x.arm, label: `${x.arm} (${x.level})` })) : ['Class 8', 'Class 9', 'Class 10'].map(v => ({ value: v, label: v })); }],
  subject_ref: ['Which subject?', (campus, c, engine, p) => { const R = engine.modules.results; try { return R.findClass(p.args.class_ref, c.user.campusIds).subjects.map(x => ({ value: x.name, label: x.name })); } catch { return []; } }],
  scores: ['Which scores? Type them as "Name score, Name score" (ABS for absent).', () => [], 'e.g. Abdullahi Yakubu 44, Blessing Okafor 51'],
  term: ['Which term?', () => [{ value: '1', label: 'First Term' }, { value: '2', label: 'Second Term' }, { value: '3', label: 'Third Term' }]],
  component: ['Which assessment?', () => [], 'e.g. Exam'],
  student_ids: ['Which students? Pick a class and I will find those with dues.', () => ['Class 8', 'Class 9', 'Class 10'].map(v => ({ value: v, label: v }))],
  campus: ['Which campus is this for?', () => CAMPUSES.map(c => ({ value: c.id, label: c.name }))],
  event: ['Which event is the circular for?', () => ['Annual Day', 'Sports Day', 'Parent-Teacher Meeting', 'Science Exhibition'].map(v => ({ value: v, label: v }))],
  event_date: ['On what date?', () => [], 'e.g. 12 Dec'],
  audience_ref: ['For which classes?', () => [{ value: 'Classes 1-10', label: 'Classes 1–10' }, { value: 'Classes 6-10', label: 'Classes 6–10' }, { value: 'Class 8', label: 'Class 8' }]],
  section_ref: ['Which section?', () => [{ value: '9A', label: 'Class 9-A' }]],
  child_name: ["What is your child's name?", () => [], 'e.g. Aarav'],
  grade_ref: ['Admission to which class?', () => Array.from({ length: 10 }, (_, i) => ({ value: `Class ${i + 1}`, label: `Class ${i + 1}` }))],
  parent_name: ['Your name, please?', () => [], 'e.g. Neha Sharma'],
  phone: ['Your mobile number? We send the OTP and your enquiry number to it.', () => [], '10-digit mobile'],
  visit_date: ['Which day would you like to visit?', () => [], 'e.g. 24 Nov'],
  student_name: ["What is the new student's full name?", () => [], 'e.g. Riya Menon'],
  staff_ref: ['Which staff member?', (campus, c, engine) => engine.modules.ops.D.staff.slice(0, 8).map(s => ({ value: s.name, label: s.name }))],
  date: ['On which date?', () => [], 'e.g. 2 Dec'],
  period: ['Which period?', () => [1, 2, 3, 4, 5, 6, 7].map(n => ({ value: String(n), label: `Period ${n}` }))],
  minutes: ['How many minutes late?', () => [10, 15, 20, 30, 45].map(n => ({ value: String(n), label: `${n} min` }))],
  percent: ['What percent?', () => [5, 10, 15, 25].map(n => ({ value: String(n), label: `${n}%` }))],
  to_section: ['Move to which section?', () => [], 'e.g. 9B'],
  enquiry_ref: ['Which enquiry number?', (campus, c, engine) => engine.modules.ops.D.enquiries.map(e => ({ value: e.enquiry_no, label: `${e.enquiry_no} · ${e.child_name}` }))],
  code: ['What is the verification code printed at the bottom of the report card?', () => [], 'e.g. 9E34-899E-1B33'],
  report: ['Which report?', (campus, c, engine) => engine.registry.get('run_report').input_schema.properties.report.enum.filter(x => x !== 'catalogue').map(v => ({ value: v, label: v.replace(/_/g, ' ').replace(/^\w/, ch => ch.toUpperCase()) }))],
  from: ['For which period?', () => [{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: 'this month', label: 'This month' }]],
};
const LABEL = { student_name: 'Student', staff_ref: 'Staff', date: 'Date', period: 'Period', minutes: 'Minutes', percent: 'Percent', to_section: 'To section', enquiry_ref: 'Enquiry', route_ref: 'Route', book_ref: 'Book', cert_type: 'Certificate', exam_name: 'Exam', subject: 'Subject', code: 'Verification code', remarks: 'Remarks', ratings: 'Ratings', use_suggested: 'Use suggestions', motto: 'Motto', theme: 'Colour', class_ref: 'Class', subject_ref: 'Subject', component: 'Assessment', term: 'Term', scores: 'Scores', student_ref: 'Student', child_name: 'Child', grade_ref: 'Class', parent_name: 'Parent', phone: 'Mobile', visit_date: 'Visit', party_ref: 'Paid to', amount_paise: 'Amount', mode: 'Mode', account_ref: 'Account', head_ref: 'Head', reason: 'Reason', voucher_ref: 'Voucher', channel: 'Channel', class_ref: 'Class', campus: 'Campus', event: 'Event', event_date: 'Date', audience_ref: 'Classes', section_ref: 'Section', from: 'Period', student_ids: 'Students' };

// Edition 10 · follow-ups that act on what is on screen: "print this", "download it as Excel", "export to PDF",
// "share the receipt", "send it to …". They never re-run the work; they render the SAME document from the vault.
const FMT = [[/\b(excel|xlsx|xls|spreadsheet|sheet)\b/, 'xlsx'], [/\bpdf\b/, 'pdf'], [/\bcsv\b/, 'csv'], [/\b(print|printout|hard ?copy)\b/, 'html']];
export function followUpIntent(text) {
  const t = String(text ?? '').toLowerCase().trim().replace(/[.!?]+$/, '');
  if (/remind|reminder|payment link|circular|notify|absentees|fee(s)? to|marks|scores/.test(t)) return null;
  const fmt = FMT.find(([re]) => re.test(t))?.[1] ?? null;
  const ref = /\b(this|it|that|these|them|the (report|receipt|voucher|document|list|result|file|table|answer|circular|certificate|preview))\b/.test(t) || /^(as|in|to|into) (pdf|excel|csv|xlsx)$/.test(t);
  if (/^(please |pls |can you |could you )?(print|print out|print preview)\b/.test(t) && (ref || /^(please |pls )?print( out| preview)?( please)?$/.test(t))) return { action: 'print', format: 'html' };
  if (/\b(download|export|save|convert|give me|get me|send me|generate)\b/.test(t) && (ref || fmt) && !/\b(report|register|book|list) (for|of|by)\b/.test(t.replace(/the (report|list)/, ''))) return { action: 'download', format: fmt === 'html' ? 'pdf' : fmt ?? 'pdf' };
  if (/^(as|in|to|into) (pdf|excel|csv|xlsx)$/.test(t)) return { action: 'download', format: fmt };
  if (/\b(share|send|email|e-mail|whatsapp|forward|mail)\b/.test(t) && ref) { const to = String(text).trim().replace(/[.!?]+$/, '').match(/\b(?:to|with)\s+(.+)$/i)?.[1] ?? null; return { action: 'share', format: fmt === 'html' ? 'pdf' : fmt ?? 'pdf', to }; }
  return null;
}

export function createConversations(engine, interpreter) {
  const convs = new Map(); let n = 0;
  const conv = (id, user) => { if (id && convs.has(id)) return convs.get(id); const c = { id: `conv-${++n}`, userId: user.id, context: {}, pending: null, turns: 0, log: [] }; convs.set(c.id, c); return c; };

  function clarify(c, p, field, opts = {}) {
    c.pending = { ...p, missing: [field, ...(p.missing ?? []).filter(f => f !== field)] };
    const [q, options, hint] = QUESTIONS[field] ?? [`Please give ${field}`, () => []];
    return { type: 'clarify', field, label: LABEL[field] ?? field, question: opts.question ?? q, options: opts.options ?? options(p.campus, c, engine, p), hint: hint ?? null,
      known: Object.entries(p.args ?? {}).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length)).map(([k, v]) => ({ field: k, label: LABEL[k] ?? k.replace(/_/g, ' '), value: k.endsWith('_paise') ? '₹' + (v / 100).toLocaleString('en-IN') : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? (v.label ?? JSON.stringify(v)) : String(v) })),
      fn: p.fn };
  }

  /** Put a value given by the user (tap or text) into the pending call, converting it to the field's type. */
  function fill(p, field, value) {
    const a = { ...p.args }; let campus = p.campus; let needs = p.needs;
    const v = String(value).trim();
    if (field === 'amount_paise') { const r = parseAmount(v); if (!r) throw new CCError('CC-VALIDATION', 'Please type an amount like 2,550', { field }); a.amount_paise = Math.round(r * 100); }
    else if (field === 'campus') campus = v;
    else if (field === 'from') { const r = resolveDayWords(v.toLowerCase(), TODAY, parseDateRange); if (!r) throw new CCError('CC-VALIDATION', 'Say today, yesterday, last monday or this month', { field }); a.from = r.from; a.to = r.to; }
    else if (field === 'visit_date') { const r = resolveDayWords(v.toLowerCase(), TODAY, parseDateRange); if (!r) throw new CCError('CC-VALIDATION', 'Please give a date like 24 Nov, tomorrow or next friday', { field }); a.visit_date = r.from < TODAY ? String(+r.from.slice(0, 4) + 1) + r.from.slice(4) : r.from; }
    else if (field === 'phone') { const d = v.replace(/[\s-]/g, ''); if (!/^\+?\d{10,13}$/.test(d)) throw new CCError('CC-VALIDATION', 'Please type a 10-digit mobile number', { field }); a.phone = d; }
    else if (field === 'scores') { const pairs = [...v.matchAll(/([A-Za-z][A-Za-z'.]+(?:\s[A-Za-z][A-Za-z'.]+){0,2})\s*[:=–-]?\s*(\d{1,3}|ABS|EX)\b/gi)].map(x => ({ student_ref: x[1].trim(), value: /^(abs|ex)$/i.test(x[2]) ? x[2].toUpperCase() : Number(x[2]) })); if (!pairs.length) throw new CCError('CC-VALIDATION', 'Type the scores as "Name score, Name score"', { field }); a.scores = pairs; }
    else if (field === 'term') a.term = Number(v);
    else if (['period', 'minutes', 'percent'].includes(field)) { const n = Number(v.match(/\d+/)?.[0]); if (!n) throw new CCError('CC-VALIDATION', 'Please give a number', { field }); a[field] = n; }
    else if (field === 'date') { const r = resolveDayWords(v.toLowerCase(), TODAY, parseDateRange); if (!r) throw new CCError('CC-VALIDATION', 'Please give a date like 2 Dec, tomorrow or next friday', { field }); a.date = r.from < TODAY ? String(+r.from.slice(0, 4) + 1) + r.from.slice(4) : r.from; }
    else if (field === 'code') { const m = v.match(/([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})/i); if (!m) throw new CCError('CC-VALIDATION', 'The code has 12 letters and numbers, like 9E34-899E-1B33', { field }); a.code = `${m[1]}-${m[2]}-${m[3]}`.toUpperCase(); }
    else if (field === 'event_date') { const r = resolveDayWords(v.toLowerCase(), TODAY, parseDateRange); if (!r) throw new CCError('CC-VALIDATION', 'Please give a date like 12 Dec, tomorrow or next friday', { field }); a.event_date = r.from < TODAY ? String(+r.from.slice(0, 4) + 1) + r.from.slice(4) : r.from; }
    else if (field === 'student_ids') needs = { fn: 'get_pending_fees', args: { class_ref: v } };
    else a[field] = v;
    return { ...p, args: a, campus, needs, sources: { ...(p.sources ?? {}), [field === 'from' ? 'from' : field]: p.answerSource ?? 'tapped' }, missing: (p.missing ?? []).filter(f => f !== field) };
  }

  async function proceed(c, user, p) {
    const cards = [];
    // 1 · Get the result set a write depends on (context, or a read run first).
    if (p.needs && !p.args.student_ids) {
      let ids;
      if (p.needs.context) {
        ids = c.context.lastResultSet?.ids ?? [];
        if (p.needs.filter?.min_due_paise) ids = ids.filter(id => (engine.modules.db.students.find(s => s.id === id)?.due_paise ?? 0) > p.needs.filter.min_due_paise);
        p = { ...p, sources: { ...(p.sources ?? {}), student_ids: 'context (last result)' } };
        cards.push({ type: 'note', text: `Using the ${ids.length} students from your last result${p.needs.filter ? ' (dues above ₹' + (p.needs.filter.min_due_paise / 100).toLocaleString('en-IN') + ')' : ''}.` });
      } else {
        const r = await engine.start(user, { fn: p.needs.fn, args: p.needs.args, campus: p.campus ?? 'ALL', utterance: `(step 1) ${p.needs.fn} ${JSON.stringify(p.needs.args)}` });
        ids = r.answer.result_set?.ids ?? [];
        c.context.lastResultSet = r.answer.result_set; c.context.lastRows = r.answer.table;
        cards.push({ type: 'answer', run: r.run, answer: r.answer, step: 'Step 1 of 2' });
        p = { ...p, sources: { ...(p.sources ?? {}), student_ids: `step 1 result (${r.run.run_no})` } };
      }
      if (!ids.length) return [...cards, { type: 'note', text: 'No students match, so there is nobody to remind.' }];
      p = { ...p, args: { ...p.args, student_ids: ids } };
    }
    // 2 · Ask for anything still missing (one question at a time, with options).
    const missing = (p.missing ?? []).filter(f => f !== 'student_ids' || !p.args.student_ids);
    if (missing.length) return [...cards, clarify(c, { ...p, missing }, missing[0])];
    c.pending = null;
    // 3 · Hand over to the engine (pre-flight, scope, resolution, READ answer or plan).
    const clean = Object.fromEntries(Object.entries(p.args).filter(([, v]) => v !== undefined && v !== null));
    try {
      const sources = Object.fromEntries(Object.keys(clean).map(k => [k, p.sources?.[k] ?? p.inputSource ?? 'typed']));
      const r = await engine.start(user, { fn: p.fn, args: clean, campus: p.campus ?? c.campus ?? 'ALL', utterance: p.utterance, channel: c.channel, client: c.client, sources,
        intake: { conversation_id: c.id, turns: c.log.slice(-12), understood_by: c.lastGate ? { used: c.lastGate.used, model: c.lastGate.model ?? null, prompt: c.lastGate.prompt ?? null, gate: c.lastGate.log ?? [] } : { used: interpreter.name } } });
      c.context.lastRunId = r.run.id;
      c.context.lastCall = { fn: p.fn, args: clean, needs: p.needs ?? null }; // Task 88 (mirror): "and for class 9?" refines this call
      if (r.answer) {
        if (r.answer.result_set) { c.context.lastResultSet = r.answer.result_set; c.context.lastRows = r.answer.table; }
        c.context.lastFn = p.fn;
        const want = r.document && /\b(as|in|to|into)\s+(an? )?(excel|xlsx|pdf|csv|spreadsheet)\b|\b(excel|pdf|csv) (file|sheet|copy)\b/i.test(p.utterance ?? '') ? FMT.find(([re]) => re.test(String(p.utterance).toLowerCase()))?.[1] : null;
        return [...cards, { type: 'answer', run: r.run, answer: r.answer, preflight: r.preflight, document: r.document ?? null },
          ...(want && want !== 'html' ? [{ type: 'document', action: 'download', format: want, text: `Your ${want === 'xlsx' ? 'Excel file' : want.toUpperCase()} is ready.`, run: r.run, document: r.document }] : [])];
      }
      if (p.args.channel) c.context.lastChannel = p.args.channel;
      return [...cards, { type: 'plan', run: r.run, plan: r.plan, preflight: r.preflight, understood: clean, fn: engine.registry.get(p.fn).description }];
    } catch (e) {
      const ex = e.extra ?? {};
      if (e.code === 'CC-SCOPE-REQUIRED') return [...cards, clarify(c, { ...p, args: clean }, 'campus', { options: ex.options })];
      if (e.code === 'CC-RECORD-NOT-FOUND' && ex.field) {
        const retry = { ...p, args: { ...clean }, ...(ex.field === 'voucher_ref' ? { campus: 'ALL' } : {}) };
        delete retry.args[ex.field];
        return [...cards, { type: 'note', tone: 'warn', text: e.message + (e.extra.nothingWritten !== false ? ' Nothing was written.' : '') }, clarify(c, retry, ex.field, { question: 'Did you mean one of these?', options: ex.suggestions })];
      }
      if (['CC-PERMISSION', 'CC-NOT-CONNECTED', 'CC-NOT-ENABLED'].includes(e.code)) {
        return [...cards, { type: 'refusal', code: e.code, message: e.message, who_can: ex.whoCan ?? null, actions: e.code === 'CC-PERMISSION' ? ['Send them a request', 'What can I do?'] : e.code === 'CC-NOT-CONNECTED' ? ['Open the module', 'What can I do?'] : ['What can I do?'], run_no: e.run?.runNo ?? null }];
      }
      return [...cards, { type: 'error', ...envelope(e, { run: e.run, nothingWritten: ex.nothingWritten ?? null }).error }];
    }
  }

  /** Log what the Command Centre said back, so the intake transcript is complete. */
  function done(c, turn) {
    for (const k of turn.cards) c.log.push({ at: engine.clock.iso(), who: 'cc', text: k.type === 'clarify' ? k.question : k.type === 'answer' ? `${k.answer.headline.label}: ${k.answer.headline.display}` : k.type === 'plan' ? `Plan ${k.run.run_no}: ${k.fn}` : k.type === 'document' ? `${k.action} ${k.document.doc_no} (${k.format})` : k.text ?? k.message ?? k.type });
    return turn;
  }

  return {
    /** A new message (typed or spoken). */
    async say(user, { text, campus = 'ALL', conversation_id, source = 'typed', channel = 'canvas', client = null, run_id = null }) {
      const c = conv(conversation_id, user); c.turns++; c.campus = campus; c.channel = channel; c.client = client; c.user = user;
      c.log.push({ at: engine.clock.iso(), who: 'user', text, source });   // captured first, before anything is interpreted
      if (run_id) { try { if (engine.ledger.get(run_id).userId === user.id) c.context.lastRunId = run_id; } catch { /* ignore unknown */ } }
      // Task 88: one message, two intents — "day book for October, then print it". Detected
      // BEFORE the follow-up layer so the head runs as a command and the tail acts on the run
      // the head puts on screen. A real command in the tail is never split.
      const runIdBefore = c.context.lastRunId ?? null;
      const split = c.pending ? null : splitCommandFollowUp(text);
      // Task 88 (mirror of the say route): "cancel" / "never mind" closes the open question, or
      // cancels the person's OWN run that is still waiting for them. A run that has already run
      // is never touched (it has Undo).
      if (!split && cancelIntent(text)) {
        const cards = [];
        if (c.pending) {
          const what = String(c.pending.fn ?? '').replace(/_/g, ' ');
          c.pending = null;
          cards.push({ type: 'note', text: `Cancelled — nothing was started for "${what}". What would you like instead?` });
        } else {
          const WAITING = ['PLAN_PROPOSED', 'PREVIEW_READY', 'AWAITING_APPROVER'];
          const wr = (() => { try { const r = c.context.lastRunId ? engine.ledger.get(c.context.lastRunId) : null; return r && r.userId === user.id && WAITING.includes(r.status) ? r : null; } catch { return null; } })()
            ?? [...engine.ledger.runs.values()].filter(r => r.userId === user.id && WAITING.includes(r.status)).sort((a, b) => b.id - a.id)[0] ?? null;
          if (!wr) cards.push({ type: 'note', text: "There's nothing to cancel right now — no open question and no preview waiting." });
          else {
            const out = engine.cancel(user, wr.id);
            cards.push({ type: 'note', text: `Cancelled ${wr.runNo} (${String(wr.fn).replace(/_/g, ' ')}). Nothing was saved.` },
              { type: 'run', run: { id: wr.id, run_no: wr.runNo, status: 'CANCELLED', function: wr.fn }, hint: 'cancelled' });
          }
        }
        return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'cancel' }, cards });
      }
      // Task 88 (mirror): while a question is open, "yes" / "go ahead" is not an answer —
      // nothing exists to approve yet. The open question is asked again; the next words fill it.
      if (!split && c.pending && goAheadIntent(text)) {
        const field = c.pending.missing[0];
        const [q, options, hint] = QUESTIONS[field] ?? [`Please give ${field}`, () => []];
        return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'go_ahead', pending: true, field }, cards: [
          { type: 'note', tone: 'warn', text: "There's nothing to approve yet — no preview is open. I still need one detail before I can show it:" },
          { type: 'clarify', field, label: LABEL[field] ?? field, question: q, options: options(c.pending.campus, c, engine, c.pending), hint: hint ?? null, fn: c.pending.fn }] });
      }
      if (!split) {
        // Task 88 (mirror): politeness and money symbols are not meaning; and only a PURE
        // "print this" / "download it as excel" acts on the run on screen — a phrase that also
        // names school work ("print the list of class 8 defaulters") is a command, never a
        // follow-up.
        const tTidy = tidy(text);
        const fu = isPureFollowUp(tTidy) ? followUpIntent(tTidy) : null;
        if (fu) {
          const base = { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'follow_up', ...fu } };
          const id = c.context.lastRunId;
          if (!id) return done(c, { ...base, cards: [{ type: 'note', text: 'There is nothing on screen to ' + (fu.action === 'print' ? 'print' : fu.action === 'share' ? 'share' : 'download') + ' yet. Ask for a report, a receipt or a document first, for example “day book for October” or “show receipt 000123”.' }] });
          try {
            const { document } = engine.document(id); const run = engine.ledger.get(id);
            engine.ledger.append(id, fu.action === 'share' ? 'SHARE_LINK_ISSUED' : fu.action === 'print' ? 'PRINT_REQUESTED' : 'EXPORT_REQUESTED', { document: document.doc_no, format: fu.format, to: fu.to ?? null, by: user.id });
            const text2 = fu.action === 'print' ? `Opening the print view of ${document.title}${document.status === 'DRAFT' ? ' (draft: it prints with a DRAFT watermark until approved)' : ''}.`
              : fu.action === 'share' ? `Here is a secure link to ${document.title} (${fu.format.toUpperCase()}), valid for 24 hours${fu.to ? `. Send it to ${fu.to}` : ''}. Anyone with the link can open this one document, nothing else.`
              : `Your ${fu.format === 'xlsx' ? 'Excel file' : fu.format.toUpperCase()} of ${document.title} is ready.`;
            return done(c, { ...base, cards: [{ type: 'document', action: fu.action, format: fu.format, to: fu.to ?? null, text: text2, run: { id, run_no: run.runNo, function: run.fn, status: run.status }, document }] });
          } catch (e) { return done(c, { ...base, cards: [{ type: 'note', tone: 'warn', text: e.message }] }); }
        }
      }
      // Task 88: greetings, thanks, "who are you" — a person is a person before they are a
      // command. Short anchored messages only; never while a question is open.
      if (!c.pending && !split) {
        const chat = smallTalk(text, { role: (user.roles ?? []).join(' ') });
        if (chat) return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'small_talk', mood: chat.kind }, cards: [{ type: 'note', text: chat.text, suggestions: chat.suggestions }] });
      }
      // Task 88 (mirror): "yes" / "go ahead" — typed words never approve anything (Confirm on the
      // preview is the person's own act). The preview that is waiting comes forward instead.
      if (!c.pending && !split && goAheadIntent(text)) {
        const WAITING = ['PLAN_PROPOSED', 'PREVIEW_READY', 'AWAITING_APPROVER'];
        const wr = [...engine.ledger.runs.values()].filter(r => r.userId === user.id && WAITING.includes(r.status)).sort((a, b) => b.id - a.id)[0] ?? null;
        if (!wr) return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'go_ahead', found: false }, cards: [{ type: 'note', text: "There's nothing waiting for your approval right now. Tell me what you'd like done — I'll show you the plan and the preview before anything is saved." }] });
        return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'go_ahead', run_id: wr.id }, cards: [
          { type: 'note', text: `I can't approve from a typed message — every change is approved on its own preview, so there is always proof that it was you. ${wr.runNo} (${String(wr.fn).replace(/_/g, ' ')}) is open: check it, then confirm.` },
          { type: 'run', run: { id: wr.id, run_no: wr.runNo, status: wr.status, function: wr.fn }, hint: 'preview' }] });
      }
      const sayText = tidy(split ? split.head : text);
      const applyTail = (cards) => {
        if (!split || !c.context.lastRunId || c.context.lastRunId === runIdBefore) return cards;
        const last = cards[cards.length - 1];
        if (!last || last.type !== 'answer') return cards;        // plans/files have no document yet; clarify waits
        const fu = followUpIntent(split.tail);
        if (!fu) return cards;
        const id = c.context.lastRunId;
        try {
          const { document } = engine.document(id); const run = engine.ledger.get(id);
          engine.ledger.append(id, fu.action === 'share' ? 'SHARE_LINK_ISSUED' : fu.action === 'print' ? 'PRINT_REQUESTED' : 'EXPORT_REQUESTED', { document: document.doc_no, format: fu.format, to: fu.to ?? null, by: user.id });
          return [...cards, { type: 'document', action: fu.action, format: fu.format, to: fu.to ?? null, text: `Your ${document.title} ${fu.action === 'print' ? 'print view' : fu.format.toUpperCase() + ' file'} is ready.`, run: { id, run_no: run.runNo, function: run.fn, status: run.status }, document }];
        } catch { return cards; }
      };
      const tools = engine.capabilities(user).tools;
      // Task 88 (mirror): "and for class 9?", "9B instead", "what about yesterday?" — the same
      // command as the one just made, with ONE detail changed (deterministic; no model needed).
      if (!c.pending && !split && c.context.lastCall?.fn) {
        const last = c.context.lastCall;
        const ref = refineFollowUp(sayText, last, { today: TODAY, parsePeriod: parseDateRange, parseClass: null, schema: engine.registry.get(last.fn)?.input_schema });
        if (ref?.ask) {
          const q = clarify(c, { fn: ref.ask.fn, args: ref.ask.args ?? {}, missing: [ref.ask.field], needs: last.needs ?? null, campus: c.campus, utterance: sayText }, ref.ask.field, { question: ref.ask.question, options: ref.ask.options });
          return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'ask', field: ref.ask.field, refined: 'period' }, cards: [q] });
        }
        if (ref) {
          const cards = await proceed(c, user, { fn: ref.fn, args: ref.args, missing: [], needs: ref.needs ?? null, campus: c.campus, utterance: sayText });
          return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'call', fn: ref.fn, args: ref.args, refined: ref.change }, cards });
        }
      }
      // Task 88 (mirror): several requests in one message — "who is absent today and what are
      // the pending fees for class 8". They run one after another; at the first request that
      // needs the person (a question, a plan to approve, a refusal) the rest waits as tappable
      // chips. Never while a question is open.
      const multi = (!c.pending && !split) ? splitCommands(text) : null;
      if (multi) {
        const segments = [...multi.segments, ...(multi.rest ?? [])];
        const cards = [], kinds = [];
        for (let i = 0; i < segments.length; i++) {
          const seg = tidy(segments[i]);
          const rest = segments.slice(i + 1);
          const r2 = await interpreter.interpret(seg, { today: TODAY, context: c.context, tools, role: user.roles.join(', ').toLowerCase(), userName: user.name, campuses: user.campusIds });
          kinds.push({ text: segments[i], kind: r2.kind, fn: r2.fn ?? null });
          let got;
          if (r2.kind === 'refuse') got = [{ type: 'refusal', code: r2.reason, message: r2.message, actions: ['What can I do?'] }];
          else if (r2.kind === 'unknown') {
            // Task 88: never a dead end — the closest commands from THIS person's profile.
            const near = didYouMean(seg, tools, n => engine.registry.get(n));
            const cap = await engine.start(user, { fn: 'what_can_i_do', args: {}, campus, utterance: seg }).catch(() => null);
            got = [{ type: 'note', text: r2.message, suggestions: near }, ...(cap ? [{ type: 'answer', run: cap.run, answer: cap.answer }] : [])];
          } else got = await proceed(c, user, { fn: r2.fn, args: r2.args, missing: r2.missing, needs: r2.needs, campus: r2.campus ?? campus, utterance: seg, inputSource: channel === 'mcp' ? 'agent' : source });
          cards.push(...got);
          const last = got[got.length - 1];
          if (rest.length && (!last || last.type !== 'answer')) {
            if (last?.type === 'refusal') cards.push({ type: 'note', text: `I stopped after "${segments[i]}" — I can't do that one, so I didn't start the rest either. Nothing was changed.` });
            else cards.push({ type: 'note', text: `I stopped after "${segments[i]}" because that one needs you. Still to do:`, suggestions: rest.slice(0, 4).map(s => ({ text: s, label: s })) });
            break;
          }
        }
        return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'multi', segments: kinds }, cards });
      }
      let r = await interpreter.interpret(sayText, { today: TODAY, context: c.context, tools, role: user.roles.join(', ').toLowerCase(), userName: user.name, campuses: user.campusIds });
      c.lastGate = r.gate ?? null;
      // A bare answer to an open question ("pump bill", "UPI", "2550") fills the pending field.
      if (c.pending && (r.kind === 'unknown' || (r.kind === 'call' && r.fn === c.pending.fn && !Object.keys(r.args).some(k => r.args[k] !== undefined && !(Array.isArray(r.args[k]) && !r.args[k].length))))) {
        try { return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'answer', field: c.pending.missing[0] }, cards: await proceed(c, user, fill({ ...c.pending, answerSource: source }, c.pending.missing[0], text)) }); }
        catch (e) { return { conversation_id: c.id, input: { text, source }, cards: [{ type: 'note', tone: 'warn', text: e.message }, clarify(c, c.pending, c.pending.missing[0])] }; }
      }
      const base = { conversation_id: c.id, input: { text, source }, interpretation: r };
      if (r.kind === 'refuse') return done(c, { ...base, cards: [{ type: 'refusal', code: r.reason, message: r.message, actions: ['What can I do?'] }] });
      if (r.kind === 'unknown') {
        // Task 88: never a dead end — the 3 closest commands from THIS person's profile, each
        // with a real example sentence from the registry, as tappable suggestions.
        const near = didYouMean(sayText, tools, n => engine.registry.get(n));
        const cap = await engine.start(user, { fn: 'what_can_i_do', args: {}, campus, utterance: sayText }).catch(() => null);
        return done(c, { ...base, cards: [{ type: 'note', text: r.message, suggestions: near }, ...(cap ? [{ type: 'answer', run: cap.run, answer: cap.answer }] : [])] });
      }
      const p = { fn: r.fn, args: r.args, missing: r.missing, needs: r.needs, campus: r.campus ?? campus, utterance: sayText, inputSource: channel === 'mcp' ? 'agent' : source };
      return done(c, { ...base, cards: applyTail(await proceed(c, user, p)) });
    },
    /** A tap on a clarify option (or a typed answer to it). */
    async respond(user, { conversation_id, field, value }) {
      const c = convs.get(conversation_id); if (c) c.user = user;
      if (!c?.pending) throw new CCError('CC-BAD-STATE', 'There is no open question in this conversation.');
      c.log.push({ at: engine.clock.iso(), who: 'user', text: String(value), source: 'tap' });
      try { return done(c, { conversation_id: c.id, input: { text: String(value), source: 'tap' }, cards: await proceed(c, user, fill({ ...c.pending, answerSource: c.channel === 'mcp' ? 'agent' : 'tapped' }, field ?? c.pending.missing[0], value)) }); }
      catch (e) { if (e.code === 'CC-VALIDATION') return { conversation_id: c.id, cards: [{ type: 'note', tone: 'warn', text: e.message }, clarify(c, c.pending, field)] }; throw e; }
    },
    /** Preview Studio: edit by text or voice → structured patch → engine re-validates and versions it. */
    editByText(user, runId, text, source = 'TEXT') {
      const d = engine.runDetail(runId);
      const { ops, understood } = interpreter.interpretEdit(text, d.preview.model, { today: TODAY });
      if (!ops.length) throw new CCError('CC-VALIDATION', "I couldn't tell what to change. Try “amount 2,550”, “narration …”, “add Kannada”, “more formal”.");
      const r = engine.editPreview(user, runId, ops, source);
      return { ...r, understood, transcript: text };
    },
    get: id => convs.get(id),
  };
}
