// Lesson Planning system (user request + LearnX_Lesson_Plan_Guide.pdf):
// 7-step wizard (Board → Grade → Subject → Chapters → Configure → Generate → Preview & Save),
// versioned 5E lesson plans, conversions (Question Paper / Worksheet / Assessment / Homework /
// PPT), timetable links with conflict checks, post-class Reflection + HOD review queue,
// and a universal document share service. All tables are created idempotently at boot.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
import { getSyllabus } from "../lib/ps-syllabus.js";
import { composeLesson, buildDeck, pickForPlan, defaultApproach, notesFor, LEVELS, APPROACHES, levelOf } from "../lib/lp-engine.js";
import { ctxFor, composePaper } from "./paperStudio.js";
const r = Router();

/* ---------- idempotent boot schema ---------- */
const BOOT = [
  `CREATE TABLE IF NOT EXISTS lp_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL,
    board_code TEXT NOT NULL DEFAULT 'CBSE',
    grade_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    chapter TEXT NOT NULL,
    subtopics_json TEXT NOT NULL DEFAULT '[]',
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Draft',
    current_version_id INTEGER,
    difficulty TEXT NOT NULL DEFAULT 'Medium - grade-level',
    periods INTEGER NOT NULL DEFAULT 5,
    period_minutes INTEGER NOT NULL DEFAULT 10,
    in_library INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS lp_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    version_no INTEGER NOT NULL,
    content_json TEXT NOT NULL,
    created_by INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (plan_id, version_no)
  )`,
  `CREATE TABLE IF NOT EXISTS lp_artifacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    version_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    content_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'Saved',
    created_by INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS lp_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    version_id INTEGER NOT NULL,
    slot_id INTEGER NOT NULL,
    teacher_id INTEGER NOT NULL,
    linked_by INTEGER NOT NULL,
    linked_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (plan_id, slot_id)
  )`,
  `CREATE TABLE IF NOT EXISTS lp_reflections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    version_id INTEGER,
    teacher_id INTEGER NOT NULL,
    went_well TEXT, improve TEXT, engagement TEXT, next_steps TEXT,
    status TEXT NOT NULL DEFAULT 'Draft',
    hod_user_id INTEGER,
    submitted_at TEXT,
    decision TEXT, decision_note TEXT, reviewed_by INTEGER, reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS lp_distributions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    ref_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    channel TEXT NOT NULL,
    recipients_json TEXT NOT NULL DEFAULT '[]',
    sent_count INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS timetable_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    settings_json TEXT NOT NULL
  )`,
  // notifications deep-link payload (shared documents can be opened straight from the bell)
  `ALTER TABLE notifications ADD COLUMN payload_json TEXT`,
];
export function bootLessonPlanning() {
  for (const sql of BOOT) {
    try { run(sql); } catch (e) { if (!/duplicate column/i.test(String(e.message))) console.error("[lp boot]", e.message); }
  }
}

const HODS = () => all(`SELECT id, name FROM users WHERE role IN ('HOD','Principal') AND status='Active' ORDER BY id LIMIT 6`);
function hodFor(subjectId) {
  // Prefer an HOD who actually teaches the subject (timetable evidence), else rotate deterministically.
  const teach = get(`SELECT DISTINCT u.id, u.name FROM timetable_slots t JOIN users u ON u.id=t.teacher_id
    WHERE t.subject_id=? AND u.role IN ('HOD','Principal') AND u.status='Active' LIMIT 1`, [subjectId]);
  if (teach) return teach;
  const hods = HODS();
  if (!hods.length) return null;
  return hods[(subjectId - 1) % hods.length];
}

/* ================================================================
 * Wizard data: boards → grades → subjects → chapters (curriculum-grounded)
 * ================================================================ */
const BOARD_CARDS = [
  { code: "CBSE", label: "CBSE (NCERT)", source: "NCERT syllabus 2026-27" },
  { code: "CISCE", label: "ICSE / ISC", source: "CISCE council syllabus" },
  { code: "IGCSE", label: "Cambridge IGCSE", source: "Cambridge assessment international" },
  { code: "IB-MYP", label: "IB MYP", source: "International Baccalaureate MYP" },
  { code: "US", label: "American Curriculum", source: "US Common Core" },
];
r.get("/api/academics/lp/boards", requireAuth(), (req, res) => {
  const schoolBoard = get("SELECT value v FROM settings WHERE key='school.board'")?.v || "CBSE";
  const boards = BOARD_CARDS.map(b => ({
    ...b,
    available: b.code === "CBSE",
    school_board: b.code === schoolBoard,
    grades: b.code === "CBSE" ? get("SELECT COUNT(*) c FROM grades").c : 0,
    note: b.code === "CBSE"
      ? `School's configured board — ${get("SELECT COUNT(*) c FROM curriculum_topics").c} verified curriculum topics mapped`
      : "Catalog board — no curriculum mapped at this school yet. Generation is blocked by the board integrity check.",
  }));
  res.json(ok({ boards, school_board: schoolBoard }));
});

// School grade/subject → the board syllabus (full chapter list with topics, concept notes and generators).
const PS_GRADE = { "KG 1": "LKG", "KG 2": "UKG" };
const SUBJ_ALIAS = { "social studies": "social science", "computer science": "computer" };
function syllabusFor(boardCode, gradeName, subjectName) {
  try {
    const syl = getSyllabus(boardCode || "CBSE", PS_GRADE[gradeName] || gradeName);
    const want = SUBJ_ALIAS[String(subjectName).toLowerCase()] || String(subjectName).toLowerCase();
    const subject = syl.subjects.find((x) => x.name.toLowerCase() === want) || syl.subjects.find((x) => x.name.toLowerCase().startsWith(want.split(" ")[0]));
    return subject ? { syl, subject } : null;
  } catch { return null; }
}
// Fallback for subjects the syllabus does not cover (co-curricular, regional languages): the school's own topic rows.
function schoolChapters(gradeId, subjectId) {
  const topics = all(`SELECT ct.id, ct.chapter, ct.title, ct.planned_periods FROM curriculum_topics ct WHERE ct.grade_id=? AND ct.subject_id=? ORDER BY ct.order_no, ct.id`, [gradeId, subjectId]);
  const by = new Map();
  for (const t of topics) { if (!by.has(t.chapter)) by.set(t.chapter, []); by.get(t.chapter).push(t.title); }
  return [...by.entries()].map(([title, tps], i) => ({ id: `sc_${gradeId}_${subjectId}_${i + 1}`, title, order: i + 1, topics: tps, concepts: [], gens: [] }));
}
function lessonContext(boardCode, grade, subject) {
  const found = syllabusFor(boardCode, grade.name, subject.name);
  if (found) {
    const ctx = ctxFor(boardCode || "CBSE", found.syl.grade.name, found.subject, found.syl.grade.level);
    return { ctx: { ...ctx, boardName: found.syl.board.name }, chapters: found.subject.chapters, source: found.subject.source || `${found.syl.board.name} syllabus`, psGrade: found.syl.grade.name, psSubject: found.subject.name };
  }
  return { ctx: { board: boardCode || "CBSE", boardName: boardCode || "CBSE", grade: grade.name, subject: subject.name, level: grade.level ?? 5, kind: "gen" }, chapters: schoolChapters(grade.id, subject.id), source: "School curriculum topics", psGrade: null, psSubject: null };
}

r.get("/api/academics/lp/chapters", requireAuth(), (req, res) => {
  const gradeId = int(req.query.grade_id, 0), subjectId = int(req.query.subject_id, 0);
  if (!gradeId || !subjectId) return res.json(ok({ chapters: [] }));
  const grade = get("SELECT * FROM grades WHERE id=?", [gradeId]), subject = get("SELECT * FROM subjects WHERE id=?", [subjectId]);
  if (!grade || !subject) return res.json(ok({ chapters: [] }));
  const L = lessonContext(String(req.query.board || "CBSE"), grade, subject);
  const chapters = L.chapters.map((c) => ({
    id: c.id, chapter: c.title, order: c.order, source: L.source,
    topics: (c.topics?.length ? c.topics : [c.title]).map((t, i) => ({ id: `${c.id}#${i}`, title: t })),
    suggested_periods: Math.min(8, Math.max(2, (c.topics?.length || 1) * 2)),
    content: { notes: !!(L.ctx.kind === "math" && notesFor(L.ctx.grade, c.title)), concepts: (c.concepts || []).length, generators: (c.gens || []).length },
    default_approach: defaultApproach(L.ctx.subject, L.ctx.kind, c),
  }));
  res.json(ok({ chapters, kind: L.ctx.kind, source: L.source, levels: Object.entries(LEVELS).map(([k, v]) => ({ key: k, label: v.label })), approaches: Object.entries(APPROACHES).map(([k, v]) => ({ key: k, label: v.label, stages: v.stages.map((x) => x[0]) })) }));
});

r.post("/api/academics/lp/generate", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  const grade = get("SELECT * FROM grades WHERE id=?", [b.grade_id]);
  const subject = get("SELECT * FROM subjects WHERE id=?", [b.subject_id]);
  if (!grade || !subject) return res.status(400).json(fail("Grade and subject are required"));
  if (b.board_code && b.board_code !== "CBSE") return res.status(400).json(fail("Board integrity check failed — no curriculum mapped for that board at this school. Generation is blocked to prevent cross-board contamination."));
  if (!b.chapter && !b.chapter_id) return res.status(400).json(fail("Select a chapter"));
  const L = lessonContext("CBSE", grade, subject);
  const idx = L.chapters.findIndex((c) => c.id === b.chapter_id || c.title === b.chapter);
  if (idx < 0) return res.status(400).json(fail("That chapter is not in this grade's syllabus"));
  const ch = L.chapters[idx];
  const periods = Math.min(8, Math.max(1, int(b.periods, 2)));
  const period_minutes = Math.min(90, Math.max(20, int(b.period_minutes, 40)));
  const level = b.level && LEVELS[b.level] ? b.level : levelOf(b.difficulty);
  const subtopics = (Array.isArray(b.subtopics) ? b.subtopics : []).map(String).filter((t) => (ch.topics || [ch.title]).includes(t));
  const session = get("SELECT value v FROM settings WHERE key='school.session'")?.v;
  let content;
  try {
    content = composeLesson(ch, L.ctx, { subtopics, periods, period_minutes, level, approach: b.approach, prevChapter: L.chapters[idx - 1]?.title || null, school_year: session || "2026-27" });
  } catch (e) { return res.status(500).json(fail(`Could not compose the plan: ${e.message}`)); }
  const planId = run(`INSERT INTO lp_plans (owner_id, board_code, grade_id, subject_id, chapter, subtopics_json, title, status, difficulty, periods, period_minutes)
    VALUES (?,?,?,?,?,?,?, 'Generated', ?, ?, ?)`,
    [req.user.id, "CBSE", grade.id, subject.id, ch.title, JSON.stringify(content.subtopics), content.title, LEVELS[level].label, periods, period_minutes]).lastInsertRowid;
  const versionId = run("INSERT INTO lp_versions (plan_id, version_no, content_json, created_by) VALUES (?,1,?,?)",
    [planId, JSON.stringify(content), req.user.id]).lastInsertRowid;
  run("UPDATE lp_plans SET current_version_id=?, updated_at=datetime('now') WHERE id=?", [versionId, planId]);
  audit(req.user, "GENERATE_LESSON_PLAN", "lp_plan", planId, { chapter: ch.title, subject: subject.name, grade: grade.name, periods, level, approach: content.approach });
  res.json(ok({ id: planId, version_id: versionId, plan: content }));
});

function planRow(p) {
  return {
    ...p,
    subtopics: JSON.parse(p.subtopics_json || "[]"),
    in_library: !!p.in_library,
    grade_name: get("SELECT name FROM grades WHERE id=?", [p.grade_id])?.name,
    subject_name: get("SELECT name FROM subjects WHERE id=?", [p.subject_id])?.name,
    owner_name: get("SELECT name FROM users WHERE id=?", [p.owner_id])?.name,
    artifacts: all("SELECT id, type, title, status, config_json, content_json, created_at FROM lp_artifacts WHERE plan_id=? ORDER BY id DESC", [p.id])
      .map(a => ({ ...a, config: JSON.parse(a.config_json || "{}"), content: JSON.parse(a.content_json || "{}") })),
    links: all(`SELECT l.*, u.name teacher, s.name section, g.name grade, t.day, t.period, t.start_time, t.end_time, sub.name subject
      FROM lp_links l JOIN timetable_slots t ON t.id=l.slot_id JOIN sections s ON s.id=t.section_id
      JOIN grades g ON g.id=s.grade_id JOIN users u ON u.id=l.teacher_id JOIN subjects sub ON sub.id=t.subject_id
      WHERE l.plan_id=?`, [p.id]),
    reflection: get("SELECT * FROM lp_reflections WHERE plan_id=? ORDER BY id DESC LIMIT 1", [p.id]),
  };
}

r.get("/api/academics/lp/plans", requireAuth(), (req, res) => {
  const mine = req.query.mine === "1";
  const rows = all(`SELECT * FROM lp_plans ${mine ? "WHERE owner_id=?" : "WHERE owner_id=? OR ? IN ('School Admin','Principal','HOD')"}
    ORDER BY id DESC LIMIT 200`, [req.user.id, req.user.role]);
  res.json(ok({ plans: rows.map(planRow) }));
});

r.get("/api/academics/lp/plans/:id", requireAuth(), (req, res) => {
  const p = get("SELECT * FROM lp_plans WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Lesson plan not found", 404));
  const version = get("SELECT * FROM lp_versions WHERE id=?", [p.current_version_id]);
  const versions = all("SELECT id, version_no, created_at, created_by FROM lp_versions WHERE plan_id=? ORDER BY version_no DESC", [p.id]);
  const row = planRow(p);
  res.json(ok({ ...row, content: version ? JSON.parse(version.content_json) : null, versions,
    version_id: version?.id, version_no: version?.version_no }));
});

// Section edit — persists the whole content of one editable card; bumps a version.
r.patch("/api/academics/lp/plans/:id", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const p = get("SELECT * FROM lp_plans WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Lesson plan not found", 404));
  const cur = get("SELECT * FROM lp_versions WHERE id=?", [p.current_version_id]);
  const content = JSON.parse(cur.content_json);
  const b = req.body || {};
  const apply = { ...content };
  if (b.title !== undefined) apply.title = b.title;
  if (b.learning_objectives) apply.learning_objectives = b.learning_objectives;
  if (b.success_criteria) apply.success_criteria = b.success_criteria;
  if (b.materials_required) apply.materials_required = b.materials_required;
  if (b.homework) apply.homework = { ...apply.homework, ...b.homework };
  if (b.assessment_for_learning) apply.assessment_for_learning = { ...apply.assessment_for_learning, ...b.assessment_for_learning };
  if (Array.isArray(b.blocks)) apply.blocks = b.blocks;
  if (typeof b.block === "object" && b.block_index !== undefined) apply.blocks[b.block_index] = b.block;
  if (apply.blocks) {
    const sum = apply.blocks.reduce((a, x) => a + (Number(x.duration_minutes) || 0), 0);
    if (sum !== p.periods * p.period_minutes) return res.status(400).json(fail(`Duration mismatch — the stages must add up to ${p.periods * p.period_minutes} minutes (currently ${sum}).`));
  }
  const nextNo = (cur.version_no || 1) + (b.major ? 1 : 0);
  let versionId = cur.id;
  if (b.major) {
    versionId = run("INSERT INTO lp_versions (plan_id, version_no, content_json, created_by) VALUES (?,?,?,?)",
      [p.id, nextNo, JSON.stringify(apply), req.user.id]).lastInsertRowid;
  } else {
    run("UPDATE lp_versions SET content_json=? WHERE id=?", [JSON.stringify(apply), cur.id]);
  }
  run("UPDATE lp_plans SET current_version_id=?, title=?, status='Edited', updated_at=datetime('now') WHERE id=?",
    [versionId, apply.title, p.id]);
  audit(req.user, "EDIT_LESSON_PLAN", "lp_plan", p.id, { section: b.section || "card", version: b.major ? nextNo : cur.version_no });
  res.json(ok({ version_id: versionId, content: apply }));
});

r.post("/api/academics/lp/plans/:id/save-library", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const p = get("SELECT * FROM lp_plans WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Lesson plan not found", 404));
  if (p.in_library) return res.json(ok({ id: p.id, already: true })); // idempotent
  run("UPDATE lp_plans SET in_library=1, status='Saved', updated_at=datetime('now') WHERE id=?", [p.id]);
  audit(req.user, "SAVE_TO_LIBRARY", "lp_plan", p.id, { title: p.title });
  res.json(ok({ id: p.id }));
});

/* ================================================================
 * Conversions — every artifact stores parent plan + version ids
 * ================================================================ */
const PAPER_MIX = {
  QUESTION_PAPER: [{ type: "mcq", n: 6, marks: 1 }, { type: "assertion", n: 2, marks: 1 }, { type: "vshort", n: 3, marks: 2 }, { type: "short", n: 3, marks: 3 }, { type: "long", n: 2, marks: 5 }, { type: "case", n: 1, marks: 4 }],
};
function mixFor(type, cfg, content, kind) {
  const n = (v, d, max = 30) => Math.max(0, Math.min(max, int(v, d)));
  if (type === "QUESTION_PAPER") {
    const mix = Array.isArray(cfg.mix) && cfg.mix.length ? cfg.mix : PAPER_MIX.QUESTION_PAPER;
    return mix.map((m) => ({ type: String(m.type), n: n(m.n, 0), marks: Math.max(1, Math.min(20, int(m.marks, 1))) })).filter((m) => m.n > 0);
  }
  if (type === "WORKSHEET") {
    const total = n(cfg.count, 10, 25);
    const order = kind === "math" ? ["fill", "mcq", "vshort", "numerical", "short", "tf", "long"] : ["fill", "tf", "mcq", "vshort", "short", "picture", "label", "long"];
    const seq = (cfg.diagrams === false ? order.filter((t) => t !== "picture" && t !== "label") : order);
    const counts = {};
    for (let i = 0; i < total; i++) { const t = seq[i % seq.length]; counts[t] = (counts[t] || 0) + 1; }
    const MARK = { fill: 1, tf: 1, mcq: 1, vshort: 2, numerical: 3, short: 3, picture: 1, label: 4, long: 5 };
    return Object.entries(counts).map(([t, c]) => ({ type: t, n: c, marks: MARK[t] || 1 }));
  }
  if (type === "ASSESSMENT") {
    if (cfg.kind === "Summative") return [{ type: "mcq", n: 5, marks: 1 }, { type: "vshort", n: 3, marks: 2 }, { type: "short", n: 3, marks: 3 }, { type: "long", n: 1, marks: 5 }];
    const c = n(cfg.count, 10, 25);
    return [{ type: "mcq", n: Math.ceil(c * 0.6), marks: 1 }, { type: "tf", n: Math.floor(c * 0.2), marks: 1 }, { type: "fill", n: c - Math.ceil(c * 0.6) - Math.floor(c * 0.2), marks: 1 }].filter((m) => m.n > 0);
  }
  // HOMEWORK: about one question for every 6 minutes of work.
  const m = Math.max(10, Math.min(90, int(cfg.minutes, 30))), q = Math.max(3, Math.round(m / 6));
  return kind === "math" ? [{ type: "vshort", n: Math.ceil(q / 3), marks: 2 }, { type: "numerical", n: Math.ceil(q / 3), marks: 3 }, { type: "short", n: q - 2 * Math.ceil(q / 3) > 0 ? q - 2 * Math.ceil(q / 3) : 1, marks: 3 }]
    : [{ type: "fill", n: Math.ceil(q / 3), marks: 1 }, { type: "vshort", n: Math.ceil(q / 3), marks: 2 }, { type: "short", n: Math.max(1, q - 2 * Math.ceil(q / 3)), marks: 3 }];
}

// Slides for presenting straight from the plan (nothing is saved).
r.get("/api/academics/lp/plans/:id/deck", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const p = get("SELECT * FROM lp_plans WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Lesson plan not found", 404));
  const content = JSON.parse(get("SELECT content_json FROM lp_versions WHERE id=?", [p.current_version_id]).content_json);
  const sch = get("SELECT value v FROM settings WHERE key='school.name'")?.v || "";
  const size = ["compact", "standard", "detailed"].includes(String(req.query.size)) ? String(req.query.size) : "standard";
  res.json(ok({ deck: buildDeck(content, { size, school: sch }), size, school: sch, grade: content.grade, subject: content.subject, plan_title: content.title }));
});

r.post("/api/academics/lp/plans/:id/artifact", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const p = get("SELECT * FROM lp_plans WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Lesson plan not found", 404));
  const version = get("SELECT * FROM lp_versions WHERE id=?", [p.current_version_id]);
  const content = JSON.parse(version.content_json);
  const type = String(req.body?.type || "").toUpperCase();
  if (!["QUESTION_PAPER", "WORKSHEET", "ASSESSMENT", "HOMEWORK", "PPT"].includes(type)) return res.status(400).json(fail("Unknown artifact type"));
  const cfg = req.body?.config || {};
  const grade = get("SELECT * FROM grades WHERE id=?", [p.grade_id]), subject = get("SELECT * FROM subjects WHERE id=?", [p.subject_id]);
  const L = lessonContext(p.board_code, grade, subject);
  const ch = L.chapters.find((c) => c.id === content.chapter_id || c.title === p.chapter) || { id: `plan_${p.id}`, title: p.chapter, topics: content.subtopics || [], concepts: [], gens: [] };
  let art;
  if (type === "PPT") {
    const sch = get("SELECT value v FROM settings WHERE key='school.name'")?.v || "";
    const size = ["compact", "standard", "detailed"].includes(cfg.size) ? cfg.size : "standard";
    const deck = buildDeck(content, { size, school: sch });
    art = { heading: `${content.chapter} — slides`, kind: "PPT", size, theme: cfg.theme || "navy", deck, plan_title: content.title, grade: content.grade, subject: content.subject, school: sch };
  } else {
    if (!L.psSubject) return res.status(400).json(fail("This subject has no question bank yet, so a paper cannot be built from it. Use the plan's practice questions instead."));
    const kind = type === "QUESTION_PAPER" ? "paper" : type === "ASSESSMENT" ? (cfg.kind === "Summative" ? "paper" : "quiz") : "homework";
    const mix = mixFor(type, cfg, content, L.ctx.kind);
    if (!mix.length) return res.status(400).json(fail("Choose at least one question"));
    const { items, missing } = pickForPlan(ch, L.ctx, content, mix);
    if (!items.length) return res.status(400).json(fail("No questions are available for this chapter yet"));
    const label = { QUESTION_PAPER: "Question Paper", WORKSHEET: "Worksheet", ASSESSMENT: cfg.kind === "Summative" ? "Summative Assessment" : "Formative Assessment", HOMEWORK: "Homework" }[type];
    const duration = type === "HOMEWORK" ? int(cfg.minutes, 30) : int(cfg.duration, type === "QUESTION_PAPER" ? 60 : type === "WORKSHEET" ? 35 : cfg.kind === "Summative" ? 45 : 15);
    const paper = composePaper({
      board: L.ctx.board, grade: L.psGrade, subject: L.psSubject, items, kind, groupBy: "type",
      title: `${label} — ${content.chapter}`, examName: cfg.exam_name || label, duration,
      instructions: type === "HOMEWORK" && cfg.parent_note !== false ? ["Complete the work neatly in your notebook.", "Show all your working.", "Parent's signature after completion: ______________"] : undefined,
      note: `Converted from lesson plan "${content.title}" (version ${version.version_no})`,
    }, req.user);
    art = { heading: paper.title, kind, ps_paper_id: paper.id, code: paper.code, total_marks: paper.totalMarks ?? paper.total_marks ?? items.reduce((a, x) => a + (+x.marks || 0), 0), questions: items.length, missing, paper };
  }
  const stored = { ...art }; delete stored.paper;
  const id = run(`INSERT INTO lp_artifacts (plan_id, version_id, type, title, config_json, content_json, status, created_by)
    VALUES (?,?,?,?,?,?, 'Saved', ?)`,
    [p.id, version.id, type, art.heading, JSON.stringify(cfg), JSON.stringify(stored), req.user.id]).lastInsertRowid;
  audit(req.user, "CREATE_ARTIFACT", "lp_artifact", id, { type, plan: p.id, version: version.version_no, paper: art.ps_paper_id || null });
  res.json(ok({ id, type, content: art }));
});

/* ================================================================
 * Timetable links (canonical slot id) + teacher notification
 * ================================================================ */
r.get("/api/academics/lp/plans/:id/timetable-suggestions", requireAuth(), (req, res) => {
  const p = get("SELECT * FROM lp_plans WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Lesson plan not found", 404));
  const total = p.periods * p.period_minutes;
  const slots = all(`SELECT t.id slot_id, s.id section_id, s.name section, g.name grade, t.day, t.period,
      t.start_time, t.end_time, sub.name subject, u.name teacher, u.id teacher_id,
      (SELECT COUNT(*) FROM lp_links l WHERE l.slot_id=t.id) linked
    FROM timetable_slots t JOIN sections s ON s.id=t.section_id JOIN grades g ON g.id=s.grade_id
    JOIN subjects sub ON sub.id=t.subject_id LEFT JOIN users u ON u.id=t.teacher_id
    WHERE s.grade_id=? AND t.subject_id=? ORDER BY s.name,
      CASE t.day WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3 WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 ELSE 6 END, t.period`,
    [p.grade_id, p.subject_id]);
  const rows = slots.map(t => ({
    ...t, fit: total <= 45 ? "Single period" : "Multi-period block",
    reason: total <= 45
      ? `Plan needs ${total} min — fits one standard period (${t.start_time}-${t.end_time}).`
      : `Plan needs ${total} min — schedule as a consecutive block starting this period.`,
  }));
  res.json(ok({ total_minutes: total, suggestions: rows }));
});

r.post("/api/academics/lp/plans/:id/timetable-link", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const p = get("SELECT * FROM lp_plans WHERE id=?", [req.params.id]);
  const slotId = int(req.body?.slot_id, 0);
  const slot = get(`SELECT t.*, s.name section, g.name grade, sub.name subject FROM timetable_slots t
    JOIN sections s ON s.id=t.section_id JOIN grades g ON g.id=s.grade_id JOIN subjects sub ON sub.id=t.subject_id WHERE t.id=?`, [slotId]);
  if (!p || !slot) return res.status(404).json(fail("Plan or slot not found", 404));
  if (slot.subject_id !== p.subject_id) return res.status(400).json(fail("That slot teaches a different subject than the lesson plan."));
  const existing = get("SELECT id FROM lp_links WHERE plan_id=? AND slot_id=?", [p.id, slotId]);
  if (existing) return res.json(ok({ already: true }));
  const id = run(`INSERT INTO lp_links (plan_id, version_id, slot_id, teacher_id, linked_by) VALUES (?,?,?,?,?)`,
    [p.id, p.current_version_id, slotId, slot.teacher_id, req.user.id]).lastInsertRowid;
  // Portal alert for the teacher who owns that period.
  if (slot.teacher_id) {
    run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
      [slot.teacher_id, `Lesson plan linked to your ${slot.day} P${slot.period} class`,
        `“${p.title}” is now attached to ${slot.grade} ${slot.section} · ${slot.subject} · ${slot.day} P${slot.period}. It will appear on that period in your timetable.`,
        "lesson-plan", JSON.stringify({ module: "academics", view: "lesson-plan", params: { id: p.id, open: String(p.id) } })]);
  }
  audit(req.user, "LINK_LESSON_PLAN", "lp_link", id, { plan: p.id, slot: slotId, teacher: slot.teacher_id });
  res.json(ok({ id, teacher_notified: !!slot.teacher_id }));
});

/* ================================================================
 * Reflection & HOD review
 * ================================================================ */
r.put("/api/academics/lp/plans/:id/reflection", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const p = get("SELECT * FROM lp_plans WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Lesson plan not found", 404));
  const b = req.body || {};
  const existing = get("SELECT * FROM lp_reflections WHERE plan_id=? ORDER BY id DESC LIMIT 1", [p.id]);
  const hod = existing?.hod_user_id ? get("SELECT id, name FROM users WHERE id=?", [existing.hod_user_id]) : hodFor(p.subject_id);
  if (existing && existing.status !== "Draft") {
    // resubmission cycle — a new draft that preserves the previous evidence
    const id = run(`INSERT INTO lp_reflections (plan_id, version_id, teacher_id, went_well, improve, engagement, next_steps, status, hod_user_id)
      VALUES (?,?,?,?,?,?,?, 'Draft', ?)`,
      [p.id, p.current_version_id, req.user.id, b.went_well || "", b.improve || "", b.engagement || "", b.next_steps || "", hod?.id || null]).lastInsertRowid;
    return res.json(ok({ id, status: "Draft", resubmission: true }));
  }
  if (existing) {
    run(`UPDATE lp_reflections SET went_well=?, improve=?, engagement=?, next_steps=?, version_id=?, updated_at=datetime('now') WHERE id=?`,
      [b.went_well || existing.went_well, b.improve || existing.improve, b.engagement || existing.engagement, b.next_steps || existing.next_steps, p.current_version_id, existing.id]);
    return res.json(ok({ id: existing.id, status: "Draft" }));
  }
  const id = run(`INSERT INTO lp_reflections (plan_id, version_id, teacher_id, went_well, improve, engagement, next_steps, status, hod_user_id)
    VALUES (?,?,?,?,?,?,?, 'Draft', ?)`,
    [p.id, p.current_version_id, req.user.id, b.went_well || "", b.improve || "", b.engagement || "", b.next_steps || "", hod?.id || null]).lastInsertRowid;
  res.json(ok({ id, status: "Draft" }));
});

r.post("/api/academics/lp/reflections/:id/submit", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const rf = get("SELECT * FROM lp_reflections WHERE id=?", [req.params.id]);
  if (!rf) return res.status(404).json(fail("Reflection not found", 404));
  if (rf.status === "Submitted" || rf.status === "Approved") return res.status(400).json(fail("This reflection was already submitted."));
  if (![rf.went_well, rf.improve, rf.engagement, rf.next_steps].every(x => x && String(x).trim().length >= 3))
    return res.status(400).json(fail("All four reflection fields need content before submitting to the HOD."));
  const hod = rf.hod_user_id ? get("SELECT id, name FROM users WHERE id=?", [rf.hod_user_id]) : hodFor(get("SELECT subject_id FROM lp_plans WHERE id=?", [rf.plan_id])?.subject_id);
  run("UPDATE lp_reflections SET status='Submitted', submitted_at=datetime('now'), hod_user_id=? WHERE id=?", [hod?.id || null, rf.id]);
  if (hod) run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
    [hod.id, "Reflection awaiting your review",
      `${req.user.name} submitted a post-class reflection for “${get("SELECT title FROM lp_plans WHERE id=?", [rf.plan_id])?.title}”. Open the HOD review queue to approve or request changes.`,
      "lesson-plan", JSON.stringify({ module: "academics", view: "lesson-plan", params: { tab: "reviews" } })]);
  audit(req.user, "SUBMIT_REFLECTION", "lp_reflection", rf.id, { plan: rf.plan_id, hod: hod?.id });
  res.json(ok({ status: "Submitted", hod: hod ? { id: hod.id, name: hod.name } : null }));
});

r.get("/api/academics/lp/reviews", requireAuth(["HOD", "Principal", "School Admin"]), (req, res) => {
  const rows = all(`SELECT rf.*, lp.title plan_title, lp.grade_id, lp.subject_id, u.name teacher, g.name grade, sub.name subject
    FROM lp_reflections rf JOIN lp_plans lp ON lp.id=rf.plan_id JOIN users u ON u.id=rf.teacher_id
    JOIN grades g ON g.id=lp.grade_id JOIN subjects sub ON sub.id=lp.subject_id
    WHERE rf.status != 'Draft' ORDER BY CASE rf.status WHEN 'Submitted' THEN 0 ELSE 1 END, rf.submitted_at DESC LIMIT 100`);
  res.json(ok({ reviews: rows }));
});

r.post("/api/academics/lp/reviews/:id", requireAuth(["HOD", "Principal", "School Admin"]), (req, res) => {
  const rf = get("SELECT * FROM lp_reflections WHERE id=?", [req.params.id]);
  if (!rf || rf.status !== "Submitted") return res.status(400).json(fail("Only submitted reflections can be reviewed."));
  const decision = req.body?.decision === "approve" ? "Approved" : "Changes Requested";
  if (decision === "Changes Requested" && !String(req.body?.note || "").trim())
    return res.status(400).json(fail("A comment is required when requesting changes."));
  run("UPDATE lp_reflections SET status=?, decision=?, decision_note=?, reviewed_by=?, reviewed_at=datetime('now') WHERE id=?",
    [decision, decision, req.body?.note || null, req.user.id, rf.id]);
  const plan = get("SELECT title FROM lp_plans WHERE id=?", [rf.plan_id]);
  run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
    [rf.teacher_id, `Reflection ${decision.toLowerCase()}`,
      `Your post-class reflection for “${plan?.title}” was ${decision.toLowerCase()} by ${req.user.name}.${req.body?.note ? ` Note: ${req.body.note}` : ""}`,
      "lesson-plan", JSON.stringify({ module: "academics", view: "lesson-plan", params: { id: rf.plan_id } })]);
  audit(req.user, "HOD_REVIEW", "lp_reflection", rf.id, { decision });
  res.json(ok({ status: decision }));
});

/* ================================================================
 * Universal share — any generated document → any teacher/student,
 * searchable + filterable (grade / subject / role), multi-select.
 * Teachers & staff get an in-app notification with a deep link;
 * students route to their guardian via the consent-aware comm log.
 * ================================================================ */
r.get("/api/comms/share-recipients", requireAuth(), (req, res) => {
  const q = `%${(req.query.q || "").trim()}%`;
  const role = String(req.query.role || "");           // Teacher | HOD | Principal | School Admin | Staff | Student
  const gradeId = int(req.query.grade_id, 0), subjectId = int(req.query.subject_id, 0);
  let users = [];
  if (role !== "Student") {
    const params = [], where = ["u.status='Active'", "u.role NOT IN ('Parent')"];
    if (role) { where.push("u.role=?"); params.push(role); }
    if (q !== "%%") { where.push("(u.name LIKE ? OR u.email LIKE ?)"); params.push(q, q); }
    if (gradeId && subjectId) {
      // grade + subject → the subject teachers of that grade (allocation-aware)
      where.push(`u.id IN (SELECT DISTINCT ts.teacher_id FROM teacher_subjects ts JOIN sections s ON s.id=ts.section_id
        WHERE s.grade_id=? AND ts.subject_id=? UNION SELECT DISTINCT t2.teacher_id FROM timetable_slots t2
        JOIN sections s2 ON s2.id=t2.section_id WHERE s2.grade_id=? AND t2.subject_id=?)`);
      params.push(gradeId, subjectId, gradeId, subjectId);
    } else if (subjectId) {
      where.push(`u.id IN (SELECT DISTINCT ts.teacher_id FROM teacher_subjects ts WHERE ts.subject_id=?
        UNION SELECT DISTINCT t2.teacher_id FROM timetable_slots t2 WHERE t2.subject_id=?)`);
      params.push(subjectId, subjectId);
    }
    users = all(`SELECT u.id, u.name, u.role, u.email ctx, u.employee_id code FROM users u WHERE ${where.join(" AND ")}
      ${role === "Teacher" || subjectId ? "ORDER BY u.name LIMIT 80" : "ORDER BY u.name LIMIT 40"}`, params)
      .map(u => ({ ...u, kind: "user" }));
  }
  let students = [];
  if (role === "Student" || !role) {
    const params = [], where = ["st.status='Active'"];
    if (gradeId) { where.push("st.grade_id=?"); params.push(gradeId); }
    if (q !== "%%") { where.push("(st.first_name LIKE ? OR st.last_name LIKE ? OR st.admission_no LIKE ?)"); params.push(q, q, q); }
    students = all(`SELECT st.id student_id, st.first_name||' '||st.last_name name, g.name||' '||sec.name ctx, st.admission_no code,
        gu.full_name guardian, gu.phone, gu.email guardian_email, CASE WHEN cc.dnd=1 OR gu.phone IS NULL THEN 0 ELSE 1 END reachable
      FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections sec ON sec.id=st.section_id
      LEFT JOIN guardians gu ON gu.id=st.guardian_id LEFT JOIN comm_consent cc ON cc.student_id=st.id AND cc.channel='SMS'
      WHERE ${where.join(" AND ")} ORDER BY st.first_name LIMIT 60`, params)
      .map(s => ({ ...s, kind: "student" }));
  }
  res.json(ok({ users, students }));
});

r.post("/api/comms/share-document", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  const recipients = Array.isArray(b.recipients) ? b.recipients : [];
  if (!b.title || !recipients.length) return res.status(400).json(fail("A document title and at least one recipient are required."));
  const payload = { module: b.module || "academics", view: b.view || "lesson-plan", params: b.params || { id: b.ref_id } };
  const users = recipients.filter(x => x.kind === "user");
  const students = recipients.filter(x => x.kind === "student");
  let notified = 0, guardians = 0, blocked = 0;
  for (const u of users) {
    run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
      [u.id, `Shared with you: ${b.title}`,
        `${req.user.name} shared “${b.title}”${b.subtitle ? ` (${b.subtitle})` : ""} with you. Click to open the document.`,
        "share", JSON.stringify(payload)]);
    notified++;
  }
  if (students.length) {
    const channel = b.channel === "Email" ? "Email" : "SMS";
    const n = get("SELECT COUNT(*) c FROM comm_campaigns").c + 1;
    const campaignNo = `CMP-2026-${String(n).padStart(3, "0")}`;
    const reachable = students.filter(s => s.reachable && (channel === "Email" ? s.guardian_email : true));
    blocked = students.length - reachable.length;
    const cid = run(`INSERT INTO comm_campaigns (campaign_no, template_id, name, channels, audience, recipients, sent, failed, status, launched_at, launched_by, preview_json)
      VALUES (?,?,?,?,'Parents',?,?,0,'Sent',datetime('now'),?,?)`,
      [campaignNo, 3, `Document share — ${b.title}`, JSON.stringify([channel]), reachable.length, reachable.length, req.user.name,
        JSON.stringify({ generated: "share-document", doc: b.title, kind: b.kind })]).lastInsertRowid;
    for (const s of reachable.slice(0, 400))
      run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (?,?,?, 'Delivered', datetime('now'), ?)",
        [cid, channel === "Email" ? s.guardian_email : s.phone, channel, `${s.name} — ${b.title}`]);
    guardians = reachable.length;
  }
  const distId = run(`INSERT INTO lp_distributions (kind, ref_id, title, channel, recipients_json, sent_count, created_by)
    VALUES (?,?,?,?,?,?,?)`,
    [b.kind || "lesson_plan", b.ref_id || 0, b.title, b.channel || "In-app", JSON.stringify(recipients.map(x => ({ id: x.id || x.student_id, name: x.name, kind: x.kind }))), notified + guardians, req.user.id]).lastInsertRowid;
  audit(req.user, "SHARE_DOCUMENT", "lp_distribution", distId, { title: b.title, users: notified, guardians, blocked });
  res.json(ok({
    message: `Shared “${b.title}” with ${notified} staff (in-app notification)${guardians ? ` and ${guardians} parents via ${b.channel === "Email" ? "email" : "SMS"}` : ""}${blocked ? ` — ${blocked} parent(s) blocked by DND or missing contact` : ""}.`,
    notified, guardians, blocked,
  }));
});

export default r;
