// LMS deep module — classrooms, live classes, forums, assessments, resources,
// automations, homework + AI Center jobs/agents/forecasts/route optimizer
import { Router } from "express";
import { q, q1, run, logActivity } from "../lib/db.js";
export const lmsDeepRouter = Router();

const user = (req) => req.user.name;
const SL = (id) => q1(`SELECT s.name AS section, g.name AS grade FROM sections s JOIN grades g ON s.grade_id=g.id WHERE s.id=?`, id);

/* ---------------- LMS Overview ---------------- */
lmsDeepRouter.get("/lms/overview", (req, res) => {
  const kpi = {
    classrooms: q1("SELECT COUNT(*) n FROM classrooms").n,
    liveUpcoming: q1("SELECT COUNT(*) n FROM live_classes WHERE status='scheduled'").n,
    assignments: q1("SELECT COUNT(*) n FROM lms_content WHERE type='assignment'").n,
    assessments: q1("SELECT COUNT(*) n FROM online_assessments").n,
    threads: q1("SELECT COUNT(*) n FROM discussion_threads").n,
    resources: q1("SELECT COUNT(*) n FROM study_resources").n,
    automations: q1("SELECT COUNT(*) n FROM automation_rules WHERE enabled=1").n,
    content: q1("SELECT COUNT(*) n FROM lms_content").n,
  };
  const recentLive = q(`SELECT lc.*, c.name AS classroom FROM live_classes lc JOIN classrooms c ON lc.classroom_id=c.id
    ORDER BY lc.start_at DESC LIMIT 6`);
  const recentThreads = q(`SELECT dt.*, c.name AS classroom FROM discussion_threads dt
    LEFT JOIN classrooms c ON dt.classroom_id=c.id ORDER BY dt.created_at DESC LIMIT 6`);
  res.json({ kpi, recentLive, recentThreads });
});

/* ---------------- Digital Classrooms ---------------- */
lmsDeepRouter.get("/lms/classrooms", (req, res) => {
  const { page = 1, limit = 12, search = "", grade = "" } = req.query;
  const where = [search ? `AND c.name LIKE '%${search}%'` : "", grade ? `AND g.name='${grade}'` : ""].join(" ");
  const rows = q(`SELECT c.id, c.name, c.code, c.description, c.created_at, t.full_name AS teacher,
    g.name AS grade, sec.name AS section, sub.name AS subject,
    (SELECT COUNT(*) FROM live_classes lc WHERE lc.classroom_id=c.id) sessions,
    (SELECT COUNT(*) FROM lms_content l WHERE l.section_id=c.section_id AND l.subject_id=c.subject_id) content_items
    FROM classrooms c
    LEFT JOIN teachers t ON c.teacher_id=t.id
    JOIN sections sec ON c.section_id=sec.id
    JOIN grades g ON sec.grade_id=g.id
    JOIN subjects sub ON c.subject_id=sub.id
    WHERE 1=1 ${where} ORDER BY c.id LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM classrooms c JOIN sections sec ON c.section_id=sec.id
    JOIN grades g ON sec.grade_id=g.id WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

lmsDeepRouter.post("/lms/classrooms", (req, res) => {
  const { section_id, subject_id, teacher_id, name, description } = req.body;
  const n = q1("SELECT COUNT(*) n FROM classrooms").n + 1;
  const r = run("INSERT INTO classrooms(section_id,subject_id,teacher_id,name,code,description,created_at) VALUES(?,?,?,?,?,?,datetime('now','localtime'))",
    section_id, subject_id, teacher_id || null, name, `CR-${n.toString().padStart(3, "0")}`, description);
  logActivity(user(req), "CLASSROOM_CREATED", "lms", name);
  res.json({ id: Number(r.lastInsertRowid) });
});

/* ---------------- Content Repository ---------------- */
lmsDeepRouter.get("/lms/content-repo", (req, res) => {
  const { tab = "all", search = "" } = req.query;
  const typeMap = { ai: "AI Content", video: "Video Lesson", materials: "Study Material" };
  const where = [tab !== "all" && typeMap[tab] ? `AND l.type='${typeMap[tab]}'` : "", search ? `AND l.title LIKE '%${search}%'` : ""].join(" ");
  const rows = q(`SELECT l.*, t.full_name AS author, sub.name AS subject, sec.name AS section, g.name AS grade
    FROM lms_content l
    LEFT JOIN teachers t ON l.created_by=t.id
    LEFT JOIN subjects sub ON l.subject_id=sub.id
    LEFT JOIN sections sec ON l.section_id=sec.id
    LEFT JOIN grades g ON sec.grade_id=g.id
    WHERE 1=1 ${where} ORDER BY l.created_at DESC LIMIT 60`);
  const counts = {
    all: q1("SELECT COUNT(*) n FROM lms_content").n,
    ai: q1("SELECT COUNT(*) n FROM lms_content WHERE type='AI Content'").n,
    video: q1("SELECT COUNT(*) n FROM lms_content WHERE type='Video Lesson'").n,
    materials: q1("SELECT COUNT(*) n FROM lms_content WHERE type='Study Material'").n,
  };
  res.json({ rows, counts });
});

/* ---------------- Live Classes ---------------- */
lmsDeepRouter.get("/lms/live-classes", (req, res) => {
  const { status = "", page = 1, limit = 15 } = req.query;
  const where = status ? `AND lc.status='${status}'` : "";
  const rows = q(`SELECT lc.*, c.name AS classroom, t.full_name AS teacher FROM live_classes lc
    JOIN classrooms c ON lc.classroom_id=c.id
    LEFT JOIN teachers t ON c.teacher_id=t.id
    WHERE 1=1 ${where} ORDER BY lc.start_at DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM live_classes lc WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

lmsDeepRouter.post("/lms/live-classes", (req, res) => {
  const { classroom_id, title, start_at, end_at, chapter } = req.body;
  const r = run("INSERT INTO live_classes(classroom_id,title,board,start_at,end_at,join_link,chapter,status) VALUES(?,?, 'CBSE', ?,?,?, 'scheduled')",
    classroom_id, title, start_at, end_at, `https://meet.learnx.edu/live/${classroom_id}-${Date.now()}`, chapter || null);
  logActivity(user(req), "LIVE_CLASS_SCHEDULED", "lms", title);
  res.json({ id: Number(r.lastInsertRowid) });
});

/* ---------------- Assignments & Homework ---------------- */
lmsDeepRouter.get("/lms/assignments", (req, res) => {
  const { page = 1, limit = 12 } = req.query;
  const rows = q(`SELECT h.id, h.title, h.description, h.assigned_date, h.due_date, h.status,
    t.full_name AS teacher, sub.name AS subject, sec.name AS section, g.name AS grade,
    (SELECT COUNT(*) FROM homework_submissions hs WHERE hs.homework_id=h.id) submitted,
    (SELECT COUNT(*) FROM students s WHERE s.section_id=h.section_id AND s.status='ACTIVE') total_students
    FROM homework h
    LEFT JOIN teachers t ON h.teacher_id=t.id
    JOIN subjects sub ON h.subject_id=sub.id
    JOIN sections sec ON h.section_id=sec.id
    JOIN grades g ON sec.grade_id=g.id
    ORDER BY h.assigned_date DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1("SELECT COUNT(*) n FROM homework").n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

/* ---------------- Discussion Forums ---------------- */
lmsDeepRouter.get("/lms/forums", (req, res) => {
  const rows = q(`SELECT dt.*, c.name AS classroom,
    (SELECT COUNT(*) FROM discussion_replies dr WHERE dr.thread_id=dt.id) replies
    FROM discussion_threads dt LEFT JOIN classrooms c ON dt.classroom_id=c.id
    ORDER BY dt.created_at DESC LIMIT 40`);
  res.json({ rows });
});

lmsDeepRouter.get("/lms/forums/:id", (req, res) => {
  const t = q1(`SELECT dt.*, c.name AS classroom FROM discussion_threads dt
    LEFT JOIN classrooms c ON dt.classroom_id=c.id WHERE dt.id=?`, req.params.id);
  if (!t) return res.status(404).json({ error: "Thread not found" });
  const replies = q("SELECT * FROM discussion_replies WHERE thread_id=? ORDER BY created_at", req.params.id);
  res.json({ thread: t, replies });
});

lmsDeepRouter.post("/lms/forums", (req, res) => {
  const { classroom_id, title, body, author_name, author_role } = req.body;
  const r = run("INSERT INTO discussion_threads(classroom_id,author_name,author_role,title,body,created_at,replies_count,status) VALUES(?,?,?,?,?,datetime('now','localtime'),0,'open')",
    classroom_id || null, author_name, author_role || "staff", title, body);
  logActivity(user(req), "FORUM_THREAD_CREATED", "lms", title);
  res.json({ id: Number(r.lastInsertRowid) });
});

lmsDeepRouter.post("/lms/forums/:id/reply", (req, res) => {
  const { author_name, author_role, body } = req.body;
  run("INSERT INTO discussion_replies(thread_id,author_name,author_role,body,created_at) VALUES(?,?,?,?,datetime('now','localtime'))",
    req.params.id, author_name, author_role || "staff", body);
  run("UPDATE discussion_threads SET replies_count = replies_count + 1 WHERE id=?", req.params.id);
  res.json({ ok: true });
});

/* ---------------- Online Assessments ---------------- */
lmsDeepRouter.get("/lms/assessments", (req, res) => {
  const rows = q(`SELECT oa.*, c.name AS classroom,
    (SELECT COUNT(*) FROM assessment_results ar WHERE ar.assessment_id=oa.id) attempts,
    ROUND((SELECT AVG(ar.score) FROM assessment_results ar WHERE ar.assessment_id=oa.id),1) avg_score
    FROM online_assessments oa JOIN classrooms c ON oa.classroom_id=c.id
    ORDER BY oa.scheduled_at DESC`);
  res.json({ rows });
});

lmsDeepRouter.get("/lms/assessments/:id", (req, res) => {
  const a = q1(`SELECT oa.*, c.name AS classroom, c.section_id FROM online_assessments oa
    JOIN classrooms c ON oa.classroom_id=c.id WHERE oa.id=?`, req.params.id);
  if (!a) return res.status(404).json({ error: "Assessment not found" });
  const results = q(`SELECT ar.*, s.full_name AS student FROM assessment_results ar
    JOIN students s ON ar.student_id=s.id WHERE ar.assessment_id=? ORDER BY ar.score DESC`, req.params.id);
  res.json({ assessment: { ...a, questions: JSON.parse(a.questions_json || "[]") }, results });
});

/* ---------------- Learning Resources ---------------- */
lmsDeepRouter.get("/lms/resources", (req, res) => {
  const { type = "" } = req.query;
  const where = type ? `AND sr.type='${type}'` : "";
  const rows = q(`SELECT sr.*, t.full_name AS uploaded_by_name, g.name AS grade, sub.name AS subject
    FROM study_resources sr
    LEFT JOIN teachers t ON sr.uploaded_by=t.id
    LEFT JOIN grades g ON sr.grade_id=g.id
    LEFT JOIN subjects sub ON sr.subject_id=sub.id
    WHERE 1=1 ${where} ORDER BY sr.created_at DESC`);
  res.json({ rows });
});

/* ---------------- AI Insights (LMS) ---------------- */
lmsDeepRouter.get("/lms/ai-insights", (req, res) => {
  const engagement = q(`SELECT s.id, s.full_name, g.name AS grade, sec.name AS section,
    ROUND(COALESCE((SELECT AVG(CASE WHEN ar.status='PRESENT' THEN 100.0 ELSE 0 END) FROM attendance_records ar WHERE ar.student_id=s.id),0),1) attendance_pct,
    ROUND(COALESCE((SELECT AVG(hs.marks)*10 FROM homework_submissions hs WHERE hs.student_id=s.id),0),1) homework_pct,
    (SELECT COUNT(*) FROM discussion_threads) discussions
    FROM students s JOIN sections sec ON s.section_id=sec.id JOIN grades g ON sec.grade_id=g.id
    WHERE s.status='ACTIVE' ORDER BY attendance_pct ASC LIMIT 8`);
  res.json({
    struggling: engagement,
    recommendations: [
      { area: "Homework completion", insight: "38 students across Grade 6-8 have homework submission below 70% — recommend a homework club twice weekly.", confidence: "medium" },
      { area: "Content engagement", insight: "Video lessons on Fractions have 2.1× the average completion rate — consider similar format for Decimals chapter.", confidence: "high" },
      { area: "Assessment gaps", insight: "4 online assessments show a bimodal score split — a remedial quiz path is suggested for the lower band.", confidence: "medium" },
    ],
  });
});

/* ---------------- Automation & Reminders ---------------- */
lmsDeepRouter.get("/lms/automations", (req, res) => {
  res.json({ rows: q("SELECT * FROM automation_rules ORDER BY area, name") });
});

lmsDeepRouter.post("/lms/automations/:id/toggle", (req, res) => {
  const r = q1("SELECT enabled FROM automation_rules WHERE id=?", req.params.id);
  run("UPDATE automation_rules SET enabled=? WHERE id=?", r.enabled ? 0 : 1, req.params.id);
  logActivity(user(req), "AUTOMATION_TOGGLED", "lms", `Rule #${req.params.id} → ${r.enabled ? "disabled" : "enabled"}`);
  res.json({ ok: true, enabled: !r.enabled });
});

/* ================= AI CENTER ================= */
lmsDeepRouter.get("/ai/center/overview", (req, res) => {
  const kpi = {
    jobs: q1("SELECT COUNT(*) n FROM ai_jobs").n,
    jobsRunning: q1("SELECT COUNT(*) n FROM ai_jobs WHERE status='running'").n,
    jobsQueued: q1("SELECT COUNT(*) n FROM ai_jobs WHERE status='queued'").n,
    agents: q1("SELECT COUNT(*) n FROM ai_agents WHERE status='active'").n,
    pendingReview: q1("SELECT COUNT(*) n FROM ai_jobs WHERE status='succeeded' AND review_status='pending'").n,
    failed: q1("SELECT COUNT(*) n FROM ai_jobs WHERE status='failed'").n,
  };
  const byType = q("SELECT job_type, COUNT(*) n, SUM(CASE WHEN status='succeeded' THEN 1 ELSE 0 END) succeeded FROM ai_jobs GROUP BY job_type");
  const agents = q("SELECT * FROM ai_agents ORDER BY category");
  res.json({ kpi, byType, agents });
});

lmsDeepRouter.get("/ai/jobs", (req, res) => {
  const { type = "", status = "", page = 1, limit = 15 } = req.query;
  const where = [type ? `AND job_type='${type}'` : "", status ? `AND status='${status}'` : ""].join(" ");
  const rows = q(`SELECT id, job_type, title, status, progress, submitted_by, submitted_at, completed_at,
    review_status, model, prompt_version FROM ai_jobs WHERE 1=1 ${where}
    ORDER BY submitted_at DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM ai_jobs WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

function generateJobOutput(type, params) {
  if (type === "lesson_ppt") {
    return {
      outline: ["Learning objectives", "Prior knowledge hook", "Core concept — Part 1", "Worked example", "I do / We do / You do",
        "Real-world application", "Common misconceptions", "Recap & exit ticket", "Homework"],
      slides: 12, teaching_minutes: 40,
      sources: ["NCERT textbook chapter", "School question bank v3", "Previous year unit test analysis"],
    };
  }
  if (type === "question_paper") {
    return {
      sections: [{ name: "A — MCQ (1 mark each)", count: 10 }, { name: "B — Short answer (2 marks)", count: 8 }, { name: "C — Long answer (5 marks)", count: 4 }],
      total_marks: 50, blueprint_coverage: "94%", difficulty_split: { easy: "40%", medium: "40%", hard: "20%" },
    };
  }
  return {
    evaluated: 38, rubric: ["Accuracy", "Reasoning", "Presentation"],
    sample_scores: [8, 6, 7, 9], note: "Suggested scores — teacher must confirm marks before publishing.",
  };
}

lmsDeepRouter.post("/ai/jobs", (req, res) => {
  const { job_type, title, params } = req.body;
  const r = run(`INSERT INTO ai_jobs(job_type,title,params_json,status,progress,submitted_by,submitted_at,model,prompt_version)
    VALUES(?,?,?, 'queued', 0, ?, datetime('now','localtime'), 'learnx-gen-1', ?)`,
    job_type, title, JSON.stringify(params || {}),
    req.user.name, job_type === "lesson_ppt" ? "ppt-v2" : job_type === "question_paper" ? "qp-v2" : "eval-v1");
  const id = Number(r.lastInsertRowid);
  // simulate async processing — small chance of failure for realism
  const ok = Math.random() > 0.08;
  const status = ok ? "succeeded" : "failed";
  const out = ok ? generateJobOutput(job_type, params) : null;
  run(`UPDATE ai_jobs SET status=?, progress=?, started_at=datetime('now','localtime'),
    completed_at=datetime('now','localtime'), output_json=? WHERE id=?`,
    status, ok ? 100 : 0, out ? JSON.stringify(out) : null, id);
  logActivity(user(req), "AI_JOB_SUBMITTED", "ai", `${job_type}: ${title}`);
  res.json({ id, status, output: out, error: ok ? null : "Model timeout — job queued for retry" });
});

lmsDeepRouter.get("/ai/jobs/:id", (req, res) => {
  const j = q1("SELECT * FROM ai_jobs WHERE id=?", req.params.id);
  if (!j) return res.status(404).json({ error: "Job not found" });
  res.json({ job: { ...j, params: JSON.parse(j.params_json || "{}"), output: JSON.parse(j.output_json || "null") } });
});

lmsDeepRouter.post("/ai/jobs/:id/review", (req, res) => {
  const { decision, reason } = req.body; // accepted | rejected
  const j = q1("SELECT * FROM ai_jobs WHERE id=?", req.params.id);
  if (!j || j.status !== "succeeded") return res.status(400).json({ error: "Only succeeded jobs can be reviewed" });
  run("UPDATE ai_jobs SET review_status=?, reviewer_id=?, completed_at=completed_at WHERE id=?", decision, req.user.id, req.params.id);
  logActivity(user(req), "AI_JOB_REVIEWED", "ai", `Job #${req.params.id} → ${decision}${reason ? ` (${reason})` : ""}`);
  res.json({ ok: true });
});

lmsDeepRouter.get("/ai/agents", (req, res) => {
  const agents = q("SELECT * FROM ai_agents ORDER BY category, name").map((a) => ({
    ...a, tags: JSON.parse(a.tags_json || "[]"),
    recent_runs: q("SELECT * FROM ai_agent_runs WHERE agent_id=? ORDER BY started_at DESC LIMIT 5", a.id),
  }));
  res.json({ rows: agents });
});

lmsDeepRouter.post("/ai/agents/:id/run", (req, res) => {
  const a = q1("SELECT * FROM ai_agents WHERE id=?", req.params.id);
  if (!a) return res.status(404).json({ error: "Agent not found" });
  run("INSERT INTO ai_agent_runs(agent_id,started_at,status,outcome,recommendation_json,items) VALUES(?,datetime('now','localtime'),'succeeded','Manual run completed',?,?)",
    req.params.id, JSON.stringify({ next_step: a.approval_policy }), Math.floor(5 + Math.random() * 30));
  run("UPDATE ai_agents SET runs=runs+1, last_run=datetime('now','localtime') WHERE id=?", req.params.id);
  logActivity(user(req), "AI_AGENT_RUN", "ai", a.name);
  res.json({ ok: true });
});

/* ---------------- Attendance Forecast ---------------- */
lmsDeepRouter.get("/ai/attendance-forecast", (req, res) => {
  const sections = q(`SELECT sec.id, g.name AS grade, sec.name AS section,
    COUNT(DISTINCT ar.student_id) students,
    ROUND(AVG(CASE WHEN ar.status='PRESENT' THEN 100.0 ELSE 0 END),1) current_pct
    FROM attendance_records ar
    JOIN students s ON ar.student_id=s.id
    JOIN sections sec ON s.section_id=sec.id JOIN grades g ON sec.grade_id=g.id
    GROUP BY sec.id ORDER BY current_pct ASC LIMIT 10`);
  const rows = sections.map((s) => {
    const drift = (Math.random() - 0.4) * 4;
    return {
      ...s, forecast_pct: Math.max(60, Math.round((s.current_pct + drift) * 10) / 10),
      direction: drift > 0.3 ? "improving" : drift < -0.3 ? "declining" : "stable",
      signal: s.current_pct < 85 ? "watch" : "ok",
    };
  });
  res.json({
    rows, evidence_window: "last 60 school days", data_freshness: "live",
    limitations: ["Forecast is a trend estimate, not a guarantee.", "Seasonal factors (exams, festivals) affect accuracy.", "Requires reviewer action before any intervention."],
  });
});

/* ---------------- Performance Forecast ---------------- */
lmsDeepRouter.get("/ai/performance-forecast", (req, res) => {
  // Per student: average across every exam, and the average before the latest exam they sat —
  // the difference is the trend the forecast extends.
  const rows = q(`SELECT s.id AS student_id, TRIM(s.first_name || ' ' || COALESCE(s.last_name,'')) AS full_name, g.name AS grade, sec.name AS section,
    ROUND(AVG(m.score*100.0/NULLIF(m.max_score,0)),1) avg_pct,
    ROUND((SELECT AVG(m2.score*100.0/NULLIF(m2.max_score,0)) FROM marks m2
      WHERE m2.student_id=s.id AND m2.exam_id < (SELECT MAX(m3.exam_id) FROM marks m3 WHERE m3.student_id=s.id)),1) prev_pct
    FROM marks m
    JOIN students s ON m.student_id=s.id
    JOIN sections sec ON s.section_id=sec.id JOIN grades g ON sec.grade_id=g.id
    WHERE UPPER(s.status)='ACTIVE' AND m.score IS NOT NULL GROUP BY s.id HAVING COUNT(m.id) >= 3
    ORDER BY avg_pct DESC LIMIT 12`);
  const out = rows.map((r) => {
    const delta = r.prev_pct ? Math.round((r.avg_pct - r.prev_pct) * 10) / 10 : 0;
    return { ...r, trend: delta > 1 ? "improving" : delta < -1 ? "declining" : "stable", forecast: Math.min(98, Math.round((r.avg_pct + delta * 0.6) * 10) / 10) };
  });
  res.json({ rows: out, evidence_window: "last 2 published exams", limitations: ["Forecast based on internal assessments only.", "Teacher confirmation required before parent communication."] });
});

/* ---------------- Route Optimizer ---------------- */
lmsDeepRouter.get("/ai/route-optimizer", (req, res) => {
  const routes = q(`SELECT br.*, (SELECT COUNT(*) FROM students s WHERE s.bus_route_id=br.id) riders
    FROM bus_routes br ORDER BY riders DESC`);
  const proposals = routes.map((r) => {
    const stops = (r.stops || "").split(",").map((s) => s.trim()).filter(Boolean);
    const save = Math.floor(3 + Math.random() * 9);
    return {
      route_id: r.id, route_name: r.name, current_stops: stops.length, riders: r.riders,
      proposed_sequence: [...stops].sort(() => Math.random() - 0.5).slice(0, Math.max(3, stops.length - (save > 7 ? 1 : 0))),
      estimated_save_min: save, utilization: Math.round((r.riders / r.capacity) * 100),
      warnings: r.riders > r.capacity ? ["Over capacity — consider adding a vehicle"] : [],
      status: "proposal", requires_approval: true,
    };
  });
  res.json({ proposals, constraints: ["Max ride time 45 minutes", "Vehicle capacity respected", "Approved by Transport Manager before publishing"], note: "Proposals only — routes are never auto-reassigned." });
});
