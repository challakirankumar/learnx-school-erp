// Class Attendance — daily registers by section (students) and by department/subject/role (staff).
// Mark → save live register → rich class report (print/PDF) → submit to HOD/Principal with
// automatic parent alerts for absentees (previewable) / staff register → HR team.
// AI Attendance Intelligence: pattern radar, risk scoring, attendance weather, streaks, CBSE line.
import { Router } from "express";
import crypto from "node:crypto";
import { all, get, run, ok, fail, requireAuth, audit, logActivity } from "../lib/db.js";
import { dispatchAlert, gatewayConfig } from "../lib/alertDispatch.js";
import { isLeader, canSeeSection } from "../lib/teacherScope.js";
import { clerkKeys, clerkSessionFromRequest, sessionMatchesGuardian } from "../lib/clerkVerify.js";

const r = Router();

/* Secure parent links: every outbound alert (SMS/email) carries a unique
   48-char capability token; the /alerts/<token> page is protected by Clerk
   (https://clerk.com/) once keys are provisioned. Idempotent migration. */
function ensureViewColumns() {
  const cols = [
    "ALTER TABLE attendance_parent_messages ADD COLUMN view_token TEXT",
    "ALTER TABLE attendance_parent_messages ADD COLUMN viewed_at TEXT",
    "ALTER TABLE attendance_parent_messages ADD COLUMN view_count INTEGER DEFAULT 0",
    "ALTER TABLE attendance_parent_messages ADD COLUMN last_view_at TEXT",
  ];
  for (const sql of cols) { try { run(sql); } catch { /* column exists */ } }
  try { run(`CREATE INDEX IF NOT EXISTS idx_apm_view_token ON attendance_parent_messages(view_token)`); } catch { }
}
ensureViewColumns();

/* Public base URL for links inside outbound SMS/email: explicit env override,
   else the origin the request came through (works through the Caddy gateway). */
function publicBaseUrl(req) {
  const fromEnv = (process.env.PUBLIC_APP_URL || "").trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000";
  return `${proto}://${host}`;
}
const mintToken = () => crypto.randomBytes(24).toString("hex");

/* ---------------- constants & helpers ---------------- */
const STUDENT_STATUSES = ["Present", "Absent", "Half-day", "Late", "Leave"]; // stored forms (match existing data)
const STAFF_STATUSES = ["Present", "Absent", "Half Day", "Late", "Leave"];   // staff data convention
const WEIGHT = { present: 1, late: 1, half_day: 0.5, absent: 0, leave: 0 };  // day-weight for the rate
const SHORT = { present: "P", absent: "A", half_day: "HD", late: "L", leave: "LV" };
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const normKey = (s) => {
  const k = (s || "").trim().toLowerCase().replace(/[\s]+/g, "-");
  if (k === "half-day" || k === "half-day." || k === "half day") return "half_day";
  if (k === "present" || k === "absent" || k === "late" || k === "leave") return k;
  return null;
};
const storeForm = (key, staff = false) =>
  key === "half_day" ? (staff ? "Half Day" : "Half-day") : key.charAt(0).toUpperCase() + key.slice(1);
const rateOf = (c, days) => (days ? Math.round((c / days) * 1000) / 10 : null);
const effDays = (c) => c.present + c.late + c.half_day * 0.5;
const todayStr = () => new Date().toISOString().slice(0, 10);
const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const weekdayOf = (d) => WEEKDAYS[new Date(d + "T00:00:00").getDay()];

function ay() {
  return get("SELECT id, name, start_date, end_date FROM academic_years WHERE is_current=1")
    || { id: 2, name: "2026-27", start_date: "2026-06-01", end_date: "2027-03-31" };
}
function schoolInfo() {
  return get(`SELECT school_name, principal_name, official_phone, official_email, campus_address, city, primary_board
    FROM school_settings WHERE school_id=1`)
    || { school_name: "Silver Oak High School", principal_name: "Dr. Anjali Menon", official_phone: "+91 80 4123 5600", official_email: "office@silveroakhigh.edu.in", campus_address: "12 Silver Oak Avenue, Indiranagar", city: "Bengaluru", primary_board: "CBSE" };
}

/* Day-level attendance for given sections, [from,to]: last session per (student,date) wins.
   Returns Map<studentId, Array<{date, key}>> sorted by date. */
function dayLevel(sectionIds, fromD, toD) {
  const out = new Map();
  if (!sectionIds.length) return out;
  const rows = all(`SELECT ar.student_id sid, ss.date d, ar.status s
    FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
    WHERE ss.section_id IN (${sectionIds.map(() => "?").join(",")}) AND ss.date BETWEEN ? AND ?
    ORDER BY ss.date, ss.submitted_at, ss.id`, [...sectionIds, fromD, toD]);
  const perKey = new Map(); // sid|date -> key (later rows overwrite — order guarantees last session wins)
  for (const x of rows) {
    const k = normKey(x.s);
    if (k) perKey.set(`${x.sid}|${x.d}`, k);
  }
  for (const [kk, k] of perKey) {
    const [sid, d] = kk.split("|");
    if (!out.has(Number(sid))) out.set(Number(sid), []);
    out.get(Number(sid)).push({ date: d, key: k });
  }
  for (const arr of out.values()) arr.sort((a, b) => (a.date < b.date ? -1 : 1));
  return out;
}

/* Per-student stats from a day-level array. */
function statsOf(days) {
  const c = { present: 0, absent: 0, half_day: 0, late: 0, leave: 0 };
  for (const d of days) c[d.key] += 1;
  const total = days.length;
  const rate = rateOf(effDays(c), total);
  // streaks (present = present/late counted present)
  let cur = 0, longest = 0, run = 0;
  for (const d of days) {
    if (d.key === "present" || d.key === "late") { run += 1; longest = Math.max(longest, run); }
    else run = 0;
  }
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].key === "present" || days[i].key === "late") cur += 1; else break;
  }
  return { days: total, ...c, rate, current_streak: cur, longest_streak: longest };
}

/* Risk band (CBSE-style: 75% board eligibility line). */
function riskOf(rate, days) {
  if (rate === null || days < 5) return { level: "new", label: "New", tone: "slate" };
  if (rate < 75) return { level: "critical", label: "Critical — below CBSE 75% line", tone: "red" };
  if (rate < 85) return { level: "at_risk", label: "At risk", tone: "orange" };
  if (rate < 90) return { level: "watch", label: "Watch", tone: "amber" };
  if (rate < 95) return { level: "good", label: "Good", tone: "lime" };
  return { level: "on_track", label: "On track", tone: "emerald" };
}

/* AI pattern radar for one student: weekday clustering, trajectories, runs. */
function patternOf(days) {
  if (days.length < 8) return [];
  const findings = [];
  const byWd = {}; // weekday -> {sessions, misses}
  for (const d of days) {
    const wd = weekdayOf(d.date);
    if (!byWd[wd]) byWd[wd] = { sessions: 0, misses: 0 };
    byWd[wd].sessions += 1;
    if (d.key === "absent" || d.key === "half_day") byWd[wd].misses += 1;
  }
  const wds = Object.entries(byWd).filter(([, v]) => v.sessions >= 4);
  const avgMiss = wds.length ? wds.reduce((s, [, v]) => s + v.misses, 0) / wds.length : 0;
  for (const [wd, v] of wds) {
    if (v.misses >= 3 && v.misses >= Math.max(2, avgMiss * 2.2)) {
      findings.push({ kind: "weekday", icon: "calendar", text: `Tends to miss ${wd}s — ${v.misses} of ${v.sessions} ${wd}s missed` });
    }
  }
  // trajectory: last 10 vs previous 10
  const seg = (arr) => {
    const c = { p: 0, t: 0 };
    for (const d of arr) { c.t += 1; c.p += WEIGHT[d.key]; }
    return c.t ? Math.round((c.p / c.t) * 1000) / 10 : null;
  };
  const recent = seg(days.slice(-10)), prev = seg(days.slice(-20, -10));
  if (recent !== null && prev !== null) {
    if (recent - prev <= -8) findings.push({ kind: "trend", icon: "trend", text: `Slipping — last 10 days ${recent}% vs ${prev}% before` });
    else if (recent - prev >= 8) findings.push({ kind: "trend", icon: "trend", text: `Improving — last 10 days ${recent}% vs ${prev}% before` });
  }
  // consecutive absence run
  let run = 0, maxRun = 0;
  for (const d of days) { if (d.key === "absent") { run += 1; maxRun = Math.max(maxRun, run); } else run = 0; }
  if (maxRun >= 3) findings.push({ kind: "run", icon: "repeat", text: `${maxRun} consecutive absent days on record` });
  return findings.slice(0, 3);
}

/* Attendance weather for a set of day-marks on one date (or a rate number). */
function weatherOf(rate) {
  if (rate === null || rate === undefined) return { icon: "—", label: "No register", tone: "slate" };
  if (rate >= 97) return { icon: "☀", label: "Sunny", tone: "emerald" };
  if (rate >= 93) return { icon: "🌤", label: "Mostly sunny", tone: "lime" };
  if (rate >= 88) return { icon: "⛅", label: "Partly cloudy", tone: "amber" };
  if (rate >= 80) return { icon: "🌧", label: "Rainy", tone: "orange" };
  return { icon: "⛈", label: "Stormy", tone: "red" };
}

/* ---------------- STUDENT: context ---------------- */
r.get("/context", requireAuth(), (req, res) => {
  const date = String(req.query.date || todayStr());
  const year = ay();
  const grades = all(`SELECT g.id, g.name, g.order_no FROM grades g ORDER BY g.order_no`);
  const sections = all(`SELECT s.id, s.name, s.grade_id, u.name class_teacher,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students
    FROM sections s LEFT JOIN users u ON u.id=s.class_teacher_id ORDER BY s.grade_id, s.name`)
    // a teacher sees only the classes they lead or teach; leaders and the office see every class
    .filter((s) => isLeader(req.user) || ["Accounts", "HR Manager"].includes(req.user.role) ? true : canSeeSection(req.user, s.id));
  const todaySessions = all(`SELECT ss.section_id, ss.status, ss.marked_by, ss.submitted_at, u.name marked_by_name
    FROM attendance_sessions ss LEFT JOIN users u ON u.id=ss.marked_by WHERE ss.date=?`, [date]);
  const lastMarked = all(`SELECT section_id, MAX(date) d FROM attendance_sessions GROUP BY section_id`);
  const approvers = all(`SELECT id, name, role FROM users WHERE role IN ('HOD','Principal') AND status='Active' ORDER BY role, name`);
  const recent = all(`SELECT cs.id, cs.register_date, cs.section_id, cs.submitted_at, cs.submitted_by_name, cs.parent_messages, cs.corrected,
      s.name section, g.name grade, g.order_no FROM class_attendance_submissions cs
    JOIN sections s ON s.id=cs.section_id JOIN grades g ON g.id=s.grade_id
    ORDER BY cs.id DESC LIMIT 12`);
  const visible = new Set(sections.map((s) => s.id));
  const submittedSections = new Set(todaySessions.map((t) => t.section_id).filter((id) => visible.has(id)));
  const staffMarked = get(`SELECT COUNT(DISTINCT employee_id) c FROM staff_attendance WHERE date=?`, [date]).c;
  res.json(ok({
    date, academic_year: year, school: schoolInfo(),
    grades: grades.map((g) => ({ ...g, sections: sections.filter((s) => s.grade_id === g.id) })).filter((g) => g.sections.length),
    sections, today_sessions: todaySessions, last_marked: lastMarked, approvers, recent_submissions: recent,
    kpis: {
      sections_total: sections.length,
      sections_submitted: submittedSections.size,
      sections_pending: sections.length - submittedSections.size,
      students: get(`SELECT COUNT(*) c FROM students WHERE status='Active'`).c,
      staff_marked_today: staffMarked,
      staff_total: get(`SELECT COUNT(*) c FROM users u JOIN employee_profiles p ON p.user_id=u.id WHERE u.status='Active' AND p.status='Active'`).c,
    },
  }));
});

/* ---------------- STUDENT: roster (marking surface) ---------------- */
r.get("/roster", requireAuth(), (req, res) => {
  const sectionId = Number(req.query.section_id || 0);
  const date = String(req.query.date || todayStr());
  if (!sectionId) return res.status(400).json(fail("section_id is required"));
  const section = get(`SELECT s.id, s.name, g.id grade_id, g.name grade, g.order_no, u.name class_teacher, u.id class_teacher_id
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, [sectionId]);
  if (!section) return res.status(404).json(fail("Section not found", 404));
  const students = all(`SELECT st.id, st.roll_no, st.first_name || ' ' || st.last_name name, st.admission_no, st.gender,
      gr.full_name guardian_name, gr.phone guardian_phone
    FROM students st LEFT JOIN guardians gr ON gr.id=st.guardian_id
    WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no`, [sectionId]);
  const session = get(`SELECT ss.*, u.name marked_by_name FROM attendance_sessions ss
    LEFT JOIN users u ON u.id=ss.marked_by WHERE ss.section_id=? AND ss.date=?`, [sectionId, date]);
  const marks = new Map();
  if (session) {
    for (const rec of all(`SELECT student_id, status, remark FROM attendance_records WHERE session_id=?`, [session.id])) {
      marks.set(rec.student_id, { status: rec.status, key: normKey(rec.status), remark: rec.remark });
    }
  }
  const submission = session ? get(`SELECT * FROM class_attendance_submissions WHERE session_id=? ORDER BY id DESC LIMIT 1`, [session.id]) : null;
  // till-date (academic year) day-level stats + AI radar
  const year = ay();
  const fromD = year.start_date > "2026-09-01" ? year.start_date : "2026-09-01"; // AY start, but data begins Sep for older cohorts
  const dl = dayLevel([sectionId], year.start_date, date < year.start_date ? year.start_date : date);
  const roster = students.map((st) => {
    const days = dl.get(st.id) || [];
    const stats = statsOf(days);
    return {
      ...st,
      mark: marks.get(st.id) || null,
      stats,
      risk: riskOf(stats.rate, stats.days),
      patterns: patternOf(days),
      last5: days.slice(-5).map((d) => SHORT[d.key]),
    };
  });
  // class-level: avg rate, weather strip (last 5 school days incl. selected date if marked), weakest weekday
  const classRates = roster.filter((x) => x.stats.rate !== null).map((x) => x.stats.rate);
  const classAvg = classRates.length ? Math.round((classRates.reduce((a, b) => a + b, 0) / classRates.length) * 10) / 10 : null;
  const stripDays = all(`SELECT DISTINCT ss.date d FROM attendance_sessions ss WHERE ss.section_id=? AND ss.date<=? ORDER BY ss.date DESC LIMIT 5`, [sectionId, date]).map((x) => x.d).reverse();
  const dlStrip = dayLevel([sectionId], stripDays[0] || date, date);
  const strip = stripDays.map((d) => {
    let p = 0, t = 0;
    for (const arr of dlStrip.values()) {
      const day = arr.find((x) => x.date === d);
      if (day) { t += 1; p += WEIGHT[day.key]; }
    }
    const rate = t ? Math.round((p / t) * 1000) / 10 : null;
    return { date: d, rate, weather: weatherOf(rate) };
  });
  // weakest weekday (from AY days)
  const wdAgg = {};
  for (const arr of dl.values()) for (const d of arr) {
    const wd = weekdayOf(d.date);
    if (!wdAgg[wd]) wdAgg[wd] = { p: 0, t: 0 };
    wdAgg[wd].t += 1; wdAgg[wd].p += WEIGHT[d.key];
  }
  const wdRates = Object.entries(wdAgg).filter(([, v]) => v.t >= 30).map(([wd, v]) => ({ weekday: wd, rate: Math.round((v.p / v.t) * 1000) / 10 }));
  const weakest = wdRates.length ? wdRates.reduce((a, b) => (a.rate <= b.rate ? a : b)) : null;
  const riskDist = { on_track: 0, good: 0, watch: 0, at_risk: 0, critical: 0, new: 0 };
  for (const x of roster) riskDist[x.risk.level] += 1;
  const topStreaks = [...roster].filter((x) => x.stats.current_streak >= 5).sort((a, b) => b.stats.current_streak - a.stats.current_streak).slice(0, 5)
    .map((x) => ({ id: x.id, name: x.name, roll_no: x.roll_no, streak: x.stats.current_streak, rate: x.stats.rate }));
  res.json(ok({
    section, date, weekday: weekdayOf(date), session: session || null, submission: submission || null,
    roster, class_stats: {
      avg_rate: classAvg, weather_strip: strip, weakest_weekday: weakest, risk_distribution: riskDist,
      top_streaks: topStreaks, students: students.length,
      radar_findings: roster.filter((x) => x.patterns.length).slice(0, 8)
        .map((x) => ({ id: x.id, name: x.name, roll_no: x.roll_no, patterns: x.patterns, rate: x.stats.rate })),
    },
    school: schoolInfo(), academic_year: year,
  }));
});

/* ---------------- STUDENT: save / submit ---------------- */
function upsertRegister(sectionId, date, records, status, user) {
  const valid = (records || []).filter((x) => x && x.student_id && normKey(x.status));
  const counts = { present: 0, absent: 0, half_day: 0, late: 0, leave: 0, not_marked: 0 };
  for (const x of valid) counts[normKey(x.status)] += 1;
  const roster = all(`SELECT id FROM students WHERE section_id=? AND status='Active'`, [sectionId]).map((x) => x.id);
  counts.not_marked = Math.max(0, roster.length - valid.length);
  let session = get(`SELECT id FROM attendance_sessions WHERE section_id=? AND date=?`, [sectionId, date]);
  const now = nowStr();
  if (session) {
    run(`UPDATE attendance_sessions SET marked_by=?, submitted_at=?, status=? WHERE id=?`, [user.id, now, status, session.id]);
    run(`DELETE FROM attendance_records WHERE session_id=?`, [session.id]);
  } else {
    const info = run(`INSERT INTO attendance_sessions (section_id, date, period, marked_by, status, submitted_at) VALUES(?,?,0,?,?,?)`,
      [sectionId, date, user.id, status, now]);
    session = { id: Number(info.lastInsertRowid) };
  }
  for (const x of valid) {
    run(`INSERT INTO attendance_records (session_id, student_id, status, remark) VALUES(?,?,?,?)`,
      [session.id, x.student_id, storeForm(normKey(x.status)), x.remark || null]);
  }
  return { session_id: session.id, counts, roster_size: roster.length };
}

r.post("/save", requireAuth(["Teacher", "HOD", "School Admin", "Principal", "Registrar"]), (req, res) => {
  const { section_id, date, records } = req.body || {};
  if (!section_id || !date || !Array.isArray(records)) return res.status(400).json(fail("section_id, date and records[] are required"));
  if (!isLeader(req.user) && !canSeeSection(req.user, Number(section_id))) return res.status(403).json(fail("You can mark the register only for the classes you lead or teach.", 403));
  const out = upsertRegister(Number(section_id), String(date), records, "DRAFT", req.user);
  res.json(ok({ ...out, status: "DRAFT" }));
});

/* Default parent message for an absentee (rich: identity + absent detail + attendance till date).
   `link` — the Clerk-protected secure URL appended to every SMS/email copy so the
   guardian can view the full record & printable report without an ERP login. */
function buildParentMessage({ student, section, date, marker, time, stats, classAvg, year, school, last5, teacher, kindLabel, link }) {
  const rate = stats.rate === null ? "—" : stats.rate + "%";
  const line = stats.rate !== null && stats.rate < 75
    ? `• CBSE board eligibility line: 75% — your ward is currently BELOW the line (${stats.rate}%). Please treat this with urgency.`
    : `• CBSE board eligibility line: 75% — your ward is above the line.`;
  return `Dear ${student.guardian_name || "Parent/Guardian"},

ABSENCE ALERT — ${school.school_name}

Your ward ${student.name} (${section.grade} · Section ${section.name}, Admission No. ${student.admission_no}) was marked ${kindLabel || "ABSENT"} on ${date} (${weekdayOf(date)}) in the daily class register submitted by ${marker} at ${time}.

ATTENDANCE RECORD TILL DATE (session ${year.name}):
• Working days recorded: ${stats.days}
• Present: ${stats.present} · Absent: ${stats.absent} · Half Day: ${stats.half_day} · Late: ${stats.late} · Leave: ${stats.leave}
• Attendance rate: ${rate} (class average ${classAvg === null ? "—" : classAvg + "%"})
${line}
• Last 5 school days: ${(last5 && last5.length ? last5.join(" ") : "—")}

If this absence was not intimated to the school, please contact the class teacher ${teacher || "the school office"} or the school office at ${school.official_phone} / ${school.official_email}. If leave was pre-approved, kindly ignore this message.
${link ? `\nVIEW FULL RECORD (secure sign-in): ${link}\nOpen the link to see the complete attendance record of your ward and the printable report. The link is personal — sign-in is verified by Clerk.` : ""}
— ${school.school_name}, ${school.city} · Automated attendance alert (do not reply)`;
}

r.post("/submit", requireAuth(["Teacher", "HOD", "School Admin", "Principal", "Registrar"]), (req, res) => {
  const { section_id, date, records, submit_to } = req.body || {};
  if (!section_id || !date || !Array.isArray(records)) return res.status(400).json(fail("section_id, date and records[] are required"));
  if (!isLeader(req.user) && !canSeeSection(req.user, Number(section_id))) return res.status(403).json(fail("You can mark the register only for the classes you lead or teach.", 403));
  const section = get(`SELECT s.id, s.name, g.name grade, u.name class_teacher_name FROM sections s JOIN grades g ON g.id=s.grade_id
    LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, [section_id]);
  if (!section) return res.status(404).json(fail("Section not found", 404));
  const prior = get(`SELECT id FROM attendance_sessions WHERE section_id=? AND date=?`, [section_id, date]);
  const wasSubmitted = !!(prior && get(`SELECT id FROM class_attendance_submissions WHERE session_id=?`, [prior.id]));

  const { session_id, counts } = upsertRegister(Number(section_id), String(date), records, "SUBMITTED", req.user);
  const now = nowStr();

  // approvers: explicit list or HOD + Principal
  const approvers = (Array.isArray(submit_to) && submit_to.length
    ? all(`SELECT id, name, role, email FROM users WHERE id IN (${submit_to.map(() => "?").join(",")}) AND status='Active'`, submit_to.map(Number))
    : all(`SELECT id, name, role, email FROM users WHERE role IN ('HOD','Principal') AND status='Active'`));
  const payload = JSON.stringify({ module: "academics", view: "class-attendance", params: { section_id: Number(section_id), date: String(date), tab: "report" } });
  const title = `Class register submitted — ${section.grade} · ${section.name} (${date})`;
  const body = `${req.user.name} submitted the daily attendance register for ${section.grade} · Section ${section.name}, ${date}: ${counts.present} present · ${counts.absent} absent · ${counts.half_day} half day · ${counts.leave} leave · ${counts.late} late${counts.not_marked ? ` · ${counts.not_marked} not marked` : ""}. ${counts.absent + counts.half_day} parent alert(s) dispatched.`;
  for (const ap of approvers) {
    const ni = run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES(?,?,?,?,?)`,
      [ap.id, wasSubmitted ? title + " · corrected" : title, body, "attendance", payload]);
    // email copy to the approver when the email gateway is live (in-app notification always lands)
    if (ap.email) dispatchAlert({ kind: "staff_submission", messageTable: "notifications", messageId: Number(ni.lastInsertRowid),
      name: ap.name, email: ap.email, subject: wasSubmitted ? title + " · corrected" : title, body }).catch(() => { });
  }

  // parent messages for absent / half-day students (deduped per student+date on resubmit)
  const year = ay(); const school = schoolInfo();
  const baseUrl = publicBaseUrl(req); // links in SMS/email point back at this origin (or PUBLIC_APP_URL)
  const rosterQ = all(`SELECT st.id, st.roll_no, st.first_name || ' ' || st.last_name name, st.admission_no, gr.full_name guardian_name, gr.phone guardian_phone, gr.email guardian_email
    FROM students st LEFT JOIN guardians gr ON gr.id=st.guardian_id WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no`, [section_id]);
  const recMap = new Map((records || []).filter((x) => x && x.student_id).map((x) => [Number(x.student_id), x]));
  const dl = dayLevel([Number(section_id)], year.start_date, String(date));
  const classRates = rosterQ.map((st) => statsOf(dl.get(st.id) || []).rate).filter((v) => v !== null);
  const classAvg = classRates.length ? Math.round((classRates.reduce((a, b) => a + b, 0) / classRates.length) * 10) / 10 : null;
  const alreadySent = new Set(all(`SELECT DISTINCT apm.student_id FROM attendance_parent_messages apm
    JOIN class_attendance_submissions cs ON cs.id=apm.submission_id
    WHERE cs.section_id=? AND cs.register_date=?`, [section_id, String(date)]).map((x) => x.student_id));
  const parentMessages = [];
  const subInfo = run(`INSERT INTO class_attendance_submissions (session_id, section_id, register_date, submitted_by, submitted_by_name, submitted_at, counts_json, notified_json, parent_messages, corrected, status)
    VALUES(?,?,?,?,?,?,?,?,?,?,'SUBMITTED')`,
    [session_id, section_id, String(date), req.user.id, req.user.name, now, JSON.stringify(counts),
      JSON.stringify(approvers.map((a) => ({ id: a.id, name: a.name, role: a.role }))), 0, wasSubmitted ? 1 : 0]);
  const submissionId = Number(subInfo.lastInsertRowid);
  for (const st of rosterQ) {
    const rec = recMap.get(st.id);
    if (!rec) continue;
    const key = normKey(rec.status);
    if (key !== "absent" && key !== "half_day") continue;
    if (alreadySent.has(st.id)) continue;
    const stats = statsOf(dl.get(st.id) || []);
    const token = mintToken();
    const viewUrl = `${baseUrl}/alerts/${token}`;
    const msg = buildParentMessage({
      student: st, section: { grade: section.grade, name: section.name }, date: String(date),
      marker: req.user.name, time: now.slice(11, 16), stats, classAvg, year, school,
      last5: (dl.get(st.id) || []).slice(-5).map((d) => SHORT[d.key]),
      teacher: section.class_teacher_name,
      kindLabel: key === "absent" ? "ABSENT" : "HALF DAY (marked absent for the second half)",
      link: viewUrl,
    });
    const title2 = `Attendance alert — ${st.name} ${key === "absent" ? "absent" : "half day"} on ${date}`;
    const mi = run(`INSERT INTO attendance_parent_messages (submission_id, session_id, student_id, student_name, guardian_name, guardian_phone, channel, title, message, status, sent_at, view_token)
      VALUES(?,?,?,?,?,?, 'SMS+Email', ?,?, 'Sent', ?, ?)`,
      [submissionId, session_id, st.id, st.name, st.guardian_name, st.guardian_phone, title2, msg, now, token]);
    const commLog = run(`INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES(NULL,?,?, 'Queued', ?, ?)`,
      [st.guardian_phone || "—", "SMS", now, `${st.name} — ${key === "absent" ? "absent" : "half day"} ${date} (${section.grade}·${section.name})`]);
    // REAL outbound delivery — SMS + Email through the configured gateways
    // (Settings → Alert Delivery). Records honest per-channel outcomes; never blocks the response.
    dispatchAlert({ kind: "parent_absence", messageTable: "attendance_parent_messages", messageId: Number(mi.lastInsertRowid),
      name: st.guardian_name || `Guardian of ${st.name}`, phone: st.guardian_phone, email: st.guardian_email,
      subject: title2, body: msg, commLogId: Number(commLog.lastInsertRowid) }).catch(() => { });
    parentMessages.push({ id: Number(mi.lastInsertRowid), student_id: st.id, name: st.name, roll_no: st.roll_no,
      guardian_name: st.guardian_name, guardian_phone: st.guardian_phone, guardian_email: st.guardian_email,
      status: key, title: title2, message: msg, view_token: token, view_url: viewUrl });
  }
  run(`UPDATE class_attendance_submissions SET parent_messages=? WHERE id=?`, [parentMessages.length, submissionId]);
  audit(req.user, "SUBMIT", "class-attendance", session_id, { section: `${section.grade}·${section.name}`, date, counts });
  logActivity(req.user.name, wasSubmitted ? "corrected & resubmitted class attendance register" : "submitted class attendance register",
    "ACADEMICS", `${section.grade}·${section.name} · ${date} · ${counts.present}P/${counts.absent}A/${counts.half_day}HD/${counts.leave}LV/${counts.late}L · ${parentMessages.length} parent alerts`);
  res.json(ok({ session_id, submission_id: submissionId, status: "SUBMITTED", counts,
    notified: approvers.map((a) => ({ id: a.id, name: a.name, role: a.role })), parent_messages: parentMessages, corrected: wasSubmitted }));
});

/* ---------------- STUDENT: report + parent messages ---------------- */
r.get("/report", requireAuth(), (req, res) => {
  const sectionId = Number(req.query.section_id || 0);
  const date = String(req.query.date || todayStr());
  if (!sectionId) return res.status(400).json(fail("section_id is required"));
  const section = get(`SELECT s.id, s.name, g.id grade_id, g.name grade, g.order_no, u.name class_teacher
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, [sectionId]);
  if (!section) return res.status(404).json(fail("Section not found", 404));
  const session = get(`SELECT ss.*, u.name marked_by_name FROM attendance_sessions ss
    LEFT JOIN users u ON u.id=ss.marked_by WHERE ss.section_id=? AND ss.date=?`, [sectionId, date]);
  const rosterQ = all(`SELECT st.id, st.roll_no, st.first_name || ' ' || st.last_name name, st.admission_no, st.gender,
      gr.full_name guardian_name, gr.phone guardian_phone
    FROM students st LEFT JOIN guardians gr ON gr.id=st.guardian_id WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no`, [sectionId]);
  const marks = new Map();
  if (session) for (const rec of all(`SELECT student_id, status, remark FROM attendance_records WHERE session_id=?`, [session.id])) marks.set(rec.student_id, rec);
  const year = ay();
  const dl = dayLevel([sectionId], year.start_date, date);
  const rows = rosterQ.map((st) => {
    const stats = statsOf(dl.get(st.id) || []);
    const m = marks.get(st.id);
    return { id: st.id, roll_no: st.roll_no, name: st.name, admission_no: st.admission_no, gender: st.gender,
      guardian_name: st.guardian_name, guardian_phone: st.guardian_phone,
      status: m ? normKey(m.status) : null, status_label: m ? m.status : "Not marked", remark: m?.remark || "",
      stats, risk: riskOf(stats.rate, stats.days), last5: (dl.get(st.id) || []).slice(-5).map((d) => SHORT[d.key]) };
  });
  const counts = { present: 0, absent: 0, half_day: 0, late: 0, leave: 0, not_marked: 0 };
  for (const x of rows) { if (x.status) counts[x.status] += 1; else counts.not_marked += 1; }
  const classRates = rows.filter((x) => x.stats.rate !== null).map((x) => x.stats.rate);
  const classAvg = classRates.length ? Math.round((classRates.reduce((a, b) => a + b, 0) / classRates.length) * 10) / 10 : null;
  const dayRate = rows.length ? rateOf(rows.filter((x) => x.status).reduce((s, x) => s + WEIGHT[x.status], 0), rows.filter((x) => x.status).length) : null;
  const submission = session ? get(`SELECT * FROM class_attendance_submissions WHERE session_id=? ORDER BY id DESC LIMIT 1`, [session.id]) : null;
  let notified = [], parentMsgs = [];
  if (submission) {
    try { notified = JSON.parse(submission.notified_json || "[]"); } catch { notified = []; }
    // ALL alerts dispatched for this section+date (a corrected re-submission never re-sends
    // alerts — they stay attached to the original submission, so query by section+date).
    parentMsgs = all(`SELECT apm.id, apm.student_id, apm.student_name, apm.guardian_name, apm.guardian_phone, apm.channel, apm.title, apm.message, apm.status, apm.sent_at, apm.view_token, apm.viewed_at, apm.view_count
      FROM attendance_parent_messages apm JOIN class_attendance_submissions cs ON cs.id=apm.submission_id
      WHERE cs.section_id=? AND cs.register_date=? ORDER BY apm.id`, [sectionId, date]);
    // per-message outbound delivery status (real SMS/email gateway outcomes)
    if (parentMsgs.length) {
      const ids = parentMsgs.map((m) => m.id);
      const dlvs = all(`SELECT message_id, channel, target, status, provider, provider_ref, error, sent_at
        FROM alert_deliveries WHERE message_table='attendance_parent_messages' AND message_id IN (${ids.map(() => "?").join(",")})`, ids);
      for (const m of parentMsgs) {
        m.deliveries = dlvs.filter((d) => d.message_id === m.id);
        // legacy alerts (pre-secure-link) get a token on first preview so the
        // school can still hand the guardian a working link
        if (!m.view_token) {
          m.view_token = mintToken();
          run(`UPDATE attendance_parent_messages SET view_token=? WHERE id=?`, [m.view_token, m.id]);
        }
        m.view_url = `${publicBaseUrl(req)}/alerts/${m.view_token}`;
      }
    }
  }
  const gwSummary = {
    sms: (() => { const g = gatewayConfig("sms"); return { enabled: g.enabled, provider: g.provider, status: g.status }; })(),
    email: (() => { const g = gatewayConfig("email"); return { enabled: g.enabled, provider: g.provider, status: g.status }; })(),
  };
  res.json(ok({
    school: schoolInfo(), section, date, weekday: weekdayOf(date), academic_year: year,
    register: session ? { id: session.id, status: session.status, marked_by_name: session.marked_by_name, submitted_at: session.submitted_at } : null,
    counts, day_rate: dayRate, class_avg_till_date: classAvg, roster: rows,
    absentees: rows.filter((x) => x.status === "absent" || x.status === "half_day"),
    submission: submission ? { id: submission.id, submitted_by_name: submission.submitted_by_name, submitted_at: submission.submitted_at,
      notified, parent_message_count: submission.parent_messages, corrected: !!submission.corrected } : null,
    parent_messages: parentMsgs,
    gateways: gwSummary,
  }));
});

r.get("/parent-messages", requireAuth(), (req, res) => {
  const sectionId = Number(req.query.section_id || 0);
  const date = String(req.query.date || todayStr());
  if (!sectionId) return res.status(400).json(fail("section_id is required"));
  const rows = all(`SELECT apm.*, cs.register_date FROM attendance_parent_messages apm
    JOIN class_attendance_submissions cs ON cs.id=apm.submission_id
    WHERE cs.section_id=? AND cs.register_date=? ORDER BY apm.id`, [sectionId, date]);
  res.json(ok({ messages: rows }));
});

/* ---------------- PUBLIC: secure parent alert view (Clerk-authenticated) ----------------
   The token itself is a 48-char capability secret carried in the SMS/email the
   guardian received. When Clerk keys are provisioned, the /alerts/<token> page
   additionally requires a Clerk sign-in (phone code / magic link) and this API
   verifies the session token and matches it to the guardian before releasing
   the full record. Deliberately NO requireAuth() — parents are not ERP users. */

function alertByToken(token) {
  return get(`SELECT apm.*, cs.register_date, cs.section_id, s.name section_name, g.name grade_name, g.order_no,
      u.name class_teacher, st.admission_no, gr.email guardian_email, gr.phone guardian_phone2
    FROM attendance_parent_messages apm
    JOIN class_attendance_submissions cs ON cs.id=apm.submission_id
    JOIN sections s ON s.id=cs.section_id
    JOIN grades g ON g.id=s.grade_id
    LEFT JOIN users u ON u.id=s.class_teacher_id
    LEFT JOIN students st ON st.id=apm.student_id
    LEFT JOIN guardians gr ON gr.id=st.guardian_id
    WHERE apm.view_token=?`, [String(token || "")]);
}

// pre-auth metadata — the minimum needed to render the sign-in card (no record data)
r.get("/public/alert/:token", (req, res) => {
  const m = alertByToken(req.params.token);
  if (!m) return res.status(404).json(fail("This alert link is invalid or has been withdrawn.", 404));
  const first = (n) => String(n || "").split(" ")[0];
  const school = schoolInfo();
  const masked = m.student_name ? `${String(m.student_name).split(" ")[0]} ${String(m.student_name).split(" ").slice(1).map((w) => w ? w[0] + "." : "").join(" ")}`.trim() : "your ward";
  res.json(ok({
    valid: true, clerk_required: clerkKeys().configured,
    school: { name: school.school_name, city: school.city, phone: school.official_phone, email: school.official_email, board: school.primary_board },
    alert: {
      student_masked: masked,
      guardian_first_name: first(m.guardian_name) || "Parent/Guardian",
      register_date: m.register_date, weekday: weekdayOf(m.register_date),
      kind: String(m.title || "").includes("half day") ? "half_day" : "absent",
      sent_at: m.sent_at, grade: m.grade_name, section: m.section_name,
    },
  }));
});

// full record — Clerk-gated when keys are configured; capability-token fallback otherwise
r.get("/public/alert/:token/full", async (req, res) => {
  const m = alertByToken(req.params.token);
  if (!m) return res.status(404).json(fail("This alert link is invalid or has been withdrawn.", 404));
  const sess = await clerkSessionFromRequest(req);
  if (sess.configured) {
    if (!sess.authed) {
      return res.status(401).json(fail("Sign-in required — this attendance record is protected by Clerk authentication.", 401));
    }
    const guardian = { phone: m.guardian_phone || m.guardian_phone2, email: m.guardian_email };
    if (!sessionMatchesGuardian(sess.claims, guardian)) {
      return res.status(403).json(fail("This alert is addressed to a different guardian. Please sign in with the phone number or email the school has on record for your ward.", 403));
    }
  }
  // student's own record only (class average for context — never the roster)
  const year = ay();
  const toD = m.register_date < year.start_date ? year.start_date : m.register_date;
  const dl = dayLevel([m.section_id], year.start_date, toD);
  const days = dl.get(m.student_id) || [];
  const stats = statsOf(days);
  const sectionRoster = all(`SELECT st.id FROM students st WHERE st.section_id=? AND st.status='Active'`, [m.section_id]);
  const classRates = sectionRoster.map((x) => statsOf(dl.get(x.id) || []).rate).filter((v) => v !== null);
  const classAvg = classRates.length ? Math.round((classRates.reduce((a, b) => a + b, 0) / classRates.length) * 10) / 10 : null;
  const last5 = days.slice(-5).map((d) => ({ date: d.date, key: d.key, short: SHORT[d.key] }));
  const dayLog = days.slice(-60).map((d) => ({ date: d.date, key: d.key }));
  const risk = riskOf(stats.rate, stats.days);
  // record the view (first view stamps viewed_at)
  try {
    run(`UPDATE attendance_parent_messages SET viewed_at=COALESCE(viewed_at, ?), view_count=COALESCE(view_count,0)+1, last_view_at=? WHERE id=?`,
      [nowStr(), nowStr(), m.id]);
  } catch { }
  const school = schoolInfo();
  res.json(ok({
    valid: true, clerk_protected: sess.configured, signed_in_as: sess.claims?.phone_number || sess.claims?.email_address || null,
    school: { ...school }, academic_year: year,
    alert: {
      id: m.id, register_date: m.register_date, weekday: weekdayOf(m.register_date),
      kind: String(m.title || "").includes("half day") ? "half_day" : "absent",
      title: m.title, message: m.message, sent_at: m.sent_at,
      student_name: m.student_name, admission_no: m.admission_no,
      grade: m.grade_name, section: m.section_name, class_teacher: m.class_teacher,
      guardian_name: m.guardian_name, guardian_phone: m.guardian_phone || m.guardian_phone2, guardian_email: m.guardian_email,
      viewed_at: m.viewed_at, view_count: (m.view_count || 0) + 1,
    },
    stats: { ...stats, class_average: classAvg, risk }, last5, day_log: dayLog,
  }));
});

/* ================= STAFF REGISTER (department / subject / role wise) ================= */

function staffBaseQuery(filters) {
  const { department_id, subject_id, designation_id } = filters || {};
  let sql = `SELECT u.id, u.name, u.email, u.phone, u.role, p.employee_code, p.employment_type,
      d.id department_id, d.name department, des.id designation_id, des.name designation
    FROM users u
    LEFT JOIN employee_profiles p ON p.user_id=u.id
    LEFT JOIN departments d ON d.id=p.department_id
    LEFT JOIN designations des ON des.id=p.designation_id
    WHERE u.status='Active' AND p.id IS NOT NULL`;
  const params = [];
  if (department_id) { sql += " AND p.department_id=?"; params.push(Number(department_id)); }
  if (designation_id) { sql += " AND p.designation_id=?"; params.push(Number(designation_id)); }
  if (subject_id) { sql += " AND u.id IN (SELECT DISTINCT teacher_id FROM teacher_subjects WHERE subject_id=?)"; params.push(Number(subject_id)); }
  sql += " ORDER BY d.name, u.name";
  return { sql, params };
}

function staffMonthStats(employeeId, date) {
  const month = String(date).slice(0, 7);
  const rows = all(`SELECT status FROM staff_attendance WHERE employee_id=? AND date LIKE ?`, [employeeId, month + "%"]);
  const c = { Present: 0, Absent: 0, "Half Day": 0, Late: 0, Leave: 0 };
  for (const x of rows) c[x.status] = (c[x.status] || 0) + 1;
  const total = rows.length;
  const rate = total ? Math.round(((c.Present + c.Late + c["Half Day"] * 0.5) / total) * 1000) / 10 : null;
  return { month, days: total, present: c.Present, absent: c.Absent, half_day: c["Half Day"], late: c.Late, leave: c.Leave,
    rate, lop_days: Math.round((c.Absent + c["Half Day"] * 0.5) * 10) / 10 };
}

r.get("/staff/context", requireAuth(), (req, res) => {
  const date = String(req.query.date || todayStr());
  const departments = all(`SELECT d.id, d.name, d.code,
      (SELECT COUNT(*) FROM employee_profiles p JOIN users u ON u.id=p.user_id WHERE p.department_id=d.id AND u.status='Active' AND p.status='Active') staff
    FROM departments d ORDER BY d.name`);
  const subjects = all(`SELECT sub.id, sub.name, COUNT(DISTINCT ts.teacher_id) teachers
    FROM subjects sub JOIN teacher_subjects ts ON ts.subject_id=sub.id
    GROUP BY sub.id HAVING teachers>0 ORDER BY sub.name`);
  const designations = all(`SELECT des.id, des.name, des.level,
      (SELECT COUNT(*) FROM employee_profiles p JOIN users u ON u.id=p.user_id WHERE p.designation_id=des.id AND u.status='Active') staff
    FROM designations des ORDER BY des.level DESC, des.name`);
  const hrUsers = all(`SELECT id, name, role FROM users WHERE (role='HR Manager' OR role='School Admin') AND status='Active' ORDER BY role`);
  const marked = all(`SELECT employee_id, status FROM staff_attendance WHERE date=?`, [date]);
  const total = get(`SELECT COUNT(*) c FROM users u JOIN employee_profiles p ON p.user_id=u.id WHERE u.status='Active' AND p.status='Active'`).c;
  const byStatus = { Present: 0, Absent: 0, "Half Day": 0, Late: 0, Leave: 0 };
  for (const m of marked) byStatus[m.status] = (byStatus[m.status] || 0) + 1;
  const recent = all(`SELECT ss.*, d.name department FROM staff_attendance_submissions ss
    LEFT JOIN departments d ON d.id=ss.scope_id ORDER BY ss.id DESC LIMIT 12`);
  res.json(ok({
    date, school: schoolInfo(), departments, subjects, designations, hr_users: hrUsers,
    kpis: { staff_total: total, staff_marked: marked.length, staff_pending: Math.max(0, total - marked.length), by_status: byStatus },
    recent_submissions: recent,
  }));
});

r.get("/staff/roster", requireAuth(), (req, res) => {
  const date = String(req.query.date || todayStr());
  const filters = { department_id: req.query.department_id, subject_id: req.query.subject_id, designation_id: req.query.designation_id };
  const { sql, params } = staffBaseQuery(filters);
  const employees = all(sql, params);
  const marks = new Map(all(`SELECT employee_id, status, remark, source FROM staff_attendance WHERE date=?`, [date]).map((m) => [m.employee_id, m]));
  const rows = employees.map((e) => {
    const m = marks.get(e.id) || null;
    const stats = staffMonthStats(e.id, date);
    return { ...e, mark: m ? { status: m.status, key: normKey(m.status), remark: m.remark, source: m.source } : null,
      month: stats, risk: stats.rate !== null && stats.rate < 85 ? "at_risk" : "ok" };
  });
  const counts = { Present: 0, Absent: 0, "Half Day": 0, Late: 0, Leave: 0, not_marked: 0 };
  for (const x of rows) { if (x.mark) counts[x.mark.status] = (counts[x.mark.status] || 0) + 1; else counts.not_marked += 1; }
  const departments = [...new Set(rows.map((x) => x.department || "—"))].map((dn) => {
    const list = rows.filter((x) => (x.department || "—") === dn);
    return { name: dn, total: list.length, marked: list.filter((x) => x.mark).length };
  });
  res.json(ok({ date, weekday: weekdayOf(date), rows, counts, departments, school: schoolInfo(),
    scope_label: scopeLabel(filters) }));
});

function scopeLabel(filters) {
  const parts = [];
  if (filters.department_id) parts.push("Department: " + (get("SELECT name FROM departments WHERE id=?", [filters.department_id])?.name || filters.department_id));
  if (filters.subject_id) parts.push("Subject: " + (get("SELECT name FROM subjects WHERE id=?", [filters.subject_id])?.name || filters.subject_id));
  if (filters.designation_id) parts.push("Role: " + (get("SELECT name FROM designations WHERE id=?", [filters.designation_id])?.name || filters.designation_id));
  return parts.length ? parts.join(" · ") : "All staff (school-wide)";
}

function upsertStaffAttendance(date, records, user) {
  const valid = (records || []).filter((x) => x && x.employee_id && normKey(x.status));
  for (const x of valid) {
    run(`INSERT INTO staff_attendance (employee_id, date, status, remark, source) VALUES(?,?,?,?, 'Class Attendance')
      ON CONFLICT(employee_id, date) DO UPDATE SET status=excluded.status, remark=excluded.remark, source='Class Attendance'`,
      [Number(x.employee_id), String(date), storeForm(normKey(x.status), true), x.remark || null]);
  }
  const counts = { Present: 0, Absent: 0, "Half Day": 0, Late: 0, Leave: 0 };
  for (const x of valid) { const k = normKey(x.status); counts[storeForm(k, true)] = (counts[storeForm(k, true)] || 0) + 1; }
  return { counts, marked: valid.length };
}

r.post("/staff/save", requireAuth(["Teacher", "HOD", "School Admin", "Principal", "Registrar", "HR Manager"]), (req, res) => {
  const { date, records } = req.body || {};
  if (!date || !Array.isArray(records)) return res.status(400).json(fail("date and records[] are required"));
  const out = upsertStaffAttendance(String(date), records, req.user);
  res.json(ok({ ...out, status: "SAVED" }));
});

r.post("/staff/submit", requireAuth(["Teacher", "HOD", "School Admin", "Principal", "Registrar", "HR Manager"]), (req, res) => {
  const { date, records, department_id, subject_id, designation_id, submit_to } = req.body || {};
  if (!date || !Array.isArray(records)) return res.status(400).json(fail("date and records[] are required"));
  const filters = { department_id, subject_id, designation_id };
  const { counts, marked } = upsertStaffAttendance(String(date), records, req.user);
  const now = nowStr();
  const scope_type = department_id ? "DEPARTMENT" : subject_id ? "SUBJECT" : designation_id ? "ROLE" : "ALL";
  const scope_label = scopeLabel(filters);
  const hrUsers = (Array.isArray(submit_to) && submit_to.length
    ? all(`SELECT id, name, role, email FROM users WHERE id IN (${submit_to.map(() => "?").join(",")}) AND status='Active'`, submit_to.map(Number))
    : all(`SELECT id, name, role, email FROM users WHERE role IN ('HR Manager','School Admin') AND status='Active'`));
  const payload = JSON.stringify({ module: "academics", view: "class-attendance", params: { tab: "staff", date: String(date), department_id: department_id || null, subject_id: subject_id || null, designation_id: designation_id || null } });
  const lop = Math.round(((counts.Absent || 0) + (counts["Half Day"] || 0) * 0.5) * 10) / 10;
  const title = `Staff attendance register — ${scope_label} (${date})`;
  const body = `${req.user.name} submitted the staff attendance register for ${date} (${scope_label}): ${counts.Present || 0} present · ${counts.Absent || 0} absent · ${counts["Half Day"] || 0} half day · ${counts.Leave || 0} leave · ${counts.Late || 0} late. Estimated LOP impact this register: ${lop} day(s) — for payslip processing.`;
  for (const hr of hrUsers) {
    const ni = run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES(?,?,?,?,?)`, [hr.id, title, body, "attendance", payload]);
    // email copy to HR when the email gateway is live (payroll/LOP context)
    if (hr.email) dispatchAlert({ kind: "staff_submission", messageTable: "notifications", messageId: Number(ni.lastInsertRowid),
      name: hr.name, email: hr.email, subject: title, body }).catch(() => { });
  }
  const si = run(`INSERT INTO staff_attendance_submissions (register_date, scope_type, scope_id, scope_label, employees, submitted_by, submitted_by_name, submitted_at, counts_json, notified_json, status)
    VALUES(?,?,?,?,?,?,?,?,?,?,'SUBMITTED')`,
    [String(date), scope_type, department_id || subject_id || designation_id || null, scope_label, marked, req.user.id, req.user.name, now,
      JSON.stringify(counts), JSON.stringify(hrUsers.map((h) => ({ id: h.id, name: h.name, role: h.role, email: h.email })))]);
  audit(req.user, "SUBMIT", "staff-attendance", Number(si.lastInsertRowid), { date, scope: scope_label, counts });
  logActivity(req.user.name, "submitted staff attendance register", "ACADEMICS", `${scope_label} · ${date} · ${counts.Present || 0}P/${counts.Absent || 0}A/${counts["Half Day"] || 0}HD/${counts.Leave || 0}LV/${counts.Late || 0}L`);
  res.json(ok({ submission_id: Number(si.lastInsertRowid), status: "SUBMITTED", counts, marked, scope_label,
    notified: hrUsers.map((h) => ({ id: h.id, name: h.name, role: h.role })) }));
});

r.get("/staff/report", requireAuth(), (req, res) => {
  const date = String(req.query.date || todayStr());
  const filters = { department_id: req.query.department_id, subject_id: req.query.subject_id, designation_id: req.query.designation_id };
  const { sql, params } = staffBaseQuery(filters);
  const employees = all(sql, params);
  const marks = new Map(all(`SELECT employee_id, status, remark, source FROM staff_attendance WHERE date=?`, [date]).map((m) => [m.employee_id, m]));
  const rows = employees.map((e) => {
    const m = marks.get(e.id);
    return { ...e, status: m ? m.status : "Not marked", status_key: m ? normKey(m.status) : null, remark: m?.remark || "", source: m?.source || "",
      month: staffMonthStats(e.id, date) };
  });
  const counts = { Present: 0, Absent: 0, "Half Day": 0, Late: 0, Leave: 0, not_marked: 0 };
  for (const x of rows) { if (x.status_key) counts[x.status] = (counts[x.status] || 0) + 1; else counts.not_marked += 1; }
  const byDept = {};
  for (const x of rows) {
    const dn = x.department || "—";
    if (!byDept[dn]) byDept[dn] = { name: dn, total: 0, Present: 0, Absent: 0, "Half Day": 0, Late: 0, Leave: 0, not_marked: 0 };
    byDept[dn].total += 1;
    if (x.status_key) byDept[dn][x.status] += 1; else byDept[dn].not_marked += 1;
  }
  const submission = get(`SELECT * FROM staff_attendance_submissions WHERE register_date=? ORDER BY id DESC LIMIT 1`, [date]);
  let notified = [];
  if (submission) { try { notified = JSON.parse(submission.notified_json || "[]"); } catch { notified = []; } }
  // email delivery status per notified HR/admin user (real gateway outcomes)
  if (notified.length) {
    const emails = notified.map((x) => x.email).filter(Boolean);
    const dlvs = emails.length ? all(`SELECT target, status, provider, provider_ref, error, sent_at FROM alert_deliveries
      WHERE kind='staff_submission' AND channel='email' AND date(created_at)=? AND target IN (${emails.map(() => "?").join(",")})`, [date, ...emails]) : [];
    for (const n of notified) n.email_delivery = dlvs.find((d) => d.target === n.email) || null;
  }
  const lopRows = rows.filter((x) => x.month.lop_days > 0).sort((a, b) => b.month.lop_days - a.month.lop_days);
  res.json(ok({
    school: schoolInfo(), date, weekday: weekdayOf(date), scope_label: scopeLabel(filters), rows, counts,
    by_department: Object.values(byDept),
    lop_watchlist: lopRows.slice(0, 12).map((x) => ({ id: x.id, name: x.name, employee_code: x.employee_code, department: x.department, lop_days: x.month.lop_days, month: x.month.month })),
    payroll_note: `LOP (loss of pay) this month = Absent + ½ × Half Day. ${lopRows.length} employee(s) currently carry LOP — HR to verify against approved leave before payslip release.`,
    submission: submission ? { id: submission.id, submitted_by_name: submission.submitted_by_name, submitted_at: submission.submitted_at, scope_label: submission.scope_label, notified } : null,
  }));
});

/* ================= ATTENDANCE MANAGEMENT (complete grid + download packs) ================= */

r.get("/management", requireAuth(), (req, res) => {
  const to = String(req.query.to || todayStr());
  const from = String(req.query.from || to.slice(0, 8) + "01");
  const year = ay();
  const today = todayStr();

  // ---- students: per-section aggregates over [from,to] ----
  const secAgg = all(`SELECT ss.section_id,
      COUNT(DISTINCT ss.date) marked_days,
      SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END) p,
      SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END) a,
      SUM(CASE WHEN ar.status='Half-day' THEN 1 ELSE 0 END) hd,
      SUM(CASE WHEN ar.status='Late' THEN 1 ELSE 0 END) lt,
      SUM(CASE WHEN ar.status='Leave' THEN 1 ELSE 0 END) lv
    FROM attendance_sessions ss JOIN attendance_records ar ON ar.session_id=ss.id
    WHERE ss.date BETWEEN ? AND ? GROUP BY ss.section_id`, [from, to]);
  const aggMap = new Map(secAgg.map((x) => [x.section_id, x]));
  const sections = all(`SELECT s.id, s.name, s.grade_id, g.name grade, g.order_no, u.name class_teacher,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id
    ORDER BY g.order_no, s.name`);
  const todaySessions = new Map(all(`SELECT section_id, status FROM attendance_sessions WHERE date=?`, [today]).map((x) => [x.section_id, x.status]));
  const lastMarked = new Map(all(`SELECT section_id, MAX(date) d FROM attendance_sessions GROUP BY section_id`).map((x) => [x.section_id, x.d]));
  const grades = all(`SELECT id, name, order_no FROM grades ORDER BY order_no`).map((g) => ({
    id: g.id, name: g.name,
    sections: sections.filter((s) => s.grade_id === g.id).map((s) => {
      const a = aggMap.get(s.id);
      const marked = a ? a.p + a.a + a.hd + a.lt + a.lv : 0;
      return { ...s, marked_days: a?.marked_days || 0, p: a?.p || 0, a: a?.a || 0, hd: a?.hd || 0, lt: a?.lt || 0, lv: a?.lv || 0,
        rate: marked ? Math.round(((a.p + a.lt + a.hd * 0.5) / marked) * 1000) / 10 : null,
        today_status: todaySessions.get(s.id) || null, last_marked: lastMarked.get(s.id) || null };
    }),
  }));

  // ---- staff: per-department aggregates over [from,to] ----
  const staffAgg = all(`SELECT p.department_id,
      COUNT(DISTINCT sa.employee_id) employees,
      COUNT(DISTINCT sa.date) marked_days,
      SUM(CASE WHEN sa.status='Present' THEN 1 ELSE 0 END) p,
      SUM(CASE WHEN sa.status='Absent' THEN 1 ELSE 0 END) a,
      SUM(CASE WHEN sa.status='Half Day' THEN 1 ELSE 0 END) hd,
      SUM(CASE WHEN sa.status='Late' THEN 1 ELSE 0 END) lt,
      SUM(CASE WHEN sa.status='Leave' THEN 1 ELSE 0 END) lv
    FROM staff_attendance sa JOIN employee_profiles p ON p.user_id=sa.employee_id
    WHERE sa.date BETWEEN ? AND ? GROUP BY p.department_id`, [from, to]);
  const staffAggMap = new Map(staffAgg.map((x) => [x.department_id, x]));
  const departments = all(`SELECT d.id, d.name,
      (SELECT COUNT(*) FROM employee_profiles p JOIN users u ON u.id=p.user_id WHERE p.department_id=d.id AND u.status='Active' AND p.status='Active') staff
    FROM departments d ORDER BY d.name`).map((d) => {
    const a = staffAggMap.get(d.id);
    const marked = a ? a.p + a.a + a.hd + a.lt + a.lv : 0;
    return { ...d, employees_marked: a?.employees || 0, marked_days: a?.marked_days || 0, p: a?.p || 0, a: a?.a || 0, hd: a?.hd || 0, lt: a?.lt || 0, lv: a?.lv || 0,
      rate: marked ? Math.round(((a.p + a.lt + a.hd * 0.5) / marked) * 1000) / 10 : null };
  });

  // ---- at-risk students (AY day-level, top 20) ----
  const allSecIds = sections.map((s) => s.id);
  const dl = dayLevel(allSecIds, year.start_date, today);
  const stuRows = all(`SELECT st.id, st.first_name || ' ' || st.last_name name, st.admission_no, st.section_id,
      s.name section, g.name grade, g.order_no, gr.full_name guardian_name, gr.phone guardian_phone
    FROM students st JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN guardians gr ON gr.id=st.guardian_id WHERE st.status='Active'`);
  const atRisk = stuRows.map((st) => {
    const days = dl.get(st.id) || [];
    const stats = statsOf(days);
    return { ...st, stats };
  }).filter((x) => x.stats.days >= 10 && x.stats.rate < 85)
    .sort((a, b) => a.stats.rate - b.stats.rate).slice(0, 20)
    .map((x) => ({ id: x.id, name: x.name, admission_no: x.admission_no, grade: x.grade, section: x.section,
      class: `${x.grade} · ${x.section}`, rate: x.stats.rate, days: x.stats.days, absents: x.stats.absent,
      guardian_name: x.guardian_name, guardian_phone: x.guardian_phone, risk: riskOf(x.stats.rate, x.stats.days) }));

  // ---- KPIs ----
  const totP = secAgg.reduce((s, x) => s + x.p, 0), totA = secAgg.reduce((s, x) => s + x.a, 0),
    totHd = secAgg.reduce((s, x) => s + x.hd, 0), totLt = secAgg.reduce((s, x) => s + x.lt, 0),
    totLv = secAgg.reduce((s, x) => s + x.lv, 0);
  const totMarked = totP + totA + totHd + totLt + totLv;
  const stP = staffAgg.reduce((s, x) => s + x.p, 0), stA = staffAgg.reduce((s, x) => s + x.a, 0),
    stHd = staffAgg.reduce((s, x) => s + x.hd, 0), stLt = staffAgg.reduce((s, x) => s + x.lt, 0),
    stLv = staffAgg.reduce((s, x) => s + x.lv, 0);
  const stMarked = stP + stA + stHd + stLt + stLv;
  const todaySubmitted = [...todaySessions.values()].filter((s) => s === "SUBMITTED" || s === "APPROVED" || s === "DRAFT").length;
  res.json(ok({
    from, to, today, academic_year: year, school: schoolInfo(),
    kpis: {
      student_rate: totMarked ? Math.round(((totP + totLt + totHd * 0.5) / totMarked) * 1000) / 10 : null,
      student_marked: totMarked,
      staff_rate: stMarked ? Math.round(((stP + stLt + stHd * 0.5) / stMarked) * 1000) / 10 : null,
      staff_marked: stMarked,
      sections_submitted_today: todaySubmitted,
      sections_pending_today: sections.length - todaySubmitted,
      at_risk_students: atRisk.length,
    },
    grades, departments, at_risk_students: atRisk,
    counts: { student: { p: totP, a: totA, hd: totHd, lt: totLt, lv: totLv }, staff: { p: stP, a: stA, hd: stHd, lt: stLt, lv: stLv } },
  }));
});

/* target search for the download center (student / staff pickers) */
r.get("/targets", requireAuth(), (req, res) => {
  const scope = String(req.query.scope || "student");
  const search = String(req.query.search || "").trim();
  const like = `%${search}%`;
  if (scope === "staff") {
    const rows = all(`SELECT u.id, u.name, p.employee_code, d.name department, des.name designation
      FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id
      LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN designations des ON des.id=p.designation_id
      WHERE u.status='Active' AND p.id IS NOT NULL AND (u.name LIKE ? OR p.employee_code LIKE ? OR d.name LIKE ?)
      ORDER BY u.name LIMIT 20`, [like, like, like]);
    return res.json(ok({ targets: rows.map((x) => ({ id: x.id, label: x.name, sub: [x.employee_code, x.designation, x.department].filter(Boolean).join(" · ") })) }));
  }
  const rows = all(`SELECT st.id, st.first_name || ' ' || st.last_name name, st.admission_no, g.name grade, s.name section
    FROM students st JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
    WHERE st.status='Active' AND (st.first_name LIKE ? OR st.last_name LIKE ? OR st.admission_no LIKE ?)
    ORDER BY g.order_no, st.roll_no LIMIT 20`, [like, like, like]);
  res.json(ok({ targets: rows.map((x) => ({ id: x.id, label: x.name, sub: `${x.grade} · ${x.section} · ${x.admission_no}` })) }));
});

/* unified report pack — one payload per scope; used for on-screen preview, PDF and CSV */
r.get("/report-pack", requireAuth(), (req, res) => {
  const scope = String(req.query.scope || "");
  const id = Number(req.query.id || 0);
  const year = ay();
  const today = todayStr();
  const to = String(req.query.to || today);
  const from = String(req.query.from || year.start_date);
  const school = schoolInfo();
  const base = { school, from, to, generated_at: nowStr(), academic_year: year };

  if (scope === "section" || scope === "grade") {
    let secIds, heading, subheading;
    if (scope === "section") {
      const sec = get(`SELECT s.id, s.name, g.name grade, g.order_no, u.name class_teacher FROM sections s
        JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, [id]);
      if (!sec) return res.status(404).json(fail("Section not found", 404));
      secIds = [sec.id];
      heading = `Attendance Report — ${sec.grade} · Section ${sec.name}`;
      subheading = `Class teacher: ${sec.class_teacher || "—"}`;
    } else {
      const g = get(`SELECT id, name FROM grades WHERE id=?`, [id]);
      if (!g) return res.status(404).json(fail("Grade not found", 404));
      secIds = all(`SELECT id FROM sections WHERE grade_id=?`, [id]).map((x) => x.id);
      heading = `Attendance Report — ${g.name} (all sections)`;
      subheading = `${secIds.length} sections`;
    }
    // day-level per student within [from,to]
    const dl = dayLevel(secIds, from, to);
    const stu = all(`SELECT st.id, st.roll_no, st.first_name || ' ' || st.last_name name, st.admission_no,
        s.id section_id, s.name section, g.name grade, g.order_no, gr.full_name guardian_name, gr.phone guardian_phone
      FROM students st JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
      LEFT JOIN guardians gr ON gr.id=st.guardian_id
      WHERE st.section_id IN (${secIds.map(() => "?").join(",")}) AND st.status='Active' ORDER BY g.order_no, s.name, st.roll_no`, secIds);
    const students = stu.map((st) => {
      const stats = statsOf(dl.get(st.id) || []);
      return { id: st.id, roll_no: st.roll_no, name: st.name, admission_no: st.admission_no, section: st.section, grade: st.grade,
        guardian_name: st.guardian_name, guardian_phone: st.guardian_phone, ...stats, risk: riskOf(stats.rate, stats.days) };
    });
    // per-day summary
    const dayMap = new Map();
    for (const arr of dl.values()) for (const d of arr) {
      if (!dayMap.has(d.date)) dayMap.set(d.date, { date: d.date, present: 0, absent: 0, half_day: 0, late: 0, leave: 0 });
      dayMap.get(d.date)[d.key] += 1;
    }
    const days = [...dayMap.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => {
      const t = d.present + d.absent + d.half_day + d.late + d.leave;
      return { ...d, total: t, rate: t ? Math.round(((d.present + d.late + d.half_day * 0.5) / t) * 1000) / 10 : null };
    });
    const tot = students.reduce((acc, s) => ({ p: acc.p + s.present, a: acc.a + s.absent, hd: acc.hd + s.half_day, lt: acc.lt + s.late, lv: acc.lv + s.leave, d: acc.d + s.days }), { p: 0, a: 0, hd: 0, lt: 0, lv: 0, d: 0 });
    // absent log (who was absent when)
    const absentLog = [];
    for (const st of students) for (const d of (dl.get(st.id) || [])) if (d.key === "absent" || d.key === "half_day") absentLog.push({ date: d.date, name: st.name, section: st.section, kind: d.key });
    absentLog.sort((a, b) => (a.date < b.date ? 1 : -1));
    const perSection = [...new Set(students.map((s) => s.section))].map((sn) => {
      const list = students.filter((s) => s.section === sn);
      const c = list.reduce((acc, s) => ({ p: acc.p + s.present, a: acc.a + s.absent, hd: acc.hd + s.half_day, lt: acc.lt + s.late, lv: acc.lv + s.leave, d: acc.d + s.days }), { p: 0, a: 0, hd: 0, lt: 0, lv: 0, d: 0 });
      return { section: sn, students: list.length, ...c, rate: c.d ? Math.round(((c.p + c.lt + c.hd * 0.5) / c.d) * 1000) / 10 : null };
    });
    return res.json(ok({ ...base, scope, heading, subheading,
      summary: { students: students.length, days_recorded: days.length, present: tot.p, absent: tot.a, half_day: tot.hd, late: tot.lt, leave: tot.lv,
        rate: tot.d ? Math.round(((tot.p + tot.lt + tot.hd * 0.5) / tot.d) * 1000) / 10 : null },
      days, per_section: perSection, students, absent_log: absentLog.slice(0, 400),
      note: "Attendance % = (Present + Late + ½ × Half Day) ÷ recorded days. Leave and Absent score 0." }));
  }

  if (scope === "department") {
    const d = get(`SELECT id, name FROM departments WHERE id=?`, [id]);
    if (!d) return res.status(404).json(fail("Department not found", 404));
    const rows = all(`SELECT u.id, u.name, p.employee_code, des.name designation, p.employment_type
      FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN designations des ON des.id=p.designation_id
      WHERE u.status='Active' AND p.id IS NOT NULL AND p.department_id=? ORDER BY u.name`, [id]);
    const att = all(`SELECT employee_id, date, status FROM staff_attendance WHERE date BETWEEN ? AND ?`, [from, to]);
    const byEmp = new Map();
    for (const a of att) {
      if (!byEmp.has(a.employee_id)) byEmp.set(a.employee_id, []);
      byEmp.get(a.employee_id).push(normKey(a.status));
    }
    const employees = rows.map((e) => {
      const days = byEmp.get(e.id) || [];
      const c = { present: 0, absent: 0, half_day: 0, late: 0, leave: 0 };
      for (const k of days) c[k] += 1;
      const t = days.length;
      return { ...e, days: t, ...c, rate: t ? Math.round(((c.present + c.late + c.half_day * 0.5) / t) * 1000) / 10 : null,
        lop_days: Math.round((c.absent + c.half_day * 0.5) * 10) / 10 };
    });
    const tot = employees.reduce((acc, e) => ({ p: acc.p + e.present, a: acc.a + e.absent, hd: acc.hd + e.half_day, lt: acc.lt + e.late, lv: acc.lv + e.leave, d: acc.d + e.days }), { p: 0, a: 0, hd: 0, lt: 0, lv: 0, d: 0 });
    return res.json(ok({ ...base, scope, heading: `Staff Attendance Report — ${d.name}`, subheading: `${employees.length} employees`,
      summary: { employees: employees.length, days_recorded: tot.d, present: tot.p, absent: tot.a, half_day: tot.hd, late: tot.lt, leave: tot.lv,
        rate: tot.d ? Math.round(((tot.p + tot.lt + tot.hd * 0.5) / tot.d) * 1000) / 10 : null },
      employees,
      payroll_note: "LOP days = Absent + ½ × Half Day. HR to reconcile with approved leave before payslip release." }));
  }

  if (scope === "student") {
    const st = get(`SELECT st.id, st.section_id, st.first_name || ' ' || st.last_name name, st.admission_no, st.gender, st.roll_no,
        g.name grade, s.name section, gr.full_name guardian_name, gr.phone guardian_phone
      FROM students st JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
      LEFT JOIN guardians gr ON gr.id=st.guardian_id WHERE st.id=?`, [id]);
    if (!st) return res.status(404).json(fail("Student not found", 404));
    const dl = dayLevel([st.section_id ? 0 : 0].length ? all(`SELECT section_id FROM students WHERE id=?`, [id]).map((x) => x.section_id) : [], from, to);
    const days = dl.get(st.id) || [];
    const stats = statsOf(days);
    const months = {};
    for (const d of days) {
      const m = d.date.slice(0, 7);
      if (!months[m]) months[m] = { month: m, present: 0, absent: 0, half_day: 0, late: 0, leave: 0, days: 0 };
      months[m][d.key] += 1; months[m].days += 1;
    }
    const classDl = dayLevel([st.section_id], from, to);
    const classRates = [];
    for (const arr of classDl.values()) { const s2 = statsOf(arr); if (s2.rate !== null) classRates.push(s2.rate); }
    const classAvg = classRates.length ? Math.round((classRates.reduce((a, b) => a + b, 0) / classRates.length) * 10) / 10 : null;
    return res.json(ok({ ...base, scope, heading: `Student Attendance Register — ${st.name}`, subheading: `${st.grade} · Section ${st.section} · Admission No. ${st.admission_no}`,
      student: st, summary: { ...stats, class_average: classAvg, risk: riskOf(stats.rate, stats.days) },
      month_summary: Object.values(months).sort((a, b) => (a.month < b.month ? -1 : 1)),
      day_log: days.map((d) => ({ date: d.date, weekday: weekdayOf(d.date), status: storeForm(d.key) })),
      patterns: patternOf(days),
      note: "Attendance % = (Present + Late + ½ × Half Day) ÷ recorded days. CBSE board eligibility requires 75%." }));
  }

  if (scope === "staff") {
    const e = get(`SELECT u.id, u.name, u.email, u.phone, u.role, p.employee_code, p.employment_type,
        d.name department, des.name designation
      FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id
      LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN designations des ON des.id=p.designation_id
      WHERE u.id=? AND p.id IS NOT NULL`, [id]);
    if (!e) return res.status(404).json(fail("Employee not found", 404));
    const days = all(`SELECT date, status, remark, source FROM staff_attendance WHERE employee_id=? AND date BETWEEN ? AND ? ORDER BY date`, [id, from, to]);
    const c = { present: 0, absent: 0, half_day: 0, late: 0, leave: 0 };
    for (const d of days) { const k = normKey(d.status); if (k) c[k] += 1; }
    const t = days.length;
    const months = {};
    for (const d of days) {
      const m = d.date.slice(0, 7); const k = normKey(d.status);
      if (!months[m]) months[m] = { month: m, present: 0, absent: 0, half_day: 0, late: 0, leave: 0, days: 0 };
      if (k) { months[m][k] += 1; months[m].days += 1; }
    }
    return res.json(ok({ ...base, scope, heading: `Staff Attendance Register — ${e.name}`, subheading: `${[e.employee_code, e.designation, e.department].filter(Boolean).join(" · ")}`,
      employee: e, summary: { days: t, ...c, rate: t ? Math.round(((c.present + c.late + c.half_day * 0.5) / t) * 1000) / 10 : null,
        lop_days: Math.round((c.absent + c.half_day * 0.5) * 10) / 10 },
      month_summary: Object.values(months).sort((a, b) => (a.month < b.month ? -1 : 1)),
      day_log: days,
      payroll_note: "LOP days = Absent + ½ × Half Day (before approved-leave reconciliation)." }));
  }

  res.status(400).json(fail("scope must be section | grade | department | student | staff"));
});

export default r;
