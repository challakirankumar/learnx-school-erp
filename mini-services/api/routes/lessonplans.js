// LearnX API — AI Academic Studio: lesson plans + reflection & HOD review workflow
import { Router } from "express";
import { q, q1, run } from "../lib/db.js";
import { isAcademicAdmin, hodDepartmentId, teacherScope, auditLog } from "../lib/permissions.js";

const r = Router();
const CURRENT_AY = () => q1("SELECT id FROM academic_years WHERE is_current=1").id;

function sectionLabel(sectionId) {
  const row = q1(`SELECT s.name AS section, g.name AS grade FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, sectionId);
  return row ? `${row.grade}-${row.section}` : `Section ${sectionId}`;
}

function canWriteLessonPlan(user, sectionId, subjectId) {
  if (isAcademicAdmin(user)) return true;
  if (user.role === "HOD") {
    const d = hodDepartmentId(user);
    const s = q1("SELECT department_id FROM subjects WHERE id=?", subjectId);
    return s && s.department_id === d;
  }
  if (user.role === "TEACHER")
    return teacherScope(user).some((t) => t.section_id === sectionId && t.subject_id === subjectId);
  return false;
}

function planView(p, opts = {}) {
  if (!p) return null;
  return {
    ...p,
    objectives: safeJson(p.objectives),
    stages: safeJson(p.stages),
    materials: safeJson(p.materials),
    differentiation: safeJson(p.differentiation),
    meta: safeJson(p.meta),
    subject: opts.subject,
    section_label: opts.section_label,
    chapter: opts.chapter,
    teacher: opts.teacher,
    reflection: opts.reflection || null,
  };
}

function safeJson(s) {
  try { return typeof s === "string" ? JSON.parse(s) : s; } catch { return s; }
}

/* list lesson plans (teacher sees own; HOD sees department; admin all) */
r.get("/", (req, res) => {
  const { section_id, subject_id, teacher_id, mine, search, page = 1, limit = 50 } = req.query;
  let where = " WHERE 1=1";
  const params = [];
  if (mine && req.user.teacher_id) { where += " AND lp.teacher_id=?"; params.push(req.user.teacher_id); }
  else if (teacher_id) { where += " AND lp.teacher_id=?"; params.push(teacher_id); }
  if (section_id) { where += " AND lp.section_id=?"; params.push(section_id); }
  if (subject_id) { where += " AND lp.subject_id=?"; params.push(subject_id); }
  // RBAC scoping for list
  if (!isAcademicAdmin(req.user)) {
    if (req.user.role === "HOD") {
      where += " AND lp.subject_id IN (SELECT id FROM subjects WHERE department_id=?)";
      params.push(hodDepartmentId(req.user));
    } else if (req.user.role === "TEACHER") {
      where += " AND lp.teacher_id=?";
      params.push(req.user.teacher_id || -1);
    } else {
      return res.json({ rows: [], total: 0, page: 1, pages: 1 });
    }
  }
  const total = q1(`SELECT COUNT(*) AS n FROM lesson_plans lp ${where}`, ...params).n;
  const rows = q(`SELECT lp.*, s.name AS subject, t.full_name AS teacher FROM lesson_plans lp
                  JOIN subjects s ON s.id=lp.subject_id LEFT JOIN teachers t ON t.id=lp.teacher_id
                  ${where} ORDER BY lp.plan_date DESC, lp.id DESC LIMIT ? OFFSET ?`,
    ...params, parseInt(limit), (parseInt(page) - 1) * parseInt(limit));
  const out = rows.map((p) => {
    const ch = p.node_id ? q1("SELECT title FROM syllabus_nodes WHERE id=?", p.node_id) : null;
    const refl = q1("SELECT * FROM lesson_reflections WHERE lesson_plan_id=? ORDER BY id DESC LIMIT 1", p.id);
    return planView(p, { subject: p.subject, section_label: sectionLabel(p.section_id), chapter: ch ? ch.title : (safeJson(p.meta) || {}).chapter, teacher: p.teacher, reflection: refl });
  });
  res.json({ rows: out, total, page: parseInt(page), limit: parseInt(limit), pages: Math.max(1, Math.ceil(total / parseInt(limit))) });
});

r.get("/:id(\\d+)", (req, res) => {
  const p = q1(`SELECT lp.*, s.name AS subject, t.full_name AS teacher FROM lesson_plans lp
                JOIN subjects s ON s.id=lp.subject_id LEFT JOIN teachers t ON t.id=lp.teacher_id WHERE lp.id=?`, req.params.id);
  if (!p) return res.status(404).json({ error: "Lesson plan not found" });
  const ch = p.node_id ? q1("SELECT title, learning_outcomes FROM syllabus_nodes WHERE id=?", p.node_id) : null;
  const refl = q("SELECT lr.*, t.full_name AS teacher FROM lesson_reflections lr LEFT JOIN teachers t ON t.id=lr.teacher_id WHERE lr.lesson_plan_id=? ORDER BY lr.id DESC", p.id);
  res.json({
    ...planView(p, { subject: p.subject, section_label: sectionLabel(p.section_id), chapter: ch ? ch.title : (safeJson(p.meta) || {}).chapter, teacher: p.teacher }),
    learning_outcomes: ch ? ch.learning_outcomes : null,
    reflections: refl,
  });
});

/* create / save a generated lesson plan */
r.post("/", (req, res) => {
  const { section_id, subject_id, node_id, plan_date, period_no, title, duration_min, objectives, stages, materials, homework, differentiation, assessment, ai_generated, meta } = req.body;
  if (!section_id || !subject_id || !title)
    return res.status(400).json({ error: "section_id, subject_id and title are required" });
  if (!canWriteLessonPlan(req.user, section_id, subject_id))
    return res.status(403).json({ error: "You can only create lesson plans for your own classes" });
  run(`INSERT INTO lesson_plans(school_id,academic_year_id,section_id,subject_id,node_id,teacher_id,plan_date,period_no,title,duration_min,objectives,stages,materials,homework,differentiation,assessment,ai_generated,meta,created_at)
       VALUES(1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now','localtime'))`,
    CURRENT_AY(), section_id, subject_id, node_id || null, req.user.teacher_id || null, plan_date || null, period_no || null,
    title, duration_min || 40,
    JSON.stringify(objectives || []), JSON.stringify(stages || {}), JSON.stringify(materials || []),
    homework || "", JSON.stringify(differentiation || {}), assessment || "",
    ai_generated ? 1 : 0, JSON.stringify(meta || {}));
  const id = q1("SELECT MAX(id) AS id FROM lesson_plans").id;
  auditLog(req.user, "CREATE", "lesson-plan", `Generated lesson plan "${title}" (${sectionLabel(section_id)})`);
  res.json({ id, ok: true });
});

r.delete("/:id(\\d+)", (req, res) => {
  const p = q1("SELECT * FROM lesson_plans WHERE id=?", req.params.id);
  if (!p) return res.status(404).json({ error: "Not found" });
  if (!isAcademicAdmin(req.user) && p.teacher_id !== req.user.teacher_id)
    return res.status(403).json({ error: "Not your lesson plan" });
  run("DELETE FROM lesson_reflections WHERE lesson_plan_id=?", p.id);
  run("DELETE FROM lesson_plans WHERE id=?", p.id);
  auditLog(req.user, "DELETE", "lesson-plan", `Deleted lesson plan #${p.id} "${p.title}"`);
  res.json({ ok: true });
});

/* ---------------------- reflection & HOD review workflow ---------------------- */
// save draft / submit / update reflection
r.post("/:id(\\d+)/reflection", (req, res) => {
  const lp = q1("SELECT * FROM lesson_plans WHERE id=?", req.params.id);
  if (!lp) return res.status(404).json({ error: "Lesson plan not found" });
  const { content, submit } = req.body;
  if (!content || !content.trim()) return res.status(400).json({ error: "Reflection text is required" });
  const existing = q1("SELECT * FROM lesson_reflections WHERE lesson_plan_id=? ORDER BY id DESC LIMIT 1", lp.id);
  const status = submit ? "SUBMITTED" : "DRAFT";
  if (existing && existing.status === "DRAFT") {
    run("UPDATE lesson_reflections SET content=?, status=?, submitted_at=?, updated_at=datetime('now','localtime') WHERE id=?",
      content, status, submit ? new Date().toISOString().replace("T", " ").slice(0, 19) : null, existing.id);
    auditLog(req.user, submit ? "SUBMIT" : "SAVE", "reflection",
      `${submit ? "Submitted" : "Saved draft"} reflection for lesson plan #${lp.id}${submit ? " — sent to HOD for review" : ""}`);
    return res.json({ ok: true, id: existing.id, status });
  }
  if (existing) return res.status(409).json({ error: "A reflection already exists for this lesson plan" });
  run(`INSERT INTO lesson_reflections(lesson_plan_id,teacher_id,content,status,submitted_at,created_at)
       VALUES(?,?,?,?,?,datetime('now','localtime'))`,
    lp.id, req.user.teacher_id || lp.teacher_id, content, status,
    submit ? new Date().toISOString().replace("T", " ").slice(0, 19) : null);
  const id = q1("SELECT MAX(id) AS id FROM lesson_reflections").id;
  auditLog(req.user, submit ? "SUBMIT" : "SAVE", "reflection",
    `${submit ? "Submitted" : "Saved draft"} reflection for lesson plan #${lp.id}${submit ? " — sent to HOD for review" : ""}`);
  res.json({ ok: true, id, status });
});

// HOD review queue: submitted reflections for the HOD's department (or all for admin)
r.get("/reflections/queue", (req, res) => {
  let where = " WHERE lr.status='SUBMITTED'";
  const params = [];
  if (!isAcademicAdmin(req.user)) {
    if (req.user.role === "HOD") {
      where += " AND lp.subject_id IN (SELECT id FROM subjects WHERE department_id=?)";
      params.push(hodDepartmentId(req.user));
    } else if (req.user.role === "TEACHER") {
      where += " AND lp.teacher_id=?";
      params.push(req.user.teacher_id || -1);
    } else return res.json({ rows: [] });
  }
  const rows = q(`SELECT lr.*, lp.title AS lesson_title, lp.section_id, lp.plan_date, s.name AS subject, t.full_name AS teacher
                  FROM lesson_reflections lr
                  JOIN lesson_plans lp ON lp.id=lr.lesson_plan_id
                  JOIN subjects s ON s.id=lp.subject_id
                  LEFT JOIN teachers t ON t.id=lr.teacher_id
                  ${where} ORDER BY lr.submitted_at DESC`, ...params);
  res.json({ rows: rows.map((x) => ({ ...x, section_label: sectionLabel(x.section_id) })) });
});

// HOD reviews a reflection (comment + mark reviewed)
r.post("/reflections/:id(\\d+)/review", (req, res) => {
  const lr = q1("SELECT * FROM lesson_reflections WHERE id=?", req.params.id);
  if (!lr) return res.status(404).json({ error: "Reflection not found" });
  const lp = q1("SELECT * FROM lesson_plans WHERE id=?", lr.lesson_plan_id);
  const isHodOfSubject = req.user.role === "HOD" && lp &&
    q1("SELECT department_id FROM subjects WHERE id=?", lp.subject_id)?.department_id === hodDepartmentId(req.user);
  if (!isAcademicAdmin(req.user) && !isHodOfSubject)
    return res.status(403).json({ error: "Only the department HOD or Principal can review reflections" });
  const { comment } = req.body;
  if (!comment || !comment.trim()) return res.status(400).json({ error: "A review comment is required" });
  run("UPDATE lesson_reflections SET status='REVIEWED', hod_comment=?, reviewed_by=?, reviewed_at=datetime('now','localtime'), updated_at=datetime('now','localtime') WHERE id=?",
    comment, req.user.teacher_id || req.user.id, lr.id);
  auditLog(req.user, "REVIEW", "reflection", `Reviewed reflection #${lr.id}: ${comment.slice(0, 80)}`);
  res.json({ ok: true });
});

/* teacher's classes for the generator (from timetable + class_subjects).
   Admin/Principal (no teacher_id) see all classes; HOD sees their department's subjects. */
r.get("/my-classes", (req, res) => {
  if (!req.user.teacher_id) {
    if (req.user.role === "SUPER_ADMIN" || req.user.role === "PRINCIPAL" || req.user.role === "REGISTRAR") {
      const rows = q(`SELECT DISTINCT cs.section_id, cs.subject_id, s.name AS subject, sec.name AS section_name, g.name AS grade, g.level, g.id AS grade_id
                      FROM class_subjects cs
                      JOIN sections sec ON sec.id=cs.section_id JOIN grades g ON g.id=sec.grade_id
                      JOIN subjects s ON s.id=cs.subject_id
                      ORDER BY g.level, s.name LIMIT 800`);
      return res.json({ rows });
    }
    return res.json({ rows: [] });
  }
  let deptFilter = "";
  const params = [req.user.teacher_id];
  if (req.user.role === "HOD") {
    const d = q1("SELECT department_id FROM teachers WHERE id=?", req.user.teacher_id);
    if (d && d.department_id) { deptFilter = " AND cs.subject_id IN (SELECT id FROM subjects WHERE department_id=?)"; params.push(d.department_id); }
  }
  const rows = q(`SELECT DISTINCT cs.section_id, cs.subject_id, s.name AS subject, sec.name AS section_name, g.name AS grade, g.level, g.id AS grade_id,
                  (SELECT COUNT(*) FROM students st WHERE st.section_id=cs.section_id AND st.status='ACTIVE') AS student_count
                  FROM class_subjects cs
                  JOIN sections sec ON sec.id=cs.section_id JOIN grades g ON g.id=sec.grade_id
                  JOIN subjects s ON s.id=cs.subject_id
                  WHERE cs.teacher_id=?${deptFilter} ORDER BY g.level, s.name`, ...params);
  res.json({ rows });
});

/* chapters/topics of a plan for a section+subject (for generator picker) */
r.get("/topics", (req, res) => {
  const { section_id, subject_id } = req.query;
  if (!section_id || !subject_id) return res.status(400).json({ error: "section_id & subject_id required" });
  const plan = q1(`SELECT p.* FROM syllabus_plans p JOIN sections s ON s.grade_id=p.grade_id
                   WHERE s.id=? AND p.subject_id=? AND p.academic_year_id=?`, section_id, subject_id, CURRENT_AY());
  if (!plan) return res.json({ plan: null, chapters: [] });
  const chapters = q(`SELECT * FROM syllabus_nodes WHERE plan_id=? AND node_type='CHAPTER' ORDER BY sequence_no`, plan.id);
  const out = chapters.map((ch) => ({
    ...ch,
    topics: q("SELECT * FROM syllabus_nodes WHERE parent_id=? ORDER BY sequence_no", ch.id),
  }));
  res.json({ plan, chapters: out });
});

export const lessonPlansRouter = r;
