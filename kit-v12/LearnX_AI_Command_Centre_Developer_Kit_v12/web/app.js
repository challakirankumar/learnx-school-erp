// LearnX AI Command Centre · Command Canvas (vanilla JS, no build step).
// Transport: talks to the Node API (/api/v1/cc) when served by kit/engine/src/server.js; otherwise it loads the SAME
// engine modules into the page and dispatches through the SAME route table ("local" mode, used by the live demo).

import { createAgentConsole } from './mcp-console.js';
import { createReportStudio } from './rc-studio.js';
import { createWorkspace } from './workspace.js';
import { createChat, CHAT_CSS } from './chat.js';
import { createAcademics, AC_CSS } from './academics.js';
const $ = (s, el = document) => el.querySelector(s);
const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inr = p => '₹' + (Number(p) / 100).toLocaleString('en-IN');
const tIST = iso => iso ? new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '';
const dIST = iso => iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const LABEL = { metric: 'Measure', by: 'Split', class_ref: 'Class', section_ref: 'Section', campus: 'Campus', child_ref: 'Child', reason: 'Reason', voucher_ref: 'Voucher', reference_no: 'Reference', report: 'Report', min_due_paise: 'Dues above', head: 'Fee head', query: 'Search', threshold: 'Below %', doc_type: 'Document', date: 'Date', party_ref: 'Paid to', amount_paise: 'Amount', mode: 'Mode', account_ref: 'Account', head_ref: 'Expense head', narration: 'Narration', reference_no: 'Reference / UTR',
  campus_id: 'Campus', voucher_no: 'Voucher no.', old_amount_paise: 'Current amount', reason: 'Reason', channel: 'Channel', language: 'Language', recipients: 'Recipients',
  event: 'Event', event_date: 'Event date', event_time: 'Starts', reporting_time: 'Students report by', audience_ref: 'Classes', languages: 'Languages', tone: 'Tone', note: 'Extra line',
  section_ref: 'Section', absent_rolls: 'Absent (roll no.)', present: 'Present', schedule: 'When', condition: 'Condition', caps: 'Caps', doc_no: 'Document no.',
  staff_ref: 'Staff', student_name: 'Student', grade_ref: 'Class', exam_name: 'Exam', subject: 'Subject', leave_type: 'Leave', to: 'To', dob: 'Date of birth', gender: 'Gender', parent_name: 'Parent', phone: 'Mobile', route_ref: 'Route', minutes: 'Minutes late', book_ref: 'Book', percent: 'Percent', category: 'Category', to_section: 'To section', cert_type: 'Certificate', purpose: 'Purpose', enquiry_ref: 'Enquiry', receipt_ref: 'Receipt', period: 'Period', day: 'Day', threshold: 'Below %', request_ref: 'Request', decision: 'Decision', time: 'Starts',
  class_ref: 'Class', subject_ref: 'Subject', component: 'Component', term: 'Term', session: 'Session', kind: 'Report type', scores: 'Scores', student_ref: 'Student', preset: 'Set-up', components: 'Components', scale: 'Grading', term1_mode: 'First Term', term2_mode: 'Second Term', term3_mode: 'Third Term', weights: 'Weights', pass_mark: 'Pass mark', show_position: 'Class position', show_subject_position: 'Subject position', show_class_stats: 'Class statistics', theme: 'Colour', mode: 'Mode' };
const ENUMS_BY_FN = { assign_transport: { mode: ['both ways', 'pickup only', 'drop only'] }, notify_absent_parents: { channel: ['WHATSAPP', 'SMS'], language: ['en', 'kn', 'hi'] } };
const ENUMS = { leave_type: ['CL', 'SL', 'EL'], gender: ['F', 'M'], kind: ['auto', 'termly', 'cumulative'], scale: ['WAEC', 'PRIMARY_AF', 'EARLY_YEARS'], term1_mode: ['TERM_ONLY'], term2_mode: ['TERM_ONLY', 'TERM_WITH_PREVIOUS', 'CUMULATIVE_AVERAGE', 'WEIGHTED'], term3_mode: ['TERM_ONLY', 'TERM_WITH_PREVIOUS', 'CUMULATIVE_AVERAGE', 'WEIGHTED'], mode: ['CASH', 'UPI', 'CHEQUE', 'ONLINE'], channel: ['WHATSAPP', 'SMS', 'EMAIL'], language: ['en', 'hi', 'kn', 'ar'], tone: ['warm', 'formal'] };
const LANGN = { en: 'English', kn: 'ಕನ್ನಡ Kannada', hi: 'हिन्दी Hindi', ar: 'العربية Arabic' };
const CAMPUS = { main: 'BNR Main', north: 'BNR North', ngb: 'Bright Heritage, Ibadan' };
const TERMN = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };
const MODEN = { TERM_ONLY: 'This term only', TERM_WITH_PREVIOUS: 'This term + earlier totals shown', CUMULATIVE_AVERAGE: 'Cumulative average', WEIGHTED: 'Weighted session average' };
const KINDN = { auto: 'As set for the class', termly: 'Termly report', cumulative: 'Cumulative session report' };
const SCALEN = { WAEC: 'WAEC / NECO (A1–F9)', PRIMARY_AF: 'Primary (A–F)', EARLY_YEARS: 'Early years', CUSTOM: "School's own scale" };
const EDIT_HINT = { apply_leave_on_behalf: 'Change it: “to 25 Nov”, “reason wedding”…', create_payment_link: 'Change it: “amount 12000”…', request_fee_concession: 'Change it: “percent 5”, “reason …”', schedule_exam: 'Change it: “date 3 Dec”, “time 10:30”…', notify_route_delay: 'Change it: “30 minutes”…', generate_report_cards: 'Change it: “make it cumulative”, “termly report”…', enter_scores: 'Change a score: “Blessing Okafor 49”…', enter_remarks: 'Change a remark: “remark for Tobi Adeyemi: …”', update_school_branding: 'Change it: “motto Knowledge and Character”…', configure_report_card: 'Change it: “exam 60”, “third term cumulative”…' };
const RC_FNS = ['configure_report_card', 'enter_scores', 'generate_report_cards', 'publish_report_cards', 'enter_remarks', 'rate_domains', 'update_school_branding', 'set_student_photo'];
// Demo OTPs (shown only in this demo so a reviewer can complete each step).
const DEMO_OTP = { office: '112233', admin: '482910', principal: '111222', priya: '246810', rao: '135790', parent: '864200', nghead: '555123', ngteacher: '555456', ngparent: '555789', visitor: '777777' };
const SUGGEST = {
  admin: ['Why did collection drop this month?', 'Which class has the highest fee dues?', 'How much did we collect today?', 'Day book for October and download it as Excel', 'Fee defaulters list', 'Show all reports', 'How much did we collect yesterday?', 'Absent students today', '10% sibling concession for Diya Iyer', 'Pending fees class 8', 'Send them reminders on WhatsApp', 'Change voucher 58 amount to 2550', 'Annual Day circular for 12 Dec at 4 pm for classes 1 to 10 in English and Kannada', 'Fee collection report by campus and mode for yesterday as Excel', 'Every weekday at 10 am remind parents with dues over 10000 on WhatsApp, at most once a week', 'What can I do?'],
  principal: ['Good morning', 'Compare fee collection this month with last month', 'Expenses trend month by month', 'Subject performance report for class 9', 'Approve pending leave requests', 'Publish class 9 term 1 results', 'Everything about Aarav Sharma', 'Outstanding fees overall', 'Expense report by head this month', 'Sports Day circular for classes 6 to 8 on 5 Dec in English and Hindi', 'What can I do?'],
  priya: ['Collect 16000 from Saanvi Nair by UPI ref 77812', 'Receipts register this month', 'Day book this month', "Send a 13000 payment link to Aarav Sharma's father", 'Show receipt 000123', 'Add diesel expense 2500 today paid to the school driver by UPI from SBI', 'Add diesel expense 2500 today', 'Change V-57 amount to 2600 reason revised bill', "Yesterday's collection by mode", 'Pending fees class 8', 'What can I do?'],
  office: ['Attendance report', 'Enquiry register', 'Absent students today', "Inform parents of today's absentees", 'Arrange substitutes for Mr Rao today', 'Hall tickets for class 10', 'Bonafide certificate for Aarav Sharma for a passport application', 'Schedule a unit test in mathematics for class 9 on 2 December', 'Tell route 4 parents the bus is 20 minutes late', 'Which bus permits expire this month?', 'Issue Wings of Fire to Aarav Sharma', 'Convert ENQ-0042 to an application', 'What can I do?'],
  rao: ['How is my class today?', 'Which student has the lowest attendance in my class?', 'Who is free in period 4?', 'Show 9A timetable', 'Students below 75% attendance this term', 'Mark attendance for 9A, all present except roll 4 and 17', 'Good morning', 'How much did we collect yesterday?', 'What can I do?'],
  parent: ['How is my child doing?', 'When is the next exam?', 'Fee statement', 'Dhruv will be absent tomorrow due to fever', 'What can I do?'],
  sharma: ['How is my child doing?', 'Aarav will be absent on Friday because of a family function', 'Fee statement', "My son's attendance"],
  nghead: ['Use the suggested remarks for KG 1 third term', 'Show the KG 1 third term broadsheet', 'How did Tobi Adeyemi do in third term?', 'Generate third term cumulative report cards for KG 1', 'Publish KG 1 third term report cards', 'How is the KG 1 report card calculated?', 'Set up JSS 1-A report card with 1st CA 20, 2nd CA 20 and exam 60, WAEC grading, third term cumulative', 'What can I do?'],
  ngteacher: ['Show the JSS 1-A first term broadsheet', 'Enter JSS 1-A mathematics exam scores: Abdullahi Yakubu 52, Blessing Okafor 47', 'Enter JSS 1-A Yoruba 2nd CA scores: David Oyelaran 14, Lukman Salami 11', 'Remark for David Oyelaran: Excellent progress in Mathematics this term', 'Rate David Oyelaran honesty 5 and punctuality 4', 'Prepare first term report cards for JSS 1-A', 'What can I do?'],
  ngparent: ["Show my child's report card", "Tobi's first term report card", 'Verify report card 9E34-899E-1B33', 'What can I do?'],
  visitor: ['Verify report card 9E34-899E-1B33', 'What are the fees for class 5?', 'Is there a seat in grade 1?', 'What documents are needed?', 'I want admission for my son Aarav in class 3, I am Neha Sharma, my number is 9876543210', 'Book a campus visit'],
};

const S = { auth: false, mode: null, users: [], user: 'admin', campus: 'ALL', caps: null, conv: null, msgs: [], run: null, view: 'canvas', busy: false,
  st: {}, inbox: [], notes: [], mtab: 'conv', modal: null, toast: null, rec: false, editing: null, draft: '', otp: '', reason: '', confirm: false, showTrace: false, list: null, doc: null };
let local = null;
const RS = createReportStudio({ e: v => e(v), api: (...x) => api(...x), render: () => render(), toast: t => toast(t), caps: () => S.caps, start: (...x) => startFromStudio(...x),
  showFile: (f, path) => { S.modal = { title: f.filename, kind: /html/.test(f.contentType ?? '') ? 'html' : 'text', body: f.body, href: S.mode === 'http' ? '/api/v1/cc' + path : null }; render(); } });
const WS = createWorkspace({ e, api: (...x) => api(...x), render: () => render(), toast: t => toast(t), send: (t, src) => send(t, src), S });
const CH = createChat({ e, LABEL, fmtVal: (k, v) => fmtVal(k, v), WS, S });
try { const st = document.createElement('style'); st.textContent = CHAT_CSS + AC_CSS; document.head.appendChild(st); } catch { /* tests */ }
// Edition 12: Academics → Nigerian schools. Its buttons start the same commands as the Canvas; its sentences are sent to the Canvas.
const AC = createAcademics({ e: v => e(v), api: (...x) => api(...x), render: () => render(), toast: t => toast(t), start: (...x) => startFromStudio(...x),
  send: (t, src) => { S.view = 'canvas'; S.mtab = 'conv'; render(); return send(t, src); },
  showFile: (f, path) => { S.modal = { title: f.filename, kind: /html/.test(f.contentType ?? '') ? 'html' : 'text', body: f.body, href: S.mode === 'http' ? '/api/v1/cc' + path : null }; render(); },
  openStudio: async (tab, cid) => { RS.state.tab = tab ?? 'setup'; S.view = 'reportcards'; await RS.load(true); if (cid && cid !== RS.state.cid) await RS.handlers['rc-class']({ dataset: { id: cid } }); } });
const AG = createAgentConsole({ e, render: (...x) => render(...x), toast: (...x) => toast(...x), api: (...x) => api(...x), getMode: () => S.mode, getLocalApp: () => local?.app, getUser: () => S.user });

// ── Transport ────────────────────────────────────────────────────────────────
async function api(method, path, body, headers = {}) {
  const h = { ...(S.auth ? { 'x-requested-with': 'learnx' } : { 'x-demo-user': S.user }), ...headers };
  if (S.mode === 'http') {
    const r = await fetch('/api/v1/cc' + path, { method, headers: { 'content-type': 'application/json', ...h }, body: body ? JSON.stringify(body) : undefined });
    const ct = r.headers.get('content-type') ?? '';
    if (!ct.includes('json')) { const text = /^text\//.test(ct); const body = text ? await r.text() : new Uint8Array(await r.arrayBuffer()); return { $file: { contentType: ct, body, size: text ? body.length : body.length, filename: (r.headers.get('content-disposition') ?? '').split('filename="')[1]?.split('"')[0] ?? 'output' } }; }
    if (r.status === 401 && S.auth) { location.replace('/login.html?next=' + encodeURIComponent(location.pathname + location.search)); return new Promise(() => {}); }
    const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error?.message), { env: j.error }); return j;
  }
  const out = await local.dispatch(local.app, { method, url: '/api/v1/cc' + path, headers: h, body });
  if (out.status !== 200) throw Object.assign(new Error(out.body.error?.message), { env: out.body.error });
  return out.body;
}

async function boot() {
  try { const r = await fetch('/api/v1/cc/server/info'); if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) { const info = await r.json(); S.mode = 'http'; S.auth = info.auth; S.server = info;
    if (S.auth) { const me = await api('GET', '/auth/me'); S.users = [{ key: 'me', name: me.user.name, roles: me.user.roles }]; return switchUser('me'); }
    S.users = await api('GET', '/demo/users'); } } catch { /* not served by the kit */ }
  if (!S.mode) {
    const m = await import('./engine/src/app.js');
    local = { app: m.createApp({ start: '2026-11-17T04:50:00Z', liveClock: true }), dispatch: m.dispatch }; S.mode = 'local'; S.users = await api('GET', '/demo/users');
  }
  await switchUser(new URLSearchParams(location.search).get('as') ?? 'admin');
}

async function switchUser(key) {
  AG.reset(); RS.state.classes = null; RS.state.cid = null; AC.state.st = null; AC.state.fm = null; AC.state.classes = null; AC.state.done = {}; AC.state.tab = 'overview'; S.user = key; S.conv = null; S.msgs = []; S.run = null; S.view = 'canvas'; S.editing = null; S.otp = ''; S.reason = '';
  S.caps = await api('GET', '/me/capabilities'); try { S.stepUp = (await api('GET', '/settings/approvals')).effective; } catch { S.stepUp = 'CONFIRM'; }
  S.campus = S.caps.campuses.length > 1 ? 'ALL' : S.caps.campuses[0].id;
  const u = S.caps.user; const first = /^(Dr|Mr|Mrs|Ms)\.|Admin/.test(u.name) ? u.name : u.name.split(' ')[0];
  const tools = S.caps.tools.filter(t => !['what_can_i_do', 'daily_briefing'].includes(t)).length;
  S.msgs.push({ who: 'cc', text: `Hello ${first}. You're signed in as <b>${e(u.roles.join(', ').replace('_', ' ').toLowerCase())}</b>${S.caps.fullAccess ? ' with <b>full access</b>' : ''} for ${e(S.caps.campuses.map(c => c.name).join(' and '))}. I can do ${tools} kinds of work for you here. Type or speak, and I'll show you exactly what will happen before anything is saved.` });
  try { const vis = S.caps.user.roles.includes('VISITOR'); const b = await api('POST', '/runs', vis ? { fn: 'admissions_info', args: { topic: 'overview' }, campus: S.campus, utterance: 'Welcome: how admission works', channel: 'visitor-widget' } : { fn: 'daily_briefing', args: {}, campus: S.campus, utterance: 'Copilot briefing on sign-in', channel: 'canvas' }); await openRun(b.run.id); } catch { S.run = null; }
  await refreshSide(); render();
}
async function refreshSide() { try { S.inbox = await api('GET', '/inbox'); S.notes = await api('GET', '/notifications'); if (S.inbox.length && !S.inboxStep) S.inboxStep = (await api('GET', '/settings/approvals')).effective; } catch { /* ignore */ } }
async function openRun(id) {
  S.run = await api('GET', `/runs/${id}`); S.st[id] = S.run.status; S.editing = null; S.confirm = false;
  const a = S.run.answer; const skip = a && ['BRIEFING', 'CAPABILITIES', 'CATALOGUE', 'DOCUMENTS'].includes(a.kind);
  S.doc = null; if (!skip && (a || S.run.preview || S.run.result)) { try { S.doc = await api('GET', `/runs/${id}/document`); } catch { S.doc = null; } }
  if (WS.W.tab === 'files') WS.W.files = await api('GET', '/documents').catch(() => []);
}

// ── Actions ─────────────────────────────────────────────────────────────────
async function act(fn, { quiet } = {}) {
  S.busy = true; S.busyAt = Date.now(); render(); const tick = setInterval(() => { if (S.busy && S.view === 'canvas') render(); }, 400);
  try { await fn(); }
  catch (err) {
    const env = err.env ?? { code: 'CC-INTERNAL', message: err.message };
    if (env.code === 'CC-STALE' && S.run) { await openRun(S.run.id); toast('Data changed since your preview. Here is the updated one.'); }
    else { S.msgs.push({ who: 'cc', card: { type: 'error', ...env } }); if (S.view !== 'canvas') toast(env.message); }
  } finally { clearInterval(tick); S.busy = false; await refreshSide(); render(); if (!quiet) scrollConv(); }
}
function handleCards(res) {
  S.conv = res.conversation_id ?? S.conv;
  let focus = null;
  for (const c of res.cards) { c.at ??= Date.now(); S.msgs.push({ who: 'cc', card: c }); if (c.run && ['answer', 'plan'].includes(c.type)) focus = c.run.id; if (c.type === 'plan' && c.then?.length) (S.then ??= {})[c.run.id] = c.then; }
  return focus;
}
const send = (text, source = 'typed') => act(async () => {
  if (!text.trim()) return;
  S.msgs.push({ who: 'me', text, source, at: Date.now() }); S.draft = ''; S.mtab = 'conv';
  const res = await api('POST', '/conversations/say', { text, campus: S.campus, conversation_id: S.conv, source, channel: S.user === 'visitor' ? 'visitor-widget' : 'canvas', run_id: S.run?.id ?? null });
  WS.W.qa = false; const f = handleCards(res); if (f) { await openRun(f); WS.W.tab = 'preview'; WS.W.sort = null; WS.W.filter = ''; }
  const dc = res.cards.find(c => c.type === 'document');
  if (dc) { if (S.run?.id !== dc.run.id) await openRun(dc.run.id); setTimeout(() => dc.action === 'share' ? WS.share(dc.document) : WS.file(dc.action === 'print' ? 'html' : dc.format, dc.document), 50); }
});
const respond = (field, value, label) => act(async () => {
  S.msgs.push({ who: 'me', text: label ?? value, source: 'tap' });
  const res = await api('POST', '/conversations/respond', { conversation_id: S.conv, field, value });
  const f = handleCards(res); if (f) await openRun(f);
});
const approvePlan = id => act(async () => {
  await api('POST', `/runs/${id}/plan/approve`); await openRun(id);
  const p = S.run.preview;
  S.msgs.push({ who: 'cc', tone: p.checks.valid ? '' : 'warn', text: `<b>Preview v${p.version} is ready</b> on the right, built from ${e(S.run.module)}'s own checks. Change anything by typing, speaking or clicking a field, then approve.` });
  S.mtab = 'result';
});
const rejectPlan = id => act(async () => { await api('POST', `/runs/${id}/plan/reject`); await openRun(id); S.msgs.push({ who: 'cc', text: 'Cancelled. Nothing was written.' }); });
const editText = (text, source = 'TEXT') => act(async () => {
  const r = await api('POST', `/runs/${S.run.id}/preview/edit`, { text, source }); await openRun(S.run.id);
  S.msgs.push({ who: 'me', text, source: source === 'VOICE' ? 'spoken' : 'typed' });
  S.msgs.push({ who: 'cc', text: `<b>v${r.preview.version}</b>: ${e(r.change)}${r.material ? ' · this is a material change' : ''}${r.approvalReset ? ' · approval reset' : ''}` });
});
const editField = (field, value) => act(async () => {
  const r = await api('POST', `/runs/${S.run.id}/preview/edit`, { ops: [{ op: 'replace', path: '/' + field, value }], source: 'CLICK' }); await openRun(S.run.id);
  S.msgs.push({ who: 'cc', text: `<b>v${r.preview.version}</b>: ${e(r.change)}` });
}, { quiet: true });
const approvePreview = () => act(async () => {
  const d = S.run; const gates = d.approval?.gates ?? [];
  const body = { sha256: d.preview.sha256 }; if (gates.includes('OTP')) { if (d.step_up === 'CONFIRM') body.confirm = S.confirm; else body.otp = S.otp; body.reason = S.reason; }
  const r = await api('POST', `/runs/${d.id}/preview/approve`, body, { 'idempotency-key': `${d.id}:${d.preview.sha256.slice(0, 16)}` });
  S.otp = ''; S.reason = ''; S.confirm = false; await openRun(d.id);
  if (r.waitingFor) S.msgs.push({ who: 'cc', card: { type: 'wait', name: r.waitingFor.name, run: r.run } });
  else S.msgs.push({ who: 'cc', card: { type: 'done', run: r.run, result: r.result, document: r.document ?? null, at: Date.now() } });
  const then = S.then?.[d.id]; if (r.run.status === 'SUCCEEDED' && then?.length) { delete S.then[d.id]; setTimeout(async () => { for (const t of then) await send(t); }, 30); }   // Edition 11: "… and print the receipt"
});
// Report Card Studio (and any screen) starts the SAME command a person could type; the plan → preview → approval happens in the Canvas.
async function startFromStudio(fn, args, utterance, understood) {
  S.busy = true; render();
  try {
    const r = await api('POST', '/runs', { fn, args, campus: S.campus, utterance, channel: 'canvas' });
    S.view = 'canvas'; S.mtab = 'result'; S.msgs.push({ who: 'me', text: utterance, source: 'Report Card Studio' });
    if (r.answer) S.msgs.push({ who: 'cc', card: { type: 'answer', run: r.run, answer: r.answer } });
    else S.msgs.push({ who: 'cc', card: { type: 'plan', run: r.run, fn, plan: r.plan, preflight: r.preflight, understood, what: utterance } });
    await openRun(r.run.id); return true;
  } catch (err) { toast(err.message); return false; }
  finally { S.busy = false; await refreshSide(); render(); scrollConv(); }
}
const cancelRun = () => act(async () => { await api('POST', `/runs/${S.run.id}/cancel`); await openRun(S.run.id); S.msgs.push({ who: 'cc', text: 'Cancelled. Nothing was written.' }); });
const undoRun = () => act(async () => { const r = await api('POST', `/runs/${S.run.id}/undo`); await openRun(S.run.id); S.msgs.push({ who: 'cc', tone: 'warn', text: `Undone through ${e(S.run.module)}: ${e(r.effects.join(' · '))}` }); });
const decide = (id, decision) => act(async () => {
  const otp = $(`#otp-${id}`)?.value ?? ''; const comment = $(`#cm-${id}`)?.value ?? ''; const confirm = $(`#cf-${id}`)?.checked === true;
  const r = await api('POST', `/runs/${id}/approver/decide`, { decision, otp, comment, confirm });
  toast(decision === 'REJECT' ? 'Rejected. The requester has been told.' : `Approved and done: ${r.result?.effects?.[0] ?? r.run.status}`);
  if (decision !== 'REJECT') { await openRun(id); S.view = 'canvas'; S.msgs.push({ who: 'cc', card: { type: 'done', run: r.run, result: r.result, approver: true, document: r.document ?? null } }); }
});
async function showOutput(fmt, student, batch) {
  const qs = new URLSearchParams({ ...(student ? { student } : {}), ...(batch ? { batch } : {}) }).toString();
  const path = `/runs/${S.run.id}/outputs/${fmt}${qs ? '?' + qs : ''}`;
  try { const f = (await api('GET', path)).$file;
    S.modal = { title: f.filename, kind: /html/.test(f.contentType ?? '') || ['html', 'workorder'].includes(fmt) ? 'html' : 'text', body: f.body, href: S.mode === 'http' ? '/api/v1/cc' + path : null }; render(); }
  catch (err) { toast(err.message); }
}
async function showProof() {
  const p = await api('GET', `/runs/${S.run.id}/proof`);
  S.modal = { title: `Proof of Action · ${S.run.run_no}`, kind: 'proof', proof: p }; render();
}
async function openList(view) { S.view = view; S.list = null; render(); if (['files', 'reports', 'ecosystem', 'settings'].includes(view)) return WS.load(view).catch(err => toast(err.message)); if (view === 'agents') return AG.loadTools(); if (view === 'reportcards') return RS.load(true); if (view === 'academics') return AC.load(); S.list = view === 'history' ? await api('GET', '/runs') : view === 'automations' ? await api('GET', '/automations') : view === 'health' ? await api('GET', '/health/commands') : view === 'inbox' ? await api('GET', '/inbox') : null; render(); }
function toast(t) { S.toast = t; render(); setTimeout(() => { S.toast = null; render(); }, 3200); }

// ── Voice (push to talk; transcript shown before anything happens) ───────────
let rec = null;
function voice(target) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('Voice needs Chrome or Edge. You can type instead; it does the same thing.');
  if (S.rec) { rec?.stop(); return; }
  rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true;
  rec.onresult = ev => { const t = [...ev.results].map(r => r[0].transcript).join(' '); if (target === 'edit') { const i = $('#editbar'); if (i) i.value = t; } else { S.draft = t; const ta = $('#say'); if (ta) ta.value = t; } };
  rec.onerror = () => { S.rec = false; render(); toast('Microphone is not available here. Run the kit locally in Chrome for voice, or type.'); };
  rec.onend = () => { S.rec = false; render(); if (target === 'edit') { const v = $('#editbar')?.value; if (v) editText(v, 'VOICE'); } else if (S.draft) send(S.draft, 'spoken'); };
  S.rec = target; render(); try { rec.start(); } catch { S.rec = false; render(); }
}

// ── Rendering ───────────────────────────────────────────────────────────────
function render() {
  const app = $('#app'); const keepScroll = $('.work .scroll')?.scrollTop; const ta = document.activeElement?.id; const caret = document.activeElement?.selectionStart;
  const kept = Object.fromEntries([...app.querySelectorAll('input[id], textarea[id]')].filter(i => i.type !== 'checkbox' && i.value && !['say', 'otp', 'reason', 'ws-filter'].includes(i.id)).map(i => [i.id, i.value]));
  const ticked = [...app.querySelectorAll('input[type="checkbox"][id]:checked')].map(i => i.id);
  const u = S.caps?.user;
  app.innerHTML = `
  <aside class="side">
    <div class="logo">learn<b>X</b></div>
    ${['Dashboard', 'Admissions', 'Academics', 'Students', 'Staff', 'Finance', 'Operations', 'Communication'].map(n => n === 'Academics' && S.caps?.tools?.includes('school_structure') ? `<button class="nav ${['academics', 'reportcards'].includes(S.view) ? 'on' : ''}" data-act="view" data-v="academics"><i>▪</i>Academics</button><button class="nav sub ${S.view === 'academics' ? 'on' : ''}" data-act="view" data-v="academics">Nigeria · results &amp; report cards</button><button class="nav sub ${S.view === 'reportcards' ? 'on' : ''}" data-act="view" data-v="reportcards">Report Card Studio</button>` : `<button class="nav" data-act="toastnav" data-n="${n}"><i>▪</i>${n}</button>`).join('')}
    <button class="nav on" data-act="view" data-v="canvas"><i>✦</i>AI Command Centre</button>
    <button class="nav sub ${S.view === 'canvas' ? 'on' : ''}" data-act="view" data-v="canvas">Canvas</button>
    <button class="nav sub ${S.view === 'inbox' ? 'on' : ''}" data-act="view" data-v="inbox">Approvals ${S.inbox.length ? `<span class="badge">${S.inbox.length}</span>` : ''}</button>
    <button class="nav sub ${S.view === 'history' ? 'on' : ''}" data-act="view" data-v="history">Run history</button>
    <button class="nav sub ${S.view === 'automations' ? 'on' : ''}" data-act="view" data-v="automations">Automations</button>
    <button class="nav sub ${S.view === 'health' ? 'on' : ''}" data-act="view" data-v="health">Command health</button>
    <button class="nav sub ${S.view === 'agents' ? 'on' : ''}" data-act="view" data-v="agents">AI agents (MCP)</button>
    <button class="nav sub ${S.view === 'verify' ? 'on' : ''}" data-act="view" data-v="verify">Verify a report card</button>
    <button class="nav sub ${S.view === 'reports' ? 'on' : ''}" data-act="view" data-v="reports">Reports</button>
    <button class="nav sub ${S.view === 'files' ? 'on' : ''}" data-act="view" data-v="files">Documents</button>
    <button class="nav sub ${S.view === 'ecosystem' ? 'on' : ''}" data-act="view" data-v="ecosystem">AI Ecosystem</button>
    ${S.caps?.user?.roles?.includes('SUPER_ADMIN') ? `<button class="nav sub ${S.view === 'settings' ? 'on' : ''}" data-act="view" data-v="settings">Settings · approvals</button>` : ''}
    <button class="nav" data-act="toastnav" data-n="Administration"><i>▪</i>Administration</button>
    <div class="foot">LearnX AI Command Centre · reference build 12.0<br>${S.mode === 'local' ? 'Demo data · engine running in this page' : `Connected to the API · ${S.server?.persistence === 'postgres' ? 'PostgreSQL' : 'in-memory'}${S.auth ? ' · signed in' : ' · demo mode'}`}</div>
  </aside>
  <section class="main">
    <header class="top"><span class="mlogo">learn<b>X</b></span>
      <label class="search" for="kq"><span>⌕</span><input id="kq" placeholder="Ask or search anything…" autocomplete="off"><span class="kbd">⌘K</span></label>
      <span class="pill num date">Tue 17 Nov 2026</span>
      ${S.caps ? `<span class="pill">Campus <select id="campus" aria-label="Campus">${S.caps.campuses.length > 1 ? `<option value="ALL" ${S.campus === 'ALL' ? 'selected' : ''}>All HQ</option>` : ''}${S.caps.campuses.map(c => `<option value="${c.id}" ${S.campus === c.id ? 'selected' : ''}>${e(c.name)}</option>`).join('')}</select></span>` : ''}
      ${S.auth ? `<span class="pill">${e(S.caps?.user?.name ?? '')} · ${e((S.caps?.user?.roles?.[0] ?? '').replace(/_/g, ' ').toLowerCase())}</span><button class="pill" data-act="logout">Sign out</button>` : `<span class="pill">As <select id="persona" aria-label="Acting as">${S.users.map(x => `<option value="${x.key}" ${x.key === S.user ? 'selected' : ''}>${e(x.name)} · ${e(x.roles[0].replace('_', ' ').toLowerCase())}</option>`).join('')}</select></span>`}
      ${S.caps?.tools?.includes('school_structure') ? `<button class="pill mnav" data-act="view" data-v="${['reportcards', 'academics'].includes(S.view) ? 'canvas' : 'academics'}">${['reportcards', 'academics'].includes(S.view) ? 'Canvas' : 'Academics'}</button>` : ''}
      <button class="bell" data-act="view" data-v="inbox" aria-label="Approvals and notifications">🔔${S.inbox.length + S.notes.length ? `<span class="dot">${S.inbox.length || S.notes.length}</span>` : ''}</button>
      ${u ? `<span class="who"><span class="av">${e(u.name.replace('Dr. ', '').split(' ').map(w => w[0]).join('').slice(0, 2))}</span></span>` : ''}
    </header>
    ${S.view === 'canvas' ? canvas() : page()}
  </section>
  ${S.modal ? modal() : ''}${S.toast ? `<div class="toast" role="status">${e(S.toast)}</div>` : ''}`;
  for (const [id, v] of Object.entries(kept)) { const i = document.getElementById(id); if (i) i.value = v; }   // re-render never loses typing
  for (const id of ticked) { const i = document.getElementById(id); if (i) i.checked = true; }
  if (keepScroll && $('.work .scroll')) $('.work .scroll').scrollTop = keepScroll;
  if (ta === 'say') { const t = $('#say'); t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); grow(t); }
  if (ta === 'ws-filter') { const t = $('#ws-filter'); t?.focus(); t?.setSelectionRange(caret ?? t.value.length, caret ?? t.value.length); }
}
const scrollConv = () => requestAnimationFrame(() => { const c = $('.conv .scroll'); if (c) c.scrollTop = c.scrollHeight; });

function canvas() {
  const sug = SUGGEST[S.user] ?? SUGGEST[S.caps?.user?.id?.replace(/^u-/, '')] ?? [];
  return `<nav class="mtabs">${['conv', 'result'].map(t => `<button class="${S.mtab === t ? 'on' : ''}" data-act="mtab" data-t="${t}">${{ conv: 'Conversation', result: S.run ? 'Workspace · ' + (S.run.answer ? 'result' : 'preview') : 'Workspace' }[t]}</button>`).join('')}</nav>
  <div class="canvas c10">
    <section class="pane conv ${S.mtab === 'conv' ? 'mshow' : ''}" aria-label="Conversation">
      <div class="ph"><h2>Conversation</h2><span class="s">${S.caps ? `Understood by ${e(S.caps.interpreter)}` : ''}</span></div>
      <div class="scroll" aria-live="polite">${S.msgs.length > 1 || S.msgs[0]?.card || S.msgs[0]?.who === 'me' ? S.msgs.map(msg).join('') : CH.welcome(S.msgs[0]?.text)}${S.busy ? `<div class="cm cc"><div class="av">LX</div><div class="typing"><span></span><span></span><span></span> ${e(['Reading your request…', 'Checking your access…', 'Getting the data…', 'Preparing the answer…'][Math.min(3, Math.floor((Date.now() - (S.busyAt ?? Date.now())) / 400))])}</div></div>` : ''}</div>
      <div class="composer c10">
        ${WS.W.qa ? WS.qaPanel() : ''}
        <div class="chips">${sug.map(x => `<button class="chip" data-act="say" data-t="${e(x)}">${e(x)}</button>`).join('')}</div>
        <form class="box big" data-form="say"><textarea id="say" rows="3" placeholder="Ask or tell me what to do, in your own words. For example: “day book for October”, “collect 16000 from Saanvi Nair by UPI”, “print this”…" aria-label="Message">${e(S.draft)}</textarea>
          <div class="boxbar"><button type="button" class="btn s qa-btn ${WS.W.qa ? 'on' : ''}" data-act="qa-toggle" aria-expanded="${WS.W.qa}">⚡ Quick actions</button><span class="hint">Enter to send · Shift+Enter for a new line</span>
          <button type="button" class="ib ${S.rec === 'say' ? 'rec' : ''}" data-act="mic" aria-label="Speak">🎙</button><button class="ib send" aria-label="Send" ${S.busy ? 'disabled' : ''}>➤</button></div></form>
      </div>
    </section>
    <section class="pane work result ${S.mtab === 'result' ? 'mshow' : ''}" aria-label="Workspace">${WS.panel(result(), trace(), S.run?.answer ? answerView(S.run) : null)}</section>
  </div>`;
}
function grow(t) { if (!t) return; t.style.height = 'auto'; t.style.height = Math.min(260, Math.max(76, t.scrollHeight + 2)) + 'px'; }

function msg(m) {
  if (m.who === 'me') return CH.me(m);
  if (!m.card) return CH.wrap('k-note', `${CH.head('note', {})}${m.text}`, m.tone ?? '');
  const c = m.card; const runSt = id => S.st[id] ?? null;
  switch (c.type) {
    case 'answer': return CH.answer(c);
    case 'suggest': return CH.suggest(c);
    case 'document': return CH.wrap('k-done', `${CH.head('document', c)}<p class="sum">${e(c.text)}</p><div class="dcard"><b>${e(c.document.title)}</b><small>${e(c.document.number ?? c.document.doc_no)} · ${e(c.document.status.toLowerCase())}</small>${WS.toolbar(c.document, { compact: true })}</div>`);
    case 'clarify': return CH.wrap('k-ask', `${CH.head('clarify', c)}${CH.understood(c.meta ? { meta: c.meta } : {}, null)}<p class="sum"><b>${e(c.question)}</b></p>
      ${c.known.length ? `<div class="known">${c.known.map(k => `<span class="kv">${e(k.label)}: <b>${e(k.value)}</b></span>`).join('')}</div>` : ''}
      <div class="opts">${c.options.map(o => `<button class="opt ${o.label.length > 34 ? 'long' : ''}" data-act="respond" data-f="${e(c.field)}" data-v="${e(o.value)}" data-l="${e(o.label)}">${e(o.label)}</button>`).join('')}</div>
      ${!c.options.length || c.hint ? `<form class="row" data-form="respond" data-f="${e(c.field)}"><input class="opt" style="flex:1;border-radius:8px" name="v" placeholder="${e(c.hint ?? 'Type your answer')}" aria-label="${e(c.question)}"><button class="btn s p">OK</button></form>` : ''}`);
    case 'plan': {
      const pf = c.preflight; const g = pf.approval?.gates ?? []; const st = runSt(c.run.id) ?? c.run.status;
      return CH.plan(c, st, `<div class="gates">${pf.outcome === 'ALLOWED_WITH_APPROVAL' ? '⚑' : '✓'} ${e(pf.message)}</div>
      <div class="gates">Steps: ${g.map(x => `<span class="gate ${x === 'OTP' ? 'otp' : x === 'APPROVER' ? 'appr' : ''}">${{ PLAN: 'Approve plan', PREVIEW: 'Approve preview', OTP: S.stepUp === 'CONFIRM' ? 'Your confirmation' : S.stepUp === 'AUTHENTICATOR' ? 'Authenticator code' : 'OTP', APPROVER: pf.approval.approver?.name ?? 'Approver' }[x]}</span>`).join(' → ')} → <span class="gate">Saved + proof</span></div>
      `, `${st === 'PLAN_PROPOSED' ? `<div class="row"><button class="btn p" data-act="plan-ok" data-id="${c.run.id}">Approve plan</button><button class="btn" data-act="plan-no" data-id="${c.run.id}">Cancel</button></div>` : `<div class="hint">Plan ${st === 'CANCELLED' ? 'cancelled' : 'approved'}</div>`}`);
    }
    case 'done': return CH.wrap('k-done', `${CH.head('done', c, c.approver ? '<span class="st">approved by you</span>' : '')}<div class="hl"><span>Saved and verified</span><b>✓ ${e(c.result.records.map(r => r.label).join(', '))}</b></div>
      <div>${e((c.result.effects ?? []).join(' · '))}</div><div class="row"><span class="prov">✦ Generated by LearnX AI Command Centre</span>${c.result.verified ? '<span class="kv">Verified ✓</span>' : ''}</div>
      ${c.document ? `<div class="dcard"><b>${e(c.document.title)}</b><small>${e(c.document.number ?? c.document.doc_no)} · approved · saved in Documents</small>${WS.toolbar(c.document, { compact: true })}</div>` : ''}`);
    case 'wait': return CH.wrap('k-plan', `${CH.head('wait', c)}Waiting for <b>${e(c.name)}</b>. They have been notified, and you'll see the decision here. (Switch "Acting as" to ${e(c.name)} to approve it.)`);
    case 'refusal': return CH.wrap('k-no', `${CH.head('refusal', c, `<span class="st">${c.code === 'CC-PERMISSION' ? 'Not allowed for your role' : c.code === 'CC-NOT-CONNECTED' ? 'Not connected yet' : "Outside what I'm allowed to do"}</span>`)}<p class="sum">${e(c.message)}</p>
      ${c.who_can?.length ? `<div class="known"><span class="kv">Who can: <b>${e(c.who_can.join(', '))}</b></span></div>` : ''}<div class="nx"><span>Next</span><button class="nxb" data-act="say" data-t="What can I do?">What can I do?</button></div>`);
    case 'error': return CH.wrap('k-no', `${CH.head('error', c, `<span class="rn">${e(c.code)}${c.request_id ? ' · ' + e(c.request_id) : ''}</span>`)}<p class="sum">${e(c.message)}</p>${c.detail ? `<div class="hint">${e(c.detail)}</div>` : ''}
      ${c.nothing_written === true ? '<div class="known"><span class="kv">Nothing was written <b>(checked)</b></span></div>' : c.nothing_written === false ? '<div class="known"><span class="kv">Some changes were written. See run history.</span></div>' : ''}`, 'bad');
    case 'note': return CH.wrap('k-note', `${CH.head('note', c)}${e(c.text)}`, c.tone ?? '');
    default: return '';
  }
}
function fmtVal(k, v) {
  if (v == null || v === '') return '—';
  if (k.endsWith('_paise')) return inr(v);
  if (k === 'campus_id') return CAMPUS[v] ?? v;
  if (k === 'languages') return v.map(l => LANGN[l]?.split(' ').pop() ?? l).join(' + ');
  if (k === 'event_date' || k === 'date' || ((k === 'from' || k === 'to' || k === 'dob') && /^\d{4}-\d{2}-\d{2}$/.test(v))) return new Date(v + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  if (k === 'term') return TERMN[v] ?? String(v); if (k === 'kind') return KINDN[v] ?? v; if (k === 'scale') return SCALEN[v] ?? v; if (/^term\d_mode$|^mode$/.test(k) && MODEN[v]) return MODEN[v];
  if (k === 'scores' && Array.isArray(v)) return `${v.length} student${v.length === 1 ? '' : 's'}: ` + v.slice(0, 3).map(x => `${x.student_ref ?? x.student} ${x.value ?? Object.values(x.values ?? {}).join('/')}`).join(', ') + (v.length > 3 ? '…' : '');
  if (k === 'components' && Array.isArray(v)) return v.map(x => `${x.label} /${x.max}`).join(' · ');
  if (k === 'weights' && Array.isArray(v)) return v.join(' / ');
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (k === 'schedule') return v.label; if (k === 'caps') return `≤ ${v.max_recipients_per_run} per run · ${v.valid_days ?? 90} days`;
  if (k === 'condition') return [v.min_due_paise ? `dues > ${inr(v.min_due_paise)}` : null, v.not_reminded_days ? `not reminded in ${v.not_reminded_days} days` : null].filter(Boolean).join(', ') || 'none';
  if (Array.isArray(v)) return v.length ? v.join(', ') : 'none';
  return String(v);
}

// ── Result pane ──
function result() {
  const d = S.run; if (!d) return `<div class="empty">Ask something, or tap a suggestion. Answers appear here; changes appear here as a preview first.</div>`;
  if (d.answer) return answerView(d);
  if (d.preview || ['PLAN_PROPOSED'].includes(d.status)) return studio(d);
  return `<div class="empty">${e(d.status)}</div>`;
}
function answerView(d) {
  const a = d.answer; const lin = a.lineage;
  const linChip = lin ? `<div class="lineage">Source <b>${e(lin.source)}</b> · ${e(Object.entries(lin.filters ?? {}).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · '))} · as of ${e(dIST(lin.as_of))}</div>` : '';
  const exp = a.exports ? `<div class="exports">${a.exports.includes('xlsx') ? '<button class="btn s" data-act="out" data-f="xls">Excel</button>' : ''}<button class="btn s" data-act="out" data-f="csv">CSV</button><button class="btn s" data-act="out" data-f="html">Print / PDF</button><button class="btn s" data-act="out" data-f="workorder">Work order</button></div>` : '';
  const fu = a.follow_ups?.length ? `<div class="opts">${a.follow_ups.map(f => `<button class="chip" data-act="say" data-t="${e(f)}">${e(f)}</button>`).join('')}</div>` : '';
  if (a.kind === 'BRIEFING') return `<div class="stack"><div><div class="eyebrow">Your copilot · ${e(S.caps.user.roles[0].replace('_', ' ').toLowerCase())}</div><div class="hero">${e(a.headline.label)}</div><p class="lede">${e(a.headline.display)}</p></div>
    ${a.tiles.length ? `<div class="tiles">${a.tiles.map(t => `<button class="tile" data-act="${t.ask ? 'say' : 'view'}" data-t="${e(t.ask ?? '')}" data-v="${e(t.open ?? '')}"><div class="l">${e(t.label)}</div><div class="v num">${e(t.value)}</div><div class="s2">${e(t.sub)}</div></button>`).join('')}</div>` : ''}
    ${a.needs.length ? `<div><div class="eyebrow" style="margin-bottom:6px">Needs you</div><div class="needs">${a.needs.map(n => `<button class="need" data-act="${n.ask ? 'prefill' : 'view'}" data-t="${e(n.ask ?? '')}" data-v="${e(n.open ?? '')}"><span class="dot"></span>${e(n.text)}<span style="margin-left:auto;color:var(--muted)">→</span></button>`).join('')}</div></div>` : ''}
    ${linChip}</div>`;
  if (a.kind === 'CATALOGUE') return `<div class="stack"><div><div class="eyebrow">Reports gallery</div><div class="hero">${e(a.headline.display)}</div><p class="lede">Tap one to run it for this month, or ask in words with any period: “day book for October”, “expense register from 1 Oct to 15 Oct”.</p></div>
    ${[...new Set(a.reports.map(r => r.group))].map(g => `<h3 class="rg">${e(g)}</h3><div class="rgrid">${a.reports.filter(r => r.group === g).map(r => `<button class="rcard" data-act="say" data-t="${e(r.title + (r.period === 'month' ? ' this month' : ''))}"><b>${e(r.title)}</b><small>${e(r.desc)}</small><span>Run →</span></button>`).join('')}</div>`).join('')}</div>`;
  if (a.kind === 'DOCUMENTS') return `<div class="stack"><div><div class="eyebrow">Document Vault</div><div class="hero">${e(a.headline.display)}</div><p class="lede">${e(a.headline.label)}</p></div>${a.documents.length ? a.documents.map(WS.fileRow).join('') : '<div class="empty">Nothing found. Reports, receipts and vouchers are filed here automatically as you work.</div>'}</div>`;
  if (a.kind === 'CAPABILITIES') return `<div class="stack"><div><div class="eyebrow">What you can do</div><div class="hero">${e(a.headline.display)}</div><p class="lede">${e(a.headline.label)}${a.full_access ? ' · full access to every module and command' : ''}</p></div>
    <div class="tw"><table><thead><tr><th>Command</th><th>Module</th><th>Class</th><th>Approval</th></tr></thead><tbody>${a.table.map(r => `<tr><td><b>${e(r.command.replace(/_/g, ' '))}</b></td><td>${e(r.module)}</td><td><span class="cls ${r.class}">${r.class}</span></td><td>${e(r.approval)}</td></tr>`).join('')}</tbody></table></div>
    ${a.not_connected?.length ? `<div class="lineage">Not connected yet (hidden from suggestions): <b>${e(a.not_connected.join(', '))}</b></div>` : ''}${fu}${linChip}</div>`;
  const by = a.breakdown?.by_campus ?? []; const max = Math.max(1, ...by.map(x => x.paise));
  const rcRow = r => a.rc && r.student && !a.student_card ? `class="rc-click" data-act="rcout" data-f="reportcards" data-s="${e(r.student)}" title="Preview ${e(r.student)}'s report card"` : '';
  const tbl = a.table?.length ? (() => { const cols = a.columns ?? Object.keys(a.table[0]).filter(k => k !== 'id'); return `<div class="tw"><table><thead><tr>${cols.map(c => `<th>${e(String(c).replace(/_/g, ' '))}</th>`).join('')}</tr></thead><tbody>${a.table.map(r => `<tr ${rcRow(r)} ${a.focus && r.mode === a.focus ? 'style="background:var(--hl)"' : ''}>${cols.map(c => `<td>${e(r[c])}</td>`).join('')}</tr>`).join('')}</tbody>${a.totals ? `<tfoot><tr><td colspan="${cols.length - 1}">Total</td><td>${e(a.totals.amount)}</td></tr></tfoot>` : ''}</table></div>`; })() : '';
  const rcx = a.rc ? `${a.extra ? `<div class="known">${a.extra.attendance ? `<span class="kv">Attendance: <b>${e(a.extra.attendance)}</b></span>` : ''}${a.extra.promotion ? `<span class="kv">Promotion: <b>${e(a.extra.promotion)}</b></span>` : ''}</div>${a.extra.remarks ? `<div class="lineage">Class teacher remark: <b>${e(a.extra.remarks)}</b></div>` : ''}` : ''}
    ${a.checks?.items?.length ? `<div class="card checks">${a.checks.items.map(i => `<div class="ck ${i.severity === 'error' ? 'x' : i.severity === 'warn' ? 'w' : ''}"><span class="i">${i.severity === 'error' ? '✕' : i.severity === 'warn' ? '!' : 'i'}</span>${e(i.text)}</div>`).join('')}</div>` : ''}
    <div class="exports">${a.student_card ? '<button class="btn s p" data-act="rcout" data-f="reportcards">Preview report card</button>' : ''}${(a.rc_outputs ?? []).includes('broadsheet') ? '<button class="btn s p" data-act="rcout" data-f="broadsheet">Print broadsheet</button><button class="btn s" data-act="rcout" data-f="broadsheet_csv">Broadsheet CSV</button><button class="btn s" data-act="rcout" data-f="reportcards">Preview all cards (draft)</button>' : ''}<button class="btn s" data-act="view" data-v="reportcards">Open Report Card Studio</button></div>
    ${a.table && !a.student_card && a.columns?.includes('student') ? '<div class="hint">Click a student to preview their report card.</div>' : ''}` : '';
  if (a.rc_parent) return `<div class="stack"><div><div class="eyebrow">Parent portal · published report cards</div><div class="hero num" style="font-size:28px">${e(a.headline.display)}</div><p class="lede">${e(a.headline.label)}</p></div>
    ${a.table.length ? `<div class="tw"><table><thead><tr><th>Term</th><th>Report</th><th>Overall</th><th>Grade</th><th>Position</th><th>Verification code</th><th></th></tr></thead><tbody>${a.table.map(r => `<tr><td><b>${e(r.term)}</b></td><td>${e(r.report)}</td><td class="num">${e(r.overall)}</td><td>${e(r.grade)}</td><td>${e(r.position)}</td><td class="mono">${e(r.code)}</td><td><button class="btn s p" data-act="rcout" data-f="reportcards" data-b="${e(r.batch)}">View card</button></td></tr>`).join('')}</tbody></table></div>
    <div class="lineage">Only cards the school has published appear here. Anyone can check a printed card with its verification code.</div>` : '<div class="empty">The school has not published a report card yet. You will be notified when it does.</div>'}${fu}</div>`;
  if (a.verify) return `<div class="stack"><div><div class="eyebrow">Report card verification</div><div class="hero" style="font-size:30px;color:${a.verify.ok ? 'var(--green)' : 'var(--red)'}">${a.verify.ok ? '✓' : '✕'} ${e(a.headline.display)}</div><p class="lede mono">${e(a.headline.label)}</p></div>
    <div class="tw"><table class="kvt"><tbody>${a.table.map(r => `<tr><th>${e(r.check)}</th><td>${e(r.value)}</td></tr>`).join('')}</tbody></table></div>${linChip}</div>`;
  if (a.rc) return `<div class="stack"><div><div class="eyebrow">Results · instant · no approval needed</div><div class="hero num">${e(a.headline.display)}</div><p class="lede">${e(a.headline.label)}</p></div>${rcx}${tbl}${linChip}${fu}</div>`;
  if (S.doc?.spec) return `<div class="stack"><div class="ansum"><div><div class="eyebrow">${a.kind === 'REPORT' ? 'Report' : 'Answer'} · instant · no approval needed</div><div class="hero num">${e(a.headline.display)}</div><p class="lede">${e(a.headline.label)}</p></div></div>
    ${by.length > 1 ? `<div class="card"><div class="eyebrow" style="margin-bottom:10px">By campus</div><div class="bars">${by.map((x, i) => `<div class="bar"><span>${e(x.campus)}</span><span class="track"><span class="fill ${i ? 'f2' : ''}" style="width:${(x.paise * 100 / max).toFixed(1)}%;display:block"></span></span><span class="num" style="text-align:right">${inr(x.paise)}</span></div>`).join('')}</div></div>` : ''}
    ${WS.docView(S.doc.spec)}${linChip}${fu}</div>`;
  return `<div class="stack"><div><div class="eyebrow">${a.kind === 'REPORT' ? 'Report Studio' : 'Answer'} · instant · no approval needed</div><div class="hero num">${e(a.headline.display)}</div><p class="lede">${e(a.headline.label)}${a.receipts != null && a.kind !== 'REPORT' ? ` · ${e(a.receipts)} ${a.headline.label.startsWith('Expenses') ? 'vouchers' : a.headline.label.startsWith('Fees outstanding') ? 'students' : a.table && a.result_set ? 'students' : 'receipts'}` : ''}</p></div>
    ${by.length > 1 ? `<div class="card"><div class="eyebrow" style="margin-bottom:10px">By campus</div><div class="bars">${by.map((x, i) => `<div class="bar"><span>${e(x.campus)}</span><span class="track"><span class="fill ${i ? 'f2' : ''}" style="width:${(x.paise * 100 / max).toFixed(1)}%;display:block"></span></span><span class="num" style="text-align:right">${inr(x.paise)}</span></div>`).join('')}</div></div>` : ''}
    ${tbl}${a.parity ? `<div class="lineage">Parity check: <b>${e(a.parity.report)}</b> total ${e(a.parity.total)} ✓ equal</div>` : ''}${linChip}${exp}${fu}</div>`;
}

function field(d, k, v) {
  const f = d.fields; const ed = f.editable?.includes(k) && d.status === 'PREVIEW_READY'; const lock = f.locked?.includes(k);
  const prev = d.versions.at(-1)?.diff?.some(x => x.field === k);
  let inner;
  if (S.editing === k && ed) {
    const opts = ENUMS_BY_FN[d.function]?.[k] ?? ENUMS[k];
    if (opts) inner = `<select data-edit="${k}" autofocus>${opts.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    else if (k.endsWith('_paise')) inner = `<input data-edit="${k}" inputmode="decimal" value="${(v / 100)}" autofocus>`;
    else if (k.endsWith('date') || ['from', 'to', 'dob'].includes(k)) inner = `<input data-edit="${k}" type="date" value="${e(v)}" autofocus>`;
    else if (Array.isArray(v)) inner = `<input data-edit="${k}" value="${e(v.join(', '))}" autofocus>`;
    else inner = `<input data-edit="${k}" value="${e(v)}" autofocus>`;
  } else inner = `<span class="vv" ${ed ? `data-act="edit" data-k="${k}" tabindex="0" role="button" title="Click to change"` : ''}>${e(fmtVal(k, v))}</span>`;
  return `<div class="f ${ed ? 'ed' : ''} ${lock ? 'lock' : ''} ${prev ? 'chg' : ''}"><span class="k">${e(LABEL[k] ?? k)}${lock ? ' 🔒' : ''}${ed ? ' ✎' : ''}</span>${inner}</div>`;
}
function studio(d) {
  const p = d.preview;
  if (!p) return `<div class="stack"><div class="eyebrow">Plan proposed</div><div class="hero" style="font-size:24px">${e(d.description)}</div><p class="lede">Approve the plan to build the preview from ${e(d.module)}'s own checks.</p>${d.status === 'PLAN_PROPOSED' ? `<div class="row"><button class="btn p" data-act="plan-ok" data-id="${d.id}">Approve plan</button><button class="btn" data-act="plan-no" data-id="${d.id}">Cancel</button></div>` : ''}</div>`;
  const m = p.model; const done = ['SUCCEEDED', 'UNDONE'].includes(d.status); const g = d.approval?.gates ?? [];
  const vers = `<div class="vers"><span class="eyebrow">Preview Studio</span>${d.versions.map(v => `<span class="ver ${v.version === p.version ? 'on' : ''}" title="${e(v.source)} · ${e(v.sha256.slice(0, 10))}">v${v.version}</span>`).join('')}<span class="mono" style="color:var(--muted)">sha ${e(p.sha256.slice(0, 12))}…</span></div>`;
  const last = d.versions.at(-1); const diff = last?.diff?.length ? `<div class="diffline">v${last.version} (${e(last.source.toLowerCase())}): ${e(last.diff.map(x => `${LABEL[x.field] ?? x.field} ${fmtVal(x.field, x.from)} → ${fmtVal(x.field, x.to)}`).join(' · '))}</div>` : '';
  let body = '';
  if (m.type === 'record') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${e(CAMPUS[m.campus_id] ?? m.campus_id)} · voucher number assigned on save</div></div>
    <div class="fields">${['date', 'party_ref', 'amount_paise', 'mode', 'account_ref', 'head_ref', 'narration', 'reference_no', 'campus_id'].map(k => field(d, k, m[k])).join('')}</div></div>`;
  else if (m.type === 'diff') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${e(d.label ?? '')} · reverse + re-post as a new revision</div></div>
    <div class="fields">${field(d, 'voucher_no', m.voucher_no)}${field(d, 'old_amount_paise', m.old_amount_paise)}${field(d, 'amount_paise', m.amount_paise)}${field(d, 'reason', m.reason)}${field(d, 'campus_id', m.campus_id)}</div></div>`;
  else if (m.type === 'message') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">Consent checked in the Consent Vault</div></div>
    <div class="fields">${field(d, 'channel', m.channel)}${field(d, 'language', m.language)}<div class="f"><span class="k">Recipients 🔒</span><span class="vv num">${m.recipients} parents</span></div><div class="f"><span class="k">Excluded</span><span class="vv">${m.excluded} (no consent)</span></div></div>
    <div class="card" style="margin-top:12px;background:var(--surface-2)"><div class="eyebrow">Sample message</div><p style="margin:6px 0 0">${e(m.sample)}</p></div></div>`;
  else if (m.type === 'document') { const n = m.languages.length; body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">BNR SCHOOL</div><div class="a">Bengaluru · Affiliation 830XXX · ${e(d.result?.records?.[0]?.label ?? m.doc_no)} · ${e(fmtVal('date', m.date))}</div></div>
    <h3 style="margin:0 0 10px;font:800 17px var(--f-head)">${e(m.title)}</h3>
    <div class="bi ${n > 1 ? 'c' + Math.min(n, 3) : ''}">${m.languages.map(l => `<div class="${l}" ${l === 'ar' ? 'dir="rtl"' : ''}><div class="lang">${e(LANGN[l] ?? l)}</div>${m.body[l].map(x => `<p>${e(x)}</p>`).join('')}</div>`).join('')}</div>
    <p style="margin:14px 0 0;font-weight:600">${e(m.signatory)}</p></div>
    <div class="card"><div class="eyebrow" style="margin-bottom:8px">Details (click to change)</div><div class="fields">${['event', 'event_date', 'event_time', 'reporting_time', 'audience_ref', 'languages', 'tone'].map(k => field(d, k, m[k])).join('')}<div class="f"><span class="k">Recipients 🔒</span><span class="vv num">${m.recipients.toLocaleString('en-IN')} families</span></div></div></div>`; }
  else if (m.type === 'register') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${m.total} students · roll numbers as in the register</div></div>
    <div class="fields">${field(d, 'absent_rolls', m.absent_rolls)}<div class="f"><span class="k">Present</span><span class="vv num">${m.present} of ${m.total}</span></div></div>
    <div class="reg" style="margin-top:12px">${m.absent.map(s => `<span class="ab">${s.roll}. ${e(s.name)} · absent</span>`).join('') || '<span>Everyone present</span>'}</div></div>`;
  else if (m.type === 'enquiry') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">BNR SCHOOL · Admission enquiry ${e(m.seats_open ? '' : '(waitlist)')}</div><div class="a">${e(CAMPUS[m.campus_id] ?? m.campus_id)} · enquiry number assigned on save · ${m.seats_open} seats open in ${e(m.grade_ref)}</div></div>
    <div class="fields">${['child_name', 'grade_ref', 'parent_name', 'phone', 'visit_date', 'note'].map(k => field(d, k, m[k])).join('')}</div></div>`;
  else if (m.type === 'rule') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">Automation rule</div><div class="a">Runs on a standing approval, only inside its caps</div></div>
    <p class="rule">“${e(m.sentence)}”</p><div class="fields">${['schedule', 'channel', 'condition', 'caps'].map(k => field(d, k, m[k])).join('')}</div>
    <div class="lineage" style="margin-top:12px">Dry run today: <b>${m.dry_run.would_match_today} families</b> would match · ${m.dry_run.within_caps ? 'within caps ✓' : 'over the cap: would wait for a person'}</div></div>`;
  else if (m.type === 'rc_config') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">Bright Heritage · Results · applies to the next report cards generated</div></div>
    <div class="tw"><table><thead><tr><th>Setting</th><th>Now</th><th>After</th></tr></thead><tbody>${m.rows.map(r => `<tr ${r.changed ? 'style="background:var(--hl)"' : ''}><td><b>${e(r.setting)}</b></td><td>${e(r.now)}</td><td>${r.changed ? '<b>' + e(r.new) + '</b>' : '<span style="color:var(--muted)">unchanged</span>'}</td></tr>`).join('')}</tbody></table></div>
    <div class="fields" style="margin-top:12px">${['scale', 'term2_mode', 'term3_mode'].map(k => field(d, k, m[k])).join('')}<div class="f"><span class="k">Components</span><span class="vv">${e(fmtVal('components', m.components))}</span></div></div></div>`;
  else if (m.type === 'rc_scores') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${m.max ? `Maximum ${m.max} · ` : ''}checked against the class register and the component maxima</div></div>
    <div class="tw"><table><thead><tr><th>Student</th><th>Component</th><th class="num">Now</th><th class="num">New</th></tr></thead><tbody>${m.scores.map(x => `<tr ${x.changed ? '' : 'style="color:var(--muted)"'}><td>${e(x.student)}</td><td>${e(x.component)}</td><td class="num">${e(x.old)}</td><td class="num"><b>${e(x.new)}</b></td></tr>`).join('')}</tbody></table></div>
    <p class="hint">Change by typing or speaking, e.g. “Blessing Okafor 49”. Undo restores the previous scores.</p></div>`;
  else if (m.type === 'rc_batch') { const sm = m.summary ?? {}; body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${e(TERMN[m.term])} ${e(m.session)} · ${e(m.mode_label)} · ${m.cards} cards · batch number assigned on generation</div></div>
    <div class="tiles" style="margin-bottom:12px">${[['Cards', m.cards], ['Complete', `${sm.complete ?? 0} of ${sm.students ?? m.cards}`], ['Class average', sm.class_average != null ? Number(sm.class_average).toFixed(2) + '%' : '—'], ['Highest', sm.highest != null ? Number(sm.highest).toFixed(2) + '%' : '—'], ['At or above pass mark', sm.passed ?? 0]].map(([l, v]) => `<div class="tile"><div class="l">${e(l)}</div><div class="v num" style="font-size:20px">${e(v)}</div></div>`).join('')}</div>
    <div class="fields">${field(d, 'kind', m.kind)}</div>
    <div class="tw" style="margin-top:12px;max-height:320px;overflow:auto"><table><thead><tr><th>Pos</th><th>Student</th><th class="num">Average</th><th>Grade</th>${m.term === 3 ? '<th>Promotion</th>' : ''}<th></th></tr></thead><tbody>${m.students.map(x => `<tr><td>${e(x.position)}</td><td>${e(x.name)}</td><td class="num">${x.average != null ? Number(x.average).toFixed(2) : '<span class="rc-miss">incomplete</span>'}</td><td>${e(x.grade ?? '')}</td>${m.term === 3 ? `<td>${e(String(x.promotion ?? '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase()))}</td>` : ''}<td>${x.complete ? `<button class="btn s" data-act="rcout" data-f="reportcards" data-s="${e(x.id)}">Card</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <div class="exports"><button class="btn s" data-act="rcout" data-f="reportcards" data-s="${e(m.sample_student ?? '')}">Preview top card</button><button class="btn s" data-act="rcout" data-f="broadsheet">Preview broadsheet</button></div></div>`; }
  else if (m.type === 'ops') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${e(m.sub ?? '')}</div></div>
    ${m.fields?.length ? `<div class="fields">${m.fields.map(k => { LABEL[k] ??= m.labels?.[k] ?? k; return field(d, k, m[k]); }).join('')}</div>` : ''}
    ${m.table?.rows?.length ? `<div class="tw" style="margin-top:12px;max-height:360px;overflow:auto"><table><thead><tr>${m.table.columns.map(c => `<th>${e(String(c).replace(/_/g, ' '))}</th>`).join('')}</tr></thead><tbody>${m.table.rows.map(r => `<tr>${m.table.columns.map(c => `<td>${e(r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    ${m.note ? `<div class="card" style="margin-top:12px;background:var(--surface-2)"><p style="margin:0">${e(m.note)}</p></div>` : ''}</div>`;
  else if (m.type === 'receipt') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${e(m.sub ?? '')} · receipt number assigned on save</div></div>
    <div class="fields">${m.fields.map(k => { LABEL[k] ??= m.labels?.[k] ?? k; return field(d, k, m[k]); }).join('')}</div></div>`;
  else if (m.type === 'rc_remarks') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${m.rows.length} remark${m.rows.length === 1 ? '' : 's'} · printed on the next cards generated</div></div>
    <div class="tw" style="max-height:340px;overflow:auto"><table><thead><tr><th>Pupil</th><th>Remark by</th><th>Now</th><th>New</th></tr></thead><tbody>${m.rows.map(r => `<tr><td>${e(r.student)}</td><td>${e(r.who)}</td><td style="color:var(--muted)">${e(r.old)}</td><td><b>${e(r.new)}</b>${r.suggested ? ' <span class="kv">suggested</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint">Change by typing, e.g. “remark for Tobi Adeyemi: …”. Undo restores the earlier remarks.</p></div>`;
  else if (m.type === 'rc_domains') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">1 very poor · 2 poor · 3 good · 4 very good · 5 excellent</div></div>
    <div class="tw" style="max-height:340px;overflow:auto"><table><thead><tr><th>Pupil</th><th>Area</th><th class="num">Now</th><th class="num">New</th></tr></thead><tbody>${m.rows.map(r => `<tr><td>${e(r.student)}</td><td>${e(r.area)}</td><td class="num">${e(r.old)}</td><td class="num"><b>${e(r.new)}</b></td></tr>`).join('')}</tbody></table></div></div>`;
  else if (m.type === 'rc_branding') { const sc = m.school; body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">Every report card generated from now on</div></div>
    <div class="rc-bhead" style="--c:${e(sc.theme)};margin-bottom:12px"><div class="rc-blogo">${sc.logo ? `<img src="${e(sc.logo)}" alt="">` : `<span>${e(sc.name.split(/\s+/).filter(w => /^[A-Z]/.test(w)).map(w => w[0]).join('').slice(0, 3))}</span>`}</div><div class="rc-bname"><b>${e(sc.name.toUpperCase())}</b><span>${e(sc.address)}</span><i>“${e(sc.motto)}”</i></div><div class="rc-bsig">${sc.signature ? `<img src="${e(sc.signature)}" alt="">` : '<span>signature</span>'}</div></div>
    <div class="tw"><table><thead><tr><th>Setting</th><th>Now</th><th>After</th></tr></thead><tbody>${m.rows.map(r => `<tr style="background:var(--hl)"><td><b>${e(r.setting)}</b></td><td>${e(r.now)}</td><td>${r.image ? `<img src="${e(r.image)}" alt="" style="max-height:44px;max-width:160px;vertical-align:middle">` : `<b>${e(r.new)}</b>`}</td></tr>`).join('')}</tbody></table></div></div>`; }
  else if (m.type === 'rc_photo') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">Printed in the photo box at the top right of the card</div></div>
    <div class="row" style="gap:24px;align-items:flex-end"><div><div class="eyebrow">Now</div>${m.old ? `<img src="${e(m.old)}" alt="" class="rc-photo">` : '<div class="rc-photo rc-nophoto">initials</div>'}</div><div style="font-size:22px">→</div><div><div class="eyebrow">New</div><img src="${e(m.photo)}" alt="" class="rc-photo"></div></div></div>`;
  else if (m.type === 'rc_publish') body = `<div class="doc">${wm(d)}<div class="lh"><div class="n">${e(m.title)}</div><div class="a">${e(m.batch_no)} · generated by ${e(m.generated_by)} · ${e(m.status)}</div></div>
    <div class="fields"><div class="f"><span class="k">Batch 🔒</span><span class="vv mono">${e(m.batch_no)}</span></div><div class="f"><span class="k">Report cards 🔒</span><span class="vv num">${m.cards}</span></div><div class="f"><span class="k">Class 🔒</span><span class="vv">${e(m.class_ref)}</span></div><div class="f"><span class="k">Term 🔒</span><span class="vv">${e(TERMN[m.term])} ${e(m.session)}</span></div></div>
    <div class="exports"><button class="btn s" data-act="rcout" data-f="reportcards">Check the cards before publishing</button></div></div>`;
  const ck = p.checks;
  const checks = `<div class="card checks">${ck.valid ? '<div class="ck ok"><span class="i">✓</span>Passes ' + e(d.module) + ' validation (validate-only call)</div>' : ''}${(ck.errors ?? []).map(x => `<div class="ck x"><span class="i">✕</span>${e(x)}</div>`).join('')}
    ${(ck.warnings ?? []).map(x => `<div class="ck w"><span class="i">!</span>${e(x)}</div>`).join('')}${(ck.effects ?? []).map(x => `<div class="ck"><span class="i">→</span>${e(x)}</div>`).join('')}${ck.balance_after ? `<div class="ck"><span class="i">→</span>Balance after: ${e(ck.balance_after)}</div>` : ''}</div>`;
  let action = '';
  if (d.status === 'PREVIEW_READY') {
    const otp = g.includes('OTP'); const appr = g.includes('APPROVER'); const cfm = d.step_up === 'CONFIRM';
    action = `<form class="editbar" data-form="edit"><span>✎</span><input id="editbar" placeholder="${e(EDIT_HINT[d.function] ?? 'Change anything: “amount 2550”, “narration diesel for route 3”, “add Hindi”, “more formal”…')}" aria-label="Change the preview"><button type="button" class="ib ${S.rec === 'edit' ? 'rec' : ''}" data-act="mic-edit" aria-label="Speak a change">🎙</button><button class="btn s">Apply</button></form>
    <div class="approve ${otp ? 'otp' : ''}"><h4>${otp && S.user === 'visitor' ? (cfm ? 'Confirm your details' : 'Verify your mobile number') : otp ? (cfm ? 'Confirm and approve' : 'Confirm with OTP') : appr ? `Send to ${e(d.approval.approver?.name)} for approval` : 'Approve and do it'}</h4>
      <div class="hint" style="margin:0">${otp && cfm ? (S.user === 'visitor' ? 'Check the details above. Nothing is saved until you confirm.' : `Self-approval as ${e(S.caps.user.roles[0].replace(/_/g, ' ').toLowerCase())}: tick to confirm and give a short reason. Your name, the time and the reason are recorded in the proof. No OTP needed (Settings → Approvals).`) : otp && S.user === 'visitor' ? 'Enter the OTP we sent by SMS. Nothing is saved until your number is verified. (Demo OTP: 777777)' : otp ? `${e(S.caps.user.roles[0].replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase()))} self-approval: enter the OTP sent to your phone and a reason. It is recorded in the proof. ${S.auth ? '(Use the code from your authenticator app.)' : `(Demo OTP: ${DEMO_OTP[S.user] ?? '—'})`}` : appr ? `${e(d.approval.approverRole)} approves this · usually within ${e(d.approval.sla)}. You'll be notified.` : 'Saves through ' + e(d.module) + ' with your permissions, verifies it, and keeps proof.'}</div>
      ${otp && cfm ? `<div class="in"><label class="cfm"><input type="checkbox" id="confirm" ${S.confirm ? 'checked' : ''}> ${S.user === 'visitor' ? 'These details are correct and the school may contact me.' : 'I have checked this and confirm it'}</label>${S.user === 'visitor' ? '' : `<input id="reason" style="flex:1;min-width:160px" placeholder="Reason (for the audit trail)" value="${e(S.reason)}" aria-label="Reason">`}</div>`
        : otp ? `<div class="in"><input id="otp" class="otpin" inputmode="numeric" maxlength="6" placeholder="${d.step_up === 'AUTHENTICATOR' ? 'Code' : 'OTP'}" value="${e(S.otp)}" aria-label="OTP">${S.user === 'visitor' ? '' : `<input id="reason" style="flex:1;min-width:160px" placeholder="Reason" value="${e(S.reason)}" aria-label="Reason">`}</div>` : ''}
      <div class="row" style="margin:0"><button class="btn ${otp ? 'o' : 'p'}" data-act="approve" ${!ck.valid || S.busy ? 'disabled' : ''}>${otp && S.user === 'visitor' ? (cfm ? 'Confirm and submit' : 'Verify and submit enquiry') : otp ? (cfm ? 'Confirm & run' : 'Approve with OTP') : appr ? 'Submit for approval' : 'Approve & run'}</button><button class="btn" data-act="out" data-f="workorder">Print work order</button><button class="btn d" data-act="cancel">Cancel</button></div></div>`;
  } else if (d.status === 'AWAITING_APPROVER') action = `<div class="banner wait"><h3>Waiting for ${e(d.approval.approver?.name)}</h3><div>Submitted ${e(dIST(d.history.find(h => h.status === 'AWAITING_APPROVER')?.at))} · SLA ${e(d.approval.sla)} · reminders at 50%, escalation at 100%</div></div>`;
  else if (done && d.result) action = `<div class="banner ${d.status === 'UNDONE' ? 'undone' : ''}"><h3>${d.status === 'UNDONE' ? '↶ Undone' : '✓ Done'} · ${e(d.result.records.map(r => r.label).join(', '))}</h3><div>${e((d.result.effects ?? []).join(' · '))}</div>
    <div class="row" style="margin:0"><span class="prov">✦ Generated by LearnX AI Command Centre · ${e(d.run_no)}</span>${d.status === 'SUCCEEDED' && d.result.undo ? '<button class="btn s" data-act="undo">Undo</button>' : ''}${['generate_report_cards', 'publish_report_cards'].includes(d.function) && d.status === 'SUCCEEDED' ? '<button class="btn s p" data-act="rcout" data-f="reportcards">Print report cards</button><button class="btn s" data-act="rcout" data-f="broadsheet">Print broadsheet</button><button class="btn s" data-act="rcout" data-f="broadsheet_csv">Broadsheet CSV</button>' : ''}<button class="btn s ${RC_FNS.slice(2).includes(d.function) ? '' : 'p'}" data-act="out" data-f="workorder">Print work order</button>${['generate_hall_tickets', 'generate_seating_plan', 'issue_certificate', 'generate_document'].includes(d.function) ? '<button class="btn s" data-act="out" data-f="html">Print (school format)</button>' : ''}<button class="btn s" data-act="proof">View proof</button>${RC_FNS.includes(d.function) ? '<button class="btn s" data-act="view" data-v="reportcards">Report Card Studio</button>' : ''}</div></div>`;
  else if (['CANCELLED', 'EXPIRED', 'FAILED'].includes(d.status)) action = `<div class="banner undone"><h3>${e(d.status)}</h3><div>Nothing was written.</div></div>`;
  const paper = S.doc?.spec && !['rc_batch', 'rc_scores', 'rc_config', 'rc_branding', 'rc_photo', 'rc_publish', 'rc_remarks', 'rc_domains'].includes(m.type) ? `<details class="pp" ${done || ['receipt', 'record', 'document', 'diff'].includes(m.type) ? 'open' : ''}><summary>${done ? 'The document (as filed)' : 'How it will print'} · ${e(S.doc.document.doc_no)}</summary>${WS.docView(S.doc.spec)}</details>` : '';
  return `<div class="studio">${action && (done || d.status === 'AWAITING_APPROVER') ? action : ''}${done ? paper : ''}${vers}${diff}${body}${checks}${action && !(done || d.status === 'AWAITING_APPROVER') ? action : ''}${done ? '' : paper}</div>`;
}
const wm = d => ['SUCCEEDED'].includes(d.status) ? '<span class="wm ok">APPROVED</span>' : d.status === 'UNDONE' ? '<span class="wm">UNDONE</span>' : '<span class="wm">DRAFT · NOT APPROVED</span>';

const STAGE_HELP = { Understood: 'What you asked, turned into one LearnX command', 'Checked you': 'Your role, campus and the approvals this needs', 'Gathered data': 'Records found in the LearnX modules', 'Checked data': "The module's own validation", 'Built answer': 'The answer and its document', 'Built preview': 'Exactly what will be saved', Approvals: 'Who approved, and how', Saving: 'Written through the module', Verified: 'Read back after saving', Delivered: 'Effects: messages, receipts, notices' };
function trace() {
  const d = S.run; if (!d) return '<div class="empty">Each step appears here as it happens, with times. The same steps are kept in the proof.</div>';
  const said = Object.entries(d.args ?? {}).filter(([k, v]) => v != null && k !== 'student_ids').map(([k, v]) => `<span class="kv">${e(LABEL[k] ?? k.replace(/_/g, ' '))}: <b>${e(fmtVal(k, v))}</b> <i class="src">${e(d.sources?.[k] ?? 'typed')}</i></span>`).join('');
  return `<div class="card" style="margin-bottom:12px"><div class="eyebrow">You asked</div><p style="margin:4px 0 8px">“${e(d.utterance)}”</p><div class="eyebrow">I understood</div><p style="margin:4px 0 6px"><b>${e(d.description)}</b></p><div class="known">${said || '<span class="mut">No details needed</span>'}</div>${d.intake?.understood_by?.used ? `<div class="hint">Understood by ${e(d.intake.understood_by.used)}${d.intake.understood_by.model ? ' · ' + e(d.intake.understood_by.model) : ''}</div>` : ''}</div>
  <ol class="tl">${d.trace.map((s, i) => `<li class="${s.state}"><span class="m">${s.state === 'done' ? '✓' : s.state === 'failed' ? '!' : i + 1}</span><div><div class="t">${e(s.stage)}<time>${e(tIST(s.at))}</time></div><div class="d">${e(STAGE_HELP[s.stage] ?? '')}${s.detail && !/^[a-z_]+@\d/.test(s.detail) ? ` · ${e(String(s.detail).replace(/\b[0-9a-f]{10,}…?/g, '').replace(/ · $/, ''))}` : ''}</div></div></li>`).join('')}</ol>
  ${d.document ? `<div class="proofbox"><b>Document</b><div>${e(d.document.doc_no)}${d.document.number ? ' · ' + e(d.document.number) : ''} · ${e(d.document.status.toLowerCase())}</div></div>` : ''}

    <div class="proofbox"><div><b>Proof ledger</b> · ${d.proof.events} events</div><div class="${d.proof.ok ? 'okk' : 'bad-r'}">${d.proof.ok ? '✓ Hash chain intact' : '✕ Chain broken at ' + d.proof.brokenAt}</div><div class="mono">${e(String(d.proof.head ?? '').slice(0, 24))}…</div><button class="btn s" data-act="proof">Open proof</button><button class="btn s" data-act="out" data-f="workorder">Print work order</button></div>
    ${d.approvals.length ? `<div class="proofbox"><b>Approvals</b>${d.approvals.map(a => `<div>${e(({ PLAN: 'Plan approved', PREVIEW: 'Preview approved', OTP_SELF: 'Confirmed with OTP', CONFIRM_SELF: 'Confirmed (typed)', APPROVER: 'Approver decision' })[a.gate] ?? a.gate)} · ${e(a.name)} · ${e(tIST(a.at))}${a.reason ? ' · “' + e(a.reason) + '”' : ''}</div>`).join('')}</div>` : ''}`;
}

function page() {
  const L = S.list;
  if (S.view === 'agents') return AG.view(location.origin);
  if (S.view === 'reportcards') return RS.view();
  if (S.view === 'academics') return AC.view();
  if (['files', 'reports', 'ecosystem', 'settings'].includes(S.view)) return WS.page(S.view);
  if (S.view === 'verify') { const v = S.list; return `<div class="page" style="max-width:720px"><div class="eyebrow">Public · no sign-in needed</div><h1>Verify a report card</h1><p class="lede">Type the 12-character code printed at the bottom of a LearnX report card. A genuine card matches a card the school published, with the same pupil and results.</p>
    <form class="row" data-form="verify"><input id="vcode" class="opt" style="border-radius:8px;flex:1;min-width:200px;font:600 16px var(--f-mono);letter-spacing:.08em" placeholder="9E34-899E-1B33" aria-label="Verification code" autocomplete="off"><button class="btn p">Check</button></form>
    ${v ? (v.status === 'PUBLISHED' ? `<div class="banner" style="margin-top:14px"><h3>✓ Genuine · issued by ${e(v.school)}</h3><div class="tw"><table class="kvt"><tbody>${[['Pupil', v.pupil], ['Class', v.class], ['Term', `${v.term} ${v.session}`], ['Report', v.report], ['Overall', v.overall != null ? `${Number(v.overall).toFixed(2)}% · ${v.grade} ${v.remark}` : '—'], ['Position', v.position ? `${v.position} of ${v.in_class}` : '—'], ['Batch', v.batch_no], ['Code', v.code]].map(([k, x]) => `<tr><th>${k}</th><td>${e(x)}</td></tr>`).join('')}</tbody></table></div><div class="hint">Compare these with the printed card. If anything differs, the card has been altered.</div></div>`
      : `<div class="banner undone" style="margin-top:14px;border-color:var(--red)"><h3 style="color:var(--red)">✕ ${v.status === 'GENERATED' ? 'Not issued yet' : 'Not recognised'}</h3><div>${v.status === 'GENERATED' ? 'This card was generated but the school has not published it to parents.' : `No LearnX report card has the code ${e(v.code)}. Check the code, or contact the school.`}</div></div>`) : ''}</div>`; }
  if (S.view === 'inbox') return `<div class="page"><h1>Approvals</h1><p class="lede">Requests waiting for you. You see exactly what will be saved before you approve.</p>
    ${S.notes.length ? `<div class="card" style="margin-bottom:14px"><div class="eyebrow">Notifications</div>${S.notes.map(n => `<div style="padding:4px 0;border-bottom:1px solid var(--line)"><b>${e(n.type.replace('_', ' ').toLowerCase())}</b> · ${e(n.run)} ${n.by ? '· by ' + e(n.by) : ''}${n.text ? ' · ' + e(n.text) : ''}</div>`).join('')}</div>` : ''}
    ${!L ? '<div class="empty">Loading…</div>' : !L.length ? '<div class="empty">Nothing is waiting for you.</div>' : `<div class="stack">${L.map(r => `<div class="card"><div class="row" style="margin:0;justify-content:space-between"><b>${e(r.description)}</b><span class="mono">${e(r.run_no)}</span></div>
      <div class="hint">From ${e(r.by)} · ${e(dIST(r.at))} · "${e(r.utterance)}"</div>${r.preview.model.title ? `<div style="font-weight:700;margin-top:6px">${e(r.preview.model.title)}</div><div class="hint" style="margin:0">${e(r.preview.model.sub ?? '')}</div>` : ''}${r.preview.model.type === 'ops' && r.preview.model.fields?.length ? `<div class="known">${r.preview.model.fields.map(k => `<span class="kv">${e(r.preview.model.labels[k])}: <b>${e(fmtVal(k, r.preview.model[k]))}</b></span>`).join('')}</div>` : ''}${r.preview.model.table?.rows?.length ? `<div class="tw" style="margin:6px 0;max-height:200px;overflow:auto"><table><thead><tr>${r.preview.model.table.columns.map(c => `<th>${e(String(c).replace(/_/g, ' '))}</th>`).join('')}</tr></thead><tbody>${r.preview.model.table.rows.map(x => `<tr>${r.preview.model.table.columns.map(c => `<td>${e(x[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}<div class="known">${Object.entries(r.preview.model).filter(([k]) => r.preview.model.type !== 'ops' && LABEL[k] && !['campus_id'].includes(k)).map(([k, v]) => `<span class="kv">${e(LABEL[k])}: <b>${e(fmtVal(k, v))}</b></span>`).join('')}</div>
      ${(r.preview.checks.effects ?? []).map(x => `<div class="ck"><span class="i">→</span>${e(x)}</div>`).join('')}
      <div class="row">${r.module === 'finance' ? (r.step_up_approver ?? S.inboxStep) === 'CONFIRM' ? `<label class="cfm"><input type="checkbox" id="cf-${r.id}"> I confirm this money action</label>` : `<input id="otp-${r.id}" class="opt" style="border-radius:7px;width:110px" placeholder="OTP" inputmode="numeric" aria-label="OTP">` : ''}<input id="cm-${r.id}" class="opt" style="border-radius:7px;flex:1" placeholder="Comment (optional)" aria-label="Comment">
      <button class="btn g" data-act="decide" data-id="${r.id}" data-d="APPROVE">Approve</button><button class="btn d" data-act="decide" data-id="${r.id}" data-d="REJECT">Reject</button></div><div class="hint">${r.module !== 'finance' ? 'Your decision is recorded in the proof.' : S.inboxStep === 'CONFIRM' ? 'Money actions: tick to confirm. Your name and time are recorded in the proof.' : S.auth ? 'Approve with the code from your authenticator app.' : `Demo OTP for ${e(S.caps.user.name)}: ${DEMO_OTP[S.user] ?? '—'}`}</div></div>`).join('')}</div>`}</div>`;
  if (S.view === 'history') return `<div class="page"><h1>Run history</h1><p class="lede">Every request, what happened, and whether its proof is intact.</p>${!L ? '<div class="empty">Loading…</div>' : `<div class="tw"><table><thead><tr><th>Run</th><th>When</th><th>By</th><th>Channel</th><th>Request</th><th>Command</th><th>Status</th><th>Proof</th></tr></thead><tbody>
    ${L.map(r => `<tr data-act="open-run" data-id="${r.id}" style="cursor:pointer"><td class="mono">${e(r.run_no)}</td><td>${e(dIST(r.at))}</td><td>${e(r.by)}</td><td>${e(({ canvas: 'Canvas', mcp: 'AI agent (MCP)', 'visitor-widget': 'Visitor', api: 'API' })[r.channel] ?? r.channel)}${r.client ? `<div class="hint" style="margin:0">${e(r.client)}</div>` : ''}</td><td>${e(r.utterance)}</td><td>${e(r.function)}</td><td><span class="status ${r.status}">${e(r.status)}</span></td><td>${r.proof_ok ? '<span class="ok-g">✓</span>' : '<span class="bad-r">✕</span>'}</td></tr>`).join('')}</tbody></table></div>`}</div>`;
  if (S.view === 'automations') return `<div class="page"><h1>Automations</h1><p class="lede">Rules that run on a standing approval, inside their caps. Create one by saying it in the Canvas, e.g. “every weekday at 10 am remind parents with dues over 10000”.</p>${!L ? '<div class="empty">Loading…</div>' : !L.length ? '<div class="empty">No rules yet.</div>' : `<div class="stack">${L.map(r => `<div class="card"><div class="row" style="margin:0;justify-content:space-between"><b>${e(r.id)}</b><span class="status SUCCEEDED">ENABLED</span></div><p class="rule">“${e(r.sentence)}”</p><div class="known"><span class="kv">Caps: <b>${e(fmtVal('caps', r.caps))}</b></span><span class="kv">Owner: <b>${e(r.owner)}</b></span></div></div>`).join('')}</div>`}</div>`;
  if (S.view === 'health') return `<div class="page"><h1>Command health</h1><p class="lede">Each command's connection to its LearnX module is tested on deploy and every hour. A command that isn't connected is hidden, never offered and then broken.</p>${!L ? '<div class="empty">Loading…</div>' : `<div class="tw"><table><thead><tr><th>Command</th><th>Module</th><th>Connector</th><th>Status</th></tr></thead><tbody>${L.commands.map(c => `<tr><td><b>${e(c.name)}</b></td><td>${e(c.module)}</td><td class="mono">${e(c.connector)}</td><td>${c.status === 'GREEN' ? '<span class="status SUCCEEDED">GREEN</span>' : '<span class="status FAILED">' + e(c.status) + ' · hidden</span>'}</td></tr>`).join('')}</tbody></table></div>`}</div>`;
  return '';
}
function modal() {
  const m = S.modal;
  let body;
  if (m.kind === 'html') body = `<iframe id="mframe" title="${e(m.title)}" srcdoc="${e(m.body)}"></iframe>`;
  else if (m.kind === 'share') body = `<div style="padding:16px 18px" class="stack"><p style="margin:0">${S.mode === 'http' ? 'A secure link to this one document. It opens without signing in, expires in 24 hours, and cannot be changed to open anything else. Copied to your clipboard.' : 'In this demo the engine runs inside the page, so links cannot be opened elsewhere. On the LearnX server this is a signed link that opens without signing in and expires in 24 hours.'}</p>
    <input class="opt" style="border-radius:8px;width:100%;font:13px var(--f-mono)" readonly value="${e(m.link)}" aria-label="Link">
    <div class="row"><a class="btn p" href="https://wa.me/?text=${encodeURIComponent(m.doc.title + ' ' + (S.mode === 'http' ? m.link : ''))}" target="_blank" rel="noopener">WhatsApp</a><a class="btn" href="mailto:?subject=${encodeURIComponent(m.doc.title)}&body=${encodeURIComponent((S.mode === 'http' ? m.link : m.doc.doc_no))}">Email</a><button class="btn" data-act="ws-file" data-f="pdf" data-doc="${e(m.doc.id)}">Download PDF</button></div></div>`;
  else if (m.kind === 'proof') body = `<div style="overflow:auto;max-height:70vh"><div class="lineage" style="margin:12px">${m.proof.verify.ok ? '✓ Hash chain intact' : '✕ Broken'} · ${m.proof.verify.events} events · head <span class="mono">${e(String(m.proof.verify.head).slice(0, 20))}…</span></div><table><thead><tr><th>#</th><th>Event</th><th>At</th><th>Hash</th><th>Previous</th></tr></thead><tbody>${m.proof.events.map(x => `<tr><td>${x.seq}</td><td>${e(x.type)}</td><td>${e(tIST(x.at))}</td><td class="mono">${e(x.hash.slice(0, 12))}…</td><td class="mono">${e(x.prev_hash.slice(0, 12))}${x.prev_hash.length > 12 ? '…' : ''}</td></tr>`).join('')}</tbody></table></div>`;
  else body = `<pre>${e(m.body)}</pre>`;
  return `<div class="modal" data-act="close-modal"><div class="in" role="dialog" aria-label="${e(m.title)}"><div class="hd"><b>${e(m.title)}</b><span class="row" style="margin:0">${m.kind === 'text' ? '<button class="btn s" data-act="copy">Copy</button>' : ''}${m.print ? '<button class="btn s p" data-act="print-frame">🖨 Print / Save as PDF</button>' : ''}${m.href ? `<a class="btn s p" href="${e(m.href)}" target="_blank" rel="noopener">Open / download</a>` : ''}<button class="btn s" data-act="close">Close</button></span></div>${body}</div></div>`;
}

// ── Events ──────────────────────────────────────────────────────────────────
document.addEventListener('click', ev => {
  const t = ev.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'ag-wo') { AG.workOrder(t.dataset.run).then(w => { if (w) { S.modal = { title: w.title, kind: 'html', body: w.body }; render(); } }); return; }
  if (a.startsWith('ag-')) return AG.handlers[a]?.(t);
  if (a.startsWith('rc-')) return RS.handlers[a]?.(t);
  if (a.startsWith('ac-')) return AC.handlers[a]?.(t);
  if (a === 'rcout') return showOutput(t.dataset.f, t.dataset.s, t.dataset.b);
  // Edition 10 · workspace, quick actions, documents, reports, settings
  const docById = id => [S.doc?.document, ...(WS.W.files ?? []), ...S.msgs.map(x => x.card?.document)].find(d => d && d.id === id);
  const ws = {
    'ws-tab': () => { WS.W.tab = t.dataset.t; S.mtab = 'result'; if (t.dataset.t === 'files' && !WS.W.files) WS.load('files'); render(); },
    'ws-file': async () => { let d = docById(t.dataset.doc); if (!d) { try { d = (await api('GET', `/documents/${encodeURIComponent(t.dataset.doc)}`)).document; } catch (err) { return toast(err.message); } } WS.file(t.dataset.f, d); },
    'ws-share': () => WS.share(docById(t.dataset.doc) ?? S.doc?.document),
    'ws-sort': () => { const k = t.dataset.k, ti = Number(t.dataset.t); WS.W.sort = WS.W.sort?.k === k && WS.W.sort.t === ti ? (WS.W.sort.d > 0 ? { k, t: ti, d: -1 } : null) : { k, t: ti, d: 1 }; render(); },
    'ws-files-reload': () => WS.load('files'),
    'qa-toggle': () => { WS.W.qa = !WS.W.qa; WS.W.qaForm = null; render(); }, 'qa-close': () => { WS.W.qa = false; WS.W.qaForm = null; render(); },
    'qa-group': () => { WS.W.qaGroup = t.dataset.g; WS.W.qaForm = null; render(); }, 'qa-back': () => { WS.W.qaForm = null; render(); },
    'qa-run': () => WS.runQuick(t.dataset.g, Number(t.dataset.i)),
    'rep-run': () => { const p = $('#rep-period')?.value ?? 'this month'; S.view = 'canvas'; send(`${t.dataset.t}${t.dataset.p === 'none' || t.dataset.p === 'year' ? '' : ' ' + p}`); },
    'vault-search': async () => { const q = $('#vault-q')?.value ?? ''; WS.W.files = await api('GET', '/documents?q=' + encodeURIComponent(q)); render(); },
    'print-frame': () => { try { $('#mframe').contentWindow.print(); } catch { toast('Use your browser’s print command.'); } },
  };
  if (ws[a]) return ws[a]();
  if (a === 'close-modal' && ev.target !== t) return;
  ({
    say: () => send(t.dataset.t), prefill: () => { S.draft = t.dataset.t; S.mtab = 'conv'; render(); $('#say')?.focus(); },
    respond: () => respond(t.dataset.f, t.dataset.v, t.dataset.l), open: async () => { await openRun(t.dataset.id); S.mtab = 'result'; render(); },
    'open-run': async () => { await openRun(t.dataset.id); S.view = 'canvas'; render(); },
    'plan-ok': () => approvePlan(t.dataset.id), 'plan-no': () => rejectPlan(t.dataset.id),
    edit: () => { S.editing = t.dataset.k; render(); const i = $(`[data-edit="${t.dataset.k}"]`); i?.focus(); },
    approve: () => { S.otp = $('#otp')?.value ?? ''; S.reason = $('#reason')?.value ?? ''; S.confirm = $('#confirm')?.checked === true; approvePreview(); }, cancel: () => cancelRun(), undo: () => undoRun(),
    out: () => showOutput(t.dataset.f), proof: () => showProof(), close: () => { S.modal = null; render(); }, 'close-modal': () => { S.modal = null; render(); },
    copy: async () => { try { await navigator.clipboard.writeText(S.modal.body); toast('Copied'); } catch { toast('Select the text and copy it'); } },
    view: () => t.dataset.v ? (t.dataset.v === 'canvas' ? (S.view = 'canvas', render()) : openList(t.dataset.v)) : null,
    decide: () => decide(t.dataset.id, t.dataset.d), mic: () => voice('say'), 'mic-edit': () => voice('edit'),
    mtab: () => { S.mtab = t.dataset.t; render(); }, 'trace-toggle': () => { S.showTrace = !S.showTrace; S.mtab = 'trace'; render(); },
    logout: async () => { await fetch('/api/v1/cc/auth/logout', { method: 'POST', headers: { 'x-requested-with': 'learnx' } }); location.replace('/login.html'); },
    toastnav: () => toast(`${t.dataset.n} is the normal LearnX module screen. The Command Centre works through it, it doesn't replace it.`),
  })[a]?.();
});
document.addEventListener('submit', ev => {
  ev.preventDefault(); const f = ev.target;
  if (f.dataset.form?.startsWith('ag-')) return AG.forms[f.dataset.form]?.(f);
  if (f.dataset.form?.startsWith('rc-')) return RS.forms[f.dataset.form]?.(f);
  if (f.dataset.form?.startsWith('ac-')) return AC.forms[f.dataset.form]?.(f);
  if (f.dataset.form === 'verify') { const c = $('#vcode').value.trim(); if (c) api('GET', '/public/verify/' + encodeURIComponent(c)).then(v => { S.list = v; render(); }).catch(err => toast(err.message)); return; }
  if (f.dataset.form === 'say') send($('#say').value);
  if (f.dataset.form === 'qa') return WS.submitQuick(f);
  if (f.dataset.form === 'settings') { const v = f.querySelector('input[name="stepUp"]:checked')?.value; api('POST', '/settings/approvals', { stepUp: v }).then(r => { WS.W.settings = r; S.inboxStep = r.effective; toast('Saved. Approvals now use: ' + (r.effective === 'CONFIRM' ? 'typed confirmation' : r.effective === 'AUTHENTICATOR' ? 'authenticator code' : 'SMS OTP')); }).catch(err => toast(err.message)); }
  if (f.dataset.form === 'respond') { const v = f.v.value.trim(); if (v) respond(f.dataset.f, v); }
  if (f.dataset.form === 'edit') { const v = $('#editbar').value.trim(); if (v) editText(v); }
});
document.addEventListener('keydown', ev => {
  if (ev.target.id === 'say' && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(ev.target.value); }
  if (ev.target.id === 'ag-req' && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); ev.target.form.requestSubmit(); }
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); S.view = 'canvas'; S.mtab = 'conv'; render(); $('#say')?.focus(); }
  if (ev.key === 'Escape') { if (S.modal) { S.modal = null; render(); } else if (S.editing) { S.editing = null; render(); } }
  if (ev.target.dataset?.edit && ev.key === 'Enter') { ev.preventDefault(); commitEdit(ev.target); }
  if (ev.target.dataset?.act === 'edit' && ev.key === 'Enter') ev.target.click();
  if (ev.target.id === 'kq' && ev.key === 'Enter') { const v = ev.target.value; S.view = 'canvas'; send(v); }
  if (ev.target.id === 'vault-q' && ev.key === 'Enter') { ev.preventDefault(); $('[data-act="vault-search"]')?.click(); }
});
document.addEventListener('input', ev => { if (RS.onInput(ev) || AC.onInput(ev)) return; if (ev.target.id === 'ag-req') AG.A.draft = ev.target.value; if (ev.target.id === 'say') { S.draft = ev.target.value; grow(ev.target); }
  if (ev.target.id === 'ws-filter') { WS.W.filter = ev.target.value; render(); return; }
  if (ev.target.id === 'confirm') S.confirm = ev.target.checked; if (ev.target.id === 'otp') S.otp = ev.target.value; if (ev.target.id === 'reason') S.reason = ev.target.value; });
document.addEventListener('change', ev => {
  if (ev.target.dataset?.rc) { RS.onChange(ev); return; }
  if (AC.onChange(ev)) return;
  if (ev.target.id === 'persona') switchUser(ev.target.value);
  if (ev.target.id === 'campus') { S.campus = ev.target.value; toast(`Scope: ${ev.target.selectedOptions[0].text}`); }
  if (ev.target.dataset?.edit && ev.target.tagName === 'SELECT') commitEdit(ev.target);
});
document.addEventListener('focusout', ev => { if (ev.target.dataset?.edit && ev.target.tagName === 'INPUT') setTimeout(() => { if (S.editing === ev.target.dataset.edit) commitEdit(ev.target); }, 0); });
function commitEdit(el) {
  const k = el.dataset.edit; const cur = S.run.preview.model[k]; let v = el.value;
  S.editing = null;
  if (k.endsWith('_paise')) v = Math.round(Number(String(v).replace(/[₹,\s]/g, '')) * 100);
  else if (Array.isArray(cur)) v = String(v).split(/[,\s]+/).filter(Boolean).map(x => k === 'absent_rolls' ? Number(x) : x);
  if (JSON.stringify(v) === JSON.stringify(cur)) return render();
  editField(k, v);
}

boot().catch(err => { $('#app').innerHTML = `<div class="empty" style="grid-column:1/-1">The Command Centre could not start: ${e(err.message)}</div>`; });
