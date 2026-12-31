// Teacher Desk — the teacher's own working day, limited to the classes and subjects they teach.
//
//   Period attendance: a subject teacher marks the class they are teaching in that period and sends
//   it to the class teacher. The class teacher sees every period report for the day, combines them
//   into one day report and submits it to the Principal and the attendance office (optionally
//   writing the daily register when it has not been marked yet).
//   Teaching plan: for each class and subject — what is covered, what is behind, what comes next week.
//   Curriculum edits for the teacher's own subjects, saved layout preferences, all-classes timetable.
//
// Mounted at /api/academics/desk/* (academics module) and GET /api/timetable/all-classes.
import { Router } from "express";
import { db, q, q1, run, requireAuth, audit, logActivity } from "../lib/db.js";
import { LEADERS, isLeader, scopeOf, teachesPair, canSeeSection, isClassTeacher } from "../lib/teacherScope.js";

const r = Router();
const STAFF = [...LEADERS, "Teacher"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PA_STATUS = ["Present", "Absent", "Late", "Leave"];
const ATTENDANCE_OFFICE = ["Principal", "Registrar"];
const J = (s, d) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
const bad = (msg, code = 400) => Object.assign(new Error(msg), { status: code });
const wrap = (fn) => (req, res) => {
  try { const out = fn(req, res); if (out !== undefined) res.json(out); }
  catch (e) { res.status(e.status || 500).json({ ok: false, error: e.status ? e.message : "Something went wrong. Please try again.", code: e.status || 500 }); if (!e.status) console.error("[desk]", e); }
};

function schoolTz() {
  let tz = "Asia/Kolkata";
  try { tz = String(q1("SELECT timezone FROM school_settings LIMIT 1")?.timezone || tz).split(" ")[0]; new Intl.DateTimeFormat("en-GB", { timeZone: tz }); } catch { tz = "Asia/Kolkata"; }
  return tz;
}
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: schoolTz(), year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const nowStr = () => new Intl.DateTimeFormat("sv-SE", { timeZone: schoolTz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date()).replace("T", " ");
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const dayOf = (ymd) => DAYS[new Date(`${ymd}T12:00:00Z`).getUTCDay()];
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const fullName = "st.first_name || ' ' || COALESCE(st.last_name,'')";

let ready = false;
function ensure() {
  if (ready) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS pa_period (
      id INTEGER PRIMARY KEY AUTOINCREMENT, section_id INTEGER NOT NULL, subject_id INTEGER, period INTEGER NOT NULL,
      date TEXT NOT NULL, teacher_id INTEGER, teacher_name TEXT, topic TEXT, status TEXT NOT NULL DEFAULT 'Draft',
      counts_json TEXT, saved_at TEXT, sent_at TEXT, UNIQUE (section_id, date, period));
    CREATE TABLE IF NOT EXISTS pa_mark (
      period_id INTEGER NOT NULL, student_id INTEGER NOT NULL, status TEXT NOT NULL, remark TEXT,
      PRIMARY KEY (period_id, student_id));
    CREATE TABLE IF NOT EXISTS pa_day_report (
      id INTEGER PRIMARY KEY AUTOINCREMENT, section_id INTEGER NOT NULL, date TEXT NOT NULL, class_teacher_id INTEGER,
      class_teacher_name TEXT, summary_json TEXT, note TEXT, register_filled INTEGER DEFAULT 0,
      submitted_at TEXT, notified_json TEXT, UNIQUE (section_id, date));
    CREATE TABLE IF NOT EXISTS td_prefs (user_id INTEGER NOT NULL, key TEXT NOT NULL, value_json TEXT, updated_at TEXT, PRIMARY KEY (user_id, key));
  `);
  ready = true;
}
r.use(["/api/academics/desk", "/api/timetable/all-classes"], requireAuth(), (req, res, next) => {
  if (!STAFF.includes(req.user.role)) return res.status(403).json({ ok: false, error: "The teacher desk is for teaching staff and school leaders.", code: 403 });
  try { ensure(); next(); } catch (e) { next(e); }
});

const sectionInfo = (id) => q1(`SELECT s.id, s.name, s.grade_id, g.name grade, g.order_no, s.class_teacher_id, u.name class_teacher
  FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, Number(id));
const subjectName = (id) => q1("SELECT name FROM subjects WHERE id=?", Number(id))?.name || "Subject";
const roster = (sectionId) => q(`SELECT st.id, st.roll_no, ${fullName} name, st.admission_no, st.gender FROM students st
  WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no, name`, Number(sectionId));
function notify(userId, title, body, payload) {
  run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)", userId, title, body, "attendance", JSON.stringify(payload));
}
const countOf = (marks) => {
  const c = { present: 0, absent: 0, late: 0, leave: 0 };
  for (const m of marks) { const k = String(m.status).toLowerCase(); if (k in c) c[k]++; }
  return c;
};

/* ───────────── scope ───────────── */
r.get("/api/academics/desk/scope", wrap((req) => ({ ok: true, ...scopeOf(req.user), me: { id: req.user.id, name: req.user.name, role: req.user.role } })));

/* ───────────── my day: the periods I teach on a date ───────────── */
r.get("/api/academics/desk/day", wrap((req) => {
  const u = req.user;
  const date = isDate(req.query.date) ? String(req.query.date) : today();
  const teacherId = isLeader(u) && req.query.teacher_id ? Number(req.query.teacher_id) : u.id;
  const day = dayOf(date);
  const slots = q(`SELECT t.id slot_id, t.section_id, t.subject_id, t.period, t.start_time, t.end_time, sub.name subject,
      g.name grade, s.name section, s.class_teacher_id, ct.name class_teacher,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=t.section_id AND st.status='Active') students
    FROM timetable_slots t JOIN sections s ON s.id=t.section_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN subjects sub ON sub.id=t.subject_id LEFT JOIN users ct ON ct.id=s.class_teacher_id
    WHERE t.teacher_id=? AND t.day=? ORDER BY t.period`, teacherId, day);
  const taken = new Map(q("SELECT * FROM pa_period WHERE date=? AND teacher_id=?", date, teacherId).map((p) => [`${p.section_id}:${p.period}`, p]));
  const periods = slots.map((s) => {
    const p = taken.get(`${s.section_id}:${s.period}`);
    return { ...s, label: `${s.grade} ${s.section}`, status: p ? p.status : "Not taken", counts: p ? J(p.counts_json, null) : null, sent_at: p?.sent_at || null, topic: p?.topic || null };
  });
  const ct = q(`SELECT s.id, g.name grade, s.name FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.class_teacher_id=? ORDER BY g.order_no, s.name`, u.id);
  return { ok: true, date, day, periods, class_teacher_of: ct.map((x) => ({ id: x.id, label: `${x.grade} ${x.name}` })), weekend: day === "Sunday" };
}));

/* ───────────── period roster ───────────── */
r.get("/api/academics/desk/period", wrap((req) => {
  const u = req.user;
  const sectionId = Number(req.query.section_id), subjectId = Number(req.query.subject_id), period = Number(req.query.period);
  const date = isDate(req.query.date) ? String(req.query.date) : today();
  if (!sectionId || !subjectId || !period) throw bad("Choose the class, subject and period.");
  if (!teachesPair(u, sectionId, subjectId)) throw bad("You can mark attendance only for the classes and subjects you teach.", 403);
  const sec = sectionInfo(sectionId); if (!sec) throw bad("Class not found.", 404);
  const rec = q1("SELECT * FROM pa_period WHERE section_id=? AND date=? AND period=?", sectionId, date, period);
  const marks = rec ? new Map(q("SELECT student_id, status, remark FROM pa_mark WHERE period_id=?", rec.id).map((m) => [m.student_id, m])) : new Map();
  // the morning register, when the class teacher already marked it, as a hint
  const reg = q1("SELECT id FROM attendance_sessions WHERE section_id=? AND date=? AND COALESCE(period,0)=0", sectionId, date);
  const regMap = reg ? new Map(q("SELECT student_id, status FROM attendance_records WHERE session_id=?", reg.id).map((m) => [m.student_id, m.status])) : new Map();
  const students = roster(sectionId).map((s) => ({ ...s, status: marks.get(s.id)?.status || null, remark: marks.get(s.id)?.remark || null, register: regMap.get(s.id) || null }));
  const slot = q1("SELECT start_time, end_time FROM timetable_slots WHERE section_id=? AND day=? AND period=? LIMIT 1", sectionId, dayOf(date), period);
  return { ok: true, date, day: dayOf(date), period, slot, section: { id: sec.id, label: `${sec.grade} ${sec.name}`, class_teacher: sec.class_teacher },
    subject: { id: subjectId, name: subjectName(subjectId) }, record: rec ? { status: rec.status, topic: rec.topic, sent_at: rec.sent_at, teacher: rec.teacher_name, counts: J(rec.counts_json, null) } : null,
    register_marked: !!reg, students };
}));

r.post("/api/academics/desk/period", wrap((req) => {
  const u = req.user; const b = req.body || {};
  const sectionId = Number(b.section_id), subjectId = Number(b.subject_id), period = Number(b.period);
  const date = isDate(b.date) ? String(b.date) : today();
  if (!sectionId || !subjectId || !period || period < 1 || period > 12) throw bad("Choose the class, subject and period.");
  if (!teachesPair(u, sectionId, subjectId)) throw bad("You can mark attendance only for the classes and subjects you teach.", 403);
  if (date > today()) throw bad("Attendance cannot be marked for a future date.");
  const sec = sectionInfo(sectionId); if (!sec) throw bad("Class not found.", 404);
  const ids = new Set(roster(sectionId).map((s) => s.id));
  const records = (Array.isArray(b.records) ? b.records : []).filter((x) => ids.has(Number(x?.student_id)) && PA_STATUS.includes(x?.status));
  if (!records.length) throw bad("Mark at least one learner.");
  const existing = q1("SELECT * FROM pa_period WHERE section_id=? AND date=? AND period=?", sectionId, date, period);
  if (existing && existing.teacher_id !== u.id && existing.subject_id !== subjectId && !isLeader(u)) throw bad(`Period ${period} for this class was already marked by ${existing.teacher_name}.`, 409);
  const send = !!b.send; const at = nowStr();
  const counts = countOf(records); counts.total = ids.size; counts.unmarked = ids.size - records.length;
  const topic = String(b.topic || "").trim().slice(0, 200) || null;
  let pid;
  db.transaction(() => {
    if (existing) {
      run(`UPDATE pa_period SET subject_id=?, teacher_id=?, teacher_name=?, topic=?, status=?, counts_json=?, saved_at=?, sent_at=COALESCE(?, sent_at) WHERE id=?`,
        subjectId, u.id, u.name, topic, send ? "Sent" : (existing.status === "Sent" ? "Sent" : "Draft"), JSON.stringify(counts), at, send ? at : null, existing.id);
      pid = existing.id; run("DELETE FROM pa_mark WHERE period_id=?", pid);
    } else {
      pid = Number(run(`INSERT INTO pa_period (section_id, subject_id, period, date, teacher_id, teacher_name, topic, status, counts_json, saved_at, sent_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        sectionId, subjectId, period, date, u.id, u.name, topic, send ? "Sent" : "Draft", JSON.stringify(counts), at, send ? at : null).lastInsertRowid);
    }
    const ins = db.prepare("INSERT INTO pa_mark (period_id, student_id, status, remark) VALUES (?,?,?,?)");
    for (const x of records) ins.run(pid, Number(x.student_id), x.status, String(x.remark || "").slice(0, 200) || null);
  })();
  const label = `${sec.grade} ${sec.name}`;
  if (send && sec.class_teacher_id && sec.class_teacher_id !== u.id) {
    notify(sec.class_teacher_id, `Period ${period} attendance — ${label}`,
      `${u.name} sent ${subjectName(subjectId)} (period ${period}) attendance for ${label}, ${date}: ${counts.present} present · ${counts.absent} absent · ${counts.late} late · ${counts.leave} leave.`,
      { module: "academics", view: "period-attendance", params: { tab: "class", section_id: sectionId, date } });
  }
  audit(u, send ? "PERIOD_ATTENDANCE_SENT" : "PERIOD_ATTENDANCE_SAVED", "pa_period", pid, { section: label, period, date, counts });
  return { ok: true, id: pid, status: send ? "Sent" : "Draft", counts, sent_to: send ? (sec.class_teacher || null) : null };
}));

/* ───────────── class teacher: every period report for the day ───────────── */
function dayMatrix(sectionId, date) {
  const sec = sectionInfo(sectionId);
  const plan = q(`SELECT t.period, t.start_time, t.end_time, t.subject_id, sub.name subject, t.teacher_id, u.name teacher
    FROM timetable_slots t LEFT JOIN subjects sub ON sub.id=t.subject_id LEFT JOIN users u ON u.id=t.teacher_id
    WHERE t.section_id=? AND t.day=? ORDER BY t.period`, sectionId, dayOf(date));
  const recs = q("SELECT * FROM pa_period WHERE section_id=? AND date=? ORDER BY period", sectionId, date);
  const periodsSet = new Set([...plan.map((p) => p.period), ...recs.map((p) => p.period)]);
  const periods = [...periodsSet].sort((a, b) => a - b).map((n) => {
    const p = plan.find((x) => x.period === n); const rec = recs.find((x) => x.period === n);
    return { period: n, start_time: p?.start_time || null, end_time: p?.end_time || null, subject: rec ? subjectName(rec.subject_id) : p?.subject || "—", teacher: rec?.teacher_name || p?.teacher || "—",
      status: rec ? rec.status : "Not received", counts: rec ? J(rec.counts_json, null) : null, sent_at: rec?.sent_at || null, topic: rec?.topic || null, id: rec?.id || null };
  });
  const markBy = new Map();
  for (const rec of recs) for (const m of q("SELECT student_id, status, remark FROM pa_mark WHERE period_id=?", rec.id)) {
    const row = markBy.get(m.student_id) || {}; row[rec.period] = m.status; markBy.set(m.student_id, row);
  }
  const reg = q1("SELECT id FROM attendance_sessions WHERE section_id=? AND date=? AND COALESCE(period,0)=0", sectionId, date);
  const regMap = reg ? new Map(q("SELECT student_id, status FROM attendance_records WHERE session_id=?", reg.id).map((m) => [m.student_id, m.status])) : new Map();
  const students = roster(sectionId).map((s) => {
    const by = markBy.get(s.id) || {}; const vals = Object.values(by);
    const absent = vals.filter((v) => v === "Absent").length, late = vals.filter((v) => v === "Late").length, leave = vals.filter((v) => v === "Leave").length;
    const marked = vals.length;
    let day = "Not marked";
    if (marked) {
      if (leave === marked) day = "Leave";
      else if (absent + leave === marked) day = "Absent";
      else if ((absent + leave) * 2 >= marked) day = "Half-day";
      else if (absent + leave > 0) day = "Present (missed periods)";
      else if (late) day = "Late";
      else day = "Present";
    }
    const missed = Object.entries(by).filter(([, v]) => v === "Absent").map(([p]) => Number(p));
    return { ...s, periods: by, day, missed, register: regMap.get(s.id) || null };
  });
  const tally = { present: 0, absent: 0, half_day: 0, late: 0, leave: 0, partial: 0, not_marked: 0 };
  for (const s of students) {
    if (s.day === "Present") tally.present++; else if (s.day === "Absent") tally.absent++; else if (s.day === "Half-day") tally.half_day++;
    else if (s.day === "Late") tally.late++; else if (s.day === "Leave") tally.leave++; else if (s.day.startsWith("Present (")) tally.partial++; else tally.not_marked++;
  }
  const received = periods.filter((p) => p.status === "Sent").length;
  return { section: sec ? { id: sec.id, label: `${sec.grade} ${sec.name}`, class_teacher: sec.class_teacher, class_teacher_id: sec.class_teacher_id } : null,
    date, day: dayOf(date), periods, students, tally, received, expected: periods.length, register_marked: !!reg };
}

r.get("/api/academics/desk/class-day", wrap((req) => {
  const u = req.user;
  const date = isDate(req.query.date) ? String(req.query.date) : today();
  const mine = q(`SELECT s.id, g.name grade, s.name FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.class_teacher_id=? ORDER BY g.order_no, s.name`, u.id);
  let sectionId = Number(req.query.section_id) || mine[0]?.id || 0;
  if (!sectionId) return { ok: true, date, sections: [], data: null, leader: isLeader(u) };
  if (!isLeader(u) && !isClassTeacher(u, sectionId)) throw bad("Only the class teacher sees the combined day report for this class.", 403);
  const m = dayMatrix(sectionId, date);
  const rep = q1("SELECT * FROM pa_day_report WHERE section_id=? AND date=?", sectionId, date);
  return { ok: true, date, leader: isLeader(u), sections: mine.map((x) => ({ id: x.id, label: `${x.grade} ${x.name}` })), data: m,
    report: rep ? { ...rep, summary: J(rep.summary_json, null), notified: J(rep.notified_json, []) } : null };
}));

r.post("/api/academics/desk/class-day/submit", wrap((req) => {
  const u = req.user; const b = req.body || {};
  const sectionId = Number(b.section_id); const date = isDate(b.date) ? String(b.date) : today();
  if (!sectionId) throw bad("Choose the class.");
  if (!isLeader(u) && !isClassTeacher(u, sectionId)) throw bad("Only the class teacher submits the day report for this class.", 403);
  const m = dayMatrix(sectionId, date);
  if (!m.received) throw bad("No period reports have been received for this day yet.");
  const note = String(b.note || "").trim().slice(0, 1000) || null;
  const at = nowStr();
  let filled = 0; let registerNote = null;
  const reg = q1("SELECT id FROM attendance_sessions WHERE section_id=? AND date=? AND COALESCE(period,0)=0", sectionId, date);
  const marked = m.students.filter((s) => s.day !== "Not marked");
  if (b.fill_register && !reg && marked.length < m.students.length) registerNote = `The daily register was not filled: ${m.students.length - marked.length} learner(s) are not marked in any period yet.`;
  if (b.fill_register && reg) registerNote = "The daily register was already marked, so it was left as it is.";
  if (b.fill_register && !reg && marked.length === m.students.length) {
    db.transaction(() => {
      const sid = Number(run("INSERT INTO attendance_sessions (section_id, date, period, marked_by, status, submitted_at) VALUES (?,?,0,?,'SUBMITTED',?)", sectionId, date, u.id, at).lastInsertRowid);
      const ins = db.prepare("INSERT INTO attendance_records (session_id, student_id, status, remark) VALUES (?,?,?,?)");
      for (const s of marked) {
        const st = s.day.startsWith("Present (") ? "Present" : s.day;
        ins.run(sid, s.id, st, s.missed.length ? `Missed period ${s.missed.join(", ")}` : "From period attendance"); filled++;
      }
    })();
  }
  const summary = { tally: m.tally, received: m.received, expected: m.expected,
    periods: m.periods.map((p) => ({ period: p.period, subject: p.subject, teacher: p.teacher, status: p.status, counts: p.counts })),
    absentees: m.students.filter((s) => ["Absent", "Half-day", "Leave"].includes(s.day) || s.missed.length).map((s) => ({ id: s.id, roll_no: s.roll_no, name: s.name, day: s.day, missed: s.missed })) };
  const to = q(`SELECT id, name, role FROM users WHERE role IN (${ATTENDANCE_OFFICE.map(() => "?").join(",")}) AND COALESCE(status,'Active')='Active'`, ...ATTENDANCE_OFFICE);
  run(`INSERT INTO pa_day_report (section_id, date, class_teacher_id, class_teacher_name, summary_json, note, register_filled, submitted_at, notified_json)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(section_id, date) DO UPDATE SET class_teacher_id=excluded.class_teacher_id, class_teacher_name=excluded.class_teacher_name,
    summary_json=excluded.summary_json, note=excluded.note, register_filled=MAX(register_filled, excluded.register_filled), submitted_at=excluded.submitted_at, notified_json=excluded.notified_json`,
    sectionId, date, u.id, u.name, JSON.stringify(summary), note, filled ? 1 : 0, at, JSON.stringify(to));
  const t = m.tally;
  for (const p of to) notify(p.id, `Day attendance report — ${m.section.label} (${date})`,
    `${u.name} submitted the combined attendance for ${m.section.label}: ${t.present} present · ${t.absent} absent · ${t.half_day} half day · ${t.partial} missed some periods · ${t.leave} leave. ${m.received} of ${m.expected} period reports received.`,
    { module: "academics", view: "period-attendance", params: { tab: "office", date } });
  audit(u, "DAY_ATTENDANCE_REPORT", "pa_day_report", sectionId, { date, tally: t, register_filled: filled });
  logActivity(u.name, "submitted the day attendance report", "ACADEMICS", `${m.section.label} · ${date}`);
  return { ok: true, submitted_at: at, notified: to, register_filled: filled, register_already_marked: !!reg, register_note: registerNote };
}));

/* ───────────── principal / attendance office: day reports received ───────────── */
r.get("/api/academics/desk/office", wrap((req) => {
  const u = req.user;
  if (!isLeader(u)) throw bad("Day reports go to the Principal and the attendance office.", 403);
  const date = isDate(req.query.date) ? String(req.query.date) : today();
  const secs = q(`SELECT s.id, g.name grade, s.name, g.order_no, u.name class_teacher,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id ORDER BY g.order_no, s.name`);
  const reps = new Map(q("SELECT * FROM pa_day_report WHERE date=?", date).map((x) => [x.section_id, x]));
  const periodsIn = new Map(q("SELECT section_id, COUNT(*) n FROM pa_period WHERE date=? AND status='Sent' GROUP BY section_id", date).map((x) => [x.section_id, x.n]));
  const rows = secs.map((s) => { const rp = reps.get(s.id); return { id: s.id, label: `${s.grade} ${s.name}`, class_teacher: s.class_teacher, students: s.students,
    periods_received: periodsIn.get(s.id) || 0, submitted: !!rp, submitted_at: rp?.submitted_at || null, by: rp?.class_teacher_name || null, note: rp?.note || null, summary: rp ? J(rp.summary_json, null) : null }; });
  return { ok: true, date, rows, submitted: rows.filter((x) => x.submitted).length, total: rows.length };
}));

/* ───────────── teaching plan: covered, behind, next week ───────────── */
r.get("/api/academics/desk/plan", wrap((req) => {
  const u = req.user;
  const sectionId = Number(req.query.section_id), subjectId = Number(req.query.subject_id);
  if (!sectionId || !subjectId) throw bad("Choose the class and subject.");
  if (!teachesPair(u, sectionId, subjectId)) throw bad("You see the plan only for the classes and subjects you teach.", 403);
  const sec = sectionInfo(sectionId); if (!sec) throw bad("Class not found.", 404);
  const ay = q1("SELECT * FROM academic_years WHERE is_current=1") || { id: 2, name: "" };
  const date = isDate(req.query.date) ? String(req.query.date) : today();
  const topics = q(`SELECT * FROM curriculum_topics WHERE grade_id=? AND subject_id=? AND academic_year_id=? ORDER BY CASE term WHEN 'Term 1' THEN 1 WHEN 'Term 2' THEN 2 ELSE 3 END, order_no, id`, sec.grade_id, subjectId, ay.id);
  const ups = q(`SELECT * FROM coverage_updates WHERE section_id=? AND topic_id IN (SELECT id FROM curriculum_topics WHERE grade_id=? AND subject_id=?) ORDER BY update_date, id`, sectionId, sec.grade_id, subjectId);
  const last = new Map(); const used = new Map(); const lastDate = new Map();
  for (const x of ups) { last.set(x.topic_id, x); used.set(x.topic_id, Math.max(used.get(x.topic_id) || 0, x.periods_used || 0)); lastDate.set(x.topic_id, x.update_date); }
  const weekly = q1("SELECT COUNT(*) n FROM timetable_slots WHERE section_id=? AND subject_id=?", sectionId, subjectId).n;
  const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
  const nextMon = addDays(date, ((8 - wd) % 7) || 7), nextSat = addDays(nextMon, 5);
  const lps = new Map();
  try { for (const p of q("SELECT id, chapter, title, status, periods FROM lp_plans WHERE grade_id=? AND subject_id=? AND owner_id=? ORDER BY id DESC", sec.grade_id, subjectId, u.id)) { const k = String(p.chapter).toLowerCase(); if (!lps.has(k)) lps.set(k, p); } } catch { /* lesson plans not set up */ }
  const list = topics.map((t) => {
    const lu = last.get(t.id); const pu = used.get(t.id) || 0;
    let state = lu?.status === "Completed" ? "Completed" : lu ? "In progress" : "Not started";
    if (state !== "Completed" && t.target_end && t.target_end < date) state = "Behind";
    const lp = lps.get(String(t.chapter).toLowerCase()) || lps.get(String(t.title).toLowerCase()) || null;
    return { id: t.id, term: t.term, chapter: t.chapter, title: t.title, planned_periods: t.planned_periods, periods_used: pu, target_start: t.target_start, target_end: t.target_end,
      state, last_status: lu?.status || null, last_update: lastDate.get(t.id) || null, remarks: lu?.remarks || null, required: !!t.required, lesson_plan: lp ? { id: lp.id, title: lp.title, status: lp.status } : null };
  });
  // next week: topics scheduled in that window first, then the earliest unfinished topics (catch-up), within the weekly periods.
  const budget = weekly || 0; let left = budget; const next = [];
  const open = list.filter((t) => t.state !== "Completed");
  const scheduled = open.filter((t) => t.target_start && t.target_start <= nextSat && (!t.target_end || t.target_end >= nextMon));
  for (const t of [...scheduled.map((t) => ({ t, why: "Scheduled" })), ...open.filter((t) => !scheduled.includes(t)).map((t) => ({ t, why: t.state === "Behind" ? "Catch-up" : "Next in order" }))]) {
    if (left <= 0) break;
    const need = Math.max(1, t.t.planned_periods - t.t.periods_used); const give = Math.min(need, left);
    next.push({ ...t.t, reason: t.why, periods_next_week: give }); left -= give;
  }
  const plannedTotal = list.reduce((a, t) => a + t.planned_periods, 0);
  const usedTotal = list.reduce((a, t) => a + Math.min(t.periods_used, t.planned_periods), 0);
  const dueNow = list.filter((t) => t.target_end && t.target_end < date).reduce((a, t) => a + t.planned_periods, 0);
  const remainingPeriods = list.filter((t) => t.state !== "Completed").reduce((a, t) => a + Math.max(0, t.planned_periods - t.periods_used), 0);
  return { ok: true, date, academic_year: ay.name, section: { id: sec.id, label: `${sec.grade} ${sec.name}`, grade_id: sec.grade_id }, subject: { id: subjectId, name: subjectName(subjectId) },
    weekly_periods: weekly, next_week: { from: nextMon, to: nextSat, topics: next, periods: budget - left },
    totals: { topics: list.length, completed: list.filter((t) => t.state === "Completed").length, in_progress: list.filter((t) => t.state === "In progress").length,
      behind: list.filter((t) => t.state === "Behind").length, not_started: list.filter((t) => t.state === "Not started").length,
      planned_periods: plannedTotal, periods_used: usedTotal, coverage_pct: plannedTotal ? Math.round((usedTotal / plannedTotal) * 100) : 0,
      expected_pct: plannedTotal ? Math.round((dueNow / plannedTotal) * 100) : 0, weeks_to_finish: weekly ? Math.ceil(remainingPeriods / weekly) : null },
    topics: list, can_edit: true };
}));

r.post("/api/academics/desk/plan/progress", wrap((req) => {
  const u = req.user; const b = req.body || {};
  const topic = q1("SELECT * FROM curriculum_topics WHERE id=?", Number(b.topic_id)); if (!topic) throw bad("Topic not found.", 404);
  const sec = sectionInfo(b.section_id); if (!sec || sec.grade_id !== topic.grade_id) throw bad("That class does not study this topic.");
  if (!teachesPair(u, sec.id, topic.subject_id)) throw bad("You can update only the topics you teach.", 403);
  const status = ["In Progress", "Completed", "Planned", "At Risk", "Delayed"].includes(b.status) ? b.status : "In Progress";
  const p = Math.max(0, Math.min(99, parseInt(b.periods_used, 10) || 0));
  run("INSERT INTO coverage_updates (topic_id, section_id, teacher_id, status, periods_used, remarks, update_date) VALUES (?,?,?,?,?,?,?)",
    topic.id, sec.id, u.id, status, p, String(b.remarks || "").slice(0, 500) || null, today());
  audit(u, "COVERAGE_UPDATE", "curriculum_topic", topic.id, { section_id: sec.id, status, periods_used: p });
  return { ok: true };
}));

/* ───────────── curriculum edits for the teacher's own subjects ───────────── */
function canEditCurriculum(u, gradeId, subjectId) {
  if (isLeader(u)) return true;
  return q("SELECT s.id FROM sections s WHERE s.grade_id=?", Number(gradeId)).some((s) => teachesPair(u, s.id, subjectId));
}
r.patch("/api/academics/desk/topics/:id", wrap((req) => {
  const u = req.user; const b = req.body || {};
  const t = q1("SELECT * FROM curriculum_topics WHERE id=?", Number(req.params.id)); if (!t) throw bad("Topic not found.", 404);
  if (!canEditCurriculum(u, t.grade_id, t.subject_id)) throw bad("You can edit the syllabus only for the subjects you teach.", 403);
  const title = b.title !== undefined ? String(b.title).trim().slice(0, 200) : t.title; if (!title) throw bad("The topic needs a title.");
  const chapter = b.chapter !== undefined ? String(b.chapter).trim().slice(0, 200) || t.chapter : t.chapter;
  const pp = b.planned_periods !== undefined ? Math.max(1, Math.min(60, parseInt(b.planned_periods, 10) || t.planned_periods)) : t.planned_periods;
  const ts = b.target_start !== undefined ? (isDate(b.target_start) ? b.target_start : null) : t.target_start;
  const te = b.target_end !== undefined ? (isDate(b.target_end) ? b.target_end : null) : t.target_end;
  if (ts && te && te < ts) throw bad("The end date is before the start date.");
  run("UPDATE curriculum_topics SET title=?, chapter=?, planned_periods=?, target_start=?, target_end=? WHERE id=?", title, chapter, pp, ts, te, t.id);
  audit(u, "CURRICULUM_TOPIC_EDIT", "curriculum_topic", t.id, { title, chapter, planned_periods: pp, target_start: ts, target_end: te });
  return { ok: true };
}));
r.post("/api/academics/desk/topics", wrap((req) => {
  const u = req.user; const b = req.body || {};
  const gradeId = Number(b.grade_id), subjectId = Number(b.subject_id);
  if (!gradeId || !subjectId) throw bad("Choose the grade and subject.");
  if (!canEditCurriculum(u, gradeId, subjectId)) throw bad("You can add topics only for the subjects you teach.", 403);
  const title = String(b.title || "").trim().slice(0, 200), chapter = String(b.chapter || "").trim().slice(0, 200) || title;
  if (title.length < 2) throw bad("Give the topic a title.");
  const ay = q1("SELECT id FROM academic_years WHERE is_current=1")?.id || 2;
  const term = ["Term 1", "Term 2", "Final"].includes(b.term) ? b.term : "Term 1";
  const order = (q1("SELECT MAX(order_no) m FROM curriculum_topics WHERE grade_id=? AND subject_id=? AND term=?", gradeId, subjectId, term)?.m || 0) + 1;
  const id = Number(run(`INSERT INTO curriculum_topics (grade_id, subject_id, academic_year_id, term, chapter, title, planned_periods, target_start, target_end, order_no, required) VALUES (?,?,?,?,?,?,?,?,?,?,1)`,
    gradeId, subjectId, ay, term, chapter, title, Math.max(1, Math.min(60, parseInt(b.planned_periods, 10) || 4)), isDate(b.target_start) ? b.target_start : null, isDate(b.target_end) ? b.target_end : null, order).lastInsertRowid);
  audit(u, "CURRICULUM_TOPIC_ADD", "curriculum_topic", id, { grade_id: gradeId, subject_id: subjectId, title });
  return { ok: true, id };
}));

/* ───────────── saved preferences (marks-entry layout etc.) ───────────── */
const PREF_KEY = /^[a-z0-9:_-]{2,60}$/;
r.get("/api/academics/desk/prefs/:key", wrap((req) => {
  if (!PREF_KEY.test(req.params.key)) throw bad("Unknown setting.");
  const row = q1("SELECT value_json, updated_at FROM td_prefs WHERE user_id=? AND key=?", req.user.id, req.params.key);
  return { ok: true, value: row ? J(row.value_json, null) : null, updated_at: row?.updated_at || null };
}));
r.put("/api/academics/desk/prefs/:key", wrap((req) => {
  if (!PREF_KEY.test(req.params.key)) throw bad("Unknown setting.");
  const s = JSON.stringify(req.body?.value ?? null); if (s.length > 200000) throw bad("That setting is too large.");
  run("INSERT INTO td_prefs (user_id, key, value_json, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id, key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at", req.user.id, req.params.key, s, nowStr());
  return { ok: true };
}));

/* ───────────── all-classes timetable overview ───────────── */
r.get("/api/timetable/all-classes", wrap((req) => {
  const gradeId = Number(req.query.grade_id) || null;
  const secs = q(`SELECT s.id, s.name, s.grade_id, g.name grade, g.order_no, u.name class_teacher FROM sections s JOIN grades g ON g.id=s.grade_id
    LEFT JOIN users u ON u.id=s.class_teacher_id ${gradeId ? "WHERE s.grade_id=?" : ""} ORDER BY g.order_no, s.name`, ...(gradeId ? [gradeId] : []));
  const ids = secs.map((s) => s.id);
  const slots = ids.length ? q(`SELECT t.section_id, t.day, t.period, t.start_time, t.end_time, t.subject_id, sub.name subject, sub.code, t.teacher_id, u.name teacher
    FROM timetable_slots t LEFT JOIN subjects sub ON sub.id=t.subject_id LEFT JOIN users u ON u.id=t.teacher_id
    WHERE t.section_id IN (${ids.map(() => "?").join(",")})`, ...ids) : [];
  const periods = q("SELECT period, MIN(start_time) start_time, MAX(end_time) end_time FROM timetable_slots GROUP BY period ORDER BY period");
  const days = DAYS.slice(1).filter((d) => slots.some((s) => s.day === d));
  const bySec = new Map(ids.map((id) => [id, []])); for (const s of slots) bySec.get(s.section_id)?.push(s);
  // clashes: one teacher in two classes at the same day+period
  const seen = new Map(); const clashes = [];
  for (const s of slots) { if (!s.teacher_id) continue; const k = `${s.teacher_id}|${s.day}|${s.period}`; if (seen.has(k) && seen.get(k) !== s.section_id) clashes.push({ teacher: s.teacher, day: s.day, period: s.period }); else seen.set(k, s.section_id); }
  const grades = q("SELECT id, name FROM grades ORDER BY order_no");
  return { ok: true, grades, days: days.length ? days : DAYS.slice(1, 6), periods, clashes,
    sections: secs.map((s) => ({ id: s.id, label: `${s.grade} ${s.name}`, grade_id: s.grade_id, class_teacher: s.class_teacher,
      slots: bySec.get(s.id).map(({ section_id, ...x }) => x), filled: bySec.get(s.id).length })) };
}));

/* ───────────── marks sheet reading (server vision, when the school has configured it) ───────────── */
// The browser reads sheets on the device (Tesseract) by default. When a vision model is configured
// on the server, it is offered as "Read with the school's AI reader", which copes better with
// handwriting. Either way the teacher reviews every value before it goes into the sheet.
let visionClient = null; let visionChecked = 0;
async function vision() {
  if (visionClient || Date.now() - visionChecked < 10 * 60_000) return visionClient;
  visionChecked = Date.now();
  try { const m = await import("z-ai-web-dev-sdk"); visionClient = await m.default.create(); } catch { visionClient = null; }
  return visionClient;
}
r.get("/api/academics/desk/ocr-status", async (req, res) => { const c = await vision(); res.json({ ok: true, server: !!c }); });
r.post("/api/academics/desk/ocr-marks", async (req, res) => {
  try {
    const b = req.body || {};
    const images = (Array.isArray(b.images) ? b.images : []).filter((x) => /^data:image\/(jpe?g|png|webp);base64,/i.test(String(x))).slice(0, 6);
    if (!images.length) return res.status(400).json({ ok: false, error: "Add at least one photo of the marks sheet." });
    if (images.reduce((a, x) => a + x.length, 0) > 18_000_000) return res.status(400).json({ ok: false, error: "The photos are too large. Use fewer pages." });
    const c = await vision(); if (!c) return res.json({ ok: true, server: false });
    const cols = (Array.isArray(b.columns) ? b.columns : []).map((x) => `${String(x.label).slice(0, 40)} (max ${Number(x.max) || "?"})`).slice(0, 20);
    const prompt = `You are reading a photographed school marks sheet. Columns to read, in order: ${cols.join("; ") || "marks"}.
For every learner row return the roll number, admission number and name exactly as written, and each mark as written.
Write ABS for absent and EX for exempt. Use null for any value you cannot read clearly — never guess.
Reply with STRICT JSON only: {"rows":[{"roll":"","admission_no":"","name":"","values":[...],"confidence":0-100}],"warnings":[]}`;
    const run1 = c.chat.completions.createVision({ messages: [{ role: "user", content: [{ type: "text", text: prompt }, ...images.map((u) => ({ type: "image_url", image_url: { url: u } }))] }], thinking: { type: "disabled" } });
    const resp = await Promise.race([run1, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 60_000))]);
    let out = String(resp?.choices?.[0]?.message?.content || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
    const i = out.indexOf("{"), j = out.lastIndexOf("}");
    const parsed = J(i >= 0 ? out.slice(i, j + 1) : "", null);
    if (!parsed || !Array.isArray(parsed.rows)) return res.json({ ok: true, server: true, rows: [], warnings: ["The AI reader could not read a table from these photos."] });
    audit(req.user, "OCR_MARKS_SERVER", "rw_sheet", Number(b.sheet_id) || null, { pages: images.length, rows: parsed.rows.length });
    res.json({ ok: true, server: true, rows: parsed.rows.slice(0, 200), warnings: (parsed.warnings || []).slice(0, 20) });
  } catch (e) {
    res.json({ ok: true, server: true, rows: [], warnings: [e.message === "timeout" ? "The AI reader took too long. Try fewer pages, or read on this device." : "The AI reader is unavailable right now. Read on this device instead."] });
  }
});

export default r;
