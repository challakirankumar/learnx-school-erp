// Finance — Accounting Management (CoA, vouchers, ledger, trial balance, bank recon)
// + Financial Planning (budgets, expenses, vendors, POs, funds, P&L, cash flow)
// + Scholarships & Online Payment Gateway
import { Router } from "express";
import { q, q1, run, logActivity } from "../lib/db.js";
export const accountingRouter = Router();

const user = (req) => req.user.name;

/* ---------------- Accounting Management ---------------- */
accountingRouter.get("/accounting/dashboard", (req, res) => {
  const posted = q1(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) amount FROM vouchers WHERE status='posted'`);
  const pending = q1(`SELECT COUNT(*) n FROM vouchers WHERE status IN ('draft','pending_approval')`);
  const unmatched = q1(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) amount FROM bank_txns WHERE status='unmatched'`);
  const thisMonth = q1(`SELECT COALESCE(SUM(amount),0) amount FROM vouchers WHERE status='posted' AND strftime('%Y-%m', voucher_date)=strftime('%Y-%m','now')`);
  res.json({ posted, pending, unmatched, thisMonth });
});

accountingRouter.get("/accounting/accounts", (req, res) => {
  const { type = "" } = req.query;
  const where = type ? `AND type='${type}'` : "";
  const rows = q(`SELECT a.id, a.code, a.name, a.type, a.parent_code, a.status,
    COALESCE((SELECT SUM(vl.debit-vl.credit) FROM voucher_lines vl JOIN vouchers v ON vl.voucher_id=v.id
      WHERE vl.account_id=a.id AND v.status='posted'),0) balance
    FROM accounts a WHERE 1=1 ${where} ORDER BY a.code`);
  res.json({ rows });
});

accountingRouter.post("/accounting/accounts", (req, res) => {
  const { code, name, type, parent_code } = req.body;
  try {
    const r = run("INSERT INTO accounts(code,name,type,parent_code) VALUES(?,?,?,?)", code, name, type, parent_code || null);
    logActivity(user(req), "ACCOUNT_CREATED", "finance", `${code} ${name}`);
    res.json({ id: Number(r.lastInsertRowid) });
  } catch (e) {
    res.status(400).json({ error: "Account code already exists" });
  }
});

accountingRouter.get("/accounting/vouchers", (req, res) => {
  const { page = 1, limit = 15, type = "", status = "" } = req.query;
  const where = [type ? `AND v.type='${type}'` : "", status ? `AND v.status='${status}'` : ""].join(" ");
  const rows = q(`SELECT v.* FROM vouchers v WHERE 1=1 ${where} ORDER BY v.voucher_date DESC, v.id DESC LIMIT ? OFFSET ?`,
    +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM vouchers v WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

accountingRouter.get("/accounting/vouchers/:id", (req, res) => {
  const v = q1("SELECT * FROM vouchers WHERE id=?", req.params.id);
  if (!v) return res.status(404).json({ error: "Voucher not found" });
  const lines = q(`SELECT vl.*, a.code, a.name AS account_name FROM voucher_lines vl
    JOIN accounts a ON vl.account_id=a.id WHERE vl.voucher_id=?`, req.params.id);
  res.json({ voucher: v, lines, balanced: lines.reduce((s, l) => s + l.debit - l.credit, 0) === 0 });
});

accountingRouter.post("/accounting/vouchers", (req, res) => {
  const { type, voucher_date, narration, amount, cost_centre, lines } = req.body;
  if (!lines || lines.length < 2) return res.status(400).json({ error: "A voucher needs at least 2 lines" });
  const debit = lines.reduce((s, l) => s + (+l.debit || 0), 0);
  const credit = lines.reduce((s, l) => s + (+l.credit || 0), 0);
  if (Math.abs(debit - credit) > 0.01) return res.status(400).json({ error: "Debit and credit must balance" });
  const pfx = { Journal: "JNL", Payment: "PMT", Receipt: "RCV", Contra: "CTR" }[type] || "JNL";
  const n = (q1("SELECT COUNT(*) n FROM vouchers").n + 1001);
  const r = run(`INSERT INTO vouchers(voucher_no,type,voucher_date,reference,narration,amount,status,prepared_by,cost_centre)
    VALUES(?,?,?,?,?,?, 'draft', ?, ?)`,
    `VCH/${pfx}/2026/${n}`, type, voucher_date, `REF-${1000 + n}`, narration, amount || debit, user(req), cost_centre || null);
  const vid = Number(r.lastInsertRowid);
  for (const l of lines) {
    run("INSERT INTO voucher_lines(voucher_id,account_id,debit,credit,memo) VALUES(?,?,?,?,?)",
      vid, l.account_id, +l.debit || 0, +l.credit || 0, l.memo || null);
  }
  logActivity(user(req), "VOUCHER_CREATED", "finance", `VCH/${pfx}/2026/${n} (${type}, ₹${amount || debit})`);
  res.json({ id: vid, voucher_no: `VCH/${pfx}/2026/${n}` });
});

accountingRouter.post("/accounting/vouchers/:id/post", (req, res) => {
  const v = q1("SELECT * FROM vouchers WHERE id=?", req.params.id);
  if (!v) return res.status(404).json({ error: "Voucher not found" });
  if (v.status === "posted") return res.status(400).json({ error: "Already posted" });
  const lines = q("SELECT * FROM voucher_lines WHERE voucher_id=?", req.params.id);
  const d = lines.reduce((s, l) => s + l.debit, 0), c = lines.reduce((s, l) => s + l.credit, 0);
  if (Math.abs(d - c) > 0.01) return res.status(400).json({ error: "Cannot post unbalanced voucher" });
  run("UPDATE vouchers SET status='posted', approved_by=?, posted_at=datetime('now','localtime') WHERE id=?", user(req), req.params.id);
  logActivity(user(req), "VOUCHER_POSTED", "finance", `${v.voucher_no}`);
  res.json({ ok: true });
});

accountingRouter.post("/accounting/vouchers/:id/reverse", (req, res) => {
  const v = q1("SELECT * FROM vouchers WHERE id=?", req.params.id);
  if (!v) return res.status(404).json({ error: "Voucher not found" });
  if (v.status !== "posted") return res.status(400).json({ error: "Only posted vouchers can be reversed" });
  const lines = q("SELECT * FROM voucher_lines WHERE voucher_id=?", req.params.id);
  const pfx = "REV";
  const n = (q1("SELECT COUNT(*) n FROM vouchers").n + 1001);
  const r = run(`INSERT INTO vouchers(voucher_no,type,voucher_date,reference,narration,amount,status,prepared_by,approved_by,posted_at,cost_centre)
    VALUES(?,?,?,?,?,?, 'posted', ?, ?, datetime('now','localtime'), ?)`,
    `VCH/${pfx}/2026/${n}`, "Journal", v.voucher_date, v.reference, `Reversal of ${v.voucher_no} — ${req.body.reason || "correction"}`,
    v.amount, user(req), user(req), v.cost_centre);
  const vid = Number(r.lastInsertRowid);
  for (const l of lines) {
    run("INSERT INTO voucher_lines(voucher_id,account_id,debit,credit,memo) VALUES(?,?,?,?,?)",
      vid, l.account_id, l.credit, l.debit, "Reversal");
  }
  run("UPDATE vouchers SET status='reversed' WHERE id=?", req.params.id);
  logActivity(user(req), "VOUCHER_REVERSED", "finance", `${v.voucher_no} → VCH/${pfx}/2026/${n}`);
  res.json({ ok: true, reversal_no: `VCH/${pfx}/2026/${n}` });
});

accountingRouter.get("/accounting/ledger", (req, res) => {
  const { account_id = "", page = 1, limit = 20 } = req.query;
  const where = account_id ? `AND vl.account_id=${+account_id}` : "";
  const rows = q(`SELECT vl.debit, vl.credit, vl.memo, v.voucher_no, v.type, v.voucher_date, v.narration, v.cost_centre,
    a.code, a.name AS account_name
    FROM voucher_lines vl JOIN vouchers v ON vl.voucher_id=v.id JOIN accounts a ON vl.account_id=a.id
    WHERE v.status='posted' ${where} ORDER BY v.voucher_date DESC, v.id DESC LIMIT ? OFFSET ?`,
    +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM voucher_lines vl JOIN vouchers v ON vl.voucher_id=v.id
    WHERE v.status='posted' ${where}`).n;
  const accounts = q("SELECT id, code, name FROM accounts WHERE parent_code IS NOT NULL ORDER BY code");
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit), accounts });
});

accountingRouter.get("/accounting/trial-balance", (req, res) => {
  const rows = q(`SELECT a.code, a.name, a.type,
    COALESCE(SUM(vl.debit),0) debit, COALESCE(SUM(vl.credit),0) credit
    FROM accounts a LEFT JOIN voucher_lines vl ON vl.account_id=a.id
    LEFT JOIN vouchers v ON vl.voucher_id=v.id AND v.status='posted'
    GROUP BY a.id HAVING debit > 0 OR credit > 0 ORDER BY a.code`);
  const totalDebit = rows.reduce((s, r) => s + r.debit, 0);
  const totalCredit = rows.reduce((s, r) => s + r.credit, 0);
  res.json({ rows, totalDebit, totalCredit, balanced: Math.abs(totalDebit - totalCredit) < 0.01 });
});

accountingRouter.get("/accounting/bank-recon", (req, res) => {
  const rows = q(`SELECT bt.*, CASE bt.status WHEN 'matched' THEN 'Matched' WHEN 'duplicate' THEN 'Duplicate' ELSE 'Unmatched' END status_label
    FROM bank_txns bt ORDER BY bt.txn_date DESC LIMIT 200`);
  const summary = q1(`SELECT
    SUM(CASE WHEN status='matched' THEN 1 ELSE 0 END) matched,
    SUM(CASE WHEN status='unmatched' THEN 1 ELSE 0 END) unmatched,
    SUM(CASE WHEN status='duplicate' THEN 1 ELSE 0 END) duplicate,
    COALESCE(SUM(CASE WHEN status='matched' THEN amount ELSE 0 END),0) matched_amount FROM bank_txns`);
  res.json({ rows, summary });
});

accountingRouter.post("/accounting/bank-recon/:id/match", (req, res) => {
  run("UPDATE bank_txns SET status='matched' WHERE id=?", req.params.id);
  logActivity(user(req), "BANK_TXN_MATCHED", "finance", `Bank txn #${req.params.id}`);
  res.json({ ok: true });
});

/* ---------------- Financial Planning ---------------- */
accountingRouter.get("/finplan/overview", (req, res) => {
  const budgetLines = q1(`SELECT COUNT(*) n, COALESCE(SUM(budget_amount),0) total FROM budgets WHERE status='active'`);
  const pendingExpenses = q1(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) amount FROM expense_requests WHERE status='submitted'`);
  const activePOs = q1(`SELECT COUNT(*) n FROM purchase_orders WHERE status IN ('issued','partially_delivered')`);
  const approvedSpend = q1(`SELECT COALESCE(SUM(amount),0) amount FROM expense_requests WHERE status='approved'`);
  const netPosition = q1(`SELECT COALESCE(SUM(budget_amount - actual - committed - pending),0) v FROM budgets`);
  const funds = q1(`SELECT COUNT(*) n, COALESCE(SUM(balance),0) balance FROM designated_funds`);
  res.json({ budgetLines, pendingExpenses, activePOs, approvedSpend, netPosition, funds });
});

accountingRouter.get("/finplan/budgets", (req, res) => {
  const rows = q(`SELECT b.id, d.name AS department, b.category, b.period, b.budget_amount,
    b.committed, b.actual, b.pending,
    ROUND(b.actual*100.0/b.budget_amount,1) used_pct,
    ROUND((b.budget_amount-b.actual-b.committed-b.pending),0) available
    FROM budgets b LEFT JOIN departments d ON b.department_id=d.id
    ORDER BY d.name, b.category`);
  res.json({ rows });
});

accountingRouter.post("/finplan/budgets", (req, res) => {
  const { department_id, category, budget_amount, period } = req.body;
  const r = run("INSERT INTO budgets(department_id,category,period,budget_amount,committed,actual,pending,status) VALUES(?,?,?,?,0,0,0,'active')",
    department_id, category, period || "2026-27", budget_amount);
  logActivity(user(req), "BUDGET_LINE_CREATED", "finance", `${category} ₹${budget_amount}`);
  res.json({ id: Number(r.lastInsertRowid) });
});

accountingRouter.get("/finplan/budget-vs-actual", (req, res) => {
  const rows = q(`SELECT d.name AS department, b.category, b.budget_amount, b.committed, b.actual, b.pending,
    ROUND((b.actual+b.committed)*100.0/b.budget_amount,1) consumed_pct
    FROM budgets b LEFT JOIN departments d ON b.department_id=d.id ORDER BY department, category`);
  const totals = q1(`SELECT COALESCE(SUM(budget_amount),0) budget, COALESCE(SUM(actual),0) actual,
    COALESCE(SUM(committed),0) committed, COALESCE(SUM(pending),0) pending FROM budgets`);
  res.json({ rows, totals });
});

accountingRouter.get("/finplan/expenses", (req, res) => {
  const rows = q(`SELECT er.id, er.request_no, d.name AS department, er.requested_by, er.purpose, er.amount,
    er.status, er.submitted_at, er.approved_by, er.approved_at
    FROM expense_requests er LEFT JOIN departments d ON er.department_id=d.id
    ORDER BY er.submitted_at DESC`);
  res.json({ rows });
});

accountingRouter.post("/finplan/expenses", (req, res) => {
  const { department_id, requested_by, purpose, amount } = req.body;
  const n = q1("SELECT COUNT(*) n FROM expense_requests").n + 201;
  const r = run("INSERT INTO expense_requests(request_no,department_id,requested_by,purpose,amount,status,submitted_at) VALUES(?,?,?,?,?, 'submitted', datetime('now','localtime'))",
    `EXP-2026-${String(n).padStart(3, "0")}`, department_id, requested_by, purpose, amount);
  logActivity(user(req), "EXPENSE_REQUESTED", "finance", `EXP-2026-${String(n).padStart(3, "0")} ₹${amount}`);
  res.json({ id: Number(r.lastInsertRowid), request_no: `EXP-2026-${String(n).padStart(3, "0")}` });
});

accountingRouter.post("/finplan/expenses/:id/decision", (req, res) => {
  const { decision } = req.body; // approved | rejected | pending_po
  const r = q1("SELECT * FROM expense_requests WHERE id=?", req.params.id);
  if (!r) return res.status(404).json({ error: "Not found" });
  if (r.status !== "submitted" && r.status !== "pending_po") return res.status(400).json({ error: `Cannot act on ${r.status} request` });
  run("UPDATE expense_requests SET status=?, approved_by='Principal', approved_at=datetime('now','localtime') WHERE id=?",
    decision, req.params.id);
  logActivity(user(req), "EXPENSE_" + decision.toUpperCase(), "finance", r.request_no);
  res.json({ ok: true });
});

accountingRouter.get("/finplan/vendors", (req, res) => {
  const rows = q(`SELECT v.*, (SELECT COUNT(*) FROM purchase_orders po WHERE po.vendor_id=v.id) po_count
    FROM vendors v ORDER BY v.name`);
  res.json({ rows });
});

accountingRouter.post("/finplan/vendors", (req, res) => {
  const { name, category, contact_person, phone, email, gstin } = req.body;
  const r = run("INSERT INTO vendors(name,category,contact_person,phone,email,gstin,status,rating) VALUES(?,?,?,?,?,?,'active',NULL)",
    name, category, contact_person, phone, email, gstin || null);
  logActivity(user(req), "VENDOR_CREATED", "finance", name);
  res.json({ id: Number(r.lastInsertRowid) });
});

accountingRouter.get("/finplan/pos", (req, res) => {
  const rows = q(`SELECT po.*, v.name AS vendor_name FROM purchase_orders po
    JOIN vendors v ON po.vendor_id=v.id ORDER BY po.issued_at DESC`);
  res.json({ rows });
});

accountingRouter.post("/finplan/pos", (req, res) => {
  const { vendor_id, items, amount } = req.body;
  const n = q1("SELECT COUNT(*) n FROM purchase_orders").n + 301;
  const r = run("INSERT INTO purchase_orders(po_no,vendor_id,items_json,amount,status,issued_by,issued_at,expected_delivery) VALUES(?,?,?,?, 'issued', ?, datetime('now','localtime'), date('now','+14 days'))",
    `PO-2026-${String(n).padStart(3, "0")}`, vendor_id, JSON.stringify(items || []), amount, user(req));
  logActivity(user(req), "PO_ISSUED", "finance", `PO-2026-${String(n).padStart(3, "0")}`);
  res.json({ id: Number(r.lastInsertRowid), po_no: `PO-2026-${String(n).padStart(3, "0")}` });
});

accountingRouter.get("/finplan/funds", (req, res) => {
  res.json({ rows: q("SELECT * FROM designated_funds ORDER BY balance DESC") });
});

accountingRouter.get("/finplan/pnl", (req, res) => {
  const income = q(`SELECT COALESCE(SUM(vl.credit),0) v FROM voucher_lines vl
    JOIN vouchers v ON vl.voucher_id=v.id JOIN accounts a ON vl.account_id=a.id
    WHERE v.status='posted' AND a.type='income'`);
  const expense = q(`SELECT COALESCE(SUM(vl.debit),0) v FROM voucher_lines vl
    JOIN vouchers v ON vl.voucher_id=v.id JOIN accounts a ON vl.account_id=a.id
    WHERE v.status='posted' AND a.type='expense'`);
  const feeIncome = q1(`SELECT COALESCE(SUM(p.amount),0) v FROM payments p`);
  const salaryExpense = q1(`SELECT COALESCE(SUM(net_total),0) v FROM payroll_runs WHERE status IN ('paid','approved')`);
  res.json({
    income: income[0].v, expense: expense[0].v,
    feeIncome: feeIncome.v, salaryExpense: salaryExpense.v,
    surplus: income[0].v - expense[0].v,
  });
});

accountingRouter.get("/finplan/cash-flow", (req, res) => {
  const months = [...Array(6)].map((_, i) => {
    const d = new Date(); d.setMonth(d.getMonth() - (5 - i));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const rows = months.map((m) => {
    const inflow = q1(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE strftime('%Y-%m', paid_at)=?`, m).v;
    const outflow = q1(`SELECT COALESCE(SUM(amount),0) v FROM vouchers WHERE status='posted' AND type='Payment' AND strftime('%Y-%m', voucher_date)=?`, m).v;
    return { month: m, inflow, outflow, net: inflow - outflow };
  });
  res.json({ rows });
});

/* ---------------- Scholarships & Grants ---------------- */
accountingRouter.get("/scholarships/programs", (req, res) => {
  const rows = q(`SELECT sp.*, (SELECT COUNT(*) FROM scholarship_applications sa WHERE sa.program_id=sp.id) applications,
    (SELECT COUNT(*) FROM scholarship_applications sa WHERE sa.program_id=sp.id AND sa.status='approved') approved
    FROM scholarship_programs sp ORDER BY sp.annual_budget DESC`);
  res.json({ rows });
});

accountingRouter.get("/scholarships/applications", (req, res) => {
  const { status = "" } = req.query;
  const where = status ? `AND sa.status='${status}'` : "";
  const rows = q(`SELECT sa.id, sa.status, sa.family_income, sa.requested_amount, sa.reason, sa.applied_at,
    s.full_name, s.admission_no, sec.name AS section, g.name AS grade, sp.name AS program, sp.coverage_pct
    FROM scholarship_applications sa
    JOIN students s ON sa.student_id=s.id
    LEFT JOIN sections sec ON s.section_id=sec.id LEFT JOIN grades g ON sec.grade_id=g.id
    JOIN scholarship_programs sp ON sa.program_id=sp.id
    WHERE 1=1 ${where} ORDER BY sa.applied_at DESC`);
  res.json({ rows });
});

accountingRouter.post("/scholarships/applications/:id/decision", (req, res) => {
  const { decision } = req.body;
  run("UPDATE scholarship_applications SET status=?, reviewed_by='Scholarship Committee', reviewed_at=datetime('now','localtime') WHERE id=?",
    decision, req.params.id);
  logActivity(user(req), "SCHOLARSHIP_" + decision.toUpperCase(), "finance", `Application #${req.params.id}`);
  res.json({ ok: true });
});

/* ---------------- Online Payment Gateway ---------------- */
accountingRouter.get("/gateway/overview", (req, res) => {
  const stats = q1(`SELECT COUNT(*) total,
    SUM(CASE WHEN status='captured' THEN 1 ELSE 0 END) captured,
    SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) failed,
    SUM(CASE WHEN status='refunded' THEN 1 ELSE 0 END) refunded,
    COALESCE(SUM(CASE WHEN status='captured' THEN amount ELSE 0 END),0) captured_amount
    FROM gateway_txns`);
  const byProvider = q(`SELECT provider, status, COUNT(*) n, SUM(amount) amount FROM gateway_txns GROUP BY provider, status`);
  const recent = q(`SELECT gt.*, i.invoice_no FROM gateway_txns gt LEFT JOIN invoices i ON gt.invoice_id=i.id
    ORDER BY gt.initiated_at DESC LIMIT 20`);
  res.json({ stats, byProvider, recent });
});
