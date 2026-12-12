// LearnX API — Module A coverage roll-up calculations
// Topic % = periods used / planned periods (manual override with reason).
// Chapter/Subject/Grade % = weighted roll-up by planned periods.
// Delayed = today > planned_end and not completed. At Risk = projected finish at current pace > term end.
// Pace = planned % to date vs actual % to date → days ahead/behind.
import { q } from "./db.js";

export function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}

/**
 * Build the full coverage tree for a section+subject (or grade+subject across sections).
 * Returns chapters with topics; each node: {id,title,planned_periods,planned_start,planned_end,
 * periods_used, pct, status, days_ahead, teacher, logs}
 */
export function coverageTree({ planId, sectionId }) {
  const plan = q(
    `SELECT p.*, g.name AS grade, g.level, s.name AS subject FROM syllabus_plans p
     JOIN grades g ON g.id=p.grade_id JOIN subjects s ON s.id=p.subject_id WHERE p.id=?`,
    planId
  )[0];
  if (!plan) return null;

  const nodes = q(
    `SELECT * FROM syllabus_nodes WHERE plan_id=? ORDER BY sequence_no, id`,
    planId
  );
  const nodeIds = nodes.map((n) => n.id);
  if (!nodeIds.length) return { plan, units: [], rollup: emptyRollup() };

  const ph = nodeIds.map(() => "?").join(",");
  const schedules = q(
    sectionId != null
      ? `SELECT * FROM coverage_schedules WHERE section_id=? AND node_id IN (${ph})`
      : `SELECT * FROM coverage_schedules WHERE node_id IN (${ph})`,
    ...(sectionId != null ? [sectionId, ...nodeIds] : nodeIds)
  );
  const logs = q(
    sectionId != null
      ? `SELECT cl.*, t.full_name AS teacher FROM coverage_logs cl LEFT JOIN teachers t ON t.id=cl.teacher_id
         WHERE cl.section_id=? AND cl.node_id IN (${ph}) ORDER BY cl.log_date`
      : `SELECT cl.*, t.full_name AS teacher FROM coverage_logs cl LEFT JOIN teachers t ON t.id=cl.teacher_id
         WHERE cl.node_id IN (${ph}) ORDER BY cl.log_date`,
    ...(sectionId != null ? [sectionId, ...nodeIds] : nodeIds)
  );

  const schedByNode = {};
  for (const s of schedules) schedByNode[s.node_id] = s;
  const logsByNode = {};
  for (const l of logs) (logsByNode[l.node_id] = logsByNode[l.node_id] || []).push(l);

  const today = todayStr();

  function nodeState(n) {
    let sched = schedByNode[n.id];
    // topics inherit the parent chapter's planned window when they have none of their own
    if (!sched && n.parent_id && schedByNode[n.parent_id]) {
      sched = schedByNode[n.parent_id];
    }
    const l = logsByNode[n.id] || [];
    const periodsUsed = l.reduce((a, x) => a + (x.periods_used || 0), 0);
    const planned = n.planned_periods || 1;
    const pct = Math.min(100, Math.round((periodsUsed / planned) * 1000) / 10);
    let status;
    const manual = l.find((x) => x.status === "Deferred");
    if (manual) status = "Deferred";
    else if (pct >= 100) status = "Completed";
    else if (periodsUsed > 0) {
      status = sched && daysBetween(sched.planned_end, today) > 0 ? "Delayed" : "In Progress";
    } else {
      status = sched && daysBetween(sched.planned_end, today) > 0 ? "Delayed" : "Not Started";
    }
    return {
      id: n.id,
      title: n.title,
      node_type: n.node_type,
      learning_outcomes: n.learning_outcomes,
      sequence_no: n.sequence_no,
      assessment_linked: n.assessment_linked,
      planned_periods: planned,
      planned_start: sched ? sched.planned_start : null,
      planned_end: sched ? sched.planned_end : null,
      periods_used: periodsUsed,
      pct,
      status,
      last_log: l.length ? l[l.length - 1] : null,
      logs: l,
      remark: l.length ? l[l.length - 1].remarks : null,
    };
  }

  const units = nodes
    .filter((n) => n.node_type === "UNIT")
    .map((u) => {
      const chapters = nodes
        .filter((n) => n.node_type === "CHAPTER" && n.parent_id === u.id)
        .map((ch) => {
          const chState = nodeState(ch);
          const topics = nodes
            .filter((n) => n.node_type === "TOPIC" && n.parent_id === ch.id)
            .map(nodeState);
          // chapter roll-up weighted by planned periods
          const planned = topics.reduce((a, t) => a + t.planned_periods, 0) || chState.planned_periods;
          const used = topics.reduce((a, t) => a + t.periods_used, 0);
          const pct = planned ? Math.min(100, Math.round((used / planned) * 1000) / 10) : 0;
          return {
            ...chState,
            planned_periods: planned,
            periods_used: used,
            pct,
            status: rollupStatus(topics, chState),
            topics,
          };
        });
      return { id: u.id, title: u.title, sequence_no: u.sequence_no, chapters };
    });

  return { plan, units, rollup: rollupFromUnits(units) };
}

export function rollupStatus(topics, chState) {
  if (topics.some((t) => t.status === "Deferred")) return "Deferred";
  if (topics.length && topics.every((t) => t.status === "Completed")) return "Completed";
  const delayed = topics.some((t) => t.status === "Delayed");
  if (delayed) return "Delayed";
  if (chState.status === "Delayed") return "Delayed";
  if (topics.some((t) => t.status === "In Progress" || t.periods_used > 0)) return "In Progress";
  return "Not Started";
}

export function emptyRollup() {
  return { planned: 0, used: 0, pct: 0, completed: 0, total: 0, delayed: 0, inProgress: 0, notStarted: 0, deferred: 0 };
}

export function rollupFromUnits(units) {
  const r = { planned: 0, used: 0, completed: 0, total: 0, delayed: 0, inProgress: 0, notStarted: 0, deferred: 0 };
  for (const u of units)
    for (const ch of u.chapters) {
      for (const t of ch.topics) {
        r.total += 1;
        r.planned += t.planned_periods;
        r.used += t.periods_used;
        if (t.status === "Completed") r.completed += 1;
        else if (t.status === "Delayed") r.delayed += 1;
        else if (t.status === "In Progress") r.inProgress += 1;
        else if (t.status === "Deferred") r.deferred += 1;
        else r.notStarted += 1;
      }
    }
  r.pct = r.planned ? Math.min(100, Math.round((r.used / r.planned) * 1000) / 10) : 0;
  return r;
}

/**
 * Pace + risk analysis for a subject in a section.
 * plannedPctToDate: % of periods whose planned window has started (or fully: ended) by today
 * paceDays = (actualPct - plannedPct) / 100 * totalDays → days ahead/behind (approx by window)
 */
export function paceAnalysis(tree, today = todayStr()) {
  const topics = [];
  for (const u of tree.units) for (const ch of u.chapters) topics.push(...ch.topics);
  if (!topics.length) return { plannedPct: 0, actualPct: 0, paceDays: 0, atRisk: false, projectionNote: "" };
  const planned = topics.reduce((a, t) => a + t.planned_periods, 0);
  const used = topics.reduce((a, t) => a + t.periods_used, 0);
  // planned-to-date: topics whose planned_start <= today count fully; current window counts fraction
  let plannedToDate = 0;
  for (const t of topics) {
    if (!t.planned_start) continue;
    if (t.planned_end <= today) plannedToDate += t.planned_periods;
    else if (t.planned_start <= today) {
      const span = Math.max(1, daysBetween(t.planned_start, t.planned_end));
      const gone = Math.max(0, daysBetween(t.planned_start, today));
      plannedToDate += t.planned_periods * Math.min(1, gone / span);
    }
  }
  const actualPct = planned ? Math.round((used / planned) * 1000) / 10 : 0;
  const plannedPct = planned ? Math.round((plannedToDate / planned) * 1000) / 10 : 0;
  const paceDays = Math.round(((actualPct - plannedPct) / 100) * 180); // approx school days in year
  // at risk: projected finish beyond term end (2027-03-10) at current pace
  let atRisk = false;
  let projectionNote = "On track";
  if (plannedPct > 5 && actualPct < plannedPct - 8) {
    atRisk = true;
    projectionNote = `Behind plan by ${Math.abs(paceDays)} days at current pace`;
  }
  return { plannedPct, actualPct, paceDays, atRisk, projectionNote };
}
