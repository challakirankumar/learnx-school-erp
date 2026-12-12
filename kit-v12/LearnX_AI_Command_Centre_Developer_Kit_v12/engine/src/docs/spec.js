// Edition 10 · The document model. Every answer, report, receipt, voucher, circular, certificate and list becomes ONE
// structured "document spec"; the HTML print view, the PDF, the Excel workbook and the CSV are all rendered from it.
// That is what keeps a report on screen, on paper and in Excel identical: same rows, same totals, same numbers.
//
// spec = { v:1, kind, title, subtitle, number, date, status: DRAFT|FINAL|VOID, school, meta:[[label,value]], kpis:[{label,value}],
//          sections:[ table | fields | text | columns | amount | list ], notes:[], signatures:[{label,name}], provenance, verify, filename }
// Table cells are RAW typed values (money in paise, dates ISO, percentages as numbers); renderers format them.
import { parseCell, money, amountWords, dateText, label as human, EMPTY } from './format.js';

export const SCHOOLS = {
  bnr: { key: 'bnr', name: 'BNR School', lines: ['14, 4th Cross, Jayanagar, Bengaluru 560011 · BNR North: 22, Ring Road, Hebbal, Bengaluru 560024', 'CBSE Affiliation No. 830XXX · office@bnrschool.example · +91 80 4000 0000'], theme: '#0F1E45', accent: '#E8833A', currency: 'INR', tz: 'Asia/Kolkata' },
  ngb: { key: 'ngb', name: 'Bright Heritage Nursery & Primary School', lines: ['Plot 7, Ring Road, Ibadan, Oyo State', 'office@brightheritage.example · +234 800 000 0000'], theme: '#1E6B3A', accent: '#C9A227', currency: 'NGN', tz: 'Africa/Lagos' },
};
export const schoolFor = campusIds => (campusIds ?? []).includes('ngb') && !(campusIds ?? []).some(c => c !== 'ngb') ? SCHOOLS.ngb : SCHOOLS.bnr;

const SUMMABLE = /^(receipts?|count|students|seats|enquiries|books|present|absent|qty|quantity|copies|issued|cards|vouchers|families|recipients|days_over|bnr main|bnr north|total_students|admissions|amount|due|fine|collected|cash|upi|cheque|online|income|expense|net|paid|balance)$/i;

/** Build typed columns + rows from a display table (what every existing answer already returns). */
export function typedTable(rows, columns) {
  const cols = (columns ?? Object.keys(rows[0] ?? {})).filter(c => c !== 'id' && !String(c).startsWith('_'));
  const parsed = rows.map(r => Object.fromEntries(cols.map(c => [c, parseCell(r[c])])));
  const out = cols.map(c => {
    const types = new Set(parsed.map(p => p[c].type).filter(Boolean));
    let type = types.size === 1 ? [...types][0] : types.size === 2 && types.has('int') && types.has('number') ? 'number' : 'text';
    if (/^(roll|adm_no|phone|mobile|period|year|class|section|code|no|number|voucher|receipt)$/i.test(c) && ['int', 'number'].includes(type)) type = 'text';
    return { key: c, label: human(c), type };
  });
  const data = rows.map((r, i) => Object.fromEntries(out.map(col => [col.key, col.type === 'text' ? (EMPTY(r[col.key]) ? '' : String(r[col.key])) : parsed[i][col.key].value])));
  return { columns: out, rows: data };
}
export function totalsFor(columns, rows, { force = [] } = {}) {
  if (rows.length < 2 && !force.length) return null;
  const t = {}; let any = false;
  for (const c of columns) if (c.type === 'money' || force.includes(c.key) || (c.type === 'int' && SUMMABLE.test(c.key))) { t[c.key] = rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0); any = true; }
  return any ? t : null;
}
const table = (rows, columns, extra = {}) => { const t = typedTable(rows, columns); const totals = extra.totals === false ? null : totalsFor(t.columns, t.rows); return { type: 'table', ...t, ...extra, totals }; };

const statusOf = run => run.status === 'UNDONE' ? 'VOID' : run.status === 'SUCCEEDED' ? 'FINAL' : ['CANCELLED', 'EXPIRED', 'FAILED'].includes(run.status) ? 'VOID' : 'DRAFT';
const slug = s => String(s ?? 'document').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

/** The spec for any run: a READ answer, or the preview/result of a write. */
export function specFromRun(run, ctx = {}) {
  const school = ctx.school ?? schoolFor(run.scope?.campusIds);
  const base = {
    v: 1, school, status: statusOf(run), date: (run.history?.[0]?.at ?? ctx.now ?? '').slice(0, 10),
    provenance: { run_no: run.runNo, command: run.fn, requested_by: ctx.nameOf?.(run.userId) ?? null, channel: run.channel ?? 'api', utterance: run.utterance ?? '', generated_at: ctx.now ?? null,
      source: run.answer?.lineage?.source ?? (run.module ? `${run.module} module` : null), as_of: run.answer?.lineage?.as_of ?? null, proof: ctx.proof ? { ok: ctx.proof.ok, events: ctx.proof.events, head: ctx.proof.head } : null,
      approvals: (run.approvals ?? []).map(a => ({ gate: a.gate, name: ctx.nameOf?.(a.user) ?? a.user, at: a.at })) },
  };
  let s = run.answer ? fromAnswer(run, ctx) : fromWrite(run, ctx);
  if (!s) return null;
  s = { ...base, ...s, provenance: { ...base.provenance, ...(s.provenance ?? {}) } };
  s.filename ??= slug(`${s.number ?? run.runNo}-${s.title}`);
  return s;
}

// ── Answers (READ) ──────────────────────────────────────────────────────────────────────────────────────────────
function fromAnswer(run, ctx) {
  const a = run.answer;
  if (a.spec) return a.spec;                                      // reports built natively as documents (reports.js)
  const h = a.headline ?? {};
  if (a.receipt) return receiptSpec(a.receipt, { school: ctx.school });
  if (a.kind === 'BRIEFING') return { kind: 'report', title: h.label, subtitle: h.display, kpis: (a.tiles ?? []).map(t => ({ label: t.label, value: t.value, sub: t.sub })),
    sections: a.needs?.length ? [{ type: 'list', title: 'Needs you today', items: a.needs.map(n => n.text) }] : [] };
  const sections = [];
  if (a.table?.length) {
    const cols = a.columns ?? Object.keys(a.table[0]);
    if (cols.length === 2 && ['field', 'check'].includes(cols[0])) sections.push({ type: 'fields', items: a.table.map(r => [r[cols[0]], r[cols[1]]]) });
    else sections.push(table(a.table, cols, { title: a.kind === 'CAPABILITIES' ? 'Commands' : null }));
  }
  const by = a.breakdown?.by_campus;
  if (by?.length > 1) sections.push({ type: 'table', title: 'By campus', columns: [{ key: 'campus', label: 'Campus', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }], rows: by.map(x => ({ campus: x.campus, amount: x.paise })), totals: { amount: by.reduce((s, x) => s + x.paise, 0) } });
  const f = a.lineage?.filters ?? {};
  const meta = [f.from && ['Period', f.from === f.to ? dateText(f.from) : `${dateText(f.from)} – ${dateText(f.to)}`], f.campuses && ['Campus', [].concat(f.campuses).join(', ')], a.receipts != null && ['Records', String(a.receipts)]].filter(Boolean);
  const notes = [...(a.notes ? [].concat(a.notes) : []), a.parity ? `Parity check: ${a.parity.report} total ${a.parity.total} — equal.` : null].filter(Boolean);
  return { kind: a.kind === 'REPORT' ? 'report' : sections[0]?.type === 'fields' ? 'record' : 'report', title: h.label ?? run.fn, subtitle: h.display ?? '', kpis: [], meta, sections, notes };
}

// ── Writes: the document a person expects from the work ────────────────────────────────────────────────────────
function fromWrite(run, ctx) {
  const p = run.previews?.at(-1); if (!p) return null;
  const m = p.model; const rec = run.result?.records?.[0]; const no = rec?.label ?? null;
  const campus = c => (ctx.campuses ?? []).find(x => x.id === c)?.name ?? c;
  const approver = (run.approvals ?? []).filter(a => ['APPROVER', 'OTP_SELF', 'CONFIRM_SELF'].includes(a.gate)).map(a => ctx.nameOf?.(a.user)).filter(Boolean).at(-1);
  const preparer = ctx.nameOf?.(run.userId);
  switch (m.type) {
    case 'record': return {
      kind: 'voucher', title: 'PAYMENT VOUCHER', subtitle: m.title, number: no ?? 'Assigned on approval', date: m.date,
      meta: [['Paid to', m.party_ref], ['Expense head', m.head_ref], ['Paid from', m.account_ref], ['Mode', m.mode], ['Reference / UTR', m.reference_no || '—'], ['Campus', campus(m.campus_id)]],
      sections: [{ type: 'table', columns: [{ key: 'particulars', label: 'Particulars', type: 'text' }, { key: 'head', label: 'Head of account', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }],
        rows: [{ particulars: m.narration || m.head_ref, head: m.head_ref, amount: m.amount_paise }], totals: { amount: m.amount_paise } },
      { type: 'amount', paise: m.amount_paise, words: amountWords(m.amount_paise) }],
      notes: [...(p.checks?.effects ?? []).map(x => `Ledger: ${x}`), p.checks?.balance_after ? `Balance after: ${p.checks.balance_after}` : null].filter(Boolean),
      signatures: [{ label: 'Prepared by', name: preparer }, { label: 'Approved by', name: approver ?? '' }, { label: 'Receiver’s signature', name: m.party_ref }] };
    case 'diff': return {
      kind: 'voucher', title: 'VOUCHER REVISION', subtitle: m.title, number: no ?? `${m.voucher_no} (revision pending)`, date: (run.history?.at(-1)?.at ?? '').slice(0, 10),
      meta: [['Original voucher', m.voucher_no], ['Campus', campus(m.campus_id)], ['Reason', m.reason || '—']],
      sections: [{ type: 'table', columns: [{ key: 'entry', label: 'Entry', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }],
        rows: [{ entry: 'Reversal of original', amount: -m.old_amount_paise }, { entry: 'Re-posted at revised amount', amount: m.amount_paise }], totals: { amount: m.amount_paise - m.old_amount_paise } },
      { type: 'fields', items: [['Previous amount', money(m.old_amount_paise)], ['Revised amount', money(m.amount_paise)], ['Difference', money(m.amount_paise - m.old_amount_paise)]] }],
      signatures: [{ label: 'Prepared by', name: preparer }, { label: 'Approved by', name: approver ?? '' }] };
    case 'document': return {
      kind: 'letter', title: m.title.replace(/^Circular: /, ''), subtitle: `For ${m.audience_ref} · ${m.recipients?.toLocaleString?.('en-IN') ?? m.recipients} families`, number: no ?? m.doc_no, date: m.date,
      sections: [{ type: 'columns', items: m.languages.map(l => ({ lang: l, paragraphs: m.body[l] })) }],
      signatures: [{ label: 'Principal', name: m.signatory }] };
    case 'message': return {
      kind: 'list', title: m.title, subtitle: `${m.recipients} recipients · ${m.channel}`, number: no,
      meta: [['Channel', m.channel], ['Language', m.language], ['Recipients', String(m.recipients)], ['Excluded (no consent)', String(m.excluded)]],
      sections: [{ type: 'text', title: 'Message sent', paragraphs: [m.sample] }, ...(m.rows?.length ? [table(m.rows, null, { title: 'Recipients' })] : [])] };
    case 'register': return {
      kind: 'list', title: m.title, subtitle: `${m.present} of ${m.total} present`, number: no, date: m.date,
      kpis: [{ label: 'Present', value: String(m.present) }, { label: 'Absent', value: String(m.absent.length) }, { label: 'On roll', value: String(m.total) }],
      sections: [{ type: 'table', title: 'Absent', columns: [{ key: 'roll', label: 'Roll', type: 'text' }, { key: 'name', label: 'Student', type: 'text' }], rows: m.absent.map(s => ({ roll: String(s.roll), name: s.name })), totals: null }],
      signatures: [{ label: 'Class teacher', name: preparer }] };
    case 'enquiry': return {
      kind: 'letter', title: 'ADMISSION ENQUIRY · ACKNOWLEDGEMENT', number: no ?? 'Assigned on submission', date: (run.history?.[0]?.at ?? '').slice(0, 10),
      meta: [['Child', m.child_name], ['Class', m.grade_ref], ['Parent', m.parent_name], ['Mobile', m.phone], ['Campus visit', m.visit_date ? dateText(m.visit_date) : 'Not booked'], ['Campus', campus(m.campus_id)]],
      sections: [{ type: 'text', paragraphs: [`Thank you for your interest in ${ctx.school?.name ?? 'our school'}. Your enquiry for ${m.grade_ref} is registered${m.seats_open ? ` and ${m.seats_open} seats are open` : ' on the waitlist'}. The admissions office will call you within one working day.`] }] };
    case 'rule': return { kind: 'record', title: 'AUTOMATION RULE', subtitle: m.sentence, number: no, sections: [{ type: 'fields', items: [['Schedule', m.schedule?.label ?? ''], ['Channel', m.channel ?? ''], ['Dry run today', `${m.dry_run?.would_match_today} would match`]] }] };
    case 'receipt': return receiptSpec({ ...m.receipt, no: no ?? m.receipt.no }, { school: ctx.school, draft: !no });
    case 'ops': {
      const items = (m.fields ?? []).map(k => [m.labels?.[k] ?? human(k), fmtAny(k, m[k])]);
      const kind = /certificate/.test(run.fn) ? 'certificate' : /payment_link|concession/.test(run.fn) ? 'record' : 'record';
      return { kind, title: m.title, subtitle: m.sub ?? '', number: no,
        sections: [...(items.length ? [{ type: 'fields', items }] : []), ...(m.table?.rows?.length ? [table(m.table.rows, m.table.columns, { title: m.table.title ?? null })] : []), ...(m.note ? [{ type: 'text', paragraphs: [m.note] }] : [])],
        notes: p.checks?.effects ?? [], signatures: [{ label: 'Prepared by', name: preparer }, ...(approver ? [{ label: 'Approved by', name: approver }] : [])] };
    }
    default: {
      // Report-card models and anything else: a clean record of the preview (tables where the model has rows).
      const rows = m.rows ?? m.students ?? m.scores ?? null;
      return { kind: 'record', title: m.title ?? run.fn, subtitle: m.sub ?? '', number: no,
        sections: rows?.length ? [table(rows.map(r => Object.fromEntries(Object.entries(r).filter(([, v]) => typeof v !== 'object' && !String(v).startsWith('data:')))), null, { totals: false })] : [{ type: 'fields', items: Object.entries(m).filter(([k, v]) => !['type', 'title'].includes(k) && typeof v !== 'object').map(([k, v]) => [human(k), fmtAny(k, v)]) }] };
    }
  }
}
const fmtAny = (k, v) => v == null || v === '' ? '—' : k.endsWith('_paise') ? money(v) : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? (v.label ?? JSON.stringify(v)) : /date$/.test(k) && /^\d{4}-/.test(v) ? dateText(v) : String(v);

/** Fee receipt: the layout a school office actually hands to a parent. */
export function receiptSpec(r, { school, draft = false } = {}) {
  const lines = r.lines?.length ? r.lines : [{ head: r.head ?? 'Tuition fee', period: r.period ?? '', amount: r.amount_paise }];
  const meta = [['Student', r.student_name ?? r.student], ['Admission no.', r.adm_no ?? '—'], ['Class', r.class ?? '—'], ['Parent / guardian', r.guardian ?? '—'],
    ['Payment mode', r.mode], ['Reference / UTR', r.reference ?? '—'], ['Received by', r.by ?? '—'], ['Campus', r.campus_name ?? r.campus ?? '—']];
  return { kind: 'receipt', title: 'FEE RECEIPT', subtitle: draft ? 'Draft · receipt number is assigned when the payment is recorded' : 'Original · computer-generated receipt', number: r.no, date: r.date,
    meta, sections: [{ type: 'table', columns: [{ key: 'head', label: 'Fee head', type: 'text' }, { key: 'period', label: 'Period', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }], rows: lines.map(l => ({ head: l.head, period: l.period ?? '', amount: l.amount })), totals: { amount: r.amount_paise } },
      { type: 'amount', paise: r.amount_paise, words: amountWords(r.amount_paise) },
      ...(r.balance_after_paise != null ? [{ type: 'fields', items: [['Balance due after this payment', money(r.balance_after_paise)], ...(r.due_before_paise != null ? [['Due before payment', money(r.due_before_paise)]] : [])] }] : [])],
    notes: ['Please keep this receipt for your records. Fees once paid are adjusted as per the school fee policy.'],
    signatures: [{ label: 'Cashier', name: r.by ?? '' }, { label: 'Authorised signatory', name: '' }], ...(school ? { school } : {}) };
}
