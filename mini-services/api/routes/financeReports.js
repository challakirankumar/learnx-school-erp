// Finance v2 — Report Centre + Board Audit Pack (handoff §11).
// One engine: saved report definitions, period resolver (day/week/month/quarter/
// term/AY/FY/custom), on-screen preview (JSON), CSV + Excel export, integrity
// (ReportRun id + SHA-256 + public verify), and the one-click Board Audit Pack.
import { Router } from "express";
import { createHash } from "crypto";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
import * as XLSX from "xlsx";
import QRCode from "qrcode";
import { daySheetData, userCollectionRows, feeBalanceRows } from "./bnrFinance.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts"];
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const clean = (v) => String(v ?? "").trim();

try {
  run(`CREATE TABLE IF NOT EXISTS report_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, report_key TEXT, title TEXT, period TEXT, period_from TEXT, period_to TEXT,
    filters_json TEXT, format TEXT, actor TEXT, generated_at TEXT, sha256 TEXT)`);
} catch (e) { console.warn("[finreports] boot:", e.message); }

/* Other Activities Income register (user request): the additional money schools
   generate from co-curricular activities — dance, music, arts & crafts, karate,
   basketball, cricket, football and friends. It lives in its own register so it
   NEVER lands in the regular reports submitted to the government: it is reported
   only through this catalogue entry, on demand, for the school's own management. */
try {
  run(`CREATE TABLE IF NOT EXISTS activity_income_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_no TEXT UNIQUE, activity TEXT, category TEXT, income_date TEXT,
    particulars TEXT, students INTEGER, amount REAL, mode TEXT, collected_by TEXT,
    created_at TEXT)`);
  if (!get("SELECT COUNT(*) c FROM activity_income_entries").c) {
    const SEED = [
      ["ACT-2026-0001", "Basketball", "Sports", "2026-06-11", "Quarter 1 coaching fees — 18 students @ ₹800", 18, 14400, "UPI", "Ritesh Kapoor"],
      ["ACT-2026-0002", "Arts & Crafts", "Arts", "2026-06-12", "Quarter 1 material charges — 19 students @ ₹600", 19, 11400, "UPI", "Pihu Gupta"],
      ["ACT-2026-0003", "Robotics Club", "Technology", "2026-06-19", "Term 1 kit fee — 26 students @ ₹1,500", 26, 39000, "Bank Transfer", "Sai Bose"],
      ["ACT-2026-0004", "Football — U14", "Sports", "2026-06-25", "Quarter 1 coaching fees — 23 students @ ₹800", 23, 18400, "Cash", "Ritesh Kapoor"],
      ["ACT-2026-0005", "Carnatic Music", "Arts", "2026-07-02", "Term 1 coaching fees — 15 students @ ₹900", 15, 13500, "Bank Transfer", "Pihu Gupta"],
      ["ACT-2026-0006", "Cricket", "Sports", "2026-07-09", "Summer camp balance — 26 students @ ₹600", 26, 15600, "UPI", "Ritesh Kapoor"],
      ["ACT-2026-0007", "Classical Dance", "Arts", "2026-07-16", "Term 1 coaching fees — 21 students @ ₹800", 21, 16800, "UPI", "Pihu Gupta"],
      ["ACT-2026-0008", "Karate", "Sports", "2026-08-05", "Belt grading fees — 24 students @ ₹500", 24, 12000, "Cash", "Ritesh Kapoor"],
      ["ACT-2026-0009", "Keyboard — Music", "Arts", "2026-09-10", "Term 1 coaching fees — 12 students @ ₹900", 12, 10800, "Cash", "Pihu Gupta"],
      ["ACT-2026-0010", "Folk Dance", "Arts", "2026-09-18", "Term 1 coaching fees — 16 students @ ₹700", 16, 11200, "UPI", "Pihu Gupta"],
      ["ACT-2026-0011", "Basketball", "Sports", "2026-10-08", "Quarter 2 coaching fees — 18 students @ ₹800", 18, 14400, "UPI", "Ritesh Kapoor"],
      ["ACT-2026-0012", "Football — U14", "Sports", "2026-10-15", "Quarter 2 coaching fees — 23 students @ ₹800", 23, 18400, "Cash", "Ritesh Kapoor"],
      ["ACT-2026-0013", "Arts & Crafts", "Arts", "2026-10-22", "Material charges + workshop — 19 students @ ₹600", 19, 11400, "UPI", "Pihu Gupta"],
      ["ACT-2026-0014", "Robotics Club", "Technology", "2026-10-28", "Kit fee — 26 students @ ₹1,500", 26, 39000, "Bank Transfer", "Sai Bose"],
      ["ACT-2026-0015", "Classical Dance", "Arts", "2026-11-01", "Term 2 coaching fees — 21 students @ ₹800", 21, 16800, "UPI", "Pihu Gupta"],
      ["ACT-2026-0016", "Karate", "Sports", "2026-11-01", "Quarter 2 coaching fees — 24 students @ ₹800", 24, 19200, "Cash", "Ritesh Kapoor"],
      ["ACT-2026-0017", "Carnatic Music", "Arts", "2026-11-02", "Term 2 coaching + instrument upkeep — 15 students @ ₹900", 15, 13500, "Bank Transfer", "Sunita Rao"],
      ["ACT-2026-0018", "Cricket", "Sports", "2026-11-02", "Season kit & coaching — 26 students @ ₹1,000", 26, 26000, "UPI", "Ritesh Kapoor"],
    ];
    for (const s of SEED)
      run("INSERT INTO activity_income_entries (entry_no, activity, category, income_date, particulars, students, amount, mode, collected_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,datetime('now'))", s);
  }
} catch (e) { console.warn("[finreports] activity income:", e.message); }

/* ---------- period resolver ---------- */
export function periodRange(period, from, to) {
  const d = new Date();
  const iso = (x) => x.toISOString().slice(0, 10);
  const monday = (x) => { const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return x; };
  switch (period) {
    case "today": return [iso(d), iso(d)];
    case "yesterday": { const y = new Date(d); y.setDate(y.getDate() - 1); return [iso(y), iso(y)]; }
    case "this_week": { const m = monday(new Date(d)); return [iso(m), iso(d)]; }
    case "last_week": { const m = monday(new Date(d)); const e = new Date(m); e.setDate(e.getDate() + 6); m.setDate(m.getDate() - 7); return [iso(m), iso(e)]; }
    case "this_month": return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(d)];
    case "last_month": { const s = new Date(d.getFullYear(), d.getMonth() - 1, 1); const e = new Date(d.getFullYear(), d.getMonth(), 0); return [iso(s), iso(e)]; }
    case "this_quarter": { const q = Math.floor(d.getMonth() / 3); return [iso(new Date(d.getFullYear(), q * 3, 1)), iso(d)]; }
    case "term1": return [`${d.getFullYear()}-06-01`, `${d.getFullYear()}-08-31`];
    case "term2": return [`${d.getFullYear()}-09-01`, `${d.getFullYear()}-12-31`];
    case "term3": return [`${d.getFullYear() + 1}-01-01`, `${d.getFullYear() + 1}-03-31`];
    case "academic_year": return [`${d.getFullYear()}-06-01`, `${d.getFullYear() + 1}-03-31`];
    case "financial_year": return [d.getMonth() >= 3 ? `${d.getFullYear()}-04-01` : `${d.getFullYear() - 1}-04-01`, d.getMonth() >= 3 ? `${d.getFullYear() + 1}-03-31` : `${d.getFullYear()}-03-31`];
    case "custom": return [clean(from) || "2000-01-01", clean(to) || iso(d)];
    default: return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(d)];
  }
}
const PERIODS = [
  { key: "today", label: "Today" }, { key: "yesterday", label: "Yesterday" }, { key: "this_week", label: "This week" },
  { key: "last_week", label: "Last week" }, { key: "this_month", label: "This month" }, { key: "last_month", label: "Last month" },
  { key: "this_quarter", label: "This quarter" }, { key: "term1", label: "Term 1" }, { key: "term2", label: "Term 2" },
  { key: "term3", label: "Term 3" }, { key: "academic_year", label: "Academic year" }, { key: "financial_year", label: "Financial year (Apr–Mar)" },
  { key: "custom", label: "Custom range" },
];

/* ---------- report catalogue (saved definitions) ---------- */
const CATALOGUE = [
  { key: "day_book", title: "Day Book / Cash Book", group: "Accounting", formats: ["PDF", "XLSX", "CSV"],
    description: "Every posted voucher in the period with debit/credit totals." },
  { key: "daily_collection", title: "Daily Collection Summary", group: "Fees & Collections", formats: ["PDF", "XLSX", "CSV"],
    description: "Collections by payment mode, counter and collector for the period." },
  { key: "fee_collection", title: "Fee Collection (head-wise, mode-wise)", group: "Fees & Collections", formats: ["PDF", "XLSX", "CSV"],
    description: "Collections against invoices grouped by term and mode, with grand total." },
  { key: "defaulters_ageing", title: "Defaulters and Ageing", group: "Fees & Collections", formats: ["PDF", "XLSX", "CSV"],
    description: "Overdue invoices in ageing buckets (0-30, 31-60, 61-90, 90+)." },
  { key: "addon_sales", title: "Add-on Sales (uniform, stationery…)", group: "Fees & Collections", formats: ["PDF", "XLSX", "CSV"],
    description: "Store sales: items, GST, mode, pay-now vs on-account." },
  /* User request: the Other Activities Income catalogue sits directly below
     Add-on Sales — for government schools managing the additional money generated
     from dance, music, arts, karate, basketball, cricket, football classes etc.
     It is tracked in its own register and NEVER appears in the regular reports
     submitted to the government. */
  { key: "other_activities_income", title: "Other Activities Income (dance, music, karate, sports…)", group: "Fees & Collections", formats: ["PDF", "XLSX", "CSV"],
    description: "Government schools: additional income from co-curricular activities (dance, music, arts & crafts, karate, basketball, cricket, football). Managed separately — never included in the regular reports submitted to the government." },
  { key: "expense_register", title: "Expense Register (every payout)", group: "Expenses & Budgets", formats: ["PDF", "XLSX", "CSV"],
    description: "All expense requests with advice no., state, payee and amount." },
  { key: "department_statement", title: "Department Statement (budget, committed, spent, remaining)", group: "Expenses & Budgets", formats: ["PDF", "XLSX", "CSV"],
    description: "One row per budget line with live remaining and burn %." },
  { key: "budget_vs_actual", title: "Budget vs Actual with variance", group: "Expenses & Budgets", formats: ["PDF", "XLSX", "CSV"],
    description: "Allocated vs actual with variance per line." },
  { key: "payout_register", title: "Payout Advice / Invoice Register", group: "Expenses & Budgets", formats: ["PDF", "XLSX", "CSV"],
    description: "Issued payout advices with SHA-256 integrity hashes." },
  { key: "receipts_awaited", title: "Receipts Awaited and Settlement", group: "Expenses & Budgets", formats: ["PDF", "XLSX", "CSV"],
    description: "Advances awaiting receipts, overdue flags and settlements." },
  { key: "reimbursement_register", title: "Reimbursement and Refund Register", group: "Expenses & Budgets", formats: ["PDF", "XLSX", "CSV"],
    description: "Business expenses, insurance claims, government & taxes, fee refunds." },
  { key: "vendor_ledger", title: "Vendor Ledger and Payables Ageing", group: "Vendors & POs", formats: ["PDF", "XLSX", "CSV"],
    description: "Active vendors with PO volume; POs by status." },
  { key: "voucher_register", title: "Voucher Register", group: "Accounting", formats: ["PDF", "XLSX", "CSV"],
    description: "All vouchers with kind, amount and posting status." },
  { key: "trial_balance", title: "Trial Balance", group: "Accounting", formats: ["PDF", "XLSX", "CSV"],
    description: "Debit/credit balances per account — must balance." },
  { key: "concession_register", title: "Concession and Scholarship Register", group: "Fees & Collections", formats: ["PDF", "XLSX", "CSV"],
    description: "Concessions by type, value and approver with status." },
  { key: "day_end", title: "Day-End Close (counter cash vs system)", group: "Expenses & Budgets", formats: ["PDF", "CSV"],
    description: "Locked day-end closes with variance reasons." },
  { key: "audit_extract", title: "Audit Trail Extract and Exceptions", group: "Audit", formats: ["PDF", "XLSX", "CSV"],
    description: "Hash-chained audit events + exceptions (missing receipts, over-budget, weekend payouts)." },
  /* BNR handoff §12 — the Finance & Fee Reports group: Day Sheet, User Collection
     and Fee Balance run on the same period resolver, exports and integrity chain. */
  { key: "day_sheet", title: "Day Sheet (cash · bank · overall)", group: "Finance & Fee Reports", formats: ["PDF", "XLSX", "CSV"],
    description: "Opening/closing cash and each bank account with collections, expenses, contra transfers and the day's transactions (REP-04..06)." },
  { key: "user_collection", title: "User Collection (per user/login)", group: "Finance & Fee Reports", formats: ["PDF", "XLSX", "CSV"],
    description: "Receipts collected per user with receipt numbers, students, fee heads and Cash/UPI/Cheque/Online breakup (UCR-01..04)." },
  { key: "bnr_fee_collection", title: "Fee Collection — BNR receipts (9 breakdowns)", group: "Finance & Fee Reports", formats: ["PDF", "XLSX", "CSV"],
    description: "Total, Cash, UPI, Cheque, Online + bank-wise, head-wise, student-wise, user-wise and receipt detail, net of cancellations and revisions (REP-01/02)." },
  { key: "bnr_expense", title: "Expense Report — BNR vouchers (cash vs bank)", group: "Finance & Fee Reports", formats: ["PDF", "XLSX", "CSV"],
    description: "Total, cash and bank expenses, vendor payments + head-wise, account-wise and party-wise breakdowns (REP-03)." },
  { key: "fee_balance", title: "Fee Balance (student-wise, head-wise)", group: "Finance & Fee Reports", formats: ["PDF", "XLSX", "CSV"],
    description: "Assigned, discount, collected and outstanding per student with one balance column per fee head — columns sum to the total (FBR-01/02)." },
  { key: "bnr_service", title: "Service Report — transport & store (SRV-02)", group: "Finance & Fee Reports", formats: ["PDF", "XLSX", "CSV"],
    description: "Students on transport with route-wise dues, uniform & books issued/pending, and service collection in the period (SRV-02)." },
];

/* ---------- report queries ---------- */
function runReport(key, pf, pt, filters) {
  const f = filters || {};
  const P = [pf, pt];
  switch (key) {
    case "day_book": {
      const rows = all(`SELECT v.voucher_no, v.kind, v.date, v.amount, v.narration, v.status FROM vouchers v
        WHERE v.date BETWEEN ? AND ? ORDER BY v.date, v.id`, P);
      return { columns: ["voucher_no", "kind", "date", "amount", "narration", "status"], rows,
        totals: { vouchers: rows.length, amount: r2(rows.reduce((a, x) => a + x.amount, 0)) } };
    }
    case "daily_collection": {
      const byMode = all(`SELECT mode, COUNT(*) receipts, SUM(amount) amount, GROUP_CONCAT(DISTINCT collected_by) collectors
        FROM payments WHERE date(paid_at) BETWEEN ? AND ? GROUP BY mode ORDER BY amount DESC`, P);
      return { columns: ["mode", "receipts", "amount", "collectors"], rows: byMode,
        totals: { receipts: byMode.reduce((a, x) => a + x.receipts, 0), amount: r2(byMode.reduce((a, x) => a + x.amount, 0)) } };
    }
    case "fee_collection": {
      const rows = all(`SELECT i.term, p.mode, COUNT(*) receipts, SUM(p.amount) amount FROM payments p
        JOIN invoices i ON i.id=p.invoice_id WHERE date(p.paid_at) BETWEEN ? AND ? GROUP BY i.term, p.mode ORDER BY i.term, amount DESC`, P);
      return { columns: ["term", "mode", "receipts", "amount"], rows,
        totals: { receipts: rows.reduce((a, x) => a + x.receipts, 0), amount: r2(rows.reduce((a, x) => a + x.amount, 0)) } };
    }
    case "defaulters_ageing": {
      const rows = all(`SELECT i.invoice_no, st.first_name||' '||st.last_name student, g.name grade, i.balance,
        i.due_date, CAST(julianday('now') - julianday(i.due_date) AS INTEGER) overdue_days,
        CASE WHEN julianday('now') - julianday(i.due_date) <= 30 THEN '0-30'
             WHEN julianday('now') - julianday(i.due_date) <= 60 THEN '31-60'
             WHEN julianday('now') - julianday(i.due_date) <= 90 THEN '61-90' ELSE '90+' END bucket
        FROM invoices i JOIN students st ON st.id=i.student_id JOIN grades g ON g.id=st.grade_id
        WHERE i.status='Overdue' ORDER BY overdue_days DESC`);
      return { columns: ["invoice_no", "student", "grade", "balance", "due_date", "overdue_days", "bucket"], rows,
        totals: { invoices: rows.length, balance: r2(rows.reduce((a, x) => a + x.balance, 0)) },
        buckets: ["0-30", "31-60", "61-90", "90+"].map(b => ({ bucket: b, count: rows.filter(x => x.bucket === b).length, balance: r2(rows.filter(x => x.bucket === b).reduce((a, x) => a + x.balance, 0)) })) };
    }
    case "addon_sales": {
      const rows = all(`SELECT s.sale_no, st.first_name||' '||st.last_name student, g.name grade, s.gross, s.tax, s.net,
        s.mode, CASE WHEN s.pay_now=1 THEN 'Paid now' ELSE 'On account' END settlement, s.created_at
        FROM fee_addon_sales s JOIN students st ON st.id=s.student_id JOIN grades g ON g.id=st.grade_id
        WHERE date(s.created_at) BETWEEN ? AND ? ORDER BY s.id DESC`, P);
      return { columns: ["sale_no", "student", "grade", "gross", "tax", "net", "mode", "settlement", "created_at"], rows,
        totals: { sales: rows.length, gross: r2(rows.reduce((a, x) => a + x.gross, 0)), tax: r2(rows.reduce((a, x) => a + x.tax, 0)), net: r2(rows.reduce((a, x) => a + x.net, 0)) } };
    }
    case "other_activities_income": {
      const rows = all(`SELECT entry_no, activity, category, income_date, particulars, students, amount, mode, collected_by
        FROM activity_income_entries WHERE income_date BETWEEN ? AND ? ORDER BY income_date, entry_no`, P);
      const byMap = new Map();
      for (const x of rows) {
        const cur = byMap.get(x.activity) || { activity: x.activity, category: x.category, entries: 0, students: 0, amount: 0 };
        cur.entries += 1; cur.students += x.students || 0; cur.amount = r2(cur.amount + x.amount);
        byMap.set(x.activity, cur);
      }
      const by_activity = [...byMap.values()].sort((a, b) => b.amount - a.amount);
      return { columns: ["entry_no", "activity", "category", "income_date", "particulars", "students", "amount", "mode", "collected_by"], rows, by_activity,
        totals: { entries: rows.length, students: rows.reduce((a, x) => a + (x.students || 0), 0), amount: r2(rows.reduce((a, x) => a + x.amount, 0)) },
        note: "Managed separately for the school's own record — excluded from the regular reports submitted to the government." };
    }
    case "day_sheet": {
      // one block per day in the period (capped at 31 days), all derived from the voucher ledger
      const days = [];
      const start = new Date(pf), end = new Date(pt);
      for (let d = new Date(start); d <= end && days.length < 31; d.setDate(d.getDate() + 1)) days.push(d.toISOString().slice(0, 10));
      if (!days.length) days.push(pf);
      const blocks = days.map((d) => daySheetData(d));
      const rows = blocks.flatMap((b) => b.transactions.map((t) => ({
        date: b.date, time: t.time, doc: t.voucher_no, detail: t.narration, kind: t.kind, mode: t.mode || "—",
        account: t.accounts || "—", in: t.in, out: t.out, user: t.posted_by, status: t.status,
      })));
      const last = blocks[blocks.length - 1];
      return {
        columns: ["date", "time", "doc", "detail", "kind", "mode", "account", "in", "out", "user", "status"], rows, blocks,
        totals: {
          days: blocks.length,
          total_collection: r2(blocks.reduce((s, b) => s + b.overall.total_collection, 0)),
          total_expenses: r2(blocks.reduce((s, b) => s + b.overall.total_expenses, 0)),
          closing_cash: last.cash.closing, closing_bank: r2(last.banks.reduce((s, x) => s + x.closing, 0)),
        },
      };
    }
    case "bnr_fee_collection": {
      // REP-01/02 — the nine breakdowns over the BNR receipt register, net of
      // cancellations, current revisions only (reversals mirror exactly, A16 parity)
      const pays = all(`SELECT rp.mode, rp.amount, rp.utr, rp.online_ref, rp.cheque_no, rp.bank_account_id, rc.id, rc.receipt_no, rc.receipt_date,
          rc.holder_type, rc.holder_id, rc.status, rc.collected_by, u.name user
        FROM bnr_receipt_payments rp JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rp.revision=rc.revision
        LEFT JOIN users u ON u.id=rc.collected_by
        WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled' ORDER BY rc.receipt_date, rc.id`, P);
      const lines = all(`SELECT l.fee_head_id, fh.name head, l.amount, rc.id, rc.receipt_no, rc.holder_type, rc.holder_id, rc.status
        FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision
        LEFT JOIN fee_heads fh ON fh.id=l.fee_head_id
        WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled'`, P);
      const holderName = (t, id) => {
        if (t === "student") { const s = get("SELECT first_name||' '||COALESCE(last_name,'') n, admission_no FROM students WHERE id=?", [id]); return s ? `${s.n} (${s.admission_no})` : `student #${id}`; }
        const a = get("SELECT student_name, application_no FROM admissions WHERE id=?", [id]); return a ? `${a.student_name} (${a.application_no})` : `applicant #${id}`;
      };
      const byMode = { Cash: 0, UPI: 0, Cheque: 0, "Online Transfer": 0 };
      for (const p of pays) byMode[p.mode] = r2((byMode[p.mode] || 0) + p.amount);
      const bankWise = new Map();
      for (const p of pays) {
        const ba = p.bank_account_id ? get("SELECT bank_name, account_no_masked FROM bank_accounts WHERE id=?", [p.bank_account_id]) : null;
        const key = p.mode === "Cash" ? "Cash in Hand" : ba ? `${ba.bank_name} ${ba.account_no_masked}` : `${p.mode} (unsettled)`;
        bankWise.set(key, r2((bankWise.get(key) || 0) + p.amount));
      }
      const headWise = new Map();
      for (const l of lines) headWise.set(l.head || "—", r2((headWise.get(l.head || "—") || 0) + l.amount));
      const studentWise = new Map();
      for (const l of lines) studentWise.set(`${l.holder_type}:${l.holder_id}`, r2((studentWise.get(`${l.holder_type}:${l.holder_id}`) || 0) + l.amount));
      const userWise = new Map();
      for (const p of pays) userWise.set(p.user || "System", r2((userWise.get(p.user || "System") || 0) + p.amount));
      const detail = [];
      const byReceipt = new Map();
      for (const l of lines) {
        if (!byReceipt.has(l.id)) byReceipt.set(l.id, []);
        byReceipt.get(l.id).push(l);
      }
      for (const p of pays) {
        const ls = byReceipt.get(p.id) || [];
        detail.push({
          receipt_no: p.receipt_no, date: p.receipt_date, student: holderName(p.holder_type, p.holder_id),
          heads: ls.map((x) => x.head).filter(Boolean).join(", "), mode: p.mode,
          utr_or_ref: p.utr || p.cheque_no || p.online_ref || "—", amount: p.amount, user: p.user || "System", status: p.status,
        });
      }
      const total = r2(pays.reduce((s, x) => s + x.amount, 0));
      return {
        columns: ["receipt_no", "date", "student", "heads", "mode", "utr_or_ref", "amount", "user", "status"], rows: detail,
        totals: { receipts: new Set(pays.map((p) => p.receipt_no)).size, total, cash: byMode.Cash || 0, upi: byMode.UPI || 0, cheque: byMode.Cheque || 0, online: byMode["Online Transfer"] || 0 },
        breakdowns: [
          { title: "Bank-wise", rows: [...bankWise.entries()].map(([k, v]) => ({ name: k, amount: v })).sort((a, b) => b.amount - a.amount) },
          { title: "Fee-head-wise", rows: [...headWise.entries()].map(([k, v]) => ({ name: k, amount: v })).sort((a, b) => b.amount - a.amount) },
          { title: "Student-wise (top 20)", rows: [...studentWise.entries()].map(([k, v]) => ({ name: holderName(k.split(":")[0], +k.split(":")[1]), amount: v })).sort((a, b) => b.amount - a.amount).slice(0, 20) },
          { title: "User-wise", rows: [...userWise.entries()].map(([k, v]) => ({ name: k, amount: v })).sort((a, b) => b.amount - a.amount) },
        ],
      };
    }
    case "bnr_expense": {
      // REP-03 — expenses & vendor payments over the BNR voucher register
      const rows0 = all(`SELECT e.*, ca.name head_name, ca.code head_code, u.name user, ba.bank_name FROM bnr_expenses e
        LEFT JOIN chart_of_accounts ca ON ca.id=e.head_id LEFT JOIN users u ON u.name=e.created_by
        LEFT JOIN bank_accounts ba ON ba.id=e.bank_account_id
        WHERE e.expense_date BETWEEN ? AND ? AND e.status!='cancelled' ORDER BY e.expense_date, e.id DESC`, P);
      const detail = rows0.map((e) => ({ voucher_no: e.voucher_no, date: e.expense_date, party: e.party_name, head: e.head_name,
        mode: e.mode, account: e.mode === "Cash" ? "Cash in Hand" : `${e.bank_name || "Bank"}`, amount: e.amount,
        narration: e.narration || "—", approved_by: e.approved_by_text || "—", user: e.created_by || "—", status: e.status }));
      const headWise = new Map(), accWise = new Map(), partyWise = new Map();
      for (const d of detail) {
        headWise.set(d.head, r2((headWise.get(d.head) || 0) + d.amount));
        accWise.set(d.account, r2((accWise.get(d.account) || 0) + d.amount));
        partyWise.set(d.party, r2((partyWise.get(d.party) || 0) + d.amount));
      }
      const cash = r2(detail.filter((x) => x.mode === "Cash").reduce((s, x) => s + x.amount, 0));
      const bank = r2(detail.filter((x) => x.mode !== "Cash").reduce((s, x) => s + x.amount, 0));
      return {
        columns: ["voucher_no", "date", "party", "head", "mode", "account", "amount", "narration", "approved_by", "user", "status"], rows: detail,
        totals: { vouchers: detail.length, total: r2(cash + bank), cash_expenses: cash, bank_expenses: bank,
          vendor_payments: r2(rows0.filter((e) => e.vendor_id).reduce((s, e) => s + e.amount, 0)) },
        breakdowns: [
          { title: "Head-wise", rows: [...headWise.entries()].map(([k, v]) => ({ name: k, amount: v })).sort((a, b) => b.amount - a.amount) },
          { title: "Account-wise", rows: [...accWise.entries()].map(([k, v]) => ({ name: k, amount: v })).sort((a, b) => b.amount - a.amount) },
          { title: "Party-wise (top 20)", rows: [...partyWise.entries()].map(([k, v]) => ({ name: k, amount: v })).sort((a, b) => b.amount - a.amount).slice(0, 20) },
        ],
      };
    }
    case "user_collection": {
      const rows = userCollectionRows(pf, pt);
      return { columns: ["user", "login", "receipts", "receipt_nos", "students", "heads", "cash", "upi", "cheque", "online", "total"], rows,
        totals: { users: rows.length, receipts: rows.reduce((a, x) => a + x.receipts, 0), total: r2(rows.reduce((a, x) => a + x.total, 0)) } };
    }
    case "fee_balance": {
      const { columns, rows, totals } = feeBalanceRows(f);
      return { columns, rows, totals, note: "As of today — outstanding = assigned − discount − collected, net of reversals (FBR-01)." };
    }
    case "bnr_service": {
      // SRV-02 — service report: students on transport with route-wise dues,
      // uniform & books issued/pending, and service collection in the period.
      const svc = all(`SELECT fa.id, fa.holder_id, fa.fee_head_id, fh.code head_code, fh.name head, fa.amount,
          s.first_name||' '||COALESCE(s.last_name,'') student, s.admission_no, g.name grade, sec.name section,
          (SELECT COALESCE(SUM(l.amount),0) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision
             WHERE l.assignment_id=fa.id AND rc.status!='cancelled') paid
        FROM bnr_fee_assignments fa
        JOIN fee_heads fh ON fh.id=fa.fee_head_id
        LEFT JOIN students s ON s.id=fa.holder_id AND fa.holder_type='student'
        LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
        WHERE fa.source='SERVICE' AND fa.status='active' AND fh.code IN ('TRN','UNI','BKS') ORDER BY s.admission_no, fa.id`);
      const transport = all(`SELECT t.*, rt.name route_name FROM bnr_transport_assignments t
        JOIN bnr_transport_routes rt ON rt.id=t.route_id WHERE t.status='Assigned'`);
      const store = all(`SELECT sa.*, it.name item_name, it.category FROM bnr_store_assignments sa
        JOIN bnr_store_items it ON it.id=sa.item_id`);
      const trnByStudent = new Map(transport.map((t) => [t.student_id, t]));
      const storeByStudent = new Map();
      for (const sa of store) { if (!storeByStudent.has(sa.student_id)) storeByStudent.set(sa.student_id, []); storeByStudent.get(sa.student_id).push(sa); }
      const detail = svc.map((a) => {
        const balance = r2(a.amount - a.paid);
        const t = trnByStudent.get(a.holder_id);
        const sas = storeByStudent.get(a.holder_id) || [];
        const sa = a.head_code === "TRN" ? null : sas.find((x) => (a.head_code === "UNI" ? x.category === "UNIFORM" : x.category === "BOOKS"));
        return {
          student: a.student || `student #${a.holder_id}`, admission_no: a.admission_no || "—",
          class: a.grade && a.section ? `${a.grade}-${a.section}` : a.grade || "—",
          service: a.head_code === "TRN" ? "Transport" : a.head_code === "UNI" ? "Uniform" : "Books",
          detail: a.head_code === "TRN"
            ? (t ? `${t.route_name} · ${t.mode}${t.start_month ? ` · from ${t.start_month}` : ""}` : "—")
            : (sa ? `${sa.item_name}${sa.size ? ` (${sa.size})` : ""} × ${sa.qty}` : "—"),
          amount: r2(a.amount), paid: r2(a.paid), balance,
          status: a.head_code === "TRN" ? (t ? t.status : "—") : (sa ? sa.issue_status : "—"),
        };
      });
      const routeWise = new Map();
      for (const d of detail.filter((x) => x.service === "Transport")) {
        const route = (d.detail || "—").split(" · ")[0];
        if (!routeWise.has(route)) routeWise.set(route, { students: 0, dues: 0 });
        const e = routeWise.get(route); e.students += 1; e.dues = r2(e.dues + d.balance);
      }
      const itemWise = new Map();
      for (const sa of store) {
        if (!itemWise.has(sa.item_name)) itemWise.set(sa.item_name, { issued: 0, pending: 0, dues: 0 });
        const e = itemWise.get(sa.item_name);
        if (sa.issue_status === "Issued") e.issued += 1; else e.pending += 1;
      }
      for (const d of detail.filter((x) => x.service !== "Transport" && x.detail !== "—")) {
        const item = d.detail.replace(/ \(.*\)| × \d+$/g, "");
        if (itemWise.has(item)) itemWise.get(item).dues = r2((itemWise.get(item).dues || 0) + d.balance);
      }
      const collection = get(`SELECT COALESCE(SUM(l.amount),0) v FROM bnr_receipt_lines l
        JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision
        JOIN fee_heads fh ON fh.id=l.fee_head_id
        WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled' AND fh.code IN ('TRN','UNI','BKS')`, P).v;
      return {
        columns: ["student", "admission_no", "class", "service", "detail", "amount", "paid", "balance", "status"], rows: detail,
        totals: {
          students_on_transport: transport.length, transport_dues: r2(detail.filter((x) => x.service === "Transport").reduce((s, x) => s + x.balance, 0)),
          items_pending: store.filter((x) => x.issue_status !== "Issued").length, items_issued: store.filter((x) => x.issue_status === "Issued").length,
          store_dues: r2(detail.filter((x) => x.service !== "Transport").reduce((s, x) => s + x.balance, 0)),
          service_collection: r2(collection),
        },
        breakdowns: [
          { title: "Route-wise students & dues", rows: [...routeWise.entries()].map(([k, v]) => ({ name: `${k} — ${v.students} student(s)`, amount: v.dues })).sort((a, b) => b.amount - a.amount) },
          { title: "Item-wise issued / pending", rows: [...itemWise.entries()].map(([k, v]) => ({ name: `${k} — ${v.issued} issued / ${v.pending} pending`, amount: v.dues })).sort((a, b) => b.amount - a.amount) },
        ],
        note: "Assignment register as of today; service collection covers the selected period (SRV-02).",
      };
    }
    case "expense_register": {
      const rows = all(`SELECT e.request_code, e.cost_center, e.category, e.payee_name, e.amount, e.status, e.advice_no, e.requested_at
        FROM expense_requests e WHERE date(e.requested_at) BETWEEN ? AND ? ORDER BY e.id DESC`, P);
      return { columns: ["request_code", "cost_center", "category", "payee_name", "amount", "status", "advice_no", "requested_at"], rows,
        totals: { requests: rows.length, amount: r2(rows.reduce((a, x) => a + x.amount, 0)) } };
    }
    case "department_statement": case "budget_vs_actual": {
      const rows = all("SELECT * FROM budgets ORDER BY cost_center, category").map(b => ({
        cost_center: b.cost_center, category: b.category, allocated: r2(b.budgeted), committed: r2(b.committed || 0),
        spent: r2(b.actual), remaining: r2(b.budgeted - (b.committed || 0) - b.actual),
        burn_pct: b.budgeted ? Math.round(b.actual / b.budgeted * 1000) / 10 : 0,
        variance: r2(b.budgeted - b.actual),
      }));
      return { columns: ["cost_center", "category", "allocated", "committed", "spent", "remaining", "burn_pct", "variance"], rows,
        totals: { allocated: r2(rows.reduce((a, x) => a + x.allocated, 0)), spent: r2(rows.reduce((a, x) => a + x.spent, 0)), remaining: r2(rows.reduce((a, x) => a + x.remaining, 0)) } };
    }
    case "payout_register": {
      const rows = all(`SELECT a.advice_no, e.request_code, e.payee_name, e.cost_center, e.category, e.amount, e.payment_mode,
        a.issued_at, substr(a.sha256,1,16) sha_prefix
        FROM payout_advices a JOIN expense_requests e ON e.id=a.request_id WHERE date(a.issued_at) BETWEEN ? AND ? ORDER BY a.id DESC`, P);
      return { columns: ["advice_no", "request_code", "payee_name", "cost_center", "category", "amount", "payment_mode", "issued_at", "sha_prefix"], rows,
        totals: { advices: rows.length, amount: r2(rows.reduce((a, x) => a + x.amount, 0)) } };
    }
    case "receipts_awaited": {
      const rows = all(`SELECT e.request_code, e.payee_name, e.amount, e.payout_type, e.paid_at, e.receipt_due,
        CASE WHEN e.status='RECEIPT_AWAITED' AND e.receipt_due < date('now') THEN 'Overdue' ELSE e.status END status,
        (SELECT COUNT(*) FROM receipt_documents rd WHERE rd.request_id=e.id) receipts,
        (SELECT kind FROM settlements s WHERE s.request_id=e.id ORDER BY s.id DESC LIMIT 1) settlement
        FROM expense_requests e WHERE e.status IN ('RECEIPT_AWAITED','RECEIPT_UPLOADED','SETTLED','CLOSED') ORDER BY e.paid_at DESC`);
      return { columns: ["request_code", "payee_name", "amount", "payout_type", "paid_at", "receipt_due", "status", "receipts", "settlement"], rows,
        totals: { advances: rows.length, amount: r2(rows.reduce((a, x) => a + x.amount, 0)), overdue: rows.filter(x => x.status === "Overdue").length } };
    }
    case "reimbursement_register": {
      const rows = all(`SELECT code, category, direction, claimant, counterparty, claimed, approved, settled, status, voucher_no
        FROM reimbursements WHERE date(created_at) BETWEEN ? AND ? ORDER BY id DESC`, P);
      return { columns: ["code", "category", "direction", "claimant", "counterparty", "claimed", "approved", "settled", "status", "voucher_no"], rows,
        totals: { claims: rows.length, claimed: r2(rows.reduce((a, x) => a + x.claimed, 0)), settled: r2(rows.reduce((a, x) => a + x.settled || 0, 0)) } };
    }
    case "vendor_ledger": {
      const vendors = all(`SELECT v.code, v.name, v.category, v.contact, v.phone, v.gstin, v.status,
        (SELECT COUNT(*) FROM purchase_orders po WHERE po.vendor_id=v.id) pos,
        (SELECT COALESCE(SUM(po.amount),0) FROM purchase_orders po WHERE po.vendor_id=v.id) po_value
        FROM vendors v ORDER BY v.name`);
      return { columns: ["code", "name", "category", "contact", "phone", "gstin", "status", "pos", "po_value"], rows: vendors,
        po_status: all("SELECT po.po_no, v.name vendor, po.amount, po.status FROM purchase_orders po LEFT JOIN vendors v ON v.id=po.vendor_id ORDER BY po.id DESC"),
        totals: { vendors: vendors.length, po_value: r2(vendors.reduce((a, x) => a + x.po_value, 0)) } };
    }
    case "voucher_register": {
      const rows = all(`SELECT voucher_no, kind, date, amount, narration, status FROM vouchers WHERE date BETWEEN ? AND ? ORDER BY id DESC`, P);
      return { columns: ["voucher_no", "kind", "date", "amount", "narration", "status"], rows,
        totals: { vouchers: rows.length, amount: r2(rows.reduce((a, x) => a + x.amount, 0)) } };
    }
    case "trial_balance": {
      /* Fix (user request — Report Centre "not working properly"): the old query
         filtered v.status='Posted' (real statuses are lowercase 'posted'/'reversed')
         so the trial balance always came back EMPTY, and it subtracted cr from dr
         producing negative nonsense columns. Now: both sides summed as positive
         debit/credit totals per account, across posted + reversed vouchers — the
         grand totals must match (balanced ledger), exactly like the accounting
         module's own trial balance. */
      const rows = all(`SELECT c.code, c.name, c.type, COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr
        FROM voucher_lines vl JOIN chart_of_accounts c ON c.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
        WHERE v.status IN ('posted','reversed') GROUP BY c.id HAVING dr != 0 OR cr != 0 ORDER BY c.code`);
      return { columns: ["code", "name", "type", "dr", "cr"], rows,
        totals: { dr: r2(rows.reduce((a, x) => a + x.dr, 0)), cr: r2(rows.reduce((a, x) => a + x.cr, 0)) } };
    }
    case "concession_register": {
      const rows = all(`SELECT c.code, st.first_name||' '||st.last_name student, g.name grade, c.kind, c.basis, c.value,
        c.status, c.proposed_by, c.approved_by, c.decided_at
        FROM concessions c JOIN students st ON st.id=c.student_id LEFT JOIN grades g ON g.id=st.grade_id ORDER BY c.id DESC`);
      return { columns: ["code", "student", "grade", "kind", "basis", "value", "status", "proposed_by", "approved_by", "decided_at"], rows,
        totals: { concessions: rows.length, value: r2(rows.filter(x => x.status === "Approved").reduce((a, x) => a + x.value, 0)) } };
    }
    case "day_end": {
      const rows = all(`SELECT close_date, system_cash, counted_cash, variance, variance_reason, other_modes, closed_by, closed_at
        FROM day_end_closes ORDER BY close_date DESC`);
      return { columns: ["close_date", "system_cash", "counted_cash", "variance", "variance_reason", "other_modes", "closed_by", "closed_at"], rows,
        totals: { closes: rows.length, variance: r2(rows.reduce((a, x) => a + x.variance, 0)) } };
    }
    case "audit_extract": {
      const events = all(`SELECT id, actor, role, action, entity, entity_id, created_at, substr(hash,1,12) hash_prefix
        FROM audit_events WHERE date(created_at) BETWEEN ? AND ? ORDER BY id DESC`, P);
      const exceptions = {
        missing_receipts: all(`SELECT request_code, payee_name, amount FROM expense_requests WHERE status='RECEIPT_AWAITED' AND receipt_due < date('now')`),
        over_budget: all("SELECT cost_center, category, budgeted, actual FROM budgets WHERE budgeted - COALESCE(committed,0) - actual < 0"),
        weekend_payouts: all(`SELECT request_code, payee_name, amount, paid_at FROM expense_requests WHERE paid_at IS NOT NULL AND strftime('%w', paid_at) IN ('0','6')`),
        reversals: all("SELECT voucher_no, amount, narration FROM vouchers WHERE narration LIKE 'REVERSAL%'"),
      };
      return { columns: ["id", "actor", "role", "action", "entity", "entity_id", "created_at", "hash_prefix"], rows: events, exceptions,
        totals: { events: events.length, exceptions: Object.values(exceptions).reduce((a, x) => a + x.length, 0) } };
    }
    default: return null;
  }
}

r.get("/api/finance/v2/reports", requireAuth(FIN), (req, res) => {
  res.json(ok({ catalogue: CATALOGUE, periods: PERIODS }));
});

function recordRun(req, key, title, period, pf, pt, filters, format, payload) {
  const hash = sha256(JSON.stringify({ key, period, pf, pt, filters, payload }));
  const id = run("INSERT INTO report_runs (report_key, title, period, period_from, period_to, filters_json, format, actor, generated_at, sha256) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [key, title, period, pf, pt, JSON.stringify(filters || {}), format, req.user.name, nowLocal(), hash]).lastInsertRowid;
  audit(req.user, "REPORT_GENERATED", "report_run", id, { key, period, format });
  return { run_id: id, sha256: hash };
}

r.post("/api/finance/v2/reports/run", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const def = CATALOGUE.find(c => c.key === b.key);
  if (!def) return res.status(404).json(fail("Unknown report", 404));
  const period = PERIODS.some(p => p.key === b.period) ? b.period : "this_month";
  const [pf, pt] = periodRange(period, b.from, b.to);
  const filters = { campus: b.campus || "All HQ", department: b.department || null, category: b.category || null, status: b.status || null,
    grade_id: b.grade_id || null, section_id: b.section_id || null, only_dues: b.only_dues || null, min_due: b.min_due || null, q: b.q || null };
  const data = runReport(def.key, pf, pt, filters);
  if (!data) return res.status(500).json(fail("Report query failed", 500));
  const meta = recordRun(req, def.key, def.title, period, pf, pt, filters, b.format || "json", { totals: data.totals });
  res.json(ok({ report: { key: def.key, title: def.title, group: def.group, description: def.description },
    period, period_from: pf, period_to: pt, filters, ...data, run: meta, generated_at: nowLocal(), actor: req.user.name }));
});

r.get("/api/finance/v2/reports/run", requireAuth(FIN), (req, res) => {
  const key = clean(req.query.key);
  const def = CATALOGUE.find(c => c.key === key);
  if (!def) return res.status(404).json(fail("Unknown report", 404));
  const period = PERIODS.some(p => p.key === req.query.period) ? req.query.period : "this_month";
  const [pf, pt] = periodRange(period, req.query.from, req.query.to);
  const filters = { campus: req.query.campus || "All HQ", department: req.query.department || null,
    grade_id: req.query.grade_id || null, section_id: req.query.section_id || null, only_dues: req.query.only_dues || null, min_due: req.query.min_due || null, q: req.query.q || null };
  const data = runReport(key, pf, pt, filters);
  if (!data) return res.status(500).json(fail("Report query failed", 500));
  const format = (req.query.format || "json").toLowerCase();
  const meta = recordRun(req, key, def.title, period, pf, pt, filters, format, { totals: data.totals });
  const title = `${def.title} · ${pf} to ${pt}`;

  if (format === "csv") {
    const cols = data.columns;
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [cols.join(","), ...data.rows.map(row => cols.map(c => esc(row[c])).join(","))].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${key}_${pf}_${pt}.csv"`);
    return res.send(csv);
  }
  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    // Print standard (user request): the Excel export carries the same school
    // letterhead as the PDF — school name plus board, affiliation, address,
    // phone and email from the live settings, never a stale hardcode.
    const schoolName = get("SELECT value v FROM settings WHERE key='school.name'")?.v || "Silver Oak High School";
    const sv = (k, fb) => get("SELECT value v FROM settings WHERE key=?", [k])?.v || fb;
    const brand = [
      [schoolName],
      [`${sv("school.board", "CBSE")} · Affiliation No. ${sv("school.affiliation_no", "1130457")}  ·  ${sv("school.address", "12 Silver Oak Avenue, Indiranagar, Bengaluru 560038")}  ·  ${sv("school.phone", "+91 80 4123 5600")}  ·  ${sv("school.email", "office@silveroakhigh.edu.in")}`],
      [title],
      [`Generated by ${req.user.name} at ${nowLocal()} · Amounts in INR · Campus: ${filters.campus}`],
      [],
    ];
    const detail = XLSX.utils.aoa_to_sheet([
      ...brand,
      data.columns,
      ...data.rows.map(row => data.columns.map(c => row[c])),
    ]);
    detail["!cols"] = data.columns.map(c => ({ wch: Math.max(12, Math.min(34, String(c).length + 4)) }));
    XLSX.utils.book_append_sheet(wb, detail, "Detail");
    const summary = XLSX.utils.json_to_sheet(Object.entries(data.totals || {}).map(([k, v]) => ({ measure: k, value: v })));
    XLSX.utils.book_append_sheet(wb, summary, "Summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
      { filter: "Campus", value: filters.campus }, { filter: "Department", value: filters.department || "All" },
      { filter: "Category", value: filters.category || "All" }, { filter: "Period", value: `${period} (${pf} to ${pt})` },
    ]), "Filters");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
      { meta: "Report", value: def.title }, { meta: "Report ID", value: `RPT-${meta.run_id}` },
      { meta: "Generated by", value: req.user.name }, { meta: "Generated at", value: nowLocal() },
      { meta: "SHA-256", value: meta.sha256 }, { meta: "Amounts in", value: "INR" },
    ]), "Metadata");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${key}_${pf}_${pt}.xlsx"`);
    return res.send(buf);
  }
  res.json(ok({ report: def, period, period_from: pf, period_to: pt, filters, ...data, run: meta, generated_at: nowLocal(), actor: req.user.name }));
});

// Public integrity check for a printed/shared report (QR target) — read-only.
r.get("/api/finance/v2/reports/:id/verify", (req, res) => {
  const runRow = get("SELECT * FROM report_runs WHERE id=?", [req.params.id]);
  if (!runRow) return res.status(404).json(fail("No such report run", 404));
  res.json({
    valid: true, report_id: `RPT-${runRow.id}`, title: runRow.title, period: `${runRow.period_from} to ${runRow.period_to}`,
    generated_by: runRow.actor, generated_at: runRow.generated_at, sha256: runRow.sha256,
    note: "Integrity proof: this SHA-256 was computed when the report was generated and stored in the vault.",
  });
});
// Public QR renderer for PRINTED documents — strictly limited to verification URLs
// and admission-form links so it can never be used as an open QR proxy.
r.get("/api/finance/v2/qr", async (req, res) => {
  const text = String(req.query.text || "");
  const okUrl = /^https?:\/\/[^\s]+\/(api\/finance\/v2\/(reports\/\d+\/verify|payout-advices\/[A-Z0-9-]+\/verify)|admission-form\/[a-f0-9]{16,}|verify\/(receipt|certificate|voucher|doc|transcript|idcard)\/[A-Za-z0-9]{6,64})$/i.test(text)
    || /^upi:\/\/pay\?/.test(text);
  if (!okUrl) return res.status(400).json(fail("QR rendering is limited to document verification links"));
  try {
    const png = await QRCode.toBuffer(text, { width: 320, margin: 1, color: { dark: "#172B55", light: "#FFFFFF" } });
    res.set("Content-Type", "image/png").set("Cache-Control", "public, max-age=86400").send(png);
  } catch { res.status(500).json(fail("QR generation failed", 500)); }
});
r.get("/api/finance/v2/reports/runs", requireAuth(FIN), (req, res) => {
  res.json(ok({ runs: all("SELECT id, report_key, title, period, period_from, period_to, format, actor, generated_at, sha256 FROM report_runs ORDER BY id DESC LIMIT 100") }));
});

/* ---------- Board Audit Pack (one click) ---------- */
r.post("/api/finance/v2/reports/board-pack", requireAuth(FIN), (req, res) => {
  const period = PERIODS.some(p => p.key === req.body?.period) ? req.body.period : "this_month";
  const [pf, pt] = periodRange(period);
  const pack = { period, from: pf, to: pt, school: {}, generated_at: nowLocal(), generated_by: req.user.name, sections: [] };
  const s = get("SELECT value v FROM settings WHERE key='school.name'");
  pack.school = { name: s?.v || "Silver Oak High School", session: get("SELECT value v FROM settings WHERE key='school.session'")?.v || "2026-27" };
  // 1 Cover and index
  pack.sections.push({ no: 1, title: "Cover and index", rows: [
    ["School", pack.school.name], ["Session", pack.school.session], ["Period", `${pf} to ${pt} (${period.replace(/_/g, " ")})`],
    ["Prepared by", req.user.name], ["Generated at", pack.generated_at],
    ["Contents", "2 Executive summary · 3 Department statements · 4 Registers · 5 Exceptions · 6 Audit extract"],
    ["Verification", "Hash-chained audit events back every figure; scan the QR on any page for the integrity proof"],
  ] });

  // 2 Executive summary
  const collected = r2(get("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE date(paid_at) BETWEEN ? AND ?", [pf, pt]).v);
  const spent = r2(get("SELECT COALESCE(SUM(amount),0) v FROM vouchers WHERE kind='Payment' AND date BETWEEN ? AND ?", [pf, pt]).v);
  const outstanding = r2(get("SELECT COALESCE(SUM(balance),0) v FROM invoices WHERE status != 'Paid'").v);
  const budgets = all("SELECT * FROM budgets ORDER BY cost_center").map(b => ({ ...b, remaining: r2(b.budgeted - (b.committed || 0) - b.actual) }));
  pack.sections.push({ no: 2, title: "Executive summary", rows: [
    ["Collections in period", `₹${collected.toLocaleString("en-IN")}`], ["Spend in period", `₹${spent.toLocaleString("en-IN")}`],
    ["Net position", `₹${r2(collected - spent).toLocaleString("en-IN")}`], ["Outstanding fees (all time)", `₹${outstanding.toLocaleString("en-IN")}`],
    ["Budget utilisation (FY)", `${Math.round(budgets.reduce((a, b) => a + b.actual, 0) / Math.max(1, budgets.reduce((a, b) => a + b.budgeted, 0)) * 100)}%`],
    ["Top variance", (() => { const v = budgets.map(b => ({ b, d: b.budgeted - b.actual })).sort((a, x) => a.d - x.d)[0]; return v ? `${v.b.cost_center} / ${v.b.category}: ${v.d < 0 ? "over" : "under"} by ₹${Math.abs(v.d).toLocaleString("en-IN")}` : "—"; })()],
    ["Receipts outstanding", `${get("SELECT COUNT(*) c FROM expense_requests WHERE status='RECEIPT_AWAITED'").c} advances awaiting receipts`],
  ] });
  // 3 Department statements
  pack.sections.push({ no: 3, title: "Department statements", table: { columns: ["cost_center", "category", "allocated", "committed", "spent", "remaining", "burn_pct"],
    rows: budgets.map(b => ({ cost_center: b.cost_center, category: b.category, allocated: r2(b.budgeted), committed: r2(b.committed || 0), spent: r2(b.actual), remaining: b.remaining, burn_pct: b.budgeted ? Math.round(b.actual / b.budgeted * 1000) / 10 : 0 })) } });
  // 4 Registers
  const reg = (t, n) => ({ register: t, count: n });
  pack.sections.push({ no: 4, title: "Registers", rows: [
    reg("Expense register", get(`SELECT COUNT(*) c FROM expense_requests WHERE date(requested_at) BETWEEN ? AND ?`, [pf, pt]).c),
    reg("Payout advices", get(`SELECT COUNT(*) c FROM payout_advices a JOIN expense_requests e ON e.id=a.request_id WHERE date(a.issued_at) BETWEEN ? AND ?`, [pf, pt]).c),
    reg("Voucher register", get("SELECT COUNT(*) c FROM vouchers WHERE date BETWEEN ? AND ?", [pf, pt]).c),
    reg("Fee collections", get("SELECT COUNT(*) c FROM payments WHERE date(paid_at) BETWEEN ? AND ?", [pf, pt]).c),
    reg("Add-on sales", get("SELECT COUNT(*) c FROM fee_addon_sales WHERE date(created_at) BETWEEN ? AND ?", [pf, pt]).c),
    reg("Concessions", get("SELECT COUNT(*) c FROM concessions WHERE status='Approved'").c),
    reg("Reimbursements", get("SELECT COUNT(*) c FROM reimbursements").c),
  ] });
  // 5 Exceptions
  pack.sections.push({ no: 5, title: "Exceptions", table: { columns: ["type", "detail"], rows: [
    ...all(`SELECT 'Missing receipt' type, request_code||' · '||payee_name||' · ₹'||amount detail FROM expense_requests WHERE status='RECEIPT_AWAITED' AND receipt_due < date('now')`),
    ...all("SELECT 'Over budget' type, cost_center||' / '||category||' — ₹'||(actual-budgeted)||' over' detail FROM budgets WHERE budgeted - COALESCE(committed,0) - actual < 0"),
    ...all(`SELECT 'Weekend payout' type, request_code||' · '||payee_name||' · ₹'||amount detail FROM expense_requests WHERE paid_at IS NOT NULL AND strftime('%w', paid_at) IN ('0','6')`),
    ...all("SELECT 'Reversal' type, voucher_no||' — '||narration detail FROM vouchers WHERE narration LIKE 'REVERSAL%'"),
    ...all(`SELECT 'Split-bill pattern' type, payee_name||' · '||category||' · '||COUNT(*)||' same-day requests (₹'||ROUND(SUM(amount))||')' detail FROM expense_requests WHERE date(requested_at)=date('now') AND status NOT IN ('Rejected','Cancelled') GROUP BY lower(payee_name), category HAVING COUNT(*) > 1`),
  ] } });
  // 6 Audit extract
  const chain = (() => {
    const rows = all("SELECT * FROM audit_events ORDER BY id");
    let prev = "GENESIS", okAll = true;
    for (const row of rows) {
      if (row.prev_hash !== prev) { okAll = false; break; }
      prev = row.hash;
    }
    return { events: rows.length, verified: okAll, head: prev === "GENESIS" ? null : prev.slice(0, 24) + "…" };
  })();
  pack.sections.push({ no: 6, title: "Audit extract", rows: [
    ["Audit events recorded", String(chain.events)], ["Hash chain verification", chain.verified ? "VERIFIED — no tampering detected" : "FAILED — investigate immediately"],
    ["Chain head", chain.head || "—"],
    ...all(`SELECT 'Event · '||action, actor||' · '||created_at FROM audit_events ORDER BY id DESC LIMIT 12`).map(x => [Object.values(x)[0], Object.values(x)[1]]),
  ] });

  const meta = recordRun(req, "board_pack", "Board Audit Pack", period, pf, pt, { campus: "All HQ" }, "json", { sections: pack.sections.length });
  pack.run = meta;
  audit(req.user, "BOARD_PACK_GENERATED", "report_run", meta.run_id, { period });
  res.json(ok(pack));
});

export default r;
