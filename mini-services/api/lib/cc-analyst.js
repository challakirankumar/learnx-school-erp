// Edition 11 · The Analyst: "ask anything about the numbers" (PDF §E2, prompt M38).
// A small semantic layer (metrics × dimensions × periods) over the product's own ledgers, so a
// question no fixed command covers still gets a correct, explained answer: totals, averages,
// rankings ("which class has the highest dues"), shares, trends ("month by month"), comparisons
// ("this month vs last month", "main vs north") and "why" questions (which mode / head / class
// drove the change). Every answer carries: a plain-language summary, insights (≤ 3), a chart
// { type, labels, series, unit }, KPIs, a typed table (→ the Edition 10 document spec, so PDF /
// Excel / CSV / print all agree to the rupee) and the exact filters used. Numbers are computed
// from the module tables, never estimated. Faithful port of kit-v11 engine/src/analyst.js,
// pointed at the product's SQLite tables (bnr_receipts/payments/lines, bnr_expenses,
// attendance_sessions/records, marks/exams/subjects, bnr_enquiries, students).
import { all, get } from "./db.js";
import { money, dateText, amountWords } from "./cc-docs.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pct = (a, b) => (b ? Math.round(a * 1000 / b) / 10 : 0);
const cap = (s) => String(s).replace(/^\w/, (c) => c.toUpperCase());
const STUDENT = `s.first_name||' '||coalesce(s.last_name,'')`;
const campusName = (id) => (id === 1 ? "Main" : id === 2 ? "North" : id == null ? "—" : String(id));
const campusId = (name) => (/north/i.test(String(name)) ? 2 : /main|hq/i.test(String(name)) ? 1 : null);
/* class labels the way people say them: "Class 1", "Class 9-A", "KG 1" */
const gradeLabel = (g) => (/^kg\b/i.test(String(g)) ? String(g).replace(/\s+/g, " ").trim() : `Class ${String(g).replace(/^Grade\s*/i, "").trim()}`);
const sectionLabel = (g, s) => `${gradeLabel(g)}-${s}`;
/* lookups loaded once (houses, bus routes, fee heads): a dimension value never costs a query per row */
const lookup = (sql) => { try { return new Map(all(sql).map((x) => [x.id, x.name])); } catch { return new Map(); } };
const HOUSE_OF = lookup("SELECT id, name FROM houses");
const ROUTE_OF = lookup("SELECT id, name FROM bus_routes");
const HEAD_OF = lookup("SELECT id, name FROM fee_heads");
const CAMPUS_IDS = (() => { try { return all("SELECT id FROM campuses WHERE school='bnr' ORDER BY id").map((x) => Number(x.id)); } catch { return [1, 2]; } })();   // a campus split shows every campus, also the one with nothing (Edition 12: the ledgers are the tenant's — school 'bnr' — never another school's campus)
const houseOf = (id) => HOUSE_OF.get(id) ?? "—";
const transportOf = (id) => (id ? ROUTE_OF.get(id) ?? `Route ${id}` : "Own transport");
const PRESENT = "lower(ar.status)='present'";   // the register spells the status in both cases (imports write UPPER CASE)

/* ── metrics: where the numbers come from, how they aggregate, which dimensions split them, who
//    may see them (product roles — the same permission lists the Edition 10 governed reports use) ── */
export const METRICS = {
  collection: { label: "Fee collection", unit: "money", agg: "sum", perm: ["School Admin", "Principal", "Accounts", "Accountant"], money: true, timed: true, scope: "campus", countDistinct: "rid",
    dims: ["day", "week", "month", "campus", "mode", "head", "class", "section"],
    words: /\b(collect(ion|ed)?s?|fees? (collected|received|income)|income|revenue|receipts? amount|money (came|received)|jama|payment modes?|modes? of payment|paid (by|through|via) (cash|upi|cheque|online))\b/,
    none: "No fee collection was recorded", noun: "fee collection", things: "receipts",
    // one row per receipt LINE at the current revision (so "by fee head" is the line's own head and
    // the lines add up to the receipt register, as in the module's Fee Collection report); the
    // receipt's CURRENT payment decides its mode (a revision replaces the payment rows)
    rows(campus) {
      const rows = all(`SELECT rc.id rid, rc.receipt_no, rc.receipt_date date, rc.total, l.amount, l.fee_head_id, rc.holder_id,
          (SELECT sec.campus_id FROM students st JOIN sections sec ON sec.id=st.section_id WHERE st.id=rc.holder_id) campus,
          (SELECT sec.id FROM students st JOIN sections sec ON sec.id=st.section_id WHERE st.id=rc.holder_id) section_id
        FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision
        WHERE rc.status!='cancelled' AND rc.holder_type='student'`);
      const pays = all(`SELECT p.receipt_id, p.mode FROM bnr_receipt_payments p JOIN bnr_receipts rc ON rc.id=p.receipt_id AND p.revision=rc.revision WHERE rc.status!='cancelled'`);
      const modeOf = new Map();
      for (const p of pays) if (!modeOf.has(p.receipt_id)) modeOf.set(p.receipt_id, p.mode);
      const secs = all("SELECT sec.id, sec.name, g.name grade FROM sections sec JOIN grades g ON g.id=sec.grade_id");
      const secOf = new Map(secs.map((s) => [s.id, s]));
      return rows.filter((r) => !campus || r.campus === campus).map((r) => {
        const sec = secOf.get(r.section_id);
        return {
          date: r.date, campus: r.campus, mode: modeOf.get(r.rid) ?? "—", head: HEAD_OF.get(r.fee_head_id) ?? "—",
          class: sec ? gradeLabel(sec.grade) : null, section: sec ? sectionLabel(sec.grade, sec.name) : null,
          value: Math.round(Number(r.amount) * 100), count: 1, rid: r.rid,
        };
      });
    } },
  expenses: { label: "Expenses", unit: "money", agg: "sum", perm: ["School Admin", "Principal", "Accounts", "Accountant"], money: true, timed: true, scope: "school",
    dims: ["day", "week", "month", "campus", "head", "vendor", "mode"],
    words: /\b(expenses?|expenditure|spend(ing)?|spent|costs?|outflow|kharcha|vouchers?)\b/,
    none: "No expenses were recorded", noun: "expenses", things: "vouchers",
    rows() {
      // the product records expenses school-wide (no campus on the voucher) — the same honest
      // note the Edition 10 day book carries
      return all(`SELECT e.expense_date date, e.party_name, e.amount, e.mode, (SELECT name FROM chart_of_accounts ca WHERE ca.id=e.head_id) head
        FROM bnr_expenses e WHERE e.status!='cancelled'`)
        .map((e) => ({ date: e.date, campus: 0, head: e.head ?? "—", vendor: e.party_name ?? "—", mode: e.mode ?? "—", value: Math.round(Number(e.amount) * 100), count: 1 }));
    } },
  dues: { label: "Fee dues", unit: "money", agg: "sum", perm: ["School Admin", "Principal", "Accounts", "Accountant"], money: true, timed: false, scope: "campus",
    dims: ["class", "section", "campus", "house", "transport", "student"],
    words: /\b(dues?|outstanding|pending fees?|fees? (pending|due|balance)|unpaid|defaulters?|baki|baaki)\b/,
    none: "No fee dues match", noun: "fee dues", things: "students",
    // the same formula as the Edition 10 defaulters report: active assignments − receipt lines at
    // the current revision (assigned minus paid), per active student
    rows(campus) {
      return all(`SELECT s.id, ${STUDENT} student, g.name grade, sec.name section, sec.campus_id campus, sec.id sid, s.house_id, s.gender, s.transport_route_id,
          ROUND(COALESCE(a.assigned,0) - COALESCE(p.paid,0), 2) due
        FROM students s JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
        LEFT JOIN (SELECT holder_id, SUM(amount) assigned FROM bnr_fee_assignments WHERE holder_type='student' AND status='active' GROUP BY holder_id) a ON a.holder_id=s.id
        LEFT JOIN (SELECT rc.holder_id, SUM(l.amount) paid FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.status!='cancelled' GROUP BY rc.holder_id) p ON p.holder_id=s.id
        WHERE s.status='Active'`)
        .filter((r) => !campus || r.campus === campus)
        .map((r) => ({ class: gradeLabel(r.grade), section: sectionLabel(r.grade, r.section), campus: r.campus, sid: r.sid,
          house: houseOf(r.house_id), transport: transportOf(r.transport_route_id), student: r.student,
          value: Math.round(Number(r.due) * 100), count: Number(r.due) > 0 ? 1 : 0 }));
    } },
  attendance: { label: "Attendance", unit: "pct", agg: "avg", perm: ["School Admin", "Principal", "Teacher", "Registrar"], money: false, timed: false, scope: "campus",
    dims: ["class", "section", "campus", "house", "gender", "transport", "student"],
    words: /\b(attendance|present(ee)?ism|absent(eeism)?|hazri|regularity)\b/,
    none: "No attendance records match", noun: "attendance", things: "students",
    // per student: present records ÷ all records (a student with no records yet counts as 100,
    // as the module's low-attendance report does)
    rows(campus) {
      return all(`SELECT s.id, ${STUDENT} student, g.name grade, sec.name section, sec.campus_id campus, sec.id sid, s.house_id, s.gender, s.transport_route_id, COALESCE(ar.pct,100) pct
        FROM students s JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
        LEFT JOIN (SELECT student_id, ROUND(100.0*SUM(CASE WHEN ${PRESENT} THEN 1 ELSE 0 END)/COUNT(*),1) pct FROM attendance_records ar GROUP BY student_id) ar ON ar.student_id=s.id
        WHERE s.status='Active'`)
        .filter((r) => !campus || r.campus === campus)
        .map((r) => ({ class: gradeLabel(r.grade), section: sectionLabel(r.grade, r.section), campus: r.campus, sid: r.sid,
          house: houseOf(r.house_id), gender: r.gender === "F" ? "Girls" : r.gender === "M" ? "Boys" : "—", transport: transportOf(r.transport_route_id), student: r.student,
          value: Number(r.pct), count: 1 }));
    } },
  students: { label: "Students", unit: "int", agg: "count", perm: ["School Admin", "Principal", "Teacher", "Registrar"], money: false, timed: false, scope: "campus",
    dims: ["class", "section", "campus", "house", "gender", "transport"],
    words: /\b(students?|strength|enrol(l)?ment|headcount|pupils?|children|bachche|kids)\b/,
    none: "No students match", noun: "students", things: "students",
    rows(campus) {
      return all(`SELECT s.id, g.name grade, sec.name section, sec.campus_id campus, s.house_id, s.gender, s.transport_route_id
        FROM students s JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id WHERE s.status='Active'`)
        .filter((r) => !campus || r.campus === campus)
        .map((r) => ({ class: gradeLabel(r.grade), section: sectionLabel(r.grade, r.section), campus: r.campus,
          house: houseOf(r.house_id), gender: r.gender === "F" ? "Girls" : r.gender === "M" ? "Boys" : "—",
          transport: transportOf(r.transport_route_id), value: 1, count: 1 }));
    } },
  marks: { label: "Average marks", unit: "pct", agg: "avg", perm: ["School Admin", "Principal", "Teacher", "Registrar"], money: false, timed: false, scope: "campus",
    dims: ["subject", "student", "class", "section"],
    words: /\b(marks|scores?|results?|performance|grades|percentage)\b/,
    none: "No marks match", noun: "marks", things: "scores",
    rows() {
      return all(`SELECT ROUND(AVG(m.score*100.0/m.max_score),1) pct, COUNT(*) n, sub.name subject, ${STUDENT} student, g.name grade, sec.name section
        FROM marks m JOIN subjects sub ON sub.id=m.subject_id
        JOIN students s ON s.id=m.student_id JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
        WHERE s.status='Active'
        GROUP BY m.student_id, sub.id`)
        .map((r) => ({ subject: r.subject, student: r.student, class: gradeLabel(r.grade), section: sectionLabel(r.grade, r.section), value: Number(r.pct), count: 1 }));
    } },
  enquiries: { label: "Admission enquiries", unit: "int", agg: "count", perm: ["School Admin", "Principal", "Registrar"], money: false, timed: false, scope: "school",
    dims: ["class", "stage", "month", "campus"],
    words: /\b(enquir(y|ies)|inquir(y|ies)|leads?|admission (requests?|interest))\b/,
    none: "No admission enquiries match", noun: "admission enquiries", things: "enquiries",
    rows() {
      // the enquiry register carries no campus column — said plainly, never guessed
      return all(`SELECT e.enquiry_no, e.student_name, e.grade_id, e.status, e.enquiry_date
        FROM bnr_enquiries e ORDER BY e.id DESC LIMIT 2000`)
        .map((e) => ({ class: e.grade_id ? gradeLabel(get("SELECT name FROM grades WHERE id=?", [e.grade_id])?.name ?? "—") : "—",
          stage: cap(String(e.status ?? "NEW").toLowerCase().replace(/[-_]/g, " ")), month: String(e.enquiry_date ?? "").slice(0, 7), campus: "Not recorded",
          date: String(e.enquiry_date ?? ""), value: 1, count: 1 }));
    } },
};

/* dimension words, the analytic cue, labels — as in the kit */
const DIM_WORDS = [["month", /\b(monthly|month[- ]?(wise|on[- ]month|by[- ]month)|per month|each month|by month|in each month)\b/], ["week", /\b(weekly|week[- ]?wise|per week|by week|week by week)\b/], ["day", /\b(daily|day[- ]?wise|per day|each day|by (day|date)|date[- ]?wise)\b/],
  ["campus", /\b(campus(es)?|branch(es)?|main (vs|versus|and) north|north (vs|versus|and) main)\b/], ["mode", /\b(mode|payment (mode|method)|cash|upi|cheque|online)\b/], ["head", /\b(heads?|categor(y|ies)|type of expense)\b/], ["vendor", /\b(vendors?|suppliers?|part(y|ies)|payees?)\b/],
  ["section", /\b(sections?|divisions?)\b/], ["class", /\b(class(es)?|grades?|standards?)\b/], ["house", /\bhouses?\b/], ["gender", /\b(gender|boys|girls)\b/], ["transport", /\b(routes?|bus|transport)\b/],
  ["subject", /\bsubjects?\b/], ["student", /\b(students?|who|pupils?|which child)\b/], ["stage", /\b(stages?|status|pipeline|funnel)\b/]];
export const ANALYTIC_CUE = /\b((by|per|in each|for each|across)\s+(class(es)?|campus(es)?|sections?|modes?|payment modes?|heads?|subjects?|stages?|houses?|months?|routes?|vendors?|gender)|(class|campus|section|mode|head|subject|month|house)[- ]wise|compare|comparison|vs\.?|versus|trend|trending|over time|top \d+|bottom \d+|top|highest|lowest|most|least|maximum|minimum|best|worst|average|avg|mean|why|reason for|rank(ing)?|growth|grew|increase[ds]?|decrease[ds]?|drop(ped)?|fell|rise|rose|going (up|down)|month on month|share|percentage of|breakdown|split|distribution|which (class|campus|section|mode|head|subject|day|month|house|route|vendor|student)|how (does|do|did) .* compare|difference between)\b/;

const DIM_LABEL = { day: "Date", week: "Week", month: "Month", campus: "Campus", mode: "Payment mode", head: "Expense head", vendor: "Paid to", class: "Class", section: "Section", house: "House", gender: "Gender", transport: "Transport", subject: "Subject", student: "Student", stage: "Stage" };
const DIM_PLURAL = { day: "Dates", week: "Weeks", month: "Months", campus: "Campuses", mode: "Payment modes", head: "Heads", vendor: "Vendors", class: "Classes", section: "Sections", house: "Houses", gender: "Groups", transport: "Routes", subject: "Subjects", student: "Students", stage: "Stages" };
/* "head" means a fee head for collection and an expense head for expenses */
const dimLabel = (dim, M) => (dim === "head" ? (M === METRICS.collection ? "Fee head" : "Expense head") : DIM_LABEL[dim]);
const MODE_LABEL = { UPI: "UPI", Cash: "Cash", CASH: "Cash", CHEQUE: "Cheque", Cheque: "Cheque", "Online Transfer": "Online", ONLINE: "Online", "—": "—" };
const keyOf = (r, dim) => dim === "day" ? r.date : dim === "month" ? String(r.date ?? "").slice(0, 7) : dim === "week" ? weekOf(r.date) : dim === "campus" ? (typeof r.campus === "number" || r.campus == null ? (r.campus === 0 ? "School-wide" : campusName(r.campus)) : r.campus) : dim === "mode" ? MODE_LABEL[r.mode] ?? cap(String(r.mode ?? "—")) : r[dim] ?? "—";
const weekOf = (d) => { const t = new Date(d + "T00:00:00Z"); const dow = (t.getUTCDay() + 6) % 7; return new Date(t.getTime() - dow * 864e5).toISOString().slice(0, 10); };
const labelOfKey = (dim, k) => dim === "month" ? `${MONTHS[Number(String(k).slice(5)) - 1] ?? ""} ${String(k).slice(0, 4)}` : dim === "week" ? `Week of ${dateText(k)}` : dim === "day" ? dateText(k) : String(k);
const shift = (iso, days) => new Date(Date.parse(iso + "T00:00:00Z") + days * 864e5).toISOString().slice(0, 10);
const spanDays = (p) => Math.round((Date.parse(p.to) - Date.parse(p.from)) / 864e5) + 1;
const intText = (v) => Number(v).toLocaleString("en-IN");

/** The period before `p`, same length (a calendar month → the month before; a month in progress →
 *  the same days last month). "this term" compares with Term 1 (parseAnalysis). */
export function previousPeriod(p) {
  if (p.from.endsWith("-01") && p.from.slice(0, 7) === p.to.slice(0, 7)) {
    const [y, m] = p.from.split("-").map(Number); const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    const last = new Date(Date.UTC(py, pm, 0)).getUTCDate(); const day = Math.min(Number(p.to.slice(8)), last);
    const isFullMonth = Number(p.to.slice(8)) === new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: `${py}-${String(pm).padStart(2, "0")}-01`, to: `${py}-${String(pm).padStart(2, "0")}-${String(isFullMonth ? last : day).padStart(2, "0")}`, said: isFullMonth ? "the month before" : "the same days last month" };
  }
  const n = spanDays(p); return { from: shift(p.from, -n), to: shift(p.from, -1), said: n === 1 ? "the day before" : `the previous ${n} days` };
}

/** Understand an analytical question → plan (or null when it is not one). `period(t)` is the
 *  Edition 10 period parser (parsePeriodE10). */
export function parseAnalysis(text, { today, period }) {
  const t = " " + String(text).toLowerCase() + " ";
  const metric = Object.entries(METRICS).find(([k, M]) => M.words.test(t) && !(k === "students" && /\b(dues?|attendance|marks|scores|outstanding|fees)\b/.test(t)) && !(k === "collection" && /\bexpens/.test(t) && !/\bvs\b|versus|compare|and expens/.test(t)))?.[0];
  if (!metric) return null;
  // "income vs expense" compares two measures — the finance command's own question (PDF §E2
  // routing rule), never a comparison with an earlier period
  if (metric === "collection" && /\bexpens/.test(t) && /\bvs\b|versus|and expens/.test(t)) return null;
  const M = METRICS[metric];
  let op = /\bwhy\b|reason for|what (caused|drove)|explain (the )?(drop|fall|rise|increase|decrease)/.test(t) ? "why"
    : /\b(compare|comparison|vs\.?|versus|difference between|how (does|do|did) .* compare|against last|than last)\b/.test(t) ? "compare"
    : /\b(trend|over time|month on month|month by month|growth|grew|going (up|down)|monthly|week by week|day by day)\b/.test(t) ? "trend"
    : /\b(top|highest|most|maximum|best|largest|biggest)\b/.test(t) ? "top" : /\b(bottom|lowest|least|minimum|worst|smallest|weakest)\b/.test(t) ? "bottom"
    : /\b(average|avg|mean|per day|typical)\b/.test(t) && M.agg === "sum" ? "average" : /\b(share|percentage of|breakdown|split|distribution|by)\b/.test(t) ? "breakdown" : "total";
  let by = /\bwhich (student|child|pupil)|\bwho (has|have|is|are)\b|\b(students?|pupils?|children) (with|who|by)\b|\btop \d+ (students?|pupils?|defaulters?)/.test(t) && M.dims.includes("student") ? "student" : DIM_WORDS.find(([d, re]) => M.dims.includes(d) && re.test(t) && !(d === "student" && metric === "students") && !(d === "mode" && op === "breakdown" && /\bcash\b|\bupi\b/.test(t) && !/mode/.test(t)))?.[0] ?? null;
  if (by === "class" && /\bmy class\b/.test(t) && M.dims.includes("student")) by = "student";
  if (op === "trend" && (!by || !["day", "week", "month"].includes(by))) by = /\bday|daily\b/.test(t) ? "day" : /\bweek/.test(t) ? "week" : "month";
  if (["top", "bottom", "breakdown"].includes(op) && !by) by = M.dims.find((d) => !["day", "week", "month"].includes(d)) ?? M.dims[0];
  if (op === "why" || (op === "compare" && !/\b(main|north)\b.*\b(vs|versus|and|with)\b.*\b(main|north)\b/.test(t))) by = by && !["day", "week", "month"].includes(by) ? by : null;
  if (op === "compare" && /\b(main|north)\b.*\b(vs|versus|and|with)\b.*\b(main|north)\b/.test(t)) { op = "breakdown"; by = "campus"; }
  const n = Number(t.match(/\b(?:top|bottom|best|worst|lowest|highest)\s+(\d{1,2})\b/)?.[1] ?? (/(students?|who|which child)/.test(t) && by === "student" ? 10 : 5));
  let p = M.timed ? period(t) : null;
  if (M.timed && !p) p = op === "trend" ? { from: "2026-06-01", to: today, said: "this academic year" } : { from: today.slice(0, 8) + "01", to: today, said: "this month" };
  if (p && p.to > today) p = { ...p, to: today };
  const compareTo = M.timed && (op === "compare" || op === "why") ? (p.said === "this term" ? { from: "2026-06-01", to: "2026-09-30", said: "Term 1" } : previousPeriod(p)) : null;
  const campus = /\bnorth\b/.test(t) && !/\bmain\b/.test(t) ? "north" : /\bmain\b/.test(t) && !/\bnorth\b/.test(t) ? "main" : null;
  const cls = t.match(/\b(?:class|grade|std)\s*(\d{1,2})\s*-?\s*([ab])?\b/); const section = t.match(/\b(\d{1,2})\s*-?\s*([ab])\b/);
  const filter = { campus, class: cls ? `Class ${Number(cls[1])}` : null, section: section && !/\b\d{1,2}\s*(days?|k|lakh|%)\b/.test(t) && ["dues", "attendance", "students", "marks", "collection"].includes(metric) ? `Class ${Number(section[1])}-${section[2].toUpperCase()}` : null };
  if (filter.section && !cls) filter.class = filter.section.split("-")[0];
  return { metric, op, by, n, from: p?.from, to: p?.to, period_said: p?.said, compare_from: compareTo?.from, compare_to: compareTo?.to, compare_said: compareTo?.said, campus: filter.campus, class_ref: filter.class, section_ref: filter.section };
}

/* ── helpers shared by the operations ── */
const bare = (x) => String(x ?? "").replace(/^class\s*/i, "").replace(/^kg\s*/i, "KG").replace(/\s/g, "").toUpperCase();
const norm = (s) => String(s ?? "").replace(/^Class\s*/i, "").replace(/\s/g, "").toLowerCase();
/** A trend over a period with every bucket present (a month with nothing is a real 0, not a gap).
 *  Not for averages (a month with no records has no average) nor for very long day trends. */
function fillTrend(g, by, from, to) {
  if (!from || !to) return g;
  const keys = [];
  if (by === "month") {
    let [y, m] = from.split("-").map(Number); const [y2, m2] = to.split("-").map(Number);
    while (y < y2 || (y === y2 && m <= m2)) { keys.push(`${y}-${String(m).padStart(2, "0")}`); if (++m > 12) { m = 1; y++; } }
  } else if (by === "week") { let k = weekOf(from); for (const end = weekOf(to); k <= end && keys.length < 200; k = shift(k, 7)) keys.push(k); }
  else if (by === "day") { if (spanDays({ from, to }) > 93) return g; for (let k = from; k <= to; k = shift(k, 1)) keys.push(k); }
  else return g;
  const have = new Map(g.map((x) => [x.key, x]));
  return keys.map((k) => have.get(k) ?? { key: k, label: labelOfKey(by, k), value: 0, n: 0 });
}

/** Run an analysis plan (the validated args of the `analyze` command) against the product's
 *  ledgers. Throws CC-PERMISSION for a role that may not see the metric (a teacher never sees
 *  money; a parent never reaches the Analyst at all — the command is not in their profile).
 *  `sections` limits a teacher to their own sections. */
export function runAnalysis(user, aIn, { today, utterance = null, sections = [] } = {}) {
  const M = METRICS[aIn.metric];
  if (!M) { const e = new Error(`I can analyse ${Object.values(METRICS).map((x) => x.label.toLowerCase()).join(", ")}.`); e.code = "CC-VALIDATION"; e.status = 422; throw e; }
  // a teacher never sees money — said in the teacher's own words, before any other check
  if (user.role === "Teacher" && M.money) { const e = new Error("Teachers can't analyse money — ask for attendance, students, marks or enquiries instead."); e.code = "CC-PERMISSION"; e.status = 403; throw e; }
  if (!M.perm.includes(user.role)) { const e = new Error(`Your role can't see ${M.label.toLowerCase()}.`); e.code = "CC-PERMISSION"; e.status = 403; e.extra = { who_can: M.perm }; throw e; }
  const a = { ...aIn }; const notes = [];
  // a snapshot measure (no period) cannot be compared with an earlier period: it is shown as a
  // breakdown and the person is told why
  if (!M.timed && (a.op === "compare" || a.op === "why")) {
    a.op = "breakdown"; a.by = a.by && M.dims.includes(a.by) && !["day", "week", "month"].includes(a.by) ? a.by : M.dims.find((d) => !["day", "week", "month"].includes(d)) ?? null;
    notes.push(`${M.label} is a current picture, not a period — there is no earlier period to compare it with, so it is split by ${dimLabel(a.by, M).toLowerCase()} instead.`);
  }
  if (a.op === "trend" && !M.timed) {
    a.op = "breakdown"; a.by = a.by && M.dims.includes(a.by) ? a.by : M.dims.find((d) => !["day", "week", "month"].includes(d)) ?? null;
    notes.push(`${M.label} is a current picture of each record, not a dated series, so it is split by ${dimLabel(a.by, M).toLowerCase()} instead.`);
  }
  let rows = M.rows(a.campus ? campusId(a.campus) : null);
  if (a.campus && M.scope !== "campus") notes.push(`${M.label} is recorded for the whole school — ${a.metric === "enquiries" ? "the enquiry register carries" : "vouchers carry"} no campus, so the figure covers both campuses.`);
  // a teacher's analysis never leaves their own sections (their "class" is their own section)
  const teacherScope = user.role === "Teacher" && sections.length && ["class", "section", "student"].some((d) => M.dims.includes(d));
  if (teacherScope && a.by === "class") a.by = "section";
  if (teacherScope) {
    const wantSec = sections.map(bare); const wantCls = new Set(sections.map((s) => bare(s).split("-")[0]));
    rows = rows.filter((r) => (r.section != null ? wantSec.includes(bare(r.section)) : r.class != null ? wantCls.has(bare(r.class)) : false));
  }
  const matchCls = (r, ref, exact) => !r.class && !r.section ? true : [r.class, r.section].filter(Boolean).some((v) => norm(v) === norm(ref) || (!exact && norm(v).startsWith(norm(ref) + "-")) || bare(v) === bare(ref));
  if (a.class_ref) rows = rows.filter((r) => matchCls(r, a.class_ref, false));
  if (a.section_ref) rows = rows.filter((r) => matchCls(r, a.section_ref, true));
  const inP = (r, f, t) => !M.timed || (r.date >= f && r.date <= t);
  const cur = rows.filter((r) => inP(r, a.from ?? "0000-01-01", a.to ?? "9999-12-31"));
  const prev = a.compare_from ? rows.filter((r) => inP(r, a.compare_from, a.compare_to)) : null;
  const countOf = (list) => (M.countDistinct ? new Set(list.map((r) => r[M.countDistinct])).size : list.reduce((s, r) => s + (r.count ?? 1), 0));
  const agg = (list) => !list.length ? (M.agg === "avg" ? null : 0) : M.agg === "sum" ? Math.round(list.reduce((s, r) => s + r.value, 0)) : M.agg === "count" ? countOf(list) : Math.round(list.reduce((s, r) => s + r.value, 0) * 10 / list.length) / 10;
  const show = (v) => v == null ? "—" : M.unit === "money" ? money(v) : M.unit === "pct" ? `${v}%` : intText(v);
  const groups = (list, dim) => { const g = new Map(); for (const r of list) { const k = keyOf(r, dim); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
    // a campus split lists every campus — also one with nothing recorded
    if (dim === "campus" && M.scope === "campus" && !a.campus) for (const id of CAMPUS_IDS) if (!g.has(campusName(id))) g.set(campusName(id), []);
    return [...g.entries()].map(([k, l]) => ({ key: k, label: labelOfKey(dim, k), value: agg(l), n: countOf(l) })); };
  const scopeTxt = [a.section_ref ?? a.class_ref ?? (teacherScope ? sections.map((s) => (/^(class|kg)\b/i.test(s) ? s : `Class ${s}`)).join(", ") : null), a.campus ? `${campusName(campusId(a.campus))} campus` : !a.section_ref && !a.class_ref && !teacherScope ? (M.scope === "campus" ? "both campuses" : "the whole school") : null].filter(Boolean).join(" · ");
  const periodTxt = M.timed ? (a.from === a.to ? dateText(a.from) : a.from && a.to ? `${dateText(a.from)} – ${dateText(a.to)}` : "as of today") : "as of today";
  const spanTxt = M.timed && a.from && a.to ? (a.from === a.to ? `on ${dateText(a.from)}` : `between ${dateText(a.from)} and ${dateText(a.to)}`) : "";
  const byTxt = a.by === "month" ? "month by month" : a.by === "week" ? "week by week" : a.by === "day" ? "day by day" : "";
  const total = agg(cur); const insights = []; let chart = null; let columns, table, headline, summary, kpis = [];
  const C = (key, label, type) => ({ key, label, type }); const vt = M.unit === "money" ? "money" : M.unit === "pct" ? "pct" : "int";
  const hiWord = M.agg === "count" ? "most" : "highest", loWord = M.agg === "count" ? "fewest" : "lowest";
  const noneTxt = `${M.none}${spanTxt ? " " + spanTxt : " for this question"}.`;

  if (a.op === "compare" || a.op === "why") {
    const before = agg(prev); const diff = (total ?? 0) - (before ?? 0);
    const ch = before ? pct(diff, before) : null;                      // no percentage against nothing
    const dir = diff > 0 ? "up" : diff < 0 ? "down" : "unchanged";
    headline = { label: `${M.label} · ${periodTxt} vs ${a.compare_said}`, display: `${show(total)}${dir === "unchanged" ? " (no change)" : ch != null ? ` ${dir === "up" ? "▲" : "▼"} ${Math.abs(ch)}%` : dir === "up" ? " (new)" : ""}` };
    summary = `${M.label} for ${periodTxt} ${dir === "unchanged" ? "is the same as" : `is ${show(Math.abs(diff))} ${dir === "up" ? "higher" : "lower"} than`} ${a.compare_said} (${show(before)}${ch != null && dir !== "unchanged" ? `, ${dir === "up" ? "+" : "−"}${Math.abs(ch)}%` : ""}).`;
    kpis = [{ label: periodTxt, value: show(total) }, { label: `${cap(a.compare_said)} (${dateText(a.compare_from)} – ${dateText(a.compare_to)})`, value: show(before) }, { label: "Change", value: `${diff >= 0 ? "+" : "−"}${show(Math.abs(diff))}${ch != null ? ` (${ch >= 0 ? "+" : ""}${ch}%)` : ""}` }];
    // drivers: split the change by every non-time dimension, keep the one that explains the most
    const dims = (a.by ? [a.by] : M.dims.filter((d) => !["day", "week", "month"].includes(d)));
    const ranked = [];
    for (const d of dims) {
      const now = new Map(groups(cur, d).map((g) => [g.key, g])); const was = new Map(groups(prev, d).map((g) => [g.key, g]));
      const keys = [...new Set([...now.keys(), ...was.keys()])];
      const parts = keys.map((k) => ({ key: k, label: now.get(k)?.label ?? was.get(k)?.label ?? k, now: now.get(k)?.value ?? 0, was: was.get(k)?.value ?? 0 })).map((x) => ({ ...x, delta: x.now - x.was })).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
      const top = parts[0]; const share = diff ? Math.abs(top?.delta ?? 0) / Math.abs(diff) : 0;
      ranked.push({ dim: d, parts, share, split: keys.length > 1 });
    }
    // the dimension that explains the most of the change — one that really splits the figure (a
    // dimension with a single group, like "School-wide", explains nothing)
    let best = ranked.filter((x) => x.split).sort((x, y) => y.share - x.share)[0] ?? ranked[0] ?? null;
    const second = ranked.filter((x) => x.split && x.dim !== best?.dim).sort((x, y) => y.share - x.share)[0];
    columns = [C("item", best?.dim ? dimLabel(best.dim, M) : "Item", "text"), C("now", periodTxt, vt), C("was", cap(a.compare_said), vt), C("delta", "Change", vt), C("pct", "Change %", "pct")];
    table = (best?.parts ?? []).map((x) => ({ item: x.label, now: x.now, was: x.was, delta: x.delta, pct: x.was ? pct(x.delta, x.was) : null }));
    const driver = [];
    if (best && diff) {
      const topNow = best.parts.slice().sort((x, y) => y.now - x.now)[0];
      if (!before) driver.push(`Nothing was recorded ${a.compare_said}, so the whole ${show(total)} is new; ${topNow.label} is the largest part (${pct(topNow.now, total)}%).`);
      else {
        const movers = best.parts.filter((x) => Math.sign(x.delta) === Math.sign(diff)).slice(0, 2);
        if (movers.length) driver.push(`Most of the change comes from ${dimLabel(best.dim, M).toLowerCase()}: ${movers.map((x) => `${x.label} ${x.delta >= 0 ? "+" : "−"}${show(Math.abs(x.delta))}`).join(", ")}.`);
        const m2 = second?.parts.filter((x) => Math.sign(x.delta) === Math.sign(diff))[0];
        if (m2 && second.share > 0.3) driver.push(`By ${dimLabel(second.dim, M).toLowerCase()}, the biggest change is ${m2.label} (${m2.delta >= 0 ? "+" : "−"}${show(Math.abs(m2.delta))}).`);
      }
      const against = best.parts.find((x) => Math.sign(x.delta) === -Math.sign(diff) && x.delta);
      if (against && before) driver.push(`Moving the other way: ${against.label} (${against.delta >= 0 ? "+" : "−"}${show(Math.abs(against.delta))}).`);
    }
    if (M.timed) {
      const daysNow = new Set(cur.map((r) => r.date)).size, daysWas = new Set(prev?.map((r) => r.date) ?? []).size;
      const span = spanDays({ from: a.from, to: a.to });
      const perDay = [];
      if (M.agg === "sum" && daysNow && daysWas && total && before) { const a1 = Math.round(total / daysNow / 100) * 100, b1 = Math.round(before / daysWas / 100) * 100; perDay.push(`Per ${a.metric === "collection" ? "collection" : "working"} day: ${show(a1)} now against ${show(b1)} before (${a1 >= b1 ? "+" : "−"}${Math.abs(pct(a1 - b1, b1))}%), so ${Math.abs(pct(a1 - b1, b1)) < Math.abs(ch ?? 0) / 2 ? "most of the difference is fewer days, not smaller days" : "the days themselves are " + (a1 >= b1 ? "bigger" : "smaller")}.`); }
      if (daysNow !== daysWas) perDay.push(`There ${daysNow === 1 ? "was" : "were"} ${daysNow} day${daysNow === 1 ? "" : "s"} with ${M.things} in this period against ${daysWas} before${span < 31 && String(a.compare_said).includes("same days") ? " (month to date compared with the same days last month)" : ""}.`);
      driver.push(...perDay);
    }
    insights.push(...driver.slice(0, 3));
    chart = { type: "bar", labels: (best?.parts ?? []).slice(0, 8).map((x) => x.label), series: [{ name: periodTxt, values: (best?.parts ?? []).slice(0, 8).map((x) => x.now) }, { name: cap(a.compare_said), values: (best?.parts ?? []).slice(0, 8).map((x) => x.was) }], unit: M.unit };
  } else if (a.op === "trend") {
    const raw = groups(cur, a.by);
    const g = (M.agg === "avg" ? raw : fillTrend(raw, a.by, a.from, a.to)).slice().sort((x, y) => String(x.key).localeCompare(String(y.key)));
    columns = [C("period", DIM_LABEL[a.by], "text"), C("value", M.label, vt), C("change", "Change vs previous", "pct")];
    table = g.map((x, i) => ({ period: x.label, value: x.value, change: i && g[i - 1].value ? pct(x.value - g[i - 1].value, g[i - 1].value) : null }));
    const hi = g.slice().sort((x, y) => y.value - x.value)[0], lo = g.slice().sort((x, y) => x.value - y.value)[0];
    const best = M.agg === "avg" ? "best" : "highest", worst = M.agg === "avg" ? "worst" : "lowest";
    headline = { label: `${M.label} ${byTxt} · ${periodTxt}`, display: show(total) };
    summary = !g.length ? noneTxt
      : g.length === 1 ? `${M.label} ${M.timed ? `for ${periodTxt}` : byTxt}: ${show(M.agg === "avg" ? g[0].value : total)}${M.agg === "avg" ? "" : " in total"}, all of it in ${hi.label}.`
      : M.timed ? `${M.label} from ${periodTxt}: ${show(total)} in total. ${cap(best)} ${a.by} was ${hi.label} (${show(hi.value)}); ${lo.key !== hi.key ? `${worst} was ${lo.label} (${show(lo.value)})` : "every period is the same"}.`
      : `${M.label} ${byTxt}: ${cap(best)} ${a.by} was ${hi.label} (${show(hi.value)}); ${lo.key !== hi.key ? `${worst} was ${lo.label} (${show(lo.value)})` : "every period is the same"}.`;
    const real = g.filter((x) => x.value);
    if (g.length >= 3) { const half = Math.floor(g.length / 2); const f = g.slice(0, half).reduce((s, x) => s + x.value, 0) / half, l = g.slice(-half).reduce((s, x) => s + x.value, 0) / half;
      if (f || l) insights.push(f ? `The recent ${half} ${a.by}${half === 1 ? "" : "s"} average ${show(Math.round(l * 10) / 10)} against ${show(Math.round(f * 10) / 10)} for the first ${half}: ${l >= f ? "rising" : "falling"} (${pct(l - f, f)}%).` : `Nothing in the first ${half} ${a.by}${half === 1 ? "" : "s"}; the recent ${half} average ${show(Math.round(l * 10) / 10)} a ${a.by}.`); }
    if (real.length === 1 && g.length > 1) insights.push(`Only ${real[0].label} has any ${M.noun} in this period; the other ${g.length - 1} ${a.by}${g.length - 1 === 1 ? "" : "s"} show zero.`);
    if (a.to && a.by === "month" && g.at(-1)?.key === a.to.slice(0, 7) && !a.to.endsWith(String(new Date(Date.UTC(+a.to.slice(0, 4), +a.to.slice(5, 7), 0)).getUTCDate()))) insights.push(`${g.at(-1).label} is month to date.`);
    chart = { type: "line", labels: g.map((x) => x.label.replace(/ 2026$/, "")), series: [{ name: M.label, values: g.map((x) => x.value) }], unit: M.unit };
    kpis = [{ label: M.agg === "avg" ? "Overall" : "Total", value: show(total) }, ...(hi && g.length > 1 ? [{ label: `${cap(best)} ${a.by}`, value: hi.label.replace(/ 2026$/, ""), sub: show(hi.value) }] : [])];
  } else if (a.by) {
    const all2 = groups(cur, a.by); const sum = all2.reduce((s, x) => s + (x.value ?? 0), 0);
    const g = all2.slice().sort((x, y) => (a.op === "bottom" ? x.value - y.value : y.value - x.value));
    const lim = ["top", "bottom"].includes(a.op) ? g.slice(0, a.n) : g;
    const lead = a.op === "top" ? `Top ${a.n}` : a.op === "bottom" ? `Bottom ${a.n}` : "";
    columns = [C("rank", "#", "int"), C("item", dimLabel(a.by, M), "text"), C("value", M.label, vt), ...(M.agg !== "avg" ? [C("share", "Share", "pct")] : []), C("n", a.metric === "dues" ? "Students with dues" : M.agg === "avg" ? "Records" : cap(M.things), "int")];
    table = lim.map((x, i) => ({ rank: i + 1, item: x.label, value: x.value, ...(M.agg !== "avg" ? { share: pct(x.value, sum) } : {}), n: x.n }));
    const first = lim[0], last = ["top", "bottom"].includes(a.op) ? null : g.at(-1);
    const word = a.op === "bottom" ? loWord : hiWord;
    headline = { label: `${lead} ${a.by === "head" ? (M === METRICS.expenses ? "expense head" : "fee head") : M.label.toLowerCase() + " by " + dimLabel(a.by, M).toLowerCase()}${lead && a.by === "head" ? "s" : ""} · ${scopeTxt}${M.timed ? " · " + periodTxt : ""}`.trim().replace(/^\w/, (c) => c.toUpperCase()), display: first ? `${first.label}: ${show(first.value)}` : "—" };
    // expenses and enquiries are recorded for the whole school: a campus split says so instead of
    // crowning a "School-wide" group
    const schoolWideTxt = a.metric === "enquiries"
      ? `The enquiry register carries no campus, so its ${intText(total)} admission enquiries cannot be split between Main and North.`
      : `Vouchers carry no campus, so the ${show(total)} of ${M.label.toLowerCase()} is recorded for the whole school and cannot be split between Main and North.`;
    summary = !first ? noneTxt
      : a.by === "campus" && M.scope !== "campus" ? schoolWideTxt
      : `${first.label} has the ${word} ${M.noun} (${show(first.value)}${M.agg !== "avg" && sum ? `, ${pct(first.value, sum)}% of ${show(sum)}` : ""})${["top", "bottom"].includes(a.op) && lim.length > 1 ? `; ${lim.length} shown` : ""}${g.length > 1 && last && last !== first ? `; ${a.op === "bottom" ? hiWord : loWord} is ${last.label} (${show(last.value)})` : ""}.`;
    if (M.agg !== "avg" && g.length > 2 && sum) { const top2 = g.slice(0, 2).reduce((s, x) => s + x.value, 0); insights.push(`The top two (${g.slice(0, 2).map((x) => x.label).join(" and ")}) account for ${pct(top2, sum)}% of the total.`); }
    if (a.metric === "attendance") { const below = cur.filter((r) => r.value < 75).length; if (below) insights.push(`${intText(below)} student${below === 1 ? "" : "s"} in this scope ${below === 1 ? "is" : "are"} below 75% attendance.`); }
    if (a.metric === "dues") { const n = cur.filter((r) => r.value > 0).length; insights.push(`${intText(n)} of ${intText(cur.length)} students have dues; the average due among them is ${money(n ? Math.round(sum / n / 100) * 100 : 0)}.`); }
    if (a.metric === "marks") { const weak = groups(cur, "subject").sort((x, y) => x.value - y.value)[0]; if (weak && a.by !== "subject") insights.push(`Weakest subject overall: ${weak.label} (${weak.value}% average).`); const fails = cur.filter((r) => r.value < 35).length; if (fails) insights.push(`${intText(fails)} subject score${fails === 1 ? "" : "s"} below 35 (pass mark).`); }
    chart = { type: "bar", labels: lim.slice(0, 12).map((x) => x.label), series: [{ name: M.label, values: lim.slice(0, 12).map((x) => x.value) }], unit: M.unit };
    kpis = [{ label: M.agg === "avg" ? "Overall average" : "Total", value: show(total) }, { label: g.length === 1 ? DIM_LABEL[a.by] : DIM_PLURAL[a.by] ?? DIM_LABEL[a.by], value: intText(g.length) }];
  } else {
    const n = countOf(cur); const days = M.timed ? new Set(cur.map((r) => r.date)).size : 0;
    const val = a.op === "average" && M.timed ? Math.round(total / Math.max(1, days)) : total;
    headline = { label: `${a.op === "average" ? "Average " + (M.timed ? "per working day" : "") + " · " : ""}${M.label} · ${scopeTxt}${M.timed ? " · " + periodTxt : ""}`, display: show(val) };
    summary = !cur.length ? noneTxt : `${M.label}${a.op === "average" ? " per working day" : ""} for ${scopeTxt}${M.timed ? `, ${periodTxt}` : ""}: ${show(val)}${M.timed ? ` across ${days} day${days === 1 ? "" : "s"}` : ""}${M.agg === "count" || M.agg === "avg" ? "" : ` from ${intText(n)} ${M.things}`}.`;
    const split = M.dims.find((d) => !["day", "week", "month"].includes(d) && !(d === "campus" && M.scope !== "campus"));
    const g = cur.length && split ? groups(cur, split).sort((x, y) => y.value - x.value) : [];
    columns = [C("item", split ? dimLabel(split, M) : "Item", "text"), C("value", M.label, vt), ...(M.agg !== "avg" ? [C("share", "Share", "pct")] : [])];
    table = g.map((x) => ({ item: x.label, value: x.value, ...(M.agg !== "avg" ? { share: pct(x.value, total) } : {}) }));
    if ((g[0]?.value ?? 0) > 0 && g.length > 1) insights.push(`${g[0].label} has the largest part (${show(g[0].value)}${M.agg !== "avg" ? `, ${pct(g[0].value, total)}%` : ""}).`);
    chart = (g[0]?.value ?? 0) > 0 && g.length > 1 ? { type: "bar", labels: g.map((x) => x.label), series: [{ name: M.label, values: g.map((x) => x.value) }], unit: M.unit } : null;
    kpis = [{ label: a.op === "average" ? "Per working day" : M.agg === "count" ? "Count" : "Total", value: show(val) }, ...(M.timed ? [{ label: "Days", value: String(days) }] : [])];
  }
  insights.push(...notes);
  const cols = columns; const totals = {};
  for (const c of cols) if (["now", "was", "delta"].includes(c.key) || (c.key === "value" && M.agg !== "avg" && a.op !== "trend")) totals[c.key] = table.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
  if (a.op === "trend" && M.agg !== "avg") totals.value = table.reduce((s, r) => s + r.value, 0);
  const asOf = new Date().toISOString().replace("T", " ").slice(0, 19);
  const kept = insights.slice(0, 3);
  const spec = { kind: "report", title: headline.label, subtitle: summary, kpis,
    meta: [["Question", utterance ?? ""], ["Measure", M.label], ["Scope", scopeTxt], ["Period", M.timed ? periodTxt + (a.compare_from ? ` · compared with ${dateText(a.compare_from)} – ${dateText(a.compare_to)}` : "") : "As of today"]],
    sections: [{ type: "table", columns: cols, rows: table, totals: Object.keys(totals).length && table.length > 1 ? totals : null, empty: "No records match this question." }, ...(kept.length ? [{ type: "list", title: "What stands out", items: kept }] : [])],
    notes: ["Computed by the LearnX Analyst from module records (not estimated). Ask “why” or “compare with last month” to go deeper."], provenance: { source: `LearnX Analyst · ${M.label}`, as_of: asOf } };
  const follow = a.op === "compare" || a.op === "why" ? ["Show the trend month by month", "Download as Excel"] : a.op === "trend" ? ["Compare this month with last month", "Download as Excel"] : ["Why did it change from last month?", "Download as PDF"];
  return { kind: "ANALYSIS", metric: a.metric, op: a.op, headline, summary, insights: kept, chart, kpis, columns: cols.map((c) => c.key),
    table: table.map((r) => Object.fromEntries(cols.map((c) => [c.key, r[c.key] == null ? "—" : c.type === "money" ? money(r[c.key]) : c.type === "pct" ? `${r[c.key]}%` : c.type === "int" ? intText(r[c.key]) : String(r[c.key])]))),
    spec, lineage: { source: `LearnX Analyst · ${M.label}`, filters: { from: a.from ?? null, to: a.to ?? null, campus: a.campus ?? null, class: a.class_ref ?? null, section: a.section_ref ?? null }, as_of: asOf },
    follow_ups: M.timed ? follow : ["Download as PDF", "Download as Excel"] };
}

/** Insights for any table-shaped answer or report (Edition 11 §E5: every answer explains itself). */
export function insightsForSpec(spec) {
  const t = (spec?.sections ?? []).find((s) => s.type === "table"); if (!t || t.rows.length < 2) return [];
  const out = []; const moneyCol = t.columns.find((c) => c.type === "money" && !/^(average|avg)/i.test(c.key)); const label = t.columns.find((c) => c.type === "text" || c.type === "date");
  if (moneyCol && label) {
    const sorted = t.rows.slice().sort((x, y) => (y[moneyCol.key] ?? 0) - (x[moneyCol.key] ?? 0)); const sum = t.rows.reduce((s, r) => s + (r[moneyCol.key] ?? 0), 0);
    const nm = (r) => (label.type === "date" ? dateText(r[label.key]) : r[label.key]);
    if ((sorted[0]?.[moneyCol.key] ?? 0) > 0) out.push(`Highest ${String(moneyCol.label).replace(/^[A-Z]/, (c) => c.toLowerCase())}: ${nm(sorted[0])} (${money(sorted[0][moneyCol.key])}${sum > 0 && t.rows.length > 2 ? `, ${pct(sorted[0][moneyCol.key], sum)}% of the total` : ""}).`);
    const neg = t.rows.filter((r) => (r[moneyCol.key] ?? 0) < 0); if (neg.length) out.push(`${neg.length} row${neg.length === 1 ? "" : "s"} negative.`);
    if (label.type === "date" && t.rows.length >= 6) { const h = Math.floor(t.rows.length / 2); const a = t.rows.slice(0, h).reduce((s, r) => s + (r[moneyCol.key] ?? 0), 0) / h, b = t.rows.slice(-h).reduce((s, r) => s + (r[moneyCol.key] ?? 0), 0) / h; if (a) out.push(`Second half of the period averages ${money(Math.round(b))} a day against ${money(Math.round(a))} in the first half (${pct(b - a, a) >= 0 ? "+" : ""}${pct(b - a, a)}%).`); }
  }
  const pc = t.columns.find((c) => c.type === "pct" && c.key !== "share"); if (pc && label && !moneyCol) { const low = t.rows.filter((r) => r[pc.key] != null).sort((x, y) => x[pc.key] - y[pc.key])[0]; if (low) out.push(`Lowest ${pc.label.toLowerCase()}: ${low[label.key]} (${low[pc.key]}%).`); }
  return out.slice(0, 3);
}

export { amountWords };
