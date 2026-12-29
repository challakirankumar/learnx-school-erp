// AI Smart Counsellor (AI Center) — for students from Grade 5 and for the school counsellor.
//   Students: a grade-banded assessment (Discover Me 5–7 · Stream Navigator 8–10 · Career Launchpad 11–12)
//   that saves as they go, a report built from their answers AND the school's marks, Path Finder
//   (streams after 10th, courses after 12th), a career library with roadmaps, exams & scholarships,
//   and an AI counsellor to talk to. Anything worrying a student writes is flagged to the counsellor.
//   Counsellor Studio: caseload, Pulse (explainable early warning from attendance, marks, screening and
//   flags), student directory, referrals, six-domain screening, guardian meetings, assessment insights,
//   a 360° record per student and exportable reports. Session notes never leave the studio.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit } from "../lib/db.js";
import { familyStudentIds } from "../lib/family.js";
import { cfg as modelCfg } from "../lib/model-gateway.js";
import * as K from "../lib/counsellor-data.js";
import * as QB from "../lib/counsellor-bank.js";
import * as E from "../lib/counsellor-engine.js";
import * as G from "../lib/counsellor-goal.js";

const r = Router();
const STAFF = ["Counsellor", "School Admin", "Super Admin", "Principal", "Vice Principal"];
const isStaff = (u) => STAFF.includes(u?.role);
const parse = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const today = () => { try { const v = get("SELECT value FROM settings WHERE key='school_today'")?.value; if (v) return v; } catch { /* none */ } return new Date().toISOString().slice(0, 10); };
const levelOf = (gradeName) => { const m = /(\d+)/.exec(String(gradeName || "")); return m ? Number(m[1]) : 0; };
const nameOf = (s) => `${s.first_name} ${s.last_name || ""}`.trim();

/* ------------------------------------------------------------------ storage */
function ensure() {
  run(`CREATE TABLE IF NOT EXISTS cs_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, band TEXT NOT NULL, grade_level INTEGER,
    answers TEXT, result TEXT, status TEXT DEFAULT 'in_progress', by_user INTEGER, started_at TEXT DEFAULT (datetime('now')), completed_at TEXT)`);
  run("CREATE INDEX IF NOT EXISTS ix_cs_att_st ON cs_attempts(student_id, status)");
  try { if (!all("PRAGMA table_info(cs_attempts)").some((c) => c.name === "form")) run("ALTER TABLE cs_attempts ADD COLUMN form TEXT"); } catch { /* exists */ }
  run(`CREATE TABLE IF NOT EXISTS cs_progress (student_id INTEGER, career TEXT, item TEXT, done_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (student_id, career, item))`);
  run(`CREATE TABLE IF NOT EXISTS cs_saved (student_id INTEGER, kind TEXT, key TEXT, created_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (student_id, kind, key))`);
  run(`CREATE TABLE IF NOT EXISTS cs_chats (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, user_id INTEGER, role TEXT, content TEXT, meta TEXT, flag TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run("CREATE INDEX IF NOT EXISTS ix_cs_chat_st ON cs_chats(student_id)");
  run(`CREATE TABLE IF NOT EXISTS cs_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, kind TEXT, source TEXT, excerpt TEXT,
    status TEXT DEFAULT 'new', note TEXT, ack_by TEXT, ack_at TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cs_cases (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, status TEXT DEFAULT 'open', priority TEXT DEFAULT 'medium',
    concerns TEXT, summary TEXT, next_follow_up TEXT, owner TEXT, opened_at TEXT DEFAULT (date('now')), closed_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS cs_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, case_id INTEGER, student_id INTEGER NOT NULL, date TEXT, mood TEXT,
    notes TEXT, agreed TEXT, next_steps TEXT, minutes INTEGER DEFAULT 30, by_user TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cs_referrals (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, source TEXT, referred_by TEXT, reason TEXT,
    concerns TEXT, urgency TEXT DEFAULT 'normal', status TEXT DEFAULT 'new', case_id INTEGER, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cs_screenings (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, scores TEXT, flagged INTEGER DEFAULT 0, note TEXT,
    by_user TEXT, date TEXT DEFAULT (date('now')), created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cs_meetings (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, guardian TEXT, topic TEXT, slots TEXT,
    chosen INTEGER, status TEXT DEFAULT 'pending', notes TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cs_evidence (student_id INTEGER, career TEXT, item TEXT, note TEXT, created_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (student_id, career, item))`);
  run(`CREATE TABLE IF NOT EXISTS cs_assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, grade_id INTEGER, section_id INTEGER, due TEXT, note TEXT, by_user TEXT, created_at TEXT DEFAULT (datetime('now')))`);
}

/* ------------------------------------------------------------------ students & evidence */
function student(id) {
  return get(`SELECT s.id, s.first_name, s.last_name, s.admission_no, s.gender, s.grade_id, s.section_id, s.status, g.name grade, sec.name section,
      gu.full_name guardian, gu.phone guardian_phone, gu.relation guardian_relation
    FROM students s JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.id=?`, [id]);
}
function academicsOf(sid) {
  // average % per subject over the student's two most recent exams with marks
  const exams = all(`SELECT DISTINCT m.exam_id id, e.exam_date d FROM marks m JOIN exams e ON e.id=m.exam_id WHERE m.student_id=? AND m.score IS NOT NULL ORDER BY e.exam_date DESC LIMIT 2`, [sid]).map((x) => x.id);
  if (!exams.length) return E.academics([]);
  const rows = all(`SELECT sb.name subject, AVG(m.score*100.0/NULLIF(m.max_score,0)) pct FROM marks m JOIN subjects sb ON sb.id=m.subject_id
    WHERE m.student_id=? AND m.exam_id IN (${exams.map(() => "?").join(",")}) AND m.score IS NOT NULL GROUP BY sb.id`, [sid, ...exams]);
  return E.academics(rows);
}
function attendanceOf(sid) {
  const s = get("SELECT SUM(present+late+half_day) p, SUM(total) t FROM student_attendance_summary WHERE student_id=?", [sid]);
  return s?.t ? Math.round((s.p * 100) / s.t) : null;
}
function resolveStudent(req) {
  const u = req.user;
  if (u.role === "Student") { const ids = familyStudentIds(u); return ids[0] || null; }
  if (isStaff(u)) return Number(req.query.student || req.body?.student) || null;
  return null;
}
function guard(req, res) {
  const sid = resolveStudent(req);
  if (!sid) { res.status(isStaff(req.user) ? 400 : 403).json(fail(isStaff(req.user) ? "Choose a student" : "The AI Smart Counsellor is for students and the school counsellor", 403)); return null; }
  const st = student(sid);
  if (!st) { res.status(404).json(fail("Student not found", 404)); return null; }
  st.level = levelOf(st.grade);
  st.band = K.bandFor(st.level);
  return st;
}
const latest = (sid) => { const a = get("SELECT * FROM cs_attempts WHERE student_id=? AND status='completed' ORDER BY completed_at DESC, id DESC LIMIT 1", [sid]); return a ? { ...a, result: parse(a.result) } : null; };
const draft = (sid, band) => get("SELECT * FROM cs_attempts WHERE student_id=? AND status='in_progress' AND band=? ORDER BY id DESC LIMIT 1", [sid, band]);

/* ------------------------------------------------------------------ student side */
r.get("/api/cs/me", requireAuth(), (req, res) => {
  const u = req.user;
  if (isStaff(u)) return res.json(ok({ mode: "staff", role: u.role, name: u.name }));
  if (u.role !== "Student") return res.json(ok({ mode: "none" }));
  const sid = resolveStudent(req);
  const st = sid ? student(sid) : null;
  const level = st ? levelOf(st.grade) : 0;
  res.json(ok({ mode: "student", studentId: sid, level, eligible: level >= 5, grade: st?.grade || null }));
});

r.get("/api/cs/home", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  const last = latest(st.id);
  const d = st.band ? draft(st.id, st.band) : null;
  const history = all("SELECT id, band, grade_level, completed_at, result FROM cs_attempts WHERE student_id=? AND status='completed' ORDER BY completed_at DESC LIMIT 6", [st.id])
    .map((a) => { const x = parse(a.result, {}); return { id: a.id, band: a.band, bandName: K.BANDS[a.band]?.name, completed_at: a.completed_at, code: x.code, top: (x.careers || x.someday || []).slice(0, 3).map((c) => c.title) }; });
  const saved = all("SELECT kind, key FROM cs_saved WHERE student_id=? ORDER BY created_at DESC", [st.id]);
  const chats = get("SELECT COUNT(*) n FROM cs_chats WHERE student_id=? AND role='user'", [st.id]).n;
  const progress = all("SELECT career, COUNT(*) n FROM cs_progress WHERE student_id=? GROUP BY career", [st.id]);
  const assignment = get(`SELECT due, note, by_user FROM cs_assignments WHERE (section_id=? OR (section_id IS NULL AND grade_id=?)) ORDER BY id DESC LIMIT 1`, [st.section_id, st.grade_id]);
  const acad = academicsOf(st.id);
  const att = attendanceOf(st.id);
  const meeting = get("SELECT id, status, created_at FROM cs_referrals WHERE student_id=? AND source='self' AND status IN ('new','accepted') ORDER BY id DESC LIMIT 1", [st.id]);
  const profile = [
    { key: "name", label: "Name", done: true }, { key: "class", label: "Class", done: !!st.section },
    { key: "marks", label: "Marks on record", done: acad.bySubject.length > 0 }, { key: "assessment", label: "Assessment", done: !!last },
    { key: "shortlist", label: "Career shortlist", done: saved.some((s) => s.kind === "career") }, { key: "roadmap", label: "Roadmap started", done: progress.length > 0 },
  ];
  res.json(ok({
    student: { id: st.id, name: nameOf(st), first_name: st.first_name, grade: st.grade, section: st.section, level: st.level, admission_no: st.admission_no },
    eligible: st.level >= 5, band: st.band ? bandInfo(st.band) : null,
    latest: last ? { id: last.id, completed_at: last.completed_at, ...last.result } : null,
    draft: d ? { id: d.id, answered: Object.keys(parse(d.answers, {})).length, started_at: d.started_at } : null,
    history, saved, chats, progress, assignment: assignment || null, academics: acad, attendance: att, profile, meetingRequest: meeting || null, goal: goalOf(st.id),
  }));
});

/* Assessment v2: each attempt gets its own form, drawn from the bank so a retest never repeats the
   questions the student has already seen. The form (with answer keys) lives only on the server. */
function seenItems(sid) {
  const seen = new Map(); let order = 0;
  for (const a of all("SELECT form, answers FROM cs_attempts WHERE student_id=? AND status='completed' ORDER BY id", [sid])) {
    const f = parse(a.form, null);
    if (f) { for (const s of f) for (const q of s.questions) seen.set(`${s.key}.${q.id}`, order++); }
    else for (const k of Object.keys(parse(a.answers, {}))) seen.set(k, order++);
  }
  return seen;
}
const attemptNo = (sid) => (get("SELECT COUNT(*) n FROM cs_attempts WHERE student_id=? AND status='completed'", [sid])?.n || 0) + 1;
function formFor(st) {
  const d = draft(st.id, st.band);
  const stored = d ? parse(d.form, null) : null;
  if (stored) return { form: stored, d };
  return { form: QB.buildForm(st.band, { seen: seenItems(st.id), seed: QB.seedFor(st.id, attemptNo(st.id)) }), d };
}
const publicForm = (form) => form.map((s) => ({ ...s, questions: s.questions.map(({ answer, expect, ...q }) => q) }));
const bandInfo = (key) => { const b = K.BANDS[key]; return { key: b.key, name: b.name, minutes: QB.BAND_META[key].minutes, audience: b.audience, purpose: b.purpose, measures: QB.BAND_META[key].measures, questions: QB.formSize(key) }; };

r.get("/api/cs/assessment", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  if (!st.band) return res.json(ok({ eligible: false, message: "The assessment is available from Grade 5." }));
  const { form, d } = formFor(st);
  const n = attemptNo(st.id);
  res.json(ok({ eligible: true, band: bandInfo(st.band), sections: publicForm(form), answers: d && d.form ? parse(d.answers, {}) : {}, attemptId: d?.id || null, attempt: n, retake: n > 1 }));
});
const cleanAnswers = (form, a) => {
  const out = {};
  for (const s of form) for (const q of s.questions) {
    const v = a?.[`${s.key}.${q.id}`];
    if (v == null || v === "") continue;
    const n = Number(v);
    if (q.type === "likert" && n >= 1 && n <= 5) out[`${s.key}.${q.id}`] = n;
    if (q.type === "mcq" && n >= 0 && n < q.options.length) out[`${s.key}.${q.id}`] = n;
  }
  return out;
};
r.post("/api/cs/assessment/save", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  if (!st.band) return res.status(400).json(fail("Not available for this grade"));
  const { form, d } = formFor(st);
  const answers = cleanAnswers(form, req.body?.answers);
  if (d) run("UPDATE cs_attempts SET answers=?, form=? WHERE id=?", [JSON.stringify(answers), JSON.stringify(form), d.id]);
  else run("INSERT INTO cs_attempts (student_id, band, grade_level, answers, form, by_user) VALUES (?,?,?,?,?,?)", [st.id, st.band, st.level, JSON.stringify(answers), JSON.stringify(form), req.user.id]);
  res.json(ok({ saved: Object.keys(answers).length }));
});
r.post("/api/cs/assessment/submit", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  if (!st.band) return res.status(400).json(fail("Not available for this grade"));
  const { form, d } = formFor(st);
  const answers = cleanAnswers(form, req.body?.answers);
  const left = form.flatMap((s) => s.questions.filter((q) => q.type === "likert" && q.dim !== "_check").map((q) => `${s.key}.${q.id}`)).filter((k) => answers[k] == null).length;
  if (left) return res.status(400).json(fail(`Please answer every statement — only the reasoning questions can be skipped (${left} left).`));
  const result = E.buildReport({ bandKey: st.band, answers, student: st, acad: academicsOf(st.id), form });
  result.attempt = attemptNo(st.id);
  let id;
  if (d) { run("UPDATE cs_attempts SET answers=?, form=?, result=?, status='completed', completed_at=datetime('now') WHERE id=?", [JSON.stringify(answers), JSON.stringify(form), JSON.stringify(result), d.id]); id = d.id; }
  else id = run("INSERT INTO cs_attempts (student_id, band, grade_level, answers, form, result, status, by_user, completed_at) VALUES (?,?,?,?,?,?, 'completed', ?, datetime('now'))",
    [st.id, st.band, st.level, JSON.stringify(answers), JSON.stringify(form), JSON.stringify(result), req.user.id]).lastInsertRowid;
  audit(req.user, "CS_ASSESSMENT_COMPLETED", "student", st.id, { band: st.band, code: result.code });
  res.json(ok({ id, report: result }));
});
r.get("/api/cs/report/:id", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM cs_attempts WHERE id=? AND status='completed'", [Number(req.params.id)]);
  if (!a) return res.status(404).json(fail("Report not found", 404));
  if (!isStaff(req.user) && !familyStudentIds(req.user).includes(a.student_id)) return res.status(403).json(fail("Not your report", 403));
  const st = student(a.student_id);
  res.json(ok({ id: a.id, completed_at: a.completed_at, student: { id: st.id, name: nameOf(st), grade: st.grade, section: st.section, admission_no: st.admission_no }, report: parse(a.result) }));
});

/* Career portfolio — everything a student takes with them when they leave: every assessment, the
   shortlist, roadmap progress and the latest full report. Students can download it while enrolled;
   staff can produce it for a student at any time. */
r.get("/api/cs/portfolio", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  const attempts = all("SELECT id, band, grade_level, completed_at, result FROM cs_attempts WHERE student_id=? AND status='completed' ORDER BY completed_at, id", [st.id])
    .map((a) => { const x = parse(a.result, {}); return { id: a.id, band: a.band, bandName: K.BANDS[a.band]?.name, grade_level: a.grade_level, completed_at: a.completed_at, code: x.code, riasec: x.riasec, topCareers: (x.careers || x.someday || []).slice(0, 5).map((c) => ({ title: c.title, match: c.match ?? null })), stream: x.streams?.[0] ? `${x.streams[0].name} (${x.streams[0].fit}%)` : null, quality: x.quality?.level || null }; });
  const saved = all("SELECT kind, key, created_at FROM cs_saved WHERE student_id=? ORDER BY created_at", [st.id]).map((x) => {
    const c = x.kind === "career" || x.kind === "goal" ? K.careerById(x.key) : null; const k = x.kind === "course" ? K.COURSES.find((y) => y.id === x.key) : null;
    return { kind: x.kind, key: x.key, title: c?.title || k?.title || x.key, detail: c ? `${c.cluster} · ${c.courses[0]} · via ${c.exams.slice(0, 2).join(", ")}` : k ? `${k.years} years · via ${k.exams.slice(0, 2).join(", ")}` : "", saved_at: x.created_at };
  });
  const progress = all("SELECT career, item, done_at FROM cs_progress WHERE student_id=? ORDER BY done_at", [st.id]);
  const roadmaps = [...new Set([...progress.map((p) => p.career), ...saved.filter((x) => x.kind === "career").map((x) => x.key)])].map((cid) => {
    if (!K.careerById(cid)) return null;
    const done = progress.filter((p) => p.career === cid).map((p) => p.item);
    const evidence = all("SELECT item, note, created_at FROM cs_evidence WHERE student_id=? AND career=?", [st.id, cid]);
    const gp = G.goalPlan({ career: cid, st, acad: null, report: null, done, evidence });
    const phases = gp.stages.map((ph) => ({ title: `${ph.grade} · ${ph.title}`, when: ph.milestone, items: ph.actions.map((a) => ({ text: a.text, done: a.done })) }));
    if (evidence.length) phases.push({ title: "Try-it challenges (evidence)", when: "Real-world experience", items: gp.tries.filter((t) => t.done).map((t) => ({ text: `${t.title}: ${t.note}`, done: true })) });
    const items = phases.flatMap((ph) => ph.items);
    return { career: gp.career.title + (cid === goalOf(st.id) ? " (my goal)" : ""), phases, done: items.filter((x) => x.done).length, total: items.length };
  }).filter(Boolean);
  const last = latest(st.id);
  const ay = get("SELECT name, end_date FROM academic_years WHERE is_current=1");
  res.json(ok({
    student: { id: st.id, name: nameOf(st), grade: st.grade, section: st.section, admission_no: st.admission_no, level: st.level, status: st.status },
    access: { status: st.status, session: ay?.name || null, sessionEnds: ay?.end_date || null, expectedLastDay: ay ? `${Number(String(ay.end_date).slice(0, 4)) + Math.max(0, 12 - st.level)}-03-31` : null },
    attempts, saved, roadmaps, latest: last ? { id: last.id, completed_at: last.completed_at, report: last.result } : null, chats: get("SELECT COUNT(*) n FROM cs_chats WHERE student_id=? AND role='user'", [st.id]).n,
    generated: new Date().toISOString(),
  }));
});

r.get("/api/cs/library", requireAuth(), (_req, res) => {
  res.json(ok({ riasec: K.RIASEC, careers: K.CAREERS, streams: K.STREAMS.map(({ weights, ...s }) => ({ ...s, careers: K.CAREERS.filter((c) => c.streams.includes(s.key)).map((c) => c.id) })),
    courses: K.COURSES, exams: K.EXAMS, scholarships: K.SCHOLARSHIPS, anyStream: K.ANY_STREAM_NOTE, note: K.OPPORTUNITY_NOTE, clusters: K.CLUSTERS, helplines: K.HELPLINES }));
});

r.get("/api/cs/roadmap", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  const rm = E.roadmap(String(req.query.career || ""), st.level);
  if (!rm) return res.status(404).json(fail("Career not found", 404));
  const done = all("SELECT item FROM cs_progress WHERE student_id=? AND career=?", [st.id, rm.career.id]).map((x) => x.item);
  const c = K.careerById(rm.career.id);
  res.json(ok({ ...rm, done, detail: c }));
});
r.post("/api/cs/roadmap/toggle", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  const { career, item } = req.body || {};
  if (!K.careerById(career) || !/^[a-z0-9]+\.\d{1,2}$/.test(String(item))) return res.status(400).json(fail("Bad item"));
  const has = get("SELECT 1 FROM cs_progress WHERE student_id=? AND career=? AND item=?", [st.id, career, item]);
  if (has) run("DELETE FROM cs_progress WHERE student_id=? AND career=? AND item=?", [st.id, career, item]);
  else run("INSERT INTO cs_progress (student_id, career, item) VALUES (?,?,?)", [st.id, career, item]);
  res.json(ok({ done: !has }));
});
/* ---- My Career Goal (v3): one goal, a grade-by-grade plan, readiness, try-it evidence, compare ---- */
const goalOf = (sid) => get("SELECT key FROM cs_saved WHERE student_id=? AND kind='goal' ORDER BY created_at DESC LIMIT 1", [sid])?.key || null;
const viewOnly = (req, res) => { if (isStaff(req.user)) { res.status(403).json(fail("Counsellors can view the plan but only the student can change it", 403)); return true; } return false; };
r.get("/api/cs/goal", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  const goal = goalOf(st.id);
  const last = latest(st.id);
  const id = String(req.query.career || goal || last?.result?.careers?.[0]?.id || "");
  const c = K.careerById(id);
  if (!c) return res.json(ok({ goal: null, plan: null, suggestions: (last?.result?.careers || []).slice(0, 4).map((x) => ({ id: x.id, title: x.title, match: x.match })) }));
  const done = all("SELECT item FROM cs_progress WHERE student_id=? AND career=?", [st.id, c.id]).map((x) => x.item);
  const evidence = all("SELECT item, note, created_at FROM cs_evidence WHERE student_id=? AND career=?", [st.id, c.id]);
  const plan = G.goalPlan({ career: c, st, acad: academicsOf(st.id), report: last?.result || null, done, evidence });
  res.json(ok({ goal, isGoal: goal === c.id, plan, suggestions: (last?.result?.careers || []).slice(0, 4).map((x) => ({ id: x.id, title: x.title, match: x.match })) }));
});
r.post("/api/cs/goal", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return; if (viewOnly(req, res)) return;
  const id = String(req.body?.career || "");
  if (id && !K.careerById(id)) return res.status(400).json(fail("Career not found"));
  run("DELETE FROM cs_saved WHERE student_id=? AND kind='goal'", [st.id]);
  if (id) {
    run("INSERT INTO cs_saved (student_id, kind, key) VALUES (?,?,?)", [st.id, "goal", id]);
    run("INSERT OR IGNORE INTO cs_saved (student_id, kind, key) VALUES (?,?,?)", [st.id, "career", id]);
  }
  res.json(ok({ goal: id || null }));
});
r.post("/api/cs/goal/evidence", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return; if (viewOnly(req, res)) return;
  const { career, item } = req.body || {};
  const note = String(req.body?.note || "").trim().slice(0, 1200);
  if (!K.careerById(career) || !/^try\.\d$/.test(String(item))) return res.status(400).json(fail("Bad item"));
  if (!note) run("DELETE FROM cs_evidence WHERE student_id=? AND career=? AND item=?", [st.id, career, item]);
  else run("INSERT INTO cs_evidence (student_id, career, item, note) VALUES (?,?,?,?) ON CONFLICT(student_id, career, item) DO UPDATE SET note=excluded.note, created_at=datetime('now')", [st.id, career, item, note]);
  res.json(ok({ done: !!note }));
});
r.get("/api/cs/compare", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  const ids = String(req.query.ids || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 3);
  const careers = ids.map((id) => K.careerById(id)).filter(Boolean);
  if (!careers.length) return res.status(400).json(fail("Choose up to three careers to compare"));
  const last = latest(st.id);
  const acad = academicsOf(st.id);
  res.json(ok({ rows: careers.map((c) => G.compareRow(c, st.level, last?.result || null, acad)), note: G.CHECK_NOTE }));
});

r.post("/api/cs/save", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  const kind = String(req.body?.kind || ""), key = String(req.body?.key || "");
  if (!["career", "course", "scholarship", "exam"].includes(kind) || !key) return res.status(400).json(fail("Bad item"));
  const has = get("SELECT 1 FROM cs_saved WHERE student_id=? AND kind=? AND key=?", [st.id, kind, key]);
  if (has) run("DELETE FROM cs_saved WHERE student_id=? AND kind=? AND key=?", [st.id, kind, key]);
  else run("INSERT INTO cs_saved (student_id, kind, key) VALUES (?,?,?)", [st.id, kind, key]);
  res.json(ok({ saved: !has }));
});

/* ---- the AI counsellor ---- */
function modelUsable() { const c = modelCfg(); return (c.provider === "openai" || c.provider === "anthropic") && c.baseUrl && c.apiKey && c.model ? c : null; }
async function modelReply(c, text, st, report, history) {
  const brief = report ? `Assessment (${report.bandName}): Holland code ${report.code}. ${(report.summary || []).join(" ")} Top careers: ${(report.careers || report.someday || []).slice(0, 6).map((x) => `${x.title}${x.match ? ` ${x.match}%` : ""}`).join(", ")}.${report.streams ? ` Stream fit: ${report.streams.map((s) => `${s.name} ${s.fit}%`).join(", ")}.` : ""}` : "The student has not taken the assessment yet.";
  const sys = `You are the AI Smart Counsellor in a school app in India. You are talking to ${st.first_name}, a ${st.grade} student (age about ${st.level + 5}). Be warm, encouraging, honest and brief (under 180 words), using simple language for their age, short paragraphs and bullet points. Help with careers, streams after Grade 10, courses and entrance exams after Grade 12, scholarships, study habits and wellbeing. Use Indian education facts (CBSE, NTA exams such as JEE, NEET, CUET, CLAT) and say figures are indicative. Never diagnose. If the student mentions self-harm, abuse or danger, tell them kindly to talk to a trusted adult and the school counsellor now and give Tele-MANAS 14416 and emergency 112. Student context: ${brief}`;
  const hist = history.slice(-8).map((h) => ({ role: h.role === "user" ? "user" : "assistant", content: String(h.content).slice(0, 1500) }));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(c.timeoutMs || 8000, 20000));
  try {
    if (c.provider === "anthropic") {
      const resp = await fetch(c.baseUrl.replace(/\/$/, "") + "/messages", { method: "POST", signal: controller.signal, headers: { "content-type": "application/json", "x-api-key": c.apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: c.model, max_tokens: 700, system: sys, messages: [...hist, { role: "user", content: text }] }) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const j = await resp.json();
      return (j.content || []).filter((x) => x.type === "text").map((x) => x.text).join("\n").trim();
    }
    const resp = await fetch(c.baseUrl.replace(/\/$/, "") + "/chat/completions", { method: "POST", signal: controller.signal, headers: { "content-type": "application/json", authorization: `Bearer ${c.apiKey}` },
      body: JSON.stringify({ model: c.model, temperature: 0.4, messages: [{ role: "system", content: sys }, ...hist, { role: "user", content: text }] }) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const j = await resp.json();
    return String(j.choices?.[0]?.message?.content || "").trim();
  } finally { clearTimeout(timer); }
}
const chatOut = (m) => ({ id: m.id, role: m.role, content: m.content, created_at: m.created_at, ...parse(m.meta, {}) });
r.get("/api/cs/chat", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  if (isStaff(req.user) && req.user.role !== "Counsellor" && !req.query.preview) return res.status(403).json(fail("Chats are private to the student", 403));
  const rows = isStaff(req.user) ? [] : all("SELECT * FROM cs_chats WHERE student_id=? ORDER BY id DESC LIMIT 60", [st.id]).reverse();
  res.json(ok({ messages: rows.map(chatOut), engine: modelUsable() ? "AI model" : "Built-in counsellor", private: isStaff(req.user) }));
});
r.post("/api/cs/chat", requireAuth(), async (req, res) => {
  const st = guard(req, res); if (!st) return;
  const text = String(req.body?.text || "").trim().slice(0, 1500);
  if (!text) return res.status(400).json(fail("Say something first"));
  const preview = isStaff(req.user); // staff can try the counsellor for a student without storing anything
  const last = latest(st.id);
  const report = last?.result || null;
  const history = preview ? [] : all("SELECT role, content FROM cs_chats WHERE student_id=? ORDER BY id DESC LIMIT 8", [st.id]).reverse();
  const base = E.builtInReply(text, { student: st, report, level: st.level });
  let reply = base.text, engine = "Built-in counsellor";
  const c = modelUsable();
  if (c && base.flag !== "crisis") { try { const m = await modelReply(c, text, st, report, history); if (m) { reply = m; engine = `AI model · ${c.model}`; } } catch { /* fall back to built-in */ } }
  const meta = { followups: base.followups || [], action: base.action || null, career: base.career || null, engine };
  if (!preview) {
    run("INSERT INTO cs_chats (student_id, user_id, role, content, flag) VALUES (?,?,?,?,?)", [st.id, req.user.id, "user", text, base.flag || null]);
    const id = run("INSERT INTO cs_chats (student_id, user_id, role, content, meta) VALUES (?,?,?,?,?)", [st.id, req.user.id, "assistant", reply, JSON.stringify(meta)]).lastInsertRowid;
    if (base.flag) {
      run("INSERT INTO cs_alerts (student_id, kind, source, excerpt) VALUES (?,?,?,?)", [st.id, base.flag, "chat", text.slice(0, 240)]);
      audit(req.user, "CS_SAFETY_FLAG", "student", st.id, { kind: base.flag });
    }
    return res.json(ok({ message: { id, role: "assistant", content: reply, created_at: new Date().toISOString(), ...meta }, flagged: base.flag || null }));
  }
  res.json(ok({ message: { id: Date.now(), role: "assistant", content: reply, created_at: new Date().toISOString(), ...meta }, flagged: base.flag || null, preview: true }));
});
r.post("/api/cs/chat/clear", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  if (isStaff(req.user)) return res.json(ok({ cleared: 0 }));
  const n = run("DELETE FROM cs_chats WHERE student_id=?", [st.id]).changes; // flags already raised stay with the counsellor
  res.json(ok({ cleared: n }));
});
r.post("/api/cs/request", requireAuth(), (req, res) => {
  const st = guard(req, res); if (!st) return;
  const topic = String(req.body?.topic || "Career guidance").slice(0, 80);
  const note = String(req.body?.note || "").slice(0, 600);
  const open = get("SELECT id FROM cs_referrals WHERE student_id=? AND source='self' AND status='new'", [st.id]);
  if (open) return res.json(ok({ id: open.id, already: true }));
  const id = run("INSERT INTO cs_referrals (student_id, source, referred_by, reason, concerns, urgency) VALUES (?,?,?,?,?,?)",
    [st.id, "self", nameOf(st), note || `Asked to meet the counsellor about: ${topic}`, JSON.stringify([topic]), "normal"]).lastInsertRowid;
  res.json(ok({ id }));
});

/* ------------------------------------------------------------------ Counsellor Studio */
const staffOnly = requireAuth(STAFF);
function eligibleStudents() {
  return all(`SELECT s.id, s.first_name, s.last_name, s.admission_no, s.grade_id, s.section_id, g.name grade, sec.name section, gu.full_name guardian
    FROM students s JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id LEFT JOIN guardians gu ON gu.id=s.guardian_id
    WHERE s.status='Active' AND g.order_no >= (SELECT order_no FROM grades WHERE name='Grade 5') ORDER BY g.order_no, sec.name, s.first_name`);
}
// Pulse — explainable early-warning score from attendance, marks trend, screening and safety flags.
function pulseAll() {
  const att = Object.fromEntries(all("SELECT student_id id, ROUND(SUM(present+late+half_day)*100.0/NULLIF(SUM(total),0)) p FROM student_attendance_summary GROUP BY student_id").map((x) => [x.id, x.p]));
  const examAvg = all(`SELECT m.student_id id, m.exam_id ex, e.exam_date d, AVG(m.score*100.0/NULLIF(m.max_score,0)) p FROM marks m JOIN exams e ON e.id=m.exam_id
    WHERE m.score IS NOT NULL GROUP BY m.student_id, m.exam_id ORDER BY m.student_id, e.exam_date DESC`);
  const marks = {};
  for (const x of examAvg) { (marks[x.id] = marks[x.id] || []).length < 2 && marks[x.id].push(x.p); }
  const scr = {};
  for (const s of all("SELECT student_id id, scores FROM cs_screenings ORDER BY id")) scr[s.id] = parse(s.scores, {});
  const alerts = Object.fromEntries(all("SELECT student_id id, MAX(CASE kind WHEN 'crisis' THEN 2 ELSE 1 END) k FROM cs_alerts WHERE status='new' GROUP BY student_id").map((x) => [x.id, x.k]));
  const cases = Object.fromEntries(all("SELECT student_id id, MAX(CASE priority WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END) p FROM cs_cases WHERE status!='closed' GROUP BY student_id").map((x) => [x.id, x.p]));
  return (sid) => {
    const f = []; let s = 0;
    const a = att[sid];
    if (a != null && a < 75) { s += 30; f.push(`Attendance ${a}% (below 75%)`); } else if (a != null && a < 85) { s += 15; f.push(`Attendance ${a}%`); }
    const m = marks[sid];
    if (m?.[0] != null) {
      const cur = Math.round(m[0]);
      if (cur < 40) { s += 25; f.push(`Latest exam average ${cur}%`); } else if (cur < 55) { s += 12; f.push(`Latest exam average ${cur}%`); }
      if (m[1] != null && m[1] - m[0] >= 10) { s += 15; f.push(`Marks fell ${Math.round(m[1] - m[0])} points since the previous exam`); }
    }
    const sc = scr[sid];
    if (sc) { const low = K.DOMAINS.filter((d) => Number(sc[d.key]) <= 2); if (low.length) { s += 10 + 5 * low.length; f.push(`Screening: ${low.map((d) => d.name.toLowerCase()).join(", ")} low`); } }
    if (alerts[sid] === 2) { s += 45; f.push("Unacknowledged safety flag"); } else if (alerts[sid] === 1) { s += 15; f.push("Worried message to the AI counsellor"); }
    if (cases[sid] === 3) { s += 10; f.push("Open high-priority case"); }
    s = Math.min(100, s);
    return { score: s, tier: s >= 40 ? "Attention" : s >= 20 ? "Watch" : "Steady", factors: f, attendance: a ?? null, marks: m?.[0] != null ? Math.round(m[0]) : null };
  };
}
const latestByStudent = () => Object.fromEntries(all(`SELECT a.student_id id, a.result, a.completed_at FROM cs_attempts a
  JOIN (SELECT student_id, MAX(id) mid FROM cs_attempts WHERE status='completed' GROUP BY student_id) l ON l.mid=a.id`).map((x) => { const p = parse(x.result, {}); return [x.id, { code: p.code, band: p.band, top: (p.careers || p.someday || [])[0]?.title || null, stream: p.streams?.[0]?.name || null, completed_at: x.completed_at }]; }));
const caseRow = (c) => ({ ...c, concerns: parse(c.concerns, []) });

r.get("/api/cs/studio/home", staffOnly, (req, res) => {
  const els = eligibleStudents();
  const pulse = pulseAll();
  const tiers = { Attention: 0, Watch: 0, Steady: 0 };
  for (const s of els) tiers[pulse(s.id).tier]++;
  const n = (sql, p = []) => get(sql, p)?.n || 0;
  const cases = { open: n("SELECT COUNT(*) n FROM cs_cases WHERE status='open'"), monitoring: n("SELECT COUNT(*) n FROM cs_cases WHERE status='monitoring'"), closed: n("SELECT COUNT(*) n FROM cs_cases WHERE status='closed'"),
    due: n("SELECT COUNT(*) n FROM cs_cases WHERE status!='closed' AND next_follow_up IS NOT NULL AND next_follow_up <= ?", [today()]) };
  const assessed = n("SELECT COUNT(DISTINCT student_id) n FROM cs_attempts WHERE status='completed'");
  const focus = {
    attention: tiers.Attention,
    crisis: n("SELECT COUNT(*) n FROM cs_alerts WHERE status='new' AND kind='crisis'"),
    concerns: n("SELECT COUNT(*) n FROM cs_alerts WHERE status='new' AND kind='concern'"),
    referrals: n("SELECT COUNT(*) n FROM cs_referrals WHERE status='new'"),
    meetings: n("SELECT COUNT(*) n FROM cs_meetings WHERE status='pending'"),
    followups: cases.due,
  };
  res.json(ok({ name: req.user.name, today: today(), eligible: els.length, caseload: n("SELECT COUNT(DISTINCT student_id) n FROM cs_cases WHERE status!='closed'"), tiers, cases, assessed, focus,
    screenings: n("SELECT COUNT(*) n FROM cs_screenings"), flagged: n("SELECT COUNT(*) n FROM cs_screenings WHERE flagged=1"),
    concerns: K.CONCERNS, domains: K.DOMAINS, sessions: n("SELECT COUNT(*) n FROM cs_sessions") }));
});

r.get("/api/cs/studio/students", staffOnly, (req, res) => {
  const { grade, q, status } = req.query;
  const pulse = pulseAll();
  const lat = latestByStudent();
  const openCases = Object.fromEntries(all("SELECT student_id id, COUNT(*) n FROM cs_cases WHERE status!='closed' GROUP BY student_id").map((x) => [x.id, x.n]));
  let rows = eligibleStudents();
  if (grade) rows = rows.filter((s) => String(s.grade_id) === String(grade));
  if (q) { const t = String(q).toLowerCase(); rows = rows.filter((s) => `${s.first_name} ${s.last_name} ${s.admission_no}`.toLowerCase().includes(t)); }
  let out = rows.map((s) => { const p = pulse(s.id); return { id: s.id, name: nameOf(s), admission_no: s.admission_no, grade: s.grade, grade_id: s.grade_id, section: s.section, guardian: s.guardian, pulse: p, assessment: lat[s.id] || null, cases: openCases[s.id] || 0 }; });
  if (status === "assessed") out = out.filter((s) => s.assessment); else if (status === "pending") out = out.filter((s) => !s.assessment);
  else if (status === "attention") out = out.filter((s) => s.pulse.tier !== "Steady");
  const grades = all("SELECT id, name FROM grades WHERE order_no >= (SELECT order_no FROM grades WHERE name='Grade 5') ORDER BY order_no");
  const total = out.length;
  res.json(ok({ total, students: out.slice(0, Number(req.query.limit) || 60), grades }));
});

r.get("/api/cs/studio/pulse", staffOnly, (_req, res) => {
  const pulse = pulseAll();
  const lat = latestByStudent();
  const rows = eligibleStudents().map((s) => ({ id: s.id, name: nameOf(s), grade: s.grade, section: s.section, admission_no: s.admission_no, ...pulse(s.id), assessment: lat[s.id] || null }))
    .filter((x) => x.tier !== "Steady").sort((a, b) => b.score - a.score);
  res.json(ok({ students: rows.slice(0, 80), total: rows.length, attention: rows.filter((x) => x.tier === "Attention").length, watch: rows.filter((x) => x.tier === "Watch").length,
    method: ["Attendance below 85% (+15) or 75% (+30)", "Latest exam average below 55% (+12) or 40% (+25)", "A drop of 10+ points between the last two exams (+15)", "Screening domains scored 2 or below (+10, +5 each)", "Worried (+15) or safety (+45) messages not yet acknowledged", "An open high-priority case (+10)", "40+ = Attention · 20–39 = Watch"] }));
});

r.get("/api/cs/studio/student/:id", staffOnly, (req, res) => {
  const st = student(Number(req.params.id));
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const sid = st.id;
  const last = latest(sid);
  const attempts = all("SELECT id, band, completed_at, result FROM cs_attempts WHERE student_id=? AND status='completed' ORDER BY id DESC", [sid]).map((a) => ({ id: a.id, band: a.band, bandName: K.BANDS[a.band]?.name, completed_at: a.completed_at, code: parse(a.result, {}).code }));
  const cases = all("SELECT * FROM cs_cases WHERE student_id=? ORDER BY id DESC", [sid]).map(caseRow);
  const sessions = all("SELECT * FROM cs_sessions WHERE student_id=? ORDER BY date DESC, id DESC", [sid]).map((s) => ({ ...s, agreed: parse(s.agreed, []), next_steps: parse(s.next_steps, []) }));
  const referrals = all("SELECT * FROM cs_referrals WHERE student_id=? ORDER BY id DESC", [sid]).map((x) => ({ ...x, concerns: parse(x.concerns, []) }));
  const screenings = all("SELECT * FROM cs_screenings WHERE student_id=? ORDER BY id DESC", [sid]).map((x) => ({ ...x, scores: parse(x.scores, {}) }));
  const meetings = all("SELECT * FROM cs_meetings WHERE student_id=? ORDER BY id DESC", [sid]).map((x) => ({ ...x, slots: parse(x.slots, []) }));
  const alerts = all("SELECT * FROM cs_alerts WHERE student_id=? ORDER BY id DESC", [sid]);
  const saved = all("SELECT kind, key FROM cs_saved WHERE student_id=?", [sid]);
  const timeline = [
    ...attempts.map((a) => ({ at: a.completed_at, kind: "Assessment", title: `${a.bandName} completed — code ${a.code}` })),
    ...sessions.map((s) => ({ at: s.date, kind: "Session", title: `Session · mood ${s.mood || "—"}` })),
    ...referrals.map((x) => ({ at: x.created_at, kind: "Referral", title: `Referral from ${x.referred_by || x.source} — ${x.status}` })),
    ...screenings.map((x) => ({ at: x.date, kind: "Screening", title: `Wellbeing check${x.flagged ? " — flagged" : ""}` })),
    ...meetings.map((x) => ({ at: x.created_at, kind: "Meeting", title: `Guardian meeting — ${x.topic} (${x.status})` })),
    ...alerts.map((x) => ({ at: x.created_at, kind: "Flag", title: `${x.kind === "crisis" ? "Safety" : "Wellbeing"} flag from ${x.source} — ${x.status}` })),
    ...cases.map((c) => ({ at: c.opened_at, kind: "Case", title: `Case opened — ${c.concerns.join(", ")}` })),
  ].filter((x) => x.at).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  audit(req.user, "CS_RECORD_VIEWED", "student", sid, null);
  res.json(ok({ student: { id: sid, name: nameOf(st), first_name: st.first_name, grade: st.grade, section: st.section, admission_no: st.admission_no, guardian: st.guardian, guardian_phone: st.guardian_phone, level: levelOf(st.grade) },
    pulse: pulseAll()(sid), academics: academicsOf(sid), attendance: attendanceOf(sid), latest: last ? { id: last.id, completed_at: last.completed_at, ...last.result } : null,
    attempts, cases, sessions, referrals, screenings, meetings, alerts, saved, timeline }));
});

/* ---- cases & sessions ---- */
r.get("/api/cs/studio/cases", staffOnly, (req, res) => {
  const w = req.query.status ? "WHERE c.status=?" : ""; const p = req.query.status ? [req.query.status] : [];
  const rows = all(`SELECT c.*, s.first_name, s.last_name, g.name grade, sec.name section, (SELECT COUNT(*) FROM cs_sessions x WHERE x.case_id=c.id) sessions,
      (SELECT MAX(date) FROM cs_sessions x WHERE x.case_id=c.id) last_session
    FROM cs_cases c JOIN students s ON s.id=c.student_id JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id ${w}
    ORDER BY CASE c.status WHEN 'open' THEN 0 WHEN 'monitoring' THEN 1 ELSE 2 END, CASE c.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, c.id DESC`, p)
    .map((c) => ({ ...caseRow(c), name: nameOf(c) }));
  res.json(ok({ cases: rows, today: today() }));
});
r.post("/api/cs/studio/cases", staffOnly, (req, res) => {
  const b = req.body || {};
  const st = student(Number(b.student));
  if (!st) return res.status(400).json(fail("Choose a student"));
  const concerns = (Array.isArray(b.concerns) ? b.concerns : []).filter((x) => K.CONCERNS.includes(x));
  if (!concerns.length) return res.status(400).json(fail("Pick at least one concern"));
  const pr = ["high", "medium", "low"].includes(b.priority) ? b.priority : "medium";
  const id = run("INSERT INTO cs_cases (student_id, priority, concerns, summary, next_follow_up, owner, opened_at) VALUES (?,?,?,?,?,?,?)",
    [st.id, pr, JSON.stringify(concerns), String(b.summary || "").slice(0, 800), b.next_follow_up || null, req.user.name, today()]).lastInsertRowid;
  if (b.referral) run("UPDATE cs_referrals SET status='accepted', case_id=? WHERE id=?", [id, Number(b.referral)]);
  audit(req.user, "CS_CASE_OPENED", "student", st.id, { case: id });
  res.json(ok({ id }));
});
r.post("/api/cs/studio/cases/:id", staffOnly, (req, res) => {
  const c = get("SELECT * FROM cs_cases WHERE id=?", [Number(req.params.id)]);
  if (!c) return res.status(404).json(fail("Case not found", 404));
  const b = req.body || {};
  const status = ["open", "monitoring", "closed"].includes(b.status) ? b.status : c.status;
  const priority = ["high", "medium", "low"].includes(b.priority) ? b.priority : c.priority;
  run("UPDATE cs_cases SET status=?, priority=?, summary=?, next_follow_up=?, closed_at=? WHERE id=?",
    [status, priority, b.summary != null ? String(b.summary).slice(0, 800) : c.summary, b.next_follow_up !== undefined ? b.next_follow_up || null : c.next_follow_up, status === "closed" ? (c.closed_at || today()) : null, c.id]);
  res.json(ok({ id: c.id, status }));
});
r.post("/api/cs/studio/cases/:id/sessions", staffOnly, (req, res) => {
  const c = get("SELECT * FROM cs_cases WHERE id=?", [Number(req.params.id)]);
  if (!c) return res.status(404).json(fail("Case not found", 404));
  const b = req.body || {};
  if (!String(b.notes || "").trim()) return res.status(400).json(fail("Write a short note about the session"));
  const list = (x) => (Array.isArray(x) ? x : String(x || "").split(/\n|;/)).map((s) => String(s).trim()).filter(Boolean).slice(0, 6);
  const id = run("INSERT INTO cs_sessions (case_id, student_id, date, mood, notes, agreed, next_steps, minutes, by_user) VALUES (?,?,?,?,?,?,?,?,?)",
    [c.id, c.student_id, b.date || today(), String(b.mood || "").slice(0, 30), String(b.notes).slice(0, 2000), JSON.stringify(list(b.agreed)), JSON.stringify(list(b.next_steps)), Number(b.minutes) || 30, req.user.name]).lastInsertRowid;
  if (b.next_follow_up) run("UPDATE cs_cases SET next_follow_up=? WHERE id=?", [b.next_follow_up, c.id]);
  res.json(ok({ id }));
});

/* ---- referrals ---- */
r.get("/api/cs/studio/referrals", staffOnly, (_req, res) => {
  const rows = all(`SELECT x.*, s.first_name, s.last_name, g.name grade, sec.name section FROM cs_referrals x JOIN students s ON s.id=x.student_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN sections sec ON sec.id=s.section_id ORDER BY CASE x.status WHEN 'new' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, x.id DESC`).map((x) => ({ ...x, name: nameOf(x), concerns: parse(x.concerns, []) }));
  res.json(ok({ referrals: rows }));
});
r.post("/api/cs/studio/referrals", staffOnly, (req, res) => {
  const b = req.body || {};
  const st = student(Number(b.student));
  if (!st) return res.status(400).json(fail("Choose a student"));
  if (!String(b.reason || "").trim()) return res.status(400).json(fail("Add the reason for the referral"));
  const id = run("INSERT INTO cs_referrals (student_id, source, referred_by, reason, concerns, urgency) VALUES (?,?,?,?,?,?)",
    [st.id, ["teacher", "parent", "counsellor", "self"].includes(b.source) ? b.source : "teacher", String(b.referred_by || req.user.name).slice(0, 80), String(b.reason).slice(0, 800),
      JSON.stringify((b.concerns || []).filter((x) => K.CONCERNS.includes(x))), b.urgency === "urgent" ? "urgent" : "normal"]).lastInsertRowid;
  res.json(ok({ id }));
});
r.post("/api/cs/studio/referrals/:id", staffOnly, (req, res) => {
  const x = get("SELECT * FROM cs_referrals WHERE id=?", [Number(req.params.id)]);
  if (!x) return res.status(404).json(fail("Referral not found", 404));
  const status = req.body?.status;
  if (!["accepted", "declined", "closed", "new"].includes(status)) return res.status(400).json(fail("Bad status"));
  let caseId = x.case_id;
  if (status === "accepted" && !caseId) {
    const cons = parse(x.concerns, []).filter((c) => K.CONCERNS.includes(c));
    caseId = run("INSERT INTO cs_cases (student_id, priority, concerns, summary, owner, opened_at) VALUES (?,?,?,?,?,?)",
      [x.student_id, x.urgency === "urgent" ? "high" : "medium", JSON.stringify(cons.length ? cons : ["Career undecided"]), x.reason, req.user.name, today()]).lastInsertRowid;
  }
  run("UPDATE cs_referrals SET status=?, case_id=? WHERE id=?", [status, caseId || null, x.id]);
  res.json(ok({ id: x.id, status, case_id: caseId || null }));
});

/* ---- screenings ---- */
r.get("/api/cs/studio/screenings", staffOnly, (_req, res) => {
  const rows = all(`SELECT x.*, s.first_name, s.last_name, g.name grade, sec.name section FROM cs_screenings x JOIN students s ON s.id=x.student_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN sections sec ON sec.id=s.section_id ORDER BY x.id DESC LIMIT 200`).map((x) => ({ ...x, name: nameOf(x), scores: parse(x.scores, {}) }));
  const avg = {};
  for (const d of K.DOMAINS) { const v = rows.map((x) => Number(x.scores[d.key])).filter((n) => n > 0); avg[d.key] = v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; }
  res.json(ok({ screenings: rows, domains: K.DOMAINS, averages: avg }));
});
r.post("/api/cs/studio/screenings", staffOnly, (req, res) => {
  const b = req.body || {};
  const st = student(Number(b.student));
  if (!st) return res.status(400).json(fail("Choose a student"));
  const scores = {};
  for (const d of K.DOMAINS) { const n = Number(b.scores?.[d.key]); if (!(n >= 1 && n <= 5)) return res.status(400).json(fail(`Score ${d.name} from 1 to 5`)); scores[d.key] = n; }
  const flagged = Object.values(scores).some((n) => n <= 2) ? 1 : 0;
  const id = run("INSERT INTO cs_screenings (student_id, scores, flagged, note, by_user, date) VALUES (?,?,?,?,?,?)", [st.id, JSON.stringify(scores), flagged, String(b.note || "").slice(0, 600), req.user.name, today()]).lastInsertRowid;
  if (scores.safety <= 2) run("INSERT INTO cs_alerts (student_id, kind, source, excerpt) VALUES (?,?,?,?)", [st.id, "concern", "screening", "Feeling-safe domain scored 2 or below"]);
  res.json(ok({ id, flagged: !!flagged }));
});

/* ---- guardian meetings ---- */
r.get("/api/cs/studio/meetings", staffOnly, (_req, res) => {
  const rows = all(`SELECT x.*, s.first_name, s.last_name, g.name grade, sec.name section FROM cs_meetings x JOIN students s ON s.id=x.student_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN sections sec ON sec.id=s.section_id ORDER BY CASE x.status WHEN 'pending' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, x.id DESC`).map((x) => ({ ...x, name: nameOf(x), slots: parse(x.slots, []) }));
  res.json(ok({ meetings: rows }));
});
r.post("/api/cs/studio/meetings", staffOnly, (req, res) => {
  const b = req.body || {};
  const st = student(Number(b.student));
  if (!st) return res.status(400).json(fail("Choose a student"));
  const slots = (b.slots || []).filter((x) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(x))).slice(0, 3);
  if (slots.length < 2) return res.status(400).json(fail("Offer at least two time slots"));
  if (!String(b.topic || "").trim()) return res.status(400).json(fail("Add a topic"));
  const id = run("INSERT INTO cs_meetings (student_id, guardian, topic, slots) VALUES (?,?,?,?)", [st.id, String(b.guardian || st.guardian || "Guardian").slice(0, 80), String(b.topic).slice(0, 160), JSON.stringify(slots)]).lastInsertRowid;
  res.json(ok({ id }));
});
r.post("/api/cs/studio/meetings/:id", staffOnly, (req, res) => {
  const x = get("SELECT * FROM cs_meetings WHERE id=?", [Number(req.params.id)]);
  if (!x) return res.status(404).json(fail("Meeting not found", 404));
  const b = req.body || {};
  if (b.chosen != null) { const n = Number(b.chosen); if (!(n >= 0 && n < parse(x.slots, []).length)) return res.status(400).json(fail("Pick one of the offered slots")); run("UPDATE cs_meetings SET chosen=?, status='scheduled' WHERE id=?", [n, x.id]); }
  else if (["done", "declined", "pending"].includes(b.status)) run("UPDATE cs_meetings SET status=?, notes=COALESCE(?, notes) WHERE id=?", [b.status, b.notes ? String(b.notes).slice(0, 1000) : null, x.id]);
  else return res.status(400).json(fail("Nothing to change"));
  res.json(ok({ id: x.id }));
});

/* ---- safety & wellbeing flags ---- */
r.get("/api/cs/studio/alerts", staffOnly, (_req, res) => {
  const rows = all(`SELECT x.*, s.first_name, s.last_name, g.name grade, sec.name section FROM cs_alerts x JOIN students s ON s.id=x.student_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN sections sec ON sec.id=s.section_id ORDER BY CASE x.status WHEN 'new' THEN 0 ELSE 1 END, CASE x.kind WHEN 'crisis' THEN 0 ELSE 1 END, x.id DESC LIMIT 100`).map((x) => ({ ...x, name: nameOf(x) }));
  res.json(ok({ alerts: rows }));
});
r.post("/api/cs/studio/alerts/:id", staffOnly, (req, res) => {
  const x = get("SELECT * FROM cs_alerts WHERE id=?", [Number(req.params.id)]);
  if (!x) return res.status(404).json(fail("Flag not found", 404));
  const status = ["acknowledged", "resolved"].includes(req.body?.status) ? req.body.status : "acknowledged";
  run("UPDATE cs_alerts SET status=?, note=COALESCE(?, note), ack_by=?, ack_at=datetime('now') WHERE id=?", [status, req.body?.note ? String(req.body.note).slice(0, 600) : null, req.user.name, x.id]);
  audit(req.user, "CS_FLAG_" + status.toUpperCase(), "student", x.student_id, { flag: x.id });
  res.json(ok({ id: x.id, status }));
});

/* ---- assessment insights ---- */
r.get("/api/cs/studio/analytics", staffOnly, (req, res) => {
  const els = eligibleStudents().filter((s) => !req.query.grade || String(s.grade_id) === String(req.query.grade));
  const lat = latestByStudent();
  const full = Object.fromEntries(all(`SELECT a.student_id id, a.result FROM cs_attempts a JOIN (SELECT student_id, MAX(id) mid FROM cs_attempts WHERE status='completed' GROUP BY student_id) l ON l.mid=a.id`).map((x) => [x.id, parse(x.result, {})]));
  const byGrade = {};
  const riasec = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
  const streams = {}; const careers = {};
  for (const s of els) {
    const g = (byGrade[s.grade_id] = byGrade[s.grade_id] || { grade_id: s.grade_id, grade: s.grade, students: 0, assessed: 0 });
    g.students++;
    const rep = full[s.id];
    if (!rep) continue;
    g.assessed++;
    if (rep.code) riasec[rep.code[0]]++;
    if (rep.streams?.[0]) streams[rep.streams[0].name] = (streams[rep.streams[0].name] || 0) + 1;
    for (const c of (rep.careers || rep.someday || []).slice(0, 3)) careers[c.title] = (careers[c.title] || 0) + 1;
  }
  const recent = els.filter((s) => lat[s.id]).sort((a, b) => String(lat[b.id].completed_at).localeCompare(String(lat[a.id].completed_at))).slice(0, 12)
    .map((s) => ({ id: s.id, name: nameOf(s), grade: s.grade, section: s.section, ...lat[s.id] }));
  const assignments = all("SELECT a.*, g.name grade, sec.name section FROM cs_assignments a LEFT JOIN grades g ON g.id=a.grade_id LEFT JOIN sections sec ON sec.id=a.section_id ORDER BY a.id DESC LIMIT 10");
  res.json(ok({ students: els.length, assessed: Object.values(byGrade).reduce((n, g) => n + g.assessed, 0), byGrade: Object.values(byGrade), riasec,
    streams: Object.entries(streams).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })), careers: Object.entries(careers).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, n]) => ({ name, n })),
    recent, assignments, grades: all("SELECT id, name FROM grades WHERE order_no >= (SELECT order_no FROM grades WHERE name='Grade 5') ORDER BY order_no") }));
});
r.post("/api/cs/studio/assign", staffOnly, (req, res) => {
  const b = req.body || {};
  const g = get("SELECT id, name FROM grades WHERE id=?", [Number(b.grade_id)]);
  if (!g || levelOf(g.name) < 5) return res.status(400).json(fail("Choose Grade 5 or above"));
  const sec = b.section_id ? get("SELECT id FROM sections WHERE id=? AND grade_id=?", [Number(b.section_id), g.id]) : null;
  const id = run("INSERT INTO cs_assignments (grade_id, section_id, due, note, by_user) VALUES (?,?,?,?,?)", [g.id, sec?.id || null, b.due || null, String(b.note || "").slice(0, 300), req.user.name]).lastInsertRowid;
  res.json(ok({ id }));
});
r.get("/api/cs/studio/sections", staffOnly, (req, res) => {
  res.json(ok({ sections: all("SELECT id, name FROM sections WHERE grade_id=? ORDER BY name", [Number(req.query.grade)]) }));
});

/* ---- reports centre ---- */
const EXPORTS = {
  caseload: ["Caseload summary", "Every case with status, priority and follow-up", () => all(`SELECT s.first_name||' '||COALESCE(s.last_name,'') Student, g.name Grade, sec.name Section, c.status Status, c.priority Priority, c.concerns Concerns, c.opened_at Opened, c.next_follow_up "Follow-up", (SELECT COUNT(*) FROM cs_sessions x WHERE x.case_id=c.id) Sessions
    FROM cs_cases c JOIN students s ON s.id=c.student_id JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id ORDER BY c.status, c.priority`).map((x) => ({ ...x, Concerns: parse(x.Concerns, []).join(", ") }))],
  sessions: ["Session log", "Sessions by date — mood and agreed actions (private notes excluded)", () => all(`SELECT x.date Date, s.first_name||' '||COALESCE(s.last_name,'') Student, g.name Grade, x.mood Mood, x.minutes Minutes, x.agreed Agreed, x.by_user Counsellor
    FROM cs_sessions x JOIN students s ON s.id=x.student_id JOIN grades g ON g.id=s.grade_id ORDER BY x.date DESC`).map((x) => ({ ...x, Agreed: parse(x.Agreed, []).join("; ") }))],
  referrals: ["Referrals log", "Every referral with source and outcome", () => all(`SELECT x.created_at Received, s.first_name||' '||COALESCE(s.last_name,'') Student, g.name Grade, x.source Source, x.referred_by "Referred by", x.urgency Urgency, x.status Status
    FROM cs_referrals x JOIN students s ON s.id=x.student_id JOIN grades g ON g.id=s.grade_id ORDER BY x.id DESC`)],
  screenings: ["Screening summary", "Six-domain wellbeing checks with flags", () => all(`SELECT x.date Date, s.first_name||' '||COALESCE(s.last_name,'') Student, g.name Grade, x.scores Scores, CASE x.flagged WHEN 1 THEN 'Yes' ELSE 'No' END Flagged
    FROM cs_screenings x JOIN students s ON s.id=x.student_id JOIN grades g ON g.id=s.grade_id ORDER BY x.id DESC`).map((x) => { const sc = parse(x.Scores, {}); const o = { ...x }; delete o.Scores; for (const d of K.DOMAINS) o[d.name] = sc[d.key] ?? ""; return o; })],
  meetings: ["Guardian meetings", "Requests, chosen slots and outcomes", () => all(`SELECT x.created_at Requested, s.first_name||' '||COALESCE(s.last_name,'') Student, g.name Grade, x.guardian Guardian, x.topic Topic, x.status Status, x.slots Slots, x.chosen Chosen
    FROM cs_meetings x JOIN students s ON s.id=x.student_id JOIN grades g ON g.id=s.grade_id ORDER BY x.id DESC`).map((x) => { const sl = parse(x.Slots, []); const o = { ...x, "Chosen slot": x.Chosen != null ? String(sl[x.Chosen] || "").replace("T", " ") : "—" }; delete o.Slots; delete o.Chosen; return o; })],
  assessments: ["Assessment results", "Latest result for every student who has taken the assessment", () => all(`SELECT s.first_name||' '||COALESCE(s.last_name,'') Student, g.name Grade, sec.name Section, a.band Assessment, a.completed_at Completed, a.result r
    FROM cs_attempts a JOIN (SELECT student_id, MAX(id) mid FROM cs_attempts WHERE status='completed' GROUP BY student_id) l ON l.mid=a.id JOIN students s ON s.id=a.student_id JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id ORDER BY g.order_no, sec.name, s.first_name`)
    .map((x) => { const p = parse(x.r, {}); return { Student: x.Student, Grade: x.Grade, Section: x.Section, Assessment: K.BANDS[x.Assessment]?.name || x.Assessment, Completed: String(x.Completed).slice(0, 10), "Holland code": p.code, "Best stream fit": p.streams?.[0] ? `${p.streams[0].name} (${p.streams[0].fit}%)` : "—", "Top careers": (p.careers || p.someday || []).slice(0, 3).map((c) => c.title).join(", ") }; })],
  pulse: ["Pulse watch list", "Students on Attention or Watch, with the reasons", () => { const p = pulseAll(); return eligibleStudents().map((s) => ({ s, x: p(s.id) })).filter(({ x }) => x.tier !== "Steady").sort((a, b) => b.x.score - a.x.score)
    .map(({ s, x }) => ({ Student: nameOf(s), Grade: s.grade, Section: s.section, Tier: x.tier, Score: x.score, Reasons: x.factors.join("; ") })); }],
  stream_fit: ["Stream fit by class", "Grade 8–10 best stream fit (for stream counselling)", () => all(`SELECT s.first_name||' '||COALESCE(s.last_name,'') Student, g.name Grade, sec.name Section, a.result r FROM cs_attempts a
    JOIN (SELECT student_id, MAX(id) mid FROM cs_attempts WHERE status='completed' AND band='navigator' GROUP BY student_id) l ON l.mid=a.id JOIN students s ON s.id=a.student_id JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id ORDER BY g.order_no, sec.name`)
    .map((x) => { const p = parse(x.r, {}); const o = { Student: x.Student, Grade: x.Grade, Section: x.Section }; for (const st of p.streams || []) o[st.name] = `${st.fit}%`; return o; })],
};
r.get("/api/cs/studio/exports", staffOnly, (_req, res) => res.json(ok({ exports: Object.entries(EXPORTS).map(([key, [title, desc]]) => ({ key, title, desc })) })));
r.get("/api/cs/studio/export/:kind", staffOnly, (req, res) => {
  const e = EXPORTS[req.params.kind];
  if (!e) return res.status(404).json(fail("Unknown report", 404));
  const rows = e[2]();
  audit(req.user, "CS_EXPORT", "counsellor", req.params.kind, { rows: rows.length });
  res.json(ok({ title: e[0], desc: e[1], columns: rows[0] ? Object.keys(rows[0]) : [], rows, generated: new Date().toISOString() }));
});

/* ------------------------------------------------------------------ demo data (once) */
function seed() {
  if (get("SELECT value FROM settings WHERE key='cs_seed_v1'")) return;
  const exists = get("SELECT id FROM users WHERE lower(email)='counsellor@silveroak.edu.in'");
  const sha = (p) => import("node:crypto").then((c) => c.createHash("sha256").update(p).digest("hex"));
  return sha("demo123").then((h) => {
    if (!exists) run("INSERT INTO users (name, email, password_hash, role, status) VALUES (?,?,?,?, 'Active')", ["Ms. Priya Nair", "counsellor@silveroak.edu.in", h, "Counsellor"]);
    // a demo student sign-in (Grade 8) when that learner has no portal account yet
    const demo = get("SELECT s.id, s.admission_no, s.first_name, s.last_name FROM students s WHERE s.admission_no='SOHS20262751' AND s.status='Active'");
    if (demo) { const em = `${demo.admission_no.toLowerCase()}@student.silveroak.edu.in`; if (!get("SELECT id FROM users WHERE email=?", [em])) run("INSERT INTO users (name, email, password_hash, role, status) VALUES (?,?,?,?, 'Active')", [nameOf(demo), em, h, "Student"]); }

    // sample assessments for a spread of students in Grades 5–10 (deterministic)
    let seedN = 7;
    const rnd = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };
    const pick = all(`SELECT s.id FROM students s JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' AND g.order_no >= (SELECT order_no FROM grades WHERE name='Grade 5') AND (s.id % 9 = 0) ORDER BY s.id LIMIT 150`).map((x) => x.id);
    const days = (n) => { const d = new Date(today()); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) + " 10:00:00"; };
    pick.forEach((sid, i) => {
      const st = student(sid); if (!st) return;
      const level = levelOf(st.grade); const band = K.bandFor(level); if (!band) return;
      const bias = ["R", "I", "A", "S", "E", "C"][Math.floor(rnd() * 6)];
      const bias2 = ["R", "I", "A", "S", "E", "C"][Math.floor(rnd() * 6)];
      const answers = {};
      for (const s of K.BANDS[band].sections) for (const q of s.questions) {
        if (q.type === "mcq") answers[`${s.key}.${q.id}`] = rnd() < 0.62 ? q.answer : Math.floor(rnd() * q.options.length);
        else { let v = 2 + Math.floor(rnd() * 3); if (q.dim === bias) v = Math.min(5, v + 2); if (q.dim === bias2) v = Math.min(5, v + 1); answers[`${s.key}.${q.id}`] = v; }
      }
      const rep = E.buildReport({ bandKey: band, answers, student: st, acad: academicsOf(sid) });
      run("INSERT INTO cs_attempts (student_id, band, grade_level, answers, result, status, started_at, completed_at) VALUES (?,?,?,?,?, 'completed', ?, ?)",
        [sid, band, level, JSON.stringify(answers), JSON.stringify(rep), days(2 + (i % 40)), days(2 + (i % 40))]);
    });
    // a few cases, sessions, referrals, screenings and meetings so the studio is never empty
    const some = all(`SELECT s.id, gu.full_name g FROM students s JOIN grades g ON g.id=s.grade_id LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.status='Active' AND g.name IN ('Grade 8','Grade 9','Grade 10') ORDER BY s.id LIMIT 8 OFFSET 40`);
    if (some.length >= 6) {
      const [a, b, c, d, e, f] = some;
      const t = today();
      const plus = (n) => { const x = new Date(t); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
      const c1 = run("INSERT INTO cs_cases (student_id, priority, concerns, summary, next_follow_up, owner, opened_at) VALUES (?,?,?,?,?,?,?)", [a.id, "high", JSON.stringify(["Exam stress", "Sleep", "Stream choice"]), "Pre-board anxiety, sleeping 5–6 hours. Family wants Science; student leans towards design.", plus(-1), "Ms. Priya Nair", plus(-30)]).lastInsertRowid;
      run("INSERT INTO cs_sessions (case_id, student_id, date, mood, notes, agreed, next_steps, minutes, by_user) VALUES (?,?,?,?,?,?,?,?,?)", [c1, a.id, plus(-30), "Low · quiet", "Says exams feel 'too big'. Enjoys sketching. Agreed a simple study timetable.", JSON.stringify(["Study timetable", "Sleep routine"]), JSON.stringify(["Share timetable template", "Check in on Friday"]), 30, "Ms. Priya Nair"]);
      run("INSERT INTO cs_sessions (case_id, student_id, date, mood, notes, agreed, next_steps, minutes, by_user) VALUES (?,?,?,?,?,?,?,?,?)", [c1, a.id, plus(-14), "Steadier", "Timetable partly working. Took the Stream Navigator — design and science both fit. Parent meeting requested.", JSON.stringify(["Breathing routine practised", "Stream talk planned with parents"]), JSON.stringify(["Offer stream worksheet", "Book guardian meeting"]), 40, "Ms. Priya Nair"]);
      const c2 = run("INSERT INTO cs_cases (student_id, status, priority, concerns, summary, next_follow_up, owner, opened_at) VALUES (?,?,?,?,?,?,?,?)", [b.id, "monitoring", "medium", JSON.stringify(["Peer conflict"]), "Conflict on the football ground — restorative chat done, monitoring.", plus(5), "Ms. Priya Nair", plus(-45)]).lastInsertRowid;
      run("INSERT INTO cs_sessions (case_id, student_id, date, mood, notes, agreed, next_steps, minutes, by_user) VALUES (?,?,?,?,?,?,?,?,?)", [c2, b.id, plus(-40), "Upset", "Restorative conversation with both students.", JSON.stringify(["Apology exchanged"]), JSON.stringify(["Check games-week group dynamics"]), 30, "Ms. Priya Nair"]);
      run("INSERT INTO cs_cases (student_id, status, priority, concerns, summary, owner, opened_at, closed_at) VALUES (?,?,?,?,?,?,?,?)", [c.id, "closed", "low", JSON.stringify(["Attendance"]), "Late arrivals resolved after bus route change.", "Ms. Priya Nair", plus(-80), plus(-50)]);
      run("INSERT INTO cs_referrals (student_id, source, referred_by, reason, concerns, urgency, created_at) VALUES (?,?,?,?,?,?,?)", [d.id, "teacher", "Class teacher", "Marks have dropped in Maths and Science this term and the student seems withdrawn.", JSON.stringify(["Academic decline", "Low mood"]), "normal", days(2)]);
      run("INSERT INTO cs_referrals (student_id, source, referred_by, reason, concerns, urgency, status, created_at) VALUES (?,?,?,?,?,?,?,?)", [e.id, "parent", e.g || "Parent", "Unsure about choosing between Commerce and Humanities.", JSON.stringify(["Stream choice", "Career undecided"]), "normal", "accepted", days(12)]);
      const sc = (m, x, s2, fa, ac, sf) => JSON.stringify({ mood: m, anxiety: x, social: s2, family: fa, academic: ac, safety: sf });
      run("INSERT INTO cs_screenings (student_id, scores, flagged, note, by_user, date) VALUES (?,?,?,?,?,?)", [a.id, sc(3, 2, 4, 3, 2, 5), 1, "Exam worry and school stress low.", "Ms. Priya Nair", plus(-20)]);
      run("INSERT INTO cs_screenings (student_id, scores, flagged, note, by_user, date) VALUES (?,?,?,?,?,?)", [b.id, sc(4, 3, 3, 4, 4, 5), 0, "", "Ms. Priya Nair", plus(-18)]);
      run("INSERT INTO cs_screenings (student_id, scores, flagged, note, by_user, date) VALUES (?,?,?,?,?,?)", [f.id, sc(5, 4, 5, 5, 4, 5), 0, "", "Ms. Priya Nair", plus(-18)]);
      const slot = (n, h) => `${plus(n)}T${h}`;
      run("INSERT INTO cs_meetings (student_id, guardian, topic, slots, status, created_at) VALUES (?,?,?,?,?,?)", [a.id, a.g || "Guardian", "Stream choice — science vs design", JSON.stringify([slot(3, "14:30"), slot(4, "16:00"), slot(6, "11:00")]), "pending", days(3)]);
      run("INSERT INTO cs_meetings (student_id, guardian, topic, slots, chosen, status, notes, created_at) VALUES (?,?,?,?,?,?,?,?)", [b.id, b.g || "Guardian", "Positive catch-up after the football resolution", JSON.stringify([slot(-20, "15:30"), slot(-19, "16:30"), slot(-18, "10:00")]), 1, "done", "Parents relieved; agreed to keep encouraging the team sport.", days(25)]);
      run("INSERT INTO cs_alerts (student_id, kind, source, excerpt, created_at) VALUES (?,?,?,?,?)", [d.id, "concern", "chat", "I feel so much pressure about the exams and I can't sleep", days(1)]);
    }
    run("INSERT OR REPLACE INTO settings (key, value) VALUES ('cs_seed_v1', ?)", [new Date().toISOString()]);
  });
}
/* Second demo learner (Grade 10, CBSE) with a completed v2 assessment, so the full report and a
   no-repeat retest can be seen straight away. Runs once, on existing databases too. */
function seed2() {
  if (get("SELECT value FROM settings WHERE key='cs_seed_v2'")) return;
  const g10 = get("SELECT s.id, s.admission_no, s.first_name, s.last_name FROM students s WHERE s.admission_no='SOHS20263272' AND s.status='Active'")
    || get(`SELECT s.id, s.admission_no, s.first_name, s.last_name FROM students s JOIN grades g ON g.id=s.grade_id WHERE g.name='Grade 10' AND s.status='Active'
        AND EXISTS (SELECT 1 FROM marks m WHERE m.student_id=s.id) ORDER BY s.id LIMIT 1`);
  return import("node:crypto").then((c) => {
    const h = c.createHash("sha256").update("demo123").digest("hex");
    if (g10) {
      const em = `${g10.admission_no.toLowerCase()}@student.silveroak.edu.in`;
      if (!get("SELECT id FROM users WHERE lower(email)=?", [em])) run("INSERT INTO users (name, email, password_hash, role, status) VALUES (?,?,?,?, 'Active')", [nameOf(g10), em, h, "Student"]);
      if (!get("SELECT id FROM cs_attempts WHERE student_id=? AND status='completed'", [g10.id])) {
        const st = student(g10.id); st.level = levelOf(st.grade); st.band = K.bandFor(st.level);
        if (st.band) {
          const form = QB.buildForm(st.band, { seen: new Map(), seed: QB.seedFor(st.id, 1) });
          const lean = { R: 4, I: 5, A: 3, S: 2, E: 3, C: 3, O: 4, Cn: 4 };
          let n = 11; const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
          const answers = {}; const seen = {};
          for (const s of form) for (const q of s.questions) {
            const key = `${s.key}.${q.id}`;
            if (q.type === "mcq") { const c = (seen[q.dim] = (seen[q.dim] || 0) + 1); const rate = { num: 0.8, logic: 0.8, space: 0.67, mech: 0.6, verb: 0.6 }[q.dim] || 0.7; answers[key] = c === 1 || (c * 7) % 10 < rate * 10 ? q.answer : (q.answer + 1) % q.options.length; continue; }
            if (q.dim === "_check") { answers[key] = q.expect; continue; }
            let v = s.key === "interests" ? lean[q.dim] : s.key === "subjects" ? ({ maths: 5, physci: 5, comp: 5, bio: 2, arts: 3 }[q.dim] || 3) : s.key === "values" ? ({ discover: 5, money: 4, create: 4, help: 3 }[q.dim] || 3) : 3 + Math.round(rnd());
            if (s.key === "personality") v = { O: 4, C: 4, E: 3, A: 4, S: 3 }[q.dim] + (rnd() < 0.3 ? 1 : 0);
            v = Math.max(1, Math.min(5, v + (rnd() < 0.25 ? -1 : 0)));
            answers[key] = q.rev ? 6 - v : v;
          }
          const result = E.buildReport({ bandKey: st.band, answers, student: st, acad: academicsOf(st.id), form });
          result.attempt = 1;
          const when = new Date(today()); when.setDate(when.getDate() - 12); const ts = when.toISOString().slice(0, 10) + " 11:20:00";
          run("INSERT INTO cs_attempts (student_id, band, grade_level, answers, form, result, status, started_at, completed_at) VALUES (?,?,?,?,?,?, 'completed', ?, ?)",
            [st.id, st.band, st.level, JSON.stringify(answers), JSON.stringify(form), JSON.stringify(result), ts, ts]);
        }
      }
    }
    run("INSERT OR REPLACE INTO settings (key, value) VALUES ('cs_seed_v2', ?)", [new Date().toISOString()]);
  });
}
try { ensure(); Promise.resolve(seed()).then(() => seed2()).catch((e) => console.log("[counsellor] seed:", e.message)); } catch (e) { console.log("[counsellor] storage:", e.message); }

export default r;
