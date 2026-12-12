// Finance v2 — write-side engine for Financial Management (LearnX Finance & Fee Handoff v3.0).
// Implements the Payout Desk story end-to-end: payee search -> expense request ->
// policy engine (auto-approve <= threshold, else banded approvers) -> budget
// commit/actual movements -> payout advice + voucher -> receipt upload (VLM OCR assist)
// -> settlement (exact / refund / extra) -> reimbursements register -> tamper-evident
// audit chain. Additive only: new tables + columns; existing screens untouched.
import { Router } from "express";
import { createHash } from "crypto";
import { mkdirSync, writeFileSync, readFileSync } from "fs";
import { join } from "path";
import { dirOf, storageDir } from "../lib/runtime.js";
import { all, get, run, ok, fail, requireAuth, audit, int, getSetting } from "../lib/db.js";
import { periodRange } from "./financeReports.js";

const r = Router();
/* payout category -> expense head in the chart of accounts (posting rules read this) */
const CATEGORY_ACCOUNT = {
  "Transport Fuel": "5400", Stationery: "5710", "Lab Equipment": "5410", "Event Management": "5600",
  "IT Purchase": "5730", Furniture: "5500", Maintenance: "5500", "Sports Equipment": "5600", Other: "5700",
  Fuel: "5400", "Lab and class material": "5410", "Event advance": "5600", "Travel reimbursement": "5700",
  "Office supplies": "5710", Courier: "5700", "Petty cash": "5700", Repairs: "5500", Consumables: "5410",
  "Fee refund": "4100", "Deposit return": "2400",
};
const FIN = ["School Admin", "Principal", "Accounts"];
const RECEIPT_DIR = storageDir("receipts", dirOf(import.meta.url));

/* ============================ helpers ============================ */
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const pad = (n, w = 3) => String(n).padStart(w, "0");
const clean = (v) => String(v ?? "").trim();

function ensureSetting(key, value) {
  const row = get("SELECT value FROM settings WHERE key=?", [key]);
  if (!row) run("INSERT INTO settings (key, value) VALUES (?,?)", [key, String(value)]);
}
export const FIN_SETTINGS = {
  threshold: () => Number(getSetting("finance.threshold") || 5000),
  splitBillDays: () => Number(getSetting("finance.splitbill_days") || 1),
  receiptDueDays: () => Number(getSetting("finance.receipt_due_days") || 3),
  overBudgetPolicy: () => getSetting("finance.overbudget_policy") || "warn",
};

/* ============================ schema (idempotent, additive) ============================ */
export function bootFinanceV2() {
  // --- columns on existing tables (guarded: additive only) ---
  const expCols = new Set(all("PRAGMA table_info(expense_requests)").map(c => c.name));
  const EXP_ADD = {
    payee_type: "TEXT DEFAULT 'other'", payee_id: "INTEGER", payee_name: "TEXT", vehicle_no: "TEXT",
    litres: "REAL", rate: "REAL", payout_type: "TEXT DEFAULT 'Advance'", payment_mode: "TEXT", payment_ref: "TEXT",
    policy_snapshot: "TEXT", policy_state: "TEXT", budget_id: "INTEGER", advice_no: "TEXT", paid_at: "TEXT",
    handover_ack: "TEXT", receipt_due: "TEXT", idempotency_key: "TEXT", override_reason: "TEXT",
  };
  for (const [col, def] of Object.entries(EXP_ADD)) if (!expCols.has(col)) {
    try { run(`ALTER TABLE expense_requests ADD COLUMN ${col} ${def}`); } catch (e) { console.warn("[finv2] alter expense_requests:", e.message); }
  }
  const budCols = new Set(all("PRAGMA table_info(budgets)").map(c => c.name));
  if (!budCols.has("committed")) { try { run("ALTER TABLE budgets ADD COLUMN committed REAL DEFAULT 0"); } catch (e) { console.warn("[finv2] alter budgets:", e.message); } }
  const venCols = new Set(all("PRAGMA table_info(vendors)").map(c => c.name));
  for (const [col, def] of Object.entries({ pan: "TEXT", bank_account: "TEXT", legal_name: "TEXT" })) {
    if (!venCols.has(col)) { try { run(`ALTER TABLE vendors ADD COLUMN ${col} ${def}`); } catch (e) { console.warn("[finv2] alter vendors:", e.message); } }
  }

  run(`CREATE TABLE IF NOT EXISTS approval_policies (
    id INTEGER PRIMARY KEY AUTOINCREMENT, version INTEGER NOT NULL, band INTEGER NOT NULL,
    min_amount REAL NOT NULL, max_amount REAL, approver_roles TEXT NOT NULL, label TEXT NOT NULL,
    sla_hours INTEGER DEFAULT 24, effective_from TEXT NOT NULL, created_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS approval_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL, tier INTEGER, approver_role TEXT,
    approver_name TEXT, decision TEXT, reason TEXT, decided_at TEXT, via TEXT DEFAULT 'web')`);
  run(`CREATE TABLE IF NOT EXISTS budget_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, budget_id INTEGER, type TEXT NOT NULL, amount REAL NOT NULL,
    ref TEXT, ref_type TEXT, actor TEXT, created_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS payout_advices (
    id INTEGER PRIMARY KEY AUTOINCREMENT, advice_no TEXT UNIQUE, request_id INTEGER NOT NULL, issued_at TEXT,
    issued_by TEXT, doc_json TEXT, sha256 TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS receipt_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL, filename TEXT, storage_path TEXT,
    sha256 TEXT UNIQUE, uploaded_by TEXT, uploaded_at TEXT, ocr_json TEXT, confidence REAL, actual_amount REAL,
    status TEXT DEFAULT 'uploaded')`);
  run(`CREATE TABLE IF NOT EXISTS settlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL, advance_amount REAL, actual_amount REAL,
    delta REAL, kind TEXT, voucher_no TEXT, settled_by TEXT, settled_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS reimbursements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, category TEXT NOT NULL, direction TEXT NOT NULL,
    claimant TEXT, counterparty TEXT, claim_no TEXT, department TEXT, expense_date TEXT, claimed REAL,
    approved REAL, settled REAL, mode TEXT, voucher_no TEXT, status TEXT DEFAULT 'Claimed', request_id INTEGER,
    notes TEXT, created_by TEXT, created_at TEXT, decided_by TEXT, decided_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS audit_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id INTEGER, actor TEXT, role TEXT, action TEXT, entity TEXT,
    entity_id TEXT, detail TEXT, reason TEXT, ip TEXT, prev_hash TEXT, hash TEXT, created_at TEXT)`);

  // policy v1 seed — threshold from settings; bands per handoff §7 (band 0 from the user's rule)
  const polCount = get("SELECT COUNT(*) c FROM approval_policies").c;
  if (polCount === 0) {
    const v = 1, eff = "2026-04-01";
    const bands = [
      [0, 0, 5000, "[]", "Auto-approved by policy (≤ ₹5,000.00) — no higher approval needed", 0],
      [1, 5000.01, 25000, '["HOD","Principal","School Admin"]', "Department Head approval", 24],
      [2, 25000.01, 100000, '["Principal","School Admin"]', "Department Head + Principal approval", 36],
      [3, 100000.01, null, '["School Admin"]', "Department Head + Principal + Chairman approval", 48],
    ];
    for (const [band, min, max, roles, label, sla] of bands) {
      run("INSERT INTO approval_policies (version, band, min_amount, max_amount, approver_roles, label, sla_hours, effective_from, created_at) VALUES (?,?,?,?,?,?,?,?,datetime('now'))",
        [v, band, min, max, roles, label, sla, eff]);
    }
  }
  ensureSetting("finance.threshold", 5000);
  ensureSetting("finance.splitbill_days", 1);
  ensureSetting("finance.receipt_due_days", 3);
  ensureSetting("finance.overbudget_policy", "warn");
  ensureSetting("finance.upi_vpa", "silveroakhigh@upi");

  // Chart of accounts: admission fee income account (idempotent)
  if (!get("SELECT id FROM chart_of_accounts WHERE code='4400'")) {
    run("INSERT INTO chart_of_accounts (code, name, type, balance) VALUES ('4400','Admission Fee Income','Income',0)");
  }
  mkdirSync(RECEIPT_DIR, { recursive: true });
}
try { bootFinanceV2(); } catch (e) { console.warn("[finv2] boot:", e.message); }

/* ============================ audit hash chain ============================ */
// Every finance write appends an event whose hash = sha256(prev_hash + canonical JSON).
// The chain is verified by /api/finance/v2/audit-verify (and the Audit Trail screen).
function auditEvent(req, action, entity, entityId, detail, reason) {
  try {
    const prev = get("SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1");
    const prevHash = prev?.hash || "GENESIS";
    const payload = {
      actor: req.user?.name || "System", role: req.user?.role || null, action, entity,
      entity_id: String(entityId ?? ""), detail: detail ?? null, reason: reason ?? null,
      at: nowLocal(),
    };
    const hash = sha256(prevHash + JSON.stringify(payload));
    run(`INSERT INTO audit_events (actor_id, actor, role, action, entity, entity_id, detail, reason, ip, prev_hash, hash, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [req.user?.id ?? null, payload.actor, payload.role, action, entity, payload.entity_id,
        detail ? JSON.stringify(detail) : null, reason ?? null, req.ip || null, prevHash, hash, payload.at]);
    audit(req.user, action, entity, entityId, detail); // legacy audit_log (compat)
  } catch (e) { console.warn("[finv2] auditEvent:", e.message); }
}

function verifyChain() {
  const rows = all("SELECT * FROM audit_events ORDER BY id");
  let prevHash = "GENESIS", broken = [];
  for (const row of rows) {
    const payload = { actor: row.actor, role: row.role, action: row.action, entity: row.entity, entity_id: row.entity_id, detail: row.detail ? JSON.parse(row.detail) : null, reason: row.reason, at: row.created_at };
    if (row.prev_hash !== prevHash) broken.push({ id: row.id, issue: "prev_hash mismatch" });
    else if (sha256(prevHash + JSON.stringify(payload)) !== row.hash) broken.push({ id: row.id, issue: "hash mismatch" });
    prevHash = row.hash;
  }
  return { events: rows.length, verified: broken.length === 0, broken, head_hash: prevHash === "GENESIS" ? null : prevHash };
}

/* ============================ policy engine ============================ */
function currentPolicy() {
  const rows = all("SELECT * FROM approval_policies ORDER BY version DESC, band ASC");
  const version = rows[0]?.version || 1;
  return { version, bands: rows.filter(b => b.version === version) };
}

// Cumulative amount for the split-bill guard: same payee + category inside the window.
function splitBillTotal(payeeName, category, days, excludeId) {
  const rows = all(`SELECT amount FROM expense_requests
    WHERE lower(payee_name)=lower(?) AND category=? AND status NOT IN ('Rejected','Cancelled','RETURNED')
    AND date(requested_at) >= date('now', ?) ${excludeId ? "AND id != " + int(excludeId) : ""}`,
    [payeeName, category, `-${int(days)} day`]);
  return r2(rows.reduce((a, x) => a + x.amount, 0));
}

function evaluatePolicy({ amount, payeeName, category, costCenter, excludeId }) {
  const { version, bands } = currentPolicy();
  const threshold = FIN_SETTINGS.threshold();
  const splitDays = FIN_SETTINGS.splitBillDays();
  const cumulative = r2(splitBillTotal(payeeName, category, splitDays, excludeId) + amount);
  const effective = Math.max(amount, cumulative); // guard evaluates cumulatively
  let band = bands.find(b => effective >= b.min_amount && (b.max_amount === null || effective <= b.max_amount)) || bands[bands.length - 1];
  const roles = JSON.parse(band.approver_roles || "[]");
  const auto = roles.length === 0;
  return {
    version, band: band.band, label: band.label, sla_hours: band.sla_hours, approvers: roles,
    state: auto ? "AUTO_APPROVED" : "PENDING_APPROVAL", threshold, split_bill_total: cumulative,
    split_bill_triggered: cumulative > amount + 0.01, effective_amount: effective,
    snapshot: { version, band: band.band, label: band.label, threshold, cumulative, effective, evaluated_at: nowLocal() },
  };
}

/* ============================ budget engine ============================ */
const CATEGORY_BUDGET_MAP = {
  "Transport Fuel": ["Operations", "Transport"], "Maintenance": ["Operations", "Facilities"],
  "Stationery": ["Administration", "General Admin"], "Event Management": ["Administration", "General Admin"],
  "IT Purchase": ["Technology", "IT & Systems"], "Lab Equipment": ["Academics", "Teaching & Learning"],
  "Sports Equipment": ["Sports & Arts", "Co-curricular"], "Furniture": ["Administration", "General Admin"],
};
function findBudgetLine(costCenter, category) {
  const mapped = CATEGORY_BUDGET_MAP[category];
  if (mapped) {
    const exact = get("SELECT * FROM budgets WHERE cost_center=? AND category=?", [mapped[0], mapped[1]]);
    if (exact) return exact;
  }
  const byCc = get("SELECT * FROM budgets WHERE cost_center=? ORDER BY id LIMIT 1", [costCenter]);
  return byCc || null;
}
function budgetView(b) {
  if (!b) return null;
  const committed = r2(b.committed || 0), actual = r2(b.actual || 0), allocated = r2(b.budgeted);
  const remaining = r2(allocated - committed - actual);
  const burn = allocated > 0 ? Math.round(actual / allocated * 1000) / 10 : 0;
  const status = remaining < 0 ? "Over" : burn >= 90 ? "Critical" : burn >= 70 ? "Watch" : "On track";
  return { ...b, allocated, committed, spent: actual, remaining, burn_pct: burn, status };
}
function budgetMove(budgetId, type, amount, ref, refType, actor) {
  run("INSERT INTO budget_movements (budget_id, type, amount, ref, ref_type, actor, created_at) VALUES (?,?,?,?,?,?,?)",
    [budgetId, type, r2(amount), ref, refType, actor, nowLocal()]);
}
function adjustBudget(budgetId, field, delta) { // field: committed | actual
  const col = field === "committed" ? "committed" : "actual";
  run(`UPDATE budgets SET ${col} = ROUND(COALESCE(${col},0) + ?, 2) WHERE id=?`, [r2(delta), budgetId]);
}

/* ============================ numbering + vouchers ============================ */
function nextCode(table, prefix, width = 5) {
  const c = get(`SELECT COUNT(*) c FROM ${table}`).c + 1;
  return `${prefix}-${new Date().getFullYear()}-${pad(c, width)}`;
}
function nextVoucherNo() {
  const c = get("SELECT COUNT(*) c FROM vouchers").c + 1;
  return `VCH-2026-${String(c).padStart(4, "0")}`;
}
function postVoucher({ kind, amount, narration, userId, lines }) {
  const voucherNo = nextVoucherNo();
  const vid = run("INSERT INTO vouchers (voucher_no, kind, date, amount, status, narration, created_by, created_at) VALUES (?,?,date('now'),?, 'Posted', ?, ?, datetime('now'))",
    [voucherNo, kind, r2(amount), narration, userId]).lastInsertRowid;
  for (const l of lines) run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit) VALUES (?,?,?,?)", [vid, l.account_id, r2(l.debit || 0), r2(l.credit || 0)]);
  return { voucher_id: vid, voucher_no: voucherNo };
}
const ACC = (name) => get("SELECT id FROM chart_of_accounts WHERE name=?", [name])?.id
  || get("SELECT id FROM chart_of_accounts WHERE name='Other Income'")?.id;

function schoolMeta() {
  return {
    name: getSetting("school.name") || "Silver Oak High School",
    code: getSetting("school.code") || "SOHS",
    address: getSetting("school.address") || "", phone: getSetting("school.phone") || "",
    email: getSetting("school.email") || "", affiliation: getSetting("school.affiliation_no") || "",
    principal: getSetting("school.principal") || "", session: getSetting("school.session") || "2026-27",
  };
}
function notifyUser(userId, title, body, kind, payload) {
  try {
    run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)",
      [userId, title, body, kind, payload ? JSON.stringify(payload) : null]);
  } catch (e) { console.warn("[finv2] notify:", e.message); }
}
function deptOwnerUserId(costCenter, category) {
  if (/fuel|transport/i.test(category || "")) {
    const tm = get("SELECT id FROM users WHERE role='Transport Manager' AND status='Active' LIMIT 1");
    if (tm) return tm.id;
  }
  const principal = get("SELECT id FROM users WHERE role='Principal' AND status='Active' LIMIT 1");
  return principal?.id || null;
}

/* ============================ canonical states ============================ */
const LEGACY_MAP = { "Submitted": "PENDING_APPROVAL", "Pending Approval": "PENDING_APPROVAL", "Approved": "APPROVED", "Rejected": "REJECTED" };
function canonicalState(row) {
  const s = row.status || "";
  if (LEGACY_MAP[s]) return { state: LEGACY_MAP[s], legacy: !row.policy_snapshot };
  return { state: s, legacy: false };
}

/* ============================ overview (Cockpit v2 + Command Center) ============================ */
r.get("/api/finance/v2/overview", requireAuth(FIN), (req, res) => {
  const period = req.query.period || "this_month";
  const [pf, pt] = periodRange(period, req.query.from, req.query.to);
  const day = todayLocal();
  const budgets = all("SELECT * FROM budgets ORDER BY cost_center, category").map(budgetView);
  const today = {
    collected: r2(get("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE date(paid_at)=date('now')").v),
    spent: r2(get("SELECT COALESCE(SUM(amount),0) v FROM vouchers WHERE kind='Payment' AND date=date('now')").v),
    pendingApprovals: get("SELECT COUNT(*) c FROM expense_requests WHERE status IN ('Submitted','Pending Approval','PENDING_APPROVAL','RETURNED')").c,
    receiptsAwaited: get("SELECT COUNT(*) c FROM expense_requests WHERE status='RECEIPT_AWAITED'").c,
    overBudgetLines: budgets.filter(b => b.remaining < 0).length,
  };
  const kpis = {
    budgetLines: budgets.length,
    pendingExpenses: today.pendingApprovals,
    vendors: get("SELECT COUNT(*) c FROM vendors WHERE status='Active'").c,
    activeFunds: get("SELECT COUNT(*) c FROM designated_funds WHERE status='Active'").c,
    netProfitYtd: get(`SELECT COALESCE(SUM(CASE WHEN c.type='Income' THEN vl.credit - vl.debit ELSE vl.debit - vl.credit END),0) v
      FROM voucher_lines vl JOIN chart_of_accounts c ON c.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status='Posted' AND c.type IN ('Income','Expense')`).v,
    approvedSpend: get("SELECT COALESCE(SUM(amount),0) v FROM expense_requests WHERE status IN ('Approved','Paid','RECEIPT_AWAITED','RECEIPT_UPLOADED','SETTLED','CLOSED','AUTO_APPROVED')").v,
  };
  // Command Center aggregates — same ledger as the reports
  const moneyIn = r2(get("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE paid_at BETWEEN ? AND ?||' 23:59:59'", [pf, pt]).v)
    + r2(get("SELECT COALESCE(SUM(net),0) v FROM fee_addon_sales WHERE created_at BETWEEN ? AND ?||' 23:59:59' AND pay_now=1", [pf, pt]).v);
  const moneyOut = r2(get("SELECT COALESCE(SUM(amount),0) v FROM vouchers WHERE kind='Payment' AND date BETWEEN ? AND ?", [pf, pt]).v);
  const cashBank = r2(all(`SELECT COALESCE(SUM(vl.debit - vl.credit),0) v FROM voucher_lines vl
    JOIN chart_of_accounts c ON c.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE v.status='Posted' AND c.name IN ('Cash','Bank — Operations A/c')`).v?.v || 0);
  const receivable = r2(get("SELECT COALESCE(SUM(balance),0) v FROM invoices WHERE status != 'Paid'").v);
  const payable = r2(all(`SELECT COALESCE(SUM(vl.credit - vl.debit),0) v FROM voucher_lines vl
    JOIN chart_of_accounts c ON c.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE v.status='Posted' AND c.type='Liability' AND c.name != 'Liabilities'`).v?.v || 0);
  const moneyMap = {
    in: [
      { label: "Tuition & term fees", value: r2(get(`SELECT COALESCE(SUM(p.amount),0) v FROM payments p JOIN invoices i ON i.id=p.invoice_id WHERE p.paid_at BETWEEN ? AND ?||' 23:59:59'`, [pf, pt]).v) },
      { label: "Add-on sales (store)", value: r2(get("SELECT COALESCE(SUM(net),0) v FROM fee_addon_sales WHERE created_at BETWEEN ? AND ?||' 23:59:59' AND pay_now=1", [pf, pt]).v) },
      { label: "Admission fee", value: r2(get("SELECT COALESCE(SUM(paid_amount),0) v FROM admission_fee_requests WHERE paid_at BETWEEN ? AND ?||' 23:59:59'", [pf, pt]).v) },
      { label: "Other receipts", value: r2(get(`SELECT COALESCE(SUM(v.amount),0) v FROM vouchers v WHERE v.kind='Receipt' AND v.date BETWEEN ? AND ?`, [pf, pt]).v) },
    ],
    out: [
      { label: "Salaries & payroll", value: r2(get(`SELECT COALESCE(SUM(v.amount),0) v FROM vouchers v WHERE v.kind='Payment' AND v.date BETWEEN ? AND ? AND v.narration LIKE '%Payroll%'`, [pf, pt]).v) },
      { label: "Transport & fuel", value: r2(get(`SELECT COALESCE(SUM(amount),0) v FROM expense_requests WHERE status IN ('Paid','RECEIPT_AWAITED','RECEIPT_UPLOADED','SETTLED','CLOSED') AND category='Transport Fuel'`).v) },
      { label: "Administration", value: r2(get(`SELECT COALESCE(SUM(amount),0) v FROM expense_requests WHERE cost_center='Administration' AND status IN ('Paid','RECEIPT_AWAITED','RECEIPT_UPLOADED','SETTLED','CLOSED')`).v) },
      { label: "Academics & exams", value: r2(get(`SELECT COALESCE(SUM(amount),0) v FROM expense_requests WHERE cost_center='Academics' AND status IN ('Paid','RECEIPT_AWAITED','RECEIPT_UPLOADED','SETTLED','CLOSED')`).v) },
    ],
  };
  const decisions = {
    approvalsWaiting: get("SELECT COUNT(*) c FROM expense_requests WHERE status IN ('Submitted','Pending Approval','PENDING_APPROVAL')").c,
    overBudget: budgets.filter(b => b.remaining < 0).length,
    concessionsPending: get("SELECT COUNT(*) c FROM concessions WHERE status='Proposed'").c,
    refundsPending: get("SELECT COUNT(*) c FROM fee_refunds WHERE status='Requested'").c,
  };
  const billed = r2(get(`SELECT COALESCE(SUM(net_amount),0) v FROM invoices WHERE issue_date BETWEEN ? AND ?`, [pf, pt]).v);
  const collected = r2(get(`SELECT COALESCE(SUM(p.amount),0) v FROM payments p JOIN invoices i ON i.id=p.invoice_id WHERE i.issue_date BETWEEN ? AND ?`, [pf, pt]).v);
  const defaulters = all(`SELECT invoice_no, balance, due_date, (julianday('now') - julianday(due_date)) days FROM invoices WHERE status='Overdue' ORDER BY days DESC`);
  const ageing = { "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
  for (const d of defaulters) ageing[d.days <= 30 ? "0-30" : d.days <= 60 ? "31-60" : d.days <= 90 ? "61-90" : "90+"] += d.balance;
  const topPayouts = all(`SELECT request_code, payee_name, category, amount, paid_at FROM expense_requests
    WHERE status IN ('Paid','RECEIPT_AWAITED','RECEIPT_UPLOADED','SETTLED','CLOSED') ORDER BY amount DESC LIMIT 10`);
  // 90-day cash-flow forecast: receivables due vs committed payments
  const forecast = {
    expectedCollections: r2(get(`SELECT COALESCE(SUM(balance),0) v FROM invoices WHERE status != 'Paid' AND due_date BETWEEN date('now') AND date('now','+90 day')`).v),
    committedPayments: r2(get(`SELECT COALESCE(SUM(amount),0) v FROM expense_requests WHERE status IN ('Approved','AUTO_APPROVED','PENDING_APPROVAL','Submitted','Pending Approval')`).v)
      + r2(get(`SELECT COALESCE(SUM(approved),0) v FROM reimbursements WHERE status IN ('Claimed','Approved')`).v),
  };
  // Alerts & anomalies (advisory)
  const splitBills = all(`SELECT payee_name, category, COUNT(*) n, SUM(amount) total FROM expense_requests
    WHERE date(requested_at)=date('now') AND status NOT IN ('Rejected','Cancelled') GROUP BY lower(payee_name), category HAVING COUNT(*) > 1`);
  const missingReceipts = all(`SELECT request_code, payee_name, amount, paid_at FROM expense_requests WHERE status='RECEIPT_AWAITED' AND receipt_due < date('now')`);
  const weekendPayouts = all(`SELECT request_code, payee_name, amount, paid_at FROM expense_requests WHERE paid_at IS NOT NULL AND strftime('%w', paid_at) IN ('0','6') LIMIT 10`);
  const unreconciledBank = get("SELECT COUNT(*) c FROM bank_txns WHERE reconciled=0").c;
  const audit = verifyChain();
  const auditReadiness = {
    score: Math.max(0, 100 - missingReceipts.length * 5 - decisions.overBudget * 10 - unreconciledBank - (audit.verified ? 0 : 40)),
    receiptsPending: missingReceipts.length, overBudget: decisions.overBudget, unreconciledBank, chainVerified: audit.verified,
  };
  res.json(ok({
    period, period_from: pf, period_to: pt, today, kpis, budgets, school: schoolMeta(),
    command: { moneyIn, moneyOut, net: r2(moneyIn - moneyOut), cashBank, receivable, payable, moneyMap, decisions,
      collection: { billed, collected, defaultersTotal: r2(defaulters.reduce((a, x) => a + x.balance, 0)), ageing },
      spend: { topPayouts }, forecast, alerts: { splitBills, missingReceipts, weekendPayouts }, auditReadiness },
  }));
});

/* ============================ payees ============================ */
r.get("/api/finance/v2/payees", requireAuth(FIN), (req, res) => {
  const q = `%${clean(req.query.q)}%`;
  const staff = all(`SELECT u.id, u.name, u.role, u.employee_id, u.phone, d.name department
    FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id
    WHERE u.status='Active' AND u.role NOT IN ('Parent','Student')
    AND (u.name LIKE ? OR u.employee_id LIKE ? OR u.phone LIKE ? OR u.role LIKE ?) ORDER BY u.name LIMIT 8`, [q, q, q, q])
    .map(s => ({
      type: "staff", id: s.id, name: s.name, role: s.role, employee_id: s.employee_id, phone: s.phone,
      department: s.department || "—",
      open_advances: get(`SELECT COUNT(*) c FROM expense_requests WHERE payee_id=? AND payee_type='staff' AND payout_type='Advance' AND status IN ('Paid','RECEIPT_AWAITED','RECEIPT_UPLOADED')`, [s.id]).c,
      receipts_overdue: get(`SELECT COUNT(*) c FROM expense_requests WHERE payee_id=? AND payee_type='staff' AND status='RECEIPT_AWAITED' AND receipt_due < date('now')`, [s.id]).c,
      last_payout: get(`SELECT paid_at, amount, category FROM expense_requests WHERE payee_id=? AND payee_type='staff' AND paid_at IS NOT NULL ORDER BY paid_at DESC LIMIT 1`, [s.id]),
    }));
  const vendors = all(`SELECT * FROM vendors WHERE status='Active' AND (name LIKE ? OR category LIKE ? OR contact LIKE ?) ORDER BY name LIMIT 6`, [q, q, q])
    .map(v => ({ type: "vendor", id: v.id, name: v.name, role: `Vendor · ${v.category}`, employee_id: v.code, phone: v.phone, department: v.category, open_advances: 0, receipts_overdue: 0, last_payout: null }));
  res.json(ok({ payees: [...staff, ...vendors] }));
});

/* ============================ policy preview (live chip) ============================ */
r.get("/api/finance/v2/policy/preview", requireAuth(FIN), (req, res) => {
  const amount = Number(req.query.amount || 0);
  if (!(amount > 0)) return res.json(ok({ amount: 0, policy: null, budget: null }));
  const policy = evaluatePolicy({
    amount, payeeName: clean(req.query.payee) || "", category: clean(req.query.category) || "",
    costCenter: clean(req.query.cost_center) || "", excludeId: req.query.exclude,
  });
  const line = findBudgetLine(clean(req.query.cost_center) || "", clean(req.query.category) || "");
  const view = budgetView(line);
  const budget = view ? { line: `${view.cost_center} / ${view.category}`, remaining: view.remaining, remaining_after: r2(view.remaining - amount), burn_pct: view.burn_pct, status: view.status } : null;
  res.json(ok({ amount, policy, budget }));
});

r.get("/api/finance/v2/approval-policy", requireAuth(FIN), (req, res) => {
  res.json(ok({ ...currentPolicy(), threshold: FIN_SETTINGS.threshold(), splitbill_days: FIN_SETTINGS.splitBillDays() }));
});
r.put("/api/finance/v2/approval-policy", requireAuth(["School Admin"]), (req, res) => {
  const b = req.body || {};
  if (b.threshold === undefined) return res.status(400).json(fail("threshold is required"));
  const t = Number(b.threshold);
  if (!(t >= 0)) return res.status(400).json(fail("Threshold must be zero or positive"));
  run("UPDATE settings SET value=? WHERE key='finance.threshold'", [String(t)]);
  // New version: re-derive band bounds around the new threshold
  const cur = currentPolicy();
  const v = cur.version + 1;
  const bands = [
    [0, 0, t, "[]", `Auto-approved by policy (≤ ₹${t.toLocaleString("en-IN")})`, 0],
    [1, t + 0.01, 25000, '["HOD","Principal","School Admin"]', "Department Head approval", 24],
    [2, 25000.01, 100000, '["Principal","School Admin"]', "Department Head + Principal approval", 36],
    [3, 100000.01, null, '["School Admin"]', "Department Head + Principal + Chairman approval", 48],
  ];
  for (const [band, min, max, roles, label, sla] of bands) {
    run("INSERT INTO approval_policies (version, band, min_amount, max_amount, approver_roles, label, sla_hours, effective_from, created_at) VALUES (?,?,?,?,?,?,?,date('now'),datetime('now'))",
      [v, band, min, max, roles, label, sla]);
  }
  auditEvent(req, "POLICY_CHANGE", "approval_policy", v, { threshold: t }, b.reason);
  res.json(ok({ version: v, threshold: t, note: `Policy v${v} active — existing requests keep their snapshot.` }));
});

/* ============================ expense request lifecycle ============================ */
const EXPENSE_CATEGORIES = ["Transport Fuel", "Stationery", "Lab Equipment", "Event Management", "IT Purchase", "Furniture", "Maintenance", "Sports Equipment", "Other"];
const PAY_MODES = ["Cash", "UPI", "Bank Transfer", "Cheque", "Fuel Card", "Other"];

r.post("/api/finance/v2/expense-requests", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const amount = r2(b.amount);
  const costCenter = clean(b.cost_center), category = clean(b.category), payeeName = clean(b.payee_name);
  const purpose = clean(b.purpose || b.description);
  const errs = [];
  if (!costCenter) errs.push("Department is required");
  if (!EXPENSE_CATEGORIES.includes(category)) errs.push("Category is required");
  if (!payeeName) errs.push("Payee is required");
  if (!(amount > 0)) errs.push("Amount must be greater than zero");
  if (purpose.length < 5) errs.push("Purpose must be at least 5 characters");
  if (/fuel/i.test(category) && !clean(b.vehicle_no)) errs.push("Vehicle is required for fuel payouts");
  const litres = b.litres ? Number(b.litres) : null, rate = b.rate ? Number(b.rate) : null;
  if (litres && rate && Math.abs(litres * rate - amount) > Math.max(2, amount * 0.02)) errs.push(`Litres × rate (₹${r2(litres * rate)}) does not match the amount within tolerance`);
  const mode = PAY_MODES.includes(b.payment_mode) ? b.payment_mode : "Cash";
  if (mode !== "Cash" && !clean(b.payment_ref) && b.submit_release) errs.push(`Reference is mandatory for ${mode}`);
  if (errs.length) return res.status(400).json(fail(errs.join(" · ")));

  // idempotency
  if (b.idempotency_key) {
    const existing = get("SELECT * FROM expense_requests WHERE idempotency_key=?", [b.idempotency_key]);
    if (existing) return res.json(ok({ request: existing, duplicate: true, note: "This exact request was already submitted (idempotency key matched)." }));
  }

  // policy + budget
  const policy = evaluatePolicy({ amount, payeeName, category, costCenter });
  const line = findBudgetLine(costCenter, category);
  const view = budgetView(line);
  const overBudget = view ? r2(view.remaining - amount) < 0 : false;
  if (overBudget) {
    const pol = FIN_SETTINGS.overBudgetPolicy();
    if (pol === "block" && !clean(b.override_reason)) {
      return res.status(409).json(fail(`${view.cost_center} / ${view.category} has only ₹${view.remaining.toLocaleString("en-IN")} remaining. Over-budget policy is set to block — an override reason is required.`));
    }
    if (!clean(b.override_reason)) {
      return res.status(409).json(fail(`Over budget: only ₹${view.remaining.toLocaleString("en-IN")} remains on ${view.cost_center} / ${view.category}. Confirm with an override reason to submit for higher approval.`));
    }
  }

  const n = get("SELECT COUNT(*) c FROM expense_requests").c + 1;
  const code = `EXP-2026-${pad(n)}`;
  const state = policy.state; // AUTO_APPROVED | PENDING_APPROVAL
  const payoutType = b.payout_type === "Reimbursement" ? "Reimbursement" : "Advance";
  const cols = {
    request_code: code, cost_center: costCenter, category, amount, description: purpose, status: state,
    requested_by: req.user.name, payee_type: b.payee_type || "other", payee_name: payeeName,
    vehicle_no: clean(b.vehicle_no) || null, litres, rate, payout_type: payoutType, payment_mode: mode,
    payment_ref: clean(b.payment_ref) || null, policy_snapshot: JSON.stringify(policy.snapshot),
    policy_state: state, budget_id: line?.id || null, idempotency_key: clean(b.idempotency_key) || null,
    override_reason: clean(b.override_reason) || null,
  };
  if (b.payee_type === "vendor") cols.vendor_id = int(b.payee_id) || null;
  if (b.payee_type) cols.payee_id = int(b.payee_id) || null;
  const colNames = Object.keys(cols);
  const id = run(
    `INSERT INTO expense_requests (${colNames.join(", ")}, requested_at) VALUES (${colNames.map(() => "?").join(", ")}, datetime('now'))`,
    colNames.map(k => cols[k])
  ).lastInsertRowid;

  if (state === "AUTO_APPROVED") {
    // commit budget immediately (handoff figure 2: approval -> budget COMMIT)
    if (line) { adjustBudget(line.id, "committed", amount); budgetMove(line.id, "commit", amount, code, "expense_request", req.user.name); }
    // band 0 = submit & generate invoice in one go (Payout Desk counter flow)
    const advice = issueAdvice(req, { id, code, costCenter, category, amount, payeeName, payeeId: int(b.payee_id) || null, payeeType: b.payee_type || "other", vehicleNo: clean(b.vehicle_no) || null, purpose, mode, policy, budget: view, payoutType: b.payout_type === "Reimbursement" ? "Reimbursement" : "Advance" });
    notifyDept(req, { code, costCenter, category, amount, payeeName, state });
    auditEvent(req, "EXPENSE_AUTO_APPROVED", "expense_request", id, { code, amount, band: policy.band, threshold: policy.threshold, split_bill_total: policy.split_bill_total });
    return res.json(ok({ request: get("SELECT * FROM expense_requests WHERE id=?", [id]), policy, budget: view, advice, state }));
  }
  notifyDept(req, { code, costCenter, category, amount, payeeName, state });
  auditEvent(req, "EXPENSE_SUBMITTED", "expense_request", id, { code, amount, band: policy.band, split_bill_total: policy.split_bill_total });
  res.json(ok({ request: get("SELECT * FROM expense_requests WHERE id=?", [id]), policy, budget: view, advice: null, state }));
});

function notifyDept(req, { code, costCenter, category, amount, payeeName, state }) {
  const owner = deptOwnerUserId(costCenter, category);
  if (owner) notifyUser(owner,
    state === "AUTO_APPROVED" ? `Payout approved — ${code}` : `Approval needed — ${code}`,
    `₹${amount.toLocaleString("en-IN")} · ${category} · ${costCenter} · payee ${payeeName}. ${state === "AUTO_APPROVED" ? "Auto-approved by policy; payout advice is ready." : "Waiting for approval (SLA applies)."}`,
    "finance", { module: "finance", view: "planning", params: { tab: "expenses" } });
}

function issueAdvice(req, e) {
  const adviceNo = nextCode("payout_advices", "PA", 5);
  const doc = {
    school: schoolMeta(), advice_no: adviceNo, issued_at: nowLocal(),
    payee: { name: e.payeeName, id: e.payeeId, type: e.payeeType }, vehicle: e.vehicleNo,
    department: e.costCenter, category: e.category, purpose: e.purpose, amount: e.amount,
    mode: e.mode, payout_type: e.payoutType,
    policy: e.policy ? { version: e.policy.version, band: e.policy.band, label: e.policy.label, approvers: e.policy.approvers } : null,
    budget: e.budget ? { line: `${e.budget.cost_center} / ${e.budget.category}`, remaining: e.budget.remaining } : null,
    request_code: e.code, signatures: ["Prepared by", "Verified by", "Approved by", "Received by (payee)"],
  };
  const hash = sha256(JSON.stringify(doc));
  run("INSERT INTO payout_advices (advice_no, request_id, issued_at, issued_by, doc_json, sha256) VALUES (?,?,?,?,?,?)",
    [adviceNo, e.id, nowLocal(), req.user.name, JSON.stringify(doc), hash]);
  run("UPDATE expense_requests SET advice_no=? WHERE id=?", [adviceNo, e.id]);
  return { advice_no: adviceNo, doc, sha256: hash };
}

// Approval inbox — canonical states, legacy rows mapped, SoD + role decisions allowed
r.get("/api/finance/v2/expense-requests", requireAuth(FIN), (req, res) => {
  const scope = req.query.scope || "all";
  let where = "1=1", params = [];
  if (scope === "waiting") where += " AND e.status IN ('Submitted','Pending Approval','PENDING_APPROVAL','RETURNED')";
  if (scope === "mine") where += " AND e.requested_by = ?";
  if (req.query.status) { where += " AND e.status = ?"; params.push(req.query.status); }
  if (req.query.q) { const s = `%${clean(req.query.q)}%`; where += " AND (e.request_code LIKE ? OR e.payee_name LIKE ? OR e.description LIKE ?)"; params.push(s, s, s); }
  const threshold = FIN_SETTINGS.threshold();
  const rows = all(`SELECT e.* FROM expense_requests e WHERE ${where} ORDER BY e.id DESC LIMIT 200`, params).map(e => {
    const { state, legacy } = canonicalState(e);
    const policy = e.policy_snapshot ? JSON.parse(e.policy_snapshot) : null;
    const bud = e.budget_id ? budgetView(get("SELECT * FROM budgets WHERE id=?", [e.budget_id])) : null;
    const approvers = state === "PENDING_APPROVAL" && !legacy ? JSON.parse(get("SELECT approver_roles FROM approval_policies WHERE version=? AND band=?", [policy?.version || 1, policy?.band || 1])?.approver_roles || "[]") : ["HOD", "Principal", "School Admin"];
    const canDecide = state === "PENDING_APPROVAL" && approvers.includes(req.user.role) && e.requested_by !== req.user.name;
    const ageDays = e.requested_at ? Math.floor((Date.now() - new Date(e.requested_at + "Z").getTime()) / 86400000) : null;
    return {
      ...e, state, legacy, policy, budget: bud ? { line: `${bud.cost_center} / ${bud.category}`, remaining: bud.remaining } : null,
      approvers: state === "PENDING_APPROVAL" ? approvers : [], can_decide: canDecide,
      age_days: ageDays, sla_hours: policy?.sla_hours ?? 24,
      auto_eligible: state === "PENDING_APPROVAL" && e.amount <= threshold,
      advice_issued: !!e.advice_no,
    };
  });
  res.json(ok({ requests: rows, threshold }));
});

r.get("/api/finance/v2/expenses/:id/detail", requireAuth(FIN), (req, res) => {
  const e = get("SELECT * FROM expense_requests WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Request not found", 404));
  const { state, legacy } = canonicalState(e);
  const advice = get("SELECT * FROM payout_advices WHERE request_id=? ORDER BY id DESC LIMIT 1", [e.id]);
  const steps = all("SELECT * FROM approval_steps WHERE request_id=? ORDER BY id", [e.id]);
  const receipts = all("SELECT * FROM receipt_documents WHERE request_id=? ORDER BY id", [e.id]);
  const settlement = get("SELECT * FROM settlements WHERE request_id=? ORDER BY id DESC LIMIT 1", [e.id]);
  const voucher = e.payment_ref ? null : null; // voucher linkage via narration search
  const voucherNo = advice ? get("SELECT voucher_no FROM vouchers WHERE narration LIKE ?", [`%${e.request_code}%`]) : null;
  const events = all("SELECT actor, action, detail, created_at FROM audit_events WHERE entity='expense_request' AND entity_id=? ORDER BY id", [String(e.id)]);
  const budget = e.budget_id ? budgetView(get("SELECT * FROM budgets WHERE id=?", [e.budget_id])) : null;
  const movements = e.budget_id ? all("SELECT * FROM budget_movements WHERE budget_id=? ORDER BY id", [e.budget_id]) : [];
  res.json(ok({ request: { ...e, state, legacy }, advice: advice ? { ...advice, doc: JSON.parse(advice.doc_json) } : null,
    steps, receipts, settlement, voucher_no: voucherNo?.voucher_no || null, events, budget, movements }));
});

r.post("/api/finance/v2/expense-requests/:id/decision", requireAuth(["School Admin", "Principal", "HOD", "Registrar"]), (req, res) => {
  const e = get("SELECT * FROM expense_requests WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Request not found", 404));
  const { state } = canonicalState(e);
  if (!["PENDING_APPROVAL"].includes(state)) return res.status(409).json(fail(`Request is ${state.replace(/_/g, " ").toLowerCase()} — no decision pending`));
  const decision = req.body?.decision;
  if (!["approve", "reject", "return"].includes(decision)) return res.status(400).json(fail("decision must be approve, reject or return"));
  const reason = clean(req.body?.reason);
  if (decision !== "approve" && reason.length < 3) return res.status(400).json(fail(`A reason is mandatory for ${decision}`));
  const policy = e.policy_snapshot ? JSON.parse(e.policy_snapshot) : null;
  const threshold = FIN_SETTINGS.threshold();
  let approvers = ["HOD", "Principal", "School Admin"];
  if (policy) {
    const band = get("SELECT approver_roles FROM approval_policies WHERE version=? AND band=?", [policy.version, policy.band]);
    if (band) approvers = JSON.parse(band.approver_roles);
  }
  // segregation of duties: requester never approves their own request
  if (e.requested_by === req.user.name) return res.status(403).json(fail("You requested this payout — segregation of duties blocks self-approval. It needs another approver."));
  const viaPolicy = e.amount <= threshold; // legacy rows at/below threshold get recorded as policy approvals
  if (!approvers.includes(req.user.role) && !(viaPolicy && ["School Admin", "Principal"].includes(req.user.role))) {
    return res.status(403).json(fail(`This band needs one of: ${approvers.join(", ")}`));
  }
  const bud = e.budget_id ? get("SELECT * FROM budgets WHERE id=?", [e.budget_id]) : null;

  if (decision === "approve") {
    const newState = viaPolicy ? "AUTO_APPROVED" : "APPROVED";
    run("UPDATE expense_requests SET status=?, decided_by=?, decided_at=datetime('now'), decision_note=? WHERE id=?",
      [newState, req.user.name, viaPolicy ? `Approved by policy v${policy?.version || 1} (≤ ₹5,000 rule) — recorded by ${req.user.name}` : reason || null, e.id]);
    run("INSERT INTO approval_steps (request_id, tier, approver_role, approver_name, decision, reason, decided_at, via) VALUES (?,?,?,?,?,?,datetime('now'),?)",
      [e.id, policy?.band ?? 1, req.user.role, req.user.name, "approve", viaPolicy ? "policy v" + (policy?.version || 1) : reason, "web"]);
    if (bud) { adjustBudget(bud.id, "committed", e.amount); budgetMove(bud.id, "commit", e.amount, e.request_code, "expense_request", req.user.name); }
    // advice + voucher on approval (handoff figure 2)
    const advice = issueAdvice(req, { id: e.id, code: e.request_code, costCenter: e.cost_center, category: e.category, amount: e.amount,
      payeeName: e.payee_name, payeeId: e.payee_id, payeeType: e.payee_type, vehicleNo: e.vehicle_no, purpose: e.description,
      mode: e.payment_mode || "Cash", policy: policy ? { version: policy.version, band: policy.band, label: `Approved by ${req.user.name} (${req.user.role})`, approvers } : null,
      budget: budgetView(bud), payoutType: e.payout_type });
    postVoucher({ kind: "Payment", amount: e.amount, narration: `${e.request_code} — ${e.category} — ${e.payee_name}`, userId: req.user.id,
      lines: [{ account_id: ACC("Transport") || ACC("Expenses"), debit: e.amount }, { account_id: ACC("Cash"), credit: e.amount }] });
    const owner = deptOwnerUserId(e.cost_center, e.category);
    if (owner) notifyUser(owner, `Payout approved — ${e.request_code}`, `₹${e.amount.toLocaleString("en-IN")} · ${e.category} · payee ${e.payee_name}. Payout advice ${advice.advice_no} is ready; release the payment when ready.`, "finance", { module: "finance", view: "planning", params: { tab: "expenses" } });
    auditEvent(req, viaPolicy ? "EXPENSE_AUTO_APPROVED" : "EXPENSE_APPROVED", "expense_request", e.id, { code: e.request_code, amount: e.amount, via_policy: viaPolicy }, reason || undefined);
    return res.json(ok({ status: newState, advice_no: advice.advice_no, note: viaPolicy ? "Recorded as auto-approved by policy (amount at/below threshold)." : `Approved — advice ${advice.advice_no} generated and budget committed.` }));
  }
  const newState = decision === "reject" ? "Rejected" : "RETURNED";
  run("UPDATE expense_requests SET status=?, decided_by=?, decided_at=datetime('now'), decision_note=? WHERE id=?", [newState, req.user.name, reason, e.id]);
  run("INSERT INTO approval_steps (request_id, tier, approver_role, approver_name, decision, reason, decided_at, via) VALUES (?,?,?,?,?,?,datetime('now'),'web')",
    [e.id, policy?.band ?? 1, req.user.role, req.user.name, decision, reason]);
  auditEvent(req, `EXPENSE_${decision.toUpperCase()}`, "expense_request", e.id, { code: e.request_code, amount: e.amount }, reason);
  res.json(ok({ status: newState, note: decision === "reject" ? "Rejected — no budget was committed." : "Returned to the requester for correction." }));
});

// Release payment (after approval). Idempotent. Budget commit -> actual.
r.post("/api/finance/v2/expense-requests/:id/payout", requireAuth(FIN), async (req, res) => {
  const e = get("SELECT * FROM expense_requests WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Request not found", 404));
  const { state } = canonicalState(e);
  if (["Paid", "RECEIPT_AWAITED", "RECEIPT_UPLOADED", "SETTLED", "CLOSED"].includes(e.status)) {
    return res.json(ok({ already_paid: true, status: e.status, note: "Payment already released for this request." }));
  }
  if (!["AUTO_APPROVED", "APPROVED"].includes(state)) return res.status(409).json(fail(`Payment can only be released after approval (current state: ${state.replace(/_/g, " ").toLowerCase()})`));
  const b = req.body || {};
  const mode = PAY_MODES.includes(b.payment_mode) ? b.payment_mode : (e.payment_mode || "Cash");
  const ref = clean(b.payment_ref);
  if (mode !== "Cash" && !ref) return res.status(400).json(fail(`Reference is mandatory for ${mode} payouts`));
  const ack = mode === "Cash" ? (["otp", "signature"].includes(b.handover_ack) ? b.handover_ack : "signature") : null;
  const dueDays = FIN_SETTINGS.receiptDueDays();
  const nextState = e.payout_type === "Advance" ? "RECEIPT_AWAITED" : "PAID";
  run(`UPDATE expense_requests SET status=?, payment_mode=?, payment_ref=?, handover_ack=?, paid_at=datetime('now'),
    receipt_due=date('now','+${int(dueDays)} day') WHERE id=?`, [nextState, mode, ref || null, ack, e.id]);
  const bud = e.budget_id ? get("SELECT * FROM budgets WHERE id=?", [e.budget_id]) : null;
  if (bud) {
    adjustBudget(bud.id, "committed", -e.amount);
    adjustBudget(bud.id, "actual", e.amount);
    budgetMove(bud.id, "spend", e.amount, e.request_code, "expense_request", req.user.name);
  }
  const owner = deptOwnerUserId(e.cost_center, e.category);
  if (owner) notifyUser(owner, `Payment released — ${e.request_code}`, `₹${e.amount.toLocaleString("en-IN")} paid to ${e.payee_name} by ${mode}. ${e.payout_type === "Advance" ? `Receipt due in ${dueDays} days.` : "Reimbursement paid."}`, "finance", { module: "finance", view: "planning", params: { tab: "receipts" } });
  auditEvent(req, "PAYOUT_RELEASED", "expense_request", e.id, { code: e.request_code, amount: e.amount, mode, ref, ack, budget: bud ? `${bud.cost_center}/${bud.category}` : null });
  // One connected ledger: the payout posts a balanced voucher automatically
  // (Dr expense head by category, Cr Cash/Bank) — idempotent per request.
  try {
    const { emitPostingEvent } = await import("./accountingV2.js");
    await emitPostingEvent({
      source_module: "Payout Desk", source_id: `payout:${e.request_code}`, event_type: "payout.released",
      payload: { amount: e.amount, mode, date: new Date().toISOString().slice(0, 10),
        narration: `Payout ${e.request_code} — ${e.payee_name} (${e.category})`,
        category_account: CATEGORY_ACCOUNT[e.category] || null, account_id: null,
        source_url: null },
      actor: req.user?.name,
    });
  } catch (err) { console.warn("[payout->ledger]", err.message); }
  res.json(ok({ status: nextState, receipt_due_days: dueDays, note: e.payout_type === "Advance" ? `Paid — receipt expected within ${dueDays} days.` : "Reimbursement paid." }));
});

/* ---------- receipts (upload + VLM OCR assist + settlement) ---------- */
r.post("/api/finance/v2/expense-requests/:id/receipts", requireAuth(FIN), (req, res) => {
  const e = get("SELECT * FROM expense_requests WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Request not found", 404));
  if (!["RECEIPT_AWAITED", "RECEIPT_UPLOADED", "PAID"].includes(e.status)) return res.status(409).json(fail("Receipts are expected only after a payment is released (advance flow) or for reimbursements"));
  const b = req.body || {};
  const data = String(b.data_base64 || "");
  if (!data) return res.status(400).json(fail("No file received — attach the receipt photo or PDF"));
  let buf;
  try { buf = Buffer.from(data, "base64"); } catch { return res.status(400).json(fail("File could not be decoded")); }
  if (buf.length > 15 * 1024 * 1024) return res.status(400).json(fail("Receipts are limited to 15 MB"));
  const sha = sha256(buf);
  if (get("SELECT id FROM receipt_documents WHERE sha256=?", [sha])) {
    auditEvent(req, "RECEIPT_DUPLICATE_BLOCKED", "expense_request", e.id, { code: e.request_code, sha256: sha.slice(0, 16) });
    return res.status(409).json(fail("This exact file was already uploaded (duplicate hash blocked)"));
  }
  const safeName = String(b.filename || "receipt").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const path = join(RECEIPT_DIR, `${e.request_code}_${Date.now()}_${safeName}`);
  try { mkdirSync(RECEIPT_DIR, { recursive: true }); writeFileSync(path, buf); } catch { return res.status(500).json(fail("Could not store the receipt privately — please retry", 500)); }
  const id = run("INSERT INTO receipt_documents (request_id, filename, storage_path, sha256, uploaded_by, uploaded_at, actual_amount, status) VALUES (?,?,?,?,datetime('now'),?,?,'uploaded')",
    [e.id, safeName, path, sha, req.user.name, b.actual_amount ? r2(b.actual_amount) : null]).lastInsertRowid;
  run("UPDATE expense_requests SET status='RECEIPT_UPLOADED' WHERE id=?", [e.id]);
  auditEvent(req, "RECEIPT_UPLOADED", "expense_request", e.id, { code: e.request_code, file: safeName, sha256: sha.slice(0, 16) });
  res.json(ok({ receipt_id: id, sha256: sha, note: "Receipt stored. Run the reader for OCR-assisted fields, then settle." }));
});

// OCR assist — real VLM read of the stored receipt (same engine as the admission form scanner).
let _zaiPromise = null;
async function zaiClient() {
  if (!_zaiPromise) _zaiPromise = import("z-ai-web-dev-sdk").then(m => m.default.create());
  return _zaiPromise;
}
r.post("/api/finance/v2/receipts/:id/ocr", requireAuth(FIN), async (req, res) => {
  const doc = get("SELECT * FROM receipt_documents WHERE id=?", [req.params.id]);
  if (!doc) return res.status(404).json(fail("Receipt not found", 404));
  const e = get("SELECT * FROM expense_requests WHERE id=?", [doc.request_id]);
  try {
    const buf = readFileSync(doc.storage_path);
    const mime = /\.png$/i.test(doc.filename) ? "image/png" : /\.webp$/i.test(doc.filename) ? "image/webp" : /\.pdf$/i.test(doc.filename) ? "application/pdf" : "image/jpeg";
    const zai = await zaiClient();
    const resp = await zai.chat.completions.createVision({
      messages: [{ role: "user", content: [
        { type: "text", text: `You are reading a fuel/expense receipt or invoice (photo or scan) for a school payout ${e.request_code}. Extract: date (YYYY-MM-DD), vendor (petrol pump / shop name), gstin, total (number, rupees), litres (number or null), rate (rupees per litre or null), invoice_no. Reply with STRICT JSON only: {"fields":{...},"confidence":{"field":0-100,...},"warnings":[...]}. Use null when unsure — never guess.` },
        { type: "image_url", image_url: { url: `data:${mime};base64,${buf.toString("base64")}` } },
      ] }],
      thinking: { type: "disabled" },
    });
    let out = String(resp.choices?.[0]?.message?.content || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
    const first = out.indexOf("{"), last = out.lastIndexOf("}");
    const parsed = JSON.parse(out.slice(first, last + 1));
    const fields = parsed.fields || {}, confidence = parsed.confidence || {};
    for (const k of Object.keys(fields)) if (!(k in confidence)) confidence[k] = fields[k] ? 80 : 0;
    const warnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
    // sanity + match checks (handoff §6 edge cases)
    const checks = [];
    const total = Number(fields.total);
    if (total && e.amount) checks.push({ check: "amount vs payout", ok: Math.abs(total - e.amount) <= Math.max(2, e.amount * 0.02), detail: `receipt ₹${total} vs payout ₹${e.amount}` });
    if (fields.litres && fields.rate) checks.push({ check: "litres × rate", ok: Math.abs(fields.litres * fields.rate - (total || e.amount)) <= Math.max(2, (total || e.amount) * 0.02), detail: `${fields.litres} L × ₹${fields.rate}` });
    if (fields.date) {
      if (e.paid_at) checks.push({ check: "receipt after payout", ok: fields.date >= e.paid_at.slice(0, 10), detail: `receipt ${fields.date} vs paid ${e.paid_at.slice(0, 10)}` });
      checks.push({ check: "receipt date sane", ok: fields.date <= todayLocal(), detail: fields.date });
    }
    const matched = checks.length ? checks.every(c => c.ok) : false;
    const matchScore = checks.length ? Math.round(checks.filter(c => c.ok).length / checks.length * 100) : null;
    const ocr = { model_version: "GLM-V (z-ai vision)", fields, confidence, warnings, checks, matched, match_score: matchScore };
    run("UPDATE receipt_documents SET ocr_json=?, confidence=?, actual_amount=COALESCE(?, actual_amount) WHERE id=?",
      [JSON.stringify(ocr), Math.round(Object.values(confidence).reduce((a, x) => a + x, 0) / Math.max(1, Object.keys(confidence).length)), total || null, doc.id]);
    auditEvent(req, "RECEIPT_OCR", "expense_request", e.id, { code: e.request_code, fields, match_score: matchScore });
    res.json(ok({ ocr }));
  } catch (err) {
    res.status(503).json(fail(`Receipt reader unavailable right now (${String(err.message || err).slice(0, 120)}) — enter the fields manually; the upload itself is safe.` , 503));
  }
});

r.post("/api/finance/v2/expense-requests/:id/settle", requireAuth(FIN), (req, res) => {
  const e = get("SELECT * FROM expense_requests WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Request not found", 404));
  if (!["RECEIPT_UPLOADED", "RECEIPT_AWAITED"].includes(e.status)) return res.status(409).json(fail("Settle after the payment is released and a receipt is on file"));
  const b = req.body || {};
  const actual = r2(b.actual_amount);
  if (!(actual >= 0)) return res.status(400).json(fail("Actual amount is required"));
  const delta = r2(actual - e.amount);
  let kind = "exact";
  if (delta < -0.01) kind = "refund_due"; else if (delta > 0.01) kind = "extra_due";
  let voucherNo = null;
  if (kind === "refund_due") {
    // payee returns the balance — receipt voucher (money back into cash/bank)
    const v = postVoucher({ kind: "Receipt", amount: -delta, narration: `${e.request_code} settlement — balance returned by ${e.payee_name}`, userId: req.user.id,
      lines: [{ account_id: ACC("Cash"), debit: -delta }, { account_id: ACC("Transport") || ACC("Expenses"), credit: -delta }] });
    voucherNo = v.voucher_no;
  } else if (kind === "extra_due") {
    // extra spend above the advance — policy-checked on the CUMULATIVE total (handoff edge case)
    const policy = evaluatePolicy({ amount: actual, payeeName: e.payee_name, category: e.category, costCenter: e.cost_center, excludeId: e.id });
    if (policy.state === "PENDING_APPROVAL") {
      return res.status(409).json(fail(`The extra ₹${delta.toLocaleString("en-IN")} takes the cumulative payout to ₹${actual.toLocaleString("en-IN")} — above the ₹${FIN_SETTINGS.threshold().toLocaleString("en-IN")} threshold, so it needs ${policy.approvers.join(" / ")} approval. Record it as a new reimbursement instead.`));
    }
    const v = postVoucher({ kind: "Payment", amount: delta, narration: `${e.request_code} settlement — extra reimbursed to ${e.payee_name}`, userId: req.user.id,
      lines: [{ account_id: ACC("Transport") || ACC("Expenses"), debit: delta }, { account_id: ACC("Cash"), credit: delta }] });
    voucherNo = v.voucher_no;
  }
  const id = run("INSERT INTO settlements (request_id, advance_amount, actual_amount, delta, kind, voucher_no, settled_by, settled_at) VALUES (?,?,?,?,?,?,?,datetime('now'))",
    [e.id, e.amount, actual, delta, kind, voucherNo, req.user.name]).lastInsertRowid;
  run("UPDATE expense_requests SET status='SETTLED' WHERE id=?", [e.id]);
  const bud = e.budget_id ? get("SELECT * FROM budgets WHERE id=?", [e.budget_id]) : null;
  if (bud && Math.abs(delta) > 0.01) { adjustBudget(bud.id, "actual", delta); budgetMove(bud.id, "adjust", delta, e.request_code, "settlement", req.user.name); }
  auditEvent(req, "SETTLEMENT", "expense_request", e.id, { code: e.request_code, kind, advance: e.amount, actual, delta, voucher: voucherNo });
  res.json(ok({ settlement_id: id, kind, delta, voucher_no: voucherNo,
    note: kind === "exact" ? "Settled — advance fully accounted." : kind === "refund_due" ? `Settled — ₹${(-delta).toLocaleString("en-IN")} returned by the payee (receipt voucher ${voucherNo}).` : `Settled — extra ₹${delta.toLocaleString("en-IN")} reimbursed (voucher ${voucherNo}).` }));
});

r.post("/api/finance/v2/expense-requests/:id/cancel", requireAuth(FIN), (req, res) => {
  const e = get("SELECT * FROM expense_requests WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Request not found", 404));
  const reason = clean(req.body?.reason);
  if (reason.length < 3) return res.status(400).json(fail("A cancellation reason is mandatory (financial records are never silently removed)"));
  const paid = e.paid_at !== null;
  let voucherNo = null;
  if (paid) {
    const v = postVoucher({ kind: "Journal", amount: e.amount, narration: `REVERSAL — ${e.request_code} cancelled: ${reason}`, userId: req.user.id,
      lines: [{ account_id: ACC("Transport") || ACC("Expenses"), debit: e.amount }, { account_id: ACC("Cash"), credit: e.amount }] });
    voucherNo = v.voucher_no;
  }
  const bud = e.budget_id ? get("SELECT * FROM budgets WHERE id=?", [e.budget_id]) : null;
  if (bud) {
    if (paid) { adjustBudget(bud.id, "actual", -e.amount); budgetMove(bud.id, "adjust", -e.amount, e.request_code, "reversal", req.user.name); }
    else if (["AUTO_APPROVED", "APPROVED", "PENDING_APPROVAL", "Submitted", "Pending Approval"].includes(e.status)) {
      adjustBudget(bud.id, "committed", -e.amount); budgetMove(bud.id, "release", e.amount, e.request_code, "cancel", req.user.name);
    }
  }
  run("UPDATE expense_requests SET status='Cancelled', decision_note=?, decided_by=?, decided_at=datetime('now') WHERE id=?", [reason, req.user.name, e.id]);
  auditEvent(req, "EXPENSE_CANCELLED", "expense_request", e.id, { code: e.request_code, reversal_voucher: voucherNo }, reason);
  res.json(ok({ status: "Cancelled", reversal_voucher: voucherNo, note: paid ? `Cancelled — reversal voucher ${voucherNo} posted; the original records stay.` : "Cancelled before payment — budget commitment released." }));
});

/* ============================ budgets (lines + transfers + ledger) ============================ */
r.get("/api/finance/v2/budgets", requireAuth(FIN), (req, res) => {
  const budgets = all("SELECT * FROM budgets ORDER BY cost_center, category").map(budgetView);
  res.json(ok({ budgets, movements: all("SELECT * FROM budget_movements ORDER BY id DESC LIMIT 300"), costCenters: [...new Set(all("SELECT cost_center FROM budgets").map(x => x.cost_center))], categories: [...new Set(all("SELECT category FROM budgets").map(x => x.category))] }));
});
r.post("/api/finance/v2/budgets", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  const cc = clean(b.cost_center), cat = clean(b.category), amount = r2(b.allocated ?? b.budgeted);
  if (!cc || !cat) return res.status(400).json(fail("Cost center and category are required"));
  if (!(amount > 0)) return res.status(400).json(fail("Allocated amount must be positive"));
  const existing = get("SELECT * FROM budgets WHERE cost_center=? AND category=?", [cc, cat]);
  if (existing) return res.status(409).json(fail(`${cc} / ${cat} already exists — use a transfer or edit the line (versioned)`));
  const id = run("INSERT INTO budgets (fiscal_year, cost_center, category, budgeted, actual, committed, status, owner, created_at) VALUES ('FY 2026-27',?,?,?,0,0,'Approved',?,datetime('now'))",
    [cc, cat, amount, b.owner || req.user.name]).lastInsertRowid;
  budgetMove(id, "adjust", amount, "budget-line-created", "budgets", req.user.name);
  auditEvent(req, "BUDGET_LINE_CREATE", "budgets", id, { cost_center: cc, category: cat, allocated: amount });
  res.json(ok({ id }));
});
r.post("/api/finance/v2/budget-transfers", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  const from = get("SELECT * FROM budgets WHERE id=?", [b.from_budget_id]);
  const to = get("SELECT * FROM budgets WHERE id=?", [b.to_budget_id]);
  const amount = r2(b.amount);
  const reason = clean(b.reason);
  if (!from || !to) return res.status(404).json(fail("Both budget lines are required", 404));
  if (from.id === to.id) return res.status(400).json(fail("From and to must be different lines"));
  if (!(amount > 0)) return res.status(400).json(fail("Transfer amount must be positive"));
  if (reason.length < 3) return res.status(400).json(fail("A transfer reason is mandatory (paired movements, never history edits)"));
  const fromView = budgetView(from);
  if (fromView.remaining < amount) return res.status(409).json(fail(`${from.cost_center} / ${from.category} has only ₹${fromView.remaining.toLocaleString("en-IN")} remaining — cannot transfer ₹${amount.toLocaleString("en-IN")}`));
  run("UPDATE budgets SET budgeted=ROUND(budgeted-?,2) WHERE id=?", [amount, from.id]);
  run("UPDATE budgets SET budgeted=ROUND(budgeted+?,2) WHERE id=?", [amount, to.id]);
  budgetMove(from.id, "transfer", -amount, `TRF->${to.id}`, "budget_transfer", req.user.name);
  budgetMove(to.id, "transfer", amount, `TRF<-${from.id}`, "budget_transfer", req.user.name);
  auditEvent(req, "BUDGET_TRANSFER", "budgets", from.id, { from: `${from.cost_center}/${from.category}`, to: `${to.cost_center}/${to.category}`, amount }, reason);
  res.json(ok({ note: `Transferred ₹${amount.toLocaleString("en-IN")} — paired movements recorded, history untouched.` }));
});
r.get("/api/finance/v2/budgets/:id/ledger", requireAuth(FIN), (req, res) => {
  const bud = get("SELECT * FROM budgets WHERE id=?", [req.params.id]);
  if (!bud) return res.status(404).json(fail("Budget line not found", 404));
  const movements = all("SELECT * FROM budget_movements WHERE budget_id=? ORDER BY id", [bud.id]);
  const vouchers = all("SELECT v.voucher_no, v.date, v.amount, v.narration FROM vouchers v WHERE v.narration LIKE ? ORDER BY v.id DESC LIMIT 50", [`%${bud.category}%`]);
  res.json(ok({ budget: budgetView(bud), movements, vouchers }));
});

/* ============================ reimbursements & refunds register ============================ */
const REIM_CATEGORIES = ["Business Expenses", "Insurance Claims", "Government & Taxes", "Fee Refunds"];
r.get("/api/finance/v2/reimbursements", requireAuth(FIN), (req, res) => {
  let where = "1=1", params = [];
  if (req.query.category && REIM_CATEGORIES.includes(req.query.category)) { where += " AND category=?"; params.push(req.query.category); }
  if (req.query.status) { where += " AND status=?"; params.push(req.query.status); }
  if (req.query.q) { const s = `%${clean(req.query.q)}%`; where += " AND (code LIKE ? OR claimant LIKE ? OR counterparty LIKE ?)"; params.push(s, s, s); }
  const rows = all(`SELECT * FROM reimbursements WHERE ${where} ORDER BY id DESC LIMIT 300`, params).map(x => ({ ...x, pending: r2((x.approved ?? x.claimed) - (x.settled || 0)) }));
  const kpis = {
    claimed: r2(rows.reduce((a, x) => a + x.claimed, 0)),
    approved: r2(rows.reduce((a, x) => a + (x.approved || 0), 0)),
    settled: r2(rows.reduce((a, x) => a + (x.settled || 0), 0)),
    pending: rows.filter(x => !["Settled", "Paid", "Received", "Closed"].includes(x.status)).length,
    byCategory: REIM_CATEGORIES.map(c => ({ category: c, count: rows.filter(x => x.category === c).length })),
  };
  res.json(ok({ reimbursements: rows, kpis }));
});
r.post("/api/finance/v2/reimbursements", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const category = REIM_CATEGORIES.includes(b.category) ? b.category : null;
  if (!category) return res.status(400).json(fail(`Category must be one of: ${REIM_CATEGORIES.join(", ")}`));
  const direction = category === "Business Expenses" || category === "Fee Refunds" ? "Payable" : "Receivable";
  const claimed = r2(b.claimed);
  if (!(claimed > 0)) return res.status(400).json(fail("Claimed amount must be positive"));
  if (!clean(b.claimant)) return res.status(400).json(fail("Claimant is required"));
  const code = nextCode("reimbursements", category === "Business Expenses" ? "RE-BE" : category === "Insurance Claims" ? "RE-IC" : category === "Government & Taxes" ? "RE-GT" : "RE-FR", 4);
  const cols = {
    code, category, direction, claimant: clean(b.claimant), counterparty: clean(b.counterparty) || null,
    claim_no: clean(b.claim_no) || null, department: clean(b.department) || null,
    expense_date: clean(b.expense_date) || todayLocal(), claimed,
    status: category === "Fee Refunds" ? "Requested" : direction === "Payable" ? "Claimed" : "Filed",
    request_id: b.request_id ? int(b.request_id) : null, notes: clean(b.notes) || null, created_by: req.user.name,
  };
  const colNames = Object.keys(cols);
  const id = run(
    `INSERT INTO reimbursements (${colNames.join(", ")}, approved, settled, created_at) VALUES (${colNames.map(() => "?").join(", ")}, NULL, 0, datetime('now'))`,
    colNames.map(k => cols[k])
  ).lastInsertRowid;
  auditEvent(req, "REIMBURSEMENT_CREATE", "reimbursements", id, { code, category, claimed, direction });
  res.json(ok({ id, code, direction }));
});
r.post("/api/finance/v2/reimbursements/:id/decision", requireAuth(["School Admin", "Principal", "Accounts"]), (req, res) => {
  const x = get("SELECT * FROM reimbursements WHERE id=?", [req.params.id]);
  if (!x) return res.status(404).json(fail("Claim not found", 404));
  if (!["Claimed", "Filed", "Requested", "Docs requested", "Under review", "Processing"].includes(x.status)) return res.status(409).json(fail(`Claim is already ${x.status}`));
  const approved = r2(req.body?.approved);
  const reason = clean(req.body?.reason);
  if (!(approved >= 0)) return res.status(400).json(fail("Approved amount is required"));
  if (approved > x.claimed + 0.01) return res.status(400).json(fail("Approved amount cannot exceed the claim"));
  if (reason.length < 3) return res.status(400).json(fail("A decision note is required"));
  run("UPDATE reimbursements SET approved=?, status=?, decided_by=?, decided_at=datetime('now'), notes=COALESCE(notes,'')||? WHERE id=?",
    [approved, x.direction === "Payable" ? "Approved" : "Approved", `| ${reason}`, req.user.name, x.id]);
  auditEvent(req, "REIMBURSEMENT_APPROVED", "reimbursements", x.id, { code: x.code, approved }, reason);
  res.json(ok({ status: "Approved" }));
});
r.post("/api/finance/v2/reimbursements/:id/settle", requireAuth(FIN), (req, res) => {
  const x = get("SELECT * FROM reimbursements WHERE id=?", [req.params.id]);
  if (!x) return res.status(404).json(fail("Claim not found", 404));
  if (x.status !== "Approved") return res.status(409).json(fail("Only approved claims can be settled"));
  const mode = PAY_MODES.includes(req.body?.mode) ? req.body.mode : "Bank Transfer";
  const settled = r2(req.body?.settled ?? x.approved);
  // post the voucher: payable = school pays person (Cr cash/bank); receivable = money in (Dr cash/bank)
  const v = x.direction === "Payable"
    ? postVoucher({ kind: "Payment", amount: settled, narration: `${x.code} — ${x.category} — ${x.claimant}`, userId: req.user.id,
        lines: [{ account_id: ACC("Expenses"), debit: settled }, { account_id: ACC("Cash"), credit: settled }] })
    : postVoucher({ kind: "Receipt", amount: settled, narration: `${x.code} — ${x.category} recovered from ${x.counterparty || x.claimant}`, userId: req.user.id,
        lines: [{ account_id: ACC("Cash"), debit: settled }, { account_id: ACC("Other Income"), credit: settled }] });
  run("UPDATE reimbursements SET settled=?, mode=?, voucher_no=?, status=? WHERE id=?",
    [settled, mode, v.voucher_no, x.direction === "Payable" ? "Paid" : "Received", x.id]);
  auditEvent(req, "REIMBURSEMENT_SETTLED", "reimbursements", x.id, { code: x.code, settled, voucher: v.voucher_no, mode });
  res.json(ok({ status: x.direction === "Payable" ? "Paid" : "Received", voucher_no: v.voucher_no }));
});

/* ============================ vouchers + accounts (write side) ============================ */
r.post("/api/finance/v2/vouchers", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const kind = ["Receipt", "Payment", "Contra", "Journal"].includes(b.kind) ? b.kind : null;
  if (!kind) return res.status(400).json(fail("Kind must be Receipt, Payment, Contra or Journal"));
  const lines = (b.lines || []).filter(l => l.account_id && (Number(l.debit) > 0 || Number(l.credit) > 0));
  if (lines.length < 2) return res.status(400).json(fail("A voucher needs at least two lines (balanced double entry)"));
  const dr = r2(lines.reduce((a, l) => a + Number(l.debit || 0), 0));
  const cr = r2(lines.reduce((a, l) => a + Number(l.credit || 0), 0));
  if (Math.abs(dr - cr) > 0.01) return res.status(400).json(fail(`Unbalanced entry — debit ₹${dr.toLocaleString("en-IN")} vs credit ₹${cr.toLocaleString("en-IN")}`));
  if (clean(b.narration).length < 3) return res.status(400).json(fail("Narration is required"));
  const v = postVoucher({ kind, amount: dr, narration: clean(b.narration), userId: req.user.id, lines });
  auditEvent(req, "VOUCHER_CREATE", "vouchers", v.voucher_id, { voucher_no: v.voucher_no, kind, amount: dr });
  res.json(ok({ ...v, note: `Posted ${v.voucher_no} — ₹${dr.toLocaleString("en-IN")} balanced.` }));
});
r.post("/api/finance/v2/vouchers/:id/reverse", requireAuth(["School Admin", "Principal", "Accounts"]), (req, res) => {
  const v = get("SELECT * FROM vouchers WHERE id=?", [req.params.id]);
  if (!v) return res.status(404).json(fail("Voucher not found", 404));
  if (v.status !== "Posted") return res.status(409).json(fail("Only posted vouchers can be reversed"));
  const reason = clean(req.body?.reason);
  if (reason.length < 3) return res.status(400).json(fail("A reversal reason is mandatory — records are never deleted"));
  if (get("SELECT id FROM vouchers WHERE narration LIKE ?", [`REVERSAL — ${v.voucher_no}%`])) return res.status(409).json(fail("This voucher was already reversed"));
  const lines = all("SELECT * FROM voucher_lines WHERE voucher_id=?", [v.id]).map(l => ({ account_id: l.account_id, debit: l.credit, credit: l.debit }));
  const rv = postVoucher({ kind: "Journal", amount: v.amount, narration: `REVERSAL — ${v.voucher_no}: ${reason}`, userId: req.user.id, lines });
  run("UPDATE vouchers SET status='Reversed' WHERE id=?", [v.id]);
  auditEvent(req, "VOUCHER_REVERSED", "vouchers", v.id, { voucher_no: v.voucher_no, reversal: rv.voucher_no }, reason);
  res.json(ok({ reversal_voucher: rv.voucher_no, note: `Reversal ${rv.voucher_no} posted; the original stays visible.` }));
});
r.post("/api/finance/v2/accounts", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const code = clean(b.code), name = clean(b.name);
  const type = ["Asset", "Liability", "Equity", "Income", "Expense"].includes(b.type) ? b.type : null;
  if (!code || !name || !type) return res.status(400).json(fail("Code, name and type are required"));
  if (get("SELECT id FROM chart_of_accounts WHERE code=? OR name=?", [code, name])) return res.status(409).json(fail("An account with this code or name already exists"));
  const id = run("INSERT INTO chart_of_accounts (code, name, type, balance) VALUES (?,?,?,0)", [code, name, type]).lastInsertRowid;
  auditEvent(req, "ACCOUNT_CREATE", "chart_of_accounts", id, { code, name, type, budget_category: clean(b.budget_category) || null });
  res.json(ok({ id }));
});

/* ============================ audit trail ============================ */
r.get("/api/finance/v2/audit-events", requireAuth(FIN), (req, res) => {
  let where = "1=1", params = [];
  if (req.query.entity) { where += " AND entity=?"; params.push(req.query.entity); }
  if (req.query.entity_id) { where += " AND entity_id=?"; params.push(String(req.query.entity_id)); }
  if (req.query.q) { const s = `%${clean(req.query.q)}%`; where += " AND (actor LIKE ? OR action LIKE ? OR detail LIKE ?)"; params.push(s, s, s); }
  const rows = all(`SELECT id, actor, role, action, entity, entity_id, detail, reason, created_at, substr(hash,1,12) hash_prefix
    FROM audit_events WHERE ${where} ORDER BY id DESC LIMIT ${Math.min(500, int(req.query.limit, 200))}`, params);
  res.json(ok({ events: rows, chain: verifyChain() }));
});
r.get("/api/finance/v2/audit-verify", requireAuth(FIN), (req, res) => {
  const v = verifyChain();
  auditEvent(req, "AUDIT_CHAIN_VERIFIED", "audit_events", "chain", { events: v.events, verified: v.verified });
  res.json(ok(v));
});

export default r;

// Public integrity proof for a printed payout advice (QR target) — read-only.
r.get("/api/finance/v2/payout-advices/:no/verify", (req, res) => {
  const a = get("SELECT a.*, e.request_code, e.amount, e.payee_name FROM payout_advices a JOIN expense_requests e ON e.id=a.request_id WHERE a.advice_no=?", [req.params.no]);
  if (!a) return res.status(404).json(fail("No such payout advice", 404));
  res.json({ valid: true, advice_no: a.advice_no, request_code: a.request_code, payee: a.payee_name,
    amount: a.amount, issued_at: a.issued_at, issued_by: a.issued_by, sha256: a.sha256,
    note: "Integrity proof: this advice was issued through the approval policy engine; the SHA-256 above was fixed at issue time." });
});
