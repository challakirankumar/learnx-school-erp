// Academics routes — structure, sections, timetable, exams, homework, resources, lesson plans
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
import { isLeader, teachingPairs } from "../lib/teacherScope.js";
const r = Router();

r.get("/api/academics/overview", requireAuth(), (req, res) => {
  // all() returns an array — count via get() (single row) so the KPI values survive JSON.
  const grades = get("SELECT COUNT(*) c FROM grades").c;
  const sections = get("SELECT COUNT(*) c FROM sections").c;
  const subjects = get("SELECT COUNT(*) c FROM subjects").c;
  const periods = get("SELECT COUNT(*) c FROM timetable_slots").c;
  const exams = all("SELECT * FROM exams ORDER BY id").map(e => ({ ...e, published: !!e.published }));
  const homeworkCount = get("SELECT COUNT(*) c FROM homework").c;
  const submissions = get("SELECT COUNT(*) c FROM homework_submissions").c;
  res.json(ok({ kpis: { grades, sections, subjects, timetableSlots: periods, homework: homeworkCount, homeworkSubmissions: submissions }, exams }));
});

r.get("/api/academics/grades", requireAuth(), (req, res) => {
  const grades = all(`SELECT g.*, COUNT(DISTINCT s.id) sections, COUNT(DISTINCT st.id) students,
    (SELECT COUNT(*) FROM grade_subjects gs WHERE gs.grade_id=g.id) subjects
    FROM grades g LEFT JOIN sections s ON s.grade_id=g.id LEFT JOIN students st ON st.section_id=s.id AND st.status='Active'
    GROUP BY g.id ORDER BY g.order_no`);
  // The four figures above the Academic Management table.
  const one = (sql) => { try { return get(sql).c; } catch { return null; } };
  const kpis = {
    grades: grades.length,
    sections: one("SELECT COUNT(*) c FROM sections"),
    subjects: one("SELECT COUNT(*) c FROM subjects"),
    timetableSlots: one("SELECT COUNT(*) c FROM timetable_slots"),
  };
  res.json(ok({ grades, kpis }));
});

r.get("/api/academics/sections", requireAuth(), (req, res) => {
  const rows = all(`SELECT s.id, s.name, g.name grade, g.id grade_id, u.name class_teacher, s.class_teacher_id,
    COUNT(st.id) students
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id
    LEFT JOIN students st ON st.section_id=s.id AND st.status='Active'
    GROUP BY s.id ORDER BY g.order_no, s.name`);
  res.json(ok({ sections: rows }));
});

r.get("/api/academics/sections/:id", requireAuth(), (req, res) => {
  const sec = get(`SELECT s.*, g.name grade, u.name teacher FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, [req.params.id]);
  if (!sec) return res.status(404).json(fail("Section not found", 404));
  const students = all(`SELECT st.id, st.first_name||' '||st.last_name name, st.roll_no, st.gender,
    (SELECT ROUND(AVG(score),1) FROM marks m WHERE m.student_id=st.id AND m.exam_id=1) avg_score
    FROM students st WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no`, [sec.id]);
  const subjects = all(`SELECT sub.*, ts.teacher_id, u.name teacher FROM grade_subjects gs JOIN subjects sub ON sub.id=gs.subject_id
    LEFT JOIN teacher_subjects ts ON ts.subject_id=sub.id AND ts.section_id=? LEFT JOIN users u ON u.id=ts.teacher_id
    WHERE gs.grade_id=? GROUP BY sub.id`, [sec.id, sec.grade_id]);
  const timetable = all(`SELECT t.day, t.period, t.start_time, t.end_time, sub.name subject, u.name teacher
    FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id LEFT JOIN users u ON u.id=t.teacher_id
    WHERE t.section_id=? ORDER BY CASE t.day WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3 WHEN 'Thursday' THEN 4 ELSE 5 END, t.period`, [sec.id]);
  res.json(ok({ section: sec, students, subjects, timetable }));
});

// homework
r.get("/api/academics/homework", requireAuth(), (req, res) => {
  const rows = all(`SELECT h.*, sub.name subject, g.name grade, s.name section, u.name teacher,
    (SELECT COUNT(*) FROM homework_submissions hs WHERE hs.homework_id=h.id) submissions,
    (SELECT COUNT(*) FROM students st WHERE st.section_id=h.section_id AND st.status='Active') total_students
    FROM homework h JOIN subjects sub ON sub.id=h.subject_id JOIN sections s ON s.id=h.section_id
    JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=h.teacher_id ORDER BY h.due_date DESC LIMIT 100`);
  res.json(ok({ homework: rows }));
});
r.post("/api/academics/homework", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.section_id || !b.subject_id) return res.status(400).json(fail("Title, class and subject are required"));
  const id = run("INSERT INTO homework (section_id,subject_id,teacher_id,title,description,assigned_date,due_date,status) VALUES (?,?,?,?,?,?,?, 'Published')",
    [b.section_id, b.subject_id, req.user.id, b.title, b.description || null, b.assigned_date || new Date().toISOString().slice(0, 10), b.due_date]).lastInsertRowid;
  audit(req.user, "CREATE", "homework", id, { title: b.title });
  res.json(ok({ id }));
});

// study resources
let resCols = false;
function ensureResourceFiles() {
  if (resCols) return;
  const have = new Set(all("PRAGMA table_info(study_resources)").map((c) => c.name));
  if (!have.has("file_data")) run("ALTER TABLE study_resources ADD COLUMN file_data TEXT");
  if (!have.has("file_name")) run("ALTER TABLE study_resources ADD COLUMN file_name TEXT");
  if (!have.has("file_mime")) run("ALTER TABLE study_resources ADD COLUMN file_mime TEXT");
  resCols = true;
}
r.get("/api/academics/resources/:id(\\d+)/file", requireAuth(), (req, res) => {
  ensureResourceFiles();
  const row = get("SELECT file_data, file_name, file_mime FROM study_resources WHERE id=?", [req.params.id]);
  if (!row?.file_data) return res.status(404).json(fail("No file attached", 404));
  const buf = Buffer.from(String(row.file_data).replace(/^data:[^;]+;base64,/, ""), "base64");
  res.setHeader("Content-Type", row.file_mime || "application/octet-stream");
  res.setHeader("Content-Disposition", `inline; filename="${String(row.file_name || "resource").replace(/[^\w.\- ]/g, "_")}"`);
  res.end(buf);
});
r.get("/api/academics/resources", requireAuth(), (req, res) => {
  ensureResourceFiles();
  const rows = all(`SELECT sr.id, sr.title, sr.subject_id, sr.grade_id, sr.board_id, sr.type, sr.url, sr.status, sr.uploaded_by, sr.file_name, sr.file_mime, (sr.file_data IS NOT NULL) has_file, sub.name subject, g.name grade, u.name uploader FROM study_resources sr
    LEFT JOIN subjects sub ON sub.id=sr.subject_id LEFT JOIN grades g ON g.id=sr.grade_id LEFT JOIN users u ON u.id=sr.uploaded_by
    ORDER BY sr.id DESC LIMIT 200`);
  res.json(ok({ resources: rows }));
});
r.post("/api/academics/resources", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.type) return res.status(400).json(fail("Title and type are required"));
  if (!isLeader(req.user)) {
    // a teacher shares resources only for a grade and subject they teach
    const pairs = teachingPairs(req.user.id);
    const secGrade = new Map(all("SELECT id, grade_id FROM sections").map((x) => [x.id, x.grade_id]));
    const okPair = pairs.some((p) => (!b.subject_id || p.subject_id === Number(b.subject_id)) && (!b.grade_id || secGrade.get(p.section_id) === Number(b.grade_id)));
    if (!b.subject_id || !b.grade_id || !okPair) return res.status(403).json(fail("Choose a grade and subject you teach.", 403));
  }
  ensureResourceFiles();
  let fileData = null;
  if (b.file_data) {
    if (!/^data:[\w.+-]+\/[\w.+-]+;base64,/.test(String(b.file_data))) return res.status(400).json(fail("The file could not be read"));
    if (String(b.file_data).length > 11_000_000) return res.status(400).json(fail("Keep the file under 8 MB"));
    fileData = String(b.file_data);
  }
  const id = run("INSERT INTO study_resources (title,subject_id,grade_id,board_id,type,url,status,uploaded_by,file_data,file_name,file_mime) VALUES (?,?,?,?,?,?, 'Published', ?,?,?,?)",
    [b.title, b.subject_id || null, b.grade_id || null, 1, b.type, b.url || null, req.user.id, fileData, fileData ? String(b.file_name || "resource").slice(0, 120) : null, fileData ? String(b.file_data).slice(5, String(b.file_data).indexOf(";")) : null]).lastInsertRowid;
  audit(req.user, "CREATE", "study_resource", id, { title: b.title });
  res.json(ok({ id }));
});

// syllabus tree (chapter structure per grade+subject)
r.get("/api/academics/syllabus", requireAuth(), (req, res) => {
  const gradeId = int(req.query.grade_id, 0), subjectId = int(req.query.subject_id, 0);
  const grade = gradeId ? get("SELECT * FROM grades WHERE id=?", [gradeId]) : null;
  const subject = subjectId ? get("SELECT * FROM subjects WHERE id=?", [subjectId]) : null;
  const chapters = grade && subject ? [
    { id: 1, no: 1, title: `${subject.name} — Chapter 1: Foundations`, periods: 12, completed: 10, status: "Completed" },
    { id: 2, no: 2, title: `${subject.name} — Chapter 2: Core Concepts`, periods: 14, completed: 9, status: "In Progress" },
    { id: 3, no: 3, title: `${subject.name} — Chapter 3: Applications`, periods: 12, completed: 0, status: "Planned" },
    { id: 4, no: 4, title: `${subject.name} — Chapter 4: Analysis & Practice`, periods: 10, completed: 0, status: "Planned" },
    { id: 5, no: 5, title: `${subject.name} — Chapter 5: Revision & Assessment`, periods: 8, completed: 0, status: "Planned" },
  ] : [];
  res.json(ok({ grade, subject, chapters }));
});

// exams + marks board
r.get("/api/academics/exams", requireAuth(), (req, res) => {
  const exams = all("SELECT * FROM exams");
  const boards = exams.map(e => ({
    ...e,
    entries: get("SELECT COUNT(*) c FROM marks WHERE exam_id=?", [e.id]).c,
    students: get("SELECT COUNT(DISTINCT student_id) c FROM marks WHERE exam_id=?", [e.id]).c,
  }));
  res.json(ok({ exams: boards }));
});

r.get("/api/academics/marks/entry", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const examId = int(req.query.exam_id, 1), sectionId = int(req.query.section_id, 0), subjectId = int(req.query.subject_id, 0);
  if (!sectionId || !subjectId) return res.json(ok({ students: [] }));
  const rows = all(`SELECT st.id, st.first_name||' '||st.last_name name, st.roll_no, m.score, m.grade, m.max_score
    FROM students st LEFT JOIN marks m ON m.student_id=st.id AND m.exam_id=? AND m.subject_id=?
    WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no`, [examId, subjectId, sectionId]);
  res.json(ok({ students: rows }));
});

r.post("/api/academics/marks/save", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const { exam_id, subject_id, entries } = req.body || {};
  if (!exam_id || !subject_id || !Array.isArray(entries)) return res.status(400).json(fail("exam_id, subject_id and entries[] are required"));
  const GL = p => p >= 91 ? "A+" : p >= 81 ? "A" : p >= 71 ? "B" : p >= 61 ? "C" : p >= 51 ? "D" : "E";
  let saved = 0;
  for (const e of entries) {
    if (e.score === null || e.score === undefined || e.score === "") { run("DELETE FROM marks WHERE exam_id=? AND subject_id=? AND student_id=?", [exam_id, subject_id, e.student_id]); continue; }
    const score = Number(e.score);
    if (Number.isNaN(score) || score < 0 || score > 100) return res.status(400).json(fail(`Invalid score for student ${e.student_id}`));
    run(`INSERT INTO marks (exam_id,student_id,subject_id,score,max_score,grade,entered_by) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(exam_id, student_id, subject_id) DO UPDATE SET score=excluded.score, grade=excluded.grade, entered_by=excluded.entered_by`,
      [exam_id, e.student_id, subject_id, score, 100, GL(score), req.user.id]);
    saved++;
  }
  audit(req.user, "SAVE_MARKS", "marks", `${exam_id}/${subject_id}`, { saved });
  res.json(ok({ saved }));
});

/* ===== Report-card system (user request: board-template selection, marking scheme, grading) =====
   Templates are code-defined (idempotent, no schema change). Each carries the board's
   marking scheme; the same raw marks are graded per the selected template. */
const REPORT_TEMPLATES = [
  {
    code: "CBSE-STD", name: "CBSE Standard 2026", board: "Central Board of Secondary Education",
    scheme_note: "9-point scholastic scale as followed by CBSE (A1 91-100 … E2 ≤20). Co-scholastic strip included.",
    scale: [
      { band: "A1", min: 91 }, { band: "A2", min: 81 }, { band: "B1", min: 71 }, { band: "B2", min: 61 },
      { band: "C1", min: 51 }, { band: "C2", min: 41 }, { band: "D", min: 33 }, { band: "E1", min: 21 }, { band: "E2", min: 0 },
    ],
    result_word: p => p >= 90 ? "Outstanding" : p >= 80 ? "Excellent" : p >= 70 ? "Very Good" : p >= 60 ? "Good" : p >= 50 ? "Average" : p >= 33 ? "Needs Improvement" : "Not Qualified",
  },
  {
    code: "SCHOOL-CLASSIC", name: "School Classic (A+ … E)", board: "Silver Oak High School — internal scheme",
    scheme_note: "The school's own six-band scheme (A+ 91+, A 81-90, B 71-80, C 61-70, D 51-60, E <51) — matches the marks board exactly.",
    scale: [
      { band: "A+", min: 91 }, { band: "A", min: 81 }, { band: "B", min: 71 }, { band: "C", min: 61 }, { band: "D", min: 51 }, { band: "E", min: 0 },
    ],
    result_word: p => p >= 91 ? "Outstanding" : p >= 81 ? "Excellent" : p >= 71 ? "Very Good" : p >= 61 ? "Good" : p >= 51 ? "Fair" : "Needs Improvement",
  },
  {
    code: "STATE-KA", name: "Karnataka State Board (SSLC style)", board: "Department of School Education, Karnataka — school-adopted format",
    scheme_note: "Seven-band register scheme (A+ 90+, A 80-89, B+ 70-79, B 60-69, C+ 50-59, C 40-49, D <40) with division classes on the result line.",
    scale: [
      { band: "A+", min: 90 }, { band: "A", min: 80 }, { band: "B+", min: 70 }, { band: "B", min: 60 }, { band: "C+", min: 50 }, { band: "C", min: 40 }, { band: "D", min: 0 },
    ],
    result_word: p => p >= 85 ? "Pass with Distinction" : p >= 60 ? "Pass — First Class" : p >= 50 ? "Pass — Second Class" : p >= 35 ? "Pass" : "Not Qualified",
  },
];
function tplOf(code) { return REPORT_TEMPLATES.find(t => t.code === code) || REPORT_TEMPLATES[0]; }
function gradeFor(tpl, pct) { const s = tpl.scale.find(x => pct >= x.min) || tpl.scale[tpl.scale.length - 1]; return s.band; }

r.get("/api/academics/report-templates", requireAuth(), (req, res) => {
  res.json(ok({ templates: REPORT_TEMPLATES.map(t => ({ code: t.code, name: t.name, board: t.board, scheme_note: t.scheme_note, scale: t.scale })) }));
});

// Marks matrix — real per-grade subjects (grade_subjects) with teacher attribution,
// existing scores per student, and per-template grading preview.
r.get("/api/academics/marks/matrix", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const examId = int(req.query.exam_id, 1), sectionId = int(req.query.section_id, 0);
  if (!sectionId) return res.json(ok({ subjects: [], students: [] }));
  const sec = get(`SELECT s.id, s.name, g.name grade, g.id grade_id FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, [sectionId]);
  if (!sec) return res.status(404).json(fail("Section not found", 404));
  const exam = get("SELECT * FROM exams WHERE id=?", [examId]);
  const subjects = all(`SELECT sub.id, sub.name, sub.code, gs.max_marks, gs.weekly_periods,
    u.name teacher FROM grade_subjects gs JOIN subjects sub ON sub.id=gs.subject_id
    LEFT JOIN teacher_subjects ts ON ts.subject_id=sub.id AND ts.section_id=? LEFT JOIN users u ON u.id=ts.teacher_id
    WHERE gs.grade_id=? GROUP BY sub.id ORDER BY sub.id`, [sectionId, sec.grade_id]);
  const students = all(`SELECT st.id, st.first_name||' '||st.last_name name, st.roll_no
    FROM students st WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no`, [sectionId]);
  const marks = all(`SELECT student_id, subject_id, score, grade FROM marks WHERE exam_id=? AND student_id IN (SELECT id FROM students WHERE section_id=?)`, [examId, sectionId]);
  const byStudent = new Map();
  for (const m of marks) {
    if (!byStudent.has(m.student_id)) byStudent.set(m.student_id, {});
    byStudent.get(m.student_id)[m.subject_id] = { score: m.score, grade: m.grade };
  }
  const roster = students.map(s => ({ ...s, scores: byStudent.get(s.id) || {} }));
  const entered = marks.filter(m => subjects.some(su => su.id === m.subject_id)).length;
  res.json(ok({
    section: sec, exam: exam ? { ...exam, published: !!exam.published } : null,
    subjects, students: roster,
    stats: { students: students.length, subjects: subjects.length, cells: students.length * subjects.length, entered },
  }));
});

// Bulk matrix save — validates each score against the subject's real max_marks.
r.post("/api/academics/marks/save-matrix", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const { exam_id, section_id, rows } = req.body || {};
  if (!exam_id || !section_id || !Array.isArray(rows)) return res.status(400).json(fail("exam_id, section_id and rows[] are required"));
  const sec = get(`SELECT s.id, g.id grade_id FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, [section_id]);
  if (!sec) return res.status(404).json(fail("Section not found", 404));
  const maxBy = new Map(all("SELECT subject_id, max_marks FROM grade_subjects WHERE grade_id=?", [sec.grade_id]).map(r => [r.subject_id, r.max_marks || 100]));
  const GL = p => p >= 91 ? "A+" : p >= 81 ? "A" : p >= 71 ? "B" : p >= 61 ? "C" : p >= 51 ? "D" : "E";
  let saved = 0, deleted = 0;
  for (const row of rows) {
    for (const [subjectId, raw] of Object.entries(row.scores || {})) {
      const sid = Number(subjectId);
      const max = maxBy.get(sid);
      if (max === undefined) continue; // not a subject of this grade — ignore
      if (raw === null || raw === undefined || raw === "") { const d = run("DELETE FROM marks WHERE exam_id=? AND subject_id=? AND student_id=?", [exam_id, sid, row.student_id]); if (d.changes) deleted++; continue; }
      const score = Number(raw);
      if (Number.isNaN(score) || score < 0 || score > max) return res.status(400).json(fail(`Invalid score ${raw} for student ${row.student_id} in subject ${sid} (max ${max})`));
      run(`INSERT INTO marks (exam_id,student_id,subject_id,score,max_score,grade,entered_by) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(exam_id, student_id, subject_id) DO UPDATE SET score=excluded.score, max_score=excluded.max_score, grade=excluded.grade, entered_by=excluded.entered_by`,
        [exam_id, row.student_id, sid, score, max, GL(score), req.user.id]);
      saved++;
    }
  }
  audit(req.user, "SAVE_MARKS_MATRIX", "marks", `${exam_id}/${section_id}`, { saved, deleted });
  res.json(ok({ saved, deleted }));
});

// Report card payload — graded per the selected board template; live section rank,
// class statistics, attendance, deterministic teacher remark. No side effects.
r.get("/api/academics/report-card", requireAuth(), (req, res) => {
  const studentId = int(req.query.student_id, 0), examId = int(req.query.exam_id, 1);
  const tpl = tplOf(String(req.query.template || "CBSE-STD"));
  if (!studentId) return res.status(400).json(fail("student_id is required"));
  const st = get(`SELECT st.id, st.admission_no, st.first_name||' '||st.last_name name, st.roll_no, st.dob, st.gender,
    g.name grade, s.name section, s.id section_id, g.id grade_id, gu.full_name guardian, gu.phone guardian_phone
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN guardians gu ON gu.id=st.guardian_id WHERE st.id=?`, [studentId]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const exam = get("SELECT * FROM exams WHERE id=?", [examId]);
  const subjects = all(`SELECT sub.id, sub.name, sub.code, gs.max_marks, u.name teacher
    FROM grade_subjects gs JOIN subjects sub ON sub.id=gs.subject_id
    LEFT JOIN teacher_subjects ts ON ts.subject_id=sub.id AND ts.section_id=? LEFT JOIN users u ON u.id=ts.teacher_id
    WHERE gs.grade_id=? GROUP BY sub.id ORDER BY sub.id`, [st.section_id, st.grade_id]);
  const marks = all(`SELECT subject_id, score, max_score FROM marks WHERE exam_id=? AND student_id=?`, [examId, studentId]);
  const markBy = new Map(marks.map(m => [m.subject_id, m]));
  const rows = subjects.map(su => {
    const m = markBy.get(su.id);
    const max = su.max_marks || 100;
    const pct = m ? Math.round((m.score / max) * 1000) / 10 : null;
    return {
      id: su.id, name: su.name, code: su.code, max_marks: max, teacher: su.teacher || null,
      score: m ? m.score : null, percent: pct, grade: m ? gradeFor(tpl, pct) : null,
    };
  });
  const graded = rows.filter(r => r.score !== null);
  const obtained = graded.reduce((a, r) => a + r.score, 0);
  const maxTotal = graded.reduce((a, r) => a + r.max_marks, 0);
  const percent = maxTotal ? Math.round((obtained / maxTotal) * 1000) / 10 : 0;
  // Live section rank on the same template metric (percent of graded subjects).
  const cohort = all(`SELECT st2.id, COALESCE(SUM(m.score),0) ob, COALESCE(SUM(m.max_score),0) mx
    FROM students st2 LEFT JOIN marks m ON m.student_id=st2.id AND m.exam_id=?
    WHERE st2.section_id=? AND st2.status='Active' GROUP BY st2.id`, [examId, st.section_id]);
  const pctOf = c => c.mx ? (c.ob / c.mx) * 100 : -1;
  const me = cohort.find(c => c.id === studentId);
  const myPct = me ? pctOf(me) : -1;
  const sectionRank = cohort.filter(c => pctOf(c) > myPct).length + 1;
  const classAvg = cohort.length ? Math.round(cohort.reduce((a, c) => a + Math.max(0, pctOf(c)), 0) / cohort.length * 10) / 10 : 0;
  const subjectAvg = {};
  for (const su of subjects) {
    const ms = all(`SELECT AVG(m.score) a FROM marks m JOIN students s2 ON s2.id=m.student_id
      WHERE m.exam_id=? AND m.subject_id=? AND s2.section_id=? AND s2.status='Active'`, [examId, su.id, st.section_id]);
    subjectAvg[su.name] = ms[0] && ms[0].a !== null ? Math.round(ms[0].a * 10) / 10 : null;
  }
  const att = get(`SELECT COUNT(*) total,
    SUM(CASE WHEN r.status='Present' THEN 1 ELSE 0 END) present
    FROM attendance_records r JOIN attendance_sessions ss ON ss.id=r.session_id
    WHERE r.student_id=? AND r.status IN ('Present','Absent','Late')`, [studentId]);
  const rc = get("SELECT rank, grade FROM report_cards WHERE student_id=? AND exam_id=?", [studentId, examId]);
  // Deterministic, data-grounded remark (no AI, no hallucination — explainable).
  const sorted = graded.slice().sort((a, b) => (b.percent || 0) - (a.percent || 0));
  const best = sorted[0], worst = sorted[sorted.length - 1];
  const below = graded.filter(r => r.percent !== null && r.percent < 60).map(r => r.name);
  const remarkParts = [];
  if (best) remarkParts.push(`Strongest performance in ${best.name} (${best.percent}%).`);
  if (worst && worst !== best) remarkParts.push(`Needs focused practice in ${worst.name} (${worst.percent}%).`);
  if (below.length) remarkParts.push(`Support plan recommended for ${below.join(", ")}.`);
  if (percent >= 85) remarkParts.push("An excellent term overall — keep up this standard.");
  else if (percent >= 70) remarkParts.push("A good term overall with clear room to grow.");
  else if (percent >= 50) remarkParts.push("A fair term — steady effort will lift the next one.");
  else remarkParts.push("This term needs a structured recovery plan; the class teacher will be in touch.");
  res.json(ok({
    template: { code: tpl.code, name: tpl.name, board: tpl.board, scheme_note: tpl.scheme_note, scale: tpl.scale },
    school: {
      name: get("SELECT value v FROM settings WHERE key='school.name'")?.v || "Silver Oak High School",
      code: get("SELECT value v FROM settings WHERE key='school.code'")?.v || "SOHS",
      board: get("SELECT value v FROM settings WHERE key='school.board'")?.v || "",
      affiliation_no: get("SELECT value v FROM settings WHERE key='school.affiliation_no'")?.v || "",
      address: get("SELECT value v FROM settings WHERE key='school.address'")?.v || "",
      principal: get("SELECT value v FROM settings WHERE key='school.principal'")?.v || "",
    },
    exam: exam ? { id: exam.id, name: exam.name, term: exam.term, exam_date: exam.exam_date, published: !!exam.published } : null,
    student: st, subjects: rows,
    totals: {
      obtained, max: maxTotal, percent,
      grade: graded.length ? gradeFor(tpl, percent) : null,
      result: graded.length ? tpl.result_word(percent) : null,
      section_rank: sectionRank, class_size: cohort.length, class_avg: classAvg,
      school_rank: rc && rc.rank && rc.rank < 900 ? rc.rank : null,
    },
    subject_avg: subjectAvg,
    attendance: att && att.total ? { present: att.present, total: att.total, rate: Math.round((att.present / att.total) * 1000) / 10 } : null,
    remark: remarkParts.join(" "),
    generated_at: new Date().toISOString(),
  }));
});

/* ===================== Academic-year report card explorer =====================
   User request: pick ANY academic year + grade → see the WHOLE report cards of that
   year for EACH and EVERY student for EACH exam they took that year — one A4 page
   per exam, structured/aligned/detailed, ready to share or print.
   Historical cohorts are derived from the marks actually recorded that year (the
   students who sat the exam, wherever they study today) — current sections change
   as classes are promoted, so marks are the source of truth. */

function _yearGradeContext(yearId, gradeId) {
  // Shared derivation: year, grade, applicable exams and per-exam cohorts.
  const year = get("SELECT * FROM academic_years WHERE id=?", [yearId]);
  const grade = get("SELECT * FROM grades WHERE id=?", [gradeId]);
  if (!year) return { err: "Academic year not found" };
  if (!grade) return { err: "Grade not found" };
  const exams = all(`SELECT * FROM exams WHERE academic_year_id=? AND (grade_id=? OR grade_id IS NULL)
    ORDER BY id`, [yearId, gradeId]); // id order = the app's exam sequence (Term 1 before Final — matches the Exam board)
  // cohort per exam: students who actually have marks for it
  const cohortSql = (exam) => exam.grade_id
    ? all(`SELECT st.id, st.admission_no, st.first_name||' '||st.last_name name, st.roll_no, st.dob, st.gender,
        gu.full_name guardian, gu.phone guardian_phone, g.name cur_grade, sec.name cur_section, st.section_id, st.grade_id cur_grade_id
        FROM marks m JOIN students st ON st.id=m.student_id
        LEFT JOIN guardians gu ON gu.id=st.guardian_id
        LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id
        WHERE m.exam_id=? GROUP BY st.id`, [exam.id])
    : all(`SELECT st.id, st.admission_no, st.first_name||' '||st.last_name name, st.roll_no, st.dob, st.gender,
        gu.full_name guardian, gu.phone guardian_phone, g.name cur_grade, sec.name cur_section, st.section_id, st.grade_id cur_grade_id
        FROM marks m JOIN students st ON st.id=m.student_id
        LEFT JOIN guardians gu ON gu.id=st.guardian_id
        LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id
        WHERE m.exam_id=? AND st.grade_id=? GROUP BY st.id`, [exam.id, gradeId]); // school-wide exam: the class of that grade today (current-year case)
  const cohorts = new Map(); // examId -> [{st, ob, mx, pct, n}]
  const perExamMarks = new Map(); // examId -> marks rows joined with subjects
  for (const exam of exams) {
    const rows = cohortSql(exam);
    const marks = all(`SELECT m.student_id, m.subject_id, m.score, m.max_score, sub.name subject_name, sub.code
      FROM marks m JOIN subjects sub ON sub.id=m.subject_id WHERE m.exam_id=?`, [exam.id]);
    perExamMarks.set(exam.id, marks);
    const agg = rows.map(st => {
      const mine = marks.filter(m => m.student_id === st.id);
      const ob = mine.reduce((a, m) => a + m.score, 0);
      const mx = mine.reduce((a, m) => a + m.max_score, 0);
      const pct = mx ? Math.round((ob / mx) * 1000) / 10 : null;
      return { st, ob, mx, pct, n: mine.length };
    }).filter(x => x.n > 0);
    cohorts.set(exam.id, agg);
  }
  return { year, grade, exams, cohorts, perExamMarks };
}

// Explorer index — year/grade dropdowns source + cohort grid with per-exam results.
r.get("/api/academics/report-cards/year-grade", requireAuth(), (req, res) => {
  const yearId = int(req.query.year_id, 0), gradeId = int(req.query.grade_id, 0);
  const tpl = tplOf(String(req.query.template || "CBSE-STD"));
  // Dropdown source: every year with the grades that have exam data in it.
  const years = all("SELECT * FROM academic_years ORDER BY start_date").map(y => {
    const ex = all("SELECT DISTINCT grade_id FROM exams WHERE academic_year_id=?", [y.id]);
    const perGrade = ex.filter(e => e.grade_id).map(e => e.grade_id);
    const schoolWide = ex.some(e => e.grade_id === null);
    let gids = [...new Set(perGrade)];
    if (schoolWide) {
      // school-wide exam sat by today's classes — every grade with active students is in scope
      gids = [...new Set([...perGrade, ...all("SELECT DISTINCT grade_id gid FROM students WHERE status='Active' AND grade_id IS NOT NULL").map(r => r.gid)])];
    }
    const grades = gids
      .map(gid => get("SELECT id, name FROM grades WHERE id=?", [gid]))
      .filter(Boolean)
      .sort((a, b) => a.id - b.id);
    return { id: y.id, name: y.name, is_current: !!y.is_current, start_date: y.start_date, end_date: y.end_date, grades };
  });
  if (!yearId || !gradeId) return res.json(ok({ years, template: { code: tpl.code, name: tpl.name, board: tpl.board }, exams: [], students: [], stats: null }));
  const ctx = _yearGradeContext(yearId, gradeId);
  if (ctx.err) return res.status(404).json(fail(ctx.err, 404));
  const { year, grade, exams, cohorts } = ctx;
  // union cohort (any exam of that year)
  const byStudent = new Map();
  for (const ex of exams) for (const c of (cohorts.get(ex.id) || [])) {
    if (!byStudent.has(c.st.id)) byStudent.set(c.st.id, { st: c.st, exams: {} });
  }
  // per-exam results incl. live rank within the cohort that sat it
  for (const ex of exams) {
    const list = (cohorts.get(ex.id) || []).slice().sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
    for (const c of list) {
      const rank = list.filter(x => (x.pct ?? -1) > (c.pct ?? -1)).length + 1;
      const entry = byStudent.get(c.st.id);
      if (entry) entry.exams[ex.id] = { exam: ex.name, percent: c.pct, obtained: c.ob, max: c.mx, grade: gradeFor(tpl, c.pct ?? 0), rank, class_size: list.length };
    }
  }
  const students = [...byStudent.values()].map(({ st, exams: exMap }) => {
    const pcts = Object.values(exMap).map(e => e.percent).filter(p => p !== null);
    const yearAvg = pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null;
    let best = null;
    for (const e of Object.values(exMap)) if (e.percent !== null && (!best || e.percent > best.percent)) best = { exam: e.exam, percent: e.percent };
    return {
      id: st.id, admission_no: st.admission_no, name: st.name, roll_no: st.roll_no,
      guardian: st.guardian, cur_grade: st.cur_grade, cur_section: st.cur_section,
      exams: exMap, year_avg: yearAvg, year_grade: yearAvg !== null ? gradeFor(tpl, yearAvg) : null,
      best_exam: best, cards: Object.keys(exMap).length,
    };
  }).sort((a, b) => (a.roll_no || 999) - (b.roll_no || 999) || String(a.name).localeCompare(String(b.name)));
  const cards = students.reduce((n, s) => n + s.cards, 0);
  const avgs = students.map(s => s.year_avg).filter(v => v !== null);
  const top = students.slice().sort((a, b) => (b.year_avg ?? -1) - (a.year_avg ?? -1))[0] || null;
  res.json(ok({
    years, year: { id: year.id, name: year.name, start_date: year.start_date, end_date: year.end_date, is_current: !!year.is_current },
    grade: { id: grade.id, name: grade.name },
    template: { code: tpl.code, name: tpl.name, board: tpl.board, scheme_note: tpl.scheme_note, scale: tpl.scale },
    exams: exams.map(e => ({ ...e, published: !!e.published, students: (cohorts.get(e.id) || []).length, entries: (cohorts.get(e.id) || []).reduce((n, c) => n + c.n, 0) })),
    students,
    stats: {
      students: students.length, exams: exams.length, cards,
      avg_percent: avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 10) / 10 : null,
      top: top ? { name: top.name, percent: top.year_avg } : null,
    },
    cohort_rule: "Historical cohorts come from the marks recorded that year — the students who actually sat each exam (wherever they study today).",
  }));
});

// Batch card builder — full A4 report-card payloads (same shape as /report-card) for
// every student × every exam of the selected year+grade, in one request.
r.get("/api/academics/report-cards/year-grade-cards", requireAuth(), (req, res) => {
  const yearId = int(req.query.year_id, 0), gradeId = int(req.query.grade_id, 0);
  const studentOnly = int(req.query.student_id, 0);
  const tpl = tplOf(String(req.query.template || "CBSE-STD"));
  if (!yearId || !gradeId) return res.status(400).json(fail("year_id and grade_id are required"));
  const ctx = _yearGradeContext(yearId, gradeId);
  if (ctx.err) return res.status(404).json(fail(ctx.err, 404));
  const { year, grade, exams, cohorts, perExamMarks } = ctx;
  const school = {
    name: get("SELECT value v FROM settings WHERE key='school.name'")?.v || "Silver Oak High School",
    code: get("SELECT value v FROM settings WHERE key='school.code'")?.v || "SOHS",
    board: get("SELECT value v FROM settings WHERE key='school.board'")?.v || "",
    affiliation_no: get("SELECT value v FROM settings WHERE key='school.affiliation_no'")?.v || "",
    address: get("SELECT value v FROM settings WHERE key='school.address'")?.v || "",
    principal: get("SELECT value v FROM settings WHERE key='school.principal'")?.v || "",
  };
  const cards = [];
  const attMemo = new Map();
  for (const exam of exams) {
    // cohort = everyone who sat it (rank/class averages come from the FULL class,
    // even when cards are generated for a single student); emit = filtered subset.
    const cohort = ((cohorts.get(exam.id) || []).slice())
      .sort((a, b) => (a.st.roll_no || 999) - (b.st.roll_no || 999) || String(a.st.name).localeCompare(String(b.st.name)));
    const emit = cohort.filter(c => !studentOnly || c.st.id === studentOnly);
    const marks = perExamMarks.get(exam.id) || [];
    const pctOf = c => c.pct ?? -1;
    const classAvg = cohort.length ? Math.round(cohort.reduce((a, c) => a + Math.max(0, pctOf(c)), 0) / cohort.length * 10) / 10 : 0;
    // subject averages over the cohort that sat this exam
    const subjectAvg = {};
    const subjIds = [...new Set(marks.map(m => m.subject_id))];
    for (const sid of subjIds) {
      const rows = marks.filter(m => m.subject_id === sid && cohort.some(c => c.st.id === m.student_id));
      if (rows.length) {
        subjectAvg[rows[0].subject_name] = Math.round((rows.reduce((a, m) => a + m.score, 0) / rows.length) * 10) / 10;
      }
    }
    // teacher attribution only for the current year (teacher_subjects is today's roster)
    const teachers = new Map();
    if (!!year.is_current) {
      for (const sid of subjIds) {
        for (const c of cohort) {
          const t = get(`SELECT u.name FROM teacher_subjects ts JOIN users u ON u.id=ts.teacher_id
            WHERE ts.subject_id=? AND ts.section_id=? LIMIT 1`, [sid, c.st.section_id]);
          if (t) { teachers.set(sid, t.name); break; }
        }
      }
    }
    for (const c of emit) {
      const mine = marks.filter(m => m.student_id === c.st.id);
      if (!mine.length) continue;
      const rank = cohort.filter(x => pctOf(x) > pctOf(c)).length + 1;
      const rc = get("SELECT rank, grade FROM report_cards WHERE student_id=? AND exam_id=?", [c.st.id, exam.id]);
      const subjects = mine.map(m => {
        const pct = m.max_score ? Math.round((m.score / m.max_score) * 1000) / 10 : null;
        return { id: m.subject_id, name: m.subject_name, code: m.code, max_marks: m.max_score, teacher: teachers.get(m.subject_id) || null, score: m.score, percent: pct, grade: gradeFor(tpl, pct ?? 0) };
      });
      const percent = c.pct ?? 0;
      const sorted = subjects.slice().sort((a, b) => (b.percent || 0) - (a.percent || 0));
      const best = sorted[0], worst = sorted[sorted.length - 1];
      const below = subjects.filter(r => r.percent !== null && r.percent < 60).map(r => r.name);
      const remarkParts = [];
      if (best) remarkParts.push(`Strongest performance in ${best.name} (${best.percent}%).`);
      if (worst && worst !== best) remarkParts.push(`Needs focused practice in ${worst.name} (${worst.percent}%).`);
      if (below.length) remarkParts.push(`Support plan recommended for ${below.join(", ")}.`);
      if (percent >= 85) remarkParts.push("An excellent term overall — keep up this standard.");
      else if (percent >= 70) remarkParts.push("A good term overall with clear room to grow.");
      else if (percent >= 50) remarkParts.push("A fair term — steady effort will lift the next one.");
      else remarkParts.push("This term needs a structured recovery plan; the class teacher will be in touch.");
      // attendance within that academic year's session dates (memoized per student)
      const att = attMemo.get(c.st.id) || get(`SELECT COUNT(*) total,
        SUM(CASE WHEN r.status='Present' THEN 1 ELSE 0 END) present
        FROM attendance_records r JOIN attendance_sessions ss ON ss.id=r.session_id
        WHERE r.student_id=? AND r.status IN ('Present','Absent','Late') AND ss.date BETWEEN ? AND ?`,
        [c.st.id, year.start_date, year.end_date]);
      if (!attMemo.has(c.st.id)) attMemo.set(c.st.id, att);
      cards.push({
        template: { code: tpl.code, name: tpl.name, board: tpl.board, scheme_note: tpl.scheme_note, scale: tpl.scale },
        school,
        exam: { id: exam.id, name: exam.name, term: exam.term, exam_date: exam.exam_date, published: !!exam.published, academic_year: year.name },
        student: {
          id: c.st.id, admission_no: c.st.admission_no, name: c.st.name, roll_no: c.st.roll_no, dob: c.st.dob, gender: c.st.gender,
          grade: grade.name, section: year.is_current ? (c.st.cur_section || "—") : year.name,
          guardian: c.st.guardian, guardian_phone: c.st.guardian_phone,
          cur_grade: c.st.cur_grade, cur_section: c.st.cur_section,
        },
        subjects,
        totals: {
          obtained: c.ob, max: c.mx, percent,
          grade: gradeFor(tpl, percent), result: tpl.result_word(percent),
          section_rank: rank, class_size: cohort.length, class_avg: classAvg,
          school_rank: rc && rc.rank && rc.rank < 900 ? rc.rank : null,
        },
        subject_avg: subjectAvg,
        attendance: att && att.total ? { present: att.present, total: att.total, rate: Math.round((att.present / att.total) * 1000) / 10 } : null,
        remark: remarkParts.join(" "),
        generated_at: new Date().toISOString(),
      });
    }
  }
  if (cards.length > 1500) return res.status(400).json(fail("Too many cards in one request — narrow the year/grade or share per student"));
  res.json(ok({ year: { id: year.id, name: year.name }, grade: { id: grade.id, name: grade.name }, template: { code: tpl.code, name: tpl.name, board: tpl.board }, count: cards.length, cards }));
});

// lesson plans (AI Studio → Lesson Plan)
r.get("/api/academics/lesson-plans", requireAuth(), (req, res) => {
  const rows = all(`SELECT lp.*, u.name teacher, sub.name subject, g.name grade, s.name section FROM lesson_plans lp
    LEFT JOIN users u ON u.id=lp.teacher_id LEFT JOIN subjects sub ON sub.id=lp.subject_id
    LEFT JOIN sections s ON s.id=lp.section_id LEFT JOIN grades g ON g.id=s.grade_id
    WHERE lp.teacher_id=? OR ? IN ('School Admin','Principal','HOD') ORDER BY lp.id DESC`, [req.user.id, req.user.role]);
  res.json(ok({ lessonPlans: rows }));
});

r.post("/api/academics/lesson-plans", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  if (!b.topic || !b.section_id || !b.subject_id) return res.status(400).json(fail("Class, subject and topic are required"));
  const id = run(`INSERT INTO lesson_plans (teacher_id,section_id,subject_id,topic,objectives,stages_json,differentiation,assessment,homework,status)
    VALUES (?,?,?,?,?,?,?,? ,?, 'Draft')`,
    [req.user.id, b.section_id, b.subject_id, b.topic, b.objectives || null, JSON.stringify(b.stages || []), b.differentiation || null, b.assessment || null, b.homework || null]).lastInsertRowid;
  audit(req.user, "CREATE", "lesson_plan", id, { topic: b.topic });
  res.json(ok({ id }));
});

r.post("/api/academics/lesson-plans/:id/submit", requireAuth(["Teacher"]), (req, res) => {
  run("UPDATE lesson_plans SET status='Submitted', submitted_at=datetime('now') WHERE id=? AND teacher_id=?", [req.params.id, req.user.id]);
  audit(req.user, "SUBMIT", "lesson_plan", req.params.id);
  res.json(ok({}));
});
r.post("/api/academics/lesson-plans/:id/review", requireAuth(["HOD", "Principal", "School Admin"]), (req, res) => {
  const decision = req.body?.decision === "approve" ? "Approved" : "Changes Requested";
  run("UPDATE lesson_plans SET status=?, reviewed_by=?, review_note=? WHERE id=?", [decision, req.user.id, req.body?.note || null, req.params.id]);
  audit(req.user, "REVIEW", "lesson_plan", req.params.id, { decision });
  res.json(ok({ status: decision }));
});
r.post("/api/academics/lesson-plans/:id/reflection", requireAuth(["Teacher"]), (req, res) => {
  run("UPDATE lesson_plans SET reflection=?, reflection_status='SUBMITTED' WHERE id=? AND teacher_id=?", [req.body?.reflection || "", req.params.id, req.user.id]);
  audit(req.user, "REFLECTION", "lesson_plan", req.params.id);
  res.json(ok({}));
});

export default r;
