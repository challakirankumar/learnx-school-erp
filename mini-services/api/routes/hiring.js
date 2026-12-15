// Hiring & Onboarding desk (Staff module): openings → candidates → interviews → offer letter → onboarding →
// staff record, and the reverse path for leavers: resignation / release → clearance → full & final settlement →
// relieving and experience letters. Role templates (teacher, nurse, driver, warden, office, accounts, support …)
// carry the duties, clauses, interview rounds and joining documents for each kind of school staff.
import { Router } from "express";
import crypto from "node:crypto";
import { q, q1, run, requireAuth, audit, ok, fail, db } from "../lib/db.js";
import { hash } from "../lib/crypto.js";

const r = Router();
const HRR = ["School Admin", "Principal", "HR Manager"];
const VIEW = [...HRR, "Registrar", "Accounts"];
const m2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

/* ─────────────── role templates ─────────────── */
const COMMON_DOCS = ["Signed offer letter", "Photo ID (Aadhaar / passport)", "PAN card", "Address proof", "Passport-size photographs", "Previous employer relieving letter", "Bank account details (cancelled cheque)", "Police verification certificate", "Medical fitness certificate", "Signed code of conduct & child-safeguarding (POCSO) policy"];
export const ROLE_TEMPLATES = {
  teacher: { label: "Teacher (PRT / TGT / PGT)", app_role: "Teacher", department: "Academics", designation: "Teacher", category: "Teaching", ctc: [360000, 900000], probation: 6, notice: 60, hours: "7:45 am – 3:30 pm, Monday to Saturday (alternate Saturdays off), plus scheduled PTMs and school events",
    duties: ["Plan and deliver lessons for the classes and subjects allotted, following the school's curriculum and lesson-plan format", "Assess students, enter marks on time and write report-card remarks", "Act as class teacher when allotted: attendance, parent contact and student well-being", "Take substitution periods, supervision duties and co-curricular activities as assigned", "Attend staff meetings, training and parent-teacher meetings"],
    clauses: ["Holds the qualifications required by the board (B.Ed. and CTET/TET where applicable); originals are verified before joining", "Follows the school's child-safeguarding (POCSO), anti-bullying and PoSH policies", "Private tuition of the school's own students is not permitted"],
    rounds: ["Screening call", "Demo lesson", "Subject panel interview", "Principal round"], docs: ["Degree & B.Ed. certificates", "CTET / TET score card", ...COMMON_DOCS] },
  nurse: { label: "School Nurse (clinic)", app_role: "Staff", department: "Operations", designation: "School Nurse", category: "Non-teaching", ctc: [240000, 420000], probation: 6, notice: 30, hours: "7:30 am – 4:00 pm on school days; on call for residential students as per the clinic roster",
    duties: ["Run the school clinic: first aid, sick-bay care and medication as per parent consent", "Maintain student health records, allergies and the medicine register", "Handle medical emergencies, inform parents and arrange hospital transfer", "Conduct health check-ups, hygiene and nutrition awareness sessions", "Keep the clinic stocked and the first-aid kits in buses and labs checked"],
    clauses: ["Holds a valid nursing registration (GNM / B.Sc. Nursing) with the State Nursing Council for the entire employment", "Administers medicines only with written parent consent or a doctor's prescription", "Keeps all student medical information confidential"],
    rounds: ["Screening call", "Clinical skills interview", "Principal round"], docs: ["Nursing registration certificate", "GNM / B.Sc. Nursing certificate", "First-aid / BLS certificate", ...COMMON_DOCS] },
  driver: { label: "Bus Driver", app_role: "Staff", department: "Operations", designation: "Bus Driver", category: "Transport", ctc: [216000, 360000], probation: 3, notice: 30, hours: "6:15 am – 9:00 am and 2:30 pm – 5:30 pm on school days, plus event and field-trip duty when scheduled",
    duties: ["Drive the allotted school bus on the approved route and timings", "Complete the daily vehicle checklist (brakes, tyres, lights, first-aid kit, fire extinguisher, GPS) before each trip", "Ensure every child boards and alights only at approved stops, with the bus attendant", "Follow speed limits and the school's transport safety rules; never leave children unattended", "Report breakdowns, incidents and delays immediately to the transport manager"],
    clauses: ["Holds a valid heavy passenger vehicle (HPV/HMV) licence, PSV badge and at least 5 years of driving experience", "Police verification and medical fitness (including eyesight) are renewed every year", "Zero tolerance for alcohol, tobacco or mobile phone use while on duty — a breach ends employment", "Agrees to random breath-analyser checks"],
    rounds: ["Document verification", "Driving test", "Transport manager interview"], docs: ["Driving licence (HPV/HMV)", "PSV badge", "Medical fitness incl. eyesight", ...COMMON_DOCS] },
  warden: { label: "Hostel Warden / Hostel staff", app_role: "Staff", department: "Operations", designation: "Hostel Warden", category: "Residential", ctc: [276000, 480000], probation: 6, notice: 60, hours: "Residential post — duty as per the hostel roster, including night supervision and weekends, with one weekly off",
    duties: ["Supervise boarders' daily routine: wake-up, study hours, meals, lights-out and roll calls", "Look after boarders' safety, health and emotional well-being; liaise with the nurse and counsellor", "Manage hostel discipline, outings, visitor and leave registers", "Coordinate housekeeping, laundry and mess quality", "Communicate with parents about boarders' welfare"],
    clauses: ["Resides on campus in the accommodation provided; family stay as per hostel policy", "Follows the hostel safeguarding policy, including two-adult rules and visitor control", "Accommodation and meals are provided as part of the terms and are not encashable"],
    rounds: ["Screening call", "Panel interview", "Principal round", "Background check"], docs: [...COMMON_DOCS] },
  office: { label: "Administrative / Front office staff", app_role: "Staff", department: "Administration", designation: "Administrative Officer", category: "Non-teaching", ctc: [240000, 540000], probation: 6, notice: 30, hours: "8:00 am – 4:30 pm, Monday to Saturday (alternate Saturdays off)",
    duties: ["Handle front office, visitors, enquiries and admission walk-ins", "Maintain student and staff records, certificates and correspondence", "Support admissions, examinations and events with documentation", "Manage school communication with parents as directed"], clauses: ["Keeps student and staff data confidential and follows the school's data-protection rules"],
    rounds: ["Screening call", "Skills test (computer & communication)", "Admin officer interview"], docs: [...COMMON_DOCS] },
  accounts: { label: "Accounts staff", app_role: "Accounts", department: "Finance", designation: "Accountant", category: "Non-teaching", ctc: [300000, 720000], probation: 6, notice: 60, hours: "8:30 am – 4:30 pm, Monday to Saturday (alternate Saturdays off)",
    duties: ["Fee collection, receipts and reconciliation", "Vendor payments, vouchers and bank reconciliation", "Payroll inputs, statutory deductions and returns support", "Month-end closing and audit support"], clauses: ["Follows the school's financial controls and maker-checker approvals", "A clean background check is a condition of this offer"],
    rounds: ["Screening call", "Accounting skills test", "Principal round"], docs: ["Commerce degree / CA-Inter certificate", ...COMMON_DOCS] },
  support: { label: "Support staff (housekeeping / security / maintenance)", app_role: "Staff", department: "Operations", designation: "Support Staff", category: "Support", ctc: [144000, 264000], probation: 3, notice: 15, hours: "Shift as per roster (8 hours a day), six days a week",
    duties: ["Keep classrooms, washrooms and campus clean and safe as per the daily checklist", "Security staff: gate control, visitor register and CCTV watch", "Maintenance staff: minor repairs and preventive checks", "Report any safety concern immediately"], clauses: ["Police verification is completed before joining", "Wears the school uniform and ID card on duty"],
    rounds: ["Screening & document check", "Supervisor interview"], docs: [...COMMON_DOCS] },
  counsellor: { label: "Counsellor / Special educator", app_role: "Teacher", department: "Academics", designation: "School Counsellor", category: "Teaching", ctc: [360000, 780000], probation: 6, notice: 60, hours: "8:00 am – 3:30 pm, Monday to Saturday (alternate Saturdays off)",
    duties: ["Provide individual and group counselling to students", "Run life-skills, career guidance and well-being programmes", "Support students with learning needs and coordinate IEPs with teachers", "Work with parents and refer to external professionals when needed"], clauses: ["Maintains professional confidentiality within child-protection limits", "Holds an M.A./M.Sc. in Psychology or an RCI-recognised special-education qualification"],
    rounds: ["Screening call", "Case-study interview", "Principal round"], docs: ["Psychology / special-education degree", ...COMMON_DOCS] },
};
const roleOf = (k) => ROLE_TEMPLATES[k] || ROLE_TEMPLATES.teacher;
const STAGES = ["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected", "Withdrawn"];

/* ─────────────── schema ─────────────── */
run(`CREATE TABLE IF NOT EXISTS hr_requisitions (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, role_type TEXT, department TEXT, positions INTEGER DEFAULT 1,
  employment_type TEXT, salary_min REAL, salary_max REAL, description TEXT, requirements TEXT, reason TEXT, status TEXT DEFAULT 'Open', target_date TEXT,
  created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS hr_candidates (id INTEGER PRIMARY KEY AUTOINCREMENT, requisition_id INTEGER, name TEXT, email TEXT, phone TEXT, source TEXT,
  qualification TEXT, experience_years REAL, current_ctc REAL, expected_ctc REAL, notice_days INTEGER, location TEXT, notes TEXT, stage TEXT DEFAULT 'Applied',
  rating INTEGER, reject_reason TEXT, staff_user_id INTEGER, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
run(`CREATE TABLE IF NOT EXISTS hr_interviews (id INTEGER PRIMARY KEY AUTOINCREMENT, candidate_id INTEGER, round TEXT, scheduled_at TEXT, mode TEXT, panel TEXT, location TEXT,
  status TEXT DEFAULT 'Scheduled', score INTEGER, recommendation TEXT, feedback TEXT, created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS hr_offers (id INTEGER PRIMARY KEY AUTOINCREMENT, candidate_id INTEGER, letter_no TEXT, role_type TEXT, designation TEXT, department TEXT,
  reporting_to TEXT, joining_date TEXT, employment_type TEXT, probation_months INTEGER, annual_ctc REAL, split_json TEXT, hours TEXT, benefits TEXT, notice_days INTEGER,
  duties_json TEXT, clauses_json TEXT, special_terms TEXT, valid_until TEXT, status TEXT DEFAULT 'Draft', signatory_name TEXT, signatory_title TEXT,
  created_by TEXT, created_at TEXT DEFAULT (datetime('now')), sent_at TEXT, responded_at TEXT, response_note TEXT)`);
run(`CREATE TABLE IF NOT EXISTS hr_onboarding (id INTEGER PRIMARY KEY AUTOINCREMENT, candidate_id INTEGER, user_id INTEGER, category TEXT, label TEXT, done INTEGER DEFAULT 0, done_by TEXT, done_at TEXT, due TEXT)`);
run(`CREATE TABLE IF NOT EXISTS hr_exits (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, type TEXT, notice_date TEXT, last_working_day TEXT, reason TEXT,
  status TEXT DEFAULT 'Initiated', clearance_json TEXT, exit_interview_json TEXT, settlement_json TEXT, relieving_issued TEXT, experience_issued TEXT,
  created_by TEXT, created_at TEXT DEFAULT (datetime('now')), closed_at TEXT)`);

const CLEARANCE = [["IT", "Laptop, ID card and system logins returned / disabled"], ["Library", "Library books returned"], ["Accounts", "Advances, loans and dues settled"],
  ["Academics", "Marks, lesson plans and class records handed over"], ["Administration", "Keys, uniform and school property returned"], ["HR", "Exit interview completed"]];
const onboardingItems = (rt, joining) => {
  const t = roleOf(rt);
  return [
    ...t.docs.map((d) => ["Documents", d, addDays(joining, -3)]),
    ["Accounts", "Bank account and PAN recorded for payroll", joining], ["Accounts", "PF / ESI enrolment", addDays(joining, 15)],
    ["IT", "School email and LearnX login created", joining], ["IT", "ID card issued", addDays(joining, 2)],
    ["Induction", "Campus tour and introduction to the team", joining], ["Induction", "Child-safeguarding and fire-safety induction", addDays(joining, 3)],
    ...(t.category === "Teaching" ? [["Induction", "Timetable, classes and subject allotment", joining], ["Induction", "LMS and gradebook training", addDays(joining, 5)]] : []),
    ...(rt === "driver" ? [["Transport", "Route familiarisation run with transport manager", addDays(joining, -1)], ["Transport", "Breath-analyser and vehicle checklist briefing", joining]] : []),
    ...(rt === "nurse" ? [["Clinic", "Clinic stock and student allergy list handover", joining]] : []),
    ...(rt === "warden" ? [["Hostel", "Hostel rules, roster and accommodation handover", joining]] : []),
    ["Probation", `Probation review after ${t.probation} months`, addDays(joining, t.probation * 30)],
  ];
};

/* ─────────────── demo data (once) ─────────────── */
function seed() {
  if (q1("SELECT COUNT(*) n FROM hr_requisitions").n) return;
  const by = "Dr. Anjali Menon";
  const reqs = [
    ["TGT Mathematics (Grades 6–8)", "teacher", "Academics", 2, "Full-time", 480000, 720000, "Replacement for a teacher on relocation + one new section", "B.Sc./M.Sc. Mathematics with B.Ed.; CTET Paper II; 3+ years CBSE experience", "Open", addDays(today(), 30)],
    ["School Nurse", "nurse", "Operations", 1, "Full-time", 264000, 360000, "Second nurse for the new boarding wing", "GNM / B.Sc. Nursing, registered; 2+ years paediatric or school-clinic experience", "Open", addDays(today(), 20)],
    ["Bus Driver — Route 7", "driver", "Operations", 2, "Full-time", 240000, 300000, "Two new routes from January", "HPV licence + PSV badge, 5+ years school-bus experience", "Open", addDays(today(), 15)],
    ["Girls' Hostel Warden", "warden", "Operations", 1, "Full-time", 300000, 420000, "Boarding expansion", "Graduate, 3+ years residential-school experience, female candidates", "On hold", addDays(today(), 45)],
  ];
  const ids = reqs.map((x) => run(`INSERT INTO hr_requisitions (title, role_type, department, positions, employment_type, salary_min, salary_max, reason, requirements, status, target_date, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, ...x, by).lastInsertRowid);
  const cands = [
    [ids[0], "Ritu Sharma", "ritu.sharma@example.com", "+91 98450 11223", "Naukri", "M.Sc. Maths, B.Ed., CTET", 6, 540000, 640000, 60, "Interview", 4],
    [ids[0], "Vikram Nair", "vikram.nair@example.com", "+91 99001 22334", "Referral", "B.Sc. Maths, B.Ed.", 4, 420000, 520000, 30, "Offer", 5],
    [ids[0], "Sana Khan", "sana.khan@example.com", "+91 97411 33445", "School website", "M.Sc. Maths, B.Ed., CTET", 3, 380000, 480000, 30, "Screening", 3],
    [ids[0], "Arun Prakash", "arun.p@example.com", "+91 90080 44556", "LinkedIn", "B.Tech, B.Ed.", 2, 300000, 450000, 15, "Applied", null],
    [ids[1], "Mary Thomas", "mary.thomas@example.com", "+91 94480 55667", "Nursing college", "B.Sc. Nursing, BLS", 5, 300000, 340000, 30, "Hired", 5],
    [ids[1], "Lakshmi Devi", "lakshmi.d@example.com", "+91 98860 66778", "Walk-in", "GNM", 2, 220000, 280000, 15, "Interview", 4],
    [ids[2], "Ramesh Gowda", "ramesh.g@example.com", "+91 99640 77889", "Referral", "HPV licence, PSV badge", 9, 228000, 264000, 15, "Interview", 4],
    [ids[2], "Suresh Kumar", "suresh.k@example.com", "+91 98440 88990", "Walk-in", "HMV licence", 4, 200000, 250000, 7, "Rejected", 2],
    [ids[3], "Kavitha Rao", "kavitha.rao@example.com", "+91 97390 99001", "Naukri", "M.A. Psychology", 6, 320000, 400000, 60, "Screening", 4],
  ];
  const cid = cands.map((c) => run(`INSERT INTO hr_candidates (requisition_id, name, email, phone, source, qualification, experience_years, current_ctc, expected_ctc, notice_days, stage, rating, reject_reason, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`,
    ...c, c[10] === "Rejected" ? "Licence class does not cover school buses" : null).lastInsertRowid);
  const iv = (c, round, days, status, score, rec, fb, panel) => run(`INSERT INTO hr_interviews (candidate_id, round, scheduled_at, mode, panel, location, status, score, recommendation, feedback, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    c, round, `${addDays(today(), days)} ${days >= 0 ? "11:00" : "10:00"}`, round.includes("Demo") || round.includes("Driving") ? "In person" : "Video", panel, "Principal's office", status, score, rec, fb, by);
  iv(cid[0], "Screening call", -6, "Completed", 4, "Hire", "Clear on CBSE pedagogy, strong in algebra.", "HR Manager");
  iv(cid[0], "Demo lesson", 1, "Scheduled", null, null, null, "HOD Mathematics, Principal");
  iv(cid[1], "Demo lesson", -4, "Completed", 5, "Strong hire", "Excellent board work and student engagement in the Grade 7 demo.", "HOD Mathematics");
  iv(cid[1], "Principal round", -2, "Completed", 5, "Strong hire", "Good fit; agreed on joining in January.", "Principal");
  iv(cid[5], "Clinical skills interview", 2, "Scheduled", null, null, null, "Senior nurse, Principal");
  iv(cid[6], "Driving test", 0, "Scheduled", null, null, null, "Transport Manager");
  iv(cid[4], "Principal round", -20, "Completed", 5, "Strong hire", "Calm under pressure; good paediatric experience.", "Principal");
  // offer sent to Vikram, accepted offer + onboarding for Mary
  const mk = (c, rt, desig, joining, ctc, status) => { const t = roleOf(rt); return run(`INSERT INTO hr_offers (candidate_id, letter_no, role_type, designation, department, reporting_to, joining_date, employment_type, probation_months, annual_ctc, split_json, hours, benefits, notice_days, duties_json, clauses_json, valid_until, status, signatory_name, signatory_title, created_by, sent_at, responded_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, c, `SOHS/HR/OL/${new Date().getFullYear()}/${String(c).padStart(3, "0")}`, rt, desig, t.department, rt === "teacher" ? "HOD Mathematics" : "Principal", joining, "Full-time", t.probation, ctc,
    JSON.stringify({ BASIC: 0.45, HRA: 0.2, DA: 0.1 }), t.hours, "Provident fund, group medical insurance, fee concession for own children as per policy", t.notice, JSON.stringify(t.duties), JSON.stringify(t.clauses), addDays(today(), 7), status, by, "Principal", by,
    status === "Draft" ? null : addDays(today(), -2) + " 10:00", status === "Accepted" ? addDays(today(), -1) + " 16:00" : null).lastInsertRowid; };
  mk(cid[1], "teacher", "TGT Mathematics", addDays(today(), 21), 560000, "Sent");
  mk(cid[4], "nurse", "School Nurse", addDays(today(), 5), 324000, "Accepted");
  for (const [cat, label, due] of onboardingItems("nurse", addDays(today(), 5))) run("INSERT INTO hr_onboarding (candidate_id, category, label, done, due) VALUES (?,?,?,?,?)", cid[4], cat, label, cat === "Documents" && label.length % 3 ? 1 : 0, due);
  // a resignation in clearance
  const leaver = q1(`SELECT u.id FROM users u JOIN ctc_assignments ca ON ca.employee_id=u.id AND ca.status='Active' JOIN employee_profiles p ON p.user_id=u.id
    WHERE u.role='Teacher' AND u.status='Active' AND p.joined_at < date('now','-6 years') ORDER BY u.id LIMIT 1`) || q1("SELECT id FROM users WHERE role='Teacher' AND status='Active' ORDER BY id LIMIT 1");
  if (leaver) run(`INSERT INTO hr_exits (user_id, type, notice_date, last_working_day, reason, status, clearance_json, created_by) VALUES (?,?,?,?,?,?,?,?)`, leaver.id, "Resignation", addDays(today(), -20), addDays(today(), 40), "Relocating to another city with family", "Clearance",
    JSON.stringify(Object.fromEntries(CLEARANCE.map(([k], i) => [k, i < 2]))), by);
}
try { seed(); } catch (e) { console.error("[hiring] seed failed:", e.message); }

/* ─────────────── read ─────────────── */
const candRow = (c) => ({ ...c, requisition: c.req_title });
r.get("/api/hiring/overview", requireAuth(VIEW), (req, res) => {
  const reqs = q(`SELECT rq.*, (SELECT COUNT(*) FROM hr_candidates c WHERE c.requisition_id=rq.id AND c.stage NOT IN ('Rejected','Withdrawn')) active,
    (SELECT COUNT(*) FROM hr_candidates c WHERE c.requisition_id=rq.id AND c.stage='Hired') hired FROM hr_requisitions rq ORDER BY rq.status='Open' DESC, rq.id DESC`);
  const cands = q(`SELECT c.*, rq.title req_title, rq.role_type, (SELECT status FROM hr_offers o WHERE o.candidate_id=c.id ORDER BY id DESC LIMIT 1) offer_status,
    (SELECT MIN(scheduled_at) FROM hr_interviews i WHERE i.candidate_id=c.id AND i.status='Scheduled') next_interview FROM hr_candidates c LEFT JOIN hr_requisitions rq ON rq.id=c.requisition_id ORDER BY c.updated_at DESC, c.id DESC`).map(candRow);
  const interviews = q(`SELECT i.*, c.name candidate, rq.title role FROM hr_interviews i JOIN hr_candidates c ON c.id=i.candidate_id LEFT JOIN hr_requisitions rq ON rq.id=c.requisition_id ORDER BY i.status='Scheduled' DESC, i.scheduled_at`);
  const offers = q(`SELECT o.*, c.name candidate, c.email, c.phone FROM hr_offers o JOIN hr_candidates c ON c.id=o.candidate_id ORDER BY o.id DESC`);
  const onboarding = q(`SELECT c.id candidate_id, c.name, c.staff_user_id, o.designation, o.joining_date, o.role_type, COUNT(ob.id) total, SUM(ob.done) done FROM hr_onboarding ob JOIN hr_candidates c ON c.id=ob.candidate_id
    LEFT JOIN hr_offers o ON o.id=(SELECT MAX(id) FROM hr_offers WHERE candidate_id=c.id) GROUP BY c.id ORDER BY o.joining_date`);
  const exits = q(`SELECT e.*, u.name, u.role, u.employee_id FROM hr_exits e JOIN users u ON u.id=e.user_id ORDER BY e.status='Closed', e.id DESC`).map((e) => ({ ...e, clearance: J(e.clearance_json, {}), settlement: J(e.settlement_json, null), exit_interview: J(e.exit_interview_json, null) }));
  const t = today();
  res.json(ok({
    can_edit: HRR.includes(req.user.role),
    kpis: { open_positions: reqs.filter((x) => x.status === "Open").reduce((a, x) => a + Math.max(0, x.positions - x.hired), 0), candidates: cands.filter((c) => !["Hired", "Rejected", "Withdrawn"].includes(c.stage)).length,
      interviews_week: interviews.filter((i) => i.status === "Scheduled" && i.scheduled_at >= t && i.scheduled_at <= addDays(t, 7) + " 23:59").length,
      offers_out: offers.filter((o) => o.status === "Sent").length, joining_soon: onboarding.filter((o) => o.done < o.total).length, exits_open: exits.filter((e) => e.status !== "Closed").length },
    stages: STAGES, requisitions: reqs, candidates: cands, interviews, offers, onboarding, exits,
    templates: Object.entries(ROLE_TEMPLATES).map(([key, v]) => ({ key, ...v })), clearance_items: CLEARANCE,
    staff: q("SELECT id, name, role, employee_id FROM users WHERE status='Active' AND role NOT IN ('Parent','Student','Visitor') ORDER BY name"),
    school: (() => { try { return q1("SELECT school_name, campus_address, city, state, pincode, official_phone, official_email, principal_name FROM school_settings WHERE school_id=1") || {}; } catch { return {}; } })(),
  }));
});
r.get("/api/hiring/candidates/:id", requireAuth(VIEW), (req, res) => {
  const c = q1(`SELECT c.*, rq.title req_title, rq.role_type FROM hr_candidates c LEFT JOIN hr_requisitions rq ON rq.id=c.requisition_id WHERE c.id=?`, Number(req.params.id));
  if (!c) return res.status(404).json(fail("Candidate not found."));
  res.json(ok({ candidate: candRow(c), interviews: q("SELECT * FROM hr_interviews WHERE candidate_id=? ORDER BY scheduled_at", c.id), offers: q("SELECT * FROM hr_offers WHERE candidate_id=? ORDER BY id DESC", c.id).map((o) => ({ ...o, duties: J(o.duties_json, []), clauses: J(o.clauses_json, []), split: J(o.split_json, {}) })),
    onboarding: q("SELECT * FROM hr_onboarding WHERE candidate_id=? ORDER BY category, id", c.id), rounds: roleOf(c.role_type).rounds }));
});

/* ─────────────── write ─────────────── */
const need = (cond, msg, res) => { if (!cond) { res.status(400).json(fail(msg)); return true; } return false; };
r.post("/api/hiring/requisitions", requireAuth(HRR), (req, res) => {
  const b = req.body || {};
  if (need(String(b.title || "").trim().length >= 3, "Give the opening a title, e.g. “TGT Science”.", res)) return;
  const t = roleOf(b.role_type);
  const id = run(`INSERT INTO hr_requisitions (title, role_type, department, positions, employment_type, salary_min, salary_max, description, requirements, reason, status, target_date, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    b.title.trim(), ROLE_TEMPLATES[b.role_type] ? b.role_type : "teacher", b.department || t.department, Math.max(1, Number(b.positions) || 1), b.employment_type || "Full-time", m2(b.salary_min || t.ctc[0]), m2(b.salary_max || t.ctc[1]),
    b.description || null, b.requirements || null, b.reason || null, "Open", b.target_date || addDays(today(), 30), req.user.name).lastInsertRowid;
  audit(req.user, "hiring.requisition", "hr_requisitions", id, { title: b.title });
  res.json(ok({ id, message: `Opening “${b.title.trim()}” created.` }));
});
r.put("/api/hiring/requisitions/:id", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const id = Number(req.params.id);
  if (b.status && !["Open", "On hold", "Filled", "Closed"].includes(b.status)) return res.status(400).json(fail("Unknown status."));
  const f = ["title", "positions", "salary_min", "salary_max", "requirements", "reason", "status", "target_date"].filter((k) => b[k] !== undefined);
  if (!f.length) return res.status(400).json(fail("Nothing to change."));
  run(`UPDATE hr_requisitions SET ${f.map((k) => `${k}=?`).join(", ")} WHERE id=?`, ...f.map((k) => b[k]), id);
  res.json(ok({ message: "Opening updated." }));
});
r.post("/api/hiring/candidates", requireAuth(HRR), (req, res) => {
  const b = req.body || {};
  if (need(String(b.name || "").trim().length >= 3, "Enter the candidate's full name.", res)) return;
  if (need(/^\S+@\S+\.\S+$/.test(String(b.email || "")) || String(b.phone || "").replace(/\D/g, "").length >= 10, "Enter an email or a 10-digit phone number.", res)) return;
  if (need(q1("SELECT id FROM hr_requisitions WHERE id=?", Number(b.requisition_id)), "Choose the opening this candidate applied for.", res)) return;
  const id = run(`INSERT INTO hr_candidates (requisition_id, name, email, phone, source, qualification, experience_years, current_ctc, expected_ctc, notice_days, location, notes, stage, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'Applied', datetime('now'))`,
    Number(b.requisition_id), b.name.trim(), b.email || null, b.phone || null, b.source || "Direct", b.qualification || null, Number(b.experience_years) || 0, m2(b.current_ctc) || null, m2(b.expected_ctc) || null, Number(b.notice_days) || 0, b.location || null, b.notes || null).lastInsertRowid;
  audit(req.user, "hiring.candidate", "hr_candidates", id, { name: b.name });
  res.json(ok({ id, message: `${b.name.trim()} added to the pipeline.` }));
});
r.put("/api/hiring/candidates/:id", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const c = q1("SELECT * FROM hr_candidates WHERE id=?", Number(req.params.id));
  if (!c) return res.status(404).json(fail("Candidate not found."));
  if (b.stage && !STAGES.includes(b.stage)) return res.status(400).json(fail("Unknown stage."));
  if (b.stage === "Hired") return res.status(400).json(fail("Use “Create staff record” to hire — it builds the staff profile, salary and onboarding checklist."));
  if (b.stage === "Rejected" && String(b.reject_reason || "").trim().length < 3) return res.status(400).json(fail("Give a short reason for rejecting."));
  const f = ["name", "email", "phone", "source", "qualification", "experience_years", "current_ctc", "expected_ctc", "notice_days", "notes", "stage", "rating", "reject_reason"].filter((k) => b[k] !== undefined);
  run(`UPDATE hr_candidates SET ${f.map((k) => `${k}=?`).join(", ")}, updated_at=datetime('now') WHERE id=?`, ...f.map((k) => b[k]), c.id);
  res.json(ok({ message: b.stage ? `${c.name} moved to ${b.stage}.` : "Candidate updated." }));
});
r.post("/api/hiring/interviews", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const c = q1("SELECT * FROM hr_candidates WHERE id=?", Number(b.candidate_id));
  if (!c) return res.status(404).json(fail("Candidate not found."));
  if (need(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(String(b.scheduled_at || "")), "Pick the interview date and time.", res)) return;
  if (need(String(b.round || "").trim(), "Choose the interview round.", res)) return;
  const at = String(b.scheduled_at).replace("T", " ").slice(0, 16);
  const id = run("INSERT INTO hr_interviews (candidate_id, round, scheduled_at, mode, panel, location, status, created_by) VALUES (?,?,?,?,?,?, 'Scheduled', ?)", c.id, b.round, at, b.mode || "In person", b.panel || null, b.location || null, req.user.name).lastInsertRowid;
  if (["Applied", "Screening"].includes(c.stage)) run("UPDATE hr_candidates SET stage='Interview', updated_at=datetime('now') WHERE id=?", c.id);
  // panel members who are staff get a notification
  for (const name of String(b.panel || "").split(/,\s*/).filter(Boolean)) { const u = q1("SELECT id FROM users WHERE name=? AND status='Active'", name); if (u) try { run("INSERT INTO notifications (user_id, title, body, kind, read, created_at) VALUES (?,?,?,?,0,datetime('now'))", u.id, `Interview panel: ${c.name}`, `${b.round} on ${at} (${b.mode || "In person"}${b.location ? `, ${b.location}` : ""}).`, "hiring"); } catch { /* ignore */ } }
  res.json(ok({ id, message: `${b.round} with ${c.name} scheduled for ${at}.` }));
});
r.put("/api/hiring/interviews/:id", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const i = q1("SELECT * FROM hr_interviews WHERE id=?", Number(req.params.id));
  if (!i) return res.status(404).json(fail("Interview not found."));
  if (b.status === "Completed" && (!b.recommendation || String(b.feedback || "").trim().length < 5)) return res.status(400).json(fail("Record a recommendation and a line of feedback."));
  const f = ["status", "score", "recommendation", "feedback", "scheduled_at", "panel", "mode", "location"].filter((k) => b[k] !== undefined);
  run(`UPDATE hr_interviews SET ${f.map((k) => `${k}=?`).join(", ")} WHERE id=?`, ...f.map((k) => b[k]), i.id);
  res.json(ok({ message: b.status === "Completed" ? "Feedback saved." : "Interview updated." }));
});
const offerFields = ["role_type", "designation", "department", "reporting_to", "joining_date", "employment_type", "probation_months", "annual_ctc", "hours", "benefits", "notice_days", "special_terms", "valid_until", "signatory_name", "signatory_title"];
r.post("/api/hiring/offers", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const c = q1("SELECT c.*, rq.role_type, rq.title FROM hr_candidates c LEFT JOIN hr_requisitions rq ON rq.id=c.requisition_id WHERE c.id=?", Number(b.candidate_id));
  if (!c) return res.status(404).json(fail("Candidate not found."));
  const rt = ROLE_TEMPLATES[b.role_type] ? b.role_type : c.role_type || "teacher"; const t = roleOf(rt);
  if (need(m2(b.annual_ctc) >= 12000, "Enter the annual CTC for the offer.", res)) return;
  if (need(/^\d{4}-\d{2}-\d{2}$/.test(String(b.joining_date || "")), "Pick the joining date.", res)) return;
  const n = (q1("SELECT COUNT(*) n FROM hr_offers").n || 0) + 1;
  const id = run(`INSERT INTO hr_offers (candidate_id, letter_no, role_type, designation, department, reporting_to, joining_date, employment_type, probation_months, annual_ctc, split_json, hours, benefits, notice_days, duties_json, clauses_json, special_terms, valid_until, status, signatory_name, signatory_title, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'Draft', ?,?,?)`, c.id, `SOHS/HR/OL/${new Date().getFullYear()}/${String(n).padStart(3, "0")}`, rt, b.designation || t.designation, b.department || t.department, b.reporting_to || "Principal", b.joining_date,
    b.employment_type || "Full-time", Number(b.probation_months ?? t.probation), m2(b.annual_ctc), JSON.stringify(b.split || { BASIC: 0.45, HRA: 0.2, DA: 0.1 }), b.hours || t.hours, b.benefits || "Provident fund, group medical insurance, fee concession for own children as per policy",
    Number(b.notice_days ?? t.notice), JSON.stringify(Array.isArray(b.duties) && b.duties.length ? b.duties : t.duties), JSON.stringify(Array.isArray(b.clauses) && b.clauses.length ? b.clauses : t.clauses), b.special_terms || null, b.valid_until || addDays(today(), 7),
    b.signatory_name || "Principal", b.signatory_title || "Principal", req.user.name).lastInsertRowid;
  if (["Applied", "Screening", "Interview"].includes(c.stage)) run("UPDATE hr_candidates SET stage='Offer', updated_at=datetime('now') WHERE id=?", c.id);
  audit(req.user, "hiring.offer", "hr_offers", id, { candidate: c.name, ctc: b.annual_ctc });
  res.json(ok({ id, message: `Offer letter drafted for ${c.name}.` }));
});
r.put("/api/hiring/offers/:id", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const o = q1("SELECT * FROM hr_offers WHERE id=?", Number(req.params.id));
  if (!o) return res.status(404).json(fail("Offer not found."));
  if (!["Draft", "Sent"].includes(o.status)) return res.status(409).json(fail(`This offer is ${o.status} and can no longer be edited.`));
  const f = offerFields.filter((k) => b[k] !== undefined);
  const sets = f.map((k) => `${k}=?`); const vals = f.map((k) => b[k]);
  if (b.split) { sets.push("split_json=?"); vals.push(JSON.stringify(b.split)); }
  if (Array.isArray(b.duties)) { sets.push("duties_json=?"); vals.push(JSON.stringify(b.duties.filter(Boolean))); }
  if (Array.isArray(b.clauses)) { sets.push("clauses_json=?"); vals.push(JSON.stringify(b.clauses.filter(Boolean))); }
  if (!sets.length) return res.status(400).json(fail("Nothing to change."));
  run(`UPDATE hr_offers SET ${sets.join(", ")} WHERE id=?`, ...vals, o.id);
  res.json(ok({ message: "Offer letter saved." }));
});
r.post("/api/hiring/offers/:id/status", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const o = q1("SELECT o.*, c.name, c.id cid FROM hr_offers o JOIN hr_candidates c ON c.id=o.candidate_id WHERE o.id=?", Number(req.params.id));
  if (!o) return res.status(404).json(fail("Offer not found."));
  const to = b.status; const allowed = { Draft: ["Sent", "Withdrawn"], Sent: ["Accepted", "Declined", "Withdrawn"] };
  if (!(allowed[o.status] || []).includes(to)) return res.status(409).json(fail(`An offer that is ${o.status} cannot be marked ${to}.`));
  if (to === "Declined" && String(b.note || "").trim().length < 3) return res.status(400).json(fail("Note why the candidate declined."));
  run(`UPDATE hr_offers SET status=?, ${to === "Sent" ? "sent_at" : "responded_at"}=datetime('now'), response_note=COALESCE(?, response_note) WHERE id=?`, to, b.note || null, o.id);
  if (to === "Declined" || to === "Withdrawn") run("UPDATE hr_candidates SET stage=?, reject_reason=?, updated_at=datetime('now') WHERE id=?", to === "Declined" ? "Withdrawn" : "Offer", b.note || null, o.cid);
  if (to === "Accepted" && !q1("SELECT id FROM hr_onboarding WHERE candidate_id=?", o.cid)) for (const [cat, label, due] of onboardingItems(o.role_type, o.joining_date)) run("INSERT INTO hr_onboarding (candidate_id, category, label, due) VALUES (?,?,?,?)", o.cid, cat, label, due);
  audit(req.user, `hiring.offer.${to.toLowerCase()}`, "hr_offers", o.id, {});
  res.json(ok({ message: { Sent: `Offer marked as sent to ${o.name}.`, Accepted: `${o.name} accepted — the onboarding checklist is ready.`, Declined: `${o.name} declined the offer.`, Withdrawn: "Offer withdrawn." }[to] }));
});
r.put("/api/hiring/onboarding/:id", requireAuth(HRR), (req, res) => {
  const i = q1("SELECT * FROM hr_onboarding WHERE id=?", Number(req.params.id)); if (!i) return res.status(404).json(fail("Item not found."));
  const done = req.body?.done ? 1 : 0;
  run("UPDATE hr_onboarding SET done=?, done_by=?, done_at=? WHERE id=?", done, done ? req.user.name : null, done ? new Date().toISOString().slice(0, 16).replace("T", " ") : null, i.id);
  res.json(ok({ message: done ? `Done: ${i.label}` : `Reopened: ${i.label}` }));
});
/* accepted candidate → staff record (login, HR profile, CTC, driver register) */
r.post("/api/hiring/candidates/:id/hire", requireAuth(HRR), (req, res) => {
  const c = q1("SELECT * FROM hr_candidates WHERE id=?", Number(req.params.id)); if (!c) return res.status(404).json(fail("Candidate not found."));
  if (c.staff_user_id) return res.status(409).json(fail(`${c.name} already has a staff record.`));
  const o = q1("SELECT * FROM hr_offers WHERE candidate_id=? AND status='Accepted' ORDER BY id DESC", c.id);
  if (!o) return res.status(400).json(fail("Record the accepted offer first — the staff record is built from it."));
  const t = roleOf(o.role_type);
  const prefix = t.category === "Teaching" ? "TCH" : o.role_type === "driver" ? "DRV" : "EMP";
  const n = (q1(`SELECT COUNT(*) n FROM users WHERE employee_id LIKE ?`, `${prefix}-%`).n || 0) + 1; const code = `${prefix}-${String(n + 100).padStart(4, "0")}`;
  const slug = c.name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "");
  let email = `${slug}@silveroak.edu.in`; let k = 1; while (q1("SELECT id FROM users WHERE email=?", email)) email = `${slug}${++k}@silveroak.edu.in`;
  const temp = crypto.randomBytes(5).toString("hex");
  const out = db.transaction(() => {
    const uid = run("INSERT INTO users (name, email, password_hash, role, employee_id, phone, status) VALUES (?,?,?,?,?,?, 'Active')", c.name, email, hash(temp), t.app_role, code, c.phone || null).lastInsertRowid;
    const dep = q1("SELECT id FROM departments WHERE name=?", o.department || t.department)?.id || null;
    const des = q1("SELECT id FROM designations WHERE name=?", o.designation)?.id || null;
    try { run("INSERT INTO employee_profiles (user_id, employee_code, department_id, designation_id, joined_at, status, employment_type, qualification, experience_years, phone, onboarding_stage) VALUES (?,?,?,?,?, 'Active', ?,?,?,?, 'Onboarding')",
      uid, code, dep, des, o.joining_date, o.employment_type, c.qualification, c.experience_years, c.phone); } catch { /* profile optional */ }
    try { run("ALTER TABLE ctc_assignments ADD COLUMN structure_json TEXT"); } catch { /* exists */ }
    const sp = J(o.split_json, { BASIC: 0.45, HRA: 0.2, DA: 0.1 });
    run("INSERT INTO ctc_assignments (employee_id, template_id, annual_ctc, effective_from, status, revised_by, revision_note, structure_json) VALUES (?,?,?,?, 'Active', ?, ?, ?)", uid, null, o.annual_ctc, o.joining_date, req.user.name, `Offer ${o.letter_no}`,
      JSON.stringify({ BASIC: sp.BASIC, HRA: sp.HRA, DA: sp.DA, SPL: m2(1 - sp.BASIC - sp.HRA - sp.DA), PF: 1800, PT: 200 }));
    if (o.role_type === "driver") { try { const did = run("INSERT INTO transport_drivers (employee_code, name, mobile, status) VALUES (?,?,?, 'Active')", code, c.name, c.phone || null).lastInsertRowid; run("INSERT OR IGNORE INTO driver_extras (driver_id, joined_at, experience_years) VALUES (?,?,?)", did, o.joining_date, c.experience_years); } catch { /* optional */ } }
    run("UPDATE hr_candidates SET stage='Hired', staff_user_id=?, updated_at=datetime('now') WHERE id=?", uid, c.id);
    run("UPDATE hr_onboarding SET user_id=? WHERE candidate_id=?", uid, c.id);
    run("UPDATE hr_onboarding SET done=1, done_by=?, done_at=datetime('now') WHERE candidate_id=? AND label LIKE 'School email%'", req.user.name, c.id);
    return uid;
  })();
  audit(req.user, "hiring.hire", "users", out, { candidate: c.name, role: t.app_role, code });
  res.json(ok({ user_id: out, employee_id: code, email, temp_password: temp, message: `${c.name} is now staff (${code}). Login ${email} with a one-time password — share it privately.` }));
});

/* ─────────────── exits ─────────────── */
r.post("/api/hiring/exits", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const u = q1("SELECT id, name FROM users WHERE id=? AND status='Active'", Number(b.user_id));
  if (!u) return res.status(400).json(fail("Choose an active staff member."));
  if (!["Resignation", "Termination", "Retirement", "Contract end", "Absconding", "Mutual separation"].includes(b.type)) return res.status(400).json(fail("Choose the type of exit."));
  if (need(/^\d{4}-\d{2}-\d{2}$/.test(String(b.last_working_day || "")), "Pick the last working day.", res)) return;
  if (need(String(b.reason || "").trim().length >= 5, "Give the reason for leaving.", res)) return;
  if (q1("SELECT id FROM hr_exits WHERE user_id=? AND status<>'Closed'", u.id)) return res.status(409).json(fail(`${u.name} already has an open exit.`));
  const id = run("INSERT INTO hr_exits (user_id, type, notice_date, last_working_day, reason, status, clearance_json, created_by) VALUES (?,?,?,?,?, 'Clearance', ?, ?)", u.id, b.type, b.notice_date || today(), b.last_working_day, b.reason.trim(),
    JSON.stringify(Object.fromEntries(CLEARANCE.map(([k]) => [k, false]))), req.user.name).lastInsertRowid;
  try { run("UPDATE employee_profiles SET onboarding_stage='Exit in progress' WHERE user_id=?", u.id); } catch { /* ignore */ }
  audit(req.user, "hiring.exit", "hr_exits", id, { user: u.name, type: b.type });
  res.json(ok({ id, message: `${b.type} recorded for ${u.name}. Clearance checklist started.` }));
});
function settlement(e) {
  const u = q1("SELECT id, name FROM users WHERE id=?", e.user_id);
  const ca = q1("SELECT annual_ctc, effective_from, structure_json FROM ctc_assignments WHERE employee_id=? AND status='Active' ORDER BY id DESC", e.user_id);
  const joined = q1("SELECT joined_at FROM employee_profiles WHERE user_id=?", e.user_id)?.joined_at || ca?.effective_from || null;
  const monthly = m2((ca?.annual_ctc || 0) / 12); const sp = J(ca?.structure_json, {}); const basic = m2(monthly * (sp.BASIC ?? 0.45));
  const lwd = e.last_working_day; const days = Number(lwd.slice(8, 10));
  const salary = m2(monthly / 30 * days);
  const el = q1(`SELECT COALESCE(SUM(lb.entitled - lb.used),0) v FROM leave_balances lb JOIN leave_types lt ON lt.id=lb.leave_type_id WHERE lb.employee_id=? AND lt.code IN ('EL','PL') `, e.user_id)?.v || 0;
  const leaveEnc = m2(basic / 26 * Math.max(0, el));
  const years = joined ? Math.floor((new Date(lwd) - new Date(joined)) / (365.25 * 86400000)) : 0;
  const gratuity = years >= 5 ? m2(basic * 15 / 26 * years) : 0;
  const loans = q1("SELECT COALESCE(SUM(outstanding),0) v FROM staff_loans WHERE employee_id=? AND status='Active'", e.user_id)?.v || 0;
  const noticeRequired = 30; const served = Math.max(0, Math.round((new Date(lwd) - new Date(e.notice_date)) / 86400000));
  const shortfall = e.type === "Resignation" ? Math.max(0, noticeRequired - served) : 0; const noticeRecovery = m2(monthly / 30 * shortfall);
  const earnings = [["Salary for " + days + " days of the final month", salary], ["Leave encashment (" + el + " days)", leaveEnc], ["Gratuity (" + years + " years of service)", gratuity]];
  const deductions = [["Outstanding staff loans / advances", m2(loans)], ["Notice-period shortfall (" + shortfall + " days)", noticeRecovery]];
  const total = m2(earnings.reduce((a, x) => a + x[1], 0) - deductions.reduce((a, x) => a + x[1], 0));
  return { name: u?.name, monthly, basic, joined, years, earnings, deductions, net: total, computed_at: new Date().toISOString() };
}
r.put("/api/hiring/exits/:id", requireAuth(HRR), (req, res) => {
  const b = req.body || {}; const e = q1("SELECT * FROM hr_exits WHERE id=?", Number(req.params.id)); if (!e) return res.status(404).json(fail("Exit not found."));
  if (e.status === "Closed") return res.status(409).json(fail("This exit is closed."));
  if (b.clearance) { const cl = { ...J(e.clearance_json, {}), ...b.clearance }; run("UPDATE hr_exits SET clearance_json=? WHERE id=?", JSON.stringify(cl), e.id); }
  if (b.exit_interview) run("UPDATE hr_exits SET exit_interview_json=? WHERE id=?", JSON.stringify(b.exit_interview), e.id);
  if (b.last_working_day) run("UPDATE hr_exits SET last_working_day=? WHERE id=?", b.last_working_day, e.id);
  if (b.compute) { const s = settlement({ ...e, last_working_day: b.last_working_day || e.last_working_day }); run("UPDATE hr_exits SET settlement_json=?, status='Settlement' WHERE id=?", JSON.stringify(s), e.id); return res.json(ok({ settlement: s, message: `Full & final worked out: net ${s.net.toLocaleString("en-IN")}.` })); }
  res.json(ok({ message: "Exit updated." }));
});
r.post("/api/hiring/exits/:id/close", requireAuth(HRR), (req, res) => {
  const e = q1("SELECT * FROM hr_exits WHERE id=?", Number(req.params.id)); if (!e) return res.status(404).json(fail("Exit not found."));
  const cl = J(e.clearance_json, {}); const pending = CLEARANCE.filter(([k]) => !cl[k]).map(([k]) => k);
  if (pending.length) return res.status(400).json(fail(`Clearance still pending from ${pending.join(", ")}.`));
  if (!e.settlement_json) return res.status(400).json(fail("Work out the full & final settlement first."));
  db.transaction(() => {
    run("UPDATE hr_exits SET status='Closed', closed_at=datetime('now'), relieving_issued=COALESCE(relieving_issued, date('now')), experience_issued=COALESCE(experience_issued, date('now')) WHERE id=?", e.id);
    run("UPDATE users SET status='Inactive' WHERE id=?", e.user_id); run("DELETE FROM auth_tokens WHERE user_id=?", e.user_id);
    try { run("UPDATE employee_profiles SET status='Exited', onboarding_stage='Exit processed' WHERE user_id=?", e.user_id); } catch { /* ignore */ }
    run("UPDATE ctc_assignments SET status='Closed' WHERE employee_id=? AND status='Active'", e.user_id);
    run("UPDATE sections SET class_teacher_id=NULL WHERE class_teacher_id=?", e.user_id);
  })();
  audit(req.user, "hiring.exit.close", "hr_exits", e.id, {});
  res.json(ok({ message: "Exit closed: login disabled, removed from payroll and class-teacher duty. Relieving and experience letters are ready to print." }));
});

export default r;
