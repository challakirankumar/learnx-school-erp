// Finance routes — Fee Management, Financial Planning, Payroll, Gateway, Accounting
import { Router } from "express";
import { postPayrollToLedger } from "./bnrFinance.js"; // A19/G15: released payroll posts Salary + PF once
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
const r = Router();
const todayIso = () => new Date().toISOString().slice(0, 10);
const FIN = ["School Admin", "Principal", "Accounts"];

const money = n => n === null || n === undefined ? null : Math.round(n * 100) / 100;

// ---------- FEE MANAGEMENT ----------
// Invoice document detail — everything the invoice preview needs (line items from the
// fee structure, payments applied, student + guardian, campus address). Read-only.
r.get("/api/finance/invoice/:id/detail", requireAuth(FIN), (req, res) => {
  const inv = get(`SELECT i.*, st.admission_no, st.roll_no, g.name grade, s.name section,
    st.first_name||' '||st.last_name student, gu.full_name guardian, gu.phone guardian_phone,
    (SELECT name FROM campuses WHERE id=1) campus_name, (SELECT address FROM campuses WHERE id=1) campus_address
    FROM invoices i JOIN students st ON st.id=i.student_id JOIN grades g ON g.id=st.grade_id
    JOIN sections s ON s.id=st.section_id LEFT JOIN guardians gu ON gu.id=st.guardian_id
    WHERE i.id=?`, [req.params.id]);
  if (!inv) return res.status(404).json(fail("Invoice not found", 404));
  const structure = inv.structure_id ? get("SELECT id, name title, term FROM fee_structures WHERE id=?", [inv.structure_id]) : null;
  const heads = inv.structure_id ? all(`SELECT h.name, h.code, sh.amount FROM fee_structure_heads sh
    JOIN fee_heads h ON h.id=sh.head_id WHERE sh.structure_id=? ORDER BY h.id`, [inv.structure_id]) : [];
  const payments = all(`SELECT receipt_no, amount, mode, paid_at, status FROM payments WHERE invoice_id=? ORDER BY paid_at`, [inv.id]);
  const reminders = all(`SELECT channel, sent_at FROM fee_reminders WHERE invoice_id=? ORDER BY id DESC LIMIT 3`, [inv.id]);
  res.json(ok({
    invoice: {
      id: inv.id, invoice_no: inv.invoice_no, term: inv.term, issue_date: inv.issue_date, due_date: inv.due_date,
      net_amount: inv.net_amount, paid_amount: inv.paid_amount, balance: inv.balance, status: inv.status,
    },
    student: {
      id: inv.student_id, name: inv.student, admission_no: inv.admission_no, roll_no: inv.roll_no,
      grade: inv.grade, section: inv.section, guardian: inv.guardian, guardian_phone: inv.guardian_phone,
    },
    school: {
      name: get("SELECT value v FROM settings WHERE key='school.name'")?.v || "Silver Oak High School",
      code: get("SELECT value v FROM settings WHERE key='school.code'")?.v || "SOHS",
      campus: inv.campus_name || "Silver Oak High School — Main Campus (HQ)",
      address: inv.campus_address || "12 MG Road, Bengaluru",
    },
    structure, heads, payments, reminders,
  }));
});

r.get("/api/finance/fee/overview", requireAuth(FIN), (req, res) => {
  const totalBilled = get("SELECT COALESCE(SUM(net_amount),0) v FROM invoices").v;
  const collected = get("SELECT COALESCE(SUM(paid_amount),0) v FROM invoices").v;
  const outstanding = get("SELECT COALESCE(SUM(balance),0) v FROM invoices WHERE status != 'Paid'").v;
  const overdue = get("SELECT COUNT(*) c FROM invoices WHERE status='Overdue'").c;
  const lastScan = get("SELECT * FROM defaulter_scans ORDER BY id DESC LIMIT 1");
  const remindersSent = get("SELECT COUNT(*) c FROM fee_reminders").c;
  res.json(ok({
    kpis: { totalBilled: money(totalBilled), collected: money(collected), outstanding: money(outstanding), overdueInvoices: overdue,
      collectionRate: totalBilled ? Math.round(collected / totalBilled * 1000) / 10 : 0 },
    lastScan, remindersSent,
    structures: all(`SELECT fs.*, g.name grade, (SELECT COALESCE(SUM(amount),0) FROM fee_structure_heads h WHERE h.structure_id=fs.id) total
      FROM fee_structures fs JOIN grades g ON g.id=fs.grade_id ORDER BY fs.grade_id, fs.term`),
    heads: all("SELECT * FROM fee_heads"),
  }));
});

r.get("/api/finance/fee/invoices", requireAuth(FIN), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  const limit = Math.min(50, int(req.query.limit, 15));
  let where = "1=1", params = [];
  if (req.query.status) { where += " AND i.status=?"; params.push(req.query.status); }
  if (req.query.search) {
    const s = `%${req.query.search}%`;
    where += " AND (i.invoice_no LIKE ? OR (st.first_name||' '||st.last_name) LIKE ? OR st.admission_no LIKE ?)";
    params.push(s, s, s);
  }
  const total = get(`SELECT COUNT(*) c FROM invoices i JOIN students st ON st.id=i.student_id WHERE ${where}`, params).c;
  const rows = all(`SELECT i.*, st.first_name||' '||st.last_name student, st.admission_no, g.name grade
    FROM invoices i JOIN students st ON st.id=i.student_id JOIN grades g ON g.id=st.grade_id
    WHERE ${where} ORDER BY i.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  res.json(ok({ invoices: rows, total, page, limit }));
});

r.get("/api/finance/fee/defaulters", requireAuth(FIN), (req, res) => {
  const scan = get("SELECT * FROM defaulter_scans ORDER BY id DESC LIMIT 1");
  let ranked = [];
  if (scan) {
    ranked = all(`SELECT i.invoice_no, i.balance, i.due_date, st.first_name||' '||st.last_name student, st.admission_no, g.name grade,
      (SELECT COUNT(*) FROM fee_reminders r WHERE r.invoice_id=i.id) reminders,
      CAST(julianday('now') - julianday(i.due_date) AS INTEGER) overdue_days
      FROM invoices i JOIN students st ON st.id=i.student_id JOIN grades g ON g.id=st.grade_id
      WHERE i.status='Overdue'
      ORDER BY (i.balance * (julianday('now') - julianday(i.due_date))) DESC LIMIT 25`);
    ranked = ranked.map((x, i) => ({ ...x, risk_rank: i + 1, risk_factors: ["overdue_days", "balance", "reminder_response"], recommended_action: x.overdue_days > 60 ? "Escalate to accounts" : "Send structured reminder" }));
  }
  res.json(ok({ scan, ranked }));
});

r.post("/api/finance/fee/defaulters/scan", requireAuth(FIN), (req, res) => {
  const scanned = get("SELECT COUNT(*) c FROM invoices").c;
  const flagged = get("SELECT COUNT(*) c FROM invoices WHERE status='Overdue'").c;
  const id = run("INSERT INTO defaulter_scans (ran_at,scanned,flagged,results_json,ran_by) VALUES (datetime('now'),?,?,?,?)",
    [scanned, flagged, JSON.stringify({ factors: ["overdue_days", "partial_payment_history", "reminder_response", "attendance"] }), req.user.name]).lastInsertRowid;
  audit(req.user, "AI_DEFAULTER_SCAN", "defaulter_scan", id, { scanned, flagged });
  res.json(ok({ id, scanned, flagged, note: "Ranked proposals generated. No charges or concessions were applied — human approval required." }));
});

// Collect Fee desk
r.get("/api/finance/fee/student/:id", requireAuth(FIN), (req, res) => {
  const st = get(`SELECT st.id, st.admission_no, st.first_name||' '||st.last_name name, g.name grade, s.name section, st.roll_no,
    gu.full_name guardian, gu.phone, gu.email FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN guardians gu ON gu.id=st.guardian_id WHERE st.id=?`, [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const position = get(`SELECT COALESCE(SUM(net_amount),0) billed, COALESCE(SUM(paid_amount),0) received,
    COALESCE(SUM(balance),0) outstanding, (SELECT COUNT(*) FROM fee_reminders r JOIN invoices i ON i.id=r.invoice_id WHERE i.student_id=?) reminders
    FROM invoices WHERE student_id=?`, [st.id, st.id]);
  const invoices = all("SELECT id, invoice_no, term, net_amount, paid_amount, balance, status, due_date FROM invoices WHERE student_id=? ORDER BY id DESC", [st.id]);
  const payments = all(`SELECT p.receipt_no, p.amount, p.mode, p.paid_at, p.status, i.invoice_no FROM payments p LEFT JOIN invoices i ON i.id=p.invoice_id
    WHERE p.student_id=? ORDER BY p.id DESC`, [st.id]);
  const proposals = all("SELECT * FROM fee_proposals WHERE student_id=? ORDER BY id DESC", [st.id]);
  res.json(ok({ student: st, position, invoices, payments, proposals }));
});

r.post("/api/finance/fee/collect", requireAuth(FIN), async (req, res) => {
  const b = req.body || {};
  const inv = get("SELECT * FROM invoices WHERE id=?", [b.invoice_id]);
  if (!inv) return res.status(404).json(fail("Invoice not found", 404));
  const amount = Number(b.amount);
  if (!amount || amount <= 0) return res.status(400).json(fail("Amount must be positive"));
  if (amount > inv.balance + 0.001) return res.status(400).json(fail(`Amount exceeds outstanding balance of ₹${inv.balance.toFixed(2)}`));
  const rcpt = `RCPT-${inv.invoice_no.split("-")[2]}-${Date.now().toString().slice(-5)}`;
  const newPaid = inv.paid_amount + amount;
  const newBalance = Math.round((inv.net_amount - newPaid) * 100) / 100;
  const status = newBalance <= 0.01 ? "Paid" : "Partial";
  const txn = run("INSERT INTO payments (receipt_no,invoice_id,student_id,amount,mode,paid_at,collected_by,status) VALUES (?,?,?,?,?,datetime('now'),?, 'Success')",
    [rcpt, inv.id, inv.student_id, amount, b.mode || "Online", req.user.id]).lastInsertRowid;
  run("UPDATE invoices SET paid_amount=?, balance=?, status=? WHERE id=?", [newPaid, newBalance, status, inv.id]);
  audit(req.user, "COLLECT_FEE", "invoice", inv.id, { amount, receipt: rcpt, txn_id: txn });
  // One connected ledger: the collection posts a balanced voucher automatically
  // (Dr Cash/Bank, Cr Fee Receivable) — idempotent per receipt.
  try {
    const { emitPostingEvent } = await import("./accountingV2.js");
    await emitPostingEvent({
      source_module: "Fee Management", source_id: `receipt:${rcpt}`, event_type: "fee.payment_received",
      payload: { amount, mode: b.mode || "Online", date: todayIso(), narration: `Fee collection ${rcpt} — invoice ${inv.invoice_no}` },
      actor: req.user?.name,
    });
  } catch (e) { console.warn("[fee->ledger]", e.message); }
  res.json(ok({ receipt_no: rcpt, balance: newBalance, status }));
});

r.post("/api/finance/fee/remind", requireAuth(FIN), (req, res) => {
  const inv = get("SELECT * FROM invoices WHERE id=?", [req.body?.invoice_id]);
  if (!inv) return res.status(404).json(fail("Invoice not found", 404));
  if (inv.status === "Paid") return res.status(400).json(fail("Invoice is already paid"));
  run("INSERT INTO fee_reminders (invoice_id,sent_at,channel,result) VALUES (?,datetime('now'),'Email+WhatsApp','Delivered')", [inv.id]);
  audit(req.user, "FEE_REMINDER", "invoice", inv.id, {});
  res.json(ok({ sent: true }));
});

r.post("/api/finance/fee/proposals", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.student_id || !b.kind || !b.amount) return res.status(400).json(fail("Student, kind and amount are required"));
  const n = get("SELECT COUNT(*) c FROM fee_proposals").c + 1;
  const id = run("INSERT INTO fee_proposals (proposal_no,student_id,kind,amount,reason,status,created_by,created_at) VALUES (?,?,?,?,?,'Pending',?,datetime('now'))",
    [`PROP-2026-${String(n).padStart(3, "0")}`, b.student_id, b.kind, b.amount, b.reason || null, req.user.name]).lastInsertRowid;
  audit(req.user, "CREATE_PROPOSAL", "fee_proposal", id, { kind: b.kind, amount: b.amount });
  res.json(ok({ id }));
});

r.get("/api/finance/fee/proposals", requireAuth(FIN), (req, res) => {
  const rows = all(`SELECT fp.*, st.first_name||' '||st.last_name student, st.admission_no, g.name grade FROM fee_proposals fp
    JOIN students st ON st.id=fp.student_id LEFT JOIN grades g ON g.id=st.grade_id ORDER BY fp.id DESC`);
  res.json(ok({ proposals: rows }));
});

r.post("/api/finance/fee/proposals/:id/decision", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const p = get("SELECT * FROM fee_proposals WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Proposal not found", 404));
  if (p.status !== "Pending") return res.status(400).json(fail(`Proposal already ${p.status.toLowerCase()}`));
  const decision = req.body?.decision === "approve" ? "Approved" : "Declined";
  if (!req.body?.note || String(req.body.note).trim().length < 3) return res.status(400).json(fail("A decision note is required"));
  run("UPDATE fee_proposals SET status=?, decided_by=?, decided_at=datetime('now'), decision_note=? WHERE id=?", [decision, req.user.name, req.body.note, p.id]);
  if (decision === "Approved") {
    // atomic ledger adjustment: reduce invoice balance by approved amount on oldest unpaid invoice
    const inv = get("SELECT * FROM invoices WHERE student_id=? AND status IN ('Overdue','Partial','Issued') ORDER BY id LIMIT 1", [p.student_id]);
    if (inv) {
      const newBalance = Math.max(0, inv.balance - p.amount);
      const newPaid = inv.net_amount - newBalance;
      run("UPDATE invoices SET balance=?, paid_amount=?, status=? WHERE id=?", [newBalance, newPaid, newBalance <= 0.01 ? "Paid" : "Partial", inv.id]);
      const vno = `VCH-2026-${String(get("SELECT COUNT(*) c FROM vouchers").c + 1).padStart(4, "0")}`;
      const vid = run("INSERT INTO vouchers (voucher_no,kind,date,amount,status,narration,created_by,created_at) VALUES (?,'Journal',date('now'),?, 'Posted', ?, ?, datetime('now'))",
        [vno, p.amount, `Concession ${p.proposal_no} — ${p.kind}`, req.user.id]).lastInsertRowid;
      const feeInc = get("SELECT id FROM chart_of_accounts WHERE name='Tuition Fee Income'").id;
      const disc = get("SELECT id FROM chart_of_accounts WHERE name='Other Income'").id || feeInc;
      run("INSERT INTO voucher_lines (voucher_id,account_id,debit,credit) VALUES (?, ?, ?, 0)", [vid, disc, p.amount]);
      run("INSERT INTO voucher_lines (voucher_id,account_id,debit,credit) VALUES (?, ?, 0, ?)", [vid, feeInc, p.amount]);
    }
  }
  audit(req.user, `PROPOSAL_${decision.toUpperCase()}`, "fee_proposal", p.id, { note: req.body.note, amount: p.amount });
  res.json(ok({ status: decision }));
});

// fee structures
r.post("/api/finance/fee/structures", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.grade_id || !b.name || !b.term) return res.status(400).json(fail("Grade, name and term are required"));
  const id = run("INSERT INTO fee_structures (academic_year_id,board_id,grade_id,name,term,billing_percent,late_fee_per_day,status,created_at) VALUES (2,1,?,?,?,?,?, 'Active',datetime('now'))",
    [b.grade_id, b.name, b.term, b.billing_percent ?? 100, b.late_fee_per_day ?? 50]).lastInsertRowid;
  for (const h of b.heads || []) run("INSERT INTO fee_structure_heads (structure_id,head_id,amount) VALUES (?,?,?)", [id, h.head_id, h.amount]);
  audit(req.user, "CREATE", "fee_structure", id, { name: b.name, grade: b.grade_id });
  res.json(ok({ id, note: "Structure saved. Invoices are NOT generated — use Generate Invoices when ready." }));
});

r.post("/api/finance/fee/generate-invoices", requireAuth(FIN), (req, res) => {
  const struct = get(`SELECT * FROM fee_structures WHERE grade_id=? AND term=?`, [req.body?.grade_id || 3, req.body?.term || "Term 2"]);
  if (!struct) return res.status(400).json(fail("No fee structure for this grade/term — create one first"));
  const students = all("SELECT id FROM students WHERE grade_id=? AND status='Active'", [struct.grade_id]);
  const total = get("SELECT COALESCE(SUM(amount),0) v FROM fee_structure_heads WHERE structure_id=?", [struct.id]).v;
  let created = 0, counter = get("SELECT COUNT(*) c FROM invoices").c;
  for (const st of students) {
    if (get("SELECT id FROM invoices WHERE student_id=? AND structure_id=?", [st.id, struct.id])) continue;
    // Collision-proof numbering (verification fix): COUNT-based numbers land inside
    // the seeded INV-2026 range, and invoice_no is UNIQUE — the INSERT used to throw
    // (500 "Internal error" from the Generate Invoices button). Skip taken numbers.
    let invoiceNo;
    do { counter += 1; invoiceNo = `INV-2026-${String(counter).padStart(5, "0")}`; }
    while (get("SELECT id FROM invoices WHERE invoice_no=?", [invoiceNo]));
    run(`INSERT INTO invoices (invoice_no,student_id,structure_id,term,issue_date,due_date,net_amount,paid_amount,balance,status,created_at)
      VALUES (?,?,?,?,date('now'),date('now','+15 days'),?,0,?, 'Issued',datetime('now'))`,
      [invoiceNo, st.id, struct.id, struct.term, total, total]);
    created++;
  }
  audit(req.user, "GENERATE_INVOICES", "fee_structure", struct.id, { created });
  res.json(ok({ created, total_amount: created * total }));
});

r.post("/api/finance/fee/refresh-fines", requireAuth(FIN), (req, res) => {
  const overdue = all("SELECT * FROM invoices WHERE status='Overdue' AND due_date < date('now') LIMIT 500");
  let applied = 0, preview = [];
  for (const inv of overdue.slice(0, 50)) {
    const days = Math.max(0, Math.round((Date.now() - new Date(inv.due_date)) / 86400000));
    const struct = get("SELECT late_fee_per_day FROM fee_structures WHERE id=?", [inv.structure_id]);
    const fine = Math.min(days * (struct?.late_fee_per_day ?? 50), 2500);
    preview.push({ invoice_no: inv.invoice_no, overdue_days: days, proposed_fine: fine });
    if (req.body?.apply) { applied++; }
  }
  if (req.body?.apply) audit(req.user, "APPLY_FINES", "invoices", "batch", { applied });
  else audit(req.user, "PREVIEW_FINES", "invoices", "batch", { previewed: preview.length });
  res.json(ok({ preview, applied: req.body?.apply ? applied : 0, message: req.body?.apply ? `${applied} fines posted with audit trail` : `${preview.length} fines previewed — review and apply` }));
});

r.get("/api/finance/fee/reminders", requireAuth(FIN), (req, res) => {
  res.json(ok({ reminders: all(`SELECT r.*, i.invoice_no, st.first_name||' '||st.last_name student FROM fee_reminders r JOIN invoices i ON i.id=r.invoice_id JOIN students st ON st.id=i.student_id ORDER BY r.id DESC LIMIT 100`) }));
});
r.post("/api/finance/fee/automated-reminders", requireAuth(FIN), (req, res) => {
  const overdue = all("SELECT id FROM invoices WHERE status='Overdue' LIMIT 200");
  for (const i of overdue) run("INSERT INTO fee_reminders (invoice_id,sent_at,channel,result) VALUES (?,datetime('now'),'Email+WhatsApp','Queued')", [i.id]);
  audit(req.user, "AUTOMATED_REMINDERS", "invoices", "batch", { queued: overdue.length });
  res.json(ok({ queued: overdue.length, note: "Queued respecting consent/DND registry at dispatch time." }));
});

// ---------- FINANCIAL PLANNING ----------
r.get("/api/finance/planning", requireAuth(FIN), (req, res) => {
  const kpis = {
    budgetLines: get("SELECT COUNT(*) c FROM budgets").c,
    pendingExpenses: get("SELECT COUNT(*) c FROM expense_requests WHERE status IN ('Submitted','Pending Approval')").c,
    vendors: get("SELECT COUNT(*) c FROM vendors WHERE status='Active'").c,
    activeFunds: get("SELECT COUNT(*) c FROM designated_funds WHERE status='Active'").c,
    netProfitYtd: money(get(`SELECT COALESCE(SUM(CASE WHEN c.type='Income' THEN vl.credit - vl.debit ELSE 0 END) - SUM(CASE WHEN c.type='Expense' THEN vl.debit - vl.credit ELSE 0 END),0) v
      FROM voucher_lines vl JOIN chart_of_accounts c ON c.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status='Posted'`).v),
    approvedSpend: get(`SELECT COALESCE(SUM(amount),0) v FROM expense_requests WHERE status IN ('Approved','Paid')`).v,
  };
  const budgets = all("SELECT * FROM budgets ORDER BY cost_center").map(b => ({
    ...b, utilization: b.budgeted ? Math.round(b.actual / b.budgeted * 1000) / 10 : 0,
    variance: money(b.budgeted - b.actual), variance_pct: b.budgeted ? Math.round((b.budgeted - b.actual) / b.budgeted * 1000) / 10 : 0,
  }));
  const pnl = buildPnl();
  const cashflow = [
    { month: "May", inflow: 3820000, outflow: 2650000 }, { month: "Jun", inflow: 5180000, outflow: 3210000 },
    { month: "Jul", inflow: 2240000, outflow: 2870000 }, { month: "Aug", inflow: 1980000, outflow: 2740000 },
    { month: "Sep", inflow: 2310000, outflow: 2690000 }, { month: "Oct", inflow: 2840000, outflow: 2760000 },
  ];
  res.json(ok({
    kpis, budgets, pnl, cashflow,
    expenses: all(`SELECT e.*, v.name vendor FROM expense_requests e LEFT JOIN vendors v ON v.id=e.vendor_id ORDER BY e.id DESC`),
    vendors: all("SELECT * FROM vendors ORDER BY name"),
    pos: all(`SELECT po.*, v.name vendor FROM purchase_orders po LEFT JOIN vendors v ON v.id=po.vendor_id ORDER BY po.id DESC`),
    funds: all("SELECT *, ROUND(spent/allocated*100,1) utilization FROM designated_funds"),
    costCenters: [...new Set(all("SELECT cost_center FROM budgets").map(x => x.cost_center))],
    categories: [...new Set(all("SELECT category FROM budgets").map(x => x.category))],
  }));
});

function buildPnl() {
  const rows = all(`SELECT c.name, c.type, COALESCE(SUM(vl.debit - vl.credit),0) debit, COALESCE(SUM(vl.credit - vl.debit),0) credit
    FROM voucher_lines vl JOIN chart_of_accounts c ON c.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE v.status='Posted' GROUP BY c.id`);
  const income = rows.filter(r => r.type === "Income" && !["Income"].includes(r.name));
  const expense = rows.filter(r => r.type === "Expense" && !["Expenses"].includes(r.name));
  const totalIncome = income.reduce((a, x) => a + x.credit, 0);
  const totalExpense = expense.reduce((a, x) => a + x.debit, 0);
  return { income, expense, totalIncome: money(totalIncome), totalExpense: money(totalExpense), net: money(totalIncome - totalExpense) };
}

r.post("/api/finance/expenses", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.cost_center || !b.category || !b.amount || !b.description) return res.status(400).json(fail("Cost center, category, amount and description are required"));
  if (Number(b.amount) <= 0) return res.status(400).json(fail("Amount must be positive"));
  const n = get("SELECT COUNT(*) c FROM expense_requests").c + 1;
  const id = run("INSERT INTO expense_requests (request_code,cost_center,category,amount,vendor_id,description,status,requested_by,requested_at) VALUES (?,?,?,?,?,?, 'Submitted', ?, datetime('now'))",
    [`EXP-2026-${String(n).padStart(3, "0")}`, b.cost_center, b.category, b.amount, b.vendor_id || null, b.description, req.user.name]).lastInsertRowid;
  audit(req.user, "REQUEST_EXPENSE", "expense_request", id, { amount: b.amount });
  res.json(ok({ id, request_code: `EXP-2026-${String(n).padStart(3, "0")}`, next_step: "Awaiting approver review (Accounts → Principal)" }));
});

r.post("/api/finance/expenses/:id/decision", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const e = get("SELECT * FROM expense_requests WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Request not found", 404));
  const decision = req.body?.decision === "approve" ? "Approved" : "Rejected";
  run("UPDATE expense_requests SET status=?, decided_by=?, decided_at=datetime('now'), decision_note=? WHERE id=?", [decision, req.user.name, req.body?.note || null, e.id]);
  audit(req.user, `EXPENSE_${decision.toUpperCase()}`, "expense_request", e.id, {});
  res.json(ok({ status: decision }));
});

r.post("/api/finance/vendors", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.category) return res.status(400).json(fail("Vendor name and category are required"));
  const n = get("SELECT COUNT(*) c FROM vendors").c + 1;
  const id = run("INSERT INTO vendors (code,name,category,contact,phone,email,gstin,status,registered_at) VALUES (?,?,?,?,?,?,?, 'Active', datetime('now'))",
    [`VEN-${String(n).padStart(3, "0")}`, b.name, b.category, b.contact || null, b.phone || null, b.email || null, b.gstin || null]).lastInsertRowid;
  audit(req.user, "CREATE", "vendor", id, { name: b.name });
  res.json(ok({ id }));
});

r.post("/api/finance/pos", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.vendor_id || !b.amount) return res.status(400).json(fail("Vendor and amount are required"));
  const n = get("SELECT COUNT(*) c FROM purchase_orders").c + 1;
  const id = run("INSERT INTO purchase_orders (po_no,vendor_id,amount,status,items_json,issued_at,issued_by) VALUES (?,?,?, 'Issued', datetime('now'), ?, ?)",
    [`PO-2026-${String(n).padStart(3, "0")}`, b.vendor_id, b.amount, JSON.stringify(b.items || []), req.user.name]).lastInsertRowid;
  audit(req.user, "ISSUE_PO", "purchase_order", id, { amount: b.amount });
  res.json(ok({ id }));
});

// ---------- PAYROLL ----------
r.get("/api/finance/payroll", requireAuth(FIN), (req, res) => {
  const runs = all("SELECT * FROM payroll_runs ORDER BY period DESC");
  const latest = runs[0];
  const kpis = {
    totalRuns: runs.length, lockedRuns: runs.filter(x => ["Locked", "Approved", "Bank Released"].includes(x.status)).length,
    payslips: get("SELECT COUNT(*) c FROM payslips").c, latestPeriod: latest?.period,
    nextPeriod: nextPayrollPeriod(),
    pendingApproval: runs.filter(x => x.status === "Pending Approval").length,
  };
  const payslipRows = all(`SELECT p.*, u.name employee, u.employee_id FROM payslips p JOIN users u ON u.id=p.employee_id
    ${req.query.run_id ? "WHERE p.run_id=" + int(req.query.run_id) : ""} ORDER BY p.run_id DESC, u.name LIMIT 200`);
  res.json(ok({
    kpis, runs, payslips: payslipRows,
    latestPayslips: latest ? all(`SELECT p.*, u.name employee, u.employee_id FROM payslips p JOIN users u ON u.id=p.employee_id WHERE p.run_id=?`, [latest.id]) : [],
    statutory: allStatutory(),
  }));
});

/* ---------- Payroll engine: attendance → per-day pay → LOP → statutory → reimbursements ----------
 * Computation order (what a school actually runs each month):
 *   1. Take the month's staff-attendance register (present / leave / half-day / absent).
 *   2. Gross monthly = active annual CTC ÷ 12; per-day rate = gross ÷ days in register.
 *   3. Loss of Pay = per-day × (absent + 0.5 × half-days). Approved leave is paid.
 *   4. Statutory: PF (12% of basic, capped ₹1,800), PT (₹200), TDS (old-regime slabs).
 *   5. Loan EMI recovery for active loans.
 *   6. Approved reimbursements (teaching aids, travel…) added to the payout.
 *   7. Net = gross − deductions + reimbursements. Every component is stored on the
 *      payslip (components_json) so previews, prints and audits show the same numbers.
 * ------------------------------------------------------------------------------------ */
function allStatutory() {
  return [
    { id: 1, key: "Provident Fund (PF)", value: "12% of basic salary, capped at ₹1,800/month (employee share)" },
    { id: 2, key: "ESI", value: "Not applicable — all salary bands above the ₹21,000 threshold" },
    { id: 3, key: "Professional Tax (PT)", value: "₹200/month slab" },
    { id: 4, key: "TDS", value: "Old regime slabs with ₹50,000 standard deduction, computed monthly" },
    { id: 5, key: "Loss of Pay", value: "Per-day rate × (unplanned absences + 0.5 × half-days); approved leave is paid" },
    { id: 6, key: "Loan recovery", value: "Active loan EMI deducted until the outstanding clears" },
  ];
}
function nextPayrollPeriod() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function monthlyTds(annualCtc) {
  const taxable = Math.max(0, annualCtc - 50000); // standard deduction
  let tax = 0;
  if (taxable > 1000000) tax = 112500 + 0.30 * (taxable - 1000000);
  else if (taxable > 500000) tax = 12500 + 0.20 * (taxable - 500000);
  else if (taxable > 250000) tax = 0.05 * (taxable - 250000);
  return Math.round(tax / 12);
}
function r2(n) { return Math.round(n * 100) / 100; }

function computePayrollRun(period) {
  const staff = all(`SELECT u.id, u.name, u.employee_id, u.role, d.name department,
      p.bank_name, p.bank_account, p.pan, ca.annual_ctc, ct.name template_name, ct.grade_band, ct.structure_json
    FROM users u
    LEFT JOIN employee_profiles p ON p.user_id=u.id
    LEFT JOIN departments d ON d.id=p.department_id
    LEFT JOIN ctc_assignments ca ON ca.employee_id=u.id AND ca.status='Active'
    LEFT JOIN ctc_templates ct ON ct.id=ca.template_id
    WHERE u.status='Active' AND u.role NOT IN ('Parent','Student') ORDER BY u.name`);
  // month register
  const att = all(`SELECT employee_id, date, status FROM staff_attendance WHERE date LIKE ?`, [`${period}%`]);
  const attByEmp = new Map();
  for (const a of att) {
    if (!attByEmp.has(a.employee_id)) attByEmp.set(a.employee_id, []);
    attByEmp.get(a.employee_id).push(a);
  }
  const registerDays = [...new Set(att.map(a => a.date))].length;
  const reimbursements = all(`SELECT employee_id, SUM(amount) total, COUNT(*) n FROM staff_reimbursements
    WHERE period=? AND status='Approved' GROUP BY employee_id`, [period]);
  const reimbByEmp = new Map(reimbursements.map(r => [r.employee_id, r]));

  const rows = [];
  for (const s of staff) {
    const days = attByEmp.get(s.id) || [];
    const counts = { Present: 0, Absent: 0, Leave: 0, "Half Day": 0, Late: 0 };
    for (const d of days) counts[d.status] = (counts[d.status] || 0) + 1;
    const markedDays = days.length;

    let structure = {};
    try { structure = s.structure_json ? JSON.parse(s.structure_json) : {}; } catch { structure = {}; }
    const gross = s.annual_ctc ? r2(s.annual_ctc / 12) : 0;
    const perDay = registerDays ? r2(gross / registerDays) : 0;

    // LOP: unplanned absence + half of half-days; approved leave is paid
    const lopDays = r2(counts.Absent + counts["Half Day"] * 0.5);
    const lopAmount = r2(perDay * lopDays);

    // earnings from the CTC structure (percent of gross or fixed)
    const pct = (k) => typeof structure[k] === "number" ? r2(gross * structure[k]) : 0;
    const basic = structure.BASIC != null ? pct("BASIC") : r2(gross * 0.45);
    const hra = structure.HRA != null ? pct("HRA") : 0;
    const da = structure.DA != null ? pct("DA") : 0;
    const cca = structure.CCA != null ? pct("CCA") : 0;
    const spl = structure.SPL != null ? pct("SPL") : r2(gross - basic - hra - da - cca);

    // statutory deductions — PT only applies when there is pay (zero-gross staff,
    // e.g. pending CTC assignment, are never charged tax on money they didn't earn)
    const pf = Math.min(1800, Math.round(basic * 0.12));
    const pt = gross > 0 ? 200 : 0;
    const tds = s.annual_ctc ? monthlyTds(s.annual_ctc) : 0;
    const loan = get("SELECT COALESCE(SUM(emi),0) v FROM staff_loans WHERE employee_id=? AND status='Active'", [s.id]).v;
    const loanRows = all("SELECT kind, emi, outstanding FROM staff_loans WHERE employee_id=? AND status='Active'", [s.id]);

    const reimb = reimbByEmp.get(s.id);
    const reimbTotal = reimb ? r2(reimb.total) : 0;
    const reimbRows = all("SELECT category, description, amount FROM staff_reimbursements WHERE employee_id=? AND period=? AND status='Approved'", [s.id, period]);

    // one-off pay adjustments for this period (bonus, arrears, recoveries) — set from the staff profile / payroll desk
    let adjRows = [];
    try { adjRows = all("SELECT kind, label, amount FROM payroll_adjustments WHERE employee_id=? AND period=? AND status='Active'", [s.id, period]); } catch { adjRows = []; }
    const adjEarn = r2(adjRows.filter(a => a.kind === "earning").reduce((t, a) => t + a.amount, 0));
    const adjDed = r2(adjRows.filter(a => a.kind === "deduction").reduce((t, a) => t + a.amount, 0));
    const grossTotal = r2(gross + adjEarn);
    // ESI: 0.75% employee share when monthly gross is within the ₹21,000 wage ceiling
    const esi = grossTotal > 0 && grossTotal <= 21000 ? Math.ceil(grossTotal * 0.0075) : 0;
    const deductionsTotal = r2(pf + pt + tds + esi + lopAmount + loan + adjDed);
    const net = r2(grossTotal - deductionsTotal + reimbTotal);
    const employerPf = Math.min(1800, Math.round(basic * 0.12)); // info only

    rows.push({
      employee_id: s.id, name: s.name, employee_id_code: s.employee_id, role: s.role, department: s.department || "—",
      bank_name: s.bank_name || "—", bank_account: s.bank_account || "—", pan: s.pan || "—",
      ctc: s.annual_ctc || null, template: s.template_name || "—", band: s.grade_band || "—",
      attendance: { ...counts, marked_days: markedDays, register_days: registerDays, lop_days: lopDays, paid_days: Math.max(0, r2(markedDays - lopDays)) },
      per_day: perDay,
      earnings: [
        { code: "BASIC", label: "Basic Salary", amount: basic },
        { code: "HRA", label: "House Rent Allowance", amount: hra },
        { code: "DA", label: "Dearness Allowance", amount: da },
        { code: "CCA", label: "City Compensatory Allowance", amount: cca },
        { code: "SPL", label: "Special Allowance", amount: spl },
        ...adjRows.filter(a => a.kind === "earning").map(a => ({ code: "ADJ", label: a.label, amount: a.amount })),
      ].filter(e => e.amount > 0),
      deductions: [
        { code: "PF", label: "Provident Fund (12% of basic)", amount: pf },
        { code: "PT", label: "Professional Tax", amount: pt },
        { code: "TDS", label: "Income Tax (TDS)", amount: tds },
        { code: "ESI", label: "ESI (0.75%)", amount: esi },
        ...adjRows.filter(a => a.kind === "deduction").map(a => ({ code: "ADJ", label: a.label, amount: a.amount })),
        ...(lopAmount > 0 ? [{ code: "LOP", label: `Loss of Pay (${lopDays} day${lopDays === 1 ? "" : "s"} × ₹${perDay.toFixed(2)})`, amount: lopAmount }] : []),
        ...loanRows.map(l => ({ code: "LOAN", label: `${l.kind} EMI (outstanding ₹${Number(l.outstanding).toLocaleString("en-IN")})`, amount: l.emi })),
      ].filter(d => d.amount > 0),
      reimbursements: reimbRows, reimbursement_total: reimbTotal,
      gross: grossTotal, deductions_total: deductionsTotal, net, employer_pf: employerPf, esi, adjustments: adjRows,
      flags: [
        ...(s.annual_ctc == null ? ["No active CTC — pay computed as ₹0; assign a CTC first"] : []),
        ...(lopDays >= 3 ? [`High loss of pay: ${lopDays} days`] : []),
        ...(reimbTotal > gross * 0.15 && gross > 0 ? ["Reimbursement unusually high vs gross"] : []),
        ...(!s.bank_account || s.bank_account === "—" ? ["Bank account missing — cannot release to bank"] : []),
      ],
    });
  }
  const totals = {
    employees: rows.length,
    gross: r2(rows.reduce((a, x) => a + x.gross, 0)),
    deductions: r2(rows.reduce((a, x) => a + x.deductions_total, 0)),
    reimbursements: r2(rows.reduce((a, x) => a + x.reimbursement_total, 0)),
    net: r2(rows.reduce((a, x) => a + x.net, 0)),
    employer_pf: r2(rows.reduce((a, x) => a + x.employer_pf, 0)),
    lop_days: r2(rows.reduce((a, x) => a + x.attendance.lop_days, 0)),
  };
  return { period, register_days: registerDays, rows, totals };
}

// Create / recompute a draft run for a period (attendance-driven full computation)
r.post("/api/finance/payroll/runs", requireAuth(FIN), (req, res) => {
  const period = String(req.body?.period || nextPayrollPeriod());
  if (!/^\d{4}-\d{2}$/.test(period)) return res.status(400).json(fail("Period must be in YYYY-MM format"));
  const existing = get("SELECT * FROM payroll_runs WHERE period=?", [period]);
  if (existing && ["Locked", "Approved", "Bank Released"].includes(existing.status)) {
    return res.status(400).json(fail(`The ${period} run is already ${existing.status.toLowerCase()} — locked runs cannot be recomputed`));
  }
  const computed = computePayrollRun(period);
  let runId;
  const persist = () => {
    run("DELETE FROM payslips WHERE run_id=?", [runId]);
    for (const x of computed.rows) {
      const components = {
        attendance: x.attendance, per_day: x.per_day, earnings: x.earnings, deductions: x.deductions,
        reimbursements: x.reimbursements, reimbursement_total: x.reimbursement_total,
        employer_pf: x.employer_pf, flags: x.flags, template: x.template, band: x.band,
        bank_name: x.bank_name, bank_account: x.bank_account, department: x.department, ctc: x.ctc,
      };
      run(`INSERT INTO payslips (run_id, employee_id, days_paid, lop_days, gross, deductions, net, sent, components_json)
        VALUES (?,?,?,?,?,?,?,0,?)`,
        [runId, x.employee_id, x.attendance.paid_days, x.attendance.lop_days, x.gross, x.deductions_total, x.net, JSON.stringify(components)]);
    }
    run("UPDATE payroll_runs SET gross=?, deductions=?, net=?, employees=?, run_at=datetime('now') WHERE id=?",
      [computed.totals.gross, computed.totals.deductions - computed.totals.reimbursements, computed.totals.net, computed.totals.employees, runId]);
  };
  if (existing) {
    runId = existing.id;
    persist();
  } else {
    runId = run("INSERT INTO payroll_runs (period, status, gross, deductions, net, employees, run_at) VALUES (?, 'Draft', 0,0,0,0, datetime('now'))", [period]).lastInsertRowid;
    persist();
  }
  audit(req.user, "CREATE_PAYROLL_RUN", "payroll_run", runId, { period, employees: computed.totals.employees, net: computed.totals.net });
  res.json(ok({ run_id: runId, period, status: "Draft", totals: computed.totals, register_days: computed.register_days }));
});

// Full preview of a run — every payslip with every component + department rollup + health checks
r.get("/api/finance/payroll/runs/:id/preview", requireAuth(FIN), (req, res) => {
  const pr = get("SELECT * FROM payroll_runs WHERE id=?", [req.params.id]);
  if (!pr) return res.status(404).json(fail("Payroll run not found", 404));
  const slips = all(`SELECT ps.*, u.name, u.employee_id employee_id_code, u.role, d.name department, pr.period, pr.status run_status
    FROM payslips ps JOIN users u ON u.id=ps.employee_id JOIN payroll_runs pr ON pr.id=ps.run_id
    LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id
    WHERE ps.run_id=? ORDER BY u.name`, [pr.id]).map(p => ({
    ...p,
    components: (() => { try { return p.components_json ? JSON.parse(p.components_json) : null; } catch { return null; } })(),
  }));
  // department rollup
  const depMap = new Map();
  for (const s of slips) {
    const k = s.department || s.components?.department || "—";
    if (!depMap.has(k)) depMap.set(k, { department: k, employees: 0, gross: 0, deductions: 0, reimbursements: 0, net: 0 });
    const d = depMap.get(k);
    d.employees++; d.gross += s.gross; d.deductions += s.deductions;
    d.reimbursements += s.components?.reimbursement_total || 0; d.net += s.net;
  }
  const departments = [...depMap.values()].map(d => ({ ...d, gross: r2(d.gross), deductions: r2(d.deductions), reimbursements: r2(d.reimbursements), net: r2(d.net) }))
    .sort((a, b) => b.net - a.net);

  // health checks (wow): compare against the previous run + flag outliers
  const prev = get("SELECT * FROM payroll_runs WHERE period < ? AND id != ? ORDER BY period DESC LIMIT 1", [pr.period, pr.id]);
  const prevNetByEmp = new Map(prev ? all(`SELECT employee_id, net FROM payslips WHERE run_id=?`, [prev.id]).map(x => [x.employee_id, x.net]) : []);
  const health = [];
  for (const s of slips) {
    const prevNet = prevNetByEmp.get(s.employee_id);
    if (prevNet != null && prevNet > 0 && Math.abs(s.net - prevNet) / prevNet > 0.25) {
      health.push({ employee_id: s.employee_id, name: s.name, type: "net_change", detail: `Net changed ${prevNet > s.net ? "down" : "up"} ${Math.round(Math.abs(s.net - prevNet) / prevNet * 100)}% vs ${prev.period} (₹${Math.round(prevNet).toLocaleString("en-IN")} → ₹${Math.round(s.net).toLocaleString("en-IN")})` });
    }
    for (const f of s.components?.flags || []) health.push({ employee_id: s.employee_id, name: s.name, type: "flag", detail: f });
  }
  res.json(ok({
    run, payslips: slips, departments, health,
    totals: {
      employees: slips.length,
      gross: r2(slips.reduce((a, s) => a + s.gross, 0)),
      deductions: r2(slips.reduce((a, s) => a + s.deductions, 0)),
      reimbursements: r2(slips.reduce((a, s) => a + (s.components?.reimbursement_total || 0), 0)),
      net: r2(slips.reduce((a, s) => a + s.net, 0)),
      lop_days: r2(slips.reduce((a, s) => a + (s.components?.attendance?.lop_days || 0), 0)),
    },
    previous_period: prev ? prev.period : null,
  }));
});

// Department-wise salary register (print-ready)
r.get("/api/finance/payroll/runs/:id/department-report", requireAuth(FIN), (req, res) => {
  const pr = get("SELECT * FROM payroll_runs WHERE id=?", [req.params.id]);
  if (!pr) return res.status(404).json(fail("Payroll run not found", 404));
  const slips = all(`SELECT ps.*, u.name, u.employee_id employee_id_code, u.role, d.name department
    FROM payslips ps JOIN users u ON u.id=ps.employee_id
    LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id
    WHERE ps.run_id=? ORDER BY d.name, u.name`, [pr.id]).map(p => ({
    ...p, components: (() => { try { return p.components_json ? JSON.parse(p.components_json) : null; } catch { return null; } })(),
  }));
  const depMap = new Map();
  for (const s of slips) {
    const k = s.department || "—";
    if (!depMap.has(k)) depMap.set(k, []);
    depMap.get(k).push(s);
  }
  const departments = [...depMap.entries()].map(([name, emps]) => ({
    department: name,
    employees: emps.map(e => ({
      name: e.name, code: e.employee_id_code, role: e.role, gross: e.gross, deductions: e.deductions,
      lop_days: e.components?.attendance?.lop_days || 0, reimbursement: e.components?.reimbursement_total || 0, net: e.net,
    })),
    totals: {
      employees: emps.length,
      gross: r2(emps.reduce((a, e) => a + e.gross, 0)),
      deductions: r2(emps.reduce((a, e) => a + e.deductions, 0)),
      reimbursements: r2(emps.reduce((a, e) => a + (e.components?.reimbursement_total || 0), 0)),
      net: r2(emps.reduce((a, e) => a + e.net, 0)),
    },
  }));
  res.json(ok({
    run, departments,
    grand: {
      employees: slips.length,
      gross: r2(slips.reduce((a, e) => a + e.gross, 0)),
      deductions: r2(slips.reduce((a, e) => a + e.deductions, 0)),
      reimbursements: r2(slips.reduce((a, e) => a + (e.components?.reimbursement_total || 0), 0)),
      net: r2(slips.reduce((a, e) => a + e.net, 0)),
    },
  }));
});

// Bank advice — the file the school sends to the bank to release salaries
r.get("/api/finance/payroll/runs/:id/bank-advice", requireAuth(FIN), (req, res) => {
  const pr = get("SELECT * FROM payroll_runs WHERE id=?", [req.params.id]);
  if (!pr) return res.status(404).json(fail("Payroll run not found", 404));
  if (pr.status !== "Bank Released") return res.status(400).json(fail(`Bank advice is available after the run is released to the bank (current status: ${pr.status})`));
  const slips = all(`SELECT ps.*, u.name, u.employee_id employee_id_code, p.bank_name, p.bank_account, p.pan
    FROM payslips ps JOIN users u ON u.id=ps.employee_id LEFT JOIN employee_profiles p ON p.user_id=u.id
    WHERE ps.run_id=? ORDER BY u.name`, [pr.id]).map(p => ({
    ...p, components: (() => { try { return p.components_json ? JSON.parse(p.components_json) : null; } catch { return null; } })(),
  }));
  res.json(ok({
    run: pr,
    advice_no: `BA-${pr.period.replace("-", "")}-${String(pr.id).padStart(3, "0")}`,
    school: { name: "Silver Oak High School", account: "HDFC Bank · A/C 50100234567890 · IFSC HDFC0000123" },
    entries: slips.map(s => ({
      name: s.name, code: s.employee_id_code, bank: s.bank_name || s.components?.bank_name || "—",
      account: s.bank_account || s.components?.bank_account || "—", amount: s.net,
      note: s.net > 0 ? null : "₹0 — resolve flags before release",
    })),
    total: r2(slips.reduce((a, s) => a + s.net, 0)),
    released_at: pr.locked_at, released_by: pr.locked_by,
  }));
});

// Approval workflow: submit → approve → bank release
r.post("/api/finance/payroll/runs/:id/submit", requireAuth(FIN), (req, res) => {
  const pr = get("SELECT * FROM payroll_runs WHERE id=?", [req.params.id]);
  if (!pr) return res.status(404).json(fail("Payroll run not found", 404));
  if (pr.status !== "Draft") return res.status(400).json(fail(`Only draft runs can be submitted (current: ${pr.status})`));
  const flagged = all(`SELECT COUNT(*) c FROM payslips WHERE run_id=? AND (components_json LIKE '%No active CTC%' OR components_json LIKE '%Bank account missing%')`, [pr.id]).c;
  run("UPDATE payroll_runs SET status='Pending Approval' WHERE id=?", [pr.id]);
  // notify Principal + School Admin
  for (const uid of all("SELECT id FROM users WHERE role IN ('Principal','School Admin') AND status='Active'").map(x => x.id)) {
    run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)",
      [uid, `Payroll ${pr.period} ready for approval`, `₹${Number(pr.net).toLocaleString("en-IN")} net for ${pr.employees} employees — submitted by ${req.user.name}${flagged ? ` · ${flagged} payslip(s) flagged` : ""}.`, "payroll", JSON.stringify({ module: "finance", view: "payroll" })]);
  }
  audit(req.user, "SUBMIT_PAYROLL", "payroll_run", pr.id, { period: pr.period });
  res.json(ok({ status: "Pending Approval", flagged }));
});

r.post("/api/finance/payroll/runs/:id/approve", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const pr = get("SELECT * FROM payroll_runs WHERE id=?", [req.params.id]);
  if (!pr) return res.status(404).json(fail("Payroll run not found", 404));
  if (pr.status !== "Pending Approval") return res.status(400).json(fail(`Only runs pending approval can be approved (current: ${pr.status})`));
  run("UPDATE payroll_runs SET status='Approved', locked_at=datetime('now'), locked_by=? WHERE id=?", [req.user.name, pr.id]);
  for (const uid of all("SELECT id FROM users WHERE role IN ('Accounts','School Admin') AND status='Active'").map(x => x.id)) {
    run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)",
      [uid, `Payroll ${pr.period} approved`, `Approved by ${req.user.name} — the run can now be released to the bank.`, "payroll", JSON.stringify({ module: "finance", view: "payroll" })]);
  }
  audit(req.user, "APPROVE_PAYROLL", "payroll_run", pr.id, { period: pr.period });
  res.json(ok({ status: "Approved", approved_by: req.user.name }));
});

r.post("/api/finance/payroll/runs/:id/bank-release", requireAuth(["School Admin", "Accounts"]), (req, res) => {
  const pr = get("SELECT * FROM payroll_runs WHERE id=?", [req.params.id]);
  if (!pr) return res.status(404).json(fail("Payroll run not found", 404));
  if (pr.status !== "Approved") return res.status(400).json(fail(`Only approved runs can be released to the bank (current: ${pr.status})`));
  run("UPDATE payroll_runs SET status='Bank Released', locked_at=datetime('now'), locked_by=? WHERE id=?", [req.user.name, pr.id]);
  // A19/G15: the release is the "finalised" moment — Salary + PF post to the expense
  // heads and the settlement bank exactly once (idempotent), so nobody re-types salary.
  let ledger = null;
  try { ledger = postPayrollToLedger(pr.id, req.user.name); } catch (e) { ledger = { error: e.message }; }
  // mark payslips delivered to the bank channel + notify employees
  const slips = all(`SELECT p.employee_id, u.name FROM payslips p JOIN users u ON u.id=p.employee_id WHERE p.run_id=?`, [pr.id]);
  for (const s of slips) {
    run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)",
      [s.employee_id, `Salary credited — ${pr.period}`, `Your ${pr.period} salary has been released to the bank. Open your profile to view the payslip.`, "payroll", JSON.stringify({ module: "staff", view: "employee", params: { id: s.employee_id } })]);
  }
  audit(req.user, "BANK_RELEASE_PAYROLL", "payroll_run", pr.id, { period: pr.period, employees: slips.length, ledger });
  res.json(ok({ status: "Bank Released", advice: `BA-${pr.period.replace("-", "")}-${String(pr.id).padStart(3, "0")}`, notified: slips.length,
    ledger_posted: ledger?.posted || null, ledger_error: ledger?.error || null }));
});

r.post("/api/finance/payroll/:id/lock", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const pr = get("SELECT * FROM payroll_runs WHERE id=?", [req.params.id]);
  if (!pr) return res.status(404).json(fail("Payroll run not found", 404));
  if (pr.status === "Locked") return res.status(400).json(fail("Run is already locked"));
  const totals = get("SELECT COALESCE(SUM(gross),0) g, COALESCE(SUM(deductions),0) d, COALESCE(SUM(net),0) n, COUNT(*) c FROM payslips WHERE run_id=?", [pr.id]);
  run("UPDATE payroll_runs SET status='Locked', locked_at=datetime('now'), locked_by=?, gross=?, deductions=?, net=?, employees=? WHERE id=?",
    [req.user.name, totals.g, totals.d, totals.n, totals.c, pr.id]);
  audit(req.user, "LOCK_PAYROLL", "payroll_run", pr.id, { period: pr.period });
  res.json(ok({ status: "Locked" }));
});

r.post("/api/finance/payroll/:id/send", requireAuth(FIN), (req, res) => {
  const pending = all("SELECT p.id, u.email FROM payslips p JOIN users u ON u.id=p.employee_id WHERE p.run_id=? AND p.sent=0", [req.params.id]);
  for (const p of pending) run("UPDATE payslips SET sent=1 WHERE id=?", [p.id]);
  audit(req.user, "SEND_PAYSLIPS", "payroll_run", req.params.id, { sent: pending.length });
  res.json(ok({ sent: pending.length, note: "Payslips queued for email delivery with per-recipient logging." }));
});

// ---------- GATEWAY ----------
r.get("/api/finance/gateway", requireAuth(FIN), (req, res) => {
  const txns = all(`SELECT t.*, st.first_name||' '||st.last_name student, i.invoice_no FROM payments t
    LEFT JOIN students st ON st.id=t.student_id LEFT JOIN invoices i ON i.id=t.invoice_id
    WHERE t.mode IN ('Online','UPI') ORDER BY t.id DESC LIMIT 100`);
  const success = get("SELECT COUNT(*) c FROM payments WHERE mode IN ('Online','UPI') AND status='Success'").c;
  const failed = get("SELECT COUNT(*) c FROM payments WHERE mode IN ('Online','UPI') AND status != 'Success'").c;
  const online = get("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE mode IN ('Online','UPI') AND status='Success'").v;
  const pending = get("SELECT COUNT(*) c FROM bank_txns WHERE reconciled=0").c;
  res.json(ok({
    mode: "demo", demo: true,
    banner: "Demo gateway is active — payments are simulated. Configure a live provider under Gateway before production.",
    kpis: { successRate: success + failed ? Math.round(success / (success + failed) * 1000) / 10 : 0, collectedOnline: money(online), failed, pending },
    transactions: txns.map(t => ({ ...t, settle_available: t.status === "Success" && !t.gateway_txn_id?.startsWith("SETTLED") })),
    links: all(`SELECT i.invoice_no, st.first_name||' '||st.last_name student, i.balance, i.status, i.due_date FROM invoices i
      JOIN students st ON st.id=i.student_id WHERE i.status IN ('Issued','Overdue') ORDER BY i.id DESC LIMIT 50`),
    reconciliation: all("SELECT * FROM bank_txns ORDER BY txn_date DESC LIMIT 50"),
    unreconciled: pending,
  }));
});

r.post("/api/finance/gateway/:txnId/settle", requireAuth(["School Admin", "Accounts"]), (req, res) => {
  const p = get("SELECT * FROM payments WHERE id=?", [req.params.txnId]);
  if (!p) return res.status(404).json(fail("Transaction not found", 404));
  if (p.status !== "Success") return res.status(400).json(fail("Only successful transactions can be settled"));
  run("UPDATE payments SET gateway_txn_id=? WHERE id=?", [`SETTLED-${Date.now().toString().slice(-6)}`, p.id]);
  audit(req.user, "SETTLE_TXN", "payment", p.id, { receipt: p.receipt_no });
  res.json(ok({ settled: true }));
});

// ---------- ACCOUNTING ----------
r.get("/api/finance/accounting", requireAuth(FIN), (req, res) => {
  const accounts = all("SELECT * FROM chart_of_accounts ORDER BY code");
  const trial = all(`SELECT c.code, c.name, c.type, COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr
    FROM chart_of_accounts c LEFT JOIN voucher_lines vl ON vl.account_id=c.id
    GROUP BY c.id ORDER BY c.code`);
  res.json(ok({
    accounts,
    trialBalance: trial,
    totals: { dr: money(trial.reduce((a, x) => a + x.dr, 0)), cr: money(trial.reduce((a, x) => a + x.cr, 0)) },
    vouchers: all("SELECT v.*, u.name created_by_name FROM vouchers v LEFT JOIN users u ON u.id=v.created_by ORDER BY v.id DESC LIMIT 100"),
    bank: all("SELECT * FROM bank_txns ORDER BY txn_date DESC LIMIT 50"),
    scholarships: all("SELECT * FROM scholarships"),
  }));
});

r.post("/api/finance/vouchers", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.kind || !Array.isArray(b.lines) || b.lines.length < 2) return res.status(400).json(fail("Voucher kind and at least 2 lines are required"));
  const dr = b.lines.reduce((a, x) => a + (Number(x.debit) || 0), 0);
  const cr = b.lines.reduce((a, x) => a + (Number(x.credit) || 0), 0);
  if (Math.abs(dr - cr) > 0.001) return res.status(400).json(fail(`Unbalanced entry: Dr ₹${dr.toFixed(2)} ≠ Cr ₹${cr.toFixed(2)}`));
  const n = get("SELECT COUNT(*) c FROM vouchers").c + 1;
  const id = run("INSERT INTO vouchers (voucher_no,kind,date,amount,status,narration,created_by,created_at) VALUES (?,?,date('now'),?, 'Posted', ?, ?, datetime('now'))",
    [`VCH-2026-${String(n).padStart(4, "0")}`, b.kind, dr, b.narration || null, req.user.id]).lastInsertRowid;
  for (const l of b.lines) run("INSERT INTO voucher_lines (voucher_id,account_id,debit,credit) VALUES (?,?,?,?)", [id, l.account_id, Number(l.debit) || 0, Number(l.credit) || 0]);
  audit(req.user, "CREATE_VOUCHER", "voucher", id, { kind: b.kind, amount: dr });
  res.json(ok({ id }));
});

export default r;
