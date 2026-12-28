// Assignment Studio — homework, classwork, projects and worksheets for every class, mounted at /api/hw.
// Built on the canonical `homework` table (shared with Academics) and its submissions, plus attachments
// stored in the database, sharing with co-teachers of the same subject and grade, copy-to-my-class and
// grading. Teachers work on the classes and subjects they teach; administrators see every class; a
// parent or student sees the published work of their own class only.
import { Router } from "express";
import { db, q, q1, run, requireAuth, audit } from "../lib/db.js";
import { familyStudentIds } from "../lib/family.js";

const r = Router();
const ADMIN = ["School Admin", "Super Admin", "Principal", "Vice Principal", "Academic Coordinator", "HOD"];
const isAdmin = (u) => ADMIN.includes(u?.role);
const KINDS = ["Homework", "Classwork", "Project", "Worksheet", "Practice", "Reading"];
const MAX_FILE = 8 * 1024 * 1024;
const now = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const today = () => new Date().toISOString().slice(0, 10);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const wrap = (fn) => async (req, res) => {
  try { const out = await fn(req, res); if (out !== undefined && !res.headersSent) res.json(out); }
  catch (e) { res.status(e.status || 500).json({ ok: false, error: e.status ? e.message : "Something went wrong: " + e.message }); }
};

let ready = false;
function ensure() {
  if (ready) return;
  const cols = new Set(q("PRAGMA table_info(homework)").map((c) => c.name));
  const add = (c, def) => { if (!cols.has(c)) db.exec(`ALTER TABLE homework ADD COLUMN ${c} ${def}`); };
  add("kind", "TEXT DEFAULT 'Homework'"); add("max_marks", "REAL"); add("created_at", "TEXT"); add("updated_at", "TEXT"); add("updated_by", "TEXT"); add("copied_from", "INTEGER");
  const sc = new Set(q("PRAGMA table_info(homework_submissions)").map((c) => c.name));
  if (!sc.has("feedback")) db.exec("ALTER TABLE homework_submissions ADD COLUMN feedback TEXT");
  if (!sc.has("checked_at")) db.exec("ALTER TABLE homework_submissions ADD COLUMN checked_at TEXT");
  db.exec(`CREATE TABLE IF NOT EXISTS hw_files (id INTEGER PRIMARY KEY AUTOINCREMENT, homework_id INTEGER NOT NULL, name TEXT, mime TEXT, size INTEGER,
      data BLOB, uploaded_by TEXT, uploaded_at TEXT);
    CREATE INDEX IF NOT EXISTS ix_hw_files ON hw_files(homework_id);
    CREATE TABLE IF NOT EXISTS hw_shares (id INTEGER PRIMARY KEY AUTOINCREMENT, homework_id INTEGER NOT NULL, teacher_id INTEGER NOT NULL, shared_by TEXT,
      shared_by_id INTEGER, note TEXT, at TEXT, UNIQUE(homework_id, teacher_id));
    CREATE TABLE IF NOT EXISTS hw_sub_files (id INTEGER PRIMARY KEY AUTOINCREMENT, homework_id INTEGER NOT NULL, student_id INTEGER NOT NULL, name TEXT, mime TEXT, size INTEGER,
      data BLOB, uploaded_at TEXT);
    CREATE INDEX IF NOT EXISTS ix_hw_sub_files ON hw_sub_files(homework_id, student_id);`);
  if (!sc.has("note")) db.exec("ALTER TABLE homework_submissions ADD COLUMN note TEXT");
  ready = true;
}
r.use("/api/hw", requireAuth(), (req, res, next) => { try { ensure(); next(); } catch (e) { next(e); } });

/* ───────────── who teaches what ───────────── */
function teachingPairs(u) {
  return q(`SELECT DISTINCT x.section_id, x.subject_id FROM (
      SELECT section_id, subject_id FROM teacher_subjects WHERE teacher_id=?
      UNION SELECT section_id, subject_id FROM timetable_slots WHERE teacher_id=?) x`, u.id, u.id);
}
const pairKey = (s, sub) => `${s}:${sub}`;
function familySections(u) {
  if (u.role === "Student" || u.role === "Parent") {
    const ids = familyStudentIds(u);
    return ids.length ? q(`SELECT DISTINCT section_id FROM students WHERE id IN (${ids.map(() => "?").join(",")})`, ...ids).map((x) => x.section_id) : [];
  }
  return [];
}
const isFamily = (u) => u.role === "Parent" || u.role === "Student";
function access(u, hw) {
  if (isAdmin(u)) return { view: true, edit: true };
  if (isFamily(u)) return { view: hw.status === "Published" && familySections(u).includes(hw.section_id), edit: false };
  const own = hw.teacher_id === u.id;
  const shared = !!q1("SELECT 1 FROM hw_shares WHERE homework_id=? AND teacher_id=?", hw.id, u.id);
  const teaches = teachingPairs(u).some((p) => p.section_id === hw.section_id && p.subject_id === hw.subject_id);
  return { view: own || shared || teaches, edit: own || teaches, shared };
}
function load(id, u, needEdit = false) {
  const hw = q1("SELECT * FROM homework WHERE id=? AND COALESCE(status,'')<>'Archived'", id);
  if (!hw) throw bad("Assignment not found", 404);
  const a = access(u, hw);
  if (!a.view) throw bad("This assignment is not shared with you.", 403);
  if (needEdit && !a.edit) throw bad("Only the teacher who set this assignment (or an administrator) can change it. Use “Copy to my class” to make your own version.", 403);
  return { hw, a };
}
const SELECT = `SELECT h.*, sub.name subject, g.name grade, g.id grade_id, s.name section, u.name teacher,
  (SELECT COUNT(*) FROM homework_submissions hs WHERE hs.homework_id=h.id) submitted,
  (SELECT COUNT(*) FROM homework_submissions hs WHERE hs.homework_id=h.id AND hs.status='Graded') graded,
  (SELECT COUNT(*) FROM students st WHERE st.section_id=h.section_id AND st.status='Active') students,
  (SELECT COUNT(*) FROM hw_files f WHERE f.homework_id=h.id) files,
  (SELECT COUNT(*) FROM hw_shares sh WHERE sh.homework_id=h.id) shares
  FROM homework h JOIN subjects sub ON sub.id=h.subject_id JOIN sections s ON s.id=h.section_id JOIN grades g ON g.id=s.grade_id
  LEFT JOIN users u ON u.id=h.teacher_id`;
const shape = (x, u) => ({ ...x, kind: x.kind || "Homework", class_label: `${x.grade} ${x.section}`, mine: x.teacher_id === u.id,
  overdue: x.status === "Published" && x.due_date && x.due_date < today() });

/** the signed-in student (or a parent's child) who is in this class */
function myStudentIn(u, sectionId) {
  const ids = familyStudentIds(u);
  if (!ids.length) return null;
  return q1(`SELECT id FROM students WHERE section_id=? AND id IN (${ids.map(() => "?").join(",")}) LIMIT 1`, sectionId, ...ids)?.id || null;
}

/* ───────────── routes ───────────── */
r.get("/api/hw/meta", wrap((req) => {
  const u = req.user; const admin = isAdmin(u);
  const sections = q(`SELECT s.id, g.name grade, s.name arm, g.id grade_id FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.order_no, s.name`)
    .map((s) => ({ id: s.id, grade_id: s.grade_id, label: `${s.grade} ${s.arm}` }));
  const subjects = q("SELECT id, name FROM subjects ORDER BY name");
  const pairs = admin || isFamily(u) ? [] : teachingPairs(u);
  return { ok: true, admin, family: isFamily(u), role: u.role, kinds: KINDS,
    teaching: pairs.map((p) => ({ section_id: p.section_id, subject_id: p.subject_id, label: `${sections.find((s) => s.id === p.section_id)?.label} · ${subjects.find((s) => s.id === p.subject_id)?.name}` }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    sections: admin ? sections : sections.filter((s) => pairs.some((p) => p.section_id === s.id)),
    subjects: admin ? subjects : subjects.filter((s) => pairs.some((p) => p.subject_id === s.id)) };
}));

r.get("/api/hw", wrap((req) => {
  const u = req.user; const scope = String(req.query.scope || "mine");
  const where = ["COALESCE(h.status,'')<>'Archived'"]; const args = [];
  if (req.query.section_id) { where.push("h.section_id=?"); args.push(Number(req.query.section_id)); }
  if (req.query.subject_id) { where.push("h.subject_id=?"); args.push(Number(req.query.subject_id)); }
  if (req.query.status) { where.push("h.status=?"); args.push(String(req.query.status)); }
  if (req.query.q) { where.push("(h.title LIKE ? OR h.description LIKE ?)"); args.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  let rows = q(`${SELECT} WHERE ${where.join(" AND ")} ORDER BY COALESCE(h.due_date,'') DESC, h.id DESC LIMIT 400`, ...args);
  if (isFamily(u)) { const secs = familySections(u); rows = rows.filter((x) => x.status === "Published" && secs.includes(x.section_id)); }
  else if (scope === "shared") { const ids = new Set(q("SELECT homework_id FROM hw_shares WHERE teacher_id=?", u.id).map((x) => x.homework_id)); rows = rows.filter((x) => ids.has(x.id)); }
  else if (scope === "all" && isAdmin(u)) { /* every class */ }
  else {
    const pairs = new Set(teachingPairs(u).map((p) => pairKey(p.section_id, p.subject_id)));
    rows = rows.filter((x) => x.teacher_id === u.id || (!isAdmin(u) && pairs.has(pairKey(x.section_id, x.subject_id))));
  }
  const out = rows.map((x) => shape(x, u));
  if (isFamily(u)) {
    const ids = familyStudentIds(u);
    if (ids.length) {
      const subs = q(`SELECT homework_id, status, score FROM homework_submissions WHERE student_id IN (${ids.map(() => "?").join(",")})`, ...ids);
      const by = new Map(subs.map((x) => [x.homework_id, x]));
      for (const x of out) { const m = by.get(x.id); x.my_status = m?.status || null; x.my_score = m?.score ?? null; }
    }
  }
  const week = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const mineAll = q(`${SELECT} WHERE COALESCE(h.status,'')<>'Archived' AND h.teacher_id=?`, u.id);
  return { ok: true, assignments: out.slice(0, 200), total: out.length,
    kpis: { active: mineAll.filter((x) => x.status === "Published" && (!x.due_date || x.due_date >= today())).length,
      due_week: mineAll.filter((x) => x.status === "Published" && x.due_date >= today() && x.due_date <= week).length,
      to_check: mineAll.reduce((a, x) => a + Math.max(0, x.submitted - x.graded), 0),
      drafts: mineAll.filter((x) => x.status === "Draft").length,
      shared_with_me: q1("SELECT COUNT(*) n FROM hw_shares sh JOIN homework h ON h.id=sh.homework_id WHERE sh.teacher_id=? AND COALESCE(h.status,'')<>'Archived'", u.id).n } };
}));

r.get("/api/hw/:id(\\d+)", wrap((req) => {
  const u = req.user; const { a } = load(req.params.id, u);
  const x = shape(q1(`${SELECT} WHERE h.id=?`, Number(req.params.id)), u);
  const files = q("SELECT id, name, mime, size, uploaded_by, uploaded_at FROM hw_files WHERE homework_id=? ORDER BY id", x.id);
  const shares = isFamily(u) ? [] : q("SELECT sh.teacher_id, u.name, sh.shared_by, sh.note, sh.at FROM hw_shares sh JOIN users u ON u.id=sh.teacher_id WHERE sh.homework_id=? ORDER BY sh.at DESC", x.id);
  const subs = isFamily(u) ? [] : q(`SELECT st.id student_id, TRIM(st.first_name||' '||COALESCE(st.last_name,'')) name, st.admission_no, st.roll_no,
      hs.status, hs.score, hs.submitted_at, hs.feedback FROM students st LEFT JOIN homework_submissions hs ON hs.student_id=st.id AND hs.homework_id=?
      WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no, name`, x.id, x.section_id);
  if (!isFamily(u)) {
    const sf = q("SELECT id, student_id, name, mime, size, uploaded_at FROM hw_sub_files WHERE homework_id=? ORDER BY id", x.id);
    for (const s of subs) s.files = sf.filter((f) => f.student_id === s.student_id);
  }
  let mine = null;
  if (isFamily(u)) {
    const sid = myStudentIn(u, x.section_id);
    if (sid) {
      const hs = q1("SELECT status, score, feedback, submitted_at, checked_at, note FROM homework_submissions WHERE homework_id=? AND student_id=?", x.id, sid);
      mine = { student_id: sid, ...(hs || { status: null }), files: q("SELECT id, name, mime, size, uploaded_at FROM hw_sub_files WHERE homework_id=? AND student_id=? ORDER BY id", x.id, sid) };
    }
  }
  const canSubmit = u.role === "Student" && !!mine && x.status === "Published" && mine.status !== "Graded";
  return { ok: true, assignment: x, files, shares, submissions: subs, mine, can: { edit: a.edit, share: a.edit, grade: a.edit, submit: canSubmit } };
}));

function validate(b, u) {
  const title = String(b.title || "").trim(); if (!title) throw bad("Give the assignment a title.");
  if (title.length > 160) throw bad("Keep the title under 160 characters.");
  const section_id = Number(b.section_id), subject_id = Number(b.subject_id);
  if (!section_id || !subject_id) throw bad("Choose the class and the subject.");
  if (!isAdmin(u) && !teachingPairs(u).some((p) => p.section_id === section_id && p.subject_id === subject_id)) throw bad("You can set work only for the classes and subjects you teach.", 403);
  const kind = KINDS.includes(b.kind) ? b.kind : "Homework";
  const assigned = String(b.assigned_date || today()).slice(0, 10); const due = b.due_date ? String(b.due_date).slice(0, 10) : null;
  if (due && due < assigned) throw bad("The due date can't be before the date it is set.");
  const max = b.max_marks === "" || b.max_marks == null ? null : Number(b.max_marks);
  if (max != null && (Number.isNaN(max) || max < 0 || max > 1000)) throw bad("Marks must be between 0 and 1000.");
  const status = b.status === "Draft" ? "Draft" : "Published";
  return { title, section_id, subject_id, kind, assigned, due, max, status, description: String(b.description || "").slice(0, 8000) };
}
r.post("/api/hw", wrap((req) => {
  const u = req.user; if (isFamily(u)) throw bad("Only teachers can set assignments.", 403);
  const v = validate(req.body || {}, u);
  const id = Number(run(`INSERT INTO homework (section_id,subject_id,teacher_id,title,description,assigned_date,due_date,status,kind,max_marks,created_at,updated_at,updated_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, v.section_id, v.subject_id, u.id, v.title, v.description, v.assigned, v.due, v.status, v.kind, v.max, now(), now(), u.name).lastInsertRowid);
  audit(u, "CREATE", "homework", id, { title: v.title, status: v.status });
  return { ok: true, id };
}));
r.put("/api/hw/:id(\\d+)", wrap((req) => {
  const u = req.user; const { hw } = load(req.params.id, u, true);
  const v = validate({ ...hw, ...req.body }, u);
  run(`UPDATE homework SET section_id=?, subject_id=?, title=?, description=?, assigned_date=?, due_date=?, status=?, kind=?, max_marks=?, updated_at=?, updated_by=? WHERE id=?`,
    v.section_id, v.subject_id, v.title, v.description, v.assigned, v.due, v.status, v.kind, v.max, now(), u.name, hw.id);
  audit(u, "UPDATE", "homework", hw.id, { title: v.title, status: v.status });
  return { ok: true, id: hw.id };
}));
r.delete("/api/hw/:id(\\d+)", wrap((req) => {
  const u = req.user; const { hw } = load(req.params.id, u, true);
  run("UPDATE homework SET status='Archived', updated_at=?, updated_by=? WHERE id=?", now(), u.name, hw.id);
  audit(u, "ARCHIVE", "homework", hw.id, { title: hw.title });
  return { ok: true };
}));

/* attachments */
r.post("/api/hw/:id(\\d+)/files", wrap((req) => {
  const u = req.user; const { hw } = load(req.params.id, u, true);
  const b = req.body || {}; const name = String(b.name || "file").slice(0, 160);
  const m = /^data:([^;]+);base64,(.*)$/s.exec(String(b.data || ""));
  if (!m) throw bad("The file could not be read. Try choosing it again.");
  const buf = Buffer.from(m[2], "base64");
  if (!buf.length) throw bad("That file is empty.");
  if (buf.length > MAX_FILE) throw bad(`${name} is larger than 8 MB. Compress it or share a link instead.`);
  if ((q1("SELECT COUNT(*) n FROM hw_files WHERE homework_id=?", hw.id).n) >= 10) throw bad("An assignment can hold up to 10 files.");
  const id = Number(run("INSERT INTO hw_files (homework_id,name,mime,size,data,uploaded_by,uploaded_at) VALUES (?,?,?,?,?,?,?)", hw.id, name, m[1] || "application/octet-stream", buf.length, buf, u.name, now()).lastInsertRowid);
  run("UPDATE homework SET updated_at=?, updated_by=? WHERE id=?", now(), u.name, hw.id);
  return { ok: true, file: { id, name, mime: m[1], size: buf.length } };
}));
r.delete("/api/hw/:id(\\d+)/files/:fid(\\d+)", wrap((req) => {
  const u = req.user; const { hw } = load(req.params.id, u, true);
  run("DELETE FROM hw_files WHERE id=? AND homework_id=?", Number(req.params.fid), hw.id);
  return { ok: true };
}));
r.get("/api/hw/files/:fid(\\d+)", wrap((req, res) => {
  const f = q1("SELECT * FROM hw_files WHERE id=?", Number(req.params.fid)); if (!f) throw bad("File not found", 404);
  load(f.homework_id, req.user);
  res.setHeader("Content-Type", f.mime || "application/octet-stream");
  res.setHeader("Content-Disposition", `${req.query.download ? "attachment" : "inline"}; filename="${String(f.name).replace(/[^\w.\- ]/g, "_")}"`);
  res.end(f.data);
}));

/* sharing with co-teachers */
r.get("/api/hw/:id(\\d+)/co-teachers", wrap((req) => {
  const u = req.user; const { hw } = load(req.params.id, u, true);
  const grade = q1("SELECT grade_id FROM sections WHERE id=?", hw.section_id)?.grade_id;
  const rows = q(`SELECT u.id, u.name, u.role, GROUP_CONCAT(DISTINCT s.name) classes, MAX(x.section_id=?) same_class FROM (
      SELECT teacher_id, section_id FROM teacher_subjects WHERE subject_id=?
      UNION SELECT teacher_id, section_id FROM timetable_slots WHERE subject_id=?) x
    JOIN users u ON u.id=x.teacher_id JOIN sections s ON s.id=x.section_id JOIN grades g ON g.id=s.grade_id
    WHERE s.grade_id=? AND u.id<>? GROUP BY u.id ORDER BY same_class DESC, u.name`, hw.section_id, hw.subject_id, hw.subject_id, grade, hw.teacher_id || 0);
  const shared = new Set(q("SELECT teacher_id FROM hw_shares WHERE homework_id=?", hw.id).map((x) => x.teacher_id));
  return { ok: true, subject: q1("SELECT name FROM subjects WHERE id=?", hw.subject_id)?.name, grade: q1("SELECT name FROM grades WHERE id=?", grade)?.name,
    teachers: rows.filter((t) => t.id !== u.id).map((t) => ({ ...t, classes: `${q1("SELECT name FROM grades WHERE id=?", grade)?.name || ""} ${String(t.classes || "").split(",").sort().join(", ")}`.trim(), same_class: !!t.same_class, shared: shared.has(t.id) })) };
}));
r.post("/api/hw/:id(\\d+)/share", wrap((req) => {
  const u = req.user; const { hw } = load(req.params.id, u, true);
  const ids = [...new Set((req.body?.teacher_ids || []).map(Number).filter(Boolean))];
  if (!ids.length) throw bad("Choose at least one teacher.");
  const note = String(req.body?.note || "").trim().slice(0, 300);
  const subj = q1("SELECT name FROM subjects WHERE id=?", hw.subject_id)?.name;
  let n = 0;
  db.transaction(() => {
    for (const tid of ids) {
      if (!q1("SELECT 1 FROM users WHERE id=?", tid)) continue;
      const ins = run("INSERT OR IGNORE INTO hw_shares (homework_id,teacher_id,shared_by,shared_by_id,note,at) VALUES (?,?,?,?,?,?)", hw.id, tid, u.name, u.id, note || null, now());
      if (ins.changes) { n++; run("INSERT INTO notifications (user_id,title,body,kind,payload_json) VALUES (?,?,?,?,?)", tid, `${u.name} shared an assignment with you`,
        `${hw.title} · ${subj}${note ? ` — “${note}”` : ""}`, "lms", JSON.stringify({ module: "lms", view: "assignments", id: hw.id })); }
    }
  })();
  audit(u, "SHARE", "homework", hw.id, { teachers: ids });
  return { ok: true, shared: n };
}));
r.delete("/api/hw/:id(\\d+)/share/:tid(\\d+)", wrap((req) => {
  const u = req.user; const { hw } = load(req.params.id, u, true);
  run("DELETE FROM hw_shares WHERE homework_id=? AND teacher_id=?", hw.id, Number(req.params.tid));
  return { ok: true };
}));
/* a shared (or any visible) assignment becomes the teacher's own draft for one of their classes */
r.post("/api/hw/:id(\\d+)/copy", wrap((req) => {
  const u = req.user; if (isFamily(u)) throw bad("Only teachers can copy assignments.", 403);
  const { hw } = load(req.params.id, u);
  const section_id = Number(req.body?.section_id);
  const v = validate({ ...hw, section_id, status: "Draft", assigned_date: today(), due_date: hw.due_date && hw.due_date >= today() ? hw.due_date : null }, u);
  const id = Number(run(`INSERT INTO homework (section_id,subject_id,teacher_id,title,description,assigned_date,due_date,status,kind,max_marks,created_at,updated_at,updated_by,copied_from)
    VALUES (?,?,?,?,?,?,?, 'Draft', ?,?,?,?,?,?)`, v.section_id, v.subject_id, u.id, v.title, v.description, v.assigned, v.due, v.kind, v.max, now(), now(), u.name, hw.id).lastInsertRowid);
  run("INSERT INTO hw_files (homework_id,name,mime,size,data,uploaded_by,uploaded_at) SELECT ?, name, mime, size, data, uploaded_by, uploaded_at FROM hw_files WHERE homework_id=?", id, hw.id);
  audit(u, "COPY", "homework", id, { from: hw.id });
  return { ok: true, id };
}));

/* checking work */
r.put("/api/hw/:id(\\d+)/submissions/:sid(\\d+)", wrap((req) => {
  const u = req.user; const { hw } = load(req.params.id, u, true);
  const sid = Number(req.params.sid);
  if (!q1("SELECT 1 FROM students WHERE id=? AND section_id=?", sid, hw.section_id)) throw bad("That learner is not in this class.");
  const b = req.body || {};
  const status = ["Submitted", "Late", "Graded", "Missing"].includes(b.status) ? b.status : "Graded";
  const score = b.score === "" || b.score == null ? null : Number(b.score);
  if (score != null && (Number.isNaN(score) || score < 0 || (hw.max_marks != null && score > hw.max_marks))) throw bad(`Score must be between 0 and ${hw.max_marks ?? "the maximum"}.`);
  const feedback = String(b.feedback || "").slice(0, 500) || null;
  const cur = q1("SELECT id FROM homework_submissions WHERE homework_id=? AND student_id=?", hw.id, sid);
  if (status === "Missing") { if (cur) run("DELETE FROM homework_submissions WHERE id=?", cur.id); return { ok: true }; }
  if (cur) run("UPDATE homework_submissions SET status=?, score=?, feedback=?, checked_at=? WHERE id=?", status, score, feedback, status === "Graded" ? now() : null, cur.id);
  else run("INSERT INTO homework_submissions (homework_id,student_id,submitted_at,status,score,feedback,checked_at) VALUES (?,?,?,?,?,?,?)", hw.id, sid, now(), status, score, feedback, status === "Graded" ? now() : null);
  return { ok: true };
}));

/* the learner hands work in: files (photos of the notebook, PDFs, documents) and a short note */
r.post("/api/hw/:id(\\d+)/submit", wrap((req) => {
  const u = req.user;
  if (u.role !== "Student") throw bad("Only the student can hand in their own work.", 403);
  const { hw } = load(req.params.id, u);
  if (hw.status !== "Published") throw bad("This assignment is not open for submissions.");
  const sid = myStudentIn(u, hw.section_id); if (!sid) throw bad("This assignment is not for your class.", 403);
  const cur = q1("SELECT * FROM homework_submissions WHERE homework_id=? AND student_id=?", hw.id, sid);
  if (cur?.status === "Graded") throw bad("Your teacher has already checked this work, so it can't be changed now.");
  const b = req.body || {};
  const files = Array.isArray(b.files) ? b.files.slice(0, 6) : [];
  const note = String(b.note || "").trim().slice(0, 1000) || null;
  const have = q1("SELECT COUNT(*) n FROM hw_sub_files WHERE homework_id=? AND student_id=?", hw.id, sid).n;
  if (!files.length && !note && !have) throw bad("Add a file or write a note before you hand it in.");
  if (have + files.length > 6) throw bad("You can attach up to 6 files to one submission.");
  const decoded = files.map((f) => {
    const name = String(f?.name || "file").slice(0, 160);
    const m = /^data:([^;]+);base64,(.*)$/s.exec(String(f?.data || ""));
    if (!m) throw bad(`${name} could not be read. Try choosing it again.`);
    const buf = Buffer.from(m[2], "base64");
    if (!buf.length) throw bad(`${name} is empty.`);
    if (buf.length > MAX_FILE) throw bad(`${name} is larger than 8 MB. Take a smaller photo or compress the file.`);
    return { name, mime: m[1] || "application/octet-stream", buf };
  });
  for (const f of decoded) run("INSERT INTO hw_sub_files (homework_id,student_id,name,mime,size,data,uploaded_at) VALUES (?,?,?,?,?,?,?)", hw.id, sid, f.name, f.mime, f.buf.length, f.buf, now());
  const status = hw.due_date && today() > hw.due_date ? "Late" : "Submitted";
  if (cur) run("UPDATE homework_submissions SET status=?, submitted_at=?, note=COALESCE(?, note) WHERE id=?", status, now(), note, cur.id);
  else run("INSERT INTO homework_submissions (homework_id,student_id,submitted_at,status,note) VALUES (?,?,?,?,?)", hw.id, sid, now(), status, note);
  audit(u, "SUBMIT", "homework", hw.id, { files: decoded.length });
  return { ok: true, status };
}));
r.delete("/api/hw/:id(\\d+)/submit/files/:fid(\\d+)", wrap((req) => {
  const u = req.user;
  if (u.role !== "Student") throw bad("Only the student can change their own work.", 403);
  const { hw } = load(req.params.id, u);
  const sid = myStudentIn(u, hw.section_id); if (!sid) throw bad("This assignment is not for your class.", 403);
  if (q1("SELECT status FROM homework_submissions WHERE homework_id=? AND student_id=?", hw.id, sid)?.status === "Graded") throw bad("Your teacher has already checked this work.");
  run("DELETE FROM hw_sub_files WHERE id=? AND homework_id=? AND student_id=?", Number(req.params.fid), hw.id, sid);
  return { ok: true };
}));
r.get("/api/hw/sub-files/:fid(\\d+)", wrap((req, res) => {
  const f = q1("SELECT * FROM hw_sub_files WHERE id=?", Number(req.params.fid)); if (!f) throw bad("File not found", 404);
  const { a } = load(f.homework_id, req.user);
  if (isFamily(req.user)) { if (!familyStudentIds(req.user).includes(f.student_id)) throw bad("This file is not yours.", 403); }
  else if (!a.edit && !isAdmin(req.user)) throw bad("Only the class's teacher can open learners' work.", 403);
  res.setHeader("Content-Type", f.mime || "application/octet-stream");
  res.setHeader("Content-Disposition", `${req.query.download ? "attachment" : "inline"}; filename="${String(f.name).replace(/[^\w.\- ]/g, "_")}"`);
  res.end(f.data);
}));

export default r;
