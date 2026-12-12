// Edition 10 · Report catalogue. Fifteen governed reports a school office actually prints, each built as a document
// (typed columns, totals, period, campus, source) so the screen, PDF, Excel and CSV agree to the rupee.
// A report is chosen by id ("run_report"), by asking in words ("day book for October", "defaulters above 10k"),
// or from the Reports gallery in the Canvas. Every report respects the user's campuses and permissions.
import { CCError } from './core.js';
import { CAMPUSES } from './fixtures.js';
import { permissionsOf } from './access.js';
import { money, dateText } from './docs/format.js';
import { totalsFor } from './docs/spec.js';

const campusName = id => CAMPUSES.find(c => c.id === id)?.name ?? id;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const C = (key, label, type = 'text') => ({ key, label, type });
const period = (a) => a.from === a.to ? dateText(a.from) : `${dateText(a.from)} – ${dateText(a.to)}`;
const mask = p => p ? p.slice(0, 2) + '••••' + p.slice(-4) : '';
const sectionLabel = s => `${s.grade}-${s.section}`;

/** Catalogue: id → definition. `period` = default period when none is said. */
export const REPORTS = [
  { id: 'fee_collection_daily', group: 'Fees', title: 'Daily fee collection', perm: 'finance.report.read', period: 'month', words: ['daily collection', 'day wise collection', 'date wise collection', 'collection by date'], desc: 'Receipts and amount for each day, split by payment mode.' },
  { id: 'fee_collection_mode', group: 'Fees', title: 'Fee collection by payment mode', perm: 'finance.report.read', period: 'month', words: ['mode wise collection', 'payment mode report', 'collection by payment mode'], desc: 'Cash, UPI, cheque and online: receipts, amount and share.' },
  { id: 'fee_collection_campus', group: 'Fees', title: 'Fee collection by campus', perm: 'finance.report.read', period: 'month', words: ['campus wise collection', 'campus wise report'], desc: 'Each campus: receipts, amount, share.' },
  { id: 'fee_collection_monthly', group: 'Fees', title: 'Monthly fee collection', perm: 'finance.report.read', period: 'year', words: ['monthly collection', 'month wise collection', 'collection by month'], desc: 'Month by month for the academic year.' },
  { id: 'fee_dues_class', group: 'Fees', title: 'Fee dues by class', perm: 'fees.read', period: 'none', words: ['dues by class', 'class wise dues', 'outstanding by class', 'class wise outstanding'], desc: 'Students, students with dues and the outstanding amount for every section.' },
  { id: 'fee_defaulters', group: 'Fees', title: 'Fee defaulters', perm: 'fees.read', period: 'none', words: ['defaulters list', 'defaulter list', 'defaulters', 'defaulters report', 'list defaulters'], desc: 'Every student with dues, highest first, with the parent’s contact.' },
  { id: 'fee_receipts', group: 'Fees', title: 'Fee receipts register', perm: 'fees.read', period: 'month', words: ['receipts register', 'receipt register', 'list receipts', 'receipts list', 'receipts report'], desc: 'Every receipt issued: number, student, head, mode, amount, cashier.' },
  { id: 'expense_register', group: 'Expenses', title: 'Expense register', perm: 'finance.report.read', period: 'month', words: ['expense register', 'voucher register', 'list vouchers', 'vouchers list', 'expense list', 'expenses list'], desc: 'Every voucher: date, paid to, head, account, amount.' },
  { id: 'expense_head', group: 'Expenses', title: 'Expenses by head', perm: 'finance.report.read', period: 'month', words: ['head wise expenses', 'head wise expense report'], desc: 'Fuel, electricity, maintenance…: vouchers, amount, share.' },
  { id: 'day_book', group: 'Accounts', title: 'Day book · income and expenses', perm: 'finance.report.read', period: 'month', words: ['day book', 'daybook', 'cash book', 'income and expense', 'income vs expense', 'net cash'], desc: 'For each day: fee income, expenses and the net.' },
  { id: 'attendance_today', group: 'Attendance', title: 'Attendance today by class', perm: 'attendance.read', period: 'none', words: ['attendance report', 'attendance summary', 'class wise attendance', "today's attendance", 'attendance by class'], desc: 'On roll, present, absent and % for every section; unmarked sections flagged.' },
  { id: 'attendance_low', group: 'Attendance', title: 'Students below 75% attendance', perm: 'attendance.read', period: 'none', words: ['low attendance report', 'attendance shortage'], desc: 'Students under the threshold this term, lowest first.' },
  { id: 'admissions_enquiries', group: 'Admissions', title: 'Admission enquiries', perm: 'admissions.read', period: 'none', words: ['enquiry report', 'enquiries report', 'enquiry register', 'admission enquiries', 'enquiry list'], desc: 'Every enquiry: child, class, parent, status, visit.' },
  { id: 'staff_leave', group: 'Staff', title: 'Staff leave balances', perm: 'hr.read', period: 'none', words: ['leave report', 'staff leave report', 'leave register'], desc: 'Casual, sick and earned leave left for every staff member, with pending requests.' },
  { id: 'library_overdue', group: 'Library', title: 'Overdue library books', perm: 'library.read', period: 'none', words: ['library report', 'overdue report', 'library overdue report'], desc: 'Books past due with days over and fines.' },
];
export const reportById = id => REPORTS.find(r => r.id === id);

/** Match words to a report id (used by the rules interpreter; the model gateway uses the enum). */
export function matchReport(t) {
  const s = ' ' + String(t).toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\b(fees?|the|of|all)\b/g, ' ').replace(/\s+/g, ' ') + ' ';
  let best = null;
  for (const r of REPORTS) for (const w of r.words) if (s.includes(' ' + w + ' ') || s.includes(' ' + w.replace(/ /g, '') + ' ') || s.includes(' ' + w.replace(/ wise /, '-wise ').replace(/ /g, ' ') + ' ')) { if (!best || w.length > best.w.length) best = { id: r.id, w }; }
  return best?.id ?? null;
}

const defaultPeriod = (kind, today) => kind === 'year' ? { from: '2026-06-01', to: today } : kind === 'month' ? { from: today.slice(0, 8) + '01', to: today } : { from: null, to: null };

export function runReport(m, a, ctx) {
  const def = reportById(a.report);
  if (!def) throw new CCError('CC-RECORD-NOT-FOUND', `There is no report called "${a.report}".`, { field: 'report', suggestions: REPORTS.slice(0, 8).map(r => ({ value: r.id, label: r.title })) });
  const p = permissionsOf(ctx.user);
  if (!p.all && !p.perms.has(def.perm)) throw new CCError('CC-PERMISSION', `Your role can't open the ${def.title} report.`);
  const today = ctx.clock.iso().slice(0, 10) > '2026-11-17' ? '2026-11-17' : '2026-11-17';
  const dp = defaultPeriod(def.period, today); const from = a.from ?? dp.from, to = a.to ?? dp.to;
  const ids = ctx.scope.campusIds; const D = m.ops.D; const O = m.ops;
  const inP = d => (!from || d >= from) && (!to || d <= to);
  const rcpts = m.db.receipts.filter(r => ids.includes(r.campus) && inP(r.date));
  const exps = m.db.expenses.filter(e => ids.includes(e.campus) && inP(e.date) && !e.cancelled);
  let columns, rows, kpis = [], notes = [], sub = from ? period({ from, to }) : 'As of today', force = [], extraTotals = null;
  const sum = (list, k = 'amount_paise') => list.reduce((s, x) => s + x[k], 0);

  switch (def.id) {
    case 'fee_collection_daily': {
      const days = [...new Set(rcpts.map(r => r.date))].sort();
      columns = [C('date', 'Date', 'date'), C('receipts', 'Receipts', 'int'), C('cash', 'Cash', 'money'), C('upi', 'UPI', 'money'), C('cheque', 'Cheque', 'money'), C('online', 'Online', 'money'), C('total', 'Total', 'money')];
      rows = days.map(d => { const x = rcpts.filter(r => r.date === d); const by = k => sum(x.filter(r => r.mode === k)); return { date: d, receipts: sum(x, 'count'), cash: by('CASH'), upi: by('UPI'), cheque: by('CHEQUE'), online: by('ONLINE'), total: sum(x) }; });
      kpis = [{ label: 'Collected', value: money(sum(rcpts)) }, { label: 'Receipts', value: String(sum(rcpts, 'count')) }, { label: 'Collection days', value: String(days.length) }, { label: 'Average a day', value: money(days.length ? sum(rcpts) / days.length : 0) }];
      break;
    }
    case 'fee_collection_mode': case 'fee_collection_campus': {
      const key = def.id.endsWith('mode') ? 'mode' : 'campus'; const total = sum(rcpts);
      const groups = [...new Set(rcpts.map(r => r[key]))];
      columns = [C(key, key === 'mode' ? 'Payment mode' : 'Campus'), C('receipts', 'Receipts', 'int'), C('amount', 'Amount', 'money'), C('share', 'Share', 'pct')];
      rows = groups.map(g => { const x = rcpts.filter(r => r[key] === g); return { [key]: key === 'campus' ? campusName(g) : g[0] + g.slice(1).toLowerCase(), receipts: sum(x, 'count'), amount: sum(x), share: total ? Math.round(sum(x) * 1000 / total) / 10 : 0 }; }).sort((x, y) => y.amount - x.amount);
      kpis = [{ label: 'Collected', value: money(total) }, { label: 'Receipts', value: String(sum(rcpts, 'count')) }, ...(rows[0] ? [{ label: `Largest ${key}`, value: rows[0][key], sub: `${rows[0].share}%` }] : [])];
      extraTotals = { share: rows.length ? 100 : 0 };
      break;
    }
    case 'fee_collection_monthly': {
      const months = [...new Set(rcpts.map(r => r.date.slice(0, 7)))].sort();
      columns = [C('month', 'Month'), C('days', 'Collection days', 'int'), C('receipts', 'Receipts', 'int'), C('amount', 'Amount', 'money'), C('change', 'Change vs previous', 'pct')];
      rows = months.map((mo, i) => { const x = rcpts.filter(r => r.date.startsWith(mo)); const prev = i ? sum(rcpts.filter(r => r.date.startsWith(months[i - 1]))) : null; return { month: `${MONTHS[Number(mo.slice(5)) - 1]} ${mo.slice(0, 4)}`, days: new Set(x.map(r => r.date)).size, receipts: sum(x, 'count'), amount: sum(x), change: prev ? Math.round((sum(x) - prev) * 1000 / prev) / 10 : null }; });
      kpis = [{ label: 'Collected', value: money(sum(rcpts)) }, { label: 'Best month', value: rows.slice().sort((x, y) => y.amount - x.amount)[0]?.month ?? '—' }, { label: 'Receipts', value: String(sum(rcpts, 'count')) }];
      if (rows.at(-1) && to === today) notes.push(`${rows.at(-1).month} is month to date.`);
      break;
    }
    case 'fee_dues_class': {
      const secs = O.O.SECTIONS.filter(s => ids.includes(s.campus));
      columns = [C('class', 'Class'), C('teacher', 'Class teacher'), C('campus', 'Campus'), C('students', 'On roll', 'int'), C('with_dues', 'With dues', 'int'), C('outstanding', 'Outstanding', 'money'), C('average', 'Average due', 'money')];
      rows = secs.map(s => { const st = D.register.filter(x => x.section_id === s.id); const due = st.filter(x => x.fee_due_paise > 0); return { class: `${s.grade}-${s.section}`, teacher: s.teacher, campus: campusName(s.campus), students: st.length, with_dues: due.length, outstanding: sum(due, 'fee_due_paise'), average: due.length ? Math.round(sum(due, 'fee_due_paise') / due.length) : 0 }; });
      force = ['with_dues']; const tot = rows.reduce((s, r) => s + r.outstanding, 0);
      kpis = [{ label: 'Outstanding', value: money(tot) }, { label: 'Students with dues', value: String(rows.reduce((s, r) => s + r.with_dues, 0)) }, { label: 'Highest', value: rows.slice().sort((x, y) => y.outstanding - x.outstanding)[0]?.class ?? '—' }];
      extraTotals = { average: null };
      break;
    }
    case 'fee_defaulters': {
      const min = a.min_due_paise ?? 0;
      let list = D.register.filter(s => ids.includes(s.campus) && s.fee_due_paise > min);
      if (a.class_ref) { const g = O.grade(a.class_ref); list = list.filter(s => s.grade === g || `${s.grade}-${s.section}`.replace(/\s/g, '').toLowerCase() === String(a.class_ref).replace(/\s|class/gi, '').toLowerCase()); }
      list.sort((x, y) => y.fee_due_paise - x.fee_due_paise);
      columns = [C('adm_no', 'Adm. no.'), C('student', 'Student'), C('class', 'Class'), C('guardian', 'Parent / guardian'), C('phone', 'Mobile'), C('due', 'Due', 'money')];
      rows = list.map(s => ({ adm_no: s.adm_no, student: s.name, class: sectionLabel(s), guardian: s.guardian.name, phone: mask(s.guardian.phone), due: s.fee_due_paise }));
      sub = `${min ? `Dues above ${money(min)} · ` : ''}${a.class_ref ? O.grade(a.class_ref) + ' · ' : ''}as of ${dateText(today)}`;
      kpis = [{ label: 'Students', value: String(rows.length) }, { label: 'Total due', value: money(sum(list, 'fee_due_paise')) }, { label: 'Highest due', value: rows[0] ? money(rows[0].due) : '—', sub: rows[0]?.student }];
      break;
    }
    case 'fee_receipts': {
      const list = D.receipts.filter(r => ids.includes(r.campus) && inP(r.date)).sort((x, y) => y.date.localeCompare(x.date) || y.no.localeCompare(x.no));
      columns = [C('no', 'Receipt no.'), C('date', 'Date', 'date'), C('student', 'Student'), C('class', 'Class'), C('head', 'Fee head'), C('mode', 'Mode'), C('amount', 'Amount', 'money'), C('by', 'Received by')];
      rows = list.map(r => { const s = D.register.find(x => x.id === r.student); return { no: r.no, date: r.date, student: s?.name ?? r.student, class: s ? sectionLabel(s) : '', head: r.head, mode: r.mode, amount: r.amount_paise, by: r.by }; });
      kpis = [{ label: 'Receipts', value: String(rows.length) }, { label: 'Amount', value: money(sum(list)) }];
      notes.push('Individual receipts issued through the Fee Collection counter and the Command Centre. Bulk online receipts appear in the daily collection report.');
      break;
    }
    case 'expense_register': {
      const list = exps.slice().sort((x, y) => x.date.localeCompare(y.date) || x.voucher_no.localeCompare(y.voucher_no));
      columns = [C('voucher', 'Voucher no.'), C('date', 'Date', 'date'), C('party', 'Paid to'), C('head', 'Head'), C('campus', 'Campus'), C('account', 'Account'), C('amount', 'Amount', 'money')];
      rows = list.map(e => ({ voucher: e.voucher_no + (e.revision > 1 ? ` R${e.revision}` : ''), date: e.date, party: e.party, head: e.head, campus: campusName(e.campus), account: e.account, amount: e.amount_paise }));
      kpis = [{ label: 'Spent', value: money(sum(list)) }, { label: 'Vouchers', value: String(list.length) }];
      break;
    }
    case 'expense_head': {
      const heads = [...new Set(exps.map(e => e.head))]; const total = sum(exps);
      columns = [C('head', 'Expense head'), C('vouchers', 'Vouchers', 'int'), C('amount', 'Amount', 'money'), C('share', 'Share', 'pct')];
      rows = heads.map(h => { const x = exps.filter(e => e.head === h); return { head: h, vouchers: x.length, amount: sum(x), share: total ? Math.round(sum(x) * 1000 / total) / 10 : 0 }; }).sort((x, y) => y.amount - x.amount);
      force = ['vouchers']; extraTotals = { share: rows.length ? 100 : 0 };
      kpis = [{ label: 'Spent', value: money(total) }, { label: 'Vouchers', value: String(exps.length) }, ...(rows[0] ? [{ label: 'Largest head', value: rows[0].head, sub: `${rows[0].share}%` }] : [])];
      break;
    }
    case 'day_book': {
      const days = [...new Set([...rcpts.map(r => r.date), ...exps.map(e => e.date)])].sort();
      columns = [C('date', 'Date', 'date'), C('receipts', 'Receipts', 'int'), C('income', 'Fee income', 'money'), C('vouchers', 'Vouchers', 'int'), C('expense', 'Expenses', 'money'), C('net', 'Net', 'money')];
      rows = days.map(d => { const i = rcpts.filter(r => r.date === d); const e = exps.filter(x => x.date === d); return { date: d, receipts: sum(i, 'count'), income: sum(i), vouchers: e.length, expense: sum(e), net: sum(i) - sum(e) }; });
      force = ['vouchers'];
      kpis = [{ label: 'Fee income', value: money(sum(rcpts)) }, { label: 'Expenses', value: money(sum(exps)) }, { label: 'Net', value: money(sum(rcpts) - sum(exps)) }];
      break;
    }
    case 'attendance_today': {
      const absent = O.absentToday(ids); const un = O.unmarkedSections(ids).map(s => s.id ?? s.section_id ?? s);
      const secs = O.O.SECTIONS.filter(s => ids.includes(s.campus));
      columns = [C('class', 'Class'), C('teacher', 'Class teacher'), C('roll', 'On roll', 'int'), C('present', 'Present', 'int'), C('absent', 'Absent', 'int'), C('pct', 'Attendance', 'pct'), C('status', 'Register')];
      rows = secs.map(s => { const n = D.register.filter(x => x.section_id === s.id).length; const marked = !un.includes(s.id); const ab = marked ? absent.filter(x => x.section_id === s.id).length : null; return { class: `${s.grade}-${s.section}`, teacher: s.teacher, roll: n, present: marked ? n - ab : null, absent: ab, pct: marked ? Math.round((n - ab) * 1000 / n) / 10 : null, status: marked ? 'Marked' : 'Not marked yet' }; });
      force = ['roll', 'present', 'absent']; sub = `${dateText(today)} · ${rows.filter(r => r.status === 'Marked').length} of ${rows.length} registers marked`;
      const mk = rows.filter(r => r.present != null); const pr = mk.reduce((s, r) => s + r.present, 0), ro = mk.reduce((s, r) => s + r.roll, 0);
      extraTotals = { pct: ro ? Math.round(pr * 1000 / ro) / 10 : null };
      kpis = [{ label: 'Present', value: String(pr) }, { label: 'Absent', value: String(mk.reduce((s, r) => s + r.absent, 0)) }, { label: 'Attendance', value: ro ? `${(pr * 100 / ro).toFixed(1)}%` : '—' }, { label: 'Not marked', value: String(rows.length - mk.length) }];
      if (rows.length - mk.length) notes.push(`Not marked yet: ${rows.filter(r => r.status !== 'Marked').map(r => r.class).join(', ')}. Totals count marked registers only.`);
      break;
    }
    case 'attendance_low': {
      const th = a.threshold ?? 75; const list = D.register.filter(s => ids.includes(s.campus) && s.attendance_pct < th).sort((x, y) => x.attendance_pct - y.attendance_pct);
      columns = [C('student', 'Student'), C('class', 'Class'), C('attendance', 'Attendance', 'pct'), C('guardian', 'Parent / guardian'), C('phone', 'Mobile')];
      rows = list.map(s => ({ student: s.name, class: sectionLabel(s), attendance: s.attendance_pct, guardian: s.guardian.name, phone: mask(s.guardian.phone) }));
      sub = `Below ${th}% · term to date · ${dateText(today)}`; kpis = [{ label: 'Students', value: String(rows.length) }, { label: 'Lowest', value: rows[0] ? `${rows[0].attendance}%` : '—', sub: rows[0]?.student }];
      break;
    }
    case 'admissions_enquiries': {
      const list = D.enquiries.filter(e => !e.campus_id || ids.includes(e.campus_id));
      columns = [C('no', 'Enquiry no.'), C('date', 'Received', 'date'), C('child', 'Child'), C('class', 'Class'), C('parent', 'Parent'), C('phone', 'Mobile'), C('visit', 'Campus visit', 'date'), C('status', 'Stage')];
      rows = list.map(e => ({ no: e.enquiry_no, date: e.at ?? null, child: e.child_name, class: e.grade_ref ?? '', parent: e.parent_name ?? '', phone: mask(e.phone), visit: e.visit_date ?? null, status: String(e.stage ?? 'NEW').replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase()) }));
      kpis = [{ label: 'Enquiries', value: String(rows.length) }, { label: 'New', value: String(rows.filter(r => /new/i.test(r.status)).length) }, { label: 'Visited', value: String(rows.filter(r => /visit/i.test(r.status)).length) }];
      break;
    }
    case 'staff_leave': {
      columns = [C('staff', 'Staff'), C('role', 'Role'), C('cl', 'Casual left', 'int'), C('sl', 'Sick left', 'int'), C('el', 'Earned left', 'int'), C('pending', 'Pending requests')];
      rows = D.staff.map(s => ({ staff: s.name, role: [s.role, (s.subjects ?? []).join(', ')].filter(Boolean).join(' · '), cl: s.leave.CL, sl: s.leave.SL, el: s.leave.EL, pending: D.leave.filter(l => l.staff === s.id && l.status === 'PENDING').map(l => `${l.type} ${l.days} day${l.days === 1 ? '' : 's'}`).join(', ') }));
      force = []; kpis = [{ label: 'Staff', value: String(rows.length) }, { label: 'Pending requests', value: String(D.leave.filter(l => l.status === 'PENDING').length) }];
      break;
    }
    case 'library_overdue': {
      const list = D.loans.filter(l => !l.returned && l.due < today).map(l => ({ l, s: D.register.find(x => x.id === l.student), b: D.books.find(x => x.id === l.book) })).filter(x => x.s && ids.includes(x.s.campus));
      const dd = (x, y) => Math.round((Date.parse(y) - Date.parse(x)) / 864e5);
      columns = [C('book', 'Book'), C('student', 'Student'), C('class', 'Class'), C('due', 'Was due', 'date'), C('days_over', 'Days over', 'int'), C('fine', 'Fine', 'money')];
      rows = list.map(({ l, s, b }) => ({ book: b.title, student: s.name, class: sectionLabel(s), due: l.due, days_over: dd(l.due, today), fine: dd(l.due, today) * 200 })).sort((x, y) => y.days_over - x.days_over);
      force = []; kpis = [{ label: 'Books overdue', value: String(rows.length) }, { label: 'Fines', value: money(rows.reduce((s, r) => s + r.fine, 0)) }];
      break;
    }
  }
  let totals = totalsFor(columns, rows, { force }); if (totals && extraTotals) { for (const [k, v] of Object.entries(extraTotals)) if (v == null) delete totals[k]; else totals[k] = v; }
  if (def.id === 'staff_leave' || def.id === 'admissions_enquiries') totals = null;
  const campusTxt = ids.map(campusName).join(', ');
  const spec = { kind: 'report', title: def.title, subtitle: sub, meta: [['Period', from ? period({ from, to }) : 'As of today'], ['Campus', campusTxt], ['Rows', String(rows.length)], ['Source', `LearnX ${({ Fees: 'Fee Collection', Expenses: 'Finance', Accounts: 'Finance', Attendance: 'Attendance', Admissions: 'Admissions', Staff: 'HR & Leave', Library: 'Library' })[def.group] ?? def.group}`]],
    kpis, sections: [{ type: 'table', columns, rows, totals: rows.length ? totals : null, empty: `No ${def.group.toLowerCase()} records for ${from ? period({ from, to }) : 'today'}${ids.length < 2 ? ' in ' + campusTxt : ''}.` }], notes,
    provenance: { source: `${def.title} · governed report · ${def.group}`, as_of: ctx.clock.iso() } };
  return { def, spec, from, to, rows, columns, totals };
}

/** Display rows (formatted strings) for clients that show a plain table (MCP text, older canvases). */
export function displayRows(columns, rows) {
  const f = (v, t) => v == null || v === '' ? '—' : t === 'money' ? money(v) : t === 'date' ? dateText(v) : t === 'pct' ? `${v}%` : String(v);
  return rows.map(r => Object.fromEntries(columns.map(c => [c.key, f(r[c.key], c.type)])));
}
