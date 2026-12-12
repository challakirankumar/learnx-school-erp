// Finance v2 — Fee Management write side (handoff §13-14): add-on catalogue + Sell Item,
// concession engine (5 types, caps, impact preview, approval + ledger adjustment),
// instalment plans, refunds, day-end close, and the single Fee Ledger read model that
// Student Fee, Fee Management and Reports all read from.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int, getSetting } from "../lib/db.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts"];
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const clean = (v) => String(v ?? "").trim();
const pad = (n, w = 3) => String(n).padStart(w, "0");
function nextCode(table, prefix, width = 5) {
  const c = get(`SELECT COUNT(*) c FROM ${table}`).c + 1;
  return `${prefix}-${new Date().getFullYear()}-${pad(c, width)}`;
}

export function bootFinanceFees() {
  run(`CREATE TABLE IF NOT EXISTS fee_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT, name TEXT NOT NULL, category TEXT NOT NULL,
    variant_label TEXT, variant TEXT, price REAL NOT NULL, gst_percent REAL DEFAULT 0, grades TEXT,
    stock INTEGER, active INTEGER DEFAULT 1, created_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS fee_addon_sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT, sale_no TEXT UNIQUE, student_id INTEGER NOT NULL, items_json TEXT,
    gross REAL, tax REAL, net REAL, mode TEXT, pay_now INTEGER, receipt_no TEXT, status TEXT DEFAULT 'Completed',
    sold_by TEXT, created_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS fee_ledger_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, ref_no TEXT, ref_type TEXT NOT NULL,
    debit REAL DEFAULT 0, credit REAL DEFAULT 0, memo TEXT, posted_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS concessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, student_id INTEGER NOT NULL, kind TEXT NOT NULL,
    basis TEXT NOT NULL, value REAL NOT NULL, scope TEXT, evidence TEXT, valid_from TEXT, valid_to TEXT,
    status TEXT DEFAULT 'Proposed', impact_json TEXT, proposed_by TEXT, approved_by TEXT, decided_at TEXT, created_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS instalment_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, term TEXT, instalments_json TEXT,
    total REAL, status TEXT DEFAULT 'Active', created_by TEXT, created_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS fee_refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT, refund_no TEXT UNIQUE, student_id INTEGER NOT NULL, invoice_id INTEGER,
    amount REAL NOT NULL, reason TEXT, mode TEXT, status TEXT DEFAULT 'Requested', requested_by TEXT,
    decided_by TEXT, decided_at TEXT, created_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS day_end_closes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, close_date TEXT UNIQUE, system_cash REAL, counted_cash REAL,
    variance REAL, variance_reason TEXT, other_modes REAL, closed_by TEXT, closed_at TEXT, status TEXT DEFAULT 'Closed')`);
  if (!get("SELECT value FROM settings WHERE key='finance.concession_cap_pct'")) {
    run("INSERT INTO settings (key, value) VALUES ('finance.concession_cap_pct','50')");
  }
  // Seeded catalogue (clearly flagged, editable — the school sets real prices)
  if (get("SELECT COUNT(*) c FROM fee_items").c === 0) {
    const items = [
      ["UNI-SET-M", "School uniform set", "Uniform", "Size", "M", 2450, 5, null, 40],
      ["UNI-SET-L", "School uniform set", "Uniform", "Size", "L", 2450, 5, null, 32],
      ["UNI-SET-XL", "School uniform set", "Uniform", "Size", "XL", 2450, 5, null, 25],
      ["STA-KIT", "Stationery kit (term)", "Stationery", null, null, 850, 12, null, 60],
      ["BK-SET", "Notebook set", "Books", null, null, 640, 0, null, 80],
      ["ID-CARD", "ID card", "Other", null, null, 150, 18, null, 200],
      ["TRN-PASS", "Transport pass (term)", "Other", null, null, 1800, 0, null, null],
      ["EXM-FEE", "Exam fee", "Other", null, null, 500, 18, null, null],
      ["LAB-FEE", "Lab fee (term)", "Other", null, null, 750, 18, null, null],
      ["TRIP-STD", "Educational trip (standard)", "Other", null, null, 1200, 5, null, null],
    ];
    for (const [sku, name, category, vl, v, price, gst, grades, stock] of items) {
      try {
        run("INSERT INTO fee_items (sku, name, category, variant_label, variant, price, gst_percent, grades, stock, active, created_at) VALUES (?,?,?,?,?,?,?,?,?,1,datetime('now'))",
          [sku, name, category, vl, v, price, gst, grades, stock]);
      } catch (e) { console.warn("[finfees] seed item:", sku, e.message); }
    }
  }
}
try { bootFinanceFees(); } catch (e) { console.warn("[finfees] boot:", e.message); }

const CONCESSION_KINDS = ["Financial Hardship", "Academic Merit", "Sports & Extracurricular Excellence", "Sibling Discount", "Staff-Ward Benefit"];
const SCHOLARSHIP_MAP = { "Academic Merit": "Merit Excellence", "Staff-Ward Benefit": "Staff Ward Concession", "Financial Hardship": "Single Parent Support" };
const capPct = () => Number(getSetting("finance.concession_cap_pct") || 50);

function ledger(studentId, refNo, refType, debit, credit, memo) {
  run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,?,?,?,datetime('now'))",
    [studentId, refNo, refType, r2(debit), r2(credit), memo || null]);
}
function postVoucher({ kind, amount, narration, userId, lines }) {
  const c = get("SELECT COUNT(*) c FROM vouchers").c + 1;
  const voucherNo = `VCH-2026-${String(c).padStart(4, "0")}`;
  const vid = run("INSERT INTO vouchers (voucher_no, kind, date, amount, status, narration, created_by, created_at) VALUES (?,?,date('now'),?, 'Posted', ?, ?, datetime('now'))",
    [voucherNo, kind, r2(amount), narration, userId]).lastInsertRowid;
  for (const l of lines) run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit) VALUES (?,?,?,?)", [vid, l.account_id, r2(l.debit || 0), r2(l.credit || 0)]);
  return { voucher_id: vid, voucher_no: voucherNo };
}
const ACC = (name) => get("SELECT id FROM chart_of_accounts WHERE name=?", [name])?.id
  || get("SELECT id FROM chart_of_accounts WHERE name='Other Income'")?.id;

/* ---------- add-on catalogue ---------- */
r.get("/api/finance/v2/fee-items", requireAuth(FIN), (req, res) => {
  const items = all("SELECT * FROM fee_items ORDER BY category, name, variant");
  res.json(ok({ items, categories: [...new Set(items.map(i => i.category))], seeded_note: "Catalogue ships with starter items — edit prices/variants to match the school store." }));
});
r.post("/api/finance/v2/fee-items", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const name = clean(b.name), category = clean(b.category);
  const price = r2(b.price);
  if (!name || !category) return res.status(400).json(fail("Name and category are required"));
  if (!(price > 0)) return res.status(400).json(fail("Price must be positive"));
  const sku = clean(b.sku) || `${category.slice(0, 3).toUpperCase()}-${name.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase()}-${b.variant || "STD"}`;
  if (get("SELECT id FROM fee_items WHERE sku=? AND COALESCE(variant,'')=COALESCE(?,'')", [sku, clean(b.variant) || null])) {
    return res.status(409).json(fail("An item with this SKU + variant already exists"));
  }
  const id = run("INSERT INTO fee_items (sku, name, category, variant_label, variant, price, gst_percent, grades, stock, active, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))",
    [sku, name, category, clean(b.variant_label) || null, clean(b.variant) || null, price, r2(b.gst_percent || 0), clean(b.grades) || null, b.stock === undefined || b.stock === null || b.stock === "" ? null : int(b.stock), 1]).lastInsertRowid;
  audit(req.user, "CREATE", "fee_item", id, { sku, name, price });
  res.json(ok({ id, sku }));
});
r.patch("/api/finance/v2/fee-items/:id", requireAuth(FIN), (req, res) => {
  const item = get("SELECT * FROM fee_items WHERE id=?", [req.params.id]);
  if (!item) return res.status(404).json(fail("Item not found", 404));
  const b = req.body || {};
  if (b.active !== undefined) {
    run("UPDATE fee_items SET active=? WHERE id=?", [b.active ? 1 : 0, item.id]);
    audit(req.user, b.active ? "ENABLE" : "DISABLE", "fee_item", item.id, { sku: item.sku });
    return res.json(ok({ active: !!b.active }));
  }
  const price = b.price !== undefined ? r2(b.price) : item.price;
  if (!(price > 0)) return res.status(400).json(fail("Price must be positive"));
  run("UPDATE fee_items SET price=?, stock=? WHERE id=?", [price, b.stock === undefined || b.stock === null || b.stock === "" ? item.stock : int(b.stock), item.id]);
  audit(req.user, "UPDATE", "fee_item", item.id, { sku: item.sku, price, stock: b.stock });
  res.json(ok({ price }));
});

/* ---------- Sell Item (from the student record) ---------- */
r.post("/api/finance/v2/fee-sales", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const student = get(`SELECT st.id, st.first_name||' '||st.last_name name FROM students st WHERE st.id=?`, [b.student_id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  const items = (b.items || []).map(x => {
    const item = get("SELECT * FROM fee_items WHERE id=? AND active=1", [x.item_id]);
    if (!item) throw Object.assign(new Error("Catalogue item not found or inactive"), { status: 400 });
    const qty = Math.max(1, int(x.qty, 1));
    if (item.stock !== null && item.stock < qty) throw Object.assign(new Error(`${item.name}${item.variant ? ` (${item.variant})` : ""} has only ${item.stock} left in stock`), { status: 409 });
    return { item, qty };
  });
  if (!items.length) return res.status(400).json(fail("Choose at least one item"));
  const payNow = b.pay_now !== false;
  const mode = ["Cash", "UPI", "Card", "Cheque", "Online"].includes(b.mode) ? b.mode : "UPI";
  if (payNow && mode !== "Cash" && !clean(b.reference)) return res.status(400).json(fail(`Reference is mandatory for ${mode}`));
  let gross = 0, tax = 0;
  const lines = items.map(({ item, qty }) => {
    const lineGross = r2(item.price * qty);
    const lineTax = r2(lineGross * (item.gst_percent || 0) / 100);
    gross = r2(gross + lineGross); tax = r2(tax + lineTax);
    return { sku: item.sku, name: item.name, variant: item.variant, qty, unit_price: item.price, gst_percent: item.gst_percent, line_gross: lineGross, line_tax: lineTax };
  });
  const net = r2(gross + tax);
  const saleNo = nextCode("fee_addon_sales", "SAL", 5);
  let receiptNo = null;
  const id = run("INSERT INTO fee_addon_sales (sale_no, student_id, items_json, gross, tax, net, mode, pay_now, receipt_no, status, sold_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,datetime('now'))",
    [saleNo, student.id, JSON.stringify(lines), gross, tax, net, mode, payNow ? 1 : 0, receiptNo, payNow ? "Completed" : "On account", req.user.name]).lastInsertRowid;
  for (const { item, qty } of items) {
    if (item.stock !== null) run("UPDATE fee_items SET stock = stock - ? WHERE id=?", [qty, item.id]);
  }
  if (payNow) {
    receiptNo = `RCPT-A-${String(id).padStart(5, "0")}`;
    run("UPDATE fee_addon_sales SET receipt_no=? WHERE id=?", [receiptNo, id]);
    postVoucher({ kind: "Receipt", amount: net, narration: `${saleNo} — add-on sale — ${student.name}`, userId: req.user.id,
      lines: [{ account_id: mode === "Cash" ? ACC("Cash") : ACC("Bank — Operations A/c"), debit: net }, { account_id: ACC("GST Payable") || ACC("Other Income"), credit: tax || net }, ...(tax ? [{ account_id: ACC("Other Income"), credit: r2(net - tax) }] : [])] });
    ledger(student.id, receiptNo, "addon_payment", 0, net, `${saleNo} paid by ${mode}`);
  }
  ledger(student.id, saleNo, "addon_sale", net, 0, payNow ? "Add-on sale (paid)" : "Add-on sale (on account)");
  audit(req.user, "ADDON_SALE", "fee_addon_sale", id, { sale_no: saleNo, student: student.name, net, mode: payNow ? mode : "on account" });
  res.json(ok({ id, sale_no: saleNo, receipt_no: receiptNo, lines, gross, tax, net, pay_now: payNow, status: payNow ? "Completed" : "On account",
    note: payNow ? `Invoice ${saleNo} + receipt ${receiptNo} generated.` : `Invoice ${saleNo} added to the student's fee account.` }));
});
r.get("/api/finance/v2/fee-sales", requireAuth(FIN), (req, res) => {
  let where = "1=1", params = [];
  if (req.query.student_id) { where += " AND s.student_id=?"; params.push(int(req.query.student_id)); }
  const rows = all(`SELECT s.*, st.first_name||' '||st.last_name student, g.name grade FROM fee_addon_sales s
    JOIN students st ON st.id=s.student_id LEFT JOIN grades g ON g.id=st.grade_id WHERE ${where} ORDER BY s.id DESC LIMIT 200`, params)
    .map(x => ({ ...x, items: JSON.parse(x.items_json || "[]") }));
  res.json(ok({ sales: rows, totals: { sales: rows.length, net: r2(rows.reduce((a, x) => a + x.net, 0)) } }));
});

/* ---------- concession engine ---------- */
r.get("/api/finance/v2/concessions", requireAuth(FIN), (req, res) => {
  const rows = all(`SELECT c.*, st.first_name||' '||st.last_name student, g.name grade FROM concessions c
    JOIN students st ON st.id=c.student_id LEFT JOIN grades g ON g.id=st.grade_id ORDER BY c.id DESC`);
  res.json(ok({ concessions: rows, kinds: CONCESSION_KINDS, cap_pct: capPct() }));
});

// Impact preview — before/after per term from the live invoices (nothing is saved).
r.post("/api/finance/v2/concessions/preview", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const student = get(`SELECT st.id, st.first_name||' '||st.last_name name, g.name grade FROM students st LEFT JOIN grades g ON g.id=st.grade_id WHERE st.id=?`, [b.student_id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  if (!CONCESSION_KINDS.includes(b.kind)) return res.status(400).json(fail(`Kind must be one of: ${CONCESSION_KINDS.join(", ")}`));
  const basis = b.basis === "fixed" ? "fixed" : "percent";
  const value = r2(b.value);
  if (!(value > 0)) return res.status(400).json(fail("Value must be positive"));
  if (basis === "percent" && value > 100) return res.status(400).json(fail("A percentage concession cannot exceed 100%"));
  const invoices = all(`SELECT i.id, i.invoice_no, i.term, i.net_amount, i.paid_amount, i.balance, i.status FROM invoices i WHERE i.student_id=? AND i.status IN ('Issued','Partial','Overdue') ORDER BY i.id`, [student.id]);
  const terms = invoices.map(inv => {
    const discount = basis === "percent" ? r2(inv.balance * value / 100) : r2(Math.min(value, inv.balance));
    return { invoice_no: inv.invoice_no, term: inv.term, before: inv.balance, discount, after: r2(Math.max(0, inv.balance - discount)) };
  });
  const totalBefore = r2(terms.reduce((a, x) => a + x.before, 0));
  const totalDiscount = r2(terms.reduce((a, x) => a + x.discount, 0));
  // stacking: existing approved/active concessions for this student
  const existing = all("SELECT kind, basis, value FROM concessions WHERE student_id=? AND status='Approved' AND (valid_to IS NULL OR valid_to >= date('now'))", [student.id]);
  const pctOfOutstanding = totalBefore > 0 ? Math.round(totalDiscount / totalBefore * 1000) / 10 : 0;
  const aboveCap = basis === "percent" ? (pctOfOutstanding > capPct()) : false;
  return res.json(ok({
    student, kind: b.kind, basis, value, terms, total_before: totalBefore, total_discount: totalDiscount, total_after: r2(totalBefore - totalDiscount),
    pct_of_outstanding: pctOfOutstanding, cap_pct: capPct(), above_cap: aboveCap, existing_concessions: existing,
    approver: aboveCap ? "School Admin (above cap)" : "Principal (policy)",
    note: aboveCap ? `Total concession would reach ${pctOfOutstanding}% of outstanding — above the ${capPct()}% cap, so it needs the School Admin.` : `Within the ${capPct()}% cap — Principal can approve.`,
  }));
});

r.post("/api/finance/v2/concessions", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const student = get("SELECT st.id, st.first_name||' '||st.last_name name FROM students st WHERE st.id=?", [b.student_id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  if (!CONCESSION_KINDS.includes(b.kind)) return res.status(400).json(fail(`Kind must be one of: ${CONCESSION_KINDS.join(", ")}`));
  const basis = b.basis === "fixed" ? "fixed" : "percent";
  const value = r2(b.value);
  if (!(value > 0)) return res.status(400).json(fail("Value must be positive"));
  if (!clean(b.evidence)) return res.status(400).json(fail("Evidence / basis note is required (income proof, certificates, family link…)"));
  const code = nextCode("concessions", "CON", 4);
  const id = run(`INSERT INTO concessions (code, student_id, kind, basis, value, scope, evidence, valid_from, valid_to, status, impact_json, proposed_by, created_at)
    VALUES (?,?,?,?,?,?,?,date('now'),?, 'Proposed', ?, ?, datetime('now'))`,
    [code, student.id, b.kind, basis, value, clean(b.scope) || "Tuition only", clean(b.evidence), clean(b.valid_to) || null,
      JSON.stringify(b.preview || null), req.user.name]).lastInsertRowid;
  audit(req.user, "CONCESSION_PROPOSED", "concessions", id, { code, student: student.name, kind: b.kind, value });
  res.json(ok({ id, code, status: "Proposed", note: "Awaiting human approval — nothing is applied to invoices yet." }));
});
r.post("/api/finance/v2/concessions/:id/decision", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const c = get("SELECT * FROM concessions WHERE id=?", [req.params.id]);
  if (!c) return res.status(404).json(fail("Concession not found", 404));
  if (c.status !== "Proposed") return res.status(409).json(fail(`Already ${c.status.toLowerCase()}`));
  const approve = req.body?.decision === "approve";
  const reason = clean(req.body?.reason);
  if (!approve && reason.length < 3) return res.status(400).json(fail("A reason is required to decline"));
  // above cap => only School Admin
  const impact = c.impact_json ? JSON.parse(c.impact_json) : null;
  const aboveCap = impact?.above_cap || (c.basis === "percent" && c.value > capPct());
  if (approve && aboveCap && req.user.role !== "School Admin") {
    return res.status(403).json(fail(`This concession is above the ${capPct()}% cap — only the School Admin can approve it.`));
  }
  run("UPDATE concessions SET status=?, approved_by=?, decided_at=datetime('now') WHERE id=?", [approve ? "Approved" : "Declined", req.user.name, c.id]);
  if (approve) {
    // ledger adjustment: reduce the balance of unpaid invoices (oldest first), credit note style
    let remaining = c.basis === "fixed" ? c.value : null;
    const invoices = all("SELECT * FROM invoices WHERE student_id=? AND status IN ('Issued','Partial','Overdue') ORDER BY id", [c.student_id]);
    for (const inv of invoices) {
      if (remaining !== null && remaining <= 0) break;
      const disc = c.basis === "percent" ? r2(inv.balance * c.value / 100) : r2(Math.min(remaining, inv.balance));
      if (disc <= 0) continue;
      const newBalance = r2(Math.max(0, inv.balance - disc));
      const newPaid = r2(inv.net_amount - newBalance);
      run("UPDATE invoices SET balance=?, paid_amount=?, status=? WHERE id=?", [newBalance, newPaid, newBalance <= 0.01 ? "Paid" : "Partial", inv.id]);
      if (remaining !== null) remaining = r2(remaining - disc);
      ledger(c.student_id, c.code, "concession", 0, disc, `${c.kind} concession on ${inv.invoice_no}`);
    }
    // scholarship programme budget consumption (where a programme matches)
    const prog = SCHOLARSHIP_MAP[c.kind] ? get("SELECT * FROM scholarships WHERE name LIKE ?", [`%${SCHOLARSHIP_MAP[c.kind]}%`]) : null;
    if (prog) {
      const impactTotal = impact?.total_discount;
      run("UPDATE scholarships SET disbursed = ROUND(disbursed + ?, 2) WHERE id=?", [impactTotal || 0, prog.id]);
    }
    // credit-note style journal (concession contra against fee income)
    if (impact?.total_discount) {
      postVoucher({ kind: "Journal", amount: impact.total_discount, narration: `${c.code} — ${c.kind} concession`, userId: req.user.id,
        lines: [{ account_id: ACC("Tuition Fee Income"), debit: impact.total_discount }, { account_id: ACC("Fee Receivable"), credit: impact.total_discount }] });
    }
    const guardian = get("SELECT gu.phone FROM guardians gu JOIN students st ON st.guardian_id=gu.id WHERE st.id=?", [c.student_id]);
    void guardian;
  }
  audit(req.user, approve ? "CONCESSION_APPROVED" : "CONCESSION_DECLINED", "concessions", c.id, { code: c.code, kind: c.kind }, reason || undefined);
  res.json(ok({ status: approve ? "Approved" : "Declined",
    note: approve ? "Approved — invoices recomputed, fee ledger adjusted, programme budget reduced. Visible everywhere without manual sync." : "Declined." }));
});

/* ---------- instalments ---------- */
r.get("/api/finance/v2/instalments", requireAuth(FIN), (req, res) => {
  let where = "1=1", params = [];
  if (req.query.student_id) { where += " AND student_id=?"; params.push(int(req.query.student_id)); }
  const rows = all(`SELECT ip.*, st.first_name||' '||st.last_name student, g.name grade FROM instalment_plans ip
    JOIN students st ON st.id=ip.student_id LEFT JOIN grades g ON g.id=st.grade_id WHERE ${where} ORDER BY ip.id DESC`, params)
    .map(x => ({ ...x, instalments: JSON.parse(x.instalments_json || "[]") }));
  res.json(ok({ plans: rows }));
});
r.post("/api/finance/v2/instalments", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const student = get("SELECT st.id, st.first_name||' '||st.last_name name FROM students st WHERE st.id=?", [b.student_id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  const parts = (b.instalments || []).filter(x => clean(x.due_date) && r2(x.amount) > 0);
  if (parts.length < 2) return res.status(400).json(fail("A plan needs at least two instalments with dates and amounts"));
  const outstanding = r2(get("SELECT COALESCE(SUM(balance),0) v FROM invoices WHERE student_id=? AND status != 'Paid'", [student.id]).v);
  const total = r2(parts.reduce((a, x) => a + r2(x.amount), 0));
  if (outstanding > 0 && Math.abs(total - outstanding) > 1) {
    return res.status(400).json(fail(`The plan totals ₹${total.toLocaleString("en-IN")} but outstanding is ₹${outstanding.toLocaleString("en-IN")} — align the amounts`));
  }
  const id = run("INSERT INTO instalment_plans (student_id, term, instalments_json, total, status, created_by, created_at) VALUES (?,?,?,?, 'Active', ?, datetime('now'))",
    [student.id, clean(b.term) || "All terms", JSON.stringify(parts.map(p => ({ due_date: clean(p.due_date), amount: r2(p.amount), status: "Due" }))), total, req.user.name]).lastInsertRowid;
  ledger(student.id, `PLAN-${id}`, "instalment", 0, 0, `Instalment plan created (${parts.length} instalments, ₹${total.toLocaleString("en-IN")})`);
  audit(req.user, "INSTALMENT_PLAN", "instalment_plans", id, { student: student.name, parts: parts.length, total });
  res.json(ok({ id, note: `Plan created — ${parts.length} instalments. Late-fee rules and reminders follow the structure's terms.` }));
});

/* ---------- refunds ---------- */
r.get("/api/finance/v2/fee-refunds", requireAuth(FIN), (req, res) => {
  const rows = all(`SELECT fr.*, st.first_name||' '||st.last_name student, g.name grade FROM fee_refunds fr
    JOIN students st ON st.id=fr.student_id LEFT JOIN grades g ON g.id=st.grade_id ORDER BY fr.id DESC`);
  res.json(ok({ refunds: rows }));
});
r.post("/api/finance/v2/fee-refunds", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const student = get("SELECT st.id, st.first_name||' '||st.last_name name FROM students st WHERE st.id=?", [b.student_id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  const amount = r2(b.amount);
  if (!(amount > 0)) return res.status(400).json(fail("Refund amount must be positive"));
  if (clean(b.reason).length < 3) return res.status(400).json(fail("A refund reason is required"));
  const overpaid = r2(get("SELECT COALESCE(SUM(paid_amount - net_amount),0) v FROM invoices WHERE student_id=?", [student.id]).v);
  const refundNo = nextCode("fee_refunds", "REF", 4);
  const id = run("INSERT INTO fee_refunds (refund_no, student_id, invoice_id, amount, reason, mode, status, requested_by, created_at) VALUES (?,?,?,?,?,?, 'Requested', ?, datetime('now'))",
    [refundNo, student.id, b.invoice_id ? int(b.invoice_id) : null, amount, clean(b.reason), clean(b.mode) || "Bank Transfer", req.user.name]).lastInsertRowid;
  audit(req.user, "REFUND_REQUESTED", "fee_refunds", id, { refund_no: refundNo, student: student.name, amount, overpaid });
  res.json(ok({ id, refund_no: refundNo, overpaid, note: `Refund ${refundNo} requested — awaiting approval.` }));
});
r.post("/api/finance/v2/fee-refunds/:id/decision", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const f = get("SELECT * FROM fee_refunds WHERE id=?", [req.params.id]);
  if (!f) return res.status(404).json(fail("Refund not found", 404));
  if (f.status !== "Requested") return res.status(409).json(fail(`Already ${f.status.toLowerCase()}`));
  const approve = req.body?.decision === "approve";
  const reason = clean(req.body?.reason);
  if (!approve && reason.length < 3) return res.status(400).json(fail("A reason is required to decline"));
  let voucherNo = null;
  if (approve) {
    const v = postVoucher({ kind: "Payment", amount: f.amount, narration: `${f.refund_no} — refund to ${get("SELECT first_name||' '||last_name n FROM students WHERE id=?", [f.student_id]).n}`, userId: req.user.id,
      lines: [{ account_id: ACC("Tuition Fee Income"), debit: f.amount }, { account_id: ACC("Bank — Operations A/c") || ACC("Cash"), credit: f.amount }] });
    voucherNo = v.voucher_no;
    ledger(f.student_id, f.refund_no, "refund", 0, f.amount, `Refund paid (${f.mode})`);
  }
  run("UPDATE fee_refunds SET status=?, decided_by=?, decided_at=datetime('now') WHERE id=?", [approve ? "Paid" : "Declined", req.user.name, f.id]);
  audit(req.user, approve ? "REFUND_APPROVED" : "REFUND_DECLINED", "fee_refunds", f.id, { refund_no: f.refund_no, voucher: voucherNo }, reason || undefined);
  res.json(ok({ status: approve ? "Paid" : "Declined", voucher_no: voucherNo }));
});

/* ---------- day-end close ---------- */
r.get("/api/finance/v2/day-end", requireAuth(FIN), (req, res) => {
  const date = clean(req.query.date) || todayLocal();
  const byMode = all(`SELECT mode, COUNT(*) receipts, SUM(amount) amount FROM payments WHERE date(paid_at)=? GROUP BY mode`, [date]);
  const closes = all("SELECT * FROM day_end_closes ORDER BY close_date DESC LIMIT 30");
  const todayClose = closes.find(c => c.close_date === date) || null;
  res.json(ok({
    date, byMode, closes, today_close: todayClose,
    system_cash: r2(byMode.find(m => m.mode === "Cash")?.amount || 0),
    other_modes: r2(byMode.filter(m => m.mode !== "Cash").reduce((a, x) => a + x.amount, 0)),
  }));
});
r.post("/api/finance/v2/day-end", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const date = clean(b.date) || todayLocal();
  if (get("SELECT id FROM day_end_closes WHERE close_date=?", [date])) return res.status(409).json(fail(`${date} is already closed and locked — reopening needs an audited reversal`));
  const counted = r2(b.counted_cash);
  if (counted === undefined || counted === null || Number.isNaN(counted)) return res.status(400).json(fail("Count the cash drawer before closing"));
  const systemCash = r2(get("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE date(paid_at)=? AND mode='Cash'", [date]).v);
  const otherModes = r2(get("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE date(paid_at)=? AND mode != 'Cash'", [date]).v);
  const variance = r2(counted - systemCash);
  const reason = clean(b.variance_reason);
  if (Math.abs(variance) > 0.01 && reason.length < 3) return res.status(400).json(fail("Explain the variance before locking the day"));
  const id = run("INSERT INTO day_end_closes (close_date, system_cash, counted_cash, variance, variance_reason, other_modes, closed_by, closed_at, status) VALUES (?,?,?,?,?,?,?,datetime('now'),'Closed')",
    [date, systemCash, counted, variance, reason || null, otherModes, req.user.name]).lastInsertRowid;
  audit(req.user, "DAY_END_CLOSE", "day_end_closes", id, { date, system_cash: systemCash, counted_cash: counted, variance });
  res.json(ok({ id, variance,
    note: Math.abs(variance) <= 0.01 ? `${date} closed — cash matches the system exactly.` : `${date} closed with a ₹${Math.abs(variance).toLocaleString("en-IN")} variance (${variance > 0 ? "excess" : "short"}), reason recorded.` }));
});

/* ---------- student fee desk read model (single Fee Ledger) ---------- */
r.get("/api/finance/v2/fee-desk/:id", requireAuth(FIN), (req, res) => {
  const st = get(`SELECT st.id, st.admission_no, st.first_name||' '||st.last_name name, g.name grade, s.name section, st.roll_no,
    gu.full_name guardian, gu.phone, gu.email FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN guardians gu ON gu.id=st.guardian_id WHERE st.id=?`, [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const invoices = all("SELECT id, invoice_no, term, net_amount, paid_amount, balance, status, due_date FROM invoices WHERE student_id=? ORDER BY id DESC", [st.id]);
  const payments = all(`SELECT p.receipt_no, p.amount, p.mode, p.paid_at, p.status, i.invoice_no FROM payments p LEFT JOIN invoices i ON i.id=p.invoice_id WHERE p.student_id=? ORDER BY p.id DESC`, [st.id]);
  const addonSales = all("SELECT * FROM fee_addon_sales WHERE student_id=? ORDER BY id DESC", [st.id]).map(x => ({ ...x, items: JSON.parse(x.items_json || "[]") }));
  const concessions = all("SELECT * FROM concessions WHERE student_id=? ORDER BY id DESC", [st.id]);
  const instalments = all("SELECT * FROM instalment_plans WHERE student_id=? ORDER BY id DESC", [st.id]).map(x => ({ ...x, instalments: JSON.parse(x.instalments_json || "[]") }));
  const refunds = all("SELECT * FROM fee_refunds WHERE student_id=? ORDER BY id DESC", [st.id]);
  const ledgerEntries = all("SELECT * FROM fee_ledger_entries WHERE student_id=? ORDER BY id DESC", [st.id]);
  const billed = r2(invoices.reduce((a, x) => a + x.net_amount, 0));
  const paid = r2(payments.reduce((a, x) => a + x.amount, 0));
  const concessionGiven = r2(concessions.filter(c => c.status === "Approved").reduce((a, x) => a + (x.impact_json ? (JSON.parse(x.impact_json).total_discount || 0) : 0), 0));
  const walletCredit = r2(ledgerEntries.filter(e => e.ref_type === "addon_sale" && e.debit > 0).reduce((a, x) => a + x.debit, 0)
    - ledgerEntries.filter(e => e.ref_type === "addon_payment").reduce((a, x) => a + x.credit, 0));
  res.json(ok({
    student: st,
    position: { billed, received: paid, outstanding: r2(invoices.reduce((a, x) => a + x.balance, 0)), concession: concessionGiven, wallet: walletCredit },
    invoices, payments, addon_sales: addonSales, concessions, instalments, refunds, ledger: ledgerEntries,
  }));
});

export default r;
