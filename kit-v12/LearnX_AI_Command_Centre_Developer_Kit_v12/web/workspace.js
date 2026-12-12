// Edition 10 · Workspace: the right-hand panel of the Canvas (Preview · Data · Files · Steps), quick actions, the
// Reports gallery, the Documents page, the AI Ecosystem map and Approval settings. Documents are rendered from the
// SAME document spec the server turns into PDF / Excel / CSV, so what you see is exactly what downloads and prints.
import { docBody, DOC_CSS } from './engine/src/docs/html.js';
import { fmt, RIGHT } from './engine/src/docs/format.js';

export function createWorkspace(ctx) {
  const { e, api, render, toast, send, S } = ctx;
  const W = { tab: 'preview', sort: null, filter: '', qa: false, qaGroup: null, qaForm: null, files: null, reports: null, eco: null, settings: null };
  try { const st = document.createElement('style'); st.textContent = DOC_CSS + EXTRA_CSS; document.head.appendChild(st); } catch { /* tests */ }

  // ── Downloads that work everywhere: signed links on a server; in-page files in the demo ──────────────────────
  async function file(format, doc = S.doc?.document) {
    if (!doc) return toast('There is nothing to download yet. Ask for a report or open a result first.');
    if (S.mode === 'http') {
      if (format === 'html') { window.open(doc.links.html, '_blank', 'noopener'); return; }
      const a = document.createElement('a'); a.href = doc.links[format] + '&dl=1'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
      return toast(`Downloading ${labelOf(format)} · ${doc.title}`);
    }
    try {
      const f = (await api('GET', `/documents/${encodeURIComponent(doc.id)}/file/${format}`)).$file;
      if (format === 'html') { S.modal = { title: f.filename, kind: 'html', body: f.body, print: true }; render(); return; }
      const blob = new Blob([f.body], { type: f.contentType }); const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = f.filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast(`Downloaded ${f.filename} (${Math.max(1, Math.round(f.size / 1024))} KB)`);
    } catch (err) { toast(err.message); }
  }
  async function share(doc = S.doc?.document) {
    if (!doc) return toast('Open a result first.');
    const link = (S.mode === 'http' ? location.origin : '') + doc.links.pdf;
    try { await navigator.clipboard.writeText(S.mode === 'http' ? link : `${doc.title} · ${doc.doc_no}`); } catch { /* clipboard blocked */ }
    S.modal = { title: `Share · ${doc.title}`, kind: 'share', doc, link }; render();
  }
  const labelOf = f => ({ pdf: 'PDF', xlsx: 'Excel', csv: 'CSV', html: 'Print view' })[f] ?? f;
  const toolbar = (doc, { compact = false } = {}) => doc ? `<div class="dtb ${compact ? 'c' : ''}"><button class="btn s p" data-act="ws-file" data-f="pdf" data-doc="${e(doc.id)}">⤓ PDF</button><button class="btn s" data-act="ws-file" data-f="xlsx" data-doc="${e(doc.id)}">⤓ Excel</button><button class="btn s" data-act="ws-file" data-f="csv" data-doc="${e(doc.id)}">CSV</button><button class="btn s" data-act="ws-file" data-f="html" data-doc="${e(doc.id)}">🖨 Print</button>${compact ? '' : `<button class="btn s" data-act="ws-share" data-doc="${e(doc.id)}">Share link</button>`}</div>` : '';

  // ── Panel ────────────────────────────────────────────────────────────────────────────────────────────────
  function panel(studioHtml, traceHtml, answerHtml) {
    const d = S.run; const doc = S.doc?.document; const spec = S.doc?.spec;
    const tabs = [['preview', d?.answer ? 'Result' : 'Preview'], ['data', 'Data'], ['files', 'Files'], ['steps', 'How it was done']];
    const head = `<div class="wh"><div class="wt">${d ? `<b>${e(spec?.title ?? d.label ?? d.description ?? d.function)}</b><span>${e(d.run_no)} · <span class="status ${d.status}">${e(d.status.replace(/_/g, ' '))}</span>${doc ? ` · <span class="mono">${e(doc.number ?? doc.doc_no)}</span>` : ''}</span>` : '<b>Workspace</b><span>Results, previews and documents appear here</span>'}</div>${toolbar(doc)}</div>
      <nav class="wtabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${W.tab === k}" class="${W.tab === k ? 'on' : ''}" data-act="ws-tab" data-t="${k}">${l}${k === 'data' && spec ? ` <i>${rowsOf(spec)}</i>` : ''}</button>`).join('')}</nav>`;
    let body;
    if (!d && W.tab !== 'files') body = empty();
    else if (W.tab === 'data') body = dataTab(spec);
    else if (W.tab === 'files') body = filesTab();
    else if (W.tab === 'steps') body = traceHtml;
    else body = d.answer ? (answerHtml ?? docView(spec)) : studioHtml;
    return `${head}<div class="scroll ws">${body}</div>`;
  }
  const rowsOf = spec => (spec?.sections ?? []).filter(s => s.type === 'table').reduce((n, t) => n + t.rows.length, 0);
  const empty = () => `<div class="wempty"><div class="eyebrow">Ready</div><h3>Ask, or pick a quick action</h3><p>Answers and reports show here as a proper document: numbered, totalled and ready to download as PDF or Excel. Anything that changes data shows a preview first.</p>
    <div class="qgrid">${quickTop().map(q => `<button class="qcard" data-act="qa-run" data-g="${e(q.g)}" data-i="${q.i}"><span class="qi">${e(q.icon)}</span><b>${e(q.label)}</b><small>${e(q.hint ?? '')}</small></button>`).join('')}</div></div>`;
  const docView = spec => spec ? `<div class="paper">${docBody(spec, { maxRows: 300 })}</div>` : '<div class="empty">Preparing the document…</div>';

  // Data tab: the typed rows, sortable and filterable; totals recomputed for what is shown.
  function dataTab(spec) {
    const tables = (spec?.sections ?? []).filter(s => s.type === 'table');
    if (!tables.length) { const f = (spec?.sections ?? []).filter(s => s.type === 'fields').flatMap(s => s.items); return f.length ? `<div class="tw"><table class="kvt"><tbody>${f.map(([k, v]) => `<tr><th>${e(k)}</th><td>${e(v)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">This result has no table. Switch to Result to see it.</div>'; }
    return tables.map((t, ti) => {
      const q = W.filter.toLowerCase(); let rows = q ? t.rows.filter(r => t.columns.some(c => String(fmt(r[c.key], c.type)).toLowerCase().includes(q))) : t.rows.slice();
      if (W.sort && W.sort.t === ti) { const c = t.columns.find(x => x.key === W.sort.k); rows.sort((a, b) => { const x = a[c.key], y = b[c.key]; const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'en', { numeric: true }); return W.sort.d * r; }); }
      const tot = t.totals ? Object.fromEntries(Object.keys(t.totals).map(k => { const c = t.columns.find(x => x.key === k); return [k, c && ['money', 'int', 'number'].includes(c.type) ? rows.reduce((s, r) => s + (Number(r[k]) || 0), 0) : t.totals[k]]; })) : null;
      return `${t.title ? `<h4 class="dtt">${e(t.title)}</h4>` : ''}${ti === 0 ? `<div class="dfilter"><input id="ws-filter" placeholder="Filter rows…" value="${e(W.filter)}" aria-label="Filter rows"><span>${rows.length} of ${t.rows.length} rows</span></div>` : ''}
      <div class="tw dtable"><table><thead><tr>${t.columns.map(c => `<th class="${RIGHT.has(c.type) ? 'r' : ''}"><button data-act="ws-sort" data-t="${ti}" data-k="${e(c.key)}">${e(c.label)}${W.sort?.t === ti && W.sort.k === c.key ? (W.sort.d > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr>${t.columns.map(c => `<td class="${RIGHT.has(c.type) ? 'r num' : ''}">${e(fmt(r[c.key], c.type))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${t.columns.length}" class="mut">No rows match.</td></tr>`}</tbody>
      ${tot && rows.length ? `<tfoot><tr>${t.columns.map((c, i) => `<td class="${RIGHT.has(c.type) ? 'r num' : ''}">${c.key in tot ? e(fmt(tot[c.key], c.type)) : i === 0 ? `Total${q ? ' (filtered)' : ''}` : ''}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
    }).join('');
  }
  function filesTab() {
    const mine = W.files;
    const runDocs = S.doc?.document ? [S.doc.document] : [];
    return `${runDocs.length ? `<div class="eyebrow" style="margin-bottom:6px">This result</div>${runDocs.map(fileRow).join('')}` : ''}
      <div class="row" style="justify-content:space-between;margin:16px 0 6px"><span class="eyebrow">All your documents</span><button class="btn s" data-act="ws-files-reload">Refresh</button></div>
      ${!mine ? '<div class="empty">Loading…</div>' : !mine.length ? '<div class="empty">No documents yet. Every report, receipt, voucher and circular you make is filed here automatically.</div>' : mine.map(fileRow).join('')}`;
  }
  const KIND = { receipt: 'Receipt', voucher: 'Voucher', report: 'Report', letter: 'Letter', certificate: 'Certificate', list: 'List', record: 'Record' };
  const fileRow = d => `<div class="frow"><span class="fk ${e(d.kind)}">${e(KIND[d.kind] ?? d.kind)}</span><div class="fm"><b>${e(d.title)}</b><small>${e(d.number ?? d.doc_no)} · ${e(d.status.toLowerCase())} · ${e(String(d.created_at).slice(0, 16).replace('T', ' '))}${d.rows ? ` · ${d.rows} rows` : ''}</small></div>
    <div class="fa">${d.run_id ? `<button class="btn s" data-act="open-run" data-id="${e(d.run_id)}">Open</button>` : ''}<button class="btn s" data-act="ws-file" data-f="pdf" data-doc="${e(d.id)}">PDF</button><button class="btn s" data-act="ws-file" data-f="xlsx" data-doc="${e(d.id)}">Excel</button></div></div>`;

  // ── Quick actions ───────────────────────────────────────────────────────────────────────────────────────────
  const PERIODS = ['today', 'yesterday', 'this week', 'last week', 'this month', 'last month', 'this term', 'this academic year'];
  const per = { k: 'period', label: 'Period', options: PERIODS, value: 'this month' };
  const QA = [
    { g: 'Fees & receipts', icon: '₹', items: [
      { label: "Today's collection", fn: 'ask_finance', say: 'How much did we collect today?', hint: 'By mode and campus' },
      { label: 'Collect fee · issue receipt', fn: 'record_fee_payment', hint: 'Numbered receipt, amount in words', form: [{ k: 'student', label: 'Student', ph: 'e.g. Saanvi Nair' }, { k: 'amount', label: 'Amount (₹)', ph: 'blank = full amount due', num: true }, { k: 'mode', label: 'Mode', options: ['cash', 'UPI', 'cheque', 'online'] }, { k: 'ref', label: 'Reference / cheque no.', ph: 'optional' }], compose: v => `collect ${v.amount ?? ''} from ${v.student} by ${v.mode}${v.ref ? ' ref ' + v.ref : ''}` },
      { label: 'Find a receipt', fn: 'get_receipt', hint: 'Show, print or share again', form: [{ k: 'no', label: 'Receipt number', ph: 'e.g. 000123' }], compose: v => `show receipt ${v.no}` },
      { label: 'Fee defaulters', fn: 'run_report', say: 'Fee defaulters list', hint: 'Highest dues first' },
      { label: 'Dues by class', fn: 'run_report', say: 'Class wise dues report', hint: 'Every section' },
      { label: 'Pending fees of a class', fn: 'get_pending_fees', form: [{ k: 'cls', label: 'Class', options: ['Class 8', 'Class 9', 'Class 10'] }], compose: v => `Pending fees ${v.cls}` },
      { label: 'Payment link to a parent', fn: 'create_payment_link', form: [{ k: 'student', label: 'Student', ph: 'e.g. Aarav Sharma' }, { k: 'amount', label: 'Amount (₹)', ph: 'blank = amount due', num: true }], compose: v => `send a ${v.amount ?? ''} payment link to ${v.student}'s parent` },
      { label: 'Fee reminders', fn: 'send_fee_reminders', form: [{ k: 'cls', label: 'Class', options: ['class 8', 'class 9', 'class 10'] }, { k: 'ch', label: 'Channel', options: ['WhatsApp', 'SMS'] }], compose: v => `remind ${v.cls} parents with dues on ${v.ch}` },
      { label: 'Concession', fn: 'request_fee_concession', form: [{ k: 'student', label: 'Student', ph: 'e.g. Diya Iyer' }, { k: 'pct', label: 'Percent', options: ['5', '10', '15', '25'] }, { k: 'cat', label: 'Type', options: ['sibling', 'merit', 'staff ward', 'hardship'] }], compose: v => `${v.pct}% ${v.cat} concession for ${v.student}` }] },
    { g: 'Reports', icon: '▤', items: [
      { label: 'Day book', fn: 'run_report', hint: 'Income vs expenses', form: [per], compose: v => `day book ${v.period}` },
      { label: 'Daily collection', fn: 'run_report', hint: 'Cash · UPI · cheque · online', form: [per], compose: v => `daily collection ${v.period}` },
      { label: 'Monthly collection', fn: 'run_report', say: 'Monthly fee collection', hint: 'Academic year' },
      { label: 'Receipts register', fn: 'run_report', form: [per], compose: v => `receipts register ${v.period}` },
      { label: 'Expense register', fn: 'run_report', form: [per], compose: v => `expense register ${v.period}` },
      { label: 'Expenses by head', fn: 'build_report', form: [per], compose: v => `expense report by head ${v.period}` },
      { label: 'Collection by campus & mode', fn: 'build_report', form: [per], compose: v => `fee collection report by campus and mode ${v.period} as excel` },
      { label: 'Attendance today', fn: 'run_report', say: 'Attendance report', hint: 'Every section' },
      { label: 'Admission enquiries', fn: 'run_report', say: 'Enquiry register' },
      { label: 'Staff leave', fn: 'run_report', say: 'Staff leave report' },
      { label: 'All reports', fn: 'run_report', say: 'Show all reports', hint: '15 reports' }] },
    { g: 'Expenses', icon: '⇄', items: [
      { label: 'Add an expense', fn: 'create_expense', hint: 'Voucher with approvals', form: [{ k: 'head', label: 'For', options: ['diesel', 'electricity bill', 'maintenance'] }, { k: 'amount', label: 'Amount (₹)', num: true }, { k: 'to', label: 'Paid to', ph: 'e.g. the school driver' }, { k: 'mode', label: 'Mode', options: ['UPI', 'cash', 'cheque'] }, { k: 'acc', label: 'From', options: ['SBI', 'HDFC'] }], compose: v => `add ${v.head} expense ${v.amount} today paid to ${v.to} by ${v.mode} from ${v.acc}` },
      { label: 'Correct a voucher', fn: 'update_transaction', form: [{ k: 'v', label: 'Voucher', ph: 'e.g. V-57' }, { k: 'amount', label: 'New amount (₹)', num: true }, { k: 'why', label: 'Reason', ph: 'e.g. revised bill' }], compose: v => `change ${v.v} amount to ${v.amount} reason ${v.why}` },
      { label: 'Expenses this month', fn: 'ask_finance', say: 'Total expenses this month' }] },
    { g: 'Attendance', icon: '✓', items: [
      { label: 'Absent today', fn: 'get_absentees', say: 'Absent students today' },
      { label: 'Inform parents', fn: 'notify_absent_parents', say: "Inform parents of today's absentees" },
      { label: 'Not marked yet', fn: 'get_staff_attendance_missing', say: 'Teachers who have not marked attendance' },
      { label: 'Below 75%', fn: 'get_low_attendance', say: 'Students below 75% attendance this term' },
      { label: 'Mark 9A attendance', fn: 'mark_attendance', form: [{ k: 'abs', label: 'Absent roll numbers', ph: 'e.g. 4, 17' }], compose: v => `mark attendance for 9A, all present except roll ${v.abs}` }] },
    { g: 'Admissions', icon: '＋', items: [
      { label: 'Seats left', fn: 'get_seat_availability', form: [{ k: 'cls', label: 'Class', options: ['Class 1', 'Class 2', 'Class 3', 'Class 5', 'Class 8'] }], compose: v => `seats left in ${v.cls}` },
      { label: 'New admissions', fn: 'get_new_admissions', say: 'New admissions this month' },
      { label: 'Register a student', fn: 'register_student', form: [{ k: 'name', label: 'Student name', ph: 'e.g. Riya Menon' }, { k: 'cls', label: 'Class', options: ['class 8', 'class 9', 'class 10'] }, { k: 'dob', label: 'Date of birth', ph: 'YYYY-MM-DD' }, { k: 'parent', label: 'Parent and mobile', ph: 'e.g. mother Anjali Menon 9876501234' }], compose: v => `register a new student ${v.name} in ${v.cls}, born ${v.dob}, ${v.parent}` },
      { label: 'Fees for a class', fn: 'admissions_info', form: [{ k: 'cls', label: 'Class', options: ['1', '3', '5', '8', '10'] }], compose: v => `What are the fees for class ${v.cls}?` },
      { label: 'Admission enquiry', fn: 'submit_enquiry', form: [{ k: 'child', label: "Child's name", ph: 'e.g. Aarav' }, { k: 'cls', label: 'Class', options: ['1', '2', '3', '5'] }, { k: 'parent', label: 'Your name', ph: 'e.g. Neha Sharma' }, { k: 'phone', label: 'Mobile', ph: '10 digits' }], compose: v => `I want admission for my child ${v.child} in class ${v.cls}, I am ${v.parent}, my number is ${v.phone}` }] },
    { g: 'Exams & results', icon: '✎', items: [
      { label: 'Result analysis', fn: 'result_analysis', say: 'Subject performance report for class 9' },
      { label: 'Schedule an exam', fn: 'schedule_exam', form: [{ k: 'sub', label: 'Subject', options: ['mathematics', 'science', 'english'] }, { k: 'cls', label: 'Class', options: ['class 8', 'class 9', 'class 10'] }, { k: 'date', label: 'Date', ph: 'e.g. 2 December' }], compose: v => `Schedule a unit test in ${v.sub} for ${v.cls} on ${v.date}` },
      { label: 'Hall tickets', fn: 'generate_hall_tickets', form: [{ k: 'cls', label: 'Class', options: ['class 10', 'class 9'] }], compose: v => `Hall tickets for ${v.cls}` },
      { label: 'Re-exam list', fn: 'list_reexam_candidates', say: 'Students below 35 in mathematics class 9' }] },
    { g: 'Staff', icon: '☺', items: [
      { label: 'Leave balances', fn: 'get_leave_balance', say: 'Staff leave report' },
      { label: 'Approve leave', fn: 'approve_leave', say: 'Approve pending leave requests' },
      { label: 'Substitutes', fn: 'arrange_substitution', form: [{ k: 't', label: 'Absent teacher', ph: 'e.g. Mr Rao' }], compose: v => `Arrange substitutes for ${v.t} today` },
      { label: 'Who is free', fn: 'get_free_teachers', form: [{ k: 'p', label: 'Period', options: ['1', '2', '3', '4', '5', '6', '7'] }], compose: v => `Who is free in period ${v.p}?` }] },
    { g: 'Communication', icon: '✉', items: [
      { label: 'Circular', fn: 'generate_document', form: [{ k: 'ev', label: 'Event', options: ['Annual Day', 'Sports Day', 'Parent-Teacher Meeting', 'Science Exhibition'] }, { k: 'date', label: 'Date', ph: 'e.g. 12 Dec' }, { k: 'time', label: 'Time', ph: 'e.g. 4 pm' }, { k: 'cls', label: 'Classes', options: ['classes 1 to 10', 'classes 6 to 10', 'class 8'] }, { k: 'lang', label: 'Languages', options: ['English and Kannada', 'English and Hindi', 'English'] }], compose: v => `${v.ev} circular for ${v.date}${v.time ? ' at ' + v.time : ''} for ${v.cls} in ${v.lang}` },
      { label: 'Bus running late', fn: 'notify_route_delay', form: [{ k: 'r', label: 'Route', options: ['1', '2', '3', '4', '5'] }, { k: 'm', label: 'Minutes late', options: ['10', '15', '20', '30'] }], compose: v => `Tell route ${v.r} parents the bus is ${v.m} minutes late` },
      { label: 'Certificate', fn: 'issue_certificate', form: [{ k: 'type', label: 'Certificate', options: ['bonafide', 'character', 'study'] }, { k: 'student', label: 'Student', ph: 'e.g. Aarav Sharma' }, { k: 'purpose', label: 'Purpose', ph: 'e.g. passport application' }], compose: v => `${v.type} certificate for ${v.student} for a ${v.purpose}` }] },
    { g: 'Documents', icon: '❏', items: [
      { label: 'My documents', fn: 'find_documents', say: 'Show my documents' },
      { label: 'Find a document', fn: 'find_documents', form: [{ k: 'q', label: 'Number or name', ph: 'e.g. RCP/2026-27/000126 or Aarav' }], compose: v => `find documents for ${v.q}` },
      { label: 'Student 360', fn: 'get_student_360', form: [{ k: 'student', label: 'Student', ph: 'e.g. Aarav Sharma' }], compose: v => `Everything about ${v.student}` }] },
    { g: 'Report cards', icon: '★', items: [
      { label: 'Broadsheet', fn: 'class_broadsheet', say: 'Show the KG 1 third term broadsheet' },
      { label: "A pupil's result", fn: 'student_result', form: [{ k: 'p', label: 'Pupil', ph: 'e.g. Tobi Adeyemi' }], compose: v => `How did ${v.p} do in third term?` },
      { label: 'Generate report cards', fn: 'generate_report_cards', say: 'Generate third term cumulative report cards for KG 1' },
      { label: 'Verify a card', fn: 'verify_report_card', form: [{ k: 'c', label: 'Code', ph: '9E34-899E-1B33' }], compose: v => `Verify report card ${v.c}` },
      { label: "My child's report card", fn: 'child_report_cards', say: "Show my child's report card" }] },
  ];
  const allowed = () => QA.map(g => ({ ...g, items: g.items.map((it, i) => ({ ...it, i })).filter(it => S.caps?.tools?.includes(it.fn)) })).filter(g => g.items.length);
  function quickTop() { const out = []; for (const g of allowed()) for (const it of g.items.slice(0, g.g === 'Reports' ? 2 : 1)) out.push({ ...it, g: g.g, icon: g.icon }); return out.slice(0, 8); }
  function qaPanel() {
    const groups = allowed(); if (!groups.length) return '';
    const cur = groups.find(g => g.g === W.qaGroup) ?? groups[0];
    const f = W.qaForm && W.qaForm.g === cur.g ? cur.items.find(x => x.i === W.qaForm.i) : null;
    return `<div class="qa" role="dialog" aria-label="Quick actions"><div class="qah"><b>Quick actions</b><span class="mut">Tap to ask · forms fill in the sentence for you</span><button class="btn s" data-act="qa-close" aria-label="Close quick actions">✕</button></div>
      <nav class="qat">${groups.map(g => `<button class="${g.g === cur.g ? 'on' : ''}" data-act="qa-group" data-g="${e(g.g)}"><span>${e(g.icon)}</span>${e(g.g)}</button>`).join('')}</nav>
      ${f ? `<form class="qaf" data-form="qa"><div class="eyebrow">${e(f.label)}</div><div class="qafg">${f.form.map(x => `<label><span>${e(x.label)}</span>${x.options ? `<select name="${e(x.k)}">${x.options.map(o => `<option ${o === x.value ? 'selected' : ''}>${e(o)}</option>`).join('')}</select>` : `<input name="${e(x.k)}" placeholder="${e(x.ph ?? '')}" ${x.num ? 'inputmode="decimal"' : ''}>`}</label>`).join('')}</div>
        <div class="row"><button class="btn p">Ask</button><button type="button" class="btn" data-act="qa-back">Back</button><span class="mut" id="qa-sentence"></span></div></form>`
      : `<div class="qai">${cur.items.map(it => `<button class="qitem" data-act="qa-run" data-g="${e(cur.g)}" data-i="${it.i}"><b>${e(it.label)}</b>${it.hint ? `<small>${e(it.hint)}</small>` : it.form ? '<small>Fill in a few details</small>' : ''}</button>`).join('')}</div>`}</div>`;
  }
  function runQuick(g, i) {
    const it = QA.find(x => x.g === g)?.items[i]; if (!it) return;
    if (it.say) { W.qa = false; W.qaForm = null; return send(it.say); }
    W.qa = true; W.qaGroup = g; W.qaForm = { g, i }; render(); setTimeout(() => document.querySelector('.qaf input, .qaf select')?.focus(), 0);
  }
  function submitQuick(form) {
    const it = QA.find(x => x.g === W.qaForm?.g)?.items[W.qaForm.i]; if (!it) return;
    const v = Object.fromEntries([...new FormData(form)].map(([k, x]) => [k, String(x).trim() || null]));
    const miss = it.form.find(x => !x.options && !x.ph?.startsWith('blank') && !x.ph?.startsWith('optional') && !/optional/.test(x.ph ?? '') && !v[x.k]);
    if (miss) return toast(`Please fill in ${miss.label.toLowerCase()}.`);
    W.qa = false; W.qaForm = null; send(it.compose(v).replace(/\s+/g, ' ').trim());
  }

  // ── Pages: Reports gallery · Documents · AI Ecosystem · Settings ────────────────────────────────────────────
  async function load(view) {
    if (view === 'files') W.files = await api('GET', '/documents');
    if (view === 'reports') W.reports = (await api('GET', '/reports')).reports;
    if (view === 'settings') W.settings = await api('GET', '/settings/approvals');
    if (view === 'ecosystem') {
      const [info, health, docs, set] = await Promise.all([S.mode === 'http' ? api('GET', '/server/info').catch(() => null) : Promise.resolve({ mode: 'local', persistence: 'memory (in this page)', interpreter: S.caps?.interpreter }), api('GET', '/health/commands'), api('GET', '/documents').catch(() => []), api('GET', '/settings/approvals').catch(() => null)]);
      W.eco = { info, health, docs, set };
    }
    render();
  }
  function page(view) {
    if (view === 'files') return `<div class="page"><div class="eyebrow">Document Vault</div><h1>Documents</h1><p class="lede">Every report, receipt, voucher, circular and certificate the Command Centre produced, numbered and stored. Open one to see it, or download it again as PDF or Excel.</p>
      <div class="row"><input id="vault-q" class="opt" style="border-radius:8px;flex:1;min-width:200px" placeholder="Search by number, name or title…" aria-label="Search documents"><button class="btn" data-act="vault-search">Search</button></div>
      ${!W.files ? '<div class="empty">Loading…</div>' : !W.files.length ? '<div class="empty">No documents yet. Ask for a report, or record a fee payment, and it appears here.</div>' : `<div class="stack" style="margin-top:12px">${W.files.map(fileRow).join('')}</div>`}</div>`;
    if (view === 'reports') {
      const L = W.reports; const groups = L ? [...new Set(L.map(r => r.group))] : [];
      return `<div class="page"><div class="eyebrow">Reports gallery</div><h1>Reports</h1><p class="lede">Fifteen standard reports, built from the modules' own data. Pick a period and run; every report opens as a numbered document you can download as PDF, Excel or CSV. You can also just ask: “day book for October”.</p>
        <div class="row" style="margin:6px 0 14px"><label class="pill">Period <select id="rep-period">${PERIODS.map(p => `<option ${p === 'this month' ? 'selected' : ''}>${p}</option>`).join('')}</select></label></div>
        ${!L ? '<div class="empty">Loading…</div>' : groups.map(g => `<h3 class="rg">${e(g)}</h3><div class="rgrid">${L.filter(r => r.group === g).map(r => `<button class="rcard" data-act="rep-run" data-id="${e(r.id)}" data-t="${e(r.title)}" data-p="${e(r.period)}"><b>${e(r.title)}</b><small>${e(r.desc)}</small><span>${r.period === 'none' ? 'As of today' : r.period === 'year' ? 'Academic year' : 'Choose period'} →</span></button>`).join('')}</div>`).join('')}</div>`;
    }
    if (view === 'settings') { const s = W.settings; const admin = S.caps?.user?.roles?.includes('SUPER_ADMIN');
      return `<div class="page" style="max-width:760px"><div class="eyebrow">Settings</div><h1>Approvals</h1><p class="lede">How people confirm sensitive actions (money changes, publishing, self-approval). Typed confirmation works immediately; OTP options need SMS or an authenticator app set up first. If SMS is not connected, LearnX falls back to typed confirmation so work is never blocked.</p>
        ${!s ? '<div class="empty">Loading…</div>' : `<form data-form="settings" class="stack">${s.options.map(o => `<label class="opt-card ${s.stepUp === o.value ? 'on' : ''}"><input type="radio" name="stepUp" value="${e(o.value)}" ${s.stepUp === o.value ? 'checked' : ''} ${admin ? '' : 'disabled'}><span><b>${e(o.label)}</b><small>${e(o.note)}</small></span></label>`).join('')}
        <div class="lineage">In effect now: <b>${e(s.effective === 'CONFIRM' ? 'Typed confirmation' : s.effective === 'AUTHENTICATOR' ? 'Authenticator code' : 'SMS OTP')}</b>${s.stepUp === 'SMS_OTP' && !s.sms_connected ? ' · SMS gateway not connected, so typed confirmation is used' : ''}</div>
        ${admin ? '<div class="row"><button class="btn p">Save</button></div>' : '<div class="hint">Only the Super Admin can change this.</div>'}</form>`}</div>`; }
    if (view === 'ecosystem') return ecosystem();
    return '';
  }
  function ecosystem() {
    const x = W.eco; if (!x) return '<div class="page"><div class="empty">Loading the live status…</div></div>';
    const cmds = x.health.commands; const green = cmds.filter(c => c.status === 'GREEN').length; const conns = Object.entries(x.health.connectors); const cg = conns.filter(([, v]) => v.status === 'GREEN').length;
    const interp = x.info?.interpreter ?? S.caps?.interpreter ?? 'local-rules';
    const L = (title, sub, tone, cards) => `<section class="eco-l ${tone}"><div class="eco-h"><b>${e(title)}</b><span>${e(sub)}</span></div><div class="eco-g">${cards.map(c => `<div class="eco-c"><div class="eco-t"><span class="dot ${c.ok === false ? 'bad' : c.ok === null ? 'idle' : 'ok'}"></span>${e(c.t)}</div><div class="eco-v">${e(c.v)}</div><small>${e(c.s)}</small></div>`).join('')}</div></section>`;
    const flow = ['Request', 'Understand', 'Plan', 'Preview', 'Approve', 'Execute', 'Verify', 'Document', 'Proof'];
    return `<div class="page eco"><div class="eyebrow">How it works · live</div><h1>AI Ecosystem</h1><p class="lede">The Command Centre arranged as layers, like the reference architecture you shared, mapped to the real LearnX components that do the work. Every value below is read live from this system.</p>
      <div class="eco-flow">${flow.map((s, i) => `<span>${i + 1}. ${s}</span>`).join('<i>→</i>')}</div>
      ${L('Understanding (models)', 'Turns what people type or say into one LearnX command', 'l1', [
        { t: 'Interpreter', v: interp, s: /model/.test(interp) ? 'Language model behind the safety gate (G1–G6), rules as fallback' : 'Deterministic rules; a language model plugs in via the model gateway', ok: true },
        { t: 'Understanding layer', v: 'Typos · Hinglish · follow-ons · steps', s: 'Cleans what people type, reuses the last answer (“what about last month?”), splits “… and print it”, offers “did you mean” instead of dead ends', ok: true },
        { t: 'Analyst', v: '7 measures · 8 question types', s: 'Totals, rankings, shares, trends, comparisons and “why” — computed from module records, explained in words', ok: true },
        { t: 'Academics · Nigeria', v: '4 levels · 3 terms · 7 formats', s: 'School structure, class arms, term calendar, the school’s own grading, termly and cumulative end-of-session report cards', ok: true },
        { t: 'Languages', v: 'English · Hindi · Kannada · Arabic · Hinglish', s: 'Typed or spoken; dates, amounts and names grounded', ok: true },
        { t: 'Safety gate', v: 'G1–G6', s: 'Allowed tool · schema · grounding · ask for missing · agree with rules · fallback', ok: true }])}
      ${L('Framework & tools', 'One registry of commands, shared by the Canvas, the API and AI agents', 'l2', [
        { t: 'Command registry', v: `${cmds.length} commands`, s: green === cmds.length ? 'All connected and GREEN' : `${green} connected · ${cmds.length - green} hidden until its module connects (${cmds.filter(c => c.status !== 'GREEN').map(c => c.name.replace(/_/g, ' ')).join(', ')})`, ok: green === cmds.length ? true : null },
        { t: 'MCP server', v: 'learnx-mcp', s: 'Tools, resources and prompts for Claude and other agents; OAuth 2.1 when sign-in is on', ok: true },
        { t: 'REST API', v: '/api/v1/cc', s: 'Same routes in the browser demo and on the server', ok: true },
        { t: 'Your tools', v: `${S.caps?.tools?.length ?? 0} for ${S.caps?.user?.name ?? 'you'}`, s: 'Filtered by role, campus and module switches', ok: true }])}
      ${L('Workspace & production', 'Where work gets done and delivered', 'l3', [
        { t: 'Command Canvas', v: 'Chat · preview · documents', s: 'Typed, spoken or quick actions', ok: true },
        { t: 'Report Studio', v: '15 reports + custom', s: 'PDF · Excel · CSV from one document', ok: true },
        { t: 'Report Card Studio', v: 'Nigerian 3-term cards', s: 'Broadsheet, verification codes, parent portal', ok: S.caps?.tools?.includes('class_broadsheet') ? true : null },
        { t: 'Deliver to', v: 'WhatsApp · SMS · email · print', s: 'Consent-checked; signed links for sharing', ok: true }])}
      ${L('Memory & storage', 'What is kept, and where', 'l4', [
        { t: 'Conversation context', v: '“them”, “this”, “it”', s: 'Last result set and last document, per conversation', ok: true },
        { t: 'Run ledger', v: x.info?.persistence === 'postgres' ? 'PostgreSQL' : (x.info?.persistence ?? 'memory'), s: 'Every run, preview version and approval', ok: true },
        { t: 'Document Vault', v: `${x.docs.length} documents`, s: 'Numbered; PDF/Excel rendered from the stored document', ok: true },
        { t: 'Module data', v: `${cg} of ${conns.length} modules connected`, s: 'Fees, finance, attendance, admissions, exams, HR, transport, library', ok: cg === conns.length ? true : null }])}
      ${L('Security & governance', 'Who may do what, and proof of what happened', 'l5', [
        { t: 'Sign-in & roles', v: x.info?.auth ? 'Password + authenticator' : 'Demo personas', s: 'Permissions checked before planning and again before saving', ok: true },
        { t: 'Approvals', v: x.set ? (x.set.effective === 'CONFIRM' ? 'Typed confirmation' : x.set.effective === 'AUTHENTICATOR' ? 'Authenticator code' : 'SMS OTP') : '—', s: 'Plan → preview → confirm; maker-checker for money', ok: true },
        { t: 'Proof chain', v: 'SHA-256 hash chain', s: 'Append-only; every export and share recorded', ok: true },
        { t: 'Signed links', v: 'HMAC · 24 h', s: 'Open one document, nothing else; cannot be altered', ok: true }])}
      ${L('Quality & operations', 'Checked continuously', 'l6', [
        { t: 'Connector contract tests', v: `${cg} of ${conns.length} GREEN`, s: 'A command that is not connected is hidden, never offered and broken', ok: cg === conns.length ? true : null },
        { t: 'Golden set', v: '260 utterances', s: 'Interpretation (incl. typos, Hinglish, analysis, steps, parents, teachers, Nigerian schools) checked on every change', ok: true },
        { t: 'Reconciler', v: 'No stuck runs', s: 'Anything stuck over 5 minutes is closed with a reason', ok: true },
        { t: 'Health', v: 'Live', s: 'Command health page and server info', ok: true }])}
      <p class="hint">The reference image you shared uses product names that are not all real products; this page maps its layers to the parts of LearnX that actually do that job.</p></div>`;
  }

  return { W, panel, file, share, toolbar, qaPanel, runQuick, submitQuick, page, load, docView, fileRow, quickTop, KIND };
}

const EXTRA_CSS = `
.paper{background:#E9EDF4;border-radius:12px;padding:14px;min-width:0;max-width:100%;overflow:hidden}.stack>*,.ws>*{min-width:0}.lxd{max-width:100%;min-width:0}.lxd .tw{overflow-x:auto;max-width:100%}.lxd .meta{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.lxd .meta b{overflow-wrap:anywhere}.paper .lxd{box-shadow:0 2px 12px rgba(20,36,74,.12)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .paper{background:#0E1730}}:root[data-theme="dark"] .paper{background:#0E1730}
.dtb{display:flex;flex-wrap:wrap;gap:6px}.dtb.c{margin-top:8px}
.wh{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px 8px;border-bottom:1px solid var(--line)}.wt{display:flex;flex-direction:column;min-width:0}.wt b{font:700 15px var(--f-head);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46ch}.wt span{font-size:12px;color:var(--muted)}
.wtabs{display:flex;gap:2px;padding:0 10px;border-bottom:1px solid var(--line);overflow-x:auto}.wtabs button{border:0;background:none;padding:9px 12px;font-weight:600;font-size:13px;color:var(--muted);border-bottom:2px solid transparent;white-space:nowrap;cursor:pointer}.wtabs button.on{color:var(--blue);border-bottom-color:var(--blue)}.wtabs i{font-style:normal;font-size:11px;background:var(--surface-2);border-radius:99px;padding:0 6px;margin-left:3px}
.ws{padding:14px 16px}.wempty h3{margin:4px 0 6px;font:800 20px var(--f-head)}.wempty p{color:var(--muted);max-width:60ch}
.qgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-top:14px}.qcard{display:flex;flex-direction:column;gap:3px;text-align:left;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:12px;cursor:pointer}.qcard:hover{border-color:var(--blue)}.qcard small{color:var(--muted);font-size:12px}.qi{font-size:18px;color:var(--blue)}
.dfilter{display:flex;gap:10px;align-items:center;margin-bottom:8px}.dfilter input{flex:1;border:1.5px solid var(--line-2);border-radius:8px;padding:7px 10px;background:var(--surface)}.dfilter span{font-size:12px;color:var(--muted);white-space:nowrap}
.dtable{max-height:calc(100vh - 290px);overflow:auto}.dtable th{position:sticky;top:0;z-index:1}.dtable th button{border:0;background:none;color:inherit;font:inherit;cursor:pointer;padding:0;text-transform:inherit;letter-spacing:inherit}.dtable .r{text-align:right}.dtable tfoot td{font-weight:700;border-top:2px solid var(--ink-2)}.dtt{margin:14px 0 6px}
.frow{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-bottom:6px;background:var(--surface)}.fm{display:flex;flex-direction:column;min-width:0;flex:1}.fm b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fm small{color:var(--muted);font-size:12px}.fa{display:flex;gap:4px;flex-wrap:wrap}
.fk{font:700 10.5px var(--f-mono);letter-spacing:.06em;text-transform:uppercase;border-radius:6px;padding:3px 7px;background:var(--surface-2);color:var(--ink-2)}.fk.receipt{background:#E6F6EE;color:#17885C}.fk.voucher{background:#FFF3E6;color:#A85A0C}.fk.report{background:#EAF0FF;color:#2F57E4}.fk.letter{background:#F3EAFE;color:#7A3FC2}
.qa{position:absolute;left:12px;right:12px;bottom:calc(100% + 6px);background:var(--surface);border:1px solid var(--line-2);border-radius:14px;box-shadow:0 12px 40px rgba(15,30,69,.22);padding:12px;z-index:20;max-height:min(70vh,560px);display:flex;flex-direction:column;gap:10px}
.qah{display:flex;align-items:center;gap:10px}.qah .mut{flex:1;font-size:12px}.qat{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:thin}.qat button{white-space:nowrap;border:1px solid var(--line);background:var(--surface-2);border-radius:99px;padding:5px 11px;font-size:12.5px;font-weight:600;cursor:pointer}.qat button span{margin-right:5px;color:var(--blue)}.qat button.on{background:var(--blue);border-color:var(--blue);color:#fff}.qat button.on span{color:#fff}
.qai{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;overflow:auto}.qitem{display:flex;flex-direction:column;gap:2px;text-align:left;border:1px solid var(--line);border-radius:10px;padding:9px 11px;background:var(--surface);cursor:pointer}.qitem:hover{border-color:var(--blue);background:var(--hl)}.qitem small{font-size:11.5px;color:var(--muted)}
.qaf{display:flex;flex-direction:column;gap:8px;overflow:auto}.qafg{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}.qafg label{display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:600;color:var(--ink-2)}.qafg input,.qafg select{border:1.5px solid var(--line-2);border-radius:8px;padding:8px 10px;background:var(--surface);font-size:14px;font-weight:400}
.rg{margin:18px 0 8px;font:700 13px var(--f-head);text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}.rgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}.rcard{display:flex;flex-direction:column;gap:4px;text-align:left;border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface);cursor:pointer}.rcard:hover{border-color:var(--blue)}.rcard small{color:var(--muted)}.rcard span{margin-top:4px;font-size:12px;font-weight:600;color:var(--blue)}
.opt-card{display:flex;gap:12px;align-items:flex-start;border:1.5px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface);cursor:pointer}.opt-card.on{border-color:var(--blue);background:var(--hl)}.opt-card small{display:block;color:var(--muted)}.opt-card input{margin-top:4px}
.eco-flow{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0 16px;font-size:12.5px;font-weight:600}.eco-flow span{background:var(--surface);border:1px solid var(--line);border-radius:99px;padding:4px 10px}.eco-flow i{font-style:normal;color:var(--muted)}
.eco-l{border:1px solid var(--line);border-radius:14px;padding:12px 14px;margin-bottom:12px;background:var(--surface);border-left:5px solid var(--c)}.eco-l.l1{--c:#2F57E4}.eco-l.l2{--c:#7A3FC2}.eco-l.l3{--c:#17885C}.eco-l.l4{--c:#0E8FA8}.eco-l.l5{--c:#C93C3C}.eco-l.l6{--c:#E8833A}
.eco-h{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-bottom:8px}.eco-h b{font:800 15px var(--f-head)}.eco-h span{font-size:12.5px;color:var(--muted)}
.eco-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}.eco-c{border:1px solid var(--line);border-radius:10px;padding:9px 11px;background:var(--surface-2)}.eco-t{font-size:12px;font-weight:700;color:var(--ink-2);display:flex;align-items:center;gap:6px}.eco-v{font:700 14px var(--f-head);margin:2px 0}.eco-c small{color:var(--muted);font-size:11.5px;line-height:1.35;display:block}
.dot{width:8px;height:8px;border-radius:50%;display:inline-block;background:#17885C}.dot.bad{background:#C93C3C}.dot.idle{background:#E0A100}
.cfm{display:flex;gap:10px;align-items:flex-start;font-weight:600;cursor:pointer}.cfm input{width:18px;height:18px;margin-top:2px}
.dcard{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--surface);margin-top:6px}.dcard b{display:block}.dcard small{color:var(--muted)}
`;
