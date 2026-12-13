// BNR School ERP — Fee Management, Receipts, Finance & Day Sheet (handoff Edition 1.0).
// FEE-01..06, RCP-01..05, FIN-01..09, REP-04..06, UCR-01..04, FBR-01..02.
// One fee sub-ledger (bnr_fee_assignments → receipts), ONE posting engine: every
// money movement posts through the shared accounting engine (accountingV2.js) as
// balanced vouchers — balances are DERIVED, never typed. Receipts use a gapless
// series (BNR/2026-27/000123), versioned edits (R2, R3… = exact reversal + re-post
// under the same number, reason mandatory, diff stored), cancel-with-reason instead
// of delete, UTR mandatory+unique for UPI (RCP-04), and a 2-up A4 print data
// contract (Student Copy + UPI/Office Copy). Day Sheet maths (REP-04..06) is
// computed over the voucher ledger so cash, bank, collections and expenses always
// agree with the books.
import { Router } from "express";
import { createHash, randomUUID } from "crypto";
import { all, get, run, ok, fail, requireAuth, audit, int, getSetting, db } from "../lib/db.js";
import { emitPostingEvent, postVoucherTx, reverseVoucherTx, docShell } from "./accountingV2.js";
import * as XLSX from "xlsx"; // W11 accountant day-book export

/* One DB transaction per money write — the receipt/expense rows, its lines and the
   engine vouchers commit or roll back together (BR-04). */
function withTx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try { const out = fn(); db.exec("COMMIT"); return out; }
  catch (e) { try { db.exec("ROLLBACK"); } catch { } throw e; }
}
const r2x = (n) => Math.round(Number(n) * 100) / 100;
const r = Router();
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const clean = (v) => String(v ?? "").trim();
const todayLocal = () => new Date().toISOString().slice(0, 10);
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const pad = (n, w = 6) => String(n).padStart(w, "0");

const FIN = ["School Admin", "Principal", "Accounts"]; // Accountant + Admin (CNF-05)
const ADMIN = ["School Admin", "Principal"];
const COLLECT_ROLES = ["School Admin", "Principal", "Accounts", "Registrar"];
export const PAY_MODES = ["Cash", "UPI", "Cheque", "Online Transfer"]; // FIN-06

export const AY = () => get("SELECT * FROM academic_years WHERE is_current=1") || { id: 2, name: "2026-27", start_date: "2026-06-01", end_date: "2027-03-31" };
export const CASH_ACC = () => get("SELECT id FROM chart_of_accounts WHERE is_cash=1 LIMIT 1")?.id;
export const BANK_ACCS = () => all("SELECT * FROM chart_of_accounts WHERE is_bank=1 ORDER BY code");
export function schoolMeta() {
  return {
    name: getSetting("school.name") || "Silver Oak High School",
    code: getSetting("school.code") || "SOHS",
    address: getSetting("school.address") || "12 Silver Oak Avenue, Indiranagar, Bengaluru 560038",
    phone: getSetting("school.phone") || "+91 80 4123 5600",
    email: getSetting("school.email") || "office@silveroakhigh.edu.in",
    affiliation: `Affiliation No. ${getSetting("school.affiliation_no") || "1130457"} · ${getSetting("school.board") || "CBSE"}`,
    principal: getSetting("school.principal") || "Principal",
    session: getSetting("school.session") || "2026-27",
  };
}
/* amount in words — Indian system (same as the print standard) */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const twoD = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : ""));
function wordsIn(n) {
  if (n <= 0) return "Zero";
  const p = [];
  if (n >= 1e7) { p.push(twoD(Math.floor(n / 1e7)) + " Crore"); n %= 1e7; }
  if (n >= 1e5) { p.push(twoD(Math.floor(n / 1e5)) + " Lakh"); n %= 1e5; }
  if (n >= 1e3) { p.push(twoD(Math.floor(n / 1e3)) + " Thousand"); n %= 1e3; }
  if (n >= 100) { p.push(ONES[Math.floor(n / 100)] + " Hundred"); n %= 100; }
  if (n) p.push(twoD(n));
  return p.join(" ");
}
export function amountInWords(n) {
  const v = Number(n) || 0, whole = Math.floor(v), paise = Math.round((v - whole) * 100);
  return `Rupees ${wordsIn(whole)}${paise ? ` and ${wordsIn(paise)} Paise` : ""} Only`;
}

/* ============================ schema (idempotent, additive) ============================ */
function ensureColumn(table, col, def) {
  try { if (!all(`PRAGMA table_info(${table})`).some((c) => c.name === col)) run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); } catch (e) { console.warn(`[bnr] alter ${table}.${col}:`, e.message); }
}
try {
  // fee_heads (FEE-05): type + active on the EXISTING master — never a second head table
  ensureColumn("fee_heads", "type", "TEXT DEFAULT 'Recurring'");
  ensureColumn("fee_heads", "active", "INTEGER DEFAULT 1");
  run(`CREATE TABLE IF NOT EXISTS bnr_discounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL,
    value REAL NOT NULL, head_ids_json TEXT, max_without_approval REAL DEFAULT 5000,
    active INTEGER DEFAULT 1, created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS bnr_discount_grants (
    id INTEGER PRIMARY KEY AUTOINCREMENT, holder_type TEXT, holder_id INTEGER, fee_head_id INTEGER,
    discount_id INTEGER, amount REAL NOT NULL, remarks TEXT, granted_by TEXT, granted_at TEXT,
    voucher_no TEXT, receipt_id INTEGER, receipt_revision INTEGER)`);
try {
  if (!all("PRAGMA table_info(bnr_discount_grants)").some((c) => c.name === "receipt_id")) run("ALTER TABLE bnr_discount_grants ADD COLUMN receipt_id INTEGER");
  if (!all("PRAGMA table_info(bnr_discount_grants)").some((c) => c.name === "receipt_revision")) run("ALTER TABLE bnr_discount_grants ADD COLUMN receipt_revision INTEGER");
} catch { }
  run(`CREATE TABLE IF NOT EXISTS bnr_fee_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, holder_type TEXT NOT NULL, holder_id INTEGER NOT NULL,
    academic_year_id INTEGER, fee_head_id INTEGER NOT NULL, amount REAL NOT NULL, due_date TEXT,
    source TEXT DEFAULT 'STRUCTURE', reason TEXT, status TEXT DEFAULT 'active',
    created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS bnr_receipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, receipt_no TEXT UNIQUE, revision INTEGER DEFAULT 1,
    holder_type TEXT NOT NULL, holder_id INTEGER NOT NULL, receipt_date TEXT NOT NULL,
    total REAL NOT NULL, discount_amount REAL DEFAULT 0, remarks TEXT,
    status TEXT DEFAULT 'issued', collected_by INTEGER, collected_by_name TEXT,
    discount_voucher_no TEXT, printed_count INTEGER DEFAULT 0, verify_token TEXT UNIQUE,
    idempotency_key TEXT UNIQUE, body_hash TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  // G22: send-to-parent bookkeeping on the receipt (preview required before send, no duplicate sends)
  ensureColumn("bnr_receipts", "send_previewed_at", "TEXT");
  ensureColumn("bnr_receipts", "sent_at", "TEXT");
  ensureColumn("bnr_receipts", "sent_channels", "TEXT");
  // W3: Day Sheet summary to Principal/Owner after Close & Lock
  ensureColumn("bnr_day_closes", "summary_previewed_at", "TEXT");
  ensureColumn("bnr_day_closes", "summary_sent_at", "TEXT");
  ensureColumn("bnr_day_closes", "summary_channels", "TEXT");
  run(`CREATE TABLE IF NOT EXISTS bnr_receipt_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT, receipt_id INTEGER NOT NULL, revision INTEGER,
    fee_head_id INTEGER NOT NULL, assignment_id INTEGER, amount REAL NOT NULL)`);
  run(`CREATE TABLE IF NOT EXISTS bnr_receipt_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, receipt_id INTEGER NOT NULL, revision INTEGER,
    mode TEXT NOT NULL, amount REAL NOT NULL, bank_account_id INTEGER, utr TEXT,
    cheque_no TEXT, cheque_bank TEXT, cheque_date TEXT, online_ref TEXT, voucher_no TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS bnr_receipt_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, receipt_id INTEGER NOT NULL, revision INTEGER,
    snapshot_json TEXT, reason TEXT, user_name TEXT, at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS bnr_expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT, voucher_no TEXT UNIQUE, revision INTEGER DEFAULT 1,
    expense_date TEXT NOT NULL, party_name TEXT NOT NULL, vendor_id INTEGER, head_id INTEGER NOT NULL,
    amount REAL NOT NULL, mode TEXT NOT NULL, bank_account_id INTEGER, reference_no TEXT,
    narration TEXT, approved_by_text TEXT, status TEXT DEFAULT 'posted',
    posted_voucher_no TEXT, created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS bnr_expense_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, expense_id INTEGER NOT NULL, revision INTEGER,
    snapshot_json TEXT, reason TEXT, user_name TEXT, at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS bnr_day_closes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, close_date TEXT UNIQUE, system_cash REAL, counted_cash REAL,
    denominations_json TEXT, variance REAL, variance_reason TEXT, status TEXT DEFAULT 'closed',
    closed_by TEXT, closed_at TEXT, reopened_by TEXT, reopen_reason TEXT)`);
  /* ---- v2 gap-closure schema (all additive, idempotent) ---- */
  // G06 cheque lifecycle on receipt payments; G11 manual receipt book series
  ensureColumn("bnr_receipt_payments", "cheque_status", "TEXT DEFAULT 'received'");
  ensureColumn("bnr_receipts", "series", "TEXT DEFAULT 'ONLINE'");
  ensureColumn("bnr_receipts", "manual_book_no", "TEXT");
  ensureColumn("bnr_receipts", "manual_page_no", "TEXT");
  // M6 link: a BNR payment can pay an approved Financial-Planning expense request
  ensureColumn("bnr_expenses", "expense_request_id", "INTEGER");
  // A23/G07: a discount created by an approved scholarship award (idempotency key)
  ensureColumn("bnr_discount_grants", "award_no", "TEXT");
  // G05 refunds — money returned to the payer, posted through the engine
  run(`CREATE TABLE IF NOT EXISTS bnr_refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT, refund_no TEXT UNIQUE, holder_type TEXT NOT NULL, holder_id INTEGER NOT NULL,
    fee_head_id INTEGER, amount REAL NOT NULL, mode TEXT NOT NULL, bank_account_id INTEGER, reference_no TEXT,
    reason TEXT NOT NULL, status TEXT DEFAULT 'paid', voucher_no TEXT, refunded_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  // W4/G12 cashier handover — both parties acknowledge; shortages logged
  run(`CREATE TABLE IF NOT EXISTS bnr_handovers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, handover_no TEXT UNIQUE, from_user TEXT NOT NULL, to_user TEXT,
    cash_expected REAL, cash_counted REAL, shortage REAL, shortage_reason TEXT, notes TEXT,
    status TEXT DEFAULT 'pending', acknowledged_by TEXT, acknowledged_at TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  // W2 bank-statement import + UTR auto-match + exception list
  run(`CREATE TABLE IF NOT EXISTS bnr_statement_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT, bank_account_id INTEGER, txn_date TEXT, narration TEXT,
    reference TEXT, amount REAL NOT NULL, direction TEXT DEFAULT 'credit', match_status TEXT DEFAULT 'unmatched',
    matched_payment_id INTEGER, matched_receipt_no TEXT, ignored_reason TEXT, imported_at TEXT DEFAULT (datetime('now')))`);
  // W13 payment links (application fee & dues) — preview BEFORE send; settle -> one receipt (G16 rules)
  run(`CREATE TABLE IF NOT EXISTS bnr_payment_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, holder_type TEXT NOT NULL, holder_id INTEGER NOT NULL,
    token TEXT UNIQUE NOT NULL, amount REAL NOT NULL, purpose TEXT DEFAULT 'dues',
    status TEXT DEFAULT 'active', expires_at TEXT, previewed_at TEXT, sent_at TEXT, sent_channels TEXT,
    paid_receipt_id INTEGER, created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  // W9 exam-clearance overrides (inform-only; principal override needs a reason)
  run(`CREATE TABLE IF NOT EXISTS bnr_exam_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, exam_session TEXT NOT NULL,
    status TEXT NOT NULL, reason TEXT NOT NULL, override_by TEXT, created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(student_id, exam_session))`);
  // G02 arrears head for AY carry-forward
  if (!get("SELECT 1 FROM fee_heads WHERE code='ARR'")) {
    run("INSERT INTO fee_heads (code, name, type, active) VALUES ('ARR','Arrears (previous year)','One-time',1)");
  }
  // A19/G15 payroll posts Salary + PF to expense heads; G13 petty-cash float
  if (!get("SELECT 1 FROM chart_of_accounts WHERE code='5150'")) {
    run("INSERT INTO chart_of_accounts (code, name, type, description) VALUES ('5150', 'PF & Statutory Contributions', 'Expense', 'Payroll PF and statutory contributions (BNR G15)')");
  }
  if (!get("SELECT 1 FROM chart_of_accounts WHERE code='1050'")) {
    run("INSERT INTO chart_of_accounts (code, name, type, is_cash, description) VALUES ('1050', 'Petty Cash Float', 'Asset', 0, 'Imprest float for small expenses (BNR G13)')");
  }
  if (!get("SELECT 1 FROM chart_of_accounts WHERE code='1150'")) {
    run("INSERT INTO chart_of_accounts (code, name, type, is_bank, description) VALUES ('1150', 'Cheques in Hand', 'Asset', 0, 'Cheques received, not yet cleared (BNR W8)')");
  }
  // A19/G15 funding: released payroll debits the settlement bank by crores each month;
  // seed a realistic operating corpus once so the books stay believable (Dr Bank / Cr Opening Equity).
  try {
    const sbiCoa = get("SELECT id FROM chart_of_accounts WHERE code='1101'");
    const corpusAcc = get("SELECT id FROM chart_of_accounts WHERE code='3100'");
    if (sbiCoa && corpusAcc && !get("SELECT 1 FROM vouchers WHERE source_module='bnr_opening' AND source_id='payroll-funding'")) {
      postVoucherTx({
        kind: "Journal", date: "2026-06-01", narration: "Operating corpus — payroll & statutory funding (go-live)",
        lines: [
          { account_id: sbiCoa.id, debit: 25000000, credit: 0, memo: "Operating corpus" },
          { account_id: corpusAcc.id, debit: 0, credit: 25000000, memo: "Opening balance equity" },
        ],
        source_module: "bnr_opening", source_id: "payroll-funding", prepared_by: "BNR migration", posted_by: "BNR migration",
      });
    }
  } catch (e) { console.warn("[bnr-fin] payroll funding seed:", e.message); }
  // G05 posting rule: refund = mirror of a collection (Dr Fee Receivable / Cr Cash-Bank)
  if (!get("SELECT id FROM posting_rules WHERE event_type='bnr.refund_paid'")) {
    run(`INSERT INTO posting_rules (event_type, description, lines_json, version, effective_from, active) VALUES (?,?,?,?,?,1)`,
      ["bnr.refund_paid", "BNR refund: Dr Fee Receivable, Cr Cash/Bank", JSON.stringify([
        { account: "1300", side: "debit", expr: "amount" },
        { account: "payload.cash_account", side: "credit", expr: "amount" },
      ]), 1, "2026-06-01"]);
  }
} catch (e) { console.warn("[bnr-fin] boot:", e.message); }

/* ---------- masters seed (once) ---------- */
try {
  const HEAD_SEED = [
    ["APPF", "Application Fee", "Application"], ["ADMF", "Admission Fee", "One-time"],
    ["TRMF", "Term Fee", "Recurring"], ["UNI", "Uniform", "Service"], ["BKS", "Books", "Service"],
    ["LTF", "Late Fine", "One-time"],
  ];
  for (const [code, name, type] of HEAD_SEED) {
    if (!get("SELECT 1 FROM fee_heads WHERE code=?", [code])) {
      const id = run("INSERT INTO fee_heads (code, name, type, active) VALUES (?,?,?,1)", [code, name, type]).lastInsertRowid;
      void id;
    }
  }
  for (const [code, type] of [["TUI", "Recurring"], ["ACT", "Recurring"], ["TRN", "Service"], ["LAB", "Recurring"], ["LIB", "Recurring"], ["EXM", "Recurring"], ["DEV", "Recurring"]]) {
    run("UPDATE fee_heads SET type=? WHERE code=? AND (type IS NULL OR type='Recurring')", [type, code]);
  }
  if (!get("SELECT 1 FROM chart_of_accounts WHERE code='5950'")) {
    run("INSERT INTO chart_of_accounts (code, name, type, description) VALUES ('5950', 'Discount Allowed', 'Expense', 'Discounts allowed against fee receivable (BNR)')");
  }
  if (!get("SELECT 1 FROM chart_of_accounts WHERE code='1101'")) {
    run("INSERT INTO chart_of_accounts (code, name, type, is_bank) VALUES ('1101', 'Bank — SBI Current A/c', 'Asset', 1)");
  }
  if (!get("SELECT 1 FROM bank_accounts WHERE bank_name LIKE 'SBI%'")) {
    const acc = get("SELECT id FROM chart_of_accounts WHERE code='1101'");
    run("INSERT INTO bank_accounts (account_id, bank_name, account_no_masked, ifsc, branch, active) VALUES (?,?,?,?,?,1)",
      [acc.id, "SBI Bank", "XXXXXX8812", "SBIN0004321", "MG Road"]);
  }
  // opening balance for the seeded SBI account (once) — posted through the engine
  const sbi = get("SELECT a.id acc_id, ba.id bank_id FROM chart_of_accounts a JOIN bank_accounts ba ON ba.account_id=a.id WHERE a.code='1101'");
  if (sbi && !get("SELECT 1 FROM vouchers WHERE source_module='bnr_opening' AND source_id=?", [String(sbi.bank_id)])) {
    try {
      const corpus = get("SELECT id FROM chart_of_accounts WHERE code='3100'");
      const v = postVoucherTx({
        kind: "Journal", date: "2026-06-01", narration: "Opening balance — SBI Current A/c (go-live)",
        lines: [
          { account_id: sbi.acc_id, debit: 240000, credit: 0, memo: "Opening balance" },
          { account_id: corpus.id, debit: 0, credit: 240000, memo: "Opening balance equity" },
        ],
        source_module: "bnr_opening", source_id: String(sbi.bank_id), prepared_by: "BNR migration", posted_by: "BNR migration",
      });
      void v;
    } catch (e) { console.warn("[bnr-fin] opening voucher:", e.message); }
  }
  // posting rules for the BNR events (rule-as-data, same engine)
  const RULES = [
    ["bnr.receipt_collected", "BNR fee receipt: Dr Cash/Bank, Cr Fee Receivable", [
      { account: "payload.cash_account", side: "debit", expr: "amount" },
      { account: "1300", side: "credit", expr: "amount" }]],
    ["bnr.discount_granted", "BNR discount: Dr Discount Allowed, Cr Fee Receivable", [
      { account: "5950", side: "debit", expr: "amount" },
      { account: "1300", side: "credit", expr: "amount" }]],
    ["bnr.expense_paid", "BNR expense/vendor payment: Dr Expense head, Cr Cash/Bank", [
      { account: "payload.expense_account", side: "debit", expr: "amount" },
      { account: "payload.cash_account", side: "credit", expr: "amount" }]],
  ];
  for (const [evt, desc, lines] of RULES) {
    if (!get("SELECT id FROM posting_rules WHERE event_type=? AND version=1", [evt])) {
      run("INSERT INTO posting_rules (event_type, description, lines_json, version, effective_from, active) VALUES (?,?,?,?,?,1)",
        [evt, desc, JSON.stringify(lines), 1, "2026-06-01"]);
    }
  }
  if (!get("SELECT COUNT(*) c FROM bnr_discounts").c) {
    for (const [name, kind, value, cap] of [["Sibling 5%", "percent", 5, 10000], ["Staff Ward 10%", "percent", 10, 15000], ["Merit Scholarship flat ₹2,000", "flat", 2000, 2000]]) {
      run("INSERT INTO bnr_discounts (name, kind, value, head_ids_json, max_without_approval) VALUES (?,?,?,?,?)",
        [name, kind, value, JSON.stringify([]), cap]);
    }
  }
} catch (e) { console.warn("[bnr-fin] seed:", e.message); }

/* ============================ numbering (gapless, collision-proof) ============================ */
function nextNo(prefix, table, col) {
  const like = `${prefix}/%`;
  let max = 0;
  for (const row of all(`SELECT ${col} c FROM ${table} WHERE ${col} LIKE ?`, [like])) {
    const n = parseInt(String(row.c || "").split("/").pop(), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  for (let i = max + 1; i < max + 500; i++) {
    const cand = `${prefix}/${pad(i)}`;
    if (!get(`SELECT 1 FROM ${table} WHERE ${col}=?`, [cand])) return cand;
  }
  return `${prefix}/${Date.now()}`;
}
const ayLabel = () => AY().name; // 2026-27
const receiptPrefix = () => {
  try { return (JSON.parse(getSetting("bnr.settings") || "{}").receipt_prefix) || "BNR"; } catch { return "BNR"; }
};
export const nextReceiptNo = () => nextNo(`${receiptPrefix()}/${ayLabel()}`, "bnr_receipts", "receipt_no");
const nextVoucherDocNo = () => nextNo(`BNR-V/${ayLabel()}`, "bnr_expenses", "voucher_no");

/* ============================ holders & balances (derived, never typed) ============================ */
export function holderInfo(type, id) {
  if (type === "student") {
    const s = get(`SELECT s.*, g.name grade, sec.name section, gu.full_name guardian, gu.phone, gu.email guardian_email
      FROM students s LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
      LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.id=?`, [id]);
    if (!s) return null;
    return { type, id: s.id, name: `${s.first_name} ${s.last_name || ""}`.trim(), code: s.admission_no, class: `${s.grade || ""}${s.section ? `-${s.section}` : ""}`, guardian: s.guardian, phone: s.phone, status: s.status, grade_id: s.grade_id, section_id: s.section_id };
  }
  const a = get("SELECT a.*, g.name grade FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id WHERE a.id=?", [id]);
  if (!a) return null;
  return { type, id: a.id, name: a.student_name, code: a.application_no, class: a.grade || "", guardian: a.guardian_name, phone: a.guardian_phone, status: `Applicant ${a.stage}`, grade_id: a.grade_applied_id };
}
/* G22: Consent Vault check — parent-facing sends (receipt, reminder, payment link)
   go out only on channels the guardian consented to; a DND guardian blocks the send. */
export function guardianConsent(holderType, holderId) {
  let guardianId = null, phone = null;
  if (holderType === "student") {
    const s = get("SELECT s.guardian_id, gu.phone FROM students s LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.id=?", [holderId]);
    guardianId = s?.guardian_id || null; phone = s?.phone || null;
  } else {
    const a = get("SELECT guardian_phone FROM admissions WHERE id=?", [holderId]);
    phone = a?.guardian_phone || null;
  }
  if (!guardianId && phone) {
    const g = get("SELECT id FROM guardians WHERE phone=? ORDER BY id LIMIT 1", [phone]);
    guardianId = g?.id || null;
  }
  const rows = guardianId ? all("SELECT channel, consented, dnd FROM comm_consent WHERE guardian_id=?", [guardianId]) : [];
  const channels = { WhatsApp: false, SMS: false, Email: false };
  for (const row of rows) if (row.channel in channels) channels[row.channel] = !row.dnd && !!row.consented;
  const allowed = Object.keys(channels).filter((c) => channels[c]);
  const status = rows.length === 0 ? "no_record" : allowed.length ? "consented" : "dnd";
  return {
    guardian_id: guardianId, phone, channels, status,
    // first contact: the number came straight from the parent's enquiry/application
    allowed_channels: status === "no_record" ? ["WhatsApp", "SMS", "Email"] : allowed,
  };
}
export function headBalances(holderType, holderId) {
  const rows = all(`SELECT fa.id assignment_id, fa.fee_head_id, fh.name head_name, fh.code head_code, fa.amount, fa.due_date, fa.source
    FROM bnr_fee_assignments fa JOIN fee_heads fh ON fh.id=fa.fee_head_id
    WHERE fa.holder_type=? AND fa.holder_id=? AND fa.status='active' ORDER BY fh.id, fa.due_date`, [holderType, holderId]);
  const byHead = new Map();
  for (const a of rows) {
    if (!byHead.has(a.fee_head_id)) byHead.set(a.fee_head_id, { fee_head_id: a.fee_head_id, head: a.head_name, code: a.head_code, assigned: 0, discount: 0, paid: 0, balance: 0, overdue: 0, due_date: null, assignment_ids: [] });
    const h = byHead.get(a.fee_head_id);
    h.assigned = r2(h.assigned + a.amount);
    h.assignment_ids.push(a.assignment_id);
    if (a.due_date && (!h.due_date || a.due_date < h.due_date)) h.due_date = a.due_date;
  }
  for (const h of byHead.values()) {
    h.discount = r2(get(`SELECT COALESCE(SUM(amount),0) s FROM bnr_discount_grants WHERE holder_type=? AND holder_id=? AND fee_head_id=?`,
      [holderType, holderId, h.fee_head_id]).s);
    h.paid = r2(get(`SELECT COALESCE(SUM(l.amount),0) s FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id
      WHERE rc.holder_type=? AND rc.holder_id=? AND l.fee_head_id=? AND rc.status!='cancelled' AND l.revision=rc.revision`, [holderType, holderId, h.fee_head_id]).s);
    // G05: refunds give money back — they reduce what has been collected on the head
    h.refunded = r2(get(`SELECT COALESCE(SUM(amount),0) s FROM bnr_refunds WHERE holder_type=? AND holder_id=? AND fee_head_id=? AND status='paid'`, [holderType, holderId, h.fee_head_id]).s);
    h.paid = r2(h.paid - h.refunded);
    h.balance = r2(h.assigned - h.discount - h.paid);
    h.overdue = h.due_date && h.due_date < todayLocal() && h.balance > 0 ? h.balance : 0;
  }
  const heads = [...byHead.values()];
  const totals = {
    assigned: r2(heads.reduce((s, x) => s + x.assigned, 0)),
    discount: r2(heads.reduce((s, x) => s + x.discount, 0)),
    paid: r2(heads.reduce((s, x) => s + x.paid, 0)),
    outstanding: r2(heads.reduce((s, x) => s + x.balance, 0)),
    overdue: r2(heads.reduce((s, x) => s + x.overdue, 0)),
  };
  return { heads, totals };
}

/* ============================ fee heads master (FEE-01, FEE-05) ============================ */
r.get("/api/bnr/fee-heads", requireAuth(), (req, res) => {
  const heads = all("SELECT * FROM fee_heads ORDER BY id").map((h) => ({
    ...h, postings: get("SELECT COUNT(*) c FROM bnr_fee_assignments WHERE fee_head_id=? AND status='active'", [h.id]).c,
  }));
  res.json(ok({ heads }));
});
r.post("/api/bnr/fee-heads", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const name = clean(b.name), code = clean(b.code).toUpperCase();
  if (!name || !code) return res.status(400).json(fail("Name and code are required"));
  if (get("SELECT 1 FROM fee_heads WHERE code=? OR name=?", [code, name])) return res.status(409).json(fail("A fee head with this code or name already exists", 409));
  const id = run("INSERT INTO fee_heads (code, name, type, active, is_refundable) VALUES (?,?,?,?,0)",
    [code, name, clean(b.type) || "Recurring", b.active === 0 ? 0 : 1]).lastInsertRowid;
  audit(req.user, "CREATE", "fee_head", id, { code, name });
  res.json(ok({ head: get("SELECT * FROM fee_heads WHERE id=?", [id]) }));
});
r.patch("/api/bnr/fee-heads/:id", requireAuth(FIN), (req, res) => {
  const h = get("SELECT * FROM fee_heads WHERE id=?", [req.params.id]);
  if (!h) return res.status(404).json(fail("Fee head not found", 404));
  const b = req.body || {};
  if (b.active === 0 || b.active === false) {
    const postings = get("SELECT COUNT(*) c FROM bnr_fee_assignments WHERE fee_head_id=? AND status='active'", [h.id]).c;
    if (postings) return res.status(409).json(fail("This head has postings — it can only be deactivated after they are settled (FEE-05)", 409));
  }
  const sets = [], params = [];
  if (b.name !== undefined) { sets.push("name=?"); params.push(clean(b.name)); }
  if (b.type !== undefined) { sets.push("type=?"); params.push(clean(b.type)); }
  if (b.active !== undefined) { sets.push("active=?"); params.push(b.active ? 1 : 0); }
  if (sets.length) run(`UPDATE fee_heads SET ${sets.join(", ")} WHERE id=?`, [...params, h.id]);
  audit(req.user, "UPDATE", "fee_head", h.id, b);
  res.json(ok({ head: get("SELECT * FROM fee_heads WHERE id=?", [h.id]) }));
});

/* ============================ discounts master (FEE-04) ============================ */
r.get("/api/bnr/discounts", requireAuth(), (req, res) => {
  res.json(ok({ discounts: all("SELECT * FROM bnr_discounts ORDER BY name") }));
});
r.post("/api/bnr/discounts", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const name = clean(b.name);
  if (!name) return res.status(400).json(fail("Discount name is required"));
  if (!["flat", "percent"].includes(b.kind)) return res.status(400).json(fail("Kind must be flat or percent"));
  if (!(Number(b.value) > 0)) return res.status(400).json(fail("Value must be greater than zero"));
  const id = run("INSERT INTO bnr_discounts (name, kind, value, head_ids_json, max_without_approval, created_by) VALUES (?,?,?,?,?,?)",
    [name, b.kind, r2(b.value), JSON.stringify(b.head_ids || []), r2(b.max_without_approval) || 5000, req.user?.name]).lastInsertRowid;
  audit(req.user, "CREATE", "bnr_discount", id, { name });
  res.json(ok({ discount: get("SELECT * FROM bnr_discounts WHERE id=?", [id]) }));
});
r.patch("/api/bnr/discounts/:id", requireAuth(FIN), (req, res) => {
  const d = get("SELECT * FROM bnr_discounts WHERE id=?", [req.params.id]);
  if (!d) return res.status(404).json(fail("Discount not found", 404));
  const b = req.body || {};
  const sets = [], params = [];
  for (const k of ["name", "kind"]) if (b[k] !== undefined) { sets.push(`${k}=?`); params.push(clean(b[k])); }
  if (b.value !== undefined) { sets.push("value=?"); params.push(r2(b.value)); }
  if (b.max_without_approval !== undefined) { sets.push("max_without_approval=?"); params.push(r2(b.max_without_approval)); }
  if (b.head_ids !== undefined) { sets.push("head_ids_json=?"); params.push(JSON.stringify(b.head_ids)); }
  if (b.active !== undefined) { sets.push("active=?"); params.push(b.active ? 1 : 0); }
  if (sets.length) run(`UPDATE bnr_discounts SET ${sets.join(", ")} WHERE id=?`, [...params, d.id]);
  res.json(ok({ discount: get("SELECT * FROM bnr_discounts WHERE id=?", [d.id]) }));
});

/* ============================ fee assignment (FEE-01) ============================ */
export function structureLines(gradeId) {
  const ay = AY();
  const rows = all(`SELECT fs.id, fs.term, fsh.head_id, fh.name, fsh.amount FROM fee_structures fs
    JOIN fee_structure_heads fsh ON fsh.structure_id=fs.id JOIN fee_heads fh ON fh.id=fsh.head_id
    WHERE fs.grade_id=? AND fs.academic_year_id=? AND fs.status='Active' ORDER BY fs.id`, [gradeId, ay.id]);
  const termDue = { "Term 1": `${String(ay.start_date).slice(0, 4)}-08-31`, "Term 2": `${String(ay.start_date).slice(0, 4)}-12-31`, "Term 3": `${String(ay.end_date).slice(0, 4)}-02-28` };
  return rows.map((x) => ({ ...x, due_date: termDue[x.term] || null }));
}
export function createAssignment(holderType, holderId, headId, amount, dueDate, source, reason, actor) {
  const id = run(`INSERT INTO bnr_fee_assignments (holder_type, holder_id, academic_year_id, fee_head_id, amount, due_date, source, reason, created_by)
    VALUES (?,?,?,?,?,?,?,?,?)`, [holderType, holderId, AY().id, headId, r2(amount), dueDate || null, source || "MANUAL", reason || null, actor?.name || "System"]).lastInsertRowid;
  if (holderType === "student") {
    run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,?,?,?,?)",
      [holderId, `FA-${id}`, "BNR_ASSIGNMENT", r2(amount), 0, reason || "Fee assigned", nowLocal()]);
  }
  return Number(id);
}
export function createServiceAssignment(holderType, holderId, headCode, amount, source, reason, actor) {
  const head = get("SELECT * FROM fee_heads WHERE code=?", [headCode]);
  if (!head) throw new Error(`Fee head ${headCode} not found`);
  return createAssignment(holderType, holderId, head.id, amount, null, source, reason, actor);
}
export function createApplicationFee(applicationId, amount, actor) {
  const head = get("SELECT * FROM fee_heads WHERE code='APPF'");
  if (!head) throw new Error("Application Fee head missing");
  const amt = Number(amount) > 0 ? r2(amount) : (JSON.parse(getSetting("bnr.settings") || "{}").application_fee ?? 500);
  return createAssignment("application", applicationId, head.id, amt, todayLocal(), "APPLICATION", "Application fee on submit (ADM-06)", actor);
}
r.post("/api/bnr/fee-assignment/preview", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.grade_id) return res.status(400).json(fail("Grade is required"));
  let where = "s.grade_id=? AND s.status='Active'", params = [+b.grade_id];
  if (b.section_id) { where += " AND s.section_id=?"; params.push(+b.section_id); }
  const students = all(`SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') name, sec.name section
    FROM students s LEFT JOIN sections sec ON sec.id=s.section_id WHERE ${where} ORDER BY s.id`, params);
  const lines = structureLines(+b.grade_id);
  if (!lines.length) return res.status(400).json(fail("No active fee structure for this grade — create one under Structures first"));
  const perHead = new Map();
  for (const l of lines) perHead.set(l.head_id, { head_id: l.head_id, head: l.name, amount: r2((perHead.get(l.head_id)?.amount || 0) + l.amount) });
  const headLines = [...perHead.values()];
  res.json(ok({
    students, count: students.length, heads: headLines,
    per_student: r2(headLines.reduce((s, x) => s + x.amount, 0)),
    total: r2(students.length * headLines.reduce((s, x) => s + x.amount, 0)),
  }));
});
r.post("/api/bnr/fee-assignment/commit", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.grade_id) return res.status(400).json(fail("Grade is required"));
  let where = "s.grade_id=? AND s.status='Active'", params = [+b.grade_id];
  if (b.section_id) { where += " AND s.section_id=?"; params.push(+b.section_id); }
  const students = all(`SELECT s.id FROM students s WHERE ${where}`, params);
  const lines = structureLines(+b.grade_id);
  if (!lines.length) return res.status(400).json(fail("No active fee structure for this grade"));
  let created = 0, skipped = 0;
  const ay = AY();
  for (const s of students) {
    for (const l of lines) {
      const exists = get(`SELECT 1 FROM bnr_fee_assignments WHERE holder_type='student' AND holder_id=? AND academic_year_id=? AND fee_head_id=? AND due_date IS ?`,
        [s.id, ay.id, l.head_id, l.due_date || null]);
      if (exists) { skipped++; continue; }
      createAssignment("student", s.id, l.head_id, l.amount, l.due_date, "STRUCTURE", `${l.term} structure`, req.user);
      created++;
    }
  }
  audit(req.user, "ASSIGN_FEES", "bnr_fee_assignments", `${b.grade_id}`, { created, skipped, students: students.length });
  res.json(ok({ created, skipped, students: students.length }));
});
r.post("/api/bnr/fee-assignment/override", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const holder = holderInfo(clean(b.holder_type), +b.holder_id);
  if (!holder) return res.status(404).json(fail("Holder not found", 404));
  if (!clean(b.reason)) return res.status(400).json(fail("An override reason is required"));
  const results = { added: [], removed: [], changed: [] };
  for (const line of b.add || []) {
    const id = createAssignment(holder.type, holder.id, +line.fee_head_id, line.amount, line.due_date || null, "MANUAL", clean(b.reason), req.user);
    results.added.push(id);
  }
  for (const aid of b.remove || []) {
    const a = get("SELECT * FROM bnr_fee_assignments WHERE id=? AND holder_type=? AND holder_id=?", [aid, holder.type, holder.id]);
    if (!a) continue;
    const paid = get(`SELECT COALESCE(SUM(l.amount),0) s FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id
      WHERE rc.status!='cancelled' AND l.revision=rc.revision AND l.assignment_id=?`, [aid]).s;
    if (paid > 0.01) return res.status(409).json(fail("Cannot remove an assignment that already has receipts against it", 409));
    run("UPDATE bnr_fee_assignments SET status='cancelled', reason=? WHERE id=?", [clean(b.reason), aid]);
    results.removed.push(aid);
  }
  audit(req.user, "OVERRIDE_FEES", "bnr_fee_assignments", `${holder.type}:${holder.id}`, { ...results, reason: clean(b.reason) });
  res.json(ok({ ...results, balance: headBalances(holder.type, holder.id) }));
});

/* ============================ collect fee desk (FEE-02, FEE-03, FEE-06) ============================ */
r.get("/api/bnr/desk/search", requireAuth(COLLECT_ROLES), (req, res) => {
  const q = clean(req.query.q || "");
  const grade = +req.query.grade_id || 0;
  const like = `%${q}%`;
  const students = q.length >= 2
    ? all(`SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') name, g.name grade, sec.name section, gu.phone
        FROM students s LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
        LEFT JOIN guardians gu ON gu.id=s.guardian_id
        WHERE s.status='Active' AND (s.first_name||' '||COALESCE(s.last_name,'') LIKE ? OR s.admission_no LIKE ? OR gu.phone LIKE ?)
        ${grade ? "AND s.grade_id=?" : ""} ORDER BY s.first_name LIMIT 8`, grade ? [like, like, like, grade] : [like, like, like])
      .map((s) => ({ ...s, holder_type: "student", pending: headBalances("student", s.id).totals.outstanding }))
    : [];
  // class filter is optional — searching by name / admission no / application no / phone is enough (FEE-06)
  const applicants = q.length >= 2
    ? all(`SELECT a.id, a.application_no, a.student_name name, a.guardian_phone phone, g.name grade, a.stage
        FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id
        WHERE a.stage NOT IN ('Enrolment','Rejected') AND (a.student_name LIKE ? OR a.application_no LIKE ? OR a.guardian_phone LIKE ?)
        ORDER BY a.id DESC LIMIT 5`, [like, like, like])
      .map((a) => ({ ...a, holder_type: "application", pending: headBalances("application", a.id).totals.outstanding }))
    : [];
  res.json(ok({ students, applicants }));
});
r.get("/api/bnr/desk/summary", requireAuth(COLLECT_ROLES), (req, res) => {
  const type = clean(req.query.holder_type), id = +req.query.holder_id;
  const holder = holderInfo(type, id);
  if (!holder) return res.status(404).json(fail("Student or applicant not found", 404));
  const { heads, totals } = headBalances(type, id);
  const receipts = all(`SELECT rc.*, GROUP_CONCAT(DISTINCT p.mode) modes FROM bnr_receipts rc
    LEFT JOIN bnr_receipt_payments p ON p.receipt_id=rc.id AND p.revision=rc.revision
    WHERE rc.holder_type=? AND rc.holder_id=? GROUP BY rc.id ORDER BY rc.id DESC LIMIT 25`, [type, id])
    .map((rc) => ({ ...rc, lines: all("SELECT l.*, fh.name head FROM bnr_receipt_lines l LEFT JOIN fee_heads fh ON fh.id=l.fee_head_id WHERE l.receipt_id=? AND l.revision=?", [rc.id, rc.revision]) }));
  const legacy = type === "student" ? {
    billed: r2(get("SELECT COALESCE(SUM(net_amount),0) s FROM invoices WHERE student_id=?", [id]).s),
    outstanding: r2(get("SELECT COALESCE(SUM(balance),0) s FROM invoices WHERE student_id=? AND status!='Paid'", [id]).s),
    open_invoices: get("SELECT COUNT(*) c FROM invoices WHERE student_id=? AND status!='Paid'", [id]).c,
  } : null;
  res.json(ok({ holder, heads, totals, receipts, legacy_invoices: legacy, modes: PAY_MODES, bank_accounts: bankOptions() }));
});
function bankOptions() {
  return all(`SELECT ba.id, ba.bank_name, ba.account_no_masked, ca.code FROM bank_accounts ba
    JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ba.active=1 AND ca.is_bank=1 ORDER BY ba.id`);
}

/* ============================ receipts (RCP-01..05) ============================ */
function dayLocked(date) {
  const c = get("SELECT * FROM bnr_day_closes WHERE close_date=? AND status='closed'", [date]);
  return !!c;
}
function utrConflict(utr, excludeReceiptId) {
  return get(`SELECT rc.receipt_no, rc.id FROM bnr_receipt_payments p JOIN bnr_receipts rc ON rc.id=p.receipt_id
    WHERE p.utr=? AND rc.status!='cancelled' AND rc.id!=?`, [utr, excludeReceiptId || 0]);
}
/* shared validator — preview and confirm run exactly the same checks (BR-06) */
function validateReceiptBody(b, { existingReceipt } = {}) {
  const errors = [];
  const holder = holderInfo(clean(b.holder_type), +b.holder_id);
  if (!holder) return { errors: ["Holder not found"] };
  const date = clean(b.receipt_date) || todayLocal();
  const lines = (b.lines || []).map((l) => ({ fee_head_id: +l.fee_head_id, assignment_id: l.assignment_id ? +l.assignment_id : null, amount: r2(l.amount) }))
    .filter((l) => l.amount > 0);
  if (!lines.length) errors.push("Select at least one fee head with an amount");
  const { heads, totals } = headBalances(holder.type, holder.id);
  // add-back: when revising, this receipt's own current lines must not count against the balance
  const addBack = new Map();
  if (existingReceipt) {
    for (const l of all("SELECT fee_head_id, amount FROM bnr_receipt_lines WHERE receipt_id=? AND revision=?", [existingReceipt.id, existingReceipt.revision])) {
      addBack.set(l.fee_head_id, r2x((addBack.get(l.fee_head_id) || 0) + l.amount));
    }
  }
  for (const l of lines) {
    const h = heads.find((x) => x.fee_head_id === l.fee_head_id);
    if (!h) { errors.push("That fee head is not assigned to this student"); continue; }
    const room = r2x(h.balance + (addBack.get(l.fee_head_id) || 0));
    // G04: an explicit advance may exceed the balance — the excess becomes a credit
    if (l.amount - room > 0.01 && !b.allow_advance) errors.push(`${h.head}: paying ${l.amount} exceeds the balance due ${room}${b.allow_advance ? "" : " — tick Allow advance to accept an excess as credit"}`);
  }
  // discount (FEE-04): existing master or inline new with mandatory remarks
  let discount = { amount: 0, discount_id: null, name: null, remarks: null };
  if (b.discount && Number(b.discount.amount || b.discount.value) > 0) {
    const d = b.discount;
    let amount = r2(d.amount || 0);
    if (d.discount_id) {
      const m = get("SELECT * FROM bnr_discounts WHERE id=? AND active=1", [+d.discount_id]);
      if (!m) errors.push("Discount not found or inactive");
      else {
        if (m.kind === "percent") {
          const base = lines.reduce((s, x) => s + x.amount, 0);
          amount = r2(base * m.value / 100);
        }
        discount = { amount, discount_id: m.id, name: m.name, remarks: clean(d.remarks) };
      }
    } else {
      discount = { amount, discount_id: null, name: clean(d.name) || "Ad-hoc discount", remarks: clean(d.remarks) };
    }
    if (!discount.remarks) errors.push("Discount remarks are mandatory (FEE-04)");
    if (discount.amount - totals.outstanding > 0.01) errors.push("Discount exceeds the outstanding balance");
  }
  const payments = (b.payments || []).map((p) => ({
    mode: clean(p.mode), amount: r2(p.amount),
    bank_account_id: p.bank_account_id ? +p.bank_account_id : null,
    utr: clean(p.utr) || null, cheque_no: clean(p.cheque_no) || null, cheque_bank: clean(p.cheque_bank) || null,
    cheque_date: clean(p.cheque_date) || null, online_ref: clean(p.online_ref) || null,
  })).filter((p) => p.amount > 0);
  if (!payments.length) errors.push("Add at least one payment part (mode split allowed)");
  for (const p of payments) {
    if (!PAY_MODES.includes(p.mode)) errors.push(`Mode must be one of ${PAY_MODES.join(", ")}`);
    if (p.mode === "UPI") {
      if (!/^\d{12}$/.test(p.utr || "")) errors.push("UPI needs a 12-digit UTR (RCP-04)");
      else { const c = utrConflict(p.utr, existingReceipt?.id); if (c) errors.push(`UTR ${p.utr} is already used on receipt ${c.receipt_no}`); }
    }
    if (p.mode === "Cheque") {
      if (!/^\d{6}$/.test(p.cheque_no || "")) errors.push("Cheque needs a 6-digit number");
      if (!p.cheque_bank) errors.push("Cheque needs the bank name");
      if (!p.cheque_date) errors.push("Cheque needs a date");
    }
    if (p.mode === "Online Transfer") {
      if (!p.online_ref) errors.push("Online transfer needs a reference number (FIN-06)");
      if (!p.bank_account_id) errors.push("Online transfer needs the bank account");
    }
    if (p.mode === "UPI" && !p.bank_account_id) errors.push("UPI needs the settlement bank account");
  }
  let lineTotal = r2(lines.reduce((s, x) => s + x.amount, 0));
  let payTotal = r2(payments.reduce((s, x) => s + x.amount, 0));
  let payable = r2(lineTotal - discount.amount);
  let advance_credit = 0;
  if (Math.abs(payTotal - payable) > 0.01) {
    // G04 advance / excess payment: accepted explicitly as a credit balance that nets
    // against the next dues (the head balance simply goes negative)
    if (b.allow_advance && payTotal > payable && lines.length) {
      advance_credit = r2(payTotal - payable);
      lines[0].amount = r2(lines[0].amount + advance_credit);
      lineTotal = r2(lineTotal + advance_credit);
      payable = r2(lineTotal - discount.amount);
    } else {
      errors.push(`Payment split ${payTotal} does not equal the payable ${payable} (heads ${lineTotal} − discount ${discount.amount})${b.allow_advance ? "" : " — tick Allow advance to accept an excess as credit"}`);
    }
  }
  return { errors, holder, date, lines, payments, discount, lineTotal, payTotal, payable, advance_credit, balance_after: r2(totals.outstanding - payable - discount.amount) };
}
r.post("/api/bnr/receipts/preview", requireAuth(COLLECT_ROLES), (req, res) => {
  const v = validateReceiptBody(req.body || {});
  if (v.errors?.length) return res.status(400).json(fail(v.errors.join(" · ")));
  // preview writes nothing — exactly what will print (money committed only on confirm)
  res.json(ok({
    preview: {
      holder: v.holder, date: v.date, lines: v.lines.map((l) => ({ ...l, head: get("SELECT name FROM fee_heads WHERE id=?", [l.fee_head_id])?.name })),
      discount: v.discount, payments: v.payments, line_total: v.lineTotal, payable: v.payable,
      balance_after: v.balance_after, amount_in_words: amountInWords(v.payable),
    },
  }));
});
r.post("/api/bnr/receipts", requireAuth(COLLECT_ROLES), (req, res) => {
  const b = req.body || {};
  const idemKey = clean(req.headers["idempotency-key"]);
  const bodyHash = sha256(JSON.stringify(b));
  if (idemKey) {
    const prior = get("SELECT * FROM bnr_receipts WHERE idempotency_key=?", [idemKey]);
    if (prior) {
      if (prior.body_hash !== bodyHash) return res.status(422).json(fail("This Idempotency-Key was used with a different body", 422));
      return res.json(ok({ receipt: receiptDetail(prior.id), idempotent_replay: true })); // double click can never double-post
    }
  }
  const v = validateReceiptBody(b);
  if (v.errors?.length) return res.status(400).json(fail(v.errors.join(" · ")));
  if (dayLocked(v.date) && !ADMIN.includes(req.user.role)) return res.status(409).json(fail(`Day ${v.date} is closed — collection must be dated on an open day (DAY_LOCKED)`, 409));
  const no = nextReceiptNo();
  const token = sha256(`bnr-receipt:${no}`).slice(0, 24);
  let rid;
  try {
    rid = withTx(() => {
      const id = run(`INSERT INTO bnr_receipts (receipt_no, revision, holder_type, holder_id, receipt_date, total, discount_amount,
          remarks, status, collected_by, collected_by_name, verify_token, idempotency_key, body_hash)
        VALUES (?,?,?,?,?,?,?,?, 'issued', ?,?,?,?,?)`,
        [no, 1, v.holder.type, v.holder.id, v.date, v.payable, v.discount.amount,
          clean(b.remarks) || null, req.user.id, req.user?.name || "System", token, idemKey || null, bodyHash]).lastInsertRowid;
      postReceiptLedger(id, 1, v, req.user);
      return id;
    });
  } catch (e) {
    return res.status(500).json(fail(`Receipt could not be posted: ${e.message}`, 500));
  }
  audit(req.user, "COLLECT", "bnr_receipt", rid, { receipt_no: no, total: v.payable, holder: `${v.holder.type}:${v.holder.id}` });
  res.json(ok({ receipt: receiptDetail(rid) }));
});
/* the single write path for a receipt revision: lines + payments + engine vouchers + fee ledger */
function postReceiptLedger(rid, revision, v, actor) {
  for (const l of v.lines) {
    run("INSERT INTO bnr_receipt_lines (receipt_id, revision, fee_head_id, assignment_id, amount) VALUES (?,?,?,?,?)",
      [rid, revision, l.fee_head_id, l.assignment_id, l.amount]);
  }
  if (v.discount.amount > 0) {
    run(`INSERT INTO bnr_discount_grants (holder_type, holder_id, fee_head_id, discount_id, amount, remarks, granted_by, granted_at, receipt_id, receipt_revision)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [v.holder.type, v.holder.id, v.lines[0]?.fee_head_id || null, v.discount.discount_id, v.discount.amount,
      v.discount.remarks, actor?.name || "System", nowLocal(), rid, revision]);
    const ev = emitPostingEvent({
      source_module: "bnr_receipts", source_id: `discount:${rid}:${revision}`, event_type: "bnr.discount_granted", actor: actor?.name,
      payload: { amount: v.discount.amount, date: v.date, narration: `Discount ${v.discount.name || ""} — receipt ${get("SELECT receipt_no FROM bnr_receipts WHERE id=?", [rid]).receipt_no}` },
    });
    if (ev?.voucher?.voucher_no) run("UPDATE bnr_receipts SET discount_voucher_no=? WHERE id=?", [ev.voucher.voucher_no, rid]);
  }
  for (const p of v.payments) {
    const pid = run(`INSERT INTO bnr_receipt_payments (receipt_id, revision, mode, amount, bank_account_id, utr, cheque_no, cheque_bank, cheque_date, online_ref)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [rid, revision, p.mode, p.amount, p.bank_account_id, p.utr, p.cheque_no, p.cheque_bank, p.cheque_date, p.online_ref]).lastInsertRowid;
    const cashAccount = p.mode === "Cash" ? CASH_ACC() : (p.mode === "Cheque" && !p.bank_account_id ? CHEQUES_ACC() : bankCoaFor(p.bank_account_id));
    const ev = emitPostingEvent({
      source_module: "bnr_receipts", source_id: String(pid), event_type: "bnr.receipt_collected", actor: actor?.name,
      payload: {
        amount: p.amount, cash_account: cashAccount, date: v.date, mode: p.mode,
        narration: `Fee receipt ${get("SELECT receipt_no FROM bnr_receipts WHERE id=?", [rid]).receipt_no} — ${v.holder.name} (${p.mode})`,
      },
    });
    if (ev?.voucher?.voucher_no) run("UPDATE bnr_receipt_payments SET voucher_no=? WHERE id=?", [ev.voucher.voucher_no, pid]);
    if (ev?.error) throw new Error(`Posting engine: ${ev.error}`);
  }
  if (v.holder.type === "student") {
    for (const l of v.lines) {
      const headName = get("SELECT name FROM fee_heads WHERE id=?", [l.fee_head_id])?.name || "Fee";
      run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,?,?,?,?)",
        [v.holder.id, get("SELECT receipt_no FROM bnr_receipts WHERE id=?", [rid]).receipt_no, "BNR_RECEIPT", 0, l.amount, `${headName} collected`, nowLocal()]);
    }
  }
  run("INSERT INTO bnr_receipt_revisions (receipt_id, revision, snapshot_json, reason, user_name, at) VALUES (?,?,?,?,?,?)",
    [rid, revision, JSON.stringify({ lines: v.lines, payments: v.payments, discount: v.discount, total: v.payable, date: v.date, holder: v.holder }),
      v.reason || (revision === 1 ? "Issued" : "Revised"), actor?.name || "System", nowLocal()]);
}
function bankCoaFor(bankAccountId) {
  const row = get(`SELECT ca.id FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ba.id=?`, [bankAccountId]);
  if (!row) throw new Error("Bank account not found");
  return row.id;
}
export function receiptDetail(id) {
  const rc = get("SELECT * FROM bnr_receipts WHERE id=?", [id]);
  if (!rc) return null;
  return {
    ...rc, holder: holderInfo(rc.holder_type, rc.holder_id),
    lines: all(`SELECT l.*, fh.name head FROM bnr_receipt_lines l LEFT JOIN fee_heads fh ON fh.id=l.fee_head_id WHERE l.receipt_id=? AND l.revision=?`, [id, rc.revision]),
    payments: all("SELECT * FROM bnr_receipt_payments WHERE receipt_id=? AND revision=?", [id, rc.revision]),
    revisions: all("SELECT revision, reason, user_name, at, snapshot_json FROM bnr_receipt_revisions WHERE receipt_id=? ORDER BY revision", [id]),
  };
}
r.get("/api/bnr/receipts", requireAuth(COLLECT_ROLES), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  const limit = Math.min(50, int(req.query.limit, 15));
  let where = "1=1", params = [];
  if (req.query.from) { where += " AND rc.receipt_date>=?"; params.push(req.query.from); }
  if (req.query.to) { where += " AND rc.receipt_date<=?"; params.push(req.query.to); }
  if (req.query.mode) { where += " AND EXISTS (SELECT 1 FROM bnr_receipt_payments p WHERE p.receipt_id=rc.id AND p.revision=rc.revision AND p.mode=?)"; params.push(req.query.mode); }
  if (req.query.status) { where += " AND rc.status=?"; params.push(req.query.status); }
  if (req.query.user) { where += " AND rc.collected_by_name LIKE ?"; params.push(`%${req.query.user}%`); }
  if (req.query.q) { const s = `%${req.query.q}%`; where += " AND (rc.receipt_no LIKE ? OR rc.holder_id IN (SELECT id FROM students WHERE first_name||' '||COALESCE(last_name,'') LIKE ? OR admission_no LIKE ?))"; params.push(s, s, s); }
  const total = get(`SELECT COUNT(*) c FROM bnr_receipts rc WHERE ${where}`, params).c;
  const rows = all(`SELECT rc.*, (SELECT GROUP_CONCAT(DISTINCT p.mode) FROM bnr_receipt_payments p WHERE p.receipt_id=rc.id AND p.revision=rc.revision) modes,
      (SELECT GROUP_CONCAT(DISTINCT p.utr) FROM bnr_receipt_payments p WHERE p.receipt_id=rc.id AND p.revision=rc.revision) utrs,
      (SELECT COUNT(*) FROM bnr_receipt_payments p WHERE p.receipt_id=rc.id AND p.revision=rc.revision AND p.mode='Cheque'
        AND COALESCE(p.cheque_status,'received') IN ('received','deposited')) cheques_pending
    FROM bnr_receipts rc WHERE ${where} ORDER BY rc.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit])
    .map((rc) => ({ ...rc, holder: holderInfo(rc.holder_type, rc.holder_id) }));
  res.json(ok({ receipts: rows, total, page, limit, modes: PAY_MODES }));
});
r.get("/api/bnr/receipts/:id(\\d+)", requireAuth(COLLECT_ROLES), (req, res) => {
  const d = receiptDetail(+req.params.id);
  if (!d) return res.status(404).json(fail("Receipt not found", 404));
  res.json(ok({ receipt: d, bank_accounts: bankOptions() }));
});
/* G22 + §12.4 — send the receipt to the parent: renders from the M9 template,
   checks the Consent Vault, preview required before send, one send per receipt. */
function renderReceiptMessage(rc) {
  const d = receiptDetail(rc.id);
  const holder = d.holder || {};
  const hb = headBalances(rc.holder_type, rc.holder_id);
  const modes = (d.payments || []).map((p) => `${p.mode}${p.utr ? ` (UTR ${p.utr})` : ""}`).join(" + ");
  const heads = (d.lines || []).map((l) => l.head).join(", ");
  const merge = {
    parent_name: holder.guardian || "Parent",
    student_name: holder.name,
    receipt_no: rc.receipt_no + (rc.revision > 1 ? ` R${rc.revision}` : ""),
    amount: r2(rc.total).toFixed(2),
    mode: modes || "—",
    heads: heads || "—",
    date: rc.receipt_date,
    balance_after: r2(hb.totals?.outstanding ?? 0).toFixed(2),
    pdf_link: `/verify/receipt/${rc.verify_token}`,
    school: schoolMeta().name,
  };
  const t = get("SELECT * FROM comm_templates WHERE code='bnr_receipt'");
  const sub = (t?.subject || "Receipt {{receipt_no}} — {{school}}").replace(/\{\{(\w+)\}\}/g, (_, k) => merge[k] ?? "");
  const body = (t?.body || "Dear {{parent_name}}, we received ₹{{amount}} ({{mode}}) for {{student_name}} against {{heads}} on {{date}}. Receipt {{receipt_no}} · balance ₹{{balance_after}}. PDF: {{pdf_link}}")
    .replace(/\{\{(\w+)\}\}/g, (_, k) => merge[k] ?? "");
  return { template: t?.code || "adhoc", subject: sub, body, channels: t?.channels || "WhatsApp,Email,SMS", merge };
}
r.post("/api/bnr/receipts/:id(\\d+)/send-preview", requireAuth(COLLECT_ROLES), (req, res) => {
  const rc = get("SELECT * FROM bnr_receipts WHERE id=?", [+req.params.id]);
  if (!rc) return res.status(404).json(fail("Receipt not found", 404));
  if (rc.status === "cancelled") return res.status(400).json(fail("A cancelled receipt cannot be sent"));
  const message = renderReceiptMessage(rc);
  const consent = guardianConsent(rc.holder_type, rc.holder_id);
  run("UPDATE bnr_receipts SET send_previewed_at=? WHERE id=?", [nowLocal(), rc.id]); // ground rule 7: preview BEFORE send
  res.json(ok({
    message, consent,
    note: consent.status === "no_record"
      ? "No Consent Vault record for this guardian yet — the number came directly from the parent's enquiry/application, so all channels are offered."
      : consent.status === "dnd" ? "The parent has opted out of every message channel — sending is blocked (Consent Vault)."
      : `Consent Vault: sending on ${consent.allowed_channels.join(", ")}.`,
  }));
});
r.post("/api/bnr/receipts/:id(\\d+)/send", requireAuth(COLLECT_ROLES), (req, res) => {
  const rc = get("SELECT * FROM bnr_receipts WHERE id=?", [+req.params.id]);
  if (!rc) return res.status(404).json(fail("Receipt not found", 404));
  if (!rc.send_previewed_at) return res.status(409).json(fail("Preview the message before sending it (ground rule 7)", 409));
  if (rc.sent_at) return res.status(409).json(fail(`Receipt was already sent at ${String(rc.sent_at).slice(0, 16)} — no duplicate sends`, 409));
  const consent = guardianConsent(rc.holder_type, rc.holder_id);
  if (!consent.allowed_channels.length) return res.status(409).json(fail("The parent has opted out of every message channel (Consent Vault) — record the refusal before sending", 409));
  const message = renderReceiptMessage(rc);
  const channels = consent.allowed_channels.join(",");
  run("UPDATE bnr_receipts SET sent_at=?, sent_channels=? WHERE id=?", [nowLocal(), channels, rc.id]);
  run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
    [req.user?.id ?? 0, message.subject, message.body, "receipt", JSON.stringify({ receipt_id: rc.id, receipt_no: rc.receipt_no, channels })]);
  audit(req.user, "SEND_RECEIPT", "bnr_receipt", rc.id, { receipt_no: rc.receipt_no, channels, consent: consent.status });
  res.json(ok({ receipt: receiptDetail(rc.id), message, channels }));
});
/* versioned edit (RCP-01): reverse + re-post under the SAME number, reason mandatory */
r.post("/api/bnr/receipts/:id(\\d+)/revise", requireAuth(COLLECT_ROLES), (req, res) => {
  const rc = get("SELECT * FROM bnr_receipts WHERE id=?", [req.params.id]);
  if (!rc) return res.status(404).json(fail("Receipt not found", 404));
  if (rc.status === "cancelled") return res.status(409).json(fail("A cancelled receipt cannot be revised", 409));
  const reason = clean(req.body?.reason);
  if (!reason || reason.length < 5) return res.status(400).json(fail("A revision reason (min 5 characters) is required"));
  // role rules (A13): cashier edits own receipts, same day, open day only
  const isCashier = !ADMIN.includes(req.user.role);
  if (isCashier) {
    if (rc.collected_by !== req.user.id) return res.status(403).json(fail("Cashiers can edit only their own receipts (403)", 403));
    if (rc.receipt_date !== todayLocal()) return res.status(403).json(fail("Cashiers can edit receipts only on the day of issue (403)", 403));
    if (dayLocked(rc.receipt_date)) return res.status(409).json(fail(`Day ${rc.receipt_date} is locked (409 DAY_LOCKED)`, 409));
  }
  const v = validateReceiptBody({ ...(req.body || {}), holder_type: rc.holder_type, holder_id: rc.holder_id, receipt_date: req.body?.receipt_date || rc.receipt_date }, { existingReceipt: rc });
  if (v.errors?.length) return res.status(400).json(fail(v.errors.join(" · ")));
  const newDate = dayLocked(v.date) && !isCashier ? todayLocal() : v.date; // locked day → adjustment on the open day
  v.date = newDate;
  let updated;
  try {
    updated = withTx(() => {
      reverseReceiptLedger(rc, reason, req.user);
      const newRev = rc.revision + 1;
      run(`UPDATE bnr_receipts SET revision=?, receipt_date=?, total=?, discount_amount=?, remarks=?, status='revised' WHERE id=?`,
        [newRev, newDate, v.payable, v.discount.amount, clean(req.body?.remarks) || rc.remarks, rc.id]);
      postReceiptLedger(rc.id, newRev, { ...v, reason }, req.user);
      return newRev;
    });
  } catch (e) { return res.status(500).json(fail(`Revision could not be posted: ${e.message}`, 500)); }
  audit(req.user, "REVISE_RECEIPT", "bnr_receipt", rc.id, { from_rev: rc.revision, to_rev: updated, reason });
  res.json(ok({ receipt: receiptDetail(rc.id) }));
});
/* cancel = exact reversal, number retained (CNF-03) */
r.post("/api/bnr/receipts/:id(\\d+)/cancel", requireAuth(COLLECT_ROLES), (req, res) => {
  const rc = get("SELECT * FROM bnr_receipts WHERE id=?", [req.params.id]);
  if (!rc) return res.status(404).json(fail("Receipt not found", 404));
  if (rc.status === "cancelled") return res.status(409).json(fail("Receipt is already cancelled", 409));
  const reason = clean(req.body?.reason);
  if (!reason || reason.length < 5) return res.status(400).json(fail("A cancellation reason (min 5 characters) is required"));
  const isCashier = !ADMIN.includes(req.user.role);
  if (isCashier) {
    if (rc.collected_by !== req.user.id) return res.status(403).json(fail("Cashiers can cancel only their own receipts (403)", 403));
    if (dayLocked(rc.receipt_date)) return res.status(409).json(fail(`Day ${rc.receipt_date} is locked (409 DAY_LOCKED)`, 409));
  }
  let cancelled = false;
  try {
    cancelled = withTx(() => {
      reverseReceiptLedger(rc, reason, req.user);
      run("UPDATE bnr_receipts SET status='cancelled' WHERE id=?", [rc.id]);
      run("INSERT INTO bnr_receipt_revisions (receipt_id, revision, snapshot_json, reason, user_name, at) VALUES (?,?,?,?,?,?)",
        [rc.id, rc.revision, JSON.stringify({ cancelled: true }), `Cancelled: ${reason}`, req.user?.name, nowLocal()]);
      return true;
    });
  } catch (e) { return res.status(500).json(fail(`Cancellation failed: ${e.message}`, 500)); }
  if (!cancelled) return res.status(500).json(fail("Cancellation failed", 500));
  audit(req.user, "CANCEL_RECEIPT", "bnr_receipt", rc.id, { reason });
  res.json(ok({ receipt: receiptDetail(rc.id) }));
});
function reverseReceiptLedger(rc, reason, actor) {
  // exact reversal of every posted voucher of the current revision + fee ledger mirror
  for (const p of all("SELECT * FROM bnr_receipt_payments WHERE receipt_id=? AND revision=?", [rc.id, rc.revision])) {
    if (p.voucher_no) {
      const v = get("SELECT id FROM vouchers WHERE voucher_no=?", [p.voucher_no]);
      if (v) {
        try { reverseVoucherTx(v.id, `${rc.receipt_no} ${reason}`, actor?.name); } catch (e) { throw new Error(`Reversal failed: ${e.message}`); }
      }
    }
    if (rc.holder_type === "student") {
      run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,?,?,?,?)",
        [rc.holder_id, rc.receipt_no, "BNR_RECEIPT", p.amount, 0, `Reversal — ${reason}`, nowLocal()]);
    }
  }
  run("DELETE FROM bnr_discount_grants WHERE receipt_id=? AND receipt_revision=?", [rc.id, rc.revision]);
  if (rc.discount_voucher_no) {
    const v = get("SELECT id FROM vouchers WHERE voucher_no=?", [rc.discount_voucher_no]);
    if (v) { try { reverseVoucherTx(v.id, `${rc.receipt_no} discount reversal — ${reason}`, actor?.name); } catch (e) { console.warn("[bnr] discount reversal:", e.message); } }
  }
}
r.get("/api/bnr/receipts/:id(\\d+)/history", requireAuth(COLLECT_ROLES), (req, res) => {
  const rc = get("SELECT * FROM bnr_receipts WHERE id=?", [req.params.id]);
  if (!rc) return res.status(404).json(fail("Receipt not found", 404));
  const timeline = all("SELECT * FROM bnr_receipt_revisions WHERE receipt_id=? ORDER BY revision", [rc.id])
    .map((x) => ({ revision: x.revision, reason: x.reason, user: x.user_name, at: x.at, snapshot: JSON.parse(x.snapshot_json || "{}") }));
  res.json(ok({ receipt_no: rc.receipt_no, status: rc.status, revision: rc.revision, timeline }));
});
/* 2-up print data (RCP-03, RCP-05): one A4 sheet, Student Copy + UPI/Office Copy */
r.get("/api/bnr/receipts/:id(\\d+)/print", requireAuth(COLLECT_ROLES), (req, res) => {
  const d = receiptDetail(+req.params.id);
  if (!d) return res.status(404).json(fail("Receipt not found", 404));
  run("UPDATE bnr_receipts SET printed_count=printed_count+1 WHERE id=?", [d.id]);
  const school = schoolMeta();
  const ay = AY();
  res.json(ok({
    receipt: { ...d, printed_count: d.printed_count + 1 },
    copies: ["STUDENT COPY", "UPI / OFFICE COPY"],
    duplicate: d.printed_count > 0, // reprints carry the DUPLICATE mark (RCP-02)
    amount_in_words: amountInWords(d.total),
    school, academic_year: ay.name, verify_url: `/verify/receipt/${d.verify_token}`,
  }));
});
/* public QR verify (W5) — masked facts only */
r.get("/api/bnr/receipts/verify/:token", (req, res) => {
  const rc = get("SELECT * FROM bnr_receipts WHERE verify_token=?", [req.params.token]);
  if (!rc) return res.status(404).json(fail("Invalid verification code", 404));
  const holder = holderInfo(rc.holder_type, rc.holder_id);
  res.json(ok({
    status: rc.status === "cancelled" ? "CANCELLED" : rc.revision > 1 ? "REVISED" : "VALID",
    receipt_no: rc.receipt_no, revision: rc.revision, date: rc.receipt_date, amount: rc.total,
    student: holder ? `${holder.name.split(" ")[0]} ${holder.name.split(" ").slice(-1)[0]}` : null,
  }));
});

/* ============================ expenses & vendor payments (FIN-04..09) ============================ */
const EXPENSE_HEADS_SQL = `SELECT id, code, name FROM chart_of_accounts WHERE type='Expense' AND code!='5000' AND locked=0 ORDER BY code`;
r.get("/api/bnr/expense-heads", requireAuth(), (req, res) => res.json(ok({ heads: all(EXPENSE_HEADS_SQL) })));
r.post("/api/bnr/expense-heads", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const name = clean(b.name);
  if (!name) return res.status(400).json(fail("Expense head name is required"));
  let code = clean(b.code);
  if (!code) {
    const maxCode = get("SELECT MAX(CAST(code AS INTEGER)) m FROM chart_of_accounts WHERE type='Expense' AND code GLOB '[0-9]*'")?.m || 5900;
    code = String(Math.floor(maxCode / 100) * 100 + 100);
  }
  if (get("SELECT 1 FROM chart_of_accounts WHERE code=?", [code])) return res.status(409).json(fail("Code already exists", 409));
  run("INSERT INTO chart_of_accounts (code, name, type) VALUES (?,?,'Expense')", [code, name]);
  audit(req.user, "CREATE", "expense_head", code, { name });
  res.json(ok({ head: get("SELECT * FROM chart_of_accounts WHERE code=?", [code]) }));
});
r.get("/api/bnr/expenses", requireAuth(FIN), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  const limit = Math.min(50, int(req.query.limit, 15));
  let where = "1=1", params = [];
  if (req.query.from) { where += " AND e.expense_date>=?"; params.push(req.query.from); }
  if (req.query.to) { where += " AND e.expense_date<=?"; params.push(req.query.to); }
  if (req.query.head_id) { where += " AND e.head_id=?"; params.push(+req.query.head_id); }
  if (req.query.mode) { where += " AND e.mode=?"; params.push(req.query.mode); }
  if (req.query.status) { where += " AND e.status=?"; params.push(req.query.status); }
  if (req.query.q) { const s = `%${req.query.q}%`; where += " AND (e.party_name LIKE ? OR e.voucher_no LIKE ? OR e.narration LIKE ?)"; params.push(s, s, s); }
  const total = get(`SELECT COUNT(*) c FROM bnr_expenses e WHERE ${where}`, params).c;
  const rows = all(`SELECT e.*, ca.name head_name FROM bnr_expenses e LEFT JOIN chart_of_accounts ca ON ca.id=e.head_id
    WHERE ${where} ORDER BY e.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  res.json(ok({ expenses: rows, total, page, limit, modes: PAY_MODES, heads: all(EXPENSE_HEADS_SQL), bank_accounts: bankOptions(), vendors: all("SELECT id, name FROM vendors WHERE status='Active' ORDER BY name") }));
});
function validateExpenseBody(b) {
  const errors = [];
  const date = clean(b.expense_date) || todayLocal();
  const party = clean(b.party_name);
  const amount = r2(b.amount);
  const mode = clean(b.mode);
  const headId = +b.head_id;
  if (!party) errors.push("Party / vendor name is required");
  if (!(amount > 0)) errors.push("Amount must be greater than zero");
  if (!PAY_MODES.includes(mode)) errors.push(`Mode must be one of ${PAY_MODES.join(", ")}`);
  if (!get("SELECT 1 FROM chart_of_accounts WHERE id=? AND type='Expense'", [headId])) errors.push("A valid expense head is required");
  const reference = clean(b.reference_no);
  if (mode !== "Cash" && !reference) errors.push(`${mode} needs a reference number (cheque no. / UTR / txn id)`);
  let bankAccountId = b.bank_account_id ? +b.bank_account_id : null;
  if (mode !== "Cash") {
    if (!bankAccountId) { errors.push(`${mode} needs the bank account`); bankAccountId = null; }
    else if (!get("SELECT 1 FROM bank_accounts WHERE id=?", [bankAccountId])) errors.push("Bank account not found");
  }
  // G13 petty cash: small expenses may draw on the imprest float instead of main cash
  const petty = mode === "Cash" && clean(b.cash_source) === "petty";
  if (!clean(b.approved_by_text)) errors.push("Approved-by is required (FIN-05)");
  return { errors, date, party, amount, mode, headId, reference, bankAccountId, petty, narration: clean(b.narration), approvedBy: clean(b.approved_by_text), vendorId: b.vendor_id ? +b.vendor_id : null };
}
r.post("/api/bnr/expenses", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  // M6: the payment may settle an approved Financial-Planning request (a request is not a payment)
  let requestId = b.expense_request_id ? +b.expense_request_id : null;
  if (requestId) {
    const er = get("SELECT * FROM expense_requests WHERE id=?", [requestId]);
    if (!er) return res.status(404).json(fail("Expense request not found", 404));
    if (!["Approved", "AUTO_APPROVED"].includes(er.status) || er.paid_at) return res.status(409).json(fail(`Request ${er.request_code} is ${er.status} — only approved, unpaid requests can be paid`, 409));
  }
  const v = validateExpenseBody(b);
  if (v.errors.length) return res.status(400).json(fail(v.errors.join(" · ")));
  if (dayLocked(v.date)) return res.status(409).json(fail(`Day ${v.date} is closed — date the expense on an open day (DAY_LOCKED)`, 409));
  const no = nextVoucherDocNo();
  let id;
  try {
    id = withTx(() => {
      const eid = run(`INSERT INTO bnr_expenses (voucher_no, revision, expense_date, party_name, vendor_id, head_id, amount, mode,
          bank_account_id, reference_no, narration, approved_by_text, status, created_by, expense_request_id)
        VALUES (?,1,?,?,?,?,?,?,?,?,?,?,'posted',?,?)`,
        [no, v.date, v.party, v.vendorId, v.headId, v.amount, v.mode, v.bankAccountId, v.reference, v.narration, v.approvedBy, req.user?.name, requestId]).lastInsertRowid;
      postExpenseLedger(eid, 1, v, req.user);
      if (requestId) markRequestPaidTx(requestId, { voucher_no: no, mode: v.mode, reference_no: v.reference, amount: v.amount }, req.user?.name);
      return eid;
    });
  } catch (e) { return res.status(500).json(fail(`Expense could not be posted: ${e.message}`, 500)); }
  audit(req.user, "EXPENSE", "bnr_expense", id, { voucher_no: no, amount: v.amount, party: v.party, request: requestId });
  res.json(ok({ expense: get("SELECT * FROM bnr_expenses WHERE id=?", [id]), request_paid: !!requestId }));
});
/** The Expenses screen's own write path, for other modules (the AI Command Centre): validate,
 *  number, insert and post to the ledger in one transaction. Returns the saved row. */
export function createExpense(b, actor) {
  const v = validateExpenseBody(b);
  if (v.errors.length) throw new Error(v.errors.join(" · "));
  if (dayLocked(v.date)) v.date = todayLocal();
  const no = nextVoucherDocNo();
  const id = withTx(() => {
    const eid = run(`INSERT INTO bnr_expenses (voucher_no, revision, expense_date, party_name, vendor_id, head_id, amount, mode,
        bank_account_id, reference_no, narration, approved_by_text, status, created_by)
      VALUES (?,1,?,?,?,?,?,?,?,?,?,?,'posted',?)`,
      [no, v.date, v.party, v.vendorId, v.headId, v.amount, v.mode, v.bankAccountId, v.reference, v.narration, v.approvedBy, actor?.name]).lastInsertRowid;
    postExpenseLedger(eid, 1, v, actor);
    return eid;
  });
  audit(actor, "EXPENSE", "bnr_expense", id, { voucher_no: no, amount: v.amount, party: v.party, via: "AI Command Centre" });
  return get("SELECT e.*, ca.name head_name FROM bnr_expenses e LEFT JOIN chart_of_accounts ca ON ca.id=e.head_id WHERE e.id=?", [id]);
}
/** Cancel an expense (the Command Centre's undo): marks it cancelled and reverses its ledger voucher. */
export function cancelExpenseById(id, actor, reason = "Undone in the AI Command Centre") {
  const e = get("SELECT * FROM bnr_expenses WHERE id=?", [id]);
  if (!e || e.status === "cancelled") return;
  withTx(() => {
    if (e.posted_voucher_no) {
      const voucher = get("SELECT id FROM vouchers WHERE voucher_no=?", [e.posted_voucher_no]);
      if (voucher) reverseVoucherTx(voucher.id, `${e.voucher_no} cancelled — ${reason}`, actor?.name);
    }
    run("UPDATE bnr_expenses SET status='cancelled' WHERE id=?", [e.id]);
    run("INSERT INTO bnr_expense_revisions (expense_id, revision, snapshot_json, reason, user_name, at) VALUES (?,?,?,?,?,?)",
      [e.id, e.revision, JSON.stringify({ cancelled: true }), `Cancelled: ${reason}`, actor?.name || "System", nowLocal()]);
    return true;
  });
  audit(actor, "EXPENSE_CANCEL", "bnr_expense", id, { voucher_no: e.voucher_no, reason });
}
function postExpenseLedger(id, revision, v, actor) {
  const no = get("SELECT voucher_no FROM bnr_expenses WHERE id=?", [id]).voucher_no;
  const cashAccount = v.mode === "Cash" ? (v.petty ? PETTY_ACC() : CASH_ACC()) : bankCoaFor(v.bankAccountId);
  const ev = emitPostingEvent({
    source_module: "bnr_expenses", source_id: `${id}:${revision}`, event_type: "bnr.expense_paid", actor: actor?.name,
    payload: { amount: v.amount, expense_account: v.headId, cash_account: cashAccount, date: v.date, mode: v.mode, narration: `Payment voucher ${no} — ${v.party}` },
  });
  if (ev?.error) throw new Error(`Posting engine: ${ev.error}`);
  if (ev?.voucher?.voucher_no) run("UPDATE bnr_expenses SET posted_voucher_no=? WHERE id=?", [ev.voucher.voucher_no, id]);
  run("INSERT INTO bnr_expense_revisions (expense_id, revision, snapshot_json, reason, user_name, at) VALUES (?,?,?,?,?,?)",
    [id, revision, JSON.stringify({ ...v }), revision === 1 ? "Posted" : "Revised", actor?.name || "System", nowLocal()]);
}
r.post("/api/bnr/expenses/:id(\\d+)/revise", requireAuth(FIN), (req, res) => {
  const e = get("SELECT * FROM bnr_expenses WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Expense not found", 404));
  if (e.status === "cancelled") return res.status(409).json(fail("A cancelled expense cannot be revised", 409));
  const reason = clean(req.body?.reason);
  if (!reason || reason.length < 5) return res.status(400).json(fail("A revision reason (min 5 characters) is required"));
  const body = { ...(req.body || {}) };
  for (const k of ["party_name", "amount", "mode", "head_id", "reference_no", "narration", "approved_by_text", "vendor_id", "bank_account_id"])
    if (body[k] === undefined) body[k] = e[k];
  body.expense_date = req.body?.expense_date || e.expense_date;
  const v = validateExpenseBody(body);
  if (v.errors.length) return res.status(400).json(fail(v.errors.join(" · ")));
  if (dayLocked(v.date)) v.date = todayLocal(); // locked day → adjustment on the open day
  let newRev;
  try {
    newRev = withTx(() => {
      if (e.posted_voucher_no) {
        const voucher = get("SELECT id FROM vouchers WHERE voucher_no=?", [e.posted_voucher_no]);
        if (voucher) reverseVoucherTx(voucher.id, `${e.voucher_no} ${reason}`, req.user?.name);
      }
      const rev = e.revision + 1;
      run(`UPDATE bnr_expenses SET revision=?, expense_date=?, party_name=?, vendor_id=?, head_id=?, amount=?, mode=?,
          bank_account_id=?, reference_no=?, narration=?, approved_by_text=?, status='revised' WHERE id=?`,
        [rev, v.date, v.party, v.vendorId, v.headId, v.amount, v.mode, v.bankAccountId, v.reference, v.narration, v.approvedBy, e.id]);
      postExpenseLedger(e.id, rev, { ...v, reason }, req.user);
      return rev;
    });
  } catch (err) { return res.status(500).json(fail(`Revision could not be posted: ${err.message}`, 500)); }
  audit(req.user, "REVISE_EXPENSE", "bnr_expense", e.id, { from_rev: e.revision, to_rev: newRev, reason });
  res.json(ok({ expense: get("SELECT * FROM bnr_expenses WHERE id=?", [e.id]) }));
});
r.post("/api/bnr/expenses/:id(\\d+)/cancel", requireAuth(FIN), (req, res) => {
  const e = get("SELECT * FROM bnr_expenses WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Expense not found", 404));
  if (e.status === "cancelled") return res.status(409).json(fail("Expense is already cancelled", 409));
  const reason = clean(req.body?.reason);
  if (!reason || reason.length < 5) return res.status(400).json(fail("A cancellation reason (min 5 characters) is required"));
  try {
    withTx(() => {
      if (e.posted_voucher_no) {
        const voucher = get("SELECT id FROM vouchers WHERE voucher_no=?", [e.posted_voucher_no]);
        if (voucher) reverseVoucherTx(voucher.id, `${e.voucher_no} cancelled — ${reason}`, req.user?.name);
      }
      run("UPDATE bnr_expenses SET status='cancelled' WHERE id=?", [e.id]);
      run("INSERT INTO bnr_expense_revisions (expense_id, revision, snapshot_json, reason, user_name, at) VALUES (?,?,?,?,?,?)",
        [e.id, e.revision, JSON.stringify({ cancelled: true }), `Cancelled: ${reason}`, req.user?.name, nowLocal()]);
      return true;
    });
  } catch (err) { return res.status(500).json(fail(`Cancellation failed: ${err.message}`, 500)); }
  audit(req.user, "CANCEL_EXPENSE", "bnr_expense", e.id, { reason });
  res.json(ok({ expense: get("SELECT * FROM bnr_expenses WHERE id=?", [e.id]) }));
});
/* payment voucher (FIN-09) — server-rendered A4 on the shared print standard */
r.get("/api/bnr/expenses/:id(\\d+)/voucher", requireAuth(FIN), (req, res) => {
  const e = get("SELECT e.*, ca.name head_name, ca.code head_code FROM bnr_expenses e LEFT JOIN chart_of_accounts ca ON ca.id=e.head_id WHERE e.id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Expense not found", 404));
  const bank = e.bank_account_id ? get("SELECT * FROM bank_accounts WHERE id=?", [e.bank_account_id]) : null;
  const school = schoolMeta();
  const html = docShell({
    title: `Payment Voucher ${e.status === "cancelled" ? "— CANCELLED" : ""}`, docMeta: [`Voucher No: ${e.voucher_no} (R${e.revision})`, `Date: ${e.expense_date}`, `Mode: ${e.mode}`],
    school,
    verifyUrl: null,
    bodyHtml: `
      <table class="kv">
        <tr><td class="k">Voucher No.</td><td class="v">${e.voucher_no}${e.revision > 1 ? ` · Revision R${e.revision}` : ""}</td><td class="k">Date</td><td class="v">${e.expense_date}</td></tr>
        <tr><td class="k">Party / Vendor</td><td class="v">${e.party_name}</td><td class="k">Status</td><td class="v">${e.status.toUpperCase()}</td></tr>
        <tr><td class="k">Payment Mode</td><td class="v">${e.mode}</td><td class="k">Account</td><td class="v">${e.mode === "Cash" ? "Cash in Hand" : `${bank ? `${bank.bank_name} ${bank.account_no_masked}` : "Bank"}`}</td></tr>
        <tr><td class="k">Expense Head</td><td class="v">${e.head_name} (${e.head_code})</td><td class="k">Reference No.</td><td class="v">${e.reference_no || "—"}</td></tr>
        <tr><td class="k">Approved By</td><td class="v">${e.approved_by_text}</td><td class="k">Prepared By</td><td class="v">${e.created_by || "—"}</td></tr>
      </table>
      <table class="doc" style="margin-top:12px">
        <tr><th>Description / Narration</th><th class="r">Amount</th></tr>
        <tr><td>${e.narration || "As per approval"}</td><td class="r">${Number(e.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>
        <tr class="tot"><td>Total</td><td class="r">₹ ${Number(e.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>
      </table>
      <div class="words">${amountInWords(e.amount)}</div>
      <div class="sign"><div class="s"><div class="line">Prepared by</div>${e.created_by || "Accounts"}</div>
        <div class="s"><div class="line">Approved by</div>${e.approved_by_text}</div>
        <div class="s"><div class="line">Receiver's signature</div>${e.party_name}</div></div>`,
  });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(html);
});

/* ============================ bank & cash (FIN-01..03) ============================ */
export function accountBalance(coaId, asOf) {
  return r2(get(`SELECT COALESCE(SUM(vl.debit - vl.credit),0) s FROM voucher_lines vl
    JOIN vouchers v ON v.id=vl.voucher_id JOIN chart_of_accounts ca ON ca.id=vl.account_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed') ${asOf ? "AND v.date<=?" : ""}`,
    asOf ? [coaId, asOf] : [coaId]).s);
}
r.get("/api/bnr/finance/balances", requireAuth(FIN), (req, res) => {
  const cash = accountBalance(CASH_ACC());
  const petty = PETTY_ACC() ? { coa_id: PETTY_ACC(), name: "Petty Cash Float", balance: accountBalance(PETTY_ACC()) } : null;
  const banks = BANK_ACCS().map((a) => {
    const ba = get("SELECT * FROM bank_accounts WHERE account_id=?", [a.id]);
    return { coa_id: a.id, id: ba?.id, name: ba?.bank_name || a.name, masked: ba?.account_no_masked || "—", balance: accountBalance(a.id) };
  });
  res.json(ok({
    cash, petty, banks, bank_total: r2(banks.reduce((s, x) => s + x.balance, 0)),
    total: r2(cash + (petty?.balance || 0) + banks.reduce((s, x) => s + x.balance, 0)),
    statement_exceptions: get("SELECT COUNT(*) c FROM bnr_statement_lines WHERE match_status='unmatched'").c,
  }));
});
r.post("/api/bnr/finance/accounts", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const name = clean(b.name), bank = clean(b.bank), masked = clean(b.number_masked);
  if (!name || !bank || !masked) return res.status(400).json(fail("Account name, bank and masked number are required"));
  if (!(Number(b.opening_balance) >= 0)) return res.status(400).json(fail("Opening balance must be zero or more"));
  const maxCode = get("SELECT MAX(CAST(code AS INTEGER)) m FROM chart_of_accounts WHERE code GLOB '11*'")?.m || 1100;
  const code = String(maxCode + 1);
  run("INSERT INTO chart_of_accounts (code, name, type, is_bank) VALUES (?,?,?,1)", [code, `Bank — ${name}`]);
  const acc = get("SELECT id FROM chart_of_accounts WHERE code=?", [code]);
  const bankId = run("INSERT INTO bank_accounts (account_id, bank_name, account_no_masked, ifsc, branch, active) VALUES (?,?,?,?,?,1)",
    [acc.id, bank, masked, clean(b.ifsc) || "—", clean(b.branch) || "—"]).lastInsertRowid;
  if (Number(b.opening_balance) > 0) {
    const corpus = get("SELECT id FROM chart_of_accounts WHERE code='3100'");
    postVoucherTx({
      kind: "Journal", date: clean(b.opening_date) || todayLocal(), narration: `Opening balance — ${bank} ${name}`,
      lines: [
        { account_id: acc.id, debit: r2(b.opening_balance), credit: 0, memo: "Opening balance" },
        { account_id: corpus.id, debit: 0, credit: r2(b.opening_balance), memo: "Opening balance equity" },
      ],
      source_module: "bnr_opening", source_id: String(bankId), prepared_by: req.user?.name, posted_by: req.user?.name,
    });
  }
  audit(req.user, "CREATE", "bank_account", bankId, { bank, name });
  res.json(ok({ account: { id: Number(bankId), coa_id: acc.id, bank, name, masked } }));
});
r.get("/api/bnr/finance/accounts/:id/ledger", requireAuth(FIN), (req, res) => {
  const id = req.params.id;
  let coaId, label;
  if (id === "cash") { coaId = CASH_ACC(); label = "Cash in Hand"; }
  else {
    const ba = get(`SELECT ba.*, ca.id coa_id FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ba.id=?`, [+id]);
    if (!ba) return res.status(404).json(fail("Account not found", 404));
    coaId = ba.coa_id; label = `${ba.bank_name} ${ba.account_no_masked}`;
  }
  const rows = all(`SELECT v.voucher_no, v.kind, v.date, v.narration, v.mode, v.status, vl.debit, vl.credit, v.posted_by
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed') ${req.query.from ? "AND v.date>=?" : ""} ${req.query.to ? "AND v.date<=?" : ""}
    ORDER BY v.date, v.id`, [coaId, ...(req.query.from ? [req.query.from] : []), ...(req.query.to ? [req.query.to] : [])]);
  const opening = req.query.from ? accountBalance(coaId, dayBefore(req.query.from)) : 0;
  let bal = opening;
  const ledger = rows.map((x) => { bal = r2(bal + x.debit - x.credit); return { ...x, balance: bal, flow: x.debit > 0 ? "in" : "out" }; });
  res.json(ok({ account: label, opening, closing: bal, ledger }));
});
function dayBefore(iso) { const d = new Date(iso); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); }
/* fund transfer / contra (FIN-03) */
r.post("/api/bnr/finance/transfers", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const amount = r2(b.amount);
  if (!(amount > 0)) return res.status(400).json(fail("Amount must be greater than zero"));
  const resolve = (which) => {
    if (which === "cash") return { id: CASH_ACC(), label: "Cash in Hand" };
    if (which === "petty") { const id = PETTY_ACC(); if (!id) throw new Error("Petty cash account not configured"); return { id, label: "Petty Cash Float" }; }
    const ba = get(`SELECT ba.*, ca.id coa_id FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ba.id=?`, [+which]);
    if (!ba) throw new Error("Account not found");
    return { id: ba.coa_id, label: `${ba.bank_name} ${ba.account_no_masked}` };
  };
  let from, to;
  try { from = resolve(clean(b.from)); to = resolve(clean(b.to)); } catch (e) { return res.status(404).json(fail(e.message, 404)); }
  if (from.id === to.id) return res.status(400).json(fail("From and to must differ"));
  const date = clean(b.date) || todayLocal();
  if (dayLocked(date)) return res.status(409).json(fail(`Day ${date} is closed (DAY_LOCKED)`, 409));
  // G14: a cash deposit to bank carries the deposit slip number so the Day Sheet balances against the bank statement.
  const slipNo = clean(b.slip_no) || null;
  const isCashDeposit = clean(b.from) === "cash" && clean(b.to) !== "cash" && clean(b.to) !== "petty";
  if (isCashDeposit && !slipNo) return res.status(400).json(fail("A deposit slip number is required for a cash deposit to bank (G14)"));
  const v = postVoucherTx({
    kind: "Contra", date,
    narration: `Fund transfer — ${from.label} → ${to.label}${slipNo ? ` · slip ${slipNo}` : ""}${clean(b.reference) ? ` (${clean(b.reference)})` : ""}`,
    lines: [
      { account_id: to.id, debit: amount, credit: 0, memo: `Transfer in from ${from.label}` },
      { account_id: from.id, debit: 0, credit: amount, memo: `Transfer out to ${to.label}` },
    ],
    source_module: "bnr_transfer", source_id: `${Date.now()}`, prepared_by: req.user?.name, posted_by: req.user?.name,
  });
  audit(req.user, "TRANSFER", "bnr_fund_transfer", v.voucher_no, { from: from.label, to: to.label, amount, slip_no: slipNo });
  res.json(ok({ transfer: { voucher_no: v.voucher_no, date, from: from.label, to: to.label, amount, slip_no: slipNo } }));
});

/* ============================ day sheet + day close (REP-04..06) ============================ */
export function daySheetData(date) {
  const cashId = CASH_ACC();
  const flows = (accId) => all(`SELECT v.kind, v.mode, SUM(vl.debit) dr, SUM(vl.credit) cr
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed') AND v.date=? GROUP BY v.kind, v.mode`, [accId, date]);
  const sum = (rows, kind, dir, modeRe) => rows.filter((x) => x.kind === kind && (modeRe ? modeRe.test(x.mode || "") : true))
    .reduce((s, x) => s + (dir === "dr" ? x.dr : x.cr), 0);
  const openingFor = (accId) => r2(get(`SELECT COALESCE(SUM(vl.debit - vl.credit),0) s FROM voucher_lines vl
    JOIN vouchers v ON v.id=vl.voucher_id WHERE vl.account_id=? AND v.status IN ('posted','reversed') AND v.date<?`, [accId, date]).s);
  const cashFlows = flows(cashId);
  // a debit to the Cash account IS a cash-in regardless of the voucher's mode tag
  const cashBlock = {
    opening: openingFor(cashId),
    collections: r2(sum(cashFlows, "Receipt", "dr")),
    withdrawals_in: r2(sum(cashFlows, "Contra", "dr")),
    expenses: r2(sum(cashFlows, "Payment", "cr")),
    deposited_out: r2(sum(cashFlows, "Contra", "cr")),
  };
  cashBlock.closing = r2(cashBlock.opening + cashBlock.collections + cashBlock.withdrawals_in - cashBlock.expenses - cashBlock.deposited_out);
  const banks = BANK_ACCS().map((a) => {
    const ba = get("SELECT * FROM bank_accounts WHERE account_id=?", [a.id]);
    const f = flows(a.id);
    const credits = r2(sum(f, "Receipt", "dr") + sum(f, "Contra", "dr") + sum(f, "Journal", "dr"));
    const debits = r2(sum(f, "Payment", "cr") + sum(f, "Contra", "cr") + sum(f, "Journal", "cr"));
    const opening = openingFor(a.id);
    return { name: ba?.bank_name || a.name, masked: ba?.account_no_masked || "—", opening, credits, debits, closing: r2(opening + credits - debits) };
  });
  const collByMode = all(`SELECT mode, COUNT(*) n, SUM(amount) amt FROM vouchers WHERE kind='Receipt' AND status IN ('posted','reversed') AND date=? GROUP BY mode`);
  const expByMode = all(`SELECT mode, COUNT(*) n, SUM(amount) amt FROM vouchers WHERE kind='Payment' AND status IN ('posted','reversed') AND date=? GROUP BY mode`);
  const overall = {
    total_collection: r2(collByMode.reduce((s, x) => s + x.amt, 0)),
    total_expenses: r2(expByMode.reduce((s, x) => s + x.amt, 0)),
    collection_by_mode: collByMode, expenses_by_mode: expByMode,
    contra: r2(get("SELECT COALESCE(SUM(amount),0) s FROM vouchers WHERE kind='Contra' AND status IN ('posted','reversed') AND date=?", [date]).s),
  };
  const transactions = all(`SELECT v.voucher_no, v.kind, v.created_at, v.narration, v.mode, v.amount, v.status, v.posted_by,
      (SELECT GROUP_CONCAT(ca.name) FROM voucher_lines vl JOIN chart_of_accounts ca ON ca.id=vl.account_id WHERE vl.voucher_id=v.id AND (ca.is_bank=1 OR ca.is_cash=1)) accounts
    FROM vouchers v WHERE v.status IN ('posted','reversed') AND v.date=? ORDER BY v.created_at`, [date])
    .map((v) => ({ ...v, time: String(v.created_at || "").slice(11, 16), in: v.kind === "Receipt" ? v.amount : 0, out: v.kind === "Payment" ? v.amount : 0 }));
  const close = get("SELECT * FROM bnr_day_closes WHERE close_date=?", [date]);
  return { date, cash: cashBlock, banks, overall, transactions, close, counted_cash: close?.counted_cash ?? null, variance: close ? r2(close.counted_cash - close.system_cash) : null };
}
r.get("/api/bnr/finance/day-sheet", requireAuth(FIN), (req, res) => {
  res.json(ok(daySheetData(clean(req.query.date) || todayLocal())));
});
r.post("/api/bnr/finance/day-close", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const date = clean(b.date) || todayLocal();
  if (get("SELECT 1 FROM bnr_day_closes WHERE close_date=? AND status='closed'", [date])) {
    return res.status(409).json(fail(`${date} is already closed — reopening needs an Admin (DAY_LOCKED)`, 409));
  }
  const sheet = daySheetData(date);
  const counted = r2(b.counted_cash);
  if (!(counted >= 0)) return res.status(400).json(fail("Counted cash is required"));
  const variance = r2(counted - sheet.cash.closing);
  if (Math.abs(variance) > 0.01 && !clean(b.variance_reason)) return res.status(400).json(fail("A variance reason is required when counted cash differs from system cash"));
  run(`INSERT INTO bnr_day_closes (close_date, system_cash, counted_cash, denominations_json, variance, variance_reason, status, closed_by, closed_at)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(close_date) DO UPDATE SET system_cash=excluded.system_cash, counted_cash=excluded.counted_cash,
      denominations_json=excluded.denominations_json, variance=excluded.variance, variance_reason=excluded.variance_reason,
      status='closed', closed_by=excluded.closed_by, closed_at=excluded.closed_at`,
    [date, sheet.cash.closing, counted, JSON.stringify(b.denominations || {}), variance, clean(b.variance_reason) || null, "closed", req.user?.name, nowLocal()]);
  audit(req.user, "DAY_CLOSE", "bnr_day_close", date, { variance, counted });
  res.json(ok({ close: get("SELECT * FROM bnr_day_closes WHERE close_date=?", [date]), sheet: daySheetData(date) }));
});
r.post("/api/bnr/finance/day-close/:date/reopen", requireAuth(ADMIN), (req, res) => {
  const c = get("SELECT * FROM bnr_day_closes WHERE close_date=? AND status='closed'", [req.params.date]);
  if (!c) return res.status(404).json(fail("No closed day on this date", 404));
  if (!clean(req.body?.reason)) return res.status(400).json(fail("A reopen reason is required"));
  run("UPDATE bnr_day_closes SET status='reopened', reopened_by=?, reopen_reason=? WHERE id=?", [req.user?.name, clean(req.body.reason), c.id]);
  audit(req.user, "DAY_REOPEN", "bnr_day_close", c.close_date, { reason: clean(req.body.reason) });
  res.json(ok({ close: get("SELECT * FROM bnr_day_closes WHERE id=?", [c.id]) }));
});
/* W3 — Day Sheet summary to the Principal/Owner after Close & Lock: rendered from
   the M9 bnr_day_sheet template, preview required, sent once per close. */
function renderDaySheetMessage(date) {
  const s = daySheetData(date);
  const banks = (s.banks || []).map((b) => `${b.name}: ${inr(b.closing)}`).join(" · ");
  const merge = {
    date,
    total_collection: r2(s.overall?.total_collection ?? 0).toFixed(2),
    total_expenses: r2(s.overall?.total_expenses ?? 0).toFixed(2),
    closing_cash: r2(s.cash?.closing ?? 0).toFixed(2),
    closing_bank: r2((s.banks || []).reduce((a, b) => a + (b.closing || 0), 0)).toFixed(2),
    banks: banks || "—",
    variance: r2(s.close?.variance ?? 0).toFixed(2),
    pdf_link: `/api/finance/v2/reports/run?key=day_sheet&period=custom&from=${date}&to=${date}&format=pdf`,
    school: schoolMeta().name,
  };
  const t = get("SELECT * FROM comm_templates WHERE code='bnr_day_sheet'");
  const sub = (t?.subject || "Day Sheet {{date}} — {{school}}").replace(/\{\{(\w+)\}\}/g, (_, k) => merge[k] ?? "");
  const body = (t?.body || "Day Sheet {{date}}: collection ₹{{total_collection}}, expenses ₹{{total_expenses}}, closing cash ₹{{closing_cash}}, closing bank ₹{{closing_bank}}. Full PDF: {{pdf_link}}")
    .replace(/\{\{(\w+)\}\}/g, (_, k) => merge[k] ?? "");
  return { template: t?.code || "adhoc", subject: sub, body, channels: t?.channels || "Email,WhatsApp", merge };
}
r.post("/api/bnr/finance/day-close/:date/summary-preview", requireAuth(FIN), (req, res) => {
  const c = get("SELECT * FROM bnr_day_closes WHERE close_date=? AND status='closed'", [req.params.date]);
  if (!c) return res.status(404).json(fail("No closed day on this date", 404));
  run("UPDATE bnr_day_closes SET summary_previewed_at=? WHERE id=?", [nowLocal(), c.id]); // preview before send
  res.json(ok({ message: renderDaySheetMessage(req.params.date), close: get("SELECT * FROM bnr_day_closes WHERE id=?", [c.id]) }));
});
r.post("/api/bnr/finance/day-close/:date/summary-send", requireAuth(FIN), (req, res) => {
  const c = get("SELECT * FROM bnr_day_closes WHERE close_date=? AND status='closed'", [req.params.date]);
  if (!c) return res.status(404).json(fail("No closed day on this date", 404));
  if (!c.summary_previewed_at) return res.status(409).json(fail("Preview the summary before sending it (ground rule 7)", 409));
  if (c.summary_sent_at) return res.status(409).json(fail(`Summary was already sent at ${String(c.summary_sent_at).slice(0, 16)} — no duplicate sends`, 409));
  const message = renderDaySheetMessage(req.params.date);
  const recipients = all(`SELECT id, name FROM users WHERE role IN ('Principal','School Admin') AND status='Active'`);
  if (!recipients.length) return res.status(409).json(fail("No Principal / School Admin user to receive the Day Sheet", 409));
  for (const u of recipients) {
    run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
      [u.id, message.subject, message.body, "day_sheet", JSON.stringify({ close_date: req.params.date, pdf: message.merge.pdf_link })]);
  }
  run("UPDATE bnr_day_closes SET summary_sent_at=?, summary_channels=? WHERE id=?", [nowLocal(), message.channels, c.id]);
  audit(req.user, "SEND_DAY_SHEET", "bnr_day_close", req.params.date, { recipients: recipients.map((u) => u.name), channels: message.channels });
  res.json(ok({ close: get("SELECT * FROM bnr_day_closes WHERE id=?", [c.id]), message, recipients: recipients.map((u) => u.name) }));
});

/* ============================ report data helpers (used by the Report Centre) ============================ */
export function userCollectionRows(pf, pt) {
  // two passes: payments drive the mode totals, lines only name the heads — never a cross join
  const receipts = all(`SELECT rc.id, rc.receipt_no, rc.receipt_date date, rc.holder_type, rc.holder_id, rc.collected_by, u.name user, u.email login
    FROM bnr_receipts rc JOIN users u ON u.id=rc.collected_by
    WHERE rc.status!='cancelled' AND rc.receipt_date BETWEEN ? AND ? ORDER BY u.name, rc.receipt_date, rc.id`, [pf, pt]);
  const byUser = new Map();
  const ensure = (name, login) => {
    if (!byUser.has(name)) byUser.set(name, { user: name, login, receipts: new Set(), students: new Set(), heads: new Set(), modes: {} });
    return byUser.get(name);
  };
  for (const rc of receipts) {
    const u = ensure(rc.user, rc.login);
    u.receipts.add(rc.receipt_no);
    const holder = holderInfo(rc.holder_type, rc.holder_id);
    if (holder) u.students.add(holder.name);
    for (const l of all("SELECT fh.name head FROM bnr_receipt_lines l LEFT JOIN fee_heads fh ON fh.id=l.fee_head_id WHERE l.receipt_id=? AND l.revision=(SELECT revision FROM bnr_receipts WHERE id=?)", [rc.id, rc.id])) {
      if (l.head) u.heads.add(l.head);
    }
    for (const p of all("SELECT mode, amount FROM bnr_receipt_payments WHERE receipt_id=? AND revision=(SELECT revision FROM bnr_receipts WHERE id=?)", [rc.id, rc.id])) {
      u.modes[p.mode] = r2((u.modes[p.mode] || 0) + p.amount);
    }
  }
  return [...byUser.values()].map((u) => ({
    user: u.user, login: u.login, receipts: u.receipts.size,
    receipt_nos: [...u.receipts].slice(0, 6).join(", ") + (u.receipts.size > 6 ? " ..." : ""),
    students: u.students.size, heads: [...u.heads].slice(0, 4).join(", "),
    cash: r2(u.modes.Cash || 0), upi: r2(u.modes.UPI || 0), cheque: r2(u.modes.Cheque || 0), online: r2(u.modes["Online Transfer"] || 0),
    total: r2(Object.values(u.modes).reduce((s, x) => s + x, 0)),
  }));
}
export function feeBalanceRows(filters = {}) {
  const f = filters || {};
  const headList = all(`SELECT DISTINCT fh.id, fh.name FROM bnr_fee_assignments fa JOIN fee_heads fh ON fh.id=fa.fee_head_id
    WHERE fa.status='active' ORDER BY fh.id`);
  // only holders that actually have assignments (keeps the report instant on 2,500 students)
  let holderWhere = "fa.holder_type='student' AND fa.status='active'", params = [];
  if (f.grade_id || f.section_id || f.q) {
    const ids = all(`SELECT DISTINCT fa.holder_id FROM bnr_fee_assignments fa JOIN students s ON s.id=fa.holder_id
      WHERE fa.holder_type='student' AND fa.status='active' ${f.grade_id ? "AND s.grade_id=?" : ""} ${f.section_id ? "AND s.section_id=?" : ""}
      ${f.q ? "AND (s.first_name||' '||COALESCE(s.last_name,'') LIKE ? OR s.admission_no LIKE ?)" : ""}`,
      [...(f.grade_id ? [+f.grade_id] : []), ...(f.section_id ? [+f.section_id] : []), ...(f.q ? [`%${f.q}%`, `%${f.q}%`] : [])]).map((x) => x.holder_id);
    if (!ids.length) return { columns: ["student", "admission_no", "class", "assigned", "discount", "collected", "outstanding"], rows: [], totals: { students: 0, assigned: 0, discount: 0, collected: 0, outstanding: 0 } };
    holderWhere += ` AND fa.holder_id IN (${ids.map(() => "?").join(",")})`;
    params = ids;
  }
  const holders = all(`SELECT DISTINCT fa.holder_id id FROM bnr_fee_assignments fa WHERE ${holderWhere}`, params);
  const rows = [];
  for (const h of holders) {
    const s = get(`SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') student, g.name grade, sec.name section
      FROM students s LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id WHERE s.id=? AND s.status='Active'`, [h.id]);
    if (!s) continue;
    const { heads, totals } = headBalances("student", s.id);
    if (!heads.length) continue;
    if (f.only_dues && totals.outstanding <= 0.01) continue;
    if (f.min_due && totals.outstanding < +f.min_due) continue;
    const row = { student: s.student, admission_no: s.admission_no, class: `${s.grade}${s.section ? "-" + s.section : ""}`,
      assigned: totals.assigned, discount: totals.discount, collected: totals.paid, outstanding: totals.outstanding };
    for (const hh of headList) row[hh.name] = r2(heads.find((x) => x.fee_head_id === hh.id)?.balance || 0);
    rows.push(row);
  }
  const columns = ["student", "admission_no", "class", "assigned", "discount", "collected", "outstanding", ...headList.map((x) => x.name)];
  return { columns, rows, totals: { students: rows.length, assigned: r2(rows.reduce((a, x) => a + x.assigned, 0)), discount: r2(rows.reduce((a, x) => a + x.discount, 0)), collected: r2(rows.reduce((a, x) => a + x.collected, 0)), outstanding: r2(rows.reduce((a, x) => a + x.outstanding, 0)) } };
}


/* ============================================================================================
   BNR handoff v2 (Gap-Closure Edition) — the P1–P3 gaps Edition 1.0 left open.
   G16 gateway→receipt · W2 statement match · G04 advance · G05 refunds · G06 cheque
   lifecycle · G11 manual book · G12 handover · G13 petty cash · G02 arrears ·
   G03 late fine · W7 family desk · M6 links (expense request · payroll · scholarship).
   Everything posts through the SAME engine; balances stay derived.
   ============================================================================================ */
const PETTY_ACC = () => get("SELECT id FROM chart_of_accounts WHERE code='1050'")?.id;
const CHEQUES_ACC = () => get("SELECT id FROM chart_of_accounts WHERE code='1150'")?.id;
export const SETTLEMENT_BANK = () => get(`SELECT ba.id FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id
  WHERE ca.code='1101' LIMIT 1`)?.id || get("SELECT id FROM bank_accounts LIMIT 1")?.id;

/* ---------- shared receipt writer (used by the desk, the gateway hook, the manual book
   and the family desk — one write path, so numbering/UTR/ledger rules can never drift) ---------- */
export function insertReceiptTx({ no, series, holder, date, payable, discount, remarks, actor, idemKey, bodyHash, manual, v }) {
  return withTx(() => {
    const rid = run(`INSERT INTO bnr_receipts (receipt_no, revision, holder_type, holder_id, receipt_date, total, discount_amount,
        remarks, status, collected_by, collected_by_name, verify_token, idempotency_key, body_hash, series, manual_book_no, manual_page_no)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [no, 1, holder.type, holder.id, date, payable, discount.amount, clean(remarks) || null, "issued",
        actor?.id ?? null, actor?.name || "System", sha256(`bnr-receipt:${no}`).slice(0, 24), idemKey || null, bodyHash || null,
        series || "ONLINE", manual?.book || null, manual?.page || null]).lastInsertRowid;
    postReceiptLedger(rid, 1, v, actor);
    return rid;
  });
}
/* oldest-due-first allocation of an amount across a holder's open heads (G16, W7) */
export function allocateOldestFirst(holderType, holderId, amount) {
  const { heads } = headBalances(holderType, holderId);
  const ordered = [...heads].sort((a, b) => (a.due_date || "9999-12-31").localeCompare(b.due_date || "9999-12-31") || a.fee_head_id - b.fee_head_id);
  const lines = [];
  let remaining = r2(amount);
  for (const h of ordered) {
    if (remaining <= 0.01) break;
    if (h.balance <= 0.01) continue;
    const amt = r2(Math.min(h.balance, remaining));
    lines.push({ fee_head_id: h.fee_head_id, assignment_id: h.assignment_ids[0] || null, amount: amt });
    remaining = r2(remaining - amt);
  }
  return { lines, unallocated: r2(Math.max(0, remaining)), heads: ordered };
}

/* ============================ G16 · verified gateway payment → exactly one receipt ============================ */
r.get("/api/bnr/gateway/pending", requireAuth(FIN), (req, res) => {
  const txns = all(`SELECT p.*, st.first_name||' '||st.last_name student, st.admission_no,
      (SELECT receipt_no FROM bnr_receipts WHERE idempotency_key='gw:'||p.id) bnr_receipt_no
    FROM payments p LEFT JOIN students st ON st.id=p.student_id
    WHERE p.mode IN ('Online','UPI') ORDER BY p.id DESC LIMIT 100`);
  res.json(ok({ transactions: txns }));
});
r.post("/api/bnr/gateway/:txnId(\\d+)/verify", requireAuth(FIN), (req, res) => {
  const p = get("SELECT * FROM payments WHERE id=?", [req.params.txnId]);
  if (!p) return res.status(404).json(fail("Gateway transaction not found", 404));
  if (!["Online", "UPI"].includes(p.mode)) return res.status(400).json(fail("Only Online/UPI gateway payments issue BNR receipts"));
  if (p.status !== "Success") return res.status(400).json(fail("Only successful (verified) payments issue receipts — this one is " + p.status));
  const idemKey = `gw:${p.id}`;
  const prior = get("SELECT * FROM bnr_receipts WHERE idempotency_key=?", [idemKey]);
  if (prior) return res.json(ok({ receipt: receiptDetail(prior.id), idempotent_replay: true })); // webhook retry ⇒ no duplicate
  const holder = holderInfo("student", p.student_id);
  if (!holder) return res.status(404).json(fail("Student not found for this payment", 404));
  const { lines, unallocated } = allocateOldestFirst("student", p.student_id, p.amount);
  if (!lines.length) return res.status(409).json(fail("Nothing is due for this student — refund the gateway payment instead (G05)", 409));
  if (unallocated > 0.01 && !req.body?.allow_advance) {
    return res.status(409).json(fail(`Payment ${p.amount} exceeds dues by ${unallocated} — resend with allow_advance to hold the excess as credit (G04)`, 409));
  }
  const amount = r2(p.amount);
  if (unallocated > 0.01) lines[0].amount = r2(lines[0].amount + unallocated); // G04 credit carried forward
  const bankAccountId = SETTLEMENT_BANK();
  const v = {
    holder, date: (p.paid_at || "").slice(0, 10) || todayLocal(),
    lines, payable: amount, lineTotal: amount, payTotal: amount, advance_credit: unallocated,
    discount: { amount: 0, discount_id: null, name: "", remarks: "" },
    payments: [{ mode: "Online Transfer", amount, bank_account_id: bankAccountId, utr: null, cheque_no: null, cheque_bank: null, cheque_date: null, online_ref: p.gateway_txn_id && !String(p.gateway_txn_id).startsWith("SETTLED") ? p.gateway_txn_id : `GW-${p.id}` }],
    reason: "Gateway verified payment",
  };
  const no = nextReceiptNo();
  let rid;
  try { rid = insertReceiptTx({ no, holder: v.holder, date: v.date, payable: amount, discount: v.discount, remarks: `Gateway payment ${v.payments[0].online_ref} — auto receipt (G16)`, actor: req.user, idemKey, v }); }
  catch (e) { return res.status(500).json(fail(`Receipt could not be posted: ${e.message}`, 500)); }
  run("UPDATE payments SET gateway_txn_id=COALESCE(NULLIF(gateway_txn_id,''), ?) WHERE id=?", [`BNR-${no}`, p.id]);
  audit(req.user, "GATEWAY_RECEIPT", "bnr_receipt", rid, { gateway_payment: p.id, receipt_no: no, amount });
  res.json(ok({ receipt: receiptDetail(rid), advance_credit: unallocated }));
});

/* ============================ W2 · bank statement import + UTR shield matching ============================ */
function parseStatementCsv(text) {
  const rows = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .map((l) => (l.includes("\t") ? l.split("\t") : l.split(",")));
  if (!rows.length) return { error: "The statement is empty" };
  const head = rows[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const find = (...names) => head.findIndex((h) => names.some((n) => h === n || h.includes(n)));
  const iDate = find("date", "txndate", "valuedate");
  const iNarr = find("narration", "description", "particulars", "remarks");
  const iRef = find("ref", "utr", "reference", "txnref");
  const iAmt = find("amount", "credit");
  const iDr = find("debit", "withdrawal", "dr");
  const iType = find("type", "direction", "drcr");
  const hasHeader = iDate >= 0;
  const body = hasHeader ? rows.slice(1) : rows;
  const out = [];
  for (const cells of body) {
    if (cells.length < 2) continue;
    const date = hasHeader ? cells[iDate] : cells[0];
    const narration = hasHeader && iNarr >= 0 ? cells[iNarr] : cells[1];
    const reference = hasHeader && iRef >= 0 ? cells[iRef] : "";
    let amount = 0, direction = "credit";
    if (hasHeader && iDr >= 0 && cells[iDr] && parseFloat(String(cells[iDr]).replace(/[^0-9.\-]/g, "")) > 0) {
      amount = parseFloat(String(cells[iDr]).replace(/[^0-9.\-]/g, "")); direction = "debit";
    } else if (hasHeader && iAmt >= 0 && cells[iAmt]) {
      amount = parseFloat(String(cells[iAmt]).replace(/[^0-9.\-]/g, "")) || 0;
      const raw = String(cells[iAmt]).trim();
      direction = raw.startsWith("-") ? "debit" : "credit";
    } else { amount = parseFloat(String(cells[2] || "0").replace(/[^0-9.\-]/g, "")) || 0; }
    if (hasHeader && iType >= 0 && /dr|debit|withdraw/i.test(cells[iType] || "")) direction = "debit";
    if (!date || !amount) continue;
    out.push({ txn_date: date.slice(0, 10), narration: (narration || "").slice(0, 200), reference: (reference || "").trim(), amount: r2(Math.abs(amount)), direction });
  }
  return { lines: out };
}
r.post("/api/bnr/statements/import", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const bankAccountId = b.bank_account_id ? +b.bank_account_id : SETTLEMENT_BANK();
  if (!get("SELECT 1 FROM bank_accounts WHERE id=?", [bankAccountId])) return res.status(404).json(fail("Bank account not found", 404));
  const parsed = parseStatementCsv(b.csv_text || b.csv || "");
  if (parsed.error) return res.status(400).json(fail(parsed.error));
  if (!parsed.lines.length) return res.status(400).json(fail("No readable rows — expected date, narration, reference/UTR, amount columns"));
  let matched = 0, exceptions = 0;
  const details = [];
  for (const l of parsed.lines) {
    let hit = null, how = null;
    if (l.reference && l.direction === "credit") {
      hit = get(`SELECT rp.id, rp.receipt_id, rc.receipt_no FROM bnr_receipt_payments rp
        JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rc.status!='cancelled'
        WHERE rp.utr=? AND rp.revision=rc.revision LIMIT 1`, [l.reference]);
      if (hit) how = "UTR";
    }
    if (!hit && l.direction === "credit") {
      hit = get(`SELECT rp.id, rp.receipt_id, rc.receipt_no FROM bnr_receipt_payments rp
        JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rc.status!='cancelled'
        WHERE rp.revision=rc.revision AND rp.amount=? AND rc.receipt_date=? LIMIT 1`, [l.amount, l.txn_date]);
      if (hit) how = "amount+date";
    }
    const status = hit ? "matched" : (l.direction === "debit" ? "debit" : "unmatched");
    if (hit) matched++; else if (l.direction === "credit") exceptions++;
    run(`INSERT INTO bnr_statement_lines (bank_account_id, txn_date, narration, reference, amount, direction, match_status, matched_payment_id, matched_receipt_no)
      VALUES (?,?,?,?,?,?,?,?,?)`, [bankAccountId, l.txn_date, l.narration, l.reference, l.amount, l.direction, status, hit?.id || null, hit?.receipt_no || null]);
    details.push({ ...l, match_status: status, matched_receipt_no: hit?.receipt_no || null, matched_by: how });
  }
  audit(req.user, "IMPORT_STATEMENT", "bnr_statement", bankAccountId, { rows: parsed.lines.length, matched, exceptions });
  res.json(ok({ imported: parsed.lines.length, matched, exceptions, lines: details }));
});
r.get("/api/bnr/statements", requireAuth(FIN), (req, res) => {
  const rows = all(`SELECT s.*, ba.bank_name FROM bnr_statement_lines s
    LEFT JOIN bank_accounts ba ON ba.id=s.bank_account_id ORDER BY s.id DESC LIMIT 300`);
  res.json(ok({
    lines: rows,
    summary: {
      unmatched: rows.filter((x) => x.match_status === "unmatched").length,
      matched: rows.filter((x) => x.match_status === "matched").length,
      unmatched_amount: r2(rows.filter((x) => x.match_status === "unmatched").reduce((a, x) => a + x.amount, 0)),
    },
  }));
});
r.post("/api/bnr/statements/:id(\\d+)/match", requireAuth(FIN), (req, res) => {
  const s = get("SELECT * FROM bnr_statement_lines WHERE id=?", [req.params.id]);
  if (!s) return res.status(404).json(fail("Statement line not found", 404));
  const rp = get(`SELECT rp.id, rp.receipt_id, rc.receipt_no FROM bnr_receipt_payments rp JOIN bnr_receipts rc ON rc.id=rp.receipt_id WHERE rp.id=?`, [+req.body?.payment_id]);
  if (!rp) return res.status(404).json(fail("Receipt payment not found", 404));
  run("UPDATE bnr_statement_lines SET match_status='matched', matched_payment_id=?, matched_receipt_no=? WHERE id=?", [rp.id, rp.receipt_no, s.id]);
  audit(req.user, "MATCH_STATEMENT", "bnr_statement_line", s.id, { receipt: rp.receipt_no });
  res.json(ok({ matched: true, receipt_no: rp.receipt_no }));
});
r.post("/api/bnr/statements/:id(\\d+)/ignore", requireAuth(FIN), (req, res) => {
  const s = get("SELECT * FROM bnr_statement_lines WHERE id=?", [req.params.id]);
  if (!s) return res.status(404).json(fail("Statement line not found", 404));
  const reason = clean(req.body?.reason);
  if (reason.length < 5) return res.status(400).json(fail("A reason (min 5 characters) is required to clear an exception"));
  run("UPDATE bnr_statement_lines SET match_status='ignored', ignored_reason=? WHERE id=?", [reason, s.id]);
  audit(req.user, "IGNORE_STATEMENT", "bnr_statement_line", s.id, { reason });
  res.json(ok({ ignored: true }));
});

/* ============================ G05 · refunds (voucher through the engine) ============================ */
r.get("/api/bnr/refunds", requireAuth(COLLECT_ROLES), (req, res) => {
  const rows = all(`SELECT rf.*, fh.name head_name FROM bnr_refunds rf LEFT JOIN fee_heads fh ON fh.id=rf.fee_head_id ORDER BY rf.id DESC LIMIT 200`);
  res.json(ok({ refunds: rows }));
});
r.post("/api/bnr/refunds", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const holder = holderInfo(clean(b.holder_type) || "student", +b.holder_id);
  if (!holder) return res.status(404).json(fail("Holder not found", 404));
  const { heads, totals } = headBalances(holder.type, holder.id);
  if (!heads.length) return res.status(400).json(fail("This holder has no fee account to refund against"));
  const reason = clean(b.reason);
  if (reason.length < 5) return res.status(400).json(fail("A refund reason (min 5 characters) is required"));
  const amount = r2(b.amount);
  if (!(amount > 0)) return res.status(400).json(fail("Refund amount must be greater than zero"));
  const mode = clean(b.mode);
  if (!PAY_MODES.includes(mode)) return res.status(400).json(fail(`Mode must be one of ${PAY_MODES.join(", ")}`));
  let bankAccountId = b.bank_account_id ? +b.bank_account_id : null;
  if (mode !== "Cash" && !bankAccountId) return res.status(400).json(fail(`${mode} refunds need the bank account`));
  if (mode !== "Cash" && !get("SELECT 1 FROM bank_accounts WHERE id=?", [bankAccountId])) return res.status(400).json(fail("Bank account not found"));
  const head = b.fee_head_id ? heads.find((h) => h.fee_head_id === +b.fee_head_id) : heads.slice().sort((a, x) => x.paid - a.paid)[0];
  if (!head) return res.status(400).json(fail("Fee head not found on this account"));
  if (amount - head.paid > 0.01) return res.status(400).json(fail(`Refund exceeds what was collected on ${head.head} (collected ${r2(head.paid + head.refunded)})`));
  if (amount - totals.paid > 0.01) return res.status(400).json(fail("Refund exceeds total collected on this account"));
  const no = nextNo(`BNR-R/${ayLabel()}`, "bnr_refunds", "refund_no");
  const date = clean(b.date) || todayLocal();
  if (dayLocked(date) && !ADMIN.includes(req.user.role)) return res.status(409).json(fail(`Day ${date} is closed (DAY_LOCKED)`, 409));
  const cashAccount = mode === "Cash" ? CASH_ACC() : bankCoaFor(bankAccountId);
  let id;
  try {
    id = withTx(() => {
      const rid = run(`INSERT INTO bnr_refunds (refund_no, holder_type, holder_id, fee_head_id, amount, mode, bank_account_id, reference_no, reason, status, refunded_by)
        VALUES (?,?,?,?,?,?,?,?,?, 'paid', ?)`,
        [no, holder.type, holder.id, head.fee_head_id, amount, mode, bankAccountId, clean(b.reference_no) || null, reason, req.user?.name]).lastInsertRowid;
      const ev = emitPostingEvent({
        source_module: "bnr_refunds", source_id: String(rid), event_type: "bnr.refund_paid", actor: req.user?.name,
        payload: { amount, cash_account: cashAccount, date, mode, narration: `Refund ${no} — ${holder.name} (${reason.slice(0, 80)})` },
      });
      if (ev?.error) throw new Error(`Posting engine: ${ev.error}`);
      if (ev?.voucher?.voucher_no) run("UPDATE bnr_refunds SET voucher_no=? WHERE id=?", [ev.voucher.voucher_no, rid]);
      if (holder.type === "student") {
        run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,?,?,?,?)",
          [holder.id, no, "BNR_REFUND", amount, 0, `Refund — ${reason.slice(0, 60)}`, nowLocal()]);
      }
      return rid;
    });
  } catch (e) { return res.status(500).json(fail(`Refund could not be posted: ${e.message}`, 500)); }
  audit(req.user, "REFUND", "bnr_refund", id, { refund_no: no, amount, holder: `${holder.type}:${holder.id}` });
  res.json(ok({ refund: get("SELECT * FROM bnr_refunds WHERE id=?", [id]) }));
});
r.get("/api/bnr/refunds/:id(\\d+)/voucher", requireAuth(COLLECT_ROLES), (req, res) => {
  const rf = get(`SELECT rf.*, fh.name head_name, ba.bank_name FROM bnr_refunds rf
    LEFT JOIN fee_heads fh ON fh.id=rf.fee_head_id LEFT JOIN bank_accounts ba ON ba.id=rf.bank_account_id WHERE rf.id=?`, [req.params.id]);
  if (!rf) return res.status(404).json(fail("Refund not found", 404));
  const holder = holderInfo(rf.holder_type, rf.holder_id);
  const html = docShell({
    title: "Refund Voucher", docMeta: [`Refund No: ${rf.refund_no}`, `Date: ${rf.created_at?.slice(0, 10)}`, `Mode: ${rf.mode}`], school: schoolMeta(), verifyUrl: null,
    bodyHtml: `
      <table class="kv">
        <tr><td class="k">Refund No.</td><td class="v">${rf.refund_no}</td><td class="k">Date</td><td class="v">${rf.created_at?.slice(0, 10) || ""}</td></tr>
        <tr><td class="k">Refunded To</td><td class="v">${holder?.name || "—"}</td><td class="k">Adm. / App. No.</td><td class="v">${holder?.code || "—"}</td></tr>
        <tr><td class="k">Mode</td><td class="v">${rf.mode}</td><td class="k">Account</td><td class="v">${rf.mode === "Cash" ? "Cash in Hand" : `${rf.bank_name || "Bank"}`}</td></tr>
        <tr><td class="k">Against Head</td><td class="v">${rf.head_name || "—"}</td><td class="k">Reference</td><td class="v">${rf.reference_no || "—"}</td></tr>
      </table>
      <table class="doc" style="margin-top:12px">
        <tr><th>Reason</th><th class="r">Amount</th></tr>
        <tr><td>${rf.reason}</td><td class="r">${Number(rf.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>
        <tr class="tot"><td>Total refunded</td><td class="r">₹ ${Number(rf.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>
      </table>
      <div class="words">${amountInWords(rf.amount)}</div>
      <div class="sign"><div class="s"><div class="line">Prepared by</div>${rf.refunded_by || "Accounts"}</div>
        <div class="s"><div class="line">Approved by</div></div>
        <div class="s"><div class="line">Receiver's signature</div>${holder?.name || ""}</div></div>`,
  });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(html);
});

/* ============================ G06 · cheque lifecycle (Received → Deposited → Cleared / Bounced) ============================ */
function chequeTransition(req, res, to) {
  const p = get("SELECT * FROM bnr_receipt_payments WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Receipt payment not found", 404));
  if (p.mode !== "Cheque") return res.status(400).json(fail("Only cheque payments have a lifecycle"));
  const rc = get("SELECT * FROM bnr_receipts WHERE id=?", [p.receipt_id]);
  const current = p.cheque_status || "received";
  const allowed = { received: ["deposited", "bounced"], deposited: ["cleared", "bounced"], cleared: [], bounced: [] };
  if (!allowed[current]?.includes(to)) return res.status(409).json(fail(`Cheque is ${current} — only ${allowed[current].join(", ") || "no further transitions"} allowed`, 409));
  if (to === "bounced") {
    const parts = all("SELECT * FROM bnr_receipt_payments WHERE receipt_id=? AND revision=?", [p.receipt_id, rc.revision]).filter((x) => x.amount > 0);
    const nonCheque = parts.filter((x) => x.mode !== "Cheque");
    if (nonCheque.length) return res.status(409).json(fail("This receipt mixes cheque and other modes — revise the receipt instead (RCP-01)", 409));
    const reason = clean(req.body?.reason);
    if (reason.length < 5) return res.status(400).json(fail("A bounce reason (min 5 characters) is required"));
    const charge = r2(req.body?.bounce_charge || 0);
    try {
      withTx(() => {
        reverseReceiptLedger(rc, `Cheque ${p.cheque_no} bounced — ${reason}`, req.user);
        run("UPDATE bnr_receipts SET status='cancelled' WHERE id=?", [rc.id]);
        run("UPDATE bnr_receipt_payments SET cheque_status='bounced' WHERE id=?", [p.id]);
        run("INSERT INTO bnr_receipt_revisions (receipt_id, revision, snapshot_json, reason, user_name, at) VALUES (?,?,?,?,?,?)",
          [rc.id, rc.revision, JSON.stringify({ cancelled: true, cheque_bounced: p.cheque_no }), `Cheque bounced: ${reason}`, req.user?.name, nowLocal()]);
        if (charge > 0) {
          const ltf = get("SELECT id FROM fee_heads WHERE code='LTF'");
          if (ltf) run(`INSERT INTO bnr_fee_assignments (holder_type, holder_id, academic_year_id, fee_head_id, amount, due_date, source, reason, status, created_by)
            VALUES (?,?,?,?,?,?, 'BOUNCE_CHARGE', ?, 'active', ?)`,
            [rc.holder_type, rc.holder_id, AY().id, ltf.id, charge, todayLocal(), `Cheque ${p.cheque_no} bounce charge`, req.user?.name]);
        }
        return true;
      });
    } catch (e) { return res.status(500).json(fail(`Bounce could not be posted: ${e.message}`, 500)); }
    audit(req.user, "CHEQUE_BOUNCE", "bnr_receipt", rc.id, { cheque_no: p.cheque_no, reason, bounce_charge: charge });
    return res.json(ok({ receipt: receiptDetail(rc.id), cheque_status: "bounced", bounce_charge: charge }));
  }
  run("UPDATE bnr_receipt_payments SET cheque_status=? WHERE id=?", [to, p.id]);
  if (to === "cleared" && !p.bank_account_id && p.voucher_no) {
    // W8: the instrument leaves Cheques in Hand and enters the settlement bank (contra, once)
    const src1 = `bnr_cheque_clear:${p.id}`;
    if (!get("SELECT 1 FROM vouchers WHERE source_module=? AND source_id=?", ["bnr_cheques", src1])) {
      const v0 = get("SELECT id FROM vouchers WHERE voucher_no=?", [p.voucher_no]);
      const chqLine = v0 ? get("SELECT account_id FROM voucher_lines WHERE voucher_id=? AND debit>0 LIMIT 1", [v0.id]) : null;
      const settleBank = get(`SELECT ca.id FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ca.code='1101'`);
      if (chqLine && settleBank) {
        postVoucherTx({
          kind: "Contra", date: todayLocal(), narration: `Cheque ${p.cheque_no} cleared — receipt ${rc.receipt_no}`,
          lines: [
            { account_id: settleBank.id, debit: p.amount, credit: 0, memo: `Cheque ${p.cheque_no} cleared` },
            { account_id: chqLine.account_id, debit: 0, credit: p.amount, memo: `Cheque ${p.cheque_no} cleared` },
          ],
          source_module: "bnr_cheques", source_id: src1, prepared_by: req.user?.name, posted_by: req.user?.name,
        });
      }
    }
  }
  audit(req.user, `CHEQUE_${to.toUpperCase()}`, "bnr_receipt_payment", p.id, { receipt_no: rc.receipt_no, cheque_no: p.cheque_no });
  res.json(ok({ cheque_status: to, receipt_no: rc.receipt_no }));
}
r.post("/api/bnr/receipts/payments/:id(\\d+)/deposit", requireAuth(FIN), (req, res) => chequeTransition(req, res, "deposited"));
r.post("/api/bnr/receipts/payments/:id(\\d+)/clear", requireAuth(FIN), (req, res) => chequeTransition(req, res, "cleared"));
r.post("/api/bnr/receipts/payments/:id(\\d+)/bounce", requireAuth(FIN), (req, res) => chequeTransition(req, res, "bounced"));

/* ============================ G11 · manual receipt-book fallback (power/internet outage) ============================ */
r.post("/api/bnr/receipts/manual", requireAuth(COLLECT_ROLES), (req, res) => {
  const b = req.body || {};
  const book = clean(b.manual_book_no), page = clean(b.manual_page_no);
  if (!book || !page) return res.status(400).json(fail("Manual book and page numbers are required (G11)"));
  const v = validateReceiptBody(b);
  if (v.errors?.length) return res.status(400).json(fail(v.errors.join(" · ")));
  if (dayLocked(v.date) && !ADMIN.includes(req.user.role)) return res.status(409).json(fail(`Day ${v.date} is closed (DAY_LOCKED)`, 409));
  const no = nextNo(`${receiptPrefix()}-M/${ayLabel()}`, "bnr_receipts", "receipt_no");
  let rid;
  try {
    rid = withTx(() => {
      const id = run(`INSERT INTO bnr_receipts (receipt_no, revision, holder_type, holder_id, receipt_date, total, discount_amount,
          remarks, status, collected_by, collected_by_name, verify_token, series, manual_book_no, manual_page_no)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [no, 1, v.holder.type, v.holder.id, v.date, v.payable, v.discount.amount,
          `${clean(b.remarks) || "Manual receipt-book entry"} · book ${book} page ${page}`, "issued", req.user.id, req.user?.name,
          sha256(`bnr-receipt:${no}`).slice(0, 24), "MANUAL", book, page]).lastInsertRowid;
      postReceiptLedger(id, 1, { ...v, reason: `Manual book ${book} page ${page}` }, req.user);
      return id;
    });
  } catch (e) { return res.status(500).json(fail(`Manual receipt could not be posted: ${e.message}`, 500)); }
  audit(req.user, "COLLECT", "bnr_receipt", rid, { receipt_no: no, series: "MANUAL", book, page });
  res.json(ok({ receipt: receiptDetail(rid) }));
});

/* ============================ W4 / G12 · cashier → accountant handover ============================ */
r.get("/api/bnr/handovers", requireAuth(COLLECT_ROLES), (req, res) => {
  res.json(ok({ handovers: all("SELECT * FROM bnr_handovers ORDER BY id DESC LIMIT 100") }));
});
r.post("/api/bnr/handovers", requireAuth(COLLECT_ROLES), (req, res) => {
  const b = req.body || {};
  const counted = r2(b.cash_counted);
  if (!(counted >= 0)) return res.status(400).json(fail("Counted cash is required"));
  // expected = my cash collections today net of refunds, straight from the ledger
  const mine = get(`SELECT COALESCE(SUM(amount),0) s FROM bnr_receipt_payments rp
    JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rc.status!='cancelled' AND rp.revision=rc.revision
    WHERE rp.mode='Cash' AND rc.receipt_date=? AND rc.collected_by=?`, [todayLocal(), req.user.id]).s;
  const myRefunds = get(`SELECT COALESCE(SUM(amount),0) s FROM bnr_refunds WHERE mode='Cash' AND refunded_by=? AND date(created_at)=?`,
    [req.user?.name, todayLocal()]).s;
  const expected = r2(mine - myRefunds);
  const shortage = r2(expected - counted);
  if (shortage > 0.01 && clean(b.shortage_reason).length < 5) return res.status(400).json(fail("A shortage reason (min 5 characters) is required"));
  const no = nextNo("BNR-H", "bnr_handovers", "handover_no");
  const id = run(`INSERT INTO bnr_handovers (handover_no, from_user, cash_expected, cash_counted, shortage, shortage_reason, notes, status)
    VALUES (?,?,?,?,?,?,?, 'pending')`, [no, req.user?.name, expected, counted, shortage, clean(b.shortage_reason) || null, clean(b.notes) || null]).lastInsertRowid;
  audit(req.user, "HANDOVER_CREATE", "bnr_handover", id, { handover_no: no, expected, counted, shortage });
  res.json(ok({ handover: get("SELECT * FROM bnr_handovers WHERE id=?", [id]) }));
});
r.post("/api/bnr/handovers/:id(\\d+)/ack", requireAuth(FIN), (req, res) => {
  const h = get("SELECT * FROM bnr_handovers WHERE id=?", [req.params.id]);
  if (!h) return res.status(404).json(fail("Handover not found", 404));
  if (h.status === "acknowledged") return res.status(409).json(fail("Already acknowledged", 409));
  run("UPDATE bnr_handovers SET status='acknowledged', to_user=?, acknowledged_by=?, acknowledged_at=? WHERE id=?",
    [req.user?.name, req.user?.name, nowLocal(), h.id]);
  audit(req.user, "HANDOVER_ACK", "bnr_handover", h.id, { handover_no: h.handover_no });
  res.json(ok({ handover: get("SELECT * FROM bnr_handovers WHERE id=?", [h.id]) }));
});

/* ============================ G02 · previous-year dues carry forward (Arrears head) ============================ */
r.post("/api/bnr/fees/carry-forward", requireAuth(FIN), (req, res) => {
  const from = AY();
  const to = req.body?.to_ay_id ? get("SELECT * FROM academic_years WHERE id=?", [+req.body.to_ay_id])
    : get("SELECT * FROM academic_years WHERE start_date>? ORDER BY start_date LIMIT 1", [from.start_date]);
  if (!to) return res.status(409).json(fail("Create the next academic year first (Settings › Academic Years)", 409));
  if (to.id === from.id) return res.status(400).json(fail("Source and target academic year must differ"));
  const arr = get("SELECT * FROM fee_heads WHERE code='ARR'");
  const holders = all(`SELECT DISTINCT holder_id id FROM bnr_fee_assignments WHERE holder_type='student' AND status='active' AND academic_year_id=?`, [from.id]);
  const plan = [];
  for (const h of holders) {
    const { totals } = headBalances("student", h.id);
    if (totals.outstanding > 0.01) {
      const s = get("SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') name, g.name grade FROM students s LEFT JOIN grades g ON g.id=s.grade_id WHERE s.id=?", [h.id]);
      if (s) plan.push({ student: s, outstanding: totals.outstanding });
    }
  }
  const totalOutstanding = r2(plan.reduce((a, x) => a + x.outstanding, 0));
  if (req.body?.dry_run) {
    const byGrade = {};
    for (const p of plan) { const g = p.student.grade || "—"; byGrade[g] = { students: (byGrade[g]?.students || 0) + 1, outstanding: r2((byGrade[g]?.outstanding || 0) + p.outstanding) }; }
    return res.json(ok({ dry_run: true, from_ay: from.name, to_ay: to.name, students: plan.length, total_outstanding: totalOutstanding, by_grade: byGrade }));
  }
  let moved = 0;
  try {
    withTx(() => {
      for (const p of plan) {
        run(`UPDATE bnr_fee_assignments SET status='carried_forward' WHERE holder_type='student' AND holder_id=? AND status='active' AND academic_year_id=?`,
          [p.student.id, from.id]);
        run(`INSERT INTO bnr_fee_assignments (holder_type, holder_id, academic_year_id, fee_head_id, amount, due_date, source, reason, status, created_by)
          VALUES ('student',?,?,?,?,?, 'ARREARS', ?, 'active', ?)`,
          [p.student.id, to.id, arr.id, p.outstanding, to.start_date, `Unpaid dues carried forward from AY ${from.name} (A20)`, req.user?.name]);
        moved++;
      }
      return true;
    });
  } catch (e) { return res.status(500).json(fail(`Carry-forward failed: ${e.message}`, 500)); }
  audit(req.user, "CARRY_FORWARD", "bnr_fee_assignments", to.id, { from_ay: from.name, to_ay: to.name, students: moved, total: totalOutstanding });
  res.json(ok({ from_ay: from.name, to_ay: to.name, students: moved, total_outstanding: totalOutstanding }));
});

/* ============================ G03 · late fine by policy (preview first) ============================ */
r.post("/api/bnr/fees/apply-late-fine", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const perDay = r2(b.per_day);
  if (!(perDay > 0)) return res.status(400).json(fail("Per-day fine must be greater than zero"));
  const effective = clean(b.effective_date) || todayLocal();
  const cap = b.cap ? r2(b.cap) : null;
  const ltf = get("SELECT * FROM fee_heads WHERE code='LTF'");
  const fines = [];
  const gradeFilter = b.grade_id ? +b.grade_id : null;
  const holders = all(`SELECT DISTINCT fa.holder_id id FROM bnr_fee_assignments fa
    ${gradeFilter ? "JOIN students st ON st.id=fa.holder_id AND st.grade_id=" + gradeFilter : ""}
    WHERE fa.holder_type='student' AND fa.status='active'`);
  for (const h of holders) {
    const { heads } = headBalances("student", h.id);
    for (const head of heads) {
      if (!head.due_date || head.due_date >= effective || head.overdue <= 0.01) continue;
      if (head.code === "LTF" || head.code === "ARR") continue;
      const days = Math.max(1, Math.round((new Date(effective) - new Date(head.due_date)) / 86400000));
      let fine = r2(perDay * days);
      if (cap != null) fine = r2(Math.min(fine, cap));
      if (fine <= 0) continue;
      const s = get("SELECT s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') name FROM students s WHERE s.id=?", [h.id]);
      fines.push({ student_id: h.id, student: s?.name || `#${h.id}`, admission_no: s?.admission_no, head: head.head, overdue: head.overdue, days, fine });
    }
  }
  if (b.dry_run) return res.json(ok({ dry_run: true, effective, per_day: perDay, fines: fines.slice(0, 200), students: new Set(fines.map((f) => f.student_id)).size, total: r2(fines.reduce((a, x) => a + x.fine, 0)) }));
  let created = 0;
  try {
    withTx(() => {
      for (const f of fines) {
        run(`INSERT INTO bnr_fee_assignments (holder_type, holder_id, academic_year_id, fee_head_id, amount, due_date, source, reason, status, created_by)
          VALUES ('student',?,?,?,?,?, 'LATE_FINE', ?, 'active', ?)`,
          [f.student_id, AY().id, ltf.id, f.fine, effective, `Late fine @ ₹${perDay}/day × ${f.days} days — ${f.head} overdue (G03)`, req.user?.name]);
        created++;
      }
      return true;
    });
  } catch (e) { return res.status(500).json(fail(`Late fine could not be applied: ${e.message}`, 500)); }
  audit(req.user, "APPLY_LATE_FINE", "bnr_fee_assignments", 0, { effective, per_day: perDay, fines: created, total: r2(fines.reduce((a, x) => a + x.fine, 0)) });
  res.json(ok({ effective, per_day: perDay, fines_created: created, total: r2(fines.reduce((a, x) => a + x.fine, 0)) }));
});

/* ============================ W7 · family desk — one payment, one receipt per child ============================ */
r.post("/api/bnr/receipts/family", requireAuth(COLLECT_ROLES), (req, res) => {
  const b = req.body || {};
  const children = Array.isArray(b.children) ? b.children : [];
  if (children.length < 2) return res.status(400).json(fail("Family collection needs at least two children (W7)"));
  const payments = (b.payments || []).map((p) => ({ mode: clean(p.mode), amount: r2(p.amount), bank_account_id: p.bank_account_id ? +p.bank_account_id : null, utr: clean(p.utr) || null, cheque_no: clean(p.cheque_no) || null, cheque_bank: clean(p.cheque_bank) || null, cheque_date: clean(p.cheque_date) || null, online_ref: clean(p.online_ref) || null })).filter((p) => p.amount > 0);
  const payTotal = r2(payments.reduce((s, x) => s + x.amount, 0));
  const childrenTotal = r2(children.reduce((s, c) => s + r2(c.amount), 0));
  if (!payments.length) return res.status(400).json(fail("Add at least one payment part"));
  if (Math.abs(payTotal - childrenTotal) > 0.01) return res.status(400).json(fail(`Payment ${payTotal} does not equal the children total ${childrenTotal}`));
  for (const p of payments) {
    if (p.mode === "UPI") {
      if (!/^\d{12}$/.test(p.utr || "")) return res.status(400).json(fail("UPI needs a 12-digit UTR (RCP-04)"));
      const c = utrConflict(p.utr);
      if (c) return res.status(409).json(fail(`UTR ${p.utr} is already used on receipt ${c.receipt_no}`, 409));
    }
  }
  const prepared = children.map((c) => {
    const holder = holderInfo(clean(c.holder_type) || "student", +c.holder_id);
    if (!holder) return { error: `Holder ${c.holder_id} not found` };
    const alloc = allocateOldestFirst(holder.type, holder.id, r2(c.amount));
    if (!alloc.lines.length) return { error: `${holder.name} has nothing due` };
    let amount = r2(c.amount);
    if (alloc.unallocated > 0.01 && !b.allow_advance) return { error: `${holder.name}: payment exceeds dues by ${alloc.unallocated} (tick allow advance)` };
    if (alloc.unallocated > 0.01) alloc.lines[0].amount = r2(alloc.lines[0].amount + alloc.unallocated);
    return { holder, lines: alloc.lines, amount, advance_credit: alloc.unallocated };
  });
  const bad = prepared.find((p) => p.error);
  if (bad) return res.status(400).json(fail(bad.error));
  const receipts = [];
  try {
    withTx(() => {
      for (const p of prepared) {
        const no = nextReceiptNo();
        const v = { holder: p.holder, date: clean(b.date) || todayLocal(), lines: p.lines, payments, discount: { amount: 0, discount_id: null, name: "", remarks: "" }, payable: p.amount, lineTotal: p.amount, payTotal: p.amount, advance_credit: p.advance_credit, reason: "Family desk collection" };
        const rid = run(`INSERT INTO bnr_receipts (receipt_no, revision, holder_type, holder_id, receipt_date, total, discount_amount,
            remarks, status, collected_by, collected_by_name, verify_token)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          [no, 1, p.holder.type, p.holder.id, v.date, p.amount, 0, clean(b.remarks) || "Family desk — one receipt per child (W7)", "issued", req.user.id, req.user?.name, sha256(`bnr-receipt:${no}`).slice(0, 24)]).lastInsertRowid;
        postReceiptLedger(rid, 1, v, req.user);
        receipts.push(receiptDetail(rid));
      }
      return true;
    });
  } catch (e) { return res.status(500).json(fail(`Family collection could not be posted: ${e.message}`, 500)); }
  audit(req.user, "FAMILY_COLLECT", "bnr_receipt", receipts[0]?.id, { receipts: receipts.map((x) => x.receipt_no), total: payTotal });
  res.json(ok({ receipts, total: payTotal }));
});

/* ============================ M6 · Financial Planning → Accounting link ============================ */
r.get("/api/bnr/expense-requests/payable", requireAuth(FIN), (req, res) => {
  // approved-and-unpaid requests payable from Accounting (M6): both the committee-approved
  // and the auto-approved (under-threshold) states qualify; 'Paid' rows are excluded
  const rows = all(`SELECT er.id, er.request_code, er.cost_center, er.category, er.amount, er.payee_name, er.description, er.status
    FROM expense_requests er WHERE er.status IN ('Approved','AUTO_APPROVED') AND er.paid_at IS NULL
    ORDER BY er.decided_at DESC, er.id DESC LIMIT 100`);
  res.json(ok({ requests: rows }));
});
function markRequestPaidTx(requestId, expense, actorName) {
  const er = get("SELECT * FROM expense_requests WHERE id=?", [requestId]);
  if (!er || !["Approved", "AUTO_APPROVED"].includes(er.status) || er.paid_at) return; // already paid or not approvable
  run(`UPDATE expense_requests SET status='Paid', paid_at=datetime('now'), payment_mode=?, payment_ref=?, advice_no=COALESCE(advice_no, ?),
    handover_ack='bnr-accounting' WHERE id=?`,
    [expense.mode, `${expense.voucher_no} · ${expense.reference_no || expense.mode}`, expense.voucher_no, requestId]);
  audit({ id: null, name: actorName, role: "System" }, "PAY_REQUEST", "expense_request", requestId, { voucher_no: expense.voucher_no, amount: expense.amount });
}

/* ============================ M6 · payroll → expense heads + bank (A19 / G15, idempotent) ============================ */
export function postPayrollToLedger(runId, actorName) {
  const pr = get("SELECT * FROM payroll_runs WHERE id=?", [runId]);
  if (!pr) return { error: "Payroll run not found" };
  if (pr.status !== "Bank Released") return { error: `Run is ${pr.status} — only Bank Released runs post to the ledger` };
  const salary = get("SELECT id FROM chart_of_accounts WHERE code='5100'");
  const pf = get("SELECT id FROM chart_of_accounts WHERE code='5150'");
  const bankCoa = get(`SELECT ca.id FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ca.code='1101'`);
  if (!salary || !pf || !bankCoa) return { error: "Salary/PF/settlement accounts are not configured" };
  const date = todayLocal();
  const posted = [];
  // net salary leaves the bank; statutory deductions post to the PF head (idempotent per part)
  const parts = [
    { key: "salary", amount: r2(pr.net), account: salary.id, narration: `Payroll ${pr.period} — net salary for ${pr.employees} employees` },
    { key: "pf", amount: r2(pr.deductions), account: pf.id, narration: `Payroll ${pr.period} — PF & statutory contributions` },
  ];
  for (const part of parts) {
    if (!(part.amount > 0)) continue;
    // idempotency: the engine dedupes by source key; skip the register row if it already exists
    const prior = get(`SELECT id, voucher_no FROM bnr_expenses WHERE narration LIKE ?`, [`Payroll ${pr.period} — ${part.key === "pf" ? "PF" : "net salary"}%`]);
    if (prior) { posted.push({ part: part.key, amount: part.amount, voucher_no: prior.voucher_no, replay: true }); continue; }
    const ev = emitPostingEvent({
      source_module: "bnr_payroll", source_id: `${part.key}:${pr.id}`, event_type: "bnr.expense_paid", actor: actorName,
      payload: { amount: part.amount, expense_account: part.account, cash_account: bankCoa.id, date, mode: "Online Transfer", narration: part.narration },
    });
    if (ev?.error) return { error: `Posting engine: ${ev.error}` };
    // A19: the register row too, so the Expense Report and the ledger agree — nobody re-types salary
    const voucherRow = ev?.voucher ? get("SELECT voucher_no FROM vouchers WHERE id=?", [ev.voucher.id]) : null;
    const voucherNo = ev?.voucher?.voucher_no || voucherRow?.voucher_no || null;
    const party = `Payroll — ${pr.period} (${part.key === "pf" ? "PF & statutory" : "staff net salary"})`;
    const regNo = nextVoucherDocNo();
    const settleBank = get(`SELECT ba.id id FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ca.code='1101'`);
    const eid = run(`INSERT INTO bnr_expenses (voucher_no, revision, expense_date, party_name, vendor_id, head_id, amount, mode,
        bank_account_id, reference_no, narration, approved_by_text, status, created_by)
      VALUES (?,1,?,?,?,?,?,?,?,?,?,?, 'posted', ?)`,
      [regNo, date, party, null, part.account, part.amount, "Online Transfer", settleBank?.id ?? null,
        `PAYROLL-${pr.period}-${part.key}`, part.narration, actorName || "Payroll", actorName || "Payroll"]).lastInsertRowid;
    if (voucherNo) run("UPDATE bnr_expenses SET posted_voucher_no=? WHERE id=?", [voucherNo, eid]);
    posted.push({ part: part.key, amount: part.amount, voucher_no: voucherNo, register_no: regNo, replay: !!ev?.duplicate });
  }
  return { posted, period: pr.period, gross: pr.gross, net: pr.net, deductions: pr.deductions };
}

/* ============================ M6 · scholarship award → fee-head discount (A23 / G07, exactly once) ============================ */
export function applyScholarshipDiscount({ awardNo, studentId, value, programmeName, actorName }) {
  const prior = get("SELECT COUNT(*) c FROM bnr_discount_grants WHERE award_no=?", [awardNo]).c;
  if (prior) return { already_applied: true, grants: prior };
  const amount = r2(value);
  if (!(amount > 0)) return { error: "Award value must be greater than zero" };
  const { heads, totals } = headBalances("student", studentId);
  if (!heads.length || totals.outstanding <= 0.01) {
    return { error: "No outstanding fees to discount — the award is recorded but does not change the fee balance" };
  }
  const ordered = [...heads].sort((a, b) => (a.due_date || "9999-12-31").localeCompare(b.due_date || "9999-12-31") || a.fee_head_id - b.fee_head_id);
  let remaining = r2(Math.min(amount, totals.outstanding));
  const applied = r2(remaining);
  for (const h of ordered) {
    if (remaining <= 0.01) break;
    if (h.balance <= 0.01) continue;
    const amt = r2(Math.min(h.balance, remaining));
    run(`INSERT INTO bnr_discount_grants (holder_type, holder_id, fee_head_id, discount_id, amount, remarks, granted_by, granted_at, award_no)
      VALUES ('student',?,?,?,?,?,?,?,?)`,
      [studentId, h.fee_head_id, null, amt, `Scholarship ${programmeName || ""} ${awardNo} — approved award (G07)`.trim(), actorName || "Scholarships", nowLocal(), awardNo]);
    remaining = r2(remaining - amt);
  }
  const unapplied = r2(amount - applied);
  return { applied, unapplied, note: unapplied > 0 ? `Only ₹${applied} of ₹${amount} could be applied — the rest waits for new dues (held on the award).` : null };
}


/* ============================ W13 · payment links (application fee & dues) ============================
   "Pre-admission payment link for the application fee (reuse Online Payments; preview
   before sending)" + M4 "Payment Links for the application fee and dues (preview,
   expiry)". One active link per holder; preview is REQUIRED before send (ground rule 7);
   a settled link issues exactly ONE receipt through the shared writer with the same
   idempotency/no-duplicate rules as G16 gateway payments. */
const PAY_LINK_URL = (token) => `https://pay.learnx.school/bnr/${token}`;
function renderPayLinkMessage(link, holder) {
  const t = get("SELECT * FROM comm_templates WHERE code=?", [link.purpose === "application_fee" ? "bnr_application_fee_link" : "bnr_fee_reminder"]);
  const heads = headBalances(link.holder_type, link.holder_id);
  const dueHeads = (heads.heads || []).filter((h) => h.balance > 0.01);
  const merge = {
    parent_name: holder.guardian || "Parent",
    student_name: holder.name,
    application_no: holder.code || "",
    class: holder.class || "",
    amount: r2(link.amount).toFixed(2),
    outstanding: r2(heads.totals.outstanding).toFixed(2),
    heads: dueHeads.map((h) => h.head).join(", ") || "—",
    due_date: (dueHeads[0]?.due_date) || "—",
    payment_link: PAY_LINK_URL(link.token),
    school: schoolMeta().name,
  };
  const sub = (t?.subject || "Fee payment link — {{school}}").replace(/\{\{(\w+)\}\}/g, (_, k) => merge[k] ?? "");
  const body = (t?.body || "Dear {{parent_name}}, please pay ₹{{amount}} here: {{payment_link}}").replace(/\{\{(\w+)\}\}/g, (_, k) => merge[k] ?? "");
  return { template: t?.code || "adhoc", subject: sub, body, channels: t?.channels || "WhatsApp,Email,SMS", merge };
}
r.get("/api/bnr/payment-links", requireAuth(COLLECT_ROLES), (req, res) => {
  const holderType = clean(req.query.holder_type), holderId = +req.query.holder_id;
  if (!holderType || !holderId) return res.status(400).json(fail("holder_type and holder_id are required"));
  const holder = holderInfo(holderType, holderId);
  if (!holder) return res.status(404).json(fail("Holder not found", 404));
  const links = all(`SELECT l.*, (SELECT receipt_no FROM bnr_receipts WHERE id=l.paid_receipt_id) receipt_no
    FROM bnr_payment_links l WHERE l.holder_type=? AND l.holder_id=? ORDER BY l.id DESC LIMIT 10`, [holderType, holderId]);
  const due = headBalances(holderType, holderId).totals;
  res.json(ok({ links, holder, due, purpose: holderType === "application" ? "application_fee" : "dues" }));
});
r.post("/api/bnr/payment-links", requireAuth(COLLECT_ROLES), (req, res) => {
  const b = req.body || {};
  const holderType = clean(b.holder_type), holderId = +b.holder_id;
  const holder = holderInfo(holderType, holderId);
  if (!holder) return res.status(404).json(fail("Holder not found", 404));
  const { totals, heads } = headBalances(holderType, holderId);
  if (totals.outstanding <= 0.01) return res.status(400).json(fail("Nothing is due for this holder — nothing to link"));
  const amount = r2(Number(b.amount) > 0 ? Number(b.amount) : totals.outstanding);
  if (amount <= 0) return res.status(400).json(fail("Amount must be greater than zero"));
  if (amount > r2(totals.outstanding + 0.01) && b.allow_advance !== true) {
    return res.status(400).json(fail(`Amount exceeds the ${inr(totals.outstanding)} due — resend with allow_advance to collect the excess as credit (G04)`));
  }
  const existing = get(`SELECT * FROM bnr_payment_links WHERE holder_type=? AND holder_id=? AND status='active'`, [holderType, holderId]);
  if (existing) return res.status(409).json(fail(`An active link already exists (${PAY_LINK_URL(existing.token)}) — expire or settle it first`, 409));
  const token = randomUUID().replace(/-/g, "").slice(0, 20);
  const days = Math.min(90, Math.max(1, parseInt(b.expires_days) || 7));
  const purpose = holderType === "application" ? "application_fee" : "dues";
  const id = run(`INSERT INTO bnr_payment_links (holder_type, holder_id, token, amount, purpose, status, expires_at, created_by)
    VALUES (?,?,?,?,?,'active', date('now','+${days} days'), ?)`, [holderType, holderId, token, amount, purpose, req.user?.name || "System"]).lastInsertRowid;
  // the create response renders the message for the operator to read — that IS the
  // preview pass (ground rule 7); /preview re-renders it any time before sending.
  run("UPDATE bnr_payment_links SET previewed_at=? WHERE id=?", [nowLocal(), id]);
  const link = get("SELECT * FROM bnr_payment_links WHERE id=?", [id]);
  audit(req.user, "CREATE_PAYMENT_LINK", "bnr_payment_link", id, { holder: `${holderType}:${holderId}`, amount, expires_at: link.expires_at });
  res.json(ok({ link, url: PAY_LINK_URL(token), preview: renderPayLinkMessage(link, holder), heads: heads.filter((h) => h.balance > 0.01) }));
});
r.post("/api/bnr/payment-links/:id(\\d+)/preview", requireAuth(COLLECT_ROLES), (req, res) => {
  const link = get("SELECT * FROM bnr_payment_links WHERE id=?", [req.params.id]);
  if (!link) return res.status(404).json(fail("Payment link not found", 404));
  if (link.status !== "active") return res.status(400).json(fail(`Link is already ${link.status}`));
  if (link.expires_at && link.expires_at < todayLocal()) return res.status(400).json(fail(`Link expired on ${link.expires_at}`));
  const holder = holderInfo(link.holder_type, link.holder_id);
  if (!holder) return res.status(404).json(fail("Holder not found", 404));
  run("UPDATE bnr_payment_links SET previewed_at=? WHERE id=?", [nowLocal(), link.id]); // ground rule 7: preview BEFORE send
  const consent = guardianConsent(link.holder_type, link.holder_id); // G22: Consent Vault checked before any send
  res.json(ok({ link, url: PAY_LINK_URL(link.token), message: renderPayLinkMessage({ ...link, previewed_at: nowLocal() }, holder), consent }));
});
r.post("/api/bnr/payment-links/:id(\\d+)/send", requireAuth(COLLECT_ROLES), (req, res) => {
  const link = get("SELECT * FROM bnr_payment_links WHERE id=?", [req.params.id]);
  if (!link) return res.status(404).json(fail("Payment link not found", 404));
  if (link.status !== "active") return res.status(400).json(fail(`Link is already ${link.status}`));
  if (!link.previewed_at) return res.status(409).json(fail("Preview the message before sending it (ground rule 7)", 409));
  if (link.sent_at) return res.status(409).json(fail(`Link was already sent at ${String(link.sent_at).slice(0, 16)} — no duplicate sends`, 409));
  const holder = holderInfo(link.holder_type, link.holder_id);
  if (!holder) return res.status(404).json(fail("Holder not found", 404));
  const consent = guardianConsent(link.holder_type, link.holder_id); // G22: Consent Vault
  if (!consent.allowed_channels.length) return res.status(409).json(fail("The parent has opted out of every message channel (Consent Vault) — record the refusal before sending", 409));
  const message = renderPayLinkMessage(link, holder);
  const channels = consent.allowed_channels.join(",");
  run("UPDATE bnr_payment_links SET sent_at=?, sent_channels=? WHERE id=?", [nowLocal(), channels, link.id]);
  run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
    [req.user?.id ?? 0, message.subject, message.body, "payment_link", JSON.stringify({ link_id: link.id, url: PAY_LINK_URL(link.token), channel: "outbox" })]);
  audit(req.user, "SEND_PAYMENT_LINK", "bnr_payment_link", link.id, { holder: `${link.holder_type}:${link.holder_id}`, amount: link.amount, channels: message.channels });
  res.json(ok({ link: get("SELECT * FROM bnr_payment_links WHERE id=?", [link.id]), message }));
});
r.post("/api/bnr/payment-links/:id(\\d+)/expire", requireAuth(FIN), (req, res) => {
  const link = get("SELECT * FROM bnr_payment_links WHERE id=?", [req.params.id]);
  if (!link) return res.status(404).json(fail("Payment link not found", 404));
  if (link.status !== "active") return res.status(400).json(fail(`Link is already ${link.status}`));
  run("UPDATE bnr_payment_links SET status='expired' WHERE id=?", [link.id]);
  audit(req.user, "EXPIRE_PAYMENT_LINK", "bnr_payment_link", link.id, { reason: clean(req.body?.reason) || "manual expiry" });
  res.json(ok({ link: get("SELECT * FROM bnr_payment_links WHERE id=?", [link.id]) }));
});
/* settle = the parent paid the link online -> exactly ONE receipt (same rules as G16:
   idempotency key link:<id>, oldest-due-first, excess as advance credit, settlement bank) */
r.post("/api/bnr/payment-links/:id(\\d+)/settle", requireAuth(FIN), (req, res) => {
  const link = get("SELECT * FROM bnr_payment_links WHERE id=?", [req.params.id]);
  if (!link) return res.status(404).json(fail("Payment link not found", 404));
  if (link.status === "paid") {
    const prior = receiptDetail(link.paid_receipt_id);
    return res.json(ok({ receipt: prior, idempotent_replay: true })); // webhook retry ⇒ no duplicate
  }
  if (link.status !== "active") return res.status(400).json(fail(`Link is ${link.status} — it cannot be settled`));
  if (link.expires_at && link.expires_at < todayLocal()) return res.status(400).json(fail(`Link expired on ${link.expires_at}`));
  const holder = holderInfo(link.holder_type, link.holder_id);
  if (!holder) return res.status(404).json(fail("Holder not found", 404));
  const amount = r2(link.amount);
  const { lines, unallocated } = allocateOldestFirst(link.holder_type, link.holder_id, amount);
  if (!lines.length) return res.status(409).json(fail("Nothing is due for this holder any more — refund the online payment instead (G05)", 409));
  if (unallocated > 0.01 && req.body?.allow_advance !== true) {
    return res.status(409).json(fail(`The link (${inr(amount)}) now exceeds dues by ${inr(unallocated)} — resend with allow_advance to hold the excess as credit (G04)`, 409));
  }
  if (unallocated > 0.01) lines[0].amount = r2(lines[0].amount + unallocated); // G04 credit carried forward
  const idemKey = `link:${link.id}`;
  const prior = get("SELECT * FROM bnr_receipts WHERE idempotency_key=?", [idemKey]);
  if (prior) return res.json(ok({ receipt: receiptDetail(prior.id), idempotent_replay: true }));
  const v = {
    holder, date: todayLocal(), lines, payable: amount, lineTotal: amount, payTotal: amount, advance_credit: unallocated,
    discount: { amount: 0, discount_id: null, name: "", remarks: "" },
    payments: [{ mode: "Online Transfer", amount, bank_account_id: SETTLEMENT_BANK(), utr: null, cheque_no: null, cheque_bank: null, cheque_date: null, online_ref: `LNK-${link.token.slice(0, 8).toUpperCase()}` }],
    reason: "Payment-link settlement",
  };
  const no = nextReceiptNo();
  let rid;
  try { rid = insertReceiptTx({ no, holder, date: v.date, payable: amount, discount: v.discount, remarks: `Payment link ${PAY_LINK_URL(link.token)} — online settlement (W13)`, actor: req.user, idemKey, v }); }
  catch (e) { return res.status(500).json(fail(`Receipt could not be posted: ${e.message}`, 500)); }
  run("UPDATE bnr_payment_links SET status='paid', paid_receipt_id=? WHERE id=?", [rid, link.id]);
  audit(req.user, "SETTLE_PAYMENT_LINK", "bnr_payment_link", link.id, { receipt_no: no, amount });
  res.json(ok({ receipt: receiptDetail(rid), advance_credit: unallocated }));
});

/* ============================ W11 · accountant exports (Tally XML + Excel day book) ============================
   Tally-compatible XML vouchers + an Excel day book for the auditor — both derived
   from the ONE voucher ledger, so the export can never disagree with the books (A16). */
function exportPeriod(req) {
  const ay = AY();
  return {
    from: clean(req.query.from) || String(ay.start_date).slice(0, 10),
    to: clean(req.query.to) || todayLocal(),
  };
}
function exportVouchers(from, to) {
  return all(`SELECT v.id, v.voucher_no, v.kind, v.date, v.narration, v.status, v.prepared_by, v.posted_by,
      l.account_id, ca.name account_name, l.debit, l.credit, l.memo
    FROM vouchers v JOIN voucher_lines l ON l.voucher_id=v.id JOIN chart_of_accounts ca ON ca.id=l.account_id
    WHERE v.date BETWEEN ? AND ? AND v.status='posted'
    ORDER BY v.date, v.id, l.id`, [from, to]);
}
const xmlEsc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
r.get("/api/bnr/accountant/preview", requireAuth(FIN), (req, res) => {
  const { from, to } = exportPeriod(req);
  const rows = exportVouchers(from, to);
  const byNo = new Map();
  for (const x of rows) {
    if (!byNo.has(x.voucher_no)) byNo.set(x.voucher_no, { kind: x.kind, date: x.date, debit: 0, credit: 0 });
    const e = byNo.get(x.voucher_no);
    e.debit = r2(e.debit + x.debit); e.credit = r2(e.credit + x.credit);
  }
  const kinds = {};
  for (const e of byNo.values()) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  const totalDebit = r2(rows.reduce((s, x) => s + x.debit, 0));
  const totalCredit = r2(rows.reduce((s, x) => s + x.credit, 0));
  res.json(ok({
    from, to, voucher_lines: rows.length, vouchers: byNo.size, kinds,
    total_debit: totalDebit, total_credit: totalCredit,
    balanced: Math.abs(totalDebit - totalCredit) < 0.01,
    receipts: get("SELECT COUNT(*) c FROM bnr_receipts WHERE receipt_date BETWEEN ? AND ? AND status!='cancelled'", [from, to]).c,
    expenses: get("SELECT COUNT(*) c FROM bnr_expenses WHERE expense_date BETWEEN ? AND ? AND status!='cancelled'", [from, to]).c,
  }));
});
r.get("/api/bnr/accountant/tally.xml", requireAuth(FIN), (req, res) => {
  const { from, to } = exportPeriod(req);
  const rows = exportVouchers(from, to);
  const byNo = new Map();
  for (const x of rows) {
    if (!byNo.has(x.voucher_no)) byNo.set(x.voucher_no, { kind: x.kind, date: x.date, narration: x.narration, lines: [] });
    byNo.get(x.voucher_no).lines.push(x);
  }
  const tallyKind = (k) => (["Receipt", "Payment", "Journal", "Contra"].includes(k) ? k : "Journal");
  const parts = [];
  for (const [no, v] of byNo) {
    const entries = v.lines.map((l) => `      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>${xmlEsc(l.account_name)}</LEDGERNAME>
        <ISDEEMEDPOSITIVE>${l.debit > 0 ? "Yes" : "No"}</ISDEEMEDPOSITIVE>
        <LEDGERFROMITEM>No</LEDGERFROMITEM>
        <AMOUNT>${l.debit > 0 ? "-" : ""}${r2(l.debit > 0 ? l.debit : l.credit).toFixed(2)}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>`).join("\n");
    parts.push(`    <TALLYMESSAGE xmlns:UDF="TallyUDF">
     <VOUCHER VCHTYPE="${tallyKind(v.kind)}" ACTION="Create" OBJVIEW="Accounting Voucher View">
      <DATE>${String(v.date).replace(/-/g, "")}</DATE>
      <EFFECTIVEDATE>${String(v.date).replace(/-/g, "")}</EFFECTIVEDATE>
      <VOUCHERTYPENAME>${tallyKind(v.kind)}</VOUCHERTYPENAME>
      <VOUCHERNUMBER>${xmlEsc(no)}</VOUCHERNUMBER>
      <NARRATION>${xmlEsc(v.narration || "")}</NARRATION>
${entries}
     </VOUCHER>
    </TALLYMESSAGE>`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
 <HEADER>
  <TALLYREQUEST>Import Data</TALLYREQUEST>
 </HEADER>
 <BODY>
  <IMPORTDATA>
   <REQUESTDESC>
    <REPORTNAME>Vouchers</REPORTNAME>
    <STATICVARIABLES>
     <SVCURRENTCOMPANY>${xmlEsc(schoolMeta().name)}</SVCURRENTCOMPANY>
     <SVEXPORTFORMAT>Tally XML</SVEXPORTFORMAT>
    </STATICVARIABLES>
   </REQUESTDESC>
   <REQUESTDATA>
${parts.join("\n")}
   </REQUESTDATA>
  </IMPORTDATA>
 </BODY>
</ENVELOPE>
`;
  audit(req.user, "ACCOUNTANT_EXPORT", "tally_xml", 0, { from, to, vouchers: byNo.size });
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="BNR_Tally_${from}_${to}.xml"`);
  res.send(xml);
});
r.get("/api/bnr/accountant/daybook.xlsx", requireAuth(FIN), (req, res) => {
  const { from, to } = exportPeriod(req);
  const rows = exportVouchers(from, to);
  const wb = XLSX.utils.book_new();
  const aoa = [["Date", "Voucher No", "Type", "Account", "Debit", "Credit", "Narration", "Posted By"]];
  for (const x of rows) aoa.push([x.date, x.voucher_no, x.kind, x.account_name, r2(x.debit), r2(x.credit), x.narration || x.memo || "", x.posted_by || x.prepared_by || ""]);
  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet["!cols"] = [{ wch: 11 }, { wch: 22 }, { wch: 10 }, { wch: 30 }, { wch: 12 }, { wch: 12 }, { wch: 48 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, sheet, "Day Book");
  const days = new Map();
  for (const x of rows) {
    if (!days.has(x.date)) days.set(x.date, { debit: 0, credit: 0, n: new Set() });
    const d = days.get(x.date);
    d.debit = r2(d.debit + x.debit); d.credit = r2(d.credit + x.credit); d.n.add(x.voucher_no);
  }
  const sum = [["Date", "Vouchers", "Total Debit", "Total Credit"]];
  for (const [date, d] of [...days.entries()].sort()) sum.push([date, d.n.size, d.debit, d.credit]);
  sum.push(["TOTAL", new Set(rows.map((x) => x.voucher_no)).size, r2(rows.reduce((s, x) => s + x.debit, 0)), r2(rows.reduce((s, x) => s + x.credit, 0))]);
  const sumSheet = XLSX.utils.aoa_to_sheet(sum);
  sumSheet["!cols"] = [{ wch: 11 }, { wch: 10 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, sumSheet, "Daily Totals");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  audit(req.user, "ACCOUNTANT_EXPORT", "daybook_xlsx", 0, { from, to, lines: rows.length });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="BNR_DayBook_${from}_${to}.xlsx"`);
  res.send(buf);
});

/* ============================ G01/W14 · go-live migration — students + opening dues per head ============================
   CSV import with a validation report: dry-run validates everything and writes
   nothing; commit is one transaction and skips students who already carry an OPENING
   assignment (idempotent re-import). */
const MIG_COLS = ["admission_no", "student_name", "grade", "section", "guardian_phone", "fee_head_code", "amount", "due_date"];
function parseMigrationCsv(text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  if (!lines.length) return { error: "The CSV is empty — paste rows or download the template" };
  const head = lines[0].split(",").map((h) => h.toLowerCase().replace(/[^a-z_]/g, ""));
  if (!head.includes("admission_no") || !head.includes("fee_head_code")) {
    return { error: `Columns admission_no and fee_head_code are required — expected header: ${MIG_COLS.join(",")}` };
  }
  const idx = Object.fromEntries(MIG_COLS.map((c) => [c, head.indexOf(c)]));
  const rows = [];
  lines.slice(1).forEach((line, i) => {
    const cells = line.split(",").map((c) => c.trim());
    const row = { line: i + 2 };
    for (const c of MIG_COLS) row[c] = idx[c] >= 0 ? (cells[idx[c]] ?? "") : "";
    rows.push(row);
  });
  return { rows };
}
function validateMigration(rows, goLiveDate) {
  const report = { rows: rows.length, students_matched: 0, students_to_create: [], errors: [], warnings: [], unknown_heads: [], by_head: {}, grand_total: 0, seen: new Set() };
  const heads = all("SELECT * FROM fee_heads WHERE active=1");
  const headByCode = new Map(heads.map((h) => [h.code.toUpperCase(), h]));
  for (const r of rows) {
    const tag = `row ${r.line}`;
    if (!r.admission_no) { report.errors.push(`${tag}: admission_no is missing`); continue; }
    const head = headByCode.get(String(r.fee_head_code || "").toUpperCase());
    if (!head) { report.unknown_heads.push(r.fee_head_code); report.errors.push(`${tag}: unknown fee head "${r.fee_head_code || "—"}"`); continue; }
    const amount = Number(r.amount);
    if (!(amount > 0)) { report.errors.push(`${tag}: amount must be greater than zero (got "${r.amount || "—"}")`); continue; }
    const key = `${r.admission_no}|${head.code}`;
    if (report.seen.has(key)) { report.errors.push(`${tag}: duplicate row — ${r.admission_no} already has ${head.code} in this file`); continue; }
    report.seen.add(key);
    const student = get("SELECT * FROM students WHERE admission_no=?", [r.admission_no]);
    if (student) {
      report.students_matched++;
      if (r.student_name && student.first_name && !`${student.first_name} ${student.last_name || ""}`.toLowerCase().includes(String(r.student_name).split(/\s+/)[0].toLowerCase())) {
        report.warnings.push(`${tag}: ${r.admission_no} already exists (${student.first_name} ${student.last_name || ""}) — the CSV name "${r.student_name}" was ignored`);
      }
      if (student.status !== "Active") report.warnings.push(`${tag}: ${r.admission_no} is ${student.status} — dues still import, but the desk flags the status`);
    } else {
      if (!r.student_name) { report.errors.push(`${tag}: student_name is required to create ${r.admission_no}`); continue; }
      const grade = all("SELECT * FROM grades").find((g) => g.name.toLowerCase().replace(/\s+/g, "") === String(r.grade || "").toLowerCase().replace(/\s+/g, ""));
      if (!grade) { report.errors.push(`${tag}: grade "${r.grade || "—"}" not recognised (use the school's grade names, e.g. Grade 5)`); continue; }
      const section = r.section
        ? all("SELECT * FROM sections WHERE grade_id=?", [grade.id]).find((s) => s.name.toLowerCase() === String(r.section).toLowerCase())
        : all("SELECT * FROM sections WHERE grade_id=? ORDER BY id LIMIT 1", [grade.id])[0];
      if (!section) { report.errors.push(`${tag}: section "${r.section || "—"}" not found in ${grade.name}`); continue; }
      if (!report.students_to_create.some((p) => p.admission_no === r.admission_no)) {
        report.students_to_create.push({ admission_no: r.admission_no, name: r.student_name, grade_id: grade.id, section_id: section.id, grade: grade.name, section: section.name, phone: r.guardian_phone || null, row: tag });
      }
    }
    const due = r.due_date && /^\d{4}-\d{2}-\d{2}$/.test(r.due_date) ? r.due_date : goLiveDate;
    report.by_head[head.code] = r2((report.by_head[head.code] || 0) + amount);
    report.grand_total = r2(report.grand_total + amount);
  }
  const uniqueStudents = new Set(rows.filter((r) => r.admission_no).map((r) => r.admission_no));
  report.students = uniqueStudents.size;
  report.valid = report.errors.length === 0;
  return report;
}
r.get("/api/bnr/migration/template", requireAuth(FIN), (req, res) => {
  const heads = all("SELECT code, name FROM fee_heads WHERE active=1 ORDER BY id");
  const csv = `# BNR go-live import — one row per student x fee head. Repeated admission_no rows merge into one student.\n`
    + `# ${MIG_COLS.join(",")}\n`
    + `# fee_head_code must be one of: ${heads.map((h) => h.code).join(" | ")}\n`
    + `# grade uses the school's names (e.g. Grade 5); section optional for new students (defaults to the first section).\n`
    + `# due_date optional (YYYY-MM-DD) — defaults to the go-live date on commit.\n`
    + `${MIG_COLS.join(",")}\n`
    + `SOHS-NEW-001,Aarav Menon,Grade 5,B,+91 98450 11111,TUI,36000,2026-06-01\n`
    + `SOHS-NEW-001,Aarav Menon,Grade 5,B,+91 98450 11111,TRN,12000,2026-06-01\n`
    + `SOHS-EXISTING-9,,,,,ARR,3000,2026-06-01\n`;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="bnr_golive_import_template.csv"');
  res.send(csv);
});
r.post("/api/bnr/migration/dry-run", requireAuth(FIN), (req, res) => {
  const parsed = parseMigrationCsv(req.body?.csv_text);
  if (parsed.error) return res.status(400).json(fail(parsed.error));
  const goLive = /^\d{4}-\d{2}-\d{2}$/.test(clean(req.body?.go_live_date)) ? clean(req.body.go_live_date) : todayLocal();
  const report = validateMigration(parsed.rows, goLive);
  res.json(ok({ report: { ...report, seen: undefined }, go_live_date: goLive }));
});
r.post("/api/bnr/migration/commit", requireAuth(FIN), (req, res) => {
  const parsed = parseMigrationCsv(req.body?.csv_text);
  if (parsed.error) return res.status(400).json(fail(parsed.error));
  const goLive = /^\d{4}-\d{2}-\d{2}$/.test(clean(req.body?.go_live_date)) ? clean(req.body.go_live_date) : todayLocal();
  const report = validateMigration(parsed.rows, goLive);
  if (!report.valid) return res.status(400).json(fail(`Fix the ${report.errors.length} error(s) in the CSV first — the dry-run report lists every row`, 400));
  let createdStudents = 0, createdAssignments = 0, skippedAssignments = 0;
  try {
    withTx(() => {
      const studentByNo = new Map();
      for (const r of parsed.rows) {
        if (!r.admission_no) continue;
        if (!studentByNo.has(r.admission_no)) {
          let s = get("SELECT * FROM students WHERE admission_no=?", [r.admission_no]);
          if (!s) {
            const plan = report.students_to_create.find((p) => p.admission_no === r.admission_no);
            const [first, ...rest] = String(r.student_name).split(/\s+/);
            let guardianId = null;
            if (plan?.phone) {
              const g = get("SELECT * FROM guardians WHERE phone=?", [plan.phone]);
              guardianId = g?.id || run("INSERT INTO guardians (full_name, relation, phone) VALUES (?,?,?)", [`${first}'s Guardian`, "Guardian", plan.phone]).lastInsertRowid;
            }
            const sid = run(`INSERT INTO students (admission_no, first_name, last_name, grade_id, section_id, admission_date, status, student_type, guardian_id)
              VALUES (?,?,?,?,?,?, 'Active', 'EXISTING', ?)`,
              [r.admission_no, first, rest.join(" "), plan.grade_id, plan.section_id, goLive, guardianId]).lastInsertRowid;
            s = get("SELECT * FROM students WHERE id=?", [sid]);
            createdStudents++;
          }
          studentByNo.set(r.admission_no, s);
        }
      }
      for (const r of parsed.rows) {
        if (!r.admission_no) continue;
        const head = get("SELECT * FROM fee_heads WHERE code=? AND active=1", [String(r.fee_head_code).toUpperCase()]);
        if (!head) continue;
        const s = studentByNo.get(r.admission_no);
        const due = r.due_date && /^\d{4}-\d{2}-\d{2}$/.test(r.due_date) ? r.due_date : goLive;
        const dup = get(`SELECT 1 FROM bnr_fee_assignments WHERE holder_type='student' AND holder_id=? AND fee_head_id=? AND source='OPENING'`,
          [s.id, head.id]);
        if (dup) { skippedAssignments++; continue; }
        createAssignment("student", s.id, head.id, Number(r.amount), due, "OPENING", `Go-live import — opening dues (G01, imported ${todayLocal()})`, req.user);
        createdAssignments++;
      }
    });
  } catch (e) { return res.status(500).json(fail(`Import rolled back: ${e.message}`, 500)); }
  audit(req.user, "GO_LIVE_IMPORT", "bnr_migration", 0, { createdStudents, createdAssignments, skippedAssignments, total: report.grand_total, go_live_date: goLive });
  res.json(ok({
    created_students: createdStudents, created_assignments: createdAssignments, skipped_assignments: skippedAssignments,
    by_head: report.by_head, grand_total: report.grand_total, go_live_date: goLive,
    note: skippedAssignments ? "Re-imported rows with an existing OPENING assignment were skipped (idempotent)." : null,
  }));
});


/* ============================ M9 · communication templates (seeded once, existing engine) ============================ */
try {
  const BNR_TEMPLATES = [
    ["bnr_receipt", "Fee Receipt (with PDF link)", "Finance", "Parent", "Fee receipt {{receipt_no}} — {{school}}",
      "Dear {{parent_name}}, we received ₹{{amount}} ({{mode}}) for {{student_name}} against {{heads}} on {{date}}. Receipt {{receipt_no}} · balance ₹{{balance_after}}. PDF: {{pdf_link}}", "WhatsApp,Email,SMS", "receipt_no,amount,mode,heads,date,balance_after,pdf_link"],
    ["bnr_fee_reminder", "Fee Reminder", "Finance", "Parent", "Fee due reminder — {{student_name}}",
      "Dear {{parent_name}}, ₹{{outstanding}} is pending for {{student_name}} ({{class}}) against {{heads}}. Due date: {{due_date}}. Pay at the school desk or via {{payment_link}}.", "WhatsApp,SMS,Email", "outstanding,heads,due_date,payment_link"],
    ["bnr_application_fee_link", "Application Fee Payment Link", "Admissions", "Parent", "Application fee for {{application_no}} — {{school}}",
      "Dear {{parent_name}}, please complete the ₹{{amount}} application fee for {{student_name}} (application {{application_no}}) here: {{payment_link}}. The application moves forward once the fee is received.", "WhatsApp,Email,SMS", "application_no,amount,payment_link"],
    ["bnr_day_sheet", "Day Sheet Summary", "Finance", "Principal", "Day Sheet {{date}} — {{school}}",
      "Day Sheet {{date}}: collection ₹{{total_collection}}, expenses ₹{{total_expenses}}, closing cash ₹{{closing_cash}}, closing bank ₹{{closing_bank}}. Full PDF: {{pdf_link}}", "Email,WhatsApp", "total_collection,total_expenses,closing_cash,closing_bank,pdf_link"],
    ["bnr_certificate_ready", "Certificate Ready", "Academics", "Parent", "Certificate {{serial_no}} ready for {{student_name}}",
      "Dear {{parent_name}}, the {{certificate_type}} for {{student_name}} ({{serial_no}}) is ready for collection at the school office.", "WhatsApp,SMS", "certificate_type,serial_no"],
  ];
  for (const [code, name, category, audience, subject, body, channels, tokens] of BNR_TEMPLATES) {
    if (!get("SELECT 1 FROM comm_templates WHERE code=?", [code])) {
      run(`INSERT INTO comm_templates (name, code, category, audience, language, subject, body, channels, tokens, status, requires_approval)
        VALUES (?,?,?,?, 'English', ?,?,?,?, 'Active', 0)`, [name, code, category, audience, subject, body, channels, tokens]);
    }
  }
} catch (e) { console.warn("[bnr-fin] comms seed:", e.message); }

/* ============================ R3 · AI assistants — ADVISORY ONLY ============================
   Ask-the-Ledger maps a question to one ALLOWLISTED report call (no free-form SQL),
   the Day-Sheet Narrative summarises only Day Sheet API numbers, and the Anomaly
   Watch ranks patterns for human review. AI never posts, edits, cancels, approves,
   discounts, sends or deletes. Every call is audit-logged. */
function periodFromQuestion(q) {
  const s = q.toLowerCase();
  const today = todayLocal();
  const iso = (d) => new Date(d).toISOString().slice(0, 10);
  if (/yesterday/.test(s)) { const d = new Date(Date.now() - 86400000); return { from: iso(d), to: iso(d), label: "yesterday" }; }
  if (/last week/.test(s)) { const end = new Date(Date.now() - 86400000); const start = new Date(end.getTime() - 6 * 86400000); return { from: iso(start), to: iso(end), label: "last week" }; }
  if (/this week/.test(s)) { const now = new Date(); const start = new Date(now.getTime() - ((now.getDay() + 6) % 7) * 86400000); return { from: iso(start), to: today, label: "this week" }; }
  if (/last month/.test(s)) { const d = new Date(); const start = new Date(d.getFullYear(), d.getMonth() - 1, 1); const end = new Date(d.getFullYear(), d.getMonth(), 0); return { from: iso(start), to: iso(end), label: "last month" }; }
  if (/this month|monthly/.test(s)) return { from: today.slice(0, 8) + "01", to: today, label: "this month" };
  if (/today/.test(s)) return { from: today, to: today, label: "today" };
  const m = s.match(/(\d{4}-\d{2}-\d{2})/g);
  if (m && m.length >= 2) return { from: m[0], to: m[1], label: `${m[0]} to ${m[1]}` };
  return { from: today.slice(0, 8) + "01", to: today, label: "this month" };
}
const inr = (n) => `₹${r2(n).toLocaleString("en-IN")}`;
r.post("/api/bnr/ai/ask", requireAuth(), (req, res) => {
  const q = clean(req.body?.question).slice(0, 300);
  if (q.length < 5) return res.status(400).json(fail("Ask a question about fees, expenses, dues, the day sheet or user collections"));
  const s = q.toLowerCase();
  const p = periodFromQuestion(s);
  let answer = null, sources = [];
  const modeTotals = (from, to) => {
    const rows = all(`SELECT rp.mode, SUM(rp.amount) amt, COUNT(DISTINCT rc.id) n FROM bnr_receipt_payments rp
      JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rp.revision=rc.revision
      WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled' GROUP BY rp.mode`, [from, to]);
    const by = {}; let total = 0, n = 0;
    for (const r of rows) { by[r.mode] = r2(r.amt); total += r.amt; n += r.n; }
    return { by, total: r2(total), receipts: n };
  };
  if (/(collect|collection|received|fee|upi|cash|cheque|online|receipt)/.test(s) && !/expense|due|outstanding|balance|day sheet/.test(s)) {
    const m = modeTotals(p.from, p.to);
    const byClass = /by class|class-wise|per class/.test(s)
      ? all(`SELECT g.name grade, SUM(l.amount) amt FROM bnr_receipt_lines l
          JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision
          JOIN students st ON st.id=rc.holder_id AND rc.holder_type='student'
          JOIN grades g ON g.id=st.grade_id
          WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled' GROUP BY g.name ORDER BY amt DESC LIMIT 6`, [p.from, p.to])
          .map((x) => `${x.grade}: ${inr(x.amt)}`).join(" · ")
      : null;
    answer = `${inr(m.total)} collected ${p.label} (${p.from} to ${p.to}) across ${m.receipts} receipts — Cash ${inr(m.by.Cash || 0)}, UPI ${inr(m.by.UPI || 0)}, Cheque ${inr(m.by.Cheque || 0)}, Online ${inr(m.by["Online Transfer"] || 0)}.`
      + (byClass ? ` Class-wise: ${byClass}.` : "");
    sources = ["Fee Collection — BNR receipts (9 breakdowns)"];
  } else if (/expense|spent|paid to|vendor|payment/.test(s)) {
    const rows = all(`SELECT e.mode, SUM(e.amount) amt FROM bnr_expenses e
      WHERE e.expense_date BETWEEN ? AND ? AND e.status!='cancelled' GROUP BY e.mode`, [p.from, p.to]);
    const total = r2(rows.reduce((a, x) => a + x.amt, 0));
    const top = all(`SELECT ca.name head, SUM(e.amount) amt FROM bnr_expenses e LEFT JOIN chart_of_accounts ca ON ca.id=e.head_id
      WHERE e.expense_date BETWEEN ? AND ? AND e.status!='cancelled' GROUP BY ca.name ORDER BY amt DESC LIMIT 3`, [p.from, p.to]);
    answer = `${inr(total)} spent ${p.label} — top heads: ${top.map((x) => `${x.head || "—"} ${inr(x.amt)}`).join(", ")}.`;
    sources = ["Expense Report — BNR vouchers (cash vs bank)"];
  } else if (/outstanding|due|balance|defaulter/.test(s)) {
    const t = feeBalanceRows().totals;
    answer = `Outstanding fees as of today: ${inr(t.outstanding)} across ${t.students} students (assigned ${inr(t.assigned)}, discount ${inr(t.discount)}, collected ${inr(t.collected)}).`;
    sources = ["Fee Balance (student-wise, head-wise)"];
  } else if (/day sheet|closing cash|today.s cash/.test(s)) {
    const d = daySheetData(p.from);
    answer = `Day Sheet ${p.from}: collection ${inr(d.overall.total_collection)}, expenses ${inr(d.overall.total_expenses)}, closing cash ${inr(d.cash.closing)}, closing bank ${inr(r2(d.banks.reduce((a, x) => a + x.closing, 0)))}.`;
    sources = ["Day Sheet (cash · bank · overall)"];
  } else if (/who collected|user collection|by user|cashier/.test(s)) {
    const rows = userCollectionRows(p.from, p.to);
    answer = rows.length
      ? `Collections ${p.label} by user: ${rows.slice(0, 6).map((x) => `${x.user} ${inr(x.total)} (${x.receipts} receipts)`).join(" · ")}.`
      : `No collections recorded ${p.label}.`;
    sources = ["User Collection (per user/login)"];
  }
  if (!answer) {
    answer = "I can only answer from the finance reports — try asking about collections by mode, expenses, outstanding dues, the Day Sheet or user collections, e.g. \"How much UPI did we collect last week?\".";
    sources = ["Fee Collection", "Expense", "Day Sheet", "User Collection", "Fee Balance"];
  }
  audit(req.user, "AI_ASK_LEDGER", "bnr_ai", 0, { question: q, period: p.label });
  res.json(ok({ question: q, answer, period: p, sources, advisory: "Numbers come only from the report APIs with your permissions — advisory, never a write." }));
});
r.get("/api/bnr/ai/day-sheet-narrative", requireAuth(FIN), (req, res) => {
  const date = clean(req.query.date) || todayLocal();
  const d = daySheetData(date);
  const days30 = [];
  for (let i = 1; i <= 30 && days30.length < 30; i++) days30.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  const hist = days30.map((x) => daySheetData(x).overall.total_collection);
  const avg30 = hist.length ? r2(hist.reduce((a, x) => a + x, 0) / hist.length) : 0;
  const todayColl = d.overall.total_collection;
  const modeMix = (d.overall.collection_by_mode || []).slice(0, 3).map((m) => `${m.mode} ${inr(m.amt)}`).join(", ");
  const bigExp = (d.transactions || []).filter((t) => t.kind === "Payment" && t.out > 20000).slice(0, 2)
    .map((t) => `${t.voucher_no} ${inr(t.out)} — ${String(t.narration || "").slice(0, 40)}`);
  const bullets = [
    `Collections ${inr(todayColl)} on ${date}${avg30 ? `, ${todayColl >= avg30 ? "above" : "below"} the 30-day average of ${inr(avg30)}` : ""}.`,
    modeMix ? `Mode mix: ${modeMix}.` : "No collections recorded today.",
    `Expenses ${inr(d.overall.total_expenses)}; closing cash ${inr(d.cash.closing)}, closing bank ${inr(r2(d.banks.reduce((a, x) => a + x.closing, 0)))}.`,
  ];
  if (bigExp.length) bullets.push(`Large expenses to review: ${bigExp.join("; ")}.`);
  const dayClose = get("SELECT * FROM bnr_day_closes WHERE close_date=?", [date]);
  if (dayClose && Math.abs(dayClose.variance || 0) > 0.01) bullets.push(`Cash variance ${inr(dayClose.variance)} recorded with reason: ${dayClose.variance_reason || "—"}.`);
  const editsToday = get("SELECT COUNT(*) c FROM bnr_receipts WHERE receipt_date=? AND revision>1", [date]).c;
  if (editsToday) bullets.push(`${editsToday} receipt(s) revised today — see the Receipts register for the diff timeline.`);
  audit(req.user, "AI_DAY_SHEET", "bnr_ai", 0, { date });
  res.json(ok({ date, bullets, basis: "Every number comes from the Day Sheet API response (R3 guardrail).", advisory: true }));
});
r.get("/api/bnr/ai/anomalies", requireAuth(FIN), (req, res) => {
  const out = [];
  // edits after printing (W6)
  const editedAfterPrint = all(`SELECT receipt_no, revision, printed_count, collected_by_name FROM bnr_receipts
    WHERE revision>1 AND printed_count>0 AND status!='cancelled' ORDER BY id DESC LIMIT 10`);
  for (const x of editedAfterPrint) out.push({ severity: "high", kind: "Receipt edited after printing", detail: `${x.receipt_no} is at R${x.revision} after ${x.printed_count} print(s) — verify the diff timeline.`, link: "Finance › Fee Management › Receipts" });
  // cancellations / edits outside working hours
  const afterHours = all(`SELECT actor_name, action, entity_id, detail, created_at FROM audit_log
    WHERE action IN ('CANCEL_RECEIPT','REVISE_RECEIPT','CANCEL_EXPENSE') AND (CAST(strftime('%H', created_at) AS INTEGER)<8 OR CAST(strftime('%H', created_at) AS INTEGER)>19)
    ORDER BY id DESC LIMIT 10`);
  for (const x of afterHours) out.push({ severity: "high", kind: "After-hours write", detail: `${x.actor_name} — ${x.action} on ${x.entity} #${x.entity_id} at ${String(x.created_at || "").slice(11, 16)}.`, link: "Administration › Audit Log" });
  // discounts near the role limit
  const nearLimit = all(`SELECT g.amount, g.remarks, g.granted_by, d.max_without_approval, d.name FROM bnr_discount_grants g
    LEFT JOIN bnr_discounts d ON d.id=g.discount_id
    WHERE d.max_without_approval IS NOT NULL AND g.amount >= 0.9*d.max_without_approval AND g.receipt_id IS NULL ORDER BY g.id DESC LIMIT 10`);
  for (const x of nearLimit) out.push({ severity: "medium", kind: "Discount near the approval limit", detail: `${inr(x.amount)} by ${x.granted_by} — within 10% of the ${inr(x.max_without_approval)} limit ("${x.name}"). ${x.remarks || ""}`, link: "Finance › Fee Management › Receipts" });
  // cash variance streak
  const variances = all(`SELECT close_date, variance FROM bnr_day_closes ORDER BY close_date DESC LIMIT 5`);
  const streak = [];
  for (const v of variances) { if (Math.abs(v.variance || 0) > 0.01) streak.push(v); else break; }
  if (streak.length >= 2) out.push({ severity: "medium", kind: "Cash variance streak", detail: `${streak.length} consecutive day-closes with a non-zero variance (latest ${streak[0].close_date}: ${inr(streak[0].variance)}).`, link: "Finance › Accounting › Day Close" });
  // expenses just under the approval line
  const underLine = all(`SELECT voucher_no, party_name, amount FROM bnr_expenses
    WHERE status!='cancelled' AND amount>=9000 AND amount<10000 ORDER BY id DESC LIMIT 10`);
  for (const x of underLine) out.push({ severity: "low", kind: "Expense just under the approval line", detail: `${x.voucher_no} — ${inr(x.amount)} to ${x.party_name} sits just under the ₹10,000 approval line.`, link: "Finance › Accounting › Expenses" });
  // collections outside working hours
  const oddHours = all(`SELECT receipt_no, collected_by_name, created_at FROM bnr_receipts
    WHERE status!='cancelled' AND (CAST(strftime('%H', created_at) AS INTEGER)<7 OR CAST(strftime('%H', created_at) AS INTEGER)>21) ORDER BY id DESC LIMIT 10`);
  for (const x of oddHours) out.push({ severity: "low", kind: "Collection outside working hours", detail: `${x.receipt_no} by ${x.collected_by_name} at ${String(x.created_at || "").slice(11, 16)}.`, link: "Finance › Fee Management › Receipts" });
  const rank = { high: 0, medium: 1, low: 2 };
  out.sort((a, b) => rank[a.severity] - rank[b.severity]);
  audit(req.user, "AI_ANOMALY_WATCH", "bnr_ai", 0, { flagged: out.length });
  res.json(ok({ anomalies: out, note: "Ranked for human review — the AI never acts on these (R3 guardrail)." }));
});

export default r;
