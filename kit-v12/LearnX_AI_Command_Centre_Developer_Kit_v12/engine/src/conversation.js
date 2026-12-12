// Conversation layer: turns what the user says into engine calls, and engine results into cards the Canvas renders.
// It keeps context ("them" = last result set), asks only for missing REQUIRED fields (with tappable options),
// chains a read before a write when needed ("remind class 8 parents" = find Class 8 dues → reminders), and turns
// every engine error into something the user can act on (did-you-mean, which campus, who can do it).
import { CCError, envelope } from './core.js';
import { parseAmount, parseDateRange } from './interpreter.js';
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

import { insightsForSpec } from './analyst.js';

/** Edition 11: every answer explains itself in one or two plain sentences, with what stands out. */
function explain(answer, spec) {
  const out = { ...answer };
  if (!out.insights?.length && spec) out.insights = insightsForSpec(spec);
  if (!out.summary) {
    const h = answer.headline ?? {}; const rows = answer.table?.length ?? 0;
    out.summary = `${h.label ?? 'Result'}: ${h.display ?? ''}${rows > 1 ? ` · ${rows} rows` : ''}.`.replace(/: \./, '.');
  }
  return out;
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
    else if (field === 'from') { const r = parseDateRange(v.toLowerCase(), TODAY); if (!r) throw new CCError('CC-VALIDATION', 'Say today, yesterday or this month', { field }); a.from = r.from; a.to = r.to; }
    else if (field === 'visit_date') { const r = parseDateRange(v.toLowerCase(), TODAY); if (!r) throw new CCError('CC-VALIDATION', 'Please give a date like 24 Nov', { field }); a.visit_date = r.from < TODAY ? String(+r.from.slice(0, 4) + 1) + r.from.slice(4) : r.from; }
    else if (field === 'phone') { const d = v.replace(/[\s-]/g, ''); if (!/^\+?\d{10,13}$/.test(d)) throw new CCError('CC-VALIDATION', 'Please type a 10-digit mobile number', { field }); a.phone = d; }
    else if (field === 'scores') { const pairs = [...v.matchAll(/([A-Za-z][A-Za-z'.]+(?:\s[A-Za-z][A-Za-z'.]+){0,2})\s*[:=–-]?\s*(\d{1,3}|ABS|EX)\b/gi)].map(x => ({ student_ref: x[1].trim(), value: /^(abs|ex)$/i.test(x[2]) ? x[2].toUpperCase() : Number(x[2]) })); if (!pairs.length) throw new CCError('CC-VALIDATION', 'Type the scores as "Name score, Name score"', { field }); a.scores = pairs; }
    else if (field === 'term') a.term = Number(v);
    else if (['period', 'minutes', 'percent'].includes(field)) { const n = Number(v.match(/\d+/)?.[0]); if (!n) throw new CCError('CC-VALIDATION', 'Please give a number', { field }); a[field] = n; }
    else if (field === 'date') { const r = /tomorrow/i.test(v) ? { from: new Date(Date.parse(TODAY) + 864e5).toISOString().slice(0, 10) } : parseDateRange(v.toLowerCase(), TODAY); if (!r) throw new CCError('CC-VALIDATION', 'Please give a date like 2 Dec', { field }); a.date = r.from < TODAY ? String(+r.from.slice(0, 4) + 1) + r.from.slice(4) : r.from; }
    else if (field === 'code') { const m = v.match(/([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})/i); if (!m) throw new CCError('CC-VALIDATION', 'The code has 12 letters and numbers, like 9E34-899E-1B33', { field }); a.code = `${m[1]}-${m[2]}-${m[3]}`.toUpperCase(); }
    else if (field === 'event_date') { const r = parseDateRange(v.toLowerCase(), TODAY); if (!r) throw new CCError('CC-VALIDATION', 'Please give a date like 12 Dec', { field }); a.event_date = r.from < TODAY ? String(+r.from.slice(0, 4) + 1) + r.from.slice(4) : r.from; }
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
      if (r.answer) {
        if (r.answer.result_set) { c.context.lastResultSet = r.answer.result_set; c.context.lastRows = r.answer.table; }
        c.context.lastFn = p.fn; c.context.lastCall = { fn: p.fn, args: clean, campus: p.campus ?? null };
        let spec = r.answer.spec ?? null; if (!spec && r.document) { try { spec = engine.vault.get(r.document.id).spec; } catch { /* none */ } }
        r.answer = explain(r.answer, spec);
        const want = r.document && /\b(as|in|to|into)\s+(an? )?(excel|xlsx|pdf|csv|spreadsheet)\b|\b(excel|pdf|csv) (file|sheet|copy)\b/i.test(p.utterance ?? '') ? FMT.find(([re]) => re.test(String(p.utterance).toLowerCase()))?.[1] : null;
        return [...cards, { type: 'answer', run: r.run, answer: r.answer, preflight: r.preflight, document: r.document ?? null, understood: clean, what: engine.registry.get(p.fn).description.split(/[:.(—]/)[0].trim() },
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

  /** Follow-ups (print / download / export / share) act on the run on screen: never re-run the work. */
  function followUpCards(c, user, fu) {
    const id = c.context.lastRunId;
    if (!id) return [{ type: 'note', text: 'There is nothing on screen to ' + (fu.action === 'print' ? 'print' : fu.action === 'share' ? 'share' : 'download') + ' yet. Ask for a report, a receipt or a document first, for example “day book for October” or “show receipt 000123”.' }];
    try {
      const { document } = engine.document(id); const run = engine.ledger.get(id);
      engine.ledger.append(id, fu.action === 'share' ? 'SHARE_LINK_ISSUED' : fu.action === 'print' ? 'PRINT_REQUESTED' : 'EXPORT_REQUESTED', { document: document.doc_no, format: fu.format, to: fu.to ?? null, by: user.id });
      const text2 = fu.action === 'print' ? `Opening the print view of ${document.title}${document.status === 'DRAFT' ? ' (draft: it prints with a DRAFT watermark until approved)' : ''}.`
        : fu.action === 'share' ? `Here is a secure link to ${document.title} (${fu.format.toUpperCase()}), valid for 24 hours${fu.to ? `. Send it to ${fu.to}` : ''}. Anyone with the link can open this one document, nothing else.`
        : `Your ${fu.format === 'xlsx' ? 'Excel file' : fu.format.toUpperCase()} of ${document.title} is ready.`;
      return [{ type: 'document', action: fu.action, format: fu.format, to: fu.to ?? null, text: text2, run: { id, run_no: run.runNo, function: run.fn, status: run.status }, document }];
    } catch (e) { return [{ type: 'note', tone: 'warn', text: e.message }]; }
  }
  async function sayInterpreted(c, user, { text, source, campus }) {
      const tools = engine.capabilities(user).tools;
      let r = await interpreter.interpret(text, { today: TODAY, context: c.context, pending: !!c.pending, childIds: user.childIds ?? [], sections: user.sections ?? [], tools, role: user.roles.join(', ').toLowerCase(), userName: user.name, campuses: user.campusIds });
      c.lastGate = r.gate ?? null;
      // A bare answer to an open question ("pump bill", "UPI", "2550") fills the pending field.
      if (c.pending && (r.kind === 'unknown' || r.kind === 'suggest' || (r.kind === 'call' && r.fn === c.pending.fn && !Object.keys(r.args).some(k => r.args[k] !== undefined && !(Array.isArray(r.args[k]) && !r.args[k].length))))) {
        try { return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'answer', field: c.pending.missing[0] }, cards: await proceed(c, user, fill({ ...c.pending, answerSource: source }, c.pending.missing[0], text)) }); }
        catch (e) { return { conversation_id: c.id, input: { text, source }, cards: [{ type: 'note', tone: 'warn', text: e.message }, clarify(c, c.pending, c.pending.missing[0])] }; }
      }
      const base = { conversation_id: c.id, input: { text, source }, interpretation: r };
      if (r.kind === 'refuse') return done(c, { ...base, cards: [{ type: 'refusal', code: r.reason, message: r.message, actions: ['What can I do?'] }] });
      if (r.kind === 'suggest') return done(c, { ...base, cards: [{ type: 'suggest', text: r.message, candidates: r.candidates, understood: r.understood }] });
      if (r.kind === 'multi') {
        const cards = []; const total = r.steps.length;
        for (const [i, st] of r.steps.entries()) {
          const label = `Step ${i + 1} of ${total}`;
          if (st.kind === 'followup') { const k = followUpCards(c, user, followUpIntent(st.text) ?? { action: 'download', format: 'pdf' }); k.forEach(x => { x.step = label; }); cards.push(...k); continue; }
          const k = await proceed(c, user, { fn: st.fn, args: st.args, missing: st.missing, needs: st.needs, campus: st.campus ?? campus, utterance: st.understood?.text ?? text, inputSource: c.channel === 'mcp' ? 'agent' : source });
          k.forEach(x => { x.step ??= label; }); cards.push(...k);
          const last = k.at(-1);
          if (['plan', 'clarify', 'error', 'refusal'].includes(last?.type)) {
            const rest = r.steps.slice(i + 1).map(x => x.kind === 'followup' ? x.text : x.understood?.text ?? '').filter(Boolean);
            if (rest.length && last.type === 'plan') { last.then = rest; }
            else if (rest.length) cards.push({ type: 'note', text: `Then: ${rest.map(x => `“${x}”`).join(', ')} — ask again once this is done.` });
            break;
          }
        }
        if (cards[0]) cards[0].steps_total = total;
        return done(c, { ...base, cards });
      }
      if (r.kind === 'unknown') {
        const cap = await engine.start(user, { fn: 'what_can_i_do', args: {}, campus, utterance: text }).catch(() => null);
        return done(c, { ...base, cards: [{ type: 'note', text: r.message }, ...(cap ? [{ type: 'answer', run: cap.run, answer: cap.answer }] : [])] });
      }
      const p = { fn: r.fn, args: r.args, missing: r.missing, needs: r.needs, campus: r.campus ?? campus, utterance: text, inputSource: c.channel === 'mcp' ? 'agent' : source };
      const cards = await proceed(c, user, p);
      const main = cards.find(x => ['answer', 'plan', 'clarify'].includes(x.type)); if (main && r.understood) main.meta = r.understood;
      return done(c, { ...base, cards });
  }
  return {
    /** A new message (typed or spoken). */
    async say(user, { text, campus = 'ALL', conversation_id, source = 'typed', channel = 'canvas', client = null, run_id = null }) {
      const c = conv(conversation_id, user); c.turns++; c.campus = campus; c.channel = channel; c.client = client; c.user = user;
      c.log.push({ at: engine.clock.iso(), who: 'user', text, source });   // captured first, before anything is interpreted
      if (run_id) { try { if (engine.ledger.get(run_id).userId === user.id) c.context.lastRunId = run_id; } catch { /* ignore unknown */ } }
      const fu = followUpIntent(text);
      if (fu) return done(c, { conversation_id: c.id, input: { text, source }, interpretation: { kind: 'follow_up', ...fu }, cards: followUpCards(c, user, fu) });
      return sayInterpreted(c, user, { text, source, campus });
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
