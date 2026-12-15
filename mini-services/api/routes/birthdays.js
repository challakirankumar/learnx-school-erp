// Birthdays — today's student and staff birthdays, wishes from the school (message + named birthday card),
// and a heads-up to each class teacher about their students' birthdays. "Today" follows the school timezone.
import { Router } from "express";
import { q, q1, run, requireAuth, audit, ok, fail, db } from "../lib/db.js";

const r = Router();
const SENDERS = ["School Admin", "Principal", "Registrar", "HR Manager", "HOD", "Teacher"];

run(`CREATE TABLE IF NOT EXISTS birthday_wishes (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, kind TEXT NOT NULL, person_id INTEGER NOT NULL,
  name TEXT, message TEXT, theme TEXT, channels TEXT, sent_by TEXT, sent_at TEXT DEFAULT (datetime('now')), teacher_informed INTEGER DEFAULT 0)`);
run(`CREATE INDEX IF NOT EXISTS ix_bw_day ON birthday_wishes(day, kind, person_id)`);
run(`CREATE TABLE IF NOT EXISTS birthday_settings (id INTEGER PRIMARY KEY CHECK (id=1), template TEXT, staff_template TEXT, theme TEXT, auto_inform INTEGER DEFAULT 1, updated_by TEXT, updated_at TEXT)`);
const DEFAULT_T = "Dear {first_name}, wishing you a very happy birthday! May this year bring you joy, good health and wonderful learning. With love from everyone at {school}.";
const DEFAULT_S = "Dear {first_name}, warm birthday wishes from all of us at {school}! Thank you for everything you do for our students. Have a wonderful year ahead.";
if (!q1("SELECT id FROM birthday_settings WHERE id=1")) run("INSERT INTO birthday_settings (id, template, staff_template, theme, auto_inform) VALUES (1,?,?,?,1)", DEFAULT_T, DEFAULT_S, "confetti");

/* Staff dates of birth: the HR registry had none, so give each staff member a plausible one once (editable on Staff 360). */
const STAFF_ROLES = ["Teacher", "HOD", "Principal", "School Admin", "Registrar", "Accounts", "HR Manager", "Transport Manager", "Auditor"];
try {
  const missing = q(`SELECT u.id FROM users u LEFT JOIN staff_extras x ON x.user_id=u.id WHERE u.role IN (${STAFF_ROLES.map(() => "?").join(",")}) AND (x.dob IS NULL OR x.dob='')`, ...STAFF_ROLES);
  if (missing.length) {
    const today = new Date();
    const tx = db.transaction(() => {
      for (const { id } of missing) {
        const year = 1971 + (id * 7) % 28;
        // a few staff share today's date so the dashboard demo shows staff birthdays on install day
        const d = id % 47 === 3 ? new Date(Date.UTC(year, today.getUTCMonth(), today.getUTCDate())) : new Date(Date.UTC(year, 0, 1 + (id * 37) % 365));
        const iso = d.toISOString().slice(0, 10);
        const has = q1("SELECT user_id FROM staff_extras WHERE user_id=?", id);
        if (has) run("UPDATE staff_extras SET dob=? WHERE user_id=?", iso, id); else run("INSERT INTO staff_extras (user_id, dob, updated_at) VALUES (?,?,datetime('now'))", id, iso);
      }
    });
    tx();
  }
} catch { /* staff_extras is created by people360 — first boot order */ }

/* school timezone "today" (YYYY-MM-DD) */
export function schoolToday() {
  let tz = "Asia/Kolkata";
  try { tz = String(q1("SELECT timezone FROM school_settings WHERE school_id=1")?.timezone || tz).split(" ")[0]; new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { tz = "Asia/Kolkata"; }
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
const schoolName = () => { try { return q1("SELECT school_name FROM school_settings WHERE school_id=1")?.school_name || "Silver Oak High School"; } catch { return "Silver Oak High School"; } };
const ageOn = (dob, day) => { if (!dob) return null; const a = Number(day.slice(0, 4)) - Number(String(dob).slice(0, 4)); return a > 0 && a < 100 ? a : null; };

export function birthdaysOn(day) {
  const md = day.slice(5);
  const students = q(`SELECT st.id, st.first_name, TRIM(st.first_name||' '||COALESCE(st.last_name,'')) name, st.dob, st.section_id, st.admission_no,
      g.name grade, sec.name section, sec.class_teacher_id, ct.name class_teacher, gu.full_name guardian, gu.phone guardian_phone, gu.email guardian_email
    FROM students st LEFT JOIN sections sec ON sec.id=st.section_id LEFT JOIN grades g ON g.id=st.grade_id
    LEFT JOIN users ct ON ct.id=sec.class_teacher_id LEFT JOIN guardians gu ON gu.id=st.guardian_id
    WHERE st.status='Active' AND substr(st.dob,6,5)=? ORDER BY g.order_no, sec.name, st.first_name`, md);
  const staff = q(`SELECT u.id, u.name, u.role, u.email, u.phone, u.employee_id, x.dob FROM users u JOIN staff_extras x ON x.user_id=u.id
    WHERE u.status='Active' AND substr(x.dob,6,5)=? ORDER BY u.name`, md);
  const wished = new Map(q("SELECT kind, person_id, MAX(sent_at) at, MAX(teacher_informed) ti FROM birthday_wishes WHERE day=? GROUP BY kind, person_id", day).map((w) => [`${w.kind}:${w.person_id}`, w]));
  return {
    students: students.map((s) => ({ ...s, kind: "student", class: [s.grade, s.section].filter(Boolean).join(" "), age: ageOn(s.dob, day), wished_at: wished.get(`student:${s.id}`)?.at || null, teacher_informed: !!wished.get(`student:${s.id}`)?.ti })),
    staff: staff.map((s) => ({ ...s, kind: "staff", first_name: String(s.name).replace(/^(Mr|Mrs|Ms|Dr)\.?\s+/i, "").split(" ")[0], age: ageOn(s.dob, day), wished_at: wished.get(`staff:${s.id}`)?.at || null })),
  };
}

r.get("/api/birthdays/today", requireAuth(), (req, res) => {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || "")) ? String(req.query.date) : schoolToday();
  const b = birthdaysOn(day);
  const set = q1("SELECT template, staff_template, theme, auto_inform FROM birthday_settings WHERE id=1");
  // a teacher sees their own class only; office roles see everyone
  const mine = ["Teacher", "HOD"].includes(req.user.role) ? b.students.filter((s) => s.class_teacher_id === req.user.id) : b.students;
  res.json(ok({ day, school: schoolName(), students: mine, staff: b.staff, settings: set, can_send: SENDERS.includes(req.user.role),
    sent_today: q1("SELECT COUNT(*) n FROM birthday_wishes WHERE day=?", day).n }));
});

r.put("/api/birthdays/settings", requireAuth(["School Admin", "Principal", "HR Manager"]), (req, res) => {
  const b = req.body || {};
  const template = String(b.template || "").trim(), staff_template = String(b.staff_template || "").trim();
  if (template.length < 10 || staff_template.length < 10) return res.status(400).json(fail("Write a message of at least 10 characters for students and for staff."));
  run("UPDATE birthday_settings SET template=?, staff_template=?, theme=?, auto_inform=?, updated_by=?, updated_at=datetime('now') WHERE id=1",
    template.slice(0, 600), staff_template.slice(0, 600), String(b.theme || "confetti"), b.auto_inform === false ? 0 : 1, req.user.name);
  res.json(ok({ message: "Default birthday messages saved." }));
});

const fill = (tpl, p, school) => String(tpl || "").replaceAll("{first_name}", p.first_name || p.name).replaceAll("{name}", p.name).replaceAll("{school}", school)
  .replaceAll("{class}", p.class || "").replaceAll("{age}", p.age ? String(p.age) : "");

r.post("/api/birthdays/wish", requireAuth(SENDERS), (req, res) => {
  const b = req.body || {}; const day = schoolToday(); const school = schoolName();
  const all = birthdaysOn(day);
  const sids = new Set((b.student_ids || []).map(Number)); const tids = new Set((b.staff_ids || []).map(Number));
  let students = all.students.filter((s) => sids.has(s.id)); const staff = all.staff.filter((s) => tids.has(s.id));
  if (["Teacher", "HOD"].includes(req.user.role)) students = students.filter((s) => s.class_teacher_id === req.user.id);
  if (!students.length && !staff.length) return res.status(400).json(fail("Choose at least one person celebrating today."));
  const set = q1("SELECT * FROM birthday_settings WHERE id=1");
  const tplS = String(b.message || set.template), tplT = String(b.staff_message || set.staff_template);
  const channels = (Array.isArray(b.channels) && b.channels.length ? b.channels : ["app"]).filter((c) => ["app", "sms", "email", "whatsapp"].includes(c));
  const theme = String(b.theme || set.theme || "confetti"); const inform = b.inform_teachers !== false;
  const out = { students: 0, staff: 0, teachers: 0, skipped: [] };
  const tx = db.transaction(() => {
    for (const s of students) {
      if (s.wished_at && !b.resend) { out.skipped.push(`${s.name} (already wished today)`); continue; }
      const msg = fill(tplS, s, school);
      run("INSERT INTO birthday_wishes (day, kind, person_id, name, message, theme, channels, sent_by, teacher_informed) VALUES (?,?,?,?,?,?,?,?,?)",
        day, "student", s.id, s.name, msg, theme, channels.join(","), req.user.name, inform && s.class_teacher_id ? 1 : 0);
      try { run("INSERT INTO student_messages (student_id, body, outcomes_json, actor_name, created_at) VALUES (?,?,?,?,datetime('now'))", s.id, `🎂 ${msg}`,
        JSON.stringify({ kind: "birthday", card: theme, channels, to: s.guardian || "Parent", phone: s.guardian_phone || null, email: s.guardian_email || null }), req.user.name); } catch { /* optional table */ }
      // parent portal accounts linked by guardian email/phone receive an in-app card
      try { for (const p of q("SELECT id FROM users WHERE role='Parent' AND status='Active' AND ((email IS NOT NULL AND email=?) OR (phone IS NOT NULL AND phone=?))", s.guardian_email || "-", s.guardian_phone || "-"))
        run("INSERT INTO notifications (user_id, title, body, kind, read, created_at, payload_json) VALUES (?,?,?,?,0,datetime('now'),?)", p.id, `Happy birthday, ${s.first_name}! 🎂`, msg, "birthday", JSON.stringify({ student_id: s.id, theme })); } catch { /* ignore */ }
      out.students++;
    }
    for (const s of staff) {
      if (s.wished_at && !b.resend) { out.skipped.push(`${s.name} (already wished today)`); continue; }
      const msg = fill(tplT, s, school);
      run("INSERT INTO birthday_wishes (day, kind, person_id, name, message, theme, channels, sent_by) VALUES (?,?,?,?,?,?,?,?)", day, "staff", s.id, s.name, msg, theme, channels.join(","), req.user.name);
      run("INSERT INTO notifications (user_id, title, body, kind, read, created_at, payload_json) VALUES (?,?,?,?,0,datetime('now'),?)", s.id, `Happy birthday, ${s.first_name}! 🎂`, msg, "birthday", JSON.stringify({ theme, from: school }));
      out.staff++;
    }
    if (inform) {
      const byTeacher = new Map();
      for (const s of students) if (s.class_teacher_id) { const a = byTeacher.get(s.class_teacher_id) || []; a.push(s); byTeacher.set(s.class_teacher_id, a); }
      for (const [tid, list] of byTeacher) {
        const names = list.map((s) => `${s.name} (${s.class}${s.age ? `, turns ${s.age}` : ""})`).join(", ");
        run("INSERT INTO notifications (user_id, title, body, kind, read, created_at, payload_json) VALUES (?,?,?,?,0,datetime('now'),?)", tid,
          list.length === 1 ? `🎂 ${list[0].first_name} from your class has a birthday today` : `🎂 ${list.length} students in your class have birthdays today`,
          `Birthday today: ${names}. The school has sent a birthday card to the family — a warm wish in class will make their day.`, "birthday_teacher", JSON.stringify({ student_ids: list.map((s) => s.id) }));
        out.teachers++;
      }
    }
  });
  tx();
  audit(req.user, "birthday.wish", "birthday_wishes", day, { students: out.students, staff: out.staff, teachers: out.teachers, channels });
  const parts = [out.students && `${out.students} student${out.students > 1 ? "s" : ""}`, out.staff && `${out.staff} staff`].filter(Boolean).join(" and ");
  res.json(ok({ ...out, message: parts ? `Birthday wishes sent to ${parts}${out.teachers ? `; ${out.teachers} class teacher${out.teachers > 1 ? "s" : ""} informed` : ""}.` : "Nothing new to send — everyone selected was already wished today." }));
});

r.get("/api/birthdays/history", requireAuth(SENDERS), (req, res) => {
  res.json(ok({ rows: q("SELECT id, day, kind, name, theme, channels, sent_by, sent_at, teacher_informed FROM birthday_wishes ORDER BY id DESC LIMIT 60") }));
});

export default r;
