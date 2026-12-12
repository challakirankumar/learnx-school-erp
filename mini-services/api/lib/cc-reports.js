// Edition 10 · The report catalogue, ported from the Developer Kit (engine/src/reports.js) and
// pointed at the product's REAL tables (bnr_receipts/payments/lines, bnr_expenses,
// attendance_sessions/records, bnr_enquiries, leave_requests/leave_balances,
// ops_library_loans/books). Fifteen governed reports, each built as a document (typed columns,
// totals, period, campus, source) so the screen, PDF, Excel and CSV agree to the rupee.
// A report is chosen by id ("run_report"), by asking in words ("day book for October",
// "defaulters above 10k"), or from the Reports gallery. Never steals existing commands:
// class-specific dues stay get_pending_fees; grouped finance reports stay build_report.
import { all, get } from "./db.js";
import { money, dateText, totalsFor } from "./cc-docs.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const C = (key, label, type = "text") => ({ key, label, type });
const period = (a) => (a.from === a.to ? dateText(a.from) : `${dateText(a.from)} – ${dateText(a.to)}`);
const mask = (p) => (p ? p.slice(0, 2) + "••••" + p.slice(-4) : "");
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (isoDate, n) => { const d = new Date(isoDate + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const todayLocal = () => new Date().toISOString().slice(0, 10);
const sum = (list, k = "amount") => list.reduce((s, x) => s + (Number(x[k]) || 0), 0);
const monIdx = (w) => MONTHS.findIndex((x) => x.toLowerCase().startsWith(String(w).toLowerCase().slice(0, 3))) + 1;


/* ── periods: today · yesterday · this/last week · last N days · this/last month · a month
 *   name · "from 1 Oct to 15 Oct" · this term · this academic year (Edition 10 rules) ── */
export function parsePeriodE10(t, today) {
  const y = addDays(today, -1);
  if (/yesterday|\bkal\b|कल|ನಿನ್ನೆ|أمس|امس/.test(t)) return { from: y, to: y, said: "yesterday" };
  if (/\btoday\b|\baaj\b|आज|ಇಂದು|اليوم/.test(t)) return { from: today, to: today, said: "today" };
  if (/last week|pichhle hafte|पिछले सप्ताह/.test(t)) {
    const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7; // Monday = 0
    const mon = addDays(today, -dow - 7); return { from: mon, to: addDays(mon, 6), said: "last week" };
  }
  if (/this month|is mahine|इस महीने|ಈ ತಿಂಗಳು|هذا الشهر/.test(t)) return { from: today.slice(0, 8) + "01", to: today, said: "this month" };
  if (/this week|is hafte|इस सप्ताह/.test(t)) { const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7; return { from: addDays(today, -dow), to: today, said: "this week" }; }
  const lastN = t.match(/(?:last|past|previous)\s+(\d{1,3})\s+days?/); if (lastN) return { from: addDays(today, -Number(lastN[1]) + 1), to: today, said: lastN[0] };
  if (/this term|current term|term so far/.test(t)) return { from: "2026-10-01", to: today, said: "this term" };
  if (/this (academic |school )?year|academic year|year to date|so far this year|\bytd\b|since june/.test(t)) return { from: "2026-06-01", to: today, said: "this academic year" };
  const span = t.match(/(?:from|between)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:to|and|till|until|-)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)?[a-z]*/i);
  if (span) { const yr = today.slice(0, 4); const d = (dd, mm) => `${yr}-${String(monIdx(mm)).padStart(2, "0")}-${String(dd).padStart(2, "0")}`; return { from: d(span[1], span[2]), to: d(span[3], span[4] ?? span[2]), said: span[0] }; }
  if (/last month|pichhle mahine|पिछले महीने/.test(t)) {
    const d = new Date(today.slice(0, 8) + "01T00:00:00Z"); d.setUTCDate(0);
    return { from: iso(d).slice(0, 8) + "01", to: iso(d), said: "last month" };
  }
  const m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*(\d{1,2})\b/i);
  if (m) {
    const day = Number(m[1] ?? m[4]); const mon = monIdx(m[2] ?? m[3]);
    let year = Number(today.slice(0, 4)); const cand = `${year}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return { from: cand, to: cand, said: m[0] };
  }
  // "may I see…", "march ahead": the verbs are not the months May and March (Task 88)
  const verbNotMonth = /\bmay\s+(?:i|we|you|he|she|they|it|be|not|have|has|also|need|want|take|help|can|do|does|know|see|get|please|kindly|request|ask|use|try|come|go|check)\b|\bmarch\s+(?:ahead|forward)\b/.test(t);
  // Task 88: typo'd months — "novmbr", "octobr", "septmbr". A word of 5+ letters that starts with
  // a month's first three letters AND is a subsequence of the month's name (all its letters appear
  // in order) is read as that month. "marks" / "market" never match: they are not subsequences
  // of "march", and the strict whole-word regex above still handles the clean spellings.
  const fuzzyMonthOf = (w) => {
    for (const m of MONTHS) {
      const ml = m.toLowerCase();
      if (w.length >= 5 && w.length <= ml.length + 2 && w.startsWith(ml.slice(0, 3))) {
        let i = 0;
        for (const ch of ml) { if (i < w.length && ch === w[i]) i++; }
        if (i === w.length) return ml;
      }
    }
    return null;
  };
  const tm = t.replace(/[a-z]{5,}/g, (w) => fuzzyMonthOf(w) ?? w);
  const mo = verbNotMonth ? null : tm.match(/\b(?:in|for|during|of|month of)?\s*(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b(?:\s+(20\d\d))?/);
  if (mo) {
    const mn = monIdx(mo[1]); let yr = Number(mo[2] ?? today.slice(0, 4)); const ym = `${yr}-${String(mn).padStart(2, "0")}`;
    if (!mo[2] && ym > today.slice(0, 7)) yr -= 1;
    const first = `${yr}-${String(mn).padStart(2, "0")}-01`; const last = new Date(Date.UTC(yr, mn, 0)).toISOString().slice(0, 10);
    return { from: first, to: last > today ? today : last, said: mo[0].trim() };
  }
  return null;
}

/** Catalogue: id → definition. `period` = default period when none is said. */
export const REPORTS = [
  { id: "fee_collection_daily", group: "Fees", title: "Daily fee collection", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "month", words: ["daily collection", "day wise collection", "date wise collection", "collection by date"], desc: "Receipts and amount for each day, split by payment mode." },
  { id: "fee_collection_mode", group: "Fees", title: "Fee collection by payment mode", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "month", words: ["mode wise collection", "payment mode report", "collection by payment mode"], desc: "Cash, UPI, cheque and online: receipts, amount and share." },
  { id: "fee_collection_campus", group: "Fees", title: "Fee collection by campus", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "month", words: ["campus wise collection", "campus wise report"], desc: "Each campus: receipts, amount, share." },
  { id: "fee_collection_monthly", group: "Fees", title: "Monthly fee collection", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "year", words: ["monthly collection", "month wise collection", "collection by month"], desc: "Month by month for the academic year." },
  { id: "fee_dues_class", group: "Fees", title: "Fee dues by class", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "none", words: ["dues by class", "class wise dues", "outstanding by class", "class wise outstanding"], desc: "Students, students with dues and the outstanding amount for every section." },
  { id: "fee_defaulters", group: "Fees", title: "Fee defaulters", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "none", words: ["defaulters list", "defaulter list", "defaulters", "defaulters report", "list defaulters"], desc: "Every student with dues, highest first, with the parent’s contact." },
  { id: "fee_receipts", group: "Fees", title: "Fee receipts register", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "month", words: ["receipts register", "receipt register", "list receipts", "receipts list", "receipts report"], desc: "Every receipt issued: number, student, head, mode, amount, cashier." },
  { id: "expense_register", group: "Expenses", title: "Expense register", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "month", words: ["expense register", "voucher register", "list vouchers", "vouchers list", "expense list", "expenses list"], desc: "Every voucher: date, paid to, head, account, amount." },
  { id: "expense_head", group: "Expenses", title: "Expenses by head", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "month", words: ["head wise expenses", "head wise expense report"], desc: "Fuel, electricity, maintenance…: vouchers, amount, share." },
  { id: "day_book", group: "Accounts", title: "Day book · income and expenses", perm: ["School Admin", "Principal", "Accounts", "Accountant"], period: "month", words: ["day book", "daybook", "cash book", "income and expense", "income vs expense", "net cash"], desc: "For each day: fee income, expenses and the net." },
  { id: "attendance_today", group: "Attendance", title: "Attendance today by class", perm: ["School Admin", "Principal", "Teacher", "Registrar"], period: "none", words: ["attendance report", "attendance summary", "class wise attendance", "today's attendance", "attendance by class"], desc: "On roll, present, absent and % for every section; unmarked sections flagged." },
  { id: "attendance_low", group: "Attendance", title: "Students below 75% attendance", perm: ["School Admin", "Principal", "Teacher", "Registrar"], period: "none", words: ["low attendance report", "attendance shortage"], desc: "Students under the threshold this term, lowest first." },
  { id: "admissions_enquiries", group: "Admissions", title: "Admission enquiries", perm: ["School Admin", "Principal", "Registrar"], period: "none", words: ["enquiry report", "enquiries report", "enquiry register", "admission enquiries", "enquiry list"], desc: "Every enquiry: child, class, parent, status, visit." },
  { id: "staff_leave", group: "Staff", title: "Staff leave balances", perm: ["School Admin", "Principal"], period: "none", words: ["leave report", "staff leave report", "leave register"], desc: "Casual, sick and earned leave left for every staff member, with pending requests." },
  { id: "library_overdue", group: "Library", title: "Overdue library books", perm: ["School Admin", "Principal", "Teacher", "Registrar"], period: "none", words: ["library report", "overdue report", "library overdue report"], desc: "Books past due with days over and fines." },
];
export const reportById = (id) => REPORTS.find((r) => r.id === id);

/** Match words to a report id (used by the rules interpreter; the model gateway uses the enum). */
export function matchReport(t) {
  const s = " " + String(t).toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\b(fees?|the|of|all)\b/g, " ").replace(/\s+/g, " ") + " ";
  let best = null;
  for (const r of REPORTS) for (const w of r.words) if (s.includes(" " + w + " ") || s.includes(" " + w.replace(/ /g, "") + " ")) { if (!best || w.length > best.w.length) best = { id: r.id, w }; }
  return best?.id ?? null;
}

/* ── the data (real tables) ── */
const STUDENT = `s.first_name||' '||coalesce(s.last_name,'')`;
function receiptsIn(campus, from, to) {
  // fee income: issued receipts (net of cancellations), campus via the holder's section
  const q = `SELECT rc.id, rc.receipt_no, rc.revision, rc.receipt_date, rc.total, rc.status, rc.collected_by_name, rc.holder_id,
      (SELECT s.section_id FROM students s WHERE s.id=rc.holder_id AND rc.holder_type='student') section_id
    FROM bnr_receipts rc WHERE rc.status!='cancelled' AND rc.holder_type='student'
    AND rc.receipt_date BETWEEN ? AND ? ${campus && campus !== "ALL" ? "AND rc.holder_id IN (SELECT s.id FROM students s JOIN sections sec ON sec.id=s.section_id WHERE sec.campus_id=?)" : ""}`;
  const rows = campus && campus !== "ALL" ? all(q, [from, to, campus]) : all(q, [from, to]);
  return rows.map((r) => ({ ...r, amount: Number(r.total) * 100, date: r.receipt_date }));
}
function paysOf(receiptIds) {
  if (!receiptIds.length) return [];
  return all(`SELECT id, receipt_id, mode, amount FROM bnr_receipt_payments WHERE receipt_id IN (${receiptIds.map(() => "?").join(",")}) ORDER BY receipt_id`, receiptIds)
    .map((x) => ({ ...x, amount: Number(x.amount) * 100 }));
}
function expensesIn(from, to) {
  return all(`SELECT e.id, e.voucher_no, e.revision, e.expense_date, e.party_name, e.amount, e.mode, e.status, e.head_id,
      (SELECT name FROM chart_of_accounts ca WHERE ca.id=e.head_id) head,
      (SELECT ba.bank_name FROM bank_accounts ba WHERE ba.id=e.bank_account_id) account
    FROM bnr_expenses e WHERE e.status!='cancelled' AND e.expense_date BETWEEN ? AND ? ORDER BY e.expense_date, e.voucher_no`, [from, to])
    .map((e) => ({ ...e, amount: Number(e.amount), amount_paise: Math.round(Number(e.amount) * 100), date: e.expense_date, party: e.party_name }));
}
function duePaiseOf(studentIds) {
  if (!studentIds.length) return new Map();
  const rows = all(`SELECT fa.holder_id id, COALESCE(SUM(fa.amount),0) assigned,
      COALESCE((SELECT SUM(l.amount) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=fa.holder_id AND rc.status!='cancelled'),0) paid
    FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.status='active' AND fa.holder_id IN (${studentIds.map(() => "?").join(",")})
    GROUP BY fa.holder_id`, studentIds);
  return new Map(rows.map((r) => [r.id, Math.round((Number(r.assigned) - Number(r.paid)) * 100)]));
}
const campusName = (id) => get("SELECT name FROM campuses WHERE id=?", [id])?.name ?? String(id);
const sectionLabel = (s) => `${s.grade ?? ""}${s.name ?? ""}`;

const defaultPeriod = (kind, today) => (kind === "year" ? { from: "2026-06-01", to: today } : kind === "month" ? { from: today.slice(0, 8) + "01", to: today } : { from: null, to: null });

/** Run one governed report as a document. args: {report, from, to, min_due_paise, threshold, class_ref, campus}. */
export function runReport(user, a = {}, { today = todayLocal(), asOf = null } = {}) {
  const def = reportById(a.report);
  if (!def) { const e = new Error(`There is no report called "${a.report}".`); e.code = "CC-RECORD-NOT-FOUND"; e.status = 404; throw e; }
  if (!def.perm.includes(user.role)) { const e = new Error(`Your role can't open the ${def.title} report.`); e.code = "CC-PERMISSION"; e.status = 403; throw e; }
  const dp = defaultPeriod(def.period, today); const from = a.from ?? dp.from, to = a.to ?? dp.to;
  const campus = a.campus ?? "ALL";
  const rcpts = from ? receiptsIn(campus, from, to) : [];
  const pays = paysOf(rcpts.map((r) => r.id));
  const exps = from ? expensesIn(from, to) : [];
  let columns, rows, kpis = [], notes = [], sub = from ? period({ from, to }) : "As of today", force = [], extraTotals = null;

  switch (def.id) {
    case "fee_collection_daily": {
      const days = [...new Set(rcpts.map((r) => r.date))].sort();
      columns = [C("date", "Date", "date"), C("receipts", "Receipts", "int"), C("cash", "Cash", "money"), C("upi", "UPI", "money"), C("cheque", "Cheque", "money"), C("online", "Online", "money"), C("total", "Total", "money")];
      rows = days.map((d) => { const x = rcpts.filter((r) => r.date === d); const paysFor = pays.filter((p) => x.some((r) => r.id === p.receipt_id)); const by = (k) => paysFor.filter((p) => p.mode === k).reduce((s2, p) => s2 + p.amount, 0); return { date: d, receipts: x.length, cash: by("Cash"), upi: by("UPI"), cheque: by("Cheque"), online: by("Online Transfer"), total: x.reduce((s2, r) => s2 + r.amount, 0) }; });
      const tot = sum(rcpts, "amount");
      kpis = [{ label: "Collected", value: money(tot) }, { label: "Receipts", value: String(rcpts.length) }, { label: "Collection days", value: String(days.length) }, { label: "Average a day", value: money(days.length ? tot / days.length : 0) }];
      break;
    }
    case "fee_collection_mode": case "fee_collection_campus": {
      const key = def.id.endsWith("mode") ? "mode" : "campus";
      const withPays = rcpts.map((r) => ({ ...r, pays: pays.filter((p) => p.receipt_id === r.id) }));
      const groupOf = (r) => key === "mode" ? (r.pays[0]?.mode ?? "—") : campusName(all("SELECT campus_id c FROM sections WHERE id=?", [r.section_id])[0]?.c ?? "?");
      const groups = [...new Set(withPays.map(groupOf))];
      const total = sum(rcpts, "amount");
      columns = [C(key, key === "mode" ? "Payment mode" : "Campus"), C("receipts", "Receipts", "int"), C("amount", "Amount", "money"), C("share", "Share", "pct")];
      rows = groups.map((g) => { const x = withPays.filter((r) => groupOf(r) === g); const amt = x.reduce((s2, r) => s2 + r.amount, 0); return { [key]: g, receipts: x.length, amount: amt, share: total ? Math.round(amt * 1000 / total) / 10 : 0 }; }).sort((x2, y2) => y2.amount - x2.amount);
      kpis = [{ label: "Collected", value: money(total) }, { label: "Receipts", value: String(rcpts.length) }, ...(rows[0] ? [{ label: `Largest ${key}`, value: rows[0][key], sub: `${rows[0].share}%` }] : [])];
      extraTotals = { share: rows.length ? 100 : 0 };
      break;
    }
    case "fee_collection_monthly": {
      const months = [...new Set(rcpts.map((r) => r.date.slice(0, 7)))].sort();
      columns = [C("month", "Month"), C("days", "Collection days", "int"), C("receipts", "Receipts", "int"), C("amount", "Amount", "money"), C("change", "Change vs previous", "pct")];
      rows = months.map((mo, i) => { const x = rcpts.filter((r) => r.date.startsWith(mo)); const prev = i ? sum(rcpts.filter((r) => r.date.startsWith(months[i - 1])), "amount") : null; const amt = sum(x, "amount"); return { month: `${MONTHS[Number(mo.slice(5)) - 1]} ${mo.slice(0, 4)}`, days: new Set(x.map((r) => r.date)).size, receipts: x.length, amount: amt, change: prev ? Math.round((amt - prev) * 1000 / prev) / 10 : null }; });
      kpis = [{ label: "Collected", value: money(sum(rcpts, "amount")) }, { label: "Best month", value: rows.slice().sort((x2, y2) => y2.amount - x2.amount)[0]?.month ?? "—" }, { label: "Receipts", value: String(rcpts.length) }];
      if (rows[rows.length - 1] && to === today) notes.push(`${rows[rows.length - 1].month} is month to date.`);
      break;
    }
    case "fee_dues_class": {
      const secs = all(`SELECT sec.id, sec.name, sec.campus_id, g.name grade FROM sections sec JOIN grades g ON g.id=sec.grade_id ${campus && campus !== "ALL" ? "WHERE sec.campus_id=?" : ""} ORDER BY g.id, sec.name`, campus && campus !== "ALL" ? [campus] : []);
      columns = [C("class", "Class"), C("campus", "Campus"), C("students", "On roll", "int"), C("with_dues", "With dues", "int"), C("outstanding", "Outstanding", "money"), C("average", "Average due", "money")];
      rows = secs.map((s) => {
        const st = all(`SELECT ${STUDENT} name, s.id FROM students s WHERE s.section_id=? AND s.status='Active'`, [s.id]);
        const dues = duePaiseOf(st.map((x) => x.id));
        const due = st.filter((x) => (dues.get(x.id) ?? 0) > 0);
        const outstanding = due.reduce((s2, x) => s2 + dues.get(x.id), 0);
        return { class: `${s.grade}-${s.name}`, campus: campusName(s.campus_id), students: st.length, with_dues: due.length, outstanding, average: due.length ? Math.round(outstanding / due.length) : 0 };
      });
      force = ["with_dues"]; const tot = rows.reduce((s2, r) => s2 + r.outstanding, 0);
      kpis = [{ label: "Outstanding", value: money(tot) }, { label: "Students with dues", value: String(rows.reduce((s2, r) => s2 + r.with_dues, 0)) }, { label: "Highest", value: rows.slice().sort((x2, y2) => y2.outstanding - x2.outstanding)[0]?.class ?? "—" }];
      extraTotals = { average: null };
      break;
    }
    case "fee_defaulters": {
      const min = a.min_due_paise ?? 0;
      let st = all(`SELECT s.id, s.admission_no, ${STUDENT} name, s.grade_id, s.section_id, s.guardian_id, sec.campus_id, g.name grade, sec.name section
        FROM students s JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
        WHERE s.status='Active' ${campus && campus !== "ALL" ? "AND sec.campus_id=?" : ""}`, campus && campus !== "ALL" ? [campus] : []);
      let list = st.map((x) => ({ ...x, guardian: get("SELECT full_name, phone FROM guardians WHERE id=?", [x.guardian_id]) }));
      const dues = duePaiseOf(list.map((x) => x.id));
      list = list.filter((x) => (dues.get(x.id) ?? 0) > min).map((x) => ({ ...x, due: dues.get(x.id) }));
      // Task 88 fix: the class filter actually filters. Callers arrive as "Class 8", "9A",
      // {grade_id: 10} (the F6 resolution) or {grade_label: "Grade 8 (…)"} — normalise every
      // shape, then match grade-exactly ("8" never matches "10") unless a section was named.
      const classOf = () => {
        if (a.class_ref) return String(a.class_ref);
        if (a.grade_id) { const g = get("SELECT name FROM grades WHERE id=?", [a.grade_id]); if (g?.name) return g.name; }
        if (a.grade_label) { const m2 = String(a.grade_label).match(/\b(KG \d|Grade \d+)\b/i); if (m2) return m2[1]; }
        return null;
      };
      const classRef = classOf();
      if (classRef) {
        const norm = (s) => String(s).toLowerCase().replace(/\s+/g, "").replace(/^(?:grade|class)/, "");
        const want = norm(classRef);                                  // "8", "9a", "kg1"
        const wantSection = /[a-z]/.test(want.replace(/^kg/, ""));
        list = list.filter((x) => {
          const g = norm(x.grade);                                    // "8" | "kg1"
          const row = g + String(x.section ?? "").toLowerCase();
          return wantSection ? row === want : g === want;
        });
      }
      list.sort((x2, y2) => y2.due - x2.due);
      columns = [C("adm_no", "Adm. no."), C("student", "Student"), C("class", "Class"), C("guardian", "Parent / guardian"), C("phone", "Mobile"), C("due", "Due", "money")];
      rows = list.map((x) => ({ adm_no: x.admission_no, student: x.name, class: `${x.grade}-${x.section}`, guardian: x.guardian?.full_name ?? "—", phone: mask(x.guardian?.phone), due: x.due }));
      sub = `${min ? `Dues above ${money(min)} · ` : ""}${classRef ? classRef + " · " : ""}as of ${dateText(today)}`;
      kpis = [{ label: "Students", value: String(rows.length) }, { label: "Total due", value: money(sum(list, "due")) }, { label: "Highest due", value: rows[0] ? money(rows[0].due) : "—", sub: rows[0]?.student }];
      break;
    }
    case "fee_receipts": {
      const list = rcpts.slice().sort((x2, y2) => y2.date.localeCompare(x2.date) || y2.receipt_no.localeCompare(x2.receipt_no));
      columns = [C("no", "Receipt no."), C("date", "Date", "date"), C("student", "Student"), C("class", "Class"), C("head", "Fee head"), C("mode", "Mode"), C("amount", "Amount", "money"), C("by", "Received by")];
      rows = list.map((r) => { const s = get(`SELECT ${STUDENT} name, s.section_id FROM students s WHERE s.id=?`, [r.holder_id]); const sec = s ? get("SELECT g.name grade, sec.name section FROM sections sec JOIN grades g ON g.id=sec.grade_id WHERE sec.id=?", [s.section_id]) : null; const head = get("SELECT fh.name FROM bnr_receipt_lines l JOIN fee_heads fh ON fh.id=l.fee_head_id WHERE l.receipt_id=? AND l.revision=? LIMIT 1", [r.id, r.revision])?.name ?? "—"; return { no: r.receipt_no, date: r.date, student: s?.name ?? "—", class: sec ? `${sec.grade}-${sec.section}` : "", head, mode: pays.filter((p) => p.receipt_id === r.id).map((p) => p.mode).join(", ") || "—", amount: r.amount, by: r.collected_by_name ?? "—" }; });
      kpis = [{ label: "Receipts", value: String(rows.length) }, { label: "Amount", value: money(sum(list, "amount")) }];
      notes.push("Individual receipts issued through the Fee Collection counter and the Command Centre. Bulk online receipts appear in the daily collection report.");
      break;
    }
    case "expense_register": {
      columns = [C("voucher", "Voucher no."), C("date", "Date", "date"), C("party", "Paid to"), C("head", "Head"), C("account", "Account"), C("amount", "Amount", "money")];
      rows = exps.map((e) => ({ voucher: e.voucher_no + (e.revision > 1 ? ` R${e.revision}` : ""), date: e.date, party: e.party ?? "—", head: e.head ?? "—", account: e.account ?? "—", amount: e.amount_paise }));
      kpis = [{ label: "Spent", value: money(sum(exps, "amount_paise")) }, { label: "Vouchers", value: String(exps.length) }];
      break;
    }
    case "expense_head": {
      const heads = [...new Set(exps.map((e) => e.head ?? "—"))]; const total = sum(exps, "amount_paise");
      columns = [C("head", "Expense head"), C("vouchers", "Vouchers", "int"), C("amount", "Amount", "money"), C("share", "Share", "pct")];
      rows = heads.map((h) => { const x = exps.filter((e) => (e.head ?? "—") === h); const amt = sum(x, "amount_paise"); return { head: h, vouchers: x.length, amount: amt, share: total ? Math.round(amt * 1000 / total) / 10 : 0 }; }).sort((x2, y2) => y2.amount - x2.amount);
      force = ["vouchers"]; extraTotals = { share: rows.length ? 100 : 0 };
      kpis = [{ label: "Spent", value: money(total) }, { label: "Vouchers", value: String(exps.length) }, ...(rows[0] ? [{ label: "Largest head", value: rows[0].head, sub: `${rows[0].share}%` }] : [])];
      break;
    }
    case "day_book": {
      const days = [...new Set([...rcpts.map((r) => r.date), ...exps.map((e) => e.date)])].sort();
      columns = [C("date", "Date", "date"), C("receipts", "Receipts", "int"), C("income", "Fee income", "money"), C("vouchers", "Vouchers", "int"), C("expense", "Expenses", "money"), C("net", "Net", "money")];
      rows = days.map((d) => { const inc = sum(rcpts.filter((r) => r.date === d), "amount"); const expd = sum(exps.filter((e) => e.date === d), "amount_paise"); return { date: d, receipts: rcpts.filter((r) => r.date === d).length, income: inc, vouchers: exps.filter((e) => e.date === d).length, expense: expd, net: inc - expd }; });
      force = ["vouchers"];
      kpis = [{ label: "Fee income", value: money(sum(rcpts, "amount")) }, { label: "Expenses", value: money(sum(exps, "amount_paise")) }, { label: "Net", value: money(sum(rcpts, "amount") - sum(exps, "amount_paise")) }];
      notes.push("Fee income is scoped to the selected campus; expenses are recorded school-wide, so the net reads income (scoped) − expenses (school-wide).");
      break;
    }
    case "attendance_today": {
      let asOfDate = a.date ?? today;
      let sessions = all(`SELECT id, section_id FROM attendance_sessions WHERE date=? AND status IN ('SUBMITTED','APPROVED','LOCKED','MARKED')`, [asOfDate]);
      if (!sessions.length) { const last = get(`SELECT date FROM attendance_sessions WHERE status IN ('SUBMITTED','APPROVED','LOCKED','MARKED') ORDER BY date DESC LIMIT 1`)?.date; if (last) { asOfDate = last; sessions = all(`SELECT id, section_id FROM attendance_sessions WHERE date=? AND status IN ('SUBMITTED','APPROVED','LOCKED','MARKED')`, [asOfDate]); sub = `As of ${dateText(asOfDate)} — today’s registers are not marked yet`; } }
      const secs = all(`SELECT sec.id, sec.name, sec.campus_id, g.name grade FROM sections sec JOIN grades g ON g.id=sec.grade_id ${campus && campus !== "ALL" ? "WHERE sec.campus_id=?" : ""} ORDER BY g.id, sec.name`, campus && campus !== "ALL" ? [campus] : []);
      const markedIds = new Set(sessions.map((x) => x.section_id));
      const absentBySec = new Map();
      for (const sess of sessions) {
        const n = get(`SELECT COUNT(*) c FROM attendance_records WHERE session_id=? AND status='Absent'`, [sess.id])?.c ?? 0;
        absentBySec.set(sess.section_id, (absentBySec.get(sess.section_id) ?? 0) + n);
      }
      columns = [C("class", "Class"), C("campus", "Campus"), C("roll", "On roll", "int"), C("present", "Present", "int"), C("absent", "Absent", "int"), C("pct", "Attendance", "pct"), C("status", "Register")];
      rows = secs.map((s) => { const n = get(`SELECT COUNT(*) c FROM students WHERE section_id=? AND status='Active'`, [s.id])?.c ?? 0; const marked = markedIds.has(s.id); const ab = marked ? (absentBySec.get(s.id) ?? 0) : null; return { class: `${s.grade}-${s.name}`, campus: campusName(s.campus_id), roll: n, present: marked ? n - ab : null, absent: ab, pct: marked && n ? Math.round((n - ab) * 1000 / n) / 10 : null, status: marked ? "Marked" : "Not marked yet" }; });
      force = ["roll", "present", "absent"]; sub = sub === "As of today" ? `${dateText(asOfDate)} · ${rows.filter((r) => r.status === "Marked").length} of ${rows.length} registers marked` : sub;
      const mk = rows.filter((r) => r.present != null); const pr = mk.reduce((s2, r) => s2 + r.present, 0), ro = mk.reduce((s2, r) => s2 + r.roll, 0);
      extraTotals = { pct: ro ? Math.round(pr * 1000 / ro) / 10 : null };
      kpis = [{ label: "Present", value: String(pr) }, { label: "Absent", value: String(mk.reduce((s2, r) => s2 + r.absent, 0)) }, { label: "Attendance", value: ro ? `${(pr * 100 / ro).toFixed(1)}%` : "—" }, { label: "Not marked", value: String(rows.length - mk.length) }];
      if (rows.length - mk.length) notes.push(`Not marked yet: ${rows.filter((r) => r.status !== "Marked").map((r) => r.class).join(", ")}. Totals count marked registers only.`);
      break;
    }
    case "attendance_low": {
      const th = a.threshold ?? 75;
      const list = all(`SELECT s.id, ${STUDENT} name, s.section_id, sec.campus_id, g.name grade, sec.name section,
          COALESCE((SELECT ROUND(100.0*SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END)/COUNT(*), 1) FROM attendance_records ar JOIN attendance_sessions ats ON ats.id=ar.session_id WHERE ar.student_id=s.id),100) pct
        FROM students s JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
        WHERE s.status='Active' ${campus && campus !== "ALL" ? "AND sec.campus_id=?" : ""} HAVING pct < ? ORDER BY pct`, ...(campus && campus !== "ALL" ? [campus, th] : [th]));
      columns = [C("student", "Student"), C("class", "Class"), C("attendance", "Attendance", "pct")];
      rows = list.map((x) => ({ student: x.name, class: `${x.grade}-${x.section}`, attendance: x.pct }));
      sub = `Below ${th}% · term to date · ${dateText(today)}`; kpis = [{ label: "Students", value: String(rows.length) }, { label: "Lowest", value: rows[0] ? `${rows[0].attendance}%` : "—", sub: rows[0]?.student }];
      break;
    }
    case "admissions_enquiries": {
      const list = all(`SELECT e.enquiry_no, e.enquiry_date, e.student_name, e.grade_id, e.family_name, e.guardian_phone, e.visit_at, e.status
        FROM bnr_enquiries e ORDER BY e.id DESC LIMIT 500`);
      columns = [C("no", "Enquiry no."), C("date", "Received", "date"), C("child", "Child"), C("class", "Class"), C("parent", "Parent"), C("phone", "Mobile"), C("visit", "Campus visit", "date"), C("status", "Stage")];
      rows = list.map((e) => ({ no: e.enquiry_no, date: e.enquiry_date, child: e.student_name, class: get("SELECT name FROM grades WHERE id=?", [e.grade_id])?.name ?? "", parent: e.family_name ?? "", phone: mask(e.guardian_phone), visit: (e.visit_at ?? "").slice(0, 10) || null, status: String(e.status ?? "NEW").replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) }));
      kpis = [{ label: "Enquiries", value: String(rows.length) }, { label: "New", value: String(rows.filter((r) => /new/i.test(r.status)).length) }, { label: "Visited", value: String(rows.filter((r) => /visit/i.test(r.status)).length) }];
      break;
    }
    case "staff_leave": {
      const types = all("SELECT id, code, name, annual_quota FROM leave_types ORDER BY id");
      const staff = all(`SELECT u.id, u.name, u.role FROM users u WHERE u.status='Active' AND u.role IN ('Teacher','Principal','Registrar','Accounts','Accountant','School Admin') ORDER BY u.name`);
      const pend = new Map();
      for (const lr of all("SELECT employee_id, leave_type_id, days, status FROM leave_requests WHERE status='PENDING'")) pend.set(lr.employee_id, [...(pend.get(lr.employee_id) ?? []), `${types.find((t) => t.id === lr.leave_type_id)?.code ?? lr.leave_type_id} ${lr.days} day${lr.days === 1 ? "" : "s"}`]);
      columns = [C("staff", "Staff"), C("role", "Role"), ...types.map((t) => C(t.code.toLowerCase().replace(/[^a-z]/g, ""), `${t.name} left`, "int")), C("pending", "Pending requests")];
      rows = staff.map((s) => { const r = { staff: s.name, role: s.role }; for (const t of types) { const b = get("SELECT entitled, used FROM leave_balances WHERE employee_id=? AND leave_type_id=? AND year=?", [s.id, t.id, today.slice(0, 4)]); r[t.code.toLowerCase().replace(/[^a-z]/g, "")] = b ? Number(b.entitled) - Number(b.used) : (t.annual_quota ?? 0); } r.pending = pend.get(s.id)?.join(", ") || ""; return r; });
      force = []; kpis = [{ label: "Staff", value: String(rows.length) }, { label: "Pending requests", value: String(all("SELECT COUNT(*) c FROM leave_requests WHERE status='PENDING'")[0].c) }];
      break;
    }
    case "library_overdue": {
      const asof = a.as_of ?? today;
      const list = all(`SELECT l.id, l.due_at, l.returned_at, l.fine, b.title, s.id sid, ${STUDENT} student, g.name grade, sec.name section, sec.campus_id
        FROM ops_library_loans l JOIN ops_library_books b ON b.id=l.book_id JOIN students s ON s.id=l.student_id
        JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
        WHERE l.returned_at IS NULL AND l.due_at < ? ${campus && campus !== "ALL" ? "AND sec.campus_id=?" : ""} ORDER BY l.due_at`,
        campus && campus !== "ALL" ? [asof, campus] : [asof]);
      const dd = (x) => Math.max(0, Math.round((Date.parse(asof) - Date.parse(x)) / 864e5));
      columns = [C("book", "Book"), C("student", "Student"), C("class", "Class"), C("due", "Was due", "date"), C("days_over", "Days over", "int"), C("fine", "Fine", "money")];
      rows = list.map((x) => ({ book: x.title, student: x.student, class: `${x.grade}-${x.section}`, due: String(x.due_at).slice(0, 10), days_over: dd(x.due_at), fine: dd(x.due_at) * 200 })).sort((x2, y2) => y2.days_over - x2.days_over);
      force = []; kpis = [{ label: "Books overdue", value: String(rows.length) }, { label: "Fines", value: money(rows.reduce((s2, r) => s2 + r.fine, 0)) }];
      break;
    }
  }
  let totals = totalsFor(columns, rows, { force }); if (totals && extraTotals) { for (const [k, v] of Object.entries(extraTotals)) if (v == null) delete totals[k]; else totals[k] = v; }
  if (["staff_leave", "admissions_enquiries", "library_overdue", "attendance_low"].includes(def.id)) totals = null;
  const campusTxt = campus && campus !== "ALL" ? campusName(campus) : "All campuses";
  const spec = {
    kind: "report", title: def.title, subtitle: sub,
    meta: [["Period", from ? period({ from, to }) : "As of today"], ["Campus", campusTxt], ["Rows", String(rows.length)], ["Source", `LearnX ${({ Fees: "Fee Collection", Expenses: "Finance", Accounts: "Finance", Attendance: "Attendance", Admissions: "Admissions", Staff: "HR & Leave", Library: "Library" })[def.group] ?? def.group} module`]],
    kpis,
    sections: [{ type: "table", columns, rows, totals: rows.length ? totals : null, empty: `No ${def.group.toLowerCase()} records for ${from ? period({ from, to }) : "today"}${campus && campus !== "ALL" ? " in " + campusTxt : ""}.` }],
    notes,
    provenance: { source: `${def.title} · governed report · ${def.group}`, as_of: asOf ?? new Date().toISOString().replace("T", " ").slice(0, 19) },
  };
  return { def, spec, from, to, rows, columns, totals };
}

/** Display rows (formatted strings) for clients that show a plain table. */
export function displayRows(columns, rows) {
  const f = (v, t) => (v == null || v === "" ? "—" : t === "money" ? money(v) : t === "date" ? dateText(v) : t === "pct" ? `${v}%` : String(v));
  return rows.map((r) => Object.fromEntries(columns.map((c) => [c.key, f(r[c.key], c.type)])));
}
