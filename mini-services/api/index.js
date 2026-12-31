// LearnX Express API — entry. Auth + dashboard + search.
import crypto from "node:crypto";
import { accessPolicy } from "./lib/access.js";
import express from "express";
import cors from "cors";
import { all, get, run, ok, fail, userFromRequest, requireAuth, audit, int } from "./lib/db.js";
import { hash } from "./lib/crypto.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "24mb" })); // 24mb: AI paper-form scans arrive as base64 (15MB file ≈ 20MB JSON)
// Role access policy: students/parents/visitors reach only their own pages' endpoints; staff change only the modules
// their role works in; the Auditor is read-only (lib/access.js mirrors src/lib/school/roles.ts).
app.use(accessPolicy);

/* School currency (Settings → Regional defaults): API messages and labels are written with "₹"; when the
 * school uses another currency the symbol is swapped in every JSON string the API returns. Read with a short cache. */
const CUR_SYMBOL = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED ", SGD: "S$", NGN: "₦", KES: "KSh ", GHS: "GH₵", ZAR: "R " };
let curCache = { at: 0, sym: "₹" };
export function schoolCurrencySymbol() {
  if (Date.now() - curCache.at > 5000) {
    let sym = "₹";
    try { const r = get("SELECT currency FROM school_settings WHERE school_id=1"); sym = CUR_SYMBOL[String(r?.currency || "INR").split(" ")[0].toUpperCase()] || "₹"; } catch { /* table not ready */ }
    curCache = { at: Date.now(), sym };
  }
  return curCache.sym;
}
const swapCur = (v, sym, depth = 0) => {
  if (typeof v === "string") return v.includes("₹") ? v.split("₹").join(sym) : v;
  if (!v || typeof v !== "object" || depth > 12) return v;
  if (Array.isArray(v)) return v.map((x) => swapCur(x, sym, depth + 1));
  if (Buffer.isBuffer(v)) return v;
  const o = {}; for (const k of Object.keys(v)) o[k] = swapCur(v[k], sym, depth + 1); return o;
};
app.use((req, res, next) => {
  if (req.method === "PUT" && req.path === "/api/settings/school/general") curCache.at = 0;
  const json = res.json.bind(res);
  res.json = (body) => { const sym = schoolCurrencySymbol(); return json(sym === "₹" ? body : swapCur(body, sym)); };
  next();
});

app.get("/api/health", (req, res) => res.json({ ok: true, service: "learnx-api", time: new Date().toISOString() }));

// ---------- SCHEMA GUARD ----------
// marks upserts (marks/save + marks/save-matrix) rely on ON CONFLICT(exam_id, student_id,
// subject_id); the seed schema ships without that UNIQUE constraint, which made every
// marks save fail. Create it idempotently at boot (no-op once present).
try {
  run("CREATE UNIQUE INDEX IF NOT EXISTS ux_marks ON marks(exam_id, student_id, subject_id)");
} catch (e) {
  console.warn("[learnx-api] ux_marks skipped:", e.message);
}

// Wow-feature tables (idempotent): substitute assignments + failed-login capture.
try {
  run(`CREATE TABLE IF NOT EXISTS substitutions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    slot_id INTEGER NOT NULL,
    section_id INTEGER,
    period INTEGER,
    subject_id INTEGER,
    absent_teacher_id INTEGER,
    substitute_teacher_id INTEGER NOT NULL,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  run(`CREATE TABLE IF NOT EXISTS login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT,
    ok INTEGER DEFAULT 0,
    reason TEXT,
    at TEXT DEFAULT (datetime('now'))
  )`);
} catch (e) {
  console.warn("[learnx-api] wow tables skipped:", e.message);
}

// ---------- AUTH ----------
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json(fail("Email and password are required"));
  const user = get("SELECT * FROM users WHERE lower(email)=lower(?)", [email.trim()]);
  // Edition 9 (§S3): scrypt passwords (legacy sha256 verifies and upgrades in place)
  let pwOk = false;
  if (user) { try { const { verifyPassword } = await import("./lib/identity.js"); const chk = verifyPassword(password, user.password_hash); pwOk = chk.ok; if (chk.upgrade) run("UPDATE users SET password_hash=? WHERE id=?", [chk.upgrade, user.id]); } catch (e) { pwOk = user.password_hash === hash(password); } }
  if (!user || !pwOk) {
    try { run("INSERT INTO login_attempts (email, ok, reason) VALUES (?,0,?)", [email.trim(), user ? "wrong password" : "unknown email"]); } catch { }
    return res.status(401).json(fail("Invalid email or password", 401));
  }
  if (user.status !== "Active") return res.status(403).json(fail(`Account is ${user.status.toLowerCase()}. Contact your administrator.`, 403));
  // Students can use LearnX only while they are enrolled: once they leave, sign-in stops and the school keeps the records.
  if (user.role === "Student") {
    const st = get("SELECT status, leaving_date FROM students WHERE UPPER(admission_no)=?", [String(user.email || "").split("@")[0].toUpperCase()]);
    if (st && st.status !== "Active") return res.status(403).json(fail(`Your LearnX access ended when you left the school${st.leaving_date ? ` on ${st.leaving_date}` : ""}. The school keeps your records — ask the school office or your counsellor for a copy of your report and career portfolio.`, 403));
  }
  const token = crypto.randomUUID();
  run("INSERT INTO auth_tokens (token,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))", [token, user.id]);
  audit(user, "LOGIN", "user", user.id, { role: user.role });
  res.json(ok({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role, branch: user.branch, employee_id: user.employee_id } }));
});

app.get("/api/auth/me", (req, res) => {
  const user = userFromRequest(req);
  if (!user) return res.status(401).json(fail("Not authenticated", 401));
  res.json(ok({ user: { id: user.id, name: user.name, email: user.email, role: user.role, branch: user.branch, employee_id: user.employee_id } }));
});

// ---------- CLERK SSO BRIDGE ----------
// Called ONLY by the Next.js server (never the browser) after it has verified the
// Clerk session server-side. Maps the Clerk user to a LearnX staff account by email
// and issues a standard LearnX bearer token — every module then works unchanged.
app.post("/api/auth/clerk-bridge", (req, res) => {
  const secret = process.env.CLERK_BRIDGE_SECRET || "learnx-dev-bridge";
  if (String(req.headers["x-bridge-secret"] || "") !== secret) {
    return res.status(403).json(fail("Bridge secret mismatch", 403));
  }
  const { email, name } = req.body || {};
  if (!email) return res.status(400).json(fail("email is required", 400));
  const user = get("SELECT * FROM users WHERE lower(email)=lower(?)", [String(email).trim()]);
  if (!user) return res.status(403).json(fail(`No LearnX account exists for ${email}. Ask the administrator to provision the staff account first — Clerk users are mapped to LearnX roles by email.`, 403));
  if (user.status !== "Active") return res.status(403).json(fail(`Account is ${user.status.toLowerCase()}. Contact your administrator.`, 403));
  // Students can use LearnX only while they are enrolled: once they leave, sign-in stops and the school keeps the records.
  if (user.role === "Student") {
    const st = get("SELECT status, leaving_date FROM students WHERE UPPER(admission_no)=?", [String(user.email || "").split("@")[0].toUpperCase()]);
    if (st && st.status !== "Active") return res.status(403).json(fail(`Your LearnX access ended when you left the school${st.leaving_date ? ` on ${st.leaving_date}` : ""}. The school keeps your records — ask the school office or your counsellor for a copy of your report and career portfolio.`, 403));
  }
  const token = crypto.randomUUID();
  run("INSERT INTO auth_tokens (token,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))", [token, user.id]);
  audit(user, "CLERK_LOGIN", "user", user.id, { clerk_name: name || null, role: user.role });
  console.log(`[learnx-api] Clerk SSO bridge: ${user.email} (${user.role}) signed in via Clerk`);
  res.json(ok({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role, branch: user.branch, employee_id: user.employee_id }, via: "clerk" }));
});

app.post("/api/auth/logout", (req, res) => {
  const header = req.headers["authorization"] || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (token) run("DELETE FROM auth_tokens WHERE token=?", [token]);
  res.json(ok({}));
});

app.post("/api/auth/change-password", requireAuth(), (req, res) => {
  const { current, next } = req.body || {};
  if (!current || !next) return res.status(400).json(fail("Current and new passwords are required"));
  if (req.user.password_hash !== hash(current)) return res.status(400).json(fail("Current password is incorrect"));
  if (next.length < 6) return res.status(400).json(fail("New password must be at least 6 characters"));
  run("UPDATE users SET password_hash=? WHERE id=?", [hash(next), req.user.id]);
  audit(req.user, "CHANGE_PASSWORD", "user", req.user.id);
  res.json(ok({}));
});

// ---------- DASHBOARD ----------
app.get("/api/dashboard", requireAuth(), (req, res) => {
  const students = get("SELECT COUNT(*) c FROM students WHERE status='Active'").c;
  const attendance = get(`SELECT AVG(CASE WHEN ar.status='Present' THEN 100.0 WHEN ar.status='Late' THEN 50.0 ELSE 0 END) v
    FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id
    WHERE s.date >= date('now','-30 days')`).v;
  const mtd = get(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE paid_at >= date('now','start of month')`).v;
  const monthLabel = new Date().toLocaleString("en-US", { month: "long" });
  const unpaid = get("SELECT COUNT(*) c FROM invoices WHERE status IN ('Overdue','Partial','Issued')").c;
  const outstanding = get("SELECT COALESCE(SUM(balance),0) v FROM invoices WHERE status IN ('Overdue','Partial','Issued')").v;
  const overdue = get("SELECT COUNT(*) c FROM invoices WHERE status='Overdue'").c;
  const liveTrips = get("SELECT COUNT(*) c FROM bus_trips WHERE status='En route'").c;
  const pipeline = get("SELECT COUNT(*) c FROM admissions WHERE stage NOT IN ('Enrolment','Rejected')").c;
  const registers = get("SELECT COUNT(*) c FROM attendance_sessions WHERE date=date('now')").c;
  const registersToday = all(`SELECT s.id, s.section_id, TRIM(COALESCE(g.name,'')||' '||COALESCE(sec.name,'')) section
    FROM attendance_sessions s LEFT JOIN sections sec ON sec.id=s.section_id LEFT JOIN grades g ON g.id=sec.grade_id
    WHERE s.date=date('now') ORDER BY s.id DESC LIMIT 8`);
  const atRisk = get(`SELECT COUNT(DISTINCT student_id) c FROM (
    SELECT ar.student_id, AVG(CASE WHEN ar.status='Present' THEN 100.0 ELSE 0 END) a
    FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id
    WHERE s.date >= date('now','-30 days') GROUP BY ar.student_id) WHERE a < 85`).c;
  const sparkline = all(`SELECT s.date, ROUND(AVG(CASE WHEN ar.status='Present' THEN 100.0 WHEN ar.status='Late' THEN 50.0 ELSE 0 END),1) v
    FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id
    WHERE s.date >= date('now','-30 days') GROUP BY s.date ORDER BY s.date`).map(r => r.v);
  /* Next 7 days — school events + PTM evenings in the coming week (attached dashboard design) */
  const next7 = [
    ...all(`SELECT title, kind, start_date date, venue FROM school_events
      WHERE start_date BETWEEN date('now') AND date('now','+7 days') ORDER BY start_date`),
    ...all(`SELECT title, 'PTM' kind, event_date date, NULL venue FROM ptm_events
      WHERE event_date BETWEEN date('now') AND date('now','+7 days') AND status != 'Cancelled' ORDER BY event_date`),
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  /* Birthdays today — students and staff, on the school's local date */
  let birthdays = [];
  try { const b = birthdaysOn(schoolToday()); birthdays = [...b.staff.map((x) => ({ id: `t${x.id}`, person_id: x.id, kind: "staff", name: x.name, role: x.role, wished: !!x.wished_at })),
    ...b.students.map((x) => ({ id: x.id, person_id: x.id, kind: "student", name: x.name, class: x.class, grade_id: null, wished: !!x.wished_at }))]; } catch { /* ignore */ }
  res.json(ok({
    school: { name: "Silver Oak High School", code: "SOHS" },
    next7,
    birthdays,
    registersToday,
    metrics: {
      enrolledStudents: students,
      attendance30d: { value: Math.round(attendance * 10) / 10, status: attendance >= 92 ? "Healthy" : "Watch", trend: sparkline },
      collectedMtd: mtd, collectedMonth: monthLabel, outstandingFees: outstanding, overdueInvoices: overdue, unpaidInvoices: unpaid,
      liveBusTrips: liveTrips, activePipeline: pipeline, attendanceRegisters: registers, atRiskStudents: atRisk,
    },
  }));
});

app.get("/api/notifications", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30", [req.user.id]);
  res.json(ok({ notifications: rows, unread: rows.filter(r => !r.read).length }));
});
app.post("/api/notifications/:id/read", requireAuth(), (req, res) => {
  run("UPDATE notifications SET read=1 WHERE id=?", [req.params.id]);
  res.json(ok({}));
});

app.get("/api/search", requireAuth(), (req, res) => {
  const q = `%${(req.query.q || "").trim()}%`;
  if (!req.query.q || req.query.q.trim().length < 2) return res.json(ok({ results: [] }));
  const students = all(`SELECT s.id, s.first_name||' '||s.last_name name, 'Student' type, g.name ctx, s.admission_no FROM students s JOIN grades g ON g.id=s.grade_id
    WHERE (s.first_name LIKE ? OR s.last_name LIKE ? OR s.admission_no LIKE ?) AND s.status='Active' LIMIT 6`, [q, q, q]);
  const staff = all(`SELECT u.id, u.name, u.role type, u.employee_id ctx FROM users u WHERE (u.name LIKE ? OR u.email LIKE ?) LIMIT 5`, [q, q]);
  // Modules + sub-modules: every destination deep-links straight to its page.
  const modules = [
    { name: "Dashboard", module: "dashboard" }, { name: "Admissions", module: "admissions" }, { name: "Academics", module: "academics" },
    { name: "LMS", module: "lms" }, { name: "Students", module: "students" }, { name: "Staff", module: "staff" },
    { name: "Finance", module: "finance" }, { name: "Operations", module: "operations" }, { name: "Communication", module: "communication" },
    { name: "AI Center", module: "ai" }, { name: "Reports", module: "reports" }, { name: "Administration", module: "administration" }, { name: "Settings", module: "settings" },
    { name: "AI Lesson Plan Generator", module: "academics", view: "lesson-plan", doc: "Generate 5E lesson plans, conversions, HOD review" },
    { name: "Smart Timetable", module: "academics", view: "timetable", doc: "Generate & edit clash-free section timetables" },
    { name: "Exams & Mark Entry", module: "academics", view: "exams", doc: "Marks matrix and board-template report cards" },
    { name: "Homework Management", module: "academics", view: "homework" },
    { name: "Curriculum & Subjects", module: "academics", view: "curriculum" },
    { name: "Syllabus & Lessons", module: "academics", view: "syllabus" },
    { name: "Study Resources", module: "academics", view: "resources" },
    { name: "Results & Score Cards", module: "academics", view: "results" },
    { name: "Student Directory", module: "students", view: "directory" },
    { name: "Fee Management", module: "finance", view: "fee" },
    { name: "Payroll & Payslips", module: "finance", view: "payroll" },
    { name: "Leave Management", module: "staff", view: "leave" },
    { name: "PTM Management", module: "communication", view: "ptm" },
    { name: "Notifications & Alerts", module: "communication", view: "alerts" },
    { name: "AI Academic Studio", module: "ai", view: "studio" },
    { name: "Executive Board Pack", module: "reports", view: "board-pack" },
    { name: "Attendance Report Studio", module: "reports", view: "attendance" },
    { name: "Report Card Vault", module: "reports", view: "vault" },
    { name: "UDISE+ Compliance Pack", module: "reports", view: "udise" },
  ].filter(m => m.name.toLowerCase().includes((req.query.q || "").toLowerCase()));
  // Documents: generated lesson plans + saved question papers/resources.
  const docs = [];
  try {
    for (const p of all(`SELECT lp.id, lp.title name, g.name ctx, 'Lesson plan' type FROM lp_plans lp
      JOIN grades g ON g.id=lp.grade_id WHERE lp.title LIKE ? LIMIT 5`, [q]))
      docs.push({ ...p, kind: "document", module: "academics", view: "lesson-plan", params: { id: p.id, open: String(p.id) } });
    for (const a of all(`SELECT sa.id, sa.title name, sub.name ctx, 'Question paper' type FROM studio_assessments sa
      LEFT JOIN subjects sub ON sub.id=sa.subject_id WHERE sa.title LIKE ? AND sa.artifact_type='QUESTION_PAPER' LIMIT 4`, [q]))
      docs.push({ ...a, kind: "document", module: "ai", view: "studio", params: { paper: String(a.id) } });
    for (const s of all(`SELECT sr.id, sr.title name, sr.type ctx, 'Resource' type FROM study_resources sr WHERE sr.title LIKE ? LIMIT 3`, [q]))
      docs.push({ ...s, kind: "document", module: "academics", view: "resources" });
  } catch { }
  res.json(ok({ results: [
    ...students.map(s => ({ ...s, kind: "student" })),
    ...staff.map(s => ({ ...s, kind: "staff" })),
    ...modules.map(m => ({ name: m.name, ctx: m.doc || "Module", kind: "module", module: m.module, view: m.view || null })),
    ...docs,
  ] }));
});

app.get("/api/audit", requireAuth(), (req, res) => {
  const limit = Math.min(int(req.query.limit, 50), 200);
  const rows = all(`SELECT a.*, u1.name actor FROM audit_log a LEFT JOIN users u1 ON u1.id=a.actor_id ORDER BY a.id DESC LIMIT ?`, [limit]);
  res.json(ok({ entries: rows }));
});

import admissionsRoutes from "./routes/admissions.js";
import admissionDeskRoutes from "./routes/admissionDesk.js";
import enrolDeskRoutes from "./routes/enrolDesk.js";         // Enrolment & Section Allotment desk
import peopleRoutes from "./routes/people360.js";
import hiringRoutes from "./routes/hiring.js"; // hiring, offer letters, onboarding, exits
import paperStudioRoutes from "./routes/paperStudio.js"; // AI Academic Studio: question papers, quizzes, homework, sets A/B/C
import leadershipRoutes from "./routes/leadership.js"; // class teachers, subject HODs, department heads
import birthdayRoutes, { birthdaysOn, schoolToday } from "./routes/birthdays.js"; // birthday wishes + class-teacher heads-up
import feeAccountRoutes from "./routes/feeAccount.js";
import profileEditRoutes from "./routes/profileEdit.js";     // edit-anything from Student/Staff profiles, payroll desk       // Student fee account, fee dashboard, risk, reminders, approvals, reports           // Student 360+, houses, parent accounts, staff & driver 360
import academicsRoutes from "./routes/academics.js";
import studentsRoutes from "./routes/students.js";
import staffRoutes from "./routes/staff.js";
import financeRoutes from "./routes/finance.js";
// Finance v2 (write side): Payout Desk, approval + budget engines, receipts &
// settlement, reimbursements, audit chain, Report Centre, Fee add-ons/concessions.
import financeV2Routes from "./routes/financeV2.js";
import accountingV2Routes from "./routes/accountingV2.js"; // Accounting Management v2 (preview + print everywhere, party vouchers, one ledger)
// Volume 2 (Finance & School Operations Suite): companion modules (M1-M11) + Control
// Tower + universal approvals/docs/report engine, module wow endpoints, and the
// Accounting v2 completion (financial statements, cheques & petty cash, period close).
import suiteCoreRoutes, { bootSuiteV2 } from "./routes/suiteCore.js";
import suiteModulesRoutes from "./routes/suiteModules.js";
import accountingCloseRoutes, { bootAccountingClose } from "./routes/accountingClose.js";
import financeReportsRoutes from "./routes/financeReports.js";
import financeFeesRoutes from "./routes/financeFees.js";
// Extracurricular Activities (Task 65): priced activity catalogue in the six
// main categories, per-student enrolment (Applied → paid → Allotted to the
// activity group), the separate ECA timetable, and the income side — every
// ECA fee lands in the Other Activities Income register (never the govt reports).
import ecaRoutes from "./routes/eca.js";
import bnrAdmissionsRoutes from "./routes/bnrAdmissions.js";   // BNR: enquiries, admit, dashboard, certificates, services
import bnrHealthRoutes from "./routes/financeHealth.js";       // B25 (v3): Finance Setup Health — blocks posting on critical failures
import universalSearchRoutes from "./routes/universalSearch.js"; // B02/M11 (v3): Universal Semantic Search v1 — one permission-trimmed query
import bnrAccountsP3Routes from "./routes/bnrAccountsP3.js";     // v3 P3: bulk print, statements, payment plans, policy engine, unallocated payments
import commandCentreRoutes from "./routes/commandCentre.js";         // AI Command Centre (Ed.3): gates, proof ledger, registry, adapters
import commandCentre5Routes from "./routes/commandCentre5.js";      // AI Command Centre (Ed.5): kit port/SDK, copilots, studios, automations, macros
import commandCentre6Routes from "./routes/commandCentre6.js";      // AI Command Centre (Ed.6): v6 interpreter + conversation card protocol + Canvas API (mounted before Ed.5 so /preview/edit {text} wins)
import commandCentre7Routes from "./routes/commandCentre7.js";      // AI Command Centre (Ed.7): MCP server (/mcp staff, /mcp/public visitor), work orders, visitor concierge
import commandCentre8Routes from "./routes/commandCentre8.js";      // AI Command Centre (Ed.8): Report Card Studio (7 commands, /rc/*, three-term Nigeria)
import commandCentre9Routes from "./routes/commandCentre9.js";      // AI Command Centre (Ed.9): model gateway + safety gate, ops pack, merged pipeline
import commandCentre10Routes from "./routes/commandCentre10.js";    // AI Command Centre (Ed.9 §S3): scrypt/TOTP sign-in, OAuth 2.1+PKCE for MCP, versioned migrations
import commandCentre11Routes from "./routes/commandCentre11.js";    // AI Command Centre (Ed.10): document vault, signed links, reports, approval step-up
import commandCentre12Routes from "./routes/commandCentre12.js";
import commandCentre13Routes from "./routes/commandCentre13.js";    // AI Command Centre (Ed.12): Academics · Nigeria — school structure, class arms, term calendar, formats, golden v12    // AI Command Centre (Ed.11): understanding layer, Analyst, parents & teachers, golden v11
import { cc13StoreRoutes } from "./routes/cc13.js";                  // AI Command Centre (Ed.13 Master Build): the learnx-cc kit's five-function store over the live tables
import assignmentsStudioRoutes from "./routes/assignmentsStudio.js";       // Assignment Studio: homework with files, sharing, copy, grading (/api/hw)
import lmsClassRoutes from "./routes/lmsClass.js";                   // LMS My Classes for students/parents, teaching options, online assessments
import resultsWorkspaceRoutes from "./routes/resultsWorkspace.js";          // Results workspace: exams, marks entry, review, calculate, publish, report cards (any country format)
import homeRoutes from "./routes/home.js";
import finSectionsRoutes from "./routes/finSections.js";
import hubStatsRoutes from "./routes/hubStats.js";                // Admissions / Students / Academics homes: one live figure per card
import zenoRoutes from "./routes/zeno.js";                          // ZENO — Intelligent School Assistant (panel on every page)
import studentPortalRoutes, { seedStudentDemo } from "./routes/student-portal.js"; // Student portal: my timetable, homework, attendance, results, fees, library, transport, clubs
import counsellorRoutes from "./routes/counsellor.js";              // AI Smart Counsellor (AI Center): student assessment + Counsellor Studio
import teacherDeskRoutes from "./routes/teacherDesk.js";            // Teacher desk: period attendance, class-teacher day report, teaching plan, all-classes timetable
import promotionRoutes from "./routes/promotion.js";                // Year-end bulk promotion with undo
import opsSuiteRoutes from "./routes/opsSuite.js";                          // Operations suite: transport, hostel, canteen, library, lab, store, health, biometric, visitors, front desk
import bnrFinanceRoutes from "./routes/bnrFinance.js";         // BNR: fee desk, receipts, expenses, bank & cash, day sheet
import finDocsRoutes from "./routes/finDocs.js";               // Finance Document Centre: every receipt, bill, voucher, payslip — preview & print
import finApprovalsRoutes from "./routes/finApprovals.js";     // Finance Approvals: one inbox for payouts, fee adjustments, refunds, claims, payroll
// Admission Fee: QR with amount -> share -> credit -> invoice -> form -> enrolment.
import admissionFeeRoutes from "./routes/admissionFee.js";
import lmsRoutes from "./routes/lms.js";
import commsRoutes from "./routes/comms.js";
import aiRoutes from "./routes/ai.js";
import operationsRoutes from "./routes/operations.js";
import studioRoutes from "./routes/studio.js";
import transcriptRoutes from "./routes/transcripts.js";
import curriculumProgressRoutes from "./routes/curriculum-progress.js";
import wowRoutes from "./routes/wow.js";
import lpRoutes, { bootLessonPlanning } from "./routes/lp.js";
import timetableRoutes from "./routes/timetable.js";
import governanceRoutes from "./routes/governance.js";
import settingsCmsRoutes from "./routes/settingsCms.js";
import publicSiteRoutes from "./routes/public-site.js"; // public website: parent self-registration
import classAttendanceRoutes from "./routes/classAttendance.js";
import alertGatewayRoutes from "./routes/alertGateway.js";
// Reports bridge: Express mirror of the FastAPI analytics report endpoints, so
// /api/reports/* still resolves in the published bundle (no Python service there).
import reportsRoutes from "./routes/reports.js";
// Question Paper & Assessment Platform contract (AI Academic Studio):
// prompt parsing → validation → confirmation → deterministic assembly →
// three sets → per-student assignment with shuffle → restricted answer keys.
import assessmentRoutes from "./routes/assessment.js";

// Live Classrooms (Meet/Teams-grade rooms: waiting room, admit/deny, polls,
// timed quizzes, Q&A, chat, WebRTC signaling, host-only powers). Public routes
// (join / room info / SSE) gate themselves; the rest use requireAuth.
import liveclassRoutes from "./routes/liveclass.js";
app.use(liveclassRoutes);

// Deep-module routers (previously unmounted): attendance / HR / accounting / extras
// (admissions-360 + students-360 + fee desk + vault) / lms-deep / dashboard / marks /
// lesson plans / coverage / admin / announcements. Their handlers use spread-style
// db helpers (q/q1/run/paginate/logActivity/getSetting) now provided by lib/db.js.
import attendanceRoutes from "./routes/attendance.js";
import { hrRouter } from "./routes/hr.js";
import { accountingRouter } from "./routes/accounting.js";
import { extrasRouter } from "./routes/extras.js";
import { lmsDeepRouter } from "./routes/lmsdeep.js";
import dashboardRoutes from "./routes/dashboard.js";
import marksRoutes from "./routes/marks.js";
import { lessonPlansRouter } from "./routes/lessonplans.js";
import { coverageRouter } from "./routes/coverage.js";
import adminRoutes from "./routes/admin.js";
import { announcementsRouter } from "./routes/communication.js";
import shimsRoutes from "./routes/shims.js";

// Lesson Planning system tables (lp_plans / versions / artifacts / links / reflections /
// distributions, timetable settings, notifications deep-link payload) — idempotent.
try { bootLessonPlanning(); } catch (e) { console.warn("[learnx-api] lp boot:", e.message); }

// Volume 2 suite tables + seeds (idempotent, additive). Runs before routes mount.
try { bootSuiteV2(); } catch (e) { console.warn("[learnx-api] suite boot:", e.message); }
try { bootAccountingClose(); } catch (e) { console.warn("[learnx-api] accounting close boot:", e.message); }

// Deep-module tables (idempotent): activity log for the admin console + guardian alert
// log for admission stage-change notifications sent to parents/guardians.
try {
  run(`CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT,
    action TEXT,
    module TEXT,
    detail TEXT,
    created_at TEXT
  )`);
  run(`CREATE TABLE IF NOT EXISTS guardian_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admission_id INTEGER NOT NULL,
    application_no TEXT,
    student_name TEXT,
    guardian_name TEXT,
    guardian_phone TEXT,
    guardian_email TEXT,
    from_stage TEXT,
    to_stage TEXT,
    channel TEXT,
    title TEXT,
    message TEXT,
    status TEXT DEFAULT 'Sent',
    actor TEXT,
    created_at TEXT
  )`);
} catch (e) { console.warn("[learnx-api] deep tables boot:", e.message); }

// wow routes first: its /api/students/id-cards must win over /api/students/:id etc.
// lp + timetable before academics so /api/academics/lp/* and /api/academics/timetable/* win.
app.use(wowRoutes);
app.use(teacherDeskRoutes); app.use(promotionRoutes);
app.use(lpRoutes); app.use(timetableRoutes); app.use(leadershipRoutes);
app.use(admissionsRoutes); app.use(admissionDeskRoutes); app.use(enrolDeskRoutes); app.use(peopleRoutes); app.use(birthdayRoutes); app.use(hiringRoutes); app.use(paperStudioRoutes); app.use(profileEditRoutes); app.use(academicsRoutes); app.use(studentsRoutes); app.use(staffRoutes);
app.use(feeAccountRoutes); app.use(financeRoutes); app.use(financeV2Routes); app.use(accountingV2Routes); app.use(accountingCloseRoutes); app.use(suiteCoreRoutes); app.use(suiteModulesRoutes); app.use(financeReportsRoutes); app.use(financeFeesRoutes); app.use(ecaRoutes); app.use(admissionFeeRoutes); app.use(bnrAdmissionsRoutes); app.use(bnrFinanceRoutes); app.use(finDocsRoutes); app.use(finApprovalsRoutes); app.use(bnrHealthRoutes); app.use(universalSearchRoutes); app.use(bnrAccountsP3Routes); app.use(commandCentreRoutes); app.use(commandCentre6Routes); app.use(commandCentre7Routes); app.use(commandCentre8Routes); app.use(commandCentre9Routes); app.use(commandCentre10Routes); app.use(commandCentre11Routes); app.use(commandCentre12Routes); app.use(commandCentre13Routes); app.use(commandCentre5Routes); app.use(lmsRoutes); app.use(commsRoutes); app.use(aiRoutes); app.use(operationsRoutes);
/* Edition 12 (M44): the Studio screens call /api/rc/* through the app's canonical /api
 * prefix (withPort() always adds it); the Express routes themselves are root-level /rc/*,
 * so mount the same router under the alias too. */
app.use("/api", commandCentre8Routes);
// Edition 13 (Master Build): the learnx-cc kit's store adapter — /api/v1/cc13/store/* + /api/v1/cc13/me
app.use(cc13StoreRoutes);
app.use(resultsWorkspaceRoutes);
app.use(assignmentsStudioRoutes);
app.use(lmsClassRoutes);
app.use(homeRoutes);
app.use(finSectionsRoutes);
app.use(hubStatsRoutes);
app.use(zenoRoutes);
app.use(counsellorRoutes);
app.use(studentPortalRoutes);
seedStudentDemo();
app.use(opsSuiteRoutes);
app.use(studioRoutes); app.use(transcriptRoutes); app.use(curriculumProgressRoutes);
// governance last-but-one: its specific /api/finance/gateway-config|payment-links|reports
// and /api/academics/result-sessions paths must be registered; express matches in order.
app.use(governanceRoutes);
// settings + CMS builder (incl. public /api/public/site + /api/public/forms — mounted without global auth)
app.use(settingsCmsRoutes);
app.use(publicSiteRoutes);
// Class Attendance (students by section + staff by dept/subject/role) — own /api/class-attendance/* namespace
app.use("/api/class-attendance", classAttendanceRoutes);
// Alert Delivery gateway (real SMS/email dispatch) — own /api/alert-gateway/* namespace
app.use("/api/alert-gateway", alertGatewayRoutes);
// Reports (Board Pack / Attendance Studio / Results / UDISE+) — public aggregate
// routes, exactly like the FastAPI originals (no auth; non-PII data only).
app.use("/api/reports", reportsRoutes);
app.use(assessmentRoutes);                                             // /api/assessment/* (auth-gated inside)

// ---------- deep-module routers (mounted AFTER the core set so the previously
// verified core endpoints keep winning any overlapping path) ----------
app.use("/api/attendance", requireAuth(), attendanceRoutes);          // attendance register module
app.use("/api", requireAuth(), hrRouter);                             // /hr /salary /leave /payroll
app.use("/api", requireAuth(), accountingRouter);                    // /accounting /finplan /scholarships /gateway
app.use("/api", requireAuth(), extrasRouter);                        // /adm /stu /fee /vault /acad
app.use("/api", requireAuth(), lmsDeepRouter);                       // /lms/* deep + /ai/* deep
app.use("/api/dashboard", requireAuth(), dashboardRoutes);           // dashboard tabs
app.use("/api/marks", requireAuth(), marksRoutes);                   // marks board + entry
app.use("/api/lessonplans", requireAuth(), lessonPlansRouter);       // lesson plans (AI studio)
app.use("/api/coverage", requireAuth(), coverageRouter);             // curriculum coverage
app.use("/api/admin", requireAuth(), adminRoutes);                   // admin console
app.use("/api/announcements", requireAuth(), announcementsRouter);   // announcements
app.use(shimsRoutes);                                                 // adapter/shim endpoints

app.use((req, res) => res.status(404).json({ ok: false, error: "Not found" }));
app.use((err, req, res, next) => {
  console.error(err);
  // B25: coded validation errors (e.g. posting blocked by Setup Health) keep their status
  const status = (err && typeof err.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 500) ? err.statusCode : 500;
  res.status(status).json({ ok: false, error: status === 500 ? "Internal error" : (err.message || "Request failed") });
});

// Private port override ONLY (LEARNX_API_PORT) — never process.env.PORT: on the
// deployment platform PORT is the port the PLATFORM assigned to the Next.js
// server itself; inheriting it made the API bind the same port, crash with
// "address in use" and respawn-loop, leaving /api/* dead → sign-in and the
// role dashboards loaded forever (2 Dec deploy report). Default stays 3001,
// the port the Next catch-all proxy and portFor() route to.
const PORT = Number(process.env.LEARNX_API_PORT) || 3001;
app.listen(PORT, () => console.log(`[learnx-api] listening on :${PORT}`));

process.on("unhandledRejection", (e) => console.error("[unhandledRejection]", e));
process.on("uncaughtException", (e) => console.error("[uncaughtException]", e));

