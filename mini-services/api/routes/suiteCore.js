// LearnX Finance & School Operations Suite — Volume 2 (companion modules core).
// Per LearnX_Finance_and_School_Operations_Suite_Volume2.pdf:
//   • Super Admin Control Tower (§4): KPI strip, module tiles with live KPI + alerts,
//     universal approvals inbox, alerts & exceptions, audit stream + Audit Readiness
//     score, Data Health score, Daily Brief, Board Pack, Present mode, View-as-role.
//   • Universal services (§3/§5): one Preview Drawer + print/PDF/share standard and a
//     generated Documentation Pack for EVERY module (Module Standard Kit K1-K10).
//   • One ledger (§2): modules publish events → posting engine → balanced vouchers.
//     Modules never write to the books directly.
//   • Eleven companion modules M1-M11 (§12-§14): Fleet, Store, Assets, Donations,
//     Events, Wallet, Compliance, Vault, Budget Studio, Portals, Master Data.
// Additive only: new tables, new accounts, new posting rules; nothing existing is
// altered. Money events above the approval threshold create approval tasks first.
import { Router } from "express";
import { createHash, randomUUID } from "crypto";
import { all, get, run, ok, fail, requireAuth, getSetting } from "../lib/db.js"; // Q()/Q1() take param ARRAYS
import { docShell, emitPostingEvent, postRecurringVoucher } from "./accountingV2.js";
import { executeWalletRefund } from "./suiteModules.js";

const r = Router();
// V14 (§17/§21): the Auditor role is read-only — every GET in the suite answers,
// every write (WRITE/APPROVE) is refused because "Auditor" is in neither list.
const READ = ["School Admin", "Principal", "Accounts", "Registrar", "HOD", "Teacher", "Transport Manager", "HR Manager", "Auditor"];
const WRITE = ["School Admin", "Principal", "Accounts"];
const APPROVE = ["School Admin", "Principal"];

/* ---------- feature flags (master prompt: one per module, default ON) ----------
   Flags are data in settings (flag.<name>); absent = ON. Flag off = that module's
   routes answer 404 and the UI hides it — "flags off equals the current application"
   (§20 rollout safety / V15 zero regression). */
const SUITE_FLAGS = [
  ["control_tower", "Control Tower"], ["accounting_v2", "Accounting v2"],
  ["doc_platform", "Document Platform"], ["fleet", "Fleet & Fuel"],
  ["store", "Procurement & Store"], ["assets", "Assets & Maintenance"],
  ["donations", "Donations & Alumni"], ["events", "Events & Projects"],
  ["wallet", "Campus Wallet"], ["compliance", "Compliance & Insurance"],
  ["vault", "Document Vault"], ["budget", "Budget Studio"],
  ["portals", "Self-service Portals"], ["master_data", "Master Data Manager"],
];
const flagOn = (name) => (getSetting(`flag.${name}`) ?? "1") !== "0";
const flagOffMsg = (name) => `The ${name} module is switched off by feature flag — enable it from Suite ▸ Module flags.`;
const flagGate = (name) => (req, res, next) => (flagOn(name) ? next() : res.status(404).json(fail(flagOffMsg(name))));
// Path-scoped gates, registered BEFORE every route below so they run first.
// Module keys in URLs use hyphens (master-data); flag keys use underscores.
for (const p of ["fleet", "store", "assets", "donations", "events", "wallet", "compliance", "vault", "budget", "portals", "master-data"])
  r.use(`/api/suite/v2/${p}`, flagGate(p.replace(/-/g, "_")));
for (const p of ["tower", "approvals", "view-as", "explain"])
  r.use(`/api/suite/v2/${p}`, flagGate("control_tower"));
r.use("/api/suite/v2/verify", flagGate("doc_platform"));
/* V12 (§5): the accounting module's generated Documentation Pack / audit / reports
   catalogue lives under the suite platform services — gated on accounting_v2 like
   every other Volume 2 area (V15: flags off = zero regression). */
r.use("/api/suite/v2/accounting", flagGate("accounting_v2"));
// Generic platform services (§3/§5 — report engine, documentation generator, audit)
// are parameterised by :module, so the doc_platform + module flags are checked in-handler.
const platformGate = (req, res) => {
  if (!flagOn("doc_platform")) { res.status(404).json(fail(flagOffMsg("doc_platform"))); return false; }
  const mk = String(req.params.module || "").replace(/-/g, "_");
  if (SUITE_FLAGS.some(([k]) => k === mk) && !flagOn(mk)) { res.status(404).json(fail(flagOffMsg(mk))); return false; }
  return true;
};

/* ---------- helpers (same discipline as accountingV2) ---------- */
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
const Q = (sql, ...params) => all(sql, params);
const Q1 = (sql, ...params) => get(sql, params);
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const pad = (n, w = 4) => String(n).padStart(w, "0");
const clean = (v) => String(v ?? "").trim();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (n) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (iso) => { const d = String(iso || ""); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : (d || "—"); };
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
  const v = Number(n) || 0, w = Math.floor(v), p = Math.round((v - w) * 100);
  return `Rupees ${words(w)}${p ? ` and ${words(p)} Paise` : ""} Only`;
}
function schoolMeta() {
  // Print standard (user request): the school letterhead on every server document
  // (daily brief, board pack, statements…) reads the LIVE school settings — board,
  // affiliation, address, phone, email — never a stale hardcode.
  return {
    name: getSetting("school.name") || "Silver Oak High School",
    code: getSetting("school.code") || "SOHS",
    address: getSetting("school.address") || "12 Silver Oak Avenue, Indiranagar, Bengaluru, Karnataka 560038",
    phone: getSetting("school.phone") || "+91 80 4123 5600",
    email: getSetting("school.email") || "office@silveroakhigh.edu.in",
    affiliation: `Affiliation No. ${getSetting("school.affiliation_no") || "1130457"} · ${getSetting("school.board") || "CBSE"}`,
    principal: getSetting("school.principal") || "Principal",
    session: getSetting("school.session") || "2026-27",
  };
}
/* hash-chained audit — same chain as the rest of the ERP */
function auditSuite(req, action, entity, entityId, detail) {
  try {
    const prev = Q1("SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1")?.hash || null;
    const actor = req?.user?.name || "System";
    const detailStr = detail ? JSON.stringify(detail) : null;
    const id = run(`INSERT INTO audit_events (actor_id, actor, role, action, entity, entity_id, detail, prev_hash, created_at)
      VALUES (?,?,?,?,?,?,?,?,datetime('now'))`, [req?.user?.id ?? null, actor, req?.user?.role ?? "System", action, entity, String(entityId ?? ""), detailStr, prev]).lastInsertRowid;
    const canonical = `${prev}|${actor}|${action}|${entity}|${entityId}|${detailStr || ""}`;
    run("UPDATE audit_events SET hash=? WHERE id=?", [sha256(canonical), id]);
  } catch (e) { console.warn("[suite] audit:", e.message); }
}
function suiteAuditTrail(entity, entityId) {
  return Q(`SELECT actor, role, action, detail, created_at FROM audit_events
    WHERE entity=? AND entity_id=? ORDER BY id DESC LIMIT 50`, entity, String(entityId ?? ""));
}
function verifyTokenFor(docNo) { return sha256(`suite|${docNo}|${randomUUID()}`).slice(0, 32); }
function issueVerifyToken(module, doc) {
  const token = verifyTokenFor(doc.doc_no || String(doc.id));
  run(`INSERT INTO suite_verify_tokens (token, module, doc_no, doc_date, doc_type, amount, status, hash, created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`, [token, module, doc.doc_no || String(doc.id), doc.date || todayLocal(), doc.doc_type || module,
    r2(doc.amount || 0), doc.status || "issued", sha256(JSON.stringify(doc)), nowLocal()]);
  return token;
}
function sendDocHtml(res, html, slug) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (slug) res.setHeader("X-Doc-Slug", slug);
  res.send(html);
}

/* ============================ schema (idempotent, additive) ============================ */
function ensureTable(name, ddl) { run(`CREATE TABLE IF NOT EXISTS ${name} (${ddl})`); }
export function bootSuiteV2() {
  /* ---- V14 (§21): demo Auditor login — the role is read-only by the RBAC lists ---- */
  run(`INSERT OR IGNORE INTO users (name, email, password_hash, role, branch, employee_id, status)
       VALUES ('External Auditor', 'auditor@silveroak.edu.in', ?, 'Auditor', 'All HQ', 'AUD-0001', 'Active')`,
    [sha256("demo123")]);
  /* ---- universal services ---- */
  ensureTable("suite_approvals", `
    id INTEGER PRIMARY KEY, module TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT,
    title TEXT NOT NULL, amount REAL, payload_json TEXT, requested_by TEXT, requested_at TEXT,
    status TEXT DEFAULT 'pending', decided_by TEXT, decided_at TEXT, reason TEXT, sla_due TEXT`);
  ensureTable("suite_alerts", `
    id INTEGER PRIMARY KEY, module TEXT, severity TEXT DEFAULT 'info', title TEXT NOT NULL,
    detail TEXT, link_module TEXT, link_view TEXT, status TEXT DEFAULT 'open', created_at TEXT`);
  ensureTable("suite_verify_tokens", `
    token TEXT PRIMARY KEY, module TEXT, doc_no TEXT, doc_date TEXT, doc_type TEXT,
    amount REAL, status TEXT, hash TEXT, created_at TEXT`);
  /* ---- M1 Fleet ---- */
  ensureTable("fleet_vehicles", `
    id INTEGER PRIMARY KEY, reg_no TEXT UNIQUE, vehicle_type TEXT, seats INTEGER, fuel_type TEXT,
    tank_capacity REAL, odometer REAL, gps_id TEXT, route_id INTEGER, driver_party_id INTEGER,
    campus TEXT DEFAULT 'HQ', status TEXT DEFAULT 'active', purchased_on TEXT, created_by TEXT, created_at TEXT`);
  ensureTable("fleet_fuel_log", `
    id INTEGER PRIMARY KEY, vehicle_id INTEGER NOT NULL, entry_date TEXT NOT NULL, litres REAL, rate REAL,
    amount REAL, odometer REAL, pay_mode TEXT DEFAULT 'direct', bill_no TEXT, vendor_party_id INTEGER,
    source_module TEXT DEFAULT 'manual', source_id TEXT, voucher_no TEXT, flags_json TEXT,
    created_by TEXT, created_at TEXT, status TEXT DEFAULT 'posted'`);
  ensureTable("fleet_service_orders", `
    id INTEGER PRIMARY KEY, order_no TEXT UNIQUE, vehicle_id INTEGER NOT NULL, kind TEXT, vendor_party_id INTEGER,
    service_date TEXT, odometer REAL, cost REAL, notes TEXT, status TEXT DEFAULT 'completed',
    voucher_no TEXT, created_by TEXT, created_at TEXT`);
  ensureTable("fleet_trip_sheets", `
    id INTEGER PRIMARY KEY, sheet_no TEXT UNIQUE, vehicle_id INTEGER NOT NULL, route_id INTEGER, trip_date TEXT,
    trips INTEGER, km_run REAL, students_carried INTEGER, driver_party_id INTEGER, status TEXT DEFAULT 'submitted',
    created_by TEXT, created_at TEXT`);
  /* ---- M2 Store ---- */
  ensureTable("store_items", `
    id INTEGER PRIMARY KEY, sku TEXT UNIQUE, name TEXT NOT NULL, category TEXT, unit TEXT DEFAULT 'nos',
    stock_qty REAL DEFAULT 0, reorder_level REAL, avg_cost REAL DEFAULT 0, department TEXT,
    status TEXT DEFAULT 'active', created_at TEXT`);
  ensureTable("store_indents", `
    id INTEGER PRIMARY KEY, indent_no TEXT UNIQUE, department TEXT NOT NULL, needed_by TEXT, status TEXT DEFAULT 'draft',
    requested_by TEXT, budget_head TEXT, notes TEXT, created_at TEXT, price_memory_json TEXT, lines_json TEXT`);
  ensureTable("store_pos", `
    id INTEGER PRIMARY KEY, po_no TEXT UNIQUE, vendor_party_id INTEGER, indent_id INTEGER, po_date TEXT,
    total REAL DEFAULT 0, gst REAL DEFAULT 0, status TEXT DEFAULT 'draft', approved_by TEXT, approved_at TEXT,
    lines_json TEXT, created_by TEXT, created_at TEXT, cancel_reason TEXT`);
  ensureTable("store_grns", `
    id INTEGER PRIMARY KEY, grn_no TEXT UNIQUE, po_id INTEGER, vendor_party_id INTEGER, grn_date TEXT,
    invoice_no TEXT, total REAL DEFAULT 0, received_by TEXT, status TEXT DEFAULT 'posted',
    voucher_no TEXT, lines_json TEXT, created_at TEXT`);
  ensureTable("store_bills", `
    id INTEGER PRIMARY KEY, bill_no TEXT UNIQUE, vendor_party_id INTEGER, grn_id INTEGER, bill_date TEXT,
    amount REAL, gst REAL DEFAULT 0, status TEXT DEFAULT 'pending', voucher_no TEXT, due_date TEXT, created_at TEXT`);
  ensureTable("store_movements", `
    id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL, move_date TEXT NOT NULL, kind TEXT NOT NULL,
    qty REAL, rate REAL, department TEXT, ref_no TEXT, voucher_no TEXT, created_by TEXT, created_at TEXT`);
  ensureTable("store_stocktakes", `
    id INTEGER PRIMARY KEY, take_no TEXT UNIQUE, take_date TEXT, status TEXT DEFAULT 'open',
    lines_json TEXT, variance_value REAL, created_by TEXT, created_at TEXT`);
  /* §13 M2 — Quotes and comparative statement (three quotes compared per indent) */
  ensureTable("store_quotes", `
    id INTEGER PRIMARY KEY, quote_no TEXT UNIQUE, indent_id INTEGER NOT NULL, vendor_party_id INTEGER,
    quote_date TEXT, amount REAL, gst REAL DEFAULT 0, delivery_days INTEGER, status TEXT DEFAULT 'received',
    notes TEXT, created_by TEXT, created_at TEXT`);
  /* ---- M3 Assets ---- */
  ensureTable("asset_categories", `
    id INTEGER PRIMARY KEY, name TEXT UNIQUE, life_years REAL, method TEXT DEFAULT 'SL', residual_pct REAL DEFAULT 5`);
  ensureTable("asset_register", `
    id INTEGER PRIMARY KEY, tag_no TEXT UNIQUE, name TEXT NOT NULL, category_id INTEGER, purchased_on TEXT,
    cost REAL, custodian TEXT, location TEXT, campus TEXT DEFAULT 'HQ', status TEXT DEFAULT 'active',
    warranty_end TEXT, qr_token TEXT, disposal_json TEXT, created_at TEXT`);
  ensureTable("asset_tickets", `
    id INTEGER PRIMARY KEY, ticket_no TEXT UNIQUE, asset_id INTEGER NOT NULL, raised_by TEXT, issue TEXT,
    priority TEXT DEFAULT 'normal', status TEXT DEFAULT 'open', assigned_to TEXT, vendor_party_id INTEGER,
    cost REAL DEFAULT 0, sla_due TEXT, created_at TEXT, resolved_at TEXT, closed_note TEXT`);
  ensureTable("asset_depreciation_runs", `
    id INTEGER PRIMARY KEY, run_no TEXT UNIQUE, period TEXT, status TEXT DEFAULT 'draft', total REAL DEFAULT 0,
    voucher_no TEXT, lines_json TEXT, run_by TEXT, created_at TEXT, posted_at TEXT`);
  /* §13 M3 / V09 — Physical verification drive: snapshot of the register, sightings,
     variance on close. Assets are never deleted — missing items go for review. */
  ensureTable("asset_verification_drives", `
    id INTEGER PRIMARY KEY, drive_no TEXT UNIQUE, drive_date TEXT, scope TEXT DEFAULT 'All campuses',
    status TEXT DEFAULT 'open', lines_json TEXT, found_count INTEGER DEFAULT 0, missing_count INTEGER DEFAULT 0,
    moved_count INTEGER DEFAULT 0, notes TEXT, created_by TEXT, created_at TEXT, closed_by TEXT, closed_at TEXT`);
  /* ---- M4 Donations ---- */
  ensureTable("donation_campaigns", `
    id INTEGER PRIMARY KEY, name TEXT, kind TEXT, goal REAL, start_date TEXT, end_date TEXT, status TEXT DEFAULT 'active'`);
  ensureTable("donation_funds", `
    id INTEGER PRIMARY KEY, name TEXT, restricted INTEGER DEFAULT 0, purpose TEXT, created_at TEXT`);
  ensureTable("donation_entries", `
    id INTEGER PRIMARY KEY, receipt_no TEXT UNIQUE, donor_party_id INTEGER, campaign_id INTEGER, fund_id INTEGER,
    donate_date TEXT NOT NULL, amount REAL NOT NULL, mode TEXT, purpose TEXT, anonymous INTEGER DEFAULT 0,
    voucher_no TEXT, verify_token TEXT, created_by TEXT, created_at TEXT, status TEXT DEFAULT 'posted'`);
  ensureTable("donation_pledges", `
    id INTEGER PRIMARY KEY, donor_party_id INTEGER, campaign_id INTEGER, amount REAL, due_date TEXT,
    status TEXT DEFAULT 'open', reminder_sent TEXT, created_at TEXT`);
  ensureTable("donation_utilisations", `
    id INTEGER PRIMARY KEY, util_no TEXT UNIQUE, fund_id INTEGER NOT NULL, util_date TEXT, amount REAL,
    purpose TEXT, payee TEXT, voucher_no TEXT, created_by TEXT, created_at TEXT, status TEXT DEFAULT 'posted'`);
  ensureTable("donation_alumni", `
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, batch TEXT, email TEXT, phone TEXT, profession TEXT,
    contribution REAL DEFAULT 0, mentor INTEGER DEFAULT 0, created_at TEXT`);
  /* ---- M5 Events ---- */
  ensureTable("event_projects", `
    id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, kind TEXT, start_date TEXT, end_date TEXT,
    budget REAL DEFAULT 0, coordinator TEXT, status TEXT DEFAULT 'planning', campus TEXT DEFAULT 'HQ', created_at TEXT`);
  ensureTable("event_participants", `
    id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL, student_id INTEGER, participant_name TEXT,
    fee REAL DEFAULT 0, paid INTEGER DEFAULT 0, consent_status TEXT DEFAULT 'pending', grade TEXT, created_at TEXT`);
  ensureTable("event_expenses", `
    id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL, description TEXT, amount REAL, spend_date TEXT,
    kind TEXT DEFAULT 'expense', voucher_no TEXT, created_by TEXT, created_at TEXT, status TEXT DEFAULT 'posted'`);
  ensureTable("event_settlements", `
    id INTEGER PRIMARY KEY, event_id INTEGER UNIQUE NOT NULL, total_income REAL, total_expense REAL,
    result REAL, closed_by TEXT, closed_at TEXT, voucher_no TEXT, notes TEXT`);
  /* ---- M6 Wallet ---- */
  ensureTable("wallet_accounts", `
    id INTEGER PRIMARY KEY, student_id INTEGER UNIQUE, balance REAL DEFAULT 0, daily_limit REAL,
    allowed_items TEXT, low_balance_alert REAL DEFAULT 200, status TEXT DEFAULT 'active', created_at TEXT,
    updated_at TEXT, parent_mobile TEXT`);
  ensureTable("wallet_txns", `
    id INTEGER PRIMARY KEY, wallet_id INTEGER NOT NULL, txn_date TEXT NOT NULL, kind TEXT NOT NULL,
    amount REAL, balance_after REAL, pos_item TEXT, mode TEXT, voucher_no TEXT, by_user TEXT, note TEXT, created_at TEXT`);
  ensureTable("pos_items", `
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, price REAL, category TEXT, allowed_default INTEGER DEFAULT 1, active INTEGER DEFAULT 1`);
  ensureTable("hostel_rooms", `
    id INTEGER PRIMARY KEY, room_no TEXT UNIQUE, block TEXT, capacity INTEGER, occupied INTEGER DEFAULT 0, status TEXT DEFAULT 'active'`);
  ensureTable("hostel_allocations", `
    id INTEGER PRIMARY KEY, room_id INTEGER NOT NULL, student_id INTEGER NOT NULL, from_date TEXT, to_date TEXT,
    status TEXT DEFAULT 'active', created_at TEXT`);
  ensureTable("mess_plans", `
    id INTEGER PRIMARY KEY, name TEXT, monthly_fee REAL, active INTEGER DEFAULT 1`);
  ensureTable("mess_attendance", `
    id INTEGER PRIMARY KEY, plan_id INTEGER, student_id INTEGER, meal_date TEXT, status TEXT DEFAULT 'present'`);
  /* ---- M7 Compliance ---- */
  ensureTable("compliance_items", `
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT, authority TEXT, owner TEXT, due_date TEXT,
    frequency TEXT, status TEXT DEFAULT 'compliant', vehicle_id INTEGER, campus TEXT DEFAULT 'HQ',
    escalation TEXT, evidence_ref TEXT, notes TEXT, last_done TEXT`);
  ensureTable("insurance_policies", `
    id INTEGER PRIMARY KEY, policy_no TEXT UNIQUE, kind TEXT, provider TEXT, premium REAL, cover REAL,
    start_date TEXT, end_date TEXT, vehicle_id INTEGER, status TEXT DEFAULT 'active'`);
  ensureTable("insurance_claims", `
    id INTEGER PRIMARY KEY, claim_no TEXT UNIQUE, policy_id INTEGER, claim_date TEXT, incident TEXT,
    amount REAL, status TEXT DEFAULT 'filed', voucher_no TEXT, created_at TEXT`);
  ensureTable("compliance_inspections", `
    id INTEGER PRIMARY KEY, title TEXT, kind TEXT, inspect_date TEXT, inspect_by TEXT, result TEXT,
    findings TEXT, next_due TEXT, created_at TEXT`);
  /* ---- M8 Vault ---- */
  ensureTable("vault_docs", `
    id INTEGER PRIMARY KEY, doc_no TEXT UNIQUE, title TEXT NOT NULL, category TEXT, version INTEGER DEFAULT 1,
    sha256 TEXT, size_kb REAL, retention_until TEXT, legal_hold INTEGER DEFAULT 0, linked_entity TEXT,
    uploaded_by TEXT, uploaded_at TEXT, status TEXT DEFAULT 'filed', notes TEXT`);
  ensureTable("vault_versions", `
    id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, version INTEGER, sha256 TEXT, uploaded_by TEXT, uploaded_at TEXT, note TEXT`);
  ensureTable("sign_requests", `
    id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, requester TEXT, signer TEXT, method TEXT DEFAULT 'otp',
    status TEXT DEFAULT 'pending', otp TEXT, signed_at TEXT, ip TEXT, note TEXT, created_at TEXT`);
  ensureTable("auditor_requests", `
    id INTEGER PRIMARY KEY, list_no TEXT UNIQUE, auditor TEXT, due_date TEXT, status TEXT DEFAULT 'open',
    items_json TEXT, created_at TEXT`);
  /* ---- M9 Budget ---- */
  ensureTable("budget_cycles", `
    id INTEGER PRIMARY KEY, name TEXT, fy TEXT, status TEXT DEFAULT 'draft', opened_at TEXT, published_at TEXT, locked_at TEXT`);
  ensureTable("budget_proposals", `
    id INTEGER PRIMARY KEY, cycle_id INTEGER NOT NULL, department TEXT, account_id INTEGER,
    proposed REAL, last_year_actual REAL, approved REAL, commentary TEXT, status TEXT DEFAULT 'submitted', submitted_by TEXT`);
  ensureTable("budget_scenarios", `
    id INTEGER PRIMARY KEY, name TEXT, basis_json TEXT, projection_json TEXT, created_by TEXT, created_at TEXT`);
  ensureTable("kpi_definitions", `
    id INTEGER PRIMARY KEY, name TEXT, unit TEXT, target REAL, direction TEXT, module TEXT, formula TEXT`);
  ensureTable("board_packs", `
    id INTEGER PRIMARY KEY, pack_no TEXT UNIQUE, title TEXT, pack_date TEXT, contents_json TEXT,
    commentary TEXT, status TEXT DEFAULT 'draft', created_by TEXT, created_at TEXT`);
  /* ---- M11 Master data ---- */
  ensureTable("party_duplicates", `
    id INTEGER PRIMARY KEY, party_a INTEGER, party_b INTEGER, score REAL, reason TEXT, status TEXT DEFAULT 'open', decided_by TEXT, decided_at TEXT`);
  ensureTable("data_quality_issues", `
    id INTEGER PRIMARY KEY, rule TEXT, severity TEXT, entity TEXT, entity_id TEXT, detail TEXT, status TEXT DEFAULT 'open', detected_at TEXT`);
  ensureTable("md_change_requests", `
    id INTEGER PRIMARY KEY, party_id INTEGER, field TEXT, old_value TEXT, new_value TEXT, requested_by TEXT,
    source TEXT, status TEXT DEFAULT 'pending', decided_by TEXT, decided_at TEXT, created_at TEXT`);

  /* ---- new accounts (PDF §18 map; additive) ---- */
  const NEW_ACCOUNTS = [
    ["1250", "Stock & Stores", "Asset"], ["1350", "GST Input", "Asset"],
    ["1500", "Fixed Assets", "Asset"], ["1550", "Accumulated Depreciation", "Asset"],
    ["1600", "Prepaid Insurance", "Asset"], ["1650", "Claims Receivable", "Asset"],
    ["2350", "Deferred Fee Income", "Liability"], ["3200", "Restricted & Endowment Funds", "Equity"],
    ["4500", "Donation Income", "Income"], ["4600", "Canteen & Store Income", "Income"],
    ["4700", "Hostel & Mess Income", "Income"], ["4800", "Event Income", "Income"],
    ["5900", "Depreciation", "Expense"],
  ];
  for (const [code, name, type] of NEW_ACCOUNTS) {
    if (!Q1("SELECT id FROM chart_of_accounts WHERE code=?", [code])) {
      run("INSERT INTO chart_of_accounts (code, name, type, balance) VALUES (?,?,?,0)", [code, name, type]);
    }
  }
  run("UPDATE chart_of_accounts SET is_control=1 WHERE code IN ('1250','2200','2400','1300','1400')");

  /* ---- posting rules for companion-module events (PDF §18 event → ledger map) ---- */
  const RULES = [
    ["fuel.paid", "Fuel paid from driver advance: Dr Advances (vehicle), Cr Cash/Bank", [
      { account: "1400", side: "debit", expr: "amount" },
      { account: "mode_account", side: "credit", expr: "amount" }]],
    ["fuel.settled", "Fuel settled: Dr Transport & Fuel (vehicle), Cr Cash/Bank", [
      { account: "expense_account", side: "debit", expr: "amount" },
      { account: "mode_account", side: "credit", expr: "amount" }]],
    ["maintenance.billed", "Vehicle maintenance: Dr Maintenance, Cr Cash/Bank", [
      { account: "expense_account", side: "debit", expr: "amount" },
      { account: "mode_account", side: "credit", expr: "amount" }]],
    ["grn.posted", "GRN posted: Dr Stock/Expense, Cr Vendor Payable", [
      { account: "expense_account", side: "debit", expr: "amount" },
      { account: "2200", side: "credit", expr: "amount", party: "vendor" }]],
    ["stock.issued", "Stock issued to department: Dr department expense, Cr Stock", [
      { account: "expense_account", side: "debit", expr: "amount" },
      { account: "1250", side: "credit", expr: "amount" }]],
    ["asset.capitalised", "Asset capitalised: Dr Fixed Assets, Cr Vendor Payable", [
      { account: "1500", side: "debit", expr: "amount" },
      { account: "2200", side: "credit", expr: "amount", party: "vendor" }]],
    ["depreciation.run", "Depreciation: Dr Depreciation, Cr Accumulated Depreciation", [
      { account: "5900", side: "debit", expr: "amount" },
      { account: "1550", side: "credit", expr: "amount" }]],
    ["asset.disposed", "Asset disposal: Dr Accumulated Depreciation + Bank, Cr Fixed Assets", [
      { account: "1550", side: "debit", expr: "accum" },
      { account: "1100", side: "debit", expr: "cost-accum" },
      { account: "1500", side: "credit", expr: "cost" }]],
    ["donation.received", "Donation received: Dr Bank, Cr Donation Income / restricted fund", [
      { account: "mode_account", side: "debit", expr: "amount" },
      { account: "expense_account", side: "credit", expr: "amount" }]],
    ["fund.utilised", "Restricted fund utilised: Dr Fund, Cr Cash/Bank", [
      { account: "3200", side: "debit", expr: "amount" },
      { account: "mode_account", side: "credit", expr: "amount" }]],
    ["wallet.topped_up", "Wallet top-up: Dr Bank, Cr Student Deposits & Wallet", [
      { account: "mode_account", side: "debit", expr: "amount" },
      { account: "2400", side: "credit", expr: "amount" }]],
    ["wallet.spent", "Wallet spend at canteen/store: Dr Wallet liability, Cr Canteen income", [
      { account: "2400", side: "debit", expr: "amount" },
      { account: "4600", side: "credit", expr: "amount" }]],
    ["wallet.refunded", "Wallet refund on exit: Dr Wallet liability, Cr Bank", [
      { account: "2400", side: "debit", expr: "amount" },
      { account: "1100", side: "credit", expr: "amount" }]],
    ["hostel.billed", "Hostel & mess billed: Dr Fee Receivable, Cr Hostel income", [
      { account: "1300", side: "debit", expr: "amount" },
      { account: "4700", side: "credit", expr: "amount" }]],
    ["event.fee_collected", "Event fee collected: Dr Cash/Bank, Cr Event income", [
      { account: "mode_account", side: "debit", expr: "amount" },
      { account: "4800", side: "credit", expr: "amount" }]],
    ["event.expense_paid", "Event expense paid: Dr Events expense, Cr Cash/Bank", [
      { account: "expense_account", side: "debit", expr: "amount" },
      { account: "mode_account", side: "credit", expr: "amount" }]],
    ["premium.paid", "Insurance premium: Dr Prepaid Insurance, Cr Bank", [
      { account: "1600", side: "debit", expr: "amount" },
      { account: "1100", side: "credit", expr: "amount" }]],
    ["claim.received", "Insurance claim received: Dr Bank, Cr Claims Receivable", [
      { account: "1100", side: "debit", expr: "amount" },
      { account: "1650", side: "credit", expr: "amount" }]],
  ];
  for (const [evt, desc, lines] of RULES) {
    if (!Q1("SELECT id FROM posting_rules WHERE event_type=? AND version=2", [evt])) {
      run(`INSERT INTO posting_rules (event_type, priority, lines_json, version, active, description)
        VALUES (?,0,?,2,1,?)`, [evt, JSON.stringify(lines), desc]);
    }
  }
  seedSuite();
  /* §13 screens added in this pass (quotes, verification drives) seed independently
     of the master seed guard so existing databases pick them up too */
  seedSuiteScreenExtras();
}

/* idempotent per-table seeds for the §13 screens added after the original Task 62 seed */
function seedSuiteScreenExtras() {
  const at = nowLocal();
  /* ---- M2 quotes + comparative statement ---- */
  if (Q1("SELECT COUNT(*) c FROM store_quotes").c === 0) {
    const indent = Q1("SELECT id, indent_no FROM store_indents ORDER BY id LIMIT 1");
    if (indent) {
      const vendor = (name) => Q1("SELECT id FROM parties WHERE party_type='vendor' AND display_name LIKE ?", [`%${name}%`])?.id;
      const qs = [
        ["QT-2026-0011", vendor("Venkateswara") || null, 98400, 14760, 7, "Rate holds for 15 days; old stock of same grade."],
        ["QT-2026-0012", vendor("Nandi") || null, 101250, 15188, 4, "Includes delivery to both campuses; 2% discount on full payment."],
        ["QT-2026-0013", vendor("Sri Ram") || null, 96300, 14445, 10, "Sample approved by the sports department; slight shade variation possible."],
      ];
      for (const [no, vid, amt, gst, days, notes] of qs) {
        run(`INSERT INTO store_quotes (quote_no, indent_id, vendor_party_id, quote_date, amount, gst, delivery_days, status, notes, created_by, created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [no, indent.id, vid, "2026-10-12", amt, gst, days, "received", notes, "Purchase Office", at]);
      }
    }
  }
  /* ---- M3 physical verification drive (V09): one closed drive with an honest variance ---- */
  if (Q1("SELECT COUNT(*) c FROM asset_verification_drives").c === 0) {
    const assets = Q("SELECT id, tag_no, name, custodian, location, cost FROM asset_register WHERE status='active' ORDER BY id LIMIT 12");
    if (assets.length) {
      const lines = assets.map((a, i) => ({
        asset_id: a.id, tag_no: a.tag_no, name: a.name,
        expected_location: a.location, expected_custodian: a.custodian, cost: a.cost,
        found: i !== 5, /* one projector not sighted on the day */
        seen_location: i === 2 ? "Science Lab — Store room" : a.location, /* one projector moved since the register was last updated */
        seen_custodian: a.custodian, counted_by: "Facilities",
      }));
      const found = lines.filter((l) => l.found).length;
      const moved = lines.filter((l) => l.found && l.seen_location && l.seen_location !== l.expected_location).length;
      run(`INSERT INTO asset_verification_drives (drive_no, drive_date, scope, status, lines_json, found_count, missing_count, moved_count, notes, created_by, created_at, closed_by, closed_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ["AVD-2026-001", "2026-09-30", "All campuses", "closed", JSON.stringify(lines), found, lines.length - found, moved,
          `Annual physical verification — ${lines.length} assets sighted against the register. One item missing (raised for review), one found at a new location (register updated).`,
          "Facilities", at, "Principal", at]);
    }
  }
}

/* ============================ seeds (idempotent; figures illustrative) ============================ */
function seedSuite() {
  if (Q1("SELECT COUNT(*) c FROM fleet_vehicles").c > 0) { seedApprovalsIfEmpty(); return; }
  const sys = "System", at = nowLocal();
  const routes = Q("SELECT id, name FROM bus_routes ORDER BY id LIMIT 8");
  const vendors = Q("SELECT id, display_name FROM parties WHERE party_type='vendor' ORDER BY id LIMIT 8");
  const drivers = Q("SELECT id, display_name FROM parties WHERE party_type='driver' ORDER BY id LIMIT 4");
  /* M1 fleet */
  const FLEET = [
    ["KA-01-AB-1234", "Bus", 45, "Diesel", 120, 84210, "GPS-SO-01"], ["KA-01-AB-1235", "Bus", 45, "Diesel", 120, 76340, "GPS-SO-02"],
    ["KA-01-AB-1236", "Bus", 39, "Diesel", 100, 51220, "GPS-SO-03"], ["KA-01-AB-1237", "Bus", 45, "Diesel", 120, 91005, "GPS-SO-04"],
    ["KA-01-AB-1238", "Bus", 39, "Diesel", 100, 68110, "GPS-SO-05"], ["KA-01-AB-1239", "Van", 17, "Petrol", 60, 41220, "GPS-SO-06"],
    ["KA-01-AB-1240", "Bus", 45, "Diesel", 120, 87300, "GPS-SO-07"], ["KA-01-AB-1241", "Van", 13, "Petrol", 55, 39870, "GPS-SO-08"],
  ];
  FLEET.forEach((v, i) => {
    run(`INSERT INTO fleet_vehicles (reg_no, vehicle_type, seats, fuel_type, tank_capacity, odometer, gps_id, route_id, driver_party_id, campus, status, purchased_on, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [v[0], v[1], v[2], v[3], v[4], v[5], v[6], routes[i % routes.length]?.id || null, drivers[i % Math.max(drivers.length, 1)]?.id || null,
        i % 5 === 4 ? "North Campus" : "HQ", i === 7 ? "maintenance" : "active", `202${2 + (i % 3)}-06-15`, sys, at]);
  });
  const veh = Q("SELECT id, reg_no, fuel_type, tank_capacity, odometer, route_id FROM fleet_vehicles ORDER BY id");
  /* fuel log — Oct 2026, one entry every ~3 days per running bus; includes 2 flagged rows */
  let fuelN = 0;
  for (const v of veh.slice(0, 6)) {
    let odo = v.odometer - 2200;
    for (let d = 3; d <= 30; d += 3) {
      fuelN++;
      const flagged = fuelN === 7 || fuelN === 15;
      const litres = flagged ? v.tank_capacity + 12 : Math.round((38 + (fuelN % 5) * 6) * 10) / 10; // > tank on flagged rows
      odo += flagged ? 12 : 210 + (fuelN % 4) * 18;
      const rate = v.fuel_type === "Petrol" ? 102.5 : 94.6;
      const amount = r2(litres * rate);
      const mode = fuelN % 4 === 0 ? "advance" : "direct";
      const inserted = run(`INSERT INTO fleet_fuel_log (vehicle_id, entry_date, litres, rate, amount, odometer, pay_mode, bill_no, vendor_party_id, source_module, flags_json, created_by, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [v.id, `2026-10-${pad(d, 2)}`, litres, rate, amount, odo, mode, `FUEL/${2600 + fuelN}`, vendors[fuelN % vendors.length]?.id || null,
          fuelN % 7 === 0 ? "Payout Desk" : "manual",
          JSON.stringify(flagged ? { fuel_guard: ["Fill exceeds tank capacity"] } : {}), sys, at]);
      try {
        const ev = emitPostingEvent({
          source_module: "Fleet", source_id: `fuel-${inserted.lastInsertRowid}`,
          event_type: mode === "advance" ? "fuel.paid" : "fuel.settled",
          payload: { amount, mode: "Cash", date: `2026-10-${pad(d, 2)}`, narration: `Fuel ${litres} L for ${v.reg_no} (bill FUEL/${2600 + fuelN})`, account_code: "5400", vehicle: v.reg_no },
          actor: sys,
        });
        if (ev?.voucher?.voucher_no) run("UPDATE fleet_fuel_log SET voucher_no=? WHERE id=?", [ev.voucher.voucher_no, inserted.lastInsertRowid]);
      } catch (e) { console.warn("[suite] fuel post:", e.message); }
    }
  }
  const svc = [
    ["Periodic service — oil, filters", 0, 4850], ["Front brake pads replacement", 1, 3900],
    ["AC servicing (2 units)", 2, 6200], ["Tyre replacement — 2 nos", 3, 15400],
    ["Battery replacement", 4, 8900], ["Suspension overhaul", 0, 21750],
  ];
  svc.forEach((s, i) => {
    const v = veh[i % veh.length];
    const inserted = run(`INSERT INTO fleet_service_orders (order_no, vehicle_id, kind, vendor_party_id, service_date, odometer, cost, notes, status, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [`SO-2026-${pad(101 + i, 4)}`, v.id, i === 4 ? "battery" : i === 3 ? "tyre" : "service", vendors[(i + 2) % vendors.length]?.id || null,
        `2026-10-${pad(4 + i * 4, 2)}`, v.odometer - 800, s[2], s[0], i === 5 ? "open" : "completed", sys, at]);
    if (i !== 5) {
      try {
        const ev = emitPostingEvent({ source_module: "Fleet", source_id: `svc-${inserted.lastInsertRowid}`, event_type: "maintenance.billed", payload: { amount: s[2], mode: "Bank", date: `2026-10-${pad(4 + i * 4, 2)}`, narration: `${s[0]} — ${v.reg_no}`, account_code: "5300", vendor_party_id: vendors[(i + 2) % vendors.length]?.id || null }, actor: sys });
        if (ev?.voucher?.voucher_no) run("UPDATE fleet_service_orders SET voucher_no=? WHERE id=?", [ev.voucher.voucher_no, inserted.lastInsertRowid]);
      } catch (e) { console.warn("[suite] svc post:", e.message); }
    }
  });
  for (let i = 0; i < 8; i++) {
    const v = veh[i % veh.length];
    run(`INSERT INTO fleet_trip_sheets (sheet_no, vehicle_id, route_id, trip_date, trips, km_run, students_carried, driver_party_id, status, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [`TS-2026-${pad(201 + i, 4)}`, v.id, v.route_id, `2026-10-${pad(28 - i, 2)}`, 2, 82 - i * 3, 156 - i * 11, drivers[i % Math.max(drivers.length, 1)]?.id || null, "submitted", sys, at]);
  }
  /* M2 store */
  const ITEMS = [
    ["UNI-BOYS-32", "School uniform set — boys 32", "Uniform", 46, 15, 890], ["UNI-BOYS-34", "School uniform set — boys 34", "Uniform", 38, 15, 890],
    ["UNI-GIRLS-30", "School uniform set — girls 30", "Uniform", 12, 15, 940], ["UNI-GIRLS-32", "School uniform set — girls 32", "Uniform", 51, 15, 940],
    ["UNI-SOCKS", "School socks pair", "Uniform", 240, 60, 85], ["UNI-BELT", "School belt", "Uniform", 130, 40, 150],
    ["STN-EXBK-A4", "Exercise book A4 — 200 pg", "Stationery", 640, 200, 42], ["STN-PEN-BLU", "Ball pen blue", "Stationery", 720, 150, 12],
    ["STN-PENCIL", "Pencil HB", "Stationery", 580, 150, 8], ["STN-CHALK", "Dustless chalk box", "Stationery", 24, 30, 60],
    ["LAB-GLASS-BK", "Beaker 250 ml", "Laboratory", 96, 30, 55], ["LAB-CHEM-H2O2", "Hydrogen peroxide 500 ml", "Laboratory", 8, 10, 210],
    ["SPT-BALL-FTB", "Football size 5", "Sports", 14, 6, 780], ["SPT-SHUTTLE", "Shuttlecock tube", "Sports", 22, 10, 340],
    ["CLN-DISFECT", "Disinfectant 5 L", "Housekeeping", 18, 8, 295], ["IT-TONER-26A", "Printer toner HP 26A", "IT", 5, 3, 4650],
  ];
  for (const [sku, name, cat, qty, reorder, cost] of ITEMS) {
    run(`INSERT INTO store_items (sku, name, category, unit, stock_qty, reorder_level, avg_cost, department, status, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [sku, name, cat, cat === "Uniform" || cat === "Stationery" ? "nos" : "unit", qty, reorder, cost, cat === "IT" ? "Administration" : "Academics", "active", at]);
  }
  const items = Q("SELECT id, sku, name, avg_cost FROM store_items ORDER BY id");
  const INDS = [
    ["Science department — lab consumables", "Academics", [10, 11]],
    ["Housekeeping monthly indent", "Administration", [14]],
    ["Sports day materials", "Sports", [12, 13]],
    ["Grade 6 workbooks", "Academics", [6, 7]],
    ["IT printer consumables", "Administration", [15]],
  ];
  INDS.forEach((ind, i) => {
    const lines = ind[2].map((ix) => ({ item_id: items[ix]?.id, name: items[ix]?.name, qty: 4 + i, rate: items[ix]?.avg_cost }));
    const total = lines.reduce((s, l) => s + l.qty * l.rate, 0);
    run(`INSERT INTO store_indents (indent_no, department, needed_by, status, requested_by, budget_head, notes, created_at, price_memory_json, lines_json)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [`IND-2026-${pad(301 + i, 4)}`, ind[1], `2026-11-${pad(5 + i * 3, 2)}`, i === 4 ? "draft" : i < 3 ? "ordered" : "approved", ["Priya Deshpande", "Ravi Kumar", "Anil Joseph", "Nisha Menon", "Vikram Rao"][i],
        ind[1] === "Academics" ? "5500 Academic Materials" : "5300 Maintenance", ind[0], at,
        JSON.stringify({ note: "Last 3 purchase prices shown at indent time (Price Memory)" }), JSON.stringify({ lines, total: r2(total) })]);
  });
  const POs = [
    ["Sri Venkateswara Textiles", [0, 1, 2], 0], ["Novelty Stationers", [6, 7, 8], 1], ["Bhagya Sports & Fitness", [12, 13], 2],
    ["Medilab Agencies", [10, 11], 0], ["Sri Venkateswara Textiles", [3, 4, 5], 1],
  ];
  const vByName = (n) => vendors.find((v) => v.display_name.includes(n.split(" ")[0]))?.id || vendors[0].id;
  POs.forEach((po, i) => {
    const lines = po[1].map((ix) => ({ item_id: items[ix]?.id, name: items[ix]?.name, qty: 20 + i * 5, rate: items[ix]?.avg_cost }));
    lines.forEach((l) => l.amount = r2(l.qty * l.rate));
    const total = r2(lines.reduce((s, l) => s + l.amount, 0));
    const gst = r2(total * 0.12);
    const status = i < 3 ? "received" : i === 3 ? "approved" : "draft";
    run(`INSERT INTO store_pos (po_no, vendor_party_id, indent_id, po_date, total, gst, status, approved_by, approved_at, lines_json, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [`PO-2026-${pad(401 + i, 4)}`, vByName(po[0]), null, `2026-10-${pad(5 + i * 4, 2)}`, total, gst, status,
        status !== "draft" ? "Rajesh Mehta" : null, status !== "draft" ? at : null, JSON.stringify(lines), sys, at]);
  });
  const grnPOs = Q("SELECT * FROM store_pos WHERE status='received' ORDER BY id");
  grnPOs.forEach((po, i) => {
    const lines = JSON.parse(po.lines_json || "[]").map((l) => ({ ...l, received: l.qty - (i === 1 ? 5 : 0) }));
    const total = r2(lines.reduce((s, l) => s + l.received * l.rate, 0));
    const g = run(`INSERT INTO store_grns (grn_no, po_id, vendor_party_id, grn_date, invoice_no, total, received_by, status, lines_json, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [`GRN-2026-${pad(501 + i, 4)}`, po.id, po.vendor_party_id, `2026-10-${pad(12 + i * 4, 2)}`, `INV/${8800 + i}`, total, "Suresh Babu", "posted", JSON.stringify(lines), at]);
    try {
      const ev = emitPostingEvent({ source_module: "Store", source_id: `grn-${g.lastInsertRowid}`, event_type: "grn.posted", payload: { amount: total, date: `2026-10-${pad(12 + i * 4, 2)}`, narration: `GRN GRN-2026-${pad(501 + i, 4)} against ${po.po_no}`, account_code: "1250", vendor_party_id: po.vendor_party_id }, actor: sys });
      if (ev?.voucher?.voucher_no) run("UPDATE store_grns SET voucher_no=? WHERE id=?", [ev.voucher.voucher_no, g.lastInsertRowid]);
    } catch (e) { console.warn("[suite] grn post:", e.message); }
    run(`INSERT INTO store_bills (bill_no, vendor_party_id, grn_id, bill_date, amount, gst, status, due_date, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`,
      [`VB-2026-${pad(601 + i, 4)}`, po.vendor_party_id, g.lastInsertRowid, `2026-10-${pad(14 + i * 4, 2)}`, total, r2(total * 0.12), i === 0 ? "approved" : "pending", `2026-11-${pad(14 + i * 4, 2)}`, at]);
    for (const l of lines) {
      run(`INSERT INTO store_movements (item_id, move_date, kind, qty, rate, department, ref_no, created_by, created_at)
        VALUES (?,?,?,?,?,?,?,?,?)`, [l.item_id, `2026-10-${pad(12 + i * 4, 2)}`, "receipt", l.received, l.rate, null, `GRN-2026-${pad(501 + i, 4)}`, sys, at]);
    }
  });
  /* issues to departments (indices into the ITEMS list above) */
  const ISSUES = [[6, "Academics", 60], [7, "Academics", 80], [8, "Academics", 100], [15, "Administration", 6], [13, "Sports", 4], [4, "Academics", 40]];
  ISSUES.forEach((iss, i) => {
    const it = items[iss[0]];
    const m = run(`INSERT INTO store_movements (item_id, move_date, kind, qty, rate, department, ref_no, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`, [it.id, `2026-10-${pad(6 + i * 3, 2)}`, "issue", iss[2], it.avg_cost, iss[1], `ISS-2026-${pad(701 + i, 4)}`, sys, at]);
    try {
      const amount = r2(iss[2] * it.avg_cost);
      const ev = emitPostingEvent({ source_module: "Store", source_id: `iss-${m.lastInsertRowid}`, event_type: "stock.issued", payload: { amount, date: `2026-10-${pad(6 + i * 3, 2)}`, narration: `${iss[2]} × ${it.name} issued to ${iss[1]}`, account_code: iss[1] === "Academics" ? "5500" : "5300" }, actor: sys });
      if (ev?.voucher?.voucher_no) run("UPDATE store_movements SET voucher_no=? WHERE id=?", [ev.voucher.voucher_no, m.lastInsertRowid]);
    } catch (e) { console.warn("[suite] issue post:", e.message); }
  });
  run(`INSERT INTO store_stocktakes (take_no, take_date, status, lines_json, variance_value, created_by, created_at)
    VALUES (?,?,?,?,?,?,?)`, ["ST-2026-001", "2026-10-25", "open", JSON.stringify({ note: "Quarterly count scheduled 05/11/2026" }), null, sys, at]);
  /* M3 assets */
  const CATS = [["Buildings & Civil", 30, "SL"], ["Furniture & Fixtures", 10, "SL"], ["Computer & IT Equipment", 4, "SL"], ["Laboratory Equipment", 8, "SL"], ["Sports Equipment", 6, "SL"], ["Vehicles", 12, "SL"]];
  for (const [name, life, m] of CATS) run(`INSERT INTO asset_categories (name, life_years, method) VALUES (?,?,?)`, [name, life, m]);
  const cats = Q("SELECT id, name FROM asset_categories ORDER BY id");
  const ASSETS = [
    ["Main academic block (A-wing)", 0, 42000000, "2026-04-01", "Facilities", "A-wing"],
    ["Library shelving & reading desks", 1, 685000, "2026-05-12", "Library", "Library"],
    ["Desktop lab — 32 systems", 2, 1456000, "2026-06-08", "IT Department", "Computer Lab 1"],
    ["Physics lab apparatus set", 3, 512000, "2026-04-22", "Science Dept", "Physics Lab"],
    ["Chemistry fume hoods (2)", 3, 386000, "2026-07-03", "Science Dept", "Chemistry Lab"],
    ["Playground AstroTurf strip", 4, 1240000, "2026-08-15", "Sports Dept", "Playground"],
    ["School buses (8 fleet)", 5, 9680000, "2026-04-01", "Transport", "Fleet yard"],
    ["Cafeteria kitchen equipment", 1, 452000, "2026-06-19", "Administration", "Cafeteria"],
    ["Solar rooftop 25 kW", 0, 1875000, "2026-09-02", "Facilities", "Roof"],
    ["Smart boards — 24 rooms", 2, 1680000, "2026-05-28", "IT Department", "Classrooms"],
  ];
  ASSETS.forEach((a, i) => {
    const cat = cats[a[1]];
    const qr = sha256(`asset|${a[0]}`).slice(0, 24);
    run(`INSERT INTO asset_register (tag_no, name, category_id, purchased_on, cost, custodian, location, campus, status, warranty_end, qr_token, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [`SOHS-AST-${pad(1001 + i, 4)}`, a[0], cat.id, a[3], a[2], a[4], a[5], i === 6 ? "HQ" : "HQ", "active", i === 2 || i === 9 ? "2029-05-30" : "2027-04-30", qr, at]);
  });
  const assets = Q("SELECT id, tag_no, name FROM asset_register ORDER BY id");
  const TIX = [
    ["Projector HDMI port loose", 9, "high", "open"], ["Lab stool broken", 3, "low", "resolved"], ["Chemistry tap leaking", 4, "high", "assigned"],
    ["Smart board calibration drift", 9, "normal", "open"], ["Cafeteria fridge noisy", 7, "normal", "resolved"], ["AstroTurf seam lift", 5, "low", "open"],
  ];
  TIX.forEach((t, i) => {
    run(`INSERT INTO asset_tickets (ticket_no, asset_id, raised_by, issue, priority, status, assigned_to, cost, sla_due, created_at, resolved_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [`AST-TKT-${pad(801 + i, 4)}`, assets[t[1]].id, ["Anita George", "Mahesh Bhat", "Farida Khan", "Rohit Sinha", "Deepa Nair", "Vivek Kumar"][i], t[0], t[2], t[3],
        t[3] === "open" ? null : "Kiran Facilities", t[3] === "resolved" ? 1350 : 0, `2026-10-${pad(30 - i, 2)}`, `2026-10-${pad(20 + i, 2)} 09:00:00`, t[3] === "resolved" ? `2026-10-${pad(24 + i, 2)} 15:30:00` : null]);
  });
  /* M4 donations */
  const DONORS = [
    ["Anand & Latha Foundation", "+91 98450 12001", "Corporate"], ["Vikram Malhotra", "+91 98450 12002", "Individual"],
    ["Sunrise Trust", "+91 98450 12003", "Trust"], ["Geeta & Prakash Rao", "+91 98450 12004", "Family"],
    ["NRI Alumni 2005 Batch", "+91 98450 12005", "Alumni group"], ["Kavya Reddy", "+91 98450 12006", "Individual"],
    ["Hegde Family Trust", "+91 98450 12007", "Trust"], ["Dinesh Gupta", "+91 98450 12008", "Individual"],
  ];
  const donorIds = DONORS.map((d, i) => {
    const res = run(`INSERT INTO parties (party_type, display_name, mobile, profile_json, created_by, created_at)
      VALUES ('donor',?,?,?, 'System', ?)`, [d[0], d[1], JSON.stringify({ kind: d[2], pan: `AAAPX${1000 + i}K`, preferred_receipt: "email" }), nowLocal()]);
    return Number(res.lastInsertRowid);
  });
  const camps = [
    ["Building Fund 2026-27", "capital", 2500000, "2026-04-01", "2027-03-31"], ["Science Lab Modernisation", "project", 900000, "2026-07-01", "2027-03-31"],
    ["Scholarship Corpus", "endowment", 1500000, "2026-04-01", "2027-03-31"],
  ];
  const campIds = camps.map((c) => Number(run(`INSERT INTO donation_campaigns (name, kind, goal, start_date, end_date, status) VALUES (?,?,?,?,?,?)`, [...c, "active"]).lastInsertRowid));
  const funds = [
    ["Building Fund", 1, "New A-wing classrooms"], ["Science Lab Fund", 1, "Lab modernisation & equipment"],
    ["Scholarship Endowment", 1, "Merit-cum-means scholarships"], ["General Fund", 0, "Unrestricted operations"],
  ];
  const fundIds = funds.map((f) => Number(run(`INSERT INTO donation_funds (name, restricted, purpose, created_at) VALUES (?,?,?,?)`, [f[0], f[1], f[2], at]).lastInsertRowid));
  const DONS = [
    [0, 0, 0, 500000, "Bank", "A-wing construction phase 1"], [1, 0, 0, 250000, "Bank", "Building fund"],
    [2, 1, 1, 300000, "Bank", "Physics equipment"], [3, 2, 2, 150000, "Cheque", "Merit scholarships"],
    [4, 0, 0, 400000, "Bank", "Batch 2005 collective"], [5, 1, 1, 75000, "UPI", "Chemistry lab"],
    [6, 2, 2, 200000, "Bank", "Endowment top-up"], [7, 3, 3, 60000, "Cash", "Annual day"],
    [0, 1, 1, 120000, "Bank", "Lab furniture"], [1, 2, 2, 90000, "UPI", "Scholarship corpus"],
  ];
  DONS.forEach((d, i) => {
    const date = `2026-${["04", "05", "06", "07", "08", "09", "10"][i % 7]}-${pad(3 + i * 2, 2)}`;
    const no = `DON-2026-${pad(901 + i, 4)}`;
    const res = run(`INSERT INTO donation_entries (receipt_no, donor_party_id, campaign_id, fund_id, donate_date, amount, mode, purpose, anonymous, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [no, donorIds[d[0]], campIds[d[1]], fundIds[d[2]], date, d[3], d[4], d[5], 0, sys, at]);
    try {
      const token = issueVerifyToken("Donations", { doc_no: no, date, doc_type: "Donation Receipt", amount: d[3], status: "posted" });
      run("UPDATE donation_entries SET verify_token=? WHERE id=?", [token, res.lastInsertRowid]);
      const ev = emitPostingEvent({ source_module: "Donations", source_id: `don-${res.lastInsertRowid}`, event_type: "donation.received", payload: { amount: d[3], mode: d[4] === "Cash" ? "Cash" : "Bank", date, narration: `Donation ${no} — ${d[5]}`, account_code: funds[d[2]][1] ? "3200" : "4500" }, actor: sys });
      if (ev?.voucher?.voucher_no) run("UPDATE donation_entries SET voucher_no=? WHERE id=?", [ev.voucher.voucher_no, res.lastInsertRowid]);
    } catch (e) { console.warn("[suite] don post:", e.message); }
  });
  const PLEDGES = [[0, 0, 300000, "2026-12-15"], [3, 2, 100000, "2027-01-10"], [6, 2, 150000, "2027-02-01"]];
  PLEDGES.forEach((p, i) => run(`INSERT INTO donation_pledges (donor_party_id, campaign_id, amount, due_date, status, created_at) VALUES (?,?,?,?,?,?)`,
    [donorIds[p[0]], campIds[p[1]], p[2], p[3], i === 0 ? "part_paid" : "open", at]));
  const UT = [["Building Fund", 320000, "A-wing phase 1 contractor payment"], ["Science Lab Fund", 185000, "Physics apparatus purchase"]];
  UT.forEach((u, i) => {
    const fid = fundIds[funds.findIndex((f) => f[0] === u[0])];
    const no = `FUT-2026-${pad(951 + i, 4)}`;
    const res = run(`INSERT INTO donation_utilisations (util_no, fund_id, util_date, amount, purpose, payee, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      [no, fid, `2026-09-${pad(10 + i * 9, 2)}`, u[1], u[2], "Accounts", sys, at]);
    try {
      const ev = emitPostingEvent({ source_module: "Donations", source_id: `fut-${res.lastInsertRowid}`, event_type: "fund.utilised", payload: { amount: u[1], mode: "Bank", date: `2026-09-${pad(10 + i * 9, 2)}`, narration: `Fund utilisation ${no} — ${u[2]}` }, actor: sys });
      if (ev?.voucher?.voucher_no) run("UPDATE donation_utilisations SET voucher_no=? WHERE id=?", [ev.voucher.voucher_no, res.lastInsertRowid]);
    } catch (e) { console.warn("[suite] fut post:", e.message); }
  });
  /* a pending utilisation awaiting approval (referenced by the approvals inbox) */
  {
    const fid = fundIds[1];
    run(`INSERT INTO donation_utilisations (util_no, fund_id, util_date, amount, purpose, payee, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      ["FUT-2026-0953", fid, todayLocal(), 120000, "Lab equipment purchase — phase 2", "Accounts", sys, at]);
  }
  const ALUM = [["Rohan Sharma", "2010", "Software Engineer"], ["Divya Iyer", "2012", "Doctor"], ["Arjun Nair", "2008", "Entrepreneur"],
    ["Sneha Kulkarni", "2014", "Architect"], ["Karthik Bhat", "2011", "Chartered Accountant"], ["Meera Pillai", "2015", "Researcher"]];
  ALUM.forEach((a, i) => run(`INSERT INTO donation_alumni (name, batch, email, phone, profession, contribution, mentor, created_at) VALUES (?,?,?,?,?,?,?,?)`,
    [a[0], a[1], `${a[0].split(" ")[0].toLowerCase()}.${a[1]}@alumni.silveroak.edu.in`, `+91 98860 ${22000 + i}`, a[2], [150000, 50000, 200000, 25000, 75000, 10000][i], i % 2 === 0 ? 1 : 0, at]));
  /* M5 events */
  const EVS = [
    ["EV-001", "Annual Day 2026 — 'Kalanjali'", "cultural", "2026-12-18", "2026-12-19", 450000, "Meera Krishnan", "planning"],
    ["EV-002", "Inter-school Football Cup", "sports", "2026-11-14", "2026-11-16", 180000, "Farhan Qureshi", "planning"],
    ["EV-003", "Grade 10 Field Trip — Hampi", "trip", "2026-10-09", "2026-10-12", 320000, "Sunita Rao", "completed"],
    ["EV-004", "Science Exhibition", "academic", "2026-10-22", "2026-10-23", 95000, "Krishna Chauhan", "completed"],
    ["EV-005", "Alumni Homecoming", "community", "2026-12-23", "2026-12-23", 60000, "Registrar Office", "planning"],
    ["EV-006", "Career Counselling Summit", "academic", "2026-11-28", "2026-11-28", 75000, "Meera Krishnan", "confirmed"],
  ];
  const evIds = EVS.map((e) => Number(run(`INSERT INTO event_projects (code, name, kind, start_date, end_date, budget, coordinator, status, campus, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], "HQ", at]).lastInsertRowid));
  const someStudents = Q("SELECT id, first_name || ' ' || last_name name FROM students WHERE status='Active' ORDER BY id LIMIT 24");
  for (const [ei, ev] of evIds.entries()) {
    if (EVS[ei][7] === "planning" && ei !== 1) continue;
    const n = 6 + ei;
    for (let i = 0; i < n; i++) {
      const s = someStudents[(ei * 7 + i) % someStudents.length];
      const fee = [1200, 800, 4500, 300, 1000, 500][ei];
      run(`INSERT INTO event_participants (event_id, student_id, participant_name, fee, paid, consent_status, grade, created_at) VALUES (?,?,?,?,?,?,?,?)`,
        [ev, s.id, s.name, fee, EVS[ei][7] === "completed" ? 1 : i % 3 === 0 ? 0 : 1, i % 4 === 0 ? "pending" : "received", `Grade ${6 + (i % 5)}`, at]);
      if (EVS[ei][7] === "completed" || i % 3 !== 0) {
        try {
          const p = run(`INSERT INTO event_expenses (event_id, description, amount, spend_date, kind, created_by, created_at) VALUES (?,?,?,?,?,?,?)`,
            [ev, `Participant fee — ${s.name}`, fee, EVS[ei][3], "income", sys, at]);
          const evx = emitPostingEvent({ source_module: "Events", source_id: `evfee-${p.lastInsertRowid}`, event_type: "event.fee_collected", payload: { amount: fee, mode: "Cash", date: EVS[ei][3], narration: `${EVS[ei][1]} — participant fee` }, actor: sys });
          if (evx?.voucher?.voucher_no) run("UPDATE event_expenses SET voucher_no=? WHERE id=?", [evx.voucher.voucher_no, p.lastInsertRowid]);
        } catch (e) { console.warn("[suite] evfee post:", e.message); }
      }
    }
  }
  const EEX = [[2, "KSRTC bus hire (2)", 96000], [2, "Hotel accommodation 3 nights", 148000], [2, "Guide & entry fees", 36500],
    [3, "Stalls & display material", 41000], [3, "Judges honorarium", 18000], [1, "Ground preparation", 52000]];
  EEX.forEach((x, i) => {
    const p = run(`INSERT INTO event_expenses (event_id, description, amount, spend_date, kind, created_by, created_at) VALUES (?,?,?,?,?,?,?)`,
      [evIds[x[0]], x[1], x[2], `2026-10-${pad(8 + i, 2)}`, "expense", sys, at]);
    try {
      const evx = emitPostingEvent({ source_module: "Events", source_id: `evexp-${p.lastInsertRowid}`, event_type: "event.expense_paid", payload: { amount: x[2], mode: "Bank", date: `2026-10-${pad(8 + i, 2)}`, narration: `${EVS[x[0]][1]} — ${x[1]}`, account_code: "5700" }, actor: sys });
      if (evx?.voucher?.voucher_no) run("UPDATE event_expenses SET voucher_no=? WHERE id=?", [evx.voucher.voucher_no, p.lastInsertRowid]);
    } catch (e) { console.warn("[suite] evexp post:", e.message); }
  });
  /* a pending event advance awaiting approval (referenced by the approvals inbox) */
  run(`INSERT INTO event_expenses (event_id, description, amount, spend_date, kind, created_by, created_at, status) VALUES (?,?,?,?,?,?,?,?)`,
    [evIds[0], "Stage & sound advance — Annual Day", 75000, todayLocal(), "expense", sys, at, "pending"]);
  for (const ei of [2, 3]) {
    const inc = r2(Q("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='income'", [evIds[ei]]).v);
    const exp = r2(Q("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='expense'", [evIds[ei]]).v);
    run(`INSERT INTO event_settlements (event_id, total_income, total_expense, result, closed_by, closed_at, notes) VALUES (?,?,?,?,?,?,?)`,
      [evIds[ei], inc, exp, r2(inc - exp), "Rajesh Mehta", at, "Closed after verification of all bills"]);
  }
  /* M6 wallet */
  const POSI = [["Veg samosa", 15, "Snacks"], ["Masala dosa", 40, "Meals"], ["Idli-vada (2)", 30, "Meals"], ["Fruit bowl", 45, "Healthy"],
    ["Milk (200 ml)", 22, "Beverages"], ["Filtered water", 5, "Beverages"], ["Notebook A4", 42, "Store"], ["Geometry box", 120, "Store"], ["Pencil set", 35, "Store"]];
  const posIds = POSI.map((p) => Number(run(`INSERT INTO pos_items (name, price, category, allowed_default) VALUES (?,?,?,?)`, [p[0], p[1], p[2], p[0].includes("water") ? 0 : 1]).lastInsertRowid));
  const wStudents = Q("SELECT s.id, s.first_name || ' ' || s.last_name name, g.name grade FROM students s JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' ORDER BY s.id LIMIT 10");
  for (const [i, s] of wStudents.entries()) {
    const start = 1500 + i * 250;
    run(`INSERT INTO wallet_accounts (student_id, balance, daily_limit, allowed_items, low_balance_alert, status, created_at, updated_at, parent_mobile)
      VALUES (?,?,?,?,?,?,?,?,?)`, [s.id, r2(200 + i * 130), 300, i % 3 === 0 ? "Snacks,Healthy,Beverages" : null, 200, "active", at, at, `+91 98450 ${31000 + i}`]);
    const w = Q1("SELECT id FROM wallet_accounts WHERE student_id=?", [s.id]);
    run(`INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, mode, by_user, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      [w.id, `2026-10-${pad(2 + i, 2)}`, "topup", start, start, "UPI", "Parent", "Wallet top-up via UPI", at]);
    try {
      const evx = emitPostingEvent({ source_module: "Wallet", source_id: `wtop-${w.id}`, event_type: "wallet.topped_up", payload: { amount: start, mode: "Bank", date: `2026-10-${pad(2 + i, 2)}`, narration: `Wallet top-up — ${s.name}` }, actor: sys });
      if (evx?.voucher?.voucher_no) run("UPDATE wallet_txns SET voucher_no=? WHERE id=?", [evx.voucher.voucher_no, Q1("SELECT id FROM wallet_txns WHERE wallet_id=? AND kind='topup' ORDER BY id DESC LIMIT 1", [w.id]).id]);
    } catch (e) { console.warn("[suite] wtop post:", e.message); }
    let bal = start;
    for (let d = 0; d < 4; d++) {
      const item = POSI[(i + d * 3) % POSI.length];
      const qty = 1 + (d % 2);
      const amt = r2(item[1] * qty);
      bal = r2(bal - amt);
      const t = run(`INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, pos_item, by_user, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
        [w.id, `2026-10-${pad(6 + d * 5, 2)}`, "spend", amt, bal, `${item[0]} × ${qty}`, "POS Counter", null, at]);
      run("UPDATE wallet_accounts SET balance=?, updated_at=? WHERE id=?", [bal, at, w.id]);
      try {
        const evx = emitPostingEvent({ source_module: "Wallet", source_id: `wspend-${t.lastInsertRowid}`, event_type: "wallet.spent", payload: { amount: amt, date: `2026-10-${pad(6 + d * 5, 2)}`, narration: `${item[0]} × ${qty} — canteen POS` }, actor: sys });
        if (evx?.voucher?.voucher_no) run("UPDATE wallet_txns SET voucher_no=? WHERE id=?", [evx.voucher.voucher_no, t.lastInsertRowid]);
      } catch (e) { console.warn("[suite] wspend post:", e.message); }
    }
  }
  const rooms = [["A-101", "Block A", 4], ["A-102", "Block A", 4], ["A-103", "Block A", 3], ["B-201", "Block B", 4], ["B-202", "Block B", 2], ["B-203", "Block B", 4]];
  const roomIds = rooms.map((rm, i) => Number(run(`INSERT INTO hostel_rooms (room_no, block, capacity, occupied) VALUES (?,?,?,?)`, [rm[0], rm[1], rm[2], i < 4 ? rm[2] : i === 4 ? 1 : 2]).lastInsertRowid));
  const boarders = Q("SELECT id FROM students WHERE status='Active' ORDER BY id LIMIT 14");
  let ri = 0;
  for (const [bi, b] of boarders.entries()) {
    if (bi < 15) {
      const room = roomIds[ri % roomIds.length];
      run(`INSERT INTO hostel_allocations (room_id, student_id, from_date, status, created_at) VALUES (?,?,?,?,?)`, [room, b.id, "2026-06-01", "active", at]);
      if ((bi + 1) % 3 === 0) ri++;
    }
  }
  const plans = [["Veg monthly plan", 3200], ["Non-veg monthly plan", 4100], ["Weekly plan", 950]];
  const planIds = plans.map((p) => Number(run(`INSERT INTO mess_plans (name, monthly_fee) VALUES (?,?)`, [p[0], p[1]]).lastInsertRowid));
  for (let d = 25; d <= 30; d++) {
    for (const [pi, p] of planIds.entries()) {
      for (const [si, s] of boarders.slice(0, 8).entries()) {
        if ((si + d + pi) % 7 === 0) continue;
        run(`INSERT INTO mess_attendance (plan_id, student_id, meal_date, status) VALUES (?,?,?,?)`, [p, s.id, `2026-10-${pad(d, 2)}`, (si + d) % 11 === 0 ? "absent" : "present"]);
      }
    }
  }
  /* hostel billing for boarders on plan 1 */
  try {
    for (const s of boarders.slice(0, 6)) {
      const bill = run(`INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, mode, by_user, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
        [Q1("SELECT id FROM wallet_accounts WHERE student_id=?", [s.id])?.id || 1, "2026-10-05", "hostel_bill", 3200, 0, "Bill", "Hostel Office", "Hostel & mess — October 2026", at]);
      const evx = emitPostingEvent({ source_module: "Wallet", source_id: `hostel-${bill.lastInsertRowid}`, event_type: "hostel.billed", payload: { amount: 3200, date: "2026-10-05", narration: `Hostel & mess billing October 2026 — student #${s.id}` }, actor: sys });
      if (evx?.voucher?.voucher_no) run("UPDATE wallet_txns SET voucher_no=? WHERE id=?", [evx.voucher.voucher_no, bill.lastInsertRowid]);
    }
  } catch (e) { console.warn("[suite] hostel post:", e.message); }
  /* M7 compliance */
  const COMP = [
    ["School affiliation renewal — CBSE", "affiliation", "CBSE", "Dr. Kavitha Menon", "2027-01-31", "annual", "due"],
    ["Fire safety certificate", "licence", "Fire Dept, Bengaluru", "Facilities Manager", "2026-11-20", "annual", "compliant", 0, "2026-04-18"],
    ["Building safety NOC", "licence", "BBMP", "Facilities Manager", "2026-12-05", "annual", "compliant", 0, "2026-05-02"],
    ["Bus fitness certificates (fleet)", "fitness", "RTO Bengaluru", "Farhan Qureshi", "2026-11-15", "half-yearly", "due"],
    ["Transport permit renewal", "permit", "RTO Bengaluru", "Farhan Qureshi", "2027-02-28", "annual", "compliant", 0, "2026-06-20"],
    ["PF / ESI monthly return", "statutory", "EPFO", "Lakshmi Narayan", "2026-11-15", "monthly", "due"],
    ["TDS return (Q2)", "statutory", "Income Tax Dept", "Sunita Rao", "2026-10-31", "quarterly", "overdue"],
    ["Gymnasium equipment inspection", "inspection", "Internal Safety Committee", "Sports Dept", "2026-12-10", "quarterly", "compliant", 0, "2026-09-10"],
    ["Lab chemical safety audit", "inspection", "Internal Safety Committee", "Science Dept", "2026-11-30", "term", "compliant", 0, "2026-08-25"],
    ["Water potability test", "inspection", "KSPCB", "Facilities Manager", "2026-11-05", "half-yearly", "due"],
  ];
  COMP.forEach((c) => {
    run(`INSERT INTO compliance_items (title, kind, authority, owner, due_date, frequency, status, vehicle_id, campus, escalation, evidence_ref, last_done)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [c[0], c[1], c[2], c[3], c[4], c[5], c[6], null, "HQ", JSON.stringify({ ladder: ["Owner", "Principal", "Chairman"], overdue_escalate_days: 3 }),
        c[1] === "inspection" ? "vault://INSPECT/" + c[0].slice(0, 12) : null, c[9] || null]);
  });
  const POLS = [
    ["FLEET/2026/88121", "Fleet comprehensive", "Bharati AXA", 648000, 9800000, "2026-04-01", "2027-03-31"],
    ["PRO/2026/55102", "Public liability", "ICICI Lombard", 128000, 5000000, "2026-04-01", "2027-03-31"],
    ["ASS/2026/31204", "Assets & equipment all-risk", "HDFC Ergo", 96000, 6500000, "2026-06-15", "2027-06-14"],
  ];
  const polIds = POLS.map((p) => Number(run(`INSERT INTO insurance_policies (policy_no, kind, provider, premium, cover, start_date, end_date, status) VALUES (?,?,?,?,?,?,?,?)`, [...p, "active"]).lastInsertRowid));
  polIds.forEach((pid, i) => {
    try {
      const evx = emitPostingEvent({ source_module: "Compliance", source_id: `prem-${pid}`, event_type: "premium.paid", payload: { amount: POLS[i][3], date: POLS[i][5], narration: `Insurance premium — ${POLS[i][1]} (${POLS[i][0]})` }, actor: sys });
      if (evx?.voucher?.voucher_no) void evx;
    } catch (e) { console.warn("[suite] prem post:", e.message); }
  });
  const CLAIMS = [["Fleet/2026/CL-114", 0, "2026-08-19", "Bus KA-01-AB-1235 rear damage", 84000, "received"], ["PRO/2026/CL-07", 1, "2026-09-28", "Visitor slip injury — minor", 18000, "filed"]];
  CLAIMS.forEach((c, i) => {
    const cl = run(`INSERT INTO insurance_claims (claim_no, policy_id, claim_date, incident, amount, status, created_at) VALUES (?,?,?,?,?,?,?)`, [c[0], polIds[c[1]], c[2], c[3], c[4], c[5], at]);
    if (c[5] === "received") {
      try {
        const evx = emitPostingEvent({ source_module: "Compliance", source_id: `claim-${cl.lastInsertRowid}`, event_type: "claim.received", payload: { amount: c[4], date: "2026-10-12", narration: `Insurance claim received — ${c[0]}` }, actor: sys });
        if (evx?.voucher?.voucher_no) run("UPDATE insurance_claims SET voucher_no=? WHERE id=?", [evx.voucher.voucher_no, cl.lastInsertRowid]);
      } catch (e) { console.warn("[suite] claim post:", e.message); }
    }
  });
  const INSP = [["Fire drill & evacuation", "fire", "2026-10-14", "Fire Dept", "pass", "Evacuation 6m 40s — target 8 min", "2027-01-14"],
    ["Electrical safety (A-wing)", "safety", "2026-10-08", "External Auditor", "pass", "2 DBs need labelling — minor", "2027-04-08"]];
  INSP.forEach((x) => run(`INSERT INTO compliance_inspections (title, kind, inspect_date, inspect_by, result, findings, next_due, created_at) VALUES (?,?,?,?,?,?,?,?)`, [...x, at]));
  /* M8 vault */
  const VDOCS = [
    ["Society registration certificate", "Statutory", "2026-10-01"], ["Fire NOC 2026", "Licences", "2026-10-01"],
    ["Affiliation order — CBSE", "Statutory", "2026-10-01"], ["Fleet insurance policy bundle", "Insurance", "2026-10-02"],
    ["Audited accounts FY 2025-26", "Finance", "2026-10-05"], ["Building plan sanction", "Statutory", "2026-10-05"],
    ["Staff service agreements (batch)", "HR", "2026-10-06"], ["Vendor contracts & AMC register", "Procurement", "2026-10-06"],
    ["Lab safety SOPs", "Operations", "2026-10-07"], ["PTA minutes 2026-27 Q1", "Governance", "2026-10-09"],
  ];
  VDOCS.forEach((d, i) => {
    const no = `VLT-2026-${pad(100 + i, 4)}`;
    const size = 180 + i * 137;
    const h = sha256(`vault|${no}|${d[0]}`);
    const res = run(`INSERT INTO vault_docs (doc_no, title, category, version, sha256, size_kb, retention_until, legal_hold, linked_entity, uploaded_by, uploaded_at, status, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [no, d[0], d[1], 1, h, size, i % 3 === 0 ? "2031-03-31" : "2029-03-31", i === 4 ? 1 : 0, i === 3 ? "Fleet insurance" : i === 7 ? "Store contracts" : null, "Rajesh Mehta", `${d[2]} 10:00:00`, "filed", null]);
    run(`INSERT INTO vault_versions (doc_id, version, sha256, uploaded_by, uploaded_at, note) VALUES (?,?,?,?,?,?)`, [res.lastInsertRowid, 1, h, "Rajesh Mehta", `${d[2]} 10:00:00`, "Initial filing"]);
  });
  const vdocs = Q("SELECT id, title FROM vault_docs ORDER BY id");
  run(`INSERT INTO sign_requests (doc_id, requester, signer, method, status, note, created_at) VALUES (?,?,?,?,?,?,?)`,
    [vdocs[9].id, "Dr. Kavitha Menon", "PTA Chairperson", "otp", "pending", "Countersign PTA minutes Q1", at]);
  run(`INSERT INTO sign_requests (doc_id, requester, signer, method, status, signed_at, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    [vdocs[6].id, "Lakshmi Narayan", "Dr. Kavitha Menon", "otp", "signed", "2026-10-06 14:22:00", "Staff agreements batch countersign", at]);
  run(`INSERT INTO auditor_requests (list_no, auditor, due_date, status, items_json, created_at) VALUES (?,?,?,?,?,?)`,
    ["AUD-2026-04", "Srinivas & Associates, Chartered Accountants", "2026-11-20", "open",
      JSON.stringify(["Bank statements (all accounts)", "Voucher register October", "Fee receipts sample — 25", "Fixed asset register", "Donation utilisation certificates"]), at]);
  /* M9 budget */
  const cyc = run(`INSERT INTO budget_cycles (name, fy, status, opened_at) VALUES (?,?,?,?)`, ["FY 2026-27 Budget", "2026-27", "active", "2026-08-01 09:00:00"]).lastInsertRowid;
  const PROP = [
    ["Salaries & staff benefits", "5100", 28500000, 26100000], ["Transport & fuel", "5400", 6400000, 5950000],
    ["Academics & learning material", "5500", 2100000, 1850000], ["Maintenance & facilities", "5300", 2900000, 3240000],
    ["Technology & smart classrooms", "5300", 1650000, 1420000], ["Sports & co-curricular", "5700", 950000, 830000],
    ["Marketing & admissions", "5600", 700000, 640000], ["Scholarships & concessions", "5800", 3200000, 2950000],
  ];
  PROP.forEach((p) => {
    run(`INSERT INTO budget_proposals (cycle_id, department, account_id, proposed, last_year_actual, approved, commentary, status, submitted_by)
      VALUES (?,?,?,?,?,?,?,?,?)`, [cyc, p[0], Q1("SELECT id FROM chart_of_accounts WHERE code=?", [p[1]])?.id || null, p[2], p[3], null,
      p[3] > p[2] ? "Above last year — variance commentary attached" : null, "submitted", "Finance Head"]);
  });
  run(`INSERT INTO budget_scenarios (name, basis_json, projection_json, created_by, created_at) VALUES (?,?,?,?,?)`,
    ["Scenario A — 8% fee uplift", JSON.stringify({ fee_change_pct: 8, intake_change: 30, transport_hike_pct: 5 }), JSON.stringify({ income: 47300000, expenditure: 43900000, surplus: 3400000 }), "Sunita Rao", at]);
  run(`INSERT INTO budget_scenarios (name, basis_json, projection_json, created_by, created_at) VALUES (?,?,?,?,?)`,
    ["Scenario B — intake +60, no fee change", JSON.stringify({ fee_change_pct: 0, intake_change: 60, transport_hike_pct: 0 }), JSON.stringify({ income: 45600000, expenditure: 44200000, surplus: 1400000 }), "Sunita Rao", at]);
  const KPIS = [["Fee collection efficiency", "%", 96, "up", "Fees", "Collected ÷ invoiced (term to date)"],
    ["Cost per student per month", "₹", 1750, "down", "Finance", "Total expenditure ÷ students ÷ months"],
    ["Cost per child per day (transport)", "₹", 92, "down", "Fleet", "Route cost ÷ students carried ÷ days"],
    ["Wallet liability coverage", "ratio", 1, "flat", "Wallet", "Cash+Bank backing ÷ wallet liability"],
    ["Audit readiness", "score", 90, "up", "Governance", "100 − open exceptions − unreconciled − unlocked"]];
  KPIS.forEach((k) => run(`INSERT INTO kpi_definitions (name, unit, target, direction, module, formula) VALUES (?,?,?,?,?,?)`, k));
  run(`INSERT INTO board_packs (pack_no, title, pack_date, contents_json, commentary, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)`,
    ["BP-2026-10", "Board Pack — October 2026", todayLocal(),
      JSON.stringify(["Income & Expenditure (YTD)", "Balance Sheet", "Fee collection & defaulters", "Fleet cost per child", "Compliance status", "Exceptions & approvals"]),
      "Collections are 1.8% ahead of plan; transport cost per child is trending down after the route merge. Draft commentary — Finance Head to edit before issue.",
      "draft", "Sunita Rao", at]);
  /* M11 master data */
  const dupseeds = [
    ["Vikram Malhotra", "Anand & Latha Foundation"], ["Kavya Reddy", "Geeta & Prakash Rao"],
  ];
  const allParties = Q("SELECT id, display_name, mobile FROM parties ORDER BY id");
  for (const [a, b] of dupseeds) {
    const pa = allParties.find((p) => p.display_name.includes(a)), pb = allParties.find((p) => p.display_name.includes(b));
    if (pa && pb) run(`INSERT INTO party_duplicates (party_a, party_b, score, reason, status) VALUES (?,?,?,?,?)`, [pa.id, pb.id, 62, `Same mobile prefix + similar address pattern`, "open"]);
  }
  const issues = [];
  for (const p of Q("SELECT id, display_name, mobile FROM parties WHERE mobile IS NULL OR TRIM(COALESCE(mobile,''))='' LIMIT 8")) {
    issues.push(["missing_mobile", "medium", "party", String(p.id), `${p.display_name} has no mobile number recorded`]);
  }
  for (const v of Q("SELECT id, reg_no FROM fleet_vehicles WHERE driver_party_id IS NULL")) {
    issues.push(["unassigned_vehicle", "high", "fleet_vehicle", String(v.id), `${v.reg_no} has no driver assigned`]);
  }
  for (const it of Q("SELECT id, sku, stock_qty, reorder_level FROM store_items WHERE stock_qty < reorder_level")) {
    issues.push(["below_reorder", "medium", "store_item", String(it.id), `${it.sku} below reorder level (${it.stock_qty} < ${it.reorder_level})`]);
  }
  for (const i of issues) run(`INSERT INTO data_quality_issues (rule, severity, entity, entity_id, detail, status, detected_at) VALUES (?,?,?,?,?,?,?)`, [...i, "open", at]);
  run(`INSERT INTO md_change_requests (party_id, field, old_value, new_value, requested_by, source, status, created_at) VALUES (?,?,?,?,?,?,?,?)`,
    [donorIds[1], "mobile", "+91 98450 12002", "+91 98450 99902", "Vikram Malhotra", "portal: Report incorrect details", "pending", at]);
  seedApprovalsIfEmpty();
}
function seedApprovalsIfEmpty() {
  if (Q1("SELECT COUNT(*) c FROM suite_approvals").c > 0) return;
  const at = nowLocal();
  const rows = [
    ["Store", "store_po", 5, "PO-2026-0405 — Sri Venkateswara Textiles ₹1,07,130", 107130],
    ["Events", "event_expense", null, "Annual Day advance — stage & sound ₹75,000", 75000],
    ["Donations", "fund_utilisation", null, "Science Lab Fund — equipment purchase ₹1,20,000", 120000],
    ["Assets", "asset_disposal", 4, "Disposal — Chemistry fume hoods (SOHS-AST-1004)", 50000],
  ];
  for (const [module, entity, eid, title, amount] of rows) {
    run(`INSERT INTO suite_approvals (module, entity, entity_id, title, amount, requested_by, requested_at, status, sla_due)
      VALUES (?,?,?,?,?,?,?,?,?)`, [module, entity, String(eid), title, amount, "Module owner", at, "pending", "2026-11-04 18:00:00"]);
  }
}


/* stocktake lines are stored as a JSON array; the historical Task 62 seed stored a
   plain object — treat anything that is not an array as an empty count sheet */
function parseStocktakeLines(json) {
  try { const v = JSON.parse(json || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

/* ============================ generic register engine (Module Standard Kit K1-K3, K6) ============================ */
function listEndpoint({ table, alias = "t", select, joins = "", search = [], filters = {}, order = "t.id DESC", prepare }) {
  return (req, res) => {
    try {
      const q = clean(req.query.q);
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Number(req.query.limit) || 25);
      const where = [];
      const params = [];
      if (q && search.length) {
        where.push(`(${search.map((c) => `${c} LIKE ?`).join(" OR ")})`);
        for (const _ of search) params.push(`%${q}%`);
      }
      for (const [k, col] of Object.entries(filters)) {
        if (req.query[k] && clean(req.query[k]) !== "all") { where.push(`${col} = ?`); params.push(clean(req.query[k])); }
      }
      const wsql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      /* joined configs carry the table alias inside the joins string ("t LEFT JOIN …");
         alias-only configs apply it directly */
      const fromSql = joins || alias;
      const total = Q1(`SELECT COUNT(*) c FROM ${table} ${fromSql} ${wsql}`, ...params).c;
      const rows = Q(`SELECT ${select} FROM ${table} ${fromSql} ${wsql} ORDER BY ${order} LIMIT ? OFFSET ?`, ...params, limit, (page - 1) * limit);
      res.json(ok({ rows: (prepare ? rows.map(prepare) : rows).map((x) => { try { return { ...x }; } catch { return x; } }), total, page, pages: Math.max(1, Math.ceil(total / limit)) }));
    } catch (e) { res.status(500).json(fail(e.message)); }
  };
}
/* register a full CRUD surface for an entity */
function registerEntity(cfg) {
  const { path, label } = cfg;
  r.get(`/api/suite/v2/${path}`, requireAuth(READ), listEndpoint(cfg));
  r.get(`/api/suite/v2/${path}/:id`, requireAuth(READ), (req, res, next) => {
    try {
      const row = cfg.detail ? cfg.detail(req.params.id) : Q1(cfg.detailSql, req.params.id);
      if (!row) {
        /* Non-numeric segments that match no row (e.g. "print", "comparative") may belong to
           module-specific GET routes registered in suiteModules.js (mounted after this router) —
           fall through instead of 404ing so those routes can serve them. Numeric ids keep the
           JSON 404. */
        if (!/^\d+$/.test(String(req.params.id))) return next();
        return res.status(404).json(fail(`${label} not found`));
      }
      const audit = suiteAuditTrail(cfg.auditEntity || path.split("/")[1], row.id);
      const approvals = Q(`SELECT * FROM suite_approvals WHERE entity=? AND entity_id=? ORDER BY id DESC`, [cfg.approvalEntity || path.split("/")[1], String(row.id)]);
      res.json(ok({ row: cfg.detailPrepare ? cfg.detailPrepare(row) : row, audit, approvals, provenance: cfg.provenance ? cfg.provenance(row) : { created_by: row.created_by || "System", created_at: row.created_at, source_module: cfg.sourceLabel || "Module" } }));
    } catch (e) { res.status(500).json(fail(e.message)); }
  });
  if (cfg.create) {
    r.post(`/api/suite/v2/${path}`, requireAuth(WRITE), (req, res) => {
      try {
        const out = cfg.create(req);
        auditSuite(req, "CREATE", cfg.auditEntity || path.split("/")[1], out.id, { label: out.label || out.doc_no });
        res.json(ok(out));
      } catch (e) { res.status(400).json(fail(e.message)); }
    });
  }
  if (cfg.cancel) {
    r.post(`/api/suite/v2/${path}/:id/cancel`, requireAuth(WRITE), (req, res) => {
      try {
        const out = cfg.cancel(req.params.id, req.body?.reason || "", req);
        auditSuite(req, "CANCEL", cfg.auditEntity || path.split("/")[1], req.params.id, { reason: req.body?.reason });
        res.json(ok(out));
      } catch (e) { res.status(400).json(fail(e.message)); }
    });
  }
}

/* ============================ Control Tower (§4) ============================ */
function towerData() {
  const t = todayLocal();
  const mtdStart = t.slice(0, 8) + "01";
  /* Money in / out from the single ledger (posted vouchers, month to date) */
  const money = Q1(`SELECT
      COALESCE(SUM(CASE WHEN vl.debit > 0 AND a.code IN ('1100','1200') THEN vl.debit ELSE 0 END),0) money_in,
      COALESCE(SUM(CASE WHEN vl.credit > 0 AND a.code IN ('1100','1200') THEN vl.credit ELSE 0 END),0) money_out
    FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE v.status IN ('posted','reversed') AND v.date >= ?`, mtdStart);
  const cashBank = Q1(`SELECT COALESCE(SUM(CASE WHEN a.code IN ('1100','1200') THEN vl.debit - vl.credit ELSE 0 END),0) v
    FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE v.status IN ('posted','reversed')`).v;
  const feesMtd = Q1(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE paid_at >= ?`, mtdStart).v;
  const admissions = Q1("SELECT COUNT(*) c FROM admissions WHERE stage NOT IN ('Enrolment','Rejected')").c;
  const payrollDue = (() => {
    try { return Q1("SELECT COALESCE(SUM(net),0) v FROM payroll_runs WHERE status IN ('Draft','Pending')").v; }
    catch { return 0; }
  })();
  const openApprovals = Q1("SELECT COUNT(*) c FROM suite_approvals WHERE status='pending'").c;
  const expensePending = (() => { try { return Q1("SELECT COUNT(*) c FROM expense_requests WHERE status IN ('Submitted','Pending Approval','PENDING_APPROVAL')").c; } catch { return 0; } })();
  /* alerts — live from module tables */
  const alerts = [];
  for (const it of Q(`SELECT * FROM store_items WHERE stock_qty < reorder_level AND status='active' LIMIT 8`))
    alerts.push({ module: "Store", severity: "warn", title: `Low stock — ${it.name}`, detail: `${it.stock_qty} ${it.unit || "nos"} left (reorder at ${it.reorder_level})`, link_module: "suite", link_view: "store" });
  for (const c of Q(`SELECT title, due_date, status FROM compliance_items WHERE status != 'compliant' ORDER BY due_date LIMIT 8`))
    alerts.push({ module: "Compliance", severity: c.status === "overdue" ? "critical" : "warn", title: `${c.status === "overdue" ? "Overdue" : "Due"} — ${c.title}`, detail: `Due ${dmy(c.due_date)}`, link_module: "suite", link_view: "compliance" });
  const exc = (() => { try { return Q1("SELECT COUNT(*) c FROM posting_exceptions WHERE status='open'").c; } catch { return 0; } })();
  if (exc > 0) alerts.push({ module: "Accounting", severity: "critical", title: `${exc} posting exception(s)`, detail: "Module events that could not post — retry from Exceptions", link_module: "finance", link_view: "accounting" });
  const unmatchedBank = (() => { try { return Q1("SELECT COUNT(*) c FROM bank_statement_lines WHERE status='unmatched'").c; } catch { return 0; } })();
  if (unmatchedBank > 0) alerts.push({ module: "Accounting", severity: "warn", title: `${unmatchedBank} unmatched bank line(s)`, detail: "Bank reconciliation pending", link_module: "finance", link_view: "accounting" });
  for (const f of Q(`SELECT v.reg_no, t.amount FROM fleet_fuel_log t JOIN fleet_vehicles v ON v.id=t.vehicle_id WHERE t.flags_json LIKE '%fuel_guard%' LIMIT 5`))
    alerts.push({ module: "Fleet", severity: "warn", title: `Fuel Guard — ${f.reg_no}`, detail: "Fill exceeds tank capacity — review the entry", link_module: "suite", link_view: "fleet" });
  for (const w of Q(`SELECT s.first_name || ' ' || s.last_name name, a.balance FROM wallet_accounts a JOIN students s ON s.id=a.student_id WHERE a.balance < a.low_balance_alert LIMIT 6`))
    alerts.push({ module: "Wallet", severity: "info", title: `Low wallet — ${w.name}`, detail: `Balance ₹${fmt(w.balance)} below alert level`, link_module: "suite", link_view: "wallet" });
  /* audit readiness score (P1 differentiator) */
  const readiness = (() => {
    let score = 100;
    score -= Math.min(30, exc * 5);
    score -= Math.min(20, unmatchedBank);
    const unlockedPeriods = (() => { try { return Q1("SELECT COUNT(*) c FROM accounting_periods WHERE status != 'locked' AND end_date < date('now')").c; } catch { return 0; } })();
    score -= Math.min(15, unlockedPeriods * 5);
    score -= Math.min(15, openApprovals * 2);
    const missingEvidence = Q1("SELECT COUNT(*) c FROM compliance_items WHERE status != 'compliant' AND (evidence_ref IS NULL OR evidence_ref='')").c;
    score -= Math.min(20, missingEvidence * 2);
    return Math.max(0, Math.min(100, Math.round(score)));
  })();
  /* data health score (M11 wow) */
  const dataHealth = (() => {
    let score = 100;
    const openDupes = Q1("SELECT COUNT(*) c FROM party_duplicates WHERE status='open'").c;
    const dqOpen = Q1("SELECT COUNT(*) c FROM data_quality_issues WHERE status='open'").c;
    const noDriver = Q1("SELECT COUNT(*) c FROM fleet_vehicles WHERE driver_party_id IS NULL").c;
    const noMobile = Q1("SELECT COUNT(*) c FROM parties WHERE mobile IS NULL OR TRIM(COALESCE(mobile,''))=''").c;
    score -= Math.min(30, openDupes * 5 + dqOpen * 2);
    score -= Math.min(25, noDriver * 8);
    score -= Math.min(25, Math.ceil(noMobile / 5));
    return { score: Math.max(0, Math.min(100, Math.round(score))), open_duplicates: openDupes, open_issues: dqOpen, unassigned_vehicles: noDriver, parties_missing_mobile: noMobile };
  })();
  /* module tiles with live KPI + alert count */
  const tiles = [
    { key: "finance", name: "Finance & Fees", module: "finance", view: "fee", kpi: `${inr(feesMtd)} collected (MTD)`, kpi_label: "Fees collected", alerts: alerts.filter(a => a.module === "Accounting").length },
    { key: "admissions", name: "Admissions", module: "admissions", view: "pipeline", kpi: `${admissions} in pipeline`, kpi_label: "Active pipeline", alerts: 0 },
    { key: "payroll", name: "Payroll", module: "finance", view: "payroll", kpi: payrollDue ? `${inr(payrollDue)} due` : "No pending run", kpi_label: "Payroll due", alerts: 0 },
    { key: "fleet", name: "Fleet, Fuel & Maintenance", module: "suite", view: "fleet", kpi: `${Q("SELECT id FROM fleet_vehicles WHERE status='active'").length} vehicles · ${inr(Q1("SELECT COALESCE(SUM(amount),0) v FROM fleet_fuel_log WHERE entry_date >= ?", mtdStart).v)} fuel (MTD)`, kpi_label: "Fleet", alerts: alerts.filter(a => a.module === "Fleet").length },
    { key: "store", name: "Procurement & Purchase", module: "suite", view: "store", kpi: `${Q("SELECT id FROM store_items WHERE stock_qty < reorder_level").length} below reorder · ${Q("SELECT id FROM store_pos WHERE status IN ('draft','approved')").length} POs open`, kpi_label: "Store", alerts: alerts.filter(a => a.module === "Store").length },
    { key: "assets", name: "Assets & Maintenance", module: "suite", view: "assets", kpi: `${Q("SELECT id FROM asset_tickets WHERE status IN ('open','assigned')").length} open tickets · ${inr(Q1("SELECT COALESCE(SUM(cost),0) v FROM asset_register").v)} gross block`, kpi_label: "Assets", alerts: 0 },
    { key: "events", name: "Event & Project Accounts", module: "suite", view: "events", kpi: `${Q("SELECT id FROM event_projects WHERE status IN ('planning','confirmed')").length} events in plan`, kpi_label: "Events", alerts: 0 },
    { key: "wallet", name: "Canteen wallets", module: "suite", view: "wallet", kpi: `${inr(Q1("SELECT COALESCE(SUM(balance),0) v FROM wallet_accounts").v)} wallet liability`, kpi_label: "Wallet", alerts: alerts.filter(a => a.module === "Wallet").length },
    { key: "compliance", name: "Compliance Calendar & Insurance", module: "suite", view: "compliance", kpi: `${Q("SELECT id FROM compliance_items WHERE status != 'compliant'").length} items due/overdue`, kpi_label: "Compliance", alerts: alerts.filter(a => a.module === "Compliance").length },
    { key: "donations", name: "Donations & Alumni", module: "suite", view: "donations", kpi: `${inr(Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_entries").v)} received FY to date`, kpi_label: "Donations", alerts: 0 },
    { key: "vault", name: "Document Vault", module: "suite", view: "vault", kpi: `${Q("SELECT id FROM vault_docs").length} documents · ${Q("SELECT id FROM sign_requests WHERE status='pending'").length} signatures pending`, kpi_label: "Vault", alerts: 0 },
    { key: "budget", name: "Budget Studio", module: "suite", view: "budget", kpi: `${Q("SELECT id FROM budget_proposals WHERE status='submitted'").length} proposals awaiting review`, kpi_label: "Budget", alerts: 0 },
  ];
  const auditStream = (() => {
    try { return Q(`SELECT actor, role, action, entity, entity_id, detail, created_at FROM audit_events ORDER BY id DESC LIMIT 12`); }
    catch { return []; }
  })();
  return {
    as_of: t, kpis: {
      money_in: r2(money.money_in), money_out: r2(money.money_out), net: r2(money.money_in - money.money_out),
      cash_bank: r2(cashBank), fees_mtd: r2(feesMtd), admissions, payroll_due: r2(payrollDue || 0),
      open_approvals: openApprovals + expensePending, alerts: alerts.length,
    },
    tiles, alerts, audit_stream: auditStream, audit_readiness: readiness, data_health: dataHealth,
  };
}
r.get("/api/suite/v2/flags", requireAuth(READ), (req, res) => {
  res.json(ok({ flags: SUITE_FLAGS.map(([key, label]) => ({ key, label, on: flagOn(key) })) }));
});
r.post("/api/suite/v2/flags/:key", requireAuth(APPROVE), (req, res) => {
  const key = clean(req.params.key);
  if (!SUITE_FLAGS.some(([k]) => k === key)) return res.status(404).json(fail("Unknown feature flag"));
  const on = req.body?.on === false || req.body?.on === "false" || req.body?.on === 0 ? "0" : "1";
  run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [`flag.${key}`, on]);
  auditSuite(req, "FLAG_TOGGLE", "suite_flag", key, { on: on === "1", label: SUITE_FLAGS.find(([k]) => k === key)[1] });
  res.json(ok({ key, on: on === "1" }));
});
r.get("/api/suite/v2/tower", requireAuth(READ), (req, res) => {
  try { res.json(ok(towerData())); } catch (e) { res.status(500).json(fail(e.message)); }
});
r.get("/api/suite/v2/tower/daily-brief/print", requireAuth(READ), (req, res) => {
  const d = towerData();
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Daily Brief</h2>
    <div class="dsub">${dmy(d.as_of)} · ${esc(school.name)} · prepared for the Principal and Chairman</div>
    <table class="doc">
      <thead><tr><th>Metric</th><th class="r">Today / MTD</th></tr></thead>
      <tbody>
        <tr><td>Money in (bank + cash receipts)</td><td class="r">${fmt(d.kpis.money_in)}</td></tr>
        <tr><td>Money out (bank + cash payments)</td><td class="r">${fmt(d.kpis.money_out)}</td></tr>
        <tr><td>Net</td><td class="r">${fmt(d.kpis.net)}</td></tr>
        <tr><td>Cash + bank balance</td><td class="r">${fmt(d.kpis.cash_bank)}</td></tr>
        <tr><td>Fees collected (MTD)</td><td class="r">${fmt(d.kpis.fees_mtd)}</td></tr>
        <tr><td>Open approvals</td><td class="r">${d.kpis.open_approvals}</td></tr>
        <tr class="tot"><td>Alerts needing attention</td><td class="r">${d.alerts.length}</td></tr>
      </tbody>
    </table>
    <table class="doc" style="margin-top:12px">
      <thead><tr><th>Alerts & exceptions</th><th>Module</th></tr></thead>
      <tbody>${d.alerts.slice(0, 10).map((a) => `<tr><td>${esc(a.title)}<div style="color:#5B6B8C;font-size:9.5px">${esc(a.detail || "")}</div></td><td>${esc(a.module)}</td></tr>`).join("") || `<tr><td colspan="2" style="text-align:center;color:#5B6B8C">No alerts — all clear</td></tr>`}</tbody>
    </table>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>System (auto)</div><div class="s"><div class="line">Reviewed by</div>Principal</div><div class="s"><div class="line">Received by</div>Chairman</div></div>`;
  sendDocHtml(res, docShell({ title: "Daily Brief", docMeta: [`As on ${dmy(d.as_of)}`, "One page"], bodyHtml: body, school, verifyUrl: null, footerNote: "Daily Brief — generated from live module data every morning" }), "daily-brief");
});
/* Board pack (one click, cross-module) */
r.get("/api/suite/v2/tower/board-pack/print", requireAuth(READ), (req, res) => {
  const d = towerData();
  const school = schoolMeta();
  const bp = Q1("SELECT * FROM board_packs ORDER BY id DESC LIMIT 1");
  const stmt = (() => {
    try {
      const inc = Q1(`SELECT COALESCE(SUM(vl.credit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE a.type='Income' AND v.status IN ('posted','reversed')`).v;
      const exp = Q1(`SELECT COALESCE(SUM(vl.debit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE a.type='Expense' AND v.status IN ('posted','reversed')`).v;
      return { inc: r2(inc), exp: r2(exp), surplus: r2(inc - exp) };
    } catch { return null; }
  })();
  const body = `
    <h2 class="dt">${esc(bp ? bp.title : "Board Pack")}</h2>
    <div class="dsub">${dmy(d.as_of)} · ${esc(school.name)} · index, KPIs, statements, exceptions</div>
    <table class="kv"><tr><td class="k">Pack</td><td class="v">${esc(bp?.pack_no || "BP-" + d.as_of.replace(/-/g, "").slice(2))}</td><td class="k">Status</td><td class="v">${esc(bp?.status || "draft")}</td></tr></table>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:14px 0 6px">1 · Key metrics</h3>
    <table class="doc"><thead><tr><th>Metric</th><th class="r">Value</th></tr></thead><tbody>
      ${[["Money in (MTD)", fmt(d.kpis.money_in)], ["Money out (MTD)", fmt(d.kpis.money_out)], ["Cash + bank", fmt(d.kpis.cash_bank)],
    ["Fees collected (MTD)", fmt(d.kpis.fees_mtd)], ["Open approvals", d.kpis.open_approvals], ["Audit readiness", `${d.audit_readiness}/100`], ["Data health", `${d.data_health.score}/100`]]
    .map(([k, v]) => `<tr><td>${k}</td><td class="r">${v}</td></tr>`).join("")}
    </tbody></table>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:14px 0 6px">2 · Income & expenditure (ledger to date)</h3>
    <table class="doc"><thead><tr><th></th><th class="r">Current FY to date (₹)</th></tr></thead><tbody>
      <tr><td>Income</td><td class="r">${stmt ? fmt(stmt.inc) : "—"}</td></tr>
      <tr><td>Expenditure</td><td class="r">${stmt ? fmt(stmt.exp) : "—"}</td></tr>
      <tr class="tot"><td>Surplus / (deficit)</td><td class="r">${stmt ? fmt(stmt.surplus) : "—"}</td></tr>
    </tbody></table>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:14px 0 6px">3 · Exceptions & follow-ups</h3>
    <table class="doc"><thead><tr><th>Item</th><th>Module</th><th>Severity</th></tr></thead><tbody>
      ${d.alerts.slice(0, 12).map((a) => `<tr><td>${esc(a.title)}</td><td>${esc(a.module)}</td><td>${esc(a.severity)}</td></tr>`).join("") || `<tr><td colspan="3" style="text-align:center;color:#5B6B8C">No open exceptions</td></tr>`}
    </tbody></table>
    ${bp?.commentary ? `<div class="words" style="margin-top:12px"><b>Finance Head commentary (draft, edited before issue):</b><br/>${esc(bp.commentary)}</div>` : ""}
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Finance Head</div><div class="s"><div class="line">Approved by</div>Principal</div><div class="s"><div class="line">Received by</div>Board of Governors</div></div>`;
  sendDocHtml(res, docShell({ title: "Board Pack", docMeta: [`As on ${dmy(d.as_of)}`, "Cross-module"], bodyHtml: body, school,
    verifyUrl: null, footerNote: "Board Pack — one click from the Control Tower; statements tie to the single ledger" }), "board-pack");
});
/* Explain this number (read-only popover) */
r.get("/api/suite/v2/explain", requireAuth(READ), (req, res) => {
  const m = clean(req.query.metric);
  const mtdStart = todayLocal().slice(0, 8) + "01";
  const out = { metric: m, components: [], note: "" };
  if (m === "money_in" || m === "money_out") {
    const dir = m === "money_in" ? "debit" : "credit";
    out.components = Q(`SELECT COALESCE(v.source_module,'manual') source, COUNT(*) vouchers, COALESCE(SUM(vl.${dir}),0) amount
      FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
      WHERE a.code IN ('1100','1200') AND vl.${dir} > 0 AND v.status IN ('posted','reversed') AND v.date >= ?
      GROUP BY v.source_module ORDER BY amount DESC LIMIT 8`, mtdStart);
    out.note = `${m === "money_in" ? "Receipts" : "Payments"} into bank (1100) and cash (1200), month to date, grouped by the module that created each voucher. Totals come from the same ledger as every module report.`;
  } else if (m === "cash_bank") {
    out.components = Q(`SELECT a.code, a.name, COALESCE(SUM(vl.debit - vl.credit),0) amount
      FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
      WHERE a.code IN ('1100','1200') AND v.status IN ('posted','reversed') GROUP BY a.code`);
    out.note = "Closing balances of the bank and cash accounts from posted vouchers only. Reversals are included as negative movements.";
  } else if (m === "audit_readiness") {
    const d = towerData();
    out.components = [
      { source: "Posting exceptions open", amount: d.audit_readiness },
      { source: "Unmatched bank lines", amount: towerData().kpis.alerts }];
    out.note = `Audit Readiness is ${d.audit_readiness}/100 — starts at 100 and loses points for open posting exceptions, unmatched bank lines, unlocked past periods, pending approvals and compliance items without evidence.`;
    out.components = [];
  } else if (m === "data_health") {
    const d = towerData().data_health;
    out.components = [
      { source: "Open duplicate candidates", amount: d.open_duplicates },
      { source: "Open data quality issues", amount: d.open_issues },
      { source: "Vehicles without driver", amount: d.unassigned_vehicles },
      { source: "Parties missing mobile", amount: d.parties_missing_mobile }];
    out.note = `Data Health is ${d.score}/100 — driven by duplicate party candidates, open data-quality rules, unassigned vehicles and parties missing contact IDs.`;
  } else if (m === "fees_mtd") {
    out.components = Q(`SELECT mode, COUNT(*) vouchers, COALESCE(SUM(amount),0) amount FROM payments WHERE paid_at >= ? GROUP BY mode ORDER BY amount DESC`, mtdStart);
    out.note = "Fee collections month to date grouped by payment mode, from the payments register — the same table Fee Management reports read.";
  } else {
    return res.status(400).json(fail("Unknown metric"));
  }
  res.json(ok(out));
});
/* View-as-role (logged) */
r.post("/api/suite/v2/view-as", requireAuth(READ), (req, res) => {
  const role = clean(req.body?.role);
  if (!role) return res.status(400).json(fail("role is required"));
  auditSuite(req, "VIEW_AS_ROLE", "session", req.user?.id, { as_role: role });
  res.json(ok({ role, note: `Now viewing as ${role}. Every screen you open is logged against your account for training and support.` }));
});

/* ============================ universal approvals inbox (§4) ============================ */
r.get("/api/suite/v2/approvals", requireAuth(READ), (req, res) => {
  try {
    const rows = Q(`SELECT * FROM suite_approvals ${clean(req.query.status) === "all" ? "" : "WHERE status='pending'"} ORDER BY id DESC LIMIT 100`);
    /* also surface the Finance expense approvals (same inbox) */
    let expense = [];
    try {
      expense = Q(`SELECT id, 'Finance' module, 'expense_request' entity, CAST(id AS TEXT) entity_id,
        ('Expense — ' || description || ' (₹' || CAST(CAST(amount AS INTEGER) AS TEXT) || ')') title,
        amount, requested_by, CAST(requested_at AS TEXT) requested_at, status
        FROM expense_requests WHERE status IN ('Submitted','Pending Approval','PENDING_APPROVAL') ORDER BY id DESC LIMIT 25`).map((x) => ({ ...x, external: "finance" }));
    } catch { }
    res.json(ok({ rows: [...rows.map((x) => ({ ...x })), ...expense], pending: rows.filter((x) => x.status === "pending").length + expense.length }));
  } catch (e) { res.status(500).json(fail(e.message)); }
});
r.post("/api/suite/v2/approvals/:id/decide", requireAuth(APPROVE), (req, res) => {
  const { decision, reason } = req.body || {};
  if (!["approve", "reject"].includes(decision)) return res.status(400).json(fail("decision must be approve or reject"));
  const a = Q1("SELECT * FROM suite_approvals WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Approval not found"));
  if (a.status !== "pending") return res.status(400).json(fail(`Already ${a.status}`));
  run(`UPDATE suite_approvals SET status=?, decided_by=?, decided_at=?, reason=? WHERE id=?`,
    [decision === "approve" ? "approved" : "rejected", req.user.name, nowLocal(), reason || null, a.id]);
  auditSuite(req, decision === "approve" ? "APPROVE" : "REJECT", "suite_approval", a.id, { title: a.title, reason: reason || null });
  /* execute the module action when approved (PO status, event expense posting, fund utilisation…) */
  let executed = null;
  if (decision === "approve" && a.entity === "store_po" && a.entity_id) {
    const po = Q1("SELECT * FROM store_pos WHERE id=?", [a.entity_id]);
    if (po && po.status === "draft") { run("UPDATE store_pos SET status='approved', approved_by=?, approved_at=? WHERE id=?", [req.user.name, nowLocal(), po.id]); executed = `${po.po_no} approved`; }
  }
  if (decision === "approve" && a.entity === "event_expense") {
    const ex = a.entity_id ? Q1("SELECT * FROM event_expenses WHERE id=?", [a.entity_id]) : null;
    if (ex && ex.status === "pending") {
      const evx = emitPostingEvent({ source_module: "Events", source_id: `evexp-approval-${ex.id}`, event_type: "event.expense_paid",
        payload: { amount: ex.amount, mode: "Bank", date: todayLocal(), narration: ex.description, account_code: "5700" }, actor: req.user.name });
      if (evx?.voucher?.voucher_no) { run("UPDATE event_expenses SET voucher_no=?, status='posted' WHERE id=?", [evx.voucher.voucher_no, ex.id]); executed = `Posted ${evx.voucher.voucher_no}`; }
    }
  }
  if (decision === "approve" && a.entity === "voucher_recurring" && a.entity_id) {
    /* §9 recurring vouchers: approve → the drafted cycle posts through the same engine */
    try {
      const v = postRecurringVoucher(Number(a.entity_id), req.user.name);
      executed = `Posted ${v.voucher_no}`;
    } catch (e) { executed = `Could not post: ${e.message}`; }
  }
  if (decision === "approve" && a.entity === "fund_utilisation" && a.entity_id) {
    const u = Q1("SELECT * FROM donation_utilisations WHERE id=?", [a.entity_id]);
    if (u && !u.voucher_no) {
      const evx = emitPostingEvent({ source_module: "Donations", source_id: `fut-approval-${u.id}`, event_type: "fund.utilised",
        payload: { amount: u.amount, mode: "Bank", date: todayLocal(), narration: `Fund utilisation ${u.util_no} — ${u.purpose}` }, actor: req.user.name });
      if (evx?.voucher?.voucher_no) { run("UPDATE donation_utilisations SET voucher_no=? WHERE id=?", [evx.voucher.voucher_no, u.id]); executed = `Posted ${evx.voucher.voucher_no}`; }
    }
  }
  if (decision === "approve" && a.entity === "asset_disposal" && a.entity_id) {
    const asset = Q1("SELECT * FROM asset_register WHERE id=?", [a.entity_id]);
    if (asset && asset.status === "active") {
      const accum = r2(asset.cost * 0.6);
      const evx = emitPostingEvent({ source_module: "Assets", source_id: `disposal-approval-${asset.id}`, event_type: "asset.disposed",
        payload: { cost: asset.cost, accum, date: todayLocal(), narration: `Disposal — ${asset.name} (${asset.tag_no})` }, actor: req.user.name });
      const disposal = { date: todayLocal(), proceeds: r2(asset.cost - accum), voucher_no: evx?.voucher?.voucher_no || null, by: req.user.name };
      run("UPDATE asset_register SET status='disposed', disposal_json=? WHERE id=?", [JSON.stringify(disposal), asset.id]);
      executed = `Disposal recorded${disposal.voucher_no ? ` — ${disposal.voucher_no}` : ""}`;
    }
  }
  if (decision === "approve" && a.entity === "wallet_refund" && a.entity_id) {
    const out = executeWalletRefund(a, req.user.name);
    if (out.executed) executed = out.executed;
  }
  res.json(ok({ status: decision === "approve" ? "approved" : "rejected", executed }));
});
/* create an approval task (used by module endpoints) */
function requestApproval({ module, entity, entity_id, title, amount, requested_by }) {
  run(`INSERT INTO suite_approvals (module, entity, entity_id, title, amount, requested_by, requested_at, status, sla_due)
    VALUES (?,?,?,?,?,?,?, 'pending', datetime('now','+2 days'))`,
    [module, entity, String(entity_id ?? ""), title, r2(amount || 0), requested_by || "Module owner", nowLocal()]);
}

/* ============================ public verification (§3.2 QR target) ============================ */
r.get("/api/suite/v2/verify/:token", (req, res) => {
  const t = Q1("SELECT * FROM suite_verify_tokens WHERE token=?", [req.params.token]);
  if (!t) return res.status(404).json(fail("Invalid verification code"));
  res.json(ok({
    valid: true, doc_no: t.doc_no, date: t.doc_date, doc_type: t.doc_type, amount: r2(t.amount || 0),
    status: t.status, hash_match: t.hash === sha256(JSON.stringify({ doc_no: t.doc_no, date: t.doc_date, doc_type: t.doc_type, amount: t.amount, status: t.status })),
    note: "Issued by Silver Oak High School. This page confirms the document exists in the school's records; no personal details are shown.",
  }));
});

/* ============================ documentation packs (§5, generated from live config) ============================ */
const MODULES_META = {
  fleet: {
    name: "Fleet & Fuel", wave: 2, purpose: "One register for vehicles, drivers, routes, fuel, maintenance, compliance and cost per student.",
    process: ["Vehicle added to register", "Driver-route assignment (feeds Payout Desk auto-fill)", "Fuel entries auto-created from Payout Desk or receipts", "Fuel Guard checks fill vs tank, odometer vs route, frequency", "Maintenance work orders to vendor bills", "Cost dashboard: per vehicle, per route, per child per day"],
    roles: [["Transport Manager", "Owns vehicles, routes, fuel log, trip sheets"], ["Accounts", "Verifies fuel/maintenance vouchers"], ["Principal", "Approves high-value service orders"]],
    events: ["fuel.paid (advance)", "fuel.settled", "maintenance.billed", "insurance.premium_paid"],
    sop: ["Open Fleet & Fuel from the Suite (or the Control Tower tile)", "Register vehicles with tank capacity and odometer — Fuel Guard uses these", "Record fuel entries (or let the Payout Desk create them) — vouchers post automatically", "Raise service orders; above ₹20,000 they appear in the universal approvals inbox", "Print the Vehicle Cost Statement from Reports for the transport committee"],
    fields: [["reg_no", "text", "yes", "Fleet"], ["tank_capacity", "litres", "yes", "Fleet"], ["odometer", "km", "yes", "Fleet"], ["litres / rate", "number", "yes", "Fleet fuel log"], ["cost", "money", "yes", "Fleet service orders"]],
  },
  store: {
    name: "Procurement & Store", wave: 2, purpose: "Buy, receive, store, issue and pay with control — indents to three-way match.",
    process: ["Indent raised with budget check", "Quotes compared above threshold (Price Memory shows last 3 prices)", "PO approved via authority matrix", "GRN received (partial allowed) — accrual posts", "Vendor bill matched 3-way and approved — payable posts", "Stock issued to departments — expense posts"],
    roles: [["Department Head", "Raises indents"], ["Purchase Owner", "POs and vendors"], ["Accounts", "Bill approval and payment"], ["Principal", "Approves POs above ₹20,000"]],
    events: ["grn.posted (Dr Stock/Expense, Cr Vendor Payable)", "stock.issued (Dr department expense, Cr Stock)", "vendor bill approval → payable"],
    sop: ["Check the reorder list (smart reorder from consumption)", "Raise an indent — budget head and Price Memory appear inline", "Convert to PO after quote comparison", "Receive against PO via GRN — stock and accrual update automatically", "Match the vendor bill (GRN vs PO vs bill) and approve"],
    fields: [["sku", "text", "yes", "Store items"], ["reorder_level", "number", "yes", "Store items"], ["qty / rate", "number", "yes", "PO/GRN lines"], ["department", "text", "yes", "Indents, issues"]],
  },
  assets: {
    name: "Assets & Maintenance", wave: 2, purpose: "Know what the school owns, where it is, what it costs to keep, and fix issues fast.",
    process: ["Asset capitalised (above threshold) with QR tag", "Custodian and location assigned", "Depreciation run per category (draft → review → post)", "Service tickets raised (Scan-to-Report prefills)", "Disposal with approval — gain/loss posts", "Physical verification drives"],
    roles: [["Module Owner", "Register and categories"], ["Facilities", "Tickets and maintenance"], ["Accounts", "Depreciation runs and disposal"], ["Principal", "Approves disposals"]],
    events: ["asset.capitalised", "depreciation.run", "asset.disposed", "ticket cost to vendor bill"],
    sop: ["Add assets above the capitalisation threshold (₹5,000)", "Print and affix QR tags — scanning one opens the asset page", "Run depreciation monthly: draft → review lines → post (creates one journal)", "Staff scan a QR to raise tickets with asset + location prefilled", "Dispose only with approval; proceeds and book value post to the ledger"],
    fields: [["tag_no", "text", "yes", "Assets"], ["category", "list", "yes", "Assets"], ["cost", "money", "yes", "Assets"], ["custodian/location", "text", "yes", "Assets"], ["life_years/method", "number/list", "yes", "Categories"]],
  },
  donations: {
    name: "Donations & Alumni", wave: 3, purpose: "Manage donors, pledges, campaigns and restricted funds with proper receipts and utilisation reporting.",
    process: ["Donor registered in the party master", "Donation received → receipt + voucher (restricted funds held in 3200)", "Pledges tracked with reminders", "Fund utilisation requests approved → payment posts against the fund", "Impact Report drafted per donor (human-edited before sending)"],
    roles: [["Development Office", "Donors, campaigns, pledges"], ["Accounts", "Receipts and utilisation vouchers"], ["Principal", "Approves utilisation above ₹1,00,000"]],
    events: ["donation.received (Dr Bank, Cr income/restricted fund)", "fund.utilised (Dr fund, Cr Bank)"],
    sop: ["Record the donation with fund and campaign tags", "Print the branded receipt — every receipt carries a verification QR", "Utilise restricted funds only through the approval flow", "Generate the Fund Utilisation report and donor statements before the audit"],
    fields: [["donor", "party", "yes", "Donations"], ["fund", "list", "yes", "Donations"], ["amount", "money", "yes", "Donations"], ["restricted", "flag", "yes", "Funds"]],
  },
  events: {
    name: "Events & Projects", wave: 3, purpose: "Plan, fund, run and close events and trips with their own budget and result.",
    process: ["Event registered with budget and coordinator", "Participants enrolled; fees collected (event income posts)", "Consent tracked with reminders", "Coordinator advances via Payout Desk; expenses post per event", "Settlement closes income vs expense — one-click P&L"],
    roles: [["Coordinator", "Budget, participants, consent"], ["Accounts", "Fees and expenses"], ["Principal", "Approves expenses above ₹50,000"]],
    events: ["event.fee_collected", "event.expense_paid", "event.settled (closure)"],
    sop: ["Create the event with a budget before spending", "Record participant fees at collection — income posts with the event dimension", "Track consent; send reminders for pending signatures", "Close with the Settlement view — the P&L prints as a one-page statement"],
    fields: [["code", "text", "yes", "Events"], ["budget", "money", "yes", "Events"], ["fee", "money", "no", "Participants"], ["consent_status", "list", "yes", "Participants"]],
  },
  wallet: {
    name: "Campus Wallet, Canteen & Hostel", wave: 3, purpose: "Cashless campus: student wallets, canteen and store POS, hostel and mess billing.",
    process: ["Parent tops up (UPI) — wallet liability recognises", "POS sale debits the wallet, canteen income posts", "Parent controls: daily limit, allowed items, instant alerts", "Hostel and mess billed monthly to the wallet", "Refund on exit returns the balance"],
    roles: [["Canteen/Store Operator", "POS sales"], ["Hostel Warden", "Rooms, allocations, mess attendance"], ["Accounts", "Wallet liability reconciliation"], ["Parent", "Top-ups and controls (portal)"]],
    events: ["wallet.topped_up", "wallet.spent", "wallet.refunded", "hostel.billed"],
    sop: ["Keep wallet liability (2400) equal to the sum of wallet balances — the report reconciles nightly", "Set parent controls before issuing wallets to younger grades", "Bill hostel & mess on the 5th of each month", "Refund on exit only through the approval flow"],
    fields: [["student", "party", "yes", "Wallets"], ["daily_limit", "money", "no", "Wallet controls"], ["kind", "list", "yes", "Wallet transactions"], ["monthly_fee", "money", "yes", "Mess plans"]],
  },
  compliance: {
    name: "Compliance & Insurance", wave: 3, purpose: "Never miss a due date, renewal or claim.",
    process: ["Compliance item registered with owner + frequency", "Reminders escalate (owner → principal → chairman)", "Renewal creates an expense request automatically", "Insurance policies and claims tracked to settlement", "Inspections with findings and photos as evidence"],
    roles: [["Owner (per item)", "Evidence and renewal"], ["Principal", "Escalations"], ["Accounts", "Premiums and claims"]],
    events: ["premium.paid", "claim.filed", "claim.received"],
    sop: ["Review the Never-miss Calendar weekly (board view available)", "Upload evidence to the Vault and link it to the item", "Premiums post as prepaid insurance and amortise over the policy term", "Track claims from filing to receipt — the receivable clears on credit"],
    fields: [["title", "text", "yes", "Compliance items"], ["due_date", "date", "yes", "Compliance items"], ["frequency", "list", "yes", "Compliance items"], ["owner", "text", "yes", "Compliance items"]],
  },
  vault: {
    name: "Document Vault & e-Sign", wave: 1, purpose: "One secure place for school documents with versions, retention, approvals and signatures.",
    process: ["Document filed with SHA-256 hash and category", "New versions replace (history kept) — nothing is deleted", "Sign requests via OTP; every signature logged with time", "Retention and legal hold applied per rule", "Auditor request lists gather evidence packs"],
    roles: [["Records Owner", "Filing and categories"], ["Signatories", "Sign requests"], ["Auditor", "Read-only evidence access"]],
    events: ["(no ledger events — evidence chain with hashes)"],
    sop: ["File every statutory document with its expiry", "Link documents to vouchers, assets, vendors and staff", "Use sign requests instead of printing for internal approvals", "Answer auditor requests from the Vault — never from email"],
    fields: [["doc_no", "text", "yes", "Vault"], ["category", "list", "yes", "Vault"], ["retention_until", "date", "no", "Vault"], ["legal_hold", "flag", "no", "Vault"]],
  },
  budget: {
    name: "Budget Studio", wave: 3, purpose: "Plan the year and present results to the board without manual assembly.",
    process: ["Cycle opened; departments submit proposals with last year's actuals", "Consolidation with variance commentary", "What-if scenarios (fee uplift, intake)", "Publish and lock — budgets visible across modules", "Board Pack generated with drafted commentary"],
    roles: [["Finance Head", "Cycles, consolidation, scenarios"], ["Department Head", "Proposals"], ["Principal/Chairman", "Approve and lock"]],
    events: ["budget.published (planning event — no voucher)"],
    sop: ["Open the cycle by August; proposals close in two weeks", "Compare proposals against last year's actuals (shown inline)", "Run scenarios before locking the fee structure", "Publish — department budgets then appear in indents' budget checks"],
    fields: [["department", "text", "yes", "Proposals"], ["proposed/approved", "money", "yes", "Proposals"], ["basis", "json", "yes", "Scenarios"]],
  },
  portals: {
    name: "Self-service Portals", wave: 2, purpose: "Let parents, staff and vendors see and do routine things without visiting the office.",
    process: ["OTP sign-in with preferred language", "Parents: dues, receipts, certificates, wallet, statements", "Staff: payslips, claims (photo → draft), leave", "Vendors: POs, bill upload, payment status", "Every view logged; own records only"],
    roles: [["Parent", "Dues, wallet, certificates"], ["Staff", "Payslips, claims, leave"], ["Vendor", "POs and payment status"]],
    events: ["(reads ledger and sub-ledgers; claims create expense requests)"],
    sop: ["Give parents the portal link with the student's registered mobile", "Claims: photograph the receipt — the system drafts the claim for approval", "Vendors upload bills against POs; Accounts approves from the same inbox"],
    fields: [["otp", "code", "yes", "Sign-in"], ["language", "list", "no", "Profile"], ["records", "scoped", "yes", "All portals"]],
  },
  "master-data": {
    name: "Master Data Manager", wave: 1, purpose: "One trusted set of people, vendors and codes for the whole ERP.",
    process: ["Unified party master (roles are links, not copies)", "Duplicate detection and merge — never delete", "Field ownership per module; change requests from portals", "Bulk update with preview; full history", "Data Health Score feeds the Control Tower"],
    roles: [["Data Steward", "Duplicates, quality rules"], ["Module Owners", "Own their fields"], ["Super Admin", "Approves merges"]],
    events: ["(no ledger events — supplies parties to every voucher)"],
    sop: ["Review duplicate candidates weekly (score-ordered)", "Merge keeps the older party and re-points links — financial history never breaks", "Clear data quality issues at the source module", "Bulk updates print a preview before applying"],
    fields: [["display_name", "text", "yes", "Parties"], ["mobile", "text", "no", "Parties"], ["party_type", "list", "yes", "Parties"]],
  },
  accounting: {
    name: "Accounting v2", wave: 1, purpose: "A complete set of books — vouchers for any party, day/cash/bank books, party ledgers, statements, cheques, petty cash, tax registers, period close and migration.",
    process: ["Accounting Home shows the health of the books (balanced badge, exceptions, bank-rec, period)", "Vouchers for any party with journal preview before posting; recurring schedules draft themselves", "Day / Cash / Bank Books and account ledgers prove the books daily", "Financial statements (I&E, R&P, Balance Sheet, Cash Flow, Fund) tie to the ledger and drill to the voucher", "Cheque lifecycle, petty cash imprest and bank reconciliation touch physical money", "GST / TDS registers, accruals, deferred fee income and depreciation run at period end", "Year-end close: checklist → review → auditor → lock; reopen needs a second approver", "Migration wizard imports a chart of accounts and opening balances with dry run and rollback"],
    roles: [["Accounts", "Vouchers, books, reconciliation, close"], ["Finance Head", "Statements, approvals, period lock"], ["Principal", "Approves above policy bands"], ["Auditor", "Read-only; sees everything, writes nothing"]],
    events: ["posting engine turns module events (fee.received, fuel.paid, grn.posted, donation.received…) into balanced vouchers", "failures wait in Posting Exceptions — nothing lost, nothing half-posted"],
    sop: ["Open Accounting Management from Finance — the Home tab shows what needs attention today", "Post day-to-day entries through Vouchers (or let modules post through events) and clear exceptions weekly", "Match the bank statement in Bank Reconciliation; outstanding cheques feed the BRS", "Run depreciation and tax registers at month end, then work the Period & Close checklist", "Print statements for the board from the Statements tab — every figure drills to its voucher"],
    fields: [["voucher_no", "series", "yes", "Vouchers"], ["kind", "list", "yes", "Vouchers"], ["party", "party", "no", "Vouchers"], ["Dr = Cr", "rule", "yes", "Posting engine"]],
  },
};
r.get("/api/suite/v2/:module/docs", requireAuth(READ), (req, res) => {
  if (!platformGate(req, res)) return;
  const meta = MODULES_META[req.params.module];
  if (!meta) return res.status(404).json(fail("Unknown module"));
  res.json(ok({
    module: req.params.module, ...meta,
    reports: (REPORTS_INDEX[req.params.module] || []).map((x) => x.title),
    generated_at: nowLocal(), version: `docs-v1 · ${todayLocal()}`,
    standard_kit: MODULE_STANDARD_KIT,
  }));
});
r.get("/api/suite/v2/:module/docs/print", requireAuth(READ), (req, res) => {
  if (!platformGate(req, res)) return;
  const meta = MODULES_META[req.params.module];
  if (!meta) return res.status(404).json(fail("Unknown module"));
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Documentation Pack — ${esc(meta.name)}</h2>
    <div class="dsub">${esc(school.name)} · generated ${dmy(todayLocal())} from live configuration · Wave ${meta.wave}</div>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:12px 0 4px">Purpose and scope</h3>
    <p style="font-size:11px;line-height:1.7">${esc(meta.purpose)}</p>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:12px 0 4px">Process flow</h3>
    <table class="doc"><tbody>${meta.process.map((s, i) => `<tr><td style="width:36px;font-weight:800;color:#3048B8">${i + 1}</td><td>${esc(s)}</td></tr>`).join("")}</tbody></table>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:12px 0 4px">Roles and responsibilities</h3>
    <table class="doc"><thead><tr><th>Role</th><th>Responsibility</th></tr></thead><tbody>${meta.roles.map((x) => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join("")}</tbody></table>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:12px 0 4px">Accounting events (posting engine)</h3>
    <p style="font-size:11px;line-height:1.8">${meta.events.map((e) => `• ${esc(e)}`).join("<br/>")}</p>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:12px 0 4px">Field dictionary (key fields)</h3>
    <table class="doc"><thead><tr><th>Field</th><th>Type</th><th>Required</th><th>Owner</th></tr></thead><tbody>${meta.fields.map((f) => `<tr><td>${esc(f[0])}</td><td>${esc(f[1])}</td><td>${f[2] === "yes" ? "Yes" : "No"}</td><td>${esc(f[3])}</td></tr>`).join("")}</tbody></table>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:12px 0 4px">Reports</h3>
    <p style="font-size:11px;line-height:1.8">${(REPORTS_INDEX[req.params.module] || []).map((x) => `• ${esc(x.title)}`).join("<br/>") || "—"}</p>
    <h3 style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#3048B8;margin:12px 0 4px">SOP steps</h3>
    <table class="doc"><tbody>${meta.sop.map((s, i) => `<tr><td style="width:36px;font-weight:800;color:#3048B8">${i + 1}</td><td>${esc(s)}</td></tr>`).join("")}</tbody></table>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Documentation Generator</div><div class="s"><div class="line">Reviewed by</div>Module Owner</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: "Documentation Pack", docMeta: [meta.name, `Wave ${meta.wave}`], bodyHtml: body, school,
    verifyUrl: null, footerNote: "Living documentation — regenerates automatically when settings change" }), `docs-${req.params.module}`);
});
const MODULE_STANDARD_KIT = [
  ["K1", "List with search, filters, paging and totals"],
  ["K2", "Preview Drawer on every row — provenance, Print, PDF, Share"],
  ["K3", "Create and cancel with reason; no delete of financial or compliance records"],
  ["K4", "Approval workflow when money or compliance is involved (policy-driven)"],
  ["K5", "Reports tab with PDF print; totals reconcile with the module screen"],
  ["K6", "Audit tab, attachments and comments"],
  ["K7", "Events to the posting engine and Control Tower; party master reused"],
  ["K8", "Roles, permissions and campus scope; Super Admin sees everything"],
  ["K9", "Documentation Pack generated from live configuration"],
];

/* ============================ report engine (§15 catalogue, K5) ============================ */
const REPORTS_INDEX = {
  fleet: [
    { key: "vehicle-cost", title: "Vehicle Cost Statement" },
    { key: "fuel-mileage", title: "Fuel & Mileage" },
    { key: "route-cost", title: "Route Cost per Student" },
    { key: "compliance-expiry", title: "Compliance Expiry List" },
    { key: "trip-register", title: "Trip Sheet Register" },
  ],
  store: [
    { key: "po-status", title: "PO Status" },
    { key: "stock-valuation", title: "Stock Valuation" },
    { key: "consumption", title: "Consumption by Department" },
    { key: "vendor-ageing", title: "Vendor Ageing" },
    { key: "price-variance", title: "Price Variance" },
    { key: "stocktake-variance", title: "Stocktake Variance" },
  ],
  assets: [
    { key: "asset-register", title: "Asset Register" },
    { key: "depreciation-schedule", title: "Depreciation Schedule" },
    { key: "verification-report", title: "Verification Report" },
    { key: "ticket-sla", title: "Ticket SLA" },
    { key: "maintenance-cost", title: "Maintenance Cost by Asset" },
  ],
  donations: [
    { key: "donor-statement", title: "Donor Statement" },
    { key: "fund-utilisation", title: "Fund Utilisation" },
    { key: "campaign-performance", title: "Campaign Performance" },
    { key: "pledge-ageing", title: "Pledge Ageing" },
  ],
  events: [
    { key: "event-pl", title: "Event P&L" },
    { key: "participants", title: "Participant List" },
    { key: "consent-status", title: "Consent Status" },
  ],
  wallet: [
    { key: "wallet-liability", title: "Wallet Liability Reconciliation" },
    { key: "canteen-sales", title: "Canteen Sales" },
    { key: "hostel-dues", title: "Hostel Dues" },
    { key: "wallet-statement", title: "Wallet Statement per Student" },
  ],
  compliance: [
    { key: "compliance-status", title: "Compliance Status" },
    { key: "expiring", title: "Expiring in 30 / 60 / 90 days" },
    { key: "claims-register", title: "Claims Register" },
    { key: "inspection-log", title: "Inspection Log" },
  ],
  vault: [
    { key: "docs-expiring", title: "Documents Expiring" },
    { key: "pending-signatures", title: "Pending Signatures" },
    { key: "retention-due", title: "Retention Due" },
  ],
  budget: [
    { key: "budget-book", title: "Budget Book" },
    { key: "kpi-scorecard", title: "KPI Scorecard" },
    { key: "variance", title: "Variance Commentary" },
  ],
  accounting: [
    { key: "voucher-register", title: "Voucher Register" },
    { key: "day-book", title: "Day / Cash / Bank Book" },
    { key: "trial-balance", title: "Trial Balance" },
    { key: "reversals", title: "Reversals" },
    { key: "integrity", title: "Integrity Monitor" },
    { key: "statements-summary", title: "Statements Summary (I&E · R&P · Balance Sheet · Cash Flow · Fund)" },
  ],
};
function reportData(module, key) {
  const rows = (sql, ...p) => Q(sql, ...p);
  switch (`${module}/${key}`) {
    case "fleet/vehicle-cost": return {
      title: "Vehicle Cost Statement", subtitle: "Fuel + maintenance this financial year, per vehicle",
      columns: ["Vehicle", "Type", "Fuel (₹)", "Maintenance (₹)", "Total (₹)", "Per km (₹)"],
      rows: rows(`SELECT v.reg_no, v.vehicle_type, v.odometer,
        (SELECT COALESCE(SUM(amount),0) FROM fleet_fuel_log f WHERE f.vehicle_id=v.id) fuel,
        (SELECT COALESCE(SUM(cost),0) FROM fleet_service_orders s WHERE s.vehicle_id=v.id AND s.status='completed') maint
        FROM fleet_vehicles v ORDER BY v.id`).map((x) => [x.reg_no, x.vehicle_type, fmt(x.fuel), fmt(x.maint), fmt(r2(x.fuel + x.maint)),
        x.odometer ? (r2((x.fuel + x.maint) / x.odometer)).toFixed(2) : "—"]),
      totals: (() => {
        const fuelTot = Q1("SELECT COALESCE(SUM(amount),0) v FROM fleet_fuel_log").v;
        const maintTot = Q1("SELECT COALESCE(SUM(cost),0) v FROM fleet_service_orders WHERE status='completed'").v;
        return ["Fleet", "", fmt(fuelTot), fmt(maintTot), fmt(r2(fuelTot + maintTot)), ""];
      })(),
    };
    case "fleet/fuel-mileage": return {
      title: "Fuel & Mileage", subtitle: "Kilometres per litre per vehicle with Fuel Guard flags",
      columns: ["Vehicle", "Entries", "Litres", "Spend (₹)", "Km/L", "Flags"],
      rows: rows(`SELECT v.id vid, v.reg_no, COUNT(f.id) n, COALESCE(SUM(f.litres),0) litres, COALESCE(SUM(f.amount),0) spend,
        (SELECT MAX(odometer) - MIN(odometer) FROM fleet_fuel_log f2 WHERE f2.vehicle_id=v.id) km_range
        FROM fleet_vehicles v LEFT JOIN fleet_fuel_log f ON f.vehicle_id=v.id GROUP BY v.id ORDER BY v.id`).map((x) => [x.reg_no, x.n, fmt(x.litres), fmt(x.spend),
        x.litres > 0 && x.km_range ? (x.km_range / x.litres).toFixed(2) : "—",
        Q("SELECT flags_json FROM fleet_fuel_log WHERE vehicle_id=? AND flags_json LIKE '%fuel_guard%'", x.vid).length ? "Review" : "—"]),
      totals: null,
    };
    case "fleet/route-cost": return {
      title: "Route Cost per Student", subtitle: "Transport cost per child per day — the committee's favourite number",
      columns: ["Route", "Vehicles", "Students carried", "Fuel + maint (₹)", "Cost / child / day (₹)"],
      rows: rows(`SELECT br.id, br.name FROM bus_routes br ORDER BY br.id`).map((rt) => {
        const vs = rows(`SELECT id FROM fleet_vehicles WHERE route_id=?`, rt.id);
        const cost = vs.reduce((s, v) => s + (Q1("SELECT COALESCE(SUM(amount),0) v FROM fleet_fuel_log WHERE vehicle_id=?", [v.id])?.v || 0)
          + (Q1("SELECT COALESCE(SUM(cost),0) v FROM fleet_service_orders WHERE vehicle_id=? AND status='completed'", [v.id])?.v || 0), 0);
        const carried = Math.max(...vs.map((v) => Q1("SELECT COALESCE(MAX(students_carried),0) v FROM fleet_trip_sheets WHERE vehicle_id=?", [v.id])?.v || 0), 0);
        return [rt.name, vs.length, carried, fmt(cost), carried ? (cost / carried / 22).toFixed(2) : "—"];
      }),
      totals: null,
    };
    case "fleet/compliance-expiry": return {
      title: "Fleet Compliance Expiry", subtitle: "Licences, fitness, permits and insurance per vehicle",
      columns: ["Item", "Authority", "Owner", "Due", "Status"],
      rows: rows(`SELECT title, authority, owner, due_date, status FROM compliance_items WHERE kind IN ('fitness','permit','licence') ORDER BY due_date`).map((x) => [x.title, x.authority, x.owner, dmy(x.due_date), x.status.toUpperCase()]),
      totals: null,
    };
    case "fleet/trip-register": return {
      title: "Trip Sheet Register", subtitle: "Daily trip sheets with km and students carried",
      columns: ["Sheet", "Vehicle", "Date", "Trips", "Km", "Students"],
      rows: rows(`SELECT t.sheet_no, v.reg_no, t.trip_date, t.trips, t.km_run, t.students_carried
        FROM fleet_trip_sheets t JOIN fleet_vehicles v ON v.id=t.vehicle_id ORDER BY t.id DESC LIMIT 100`).map((x) => [x.sheet_no, x.reg_no, dmy(x.trip_date), x.trips, fmt(x.km_run), x.students_carried]),
      totals: null,
    };
    case "store/po-status": return {
      title: "PO Status", subtitle: "Every purchase order with value and state",
      columns: ["PO", "Vendor", "Date", "Total (₹)", "Status"],
      rows: rows(`SELECT p.po_no, pr.display_name vendor, p.po_date, p.total, p.status FROM store_pos p LEFT JOIN parties pr ON pr.id=p.vendor_party_id ORDER BY p.id DESC`).map((x) => [x.po_no, x.vendor || "—", dmy(x.po_date), fmt(x.total), x.status]),
      totals: ["Total", "", "", fmt(Q1("SELECT COALESCE(SUM(total),0) v FROM store_pos").v), ""],
    };
    case "store/stock-valuation": return {
      title: "Stock Valuation", subtitle: "Weighted-average valuation of stores on hand",
      columns: ["SKU", "Item", "Category", "Qty", "Avg cost (₹)", "Value (₹)"],
      rows: rows(`SELECT sku, name, category, stock_qty, avg_cost FROM store_items ORDER BY (stock_qty*avg_cost) DESC`).map((x) => [x.sku, x.name, x.category, fmt(x.stock_qty), fmt(x.avg_cost), fmt(r2(x.stock_qty * x.avg_cost))]),
      totals: ["Total", "", "", "", "", fmt(r2(Q1("SELECT COALESCE(SUM(stock_qty*avg_cost),0) v FROM store_items").v))],
    };
    case "store/consumption": return {
      title: "Consumption by Department", subtitle: "Issued value per department this FY",
      columns: ["Department", "Issues", "Value (₹)"],
      rows: rows(`SELECT COALESCE(department,'—') dept, COUNT(*) n, COALESCE(SUM(qty*rate),0) v FROM store_movements WHERE kind='issue' GROUP BY department ORDER BY v DESC`).map((x) => [x.dept, x.n, fmt(x.v)]),
      totals: ["Total", "", fmt(r2(Q1("SELECT COALESCE(SUM(qty*rate),0) v FROM store_movements WHERE kind='issue'").v))],
    };
    case "store/vendor-ageing": return {
      title: "Vendor Ageing", subtitle: "Unpaid approved bills by bucket",
      columns: ["Vendor", "Bill", "Amount (₹)", "Due", "Age (days)"],
      rows: rows(`SELECT pr.display_name vendor, b.bill_no, b.amount, b.due_date
        FROM store_bills b LEFT JOIN parties pr ON pr.id=b.vendor_party_id WHERE b.status != 'paid' ORDER BY b.due_date`).map((x) => [x.vendor || "—", x.bill_no, fmt(x.amount), dmy(x.due_date),
        Math.max(0, Math.round((new Date(todayLocal()) - new Date(x.due_date)) / 86400000))]),
      totals: ["Total", "", fmt(r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM store_bills WHERE status != 'paid'").v)), "", ""],
    };
    case "store/price-variance": return {
      title: "Price Variance", subtitle: "Last paid price vs first recorded price per item",
      columns: ["Item", "First rate (₹)", "Last rate (₹)", "Change %"],
      rows: rows(`SELECT s.name, m.item_id,
        (SELECT rate FROM store_movements m2 WHERE m2.item_id=m.item_id ORDER BY m2.id ASC LIMIT 1) first_rate,
        (SELECT rate FROM store_movements m3 WHERE m3.item_id=m.item_id ORDER BY m3.id DESC LIMIT 1) last_rate
        FROM store_movements m JOIN store_items s ON s.id=m.item_id GROUP BY m.item_id`).map((x) => [x.name, fmt(x.first_rate), fmt(x.last_rate), x.first_rate ? `${(((x.last_rate - x.first_rate) / x.first_rate) * 100).toFixed(1)}%` : "—"]),
      totals: null,
    };
    case "assets/asset-register": return {
      title: "Asset Register", subtitle: "Gross block, category and custodian",
      columns: ["Tag", "Asset", "Category", "Purchased", "Cost (₹)", "Custodian", "Status"],
      rows: rows(`SELECT a.tag_no, a.name, c.name cat, a.purchased_on, a.cost, a.custodian, a.status
        FROM asset_register a LEFT JOIN asset_categories c ON c.id=a.category_id ORDER BY a.id`).map((x) => [x.tag_no, x.name, x.cat || "—", dmy(x.purchased_on), fmt(x.cost), x.custodian, x.status]),
      totals: ["Gross block", "", "", "", fmt(r2(Q1("SELECT COALESCE(SUM(cost),0) v FROM asset_register WHERE status='active'").v)), "", ""],
    };
    case "assets/depreciation-schedule": return {
      title: "Depreciation Schedule", subtitle: "Straight-line by category with monthly charge",
      columns: ["Asset", "Category", "Cost (₹)", "Life (yrs)", "Monthly depn (₹)"],
      rows: rows(`SELECT a.name, c.name cat, a.cost, c.life_years FROM asset_register a JOIN asset_categories c ON c.id=a.category_id WHERE a.status='active' ORDER BY a.cost DESC`).map((x) => [x.name, x.cat, fmt(x.cost), x.life_years, fmt(r2(x.cost / (x.life_years * 12)))]),
      totals: ["Monthly total", "", "", "", fmt(r2(Q1(`SELECT COALESCE(SUM(a.cost/(c.life_years*12)),0) v FROM asset_register a JOIN asset_categories c ON c.id=a.category_id WHERE a.status='active'`).v))],
    };
    case "assets/ticket-sla": return {
      title: "Ticket SLA", subtitle: "Service tickets by status and priority",
      columns: ["Ticket", "Asset", "Issue", "Priority", "Status", "Raised"],
      rows: rows(`SELECT t.ticket_no, a.name asset, t.issue, t.priority, t.status, t.created_at
        FROM asset_tickets t JOIN asset_register a ON a.id=t.asset_id ORDER BY t.id DESC`).map((x) => [x.ticket_no, x.asset, x.issue, x.priority, x.status, dmy(String(x.created_at).slice(0, 10))]),
      totals: null,
    };
    case "assets/maintenance-cost": return {
      title: "Maintenance Cost by Asset", subtitle: "Ticket cost recorded to vendor bills",
      columns: ["Asset", "Tickets", "Cost (₹)"],
      rows: rows(`SELECT a.name, COUNT(t.id) n, COALESCE(SUM(t.cost),0) v FROM asset_register a LEFT JOIN asset_tickets t ON t.asset_id=a.id GROUP BY a.id HAVING v > 0 ORDER BY v DESC`).map((x) => [x.name, x.n, fmt(x.v)]),
      totals: null,
    };
    case "donations/donor-statement": return {
      title: "Donor Statement", subtitle: "Giving per donor this FY with receipts",
      columns: ["Donor", "Donations", "Total (₹)", "Last receipt"],
      rows: rows(`SELECT pr.display_name donor, COUNT(d.id) n, COALESCE(SUM(d.amount),0) v, MAX(d.donate_date) last
        FROM donation_entries d JOIN parties pr ON pr.id=d.donor_party_id GROUP BY d.donor_party_id ORDER BY v DESC`).map((x) => [x.donor, x.n, fmt(x.v), dmy(x.last)]),
      totals: ["Total", "", fmt(r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_entries").v)), ""],
    };
    case "donations/fund-utilisation": return {
      title: "Fund Utilisation", subtitle: "Restricted funds: received vs utilised vs available",
      columns: ["Fund", "Received (₹)", "Utilised (₹)", "Available (₹)"],
      rows: rows(`SELECT f.id, f.name, f.restricted FROM donation_funds f ORDER BY f.id`).map((x) => {
        const rec = Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_entries WHERE fund_id=?", [x.id]).v;
        const ut = Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_utilisations WHERE fund_id=?", [x.id]).v;
        return [x.name + (x.restricted ? " (restricted)" : ""), fmt(rec), fmt(ut), fmt(r2(rec - ut))];
      }),
      totals: null,
    };
    case "donations/campaign-performance": return {
      title: "Campaign Performance", subtitle: "Raised vs goal",
      columns: ["Campaign", "Goal (₹)", "Raised (₹)", "Achieved"],
      rows: rows(`SELECT c.id, c.name, c.goal FROM donation_campaigns c ORDER BY c.id`).map((x) => {
        const raised = Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_entries WHERE campaign_id=?", [x.id]).v;
        return [x.name, fmt(x.goal), fmt(raised), `${Math.round(raised * 100 / Math.max(x.goal, 1))}%`];
      }),
      totals: null,
    };
    case "donations/pledge-ageing": return {
      title: "Pledge Ageing", subtitle: "Open pledges by due date",
      columns: ["Donor", "Amount (₹)", "Due", "Status"],
      rows: rows(`SELECT pr.display_name donor, p.amount, p.due_date, p.status FROM donation_pledges p JOIN parties pr ON pr.id=p.donor_party_id ORDER BY p.due_date`).map((x) => [x.donor, fmt(x.amount), dmy(x.due_date), x.status.replace("_", " ")]),
      totals: ["Total", fmt(r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_pledges").v)), "", ""],
    };
    case "events/event-pl": return {
      title: "Event P&L", subtitle: "Income vs expense per event — one click",
      columns: ["Event", "Status", "Income (₹)", "Expense (₹)", "Result (₹)"],
      rows: rows(`SELECT id, name, status FROM event_projects ORDER BY id`).map((x) => {
        const inc = Q1("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='income'", [x.id]).v;
        const exp = Q1("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='expense'", [x.id]).v;
        return [x.name, x.status, fmt(inc), fmt(exp), fmt(r2(inc - exp))];
      }),
      totals: null,
    };
    case "events/participants": return {
      title: "Participant List", subtitle: "Enrolment, fee and consent per event",
      columns: ["Event", "Participant", "Grade", "Fee (₹)", "Paid", "Consent"],
      rows: rows(`SELECT e.name event, p.participant_name, p.grade, p.fee, p.paid, p.consent_status
        FROM event_participants p JOIN event_projects e ON e.id=p.event_id ORDER BY p.event_id, p.id`).map((x) => [x.event, x.participant_name, x.grade, fmt(x.fee), x.paid ? "Paid" : "Due", x.consent_status]),
      totals: null,
    };
    case "events/consent-status": return {
      title: "Consent Status", subtitle: "Outstanding consents with reminder need",
      columns: ["Event", "Participant", "Consent", "Reminder"],
      rows: rows(`SELECT e.name event, p.participant_name, p.consent_status FROM event_participants p JOIN event_projects e ON e.id=p.event_id WHERE p.consent_status != 'received' ORDER BY p.event_id`).map((x) => [x.event, x.participant_name, x.consent_status, x.consent_status === "pending" ? "Send reminder" : "—"]),
      totals: null,
    };
    case "wallet/wallet-liability": return {
      title: "Wallet Liability Reconciliation", subtitle: "2400 Student Deposits & Wallet vs sum of wallet balances",
      columns: ["Check", "Value"],
      rows: (() => {
        const bal = Q1("SELECT COALESCE(SUM(balance),0) v FROM wallet_accounts").v;
        const gl = (() => {
          try { return r2(Q1(`SELECT COALESCE(SUM(vl.credit - vl.debit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE a.code='2400' AND v.status IN ('posted','reversed')`).v); }
          catch { return null; }
        })();
        return [["Sum of wallet balances (module)", fmt(bal)], ["GL account 2400 balance (ledger)", gl == null ? "—" : fmt(gl)], ["Difference", gl == null ? "—" : fmt(r2(gl - bal))], gl != null && Math.abs(gl - bal) < 1 ? ["Status", "RECONCILED — liability equals wallets"] : ["Status", gl == null ? "Ledger account not yet present" : "INVESTIGATE — difference above tolerance"]];
      })(),
      totals: null,
    };
    case "wallet/canteen-sales": return {
      title: "Canteen Sales", subtitle: "POS spend from wallets by item",
      columns: ["Item", "Sales", "Value (₹)"],
      rows: rows(`SELECT pos_item, COUNT(*) n, COALESCE(SUM(amount),0) v FROM wallet_txns WHERE kind='spend' GROUP BY pos_item ORDER BY v DESC`).map((x) => [x.pos_item || "—", x.n, fmt(x.v)]),
      totals: ["Total", "", fmt(r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM wallet_txns WHERE kind='spend'").v))],
    };
    case "wallet/hostel-dues": return {
      title: "Hostel Dues", subtitle: "Hostel & mess billing to wallets",
      columns: ["Bill month", "Bills", "Billed (₹)"],
      rows: rows(`SELECT substr(txn_date,1,7) mon, COUNT(*) n, COALESCE(SUM(amount),0) v FROM wallet_txns WHERE kind='hostel_bill' GROUP BY mon`).map((x) => [x.mon, x.n, fmt(x.v)]),
      totals: ["Total", "", fmt(r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM wallet_txns WHERE kind='hostel_bill'").v))],
    };
    case "wallet/wallet-statement": return {
      title: "Wallet Statement per Student", subtitle: "Balance and activity per wallet",
      columns: ["Student", "Grade", "Balance (₹)", "Txns", "Daily limit (₹)"],
      rows: rows(`SELECT s.first_name || ' ' || s.last_name name, g.name grade, w.balance, w.daily_limit,
        (SELECT COUNT(*) FROM wallet_txns t WHERE t.wallet_id=w.id) n
        FROM wallet_accounts w JOIN students s ON s.id=w.student_id JOIN grades g ON g.id=s.grade_id ORDER BY w.balance DESC`).map((x) => [x.name, x.grade, fmt(x.balance), x.n, x.daily_limit ? fmt(x.daily_limit) : "No limit"]),
      totals: ["Total liability", "", fmt(r2(Q1("SELECT COALESCE(SUM(balance),0) v FROM wallet_accounts").v)), "", ""],
    };
    case "compliance/compliance-status": return {
      title: "Compliance Status", subtitle: "Every licence, permit and statutory item",
      columns: ["Item", "Kind", "Authority", "Owner", "Due", "Status"],
      rows: rows(`SELECT title, kind, authority, owner, due_date, status FROM compliance_items ORDER BY status='overdue' DESC, due_date`).map((x) => [x.title, x.kind, x.authority, x.owner, dmy(x.due_date), x.status.toUpperCase()]),
      totals: null,
    };
    case "compliance/expiring": return {
      title: "Expiring in 30 / 60 / 90 days", subtitle: "Renewal runway per item",
      columns: ["Item", "Due", "Days left", "Bucket", "Owner"],
      rows: rows(`SELECT title, due_date, owner FROM compliance_items WHERE status != 'compliant' OR due_date <= date('now','+90 days') ORDER BY due_date`).map((x) => {
        const days = Math.round((new Date(x.due_date) - new Date(todayLocal())) / 86400000);
        return [x.title, dmy(x.due_date), days, days < 0 ? "OVERDUE" : days <= 30 ? "30 days" : days <= 60 ? "60 days" : "90 days", x.owner];
      }),
      totals: null,
    };
    case "compliance/claims-register": return {
      title: "Claims Register", subtitle: "Insurance claims from filing to receipt",
      columns: ["Claim", "Policy", "Incident", "Amount (₹)", "Status"],
      rows: rows(`SELECT c.claim_no, p.policy_no, c.incident, c.amount, c.status FROM insurance_claims c JOIN insurance_policies p ON p.id=c.policy_id ORDER BY c.id DESC`).map((x) => [x.claim_no, x.policy_no, x.incident, fmt(x.amount), x.status]),
      totals: ["Total", "", "", fmt(r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM insurance_claims").v)), ""],
    };
    case "compliance/inspection-log": return {
      title: "Inspection Log", subtitle: "Safety and statutory inspections with findings",
      columns: ["Inspection", "Date", "By", "Result", "Next due"],
      rows: rows(`SELECT title, inspect_date, inspect_by, result, next_due FROM compliance_inspections ORDER BY inspect_date DESC`).map((x) => [x.title, dmy(x.inspect_date), x.inspect_by, x.result, dmy(x.next_due)]),
      totals: null,
    };
    case "vault/docs-expiring": return {
      title: "Documents Expiring", subtitle: "Retention horizon and legal holds",
      columns: ["Doc", "Title", "Category", "Retention until", "Legal hold"],
      rows: rows(`SELECT doc_no, title, category, retention_until, legal_hold FROM vault_docs WHERE retention_until <= date('now','+365 days') ORDER BY retention_until`).map((x) => [x.doc_no, x.title, x.category, dmy(x.retention_until), x.legal_hold ? "YES" : "—"]),
      totals: null,
    };
    case "vault/pending-signatures": return {
      title: "Pending Signatures", subtitle: "e-Sign requests outstanding",
      columns: ["Request", "Document", "Signer", "Status", "Requested"],
      rows: rows(`SELECT s.id, d.title, s.signer, s.status, s.created_at FROM sign_requests s JOIN vault_docs d ON d.id=s.doc_id ORDER BY s.status='pending' DESC, s.id DESC`).map((x) => [`SR-${pad(x.id, 3)}`, x.title, x.signer, x.status, dmy(String(x.created_at).slice(0, 10))]),
      totals: null,
    };
    case "vault/retention-due": return {
      title: "Retention Due", subtitle: "Documents reaching retention end this year",
      columns: ["Doc", "Title", "Retention until", "Days left"],
      rows: rows(`SELECT doc_no, title, retention_until FROM vault_docs WHERE retention_until <= date('now','+180 days') ORDER BY retention_until`).map((x) => [x.doc_no, x.title, dmy(x.retention_until), Math.round((new Date(x.retention_until) - new Date(todayLocal())) / 86400000)]),
      totals: null,
    };
    case "budget/budget-book": return {
      title: "Budget Book", subtitle: "Department proposals vs last year actuals",
      columns: ["Department", "Proposed (₹)", "Last year actual (₹)", "Change"],
      rows: rows(`SELECT department, proposed, last_year_actual FROM budget_proposals ORDER BY proposed DESC`).map((x) => [x.department, fmt(x.proposed), fmt(x.last_year_actual), `${(((x.proposed - x.last_year_actual) / Math.max(x.last_year_actual, 1)) * 100).toFixed(1)}%`]),
      totals: ["Total", fmt(r2(Q1("SELECT COALESCE(SUM(proposed),0) v FROM budget_proposals").v)), fmt(r2(Q1("SELECT COALESCE(SUM(last_year_actual),0) v FROM budget_proposals").v)), ""],
    };
    case "budget/kpi-scorecard": return {
      title: "KPI Scorecard", subtitle: "Board KPIs with targets and direction",
      columns: ["KPI", "Unit", "Target", "Direction", "Module"],
      rows: rows(`SELECT name, unit, target, direction, module FROM kpi_definitions ORDER BY id`).map((x) => [x.name, x.unit, fmt(x.target), x.direction, x.module]),
      totals: null,
    };
    case "budget/variance": return {
      title: "Variance Commentary", subtitle: "Proposed vs last year with notes",
      columns: ["Department", "Variance (₹)", "Commentary"],
      rows: rows(`SELECT department, proposed - last_year_actual var, commentary FROM budget_proposals ORDER BY var DESC`).map((x) => [x.department, fmt(r2(x.var)), x.commentary || "—"]),
      totals: null,
    };
    /* ---- screens added in this pass (§13 M2/M3 + §6 accounting catalogue, V09/V12) ---- */
    case "assets/verification-report": {
      const d = Q1("SELECT * FROM asset_verification_drives ORDER BY id DESC LIMIT 1");
      const lines = (() => { try { return d ? JSON.parse(d.lines_json || "[]") : []; } catch { return []; } })();
      return {
        title: "Asset Verification Report", subtitle: d ? `Drive ${d.drive_no} · ${dmy(d.drive_date)} · ${d.scope}` : "No verification drive yet",
        columns: ["Tag", "Asset", "Expected location", "Sighted", "Seen at", "Status"],
        rows: lines.map((l) => [l.tag_no, l.name, l.expected_location || "—", l.found ? "Yes" : "No", l.found ? (l.seen_location || l.expected_location || "—") : "—",
          !l.found ? "Missing — review" : (l.seen_location && l.expected_location && l.seen_location !== l.expected_location ? "Moved — register updated" : "Verified")]),
        totals: d ? [`Drive ${d.drive_no}`, `${lines.length} assets`, "", `${d.found_count} found`, "", `${d.missing_count} missing · ${d.moved_count} moved`] : null,
      };
    }
    case "store/stocktake-variance": {
      const t = Q1("SELECT * FROM store_stocktakes ORDER BY id DESC LIMIT 1");
      const lines = t ? parseStocktakeLines(t.lines_json) : [];
      return {
        title: "Stocktake Variance", subtitle: t ? `Take ${t.take_no} · ${dmy(t.take_date)} · ${t.status}` : "No stocktake yet",
        columns: ["SKU", "Item", "Book qty", "Counted", "Variance", "Value (₹)"],
        rows: lines.map((l) => [l.sku, l.name, l.book_qty, l.counted_qty ?? "—", l.counted_qty == null ? "—" : r2(l.counted_qty - l.book_qty), l.counted_qty == null ? "—" : fmt(r2((l.counted_qty - l.book_qty) * (l.avg_cost || 0)))]),
        totals: t ? [`Take ${t.take_no}`, `${lines.length} items`, "", "", "", fmt(t.variance_value || 0)] : null,
      };
    }
    case "accounting/voucher-register": return {
      title: "Voucher Register", subtitle: "All vouchers, newest first",
      columns: ["Voucher", "Date", "Type", "Party", "Amount (₹)", "Source", "Status"],
      rows: rows(`SELECT v.voucher_no, v.date, v.kind, p.display_name party, v.amount, v.source_module, v.status
        FROM vouchers v LEFT JOIN parties p ON p.id=v.party_id ORDER BY v.date DESC, v.id DESC LIMIT 200`)
        .map((x) => [x.voucher_no, dmy(x.date), x.kind, x.party || "—", fmt(x.amount), x.source_module || "manual", x.status]),
      totals: (() => { const s = Q1("SELECT COALESCE(SUM(amount),0) v, COUNT(*) c FROM vouchers"); return ["Total", `${s.c} vouchers`, "", "", fmt(s.v), "", ""]; })(),
    };
    case "accounting/day-book": return {
      title: "Day / Cash / Bank Book", subtitle: "Chronological ledger lines (latest 200)",
      columns: ["Date", "Voucher", "Account", "Debit (₹)", "Credit (₹)"],
      rows: rows(`SELECT vl.debit, vl.credit, v.date, v.voucher_no, a.code, a.name
        FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id JOIN chart_of_accounts a ON a.id=vl.account_id
        ORDER BY v.date DESC, v.id DESC, vl.id DESC LIMIT 200`).map((x) => [dmy(x.date), x.voucher_no, `${x.code} ${x.name}`, fmt(x.debit || 0), fmt(x.credit || 0)]),
      totals: (() => { const s = Q1("SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(credit),0) c FROM voucher_lines"); return ["Total", "", "", fmt(s.d), fmt(s.c)]; })(),
    };
    case "accounting/trial-balance": return {
      title: "Trial Balance", subtitle: "Posted vouchers only",
      columns: ["Code", "Account", "Debit (₹)", "Credit (₹)", "Balance (₹)"],
      rows: rows(`SELECT a.code, a.name, COALESCE(SUM(vl.debit),0) d, COALESCE(SUM(vl.credit),0) c
        FROM chart_of_accounts a LEFT JOIN voucher_lines vl ON vl.account_id=a.id
        LEFT JOIN vouchers v ON v.id=vl.voucher_id AND v.status IN ('posted','reversed')
        GROUP BY a.id HAVING d != 0 OR c != 0 ORDER BY a.code`)
        .map((x) => [x.code, x.name, fmt(x.d), fmt(x.c), fmt(r2(x.d - x.c))]),
      totals: (() => { const s = Q1(`SELECT COALESCE(SUM(vl.debit),0) d, COALESCE(SUM(vl.credit),0) c FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status IN ('posted','reversed')`);
        return ["Total", "", fmt(s.d), fmt(s.c), Math.abs(r2(s.d - s.c)) <= 0.01 ? "BALANCED" : fmt(r2(s.d - s.c))]; })(),
    };
    case "accounting/reversals": return {
      title: "Reversals", subtitle: "Reversed vouchers and their reversing entries",
      columns: ["Reversed voucher", "Date", "Type", "Amount (₹)", "Reversing voucher", "Reason"],
      rows: rows(`SELECT v.voucher_no, v.date, v.kind, v.amount, rv.voucher_no rev_no, rv.narration
        FROM vouchers rv JOIN vouchers v ON v.id=rv.reversal_of ORDER BY rv.id DESC LIMIT 100`)
        .map((x) => [x.voucher_no, dmy(x.date), x.kind, fmt(x.amount), x.rev_no, x.narration]),
      totals: null,
    };
    case "accounting/integrity": return {
      title: "Integrity Monitor", subtitle: "Nightly checks on the books",
      columns: ["Check", "Result"],
      rows: (() => {
        const tb = Q1(`SELECT COALESCE(SUM(vl.debit),0) d, COALESCE(SUM(vl.credit),0) c FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status IN ('posted','reversed')`);
        const orphans = Q1("SELECT COUNT(*) c FROM vouchers v WHERE NOT EXISTS (SELECT 1 FROM voucher_lines vl WHERE vl.voucher_id=v.id)").c;
        const unbal = Q1(`SELECT COUNT(*) c FROM (SELECT v.id, SUM(vl.debit) d, SUM(vl.credit) c FROM vouchers v JOIN voucher_lines vl ON vl.voucher_id=v.id WHERE v.status='posted' GROUP BY v.id HAVING ABS(d-c) > 0.005)`).c;
        const exc = (() => { try { return Q1("SELECT COUNT(*) c FROM posting_exceptions WHERE status='open'").c; } catch { return 0; } })();
        return [
          ["Trial balance (Dr = Cr)", Math.abs(r2(tb.d - tb.c)) <= 0.01 ? `BALANCED (${fmt(tb.d)})` : `MISMATCH — Dr ${fmt(tb.d)} vs Cr ${fmt(tb.c)}`],
          ["Unbalanced posted vouchers", unbal === 0 ? "None" : `${unbal} voucher(s)`],
          ["Orphan vouchers (no lines)", orphans === 0 ? "None" : `${orphans} voucher(s)`],
          ["Open posting exceptions", exc === 0 ? "None" : `${exc} exception(s) — retry from Exceptions tab`],
          ["Audit hash chain", "Verified on every write (hash-chained, append-only)"],
        ];
      })(),
      totals: null,
    };
    case "accounting/statements-summary": return {
      title: "Statements Summary", subtitle: "Headline figures — print each statement in full from the Statements tab",
      columns: ["Statement", "Headline"],
      rows: (() => {
        const out = [];
        try {
          const ie = Q1(`SELECT
            COALESCE(SUM(CASE WHEN a.code LIKE '4%' THEN vl.credit - vl.debit ELSE 0 END),0) inc,
            COALESCE(SUM(CASE WHEN a.code LIKE '5%' THEN vl.debit - vl.credit ELSE 0 END),0) exp
            FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status IN ('posted','reversed')`);
          out.push(["Income and Expenditure", `Income ${fmt(ie.inc)} · Expenditure ${fmt(ie.exp)} · ${ie.inc >= ie.exp ? "Surplus" : "Deficit"} ${fmt(Math.abs(r2(ie.inc - ie.exp)))}`]);
          const cb = Q1(`SELECT COALESCE(SUM(CASE WHEN a.code IN ('1100','1200') THEN vl.debit - vl.credit ELSE 0 END),0) v
            FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status IN ('posted','reversed')`);
          out.push(["Receipts and Payments", `Closing cash and bank ${fmt(cb.v)}`]);
          out.push(["Balance Sheet", "Assets, liabilities and funds with prior-year comparison — print from the Statements tab"]);
          out.push(["Cash Flow", "Operating, investing and financing movements — print from the Statements tab"]);
          const funds = Q1("SELECT COUNT(*) c FROM donation_funds").c;
          out.push(["Fund Statement", `${funds} funds tracked with opening, additions, utilisation and closing`]);
        } catch { out.push(["Statements", "Computed live from the ledger in the Statements tab"]); }
        return out;
      })(),
      totals: null,
    };
    default: return null;
  }
}
/* report helper kept for callers that still need vehicle ids by registration */
function v_id(reg) { return Q1("SELECT id FROM fleet_vehicles WHERE reg_no=?", [reg])?.id; }
r.get("/api/suite/v2/:module/reports", requireAuth(READ), (req, res) => {
  if (!platformGate(req, res)) return;
  const list = REPORTS_INDEX[req.params.module];
  if (!list) return res.status(404).json(fail("Unknown module"));
  res.json(ok({ reports: list }));
});
r.get("/api/suite/v2/:module/reports/:key", requireAuth(READ), (req, res) => {
  if (!platformGate(req, res)) return;
  const d = reportData(req.params.module, req.params.key);
  if (!d) return res.status(404).json(fail("Unknown report"));
  res.json(ok({ module: req.params.module, key: req.params.key, ...d, generated_at: nowLocal() }));
});
r.get("/api/suite/v2/:module/reports/:key/print", requireAuth(READ), (req, res) => {
  if (!platformGate(req, res)) return;
  const d = reportData(req.params.module, req.params.key);
  if (!d) return res.status(404).json(fail("Unknown report"));
  const school = schoolMeta();
  const body = `
    <h2 class="dt">${esc(d.title)}</h2>
    <div class="dsub">${esc(d.subtitle || "")} · generated ${dmy(todayLocal())}</div>
    <table class="doc" style="margin-top:8px">
      <thead><tr>${d.columns.map((c, i) => `<th class="${i > 0 ? "r" : ""}">${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${d.rows.map((row) => `<tr>${row.map((cell, i) => `<td class="${i > 0 ? "r" : ""}">${esc(String(cell ?? "—"))}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${d.columns.length}" style="text-align:center;color:#5B6B8C">No data</td></tr>`}</tbody>
      ${d.totals ? `<tfoot><tr class="tot">${d.totals.map((cell, i) => `<td class="${i > 0 ? "r" : ""}">${esc(String(cell ?? ""))}</td>`).join("")}</tr></tfoot>` : ""}
    </table>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Report Engine</div><div class="s"><div class="line">Verified by</div>Accounts</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: d.title, docMeta: [MODULES_META[req.params.module]?.name || req.params.module, "Suite report"], bodyHtml: body, school,
    footerNote: "Totals reconcile with the module screen — both read the same tables" }), `report-${req.params.module}-${req.params.key}`);
});

/* ============================ module register surfaces (K1-K3, K6) ============================ */
/* Fleet */
registerEntity({
  path: "fleet/vehicles", table: "fleet_vehicles", label: "Vehicle", auditEntity: "fleet_vehicle",
  select: `t.*, p.display_name driver, br.name route`, joins: `t LEFT JOIN parties p ON p.id=t.driver_party_id LEFT JOIN bus_routes br ON br.id=t.route_id`,
  search: ["t.reg_no", "t.vehicle_type", "t.gps_id", "p.display_name"], filters: { status: "t.status", type: "t.vehicle_type" },
  detail: (id) => {
    const row = Q1(`SELECT t.*, p.display_name driver, br.name route FROM fleet_vehicles t LEFT JOIN parties p ON p.id=t.driver_party_id LEFT JOIN bus_routes br ON br.id=t.route_id WHERE t.id=?`, id);
    if (!row) return null;
    const fuel = Q(`SELECT * FROM fleet_fuel_log WHERE vehicle_id=? ORDER BY entry_date DESC LIMIT 6`, id);
    const svc = Q(`SELECT * FROM fleet_service_orders WHERE vehicle_id=? ORDER BY service_date DESC LIMIT 5`, id);
    const trips = Q(`SELECT * FROM fleet_trip_sheets WHERE vehicle_id=? ORDER BY trip_date DESC LIMIT 5`, id);
    const cost = { fuel: r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM fleet_fuel_log WHERE vehicle_id=?", [id]).v), maint: r2(Q1("SELECT COALESCE(SUM(cost),0) v FROM fleet_service_orders WHERE vehicle_id=?", [id]).v) };
    return { ...row, fuel_recent: fuel, service_recent: svc, trips_recent: trips, cost };
  },
  detailSql: "", provenance: (row) => ({ created_by: row.created_by || "System", created_at: row.created_at, source_module: "Fleet & Fuel register" }),
});
registerEntity({
  path: "fleet/fuel", table: "fleet_fuel_log", label: "Fuel entry", auditEntity: "fleet_fuel",
  select: `t.*, v.reg_no vehicle`, joins: `t JOIN fleet_vehicles v ON v.id=t.vehicle_id`,
  search: ["v.reg_no", "t.bill_no"], filters: { mode: "t.pay_mode", source: "t.source_module" },
  order: "t.entry_date DESC, t.id DESC",
  detail: (id) => {
    const row = Q1(`SELECT t.*, v.reg_no vehicle, v.tank_capacity FROM fleet_fuel_log t JOIN fleet_vehicles v ON v.id=t.vehicle_id WHERE t.id=?`, id);
    if (!row) return null;
    const flags = (() => { try { return JSON.parse(row.flags_json || "{}"); } catch { return {}; } })();
    return { ...row, flags };
  },
  detailSql: "",
  create: (req) => {
    const { vehicle_id, entry_date, litres, rate, pay_mode, bill_no, odometer } = req.body || {};
    if (!vehicle_id || !entry_date || !litres || !rate) throw new Error("vehicle, date, litres and rate are required");
    const v = Q1("SELECT * FROM fleet_vehicles WHERE id=?", [vehicle_id]);
    if (!v) throw new Error("Vehicle not found");
    const amount = r2(litres * rate);
    const flags = [];
    if (litres > v.tank_capacity) flags.push(`Fill ${litres} L exceeds tank capacity ${v.tank_capacity} L`);
    const last = Q1("SELECT odometer FROM fleet_fuel_log WHERE vehicle_id=? ORDER BY id DESC LIMIT 1", [vehicle_id]);
    if (last?.odometer && Number(odometer) <= last.odometer) flags.push(`Odometer ${odometer} km not ahead of last fill (${last.odometer} km)`);
    const res = run(`INSERT INTO fleet_fuel_log (vehicle_id, entry_date, litres, rate, amount, odometer, pay_mode, bill_no, source_module, flags_json, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [vehicle_id, entry_date, litres, rate, amount, odometer || null, pay_mode || "direct", bill_no || null, "manual",
      JSON.stringify(flags.length ? { fuel_guard: flags } : {}), req.user.name, nowLocal()]);
    const id = Number(res.lastInsertRowid);
    let voucher_no = null;
    try {
      const evx = emitPostingEvent({ source_module: "Fleet", source_id: `fuel-${id}`, event_type: pay_mode === "advance" ? "fuel.paid" : "fuel.settled",
        payload: { amount, mode: "Cash", date: entry_date, narration: `Fuel ${litres} L for ${v.reg_no}${bill_no ? ` (bill ${bill_no})` : ""}`, account_code: "5400", vehicle: v.reg_no }, actor: req.user.name });
      voucher_no = evx?.voucher?.voucher_no || null;
      if (voucher_no) run("UPDATE fleet_fuel_log SET voucher_no=? WHERE id=?", [voucher_no, id]);
    } catch (e) { requestApproval({ module: "Fleet", entity: "fuel_retry", entity_id: id, title: `Fuel entry could not post: ${e.message}`, amount, requested_by: req.user.name }); }
    if (odometer) run("UPDATE fleet_vehicles SET odometer=? WHERE id=?", [odometer, vehicle_id]);
    return { id, amount, voucher_no, fuel_guard: flags };
  },
});
registerEntity({
  path: "fleet/service", table: "fleet_service_orders", label: "Service order", auditEntity: "fleet_service",
  select: `t.*, v.reg_no vehicle, p.display_name vendor`, joins: `t JOIN fleet_vehicles v ON v.id=t.vehicle_id LEFT JOIN parties p ON p.id=t.vendor_party_id`,
  search: ["t.order_no", "v.reg_no", "t.notes"], filters: { status: "t.status" },
  detail: (id) => Q1(`SELECT t.*, v.reg_no vehicle, p.display_name vendor FROM fleet_service_orders t JOIN fleet_vehicles v ON v.id=t.vehicle_id LEFT JOIN parties p ON p.id=t.vendor_party_id WHERE t.id=?`, id),
  detailSql: "",
  create: (req) => {
    const { vehicle_id, kind, vendor_party_id, service_date, odometer, cost, notes } = req.body || {};
    if (!vehicle_id || !cost || !service_date) throw new Error("vehicle, date and cost are required");
    const n = Q1("SELECT COUNT(*) c FROM fleet_service_orders").c + 102;
    const res = run(`INSERT INTO fleet_service_orders (order_no, vehicle_id, kind, vendor_party_id, service_date, odometer, cost, notes, status, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [`SO-2026-${pad(n, 4)}`, vehicle_id, kind || "service", vendor_party_id || null, service_date, odometer || null, r2(cost), notes || null, "completed", req.user.name, nowLocal()]);
    const id = Number(res.lastInsertRowid);
    let voucher_no = null;
    if (cost >= 20000) {
      requestApproval({ module: "Fleet", entity: "service_order", entity_id: id, title: `Service order SO-2026-${pad(n, 4)} — ${inr(cost)}`, amount: cost, requested_by: req.user.name });
    } else {
      try {
        const evx = emitPostingEvent({ source_module: "Fleet", source_id: `svc-${id}`, event_type: "maintenance.billed", payload: { amount: r2(cost), mode: "Bank", date: service_date, narration: notes || `Maintenance ${`SO-2026-${pad(n, 4)}`}`, account_code: "5300", vendor_party_id: vendor_party_id || null }, actor: req.user.name });
        voucher_no = evx?.voucher?.voucher_no || null;
        if (voucher_no) run("UPDATE fleet_service_orders SET voucher_no=? WHERE id=?", [voucher_no, id]);
      } catch (e) { console.warn("[suite] svc create post:", e.message); }
    }
    return { id, order_no: `SO-2026-${pad(n, 4)}`, voucher_no, approval: cost >= 20000 ? "requested (above ₹20,000)" : null };
  },
});
registerEntity({
  path: "fleet/trips", table: "fleet_trip_sheets", label: "Trip sheet", auditEntity: "fleet_trip",
  select: `t.*, v.reg_no vehicle`, joins: `t JOIN fleet_vehicles v ON v.id=t.vehicle_id`,
  search: ["t.sheet_no", "v.reg_no"], filters: { status: "t.status" },
  order: "t.trip_date DESC, t.id DESC",
  detail: (id) => Q1(`SELECT t.*, v.reg_no vehicle, br.name route FROM fleet_trip_sheets t JOIN fleet_vehicles v ON v.id=t.vehicle_id LEFT JOIN bus_routes br ON br.id=t.route_id WHERE t.id=?`, id),
  detailSql: "",
});
/* Store */
registerEntity({
  path: "store/items", table: "store_items", label: "Stock item", auditEntity: "store_item",
  select: "t.*", search: ["t.sku", "t.name", "t.category"], filters: { category: "t.category", status: "t.status" },
  detail: (id) => {
    const row = Q1("SELECT * FROM store_items WHERE id=?", [id]);
    if (!row) return null;
    return { ...row, price_memory: priceMemory(id), movements: Q("SELECT * FROM store_movements WHERE item_id=? ORDER BY id DESC LIMIT 10", id) };
  },
  detailSql: "",
});
registerEntity({
  path: "store/indents", table: "store_indents", label: "Indent", auditEntity: "store_indent",
  select: "t.*", search: ["t.indent_no", "t.department", "t.requested_by"], filters: { status: "t.status" },
  order: "t.id DESC",
  detail: (id) => { const row = Q1("SELECT * FROM store_indents WHERE id=?", [id]); if (!row) return null; return { ...row, lines: JSON.parse(row.lines_json || "[]"), price_memory: JSON.parse(row.price_memory_json || "{}") }; },
  detailSql: "",
  create: (req) => {
    const { department, needed_by, notes, lines } = req.body || {};
    if (!department || !lines?.length) throw new Error("department and at least one line are required");
    const n = Q1("SELECT COUNT(*) c FROM store_indents").c + 302;
    const enriched = lines.map((l) => ({ ...l, price_memory: priceMemory(l.item_id) }));
    const total = r2(enriched.reduce((s, l) => s + (l.qty || 0) * (l.rate || 0), 0));
    const budget_head = department === "Academics" ? "5500 Academic Materials" : "5300 Maintenance";
    const res = run(`INSERT INTO store_indents (indent_no, department, needed_by, status, requested_by, budget_head, notes, created_at, price_memory_json, lines_json)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [`IND-2026-${pad(n, 4)}`, department, needed_by || null, "draft", req.user.name, budget_head, notes || null, nowLocal(),
      JSON.stringify({ note: "Price Memory captured at indent time" }), JSON.stringify({ lines: enriched, total })]);
    return { id: Number(res.lastInsertRowid), indent_no: `IND-2026-${pad(n, 4)}`, total };
  },
  cancel: (id, reason) => {
    if (!reason) throw new Error("A reason is required to cancel an indent");
    const row = Q1("SELECT * FROM store_indents WHERE id=?", [id]);
    if (!row) throw new Error("Indent not found");
    if (row.status === "fulfilled") throw new Error("Fulfilled indents cannot be cancelled");
    run("UPDATE store_indents SET status='cancelled' WHERE id=?", [id]);
    return { id: Number(id), status: "cancelled" };
  },
});
registerEntity({
  path: "store/pos", table: "store_pos", label: "Purchase order", auditEntity: "store_po",
  select: `t.*, p.display_name vendor`, joins: `t LEFT JOIN parties p ON p.id=t.vendor_party_id`,
  search: ["t.po_no", "p.display_name"], filters: { status: "t.status" },
  detail: (id) => { const row = Q1(`SELECT t.*, p.display_name vendor FROM store_pos t LEFT JOIN parties p ON p.id=t.vendor_party_id WHERE t.id=?`, id); if (!row) return null; return { ...row, lines: JSON.parse(row.lines_json || "[]") }; },
  detailSql: "",
  create: (req) => {
    const { vendor_party_id, po_date, lines, indent_id } = req.body || {};
    if (!vendor_party_id || !lines?.length) throw new Error("vendor and lines are required");
    const n = Q1("SELECT COUNT(*) c FROM store_pos").c + 402;
    const po_no = `PO-2026-${pad(n, 4)}`;
    const withAmt = lines.map((l) => ({ ...l, amount: r2((l.qty || 0) * (l.rate || 0)) }));
    const total = r2(withAmt.reduce((s, l) => s + l.amount, 0));
    const res = run(`INSERT INTO store_pos (po_no, vendor_party_id, indent_id, po_date, total, gst, status, lines_json, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [po_no, vendor_party_id, indent_id || null, po_date || todayLocal(), total, r2(total * 0.12), "draft", JSON.stringify(withAmt), req.user.name, nowLocal()]);
    requestApproval({ module: "Store", entity: "store_po", entity_id: Number(res.lastInsertRowid), title: `${po_no} — ${Q1("SELECT display_name FROM parties WHERE id=?", [vendor_party_id])?.display_name || "Vendor"} ${inr(total)}`, amount: total, requested_by: req.user.name });
    return { id: Number(res.lastInsertRowid), po_no, total, approval: "requested" };
  },
  cancel: (id, reason, req) => {
    if (!reason) throw new Error("A reason is required to cancel a PO");
    const row = Q1("SELECT * FROM store_pos WHERE id=?", [id]);
    if (!row) throw new Error("PO not found");
    if (row.status === "received") throw new Error("Received POs cannot be cancelled — raise a return instead");
    run("UPDATE store_pos SET status='cancelled', cancel_reason=? WHERE id=?", [reason, id]);
    auditSuite(req, "CANCEL", "store_po", id, { reason });
    return { id: Number(id), status: "cancelled" };
  },
});
registerEntity({
  path: "store/grns", table: "store_grns", label: "GRN", auditEntity: "store_grn",
  select: `t.*, p.display_name vendor, po.po_no`, joins: `t LEFT JOIN parties p ON p.id=t.vendor_party_id LEFT JOIN store_pos po ON po.id=t.po_id`,
  search: ["t.grn_no", "t.invoice_no", "p.display_name"], filters: { status: "t.status" },
  detail: (id) => { const row = Q1(`SELECT t.*, p.display_name vendor, po.po_no FROM store_grns t LEFT JOIN parties p ON p.id=t.vendor_party_id LEFT JOIN store_pos po ON po.id=t.po_id WHERE t.id=?`, id); if (!row) return null; return { ...row, lines: JSON.parse(row.lines_json || "[]") }; },
  detailSql: "",
  create: (req) => {
    const { po_id, vendor_party_id, grn_date, invoice_no, lines } = req.body || {};
    if (!vendor_party_id || !lines?.length) throw new Error("vendor and received lines are required");
    const n = Q1("SELECT COUNT(*) c FROM store_grns").c + 502;
    const grn_no = `GRN-2026-${pad(n, 4)}`;
    const total = r2(lines.reduce((s, l) => s + (l.received || l.qty || 0) * (l.rate || 0), 0));
    const res = run(`INSERT INTO store_grns (grn_no, po_id, vendor_party_id, grn_date, invoice_no, total, received_by, status, lines_json, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [grn_no, po_id || null, vendor_party_id, grn_date || todayLocal(), invoice_no || null, total, req.user.name, "posted", JSON.stringify(lines), nowLocal()]);
    const id = Number(res.lastInsertRowid);
    let voucher_no = null;
    try {
      const evx = emitPostingEvent({ source_module: "Store", source_id: `grn-${id}`, event_type: "grn.posted", payload: { amount: total, date: grn_date || todayLocal(), narration: `GRN ${grn_no}${invoice_no ? ` (invoice ${invoice_no})` : ""}`, stock_account: "1250", vendor_party_id }, actor: req.user.name });
      voucher_no = evx?.voucher?.voucher_no || null;
      if (voucher_no) run("UPDATE store_grns SET voucher_no=? WHERE id=?", [voucher_no, id]);
    } catch (e) { console.warn("[suite] grn create post:", e.message); }
    for (const l of lines) {
      run(`INSERT INTO store_movements (item_id, move_date, kind, qty, rate, department, ref_no, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
        [l.item_id, grn_date || todayLocal(), "receipt", l.received || l.qty, l.rate, null, grn_no, req.user.name, nowLocal()]);
      run(`UPDATE store_items SET stock_qty = stock_qty + ?, avg_cost = ROUND((avg_cost * 1 + ?)/2, 2) WHERE id=?`, [l.received || l.qty, l.rate || 0, l.item_id]);
    }
    if (po_id) run("UPDATE store_pos SET status='received' WHERE id=?", [po_id]);
    return { id, grn_no, total, voucher_no };
  },
});
registerEntity({
  path: "store/bills", table: "store_bills", label: "Vendor bill", auditEntity: "store_bill",
  select: `t.*, p.display_name vendor, g.grn_no`, joins: `t LEFT JOIN parties p ON p.id=t.vendor_party_id LEFT JOIN store_grns g ON g.id=t.grn_id`,
  search: ["t.bill_no", "p.display_name"], filters: { status: "t.status" },
  detail: (id) => Q1(`SELECT t.*, p.display_name vendor, g.grn_no FROM store_bills t LEFT JOIN parties p ON p.id=t.vendor_party_id LEFT JOIN store_grns g ON g.id=t.grn_id WHERE t.id=?`, id),
  detailSql: "",
});
/* Assets */
registerEntity({
  path: "assets/register", table: "asset_register", label: "Asset", auditEntity: "asset",
  select: `t.*, c.name category, c.life_years`, joins: `t LEFT JOIN asset_categories c ON c.id=t.category_id`,
  search: ["t.tag_no", "t.name", "t.custodian", "t.location"], filters: { status: "t.status", category: "t.category_id" },
  detail: (id) => {
    const row = Q1(`SELECT t.*, c.name category, c.life_years FROM asset_register t LEFT JOIN asset_categories c ON c.id=t.category_id WHERE t.id=?`, id);
    if (!row) return null;
    const tickets = Q("SELECT * FROM asset_tickets WHERE asset_id=? ORDER BY id DESC LIMIT 8", id);
    const monthly = row.cost && row.life_years ? r2(row.cost / (row.life_years * 12)) : null;
    return { ...row, tickets, monthly_depreciation: monthly, verify_url: `/verify/asset/${row.qr_token}` };
  },
  detailSql: "",
  create: (req) => {
    const { name, category_id, purchased_on, cost, custodian, location, warranty_end } = req.body || {};
    if (!name || !category_id || !cost) throw new Error("name, category and cost are required");
    const n = Q1("SELECT COUNT(*) c FROM asset_register").c + 1002;
    const tag_no = `SOHS-AST-${pad(n, 4)}`;
    const qr = sha256(`asset|${tag_no}|${name}`).slice(0, 24);
    const res = run(`INSERT INTO asset_register (tag_no, name, category_id, purchased_on, cost, custodian, location, campus, status, warranty_end, qr_token, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [tag_no, name, category_id, purchased_on || todayLocal(), r2(cost), custodian || null, location || null, "HQ", "active", warranty_end || null, qr, nowLocal()]);
    const id = Number(res.lastInsertRowid);
    let voucher_no = null;
    try {
      const evx = emitPostingEvent({ source_module: "Assets", source_id: `asset-${id}`, event_type: "asset.capitalised", payload: { amount: r2(cost), date: purchased_on || todayLocal(), narration: `Asset capitalised — ${name} (${tag_no})`, vendor_party_id: null }, actor: req.user.name });
      voucher_no = evx?.voucher?.voucher_no || null;
    } catch (e) { console.warn("[suite] asset cap post:", e.message); }
    return { id, tag_no, voucher_no };
  },
});
registerEntity({
  path: "assets/tickets", table: "asset_tickets", label: "Service ticket", auditEntity: "asset_ticket",
  select: `t.*, a.name asset, a.location asset_location, a.qr_token`, joins: `t JOIN asset_register a ON a.id=t.asset_id`,
  search: ["t.ticket_no", "a.name", "t.issue", "t.raised_by"], filters: { status: "t.status", priority: "t.priority" },
  order: "t.id DESC",
  detail: (id) => Q1(`SELECT t.*, a.name asset, a.location asset_location FROM asset_tickets t JOIN asset_register a ON a.id=t.asset_id WHERE t.id=?`, id),
  detailSql: "",
  create: (req) => {
    const { asset_id, issue, priority, raised_by } = req.body || {};
    if (!asset_id || !issue) throw new Error("asset and issue are required");
    const a = Q1("SELECT * FROM asset_register WHERE id=?", [asset_id]);
    if (!a) throw new Error("Asset not found");
    const n = Q1("SELECT COUNT(*) c FROM asset_tickets").c + 802;
    const ticket_no = `AST-TKT-${pad(n, 4)}`;
    const res = run(`INSERT INTO asset_tickets (ticket_no, asset_id, raised_by, issue, priority, status, sla_due, created_at)
      VALUES (?,?,?,?,?, 'open', datetime('now','+2 days'), ?)`,
      [ticket_no, asset_id, raised_by || req.user.name, issue, priority || "normal", nowLocal()]);
    return { id: Number(res.lastInsertRowid), ticket_no, scan_prefill: a.qr_token ? "Scan-to-Report ready" : null };
  },
});
/* Donations */
registerEntity({
  path: "donations/entries", table: "donation_entries", label: "Donation", auditEntity: "donation",
  select: `t.*, p.display_name donor, f.name fund, c.name campaign`,
  joins: `t LEFT JOIN parties p ON p.id=t.donor_party_id LEFT JOIN donation_funds f ON f.id=t.fund_id LEFT JOIN donation_campaigns c ON c.id=t.campaign_id`,
  search: ["t.receipt_no", "p.display_name", "t.purpose"], filters: { mode: "t.mode", fund: "t.fund_id" },
  order: "t.donate_date DESC, t.id DESC",
  detail: (id) => Q1(`SELECT t.*, p.display_name donor, p.mobile donor_mobile, f.name fund, f.restricted, c.name campaign
    FROM donation_entries t LEFT JOIN parties p ON p.id=t.donor_party_id LEFT JOIN donation_funds f ON f.id=t.fund_id LEFT JOIN donation_campaigns c ON c.id=t.campaign_id WHERE t.id=?`, id),
  detailSql: "",
  create: (req) => {
    const { donor_party_id, fund_id, campaign_id, donate_date, amount, mode, purpose, anonymous } = req.body || {};
    if (!donor_party_id || !amount || !donate_date) throw new Error("donor, date and amount are required");
    const n = Q1("SELECT COUNT(*) c FROM donation_entries").c + 902;
    const receipt_no = `DON-2026-${pad(n, 4)}`;
    const fund = Q1("SELECT * FROM donation_funds WHERE id=?", [fund_id]);
    const res = run(`INSERT INTO donation_entries (receipt_no, donor_party_id, campaign_id, fund_id, donate_date, amount, mode, purpose, anonymous, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [receipt_no, donor_party_id, campaign_id || null, fund_id || null, donate_date, r2(amount), mode || "Bank", purpose || null, anonymous ? 1 : 0, req.user.name, nowLocal()]);
    const id = Number(res.lastInsertRowid);
    const token = issueVerifyToken("Donations", { doc_no: receipt_no, date: donate_date, doc_type: "Donation Receipt", amount: r2(amount), status: "posted" });
    run("UPDATE donation_entries SET verify_token=? WHERE id=?", [token, id]);
    let voucher_no = null;
    try {
      const evx = emitPostingEvent({ source_module: "Donations", source_id: `don-${id}`, event_type: "donation.received",
        payload: { amount: r2(amount), mode: mode === "Cash" ? "Cash" : "Bank", date: donate_date, narration: `Donation ${receipt_no}${purpose ? ` — ${purpose}` : ""}`, fund_account: fund?.restricted ? "3200" : "4500" }, actor: req.user.name });
      voucher_no = evx?.voucher?.voucher_no || null;
      if (voucher_no) run("UPDATE donation_entries SET voucher_no=? WHERE id=?", [voucher_no, id]);
    } catch (e) { console.warn("[suite] don create post:", e.message); }
    return { id, receipt_no, voucher_no, verify_token: token };
  },
});
registerEntity({
  path: "donations/utilisations", table: "donation_utilisations", label: "Fund utilisation", auditEntity: "fund_utilisation",
  select: `t.*, f.name fund`, joins: `t LEFT JOIN donation_funds f ON f.id=t.fund_id`,
  search: ["t.util_no", "t.purpose", "f.name"], filters: { status: "t.status" },
  detail: (id) => Q1(`SELECT t.*, f.name fund FROM donation_utilisations t LEFT JOIN donation_funds f ON f.id=t.fund_id WHERE t.id=?`, id),
  detailSql: "",
  create: (req) => {
    const { fund_id, util_date, amount, purpose, payee } = req.body || {};
    if (!fund_id || !amount) throw new Error("fund and amount are required");
    const n = Q1("SELECT COUNT(*) c FROM donation_utilisations").c + 952;
    const util_no = `FUT-2026-${pad(n, 4)}`;
    const res = run(`INSERT INTO donation_utilisations (util_no, fund_id, util_date, amount, purpose, payee, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      [util_no, fund_id, util_date || todayLocal(), r2(amount), purpose || null, payee || null, req.user.name, nowLocal()]);
    requestApproval({ module: "Donations", entity: "fund_utilisation", entity_id: Number(res.lastInsertRowid), title: `${Q1("SELECT name FROM donation_funds WHERE id=?", [fund_id])?.name} — ${inr(amount)}`, amount, requested_by: req.user.name });
    return { id: Number(res.lastInsertRowid), util_no, approval: "requested" };
  },
});
registerEntity({
  path: "donations/pledges", table: "donation_pledges", label: "Pledge", auditEntity: "donation_pledge",
  select: `t.*, p.display_name donor, c.name campaign`, joins: `t LEFT JOIN parties p ON p.id=t.donor_party_id LEFT JOIN donation_campaigns c ON c.id=t.campaign_id`,
  search: ["p.display_name"], filters: { status: "t.status" },
  detail: (id) => Q1(`SELECT t.*, p.display_name donor, c.name campaign FROM donation_pledges t LEFT JOIN parties p ON p.id=t.donor_party_id LEFT JOIN donation_campaigns c ON c.id=t.campaign_id WHERE t.id=?`, id),
  detailSql: "",
});
registerEntity({
  path: "donations/alumni", table: "donation_alumni", label: "Alumnus", auditEntity: "alumni",
  select: "t.*", search: ["t.name", "t.batch", "t.profession"], filters: {},
  detail: (id) => Q1("SELECT * FROM donation_alumni WHERE id=?", id), detailSql: "",
});
/* Events */
registerEntity({
  path: "events/projects", table: "event_projects", label: "Event", auditEntity: "event",
  select: "t.*", search: ["t.code", "t.name", "t.coordinator"], filters: { status: "t.status", kind: "t.kind" },
  detail: (id) => {
    const row = Q1("SELECT * FROM event_projects WHERE id=?", [id]);
    if (!row) return null;
    const parts = Q("SELECT * FROM event_participants WHERE event_id=? ORDER BY id", id);
    const exp = Q("SELECT * FROM event_expenses WHERE event_id=? ORDER BY id", id);
    const settlement = Q1("SELECT * FROM event_settlements WHERE event_id=?", [id]);
    const income = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='income'", [id]).v);
    const expense = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='expense'", [id]).v);
    return { ...row, participants: parts, expenses: exp, settlement, income, expense, result: r2(income - expense) };
  },
  detailSql: "",
  create: (req) => {
    const { name, kind, start_date, end_date, budget, coordinator } = req.body || {};
    if (!name || !start_date) throw new Error("name and start date are required");
    const n = Q1("SELECT COUNT(*) c FROM event_projects").c + 1;
    const code = `EV-${pad(n, 3)}`;
    const res = run(`INSERT INTO event_projects (code, name, kind, start_date, end_date, budget, coordinator, status, campus, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [code, name, kind || "academic", start_date, end_date || start_date, r2(budget || 0), coordinator || null, "planning", "HQ", nowLocal()]);
    return { id: Number(res.lastInsertRowid), code };
  },
  cancel: (id, reason, req) => {
    if (!reason) throw new Error("A reason is required to cancel an event");
    run("UPDATE event_projects SET status='cancelled' WHERE id=?", [id]);
    auditSuite(req, "CANCEL", "event", id, { reason });
    return { id: Number(id), status: "cancelled" };
  },
});
registerEntity({
  path: "events/expenses", table: "event_expenses", label: "Event expense", auditEntity: "event_expense",
  select: `t.*, e.name event, e.code`, joins: `t JOIN event_projects e ON e.id=t.event_id`,
  search: ["t.description", "e.name", "e.code"], filters: { kind: "t.kind" },
  detail: (id) => Q1(`SELECT t.*, e.name event, e.code FROM event_expenses t JOIN event_projects e ON e.id=t.event_id WHERE t.id=?`, id),
  detailSql: "",
  create: (req) => {
    const { event_id, description, amount, spend_date, kind } = req.body || {};
    if (!event_id || !description || !amount) throw new Error("event, description and amount are required");
    const res = run(`INSERT INTO event_expenses (event_id, description, amount, spend_date, kind, created_by, created_at) VALUES (?,?,?,?,?,?,?)`,
      [event_id, description, r2(amount), spend_date || todayLocal(), kind || "expense", req.user.name, nowLocal()]);
    const id = Number(res.lastInsertRowid);
    if (kind === "income") {
      let voucher_no = null;
      try {
        const evx = emitPostingEvent({ source_module: "Events", source_id: `evfee-${id}`, event_type: "event.fee_collected", payload: { amount: r2(amount), mode: "Cash", date: spend_date || todayLocal(), narration: description }, actor: req.user.name });
        voucher_no = evx?.voucher?.voucher_no || null;
        if (voucher_no) run("UPDATE event_expenses SET voucher_no=? WHERE id=?", [voucher_no, id]);
      } catch (e) { console.warn("[suite] evfee create post:", e.message); }
      return { id, voucher_no };
    }
    if (amount >= 50000) {
      requestApproval({ module: "Events", entity: "event_expense", entity_id: id, title: `${description} — ${inr(amount)}`, amount, requested_by: req.user.name });
      return { id, approval: "requested (above ₹50,000)" };
    }
    let voucher_no = null;
    try {
      const evx = emitPostingEvent({ source_module: "Events", source_id: `evexp-${id}`, event_type: "event.expense_paid", payload: { amount: r2(amount), mode: "Bank", date: spend_date || todayLocal(), narration: description, account_code: "5700" }, actor: req.user.name });
      voucher_no = evx?.voucher?.voucher_no || null;
      if (voucher_no) run("UPDATE event_expenses SET voucher_no=?, status='posted' WHERE id=?", [voucher_no, id]);
    } catch (e) { console.warn("[suite] evexp create post:", e.message); }
    return { id, voucher_no };
  },
});
/* Wallet */
registerEntity({
  path: "wallet/wallets", table: "wallet_accounts", label: "Wallet", auditEntity: "wallet",
  select: `t.*, s.first_name || ' ' || s.last_name student, g.name grade`,
  joins: `t JOIN students s ON s.id=t.student_id JOIN grades g ON g.id=s.grade_id`,
  search: ["s.first_name", "s.last_name", "t.parent_mobile"], filters: { status: "t.status" },
  order: "t.balance DESC",
  detail: (id) => {
    const row = Q1(`SELECT t.*, s.first_name || ' ' || s.last_name student, g.name grade FROM wallet_accounts t JOIN students s ON s.id=t.student_id JOIN grades g ON g.id=s.grade_id WHERE t.id=?`, id);
    if (!row) return null;
    return { ...row, wallet_txns: Q("SELECT * FROM wallet_txns WHERE wallet_id=? ORDER BY txn_date, id LIMIT 30", id) };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: "Parent/Office", created_at: row.created_at, source_module: "Campus Wallet" }),
});
/* Compliance */
registerEntity({
  path: "compliance/items", table: "compliance_items", label: "Compliance item", auditEntity: "compliance_item",
  select: "t.*", search: ["t.title", "t.authority", "t.owner"], filters: { status: "t.status", kind: "t.kind" },
  order: "CASE t.status WHEN 'overdue' THEN 0 WHEN 'due' THEN 1 ELSE 2 END, t.due_date",
  detail: (id) => { const row = Q1("SELECT * FROM compliance_items WHERE id=?", [id]); if (!row) return null; return { ...row, escalation: JSON.parse(row.escalation || "{}") }; },
  detailSql: "",
  create: (req) => {
    const { title, kind, authority, owner, due_date, frequency } = req.body || {};
    if (!title || !due_date) throw new Error("title and due date are required");
    const res = run(`INSERT INTO compliance_items (title, kind, authority, owner, due_date, frequency, status, campus, escalation, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [title, kind || "licence", authority || null, owner || null, due_date, frequency || "annual", "due", "HQ",
      JSON.stringify({ ladder: ["Owner", "Principal", "Chairman"], overdue_escalate_days: 3 }), nowLocal()]);
    return { id: Number(res.lastInsertRowid) };
  },
});
registerEntity({
  path: "compliance/policies", table: "insurance_policies", label: "Insurance policy", auditEntity: "insurance_policy",
  select: `t.*, v.reg_no vehicle`, joins: `t LEFT JOIN fleet_vehicles v ON v.id=t.vehicle_id`,
  search: ["t.policy_no", "t.provider", "t.kind"], filters: { status: "t.status" },
  detail: (id) => { const row = Q1(`SELECT t.*, v.reg_no vehicle FROM insurance_policies t LEFT JOIN fleet_vehicles v ON v.id=t.vehicle_id WHERE t.id=?`, id); if (!row) return null; return { ...row, claims: Q("SELECT * FROM insurance_claims WHERE policy_id=? ORDER BY id DESC", id) }; },
  detailSql: "",
});
registerEntity({
  path: "compliance/claims", table: "insurance_claims", label: "Insurance claim", auditEntity: "insurance_claim",
  select: `t.*, p.policy_no, p.kind policy_kind`, joins: `t JOIN insurance_policies p ON p.id=t.policy_id`,
  search: ["t.claim_no", "t.incident"], filters: { status: "t.status" },
  detail: (id) => Q1(`SELECT t.*, p.policy_no, p.kind policy_kind FROM insurance_claims t JOIN insurance_policies p ON p.id=t.policy_id WHERE t.id=?`, id),
  detailSql: "",
});
registerEntity({
  path: "compliance/inspections", table: "compliance_inspections", label: "Inspection", auditEntity: "inspection",
  select: "t.*", search: ["t.title", "t.inspect_by"], filters: { kind: "t.kind" },
  detail: (id) => Q1("SELECT * FROM compliance_inspections WHERE id=?", id), detailSql: "",
  create: (req) => {
    const { title, kind, inspect_date, inspect_by, result, findings, next_due } = req.body || {};
    if (!title || !inspect_date) throw new Error("title and date are required");
    const res = run(`INSERT INTO compliance_inspections (title, kind, inspect_date, inspect_by, result, findings, next_due, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      [title, kind || "safety", inspect_date, inspect_by || req.user.name, result || "pass", findings || null, next_due || null, nowLocal()]);
    return { id: Number(res.lastInsertRowid) };
  },
});
/* Vault */
registerEntity({
  path: "vault/documents", table: "vault_docs", label: "Vault document", auditEntity: "vault_doc",
  select: "t.*", search: ["t.doc_no", "t.title", "t.category"], filters: { category: "t.category", status: "t.status" },
  detail: (id) => { const row = Q1("SELECT * FROM vault_docs WHERE id=?", [id]); if (!row) return null; return { ...row, versions: Q("SELECT * FROM vault_versions WHERE doc_id=? ORDER BY version DESC", id), sign_requests: Q("SELECT * FROM sign_requests WHERE doc_id=? ORDER BY id DESC", id) }; },
  detailSql: "",
  create: (req) => {
    const { title, category, retention_until, notes } = req.body || {};
    if (!title) throw new Error("title is required");
    const n = Q1("SELECT COUNT(*) c FROM vault_docs").c + 101;
    const doc_no = `VLT-2026-${pad(n, 4)}`;
    const sha = sha256(`vault|${doc_no}|${title}|${nowLocal()}`);
    const res = run(`INSERT INTO vault_docs (doc_no, title, category, version, sha256, size_kb, retention_until, legal_hold, uploaded_by, uploaded_at, status, notes)
      VALUES (?,?,?,1,?,32,?,?,0,?,?,?)`, [doc_no, title, category || "General", sha, retention_until || "2029-03-31", req.user.name, nowLocal(), "filed", notes || null]);
    const id = Number(res.lastInsertRowid);
    run(`INSERT INTO vault_versions (doc_id, version, sha256, uploaded_by, uploaded_at, note) VALUES (?,?,?,?,?,?)`, [id, 1, sha, req.user.name, nowLocal(), "Initial filing"]);
    auditSuite(req, "FILE", "vault_doc", id, { doc_no, sha256: sha.slice(0, 12) + "…" });
    return { id, doc_no, sha256: sha };
  },
});
/* Budget */
registerEntity({
  path: "budget/proposals", table: "budget_proposals", label: "Budget proposal", auditEntity: "budget_proposal",
  select: `t.*, a.name account`, joins: `t LEFT JOIN chart_of_accounts a ON a.id=t.account_id`,
  search: ["t.department"], filters: { status: "t.status" },
  detail: (id) => Q1(`SELECT t.*, a.name account, a.code FROM budget_proposals t LEFT JOIN chart_of_accounts a ON a.id=t.account_id WHERE t.id=?`, id),
  detailSql: "",
});
/* Master data — parties list reuses the existing parties master (K7: no duplicate master) */
registerEntity({
  path: "master-data/parties", table: "parties", label: "Party", auditEntity: "party",
  select: "t.*", search: ["t.display_name", "t.mobile", "t.gstin"], filters: { party_type: "t.party_type", status: "t.status" },
  detail: (id) => {
    const row = Q1("SELECT * FROM parties WHERE id=?", [id]);
    if (!row) return null;
    const links = Q("SELECT * FROM party_links WHERE party_id=?", [id]);
    const vouchers = Q(`SELECT v.id, v.voucher_no, v.date, v.amount, v.kind, v.status FROM vouchers v WHERE v.party_id=? ORDER BY v.id DESC LIMIT 10`, [id]);
    return { ...row, links, vouchers, profile: (() => { try { return JSON.parse(row.profile_json || "{}"); } catch { return {}; } })() };
  },
  detailSql: "",
});

/* ============================ §13 screens added in this pass ============================
   Fleet drivers & routes (M1), store quotes & stocktakes (M2), asset verification drives
   (M3/V09), donation campaigns (M4), event participants & consent (M5), budget scenarios (M9). */
registerEntity({
  /* base filter through a derived table: the roster lists ONLY driver parties
     (the party master stays the single source — K7) */
  path: "fleet/drivers", table: "(SELECT p.* FROM parties p WHERE p.party_type='driver')", label: "Driver", auditEntity: "party", sourceLabel: "Party master (driver)",
  select: `t.*, v.reg_no vehicle, v.id vehicle_id, br.name route, v.odometer`,
  joins: `t LEFT JOIN fleet_vehicles v ON v.driver_party_id=t.id LEFT JOIN bus_routes br ON br.id=v.route_id`,
  search: ["t.display_name", "t.mobile", "v.reg_no"],
  filters: { status: "t.status", vehicle: "v.reg_no" },
  order: "t.display_name",
  detail: (id) => {
    const row = Q1(`SELECT t.*, v.reg_no vehicle, v.vehicle_type, v.tank_capacity, br.name route FROM parties t
      LEFT JOIN fleet_vehicles v ON v.driver_party_id=t.id LEFT JOIN bus_routes br ON br.id=v.route_id WHERE t.id=? AND t.party_type='driver'`, [id]);
    if (!row) return null;
    const fuel = Q(`SELECT f.*, v.reg_no vehicle FROM fleet_fuel_log f JOIN fleet_vehicles v ON v.id=f.vehicle_id WHERE v.driver_party_id=? ORDER BY f.entry_date DESC LIMIT 6`, [id]);
    const advances = Q(`SELECT voucher_no, date, amount, narration FROM vouchers WHERE party_id=? AND kind='Payment' ORDER BY id DESC LIMIT 5`, [id]);
    const trips = Q(`SELECT ts.* FROM fleet_trip_sheets ts JOIN fleet_vehicles v ON v.id=ts.vehicle_id WHERE v.driver_party_id=? ORDER BY ts.trip_date DESC LIMIT 5`, [id]);
    return { ...row, fuel_recent: fuel, advances, trips_recent: trips, profile: (() => { try { return JSON.parse(row.profile_json || "{}"); } catch { return {}; } })() };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: row.created_by || "System", created_at: row.created_at, source_module: "Party master — the only place a person is defined (§2)" }),
});
registerEntity({
  path: "fleet/routes", table: "bus_routes", label: "Route", auditEntity: "bus_route", sourceLabel: "Transport routes (Volume 1)",
  select: `t.*, (SELECT COUNT(*) FROM fleet_vehicles v WHERE v.route_id=t.id) vehicles_assigned,
    (SELECT COUNT(*) FROM students s WHERE s.transport_route_id=t.id) students_on_route`,
  search: ["t.code", "t.name"], filters: {},
  order: "t.id",
  detail: (id) => {
    const row = Q1(`SELECT t.*, (SELECT COUNT(*) FROM fleet_vehicles v WHERE v.route_id=t.id) vehicles_assigned,
      (SELECT COUNT(*) FROM students s WHERE s.transport_route_id=t.id) students_on_route FROM bus_routes t WHERE t.id=?`, [id]);
    if (!row) return null;
    const vehicles = Q(`SELECT v.reg_no, v.vehicle_type, v.seats, v.driver_party_id, p.display_name driver FROM fleet_vehicles v
      LEFT JOIN parties p ON p.id=v.driver_party_id WHERE v.route_id=? ORDER BY v.id`, [id]);
    return { ...row, vehicles };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: "Transport office", created_at: null, source_module: "Routes and stops feed the Fleet register and transport fees" }),
});
registerEntity({
  path: "store/quotes", table: "store_quotes", label: "Quote", auditEntity: "store_quote",
  select: `t.*, i.indent_no, i.department, p.display_name vendor`,
  joins: `t JOIN store_indents i ON i.id=t.indent_id LEFT JOIN parties p ON p.id=t.vendor_party_id`,
  search: ["t.quote_no", "p.display_name", "i.indent_no"], filters: { status: "t.status" },
  order: "t.indent_id, t.amount",
  detail: (id) => {
    const row = Q1(`SELECT t.*, i.indent_no, i.department, i.needed_by, i.lines_json indent_lines, p.display_name vendor, p.gstin
      FROM store_quotes t JOIN store_indents i ON i.id=t.indent_id LEFT JOIN parties p ON p.id=t.vendor_party_id WHERE t.id=?`, [id]);
    if (!row) return null;
    const peers = Q(`SELECT q.quote_no, q.amount, q.delivery_days, pr.display_name vendor FROM store_quotes q
      LEFT JOIN parties pr ON pr.id=q.vendor_party_id WHERE q.indent_id=? AND q.id != ? ORDER BY q.amount`, [row.indent_id, id]);
    return { ...row, indent_lines: (() => { try { return JSON.parse(row.indent_lines || "[]"); } catch { return []; } })(), comparative: peers };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: row.created_by || "Purchase Office", created_at: row.created_at, source_module: "Procurement — quotes and comparative statement" }),
});
registerEntity({
  path: "store/stocktakes", table: "store_stocktakes", label: "Stocktake", auditEntity: "store_stocktake",
  select: "t.*", search: ["t.take_no"], filters: { status: "t.status" }, order: "t.id DESC",
  detail: (id) => {
    const row = Q1("SELECT * FROM store_stocktakes WHERE id=?", [id]);
    if (!row) return null;
    const lines = parseStocktakeLines(row.lines_json);
    const counted = lines.filter((l) => l.counted_qty != null).length;
    return { ...row, lines, counted_lines: counted, pending_lines: lines.length - counted,
      variance_value: row.variance_value ?? null };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: row.created_by || "Store", created_at: row.created_at, source_module: "Store — stocktake (book vs counted)" }),
  create: (req) => {
    const items = Q("SELECT id, sku, name, stock_qty, avg_cost FROM store_items WHERE status='active' ORDER BY id");
    if (!items.length) throw new Error("No active stock items to count");
    const n = Q1("SELECT COUNT(*) c FROM store_stocktakes").c + 1;
    const takeNo = `ST-2026-${pad(n, 3)}`;
    const lines = items.map((it) => ({ item_id: it.id, sku: it.sku, name: it.name, book_qty: it.stock_qty, avg_cost: it.avg_cost, counted_qty: null }));
    const ins = run(`INSERT INTO store_stocktakes (take_no, take_date, status, lines_json, created_by, created_at) VALUES (?,?,?,?,?,?)`,
      [takeNo, todayLocal(), "open", JSON.stringify(lines), req.user.name, nowLocal()]);
    return { id: Number(ins.lastInsertRowid), take_no: takeNo, label: takeNo, lines: lines.length };
  },
});
registerEntity({
  path: "assets/verification", table: "asset_verification_drives", label: "Verification drive", auditEntity: "asset_verification",
  select: "t.*", search: ["t.drive_no", "t.scope"], filters: { status: "t.status" }, order: "t.id DESC",
  detail: (id) => {
    const row = Q1("SELECT * FROM asset_verification_drives WHERE id=?", [id]);
    if (!row) return null;
    const lines = (() => { try { return JSON.parse(row.lines_json || "[]"); } catch { return []; } })();
    return { ...row, lines, sighted: lines.filter((l) => l.found).length, pending: lines.filter((l) => l.sighted === undefined && !l.found_at).length };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: row.created_by || "Facilities", created_at: row.created_at, source_module: "Assets — physical verification drive" }),
  create: (req) => {
    const assets = Q("SELECT id, tag_no, name, custodian, location, cost FROM asset_register WHERE status='active' ORDER BY id");
    if (!assets.length) throw new Error("No active assets in the register");
    const n = Q1("SELECT COUNT(*) c FROM asset_verification_drives").c + 1;
    const driveNo = `AVD-2026-${pad(n, 3)}`;
    const lines = assets.map((a) => ({ asset_id: a.id, tag_no: a.tag_no, name: a.name, expected_location: a.location, expected_custodian: a.custodian, cost: a.cost, found: null, seen_location: null, sighted_by: null }));
    const ins = run(`INSERT INTO asset_verification_drives (drive_no, drive_date, scope, status, lines_json, created_by, created_at) VALUES (?,?,?,?,?,?,?)`,
      [driveNo, todayLocal(), clean(req.body?.scope) || "All campuses", "open", JSON.stringify(lines), req.user.name, nowLocal()]);
    return { id: Number(ins.lastInsertRowid), drive_no: driveNo, label: driveNo, lines: lines.length };
  },
});
registerEntity({
  path: "donations/campaigns", table: "donation_campaigns", label: "Campaign", auditEntity: "donation_campaign",
  select: `t.*, (SELECT COALESCE(SUM(d.amount),0) FROM donation_entries d WHERE d.campaign_id=t.id) raised`,
  search: ["t.name", "t.kind"], filters: { status: "t.status" }, order: "t.id",
  detail: (id) => {
    const row = Q1(`SELECT t.*, (SELECT COALESCE(SUM(d.amount),0) FROM donation_entries d WHERE d.campaign_id=t.id) raised
      FROM donation_campaigns t WHERE t.id=?`, [id]);
    if (!row) return null;
    const entries = Q(`SELECT d.receipt_no, d.donate_date, d.amount, p.display_name donor, d.anonymous FROM donation_entries d
      LEFT JOIN parties p ON p.id=d.donor_party_id WHERE d.campaign_id=? ORDER BY d.donate_date DESC LIMIT 10`, [id]);
    const pledges = Q("SELECT COUNT(*) c, COALESCE(SUM(amount),0) amt FROM donation_pledges WHERE campaign_id=?", [id]);
    return { ...row, entries, pledges_open: pledges.c, pledged: pledges.amt };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: "Development Office", created_at: null, source_module: "Donations — campaigns and fundraising" }),
  create: (req) => {
    const b = req.body || {};
    if (!clean(b.name)) throw new Error("Campaign name is required");
    const ins = run(`INSERT INTO donation_campaigns (name, kind, goal, start_date, end_date, status) VALUES (?,?,?,?,?,?)`,
      [clean(b.name), clean(b.kind) || "annual", Number(b.goal) || 0, b.start_date || todayLocal(), b.end_date || null, "active"]);
    return { id: Number(ins.lastInsertRowid), label: clean(b.name) };
  },
});
registerEntity({
  path: "events/participants", table: "event_participants", label: "Participant", auditEntity: "event_participant",
  select: `t.*, e.name event, e.code event_code`,
  joins: `t JOIN event_projects e ON e.id=t.event_id`,
  search: ["t.participant_name", "e.name", "t.grade"], filters: { consent: "t.consent_status", paid: "t.paid" },
  order: "t.event_id, t.id",
  detail: (id) => {
    const row = Q1(`SELECT t.*, e.name event, e.code, e.kind event_kind, e.start_date, e.end_date, e.coordinator FROM event_participants t
      JOIN event_projects e ON e.id=t.event_id WHERE t.id=?`, [id]);
    if (!row) return null;
    return { ...row };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: "Events coordinator", created_at: row.created_at, source_module: "Events — registrations and consent" }),
  create: (req) => {
    const b = req.body || {};
    const ev = Number(b.event_id);
    if (!ev || !Q1("SELECT id FROM event_projects WHERE id=?", [ev])) throw new Error("Pick a valid event");
    if (!clean(b.participant_name)) throw new Error("Participant name is required");
    const ins = run(`INSERT INTO event_participants (event_id, student_id, participant_name, fee, paid, consent_status, grade, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      [ev, b.student_id || null, clean(b.participant_name), Number(b.fee) || 0, b.paid ? 1 : 0, clean(b.consent_status) || "pending", clean(b.grade) || null, nowLocal()]);
    return { id: Number(ins.lastInsertRowid), label: clean(b.participant_name) };
  },
});
registerEntity({
  path: "budget/scenarios", table: "budget_scenarios", label: "Scenario", auditEntity: "budget_scenario",
  select: "t.*", search: ["t.name"], filters: {}, order: "t.id DESC",
  detail: (id) => {
    const row = Q1("SELECT * FROM budget_scenarios WHERE id=?", [id]);
    if (!row) return null;
    return { ...row, basis: (() => { try { return JSON.parse(row.basis_json || "{}"); } catch { return {}; } })(),
      projection: (() => { try { return JSON.parse(row.projection_json || "{}"); } catch { return {}; } })() };
  },
  detailSql: "",
  provenance: (row) => ({ created_by: row.created_by || "Finance Head", created_at: row.created_at, source_module: "Budget Studio — what-if scenarios before locking the fee structure" }),
  create: (req) => {
    const b = req.body || {};
    if (!clean(b.name)) throw new Error("Scenario name is required");
    const basis = { fee_change_pct: Number(b.fee_change_pct) || 0, intake_change: Number(b.intake_change) || 0, transport_hike_pct: Number(b.transport_hike_pct) || 0 };
    /* honest what-if projection off the live I&E, not a hard-coded number */
    const ie = Q1(`SELECT COALESCE(SUM(CASE WHEN a.code LIKE '4%' THEN vl.credit - vl.debit ELSE 0 END),0) inc,
      COALESCE(SUM(CASE WHEN a.code LIKE '5%' THEN vl.debit - vl.credit ELSE 0 END),0) exp
      FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status IN ('posted','reversed')`);
    const income = r2(ie.inc * (1 + (basis.fee_change_pct || 0) / 100));
    const expenditure = r2(ie.exp);
    const projection = { income, expenditure, surplus: r2(income - expenditure), note: "Projection applies the fee change to live ledger income; other assumptions are [VERIFY] with the Finance Head." };
    const ins = run(`INSERT INTO budget_scenarios (name, basis_json, projection_json, created_by, created_at) VALUES (?,?,?,?,?)`,
      [clean(b.name), JSON.stringify(basis), JSON.stringify(projection), req.user.name, nowLocal()]);
    return { id: Number(ins.lastInsertRowid), label: clean(b.name), projection };
  },
});

function priceMemory(itemId) {
  return Q(`SELECT m.rate, m.move_date, pr.display_name vendor FROM store_movements m
    LEFT JOIN store_grns g ON g.grn_no = m.ref_no
    LEFT JOIN parties pr ON pr.id = g.vendor_party_id
    WHERE m.item_id=? AND m.kind='receipt' ORDER BY m.id DESC LIMIT 3`, itemId).map((x) => ({ rate: x.rate, date: x.move_date, vendor: x.vendor || "—" }));
}

/* module audit streams (K6) — hash-chained events by entity/action */
const MODULE_AUDIT_MAP = {
  fleet: { entities: ["fleet_vehicle", "fleet_fuel", "fleet_service"], actions: [] },
  store: { entities: ["store_item", "store_indent", "store_po", "store_grn", "store_bill", "store_quote", "store_stocktake"], actions: ["STOCKTAKE_COUNT", "STOCKTAKE_CLOSED"] },
  assets: { entities: ["asset", "asset_ticket", "asset_depreciation_run", "asset_verification", "asset_verification_drive"], actions: ["DEPRECIATION_RUN", "DISPOSAL_REQUEST", "VERIFICATION_SIGHTING", "VERIFICATION_CLOSED"] },
  donations: { entities: ["donation", "fund_utilisation", "donation_pledge", "donation_campaign", "alumni"], actions: [] },
  events: { entities: ["event", "event_expense", "event_participant"], actions: ["SETTLE", "CONSENT_UPDATED"] },
  wallet: { entities: ["wallet", "wallet_txn"], actions: ["POS_SALE", "WALLET_TOPUP", "REFUND_REQUEST", "WALLET_CONTROLS", "HOSTEL_BILL_RUN"] },
  compliance: { entities: ["compliance_item", "insurance_policy", "insurance_claim", "inspection"], actions: [] },
  vault: { entities: ["vault_doc", "sign_request"], actions: ["E_SIGN", "SIGN_REQUEST"] },
  budget: { entities: ["budget_proposal", "budget_cycle", "board_pack", "budget_scenario"], actions: ["BUDGET_PUBLISH", "BOARD_PACK_CREATE"] },
  portals: { entities: ["portal"], actions: ["PORTAL_SIGNIN"] },
  "master-data": { entities: ["party_duplicate", "md_change_request", "party"], actions: ["PARTY_MERGE", "MD_CHANGE_APPLY", "MD_CHANGE_REJECT", "DUPLICATE_IGNORE"] },
  accounting: { entities: ["accounting_v2", "voucher_recurring"], actions: ["VOUCHER_POSTED", "VOUCHER_REVERSED", "RECURRING_CREATED", "RECURRING_RUN", "RECURRING_PAUSED", "RECURRING_DRAFTED_FOR_APPROVAL", "MIGRATION_DRY_RUN", "MIGRATION_COMMIT", "MIGRATION_ROLLBACK"] },
};
r.get("/api/suite/v2/:module/audit", requireAuth(READ), (req, res) => {
  if (!platformGate(req, res)) return;
  const m = MODULE_AUDIT_MAP[req.params.module];
  if (!m) return res.status(404).json(fail("Unknown module"));
  const where = [];
  const params = [];
  if (m.entities.length) { where.push(`entity IN (${m.entities.map(() => "?").join(",")})`); params.push(...m.entities); }
  if (m.actions.length) { where.push(`action IN (${m.actions.map(() => "?").join(",")})`); params.push(...m.actions); }
  const rows = where.length ? Q(`SELECT actor, role, action, entity, entity_id, detail, created_at FROM audit_events WHERE ${where.join(" OR ")} ORDER BY id DESC LIMIT 60`, ...params) : [];
  res.json(ok({ rows }));
});

export default r;
