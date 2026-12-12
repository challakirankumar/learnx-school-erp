// Smart Timetable (user request): school period settings (days, periods, start time,
// breaks, half days), clash-free generation per section from real teacher allocations,
// per-period editing with live conflict validation, and teacher "my day" alerts with
// linked lesson plans.
// v2 (attached design): multiple BELL SCHEDULE templates (the live settings row becomes
// the DEFAULT template), rooms & labs, teacher workload, teacher directory + bulk
// upload, and generate-all-sections. Every existing feature keeps working.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
import { hash } from "../lib/crypto.js";
const r = Router();

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DEFAULT_SETTINGS = {
  school_days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  periods_per_day: 8,
  first_period_start: "08:00",
  period_minutes: 45,
  short_break_after: 3, short_break_minutes: 15,
  lunch_after: 5, lunch_minutes: 30,
  half_days: { Saturday: 4 },
};

function rawSettings() {
  const row = get("SELECT settings_json FROM timetable_settings WHERE id=1");
  if (row) { try { return { ...DEFAULT_SETTINGS, ...JSON.parse(row.settings_json) }; } catch { } }
  return { ...DEFAULT_SETTINGS };
}
/* v2: the DEFAULT bell schedule template is the school's live clock — the legacy
   single-settings row is only a fallback, so every existing endpoint (settings,
   section grid, generation, my-day) transparently reads the default template. */
function loadSettings() {
  const row = get("SELECT settings_json FROM bell_schedules WHERE is_default=1 ORDER BY id LIMIT 1");
  if (row) { try { return { ...DEFAULT_SETTINGS, ...JSON.parse(row.settings_json) }; } catch { } }
  return rawSettings();
}
function saveSettings(s) {
  const bell = get("SELECT id FROM bell_schedules WHERE is_default=1 ORDER BY id LIMIT 1");
  if (bell) {
    run("UPDATE bell_schedules SET settings_json=? WHERE id=?", [JSON.stringify(s), bell.id]);
    return;
  }
  run(`INSERT INTO bell_schedules (name, session, settings_json, is_default) VALUES ('Standard School Day','2026-27',?,1)`, [JSON.stringify(s)]);
}

function toMin(hhmm) { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + (m || 0); }
function fromMin(min) { return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`; }
// Per-period clock from settings (breaks sit between periods, never consume one).
export function periodClock(s) {
  const out = [];
  let t = toMin(s.first_period_start);
  for (let p = 1; p <= s.periods_per_day; p++) {
    out.push({ period: p, start: fromMin(t), end: fromMin(t + s.period_minutes) });
    t += s.period_minutes;
    if (p === s.short_break_after && p < s.periods_per_day) { out[out.length - 1].break_after = { kind: "Short break", minutes: s.short_break_minutes }; t += s.short_break_minutes; }
    else if (p === s.lunch_after && p < s.periods_per_day) { out[out.length - 1].break_after = { kind: "Lunch", minutes: s.lunch_minutes }; t += s.lunch_minutes; }
  }
  return out;
}

r.get("/api/academics/timetable/settings", requireAuth(), (req, res) => {
  res.json(ok({ settings: loadSettings(), clock: periodClock(loadSettings()) }));
});

r.put("/api/academics/timetable/settings", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  const s = loadSettings();
  if (b.school_days) {
    if (!Array.isArray(b.school_days) || !b.school_days.length) return res.status(400).json(fail("Pick at least one school day."));
    const bad = b.school_days.filter(d => !DAYS.includes(d));
    if (bad.length) return res.status(400).json(fail(`Unknown day(s): ${bad.join(", ")}`));
    s.school_days = DAYS.filter(d => b.school_days.includes(d)); // keep canonical order
  }
  if (b.periods_per_day !== undefined) {
    const p = int(b.periods_per_day, 8);
    if (p < 1 || p > 12) return res.status(400).json(fail("Periods per day must be between 1 and 12."));
    s.periods_per_day = p;
  }
  if (b.first_period_start !== undefined) {
    if (!/^\d{2}:\d{2}$/.test(b.first_period_start)) return res.status(400).json(fail("Start time must be HH:MM."));
    s.first_period_start = b.first_period_start;
  }
  if (b.period_minutes !== undefined) {
    const m = int(b.period_minutes, 45);
    if (m < 30 || m > 60) return res.status(400).json(fail("Period length must be 30-60 minutes."));
    s.period_minutes = m;
  }
  if (b.short_break_after !== undefined) s.short_break_after = int(b.short_break_after, 3);
  if (b.short_break_minutes !== undefined) s.short_break_minutes = int(b.short_break_minutes, 15);
  if (b.lunch_after !== undefined) s.lunch_after = int(b.lunch_after, 5);
  if (b.lunch_minutes !== undefined) s.lunch_minutes = int(b.lunch_minutes, 30);
  if (b.half_days !== undefined && typeof b.half_days === "object") s.half_days = b.half_days;
  saveSettings(s);
  audit(req.user, "UPDATE_TIMETABLE_SETTINGS", "timetable", 1, { days: s.school_days.length, periods: s.periods_per_day });
  res.json(ok({ settings: s, clock: periodClock(s) }));
});

/* ---------- eligible teachers per (grade, subject) — allocation-aware ----------
 * Priority: explicit subject allocations (teacher_subjects) → teachers with timetable
 * evidence for the subject → when that evidence pool is thin (sparse school data),
 * top up with active Teachers by ascending current load, flagged as general cover.
 * Subject specialists always rank ahead of general cover in the generator. */
export function eligibleTeachers(gradeId, subjectId) {
  let pool = all(`SELECT DISTINCT u.id, u.name, u.role FROM teacher_subjects ts JOIN users u ON u.id=ts.teacher_id
    JOIN sections s ON s.id=ts.section_id WHERE s.grade_id=? AND ts.subject_id=? AND u.status='Active'`, [gradeId, subjectId]);
  if (!pool.length) {
    pool = all(`SELECT DISTINCT u.id, u.name, u.role FROM timetable_slots t JOIN users u ON u.id=t.teacher_id
      WHERE t.subject_id=? AND u.status='Active' AND u.role != 'Principal'`, [subjectId]);
  }
  pool = pool.map(t => ({ ...t, specialist: true }));
  if (pool.length < 12) {
    const have = new Set(pool.map(t => t.id));
    const extra = all(`SELECT u.id, u.name, u.role,
        (SELECT COUNT(*) FROM timetable_slots t WHERE t.teacher_id=u.id) load
      FROM users u WHERE u.role='Teacher' AND u.status='Active' ORDER BY load ASC, u.name LIMIT 24`)
      .filter(t => !have.has(t.id))
      .map(t => ({ id: t.id, name: t.name, role: t.role, specialist: false }));
    pool = [...pool, ...extra];
  }
  return pool;
}
r.get("/api/academics/timetable/eligible-teachers", requireAuth(), (req, res) => {
  const gradeId = int(req.query.grade_id, 0), subjectId = int(req.query.subject_id, 0);
  if (!gradeId || !subjectId) return res.status(400).json(fail("grade_id and subject_id are required"));
  let teachers = eligibleTeachers(gradeId, subjectId);
  // When editing a specific slot: only offer teachers actually FREE at that day+period
  // (the current teacher of the slot stays selectable so the row can be saved unchanged).
  const day = String(req.query.day || ""), period = int(req.query.period, 0), sectionId = int(req.query.section_id, 0);
  if (day && period) {
    const busy = new Set(all(`SELECT teacher_id FROM timetable_slots WHERE day=? AND period=? AND section_id != ?`,
      [day, period, sectionId]).map(x => x.teacher_id));
    const currentId = int(req.query.current_teacher_id, 0);
    teachers = teachers.filter(t => !busy.has(t.id) || t.id === currentId);
  }
  res.json(ok({ teachers }));
});

/* ---------- section timetable with linked lesson plans ---------- */
r.get("/api/academics/timetable/section/:id", requireAuth(), (req, res) => {
  const secId = int(req.params.id, 0);
  const sec = get(`SELECT s.id, s.name, g.name grade, g.id grade_id, u.name class_teacher, s.class_teacher_id
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, [secId]);
  if (!sec) return res.status(404).json(fail("Section not found", 404));
  const settings = loadSettings();
  const slots = all(`SELECT t.id, t.day, t.period, t.subject_id, t.teacher_id, t.start_time, t.end_time,
      sub.name subject, sub.category, u.name teacher
    FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id LEFT JOIN users u ON u.id=t.teacher_id
    WHERE t.section_id=?`, [secId]);
  const links = all(`SELECT l.slot_id, l.plan_id, lp.title plan_title, lp.periods, lp.period_minutes
    FROM lp_links l JOIN lp_plans lp ON lp.id=l.plan_id JOIN timetable_slots t ON t.id=l.slot_id
    WHERE t.section_id=?`, [secId]);
  const linkBy = new Map(links.map(l => [l.slot_id, l]));
  res.json(ok({
    section: sec, settings, clock: periodClock(settings),
    slots: slots.map(t => ({ ...t, link: linkBy.get(t.id) || null })),
    subjects: all(`SELECT sub.id, sub.name, gs.weekly_periods FROM grade_subjects gs JOIN subjects sub ON sub.id=gs.subject_id
      WHERE gs.grade_id=? ORDER BY sub.id`, [sec.grade_id]),
  }));
});

/* ---------- clash-free generation for one section (shared by single + all) ---------- */
function doGenerate(secId, user) {
  const sec = get(`SELECT s.id, s.name, g.id grade_id, g.name grade FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, [secId]);
  if (!sec) return { status: 404, payload: fail("Section not found", 404) };
  const s = loadSettings();
  const subjects = all(`SELECT sub.id, sub.name, gs.weekly_periods FROM grade_subjects gs JOIN subjects sub ON sub.id=gs.subject_id
    WHERE gs.grade_id=? ORDER BY gs.weekly_periods DESC, sub.id`, [sec.grade_id]);
  if (!subjects.length) return { status: 400, payload: fail("This grade has no subject allocations (grade_subjects) to schedule.") };
  const capacity = s.school_days.reduce((a, d) => a + (s.half_days[d] || s.periods_per_day), 0);
  const demand = subjects.reduce((a, x) => a + x.weekly_periods, 0);
  if (demand > capacity) {
    return { status: 400, payload: fail(`Weekly demand (${demand} periods) exceeds the ${capacity} available slots in current settings. Add periods, add a school day, or reduce weekly periods in Curriculum & Subjects.`) };
  }
  // Busy map from OTHER sections (teacher → day+period), so no teacher is double-booked.
  const busy = new Map(); // teacherId -> Set("Monday|3")
  for (const t of all(`SELECT teacher_id, day, period FROM timetable_slots WHERE section_id != ?`, [secId])) {
    if (!t.teacher_id) continue;
    if (!busy.has(t.teacher_id)) busy.set(t.teacher_id, new Set());
    busy.get(t.teacher_id).add(`${t.day}|${t.period}`);
  }
  const load = new Map(); // teacherId -> assigned count in this generation
  const pools = new Map(); // subjectId -> teachers
  for (const su of subjects) pools.set(su.id, eligibleTeachers(sec.grade_id, su.id));
  const grid = new Map(); // "day|period" -> {subject_id, teacher_id}
  const perSubjectDay = new Map(); // "subject|day" -> count
  const perDay = new Map();        // "day" -> total slots (balances the week)
  const unassigned = [];
  const daysOrdered = [...s.school_days];
  for (const su of subjects) {
    for (let k = 0; k < su.weekly_periods; k++) {
      let placed = false;
      // spread across days first: fewest of this subject that day, then emptiest day overall
      const dayCandidates = daysOrdered
        .map(d => ({ d, c: perSubjectDay.get(`${su.id}|${d}`) || 0, t: perDay.get(d) || 0 }))
        .sort((a, b) => a.c - b.c || a.t - b.t || daysOrdered.indexOf(a.d) - daysOrdered.indexOf(b.d));
      for (const { d: day } of dayCandidates) {
        const maxP = s.half_days[day] || s.periods_per_day;
        for (let p = 1; p <= maxP; p++) {
          const key = `${day}|${p}`;
          if (grid.has(key)) continue;
          const pool = pools.get(su.id) || [];
          const teacher = pool
            .filter(t => !busy.get(t.id)?.has(key))
            .sort((a, b) => (b.specialist ? 1 : 0) - (a.specialist ? 1 : 0) || (load.get(a.id) || 0) - (load.get(b.id) || 0) || a.name.localeCompare(b.name))[0];
          if (!teacher) continue;
          grid.set(key, { subject_id: su.id, teacher_id: teacher.id });
          busy.get(teacher.id)?.add(key) ?? busy.set(teacher.id, new Set([key]));
          load.set(teacher.id, (load.get(teacher.id) || 0) + 1);
          perSubjectDay.set(`${su.id}|${day}`, (perSubjectDay.get(`${su.id}|${day}`) || 0) + 1);
          perDay.set(day, (perDay.get(day) || 0) + 1);
          placed = true;
          break;
        }
        if (placed) break;
      }
      if (!placed) unassigned.push({ subject: su.name });
    }
  }
  if (unassigned.length && grid.size === 0)
    return { status: 400, payload: fail(`Could not place ${unassigned.length} period(s) without a clash (subjects: ${unassigned.map(u => u.subject).join(", ")}).`) };
  // Transactional replace of this section's slots (linked lesson plans follow their slots).
  const clock = periodClock(s);
  const timeFor = p => clock.find(c => c.period === p) || clock[0];
  const inserts = [];
  for (const [key, cell] of grid) {
    const [day, p] = key.split("|");
    const tm = timeFor(Number(p));
    inserts.push([secId, day, Number(p), cell.subject_id, cell.teacher_id, tm.start, tm.end]);
  }
  run("BEGIN");
  try {
    run("DELETE FROM lp_links WHERE slot_id IN (SELECT id FROM timetable_slots WHERE section_id=?)", [secId]);
    run("DELETE FROM timetable_slots WHERE section_id=?", [secId]);
    for (const row of inserts)
      run("INSERT INTO timetable_slots (section_id, day, period, subject_id, teacher_id, start_time, end_time) VALUES (?,?,?,?,?,?,?)", row);
    run("COMMIT");
  } catch (e) {
    run("ROLLBACK");
    return { status: 500, payload: fail(`Generation failed: ${e.message}`) };
  }
  audit(user, "GENERATE_TIMETABLE", "section", secId, { slots: inserts.length, grade: sec.grade, unassigned: unassigned.length });
  // Alert the class teacher that their section's timetable was regenerated.
  const ct = get("SELECT class_teacher_id FROM sections WHERE id=?", [secId]);
  if (ct?.class_teacher_id) {
    run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
      [ct.class_teacher_id, `Timetable regenerated — ${sec.grade} ${sec.name}`,
        `${user.name} regenerated the weekly timetable for ${sec.grade} ${sec.name} (${inserts.length} slots, clash-free). Review it in Academics → Smart Timetable.`,
        "timetable", JSON.stringify({ module: "academics", view: "timetable", params: { section_id: secId } })]);
  }
  return { status: 200, payload: ok({
    message: `Generated ${inserts.length} clash-free slots for ${sec.grade} ${sec.name}${unassigned.length ? ` — ${unassigned.length} period(s) left free (no eligible free teacher)` : ""}.`,
    slots: inserts.length, unassigned: unassigned.length,
  }) };
}

r.post("/api/academics/timetable/generate", requireAuth(["School Admin", "Principal", "HOD"]), (req, res) => {
  const out = doGenerate(int(req.body?.section_id, 0), req.user);
  res.status(out.status).json(out.payload);
});

/* ---------- generate ALL sections in one pass (attached design) ---------- */
r.post("/api/academics/timetable/generate-all", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const secs = all(`SELECT s.id, s.name, g.name grade FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.id, s.name`);
  const results = [];
  let generated = 0, slots = 0, failed = 0;
  for (const sec of secs) {
    const out = doGenerate(sec.id, req.user);
    const good = out.status === 200;
    if (good) { generated++; slots += out.payload?.slots || 0; } else failed++;
    results.push({ section: `${sec.grade} ${sec.name}`, ok: good,
      message: good ? out.payload?.message : out.payload?.error });
  }
  audit(req.user, "GENERATE_TIMETABLE_ALL", "section", 0, { sections: secs.length, generated, failed, slots });
  res.json(ok({
    message: `Generated clash-free timetables for ${generated} of ${secs.length} sections · ${slots} slots placed${failed ? ` · ${failed} section(s) skipped (no subject allocation or capacity)` : ""}.`,
    sections: secs.length, generated, failed, slots, results,
  }));
});

/* ---------- edit a single period (live clash validation server-side) ---------- */
r.put("/api/academics/timetable/slot/:id", requireAuth(["School Admin", "Principal", "HOD"]), (req, res) => {
  const slot = get("SELECT * FROM timetable_slots WHERE id=?", [req.params.id]);
  if (!slot) return res.status(404).json(fail("Slot not found", 404));
  const subjectId = int(req.body?.subject_id, slot.subject_id);
  const teacherId = int(req.body?.teacher_id, slot.teacher_id);
  const clash = get(`SELECT s.name section, g.name grade FROM timetable_slots t JOIN sections s ON s.id=t.section_id
    JOIN grades g ON g.id=s.grade_id WHERE t.teacher_id=? AND t.day=? AND t.period=? AND t.section_id != ?`,
    [teacherId, slot.day, slot.period, slot.section_id]);
  if (clash) return res.status(409).json(fail(`Clash — that teacher already teaches ${clash.grade} ${clash.section} on ${slot.day} P${slot.period}.`, 409));
  run("UPDATE timetable_slots SET subject_id=?, teacher_id=? WHERE id=?", [subjectId, teacherId, slot.id]);
  audit(req.user, "EDIT_TIMETABLE_SLOT", "timetable_slot", slot.id, { day: slot.day, period: slot.period, subject: subjectId, teacher: teacherId });
  res.json(ok({}));
});

r.delete("/api/academics/timetable/slot/:id", requireAuth(["School Admin", "Principal", "HOD"]), (req, res) => {
  const slot = get("SELECT * FROM timetable_slots WHERE id=?", [req.params.id]);
  if (!slot) return res.status(404).json(fail("Slot not found", 404));
  run("DELETE FROM timetable_slots WHERE id=?", [slot.id]);
  run("DELETE FROM lp_links WHERE slot_id=?", [slot.id]);
  audit(req.user, "CLEAR_TIMETABLE_SLOT", "timetable_slot", slot.id, { day: slot.day, period: slot.period });
  res.json(ok({}));
});

/* ---------- my day: today's periods for the signed-in teacher + linked plans ---------- */
r.get("/api/academics/timetable/my-day", requireAuth(), (req, res) => {
  const day = DAYS[(new Date().getDay() + 6) % 7]; // Monday-first
  const rows = all(`SELECT t.id, t.day, t.period, t.start_time, t.end_time, sub.name subject,
      s.name section, g.name grade, l.plan_id, lp.title plan_title
    FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id
    JOIN sections s ON s.id=t.section_id JOIN grades g ON g.id=s.grade_id
    LEFT JOIN lp_links l ON l.slot_id=t.id LEFT JOIN lp_plans lp ON lp.id=l.plan_id
    WHERE t.teacher_id=? AND t.day=? ORDER BY t.period`, [req.user.id, day]);
  const settings = loadSettings();
  res.json(ok({ day, periods: rows, clock: periodClock(settings),
    note: rows.some(p => p.plan_id) ? "Lesson plans attached to today's periods are marked below." : null }));
});

/* ======================================================================
   v2 (attached design): bell schedule templates, rooms & labs, workload,
   teacher directory + bulk upload. Additive tables, seeded once.
   ====================================================================== */
run(`CREATE TABLE IF NOT EXISTS bell_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  session TEXT NOT NULL DEFAULT 'All sessions',
  settings_json TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
run(`CREATE TABLE IF NOT EXISTS timetable_rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'Classroom',
  capacity INTEGER NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'Available',
  notes TEXT
)`);

function saturdayLabel(s) {
  if (!(s.school_days || []).includes("Saturday")) return "No school";
  return s.half_days?.Saturday ? `Half (${s.half_days.Saturday}p)` : "Full day";
}
function bellRow(b) {
  let s;
  try { s = { ...DEFAULT_SETTINGS, ...JSON.parse(b.settings_json) }; } catch { s = { ...DEFAULT_SETTINGS }; }
  const clock = periodClock(s);
  const last = clock[clock.length - 1];
  return {
    id: b.id, name: b.name, session: b.session, is_default: !!b.is_default, settings: s, clock,
    periods_per_day: s.periods_per_day, day_ends: last ? last.end : "—", saturday: saturdayLabel(s),
  };
}
function bellSeed() {
  if (get("SELECT COUNT(*) c FROM bell_schedules").c) return;
  const cur = rawSettings();
  const mk = (name, session, s, isDefault) => run(
    `INSERT INTO bell_schedules (name, session, settings_json, is_default) VALUES (?,?,?,?)`,
    [name, session, JSON.stringify(s), isDefault ? 1 : 0]);
  mk("Standard School Day", "2026-27", { ...cur, half_days: {} }, true);
  mk("Standard Daily Schedule", "All sessions", { ...cur, school_days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], half_days: { Saturday: 4 } }, false);
  mk("Primary Wing Schedule", "All sessions", { ...cur, periods_per_day: 7, lunch_after: 4, half_days: {} }, false);
  mk("Exam Day Schedule", "All sessions", { ...cur, periods_per_day: 4, short_break_after: 2, lunch_after: 3, half_days: {} }, false);
  mk("Saturday Activity Day", "All sessions", { ...cur, school_days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], half_days: { Saturday: 3 } }, false);
}
const MANAGE = ["School Admin", "Principal"];
r.get("/api/academics/timetable/bells", requireAuth(), (req, res) => {
  bellSeed();
  res.json(ok({ bells: all("SELECT * FROM bell_schedules ORDER BY is_default DESC, id").map(bellRow) }));
});
function validateBellBody(b, base) {
  const s = { ...base, ...(b.settings || {}) };
  const p = int(s.periods_per_day, 8);
  if (p < 1 || p > 12) return { err: "Teaching periods must be between 1 and 12." };
  if (!/^\d{2}:\d{2}$/.test(String(s.first_period_start))) return { err: "First period start must be HH:MM." };
  s.periods_per_day = p;
  s.period_minutes = int(s.period_minutes, 45);
  s.short_break_after = int(s.short_break_after, 3); s.short_break_minutes = int(s.short_break_minutes, 15);
  s.lunch_after = int(s.lunch_after, 5); s.lunch_minutes = int(s.lunch_minutes, 30);
  if (Array.isArray(b.school_days)) s.school_days = DAYS.filter(d => b.school_days.includes(d));
  if (b.half_days) s.half_days = b.half_days;
  return { s };
}
r.post("/api/academics/timetable/bells", requireAuth(MANAGE), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  if (!name) return res.status(400).json(fail("Template name is required."));
  const v = validateBellBody(b, rawSettings());
  if (v.err) return res.status(400).json(fail(v.err));
  const id = run("INSERT INTO bell_schedules (name, session, settings_json, is_default) VALUES (?,?,?,0)",
    [name, String(b.session || "All sessions"), JSON.stringify(v.s)]).lastInsertRowid;
  audit(req.user, "CREATE_BELL_SCHEDULE", "bell_schedule", id, { name });
  res.json(ok({ id }));
});
r.put("/api/academics/timetable/bells/:id", requireAuth(MANAGE), (req, res) => {
  const bell = get("SELECT * FROM bell_schedules WHERE id=?", [req.params.id]);
  if (!bell) return res.status(404).json(fail("Bell schedule not found", 404));
  const b = req.body || {};
  const v = validateBellBody(b, bellRow(bell).settings);
  if (v.err) return res.status(400).json(fail(v.err));
  run("UPDATE bell_schedules SET name=?, session=?, settings_json=? WHERE id=?",
    [String(b.name || bell.name).trim(), String(b.session || bell.session), JSON.stringify(v.s), bell.id]);
  audit(req.user, "UPDATE_BELL_SCHEDULE", "bell_schedule", bell.id, { name: b.name || bell.name });
  res.json(ok({}));
});
r.delete("/api/academics/timetable/bells/:id", requireAuth(MANAGE), (req, res) => {
  const bell = get("SELECT * FROM bell_schedules WHERE id=?", [req.params.id]);
  if (!bell) return res.status(404).json(fail("Bell schedule not found", 404));
  if (bell.is_default) return res.status(400).json(fail("The default template powers the live school clock — set another template as default first."));
  run("DELETE FROM bell_schedules WHERE id=?", [bell.id]);
  audit(req.user, "DELETE_BELL_SCHEDULE", "bell_schedule", bell.id, { name: bell.name });
  res.json(ok({}));
});
r.post("/api/academics/timetable/bells/:id/default", requireAuth(MANAGE), (req, res) => {
  const bell = get("SELECT * FROM bell_schedules WHERE id=?", [req.params.id]);
  if (!bell) return res.status(404).json(fail("Bell schedule not found", 404));
  run("BEGIN");
  run("UPDATE bell_schedules SET is_default=0 WHERE is_default=1");
  run("UPDATE bell_schedules SET is_default=1 WHERE id=?", [bell.id]);
  run("COMMIT");
  audit(req.user, "DEFAULT_BELL_SCHEDULE", "bell_schedule", bell.id, { name: bell.name });
  res.json(ok({ message: `“${bell.name}” is now the school's default bell schedule — every timetable clock follows it.` }));
});

/* ---------- rooms & labs ---------- */
function roomSeed() {
  if (get("SELECT COUNT(*) c FROM timetable_rooms").c) return;
  const rooms = [
    ["Physics Lab", "Laboratory", 36, "Physics practicals · Grades 9–12"],
    ["Chemistry Lab", "Laboratory", 36, "Chemistry practicals · Grades 9–12"],
    ["Biology Lab", "Laboratory", 32, "Biology practicals · Grades 9–12"],
    ["Computer Lab 1", "Computer Lab", 30, "ICT & Computer Science"],
    ["Computer Lab 2", "Computer Lab", 30, "ICT & Computer Science"],
    ["Library", "Library", 60, "Reading room + reference section"],
    ["Music Room", "Activity Room", 24, "Western & Indian music"],
    ["Art Studio", "Activity Room", 28, "Drawing, painting & craft"],
    ["AV Room", "AV Room", 40, "Presentations & guest lectures"],
    ["Sports Hall", "Sports Facility", 80, "Indoor games & assembly"],
  ];
  for (const [name, kind, capacity, notes] of rooms)
    run("INSERT INTO timetable_rooms (name, kind, capacity, status, notes) VALUES (?,?,?,'Available',?)", [name, kind, capacity, notes]);
}
r.get("/api/academics/timetable/rooms", requireAuth(), (req, res) => {
  roomSeed();
  res.json(ok({ rooms: all("SELECT * FROM timetable_rooms ORDER BY kind, name") }));
});
r.post("/api/academics/timetable/rooms", requireAuth(MANAGE), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  if (!name) return res.status(400).json(fail("Room name is required."));
  const id = run("INSERT INTO timetable_rooms (name, kind, capacity, status, notes) VALUES (?,?,?,?,?)",
    [name, String(b.kind || "Classroom"), int(b.capacity, 30), String(b.status || "Available"), b.notes || null]).lastInsertRowid;
  audit(req.user, "CREATE_ROOM", "timetable_room", id, { name });
  res.json(ok({ id }));
});
r.put("/api/academics/timetable/rooms/:id", requireAuth(MANAGE), (req, res) => {
  const room = get("SELECT * FROM timetable_rooms WHERE id=?", [req.params.id]);
  if (!room) return res.status(404).json(fail("Room not found", 404));
  const b = req.body || {};
  run("UPDATE timetable_rooms SET name=?, kind=?, capacity=?, status=?, notes=? WHERE id=?",
    [String(b.name || room.name).trim(), String(b.kind || room.kind), int(b.capacity, room.capacity), String(b.status || room.status), b.notes ?? room.notes, room.id]);
  audit(req.user, "UPDATE_ROOM", "timetable_room", room.id, { name: b.name || room.name });
  res.json(ok({}));
});
r.delete("/api/academics/timetable/rooms/:id", requireAuth(MANAGE), (req, res) => {
  const room = get("SELECT * FROM timetable_rooms WHERE id=?", [req.params.id]);
  if (!room) return res.status(404).json(fail("Room not found", 404));
  run("DELETE FROM timetable_rooms WHERE id=?", [room.id]);
  audit(req.user, "DELETE_ROOM", "timetable_room", room.id, { name: room.name });
  res.json(ok({}));
});

/* ---------- all-sections overview (attached design: All Sections tab) ---------- */
r.get("/api/academics/timetable/sections-overview", requireAuth(), (req, res) => {
  const s = loadSettings();
  const expected = (s.school_days || []).reduce((a, d) => a + (s.half_days?.[d] ?? s.periods_per_day), 0);
  const rows = all(`SELECT sec.id, sec.name, g.name grade, g.id grade_id, u.name class_teacher,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=sec.id AND st.status='Active') students,
      (SELECT COUNT(*) FROM timetable_slots t WHERE t.section_id=sec.id) slots,
      (SELECT COUNT(DISTINCT t.day) FROM timetable_slots t WHERE t.section_id=sec.id) days
    FROM sections sec JOIN grades g ON g.id=sec.grade_id LEFT JOIN users u ON u.id=sec.class_teacher_id
    ORDER BY g.order_no, sec.name`);
  res.json(ok({ sections: rows.map(x => ({ ...x, expected, coverage: expected ? Math.round((x.slots / expected) * 100) : 0 })), expected }));
});

/* ---------- teacher workload (live slots per teacher) ---------- */
r.get("/api/academics/timetable/workload", requireAuth(), (req, res) => {
  const teachers = all(`SELECT u.id, u.name, u.role FROM users u WHERE u.role IN ('Teacher','HOD') AND u.status='Active' ORDER BY u.name`);
  const perDay = {};
  for (const t of all(`SELECT teacher_id, day, COUNT(*) c FROM timetable_slots WHERE teacher_id IS NOT NULL GROUP BY teacher_id, day`))
    perDay[t.teacher_id] = { ...(perDay[t.teacher_id] || {}), [t.day]: t.c };
  const subjectsBy = {};
  for (const t of all(`SELECT ts.teacher_id, sub.name FROM teacher_subjects ts JOIN subjects sub ON sub.id=ts.subject_id GROUP BY ts.teacher_id, sub.id`))
    subjectsBy[t.teacher_id] = [...(subjectsBy[t.teacher_id] || []), t.name];
  const rows = teachers.map(t => {
    const days = perDay[t.id] || {};
    const periods = Object.values(days).reduce((a, x) => a + x, 0);
    return {
      id: t.id, name: t.name, role: t.role, periods,
      days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(d => days[d] || 0),
      subjects: subjectsBy[t.id] || [],
      sections: get(`SELECT COUNT(DISTINCT section_id) c FROM timetable_slots WHERE teacher_id=?`, [t.id]).c,
    };
  }).sort((a, b) => b.periods - a.periods || a.name.localeCompare(b.name));
  const maxPeriods = Math.max(1, ...rows.map(x => x.periods));
  res.json(ok({ teachers: rows, max_periods: maxPeriods, days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] }));
});

/* ---------- teacher directory + bulk upload ---------- */
r.get("/api/academics/timetable/teachers", requireAuth(), (req, res) => {
  const teachers = all(`SELECT u.id, u.name, u.email, u.phone, u.employee_id, u.role, u.status FROM users u
    WHERE u.role IN ('Teacher','HOD') ORDER BY u.status='Active' DESC, u.name`);
  const loadBy = Object.fromEntries(all(`SELECT teacher_id, COUNT(*) c FROM timetable_slots WHERE teacher_id IS NOT NULL GROUP BY teacher_id`).map(x => [x.teacher_id, x.c]));
  const subjBy = {};
  for (const t of all(`SELECT ts.teacher_id, sub.name FROM teacher_subjects ts JOIN subjects sub ON sub.id=ts.subject_id GROUP BY ts.teacher_id, sub.id`))
    subjBy[t.teacher_id] = [...(subjBy[t.teacher_id] || []), t.name];
  res.json(ok({
    teachers: teachers.map(t => ({ ...t, weekly_periods: loadBy[t.id] || 0, subjects: subjBy[t.id] || [] })),
    subjects: all("SELECT id, name FROM subjects ORDER BY name"),
  }));
});
r.post("/api/academics/timetable/teachers/bulk", requireAuth(MANAGE), (req, res) => {
  const csv = String(req.body?.csv || "").trim();
  if (!csv) return res.status(400).json(fail("Paste CSV rows: Name, Email, Phone, Subjects (one teacher per line)."));
  const lines = csv.split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^(name|full name)/i.test(l));
  const created = [], skipped = [];
  let n = get("SELECT COUNT(*) c FROM users WHERE employee_id LIKE 'TCH-%'").c;
  for (const line of lines) {
    // tolerate commas inside the subjects column when quoted; simple split otherwise
    const parts = line.split(/\s*[,|]\s*/);
    const [name, email, phone, ...rest] = parts;
    const subjectsRaw = rest.join(", ");
    if (!name || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { skipped.push({ line, reason: "Name and a valid email are required." }); continue; }
    if (get("SELECT id FROM users WHERE lower(email)=lower(?)", [email])) { skipped.push({ line, reason: "A user with this email already exists." }); continue; }
    n += 1;
    const empId = `TCH-${String(n).padStart(4, "0")}`;
    const id = run("INSERT INTO users (name, email, password_hash, role, branch, employee_id, phone, status) VALUES (?,?,?,?,?,?,?,'Active')",
      [name, email, hash("demo123"), "Teacher", "All HQ", empId, phone || null]).lastInsertRowid;
    // Optional subject allocations (match by name, ignore unknowns)
    if (subjectsRaw) {
      const wanted = subjectsRaw.split(/\s*[;|]\s*/).map(s => s.trim().toLowerCase()).filter(Boolean);
      const ids = all("SELECT id, lower(name) ln FROM subjects").filter(s => wanted.includes(s.ln)).map(s => s.id);
      for (const sid of ids) run("INSERT INTO teacher_subjects (teacher_id, subject_id) VALUES (?,?)", [id, sid]);
    }
    created.push({ name, email, employee_id: empId });
  }
  audit(req.user, "BULK_UPLOAD_TEACHERS", "user", 0, { created: created.length, skipped: skipped.length });
  res.json(ok({
    message: `${created.length} teacher${created.length === 1 ? "" : "s"} created${skipped.length ? ` · ${skipped.length} row(s) skipped` : ""}. Default password: demo123.`,
    created, skipped,
  }));
});

export default r;
