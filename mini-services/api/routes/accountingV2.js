// Accounting Management v2 — per LearnX_Accounting_Management_Handoff.pdf (Edition 1.0).
// Additive rebuild of Finance > Accounting Management behind /api/accounting/v2/*:
//   • Preview + Print/PDF/Share on every row of every tab (server-rendered branded docs)
//   • Vouchers for ANY party (parent, student, teacher, staff, driver, vendor, walk-in)
//   • One connected ledger: posting engine consumes events from Fee / Payout / Scholarship
//     / Vendor modules; idempotent; failures land in Posting Exceptions (never lost)
//   • Trial Balance (as-of, drill-down, balance badge), Chart of Accounts + Account page,
//     Bank Reconciliation (import, auto-match with confidence, BRS), Scholarships (awards,
//     budget vs disbursed), Party 360, Day Book/Ledgers, Period lock, Series settings
//   • Smart payee identification for the Payout Desk (unified search + context API)
// Design rules from the PDF: posted vouchers are immutable (fix by reversal); every
// voucher carries provenance (source module + link or Manual/Legacy); Dr=Cr enforced;
// sub-ledger reconciliation; money displayed in Indian format with amount in words.
import { Router } from "express";
import { createHash } from "crypto";
import { all, get, run, ok, fail, requireAuth, getSetting } from "../lib/db.js"; // Q()/Q1() take param ARRAYS
import { periodRange } from "./financeReports.js";
import { assertPostingOpen } from "./financeHealth.js"; // B25: blocks posting only on critical setup failures

const r = Router();
const ACC = ["School Admin", "Principal", "Accounts", "Registrar"];
const ACC_WRITE = ["School Admin", "Principal", "Accounts"];
const READ = ["School Admin", "Principal", "Accounts", "Registrar", "HOD", "Teacher", "Transport Manager", "HR Manager"];

/* ============================ helpers ============================ */
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
/* spread-style wrappers over lib/db's array-style Q()/Q1() */
const Q = (sql, ...params) => all(sql, params);
const Q1 = (sql, ...params) => get(sql, params);
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const pad = (n, w = 4) => String(n).padStart(w, "0");
const clean = (v) => String(v ?? "").trim();
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (n) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (iso) => { const d = String(iso || ""); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : (d || "—"); };

function schoolMeta() {
  return {
    name: getSetting("school.name") || "Silver Oak High School",
    code: getSetting("school.code") || "SOHS",
    address: getSetting("school.address") || "12 Silver Oak Avenue, Indiranagar, Bengaluru, Karnataka 560038",
    phone: getSetting("school.phone") || "+91 80 4123 5600",
    email: getSetting("school.email") || "office@silveroakhigh.edu.in",
    // Print standard (user request): board + affiliation number, like a real
    // school letterhead — never a stale hardcode.
    affiliation: `Affiliation No. ${getSetting("school.affiliation_no") || "1130457"} · ${getSetting("school.board") || "CBSE"}`,
    principal: getSetting("school.principal") || "Principal",
    session: getSetting("school.session") || "2026-27",
  };
}

/* Amount in words — Indian system (lakh, crore), per PDF money rules. */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : ""); }
function words(n) {
  if (n <= 0) return "Zero";
  const p = [];
  if (n >= 1e7) { p.push(two(Math.floor(n / 1e7)) + " Crore"); n %= 1e7; }
  if (n >= 1e5) { p.push(two(Math.floor(n / 1e5)) + " Lakh"); n %= 1e5; }
  if (n >= 1e3) { p.push(two(Math.floor(n / 1e3)) + " Thousand"); n %= 1e3; }
  if (n >= 100) { p.push(ONES[Math.floor(n / 100)] + " Hundred"); n %= 100; }
  if (n) p.push(two(n));
  return p.join(" ");
}
function amountInWords(n) {
  const v = Number(n) || 0, whole = Math.floor(v), paise = Math.round((v - whole) * 100);
  return `Rupees ${words(whole)}${paise ? ` and ${words(paise)} Paise` : ""} Only`;
}

/* Hash-chained audit — same discipline as the Finance v2 chain. */
function auditAcc(req, action, entity, entityId, detail, reason) {
  try {
    const prev = Q1("SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1")?.hash || null;
    const actor = req?.user?.name || "System";
    const detailStr = detail ? JSON.stringify(detail) : null;
    const row = [req?.user?.id ?? null, actor, req?.user?.role ?? "System", action, entity, String(entityId ?? ""), detailStr, reason || null, null, prev];
    const id = run(`INSERT INTO audit_events (actor_id, actor, role, action, entity, entity_id, detail, reason, ip, prev_hash, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))`, row).lastInsertRowid;
    const canonical = `${prev}|${actor}|${action}|${entity}|${entityId}|${detailStr || ""}`;
    run("UPDATE audit_events SET hash=? WHERE id=?", [sha256(canonical), id]);
  } catch (e) { console.warn("[accv2] audit:", e.message); }
}

const ACC_ID = (codeOrName) => Q1("SELECT id FROM chart_of_accounts WHERE code=? OR name=? LIMIT 1", [codeOrName, codeOrName])?.id;
const accRow = (id) => Q1("SELECT * FROM chart_of_accounts WHERE id=?", [id]);

/* ============================ schema (idempotent, additive) ============================ */
function ensureTable(name, ddl) { run(`CREATE TABLE IF NOT EXISTS ${name} (${ddl})`); }
function ensureColumn(table, col, def) {
  const has = Q(`PRAGMA table_info(${table})`).some((c) => c.name === col);
  if (!has) { try { run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); } catch (e) { console.warn(`[accv2] alter ${table}.${col}:`, e.message); } }
}

export function bootAccountingV2() {
  /* ---- parties: one master for every person/entity money moves with ---- */
  ensureTable("parties", `
    id INTEGER PRIMARY KEY, party_type TEXT NOT NULL, display_name TEXT NOT NULL,
    mobile TEXT, email TEXT, photo TEXT, id_proof_ref TEXT, bank_masked TEXT,
    gstin TEXT, pan TEXT, address TEXT, status TEXT DEFAULT 'active',
    profile_json TEXT, extra_review INTEGER DEFAULT 0,
    created_by TEXT, created_at TEXT, updated_at TEXT`);
  ensureTable("party_links", `
    id INTEGER PRIMARY KEY, party_id INTEGER NOT NULL, link_type TEXT NOT NULL,
    link_id INTEGER, label TEXT, source_module TEXT, updated_at TEXT`);
  /* ---- voucher series (gapless numbering per type & FY) ---- */
  ensureTable("voucher_series", `
    id INTEGER PRIMARY KEY, code TEXT UNIQUE, voucher_type TEXT NOT NULL, prefix TEXT NOT NULL,
    fy TEXT NOT NULL, next_number INTEGER DEFAULT 1, active INTEGER DEFAULT 1`);
  /* ---- accounting periods (lock) ---- */
  ensureTable("accounting_periods", `
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
    status TEXT DEFAULT 'open', locked_by TEXT, locked_at TEXT, reopen_note TEXT`);
  /* ---- posting engine ---- */
  ensureTable("posting_rules", `
    id INTEGER PRIMARY KEY, event_type TEXT NOT NULL, priority INTEGER DEFAULT 0,
    conditions_json TEXT, lines_json TEXT NOT NULL, version INTEGER DEFAULT 1,
    effective_from TEXT, active INTEGER DEFAULT 1, description TEXT`);
  ensureTable("posting_events", `
    id INTEGER PRIMARY KEY, source_module TEXT NOT NULL, source_id TEXT NOT NULL, event_type TEXT NOT NULL,
    payload_json TEXT, status TEXT DEFAULT 'pending', voucher_id INTEGER, attempts INTEGER DEFAULT 0,
    last_error TEXT, created_at TEXT, processed_at TEXT, idem_key TEXT UNIQUE`);
  ensureTable("posting_exceptions", `
    id INTEGER PRIMARY KEY, event_id INTEGER, source_module TEXT, source_ref TEXT,
    reason TEXT, detail_json TEXT, status TEXT DEFAULT 'open', attempts INTEGER DEFAULT 0,
    assigned_to TEXT, resolved_note TEXT, created_at TEXT, resolved_at TEXT`);
  /* ---- bank reconciliation ---- */
  ensureTable("bank_accounts", `
    id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, bank_name TEXT, account_no_masked TEXT,
    ifsc TEXT, branch TEXT, active INTEGER DEFAULT 1`);
  ensureTable("bank_statement_lines", `
    id INTEGER PRIMARY KEY, bank_account_id INTEGER NOT NULL, line_date TEXT NOT NULL,
    narration TEXT, reference TEXT, amount REAL NOT NULL, direction TEXT NOT NULL,
    balance_after REAL, imported_at TEXT, imported_by TEXT, file_hash TEXT, status TEXT DEFAULT 'unmatched'`);
  ensureTable("recon_matches", `
    id INTEGER PRIMARY KEY, bank_line_id INTEGER NOT NULL, voucher_id INTEGER,
    confidence REAL, method TEXT, matched_by TEXT, matched_at TEXT, unmatched_by TEXT, unmatched_at TEXT`);
  /* ---- scholarships (awards + derived disbursal) ---- */
  ensureTable("scholarship_awards", `
    id INTEGER PRIMARY KEY, award_no TEXT UNIQUE, programme_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
    value REAL NOT NULL, kind TEXT, evidence TEXT, approver TEXT, effective_period TEXT,
    status TEXT DEFAULT 'approved', voucher_id INTEGER, created_by TEXT, created_at TEXT,
    reason TEXT`);
  /* ---- voucher attachments (meta only; files live in private storage) ---- */
  ensureTable("voucher_attachments", `
    id INTEGER PRIMARY KEY, voucher_id INTEGER NOT NULL, filename TEXT, sha256 TEXT,
    kind TEXT, uploaded_by TEXT, uploaded_at TEXT`);
  /* ---- §9: recurring vouchers (rent, electricity, subscriptions — schedule, auto-draft
     for approval above the policy band, run posts through the same engine) ---- */
  ensureTable("voucher_recurring", `
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT DEFAULT 'Payment', party_id INTEGER,
    debit_account_id INTEGER NOT NULL, credit_account_id INTEGER NOT NULL, amount REAL NOT NULL,
    narration TEXT, schedule TEXT DEFAULT 'monthly', next_due TEXT, last_run TEXT,
    last_voucher_no TEXT, last_approval_id INTEGER, status TEXT DEFAULT 'active',
    created_by TEXT, created_at TEXT`);
  if (Q1("SELECT COUNT(*) c FROM voucher_recurring").c === 0) {
    const acc = (code) => Q1("SELECT id FROM chart_of_accounts WHERE code=?", [code])?.id;
    const landlord = Q1("SELECT id FROM parties WHERE party_type='vendor' ORDER BY id LIMIT 1");
    const rows = [
      ["Electricity — BESCOM monthly", acc("5200"), acc("1100"), 68000, "Monthly electricity bill (auto-drafted from the recurring schedule)"],
      ["Internet lease line — Airtel", acc("5500"), acc("1100"), 8999, "Internet lease line rental (auto-drafted from the recurring schedule)"],
    ];
    for (const [name, dr, cr, amt, narr] of rows) {
      if (dr && cr) run(`INSERT INTO voucher_recurring (name, kind, party_id, debit_account_id, credit_account_id, amount, narration, schedule, next_due, status, created_by, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [name, "Payment", landlord?.id || null, dr, cr, amt, narr, "monthly", `${new Date().toISOString().slice(0, 8)}05`, "active", "Accounts", nowLocal()]);
    }
  }

  /* ---- columns on existing tables ---- */
  for (const [col, def] of Object.entries({
    party_id: "INTEGER", mode: "TEXT", bank_ref: "TEXT", source_module: "TEXT DEFAULT 'manual'",
    source_id: "TEXT", source_url: "TEXT", prepared_by: "TEXT", prepared_at: "TEXT",
    approved_by: "TEXT", approved_at: "TEXT", posted_by: "TEXT", posted_at: "TEXT", reversal_of: "INTEGER",
    series_code: "TEXT", campus: "TEXT DEFAULT 'HQ'", verify_token: "TEXT", print_count: "INTEGER DEFAULT 0",
  })) ensureColumn("vouchers", col, def);
  for (const [col, def] of Object.entries({
    memo: "TEXT", party_id: "INTEGER", department: "TEXT", vehicle: "TEXT", student_id: "INTEGER",
  })) ensureColumn("voucher_lines", col, def);
  for (const [col, def] of Object.entries({
    is_control: "INTEGER DEFAULT 0", is_bank: "INTEGER DEFAULT 0", is_cash: "INTEGER DEFAULT 0",
    party_required: "INTEGER DEFAULT 0", budget_category: "TEXT", locked: "INTEGER DEFAULT 0",
    description: "TEXT",
  })) ensureColumn("chart_of_accounts", col, def);

  /* new accounts the PDF requires (additive; existing codes untouched) */
  const NEW_ACCOUNTS = [
    ["5800", "Scholarships & Concessions", "Expense"],
    ["1400", "Staff & Driver Advances", "Asset"],
    ["2400", "Student Deposits & Wallet", "Liability"],
  ];
  for (const [code, name, type] of NEW_ACCOUNTS) {
    if (!Q1("SELECT id FROM chart_of_accounts WHERE code=?", [code])) {
      run("INSERT INTO chart_of_accounts (code, name, type, balance) VALUES (?,?,?,0)", [code, name, type]);
    }
  }
  /* unique verify tokens (index instead of column constraint — ALTER-safe) */
  try { run("CREATE UNIQUE INDEX IF NOT EXISTS ux_vouchers_verify_token ON vouchers(verify_token)"); } catch (e) { console.warn("[accv2] verify index:", e.message); }
  /* normalise legacy status casing so ledger filters see one vocabulary */
  run("UPDATE vouchers SET status=LOWER(status) WHERE status IN ('Posted','Draft','Pending Approval','pending_approval')");
  /* flag control/bank/cash accounts */
  run("UPDATE chart_of_accounts SET is_bank=1 WHERE code IN ('1100')");
  run("UPDATE chart_of_accounts SET is_cash=1 WHERE code IN ('1200')");
  run("UPDATE chart_of_accounts SET is_control=1 WHERE code IN ('1300','2200','1400','2400')");
  run("UPDATE chart_of_accounts SET party_required=1 WHERE code IN ('1300','2200','1400','2400')");
}

/* ============================ seed (idempotent) ============================ */
function seedDrivers() {
  if (Q1("SELECT COUNT(*) c FROM parties WHERE party_type='driver'").c > 0) return;
  const routes = all("SELECT * FROM bus_routes ORDER BY id");
  const DRIVERS = [
    ["Ramesh K.", "EMP-0112", "KA-01-AB-1234", "Diesel", 120, 84210, "2028-02-28"],
    ["Suresh Babu", "EMP-0113", "KA-01-AB-1235", "Diesel", 120, 76340, "2027-11-30"],
    ["Manjunath S.", "EMP-0114", "KA-01-AB-1236", "Petrol", 80, 51220, "2027-06-15"],
    ["Lakshmi Devi", "EMP-0115", "KA-01-AB-1237", "Diesel", 120, 91005, "2029-01-12"],
  ];
  for (let i = 0; i < DRIVERS.length; i++) {
    const [name, emp, reg, fuel, tank, odo, licence] = DRIVERS[i];
    const route = routes[i % Math.max(routes.length, 1)];
    const pid = run(`INSERT INTO parties (party_type, display_name, mobile, profile_json, created_by, created_at)
      VALUES ('driver', ?, ?, ?, 'System', ?)`,
      [name, `+91 98${pad(4500000 + i * 1111, 7)}`,
        JSON.stringify({
          employee_no: emp, department: "Transport", designation: "Driver",
          vehicle: { reg_no: reg, type: "Bus 42 seater", fuel, tank_l: tank, odometer: odo, status: "active" },
          route: route ? { id: route.id, name: route.name, code: route.code, shift: i % 2 ? "Afternoon" : "Morning", stops: Math.min(route.stops_count, 6) } : null,
          last_fill: { date: "2026-10-24", litres: 38 + i * 2, amount: 3800 + i * 200 },
          licence_valid_till: licence,
        }), nowLocal()]).lastInsertRowid;
    run("INSERT INTO party_links (party_id, link_type, link_id, label, source_module, updated_at) VALUES (?,?,?,?,?,?)",
      [pid, "driver", i + 1, `${emp} · ${route ? route.name : "unassigned"}`, "Staff & Transport", nowLocal()]);
  }
}

function seedParties() {
  seedDrivers();
  if (Q1("SELECT COUNT(*) c FROM parties WHERE party_type != 'driver'").c > 20) return; // base already seeded
  const ins = (type, name, mobile, email, extra = {}) =>
    run(`INSERT INTO parties (party_type, display_name, mobile, email, gstin, pan, address, profile_json, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [type, name, mobile || null, email || null, extra.gstin || null, extra.pan || null,
      extra.address || null, extra.profile ? JSON.stringify(extra.profile) : null, "System", nowLocal()]).lastInsertRowid;
  const link = (pid, type, id, label, module) =>
    run("INSERT INTO party_links (party_id, link_type, link_id, label, source_module, updated_at) VALUES (?,?,?,?,?,?)",
      [pid, type, id, label, module, nowLocal()]);

  /* guardians (parents) — from the real SIS guardians table */
  for (const g of Q("SELECT * FROM guardians ORDER BY id LIMIT 60")) {
    const pid = ins("guardian", g.full_name, g.phone, g.email, { relation: g.relation, occupation: g.occupation });
    link(pid, "guardian", g.id, `Guardian #${g.id}`, "SIS");
    const child = Q1(`SELECT s.id, s.first_name || ' ' || s.last_name name, s.admission_no, gr.name grade FROM students s
      LEFT JOIN grades gr ON gr.id=s.grade_id WHERE s.guardian_id=? LIMIT 3`, [g.id]);
    if (child) link(pid, "student", child.id, `${child.name} (${child.admission_no})`, "SIS");
  }
  /* students (a subset as direct parties — fee account holders) */
  for (const s of Q(`SELECT s.id, s.first_name || ' ' || s.last_name name, s.admission_no, g.name grade
      FROM students s LEFT JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' ORDER BY s.id LIMIT 40`)) {
    const pid = ins("student", s.name, null, null, { admission_no: s.admission_no, grade: s.grade });
    link(pid, "student", s.id, `${s.admission_no} · ${s.grade || ""}`, "SIS");
  }
  /* teachers / staff */
  for (const t of Q(`SELECT t.id, t.full_name, t.phone, t.email, t.employee_no, d.name dept, dg.name desig
      FROM teachers t LEFT JOIN departments d ON d.id=t.department_id LEFT JOIN designations dg ON dg.id=t.designation_id
      WHERE t.status='Active' ORDER BY t.id LIMIT 45`)) {
    const pid = ins("staff", t.full_name, t.phone, t.email, { employee_no: t.employee_no, department: t.dept, designation: t.desig });
    link(pid, "staff", t.id, `${t.employee_no || "EMP"} · ${t.desig || ""} (${t.dept || ""})`, "Staff & HR");
  }
  /* vendors */
  for (const v of Q("SELECT * FROM vendors ORDER BY id")) {
    const pid = ins("vendor", v.legal_name || v.name, v.phone, v.email, { gstin: v.gstin, pan: v.pan, category: v.category, code: v.code, bank_masked: v.bank_account });
    link(pid, "vendor", v.id, `${v.code} · ${v.category || ""}`, "Purchase");
  }
  /* one walk-in example (created at voucher time in real use) */
  const wp = ins("other", "Karnataka Stationery Mart (walk-in)", "+91 98111 22334", null, { address: "City Market, Bengaluru", id_proof: "on file", extra_review: 1 });
  link(wp, "other", null, "Walk-in counter sale", "Accounting");
}

function seedSeriesPeriodsRules() {
  const FY = "2026-27";
  for (const [code, type, prefix] of [["RCV-27", "Receipt", "VCH-2026-RCV"], ["PMT-27", "Payment", "VCH-2026-PMT"], ["JNL-27", "Journal", "VCH-2026-JNL"], ["CTR-27", "Contra", "VCH-2026-CTR"]]) {
    if (!Q1("SELECT id FROM voucher_series WHERE code=?", [code])) {
      run("INSERT INTO voucher_series (code, voucher_type, prefix, fy, next_number) VALUES (?,?,?,?,1)", [code, type, prefix, FY]);
    }
  }
  /* monthly periods Apr 2026 → Mar 2027 (current month open, earlier open until closed) */
  if (!Q1("SELECT id FROM accounting_periods LIMIT 1")) {
    for (let m = 0; m < 12; m++) {
      const start = new Date(Date.UTC(2026, 3 + m, 1)), end = new Date(Date.UTC(2026, 4 + m, 0));
      const iso = (d) => d.toISOString().slice(0, 10);
      run("INSERT INTO accounting_periods (name, start_date, end_date, status) VALUES (?,?,?,?)",
        [start.toLocaleString("en", { month: "long", timeZone: "UTC" }) + " 2026-27", iso(start), iso(end), "open"]);
    }
  }
  /* posting rules — versioned data, not code (PDF section 13 map) */
  const RULES = [
    ["fee.payment_received", "Fee collection sweep: Dr Cash/Bank, Cr Fee Receivable", [
      { account: "mode_account", side: "debit", expr: "amount" },
      { account: "1300", side: "credit", expr: "amount", party: "student" }]],
    ["fee.addon_sold", "Add-on sale: Dr Cash/Bank, Cr Other Income (+GST Payable on tax)", [
      { account: "mode_account", side: "debit", expr: "net+tax" },
      { account: "2300", side: "credit", expr: "tax", when: "tax>0" },
      { account: "4300", side: "credit", expr: "net", fallback: "4500" }]],
    ["payout.released", "Expense payout: Dr expense head (or advance), Cr Cash/Bank", [
      { account: "expense_account", side: "debit", expr: "amount" },
      { account: "mode_account", side: "credit", expr: "amount" }]],
    ["payout.settlement_refund", "Settlement refund returned: Dr Cash/Bank, Cr Staff & Driver Advances", [
      { account: "mode_account", side: "debit", expr: "refund" },
      { account: "1400", side: "credit", expr: "refund" }]],
    ["scholarship.awarded", "Award: Dr Scholarships & Concessions, Cr Fee Receivable", [
      { account: "5800", side: "debit", expr: "value" },
      { account: "1300", side: "credit", expr: "value", party: "student" }]],
    ["vendor.bill_approved", "Vendor bill: Dr expense/asset (+GST input), Cr Vendor Payable", [
      { account: "expense_account", side: "debit", expr: "net" },
      { account: "2200", side: "credit", expr: "net+tax", party: "vendor" }]],
    ["bank.interest_credited", "Bank interest (from recon): Dr Bank, Cr Interest/Other Income", [
      { account: "1100", side: "debit", expr: "amount" },
      { account: "4300", side: "credit", expr: "amount", fallback: "4500" }]],
    ["bank.charges_debited", "Bank charges (from recon): Dr Bank Charges expense, Cr Bank", [
      { account: "5700", side: "debit", expr: "amount", fallback: "5200" },
      { account: "1100", side: "credit", expr: "amount" }]],
  ];
  for (const [evt, desc, lines] of RULES) {
    if (!Q1("SELECT id FROM posting_rules WHERE event_type=? AND version=1", [evt])) {
      run("INSERT INTO posting_rules (event_type, description, lines_json, version, effective_from, active) VALUES (?,?,?,?,?,1)",
        [evt, desc, JSON.stringify(lines), 1, "2026-04-01"]);
    }
  }
  /* bank accounts */
  if (!Q1("SELECT id FROM bank_accounts LIMIT 1")) {
    const acc = ACC_ID("1100");
    run("INSERT INTO bank_accounts (account_id, bank_name, account_no_masked, ifsc, branch) VALUES (?,?,?,?,?)",
      [acc, "HDFC Bank", "XXXXXX4210", "HDFC0001234", "Hesaraghatta Road"]);
    const cash = ACC_ID("1200");
    run("INSERT INTO bank_accounts (account_id, bank_name, account_no_masked, ifsc, branch) VALUES (?,?,?,?,?)",
      [cash, "Cash in Hand", "—", "—", "School Office"]);
  }
}

function seedBankStatement() {
  if (Q1("SELECT COUNT(*) c FROM bank_statement_lines").c > 0) return;
  const bank = Q1("SELECT * FROM bank_accounts WHERE bank_name!='Cash in Hand' LIMIT 1");
  if (!bank) return;
  /* October statement — a realistic mix that exercises auto-match at every level */
  const LINES = [
    ["2026-10-05", "UPI/NN123 settlement — fee collections", "UPI-NN123", 40000, "credit", 1584320, "unmatched"],
    ["2026-10-07", "CHQ 004512 cleared", "CHQ004512", 120000, "debit", 1464320, "unmatched"],
    ["2026-10-10", "Bank charges for the quarter", "CHG-Q3", 354, "debit", 1463966, "unmatched"],
    ["2026-10-18", "NEFT credit — Term 2 fee batch", "NEFT-8890", 240000, "credit", 1703966, "unmatched"],
    ["2026-10-22", "UPI settlement — add-on sales", "UPI-AX99", 6420, "credit", 1710386, "unmatched"],
    ["2026-10-25", "Unknown credit — no reference", "", 5000, "credit", 1715386, "unmatched"],
    ["2026-10-28", "NEFT — Nova Office Supplies", "NEFT-2211", 46300, "debit", 1669086, "unmatched"],
    ["2026-10-30", "Salary batch October", "SAL-OCT", 1890000, "debit", -220914, "unmatched"],
  ];
  for (const [d, nar, ref, amt, dir, bal, st] of LINES) {
    run(`INSERT INTO bank_statement_lines (bank_account_id, line_date, narration, reference, amount, direction, balance_after, imported_at, imported_by, status)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [bank.id, d, nar, ref, amt, dir, bal, nowLocal(), "Anita Desai (Accountant)", st]);
  }
  /* a couple of book entries that SHOULD match statement lines (October vouchers on bank) */
  const bankAcc = ACC_ID("1100");
  if (bankAcc) {
    const mk = (no, type, date, dr, cr, narration, src) => {
      const v = Q1("SELECT id FROM vouchers WHERE voucher_no=?", [no]);
      if (v) return v.id;
      const res = run(`INSERT INTO vouchers (voucher_no, kind, date, amount, status, narration, created_by, created_at, prepared_by, posted_by, posted_at, source_module, campus)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [no, type, date, dr, "posted", narration, 3, date, "Anita Desai (Accountant)", "Principal", date, src || "manual", "HQ"]);
      const vid = Number(res.lastInsertRowid);
      if (dr === 0) { // credit bank: Dr other, Cr bank
        run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit, memo) VALUES (?,?,?,?,?)", [vid, ACC_ID("4100"), cr, 0, "Fee income"]);
        run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit, memo) VALUES (?,?,?,?,?)", [vid, bankAcc, 0, cr, "Bank credit"]);
      } else {
        run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit, memo) VALUES (?,?,?,?,?)", [vid, ACC_ID("5100"), dr, 0, "Expense"]);
        run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit, memo) VALUES (?,?,?,?,?)", [vid, bankAcc, 0, dr, "Bank debit"]);
      }
      return vid;
    };
    mk("VCH-2026-9001", "Receipt", "2026-10-05", 0, 40000, "Term 2 fee sweep — UPI batch NN123", "Fee Management");
    mk("VCH-2026-9002", "Payment", "2026-10-07", 120000, 0, "Cheque 004512 — Bright Futures Publishing", "manual");
    mk("VCH-2026-9003", "Receipt", "2026-10-18", 0, 240000, "NEFT Term 2 fee batch 8890", "Fee Management");
  }
}

function backfillLegacyProvenance() {
  /* PDF section 8: existing vouchers without recorded origin are 'Legacy' — never invent. */
  run(`UPDATE vouchers SET source_module='legacy' WHERE source_module IS NULL OR source_module='manual' AND voucher_no LIKE 'VCH-2026-0%'`);
  run(`UPDATE vouchers SET prepared_by = COALESCE(prepared_by, 'Accounts Officer (legacy)') WHERE source_module='legacy'`);
}

function seedDemoContent() {
  /* one demo award through the real engine happens in E2E; here ensure programmes exist */
  const progs = Q1("SELECT COUNT(*) c FROM scholarships").c;
  if (!progs) {
    for (const [name, kind, coverage, budget] of [
      ["Merit Excellence Scholarship", "Merit", 50, 1800000], ["RTE Quota Support", "Statutory", 100, 2400000],
      ["Single Parent Support", "Need-based", 30, 900000], ["Staff Ward Concession", "Policy", 40, 600000]]) {
      run("INSERT INTO scholarships (name, kind, eligibility, coverage_percent, budget, disbursed, applications, status) VALUES (?,?,?,?,?,?,?,?)",
        [name, kind, "As per programme policy", coverage, budget, 0, 0, "Active"]);
    }
  }
}

try {
  bootAccountingV2();
  seedParties();
  seedSeriesPeriodsRules();
  seedBankStatement();
  backfillLegacyProvenance();
  seedDemoContent();
} catch (e) { console.warn("[accv2] boot:", e.message); }

/* ============================ voucher core ============================ */
function nextVoucherNo(kind) {
  const map = { Receipt: "RCV-27", Payment: "PMT-27", Journal: "JNL-27", Contra: "CTR-27" };
  const s = Q1("SELECT * FROM voucher_series WHERE code=?", [map[kind] || "JNL-27"]);
  if (!s) return `${kind === "Receipt" ? "VCH-2026-RCV" : "VCH-2026-JNL"}-${pad(1)}`;
  const no = `${s.prefix}-${pad(s.next_number)}`;
  run("UPDATE voucher_series SET next_number=next_number+1 WHERE id=?", [s.id]);
  return no;
}
function periodStatusFor(date) {
  const p = Q1("SELECT * FROM accounting_periods WHERE ? BETWEEN start_date AND end_date", [date]);
  return p || null;
}
function verifyTokenFor(id) { return sha256(`voucher:${id}:verify`).slice(0, 24); }

/* Post a balanced voucher. Lines: [{account_id, debit, credit, memo, party_id, department, vehicle, student_id}] */
export function postVoucherTx({ kind, date, narration, lines, party_id, mode, bank_ref, source_module, source_id, source_url, prepared_by, posted_by, campus, department, reversal_of, series_code }) {
  assertPostingOpen(); // B25 (v3): posting is blocked ONLY on critical Setup Health failures (base currency missing)
  const dr = r2(lines.reduce((s, l) => s + (+l.debit || 0), 0));
  const cr = r2(lines.reduce((s, l) => s + (+l.credit || 0), 0));
  if (Math.abs(dr - cr) > 0.005) throw new Error(`Voucher is not balanced (Dr ${inr(dr)} vs Cr ${inr(cr)})`);
  if (lines.length < 2) throw new Error("A voucher needs at least two lines");
  if (dr <= 0) throw new Error("Voucher total must be greater than zero");
  for (const l of lines) {
    const a = accRow(l.account_id);
    if (!a) throw new Error(`Account #${l.account_id} does not exist`);
    if (a.locked) throw new Error(`Account ${a.code} ${a.name} is locked`);
  }
  const p = periodStatusFor(date);
  if (p && p.status === "locked") throw new Error(`Period ${p.name} is locked — back-dated posting rejected`);
  const no = nextVoucherNo(kind);
  const res = run(`INSERT INTO vouchers (voucher_no, kind, date, amount, status, narration, created_by, created_at,
      prepared_by, prepared_at, posted_by, posted_at, party_id, mode, bank_ref, source_module, source_id, source_url,
      reversal_of, series_code, campus, verify_token)
    VALUES (?,?,?,?, 'posted', ?, 3, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [no, kind, date, dr, narration, nowLocal(), prepared_by || posted_by || "System", nowLocal(), posted_by || prepared_by || "System", nowLocal(),
      party_id || null, mode || null, bank_ref || null, source_module || "manual", source_id || null, source_url || null,
      reversal_of || null, series_code || null, campus || "HQ", null]);
  const vid = Number(res.lastInsertRowid);
  for (const l of lines) {
    run(`INSERT INTO voucher_lines (voucher_id, account_id, debit, credit, memo, party_id, department, vehicle, student_id)
      VALUES (?,?,?,?,?,?,?,?,?)`, [vid, l.account_id, +l.debit || 0, +l.credit || 0, l.memo || null, l.party_id || party_id || null,
      l.department || department || null, l.vehicle || null, l.student_id || null]);
  }
  run("UPDATE vouchers SET verify_token=? WHERE id=?", [verifyTokenFor(vid), vid]);
  return { id: vid, voucher_no: no, amount: dr };
}

export function reverseVoucherTx(id, reason, actor) {
  const v = Q1("SELECT * FROM vouchers WHERE id=?", [id]);
  if (!v) throw new Error("Voucher not found");
  if (v.status !== "posted") throw new Error("Only posted vouchers can be reversed");
  const lines = Q("SELECT * FROM voucher_lines WHERE voucher_id=?", [id]);
  const rev = postVoucherTx({
    kind: v.kind === "Receipt" ? "Payment" : v.kind === "Payment" ? "Receipt" : v.kind,
    date: todayLocal(), narration: `Reversal of ${v.voucher_no} — ${reason || "correction"}`,
    lines: lines.map((l) => ({ account_id: l.account_id, debit: l.credit, credit: l.debit, memo: `Reversal of ${v.voucher_no}`, party_id: l.party_id, department: l.department, vehicle: l.vehicle, student_id: l.student_id })),
    party_id: v.party_id, mode: v.mode, bank_ref: v.bank_ref, source_module: v.source_module,
    source_id: v.source_id, source_url: v.source_url, prepared_by: actor, posted_by: actor,
    reversal_of: v.id, campus: v.campus,
  });
  run("UPDATE vouchers SET status='reversed' WHERE id=?", [id]);
  return rev;
}

/* ============================ posting engine ============================ */
/* Safe arithmetic on payload fields: "amount", "net+tax", "value*0.5", numbers. */
function evalExpr(expr, payload) {
  if (typeof expr === "number") return expr;
  const e = String(expr).trim();
  if (/^-?\d+(\.\d+)?$/.test(e)) return Number(e);
  if (!/^[\w.+\-*/() ]+$/.test(e)) throw new Error(`Unsafe expression "${e}"`);
  const val = e.replace(/[a-z_]+/gi, (m) => {
    if (m in payload) return String(Number(payload[m]) || 0);
    throw new Error(`Unknown field "${m}" in expression "${e}"`);
  });
  const out = Function(`"use strict"; return (${val});`)();
  if (!Number.isFinite(out)) throw new Error(`Expression "${e}" did not produce a number`);
  return r2(out);
}
function resolveRuleAccount(tok, payload) {
  if (!tok) throw new Error("Rule line has no account");
  // payload.<field> — BNR rules pass the exact CoA account id in the payload
  // (chosen bank account, expense head), resolved server-side, never client-supplied.
  if (tok.startsWith("payload.")) {
    const v = payload[tok.slice(8)];
    if (v) return Number(v);
    throw new Error(`Rule account "${tok}" missing in payload`);
  }
  if (tok === "mode_account") {
    const mode = payload.mode || "Bank";
    if (/cash/i.test(mode)) return ACC_ID("1200");
    return ACC_ID("1100");
  }
  if (tok === "expense_account") {
    if (payload.account_id) return Number(payload.account_id);
    if (payload.account_code) return ACC_ID(payload.account_code);
    return ACC_ID(payload.category_account || "5700") || ACC_ID("5200");
  }
  const id = ACC_ID(tok);
  if (!id) throw new Error(`Rule account "${tok}" not found in the chart of accounts`);
  return id;
}
export function emitPostingEvent({ source_module, source_id, event_type, payload, actor }) {
  const idem = sha256(`${source_module}|${source_id}|${event_type}`);
  if (Q1("SELECT id FROM posting_events WHERE idem_key=?", [idem])) {
    return { duplicate: true, voucher: Q1("SELECT voucher_id FROM posting_events WHERE idem_key=?", [idem]) };
  }
  const ev = run(`INSERT INTO posting_events (source_module, source_id, event_type, payload_json, status, created_at, idem_key)
    VALUES (?,?,?,?, 'pending', ?, ?)`, [source_module, String(source_id), event_type, JSON.stringify(payload || {}), nowLocal(), idem]);
  const evid = Number(ev.lastInsertRowid);
  try {
    const rule = Q1("SELECT * FROM posting_rules WHERE event_type=? AND active=1 ORDER BY version DESC LIMIT 1", [event_type]);
    if (!rule) throw new Error(`No posting rule for event "${event_type}"`);
    const linesSpec = JSON.parse(rule.lines_json);
    const lines = [];
    for (const spec of linesSpec) {
      if (spec.when && !(evalExpr(spec.when, payload) > 0)) continue;
      let accountId;
      try { accountId = resolveRuleAccount(spec.account, payload); }
      catch (e) {
        if (spec.fallback) { accountId = ACC_ID(spec.fallback); if (!accountId) throw e; } else throw e;
      }
      lines.push({ account_id: accountId, debit: spec.side === "debit" ? evalExpr(spec.expr, payload) : 0, credit: spec.side === "credit" ? evalExpr(spec.expr, payload) : 0, memo: rule.description, party_id: spec.party === "student" ? payload.student_party_id : spec.party === "vendor" ? payload.vendor_party_id : null });
    }
    const v = postVoucherTx({
      kind: /received|sold|credited|awarded|collected/.test(event_type) ? "Receipt" : /payout|charges|refund|expense_paid/.test(event_type) ? "Payment" : "Journal",
      date: payload.date || todayLocal(), narration: payload.narration || rule.description,
      lines, mode: payload.mode || null, bank_ref: payload.bank_ref || null,
      source_module, source_id, source_url: payload.source_url || null,
      prepared_by: actor || "Posting engine", posted_by: actor || "Posting engine", campus: payload.campus || "HQ",
    });
    run("UPDATE posting_events SET status='posted', voucher_id=?, processed_at=?, attempts=attempts+1 WHERE id=?", [v.id, nowLocal(), evid]);
    return { voucher: v };
  } catch (e) {
    run("UPDATE posting_events SET status='failed', last_error=?, attempts=attempts+1 WHERE id=?", [e.message, evid]);
    run(`INSERT INTO posting_exceptions (event_id, source_module, source_ref, reason, created_at)
      VALUES (?,?,?,?,?)`, [evid, source_module, `${source_module}#${source_id} ${event_type}`, e.message, nowLocal()]);
    return { error: e.message };
  }
}

/* ============================ document renderer (print standard) ============================
   Server-rendered A4 documents with the school letterhead — logo + school name placed
   correctly, ruled divider, structured body, signature blocks, QR verification. The
   page CSS sets @page margin 0 so browsers never stamp their own header/footer
   ("01/11/2026, 19:33 LearnX — …, https://…") — only the document prints. */
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

export function docShell({ title, docMeta = [], bodyHtml, school, verifyUrl, verifyLabel, footerNote, landscape = false }) {
  const qr = verifyUrl ? `<img src="/api/finance/v2/qr?text=${encodeURIComponent(verifyUrl)}" width="64" height="64" alt="Verify QR" style="width:64px;height:64px" />` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} — ${esc(school.name)}</title>
<style>
  @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body { margin:0; padding:0; background:#fff; font-family: Inter, "Segoe UI", Arial, sans-serif; color:#172B55; }
  .lx-doc-page { width: 794px; max-width:100%; min-height: 1123px; background:#fff; display:flex; flex-direction:column; padding: 34px 40px 26px; }
  .lx-doc-page + .lx-doc-page { break-before: page; page-break-before: always; }
  @media screen { body { padding:24px; background:#eef1f7; } .lx-doc-page { margin:0 auto 24px; box-shadow:0 10px 30px rgba(23,43,85,.16); } }
  .lh { display:flex; align-items:center; gap:16px; padding-bottom:10px; }
  .lh img.logo { width:54px; height:54px; }
  .lh .nm { font-size:21px; font-weight:800; letter-spacing:.03em; color:#172B55; }
  .lh .af { margin-top:2px; font-size:9.5px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:#5B6B8C; }
  .lh .ct { margin-top:4px; font-size:10px; color:#5B6B8C; }
  .lh .tt { margin-left:auto; text-align:right; }
  .lh .tt .badge { display:inline-block; border:1px solid rgba(48,72,184,.25); background:#EEF2FF; color:#3048B8; padding:6px 12px; border-radius:6px; font-size:11.5px; font-weight:800; text-transform:uppercase; letter-spacing:.08em; }
  .lh .tt .meta { margin-top:4px; font-size:9.5px; color:#5B6B8C; line-height:1.5; }
  .rule2 { border-top:2px solid #172B55; } .rule1 { margin-top:1px; border-top:1px solid #B9C8EA; }
  h2.dt { margin:18px 0 2px; text-align:center; font-size:15px; letter-spacing:.18em; text-transform:uppercase; color:#172B55; }
  .dsub { text-align:center; font-size:10px; color:#5B6B8C; margin-bottom:14px; }
  table.doc { width:100%; border-collapse:collapse; font-size:11px; }
  table.doc th { background:#172B55; color:#fff; text-align:left; padding:7px 9px; font-size:10px; letter-spacing:.06em; text-transform:uppercase; }
  table.doc td { border-bottom:1px solid #DCE4F2; padding:7px 9px; vertical-align:top; }
  table.doc tr.tot td { border-top:2px solid #172B55; border-bottom:none; font-weight:800; background:#F4F7FD; }
  table.doc td.r, table.doc th.r { text-align:right; font-variant-numeric: tabular-nums; }
  .kv { width:100%; border-collapse:collapse; font-size:11px; margin:10px 0; }
  .kv td { padding:4px 6px; border-bottom:1px solid #E4EAF5; }
  .kv td.k { color:#5B6B8C; width:170px; }
  .kv td.v { font-weight:600; }
  .chips { margin:10px 0; } .chip { display:inline-block; border:1px solid #B9C8EA; border-radius:999px; padding:2px 10px; font-size:9.5px; font-weight:700; letter-spacing:.05em; color:#3048B8; background:#F4F7FD; margin-right:6px; }
  .sign { display:flex; gap:26px; margin-top:44px; }
  .sign .s { flex:1; text-align:center; font-size:10px; color:#172B55; }
  .sign .s .line { margin-top:46px; border-top:1px solid #93A3C4; padding-top:4px; font-weight:600; }
  .words { font-size:11px; margin-top:10px; padding:8px 10px; background:#F4F7FD; border-left:3px solid #3048B8; }
  .foot { margin-top:auto; padding-top:14px; }
  .foot .inner { border-top:1px solid #B9C8EA; padding-top:6px; display:flex; justify-content:space-between; align-items:flex-end; font-size:8.5px; color:#5B6B8C; }
  .foot .qr { text-align:center; font-size:8px; line-height:1.3; }
  .stamp { margin-top:12px; font-size:9.5px; color:#5B6B8C; }
  .dup { position:absolute; top:120px; right:44px; transform:rotate(-14deg); border:2px solid rgba(201,58,50,.55); color:rgba(201,58,50,.75); font-weight:800; letter-spacing:.2em; padding:3px 10px; font-size:12px; }
</style></head><body>
<div class="lx-doc-page">
  <div class="lh">
    <img class="logo" src="/learnx-x.png" alt="" />
    <div>
      <div class="nm">${esc(school.name)}</div>
      <div class="af">${esc(school.affiliation)}</div>
      <div class="ct">${esc(school.address)} &nbsp;·&nbsp; ${esc(school.phone)} &nbsp;·&nbsp; ${esc(school.email)}</div>
    </div>
    ${title ? `<div class="tt"><span class="badge">${esc(title)}</span><div class="meta">${docMeta.map(esc).join("<br/>")}</div></div>` : ""}
  </div>
  <div class="rule2"></div><div class="rule1"></div>
  ${bodyHtml}
  ${bodyHtml.includes('class="sign"') ? "" : `<div class="sign"><div class="s"><div class="line">Prepared by</div>Finance Officer</div><div class="s"><div class="line">Verified by</div>Accountant</div><div class="s"><div class="line">Approved by</div>${esc(school.principal || "Principal")}</div></div>`}
  <div class="foot"><div class="inner">
    <span>${esc(footerNote || `This is a computer-generated document of ${school.name} and does not require a physical signature or seal to be valid.`)}</span>
    ${qr ? `<span class="qr">${qr}<br/>${esc(verifyLabel || "Scan to verify")}</span>` : "<span></span>"}
    <span>Generated ${esc(nowLocal())} · LearnX ERP</span>
  </div></div>
</div></body></html>`;
}

/* ============================ API: overview ============================ */
/* Dashboard insights: cash & bank position, receivables/payables, month-wise income
   vs expense, biggest expense heads and what each module posted — all from the
   posted ledger (voucher_lines), so it ties to the trial balance. */
r.get("/api/accounting/v2/insights", requireAuth(READ), (req, res) => {
  const LIVE = "v.status IN ('posted','reversed')";
  const bal = Q(`SELECT c.id, c.code, c.name, c.type, c.is_bank, c.is_cash, ROUND(COALESCE(SUM(vl.debit-vl.credit),0),2) dr_bal
    FROM chart_of_accounts c LEFT JOIN voucher_lines vl ON vl.account_id=c.id LEFT JOIN vouchers v ON v.id=vl.voucher_id AND ${LIVE}
    WHERE v.id IS NOT NULL OR vl.id IS NULL GROUP BY c.id ORDER BY c.code`);
  const pick = (f) => bal.filter(f);
  const cash = pick(a => a.type === "Asset" && (a.is_bank || a.is_cash || /^11\d\d$/.test(a.code || "") || /^cash$/i.test(a.name)));
  const recv = pick(a => a.type === "Asset" && /receivable|advance|debtor/i.test(a.name));
  const pay = pick(a => a.type === "Liability").map(a => ({ ...a, cr_bal: Math.round(-a.dr_bal * 100) / 100 }));
  const months = [];
  for (let i = 11; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(d.toISOString().slice(0, 7)); }
  const flows = Object.fromEntries(Q(`SELECT substr(v.date,1,7) m, ROUND(SUM(CASE WHEN c.type='Income' THEN vl.credit-vl.debit ELSE 0 END),2) income,
      ROUND(SUM(CASE WHEN c.type='Expense' THEN vl.debit-vl.credit ELSE 0 END),2) expense
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id JOIN chart_of_accounts c ON c.id=vl.account_id
    WHERE ${LIVE} AND substr(v.date,1,7) >= ? GROUP BY 1`, [months[0]]).map(x => [x.m, x]));
  const trend = months.map(m => ({ month: m, income: flows[m]?.income || 0, expense: flows[m]?.expense || 0 }));
  const fy = (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; })();
  const heads = (type, sign) => Q(`SELECT c.code, c.name, ROUND(SUM(${sign}),2) amount FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id JOIN chart_of_accounts c ON c.id=vl.account_id
    WHERE ${LIVE} AND c.type=? AND v.date >= ? GROUP BY c.id HAVING amount <> 0 ORDER BY amount DESC LIMIT 8`, [type, fy]);
  const expenseHeads = heads("Expense", "vl.debit-vl.credit"), incomeHeads = heads("Income", "vl.credit-vl.debit");
  const ytd = { income: incomeHeads.reduce((t, x) => t + x.amount, 0), expense: expenseHeads.reduce((t, x) => t + x.amount, 0) };
  const ytdAll = Q1(`SELECT ROUND(SUM(CASE WHEN c.type='Income' THEN vl.credit-vl.debit ELSE 0 END),2) income, ROUND(SUM(CASE WHEN c.type='Expense' THEN vl.debit-vl.credit ELSE 0 END),2) expense
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id JOIN chart_of_accounts c ON c.id=vl.account_id WHERE ${LIVE} AND v.date >= ?`, [fy]) || ytd;
  const modules = Q(`SELECT COALESCE(source_module,'manual') module, COUNT(*) vouchers, ROUND(SUM(amount),2) amount, MAX(date) last FROM vouchers WHERE status IN ('posted','reversed') GROUP BY 1 ORDER BY vouchers DESC`);
  const recent = Q(`SELECT id, voucher_no, kind, date, amount, narration, source_module, status FROM vouchers ORDER BY id DESC LIMIT 10`);
  const todayIso = new Date().toISOString().slice(0, 10);
  const todayFlow = Q1(`SELECT ROUND(COALESCE(SUM(CASE WHEN (c.is_bank=1 OR c.is_cash=1) THEN vl.debit ELSE 0 END),0),2) inflow, ROUND(COALESCE(SUM(CASE WHEN (c.is_bank=1 OR c.is_cash=1) THEN vl.credit ELSE 0 END),0),2) outflow
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id JOIN chart_of_accounts c ON c.id=vl.account_id WHERE ${LIVE} AND v.date=?`, [todayIso]);
  res.json(ok({
    cash: cash.map(a => ({ code: a.code, name: a.name, balance: a.dr_bal })), cash_total: Math.round(cash.reduce((t, a) => t + a.dr_bal, 0) * 100) / 100,
    receivables: recv.map(a => ({ code: a.code, name: a.name, balance: a.dr_bal })), receivables_total: Math.round(recv.reduce((t, a) => t + a.dr_bal, 0) * 100) / 100,
    payables: pay.filter(a => Math.abs(a.cr_bal) > 0.009).map(a => ({ code: a.code, name: a.name, balance: a.cr_bal })), payables_total: Math.round(pay.reduce((t, a) => t + a.cr_bal, 0) * 100) / 100,
    trend, expense_heads: expenseHeads, income_heads: incomeHeads, ytd: { from: fy, income: ytdAll.income || 0, expense: ytdAll.expense || 0, surplus: Math.round(((ytdAll.income || 0) - (ytdAll.expense || 0)) * 100) / 100 },
    modules, recent, today: todayFlow,
  }));
});
r.get("/api/accounting/v2/overview", requireAuth(READ), (req, res) => {
  const posted = Q1("SELECT COUNT(*) n, COALESCE(SUM(amount),0) amt FROM vouchers WHERE status IN ('posted','reversed')");
  const drafts = Q1("SELECT COUNT(*) n FROM vouchers WHERE status='draft'");
  const exceptions = Q1("SELECT COUNT(*) n FROM posting_exceptions WHERE status='open'");
  const parties = Q1("SELECT COUNT(*) n FROM parties WHERE status='active'");
  const unmatchedBank = Q1("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN direction='credit' THEN amount ELSE -amount END),0) amt FROM bank_statement_lines WHERE status='unmatched'");
  const tb = Q1(`SELECT COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr
    FROM voucher_lines vl JOIN vouchers v ON vl.voucher_id=v.id WHERE v.status IN ('posted','reversed')`);
  const period = periodStatusFor(todayLocal());
  res.json(ok({
    kpis: {
      postedVouchers: posted.n, postedAmount: r2(posted.amt), drafts: drafts.n,
      exceptions: exceptions.n, parties: parties.n,
      unmatchedBankLines: unmatchedBank.n, unmatchedBankAmount: r2(unmatchedBank.amt),
      balanced: Math.abs(tb.dr - tb.cr) < 0.01, totalDebit: r2(tb.dr), totalCredit: r2(tb.cr),
      currentPeriod: period ? { name: period.name, status: period.status } : null,
    },
    series: Q("SELECT * FROM voucher_series ORDER BY code"),
  }));
});

/* ============================ API: vouchers ============================ */
r.get("/api/accounting/v2/vouchers", requireAuth(READ), (req, res) => {
  const { q = "", type = "", status = "", party_type = "", source = "", creator = "", from = "", to = "", page = 1, limit = 15 } = req.query;
  const where = [], params = [];
  if (type) { where.push("v.kind=?"); params.push(type); }
  if (status) { where.push("v.status=?"); params.push(status); }
  if (source) { where.push("v.source_module=?"); params.push(source); }
  if (creator) { where.push("(v.prepared_by LIKE ? OR v.posted_by LIKE ?)"); params.push(`%${creator}%`, `%${creator}%`); }
  if (from) { where.push("v.date>=?"); params.push(from); }
  if (to) { where.push("v.date<=?"); params.push(to); }
  if (party_type) { where.push("p.party_type=?"); params.push(party_type); }
  if (q) { where.push("(v.voucher_no LIKE ? OR v.narration LIKE ? OR p.display_name LIKE ? OR v.bank_ref LIKE ?)"); params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
  const W = where.length ? "WHERE " + where.join(" AND ") : "";
  const rows = Q(`SELECT v.*, p.display_name party_name, p.party_type,
      (SELECT COUNT(*) FROM voucher_attachments va WHERE va.voucher_id=v.id) attachments
    FROM vouchers v LEFT JOIN parties p ON p.id=v.party_id ${W}
    ORDER BY v.date DESC, v.id DESC LIMIT ? OFFSET ?`, ...params, +limit, (+page - 1) * +limit);
  const total = Q1(`SELECT COUNT(*) n FROM vouchers v LEFT JOIN parties p ON p.id=v.party_id ${W}`, ...params).n;
  const byType = Q(`SELECT v.kind, COUNT(*) n, COALESCE(SUM(v.amount),0) amt FROM vouchers v LEFT JOIN parties p ON p.id=v.party_id ${W} GROUP BY v.kind`, ...params);
  res.json(ok({ rows, total, page: +page, limit: +limit, pages: Math.max(1, Math.ceil(total / +limit)), byType }));
});

r.get("/api/accounting/v2/vouchers/:id", requireAuth(READ), (req, res) => {
  const v = Q1(`SELECT v.*, p.display_name party_name, p.party_type party_type, p.mobile party_mobile, p.profile_json party_profile
    FROM vouchers v LEFT JOIN parties p ON p.id=v.party_id WHERE v.id=?`, [req.params.id]);
  if (!v) return res.status(404).json(fail("Voucher not found"));
  const lines = Q(`SELECT vl.*, c.code account_code, c.name account_name, c.type account_type
    FROM voucher_lines vl JOIN chart_of_accounts c ON c.id=vl.account_id WHERE vl.voucher_id=? ORDER BY vl.id`, [req.params.id]);
  const reversal = v.reversal_of ? Q1("SELECT id, voucher_no, date FROM vouchers WHERE id=?", [v.reversal_of]) : null;
  const reversedBy = Q1("SELECT id, voucher_no, date, narration FROM vouchers WHERE reversal_of=? AND status='posted'", [v.id]);
  const attachments = Q("SELECT id, filename, kind, uploaded_by, uploaded_at FROM voucher_attachments WHERE voucher_id=?", [req.params.id]);
  const audit = Q(`SELECT actor, role, action, detail, created_at FROM audit_events WHERE entity='accounting_v2' AND entity_id=? ORDER BY id`, [String(req.params.id)]);
  const dr = r2(lines.reduce((s, l) => s + l.debit, 0)), cr = r2(lines.reduce((s, l) => s + l.credit, 0));
  res.json(ok({
    voucher: v, lines, balanced: Math.abs(dr - cr) < 0.005, totalDebit: dr, totalCredit: cr,
    reversal, reversedBy, attachments, audit,
    print_url: `/api/accounting/v2/vouchers/${v.id}/print`,
    verify_url: v.verify_token ? `/verify/voucher/${v.verify_token}` : null,
  }));
});

const V_KINDS = ["Receipt", "Payment", "Journal", "Contra"];
r.post("/api/accounting/v2/vouchers", requireAuth(ACC_WRITE), (req, res) => {
  const b = req.body || {};
  try {
    if (!V_KINDS.includes(b.kind)) return res.status(400).json(fail(`Voucher type must be one of ${V_KINDS.join(", ")}`));
    if (!Array.isArray(b.lines) || b.lines.length < 2) return res.status(400).json(fail("A voucher needs at least two lines"));
    if (b.kind === "Contra" && b.party_id) return res.status(400).json(fail("Contra vouchers do not carry a party"));
    if (b.party_id) {
      const p = Q1("SELECT * FROM parties WHERE id=? AND status='active'", [b.party_id]);
      if (!p) return res.status(404).json(fail("Party not found or inactive"));
    }
    const lines = b.lines.map((l) => {
      if (!l.account_id) throw new Error("Every line needs an account");
      const debit = r2(+l.debit || 0), credit = r2(+l.credit || 0);
      if (debit && credit) throw new Error("A line cannot be both debit and credit");
      if (debit < 0 || credit < 0) throw new Error("Line amounts cannot be negative");
      return { ...l, debit, credit };
    });
    const mode = b.mode || null;
    if (mode && mode !== "Cash" && !b.bank_ref) return res.status(400).json(fail(`Reference is mandatory for ${mode} vouchers`));
    const v = postVoucherTx({
      kind: b.kind, date: b.date || todayLocal(), narration: clean(b.narration) || `${b.kind} voucher`,
      lines, party_id: b.party_id || null, mode, bank_ref: b.bank_ref || null,
      source_module: "manual", prepared_by: req.user.name, posted_by: req.user.name, campus: b.campus || "HQ",
    });
    auditAcc(req, "VOUCHER_POSTED", "accounting_v2", v.id, { voucher_no: v.voucher_no, kind: b.kind, amount: v.amount, mode });
    res.json(ok(v));
  } catch (e) { return res.status(400).json(fail(e.message)); }
});

r.post("/api/accounting/v2/vouchers/:id/reverse", requireAuth(ACC_WRITE), (req, res) => {
  try {
    const reason = clean(req.body?.reason);
    if (!reason) return res.status(400).json(fail("A reversal reason is mandatory"));
    const v = reverseVoucherTx(+req.params.id, reason, req.user.name);
    auditAcc(req, "VOUCHER_REVERSED", "accounting_v2", req.params.id, { reversal_no: v.voucher_no, reason });
    res.json(ok(v));
  } catch (e) { return res.status(400).json(fail(e.message)); }
});

r.post("/api/accounting/v2/vouchers/:id/duplicate", requireAuth(ACC_WRITE), (req, res) => {
  const src = Q1("SELECT * FROM vouchers WHERE id=?", [req.params.id]);
  if (!src) return res.status(404).json(fail("Voucher not found"));
  const lines = Q("SELECT * FROM voucher_lines WHERE voucher_id=?", [req.params.id]).map((l) => ({ ...l }));
  res.json(ok({ draft: { kind: src.kind, date: todayLocal(), narration: src.narration, party_id: src.party_id, mode: src.mode, bank_ref: null, lines: lines.map((l) => ({ account_id: l.account_id, debit: l.debit, credit: l.credit, memo: l.memo })) } }));
});

r.post("/api/accounting/v2/vouchers/:id/attachments", requireAuth(ACC_WRITE), (req, res) => {
  const v = Q1("SELECT * FROM vouchers WHERE id=?", [req.params.id]);
  if (!v) return res.status(404).json(fail("Voucher not found"));
  const b = req.body || {};
  if (!b.filename) return res.status(400).json(fail("filename required"));
  run("INSERT INTO voucher_attachments (voucher_id, filename, sha256, kind, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?)",
    [v.id, clean(b.filename), b.sha256 || null, b.kind || "bill", req.user.name, nowLocal()]);
  auditAcc(req, "VOUCHER_ATTACHMENT", "accounting_v2", v.id, { filename: b.filename });
  res.json(ok({}));
});

/* print log (PDF: every print/share logged) */
r.post("/api/accounting/v2/vouchers/:id/printed", requireAuth(READ), (req, res) => {
  run("UPDATE vouchers SET print_count=COALESCE(print_count,0)+1 WHERE id=?", [req.params.id]);
  auditAcc(req, "VOUCHER_PRINTED", "accounting_v2", req.params.id, { copy: req.body?.copy || "Original" });
  res.json(ok({}));
});

/* ============================ API: day book / ledgers ============================ */
r.get("/api/accounting/v2/daybook", requireAuth(READ), (req, res) => {
  const { from = "", to = "", account_id = "", kind = "", mode = "" } = req.query;
  const where = ["v.status IN ('posted','reversed')"], params = [];
  if (from) { where.push("v.date>=?"); params.push(from); }
  if (to) { where.push("v.date<=?"); params.push(to); }
  if (kind) { where.push("v.kind=?"); params.push(kind); }
  if (mode) { where.push("v.mode=?"); params.push(mode); }
  if (account_id) { where.push("vl.account_id=?"); params.push(+account_id); }
  const rows = Q(`SELECT v.id, v.voucher_no, v.kind, v.date, v.mode, v.narration, v.source_module, v.status,
      p.display_name party_name, vl.debit, vl.credit, vl.memo,
      c.code account_code, c.name account_name
    FROM vouchers v JOIN voucher_lines vl ON vl.voucher_id=v.id
    JOIN chart_of_accounts c ON c.id=vl.account_id
    LEFT JOIN parties p ON p.id=vl.party_id
    WHERE ${where.join(" AND ")} ORDER BY v.date, v.id, vl.id LIMIT 800`, ...params);
  const totals = rows.reduce((a, x) => ({ debit: r2(a.debit + x.debit), credit: r2(a.credit + x.credit) }), { debit: 0, credit: 0 });
  res.json(ok({ rows, totals, accounts: Q("SELECT id, code, name FROM chart_of_accounts ORDER BY code") }));
});

r.get("/api/accounting/v2/ledger", requireAuth(READ), (req, res) => {
  const { account_id, from = "", to = "" } = req.query;
  if (!account_id) return res.status(400).json(fail("account_id required"));
  const acc = accRow(+account_id);
  if (!acc) return res.status(404).json(fail("Account not found"));
  const before = Q1(`SELECT COALESCE(SUM(vl.debit-vl.credit),0) bal FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed') ${from ? "AND v.date<?" : ""}`, ...[+account_id, ...(from ? [from] : [])]).bal;
  const rows = Q(`SELECT v.id, v.voucher_no, v.kind, v.date, v.narration, v.source_module, p.display_name party_name,
      vl.debit, vl.credit, vl.memo
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    LEFT JOIN parties p ON p.id=vl.party_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed') ${from ? "AND v.date>=?" : ""} ${to ? "AND v.date<=?" : ""}
    ORDER BY v.date, v.id LIMIT 600`, ...[+account_id, ...(from ? [from] : []), ...(to ? [to] : [])]);
  let run_ = before;
  const withBalance = rows.map((x) => { run_ = r2(run_ + x.debit - x.credit); return { ...x, balance: run_ }; });
  res.json(ok({ account: { ...acc, is_bank: !!acc.is_bank, is_cash: !!acc.is_cash }, opening: r2(before), rows: withBalance, closing: run_ }));
});

/* ============================ API: trial balance ============================ */
r.get("/api/accounting/v2/trial-balance", requireAuth(READ), (req, res) => {
  const { as_of = "", from = "", to = "", include_zero = "0" } = req.query;
  const end = as_of || to || todayLocal();
  const start = from || null;
  const openingRows = Q(`SELECT c.id, c.code, c.name, c.type, COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr
    FROM chart_of_accounts c
    LEFT JOIN voucher_lines vl ON vl.account_id=c.id
    LEFT JOIN vouchers v ON v.id=vl.voucher_id AND v.status IN ('posted','reversed') AND v.date <= ?
    GROUP BY c.id ORDER BY c.code`, end);
  const periodRows = start ? Q(`SELECT c.id, COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr
    FROM chart_of_accounts c
    LEFT JOIN voucher_lines vl ON vl.account_id=c.id
    LEFT JOIN vouchers v ON v.id=vl.voucher_id AND v.status IN ('posted','reversed') AND v.date >= ? AND v.date <= ?
    GROUP BY c.id ORDER BY c.code`, start, end) : null;
  const periodMap = new Map((periodRows || []).map((x) => [x.id, x]));
  const rows = openingRows.map((o) => {
    const p = periodMap.get(o.id) || { dr: 0, cr: 0 };
    const openDr = o.dr > o.cr ? r2(o.dr - o.cr) : 0, openCr = o.cr > o.dr ? r2(o.cr - o.dr) : 0;
    const closeDr = r2(Math.max(0, o.dr - o.cr)), closeCr = r2(Math.max(0, o.cr - o.dr));
    return { id: o.id, code: o.code, name: o.name, type: o.type,
      opening_debit: openDr, opening_credit: openCr, period_debit: r2(p.dr), period_credit: r2(p.cr),
      closing_debit: closeDr, closing_credit: closeCr,
      has_activity: (o.dr + o.cr + p.dr + p.cr) > 0 };
  }).filter((x) => include_zero === "1" ? true : x.has_activity);
  const sum = (k) => r2(rows.reduce((s, x) => s + x[k], 0));
  const totals = { opening_debit: sum("opening_debit"), opening_credit: sum("opening_credit"),
    period_debit: sum("period_debit"), period_credit: sum("period_credit"),
    closing_debit: sum("closing_debit"), closing_credit: sum("closing_credit") };
  res.json(ok({
    rows, totals, as_of: end, from: start,
    balanced: Math.abs(totals.closing_debit - totals.closing_credit) < 0.01,
    outOfBalanceBy: r2(Math.abs(totals.closing_debit - totals.closing_credit)),
    generated_at: nowLocal(),
  }));
});

/* ============================ API: chart of accounts ============================ */
r.get("/api/accounting/v2/accounts", requireAuth(READ), (req, res) => {
  const rows = Q(`SELECT c.*, COALESCE((SELECT SUM(vl.debit-vl.credit) FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
      WHERE vl.account_id=c.id AND v.status IN ('posted','reversed')),0) balance
    FROM chart_of_accounts c ORDER BY c.code`);
  const groups = {};
  for (const r0 of rows) { (groups[r0.type] = groups[r0.type] || []).push(r0); }
  res.json(ok({ rows, groups, created_hint: "Accounts are never deleted — deactivate instead" }));
});

r.post("/api/accounting/v2/accounts", requireAuth(ACC_WRITE), (req, res) => {
  const { code, name, type, budget_category, description } = req.body || {};
  if (!code || !name || !type) return res.status(400).json(fail("code, name and type are required"));
  if (!["Asset", "Liability", "Equity", "Income", "Expense"].includes(type)) return res.status(400).json(fail("Invalid account type"));
  if (Q1("SELECT id FROM chart_of_accounts WHERE code=? OR name=?", [code, name])) return res.status(409).json(fail("An account with this code or name already exists"));
  const id = run("INSERT INTO chart_of_accounts (code, name, type, balance, budget_category, description) VALUES (?,?,?,?,?,?)",
    [clean(code), clean(name), type, 0, clean(budget_category) || null, clean(description) || null]).lastInsertRowid;
  auditAcc(req, "ACCOUNT_CREATED", "accounting_v2", id, { code, name, type });
  res.json(ok({ id }));
});

r.get("/api/accounting/v2/accounts/:id", requireAuth(READ), (req, res) => {
  const acc = accRow(+req.params.id);
  if (!acc) return res.status(404).json(fail("Account not found"));
  const bal = Q1(`SELECT COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr,
      COALESCE(SUM(CASE WHEN v.date < date('now','-365 day') THEN vl.debit-vl.credit ELSE 0 END),0) opening
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed')`, [+req.params.id]);
  const ledger = Q(`SELECT v.id, v.voucher_no, v.kind, v.date, v.narration, v.source_module, p.display_name party_name, vl.debit, vl.credit
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    LEFT JOIN parties p ON p.id=vl.party_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed') ORDER BY v.date DESC, v.id DESC LIMIT 25`, [+req.params.id]);
  const vouchersUsing = Q1("SELECT COUNT(DISTINCT vl.voucher_id) n FROM voucher_lines vl WHERE vl.account_id=?", [+req.params.id]).n;
  const rulesUsing = Q("SELECT id, event_type, description, version FROM posting_rules WHERE active=1").filter((r0) => (r0.event_type || "").length > 0).length;
  res.json(ok({
    account: { ...acc, is_bank: !!acc.is_bank, is_cash: !!acc.is_cash, is_control: !!acc.is_control, locked: !!acc.locked },
    balances: { opening: r2(bal.opening), debit: r2(bal.dr), credit: r2(bal.cr), closing: r2(bal.dr - bal.cr) },
    ledger, vouchersUsing, print_url: `/api/accounting/v2/accounts/${acc.id}/print`,
  }));
});

r.post("/api/accounting/v2/accounts/:id/deactivate", requireAuth(ACC_WRITE), (req, res) => {
  const acc = accRow(+req.params.id);
  if (!acc) return res.status(404).json(fail("Account not found"));
  const bal = Q1(`SELECT COALESCE(SUM(vl.debit-vl.credit),0) b FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed')`, [+req.params.id]).b;
  if (Math.abs(bal) > 0.01) return res.status(400).json(fail("Deactivation is blocked while the account balance is non-zero"));
  run("UPDATE chart_of_accounts SET locked=1 WHERE id=?", [+req.params.id]);
  auditAcc(req, "ACCOUNT_DEACTIVATED", "accounting_v2", acc.id, { code: acc.code, name: acc.name });
  res.json(ok({}));
});

/* ============================ API: parties + Party 360 ============================ */
const PARTY_TYPES = ["guardian", "student", "staff", "driver", "vendor", "other"];
r.get("/api/accounting/v2/parties", requireAuth(READ), (req, res) => {
  const { q = "", type = "", page = 1, limit = 15 } = req.query;
  const where = [], params = [];
  if (type) { where.push("p.party_type=?"); params.push(type); }
  if (q) { where.push("(p.display_name LIKE ? OR p.mobile LIKE ? OR p.email LIKE ? OR p.gstin LIKE ?)"); params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
  const W = where.length ? "WHERE " + where.join(" AND ") : "";
  const rows = Q(`SELECT p.*,
      (SELECT COUNT(*) FROM party_links pl WHERE pl.party_id=p.id) links,
      (SELECT COUNT(*) FROM vouchers v WHERE v.party_id=p.id AND v.status IN ('posted','reversed')) vouchers,
      (SELECT COALESCE(SUM(vl.debit-vl.credit),0) FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
        WHERE vl.party_id=p.id AND v.status IN ('posted','reversed')) ledger_balance
    FROM parties p ${W} ORDER BY p.display_name LIMIT ? OFFSET ?`, ...params, +limit, (+page - 1) * +limit);
  const total = Q1(`SELECT COUNT(*) n FROM parties p ${W}`, ...params).n;
  res.json(ok({ rows, total, page: +page, limit: +limit, pages: Math.max(1, Math.ceil(total / +limit)) }));
});

function party360(id) {
  const p = Q1("SELECT * FROM parties WHERE id=?", [id]);
  if (!p) return null;
  const links = Q("SELECT * FROM party_links WHERE party_id=?", [id]);
  const profile = p.profile_json ? JSON.parse(p.profile_json) : {};
  /* ledger position from voucher lines tagged to this party */
  const pos = Q1(`SELECT COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr,
      COUNT(DISTINCT v.id) n, MAX(v.date) last_date
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.party_id=? AND v.status IN ('posted','reversed')`, [id]);
  /* open items: for guardians/students — outstanding fee invoices; vendors — open POs */
  let openItems = [];
  if (p.party_type === "guardian" || p.party_type === "student") {
    const stuIds = links.filter((l) => l.link_type === "student").map((l) => l.link_id);
    if (stuIds.length) {
      openItems = Q(`SELECT i.invoice_no, s.first_name || ' ' || s.last_name student, i.term, i.balance, i.due_date
        FROM invoices i JOIN students s ON s.id=i.student_id
        WHERE i.student_id IN (${stuIds.map(() => "?").join(",")}) AND i.balance > 0.01 ORDER BY i.due_date LIMIT 10`, ...stuIds);
    }
  } else if (p.party_type === "vendor") {
    const vid = links.find((l) => l.link_type === "vendor")?.link_id;
    if (vid) openItems = Q(`SELECT po_no invoice_no, 'Purchase order' student, status term, amount balance, issued_at due_date
      FROM purchase_orders WHERE vendor_id=? AND status IN ('Issued','Approved','Partially Received') ORDER BY issued_at LIMIT 10`, [vid]);
  }
  return {
    party: { ...p, profile }, links,
    position: { debit: r2(pos.dr), credit: r2(pos.cr), balance: r2(pos.dr - pos.cr), voucherCount: pos.n, lastActivity: pos.last_date },
    openItems,
  };
}
r.get("/api/accounting/v2/parties/:id", requireAuth(READ), (req, res) => {
  const d = party360(+req.params.id);
  if (!d) return res.status(404).json(fail("Party not found"));
  res.json(ok(d));
});

r.get("/api/accounting/v2/parties/:id/statement", requireAuth(READ), (req, res) => {
  const { from = "", to = "" } = req.query;
  const p = Q1("SELECT * FROM parties WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Party not found"));
  const where = ["vl.party_id=?", "v.status IN ('posted','reversed')"], params = [+req.params.id];
  if (from) { where.push("v.date>=?"); params.push(from); }
  if (to) { where.push("v.date<=?"); params.push(to); }
  const before = Q1(`SELECT COALESCE(SUM(vl.debit-vl.credit),0) b FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.party_id=? AND v.status IN ('posted','reversed') ${from ? "AND v.date<?" : ""}`, ...[+req.params.id, ...(from ? [from] : [])]).b;
  const rows = Q(`SELECT v.voucher_no, v.kind, v.date, v.narration, v.source_module, vl.debit, vl.credit, vl.memo
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE ${where.join(" AND ")} ORDER BY v.date, v.id`, ...params);
  let run_ = before;
  const withBal = rows.map((x) => { run_ = r2(run_ + x.debit - x.credit); return { ...x, balance: run_ }; });
  res.json(ok({ party: p, opening: r2(before), rows: withBal, closing: run_, as_of: to || todayLocal() }));
});

r.post("/api/accounting/v2/parties", requireAuth(ACC_WRITE), (req, res) => {
  const { party_type, display_name, mobile, email, id_proof_ref, address, gstin } = req.body || {};
  if (!PARTY_TYPES.includes(party_type)) return res.status(400).json(fail(`party_type must be one of ${PARTY_TYPES.join(", ")}`));
  if (!clean(display_name)) return res.status(400).json(fail("display_name is required"));
  if (party_type === "other" && !clean(id_proof_ref)) return res.status(400).json(fail("Walk-in parties need an ID proof reference (extra review)"));
  const id = run(`INSERT INTO parties (party_type, display_name, mobile, email, id_proof_ref, address, gstin, extra_review, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`, [party_type, clean(display_name), clean(mobile) || null, clean(email) || null,
    clean(id_proof_ref) || null, clean(address) || null, clean(gstin) || null, party_type === "other" ? 1 : 0, req.user.name, nowLocal()]).lastInsertRowid;
  auditAcc(req, "PARTY_CREATED", "accounting_v2", id, { party_type, display_name });
  res.json(ok({ id }));
});

/* ============================ API: smart payee (Payout Desk, PDF §16-17) ============================ */
r.get("/api/accounting/v2/payees/search", requireAuth(READ), (req, res) => {
  const q0 = clean(req.query.q || "");
  if (q0.length < 2) return res.json(ok({ results: [] }));
  const like = `%${q0}%`;
  /* unified index: parties (all types) — ranked: exact mobile/id hit first, then prefix, then fuzzy */
  const rows = Q(`SELECT p.*, (SELECT COUNT(*) FROM party_links pl WHERE pl.party_id=p.id) links
    FROM parties p
    WHERE p.display_name LIKE ? OR p.mobile LIKE ? OR p.gstin LIKE ? OR p.profile_json LIKE ?
    ORDER BY CASE WHEN p.display_name LIKE ? THEN 0 WHEN p.mobile LIKE ? THEN 0 ELSE 1 END, p.display_name
    LIMIT 12`, like, like, like, like, `${q0}%`, like);
  const results = rows.map((p) => {
    const profile = p.profile_json ? JSON.parse(p.profile_json) : {};
    let department = profile.department || null;
    if (!department && p.party_type === "guardian" || p.party_type === "student") department = "SIS · Fee";
    if (!department && p.party_type === "vendor") department = "Purchase";
    const match = p.display_name.toLowerCase().includes(q0.toLowerCase()) ? "Name match"
      : (p.mobile || "").includes(q0) ? "Mobile match" : (p.gstin || "").includes(q0.toUpperCase()) ? "GSTIN match" : "Details match";
    return { id: p.id, type: p.party_type, name: p.display_name, department,
      designation: profile.designation || null, employee_no: profile.employee_no || null,
      mobile_masked: p.mobile ? p.mobile.slice(0, 3) + "xxxxxx" + p.mobile.slice(-2) : null,
      gstin_masked: p.gstin ? p.gstin.slice(0, 2) + "XXXXX" + p.gstin.slice(-3) : null, match };
  });
  res.json(ok({ results }));
});

r.get("/api/accounting/v2/payees/:id/context", requireAuth(READ), (req, res) => {
  const d = party360(+req.params.id);
  if (!d) return res.status(404).json(fail("Payee not found"));
  const { party, links } = d;
  const profile = party.profile || {};
  const warnings = [];
  let defaults = { category: "General", payout_type: "Advance", mode: "Cash" };
  let extra = {};
  if (party.party_type === "driver") {
    const v = profile?.vehicle || null, rt = profile?.route || null, lf = profile?.last_fill || null;
    if (!v) warnings.push("Not assigned in Transport — no vehicle on file. Report to Transport; manual entry needs a reason.");
    else {
      extra = { vehicle: v.reg_no, vehicle_type: v.type, fuel: v.fuel, tank_l: v.tank_l, odometer: v.odometer,
        route: rt ? rt.name : null, shift: rt ? rt.shift : null, stops: rt ? rt.stops : null,
        last_fill: lf ? `${lf.date}, ${lf.litres} L, ${inr(lf.amount)}` : null, licence_valid_till: profile.licence_valid_till };
      defaults = { category: "Fuel", payout_type: "Advance", mode: "Cash" };
      if (profile?.licence_valid_till && profile.licence_valid_till < "2027-01-01") warnings.push(`Driving licence expires ${profile.licence_valid_till}`);
      if (!lf) warnings.push("No fuel fill recorded yet — tank/rate sanity checks will be weak");
    }
  } else if (party.party_type === "staff") {
    extra = { department: profile.department, designation: profile.designation, employee_no: profile.employee_no };
    defaults = { category: profile.department === "Transport" ? "Fuel" : "Lab and class material", payout_type: "Reimbursement", mode: "Bank" };
  } else if (party.party_type === "vendor") {
    extra = { gstin: party.gstin, pan: party.pan, category: profile.category, code: profile.code, bank_masked: party.bank_masked || "masked" };
    defaults = { category: profile.category || "Against bill", payout_type: "Against bill", mode: "NEFT" };
    warnings.push("Vendor payouts are pay-against-bill only — select the bill/PO");
  } else if (party.party_type === "guardian" || party.party_type === "student") {
    extra = { children: links.filter((l) => l.link_type === "student").map((l) => l.label) };
    defaults = { category: "Fee refund", payout_type: "Refund", mode: "Bank" };
    warnings.push("Refund cannot exceed the paid/refundable amount; bank details must be verified");
  } else {
    warnings.push("Walk-in payee: ID proof mandatory, extra review flag set");
  }
  /* financial context — open advances, last payouts, receipts overdue */
  const lastPayouts = Q(`SELECT v.date, v.amount, v.narration FROM vouchers v
    WHERE v.party_id=? AND v.kind='Payment' AND v.status IN ('posted','reversed') ORDER BY v.date DESC LIMIT 5`, [party.id]);
  const openAdvances = Q1(`SELECT COALESCE(SUM(vl.debit-vl.credit),0) v FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.party_id=? AND vl.account_id=(SELECT id FROM chart_of_accounts WHERE code='1400') AND v.status IN ('posted','reversed')`, [party.id]).v;
  /* budget context (Transport/Fuel or department default) */
  const dept = profile.department || "Administration";
  const budgetLine = Q1("SELECT b.* FROM budgets b WHERE b.cost_center=? AND (b.category LIKE ? OR 1=1) ORDER BY CASE WHEN b.category LIKE ? THEN 0 ELSE 1 END LIMIT 1",
    ["Operations", `%${defaults.category}%`, `%${defaults.category}%`]);
  const budget = budgetLine ? { line: `${budgetLine.cost_center} / ${budgetLine.category}`,
    budgeted: budgetLine.budgeted, actual: budgetLine.actual, committed: budgetLine.committed,
    remaining: r2(budgetLine.budgeted - budgetLine.actual - budgetLine.committed) } : null;
  res.json(ok({
    party: { id: party.id, type: party.party_type, name: party.display_name,
      mobile_masked: party.mobile ? party.mobile.slice(0, 3) + "xxxxxx" + party.mobile.slice(-2) : null,
      employee_no: profile.employee_no || null, roles: [party.party_type] },
    department: { name: profile.department || (party.party_type === "vendor" ? "Purchase" : "Administration") },
    profile: extra, finance: { open_advances: r2(openAdvances), receipts_overdue: 0, last_payouts: lastPayouts },
    budget, defaults, warnings, data_as_of: nowLocal(),
  }));
});

/* ============================ API: bank reconciliation ============================ */
r.get("/api/accounting/v2/bank/accounts", requireAuth(READ), (req, res) => {
  res.json(ok({ rows: Q(`SELECT ba.*, c.code account_code, c.name account_name FROM bank_accounts ba JOIN chart_of_accounts c ON c.id=ba.account_id ORDER BY ba.id`) }));
});

r.get("/api/accounting/v2/bank/statement", requireAuth(READ), (req, res) => {
  const { bank_account_id = "", from = "", to = "" } = req.query;
  const bank = bank_account_id ? Q1("SELECT * FROM bank_accounts WHERE id=?", [+bank_account_id])
    : Q1("SELECT * FROM bank_accounts WHERE bank_name!='Cash in Hand' LIMIT 1");
  if (!bank) return res.status(404).json(fail("No bank account configured"));
  const where = ["bsl.bank_account_id=?"], params = [bank.id];
  if (from) { where.push("bsl.line_date>=?"); params.push(from); }
  if (to) { where.push("bsl.line_date<=?"); params.push(to); }
  const bankLines = Q(`SELECT bsl.*, (SELECT COUNT(*) FROM recon_matches rm WHERE rm.bank_line_id=bsl.id) match_count,
      (SELECT GROUP_CONCAT(v.voucher_no) FROM recon_matches rm JOIN vouchers v ON v.id=rm.voucher_id WHERE rm.bank_line_id=bsl.id) matched_vouchers
    FROM bank_statement_lines bsl WHERE ${where.join(" AND ")} ORDER BY bsl.line_date`, ...params);
  /* book side: posted vouchers touching this account in the period */
  const book = Q(`SELECT v.id, v.voucher_no, v.kind, v.date, v.narration, v.mode, v.bank_ref, v.amount, v.source_module,
      (SELECT COUNT(*) FROM recon_matches rm WHERE rm.voucher_id=v.id) match_count
    FROM vouchers v JOIN voucher_lines vl ON vl.voucher_id=v.id
    WHERE vl.account_id=? AND v.status='posted' ${from ? "AND v.date>=?" : ""} ${to ? "AND v.date<=?" : ""}
    GROUP BY v.id ORDER BY v.date`, ...[bank.account_id, ...(from ? [from] : []), ...(to ? [to] : [])]);
  const unmatchedBank = bankLines.filter((x) => x.status === "unmatched");
  const matchedAmt = bankLines.filter((x) => x.status === "matched").reduce((a, x) => a + (x.direction === "credit" ? x.amount : -x.amount), 0);
  const bankBalance = bankLines.length ? bankLines[bankLines.length - 1].balance_after : 0;
  const bookBalance = Q1(`SELECT COALESCE(SUM(vl.debit-vl.credit),0) b FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id=? AND v.status='posted' AND v.date<=?`, [bank.account_id, to || todayLocal()]).b;
  res.json(ok({
    bank_account: bank, bank_lines: bankLines, book_entries: book,
    summary: {
      bank_lines: bankLines.length, matched: bankLines.length - unmatchedBank.length,
      unmatched: unmatchedBank.length,
      statement_balance: r2(bankBalance), book_balance: r2(bookBalance),
      difference: r2(bankBalance - bookBalance),
      difference_explained_by_unmatched: r2(unmatchedBank.reduce((a, x) => a + (x.direction === "credit" ? x.amount : -x.amount), 0)),
    },
  }));
});

/* auto-match: amount + date window + reference/narration similarity → confidence */
function matchConfidence(bl, v) {
  let score = 0;
  const amt = bl.direction === "credit" ? v.amount : v.amount;
  if (Math.abs(amt - bl.amount) < 0.01) score += 60;
  else if (Math.abs(amt - bl.amount) / Math.max(bl.amount, 1) < 0.02) score += 30;
  const dd = Math.abs(new Date(v.date) - new Date(bl.line_date)) / 86400000;
  if (dd <= 1) score += 20; else if (dd <= 3) score += 12; else if (dd <= 7) score += 5;
  const ref = (bl.reference || "").toLowerCase(), nref = (v.bank_ref || "").toLowerCase();
  const vr = v.voucher_no.toLowerCase();
  if (ref && nref && (nref.includes(ref) || ref.includes(nref))) score += 15;
  if (ref && vr.includes(ref)) score += 10;
  if (ref) {
    const tok = ref.split(/[^a-z0-9]+/i).filter((x) => x.length >= 4);
    if (tok.some((t) => (v.narration || "").toLowerCase().includes(t))) score += 10;
  }
  if ((bl.narration || "").toLowerCase().includes((v.narration || "").toLowerCase().slice(0, 12))) score += 4;
  return Math.min(99, score);
}
r.post("/api/accounting/v2/bank/auto-match", requireAuth(ACC_WRITE), (req, res) => {
  const { bank_account_id = "", threshold = 80 } = req.body || {};
  const bank = bank_account_id ? Q1("SELECT * FROM bank_accounts WHERE id=?", [+bank_account_id])
    : Q1("SELECT * FROM bank_accounts WHERE bank_name!='Cash in Hand' LIMIT 1");
  if (!bank) return res.status(404).json(fail("No bank account configured"));
  const lines = Q(`SELECT bsl.* FROM bank_statement_lines bsl WHERE bsl.bank_account_id=? AND bsl.status='unmatched' ORDER BY bsl.line_date`, [bank.id]);
  const book = Q(`SELECT v.id, v.voucher_no, v.kind, v.date, v.narration, v.mode, v.bank_ref, v.amount
    FROM vouchers v JOIN voucher_lines vl ON vl.voucher_id=v.id
    WHERE vl.account_id=? AND v.status='posted' AND v.id NOT IN (SELECT voucher_id FROM recon_matches WHERE voucher_id IS NOT NULL)
    GROUP BY v.id ORDER BY v.date`, [bank.account_id]);
  let auto = 0; const suggestions = [];
  for (const bl of lines) {
    let best = null, bestScore = 0;
    for (const v of book) {
      const s = matchConfidence(bl, v);
      if (s > bestScore) { bestScore = s; best = v; }
    }
    if (best && bestScore >= +threshold) {
      run("INSERT INTO recon_matches (bank_line_id, voucher_id, confidence, method, matched_by, matched_at) VALUES (?,?,?,?,?,?)",
        [bl.id, best.id, bestScore, "auto", "Auto-match", nowLocal()]);
      run("UPDATE bank_statement_lines SET status='matched' WHERE id=?", [bl.id]);
      auto++; book.splice(book.indexOf(best), 1);
    } else if (best && bestScore >= 50) {
      suggestions.push({ bank_line_id: bl.id, voucher_id: best.id, voucher_no: best.voucher_no, confidence: bestScore });
    }
  }
  auditAcc(req, "BANK_AUTOMATCH", "accounting_v2", bank.id, { auto_matched: auto, suggestions: suggestions.length });
  res.json(ok({ auto_matched: auto, suggestions }));
});

r.post("/api/accounting/v2/bank/match", requireAuth(ACC_WRITE), (req, res) => {
  const { bank_line_id, voucher_id } = req.body || {};
  const bl = Q1("SELECT * FROM bank_statement_lines WHERE id=?", [bank_line_id]);
  const v = Q1("SELECT * FROM vouchers WHERE id=? AND status='posted'", [voucher_id]);
  if (!bl || !v) return res.status(404).json(fail("Bank line or voucher not found"));
  const conf = matchConfidence(bl, v);
  run("INSERT INTO recon_matches (bank_line_id, voucher_id, confidence, method, matched_by, matched_at) VALUES (?,?,?,?,?,?)",
    [bl.id, v.id, conf, "manual", req.user.name, nowLocal()]);
  run("UPDATE bank_statement_lines SET status='matched' WHERE id=?", [bl.id]);
  auditAcc(req, "BANK_MATCHED", "accounting_v2", bl.id, { voucher: v.voucher_no, confidence: conf });
  res.json(ok({ confidence: conf }));
});

r.post("/api/accounting/v2/bank/unmatch", requireAuth(ACC_WRITE), (req, res) => {
  const { bank_line_id } = req.body || {};
  const reason = clean(req.body?.reason);
  if (!reason) return res.status(400).json(fail("Un-matching needs a reason (audited)"));
  run("UPDATE recon_matches SET unmatched_by=?, unmatched_at=? WHERE bank_line_id=?", [req.user.name, nowLocal(), bank_line_id]);
  run("DELETE FROM recon_matches WHERE bank_line_id=?", [bank_line_id]);
  run("UPDATE bank_statement_lines SET status='unmatched' WHERE id=?", [bank_line_id]);
  auditAcc(req, "BANK_UNMATCHED", "accounting_v2", bank_line_id, { reason });
  res.json(ok({}));
});

r.post("/api/accounting/v2/bank/import", requireAuth(ACC_WRITE), (req, res) => {
  const { bank_account_id = "", csv = "" } = req.body || {};
  const bank = bank_account_id ? Q1("SELECT * FROM bank_accounts WHERE id=?", [+bank_account_id])
    : Q1("SELECT * FROM bank_accounts WHERE bank_name!='Cash in Hand' LIMIT 1");
  if (!bank) return res.status(404).json(fail("No bank account configured"));
  const text = clean(csv);
  if (!text) return res.status(400).json(fail("Paste the statement CSV (date,narration,reference,amount,direction,balance)"));
  const fileHash = sha256(text).slice(0, 16);
  const dup = Q1("SELECT COUNT(*) n FROM bank_statement_lines WHERE file_hash=? AND bank_account_id=?", [fileHash, bank.id]).n;
  if (dup > 0) return res.status(409).json(fail("This exact statement was already imported (duplicate detected by hash)"));
  let n = 0, skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(",").map((x) => x.trim());
    if (cells.length < 5) continue;
    const [d, narration, reference, amount, direction] = cells;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    if (!["credit", "debit"].includes(direction.toLowerCase())) continue;
    const amt = Math.abs(Number(amount));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const exists = Q1("SELECT id FROM bank_statement_lines WHERE bank_account_id=? AND line_date=? AND reference=? AND amount=? AND direction=?",
      [bank.id, d, reference, amt, direction.toLowerCase()]);
    if (exists) { skipped++; continue; }
    run(`INSERT INTO bank_statement_lines (bank_account_id, line_date, narration, reference, amount, direction, balance_after, imported_at, imported_by, file_hash, status)
      VALUES (?,?,?,?,?,?,?,?,?,?, 'unmatched')`, [bank.id, d, narration, reference, amt, direction.toLowerCase(),
      Number(cells[5]) || null, nowLocal(), req.user.name, fileHash]);
    n++;
  }
  if (n === 0 && skipped > 0) return res.status(409).json(fail(`All ${skipped} lines already exist on this account — duplicate statement rejected`));
  auditAcc(req, "BANK_IMPORT", "accounting_v2", bank.id, { lines: n, skipped, file_hash: fileHash });
  res.json(ok({ imported: n, skipped, file_hash: fileHash }));
});

/* create a voucher straight from an unmatched bank line (charges, interest, unknown credits) */
r.post("/api/accounting/v2/bank/create-voucher", requireAuth(ACC_WRITE), (req, res) => {
  const { bank_line_id, kind, account_id, party_id, narration } = req.body || {};
  const bl = Q1("SELECT * FROM bank_statement_lines WHERE id=? AND status='unmatched'", [bank_line_id]);
  if (!bl) return res.status(404).json(fail("Unmatched bank line not found"));
  const bank = Q1("SELECT * FROM bank_accounts WHERE id=?", [bl.bank_account_id]);
  const otherAcc = +account_id || (bl.direction === "debit"
    ? (ACC_ID("5700") || ACC_ID("5200"))  // bank charges expense
    : (ACC_ID("4300")));                  // other income (interest / unknown credit)
  try {
    const amount = bl.amount;
    const lines = bl.direction === "debit"
      ? [{ account_id: otherAcc, debit: amount, memo: bl.narration }, { account_id: bank.account_id, credit: amount, memo: "Bank debit per statement" }]
      : [{ account_id: bank.account_id, debit: amount, memo: "Bank credit per statement" }, { account_id: otherAcc, credit: amount, memo: bl.narration }];
    const v = postVoucherTx({
      kind: kind || (bl.direction === "debit" ? "Payment" : "Receipt"),
      date: bl.line_date, narration: clean(narration) || bl.narration || "Bank statement entry",
      lines, party_id: party_id || null, mode: "Bank", bank_ref: bl.reference,
      source_module: "Bank Reconciliation", source_id: `line:${bl.id}`, prepared_by: req.user.name, posted_by: req.user.name,
    });
    run("INSERT INTO recon_matches (bank_line_id, voucher_id, confidence, method, matched_by, matched_at) VALUES (?,?,?,?,?,?)",
      [bl.id, v.id, 100, "created", req.user.name, nowLocal()]);
    run("UPDATE bank_statement_lines SET status='matched' WHERE id=?", [bl.id]);
    auditAcc(req, "BANK_VOUCHER_CREATED", "accounting_v2", bl.id, { voucher_no: v.voucher_no, amount });
    res.json(ok(v));
  } catch (e) { return res.status(400).json(fail(e.message)); }
});

/* ============================ API: scholarships ============================ */
r.get("/api/accounting/v2/scholarships", requireAuth(READ), (req, res) => {
  const rows = Q(`SELECT s.id, s.name program, s.kind, s.coverage_percent coverage, s.budget,
      (SELECT COUNT(*) FROM scholarship_awards a WHERE a.programme_id=s.id AND a.status='approved') applications,
      (SELECT COALESCE(SUM(a.value),0) FROM scholarship_awards a JOIN vouchers v ON v.id=a.voucher_id
        WHERE a.programme_id=s.id AND a.status='approved' AND v.status IN ('posted','reversed')) disbursed
    FROM scholarships s ORDER BY s.budget DESC`);
  const programmes = rows.map((x) => ({ ...x, remaining: r2(x.budget - x.disbursed), utilisation: x.budget ? Math.round(x.disbursed * 100 / x.budget) : 0 }));
  const awards = Q(`SELECT a.*, s.first_name || ' ' || s.last_name student, s.admission_no, sp.name programme, v.voucher_no
    FROM scholarship_awards a JOIN students s ON s.id=a.student_id JOIN scholarships sp ON sp.id=a.programme_id
    LEFT JOIN vouchers v ON v.id=a.voucher_id ORDER BY a.id DESC LIMIT 100`);
  res.json(ok({ programmes, awards }));
});

r.post("/api/accounting/v2/scholarships/award", requireAuth(ACC_WRITE), async (req, res) => {
  const { programme_id, student_id, value, evidence, effective_period, reason } = req.body || {};
  try {
    const prog = Q1("SELECT * FROM scholarships WHERE id=?", [programme_id]);
    if (!prog) return res.status(404).json(fail("Programme not found"));
    const stu = Q1("SELECT * FROM students WHERE id=?", [student_id]);
    if (!stu) return res.status(404).json(fail("Student not found"));
    const val = r2(+value);
    if (!(val > 0)) return res.status(400).json(fail("Award value must be greater than zero"));
    /* budget guard: awards cannot exceed programme budget without an approved override */
    const disbursed = Q1(`SELECT COALESCE(SUM(a.value),0) v FROM scholarship_awards a JOIN vouchers v ON v.id=a.voucher_id
      WHERE a.programme_id=? AND a.status='approved' AND v.status IN ('posted','reversed')`, [programme_id]).v;
    const remaining = r2(prog.budget - disbursed);
    const override = !!clean(req.body?.override_reason);
    if (val > remaining && !override) {
      return res.status(400).json(fail(`Over budget: only ${inr(remaining)} remains on ${prog.name}. Confirm with an override reason for higher approval.`));
    }
    /* find/create the student party so the voucher carries the sub-ledger link */
    let party = Q1("SELECT p.id FROM parties p JOIN party_links l ON l.party_id=p.id WHERE l.link_type='student' AND l.link_id=?", [student_id]);
    if (!party) {
      const pid = run(`INSERT INTO parties (party_type, display_name, created_by, created_at) VALUES ('student', ?, ?, ?)`,
        [stu.first_name + " " + stu.last_name, req.user.name, nowLocal()]).lastInsertRowid;
      run("INSERT INTO party_links (party_id, link_type, link_id, label, source_module, updated_at) VALUES (?,?,?,?,?,?)",
        [pid, "student", student_id, stu.admission_no, "SIS", nowLocal()]);
      party = { id: pid };
    }
    const n = Q1("SELECT COUNT(*) c FROM scholarship_awards").c + 1;
    const awardNo = `AWD-2026-${pad(n)}`;
    const posted = emitPostingEvent({
      source_module: "Scholarships", source_id: `award:${awardNo}`, event_type: "scholarship.awarded",
      payload: { value: val, date: todayLocal(), narration: `${prog.name} awarded to ${stu.first_name} ${stu.last_name} (${stu.admission_no})`,
        student_party_id: party.id, source_url: null },
      actor: req.user.name,
    });
    if (posted.error) return res.status(400).json(fail(`Posting failed: ${posted.error} (see Posting Exceptions)`));
    const aid = run(`INSERT INTO scholarship_awards (award_no, programme_id, student_id, value, kind, evidence, approver, effective_period, status, voucher_id, created_by, created_at, reason)
      VALUES (?,?,?,?,?,?,?,?, 'approved', ?, ?, ?, ?)`,
      [awardNo, programme_id, student_id, val, prog.kind, clean(evidence) || null, req.user.name, clean(effective_period) || null,
        posted.voucher.id, req.user.name, nowLocal(), clean(reason) || null]).lastInsertRowid;
    /* A23/G07: the approved award immediately becomes a discount on the student's fee
       heads (exactly once — award_no is the idempotency key). Dynamic import keeps the
       module graph acyclic: bnrFinance already imports this module. */
    let discount = null;
    try {
      const bnrFin = await import("./bnrFinance.js");
      discount = bnrFin.applyScholarshipDiscount({ awardNo, studentId: student_id, value: val, programmeName: prog.name, actorName: req.user.name });
    } catch (e) { discount = { error: e.message }; }
    auditAcc(req, "SCHOLARSHIP_AWARDED", "accounting_v2", aid, { award_no: awardNo, programme: prog.name, value: val, voucher_no: posted.voucher.voucher_no, fee_discount: discount });
    res.json(ok({ id: aid, award_no: awardNo, voucher_no: posted.voucher.voucher_no, fee_discount: discount }));
  } catch (e) { return res.status(400).json(fail(e.message)); }
});

/* ============================ API: posting exceptions ============================ */
r.get("/api/accounting/v2/posting-exceptions", requireAuth(READ), (req, res) => {
  const rows = Q(`SELECT pe.*, (SELECT COUNT(*) FROM posting_events e WHERE e.id=pe.event_id) event_exists
    FROM posting_exceptions pe ORDER BY pe.status='open' DESC, pe.id DESC LIMIT 200`);
  res.json(ok({ rows, open: rows.filter((x) => x.status === "open").length }));
});

r.post("/api/accounting/v2/posting-exceptions/:id/retry", requireAuth(ACC_WRITE), (req, res) => {
  const pe = Q1("SELECT * FROM posting_exceptions WHERE id=?", [req.params.id]);
  if (!pe) return res.status(404).json(fail("Exception not found"));
  const ev = Q1("SELECT * FROM posting_events WHERE id=?", [pe.event_id]);
  if (!ev) return res.status(404).json(fail("Source event no longer exists"));
  if (ev.status === "posted") {
    run("UPDATE posting_exceptions SET status='resolved', resolved_note='Already posted', resolved_at=? WHERE id=?", [nowLocal(), pe.id]);
    return res.json(ok({ already_posted: true }));
  }
  const payload = JSON.parse(ev.payload_json || "{}");
  const rule = Q1("SELECT * FROM posting_rules WHERE event_type=? AND active=1 ORDER BY version DESC LIMIT 1", [ev.event_type]);
  try {
    if (!rule) throw new Error(`No posting rule for "${ev.event_type}"`);
    const linesSpec = JSON.parse(rule.lines_json);
    const lines = [];
    for (const spec of linesSpec) {
      if (spec.when && !(evalExpr(spec.when, payload) > 0)) continue;
      let accountId;
      try { accountId = resolveRuleAccount(spec.account, payload); }
      catch (e) { if (spec.fallback) { accountId = ACC_ID(spec.fallback); if (!accountId) throw e; } else throw e; }
      lines.push({ account_id: accountId, debit: spec.side === "debit" ? evalExpr(spec.expr, payload) : 0, credit: spec.side === "credit" ? evalExpr(spec.expr, payload) : 0, memo: rule.description });
    }
    const v = postVoucherTx({
      kind: /received|sold|credited|awarded/.test(ev.event_type) ? "Receipt" : /payout|charges/.test(ev.event_type) ? "Payment" : "Journal",
      date: payload.date || todayLocal(), narration: payload.narration || rule.description, lines,
      source_module: ev.source_module, source_id: ev.source_id, source_url: payload.source_url || null,
      prepared_by: req.user.name, posted_by: req.user.name,
    });
    run("UPDATE posting_events SET status='posted', voucher_id=?, processed_at=?, attempts=attempts+1 WHERE id=?", [v.id, nowLocal(), ev.id]);
    run("UPDATE posting_exceptions SET status='resolved', resolved_note='Retried and posted', resolved_at=?, attempts=attempts+1 WHERE id=?", [nowLocal(), pe.id]);
    auditAcc(req, "POSTING_RETRY", "accounting_v2", pe.id, { voucher_no: v.voucher_no });
    res.json(ok({ voucher_no: v.voucher_no }));
  } catch (e) {
    run("UPDATE posting_exceptions SET attempts=attempts+1, reason=? WHERE id=?", [e.message, pe.id]);
    run("UPDATE posting_events SET attempts=attempts+1, last_error=? WHERE id=?", [e.message, ev.id]);
    return res.status(400).json(fail(`Retry failed again: ${e.message}`));
  }
});

/* ============================ API: settings (series, periods, letterhead) ============================ */
r.get("/api/accounting/v2/settings", requireAuth(READ), (req, res) => {
  res.json(ok({
    series: Q("SELECT * FROM voucher_series ORDER BY code"),
    periods: Q("SELECT * FROM accounting_periods ORDER BY start_date"),
    rules: Q("SELECT id, event_type, description, version, effective_from, active FROM posting_rules ORDER BY event_type"),
    school: schoolMeta(),
  }));
});
r.post("/api/accounting/v2/periods/:id/lock", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const p = Q1("SELECT * FROM accounting_periods WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Period not found"));
  if (p.status === "locked") return res.status(400).json(fail("Already locked"));
  run("UPDATE accounting_periods SET status='locked', locked_by=?, locked_at=? WHERE id=?", [req.user.name, nowLocal(), p.id]);
  auditAcc(req, "PERIOD_LOCKED", "accounting_v2", p.id, { period: p.name });
  res.json(ok({}));
});
r.post("/api/accounting/v2/periods/:id/reopen", requireAuth(["Principal"]), (req, res) => {
  const p = Q1("SELECT * FROM accounting_periods WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Period not found"));
  const reason = clean(req.body?.reason);
  if (!reason) return res.status(400).json(fail("Reopening a locked period needs a reason + second approver (Principal)"));
  run("UPDATE accounting_periods SET status='open', reopen_note=? WHERE id=?", [`Reopened by ${req.user.name}: ${reason}`, p.id]);
  auditAcc(req, "PERIOD_REOPENED", "accounting_v2", p.id, { period: p.name, reason });
  res.json(ok({}));
});

/* ============================ print documents (server-rendered, branded) ============================
   Every document: school letterhead (logo + name placed correctly), structured body,
   signature blocks, QR verification, @page margin 0 (no browser header/footer),
   print output = preview. Print/Share/PDF on every row of every tab uses these. */
function voucherDocHtml(id, copy = "Original") {
  const v = Q1(`SELECT v.*, p.display_name party_name, p.party_type, p.mobile party_mobile, p.profile_json party_profile
    FROM vouchers v LEFT JOIN parties p ON p.id=v.party_id WHERE v.id=?`, [id]);
  if (!v) throw new Error("Voucher not found");
  const lines = Q(`SELECT vl.*, c.code account_code, c.name account_name
    FROM voucher_lines vl JOIN chart_of_accounts c ON c.id=vl.account_id WHERE vl.voucher_id=? ORDER BY vl.id`, [id]);
  const profile = v.party_profile ? JSON.parse(v.party_profile) : {};
  const total = r2(lines.reduce((s, l) => s + l.debit, 0));
  const reversal = v.reversal_of ? Q1("SELECT voucher_no FROM vouchers WHERE id=?", [v.reversal_of]) : null;
  const reversedBy = Q1("SELECT voucher_no FROM vouchers WHERE reversal_of=? AND status='posted'", [v.id]);
  const school = schoolMeta();
  const partyBlock = v.party_id ? `
    <table class="kv">
      <tr><td class="k">${v.kind === "Receipt" ? "RECEIVED FROM" : "PAID TO"}</td><td class="v">${esc(v.party_name)} &nbsp;<span class="chip">${esc(v.party_type)}</span>${profile.employee_no ? ` · ${esc(profile.employee_no)}` : ""}</td></tr>
      ${profile.vehicle ? `<tr><td class="k">Vehicle</td><td class="v">${esc(profile.vehicle.reg_no)} ${esc(profile.vehicle.type || "")} (${esc(profile.vehicle.fuel || "")}, tank ${profile.vehicle.tank_l || "—"} L)</td></tr>` : ""}
      ${profile.route ? `<tr><td class="k">Route</td><td class="v">${esc(profile.route.name)} (${esc(profile.route.shift || "")})</td></tr>` : ""}
      ${profile.department ? `<tr><td class="k">Department</td><td class="v">${esc(profile.department)}</td></tr>` : ""}
      ${v.party_type === "vendor" && v.gstin ? `<tr><td class="k">GSTIN</td><td class="v">${esc(v.gstin)}</td></tr>` : ""}
      ${v.party_mobile ? `<tr><td class="k">Mobile</td><td class="v">${esc(v.party_mobile.slice(0, 3))}xxxxxx${esc(v.party_mobile.slice(-2))}</td></tr>` : ""}
    </table>` : "";
  const drCr = (v.kind === "Journal" || v.kind === "Contra");
  const body = `
    <h2 class="dt">${esc(v.kind)} Voucher</h2>
    <div class="dsub">${copy === "Duplicate" ? "DUPLICATE COPY" : "Original copy"} · Financial Year ${esc(school.session)}</div>
    ${copy === "Duplicate" ? '<div class="dup">DUPLICATE</div>' : ""}
    <table class="kv">
      <tr><td class="k">Voucher No</td><td class="v">${esc(v.voucher_no)}</td><td class="k">Date</td><td class="v">${esc(v.date)}</td></tr>
      <tr><td class="k">Campus</td><td class="v">${esc(v.campus || "HQ")}</td><td class="k">Mode</td><td class="v">${esc(v.mode || "—")}${v.bank_ref ? ` · Ref ${esc(v.bank_ref)}` : ""}</td></tr>
      <tr><td class="k">Source</td><td class="v">${esc(v.source_module === "legacy" ? "Legacy (origin not recorded)" : v.source_module)}</td><td class="k">Status</td><td class="v">${esc(v.status.toUpperCase())}</td></tr>
      ${reversal ? `<tr><td class="k">Reversal of</td><td class="v">${esc(reversal.voucher_no)}</td><td class="k"></td><td class="v"></td></tr>` : ""}
      ${reversedBy ? `<tr><td class="k">Reversed by</td><td class="v">${esc(reversedBy.voucher_no)}</td><td class="k"></td><td class="v"></td></tr>` : ""}
    </table>
    ${partyBlock}
    <table class="doc" style="margin-top:10px">
      <thead><tr><th style="width:34%">Particulars</th>${drCr ? "<th>Account head</th><th class='r'>Debit (₹)</th><th class='r'>Credit (₹)</th>" : "<th>Account head</th><th class='r'>Amount (₹)</th>"}<th>Dimensions</th></tr></thead>
      <tbody>
        ${lines.map((l) => `<tr>
          <td>${esc(l.memo || v.narration)}</td><td>${esc(l.account_code)} · ${esc(l.account_name)}</td>
          ${drCr ? `<td class="r">${l.debit ? l.debit.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : ""}</td><td class="r">${l.credit ? l.credit.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : ""}</td>`
        : `<td class="r">${(l.debit || l.credit).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>`}
          <td>${esc([l.department, l.vehicle].filter(Boolean).join(" · ") || "—")}</td></tr>`).join("")}
        <tr class="tot"><td>Total</td><td></td>${drCr ? `<td class="r">${total.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td><td class="r">${total.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>` : `<td class="r">${total.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>`}<td></td></tr>
      </tbody>
    </table>
    <div class="words"><b>Amount in words:</b> ${esc(amountInWords(total))}</div>
    <table class="kv"><tr><td class="k">Narration</td><td class="v">${esc(v.narration)}</td></tr></table>
    <div class="sign">
      <div class="s"><div class="line">Prepared by</div>${esc(v.prepared_by || "—")}</div>
      <div class="s"><div class="line">Verified by</div>Accounts</div>
      <div class="s"><div class="line">Approved by</div>${esc(v.approved_by || v.posted_by || "—")}</div>
      <div class="s"><div class="line">Receiver's signature</div>&nbsp;</div>
    </div>
    <div class="stamp">Posted by ${esc(v.posted_by || "—")} on ${esc(v.posted_at || v.created_at || "")}</div>`;
  return docShell({
    title: `${v.kind} Voucher`, docMeta: [v.voucher_no, `Date: ${v.date}`], bodyHtml: body, school,
    verifyUrl: v.verify_token ? `https://schoolerp.space-z.ai/verify/voucher/${v.verify_token}` : null,
    verifyLabel: "Scan to verify this voucher",
    footerNote: `Voucher ${v.voucher_no} · ${copy} copy · ${school.name}`,
  });
}

function sendDocHtml(res, html, filename) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `inline; filename="${filename}.html"`);
  res.send(html);
}

r.get("/api/accounting/v2/vouchers/:id/print", requireAuth(READ), (req, res) => {
  try {
    const copy = req.query.copy === "duplicate" ? "Duplicate" : "Original";
    const html = voucherDocHtml(+req.params.id, copy);
    run("UPDATE vouchers SET print_count=COALESCE(print_count,0)+1 WHERE id=?", [+req.params.id]);
    auditAcc(req, "VOUCHER_PRINTED", "accounting_v2", req.params.id, { copy });
    sendDocHtml(res, html, `voucher-${req.params.id}`);
  } catch (e) { res.status(400).json(fail(e.message)); }
});

r.get("/api/accounting/v2/trial-balance/print", requireAuth(READ), (req, res) => {
  const { as_of = "", from = "", to = "", include_zero = "0" } = req.query;
  const end = as_of || to || todayLocal();
  const start = from || null;
  const opening = Q(`SELECT c.code, c.name, c.type, COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr
    FROM chart_of_accounts c LEFT JOIN voucher_lines vl ON vl.account_id=c.id
    LEFT JOIN vouchers v ON v.id=vl.voucher_id AND v.status IN ('posted','reversed') AND v.date<=?
    GROUP BY c.id HAVING dr>0 OR cr>0 ORDER BY c.code`, end);
  const period = start ? Q(`SELECT c.id, COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr
    FROM chart_of_accounts c LEFT JOIN voucher_lines vl ON vl.account_id=c.id
    LEFT JOIN vouchers v ON v.id=vl.voucher_id AND v.status IN ('posted','reversed') AND v.date>=? AND v.date<=?
    GROUP BY c.id`, start, end) : [];
  const pmap = new Map(period.map((x) => [x.id, x]));
  const SECTIONS = { Asset: "Assets", Liability: "Liabilities", Equity: "Funds & Equity", Income: "Income", Expense: "Expenses" };
  let rows = opening.map((o) => {
    const p = pmap.get(o.id) || { dr: 0, cr: 0 };
    return { code: o.code, name: o.name, type: o.type,
      od: o.dr > o.cr ? r2(o.dr - o.cr) : 0, oc: o.cr > o.dr ? r2(o.cr - o.dr) : 0,
      pd: r2(p.dr), pc: r2(p.cr), cd: r2(Math.max(0, o.dr - o.cr)), cc: r2(Math.max(0, o.cr - o.dr)) };
  });
  if (include_zero !== "1") rows = rows.filter((x) => x.od + x.oc + x.pd + x.pc > 0);
  const T = rows.reduce((a, x) => ({ od: a.od + x.od, oc: a.oc + x.oc, pd: a.pd + x.pd, pc: a.pc + x.pc, cd: a.cd + x.cd, cc: a.cc + x.cc }),
    { od: 0, oc: 0, pd: 0, pc: 0, cd: 0, cc: 0 });
  const balanced = Math.abs(T.cd - T.cc) < 0.01;
  const school = schoolMeta();
  const fmt = (n) => n ? n.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "";
  const body = `
    <h2 class="dt">Trial Balance</h2>
    <div class="dsub">${start ? `Period ${start} to ${end}` : `As at ${end}`} · Basis: accrual · Campus: All</div>
    ${Object.entries(SECTIONS).map(([type, label]) => {
      const sec = rows.filter((x) => x.type === type);
      if (!sec.length) return "";
      const st = sec.reduce((a, x) => ({ od: a.od + x.od, oc: a.oc + x.oc, pd: a.pd + x.pd, pc: a.pc + x.pc, cd: a.cd + x.cd, cc: a.cc + x.cc }), { od: 0, oc: 0, pd: 0, pc: 0, cd: 0, cc: 0 });
      return `<table class="doc" style="margin-top:12px">
        <thead><tr><th colspan="2">${label}</th><th class="r">Opening Dr</th><th class="r">Opening Cr</th><th class="r">Period Dr</th><th class="r">Period Cr</th><th class="r">Closing Dr</th><th class="r">Closing Cr</th></tr></thead>
        <tbody>${sec.map((x) => `<tr><td style="width:7%">${esc(x.code)}</td><td>${esc(x.name)}</td>
          <td class="r">${fmt(x.od)}</td><td class="r">${fmt(x.oc)}</td><td class="r">${fmt(x.pd)}</td><td class="r">${fmt(x.pc)}</td><td class="r">${fmt(x.cd)}</td><td class="r">${fmt(x.cc)}</td></tr>`).join("")}
        <tr class="tot"><td></td><td>Total — ${label}</td><td class="r">${fmt(st.od)}</td><td class="r">${fmt(st.oc)}</td><td class="r">${fmt(st.pd)}</td><td class="r">${fmt(st.pc)}</td><td class="r">${fmt(st.cd)}</td><td class="r">${fmt(st.cc)}</td></tr></tbody>
      </table>`;
    }).join("")}
    <table class="doc" style="margin-top:12px"><tbody>
      <tr class="tot"><td></td><td>GRAND TOTAL</td><td class="r">${fmt(T.od)}</td><td class="r">${fmt(T.oc)}</td><td class="r">${fmt(T.pd)}</td><td class="r">${fmt(T.pc)}</td><td class="r">${fmt(T.cd)}</td><td class="r">${fmt(T.cc)}</td></tr>
    </tbody></table>
    <div class="chips" style="margin-top:10px"><span class="chip">${balanced ? "BALANCED — Dr = Cr" : `OUT OF BALANCE BY ₹${r2(Math.abs(T.cd - T.cc)).toLocaleString("en-IN")}`}</span></div>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Audit</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: "Trial Balance", docMeta: [`As at ${end}`], bodyHtml: body, school,
    footerNote: `Trial Balance as at ${end} · derived from the general ledger` }), "trial-balance");
});

r.get("/api/accounting/v2/accounts/:id/print", requireAuth(READ), (req, res) => {
  const acc = accRow(+req.params.id);
  if (!acc) return res.status(404).json(fail("Account not found"));
  const bal = Q1(`SELECT COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr FROM voucher_lines vl
    JOIN vouchers v ON v.id=vl.voucher_id WHERE vl.account_id=? AND v.status IN ('posted','reversed')`, [acc.id]);
  let run_ = 0;
  const rows = Q(`SELECT v.voucher_no, v.kind, v.date, v.narration, v.source_module, p.display_name party, vl.debit, vl.credit
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id LEFT JOIN parties p ON p.id=vl.party_id
    WHERE vl.account_id=? AND v.status IN ('posted','reversed') ORDER BY v.date, v.id LIMIT 400`, [acc.id])
    .map((x) => { run_ = r2(run_ + x.debit - x.credit); return { ...x, bal: run_ }; });
  const fmt = (n) => n ? n.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "";
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Account Information &amp; Ledger Statement</h2>
    <div class="dsub">${esc(acc.code)} · ${esc(acc.name)}</div>
    <table class="kv">
      <tr><td class="k">Account type</td><td class="v">${esc(acc.type)}${acc.is_bank ? " · Bank" : ""}${acc.is_cash ? " · Cash" : ""}${acc.is_control ? " · Control (sub-ledger)" : ""}</td>
          <td class="k">Status</td><td class="v">${acc.locked ? "Inactive / locked" : "Active"}</td></tr>
      <tr><td class="k">Party required</td><td class="v">${acc.party_required ? "Yes" : "No"}</td><td class="k">Budget category</td><td class="v">${esc(acc.budget_category || "—")}</td></tr>
      <tr><td class="k">Period debit</td><td class="v">${fmt(r2(bal.dr))}</td><td class="k">Period credit</td><td class="v">${fmt(r2(bal.cr))}</td></tr>
      <tr><td class="k">Closing balance</td><td class="v">${run_ >= 0 ? "Dr " + fmt(run_) : "Cr " + fmt(-run_)}</td><td class="k">Vouchers</td><td class="v">${rows.length}</td></tr>
    </table>
    <table class="doc" style="margin-top:10px">
      <thead><tr><th>Date</th><th>Voucher</th><th>Party</th><th>Narration</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th><th>Source</th></tr></thead>
      <tbody>${rows.map((x) => `<tr><td>${esc(x.date)}</td><td>${esc(x.voucher_no)}</td><td>${esc(x.party || "")}</td><td>${esc(x.narration)}</td>
        <td class="r">${fmt(x.debit)}</td><td class="r">${fmt(x.credit)}</td><td class="r">${x.bal >= 0 ? fmt(x.bal) + " Dr" : fmt(-x.bal) + " Cr"}</td><td>${esc(x.source_module)}</td></tr>`).join("") || `<tr><td colspan="8" style="text-align:center;color:#5B6B8C">No postings yet</td></tr>`}</tbody>
    </table>`;
  sendDocHtml(res, docShell({ title: "Account Statement", docMeta: [`${acc.code} ${acc.name}`], bodyHtml: body, school,
    footerNote: `Account Information and Ledger Statement · ${acc.code} ${acc.name}` }), `account-${acc.code}`);
});

r.get("/api/accounting/v2/parties/:id/statement/print", requireAuth(READ), (req, res) => {
  const { from = "", to = "" } = req.query;
  const p = Q1("SELECT * FROM parties WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Party not found"));
  const where = ["vl.party_id=?", "v.status IN ('posted','reversed')"], params = [+req.params.id];
  if (from) { where.push("v.date>=?"); params.push(from); }
  if (to) { where.push("v.date<=?"); params.push(to); }
  const before = Q1(`SELECT COALESCE(SUM(vl.debit-vl.credit),0) b FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.party_id=? AND v.status IN ('posted','reversed') ${from ? "AND v.date<?" : ""}`, ...[+req.params.id, ...(from ? [from] : [])]).b;
  const rows = Q(`SELECT v.voucher_no, v.kind, v.date, v.narration, v.source_module, vl.debit, vl.credit
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id WHERE ${where.join(" AND ")} ORDER BY v.date, v.id`, ...params);
  let run_ = before;
  const withBal = rows.map((x) => { run_ = r2(run_ + x.debit - x.credit); return { ...x, bal: run_ }; });
  const fmt = (n) => n ? n.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "";
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Account Statement</h2>
    <div class="dsub">${esc(p.display_name)} · ${esc(p.party_type)} · ${from ? `${from} to ${to || todayLocal()}` : `Up to ${to || todayLocal()}`}</div>
    <table class="kv"><tr><td class="k">Party</td><td class="v">${esc(p.display_name)}</td><td class="k">Party type</td><td class="v">${esc(p.party_type)}</td></tr>
      <tr><td class="k">Opening balance</td><td class="v">${before >= 0 ? "Dr " + fmt(before) : "Cr " + fmt(-before)}</td><td class="k">Closing balance</td><td class="v">${run_ >= 0 ? "Dr " + fmt(run_) : "Cr " + fmt(-run_)}</td></tr></table>
    <table class="doc" style="margin-top:10px">
      <thead><tr><th>Date</th><th>Voucher</th><th>Narration</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th><th>Source</th></tr></thead>
      <tbody>${withBal.map((x) => `<tr><td>${esc(x.date)}</td><td>${esc(x.voucher_no)}</td><td>${esc(x.narration)}</td>
        <td class="r">${fmt(x.debit)}</td><td class="r">${fmt(x.credit)}</td><td class="r">${x.bal >= 0 ? fmt(x.bal) + " Dr" : fmt(-x.bal) + " Cr"}</td><td>${esc(x.source_module)}</td></tr>`).join("") || `<tr><td colspan="7" style="text-align:center;color:#5B6B8C">No entries in this period</td></tr>`}</tbody>
    </table>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Audit</div><div class="s"><div class="line">Party signature</div>&nbsp;</div></div>`;
  sendDocHtml(res, docShell({ title: "Party Statement", docMeta: [p.display_name], bodyHtml: body, school,
    footerNote: `Account Statement · ${p.display_name}` }), `party-statement-${p.id}`);
});

r.get("/api/accounting/v2/daybook/print", requireAuth(READ), (req, res) => {
  const { from = "", to = "", account_id = "" } = req.query;
  const where = ["v.status IN ('posted','reversed')"], params = [];
  if (from) { where.push("v.date>=?"); params.push(from); }
  if (to) { where.push("v.date<=?"); params.push(to); }
  if (account_id) { where.push("vl.account_id=?"); params.push(+account_id); }
  const rows = Q(`SELECT v.voucher_no, v.kind, v.date, v.narration, v.source_module, p.display_name party,
      vl.debit, vl.credit, c.code account_code, c.name account_name
    FROM vouchers v JOIN voucher_lines vl ON vl.voucher_id=v.id JOIN chart_of_accounts c ON c.id=vl.account_id
    LEFT JOIN parties p ON p.id=vl.party_id
    WHERE ${where.join(" AND ")} ORDER BY v.date, v.id, vl.id LIMIT 500`, ...params);
  const fmt = (n) => n ? n.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "";
  const td = r2(rows.reduce((s, x) => s + x.debit, 0)), tc = r2(rows.reduce((s, x) => s + x.credit, 0));
  const school = schoolMeta();
  const acc = account_id ? accRow(+account_id) : null;
  const body = `
    <h2 class="dt">${acc ? `${esc(acc.code)} — Ledger / ${esc(acc.name)}` : "Day Book"}</h2>
    <div class="dsub">${from || "Beginning"} to ${to || todayLocal()} · all posted vouchers${acc ? ` on account ${acc.code}` : ""}</div>
    <table class="doc">
      <thead><tr><th>Date</th><th>Voucher</th><th>Account</th><th>Party</th><th>Narration</th><th class="r">Debit</th><th class="r">Credit</th><th>Source</th></tr></thead>
      <tbody>${rows.map((x) => `<tr><td>${esc(x.date)}</td><td>${esc(x.voucher_no)}</td><td>${esc(x.account_code)} ${esc(x.account_name)}</td><td>${esc(x.party || "")}</td><td>${esc(x.narration)}</td>
        <td class="r">${fmt(x.debit)}</td><td class="r">${fmt(x.credit)}</td><td>${esc(x.source_module)}</td></tr>`).join("")}
        <tr class="tot"><td colspan="5">Total</td><td class="r">${fmt(td)}</td><td class="r">${fmt(tc)}</td><td></td></tr></tbody>
    </table>
    <div class="chips" style="margin-top:8px"><span class="chip">${Math.abs(td - tc) < 0.01 ? "BALANCED" : "OUT OF BALANCE"}</span></div>`;
  sendDocHtml(res, docShell({ title: acc ? "Ledger Statement" : "Day Book", docMeta: [`${from || "…"} → ${to || todayLocal()}`], bodyHtml: body, school,
    footerNote: `${acc ? "Ledger" : "Day Book"} · derived from posted vouchers only` }), "daybook");
});

r.get("/api/accounting/v2/bank/brs/print", requireAuth(READ), (req, res) => {
  const { bank_account_id = "", from = "", to = "" } = req.query;
  const bank = bank_account_id ? Q1("SELECT * FROM bank_accounts WHERE id=?", [+bank_account_id])
    : Q1("SELECT * FROM bank_accounts WHERE bank_name!='Cash in Hand' LIMIT 1");
  if (!bank) return res.status(404).json(fail("No bank account configured"));
  const end = to || todayLocal();
  const lines = Q(`SELECT * FROM bank_statement_lines WHERE bank_account_id=? ${from ? "AND line_date>=?" : ""} AND line_date<=? ORDER BY line_date`,
    ...[bank.id, ...(from ? [from] : []), end]);
  const book = Q1(`SELECT COALESCE(SUM(vl.debit-vl.credit),0) b FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id=? AND v.status='posted' AND v.date<=?`, [bank.account_id, end]).b;
  const unmatched = lines.filter((x) => x.status === "unmatched");
  const outCheques = unmatched.filter((x) => x.direction === "debit");
  const inTransit = unmatched.filter((x) => x.direction === "credit");
  const stmtBal = lines.length ? lines[lines.length - 1].balance_after : 0;
  const fmt = (n) => Math.abs(r2(n)).toLocaleString("en-IN", { minimumFractionDigits: 2 });
  const school = schoolMeta();
  const recon = r2(stmtBal - outCheques.reduce((a, x) => a + x.amount, 0) + inTransit.reduce((a, x) => a + x.amount, 0));
  const body = `
    <h2 class="dt">Bank Reconciliation Statement</h2>
    <div class="dsub">${esc(bank.bank_name)} · A/c ${esc(bank.account_no_masked)} · ${esc(bank.branch)} · period ${from || "…"} to ${end}</div>
    <table class="doc" style="margin-top:8px"><tbody>
      <tr><td colspan="3" style="font-weight:700">Balance as per bank statement (${end})</td><td class="r">${fmt(stmtBal)}</td></tr>
      <tr><td colspan="3">Less: cheques / payments issued but not yet presented (${outCheques.length})</td><td class="r" style="color:#C93A32">− ${fmt(outCheques.reduce((a, x) => a + x.amount, 0))}</td></tr>
      <tr><td colspan="3">Add: credits in transit / deposits not yet credited (${inTransit.length})</td><td class="r">+ ${fmt(inTransit.reduce((a, x) => a + x.amount, 0))}</td></tr>
      <tr class="tot"><td colspan="3">Reconciled balance</td><td class="r">${fmt(recon)}</td></tr>
      <tr><td colspan="3" style="font-weight:700">Balance as per books (ledger ${esc(bank.account_no_masked)})</td><td class="r">${fmt(book)}</td></tr>
      <tr class="tot"><td colspan="3">Difference (must be nil)</td><td class="r">${fmt(recon - book)}</td></tr>
    </tbody></table>
    <table class="doc" style="margin-top:14px">
      <thead><tr><th colspan="4">Unmatched items with ageing</th></tr>
      <tr><th>Date</th><th>Narration</th><th>Reference</th><th class="r">Amount (₹)</th></tr></thead>
      <tbody>${unmatched.map((x) => `<tr><td>${esc(x.line_date)}</td><td>${esc(x.narration)}</td><td>${esc(x.reference || "—")}</td>
        <td class="r">${x.direction === "credit" ? "+" : "−"} ${fmt(x.amount)}</td></tr>`).join("") || `<tr><td colspan="4" style="text-align:center;color:#5B6B8C">Everything reconciled</td></tr>`}</tbody>
    </table>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Audit</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: "Bank Reconciliation", docMeta: [bank.bank_name + " " + bank.account_no_masked, `As at ${end}`], bodyHtml: body, school,
    footerNote: `BRS · ${bank.bank_name} ${bank.account_no_masked} · reconciled items are locked` }), "brs");
});

r.get("/api/accounting/v2/scholarships/register/print", requireAuth(READ), (req, res) => {
  const awards = Q(`SELECT a.*, s.first_name || ' ' || s.last_name student, s.admission_no, sp.name programme, sp.coverage_percent, v.voucher_no
    FROM scholarship_awards a JOIN students s ON s.id=a.student_id JOIN scholarships sp ON sp.id=a.programme_id
    LEFT JOIN vouchers v ON v.id=a.voucher_id ORDER BY a.id DESC LIMIT 200`);
  const progs = Q(`SELECT s.name, s.kind, s.coverage_percent, s.budget,
      (SELECT COALESCE(SUM(a.value),0) FROM scholarship_awards a JOIN vouchers v ON v.id=a.voucher_id WHERE a.programme_id=s.id AND a.status='approved' AND v.status IN ('posted','reversed')) disbursed
    FROM scholarships s ORDER BY s.budget DESC`);
  const fmt = (n) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 });
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Scholarship Award Register</h2>
    <div class="dsub">Programmes, budget vs disbursed and every award with its voucher</div>
    <table class="doc" style="margin-top:6px">
      <thead><tr><th>Programme</th><th>Kind</th><th class="r">Coverage</th><th class="r">Budget (₹)</th><th class="r">Disbursed (₹)</th><th class="r">Utilisation</th></tr></thead>
      <tbody>${progs.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.kind)}</td><td class="r">${p.coverage_percent}%</td>
        <td class="r">${fmt(p.budget)}</td><td class="r">${fmt(p.disbursed)}</td><td class="r">${p.budget ? Math.round(p.disbursed * 100 / p.budget) : 0}%</td></tr>`).join("")}</tbody>
    </table>
    <table class="doc" style="margin-top:14px">
      <thead><tr><th>Award</th><th>Student</th><th>Admission no</th><th>Programme</th><th class="r">Value (₹)</th><th>Voucher</th><th>Approved by</th></tr></thead>
      <tbody>${awards.map((a) => `<tr><td>${esc(a.award_no)}</td><td>${esc(a.student)}</td><td>${esc(a.admission_no)}</td><td>${esc(a.programme)}</td>
        <td class="r">${fmt(a.value)}</td><td>${esc(a.voucher_no || "—")}</td><td>${esc(a.approver)}</td></tr>`).join("") || `<tr><td colspan="7" style="text-align:center;color:#5B6B8C">No awards yet</td></tr>`}</tbody>
    </table>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Committee</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: "Award Register", docMeta: ["Scholarships & Grants"], bodyHtml: body, school,
    footerNote: "Scholarship Award Register · disbursed values derived from posted vouchers" }), "scholarship-register");
});

r.get("/api/accounting/v2/scholarships/award/:id/letter/print", requireAuth(READ), (req, res) => {
  const a = Q1(`SELECT a.*, s.first_name || ' ' || s.last_name student, s.admission_no, sp.name programme, sp.coverage_percent, v.voucher_no
    FROM scholarship_awards a JOIN students s ON s.id=a.student_id JOIN scholarships sp ON sp.id=a.programme_id
    LEFT JOIN vouchers v ON v.id=a.voucher_id WHERE a.id=?`, [req.params.id]);
  if (!a) return res.status(404).json(fail("Award not found"));
  const school = schoolMeta();
  const g = Q1(`SELECT g.full_name FROM guardians g JOIN students s ON s.guardian_id=g.id WHERE s.id=?`, [a.student_id]);
  const body = `
    <h2 class="dt">Scholarship Award Letter</h2>
    <div class="dsub">${esc(a.programme)} · ${esc(a.effective_period || school.session)}</div>
    <div style="font-size:11.5px; line-height:1.8; margin-top:18px">
      <p>Date: ${esc(todayLocal())}</p>
      <p><b>To</b><br/>${esc(g?.full_name || "Parent / Guardian")}<br/>Guardian of <b>${esc(a.student)}</b> (${esc(a.admission_no)})<br/>${esc(school.name)}</p>
      <p>Dear ${esc(g?.full_name || "Parent / Guardian")},</p>
      <p>We are pleased to inform you that <b>${esc(a.student)}</b> has been awarded the <b>${esc(a.programme)}</b>
      (${a.coverage_percent}% coverage of applicable fee heads) for ${esc(a.effective_period || school.session)}.</p>
      <p>The award value of <b>${inr(a.value)}</b> (${esc(amountInWords(a.value))}) has been applied to the student fee account
      through voucher <b>${esc(a.voucher_no || "—")}</b> and will be reflected in the next fee statement. Award reference: <b>${esc(a.award_no)}</b>.</p>
      <p>This award continues subject to the programme's academic and conduct criteria. Please contact the school office for any clarification.</p>
      <p>With warm regards,</p>
    </div>
    <div class="sign"><div class="s"><div class="line">Principal</div>${esc(school.name)}</div><div class="s"><div class="line">Scholarship Committee</div>&nbsp;</div><div class="s"><div class="line">Accounts</div>&nbsp;</div></div>`;
  sendDocHtml(res, docShell({ title: "Award Letter", docMeta: [a.programme, a.award_no], bodyHtml: body, school,
    verifyUrl: null, footerNote: `Award letter ${a.award_no} · ${a.programme}` }), `award-letter-${a.id}`);
});

/* ============================ public verification (QR target) ============================ */
r.get("/api/accounting/v2/verify/:token", (req, res) => {
  const v = Q1("SELECT id, voucher_no, kind, date, amount, status, party_id, posted_by, posted_at, verify_token FROM vouchers WHERE verify_token=?", [req.params.token]);
  if (!v) return res.status(404).json(fail("Invalid verification code"));
  const p = v.party_id ? Q1("SELECT display_name FROM parties WHERE id=?", [v.party_id]) : null;
  res.json(ok({
    valid: true, voucher_no: v.voucher_no, date: v.date, kind: v.kind,
    amount: r2(v.amount), status: v.status, posted_by: v.posted_by, posted_at: v.posted_at,
    party_initials: p ? p.display_name.split(/\s+/).map((w) => w[0]).join("").slice(0, 3) : null,
    note: "Issued by Silver Oak High School. This page confirms the voucher exists and is posted; full details are available to authorised users only.",
  }));
});

/* ============================ §6/§9 additions: tax registers, recurring vouchers,
   migration wizard — all gated on the accounting_v2 feature flag (V15) ============================ */
const v2FlagGate = (req, res, next) => ((getSetting("flag.accounting_v2") ?? "1") !== "0"
  ? next()
  : res.status(404).json(fail("The accounting_v2 module is switched off by feature flag — enable it from Suite ▸ Module flags.")));

function taxRegisterData(kind) {
  if (kind === "gst-input") {
    const rows = Q(`SELECT b.bill_no, b.bill_date, b.amount, b.gst, p.display_name vendor, p.gstin
      FROM store_bills b LEFT JOIN parties p ON p.id=b.vendor_party_id
      WHERE b.status='approved' AND COALESCE(b.gst,0) > 0 ORDER BY b.bill_date DESC`);
    const gst1350 = r2(Q1(`SELECT COALESCE(SUM(vl.debit - vl.credit),0) v FROM voucher_lines vl
      JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
      WHERE a.code='1350' AND v.status IN ('posted','reversed')`).v);
    const total = r2(rows.reduce((s, b) => s + (b.gst || 0), 0));
    return { kind, title: "GST Input Register", subtitle: "Input tax on approved vendor bills (§9)",
      columns: ["Bill", "Date", "Vendor", "GSTIN", "Taxable (₹)", "GST (₹)"],
      rows: rows.map((b) => [b.bill_no, dmy(b.bill_date), b.vendor || "—", b.gstin || "—", fmt(b.amount), fmt(b.gst)]),
      totals: ["Total", "", "", "", fmt(r2(rows.reduce((s, b) => s + b.amount, 0))), fmt(total)],
      raw_total: total,
      note: `Ledger account 1350 (GST input recoverable) carries ${inr(gst1350)}; bills above list the input credit claimed at source. Rates and set-off rules are configuration — confirm with the CA.` };
  }
  if (kind === "gst-output") {
    const rows = Q(`SELECT v.voucher_no, v.date, v.source_module, vl.credit, p.display_name party
      FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id
      JOIN vouchers v ON v.id=vl.voucher_id LEFT JOIN parties p ON p.id=v.party_id
      WHERE a.code='2300' AND vl.credit > 0 AND v.status IN ('posted','reversed')
      ORDER BY v.date DESC LIMIT 100`);
    const total = r2(rows.reduce((s, x) => s + x.credit, 0));
    return { kind, title: "GST Output Register", subtitle: "Output tax credited to GST Payable (2300), by source module",
      columns: ["Voucher", "Date", "Source module", "Party", "GST (₹)"],
      rows: rows.map((x) => [x.voucher_no, dmy(x.date), x.source_module || "manual", x.party || "—", fmt(x.credit)]),
      totals: ["Total", "", "", "", fmt(total)],
      raw_total: total,
      note: "Every module that charges output tax lands here through the posting engine — the register and the module reports read the same ledger." };
  }
  /* tds — honest empty register until the school confirms codes with the CA (§9 [VERIFY]) */
  return { kind, title: "TDS Register", subtitle: "Tax deducted at source on payments",
    columns: ["Payment", "Date", "Party", "Section", "TDS (₹)"],
    rows: [], totals: null, raw_total: 0,
    note: "TDS sections and rates are statutory configuration — record them in Settings once the school's CA confirms the applicable sections (§9: tax rules are configuration to be confirmed). The register then fills from voucher lines carrying the TDS account." };
}
r.get("/api/accounting/v2/tax-register", v2FlagGate, requireAuth(READ), (req, res) => {
  const kind = clean(req.query.type) || "gst-input";
  if (!["gst-input", "gst-output", "tds"].includes(kind)) return res.status(400).json(fail("type must be gst-input, gst-output or tds"));
  const d = taxRegisterData(kind);
  const input = kind === "gst-input" ? d : taxRegisterData("gst-input");
  const output = kind === "gst-output" ? d : taxRegisterData("gst-output");
  res.json(ok({ ...d, summary: { gst_input: input.raw_total, gst_output: output.raw_total, net_payable: r2(output.raw_total - input.raw_total) } }));
});
r.get("/api/accounting/v2/tax-register/print", v2FlagGate, requireAuth(READ), (req, res) => {
  const kind = clean(req.query.type) || "gst-input";
  if (!["gst-input", "gst-output", "tds"].includes(kind)) return res.status(400).json(fail("type must be gst-input, gst-output or tds"));
  const d = taxRegisterData(kind);
  const school = schoolMeta();
  const body = `
    <h2 class="dt">${esc(d.title)}</h2>
    <div class="dsub">${esc(d.subtitle)} · generated ${dmy(todayLocal())}</div>
    <table class="doc" style="margin-top:8px">
      <thead><tr>${d.columns.map((c, i) => `<th class="${i > 0 ? "r" : ""}">${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${d.rows.map((row) => `<tr>${row.map((cell, i) => `<td class="${i > 0 ? "r" : ""}">${esc(String(cell ?? "—"))}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${d.columns.length}" style="text-align:center;color:#5B6B8C">No entries — see note below</td></tr>`}</tbody>
      ${d.totals ? `<tfoot><tr class="tot">${d.totals.map((cell, i) => `<td class="${i > 0 ? "r" : ""}">${esc(String(cell ?? ""))}</td>`).join("")}</tr></tfoot>` : ""}
    </table>
    <p style="font-size:9.5px;color:#5B6B8C;line-height:1.6">${esc(d.note)}</p>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Finance Head</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: d.title, docMeta: ["Accounting v2", "Tax registers"], bodyHtml: body, school, verifyUrl: null,
    footerNote: "Statutory presentation is confirmed with the school's chartered accountant before filing." }), `tax-register-${kind}`);
});

/* ---- recurring vouchers (§9): schedule, run (post below the band, auto-draft for approval above) ---- */
r.get("/api/accounting/v2/recurring", v2FlagGate, requireAuth(READ), (req, res) => {
  const rows = Q(`SELECT rc.*, p.display_name party, da.code dr_code, da.name dr_name, ca.code cr_code, ca.name cr_name
    FROM voucher_recurring rc LEFT JOIN parties p ON p.id=rc.party_id
    JOIN chart_of_accounts da ON da.id=rc.debit_account_id JOIN chart_of_accounts ca ON ca.id=rc.credit_account_id
    ORDER BY rc.id`);
  res.json(ok({ rows, policy_note: "Runs up to ₹5,000.00 post immediately; above that the run auto-drafts an approval — the voucher posts when the approver decides (§10)." }));
});
r.post("/api/accounting/v2/recurring", v2FlagGate, requireAuth(ACC_WRITE), (req, res) => {
  const b = req.body || {};
  if (!clean(b.name)) return res.status(400).json(fail("Name is required"));
  const dr = Q1("SELECT * FROM chart_of_accounts WHERE id=?", [Number(b.debit_account_id)]);
  const cr = Q1("SELECT * FROM chart_of_accounts WHERE id=?", [Number(b.credit_account_id)]);
  if (!dr || !cr) return res.status(400).json(fail("Pick both accounts"));
  if (dr.id === cr.id) return res.status(400).json(fail("Debit and credit accounts must differ"));
  if (!(Number(b.amount) > 0)) return res.status(400).json(fail("Amount must be greater than zero"));
  const ins = run(`INSERT INTO voucher_recurring (name, kind, party_id, debit_account_id, credit_account_id, amount, narration, schedule, next_due, status, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [clean(b.name), "Payment", b.party_id || null, dr.id, cr.id, r2(Number(b.amount)), clean(b.narration) || clean(b.name), clean(b.schedule) || "monthly",
      b.next_due || todayLocal(), "active", req.user.name, nowLocal()]);
  auditAcc(req, "RECURRING_CREATED", "voucher_recurring", Number(ins.lastInsertRowid), { name: clean(b.name), amount: r2(Number(b.amount)) });
  res.json(ok({ id: Number(ins.lastInsertRowid), label: clean(b.name) }));
});
/* post one cycle of a recurring schedule — shared with the approvals inbox (suiteCore) */
export function postRecurringVoucher(recId, actor) {
  const rc = Q1("SELECT * FROM voucher_recurring WHERE id=?", [recId]);
  if (!rc) throw new Error("Recurring schedule not found");
  if (rc.status !== "active") throw new Error(`Schedule is ${rc.status}`);
  const date = todayLocal();
  const v = postVoucherTx({
    kind: rc.kind || "Payment", date, narration: `${rc.narration || rc.name} — recurring ${rc.schedule} cycle`,
    lines: [
      { account_id: rc.debit_account_id, debit: rc.amount, credit: 0 },
      { account_id: rc.credit_account_id, debit: 0, credit: rc.amount },
    ],
    party_id: rc.party_id || null, mode: "Bank", bank_ref: `RECUR-${rc.id}`,
    source_module: "Recurring schedule", source_id: `rec-${rc.id}-${date}`, prepared_by: actor, posted_by: actor, campus: "HQ",
  });
  const next = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  run("UPDATE voucher_recurring SET last_run=?, last_voucher_no=?, next_due=? WHERE id=?", [date, v.voucher_no, next, rc.id]);
  return v;
}
r.post("/api/accounting/v2/recurring/:id/run", v2FlagGate, requireAuth(ACC_WRITE), (req, res) => {
  const rc = Q1("SELECT * FROM voucher_recurring WHERE id=?", [req.params.id]);
  if (!rc) return res.status(404).json(fail("Recurring schedule not found"));
  if (rc.status !== "active") return res.status(400).json(fail(`Schedule is ${rc.status}`));
  const OPEN_BAND = 5000; /* default policy band (§10) — configurable via settings in a later wave */
  if (rc.amount > OPEN_BAND) {
    if (rc.last_approval_id) {
      const ap = Q1("SELECT * FROM suite_approvals WHERE id=?", [rc.last_approval_id]);
      if (ap && ap.status === "pending") return res.status(400).json(fail(`Already drafted for approval — decide it from the Control Tower approvals inbox (request #${ap.id})`));
    }
    const ap = Q1("SELECT id FROM suite_approvals ORDER BY id DESC LIMIT 1");
    run(`INSERT INTO suite_approvals (module, entity, entity_id, title, amount, requested_by, requested_at, status, sla_due)
      VALUES (?,?,?,?,?,?,?,?,?)`,
      ["Accounting", "voucher_recurring", String(rc.id), `Recurring run — ${rc.name} ${inr(rc.amount)}`, rc.amount, req.user.name, nowLocal(), "pending", `${todayLocal()} 23:59:00`]);
    const approvalId = Number(Q1("SELECT id FROM suite_approvals ORDER BY id DESC LIMIT 1").id);
    run("UPDATE voucher_recurring SET last_approval_id=? WHERE id=?", [approvalId, rc.id]);
    auditAcc(req, "RECURRING_DRAFTED_FOR_APPROVAL", "voucher_recurring", rc.id, { approval_id: approvalId, amount: rc.amount });
    return res.json(ok({ drafted: true, approval_id: approvalId,
      note: `Above the ${inr(OPEN_BAND)} band — auto-drafted to the approvals inbox. The voucher posts the moment the approver decides (§9 "auto-draft for approval").` }));
  }
  const v = postRecurringVoucher(rc.id, req.user.name);
  auditAcc(req, "RECURRING_RUN", "voucher_recurring", rc.id, { voucher_no: v.voucher_no, amount: rc.amount });
  res.json(ok({ posted: true, voucher_no: v.voucher_no, note: "Posted through the same engine as manual vouchers — Dr = Cr, gapless series, immutable." }));
});
r.post("/api/accounting/v2/recurring/:id/pause", v2FlagGate, requireAuth(ACC_WRITE), (req, res) => {
  const rc = Q1("SELECT * FROM voucher_recurring WHERE id=?", [req.params.id]);
  if (!rc) return res.status(404).json(fail("Recurring schedule not found"));
  const to = rc.status === "active" ? "paused" : "active";
  run("UPDATE voucher_recurring SET status=? WHERE id=?", [to, rc.id]);
  auditAcc(req, to === "active" ? "RECURRING_RESUMED" : "RECURRING_PAUSED", "voucher_recurring", rc.id, { from: rc.status, to });
  res.json(ok({ id: rc.id, status: to }));
});

/* ---- migration wizard (§9): CSV import of chart of accounts + opening balances,
   dry run with validation report, commit posts one Opening Balance voucher, rollback
   reverses the voucher and deactivates the accounts (never deletes — R1/K3) ---- */
const MIG_TEMPLATE = `code,name,type,parent_code,opening_debit,opening_credit
2150,Professional Fees Payable,Liability,2000,0,25000
5450,Examination Fees,Expense,5000,18000,0`;
r.get("/api/accounting/v2/migration/template", v2FlagGate, requireAuth(READ), (req, res) => {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="learnx-opening-balances-template.csv"');
  res.send(MIG_TEMPLATE);
});
function parseMigrationCsv(text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error("Paste the CSV export — nothing to read");
  const head = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const need = ["code", "name", "type", "parent_code", "opening_debit", "opening_credit"];
  for (const h of need) if (!head.includes(h)) throw new Error(`Header must contain: ${need.join(", ")}`);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(",").map((c) => c.trim());
    const row = {};
    head.forEach((h, j) => { row[h] = cells[j] ?? ""; });
    rows.push({ line: i + 1, ...row });
  }
  return rows;
}
function validateMigration(rows) {
  const errors = [], warnings = [];
  const seen = new Set();
  let dr = 0, cr = 0, valid = [];
  const TYPES = ["Asset", "Liability", "Equity", "Income", "Expense"];
  for (const row of rows) {
    if (!/^\d{3,6}$/.test(row.code)) { errors.push(`Line ${row.line}: code "${row.code}" must be 3-6 digits`); continue; }
    if (seen.has(row.code)) { errors.push(`Line ${row.line}: code ${row.code} appears twice in the file`); continue; }
    seen.add(row.code);
    if (Q1("SELECT id FROM chart_of_accounts WHERE code=?", [row.code])) { errors.push(`Line ${row.line}: account ${row.code} already exists in the chart`); continue; }
    if (!row.name) { errors.push(`Line ${row.line}: name is empty`); continue; }
    if (!TYPES.includes(row.type)) { errors.push(`Line ${row.line}: type must be one of ${TYPES.join(", ")}`); continue; }
    const parent = row.parent_code ? Q1("SELECT id, code FROM chart_of_accounts WHERE code=?", [row.parent_code]) : null;
    if (row.parent_code && !parent) { errors.push(`Line ${row.line}: parent account ${row.parent_code} not found`); continue; }
    const d = r2(Number(row.opening_debit) || 0), c = r2(Number(row.opening_credit) || 0);
    if (d < 0 || c < 0) { errors.push(`Line ${row.line}: opening amounts cannot be negative`); continue; }
    if (d && c) { errors.push(`Line ${row.line}: an account cannot open with both debit and credit`); continue; }
    dr += d; cr += c;
    valid.push({ code: row.code, name: row.name, type: row.type, parent_id: parent?.id || null, debit: d, credit: c });
    if (!row.parent_code) warnings.push(`Line ${row.line}: ${row.code} will sit at the top level (no parent given)`);
  }
  if (valid.length && Math.abs(dr - cr) > 0.005) errors.push(`Opening balances do not balance — Dr ${inr(dr)} vs Cr ${inr(cr)} (the wizard posts one balanced Opening Balance voucher)`);
  return { errors, warnings, valid, totals: { debit: r2(dr), credit: r2(cr), balanced: Math.abs(dr - cr) <= 0.005 } };
}
r.post("/api/accounting/v2/migration/dry-run", v2FlagGate, requireAuth(ACC_WRITE), (req, res) => {
  try {
    const rows = parseMigrationCsv(req.body?.csv);
    const v = validateMigration(rows);
    auditAcc(req, "MIGRATION_DRY_RUN", "accounting_v2", 0, { rows: rows.length, errors: v.errors.length });
    res.json(ok({
      rows_read: rows.length, rows_valid: v.valid.length, errors: v.errors, warnings: v.warnings,
      totals: v.totals,
      note: "Dry run only — nothing is written. Fix every error, then commit; commit posts one Opening Balance voucher and can be rolled back.",
    }));
  } catch (e) { return res.status(400).json(fail(e.message)); }
});
r.post("/api/accounting/v2/migration/commit", v2FlagGate, requireAuth(ACC_WRITE), (req, res) => {
  try {
    const rows = parseMigrationCsv(req.body?.csv);
    const v = validateMigration(rows);
    if (v.errors.length) return res.status(400).json(fail(`Fix the ${v.errors.length} error(s) from the dry run first`));
    if (!v.valid.length) return res.status(400).json(fail("Nothing to import"));
    const created = [];
    for (const a of v.valid) {
      const ins = run(`INSERT INTO chart_of_accounts (code, name, type, parent_id, balance, description) VALUES (?,?,?,?,0,?)`,
        [a.code, a.name, a.type, a.parent_id, "Imported by the migration wizard — provenance: school CSV"]);
      created.push(Number(ins.lastInsertRowid));
    }
    /* one balanced Opening Balance voucher carrying the imported accounts (§7B step 10) */
    const lines = [];
    for (let i = 0; i < v.valid.length; i++) {
      const a = v.valid[i];
      if (a.debit) lines.push({ account_id: created[i], debit: a.debit, credit: 0 });
      if (a.credit) lines.push({ account_id: created[i], debit: 0, credit: a.credit });
    }
    let voucher_no = null;
    if (lines.length >= 2) {
      const voucher = postVoucherTx({
        kind: "Journal", date: todayLocal(), narration: "Opening balances — migration wizard import",
        lines, party_id: null, mode: null, bank_ref: null,
        source_module: "migration", source_id: `mig-${todayLocal()}`, prepared_by: req.user.name, posted_by: req.user.name, campus: "HQ",
      });
      voucher_no = voucher.voucher_no;
    }
    auditAcc(req, "MIGRATION_COMMIT", "accounting_v2", 0, { accounts: created.length, voucher_no });
    res.json(ok({ accounts_created: created.length, voucher_no,
      rollback_hint: "Rollback reverses the opening voucher and deactivates the imported accounts (nothing is ever deleted).",
      note: "Imported accounts are marked with their provenance in the description." }));
  } catch (e) { return res.status(400).json(fail(e.message)); }
});
r.post("/api/accounting/v2/migration/rollback", v2FlagGate, requireAuth(ACC_WRITE), (req, res) => {
  try {
    const no = clean(req.body?.voucher_no);
    const v = Q1("SELECT * FROM vouchers WHERE voucher_no=? AND source_module='migration'", [no]);
    if (!v) return res.status(404).json(fail("No migration voucher with that number"));
    if (v.status === "reversed") return res.status(400).json(fail("Already reversed"));
    const lines = Q(`SELECT vl.*, a.code, a.name FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id WHERE vl.voucher_id=?`, [v.id]);
    /* reverse through the same engine (immutable posting, reversal only — R1) */
    const rev = postVoucherTx({
      kind: v.kind, date: todayLocal(), narration: `Rollback of migration opening balances ${v.voucher_no}`,
      lines: lines.map((l) => ({ account_id: l.account_id, debit: l.credit, credit: l.debit })),
      party_id: null, mode: null, bank_ref: null, source_module: "migration", source_id: `mig-rollback-${v.id}`,
      prepared_by: req.user.name, posted_by: req.user.name, reversal_of: v.id, campus: v.campus || "HQ",
    });
    run("UPDATE vouchers SET status='reversed' WHERE id=?", [v.id]);
    /* deactivate = locked flag, exactly like the Chart of Accounts tab (accounts are never deleted) */
    for (const l of lines) run("UPDATE chart_of_accounts SET locked=1, description=COALESCE(description,'') || ' · rolled back' WHERE id=? AND description LIKE '%migration wizard%'", [l.account_id]);
    auditAcc(req, "MIGRATION_ROLLBACK", "accounting_v2", v.id, { voucher_no: v.voucher_no, reversing_voucher: rev.voucher_no });
    res.json(ok({ reversed: true, original: v.voucher_no, reversing_voucher: rev.voucher_no,
      note: "Accounts imported by the wizard are deactivated (kept for the audit trail), never deleted." }));
  } catch (e) { return res.status(400).json(fail(e.message)); }
});

export default r;
