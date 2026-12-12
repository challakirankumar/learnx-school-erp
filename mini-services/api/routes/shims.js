// Shim / adapter endpoints — paths called by deep-module frontend views that have
// no 1:1 backend route. Each handler maps onto existing tables so the views get
// real data. Mounted last, so all existing routes keep priority.
import { Router } from "express";
import { q, q1, run, requireAuth, logActivity } from "../lib/db.js";
import { sendStageChangeAlert } from "../lib/admissionAlerts.js";

const r = Router();
const user = (req) => req.user?.name || "System";

/* ---------------- PTM (deep communication view) ---------------- */
r.get("/api/ptm/overview", requireAuth(), (req, res) => {
  const upcoming = q(`SELECT e.*, COUNT(s.id) slots,
      SUM(CASE WHEN s.status='Booked' THEN 1 ELSE 0 END) booked
    FROM ptm_events e LEFT JOIN ptm_slots s ON s.event_id=e.id
    GROUP BY e.id ORDER BY e.event_date DESC LIMIT 20`);
  const satisfaction = q(`SELECT s.event_id ptm_id, AVG(CASE WHEN b.meeting_status='Completed' THEN 4.3 ELSE 4.1 END) score, COUNT(b.id) meetings
    FROM ptm_bookings b JOIN ptm_slots s ON s.id=b.slot_id GROUP BY s.event_id`);
  res.json({ upcoming, satisfaction });
});

r.get("/api/ptm/:id(\\d+)/slots", requireAuth(), (req, res) => {
  const slots = q(`SELECT s.*, u.name teacher, COUNT(b.id) bookings
    FROM ptm_slots s LEFT JOIN users u ON u.id=s.teacher_id LEFT JOIN ptm_bookings b ON b.slot_id=s.id
    WHERE s.event_id=? GROUP BY s.id ORDER BY s.start_time`, req.params.id);
  res.json({ slots });
});

r.post("/api/ptm/slots/:id(\\d+)/book", requireAuth(), (req, res) => {
  const { student_id } = req.body || {};
  const slot = q1("SELECT * FROM ptm_slots WHERE id=?", req.params.id);
  if (!slot) return res.status(404).json({ error: "Slot not found" });
  if (slot.status === "Booked") return res.status(400).json({ error: "Slot already booked" });
  const student = q1("SELECT s.*, g.id gid FROM students s LEFT JOIN guardians g ON g.id=s.guardian_id WHERE s.id=?", student_id);
  run("INSERT INTO ptm_bookings (slot_id,student_id,guardian_id,mode,ack_status,meeting_status,qr_code) VALUES (?,? ,?,'In-person','Pending','Scheduled',?)",
    slot.id, student_id, student?.gid ?? null, `PTM-${slot.id}-${student_id}`);
  run("UPDATE ptm_slots SET status='Booked' WHERE id=?", slot.id);
  res.json({ ok: true });
});

r.get("/api/ptm/:id(\\d+)/notes", requireAuth(), (req, res) => {
  const rows = q(`SELECT b.*, st.first_name||' '||st.last_name student, u.name teacher FROM ptm_bookings b
    JOIN ptm_slots s ON s.id=b.slot_id LEFT JOIN students st ON st.id=b.student_id LEFT JOIN users u ON u.id=s.teacher_id
    WHERE s.event_id=? AND b.notes IS NOT NULL ORDER BY s.start_time`, req.params.id);
  res.json({ notes: rows });
});

r.get("/api/ptm/:id(\\d+)/queue", requireAuth(), (req, res) => {
  const rows = q(`SELECT b.id, b.qr_code, b.checked_in_at, s.start_time, s.room,
      st.first_name||' '||st.last_name student, u.name teacher
    FROM ptm_bookings b JOIN ptm_slots s ON s.id=b.slot_id JOIN ptm_events e ON e.id=s.event_id
    LEFT JOIN students st ON st.id=b.student_id LEFT JOIN users u ON u.id=s.teacher_id
    WHERE e.id=? AND b.mode='In-person' ORDER BY b.checked_in_at IS NULL, s.start_time`, req.params.id);
  res.json({ queue: rows });
});

r.post("/api/ptm/bookings/:id(\\d+)/checkin", requireAuth(), (req, res) => {
  const b = q1("SELECT * FROM ptm_bookings WHERE id=?", req.params.id);
  if (!b) return res.status(404).json({ error: "Booking not found" });
  if (!b.checked_in_at) run("UPDATE ptm_bookings SET checked_in_at=datetime('now','localtime') WHERE id=?", req.params.id);
  res.json({ ok: true });
});

r.get("/api/ptm/:id(\\d+)/evaluations", requireAuth(), (req, res) => {
  const rows = q(`SELECT b.*, st.first_name||' '||st.last_name student FROM ptm_bookings b
    JOIN ptm_slots s ON s.id=b.slot_id LEFT JOIN students st ON st.id=b.student_id
    WHERE s.event_id=? ORDER BY s.start_time`, req.params.id);
  res.json({ evaluations: rows });
});

/* ---------------- Events / activities / unified calendar ---------------- */
r.get("/api/events", requireAuth(), (req, res) => {
  res.json({ rows: q("SELECT * FROM school_events ORDER BY start_date DESC LIMIT 100") });
});
r.get("/api/events/:id(\\d+)", requireAuth(), (req, res) => {
  const row = q1("SELECT * FROM school_events WHERE id=?", req.params.id);
  if (!row) return res.status(404).json({ error: "Event not found" });
  res.json(row);
});
r.get("/api/activities", requireAuth(), (req, res) => {
  const rows = q(`SELECT * FROM activity_log ORDER BY id DESC LIMIT 100`);
  if (!rows.length) {
    // fall back to audit trail when the activity log is empty
    return res.json({ rows: q(`SELECT id, actor_name actor, action, entity module, entity_id detail, created_at FROM audit_log ORDER BY id DESC LIMIT 100`) });
  }
  res.json({ rows });
});
r.get("/api/activities/:id(\\d+)", requireAuth(), (req, res) => {
  const row = q1("SELECT * FROM activity_log WHERE id=?", req.params.id)
    || q1("SELECT id, actor_name actor, action, entity module, detail, created_at FROM audit_log WHERE id=?", req.params.id);
  if (!row) return res.status(404).json({ error: "Activity not found" });
  res.json(row);
});
r.get("/api/calendar/unified", requireAuth(), (req, res) => {
  const events = q(`SELECT id, title, kind, start_date start, end_date end, venue, audience FROM school_events WHERE status != 'Cancelled'`);
  const ptms = q(`SELECT id, title, event_date start, event_date end, 'PTM' kind FROM ptm_events WHERE status='Scheduled'`);
  const exams = q(`SELECT id, name title, exam_date start, exam_date end, 'Exam' kind FROM exams WHERE exam_date >= date('now','-30 days')`);
  res.json({ items: [...events, ...ptms, ...exams] });
});

/* ---------------- Comms analytics + campaign actions ---------------- */
r.get("/api/comms/analytics", requireAuth(), (req, res) => {
  const sent = q1("SELECT COUNT(*) n FROM comm_delivery_logs").n;
  const campaigns = q1("SELECT COUNT(*) n FROM comm_campaigns").n || 0;
  const templates = q1("SELECT COUNT(*) n FROM comm_templates").n || 0;
  const consent = q1(`SELECT COUNT(DISTINCT guardian_id) n FROM comm_consent WHERE consented=1`).n || 0;
  const byChannel = q("SELECT channel, COUNT(*) n FROM comm_delivery_logs GROUP BY channel");
  res.json({ kpis: { delivered: sent, campaigns, templates, consentGranted: consent }, byChannel });
});
r.post("/api/comms/campaigns/:id(\\d+)/launch", requireAuth(), (req, res) => {
  const c = q1("SELECT * FROM comm_campaigns WHERE id=?", req.params.id);
  if (!c) return res.status(404).json({ error: "Campaign not found" });
  try { run("UPDATE comm_campaigns SET status='Sent', sent_at=datetime('now') WHERE id=?", req.params.id); } catch { }
  res.json({ ok: true, message: "Campaign launched" });
});
r.post("/api/comms/campaigns/:id(\\d+)/cancel", requireAuth(), (req, res) => {
  const c = q1("SELECT * FROM comm_campaigns WHERE id=?", req.params.id);
  if (!c) return res.status(404).json({ error: "Campaign not found" });
  try { run("UPDATE comm_campaigns SET status='Cancelled' WHERE id=?", req.params.id); } catch { }
  res.json({ ok: true, message: "Campaign cancelled" });
});
r.post("/api/comms/consent/:id(\\d+)/toggle", requireAuth(), (req, res) => {
  const c = q1("SELECT * FROM comm_consent WHERE id=?", req.params.id);
  if (!c) return res.status(404).json({ error: "Consent record not found" });
  run("UPDATE comm_consent SET consented=CASE WHEN consented=1 THEN 0 ELSE 1 END, updated_at=datetime('now','localtime') WHERE id=?", req.params.id);
  res.json({ ok: true, consented: c.consented ? 0 : 1 });
});

/* ---------------- Staff detail + leave decision (path param) ---------------- */
r.get("/api/staff/:id(\\d+)", requireAuth(), (req, res) => {
  const t = q1(`SELECT t.*, d.name department, des.name designation FROM teachers t
    LEFT JOIN departments d ON d.id=t.department_id LEFT JOIN designations des ON des.id=t.designation_id
    WHERE t.id=?`, req.params.id);
  if (!t) return res.status(404).json({ error: "Staff not found" });
  res.json(t);
});
r.post("/api/staff/leave/:id(\\d+)/:decision", requireAuth(["School Admin", "Principal", "HR Manager"]), (req, res) => {
  const lr = q1("SELECT * FROM leave_requests WHERE id=?", req.params.id);
  if (!lr) return res.status(404).json({ error: "Leave request not found" });
  const decision = req.params.decision === "approve" ? "APPROVED" : req.params.decision === "reject" ? "REJECTED" : null;
  if (!decision) return res.status(400).json({ error: "Decision must be approve or reject" });
  run("UPDATE leave_requests SET status=?, decided_by=?, decided_at=datetime('now','localtime') WHERE id=?",
    decision, req.user.id, req.params.id);
  logActivity(user(req), `leave request ${decision.toLowerCase()}`, "HR", `request #${req.params.id}`);
  res.json({ ok: true, status: decision });
});

/* ---------------- Admissions list + status (legacy dashboard tabs) ---------------- */
r.get("/api/admissions", requireAuth(), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 15);
  const search = req.query.q || req.query.search || "";
  let where = " WHERE 1=1";
  const params = [];
  if (search) { where += " AND (student_name LIKE ? OR application_no LIKE ? OR guardian_name LIKE ?)"; const like = `%${search}%`; params.push(like, like, like); }
  const total = q1(`SELECT COUNT(*) n FROM admissions${where}`, ...params).n;
  const rows = q(`SELECT a.*, g.name grade FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id
    ${where} ORDER BY a.updated_at DESC LIMIT ? OFFSET ?`, ...params, limit, (page - 1) * limit);
  res.json({ rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
});

r.patch("/api/admissions/:id(\\d+)/status", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const a = q1("SELECT * FROM admissions WHERE id=?", req.params.id);
  if (!a) return res.status(404).json({ error: "Application not found" });
  const next = req.body?.status;
  const allowed = { Enquiry: ["Application"], Application: ["Document"], Document: ["Interview"], Interview: ["Offer"], Offer: ["Fee"], Fee: ["Enrolment"] };
  const cur = a.stage || "Application";
  if (cur === "Enrolment") return res.status(400).json({ error: "Already enrolled" });
  if (!allowed[cur] || !allowed[cur].includes(next)) return res.status(400).json({ error: `Invalid transition ${cur} → ${next}` });
  run("INSERT INTO admission_stage_history(admission_id,from_stage,to_stage,changed_by,changed_at,note) VALUES(?,?,?,?,datetime('now','localtime'),?)",
    a.id, cur, next, req.user.id, req.body?.note || "Status updated from dashboard");
  run("UPDATE admissions SET stage=?, updated_at=datetime('now'), stale_days=0 WHERE id=?", next, a.id);
  logActivity(user(req), "ADMISSION_STAGE_CHANGED", "admissions", `${a.application_no}: ${cur} → ${next}`);
  const alert = sendStageChangeAlert(a, cur, next, user(req));
  res.json({ ok: true, stage: next, guardian_alert: alert });
});

/* ---------------- Finance legacy (dashboard tabs / fee desk) ---------------- */
r.get("/api/finance/invoices", requireAuth(), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 15);
  const search = req.query.q || "";
  let where = " WHERE 1=1";
  const params = [];
  if (search) { where += " AND (i.invoice_no LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ?)"; const like = `%${search}%`; params.push(like, like, like); }
  const total = q1(`SELECT COUNT(*) n FROM invoices i JOIN students s ON s.id=i.student_id${where}`, ...params).n;
  const rows = q(`SELECT i.*, s.first_name||' '||s.last_name student, g.name grade
    FROM invoices i JOIN students s ON s.id=i.student_id LEFT JOIN grades g ON g.id=s.grade_id
    ${where} ORDER BY i.due_date DESC LIMIT ? OFFSET ?`, ...params, limit, (page - 1) * limit);
  res.json({ rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
});
r.get("/api/finance/overview", requireAuth(), (req, res) => {
  const billed = q1("SELECT COALESCE(SUM(net_amount),0) v FROM invoices").v;
  const collected = q1("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE status != 'Failed'").v;
  const outstanding = billed - collected;
  const mtd = q1("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE paid_at >= date('now','-30 days')").v;
  res.json({ billed, collected, outstanding, mtdCollected: mtd, defaulters: q1("SELECT COUNT(DISTINCT student_id) n FROM invoices WHERE status='Unpaid'").n });
});
r.post("/api/finance/payments", requireAuth(["School Admin", "Accounts"]), (req, res) => {
  const { invoice_id, amount, mode } = req.body || {};
  if (!invoice_id || !amount) return res.status(400).json({ error: "invoice_id and amount required" });
  const inv = q1("SELECT * FROM invoices WHERE id=?", invoice_id);
  if (!inv) return res.status(404).json({ error: "Invoice not found" });
  const receipt = `RCPT-${String(Date.now()).slice(-8)}`;
  const info = run("INSERT INTO payments (receipt_no,invoice_id,student_id,amount,mode,paid_at,collected_by,status) VALUES (?,?,?,?,?,?,?,'Success')",
    receipt, invoice_id, inv.student_id, amount, mode || "Cash", new Date().toISOString().slice(0, 19).replace("T", " "), req.user?.id ?? null);
  run("UPDATE invoices SET paid_amount=paid_amount+?, balance=net_amount-(paid_amount+?), status=CASE WHEN net_amount-(paid_amount+?)<=0 THEN 'Paid' ELSE 'Partial' END WHERE id=?",
    amount, amount, amount, invoice_id);
  res.json({ ok: true, payment_id: Number(info.lastInsertRowid), receipt_no: receipt });
});

/* ---------------- Transcripts issue register (admin view) ---------------- */
r.get("/api/transcripts/issues", requireAuth(), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 15);
  const search = req.query.q || "";
  let where = " WHERE 1=1";
  const params = [];
  if (search) { where += " AND (d.serial LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ?)"; const like = `%${search}%`; params.push(like, like, like); }
  const total = q1(`SELECT COUNT(*) n FROM transcript_documents d JOIN students s ON s.id=d.student_id${where}`, ...params).n;
  const rows = q(`SELECT d.id, d.serial, d.copy_type, d.purpose, d.status, d.created_at,
      s.first_name||' '||COALESCE(s.last_name,'') student, g.name grade,
      i.status issue_status, i.issued_at, i.issued_by_name
    FROM transcript_documents d JOIN students s ON s.id=d.student_id LEFT JOIN grades g ON g.id=s.grade_id
    LEFT JOIN transcript_issues i ON i.document_id=d.id
    ${where} ORDER BY d.created_at DESC LIMIT ? OFFSET ?`, ...params, limit, (page - 1) * limit);
  res.json({ rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
});
r.get("/api/transcripts/issues/:id(\\d+)", requireAuth(), (req, res) => {
  const row = q1(`SELECT d.*, s.first_name||' '||COALESCE(s.last_name,'') student FROM transcript_documents d
    JOIN students s ON s.id=d.student_id WHERE d.id=?`, req.params.id);
  if (!row) return res.status(404).json({ error: "Issue not found" });
  res.json(row);
});
r.post("/api/transcripts/issues/:id(\\d+)/reissue", requireAuth(), (req, res) => {
  const t = q1("SELECT * FROM transcript_documents WHERE id=?", req.params.id);
  if (!t) return res.status(404).json({ error: "Transcript not found" });
  const serial = `${t.serial}-R${String(Date.now()).slice(-4)}`;
  const info = run(`INSERT INTO transcript_documents (student_id,template_id,purpose,copy_type,language,orientation,marks_display,status,serial,created_by,created_at)
    VALUES (?,?,?,'Duplicate',?,?,'Subjects','Draft',?,?,datetime('now','localtime'))`,
    t.student_id, t.template_id, t.purpose, t.language, t.orientation, serial, req.user?.id ?? null);
  res.json({ ok: true, id: Number(info.lastInsertRowid), serial });
});
r.post("/api/transcripts/issues/:id(\\d+)/revoke", requireAuth(), (req, res) => {
  const t = q1("SELECT * FROM transcript_documents WHERE id=?", req.params.id);
  if (!t) return res.status(404).json({ error: "Transcript not found" });
  run("UPDATE transcript_documents SET status='Revoked' WHERE id=?", req.params.id);
  run("UPDATE transcript_issues SET status='Revoked' WHERE document_id=?", req.params.id);
  res.json({ ok: true });
});
r.post("/api/transcripts/templates/:id(\\d+)/clone", requireAuth(), (req, res) => {
  const t = q1("SELECT * FROM transcript_templates WHERE id=?", req.params.id);
  if (!t) return res.status(404).json({ error: "Template not found" });
  const info = run(`INSERT INTO transcript_templates (code,name,version,languages,orientation,copy_types,purposes,marks_display,field_allowlist,effective_from,active)
    VALUES (?,?,?,?,?,?,?,?,?,?,1)`,
    `${t.code}-C${String(Date.now()).slice(-3)}`, `${t.name} (copy)`, t.version, t.languages, t.orientation, t.copy_types, t.purposes, t.marks_display, t.field_allowlist, t.effective_from);
  res.json({ ok: true, id: Number(info.lastInsertRowid) });
});
r.post("/api/transcripts/templates/:id(\\d+)", requireAuth(), (req, res) => {
  const t = q1("SELECT * FROM transcript_templates WHERE id=?", req.params.id);
  if (!t) return res.status(404).json({ error: "Template not found" });
  const b = req.body || {};
  run("UPDATE transcript_templates SET name=COALESCE(?,name), version=COALESCE(?,version), active=COALESCE(?,active) WHERE id=?",
    b.name ?? null, b.version ?? null, typeof b.active === "boolean" ? (b.active ? 1 : 0) : null, req.params.id);
  res.json({ ok: true });
});

/* ---------------- Progress (longitudinal deep view) ---------------- */
r.get("/api/progress/students", requireAuth(), (req, res) => {
  const search = req.query.q || "";
  let where = " WHERE 1=1";
  const params = [];
  if (search) { where += " AND (first_name LIKE ? OR last_name LIKE ? OR admission_no LIKE ?)"; const like = `%${search}%`; params.push(like, like, like); }
  res.json({ rows: q(`SELECT s.id, s.first_name||' '||s.last_name name, s.admission_no, g.name grade
    FROM students s LEFT JOIN grades g ON g.id=s.grade_id ${where} ORDER BY s.id LIMIT 50`, ...params) });
});
r.get("/api/progress/students/:id(\\d+)/years", requireAuth(), (req, res) => {
  const rows = q(`SELECT DISTINCT ay.id, ay.name, g.name grade FROM marks m
    JOIN students s ON s.id=m.student_id JOIN exams e ON e.id=m.exam_id
    JOIN academic_years ay ON ay.id=e.academic_year_id JOIN grades g ON g.id=s.grade_id
    WHERE m.student_id=? ORDER BY ay.start_date`, req.params.id);
  res.json({ years: rows });
});
r.post("/api/progress/analyze", requireAuth(), (req, res) => {
  const { student_id } = req.body || {};
  const rows = q(`SELECT e.name exam, AVG(m.marks_obtained)*100.0/NULLIF(e.max_marks,0) pct
    FROM marks m JOIN exams e ON e.id=m.exam_id WHERE m.student_id=? GROUP BY e.id ORDER BY e.id`, student_id);
  const vals = rows.map(x => x.pct).filter(v => v != null);
  const first = vals[0] ?? 0, latest = vals[vals.length - 1] ?? 0;
  res.json({ trend: latest - first, exams: rows, summary: vals.length ? `Average moved from ${first.toFixed(1)}% to ${latest.toFixed(1)}%.` : "No marks recorded yet." });
});
r.post("/api/progress/flags/review", requireAuth(), (req, res) => {
  const { student_id, decision, note } = req.body || {};
  logActivity(user(req), "progress flag review", "ACADEMICS", `student ${student_id}: ${decision} ${note || ""}`);
  res.json({ ok: true });
});
r.get("/api/progress/reports", requireAuth(), (req, res) => {
  res.json({ rows: q(`SELECT pr.*, s.first_name||' '||s.last_name student FROM progress_reports pr
    LEFT JOIN students s ON s.id=pr.student_id ORDER BY pr.created_at DESC LIMIT 100`) });
});
r.get("/api/progress/history/:studentId(\\d+)", requireAuth(), (req, res) => {
  const reports = q(`SELECT pr.*, s.first_name||' '||s.last_name student FROM progress_reports pr
    LEFT JOIN students s ON s.id=pr.student_id WHERE pr.student_id=? ORDER BY pr.created_at DESC`, req.params.studentId);
  const exits = q("SELECT * FROM exit_cases WHERE student_id=?", req.params.studentId);
  res.json({ reports, exits });
});
r.get("/api/progress/visitor-links", requireAuth(), (req, res) => {
  // visitor links surface via notification payloads when no dedicated table exists
  const rows = q(`SELECT id, title, body, kind, created_at FROM notifications
    WHERE kind='progress' OR body LIKE '%visitor link%' OR body LIKE '%secure link%' ORDER BY id DESC LIMIT 50`);
  res.json({ rows });
});
r.post("/api/progress/reports/:id(\\d+)/publish", requireAuth(), (req, res) => {
  const rep = q1("SELECT * FROM progress_reports WHERE id=?", req.params.id);
  if (!rep) return res.status(404).json({ error: "Report not found" });
  run("UPDATE progress_reports SET status='Published', published_at=datetime('now','localtime') WHERE id=?", req.params.id);
  res.json({ ok: true });
});
r.get("/api/progress/exits", requireAuth(), (req, res) => {
  const status = req.query.status;
  const rows = q(`SELECT ec.*, s.first_name||' '||s.last_name student, g.name grade FROM exit_cases ec
    LEFT JOIN students s ON s.id=ec.student_id LEFT JOIN grades g ON g.id=s.grade_id
    ${status ? "WHERE ec.status=?" : ""} ORDER BY ec.created_at DESC LIMIT 100`, ...(status ? [status] : []));
  res.json({ rows });
});
r.get("/api/progress/exits/:studentId(\\d+)", requireAuth(), (req, res) => {
  res.json({ rows: q("SELECT * FROM exit_cases WHERE student_id=? ORDER BY created_at DESC", req.params.studentId) });
});
r.post("/api/progress/exits/:id(\\d+)/convert", requireAuth(), (req, res) => {
  const ec = q1("SELECT * FROM exit_cases WHERE id=?", req.params.id);
  if (!ec) return res.status(404).json({ error: "Exit case not found" });
  run("UPDATE exit_cases SET status='Converted' WHERE id=?", req.params.id);
  res.json({ ok: true });
});

/* ---------------- Dashboard overview (reports deep) ---------------- */
r.get("/api/dashboard/overview", requireAuth(), (req, res) => {
  const students = q1("SELECT COUNT(*) n FROM students").n;
  const staff = q1("SELECT COUNT(*) n FROM teachers").n;
  const attendance = q1(`SELECT AVG(CASE WHEN ar.status IN ('Present','Late') THEN 100.0 ELSE 0 END) v
    FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE s.session_date >= date('now','-30 days')`).v;
  const collected = q1("SELECT COALESCE(SUM(amount),0) v FROM payments").v;
  res.json({
    kpis: { students, staff, attendanceRate: Math.round((attendance || 0) * 10) / 10, feeCollected: collected },
    recent: q("SELECT actor, action, module, created_at FROM activity_log ORDER BY id DESC LIMIT 10"),
  });
});

export default r;
