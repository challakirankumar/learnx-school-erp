// LearnX API — Module A: Curriculum Coverage & Syllabus Tracker
// RBAC: Admin/Principal everything; HOD own department's subjects; Teacher own grade-section-subject.
import { Router } from "express";
import { q, q1, run, logActivity } from "../lib/db.js";
import { isAcademicAdmin, hodSubjectIds, teacherScope, canViewCoverage, auditLog } from "../lib/permissions.js";
import { coverageTree, rollupFromUnits, paceAnalysis, todayStr, daysBetween } from "../lib/coverage_calc.js";

const r = Router();

const CURRENT_AY = () => q1("SELECT id FROM academic_years WHERE is_current=1").id;

/* ---------------------------------- overview ---------------------------------- */
// Executive dashboard: KPI cards, grade × subject heatmap, planned-vs-actual trend, top delayed
r.get("/overview", (req, res) => {
  const ay = CURRENT_AY();
  const plans = q(`SELECT p.*, g.name AS grade, g.level, s.name AS subject, s.id AS subject_id
                   FROM syllabus_plans p JOIN grades g ON g.id=p.grade_id JOIN subjects s ON s.id=p.subject_id
                   WHERE p.academic_year_id=? ORDER BY g.level, s.name`, ay);
  const visible = filterPlansByRole(req.user, plans);

  const perSubject = [];
  const today = todayStr();
  const delayedTopics = [];
  for (const p of visible) {
    // one representative tree per plan aggregated across its sections
    const sections = q(`SELECT DISTINCT cs.section_id FROM class_subjects cs
                        JOIN sections s ON s.id=cs.section_id JOIN grades g ON g.id=s.grade_id
                        WHERE g.id=? AND cs.subject_id=?`, p.grade_id, p.subject_id);
    let agg = { planned: 0, used: 0, completed: 0, total: 0, delayed: 0, inProgress: 0, notStarted: 0, deferred: 0 };
    let pace = { plannedPct: 0, actualPct: 0, paceDays: 0, atRisk: false, projectionNote: "" };
    for (const sec of sections) {
      const tree = coverageTree({ planId: p.id, sectionId: sec.section_id });
      if (!tree) continue;
      const ru = tree.rollup;
      for (const k of Object.keys(agg)) agg[k] += ru[k] || 0;
      const pa = paceAnalysis(tree);
      pace.actualPct += pa.actualPct; pace.plannedPct += pa.plannedPct; pace.paceDays += pa.paceDays;
      pace.atRisk = pace.atRisk || pa.atRisk;
      for (const u of tree.units)
        for (const ch of u.chapters)
          for (const t of ch.topics)
            if (t.status === "Delayed")
              delayedTopics.push({
                grade: p.grade, subject: p.subject, topic: t.title, chapter: ch.title,
                planned_end: t.planned_end, periods_used: t.periods_used, planned_periods: t.planned_periods,
                remark: t.remark, section: sectionName(sec.section_id),
              });
    }
    const n = Math.max(1, sections.length);
    pace.actualPct = Math.round(pace.actualPct / n * 10) / 10;
    pace.plannedPct = Math.round(pace.plannedPct / n * 10) / 10;
    pace.paceDays = Math.round(pace.paceDays / n);
    perSubject.push({
      plan_id: p.id, grade: p.grade, level: p.level, subject: p.subject, subject_id: p.subject_id, status: p.status,
      sections: sections.length, ...agg,
      pct: agg.planned ? Math.min(100, Math.round((agg.used / agg.planned) * 1000) / 10) : 0,
      ...pace,
    });
  }

  // KPIs
  const totalTopics = perSubject.reduce((a, s) => a + s.total, 0);
  const completed = perSubject.reduce((a, s) => a + s.completed, 0);
  const delayed = perSubject.reduce((a, s) => a + s.delayed, 0);
  const atRiskCount = perSubject.filter((s) => s.atRisk).length;
  const plannedAll = perSubject.reduce((a, s) => a + s.planned, 0);
  const usedAll = perSubject.reduce((a, s) => a + s.used, 0);
  const overallPct = plannedAll ? Math.round((usedAll / plannedAll) * 1000) / 10 : 0;
  const onTrack = totalTopics - completed - delayed;

  // grade × subject heatmap matrix
  const heatmap = [];
  const grades = [...new Set(perSubject.map((s) => s.grade))].sort((a, b) => parseInt(a.replace(/\D/g, "")) - parseInt(b.replace(/\D/g, "")));
  const subjectsList = [...new Set(perSubject.map((s) => s.subject))];
  for (const g of grades) {
    heatmap.push({
      grade: g,
      cells: subjectsList
        .map((sub) => {
          const e = perSubject.find((x) => x.grade === g && x.subject === sub);
          return e ? { subject: sub, pct: e.pct, delayed: e.delayed, atRisk: e.atRisk, plan_id: e.plan_id } : null;
        })
        .filter(Boolean),
    });
  }

  // weekly planned vs actual trend (school weeks since Jun 1)
  const trend = weeklyTrend(visible);

  // top delayed list
  delayedTopics.sort((a, b) => (a.planned_end < b.planned_end ? -1 : 1));
  res.json({
    kpis: { overallPct, completed, totalTopics, delayed, atRiskCount, onTrack },
    perSubject, heatmap: { grades, subjects: subjectsList, rows: heatmap }, trend,
    topDelayed: delayedTopics.slice(0, 12),
    counts: { plans: visible.length },
  });
});

function sectionName(sectionId) {
  const r2 = q1(`SELECT s.name AS section, g.name AS grade FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, sectionId);
  return r2 ? `${r2.grade}-${r2.section}` : "";
}

function filterPlansByRole(user, plans) {
  if (isAcademicAdmin(user)) return plans;
  if (user.role === "HOD") {
    const subs = hodSubjectIds(user);
    return plans.filter((p) => subs.includes(p.subject_id));
  }
  if (user.role === "TEACHER") {
    const scope = teacherScope(user);
    const ok = new Set(scope.map((s) => `${s.section_id}`));
    return plans.filter((p) => {
      const secs = q(`SELECT DISTINCT cs.section_id FROM class_subjects cs
                      JOIN sections s ON s.id=cs.section_id JOIN grades g ON g.id=s.grade_id
                      WHERE g.id=? AND cs.subject_id=?`, p.grade_id, p.subject_id);
      return secs.some((s) => ok.has(`${s.section_id}`));
    });
  }
  return [];
}

function weeklyTrend(plans) {
  // aggregate coverage logs by ISO week vs planned pace (approximation from schedules)
  const points = [];
  const start = new Date("2026-06-01");
  const now = new Date();
  let weekStart = new Date(start);
  let wi = 0;
  const logs = q(`SELECT cl.log_date, cl.periods_used FROM coverage_logs cl
                  JOIN syllabus_nodes n ON n.id=cl.node_id WHERE cl.log_date >= '2026-06-01'`);
  const planned = q(`SELECT cs.planned_start, cs.planned_end, n.planned_periods FROM coverage_schedules cs
                     JOIN syllabus_nodes n ON n.id=cs.node_id WHERE cs.planned_start >= '2026-06-01'`);
  while (weekStart < now && wi < 24) {
    const weekEnd = new Date(weekStart.getTime() + 6 * 86400000);
    const actual = logs
      .filter((l) => l.log_date >= weekStart.toISOString().slice(0, 10) && l.log_date <= weekEnd.toISOString().slice(0, 10))
      .reduce((a, l) => a + l.periods_used, 0);
    const plan = planned
      .filter((p) => p.planned_start <= weekEnd.toISOString().slice(0, 10) && p.planned_end >= weekStart.toISOString().slice(0, 10))
      .reduce((a, p) => a + p.planned_periods / 4, 0); // rough weekly share
    points.push({ week: `W${wi + 1}`, label: weekStart.toISOString().slice(5, 10), actual: Math.round(actual), planned: Math.round(plan) });
    weekStart = new Date(weekStart.getTime() + 7 * 86400000);
    wi += 1;
  }
  return points;
}

/* ------------------------------- plans (setup) ------------------------------- */
r.get("/plans", (req, res) => {
  const ay = CURRENT_AY();
  let plans = q(`SELECT p.*, g.name AS grade, g.level, s.name AS subject,
                 (SELECT name FROM users WHERE id=p.created_by) AS created_by_name,
                 (SELECT name FROM users WHERE id=p.approved_by) AS approved_by_name,
                 (SELECT COUNT(*) FROM syllabus_nodes n WHERE n.plan_id=p.id AND n.node_type='CHAPTER') AS chapters,
                 (SELECT COUNT(*) FROM syllabus_nodes n WHERE n.plan_id=p.id AND n.node_type='TOPIC') AS topics,
                 (SELECT SUM(planned_periods) FROM syllabus_nodes n WHERE n.plan_id=p.id AND n.node_type='TOPIC') AS total_periods
                 FROM syllabus_plans p JOIN grades g ON g.id=p.grade_id JOIN subjects s ON s.id=p.subject_id
                 WHERE p.academic_year_id=? ORDER BY g.level, s.name`, ay);
  plans = filterPlansByRole(req.user, plans);
  const { status, grade, subject, search } = req.query;
  let rows = plans;
  if (status) rows = rows.filter((p) => p.status.toLowerCase() === String(status).toLowerCase());
  if (grade) rows = rows.filter((p) => p.level === parseInt(grade));
  if (subject) rows = rows.filter((p) => p.subject === subject);
  if (search) {
    const s = search.toLowerCase();
    rows = rows.filter((p) => p.subject.toLowerCase().includes(s) || p.grade.toLowerCase().includes(s));
  }
  // pagination
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 20);
  const total = rows.length;
  rows = rows.slice((page - 1) * limit, page * limit);
  res.json({ rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
});

r.get("/plans/:id", (req, res) => {
  const tree = coverageTree({ planId: parseInt(req.params.id), sectionId: req.query.section_id ? parseInt(req.query.section_id) : null });
  if (!tree) return res.status(404).json({ error: "Plan not found" });
  const p = tree.plan;
  if (!canViewCoverage(req.user, firstSectionOfGrade(p.grade_id), p.subject_id))
    return res.status(403).json({ error: "You do not have access to this subject's coverage" });
  const versions = q("SELECT * FROM plan_versions WHERE plan_id=? ORDER BY version DESC", p.id);
  res.json({ ...tree, versions });
});

function firstSectionOfGrade(gradeId) {
  const s = q1("SELECT id FROM sections WHERE grade_id=? LIMIT 1", gradeId);
  return s ? s.id : null;
}

// create plan with chapters/topics (manual entry)
r.post("/plans", (req, res) => {
  if (!canManagePlans(req.user)) return res.status(403).json({ error: "Only Admin, Principal or HOD can create syllabus plans" });
  const { grade_id, subject_id, term = "Full Year", chapters = [] } = req.body;
  if (!grade_id || !subject_id) return res.status(400).json({ error: "grade_id and subject_id are required" });
  const ay = CURRENT_AY();
  const exists = q1("SELECT id FROM syllabus_plans WHERE academic_year_id=? AND grade_id=? AND subject_id=? AND version=1", ay, grade_id, subject_id);
  if (exists) return res.status(409).json({ error: "A plan already exists for this grade + subject this year" });
  run(`INSERT INTO syllabus_plans(school_id,academic_year_id,grade_id,subject_id,term,version,status,created_by,created_at)
       VALUES(1,?,?,?,?,1,'Draft',?,datetime('now','localtime'))`, ay, grade_id, subject_id, term, req.user.id);
  const pid = q1("SELECT MAX(id) AS id FROM syllabus_plans").id;
  for (let ci = 0; ci < chapters.length; ci++) {
    const ch = chapters[ci];
    run(`INSERT INTO syllabus_nodes(plan_id,parent_id,node_type,title,learning_outcomes,planned_periods,sequence_no,assessment_linked)
         VALUES(?,NULL,'CHAPTER',?,?,?,?)`, pid, ch.title, ch.learning_outcomes || "", ch.planned_periods || 6, ci + 1, ch.assessment_linked || null);
    const chid = q1("SELECT MAX(id) AS id FROM syllabus_nodes").id;
    for (let ti = 0; ti < (ch.topics || []).length; ti++) {
      const t = ch.topics[ti];
      run(`INSERT INTO syllabus_nodes(plan_id,parent_id,node_type,title,learning_outcomes,planned_periods,sequence_no,assessment_linked)
           VALUES(?,?,'TOPIC',?,?,?,?)`, pid, chid, t.title, t.learning_outcomes || "", t.planned_periods || 2, ti + 1, ch.assessment_linked || null);
    }
  }
  auditLog(req.user, "CREATE", "coverage", `Created syllabus plan (grade ${grade_id}, subject ${subject_id}, ${chapters.length} chapters)`);
  res.json({ id: pid, ok: true });
});

function canManagePlans(user) {
  return isAcademicAdmin(user) || user.role === "HOD";
}

// workflow: submit → approve → lock; replan (new version with reason)
r.post("/plans/:id/:action", (req, res) => {
  const pid = parseInt(req.params.id);
  const action = req.params.action;
  const plan = q1("SELECT * FROM syllabus_plans WHERE id=?", pid);
  if (!plan) return res.status(404).json({ error: "Plan not found" });
  if (!canManagePlans(req.user)) return res.status(403).json({ error: "Not allowed" });
  const reason = req.body?.reason || "";

  if (action === "submit") {
    if (plan.status !== "Draft") return res.status(400).json({ error: "Only Draft plans can be submitted" });
    run("UPDATE syllabus_plans SET status='Submitted', updated_at=datetime('now','localtime') WHERE id=?", pid);
    auditLog(req.user, "SUBMIT", "coverage", `Submitted syllabus plan #${pid} for approval`);
  } else if (action === "approve") {
    if (!isAcademicAdmin(req.user)) return res.status(403).json({ error: "Only Admin/Principal can approve" });
    if (plan.status !== "Submitted") return res.status(400).json({ error: "Plan must be Submitted before approval" });
    run("UPDATE syllabus_plans SET status='Approved', approved_by=?, approved_at=datetime('now','localtime'), updated_at=datetime('now','localtime') WHERE id=?", req.user.id, pid);
    auditLog(req.user, "APPROVE", "coverage", `Approved syllabus plan #${pid}`);
  } else if (action === "lock") {
    if (!isAcademicAdmin(req.user)) return res.status(403).json({ error: "Only Admin/Principal can lock" });
    run("UPDATE syllabus_plans SET status='Locked', updated_at=datetime('now','localtime') WHERE id=?", pid);
    auditLog(req.user, "LOCK", "coverage", `Locked syllabus plan #${pid}`);
  } else if (action === "replan") {
    if (!reason) return res.status(400).json({ error: "A reason is mandatory for re-planning" });
    // snapshot current version
    const nodes = q("SELECT * FROM syllabus_nodes WHERE plan_id=? ORDER BY node_type, sequence_no", pid);
    run("INSERT INTO plan_versions(plan_id,version,snapshot,reason,created_by,created_at) VALUES(?,?,?,?,?,datetime('now','localtime'))",
      pid, plan.version, JSON.stringify(nodes), reason, req.user.id);
    run("UPDATE syllabus_plans SET version=version+1, status='Draft', updated_at=datetime('now','localtime') WHERE id=?", pid);
    auditLog(req.user, "REPLAN", "coverage", `Re-planned syllabus plan #${pid} → v${plan.version + 1}: ${reason}`);
  } else if (action === "schedule") {
    // (re)build coverage schedules for all sections of this grade+subject
    const sections = q(`SELECT DISTINCT cs.section_id FROM class_subjects cs JOIN sections s ON s.id=cs.section_id
                        WHERE s.grade_id=? AND cs.subject_id=?`, plan.grade_id, plan.subject_id);
    const chapters = q("SELECT * FROM syllabus_nodes WHERE plan_id=? AND node_type='CHAPTER' ORDER BY sequence_no", pid);
    const holidays = q("SELECT event_date, end_date FROM calendar_events WHERE type IN ('HOLIDAY','EXAM') AND academic_year_id=?", plan.academic_year_id);
    let created = 0;
    for (const sec of sections) {
      run("DELETE FROM coverage_schedules WHERE section_id=? AND node_id IN (SELECT id FROM syllabus_nodes WHERE plan_id=?)", sec.section_id, pid);
      const days1 = schoolDays("2026-06-01", "2026-09-24", holidays);
      const days2 = schoolDays("2026-10-12", "2027-03-10", holidays);
      const half = Math.ceil(chapters.length / 2);
      const sets = [
        { days: days1, chs: chapters.slice(0, half) },
        { days: days2, chs: chapters.slice(half) },
      ];
      for (const { days, chs } of sets) {
        if (!days.length || !chs.length) continue;
        const totalPp = chs.reduce((a, c) => a + (c.planned_periods || 1), 0);
        let cursor = 0;
        for (const ch of chs) {
          const share = Math.max(1, Math.floor((days.length * (ch.planned_periods || 1)) / totalPp));
          const seg = days.slice(cursor, cursor + share);
          cursor += share;
          if (!seg.length) continue;
          run("INSERT INTO coverage_schedules(school_id,section_id,node_id,planned_start,planned_end) VALUES(1,?,?,?,?)",
            sec.section_id, ch.id, seg[0], seg[seg.length - 1]);
          created += 1;
        }
      }
    }
    auditLog(req.user, "SCHEDULE", "coverage", `Rebuilt coverage schedules for plan #${pid} (${created} windows)`);
  } else {
    return res.status(400).json({ error: "Unknown action" });
  }
  res.json({ ok: true });
});

function schoolDays(d1, d2, holidays) {
  const out = [];
  const hset = new Set();
  for (const h of holidays) {
    if (h.end_date) {
      let d = new Date(h.event_date);
      const e = new Date(h.end_date);
      while (d <= e) { hset.add(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 86400000); }
    } else hset.add(h.event_date);
  }
  let d = new Date(d1);
  const end = new Date(d2);
  while (d <= end) {
    const iso = d.toISOString().slice(0, 10);
    if (d.getDay() >= 1 && d.getDay() <= 5 && !hset.has(iso)) out.push(iso);
    d = new Date(d.getTime() + 86400000);
  }
  return out;
}

/* --------------------------- teacher daily update --------------------------- */
r.get("/teacher/today", (req, res) => {
  const day = req.query.date || new Date().toLocaleDateString("en-US", { weekday: "long" });
  const teacherId = req.user.teacher_id;
  let slots = [];
  if (teacherId) {
    slots = q(`SELECT ts.*, s.name AS subject, sec.name AS section_name, g.name AS grade, sec.id AS sec_id, g.level
               FROM timetable_slots ts JOIN subjects s ON s.id=ts.subject_id
               JOIN sections sec ON sec.id=ts.section_id JOIN grades g ON g.id=sec.grade_id
               WHERE ts.teacher_id=? AND ts.day=? ORDER BY ts.period`, teacherId, day);
  }
  // enrich each slot with due topics (current chapter's pending topics) + already-covered today
  const enriched = slots.map((slot) => {
    const plan = q1(`SELECT p.id FROM syllabus_plans p WHERE p.grade_id=(SELECT grade_id FROM sections WHERE id=?)
                     AND p.subject_id=? AND p.academic_year_id=?`, slot.section_id, slot.subject_id, CURRENT_AY());
    if (!plan) return { ...slot, plan_id: null, due_topics: [], covered_today: [] };
    const tree = coverageTree({ planId: plan.id, sectionId: slot.section_id });
    const today = todayStr();
    const due_topics = [];
    let currentChapter = null;
    for (const u of tree.units)
      for (const ch of u.chapters) {
        for (const t of ch.topics) {
          if (t.status !== "Completed" && t.status !== "Deferred" && t.planned_start && t.planned_start <= today) {
            due_topics.push({ id: t.id, title: t.title, chapter: ch.title, status: t.status, planned_periods: t.planned_periods, periods_used: t.periods_used });
          }
        }
        if (ch.planned_start && ch.planned_start <= today && ch.planned_end >= today) currentChapter = ch.title;
      }
    const covered_today = q(`SELECT cl.*, n.title FROM coverage_logs cl JOIN syllabus_nodes n ON n.id=cl.node_id
                             WHERE cl.section_id=? AND cl.node_id IN (SELECT id FROM syllabus_nodes WHERE plan_id=?)
                             AND cl.log_date=? AND cl.period_no=?`, slot.section_id, plan.id, today, slot.period);
    return { ...slot, plan_id: plan.id, current_chapter: currentChapter, due_topics: due_topics.slice(0, 8), covered_today };
  });
  res.json({ day, slots: enriched });
});

// teacher logs coverage for a period (max 3 clicks flow)
r.post("/logs", (req, res) => {
  const { section_id, node_id, period_no, periods_used = 1, status, evidence, remarks, log_date, lesson_plan_id, override_reason } = req.body;
  if (!section_id || !node_id || !status) return res.status(400).json({ error: "section_id, node_id and status are required" });
  const node = q1(`SELECT n.*, p.subject_id, p.grade_id FROM syllabus_nodes n JOIN syllabus_plans p ON p.id=n.plan_id WHERE n.id=?`, node_id);
  if (!node) return res.status(404).json({ error: "Topic not found" });
  if (!canViewCoverage(req.user, section_id, node.subject_id))
    return res.status(403).json({ error: "You can only update coverage for your own classes" });
  if (status === "Deferred" && !override_reason)
    return res.status(400).json({ error: "A reason is mandatory when marking a topic Deferred/Skipped" });
  const d = log_date || todayStr();
  run(`INSERT INTO coverage_logs(school_id,section_id,node_id,teacher_id,log_date,period_no,periods_used,status,evidence,lesson_plan_id,remarks,override_reason,logged_at)
       VALUES(1,?,?,?,?,?,?,?,?,?,?,?,datetime('now','localtime'))`,
    section_id, node_id, req.user.teacher_id || req.user.id, d, period_no || null, periods_used, status,
    evidence || null, lesson_plan_id || null, remarks || null, override_reason || null);
  auditLog(req.user, "COVERAGE_UPDATE", "coverage",
    `${status} — ${node.title} (${sectionName(section_id)}, period ${period_no || "—"})${override_reason ? ` — reason: ${override_reason}` : ""}`);
  res.json({ ok: true });
});

r.get("/logs", (req, res) => {
  const { section_id, plan_id, from, to, status, page = 1, limit = 50 } = req.query;
  let where = " WHERE 1=1";
  const params = [];
  if (section_id) { where += " AND cl.section_id=?"; params.push(section_id); }
  if (plan_id) { where += " AND n.plan_id=?"; params.push(plan_id); }
  if (from) { where += " AND cl.log_date >= ?"; params.push(from); }
  if (to) { where += " AND cl.log_date <= ?"; params.push(to); }
  if (status) { where += " AND cl.status=?"; params.push(status); }
  const total = q1(`SELECT COUNT(*) AS n FROM coverage_logs cl JOIN syllabus_nodes n ON n.id=cl.node_id ${where}`, ...params).n;
  const rows = q(`SELECT cl.*, n.title, n.node_type, t.full_name AS teacher FROM coverage_logs cl
                  JOIN syllabus_nodes n ON n.id=cl.node_id LEFT JOIN teachers t ON t.id=cl.teacher_id ${where}
                  ORDER BY cl.log_date DESC, cl.id DESC LIMIT ? OFFSET ?`, ...params, parseInt(limit), (parseInt(page) - 1) * parseInt(limit));
  res.json({ rows, total, page: parseInt(page), limit: parseInt(limit), pages: Math.max(1, Math.ceil(total / limit)) });
});

/* ------------------------- drill-down: section × subject ------------------------- */
r.get("/section/:sectionId/subject/:subjectId", (req, res) => {
  const sectionId = parseInt(req.params.sectionId);
  const subjectId = parseInt(req.params.subjectId);
  if (!canViewCoverage(req.user, sectionId, subjectId))
    return res.status(403).json({ error: "No access to this section/subject" });
  const plan = q1(`SELECT p.* FROM syllabus_plans p JOIN sections s ON s.grade_id=p.grade_id
                   WHERE s.id=? AND p.subject_id=? AND p.academic_year_id=?`, sectionId, subjectId, CURRENT_AY());
  if (!plan) return res.status(404).json({ error: "No syllabus plan for this section/subject" });
  const tree = coverageTree({ planId: plan.id, sectionId });
  const pace = paceAnalysis(tree);
  const teacher = q1(`SELECT t.full_name FROM class_subjects cs JOIN teachers t ON t.id=cs.teacher_id WHERE cs.section_id=? AND cs.subject_id=?`, sectionId, subjectId);
  res.json({ ...tree, pace, teacher: teacher ? teacher.full_name : null });
});

/* ---------------------------------- HOD view ---------------------------------- */
r.get("/hod", (req, res) => {
  if (req.user.role !== "HOD" && !isAcademicAdmin(req.user))
    return res.status(403).json({ error: "HOD or Admin/Principal only" });
  const dept = req.user.role === "HOD"
    ? q1(`SELECT d.name, d.id FROM departments d JOIN teachers t ON t.department_id=d.id WHERE t.id=?`, req.user.teacher_id)
    : null;
  const ay = CURRENT_AY();
  const subjectIds = req.user.role === "HOD" ? hodSubjectIds(req.user) : null;
  const ph = subjectIds ? subjectIds.map(() => "?").join(",") : null;
  const plans = q(`SELECT p.*, g.name AS grade, g.level, s.name AS subject FROM syllabus_plans p
                   JOIN grades g ON g.id=p.grade_id JOIN subjects s ON s.id=p.subject_id
                   WHERE p.academic_year_id=? ${ph ? `AND p.subject_id IN (${ph})` : ""} ORDER BY g.level, s.name`,
    ...(ph ? [ay, ...subjectIds] : [ay]));

  const subjectRows = [];
  const teacherRows = [];
  for (const p of plans) {
    const sections = q(`SELECT DISTINCT cs.section_id FROM class_subjects cs JOIN sections s ON s.id=cs.section_id
                        WHERE s.grade_id=? AND cs.subject_id=?`, p.grade_id, p.subject_id);
    const secStats = [];
    for (const sec of sections) {
      const tree = coverageTree({ planId: p.id, sectionId: sec.section_id });
      if (!tree) continue;
      const pace = paceAnalysis(tree);
      const teacher = q1(`SELECT t.id, t.full_name FROM class_subjects cs JOIN teachers t ON t.id=cs.teacher_id WHERE cs.section_id=? AND cs.subject_id=?`, sec.section_id, p.subject_id);
      const stat = {
        section: sectionName(sec.section_id), section_id: sec.section_id,
        pct: tree.rollup.pct, delayed: tree.rollup.delayed, atRisk: pace.atRisk,
        paceDays: pace.paceDays, teacher: teacher ? teacher.full_name : "—",
        teacher_id: teacher ? teacher.id : null,
      };
      secStats.push(stat);
      if (teacher) {
        let tr = teacherRows.find((x) => x.teacher_id === teacher.id);
        if (!tr) { tr = { teacher_id: teacher.id, teacher: teacher.full_name, subjects: [], avgPct: 0, delayed: 0, n: 0 }; teacherRows.push(tr); }
        tr.subjects.push({ subject: p.subject, grade: p.grade, ...stat });
        tr.avgPct += stat.pct; tr.delayed += stat.delayed; tr.n += 1;
      }
    }
    if (secStats.length)
      subjectRows.push({
        subject: p.subject, grade: p.grade, plan_id: p.id, status: p.status,
        avgPct: Math.round((secStats.reduce((a, s) => a + s.pct, 0) / secStats.length) * 10) / 10,
        delayed: secStats.reduce((a, s) => a + s.delayed, 0),
        atRisk: secStats.filter((s) => s.atRisk).length,
        sections: secStats,
      });
  }
  for (const tr of teacherRows) { tr.avgPct = Math.round((tr.avgPct / Math.max(1, tr.n)) * 10) / 10; }

  // pacing suggestions (AI) per at-risk subject-section
  const suggestions = [];
  for (const s of subjectRows)
    for (const sec of s.sections)
      if (sec.atRisk || sec.delayed > 0)
        suggestions.push({
          subject: s.subject, grade: s.grade, section: sec.section, teacher: sec.teacher,
          delayed: sec.delayed, paceDays: sec.paceDays, atRisk: sec.atRisk,
          suggestion: paceSuggestion(sec, s),
        });

  res.json({ department: dept ? dept.name : "All departments (Principal view)", subjectRows, teacherRows, suggestions });
});

function paceSuggestion(sec, subjectRow) {
  if (sec.atRisk)
    return `Behind plan by ~${Math.abs(sec.paceDays)} days. Suggested: merge revision topics, use 1 double-period for the delayed chapters (${sec.delayed} pending), and re-baseline the Term 2 windows in the plan.`;
  if (sec.delayed > 0)
    return `${sec.delayed} topic(s) past their planned window. Suggested: prioritise the oldest delayed topic this week and log evidence so the heatmap reflects recovery.`;
  return "On track — no action needed.";
}

/* --------------------------------- gantt view --------------------------------- */
r.get("/gantt", (req, res) => {
  const sectionId = req.query.section_id ? parseInt(req.query.section_id) : null;
  const subjectId = req.query.subject_id ? parseInt(req.query.subject_id) : null;
  if (!subjectId) return res.status(400).json({ error: "subject_id required" });
  let plan, sec;
  if (sectionId) {
    plan = q1(`SELECT p.* FROM syllabus_plans p JOIN sections s ON s.grade_id=p.grade_id
               WHERE s.id=? AND p.subject_id=? AND p.academic_year_id=?`, sectionId, subjectId, CURRENT_AY());
    sec = sectionId;
  } else {
    plan = q1(`SELECT p.* FROM syllabus_plans p WHERE p.subject_id=? AND p.academic_year_id=? AND p.grade_id=?`,
      subjectId, CURRENT_AY(), req.query.grade_id);
    const s = q1("SELECT id FROM sections WHERE grade_id=? LIMIT 1", plan ? plan.grade_id : 0);
    sec = s ? s.id : null;
  }
  if (!plan) return res.status(404).json({ error: "No plan found" });
  if (sec != null && !canViewCoverage(req.user, sec, subjectId))
    return res.status(403).json({ error: "No access" });
  const tree = coverageTree({ planId: plan.id, sectionId: sec });
  const bars = [];
  for (const u of tree.units)
    for (const ch of u.chapters)
      bars.push({
        id: ch.id, title: ch.title, planned_start: ch.planned_start, planned_end: ch.planned_end,
        pct: ch.pct, status: ch.status, periods_used: ch.periods_used, planned_periods: ch.planned_periods,
      });
  const events = q(`SELECT * FROM calendar_events WHERE academic_year_id=? AND event_date BETWEEN '2026-06-01' AND '2027-03-31' ORDER BY event_date`, plan.academic_year_id);
  res.json({ bars, events, today: todayStr(), grade: tree.plan.grade, subject: tree.plan.subject });
});

export const coverageRouter = r;
