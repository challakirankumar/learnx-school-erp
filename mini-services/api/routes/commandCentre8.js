// LearnX AI Command Centre — Definitive Edition 8.0 module (Prompt M27, §R1–R8).
// REPORT CARD STUDIO for three-term schools (Nigeria: Nursery/KG, Primary 1–6, JSS 1–3, SSS 1–3),
// built on the SAME command pipeline as every other command — plan → preview → approval → proof:
//   • 7 new commands (3 READ · 2 EXECUTE · 2 APPROVE): report_card_settings, class_broadsheet,
//     student_result, configure_report_card, enter_scores, generate_report_cards,
//     publish_report_cards. The registry grows to 21 kit definitions.
//   • The calculation engine is the kit's pure reportcards.js (lib/rc-engine.js), ported verbatim
//     so the three supplied sample cards are reproduced to the last decimal:
//     First 694 · 69.40% · B3 · 17th; Second 750 · 75.00% · A1 (1st-term totals carried);
//     Third cumulative 73.87% · B2 · Promoted (subject cumulatives 62.00 … 66.00).
//   • Data model (§R2) on SQLite: rc_session/rc_term (days opened, next term, issue date),
//     rc_class (+level/arm/teacher/next class, linked to a LearnX section when one exists),
//     rc_student, rc_subject, rc_config (VERSIONED per change, with the run that made it),
//     rc_score + rc_score_history (before/after per run), rc_domain, rc_remark, rc_attendance,
//     rc_batch (frozen snapshot + config + sha256 + a verification code per card; reprints from
//     the snapshot, never recomputed).
//   • Demo tenant: "Bright Heritage Nursery & Primary School, Ibadan" — FICTIONAL, with the
//     sample pupil's exact scores under the name Tobi Adeyemi (KG 1-Gold, 25 pupils) and
//     JSS 1-A (20 pupils, work-in-progress: Mathematics exam + two Yoruba CA2 missing).
//   • Class teachers (rc_class.teacher_user_id) see and edit only their own classes; the Head
//     Teacher (School Admin / Principal) configures with OTP and publishes with OTP; a class
//     teacher's publish/configure is refused with who can.
//   • Routes: GET /rc/classes · /rc/presets · /rc/grid · /rc/batches/:id/outputs/:format ·
//     GET /runs/:id/outputs/:format (reportcards | broadsheet | broadsheet_csv, ?student=) ·
//     POST /rc/school-setup (the sales guide's 8 questions in one call) · golden run8 (112).
import { Router } from "express";
import { readFileSync, existsSync, readdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { createHash, randomUUID } from "crypto";
import { all, get, run, ok, fail, requireAuth } from "../lib/db.js";
import { ccInternals } from "./commandCentre.js";
import { e5Internals } from "./commandCentre5.js";
import { e6Internals } from "./commandCentre6.js";
import * as RC from "../lib/rc-engine.js";
import { hash as pwdHash } from "../lib/crypto.js";

const r = Router();
const HERE = dirname(fileURLToPath(import.meta.url));
const KIT_DIR = join(HERE, "..", "cc-kit");
const clean = (v) => String(v ?? "").trim();
const sha = (s) => createHash("sha256").update(typeof s === "string" ? s : JSON.stringify(s)).digest("hex");
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const inr = (n) => `₹${(Math.round(Number(n) * 100) / 100).toLocaleString("en-IN")}`;
const TN = { 1: "First Term", 2: "Second Term", 3: "Third Term" };
const INTERPRETER8 = "local-rules@8.0";

/* ============================== §R2: data model ============================== */
function ensureColumnRc(table, col, def) {
  try { if (!all(`PRAGMA table_info(${table})`).some((c) => c.name === col)) run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); } catch (e) { console.warn(`[cc8] alter ${table}.${col}:`, e.message); }
}
try {
  run(`CREATE TABLE IF NOT EXISTS rc_school (id INTEGER PRIMARY KEY CHECK (id=1), name TEXT, address TEXT, motto TEXT, head TEXT, phone TEXT, email TEXT, theme TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS rc_session (session TEXT PRIMARY KEY)`);
  run(`CREATE TABLE IF NOT EXISTS rc_term (session TEXT, term INTEGER, name TEXT, start TEXT, end TEXT, days_opened INTEGER, next_term_begins TEXT, issue_date TEXT, PRIMARY KEY (session, term))`);
  run(`CREATE TABLE IF NOT EXISTS rc_class (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, level TEXT, name TEXT, arm TEXT UNIQUE, teacher TEXT, teacher_user_id INTEGER, next_class TEXT, session TEXT, preset TEXT, section_id INTEGER, campus_id INTEGER DEFAULT 1)`);
  run(`CREATE TABLE IF NOT EXISTS rc_subject (id INTEGER PRIMARY KEY AUTOINCREMENT, class_id INTEGER, key TEXT, name TEXT, UNIQUE (class_id, key))`);
  run(`CREATE TABLE IF NOT EXISTS rc_student (id TEXT PRIMARY KEY, class_id INTEGER, name TEXT, gender TEXT, dob TEXT, photo TEXT, student_id INTEGER)`);
  run(`CREATE TABLE IF NOT EXISTS rc_config (id INTEGER PRIMARY KEY AUTOINCREMENT, class_id INTEGER, version INTEGER, config_json TEXT, created_by TEXT, run_no TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS rc_score (class_id INTEGER, session TEXT, term INTEGER, student_id TEXT, subject_id INTEGER, components_json TEXT, PRIMARY KEY (class_id, session, term, student_id, subject_id))`);
  run(`CREATE TABLE IF NOT EXISTS rc_score_history (id INTEGER PRIMARY KEY AUTOINCREMENT, run_no TEXT, class_id INTEGER, session TEXT, term INTEGER, student_id TEXT, subject_id INTEGER, before_json TEXT, after_json TEXT, at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS rc_domain (class_id INTEGER, session TEXT, term INTEGER, student_id TEXT, affective_json TEXT, psychomotor_json TEXT, PRIMARY KEY (class_id, session, term, student_id))`);
  run(`CREATE TABLE IF NOT EXISTS rc_remark (class_id INTEGER, session TEXT, term INTEGER, student_id TEXT, class_teacher TEXT, head_teacher TEXT, PRIMARY KEY (class_id, session, term, student_id))`);
  run(`CREATE TABLE IF NOT EXISTS rc_attendance (class_id INTEGER, session TEXT, term INTEGER, student_id TEXT, days_present INTEGER, PRIMARY KEY (class_id, session, term, student_id))`);
  run(`CREATE TABLE IF NOT EXISTS rc_batch (id INTEGER PRIMARY KEY AUTOINCREMENT, batch_no TEXT UNIQUE, class_id INTEGER, session TEXT, term INTEGER, mode TEXT, status TEXT DEFAULT 'GENERATED', snapshot_json TEXT, config_json TEXT, codes_json TEXT, cards_json TEXT, created_by TEXT, created_at TEXT DEFAULT (datetime('now')), published_at TEXT)`);
  ensureColumnRc("rc_class", "campus_id", "INTEGER DEFAULT 1");
  // Edition 9 (§S4): branding + the change log behind remarks/ratings/branding undo
  ensureColumnRc("rc_school", "logo", "TEXT");
  ensureColumnRc("rc_school", "signature", "TEXT");
  ensureColumnRc("rc_batch", "school_json", "TEXT");
  run(`CREATE TABLE IF NOT EXISTS rc_change_log (id INTEGER PRIMARY KEY AUTOINCREMENT, run_no TEXT, kind TEXT, target TEXT, before_json TEXT, after_json TEXT, at TEXT DEFAULT (datetime('now')))`);
} catch (e) { console.warn("[cc8] schema:", e.message); }

/* ============================== §R1: the demo tenant (ng-fixtures port) ============================== */
/* "Bright Heritage Nursery & Primary School" is FICTIONAL. The pupil "Tobi Adeyemi" carries exactly
 * the scores, attendance and domain ratings of the sample cards supplied by the Africa sales team
 * (name, school and branding replaced for privacy). Deterministic: same data on every seed. */
const NG_TERMS = {
  "2025/2026": {
    1: { name: "First Term", start: "2025-09-15", end: "2025-12-12", days_opened: 122, next_term_begins: "2026-01-05", issue_date: "2025-12-12" },
    2: { name: "Second Term", start: "2026-01-05", end: "2026-04-02", days_opened: 112, next_term_begins: "2026-04-27", issue_date: "2026-04-02" },
    3: { name: "Third Term", start: "2026-04-27", end: "2026-07-24", days_opened: 126, next_term_begins: "2026-09-14", issue_date: "2026-07-24" },
  },
  "2026/2027": {
    1: { name: "First Term", start: "2026-09-14", end: "2026-12-11", days_opened: 61, next_term_begins: "2027-01-04", issue_date: "2026-12-11" },
    2: { name: "Second Term", start: "2027-01-04", end: "2027-04-01", days_opened: null, next_term_begins: null, issue_date: null },
    3: { name: "Third Term", start: "2027-04-26", end: "2027-07-23", days_opened: null, next_term_begins: null, issue_date: null },
  },
};
const KG_SUBJECTS = [["eng", "English Language"], ["mth", "Mathematics"], ["bib", "Bible Knowledge"], ["soc", "Social Habit"], ["bsc", "Basic Science"],
  ["spt", "Speech Training"], ["hlh", "Health Habit"], ["rhy", "Rhymes"], ["phe", "Physical Health Education"], ["col", "Colouring"]];
const JSS_SUBJECTS = [["eng", "English Studies"], ["mth", "Mathematics"], ["bsc", "Basic Science"], ["btc", "Basic Technology"], ["sst", "Social Studies"],
  ["civ", "Civic Education"], ["bus", "Business Studies"], ["cmp", "Computer Studies"], ["yor", "Yoruba Language"]];
const KG_NAMES = ["Adaeze Okonkwo", "Ibrahim Musa", "Chidinma Eze", "Oluwaseun Bakare", "Fatima Bello", "Emeka Nwosu", "Zainab Abubakar", "Chukwuemeka Obi", "Funke Ajayi", "Yusuf Danjuma",
  "Ngozi Uche", "Ayomide Ogunleye", "Halima Sani", "Kelechi Onyeka", "Bisola Ogundipe", "Musa Garba", "Ifeoma Okeke", "Damilare Afolabi", "Amina Lawal", "Obinna Chukwu", "Precious Etim", "Samuel Okoro", "Grace Akpan", "Toluwani Fashola"];
const JSS_NAMES = ["Abdullahi Yakubu", "Blessing Okafor", "Chiamaka Nnadi", "David Oyelaran", "Esther Bassey", "Farouk Aliyu", "Gift Ekanem", "Hassan Idris", "Ijeoma Anyanwu", "Joseph Adewale",
  "Kemi Olatunji", "Lukman Salami", "Mercy Johnson", "Nnamdi Eze", "Opeyemi Alade", "Peace Udoh", "Rasheed Bello", "Sade Akinola", "Tunde Ogunbiyi", "Uchenna Nwachukwu"];
/* the sample pupil: scores exactly as on the supplied First, Second and Third Term cards */
const T = (test, assignment, exam) => ({ test, assignment, exam });
const SAMPLE = {
  1: { eng: T(5, 3, 38), mth: T(6, 4, 27), bib: T(7, 5, 55), soc: T(10, 8, 61), bsc: T(15, 10, 67), spt: T(12, 5, 65), hlh: T(16, 5, 63), rhy: T(10, 5, 56), phe: T(26, 10, 34), col: T(10, 6, 50) },
  2: { eng: T(6, 10, 51), mth: T(8, 10, 49), bib: T(10, 13, 47), soc: T(10, 15, 60), bsc: T(8, 12, 55), spt: T(8, 12, 70), hlh: T(5, 10, 54), rhy: T(10, 15, 60), phe: T(10, 15, 50), col: T(6, 10, 51) },
  3: { eng: T(8, 10, 55), mth: T(10, 10, 70), bib: T(5, 10, 35), soc: T(9, 10, 57), bsc: T(10, 10, 56), spt: T(10, 17, 53), hlh: T(8, 10, 70), rhy: T(10, 14, 60), phe: T(10, 20, 60), col: T(10, 15, 40) },
};
const SAMPLE_DOMAINS = {
  1: { affective: { honesty: 3, leadership: 2, punctuality: 5, cleanliness: 4, attentiveness: 3 }, psychomotor: { maturity: 2, attendance: 5, politeness: 3 } },
  2: { affective: { honesty: 4, leadership: 4, punctuality: 2, cleanliness: 3, attentiveness: 1 }, psychomotor: { maturity: 3, attendance: 3, politeness: 3 } },
  3: { affective: { honesty: 4, leadership: 3, punctuality: 2, cleanliness: 2, attentiveness: 4 }, psychomotor: { maturity: 3, attendance: 2, politeness: 2 } },
};
const SAMPLE_PRESENT = { 1: 118, 2: 108, 3: 124 };
const AFFECTIVE = [["honesty", "Honesty"], ["leadership", "Leadership"], ["punctuality", "Punctuality"], ["cleanliness", "Cleanliness"], ["attentiveness", "Attentiveness"]];
const PSYCHOMOTOR = [["maturity", "Maturity"], ["attendance", "Attendance"], ["politeness", "Politeness"]];
/** Mathematics exam scores the JSS 1-A teacher "enters" in the demo (out of 60). */
const JSS_MATH_EXAM = Object.fromEntries(JSS_NAMES.map((n, i) => [n, [44, 51, 38, 29, 47, 55, 33, 41, 58, 36, 49, 27, 52, 45, 39, 50, 31, 43, 54, 40][i]]));
/* deterministic generator (same seeds as the kit) */
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const ri = (R, a, b) => a + Math.floor(R() * (b - a + 1));
const shuffle = (R, a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const totalsAround = (R, avg, n, spread = 10) => { const half = []; for (let i = 0; i < n / 2; i++) half.push(ri(R, 0, spread)); return shuffle(R, [...half.map((d) => avg + d), ...half.map((d) => avg - d)]); };
const splitTAE = (t) => { const test = Math.min(30, Math.round(t * 0.18)); const assignment = Math.min(20, Math.round(t * 0.12)); return { test, assignment, exam: t - test - assignment }; };
const split4060 = (R, t) => { const ca1 = Math.min(20, Math.round(t * 0.2)); const ca2 = Math.max(0, Math.min(20, Math.round(t * 0.2) + ri(R, -1, 1))); return { ca1, ca2, exam: t - ca1 - ca2 }; };

function demoUser(email, name, role) {
  let u = get("SELECT * FROM users WHERE email=?", [email]);
  if (!u) {
    run(`INSERT INTO users (name, email, password_hash, role, branch, status) VALUES (?,?,?,?, 'All HQ', 'Active')`, [name, email, pwdHash("demo123"), role]);
    u = get("SELECT * FROM users WHERE email=?", [email]);
  }
  return u;
}

/** The demo parent (§S4): a Parent account linked to Tobi Adeyemi through the platform's
 *  guardians → students chain, so the parent portal shows only her own child's PUBLISHED cards. */
function ensureDemoParent() {
  try {
    if (get("SELECT 1 FROM rc_student WHERE id='BH93168' AND student_id IS NOT NULL")) return;
    let g = get("SELECT * FROM guardians WHERE lower(email)=lower(?)", ["bidemi.adeyemi@brightheritage.example"]);
    if (!g) { run("INSERT INTO guardians (full_name, relation, phone, email) VALUES (?,?,?,?)", ["Mrs. Bidemi Adeyemi", "Mother", "+234 803 111 0000", "bidemi.adeyemi@brightheritage.example"]); g = get("SELECT * FROM guardians WHERE lower(email)=lower(?)", ["bidemi.adeyemi@brightheritage.example"]); }
    let st = get("SELECT * FROM students WHERE guardian_id=? AND first_name='Tobi' AND last_name='Adeyemi'", [g.id]);
    if (!st) {
      run(`INSERT INTO students (admission_no, first_name, last_name, gender, dob, grade_id, status, guardian_id, admission_date, student_type, profile_status) VALUES ('BH93168','Tobi','Adeyemi','Male','2021-03-14',(SELECT id FROM grades WHERE name LIKE 'KG%' ORDER BY id LIMIT 1),'Active',?, '2025-09-15', 'NEW', 'complete')`, [g.id]);
      st = get("SELECT * FROM students WHERE guardian_id=? AND first_name='Tobi'", [g.id]);
    }
    run("UPDATE rc_student SET student_id=? WHERE id='BH93168'", [st.id]);
    demoUser("bidemi.adeyemi@brightheritage.example", "Mrs. Bidemi Adeyemi", "Parent");
    console.log("[cc8] demo parent linked: Bidemi Adeyemi → Tobi Adeyemi (BH93168)");
  } catch (e) { console.warn("[cc8] demo parent:", e.message); }
}

/** Seed the demo tenant once (idempotent: skips when the classes already exist). */
function seedDemo() {
  if (get("SELECT 1 FROM rc_class LIMIT 1")) return;
  run(`INSERT OR REPLACE INTO rc_school (id, name, address, motto, head, phone, email, theme) VALUES (1, 'Bright Heritage Nursery & Primary School',
    'Off Ring Road, Challenge, Ibadan, Oyo State', 'Learning with Integrity', 'Mrs. Funmilayo Adebayo', '+234 803 000 0000', 'info@brightheritage.example', '#12A834')`);
  for (const s of Object.keys(NG_TERMS)) {
    run("INSERT OR IGNORE INTO rc_session (session) VALUES (?)", [s]);
    for (const [t, info] of Object.entries(NG_TERMS[s])) {
      run(`INSERT OR REPLACE INTO rc_term (session, term, name, start, end, days_opened, next_term_begins, issue_date) VALUES (?,?,?,?,?,?,?,?)`,
        [s, Number(t), info.name, info.start, info.end, info.days_opened, info.next_term_begins, info.issue_date]);
    }
  }
  const ngteacher = demoUser("emeka.obi@brightheritage.example", "Mr. Emeka Obi", "Teacher");
  // ── KG 1-Gold (the sample class: Tobi Adeyemi + 24 deterministic classmates) ──
  let R = rng(20251215);
  const kgId = run(`INSERT INTO rc_class (key, level, name, arm, teacher, teacher_user_id, next_class, session, preset, campus_id) VALUES ('kg1-gold','Early Childhood','KG 1','KG 1-Gold','Mrs. Bisi Okoro',NULL,'KG 2','2025/2026','ng-sample-tae',3)`).lastInsertRowid;
  const kgSubs = Object.fromEntries(KG_SUBJECTS.map(([k, n]) => [k, run("INSERT INTO rc_subject (class_id, key, name) VALUES (?,?,?)", [kgId, k, n]).lastInsertRowid]));
  run("INSERT INTO rc_config (class_id, version, config_json, created_by) VALUES (?,1,?, 'seed')", [kgId, JSON.stringify(RC.PRESETS["ng-sample-tae"])]);
  const kgStudents = [{ id: "BH93168", name: "Tobi Adeyemi", gender: "Male", dob: "2021-03-14", sample: true },
    ...KG_NAMES.map((name, i) => ({ id: `BH9${String(3200 + i * 7)}`, name, gender: /Adaeze|Chidinma|Fatima|Zainab|Funke|Ngozi|Ayomide|Halima|Bisola|Ifeoma|Amina|Precious|Grace|Toluwani/.test(name) ? "Female" : "Male", dob: `2021-${String(ri(R, 1, 12)).padStart(2, "0")}-${String(ri(R, 1, 28)).padStart(2, "0")}` }))];
  for (const s of kgStudents) run("INSERT INTO rc_student (id, class_id, name, gender, dob) VALUES (?,?,?,?,?)", [s.id, kgId, s.name, s.gender, s.dob]);
  // First-term targets: 16 classmates above 69.40 (so Tobi is 17th), 8 below; two share 80 (tied positions).
  const above = shuffle(R, [80, 80, 72, 73, 74, 75, 76, 77, 78, 81, 82, 83, 84, 85, 86, 79]);
  const below = shuffle(R, [48, 52, 55, 58, 61, 63, 65, 67]);
  const t1Target = Object.fromEntries(kgStudents.slice(1).map((s, i) => [s.id, i < 16 ? above[i] : below[i - 16]]));
  for (const term of [1, 2, 3]) {
    for (const s of kgStudents) {
      if (s.sample) {
        for (const [k] of KG_SUBJECTS) run("INSERT OR REPLACE INTO rc_score (class_id, session, term, student_id, subject_id, components_json) VALUES (?,?,?,?,?,?)", [kgId, "2025/2026", term, s.id, kgSubs[k], JSON.stringify(SAMPLE[term][k])]);
        run("INSERT OR REPLACE INTO rc_domain (class_id, session, term, student_id, affective_json, psychomotor_json) VALUES (?,?,?,?,?,?)", [kgId, "2025/2026", term, s.id, JSON.stringify(SAMPLE_DOMAINS[term].affective), JSON.stringify(SAMPLE_DOMAINS[term].psychomotor)]);
        run("INSERT OR REPLACE INTO rc_attendance (class_id, session, term, student_id, days_present) VALUES (?,?,?,?,?)", [kgId, "2025/2026", term, s.id, SAMPLE_PRESENT[term]]);
        continue;
      }
      const target = Math.max(45, Math.min(86, t1Target[s.id] + (term === 1 ? 0 : ri(R, -7, 7))));
      const totals = totalsAround(R, target, 10);
      KG_SUBJECTS.forEach(([k], i) => run("INSERT OR REPLACE INTO rc_score (class_id, session, term, student_id, subject_id, components_json) VALUES (?,?,?,?,?,?)", [kgId, "2025/2026", term, s.id, kgSubs[k], JSON.stringify(splitTAE(totals[i]))]));
      run("INSERT OR REPLACE INTO rc_domain (class_id, session, term, student_id, affective_json, psychomotor_json) VALUES (?,?,?,?,?,?)", [kgId, "2025/2026", term, s.id, JSON.stringify(Object.fromEntries(AFFECTIVE.map(([k]) => [k, ri(R, 2, 5)]))), JSON.stringify(Object.fromEntries(PSYCHOMOTOR.map(([k]) => [k, ri(R, 2, 5)])))]);
      run("INSERT OR REPLACE INTO rc_attendance (class_id, session, term, student_id, days_present) VALUES (?,?,?,?,?)", [kgId, "2025/2026", term, s.id, NG_TERMS["2025/2026"][term].days_opened - ri(R, 0, 9)]);
    }
  }
  // ── JSS 1-A (work in progress: Mathematics exam + two Yoruba CA2 missing) ──
  R = rng(20261005);
  const jssId = run(`INSERT INTO rc_class (key, level, name, arm, teacher, teacher_user_id, next_class, session, preset, campus_id) VALUES ('jss1-a','Junior Secondary','JSS 1','JSS 1-A','Mr. Emeka Obi',?, 'JSS 2','2026/2027','ng-jss-40-60',3)`, [ngteacher.id]).lastInsertRowid;
  const jssSubs = Object.fromEntries(JSS_SUBJECTS.map(([k, n]) => [k, run("INSERT INTO rc_subject (class_id, key, name) VALUES (?,?,?)", [jssId, k, n]).lastInsertRowid]));
  run("INSERT INTO rc_config (class_id, version, config_json, created_by) VALUES (?,1,?, 'seed')", [jssId, JSON.stringify(RC.PRESETS["ng-jss-40-60"])]);
  const jssStudents = JSS_NAMES.map((name, i) => ({ id: `BHJ${String(4100 + i * 3)}`, name, gender: /Blessing|Chiamaka|Esther|Gift|Ijeoma|Kemi|Mercy|Opeyemi|Peace|Sade/.test(name) ? "Female" : "Male", dob: `2014-${String(ri(R, 1, 12)).padStart(2, "0")}-${String(ri(R, 1, 28)).padStart(2, "0")}` }));
  for (const s of jssStudents) {
    run("INSERT INTO rc_student (id, class_id, name, gender, dob) VALUES (?,?,?,?,?)", [s.id, jssId, s.name, s.gender, s.dob]);
    const totals = totalsAround(R, ri(R, 42, 84), 10).slice(0, 9);
    const bySub = Object.fromEntries(JSS_SUBJECTS.map(([k], i) => [k, split4060(R, Math.max(25, Math.min(96, totals[i])))]));
    delete bySub.mth.exam;                                        // Mathematics exam not entered yet
    if (s.id === "BHJ4109" || s.id === "BHJ4133") delete bySub.yor.ca2; // two Yoruba CA2 scores missing
    for (const [k] of JSS_SUBJECTS) run("INSERT OR REPLACE INTO rc_score (class_id, session, term, student_id, subject_id, components_json) VALUES (?,?,?,?,?,?)", [jssId, "2026/2027", 1, s.id, jssSubs[k], JSON.stringify(bySub[k])]);
    run("INSERT OR REPLACE INTO rc_domain (class_id, session, term, student_id, affective_json, psychomotor_json) VALUES (?,?,?,?,?,?)", [jssId, "2026/2027", 1, s.id, JSON.stringify(Object.fromEntries(AFFECTIVE.map(([k]) => [k, ri(R, 2, 5)]))), JSON.stringify(Object.fromEntries(PSYCHOMOTOR.map(([k]) => [k, ri(R, 2, 5)])))]);
    run("INSERT OR REPLACE INTO rc_attendance (class_id, session, term, student_id, days_present) VALUES (?,?,?,?,?)", [jssId, "2026/2027", 1, s.id, 61 - ri(R, 0, 6)]);
  }
  console.log("[cc8] Report Card Studio demo tenant seeded: Bright Heritage (KG 1-Gold, JSS 1-A)");
}
try { seedDemo(); ensureDemoParent(); } catch (e) { console.error("[cc8] seed:", e.message); }

/* ============================== the Results service (stands in for / extends the Results module) ============================== */
const norm = (x) => String(x ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const J = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

const R8 = {
  get school() { const s = get("SELECT * FROM rc_school WHERE id=1"); return s ? { ...s, theme: s.theme || "#12A834" } : { name: "LearnX School", address: "", motto: "", head: "", theme: "#12A834" }; },
  levels: [
    { group: "Early Childhood", note: "Pre-primary", classes: ["Creche", "Nursery 1", "Nursery 2", "KG 1", "KG 2"] },
    { group: "Primary", note: "Basic Education, lower and middle basic", classes: ["Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5", "Primary 6"] },
    { group: "Junior Secondary", note: "Basic Education, upper basic (BECE at JSS 3)", classes: ["JSS 1", "JSS 2", "JSS 3"] },
    { group: "Senior Secondary", note: "WASSCE / NECO SSCE at SSS 3", classes: ["SSS 1", "SSS 2", "SSS 3"] },
  ],
  get terms() { const rows = all("SELECT * FROM rc_term ORDER BY session, term"); if (!rows.length) return NG_TERMS; const out = {}; for (const x of rows) (out[x.session] ??= {})[x.term] = { name: x.name, start: x.start, end: x.end, days_opened: x.days_opened, next_term_begins: x.next_term_begins, issue_date: x.issue_date }; return out; },
  classes() { return all("SELECT * FROM rc_class ORDER BY id"); },
  cls(id) {
    const row = get("SELECT * FROM rc_class WHERE id=? OR key=?", [Number(id) || -1, String(id)]);
    if (!row) return null;
    const subjects = all("SELECT * FROM rc_subject WHERE class_id=? ORDER BY id", [row.id]).map((s) => ({ id: s.key, dbid: s.id, name: s.name }));
    const students = all("SELECT * FROM rc_student WHERE class_id=? ORDER BY rowid", [row.id]).map((s) => ({ id: s.id, name: s.name, gender: s.gender, dob: s.dob, photo: s.photo }));
    const scores = {}, domains = {}, present = {}, remarks = {};
    for (const s of all("SELECT * FROM rc_score WHERE class_id=?", [row.id])) {
      ((scores[s.session] ??= {})[s.term] ??= {})[s.student_id] ??= {};
      scores[s.session][s.term][s.student_id][norm(subjects.find((x) => x.dbid === s.subject_id)?.id ?? "")] = J(s.components_json, {});
    }
    for (const s of all("SELECT * FROM rc_domain WHERE class_id=?", [row.id])) ((domains[s.session] ??= {})[s.term] ??= {})[s.student_id] = { affective: J(s.affective_json, {}), psychomotor: J(s.psychomotor_json, {}) };
    for (const s of all("SELECT * FROM rc_attendance WHERE class_id=?", [row.id])) ((present[s.session] ??= {})[s.term] ??= {})[s.student_id] = s.days_present;
    for (const s of all("SELECT * FROM rc_remark WHERE class_id=?", [row.id])) ((remarks[s.session] ??= {})[s.term] ??= {})[s.student_id] = { class_teacher: s.class_teacher, head_teacher: s.head_teacher };
    return { id: row.key, dbid: row.id, level: row.level, name: row.name, arm: row.arm, teacher: row.teacher, teacher_user_id: row.teacher_user_id, next: row.next_class, session: row.session, subjects, students, scores, domains, present, remarks };
  },
  config(idOrCls) {
    const c = typeof idOrCls === "object" ? idOrCls : R8.cls(idOrCls);
    const row = get("SELECT * FROM rc_config WHERE class_id=? ORDER BY version DESC LIMIT 1", [c.dbid]);
    return row ? J(row.config_json) : RC.PRESETS[c.preset ?? "ng-sample-tae"] ?? RC.PRESETS["ng-sample-tae"];
  },
  setConfig(cls, cfg, { by = null, run_no = null } = {}) {
    const v = (get("SELECT MAX(version) v FROM rc_config WHERE class_id=?", [cls.dbid])?.v ?? 0) + 1;
    run("INSERT INTO rc_config (class_id, version, config_json, created_by, run_no) VALUES (?,?,?,?,?)", [cls.dbid, v, JSON.stringify(cfg), by, run_no]);
    return { version: v };
  },
  currentTerm(cls) { return [3, 2, 1].find((t) => Object.keys(cls.scores[cls.session]?.[t] ?? {}).length) ?? 1; },
  findClass(ref) {
    const list = R8.classes(); const q = norm(ref);
    const hit = list.find((c) => norm(c.arm) === q || norm(c.key) === q) ?? list.find((c) => norm(c.name) === q) ?? list.find((c) => norm(c.arm).startsWith(q) || q.startsWith(norm(c.name)));
    if (!hit) { const CC = (code, message, extra) => Object.assign(new Error(message), { ccCode: code, ...extra }); throw CC("CC-RECORD-NOT-FOUND", `I couldn't find class "${ref}".`, { statusCode: 404 }); }
    return R8.cls(hit.id);
  },
  findSubject(cls, ref) {
    const q = norm(ref).replace(/^maths?$/, "mathematics");
    const hit = cls.subjects.find((s) => norm(s.name) === q || s.id === q) ?? cls.subjects.find((s) => norm(s.name).startsWith(q) || norm(s.name).includes(q));
    if (!hit) { const CC = (code, message, extra) => Object.assign(new Error(message), { ccCode: code, ...extra }); throw CC("CC-RECORD-NOT-FOUND", `${cls.arm} has no subject "${ref}".`, { statusCode: 404 }); }
    return hit;
  },
  findStudent(cls, ref) {
    const q = norm(ref);
    const list = cls ? cls.students : R8.classes().flatMap((c) => R8.cls(c.id).students);
    return list.find((s) => norm(s.id) === q || norm(s.name) === q) ?? list.find((s) => norm(s.name).includes(q)) ?? null;
  },
  compute: (cls, session, term, mode) => RC.computeTerm(cls, R8.config(cls), session, term, { mode }),
  check: (cls, session, term) => RC.checks(cls, R8.config(cls), session, term, R8.terms[session]?.[term]),
  saveScores(cls, session, term, subjectDbId, entries, runNo = null) {
    for (const e of entries) {
      const cur = get("SELECT components_json FROM rc_score WHERE class_id=? AND session=? AND term=? AND student_id=? AND subject_id=?", [cls.dbid, session, term, e.student_id, subjectDbId]);
      const before = J(cur?.components_json, null);
      const merged = { ...(before ?? {}), ...e.values };
      run(`INSERT INTO rc_score (class_id, session, term, student_id, subject_id, components_json) VALUES (?,?,?,?,?,?)
        ON CONFLICT (class_id, session, term, student_id, subject_id) DO UPDATE SET components_json=excluded.components_json`,
        [cls.dbid, session, term, e.student_id, subjectDbId, JSON.stringify(merged)]);
      if (runNo) run("INSERT INTO rc_score_history (run_no, class_id, session, term, student_id, subject_id, before_json, after_json) VALUES (?,?,?,?,?,?,?,?)",
        [runNo, cls.dbid, session, term, e.student_id, subjectDbId, JSON.stringify(before), JSON.stringify(merged)]);
    }
    return { saved: entries.length };
  },
  restoreScores(runNo) {
    const rows = all("SELECT * FROM rc_score_history WHERE run_no=?", [runNo]);
    for (const h of rows) {
      // a row the run CREATED (no score before it) is removed again — writing 'null' back would leave
      // an empty shell that the class reads as a score (Edition 12 N03: an arm with scores can't be undone)
      if (h.before_json == null || h.before_json === "null") run(`DELETE FROM rc_score WHERE class_id=? AND session=? AND term=? AND student_id=? AND subject_id=?`,
        [h.class_id, h.session, h.term, h.student_id, h.subject_id]);
      else run(`UPDATE rc_score SET components_json=? WHERE class_id=? AND session=? AND term=? AND student_id=? AND subject_id=?`,
        [h.before_json, h.class_id, h.session, h.term, h.student_id, h.subject_id]);
    }
    return rows.length;
  },
  batches: () => all("SELECT * FROM rc_batch ORDER BY id DESC"),
  latestBatch: (clsDbid, session, term) => get("SELECT * FROM rc_batch WHERE class_id=? AND session=? AND term=? ORDER BY id DESC LIMIT 1", [clsDbid, session, term]),
  createBatch({ cls, session, term, mode, snapshot, config, codes, cards, by, school = null }) {
    // seq must be a number no batch of this class has used yet: COUNT()+1 collides once earlier
    // suites have generated-and-deleted batches (UNIQUE rc_batch.batch_no) — skip past the used ones.
    let seq = (get("SELECT COUNT(*) c FROM rc_batch WHERE class_id=?", [cls.dbid]).c) + 1;
    const stem = `RC/${session.slice(0, 4)}-${session.slice(7)}/T${term}/${cls.id.toUpperCase().replace(/-/g, "")}/`;
    while (get("SELECT 1 FROM rc_batch WHERE batch_no=?", [`${stem}${String(seq).padStart(3, "0")}`])) seq++;
    const batch_no = `${stem}${String(seq).padStart(3, "0")}`;
    const id = run(`INSERT INTO rc_batch (batch_no, class_id, session, term, mode, status, snapshot_json, config_json, codes_json, cards_json, school_json, created_by)
      VALUES (?,?,?,?,?,'GENERATED',?,?,?,?,?,?)`,
      [batch_no, cls.dbid, session, term, mode, JSON.stringify(snapshot), JSON.stringify(config), JSON.stringify(codes), JSON.stringify(cards), school ? JSON.stringify(school) : null, by]).lastInsertRowid;
    return { id: Number(id), batch_no, status: "GENERATED", cards, ...({} ?? {}) };
  },
  publish(id) {
    run("UPDATE rc_batch SET status='PUBLISHED', published_at=? WHERE id=?", [nowLocal(), id]);
    const b = get("SELECT * FROM rc_batch WHERE id=?", [id]);
    return { ...b, cards: J(b.cards_json, []) };
  },
};
/* ============================== §R4: the seven commands on the product pipeline ============================== */
const CC8 = (code, message, extra = {}, statusCode = 400) => Object.assign(new Error(message), { ccCode: code, extra, statusCode });
const f2 = (v) => (v == null ? "—" : Number(v).toFixed(2));
const MODE_FOR_KIND = { termly: (t) => (t > 1 ? "TERM_WITH_PREVIOUS" : "TERM_ONLY"), cumulative: () => "CUMULATIVE_AVERAGE" };

/** class resolution + the class-teacher rule (a teacher sees and edits only their own classes). */
function ctxClass(a, user) {
  let cls = a.class_ref ? safeFindClass(a.class_ref) : null;
  if (!cls && a.student_ref) { const st = R8.findStudent(null, a.student_ref); cls = st ? R8.classes().map((c) => R8.cls(c.id)).find((c) => c.students.some((s) => s.id === st.id)) : null; }
  if (!cls) {
    const list = R8.classes();
    if (list.length === 1) cls = R8.cls(list[0].id);
    else throw CC8("CC-RECORD-NOT-FOUND", "Which class?", { field: "class_ref", suggestions: list.map((c) => ({ value: c.arm, label: `${c.arm} (${c.level})` })) }, 404);
  }
  if (user.role === "Teacher" && cls.teacher_user_id !== user.id) {
    ccInternals.proofAppend(0, "SAFETY_EVENT", { kind: "PERMISSION_REFUSED", command: "report-cards", user: user.name, class: cls.arm });
    throw CC8("CC-PERMISSION", `You are not the teacher of ${cls.arm}. ${R8.school.head} or that class's teacher can do this.`, { who_can: [R8.school.head] }, 403);
  }
  const session = a.session ?? cls.session;
  const term = a.term ?? R8.currentTerm(cls);
  return { cls, session, term, cfg: R8.config(cls), info: R8.terms[session]?.[term] };
}
function safeFindClass(ref) { try { return R8.findClass(ref); } catch { return null; } }
const lineage8 = (cls, session, term) => ({ source: `Results · ${cls.arm} · ${TN[term]} ${session}`, filters: { class: cls.arm, term: TN[term], session }, as_of: nowLocal() });

function settingsRows(cfg) {
  return [
    { setting: "Assessment components", value: cfg.components.map((c) => `${c.label} /${c.max}`).join(" · ") + ` (total capped at ${cfg.total_max})` },
    { setting: "Grading scale", value: `${RC.scaleOf(cfg).name}: ` + RC.scaleOf(cfg).bands.map((b) => `${b[0]} ≥${b[1]}`).join(", ") },
    { setting: "First Term", value: RC.TERM_MODES[cfg.term_modes[1]] }, { setting: "Second Term", value: RC.TERM_MODES[cfg.term_modes[2]] },
    { setting: "Third Term", value: RC.TERM_MODES[cfg.term_modes[3]] + (cfg.term_modes[3] === "WEIGHTED" ? ` (${[1, 2, 3].map((t) => cfg.weights[t]).join("/")})` : "") },
    { setting: "Positions", value: [cfg.show.position ? "class position (ties share)" : null, cfg.show.subject_position ? "subject position" : null].filter(Boolean).join(" · ") || "not shown" },
    { setting: "Class statistics", value: cfg.show.class_stats ? "class average, highest, lowest per subject" : "not shown" },
    { setting: "Promotion (Third Term)", value: cfg.promotion.enabled ? `average ≥ ${cfg.promotion.pass_mark}% promoted; ${cfg.promotion.trial_mark}–${cfg.promotion.pass_mark - 1}% on trial${cfg.promotion.required?.length ? `; needs ≥ ${cfg.promotion.required[0].min}% in ${cfg.promotion.required.map((x) => x.subject).join(", ")}` : ""}` : "off" },
    { setting: "Also on the card", value: ["attendance", "age from date of birth", "affective and psychomotor ratings (1–5)", "class teacher and head teacher remarks", "next term date", "signature, stamp, verification code"].join(" · ") },
  ];
}

/** the set-up a configure command will produce (preset start + the sentence's changes). */
function buildNext(cfg, a) {
  let next = structuredClone(a.preset ? RC.PRESETS[a.preset] : cfg);
  const ALIAS = { "1stca": "ca1", firstca: "ca1", ca1: "ca1", "2ndca": "ca2", secondca: "ca2", ca2: "ca2", "3rdca": "ca3", ca3: "ca3", exam: "exam", examination: "exam", test: "test", assignment: "assignment", ca: "ca", project: "project", classwork: "classwork", homework: "homework" };
  if (a.components) next.components = a.components.map((c, i) => { const n = c.label.toLowerCase().replace(/[^a-z0-9]+/g, ""); const existing = cfg.components.find((x) => x.label.toLowerCase().replace(/[^a-z0-9]+/g, "") === n); return { key: existing?.key ?? ALIAS[n] ?? (n || `c${i + 1}`), label: c.label, max: c.max }; });
  if (a.scale) next.scale = a.scale;
  // Edition 12 (§E3): the school's own grading — "A 70, B 60, C 50 …" becomes a custom scale.
  if (a.bands?.length) {
    const b = [...a.bands].sort((x, y) => y.min - x.min);
    if (b.at(-1).min !== 0) b.push({ grade: "F", min: 0, remark: "Fail" });
    next.scale = "CUSTOM";
    next.custom_scale = { name: "School scale (" + b.map((x) => x.grade).join("–") + ")", bands: b.map((x, i) => [x.grade, x.min, x.remark || (i === b.length - 1 ? "Fail" : ["Excellent", "Very Good", "Good", "Credit", "Fair", "Pass"][Math.min(5, Math.round(i * 5 / Math.max(1, b.length - 2)))] ?? "Pass")]) };
  } else if (a.scale && a.scale !== "CUSTOM") delete next.custom_scale;
  for (const t of [1, 2, 3]) if (a[`term${t}_mode`]) next.term_modes = { ...next.term_modes, [t]: a[`term${t}_mode`] };
  if (a.weights) next.weights = { 1: a.weights[0], 2: a.weights[1], 3: a.weights[2] };
  next.show = { ...next.show, ...(a.show_position != null ? { position: a.show_position } : {}), ...(a.show_subject_position != null ? { subject_position: a.show_subject_position } : {}), ...(a.show_class_stats != null ? { class_stats: a.show_class_stats } : {}) };
  if (a.pass_mark != null) next.promotion = { ...next.promotion, pass_mark: a.pass_mark, trial_mark: Math.min(next.promotion.trial_mark, a.pass_mark - 1) };
  if (a.theme) next.theme = a.theme;
  if (a.preset) next.name = RC.PRESETS[a.preset].name; else if (a.components) next.name = next.components.map((c) => `${c.label} ${c.max}`).join(" · ");
  return next;
}

/** Print outputs for a run or a frozen batch (reportcards · broadsheet · broadsheet_csv). */
function fileFor({ cls, session, term, mode }, batch, format, q = {}) {
  const school = batch?.school_json ? { ...R8.school, ...J(batch.school_json, {}) } : R8.school;
  const info = R8.terms[session]?.[term] ?? { name: TN[term] };
  const res = batch ? J(batch.snapshot_json) : R8.compute(cls, session, term, mode);
  const cfg = batch ? J(batch.config_json) : R8.config(cls);
  const codes = batch ? J(batch.codes_json, {}) : {};
  if (format === "broadsheet") return { contentType: "text/html; charset=utf-8", filename: `${cls.arm}-${TN[term]}-broadsheet.html`, body: RC.renderBroadsheet(res, cfg, school, info, { draft: !batch }) };
  if (format === "broadsheet_csv") return { contentType: "text/csv; charset=utf-8", filename: `${cls.arm}-${TN[term]}-broadsheet.csv`, body: RC.broadsheetCsv(res) };
  const rows = q.student ? res.rows.filter((x) => x.student.id === q.student || x.student.name === q.student) : res.rows;
  return { contentType: "text/html; charset=utf-8", filename: `${cls.arm}-${TN[term]}-report-cards${q.student ? "-" + q.student : ""}.html`,
    body: RC.renderCards(res, rows, cfg, school, info, { draft: !batch, docNo: batch?.batch_no ?? null, verify: batch ? (x) => codes[x.student.id] : null, issued: info?.issue_date }) };
}
function batchOfRun(runRow) {
  const ex = get("SELECT response_json FROM cc_execution WHERE run_id=? ORDER BY id DESC LIMIT 1", [runRow.id]);
  const body = J(ex?.response_json, {});
  const recs = body?.record_refs || (body?.results ?? []).flatMap((x) => x.record_refs || []);
  const bid = recs.find((x) => x.entity_type === "rc_batch")?.entity_id;
  return bid ? get("SELECT * FROM rc_batch WHERE id=?", [bid]) : null;
}
function runOutput(runRow, format, q = {}) {
  const a = J(runRow.args_json, {});
  const clsOf = () => (a.class_id ? R8.cls(a.class_id) : null) ?? safeFindClass(a.class_ref ?? "");
  if (runRow.function_name === "publish_report_cards") {
    const b = (a.batch_id ? get("SELECT * FROM rc_batch WHERE id=?", [a.batch_id]) : null) ?? batchOfRun(runRow)
      ?? (() => { const c = clsOf(); return c ? R8.latestBatch(c.dbid, a.session ?? c.session, a.term ?? R8.currentTerm(c)) : null; })();
    return fileFor({ cls: R8.cls(b.class_id), session: b.session, term: b.term, mode: b.mode }, b, format, q);
  }
  const batch = batchOfRun(runRow);
  const cls = clsOf();
  const session = a.session ?? cls?.session;
  const term = a.term ?? (cls ? R8.currentTerm(cls) : 1);
  const cfg = cls ? R8.config(cls) : null;
  const mode = a.mode ?? (batch?.mode ?? (a.kind && a.kind !== "auto" ? MODE_FOR_KIND[a.kind]?.(term) : undefined) ?? cfg?.term_modes?.[term] ?? "TERM_ONLY");
  return fileFor({ cls, session, term, mode }, batch, format, q);
}

/* READ adapters (executeReadRun path) — the answer card uses the generic headline_label shape. */
const E8_EXECUTE = {
  async report_card_settings({ req, args }) {
    const A = resolve8("report_card_settings", args, req.user);
    const { cls, cfg, session } = ctxClass(A, req.user);
    const t = R8.currentTerm(cls);
    return { status: 200, response: { kind: "ANSWER", headline_label: `${cls.arm} report card set-up (${cls.level})`, headline: cfg.name, columns: ["setting", "value"], rows: settingsRows(cfg),
      lineage: lineage8(cls, session, t), follow_ups: [`Show the ${cls.arm} broadsheet`, `Generate report cards for ${cls.arm}`] } };
  },
  async class_broadsheet({ req, args }) {
    const A = resolve8("class_broadsheet", args, req.user);
    const { cls, session, term } = ctxClass(A, req.user);
    const res = R8.compute(cls, session, term, A.mode);
    const ck = R8.check(cls, session, term);
    const sorted = [...res.rows].sort((x, y) => (x.position ?? 999) - (y.position ?? 999));
    const subs = cls.subjects.map((s) => s.name.split(" ")[0].slice(0, 7));
    return { status: 200, response: { kind: "ANSWER",
      headline_label: `${cls.arm} · ${TN[term]} ${session} · ${res.mode_label}`,
      headline: res.summary.class_average != null ? `Class average ${f2(res.summary.class_average)}%` : `${res.summary.complete} of ${res.summary.students} results complete`,
      receipts: res.summary.students, columns: ["pos", "student", ...subs, "average", "grade"],
      rows: sorted.map((x) => ({ pos: x.position ? RC.ordinal(x.position) : "—", student: x.student.name, ...Object.fromEntries(x.subjects.map((s, i) => [subs[i], s.score == null ? (s.missing?.length ? "missing" : "") : res.cumulative ? f2(s.score) : s.score])), average: f2(x.average), grade: x.grade ?? "" })),
      checks: ck, rc: { class_id: cls.dbid, session, term, mode: res.mode },
      lineage: lineage8(cls, session, term), rc_outputs: ["broadsheet", "reportcards"],
      follow_ups: ck.ok ? [`Generate ${TN[term].toLowerCase()} report cards for ${cls.arm}`] : ck.items.filter((i) => i.severity === "error").slice(0, 2).map((i) => `Enter ${cls.arm} ${i.text.split(":")[0]} scores`) } };
  },
  async student_result({ req, args }) {
    const A = resolve8("student_result", args, req.user);
    const { cls, session, term, cfg } = ctxClass(A, req.user);
    const st = R8.findStudent(cls, A.student_ref);
    if (!st) throw CC8("CC-RECORD-NOT-FOUND", `No student "${A.student_ref}" in ${cls.arm}.`, { field: "student_ref" }, 404);
    const res = R8.compute(cls, session, term, A.mode);
    const x = res.rows.find((y) => y.student.id === st.id);
    return { status: 200, response: { kind: "ANSWER",
      headline_label: `${st.name} · ${cls.arm} · ${TN[term]} ${session}${res.cumulative ? " (cumulative)" : ""}`,
      headline: x.average != null ? `${f2(x.average)}% · ${x.grade} ${x.remark} · ${x.position ? RC.ordinal(x.position) + " of " + x.in_class : ""}` : "Result incomplete",
      columns: ["subject", ...(res.mode !== "TERM_ONLY" ? [1, 2].filter((t) => t < term).map((t) => `term ${t}`) : []), ...cfg.components.map((c) => c.label.toLowerCase()), "total", ...(res.cumulative ? ["cumulative"] : []), "grade", "remark"],
      rows: x.subjects.map((s) => ({ subject: s.name, ...Object.fromEntries(s.previous.map((p) => [`term ${p.term}`, p.total ?? "—"])), ...Object.fromEntries(cfg.components.map((c) => [c.label.toLowerCase(), s.components[c.key] ?? "—"])), total: s.term_total ?? "—", ...(res.cumulative ? { cumulative: f2(s.score) } : {}), grade: s.grade ?? "", remark: s.remark ?? "" })),
      totals: { amount: `${x.term_total}` }, rc: { class_id: cls.dbid, session, term, mode: res.mode, student: st.id }, student_card: true,
      extra: { attendance: `${x.present ?? "—"} of ${R8.terms[session]?.[term]?.days_opened ?? "—"} days`, promotion: x.promotion?.text ?? null, remarks: x.remarks.class_teacher || x.suggested.class_teacher },
      lineage: lineage8(cls, session, term), rc_outputs: ["reportcards"],
      follow_ups: [`Show the ${cls.arm} broadsheet`, term > 1 ? `How did ${st.name} do in ${TN[term - 1].toLowerCase()}?` : null].filter(Boolean) } };
  },

  /* ── writes ── */
  async configure_report_card({ req, runRow, args }) {
    const A = resolve8("configure_report_card", args, req.user);
    const { cls } = ctxClass(A, req.user);
    R8.setConfig(cls, A.next, { by: req.user.name, run_no: runRow.run_no });
    return { status: 200, response: { configured: cls.arm, version: R8.config(cls).name },
      record_refs: [{ entity_type: "rc_config", entity_id: cls.dbid, action: "UPDATED", label: `${cls.arm} report card set-up` }],
      effects: [`${cls.arm} now uses: ${A.next.name}`, "Report cards already published are not changed; the next generation uses the new set-up"] };
  },
  async enter_scores({ req, runRow, args, idemKey }) {
    const A = resolve8("enter_scores", args, req.user);
    const { cls, cfg } = ctxClass(A, req.user);
    { // a score above its maximum (or an unknown component) blocks the save (R12)
      const S = cls.scores[A.session]?.[A.term] ?? {};
      const errs = [];
      for (const e of A.entries) for (const [k, v] of Object.entries(e.values)) {
        const c = cfg.components.find((x) => x.key === k);
        if (!c) errs.push(`${e.student}: unknown component ${k}`);
        else if (!["ABS", "EX"].includes(v) && (Number.isNaN(Number(v)) || Number(v) < 0 || Number(v) > c.max)) errs.push(`${e.student}: ${c.label} ${v} is above the maximum of ${c.max}`);
      }
      if (errs.length) throw CC8("CC-VALIDATION", `Saving is blocked: ${errs[0]}${errs.length > 1 ? ` (and ${errs.length - 1} more)` : ""}. Nothing was written.`, { nothing_written: true, errors: errs }, 422);
    }
    const sub = cls.subjects.find((s) => s.id === A.subject_id || s.name === A.subject);
    R8.saveScores(cls, A.session, A.term, sub.dbid, A.entries, runRow.run_no);
    return { status: 200, response: { saved: A.entries.length, subject: A.subject, class: cls.arm, term: A.term },
      record_refs: [{ entity_type: "rc_score", entity_id: cls.dbid, action: "UPDATED", label: `${A.entries.length} ${A.subject} score${A.entries.length === 1 ? "" : "s"} · ${cls.arm}` }],
      effects: [`${A.subject} ${A.component_label} saved for ${A.entries.length} students`, `${A.subject}: completion updated — see the class broadsheet`],
      undo: "previous scores restored" };
  },
  async generate_report_cards({ req, runRow, args }) {
    const A = resolve8("generate_report_cards", args, req.user);
    const { cls } = ctxClass(A, req.user);
    const ck = R8.check(cls, A.session, A.term);
    if (!ck.ok) throw CC8("CC-VALIDATION", `Report cards cannot be generated yet: ${ck.items.filter((i) => i.severity === "error").slice(0, 2).map((i) => i.text).join("; ")}. Nothing was written.`, { nothing_written: true, errors: ck.items.filter((i) => i.severity === "error") }, 422);
    const res = R8.compute(cls, A.session, A.term, A.mode);
    const cfg = structuredClone(R8.config(cls));
    const codes = Object.fromEntries(res.rows.map((x) => [x.student.id, sha(JSON.stringify({ s: x.student.id, a: x.average, t: x.term_total, sub: x.subjects.map((y) => y.score), b: cls.dbid + A.session + A.term })).slice(0, 12).toUpperCase().match(/.{4}/g).join("-")]));
    const b = R8.createBatch({ cls, session: A.session, term: A.term, mode: A.mode, snapshot: res, config: cfg, codes, cards: res.rows.map((x) => x.student.id), by: req.user.name, school: R8.school });
    ccInternals.proofAppend(runRow.id, "SAVING", { module: "Results", record: b.batch_no, frozen: true, note: "snapshot + config + sha256; reprints come from the snapshot, never recomputed" });
    return { status: 200, response: { batch_no: b.batch_no, batch_id: b.id, cards: res.rows.length },
      record_refs: [{ entity_type: "rc_batch", entity_id: b.id, action: "CREATED", label: b.batch_no }],
      effects: [`${res.rows.length} report cards generated for ${cls.arm}`, "Print pack and broadsheet ready", "Not yet visible to parents: publish when checked"],
      undo: "batch can be deleted before publishing" };
  },
  async publish_report_cards({ req, runRow, args }) {
    const A = resolve8("publish_report_cards", args, req.user);
    const b0 = get("SELECT * FROM rc_batch WHERE id=?", [A.batch_id]);
    const b = R8.publish(A.batch_id);
    // parent notice (simulated outbox → notifications, the product's SMS channel in production)
    run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)", [req.user.id, `Report cards published (${b.batch_no})`, `${J(b.cards_json, []).length} report cards published to the parent portal; parents notified by SMS and app.`, "rc_publish"]);
    ccInternals.proofAppend(runRow.id, "PUBLISHED", { batch: b.batch_no, cards: J(b.cards_json, []).length, by: req.user.name });
    return { status: 200, response: { batch_no: b.batch_no, status: "PUBLISHED", cards: J(b.cards_json, []).length },
      record_refs: [{ entity_type: "rc_batch", entity_id: b.id, action: "PUBLISHED", label: `${b.batch_no} · published` }],
      effects: [`${J(b.cards_json, []).length} report cards published to parents`, "Each card carries a verification code that anyone can check"] };
  },
};

const E8_PREVIEW = {
  async configure_report_card({ req, runRow, args, sha: shaFn }) {
    const A = resolve8("configure_report_card", args, req.user);
    const { cls, cfg } = ctxClass(A, req.user);
    const cur = cfg; const next = A.next;
    const sum = next.components.reduce((s, c) => s + c.max, 0);
    const over = [];
    for (const [t, byStudent] of Object.entries(cls.scores[cls.session] ?? {})) for (const [sid, subs] of Object.entries(byStudent)) for (const [subId, row] of Object.entries(subs))
      for (const c of next.components) if (row[c.key] != null && Number(row[c.key]) > c.max) over.push(`T${t} ${cls.students.find((s) => s.id === sid)?.name ?? sid} · ${cls.subjects.find((s) => s.id === subId)?.name ?? subId} ${c.label} ${row[c.key]}`);
    const keysChanged = next.components.map((c) => c.key).join() !== cur.components.map((c) => c.key).join();
    const rows = settingsRows(cur).map((x, i) => ({ setting: x.setting, now: x.value, new: settingsRows(next)[i].value, changed: x.value !== settingsRows(next)[i].value }));
    const model = { function: "configure_report_card", type: "rc_config", title: `Report card set-up · ${cls.arm}`, class_ref: cls.arm, rows, preset: A.preset ?? null,
      components: next.components, scale: next.scale, term1_mode: next.term_modes[1], term2_mode: next.term_modes[2], term3_mode: next.term_modes[3], theme: next.theme };
    const warnings = [sum !== next.total_max ? `Components add up to ${sum}; the total will be capped at ${next.total_max} and any total above it is flagged.` : null,
      over.length ? `${over.length} scores already entered are above the new maxima (e.g. ${over.slice(0, 2).join("; ")}). They will be flagged before report cards can be generated.` : null,
      keysChanged ? "Component names change: scores already entered under the old components stay stored but are not used by this set-up." : null].filter(Boolean);
    return { function: "configure_report_card", action_class: "APPROVE", sha256: shaFn(JSON.stringify(model)), fields: [
        { name: "class_ref", value: cls.arm, source: "typed/spoken", editable: false },
        ...rows.filter((x) => x.changed).map((x) => ({ name: x.setting, value: `${x.now} → ${x.new}`, source: "records → new set-up", editable: false })),
      ], warnings,
      effects: [`${rows.filter((x) => x.changed).length} setting${rows.filter((x) => x.changed).length === 1 ? "" : "s"} change for ${cls.arm}`, "Report cards already published are not changed; the next generation uses the new set-up"],
      model };
  },
  async enter_scores({ req, runRow, args, sha: shaFn }) {
    const A = resolve8("enter_scores", args, req.user);
    const { cls, cfg } = ctxClass(A, req.user);
    const S = cls.scores[A.session]?.[A.term] ?? {};
    const errors = []; const changes = [];
    for (const e of A.entries) for (const [k, v] of Object.entries(e.values)) {
      const c = cfg.components.find((x) => x.key === k); const old = S[e.student_id]?.[A.subject_id]?.[k];
      if (!c) errors.push(`${e.student}: unknown component ${k}`);
      else if (!["ABS", "EX"].includes(v) && (Number.isNaN(Number(v)) || Number(v) < 0 || Number(v) > c.max)) errors.push(`${e.student}: ${c.label} ${v} is above the maximum of ${c.max}`);
      changes.push({ student: e.student, component: c?.label ?? k, old: old ?? "—", new: v, changed: old !== v });
    }
    for (const e of A.entries) { const merged = { ...(S[e.student_id]?.[A.subject_id] ?? {}), ...e.values }; const t = RC.subjectTotal(cfg, merged).total; if (t != null && t > cfg.total_max) errors.push(`${e.student}: total ${t} would exceed ${cfg.total_max}`); }
    const after = cls.students.filter((st) => { const merged = { ...(S[st.id]?.[A.subject_id] ?? {}), ...(A.entries.find((e) => e.student_id === st.id)?.values ?? {}) }; return RC.subjectTotal(cfg, merged).total != null || RC.subjectTotal(cfg, merged).exempt; }).length;
    const model = { function: "enter_scores", type: "rc_scores", title: `${A.subject} · ${A.component_label} · ${cls.arm} · ${TN[A.term]} ${A.session}`,
      class_ref: cls.arm, subject_ref: A.subject, term: A.term, scores: changes.slice(0, 30), max: A.component_key ? cfg.components.find((c) => c.key === A.component_key)?.max : null };
    return { function: "enter_scores", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)), fields: changes.slice(0, 12).map((c) => ({ name: `${c.student} · ${c.component}`, value: `${c.old} → ${c.new}`, source: "typed/spoken", editable: true })),
      warnings: A.unknown?.length ? [`Not found in ${cls.arm}: ${A.unknown.join(", ")}`] : [],
      effects: [`${changes.filter((c) => c.changed).length} score${changes.filter((c) => c.changed).length === 1 ? "" : "s"} saved for ${A.subject} (${A.component_label})`, `${A.subject}: ${after} of ${cls.students.length} students complete after saving`],
      valid: errors.length === 0, errors, model };
  },
  async generate_report_cards({ req, runRow, args, sha: shaFn }) {
    const A = resolve8("generate_report_cards", args, req.user);
    const { cls } = ctxClass(A, req.user);
    const res = R8.compute(cls, A.session, A.term, A.mode);
    const ck = R8.check(cls, A.session, A.term);
    const sorted = [...res.rows].sort((x, y) => (x.position ?? 999) - (y.position ?? 999));
    const model = { function: "generate_report_cards", type: "rc_batch", title: A.label, class_ref: cls.arm, term: A.term, session: A.session, kind: A.kind,
      mode: A.mode, mode_label: RC.TERM_MODES[A.mode], cards: res.rows.length, summary: res.summary,
      students: sorted.slice(0, 30).map((x) => ({ id: x.student.id, name: x.student.name, average: x.average, grade: x.grade, position: x.position ? RC.ordinal(x.position) : "—", promotion: x.promotion?.status ?? null, complete: x.complete })),
      checks_list: ck.items.slice(0, 20) };
    return { function: "generate_report_cards", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)),
      fields: [{ name: "class_ref", value: cls.arm, source: "typed/spoken", editable: false }, { name: "term", value: TN[A.term], source: "typed/spoken", editable: false },
        { name: "mode", value: RC.TERM_MODES[A.mode], source: "the class set-up", editable: false }, { name: "cards", value: res.rows.length, source: "records", editable: false }],
      warnings: ck.items.filter((i) => i.severity !== "error").map((i) => i.text),
      effects: ck.ok ? [`${res.rows.length} report cards for ${cls.arm} (${RC.TERM_MODES[A.mode]})`, `Class average ${f2(res.summary.class_average)}% · highest ${f2(res.summary.highest)}% · ${res.summary.passed} at or above the pass mark`, "Print pack and broadsheet produced from a frozen snapshot; publishing to parents is a separate step"] : ["Fix the errors above, then generate again"],
      valid: ck.ok, errors: ck.items.filter((i) => i.severity === "error").map((i) => `${i.text}${i.where ? " — " + i.where : ""}`), model };
  },
  async publish_report_cards({ req, runRow, args, sha: shaFn }) {
    const A = resolve8("publish_report_cards", args, req.user);
    const b = get("SELECT * FROM rc_batch WHERE id=?", [A.batch_id]);
    const cards = J(b.cards_json, []);
    const model = { function: "publish_report_cards", type: "rc_publish", title: `Publish ${TN[A.term]} report cards · ${A.class_ref}`, class_ref: A.class_ref,
      term: A.term, session: A.session, batch_no: b.batch_no, cards: cards.length, generated_by: b.created_by, status: b.status };
    return { function: "publish_report_cards", action_class: "APPROVE", sha256: shaFn(JSON.stringify(model)),
      fields: [{ name: "batch_no", value: b.batch_no, source: "records", editable: false }, { name: "cards", value: cards.length, source: "records", editable: false }, { name: "status", value: b.status, source: "records", editable: false }],
      warnings: [], effects: [`${cards.length} report cards visible in the parent portal`, `${cards.length} parents notified by SMS and app`, "Each card carries a verification code that anyone can check"],
      valid: b.status !== "PUBLISHED", errors: b.status === "PUBLISHED" ? ["Already published"] : [], model };
  },
};

/* resolve(): kit args → product args (mirrors rc-adapters resolve, incl. edits and did-you-mean). */
function resolve8(fn, a, user) {
  if (fn === "configure_report_card") {
    const { cls, cfg } = ctxClass(a, user);
    return { ...a, class_id: cls.dbid, class_ref: cls.arm, label: `Report card set-up · ${cls.arm}`, next: buildNext(cfg, a) };
  }
  if (fn === "enter_scores") {
    const { cls, session, term, cfg } = ctxClass(a, user);
    const sub = R8.findSubject(cls, a.subject_ref);
    let comp = null;
    if (a.component) { const q = String(a.component).toLowerCase().replace(/[^a-z0-9]/g, ""); comp = cfg.components.find((c) => c.key === q || c.label.toLowerCase().replace(/[^a-z0-9]/g, "") === q || (q.includes("1") && c.key.includes("1")) || (q.includes("2") && c.key.includes("2")) || c.label.toLowerCase().startsWith(q.slice(0, 4)));
      if (!comp) throw CC8("CC-RECORD-NOT-FOUND", `${cls.arm} report cards have no component "${a.component}".`, { field: "component", suggestions: cfg.components.map((c) => ({ value: c.label, label: `${c.label} (/${c.max})` })) }, 404); }
    const unknown = []; const entries = [];
    for (const s of a.scores ?? []) {
      const st = R8.findStudent(cls, s.student_ref); if (!st) { unknown.push(s.student_ref); continue; }
      const values = comp ? { [comp.key]: s.value } : Object.fromEntries(Object.entries(s.values ?? {}).map(([k, v]) => [cfg.components.find((c) => c.key === k || c.label.toLowerCase() === k.toLowerCase())?.key ?? k, v]));
      entries.push({ student_id: st.id, student: st.name, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, /^(abs|ex)$/i.test(String(v)) ? String(v).toUpperCase() : Number(v)])) });
    }
    if (unknown.length && !entries.length) throw CC8("CC-RECORD-NOT-FOUND", `No student "${unknown[0]}" in ${cls.arm}.`, { field: "scores", suggestions: cls.students.slice(0, 6).map((x) => ({ value: x.name, label: x.name })) }, 404);
    return { ...a, class_id: cls.dbid, class_ref: cls.arm, session, term, subject_id: sub.id, subject: sub.name, component_key: comp?.key ?? null, component_label: comp?.label ?? "all components", entries, unknown, label: `${sub.name} ${comp ? comp.label + " " : ""}scores · ${cls.arm} · ${TN[term]}` };
  }
  if (fn === "generate_report_cards") {
    const { cls, term, cfg } = ctxClass(a, user);
    const kind = a.kind ?? "auto";
    const mode = kind === "auto" ? cfg.term_modes[term] : MODE_FOR_KIND[kind](term);
    return { ...a, class_id: cls.dbid, class_ref: cls.arm, session: a.session ?? cls.session, term, kind, mode, label: `${TN[term]} ${["CUMULATIVE_AVERAGE", "WEIGHTED"].includes(mode) ? "cumulative " : ""}report cards · ${cls.arm}` };
  }
  if (fn === "publish_report_cards") {
    const { cls, session, term } = ctxClass(a, user);
    const b = R8.latestBatch(cls.dbid, session, term);
    if (!b) throw CC8("CC-VALIDATION", `No ${TN[term]} report cards have been generated for ${cls.arm} yet. Generate them first.`, { field: "class_ref" });
    return { ...a, class_id: cls.dbid, class_ref: cls.arm, session, term, batch_id: b.id, label: `Publish ${b.batch_no}` };
  }
  return a;
}
function applyEdits8(fn, a, e) {
  if (fn === "configure_report_card") { const n = { ...a, ...e }; n.next = buildNext(R8.config(R8.cls(a.class_id)), n); return n; }
  if (fn === "generate_report_cards") { const n = { ...a, ...e }; const cfg = R8.config(R8.cls(a.class_id)); n.mode = n.kind === "auto" ? cfg.term_modes[n.term] : MODE_FOR_KIND[n.kind](n.term); n.label = `${TN[n.term]} ${["CUMULATIVE_AVERAGE", "WEIGHTED"].includes(n.mode) ? "cumulative " : ""}report cards · ${n.class_ref}`; return n; }
  return { ...a, ...e };
}

/* ============================== §S4 (M31): the six completion commands ============================== */
const DATAURL_OK = (v) => !v || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(v)) && String(v).length <= 420000;
const imgKb = (v) => (String(v ?? "").length ? Math.round((String(v).length - String(v).indexOf(",") - 1) * 3 / 4 / 1024) : 0);
function undoable(runNo, kind, target, before, after) {
  run("INSERT INTO rc_change_log (run_no, kind, target, before_json, after_json) VALUES (?,?,?,?,?)",
    [runNo, kind, target, JSON.stringify(before ?? null), JSON.stringify(after ?? null)]);
}
function restoreRun(runNo) {
  let n = 0;
  for (const h of all("SELECT * FROM rc_change_log WHERE run_no=? ORDER BY id DESC", [runNo])) {
    const before = J(h.before_json, null);
    if (h.kind === "remark") { const [clsId, session, term, sid, which] = h.target.split("|"); run("UPDATE rc_remark SET " + which + "=? WHERE class_id=? AND session=? AND term=? AND student_id=?", [before, clsId, session, term, sid]); }
    else if (h.kind === "domains") { const [clsId, session, term, sid] = h.target.split("|"); run("UPDATE rc_domain SET affective_json=?, psychomotor_json=? WHERE class_id=? AND session=? AND term=? AND student_id=?", [JSON.stringify(before?.affective ?? {}), JSON.stringify(before?.psychomotor ?? {}), clsId, session, term, sid]); }
    else if (h.kind === "branding") { const b = before ?? {}; run(`UPDATE rc_school SET name=COALESCE(?,name), motto=COALESCE(?,motto), address=COALESCE(?,address), head=COALESCE(?,head), theme=COALESCE(?,theme), logo=COALESCE(?,logo), signature=COALESCE(?,signature) WHERE id=1`, [b.name ?? null, b.motto ?? null, b.address ?? null, b.head ?? null, b.theme ?? null, b.logo ?? null, b.signature ?? null]); }
    else if (h.kind === "photo") { const sid = h.target; run("UPDATE rc_student SET photo=? WHERE id=?", [before ?? null, sid]); }
    n++;
  }
  return n;
}
/** the parent chain: parent user → guardian (by email) → students → rc_student. */
function childrenOf(user) {
  if (user.role !== "Parent") return [];
  const g = get("SELECT * FROM guardians WHERE lower(email)=lower(?)", [user.email ?? ""]) ?? get("SELECT * FROM guardians WHERE full_name=?", [user.name]);
  if (!g) return [];
  return all("SELECT * FROM rc_student WHERE student_id IN (SELECT id FROM students WHERE guardian_id=?)", [g.id]);
}
function verifyByCode(code) {
  const clean_code = String(code ?? "").trim().toUpperCase();
  for (const b of all("SELECT * FROM rc_batch WHERE codes_json LIKE ?", [`%${clean_code}%`])) {
    const codes = J(b.codes_json, {});
    const sid = Object.keys(codes).find((k) => codes[k] === clean_code);
    if (!sid) continue;
    const cls = R8.cls(b.class_id);
    const snap = J(b.snapshot_json, {});
    const row = (snap.rows ?? []).find((x) => x.student?.id === sid);
    return { status: b.status, batch_no: b.batch_no, pupil: row?.student?.name ?? sid, class: cls?.arm, term: TN[b.term], session: b.session,
      overall: row?.average != null ? f2(row.average) + "%" : null, grade: row?.grade ?? null, issued: b.published_at ?? null, school: (b.school_json ? { ...R8.school, ...J(b.school_json, {}) } : R8.school).name };
  }
  return null;
}

const M31_EXECUTE = {
  async enter_remarks({ req, runRow, args }) {
    const A = resolveM31("enter_remarks", args, req.user);
    const { cls, session, term } = ctxClass(A, req.user);
    const res = R8.compute(cls, session, term);
    let filled = 0, written = 0;
    const list = A.remarks?.length ? A.remarks : cls.students.map((st) => ({ student_ref: st.name, text: null }));
    for (const e of list) {
      const st = R8.findStudent(cls, e.student_ref); if (!st) continue;
      const cur = get("SELECT * FROM rc_remark WHERE class_id=? AND session=? AND term=? AND student_id=?", [cls.dbid, session, term, st.id]);
      const which = A.kind === "head_teacher" ? "head_teacher" : "class_teacher";
      const suggestion = res.rows.find((x) => x.student.id === st.id)?.suggested?.[which] ?? res.rows.find((x) => x.student.id === st.id)?.remarks?.suggested?.[which] ?? null;
      // suggestions fill only EMPTY remarks; a teacher writes only their own kind
      const next = e.text != null && String(e.text).trim() ? String(e.text).trim() : (A.fill_suggestions && !cur?.[which] && suggestion ? (filled++, suggestion) : null);
      if (next == null) continue;
      const before = cur?.[which] ?? null;
      run(`INSERT INTO rc_remark (class_id, session, term, student_id, class_teacher, head_teacher) VALUES (?,?,?,?,?,?)
        ON CONFLICT (class_id, session, term, student_id) DO UPDATE SET ${which}=excluded.${which}`,
        [cls.dbid, session, term, st.id, which === "class_teacher" ? next : cur?.class_teacher ?? null, which === "head_teacher" ? next : cur?.head_teacher ?? null]);
      undoable(runRow.run_no, "remark", `${cls.dbid}|${session}|${term}|${st.id}|${which}`, before, next);
      written++;
    }
    return { status: 200, response: { saved: written, suggestions_filled: filled, class: cls.arm, term, kind: A.kind },
      record_refs: [{ entity_type: "rc_remark", entity_id: cls.dbid, action: "UPDATED", label: `${written} ${A.kind.replace("_", " ")} remark${written === 1 ? "" : "s"} · ${cls.arm}` }],
      effects: [`${written} remark${written === 1 ? "" : "s"} saved (${A.kind.replace("_", " ")})`, filled ? `${filled} empty remarks filled from each pupil's own result` : "Existing remarks were never overwritten", "The remarks print on the next generated card"], undo: "previous remarks restored" };
  },
  async rate_domains({ req, runRow, args }) {
    const A = resolveM31("rate_domains", args, req.user);
    const { cls, session, term } = ctxClass(A, req.user);
    let saved = 0;
    for (const e of A.ratings ?? []) {
      const st = R8.findStudent(cls, e.student_ref); if (!st) continue;
      const cur = get("SELECT * FROM rc_domain WHERE class_id=? AND session=? AND term=? AND student_id=?", [cls.dbid, session, term, st.id]);
      const before = cur ? { affective: J(cur.affective_json, {}), psychomotor: J(cur.psychomotor_json, {}) } : null;
      const aff = { ...(before?.affective ?? {}), ...(e.affective ?? {}) };
      const psy = { ...(before?.psychomotor ?? {}), ...(e.psychomotor ?? {}) };
      for (const v of [...Object.values(aff), ...Object.values(psy)]) if (!(Number(v) >= 1 && Number(v) <= 5)) throw CC8("CC-VALIDATION", "Ratings are 1–5. Nothing was written.", { nothing_written: true }, 422);
      run(`INSERT INTO rc_domain (class_id, session, term, student_id, affective_json, psychomotor_json) VALUES (?,?,?,?,?,?)
        ON CONFLICT (class_id, session, term, student_id) DO UPDATE SET affective_json=excluded.affective_json, psychomotor_json=excluded.psychomotor_json`,
        [cls.dbid, session, term, st.id, JSON.stringify(aff), JSON.stringify(psy)]);
      undoable(runRow.run_no, "domains", `${cls.dbid}|${session}|${term}|${st.id}`, before, { affective: aff, psychomotor: psy });
      saved++;
    }
    return { status: 200, response: { saved, class: cls.arm, term },
      record_refs: [{ entity_type: "rc_domain", entity_id: cls.dbid, action: "UPDATED", label: `ratings for ${saved} pupil${saved === 1 ? "" : "s"} · ${cls.arm}` }],
      effects: [`${saved} pupil${saved === 1 ? "" : "s"} rated 1–5 (affective + psychomotor)`, "The ratings print on the card"], undo: "previous ratings restored" };
  },
  async update_school_branding({ req, runRow, args }) {
    const A = resolveM31("update_school_branding", args, req.user);
    if (A.logo_dataurl != null && !DATAURL_OK(A.logo_dataurl)) throw CC8("CC-VALIDATION", "The logo must be a PNG, JPEG or WebP image up to 300 KB.", { nothing_written: true }, 422);
    if (A.signature_dataurl != null && !DATAURL_OK(A.signature_dataurl)) throw CC8("CC-VALIDATION", "The signature must be a PNG, JPEG or WebP image up to 300 KB.", { nothing_written: true }, 422);
    const before = { ...R8.school };
    const sets = { name: A.name, motto: A.motto, address: A.address, head: A.head, theme: A.theme, logo: A.logo_dataurl, signature: A.signature_dataurl };
    for (const [k, v] of Object.entries(sets)) if (v != null) run(`UPDATE rc_school SET ${k === "logo" ? "logo" : k === "signature" ? "signature" : k}=? WHERE id=1`, [v]);
    undoable(runRow.run_no, "branding", "school", before, { ...R8.school });
    return { status: 200, response: { updated: Object.keys(sets).filter((k) => sets[k] != null), school: { ...R8.school, logo: R8.school.logo ? "…image" : null, signature: R8.school.signature ? "…image" : null } },
      record_refs: [{ entity_type: "rc_school", entity_id: 1, action: "UPDATED", label: "report card branding" }],
      effects: ["The header (name, motto, address, colour) and the logo/signature change on the NEXT generated cards", "Cards already generated or published keep the branding they were printed with"], undo: "previous branding restored" };
  },
  async set_student_photo({ req, runRow, args }) {
    const A = resolveM31("set_student_photo", args, req.user);
    if (A.photo_dataurl != null && !DATAURL_OK(A.photo_dataurl)) throw CC8("CC-VALIDATION", "The photo must be a PNG, JPEG or WebP image up to 300 KB.", { nothing_written: true }, 422);
    const st = R8.findStudent(null, A.student_ref);
    if (!st) throw CC8("CC-RECORD-NOT-FOUND", `No student "${A.student_ref}".`, { field: "student_ref" }, 404);
    const before = st.photo ?? null;
    run("UPDATE rc_student SET photo=? WHERE id=?", [A.photo_dataurl ?? null, st.id]);
    undoable(runRow.run_no, "photo", st.id, before, A.photo_dataurl ?? null);
    return { status: 200, response: { student: st.name, kb: imgKb(A.photo_dataurl) },
      record_refs: [{ entity_type: "rc_student", entity_id: st.id, action: "UPDATED", label: `photo · ${st.name}` }],
      effects: [`${st.name}'s photo set (${imgKb(A.photo_dataurl)} KB)`, "It prints on the next generated card"], undo: "previous photo restored" };
  },
  async child_report_cards({ req, args }) {
    const kids = childrenOf(req.user);
    if (!kids.length) throw CC8("CC-PERMISSION", "No report cards are linked to your account. Ask the school office.", { who_can: ["the school office"] }, 403);
    const kidFilter = A_child(args).child_ref ? kids.filter((k) => R8.findStudent(null, A_child(args).child_ref)?.id === k.id) : kids;
    const rows = [];
    for (const k of kidFilter) {
      const cls = R8.classes().map((c) => R8.cls(c.id)).find((c) => c.students.some((x) => x.id === k.id));
      if (!cls) continue;
      for (const b of all("SELECT * FROM rc_batch WHERE class_id=? AND status='PUBLISHED' ORDER BY id DESC", [cls.dbid])) {
        const codes = J(b.codes_json, {});
        if (!codes[k.id]) continue;
        const snap = J(b.snapshot_json, {});
        const row = (snap.rows ?? []).find((x) => x.student?.id === k.id);
        rows.push({ child: k.name, batch_no: b.batch_no, term: TN[b.term], session: b.session, overall: row?.average != null ? f2(row.average) + "%" : null, grade: row?.grade ?? null, code: codes[k.id] });
      }
    }
    return { status: 200, response: { kind: "ANSWER", headline_label: "Published report cards · your children", headline: `${rows.length} card${rows.length === 1 ? "" : "s"}`,
      columns: ["child", "term", "session", "overall", "grade", "code"], rows, follow_ups: [], lineage: { source: "Results · parent portal · only PUBLISHED batches", as_of: nowLocal() },
      parent_portal: true, cards: rows } };
  },
  async verify_report_card({ args }) {
    const hit = verifyByCode(A_child(args).code);
    if (!hit) return { status: 200, response: { kind: "ANSWER", headline_label: "Report card verification", headline: "Not recognised", columns: ["result"], rows: [{ result: "Not recognised — no published card carries this code. Check the code on the card." }], follow_ups: [] } };
    const status = hit.status === "PUBLISHED" ? "Genuine — issued by " + hit.school : "Not issued yet (generated but not published)";
    return { status: 200, response: { kind: "ANSWER", headline_label: "Report card verification", headline: status,
      columns: ["pupil", "class", "term", "overall", "batch"], rows: hit.status === "PUBLISHED" ? [{ pupil: hit.pupil, class: hit.class, term: `${hit.term} ${hit.session}`, overall: `${hit.overall} · ${hit.grade}`, batch: hit.batch_no }] : [{ pupil: hit.pupil, class: hit.class, term: hit.term, overall: "—", batch: hit.batch_no }],
      verification: hit, follow_ups: [] } };
  },
};
const A_child = (args) => args ?? {};

const M31_PREVIEW = {
  async enter_remarks({ req, args, sha: shaFn }) {
    const A = resolveM31("enter_remarks", args, req.user);
    const { cls, session, term } = ctxClass(A, req.user);
    const res = R8.compute(cls, session, term);
    const kind = A.kind === "head_teacher" ? "head_teacher" : "class_teacher";
    const rows = (A.remarks?.length ? A.remarks : cls.students.map((st) => ({ student_ref: st.name, text: null }))).slice(0, 30).map((e) => {
      const st = R8.findStudent(cls, e.student_ref) ?? { name: e.student_ref + " (not found)" };
      const cur = get("SELECT * FROM rc_remark WHERE class_id=? AND session=? AND term=? AND student_id=?", [cls.dbid, session, term, st.id]);
      const sug = res.rows.find((x) => x.student.id === st.id)?.suggested?.[kind] ?? res.rows.find((x) => x.student.id === st.id)?.remarks?.suggested?.[kind] ?? null;
      return { pupil: st.name, now: cur?.[kind] ?? "", new: e.text ?? (A.fill_suggestions && !cur?.[kind] && sug ? sug : cur?.[kind] ?? ""), suggestion: sug };
    });
    const model = { function: "enter_remarks", type: "rc_remarks", title: `${kind === "head_teacher" ? "Head Teacher" : "Class Teacher"} remarks · ${cls.arm} · ${TN[term]} ${session}`, class_ref: cls.arm, term, kind, rows, fill_suggestions: !!A.fill_suggestions };
    return { function: "enter_remarks", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)),
      fields: rows.slice(0, 12).map((r) => ({ name: r.pupil, value: `${r.now || "—"} → ${r.new || "—"}`, source: r.new === r.suggestion && !r.now ? "suggested from the pupil's own result" : "typed/spoken", editable: true })),
      warnings: A.kind === "head_teacher" && req.user.role === "Teacher" ? ["Only the Head Teacher writes head teacher remarks."] : [],
      effects: [`${rows.filter((r) => r.new && r.new !== r.now).length} remarks change`, "Suggestions fill only empty remarks; nothing existing is overwritten", "The remarks print on the next generated card"],
      valid: !(A.kind === "head_teacher" && req.user.role === "Teacher"), errors: [], model };
  },
  async rate_domains({ req, args, sha: shaFn }) {
    const A = resolveM31("rate_domains", args, req.user);
    const { cls, session, term } = ctxClass(A, req.user);
    const rows = (A.ratings ?? []).slice(0, 30).map((e) => {
      const st = R8.findStudent(cls, e.student_ref) ?? { name: e.student_ref + " (not found)" };
      const cur = get("SELECT * FROM rc_domain WHERE class_id=? AND session=? AND term=? AND student_id=?", [cls.dbid, session, term, st.id]);
      const aff = { ...(J(cur?.affective_json, {})), ...(e.affective ?? {}) };
      const psy = { ...(J(cur?.psychomotor_json, {})), ...(e.psychomotor ?? {}) };
      return { pupil: st.name, affective: aff, psychomotor: psy, changed: !!e.affective || !!e.psychomotor };
    });
    const model = { function: "rate_domains", type: "rc_domains", title: `Affective & psychomotor ratings · ${cls.arm} · ${TN[term]} ${session}`, class_ref: cls.arm, term, rows, affective_labels: AFFECTIVE, psychomotor_labels: PSYCHOMOTOR };
    return { function: "rate_domains", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)),
      fields: rows.slice(0, 10).map((r) => ({ name: r.pupil, value: Object.entries({ ...r.affective, ...r.psychomotor }).map(([k, v]) => `${k} ${v}`).join(", "), source: "typed/spoken", editable: true })),
      warnings: [], effects: [`${rows.length} pupil${rows.length === 1 ? "" : "s"}: affective areas and psychomotor skills rated 1–5`, "The ratings print on the card"],
      valid: rows.every((r) => [...Object.values(r.affective), ...Object.values(r.psychomotor)].every((v) => Number(v) >= 1 && Number(v) <= 5)),
      errors: rows.some((r) => [...Object.values(r.affective), ...Object.values(r.psychomotor)].some((v) => !(Number(v) >= 1 && Number(v) <= 5))) ? ["Ratings are 1–5"] : [], model };
  },
  async update_school_branding({ req, args, sha: shaFn }) {
    const A = resolveM31("update_school_branding", args, req.user);
    const cur = { ...R8.school };
    const next = { ...cur, ...(A.name ? { name: A.name } : {}), ...(A.motto != null ? { motto: A.motto } : {}), ...(A.address ? { address: A.address } : {}), ...(A.head ? { head: A.head } : {}), ...(A.theme ? { theme: A.theme } : {}), ...(A.logo_dataurl != null ? { logo: "…image" } : {}), ...(A.signature_dataurl != null ? { signature: "…image" } : {}) };
    const rows = Object.keys(next).filter((k) => String(next[k] ?? "") !== String(cur[k] ?? "")).map((k) => ({ setting: k, now: cur[k] ?? "—", new: next[k] ?? "—" }));
    const model = { function: "update_school_branding", type: "rc_branding", title: "Report card branding", rows, header_preview: { name: next.name, motto: next.motto, address: next.address, theme: next.theme, has_logo: !!A.logo_dataurl || !!cur.logo, has_signature: !!A.signature_dataurl || !!cur.signature } };
    const imgKbs = [imgKb(A.logo_dataurl), imgKb(A.signature_dataurl)];
    return { function: "update_school_branding", action_class: "APPROVE", sha256: shaFn(JSON.stringify(model)),
      fields: rows.map((r) => ({ name: r.setting, value: `${r.now} → ${r.new}`, source: "typed/uploaded", editable: true })),
      warnings: imgKbs.some((k) => k > 300) ? ["An image is above 300 KB — resize it in the browser first."] : [],
      effects: ["The header, colour, logo and signature change on the NEXT generated cards", "Cards already generated or published keep the branding they were printed with", "Head Teacher confirms with OTP"],
      valid: imgKbs.every((k) => k <= 300) && (A.logo_dataurl == null || DATAURL_OK(A.logo_dataurl)) && (A.signature_dataurl == null || DATAURL_OK(A.signature_dataurl)),
      errors: [], model };
  },
  async set_student_photo({ req, args, sha: shaFn }) {
    const A = resolveM31("set_student_photo", args, req.user);
    const st = R8.findStudent(null, A.student_ref);
    if (!st) throw CC8("CC-RECORD-NOT-FOUND", `No student "${A.student_ref}".`, { field: "student_ref" }, 404);
    const model = { function: "set_student_photo", type: "rc_photo", title: `Photo · ${st.name}`, student_ref: A.student_ref, kb: imgKb(A.photo_dataurl) };
    return { function: "set_student_photo", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)),
      fields: [{ name: "student_ref", value: st.name, source: "typed/spoken", editable: false }, { name: "photo", value: A.photo_dataurl ? `${imgKb(A.photo_dataurl)} KB image` : "removed", source: "uploaded", editable: true }],
      warnings: [], effects: [`${st.name}'s photo prints on the next generated card`], valid: DATAURL_OK(A.photo_dataurl), errors: [], model };
  },
};
function resolveM31(fn, a, user) {
  if (fn === "enter_remarks" || fn === "rate_domains") {
    const { cls, session, term } = ctxClass(a, user);
    return { ...a, class_id: cls.dbid, session, term, label: `${fn === "enter_remarks" ? "Remarks" : "Ratings"} · ${cls.arm} · ${TN[term]} ${session}` };
  }
  if (fn === "set_student_photo") return { ...a, label: `Photo · ${a.student_ref}` };
  if (fn === "child_report_cards") return { ...a };
  if (fn === "verify_report_card") return { ...a };
  return { ...a };
}

/* permissions + the versioned kit defs → product mirror (the Head Teacher OTP actions are APPROVE). */
const PERM_ROLES8 = {
  "results.view": ["School Admin", "Principal", "Accounts", "Teacher"],
  "results.parent": ["Parent"], "results.remarks": ["School Admin", "Principal", "Teacher"],
  "results.config": ["School Admin", "Principal"],
  "results.scores.enter": ["School Admin", "Principal", "Teacher"],
  "results.generate": ["School Admin", "Principal", "Teacher"],
  "results.publish": ["School Admin", "Principal"],
};
const KIT8_FILES = ["report_card_settings", "class_broadsheet", "student_result", "configure_report_card", "enter_scores", "generate_report_cards", "publish_report_cards",
  "enter_remarks", "rate_domains", "update_school_branding", "set_student_photo", "child_report_cards", "verify_report_card"]; // Edition 9 (§S4): +6
const KIT8_DEFS = KIT8_FILES.map((n) => JSON.parse(readFileSync(join(KIT_DIR, "registry", `${n}.json`), "utf-8")));
const PRODUCT8_DEFS = KIT8_DEFS.map((d) => ({
  name: d.name, version: d.version, module: d.module, action_class: d.action_class,
  description: d.description, required_permission: PERM_ROLES8[d.permission] ?? null,
  editable: d.preview?.editable ?? [], locked: d.preview?.locked ?? [], material: d.preview?.material ?? [],
  examples: d.examples ?? [], connector: d.connector, kit: true,
}));

/* One code path for all commands: E7's set + the seven E8 definitions (21 in the pipeline).
 * The conversation layer gets interpret8 through the same registration (cc6's say route tries it first). */
const cc7 = await import("./commandCentre7.js");   // index.js imports cc7 before cc8, so its exports are complete
const E7_DEFS = cc7.e7Internals?.defs ?? [];       // the two E7 visitor defs (permission-mapped)
const E7_PREVIEW = cc7.e7Internals?.preview ?? {};
const E7_EXECUTE = cc7.e7Internals?.execute ?? {};
// cc6's kit loader mirrors EVERY registry file (21 today), so the E7/E8 twins are replaced by
// their permission-mapped versions here; the E6 core stays exactly as cc6 registered it.
const E7_E8_NAMES = new Set([...E7_DEFS.map((d) => d.name), ...KIT8_DEFS.map((d) => d.name)]);
const E6_CORE_DEFS = e6Internals.PRODUCT6_DEFS.filter((d) => !E7_E8_NAMES.has(d.name));
ccInternals.registerE6({
  defs: [...E6_CORE_DEFS, ...E7_DEFS, ...PRODUCT8_DEFS],
  preview: { ...E7_PREVIEW, ...E8_PREVIEW, ...M31_PREVIEW },
  execute: { ...E7_EXECUTE, ...E8_EXECUTE, ...M31_EXECUTE },
  undo: async ({ req, runRow }) => {
    const e6 = await e6Internals.e6Undo({ req, runRow }); if (e6) return e6;
    if (runRow.function_name === "enter_scores") { const n = R8.restoreScores(runRow.run_no); return { undone: true, note: `Previous scores restored (${n} rows)` }; }
    // Edition 12 (N05/Z05): the set-up is versioned per run — removing this run's version makes the
    // previous set-up (e.g. the WAEC scale) current again; nothing printed changes
    if (runRow.function_name === "configure_report_card") {
      const n = run("DELETE FROM rc_config WHERE run_no=?", [runRow.run_no]).changes;
      if (n) return { undone: true, note: "Previous report card set-up restored", effects: ["Previous report card set-up restored"] };
    }
    if (["enter_remarks", "rate_domains", "update_school_branding", "set_student_photo"].includes(runRow.function_name)) {
      const n = restoreRun(runRow.run_no); return { undone: true, note: `Previous ${runRow.function_name.replace("_", " ")} restored (${n} change${n === 1 ? "" : "s"})` };
    }
    return null;
  },
  priority: ["ask_finance", "get_pending_fees", "admissions_info"],
  interpret: (text, ctx) => interpret8(text, ctx),   // hoisted function declaration below
});
/* ============================== the interpreter (report card phrasings, §R4 examples) ============================== */
/** Report Card Studio phrasings, ported from kit/engine/src/interpreter.js. Runs BEFORE the Edition 6
 *  rules (via the E6X.interpret hook), so "Show the KG 1 third term broadsheet" never becomes a report. */
export function interpret8(text, ctx = {}) {
  const raw = String(text ?? "");
  const t = raw.toLowerCase();
  const call = (fn, args, missing = [], extra = {}) => ({ kind: "call", fn, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null)), missing, ...extra });
  const ngc = raw.match(/\b(creche|nursery|kg|primary|pry|jss|js|sss|ss)\s*-?\s*(\d)\s*-?\s*([a-z]+)?\b/i);
  const ngClass = ngc ? (() => { const lv = { kg: "KG", primary: "Primary", pry: "Primary", jss: "JSS", js: "JSS", sss: "SSS", ss: "SSS", nursery: "Nursery", creche: "Creche" }[ngc[1].toLowerCase()]; const arm = ngc[3] && !/^(report|first|second|third|term|result|broadsheet|maths?|english|exam|test|scores?|class|for|and|the|in|on|to|at|with|from|by|as|is|of|report|card|cards|set|setup|use|scores?)$/i.test(ngc[3]) ? `-${ngc[3].length <= 2 ? ngc[3].toUpperCase() : ngc[3][0].toUpperCase() + ngc[3].slice(1).toLowerCase()}` : ""; return `${lv} ${ngc[2]}${arm}`; })() : undefined;
  const termN = /first term|1st term|term 1(?!\d)|term one/.test(t) ? 1 : /second term|2nd term|term 2(?!\d)|term two/.test(t) ? 2 : /third term|3rd term|term 3(?!\d)|term three|end of (the )?session|session report/.test(t) ? 3 : undefined;
  const rcExtra = { ...(ngClass ? { class_ref: ngClass } : {}), ...(termN ? { term: termN } : {}) };
  if (/report ?cards?|broadsheet|master ?sheet|scores?\b|marks\b|results?\b|grading|cumulative|preset|pass mark|\bca ?[12]\b|1st ca|2nd ca/.test(t) && (ngClass || /report ?card|broadsheet|master ?sheet/.test(t)) && !/remark|rating|domains?|branding|logo|signature|motto|photo|verify|my child|ward/.test(t)) {
    if (/publish|release|send .*parents|make .*visible/.test(t)) return call("publish_report_cards", rcExtra, ngClass ? [] : ["class_ref"]);
    if (/generate|prepare|print|produce|create .*report ?cards?/.test(t)) return call("generate_report_cards", { ...rcExtra, ...(/cumulative|end of (the )?session|session report/.test(t) ? { kind: "cumulative" } : /termly|term only|this term only/.test(t) ? { kind: "termly" } : {}) }, ngClass ? [] : ["class_ref"]);
    if (/set ?up|configure|our own grading|(use|set|make) .*grad(ing|es) .*\b[a-f][1-9]? ?\d{2}|change .*(report card|grading|components?)|(make|set|change|switch) .*(first|second|third|1st|2nd|3rd) term .*(cumulative|termly|term only|weighted)|use the .*preset|\bca ?1\b.*\bexam\b|1st ca.*exam|test.*assignment.*exam|show class average|subject position|pass mark|weighted/.test(t)) {
      const comps = [...raw.matchAll(/(1st ca|2nd ca|3rd ca|first ca|second ca|ca ?[1-3](?!\d)|test(?: ?[1-3](?!\d))?|assignment|project|class ?work|home ?work|exam(?:ination)?)\s*(?:=|:|of|out of|-)?\s*(\d{1,3})\b/gi)]
        .map((x) => ({ label: x[1].replace(/^first ca$/i, "1st CA").replace(/^second ca$/i, "2nd CA").replace(/^ca ?(\d)$/i, (_, d) => `${["", "1st", "2nd", "3rd"][d] ?? d} CA`).replace(/^examination$/i, "Exam").replace(/^\w/, (c) => c.toUpperCase()), max: Number(x[2]) }));
      const a = { ...(ngClass ? { class_ref: ngClass } : {}) };
      if (comps.length) a.components = comps;
      if (/40 ?\/ ?60|40-60/.test(t)) a.preset = "ng-jss-40-60"; else if (/30 ?\/ ?70|30-70/.test(t)) a.preset = "ng-primary-30-70"; else if (/30 ?\/ ?30 ?\/ ?40|weighted/.test(t)) a.preset = "ng-weighted-session"; else if (/sample|test.*assignment.*exam preset/.test(t)) a.preset = "ng-sample-tae";
            const bandList = [...String(text ?? "").matchAll(/\b([A-F][1-9]?)\s*(?:=|:|from|≥|>=|-)?\s*(\d{1,3})\s*%?(?=\s*(?:,|;|\band\b|$|\s+[A-F]\b))/g)].map((x) => ({ grade: x[1], min: Number(x[2]) }));
      if (bandList.length >= 3 && /grading|grades?|scale/.test(t) && !/\b(ca|test|exam|assignment)\b/.test(t)) a.bands = bandList;
      else if (/waec|neco|a1/.test(t)) a.scale = "WAEC"; else if (/a ?- ?f|primary scale|primary grading/.test(t)) a.scale = "PRIMARY_AF"; else if (/early years|descriptive/.test(t)) a.scale = "EARLY_YEARS";
      if (/third term cumulative|cumulative (in|for) (the )?third term|3rd term cumulative/.test(t)) a.term3_mode = "CUMULATIVE_AVERAGE";
      if (/second term cumulative|2nd term cumulative/.test(t)) a.term2_mode = "CUMULATIVE_AVERAGE";
      if (/previous term (totals?|columns?)|show (the )?(1st|first) term total/.test(t)) a.term2_mode = "TERM_WITH_PREVIOUS";
      const w = t.match(/(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{2})/); if (w && /weight/.test(t)) { a.weights = [Number(w[1]), Number(w[2]), Number(w[3])]; a.term3_mode = "WEIGHTED"; }
      if (/class average|highest and lowest|class stat/.test(t)) a.show_class_stats = !/hide|remove|no class/.test(t);
      if (/subject position/.test(t)) a.show_subject_position = !/hide|remove|no subject/.test(t);
      const pm = t.match(/pass mark.*?\b(\d{2})\b(?!\s*\/)/); if (pm) a.pass_mark = Number(pm[1]);
      return call("configure_report_card", a, ngClass ? [] : ["class_ref"]);
    }
    if (/enter|record|input|add|upload|update|correct/.test(t) && /scores?|marks|exam|test|ca|assignment/.test(t)) {
      const SUBJ = /(mathematics|maths?|english(?: language| studies)?|basic science|basic technology|social studies|social habit|civic education|business studies|computer studies|yoruba(?: language)?|igbo|hausa|bible knowledge|speech training|health habit|rhymes|physical health education|phe|colou?ring|french|agric(?:ultural science)?)/i;
      const sub = raw.match(SUBJ)?.[1];
      const comp = raw.match(/\b(1st ca|2nd ca|first ca|second ca|ca ?[12]|test|assignment|exam(?:ination)?)\b/i)?.[1];
      const pairs = [...raw.replace(SUBJ, " ").matchAll(/([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})\s*[:=–-]?\s*(\d{1,3}|ABS|EX)\b/g)].filter((x) => !/^(JSS|SSS|KG|Primary|Nursery|Class|Term|Exam|Test|Enter|Record|Mathematics|English)$/i.test(x[1].split(" ")[0]))
        .map((x) => ({ student_ref: x[1].trim(), value: /^(ABS|EX)$/.test(x[2]) ? x[2] : Number(x[2]) }));
      const a = { ...rcExtra, ...(sub ? { subject_ref: sub } : {}), ...(comp ? { component: comp.replace(/^first ca$/i, "1st CA").replace(/^second ca$/i, "2nd CA") } : {}), ...(pairs.length ? { scores: pairs } : {}) };
      return call("enter_scores", a, ["class_ref", "subject_ref", "scores"].filter((k) => !a[k]));
    }
    if (/how (is|are) .*(calculated|set ?up|configured)|report card settings|grading (system|scale) for/.test(t)) return call("report_card_settings", rcExtra);
    if (/broadsheet|master ?sheet|class results?|results? (for|of) (the )?(class|kg|jss|sss|primary|nursery)|position/.test(t) || (ngClass && !/how did|'s result|remark|rating|domain|branding|logo|signature|motto|photo|verify|my child|ward/.test(t))) return call("class_broadsheet", { ...rcExtra, ...(/cumulative/.test(t) ? { mode: "CUMULATIVE_AVERAGE" } : {}) }, ngClass ? [] : ["class_ref"]);
  }
  // ── Edition 9 (§S4) phrasings: remarks, ratings, branding, photo, parent portal, verification ──
  if (/verify (a )?(printed )?report ?card|check (this|a) report ?card|is this report ?card (genuine|real)/.test(t)) {
    const code = raw.match(/\b([0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4})\b/i)?.[1];
    return call("verify_report_card", { ...(code ? { code } : {}) }, code ? [] : ["code"]);
  }
  if (/my child(?:'s|ren)?|ward's report ?card/.test(t)) return call("child_report_cards", {}, []);
  if (/remark/i.test(t) && /enter|write|add|set|fill/.test(t)) {
    const kind = /head ?teacher/i.test(t) ? "head_teacher" : "class_teacher";
    const seg = raw.includes(":") ? raw.slice(raw.indexOf(":") + 1) : raw;
    const pairs = [...seg.matchAll(/([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})\s+([A-Z][^,;]{5,300})/g)]
      .filter((x) => !/^(Term|First|Second|Third|Class|Head|JSS|SSS|KG)$/i.test(x[1].split(" ")[0]))
      .map((x) => ({ student_ref: x[1].trim(), text: x[2].trim().replace(/[. ]+$/, "") }));
    const filling = /fill|suggest/i.test(t);
    return call("enter_remarks", { ...rcExtra, kind, ...(pairs.length ? { remarks: pairs } : {}), ...(filling ? { fill_suggestions: true } : {}) },
      [...(rcExtra.class_ref ? [] : ["class_ref"]), ...(pairs.length || filling ? [] : ["remarks"])]);
  }
  if (/\brate\b.*\b[1-5]\b|\brating|\bratings?\b|\bdomains?\b|affective|psychomotor/.test(t) && /\brate\b|\bset\b|\benter\b|\bratings?\b|\bdomains?\b/.test(t)) { // word-bounded: "generate hall tickets … 4" must NOT match ("geneRATE")
    const pairs = [...raw.matchAll(/([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})\s+(?:([a-z ]+?)\s+([1-5])[,;]?)*/g)];
    const ratings = [];
    const tail = raw.includes(":") ? raw.slice(raw.indexOf(":") + 1) : raw; // drop the sentence prefix
    for (const m of tail.split(/[,;]/)) {
      const name = m.match(/([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})(?=\s+[a-z])/); if (!name) continue;
      const aff = {}; const psy = {};
      let any = false;
      for (const [k, label] of [...AFFECTIVE, ...PSYCHOMOTOR]) { const mm = m.match(new RegExp(label + "\\s+([1-9])", "i")); if (mm) { (AFFECTIVE.some((a) => a[0] === k) ? aff : psy)[k] = Number(mm[1]); any = true; } } // capture 1–9 so an out-of-range rating reaches the gate and is refused there
      if (!any) continue; // a part without a label+digit pair is not a rating
      ratings.push({ student_ref: name[1].trim(), ...(Object.keys(aff).length ? { affective: aff } : {}), ...(Object.keys(psy).length ? { psychomotor: psy } : {}) });
    }
    return call("rate_domains", { ...rcExtra, ...(ratings.some((r) => r.affective || r.psychomotor) ? { ratings } : {}) },
      [...(rcExtra.class_ref ? [] : ["class_ref"]), ...(ratings.some((r) => r.affective || r.psychomotor) ? [] : ["ratings"])]);
  }
  if (/branding|logo|signature|motto|school header/.test(t)) {
    const mm = raw.match(/motto\s*(?:to|:|=)?\s*["“]?([A-Za-z][^"”]{2,89})["”]?\s*$/i) || raw.match(/motto\s*(?:to|:|=)\s*["“]?([^"”]{2,89})["”]?/i);
    const a = { ...(mm ? { motto: mm[1].trim().replace(/[. ]+$/, "") } : {}) };
    return call("update_school_branding", a, Object.keys(a).length ? [] : ["motto"]);
  }
  if (/photo (for|of)|set .*photo|add .*photo/.test(t)) {
    const who = raw.match(/(?:for|of)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/)?.[1];
    return call("set_student_photo", { ...(who ? { student_ref: who } : {}) }, who ? ["photo_dataurl"] : ["student_ref", "photo_dataurl"]);
  }
  const sr = raw.match(/[Hh]ow did ([A-Z][a-z]+(?:\s[A-Z][a-z]+)?) (?:do|perform)|([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)'s (?:\w+ )*(?:result|report ?card)|(?:result|report ?card) (?:of|for) ([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
  if (sr) { const who = sr[1] ?? sr[2] ?? sr[3]; if (!/^(The|My|Our|This|Class|First|Second|Third|KG|JSS)$/.test(who.split(" ")[0])) return call("student_result", { student_ref: who, ...rcExtra, ...(/cumulative/.test(t) ? { mode: "CUMULATIVE_AVERAGE" } : {}) }); }
  return null; // not a report-card sentence → the Edition 6/7 rules take over
}

/* ============================== §R5/R6: the Studio routes (read-only) + print outputs ============================== */
/* Edition 12 (§E6 N10): the Studio reads share the commands' permissions — Bright Heritage staff
 * (or the Super Admin) only; a parent of that school is closed out exactly like the commands. */
function rcGuard(req, res) {
  const u = req.user;
  if (u.role === "Parent") return res.status(403).json(fail("Report Card Studio is for school staff.", 403)) && false;
  if (u.school === "ngb" || u.role === "School Admin") return true;
  return res.status(403).json(fail("Report Card Studio is set up for Bright Heritage. Choose that school first.", 403)) && false;
}
function visibleClasses(user) {
  const list = R8.classes().map((c) => R8.cls(c.id));
  return user.role === "Teacher" ? list.filter((c) => c.teacher_user_id === user.id) : list;
}
r.get("/rc/classes", requireAuth(), (req, res) => {
  if (!rcGuard(req, res)) return;
  const classes = visibleClasses(req.user).map((c) => {
    const cfg = R8.config(c); const t = R8.currentTerm(c);
    return { id: c.dbid, key: c.id, arm: c.arm, level: c.level, teacher: c.teacher, session: c.session, current_term: t, students: c.students.length,
      subjects: c.subjects.map((s) => ({ id: s.id, name: s.name })),
      config: { name: cfg.name, components: cfg.components, total_max: cfg.total_max, scale: cfg.scale, scale_name: RC.scaleOf(cfg).name, term_modes: cfg.term_modes, term_mode_labels: Object.fromEntries([1, 2, 3].map((x) => [x, RC.TERM_MODES[cfg.term_modes[x]]])) },
      settings: settingsRows(cfg), terms: R8.terms[c.session],
      batches: R8.batches().filter((b) => b.class_id === c.dbid).map((b) => ({ id: b.id, batch_no: b.batch_no, term: b.term, session: b.session, mode: b.mode, mode_label: RC.TERM_MODES[b.mode], status: b.status, cards: J(b.cards_json, []).length, by: b.created_by })) };
  });
  res.json(ok({ school: R8.school, levels: R8.levels, classes }));
});
r.get("/rc/presets", requireAuth(), (req, res) => {
  if (!rcGuard(req, res)) return;
  res.json(ok({ presets: Object.entries(RC.PRESETS).map(([id, p]) => ({ id, name: p.name, components: p.components, scale: p.scale, term_modes: p.term_modes, note: p.note ?? "" })) }));
});
r.get("/rc/grid", requireAuth(), (req, res) => {
  if (!rcGuard(req, res)) return;
  const cls = visibleClasses(req.user).find((c) => c.dbid === +req.query.class_id);
  if (!cls) return res.status(403).json(fail("You cannot open that class.", 403));
  const cfg = R8.config(cls);
  const session = req.query.session ?? cls.session;
  const term = Number(req.query.term ?? R8.currentTerm(cls));
  const sub = cls.subjects.find((s) => s.id === req.query.subject_id) ?? cls.subjects[0];
  const S = cls.scores[session]?.[term] ?? {};
  res.json(ok({ class_id: cls.dbid, arm: cls.arm, session, term, subject: sub, components: cfg.components, total_max: cfg.total_max,
    students: cls.students.map((st) => { const row = S[st.id]?.[sub.id] ?? {}; const tt = RC.subjectTotal(cfg, row); return { id: st.id, name: st.name, values: Object.fromEntries(cfg.components.map((k) => [k.key, row[k.key] ?? null])), total: tt.total, missing: tt.missing ?? [] }; }),
    progress: cls.subjects.map((s) => ({ id: s.id, name: s.name, complete: cls.students.filter((st) => { const tt = RC.subjectTotal(cfg, S[st.id]?.[s.id]); return tt.total != null || tt.exempt; }).length, of: cls.students.length })) }));
});
/* Edition 12 (M44): the Studio screen's school header and the remarks sheet — the same kit
 * routes (rcStudio.school / rcStudio.remarks): computed rows with suggested remarks, the
 * teacher's saved remarks and the affective/psychomotor ratings, per class and term. */
r.get("/rc/school", requireAuth(), (req, res) => {
  if (!rcGuard(req, res)) return;
  res.json(ok({ school: R8.school }));
});
r.get("/rc/remarks", requireAuth(), (req, res) => {
  if (!rcGuard(req, res)) return;
  const cls = visibleClasses(req.user).find((c) => c.dbid === +req.query.class_id) ?? visibleClasses(req.user)[0];
  if (!cls) return res.status(404).json(fail("No class is set up yet. Create one first.", 404));
  const session = req.query.session ?? cls.session;
  const term = Number(req.query.term ?? R8.currentTerm(cls));
  const computed = R8.compute(cls, session, term);
  const rem = cls.remarks[session]?.[term] ?? {};
  const dom = cls.domains[session]?.[term] ?? {};
  res.json(ok({ class_id: cls.dbid, arm: cls.arm, session, term, affective: AFFECTIVE, psychomotor: PSYCHOMOTOR,
    students: computed.rows.map((r) => ({ id: r.student.id, name: r.student.name, average: r.average, grade: r.grade ?? null, position: r.position ?? null,
      suggested: r.suggested, remarks: rem[r.student.id] ?? {}, domains: dom[r.student.id] ?? { affective: {}, psychomotor: {} } })) }));
});
r.get("/rc/batches/:id(\\d+)/outputs/:format", requireAuth(), (req, res) => {
  const b = get("SELECT * FROM rc_batch WHERE id=?", [+req.params.id]);
  if (!b) return res.status(404).json(fail("No such batch", 404));
  if (req.user.role === "Teacher") { const c = get("SELECT teacher_user_id FROM rc_class WHERE id=?", [b.class_id]); if (c?.teacher_user_id !== req.user.id) return res.status(403).json(fail("You cannot open that class.", 403)); }
  const f = fileFor({ cls: R8.cls(b.class_id), session: b.session, term: b.term, mode: b.mode }, b, req.params.format, { student: clean(req.query.student) });
  res.setHeader("Content-Type", f.contentType);
  res.setHeader("Content-Disposition", `inline; filename="${f.filename}"`);
  res.send(f.body);
});
/* draft (before generation) or batch outputs for a run — the same print pack */
r.get("/api/v1/cc/runs/:id(\\d+)/outputs/:format", requireAuth(), (req, res, next) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (runRow.user_id !== req.user.id && !["School Admin", "Principal"].includes(req.user.role)) return res.status(403).json(fail("This run belongs to someone else", 403));
  if (!["reportcards", "broadsheet", "broadsheet_csv"].includes(req.params.format)) return next(); // Edition 9 ops output formats live in commandCentre9.js
  const f = runOutput(runRow, req.params.format, { student: clean(req.query.student) });
  res.setHeader("Content-Type", f.contentType);
  res.setHeader("Content-Disposition", `inline; filename="${f.filename}"`);
  res.send(f.body);
});
/* the sales guide's 8 questions in one call (§10) — Head Teacher only, audited. */
r.post("/rc/school-setup", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  const made = [];
  const session = clean(b.session) || "2025/2026";
  run("INSERT OR IGNORE INTO rc_session (session) VALUES (?)", [session]);
  for (const [t, info] of Object.entries(b.terms ?? {})) {
    const term = Number(t);
    run(`INSERT OR REPLACE INTO rc_term (session, term, name, start, end, days_opened, next_term_begins, issue_date) VALUES (?,?,?,?,?,?,?,?)`,
      [session, term, TN[term] ?? info.name, info.start ?? null, info.end ?? null, info.days_opened ?? null, info.next_term_begins ?? null, info.issue_date ?? null]);
    made.push(`${TN[term] ?? `Term ${term}`} term dates`);
  }
  if (b.school) {
    const s = b.school;
    run(`INSERT OR REPLACE INTO rc_school (id, name, address, motto, head, phone, email, theme) VALUES (1,?,?,?,?,?,?,?)`,
      [s.name ?? R8.school.name, s.address ?? R8.school.address, s.motto ?? R8.school.motto, s.head ?? R8.school.head, s.phone ?? R8.school.phone, s.email ?? R8.school.email, s.theme ?? R8.school.theme]);
    made.push("school header");
  }
  let n = 0;
  for (const cls of b.classes ?? []) {
    const arm = clean(cls.arm); if (!arm) continue;
    let row = get("SELECT * FROM rc_class WHERE arm=?", [arm]);
    if (!row) { run(`INSERT INTO rc_class (key, level, name, arm, teacher, next_class, session, preset, campus_id) VALUES (?,?,?,?,?,?,?,?,?)`,
      [norm(arm), clean(cls.level) || "Primary", clean(cls.name) || arm.replace(/-.*$/, ""), arm, clean(cls.teacher) || null, clean(cls.next_class) || null, clean(cls.session) || session, null, 3]); row = get("SELECT * FROM rc_class WHERE arm=?", [arm]); made.push(`${arm} class`); }
    const c = R8.cls(row.id);
    const next = buildNext(R8.config(c), { ...(cls.components ? { components: cls.components } : {}), ...(cls.scale ? { scale: cls.scale } : {}), ...(cls.term_modes ? { term1_mode: cls.term_modes[1], term2_mode: cls.term_modes[2], term3_mode: cls.term_modes[3] } : {}), ...(cls.pass_mark != null ? { pass_mark: cls.pass_mark } : {}) });
    R8.setConfig(c, next, { by: req.user.name }); n++;
  }
  ccInternals.proofAppend(0, "RC_SCHOOL_SETUP", { by: req.user.name, classes: n, session, terms: Object.keys(b.terms ?? {}).length });
  res.json(ok({ session, classes_configured: n, applied: made, note: "The 8-question set-up: levels/arms, components, scale, term modes, promotion, what to show, term dates, school header." }));
});

/* ============================== golden runner v8 (112 utterances incl. the report card pack) ============================== */
r.post("/api/v1/cc/kit/golden/run8", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const files = [["finance_pilot.jsonl", "e6"], ["held_out_v6.jsonl", "e6"], ["visitor_v7.jsonl", "e7"], ["reportcards_v8.jsonl", "e8"]];
  const ctx = { today: req.body?.anchor || "2026-11-17", context: { lastResultSet: { type: "students", ids: ["s-main-1"] }, lastChannel: "WHATSAPP" } };
  const packs = []; const failures = []; const byLang = {};
  let totalAll = 0, exactAll = 0;
  const lc = (v) => (typeof v === "string" ? v.toLowerCase() : v);
  for (const [f, engine] of files) {
    const lines = readFileSync(join(KIT_DIR, "golden", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    let exact = 0;
    for (const g of lines) {
      const r = engine === "e7" ? (cc7.interpret7(g.utterance, { ...ctx, audience: "visitor" })) : engine === "e8" ? (interpret8(g.utterance, ctx) ?? { kind: "unknown" }) : e6Internals.interpret6(g.utterance, ctx);
      const x = g.expect ?? {}; const bad = [];
      if (x.refuse) { if (r.kind !== "refuse") bad.push(`expected refusal, got ${r.kind} ${r.fn ?? ""}`); }
      else if (x.preflight) {
        if (r.kind !== "call") bad.push("no call");
        else {
          const def = ccInternals.fnDef(r.fn) || e5Internals.e5Def(r.fn);
          const user = { id: 0, name: "golden", role: { TEACHER: "Teacher", PARENT: "Parent", ACCOUNTANT: "Accounts" }[g.as_role] || g.as_role || "Teacher" };
          const pf = ccInternals.preFlight(user, def, r.args ?? {});
          if (pf.verdict !== x.preflight) bad.push(`preflight ${pf.verdict} ≠ ${x.preflight}`);
          if (x.who_can && !(pf.who_can?.length || /can\b/i.test(pf.message || ""))) bad.push("who_can missing");
        }
      } else if (r.kind !== "call" || r.fn !== x.function) bad.push(`fn ${r.fn ?? r.kind} ≠ ${x.function}`);
      else for (const [k, v] of Object.entries(x.args ?? {})) {
        const got = (r.args ?? {})[k];
        if (v === null) { if (got !== undefined && got !== null) bad.push(`${k} should be asked, got ${JSON.stringify(got)}`); else if (!(r.missing ?? []).includes(k)) bad.push(`${k} not flagged missing`); continue; }
        if (typeof v === "string" && v.startsWith("$context.last_result_set")) { if (!r.needs?.context) bad.push(`${k} should come from context`); if (v.includes("filter") && !r.needs?.filter) bad.push("filter missing"); continue; }
        if (typeof v === "string" && v.startsWith("$plan.")) { const cls = (v.match(/\((.+?)\)/) || [])[1]; if (r.needs?.fn !== "get_pending_fees" || (cls && r.needs.args?.class_ref !== cls)) bad.push(`${k} should come from get_pending_fees(${cls ?? ""})`); continue; }
        if (v === "$context.channel") { if (got !== "WHATSAPP") bad.push("channel should come from context"); continue; }
        if (k === "reason") { if (!got) bad.push("reason missing"); continue; }
        if (Array.isArray(v)) {
          const normList = (x) => JSON.stringify([...(x ?? [])].map((y) => (y && typeof y === "object" ? y.student_ref ?? JSON.stringify(y) : y)));
          if (normList(got) !== normList(v)) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`);
          continue;
        }
        if (typeof v === "object" ? JSON.stringify(got) !== JSON.stringify(v) : lc(got) !== lc(v)) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`);
      }
      byLang[g.lang] = byLang[g.lang] ?? [0, 0]; byLang[g.lang][1]++;
      if (!bad.length) { exact++; byLang[g.lang][0]++; } else failures.push({ pack: f.replace(".jsonl", ""), id: g.id, utterance: g.utterance, problems: bad.join("; ") });
    }
    totalAll += lines.length; exactAll += exact;
    packs.push({ pack: f.replace(".jsonl", ""), total: lines.length, exact, rate: +((exact / lines.length) * 100).toFixed(1) });
  }
  const rate = exactAll / totalAll;
  res.json(ok({ interpreter: INTERPRETER8, packs, total: totalAll, exact: exactAll, byLang: Object.fromEntries(Object.entries(byLang).map(([k, [a, b]]) => [k, `${a}/${b}`])),
    rate: +(rate * 100).toFixed(1), gate: { required: ">= 95%", passed: rate >= 0.95 }, failures: failures.slice(0, 25) }));
});

/* ── §S4: public verification (no sign-in) and the parent portal ── */
r.get("/rc/verify", (req, res) => {
  const hit = verifyByCode(clean(req.query.code));
  if (!hit) return res.json(ok({ status: "NOT_RECOGNISED", message: "Not recognised — no published card carries this code. Check the code on the card." }));
  if (hit.status !== "PUBLISHED") return res.json(ok({ status: "GENERATED", message: "Not issued yet — this card was generated but has not been published." }));
  res.json(ok({ status: "PUBLISHED", school: hit.school, pupil: hit.pupil, class: hit.class, term: hit.term, session: hit.session, overall: hit.overall, grade: hit.grade, batch: hit.batch_no, issued: hit.issued }));
});
r.get("/rc/verify.html", (req, res) => {
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verify a report card · LearnX</title><style>
:root{--bg:#F4F6FB;--surface:#fff;--line:#E3E8F2;--ink:#14244A;--muted:#6A7899;--green:#17885C;--greens:#E5F5EE;--amber:#A86A0C;--ambers:#FFF5E0;--red:#C93C3C;--reds:#FDECEC}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 Inter,system-ui,sans-serif}
.wrap{max-width:520px;margin:0 auto;padding:24px 16px 48px}.logo{font-weight:800;font-size:20px}.logo b{color:#E8833A}
.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:18px;margin-top:14px}
h1{font-size:19px;margin:2px 0 4px}.mut{color:var(--muted);font-size:13px}
input{width:100%;border:1.5px solid var(--line);border-radius:9px;padding:11px 12px;font:inherit}
button{border:0;border-radius:9px;padding:11px 18px;font-weight:600;background:#2F57E4;color:#fff;cursor:pointer;margin-top:10px;width:100%}
.banner{border-radius:12px;padding:16px;margin-top:14px}.ok{background:var(--greens)}.warn{background:var(--ambers)}.bad{background:var(--reds)}
table{width:100%;border-collapse:collapse;font-size:14px;margin-top:6px}th{text-align:left;color:var(--muted);font-weight:600;width:42%;padding:6px 0;border-bottom:1px solid var(--line)}td{padding:6px 0;border-bottom:1px solid var(--line)}
</style></head><body><div class="wrap"><div class="logo">learn<b>X</b> <span style="font-weight:500;font-size:13px;color:var(--muted)">Report Card Studio</span></div>
<div class="card"><h1>Verify a report card</h1><p class="mut">Type the verification code printed at the foot of the card. No sign-in needed.</p>
<input id="code" placeholder="e.g. 4F2A-9B31-C05D" autocomplete="off"><button onclick="check()">Check</button><div id="out"></div></div></div>
<script>
const e=v=>String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
async function check(){
  const code=document.getElementById('code').value.trim();
  const out=document.getElementById('out');
  if(!code){out.innerHTML='';return;}
  const r=await fetch('/rc/verify?code='+encodeURIComponent(code));const j=await r.json();
  const d=j.data??j;
  if(d.status==='PUBLISHED'){out.innerHTML='<div class="banner ok"><h1>Genuine ✓</h1><p class="mut">issued by '+e(d.school)+'</p><table>'+
    [['Pupil',d.pupil],['Class',d.class],['Term',d.term+' '+d.session],['Overall',d.overall+' · '+d.grade],['Batch',d.batch]].map(([k,v])=>'<tr><th>'+e(k)+'</th><td>'+e(v)+'</td></tr>').join('')+'</table></div>';}
  else if(d.status==='GENERATED'){out.innerHTML='<div class="banner warn"><h1>Not issued yet</h1><p>'+e(d.message)+'</p></div>';}
  else {out.innerHTML='<div class="banner bad"><h1>Not recognised</h1><p>'+e(d.message)+'</p></div>';}
}
const q=new URLSearchParams(location.search).get('code');if(q){document.getElementById('code').value=q;check();}
</script></body></html>`;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(page);
});
/* parent portal: the parent's own children, only PUBLISHED batches (the child_report_cards command uses the same chain) */
r.get("/rc/parent", requireAuth(), (req, res) => {
  if (req.user.role !== "Parent") return res.status(403).json(fail("The parent portal is for parent accounts.", 403));
  const kids = childrenOf(req.user);
  const cards = [];
  for (const k of kids) {
    const cls = R8.classes().map((c) => R8.cls(c.id)).find((c) => c.students.some((x) => x.id === k.id));
    if (!cls) continue;
    for (const b of all("SELECT * FROM rc_batch WHERE class_id=? AND status='PUBLISHED' ORDER BY id DESC", [cls.dbid])) {
      const codes = J(b.codes_json, {}); if (!codes[k.id]) continue;
      const snap = J(b.snapshot_json, {});
      const row = (snap.rows ?? []).find((x) => x.student?.id === k.id);
      cards.push({ child: k.name, batch_no: b.batch_no, term: TN[b.term], session: b.session, overall: row?.average != null ? f2(row.average) + "%" : null, grade: row?.grade ?? null, code: codes[k.id], url: `/rc/batches/${b.id}/outputs/reportcards?student=${encodeURIComponent(k.id)}` });
    }
  }
  res.json(ok({ children: kids.map((k) => k.name), cards }));
});

/* the E8 kit assets landed with this module: 7 definitions + the golden pack */
try {
  for (const f of KIT8_FILES) {
    const src = join(KIT_DIR, "registry", `${f}.json`);
    if (!existsSync(src)) { console.warn(`[cc8] missing registry def ${f}.json`); continue; }
  }
  e5Internals.reloadKit();   // the 7 definitions become enabled (their adapters are registered above)
  const t0 = Date.now();
  const kg = R8.cls("kg1-gold");
  const r1 = R8.compute(kg, "2025/2026", 1).rows.find((x) => x.student.id === "BH93168");
  if (r1?.term_total !== 694 || r1?.average !== 69.4) throw new Error(`anchor mismatch: ${r1?.term_total}/${r1?.average}`);
  run(`INSERT OR REPLACE INTO cc_connector_health (connector, module, endpoint, used_by, status, last_test_at, latency_ms, error)
    VALUES ('results.engine', 'Results', 'Report Card Studio engine (computeTerm + checks)', ?, 'GREEN', ?, ?, NULL)`,
    [JSON.stringify(KIT8_FILES), nowLocal(), Date.now() - t0]);
  console.log(`[cc8] Edition 8 layer up: ${E6_CORE_DEFS.length + E7_DEFS.length + PRODUCT8_DEFS.length} kit defs in the pipeline · results.engine GREEN · anchors verified (694 · 69.40 · B3)`);
} catch (e) {
  console.error("[cc8] boot:", e.message);
  try { run(`INSERT OR REPLACE INTO cc_connector_health (connector, module, endpoint, used_by, status, last_test_at, error) VALUES ('results.engine', 'Results', 'Report Card Studio engine', '[]', 'RED', ?, NULL, ?)`, [nowLocal(), e.message]); } catch { }
}

export const e8Internals = { R8, resolve8, applyEdits8, buildNext, settingsRows, fileFor, interpret8, JSS_MATH_EXAM, NG_TERMS, restoreRun };
/* Edition 9: the full adapter set (defs + preview + execute incl. the §S4 completion commands),
 * re-exported so commandCentre9.js can register the merged E6+E7+E8+OPS pipeline in one call. */
export const e8InternalsFull = {
  defs: PRODUCT8_DEFS,
  preview: { ...E8_PREVIEW, ...M31_PREVIEW },
  execute: { ...E8_EXECUTE, ...M31_EXECUTE },
  resolveM31,
};
export default r;

