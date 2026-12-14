// BNR School ERP — Admissions, Students & Services (handoff Edition 1.0).
// Implements ADM-01..08, DSH-01..03, PRF-01..03, SRV-01..02 on the existing
// LearnX platform: campus-visit enquiries with follow-ups, Smart Duplicate
// Guard (W1), Convert-to-Application prefill, admission identifiers
// (PEN / Aadhaar / APAAR / SACSID — validated, masked, permissioned reveal),
// the Admit dialog backend, the Student Dashboard (every number opens the
// list), certificates with serial + QR verify, and Transport (Pickup / Drop /
// Both rates) + Store services that create charges under service fee heads.
// One canonical Student row — created only at Admit (ADM-07); enquiries and
// applications LINK to it, never copy it.
import { Router } from "express";
import { createHash } from "crypto";
import * as XLSX from "xlsx";
import { all, get, run, ok, fail, requireAuth, audit, int, getSetting } from "../lib/db.js";
import { createServiceAssignment, createAssignment, structureLines, headBalances, amountInWords,
  accountBalance, CASH_ACC, BANK_ACCS, feeBalanceRows } from "./bnrFinance.js"; // transport/store charges + structure application post through the fee engine; v2: exam clearance, 80C, workspaces

const r = Router();
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const clean = (v) => String(v ?? "").trim();
const todayLocal = () => new Date().toISOString().slice(0, 10);
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const pad = (n, w = 4) => String(n).padStart(w, "0");
const AY2 = () => get("SELECT * FROM academic_years WHERE is_current=1") || get("SELECT * FROM academic_years ORDER BY id DESC LIMIT 1");
const AY_LABEL = () => AY2().name;

const ADMISSION_WRITE = ["School Admin", "Registrar", "Principal"];
const REVEAL_ROLES = ["School Admin", "Principal", "Registrar"]; // CNF-05 default matrix
const FIN = ["School Admin", "Principal", "Accounts"];

/* ============================ identifier validation (ADM-08) ============================ */
// Aadhaar: 12 digits + Verhoeff checksum, not starting 0/1. APAAR: 12 digits.
// PEN: 11 digits. SACSID: free alphanumeric 1-30 until CNF-01 is confirmed.
const VERHOEFF_D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const VERHOEFF_P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
function verhoeff(num) {
  const s = String(num).split("").reverse().join("");
  let c = 0;
  for (let i = 0; i < s.length; i++) c = VERHOEFF_D[c][VERHOEFF_P[(i % 8)][+s[i]]];
  return c === 0;
}
export const ID_TYPES = ["PEN", "AADHAAR", "APAAR", "SACSID"];
export function validateIdentifier(type, value) {
  const v = clean(value);
  if (!v) return "required";
  if (type === "AADHAAR") {
    if (!/^[2-9]\d{11}$/.test(v)) return "Aadhaar must be 12 digits and not start with 0 or 1";
    if (!verhoeff(v)) return "Aadhaar checksum failed — please re-check the number";
  } else if (type === "APAAR") {
    if (!/^\d{12}$/.test(v)) return "APAAR ID must be 12 digits";
  } else if (type === "PEN") {
    if (!/^\d{11}$/.test(v)) return "PEN must be 11 digits";
  } else if (type === "SACSID") {
    if (!/^[A-Za-z0-9]{1,30}$/.test(v)) return "SACSID must be 1-30 letters/digits (format pending CNF-01)";
  }
  return null;
}
export function maskIdentifier(type, value) {
  const v = clean(value);
  if (!v) return null;
  if (type === "AADHAAR" && v.length >= 4) return `XXXX XXXX ${v.slice(-4)}`;
  if (v.length <= 4) return `XXXX${v.slice(-2)}`;
  return `${"X".repeat(Math.max(0, v.length - 4))}${v.slice(-4)}`;
}

/* ============================ schema (idempotent, additive) ============================ */
function ensureColumn(table, col, def) {
  try {
    if (!all(`PRAGMA table_info(${table})`).some((c) => c.name === col)) run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  } catch (e) { console.warn(`[bnr] alter ${table}.${col}:`, e.message); }
}
try {
  run(`CREATE TABLE IF NOT EXISTS bnr_enquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    enquiry_no TEXT UNIQUE, student_name TEXT NOT NULL, family_name TEXT, guardian_phone TEXT NOT NULL,
    grade_id INTEGER, current_school TEXT, enquiry_date TEXT NOT NULL, visit_at TEXT,
    source TEXT, counsellor TEXT, status TEXT DEFAULT 'New', remarks TEXT, next_followup_on TEXT,
    close_reason TEXT, converted_application_id INTEGER, created_by TEXT, created_at TEXT, updated_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS bnr_enquiry_followups (
    id INTEGER PRIMARY KEY AUTOINCREMENT, enquiry_id INTEGER NOT NULL, at TEXT, note TEXT,
    outcome TEXT, next_followup_on TEXT, user_id INTEGER, user_name TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS bnr_identifiers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, holder_type TEXT NOT NULL, holder_id INTEGER NOT NULL,
    type TEXT NOT NULL, value TEXT NOT NULL, value_hash TEXT NOT NULL, last4 TEXT, verified INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')))`);
  try { run("CREATE UNIQUE INDEX IF NOT EXISTS ux_bnr_id ON bnr_identifiers(type, value_hash)"); } catch { }
  // one canonical Student: additive link/type columns only (ADM-07, DSH-01)
  ensureColumn("students", "student_type", "TEXT DEFAULT 'NEW'");
  ensureColumn("students", "leaving_date", "TEXT");
  ensureColumn("students", "application_id", "INTEGER");
  ensureColumn("admissions", "enquiry_id", "INTEGER");
  // D3/G17 — seat matrix per SECTION: optional capacity column on the existing
  // sections table. Seeded once (only where NULL, never over an admin value) to
  // the next clean multiple of 10 above the current strength + 5 seats margin,
  // so no section starts "full" but near-full sections show real availability.
  ensureColumn("sections", "capacity", "INTEGER");
  try {
    run(`UPDATE sections SET capacity = (
          SELECT CEIL((COUNT(*) + 5) / 10.0) * 10 FROM students st
          WHERE st.section_id = sections.id AND st.status = 'Active')
        WHERE capacity IS NULL`);
  } catch (e) { console.warn("[bnr-adm] section capacity seed:", e.message); }
  run(`CREATE TABLE IF NOT EXISTS bnr_certificates (
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, serial_no TEXT UNIQUE, student_id INTEGER NOT NULL,
    merge_json TEXT, issued_by TEXT, issued_at TEXT, verify_token TEXT UNIQUE, status TEXT DEFAULT 'Issued')`);
  run(`CREATE TABLE IF NOT EXISTS bnr_transport_routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, stops_json TEXT NOT NULL,
    active INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS bnr_transport_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, route_id INTEGER NOT NULL,
    stop TEXT, mode TEXT NOT NULL, start_month TEXT, fee_amount REAL, status TEXT DEFAULT 'Assigned',
    created_at TEXT DEFAULT (datetime('now')))`);
  ensureColumn("bnr_transport_assignments", "stop_month", "TEXT"); // G08/M7: mid-year stop prorates the charge;
  run(`CREATE TABLE IF NOT EXISTS bnr_store_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT NOT NULL, size TEXT,
    price REAL NOT NULL DEFAULT 0, active INTEGER DEFAULT 1)`);
  run(`CREATE TABLE IF NOT EXISTS bnr_store_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, item_id INTEGER NOT NULL, qty INTEGER DEFAULT 1,
    fee_amount REAL, issue_status TEXT DEFAULT 'Pending', issued_at TEXT, created_at TEXT DEFAULT (datetime('now')))`);
} catch (e) { console.warn("[bnr-adm] boot:", e.message); }

/* ============================ settings (identifier rules, fees) ============================ */
export function bnrSettings() {
  const raw = getSetting("bnr.settings");
  let s = {};
  try { s = raw ? JSON.parse(raw) : {}; } catch { }
  return {
    application_fee: s.application_fee ?? 500, // A3 default ₹500
    receipt_prefix: s.receipt_prefix || "BNR",
    identifier_rules: {
      PEN: { required_at: s.identifier_rules?.PEN?.required_at || "admission" },
      AADHAAR: { required_at: s.identifier_rules?.AADHAAR?.required_at || "optional" },
      APAAR: { required_at: s.identifier_rules?.APAAR?.required_at || "optional" },
      SACSID: { required_at: s.identifier_rules?.SACSID?.required_at || "optional" },
    },
    utr_length: s.utr_length ?? 12,
  };
}
r.get("/api/bnr/settings", requireAuth(), (req, res) => res.json(ok({ settings: bnrSettings(), id_types: ID_TYPES })));
r.put("/api/bnr/settings", requireAuth(["School Admin"]), (req, res) => {
  const b = req.body || {};
  const cur = bnrSettings();
  const next = {
    application_fee: b.application_fee !== undefined ? r2(b.application_fee) : cur.application_fee,
    receipt_prefix: b.receipt_prefix || cur.receipt_prefix,
    identifier_rules: { ...cur.identifier_rules, ...(b.identifier_rules || {}) },
    utr_length: b.utr_length || cur.utr_length,
  };
  run("INSERT INTO settings (key, value) VALUES ('bnr.settings', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify(next)]);
  audit(req.user, "UPDATE", "bnr_settings", "settings", next);
  res.json(ok({ settings: next }));
});

/* ============================ Smart Duplicate Guard (ADM-07, W1) ============================ */
const normName = (s) => clean(s).toLowerCase().replace(/[^a-z]/g, "");
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function nameSimilarity(a, b) {
  const x = normName(a), y = normName(b);
  if (!x || !y) return 0;
  const d = levenshtein(x, y);
  return Math.max(0, 1 - d / Math.max(x.length, y.length));
}
const normPhone = (p) => clean(p).replace(/\D/g, "").slice(-10);
export function findDuplicates({ phone, name, dob, grade_id }) {
  const ph = normPhone(phone), nm = normName(name);
  const out = [];
  const push = (rec, type) => {
    let score = 0; const reasons = [];
    if (ph && normPhone(rec.phone) === ph && ph.length === 10) { score += 55; reasons.push("same guardian phone"); }
    const sim = nameSimilarity(nm, rec.name);
    if (sim >= 0.82) { score += Math.round(sim * 35); reasons.push(`name ${Math.round(sim * 100)}% similar`); }
    else if (sim >= 0.6) { score += Math.round(sim * 18); reasons.push(`name ${Math.round(sim * 100)}% similar`); }
    if (dob && rec.dob && dob === String(rec.dob).slice(0, 10)) { score += 10; reasons.push("same date of birth"); }
    if (grade_id && rec.grade_id && +grade_id === +rec.grade_id) { score += 5; reasons.push("same grade"); }
    if (score >= 50) out.push({ record_type: type, id: rec.id, name: rec.name, phone: rec.phone, grade: rec.grade, status: rec.status, score, reasons });
  };
  for (const e of all("SELECT e.*, g.name grade FROM bnr_enquiries e LEFT JOIN grades g ON g.id=e.grade_id")) {
    if (e.status === "Closed-Lost") continue;
    push({ id: e.id, name: e.student_name, phone: e.guardian_phone, dob: null, grade_id: e.grade_id, grade: e.grade, status: `Enquiry ${e.status}` }, "enquiry");
  }
  for (const a of all("SELECT a.*, g.name grade FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id WHERE a.stage NOT IN ('Enrolment','Rejected')")) {
    push({ id: a.id, name: a.student_name, phone: a.guardian_phone, dob: a.dob, grade_id: a.grade_applied_id, grade: a.grade, status: `Application ${a.stage}` }, "applicant");
  }
  for (const s of all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, s.dob, s.grade_id, s.status, g.name grade, gu.phone
      FROM students s LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.status='Active'`)) {
    push({ id: s.id, name: s.name, phone: s.phone, dob: s.dob, grade_id: s.grade_id, grade: s.grade, status: "Student" }, "student");
  }
  const seen = new Set();
  return out.sort((a, b) => b.score - a.score).filter((x) => (seen.has(`${x.record_type}:${x.id}`) ? false : (seen.add(`${x.record_type}:${x.id}`), true))).slice(0, 6);
}
r.post("/api/bnr/duplicates/check", requireAuth(), (req, res) => {
  const b = req.body || {};
  if (!clean(b.phone) && !clean(b.name)) return res.status(400).json(fail("Phone or name is required"));
  res.json(ok({ candidates: findDuplicates(b) }));
});

/* ============================ enquiries (ADM-01, ADM-02) ============================ */
const ENQ_STATUSES = ["New", "Follow-up", "Visit Scheduled", "Visited", "Converted", "Closed-Lost"];
function nextEnquiryNo() {
  let max = 0;
  for (const row of all("SELECT enquiry_no FROM bnr_enquiries")) {
    const n = parseInt(String(row.enquiry_no || "").split("-").pop(), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  for (let i = max + 1; i < max + 500; i++) {
    const cand = `ENQ-${pad(i)}`;
    if (!get("SELECT 1 FROM bnr_enquiries WHERE enquiry_no=?", [cand])) return cand;
  }
  return `ENQ-${Date.now()}`;
}
const enquiryRow = (e) => ({
  ...e,
  grade: e.grade_id ? get("SELECT name FROM grades WHERE id=?", [e.grade_id])?.name || null : null,
  followups: get("SELECT COUNT(*) c FROM bnr_enquiry_followups WHERE enquiry_id=?", [e.id]).c,
});
r.get("/api/bnr/enquiries", requireAuth(), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  const limit = Math.min(100, int(req.query.limit, 50)); // seeded history stays on page 1 (A1)
  let where = "1=1", params = [];
  if (req.query.q) { const s = `%${req.query.q}%`; where += " AND (e.student_name LIKE ? OR e.family_name LIKE ? OR e.guardian_phone LIKE ? OR e.enquiry_no LIKE ? OR e.current_school LIKE ?)"; params.push(s, s, s, s, s); }
  if (req.query.status) { where += " AND e.status=?"; params.push(req.query.status); }
  // "kg" = every KG grade — the KG Campus Visits card opens this list pre-filtered (ADM-02)
  if (req.query.grade_id === "kg") { where += " AND e.grade_id IN (SELECT id FROM grades WHERE name LIKE 'KG%')"; }
  else if (req.query.grade_id) { where += " AND e.grade_id=?"; params.push(+req.query.grade_id); }
  if (req.query.source) { where += " AND e.source=?"; params.push(req.query.source); }
  if (req.query.from) { where += " AND e.enquiry_date>=?"; params.push(req.query.from); }
  if (req.query.to) { where += " AND e.enquiry_date<=?"; params.push(req.query.to); }
  const total = get(`SELECT COUNT(*) c FROM bnr_enquiries e WHERE ${where}`, params).c;
  const rows = all(`SELECT e.* FROM bnr_enquiries e WHERE ${where} ORDER BY e.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]).map(enquiryRow);
  const counts = Object.fromEntries(ENQ_STATUSES.map((s) => [s, get("SELECT COUNT(*) c FROM bnr_enquiries WHERE status=?", [s]).c]));
  res.json(ok({ enquiries: rows, total, page, limit, counts, statuses: ENQ_STATUSES }));
});
r.get("/api/bnr/enquiries/:id", requireAuth(), (req, res) => {
  const e = get("SELECT * FROM bnr_enquiries WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Enquiry not found", 404));
  const followups = all("SELECT * FROM bnr_enquiry_followups WHERE enquiry_id=? ORDER BY id DESC", [e.id]);
  res.json(ok({ enquiry: enquiryRow(e), followups }));
});
r.post("/api/bnr/enquiries", requireAuth(), (req, res) => {
  const b = req.body || {};
  const student_name = clean(b.student_name), family_name = clean(b.family_name), guardian_phone = clean(b.guardian_phone);
  if (!student_name) return res.status(400).json(fail("Student name is required"));
  if (!family_name) return res.status(400).json(fail("Family name is required"));
  if (!/^\d{10}$/.test(normPhone(guardian_phone))) return res.status(400).json(fail("Parent/guardian phone must be 10 digits (6-9 start for India)"));
  if (!b.grade_id) return res.status(400).json(fail("Grade interested is required"));
  // Duplicate Guard runs on every enquiry save (ADM-07)
  const dupes = findDuplicates({ phone: guardian_phone, name: student_name, dob: b.dob, grade_id: b.grade_id });
  if (dupes.length && !b.force) return res.json(ok({ duplicates: dupes, created: false }));
  if (dupes.length && b.force && !clean(b.duplicate_reason)) return res.status(400).json(fail("A reason is required when creating a new record despite duplicate matches"));
  const no = nextEnquiryNo();
  const id = run(`INSERT INTO bnr_enquiries (enquiry_no, student_name, family_name, guardian_phone, grade_id, current_school,
      enquiry_date, visit_at, source, counsellor, status, remarks, next_followup_on, created_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))`,
    [no, student_name, family_name, guardian_phone, +b.grade_id, clean(b.current_school) || null,
      clean(b.enquiry_date) || todayLocal(), clean(b.visit_at) || null, clean(b.source) || "Campus Visit",
      clean(b.counsellor) || null, "New", clean(b.remarks) || null, clean(b.next_followup_on) || null,
      req.user?.name || "System"]).lastInsertRowid;
  if (b.force && dupes.length) {
    run("INSERT INTO bnr_enquiry_followups (enquiry_id, at, note, outcome, user_id, user_name) VALUES (?,?,?,?,?,?)",
      [id, nowLocal(), `Created new record despite duplicate matches: ${clean(b.duplicate_reason)}`, "Duplicate override", req.user?.id, req.user?.name]);
  }
  audit(req.user, "CREATE", "bnr_enquiry", id, { enquiry_no: no, duplicates_overridden: dupes.length });
  res.json(ok({ enquiry: enquiryRow(get("SELECT * FROM bnr_enquiries WHERE id=?", [id])), created: true }));
});
r.patch("/api/bnr/enquiries/:id", requireAuth(), (req, res) => {
  const e = get("SELECT * FROM bnr_enquiries WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Enquiry not found", 404));
  const b = req.body || {};
  const to = clean(b.status);
  if (to) {
    if (!ENQ_STATUSES.includes(to)) return res.status(400).json(fail(`Invalid status. Use: ${ENQ_STATUSES.join(", ")}`));
    if (to === "Converted") return res.status(400).json(fail("Converted is set only through Convert to Application"));
    if (to === "Closed-Lost" && !clean(b.close_reason)) return res.status(400).json(fail("A close reason is required for Closed-Lost"));
    if (e.status === "Converted") return res.status(400).json(fail("A converted enquiry cannot change status"));
  }
  const f = ["student_name", "family_name", "guardian_phone", "current_school", "visit_at", "source", "counsellor", "remarks", "next_followup_on"];
  const sets = [], params = [];
  for (const k of f) if (b[k] !== undefined) { sets.push(`${k}=?`); params.push(clean(b[k]) || null); }
  if (b.grade_id !== undefined) { sets.push("grade_id=?"); params.push(+b.grade_id); }
  if (to) { sets.push("status=?"); params.push(to); }
  if (clean(b.close_reason)) { sets.push("close_reason=?"); params.push(clean(b.close_reason)); }
  if (sets.length) { sets.push("updated_at=datetime('now')"); run(`UPDATE bnr_enquiries SET ${sets.join(", ")} WHERE id=?`, [...params, e.id]); }
  audit(req.user, "UPDATE", "bnr_enquiry", e.id, { status: to || e.status });
  res.json(ok({ enquiry: enquiryRow(get("SELECT * FROM bnr_enquiries WHERE id=?", [e.id])) }));
});
r.post("/api/bnr/enquiries/:id/followups", requireAuth(), (req, res) => {
  const e = get("SELECT * FROM bnr_enquiries WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Enquiry not found", 404));
  const b = req.body || {};
  if (!clean(b.note)) return res.status(400).json(fail("A follow-up note is required"));
  run("INSERT INTO bnr_enquiry_followups (enquiry_id, at, note, outcome, next_followup_on, user_id, user_name) VALUES (?,?,?,?,?,?,?)",
    [e.id, nowLocal(), clean(b.note), clean(b.outcome) || null, clean(b.next_followup_on) || null, req.user?.id, req.user?.name]);
  const status = clean(b.visit_at) ? "Visit Scheduled" : e.status === "New" ? "Follow-up" : e.status;
  run("UPDATE bnr_enquiries SET status=?, next_followup_on=COALESCE(?, next_followup_on), updated_at=datetime('now') WHERE id=?",
    [status, clean(b.next_followup_on) || null, e.id]);
  res.json(ok({ enquiry: enquiryRow(get("SELECT * FROM bnr_enquiries WHERE id=?", [e.id])) }));
});
/* R3 #5 — Enquiry assistant (ADVISORY ONLY): suggests the next follow-up date and
   a call script from the enquiry's own data, and scores conversion likelihood with
   stated factors. No protected attributes are used. The AI never posts or sends. */
r.get("/api/bnr/enquiries/:id/assistant", requireAuth(), (req, res) => {
  const e = get("SELECT * FROM bnr_enquiries WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Enquiry not found", 404));
  const followups = all("SELECT * FROM bnr_enquiry_followups WHERE enquiry_id=? ORDER BY at DESC", [e.id]);
  const today = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
  const addDays = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return iso(d); };
  // next follow-up: driven by status + the visit date + the last logged follow-up
  let suggested = addDays(2), rationale = "New enquiry — call within two days while interest is high.";
  if (/overdue/i.test(e.status || "")) { suggested = iso(today); rationale = "Follow-up is overdue — call today."; }
  else if (e.status === "Visit Scheduled") { suggested = addDays(1); rationale = "Visit scheduled — confirm the slot one day before."; }
  else if (e.status === "Visited") { suggested = addDays(1); rationale = "Visit done — send the application/fee link the next day."; }
  else if (followups.length >= 2) { suggested = addDays(3); rationale = "Third+ contact — space the calls three days apart to avoid pressuring the family."; }
  else if (e.status === "Follow-up") { suggested = addDays(2); rationale = "Active follow-up — keep the two-day cadence."; }
  // conversion likelihood: stated factors only (status, visit, follow-ups, source, recency)
  const factors = [];
  let score = 25;
  factors.push({ factor: "Status", note: e.status || "New", points: 0 });
  if (e.status === "Visited") { score += 30; factors.push({ factor: "Campus visit done", note: "Visited families convert far more often", points: 30 }); }
  else if (e.status === "Visit Scheduled") { score += 20; factors.push({ factor: "Visit scheduled", note: "A booked visit is a strong intent signal", points: 20 }); }
  if (followups.length) { const pts = Math.min(15, followups.length * 5); score += pts; factors.push({ factor: `${followups.length} follow-up(s) logged`, note: "Engaged families", points: pts }); }
  if (/walk-?in|referral/i.test(e.source || "")) { const pts = /referral/i.test(e.source) ? 10 : 6; score += pts; factors.push({ factor: `Source: ${e.source}`, note: "Referrals and walk-ins convert better than cold leads", points: pts }); }
  const ageDays = e.enquiry_date ? Math.max(0, Math.round((today - new Date(e.enquiry_date)) / 86400000)) : 0;
  if (ageDays <= 7) { score += 10; factors.push({ factor: `Enquiry is ${ageDays} day(s) old`, note: "Fresh interest", points: 10 }); }
  else if (ageDays > 30) { score -= 10; factors.push({ factor: `Enquiry is ${ageDays} days old`, note: "Stale — needs a re-engagement call", points: -10 }); }
  score = Math.max(5, Math.min(95, score));
  const grade = get("SELECT name FROM grades WHERE id=?", [e.grade_id]);
  const callScript = [
    `Greeting: "Good morning ${clean(e.family_name) || "Mr/Ms"}, this is the ${getSetting("school.name") || "school"} admissions desk."`,
    `Child: "I'm calling about ${e.student_name}${grade ? ` — joining ${grade.name}` : ""}."`,
    e.current_school ? `Current school: "How has the experience been at ${e.current_school} so far?"` : "Ask which school the child currently attends, if not noted.",
    e.visit_at ? `Visit: "Your campus visit is booked for ${String(e.visit_at).slice(0, 16).replace("T", " ")} — shall I confirm the slot?"` : "Visit: offer a campus visit slot this week (morning slots convert best).",
    `Next step: agree the next follow-up date (${suggested}) and note it in the log.`,
    e.remarks ? `Notes from last time: "${String(e.remarks).slice(0, 120)}" — open with whatever the family mentioned.` : "Capture what matters most to the family (transport, fees, academics) in the remarks.",
  ];
  audit(req.user, "AI_ASSIST", "bnr_enquiry", e.id, { feature: "enquiry-assistant", advisory: true });
  res.json(ok({
    suggested_next_followup: suggested, rationale,
    likelihood: { score, band: score >= 70 ? "High" : score >= 40 ? "Medium" : "Low", factors },
    call_script: callScript,
    guardrail: "Advisory only — the assistant drafts and explains; a human confirms every action. No protected attributes are used as factors.",
  }));
});
// Convert (ADM-03, ADM-04): returns the prefilled application draft for the 7-step wizard.
r.post("/api/bnr/enquiries/:id/convert", requireAuth(ADMISSION_WRITE), (req, res) => {
  const e = get("SELECT * FROM bnr_enquiries WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Enquiry not found", 404));
  if (e.status === "Converted") return res.status(409).json(fail("This enquiry is already converted", 409));
  const dupes = findDuplicates({ phone: e.guardian_phone, name: e.student_name, grade_id: e.grade_id });
  res.json(ok({
    enquiry: enquiryRow(e),
    draft: {
      enquiry_id: e.id, prefilled_from: e.enquiry_no,
      student_name: e.student_name, family_name: e.family_name,
      guardian_name: `${clean(e.family_name) || "Family"} (guardian)`.replace(" (guardian)", "") || e.student_name,
      guardian_phone: e.guardian_phone, grade_applied_id: e.grade_id,
      old_school: { name: clean(e.current_school) || "", address: "", previous_class: "" },
      remarks: e.remarks, source: `Converted from ${e.enquiry_no}`,
    },
    duplicates: dupes,
  }));
});

/* ============================ identifiers (ADM-08) ============================ */
export function saveIdentifiers(holderType, holderId, ids, actor) {
  const saved = [], errors = [];
  for (const type of ID_TYPES) {
    const v = clean(ids?.[type]);
    if (!v) continue;
    const err = validateIdentifier(type, v);
    if (err) { errors.push(`${type}: ${err}`); continue; }
    const hash = sha256(`${type}:${v}`);
    const dupe = get("SELECT * FROM bnr_identifiers WHERE type=? AND value_hash=?", [type, hash]);
    if (dupe && !(dupe.holder_type === holderType && +dupe.holder_id === +holderId)) {
      errors.push(`${type}: already on record ${dupe.holder_type} #${dupe.holder_id} — unique per school`);
      continue;
    }
    run(`INSERT INTO bnr_identifiers (holder_type, holder_id, type, value, value_hash, last4) VALUES (?,?,?,?,?,?)
      ON CONFLICT(type, value_hash) DO UPDATE SET holder_type=excluded.holder_type, holder_id=excluded.holder_id`,
      [holderType, holderId, type, v, hash, v.slice(-4)]);
    saved.push(type);
  }
  if (actor && saved.length) audit(actor, "SAVE_IDS", `${holderType}_identifiers`, holderId, { types: saved });
  return { saved, errors };
}
export function identifiersFor(holderType, holderId, reveal, user) {
  const rows = all("SELECT * FROM bnr_identifiers WHERE holder_type=? AND holder_id=?", [holderType, holderId]);
  const canReveal = reveal && user && REVEAL_ROLES.includes(user.role);
  const out = {};
  for (const row of rows) {
    if (canReveal) {
      if (reveal) audit(user, "REVEAL_ID", "bnr_identifiers", row.id, { type: row.type }); // reveal is audited
      out[row.type] = { value: row.value, masked: false };
    } else out[row.type] = { value: maskIdentifier(row.type, row.value), masked: true };
  }
  return out;
}
r.get("/api/bnr/holders/:type/:id/identifiers", requireAuth(), (req, res) => {
  const ids = identifiersFor(req.params.type, req.params.id, req.query.reveal === "1", req.user);
  res.json(ok({ identifiers: ids, can_reveal: REVEAL_ROLES.includes(req.user?.role) }));
});

/* ============================ Admit (ADM-08, WF-03) ============================ */
// D3/G17 — the seat matrix the Admit step checks: grade intake quota (this
// cycle's seats, same math as Admission Settings › Capacity) + physical
// capacity per section (NULL capacity = uncapped, strength still shown).
export function seatMatrixFor(gradeId, ay) {
  const ayId = ay?.id || (get("SELECT id FROM academic_years WHERE is_current=1") || {}).id;
  const quota = ayId ? get("SELECT * FROM grade_quotas WHERE grade_id=? AND academic_year_id=?", [gradeId, ayId]) : null;
  const quotaEnrolled = gradeId
    ? (get("SELECT COUNT(*) c FROM admissions WHERE grade_applied_id=? AND stage='Enrolment'", [gradeId]) || { c: 0 }).c
    : 0;
  const rows = gradeId
    ? all(`SELECT s.id, s.name, s.capacity,
             (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') strength
           FROM sections s WHERE s.grade_id=? ORDER BY s.id`, [gradeId])
    : [];
  return {
    quota: quota ? {
      total_seats: quota.total_seats, intake_open: !!quota.intake_open,
      enrolled: quotaEnrolled, vacant: Math.max(0, quota.total_seats - quotaEnrolled),
    } : null,
    sections: rows.map((s) => ({
      id: s.id, name: s.name, capacity: s.capacity, strength: s.strength,
      seats_left: s.capacity == null ? null : Math.max(0, s.capacity - s.strength),
    })),
  };
}
function nextAdmissionNo() {
  const y = new Date().getFullYear();
  const like = `BNR/ADM/${y}/%`;
  let max = 0;
  for (const row of all("SELECT admission_no FROM students WHERE admission_no LIKE ?", [like])) {
    const n = parseInt(String(row.admission_no || "").split("/").pop(), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  for (let i = max + 1; i < max + 500; i++) {
    const cand = `BNR/ADM/${y}/${pad(i)}`;
    if (!get("SELECT 1 FROM students WHERE admission_no=?", [cand])) return cand;
  }
  return `BNR/ADM/${y}/${Date.now()}`;
}
r.get("/api/bnr/applications/:id/admit-preview", requireAuth(ADMISSION_WRITE), (req, res) => {
  const a = get("SELECT a.*, g.name grade_name FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id WHERE a.id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  const ay = get("SELECT * FROM academic_years WHERE is_current=1") || get("SELECT * FROM academic_years ORDER BY id DESC LIMIT 1");
  // sections carry the live seat position (D3) so the Admit dialog shows availability
  const seat = seatMatrixFor(a.grade_applied_id, ay);
  const sections = all("SELECT id, name FROM sections WHERE grade_id=? ORDER BY id", [a.grade_applied_id])
    .map((s) => {
      const live = (seat.sections || []).find((x) => x.id === s.id);
      return { ...s, capacity: live?.capacity ?? null, strength: live?.strength ?? null, seats_left: live?.seats_left ?? null };
    });
  const ids = identifiersFor("application", a.id, false, req.user);
  const structures = all(`SELECT fs.id, fs.name, fs.term, COALESCE(SUM(fsh.amount),0) total FROM fee_structures fs
    LEFT JOIN fee_structure_heads fsh ON fsh.structure_id=fs.id WHERE fs.grade_id=? GROUP BY fs.id ORDER BY fs.id`, [a.grade_applied_id]);
  res.json(ok({
    application: a, sections, identifiers: ids, next_admission_no: nextAdmissionNo(),
    fee_structure_preview: structures, structure_total: r2(structures.reduce((s, x) => s + x.total, 0)),
    ay, seat_matrix: seatMatrixFor(a.grade_applied_id, ay),
  }));
});
// Shared by the Enrolment & Section Allotment desk (enrolDesk.js): runs the exact
// same Admit flow (seat matrix, identifiers, fee carry-over) without HTTP.
export function admitApplication(appId, body, user) {
  const out = { status: 200, body: null };
  const res = { status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
  admitHandler({ params: { id: appId }, body: body || {}, user }, res);
  return out;
}
r.post("/api/bnr/applications/:id/admit", requireAuth(ADMISSION_WRITE), (req, res) => admitHandler(req, res));
function admitHandler(req, res) {
  const a = get("SELECT * FROM admissions WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  if (a.stage === "Enrolment") return res.status(409).json(fail("This application is already admitted", 409));
  const b = req.body || {};
  const ay = get("SELECT * FROM academic_years WHERE is_current=1") || get("SELECT * FROM academic_years ORDER BY id DESC LIMIT 1");
  const section = b.section_id ? get("SELECT * FROM sections WHERE id=? AND grade_id=?", [+b.section_id, a.grade_applied_id]) : get("SELECT * FROM sections WHERE grade_id=? ORDER BY id LIMIT 1", [a.grade_applied_id]);
  if (!section) return res.status(400).json(fail("A valid section for the applied grade is required"));
  // D3/G17 — Seat Matrix check: grade intake quota AND physical section capacity.
  // Both are hard 409s with actionable messages (the existing Proposals/approvals
  // flow is not a seat override — raise seats in Admission Settings › Capacity).
  const seat = seatMatrixFor(a.grade_applied_id, ay);
  const gname = a.grade_name || get("SELECT name FROM grades WHERE id=?", [a.grade_applied_id])?.name || "this grade";
  if (seat.quota && !seat.quota.intake_open)
    return res.status(409).json(fail(`Intake for ${gname} is closed (Admission Settings › Capacity) — reopen it before admitting`, 409));
  if (seat.quota && seat.quota.vacant <= 0)
    return res.status(409).json(fail(`${gname} is full — ${seat.quota.enrolled}/${seat.quota.total_seats} intake seats taken. Raise the quota or waitlist this application`, 409));
  const secSeat = seat.sections.find((x) => x.id === section.id);
  if (secSeat && secSeat.capacity != null && secSeat.seats_left <= 0) {
    const alt = seat.sections.filter((x) => x.capacity == null || x.seats_left > 0).map((x) => x.name).join(", ") || "none — raise a section capacity";
    return res.status(409).json(fail(`Section ${section.name} is full (${secSeat.strength}/${secSeat.capacity}). Seats left: ${alt}`, 409));
  }
  const admNo = clean(b.admission_no) || nextAdmissionNo();
  if (get("SELECT 1 FROM students WHERE admission_no=?", [admNo])) return res.status(409).json(fail(`Admission number ${admNo} is already in use`, 409));
  const admDate = clean(b.admission_date) || todayLocal();
  // identifier rules: required-at-admission must be present (application holder or payload)
  const rules = bnrSettings().identifier_rules;
  const merged = { ...rawIdentifiers("application", a.id), ...(b.identifiers || {}) };
  for (const t of ID_TYPES) {
    if (rules[t]?.required_at === "admission" && !clean(merged[t])) return res.status(400).json(fail(`${t} is required at admission (Admission Settings › Identifiers)`));
  }
  const names = clean(a.student_name).split(" ");
  const gid = run("INSERT INTO guardians (full_name, relation, phone, email) VALUES (?,?,?,?)",
    [a.guardian_name, "Father", a.guardian_phone, a.guardian_email]).lastInsertRowid;
  const rollBase = get("SELECT COALESCE(MAX(roll_no),0) m FROM students WHERE section_id=?", [section.id]).m;
  const sid = run(`INSERT INTO students (admission_no, first_name, last_name, gender, dob, grade_id, section_id, roll_no,
      admission_date, status, campus_id, guardian_id, student_type, application_id)
    VALUES (?,?,?,?,?,?,?,?,?,'Active',1,?,?,?)`,
    [admNo, names[0], names.slice(1).join(" ") || null, a.gender, a.dob, a.grade_applied_id, section.id, rollBase + 1,
      admDate, gid, "NEW", a.id]).lastInsertRowid;
  run("UPDATE admissions SET stage='Enrolment', updated_at=datetime('now'), stale_days=0 WHERE id=?", [a.id]);
  run("INSERT INTO admission_stage_history (admission_id, from_stage, to_stage, changed_by, note) VALUES (?,?,?,?,?)",
    [a.id, a.stage, "Enrolment", req.user.id, `Admitted via BNR Admit — student ${admNo}`]);
  // identifiers carry over application → student (same person, one canonical record)
  if (b.identifiers && Object.keys(b.identifiers).length) saveIdentifiers("student", sid, b.identifiers, req.user);
  for (const row of all("SELECT type, value FROM bnr_identifiers WHERE holder_type='application' AND holder_id=?", [a.id])) {
    run("UPDATE bnr_identifiers SET holder_type='student', holder_id=? WHERE type=? AND holder_id=? AND holder_type='application'",
      [sid, row.type, a.id]);
  }
  // link the enquiry closed-loop
  if (a.enquiry_id) run("UPDATE bnr_enquiries SET status='Converted', converted_application_id=?, updated_at=datetime('now') WHERE id=?", [a.id, a.enquiry_id]);
  // carry the applicant's fee account to the student — same account, no re-entry (ADM-06)
  run("UPDATE bnr_fee_assignments SET holder_type='student', holder_id=? WHERE holder_type='application' AND holder_id=?", [sid, a.id]);
  // apply the grade's fee structure (terms with due dates) unless suppressed
  let structureApplied = 0;
  if (b.apply_structure !== false) {
    try {
      for (const l of structureLines(a.grade_applied_id)) {
        createAssignment("student", sid, l.head_id, l.amount, l.due_date, "STRUCTURE", `${l.term} structure at Admit`, req.user);
        structureApplied++;
      }
    } catch (e) { console.warn("[bnr] structure at admit:", e.message); }
  }
  audit(req.user, "ADMIT", "admission", a.id, { student_id: sid, admission_no: admNo, section: section.name, structureApplied });
  res.json(ok({ student_id: Number(sid), admission_no: admNo, section: section.name, stage: "Enrolment", structure_applied: structureApplied }));
}

/* B10 (v3 P2) — Quick Admit: a short walk-in form (name, DOB, grade, guardian
   phone, optional fee structure) that creates the canonical student immediately
   with status "Profile incomplete" and a checklist to finish the 7 steps later.
   The Duplicate Guard and the Seat Matrix both apply (BT1). */
ensureColumn("students", "profile_status", "TEXT DEFAULT 'complete'");
r.post("/api/bnr/students/quick-admit", requireAuth(["School Admin", "Principal", "Registrar", "Admission Officer"]), (req, res) => {
  const b = req.body || {};
  const studentName = clean(b.student_name);
  const familyName = clean(b.family_name);
  const phone = clean(b.guardian_phone);
  if (!studentName) return res.status(400).json(fail("Student name is required"));
  if (!/^[6-9]\d{9}$/.test(phone.replace(/\D/g, "").slice(-10))) return res.status(400).json(fail("Guardian phone must be 10 digits starting 6–9"));
  if (!b.grade_id) return res.status(400).json(fail("Grade is required"));
  const grade = get("SELECT * FROM grades WHERE id=?", [+b.grade_id]);
  if (!grade) return res.status(404).json(fail("Grade not found", 404));
  // Duplicate Guard (same engine as enquiry/convert) — force needs a reason
  const dupes = findDuplicates({ phone, name: studentName, dob: b.dob, grade_id: +b.grade_id });
  if (dupes.length && !b.force) return res.json(ok({ duplicates: dupes, created: false }));
  if (dupes.length && b.force && !clean(b.duplicate_reason)) return res.status(400).json(fail("A reason is required when creating a new record despite duplicate matches"));
  // Seat Matrix: first section of the grade with a free seat
  const sections = all("SELECT * FROM sections WHERE grade_id=? ORDER BY id", [+b.grade_id]);
  if (!sections.length) return res.status(400).json(fail("This grade has no sections configured"));
  let section = null;
  for (const s of sections) {
    const seat = get("SELECT (SELECT COUNT(*) FROM students WHERE section_id=? AND status='Active') used, s.capacity cap FROM sections s WHERE s.id=?", [s.id, s.id]);
    if (!seat || seat.cap == null || seat.used < seat.cap) { section = s; break; }
  }
  if (!section) return res.status(409).json(fail(`All sections of ${grade.name} are full — raise a capacity first (Seat Matrix)`, 409));
  const admNo = nextAdmissionNo();
  if (get("SELECT 1 FROM students WHERE admission_no=?", [admNo])) return res.status(409).json(fail(`Admission number ${admNo} is already in use`, 409));
  const gid = run("INSERT INTO guardians (full_name, relation, phone) VALUES (?,?,?)",
    [familyName || `${studentName.split(" ")[0]} family`, "Guardian", phone]).lastInsertRowid;
  const names = studentName.split(" ");
  const rollBase = get("SELECT COALESCE(MAX(roll_no),0) m FROM students WHERE section_id=?", [section.id]).m;
  const sid = run(`INSERT INTO students (admission_no, first_name, last_name, dob, grade_id, section_id, roll_no,
      admission_date, status, campus_id, guardian_id, student_type, profile_status)
    VALUES (?,?,?,?,?,?,?,?,'Active',1,?,'NEW','incomplete')`,
    [admNo, names[0], names.slice(1).join(" ") || null, clean(b.dob) || null, +b.grade_id, section.id, rollBase + 1,
      todayLocal(), gid]).lastInsertRowid;
  // optional fee structure up front — the student can pay fees immediately (BT1)
  let structureApplied = 0;
  if (b.apply_structure !== false) {
    try {
      for (const l of structureLines(+b.grade_id)) {
        createAssignment("student", sid, l.head_id, l.amount, l.due_date, "STRUCTURE", `${l.term} structure at Quick Admit (B10)`, req.user);
        structureApplied++;
      }
    } catch (e) { console.warn("[bnr] structure at quick admit:", e.message); }
  }
  const checklist = [
    { step: "Student details", done: true, note: "Name and DOB captured on the quick form" },
    { step: "Family & guardian details", done: false, note: "Guardian phone captured; full details pending" },
    { step: "Address", done: false, note: "Not captured yet" },
    { step: "Previous school", done: false, note: "Not captured yet" },
    { step: "Medical", done: false, note: "Not captured yet" },
    { step: "Fees", done: structureApplied > 0, note: structureApplied ? `${structureApplied} structure line(s) applied` : "No fee structure applied yet" },
    { step: "Documents", done: false, note: "No documents received yet" },
    { step: "Identifiers (PEN / Aadhaar / APAAR / SACSID)", done: false, note: "Not captured yet" },
  ];
  audit(req.user, "QUICK_ADMIT", "student", Number(sid), {
    admission_no: admNo, grade: grade.name, section: section.name, phone,
    forced: !!b.force, force_reason: clean(b.duplicate_reason) || null, structureApplied,
  });
  res.json(ok({
    student: get("SELECT id, admission_no, first_name, last_name, status, profile_status FROM students WHERE id=?", [sid]),
    section: section.name, grade: grade.name, structure_applied: structureApplied,
    checklist, profile_status: "incomplete",
    note: "Created with status Profile incomplete — the checklist drives completion of the 7 steps; fees are collectable now.",
  }));
});

/* ============================ student dashboard (DSH-01..03) ============================ */
const DSH_DEFINITIONS = {
  total: "Active students in the selected academic year = New + Existing.",
  existing: "Active student enrolled in an earlier academic year and continuing in the selected AY.",
  new: "Student whose first enrolment academic year = the selected AY.",
  dropouts: "Status changed to Withdrawn, Left or TC Issued with leaving date inside the selected AY.",
};
/* PRF-02 — student list export: the full filtered list (same filters as the
   directory) as CSV or Excel, honouring the column chooser. PDF is the print
   path in the UI. Aadhaar and other identifiers are never included. */
const STUDENT_EXPORT_COLUMNS = {
  student_code: "st.admission_no", name: "st.first_name||' '||COALESCE(st.last_name,'')", grade: "g.name",
  section: "s.name", roll_no: "st.roll_no", guardian: "gu.full_name", guardian_phone: "gu.phone",
  status: "st.status", admission_date: "st.admission_date", dob: "st.dob",
};
r.get("/api/bnr/students/export", requireAuth(), (req, res) => {
  const search = `%${req.query.q || ""}%`;
  let where = "st.status != 'Deleted'", params = [];
  if (req.query.status) { where += " AND st.status=?"; params.push(String(req.query.status)); }
  if (req.query.grade_id) { where += " AND st.grade_id=?"; params.push(+req.query.grade_id); }
  if (req.query.board_id) { where += " AND g.board_id=?"; params.push(+req.query.board_id); }
  if (req.query.section_id) { where += " AND st.section_id=?"; params.push(+req.query.section_id); }
  if (req.query.q) {
    where += ` AND (st.first_name LIKE ? OR st.last_name LIKE ? OR st.admission_no LIKE ? OR (st.first_name || ' ' || COALESCE(st.last_name, '')) LIKE ?)`;
    params.push(search, search, search, search);
  }
  const wanted = String(req.query.columns || "").split(",").map((c) => c.trim()).filter((c) => STUDENT_EXPORT_COLUMNS[c]);
  const cols = wanted.length ? wanted : Object.keys(STUDENT_EXPORT_COLUMNS);
  const rows = all(`SELECT ${cols.map((c) => `${STUDENT_EXPORT_COLUMNS[c]} AS ${c}`).join(", ")}
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN guardians gu ON gu.id=st.guardian_id
    WHERE ${where} ORDER BY st.grade_id, st.section_id, st.roll_no LIMIT 5000`, params);
  const stamp = new Date().toISOString().slice(0, 10);
  if (String(req.query.format || "csv") === "json") return res.json(ok({ columns: cols, rows, filters: { q: req.query.q || "", status: req.query.status || "", grade_id: req.query.grade_id || "", section_id: req.query.section_id || "" } }));
  if (String(req.query.format || "csv") === "xlsx") {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows, { header: cols });
    XLSX.utils.book_append_sheet(wb, ws, "Students");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="student-list-${stamp}.xlsx"`);
    return res.send(buf);
  }
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [cols.join(","), ...rows.map((row) => cols.map((c) => esc(row[c])).join(","))].join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="student-list-${stamp}.csv"`);
  res.send(csv);
});
r.get("/api/bnr/students/dashboard", requireAuth(), (req, res) => {
  const ay = get("SELECT * FROM academic_years WHERE id=?", [+req.query.academic_year_id || 0]) || get("SELECT * FROM academic_years WHERE is_current=1") || get("SELECT * FROM academic_years ORDER BY id DESC LIMIT 1");
  const ayStart = String(ay?.start_date || "2026-06-01").slice(0, 10);
  const ayEnd = String(ay?.end_date || "2027-03-31").slice(0, 10);
  const q = (extra) => get(`SELECT COUNT(*) c FROM students s WHERE ${extra}`).c;
  const total = q("s.status='Active'");
  const existing = q(`s.status='Active' AND date(s.admission_date) < '${ayStart}'`);
  const fresh = q(`s.status='Active' AND date(s.admission_date) BETWEEN '${ayStart}' AND '${ayEnd}'`);
  const dropouts = q(`s.status IN ('Transferred','Withdrawn','TC Issued')`);
  const grades = all("SELECT id, name FROM grades ORDER BY order_no").map((g) => {
    const sections = all("SELECT id, name FROM sections WHERE grade_id=? ORDER BY id", [g.id]).map((sec) => {
      const sq = (extra) => get(`SELECT COUNT(*) c FROM students s WHERE s.section_id=? AND ${extra}`, [sec.id]).c;
      return { section_id: sec.id, section: sec.name, total: sq("s.status='Active'"), new: sq(`s.status='Active' AND date(s.admission_date) BETWEEN '${ayStart}' AND '${ayEnd}'`), dropout: sq("s.status IN ('Transferred','Withdrawn','TC Issued')") };
    });
    const gq = (extra) => get(`SELECT COUNT(*) c FROM students s WHERE s.grade_id=? AND ${extra}`, [g.id]).c;
    return { grade_id: g.id, grade: g.name, sections, total: gq("s.status='Active'"), new: gq(`s.status='Active' AND date(s.admission_date) BETWEEN '${ayStart}' AND '${ayEnd}'`), dropout: gq("s.status IN ('Transferred','Withdrawn','TC Issued')") };
  });
  res.json(ok({
    academic_year: ay, counts: { total, existing, new: fresh, dropouts },
    grades, definitions: DSH_DEFINITIONS,
    filter_tokens: { academic_year_id: ay?.id },
  }));
});

/* ============================ student admission data (PRF-01) ============================ */
r.get("/api/bnr/students/:id/admission", requireAuth(), (req, res) => {
  const s = get(`SELECT s.*, g.name grade, sec.name section, gu.full_name guardian, gu.relation, gu.phone, gu.email guardian_email
    FROM students s LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
    LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.id=?`, [req.params.id]);
  if (!s) return res.status(404).json(fail("Student not found", 404));
  const application = s.application_id ? get("SELECT * FROM admissions WHERE id=?", [s.application_id]) : null;
  const enquiry = application?.enquiry_id ? get("SELECT * FROM bnr_enquiries WHERE id=?", [application.enquiry_id]) : null;
  const identifiers = identifiersFor("student", s.id, req.query.reveal === "1", req.user);
  res.json(ok({ student: s, application, enquiry, identifiers, can_reveal: REVEAL_ROLES.includes(req.user?.role) }));
});

/* ============================ certificates (PRF-03, W10) ============================ */
const CERT_TEMPLATES = [
  { type: "STUDY", title: "Study Certificate", prefix: "SC", fields: ["student_name", "admission_no", "class", "academic_year", "admission_date", "leaving_date", "father_name", "mother_name", "dob"] },
  { type: "BONAFIDE", title: "Bonafide Certificate", prefix: "BF", fields: ["student_name", "admission_no", "class", "academic_year"] },
  { type: "TC", title: "Transfer Certificate", prefix: "TC", fields: ["student_name", "admission_no", "class", "academic_year", "admission_date", "leaving_date"] },
];
function nextCertNo(prefix) {
  const y = new Date().getFullYear();
  const like = `${prefix}/${y}/%`;
  let max = 0;
  for (const row of all("SELECT serial_no FROM bnr_certificates WHERE serial_no LIKE ?", [like])) {
    const n = parseInt(String(row.serial_no || "").split("/").pop(), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  for (let i = max + 1; i < max + 500; i++) {
    const cand = `${prefix}/${y}/${pad(i)}`;
    if (!get("SELECT 1 FROM bnr_certificates WHERE serial_no=?", [cand])) return cand;
  }
  return `${prefix}/${y}/${Date.now()}`;
}
r.get("/api/bnr/certificates/templates", requireAuth(), (req, res) => res.json(ok({ templates: CERT_TEMPLATES })));
r.get("/api/bnr/certificates", requireAuth(), (req, res) => {
  let where = "1=1", params = [];
  if (req.query.type) { where += " AND c.type=?"; params.push(req.query.type); }
  if (req.query.q) { const s = `%${req.query.q}%`; where += " AND (c.serial_no LIKE ? OR st.first_name||' '||COALESCE(st.last_name,'') LIKE ?)"; params.push(s, s); }
  const rows = all(`SELECT c.*, st.first_name||' '||COALESCE(st.last_name,'') student, st.admission_no, g.name grade, sec.name section
    FROM bnr_certificates c JOIN students st ON st.id=c.student_id LEFT JOIN grades g ON g.id=st.grade_id
    LEFT JOIN sections sec ON sec.id=st.section_id WHERE ${where} ORDER BY c.id DESC LIMIT 200`, params);
  res.json(ok({ certificates: rows }));
});
r.post("/api/bnr/certificates", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const b = req.body || {};
  const tpl = CERT_TEMPLATES.find((t) => t.type === clean(b.type)?.toUpperCase());
  if (!tpl) return res.status(400).json(fail(`Certificate type must be one of ${CERT_TEMPLATES.map((t) => t.type).join(", ")}`));
  const s = get(`SELECT s.*, g.name grade, sec.name section, gu.full_name guardian FROM students s
    LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
    LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.id=?`, [+b.student_id]);
  if (!s) return res.status(404).json(fail("Student not found", 404));
  /* A21/G10: no-dues clearance before TC — fees, transport and store dues must be
     settled, or a Principal/School-Admin override with a logged reason is required. */
  if (tpl.type === "TC") {
    const nd = noDuesFor(s.id);
    if (nd && !nd.clear) {
      const overrideReason = clean(b.override_reason);
      const mayOverride = ["School Admin", "Principal"].includes(req.user.role);
      if (!(mayOverride && overrideReason.length >= 10)) {
        return res.status(409).json(fail(`No-dues check failed — ₹${nd.total_outstanding} outstanding (${nd.items.map((x) => x.head).join(", ")}). Clear the dues or send a Principal override with a reason (min 10 characters).`, 409));
      }
      audit(req.user, "TC_OVERRIDE", "bnr_certificate", s.id, { reason: overrideReason, outstanding: nd.total_outstanding });
    }
  }
  const ay = get("SELECT * FROM academic_years WHERE is_current=1");
  const merge = {
    student_name: `${s.first_name} ${s.last_name || ""}`.trim(),
    admission_no: s.admission_no, class: `${s.grade || ""}${s.section ? `-${s.section}` : ""}`,
    academic_year: ay?.name || "2026-27", admission_date: s.admission_date, leaving_date: s.leaving_date || "",
    father_name: s.guardian || "", mother_name: "", dob: s.dob, ...(b.merge || {}),
  };
  const serial = nextCertNo(tpl.prefix);
  const token = sha256(`bnr-cert:${serial}`).slice(0, 24);
  const id = run("INSERT INTO bnr_certificates (type, serial_no, student_id, merge_json, issued_by, issued_at, verify_token) VALUES (?,?,?,?,?,?,?)",
    [tpl.type, serial, s.id, JSON.stringify(merge), req.user?.name || "System", nowLocal(), token]).lastInsertRowid;
  audit(req.user, "ISSUE", "bnr_certificate", id, { serial_no: serial, type: tpl.type });
  res.json(ok({ certificate: get("SELECT * FROM bnr_certificates WHERE id=?", [id]) }));
});
/* ============================ G09 · tuition-fee certificate (Income Tax 80C) ============================ */
r.get("/api/bnr/certificates/80c", requireAuth(), (req, res) => {
  const st = get(`SELECT s.*, g.name grade, sec.name section FROM students s
    LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id WHERE s.id=?`, [+req.query.student_id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  // financial year: "2026-27" or "2026-27" style, or explicit from/to
  let from, to, fyLabel = clean(req.query.fy);
  if (fyLabel) {
    const y1 = parseInt(fyLabel.slice(0, 4), 10);
    from = `${y1}-04-01`; to = `${y1 + 1}-03-31`;
  } else { const now = new Date(); const y = now.getFullYear(); const m = now.getMonth() + 1; const y1 = m >= 4 ? y : y - 1; from = `${y1}-04-01`; to = `${y1 + 1}-03-31`; fyLabel = `${y1}-${String(y1 + 1).slice(2)}`; }
  const tui = get("SELECT id, name FROM fee_heads WHERE code='TUI'");
  if (!tui) return res.status(500).json(fail("Tuition fee head is not configured"));
  const paid = r2(get(`SELECT COALESCE(SUM(l.amount),0) s FROM bnr_receipt_lines l
    JOIN bnr_receipts rc ON rc.id=l.receipt_id AND rc.status!='cancelled' AND l.revision=rc.revision
    WHERE rc.holder_type='student' AND rc.holder_id=? AND l.fee_head_id=? AND rc.receipt_date BETWEEN ? AND ?`,
    [st.id, tui.id, from, to]).s);
  const refunded = r2(get(`SELECT COALESCE(SUM(amount),0) s FROM bnr_refunds WHERE holder_type='student' AND holder_id=? AND fee_head_id=? AND status='paid'`,
    [st.id, tui.id]).s);
  const net = r2(paid - refunded);
  if (req.query.print === "1" || clean(req.query.format) === "pdf") {
    const html = docShell80C(st, tui, fyLabel, from, to, paid, refunded, net);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.send(html);
  }
  res.json(ok({
    student: { id: st.id, name: `${st.first_name} ${st.last_name || ""}`.trim(), admission_no: st.admission_no, class: `${st.grade || ""}${st.section ? "-" + st.section : ""}` },
    financial_year: fyLabel, from, to, head: tui.name, paid, refunded, net, words: amountInWords(net),
    note: "Tuition fee only — transport and other heads are excluded by design (G09).",
  }));
});
r.get("/api/bnr/certificates/:id", requireAuth(), (req, res) => {
  const c = get("SELECT * FROM bnr_certificates WHERE id=?", [req.params.id]);
  if (!c) return res.status(404).json(fail("Certificate not found", 404));
  res.json(ok({ certificate: c, template: CERT_TEMPLATES.find((t) => t.type === c.type) }));
});
// public verification (W5) — masked facts only
r.get("/api/bnr/certificates/verify/:token", (req, res) => {
  const c = get("SELECT c.*, st.first_name||' '||COALESCE(st.last_name,'') student FROM bnr_certificates c JOIN students st ON st.id=c.student_id WHERE c.verify_token=?", [req.params.token]);
  if (!c) return res.status(404).json(fail("Invalid verification code", 404));
  const merge = JSON.parse(c.merge_json || "{}");
  res.json(ok({
    valid: c.status === "Issued", status: c.status === "Issued" ? "VALID" : "REVOKED",
    serial_no: c.serial_no, type: c.type, issued_at: c.issued_at,
    student: merge.student_name ? `${merge.student_name.split(" ")[0]} ${merge.student_name.split(" ").slice(-1)[0]}` : null,
    class: merge.class, academic_year: merge.academic_year,
  }));
});

/* ============================ transport (SRV-01, FEE-06) ============================ */
const TRANSPORT_MODES = ["Pickup Only", "Drop Only", "Both"];
r.get("/api/bnr/transport/routes", requireAuth(), (req, res) => {
  const routes = all("SELECT * FROM bnr_transport_routes ORDER BY name").map((x) => ({ ...x, stops: JSON.parse(x.stops_json || "[]") }));
  res.json(ok({ routes, modes: TRANSPORT_MODES }));
});
r.post("/api/bnr/transport/routes", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const name = clean(b.name);
  const stops = Array.isArray(b.stops) ? b.stops : [];
  if (!name) return res.status(400).json(fail("Route name is required"));
  if (!stops.length) return res.status(400).json(fail("At least one stop with Pickup / Drop / Both rates is required"));
  for (const s of stops) {
    for (const k of ["pickup", "drop", "both"]) if (!(Number(s[k]) >= 0)) return res.status(400).json(fail(`Stop "${s.name}" needs a ${k} rate`));
  }
  const id = run("INSERT INTO bnr_transport_routes (name, stops_json) VALUES (?,?)", [name, JSON.stringify(stops)]).lastInsertRowid;
  audit(req.user, "CREATE", "bnr_transport_route", id, { name });
  res.json(ok({ route: { ...get("SELECT * FROM bnr_transport_routes WHERE id=?", [id]), stops } }));
});
r.get("/api/bnr/transport/assignments", requireAuth(), (req, res) => {
  const where = req.query.student_id ? "WHERE t.student_id=?" : "";
  const params = req.query.student_id ? [+req.query.student_id] : [];
  const rows = all(`SELECT t.*, rt.name route_name, st.first_name||' '||COALESCE(st.last_name,'') student, st.admission_no
    FROM bnr_transport_assignments t JOIN bnr_transport_routes rt ON rt.id=t.route_id
    JOIN students st ON st.id=t.student_id ${where} ORDER BY t.id DESC`, params);
  res.json(ok({ assignments: rows }));
});
// assignment creates the charge under the Transport Fee head (SRV-01) — the fee
// engine picks it up as a SERVICE-sourced bnr_fee_assignment.
r.post("/api/bnr/transport/assign", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const route = get("SELECT * FROM bnr_transport_routes WHERE id=?", [+b.route_id]);
  if (!route) return res.status(404).json(fail("Route not found", 404));
  const stops = JSON.parse(route.stops_json || "[]");
  const stop = stops.find((s) => s.name === clean(b.stop)) || stops[0];
  const mode = clean(b.mode);
  if (!TRANSPORT_MODES.includes(mode)) return res.status(400).json(fail(`Mode must be one of ${TRANSPORT_MODES.join(", ")}`));
  const student = get("SELECT * FROM students WHERE id=?", [+b.student_id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  if (get("SELECT 1 FROM bnr_transport_assignments WHERE student_id=? AND status='Assigned'", [student.id])) {
    return res.status(409).json(fail("This student already has an active transport assignment", 409));
  }
  const feeAmount = mode === "Pickup Only" ? stop.pickup : mode === "Drop Only" ? stop.drop : stop.both;
  /* G08/M7 — mid-year start charges from the start month only: the stop rate is the
     annual (AY) rate, so a start month after the AY begins is prorated by the
     remaining months of the academic year. No start month (or an AY-start month)
     charges the full rate. */
  const ay = get("SELECT * FROM academic_years WHERE is_current=1") || get("SELECT * FROM academic_years ORDER BY id DESC LIMIT 1");
  const monthIndex = (ym) => { const [y, m] = String(ym).split("-").map(Number); return y * 12 + (m - 1); };
  const ayStart = ay ? monthIndex(String(ay.start_date).slice(0, 7)) : null;
  const ayEnd = ay ? monthIndex(String(ay.end_date).slice(0, 7)) : null;
  const ayMonths = ayStart !== null && ayEnd !== null ? Math.max(1, ayEnd - ayStart + 1) : 12;
  const startMonth = clean(b.start_month) || null;
  let charged = feeAmount, monthsCharged = ayMonths, prorated = false;
  if (startMonth && ayStart !== null && monthIndex(startMonth) > ayStart) {
    monthsCharged = Math.max(1, ayEnd - monthIndex(startMonth) + 1);
    charged = r2((feeAmount * monthsCharged) / ayMonths);
    prorated = true;
  }
  const id = run(`INSERT INTO bnr_transport_assignments (student_id, route_id, stop, mode, start_month, fee_amount) VALUES (?,?,?,?,?,?)`,
    [student.id, route.id, stop.name, mode, startMonth, charged]).lastInsertRowid;
  createServiceAssignment("student", student.id, "TRN", charged, "SERVICE",
    `Transport ${mode} — ${route.name} (${stop.name})${prorated ? ` · ${monthsCharged}/${ayMonths} months from ${startMonth} (G08)` : ""}`, req.user);
  audit(req.user, "ASSIGN", "bnr_transport", id, { student: student.admission_no, route: route.name, mode, full_rate: feeAmount, charged, months_charged: monthsCharged, ay_months: ayMonths });
  res.json(ok({ assignment: { ...get("SELECT * FROM bnr_transport_assignments WHERE id=?", [id]), full_rate: feeAmount, months_charged: monthsCharged, ay_months: ayMonths, prorated } }));
});
/* G08/M7 — stop transport mid-year: the charge is prorated to the months actually
   used (start month → stop month) and the fee assignment is reduced by the unused
   part, credited on the student's fee ledger. A reason is required. */
r.post("/api/bnr/transport/assignments/:id(\\d+)/stop", requireAuth(FIN), (req, res) => {
  const t = get("SELECT * FROM bnr_transport_assignments WHERE id=?", [+req.params.id]);
  if (!t) return res.status(404).json(fail("Transport assignment not found", 404));
  if (t.status !== "Assigned") return res.status(400).json(fail(`Assignment is already ${t.status}`));
  const reason = clean(req.body?.reason);
  if (!reason) return res.status(400).json(fail("A stop reason is required"));
  const stopMonth = clean(req.body?.stop_month) || todayLocal().slice(0, 7);
  const ay = get("SELECT * FROM academic_years WHERE is_current=1") || get("SELECT * FROM academic_years ORDER BY id DESC LIMIT 1");
  const monthIndex = (ym) => { const [y, m] = String(ym).split("-").map(Number); return y * 12 + (m - 1); };
  const ayStart = monthIndex(String(ay.start_date).slice(0, 7)), ayEnd = monthIndex(String(ay.end_date).slice(0, 7));
  const ayMonths = Math.max(1, ayEnd - ayStart + 1);
  const from = t.start_month ? Math.max(ayStart, monthIndex(t.start_month)) : ayStart;
  if (monthIndex(stopMonth) < from) return res.status(400).json(fail("Stop month is before the start month"));
  const monthsUsed = Math.max(1, monthIndex(stopMonth) - from + 1);
  const route = get("SELECT * FROM bnr_transport_routes WHERE id=?", [t.route_id]);
  const stops = JSON.parse(route?.stops_json || "[]");
  const stopObj = stops.find((s) => s.name === t.stop) || stops[0] || {};
  const fullRate = t.mode === "Pickup Only" ? stopObj.pickup : t.mode === "Drop Only" ? stopObj.drop : stopObj.both;
  const newCharge = r2((fullRate * monthsUsed) / ayMonths);
  const credit = r2((t.fee_amount || 0) - newCharge);
  run("UPDATE bnr_transport_assignments SET status='Stopped', stop_month=?, fee_amount=? WHERE id=?", [stopMonth, newCharge, t.id]);
  if (credit > 0.01) {
    const fa = get(`SELECT fa.* FROM bnr_fee_assignments fa JOIN fee_heads fh ON fh.id=fa.fee_head_id
      WHERE fa.holder_type='student' AND fa.holder_id=? AND fh.code='TRN' AND fa.source='SERVICE' AND fa.status='active'
      ORDER BY fa.id DESC LIMIT 1`, [t.student_id]);
    if (fa) {
      run("UPDATE bnr_fee_assignments SET amount=? WHERE id=?", [r2(Math.max(0, fa.amount - credit)), fa.id]);
      run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,?,?,?,?)",
        [t.student_id, `TRN-STOP-${t.id}`, "BNR_ADJUSTMENT", 0, credit, `Transport stopped from ${stopMonth} — unused months credited (G08): ${reason}`, nowLocal()]);
    }
  }
  audit(req.user, "STOP", "bnr_transport", t.id, { student_id: t.student_id, stop_month: stopMonth, months_used: monthsUsed, new_charge: newCharge, credit, reason });
  res.json(ok({ assignment: get("SELECT * FROM bnr_transport_assignments WHERE id=?", [t.id]), months_used: monthsUsed, new_charge: newCharge, credit }));
});

/* ============================ store (SRV-01, SRV-02) ============================ */
r.get("/api/bnr/store/items", requireAuth(), (req, res) => {
  res.json(ok({ items: all("SELECT * FROM bnr_store_items WHERE active=1 ORDER BY category, name") }));
});
r.post("/api/bnr/store/items", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!clean(b.name)) return res.status(400).json(fail("Item name is required"));
  if (!["UNIFORM", "BOOKS"].includes(clean(b.category))) return res.status(400).json(fail("Category must be UNIFORM or BOOKS"));
  const id = run("INSERT INTO bnr_store_items (name, category, size, price) VALUES (?,?,?,?)",
    [clean(b.name), clean(b.category), clean(b.size) || null, r2(b.price)]).lastInsertRowid;
  res.json(ok({ item: get("SELECT * FROM bnr_store_items WHERE id=?", [id]) }));
});
r.post("/api/bnr/store/assign", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const item = get("SELECT * FROM bnr_store_items WHERE id=?", [+b.item_id]);
  if (!item) return res.status(404).json(fail("Item not found", 404));
  const student = get("SELECT * FROM students WHERE id=?", [+b.student_id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  const qty = Math.max(1, int(b.qty, 1));
  const feeAmount = r2(item.price * qty);
  const id = run("INSERT INTO bnr_store_assignments (student_id, item_id, qty, fee_amount) VALUES (?,?,?,?)",
    [student.id, item.id, qty, feeAmount]).lastInsertRowid;
  createServiceAssignment("student", student.id, item.category === "UNIFORM" ? "UNI" : "BKS", feeAmount, "SERVICE",
    `${item.name}${item.size ? ` (size ${item.size})` : ""} × ${qty}`, req.user);
  audit(req.user, "ASSIGN", "bnr_store", id, { student: student.admission_no, item: item.name, qty });
  res.json(ok({ assignment: get("SELECT * FROM bnr_store_assignments WHERE id=?", [id]) }));
});
r.get("/api/bnr/store/assignments", requireAuth(), (req, res) => {
  const where = req.query.student_id ? "WHERE a.student_id=?" : "";
  const params = req.query.student_id ? [+req.query.student_id] : [];
  const rows = all(`SELECT a.*, it.name item_name, it.category, it.size,
      st.first_name||' '||COALESCE(st.last_name,'') student, st.admission_no
    FROM bnr_store_assignments a
    JOIN bnr_store_items it ON it.id=a.item_id
    JOIN students st ON st.id=a.student_id ${where} ORDER BY a.id DESC`, params);
  res.json(ok({ assignments: rows }));
});
r.post("/api/bnr/store/assignments/:id/issue", requireAuth(FIN), (req, res) => {
  const a = get("SELECT * FROM bnr_store_assignments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assignment not found", 404));
  if (a.issue_status === "Issued") return res.status(409).json(fail("Already issued", 409));
  run("UPDATE bnr_store_assignments SET issue_status='Issued', issued_at=? WHERE id=?", [nowLocal(), a.id]);
  audit(req.user, "ISSUE", "bnr_store", a.id, {});
  res.json(ok({ assignment: get("SELECT * FROM bnr_store_assignments WHERE id=?", [a.id]) }));
});
// service reports (SRV-02): route-wise students & dues, item-wise issued/pending
r.get("/api/bnr/services/report", requireAuth(), (req, res) => {
  const routeWise = all(`SELECT rt.name route, t.stop, t.mode, COUNT(*) students, SUM(t.fee_amount) charged
    FROM bnr_transport_assignments t JOIN bnr_transport_routes rt ON rt.id=t.route_id GROUP BY rt.name, t.stop, t.mode`);
  const itemWise = all(`SELECT i.name item, i.category, i.size, COUNT(a.id) assigned,
    SUM(CASE WHEN a.issue_status='Issued' THEN 1 ELSE 0 END) issued,
    SUM(CASE WHEN a.issue_status='Pending' THEN 1 ELSE 0 END) pending, SUM(a.fee_amount) charged
    FROM bnr_store_items i LEFT JOIN bnr_store_assignments a ON a.item_id=i.id GROUP BY i.id`);
  res.json(ok({ route_wise: routeWise, item_wise: itemWise }));
});

/* ============================ seed (once) ============================ */
try {
  if (!get("SELECT COUNT(*) c FROM bnr_enquiries").c) {
    const iso = (d) => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
    // [name, family, phone, grade_id, school, date, status, source, next_fu, visit]
    const SEED = [
      ["Aarav Shetty", "Shetty family", "9845012331", 7, "St. Mary's School", 3, "Visited", "Campus Visit", 1, "2026-11-07 11:00"],
      ["Isha Rao", "Rao family", "9880123451", 1, "Little Sprouts Montessori", 2, "Follow-up", "Campus Visit", 0, null],
      ["Vihaan Kulkarni", "Kulkarni family", "9740123462", 3, "—", 5, "New", "Walk-in", 2, null],
      ["Diya Menon", "Menon family", "9845567890", 5, "Greenwood Public", 7, "Visit Scheduled", "Campus Visit", 3, "2026-11-09 09:30"],
      ["Arjun Nair", "Nair family", "9900112233", 9, "—", 9, "Follow-up", "Referral", 4, null],
      ["Saanvi Gupta", "Gupta family", "9711223344", 2, "Kidzee HSR", 1, "New", "Website", 1, null],
      ["Reyansh Pillai", "Pillai family", "9822334455", 4, "National Public School", 12, "Visited", "Campus Visit", 2, "2026-11-10 14:00"],
      ["Anaya Iyer", "Iyer family", "9833445566", 6, "—", 6, "Closed-Lost", "Campus Visit", null, null],
    ];
    for (const [name, fam, ph, gid, school, dAgo, status, source, fuIn, visit] of SEED) {
      const no = nextEnquiryNo();
      const id = run(`INSERT INTO bnr_enquiries (enquiry_no, student_name, family_name, guardian_phone, grade_id, current_school,
          enquiry_date, visit_at, source, counsellor, status, next_followup_on, created_by, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))`,
        [no, name, fam, ph, gid, school === "—" ? null : school, iso(dAgo), visit, source, "Meera Krishnan (Registrar)", status,
          fuIn ? iso(-fuIn) : null, "Front Office"]).lastInsertRowid;
      if (status === "Follow-up" || status === "Visited" || status === "Visit Scheduled") {
        run("INSERT INTO bnr_enquiry_followups (enquiry_id, at, note, outcome, user_id, user_name) VALUES (?,?,?,?,?,?)",
          [id, iso(dAgo - 1) + " 10:00", status === "Visited" ? "Campus visit completed — family shown the KG wing and activity hall." : "Called the family — interested in the June session.", status === "Visited" ? "Visited" : "Follow-up", null, "Front Office"]);
      }
      if (status === "Closed-Lost") run("UPDATE bnr_enquiries SET close_reason='Chose a school closer to home' WHERE id=?", [id]);
    }
  }
  if (!get("SELECT COUNT(*) c FROM bnr_transport_routes").c) {
    const SEED = [
      ["Route 1 — Indiranagar Circle", [{ name: "Domlur", pickup: 5500, drop: 5500, both: 9000 }, { name: "Indiranagar 100ft Rd", pickup: 5000, drop: 5000, both: 8500 }]],
      ["Route 2 — Hesaraghatta Road", [{ name: "Jalahalli", pickup: 6000, drop: 6000, both: 10000 }, { name: "Mathikere", pickup: 5800, drop: 5800, both: 9500 }]],
      ["Route 3 — Whitefield", [{ name: "Marathahalli", pickup: 7000, drop: 7000, both: 11500 }, { name: "Kundalahalli", pickup: 6800, drop: 6800, both: 11000 }]],
    ];
    for (const [name, stops] of SEED) run("INSERT INTO bnr_transport_routes (name, stops_json) VALUES (?,?)", [name, JSON.stringify(stops)]);
  }
  if (!get("SELECT COUNT(*) c FROM bnr_store_items").c) {
    const SEED = [
      ["School Uniform Set (KG)", "UNIFORM", "Age 4-5", 1800], ["School Uniform Set (Primary)", "UNIFORM", "Age 6-10", 2100],
      ["School Uniform Set (Senior)", "UNIFORM", "Age 11-15", 2400], ["Sports Uniform", "UNIFORM", "One size", 900],
      ["Book Set — KG", "BOOKS", "KG", 2600], ["Book Set — Grade 1-5", "BOOKS", "Primary", 3200], ["Book Set — Grade 6-10", "BOOKS", "Senior", 4200],
    ];
    for (const [name, cat, size, price] of SEED) run("INSERT INTO bnr_store_items (name, category, size, price) VALUES (?,?,?,?)", [name, cat, size, price]);
  }
} catch (e) { console.warn("[bnr-adm] seed:", e.message); }

export function rawIdentifiers(holderType, holderId) {
  return Object.fromEntries(all("SELECT type, value FROM bnr_identifiers WHERE holder_type=? AND holder_id=?", [holderType, holderId]).map((x) => [x.type, x.value]));
}


/* ============================================================================================
   BNR handoff v2 — admissions & students gap-closure: pending documents (G18),
   exam department (W9 clearance desk A22, board export G21, 80C certificate G09,
   no-dues before TC A21/G10) and the department workspaces (§7).
   ============================================================================================ */

/* ============================ G18 · pending documents tracker ============================ */
const DOC_FIELDS = ["birth_certificate", "transfer_certificate", "photographs", "report_card"];
function pendingDocsOf(app) {
  let docs = {};
  try { docs = JSON.parse(app.documents_json || "{}"); } catch { docs = {}; }
  const missing = DOC_FIELDS.filter((k) => !docs[k]);
  return { missing, total: DOC_FIELDS.length, have: DOC_FIELDS.length - missing.length };
}
r.get("/api/bnr/pending-documents", requireAuth(), (req, res) => {
  const rows = all(`SELECT a.id, a.application_no, a.student_name, a.guardian_phone, a.stage, a.documents_json, a.created_at,
      g.name grade
    FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id
    WHERE a.stage NOT IN ('Rejected','Enrolment','Withdrawn') ORDER BY a.id DESC LIMIT 300`);
  const pending = rows.map((a) => ({ ...a, documents_json: undefined, docs: pendingDocsOf(a) })).filter((a) => a.docs.missing.length > 0);
  res.json(ok({
    pending,
    summary: { applications: pending.length, documents_missing: pending.reduce((s, x) => s + x.docs.missing.length, 0) },
    fields: DOC_FIELDS,
  }));
});
r.post("/api/bnr/pending-documents/:appId(\\d+)/remind", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const a = get("SELECT * FROM admissions WHERE id=?", [req.params.appId]);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  const d = pendingDocsOf(a);
  if (!d.missing.length) return res.status(409).json(fail("Nothing pending — all documents received", 409));
  const note = `Documents pending for ${a.student_name} (${a.application_no}): ${d.missing.join(", ")}. Collected ${d.have}/${d.total}.`;
  for (const u of all("SELECT id FROM users WHERE role IN ('Registrar','School Admin') AND status='Active'")) {
    run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)",
      [u.id, `Pending documents — ${a.student_name}`, note, "admissions", JSON.stringify({ module: "admissions", view: "application", params: { id: a.id } })]);
  }
  audit(req.user, "PENDING_DOCS_REMIND", "admissions", a.id, { missing: d.missing });
  res.json(ok({ reminded: true, note }));
});

/* ============================ W9/A22 · exam clearance desk (inform-only) ============================ */
function attendanceRateOf(studentId) {
  const s = get(`SELECT present, late, half_day, absent, total FROM student_attendance_summary
    WHERE student_id=? ORDER BY academic_year_id DESC LIMIT 1`, [studentId]);
  if (!s || !s.total) return { rate: null, days: 0 };
  const rate = Math.round(((s.present + s.late) / s.total) * 1000) / 10;
  return { rate, days: s.total };
}
function clearanceRowFor(st, session) {
  const { totals } = headBalances("student", st.id);
  const att = attendanceRateOf(st.id);
  const ov = get("SELECT * FROM bnr_exam_overrides WHERE student_id=? AND exam_session=?", [st.id, session]);
  const fee_status = totals.outstanding > 0.01 ? "Due" : "Clear";
  const attendance_flag = att.rate == null ? "No register" : att.rate < 75 ? `Below 75% line (${att.rate}%)` : `Eligible (${att.rate}%)`;
  const status = ov ? (ov.status === "promise_to_pay" ? "Promise-to-pay" : "Principal override") : fee_status;
  return {
    student_id: st.id, student: st.student, admission_no: st.admission_no, class: `${st.grade || ""}${st.section ? "-" + st.section : ""}`,
    grade_id: st.grade_id, outstanding: totals.outstanding, fee_status, attendance_rate: att.rate, attendance_days: att.days, attendance_flag,
    status, override_reason: ov?.reason || null, override_by: ov?.override_by || null,
  };
}
r.get("/api/bnr/exam/clearance", requireAuth(), (req, res) => {
  const session = clean(req.query.session) || `Session ${AY_LABEL()}`;
  const gradeId = req.query.grade_id ? +req.query.grade_id : null;
  let where = "s.status='Active'", params = [];
  if (gradeId) { where += " AND s.grade_id=?"; params.push(gradeId); }
  const students = all(`SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') student, g.name grade, sec.name section, s.grade_id
    FROM students s LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
    WHERE ${where} ORDER BY g.id, s.id LIMIT 500`, params);
  const rows = students.map((st) => clearanceRowFor(st, session));
  res.json(ok({
    session,
    rows,
    summary: {
      total: rows.length,
      clear: rows.filter((x) => x.status === "Clear").length,
      due: rows.filter((x) => x.status === "Due").length,
      promise: rows.filter((x) => x.status === "Promise-to-pay").length,
      override: rows.filter((x) => x.status === "Principal override").length,
      below_attendance_line: rows.filter((x) => x.attendance_rate != null && x.attendance_rate < 75).length,
    },
    policy: "Inform-only by default — the school decides policy; nothing automatically blocks a student from an exam (A22).",
  }));
});
r.post("/api/bnr/exam/overrides", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  const st = get("SELECT id, first_name FROM students WHERE id=?", [+b.student_id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const status = clean(b.status);
  if (!["promise_to_pay", "override"].includes(status)) return res.status(400).json(fail("Status must be promise_to_pay or override"));
  const reason = clean(b.reason);
  if (reason.length < 10) return res.status(400).json(fail("An override reason (min 10 characters) is required and is logged"));
  const session = clean(b.session) || `Session ${AY_LABEL()}`;
  run(`INSERT INTO bnr_exam_overrides (student_id, exam_session, status, reason, override_by)
    VALUES (?,?,?,?,?)
    ON CONFLICT(student_id, exam_session) DO UPDATE SET status=excluded.status, reason=excluded.reason, override_by=excluded.override_by, created_at=datetime('now')`,
    [st.id, session, status, reason, req.user?.name]);
  audit(req.user, "EXAM_OVERRIDE", "bnr_exam_overrides", st.id, { session, status, reason });
  res.json(ok({ student_id: st.id, session, status, reason }));
});

/* ============================ G21 · board registration export ============================ */
r.get("/api/bnr/exam/board-export", requireAuth(), (req, res) => {
  const gradeId = req.query.grade_id ? +req.query.grade_id : null;
  let where = "s.status='Active'", params = [];
  if (gradeId) { where += " AND s.grade_id=?"; params.push(gradeId); }
  const students = all(`SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') student, s.dob,
      g.name grade, sec.name section
    FROM students s LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
    WHERE ${where} ORDER BY g.id, s.id LIMIT 1000`, params);
  const rows = students.map((s) => {
    const ids = {};
    for (const t of ID_TYPES) {
      const row = get("SELECT value FROM bnr_identifiers WHERE holder_type='student' AND holder_id=? AND type=?", [s.id, t]);
      ids[t] = row ? (t === "AADHAAR" ? maskIdentifier("AADHAAR", row.value) : row.value) : null;
    }
    const complete = !!(ids.PEN && ids.APAAR && ids.AADHAAR);
    return { ...s, class: `${s.grade || ""}${s.section ? "-" + s.section : ""}`, pen: ids.PEN, apaar: ids.APAAR, aadhaar: ids.AADHAAR, sacsid: ids.SACSID, registration_complete: complete };
  });
  const complete = rows.filter((x) => x.registration_complete).length;
  if (clean(req.query.format) === "csv") {
    const head = ["admission_no", "student", "class", "dob", "pen", "apaar", "aadhaar_masked", "sacsid", "registration_complete"];
    const csv = [head.join(",")]
      .concat(rows.map((x) => [x.admission_no, `"${x.student}"`, x.class, x.dob || "", x.pen || "", x.apaar || "", x.aadhaar || "", x.sacsid || "", complete ? "YES" : "NO"].join(",")))
      .join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="board-registration-${gradeId || "all"}.csv"`);
    return res.send(csv);
  }
  res.json(ok({ rows, summary: { students: rows.length, complete, incomplete: rows.length - complete } }));
});

function docShell80C(st, tui, fyLabel, from, to, paid, refunded, net) {
  const school = {
    name: getSetting("school.name") || "Silver Oak High School", address: getSetting("school.address") || "",
    phone: getSetting("school.phone") || "", principal: getSetting("school.principal") || "Principal",
    affiliation: getSetting("school.affiliation_no") || "",
  };
  return `<!doctype html><html><head><meta charset="utf-8"><title>Tuition Fee Certificate — ${st.admission_no}</title>
  <style>body{font-family:'Noto Sans',Arial,sans-serif;color:#172B55;margin:0;padding:28px 34px;font-size:12.5px}
  .hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2.5px solid #172B55;padding-bottom:10px;margin-bottom:14px}
  .hd h1{font-size:17px;margin:0}.hd .sub{color:#5B6B8C;font-size:10.5px;margin-top:3px}
  h2{font-size:13.5px;text-align:center;margin:10px 0 12px;text-transform:uppercase;letter-spacing:.6px}
  table.kv{width:100%;border-collapse:collapse;margin:6px 0}table.kv td{padding:4.5px 8px;border:1px solid #D7DFED;font-size:11.5px}
  table.kv td.k{background:#F4F6FB;font-weight:700;width:16%}
  table.doc{width:100%;border-collapse:collapse;margin-top:10px}table.doc th{background:#172B55;color:#fff;padding:6px 8px;font-size:10.5px;text-align:left;text-transform:uppercase}
  table.doc td{padding:6px 8px;border:1px solid #D7DFED}.r{text-align:right}
  tr.tot td{font-weight:800;background:#F4F6FB}.words{margin:10px 0;font-style:italic;color:#3048B8;font-size:11.5px}
  .sign{display:flex;justify-content:space-between;margin-top:44px}.sign .s{width:30%;border-top:1.5px solid #172B55;padding-top:5px;font-size:10.5px;text-align:center}
  .cert{line-height:1.75;margin:8px 0 4px}</style></head><body>
  <div class="hd"><div><h1>${school.name}</h1><div class="sub">${school.address} · ${school.phone}${school.affiliation ? ` · Affiliation No. ${school.affiliation}` : ""}</div></div>
  <div style="text-align:right;font-size:10.5px;color:#5B6B8C">Ref: 80C/${fyLabel}/${st.admission_no}<br>Date: ${new Date().toISOString().slice(0, 10)}</div></div>
  <h2>Tuition Fee Certificate — Income Tax 80C</h2>
  <div class="cert">This is to certify that <b>${st.first_name} ${st.last_name || ""}</b> (Admission No. <b>${st.admission_no}</b>), a student of ${st.grade || ""}${st.section ? "-" + st.section : ""}, paid a net tuition fee of <b>₹ ${net.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</b> (${amountInWords(net)}) towards <b>${tui.name}</b> for the financial year <b>${fyLabel}</b> (01 April ${from.slice(0, 4)} – 31 March ${to.slice(0, 4)}). Transport and other fee heads are excluded as per Income Tax rules.</div>
  <table class="doc"><tr><th>Particulars</th><th class="r">Amount (₹)</th></tr>
  <tr><td>Tuition fee paid during ${fyLabel}</td><td class="r">${paid.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>
  <tr><td>Less: refunds</td><td class="r">${refunded.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>
  <tr class="tot"><td>Net tuition fee (eligible for 80C)</td><td class="r">${net.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr></table>
  <div class="words">${amountInWords(net)}</div>
  <div class="sign"><div class="s">Accountant</div><div class="s">Principal<br>${school.principal}</div><div class="s">School Seal</div></div>
  </body></html>`;
}

/* ============================ A21/G10 · no-dues clearance before TC ============================ */
export function noDuesFor(studentId) {
  const st = get(`SELECT s.*, g.name grade, sec.name section FROM students s
    LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id WHERE s.id=?`, [studentId]);
  if (!st) return null;
  const { heads, totals } = headBalances("student", studentId);
  const items = [];
  for (const h of heads) {
    if (h.balance > 0.01) {
      const kind = h.code === "TRN" ? "transport" : (h.code === "UNI" || h.code === "BKS") ? "store" : "fees";
      items.push({ kind, head: h.head, code: h.code, outstanding: h.balance, overdue: h.overdue });
    }
  }
  return {
    student: { id: st.id, name: `${st.first_name} ${st.last_name || ""}`.trim(), admission_no: st.admission_no, class: `${st.grade || ""}${st.section ? "-" + st.section : ""}`, status: st.status },
    clear: items.length === 0,
    total_outstanding: totals.outstanding,
    items,
  };
}
r.get("/api/bnr/no-dues/:studentId(\\d+)", requireAuth(), (req, res) => {
  const nd = noDuesFor(+req.params.studentId);
  if (!nd) return res.status(404).json(fail("Student not found", 404));
  res.json(ok(nd));
});

/* ============================ §7 · department workspaces (role-based home) ============================ */
function seatsLeftSummary(ay) {
  const rows = all("SELECT id, name FROM grades ORDER BY id");
  return rows.map((g) => {
    const m = seatMatrixFor(g.id, ay);
    const left = m.quota ? m.quota.vacant : m.sections.reduce((s, x) => s + (x.seats_left ?? 0), 0);
    return { grade: g.name, left };
  }).filter((x) => x.left != null);
}
r.get("/api/bnr/workspaces", requireAuth(), (req, res) => {
  const ay = AY2();
  const today = todayLocal();
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const cash = accountBalance(CASH_ACC());
  const banks = BANK_ACCS().map((a) => {
    const ba = get("SELECT bank_name, account_no_masked FROM bank_accounts WHERE account_id=?", [a.id]);
    return { name: ba?.bank_name || a.name, masked: ba?.account_no_masked || "—", balance: accountBalance(a.id) };
  });
  const bankTotal = r2(banks.reduce((s, x) => s + x.balance, 0));
  const myTodayCash = get(`SELECT COALESCE(SUM(amount),0) s FROM bnr_receipt_payments rp
    JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rc.status!='cancelled' AND rp.revision=rc.revision
    WHERE rp.mode='Cash' AND rc.receipt_date=? AND rc.collected_by=?`, [today, req.user.id]).s;
  const myTodayAll = get(`SELECT COALESCE(SUM(amount),0) s FROM bnr_receipt_payments rp
    JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rc.status!='cancelled' AND rp.revision=rc.revision
    WHERE rc.receipt_date=? AND rc.collected_by=?`, [today, req.user.id]).s;
  const monthStart = today.slice(0, 8) + "01";
  const monthCollection = get(`SELECT COALESCE(SUM(amount),0) s FROM bnr_receipt_payments rp
    JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rc.status!='cancelled' AND rp.revision=rc.revision
    WHERE rc.receipt_date BETWEEN ? AND ?`, [monthStart, today]).s;
  const clearanceSession = `Session ${ay.name}`;
  const gradeRows = all("SELECT id, name FROM grades ORDER BY id");
  let clearanceSummary = null;
  if (req.query.with_clearance === "1") {
    const students = all(`SELECT s.id FROM students s WHERE s.status='Active' LIMIT 800`);
    let clear = 0, due = 0, promise = 0, override = 0;
    for (const s of students) {
      const { totals } = headBalances("student", s.id);
      const ov = get("SELECT status FROM bnr_exam_overrides WHERE student_id=? AND exam_session=?", [s.id, clearanceSession]);
      if (ov) { ov.status === "promise_to_pay" ? promise++ : override++; }
      else if (totals.outstanding > 0.01) due++; else clear++;
    }
    clearanceSummary = { clear, due, promise, override };
  }
  const idsComplete = (() => {
    const total = get("SELECT COUNT(*) c FROM students WHERE status='Active'").c;
    if (!total) return { total: 0, complete: 0, pct: 0 };
    const complete = get(`SELECT COUNT(DISTINCT holder_id) c FROM bnr_identifiers WHERE holder_type='student'
      AND type IN ('PEN','APAAR','AADHAAR') AND (SELECT COUNT(*) FROM bnr_identifiers i2 WHERE i2.holder_id=bnr_identifiers.holder_id AND i2.holder_type='student' AND i2.type IN ('PEN','APAAR','AADHAAR'))=3`).c;
    return { total, complete, pct: Math.round((complete / total) * 100) };
  })();
  const workspaces = [
    {
      key: "front-office", title: "Front Office & Admissions", roles: ["Registrar", "Front Office", "Admission Officer"],
      kpis: [
        { label: "Enquiries today", value: get("SELECT COUNT(*) c FROM bnr_enquiries WHERE enquiry_date=?", [today]).c },
        { label: "Follow-ups due", value: get("SELECT COUNT(*) c FROM bnr_enquiries WHERE status NOT IN ('Converted','Closed-Lost') AND next_followup_on<=?", [today]).c },
        { label: "Conversions this week", value: get("SELECT COUNT(*) c FROM bnr_enquiries WHERE status='Converted' AND updated_at>=?", [weekAgo]).c },
        { label: "Pending documents", value: get(`SELECT COUNT(*) c FROM admissions WHERE stage NOT IN ('Rejected','Enrolment','Withdrawn')
          AND (documents_json IS NULL OR documents_json='{}' OR documents_json NOT LIKE '%"birth_certificate":true%')`).c },
      ],
      seats: seatsLeftSummary(ay),
      reports: ["Enquiry list", "Application funnel", "Pending documents"],
    },
    {
      key: "fee-counter", title: "Fee Counter (Cashier)", roles: ["Accounts", "Cashier"],
      kpis: [
        { label: "My collection today", value: `₹ ${r2(myTodayAll).toLocaleString("en-IN")}`, context: `cash ₹ ${r2(myTodayCash).toLocaleString("en-IN")}` },
        { label: "Receipts issued today", value: get("SELECT COUNT(*) c FROM bnr_receipts WHERE collected_by=? AND receipt_date=?", [req.user.id, today]).c },
        { label: "Pending handover", value: get("SELECT COUNT(*) c FROM bnr_handovers WHERE from_user=? AND status='pending'", [req.user?.name]).c },
      ],
      reports: ["User Collection (own)", "Receipts (own)"],
    },
    {
      key: "accounts", title: "Accounts Office (Accountant)", roles: ["Accounts"],
      kpis: [
        { label: "Cash in hand", value: `₹ ${r2(cash).toLocaleString("en-IN")}` },
        { label: "Bank total", value: `₹ ${bankTotal.toLocaleString("en-IN")}`, context: banks.map((b) => `${b.name} ₹${r2(b.balance).toLocaleString("en-IN")}`).join(" · ") },
        { label: "Unmatched UPI credits", value: get("SELECT COUNT(*) c FROM bnr_statement_lines WHERE match_status='unmatched'").c, context: "bank statement exceptions (W2)" },
        { label: "Cheques awaiting clearance", value: get(`SELECT COUNT(*) c FROM bnr_receipt_payments rp JOIN bnr_receipts rc ON rc.id=rp.receipt_id
          WHERE rp.mode='Cheque' AND rp.revision=rc.revision AND rc.status!='cancelled' AND COALESCE(rp.cheque_status,'received') IN ('received','deposited')`).c },
        { label: "Day not yet closed", value: get("SELECT COUNT(*) c FROM bnr_day_closes WHERE close_date=? AND status='closed'", [today]).c ? "No — closed" : "Yes — open", context: today },
      ],
      reports: ["Day Sheet", "Fee Collection", "Expense", "Bank ledgers", "Fee Balance"],
    },
    {
      key: "principal", title: "Principal / Management", roles: ["Principal", "School Admin"],
      kpis: [
        { label: "Collection this month", value: `₹ ${r2(monthCollection).toLocaleString("en-IN")}` },
        { label: "Outstanding (all students)", value: `₹ ${r2(feeBalanceRows().totals.outstanding).toLocaleString("en-IN")}` },
        { label: "Admissions vs seats", value: seatsLeftSummary(ay).reduce((s, x) => s + x.left, 0) + " seats left", context: seatsLeftSummary(ay).slice(0, 4).map((x) => `${x.grade}: ${x.left}`).join(" · ") },
        { label: "Cancellations this week", value: get("SELECT COUNT(*) c FROM bnr_receipts WHERE status='cancelled' AND created_at>=?", [weekAgo]).c, context: "tamper review (W6)" },
      ],
      reports: ["Executive Board Pack", "All finance reports", "Student Dashboard"],
    },
    {
      key: "exam", title: "Exam Department", roles: ["Exam Coordinator", "Principal"],
      kpis: clearanceSummary ? [
        { label: "Cleared", value: clearanceSummary.clear }, { label: "Fee due", value: clearanceSummary.due },
        { label: "Promise-to-pay", value: clearanceSummary.promise }, { label: "Overrides", value: clearanceSummary.override },
      ] : [{ label: "Clearance desk", value: "open", context: `load with ?with_clearance=1 · ${clearanceSession}` }],
      registration: idsComplete,
      reports: ["Exam Clearance", "Attendance eligibility", "Identifier completeness"],
    },
    {
      key: "transport", title: "Transport In-charge", roles: ["Transport Manager"],
      kpis: [
        { label: "Students on transport", value: get("SELECT COUNT(*) c FROM bnr_transport_assignments").c },
        { label: "Routes", value: get("SELECT COUNT(*) c FROM bnr_transport_routes").c },
        { label: "Transport dues", value: (() => { const t = get("SELECT id FROM fee_heads WHERE code='TRN'"); return t ? `₹ ${r2(feeBalanceRows().totals.outstanding).length ? "see Fee Balance" : 0}` : "—"; })(), context: "Fee Balance report filtered to the Transport head" },
      ],
      reports: ["Route-wise students and dues"],
    },
    {
      key: "store", title: "Store (Uniform & Books)", roles: ["Store Keeper"],
      kpis: [
        { label: "Pending issues", value: get("SELECT COUNT(*) c FROM bnr_store_assignments WHERE issue_status='pending'").c || 0 },
        { label: "Issued today", value: get(`SELECT COUNT(*) c FROM bnr_store_assignments WHERE issue_status='issued' AND issued_at LIKE '${today}%'`).c || 0 },
        { label: "Items", value: get("SELECT COUNT(*) c FROM bnr_store_items").c || 0 },
      ],
      reports: ["Item-wise issued and pending", "Store collection"],
    },
    {
      key: "auditor", title: "Auditor / CA (read-only)", roles: ["Auditor"],
      kpis: [],
      reports: ["All finance reports and exports", "Audit Trail Extract"],
    },
  ];
  const mine = workspaces.find((w) => w.roles.includes(req.user.role)) || workspaces.find((w) => w.key === "principal");
  res.json(ok({ role: req.user.role, workspace: mine?.key, workspaces, generated_at: nowLocal() }));
});

export default r;
