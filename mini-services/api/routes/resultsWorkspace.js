// Results workspace — examinations, marks entry, review, calculation, promotion, publishing and
// report cards in ONE flow, for any country's format (India CBSE/ICSE/State, Nigeria WAEC/Primary,
// Ghana, Kenya, UK, US, or the school's own). Mounted at /api/rw.
//
// Term path:  Set up (scheme + classes) → Enter (score sheets per subject + a general sheet per
// class) → Review (submit / return / approve) → Calculate (totals, grades, positions) → Publish
// (release desk, print centre). Everything is stored in rw_* tables over the real classes,
// students and subjects, so it survives restarts and shows the same data everywhere.
import { Router } from "express";
import * as XLSX from "xlsx";
import { createHash, randomBytes } from "node:crypto";
import { db, q, q1, run, requireAuth, audit } from "../lib/db.js";
import { cardsPdf } from "../lib/rw-pdf.js";
import { zipStore } from "../lib/xlsx.js";

const r = Router();
const ADMIN = ["School Admin", "Principal", "Registrar", "Super Admin", "HOD", "Vice Principal", "Academic Coordinator"];
const isAdmin = (u) => ADMIN.includes(u?.role);
const ENGINE = "1.2.0";
const now = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const J = (s, d) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };

/* ─────────────────────────────── formats by country ─────────────────────────────── */
const R5 = ["Excellent", "Very Good", "Good", "Fair", "Poor"];
const SCALES = {
  cbse8: [["A1", 91, "Outstanding"], ["A2", 81, "Excellent"], ["B1", 71, "Very Good"], ["B2", 61, "Good"], ["C1", 51, "Above Average"], ["C2", 41, "Average"], ["D", 33, "Pass"], ["E", 0, "Needs Improvement", 1]],
  icse: [["A+", 90, "Distinction"], ["A", 75, "Very Good"], ["B", 60, "Good"], ["C", 45, "Satisfactory"], ["D", 33, "Pass"], ["E", 0, "Fail", 1]],
  ka: [["A+", 90, "Outstanding"], ["A", 80, "Excellent"], ["B+", 70, "Very Good"], ["B", 60, "Good"], ["C+", 50, "Average"], ["C", 35, "Pass"], ["F", 0, "Fail", 1]],
  waec: [["A1", 75, "Excellent"], ["B2", 70, "Very Good"], ["B3", 65, "Good"], ["C4", 60, "Credit"], ["C5", 55, "Credit"], ["C6", 50, "Credit"], ["D7", 45, "Pass"], ["E8", 40, "Pass"], ["F9", 0, "Fail", 1]],
  ngpri: [["A", 70, "Excellent"], ["B", 60, "Very Good"], ["C", 50, "Good"], ["D", 45, "Fair"], ["E", 40, "Poor"], ["F", 0, "Fail", 1]],
  early: [["Outstanding", 85, "Exceeds expectations"], ["Excellent", 70, "Secure"], ["Good", 55, "Developing well"], ["Developing", 40, "Emerging"], ["Beginning", 0, "Needs support"]],
  ghana: [["1", 80, "Highest"], ["2", 70, "Higher"], ["3", 65, "High"], ["4", 60, "High Average"], ["5", 55, "Average"], ["6", 50, "Low Average"], ["7", 45, "Low"], ["8", 40, "Lower"], ["9", 0, "Lowest", 1]],
  kcse: [["A", 80, "Excellent"], ["A-", 75, "Very Good"], ["B+", 70, "Good"], ["B", 65, "Good"], ["B-", 60, "Fairly Good"], ["C+", 55, "Average"], ["C", 50, "Average"], ["C-", 45, "Below Average"], ["D+", 40, "Weak"], ["D", 35, "Weak"], ["D-", 30, "Poor"], ["E", 0, "Very Poor", 1]],
  cbc: [["EE", 75, "Exceeding expectations"], ["ME", 50, "Meeting expectations"], ["AE", 25, "Approaching expectations"], ["BE", 0, "Below expectations", 1]],
  gcse: [["9", 90, "Exceptional"], ["8", 80, "Excellent"], ["7", 70, "Strong"], ["6", 60, "Good"], ["5", 50, "Strong pass"], ["4", 40, "Standard pass"], ["3", 30, "Below pass", 1], ["2", 20, "Weak", 1], ["1", 10, "Very weak", 1], ["U", 0, "Ungraded", 1]],
  usa: [["A", 90, "Excellent"], ["B", 80, "Good"], ["C", 70, "Satisfactory"], ["D", 60, "Passing"], ["F", 0, "Failing", 1]],
  ukks: [["GD", 80, "Greater depth"], ["EXS", 60, "Expected standard"], ["WTS", 40, "Working towards"], ["PKS", 0, "Pre-key stage", 1]],
  usstd: [["4", 85, "Exceeds the standard"], ["3", 70, "Meets the standard"], ["2", 50, "Approaching the standard"], ["1", 0, "Beginning", 1]],
};
const scaleOf = (k) => (SCALES[k] || SCALES.cbse8).map(([g, min, rr, fail]) => ({ g, min, r: rr, fail: !!fail }));
const C = (key, label, max) => ({ key, label, max });
const T = (key, country, name, desc, comps, scale, traits, rating, extra = {}) => ({ key, country, name, desc, components: comps, scale, traits, rating, report_mode: "term", ...extra });
const NG_TRAITS = ["Punctuality", "Neatness", "Politeness", "Attentiveness", "Honesty", "Teamwork"];
export const COUNTRIES = [
  { code: "IN", name: "India", flag: "🇮🇳", terms: ["Term 1", "Term 2"], arm: "Section", templates: [
    T("in-cbse-sec", "IN", "CBSE Secondary (Classes 6–10)", "Periodic test 10 · Notebook 5 · Subject enrichment 5 · Term exam 80 · CBSE 8-point grades", [C("pt", "PT", 10), C("nb", "NB", 5), C("se", "SE", 5), C("ex", "Exam", 80)], "cbse8", ["Work Education", "Art Education", "Health & Physical Education", "Discipline"], ["A", "B", "C"]),
    T("in-cbse-pri", "IN", "CBSE Primary (Classes 1–5)", "Assessment 1 · 20 · Assessment 2 · 20 · Term exam 60 · CBSE 8-point grades", [C("a1", "A1", 20), C("a2", "A2", 20), C("ex", "Exam", 60)], "cbse8", ["Work Education", "Art Education", "Health & Physical Education", "Discipline"], ["A", "B", "C"]),
    T("in-pre", "IN", "Pre-primary (KG) — descriptive", "Observation 50 · Activities 50 · descriptive bands, no fail", [C("ob", "Observation", 50), C("ac", "Activities", 50)], "early", ["Listening", "Speaking", "Fine motor skills", "Social skills"], ["Always", "Usually", "Sometimes", "Rarely"]),
    T("in-icse", "IN", "ICSE / CISCE", "Internal assessment 20 · Exam 80 · CISCE bands", [C("ia", "Internal", 20), C("ex", "Exam", 80)], "icse", ["Conduct", "Leadership", "SUPW", "Physical Education"], ["A", "B", "C", "D"]),
    T("in-ka", "IN", "Karnataka State Board", "Formative 20 · Summative 80 · State grades", [C("fa", "FA", 20), C("sa", "SA", 80)], "ka", ["Conduct", "Cleanliness", "Co-curricular", "Discipline"], ["A", "B", "C"]),
  ] },
  { code: "NG", name: "Nigeria", flag: "🇳🇬", terms: ["First Term", "Second Term", "Third Term"], arm: "Class arm", templates: [
    T("ng-jss", "NG", "JSS 1–3 · WAEC style", "1st CA 20 · 2nd CA 20 · Exam 60 · A1–F9", [C("ca1", "CA1", 20), C("ca2", "CA2", 20), C("ex", "Exam", 60)], "waec", NG_TRAITS, R5),
    T("ng-sss", "NG", "SSS 1–3 · WASSCE style", "CA1 10 · CA2 10 · CA3 20 · Exam 60 · A1–F9", [C("ca1", "CA1", 10), C("ca2", "CA2", 10), C("ca3", "CA3", 20), C("ex", "Exam", 60)], "waec", NG_TRAITS, R5),
    T("ng-pri", "NG", "Primary 1–6", "CA1 15 · CA2 15 · Exam 70 · A–F", [C("ca1", "CA1", 15), C("ca2", "CA2", 15), C("ex", "Exam", 70)], "ngpri", NG_TRAITS, R5),
    T("ng-early", "NG", "Nursery / KG", "Test 30 · Assignment 20 · Exam 50 · descriptive", [C("ts", "Test", 30), C("as", "Assignment", 20), C("ex", "Exam", 50)], "early", ["Listening", "Neatness", "Sharing", "Fine motor skills"], R5),
    T("ng-jss-cum", "NG", "JSS · Third-term cumulative", "CA1 20 · CA2 20 · Exam 60, with First and Second Term totals and the cumulative average", [C("ca1", "CA1", 20), C("ca2", "CA2", 20), C("ex", "Exam", 60)], "waec", NG_TRAITS, R5, { report_mode: "cumulative" }),
  ] },
  { code: "GH", name: "Ghana", flag: "🇬🇭", terms: ["First Term", "Second Term", "Third Term"], arm: "Class", templates: [
    T("gh-kg", "GH", "Kindergarten (KG 1–2)", "Class activities 40 · End-of-term 60 · descriptive bands", [C("ca", "Activities", 40), C("ex", "End of term", 60)], "early", ["Listening", "Sharing", "Fine motor skills", "Creativity"], R5),
    T("gh-pri", "GH", "Primary (Basic 1–6)", "Class score 30 · Exam 70 · grades 1–9", [C("cs", "Class score", 30), C("ex", "Exam", 70)], "ghana", ["Conduct", "Attitude", "Interest", "Punctuality"], R5),
    T("gh-jhs", "GH", "JHS · BECE style", "Class exercises 15 · Project 15 · Exam 70 · grades 1–9", [C("cw", "Class", 15), C("pj", "Project", 15), C("ex", "Exam", 70)], "ghana", ["Conduct", "Attitude", "Interest", "Punctuality"], R5),
    T("gh-shs", "GH", "SHS · WASSCE style", "Class score 30 · Exam 70 · A1–F9", [C("cs", "Class score", 30), C("ex", "Exam", 70)], "waec", ["Conduct", "Attitude", "Leadership", "Punctuality"], R5),
  ] },
  { code: "KE", name: "Kenya", flag: "🇰🇪", terms: ["Term 1", "Term 2", "Term 3"], arm: "Stream", templates: [
    T("ke-pp", "KE", "CBC · Pre-primary (PP1–PP2)", "Observation 50 · Activities 50 · EE / ME / AE / BE", [C("ob", "Observation", 50), C("ac", "Activities", 50)], "cbc", ["Communication", "Self-efficacy", "Creativity", "Learning to learn"], ["EE", "ME", "AE", "BE"]),
    T("ke-cbc-pri", "KE", "CBC · Primary (Grades 1–6)", "Formative 40 · Summative 60 · EE / ME / AE / BE", [C("fo", "Formative", 40), C("su", "Summative", 60)], "cbc", ["Communication", "Collaboration", "Critical thinking", "Digital literacy"], ["EE", "ME", "AE", "BE"]),
    T("ke-cbc", "KE", "CBC · Junior School", "Formative 40 · Summative 60 · EE / ME / AE / BE", [C("fo", "Formative", 40), C("su", "Summative", 60)], "cbc", ["Communication", "Collaboration", "Critical thinking", "Citizenship"], ["EE", "ME", "AE", "BE"]),
    T("ke-844", "KE", "Secondary · KCSE 12-point", "CAT 1 15 · CAT 2 15 · End-term 70 · A–E", [C("c1", "CAT1", 15), C("c2", "CAT2", 15), C("et", "End-term", 70)], "kcse", ["Discipline", "Punctuality", "Neatness", "Leadership"], R5),
  ] },
  { code: "GB", name: "United Kingdom", flag: "🇬🇧", terms: ["Autumn Term", "Spring Term", "Summer Term"], arm: "Form", templates: [
    T("uk-eyfs", "GB", "Early Years (EYFS)", "Observation 50 · Activities 50 · descriptive bands", [C("ob", "Observation", 50), C("ac", "Activities", 50)], "early", ["Personal & social", "Communication", "Physical development", "Understanding the world"], ["Exceeding", "Expected", "Emerging"]),
    T("uk-ks2", "GB", "Primary · Key Stage 1–2", "Teacher assessment 40 · Test 60 · GD / EXS / WTS", [C("ta", "Teacher", 40), C("ts", "Test", 60)], "ukks", ["Effort", "Behaviour", "Homework", "Reading at home"], ["Outstanding", "Good", "Requires improvement", "Concern"]),
    T("uk-ks3", "GB", "Key Stage 3 (Years 7–9)", "Classwork 30 · Assessment 70 · GD / EXS / WTS", [C("cw", "Classwork", 30), C("as", "Assessment", 70)], "ukks", ["Effort", "Behaviour", "Homework", "Organisation"], ["Outstanding", "Good", "Requires improvement", "Concern"]),
    T("uk-gcse", "GB", "GCSE (9–1)", "Coursework 30 · Mock exam 70 · grades 9–1", [C("cw", "Coursework", 30), C("mk", "Mock", 70)], "gcse", ["Effort", "Behaviour", "Homework", "Organisation"], ["Outstanding", "Good", "Requires improvement", "Concern"]),
  ] },
  { code: "US", name: "United States", flag: "🇺🇸", terms: ["Semester 1", "Semester 2"], arm: "Homeroom", templates: [
    T("us-k", "US", "Kindergarten · standards-based", "Classwork 50 · Assessment 50 · 4 / 3 / 2 / 1", [C("cw", "Classwork", 50), C("as", "Assessment", 50)], "usstd", ["Follows directions", "Works with others", "Fine motor", "Self-control"], ["Consistently", "Usually", "Sometimes", "Rarely"]),
    T("us-elem", "US", "Elementary · standards-based", "Classwork 40 · Assessment 60 · 4 / 3 / 2 / 1", [C("cw", "Classwork", 40), C("as", "Assessment", 60)], "usstd", ["Effort", "Participation", "Conduct", "Organization"], ["Consistently", "Usually", "Sometimes", "Rarely"]),
    T("us-letter", "US", "Letter grades (A–F)", "Classwork 20 · Homework 10 · Quizzes 20 · Final 50", [C("cw", "Classwork", 20), C("hw", "Homework", 10), C("qz", "Quizzes", 20), C("fn", "Final", 50)], "usa", ["Effort", "Participation", "Conduct", "Organization"], ["Excellent", "Satisfactory", "Needs improvement"]),
  ] },
];
const TEMPLATES = Object.fromEntries(COUNTRIES.flatMap((c) => c.templates.map((t) => [t.key, t])));
/* Which format each class level uses when a country is applied: early years, primary,
   lower secondary (Grades 6–8 / JSS / KS3) and upper secondary (Grades 9+ / SSS / GCSE). */
const BANDS = {
  IN: { early: "in-pre", primary: "in-cbse-pri", lower: "in-cbse-sec", upper: "in-cbse-sec" },
  NG: { early: "ng-early", primary: "ng-pri", lower: "ng-jss", upper: "ng-sss" },
  GH: { early: "gh-kg", primary: "gh-pri", lower: "gh-jhs", upper: "gh-shs" },
  KE: { early: "ke-pp", primary: "ke-cbc-pri", lower: "ke-cbc", upper: "ke-844" },
  GB: { early: "uk-eyfs", primary: "uk-ks2", lower: "uk-ks3", upper: "uk-gcse" },
  US: { early: "us-k", primary: "us-elem", lower: "us-letter", upper: "us-letter" },
};
const BAND_LABEL = { early: "Early years", primary: "Primary", lower: "Lower secondary", upper: "Upper secondary" };
const bandOf = (orderNo) => (orderNo <= 2 ? "early" : orderNo <= 7 ? "primary" : orderNo <= 10 ? "lower" : "upper");
/* Card look per country — the PDF and the on-screen previews both read this. */
export const CARD_STYLE = {
  IN: { accent: "#1B2B6E", title: "Report Card", traits: "Co-scholastic areas", ct: "Class teacher's remarks", pr: "Principal's remarks" },
  NG: { accent: "#0B6B3A", title: "Terminal Report Sheet", traits: "Affective & psychomotor domain", ct: "Form teacher's comment", pr: "Head teacher's comment" },
  GH: { accent: "#8A1C1C", title: "Terminal Report", traits: "Conduct & attitude", ct: "Class teacher's remarks", pr: "Head teacher's remarks" },
  KE: { accent: "#7A2E0E", title: "Learner Progress Report", traits: "Core competencies & values", ct: "Class teacher's comment", pr: "Head teacher's comment" },
  GB: { accent: "#3B2A6B", title: "School Report", traits: "Attitude to learning", ct: "Form tutor's comment", pr: "Headteacher's comment" },
  US: { accent: "#0F4C81", title: "Report Card", traits: "Learning behaviors", ct: "Homeroom teacher's comment", pr: "Principal's comment" },
};
const countryOf = (code) => COUNTRIES.find((c) => c.code === code) || COUNTRIES[0];

/* ─────────────────────────────── schema + seed ─────────────────────────────── */
let ready = false;
function ensure() {
  if (ready) return;
  db.exec(`
  CREATE TABLE IF NOT EXISTS rw_meta (k TEXT PRIMARY KEY, v TEXT);
  CREATE TABLE IF NOT EXISTS rw_term (id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT, name TEXT, short TEXT, ord INTEGER,
    starts TEXT, ends TEXT, closing TEXT, next_begins TEXT, days_opened INTEGER, fees_notice TEXT, is_current INTEGER DEFAULT 0, created_at TEXT);
  CREATE TABLE IF NOT EXISTS rw_scheme (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, country TEXT, template TEXT, components TEXT, scale TEXT,
    traits TEXT, rating TEXT, report_mode TEXT DEFAULT 'term', pass_mark REAL, active INTEGER DEFAULT 1, created_by TEXT, created_at TEXT, updated_at TEXT);
  CREATE TABLE IF NOT EXISTS rw_class_scheme (term_id INTEGER, section_id INTEGER, scheme_id INTEGER, PRIMARY KEY (term_id, section_id));
  CREATE TABLE IF NOT EXISTS rw_class_subject (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER, section_id INTEGER, subject_id INTEGER,
    name TEXT, code TEXT, teacher_id INTEGER, compulsory INTEGER DEFAULT 1, UNIQUE (term_id, section_id, name));
  CREATE TABLE IF NOT EXISTS rw_sheet (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER, section_id INTEGER, kind TEXT, subject TEXT,
    status TEXT DEFAULT 'Draft', revision INTEGER DEFAULT 0, teacher_id INTEGER, note TEXT, submitted_at TEXT, submitted_by TEXT,
    approved_at TEXT, approved_by TEXT, updated_at TEXT, updated_by TEXT, UNIQUE (term_id, section_id, kind, subject));
  CREATE TABLE IF NOT EXISTS rw_cell (sheet_id INTEGER, student_id INTEGER, k TEXT, v TEXT, PRIMARY KEY (sheet_id, student_id, k));
  CREATE TABLE IF NOT EXISTS rw_history (id INTEGER PRIMARY KEY AUTOINCREMENT, sheet_id INTEGER, revision INTEGER, at TEXT, by TEXT, action TEXT, note TEXT, changes INTEGER);
  CREATE TABLE IF NOT EXISTS rw_calc (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER, section_id INTEGER, at TEXT, finished TEXT, by TEXT,
    engine TEXT, students INTEGER, warnings TEXT, data TEXT);
  CREATE TABLE IF NOT EXISTS rw_promotion (term_id INTEGER, student_id INTEGER, decision TEXT, note TEXT, by TEXT, at TEXT, PRIMARY KEY (term_id, student_id));
  CREATE TABLE IF NOT EXISTS rw_settings (k TEXT PRIMARY KEY, v TEXT);
  CREATE TABLE IF NOT EXISTS rw_release (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER, section_id INTEGER, status TEXT, scheduled_for TEXT,
    published_at TEXT, by TEXT, cards INTEGER, delivery TEXT, calc_id INTEGER);
  CREATE TABLE IF NOT EXISTS rw_card (term_id INTEGER, student_id INTEGER, section_id INTEGER, code TEXT, release_id INTEGER, published_at TEXT,
    PRIMARY KEY (term_id, student_id));
  CREATE TABLE IF NOT EXISTS rw_hold (term_id INTEGER, student_id INTEGER, reason TEXT, by TEXT, at TEXT, PRIMARY KEY (term_id, student_id));
  CREATE TABLE IF NOT EXISTS rw_file (id TEXT PRIMARY KEY, name TEXT, mime TEXT, size INTEGER, data BLOB, meta TEXT, by TEXT, at TEXT);
  CREATE TABLE IF NOT EXISTS rw_correction (id INTEGER PRIMARY KEY AUTOINCREMENT, term_id INTEGER, section_id INTEGER, sheet_id INTEGER, reason TEXT,
    status TEXT, requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT);
  CREATE INDEX IF NOT EXISTS rw_cell_sheet ON rw_cell (sheet_id);
  CREATE INDEX IF NOT EXISTS rw_sheet_class ON rw_sheet (term_id, section_id);
  `);
  ready = true;
  if (!q1("SELECT v FROM rw_meta WHERE k='seeded'")) {
    try { db.transaction(seed)(); } catch (e) { console.error("[rw] seed failed:", e.message); }
  }
}
const setting = (k, d) => J(q1("SELECT v FROM rw_settings WHERE k=?", k)?.v, d);
const putSetting = (k, v) => run("INSERT INTO rw_settings (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, JSON.stringify(v));

function schemeFromTemplate(tkey, name, by) {
  const t = TEMPLATES[tkey];
  const info = run(`INSERT INTO rw_scheme (name,country,template,components,scale,traits,rating,report_mode,pass_mark,created_by,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, name || t.name, t.country, t.key, JSON.stringify(t.components), JSON.stringify(scaleOf(t.scale)),
    JSON.stringify(t.traits), JSON.stringify(t.rating), t.report_mode, scaleOf(t.scale).find((b) => b.fail)?.min ?? 0, by, now(), now());
  return Number(info.lastInsertRowid);
}

const hashN = (...xs) => { let h = 2166136261; for (const x of xs) { h ^= Number(x) || 0; h = Math.imul(h, 16777619); } return Math.abs(h); };
function seed() {
  const by = "System";
  putSetting("profile", { country: "IN" });
  putSetting("access", { teacher_view_published: true, self_approval: false, columns: { total: true, grade: true, position: true } });
  putSetting("notifications", { in_app: true, email: true, email_subject: "{term} report card is ready", email_body: "Dear parent, {student}'s {term} report card has been published. Sign in to the parent portal to view and download it." });
  putSetting("midterm", { enabled: false, components: ["pt", "a1", "ca1"] });
  putSetting("analytics", { at_risk_below: 40, distinction_from: 75, show_positions_to_parents: true });
  putSetting("signatures", { principal: { title: "Principal", name: q1("SELECT principal_name n FROM school_settings LIMIT 1")?.n || "", image: null }, class_teacher: { title: "Class Teacher", name: "", image: null } });
  const t1 = Number(run(`INSERT INTO rw_term (session,name,short,ord,starts,ends,closing,next_begins,days_opened,fees_notice,is_current,created_at)
    VALUES ('2026-27','Term 1','T1',1,'2026-06-01','2026-09-30','2026-09-30','2026-10-12',98,'Term 2 fees are due by 15 October 2026. Pay at the Fee Desk or online.',1,?)`, now()).lastInsertRowid);
  run(`INSERT INTO rw_term (session,name,short,ord,starts,ends,closing,next_begins,days_opened,fees_notice,is_current,created_at)
    VALUES ('2026-27','Term 2','T2',2,'2026-10-12','2027-03-15','2027-03-15','2027-06-01',112,'',0,?)`, now());
  const sPre = schemeFromTemplate("in-pre", "Pre-primary descriptive (KG)", by);
  const sPri = schemeFromTemplate("in-cbse-pri", "CBSE Primary · Classes 1–5", by);
  const sSec = schemeFromTemplate("in-cbse-sec", "CBSE Secondary · Classes 6–10", by);
  schemeFromTemplate("ng-jss", "Nigeria JSS · WAEC (CA1 20 · CA2 20 · Exam 60)", by);
  const sections = q("SELECT s.id, g.order_no FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.order_no, s.name");
  const exam = q1("SELECT id FROM exams WHERE academic_year_id=(SELECT id FROM academic_years WHERE is_current=1) AND term='Term 1' ORDER BY id LIMIT 1");
  const ins = db.prepare("INSERT OR REPLACE INTO rw_cell (sheet_id,student_id,k,v) VALUES (?,?,?,?)");
  for (const s of sections) {
    const scheme = s.order_no <= 2 ? sPre : s.order_no <= 7 ? sPri : sSec;
    run("INSERT OR REPLACE INTO rw_class_scheme (term_id,section_id,scheme_id) VALUES (?,?,?)", t1, s.id, scheme);
    ensureSheets(t1, s.id);
    if (!exam) continue;
    const sc = schemeRow(scheme); const comps = J(sc.components, []); const maxSum = comps.reduce((a, c) => a + c.max, 0);
    const sheets = q("SELECT * FROM rw_sheet WHERE term_id=? AND section_id=?", t1, s.id);
    const studs = q("SELECT id FROM students WHERE section_id=? AND status='Active'", s.id);
    for (const sh of sheets) {
      if (sh.kind === "general") {
        const traits = J(sc.traits, []); const rating = J(sc.rating, []);
        for (const st of studs) {
          ins.run(sh.id, st.id, "days_present", String(98 - (hashN(st.id, 7) % 9)));
          traits.forEach((tr, i) => ins.run(sh.id, st.id, `trait:${tr}`, rating[Math.min(rating.length - 1, hashN(st.id, i, 3) % 3)]));
        }
        continue;
      }
      const sub = q1("SELECT subject_id FROM rw_class_subject WHERE term_id=? AND section_id=? AND name=?", t1, s.id, sh.subject);
      if (!sub?.subject_id) continue;
      const marks = q("SELECT m.student_id, m.score, m.max_score FROM marks m JOIN students st ON st.id=m.student_id WHERE m.exam_id=? AND m.subject_id=? AND st.section_id=?", exam.id, sub.subject_id, s.id);
      for (const m of marks) {
        const pct = Math.max(0, Math.min(1, (m.score ?? 0) / (m.max_score || 100)));
        comps.forEach((c, i) => {
          const jitter = i === comps.length - 1 ? 0 : ((hashN(m.student_id, sub.subject_id, i) % 5) - 2) * 0.04;
          ins.run(sh.id, m.student_id, c.key, String(Math.max(0, Math.min(c.max, Math.round((pct + jitter) * c.max)))));
        });
      }
      void maxSum;
    }
  }
  // a realistic mid-term picture: Grade 10 is waiting for review, Grade 9-A is approved and calculated
  const g = (name, arm) => q1("SELECT s.id FROM sections s JOIN grades g ON g.id=s.grade_id WHERE g.name=? AND s.name=?", name, arm)?.id;
  for (const arm of ["A", "B", "C", "D", "E"]) { const id = g("Grade 10", arm); if (id) run("UPDATE rw_sheet SET status='Submitted', submitted_at=?, submitted_by='Subject teachers', revision=1 WHERE term_id=? AND section_id=?", now(), t1, id); }
  for (const arm of ["A", "B"]) { const id = g("Grade 9", arm); if (id) run("UPDATE rw_sheet SET status='Approved', submitted_at=?, submitted_by='Subject teachers', approved_at=?, approved_by='Dr. Kavitha Menon', revision=1 WHERE term_id=? AND section_id=?", now(), now(), t1, id); }
  const g9a = g("Grade 9", "A"); if (g9a) calculate(t1, g9a, { name: "Dr. Kavitha Menon" });
  run("INSERT INTO rw_meta (k,v) VALUES ('seeded',?)", now());
}

/* ─────────────────────────────── helpers ─────────────────────────────── */
const schemeRow = (id) => q1("SELECT * FROM rw_scheme WHERE id=?", id);
function schemeOut(s) {
  if (!s) return null;
  return { id: s.id, name: s.name, country: s.country, template: s.template, components: J(s.components, []), scale: J(s.scale, []), traits: J(s.traits, []),
    rating: J(s.rating, []), report_mode: s.report_mode, pass_mark: s.pass_mark, active: !!s.active, updated_at: s.updated_at,
    classes: q("SELECT COUNT(*) n, term_id FROM rw_class_scheme WHERE scheme_id=? GROUP BY term_id", s.id) };
}
const termRow = (id) => (id ? q1("SELECT * FROM rw_term WHERE id=?", id) : null) || q1("SELECT * FROM rw_term WHERE is_current=1") || q1("SELECT * FROM rw_term ORDER BY id DESC LIMIT 1");
const fullName = "TRIM(COALESCE(st.first_name,'')||' '||COALESCE(st.middle_name||' ','')||COALESCE(st.last_name,''))";
const classLabel = (sec) => `${sec.grade} ${sec.arm}`;
function sectionRow(id) {
  return q1(`SELECT s.id, s.name arm, g.name grade, g.order_no, s.class_teacher_id, (SELECT name FROM users WHERE id=s.class_teacher_id) class_teacher,
    (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, id);
}
const studentsOf = (sectionId) => q(`SELECT st.id, ${fullName} name, st.admission_no, st.roll_no, st.gender FROM students st WHERE st.section_id=? AND st.status='Active' ORDER BY ${fullName}`, sectionId);
function canSeeSection(u, sectionId) {
  if (isAdmin(u)) return true;
  if (isClassTeacher(u, sectionId)) return true;
  if (q1("SELECT 1 FROM teacher_subjects WHERE section_id=? AND teacher_id=?", sectionId, u.id)) return true;
  return !!q1("SELECT 1 FROM timetable_slots WHERE section_id=? AND teacher_id=? LIMIT 1", sectionId, u.id);
}
const isClassTeacher = (u, sectionId) => !!q1("SELECT 1 FROM sections WHERE id=? AND class_teacher_id=?", sectionId, u?.id);
/** Subjects a (non-admin) teacher teaches in a section: allocation table + timetable. Lower-cased names. */
function taughtSubjects(u, sectionId) {
  const rows = q(`SELECT sub.name FROM teacher_subjects ts JOIN subjects sub ON sub.id=ts.subject_id WHERE ts.section_id=? AND ts.teacher_id=?
    UNION SELECT sub.name FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id WHERE t.section_id=? AND t.teacher_id=?`, sectionId, u.id, sectionId, u.id);
  return new Set(rows.map((x) => String(x.name).toLowerCase()));
}
/** Administrators see every sheet. A subject teacher sees only the subjects they teach in that class;
 *  the class teacher also gets the class's general sheet (attendance, conduct, comments). */
function canSeeSheet(u, sh) {
  if (isAdmin(u)) return true;
  if (sh.kind === "general") return isClassTeacher(u, sh.section_id);
  if (sh.teacher_id && sh.teacher_id === u.id) return true;
  return taughtSubjects(u, sh.section_id).has(String(sh.subject).toLowerCase());
}
/** Teachers edit their own sheets while Draft/Returned; administrators can edit any sheet in any state. */
const canEditSheet = (u, sh) => canSeeSheet(u, sh) && (isAdmin(u) || ["Draft", "Returned"].includes(sh.status));

/** Subjects + sheets for a class in a term (created on first use). */
function ensureSheets(termId, sectionId) {
  const cs = q1("SELECT scheme_id FROM rw_class_scheme WHERE term_id=? AND section_id=?", termId, sectionId);
  if (!cs) return [];
  if (!q1("SELECT 1 FROM rw_class_subject WHERE term_id=? AND section_id=?", termId, sectionId)) {
    let subs = q(`SELECT DISTINCT sub.id subject_id, sub.name, sub.code, ts.teacher_id FROM teacher_subjects ts JOIN subjects sub ON sub.id=ts.subject_id WHERE ts.section_id=? ORDER BY sub.id`, sectionId);
    if (!subs.length) subs = q(`SELECT DISTINCT sub.id subject_id, sub.name, sub.code, NULL teacher_id FROM marks m JOIN subjects sub ON sub.id=m.subject_id
      JOIN students st ON st.id=m.student_id WHERE st.section_id=? AND m.exam_id=(SELECT MIN(e.id) FROM exams e WHERE e.academic_year_id=(SELECT id FROM academic_years WHERE is_current=1)) ORDER BY sub.id`, sectionId);
    if (!subs.length) subs = q("SELECT id subject_id, name, code, NULL teacher_id FROM subjects WHERE category='Core' AND name NOT IN ('EVS') ORDER BY id LIMIT 6");
    for (const s of subs) run("INSERT OR IGNORE INTO rw_class_subject (term_id,section_id,subject_id,name,code,teacher_id) VALUES (?,?,?,?,?,?)", termId, sectionId, s.subject_id, s.name, s.code, s.teacher_id);
  }
  const subs = q("SELECT * FROM rw_class_subject WHERE term_id=? AND section_id=? ORDER BY id", termId, sectionId);
  for (const s of subs) run("INSERT OR IGNORE INTO rw_sheet (term_id,section_id,kind,subject,teacher_id,updated_at) VALUES (?,?, 'subject', ?, ?, ?)", termId, sectionId, s.name, s.teacher_id, now());
  run("INSERT OR IGNORE INTO rw_sheet (term_id,section_id,kind,subject,updated_at) VALUES (?,?, 'general', 'General', ?)", termId, sectionId, now());
  return q("SELECT * FROM rw_sheet WHERE term_id=? AND section_id=? ORDER BY kind='general', id", termId, sectionId);
}

function sheetColumns(sh, scheme) {
  if (sh.kind === "subject") return [...scheme.components.map((c) => ({ key: c.key, label: c.label, max: c.max, type: "score", required: true })),
    { key: "comment", label: "Subject teacher's comment", type: "text", limit: 300 }];
  return [{ key: "days_present", label: "Days present", type: "int", required: true },
    ...scheme.traits.map((t) => ({ key: `trait:${t}`, label: t, type: "rating", options: scheme.rating })),
    { key: "ct_comment", label: "Class teacher's comment", type: "text", limit: 500 },
    { key: "pr_comment", label: "Principal's comment", type: "text", limit: 500 }];
}
function sheetProgress(sh, scheme, nStudents) {
  const cols = sheetColumns(sh, scheme).filter((c) => c.required);
  if (!cols.length || !nStudents) return { filled: 0, required: 0, pct: 100 };
  const filled = q1(`SELECT COUNT(*) n FROM rw_cell c JOIN students st ON st.id=c.student_id AND st.status='Active' AND st.section_id=?
    WHERE c.sheet_id=? AND c.k IN (${cols.map(() => "?").join(",")}) AND TRIM(COALESCE(c.v,''))<>''`, sh.section_id, sh.id, ...cols.map((c) => c.key)).n;
  const required = cols.length * nStudents;
  return { filled, required, pct: Math.round((filled / required) * 100) };
}
function sheetOut(sh, scheme, nStudents) {
  return { id: sh.id, kind: sh.kind, subject: sh.subject, status: sh.status, revision: sh.revision, note: sh.note, updated_at: sh.updated_at, updated_by: sh.updated_by,
    submitted_at: sh.submitted_at, submitted_by: sh.submitted_by, approved_at: sh.approved_at, approved_by: sh.approved_by,
    teacher: sh.teacher_id ? q1("SELECT name FROM users WHERE id=?", sh.teacher_id)?.name : null,
    progress: scheme ? sheetProgress(sh, scheme, nStudents) : null };
}
const schemeFor = (termId, sectionId) => schemeOut(schemeRow(q1("SELECT scheme_id FROM rw_class_scheme WHERE term_id=? AND section_id=?", termId, sectionId)?.scheme_id));
function history(sheetId, revision, by, action, note, changes = 0) { run("INSERT INTO rw_history (sheet_id,revision,at,by,action,note,changes) VALUES (?,?,?,?,?,?,?)", sheetId, revision, now(), by, action, note || null, changes); }
const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const gradeOf = (scale, pct) => scale.find((b) => pct >= b.min) || scale[scale.length - 1];
function rank(items, key) { // ties share a position
  const sorted = [...items].filter((x) => x[key] != null).sort((a, b) => b[key] - a[key]);
  let pos = 0, last = null; sorted.forEach((x, i) => { if (x[key] !== last) { pos = i + 1; last = x[key]; } x.__pos = pos; });
  return sorted;
}

/* ─────────────────────────────── calculation engine ─────────────────────────────── */
function readiness(termId, sectionId) {
  const scheme = schemeFor(termId, sectionId);
  if (!scheme) return { ready: false, scheme: null, unapproved: 0, pending_cells: 0, no_scores: 0, missing_subjects: 0, blockers: ["No scoring scheme is assigned to this class for the term."] };
  const sheets = ensureSheets(termId, sectionId);
  const studs = studentsOf(sectionId);
  const unapproved = sheets.filter((s) => s.status !== "Approved").length;
  let pending = 0; let missingSubjects = 0; const scored = new Set();
  for (const sh of sheets) {
    const p = sheetProgress(sh, scheme, studs.length); pending += p.required - p.filled;
    if (sh.kind === "subject") {
      if (!p.filled) missingSubjects++;
      for (const x of q("SELECT DISTINCT student_id FROM rw_cell WHERE sheet_id=? AND k<>'comment' AND TRIM(COALESCE(v,''))<>''", sh.id)) scored.add(x.student_id);
    }
  }
  const noScores = studs.filter((s) => !scored.has(s.id)).length;
  const blockers = [];
  if (unapproved) blockers.push(`${unapproved} sheet${unapproved === 1 ? " is" : "s are"} not approved yet`);
  if (missingSubjects) blockers.push(`${missingSubjects} subject${missingSubjects === 1 ? " has" : "s have"} no scores`);
  return { ready: !blockers.length, scheme, unapproved, pending_cells: pending, no_scores: noScores, missing_subjects: missingSubjects, blockers, sheets: sheets.length, students: studs.length };
}

function calculate(termId, sectionId, user) {
  const started = now();
  const scheme = schemeFor(termId, sectionId); const term = termRow(termId); const sec = sectionRow(sectionId);
  const studs = studentsOf(sectionId); const sheets = ensureSheets(termId, sectionId);
  const comps = scheme.components; const maxSum = comps.reduce((a, c) => a + c.max, 0); const scale = scheme.scale;
  const subjects = sheets.filter((s) => s.kind === "subject").map((s) => s.subject);
  const cells = {}; // sheet → student → k → v
  for (const sh of sheets) { const m = (cells[sh.id] = {}); for (const c of q("SELECT student_id,k,v FROM rw_cell WHERE sheet_id=?", sh.id)) (m[c.student_id] ||= {})[c.k] = c.v; }
  const warnings = [];
  // earlier terms of the same session (cumulative reports)
  const prevTerms = scheme.report_mode === "cumulative" ? q("SELECT * FROM rw_term WHERE session=? AND ord<? ORDER BY ord", term.session, term.ord) : [];
  const prevData = prevTerms.map((t) => { const c = q1("SELECT data FROM rw_calc WHERE term_id=? AND section_id=? ORDER BY id DESC LIMIT 1", t.id, sectionId); return { term: t, d: J(c?.data, null) }; });
  const rows = studs.map((st) => ({ id: st.id, name: st.name, admission_no: st.admission_no, subjects: {} }));
  const bySubject = {};
  for (const sh of sheets.filter((s) => s.kind === "subject")) {
    const list = [];
    for (const row of rows) {
      const v = cells[sh.id][row.id] || {};
      const raw = {}; let total = 0, any = false, exempt = false, absent = 0;
      for (const c of comps) {
        const x = String(v[c.key] ?? "").trim().toUpperCase(); raw[c.key] = x || "—";
        if (x === "EX") exempt = true; else if (x === "ABS") { absent++; any = true; } else if (x !== "") { total += Number(x) || 0; any = true; }
      }
      if (exempt || !any) { row.subjects[sh.subject] = { cells: raw, exempt, missing: !any && !exempt, comment: v.comment || "" }; continue; }
      const pct = (total / maxSum) * 100; const g = gradeOf(scale, pct);
      const rec = { cells: raw, total: +total.toFixed(1), pct: +pct.toFixed(1), grade: g.g, remark: g.r, fail: g.fail, absent, comment: v.comment || "" };
      if (prevData.length) {
        rec.prev = {}; const vals = [rec.pct];
        for (const p of prevData) { const pr = p.d?.students?.find((s) => s.id === row.id)?.subjects?.[sh.subject]; if (pr?.pct != null) { rec.prev[p.term.name] = pr.pct; vals.push(pr.pct); } }
        rec.cum = +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
        const cg = gradeOf(scale, rec.cum); rec.grade = cg.g; rec.remark = cg.r; rec.fail = cg.fail;
      }
      row.subjects[sh.subject] = rec; list.push({ id: row.id, v: rec.cum ?? rec.pct, rec });
    }
    for (const x of rank(list, "v")) x.rec.position = ordinal(x.__pos);
    const vs = list.map((x) => x.rec.pct);
    bySubject[sh.subject] = vs.length ? { average: +(vs.reduce((a, b) => a + b, 0) / vs.length).toFixed(1), highest: Math.max(...vs), lowest: Math.min(...vs), students: vs.length,
      pass_rate: +((list.filter((x) => !x.rec.fail).length / list.length) * 100).toFixed(1),
      distribution: Object.entries(list.reduce((m, x) => ((m[x.rec.grade] = (m[x.rec.grade] || 0) + 1), m), {})).map(([g, n]) => ({ g, n })) } : { average: null, students: 0 };
    for (const x of list) Object.assign(x.rec, { class_avg: bySubject[sh.subject].average, highest: bySubject[sh.subject].highest, lowest: bySubject[sh.subject].lowest });
  }
  for (const row of rows) {
    const done = Object.values(row.subjects).filter((s) => s.pct != null);
    const missing = Object.values(row.subjects).filter((s) => s.missing).length;
    if (missing) warnings.push(`${row.name}: ${missing} subject${missing === 1 ? "" : "s"} without scores`);
    row.total = +done.reduce((a, s) => a + s.total, 0).toFixed(1);
    row.average = done.length ? +(done.reduce((a, s) => a + (s.cum ?? s.pct), 0) / done.length).toFixed(1) : null;
    const g = row.average == null ? null : gradeOf(scale, row.average);
    row.grade = g?.g ?? null; row.remark = g?.r ?? null; row.fails = done.filter((s) => s.fail).length; row.rankable = done.length > 0;
    row.pass = row.rankable && !g?.fail && row.fails <= Math.floor(done.length / 3);
  }
  for (const x of rank(rows.filter((r0) => r0.rankable), "average")) x.position = ordinal(x.__pos);
  rows.forEach((x) => delete x.__pos);
  const ranked = rows.filter((x) => x.rankable);
  const stats = { students: rows.length, rankable: ranked.length, class_average: ranked.length ? +(ranked.reduce((a, x) => a + x.average, 0) / ranked.length).toFixed(1) : null,
    pass_rate: ranked.length ? +((ranked.filter((x) => x.pass).length / ranked.length) * 100).toFixed(1) : null, subjects: bySubject };
  const data = { term: { id: term.id, name: term.name, session: term.session }, class: { id: sec.id, label: classLabel(sec) }, scheme: { id: scheme.id, name: scheme.name, components: comps, report_mode: scheme.report_mode },
    prev_terms: prevTerms.map((t) => t.name), subjects, students: rows, stats };
  const id = Number(run("INSERT INTO rw_calc (term_id,section_id,at,finished,by,engine,students,warnings,data) VALUES (?,?,?,?,?,?,?,?,?)",
    termId, sectionId, started, now(), user?.name || "System", ENGINE, rows.length, JSON.stringify(warnings), JSON.stringify(data)).lastInsertRowid);
  return { id, at: started, finished: now(), by: user?.name, engine: ENGINE, students: rows.length, warnings, stats };
}
function latestCalc(termId, sectionId) {
  const c = q1("SELECT * FROM rw_calc WHERE term_id=? AND section_id=? ORDER BY id DESC LIMIT 1", termId, sectionId);
  if (!c) return null;
  const lastEdit = q1("SELECT MAX(updated_at) t FROM rw_sheet WHERE term_id=? AND section_id=?", termId, sectionId)?.t;
  const schemeAt = q1("SELECT s.updated_at t FROM rw_scheme s JOIN rw_class_scheme cs ON cs.scheme_id=s.id WHERE cs.term_id=? AND cs.section_id=?", termId, sectionId)?.t;
  const stale = (lastEdit && lastEdit > c.at) || (schemeAt && schemeAt > c.at);
  return { id: c.id, at: c.at, finished: c.finished, by: c.by, engine: c.engine, students: c.students, warnings: J(c.warnings, []), stale: !!stale, data: J(c.data, null) };
}

/* ─────────────────── country apply: give every class level that country's format ─────────────────── */
function bandPlan(code) {
  const map = BANDS[code] || BANDS.IN;
  const secs = q("SELECT s.id, g.order_no FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.order_no, s.name");
  const grades = q("SELECT name, order_no FROM grades ORDER BY order_no");
  return Object.entries(map).map(([band, key]) => ({ band, label: BAND_LABEL[band], template: key, name: TEMPLATES[key]?.name,
    grades: grades.filter((g) => bandOf(g.order_no) === band).map((g) => g.name), sections: secs.filter((x) => bandOf(x.order_no) === band).length }));
}
function applyCountry(code, termId, by) {
  const map = BANDS[code] || BANDS.IN; const ids = {};
  for (const key of new Set(Object.values(map))) {
    ids[key] = q1("SELECT id FROM rw_scheme WHERE template=? AND active=1 ORDER BY id LIMIT 1", key)?.id || schemeFromTemplate(key, null, by);
  }
  const secs = q("SELECT s.id, g.order_no FROM sections s JOIN grades g ON g.id=s.grade_id");
  db.transaction(() => { for (const x of secs) { run("INSERT OR REPLACE INTO rw_class_scheme (term_id,section_id,scheme_id) VALUES (?,?,?)", termId, x.id, ids[map[bandOf(x.order_no)]]); ensureSheets(termId, x.id); } })();
  return secs.length;
}

/* ─────────────────── sample cards: demo scores for classes not calculated yet ───────────────────
   Nothing is written: scores are derived from the learner's real marks where they exist (else a
   steady per-learner value) so a format can be proofed for any class before marks are entered. */
const SAMPLE_CT = ["A steady and attentive learner. Keep it up.", "Shows good effort in class and works well with others.", "Capable learner — more practice in weaker subjects will help.", "Very good progress this term. Well done.", "Participates actively; needs to complete homework on time."];
const SAMPLE_PR = ["A good result. Keep working hard.", "Promising performance this term.", "Commendable effort — aim higher next term.", "Well done. Maintain this standard."];
function sampleCalc(termId, sectionId) {
  const scheme = schemeFor(termId, sectionId); if (!scheme?.id) return null;
  const term = termRow(termId); const sec = sectionRow(sectionId); const studs = studentsOf(sectionId); const sheets = ensureSheets(termId, sectionId);
  const comps = scheme.components; const maxSum = comps.reduce((a, c) => a + c.max, 0) || 100; const scale = scheme.scale;
  const subj = sheets.filter((x) => x.kind === "subject");
  const subjects = subj.map((x) => x.subject);
  const real = {}; for (const m of q(`SELECT m.student_id, sb.name, AVG(100.0*m.score/NULLIF(m.max_score,0)) p FROM marks m JOIN subjects sb ON sb.id=m.subject_id JOIN students st ON st.id=m.student_id WHERE st.section_id=? GROUP BY m.student_id, sb.name`, sectionId)) (real[m.student_id] ||= {})[m.name] = m.p;
  const rows = studs.map((st) => ({ id: st.id, name: st.name, admission_no: st.admission_no, subjects: {} }));
  const by = {};
  subj.forEach((sh, si) => {
    const list = [];
    for (const row of rows) {
      let p = real[row.id]?.[sh.subject]; if (p == null) p = 48 + (hashN(row.id, si, 11) % 47);
      const cells = {}; let total = 0;
      comps.forEach((c, i) => { const j = ((hashN(row.id, si, i) % 9) - 4) / 100; const v = Math.max(0, Math.min(c.max, Math.round((p / 100 + j) * c.max))); cells[c.key] = String(v); total += v; });
      const pct = (total / maxSum) * 100; const g = gradeOf(scale, pct);
      const rec = { cells, total, pct: +pct.toFixed(1), grade: g.g, remark: g.r, fail: g.fail };
      if (scheme.report_mode === "cumulative") { const a = Math.max(30, Math.min(98, pct + ((hashN(row.id, si, 21) % 11) - 5))), b = Math.max(30, Math.min(98, pct + ((hashN(row.id, si, 22) % 11) - 5))); rec.prev = { "First Term": +a.toFixed(1), "Second Term": +b.toFixed(1) }; rec.cum = +((a + b + pct) / 3).toFixed(1); const cg = gradeOf(scale, rec.cum); rec.grade = cg.g; rec.remark = cg.r; }
      row.subjects[sh.subject] = rec; list.push({ id: row.id, v: rec.cum ?? rec.pct, rec });
    }
    for (const x of rank(list, "v")) x.rec.position = ordinal(x.__pos);
    const vs = list.map((x) => x.rec.pct); const avg = vs.length ? +(vs.reduce((a, b) => a + b, 0) / vs.length).toFixed(1) : null;
    by[sh.subject] = { average: avg };
    for (const x of list) Object.assign(x.rec, { class_avg: avg, highest: vs.length ? Math.max(...vs) : null, lowest: vs.length ? Math.min(...vs) : null });
  });
  for (const row of rows) {
    const done = Object.values(row.subjects);
    row.total = +done.reduce((a, x) => a + x.total, 0).toFixed(1);
    row.average = done.length ? +(done.reduce((a, x) => a + (x.cum ?? x.pct), 0) / done.length).toFixed(1) : null;
    const g = row.average == null ? null : gradeOf(scale, row.average); row.grade = g?.g ?? null; row.remark = g?.r ?? null; row.rankable = done.length > 0;
  }
  for (const x of rank(rows.filter((r0) => r0.rankable), "average")) x.position = ordinal(x.__pos);
  rows.forEach((x) => delete x.__pos);
  const ranked = rows.filter((x) => x.rankable);
  const prevTerms = scheme.report_mode === "cumulative" ? ["First Term", "Second Term"] : [];
  return { sample: true, data: { term: { id: term.id, name: term.name, session: term.session }, class: { id: sec.id, label: classLabel(sec) }, scheme: { id: scheme.id, name: scheme.name, components: comps, report_mode: scheme.report_mode },
    prev_terms: prevTerms, subjects, students: rows, stats: { students: rows.length, rankable: ranked.length, class_average: ranked.length ? +(ranked.reduce((a, x) => a + x.average, 0) / ranked.length).toFixed(1) : null, subjects: by } } };
}

/* ─────────────────────────────── cards ─────────────────────────────── */
function school() {
  const s = q1("SELECT * FROM school_settings LIMIT 1") || {};
  return { name: s.school_name || "LearnX School", address: [s.campus_address, s.city, s.state, s.pincode].filter(Boolean).join(", "), motto: s.primary_board ? `${s.primary_board} · Affiliation No. ${s.board_registration || "—"}` : "" };
}
const cardCode = (termId, studentId) => "LX-RC-" + createHash("sha256").update(`rw:${termId}:${studentId}`).digest("hex").slice(0, 8).toUpperCase();
function cardsFor(termId, sectionId, { order = "name", includeHeld = false, onlyIds = null, status = null, allowSample = false } = {}) {
  let calc = latestCalc(termId, sectionId);
  if (!calc?.data && allowSample) calc = sampleCalc(termId, sectionId);
  if (!calc?.data) return [];
  const sample = !!calc.sample;
  const term = termRow(termId); const sec = sectionRow(sectionId); const scheme = schemeFor(termId, sectionId);
  const country = countryOf(scheme.country);
  const general = q1("SELECT id FROM rw_sheet WHERE term_id=? AND section_id=? AND kind='general'", termId, sectionId);
  const gv = {}; if (general) for (const c of q("SELECT student_id,k,v FROM rw_cell WHERE sheet_id=?", general.id)) (gv[c.student_id] ||= {})[c.k] = c.v;
  const holds = new Set(q("SELECT student_id FROM rw_hold WHERE term_id=?", termId).map((x) => x.student_id));
  const promo = Object.fromEntries(q("SELECT student_id, decision FROM rw_promotion WHERE term_id=?", termId).map((x) => [x.student_id, x.decision]));
  const sig = setting("signatures", {}); const sch = school();
  const published = new Set(q("SELECT student_id FROM rw_card WHERE term_id=? AND section_id=?", termId, sectionId).map((x) => x.student_id));
  let list = calc.data.students.filter((s) => (includeHeld || !holds.has(s.id)) && (!onlyIds || onlyIds.includes(s.id)));
  if (order === "admission") list.sort((a, b) => String(a.admission_no).localeCompare(String(b.admission_no)));
  else if (order === "position") list.sort((a, b) => (parseInt(a.position) || 1e9) - (parseInt(b.position) || 1e9));
  else list.sort((a, b) => a.name.localeCompare(b.name));
  const opened = term.days_opened;
  const st = CARD_STYLE[country.code] || CARD_STYLE.IN;
  return list.map((s) => {
    const g = { ...(sample ? { days_present: String((opened || 100) - (hashN(s.id, 7) % 9)), ct_comment: SAMPLE_CT[hashN(s.id, 3) % SAMPLE_CT.length], pr_comment: SAMPLE_PR[hashN(s.id, 5) % SAMPLE_PR.length],
      ...Object.fromEntries(scheme.traits.map((t, i) => [`trait:${t}`, scheme.rating[Math.min(scheme.rating.length - 1, hashN(s.id, i, 3) % 3)]])) } : {}), ...(gv[s.id] || {}) };
    const present = g.days_present != null && g.days_present !== "" ? Number(g.days_present) : null;
    return {
      code: cardCode(termId, s.id), generated: now().slice(0, 10), status: sample ? "SAMPLE · demo scores, not a real result" : status || (published.has(s.id) ? "PUBLISHED" : "PROOF · not yet published"),
      style: { country: country.code, accent: st.accent, heading: st.title, format: scheme.name, rating: scheme.rating }, sample,
      school: sch, title: `${st.title} · ${term.name} — ${term.session}`, labels: { term: "Term", traits: st.traits, ct_comment: st.ct, pr_comment: st.pr },
      student: { id: s.id, name: s.name, admission_no: s.admission_no, class: classLabel(sec), class_teacher: sec.class_teacher },
      term: { name: term.name, session: term.session, next_begins: term.next_begins ? fmtDate(term.next_begins) : null, fees_notice: term.fees_notice },
      components: calc.data.scheme.components, prevTerms: calc.data.prev_terms,
      subjects: calc.data.subjects.map((name) => { const x = s.subjects[name] || {}; return { name, cells: x.cells || {}, total: x.total, grade: x.exempt ? "EX" : x.grade, position: x.position, prev: x.prev, cum: x.cum, class_avg: x.class_avg, highest: x.highest, lowest: x.lowest, remark: x.exempt ? "Exempt" : (x.comment || x.remark) }; }),
      summary: { total: s.total, average: s.average, grade: s.grade, position: s.position, class_size: calc.data.stats.rankable, class_average: calc.data.stats.class_average },
      traits: scheme.traits.map((t) => ({ name: t, value: g[`trait:${t}`] })),
      attendance: { opened, present, absent: present != null && opened ? Math.max(0, opened - present) : null },
      comments: { class_teacher: g.ct_comment || "", principal: g.pr_comment || "" },
      decision: promo[s.id] || null, scale: scheme.scale,
      signatures: [{ title: sig.class_teacher?.title || "Class Teacher", name: sec.class_teacher || sig.class_teacher?.name || "", image: sig.class_teacher?.image ? "class_teacher" : null },
        { title: sig.principal?.title || "Principal", name: sig.principal?.name || "", image: sig.principal?.image ? "principal" : null }],
      position: s.position, held: holds.has(s.id),
    };
  });
}
const sigImages = () => { const s = setting("signatures", {}); return { principal: s.principal?.image || null, class_teacher: s.class_teacher?.image || null }; };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fmtDate(d) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : String(d || ""); }
const safe = (s) => String(s).replace(/[^\w.-]+/g, "_").replace(/_+/g, "_");
function storeFile(name, mime, data, meta, by) {
  const id = randomBytes(9).toString("hex");
  run("INSERT INTO rw_file (id,name,mime,size,data,meta,by,at) VALUES (?,?,?,?,?,?,?,?)", id, name, mime, data.length, data, JSON.stringify(meta || {}), by, now());
  return { id, name, mime, size: data.length, at: now(), meta };
}

/* ─────────────────────────────── release desk ─────────────────────────────── */
function runDueReleases() {
  for (const rel of q("SELECT * FROM rw_release WHERE status='Scheduled' AND scheduled_for<=?", now())) {
    try { publish(rel.term_id, rel.section_id, { name: rel.by }, rel.id); } catch (e) { run("UPDATE rw_release SET status='Failed', delivery=? WHERE id=?", JSON.stringify({ error: e.message }), rel.id); }
  }
}
function releaseChecks(termId, sectionId) {
  const rd = readiness(termId, sectionId); const calc = latestCalc(termId, sectionId);
  const sig = setting("signatures", {});
  const checks = [
    { key: "sheets", label: "Sheets", ok: rd.scheme && rd.unapproved === 0, detail: rd.unapproved ? `${rd.unapproved} sheet(s) not approved` : "All sheets approved" },
    { key: "calc", label: "Calculation", ok: !!calc && !calc.stale, detail: !calc ? "Not calculated" : calc.stale ? "Scores changed after the last calculation" : "Current" },
    { key: "pdfs", label: "PDFs", ok: !!calc, detail: calc ? `${calc.students} cards can be generated` : "Needs a calculation" },
    { key: "fit", label: "Page fit", ok: !calc || (calc.data?.subjects?.length ?? 0) <= 16, detail: "Every card fits one A4 page" },
    { key: "stats", label: "Statistics", ok: !!calc?.data?.stats?.class_average || !calc, detail: calc ? "Class statistics recorded" : "Waiting for calculation" },
  ];
  const outstanding = [];
  if (!sig.principal?.image) outstanding.push("Principal's signature image is not added (cards print a signature line)");
  const missingComments = (() => { const g = q1("SELECT id FROM rw_sheet WHERE term_id=? AND section_id=? AND kind='general'", termId, sectionId); if (!g) return 0; return rd.students - (q1("SELECT COUNT(*) n FROM rw_cell WHERE sheet_id=? AND k='ct_comment' AND TRIM(COALESCE(v,''))<>''", g.id)?.n || 0); })();
  if (missingComments > 0) outstanding.push(`${missingComments} learner(s) without a class teacher's comment`);
  const eligible = checks[0].ok && checks[1].ok;
  return { checks, outstanding, eligible, complete: checks.filter((c) => c.ok).length };
}
function publish(termId, sectionId, user, releaseId = null) {
  const chk = releaseChecks(termId, sectionId);
  if (!chk.eligible) throw new Error("This class is not eligible: " + chk.checks.filter((c) => !c.ok).map((c) => c.detail).join("; "));
  const calc = latestCalc(termId, sectionId); const holds = new Set(q("SELECT student_id FROM rw_hold WHERE term_id=?", termId).map((x) => x.student_id));
  const studs = calc.data.students.filter((s) => !holds.has(s.id));
  const at = now();
  const rid = releaseId || Number(run("INSERT INTO rw_release (term_id,section_id,status,by,calc_id) VALUES (?,?, 'Publishing', ?, ?)", termId, sectionId, user?.name, calc.id).lastInsertRowid);
  const ins = db.prepare("INSERT OR REPLACE INTO rw_card (term_id,student_id,section_id,code,release_id,published_at) VALUES (?,?,?,?,?,?)");
  db.transaction(() => { for (const s of studs) ins.run(termId, s.id, sectionId, cardCode(termId, s.id), rid, at); })();
  const emails = q(`SELECT COUNT(*) n FROM students st JOIN guardians g ON g.id=st.guardian_id WHERE st.id IN (${studs.map(() => "?").join(",") || "NULL"}) AND COALESCE(g.email,'')<>''`, ...studs.map((s) => s.id))?.n || 0;
  const notif = setting("notifications", { in_app: true, email: true });
  const delivery = { in_app: notif.in_app ? studs.length : 0, email_sent: notif.email ? emails : 0, pending: 0, skipped: (notif.email ? studs.length - emails : studs.length) + holds.size, failed: 0, held: holds.size };
  run("UPDATE rw_release SET status='Published', published_at=?, cards=?, delivery=?, by=COALESCE(by,?), calc_id=? WHERE id=?", at, studs.length, JSON.stringify(delivery), user?.name, calc.id, rid);
  audit(user, "results.publish", "rw_release", rid, { term_id: termId, section_id: sectionId, cards: studs.length });
  return { id: rid, cards: studs.length, delivery, published_at: at };
}

/* ─────────────────────────────── routes ─────────────────────────────── */
r.use("/api/rw", requireAuth(), (req, res, next) => { try { ensure(); runDueReleases(); next(); } catch (e) { next(e); } });
const wrap = (fn) => (req, res) => { try { const out = fn(req, res); if (out !== undefined && !res.headersSent) res.json(out); } catch (e) { console.error("[rw]", e); if (!res.headersSent) res.status(e.status || 400).json({ ok: false, error: e.message }); } };
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
/** Whole-class views (report cards, broadsheet, analytics) show every subject's marks, so they are for
 *  results administrators only — a subject teacher never sees another teacher's marks. */
const needAllMarks = (req) => { if (!isAdmin(req.user)) throw bad("Report cards and class-wide results are prepared by the results coordinator. You can see and enter marks for your own subjects.", 403); };
const needAdmin = (req) => { if (!isAdmin(req.user)) throw bad("Only the school's results administrators can do this.", 403); };

r.get("/api/rw/meta", wrap((req) => {
  const term = termRow(req.query.term_id);
  const profile = setting("profile", { country: "IN" });
  const classes = q(`SELECT s.id, g.name grade, s.name arm, g.order_no, (SELECT name FROM users WHERE id=s.class_teacher_id) class_teacher,
    (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students, cs.scheme_id
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN rw_class_scheme cs ON cs.section_id=s.id AND cs.term_id=? ORDER BY g.order_no, s.name`, term?.id)
    .filter((c) => canSeeSection(req.user, c.id)).map((c) => ({ ...c, label: `${c.grade} ${c.arm}` }));
  return { ok: true, user: { id: req.user.id, name: req.user.name, role: req.user.role, admin: isAdmin(req.user) }, profile, country: countryOf(profile.country),
    countries: COUNTRIES.map((c) => ({ ...c, style: CARD_STYLE[c.code],
      templates: c.templates.map((t) => ({ ...t, scale: scaleOf(t.scale), levels: Object.entries(BANDS[c.code] || {}).filter(([, v]) => v === t.key).map(([b]) => BAND_LABEL[b]) })) })),
    terms: q("SELECT * FROM rw_term ORDER BY session DESC, ord"), term, sessions: q("SELECT DISTINCT session FROM rw_term ORDER BY session DESC").map((x) => x.session),
    schemes: q("SELECT * FROM rw_scheme WHERE active=1 ORDER BY id").map(schemeOut), classes };
}));
r.get("/api/rw/country-plan", wrap((req) => ({ ok: true, country: countryOf(req.query.country), plan: bandPlan(countryOf(req.query.country).code), style: CARD_STYLE[countryOf(req.query.country).code] })));
r.put("/api/rw/profile", wrap((req) => {
  needAdmin(req); const c = countryOf(req.body?.country); putSetting("profile", { country: c.code });
  let classes = 0; if (req.body?.apply) { const term = termRow(req.body?.term_id); classes = applyCountry(c.code, term.id, req.user?.name || "Admin"); }
  audit(req.user, "results.country", "rw_settings", "profile", { country: c.code, applied_to: classes });
  return { ok: true, country: c, classes };
}));

r.get("/api/rw/overview", wrap((req) => {
  const term = termRow(req.query.term_id); if (!term) return { ok: true, term: null };
  const classes = q("SELECT s.id FROM sections s").map((x) => x.id).filter((id) => canSeeSection(req.user, id));
  const assigned = q("SELECT section_id, scheme_id FROM rw_class_scheme WHERE term_id=?", term.id).filter((x) => classes.includes(x.section_id));
  const sheets = q(`SELECT status, COUNT(*) n FROM rw_sheet WHERE term_id=? AND section_id IN (${assigned.map(() => "?").join(",") || "NULL"}) GROUP BY status`, term.id, ...assigned.map((a) => a.section_id));
  const by = Object.fromEntries(sheets.map((x) => [x.status, x.n])); const total = sheets.reduce((a, x) => a + x.n, 0);
  let calculated = 0, stale = 0;
  for (const a of assigned) { const c = latestCalc(term.id, a.section_id); if (c) { calculated++; if (c.stale) stale++; } }
  const released = q1(`SELECT COUNT(DISTINCT section_id) n FROM rw_release WHERE term_id=? AND status='Published'`, term.id).n;
  const scheduled = q1(`SELECT COUNT(*) n FROM rw_release WHERE term_id=? AND status='Scheduled'`, term.id).n;
  const cards = q1("SELECT COUNT(*) n FROM rw_card WHERE term_id=?", term.id).n;
  const schemes = q("SELECT * FROM rw_scheme WHERE active=1").length;
  const n = Math.max(1, assigned.length);
  const parts = [assigned.length / Math.max(1, classes.length), total ? ((by.Submitted || 0) + (by.Approved || 0)) / total : 0, total ? (by.Approved || 0) / total : 0, (calculated - stale) / n, released / n];
  const readinessPct = Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
  const step = assigned.length < classes.length && !assigned.length ? 1 : (by.Draft || 0) + (by.Returned || 0) > 0 && !(by.Submitted || by.Approved) ? 2 : (by.Submitted || 0) > 0 ? 3 : calculated < assigned.length ? 4 : 5;
  return { ok: true, term, readiness: readinessPct, step,
    setup: { schemes, classes: classes.length, assigned: assigned.length, scheme_active: schemes > 0 },
    sheets: { total, draft: by.Draft || 0, submitted: by.Submitted || 0, returned: by.Returned || 0, approved: by.Approved || 0 },
    calc: { classes: assigned.length, calculated, stale }, release: { classes: released, scheduled, cards },
    promotions: q1("SELECT COUNT(*) n FROM rw_promotion WHERE term_id=?", term.id).n, corrections: q1("SELECT COUNT(*) n FROM rw_correction WHERE term_id=? AND status='Pending'", term.id).n };
}));

/* terms */
r.post("/api/rw/terms", wrap((req) => {
  needAdmin(req); const b = req.body || {};
  if (!b.session || !b.name) throw bad("Session and term name are required.");
  const ord = (q1("SELECT MAX(ord) m FROM rw_term WHERE session=?", b.session)?.m || 0) + 1;
  const id = Number(run("INSERT INTO rw_term (session,name,short,ord,starts,ends,days_opened,is_current,created_at) VALUES (?,?,?,?,?,?,?,0,?)", b.session, b.name, b.short || b.name.slice(0, 3), ord, b.starts || null, b.ends || null, b.days_opened || null, now()).lastInsertRowid);
  if (b.copy_from) for (const x of q("SELECT section_id, scheme_id FROM rw_class_scheme WHERE term_id=?", b.copy_from)) run("INSERT OR IGNORE INTO rw_class_scheme (term_id,section_id,scheme_id) VALUES (?,?,?)", id, x.section_id, x.scheme_id);
  if (b.make_current) { run("UPDATE rw_term SET is_current=0"); run("UPDATE rw_term SET is_current=1 WHERE id=?", id); }
  return { ok: true, term: termRow(id) };
}));
r.put("/api/rw/terms/:id", wrap((req) => {
  const t = termRow(req.params.id); if (!t || t.id !== Number(req.params.id)) throw bad("Term not found", 404);
  const b = req.body || {}; const f = ["name", "short", "starts", "ends", "closing", "next_begins", "days_opened", "fees_notice"];
  const set = f.filter((k) => k in b);
  if (set.length) { run(`UPDATE rw_term SET ${set.map((k) => `${k}=?`).join(",")} WHERE id=?`, ...set.map((k) => (k === "days_opened" ? (b[k] === "" ? null : Number(b[k])) : b[k] || null)), t.id); }
  if (b.make_current) { needAdmin(req); run("UPDATE rw_term SET is_current=0"); run("UPDATE rw_term SET is_current=1 WHERE id=?", t.id); }
  if (set.length) run("UPDATE rw_sheet SET updated_at=? WHERE term_id=? AND kind='general'", now(), t.id);
  return { ok: true, term: termRow(t.id) };
}));

/* schemes */
function validScheme(b) {
  const comps = (b.components || []).map((c, i) => ({ key: String(c.key || `c${i + 1}`).replace(/[^\w]/g, "").slice(0, 12) || `c${i + 1}`, label: String(c.label || "").trim().slice(0, 18), max: Number(c.max) }));
  if (!comps.length || comps.length > 6) throw bad("A scheme needs 1 to 6 assessment parts.");
  if (comps.some((c) => !c.label || !(c.max > 0) || c.max > 1000)) throw bad("Every part needs a name and a maximum above 0.");
  if (new Set(comps.map((c) => c.key)).size !== comps.length) throw bad("Two parts share the same short key.");
  const scale = (b.scale || []).map((s) => ({ g: String(s.g || "").trim(), min: Number(s.min), r: String(s.r || "").trim(), fail: !!s.fail })).sort((a, c) => c.min - a.min);
  if (!scale.length || scale.some((s) => !s.g || Number.isNaN(s.min))) throw bad("Every grade needs a name and a minimum %.");
  if (scale[scale.length - 1].min !== 0) throw bad("The lowest grade must start at 0%.");
  return { comps, scale, traits: (b.traits || []).map((t) => String(t).trim()).filter(Boolean).slice(0, 12), rating: (b.rating || R5).map((t) => String(t).trim()).filter(Boolean) };
}
r.get("/api/rw/schemes", wrap(() => ({ ok: true, schemes: q("SELECT * FROM rw_scheme WHERE active=1 ORDER BY id").map(schemeOut) })));
r.post("/api/rw/schemes", wrap((req) => {
  needAdmin(req); const b = req.body || {};
  if (b.template && !b.components) { const id = schemeFromTemplate(b.template, b.name, req.user.name); return { ok: true, scheme: schemeOut(schemeRow(id)) }; }
  const v = validScheme(b);
  const id = Number(run(`INSERT INTO rw_scheme (name,country,template,components,scale,traits,rating,report_mode,pass_mark,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    String(b.name || "Custom scheme").slice(0, 80), b.country || setting("profile", {}).country || "IN", b.template || "custom", JSON.stringify(v.comps), JSON.stringify(v.scale), JSON.stringify(v.traits), JSON.stringify(v.rating), b.report_mode === "cumulative" ? "cumulative" : "term", v.scale.find((s) => s.fail)?.min ?? 0, req.user.name, now(), now()).lastInsertRowid);
  return { ok: true, scheme: schemeOut(schemeRow(id)) };
}));
r.put("/api/rw/schemes/:id", wrap((req) => {
  needAdmin(req); const s = schemeRow(req.params.id); if (!s) throw bad("Scheme not found", 404);
  const b = req.body || {};
  if (b.active === false) { if (q1("SELECT 1 FROM rw_class_scheme cs JOIN rw_term t ON t.id=cs.term_id WHERE cs.scheme_id=? AND t.is_current=1", s.id)) throw bad("Classes still use this scheme this term. Move them to another scheme first."); run("UPDATE rw_scheme SET active=0 WHERE id=?", s.id); return { ok: true }; }
  const v = validScheme({ components: J(s.components), scale: J(s.scale), traits: J(s.traits), rating: J(s.rating), ...b });
  const locked = q1(`SELECT COUNT(*) n FROM rw_sheet sh JOIN rw_class_scheme cs ON cs.term_id=sh.term_id AND cs.section_id=sh.section_id WHERE cs.scheme_id=? AND sh.status='Approved'`, s.id).n;
  const oldKeys = J(s.components, []).map((c) => c.key).join(",");
  if (locked && v.comps.map((c) => c.key).join(",") !== oldKeys) throw bad(`${locked} approved sheet(s) use these parts. Reopen them or create a new scheme to change the parts.`);
  run("UPDATE rw_scheme SET name=?, components=?, scale=?, traits=?, rating=?, report_mode=?, pass_mark=?, updated_at=? WHERE id=?", String(b.name ?? s.name).slice(0, 80), JSON.stringify(v.comps), JSON.stringify(v.scale), JSON.stringify(v.traits), JSON.stringify(v.rating), (b.report_mode ?? s.report_mode) === "cumulative" ? "cumulative" : "term", v.scale.find((x) => x.fail)?.min ?? 0, now(), s.id);
  audit(req.user, "results.scheme.update", "rw_scheme", s.id, { name: b.name ?? s.name });
  return { ok: true, scheme: schemeOut(schemeRow(s.id)) };
}));
r.post("/api/rw/schemes/:id/assign", wrap((req) => {
  needAdmin(req); const s = schemeRow(req.params.id); if (!s) throw bad("Scheme not found", 404);
  const term = termRow(req.body?.term_id); const ids = (req.body?.section_ids || []).map(Number).filter(Boolean);
  let moved = 0, skipped = [];
  for (const id of ids) {
    const cur = q1("SELECT scheme_id FROM rw_class_scheme WHERE term_id=? AND section_id=?", term.id, id);
    if (cur?.scheme_id === s.id) continue;
    if (cur && q1("SELECT 1 FROM rw_cell c JOIN rw_sheet sh ON sh.id=c.sheet_id WHERE sh.term_id=? AND sh.section_id=? AND sh.kind='subject' AND TRIM(COALESCE(c.v,''))<>'' AND c.k<>'comment' LIMIT 1", term.id, id)
      && JSON.stringify(J(schemeRow(cur.scheme_id).components, []).map((c) => c.key)) !== JSON.stringify(J(s.components, []).map((c) => c.key))) { skipped.push(sectionRow(id)); continue; }
    run("INSERT OR REPLACE INTO rw_class_scheme (term_id,section_id,scheme_id) VALUES (?,?,?)", term.id, id, s.id); ensureSheets(term.id, id); moved++;
  }
  return { ok: true, assigned: moved, skipped: skipped.map((x) => `${x.grade} ${x.arm}`) };
}));
r.post("/api/rw/classes/:id/subjects", wrap((req) => {
  needAdmin(req); const term = termRow(req.body?.term_id); const name = String(req.body?.name || "").trim().slice(0, 60);
  if (!name) throw bad("Subject name is required.");
  const sub = q1("SELECT id, code FROM subjects WHERE lower(name)=lower(?)", name);
  run("INSERT OR IGNORE INTO rw_class_subject (term_id,section_id,subject_id,name,code) VALUES (?,?,?,?,?)", term.id, req.params.id, sub?.id ?? null, name, sub?.code ?? name.slice(0, 3).toUpperCase());
  ensureSheets(term.id, Number(req.params.id)); return { ok: true };
}));
r.delete("/api/rw/classes/:id/subjects/:name", wrap((req) => {
  needAdmin(req); const term = termRow(req.query.term_id); const sh = q1("SELECT * FROM rw_sheet WHERE term_id=? AND section_id=? AND kind='subject' AND subject=?", term.id, req.params.id, req.params.name);
  if (sh && q1("SELECT 1 FROM rw_cell WHERE sheet_id=? AND TRIM(COALESCE(v,''))<>'' LIMIT 1", sh.id)) throw bad("This subject already has scores. Clear them first.");
  if (sh) { run("DELETE FROM rw_sheet WHERE id=?", sh.id); }
  run("DELETE FROM rw_class_subject WHERE term_id=? AND section_id=? AND name=?", term.id, req.params.id, req.params.name);
  return { ok: true };
}));

/* sheets */
r.get("/api/rw/sheets", wrap((req) => {
  const term = termRow(req.query.term_id); const sectionId = Number(req.query.section_id);
  if (!canSeeSection(req.user, sectionId)) throw bad("This class is not assigned to you.", 403);
  const scheme = schemeFor(term.id, sectionId); const sec = sectionRow(sectionId);
  if (!scheme) return { ok: true, class: sec, scheme: null, sheets: [] };
  const sheets = ensureSheets(term.id, sectionId);
  const mine = sheets.filter((sh) => canSeeSheet(req.user, sh));
  return { ok: true, class: { ...sec, label: classLabel(sec) }, scheme, admin: isAdmin(req.user), class_teacher: isClassTeacher(req.user, sectionId),
    sheets: mine.map((s) => ({ ...sheetOut(s, scheme, sec.students), editable: canEditSheet(req.user, s) })), subjects: q("SELECT * FROM rw_class_subject WHERE term_id=? AND section_id=? ORDER BY id", term.id, sectionId) };
}));
function loadSheet(id, user) {
  const sh = q1("SELECT * FROM rw_sheet WHERE id=?", id); if (!sh) throw bad("Sheet not found", 404);
  if (!canSeeSection(user, sh.section_id)) throw bad("This class is not assigned to you.", 403);
  if (!canSeeSheet(user, sh)) throw bad("You can only open the subjects you teach in this class.", 403);
  return sh;
}
r.get("/api/rw/sheet/:id", wrap((req) => {
  const sh = loadSheet(req.params.id, req.user); const scheme = schemeFor(sh.term_id, sh.section_id); const sec = sectionRow(sh.section_id); const term = termRow(sh.term_id);
  const studs = studentsOf(sh.section_id); const vals = {};
  for (const c of q("SELECT student_id,k,v FROM rw_cell WHERE sheet_id=?", sh.id)) (vals[c.student_id] ||= {})[c.k] = c.v;
  return { ok: true, sheet: sheetOut(sh, scheme, studs.length), class: { ...sec, label: classLabel(sec) }, term, scheme, columns: sheetColumns(sh, scheme),
    rows: studs.map((s) => ({ ...s, values: vals[s.id] || {} })), history: q("SELECT * FROM rw_history WHERE sheet_id=? ORDER BY id DESC LIMIT 30", sh.id),
    editable: canEditSheet(req.user, sh), admin: isAdmin(req.user) };
}));
function validateChange(col, v) {
  const x = String(v ?? "").trim();
  if (x === "") return "";
  if (col.type === "score") {
    const u = x.toUpperCase(); if (u === "ABS" || u === "EX") return u;
    const n = Number(x); if (Number.isNaN(n)) throw bad(`"${x}" is not a mark. Type a number, ABS or EX.`);
    if (n < 0 || n > col.max) throw bad(`${col.label} must be between 0 and ${col.max} (got ${x}).`);
    return String(Math.round(n * 10) / 10);
  }
  if (col.type === "int") { const n = Number(x); if (!Number.isInteger(n) || n < 0) throw bad(`Days present must be a whole number (got ${x}).`); return String(n); }
  if (col.type === "rating") { const u = x.toUpperCase(); if (u === "ABS" || u === "EX") return u; if (!col.options.includes(x)) throw bad(`"${x}" is not one of: ${col.options.join(", ")}.`); return x; }
  if (col.type === "text") { if (x.length > col.limit) throw bad(`${col.label} is limited to ${col.limit} characters.`); return x; }
  return x;
}
r.put("/api/rw/sheet/:id", wrap((req) => {
  const sh = loadSheet(req.params.id, req.user); const scheme = schemeFor(sh.term_id, sh.section_id);
  if (!canEditSheet(req.user, sh)) throw bad(`This sheet is ${sh.status.toLowerCase()} and locked. ${sh.status === "Approved" ? "Ask an administrator to reopen it for correction." : "Wait for review or ask for it to be returned."}`, 409);
  if (req.body?.revision != null && Number(req.body.revision) !== sh.revision) throw bad(`Someone saved this sheet after you opened it (now revision ${sh.revision}). Refresh to load the latest, then reapply your edits.`, 409);
  const cols = Object.fromEntries(sheetColumns(sh, scheme).map((c) => [c.key, c]));
  const valid = new Set(studentsOf(sh.section_id).map((s) => s.id));
  const changes = req.body?.changes || [];
  const up = db.prepare("INSERT INTO rw_cell (sheet_id,student_id,k,v) VALUES (?,?,?,?) ON CONFLICT(sheet_id,student_id,k) DO UPDATE SET v=excluded.v");
  const errors = [];
  const ok = [];
  for (const ch of changes) {
    const col = cols[ch.key]; if (!col) { errors.push(`Unknown column ${ch.key}`); continue; }
    if (!valid.has(Number(ch.student_id))) { errors.push(`Learner ${ch.student_id} is not in this class`); continue; }
    try { ok.push([Number(ch.student_id), ch.key, validateChange(col, ch.value)]); } catch (e) { errors.push(e.message); }
  }
  if (errors.length) throw bad(errors.slice(0, 3).join(" · ") + (errors.length > 3 ? ` (+${errors.length - 3} more)` : ""));
  const rev = sh.revision + 1;
  db.transaction(() => { for (const [sid, k, v] of ok) up.run(sh.id, sid, k, v); run("UPDATE rw_sheet SET revision=?, updated_at=?, updated_by=? WHERE id=?", rev, now(), req.user.name, sh.id); history(sh.id, rev, req.user.name, ["Draft", "Returned"].includes(sh.status) ? "Saved" : `Edited by administrator (${sh.status.toLowerCase()} sheet)`, null, ok.length); })();
  return { ok: true, revision: rev, saved: ok.length };
}));
r.post("/api/rw/sheet/:id/submit", wrap((req) => {
  const sh = loadSheet(req.params.id, req.user); const scheme = schemeFor(sh.term_id, sh.section_id);
  if (!["Draft", "Returned"].includes(sh.status)) throw bad(`This sheet is already ${sh.status.toLowerCase()}.`, 409);
  if (req.body?.revision != null && Number(req.body.revision) !== sh.revision) throw bad("A newer revision exists. Refresh before submitting.", 409);
  const p = sheetProgress(sh, scheme, studentsOf(sh.section_id).length);
  if (p.filled < p.required) throw bad(`${p.required - p.filled} required cell(s) are still empty. Type a mark, ABS for absent or EX for exempt.`, 409);
  run("UPDATE rw_sheet SET status='Submitted', submitted_at=?, submitted_by=?, note=NULL, updated_at=? WHERE id=?", now(), req.user.name, now(), sh.id);
  history(sh.id, sh.revision, req.user.name, "Submitted for review");
  return { ok: true, status: "Submitted" };
}));
r.post("/api/rw/sheet/:id/return", wrap((req) => {
  needAdmin(req); const sh = loadSheet(req.params.id, req.user);
  const note = String(req.body?.note || "").trim(); if (!note) throw bad("Write a correction note so the teacher knows what to fix.");
  if (note.length > 2000) throw bad("The note is limited to 2000 characters.");
  run("UPDATE rw_sheet SET status='Returned', note=?, approved_at=NULL, approved_by=NULL, updated_at=? WHERE id=?", note, now(), sh.id);
  history(sh.id, sh.revision, req.user.name, "Returned for correction", note);
  return { ok: true, status: "Returned" };
}));
function approve(sh, user) {
  const sameUser = sh.submitted_by === user.name;
  if (sameUser && !setting("access", {}).self_approval && !["Principal", "School Admin", "Super Admin"].includes(user.role)) throw bad("You submitted this sheet. Another reviewer must approve it.", 403);
  run("UPDATE rw_sheet SET status='Approved', approved_at=?, approved_by=?, updated_at=? WHERE id=?", now(), user.name, now(), sh.id);
  history(sh.id, sh.revision, user.name, "Approved");
}
r.post("/api/rw/sheet/:id/approve", wrap((req) => {
  needAdmin(req); const sh = loadSheet(req.params.id, req.user);
  if (sh.status !== "Submitted") throw bad(`Only submitted sheets can be approved (this one is ${sh.status.toLowerCase()}).`, 409);
  approve(sh, req.user); return { ok: true, status: "Approved" };
}));
r.post("/api/rw/review/approve-all", wrap((req) => {
  needAdmin(req); const term = termRow(req.body?.term_id); const sid = req.body?.section_id ? Number(req.body.section_id) : null;
  const list = q(`SELECT * FROM rw_sheet WHERE term_id=? AND status='Submitted' ${sid ? "AND section_id=?" : ""}`, term.id, ...(sid ? [sid] : []));
  let n = 0; db.transaction(() => { for (const sh of list) { approve(sh, req.user); n++; } })();
  return { ok: true, approved: n };
}));
r.post("/api/rw/sheet/:id/reopen", wrap((req) => {
  needAdmin(req); const sh = loadSheet(req.params.id, req.user);
  const reason = String(req.body?.reason || "").trim(); if (!reason) throw bad("Give a reason for the correction.");
  run("UPDATE rw_sheet SET status='Returned', note=?, approved_at=NULL, approved_by=NULL, updated_at=? WHERE id=?", "Correction: " + reason, now(), sh.id);
  run("INSERT INTO rw_correction (term_id,section_id,sheet_id,reason,status,requested_by,requested_at,decided_by,decided_at) VALUES (?,?,?,?, 'Reopened', ?, ?, ?, ?)", sh.term_id, sh.section_id, sh.id, reason, req.user.name, now(), req.user.name, now());
  history(sh.id, sh.revision, req.user.name, "Reopened for correction", reason);
  return { ok: true };
}));
r.get("/api/rw/review", wrap((req) => {
  const term = termRow(req.query.term_id); const sid = req.query.section_id ? Number(req.query.section_id) : null;
  const status = req.query.status || "";
  const rows = q(`SELECT sh.*, g.name grade, s.name arm, g.order_no FROM rw_sheet sh JOIN sections s ON s.id=sh.section_id JOIN grades g ON g.id=s.grade_id
    WHERE sh.term_id=? ${sid ? "AND sh.section_id=?" : ""} ${status ? "AND sh.status=?" : "AND sh.status IN ('Submitted','Returned','Approved')"} ORDER BY sh.status='Submitted' DESC, g.order_no, s.name, sh.kind='general', sh.id`, term.id, ...(sid ? [sid] : []), ...(status ? [status] : []))
    .filter((x) => canSeeSection(req.user, x.section_id));
  const cache = {};
  return { ok: true, sheets: rows.slice(0, 400).map((sh) => { const k = sh.section_id; cache[k] ||= { scheme: schemeFor(term.id, k), n: q1("SELECT COUNT(*) n FROM students WHERE section_id=? AND status='Active'", k).n }; return { ...sheetOut(sh, cache[k].scheme, cache[k].n), class: `${sh.grade} ${sh.arm}`, section_id: sh.section_id }; }),
    counts: Object.fromEntries(q("SELECT status, COUNT(*) n FROM rw_sheet WHERE term_id=? GROUP BY status", term.id).map((x) => [x.status, x.n])) };
}));

/* excel */
r.get("/api/rw/sheet/:id/xlsx", wrap((req, res) => {
  const sh = loadSheet(req.params.id, req.user); const scheme = schemeFor(sh.term_id, sh.section_id); const sec = sectionRow(sh.section_id); const term = termRow(sh.term_id);
  const cols = sheetColumns(sh, scheme); const vals = {};
  for (const c of q("SELECT student_id,k,v FROM rw_cell WHERE sheet_id=?", sh.id)) (vals[c.student_id] ||= {})[c.k] = c.v;
  const head = ["Name", "Admission no.", ...cols.map((c) => (c.type === "score" ? `${c.label} (/${c.max})` : c.label))];
  const aoa = [head, ...studentsOf(sh.section_id).map((s) => [s.name, s.admission_no, ...cols.map((c) => { const v = vals[s.id]?.[c.key]; return v == null ? "" : (c.type === "score" || c.type === "int") && !Number.isNaN(Number(v)) && v !== "" ? Number(v) : v; })]),
    [], [`${classLabel(sec)} · ${sh.subject} · ${term.name} ${term.session} · revision ${sh.revision}`],
    [sh.kind === "subject" ? "Type a mark, ABS for absent or EX for exempt. Leave a cell blank to keep what is saved. Do not add or remove rows or columns." : `Ratings: ${scheme.rating.join(", ")}. Leave a cell blank to keep what is saved. Do not add or remove rows or columns.`]];
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = head.map((h, i) => ({ wch: i === 0 ? 28 : Math.max(12, String(h).length + 2) }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Scores");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${safe(`${sh.subject}-${classLabel(sec)}-${term.short || term.name}-scores.xlsx`)}"`);
  res.end(buf);
}));
r.post("/api/rw/sheet/:id/import", wrap((req) => {
  const sh = loadSheet(req.params.id, req.user); const scheme = schemeFor(sh.term_id, sh.section_id);
  const b64 = String(req.body?.file || "").replace(/^data:[^,]*,/, ""); if (!b64) throw bad("Choose an Excel workbook (.xlsx) or CSV file.");
  const wb = XLSX.read(Buffer.from(b64, "base64"), { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: false });
  const hi = rows.findIndex((r0) => r0.some((c) => /admission/i.test(String(c)))); if (hi < 0) throw bad("No \"Admission no.\" column was found. Download the sheet first and fill that file.");
  const head = rows[hi].map((h) => String(h).trim()); const cols = sheetColumns(sh, scheme);
  const map = cols.map((c) => ({ c, i: head.findIndex((h) => h.toLowerCase().startsWith(c.label.toLowerCase())) })).filter((x) => x.i >= 0);
  const ai = head.findIndex((h) => /admission/i.test(h));
  const byAdm = Object.fromEntries(studentsOf(sh.section_id).map((s) => [String(s.admission_no).trim().toLowerCase(), s]));
  const changes = [], issues = [];
  for (const row of rows.slice(hi + 1)) {
    const adm = String(row[ai] ?? "").trim(); if (!adm) continue;
    const st = byAdm[adm.toLowerCase()]; if (!st) { issues.push(`Admission no. ${adm} is not in this class`); continue; }
    for (const { c, i } of map) {
      const v = String(row[i] ?? "").trim(); if (v === "") continue;
      try { changes.push({ student_id: st.id, key: c.key, value: validateChange(c, v) }); } catch (e) { issues.push(`${st.name}: ${e.message}`); }
    }
  }
  return { ok: true, changes, issues, columns: map.map((x) => x.c.label) };
}));
r.post("/api/rw/sheet/:id/fill-attendance", wrap((req) => {
  const sh = loadSheet(req.params.id, req.user); if (sh.kind !== "general") throw bad("Attendance is filled on the general sheet.");
  const term = termRow(sh.term_id);
  const days = q1("SELECT COUNT(DISTINCT date) n FROM attendance_sessions WHERE section_id=? AND period=0 AND date BETWEEN ? AND ?", sh.section_id, term.starts || "0000", term.ends || "9999").n;
  if (!days) throw bad(`The attendance register has no days for this class between ${fmtDate(term.starts)} and ${fmtDate(term.ends)}.`);
  const present = q(`SELECT ar.student_id, SUM(CASE WHEN upper(ar.status) IN ('PRESENT','LATE') THEN 1 WHEN upper(ar.status)='HALF-DAY' THEN 0.5 ELSE 0 END) p
    FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE s.section_id=? AND s.period=0 AND s.date BETWEEN ? AND ? GROUP BY ar.student_id`, sh.section_id, term.starts || "0000", term.ends || "9999");
  const map = Object.fromEntries(present.map((x) => [x.student_id, x.p]));
  // the register covers part of the term: scale to the days school opened
  const opened = term.days_opened || days; const factor = opened / days;
  const changes = studentsOf(sh.section_id).filter((s) => map[s.id] != null).map((s) => ({ student_id: s.id, key: "days_present", value: String(Math.min(opened, Math.round(map[s.id] * factor))) }));
  return { ok: true, changes, register_days: days, opened };
}));

/* calculation */
r.get("/api/rw/calc", wrap((req) => {
  const term = termRow(req.query.term_id); const sid = Number(req.query.section_id);
  if (!canSeeSection(req.user, sid)) throw bad("This class is not assigned to you.", 403);
  const c = latestCalc(term.id, sid); if (c) delete c.data;
  return { ok: true, readiness: readiness(term.id, sid), latest: c };
}));
r.get("/api/rw/calc/summary", wrap((req) => {
  const term = termRow(req.query.term_id);
  const rows = q("SELECT cs.section_id, g.name grade, s.name arm, g.order_no FROM rw_class_scheme cs JOIN sections s ON s.id=cs.section_id JOIN grades g ON g.id=s.grade_id WHERE cs.term_id=? ORDER BY g.order_no, s.name", term.id)
    .filter((x) => canSeeSection(req.user, x.section_id));
  return { ok: true, classes: rows.map((x) => { const c = latestCalc(term.id, x.section_id); const st = q("SELECT status, COUNT(*) n FROM rw_sheet WHERE term_id=? AND section_id=? GROUP BY status", term.id, x.section_id);
    const by = Object.fromEntries(st.map((y) => [y.status, y.n])); const total = st.reduce((a, y) => a + y.n, 0);
    return { section_id: x.section_id, label: `${x.grade} ${x.arm}`, sheets: total, approved: by.Approved || 0, submitted: by.Submitted || 0, returned: by.Returned || 0, draft: by.Draft || 0,
      calc: c ? { at: c.at, stale: c.stale, class_average: c.data?.stats?.class_average, pass_rate: c.data?.stats?.pass_rate } : null,
      released: !!q1("SELECT 1 FROM rw_release WHERE term_id=? AND section_id=? AND status='Published'", term.id, x.section_id) }; }) };
}));
r.post("/api/rw/calc", wrap((req) => {
  needAdmin(req); const term = termRow(req.body?.term_id); const ids = (req.body?.section_ids || [req.body?.section_id]).map(Number).filter(Boolean);
  const out = [];
  for (const id of ids) {
    const rd = readiness(term.id, id);
    if (!rd.ready) { out.push({ section_id: id, ok: false, error: rd.blockers.join("; ") }); continue; }
    out.push({ section_id: id, ok: true, ...calculate(term.id, id, req.user) });
  }
  audit(req.user, "results.calculate", "rw_calc", ids.join(","), { term_id: term.id });
  return { ok: true, results: out };
}));
r.get("/api/rw/broadsheet", wrap((req, res) => {
  needAllMarks(req);
  const term = termRow(req.query.term_id); const sid = Number(req.query.section_id);
  if (!canSeeSection(req.user, sid)) throw bad("This class is not assigned to you.", 403);
  const c = latestCalc(term.id, sid);
  if (!c) return { ok: true, calc: null };
  if (req.query.format === "xlsx") {
    const d = c.data; const cols = setting("access", {}).columns || { total: true, grade: true, position: true };
    const head = ["Pos.", "Student", "Admission no.", ...d.subjects.flatMap((s) => [cols.total !== false ? `${s} total` : null, cols.grade !== false ? `${s} grade` : null].filter(Boolean)), "Total", "Average", "Grade"];
    const body = [...d.students].sort((a, b) => (parseInt(a.position) || 1e9) - (parseInt(b.position) || 1e9)).map((s) => [cols.position !== false ? s.position || "" : "", s.name, s.admission_no,
      ...d.subjects.flatMap((n) => { const x = s.subjects[n] || {}; return [cols.total !== false ? (x.total ?? (x.exempt ? "EX" : "")) : null, cols.grade !== false ? (x.grade ?? "") : null].filter((v) => v !== null); }), s.total, s.average ?? "", s.grade ?? ""]);
    const ins = [["Subject", "Average", "Highest", "Lowest", "Students", "Pass rate %"], ...d.subjects.map((n) => { const x = d.stats.subjects[n] || {}; return [n, x.average ?? "", x.highest ?? "", x.lowest ?? "", x.students ?? 0, x.pass_rate ?? ""]; })];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...body]), "Broadsheet"); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ins), "Subject insights");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${safe(`Broadsheet-${d.class.label}-${term.short || term.name}.xlsx`)}"`);
    return void res.end(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  }
  return { ok: true, calc: c, columns: setting("access", {}).columns || { total: true, grade: true, position: true } };
}));

/* promotions */
r.get("/api/rw/promotions", wrap((req) => {
  const term = termRow(req.query.term_id); const sid = Number(req.query.section_id);
  const c = latestCalc(term.id, sid); if (!c) return { ok: true, rows: [], calc: null };
  const dec = Object.fromEntries(q("SELECT * FROM rw_promotion WHERE term_id=?", term.id).map((x) => [x.student_id, x]));
  const th = setting("analytics", {}).at_risk_below ?? 40;
  return { ok: true, calc: { at: c.at, stale: c.stale }, rows: c.data.students.map((s) => {
    const rec = !s.rankable ? "No result" : s.pass && s.average >= th ? "Promote" : s.average >= th - 10 ? "Promote on trial" : "Repeat class";
    return { id: s.id, name: s.name, admission_no: s.admission_no, average: s.average, grade: s.grade, position: s.position, fails: s.fails, recommendation: rec, decision: dec[s.id]?.decision || null, note: dec[s.id]?.note || "", by: dec[s.id]?.by || null };
  }) };
}));
r.post("/api/rw/promotions", wrap((req) => {
  needAdmin(req); const term = termRow(req.body?.term_id); const list = req.body?.decisions || [];
  const up = db.prepare("INSERT INTO rw_promotion (term_id,student_id,decision,note,by,at) VALUES (?,?,?,?,?,?) ON CONFLICT(term_id,student_id) DO UPDATE SET decision=excluded.decision, note=excluded.note, by=excluded.by, at=excluded.at");
  db.transaction(() => { for (const d of list) if (d.decision) up.run(term.id, d.student_id, String(d.decision).slice(0, 40), String(d.note || "").slice(0, 300), req.user.name, now()); })();
  return { ok: true, saved: list.length };
}));

/* settings */
r.get("/api/rw/settings", wrap(() => ({ ok: true, access: setting("access", {}), notifications: setting("notifications", {}), midterm: setting("midterm", {}), analytics: setting("analytics", {}), signatures: setting("signatures", {}) })));
r.put("/api/rw/settings", wrap((req) => {
  needAdmin(req); const b = req.body || {};
  for (const k of ["access", "notifications", "midterm", "analytics"]) if (b[k]) putSetting(k, { ...setting(k, {}), ...b[k] });
  if (b.signatures) {
    const cur = setting("signatures", {});
    for (const who of ["principal", "class_teacher"]) if (b.signatures[who]) {
      const s = b.signatures[who];
      if (s.image && !/^data:image\/jpe?g;base64,/i.test(s.image)) throw bad("Signature images are stored as JPEG. Draw it again or upload a PNG/JPEG image.");
      if (s.image && s.image.length > 700000) throw bad("The signature image is too large (keep it under 500 KB).");
      cur[who] = { ...(cur[who] || {}), ...s };
    }
    putSetting("signatures", cur);
  }
  audit(req.user, "results.settings", "rw_settings", Object.keys(b).join(","), null);
  return { ok: true };
}));

/* release desk */
r.get("/api/rw/release", wrap((req) => {
  const term = termRow(req.query.term_id); const gradeName = req.query.grade || null;
  const arms = q(`SELECT cs.section_id, g.name grade, s.name arm, g.order_no FROM rw_class_scheme cs JOIN sections s ON s.id=cs.section_id JOIN grades g ON g.id=s.grade_id
    WHERE cs.term_id=? ${gradeName ? "AND g.name=?" : ""} ORDER BY g.order_no, s.name`, term.id, ...(gradeName ? [gradeName] : []));
  const holds = q(`SELECT h.*, ${fullName} name, st.admission_no, g.name grade, s.name arm FROM rw_hold h JOIN students st ON st.id=h.student_id JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id WHERE h.term_id=?`, term.id);
  return { ok: true, term, grades: q("SELECT DISTINCT g.name, g.order_no FROM rw_class_scheme cs JOIN sections s ON s.id=cs.section_id JOIN grades g ON g.id=s.grade_id WHERE cs.term_id=? ORDER BY g.order_no", term.id).map((x) => x.name),
    arms: arms.map((a) => { const chk = releaseChecks(term.id, a.section_id); const rel = q1("SELECT * FROM rw_release WHERE term_id=? AND section_id=? ORDER BY id DESC LIMIT 1", term.id, a.section_id);
      const n = q1("SELECT COUNT(*) n FROM students WHERE section_id=? AND status='Active'", a.section_id).n;
      return { section_id: a.section_id, label: `${a.grade} ${a.arm}`, students: n, published: q1("SELECT COUNT(*) n FROM rw_card WHERE term_id=? AND section_id=?", term.id, a.section_id).n,
        held: holds.filter((h) => h.grade === a.grade && h.arm === a.arm).length, ...chk, release: rel ? { ...rel, delivery: J(rel.delivery, null) } : null }; }),
    holds, scheduled: q(`SELECT r.*, g.name grade, s.name arm FROM rw_release r JOIN sections s ON s.id=r.section_id JOIN grades g ON g.id=s.grade_id WHERE r.term_id=? AND r.status='Scheduled' ORDER BY r.scheduled_for`, term.id),
    recent: q(`SELECT r.*, g.name grade, s.name arm FROM rw_release r JOIN sections s ON s.id=r.section_id JOIN grades g ON g.id=s.grade_id WHERE r.term_id=? AND r.status IN ('Published','Failed') ORDER BY r.id DESC LIMIT 12`, term.id).map((x) => ({ ...x, delivery: J(x.delivery, null) })) };
}));
r.post("/api/rw/release", wrap((req) => {
  needAdmin(req); const term = termRow(req.body?.term_id); const ids = (req.body?.section_ids || []).map(Number).filter(Boolean);
  if (!ids.length) throw bad("Select at least one eligible class.");
  const when = req.body?.schedule_for ? String(req.body.schedule_for).replace("T", " ").slice(0, 16) + ":00" : null;
  if (when && when <= now()) throw bad("Choose a release time in the future.");
  const results = [];
  for (const id of ids) {
    const chk = releaseChecks(term.id, id); const label = classLabel(sectionRow(id));
    if (!chk.eligible) { results.push({ section_id: id, label, ok: false, error: chk.checks.filter((c) => !c.ok).map((c) => c.detail).join("; ") }); continue; }
    if (when) { const rid = Number(run("INSERT INTO rw_release (term_id,section_id,status,scheduled_for,by) VALUES (?,?, 'Scheduled', ?, ?)", term.id, id, when, req.user.name).lastInsertRowid); results.push({ section_id: id, label, ok: true, scheduled: when, id: rid }); continue; }
    results.push({ section_id: id, label, ok: true, ...publish(term.id, id, req.user) });
  }
  return { ok: true, results };
}));
r.delete("/api/rw/release/:id", wrap((req) => { needAdmin(req); run("UPDATE rw_release SET status='Cancelled' WHERE id=? AND status='Scheduled'", req.params.id); return { ok: true }; }));
r.post("/api/rw/holds", wrap((req) => {
  needAdmin(req); const term = termRow(req.body?.term_id); const adm = String(req.body?.student || "").trim();
  const st = q1(`SELECT st.id, ${fullName} name FROM students st WHERE st.status='Active' AND (lower(st.admission_no)=lower(?) OR lower(${fullName})=lower(?))`, adm, adm);
  if (!st) throw bad(`No active learner matches "${adm}". Use the admission number.`);
  run("INSERT OR REPLACE INTO rw_hold (term_id,student_id,reason,by,at) VALUES (?,?,?,?,?)", term.id, st.id, String(req.body?.reason || "Held by the school").slice(0, 200), req.user.name, now());
  return { ok: true, student: st };
}));
r.delete("/api/rw/holds/:sid", wrap((req) => { needAdmin(req); const term = termRow(req.query.term_id); run("DELETE FROM rw_hold WHERE term_id=? AND student_id=?", term.id, req.params.sid); return { ok: true }; }));

/* cards: preview, print centre, files */
r.get("/api/rw/card", wrap((req, res) => {
  needAllMarks(req);
  const term = termRow(req.query.term_id); const sid = Number(req.query.section_id); const stu = Number(req.query.student_id);
  if (!canSeeSection(req.user, sid)) throw bad("This class is not assigned to you.", 403);
  const cards = cardsFor(term.id, sid, { includeHeld: true, onlyIds: stu ? [stu] : null, allowSample: true }).slice(0, 1);
  if (!cards.length) throw bad("Calculate this class first: a card is drawn from the calculated result.", 409);
  const pdf = cardsPdf(cards, { signatures: sigImages() });
  res.setHeader("Content-Type", "application/pdf"); res.setHeader("Content-Disposition", `inline; filename="${safe(`${cards[0].student.admission_no}_${cards[0].student.name}.pdf`)}"`);
  res.end(pdf);
}));
r.get("/api/rw/students", wrap((req) => {
  needAllMarks(req);
  const term = termRow(req.query.term_id); const sid = Number(req.query.section_id); let c = latestCalc(term.id, sid);
  if (!c?.data && req.query.sample !== "0") c = sampleCalc(term.id, sid);
  const sch = schemeFor(term.id, sid); const ct = countryOf(sch?.country);
  return { ok: true, sample: !!c?.sample, format: sch?.id ? { name: sch.name, country: ct.code, flag: ct.flag, country_name: ct.name, template: sch.template } : null,
    students: c?.data ? c.data.students.map((s) => ({ id: s.id, name: s.name, admission_no: s.admission_no, average: s.average, position: s.position, grade: s.grade })).sort((a, b) => a.name.localeCompare(b.name)) : [] };
}));
r.post("/api/rw/print", wrap((req) => {
  needAdmin(req); const term = termRow(req.body?.term_id); const ids = (req.body?.section_ids || []).map(Number).filter(Boolean).slice(0, 30);
  if (!ids.length) throw bad("Select at least one class.");
  const fmt = req.body?.format === "zip" ? "zip" : "pdf"; const order = ["name", "admission", "position"].includes(req.body?.order) ? req.body.order : "name";
  const duplex = fmt === "pdf" && !!req.body?.duplex; const includeHeld = !!req.body?.include_held; const sigs = sigImages();
  const files = []; const skipped = [];
  const zipEntries = [];
  for (const id of ids) {
    const sec = sectionRow(id); const label = classLabel(sec);
    const cards = cardsFor(term.id, id, { order, includeHeld, allowSample: !!req.body?.sample });
    if (!cards.length) { skipped.push(`${label}: not calculated yet — tick “Include sample cards” to proof the format`); continue; }
    const tag = cards[0].sample ? "SAMPLE-" : "";
    if (fmt === "pdf") files.push(storeFile(safe(`${tag}${label}-${term.short || term.name}-report-cards.pdf`), "application/pdf", cardsPdf(cards, { duplex, signatures: sigs }), { term: term.name, class: label, cards: cards.length, format: "PDF" }, req.user.name));
    else for (const c of cards) zipEntries.push({ name: `${safe(label)}/${safe(`${c.student.admission_no}_${c.student.name}`)}.pdf`, data: cardsPdf([c], { signatures: sigs }) });
  }
  if (fmt === "zip" && zipEntries.length) files.push(storeFile(safe(`${term.short || term.name}_report_cards.zip`), "application/zip", zipStore(zipEntries), { term: term.name, classes: ids.length, cards: zipEntries.length, format: "ZIP" }, req.user.name));
  return { ok: true, files, skipped };
}));
r.get("/api/rw/files", wrap((req) => ({ ok: true, files: q("SELECT id,name,mime,size,meta,by,at FROM rw_file ORDER BY at DESC LIMIT 15").map((f) => ({ ...f, meta: J(f.meta, {}) })) })));
r.get("/api/rw/files/:id", wrap((req, res) => {
  const f = q1("SELECT * FROM rw_file WHERE id=?", req.params.id); if (!f) throw bad("File not found or expired", 404);
  res.setHeader("Content-Type", f.mime); res.setHeader("Content-Disposition", `attachment; filename="${f.name}"`); res.end(f.data);
}));

/* analytics */
r.get("/api/rw/analytics", wrap((req) => {
  needAllMarks(req);
  const term = termRow(req.query.term_id); const set = setting("analytics", {});
  const classes = []; const subj = {}; const dist = {}; const top = []; let atRisk = 0;
  for (const x of q("SELECT cs.section_id FROM rw_class_scheme cs WHERE cs.term_id=?", term.id)) {
    if (!canSeeSection(req.user, x.section_id)) continue;
    const c = latestCalc(term.id, x.section_id); if (!c?.data) continue;
    const d = c.data; classes.push({ section_id: x.section_id, label: d.class.label, average: d.stats.class_average, pass_rate: d.stats.pass_rate, students: d.stats.rankable, stale: c.stale });
    for (const [n, s] of Object.entries(d.stats.subjects)) { if (s.average == null) continue; (subj[n] ||= []).push(s.average); }
    for (const s of d.students) { if (!s.rankable) continue; dist[s.grade] = (dist[s.grade] || 0) + 1; if (s.average < (set.at_risk_below ?? 40)) atRisk++; top.push({ name: s.name, class: d.class.label, average: s.average, grade: s.grade }); }
  }
  top.sort((a, b) => b.average - a.average);
  return { ok: true, classes, subjects: Object.entries(subj).map(([n, v]) => ({ name: n, average: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1), classes: v.length })).sort((a, b) => b.average - a.average),
    distribution: Object.entries(dist).map(([g, n]) => ({ g, n })).sort((a, b) => a.g.localeCompare(b.g)), top: top.slice(0, 10), at_risk: atRisk, at_risk_below: set.at_risk_below ?? 40 };
}));
r.get("/api/rw/history/:sheet", wrap((req) => { loadSheet(req.params.sheet, req.user); return { ok: true, history: q("SELECT * FROM rw_history WHERE sheet_id=? ORDER BY id DESC LIMIT 100", req.params.sheet) }; }));
r.get("/api/rw/corrections", wrap((req) => { const term = termRow(req.query.term_id);
  return { ok: true, rows: q(`SELECT c.*, sh.subject, g.name grade, s.name arm FROM rw_correction c JOIN rw_sheet sh ON sh.id=c.sheet_id JOIN sections s ON s.id=c.section_id JOIN grades g ON g.id=s.grade_id WHERE c.term_id=? ORDER BY c.id DESC LIMIT 50`, term.id),
    published: q(`SELECT DISTINCT r.section_id, g.name||' '||s.name label FROM rw_release r JOIN sections s ON s.id=r.section_id JOIN grades g ON g.id=s.grade_id WHERE r.term_id=? AND r.status='Published'`, term.id) }; }));

/** A teacher's own marks work for the current term: every sheet they can open in the classes they teach,
 *  with how complete it is. Used by the teacher dashboard ("Marks to finish"). */
export function myMarks(u) {
  ensure(); const term = termRow(); if (!term || !u) return { term: null, sheets: [] };
  const secs = q(`SELECT section_id id FROM teacher_subjects WHERE teacher_id=? UNION SELECT section_id FROM timetable_slots WHERE teacher_id=?
    UNION SELECT id FROM sections WHERE class_teacher_id=?`, u.id, u.id, u.id).map((x) => x.id);
  const out = [];
  for (const sid of secs.slice(0, 40)) {
    const scheme = schemeFor(term.id, sid); const sec = sectionRow(sid); if (!scheme || !sec) continue;
    for (const sh of ensureSheets(term.id, sid)) {
      if (isAdmin(u) ? sh.teacher_id !== u.id : !canSeeSheet(u, sh)) continue;
      const pr = sheetProgress(sh, scheme, sec.students);
      out.push({ id: sh.id, section_id: sid, class: classLabel(sec), order_no: sec.order_no, kind: sh.kind, subject: sh.kind === "general" ? "Attendance & comments" : sh.subject,
        status: sh.status, pct: pr.pct, students: sec.students });
    }
  }
  out.sort((a, b) => (a.status === "Returned" ? -1 : 0) - (b.status === "Returned" ? -1 : 0) || a.pct - b.pct || a.order_no - b.order_no);
  return { term: { id: term.id, name: term.name, session: term.session }, sheets: out };
}
r.get("/api/rw/my-marks", wrap((req) => ({ ok: true, ...myMarks(req.user) })));

export default r;
