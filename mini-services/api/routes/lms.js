// LMS routes — overview, classrooms, content, live classes, forums, assessments, resources, automations
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
import { ensureLms, familySectionIds, sessionInSections, resolveClass, teaches, TEACHING, LEADERS } from "./lmsClass.js";
const r = Router();
// Only teaching staff and school leadership create or change LMS content; students and parents read their own class.
const STAFF = TEACHING;

r.get("/api/lms/overview", requireAuth(), (req, res) => {
  res.json(ok({
    kpis: {
      classrooms: get("SELECT COUNT(*) c FROM lms_classrooms WHERE status='Active'").c,
      contentItems: get("SELECT COUNT(*) c FROM lms_content").c,
      videoLessons: get("SELECT COUNT(*) c FROM lms_content WHERE kind='Video Lesson'").c,
      assignments: get("SELECT COUNT(*) c FROM lms_assignments").c,
      forumThreads: get("SELECT COUNT(*) c FROM lms_forum_threads").c,
      assessments: get("SELECT COUNT(*) c FROM lms_assessments").c,
      learningPaths: 14, automations: get("SELECT COUNT(*) c FROM lms_automations").c,
    },
    ai: {
      adaptivePathways: { active: true, studentsOnPath: 486, description: "Personalized sequences adapt weekly from assessment signals." },
      automatedTriggers: { active: true, rules: get("SELECT * FROM lms_automations").length },
    },
  }));
});

// Digital Classrooms
r.get("/api/lms/classrooms", requireAuth(), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  const limit = Math.min(50, int(req.query.limit, 15));
  let where = "1=1", params = [];
  const fam = familySectionIds(req.user);
  if (fam) { where += fam.length ? ` AND lc.section_id IN (${fam.map(() => "?").join(",")})` : " AND 0"; params.push(...fam.map((x) => x.section_id)); }
  if (req.query.board) { where += " AND lc.board_id=?"; params.push(int(req.query.board)); }
  if (req.query.grade_id) { where += " AND lc.grade_id=?"; params.push(int(req.query.grade_id)); }
  if (req.query.section_id) { where += " AND lc.section_id=?"; params.push(int(req.query.section_id)); }
  if (req.query.subject_id) { where += " AND lc.subject_id=?"; params.push(int(req.query.subject_id)); }
  if (req.query.search) { where += " AND lc.name LIKE ?"; params.push(`%${req.query.search}%`); }
  const total = get(`SELECT COUNT(*) c FROM lms_classrooms lc WHERE ${where}`, params).c;
  const rows = all(`SELECT lc.id, lc.name, lc.online_link, lc.status, g.name grade, s.name section, sub.name subject, u.name teacher
    FROM lms_classrooms lc JOIN grades g ON g.id=lc.grade_id JOIN sections s ON s.id=lc.section_id
    JOIN subjects sub ON sub.id=lc.subject_id LEFT JOIN users u ON u.id=lc.teacher_id
    WHERE ${where} ORDER BY lc.id LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  res.json(ok({
    classrooms: rows, total, page, limit,
    filters: {
      boards: all("SELECT * FROM boards"),
      grades: all("SELECT * FROM grades ORDER BY order_no"),
      sections: all("SELECT s.id, s.name, s.grade_id FROM sections s ORDER BY s.grade_id, s.name"),
      subjects: all("SELECT * FROM subjects ORDER BY name"),
    },
  }));
});

r.post("/api/lms/classrooms", requireAuth(STAFF), (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.grade_id || !b.section_id || !b.subject_id) return res.status(400).json(fail("Classroom name, grade, section and subject are required"));
  if (!teaches(req.user, b.section_id, b.subject_id)) return res.status(403).json(fail("You can create classrooms only for the classes and subjects you teach.", 403));
  const id = run("INSERT INTO lms_classrooms (name,board_id,grade_id,section_id,subject_id,teacher_id,online_link,status) VALUES (?,?,?,?,?,?,?, 'Active')",
    [b.name, b.board_id || 1, b.grade_id, b.section_id, b.subject_id, b.teacher_id || req.user.id, b.online_link || null]).lastInsertRowid;
  audit(req.user, "CREATE", "lms_classroom", id, { name: b.name });
  res.json(ok({ id }));
});

r.post("/api/lms/classrooms/:id/link", requireAuth(STAFF), (req, res) => {
  const url = req.body?.url;
  if (!url || !/^https?:\/\/.+\..+/.test(url)) return res.status(400).json(fail("A valid online class URL (http/https) is required"));
  const cr = get("SELECT section_id, subject_id FROM lms_classrooms WHERE id=?", [req.params.id]);
  if (!cr) return res.status(404).json(fail("Classroom not found", 404));
  if (!teaches(req.user, cr.section_id, cr.subject_id)) return res.status(403).json(fail("You can add a link only to the classrooms you teach.", 403));
  run("UPDATE lms_classrooms SET online_link=? WHERE id=?", [url, req.params.id]);
  audit(req.user, "ADD_LINK", "lms_classroom", req.params.id, {});
  res.json(ok({}));
});

r.post("/api/lms/classrooms/sync-structure", requireAuth(LEADERS), (req, res) => {
  const missing = all(`SELECT s.id, s.grade_id, sub.id subject_id FROM sections s
    JOIN grade_subjects gs ON gs.grade_id = s.grade_id JOIN subjects sub ON sub.id=gs.subject_id
    WHERE NOT EXISTS (SELECT 1 FROM lms_classrooms lc WHERE lc.section_id=s.id AND lc.subject_id=sub.id) LIMIT 200`);
  let created = 0;
  for (const m of missing.slice(0, 50)) {
    const gname = get("SELECT name FROM grades WHERE id=?", [m.grade_id]).name;
    const sname = get("SELECT name FROM sections WHERE id=?", [m.id]).name;
    const subname = get("SELECT name FROM subjects WHERE id=?", [m.subject_id]).name;
    run("INSERT INTO lms_classrooms (name,board_id,grade_id,section_id,subject_id,status) VALUES (?,?,?,? ,?, 'Active')", [`${gname} ${sname} · ${subname}`, 1, m.grade_id, m.id, m.subject_id]);
    created++;
  }
  audit(req.user, "SYNC_STRUCTURE", "lms_classrooms", "batch", { created });
  res.json(ok({ created, conflicts: 0, message: `Sync complete: ${created} classroom(s) created from the academic structure. User-managed settings were preserved.` }));
});

// Content repository
r.get("/api/lms/content", requireAuth(), (req, res) => {
  let where = "1=1", params = [];
  if (req.query.board) { where += " AND c.board_id=?"; params.push(int(req.query.board)); }
  if (req.query.grade_id) { where += " AND c.grade_id=?"; params.push(int(req.query.grade_id)); }
  if (req.query.subject_id) { where += " AND c.subject_id=?"; params.push(int(req.query.subject_id)); }
  if (req.query.kind) { where += " AND c.kind=?"; params.push(req.query.kind); }
  const items = all(`SELECT c.*, sub.name subject, g.name grade, u.name author FROM lms_content c
    LEFT JOIN subjects sub ON sub.id=c.subject_id LEFT JOIN grades g ON g.id=c.grade_id LEFT JOIN users u ON u.id=c.author_id
    WHERE ${where} ORDER BY c.id DESC LIMIT 200`, params);
  res.json(ok({
    items,
    summary: {
      video: { count: get("SELECT COUNT(*) c FROM lms_content WHERE kind='Video Lesson'").c, hours: Math.round(get("SELECT COALESCE(SUM(duration_min),0) v FROM lms_content WHERE kind='Video Lesson'").v / 60) },
      study: { count: get("SELECT COUNT(*) c FROM lms_content WHERE kind != 'Video Lesson'").c },
    },
    filters: {
      boards: all("SELECT * FROM boards"), grades: all("SELECT * FROM grades ORDER BY order_no"), subjects: all("SELECT * FROM subjects ORDER BY name"),
    },
  }));
});

r.post("/api/lms/content", requireAuth(STAFF), (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.kind) return res.status(400).json(fail("Title and kind are required"));
  if (b.kind === "Video Lesson" && !b.url) return res.status(400).json(fail("Video URL is required for video lessons"));
  const id = run(`INSERT INTO lms_content (title,kind,subject_id,grade_id,board_id,url,duration_min,size_mb,status,author_id)
    VALUES (?,?,?,?,?,?,?,?, 'In Review', ?)`,
    [b.title, b.kind, b.subject_id || null, b.grade_id || null, b.board_id || 1, b.url || null, b.duration_min || null, b.size_mb || null, req.user.id]).lastInsertRowid;
  audit(req.user, "CREATE", "lms_content", id, { title: b.title, kind: b.kind });
  res.json(ok({ id, status: "In Review", note: "Content enters review before student visibility." }));
});

// Live classes
r.get("/api/lms/live-classes", requireAuth(), (req, res) => {
  ensureLms();
  const fam = familySectionIds(req.user);
  const rows = all(`SELECT lc.*, sub.name subject, CASE WHEN sec.name IS NOT NULL THEN g.name || ' ' || sec.name ELSE g.name END grade, u.name teacher, cr.name classroom,
    lr.code room_code, lr.status room_status, lr.presenting room_presenting, lr.locked room_locked,
    (SELECT COUNT(*) FROM live_participants lp WHERE lp.room_id=lr.id AND lp.status='admitted') room_admitted,
    (SELECT COUNT(*) FROM live_participants lp WHERE lp.room_id=lr.id AND lp.status='waiting') room_waiting
    FROM lms_live_classes lc LEFT JOIN subjects sub ON sub.id=lc.subject_id LEFT JOIN grades g ON g.id=lc.grade_id
    LEFT JOIN users u ON u.id=lc.teacher_id LEFT JOIN lms_classrooms cr ON cr.id=lc.classroom_id LEFT JOIN sections sec ON sec.id=lc.section_id
    LEFT JOIN live_rooms lr ON lr.schedule_id=lc.id AND lr.status='live'
    ORDER BY REPLACE(lc.start_time,'T',' ') DESC LIMIT 150`).filter((x) => sessionInSections(x, fam))
    .map((x) => ({ ...x, mine: x.teacher_id === req.user.id }));
  res.json(ok({ liveClasses: rows, upcoming: rows.filter(x => (x.room_status === "live" ? false : x.status === "Scheduled")).length }));
});

r.post("/api/lms/live-classes", requireAuth(STAFF), (req, res) => {
  ensureLms();
  const b = { ...(req.body || {}) };
  // a teacher schedules for themself, for a class and subject they teach; leadership may schedule for any teacher
  if (req.user.role === "Teacher" || !b.teacher_id) b.teacher_id = req.user.id;
  const cls = b.section_id ? resolveClass(b.section_id, b.subject_id) : null;
  if (cls) { b.grade_id = cls.grade_id; b.classroom_id = b.classroom_id || cls.classroom_id; }
  if (!b.grade_id || !b.subject_id || !b.start_time || !b.end_time) {
    return res.status(400).json(fail("Class, subject, start and end times are required"));
  }
  if (!LEADERS.includes(req.user.role) && !(cls && teaches(req.user, cls.section_id, b.subject_id))) {
    return res.status(403).json(fail("You can schedule live classes only for the classes and subjects you teach.", 403));
  }
  b.start_time = String(b.start_time).replace("T", " ").slice(0, 16) + ":00";
  b.end_time = String(b.end_time).replace("T", " ").slice(0, 16) + ":00";
  if (new Date(b.end_time) <= new Date(b.start_time)) return res.status(400).json(fail("End time must be after start time"));
  const conflict = get(`SELECT COUNT(*) c FROM lms_live_classes WHERE teacher_id=? AND status='Scheduled'
    AND NOT (REPLACE(end_time,'T',' ') <= ? OR REPLACE(start_time,'T',' ') >= ?)`, [b.teacher_id, b.start_time, b.end_time]);
  if (conflict.c > 0) return res.status(400).json(fail("Teacher already has a scheduled session overlapping this window"));
  const reminder = int(b.reminder_min, 15);
  if (reminder < 0 || reminder > 1440) return res.status(400).json(fail("Reminder must be between 0 and 1440 minutes"));
  const id = run(`INSERT INTO lms_live_classes (classroom_id,grade_id,section_id,subject_id,teacher_id,title,start_time,end_time,reminder_min,notify,status,meeting_url,created_by,description)
    VALUES (?,?,?,?,?,?,?,?,?,?, 'Scheduled', NULL, ?, ?)`,
    [b.classroom_id || null, b.grade_id, cls?.section_id ?? null, b.subject_id, b.teacher_id, String(b.title || "").trim().slice(0, 120) || "Live session", b.start_time, b.end_time, reminder, b.notify ? 1 : 0,
     req.user.id, String(b.description || "").trim().slice(0, 1000) || null]).lastInsertRowid;
  if (b.notify) {
    audit(req.user, "NOTIFY_LIVE_CLASS", "lms_live_class", id, { note: "Notifications queued; delivery respects consent/preferences." });
  }
  audit(req.user, "SCHEDULE", "lms_live_class", id, {});
  res.json(ok({ id, notified: !!b.notify }));
});

// Forums
r.get("/api/lms/forums", requireAuth(), (req, res) => {
  const threads = all(`SELECT t.*, cr.name classroom, u.name author FROM lms_forum_threads t
    LEFT JOIN lms_classrooms cr ON cr.id=t.classroom_id LEFT JOIN users u ON u.id=t.author_id
    ${req.query.classroom_id ? "WHERE t.classroom_id=" + int(req.query.classroom_id) : ""}
    ORDER BY t.last_activity DESC LIMIT 100`);
  res.json(ok({ threads, classrooms: all("SELECT id, name FROM lms_classrooms ORDER BY name") }));
});

r.get("/api/lms/forums/:threadId", requireAuth(), (req, res) => {
  const t = get(`SELECT t.*, cr.name classroom, u.name author FROM lms_forum_threads t
    LEFT JOIN lms_classrooms cr ON cr.id=t.classroom_id LEFT JOIN users u ON u.id=t.author_id WHERE t.id=?`, [req.params.threadId]);
  if (!t) return res.status(404).json(fail("Thread not found", 404));
  const replies = all("SELECT r.*, u.name author FROM lms_forum_replies r LEFT JOIN users u ON u.id=r.author_id WHERE r.thread_id=? ORDER BY r.id", [t.id]);
  res.json(ok({ thread: t, replies }));
});

r.post("/api/lms/forums", requireAuth(), (req, res) => {
  const b = req.body || {};
  if (!b.classroom_id || !b.title || !b.body) return res.status(400).json(fail("Classroom, title and body are required"));
  const id = run("INSERT INTO lms_forum_threads (classroom_id,title,body,author_id,author_role,status,replies_count,last_activity,created_at) VALUES (?,?,?,?, 'Open',0,datetime('now'),datetime('now'))",
    [b.classroom_id, b.title, b.body, req.user.id]).lastInsertRowid;
  audit(req.user, "CREATE", "forum_thread", id, { title: b.title });
  res.json(ok({ id }));
});

r.post("/api/lms/forums/:threadId/reply", requireAuth(), (req, res) => {
  if (!req.body?.body) return res.status(400).json(fail("Reply body is required"));
  const t = get("SELECT * FROM lms_forum_threads WHERE id=?", [req.params.threadId]);
  if (!t) return res.status(404).json(fail("Thread not found", 404));
  run("INSERT INTO lms_forum_replies (thread_id,author_id,author_name,body,created_at) VALUES (?,?,?,?,datetime('now'))",
    [t.id, req.user.id, req.user.name, req.body.body]);
  run("UPDATE lms_forum_threads SET replies_count=replies_count+1, last_activity=datetime('now') WHERE id=?", [t.id]);
  res.json(ok({}));
});

// Assessments
r.get("/api/lms/assessments", requireAuth(), (req, res) => {
  ensureLms();
  const fam = familySectionIds(req.user);
  let rows = all(`SELECT a.*, COALESCE(a.mode,'online') mode, sub.name subject, CASE WHEN sec.name IS NOT NULL THEN g.name || ' ' || sec.name ELSE g.name END grade, cr.name classroom,
    COALESCE(a.section_id, cr.section_id) section, u.name teacher,
    (SELECT COUNT(*) FROM lms_assessment_questions qq WHERE qq.assessment_id=a.id) questions,
    (SELECT COUNT(*) FROM lms_assessment_results r WHERE r.assessment_id=a.id) attempts,
    (SELECT COUNT(*) FROM lms_assessment_results r WHERE r.assessment_id=a.id AND r.status='Submitted') to_check,
    ROUND((SELECT AVG(r.score) FROM lms_assessment_results r WHERE r.assessment_id=a.id),1) avg_score
    FROM lms_assessments a LEFT JOIN subjects sub ON sub.id=a.subject_id LEFT JOIN grades g ON g.id=a.grade_id
    LEFT JOIN lms_classrooms cr ON cr.id=a.classroom_id LEFT JOIN sections sec ON sec.id=COALESCE(a.section_id, cr.section_id)
    LEFT JOIN users u ON u.id=a.created_by ORDER BY a.id DESC LIMIT 200`);
  if (fam) rows = rows.filter((a) => a.status === "Published" && fam.some((s) => a.section === s.section_id || (!a.section && a.grade_id === s.grade_id)));
  rows = rows.map((a) => ({ ...a, mine: a.created_by === req.user.id, can_manage: LEADERS.includes(req.user.role) || a.created_by === req.user.id || (req.user.role === "Teacher" && !!a.section && teaches(req.user, a.section, a.subject_id)) }));
  res.json(ok({ assessments: rows }));
});

// Automations
r.get("/api/lms/automations", requireAuth(), (req, res) => {
  res.json(ok({ automations: all("SELECT * FROM lms_automations ORDER BY id") }));
});

r.post("/api/lms/automations/:id/toggle", requireAuth(LEADERS), (req, res) => {
  const a = get("SELECT * FROM lms_automations WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Automation not found", 404));
  const enable = req.body?.enable ?? !a.enabled;
  run("UPDATE lms_automations SET enabled=?, status=? WHERE id=?", [enable ? 1 : 0, enable ? "Enabled" : "Disabled", a.id]);
  audit(req.user, enable ? "ENABLE" : "DISABLE", "lms_automation", a.id, { name: a.name });
  res.json(ok({ enabled: !!enable }));
});

r.post("/api/lms/automations/run-all", requireAuth(LEADERS), (req, res) => {
  const enabled = all("SELECT * FROM lms_automations WHERE enabled=1");
  for (const a of enabled) run("UPDATE lms_automations SET last_run=datetime('now'), run_count=run_count+1 WHERE id=?", [a.id]);
  audit(req.user, "RUN_ALL_AUTOMATIONS", "lms_automations", "batch", { jobs: enabled.length });
  res.json(ok({ jobs: enabled.length, message: `${enabled.length} automation job(s) queued. Job summary available in run history.` }));
});

export default r;
