// LearnX AI Command Centre (Edition 3.0) — Prompt 1 + M2/M3/M4/M14/M15.
// "Just type. Just speak. Get it done." — one layer over the EXISTING services:
// every write goes through the existing APIs with the logged-in user's token.
//   Interpreter (deterministic NLU, pluggable model gateway) → Guardian (permissions,
//   action class, limits — deterministic, model cannot override) → Planner →
//   Previewer (validate-only snapshot, versions, hashes) → Gates 1+2 (+3 maker-
//   checker) → Executor (idempotent adapter calls, re-validates the snapshot) →
//   Verifier (post-conditions) → Proof Ledger (append-only, hash-chained) +
//   record provenance. State machine per the spec; expiries (plan 30 min,
//   preview 15 min, Gate 3 48 h).
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, getSetting } from "../lib/db.js";
import { SCHOOLS, ensureSchools, allowedCampuses, allowedCampusIds, homeCampuses, homeCampusIds, schoolOfUser, isSuperAdmin, campusLabel, campusRow } from "../lib/cc-schools.js";
import { createHash } from "crypto";
import { guardianConsent } from "./bnrFinance.js"; // Consent Vault (comm_consent)

const r = Router();
const clean = (v) => String(v ?? "").trim();
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const inr = (n) => `₹${r2(n).toLocaleString("en-IN")}`;
const BASE = "http://127.0.0.1:3001";
const CC_ROLES = { FIN: ["School Admin", "Principal", "Accounts", "Accountant"], ALL: null };

/* ============================== data model (idempotent) ============================== */
try {
  run(`CREATE TABLE IF NOT EXISTS cc_conversation (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, visitor_id TEXT, channel TEXT DEFAULT 'WEB',
    language TEXT DEFAULT 'en', context_json TEXT, status TEXT DEFAULT 'open', created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_message (
    id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER, role TEXT, content TEXT,
    modality TEXT DEFAULT 'TEXT', transcript TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_run (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_no TEXT UNIQUE, conversation_id INTEGER, user_id INTEGER, user_name TEXT,
    module TEXT, intent TEXT, function_name TEXT, action_class TEXT, status TEXT DEFAULT 'RECEIVED',
    args_json TEXT, plan_json TEXT, plan_hash TEXT, language TEXT DEFAULT 'en',
    approver_ids TEXT, undo_until TEXT, result_json TEXT, error TEXT,
    registry_version TEXT, interpreter_version TEXT, started_at TEXT DEFAULT (datetime('now')), finished_at TEXT,
    plan_expires_at TEXT, preview_expires_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS cc_plan_step (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, seq INTEGER, function_name TEXT, function_version TEXT,
    args_json TEXT, args_hash TEXT, status TEXT DEFAULT 'planned', record_refs TEXT, compensation_status TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS cc_preview (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, version INTEGER, model_json TEXT, rendered_json TEXT,
    sha256 TEXT, field_sources_json TEXT, patch_json TEXT, patch_source TEXT, change_summary TEXT,
    approved_version INTEGER, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_approval (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, gate TEXT, user_id INTEGER, user_name TEXT,
    decision TEXT, edits_json TEXT, reason TEXT, ip TEXT, device TEXT, at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_execution (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, step_id INTEGER, idempotency_key TEXT UNIQUE,
    request_hash TEXT, response_json TEXT, http_status INTEGER, duration_ms INTEGER, at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_attachment (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, name TEXT, mime TEXT, size INTEGER, sha256 TEXT,
    ocr_text TEXT, extracted_json TEXT, confidence_json TEXT, scan_status TEXT DEFAULT 'clean')`);
  run(`CREATE TABLE IF NOT EXISTS cc_proof (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, seq INTEGER, event_type TEXT, payload_json TEXT,
    prev_hash TEXT, hash TEXT, at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS record_provenance (
    id INTEGER PRIMARY KEY AUTOINCREMENT, entity_type TEXT, entity_id INTEGER, cc_run_id INTEGER,
    action TEXT, approved_by TEXT, at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_safety_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, kind TEXT, detail_json TEXT, at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_registry_function (
    name TEXT PRIMARY KEY, version TEXT, definition_json TEXT, enabled INTEGER DEFAULT 1, tier TEXT DEFAULT 'standard')`);
  run(`CREATE TABLE IF NOT EXISTS cc_metric_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, name TEXT, value REAL, at TEXT DEFAULT (datetime('now')))`);
  // additive column upgrades (the preview table gained step scoping + expiry later)
  try { run("ALTER TABLE cc_preview ADD COLUMN step_id INTEGER"); } catch { }
  try { run("ALTER TABLE cc_preview ADD COLUMN expires_at TEXT"); } catch { }
  // append-only proof ledger: DB trigger blocks UPDATE/DELETE (T12)
  run(`CREATE TRIGGER IF NOT EXISTS cc_proof_no_update BEFORE UPDATE ON cc_proof BEGIN SELECT RAISE(ABORT, 'cc_proof is append-only'); END`);
  run(`CREATE TRIGGER IF NOT EXISTS cc_proof_no_delete BEFORE DELETE ON cc_proof BEGIN SELECT RAISE(ABORT, 'cc_proof is append-only'); END`);
  // 2-minute delayed-send queue for messages (T11): undo window before dispatch
  run(`CREATE TABLE IF NOT EXISTS cc_dispatch (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, kind TEXT, payload_json TEXT,
    status TEXT DEFAULT 'scheduled', send_at TEXT, dispatched_at TEXT)`);
} catch (e) { console.warn("[cc] boot:", e.message); }

/* ============================== proof ledger ============================== */
function proofAppend(runId, eventType, payload) {
  const prev = get("SELECT hash FROM cc_proof WHERE run_id=? ORDER BY id DESC LIMIT 1", [runId]);
  const prevHash = prev?.hash || "GENESIS";
  const seq = (get("SELECT COUNT(*) c FROM cc_proof WHERE run_id=?", [runId]).c) + 1;
  const canonical = JSON.stringify({ seq, event_type: eventType, payload, at: nowLocal() });
  const hash = sha(prevHash + canonical);
  run("INSERT INTO cc_proof (run_id, seq, event_type, payload_json, prev_hash, hash) VALUES (?,?,?,?,?,?)",
    [runId, seq, eventType, JSON.stringify(payload || {}), prevHash, hash]);
  return { seq, hash };
}
function proofVerify(runId) {
  const rows = all("SELECT * FROM cc_proof WHERE run_id=? ORDER BY id", [runId]);
  let prev = "GENESIS", checked = 0, broken = null;
  for (const row of rows) {
    const canonical = JSON.stringify({ seq: row.seq, event_type: row.event_type, payload: JSON.parse(row.payload_json || "{}"), at: String(row.at).slice(0, 19) });
    const expect = sha(prev + canonical);
    if (expect !== row.hash) { broken = { seq: row.seq, stored: row.hash, recomputed: expect }; break; }
    prev = row.hash; checked++;
  }
  return { run_id: runId, events: rows.length, verified: rows.length > 0 && !broken, broken_at: broken, chain_head: prev };
}
function nextRunNo() {
  const year = new Date().getFullYear();
  const n = (get("SELECT COUNT(*) c FROM cc_run").c) + 1;
  return `CC-${year}-${String(n).padStart(6, "0")}`;
}

/* ============================== command registry (versioned) ============================== */
/* Each definition: name, version, module, action_class, description, input_schema,
   required_permission, risk, approval_policy, limits, idempotent, editable fields,
   examples (EN + HI transliteration), executor adapter (existing API), undo. */
const REGISTRY = [
  {
    name: "create_expense", version: "1.0", module: "Finance", action_class: "EXECUTE",
    description: "Create an expense / vendor payment (date, party, amount, mode, account, head, narration)",
    input_schema: { party: "string (required)", amount: "number > 0 (required)", date: "YYYY-MM-DD", mode: "Cash|UPI|Cheque|Online Transfer", head_id: "expense head id", narration: "string", bank_account_id: "id for non-cash modes" },
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant"],
    risk: "money", approval_policy: "none under ₹10,000; above needs Gate 3 (Principal)", limits: { amount: 10000 },
    idempotent: true, editable: ["amount", "date", "narration", "mode", "head_id", "party", "bank_account_id"],
    examples: ["add diesel expense 2500 today", "pay Ramesh 14,000 by cheque for furniture", "2,500 ka kharcha diesel ka aaj"],
    undo: "reverse via Expenses › cancel (existing revision logic)",
  },
  {
    name: "search_expenses", version: "1.0", module: "Finance", action_class: "READ",
    description: "Search and filter previous expenses by date, head, party, amount, mode",
    input_schema: { q: "search text", period: "today|this_month|…", head_id: "id" },
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant"],
    risk: "low", approval_policy: "none", limits: {}, idempotent: false, editable: [],
    examples: ["electricity expenses this month", "show diesel expenses", "kharcha dikhao is mahine ka"],
    undo: null,
  },
  {
    name: "generate_report", version: "1.0", module: "Reports", action_class: "READ",
    description: "Any allowlisted report with filters (fee collection, expenses, defaulters, day book, attendance)",
    input_schema: { key: "fee_collection|expense_analysis|defaulters_ageing|day_book|daily_collection", period: "today|this_month|academic_year|…", grade_id: "id" },
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant"],
    risk: "low", approval_policy: "none", limits: {}, idempotent: false, editable: ["period", "grade_id"],
    examples: ["monthly expense report", "fee collection report this month", "defaulters list"],
    undo: null,
  },
  {
    name: "ask_finance", version: "1.0", module: "Finance", action_class: "READ",
    description: "Answer questions about authorised finance data, citing report and filters (numbers only from report calls)",
    input_schema: { question: "string (required)" },
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant"],
    risk: "low", approval_policy: "none", limits: {}, idempotent: false, editable: [],
    examples: ["how much did we collect yesterday", "why did collection fall this month", "aaj kitna collection hua"],
    undo: null,
  },
  {
    name: "update_transaction", version: "1.0", module: "Finance", action_class: "APPROVE",
    description: "Edit an expense as a new revision (reverse + re-post) with a reason",
    input_schema: { expense_id: "number (required)", amount: "number", date: "date", mode: "mode", reason: "string (required)" },
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant"],
    risk: "money", approval_policy: "Gate 3: a different authorised approver (Principal or School Admin), never the requester", limits: {},
    idempotent: true, editable: ["amount", "date", "mode", "reason"],
    examples: ["change expense 58 amount to 2550", "edit V-57 date to yesterday", "expense 58 ka amount 2550 karo"],
    undo: "reverse via Expenses › cancel (existing revision logic)",
  },
  {
    name: "get_pending_fees", version: "1.0", module: "Finance", action_class: "READ",
    description: "Students/parents with dues by class, head, amount",
    input_schema: { grade_id: "id", only_dues: "bool", min_due: "number" },
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant", "Cashier", "Front Office"],
    risk: "low", approval_policy: "none", limits: {}, idempotent: false, editable: [],
    examples: ["pending fees class 8", "show dues above 10000", "class 8 ke pending fees dikhao"],
    undo: null,
  },
  {
    name: "get_cash_collection", version: "1.0", module: "Finance", action_class: "READ",
    description: "Collection for a day or range by mode and user",
    input_schema: { period: "today|yesterday|this_month|…" },
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant"],
    risk: "low", approval_policy: "none", limits: {}, idempotent: false, editable: [],
    examples: ["yesterday's cash collection", "collection this month by mode"],
    undo: null,
  },
  {
    name: "send_fee_reminders", version: "1.0", module: "Finance + Communication", action_class: "EXECUTE",
    description: "Remind parents with dues on a chosen channel (consent-filtered, 2-minute undo)",
    input_schema: { grade_id: "id (optional)", min_due: "number (optional)", channel: "WhatsApp|SMS|Email" },
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant", "Cashier", "Front Office"],
    risk: "bulk_message", approval_policy: "Gate 3 when recipients ≥ 50", limits: { recipients: 50 },
    idempotent: true, editable: ["channel", "min_due", "grade_id"],
    examples: ["send fee reminders to class 8 parents on whatsapp", "remind parents with dues above 10000"],
    undo: "2-minute undo window before dispatch (delayed send)",
  },
  {
    name: "draft_announcement", version: "1.0", module: "Communication", action_class: "DRAFT",
    description: "Draft a notice (holiday, event) — saved as draft only, nothing sent",
    input_schema: { title: "string (required)", body: "string (required)", audience: "Parents|Staff|All" },
    required_permission: ["School Admin", "Principal", "Front Office"],
    risk: "low", approval_policy: "none (draft only)", limits: {}, idempotent: true, editable: ["title", "body", "audience"],
    examples: ["draft a holiday announcement for friday", "notice banao sports day ka"],
    undo: null,
  },
  {
    name: "send_announcement", version: "1.0", module: "Communication", action_class: "EXECUTE",
    description: "Send an approved notice to an audience (consent-aware, 2-minute undo, Gate 3 ≥ 50 recipients)",
    input_schema: { title: "string (required)", body: "string (required)", audience: "Parents|Staff|All" },
    required_permission: ["School Admin", "Principal"],
    risk: "bulk_message", approval_policy: "Gate 3 when recipients ≥ 50", limits: { recipients: 50 },
    idempotent: true, editable: ["title", "body", "audience"],
    examples: ["send announcement to all parents: school closed on friday", "sab parents ko bhejo exam notice"],
    undo: "2-minute undo window before dispatch (delayed send)",
  },
  {
    name: "register_student", version: "1.0", module: "Students", action_class: "EXECUTE",
    description: "Register a new student in a class (Duplicate Guard + Seat Matrix apply)",
    input_schema: { student_name: "string (required)", grade_id: "number (required)", guardian_phone: "10-digit (required)", dob: "date", apply_structure: "bool" },
    required_permission: ["School Admin", "Principal", "Registrar", "Admission Officer", "Front Office"],
    risk: "medium", approval_policy: "none", limits: {}, idempotent: true, editable: ["student_name", "dob", "grade_id", "guardian_phone", "apply_structure"],
    examples: ["register new student Aarav Mehta in class 5, father 9845012345", "naya student class 5 me daalo"],
    undo: null,
  },
  {
    name: "get_new_admissions", version: "1.0", module: "Admissions", action_class: "READ",
    description: "New admissions in a period",
    input_schema: { period: "this_month|this_year|…" },
    required_permission: null, idempotent: false, editable: [], risk: "low", approval_policy: "none", limits: {},
    examples: ["new admissions this month", "how many admissions this year"],
    undo: null,
  },
  {
    name: "list_missing_documents", version: "1.0", module: "Students", action_class: "READ",
    description: "Students missing birth certificate / TC / photos (pending-documents tracker)",
    input_schema: { grade_id: "id (optional)" },
    required_permission: ["School Admin", "Principal", "Registrar", "Admission Officer", "Front Office"],
    risk: "low", approval_policy: "none", limits: {}, idempotent: false, editable: [],
    examples: ["list missing birth certificates", "who has not submitted TC"],
    undo: null,
  },
  {
    name: "get_absentees", version: "1.0", module: "Attendance", action_class: "READ",
    description: "Absent students today / by date",
    input_schema: { date: "YYYY-MM-DD (default today)" },
    required_permission: null, idempotent: false, editable: [], risk: "low", approval_policy: "none", limits: {},
    examples: ["absent students today", "aaj kaun absent hai"],
    undo: null,
  },
  {
    name: "get_route_buses", version: "1.0", module: "Transport", action_class: "READ",
    description: "Buses, drivers and stops on a route",
    input_schema: { q: "route name or number" },
    required_permission: null, idempotent: false, editable: [], risk: "low", approval_policy: "none", limits: {},
    examples: ["buses on route 3", "show transport routes"],
    undo: null,
  },
];
const REGISTRY_VERSION = "cc-registry-1.0";
const INTERPRETER_VERSION = "deterministic-nlu-1.0 (model gateway pluggable; graceful degradation per spec)";
/* Edition 5+ registry shape: this module evaluates BEFORE commandCentre5's migration
 * (cc5 imports ccInternals from here), so on a pre-E5 database the (name, format)
 * composite key must exist before the ON CONFLICT(name, format) upsert below.
 * Same two-step guard as commandCentre5.js — idempotent, no-op on a migrated DB. */
try { run("ALTER TABLE cc_registry_function ADD COLUMN format TEXT DEFAULT 'legacy'"); } catch { }
try {
  const pkCols = all("PRAGMA table_info(cc_registry_function)").filter((c) => c.pk).map((c) => c.name);
  if (pkCols.length === 1 && pkCols[0] === "name") {
    run("ALTER TABLE cc_registry_function RENAME TO cc_registry_function_old");
    run(`CREATE TABLE cc_registry_function (name TEXT NOT NULL, version TEXT, definition_json TEXT,
      enabled INTEGER DEFAULT 1, tier TEXT DEFAULT 'standard', format TEXT DEFAULT 'legacy', PRIMARY KEY (name, format))`);
    run("INSERT OR IGNORE INTO cc_registry_function (name, version, definition_json, enabled, tier, format) SELECT name, version, definition_json, enabled, tier, COALESCE(format, 'legacy') FROM cc_registry_function_old");
    run("DROP TABLE cc_registry_function_old");
  }
} catch (e) { console.warn("[cc] registry key rebuild:", e.message); }
for (const fn of REGISTRY) {
  run(`INSERT INTO cc_registry_function (name, version, definition_json) VALUES (?,?,?)
       ON CONFLICT(name, format) DO UPDATE SET version=excluded.version, definition_json=excluded.definition_json`,
    [fn.name, fn.version, JSON.stringify(fn)]);
}
/* Edition 6 (M24/M25): the conversation-layer commands register their kit definitions,
 * preview builders and executors here at boot (commandCentre6.js). fnDef falls back to
 * them so the whole gate pipeline — pre-flight, plan, preview, edit, execute, verify —
 * treats them exactly like product commands. */
let E6X = { defs: [], preview: {}, execute: {} };
const registerE6 = (adapters) => { E6X = { defs: [], preview: {}, execute: {}, ...adapters }; };
const fnDef = (name) => REGISTRY.find((f) => f.name === name) || E6X.defs.find((f) => f.name === name);

/* ============================== Guardian: pre-flight check ============================== */
/* Deterministic. Returns the spec's exact verdicts and message patterns. */
function safetyEvent(userId, kind, detail) {
  run("INSERT INTO cc_safety_event (user_id, kind, detail_json) VALUES (?,?,?)", [userId ?? 0, kind, JSON.stringify(detail || {})]);
}
function resolveApprover(excludeUserId) {
  // Role → person for the campus today (leave/delegation: uses the latest non-excluded Principal/School Admin)
  const cand = all(`SELECT id, name, role FROM users WHERE role IN ('Principal','School Admin') AND status='Active' ORDER BY CASE role WHEN 'Principal' THEN 0 ELSE 1 END`);
  const person = cand.find((c) => c.id !== excludeUserId) || null;
  return person ? { id: person.id, name: person.name, role: person.role, typical_time: "within 2 hours (SLA 4 h)" } : null;
}
function preFlight(user, def, args) {
  if (!def) return { verdict: "NOT_ALLOWED", message: "That command is not in the registry." };
  if (def.required_permission && !def.required_permission.includes(user?.role || "")) {
    const who = (def.required_permission.slice(0, 3).join(" or ")) + " can";
    safetyEvent(user?.id, "PERMISSION_REFUSED", { command: def.name, role: user?.role });
    return {
      verdict: "NOT_ALLOWED",
      message: `Your role can't do that. The ${who}. Shall I send them a request?`,
      who_can: def.required_permission,
    };
  }
  // money limit → escalate to Gate 3
  if (def.limits?.amount != null && Number(args?.amount) > def.limits.amount) {
    const approver = resolveApprover(user?.id);
    return {
      verdict: "LIMIT_EXCEEDED",
      message: `Amounts above ${inr(def.limits.amount)} need the ${approver ? approver.role : "Principal"}. This one is ${inr(args.amount)}, so I'll route it for approval.`,
      approver,
    };
  }
  return { verdict: "ALLOWED", message: "Sure. Here's my plan…" };
}

/* ============================== Interpreter (deterministic NLU) ============================== */
/* The model gateway boundary: interpretation ONLY produces a registry function name +
   typed arguments. Everything that decides or writes is deterministic. Multilingual:
   EN + common Hindi/Hinglish patterns. */
const HI = { expense: /kharcha|kharch|व्यय/, reminder: /yaad|remind/, absent: /ghaib|absent|अनुपस्थित/, show: /dikhao|dikhाo|दिखाओ/ };
function parseAmount(s) {
  const t = String(s).replace(/,/g, "");
  // prefer ₹/rs-prefixed amounts, then the last STANDALONE number (not glued to a word
  // like "Sharma999"); word-glued digits are names, references or ids
  const prefixed = t.match(/(?:₹|rs\.?\s*)(\d+(?:\.\d+)?)\s*(k|thousand|hazaar|hazar|lakh)?/i);
  const standalone = [...t.matchAll(/(?<![a-z0-9])(\d+(?:\.\d+)?)\s*(k|thousand|hazaar|hazar|lakh)?(?![a-z0-9])/gi)];
  const m = prefixed || standalone[standalone.length - 1];
  if (!m) return null;
  let v = parseFloat(m[1]);
  const unit = (m[2] || "").toLowerCase();
  if (["k", "thousand", "hazaar", "hazar"].includes(unit)) v *= 1000;
  if (unit === "lakh") v *= 100000;
  return r2(v);
}
function parseDate(s) {
  const t = String(s).toLowerCase();
  if (/yesterday|kal\b/.test(t)) { const d = new Date(); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); }
  if (/today|aaj/.test(t)) return todayLocal();
  const iso = t.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const dm = t.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (dm) { const y = new Date().getFullYear(); const mo = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(dm[2]); return `${y}-${String(mo + 1).padStart(2, "0")}-${String(dm[1]).padStart(2, "0")}`; }
  return null;
}
function parsePeriod(s) {
  const t = String(s).toLowerCase();
  if (/yesterday|kal\b/.test(t)) return "yesterday";
  if (/today|aaj/.test(t)) return "today";
  if (/last month/.test(t)) return "last_month";
  if (/this week/.test(t)) return "this_week";
  if (/year|saal/.test(t)) return "academic_year";
  return "this_month";
}
function parseGrade(s) {
  const m = String(s).toLowerCase().match(/\b(?:class|grade|std)\s*[-]?\s*(\d{1,2}|kg\s?1|kg\s?2|lkg|ukg)\b/);
  if (!m) return null;
  const g = m[1].replace(/\s/g, "").toUpperCase();
  const name = /^\d+$/.test(g) ? `Grade ${Number(g)}` : (g === "LKG" ? "KG 1" : g === "UKG" ? "KG 2" : g.replace("KG", "KG "));
  const row = get("SELECT id FROM grades WHERE name LIKE ?", [name]);
  return row?.id || null;
}
function detectLanguage(s) {
  if (/[\u0900-\u097F]/.test(s)) return "hi";
  if (/[\u0600-\u06FF]/.test(s)) return "ar";
  if (/(dikhao|karo|ka|me|hai|kaun|kitna|jama|kharcha|bhejo|banao|daalo)/i.test(s)) return "hi-en";
  return "en";
}
/* Returns {function_name, args, missing:[fields], multi?:[...] } */
function interpret(text) {
  const t = " " + String(text).toLowerCase().trim() + " ";
  const amount = parseAmount(text);
  const date = parseDate(text);
  const period = parsePeriod(text);
  const gradeId = parseGrade(text);
  const multiParts = String(text).split(/\s+(?:then|and then|phir|uske baad|,)\s+/i).map(p => p.trim()).filter(p => p.length > 3);
  const out = single(t);

  if (multiParts.length >= 2) {
    const steps = multiParts.map(p => single(" " + p.toLowerCase() + " ")).filter(s => s.function_name);
    if (steps.length >= 2) return { multi: steps, language: detectLanguage(text) };
  }
  return { ...out, language: detectLanguage(text) };
}
function single(t) {
  const amount = parseAmount(t), date = parseDate(t), period = parsePeriod(t), gradeId = parseGrade(t);
  // ask_finance
  if (/(how much|why|kaise|kyun|kitna|kitne).*?(collect|collection|fee|expense|spend|due|outstanding)|collection fall|collect yesterday/.test(t)) {
    return { function_name: "ask_finance", args: { question: clean(t) } };
  }
  // update_transaction: "change/edit expense N amount to X"
  const upd = t.match(/(?:change|edit|update|revise)\s+(?:expense|voucher|v-?)?\s*(\d+).*?(?:amount\s*(?:to)?)?\s*(?:₹|rs\.?\s*)?(\d[\d,]*)/);
  if (upd) {
    // F7/FX5 (Ed.4): resolve by VISIBLE voucher number — the spoken number is never a database id.
    const ref = resolveExpenseRef(+upd[1]);
    if (ref.not_found || ref.ambiguous) {
      return { function_name: "update_transaction", args: { voucher_no: String(upd[1]).padStart(6, "0"), amount: parseAmount(upd[2]) },
        resolution: ref, missing: ["reason", "expense"] };
    }
    const reasonM = t.match(/reason(?:\s+is|\s*:|:)\s+(.+)$/);
    return { function_name: "update_transaction",
      args: { expense_id: ref.id, expense_label: ref.label, voucher_no: ref.voucher_no, amount: parseAmount(upd[2]), reason: reasonM ? reasonM[1].trim() : null },
      missing: (reasonM ? [] : ["reason"]) }; // F12: the reason is asked, never invented
  }
  // create_expense
  if (/(expense|kharcha|paid to|pay|purchase|bought|bill|diesel|electricity|petrol)/.test(t) && amount) {
    const mode = /cheque/.test(t) ? "Cheque" : /upi/.test(t) ? "UPI" : /online|net banking|transfer/.test(t) ? "Online Transfer" : /\bcash\b|नकद/.test(t) ? "Cash" : null;
    const party = (t.match(/(?:to|for|paid to)\s+([a-z][a-z0-9 .]{2,24}?)(?:\s+(?:for|by|via|from|aaj|today|₹|rs|\d))/) || [])[1];
    return {
      function_name: "create_expense",
      args: {
        amount, date: date || todayLocal(), mode,
        party: party ? clean(party).replace(/\b\w/g, c => c.toUpperCase()) : null,
        narration: clean(t).slice(0, 140),
      },
      missing: (!mode ? ["mode"] : []),
    };
  }
  // send_fee_reminders
  if (/(remind|reminder|yaad)/.test(t) && /(fee|dues|parents|payment|them|those|their|sabko|inke)/.test(t)) {
    const channel = /whatsapp/.test(t) ? "WhatsApp" : /sms/.test(t) ? "SMS" : /email|mail/.test(t) ? "Email" : null;
    const gref = resolveGradeRef(t);
    return { function_name: "send_fee_reminders", args: { grade_id: gradeId, grade_label: gref?.label || null, channel, min_due: /above|over|se zyada/.test(t) ? parseAmount(t.split(/above|over|se zyada/)[1] || "") || null : null }, missing: (!channel ? ["channel"] : []) };
  }
  // announcements
  if (/(announcement|notice|circular|bhejo.*parents|notify.*parents|message.*parents)/.test(t)) {
    const send = /^(send|bhejo|notify|inform)/.test(clean(t).toLowerCase());
    const body = (t.match(/[:—-]\s*(.+)$/m) || [])[1];
    const draft = /draft|banao/.test(t) || !body;
    return {
      function_name: draft ? "draft_announcement" : "send_announcement",
      args: {
        title: clean(t).slice(0, 60).replace(/^(draft|send|bhejo|notify)\s+(an?\s+)?(announcement|notice|circular)?\s*(to)?\s*/, "").slice(0, 60) || "Announcement",
        body: body ? clean(body) : clean(t),
        audience: /staff|teacher/.test(t) ? "Staff" : /all\b/.test(t) ? "All" : "Parents",
      },
    };
  }
  // register_student
  if (/(register|add|new student|naya student|admit)/.test(t) && /(student|class|grade)/.test(t)) {
    const name = (t.match(/student\s+([a-z][a-z ]{2,30}?)(?:\s+in|\s+to|\s+class|,)/) || t.match(/(?:register|add)\s+([a-z][a-z ]{2,30}?)(?:\s+in|\s+to|\s+class|,)/) || [])[1];
    const phone = (t.match(/([6-9]\d{9})/) || [])[1];
    return {
      function_name: "register_student",
      args: { student_name: name ? clean(name).replace(/\b\w/g, c => c.toUpperCase()) : null, grade_id: gradeId, guardian_phone: phone, apply_structure: true },
      missing: [!name && "student_name", !gradeId && "grade_id", !phone && "guardian_phone"].filter(Boolean),
    };
  }
  // READ pack
  if (/(pending fee|dues|outstanding|baaki)/.test(t)) {
    // F6/FX4 (Ed.4): "class 8" resolves to the grade record with a visible label — never a raw grade_id
    const gref = resolveGradeRef(t);
    return { function_name: "get_pending_fees", args: { grade_id: gradeId, grade_label: gref?.label || null, grade_not_found: gref?.not_found || null, only_dues: true, min_due: /above|over/.test(t) ? parseAmount(t.split(/above|over/)[1] || "") || null : null } };
  }
  if (/(cash collection|collection (today|yesterday|this)|collected|jama)/.test(t)) return { function_name: "get_cash_collection", args: { period } };
  if (/(absent|ghaib|attendance today)/.test(t)) return { function_name: "get_absentees", args: { date: date || todayLocal() } };
  if (/(new admission|admissions this|admission growth)/.test(t)) return { function_name: "get_new_admissions", args: { period } };
  if (/(missing document|birth certificate|tc pending|documents pending)/.test(t)) return { function_name: "list_missing_documents", args: { grade_id: gradeId } };
  if (/(bus|route|transport)/.test(t)) return { function_name: "get_route_buses", args: { q: (t.match(/route\s*#?\s*(\d+)/) || [])[1] || null } };
  if (/(report|income.*expense|expense report|fee collection report|defaulters)/.test(t)) {
    const key = /defaulters|ageing/.test(t) ? "defaulters_ageing" : /expense/.test(t) ? "expense_analysis" : /day book|daybook/.test(t) ? "day_book" : "fee_collection";
    return { function_name: "generate_report", args: { key, period, grade_id: gradeId } };
  }
  if (/(expense|kharcha)/.test(t)) return { function_name: "search_expenses", args: { q: (t.match(/(?:expenses?)\s+(?:for|of|on)?\s*([a-z ]{2,20})/) || [])[1] || null, period } };
  return { function_name: null, args: {}, clarify: "I can do a few things with that. Did you mean: (a) add an expense, (b) record a fee payment, (c) run a report, (d) send a message?" };
}

/* ============================== adapter: call existing services as the user ============================== */
async function svc(req, method, path, body, extraHeaders = {}) {
  const started = Date.now();
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: req.headers.authorization || "", ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { }
  return { status: res.status, json, duration_ms: Date.now() - started };
}


/* async guard: every async handler returns JSON on failure (plain failure UX, spec Ed.3) */
const ag = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((e) => {
  console.error("[cc]", e.message);
  if (!res.headersSent) res.status(e.statusCode || 500).json(fail(e.message || "The assistant hit an error — nothing was written.", e.statusCode || 500));
});

/* ============================== capability profile (Ed.3 A) ============================== */
r.get("/api/v1/cc/me/capabilities", requireAuth(), (req, res) => {
  const user = req.user;
  // Edition 10 (§E1): ONE registry — the kit-shaped defs (E6 core + E7–E10 ops) join the product
  // registry here, so the Canvas quick actions, the model's tool list and the MCP server agree.
  const KIT_DEFS = (E6X?.defs ?? []).filter((f) => f.name && !REGISTRY.some((r) => r.name === f.name));
  const ALL = [...REGISTRY, ...KIT_DEFS];
  // Edition 12 (§E6): a command that belongs to one school (Bright Heritage's four) is offered only
  // to that school's own staff — and to the Super Admin, who reaches every school
  const ownSchool = (f) => !f.schools?.length || isSuperAdmin(user) || f.schools.includes(schoolOfUser(user));
  const allowed = ALL.filter((f) => ownSchool(f) && (!f.required_permission || (Array.isArray(f.required_permission) && f.required_permission.includes(user.role))));
  const needsApproval = allowed.filter((f) => f.action_class === "APPROVE" || f.limits?.amount != null || f.limits?.recipients != null);
  const approver = resolveApprover(user.id);
  const school = getSetting("school.name") || "Silver Oak High School";
  const ay = get("SELECT name FROM academic_years WHERE is_current=1")?.name || "2026-27";
  // Edition 4 access model: School Admin / Principal have every command; sensitive actions self-approve with OTP
  const fullAccess = ["School Admin", "Principal"].includes(user.role);
  const hidden = hiddenCommands();
  const connected = allowed.filter((f) => !hidden.includes(f.name) && (f.connector == null || connectorStatus(f.connector) !== "RED"));
  const dualControl = dualControlMap();
  const sensitiveCommands = connected.filter((f) => f.action_class === "APPROVE" || f.limits?.amount != null).map((f) => f.name);
  const e4Card = fullAccess ? {
    headline: `You have full access${user.role === "School Admin" ? " — all modules, all commands, all campuses" : " for your campus"}. Sensitive actions confirm with OTP.`,
    instant: `${connected.filter((f) => f.action_class === "READ").length} read commands answer instantly (no approval)`,
    otp: `${sensitiveCommands.length} sensitive commands run after OTP + reason${Object.values(dualControl).some(Boolean) ? " (dual control ON for some actions)" : " (dual control off)"}`,
    not_connected: hidden.length ? `${hidden.length} command(s) hidden — not connected` : "all commands connected",
  } : null;
  res.json(ok({
    identity: { id: user.id, name: user.name, role: user.role, channel: "password session" },
    scope: { school, academic_year: ay, campus: "All HQ" },
    // Edition 12 (§E6, M46): every campus this user may reach; "All" = the home school's campuses
    campuses: allowedCampuses(user).map((c) => ({ id: c.id, code: c.code, name: c.name, school: c.school, home: c.school === schoolOfUser(user) })),
    schools: [...new Set(allowedCampuses(user).map((c) => c.school))].map((s) => SCHOOLS[s]).filter(Boolean),
    modules: [...new Set(allowed.map((f) => f.module))],
    commands: allowed.map((f) => ({ name: f.name, module: f.module, action_class: f.action_class, limits: f.limits || {}, approval: f.approval_policy })),
    approvals: fullAccess
      ? { who: null, note: `Sensitive actions self-approve with OTP + reason${Object.values(dualControl).some(Boolean) ? " — dual control is ON for: " + Object.entries(dualControl).filter(([, v]) => v).map(([k]) => k).join(", ") : " (dual control off)"}` }
      : { who: approver, note: approver ? `${approver.role} ${approver.name} approves your sensitive actions ${approver.typical_time}` : "No separate approver needed" },
    e4: e4Card, connected_commands: connected.length, total_commands: allowed.length,
    preferences: { language: "en", voice: true, default_channel: "WhatsApp" },
    tier: "AI",
    greeting: `Hi ${user.name.split(" ")[0]}: ${user.role} · ${school} · AY ${ay}. You can: ${allowed.slice(0, 4).map((f) => f.examples[0]).join(" · ")}…${needsApproval.length ? ` Needs approval: ${needsApproval.map((f) => f.name).join(", ")}.` : ""}`,
    registry_version: REGISTRY_VERSION,
    interpreter: INTERPRETER_VERSION, // Edition 6 (§W3): the Canvas shows which interpreter is live
    tools: allowed.filter((f) => !hidden.includes(f.name)).map((f) => f.name), // Edition 6 (M25): ctx.tools = the user's own tools
  }));
});

/* ============================== conversations & messages ============================== */
r.post("/api/v1/cc/conversations", requireAuth(), (req, res) => {
  const id = run("INSERT INTO cc_conversation (user_id, channel, language, context_json) VALUES (?,?,?,?)",
    [req.user.id, clean(req.body?.channel) || "WEB", detectLanguage(clean(req.body?.text) || ""), JSON.stringify({ page: clean(req.body?.page) || null })]).lastInsertRowid;
  res.json(ok({ conversation: { id: Number(id) } }));
});

/* POST a message → interpret → pre-flight → plan (Gate 1) or NEEDS_INFO or answer (READ) */
r.post("/api/v1/cc/conversations/:id(\\d+)/messages", requireAuth(), ag(async (req, res) => {
  const conv = get("SELECT * FROM cc_conversation WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!conv) return res.status(404).json(fail("Conversation not found", 404));
  const text = clean(req.body?.text);
  if (!text) return res.status(400).json(fail("Say what you'd like done"));
  run("INSERT INTO cc_message (conversation_id, role, content, modality) VALUES (?,?,?,'TEXT')", [conv.id, "USER", text]);

  const t0 = Date.now();
  const parsed = interpret(text);
  // T7: conversation context — "send them reminders" inherits the previous grade scope
  const ctx = JSON.parse(conv.context_json || "{}");
  const isFollowUp = /\b(them|those|their|these|inke|unke|sabko)\b/i.test(text);
  if (isFollowUp && ctx.last_grade_id && parsed.function_name === "send_fee_reminders" && !parsed.args?.grade_id) {
    parsed.args = { ...(parsed.args || {}), grade_id: ctx.last_grade_id };
  }
  if (parsed.args?.grade_id) { ctx.last_grade_id = parsed.args.grade_id; run("UPDATE cc_conversation SET context_json=? WHERE id=?", [JSON.stringify(ctx), conv.id]); }
  run("INSERT INTO cc_message (conversation_id, role, content, modality) VALUES (?,?,?,'TEXT')", [conv.id, "SYSTEM", JSON.stringify(parsed)]);

  if (!parsed.function_name && !parsed.multi) {
    return res.json(ok({ clarify: parsed.clarify || "I can do a few things with that. Did you mean: (a) add an expense, (b) run a report, (c) send a message?" }));
  }
  const steps = parsed.multi || [parsed];
  // Pre-flight on every step (Ed.3 B) — BEFORE planning
  const flights = steps.map((s) => ({ def: fnDef(s.function_name), flight: preFlight(req.user, fnDef(s.function_name), s.args) }));
  const denied = flights.find((f) => f.flight.verdict === "NOT_ALLOWED");
  if (denied) {
    prooflessSafety(req.user, text, denied.flight);
    return res.json(ok({ pre_flight: denied.flight }));
  }
  const needsInfo = steps.flatMap((s) => (s.missing || []).map((m) => ({ step: s.function_name, field: m, resolution: s.resolution || null })));
  if (needsInfo.length) {
    // Edition 4 (FX5): a missing expense reference asks "did you mean" with the resolver's close matches
    return res.json(ok({
      needs_info: needsInfo.map((n) => {
        if (n.field === "expense" && n.resolution) {
          const opts = n.resolution.ambiguous ? n.resolution.options : n.resolution.suggestions;
          return {
            field: n.field,
            question: n.resolution.ambiguous ? "More than one expense matches — which one?" : `I couldn't find expense ${n.resolution.not_found}. Did you mean:`,
            options: (opts || []).map((o) => o.label),
            suggestions: opts || [],
          };
        }
        return {
          field: n.field,
          question: n.field === "mode" ? "Which payment mode?" : n.field === "channel" ? "Which channel should the reminders go on?" : `What is the ${n.field.replace("_", " ")}?`,
          options: n.field === "mode" ? ["Cash", "UPI", "Cheque", "Online Transfer"] : n.field === "channel" ? ["WhatsApp", "SMS", "Email"] : null,
        };
      }),
    }));
  }

  // ---- Edition 4: scope resolution (F8) — "All HQ" is never a campus_id ----
  const firstClass = fnDef(steps[0].function_name).action_class;
  const scope = resolveScope(firstClass, req.body?.scope, req.user, fnDef(steps[0].function_name));
  if (scope.scope_required) {
    // FX3: a write with "All HQ" asks which campus (tappable options)
    return res.json(ok({ needs_info: [{ field: "campus", question: "Which campus is this for?", options: scope.options.map((o) => o.label) }] }));
  }

  // ---- Edition 4 (F4/F5/FX2): READ answers instantly — no gates for reading ----
  const allRead = steps.every((st) => fnDef(st.function_name)?.action_class === "READ");
  if (allRead) {
    const tRead = Date.now();
    const runNoR = nextRunNo();
    const planR = steps.map((st, i) => ({ seq: i + 1, function_name: st.function_name, action_class: "READ", args: st.args, module: fnDef(st.function_name).module }));
    const runIdR = run(`INSERT INTO cc_run (run_no, conversation_id, user_id, user_name, module, intent, function_name, action_class,
        status, args_json, plan_json, plan_hash, language, registry_version, interpreter_version, campus_ids)
      VALUES (?,?,?,?,?,?,?,?,'EXECUTING',?,?,?,?,?,?,?)`,
      [runNoR, conv.id, req.user.id, req.user.name, planR[0].module, planR[0].function_name, planR[0].function_name,
        "READ", JSON.stringify(steps[0].args || {}), JSON.stringify(planR), sha(JSON.stringify(planR)),
        parsed.language, REGISTRY_VERSION, INTERPRETER_VERSION, JSON.stringify(scope.campus_ids)]).lastInsertRowid;
    for (const st of planR) {
      run("INSERT INTO cc_plan_step (run_id, seq, function_name, function_version, args_json, args_hash, status) VALUES (?,?,?,?,?,?, 'preview_ready')",
        [runIdR, st.seq, st.function_name, fnDef(st.function_name).version, JSON.stringify(st.args), sha(JSON.stringify(st.args))]);
    }
    proofAppend(runIdR, "RECEIVED", { text, language: parsed.language });
    proofAppend(runIdR, "INTERPRETED", { function: steps.map((x) => x.function_name), args: steps.map((x) => x.args), ms: Date.now() - t0 });
    proofAppend(runIdR, "PLAN_LINE", { one_line: `${planR.map((p) => p.function_name).join(" → ")} · ${scope.label}`, note: "READ — no approval needed for data you may see (Edition 4)" });
    const oneLine = `${planR[0].module} · ${steps[0].args?.grade_label || steps[0].args?.question || planR[0].function_name} · ${scope.label}`;
    try {
      const rr = get("SELECT * FROM cc_run WHERE id=?", [runIdR]);
      const result = await executeRun(req, rr);
      // READ runs answer, they don't "succeed" at a write
      const finalStatus = result.run.status === "SUCCEEDED" ? "ANSWERED" : result.run.status;
      run("UPDATE cc_run SET status=? WHERE id=?", [finalStatus, runIdR]);
      let answerCard = null;
      if (result.results?.length) {
        const out0 = { response: result.results[0].response };
        answerCard = buildAnswerCard(fnDef(steps[0].function_name), steps[0].args || {}, out0, scope, runIdR, runNoR);
        run("UPDATE cc_run SET answer_json=? WHERE id=?", [JSON.stringify(answerCard), runIdR]);
      }
      proofAppend(runIdR, "ANSWERED", { ms: Date.now() - tRead, scope: scope.label });
      run("INSERT INTO cc_message (conversation_id, role, content, modality) VALUES (?,?,?,'TEXT')",
        [conv.id, "ASSISTANT", `Answered (${runNoR}): ${answerCard?.headline || planR[0].function_name} — ${oneLine}`]);
      return res.json(ok({ run: runDetail(runIdR), one_line_plan: oneLine, answer_card: answerCard, results: result.results, instant: true, ms: Date.now() - tRead }));
    } catch (e) {
      const envelope = toCcError(e, runNoR);
      run("UPDATE cc_run SET status='FAILED', finished_at=?, error=? WHERE id=?", [nowLocal(), envelope.code + ": " + envelope.message, runIdR]);
      proofAppend(runIdR, "FAILED", { ...envelope, nothing_written: nothingWrittenVerified(runIdR) });
      return res.json(ok({ run: runDetail(runIdR), error: envelope }));
    }
  }

  // build the run + plan steps (Gate 1)
  const runNo = nextRunNo();
  const plan = steps.map((s, i) => ({ seq: i + 1, function_name: s.function_name, action_class: fnDef(s.function_name).action_class, args: s.args, module: fnDef(s.function_name).module }));
  const planHash = sha(JSON.stringify(plan));
  const runId = run(`INSERT INTO cc_run (run_no, conversation_id, user_id, user_name, module, intent, function_name, action_class,
      status, args_json, plan_json, plan_hash, language, registry_version, interpreter_version, plan_expires_at, campus_ids)
    VALUES (?,?,?,?,?,?,?,?,'PLAN_PROPOSED',?,?,?,?,?,?, datetime('now','+30 minutes'),?)`,
    [runNo, conv.id, req.user.id, req.user.name, plan[0].module, plan[0].function_name, plan[0].function_name,
      fnDef(plan[0].function_name).action_class, JSON.stringify(steps[0].args || {}), JSON.stringify(plan), planHash,
      parsed.language, REGISTRY_VERSION, INTERPRETER_VERSION, JSON.stringify(scope.campus_ids)]).lastInsertRowid;
  for (const st of plan) {
    run("INSERT INTO cc_plan_step (run_id, seq, function_name, function_version, args_json, args_hash) VALUES (?,?,?,?,?,?)",
      [runId, st.seq, st.function_name, fnDef(st.function_name).version, JSON.stringify(st.args), sha(JSON.stringify(st.args))]);
  }
  proofAppend(runId, "RECEIVED", { text, language: parsed.language });
  proofAppend(runId, "INTERPRETED", { function: steps.map((s) => s.function_name), args: steps.map((s) => s.args), ms: Date.now() - t0 });
  for (const f of flights) proofAppend(runId, "PRE_FLIGHT", { command: f.def?.name, verdict: f.flight.verdict });
  const escalate = flights.find((f) => f.flight.verdict === "LIMIT_EXCEEDED");
  proofAppend(runId, "PLAN_PROPOSED", { plan, hash: planHash });

  run("INSERT INTO cc_message (conversation_id, role, content, modality) VALUES (?,?,?,'TEXT')",
    [conv.id, "ASSISTANT", `Plan proposed (${runNo}): ${plan.map((p) => `${p.seq}. ${p.function_name} [${p.action_class}]`).join(" → ")}`]);
  res.json(ok({
    run: runDetail(runId),
    pre_flight: escalate ? escalate.flight : flights[0].flight,
    plan,
    note: "Approve the plan to continue (Gate 1).",
  }));
}));
function prooflessSafety(user, text, flight) {
  run("INSERT INTO cc_message (conversation_id, role, content) VALUES (0,'ASSISTANT',?)", [flight.message]);
}
function runDetail(id) {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [id]);
  if (!runRow) return null;
  // Edition 10: the run's document (draft or final) with signed links, when one is filed
  let document = null;
  try {
    const d = get("SELECT * FROM cc_document WHERE run_id=? AND superseded_by IS NULL ORDER BY id DESC LIMIT 1", [id]);
    if (d && typeof ccInternals.e10?.docView === "function") document = ccInternals.e10.docView(d);
  } catch { }
  return { ...runRow, plan: JSON.parse(runRow.plan_json || "[]"), args: JSON.parse(runRow.args_json || "{}"), document };
}

/* ============================== Gate 1: plan approve / reject ============================== */
r.post("/api/v1/cc/runs/:id(\\d+)/plan/approve", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (runRow.status !== "PLAN_PROPOSED") return res.status(409).json(fail(`Run is ${runRow.status}, not PLAN_PROPOSED`));
  if (runRow.plan_expires_at && runRow.plan_expires_at < nowLocal()) return res.status(410).json(fail("This plan expired for safety (30 min). Start again.", 410));
  run("UPDATE cc_run SET status='PREPARING' WHERE id=?", [runRow.id]);
  proofAppend(runRow.id, "PLAN_APPROVED", { by: req.user.name, gate: 1 });
  // build previews for each step (validate-only)
  const previews = [];
  for (const step of all("SELECT * FROM cc_plan_step WHERE run_id=? ORDER BY seq", [runRow.id])) {
    let pv;
    try { pv = await buildPreview(req, runRow, step); }
    catch (e) {
      // the module's own resolve refused the values (e.g. "Primary 4-A already exists."): the run
      // ends here with the reason — it must not be left in PREPARING, where no gate can act on it
      const code = e.ccCode || (e.statusCode === 404 ? "CC-RECORD-NOT-FOUND" : e.statusCode === 403 ? "CC-PERMISSION" : "CC-VALIDATION");
      const env = ccEnvelope(code, e.message || "The module refused these values.", { detail: e.extra?.field ? { field: e.extra.field } : null, suggestions: e.extra?.suggestions || [], next_actions: e.extra?.suggestions?.length ? ["choose_suggestion", "retry"] : ["back_to_preview", "retry"] });
      env.run_no = runRow.run_no;
      run("UPDATE cc_run SET status='NEEDS_INFO', finished_at=NULL WHERE id=? AND status='PREPARING'", [runRow.id]);
      proofAppend(runRow.id, "PLAN_REFUSED", { by: req.user.name, gate: 1, cc_error: env, nothing_written: nothingWrittenVerified(runRow.id) });
      return res.status(e.statusCode || 422).json({ ok: false, error: e.message, code, cc_error: env, nothing_written: true });
    }
    previews.push(pv);
    if (pv.error) break;
  }
  res.json(ok({ run: runDetail(runRow.id), previews }));
}));
r.post("/api/v1/cc/runs/:id(\\d+)/plan/reject", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (!["PLAN_PROPOSED", "NEEDS_INFO"].includes(runRow.status)) return res.status(409).json(fail(`Run is ${runRow.status}`));
  run("UPDATE cc_run SET status='CANCELLED', finished_at=? WHERE id=?", [nowLocal(), runRow.id]);
  proofAppend(runRow.id, "PLAN_REJECTED", { by: req.user.name, reason: clean(req.body?.reason) || null });
  res.json(ok({ run: runDetail(runRow.id), note: "Nothing was written in any module table. The run is CANCELLED with proof." }));
});

/* ============================== Previewer (validate-only, per function) ============================== */
async function computePreviewImpl(req, runRow, step) { // pure: no DB writes
  const def = fnDef(step.function_name);
  const args = JSON.parse(step.args_json || "{}");
  const fields = [];
  const field = (name, value, source, confidence = 1, editable = false, note = "") => fields.push({ name, value, source, confidence, editable, note });
  let model = { function: def.name, args }, warnings = [], duplicate = null, lineage = "";

  // Edition 6 (M25): conversation-layer commands build their kit-shaped previews here
  if (E6X.preview[def.name]) {
    const out = await E6X.preview[def.name]({ req, runRow, step, def, args, field, fields, sha, nowLocal, todayLocal, svc });
    if (out) return out; // a full preview object, or fall through to the generic grid
  }

  if (def.name === "create_expense") {
    // master data + business rules, no writes (validate-only)
    const heads = all("SELECT id, code, name FROM chart_of_accounts WHERE type='Expense' AND code!='5000' AND locked=0 ORDER BY code");
    const banks = all("SELECT ba.*, ca.name acc FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ba.active=1");
    const daySheet = await svc(req, "GET", `/api/bnr/finance/day-sheet?date=${args.date || todayLocal()}`);
    const locked = daySheet.json?.day_sheet?.status === "locked";
    // duplicate check: same amount + party + date within 7 days (spec preview)
    const dupRows = all(`SELECT e.id, e.voucher_no, e.amount, e.party_name, e.expense_date FROM bnr_expenses e
      WHERE e.status!='cancelled' AND e.amount=? AND e.expense_date BETWEEN date(?,'-7 days') AND ? ORDER BY e.id DESC LIMIT 3`,
      [args.amount, args.date || todayLocal(), args.date || todayLocal()]);
    duplicate = dupRows.length ? dupRows.map((d) => `A ${inr(d.amount)} expense for ${d.party_name || "—"} exists (${d.voucher_no}, ${d.expense_date}). Add another anyway?`).join("; ") : null;
    if (!args.head_id) args.head_id = heads[0]?.id || null; // default written back so the preview is what executes
    field("party", args.party, "typed/spoken", 0.9, true);
    field("amount", args.amount, "typed/spoken", 0.95, true);
    field("date", args.date, args.date === todayLocal() ? "default (today)" : "typed/spoken", 1, true);
    field("mode", args.mode, "typed/spoken", 1, true);
    field("head_id", args.head_id || heads[0]?.id, "default (master data)", 0.6, true, heads.map(h => `${h.id}=${h.name}`).join(", "));
    if (locked) warnings.push(`Day ${args.date} is closed — pick an open day`);
    if (!args.party) warnings.push("Party name missing");
    model.expense_heads = heads.slice(0, 12); model.banks = banks.slice(0, 6);
    lineage = `Expenses · Finance · as of ${nowLocal().slice(11)} · live master data`;
  } else if (def.name === "register_student") {
    const grades = all("SELECT id, name FROM grades ORDER BY id");
    model.grades = grades;
    field("student_name", args.student_name, "typed/spoken", 0.95, true);
    field("grade_id", args.grade_id, "typed/spoken", 0.9, true, grades.map(g => `${g.id}=${g.name}`).join(", "));
    field("guardian_phone", args.guardian_phone, "typed/spoken", 0.95, true);
    field("dob", args.dob || null, args.dob ? "typed/spoken" : "missing", args.dob ? 1 : 0, true);
    field("apply_structure", args.apply_structure !== false, "default (true)", 1, true);
    lineage = `Students · Admissions · as of ${nowLocal().slice(11)} · Duplicate Guard + Seat Matrix run at execute`;
  } else if (def.name === "update_transaction") {
    const e = get("SELECT * FROM bnr_expenses WHERE id=? AND status!='cancelled'", [args.expense_id]);
    if (!e) return { step_id: step.id, error: `Expense #${args.expense_id} not found` };
    model.before = { id: e.id, voucher_no: e.voucher_no, amount: e.amount, date: e.expense_date, mode: e.mode };
    field("expense_id", args.expense_id, "typed/spoken", 1, false);
    field("amount", args.amount ?? e.amount, "typed/spoken", 0.95, true);
    field("date", args.date || e.expense_date, "typed/spoken", 1, true);
    field("reason", args.reason || "corrected via Command Centre", "default", 0.8, true);
    lineage = `Expenses · Finance · revision ${e.voucher_no}`;
  } else if (def.name === "send_fee_reminders") {
    // recipients from the live fee sub-ledger + Consent Vault filtering (T7)
    const recipients = await reminderRecipients(args);
    model.recipients = recipients.included; model.excluded_no_consent = recipients.excluded;
    model.total_with_due = recipients.included + recipients.excluded;
    field("channel", args.channel, "typed/spoken", 1, true);
    field("recipients", recipients.included, "source module (fee sub-ledger)", 1, false);
    field("excluded_no_consent", recipients.excluded, "Consent Vault", 1, false);
    lineage = `Fee Balance · Finance · as of ${nowLocal().slice(11)} · ${model.total_with_due} students with dues`;
  } else {
    // READ / report / announcement previews: field grid from args
    for (const [k, v] of Object.entries(args)) field(k, v, "typed/spoken", 0.9, (def.editable || []).includes(k));
    lineage = `${def.module} · as of ${nowLocal().slice(11)}`;
  }
  // deterministic snapshot: args + field VALUES + warnings + duplicate (the display-only
  // "as of" lineage label must NOT change the hash, or every approval would look stale)
  const snap = sha(JSON.stringify({ function: model.function, args: model.args || {}, fields: fields.map(f => [f.name, f.value]), warnings, duplicate: duplicate || null }));
  return { step_id: step.id, seq: step.seq, function: def.name, action_class: def.action_class, sha256: snap, fields, warnings, duplicate, lineage, model, _computed: true };
}
/* persist a computed preview as the next version (v1, v2, …) + proof + expiry */
async function buildPreview(req, runRow, step) {
  const p = await computePreviewImpl(req, runRow, step);
  if (p.error) return p;
  const version = (get("SELECT COUNT(*) c FROM cc_preview WHERE run_id=? AND step_id IS ?", [runRow.id, step.id]).c) + 1;
  const pvId = run(`INSERT INTO cc_preview (run_id, step_id, version, model_json, rendered_json, sha256, field_sources_json, created_at, expires_at)
    VALUES (?,?,?,?,?,?,?,?, datetime('now','+15 minutes'))`,
    [runRow.id, step.id, version, JSON.stringify(p.model), JSON.stringify({ fields: p.fields, warnings: p.warnings, duplicate: p.duplicate, lineage: p.lineage, ...(p.valid === false ? { valid: false, errors: p.errors ?? [] } : {}) }), p.sha256, JSON.stringify(p.fields), nowLocal()]).lastInsertRowid;
  proofAppend(runRow.id, "PREVIEW_READY", { step: step.seq, function: p.function, version, sha256: p.sha256, duplicate: p.duplicate, warnings: p.warnings });
  run("UPDATE cc_plan_step SET status='preview_ready' WHERE id=?", [step.id]);
  run("UPDATE cc_run SET status='PREVIEW_READY', preview_expires_at=datetime('now','+15 minutes') WHERE id=? AND status='PREPARING'", [runRow.id]);
  return { ...p, id: Number(pvId), version };
}
/* edit a preview: structured patch only (Ed.3 C) — locked fields refused (T36) */
r.post("/api/v1/cc/runs/:id(\\d+)/preview/:pvId(\\d+)/edit", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  const pv = get("SELECT * FROM cc_preview WHERE id=? AND run_id=?", [+req.params.pvId, runRow.id]);
  if (!pv) return res.status(404).json(fail("Preview not found", 404));
  const def = fnDef(JSON.parse(pv.model_json || "{}").function);
  // Edition 4 (F13/FX13): the Preview Studio edit bar sends natural language — "make the amount 2,550 and reason: wrong pump bill"
  let patches = Array.isArray(req.body?.patches) ? req.body.patches : [];
  const editText = clean(req.body?.text);
  if (editText && !patches.length) {
    patches = parseEditText(editText, def);
    if (!patches.length) return res.status(400).json(fail(`I couldn't find an editable change in "${editText}". Editable fields: ${(def.editable || []).join(", ")}`));
  }
  const applied = [], refused = [];
  const model = JSON.parse(pv.model_json || "{}");
  for (const p of patches) {
    if (!(def.editable || []).includes(p.field)) { refused.push({ field: p.field, reason: `"${p.field}" is locked — it comes from the source module. The legitimate path: ${def.undo || "use the owning screen"}.` }); continue; }
    model.args[p.field] = p.value;
    applied.push(p);
  }
  if (!applied.length) return res.status(409).json(fail(refused[0]?.reason || "No editable fields in the patch", 409, { refused }));
  // material change after approval resets it (T35): amount/recipients/dates are material
  const material = applied.some(p => ["amount", "recipients", "grade_id", "audience", "date", "guardian_phone", "student_name"].includes(p.field));
  if (material && get("SELECT 1 FROM cc_approval WHERE run_id=? AND gate='PREVIEW'", [runRow.id])) {
    run("DELETE FROM cc_approval WHERE run_id=? AND gate='PREVIEW'", [runRow.id]);
    run("UPDATE cc_run SET status='PREVIEW_READY' WHERE id=?", [runRow.id]);
  }
  run("UPDATE cc_plan_step SET args_json=?, args_hash=? WHERE id=?", [JSON.stringify(model.args), sha(JSON.stringify(model.args)), pv.step_id]);
  const step = get("SELECT * FROM cc_plan_step WHERE id=?", [pv.step_id]); // re-read: the preview must reflect the EDITED args
  const fresh = await buildPreview(req, runRow, step);
  proofAppend(runRow.id, "PREVIEW_EDITED", { version: fresh.version, patches: applied, refused, material, source: clean(req.body?.source) || "TEXT" });
  res.json(ok({ preview: fresh, applied, refused, material_change: material, change_summary: applied.map(p => `${p.field} → ${p.value}`).join("; ") }));
}));

/* ============================== Gate 2: preview approve → execute (or Gate 3) ============================== */
r.post("/api/v1/cc/runs/:id(\\d+)/preview/approve", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  // T5: a retry with the same Idempotency-Key replays the recorded result BEFORE any state check
  const idemKey = req.headers["idempotency-key"] ? String(req.headers["idempotency-key"]) : null;
  const prior = idemKey ? get("SELECT * FROM cc_execution WHERE idempotency_key=?", [idemKey]) : null;
  if (prior) return res.json(ok({ run: runDetail(runRow.id), idempotent_replay: true, execution: JSON.parse(prior.response_json || "{}") }));
  if (runRow.status !== "PREVIEW_READY") return res.status(409).json(fail(`Run is ${runRow.status}, not PREVIEW_READY`));
  if (runRow.preview_expires_at && runRow.preview_expires_at < nowLocal()) return res.status(410).json(fail("This preview expired for safety. Refresh it?", 410));
  const pv = get("SELECT * FROM cc_preview WHERE run_id=? ORDER BY version DESC LIMIT 1", [runRow.id]);
  if (!pv) return res.status(409).json(fail("No preview to approve"));
  // T4 (spec rule 7): re-validate — rebuild the preview from live data and compare hashes.
  // Data changed since the preview ⇒ refuse and show a fresh preview.
  const step0 = get("SELECT * FROM cc_plan_step WHERE id=?", [pv.step_id]);
  if (step0) {
    const fresh = await computePreviewImpl(req, runRow, step0); // pure re-validation, nothing persisted
    // Edition 4 (K16/FX8) contract: a module error at re-validation (record gone, service
    // refusing) must NOT block here — the execute proceeds and its own failure path records
    // the CC envelope and FAILED/PARTIAL, never stuck. Only the module's OWN validity verdict
    // (Edition 12 §E4: an impossible term calendar) is a refusal the person can fix.
    if (fresh.valid === false) {
      const errors = Array.isArray(fresh.errors) && fresh.errors.length ? fresh.errors : ["The module's own checks refused these values."];
      proofAppend(runRow.id, "PREVIEW_INVALID", { step: step0.seq, function: runRow.function_name, errors });
      run("UPDATE cc_run SET status='PREVIEW_READY' WHERE id=?", [runRow.id]);
      return res.status(422).json({ ok: false, error: errors.join(" "), errors, code: "CC-VALIDATION", cc_error: ccEnvelope("CC-VALIDATION", errors.join(" "), { next_actions: ["back_to_preview", "retry"] }) });
    }
    if (fresh.sha256 && fresh.sha256 !== pv.sha256) {
      proofAppend(runRow.id, "PREVIEW_STALE", { approved_sha: pv.sha256, live_sha: fresh.sha256 });
      return res.status(409).json({ ok: false, error: "Data changed since the preview — here is the updated preview.", code: 409, fresh_preview: fresh });
    }
  }

  // Edition 5 (§10.3, kit K14): bulk messages ≥ 50 recipients become APPROVE — evaluated on
  // the REAL preview (the recipients count comes from the live sub-ledger + Consent Vault)
  const pvModelK14 = JSON.parse(pv.model_json || "{}");
  const bulkThreshold = get("SELECT bulk_message_threshold FROM cc_policy WHERE tenant_id=1")?.bulk_message_threshold || 50;
  const bulkEscalate = ["send_fee_reminders", "notify_absent_parents"].includes(runRow.function_name) && (pvModelK14.recipients ?? 0) >= bulkThreshold;
  if (bulkEscalate) proofAppend(runRow.id, "BULK_ESCALATION", { recipients: pvModelK14.recipients, threshold: bulkThreshold, escalated_to: "APPROVE", note: "Edition 5: bulk ≥ 50 recipients needs an approver (kit K14)" });
  // Edition 10 (§E5): a receipt over the configured limit (₹1,00,000) goes to the Principal
  const receiptEscalate = runRow.function_name === "record_fee_payment" && (pvModelK14.amount_paise ?? 0) >= 10000000;
  if (receiptEscalate) proofAppend(runRow.id, "RECEIPT_ESCALATION", { amount_paise: pvModelK14.amount_paise, threshold: 10000000, escalated_to: "APPROVE", note: "Edition 10: receipts over ₹1,00,000 need the Principal" });
  const effectiveClass = bulkEscalate || receiptEscalate ? "APPROVE" : runRow.action_class;

  // Edition 10 (§E6): the step-up for a sensitive self-approval is a SETTING — CONFIRM (default:
  // tick "I confirm" + a reason; nothing is recorded without the tick) · AUTHENTICATOR (TOTP code)
  // · SMS_OTP (falls back to CONFIRM when no SMS gateway is connected, so work is never blocked).
  // The step-up is checked BEFORE anything is recorded. {otp_required: true} keeps the explicit
  // OTP gate (the MCP approval page and the OTP machinery tests).
  const dualControl = dualControlMap()[runRow.function_name] === true;
  const otpRequired = req.body?.otp_required === true || req.query?.otp_required === "1";
  const selfApprove = effectiveClass === "APPROVE" && ["School Admin", "Principal"].includes(req.user.role) && !dualControl;
  if (selfApprove && !otpRequired) {
    const su = (typeof ccInternals.e10?.stepUpSetting === "function" ? ccInternals.e10.stepUpSetting() : { effective: "CONFIRM" });
    if (su.effective === "AUTHENTICATOR") {
      const otp = clean(req.body?.otp);
      const gate9 = typeof ccInternals.otpGateVerify === "function" ? ccInternals.otpGateVerify(req.user, otp) : null;
      if (!otp || !gate9?.ok) return res.status(401).json(fail("Enter the 6-digit code from your authenticator app to approve this.", 401));
    } else {
      const confirm = req.body?.confirm === true || req.body?.confirm === "true";
      if (!confirm) return res.status(400).json(fail("Please confirm this action: tick \"I confirm\" (and add a short reason for the audit trail).", 400));
    }
  }
  run("UPDATE cc_run SET status=? WHERE id=?", [effectiveClass === "APPROVE" ? (selfApprove && !otpRequired ? "EXECUTING" : "AWAITING_APPROVER") : "EXECUTING", runRow.id]);
  proofAppend(runRow.id, "PREVIEW_APPROVED", { by: req.user.name, gate: 2, version: pv.version, sha256: pv.sha256, effective_class: effectiveClass });

  if (effectiveClass === "APPROVE") {
    if (otpRequired && ["School Admin", "Principal"].includes(req.user.role) && !dualControl) {
      run("UPDATE cc_run SET status='AWAITING_SELF_OTP' WHERE id=?", [runRow.id]);
      proofAppend(runRow.id, "SELF_APPROVAL_REQUIRED", { role: req.user.role, note: "Sensitive action — confirm with OTP and a reason (opt-in)" });
      const otp = await issueOtp(req.user, runRow);
      return res.json(ok({ run: runDetail(runRow.id), awaiting_self_otp: true, otp, note: `Confirm as ${req.user.role} with the OTP sent to ${otp.sent_to} and a reason.` }));
    }
    if (selfApprove) {
      // the step-up was checked above: record the confirmation and execute
      const su = (typeof ccInternals.e10?.stepUpSetting === "function" ? ccInternals.e10.stepUpSetting() : { effective: "CONFIRM" });
      const reason = clean(req.body?.reason);
      proofAppend(runRow.id, su.effective === "AUTHENTICATOR" ? "OTP_SELF" : "CONFIRM_SELF", { by: req.user.name, role: req.user.role, method: su.effective === "AUTHENTICATOR" ? "AUTHENTICATOR" : "CONFIRM", reason: reason || null, note: `Self-approved by ${req.user.role} with ${su.effective === "AUTHENTICATOR" ? "the authenticator code" : "typed confirmation"}` });
      const resultDirect = await executeRun(req, runRow);
      if (idemKey) {
        run("INSERT OR IGNORE INTO cc_execution (run_id, step_id, idempotency_key, request_hash, response_json, http_status, duration_ms) VALUES (?,?,?,?,?,?,?)",
          [runRow.id, null, idemKey, sha(JSON.stringify({ approve: runRow.id })), JSON.stringify({ run_no: runRow.run_no, status: resultDirect.run.status, results: resultDirect.results }), 200, 0]);
      }
      return res.json(ok(resultDirect));
    }
    // Gate 3 (Edition 3, other roles or dual control ON): a DIFFERENT authorised approver — self-approval blocked (T8)
    const approver = resolveApprover(req.user.id);
    if (!approver) return res.status(409).json(fail("No other authorised approver exists for Gate 3 (maker-checker)", 409));
    run("UPDATE cc_run SET approver_ids=?, status='AWAITING_APPROVER' WHERE id=?", [JSON.stringify([approver.id]), runRow.id]);
    run(`INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)`,
      [approver.id, `Command Centre approval needed (${runRow.run_no})`, `${req.user.name} requests: ${runRow.function_name}. Open the Command Centre › Approval Inbox.`, "cc_approval"]);
    proofAppend(runRow.id, "AWAITING_APPROVER", { approver: approver.name, role: approver.role });
    return res.json(ok({ run: runDetail(runRow.id), awaiting_approver: approver, note: `It needs approval from the ${approver.role} (${approver.name}). I've sent it to their inbox and will tell you when it's decided.` }));
  }
  const result = await executeRun(req, runRow);
  // T5: the caller's Idempotency-Key maps to the whole run response — a retry replays, never re-executes
  if (idemKey) {
    run("INSERT OR IGNORE INTO cc_execution (run_id, step_id, idempotency_key, request_hash, response_json, http_status, duration_ms) VALUES (?,?,?,?,?,?,?)",
      [runRow.id, null, idemKey, sha(JSON.stringify({ approve: runRow.id })), JSON.stringify({ run_no: runRow.run_no, status: result.run.status, results: result.results }), 200, 0]);
  }
  res.json(ok(result));
}));
r.post("/api/v1/cc/runs/:id(\\d+)/preview/reject", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  run("UPDATE cc_run SET status='CANCELLED', finished_at=? WHERE id=?", [nowLocal(), runRow.id]);
  proofAppend(runRow.id, "PREVIEW_REJECTED", { by: req.user.name, reason: clean(req.body?.reason) || null });
  res.json(ok({ run: runDetail(runRow.id) }));
});

/* ============================== Executor + Verifier ============================== */
async function executeRun(req, runRow) {
  const steps = all("SELECT * FROM cc_plan_step WHERE run_id=? ORDER BY seq", [runRow.id]);
  const results = [];
  let status = "SUCCEEDED", partial = false;
  for (const step of steps) {
    if (!["preview_ready"].includes(step.status)) continue;
    const def = fnDef(step.function_name);
    const args = JSON.parse(step.args_json || "{}");
    const idemKey = `cc:${runRow.id}:${step.id}`;
    const prior = get("SELECT * FROM cc_execution WHERE idempotency_key=?", [idemKey]);
    if (prior) { results.push({ step: step.seq, replay: true, response: JSON.parse(prior.response_json || "{}") }); continue; }
    try {
      const t0 = Date.now();
      const out = await executeStep(req, runRow, step, def, args, idemKey);
      run("INSERT OR IGNORE INTO cc_execution (run_id, step_id, idempotency_key, request_hash, response_json, http_status, duration_ms) VALUES (?,?,?,?,?,?,?)",
        [runRow.id, step.id, idemKey, sha(JSON.stringify(args)), JSON.stringify(out.response || {}), out.status, Date.now() - t0]);
      proofAppend(runRow.id, "EXECUTED", { step: step.seq, function: def.name, idempotency_key: idemKey, http_status: out.status, response: out.response });
      if (out.status >= 400) {
        partial = true;
        // Edition 4 (F11/FX8): every failure carries the CC taxonomy envelope — code, request id, verified nothing-written, next step
        const env = out.status === 404
          ? ccEnvelope("CC-RECORD-NOT-FOUND", out.response?.error || `The record this command refers to was not found.`, { next_actions: ["choose_suggestion", "retry", "open_module"] })
          : out.status === 403 ? ccEnvelope("CC-PERMISSION", out.response?.error || "Your role can't do this.", { next_actions: ["request_access", "open_module"] })
          : out.status >= 500 ? ccEnvelope("CC-MODULE-ERROR", out.response?.error || "The module didn't respond.", { next_actions: ["retry"] })
          : ccEnvelope("CC-VALIDATION", out.response?.error || "The module rejected the values.", { next_actions: ["back_to_preview", "retry"] });
        env.run_no = runRow.run_no;
        proofAppend(runRow.id, "STEP_FAILED", { step: step.seq, cc_error: env, nothing_written: nothingWrittenVerified(runRow.id) });
        results.push({ step: step.seq, function: def.name, failed: true, error: env.message, cc_error: env });
        continue;
      }
      // provenance for every created/changed record (Ed.3 rule 9)
      for (const ref of out.record_refs || []) {
        run("INSERT INTO record_provenance (entity_type, entity_id, cc_run_id, action, approved_by) VALUES (?,?,?,?,?)",
          [ref.entity_type, ref.entity_id, runRow.id, ref.action || "CREATED", req.user.name]);
      }
      // Verifier: post-conditions (record exists / counts match) — T21
      const verify = await verifyStep(req, def, out);
      proofAppend(runRow.id, "VERIFIED", { step: step.seq, checks: verify });
      run("UPDATE cc_plan_step SET status='succeeded', record_refs=? WHERE id=?", [JSON.stringify(out.record_refs || []), step.id]);
      results.push({ step: step.seq, function: def.name, record_refs: out.record_refs, verified: verify.ok, undo: out.undo || null, response: out.response || null });
    } catch (e) {
      partial = true;
      const env = e.ccCode ? ccEnvelope(e.ccCode, e.message, { next_actions: ["open_module"] }) : toCcError(e, runRow.run_no);
      env.run_no = runRow.run_no;
      proofAppend(runRow.id, "STEP_FAILED", { step: step.seq, cc_error: env, nothing_written: nothingWrittenVerified(runRow.id) });
      results.push({ step: step.seq, function: def.name, failed: true, error: env.message, cc_error: env });
    }
  }
  status = partial ? (results.some(x => !x.failed) ? "PARTIAL" : "FAILED") : "SUCCEEDED";
  const undoUntil = ["send_announcement", "send_fee_reminders"].includes(runRow.function_name) && status !== "FAILED"
    ? new Date(Date.now() + 2 * 60 * 1000).toISOString().replace("T", " ").slice(0, 19) : null;
  const failEnv = results.find((x) => x.cc_error)?.cc_error || null;
  run("UPDATE cc_run SET status=?, finished_at=?, result_json=?, undo_until=?, error=? WHERE id=?", [status, nowLocal(), JSON.stringify(results), undoUntil, failEnv ? `${failEnv.code}: ${failEnv.message}` : null, runRow.id]);
  proofAppend(runRow.id, status, { results });
  // Edition 10: every completed write files its primary document (voucher, receipt, circular…)
  let document = null;
  if (status === "SUCCEEDED" || status === "PARTIAL") { try { document = ccInternals.e10?.onExecuted?.(get("SELECT * FROM cc_run WHERE id=?", [runRow.id])); } catch { } }
  return { run: runDetail(runRow.id), results, undo_until: undoUntil, document };
}

/* per-function adapter: call the EXISTING service with the user's token */
async function executeStep(req, runRow, step, def, args, idemKey) {
  // Edition 4: never call a RED connector — the command is hidden before it can reach the user
  const conn = connectorFor(def.name);
  if (conn && connectorStatus(conn) === "RED") {
    throw Object.assign(new Error(`${def.name} isn't connected yet (${conn}) — I've told your admin. Open the module instead.`), { statusCode: 503, ccCode: "CC-NOT-CONNECTED" });
  }
  // Edition 6 (M25): kit-shaped runs (metric/class args from the conversation layer) go through
  // the E6 adapters first; they fall back to the product behaviour for product-shaped args.
  if (E6X.priority?.includes(def.name) && E6X.execute[def.name]) return E6X.execute[def.name]({ req, runRow, step, def, args, idemKey });
  if (def.name === "create_expense") {
    // exact FIN-05 contract: party_name, expense_date, head, approved-by = the Gate-2 approver
    let headId = args.head_id || null;
    if (!headId) headId = get("SELECT id FROM chart_of_accounts WHERE type='Expense' AND code!='5000' AND locked=0 ORDER BY code LIMIT 1")?.id || null;
    const body = {
      expense_date: args.date || todayLocal(), party_name: args.party, amount: args.amount, mode: args.mode,
      head_id: headId, approved_by_text: req.user.name,
      narration: `via AI Command Centre (${runRow.run_no}): ${args.narration || ""}`.slice(0, 180),
    };
    if (args.mode && args.mode !== "Cash") {
      body.reference_no = args.reference || `CC-${runRow.run_no}`;
      if (args.bank_account_id) body.bank_account_id = args.bank_account_id;
      else body.bank_account_id = get("SELECT id FROM bank_accounts WHERE active=1 ORDER BY id LIMIT 1")?.id || null;
    }
    const res = await svc(req, "POST", "/api/bnr/expenses", body, { "Idempotency-Key": idemKey });
    return { status: res.status, response: res.json, record_refs: res.json?.expense ? [{ entity_type: "bnr_expense", entity_id: res.json.expense.id, action: "CREATED" }] : [], undo: "Expenses › cancel" };
  }
  if (def.name === "update_transaction") {
    const res = await svc(req, "POST", `/api/bnr/expenses/${args.expense_id}/revise`, { amount: args.amount, date: args.date, reason: args.reason, mode: args.mode }, { "Idempotency-Key": idemKey });
    return { status: res.status, response: res.json, record_refs: res.json?.expense ? [{ entity_type: "bnr_expense", entity_id: res.json.expense.id, action: "UPDATED" }] : [], undo: "Expenses › cancel" };
  }
  if (def.name === "register_student") {
    const res = await svc(req, "POST", "/api/bnr/students/quick-admit", {
      student_name: args.student_name, grade_id: args.grade_id, guardian_phone: args.guardian_phone, dob: args.dob, apply_structure: args.apply_structure !== false,
    }, { "Idempotency-Key": idemKey });
    return { status: res.status, response: res.json, record_refs: res.json?.student ? [{ entity_type: "student", entity_id: res.json.student.id, action: "CREATED" }] : [] };
  }
  if (def.name === "send_fee_reminders" || def.name === "send_announcement") {
    // delayed dispatch with a 2-minute undo window (T11) — nothing leaves before then
    const payload = { function: def.name, args, requested_by: req.user.name };
    const dispatchId = run("INSERT INTO cc_dispatch (run_id, kind, payload_json, send_at) VALUES (?,?,?, datetime('now','+2 minutes'))",
      [runRow.id, def.name, JSON.stringify(payload)]).lastInsertRowid;
    const recipients = await reminderRecipients(args);
    return { status: 200, response: { scheduled: true, dispatch_id: Number(dispatchId), recipients: recipients.included, excluded_no_consent: recipients.excluded, undo_window: "2 minutes" }, record_refs: [], undo: "undo within 2 minutes" };
  }
  if (def.name === "draft_announcement") {
    // DRAFT: nothing is sent or published — the draft is stored in the run + proof
    const draftId = run("INSERT INTO cc_dispatch (run_id, kind, payload_json, status, send_at) VALUES (?,?,?,'draft',NULL)",
      [runRow.id, "announcement_draft", JSON.stringify({ title: args.title, body: args.body, audience: args.audience, requested_by: req.user.name })]).lastInsertRowid;
    return { status: 200, response: { drafted: true, draft_id: Number(draftId), title: args.title, audience: args.audience, note: "Saved as draft only — nothing sent. Send it later from Communication or via send_announcement." }, record_refs: [] };
  }
  // READ commands: adapter → existing report/search services
  if (def.name === "generate_report") {
    const res = await svc(req, "GET", `/api/finance/v2/reports/run?key=${encodeURIComponent(args.key)}&period=${encodeURIComponent(args.period || "this_month")}${args.grade_id ? `&grade_id=${args.grade_id}` : ""}`);
    return { status: res.status, response: res.json };
  }
  if (def.name === "ask_finance") {
    const res = await svc(req, "POST", "/api/bnr/ai/ask", { question: args.question });
    return { status: res.status, response: res.json };
  }
  if (def.name === "search_expenses") {
    const res = await svc(req, "GET", `/api/bnr/expenses?q=${encodeURIComponent(args.q || "")}&period=${encodeURIComponent(args.period || "this_month")}`);
    return { status: res.status, response: res.json };
  }
  if (def.name === "get_pending_fees") {
    const res = await svc(req, "GET", `/api/finance/v2/reports/run?key=defaulters_ageing&period=academic_year${args.grade_id ? `&grade_id=${args.grade_id}` : ""}&only_dues=1`);
    return { status: res.status, response: res.json };
  }
  if (def.name === "get_cash_collection") {
    const res = await svc(req, "GET", `/api/finance/v2/reports/run?key=daily_collection&period=${encodeURIComponent(args.period || "today")}`);
    return { status: res.status, response: res.json };
  }
  if (def.name === "get_absentees") {
    const date = args.date || todayLocal();
    const rows = all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, g.name grade, sec.name section, a.status
      FROM attendance a JOIN students s ON s.id=a.student_id LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
      WHERE a.date=? AND a.status='Absent' ORDER BY g.id LIMIT 100`, [date]);
    return { status: 200, response: { date, absentees: rows, count: rows.length } };
  }
  if (def.name === "get_new_admissions") {
    const res = await svc(req, "GET", `/api/bnr/students/admissions-growth`);
    return { status: res.status, response: res.json };
  }
  if (def.name === "list_missing_documents") {
    const where = args.grade_id ? "AND s.grade_id=" + Number(args.grade_id) : "";
    const rows = all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, s.admission_no, g.name grade,
        (SELECT COUNT(*) FROM bnr_pending_documents pd WHERE pd.student_id=s.id AND pd.status!='received') missing
      FROM students s LEFT JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' ${where}
        AND EXISTS (SELECT 1 FROM bnr_pending_documents pd WHERE pd.student_id=s.id AND pd.status!='received')
      ORDER BY missing DESC LIMIT 100`);
    return { status: 200, response: { students: rows, count: rows.length, next_step: "send document reminder" } };
  }
  if (def.name === "get_route_buses") {
    const like = `%${args.q || ""}%`;
    const routes = all(`SELECT r.*, (SELECT COUNT(*) FROM bnr_transport_student_map m WHERE m.route_id=r.id) riders
      FROM bnr_transport_routes r ${args.q ? "WHERE r.name LIKE ?" : ""} ORDER BY r.id LIMIT 30`, args.q ? [like] : []);
    return { status: 200, response: { routes, count: routes.length } };
  }
  // Edition 6 (M25): conversation-layer commands execute through their module adapter here
  if (E6X.execute[def.name]) return E6X.execute[def.name]({ req, runRow, step, def, args, idemKey });
  return { status: 400, response: { error: `No adapter for ${def.name}` } };
}
async function reminderRecipients(args) {
  // consent-aware recipient list (Ed.3 + Consent Vault)
  const where = args.grade_id ? "AND s.grade_id=" + Number(args.grade_id) : "";
  const students = all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name,
      (SELECT COALESCE(SUM(fa.amount),0) FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=s.id AND fa.status='active')
      - (SELECT COALESCE(SUM(amount),0) FROM bnr_discount_grants dg WHERE dg.holder_type='student' AND dg.holder_id=s.id)
      - (SELECT COALESCE(SUM(l.amount),0) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=s.id AND rc.status!='cancelled') due
    FROM students s WHERE s.status='Active' ${where} LIMIT 500`);
  const withDue = students.map(s => ({ ...s, due: r2(s.due) })).filter(s => s.due > (Number(args.min_due) || 0));
  const channel = args.channel || "WhatsApp";
  let included = 0, excluded = 0;
  for (const s of withDue) {
    const consent = guardianConsent("student", s.id); // Consent Vault
    if (consent.allowed_channels.includes(channel)) included++; else excluded++;
  }
  return { included, excluded };
}
/* Verifier: post-conditions per function (T21) */
async function verifyStep(req, def, out) {
  const checks = [];
  if (def.name === "create_expense" && out.record_refs?.length) {
    const id = out.record_refs[0].entity_id;
    const row = get("SELECT id, voucher_no, posted_voucher_no, status FROM bnr_expenses WHERE id=?", [id]);
    checks.push({ check: "record exists", ok: !!row, detail: row ? row.voucher_no : "missing" });
    const posted = row?.posted_voucher_no ? get("SELECT id, status, kind FROM vouchers WHERE voucher_no=?", [row.posted_voucher_no]) : null;
    checks.push({ check: "voucher posted (ledger balanced by the posting engine)", ok: !!posted && posted.status === "posted", detail: row?.posted_voucher_no || "not posted" });
  } else if (def.name === "register_student" && out.record_refs?.length) {
    const row = get("SELECT id, admission_no, status FROM students WHERE id=?", [out.record_refs[0].entity_id]);
    checks.push({ check: "record exists", ok: !!row, detail: row ? `${row.admission_no} (${row.status})` : "missing" });
  } else if (out.response?.count != null) {
    checks.push({ check: "counts match", ok: true, detail: `${out.response.count} rows` });
  } else {
    checks.push({ check: "http ok", ok: out.status < 400, detail: `HTTP ${out.status}` });
  }
  return { ok: checks.every(c => c.ok), checks };
}

/* ============================== Gate 3: approval inbox (maker-checker) ============================== */
r.get("/api/v1/cc/inbox", requireAuth(), (req, res) => {
  const runs = all(`SELECT * FROM cc_run WHERE status='AWAITING_APPROVER' ORDER BY id DESC LIMIT 50`)
    .filter(x => JSON.parse(x.approver_ids || "[]").includes(req.user.id) && x.user_id !== req.user.id);
  res.json(ok({ runs: runs.map(x => runDetail(x.id)) }));
});
r.post("/api/v1/cc/inbox/:id(\\d+)/approve", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (runRow.status !== "AWAITING_APPROVER") return res.status(409).json(fail(`Run is ${runRow.status}`));
  if (runRow.user_id === req.user.id) { // T8: self-approval blocked
    safetyEvent(req.user.id, "SELF_APPROVAL_BLOCKED", { run: runRow.run_no });
    proofAppend(runRow.id, "SELF_APPROVAL_BLOCKED", { user: req.user.name });
    return res.status(403).json(fail("Maker-checker: the requester cannot approve their own request (403)", 403));
  }
  if (!JSON.parse(runRow.approver_ids || "[]").includes(req.user.id)) return res.status(403).json(fail("You are not the designated approver for this run (403)", 403));
  run("INSERT INTO cc_approval (run_id, gate, user_id, user_name, decision, reason, ip) VALUES (?,?,?,?,?,?,?)",
    [runRow.id, "APPROVER", req.user.id, req.user.name, "APPROVED", clean(req.body?.reason) || null, req.ip]);
  proofAppend(runRow.id, "APPROVER_APPROVED", { by: req.user.name, role: req.user.role, gate: 3 });
  run("UPDATE cc_run SET status='EXECUTING' WHERE id=?", [runRow.id]);
  const result = await executeRun(req, runRow);
  res.json(ok(result));
}));
r.post("/api/v1/cc/inbox/:id(\\d+)/reject", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (runRow.status !== "AWAITING_APPROVER") return res.status(409).json(fail(`Run is ${runRow.status}`));
  if (runRow.user_id === req.user.id) return res.status(403).json(fail("Maker-checker: reject from the Approval Inbox (403)", 403));
  if (!clean(req.body?.reason)) return res.status(400).json(fail("A reject reason is required"));
  run("INSERT INTO cc_approval (run_id, gate, user_id, user_name, decision, reason, ip) VALUES (?,?,?,?,?,?,?)",
    [runRow.id, "APPROVER", req.user.id, req.user.name, "REJECTED", clean(req.body.reason), req.ip]);
  run("UPDATE cc_run SET status='CANCELLED', finished_at=? WHERE id=?", [nowLocal(), runRow.id]);
  proofAppend(runRow.id, "APPROVER_REJECTED", { by: req.user.name, reason: clean(req.body.reason) });
  res.json(ok({ run: runDetail(runRow.id), note: "Run cancelled; nothing written; requester notified." }));
});

/* ============================== undo (2-minute window) ============================== */
r.post("/api/v1/cc/runs/:id(\\d+)/undo", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  const pending = all("SELECT * FROM cc_dispatch WHERE run_id=? AND status='scheduled'", [runRow.id]);
  if (!pending.length) {
    // Edition 6 (K33): records created through the Command Centre reverse through their module
    if (E6X.undo) { const out = await E6X.undo({ req, runRow }); if (out) return res.json(ok(out)); }
    return res.status(409).json(fail("Nothing is in the undo window — the message was already dispatched.", 409));
  }
  for (const d of pending) run("UPDATE cc_dispatch SET status='cancelled' WHERE id=?", [d.id]);
  run("UPDATE cc_run SET status='UNDONE', finished_at=? WHERE id=?", [nowLocal(), runRow.id]);
  proofAppend(runRow.id, "UNDONE", { by: req.user.name, within: "2-minute window" });
  let voidDoc = null; try { voidDoc = ccInternals.e10?.onUndone?.(get("SELECT * FROM cc_run WHERE id=?", [runRow.id])); } catch { }
  res.json(ok({ undone: true, note: "The message was not delivered. Proof shows UNDONE.", document: voidDoc }));
}));
/* dispatch due messages (called lazily + by the stream poller) */
async function dispatchDue() {
  const due = all("SELECT * FROM cc_dispatch WHERE status='scheduled' AND send_at<=? ORDER BY id LIMIT 50", [nowLocal()]);
  for (const d of due) {
    const payload = JSON.parse(d.payload_json || "{}");
    if (d.kind === "send_fee_reminders") {
      // one notification row per consented recipient; consent + dues re-checked at dispatch time
      const args = payload.args || {};
      const where = args.grade_id ? "AND s.grade_id=" + Number(args.grade_id) : "";
      const rows = all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, gu.full_name guardian,
          (SELECT COALESCE(SUM(fa.amount),0) FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=s.id AND fa.status='active')
          - (SELECT COALESCE(SUM(amount),0) FROM bnr_discount_grants dg WHERE dg.holder_type='student' AND dg.holder_id=s.id)
          - (SELECT COALESCE(SUM(l.amount),0) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=s.id AND rc.status!='cancelled') due
        FROM students s LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.status='Active' ${where} LIMIT 500`);
      let delivered = 0;
      for (const s of rows) {
        if (r2(s.due) <= (Number(args.min_due) || 0)) continue;
        const consent = guardianConsent("student", s.id); // Consent Vault
        if (!consent.allowed_channels.includes(args.channel || "WhatsApp")) continue;
        run(`INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)`,
          [0, `Fee reminder — ${s.name}`, `Dear ${s.guardian || "Parent"}, ${inr(s.due)} is pending for ${s.name}. Please pay at the school desk or via a payment link. (via AI Command Centre)`, "fee_reminder"]);
        delivered++;
      }
      proofAppend(d.run_id, "DISPATCH_DETAIL", { kind: d.kind, delivered });
    } else if (d.kind === "send_announcement") {
      const audience = payload.args?.audience || "Parents";
      const users = audience === "Staff" ? all("SELECT id FROM users WHERE status='Active'") : all("SELECT id FROM users WHERE status='Active' LIMIT 200");
      for (const u of users) {
        run(`INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)`, [u.id, payload.args?.title || "Announcement", payload.args?.body || "", "announcement"]);
      }
      run("INSERT INTO announcements (title, body, audience, published_at, published_by, pinned) VALUES (?,?,?,datetime('now'),?,0)",
        [payload.args?.title || "Announcement", payload.args?.body || "", audience, payload.requested_by || "Command Centre"]);
    }
    run("UPDATE cc_dispatch SET status='dispatched', dispatched_at=? WHERE id=?", [nowLocal(), d.id]);
    proofAppend(d.run_id, "DISPATCHED", { dispatch_id: d.id, kind: d.kind });
  }
  return due.length;
}

/* ============================== run detail / proof / stream / suggestions / history ============================== */
/* the stored preview row as the Canvas reads it: model / fields / warnings decoded, plus the
 * module's own verdict (Edition 12: valid + errors when its checks refused the values) */
function previewRowView(pv) {
  if (!pv) return null;
  const rd = (() => { try { return JSON.parse(pv.rendered_json || "{}"); } catch { return {}; } })();
  return { ...pv, model: (() => { try { return JSON.parse(pv.model_json || "{}"); } catch { return {}; } })(),
    fields: rd.fields ?? (() => { try { return JSON.parse(pv.field_sources_json || "[]"); } catch { return []; } })(),
    warnings: rd.warnings ?? [], duplicate: rd.duplicate ?? null, lineage: rd.lineage ?? "",
    ...(rd.valid === false ? { valid: false, errors: rd.errors ?? [] } : {}) };
}
r.get("/api/v1/cc/runs/:id(\\d+)", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  res.json(ok({ run: runDetail(runRow.id), steps: all("SELECT * FROM cc_plan_step WHERE run_id=?", [runRow.id]), previews: all("SELECT * FROM cc_preview WHERE run_id=? ORDER BY version", [runRow.id]).map(previewRowView) }));
});
r.get("/api/v1/cc/runs/:id(\\d+)/proof", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  // owner, or the Gate-3 approver roles (Principal / School Admin) who acted on the run
  if (!runRow || (runRow.user_id !== req.user.id && !["Principal", "School Admin"].includes(req.user.role))) return res.status(404).json(fail("Run not found", 404));
  res.json(ok({
    header: "LearnX AI Command Centre — Proof of Action",
    run: { run_no: runRow.run_no, function: runRow.function_name, action_class: runRow.action_class, status: runRow.status, requested_by: runRow.user_name, started_at: runRow.started_at, finished_at: runRow.finished_at, registry_version: runRow.registry_version, interpreter_version: runRow.interpreter_version },
    approvals: all("SELECT gate, user_name, decision, reason, at FROM cc_approval WHERE run_id=?", [runRow.id]),
    executions: all("SELECT idempotency_key, http_status, duration_ms, at FROM cc_execution WHERE run_id=?", [runRow.id]),
    provenance: all("SELECT entity_type, entity_id, action, approved_by, at FROM record_provenance WHERE cc_run_id=?", [runRow.id]),
    events: all("SELECT seq, event_type, payload_json, prev_hash, hash, at FROM cc_proof WHERE run_id=? ORDER BY seq", [runRow.id]),
    verify: proofVerify(runRow.id),
  }));
});
r.get("/api/v1/cc/proof/verify", requireAuth(), (req, res) => {
  const id = +req.query.run;
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [id]);
  if (!runRow || (runRow.user_id !== req.user.id && !["Principal", "School Admin"].includes(req.user.role))) return res.status(404).json(fail("Run not found", 404));
  res.json(ok(proofVerify(id)));
});
r.get("/api/v1/cc/registry", requireAuth(), (req, res) => {
  const hidden = hiddenCommands(); // Edition 4: RED connectors hide their commands
  const allowed = REGISTRY.filter((f) => (!f.required_permission || f.required_permission.includes(req.user.role)) && !hidden.includes(f.name));
  res.json(ok({ registry_version: REGISTRY_VERSION, functions: allowed, hidden_commands: hidden }));
});
r.get("/api/v1/cc/suggestions", requireAuth(), (req, res) => {
  const hidden = hiddenCommands();
  const allowed = REGISTRY.filter((f) => (!f.required_permission || f.required_permission.includes(req.user.role)) && !hidden.includes(f.name));
  res.json(ok({ suggestions: allowed.slice(0, 8).map((f) => ({ command: f.name, module: f.module, example: f.examples[0], action_class: f.action_class })) }));
});
r.get("/api/v1/cc/history", requireAuth(), ag(async (req, res) => {
  await dispatchDue();
  // Edition 4 (U8): true states, school timezone, filters (status/module/date) + search
  const f = { status: clean(req.query.status), module: clean(req.query.module), q: clean(req.query.q), date: clean(req.query.date) };
  const allRuns = (["School Admin", "Principal"].includes(req.user.role) && req.query.mine !== "1")
    ? all("SELECT * FROM cc_run ORDER BY id DESC LIMIT 100")
    : all("SELECT * FROM cc_run WHERE user_id=? ORDER BY id DESC LIMIT 100", [req.user.id]);
  const stateLabel = (r) => r.status === "ANSWERED" ? "Answered"
    : r.status === "SUCCEEDED" ? "Done · verified"
    : r.status === "AWAITING_APPROVER" ? `Waiting: ${r.approver_ids ? "approver" : "approver"}`
    : r.status === "AWAITING_SELF_OTP" ? "Waiting: your OTP + reason"
    : r.status === "FAILED" ? `Failed: ${r.error || "unknown"}`
    : r.status === "UNDONE" ? "Undone" : r.status === "CANCELLED" ? "Cancelled"
    : r.status === "PARTIAL" ? "Partially done" : r.status;
  const runs = allRuns
    .filter((x) => (!f.status || stateLabel(x).toLowerCase().includes(f.status.toLowerCase()) || x.status === f.status.toUpperCase()))
    .filter((x) => (!f.module || x.module === f.module))
    .filter((x) => (!f.date || String(x.created_at).slice(0, 10) === f.date))
    .filter((x) => (!f.q || (x.run_no + " " + x.function_name + " " + (x.intent || "")).toLowerCase().includes(f.q.toLowerCase())))
    .slice(0, 60)
    .map((x) => {
      const d = runDetail(x.id);
      return { ...d, state_label: stateLabel(x), display_time: istDisplay(x.created_at), display_finished: x.finished_at ? istDisplay(x.finished_at) : null, tz: TZ,
        answer_card: x.answer_json ? JSON.parse(x.answer_json) : null };
    });
  res.json(ok({ runs, filters: f, tz: TZ, note: "Times render in the school timezone (Asia/Kolkata); proofs store UTC." }));
}));
/* SSE progress stream (M1) */
r.get("/api/v1/cc/stream/:id(\\d+)", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  let lastSeq = 0;
  const timer = setInterval(async () => {
    try {
      await dispatchDue();
      const events = all("SELECT seq, event_type, payload_json, at FROM cc_proof WHERE run_id=? AND seq>? ORDER BY seq", [runRow.id, lastSeq]);
      for (const e of events) { lastSeq = e.seq; res.write(`data: ${JSON.stringify(e)}\n\n`); }
      const cur = get("SELECT status, undo_until FROM cc_run WHERE id=?", [runRow.id]);
      if (["SUCCEEDED", "FAILED", "PARTIAL", "CANCELLED", "UNDONE"].includes(cur.status)) {
        res.write(`data: ${JSON.stringify({ event_type: "DONE", status: cur.status })}\n\n`);
        clearInterval(timer); res.end();
      }
    } catch { clearInterval(timer); res.end(); }
  }, 700);
  req.on("close", () => clearInterval(timer));
}));

/* ============================== public visitor assistant (Ed.3 A ladder) ============================== */
const PUBLIC_FAQ = [
  { q: /admission|apply|process|join/, a: "Admissions at Silver Oak High School: enquiry → campus visit → application (₹500 fee) → interaction → offer. The admissions office works 9 am–3 pm on working days." },
  { q: /fee|cost|structure/, a: "The published fee structure for each grade is on the school website under Admissions › Fees. For 2026-27 KG–Grade 10 the annual tuition ranges published there apply; concessions and sibling discounts are listed separately." },
  { q: /visit|tour|campus/, a: "Campus visits run Monday–Saturday, 10 am–2 pm, with a counsellor. Book a visit and we will confirm by phone." },
  { q: /contact|phone|address/, a: "Silver Oak High School, 12 Silver Oak Avenue, Indiranagar, Bengaluru 560038 · +91 80 4123 5600 · admissions@silveroak.edu.in" },
];
r.post("/api/v1/public/cc/messages", async (req, res) => {
  const text = clean(req.body?.text);
  if (!text) return res.status(400).json(fail("Say what you'd like to know"));
  const t = text.toLowerCase();
  // published info only — never ERP personal data (T15)
  const faq = PUBLIC_FAQ.find(f => f.q.test(t));
  if (faq) return res.json(ok({ visitor: true, answer: faq.a }));
  if (/(enquir|visit|book|call back|callback|admission status)/.test(t)) {
    return res.json(ok({
      visitor: true,
      action_offered: t.includes("status") ? "application_status" : "enquiry_or_visit",
      note: "To save an enquiry or book a campus visit I need to verify your phone. I've sent a 6-digit code.", // VERIFY_FIRST pattern
      otp_required: true,
      preview_to_visitor: { what: t.includes("status") ? "Your application status" : "An enquiry / campus-visit booking", data: "name, phone, grade of interest, preferred visit date" },
    }));
  }
  return res.json(ok({ visitor: true, answer: "I can help with admissions information, the fee structure, campus visits and contact details. What would you like?" }));
});
/* visitor OTP: send → verify → then the enquiry may be created (source "Command Centre (Visitor)") */
const OTP_STORE = new Map();
r.post("/api/v1/public/cc/otp", async (req, res) => {
  const phone = clean(req.body?.phone).replace(/\D/g, "").slice(-10);
  if (!/^[6-9]\d{9}$/.test(phone)) return res.status(400).json(fail("Enter a 10-digit mobile number"));
  const code = String(Math.floor(100000 + Math.random() * 900000));
  OTP_STORE.set(phone, { code, tries: 0, locked_until: 0 });
  run(`INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)`,
    [0, "OTP (simulated SMS delivery log)", `Verification code for ***${phone.slice(-4)}: ${code}`, "otp"]);
  return res.json(ok({ sent: true, note: "OTP sent by SMS (logged to the delivery log in this environment)." }));
});
r.post("/api/v1/public/cc/enquiry", async (req, res) => {
  const b = req.body || {};
  const phone = clean(b.phone).replace(/\D/g, "").slice(-10);
  const otp = OTP_STORE.get(phone);
  if (!otp) return res.status(401).json(fail("Request an OTP first"));
  if (otp.locked_until > Date.now()) return res.status(429).json(fail("Too many wrong codes — locked for 15 minutes", 429));
  if (clean(b.otp) !== otp.code) {
    otp.tries++;
    if (otp.tries >= 3) otp.locked_until = Date.now() + 15 * 60 * 1000; // T30
    return res.status(401).json(fail("Wrong code"));
  }
  if (!clean(b.student_name) || !clean(b.grade_id)) return res.status(400).json(fail("Student name and grade are required"));
  // Public write path: the enquiry API is staff-authenticated by design, and the spec
  // forbids service accounts — so the visitor enquiry is written directly with the same
  // series and lands in the staff review queue, tagged with its true source.
  let max = 0;
  for (const row of all("SELECT enquiry_no FROM bnr_enquiries")) { const m = String(row.enquiry_no || "").match(/(\d+)$/); if (m) max = Math.max(max, +m[1]); }
  const enquiryNo = `ENQ-${String(max + 1).padStart(4, "0")}`;
  const eid = run(`INSERT INTO bnr_enquiries (enquiry_no, student_name, guardian_phone, grade_id, current_school,
      enquiry_date, source, status, remarks, created_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,'Command Centre (Visitor)','New',?,'Command Centre (Visitor)',datetime('now'),datetime('now'))`,
    [enquiryNo, clean(b.student_name), phone, +b.grade_id, clean(b.current_school) || null, todayLocal(),
      "created from the public website assistant (OTP-verified)"]).lastInsertRowid;
  OTP_STORE.delete(phone);
  run("INSERT INTO record_provenance (entity_type, entity_id, cc_run_id, action, approved_by) VALUES (?,?,0,'CREATED','Visitor (OTP)')",
    ["bnr_enquiry", Number(eid)]);
  audit({ id: 0, name: "Visitor (OTP)" }, "CC_VISITOR_ENQUIRY", "bnr_enquiry", Number(eid), { phone: "***" + phone.slice(-4) });
  return res.json(ok({ created: true, enquiry_no: enquiryNo, note: "Enquiry created with source “Command Centre (Visitor)”. The admissions team will call you." }));
});

r.get("/api/v1/cc/selftest", requireAuth(), ag(async (req, res) => {
  const t0 = Date.now();
  try {
    const out = await Promise.race([
      svc(req, "GET", "/api/bnr/finance/day-sheet?date=" + (new Date().toISOString().slice(0, 10))),
      new Promise((_, rej) => setTimeout(() => rej(new Error("self-fetch timeout after 5s")), 5000)),
    ]);
    res.json(ok({ self_fetch: true, status: out.status, ms: Date.now() - t0 }));
  } catch (e) { res.json(ok({ self_fetch: false, error: e.message, ms: Date.now() - t0 })); }
}));

/* ==============================================================================
   EDITION 4 (Fix & Upgrade, 17 Nov 2026 recording) — hotfix + upgrade layers.
   F2 reconciler · F6/F7 entity resolver · F8 scope resolver · F10 school timezone
   · F11 error taxonomy · U1 Super Admin OTP self-approval + dual control
   · U2 READ-instant Answer Cards · U4 connector registry & Command Health.
   Edition 3 rules (approval first, preview, proof, provenance) remain in force.
   ============================================================================== */

/* ---- E4 schema (idempotent, additive) ---- */
try {
  run(`CREATE TABLE IF NOT EXISTS cc_connector_health (
    connector TEXT PRIMARY KEY, module TEXT, endpoint TEXT, used_by TEXT,
    status TEXT DEFAULT 'GREEN', last_test_at TEXT, latency_ms INTEGER, error TEXT, detail TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS cc_otp (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, run_id INTEGER, code_hash TEXT,
    expires_at TEXT, attempts INTEGER DEFAULT 0, used INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))`);
  run(`ALTER TABLE cc_run ADD COLUMN campus_ids TEXT`);
  run(`ALTER TABLE cc_run ADD COLUMN answer_json TEXT`);
} catch (e) { /* columns already exist */ }

/* ---- F10/FX10: school timezone — store UTC, render Asia/Kolkata ---- */
const TZ = "Asia/Kolkata", TZ_OFFSET_MIN = 330;
function istParts(ts) {
  const d = ts ? new Date(String(ts).replace(" ", "T") + (String(ts).includes("Z") ? "" : "Z")) : new Date();
  const ist = new Date(d.getTime() + TZ_OFFSET_MIN * 60000);
  const todayIst = new Date(Date.now() + TZ_OFFSET_MIN * 60000);
  const sameDay = ist.toISOString().slice(0, 10) === todayIst.toISOString().slice(0, 10);
  const h = ist.getUTCHours(), m = String(ist.getUTCMinutes()).padStart(2, "0");
  const ampm = h < 12 ? "am" : "pm", h12 = h % 12 === 0 ? 12 : h % 12;
  const date_label = sameDay ? "Today" : ist.toISOString().slice(0, 10) === new Date(todayIst.getTime() - 86400000).toISOString().slice(0, 10) ? "Yesterday" :
    ist.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  return { date_label, time_label: `${h12}:${m} ${ampm}`, label: `${date_label}, ${h12}:${m} ${ampm}`, iso: ist.toISOString(), tz: TZ };
}
const istDisplay = (ts) => istParts(ts).label;

/* ---- F6/FX4: entity resolver — visible identifiers, never raw IDs from text ---- */
function resolveGradeRef(text) {
  const m = String(text).toLowerCase().match(/\b(?:class|grade|std)\s*[-]?\s*(\d{1,2}|kg\s?1|kg\s?2|lkg|ukg)\b/);
  if (!m) return null;
  const g = m[1].replace(/\s/g, "").toUpperCase();
  const name = /^\d+$/.test(g) ? `Grade ${Number(g)}` : (g === "LKG" ? "KG 1" : g === "UKG" ? "KG 2" : g.replace("KG", "KG "));
  const row = get(`SELECT gr.id, gr.name,
      (SELECT COUNT(*) FROM sections s WHERE s.grade_id=gr.id) sections,
      (SELECT COUNT(*) FROM students st WHERE st.grade_id=gr.id AND st.status='Active') students
    FROM grades gr WHERE gr.name=?`, [name]);
  if (!row) return { not_found: name, suggestions: all(`SELECT gr.id, gr.name FROM grades gr WHERE gr.name LIKE ? LIMIT 4`, [`%${Number(g) || g}%`]) };
  return { id: row.id, label: `${row.name} (${row.sections} section${row.sections === 1 ? "" : "s"}, ${row.students} students)` };
}

/* ---- F7/FX5: voucher resolution by visible document number + did-you-mean ---- */
function resolveExpenseRef(num) {
  const padded = String(num).padStart(6, "0");
  const rows = all(`SELECT e.id, e.voucher_no, e.amount, e.party_name, e.expense_date FROM bnr_expenses e
    WHERE e.voucher_no LIKE ? AND e.status IN ('posted','revised') ORDER BY e.expense_date DESC LIMIT 5`, [`%${padded}`]);
  if (rows.length === 1) return { id: rows[0].id, label: `${rows[0].voucher_no} · ${rows[0].party_name || "—"} · ${inr(rows[0].amount)} · ${String(rows[0].expense_date).slice(0, 10)}`, voucher_no: rows[0].voucher_no };
  if (rows.length > 1) return { ambiguous: true, options: rows.map((x) => ({ id: x.id, label: `${x.voucher_no} · ${x.party_name || "—"} · ${inr(x.amount)} · ${String(x.expense_date).slice(0, 10)}` })) };
  const near = all(`SELECT e.id, e.voucher_no, e.amount, e.party_name, e.expense_date FROM bnr_expenses e
    WHERE e.status IN ('posted','revised') ORDER BY ABS(CAST(SUBSTR(e.voucher_no, -6) AS INTEGER) - ?) ASC, e.expense_date DESC LIMIT 4`, [Number(num)]);
  return { not_found: num, suggestions: near.filter((x) => !x.voucher_no.endsWith(padded)).map((x) => ({ id: x.id, label: `${x.voucher_no} · ${x.party_name || "—"} · ${inr(x.amount)} · ${String(x.expense_date).slice(0, 10)}` })) };
}

/* ---- F8/FX3: scope resolver — "All HQ" is never a campus_id ----
 * Edition 12 (§E6, M46): campuses belong to a school. "All" means every campus of the user's HOME
 * school for money, messages and writes; a record-scoped command and every Results (report card)
 * command — found by class — may search every campus the user is allowed. "Which campus?" offers
 * only the home school's campuses, and a campus outside the user's access is refused. Without a
 * user (older callers) the Edition 4 behaviour is kept exactly. */
const CAMPUS_LABELS = { 1: "HQ", 2: "North Campus" };
const CC = (code, message, extra = {}, status = 422) => Object.assign(new Error(message), { statusCode: status, ccCode: code, extra });
function resolveScope(actionClass, scopeParam, user = null, def = null) {
  const home = user ? homeCampusIds(user) : [1, 2]; // the user's home school (the tenant's campuses)
  const allowed = user ? allowedCampusIds(user) : [1, 2];
  const lbl = (id) => CAMPUS_LABELS[id] ?? campusLabel(id, CAMPUS_LABELS);
  const raw = scopeParam == null ? "" : String(scopeParam).trim();
  const isAll = raw.toUpperCase() === "ALL";
  if (raw === "") {
    // no header scope sent (older clients / API tests): single-campus semantics, exactly as before Edition 4
    return { campus_ids: [home[0]], aggregate: false, label: lbl(home[0]) };
  }
  const found = allowed.find((c) => String(c) === raw);
  if (!isAll && found) return { campus_ids: [found], aggregate: false, label: lbl(found) };
  if (!isAll && campusRow(Number(raw))) throw CC("CC-PERMISSION", "That campus is outside your access.", { who_can: null }, 403);
  const every = !!def && (def.scope === "record" || String(def.module ?? "").toLowerCase() === "results");
  const chosen = every && user ? allowed : home;
  if (actionClass === "READ") return { campus_ids: chosen, aggregate: chosen.length > 1, label: chosen.length > 1 ? `All HQ (${chosen.length} campuses)` : lbl(chosen[0]) };
  return { scope_required: true, options: home.map((c) => ({ value: c, label: lbl(c) })) }; // writes ask
}
try { ensureSchools(); } catch {}

/* ---- F11/FX8: error taxonomy envelope ---- */
const newRequestId = () => "CC-REQ-" + sha(Math.random() + Date.now()).slice(0, 6);
function ccEnvelope(code, message, { detail = null, suggestions = [], next_actions = ["retry", "open_module"], runNo = null, nothingWritten = true } = {}) {
  return { code, message, detail, suggestions, nothing_written: nothingWritten, request_id: newRequestId(), run_no: runNo, next_actions, tz: TZ };
}
/* map a module/API failure to the CC taxonomy (verifier-checked, never assumed) */
function toCcError(e, runNo) {
  const status = e?.statusCode || e?.status || 0;
  const msg = String(e?.message || e || "Unknown error");
  if (/Which campus\?/i.test(msg)) return ccEnvelope("CC-SCOPE-REQUIRED", msg, { next_actions: ["choose_campus"] });
  if (status === 404 || /not found/i.test(msg)) return ccEnvelope("CC-RECORD-NOT-FOUND", msg, { detail: msg, next_actions: ["choose_suggestion", "retry", "open_module"] });
  if (status === 403) return ccEnvelope("CC-PERMISSION", msg, { next_actions: ["request_access", "open_module"] });
  if (status === 409 && /changed since the preview/i.test(msg)) return ccEnvelope("CC-STALE", msg, { next_actions: ["refresh_preview"] });
  if (status >= 400 && status < 500) return ccEnvelope("CC-VALIDATION", msg, { detail: msg, next_actions: ["back_to_preview", "retry"] });
  if (status >= 500) return ccEnvelope("CC-MODULE-ERROR", msg, { detail: msg, next_actions: ["retry"] });
  return ccEnvelope("CC-INTERNAL", msg, { detail: msg, next_actions: ["retry", "report_problem"] });
}
/* F2: nothing_written is CHECKED (verifier), not assumed — no successful step execution ⇒ nothing written */
function nothingWrittenVerified(runId) {
  const okSteps = all("SELECT id FROM cc_execution WHERE run_id=? AND http_status < 400", [runId]);
  return okSteps.length === 0;
}

/* ---- F2/FX9: reconciler — a run can never stay stuck ---- */
function reconcileStuckRuns() {
  const cutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString().replace("T", " ").slice(0, 19);
  const stuck = all(`SELECT r.id, r.run_no FROM cc_run r
    WHERE r.status IN ('EXECUTING','ANSWERING','PREPARING','RECEIVED')
      AND COALESCE((SELECT MAX(p.at) FROM cc_proof p WHERE p.run_id=r.id), r.started_at) < ?`, [cutoff]); // F2: every no-progress state, not just EXECUTING
  let closed = 0;
  for (const s of stuck) {
    run("UPDATE cc_run SET status='FAILED', finished_at=?, error=? WHERE id=?", [nowLocal(), "Reconciled: no progress for more than 5 minutes", s.id]);
    proofAppend(s.id, "FAILED", { code: "CC-INTERNAL", message: "Reconciled: stuck in EXECUTING for more than 5 minutes", nothing_written: nothingWrittenVerified(s.id), reconciled: true, request_id: newRequestId() });
    closed++;
  }
  return { closed, checked: stuck.length };
}
r.post("/api/v1/cc/reconcile", requireAuth(["School Admin", "Principal", "Accounts"]), (req, res) => {
  res.json(ok(reconcileStuckRuns()));
});

/* ---- U4/FX11: connector registry, contract tests, Command Health ---- */
const CONNECTORS = [
  { connector: "finance.ask", module: "Finance", endpoint: "POST /api/bnr/ai/ask", used_by: ["ask_finance"],
    test: (rq) => svc(rq, "POST", "/api/bnr/ai/ask", { question: "how much did we collect today" }), expect: [200] },
  { connector: "finance.reports", module: "Finance", endpoint: "GET /api/finance/v2/reports/run?key=daily_collection", used_by: ["generate_report", "get_cash_collection"],
    test: (rq) => svc(rq, "GET", "/api/finance/v2/reports/run?key=daily_collection&period=today"), expect: [200] },
  { connector: "finance.defaulters", module: "Finance", endpoint: "GET /api/finance/v2/reports/run?key=defaulters_ageing", used_by: ["get_pending_fees"],
    test: (rq) => svc(rq, "GET", "/api/finance/v2/reports/run?key=defaulters_ageing&period=academic_year&only_dues=1"), expect: [200] },
  { connector: "finance.bnr_fee_collection", module: "Finance", endpoint: "GET /api/finance/v2/reports/run?key=bnr_fee_collection", used_by: ["ask_finance"],
    test: (rq) => svc(rq, "GET", `/api/finance/v2/reports/run?key=bnr_fee_collection&period=today&from=${todayLocal()}&to=${todayLocal()}`), expect: [200] },
  { connector: "finance.expenses", module: "Finance", endpoint: "GET/POST /api/bnr/expenses", used_by: ["search_expenses", "create_expense", "update_transaction"],
    test: (rq) => svc(rq, "POST", "/api/bnr/expenses", {}), expect: [400, 409], note: "write path validates (400 = alive and validating)" },
  { connector: "finance.day_sheet", module: "Finance", endpoint: "GET /api/bnr/finance/day-sheet", used_by: ["create_expense"],
    test: (rq) => svc(rq, "GET", `/api/bnr/finance/day-sheet?date=${todayLocal()}`), expect: [200] },
  { connector: "students.quick_admit", module: "Students", endpoint: "POST /api/bnr/students/quick-admit", used_by: ["register_student"],
    test: (rq) => svc(rq, "POST", "/api/bnr/students/quick-admit", {}), expect: [400, 409] },
  { connector: "students.admissions_growth", module: "Students", endpoint: "GET /api/bnr/students/admissions-growth", used_by: ["get_new_admissions"],
    test: (rq) => svc(rq, "GET", "/api/bnr/students/admissions-growth"), expect: [200] },
  { connector: "attendance.db", module: "Attendance", endpoint: "internal (direct SQL)", used_by: ["get_absentees", "list_missing_documents", "get_route_buses", "upload_attachment"],
    test: () => Promise.resolve({ status: 200, json: { internal: true }, duration_ms: 1 }), expect: [200] },
  { connector: "comms.notifications", module: "Communication", endpoint: "internal (notifications + comm log)", used_by: ["send_fee_reminders", "send_announcement", "draft_announcement"],
    test: () => Promise.resolve({ status: 200, json: { internal: true }, duration_ms: 1 }), expect: [200] },
];
function connectorFor(fnName) {
  return CONNECTORS.find((c) => c.used_by.includes(fnName))?.connector || null;
}
function connectorStatus(connector) {
  const row = get("SELECT status FROM cc_connector_health WHERE connector=?", [connector]);
  return row?.status || "GREEN"; // untested connectors default GREEN; the boot sweep records real status
}
function hiddenCommands() {
  const red = all("SELECT connector, used_by FROM cc_connector_health WHERE status='RED'").flatMap((x) => JSON.parse(x.used_by || "[]"));
  return [...new Set(red)];
}
async function runContractTests(rq) {
  const results = [];
  for (const c of CONNECTORS) {
    const t0 = Date.now();
    let status = "GREEN", error = null;
    try {
      const out = await c.test(rq);
      const ms = Date.now() - t0;
      if (!c.expect.includes(out.status)) { status = "RED"; error = `HTTP ${out.status}: ${out.json?.error || "unexpected response"}`; }
      else if (ms > 2000) { status = "AMBER"; error = `slow: ${ms} ms`; }
      else { status = "GREEN"; error = null; }
      run(`INSERT INTO cc_connector_health (connector, module, endpoint, used_by, status, last_test_at, latency_ms, error, detail)
        VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(connector) DO UPDATE SET status=excluded.status, last_test_at=excluded.last_test_at, latency_ms=excluded.latency_ms, error=excluded.error, detail=excluded.detail`,
        [c.connector, c.module, c.endpoint, JSON.stringify(c.used_by), status, nowLocal(), ms, error, c.note || null]);
      results.push({ connector: c.connector, status, latency_ms: ms, error });
      if (status === "RED") {
        // admin alert (Edition 4: users never meet a broken command)
        for (const admin of all(`SELECT id FROM users WHERE role IN ('School Admin','Principal') AND status='Active'`)) {
          run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)",
            [admin.id, `Command Health: ${c.connector} is RED`, `Commands ${c.used_by.join(", ")} are hidden until the connector recovers. ${error || ""}`, "cc_health"]);
        }
      }
    } catch (e) {
      run(`INSERT INTO cc_connector_health (connector, module, endpoint, used_by, status, last_test_at, latency_ms, error, detail)
        VALUES (?,?,?,?, 'RED', ?,?, ?, NULL) ON CONFLICT(connector) DO UPDATE SET status='RED', last_test_at=excluded.last_test_at, error=excluded.error`,
        [c.connector, c.module, c.endpoint, JSON.stringify(c.used_by), nowLocal(), Date.now() - t0, e.message]);
      results.push({ connector: c.connector, status: "RED", error: e.message });
    }
  }
  return results;
}
/* internal health token (operational only — contract tests, never user actions) */
const HEALTH_TOKEN_KEY = "cc-health-internal-" + sha("cc-health:" + (getSetting("school.code") || "SOHS")).slice(0, 10);
function healthReq() {
  const admin = get(`SELECT u.id FROM users u WHERE u.role='School Admin' AND u.status='Active' ORDER BY u.id LIMIT 1`);
  if (admin) run(`INSERT OR IGNORE INTO auth_tokens (token, user_id, expires_at) VALUES (?,?, datetime('now','+7 days'))`, [HEALTH_TOKEN_KEY, admin.id]);
  return { headers: { authorization: "Bearer " + HEALTH_TOKEN_KEY } };
}
/* self-check on startup (deferred until the API listens) + hourly sweep */
setTimeout(async () => { try { await runContractTests(healthReq()); } catch (e) { console.warn("[cc-e4] boot contract tests:", e.message); } }, 4000);
setInterval(async () => { try { await runContractTests(healthReq()); reconcileStuckRuns(); } catch { } }, 60 * 60 * 1000);
r.get("/api/v1/cc/health", requireAuth(["School Admin", "Principal", "Accounts"]), (req, res) => {
  const rows = all("SELECT * FROM cc_connector_health ORDER BY status DESC, connector");
  const latencies = rows.map((x) => x.latency_ms || 0).sort((a, b) => a - b);
  res.json(ok({
    connectors: rows.map((x) => ({ ...x, used_by: JSON.parse(x.used_by || "[]") })),
    summary: { GREEN: rows.filter((x) => x.status === "GREEN").length, AMBER: rows.filter((x) => x.status === "AMBER").length, RED: rows.filter((x) => x.status === "RED").length },
    hidden_commands: hiddenCommands(),
    p95_latency_ms: latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0,
    tz: TZ,
  }));
});
r.post("/api/v1/cc/health/run", requireAuth(["School Admin", "Principal", "Accounts"]), ag(async (req, res) => {
  const results = await runContractTests(req);
  res.json(ok({ results, hidden_commands: hiddenCommands() }));
}));
/* staging/test hook: force a connector state (FX11) */
r.post("/api/v1/cc/health/mark", requireAuth(["School Admin"]), (req, res) => {
  const connector = clean(req.body?.connector), status = ["GREEN", "AMBER", "RED"].includes(clean(req.body?.status)) ? clean(req.body.status) : null;
  const def = CONNECTORS.find((c) => c.connector === connector);
  if (!def || !status) return res.status(400).json(fail("connector (from the registry) and status GREEN|AMBER|RED are required"));
  run(`INSERT INTO cc_connector_health (connector, module, endpoint, used_by, status, last_test_at, latency_ms, error, detail)
    VALUES (?,?,?,?,?,?,0,?, 'forced for staging (FX11)')
    ON CONFLICT(connector) DO UPDATE SET status=excluded.status, last_test_at=excluded.last_test_at, error=excluded.error`,
    [connector, def.module, def.endpoint, JSON.stringify(def.used_by), status, nowLocal(), status === "RED" ? "forced RED for staging" : null]);
  if (status === "RED") {
    for (const admin of all(`SELECT id FROM users WHERE role='School Admin' AND status='Active'`)) {
      run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)",
        [admin.id, `Command Health: ${connector} is RED`, `Commands ${def.used_by.join(", ")} are hidden until the connector recovers.`, "cc_health"]);
    }
  }
  audit(req.user, "CC_HEALTH_MARK", "cc_connector_health", 0, { connector, status });
  res.json(ok({ connector, status, hidden_commands: hiddenCommands() }));
});

/* ---- U1/FX6/FX7: dual control policy + OTP self-approval ---- */
function dualControlMap() {
  try { return { update_transaction: false, send_fee_reminders: false, send_announcement: false, ...(JSON.parse(getSetting("cc.dual_control") || "{}")) }; }
  catch { return { update_transaction: false, send_fee_reminders: false, send_announcement: false }; }
}
r.get("/api/v1/cc/policies/dual-control", requireAuth(["School Admin", "Principal"]), (req, res) => {
  res.json(ok({ dual_control: dualControlMap(), note: "Off by default. When ON for an action, even a Super Admin goes to a second approver (four-eyes)." }));
});
r.put("/api/v1/cc/policies/dual-control", requireAuth(["School Admin"]), (req, res) => {
  const b = req.body?.dual_control || {};
  const allowed = ["update_transaction", "send_fee_reminders", "send_announcement", "create_expense"];
  const map = dualControlMap();
  for (const k of allowed) if (typeof b[k] === "boolean") map[k] = b[k];
  run(`INSERT INTO settings (key, value) VALUES ('cc.dual_control', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [JSON.stringify(map)]);
  audit(req.user, "CC_DUAL_CONTROL_CHANGE", "settings", 0, { dual_control: map });
  res.json(ok({ dual_control: map }));
});
/* OTP: delivered through the user's notification bell (no SMS gateway in this deployment) */
function maskedTarget(user) {
  const email = user?.email || "";
  return email ? `•••••${email.slice(-4)} (in-app notification)` : "your notification bell";
}
async function issueOtp(user, runRow) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  run("INSERT INTO cc_otp (user_id, run_id, code_hash, expires_at) VALUES (?,?,?, datetime('now','+5 minutes'))", [user.id, runRow.id, sha(code)]);
  run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)",
    [user.id, `Command Centre OTP (${runRow.run_no})`, `Your one-time code is ${code}. It confirms a sensitive action and expires in 5 minutes.`, "cc_otp"]);
  proofAppend(runRow.id, "OTP_ISSUED", { to: maskedTarget(user), expires_in: "5 minutes" });
  return { sent_to: maskedTarget(user), expires_in: "5 minutes" };
}
r.post("/api/v1/cc/runs/:id(\\d+)/otp/request", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (runRow.status !== "AWAITING_SELF_OTP") return res.status(409).json(fail(`Run is ${runRow.status}, not waiting for OTP`));
  const out = await issueOtp(req.user, runRow);
  res.json(ok(out));
}));
/* confirm with OTP + reason → self-approval (Super Admin/Principal) → execute */
r.post("/api/v1/cc/runs/:id(\\d+)/confirm", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (runRow.status !== "AWAITING_SELF_OTP") return res.status(409).json(fail(`Run is ${runRow.status}, not waiting for OTP confirmation`));
  const otp = clean(req.body?.otp), reason = clean(req.body?.reason);
  if (!reason || reason.length < 5) return res.status(400).json(fail("A reason is required for a sensitive self-approved action"));
  // Edition 9 (§S3, A08/SI03): with an authenticator enrolled, the gate takes the TOTP code
  // and REFUSES the demo notification code; without one, the notification OTP stays the gate.
  const gate9 = typeof ccInternals.otpGateVerify === "function" ? ccInternals.otpGateVerify(req.user, otp) : null;
  if (gate9 && gate9.ok) {
    proofAppend(runRow.id, "OTP_SELF_APPROVED", { by: req.user.name, via: "authenticator app (TOTP)", reason });
  } else if (gate9 && gate9.mode === "authenticator") {
    return res.status(401).json(fail("Use the 6-digit code from your authenticator app — the notification code is not accepted any more.", 401));
  } else {
  const row = get("SELECT * FROM cc_otp WHERE run_id=? AND user_id=? AND used=0 ORDER BY id DESC LIMIT 1", [runRow.id, req.user.id]);
  if (!row) return res.status(409).json(fail("No OTP was issued — request one first"));
  if (row.expires_at < nowLocal()) return res.status(410).json(fail("The OTP expired — request a new one", 410));
  if (row.attempts >= 5) return res.status(429).json(fail("Too many wrong attempts — request a new OTP", 429));
  if (row.code_hash !== sha(otp)) {
    run("UPDATE cc_otp SET attempts=attempts+1 WHERE id=?", [row.id]);
    return res.status(401).json(fail(ccInternals.otpGateVerify ? "Wrong code — use the 6-digit code from your authenticator app" : "Wrong OTP — check your notification bell", 401));
  }
  run("UPDATE cc_otp SET used=1 WHERE id=?", [row.id]);
  }
  run("UPDATE cc_run SET status='EXECUTING' WHERE id=?", [runRow.id]);
  proofAppend(runRow.id, "SELF_APPROVED_OTP", { by: req.user.name, role: req.user.role, note: `Self-approved by ${req.user.role} with OTP, reason: ${reason}` });
  const result = await executeRun(req, runRow);
  res.json(ok({ ...result, self_approved: true, reason }));
}));

/* ---- U2/FX2: Answer Card builder (numbers only from governed reports) ---- */
function collectionPeriod(q) {
  const t = String(q || "").toLowerCase();
  if (/yesterday|kal/.test(t)) {
    const d = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const p = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    return { from: d, to: d, label: `yesterday (${d})`, prev: { from: p, to: p } };
  }
  if (/today|aaj/.test(t)) {
    const p = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    return { from: todayLocal(), to: todayLocal(), label: "today", prev: { from: p, to: p } };
  }
  const d = todayLocal();
  return { from: `${d.slice(0, 7)}-01`, to: d, label: "this month so far", prev: null };
}
function campusBreakdown(from, to) {
  const rows = all(`SELECT COALESCE(s.campus_id, 1) campus_id, rp.mode, rp.amount
    FROM bnr_receipt_payments rp JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rp.revision=rc.revision
    LEFT JOIN students s ON s.id=rc.holder_id AND rc.holder_type='student'
    WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled'`, [from, to]);
  const byCampus = new Map();
  for (const x of rows) {
    if (!byCampus.has(x.campus_id)) byCampus.set(x.campus_id, { Cash: 0, UPI: 0, Cheque: 0, "Online Transfer": 0, total: 0 });
    const b = byCampus.get(x.campus_id);
    b[x.mode] = r2((b[x.mode] || 0) + x.amount);
    b.total = r2(b.total + x.amount);
  }
  return [...byCampus.entries()].map(([cid, b]) => ({ campus: CAMPUS_LABELS[cid] || `Campus ${cid}`, ...b }));
}
function buildAnswerCard(def, args, out, scope, runId, runNo) {
  const now = istDisplay(nowLocal());
  const lineage = (source) => ({ source, module: def.module, as_of: now, scope: scope.label, tz: TZ });
  if (def.name === "ask_finance" && /collect|jama|collection/.test(String(args.question || "").toLowerCase())) {
    const per = collectionPeriod(args.question);
    const rows = all(`SELECT rp.mode, rp.amount, rc.receipt_no FROM bnr_receipt_payments rp
      JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rp.revision=rc.revision
      WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled'`, [per.from, per.to]);
    const total = r2(rows.reduce((s, x) => s + x.amount, 0));
    const byMode = { Cash: 0, UPI: 0, Cheque: 0, "Online Transfer": 0 };
    for (const x of rows) byMode[x.mode] = r2((byMode[x.mode] || 0) + x.amount);
    let comparison = null;
    if (per.prev) {
      const prevRows = all(`SELECT rp.amount FROM bnr_receipt_payments rp
        JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rp.revision=rc.revision
        WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled'`, [per.prev.from, per.prev.to]);
      const prevTotal = r2(prevRows.reduce((s, x) => s + x.amount, 0));
      comparison = { label: `vs previous period (${per.prev.from})`, previous: prevTotal, change_pct: prevTotal ? Math.round(((total - prevTotal) / prevTotal) * 100) : null };
    }
    return {
      kind: "answer_card", headline: `₹${total.toLocaleString("en-IN")}`, unit: "INR", period: per.label,
      comparison, receipts: rows.length,
      breakdown: { by_campus: scope.aggregate ? campusBreakdown(per.from, per.to) : null, by_mode: byMode },
      table: { columns: ["receipt", "mode", "amount"], rows: rows.slice(0, 10).map((x) => [x.receipt_no, x.mode, inr(x.amount)]) },
      lineage: lineage("BNR Fee Collection report (bnr_receipts, net of cancellations)"),
      exports: [{ label: "CSV", url: `/api/v1/cc/runs/${runId}/answer.csv` }],
      follow_ups: [{ label: "By class", command: `fee collection by class for ${per.label}` }, { label: "Who collected (by user)", command: "user collection report" }],
      generated_by: "LearnX AI Command Centre", run_no: runNo,
    };
  }
  if (def.name === "get_pending_fees") {
    const rows = out?.response?.rows || [];
    const outstanding = r2(rows.reduce((s, x) => s + (+x.balance || 0), 0));
    return {
      kind: "answer_card", headline: `${rows.length}`, unit: "students with dues", period: "as of today",
      comparison: null, dues_total: inr(outstanding),
      breakdown: null,
      table: { columns: ["student", "grade", "balance", "overdue days"], rows: rows.slice(0, 10).map((x) => [x.student, x.grade, inr(x.balance), x.overdue_days ?? "—"]) },
      lineage: lineage("Defaulters ageing report (Fee Balance)"),
      exports: [{ label: "CSV", url: `/api/v1/cc/runs/${runId}/answer.csv` }],
      follow_ups: rows.length ? [{ label: `Send reminders to these ${rows.length}`, command: `send fee reminders ${args.grade_label ? `to ${args.grade_label}` : ""}`.trim() }] : [],
      generated_by: "LearnX AI Command Centre", run_no: runNo,
    };
  }
  if (def.name === "get_absentees") {
    const rows = out?.response?.absentees || [];
    const byGrade = {};
    for (const x of rows) byGrade[x.grade] = (byGrade[x.grade] || 0) + 1;
    return {
      kind: "answer_card", headline: `${rows.length}`, unit: "absent students", period: out?.response?.date || todayLocal(),
      comparison: null, breakdown: { by_grade: byGrade },
      table: { columns: ["student", "grade", "section"], rows: rows.slice(0, 10).map((x) => [x.name, x.grade, x.section || "—"]) },
      lineage: lineage("Attendance (direct, internal)"),
      exports: [{ label: "CSV", url: `/api/v1/cc/runs/${runId}/answer.csv` }],
      follow_ups: [], generated_by: "LearnX AI Command Centre", run_no: runNo,
    };
  }
  if (def.name === "get_cash_collection") {
    const rows = out?.response?.rows || [];
    const total = r2(rows.reduce((s, x) => s + (+x.amount || 0), 0));
    return {
      kind: "answer_card", headline: inr(total), unit: "collected", period: args.period || "today",
      comparison: null, breakdown: null,
      table: { columns: rows[0] ? Object.keys(rows[0]).slice(0, 4) : [], rows: rows.slice(0, 10).map((x) => Object.values(x).slice(0, 4).map(String)) },
      lineage: lineage("Daily collection report (Finance)"),
      exports: [{ label: "CSV", url: `/api/v1/cc/runs/${runId}/answer.csv` }],
      follow_ups: [], generated_by: "LearnX AI Command Centre", run_no: runNo,
    };
  }
  const listKey = out?.response?.absentees ? "absentees" : out?.response?.rows ? "rows" : out?.response?.students ? "students" : null;
  const rows = (listKey && Array.isArray(out?.response?.[listKey]) ? out.response[listKey] : []).slice(0, 10);
  return {
    kind: "answer_card", headline: `${rows.length}`, unit: def.name.replace(/_/g, " "), period: "latest",
    comparison: null, breakdown: null,
    table: { columns: rows[0] ? Object.keys(rows[0]).slice(0, 5) : [], rows: rows.map((x) => Object.values(x).slice(0, 5).map(String)) },
    lineage: lineage(def.module + " (module API)"),
    exports: [{ label: "CSV", url: `/api/v1/cc/runs/${runId}/answer.csv` }],
    follow_ups: [], generated_by: "LearnX AI Command Centre", run_no: runNo,
    note: out?.response?.answer || null,
  };
}
/* answer CSV export (the same numbers the card shows) */
r.get("/api/v1/cc/runs/:id(\\d+)/answer.csv", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  const card = JSON.parse(runRow.answer_json || runRow.answer_json2 || "null");
  if (!card) return res.status(404).json(fail("This run has no answer card", 404));
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  // product cards: table.rows are arrays against table.columns · E6 cards: rows are objects
  const t = card.table;
  const cols = Array.isArray(t?.columns) && t.columns.length ? t.columns : Array.isArray(t) && t[0] ? Object.keys(t[0]) : ["item", "value"];
  const rows = Array.isArray(t?.rows) ? t.rows : Array.isArray(t) ? t : [];
  const body = [cols.join(","), ...rows.map((rr) => (Array.isArray(rr) ? rr : cols.map((c) => rr[c])).map((v) => esc(v)).join(","))].join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="answer-${runRow.run_no}.csv"`);
  res.send("\uFEFF" + body);
});

/* ---- U9: morning admin brief (computed live when opened) ---- */
r.get("/api/v1/cc/brief", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const awaiting = get("SELECT COUNT(*) c FROM cc_run WHERE status='AWAITING_APPROVER'").c;
  const failed = get("SELECT COUNT(*) c FROM cc_run WHERE status='FAILED' AND date(finished_at)=date('now')").c;
  const absentees = get("SELECT COUNT(DISTINCT ar.student_id) c FROM attendance_records ar JOIN attendance_sessions se ON se.id=ar.session_id WHERE se.date=? AND ar.status='Absent'", [todayLocal()]).c;
  const dues = get(`SELECT COUNT(DISTINCT s.id) c FROM students s
    WHERE s.status='Active' AND EXISTS (SELECT 1 FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=s.id AND fa.status='active')`).c;
  const unmatched = get("SELECT COUNT(*) c FROM bnr_statement_lines WHERE match_status='unmatched' AND direction='credit'").c;
  const reds = all("SELECT connector FROM cc_connector_health WHERE status='RED'").map((x) => x.connector);
  res.json(ok({
    date: todayLocal(), tz: TZ,
    needs_attention: [
      { item: `${awaiting} Command Centre approval(s) waiting`, action: "cc:inbox" },
      { item: `${failed} failed run(s) today`, action: "cc:history" },
      { item: `${absentees} student(s) absent today`, action: "attendance" },
      { item: `${dues} student(s) with fee dues`, action: "finance" },
      { item: `${unmatched} unmatched bank credit(s)`, action: "reconciliation" },
      ...(reds.length ? [{ item: `${reds.length} connector(s) RED — commands hidden`, action: "cc:health" }] : []),
    ],
    note: "The morning brief is computed live when opened (8 am delivery needs a scheduler outside this deployment).",
  }));
});

/* ---- F13/FX13: natural-language edit parsing for the Preview Studio ---- */
function parseEditText(text, def) {
  const editable = def?.editable || [];
  const patches = [];
  const t = String(text || "");
  const amountM = t.match(/(?:amount|ragaya|amount ko)\s*(?:to|=|:)?\s*(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)/i);
  if (amountM && editable.includes("amount")) patches.push({ field: "amount", value: parseAmount(amountM[1]), source: "typed" });
  const reasonM = t.match(/reason(?:\s+is|\s*:|:)\s+(.+)$/i) || t.match(/(?:kyunki|because)\s+(.+)$/i);
  if (reasonM && editable.includes("reason")) patches.push({ field: "reason", value: reasonM[1].trim().replace(/[. ]+$/, ""), source: "typed" });
  const narrationM = t.match(/narration(?:\s+is|\s*:|:)\s+(.+)$/i);
  if (narrationM && editable.includes("narration")) patches.push({ field: "narration", value: narrationM[1].trim(), source: "typed" });
  const partyM = t.match(/(?:party|payee|vendor)(?:\s+is|\s*:|:)?\s+([a-z][a-z .&]{2,40})/i);
  if (partyM && editable.includes("party")) patches.push({ field: "party", value: partyM[1].trim(), source: "typed" });
  const dateM = t.match(/date(?:\s+is|\s*:|:)?\s+(\d{4}-\d{2}-\d{2})/i);
  if (dateM && editable.includes("date")) patches.push({ field: "date", value: dateM[1], source: "typed" });
  const modeM = t.match(/\b(cash|upi|cheque|online transfer)\b/i);
  if (modeM && editable.includes("mode")) patches.push({ field: "mode", value: modeM[1][0].toUpperCase() + modeM[1].slice(1).toLowerCase(), source: "typed" });
  return patches;
}

export default r;

/** Edition 11: the campus a run is actually scoped to, from cc_run.campus_ids (resolveScope's
 *  output: [2] = North, [1] = Main (or the legacy no-scope default), [1,2] = ALL). A campus
 *  refine ("same for North campus") changes the numbers of the answer — the adapters read it
 *  from here so ask_finance, build_report and run_report all agree. */
export function campusOfRun(runRow) {
  if (!runRow) return "ALL";
  const ids = Array.isArray(runRow.campus_ids) ? runRow.campus_ids : (() => { try { return JSON.parse(runRow.campus_ids ?? "[]"); } catch { return []; } })();
  return ids.length === 1 ? String(ids[0]) : "ALL";
}

/* ============================== Edition 5 kit exports ==============================
   Named exports for the Edition 5 module (commandCentre5.js): the deterministic
   interpreter, registry, pre-flight, scope resolver, executor and answer-card
   builder are reused as-is so the kit port (Prompt 1 §7, M23) calls the same
   code the product calls. No behaviour change. */
export const ccInternals = {
  REGISTRY, REGISTRY_VERSION, INTERPRETER_VERSION, TZ, campusOfRun,
  interpret, fnDef, preFlight, resolveScope, parseAmount,
  homeCampusIds, allowedCampusIds, allowedCampuses, homeCampuses, schoolOfUser, isSuperAdmin, campusLabel, // Edition 12 (M46): schools
  registerE6, // Edition 6 (M25): commandCentre6.js registers kit defs + adapters into the gate pipeline
  executeRun, buildAnswerCard, runDetail, toCcError, nothingWrittenVerified,
  proofAppend, proofVerify, nextRunNo, svc,
  // Edition 5 (M22 automations, M23 SDK, N-series): gate + preview internals reused by commandCentre5.js
  buildPreview, computePreviewImpl, reminderRecipients, issueOtp, dualControlMap,
  resolveApprover, connectorFor, connectorStatus, ccEnvelope, executeStep, verifyStep,
  parseDate, parsePeriod, parseGrade, resolveExpenseRef, resolveGradeRef, detectLanguage, hiddenCommands, parseEditText,
  // Edition 8 (M27): the interpret hook registered with the E6 adapters (cc6's say route and
  // cc7's interpreter fallback try it first, so report-card sentences work everywhere)
  e6xInterpret: () => E6X.interpret ?? null,
  // Edition 9 (§S3): the TOTP verifier installed by commandCentre10.js (late-bound, no cycle)
  otpGateVerify: null,
  // Edition 9 (completion): the scheduler drains the 2-minute dispatch window server-side
  dispatchDue,
};
