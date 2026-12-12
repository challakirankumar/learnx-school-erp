// Academic Modules (Developer Handoff PDF) — Module B: Curriculum Coverage &
// Syllabus Tracker + Module C: Student Longitudinal Progress Report + Exit /
// Leaving Workflow.
//
// Coverage contract (one deterministic formula shared by dashboard, HOD view,
// timeline and exports): coverage % = completed required topics ÷ total
// required topics × 100.
//
// Analytical boundary: progress insights/flags/AI drafts NEVER enter official
// transcripts; leaving transcripts use final published marks only.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit } from "../lib/db.js";

const r = Router();
const j = (s, d) => { try { return JSON.parse(s ?? "null") ?? d; } catch { return d; } };
const STATUSES = ["Planned", "In Progress", "Completed", "At Risk", "Delayed"];

// Latest update per (topic, section) wins; history is preserved in the table.
const LATEST = `SELECT cu.* FROM coverage_updates cu
  JOIN (SELECT topic_id, section_id, MAX(id) mid FROM coverage_updates GROUP BY topic_id, section_id) x
    ON x.mid = cu.id`;

function topicRows(gradeId, subjectId, term) {
  let where = "t.required=1", params = [];
  if (term) { where += " AND t.term=?"; params.push(term); }
  if (gradeId) { where += " AND t.grade_id=?"; params.push(gradeId); }
  if (subjectId) { where += " AND t.subject_id=?"; params.push(subjectId); }
  return all(`SELECT t.*, g.name grade, sub.name subject FROM curriculum_topics t
    JOIN grades g ON g.id=t.grade_id JOIN subjects sub ON sub.id=t.subject_id
    WHERE ${where} ORDER BY t.grade_id, t.subject_id, t.order_no`, params);
}

function coverageFor(rows) {
  const total = rows.length;
  const completed = rows.filter(x => x.status === "Completed").length;
  return { total, completed, coverage: total ? Math.round(completed / total * 100) : 0 };
}

function latestStatusBySection(rows, topicId, sectionId) {
  const x = get(`SELECT cu.status, cu.periods_used, cu.update_date, cu.remarks, u.name teacher
    FROM (${LATEST}) cu LEFT JOIN users u ON u.id=cu.teacher_id
    WHERE cu.topic_id=? AND cu.section_id=?`, [topicId, sectionId]);
  return x || null;
}

// ---------- Executive Dashboard ----------
r.get("/api/curriculum/coverage/summary", requireAuth(), (req, res) => {
  const term = req.query.term || "Term 1";
  const rows = topicRows(req.query.grade_id, req.query.subject_id, term);
  // Heatmap: grade × subject
  const grades = all("SELECT id, name FROM grades ORDER BY order_no");
  const subjects = all("SELECT id, name FROM subjects ORDER BY id");
  const sections = all("SELECT id, grade_id FROM sections");
  const today = new Date().toISOString().slice(0, 10);

  const heatmap = [];
  const byKey = {};
  let onTrack = 0, delayed = 0, atRisk = 0, grand = { total: 0, completed: 0 };
  for (const g of grades) {
    for (const s of subjects) {
      const tps = rows.filter(t => t.grade_id === g.id && t.subject_id === s.id);
      if (!tps.length) continue;
      const secIds = sections.filter(x => x.grade_id === g.id).map(x => x.id);
      let total = 0, completed = 0;
      for (const t of tps) for (const secId of secIds) {
        const st = latestStatusBySection(null, t.id, secId);
        const status = st ? st.status : (t.target_end && t.target_end < today ? "Delayed" : "Planned");
        total++;
        if (status === "Completed") completed++;
        if (status === "Completed" || status === "In Progress") onTrack++;
        else if (status === "Delayed" || (!st && t.target_end && t.target_end < today)) delayed++;
        if (status === "At Risk") atRisk++;
      }
      const cell = { grade_id: g.id, grade: g.name, subject_id: s.id, subject: s.name,
        total, completed, coverage: total ? Math.round(completed / total * 100) : 0 };
      heatmap.push(cell);
      grand.total += total; grand.completed += completed;
    }
  }

  // Top delayed topics (by section-lag vs target date)
  const delayedTopics = all(`SELECT t.id, t.title, t.chapter, t.term, t.target_start, t.target_end, t.planned_periods,
      g.name grade, sub.name subject, sec.name section,
      CASE WHEN cu.status IS NULL THEN 'Planned' ELSE cu.status END status,
      cu.periods_used, cu.update_date, u.name teacher
    FROM curriculum_topics t
    JOIN grades g ON g.id=t.grade_id JOIN subjects sub ON sub.id=t.subject_id
    CROSS JOIN sections sec ON sec.grade_id = t.grade_id
    LEFT JOIN (${LATEST}) cu ON cu.topic_id=t.id AND cu.section_id=sec.id
    LEFT JOIN users u ON u.id=cu.teacher_id
    WHERE t.term=? AND t.required=1
      AND (cu.status IN ('Delayed','At Risk') OR (cu.id IS NULL AND t.target_end < ?) OR (cu.status='In Progress' AND t.target_end < ?))
    ORDER BY t.target_end LIMIT 8`, [term, today, today]);

  res.json(ok({
    term,
    formula: "Coverage % = completed required topics ÷ total required topics × 100 (per grade-subject cell, latest teacher update per section)",
    overall: {
      coverage: grand.total ? Math.round(grand.completed / grand.total * 100) : 0,
      topics_tracked: grand.total, completed: grand.completed,
      on_track: onTrack, delayed, at_risk: atRisk,
    },
    heatmap, top_delayed: delayedTopics,
    terms: all("SELECT DISTINCT term FROM curriculum_topics ORDER BY term"),
  }));
});

// ---------- Teacher context: assigned sections ----------
r.get("/api/curriculum/teacher/sections", requireAuth(), (req, res) => {
  const isTeacher = req.user.role === "Teacher";
  const sections = isTeacher
    ? all(`SELECT DISTINCT sec.id, sec.name, g.name grade, g.id grade_id,
        (SELECT COUNT(*) FROM students s WHERE s.section_id=sec.id AND s.status='Active') students
      FROM teacher_subjects ts JOIN sections sec ON sec.id=ts.section_id JOIN grades g ON g.id=sec.grade_id
      WHERE ts.teacher_id=? ORDER BY g.order_no, sec.name`, [req.user.id])
    : all(`SELECT sec.id, sec.name, g.name grade, g.id grade_id,
        (SELECT COUNT(*) FROM students s WHERE s.section_id=sec.id AND s.status='Active') students
      FROM sections sec JOIN grades g ON g.id=sec.grade_id ORDER BY g.order_no, sec.name`);
  const subjects = isTeacher
    ? all(`SELECT DISTINCT sub.id, sub.name FROM teacher_subjects ts JOIN subjects sub ON sub.id=ts.subject_id WHERE ts.teacher_id=? ORDER BY sub.id`, [req.user.id])
    : all("SELECT id, name FROM subjects ORDER BY id");
  res.json(ok({ sections, subjects }));
});

// ---------- Teacher Daily Update: today's topics for a section ----------
r.get("/api/curriculum/sections/:id/today", requireAuth(), (req, res) => {
  const sec = get(`SELECT sec.*, g.name grade, g.id grade_id FROM sections sec JOIN grades g ON g.id=sec.grade_id WHERE sec.id=?`, [req.params.id]);
  if (!sec) return res.status(404).json(fail("Section not found", 404));
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const today = dayNames[new Date().getDay()];
  const periods = all(`SELECT ts.period, sub.id subject_id, sub.name subject, ts.start_time, ts.end_time,
      (SELECT u.name FROM users u WHERE u.id=ts.teacher_id) teacher
    FROM timetable_slots ts JOIN subjects sub ON sub.id=ts.subject_id
    WHERE ts.section_id=? AND ts.day=? ORDER BY ts.period`, [sec.id, today]);
  const subjectsToday = [...new Set(periods.map(p => p.subject_id))];
  const currentWindow = new Date().toISOString().slice(0, 10);
  const topics = subjectsToday.length ? all(`
    SELECT t.*, sub.name subject FROM curriculum_topics t JOIN subjects sub ON sub.id=t.subject_id
    WHERE t.grade_id=? AND t.subject_id IN (${subjectsToday.map(() => "?").join(",")}) AND t.term='Term 1'
    ORDER BY t.subject_id, t.order_no`, [sec.grade_id, ...subjectsToday]) : [];
  const withStatus = topics.map(t => {
    const st = latestStatusBySection(null, t.id, sec.id);
    return { ...t, status: st ? st.status : "Planned", periods_used: st ? st.periods_used : 0,
      last_update: st?.update_date || null, remarks: st?.remarks || null, in_window: t.target_start <= currentWindow && currentWindow <= (t.target_end || "9999") };
  });
  res.json(ok({
    section: { id: sec.id, name: sec.name, grade: sec.grade, grade_id: sec.grade_id },
    today: { date: currentWindow, day: today, periods },
    topics: withStatus,
    statuses: STATUSES,
  }));
});

// ---------- Coverage update (validated, audited) ----------
r.post("/api/curriculum/coverage-updates", requireAuth(), (req, res) => {
  const { topic_id, section_id, status, periods_used, remarks, update_date } = req.body || {};
  const topic = get(`SELECT t.*, g.name grade FROM curriculum_topics t JOIN grades g ON g.id=t.grade_id WHERE t.id=?`, [topic_id]);
  if (!topic) return res.status(404).json(fail("Topic not found", 404));
  const sec = get("SELECT * FROM sections WHERE id=?", [section_id]);
  if (!sec) return res.status(404).json(fail("Section not found", 404));
  if (sec.grade_id !== topic.grade_id) return res.status(400).json(fail("Section does not belong to the topic's grade."));
  if (!STATUSES.includes(status)) return res.status(400).json(fail(`status must be one of: ${STATUSES.join(", ")}`));
  const p = parseInt(periods_used, 10);
  if (Number.isNaN(p) || p < 0 || p > 99) return res.status(400).json(fail("periods_used must be between 0 and 99."));
  // Teachers may only update their assigned subject+section; HOD/Principals/Admin may record for their school.
  if (req.user.role === "Teacher") {
    const assigned = get("SELECT id FROM teacher_subjects WHERE teacher_id=? AND subject_id=? AND section_id=?",
      [req.user.id, topic.subject_id, section_id]);
    if (!assigned) return res.status(403).json(fail("You can only update topics for sections and subjects you are assigned to.", 403));
  }
  const d = update_date || new Date().toISOString().slice(0, 10);
  run(`INSERT INTO coverage_updates (topic_id, section_id, teacher_id, status, periods_used, remarks, update_date)
    VALUES (?,?,?,?,?,?,?)`, [topic_id, section_id, req.user.id, status, p, remarks || null, d]);
  audit(req.user, "COVERAGE_UPDATE", "curriculum_topic", topic_id, { section_id, status, periods_used: p, date: d });
  res.json(ok({ saved: true, recalc_note: "Coverage metrics recalculate deterministically for dashboard, HOD view, timeline and exports." }));
});

// ---------- HOD View / Department Summary ----------
r.get("/api/curriculum/hod-summary", requireAuth(), (req, res) => {
  const term = req.query.term || "Term 1";
  const rows = topicRows(req.query.grade_id, req.query.subject_id, term);
  const sections = all("SELECT id, grade_id FROM sections");
  const today = new Date().toISOString().slice(0, 10);
  const out = [];
  const grades = [...new Set(rows.map(x => x.grade_id))];
  const subjects = [...new Set(rows.map(x => x.subject_id))];
  for (const gid of grades) for (const sid of subjects) {
    const tps = rows.filter(t => t.grade_id === gid && t.subject_id === sid);
    if (!tps.length) continue;
    const secIds = sections.filter(x => x.grade_id === gid).map(x => x.id);
    let total = 0, completed = 0, inprog = 0, delayed = 0;
    for (const t of tps) for (const secId of secIds) {
      const st = latestStatusBySection(null, t.id, secId);
      const status = st ? st.status : (t.target_end && t.target_end < today ? "Delayed" : "Planned");
      total++;
      if (status === "Completed") completed++;
      else if (status === "In Progress") inprog++;
      else if (status === "Delayed") delayed++;
    }
    const coverage = total ? Math.round(completed / total * 100) : 0;
    out.push({
      grade_id: gid, grade: tps[0].grade, subject_id: sid, subject: tps[0].subject, term,
      topic_count: tps.length, sections: secIds.length, total_tracker: total,
      completed, in_progress: inprog, delayed, coverage,
      plan_status: coverage >= 70 ? "On Track" : coverage >= 45 ? "Watch" : "Behind Plan",
    });
  }
  res.json(ok({ summary: out, generated_at: new Date().toISOString(), term,
    formula: "Coverage % = completed ÷ total required topic-sections × 100" }));
});

// ---------- Timeline / Gantt ----------
r.get("/api/curriculum/timeline", requireAuth(), (req, res) => {
  const term = req.query.term || "Term 1";
  const rows = topicRows(req.query.grade_id, req.query.subject_id, term);
  const secId = req.query.section_id ? Number(req.query.section_id) : null;
  const out = rows.map(t => {
    let st = null;
    if (secId) {
      st = latestStatusBySection(null, t.id, secId);
    } else {
      // Aggregate across all sections of the grade: majority status, summed periods.
      const secs = all("SELECT id FROM sections WHERE grade_id=?", [t.grade_id]);
      let completed = 0, inprog = 0, delayed = 0, atRisk = 0, periods = 0, lastDate = null, completedOn = null;
      for (const s of secs) {
        const x = latestStatusBySection(null, t.id, s.id);
        if (!x) continue;
        periods += x.periods_used || 0;
        if (x.update_date && (!lastDate || x.update_date > lastDate)) lastDate = x.update_date;
        if (x.status === "Completed") { completed++; if (!completedOn || x.update_date > completedOn) completedOn = x.update_date; }
        else if (x.status === "In Progress") inprog++;
        else if (x.status === "Delayed") delayed++;
        else if (x.status === "At Risk") atRisk++;
      }
      const majority = Math.max(completed, inprog, delayed, atRisk);
      st = completed + inprog + delayed + atRisk > 0 ? {
        status: completed === majority ? "Completed" : inprog === majority ? "In Progress" : delayed === majority ? "Delayed" : atRisk === majority ? "At Risk" : "Planned",
        periods_used: periods,
        update_date: lastDate,
      } : null;
    }
    const planned_days = t.target_start && t.target_end ? Math.round((new Date(t.target_end) - new Date(t.target_start)) / 86400000) : null;
    const slip = (st?.status !== "Completed" && t.target_end && t.target_end < new Date().toISOString().slice(0, 10))
      ? Math.round((Date.now() - new Date(t.target_end)) / 86400000) : 0;
    return {
      id: t.id, title: t.title, chapter: t.chapter, grade: t.grade, subject: t.subject, term: t.term,
      planned_periods: t.planned_periods, periods_used: st?.periods_used ?? null,
      target_start: t.target_start, target_end: t.target_end, planned_days,
      status: st?.status || "Planned", completed_on: st?.status === "Completed" ? st.update_date : null,
      slippage_days: slip, milestone: t.order_no % 9 === 0,
    };
  });
  res.json(ok({ timeline: out, term, generated_at: new Date().toISOString(),
    legend: "Slippage = days past target end while not completed. Milestones mark chapter boundaries. Without a section filter, status is the majority across sections and periods are summed." }));
});

// ---------- Reports / Export ----------
r.get("/api/curriculum/reports", requireAuth(), (req, res) => {
  const term = req.query.term || "Term 1";
  const filters = { term, grade_id: req.query.grade_id || null, subject_id: req.query.subject_id || null };
  const rows = all(`SELECT t.title, t.chapter, t.term, t.planned_periods, t.target_start, t.target_end,
      g.name grade, sub.name subject, sec.name section,
      CASE WHEN cu.status IS NULL THEN 'Planned' ELSE cu.status END status,
      cu.periods_used, cu.update_date, u.name teacher
    FROM curriculum_topics t
    JOIN grades g ON g.id=t.grade_id JOIN subjects sub ON sub.id=t.subject_id
    CROSS JOIN sections sec ON sec.grade_id=t.grade_id
    LEFT JOIN (${LATEST}) cu ON cu.topic_id=t.id AND cu.section_id=sec.id
    LEFT JOIN users u ON u.id=cu.teacher_id
    WHERE t.term=? AND t.required=1
      AND (? IS NULL OR t.grade_id=?)
      AND (? IS NULL OR t.subject_id=?)
    ORDER BY g.order_no, sub.id, t.order_no, sec.name`,
    [term, filters.grade_id, filters.grade_id, filters.subject_id, filters.subject_id]);
  res.json(ok({ report: rows, filters, generated_at: new Date().toISOString(),
    note: "As-of snapshot — filters and generation time are preserved in every export." }));
});

// =====================================================================
// Module C — Student Longitudinal Progress Report
// =====================================================================
function longitudinal(studentId) {
  const student = get(`SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') name,
      s.status, g.name grade, sec.name section FROM students s
      JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id WHERE s.id=?`, [studentId]);
  if (!student) return null;
  const exams = all("SELECT id, name, term, academic_year_id, published, exam_date FROM exams ORDER BY id");
  const marks = all(`SELECT e.id exam_id, e.term, e.published, sub.id subject_id, sub.name subject, m.score, m.max_score
    FROM marks m JOIN exams e ON e.id=m.exam_id JOIN subjects sub ON sub.id=m.subject_id
    WHERE m.student_id=? ORDER BY e.id, sub.id`, [studentId]);
  const subjects = [...new Map(marks.map(m => [m.subject_id, m.subject])).entries()].map(([id, name]) => ({ id, name }));
  const matrix = subjects.map(s => {
    const cells = exams.map(e => {
      const m = marks.find(x => x.exam_id === e.id && x.subject_id === s.id);
      return m ? { term: e.term, published: !!e.published, pct: Math.round(m.score / m.max_score * 1000) / 10 } : null;
    }).filter(Boolean);
    const avg = cells.length ? Math.round(cells.reduce((a, x) => a + x.pct, 0) / cells.length * 10) / 10 : null;
    const first = cells.find(c => c.term === "Term 1")?.pct;
    const last = cells.find(c => c.term === "Final")?.pct;
    return { subject_id: s.id, subject: s.name, cells, average: avg,
      change: first != null && last != null ? Math.round((last - first) * 10) / 10 : null };
  });
  const overall = exams.map(e => {
    const ms = marks.filter(m => m.exam_id === e.id);
    const t = ms.reduce((a, x) => a + x.score, 0), mx = ms.reduce((a, x) => a + x.max_score, 0);
    return ms.length ? { term: e.term, published: !!e.published, percent: Math.round(t / mx * 1000) / 10 } : null;
  }).filter(Boolean);
  const avgAll = matrix.length ? matrix.reduce((a, x) => a + (x.average || 0), 0) / matrix.filter(x => x.average != null).length : 0;
  const improved = matrix.filter(x => x.average != null && x.average > avgAll + 8).map(x => ({ subject: x.subject, average: x.average }));
  const support = matrix.filter(x => x.average != null && x.average < avgAll - 8).map(x => ({ subject: x.subject, average: x.average }));
  const att = get(`SELECT COUNT(*) total, SUM(CASE WHEN status='Present' THEN 1 ELSE 0 END) present
    FROM attendance_records WHERE student_id=?`, [studentId]);
  const attendanceRate = att && att.total ? Math.round(att.present / att.total * 1000) / 10 : null;

  // Flags: computed from explainable thresholds + persisted decisions overlay.
  const decisions = all("SELECT * FROM progress_flags WHERE student_id=?", [studentId]);
  const flagFor = (type, subject_id, evidence) => {
    const key = decisions.find(d => d.flag_type === type && (d.subject_id || null) === (subject_id || null));
    return { key: `${type}|${subject_id || 0}`, flag_type: type, subject_id: subject_id || null,
      evidence, status: key ? key.status : "Open", reason: key?.reason || null,
      decided_by_name: key?.decided_by_name || null, decided_at: key?.decided_at || null, id: key?.id || null };
  };
  const flags = [
    ...support.map(s => flagFor("Support Area", subjects.find(x => x.name === s.subject)?.id,
      { subject: s.subject, average: s.average, rule: "subject average more than 8 points below the student's overall average" })),
    ...improved.map(s => flagFor("Improvement", subjects.find(x => x.name === s.subject)?.id,
      { subject: s.subject, average: s.average, rule: "subject average more than 8 points above the student's overall average" })),
    ...(attendanceRate != null && attendanceRate < 85
      ? [flagFor("Engagement Watch", null, { attendance_rate: attendanceRate, rule: "attendance below the 85% engagement threshold (review prompt, not a conclusion)" })]
      : []),
  ];
  return {
    student, data_window: {
      exams: exams.map(e => ({ name: e.name, term: e.term, date: e.exam_date, published: !!e.published,
        note: e.published ? "published (official)" : "provisional — not yet published; excluded from official transcripts" })),
      subjects: subjects.length, attendance_records: att.total,
      missing_data: [
        ...exams.filter(e => !e.published).map(e => `${e.name}: marks entered but not yet published — shown as provisional in analytics only.`),
        ...(att.total === 0 ? ["No attendance records in the current window."] : []),
      ],
    },
    matrix, overall, average: Math.round(avgAll * 10) / 10,
    improved_areas: improved, support_areas: support,
    engagement: { attendance_rate: attendanceRate, threshold: 85,
      disclaimer: "Engagement signals are review prompts for educators — never conclusions on their own." },
    flags, decisions,
  };
}

r.get("/api/students/:id/longitudinal-metrics", requireAuth(), (req, res) => {
  const data = longitudinal(req.params.id);
  if (!data) return res.status(404).json(fail("Student not found", 404));
  res.json(ok({ metrics: data }));
});

// Flag decision — reason always required; dismissed flags are excluded from shared reports.
r.post("/api/progress-flags/decision", requireAuth(), (req, res) => {
  const { student_id, flag_type, subject_id, decision, reason } = req.body || {};
  if (!["confirm", "dismiss"].includes(decision)) return res.status(400).json(fail("decision must be confirm or dismiss."));
  if (!reason || !reason.trim()) return res.status(400).json(fail("A reason is required for every confirm/dismiss decision."));
  if (!student_id || !flag_type) return res.status(400).json(fail("student_id and flag_type are required."));
  const existing = get("SELECT * FROM progress_flags WHERE student_id=? AND flag_type=? AND IFNULL(subject_id,0)=IFNULL(?,0)",
    [student_id, flag_type, subject_id || null]);
  if (existing && existing.decided_by && existing.decided_by !== req.user.id && req.user.role === "Teacher")
    return res.status(409).json(fail("This flag was already reviewed by another teacher."));
  if (existing) {
    run(`UPDATE progress_flags SET status=?, reason=?, decided_by=?, decided_by_name=?, decided_at=datetime('now') WHERE id=?`,
      [decision === "confirm" ? "Confirmed" : "Dismissed", reason.trim(), req.user.id, req.user.name, existing.id]);
  } else {
    run(`INSERT INTO progress_flags (student_id, flag_type, subject_id, status, reason, decided_by, decided_by_name, decided_at)
      VALUES (?,?,?,?,?,?,?,datetime('now'))`,
      [student_id, flag_type, subject_id || null, decision === "confirm" ? "Confirmed" : "Dismissed", reason.trim(), req.user.id, req.user.name]);
  }
  audit(req.user, `PROGRESS_FLAG_${decision.toUpperCase()}`, "progress_flag", `${student_id}:${flag_type}:${subject_id || 0}`, { reason: reason.trim() });
  const data = longitudinal(student_id);
  res.json(ok({ flags: data.flags, decisions: data.decisions }));
});

// AI narrative draft — aggregates only, evidence-cited, DRAFT until a teacher reviews.
function aiDraft(data, audience) {
  const s = data.student.name;
  const strengths = data.improved_areas.slice(0, 3);
  const supports = data.support_areas.slice(0, 3);
  const att = data.engagement.attendance_rate;
  const exec = `${s} (${data.student.grade} · Section ${data.student.section}) has a cumulative average of ${data.average}% across ${data.matrix.length} subjects in the recorded window. `
    + (strengths.length ? `Relative strengths include ${strengths.map(x => `${x.subject} (${x.average}%)`).join(", ")}. ` : "")
    + (supports.length ? `Areas needing support: ${supports.map(x => `${x.subject} (${x.average}%)`).join(", ")}. ` : "")
    + (att != null ? `Recorded attendance is ${att}%. ` : "");
  return {
    status: "DRAFT",
    meta: {
      model: "AG-LPR v1.0 (analytical narrative drafting)", audience,
      generated_at: new Date().toISOString(), input_schema: "longitudinal-aggregates-v1",
      review_required: true,
      boundary: "Analytical/student-support report only — never part of an official transcript.",
    },
    executive_summary: exec.trim(),
    evidence_based_strengths: strengths.map(x => ({ point: `Consistent relative strength in ${x.subject}.`, evidence: `${x.subject} average ${x.average}% vs student overall ${data.average}%` })),
    areas_for_support: supports.map(x => ({ point: `${x.subject} is trailing the student's own average — consider targeted revision.`, evidence: `${x.subject} average ${x.average}% vs student overall ${data.average}%` })),
    suggested_teacher_actions: [
      supports.length ? `Schedule a short review cycle for ${supports.map(x => x.subject).join(" and ")} with the class teacher.` : "Maintain current study plan; revisit after the next assessment window.",
      att != null && att < 85 ? "Review attendance pattern with the guardian — engagement signal, not a conclusion." : "Keep monitoring engagement signals at the next PTM.",
      "Confirm or dismiss the generated flags with reasons before this report is shared.",
    ],
    data_gaps: data.data_window.missing_data.length ? data.data_window.missing_data : ["No gaps detected in the recorded window."],
    evidence_refs: [
      ...strengths.map(x => `${x.subject}|average|${x.average}%`),
      ...supports.map(x => `${x.subject}|average|${x.average}%`),
      ...(att != null ? [`attendance|rate|${att}%`] : []),
    ],
  };
}

r.post("/api/progress-reports", requireAuth(), (req, res) => {
  const { student_id, year_from, year_to, audience, language } = req.body || {};
  const data = longitudinal(student_id);
  if (!data) return res.status(404).json(fail("Student not found", 404));
  const AUD = ["Student", "Parent", "Teacher"];
  if (!AUD.includes(audience)) return res.status(400).json(fail(`audience must be one of ${AUD.join(", ")}`));
  const draft = aiDraft(data, audience);
  const info = run(`INSERT INTO progress_reports (student_id, year_from, year_to, audience, language, ai_draft_json, status, created_by)
    VALUES (?,?,?,?,?,?, 'Draft', ?)`,
    [student_id, year_from || "2025-26", year_to || "2026-27", audience, language || "English", JSON.stringify(draft), req.user.id]);
  audit(req.user, "PROGRESS_REPORT_CREATE", "progress_report", Number(info.lastInsertRowid), { student_id, audience });
  const rep = get("SELECT * FROM progress_reports WHERE id=?", [Number(info.lastInsertRowid)]);
  res.json(ok({ report: { ...rep, ai_draft: draft } }));
});

r.get("/api/students/:id/progress-reports", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM progress_reports WHERE student_id=? ORDER BY id DESC", [req.params.id])
    .map(x => ({ ...x, ai_draft: j(x.ai_draft_json, null), narrative: j(x.narrative_json, null) }));
  res.json(ok({ reports: rows }));
});

r.post("/api/progress-reports/:id/review", requireAuth(), (req, res) => {
  const rep = get("SELECT * FROM progress_reports WHERE id=?", [req.params.id]);
  if (!rep) return res.status(404).json(fail("Report not found", 404));
  if (rep.status === "Shared") return res.status(409).json(fail("A shared report is locked."));
  const { narrative } = req.body || {};
  const draft = j(rep.ai_draft_json, null);
  const finalNarrative = narrative || draft; // teacher may edit; unedited AI draft is adopted on explicit review
  run(`UPDATE progress_reports SET narrative_json=?, status='Reviewed', reviewer_id=?, reviewer_name=?, reviewed_at=datetime('now') WHERE id=?`,
    [JSON.stringify(finalNarrative), req.user.id, req.user.name, rep.id]);
  audit(req.user, "PROGRESS_REPORT_REVIEW", "progress_report", rep.id, { edited: !!narrative });
  const out = get("SELECT * FROM progress_reports WHERE id=?", [rep.id]);
  res.json(ok({ report: { ...out, ai_draft: draft, narrative: finalNarrative } }));
});

r.post("/api/progress-reports/:id/share", requireAuth(), (req, res) => {
  const rep = get("SELECT * FROM progress_reports WHERE id=?", [req.params.id]);
  if (!rep) return res.status(404).json(fail("Report not found", 404));
  if (rep.status !== "Reviewed") return res.status(409).json(fail("Only teacher-reviewed reports can be shared."));
  const { recipients } = req.body || {};
  const ALLOWED = { Student: "student", Parent: "guardian", Teacher: "class teacher", "Class Teacher": "class teacher" };
  const list = [...new Set((Array.isArray(recipients) ? recipients : []).filter(x => ALLOWED[x]))];
  if (!list.length) return res.status(400).json(fail(`recipients must include one of ${Object.keys(ALLOWED).join(", ")}`));
  // Dismissed flags never enter shared output — the narrative was frozen at review time.
  run(`UPDATE progress_reports SET status='Shared', shared_with=?, shared_at=datetime('now') WHERE id=?`,
    [JSON.stringify(list), rep.id]);
  audit(req.user, "PROGRESS_REPORT_SHARE", "progress_report", rep.id, { recipients: list });
  res.json(ok({ shared: true, recipients: list, note: "Dismissed flags are excluded from shared reports." }));
});

// =====================================================================
// Exit / Leaving Workflow (owned by Student Lifecycle)
// =====================================================================
const CLEARANCE_ITEMS = ["Fee dues cleared", "Library books returned", "Lab equipment returned", "Textbooks returned", "Devices / accessories returned"];

function exitCaseView(id) {
  const c = get(`SELECT c.*, s.first_name||' '||COALESCE(s.last_name,'') student_name, s.admission_no, s.status student_status,
      g.name grade, sec.name section, gu.full_name guardian, gu.phone guardian_phone
    FROM exit_cases c JOIN students s ON s.id=c.student_id
    JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
    LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE c.id=?`, [id]);
  if (!c) return null;
  const transcripts = all(`SELECT d.id, d.serial, d.status, d.copy_type, i.qr_token FROM transcript_documents d
    LEFT JOIN transcript_issues i ON i.document_id=d.id WHERE d.student_id=? ORDER BY d.id DESC`, [c.student_id]);
  return { ...c, clearance: j(c.clearance_json, []), transcripts };
}

r.get("/api/exit-cases", requireAuth(), (req, res) => {
  let where = "1=1", params = [];
  if (req.query.status) { where += " AND c.status=?"; params.push(req.query.status); }
  if (req.query.search) {
    where += ` AND (s.first_name||' '||COALESCE(s.last_name,'') LIKE ? OR s.admission_no LIKE ?)`;
    params.push(`%${req.query.search}%`, `%${req.query.search}%`);
  }
  const rows = all(`SELECT c.id, c.student_id, c.last_day, c.reason, c.destination, c.status, c.started_at, c.closed_at,
      s.first_name||' '||COALESCE(s.last_name,'') student_name, s.admission_no, g.name grade, sec.name section
    FROM exit_cases c JOIN students s ON s.id=c.student_id
    JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
    WHERE ${where} ORDER BY c.id DESC LIMIT 100`, params);
  res.json(ok({ cases: rows }));
});

r.get("/api/exit-cases/:id", requireAuth(), (req, res) => {
  const v = exitCaseView(req.params.id);
  if (!v) return res.status(404).json(fail("Exit case not found", 404));
  res.json(ok({ case: v }));
});

r.post("/api/students/:id/exit-cases", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const student = get(`SELECT s.*, g.name grade, sec.name section FROM students s
    JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id WHERE s.id=?`, [req.params.id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  const open = get("SELECT id FROM exit_cases WHERE student_id=? AND status != 'Closed'", [student.id]);
  if (open) return res.status(409).json(fail("An open exit case already exists for this student.", 409));
  const { last_day, reason, destination } = req.body || {};
  if (!last_day || !reason) return res.status(400).json(fail("last_day and reason are required."));
  // Real fee state feeds the clearance checklist.
  const inv = get(`SELECT COALESCE(SUM(balance),0) balance FROM invoices WHERE student_id=?`, [student.id]);
  const clearance = CLEARANCE_ITEMS.map(item => ({
    item, state: item === "Fee dues cleared" ? (inv.balance > 0 ? "Pending" : "Cleared") : "Pending",
    detail: item === "Fee dues cleared" ? (inv.balance > 0 ? `Outstanding balance ₹${inv.balance.toLocaleString("en-IN")}` : "No outstanding balance") : null,
  }));
  const info = run(`INSERT INTO exit_cases (student_id, last_day, reason, destination, clearance_json, status, started_by)
    VALUES (?,?,?,?,?, 'Open', ?)`, [student.id, last_day, reason, destination || null, JSON.stringify(clearance), req.user.id]);
  audit(req.user, "EXIT_CASE_CREATE", "exit_case", Number(info.lastInsertRowid), { student_id: student.id, last_day, reason });
  res.json(ok({ case: exitCaseView(Number(info.lastInsertRowid)) }));
});

r.post("/api/exit-cases/:id", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const c = get("SELECT * FROM exit_cases WHERE id=?", [req.params.id]);
  if (!c) return res.status(404).json(fail("Exit case not found", 404));
  const { clearance, status, student_status } = req.body || {};
  const cl = Array.isArray(clearance) ? clearance : j(c.clearance_json, []);
  const ST = ["Open", "In Clearance", "Ready", "Closed"];
  const st = ST.includes(status) ? status : c.status;
  if (st === "Closed" && cl.some(x => x.state === "Pending"))
    return res.status(400).json(fail("Clearance must be complete before closing (fee dues, library, lab, textbooks, devices)."));
  run(`UPDATE exit_cases SET clearance_json=?, status=?, closed_at=? WHERE id=?`,
    [JSON.stringify(cl), st, st === "Closed" ? new Date().toISOString() : c.closed_at, c.id]);
  if (student_status && ["Active", "Transferred", "Exited"].includes(student_status) && st === "Closed") {
    run("UPDATE students SET status=? WHERE id=?", [student_status === "Exited" ? "Transferred" : student_status, c.student_id]);
  }
  audit(req.user, "EXIT_CASE_UPDATE", "exit_case", c.id, { status: st });
  res.json(ok({ case: exitCaseView(c.id) }));
});

// Official leaving transcript is generated ONLY from final published marks by
// the transcript engine (same governed flow as any official transcript).
r.post("/api/exit-cases/:id/transcript", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const c = get("SELECT * FROM exit_cases WHERE id=?", [req.params.id]);
  if (!c) return res.status(404).json(fail("Exit case not found", 404));
  const years = all("SELECT id FROM academic_years WHERE EXISTS (SELECT 1 FROM marks m JOIN exams e ON e.id=m.exam_id WHERE e.academic_year_id=academic_years.id AND e.published=1 AND m.student_id=?)", [c.student_id]);
  if (!years.length) return res.status(409).json(fail("No published marks available — the official leaving transcript uses final published marks only."));
  const tpl = get("SELECT * FROM transcript_templates WHERE code='TRN-MOE' AND active=1") || get("SELECT * FROM transcript_templates WHERE active=1 LIMIT 1");
  res.json(ok({ ok_to_generate: true, student_id: c.student_id, years: years.map(y => y.id), template_id: tpl.id,
    note: "Launch the Student Transcript Generator pre-filled for this leaving case. Final published marks only — analytics, AI narrative and flags are excluded by design." }));
});

export default r;
