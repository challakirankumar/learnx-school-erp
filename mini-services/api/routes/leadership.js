// Academic leadership (Smart Timetable → Class teachers & HODs): the Admin or Principal allots a class teacher
// (and optional co-class teacher) to every grade-section, a head of department to every subject, and a head to
// every school department. Suggestions come from the live timetable (who teaches that class most).
import { Router } from "express";
import { q, q1, run, requireAuth, audit, ok, fail, db } from "../lib/db.js";

const r = Router();
const LEAD = ["School Admin", "Principal"];
const STAFFROLES = ["Teacher", "HOD", "Principal", "School Admin", "Registrar", "Accounts", "HR Manager", "Transport Manager"];

run(`CREATE TABLE IF NOT EXISTS section_co_teachers (section_id INTEGER PRIMARY KEY, user_id INTEGER, assigned_by TEXT, assigned_at TEXT)`);
run(`CREATE TABLE IF NOT EXISTS subject_hods (subject_id INTEGER PRIMARY KEY, user_id INTEGER, deputy_id INTEGER, assigned_by TEXT, assigned_at TEXT)`);
run(`CREATE TABLE IF NOT EXISTS department_heads (department_id INTEGER PRIMARY KEY, user_id INTEGER, assigned_by TEXT, assigned_at TEXT)`);
run(`CREATE TABLE IF NOT EXISTS leadership_log (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, target TEXT, from_name TEXT, to_name TEXT, by_name TEXT, at TEXT DEFAULT (datetime('now')))`);

/* seed subject HODs once from HOD-role users and the teacher who teaches each subject most */
try {
  if (!q1("SELECT COUNT(*) n FROM subject_hods").n) {
    const hods = q("SELECT id FROM users WHERE role='HOD' AND status='Active' ORDER BY id");
    const subs = q(`SELECT ts.subject_id, ts.teacher_id, COUNT(*) n FROM timetable_slots ts JOIN users u ON u.id=ts.teacher_id WHERE ts.teacher_id IS NOT NULL GROUP BY ts.subject_id, ts.teacher_id ORDER BY ts.subject_id, n DESC`);
    const top = new Map(); for (const s of subs) if (!top.has(s.subject_id)) top.set(s.subject_id, s.teacher_id);
    const core = q("SELECT id FROM subjects WHERE category IN ('Core','Language') ORDER BY id");
    core.forEach((s, i) => { const uid = hods[i]?.id || top.get(s.id); if (uid) run("INSERT OR IGNORE INTO subject_hods (subject_id, user_id, assigned_by, assigned_at) VALUES (?,?,?,datetime('now'))", s.id, uid, "System (seed)"); });
  }
} catch { /* tables not ready on first boot */ }

const uname = (id) => (id ? q1("SELECT name FROM users WHERE id=?", id)?.name : null) || null;
const log = (kind, target, from, to, by) => run("INSERT INTO leadership_log (kind, target, from_name, to_name, by_name) VALUES (?,?,?,?,?)", kind, target, from || "—", to || "—", by);

r.get("/api/academics/leadership", requireAuth(), (req, res) => {
  const sections = q(`SELECT s.id, g.name grade, g.order_no, s.name section, s.class_teacher_id, ct.name class_teacher, co.user_id co_teacher_id, cu.name co_teacher,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students,
      (SELECT COUNT(*) FROM timetable_slots t WHERE t.section_id=s.id AND t.teacher_id=s.class_teacher_id) ct_periods
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users ct ON ct.id=s.class_teacher_id
    LEFT JOIN section_co_teachers co ON co.section_id=s.id LEFT JOIN users cu ON cu.id=co.user_id ORDER BY g.order_no, s.name`);
  const subjects = q(`SELECT sub.id, sub.name, sub.category, h.user_id hod_id, hu.name hod, h.deputy_id, du.name deputy,
      (SELECT COUNT(DISTINCT teacher_id) FROM teacher_subjects ts WHERE ts.subject_id=sub.id) teachers,
      (SELECT COUNT(*) FROM timetable_slots t WHERE t.subject_id=sub.id) periods
    FROM subjects sub LEFT JOIN subject_hods h ON h.subject_id=sub.id LEFT JOIN users hu ON hu.id=h.user_id LEFT JOIN users du ON du.id=h.deputy_id ORDER BY sub.category, sub.name`);
  const departments = q(`SELECT d.id, d.name, d.code, dh.user_id head_id, hu.name head,
      (SELECT COUNT(*) FROM employee_profiles ep WHERE ep.department_id=d.id) staff
    FROM departments d LEFT JOIN department_heads dh ON dh.department_id=d.id LEFT JOIN users hu ON hu.id=dh.user_id ORDER BY d.id`);
  const people = q(`SELECT id, name, role, employee_id FROM users WHERE status='Active' AND role IN (${STAFFROLES.map(() => "?").join(",")}) ORDER BY name`, ...STAFFROLES);
  const subjOf = {}; for (const x of q("SELECT DISTINCT ts.teacher_id, sub.name FROM teacher_subjects ts JOIN subjects sub ON sub.id=ts.subject_id")) (subjOf[x.teacher_id] ||= []).push(x.name);
  const ctOf = {}; for (const s of sections) if (s.class_teacher_id) (ctOf[s.class_teacher_id] ||= []).push(`${s.grade} ${s.section}`);
  const loadOf = Object.fromEntries(q("SELECT teacher_id, COUNT(*) n FROM timetable_slots WHERE teacher_id IS NOT NULL GROUP BY teacher_id").map((x) => [x.teacher_id, x.n]));
  const hodOf = {}; for (const s of subjects) if (s.hod_id) (hodOf[s.hod_id] ||= []).push(s.name);
  res.json(ok({
    can_edit: LEAD.includes(req.user.role),
    sections, subjects, departments,
    people: people.map((p) => ({ ...p, subjects: subjOf[p.id] || [], class_of: ctOf[p.id] || [], hod_of: hodOf[p.id] || [], periods: loadOf[p.id] || 0 })),
    stats: { sections: sections.length, with_ct: sections.filter((s) => s.class_teacher_id).length, subjects: subjects.length, with_hod: subjects.filter((s) => s.hod_id).length,
      departments: departments.length, with_head: departments.filter((d) => d.head_id).length, double_ct: Object.values(ctOf).filter((a) => a.length > 1).length },
    history: q("SELECT * FROM leadership_log ORDER BY id DESC LIMIT 25"),
  }));
});

r.put("/api/academics/leadership/class-teacher", requireAuth(LEAD), (req, res) => {
  const b = req.body || {}; const sid = Number(b.section_id);
  const sec = q1("SELECT s.id, s.name, g.name grade, s.class_teacher_id FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?", sid);
  if (!sec) return res.status(404).json(fail("Section not found."));
  const tid = b.teacher_id ? Number(b.teacher_id) : null; const co = b.co_teacher_id ? Number(b.co_teacher_id) : null;
  if (tid && !q1("SELECT id FROM users WHERE id=? AND status='Active'", tid)) return res.status(400).json(fail("Choose an active staff member."));
  if (tid && co && tid === co) return res.status(400).json(fail("Class teacher and co-class teacher must be different people."));
  const label = `${sec.grade} ${sec.name}`;
  if (tid) {
    const other = q1("SELECT s.id, g.name grade, s.name FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.class_teacher_id=? AND s.id<>?", tid, sid);
    if (other && !b.move) return res.status(409).json({ ...fail(`${uname(tid)} is already class teacher of ${other.grade} ${other.name}. Move them to ${label}? ${other.grade} ${other.name} will then need a new class teacher.`, 409), conflict: { section_id: other.id, label: `${other.grade} ${other.name}` } });
    if (other && b.move) { run("UPDATE sections SET class_teacher_id=NULL WHERE id=?", other.id); log("class_teacher", `${other.grade} ${other.name}`, uname(tid), null, req.user.name); }
  }
  const tx = db.transaction(() => {
    if (sec.class_teacher_id !== tid) { run("UPDATE sections SET class_teacher_id=? WHERE id=?", tid, sid); log("class_teacher", label, uname(sec.class_teacher_id), uname(tid), req.user.name); }
    try { run("UPDATE teacher_subjects SET is_class_teacher=CASE WHEN teacher_id=? THEN 1 ELSE 0 END WHERE section_id=?", tid || -1, sid); } catch { /* optional */ }
    const prevCo = q1("SELECT user_id FROM section_co_teachers WHERE section_id=?", sid)?.user_id || null;
    if ("co_teacher_id" in b && prevCo !== co) {
      if (co) run("INSERT OR REPLACE INTO section_co_teachers (section_id, user_id, assigned_by, assigned_at) VALUES (?,?,?,datetime('now'))", sid, co, req.user.name);
      else run("DELETE FROM section_co_teachers WHERE section_id=?", sid);
      log("co_class_teacher", label, uname(prevCo), uname(co), req.user.name);
    }
  });
  tx();
  if (tid) try { run("INSERT INTO notifications (user_id, title, body, kind, read, created_at) VALUES (?,?,?,?,0,datetime('now'))", tid, `You are class teacher of ${label}`, `${req.user.name} allotted you as class teacher of ${label}. Attendance, remarks and parent contact for this class now come to you.`, "leadership"); } catch { /* ignore */ }
  audit(req.user, "leadership.class_teacher", "sections", sid, { teacher_id: tid, co_teacher_id: co });
  res.json(ok({ message: tid ? `${uname(tid)} is now class teacher of ${label}.` : `${label} has no class teacher now.` }));
});

/* fill empty sections: the teacher with most periods in that class who is not class teacher elsewhere */
r.post("/api/academics/leadership/auto-class-teachers", requireAuth(LEAD), (req, res) => {
  const empty = q("SELECT s.id, g.name grade, s.name FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.class_teacher_id IS NULL ORDER BY g.order_no, s.name");
  const busy = new Set(q("SELECT class_teacher_id id FROM sections WHERE class_teacher_id IS NOT NULL").map((x) => x.id));
  const done = [], none = [];
  for (const s of empty) {
    const pick = q("SELECT teacher_id, COUNT(*) n FROM timetable_slots WHERE section_id=? AND teacher_id IS NOT NULL GROUP BY teacher_id ORDER BY n DESC", s.id).find((x) => !busy.has(x.teacher_id));
    if (!pick) { none.push(`${s.grade} ${s.name}`); continue; }
    run("UPDATE sections SET class_teacher_id=? WHERE id=?", pick.teacher_id, s.id); busy.add(pick.teacher_id);
    log("class_teacher", `${s.grade} ${s.name}`, null, uname(pick.teacher_id), `${req.user.name} (auto)`); done.push(`${s.grade} ${s.name}`);
  }
  audit(req.user, "leadership.auto_ct", "sections", "", { done: done.length });
  res.json(ok({ assigned: done.length, unassigned: none, message: empty.length ? `${done.length} of ${empty.length} empty sections got a class teacher.${none.length ? ` No free teacher teaches ${none.join(", ")}.` : ""}` : "Every section already has a class teacher." }));
});

r.put("/api/academics/leadership/subject-hod", requireAuth(LEAD), (req, res) => {
  const b = req.body || {}; const sub = q1("SELECT id, name FROM subjects WHERE id=?", Number(b.subject_id));
  if (!sub) return res.status(404).json(fail("Subject not found."));
  const uid = b.user_id ? Number(b.user_id) : null; const dep = b.deputy_id ? Number(b.deputy_id) : null;
  if (uid && dep && uid === dep) return res.status(400).json(fail("Head and deputy must be different people."));
  const prev = q1("SELECT user_id FROM subject_hods WHERE subject_id=?", sub.id)?.user_id || null;
  if (uid || dep) run("INSERT OR REPLACE INTO subject_hods (subject_id, user_id, deputy_id, assigned_by, assigned_at) VALUES (?,?,?,?,datetime('now'))", sub.id, uid, dep, req.user.name);
  else run("DELETE FROM subject_hods WHERE subject_id=?", sub.id);
  if (prev !== uid) log("subject_hod", sub.name, uname(prev), uname(uid), req.user.name);
  if (uid) try { run("INSERT INTO notifications (user_id, title, body, kind, read, created_at) VALUES (?,?,?,?,0,datetime('now'))", uid, `You are Head of ${sub.name}`, `${req.user.name} allotted you as Head of Department for ${sub.name}. Lesson plans, question papers and syllabus coverage for ${sub.name} come to you for review.`, "leadership"); } catch { /* ignore */ }
  audit(req.user, "leadership.subject_hod", "subjects", sub.id, { user_id: uid, deputy_id: dep });
  res.json(ok({ message: uid ? `${uname(uid)} heads ${sub.name}.` : `${sub.name} has no head of department now.` }));
});

r.put("/api/academics/leadership/department-head", requireAuth(LEAD), (req, res) => {
  const b = req.body || {}; const d = q1("SELECT id, name FROM departments WHERE id=?", Number(b.department_id));
  if (!d) return res.status(404).json(fail("Department not found."));
  const uid = b.user_id ? Number(b.user_id) : null; const prev = q1("SELECT user_id FROM department_heads WHERE department_id=?", d.id)?.user_id || null;
  if (uid) run("INSERT OR REPLACE INTO department_heads (department_id, user_id, assigned_by, assigned_at) VALUES (?,?,?,datetime('now'))", d.id, uid, req.user.name);
  else run("DELETE FROM department_heads WHERE department_id=?", d.id);
  if (prev !== uid) log("department_head", d.name, uname(prev), uname(uid), req.user.name);
  audit(req.user, "leadership.department_head", "departments", d.id, { user_id: uid });
  res.json(ok({ message: uid ? `${uname(uid)} heads the ${d.name} department.` : `${d.name} has no head now.` }));
});

export default r;
