// AI Academic Studio routes — Question Bank, Paper Generator, Generate from File,
// Quiz/Homework builders, Saved Papers + versions. Spec: "AI ACADEMIC STUDIO —
// Question Bank, Question Paper Generator, Quiz & Homework" (user-supplied brief).
// Design rules honoured: no silent syllabus broadening, mark mismatches visible,
// snapshots decouple saved papers from later bank edits, teacher review mandatory.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit } from "../lib/db.js";

const r = Router();
/* Africa expansion: learning areas are studio-side; the school subjects table stays untouched */
const ALL_SUBJECTS_SQL = "(SELECT id, name, code, 0 AS registry_only FROM subjects UNION ALL SELECT id, name, code, 1 AS registry_only FROM studio_subjects)";
const AUTHOR = ["Teacher", "HOD", "School Admin", "Principal"];
const REVIEWER = ["HOD", "School Admin", "Principal"];
const TYPES = ["MCQ", "Short Answer", "Long Answer", "Fill in the Blanks", "True / False", "Diagram-Based", "Numerical"];
const DIFFS = ["Easy", "Medium", "Hard"];
const DOC_TYPES = ["Previous Question Paper", "Syllabus / Chapter List", "Notes / Prose", "Mixed / Other Document"];

const j = (s, d) => { try { return JSON.parse(s ?? "null") ?? d; } catch { return d; } };

function qview(row) {
  return {
    id: row.id, code: row.code, grade_id: row.grade_id, subject_id: row.subject_id,
    node_id: row.node_id, language: row.language, question_type: row.question_type,
    question_text: row.question_text, options: j(row.options_json),
    answer_key: row.answer_key, difficulty: row.difficulty, marks: row.marks,
    status: row.status, source_type: row.source_type, has_figure: !!row.has_figure,
    created_by: row.created_by, reviewed_by: row.reviewed_by, created_at: row.created_at,
    chapter_title: row.chapter_title, topic_title: row.topic_title, grade_name: row.grade_name, subject_name: row.subject_name,
    board_code: row.board_code || null, board_name: row.board_name || null,
  };
}

// ---------- bootstrap ----------
r.get("/api/studio/bootstrap", requireAuth(), (req, res) => {
  const grades = all("SELECT id, name, board_id FROM grades ORDER BY order_no");
  const subjects = all(`SELECT id, name, code FROM ${ALL_SUBJECTS_SQL} ORDER BY id`);
  const years = all("SELECT id, name, is_current FROM academic_years ORDER BY id");
  const counts = get(`SELECT
    (SELECT COUNT(*) FROM studio_questions WHERE academic_year_id=(SELECT id FROM academic_years WHERE is_current=1)) total,
    (SELECT COUNT(*) FROM studio_questions WHERE status='Approved' AND academic_year_id=(SELECT id FROM academic_years WHERE is_current=1)) approved,
    (SELECT COUNT(*) FROM studio_questions WHERE status='Pending Review' AND academic_year_id=(SELECT id FROM academic_years WHERE is_current=1)) pending,
    (SELECT COUNT(*) FROM studio_questions WHERE status='Archived' AND academic_year_id=(SELECT id FROM academic_years WHERE is_current=1)) archived`);
  const art = get(`SELECT
    (SELECT COUNT(*) FROM studio_assessments) total,
    (SELECT COUNT(*) FROM studio_assessments WHERE artifact_type='QUESTION_PAPER') papers,
    (SELECT COUNT(*) FROM studio_assessments WHERE artifact_type='QUIZ') quizzes,
    (SELECT COUNT(*) FROM studio_assessments WHERE artifact_type='HOMEWORK') homework,
    (SELECT COUNT(*) FROM studio_source_documents) docs`);
  res.json(ok({
    grades, subjects, years, types: TYPES, difficulties: DIFFS, doc_types: DOC_TYPES,
    languages: ["English", "Hindi"],
    kpis: { ...counts, ...art },
  }));
});

// ---------- syllabus ----------
r.get("/api/studio/syllabus", requireAuth(), (req, res) => {
  const grade = Number(req.query.grade_id), subject = Number(req.query.subject_id);
  if (!grade || !subject) return res.status(400).json(fail("grade_id and subject_id are required"));
  const year = Number(req.query.academic_year_id) || get("SELECT id FROM academic_years WHERE is_current=1").id;
  const chapters = all(`SELECT * FROM studio_syllabus_nodes WHERE grade_id=? AND subject_id=? AND academic_year_id=? AND node_type='CHAPTER' ORDER BY order_no`, [grade, subject, year]);
  const topics = all(`SELECT * FROM studio_syllabus_nodes WHERE grade_id=? AND subject_id=? AND academic_year_id=? AND node_type='TOPIC' ORDER BY order_no`, [grade, subject, year]);
  const tree = chapters.map(c => ({ ...c, topics: topics.filter(t => t.parent_id === c.id).map(t => ({ ...t, subtopics: [] })) }));
  res.json(ok({ chapters: tree }));
});

// ---------- question bank ----------
r.get("/api/studio/questions", requireAuth(), (req, res) => {
  const { grade_id, subject_id, node_id, chapter_id, question_type, difficulty, status, language, source_type, search, academic_year_id } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Number(req.query.limit) || 25);
  const where = ["1=1"], params = [];
  /* Task 40: the bank is ingested per academic year — the bank tab renders one year
     at a time (default current year) so per-year copies never appear as duplicates */
  const bankYear = Number(academic_year_id) || get("SELECT id FROM academic_years WHERE is_current=1")?.id;
  where.push("s.academic_year_id=?"); params.push(bankYear);
  if (grade_id) { where.push("s.grade_id=?"); params.push(Number(grade_id)); }
  if (subject_id) { where.push("s.subject_id=?"); params.push(Number(subject_id)); }
  if (language) { where.push("s.language=?"); params.push(language); }
  if (question_type) { where.push("s.question_type=?"); params.push(question_type); }
  if (difficulty) { where.push("s.difficulty=?"); params.push(difficulty); }
  if (status) { where.push("s.status=?"); params.push(status); }
  if (source_type) { where.push("s.source_type=?"); params.push(source_type); }
  if (search) { where.push("(s.question_text LIKE ? OR s.code LIKE ?)"); params.push(`%${search}%`, `%${search}%`); }
  if (chapter_id) { where.push("n.parent_id=?"); params.push(Number(chapter_id)); }
  else if (node_id) {
    const node = get("SELECT * FROM studio_syllabus_nodes WHERE id=?", [Number(node_id)]);
    if (node) {
      if (node.node_type === "CHAPTER") { where.push("n.parent_id=?"); params.push(node.id); }
      else if (node.node_type === "TOPIC") { where.push("s.node_id=?"); params.push(node.id); }
      else { where.push("s.node_id=?"); params.push(node.id); }
    }
  }
  const total = get(`SELECT COUNT(*) c FROM studio_questions s JOIN studio_syllabus_nodes n ON s.node_id=n.id WHERE ${where.join(" AND ")}`, params).c;
  const rows = all(`SELECT s.*, n.title topic_title, cp.title chapter_title, g.name grade_name, g.board_id grade_board_id, sub.name subject_name,
      b.code board_code, b.name board_name
    FROM studio_questions s
    JOIN studio_syllabus_nodes n ON s.node_id=n.id
    LEFT JOIN studio_syllabus_nodes cp ON n.parent_id=cp.id
    LEFT JOIN (SELECT id, name, board_id FROM grades UNION ALL SELECT id, name, board_id FROM studio_grades) g ON g.id=s.grade_id
    LEFT JOIN (SELECT id, code, name FROM boards UNION ALL SELECT id, code, name FROM studio_boards) b ON b.id=g.board_id
    LEFT JOIN ${ALL_SUBJECTS_SQL} sub ON sub.id=s.subject_id
    WHERE ${where.join(" AND ")} ORDER BY s.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  res.json(ok({ rows: rows.map(qview), total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }));
});

function validateQuestion(b) {
  const errors = [];
  if (!b.question_text || !String(b.question_text).trim()) errors.push("Question text is required");
  if (!TYPES.includes(b.question_type)) errors.push("Unknown question type");
  if (!(b.marks > 0)) errors.push("Marks must be a positive number");
  if (b.question_type === "MCQ") {
    const opts = Array.isArray(b.options) ? b.options.filter(o => o && String(o).trim()) : [];
    if (opts.length < 2) errors.push("MCQ needs at least two options");
    if (!b.answer_key) errors.push("MCQ needs an answer key");
  }
  if (b.question_type === "Fill in the Blanks" && !String(b.question_text).includes("____"))
    errors.push("Fill in the Blanks needs a ______ blank in the sentence");
  if (b.question_type === "True / False" && !["True", "False"].includes(b.answer_key))
    errors.push("True / False answer key must be True or False");
  return errors;
}

r.post("/api/studio/questions", requireAuth(AUTHOR), (req, res) => {
  const b = req.body || {};
  const errors = validateQuestion(b);
  if (errors.length) return res.status(400).json(fail(errors.join("; ")));
  if (!b.grade_id || !b.subject_id || !b.node_id) return res.status(400).json(fail("Grade, subject and a syllabus node are required"));
  const n = get("SELECT * FROM studio_syllabus_nodes WHERE id=?", [Number(b.node_id)]);
  if (!n) return res.status(400).json(fail("Syllabus node not found"));
  /* Task 40: codes sequence from the numeric MAX (COUNT-based numbering collides
     once the bank spans multiple academic years) */
  const next = get("SELECT COALESCE(MAX(CAST(SUBSTR(code,4) AS INTEGER)),0)+1 c FROM studio_questions").c;
  const id = run(`INSERT INTO studio_questions (code, grade_id, subject_id, academic_year_id, node_id, language, question_type, question_text, options_json, answer_key, difficulty, marks, status, source_type, has_figure, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'Pending Review', 'Teacher Edited', ?, ?, datetime('now'))`,
    [`QB-${String(next).padStart(4, "0")}`, Number(b.grade_id), Number(b.subject_id), n.academic_year_id, Number(b.node_id),
      b.language || "English", b.question_type, String(b.question_text).trim(),
      Array.isArray(b.options) ? JSON.stringify(b.options) : null, b.answer_key || null,
      b.difficulty || "Medium", Number(b.marks), b.has_figure ? 1 : 0, req.user.name]).lastInsertRowid;
  audit(req.user, "STUDIO_Q_CREATE", "studio_question", id, { type: b.question_type });
  res.json(ok({ id, status: "Pending Review", note: "Created in Pending Review — an authorized reviewer must approve it before it can enter a published paper." }));
});

r.post("/api/studio/questions/import", requireAuth(AUTHOR), (req, res) => {
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || !rows.length) return res.status(400).json(fail("rows[] is required"));
  const accepted = [], rejected = [];
  let next = get("SELECT COALESCE(MAX(CAST(SUBSTR(code,4) AS INTEGER)),0) c FROM studio_questions").c;
  for (const row of rows) {
    const errors = validateQuestion(row);
    if (!row.grade_id || !row.subject_id || !row.node_id) errors.push("Missing grade/subject/node");
    if (errors.length) { rejected.push({ row, errors }); continue; }
    next += 1;
    run(`INSERT INTO studio_questions (code, grade_id, subject_id, academic_year_id, node_id, language, question_type, question_text, options_json, answer_key, difficulty, marks, status, source_type, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'Pending Review','Bulk Import', ?, datetime('now'))`,
      [`QB-${String(next).padStart(4, "0")}`, Number(row.grade_id), Number(row.subject_id), get("SELECT academic_year_id FROM studio_syllabus_nodes WHERE id=?", [Number(row.node_id)]).academic_year_id || null,
        Number(row.node_id), row.language || "English", row.question_type, String(row.question_text).trim(),
        Array.isArray(row.options) ? JSON.stringify(row.options) : null, row.answer_key || null,
        row.difficulty || "Medium", Number(row.marks), req.user.name]);
    accepted.push(1);
  }
  audit(req.user, "STUDIO_Q_IMPORT", "studio_question", 0, { accepted: accepted.length, rejected: rejected.length });
  res.json(ok({ accepted: accepted.length, rejected, note: "Imported questions start in Pending Review." }));
});

r.patch("/api/studio/questions/:id", requireAuth(AUTHOR), (req, res) => {
  const q = get("SELECT * FROM studio_questions WHERE id=?", [req.params.id]);
  if (!q) return res.status(404).json(fail("Question not found", 404));
  const b = req.body || {};
  const merged = { ...q, options: j(q.options_json), ...b };
  const errors = validateQuestion(merged);
  if (errors.length) return res.status(400).json(fail(errors.join("; ")));
  run(`UPDATE studio_questions SET question_type=?, question_text=?, options_json=?, answer_key=?, difficulty=?, marks=?, language=?, has_figure=?, node_id=? WHERE id=?`,
    [merged.question_type, String(merged.question_text).trim(), Array.isArray(merged.options) ? JSON.stringify(merged.options) : null,
      merged.answer_key || null, merged.difficulty || "Medium", Number(merged.marks), merged.language || "English",
      merged.has_figure ? 1 : 0, Number(merged.node_id), q.id]);
  // a bank edit returns the question to review; papers already saved keep their snapshots
  run("UPDATE studio_questions SET status='Pending Review', reviewed_by=NULL WHERE id=?", [q.id]);
  audit(req.user, "STUDIO_Q_EDIT", "studio_question", q.id, { was: q.question_text?.slice(0, 60) });
  res.json(ok({ id: q.id, status: "Pending Review", note: "Edited question returns to Pending Review. Saved papers are unaffected (they keep their own snapshots)." }));
});

r.post("/api/studio/questions/:id/review", requireAuth(REVIEWER), (req, res) => {
  const q = get("SELECT * FROM studio_questions WHERE id=?", [req.params.id]);
  if (!q) return res.status(404).json(fail("Question not found", 404));
  const decision = req.body?.decision;
  const allowed = { approve: "Approved", request_changes: "Pending Review", archive: "Archived" };
  if (!allowed[decision]) return res.status(400).json(fail("decision must be approve | request_changes | archive"));
  run("UPDATE studio_questions SET status=?, reviewed_by=? WHERE id=?", [allowed[decision], req.user.name, q.id]);
  audit(req.user, `STUDIO_Q_${decision.toUpperCase()}`, "studio_question", q.id, { comment: req.body?.comment || "" });
  res.json(ok({ status: allowed[decision] }));
});

// ---------- paper generation ----------
r.post("/api/studio/papers/search-questions", requireAuth(), (req, res) => {
  const c = req.body || {};
  if (!c.grade_id || !c.subject_id) return res.status(400).json(fail("grade_id and subject_id are required"));
  const where = ["s.grade_id=?", "s.subject_id=?", "s.status='Approved'"], params = [Number(c.grade_id), Number(c.subject_id)];
  if (c.language) { where.push("s.language=?"); params.push(c.language); }
  if (Array.isArray(c.types) && c.types.length) { where.push("s.question_type IN (" + c.types.map(() => "?").join(",") + ")"); params.push(...c.types); }
  if (Array.isArray(c.difficulties) && c.difficulties.length) { where.push("s.difficulty IN (" + c.difficulties.map(() => "?").join(",") + ")"); params.push(...c.difficulties); }
  // syllabus scope: chapters[] / topics[] / subtopics[] — never silently broadened
  if (Array.isArray(c.subtopics) && c.subtopics.length) { where.push("s.node_id IN (" + c.subtopics.map(() => "?").join(",") + ")"); params.push(...c.subtopics.map(Number)); }
  else if (Array.isArray(c.topics) && c.topics.length) { where.push("s.node_id IN (" + c.topics.map(() => "?").join(",") + ")"); params.push(...c.topics.map(Number)); }
  else if (Array.isArray(c.chapters) && c.chapters.length) {
    where.push("n.parent_id IN (" + c.chapters.map(() => "?").join(",") + ")");
    params.push(...c.chapters.map(Number));
  } else if (c.node_id) {
    const n = get("SELECT * FROM studio_syllabus_nodes WHERE id=?", [Number(c.node_id)]);
    if (n?.node_type === "CHAPTER") { where.push("n.parent_id=?"); params.push(n.id); }
    else if (n) { where.push("s.node_id=?"); params.push(n.id); }
  }
  const rows = all(`SELECT s.*, n.title topic_title, cp.title chapter_title, g.name grade_name, sub.name subject_name
    FROM studio_questions s
    JOIN studio_syllabus_nodes n ON s.node_id=n.id
    LEFT JOIN studio_syllabus_nodes cp ON n.parent_id=cp.id
    LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN ${ALL_SUBJECTS_SQL} sub ON sub.id=s.subject_id
    WHERE ${where.join(" AND ")} ORDER BY s.marks, s.id`, params);
  res.json(ok({ rows: rows.map(qview), scope_note: "Only approved questions inside the selected syllabus scope are returned. The scope is never silently broadened." }));
});

function validateSelection(items, targetMarks, targetCount) {
  const errors = [], warnings = [];
  const seen = new Set();
  let total = 0; const byType = {}, byDiff = {};
  for (const it of items || []) {
    if (seen.has(it.question_id)) { errors.push(`Duplicate question #${it.question_id} selected more than once`); continue; }
    seen.add(it.question_id);
    const q = get("SELECT * FROM studio_questions WHERE id=?", [Number(it.question_id)]);
    if (!q) { errors.push(`Question #${it.question_id} not found`); continue; }
    if (q.status !== "Approved") errors.push(`Question ${q.code} is ${q.status} — unapproved questions cannot enter a published paper unless explicitly approved`);
    if (!(it.marks > 0)) errors.push(`Question ${q.code} has invalid marks`);
    total += Number(it.marks) || 0;
    byType[q.question_type] = (byType[q.question_type] || 0) + 1;
    byDiff[q.difficulty] = (byDiff[q.difficulty] || 0) + 1;
  }
  if (targetMarks > 0) {
    if (total !== Number(targetMarks)) warnings.push(`Selected marks ${total} do not match the target ${targetMarks} (difference ${Math.abs(total - targetMarks)})`);
  }
  if (targetCount > 0 && items.length !== targetCount) warnings.push(`Selected ${items.length} of the target ${targetCount} questions`);
  return { errors, warnings, computed: { count: (items || []).length, total_marks: total, by_type: byType, by_difficulty: byDiff } };
}

r.post("/api/studio/papers/validate-selection", requireAuth(), (req, res) => {
  const { items, target_marks, target_count } = req.body || {};
  if (!Array.isArray(items)) return res.status(400).json(fail("items[] is required"));
  res.json(ok(validateSelection(items, target_marks, target_count)));
});

function snapshotOf(q) {
  return JSON.stringify({
    code: q.code, type: q.question_type, text: q.question_text,
    options: j(q.options_json), answer_key: q.answer_key, difficulty: q.difficulty,
    language: q.language, has_figure: !!q.has_figure, source: q.source_type,
    node: get("SELECT title FROM studio_syllabus_nodes WHERE id=?", [q.node_id])?.title || null,
  });
}

r.post("/api/studio/papers", requireAuth(AUTHOR), (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.grade_id || !b.subject_id) return res.status(400).json(fail("Title, grade and subject are required"));
  if (!Array.isArray(b.sections) || !b.sections.length) return res.status(400).json(fail("At least one section with items is required"));
  const items = b.sections.flatMap(s => s.items || []);
  const v = validateSelection(items, b.target_marks, b.target_count);
  if (v.errors.length) return res.status(400).json(fail(`Validation failed: ${v.errors.join("; ")}`));
  const year = b.academic_year_id || get("SELECT id FROM academic_years WHERE is_current=1").id;
  const an = get("SELECT COUNT(*) c FROM studio_assessments").c + 1;
  const total = v.computed.total_marks;
  const id = run(`INSERT INTO studio_assessments (artifact_no, artifact_type, title, grade_id, subject_id, academic_year_id, language, total_marks, duration_minutes, status, source_artifact_id, config_json, instructions, paper_date, created_by, updated_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?, 'Draft', NULL, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
    [`ASM-2026-${String(an).padStart(4, "0")}`, "QUESTION_PAPER", b.title, Number(b.grade_id), Number(b.subject_id), year,
      b.language || "English", total, b.duration_minutes || null, JSON.stringify(b.config || {}),
      b.instructions || "", b.paper_date || null, req.user.name, req.user.name]).lastInsertRowid;
  let order = 0;
  for (const [si, s] of b.sections.entries()) {
    const secId = run("INSERT INTO studio_sections (artifact_id, title, display_order, instructions) VALUES (?,?,?,?)",
      [id, s.title || `Section ${si + 1}`, si + 1, s.instructions || ""]).lastInsertRowid;
    for (const it of s.items || []) {
      const q = get("SELECT * FROM studio_questions WHERE id=?", [Number(it.question_id)]);
      if (!q) continue;
      order += 1;
      run("INSERT INTO studio_items (artifact_id, section_id, question_id, snapshot_json, question_type, marks, display_order, source_reference, edited_after_selection) VALUES (?,?,?,?,?,?,?,?,0)",
        [id, secId, q.id, snapshotOf(q), q.question_type, Number(it.marks) || q.marks, order, `${q.source_type} · ${q.code}`]);
    }
  }
  const snap = JSON.stringify({ title: b.title, sections: b.sections.length, items: items.length, total });
  run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,?,?,'Initial assembly',?,datetime('now'))", [id, 1, snap, req.user.name]);
  audit(req.user, "STUDIO_PAPER_CREATE", "studio_assessment", id, { title: b.title, items: items.length, total });
  res.json(ok({ id, artifact_no: `ASM-2026-${String(an).padStart(4, "0")}`, total_marks: total, validation: v, status: "Draft" }));
});

// ---------- assessments (Saved Papers) ----------
function artView(a, withItems) {
  const g = get("SELECT name FROM (SELECT id, name FROM grades UNION ALL SELECT id, name FROM studio_grades) WHERE id=?", [a.grade_id]);
  const sub = get(`SELECT name FROM ${ALL_SUBJECTS_SQL} WHERE id=?`, [a.subject_id]);
  const ay = get("SELECT name FROM academic_years WHERE id=?", [a.academic_year_id]);
  const nodes = a.artifact_type ? all(`SELECT DISTINCT n.title FROM studio_items i
    JOIN studio_syllabus_nodes n ON n.id = (SELECT node_id FROM studio_questions q WHERE q.id = i.question_id)
    WHERE i.artifact_id=?`, [a.id]) : [];
  const out = {
    ...a, grade_name: g?.name, subject_name: sub?.name, year_name: ay?.name,
    config: j(a.config_json, {}), chapters: nodes.map(n => n.title),
  };
  if (withItems) {
    out.sections = all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [a.id]).map(s => ({
      ...s,
      items: all("SELECT * FROM studio_items WHERE section_id=? ORDER BY display_order", [s.id]).map(it => ({
        ...it, snapshot: j(it.snapshot_json, {}), bank: it.question_id ? get("SELECT * FROM studio_questions WHERE id=?", [it.question_id]) : null,
      })),
    }));
    out.versions = all("SELECT * FROM studio_versions WHERE artifact_id=? ORDER BY version_number DESC", [a.id]);
  }
  return out;
}

r.get("/api/studio/assessments", requireAuth(), (req, res) => {
  const { artifact_type, grade_id, subject_id, status, search } = req.query;
  const where = ["1=1"], params = [];
  if (artifact_type) { where.push("a.artifact_type=?"); params.push(artifact_type); }
  if (grade_id) { where.push("a.grade_id=?"); params.push(Number(grade_id)); }
  if (subject_id) { where.push("a.subject_id=?"); params.push(Number(subject_id)); }
  if (status) { where.push("a.status=?"); params.push(status); }
  if (search) { where.push("(a.title LIKE ? OR a.artifact_no LIKE ?)"); params.push(`%${search}%`, `%${search}%`); }
  const rows = all(`SELECT a.* FROM studio_assessments a WHERE ${where.join(" AND ")} ORDER BY a.updated_at DESC`, params);
  res.json(ok({ rows: rows.map(a => artView(a, false)) }));
});

r.get("/api/studio/assessments/:id", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  res.json(ok({ artifact: artView(a, true) }));
});

r.patch("/api/studio/assessments/:id", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  const b = req.body || {};
  if (b.status) {
    const allowedStatus = ["Draft", "Ready for Review", "Approved"];
    if (!allowedStatus.includes(b.status)) return res.status(400).json(fail(`status must be one of: ${allowedStatus.join(" | ")} (use /archive for archiving)`));
    run("UPDATE studio_assessments SET status=?, updated_by=?, updated_at=datetime('now') WHERE id=?", [b.status, req.user.name, a.id]);
    audit(req.user, "STUDIO_ASSESSMENT_STATUS", "studio_assessment", a.id, { status: b.status });
  }
  if (b.title || b.instructions || b.config || b.duration_minutes !== undefined || b.paper_date !== undefined || b.language) {
    run(`UPDATE studio_assessments SET title=?, instructions=?, config_json=?, duration_minutes=?, paper_date=?, language=?, updated_by=?, updated_at=datetime('now') WHERE id=?`,
      [b.title ?? a.title, b.instructions ?? a.instructions, JSON.stringify({ ...j(a.config_json, {}), ...(b.config || {}) }),
        b.duration_minutes ?? a.duration_minutes, b.paper_date ?? a.paper_date, b.language ?? a.language, req.user.name, a.id]);
  }
  let relaid = false, edited = 0;
  if (Array.isArray(b.sections)) {
    const items = b.sections.flatMap(s => s.items || []);
    const v = validateSelection(items, b.target_marks, b.target_count);
    if (v.errors.length) return res.status(400).json(fail(`Validation failed: ${v.errors.join("; ")}`));
    run("DELETE FROM studio_items WHERE artifact_id=?", [a.id]);
    run("DELETE FROM studio_sections WHERE artifact_id=?", [a.id]);
    let order = 0;
    for (const [si, s] of b.sections.entries()) {
      const secId = run("INSERT INTO studio_sections (artifact_id, title, display_order, instructions) VALUES (?,?,?,?)",
        [a.id, s.title || `Section ${si + 1}`, si + 1, s.instructions || ""]).lastInsertRowid;
      for (const it of s.items || []) {
        const q = it.question_id ? get("SELECT * FROM studio_questions WHERE id=?", [Number(it.question_id)]) : null;
        // carry a supplied edited snapshot (paper-specific edit) or snapshot the bank question
        const snap = it.snapshot ? JSON.stringify(it.snapshot) : q ? snapshotOf(q) : null;
        if (it.snapshot && q) {
          const bankSnap = JSON.parse(snapshotOf(q));
          const given = it.snapshot;
          if (given.text !== bankSnap.text || Number(given.marks ?? it.marks) !== q.marks) edited += 1;
        }
        order += 1;
        run("INSERT INTO studio_items (artifact_id, section_id, question_id, snapshot_json, question_type, marks, display_order, source_reference, edited_after_selection) VALUES (?,?,?,?,?,?,?,?,?)",
          [a.id, secId, q?.id ?? null, snap, it.question_type || q?.question_type, Number(it.marks) || q?.marks || 0, order,
            it.source_reference || (q ? `${q.source_type} · ${q.code}` : "Paper-specific"), it.snapshot ? 1 : 0]);
      }
    }
    const total = b.sections.reduce((t, s) => t + (s.items || []).reduce((x, i) => x + (Number(i.marks) || 0), 0), 0);
    run("UPDATE studio_assessments SET total_marks=?, updated_by=?, updated_at=datetime('now') WHERE id=?", [total, req.user.name, a.id]);
    relaid = true;
  }
  const last = get("SELECT MAX(version_number) v FROM studio_versions WHERE artifact_id=?", [a.id]).v || 0;
  const snap = JSON.stringify({ title: b.title ?? a.title, changed: relaid ? "sections" : "metadata" });
  run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,?,?,?,?,datetime('now'))",
    [a.id, last + 1, snap, b.change_summary || (relaid ? `Items updated${edited ? ` (${edited} edited after selection)` : ""}` : "Metadata updated"), req.user.name]);
  audit(req.user, "STUDIO_ASSESSMENT_EDIT", "studio_assessment", a.id, { relaid, edited });
  res.json(ok({ id: a.id, version: last + 1 }));
});

r.post("/api/studio/assessments/:id/validate", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  const sections = all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [a.id]);
  const items = [];
  for (const s of sections) items.push(...all("SELECT * FROM studio_items WHERE section_id=?", [s.id]));
  const v = validateSelection(items.map(i => ({ question_id: i.question_id, marks: i.marks })), a.total_marks, null);
  const structural = [];
  const sum = items.reduce((t, i) => t + Number(i.marks), 0);
  if (sum !== a.total_marks) structural.push(`Stored total ${a.total_marks} differs from item sum ${sum}`);
  if (!items.length) structural.push("Paper has no items");
  if (!a.title) structural.push("Paper has no title");
  res.json(ok({ errors: v.errors, warnings: v.warnings, structural, computed: v.computed }));
});

function convert(a, toType, req, res) {
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  if (a.artifact_type !== "QUESTION_PAPER") return res.status(400).json(fail("Conversion starts from a question paper"));
  const an = get("SELECT COUNT(*) c FROM studio_assessments").c + 1;
  const defaults = toType === "QUIZ"
    ? { assessment_type: "Practice Quiz", shuffle_questions: true, shuffle_options: true, attempts: 1, duration: 15 }
    : { assessment_type: "Homework", assigned_date: new Date().toISOString().slice(0, 10), due_date: null, submission_method: "Notebook — in class", teacher_notes: "" };
  const cfg = { ...defaults, ...(req.body?.config || {}) };
  const id = run(`INSERT INTO studio_assessments (artifact_no, artifact_type, title, grade_id, subject_id, academic_year_id, language, total_marks, duration_minutes, status, source_artifact_id, config_json, instructions, paper_date, created_by, updated_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?, 'Draft', ?, ?, ?, NULL, ?, ?, datetime('now'), datetime('now'))`,
    [`ASM-2026-${String(an).padStart(4, "0")}`, toType, `${a.title} — ${toType === "QUIZ" ? "Quiz" : "Homework"}`,
      a.grade_id, a.subject_id, a.academic_year_id, a.language, a.total_marks,
      toType === "QUIZ" ? (cfg.duration || 15) : null, a.id, JSON.stringify(cfg), a.instructions,
      req.user.name, req.user.name]).lastInsertRowid;
  const oldSecs = all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [a.id]);
  for (const s of oldSecs) {
    const secId = run("INSERT INTO studio_sections (artifact_id, title, display_order, instructions) VALUES (?,?,?,?)", [id, s.title, s.display_order, s.instructions]).lastInsertRowid;
    for (const it of all("SELECT * FROM studio_items WHERE section_id=? ORDER BY display_order", [s.id])) {
      run("INSERT INTO studio_items (artifact_id, section_id, question_id, snapshot_json, question_type, marks, display_order, source_reference, edited_after_selection) VALUES (?,?,?,?,?,?,?,?,?)",
        [id, secId, it.question_id, it.snapshot_json, it.question_type, it.marks, it.display_order, it.source_reference, it.edited_after_selection]);
    }
  }
  run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,1,?,?,?,datetime('now'))",
    [id, JSON.stringify({ from: a.artifact_no, items: 0 }), `Converted from paper ${a.artifact_no} — items snapshotted, source paper untouched`, req.user.name]);
  audit(req.user, `STUDIO_CONVERT_${toType}`, "studio_assessment", id, { from: a.id });
  res.json(ok({ id, artifact_no: `ASM-2026-${String(an).padStart(4, "0")}`, source_artifact_id: a.id, type: toType, note: "Conversion creates a NEW artifact linked to the source paper. The source paper is never modified." }));
}

r.post("/api/studio/assessments/:id/convert-to-quiz", requireAuth(AUTHOR), (req, res) => convert(get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]), "QUIZ", req, res));
r.post("/api/studio/assessments/:id/convert-to-homework", requireAuth(AUTHOR), (req, res) => convert(get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]), "HOMEWORK", req, res));

r.patch("/api/studio/assessments/:id/quiz-config", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  if (a.artifact_type !== "QUIZ") return res.status(400).json(fail("Not a quiz"));
  const b = req.body || {};
  if (b.duration !== undefined && !(Number(b.duration) > 0) && b.duration !== null) return res.status(400).json(fail("Quiz duration must be positive when timed"));
  const cfg = { ...j(a.config_json, {}), ...b, assessment_type: "Quiz" };
  run("UPDATE studio_assessments SET config_json=?, duration_minutes=?, updated_by=?, updated_at=datetime('now') WHERE id=?",
    [JSON.stringify(cfg), b.duration ?? a.duration_minutes, req.user.name, a.id]);
  audit(req.user, "STUDIO_QUIZ_CONFIG", "studio_assessment", a.id, b);
  res.json(ok({ config: cfg }));
});

r.patch("/api/studio/assessments/:id/homework-config", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  if (a.artifact_type !== "HOMEWORK") return res.status(400).json(fail("Not homework"));
  const b = req.body || {};
  const cfg = { ...j(a.config_json, {}), ...b, assessment_type: "Homework" };
  if (cfg.due_date && cfg.assigned_date && cfg.due_date < cfg.assigned_date)
    return res.status(400).json(fail("Due date cannot be earlier than the assigned date"));
  run("UPDATE studio_assessments SET config_json=?, updated_by=?, updated_at=datetime('now') WHERE id=?",
    [JSON.stringify(cfg), req.user.name, a.id]);
  audit(req.user, "STUDIO_HOMEWORK_CONFIG", "studio_assessment", a.id, b);
  res.json(ok({ config: cfg }));
});

r.get("/api/studio/assessments/:id/versions", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  res.json(ok({ versions: all("SELECT * FROM studio_versions WHERE artifact_id=? ORDER BY version_number DESC", [a.id]) }));
});

r.post("/api/studio/assessments/:id/duplicate", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  const an = get("SELECT COUNT(*) c FROM studio_assessments").c + 1;
  const id = run(`INSERT INTO studio_assessments (artifact_no, artifact_type, title, grade_id, subject_id, academic_year_id, language, total_marks, duration_minutes, status, source_artifact_id, config_json, instructions, paper_date, created_by, updated_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?, 'Draft', ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
    [`ASM-2026-${String(an).padStart(4, "0")}`, a.artifact_type, `Copy of ${a.title}`, a.grade_id, a.subject_id, a.academic_year_id,
      a.language, a.total_marks, a.duration_minutes, a.source_artifact_id, a.config_json, a.instructions, a.paper_date, req.user.name, req.user.name]).lastInsertRowid;
  for (const s of all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [a.id])) {
    const secId = run("INSERT INTO studio_sections (artifact_id, title, display_order, instructions) VALUES (?,?,?,?)", [id, s.title, s.display_order, s.instructions]).lastInsertRowid;
    for (const it of all("SELECT * FROM studio_items WHERE section_id=? ORDER BY display_order", [s.id])) {
      run("INSERT INTO studio_items (artifact_id, section_id, question_id, snapshot_json, question_type, marks, display_order, source_reference, edited_after_selection) VALUES (?,?,?,?,?,?,?,?,?)",
        [id, secId, it.question_id, it.snapshot_json, it.question_type, it.marks, it.display_order, it.source_reference, it.edited_after_selection]);
    }
  }
  run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,1,?,'Duplicated',?,datetime('now'))", [id, JSON.stringify({ from: a.artifact_no }), req.user.name]);
  audit(req.user, "STUDIO_ASSESSMENT_DUPLICATE", "studio_assessment", id, { from: a.id });
  res.json(ok({ id }));
});

r.post("/api/studio/assessments/:id/archive", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  run("UPDATE studio_assessments SET status='Archived', updated_by=?, updated_at=datetime('now') WHERE id=?", [req.user.name, a.id]);
  audit(req.user, "STUDIO_ASSESSMENT_ARCHIVE", "studio_assessment", a.id, { title: a.title });
  res.json(ok({ status: "Archived", note: "Archiving a saved paper never deletes the underlying Question Bank records." }));
});

// print layout — student-facing (no answer keys unless explicitly requested by staff preview)
r.get("/api/studio/assessments/:id/print", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Assessment not found", 404));
  const includeAnswers = req.query.answers === "1";
  const sections = all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [a.id]).map(s => ({
    title: s.title, instructions: s.instructions,
    items: all("SELECT * FROM studio_items WHERE section_id=? ORDER BY display_order", [s.id]).map(it => {
      const snap = j(it.snapshot_json, {});
      return {
        no: it.display_order, type: it.question_type, text: snap.text || it.snapshot_text || "",
        options: snap.options || null, marks: it.marks,
        figure: snap.has_figure ? "Draw the required figure with a pencil." : null,
        answer_key: includeAnswers ? snap.answer_key : undefined,
      };
    }),
  }));
  const sum = sections.reduce((t, s) => t + s.items.reduce((x, i) => x + Number(i.marks), 0), 0);
  res.json(ok({
    layout: {
      school: "Silver Oak High School",
      board: "CBSE", exam: a.title, class: artView(a, false).grade_name,
      subject: artView(a, false).subject_name, year: artView(a, false).year_name,
      date: a.paper_date, duration: a.duration_minutes ? `${a.duration_minutes} minutes` : null,
      max_marks: a.total_marks, computed_marks: sum,
      language: a.language, instructions: a.instructions,
      student_fields: "Name ____________________  Roll No. ________  Section ______",
      footer: "Silver Oak High School · generated via AI Academic Studio",
      sections,
    },
    validation: sum === a.total_marks ? { ok: true } : { ok: false, note: `Item marks sum ${sum} differs from stored total ${a.total_marks}` },
  }));
});

// ---------- generate from file ----------
const ALLOWED_EXT = ["PDF", "DOCX", "DOC", "TXT", "MD", "JPG", "JPEG", "PNG", "WEBP"];
const MAX_KB = 20480;

export function classify(text, filename) {
  const lines = (text || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const qLines = lines.filter(l => /^(q?\d+[\.\)]|[ivx]+\.)\s/i.test(l) || /\((\d+)\s*marks?\)|\[(\d+)\]/i.test(l));
  const marksHits = (text || "").match(/\((\d+)\s*marks?\)|\[(\d+)\]/gi) || [];
  const listy = lines.filter(l => l.length < 60).length / Math.max(1, lines.length);
  const avgLen = lines.length ? (text || "").length / lines.length : 0;
  const low = (filename + " " + text).toLowerCase();
  if (qLines.length >= 3 && marksHits.length >= 2)
    return { type: "Previous Question Paper", confidence: Math.min(0.95, 0.75 + qLines.length * 0.02), structure: { pages: 1, question_count: qLines.length, has_sections: /section\s+[a-d]/i.test(text || ""), marks_found: marksHits.length } };
  if (/(syllabus|chapter list|curriculum)/i.test(low) && listy > 0.5)
    return { type: "Syllabus / Chapter List", confidence: 0.92, structure: { chapters_detected: (text || "").split(/\r?\n/).filter(l => /^(chapter|unit)\s/i.test(l.trim())).length, lines_total: lines.length } };
  if (avgLen > 90 && qLines.length < 2 && listy < 0.45)
    return { type: "Notes / Prose", confidence: 0.74, structure: { paragraphs: (text || "").split(/\n\s*\n/).length, sentences: ((text || "").match(/[.!?]/g) || []).length, warning: "Notes-based generation may have uneven topic coverage." } };
  return { type: "Mixed / Other Document", confidence: 0.55, structure: { question_like: qLines.length, list_ratio: Math.round(listy * 100) } };
}

function extract(doc, confirmed) {
  const text = doc.text_content || "";
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (confirmed === "Previous Question Paper") {
    const items = [];
    for (const l of lines) {
      if (!/^(q?\d+[\.\)]|[ivx]+\.)\s/i.test(l) && !/\((\d+)\s*marks?\)|\[(\d+)\]/i.test(l)) continue;
      const noM = l.match(/^(q?)(\d+)[\.\)]\s*(.*)$/i);
      const marksM = l.match(/\((\d+)\s*marks?\)|\[(\d+)\]/i);
      const body = noM ? noM[3] : l;
      items.push({
        no: noM ? Number(noM[2]) : items.length + 1,
        text: body.replace(/\((\d+)\s*marks?\)|\[(\d+)\]/i, "").trim(),
        marks: marksM ? Number(marksM[1] || marksM[2]) : null,
        illegible: /\[illegible\]/i.test(body),
        verbatim: true,
        note: /\[illegible\]/i.test(body) ? "Flagged: source illegible — correction required; the system never invents missing text." : null,
      });
    }
    return { kind: "questions", items, note: "Extraction preserves original wording, numbering and marks verbatim. Illegible parts are flagged, never fabricated." };
  }
  if (confirmed === "Syllabus / Chapter List") {
    const chapters = [];
    let cur = null;
    for (const l of lines) {
      const chM = l.match(/^(?:chapter|unit)\s+[\dIVX]+[\.:]?\s+(.+)$/i);
      if (chM) { cur = { title: chM[1], topics: [] }; chapters.push(cur); continue; }
      if (cur && l.length > 2 && l.length < 60 && !/^(chapter|unit)/i.test(l)) cur.topics.push(l.replace(/^[-•*]\s*/, ""));
    }
    return { kind: "syllabus", chapters, note: "Chapter hierarchy extracted verbatim. Generation will only use confirmed chapters/topics." };
  }
  if (confirmed === "Notes / Prose") {
    const sentences = (text.match(/[^.!?]+[.!?]/g) || []).map(s => s.trim());
    const concepts = sentences.filter(s => /\b(is a|is an|are called|consists of|means|refers to|is defined as)\b/i.test(s));
    return {
      kind: "concepts", concepts: concepts.slice(0, 40), sentences: sentences.length,
      coverage_warning: "The paper may have uneven topic coverage — questions are grounded only in the provided notes.",
      note: "Explicit statements were separated from inferred context; teacher confirmation is required before generating.",
    };
  }
  // mixed
  return {
    kind: "mixed",
    segments: [
      { segment: lines.filter(l => /^(q?\d+[\.\)])\s/i.test(l)).slice(0, 10), suggested: "Previous Question Paper" },
      { segment: lines.filter(l => /^(chapter|unit)\s/i.test(l)).slice(0, 10), suggested: "Syllabus / Chapter List" },
    ],
    note: "Ambiguous document — confirm the correct type for each part before generation.",
  };
}

r.post("/api/studio/source-documents", requireAuth(AUTHOR), async (req, res) => {
  const b = req.body || {};
  const ext = (b.filename || "").split(".").pop()?.toUpperCase();
  if (!b.filename || !ext) return res.status(400).json(fail("filename is required"));
  if (!ALLOWED_EXT.includes(ext)) return res.status(400).json(fail(`Unsupported file type .${ext}. Allowed: ${ALLOWED_EXT.join(", ")}`));
  if (Number(b.size_kb) > MAX_KB) return res.status(400).json(fail(`File exceeds the ${MAX_KB / 1024} MB limit`));
  let text = String(b.text_content || "");
  let ocr = null;
  /* IMAGE UPLOADS (user requirement: "…or any image — it works out which of those it
     is"): the image is read with the guarded vision service BEFORE classification;
     the extracted text is shown for teacher confirmation and never trusted blindly.
     Nothing is invented — an unreadable image is an honest error. */
  const isImage = ["JPG", "JPEG", "PNG", "WEBP"].includes(ext);
  if (isImage && b.image_data && text.trim().length < 20) {
    try {
      const mod = await import("z-ai-web-dev-sdk");
      const zai = await (mod.default || mod).create();
      const vresp = await zai.chat.completions.createVision({
        messages: [{
          role: "user",
          content: [
            { type: "text", text: "Read this school document image and transcribe ALL visible text EXACTLY as written — question papers with their numbering and marks, chapter/syllabus lists with their hierarchy, or study notes. Preserve line structure, question numbers, marks in brackets, and every number. Output ONLY the transcription, no commentary. If parts are illegible, write [illegible] in their place." },
            { type: "image_url", image_url: { url: String(b.image_data) } },
          ],
        }],
        thinking: { type: "disabled" },
      });
      const t = (vresp.choices?.[0]?.message?.content || "").trim();
      if (t.length >= 20) { text = t; ocr = { engine: "vision-extraction", chars: t.length }; }
      else return res.status(422).json(fail("The image could not be read reliably — no text was detected. Upload a clearer photo or paste the text you can read; the system never invents content."));
    } catch (e) {
      return res.status(503).json(fail(`Image reading is unavailable right now (${e.message}). Paste the text you can read instead — the system never invents content.`));
    }
  }
  if (!text || text.trim().length < 20) {
    return res.status(400).json(fail(isImage
      ? "The image text could not be read automatically — attach the image again, or paste the text you can read (min 20 characters)."
      : "Document text is required and must be readable (min 20 characters)"));
  }
  const cl = classify(text, b.filename);
  const id = run(`INSERT INTO studio_source_documents (filename, file_type, size_kb, upload_status, detected_type, confidence, structure_json, extraction_json, text_content, created_by, created_at)
    VALUES (?, ?, ?, 'Uploaded', ?, ?, ?, NULL, ?, ?, datetime('now'))`,
    [b.filename, ext, Number(b.size_kb) || 1, cl.type, cl.confidence, JSON.stringify(cl.structure), text, req.user.name]).lastInsertRowid;
  audit(req.user, "STUDIO_DOC_UPLOAD", "studio_source_document", id, { filename: b.filename, detected: cl.type, confidence: cl.confidence, ocr: ocr ? "vision" : "none" });
  const doc = get("SELECT * FROM studio_source_documents WHERE id=?", [id]);
  res.json(ok({
    document: { ...doc, structure: j(doc.structure_json, {}) },
    classification: { detected_type: cl.type, confidence: cl.confidence, structure: cl.structure, needs_confirmation: cl.confidence < 0.7 },
    ocr,
    note: ocr
      ? "The image was read automatically — the transcription below was used for classification. Check it carefully before continuing."
      : "Upload alone never starts generation. Review and confirm the classification first.",
  }));
});

r.post("/api/studio/source-documents/:id/confirm-classification", requireAuth(AUTHOR), (req, res) => {
  const doc = get("SELECT * FROM studio_source_documents WHERE id=?", [req.params.id]);
  if (!doc) return res.status(404).json(fail("Document not found", 404));
  const confirmed = req.body?.confirmed_type;
  if (!DOC_TYPES.includes(confirmed)) return res.status(400).json(fail(`confirmed_type must be one of: ${DOC_TYPES.join(" | ")}`));
  const ex = extract(doc, confirmed);
  run("UPDATE studio_source_documents SET confirmed_type=?, confirmed_by=?, confirmed_at=datetime('now'), extraction_json=? WHERE id=?",
    [confirmed, req.user.name, JSON.stringify(ex), doc.id]);
  audit(req.user, "STUDIO_DOC_CONFIRM", "studio_source_document", doc.id, { confirmed });
  res.json(ok({ confirmed_type: confirmed, extraction: ex, note: "Extraction ran against the confirmed classification. Review the extracted content before generating." }));
});

r.patch("/api/studio/source-documents/:id/extraction", requireAuth(AUTHOR), (req, res) => {
  const doc = get("SELECT * FROM studio_source_documents WHERE id=?", [req.params.id]);
  if (!doc) return res.status(404).json(fail("Document not found", 404));
  if (!doc.confirmed_type) return res.status(400).json(fail("Confirm the classification before editing the extraction"));
  const ex = req.body?.extraction;
  if (!ex || typeof ex !== "object") return res.status(400).json(fail("extraction object is required"));
  if (ex.kind === "questions") {
    for (const it of ex.items || []) {
      if (it.illegible && !it.corrected) return res.status(400).json(fail(`Item ${it.no} is marked illegible — correct it or confirm it as-is before use`));
    }
  }
  run("UPDATE studio_source_documents SET extraction_json=? WHERE id=?", [JSON.stringify(ex), doc.id]);
  audit(req.user, "STUDIO_DOC_EXTRACT_EDIT", "studio_source_document", doc.id, {});
  res.json(ok({ extraction: ex }));
});

r.post("/api/studio/source-documents/:id/generate-assessment", requireAuth(AUTHOR), (req, res) => {
  const doc = get("SELECT * FROM studio_source_documents WHERE id=?", [req.params.id]);
  if (!doc) return res.status(404).json(fail("Document not found", 404));
  if (!doc.confirmed_type) return res.status(400).json(fail("Confirm the classification before generating"));
  const ex = j(doc.extraction_json, {});
  const cfg = req.body?.config || {};
  const wanted = Array.isArray(cfg.types) && cfg.types.length ? cfg.types : ["MCQ", "Short Answer"];
  const grade_id = Number(cfg.grade_id) || Number(req.body?.grade_id);
  const subject_id = Number(cfg.subject_id) || Number(req.body?.subject_id);
  const candidates = [];
  const provenance = { document: doc.filename, doc_id: doc.id, method: `Extraction (${doc.confirmed_type})`, confirmed_by: doc.confirmed_by };
  if (ex.kind === "questions") {
    for (const it of ex.items || []) {
      if (it.illegible && !it.corrected) continue; // never fabricate illegible content
      candidates.push({
        question_type: it.marks >= 4 ? "Long Answer" : "Short Answer",
        question_text: it.text, marks: it.marks || 2, difficulty: "Medium",
        language: "English", from: "Extracted — verbatim, original marks preserved",
        provenance: { ...provenance, extraction: "verbatim", original_no: it.no },
      });
    }
  } else if (ex.kind === "syllabus") {
    for (const ch of ex.chapters || []) {
      for (const tp of ch.topics.slice(0, 4)) {
        if (wanted.includes("MCQ")) candidates.push({ question_type: "MCQ", question_text: `Which of the following statements about "${tp}" is correct? (Select the best option after teacher review.)`, options: null, marks: 1, difficulty: "Medium", language: "English", from: "Generated — grounded in confirmed syllabus", provenance: { ...provenance, chapter: ch.title, topic: tp, generation: "template" } });
        if (wanted.includes("Short Answer")) candidates.push({ question_type: "Short Answer", question_text: `Explain "${tp}" in two sentences with one example.`, marks: 2, difficulty: "Easy", language: "English", from: "Generated — grounded in confirmed syllabus", provenance: { ...provenance, chapter: ch.title, topic: tp, generation: "template" } });
      }
    }
  } else if (ex.kind === "concepts") {
    for (const c of ex.concepts.slice(0, 12)) {
      const head = c.split(/\b(is a|is an|are called|consists of|means|refers to|is defined as)\b/i)[0].trim().slice(0, 80);
      candidates.push({ question_type: "Short Answer", question_text: `Define: ${head}. Then give one example from the notes.`, marks: 2, difficulty: "Medium", language: "English", from: "Generated — grounded in extracted notes", provenance: { ...provenance, generation: "notes-grounded" } });
    }
    return res.json(ok({ candidates, coverage_warning: ex.coverage_warning, note: "Teacher review is mandatory before any candidate enters a paper or the bank." }));
  } else {
    return res.status(400).json(fail("Mixed documents need per-part confirmation — regenerate after confirming each segment's type"));
  }
  if (req.body?.save_to_bank && grade_id && subject_id) {
    // optional: insert candidates into the bank in Pending Review (never auto-approved)
    let next = get("SELECT COALESCE(MAX(CAST(SUBSTR(code,4) AS INTEGER)),0) c FROM studio_questions").c;
    for (const c of candidates) {
      next += 1;
      const node = get("SELECT id FROM studio_syllabus_nodes WHERE grade_id=? AND subject_id=? LIMIT 1", [grade_id, subject_id]);
      run(`INSERT INTO studio_questions (code, grade_id, subject_id, academic_year_id, node_id, language, question_type, question_text, options_json, answer_key, difficulty, marks, status, source_type, source_document_id, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, 'Pending Review', 'AI Generated', ?, ?, datetime('now'))`,
        [`QB-${String(next).padStart(4, "0")}`, grade_id, subject_id, get("SELECT id FROM academic_years WHERE is_current=1").id,
          node?.id || null, c.language, c.question_type, c.question_text, c.difficulty, c.marks, doc.id, req.user.name]);
    }
    audit(req.user, "STUDIO_GENERATE_BANK", "studio_source_document", doc.id, { inserted: candidates.length });
    return res.json(ok({ candidates, inserted_to_bank: candidates.length, note: "Candidates inserted in Pending Review — an authorized reviewer must approve before use in a published paper." }));
  }
  audit(req.user, "STUDIO_GENERATE", "studio_source_document", doc.id, { candidates: candidates.length });
  res.json(ok({ candidates, note: "Candidates are proposals only. Teacher inspection and review remain mandatory." }));
});

export default r;
