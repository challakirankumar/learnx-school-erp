// Marks routes — mark entry status, entry form data, save marks
import { Router } from "express";
import { q, q1, run, logActivity } from "../lib/db.js";
import { teachesPair } from "../lib/teacherScope.js";

const r = Router();

function gradeFor(pct) {
  return pct >= 91 ? "A+" : pct >= 81 ? "A" : pct >= 71 ? "B+" : pct >= 61 ? "B" : pct >= 51 ? "C" : pct >= 41 ? "D" : "E";
}

// entry board: for an exam, per section × subject entry progress
r.get("/board", (req, res) => {
  const exam_id = parseInt(req.query.exam_id) || 3;
  const exam = q1("SELECT * FROM exams WHERE id=?", exam_id);
  if (!exam) return res.status(404).json({ error: "Exam not found" });
  const sections = q(`SELECT s.id AS section_id, s.name AS section, g.name AS grade, g.level,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id) AS student_count,
      (SELECT COUNT(*) FROM class_subjects cs WHERE cs.section_id=s.id) AS subject_count,
      (SELECT full_name FROM teachers WHERE id=s.class_teacher_id) AS class_teacher
    FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.level, s.name`);
  const rows = [];
  for (const sec of sections) {
    const subjects = q(`SELECT cs.subject_id, sub.name AS subject, sub.max_marks, t.full_name AS teacher,
        (SELECT COUNT(*) FROM marks m WHERE m.exam_id=? AND m.subject_id=cs.subject_id
          AND m.student_id IN (SELECT id FROM students WHERE section_id=cs.section_id)) AS entered
      FROM class_subjects cs JOIN subjects sub ON sub.id=cs.subject_id
      LEFT JOIN teachers t ON t.id=cs.teacher_id WHERE cs.section_id=? ORDER BY sub.id`, exam_id, sec.section_id);
    const total = subjects.reduce((a, x) => a + sec.student_count, 0);
    const entered = subjects.reduce((a, x) => a + x.entered, 0);
    rows.push({ ...sec, subjects, entered, total, complete: subjects.length > 0 && subjects.every((x) => x.entered >= sec.student_count) });
  }
  res.json({ exam, sections: rows });
});

// entry sheet: roster + existing marks
r.get("/entry", (req, res) => {
  const { exam_id, section_id, subject_id } = req.query;
  if (!exam_id || !section_id || !subject_id) return res.status(400).json({ error: "exam_id, section_id, subject_id required" });
  if (!teachesPair(req.user, section_id, subject_id)) return res.status(403).json({ ok: false, error: "You can enter marks only for the classes and subjects you teach.", code: 403 });
  const exam = q1("SELECT * FROM exams WHERE id=?", exam_id);
  const subject = q1("SELECT * FROM subjects WHERE id=?", subject_id);
  const section = q1(`SELECT s.*, g.name AS grade, g.level, t.full_name AS class_teacher
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN teachers t ON t.id=s.class_teacher_id WHERE s.id=?`, section_id);
  if (!exam || !subject || !section) return res.status(404).json({ error: "Not found" });
  const students = q(`SELECT st.id, st.roll_no, st.full_name, st.photo_color,
      m.marks_obtained, m.grade, m.remarks
    FROM students st
    LEFT JOIN marks m ON m.student_id=st.id AND m.exam_id=? AND m.subject_id=?
    WHERE st.section_id=? ORDER BY st.roll_no`, exam_id, subject_id, section_id);
  const avg = students.filter((s) => s.marks_obtained != null);
  res.json({
    exam, subject, section, students,
    stats: {
      entered: avg.length,
      total: students.length,
      avgPct: avg.length ? Math.round((avg.reduce((a, x) => a + (x.marks_obtained / x.max_marks || x.marks_obtained / subject.max_marks), 0) / avg.length) * 1000) / 10 : null,
    },
  });
});

// save marks
r.post("/entry", (req, res) => {
  const { exam_id, section_id, subject_id, marks } = req.body || {};
  if (!exam_id || !section_id || !subject_id || !Array.isArray(marks)) {
    return res.status(400).json({ error: "exam_id, section_id, subject_id, marks[] required" });
  }
  if (!teachesPair(req.user, section_id, subject_id)) return res.status(403).json({ ok: false, error: "You can enter marks only for the classes and subjects you teach.", code: 403 });
  const subject = q1("SELECT * FROM subjects WHERE id=?", subject_id);
  if (!subject) return res.status(404).json({ error: "Subject not found" });
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  let saved = 0, updated = 0;
  for (const m of marks) {
    if (m.student_id == null || m.marks_obtained == null || m.marks_obtained === "") continue;
    const val = Math.max(0, Math.min(subject.max_marks, parseFloat(m.marks_obtained)));
    const pct = (val / subject.max_marks) * 100;
    const g = gradeFor(pct);
    const existing = q1("SELECT id FROM marks WHERE exam_id=? AND student_id=? AND subject_id=?", exam_id, m.student_id, subject_id);
    if (existing) {
      run("UPDATE marks SET marks_obtained=?, grade=?, remarks=?, entered_by=?, entered_at=? WHERE id=?",
        val, g, m.remarks || null, req.user.teacher_id || req.user.id, now, existing.id);
      updated++;
    } else {
      run("INSERT INTO marks (exam_id, student_id, subject_id, marks_obtained, max_marks, grade, remarks, entered_by, entered_at) VALUES(?,?,?,?,?,?,?,?,?)",
        exam_id, m.student_id, subject_id, val, subject.max_marks, g, m.remarks || null, req.user.teacher_id || req.user.id, now);
      saved++;
    }
  }
  const label = q1(`SELECT g.name || '-' || s.name AS label FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, section_id).label;
  const exam = q1("SELECT name FROM exams WHERE id=?", exam_id);
  logActivity(req.user.name, "entered marks", "ACADEMICS", `${exam.name} · ${label} · ${subject.name} — ${saved + updated} entries (${saved} new, ${updated} updated)`);
  res.json({ ok: true, saved, updated });
});

export default r;
