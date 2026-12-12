// Edition 11 · The Analyst: "ask anything about your data".
// A small semantic layer (metrics × dimensions × periods) over the modules' own records, so questions that no fixed
// command covers still get a correct, explained answer: totals, averages, rankings ("which class has the highest dues"),
// shares, trends ("month by month"), comparisons ("this month vs last month", "main vs north") and "why" questions
// (which campus / mode / head / class drove the change). Every answer carries: a plain-language summary, insights,
// a chart, a typed table (→ PDF / Excel) and the exact filters used. Numbers are computed, never generated.
import { CCError } from './core.js';
import { CAMPUSES } from './fixtures.js';
import { permissionsOf } from './access.js';
import { money, dateText, groupIN } from './docs/format.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const campusName = id => CAMPUSES.find(c => c.id === id)?.name ?? id;
const pct = (a, b) => b ? Math.round(a * 1000 / b) / 10 : 0;
const cap = s => String(s).replace(/^\w/, c => c.toUpperCase());

// ── Metrics: where the numbers come from, how they aggregate, which dimensions they can be split by ─────────────
export const METRICS = {
  collection: { label: 'Fee collection', unit: 'money', agg: 'sum', perm: 'finance.report.read', timed: true, dims: ['day', 'week', 'month', 'campus', 'mode'],
    words: /\b(collect(ion|ed)?s?|fees? (collected|received|income)|income|revenue|receipts? amount|money (came|received)|jama|payment modes?|modes? of payment|paid (by|through|via) (cash|upi|cheque|online))\b/,
    rows: (m, ids) => m.db.receipts.filter(r => ids.includes(r.campus)).map(r => ({ date: r.date, campus: r.campus, mode: r.mode, value: r.amount_paise, count: r.count })) },
  expenses: { label: 'Expenses', unit: 'money', agg: 'sum', perm: 'finance.report.read', timed: true, dims: ['day', 'week', 'month', 'campus', 'head', 'vendor'],
    words: /\b(expenses?|expenditure|spend(ing)?|spent|costs?|outflow|kharcha|vouchers?)\b/,
    rows: (m, ids) => m.db.expenses.filter(e => ids.includes(e.campus) && !e.cancelled).map(e => ({ date: e.date, campus: e.campus, head: e.head, vendor: e.party, value: e.amount_paise, count: 1 })) },
  dues: { label: 'Fee dues', unit: 'money', agg: 'sum', perm: 'fees.read', timed: false, dims: ['class', 'section', 'campus', 'house', 'student'],
    words: /\b(dues?|outstanding|pending fees?|fees? (pending|due|balance)|unpaid|defaulters?|baki|baaki)\b/,
    rows: (m, ids) => m.ops.D.register.filter(s => ids.includes(s.campus)).map(s => ({ class: s.grade, section: `${s.grade}-${s.section}`, campus: s.campus, house: s.house, value: s.fee_due_paise, count: s.fee_due_paise > 0 ? 1 : 0, student: s.name })) },
  attendance: { label: 'Attendance', unit: 'pct', agg: 'avg', perm: 'attendance.read', timed: false, dims: ['class', 'section', 'campus', 'house', 'student'],
    words: /\b(attendance|present(ee)?ism|absent(eeism)?|hazri|regularity)\b/,
    rows: (m, ids) => m.ops.D.register.filter(s => ids.includes(s.campus)).map(s => ({ class: s.grade, section: `${s.grade}-${s.section}`, campus: s.campus, house: s.house, student: s.name, value: s.attendance_pct, count: 1 })) },
  students: { label: 'Students', unit: 'int', agg: 'count', perm: 'students.read', timed: false, dims: ['class', 'section', 'campus', 'house', 'gender', 'transport'],
    words: /\b(students?|strength|enrol(l)?ment|headcount|pupils|children|bachche|kids)\b/,
    rows: (m, ids) => m.ops.D.register.filter(s => ids.includes(s.campus)).map(s => ({ class: s.grade, section: `${s.grade}-${s.section}`, campus: s.campus, house: s.house, gender: s.gender === 'F' ? 'Girls' : 'Boys', transport: s.route ? `Route ${s.route}` : 'Own transport', value: 1, count: 1 })) },
  marks: { label: 'Average marks', unit: 'pct', agg: 'avg', perm: 'exams.read', timed: false, dims: ['subject', 'student', 'section'],
    words: /\b(marks|scores?|results?|performance|grades|percentage)\b/,
    rows: (m, ids) => { const out = []; for (const [sid, subj] of Object.entries(m.ops.D.marks)) { const s = m.ops.D.register.find(x => x.id === sid); if (!s || !ids.includes(s.campus)) continue; for (const [k, v] of Object.entries(subj)) out.push({ subject: k, student: s.name, section: `${s.grade}-${s.section}`, value: v, count: 1 }); } return out; } },
  enquiries: { label: 'Admission enquiries', unit: 'int', agg: 'count', perm: 'admissions.read', timed: false, dims: ['class', 'stage', 'campus'],
    words: /\b(enquir(y|ies)|inquir(y|ies)|leads?|admission (requests?|interest))\b/,
    rows: (m, ids) => m.ops.D.enquiries.filter(e => !e.campus_id || ids.includes(e.campus_id)).map(e => ({ class: e.grade_ref ?? '—', stage: cap(String(e.stage ?? 'NEW').toLowerCase().replace(/_/g, ' ')), campus: e.campus_id ?? 'main', value: 1, count: 1 })) },
};
const DIM_WORDS = [['month', /\b(monthly|month[- ]?(wise|on[- ]month|by[- ]month)|per month|each month|by month|in each month)\b/], ['week', /\b(weekly|week[- ]?wise|per week|by week|week by week)\b/], ['day', /\b(daily|day[- ]?wise|per day|each day|by (day|date)|date[- ]?wise)\b/],
  ['campus', /\b(campus(es)?|branch(es)?|main (vs|versus|and) north|north (vs|versus|and) main)\b/], ['mode', /\b(mode|payment (mode|method)|cash|upi|cheque|online)\b/], ['head', /\b(heads?|categor(y|ies)|type of expense)\b/], ['vendor', /\b(vendors?|suppliers?|part(y|ies)|payees?)\b/],
  ['section', /\b(sections?|divisions?)\b/], ['class', /\b(class(es)?|grades?|standards?)\b/], ['house', /\bhouses?\b/], ['gender', /\b(gender|boys|girls)\b/], ['transport', /\b(routes?|bus|transport)\b/],
  ['subject', /\bsubjects?\b/], ['student', /\b(students?|who|pupils?|which child)\b/], ['stage', /\b(stages?|status|pipeline|funnel)\b/]];
export const ANALYTIC_CUE = /\b((by|per|in each|for each|across)\s+(class(es)?|campus(es)?|sections?|modes?|payment modes?|heads?|subjects?|stages?|houses?|months?|routes?|vendors?|gender)|(class|campus|section|mode|head|subject|month|house)[- ]wise|compare|comparison|vs\.?|versus|trend|trending|over time|top \d+|bottom \d+|top|highest|lowest|most|least|maximum|minimum|best|worst|average|avg|mean|why|reason for|rank(ing)?|growth|grew|increase[ds]?|decrease[ds]?|drop(ped)?|fell|rise|rose|going (up|down)|month on month|share|percentage of|breakdown|split|distribution|which (class|campus|section|mode|head|subject|day|month|house|route|vendor|student)|how (does|do|did) .* compare|difference between)\b/;

const DIM_LABEL = { day: 'Date', week: 'Week', month: 'Month', campus: 'Campus', mode: 'Payment mode', head: 'Expense head', vendor: 'Paid to', class: 'Class', section: 'Section', house: 'House', gender: 'Gender', transport: 'Transport', subject: 'Subject', student: 'Student', stage: 'Stage' };
const keyOf = (r, dim) => dim === 'day' ? r.date : dim === 'month' ? r.date.slice(0, 7) : dim === 'week' ? weekOf(r.date) : dim === 'campus' ? campusName(r.campus) : dim === 'mode' ? ({ UPI: 'UPI', CASH: 'Cash', CHEQUE: 'Cheque', ONLINE: 'Online' })[r.mode] ?? r.mode : r[dim] ?? '—';
const weekOf = d => { const t = new Date(d + 'T00:00:00Z'); const dow = (t.getUTCDay() + 6) % 7; return new Date(t - dow * 864e5).toISOString().slice(0, 10); };
const labelOfKey = (dim, k) => dim === 'month' ? `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}` : dim === 'week' ? `Week of ${dateText(k)}` : dim === 'day' ? dateText(k) : k;
const shift = (iso, days) => new Date(Date.parse(iso + 'T00:00:00Z') + days * 864e5).toISOString().slice(0, 10);
const spanDays = p => Math.round((Date.parse(p.to) - Date.parse(p.from)) / 864e5) + 1;

/** The period before `p`, same length (calendar month → previous calendar month). */
export function previousPeriod(p) {
  if (p.from.endsWith('-01') && p.from.slice(0, 7) === p.to.slice(0, 7)) {
    const [y, m] = p.from.split('-').map(Number); const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    const last = new Date(Date.UTC(py, pm, 0)).getUTCDate(); const day = Math.min(Number(p.to.slice(8)), last);
    const isFullMonth = Number(p.to.slice(8)) === new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: `${py}-${String(pm).padStart(2, '0')}-01`, to: `${py}-${String(pm).padStart(2, '0')}-${String(isFullMonth ? last : day).padStart(2, '0')}`, said: isFullMonth ? 'the month before' : 'the same days last month' };
  }
  const n = spanDays(p); return { from: shift(p.from, -n), to: shift(p.from, -1), said: n === 1 ? 'the day before' : `the previous ${n} days` };
}

/** Understand an analytical question → plan (or null when it is not one). `period(t)` parses dates (interpreter's). */
export function parseAnalysis(text, { today, period }) {
  const t = ' ' + String(text).toLowerCase() + ' ';
  const metric = Object.entries(METRICS).find(([k, M]) => M.words.test(t) && !(k === 'students' && /\b(dues?|attendance|marks|scores|outstanding|fees)\b/.test(t)) && !(k === 'collection' && /\bexpens/.test(t) && !/\bvs\b|versus|compare|and expens/.test(t)))?.[0];
  if (!metric) return null;
  const M = METRICS[metric];
  let op = /\bwhy\b|reason for|what (caused|drove)|explain (the )?(drop|fall|rise|increase|decrease)/.test(t) ? 'why'
    : /\b(compare|comparison|vs\.?|versus|difference between|how (does|do|did) .* compare|against last|than last)\b/.test(t) ? 'compare'
    : /\b(trend|over time|month on month|month by month|growth|grew|going (up|down)|monthly|week by week|day by day)\b/.test(t) ? 'trend'
    : /\b(top|highest|most|maximum|best|largest|biggest)\b/.test(t) ? 'top' : /\b(bottom|lowest|least|minimum|worst|smallest|weakest)\b/.test(t) ? 'bottom'
    : /\b(average|avg|mean|per day|typical)\b/.test(t) && M.agg === 'sum' ? 'average' : /\b(share|percentage of|breakdown|split|distribution|by)\b/.test(t) ? 'breakdown' : 'total';
  let by = /\bwhich (student|child|pupil)|\bwho (has|have|is|are)\b|\b(students?|pupils?|children) (with|who|by)\b|\btop \d+ (students?|pupils?|defaulters?)/.test(t) && M.dims.includes('student') ? 'student' : DIM_WORDS.find(([d, re]) => M.dims.includes(d) && re.test(t) && !(d === 'student' && metric === 'students') && !(d === 'mode' && op === 'breakdown' && /\bcash\b|\bupi\b/.test(t) && !/mode/.test(t)))?.[0] ?? null;
  if (by === 'class' && /\bmy class\b/.test(t) && M.dims.includes('student')) by = 'student';
  if ((op === 'trend') && (!by || !['day', 'week', 'month'].includes(by))) by = /\bday|daily\b/.test(t) ? 'day' : /\bweek/.test(t) ? 'week' : 'month';
  if (['top', 'bottom', 'breakdown'].includes(op) && !by) by = M.dims.find(d => !['day', 'week', 'month'].includes(d)) ?? M.dims[0];
  if (op === 'why' || (op === 'compare' && !/\b(main|north)\b.*\b(vs|versus|and|with)\b.*\b(main|north)\b/.test(t))) by = by && !['day', 'week', 'month'].includes(by) ? by : null;
  if (op === 'compare' && /\b(main|north)\b.*\b(vs|versus|and|with)\b.*\b(main|north)\b/.test(t)) { op = 'breakdown'; by = 'campus'; }
  const n = Number(t.match(/\b(?:top|bottom|best|worst|lowest|highest)\s+(\d{1,2})\b/)?.[1] ?? (/(students?|who|which child)/.test(t) && by === 'student' ? 10 : 5));
  let p = M.timed ? period(t) : null;
  if (M.timed && !p) p = op === 'trend' ? { from: '2026-06-01', to: today, said: 'this academic year' } : { from: today.slice(0, 8) + '01', to: today, said: 'this month' };
  if (p && p.to > today) p = { ...p, to: today };
  const compareTo = M.timed && (op === 'compare' || op === 'why') ? (p.said === 'this term' ? { from: '2026-06-01', to: '2026-09-30', said: 'Term 1' } : previousPeriod(p)) : null;
  const campus = /\bnorth\b/.test(t) && !/\bmain\b/.test(t) ? 'north' : /\bmain\b/.test(t) && !/\bnorth\b/.test(t) ? 'main' : null;
  const cls = t.match(/\b(?:class|grade|std)\s*(\d{1,2})\s*-?\s*([ab])?\b/); const section = t.match(/\b(\d{1,2})\s*-?\s*([ab])\b/);
  const filter = { campus, class: cls ? `Class ${Number(cls[1])}` : null, section: section && !/\b\d{1,2}\s*(days?|k|lakh|%)\b/.test(t) && ['dues', 'attendance', 'students', 'marks'].includes(metric) ? `Class ${Number(section[1])}-${section[2].toUpperCase()}` : null };
  if (filter.section && !cls) filter.class = filter.section.split('-')[0];
  return { metric, op, by, n, from: p?.from, to: p?.to, period_said: p?.said, compare_from: compareTo?.from, compare_to: compareTo?.to, compare_said: compareTo?.said, campus: filter.campus, class_ref: filter.class, section_ref: filter.section };
}

/** Run an analysis plan (validated args of the `analyze` command) against module data. */
export function runAnalysis(m, a, ctx) {
  const M = METRICS[a.metric]; if (!M) throw new CCError('CC-VALIDATION', `I can analyse ${Object.values(METRICS).map(x => x.label.toLowerCase()).join(', ')}.`);
  const p = permissionsOf(ctx.user); if (!p.all && !p.perms.has(M.perm)) throw new CCError('CC-PERMISSION', `Your role can't see ${M.label.toLowerCase()}.`);
  const ids = a.campus ? ctx.scope.campusIds.filter(c => c === a.campus) : ctx.scope.campusIds;
  let rows = M.rows(m, ids);
  if (a.class_ref) rows = rows.filter(r => !r.class || r.class === a.class_ref || r.section?.startsWith(a.class_ref + '-') || r.section?.startsWith(a.class_ref.replace('Class ', '')));
  if (a.section_ref) rows = rows.filter(r => !r.section || r.section === a.section_ref);
  const inP = (r, f, t) => !M.timed || (r.date >= f && r.date <= t);
  const cur = rows.filter(r => inP(r, a.from, a.to)); const prev = a.compare_from ? rows.filter(r => inP(r, a.compare_from, a.compare_to)) : null;
  const agg = list => !list.length ? (M.agg === 'avg' ? null : 0) : M.agg === 'sum' ? list.reduce((s, r) => s + r.value, 0) : M.agg === 'count' ? list.reduce((s, r) => s + r.count, 0) : Math.round(list.reduce((s, r) => s + r.value, 0) * 10 / list.length) / 10;
  const show = v => v == null ? '—' : M.unit === 'money' ? money(v) : M.unit === 'pct' ? `${v}%` : groupIN(v);
  const groups = (list, dim) => { const g = new Map(); for (const r of list) { const k = keyOf(r, dim); (g.get(k) ?? g.set(k, []).get(k)).push(r); } return [...g.entries()].map(([k, l]) => ({ key: k, label: labelOfKey(dim, k), value: agg(l), n: l.reduce((s, r) => s + (r.count ?? 1), 0) })); };
  const scopeTxt = [a.section_ref ?? a.class_ref, a.campus ? campusName(a.campus) : ids.length > 1 ? 'both campuses' : campusName(ids[0])].filter(Boolean).join(' · ');
  const periodTxt = M.timed ? (a.from === a.to ? dateText(a.from) : `${dateText(a.from)} – ${dateText(a.to)}`) : 'as of today';
  const total = agg(cur); const insights = []; let chart = null; let columns, table, headline, summary, kpis = [];
  const C = (key, label, type) => ({ key, label, type }); const vt = M.unit === 'money' ? 'money' : M.unit === 'pct' ? 'pct' : 'int';

  if (a.op === 'compare' || a.op === 'why') {
    const before = agg(prev); const diff = (total ?? 0) - (before ?? 0); const ch = before ? pct(diff, before) : null;
    const dir = diff > 0 ? 'up' : diff < 0 ? 'down' : 'unchanged';
    headline = { label: `${M.label} · ${periodTxt} vs ${a.compare_said}`, display: `${show(total)} ${dir === 'unchanged' ? '(no change)' : `${dir === 'up' ? '▲' : '▼'} ${Math.abs(ch ?? 0)}%`}` };
    summary = `${M.label} for ${periodTxt} ${M.timed ? '' : ''}${dir === 'unchanged' ? 'is the same as' : `is ${show(Math.abs(diff))} ${dir === 'up' ? 'higher' : 'lower'} than`} ${a.compare_said} (${show(before)}${ch != null && dir !== 'unchanged' ? `, ${dir === 'up' ? '+' : '−'}${Math.abs(ch)}%` : ''}).`;
    kpis = [{ label: periodTxt, value: show(total) }, { label: `${a.compare_said} (${dateText(a.compare_from)} – ${dateText(a.compare_to)})`, value: show(before) }, { label: 'Change', value: `${diff >= 0 ? '+' : '−'}${show(Math.abs(diff))}${ch != null ? ` (${ch >= 0 ? '+' : ''}${ch}%)` : ''}` }];
    // Drivers: split the change by every non-time dimension and keep the one that explains the most.
    const dims = (a.by ? [a.by] : M.dims.filter(d => !['day', 'week', 'month'].includes(d)));
    let best = null; const ranked = [];
    for (const d of dims) {
      const now = new Map(groups(cur, d).map(g => [g.key, g])); const was = new Map(groups(prev, d).map(g => [g.key, g]));
      const keys = [...new Set([...now.keys(), ...was.keys()])];
      const parts = keys.map(k => ({ key: k, label: now.get(k)?.label ?? was.get(k)?.label ?? k, now: now.get(k)?.value ?? 0, was: was.get(k)?.value ?? 0 })).map(x => ({ ...x, delta: x.now - x.was })).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
      const top = parts[0]; const share = diff ? Math.abs(top?.delta ?? 0) / Math.abs(diff) : 0;
      ranked.push({ dim: d, parts, share }); if (!best || share > best.share) best = { dim: d, parts, share };
    }
    const second = ranked.filter(x => x.dim !== best?.dim).sort((x, y) => y.share - x.share)[0];
    columns = [C('item', DIM_LABEL[best?.dim] ?? 'Item', 'text'), C('now', periodTxt, vt), C('was', cap(a.compare_said), vt), C('delta', 'Change', vt), C('pct', 'Change %', 'pct')];
    table = (best?.parts ?? []).map(x => ({ item: x.label, now: x.now, was: x.was, delta: x.delta, pct: x.was ? pct(x.delta, x.was) : null }));
    if (best && diff) {
      const movers = best.parts.filter(x => Math.sign(x.delta) === Math.sign(diff)).slice(0, 2);
      if (movers.length) insights.push(`Most of the change comes from ${DIM_LABEL[best.dim].toLowerCase()}: ${movers.map(x => `${x.label} ${x.delta >= 0 ? '+' : '−'}${show(Math.abs(x.delta))}`).join(', ')}.`);
      const against = best.parts.find(x => Math.sign(x.delta) === -Math.sign(diff) && x.delta);
      if (against) insights.push(`Moving the other way: ${against.label} (${against.delta >= 0 ? '+' : '−'}${show(Math.abs(against.delta))}).`);
      const m2 = second?.parts.filter(x => Math.sign(x.delta) === Math.sign(diff))[0];
      if (m2 && second.share > 0.3) insights.push(`By ${DIM_LABEL[second.dim].toLowerCase()}, the biggest change is ${m2.label} (${m2.delta >= 0 ? '+' : '−'}${show(Math.abs(m2.delta))}).`);
    }
    if (M.timed) {
      const daysNow = new Set(cur.map(r => r.date)).size, daysWas = new Set(prev.map(r => r.date)).size;
      if (M.agg === 'sum' && daysNow && daysWas) { const a1 = Math.round(total / daysNow / 100) * 100, b1 = Math.round(before / daysWas / 100) * 100; insights.push(`Per ${a.metric === 'collection' ? 'collection' : 'working'} day: ${show(a1)} now against ${show(b1)} before (${a1 >= b1 ? '+' : '−'}${Math.abs(pct(a1 - b1, b1))}%), so ${Math.abs(pct(a1 - b1, b1)) < Math.abs(ch ?? 0) / 2 ? 'most of the difference is fewer days, not smaller days' : 'the days themselves are ' + (a1 >= b1 ? 'bigger' : 'smaller')}.`); }
      if (daysNow !== daysWas) insights.push(`There ${daysNow === 1 ? 'was' : 'were'} ${daysNow} day${daysNow === 1 ? '' : 's'} with ${a.metric === 'expenses' ? 'vouchers' : 'collections'} in this period against ${daysWas} before${spanDays({ from: a.from, to: a.to }) < 31 && a.compare_said.includes('same days') ? ' (month to date compared with the same days last month)' : ''}.`);
      if (a.metric === 'collection' && Number(a.to.slice(8)) <= 15) insights.push('Fees fall due on the 10th, so the first half of a month usually collects the most.');
    }
    chart = { type: 'bar', labels: (best?.parts ?? []).slice(0, 8).map(x => x.label), series: [{ name: periodTxt, values: (best?.parts ?? []).slice(0, 8).map(x => x.now) }, { name: cap(a.compare_said), values: (best?.parts ?? []).slice(0, 8).map(x => x.was) }], unit: M.unit };
  } else if (a.op === 'trend') {
    const g = groups(cur, a.by).sort((x, y) => String(x.key).localeCompare(String(y.key)));
    columns = [C('period', DIM_LABEL[a.by], 'text'), C('value', M.label, vt), C('change', 'Change vs previous', 'pct')];
    table = g.map((x, i) => ({ period: x.label, value: x.value, change: i && g[i - 1].value ? pct(x.value - g[i - 1].value, g[i - 1].value) : null }));
    const hi = g.slice().sort((x, y) => y.value - x.value)[0], lo = g.slice().sort((x, y) => x.value - y.value)[0];
    headline = { label: `${M.label} ${a.by === 'month' ? 'month by month' : a.by === 'week' ? 'week by week' : 'day by day'} · ${periodTxt}`, display: show(total) };
    summary = g.length ? `${M.label} from ${periodTxt}: ${show(total)} in total. Highest ${a.by} was ${hi.label} (${show(hi.value)}); lowest was ${lo.label} (${show(lo.value)}).` : `No ${M.label.toLowerCase()} records for ${periodTxt}.`;
    if (g.length >= 3) { const half = Math.floor(g.length / 2); const f = g.slice(0, half).reduce((s, x) => s + x.value, 0) / half, l = g.slice(-half).reduce((s, x) => s + x.value, 0) / half; insights.push(`The recent ${half} ${a.by}${half === 1 ? '' : 's'} average ${show(Math.round(l))} against ${show(Math.round(f))} for the first ${half}: ${l >= f ? 'rising' : 'falling'} (${pct(l - f, f)}%).`); }
    if (to(a) && a.by === 'month' && g.at(-1)?.key === a.to.slice(0, 7) && !a.to.endsWith(String(new Date(Date.UTC(+a.to.slice(0, 4), +a.to.slice(5, 7), 0)).getUTCDate()))) insights.push(`${g.at(-1).label} is month to date.`);
    chart = { type: 'line', labels: g.map(x => x.label.replace(/ 2026$/, '')), series: [{ name: M.label, values: g.map(x => x.value) }], unit: M.unit };
    kpis = [{ label: 'Total', value: show(total) }, ...(hi ? [{ label: `Best ${a.by}`, value: hi.label.replace(/ 2026$/, ''), sub: show(hi.value) }] : [])];
  } else if (a.by) {
    let g = groups(cur, a.by); const sum = g.reduce((s, x) => s + (x.value ?? 0), 0);
    g.sort((x, y) => a.op === 'bottom' ? (x.value - y.value) : (y.value - x.value));
    const lim = ['top', 'bottom'].includes(a.op) ? g.slice(0, a.n) : g;
    columns = [C('rank', '#', 'int'), C('item', DIM_LABEL[a.by], 'text'), C('value', M.label, vt), ...(M.agg !== 'avg' ? [C('share', 'Share', 'pct')] : []), C('n', a.metric === 'dues' ? 'Students with dues' : M.agg === 'avg' ? 'Records' : a.metric === 'collection' ? 'Receipts' : a.metric === 'expenses' ? 'Vouchers' : 'Count', 'int')];
    table = lim.map((x, i) => ({ rank: i + 1, item: x.label, value: x.value, ...(M.agg !== 'avg' ? { share: pct(x.value, sum) } : {}), n: x.n }));
    const first = lim[0], last = ['top', 'bottom'].includes(a.op) ? null : g.at(-1);
    const word = a.op === 'bottom' ? 'lowest' : 'highest';
    headline = { label: `${a.op === 'top' ? `Top ${Math.min(a.n, g.length)}` : a.op === 'bottom' ? `Bottom ${Math.min(a.n, g.length)}` : ''} ${M.label.toLowerCase()} by ${DIM_LABEL[a.by].toLowerCase()} · ${scopeTxt}${M.timed ? ' · ' + periodTxt : ''}`.trim().replace(/^\w/, c => c.toUpperCase()), display: first ? `${first.label}: ${show(first.value)}` : '—' };
    summary = first ? `${first.label} has the ${word} ${M.label.toLowerCase()}${M.agg === 'avg' ? '' : ''} (${show(first.value)}${M.agg !== 'avg' && sum ? `, ${pct(first.value, sum)}% of ${show(sum)}` : ''})${['top', 'bottom'].includes(a.op) && lim.length > 1 ? `; ${lim.length} shown` : ''}${g.length > 1 && last && last !== first ? `; ${a.op === 'bottom' ? 'highest' : 'lowest'} is ${last.label} (${show(last.value)})` : ''}.` : `No ${M.label.toLowerCase()} records match.`;
    if (M.agg !== 'avg' && g.length > 2 && sum) { const top2 = g.slice(0, 2).reduce((s, x) => s + x.value, 0); insights.push(`The top two (${g.slice(0, 2).map(x => x.label).join(' and ')}) account for ${pct(top2, sum)}% of the total.`); }
    if (a.metric === 'attendance') { const below = cur.filter(r => r.value < 75).length; if (below) insights.push(`${below} student${below === 1 ? '' : 's'} in this scope ${below === 1 ? 'is' : 'are'} below 75% attendance.`); }
    if (a.metric === 'dues') { const n = cur.filter(r => r.value > 0).length; insights.push(`${n} of ${cur.length} students have dues; the average due among them is ${money(n ? Math.round(sum / n / 100) * 100 : 0)}.`); }
    if (a.metric === 'marks') { const weak = groups(cur, 'subject').sort((x, y) => x.value - y.value)[0]; if (weak && a.by !== 'subject') insights.push(`Weakest subject overall: ${weak.label} (${weak.value}% average).`); const fails = cur.filter(r => r.value < 35).length; if (fails) insights.push(`${fails} subject score${fails === 1 ? '' : 's'} below 35 (pass mark).`); }
    chart = { type: 'bar', labels: lim.slice(0, 12).map(x => x.label), series: [{ name: M.label, values: lim.slice(0, 12).map(x => x.value) }], unit: M.unit };
    kpis = [{ label: M.agg === 'avg' ? 'Overall average' : 'Total', value: show(total) }, { label: g.length === 1 ? DIM_LABEL[a.by] : DIM_LABEL[a.by].endsWith('s') ? DIM_LABEL[a.by] + 'es' : DIM_LABEL[a.by] + 's', value: String(g.length) }];
  } else {
    const n = cur.reduce((s, r) => s + (r.count ?? 1), 0); const days = M.timed ? new Set(cur.map(r => r.date)).size : 0;
    const val = a.op === 'average' && M.timed ? Math.round(total / Math.max(1, days)) : total;
    headline = { label: `${a.op === 'average' ? 'Average ' + (M.timed ? 'per working day' : '') + ' · ' : ''}${M.label} · ${scopeTxt}${M.timed ? ' · ' + periodTxt : ''}`, display: show(val) };
    summary = `${M.label}${a.op === 'average' ? ' per working day' : ''} for ${scopeTxt}${M.timed ? `, ${periodTxt}` : ''}: ${show(val)}${M.timed ? ` across ${days} day${days === 1 ? '' : 's'}` : ''}${M.agg === 'count' || M.agg === 'avg' ? '' : ` from ${groupIN(n)} ${a.metric === 'collection' ? 'receipts' : a.metric === 'expenses' ? 'vouchers' : 'records'}`}.`;
    const split = M.dims.find(d => !['day', 'week', 'month'].includes(d));
    const g = groups(cur, split).sort((x, y) => y.value - x.value);
    columns = [C('item', DIM_LABEL[split], 'text'), C('value', M.label, vt), ...(M.agg !== 'avg' ? [C('share', 'Share', 'pct')] : [])];
    table = g.map(x => ({ item: x.label, value: x.value, ...(M.agg !== 'avg' ? { share: pct(x.value, total) } : {}) }));
    if (g[0] && g.length > 1) insights.push(`${g[0].label} has the largest part (${show(g[0].value)}${M.agg !== 'avg' ? `, ${pct(g[0].value, total)}%` : ''}).`);
    chart = g.length > 1 ? { type: 'bar', labels: g.map(x => x.label), series: [{ name: M.label, values: g.map(x => x.value) }], unit: M.unit } : null;
    kpis = [{ label: a.op === 'average' ? 'Per working day' : 'Total', value: show(val) }, ...(M.timed ? [{ label: 'Days', value: String(days) }] : [])];
  }
  const cols = columns; const totals = {};
  for (const c of cols) if (['now', 'was', 'delta'].includes(c.key) || (c.key === 'value' && M.agg !== 'avg' && a.op !== 'trend')) totals[c.key] = table.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
  if (a.op === 'trend' && M.agg !== 'avg') totals.value = table.reduce((s, r) => s + r.value, 0);
  const spec = { kind: 'report', title: headline.label, subtitle: summary, kpis, meta: [['Question', ctx.utterance ?? ''], ['Measure', M.label], ['Scope', scopeTxt], ['Period', M.timed ? periodTxt + (a.compare_from ? ` · compared with ${dateText(a.compare_from)} – ${dateText(a.compare_to)}` : '') : 'As of today']],
    sections: [{ type: 'table', columns: cols, rows: table, totals: Object.keys(totals).length && table.length > 1 ? totals : null, empty: 'No records match this question.' }, ...(insights.length ? [{ type: 'list', title: 'What stands out', items: insights }] : [])],
    notes: ['Computed by the LearnX Analyst from module records (not estimated). Ask “why” or “compare with last month” to go deeper.'], provenance: { source: `LearnX Analyst · ${M.label}`, as_of: ctx.clock.iso() } };
  const follow = a.op === 'compare' || a.op === 'why' ? ['Show the trend month by month', 'Download as Excel'] : a.op === 'trend' ? [`Compare this month with last month`, 'Download as Excel'] : [`Why did it change from last month?`, 'Download as PDF'];
  return { kind: 'ANALYSIS', metric: a.metric, op: a.op, headline, summary, insights, chart, kpis, columns: cols.map(c => c.key), table: table.map(r => Object.fromEntries(cols.map(c => [c.key, r[c.key] == null ? '—' : c.type === 'money' ? money(r[c.key]) : c.type === 'pct' ? `${r[c.key]}%` : String(r[c.key])]))),
    spec, lineage: { source: `LearnX Analyst · ${M.label}`, filters: { from: a.from, to: a.to, campuses: ids.map(campusName), class: a.class_ref ?? null }, as_of: ctx.clock.iso() }, follow_ups: M.timed ? follow : ['Download as PDF', 'Download as Excel'] };
}
const to = a => !!a.to;

/** Insights for any table-shaped answer or report (used to make every answer explain itself). */
export function insightsForSpec(spec) {
  const t = (spec?.sections ?? []).find(s => s.type === 'table'); if (!t || t.rows.length < 2) return [];
  const out = []; const moneyCol = t.columns.find(c => c.type === 'money' && !/^(average|avg)/i.test(c.key)); const label = t.columns.find(c => c.type === 'text' || c.type === 'date');
  if (moneyCol && label) {
    const sorted = t.rows.slice().sort((x, y) => (y[moneyCol.key] ?? 0) - (x[moneyCol.key] ?? 0)); const sum = t.rows.reduce((s, r) => s + (r[moneyCol.key] ?? 0), 0);
    const nm = r => label.type === 'date' ? dateText(r[label.key]) : r[label.key];
    if (sorted[0]?.[moneyCol.key] > 0) out.push(`Highest ${moneyCol.label.toLowerCase()}: ${nm(sorted[0])} (${money(sorted[0][moneyCol.key])}${sum > 0 && t.rows.length > 2 ? `, ${pct(sorted[0][moneyCol.key], sum)}% of the total` : ''}).`);
    const neg = t.rows.filter(r => r[moneyCol.key] < 0); if (neg.length) out.push(`${neg.length} row${neg.length === 1 ? '' : 's'} negative.`);
    if (label.type === 'date' && t.rows.length >= 6) { const h = Math.floor(t.rows.length / 2); const a = t.rows.slice(0, h).reduce((s, r) => s + (r[moneyCol.key] ?? 0), 0) / h, b = t.rows.slice(-h).reduce((s, r) => s + (r[moneyCol.key] ?? 0), 0) / h; if (a) out.push(`Second half of the period averages ${money(Math.round(b))} a day against ${money(Math.round(a))} in the first half (${pct(b - a, a) >= 0 ? '+' : ''}${pct(b - a, a)}%).`); }
  }
  const pc = t.columns.find(c => c.type === 'pct' && c.key !== 'share'); if (pc && label && !moneyCol) { const low = t.rows.filter(r => r[pc.key] != null).sort((x, y) => x[pc.key] - y[pc.key])[0]; if (low) out.push(`Lowest ${pc.label.toLowerCase()}: ${low[label.key]} (${low[pc.key]}%).`); }
  return out.slice(0, 3);
}
