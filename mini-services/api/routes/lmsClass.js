// LMS for the classroom — one place that knows who sits in which class and who teaches it.
//
//  • Students and parents: "My Classes" (/api/lms/my) — the student's section, every subject with its
//    teacher and digital classroom, today's periods, live classes that are on now (Join) and the ones the
//    teachers have scheduled, and the online assessments set for the class (/api/lms/my/assessments).
//    Read-only, except that the student answers online assessments and uploads answer sheets.
//  • Teaching staff: the classes they may schedule or run live and set assessments for
//    (/api/lms/teach/options), creating assessments with questions or an upload task, and checking them.
//
// Who may do what: only teaching staff (and the school's leadership) create or change classrooms, live
// classes and assessments. Students and parents never create; they see their own class only.
import { Router } from "express";
import { db, q, q1, run, requireAuth, audit } from "../lib/db.js";
import { familyStudentIds } from "../lib/family.js";

const r = Router();
export const LEADERS = ["School Admin", "Super Admin", "Principal", "Vice Principal", "Academic Coordinator", "HOD"];
export const TEACHING = [...LEADERS, "Teacher"];
const isLeader = (u) => LEADERS.includes(u?.role);
const isFamily = (u) => u?.role === "Student" || u?.role === "Parent";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MAX_FILE = 8 * 1024 * 1024;
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const wrap = (fn) => async (req, res) => {
  try { const out = await fn(req, res); if (out !== undefined && !res.headersSent) res.json(out); }
  catch (e) { res.status(e.status || 500).json({ ok: false, error: e.status ? e.message : "Something went wrong: " + e.message }); }
};
const safe = (fn, d) => { try { return fn(); } catch { return d; } };

/* ───────────── school clock ───────────── */
function schoolTz() {
  const raw = safe(() => q1("SELECT timezone FROM school_settings LIMIT 1")?.timezone, null) || "Asia/Kolkata";
  const tz = String(raw).split(" ")[0];
  try { new Intl.DateTimeFormat("en-GB", { timeZone: tz }); return tz; } catch { return "Asia/Kolkata"; }
}
/** "YYYY-MM-DD HH:MM:SS" in the school's own time zone (live classes are stored in school time) */
export function schoolNow(offsetMs = 0) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: schoolTz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .format(new Date(Date.now() + offsetMs)).replace("T", " ");
}
const dayName = (ymd) => DAYS[new Date(`${ymd}T12:00:00Z`).getUTCDay()];
const norm = (t) => String(t || "").replace("T", " ").slice(0, 19);

/* ───────────── schema (idempotent) ───────────── */
let ready = false;
export function ensureLms() {
  if (ready) return;
  const addCols = (table, defs) => {
    const have = new Set(q(`PRAGMA table_info(${table})`).map((c) => c.name));
    for (const [c, def] of defs) if (!have.has(c)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${c} ${def}`);
  };
  addCols("lms_live_classes", [["section_id", "INTEGER"], ["created_by", "INTEGER"], ["description", "TEXT"]]);
  addCols("live_rooms", [["section_id", "INTEGER"]]);
  addCols("lms_assessments", [["section_id", "INTEGER"], ["mode", "TEXT DEFAULT 'online'"], ["instructions", "TEXT"], ["created_by", "INTEGER"],
    ["live_class_id", "INTEGER"], ["created_at", "TEXT"], ["show_answers", "INTEGER DEFAULT 1"]]);
  addCols("lms_assessment_results", [["status", "TEXT"], ["answers_json", "TEXT"], ["feedback", "TEXT"], ["note", "TEXT"], ["checked_at", "TEXT"],
    ["file_name", "TEXT"], ["file_mime", "TEXT"], ["file_size", "INTEGER"], ["file_data", "BLOB"], ["online_score", "REAL"]]);
  db.exec(`CREATE TABLE IF NOT EXISTS lms_assessment_questions (id INTEGER PRIMARY KEY AUTOINCREMENT, assessment_id INTEGER NOT NULL,
      order_no INTEGER, prompt TEXT NOT NULL, options TEXT NOT NULL, answer_index INTEGER NOT NULL, marks REAL DEFAULT 1, explanation TEXT);
    CREATE INDEX IF NOT EXISTS ix_lms_aq ON lms_assessment_questions(assessment_id);
    CREATE INDEX IF NOT EXISTS ix_lms_ar ON lms_assessment_results(assessment_id, student_id);`);
  ready = true;
  safe(() => seedDemo(), null);
}
r.use(["/api/lms/my", "/api/lms/teach", "/api/lms/assess"], requireAuth(), (req, res, next) => { try { ensureLms(); next(); } catch (e) { next(e); } });

/* ───────────── who sits where, who teaches what ───────────── */
function teachingPairs(uid) {
  return q(`SELECT DISTINCT section_id, subject_id FROM (
      SELECT section_id, subject_id FROM teacher_subjects WHERE teacher_id=?
      UNION SELECT section_id, subject_id FROM timetable_slots WHERE teacher_id=?)`, uid, uid);
}
export const teaches = (u, sectionId, subjectId) => isLeader(u) || teachingPairs(u.id).some((p) => p.section_id === Number(sectionId) && p.subject_id === Number(subjectId));

/** the main teacher of each subject in a section: most periods there, then the one who teaches it most widely */
function subjectTeachers(sectionId) {
  const rows = q(`SELECT t.subject_id, t.teacher_id, COUNT(*) n,
      (SELECT COUNT(DISTINCT t2.section_id) FROM timetable_slots t2 WHERE t2.teacher_id=t.teacher_id AND t2.subject_id=t.subject_id) breadth
    FROM timetable_slots t WHERE t.section_id=? AND t.teacher_id IS NOT NULL GROUP BY t.subject_id, t.teacher_id`, sectionId);
  const best = new Map();
  for (const x of rows) {
    const b = best.get(x.subject_id);
    if (!b || x.n > b.n || (x.n === b.n && (x.breadth > b.breadth || (x.breadth === b.breadth && x.teacher_id < b.teacher_id)))) best.set(x.subject_id, x);
  }
  return best;
}
const userName = (id) => (id ? safe(() => q1("SELECT name FROM users WHERE id=?", id)?.name, null) : null);

function sectionRow(id) {
  return q1(`SELECT s.id, s.name, s.grade_id, g.name grade FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, id);
}
/** the student this request is about: the student themself, or the parent's chosen child */
function familyStudent(req) {
  const ids = familyStudentIds(req.user);
  if (!ids.length) throw bad(req.user.role === "Student" ? "Your LearnX access is active only while you are enrolled at the school." : "No child is linked to this parent account yet. Ask the school office to link your child.", 403);
  const want = Number(req.query.student_id || req.body?.student_id || 0);
  const id = want && ids.includes(want) ? want : ids[0];
  const st = q1(`SELECT st.id, TRIM(st.first_name||' '||COALESCE(st.last_name,'')) name, st.admission_no, st.roll_no, st.section_id, st.grade_id, g.name grade, sec.name section
    FROM students st JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id WHERE st.id=?`, id);
  if (!st?.section_id) throw bad("You are not placed in a class section yet. The school office will do this.", 403);
  const children = ids.length > 1 ? q(`SELECT st.id, TRIM(st.first_name||' '||COALESCE(st.last_name,'')) name, g.name grade, sec.name section
    FROM students st JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id WHERE st.id IN (${ids.map(() => "?").join(",")})`, ...ids) : [];
  return { st, children };
}
/** SQL that matches a live session (x) to a section: its own section, its classroom's section, or a grade-wide session */
const FOR_SECTION = `(x.section_id=@sec OR cr.section_id=@sec OR (x.section_id IS NULL AND cr.section_id IS NULL AND x.grade_id=@grade))`;
export function familySectionIds(u) {
  if (!isFamily(u)) return null;
  const ids = familyStudentIds(u);
  return ids.length ? q(`SELECT DISTINCT section_id, grade_id FROM students WHERE id IN (${ids.map(() => "?").join(",")}) AND section_id IS NOT NULL`, ...ids) : [];
}
/** does this live room / session belong to one of these sections? */
export function sessionInSections(row, secs) {
  if (!secs) return true;
  const crSec = row.classroom_id ? q1("SELECT section_id FROM lms_classrooms WHERE id=?", row.classroom_id)?.section_id : null;
  return secs.some((s) => row.section_id === s.section_id || crSec === s.section_id || (!row.section_id && !crSec && row.grade_id === s.grade_id));
}
/** resolve the class a teacher picked: section → grade + the subject's digital classroom */
export function resolveClass(sectionId, subjectId) {
  const sec = sectionId ? sectionRow(Number(sectionId)) : null;
  if (!sec) return null;
  const cr = subjectId ? q1("SELECT id FROM lms_classrooms WHERE section_id=? AND subject_id=? ORDER BY id LIMIT 1", sec.id, Number(subjectId)) : null;
  return { section_id: sec.id, grade_id: sec.grade_id, classroom_id: cr?.id ?? null, label: `${sec.grade} ${sec.name}` };
}

/* ───────────── live sessions for a section ───────────── */
function liveNow(st) {
  return q(`SELECT x.id, x.code, x.title, x.started_at, x.created_at, x.locked, sub.name subject, u.name teacher, x.host_user_id,
      (SELECT COUNT(*) FROM live_participants lp WHERE lp.room_id=x.id AND lp.status='admitted') in_class
    FROM live_rooms x LEFT JOIN lms_classrooms cr ON cr.id=x.classroom_id LEFT JOIN subjects sub ON sub.id=x.subject_id LEFT JOIN users u ON u.id=x.host_user_id
    WHERE x.status='live' AND ${FOR_SECTION} ORDER BY x.created_at DESC`, { sec: st.section_id, grade: st.grade_id });
}
function sessions(st, { from, to, statuses, order = "ASC", limit = 40 }) {
  return q(`SELECT x.id, x.title, x.description, REPLACE(x.start_time,'T',' ') start_time, REPLACE(x.end_time,'T',' ') end_time, x.status, x.meeting_url,
      sub.name subject, x.subject_id, u.name teacher, cr.name classroom, lr.code room_code, lr.status room_status,
      (SELECT COUNT(*) FROM lms_assessments a WHERE a.live_class_id=x.id AND a.status='Published') shared_assessments
    FROM lms_live_classes x LEFT JOIN lms_classrooms cr ON cr.id=x.classroom_id LEFT JOIN subjects sub ON sub.id=x.subject_id
    LEFT JOIN users u ON u.id=x.teacher_id LEFT JOIN live_rooms lr ON lr.schedule_id=x.id AND lr.status='live'
    WHERE ${FOR_SECTION} AND x.status IN (${statuses.map((s) => `'${s}'`).join(",")})
      ${from ? "AND REPLACE(x.end_time,'T',' ') >= @from" : ""} ${to ? "AND REPLACE(x.start_time,'T',' ') < @to" : ""}
    ORDER BY REPLACE(x.start_time,'T',' ') ${order} LIMIT ${limit}`, { sec: st.section_id, grade: st.grade_id, ...(from ? { from } : {}), ...(to ? { to } : {}) });
}

/* ───────────── student / parent: My Classes ───────────── */
r.get("/api/lms/my", wrap((req) => {
  if (!isFamily(req.user)) throw bad("My Classes is for students and parents. Teachers use Digital Classrooms and Live Classes.", 403);
  const { st, children } = familyStudent(req);
  const now = schoolNow(); const today = now.slice(0, 10); const hm = now.slice(11, 16);
  const teachers = subjectTeachers(st.section_id);
  const live = liveNow(st);
  const liveBySubject = new Map(); for (const l of live) if (l.subject) liveBySubject.set(l.subject, l);

  // every subject the class has on its timetable, with its teacher and digital classroom
  const subjRows = q(`SELECT t.subject_id, sub.name subject, COUNT(*) periods FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id
    WHERE t.section_id=? GROUP BY t.subject_id ORDER BY sub.name`, st.section_id);
  const rooms = q(`SELECT cr.id, cr.name, cr.subject_id, cr.online_link, cr.status, sub.name subject FROM lms_classrooms cr JOIN subjects sub ON sub.id=cr.subject_id
    WHERE cr.section_id=? AND COALESCE(cr.status,'Active')='Active'`, st.section_id);
  const roomBySub = new Map(rooms.map((x) => [x.subject_id, x]));
  const subjects = subjRows.map((x) => {
    const t = teachers.get(x.subject_id); const cr = roomBySub.get(x.subject_id);
    const next = sessions(st, { from: now, statuses: ["Scheduled", "Live"], limit: 40 }).find((s) => s.subject_id === x.subject_id) || null;
    return { subject_id: x.subject_id, subject: x.subject, periods_per_week: x.periods, teacher: userName(t?.teacher_id) || "To be assigned",
      classroom: cr ? { id: cr.id, name: cr.name, online_link: cr.online_link } : null,
      live: liveBySubject.get(x.subject) || null, next_session: next ? { id: next.id, title: next.title, start_time: next.start_time } : null };
  });
  for (const cr of rooms) if (!subjects.some((s) => s.subject_id === cr.subject_id)) {
    subjects.push({ subject_id: cr.subject_id, subject: cr.subject, periods_per_week: 0, teacher: "—", classroom: { id: cr.id, name: cr.name, online_link: cr.online_link }, live: liveBySubject.get(cr.subject) || null, next_session: null });
  }

  // today's periods, each with the teacher and whether it is on now
  const day = dayName(today);
  const periods = q(`SELECT t.period, t.start_time, t.end_time, sub.name subject, u.name teacher FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id
    LEFT JOIN users u ON u.id=t.teacher_id WHERE t.section_id=? AND t.day=? ORDER BY t.period`, st.section_id, day)
    .map((p) => ({ ...p, state: hm >= p.end_time ? "done" : hm >= p.start_time ? "now" : "later", live: liveBySubject.get(p.subject) || null }));

  const upcoming = sessions(st, { from: now, statuses: ["Scheduled", "Live"], limit: 30 });
  const past = sessions(st, { to: now, statuses: ["Completed", "Live"], order: "DESC", limit: 12 }).filter((s) => !s.room_code);
  const quizzes = liveQuizzes(st);
  const a = assessmentsFor(st, now);
  return {
    ok: true, now, today, day, student: st, children,
    class_label: `${st.grade} ${st.section}`, class_teacher: userName(q1("SELECT class_teacher_id FROM sections WHERE id=?", st.section_id)?.class_teacher_id),
    live_now: live, today_periods: periods, subjects, upcoming, past, live_quizzes: quizzes,
    counts: { live: live.length, upcoming: upcoming.length, assessments_open: a.filter((x) => x.state === "open").length,
      subjects: subjects.length, classrooms: rooms.length },
    can_submit: req.user.role === "Student",
  };
}));

/** quizzes teachers ran inside this class's live sessions, with how the student did */
function liveQuizzes(st) {
  const userId = safe(() => q1("SELECT u.id FROM users u WHERE lower(u.email) LIKE lower(?) || '@%' AND u.role='Student'", st.admission_no)?.id, null);
  const rows = q(`SELECT qz.id, qz.title, qz.created_at, x.title room_title, sub.name subject, u.name teacher,
      (SELECT COUNT(*) FROM live_quiz_questions qq WHERE qq.quiz_id=qz.id) questions
    FROM live_quizzes qz JOIN live_rooms x ON x.id=qz.room_id LEFT JOIN lms_classrooms cr ON cr.id=x.classroom_id
    LEFT JOIN subjects sub ON sub.id=x.subject_id LEFT JOIN users u ON u.id=x.host_user_id
    WHERE ${FOR_SECTION} ORDER BY qz.created_at DESC LIMIT 12`, { sec: st.section_id, grade: st.grade_id });
  return rows.map((z) => {
    const mine = userId ? q1(`SELECT COUNT(*) answered, SUM(qa.correct) correct, SUM(qa.points) points FROM live_quiz_answers qa
      JOIN live_participants p ON p.id=qa.participant_id WHERE qa.quiz_id=? AND p.user_id=?`, z.id, userId) : null;
    return { ...z, answered: mine?.answered || 0, correct: mine?.correct || 0, points: mine?.points || 0 };
  });
}

/* ───────────── online assessments ───────────── */
function stateOf(a, res, now) {
  const ws = norm(a.window_start), we = norm(a.window_end);
  if (res) return res.status === "Submitted" || (res.status == null && res.score == null) ? "submitted" : "checked";
  if (ws && now < ws) return "upcoming";
  if (we && now > we) return "closed";
  return "open";
}
function assessmentsFor(st, now) {
  const rows = q(`SELECT a.id, a.title, a.subject_id, sub.name subject, a.duration_min, a.max_score, a.window_start, a.window_end, a.status,
      COALESCE(a.mode,'online') mode, a.instructions, a.live_class_id, a.created_by, u.name teacher, lc.title live_title,
      (SELECT COUNT(*) FROM lms_assessment_questions qq WHERE qq.assessment_id=a.id) questions, a.total_questions
    FROM lms_assessments a LEFT JOIN subjects sub ON sub.id=a.subject_id LEFT JOIN lms_classrooms cr ON cr.id=a.classroom_id
    LEFT JOIN users u ON u.id=a.created_by LEFT JOIN lms_live_classes lc ON lc.id=a.live_class_id
    WHERE a.status='Published' AND (a.section_id=@sec OR cr.section_id=@sec OR (a.section_id IS NULL AND cr.section_id IS NULL AND a.grade_id=@grade))
    ORDER BY COALESCE(a.window_end,'') DESC, a.id DESC LIMIT 60`, { sec: st.section_id, grade: st.grade_id });
  return rows.map((a) => {
    const res = q1("SELECT score, status, submitted_at, feedback, file_name, online_score FROM lms_assessment_results WHERE assessment_id=? AND student_id=? ORDER BY id DESC LIMIT 1", a.id, st.id);
    const ready = a.mode === "upload" || a.questions > 0;
    return { ...a, ready, state: stateOf(a, res, now), result: res ? { score: res.score, status: res.status || "Checked", submitted_at: res.submitted_at, feedback: res.feedback, file_name: res.file_name, online_score: res.online_score } : null };
  }).filter((a) => a.ready || a.result || a.state === "closed");
}
r.get("/api/lms/my/assessments", wrap((req) => {
  if (!isFamily(req.user)) throw bad("This list is for students and parents.", 403);
  const { st, children } = familyStudent(req);
  const now = schoolNow();
  return { ok: true, now, student: st, children, assessments: assessmentsFor(st, now), can_submit: req.user.role === "Student" };
}));

function loadAssessment(id) {
  const a = q1(`SELECT a.*, COALESCE(a.mode,'online') mode, sub.name subject, g.name grade, u.name teacher, lc.title live_title, cr.section_id cr_section
    FROM lms_assessments a LEFT JOIN subjects sub ON sub.id=a.subject_id LEFT JOIN grades g ON g.id=a.grade_id
    LEFT JOIN users u ON u.id=a.created_by LEFT JOIN lms_live_classes lc ON lc.id=a.live_class_id LEFT JOIN lms_classrooms cr ON cr.id=a.classroom_id WHERE a.id=?`, Number(id));
  if (!a) throw bad("Assessment not found", 404);
  a.section = a.section_id || a.cr_section || null;
  return a;
}
const forStudent = (a, st) => a.status === "Published" && (a.section === st.section_id || (!a.section && a.grade_id === st.grade_id));
const questionsOf = (id) => q("SELECT id, order_no, prompt, options, answer_index, marks, explanation FROM lms_assessment_questions WHERE assessment_id=? ORDER BY order_no, id", id)
  .map((x) => ({ ...x, options: safe(() => JSON.parse(x.options), []) }));
function canManage(u, a) {
  if (isLeader(u)) return true;
  if (u.role !== "Teacher") return false;
  return a.created_by === u.id || (a.section && teaches(u, a.section, a.subject_id));
}

r.get("/api/lms/assess/:id(\\d+)", wrap((req) => {
  const u = req.user; const a = loadAssessment(req.params.id); const now = schoolNow();
  const qs = questionsOf(a.id);
  const base = { id: a.id, title: a.title, subject: a.subject, grade: a.grade, teacher: a.teacher, mode: a.mode, instructions: a.instructions,
    duration_min: a.duration_min, max_score: a.max_score, window_start: a.window_start, window_end: a.window_end, status: a.status, live_title: a.live_title,
    section_label: a.section ? resolveClass(a.section)?.label : a.grade, questions_count: qs.length };
  if (isFamily(u)) {
    const { st } = familyStudent(req);
    if (!forStudent(a, st)) throw bad("This assessment is not set for your class.", 403);
    const res = q1("SELECT * FROM lms_assessment_results WHERE assessment_id=? AND student_id=? ORDER BY id DESC LIMIT 1", a.id, st.id);
    const state = stateOf(a, res, now);
    const closed = a.window_end && now > norm(a.window_end);
    const answers = res?.answers_json ? safe(() => JSON.parse(res.answers_json), {}) : null;
    // questions are shown while the window is open; correct answers only after the student has submitted
    const showKey = !!res && (closed || a.show_answers !== 0);
    const questions = (state === "open" || res) && a.mode !== "upload" ? qs.map((x) => ({ id: x.id, prompt: x.prompt, options: x.options, marks: x.marks,
      ...(showKey ? { answer_index: x.answer_index, explanation: x.explanation, your_answer: answers?.[x.id] ?? null } : {}) })) : [];
    return { ok: true, assessment: { ...base, state }, questions, student: st,
      result: res ? { score: res.score, online_score: res.online_score, status: res.status || "Checked", submitted_at: res.submitted_at, feedback: res.feedback, note: res.note, file_name: res.file_name, file_size: res.file_size } : null,
      can: { attempt: u.role === "Student" && state === "open" && a.mode !== "upload" && qs.length > 0, upload: u.role === "Student" && a.mode !== "online" && (state === "open" || (state === "submitted" && !closed)) } };
  }
  if (!TEACHING.includes(u.role)) throw bad("Assessments are managed by teaching staff.", 403);
  const manage = canManage(u, a);
  const roster = a.section ? q(`SELECT st.id student_id, TRIM(st.first_name||' '||COALESCE(st.last_name,'')) name, st.admission_no, st.roll_no,
      r.score, r.online_score, r.status, r.submitted_at, r.feedback, r.file_name, r.file_size, r.note
    FROM students st LEFT JOIN lms_assessment_results r ON r.student_id=st.id AND r.assessment_id=?
    WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no, name`, a.id, a.section) : [];
  return { ok: true, assessment: base, questions: qs, roster, can: { manage } };
}));

/* the student answers an online assessment (one attempt, auto-marked) */
r.post("/api/lms/assess/:id(\\d+)/attempt", wrap((req) => {
  const u = req.user;
  if (u.role !== "Student") throw bad("Only the student can answer their own assessment.", 403);
  const a = loadAssessment(req.params.id); const { st } = familyStudent(req); const now = schoolNow();
  if (!forStudent(a, st)) throw bad("This assessment is not set for your class.", 403);
  if (a.mode === "upload") throw bad("This assessment is an answer-sheet upload, not online questions.");
  const prior = q1("SELECT id, status, answers_json FROM lms_assessment_results WHERE assessment_id=? AND student_id=?", a.id, st.id);
  if (prior?.answers_json || prior?.status === "Checked") throw bad("You have already submitted this assessment.");
  if (a.window_start && now < norm(a.window_start)) throw bad("This assessment has not opened yet.");
  if (a.window_end && now > norm(a.window_end)) throw bad("This assessment closed at " + norm(a.window_end).slice(0, 16) + ".");
  const qs = questionsOf(a.id); if (!qs.length) throw bad("Your teacher has not added the questions yet.");
  const given = req.body?.answers && typeof req.body.answers === "object" ? req.body.answers : {};
  const answers = {}; let score = 0, max = 0, right = 0;
  for (const x of qs) {
    const v = given[x.id] ?? given[String(x.id)];
    const n = v === null || v === undefined || v === "" ? null : Number(v);
    answers[x.id] = Number.isInteger(n) && n >= 0 && n < x.options.length ? n : null;
    max += x.marks || 1;
    if (answers[x.id] === x.answer_index) { score += x.marks || 1; right++; }
  }
  const scaled = a.max_score && max ? Math.round((score / max) * a.max_score * 10) / 10 : score;
  const needsCheck = a.mode === "both";
  const status = needsCheck ? "Submitted" : "Checked";
  if (prior) run("UPDATE lms_assessment_results SET answers_json=?, online_score=?, score=?, status=?, submitted_at=? WHERE id=?",
    JSON.stringify(answers), scaled, needsCheck ? null : scaled, status, now, prior.id);
  else run("INSERT INTO lms_assessment_results (assessment_id, student_id, score, submitted_at, status, answers_json, online_score) VALUES (?,?,?,?,?,?,?)",
    a.id, st.id, needsCheck ? null : scaled, now, status, JSON.stringify(answers), scaled);
  audit(u, "ATTEMPT", "lms_assessment", a.id, { score: scaled });
  return { ok: true, score: scaled, max_score: a.max_score || max, correct: right, total: qs.length, status };
}));

/* the student uploads an answer sheet (photo or PDF) */
r.post("/api/lms/assess/:id(\\d+)/upload", wrap((req) => {
  const u = req.user;
  if (u.role !== "Student") throw bad("Only the student can upload their own answer sheet.", 403);
  const a = loadAssessment(req.params.id); const { st } = familyStudent(req); const now = schoolNow();
  if (!forStudent(a, st)) throw bad("This assessment is not set for your class.", 403);
  if (a.mode === "online") throw bad("This assessment is answered online — open it and answer the questions.");
  if (a.window_start && now < norm(a.window_start)) throw bad("This assessment has not opened yet.");
  if (a.window_end && now > norm(a.window_end)) throw bad("This assessment closed at " + norm(a.window_end).slice(0, 16) + ".");
  const prior = q1("SELECT id, status FROM lms_assessment_results WHERE assessment_id=? AND student_id=?", a.id, st.id);
  if (prior?.status === "Checked") throw bad("Your teacher has already checked this, so it can't be replaced.");
  const b = req.body || {}; const name = String(b.name || "answer-sheet").slice(0, 160);
  const m = /^data:([^;]+);base64,(.*)$/s.exec(String(b.data || ""));
  if (!m) throw bad("The file could not be read. Try choosing it again.");
  const buf = Buffer.from(m[2], "base64");
  if (!buf.length) throw bad("That file is empty.");
  if (buf.length > MAX_FILE) throw bad(`${name} is larger than 8 MB. Take a smaller photo or compress the PDF.`);
  const note = String(b.note || "").trim().slice(0, 1000) || null;
  if (prior) run("UPDATE lms_assessment_results SET file_name=?, file_mime=?, file_size=?, file_data=?, note=COALESCE(?, note), status='Submitted', submitted_at=? WHERE id=?",
    name, m[1], buf.length, buf, note, now, prior.id);
  else run("INSERT INTO lms_assessment_results (assessment_id, student_id, score, submitted_at, status, file_name, file_mime, file_size, file_data, note) VALUES (?,?,NULL,?,?,?,?,?,?,?)",
    a.id, st.id, now, "Submitted", name, m[1], buf.length, buf, note);
  audit(u, "UPLOAD", "lms_assessment", a.id, { file: name, size: buf.length });
  return { ok: true, status: "Submitted" };
}));

r.get("/api/lms/assess/:id(\\d+)/file/:sid(\\d+)", wrap((req, res) => {
  const u = req.user; const a = loadAssessment(req.params.id); const sid = Number(req.params.sid);
  if (isFamily(u)) { if (!familyStudentIds(u).includes(sid)) throw bad("This file is not yours.", 403); }
  else if (!canManage(u, a)) throw bad("Only the class's teacher can open learners' answer sheets.", 403);
  const f = q1("SELECT file_name, file_mime, file_data FROM lms_assessment_results WHERE assessment_id=? AND student_id=? AND file_data IS NOT NULL", a.id, sid);
  if (!f) throw bad("No answer sheet uploaded", 404);
  res.setHeader("Content-Type", f.file_mime || "application/octet-stream");
  res.setHeader("Content-Disposition", `${req.query.download ? "attachment" : "inline"}; filename="${String(f.file_name).replace(/[^\w.\- ]/g, "_")}"`);
  res.end(f.file_data);
}));

/* ───────────── teaching staff: what can I run, set and check ───────────── */
r.get("/api/lms/teach/options", wrap((req) => {
  const u = req.user;
  if (!TEACHING.includes(u.role)) throw bad("Only teaching staff schedule classes and set assessments.", 403);
  const subjects = q("SELECT id, name FROM subjects ORDER BY name");
  const subName = new Map(subjects.map((s) => [s.id, s.name]));
  const secs = q("SELECT s.id, s.name, s.grade_id, g.name grade, g.order_no FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.order_no, s.name");
  const secMap = new Map(secs.map((s) => [s.id, s]));
  const pairs = (isLeader(u) ? [] : teachingPairs(u.id)).map((p) => ({ ...p, sec: secMap.get(p.section_id) })).filter((p) => p.sec)
    .sort((a, b) => a.sec.order_no - b.sec.order_no || a.sec.name.localeCompare(b.sec.name) || String(subName.get(a.subject_id)).localeCompare(String(subName.get(b.subject_id))))
    .map((p) => ({ section_id: p.section_id, subject_id: p.subject_id, grade_id: p.sec.grade_id, label: `${p.sec.grade} ${p.sec.name} · ${subName.get(p.subject_id) || "Subject"}` }));
  const teachers = isLeader(u) ? q("SELECT id, name FROM users WHERE role IN ('Teacher','HOD') AND COALESCE(status,'Active')='Active' ORDER BY name LIMIT 400") : [];
  const now = schoolNow();
  const mySessions = q(`SELECT x.id, x.title, REPLACE(x.start_time,'T',' ') start_time, sub.name subject, g.name grade, s.name section
    FROM lms_live_classes x LEFT JOIN subjects sub ON sub.id=x.subject_id LEFT JOIN grades g ON g.id=x.grade_id LEFT JOIN sections s ON s.id=x.section_id
    WHERE x.status IN ('Scheduled','Live') AND REPLACE(x.end_time,'T',' ') >= ? ${isLeader(u) ? "" : "AND x.teacher_id=?"}
    ORDER BY REPLACE(x.start_time,'T',' ') LIMIT 60`, ...(isLeader(u) ? [now] : [now, u.id]));
  return { ok: true, leader: isLeader(u), me: { id: u.id, name: u.name }, pairs, subjects, sections: secs.map((s) => ({ id: s.id, grade_id: s.grade_id, label: `${s.grade} ${s.name}` })),
    teachers, sessions: mySessions, now };
}));

function cleanQuestions(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 60).map((x, i) => {
    const prompt = String(x?.prompt || "").trim().slice(0, 600);
    const options = (Array.isArray(x?.options) ? x.options : []).map((o) => String(o || "").trim().slice(0, 240)).filter(Boolean).slice(0, 6);
    const answer_index = Number(x?.answer_index);
    if (!prompt) throw bad(`Question ${i + 1} has no text.`);
    if (options.length < 2) throw bad(`Question ${i + 1} needs at least two options.`);
    if (!Number.isInteger(answer_index) || answer_index < 0 || answer_index >= options.length) throw bad(`Mark the correct option for question ${i + 1}.`);
    const marks = Math.max(0.5, Math.min(20, Number(x?.marks) || 1));
    return { prompt, options, answer_index, marks, explanation: String(x?.explanation || "").trim().slice(0, 600) || null };
  });
}
r.post("/api/lms/assessments", requireAuth(), wrap((req) => {
  const u = req.user;
  if (!TEACHING.includes(u.role)) throw bad("Only teaching staff set assessments.", 403);
  ensureLms();
  const b = req.body || {};
  const title = String(b.title || "").trim().slice(0, 160); if (title.length < 3) throw bad("Give the assessment a title.");
  const cls = resolveClass(b.section_id, b.subject_id); if (!cls || !b.subject_id) throw bad("Choose the class and the subject.");
  if (!teaches(u, cls.section_id, b.subject_id)) throw bad("You can set assessments only for the classes and subjects you teach.", 403);
  const mode = ["online", "upload", "both"].includes(b.mode) ? b.mode : "online";
  const qs = mode === "upload" ? [] : cleanQuestions(b.questions);
  if (mode !== "upload" && !qs.length) throw bad("Add at least one question, or choose “Upload answer sheet”.");
  const ws = norm(b.window_start), we = norm(b.window_end);
  if (!ws || !we) throw bad("Set when the assessment opens and closes.");
  if (we <= ws) throw bad("The closing time must be after the opening time.");
  const duration = Math.max(5, Math.min(240, Number(b.duration_min) || 30));
  const qMarks = qs.reduce((s, x) => s + x.marks, 0);
  const max = Number(b.max_score) > 0 ? Math.min(1000, Number(b.max_score)) : (qMarks || 20);
  let liveId = Number(b.live_class_id) || null;
  if (liveId) { const lc = q1("SELECT id, section_id, grade_id FROM lms_live_classes WHERE id=?", liveId); if (!lc) liveId = null; }
  const status = b.status === "Draft" ? "Draft" : "Published";
  const id = Number(run(`INSERT INTO lms_assessments (title, classroom_id, subject_id, grade_id, section_id, duration_min, total_questions, max_score, window_start, window_end,
      status, adaptive, mode, instructions, created_by, live_class_id, created_at, show_answers) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?)`,
    title, cls.classroom_id, Number(b.subject_id), cls.grade_id, cls.section_id, duration, qs.length, max, ws.slice(0, 16), we.slice(0, 16), status, mode,
    String(b.instructions || "").trim().slice(0, 4000) || null, u.id, liveId, schoolNow(), b.show_answers === false ? 0 : 1).lastInsertRowid);
  qs.forEach((x, i) => run("INSERT INTO lms_assessment_questions (assessment_id, order_no, prompt, options, answer_index, marks, explanation) VALUES (?,?,?,?,?,?,?)",
    id, i + 1, x.prompt, JSON.stringify(x.options), x.answer_index, x.marks, x.explanation));
  audit(u, "CREATE", "lms_assessment", id, { title, mode, questions: qs.length, class: cls.label });
  return { ok: true, id, class_label: cls.label };
}));
r.post("/api/lms/assess/:id(\\d+)/status", wrap((req) => {
  const u = req.user; const a = loadAssessment(req.params.id);
  if (!canManage(u, a)) throw bad("Only the teacher who set this assessment (or school leadership) can change it.", 403);
  const status = ["Published", "Draft", "Closed"].includes(req.body?.status) ? req.body.status : null;
  if (!status) throw bad("Unknown status.");
  if (status === "Closed") run("UPDATE lms_assessments SET window_end=? WHERE id=?", schoolNow().slice(0, 16), a.id);
  else run("UPDATE lms_assessments SET status=? WHERE id=?", status, a.id);
  audit(u, "STATUS", "lms_assessment", a.id, { status });
  return { ok: true };
}));
r.put("/api/lms/assess/:id(\\d+)/results/:sid(\\d+)", wrap((req) => {
  const u = req.user; const a = loadAssessment(req.params.id);
  if (!canManage(u, a)) throw bad("Only the class's teacher can mark this assessment.", 403);
  const sid = Number(req.params.sid);
  if (!q1("SELECT 1 FROM students WHERE id=? AND (section_id=? OR (? IS NULL AND grade_id=?))", sid, a.section, a.section, a.grade_id)) throw bad("That learner is not in this class.");
  const score = req.body?.score === "" || req.body?.score == null ? null : Number(req.body.score);
  if (score == null || Number.isNaN(score) || score < 0 || (a.max_score && score > a.max_score)) throw bad(`Score must be between 0 and ${a.max_score || "the maximum"}.`);
  const feedback = String(req.body?.feedback || "").trim().slice(0, 600) || null;
  const cur = q1("SELECT id FROM lms_assessment_results WHERE assessment_id=? AND student_id=?", a.id, sid);
  if (cur) run("UPDATE lms_assessment_results SET score=?, feedback=?, status='Checked', checked_at=? WHERE id=?", score, feedback, schoolNow(), cur.id);
  else run("INSERT INTO lms_assessment_results (assessment_id, student_id, score, submitted_at, status, feedback, checked_at) VALUES (?,?,?,?, 'Checked', ?, ?)", a.id, sid, score, null, feedback, schoolNow());
  audit(u, "MARK", "lms_assessment", a.id, { student_id: sid, score });
  return { ok: true };
}));

/* ───────────── demo classes for the two demo students ─────────────
   Live classes their subject teachers have scheduled over the coming school days, and two
   assessments each: one answered online, one answer-sheet upload. Runs once, idempotent. */
const BANK = {
  "Social Studies": { title: "Nationalism in India — chapter check", instructions: "Answer every question. You have one attempt; your score appears as soon as you submit.", q: [
    ["Where did Gandhiji organise his first satyagraha movement in India, in 1917?", ["Champaran, Bihar", "Kheda, Gujarat", "Ahmedabad, Gujarat", "Dandi, Gujarat"], 0, "In 1917 Gandhiji travelled to Champaran to support peasants against the oppressive plantation system."],
    ["The Rowlatt Act of 1919 allowed the British government to…", ["detain political prisoners without trial for two years", "raise the land revenue by half", "ban the Indian National Congress", "partition Bengal"], 0, "The Act gave the government enormous powers to repress political activities."],
    ["The Jallianwala Bagh massacre took place in which city?", ["Amritsar", "Lahore", "Lucknow", "Delhi"], 0, "On 13 April 1919 General Dyer opened fire on a crowd gathered at Jallianwala Bagh, Amritsar."],
    ["Gandhiji called off the Non-Cooperation Movement in February 1922 after the violence at…", ["Chauri Chaura", "Jallianwala Bagh", "Dandi", "Kakori"], 0, "He felt the movement was turning violent and satyagrahis needed proper training."],
    ["Why was the Simon Commission (1928) greeted with the slogan 'Go back, Simon'?", ["It had no Indian member", "It proposed to partition India", "It raised taxes on salt", "It banned the Congress"], 0, "The commission was set up to look into the functioning of the constitutional system but did not have a single Indian member."],
    ["From where did Gandhiji begin the Salt March on 12 March 1930?", ["Sabarmati Ashram", "Wardha", "Champaran", "Bardoli"], 0, "He walked about 240 miles from Sabarmati to the coastal town of Dandi with 78 volunteers."],
    ["Which Congress session in December 1929 formalised the demand for 'Purna Swaraj'?", ["Lahore", "Lucknow", "Nagpur", "Calcutta"], 0, "The Lahore Congress under Jawaharlal Nehru declared 26 January 1930 as Independence Day."],
    ["The famous image of Bharat Mata (1905) was painted by…", ["Abanindranath Tagore", "Raja Ravi Varma", "Nandalal Bose", "Rabindranath Tagore"], 0, "Abanindranath Tagore portrayed Bharat Mata as an ascetic figure — calm, composed and spiritual."],
    ["Who formed the Swaraj Party within the Congress to return to council politics?", ["C.R. Das and Motilal Nehru", "Jawaharlal Nehru and Subhas Bose", "Sardar Patel and Rajendra Prasad", "B.R. Ambedkar and M.A. Jinnah"], 0, "They argued for a return to council politics after the Non-Cooperation Movement ended."],
    ["According to Gandhiji's 'Hind Swaraj' (1909), British rule was established in India because…", ["Indians cooperated with it", "the British army was invincible", "Indian rulers invited the British", "of the 1857 revolt"], 0, "If Indians refused to cooperate, he argued, British rule would collapse within a year."],
  ] },
  Science: { title: "Force and Pressure — quick check", instructions: "Read each question carefully. One attempt — your score shows straight after you submit.", q: [
    ["What is the SI unit of force?", ["Newton", "Pascal", "Joule", "Watt"], 0, "Force is measured in newtons (N)."],
    ["Pressure is defined as…", ["force acting per unit area", "force × area", "mass per unit volume", "work done per unit time"], 0, "Pressure = Force ÷ Area on which it acts."],
    ["Which of these is a non-contact force?", ["Magnetic force", "Muscular force", "Friction", "The push of a hand"], 0, "A magnet can attract iron without touching it."],
    ["School bags have wide straps so that…", ["the pressure on the shoulders is less", "the bag looks bigger", "the bag weighs less", "the bag holds more books"], 0, "A larger area spreads the same force, which lowers pressure."],
    ["As we climb higher above the ground, atmospheric pressure…", ["decreases", "increases", "stays the same", "first increases then decreases"], 0, "There is less air above us at height, so the air pressure is lower."],
    ["The pressure exerted by a liquid increases with…", ["depth", "the width of the container", "the colour of the liquid", "the shape of the container only"], 0, "That is why water spurts farther from a hole lower down in a bottle."],
    ["What is the SI unit of pressure?", ["Pascal", "Newton", "Kilogram", "Metre"], 0, "1 pascal = 1 newton per square metre."],
    ["A force acting on an object can change its…", ["speed, direction of motion and shape", "speed only", "shape only", "mass"], 0, "Force can start, stop, speed up, slow down, turn or deform an object."],
  ] },
};
const UPLOAD = {
  "Grade 10": { subject: "Mathematics", title: "Quadratic Equations — Worksheet 3", instructions: "Solve questions 1–8 from Worksheet 3 in your notebook, showing every step (factorisation or the quadratic formula). Take a clear photo of each page — or scan to one PDF — and upload it here." },
  "Grade 8": { subject: "Mathematics", title: "Linear Equations in One Variable — practice sheet", instructions: "Solve the 10 equations on the practice sheet in your notebook and check each answer by substituting it back. Upload one clear photo or PDF of your working." },
};
const SESSION_TOPICS = {
  "Social Studies": ["Nationalism in India — the Non-Cooperation Movement", "Civil Disobedience and the Salt March", "Map work: places of the national movement"],
  Mathematics: ["Quadratic equations — the discriminant", "Problem solving with equations", "Doubt-clearing session"],
  Science: ["Force and pressure — demonstrations", "Atmospheric pressure in daily life", "Revision and doubts"],
  English: ["Reading comprehension practice", "Letter writing — formal letters", "Poetry discussion"],
};
function seedDemo() {
  if (q1("SELECT value FROM settings WHERE key='lms_class_demo_v1'")) return;
  const demo = q(`SELECT st.id, st.section_id, st.grade_id, g.name grade FROM students st JOIN grades g ON g.id=st.grade_id
    WHERE lower(st.admission_no) IN ('sohs20263272','sohs20262751') AND st.section_id IS NOT NULL`);
  if (!demo.length) return;
  const tx = db.transaction(() => {
    for (const d of demo) {
      const teachers = subjectTeachers(d.section_id);
      const subs = q(`SELECT t.subject_id, sub.name FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id WHERE t.section_id=? GROUP BY t.subject_id`, d.section_id);
      const pick = (name) => subs.find((s) => s.name === name);
      const order = ["Social Studies", "Science", "Mathematics", "English"].map(pick).filter(Boolean);
      // scheduled live classes over the next school days, at the subject's own timetable periods
      let made = 0; const sessionIds = {};
      for (let dayOff = 0; dayOff <= 9 && made < 8; dayOff++) {
        const ymd = schoolNow(dayOff * 86400000).slice(0, 10); const dn = dayName(ymd);
        if (dn === "Sunday") continue;
        for (const s of order) {
          const slot = q1("SELECT start_time, end_time FROM timetable_slots WHERE section_id=? AND subject_id=? AND day=? ORDER BY period LIMIT 1", d.section_id, s.subject_id, dn);
          if (!slot) continue;
          const start = `${ymd} ${slot.start_time}:00`; if (start < schoolNow()) continue;
          const t = teachers.get(s.subject_id); if (!t) continue;
          const topics = SESSION_TOPICS[s.name] || ["Live lesson"]; const topic = topics[made % topics.length];
          const cls = resolveClass(d.section_id, s.subject_id);
          const id = Number(run(`INSERT INTO lms_live_classes (classroom_id, grade_id, section_id, subject_id, teacher_id, title, start_time, end_time, reminder_min, notify, status, meeting_url, created_by, description)
            VALUES (?,?,?,?,?,?,?,?,15,1,'Scheduled',NULL,?,?)`, cls.classroom_id, d.grade_id, d.section_id, s.subject_id, t.teacher_id, topic, start, `${ymd} ${slot.end_time}:00`, t.teacher_id,
            `Live ${s.name} lesson for ${cls.label}. The Join button opens when your teacher starts the class.`).lastInsertRowid);
          sessionIds[s.name] ||= id; made++;
          if (made >= 8) break;
        }
      }
      const cls = (sub) => resolveClass(d.section_id, sub.subject_id);
      const open = schoolNow(-86400000).slice(0, 16), close = schoolNow(9 * 86400000).slice(0, 16);
      // an online assessment, shared with the class's next live lesson of that subject
      const onlineSub = d.grade === "Grade 10" ? pick("Social Studies") : pick("Science");
      if (onlineSub && BANK[onlineSub.name]) {
        const bank = BANK[onlineSub.name]; const c = cls(onlineSub); const t = teachers.get(onlineSub.subject_id);
        const id = Number(run(`INSERT INTO lms_assessments (title, classroom_id, subject_id, grade_id, section_id, duration_min, total_questions, max_score, window_start, window_end, status, adaptive, mode, instructions, created_by, live_class_id, created_at, show_answers)
          VALUES (?,?,?,?,?,20,?,?,?,?,'Published',0,'online',?,?,?,?,1)`, bank.title, c.classroom_id, onlineSub.subject_id, d.grade_id, d.section_id, bank.q.length, bank.q.length, open, close,
          bank.instructions, t?.teacher_id || null, sessionIds[onlineSub.name] || null, schoolNow()).lastInsertRowid);
        bank.q.forEach(([p, opts, ans, why], i) => {
          // rotate the options so the right answer is not always first
          const k = (i * 3 + 1) % opts.length; const rotated = [...opts.slice(k), ...opts.slice(0, k)];
          run("INSERT INTO lms_assessment_questions (assessment_id, order_no, prompt, options, answer_index, marks, explanation) VALUES (?,?,?,?,?,1,?)",
            id, i + 1, p, JSON.stringify(rotated), (ans - k + opts.length) % opts.length, why);
        });
      }
      // an answer-sheet upload task
      const up = UPLOAD[d.grade]; const upSub = up && pick(up.subject);
      if (upSub) {
        const c = cls(upSub); const t = teachers.get(upSub.subject_id);
        run(`INSERT INTO lms_assessments (title, classroom_id, subject_id, grade_id, section_id, duration_min, total_questions, max_score, window_start, window_end, status, adaptive, mode, instructions, created_by, live_class_id, created_at, show_answers)
          VALUES (?,?,?,?,?,40,0,20,?,?,'Published',0,'upload',?,?,NULL,?,1)`, up.title, c.classroom_id, upSub.subject_id, d.grade_id, d.section_id, open, close, up.instructions, t?.teacher_id || null, schoolNow());
      }
    }
    run("INSERT OR REPLACE INTO settings (key, value) VALUES ('lms_class_demo_v1', ?)", schoolNow());
  });
  tx();
}

export default r;
