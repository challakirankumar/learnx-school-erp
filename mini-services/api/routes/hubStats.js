// Module home figures — one live number per card on the Admissions, Students and Academics homes,
// plus a short "needs attention" list. Every figure uses the same rule as the page the card opens,
// so the card and the page always agree. Each figure is read on its own: one that cannot be read
// (a table a school has not set up yet) comes back empty instead of failing the whole home.
import { Router } from "express";
import { all, get, ok, requireAuth } from "../lib/db.js";

const r = Router();
const one = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };
const n = (sql, p = []) => one(() => Number(get(sql, p)?.c || 0), null);
const card = (value, label, extra = {}) => ({ value, label, ...extra });
const today = () => new Date().toISOString().slice(0, 10);

function admissions() {
  const idle = `CAST(julianday('now') - julianday(COALESCE((SELECT MAX(h.changed_at) FROM admission_stage_history h WHERE h.admission_id=a.id), a.updated_at, a.created_at)) AS INTEGER)`;
  const active = n("SELECT COUNT(*) c FROM admissions WHERE stage NOT IN ('Enrolment','Rejected')");
  const idle14 = n(`SELECT COUNT(*) c FROM admissions a WHERE a.stage NOT IN ('Enrolment','Rejected') AND ${idle} >= 14`);
  const kg = n(`SELECT COUNT(*) c FROM admissions a JOIN grades g ON g.id=a.grade_applied_id
    WHERE a.stage NOT IN ('Enrolment','Rejected') AND (UPPER(g.level) LIKE 'KG%' OR UPPER(g.name) LIKE 'KG%' OR UPPER(g.name) LIKE '%NURSERY%')`);
  const visitsAhead = n("SELECT COUNT(*) c FROM kg_visits WHERE status='Scheduled'");
  const visitsToday = n("SELECT COUNT(*) c FROM kg_visits WHERE status='Scheduled' AND visit_date = ?", [today()]);
  const visitsOverdue = n("SELECT COUNT(*) c FROM kg_visits WHERE status='Scheduled' AND visit_date < ?", [today()]);
  const ay = "(SELECT MAX(academic_year_id) FROM grade_quotas)";
  const intakeOpen = n(`SELECT COUNT(*) c FROM grade_quotas WHERE academic_year_id=${ay} AND intake_open=1`);
  const seats = one(() => get(`SELECT COALESCE(SUM(total_seats),0) s FROM grade_quotas WHERE academic_year_id=${ay}`)?.s, null);
  const enrolled = n("SELECT COUNT(*) c FROM admissions WHERE stage='Enrolment'");
  const offersUnpaid = n("SELECT COUNT(*) c FROM admissions WHERE stage IN ('Offer','Fee') AND fee_status<>'Paid'");
  const ready = n("SELECT COUNT(*) c FROM admissions WHERE stage='Fee' AND fee_status='Paid'");
  const newEnq = n("SELECT COUNT(*) c FROM bnr_enquiries WHERE status='New'");
  const docs = n("SELECT COUNT(*) c FROM admissions WHERE stage='Document'");
  const attention = [
    newEnq ? { text: `${newEnq} new enquir${newEnq === 1 ? "y" : "ies"} to call back`, tone: "warn", nav: { module: "admissions", view: "pipeline", params: { tab: "enquiries" }, label: "Admission Management" } } : null,
    docs ? { text: `${docs} application${docs === 1 ? "" : "s"} waiting for document checks`, tone: "warn", nav: { module: "admissions", view: "pipeline", params: { tab: "applications" }, label: "Admission Management" } } : null,
    offersUnpaid ? { text: `${offersUnpaid} offer${offersUnpaid === 1 ? "" : "s"} waiting for the admission fee`, tone: "warn", nav: { module: "admissions", view: "fee", label: "Admission Fee" } } : null,
    ready ? { text: `${ready} paid applicant${ready === 1 ? "" : "s"} ready to enrol`, tone: "good", nav: { module: "admissions", view: "enrolment", label: "Enrolment & Allotment" } } : null,
    visitsOverdue ? { text: `${visitsOverdue} past campus visit${visitsOverdue === 1 ? "" : "s"} still marked scheduled`, tone: "bad", nav: { module: "admissions", view: "visits", label: "KG Campus Visits" } } : null,
    idle14 ? { text: `${idle14} applicant${idle14 === 1 ? "" : "s"} idle for 14 days or more`, tone: "bad", nav: { module: "admissions", view: "pipeline", params: { tab: "applicants" }, label: "Admission Management" } } : null,
  ].filter(Boolean);
  return {
    cards: {
      management: card(active, "Active applicants", idle14 ? { flag: `${idle14} idle 14+ days`, tone: "bad" } : {}),
      kg: card(kg, "KG applicants in progress"),
      visits: card(visitsAhead, "Visits scheduled", visitsToday ? { flag: `${visitsToday} today`, tone: "info" } : visitsOverdue ? { flag: `${visitsOverdue} past date`, tone: "warn" } : {}),
      settings: card(intakeOpen, "Grades open for intake", seats ? { hint: `${seats} seats · ${enrolled} enrolled` } : {}),
    },
    attention,
  };
}

function students() {
  const activeStudents = n("SELECT COUNT(*) c FROM students WHERE status='Active'");
  const incomplete = n("SELECT COUNT(*) c FROM students WHERE status='Active' AND profile_status='incomplete'");
  // Same family rule as Parent Accounts: guardians sharing a phone number are one family.
  const families = n(`SELECT COUNT(*) c FROM (SELECT 1 FROM guardians g JOIN students st ON st.guardian_id=g.id WHERE st.status='Active' GROUP BY COALESCE(NULLIF(g.phone,''), 'id:'||g.id))`);
  const ptmAhead = n("SELECT COUNT(*) c FROM ptm_events WHERE status='Scheduled' AND event_date >= ?", [today()]);
  const ptmAll = n("SELECT COUNT(*) c FROM ptm_events WHERE status='Scheduled'");
  const sections = n("SELECT COUNT(*) c FROM sections");
  const registersToday = n("SELECT COUNT(DISTINCT section_id) c FROM class_attendance_submissions WHERE register_date = ?", [today()]);
  const ayStart = one(() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; }, "2026-04-01");
  const newAdmissions = n("SELECT COUNT(*) c FROM students WHERE status='Active' AND admission_date >= ?", [ayStart]);
  const exitsOpen = n("SELECT COUNT(*) c FROM exit_cases WHERE status='Open'");
  const attention = [
    incomplete ? { text: `${incomplete} student profile${incomplete === 1 ? "" : "s"} incomplete`, tone: "warn", nav: { module: "students", view: "directory", label: "Student Directory" } } : null,
    sections && registersToday < sections ? { text: `${sections - registersToday} class register${sections - registersToday === 1 ? "" : "s"} not submitted today`, tone: "warn", nav: { module: "academics", view: "class-attendance", label: "Class Attendance" } } : null,
    exitsOpen ? { text: `${exitsOpen} exit case${exitsOpen === 1 ? "" : "s"} open`, tone: "info", nav: { module: "students", view: "lifecycle", label: "Student Lifecycle" } } : null,
  ].filter(Boolean);
  return {
    cards: {
      directory: card(activeStudents, "Active students", incomplete ? { flag: `${incomplete} incomplete`, tone: "warn" } : {}),
      parents: card(families, "Families"),
      engagement: card(ptmAll, "PTMs scheduled", ptmAhead ? { flag: `${ptmAhead} upcoming`, tone: "info" } : {}),
      attendance: card(`${registersToday ?? 0} / ${sections ?? 0}`, "Registers today", sections && !registersToday ? { flag: "Not started", tone: "warn" } : {}),
      dashboard: card(newAdmissions, "New this year"),
      lifecycle: card(exitsOpen, "Open exit cases"),
    },
    attention,
  };
}

function academics() {
  const grades = n("SELECT COUNT(*) c FROM grades");
  const sections = n("SELECT COUNT(*) c FROM sections");
  const ttSections = n("SELECT COUNT(DISTINCT section_id) c FROM timetable_slots");
  const registersToday = n("SELECT COUNT(DISTINCT section_id) c FROM class_attendance_submissions WHERE register_date = ?", [today()]);
  const plans = n("SELECT COUNT(*) c FROM lesson_plans");
  const plansToReview = n("SELECT COUNT(*) c FROM lesson_plans WHERE UPPER(status) IN ('SUBMITTED','PENDING','IN_REVIEW')");
  const resources = n("SELECT COUNT(*) c FROM study_resources WHERE status='Published'");
  const papers = n("SELECT COUNT(*) c FROM ps_papers");
  const papersToReview = n("SELECT COUNT(*) c FROM ps_papers WHERE UPPER(status) IN ('SUBMITTED','IN_REVIEW','PENDING_REVIEW')");
  const drafts = n("SELECT COUNT(*) c FROM transcript_documents WHERE status='Draft'");
  const issued = n("SELECT COUNT(*) c FROM transcript_issues");
  const activeStudents = n("SELECT COUNT(*) c FROM students WHERE status='Active'");
  const boardComplete = n(`SELECT COUNT(*) c FROM students s WHERE s.status='Active'
    AND EXISTS (SELECT 1 FROM bnr_identifiers i WHERE i.holder_type='student' AND i.holder_id=s.id AND i.type='PEN')
    AND EXISTS (SELECT 1 FROM bnr_identifiers i WHERE i.holder_type='student' AND i.holder_id=s.id AND i.type='APAAR')
    AND EXISTS (SELECT 1 FROM bnr_identifiers i WHERE i.holder_type='student' AND i.holder_id=s.id AND i.type='AADHAAR')`);
  const promises = n("SELECT COUNT(*) c FROM bnr_exam_overrides");
  const published = n("SELECT COUNT(*) c FROM result_sessions WHERE published_at IS NOT NULL OR UPPER(status)='PUBLISHED'");
  const fy = (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${String((y + 1) % 100).padStart(2, "0")}`; })();
  const missingTt = sections != null && ttSections != null ? sections - ttSections : 0;
  const attention = [
    sections && registersToday < sections ? { text: `${sections - registersToday} class register${sections - registersToday === 1 ? "" : "s"} not submitted today`, tone: "warn", nav: { module: "academics", view: "class-attendance", label: "Class Attendance" } } : null,
    missingTt > 0 ? { text: `${missingTt} section${missingTt === 1 ? "" : "s"} without a timetable`, tone: "warn", nav: { module: "academics", view: "timetable", label: "Smart Timetable" } } : null,
    plansToReview ? { text: `${plansToReview} lesson plan${plansToReview === 1 ? "" : "s"} waiting for HOD review`, tone: "info", nav: { module: "academics", view: "lesson-plan", label: "AI Lesson Planning" } } : null,
    drafts ? { text: `${drafts} transcript draft${drafts === 1 ? "" : "s"} not issued`, tone: "info", nav: { module: "academics", view: "transcript-register", label: "Transcript Issue Register" } } : null,
    activeStudents && boardComplete != null && boardComplete < activeStudents ? { text: `${(activeStudents - boardComplete).toLocaleString("en-IN")} students missing board registration IDs`, tone: "bad", nav: { module: "academics", view: "board-export", label: "Board Registration Export" } } : null,
  ].filter(Boolean);
  return {
    cards: {
      management: card(sections, "Sections", { hint: `${grades} grades` }),
      timetable: card(`${ttSections ?? 0} / ${sections ?? 0}`, "Sections timetabled", missingTt > 0 ? { flag: `${missingTt} missing`, tone: "warn" } : {}),
      attendance: card(`${registersToday ?? 0} / ${sections ?? 0}`, "Registers today", sections && !registersToday ? { flag: "Not started", tone: "warn" } : {}),
      progress: card(published, "Result sessions published"),
      clearance: card(promises, "Promises & overrides"),
      lessons: card(plans, "Lesson plans", plansToReview ? { flag: `${plansToReview} to review`, tone: "info" } : {}),
      resources: card(resources, "Published resources"),
      studio: card(papers, "Papers created", papersToReview ? { flag: `${papersToReview} to review`, tone: "info" } : {}),
      transcripts: card(drafts, "Drafts in progress"),
      register: card(issued, "Transcripts issued"),
      board: card(boardComplete != null && activeStudents ? `${boardComplete.toLocaleString("en-IN")} / ${activeStudents.toLocaleString("en-IN")}` : "—", "Registrations complete",
        activeStudents && boardComplete < activeStudents ? { flag: `${(activeStudents - boardComplete).toLocaleString("en-IN")} incomplete`, tone: "bad" } : {}),
      cert80c: card(`FY ${fy}`, "Certificate year"),
    },
    attention,
  };
}

const BUILDERS = { admissions, students, academics };
r.get("/api/hub-stats/:module", requireAuth(), (req, res) => {
  const b = BUILDERS[req.params.module];
  if (!b) return res.status(404).json({ ok: false, error: "Unknown module" });
  res.json(ok(b()));
});

export default r;
export const hubBuilders = BUILDERS;
