// Deep extras — Admissions (dashboard/funnel/settings/manual entry/KG),
// Students (portfolio/parents/engagement/discipline/promotion/TC),
// Academics (subjects, unit tests, homework), Fee deep (collections/defaulters/
// structure/reminders/proposals) + Report Card Vault
import { Router } from "express";
import { q, q1, run, logActivity } from "../lib/db.js";
import { sendStageChangeAlert } from "../lib/admissionAlerts.js";
export const extrasRouter = Router();

const user = (req) => req.user?.name || "Admissions Office";
const INR = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

/* ================= ADMISSIONS DEEP ================= */
extrasRouter.get("/adm/dashboard", (req, res) => {
  const funnel = ["Enquiry", "Application", "Document", "Interview", "Offer", "Fee", "Enrolment"].map((stage) => ({
    stage,
    n: q1(`SELECT COUNT(*) n FROM admissions WHERE COALESCE(stage,
      CASE status WHEN 'ACCEPTED' THEN 'Fee' WHEN 'OFFERED' THEN 'Offer' WHEN 'INTERVIEW' THEN 'Interview'
      ELSE 'Application' END)=?`, stage).n,
  }));
  const stale = q1(`SELECT COUNT(*) n FROM admissions WHERE status IN ('NEW','REVIEW') AND applied_at < date('now','-7 days')`).n;
  const enrolled = q1(`SELECT COUNT(*) n FROM admissions WHERE status='ACCEPTED'`).n;
  const active = funnel.reduce((s, f) => s + f.n, 0) - enrolled;
  const kpis = {
    active_pipeline: active,
    enrolled,
    conversion_rate: active + enrolled ? Math.round((enrolled / (active + enrolled)) * 1000) / 10 : 0,
    stale_7d: stale,
  };
  const bySource = q("SELECT source, COUNT(*) n FROM admissions GROUP BY source ORDER BY n DESC");
  const recent = q(`SELECT a.*, g.name AS grade_applied FROM admissions a
    LEFT JOIN grades g ON a.grade_applied_id=g.id ORDER BY a.applied_at DESC LIMIT 8`);
  const settings = q(`SELECT astd.id, g.name AS grade, astd.seats_total, astd.seats_filled, astd.status
    FROM admission_settings astd JOIN grades g ON astd.grade_id=g.id ORDER BY g.level`);
  res.json({ kpis, funnel, bySource, recent, settings });
});

extrasRouter.get("/adm/all-applicants", (req, res) => {
  const { page = 1, limit = 15, stage = "", search = "" } = req.query;
  const where = [stage ? `AND COALESCE(a.stage,'Application')='${stage}'` : "",
    search ? `AND (a.student_name LIKE '%${search}%' OR a.application_no LIKE '%${search}%' OR a.guardian_name LIKE '%${search}%')` : ""].join(" ");
  const rows = q(`SELECT a.id, a.application_no, a.student_name, a.gender, a.dob, a.guardian_name, a.phone, a.email,
    a.source, a.status, COALESCE(a.stage,'Application') stage, a.applied_at, a.follow_up_due, a.last_contact,
    g.name AS grade_applied, a.father_name, a.mother_name, a.city, a.previous_school, a.interview_at, a.documents_json
    FROM admissions a LEFT JOIN grades g ON a.grade_applied_id=g.id
    WHERE 1=1 ${where} ORDER BY a.applied_at DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM admissions a WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

extrasRouter.get("/adm/:id/history", (req, res) => {
  const rows = q(`SELECT * FROM admission_stage_history WHERE admission_id=? ORDER BY created_at`, req.params.id);
  res.json({ rows });
});

extrasRouter.post("/adm/:id/transition", (req, res) => {
  const { to_stage, reason } = req.body;
  const a = q1("SELECT * FROM admissions WHERE id=?", req.params.id);
  if (!a) return res.status(404).json({ error: "Application not found" });
  const allowed = { Enquiry: ["Application"], Application: ["Document"], Document: ["Interview"],
    Interview: ["Offer"], Offer: ["Fee"], Fee: ["Enrolment"] };
  const cur = a.stage || "Application";
  if (cur === "Enrolment") return res.status(400).json({ error: "Already enrolled" });
  if (!allowed[cur] || !allowed[cur].includes(to_stage)) {
    return res.status(400).json({ error: `Invalid transition ${cur} → ${to_stage}` });
  }
  // admission_stage_history columns: (admission_id, from_stage, to_stage, changed_by, changed_at, note)
  run("INSERT INTO admission_stage_history(admission_id,from_stage,to_stage,changed_by,changed_at,note) VALUES(?,?,?,?,datetime('now','localtime'),?)",
    req.params.id, cur, to_stage, req.user?.id ?? null, reason || "Advanced via Admissions 360 pipeline");
  // admissions table has NO status column — stage + updated_at only.
  run("UPDATE admissions SET stage=?, updated_at=datetime('now'), stale_days=0 WHERE id=?", to_stage, req.params.id);
  // Enrolment completes the pipeline → create the student record (mirrors core /stage flow).
  if (to_stage === "Enrolment") {
    try {
      const names = (a.student_name || "New").split(" ");
      // admission_no derived from application id — UNIQUE, no collisions with the seeded series.
      const admNo = `SOHS2026${String(5000 + a.id).padStart(4, "0")}`;
      const sec = q1("SELECT id FROM sections WHERE grade_id=? ORDER BY id LIMIT 1", a.grade_applied_id);
      const gid = run("INSERT INTO guardians (full_name,relation,phone,email) VALUES (?, 'Father', ?, ?)",
        a.guardian_name, a.guardian_phone, a.guardian_email).lastInsertRowid;
      run(`INSERT INTO students (admission_no,first_name,last_name,gender,dob,grade_id,section_id,roll_no,admission_date,status,campus_id,guardian_id)
        VALUES (?,?,?,?,?,?,?,?,date('now'),'Active',1,?)`,
        admNo, names[0], names.slice(1).join(" ") || null,
        a.gender, a.dob, a.grade_applied_id, sec?.id ?? 1, 500 + a.id, Number(gid));
      run("UPDATE admissions SET fee_status='Paid' WHERE id=?", a.id);
    } catch (e) { console.warn("[adm transition] enrol side-effect:", e.message); }
  }
  logActivity(user(req), "ADMISSION_STAGE_CHANGED", "admissions", `${a.application_no}: ${cur} → ${to_stage}`);
  // Structured alert notification to the parent/guardian (SMS + Email logged, bell push).
  const alert = sendStageChangeAlert(a, cur, to_stage, user(req));
  res.json({ ok: true, from: cur, to: to_stage, guardian_alert: alert });
});

extrasRouter.get("/adm/settings", (req, res) => {
  const rows = q(`SELECT astd.id, astd.grade_id, g.name AS grade, g.level, astd.seats_total, astd.seats_filled,
    astd.seats_total - astd.seats_filled AS seats_available, astd.status, astd.academic_year_id
    FROM admission_settings astd JOIN grades g ON astd.grade_id=g.id ORDER BY g.level`);
  res.json({ rows });
});

extrasRouter.put("/adm/settings/:id", (req, res) => {
  const { seats_total, status } = req.body;
  run("UPDATE admission_settings SET seats_total=COALESCE(?,seats_total), status=COALESCE(?,status), updated_at=datetime('now','localtime') WHERE id=?",
    seats_total ?? null, status ?? null, req.params.id);
  logActivity(user(req), "ADMISSION_SETTINGS_UPDATED", "admissions", `Setting #${req.params.id}`);
  res.json({ ok: true });
});

extrasRouter.post("/adm/manual-entry", (req, res) => {
  // multi-step wizard payload: identity, family, address, academics, documents, fees
  const b = req.body;
  const n = q1("SELECT COUNT(*) n FROM admissions").n + 1;
  const appNo = `APP-2026-27-${String(n).padStart(4, "0")}`;
  const r = run(`INSERT INTO admissions(application_no,student_name,gender,dob,grade_applied_id,guardian_name,phone,email,source,status,applied_at,notes,
    stage,father_name,mother_name,address,city,nationality,previous_school,second_language,documents_json)
    VALUES(?,?,?,?,?,?,?,?,?, 'REVIEW', datetime('now','localtime'), ?, 'Application', ?,?,?,?,?,?,?,?)`,
    appNo, b.student_name, b.gender || "M", b.dob || null, b.grade_applied_id, b.guardian_name, b.phone || null, b.email || null,
    b.source || "Manual entry", b.notes || "Submitted via Manual Admission Entry wizard",
    b.father_name || null, b.mother_name || null, b.address || null, b.city || null,
    b.nationality || "Indian", b.previous_school || null, b.second_language || "Kannada",
    JSON.stringify(b.documents || {}));
  const id = Number(r.lastInsertRowid);
  run("INSERT INTO admission_stage_history(admission_id,from_stage,to_stage,actor,reason,correlation_id,created_at) VALUES(?, 'Enquiry', 'Application', ?, 'Manual admission entry', ?, datetime('now','localtime'))",
    id, user(req), `corr-${id}-manual`);
  logActivity(user(req), "MANUAL_ADMISSION_CREATED", "admissions", `${appNo} — ${b.student_name}`);
  res.json({ id, application_no: appNo });
});

extrasRouter.get("/adm/kg-visits", (req, res) => {
  res.json({ rows: q("SELECT * FROM kg_visits ORDER BY visit_date DESC") });
});

extrasRouter.post("/adm/kg-visits", (req, res) => {
  const { family_name, phone, child_name, child_dob, visit_date, slot, guardian_attending, notes } = req.body;
  const r = run(`INSERT INTO kg_visits(family_name,phone,email,child_name,child_dob,visit_date,slot,status,guardian_attending,notes,created_at)
    VALUES(?,?,NULL,?,?,?,?, 'scheduled', ?,?, datetime('now','localtime'))`,
    family_name, phone || null, child_name, child_dob || null, visit_date, slot || "09:00 AM", guardian_attending || "Parent", notes || null);
  logActivity(user(req), "KG_VISIT_SCHEDULED", "admissions", `${family_name} — ${visit_date}`);
  res.json({ id: Number(r.lastInsertRowid) });
});

extrasRouter.get("/adm/followups", (req, res) => {
  const rows = q(`SELECT a.id, a.application_no, a.student_name, a.phone, a.email, a.source,
    COALESCE(a.stage,'Application') stage, a.status, a.applied_at, a.follow_up_due,
    CASE WHEN a.follow_up_due < date('now') THEN 'overdue' WHEN a.follow_up_due <= date('now','+2 days') THEN 'due-soon' ELSE 'scheduled' END due_state,
    g.name AS grade_applied
    FROM admissions a LEFT JOIN grades g ON a.grade_applied_id=g.id
    WHERE a.status IN ('NEW','REVIEW') ORDER BY a.follow_up_due`);
  res.json({ rows });
});

/* ================= STUDENTS DEEP ================= */
extrasRouter.get("/stu/directory-stats", (req, res) => {
  const s = q1(`SELECT COUNT(*) total,
    SUM(CASE WHEN status='ACTIVE' THEN 1 ELSE 0 END) active,
    SUM(CASE WHEN admission_date >= date('now','-90 days') THEN 1 ELSE 0 END) new_students,
    SUM(CASE WHEN status='ALUMNI' THEN 1 ELSE 0 END) transferred_out FROM students`);
  res.json(s);
});

extrasRouter.get("/stu/portfolio", (req, res) => {
  const rows = q(`SELECT pp.*, s.full_name, s.admission_no, g.name AS grade, sec.name AS section
    FROM portfolio_projects pp JOIN students s ON pp.student_id=s.id
    LEFT JOIN sections sec ON s.section_id=sec.id LEFT JOIN grades g ON sec.grade_id=g.id
    ORDER BY pp.exhibition_date DESC LIMIT 60`);
  res.json({ rows });
});

extrasRouter.get("/stu/parent-accounts", (req, res) => {
  const { page = 1, limit = 12, search = "" } = req.query;
  const where = search ? `AND (pa.guardian_name LIKE '%${search}%' OR pa.email LIKE '%${search}%')` : "";
  const rows = q(`SELECT pa.id, pa.guardian_name, pa.relation, pa.email, pa.phone, pa.status, pa.last_login,
    (SELECT COUNT(*) FROM parent_children pc WHERE pc.parent_account_id=pa.id) children,
    (SELECT GROUP_CONCAT(s.full_name, ', ') FROM parent_children pc JOIN students s ON pc.student_id=s.id WHERE pc.parent_account_id=pa.id) children_names
    FROM parent_accounts pa WHERE 1=1 ${where} ORDER BY pa.guardian_name LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM parent_accounts pa WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

extrasRouter.get("/stu/family-inbox", (req, res) => {
  const rows = q(`SELECT fi.*, pa.guardian_name, pa.email
    FROM family_inbox fi JOIN parent_accounts pa ON fi.parent_account_id=pa.id
    ORDER BY fi.last_message_at DESC LIMIT 40`);
  res.json({ rows: rows.map((r) => ({ ...r, messages: JSON.parse(r.messages_json || "[]") })) });
});

extrasRouter.get("/stu/grievances", (req, res) => {
  const rows = q(`SELECT gv.*, s.full_name AS student FROM grievances gv
    LEFT JOIN students s ON gv.student_id=s.id ORDER BY gv.created_at DESC`);
  res.json({ rows });
});

extrasRouter.post("/stu/grievances/:id/resolve", (req, res) => {
  run("UPDATE grievances SET status='resolved', resolved_at=datetime('now','localtime') WHERE id=?", req.params.id);
  logActivity(user(req), "GRIEVANCE_RESOLVED", "students", `Ticket #${req.params.id}`);
  res.json({ ok: true });
});

extrasRouter.get("/stu/:id/discipline", (req, res) => {
  const rows = q(`SELECT di.*, t.full_name AS reported_by_name FROM discipline_incidents di
    LEFT JOIN teachers t ON di.reported_by=t.id WHERE di.student_id=? ORDER BY di.incident_date DESC`, req.params.id);
  res.json({ rows });
});

extrasRouter.post("/stu/:id/discipline", (req, res) => {
  const { incident_date, category, severity, description, action_taken } = req.body;
  const r = run(`INSERT INTO discipline_incidents(student_id,incident_date,category,severity,description,action_taken,reported_by,status)
    VALUES(?,?,?,?,?,?,?, 'open')`, req.params.id, incident_date, category, severity, description, action_taken, req.user.teacher_id || null);
  logActivity(user(req), "DISCIPLINE_INCIDENT_RECORDED", "students", `Student #${req.params.id} — ${category}`);
  res.json({ id: Number(r.lastInsertRowid) });
});

extrasRouter.get("/stu/:id/payment-plans", (req, res) => {
  const rows = q("SELECT * FROM payment_plans WHERE student_id=?", req.params.id);
  res.json({ rows: rows.map((r) => ({ ...r, installments: JSON.parse(r.installments_json || "[]") })) });
});

extrasRouter.post("/stu/:id/payment-plans", (req, res) => {
  const s = q1(`SELECT COALESCE(SUM(amount-paid_amount),0) due FROM invoices WHERE student_id=?`, req.params.id);
  const due = s.due || 0;
  if (due <= 0) return res.status(400).json({ error: "No outstanding dues for this student" });
  const n = req.body.installments || 4;
  const each = Math.round(due / n);
  const insts = [...Array(n)].map((_, k) => ({
    no: k + 1, amount: each,
    due: new Date(Date.now() + 30 * (k + 1) * 86400000).toISOString().slice(0, 10), status: "upcoming",
  }));
  const r = run(`INSERT INTO payment_plans(student_id,total_due,installments_json,start_date,status,approved_by,created_at)
    VALUES(?,?,?,?, 'active', 'Accounts Officer', datetime('now','localtime'))`,
    req.params.id, due, JSON.stringify(insts), new Date().toISOString().slice(0, 10));
  logActivity(user(req), "PAYMENT_PLAN_CREATED", "students", `Student #${req.params.id} — ${n} instalments of ${INR(each)}`);
  res.json({ id: Number(r.lastInsertRowid), total_due: due, installments: insts });
});

extrasRouter.post("/stu/:id/promote", (req, res) => {
  const s = q1(`SELECT s.*, sec.grade_id, g.level FROM students s
    JOIN sections sec ON s.section_id=sec.id JOIN grades g ON sec.grade_id=g.id WHERE s.id=?`, req.params.id);
  if (!s) return res.status(404).json({ error: "Student not found" });
  if (s.level >= 12) return res.status(400).json({ error: "Student is in Grade 12 — use graduation/alumni flow" });
  const next = q1(`SELECT sec.id FROM sections sec JOIN grades g ON sec.grade_id=g.id
    WHERE g.level=? LIMIT 1`, s.level + 1);
  if (!next) return res.status(400).json({ error: `No section found for Grade ${s.level + 1}` });
  run("UPDATE students SET section_id=? WHERE id=?", next.id, req.params.id);
  logActivity(user(req), "STUDENT_PROMOTED", "students", `${s.full_name}: Grade ${s.level} → Grade ${s.level + 1}`);
  res.json({ ok: true, from: `Grade ${s.level}`, to: `Grade ${s.level + 1}` });
});

extrasRouter.get("/stu/:id/transfer-certificate", (req, res) => {
  const s = q1(`SELECT s.*, sec.name AS section, g.name AS grade, g.level,
    (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id=s.id AND ar.status='PRESENT') days_present,
    (SELECT COUNT(*) FROM attendance_records ar WHERE ar.student_id=s.id) days_total
    FROM students s LEFT JOIN sections sec ON s.section_id=sec.id LEFT JOIN grades g ON sec.grade_id=g.id WHERE s.id=?`, req.params.id);
  if (!s) return res.status(404).json({ error: "Student not found" });
  const dues = q1("SELECT COALESCE(SUM(amount-paid_amount),0) v FROM invoices WHERE student_id=?", req.params.id).v;
  const tc = {
    student: s,
    tc_no: `TC/2026-27/${String(1000 + s.id)}`,
    issued_on: new Date().toISOString().slice(0, 10),
    days_present: s.days_present, days_total: s.days_total,
    fee_dues: dues,
    conduct: "Good",
    reason_for_leaving: s.exit_status === "ALUMNI" ? "Completed studies" : "On parent's request",
    eligible: dues <= 0,
  };
  res.json(tc);
});

/* ================= ACADEMICS EXTRAS ================= */
extrasRouter.get("/acad/subjects", (req, res) => {
  const rows = q(`SELECT sub.id, sub.name, sub.code, sub.type,
    COUNT(DISTINCT cs.section_id) sections, COUNT(DISTINCT cs.teacher_id) teachers
    FROM subjects sub LEFT JOIN class_subjects cs ON cs.subject_id=sub.id
    GROUP BY sub.id ORDER BY sub.name`);
  res.json({ rows });
});

extrasRouter.get("/acad/subjects/:id", (req, res) => {
  const s = q1("SELECT * FROM subjects WHERE id=?", req.params.id);
  if (!s) return res.status(404).json({ error: "Subject not found" });
  const sections = q(`SELECT cs.section_id, sec.name AS section, g.name AS grade, t.full_name AS teacher
    FROM class_subjects cs JOIN sections sec ON cs.section_id=sec.id JOIN grades g ON sec.grade_id=g.id
    LEFT JOIN teachers t ON cs.teacher_id=t.id WHERE cs.subject_id=?`, req.params.id);
  const coverage = q(`SELECT AVG(CASE WHEN sn.status='completed' THEN 100.0 ELSE 0 END) pct
    FROM syllabus_nodes sn JOIN syllabus_plans sp ON sn.plan_id=sp.id
    JOIN class_subjects cs ON sp.grade_id = (SELECT grade_id FROM sections WHERE id=cs.section_id) AND cs.subject_id=?`, req.params.id);
  res.json({ subject: s, sections, coverage_pct: coverage[0]?.pct || null });
});

extrasRouter.get("/acad/learning-path", (req, res) => {
  const { grade = "" } = req.query;
  const where = grade ? `AND g.name='${grade}'` : "";
  const rows = q(`SELECT g.name AS grade, sub.name AS subject, sp.term, sp.status AS plan_status,
    sn.node_type, sn.title AS node, sn.learning_outcomes, sn.planned_periods, sn.sequence_no,
    (SELECT COUNT(*) FROM coverage_logs cl WHERE cl.node_id=sn.id) coverage_entries
    FROM syllabus_nodes sn
    JOIN syllabus_plans sp ON sn.plan_id=sp.id
    JOIN grades g ON sp.grade_id=g.id
    JOIN subjects sub ON sp.subject_id=sub.id
    WHERE 1=1 ${where}
    ORDER BY g.level, sub.name, sn.sequence_no LIMIT 120`);
  const grades = q("SELECT DISTINCT g.name FROM syllabus_plans sp JOIN grades g ON sp.grade_id=g.id ORDER BY g.level");
  res.json({ rows, grades });
});

extrasRouter.get("/acad/unit-tests", (req, res) => {
  const { page = 1, limit = 15 } = req.query;
  const rows = q(`SELECT ut.id, ut.test_no, ut.test_date, ut.max_marks, ut.topic, ut.status,
    sub.name AS subject, sec.name AS section, g.name AS grade,
    (SELECT COUNT(*) FROM unit_test_marks m WHERE m.test_id=ut.id) entries,
    ROUND((SELECT AVG(m.marks) FROM unit_test_marks m WHERE m.test_id=ut.id),1) avg_marks
    FROM unit_tests ut JOIN subjects sub ON ut.subject_id=sub.id
    JOIN sections sec ON ut.section_id=sec.id JOIN grades g ON sec.grade_id=g.id
    ORDER BY ut.test_date DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1("SELECT COUNT(*) n FROM unit_tests").n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

extrasRouter.get("/acad/homework", (req, res) => {
  const { page = 1, limit = 12 } = req.query;
  const rows = q(`SELECT h.*, t.full_name AS teacher, sub.name AS subject, sec.name AS section, g.name AS grade,
    (SELECT COUNT(*) FROM homework_submissions hs WHERE hs.homework_id=h.id AND hs.status IN ('submitted','late')) submitted,
    (SELECT COUNT(*) FROM students s WHERE s.section_id=h.section_id AND s.status='ACTIVE') total
    FROM homework h LEFT JOIN teachers t ON h.teacher_id=t.id
    JOIN subjects sub ON h.subject_id=sub.id JOIN sections sec ON h.section_id=sec.id
    JOIN grades g ON sec.grade_id=g.id
    ORDER BY h.assigned_date DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1("SELECT COUNT(*) n FROM homework").n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

/* ================= FEE DEEP ================= */
extrasRouter.get("/fee/overview", (req, res) => {
  const k = q1(`SELECT COALESCE(SUM(amount),0) billed, COALESCE(SUM(paid_amount),0) collected,
    COALESCE(SUM(amount-paid_amount),0) outstanding FROM invoices`);
  const overdue = q1(`SELECT COUNT(*) n, COALESCE(SUM(amount-paid_amount),0) amount FROM invoices
    WHERE status='OVERDUE'`).n;
  const defaulters = q1(`SELECT COUNT(DISTINCT student_id) n FROM invoices WHERE amount-paid_amount > 0`).n;
  const rate = k.billed ? Math.round((k.collected / k.billed) * 1000) / 10 : 0;
  res.json({ ...k, overdue_count: overdue, defaulters, collection_rate: rate });
});

extrasRouter.get("/fee/collections", (req, res) => {
  const { page = 1, limit = 15, search = "" } = req.query;
  const where = search ? `AND (s.full_name LIKE '%${search}%' OR i.invoice_no LIKE '%${search}%')` : "";
  const rows = q(`SELECT p.id, p.receipt_no, p.amount, p.method, p.paid_at, s.full_name, s.admission_no,
    i.invoice_no, i.term, g.name AS grade, sec.name AS section
    FROM payments p JOIN invoices i ON p.invoice_id=i.id JOIN students s ON i.student_id=s.id
    LEFT JOIN sections sec ON s.section_id=sec.id LEFT JOIN grades g ON sec.grade_id=g.id
    WHERE 1=1 ${where} ORDER BY p.paid_at DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM payments p JOIN invoices i ON p.invoice_id=i.id
    JOIN students s ON i.student_id=s.id WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

extrasRouter.get("/fee/defaulters", (req, res) => {
  const { page = 1, limit = 15 } = req.query;
  const rows = q(`SELECT s.id AS student_id, s.full_name, s.admission_no, g.name AS grade, sec.name AS section,
    s.guardian_name, s.guardian_phone,
    COUNT(i.id) invoices, SUM(i.amount - i.paid_amount) outstanding,
    MIN(i.due_date) oldest_due,
    (SELECT COUNT(*) FROM fee_reminders fr JOIN invoices i2 ON fr.invoice_id=i2.id WHERE i2.student_id=s.id) reminders_sent
    FROM invoices i JOIN students s ON i.student_id=s.id
    LEFT JOIN sections sec ON s.section_id=sec.id LEFT JOIN grades g ON sec.grade_id=g.id
    WHERE i.amount > i.paid_amount
    GROUP BY s.id ORDER BY outstanding DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(DISTINCT student_id) n FROM invoices WHERE amount > paid_amount`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

extrasRouter.get("/fee/reminders", (req, res) => {
  const rows = q(`SELECT fr.id, fr.channel, fr.status, fr.sent_at, fr.response,
    i.invoice_no, s.full_name, g.name AS grade
    FROM fee_reminders fr JOIN invoices i ON fr.invoice_id=i.id JOIN students s ON i.student_id=s.id
    LEFT JOIN sections sec ON s.section_id=sec.id LEFT JOIN grades g ON sec.grade_id=g.id
    ORDER BY fr.sent_at DESC LIMIT 60`);
  const summary = q1(`SELECT COUNT(*) total, SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) sent,
    SUM(CASE WHEN status='queued' THEN 1 ELSE 0 END) queued FROM fee_reminders`);
  res.json({ rows, summary });
});

extrasRouter.get("/fee/proposals", (req, res) => {
  const rows = q(`SELECT fp.*, s.full_name, s.admission_no, g.name AS grade, sec.name AS section
    FROM fee_proposals fp JOIN students s ON fp.student_id=s.id
    LEFT JOIN sections sec ON s.section_id=sec.id LEFT JOIN grades g ON sec.grade_id=g.id
    ORDER BY fp.created_at DESC`);
  res.json({ rows });
});

extrasRouter.post("/fee/proposals/:id/decision", (req, res) => {
  const { decision } = req.body;
  run("UPDATE fee_proposals SET status=?, decided_at=datetime('now','localtime'), decided_by=? WHERE id=?",
    decision, user(req), req.params.id);
  logActivity(user(req), "FEE_PROPOSAL_" + decision.toUpperCase(), "finance", `Proposal #${req.params.id}`);
  res.json({ ok: true });
});

extrasRouter.get("/fee/structure", (req, res) => {
  const rows = q(`SELECT fs.*, g.name AS grade,
    (SELECT COUNT(*) FROM students s JOIN sections sec ON s.section_id=sec.id WHERE sec.grade_id=fs.grade_id) students
    FROM fee_structures fs JOIN grades g ON fs.grade_id=g.id ORDER BY g.level`);
  res.json({ rows });
});

extrasRouter.get("/fee/reports", (req, res) => {
  const byGrade = q(`SELECT g.name AS grade, SUM(i.amount) billed, SUM(i.paid_amount) collected,
    SUM(i.amount-i.paid_amount) outstanding, COUNT(DISTINCT i.student_id) students
    FROM invoices i JOIN students s ON i.student_id=s.id
    JOIN sections sec ON s.section_id=sec.id JOIN grades g ON sec.grade_id=g.id
    GROUP BY g.id ORDER BY g.level`);
  const byMethod = q("SELECT method, COUNT(*) n, SUM(amount) amount FROM payments GROUP BY method ORDER BY amount DESC");
  const monthly = q(`SELECT strftime('%Y-%m', paid_at) m, SUM(amount) collected FROM payments GROUP BY m ORDER BY m`);
  res.json({ byGrade, byMethod, monthly });
});

/* ================= REPORT CARD VAULT ================= */
extrasRouter.get("/vault/overview", (req, res) => {
  const published = q1(`SELECT COUNT(*) n FROM report_card_publish`).n;
  const templates = q1(`SELECT COUNT(*) n FROM report_templates`).n;
  const certificates = q1(`SELECT COUNT(*) n FROM transcript_issues WHERE status IN ('Issued','Attested')`).n;
  const thisTerm = q1(`SELECT COUNT(*) n FROM report_card_publish WHERE published_at >= date('now','-90 days')`).n;
  res.json({ published, templates, certificates, thisTerm });
});

extrasRouter.get("/vault/report-cards", (req, res) => {
  const { page = 1, limit = 15, search = "" } = req.query;
  const where = search ? `AND (s.full_name LIKE '%${search}%' OR s.admission_no LIKE '%${search}%')` : "";
  const rows = q(`SELECT rp.id, rp.student_id, s.full_name, s.admission_no, g.name AS grade, sec.name AS section,
    e.name AS exam, rp.status, rp.published_at, rp.published_by
    FROM report_card_publish rp
    JOIN students s ON rp.student_id=s.id
    LEFT JOIN sections sec ON s.section_id=sec.id LEFT JOIN grades g ON sec.grade_id=g.id
    LEFT JOIN exams e ON rp.exam_id=e.id
    WHERE 1=1 ${where} ORDER BY rp.published_at DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM report_card_publish rp JOIN students s ON rp.student_id=s.id WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});
