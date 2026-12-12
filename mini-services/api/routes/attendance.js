// Attendance routes — registers, roster, submit, review
// Edition 6 note: the queries now match the ACTUAL schema (attendance_sessions:
// id, section_id, date, period, marked_by, status, submitted_at; attendance_records:
// id, session_id, student_id, status, remark). Counts are derived from the records
// (the sessions table carries no count columns). This module is the connector target
// for the Command Centre's mark_attendance command (kit connector attendance.register).
import { Router } from "express";
import { q, q1, run, paginate, logActivity } from "../lib/db.js";

const r = Router();

// per-session counts derived from attendance_records (case-insensitive status match)
const COUNTS_SQL = `COUNT(ar.id) AS total,
  SUM(CASE WHEN LOWER(ar.status)='present' THEN 1 ELSE 0 END) AS present,
  SUM(CASE WHEN LOWER(ar.status)='absent' THEN 1 ELSE 0 END) AS absent,
  SUM(CASE WHEN LOWER(ar.status)='late' THEN 1 ELSE 0 END) AS late`;

// list registers (sessions)
r.get("/sessions", (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 15);
  const { date, section_id, status, q: search } = req.query;
  let where = " WHERE 1=1";
  const params = [];
  if (date) { where += " AND asess.date=?"; params.push(date); }
  if (section_id) { where += " AND asess.section_id=?"; params.push(section_id); }
  if (status) { where += " AND asess.status=?"; params.push(status); }
  if (search) {
    where += " AND (t.full_name LIKE ? OR g.name LIKE ? OR s.name LIKE ?)";
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  const total = q1(`SELECT COUNT(*) AS n FROM attendance_sessions asess
    JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN teachers t ON t.id=asess.marked_by${where}`, ...params).n;
  const rows = q(`SELECT asess.id, asess.section_id, asess.date AS session_date, asess.period, asess.status, asess.submitted_at,
      ${COUNTS_SQL}, s.name AS section, g.name AS grade, g.level, t.full_name AS teacher,
      NULL AS reviewer
    FROM attendance_sessions asess
    JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN teachers t ON t.id=asess.marked_by
    LEFT JOIN attendance_records ar ON ar.session_id=asess.id
    ${where} GROUP BY asess.id
    ORDER BY asess.date DESC, g.level, s.name LIMIT ? OFFSET ?`, ...params, limit, (page - 1) * limit);
  res.json(paginate(rows, total, page, limit));
});

// today's summary for operations (?date= defaults to the real current date)
r.get("/today", (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const submitted = q(`SELECT asess.id, asess.status, ${COUNTS_SQL},
      asess.submitted_at, s.name AS section, g.name AS grade, g.level, t.full_name AS teacher
    FROM attendance_sessions asess
    JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN teachers t ON t.id=asess.marked_by
    LEFT JOIN attendance_records ar ON ar.session_id=asess.id
    WHERE asess.date=? GROUP BY asess.id
    ORDER BY asess.submitted_at DESC`, date);
  const all = q(`SELECT s.id, s.name AS section, g.name AS grade, g.level FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.level, s.name`);
  const pendingSections = all.filter((s) => !submitted.some((x) => x.grade === s.grade && x.section === s.section));
  const counts = {
    submitted: submitted.length,
    approved: submitted.filter((s) => s.status === "APPROVED").length,
    pendingReview: submitted.filter((s) => s.status === "SUBMITTED").length,
    notSubmitted: pendingSections.length,
  };
  res.json({ date, submitted, pendingSections, counts });
});

// roster for a section+date (students with existing attendance if any)
r.get("/roster", (req, res) => {
  const { section_id, date } = req.query;
  if (!section_id || !date) return res.status(400).json({ error: "section_id and date required" });
  const section = q1(`SELECT s.*, g.name AS grade, g.level, t.full_name AS class_teacher
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN teachers t ON t.id=s.class_teacher_id WHERE s.id=?`, section_id);
  if (!section) return res.status(404).json({ error: "Section not found" });
  const students = q(`SELECT st.id, st.roll_no, st.first_name||' '||COALESCE(st.last_name,'') AS full_name,
      st.gender, st.house_id, st.photo,
      COALESCE(ar.status, NULL) AS attendance_status
    FROM students st
    LEFT JOIN attendance_sessions asess ON asess.section_id=st.section_id AND asess.date=? AND asess.period=0
    LEFT JOIN attendance_records ar ON ar.session_id=asess.id AND ar.student_id=st.id
    WHERE st.section_id=? ORDER BY st.roll_no`, date, section_id);
  const session = q1(`SELECT asess.*, t.full_name AS teacher FROM attendance_sessions asess
    LEFT JOIN teachers t ON t.id=asess.marked_by WHERE asess.section_id=? AND asess.date=? AND asess.period=0`, section_id, date);
  res.json({ section, students, session });
});

// submit / upsert a register
r.post("/submit", (req, res) => {
  const { section_id, date, records, remarks } = req.body || {};
  if (!section_id || !date || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: "section_id, date and records[] required" });
  }
  const exists = q1("SELECT id FROM attendance_sessions WHERE section_id=? AND date=? AND period=0", section_id, date);
  const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
  const norm = { present: "PRESENT", absent: "ABSENT", late: "LATE", excused: "EXCUSED" };
  const valid = records.filter((x) => x.student_id && Object.values(norm).includes(String(x.status || "").toUpperCase()));
  for (const x of valid) counts[norm[String(x.status).toLowerCase()]] += 1;
  if (!valid.length) return res.status(400).json({ error: "records[] must carry student_id and a status (PRESENT/ABSENT/LATE/EXCUSED)" });
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  let sessionId;
  if (exists) {
    sessionId = exists.id;
    run(`UPDATE attendance_sessions SET marked_by=?, submitted_at=?, status='SUBMITTED', period=0 WHERE id=?`,
      req.user.teacher_id || null, now, sessionId);
    run("DELETE FROM attendance_records WHERE session_id=?", sessionId);
  } else {
    const info = run(`INSERT INTO attendance_sessions (section_id, date, period, marked_by, status, submitted_at)
      VALUES(?,?,0,?,'SUBMITTED',?)`,
      section_id, date, req.user.teacher_id || null, now);
    sessionId = Number(info.lastInsertRowid);
  }
  for (const x of valid) {
    run("INSERT INTO attendance_records (session_id, student_id, status, remark) VALUES(?,?,?,?)",
      sessionId, x.student_id, String(x.status).toUpperCase(), x.remarks || x.remark || remarks || null);
  }
  const label = q1(`SELECT g.name || '-' || s.name AS label FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, section_id).label;
  logActivity(req.user.name, "submitted attendance register", "OPERATIONS", `${label} · ${date} · ${counts.PRESENT} present / ${counts.ABSENT} absent / ${counts.LATE} late`);
  res.json({ ok: true, session_id: sessionId, counts });
});

// session detail with records
r.get("/sessions/:id", (req, res) => {
  const session = q1(`SELECT asess.id, asess.section_id, asess.date AS session_date, asess.period, asess.status, asess.submitted_at,
      ${COUNTS_SQL}, s.name AS section, g.name AS grade, g.level, t.full_name AS teacher,
      NULL AS reviewer
    FROM attendance_sessions asess
    JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN teachers t ON t.id=asess.marked_by
    LEFT JOIN attendance_records ar ON ar.session_id=asess.id
    WHERE asess.id=? GROUP BY asess.id`, req.params.id);
  if (!session) return res.status(404).json({ error: "Session not found" });
  const records = q(`SELECT ar.*, st.first_name||' '||COALESCE(st.last_name,'') AS full_name, st.roll_no, st.admission_no, st.photo
    FROM attendance_records ar JOIN students st ON st.id=ar.student_id
    WHERE ar.session_id=? ORDER BY st.roll_no`, req.params.id);
  res.json({ session, records });
});

// review (approve/reject)
r.post("/sessions/:id/review", (req, res) => {
  const { action } = req.body || {};
  if (!["APPROVED", "REJECTED"].includes(action)) return res.status(400).json({ error: "action must be APPROVED or REJECTED" });
  const session = q1(`SELECT asess.*, s.name AS section, g.name AS grade FROM attendance_sessions asess
    JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id WHERE asess.id=?`, req.params.id);
  if (!session) return res.status(404).json({ error: "Session not found" });
  run("UPDATE attendance_sessions SET status=? WHERE id=?", action, req.params.id);
  logActivity(req.user.name, action === "APPROVED" ? "approved attendance register" : "rejected attendance register",
    "OPERATIONS", `${session.grade}-${session.section} · ${session.date}`);
  res.json({ ok: true });
});

// attendance summary for a section over date range (for charts)
r.get("/summary", (req, res) => {
  const { section_id, from, to } = req.query;
  let where = " WHERE 1=1";
  const params = [];
  if (section_id) { where += " AND asess.section_id=?"; params.push(section_id); }
  if (from) { where += " AND asess.date>=?"; params.push(from); }
  if (to) { where += " AND asess.date<=?"; params.push(to); }
  const rows = q(`SELECT asess.date AS session_date,
      ROUND(SUM(CASE WHEN LOWER(ar.status)='present' THEN 1 ELSE 0 END)*100.0/COUNT(ar.id),1) AS pct,
      SUM(CASE WHEN LOWER(ar.status)='present' THEN 1 ELSE 0 END) AS present,
      SUM(CASE WHEN LOWER(ar.status)='absent' THEN 1 ELSE 0 END) AS absent,
      SUM(CASE WHEN LOWER(ar.status)='late' THEN 1 ELSE 0 END) AS late,
      COUNT(ar.id) AS total
    FROM attendance_sessions asess
    LEFT JOIN attendance_records ar ON ar.session_id=asess.id
    ${where} GROUP BY asess.id ORDER BY asess.date`, ...params);
  res.json({ rows });
});

export default r;
