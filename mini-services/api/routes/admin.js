// Administration routes — users, activity log, settings, stats
import { Router } from "express";
import { q, q1, run, logActivity } from "../lib/db.js";

const r = Router();

r.get("/users", (req, res) => {
  const rows = q(`SELECT u.id, u.name, u.email, u.role, u.teacher_id, u.avatar_color, u.created_at,
      t.full_name AS teacher_name, t.designation
    FROM users u LEFT JOIN teachers t ON t.id=u.teacher_id ORDER BY u.id`);
  res.json({ users: rows });
});

r.get("/activity", (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 25);
  const total = q1("SELECT COUNT(*) AS n FROM activity_log").n;
  const rows = q(`SELECT * FROM activity_log ORDER BY id DESC LIMIT ? OFFSET ?`, limit, (page - 1) * limit);
  res.json({ rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
});

r.get("/settings", (req, res) => {
  const rows = q("SELECT key, value FROM settings");
  const settings = {};
  for (const row of rows) settings[row.key] = row.value;
  res.json({ settings });
});

r.patch("/settings", (req, res) => {
  const b = req.body || {};
  const allowed = ["school_name", "school_tagline", "school_address", "school_phone", "school_email",
    "principal_name", "academic_year", "session_start", "session_end", "affiliation", "grade_scale", "campus"];
  const updates = Object.entries(b).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) return res.status(400).json({ error: "No valid settings to update" });
  for (const [k, v] of updates) run("UPDATE settings SET value=? WHERE key=?", String(v), k);
  logActivity(req.user.name, "updated school settings", "ADMINISTRATION", updates.map(([k]) => k).join(", "));
  res.json({ ok: true });
});

r.get("/stats", (req, res) => {
  res.json({
    stats: {
      students: q1("SELECT COUNT(*) AS n FROM students").n,
      teachers: q1("SELECT COUNT(*) AS n FROM teachers").n,
      sections: q1("SELECT COUNT(*) AS n FROM sections").n,
      subjects: q1("SELECT COUNT(*) AS n FROM subjects").n,
      attendance_records: q1("SELECT COUNT(*) AS n FROM attendance_records").n,
      marks: q1("SELECT COUNT(*) AS n FROM marks").n,
      invoices: q1("SELECT COUNT(*) AS n FROM invoices").n,
      payments: q1("SELECT COUNT(*) AS n FROM payments").n,
      admissions: q1("SELECT COUNT(*) AS n FROM admissions").n,
      timetable_slots: q1("SELECT COUNT(*) AS n FROM timetable_slots").n,
      lms_content: q1("SELECT COUNT(*) AS n FROM lms_content").n,
      activity_log: q1("SELECT COUNT(*) AS n FROM activity_log").n,
    },
  });
});

export default r;
