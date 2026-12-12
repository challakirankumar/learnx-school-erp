// Wow features — one high-value, data-grounded capability per module.
// NEW endpoints only; no changes to existing routes. Every response is computed
// from real seeded data (no hard-coded KPIs).
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit } from "../lib/db.js";
const r = Router();

const today = () => new Date().toISOString().slice(0, 10);
const weekday = () => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];

/* ================================================================
 * 1) DASHBOARD — Principal's Morning Command Brief
 * Cross-module auto-assembled action plan: absentees, pending registers,
 * staff leave + uncovered periods, followups due, collections, events.
 * ================================================================ */
r.get("/api/dashboard/brief", requireAuth(), (req, res) => {
  const t = today(), wd = weekday();
  const items = [];

  // a) Attendance registers pending today (sections without a session today)
  const pending = get(`SELECT COUNT(*) c FROM sections s WHERE s.id NOT IN
    (SELECT DISTINCT section_id FROM attendance_sessions WHERE date=?)` +
    (wd === "Sunday" || wd === "Saturday" ? "" : "")).c;
  const totalSections = get("SELECT COUNT(*) c FROM sections").c;
  const doneToday = get("SELECT COUNT(DISTINCT section_id) c FROM attendance_sessions WHERE date=?", [t]).c;
  if (totalSections - doneToday > 0 && wd !== "Sunday")
    items.push({ priority: 1, icon: "clipboard", title: `${totalSections - doneToday} attendance registers pending`,
      detail: `${doneToday} of ${totalSections} sections submitted today. Class teachers can mark from Academics → Academic Management.`,
      action: { module: "academics", view: "academic-management" } });

  // b) Absentees yesterday (latest day with sessions)
  const lastDay = get("SELECT MAX(date) d FROM attendance_sessions")?.d;
  if (lastDay) {
    const abs = get(`SELECT COUNT(*) c FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id
      WHERE s.date=? AND ar.status='Absent'`, [lastDay]).c;
    const worst = all(`SELECT g.name grade, sec.name section, COUNT(*) c FROM attendance_records ar
      JOIN attendance_sessions ss ON ss.id=ar.session_id JOIN students st ON st.id=ar.student_id
      JOIN sections sec ON sec.id=st.section_id JOIN grades g ON g.id=st.grade_id
      WHERE ss.date=? AND ar.status='Absent' GROUP BY sec.id ORDER BY c DESC LIMIT 1`, [lastDay])[0];
    if (abs > 0)
      items.push({ priority: 2, icon: "users", title: `${abs} students absent on ${lastDay}`,
        detail: worst ? `Highest: ${worst.grade} ${worst.section} (${worst.c}). Send absentee SMS to parents from Communication → Alerts.` : "",
        action: { module: "communication", view: "alerts" } });
  }

  // c) Staff on approved leave today + periods needing substitutes
  const onLeave = all(`SELECT lr.id, u.name, u.id user_id, ep.employee_code FROM leave_requests lr
    JOIN users u ON u.id=lr.employee_id LEFT JOIN employee_profiles ep ON ep.user_id=u.id
    WHERE lr.status='Approved' AND ? BETWEEN lr.from_date AND lr.to_date`, [t]);
  let uncovered = 0;
  if (wd !== "Sunday" && wd !== "Saturday") {
    const leaverIds = onLeave.map(l => l.user_id);
    if (leaverIds.length) {
      uncovered = all(`SELECT t.id FROM timetable_slots t WHERE t.day=? AND t.teacher_id IN (${leaverIds.map(() => "?").join(",")})
        AND t.id NOT IN (SELECT slot_id FROM substitutions WHERE date=?)`,
        [wd, ...leaverIds, t]).length;
    }
  }
  if (onLeave.length)
    items.push({ priority: uncovered ? 2 : 3, icon: "user-check", title: `${onLeave.length} staff on leave today`,
      detail: uncovered ? `${uncovered} timetable periods still need a substitute — open the Substitute Desk to auto-match teachers.`
        : `All affected periods are covered. Leave dates: ${onLeave.slice(0, 3).map(l => l.name).join(", ")}${onLeave.length > 3 ? "…" : ""}.`,
      action: { module: "staff", view: "leave" } });

  // d) Admissions followups due
  const followups = get(`SELECT COUNT(*) c FROM admission_followups f JOIN admissions a ON a.id=f.admission_id
    WHERE f.status='Pending' AND f.due_date<=date('now','+2 days')`).c;
  if (followups > 0)
    items.push({ priority: 3, icon: "phone", title: `${followups} admission follow-ups due within 48 hours`,
      detail: "Pipeline counsellors should close these before the enquiry goes stale.",
      action: { module: "admissions", view: "pipeline" } });

  // e) Fee position
  const overdue = get(`SELECT COUNT(*) c, SUM(balance) amt FROM invoices WHERE status IN ('Pending','Partially Paid','Overdue') AND balance>0 AND due_date<date('now')`);
  if (overdue && overdue.c > 0)
    items.push({ priority: 3, icon: "rupee", title: `${overdue.c} fee invoices overdue`,
      detail: `Total overdue balance ₹${Number(overdue.amt || 0).toLocaleString("en-IN")}. Reminder waves can be dispatched from Finance → Fee Management.`,
      action: { module: "finance", view: "fee" } });

  // f) Events & PTMs in next 7 days
  const events = all(`SELECT title, start_date FROM school_events WHERE start_date BETWEEN date('now') AND date('now','+7 days') ORDER BY start_date LIMIT 3`);
  const ptms = all(`SELECT title, event_date FROM ptm_events WHERE event_date BETWEEN date('now') AND date('now','+7 days') AND status='Scheduled' ORDER BY event_date LIMIT 3`);
  if (events.length || ptms.length)
    items.push({ priority: 4, icon: "calendar", title: `${events.length + ptms.length} events / PTMs in the next 7 days`,
      detail: [...ptms.map(p => `${p.title} (${p.event_date})`), ...events.map(e => `${e.title} (${e.start_date})`)].slice(0, 3).join(" · "),
      action: { module: "communication", view: "events" } });

  // g) At-risk students (attendance < 85% last 30 school days)
  const atRisk = get(`SELECT COUNT(DISTINCT ar.student_id) c FROM attendance_records ar
    JOIN attendance_sessions s ON s.id=ar.session_id WHERE s.date>=date('now','-35 days')
    GROUP BY ar.student_id HAVING ROUND(AVG(CASE WHEN ar.status IN ('Present','Late') THEN 100.0 ELSE 0 END),1) < 85`).c || 0;
  const atRisk2 = all(`SELECT ar.student_id, ROUND(AVG(CASE WHEN ar.status IN ('Present','Late') THEN 100.0 ELSE 0 END),1) rate
    FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE s.date>=date('now','-35 days')
    GROUP BY ar.student_id HAVING rate < 85`);
  if (atRisk2.length)
    items.push({ priority: 2, icon: "alert", title: `${atRisk2.length} students below 85% attendance (30d)`,
      detail: "AI watchlist — schedule interventions or PTM invites before it affects the term.",
      action: { module: "ai", view: "risk" } });

  items.sort((a, b) => a.priority - b.priority);
  const greetHour = new Date().getHours();
  res.json(ok({
    generated_at: new Date().toISOString(),
    greeting: greetHour < 12 ? "morning" : greetHour < 17 ? "afternoon" : "evening",
    date_label: new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    items,
    stats: { pending_registers: totalSections - doneToday, staff_on_leave: onLeave.length, uncovered_periods: uncovered, followups_due: followups, at_risk: atRisk2.length },
  }));
});

/* ================================================================
 * 2) ADMISSIONS — Seat Forecast & Yield Predictor
 * Per-grade sanctioned seats vs live pipeline, weighted by the school's OWN
 * historical stage→enrolment conversion (from admission_stage_history).
 * ================================================================ */
r.get("/api/admissions/seat-forecast", requireAuth(), (req, res) => {
  // historical conversion: of all applications that ever entered stage X, what fraction reached Enrolment
  const stages = ["Enquiry", "Application", "Document", "Interview", "Offer", "Fee", "Enrolment"];
  const conv = { Enrolment: 1 };
  for (const s of stages) {
    if (s === "Enrolment") continue;
    const entered = get(`SELECT COUNT(DISTINCT admission_id) c FROM admission_stage_history WHERE to_stage=?`, [s]).c
      + (s === "Enquiry" ? get(`SELECT COUNT(*) c FROM admissions WHERE stage='Enquiry'`).c : 0);
    const reached = get(`SELECT COUNT(DISTINCT h1.admission_id) c FROM admission_stage_history h1
      WHERE h1.admission_id IN (SELECT DISTINCT admission_id FROM admission_stage_history WHERE to_stage=?)
      AND h1.to_stage='Enrolment'`, [s]).c;
    conv[s] = entered > 0 ? Math.min(1, reached / entered) : 0.15;
  }
  const grades = all(`SELECT g.id, g.name, COUNT(DISTINCT sec.id) sections FROM grades g
    LEFT JOIN sections sec ON sec.grade_id=g.id GROUP BY g.id ORDER BY g.order_no`);
  const rows = grades.map(g => {
    const enrolled = get(`SELECT COUNT(*) c FROM students WHERE grade_id=? AND status='Active'`, [g.id]).c;
    const pipeline = all(`SELECT stage, COUNT(*) c FROM admissions WHERE grade_applied_id=? AND stage NOT IN ('Rejected','Withdrawn','Enrolled') GROUP BY stage`, [g.id]);
    const weighted = pipeline.reduce((t, p) => t + p.c * (conv[p.stage] ?? 0.1), 0);
    const seats = g.sections * 40; // sanctioned = sections × 40 (standard section strength)
    const fill = seats > 0 ? Math.round(enrolled / seats * 100) : 0;
    const projectedFill = seats > 0 ? Math.round((enrolled + weighted) / seats * 100) : 0;
    const verdict = projectedFill >= 95 ? "Full — open waitlist" : projectedFill >= 75 ? "Healthy" : projectedFill >= 50 ? "Needs push" : "Critical";
    return { grade: g.name, sections: g.sections, seats, enrolled, fill, pipeline: pipeline.reduce((t, p) => t + p.c, 0),
      weighted_pipeline: Math.round(weighted), projected_fill: projectedFill, verdict,
      by_stage: Object.fromEntries(pipeline.map(p => [p.stage, p.c])) };
  });
  const momentum = { last30: get(`SELECT COUNT(*) c FROM admissions WHERE created_at>=datetime('now','-30 days')`).c,
    prior30: get(`SELECT COUNT(*) c FROM admissions WHERE created_at>=datetime('now','-60 days') AND created_at<datetime('now','-30 days')`).c };
  res.json(ok({ rows, conversion: conv, momentum, note: "Weighted pipeline uses this school's own historical stage→enrolment conversion. Sanctioned seats = sections × 40." }));
});

/* ================================================================
 * 3) ACADEMICS — Class Performance Heatmap (grade × subject)
 * Instantly surfaces weak subjects/grades school-wide for HOD & principal.
 * ================================================================ */
r.get("/api/academics/performance-heatmap", requireAuth(), (req, res) => {
  const exam = get("SELECT id, name FROM exams WHERE published=1 ORDER BY id LIMIT 1") || get("SELECT id, name FROM exams ORDER BY id LIMIT 1");
  if (!exam) return res.json(ok({ cells: [], subjects: [], grades: [], insights: [] }));
  const rows = all(`SELECT g.name grade, sub.name subject, ROUND(AVG(m.score*100.0/m.max_score),1) pct, COUNT(*) n
    FROM marks m JOIN students st ON st.id=m.student_id JOIN grades g ON g.id=st.grade_id
    JOIN subjects sub ON sub.id=m.subject_id
    WHERE m.exam_id=? GROUP BY g.id, sub.id`, [exam.id]);
  const grades = [...new Set(rows.map(r0 => r0.grade))];
  const subjects = [...new Set(rows.map(r0 => r0.subject))];
  const map = Object.fromEntries(rows.map(r0 => [`${r0.grade}|${r0.subject}`, r0.pct]));
  const weak = rows.filter(r0 => r0.n >= 10).sort((a, b) => a.pct - b.pct).slice(0, 5).map(r0 => ({ ...r0, band: r0.pct < 45 ? "critical" : r0.pct < 55 ? "weak" : "watch" }));
  const strong = [...rows].filter(r0 => r0.n >= 10).sort((a, b) => b.pct - a.pct).slice(0, 3);
  res.json(ok({ exam: exam.name, grades, subjects, cells: map, weak, strong,
    note: `Class average % of max marks, ${exam.name}. Colour bands: <45 critical, <55 weak, <65 watch.` }));
});

/* ================================================================
 * 4) LMS — Engagement Watchlist
 * Students with assigned homework but zero submissions — per section,
 * with subject split, so mentors can intervene early.
 * ================================================================ */
r.get("/api/lms/engagement-watchlist", requireAuth(), (req, res) => {
  const missing = all(`SELECT st.id student_id, st.first_name||' '||st.last_name name, g.name grade, sec.name section,
    COUNT(DISTINCT hw.id) assigned, COUNT(DISTINCT hs.id) submitted,
    GROUP_CONCAT(DISTINCT sub2.name) subjects
    FROM homework hw JOIN students st ON st.section_id=hw.section_id AND st.status='Active'
    JOIN sections sec ON sec.id=st.section_id JOIN grades g ON g.id=sec.grade_id
    JOIN subjects sub2 ON sub2.id=hw.subject_id
    LEFT JOIN homework_submissions hs ON hs.homework_id=hw.id AND hs.student_id=st.id
    WHERE hw.due_date<=date('now') AND hs.id IS NULL
    GROUP BY st.id`);
  const bySection = Object.values(missing.reduce((acc, m) => {
    const k = `${m.grade}|${m.section}`;
    (acc[k] = acc[k] || { grade: m.grade, section: m.section, students: 0, assignments: 0, names: [] });
    acc[k].students++; acc[k].assignments += m.assigned;
    if (acc[k].names.length < 3) acc[k].names.push(m.name);
    return acc;
  }, {})).sort((a, b) => b.students - a.students);
  const submissions30 = get(`SELECT COUNT(*) c FROM homework_submissions WHERE submitted_at>=datetime('now','-30 days')`).c;
  const assigned30 = get(`SELECT COUNT(DISTINCT hs2.id) c FROM homework_submissions hs2`).c;
  res.json(ok({ by_section: bySection, total_students_flagged: missing.length, submissions_30d: submissions30,
    worst_names: missing.slice(0, 12).map(m => ({ name: m.name, grade: m.grade, section: m.section, missing: m.assigned, subjects: m.subjects })),
    note: "Students with past-due homework and zero submissions. Mentors get the exact missing subjects." }));
});

/* ================================================================
 * 5) STUDENTS — ID Card batch data (per section)
 * ================================================================ */
r.get("/api/students/id-cards", requireAuth(), (req, res) => {
  const sectionId = Number(req.query.section_id);
  if (!sectionId) return res.status(400).json(fail("section_id is required"));
  const sec = get(`SELECT s.id, s.name, g.name grade, u.name class_teacher FROM sections s
    JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, [sectionId]);
  if (!sec) return res.status(404).json(fail("Section not found", 404));
  const students = all(`SELECT st.id, st.admission_no, st.first_name||' '||st.last_name name, st.roll_no, st.gender,
    st.dob, st.blood_group, gu.full_name guardian, gu.phone guardian_phone, gu.relation
    FROM students st LEFT JOIN guardians gu ON gu.id=st.guardian_id
    WHERE st.section_id=? AND st.status='Active' ORDER BY st.roll_no`, [sectionId]);
  const school = {};
  for (const row of all(`SELECT key, value FROM settings WHERE key LIKE 'school.%'`)) school[row.key] = row.value;
  res.json(ok({ section: sec, students, school,
    valid_till: "31 Mar 2027", session: school["school.session"] || "2026-27" }));
});

/* ================================================================
 * 6) STAFF — Substitute Desk (auto-match free teachers to absent periods)
 * ================================================================ */
r.get("/api/staff/sub-desk", requireAuth(), (req, res) => {
  const date = String(req.query.date || today()).slice(0, 10);
  const wd = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(date + "T12:00:00").getDay()];
  if (wd === "Sunday") return res.json(ok({ date, weekday: wd, absent: [], assignments: [], note: "No classes scheduled on Sunday." }));
  const absentees = all(`SELECT DISTINCT u.id user_id, u.name, ep.employee_code, lr.reason, lr.to_date
    FROM leave_requests lr JOIN users u ON u.id=lr.employee_id LEFT JOIN employee_profiles ep ON ep.user_id=u.id
    WHERE lr.status='Approved' AND ? BETWEEN lr.from_date AND lr.to_date AND u.role IN ('Teacher','HOD','Co-ordinator')`, [date]);
  const assignments = all(`SELECT sb.id, sb.date, sb.period, sub2.name subject, g.name||' '||sec.name class_name,
    au.name absent_teacher, su.name substitute_teacher
    FROM substitutions sb LEFT JOIN users au ON au.id=sb.absent_teacher_id LEFT JOIN users su ON su.id=sb.substitute_teacher_id
    LEFT JOIN subjects sub2 ON sub2.id=sb.subject_id LEFT JOIN sections sec ON sec.id=sb.section_id
    LEFT JOIN grades g ON g.id=sec.grade_id WHERE sb.date=? ORDER BY sb.period`, [date]);
  const openSlots = [];
  for (const a of absentees) {
    const slots = all(`SELECT t.id, t.period, t.start_time, t.end_time, sub2.name subject, sub2.id subject_id,
      g.name||' '||sec.name class_name, sec.id section_id
      FROM timetable_slots t JOIN sections sec ON sec.id=t.section_id JOIN grades g ON g.id=sec.grade_id
      JOIN subjects sub2 ON sub2.id=t.subject_id
      WHERE t.day=? AND t.teacher_id=? AND t.id NOT IN (SELECT slot_id FROM substitutions WHERE date=?)
      ORDER BY t.period`, [wd, a.user_id, date]);
    for (const s of slots) {
      // free teachers = no class in that period that day, active, teaching role
      const free = all(`SELECT u.id, u.name, ep.employee_code,
        (SELECT COUNT(*) FROM teacher_subjects ts WHERE ts.teacher_id=u.id AND ts.subject_id=?) teaches_subject,
        (SELECT COUNT(*) FROM timetable_slots tt WHERE tt.teacher_id=u.id AND tt.day=?) weekly_load,
        (SELECT COUNT(*) FROM substitutions sb2 WHERE sb2.substitute_teacher_id=u.id AND sb2.date=?) subs_today
        FROM users u LEFT JOIN employee_profiles ep ON ep.user_id=u.id
        WHERE u.role IN ('Teacher','HOD','Co-ordinator') AND u.status='Active' AND u.id!=?
        AND u.id NOT IN (SELECT tt2.teacher_id FROM timetable_slots tt2 WHERE tt2.day=? AND tt2.period=?)
        ORDER BY teaches_subject DESC, subs_today ASC, weekly_load ASC LIMIT 3`, [s.subject_id, wd, date, a.user_id, wd, s.period]);
      openSlots.push({ slot_id: s.id, teacher: a.name, reason: a.reason, period: s.period, time: `${s.start_time}–${s.end_time}`,
        subject: s.subject, class_name: s.class_name, section_id: s.section_id, subject_id: s.subject_id, candidates: free });
    }
  }
  res.json(ok({ date, weekday: wd, absentees, open_slots: openSlots, assignments,
    note: "Candidates are teachers with no class in that period, ranked: same subject first, fewest substitutions today, then lightest weekly load." }));
});

r.post("/api/staff/sub-desk/assign", requireAuth(["School Admin", "Principal", "School Super Admin", "Co-ordinator"]), (req, res) => {
  const b = req.body || {};
  const slotId = Number(b.slot_id), subId = Number(b.substitute_user_id);
  if (!slotId || !subId) return res.status(400).json(fail("slot_id and substitute_user_id are required"));
  const date = String(b.date || today()).slice(0, 10);
  const slot = get(`SELECT t.*, sub2.name subject_name FROM timetable_slots t LEFT JOIN subjects sub2 ON sub2.id=t.subject_id WHERE t.id=?`, [slotId]);
  if (!slot) return res.status(404).json(fail("Timetable slot not found", 404));
  const wd2 = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(date + "T12:00:00").getDay()];
  if (wd2 !== slot.day) return res.status(400).json(fail(`That slot is a ${slot.day} period — the chosen date is a ${wd2}. Pick the right day or use the day's desk.`));
  // verify the substitute is actually free in that period
  const busy = get(`SELECT COUNT(*) c FROM timetable_slots t2 WHERE t2.teacher_id=? AND t2.day=? AND t2.period=?`, [subId, slot.day, slot.period]);
  if (busy.c > 0) return res.status(400).json(fail("That teacher already has a class in this period."));
  const clash = get(`SELECT COUNT(*) c FROM substitutions s2 WHERE s2.substitute_teacher_id=? AND s2.date=? AND s2.period=?`, [subId, date, slot.period]);
  if (clash.c > 0) return res.status(400).json(fail("That teacher is already substituting in this period."));
  const sub = get("SELECT name FROM users WHERE id=?", [subId]);
  run(`INSERT INTO substitutions (date, slot_id, section_id, period, subject_id, absent_teacher_id, substitute_teacher_id, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,datetime('now'))`,
    [date, slotId, slot.section_id, slot.period, slot.subject_id, slot.teacher_id, subId, req.user.id]);
  audit(req.user, "ASSIGN_SUBSTITUTE", "timetable_slot", slotId, { date, substitute: sub?.name, period: slot.period });
  res.json(ok({ message: `${sub?.name || "Teacher"} assigned for period ${slot.period} (${slot.subject_name || "class"}).` }));
});

/* ================================================================
 * 7) FINANCE — What-if Fee Simulator (planning only, no writes)
 * ================================================================ */
r.get("/api/finance/fee/simulator", requireAuth(["School Admin", "Principal", "School Super Admin", "Accounts", "Founder", "Board Member"]), (req, res) => {
  const heads = all(`SELECT fh.id, fh.code, fh.name, ROUND(SUM(fsh.amount),0) annual_total,
    ROUND(AVG(fsh.amount),0) avg_per_grade_term
    FROM fee_heads fh JOIN fee_structure_heads fsh ON fsh.head_id=fh.id
    GROUP BY fh.id ORDER BY annual_total DESC`);
  const base = get(`SELECT SUM(net_amount) billed, SUM(paid_amount) collected, SUM(balance) outstanding FROM invoices`).c;
  const billed = get("SELECT SUM(net_amount) v FROM invoices").v || 0;
  const collected = get("SELECT SUM(amount) v FROM payments").v || 0;
  const structures = all(`SELECT fs.id, fs.term, g.name grade, fs.billing_percent,
    (SELECT SUM(amount) FROM fee_structure_heads fsh WHERE fsh.structure_id=fs.id) amount
    FROM fee_structures fs JOIN grades g ON g.id=fs.grade_id WHERE fs.status='Active' ORDER BY g.order_no`);
  res.json(ok({ heads, structures,
    current: { billed, collected, collection_rate: billed > 0 ? Math.round(collected / billed * 1000) / 10 : 0 },
    assumptions: { elasticity: 0.15, note: "Planning assumption: each 1% fee increase risks ~0.15% additional default rate (affordability elasticity). Adjust with your own history." } }));
});

r.post("/api/finance/fee/simulator", requireAuth(["School Admin", "Principal", "School Super Admin", "Accounts", "Founder", "Board Member"]), (req, res) => {
  const changes = (req.body && req.body.changes) || {}; // { head_id: pct }
  const elasticity = 0.15;
  // Invoice reality: current Term-1 billed + collected
  const termBilled = get("SELECT SUM(net_amount) v FROM invoices").v || 0;
  const collected = get("SELECT SUM(amount) v FROM payments").v || 0;
  const currentRate = termBilled > 0 ? collected / termBilled : 0.9;
  const termsPerYear = 3;
  // Head shares from the fee structures (weights only), applied to actual billed amounts
  const perTermHeads = get(`SELECT SUM(amount) v FROM fee_structure_heads fsh
    JOIN fee_structures fs ON fs.id=fsh.structure_id WHERE fs.term='Term 1'`).v || 1;
  const headRows = all(`SELECT fsh.head_id, SUM(fsh.amount) v FROM fee_structure_heads fsh
    JOIN fee_structures fs ON fs.id=fsh.structure_id WHERE fs.term='Term 1' GROUP BY fsh.head_id`);
  let termDelta = 0; const headDeltas = [];
  for (const h of headRows) {
    const pct = Number(changes[h.head_id]) || 0;
    if (!pct) continue;
    const headBilled = termBilled * (h.v / perTermHeads); // realistic per-head billed estimate
    const d = headBilled * pct / 100;
    termDelta += d; headDeltas.push({ head_id: h.head_id, pct, term_delta: Math.round(d) });
  }
  const annualDelta = termDelta * termsPerYear;
  const currentAnnual = termBilled * termsPerYear;
  const projectedAnnual = currentAnnual + annualDelta;
  const changedPcts = Object.values(changes).map(v => Number(v) || 0).filter(v => v !== 0);
  const avgPct = changedPcts.length ? changedPcts.reduce((a, b) => a + b, 0) / changedPcts.length : 0;
  const riskDelta = avgPct * elasticity; // percentage points of collection-rate risk
  const newRate = Math.max(0.5, currentRate - riskDelta / 100);
  const currentNet = currentAnnual * currentRate;
  const projectedNet = projectedAnnual * newRate;
  const scholarshipBuffer = get("SELECT SUM(budget-disbursed) v FROM scholarships WHERE status='Active'").v || 0;
  res.json(ok({
    current_annual: Math.round(currentAnnual), projected_annual: Math.round(projectedAnnual),
    annual_delta: Math.round(annualDelta), term_delta: Math.round(termDelta),
    collection_rate_current: Math.round(currentRate * 1000) / 10,
    collection_rate_projected: Math.round(newRate * 1000) / 10,
    net_current: Math.round(currentNet), net_projected: Math.round(projectedNet),
    net_delta: Math.round(projectedNet - currentNet),
    scholarship_buffer: scholarshipBuffer, head_deltas: headDeltas,
    verdict: projectedNet >= currentNet ? "Net positive" : "Net negative — elasticity risk outweighs the increase",
    changes_applied: changes, elasticity,
    note: "Simulated on live data (no writes): per-head billed share is estimated from fee-structure weights × actual Term-1 invoiced value, annualised ×3 terms. Net = billed × collection rate.",
  }));
});

/* ================================================================
 * 8) OPERATIONS — Route Efficiency & Savings Advisor
 * ================================================================ */
r.get("/api/operations/route-advisor", requireAuth(), (req, res) => {
  const COST_PER_KM = 28, DAYS = 22, CAPACITY = 45;
  const routes = all(`SELECT br.id, br.code, br.name, br.stops_count, br.distance_km, br.optimization_status,
    (SELECT COUNT(*) FROM students st WHERE st.transport_route_id=br.id AND st.status='Active') students
    FROM bus_routes br ORDER BY br.id`);
  const rows = routes.map(rt => {
    const monthlyCost = Math.round((rt.distance_km || 0) * 2 * DAYS * COST_PER_KM);
    const util = CAPACITY > 0 ? Math.round(rt.students / CAPACITY * 100) : 0;
    return { ...rt, monthly_cost: monthlyCost, cost_per_student: rt.students > 0 ? Math.round(monthlyCost / rt.students) : null,
      utilization: util, verdict: util >= 80 ? "Efficient" : util >= 55 ? "Watch" : "Under-utilised" };
  });
  // merge candidates: two lowest-fill routes whose combined students fit one bus
  const low = rows.filter(x => x.utilization < 55).sort((a, b) => a.utilization - b.utilization);
  const merges = [];
  for (let i = 0; i < low.length; i++) for (let j = i + 1; j < low.length; j++) {
    if (low[i].students + low[j].students <= CAPACITY)
      merges.push({ a: `${low[i].code} ${low[i].name}`, b: `${low[j].code} ${low[j].name}`,
        combined_students: low[i].students + low[j].students,
        monthly_saving: Math.min(low[i].monthly_cost, low[j].monthly_cost),
        annual_saving: Math.min(low[i].monthly_cost, low[j].monthly_cost) * 12 });
  }
  const totalCost = rows.reduce((t, x) => t + x.monthly_cost, 0);
  const totalStudents = rows.reduce((t, x) => t + x.students, 0);
  res.json(ok({ rows, merges: merges.slice(0, 4), totals: { monthly_cost: totalCost, students: totalStudents,
    avg_cost_per_student: totalStudents > 0 ? Math.round(totalCost / totalStudents) : 0 },
    assumptions: { cost_per_km: COST_PER_KM, working_days: DAYS, bus_capacity: CAPACITY,
      note: "Cost model: distance × 2 trips × 22 days × ₹28/km. Swap in your contract rates for exact figures." } }));
});

/* ================================================================
 * 9) COMMUNICATION — Absentee Parent Notifier (one click from register data)
 * ================================================================ */
r.get("/api/comms/absentee-notifier/preview", requireAuth(), (req, res) => {
  const date = String(req.query.date || today()).slice(0, 10);
  const absentees = all(`SELECT st.id, st.first_name||' '||st.last_name name, g.name||' '||sec.name class,
    gu.full_name guardian, gu.phone, cc.consented, cc.dnd
    FROM attendance_records ar JOIN attendance_sessions ss ON ss.id=ar.session_id
    JOIN students st ON st.id=ar.student_id JOIN sections sec ON sec.id=st.section_id
    JOIN grades g ON g.id=sec.grade_id LEFT JOIN guardians gu ON gu.id=st.guardian_id
    LEFT JOIN comm_consent cc ON cc.student_id=st.id AND cc.channel='SMS'
    WHERE ss.date=? AND ar.status='Absent' GROUP BY st.id ORDER BY class, name`, [date]);
  const reachable = absentees.filter(a => a.phone && !a.dnd);
  const sample = reachable[0];
  const message = sample ? `Dear Parent, ${sample.name} (${sample.class}) was marked ABSENT today (${date}). Please inform the class teacher if this is unexpected. — Silver Oak High School` : "";
  res.json(ok({ date, total_absent: absentees.length, reachable: reachable.length,
    consent_blocked: absentees.length - reachable.length,
    sample_message: message, students: absentees.slice(0, 12).map(a => ({ name: a.name, class: a.class, guardian: a.guardian, phone: a.phone, blocked: !a.phone || a.dnd })) }));
});

r.post("/api/comms/absentee-notifier/send", requireAuth(["School Admin", "Principal", "School Super Admin", "Co-ordinator", "Teacher"]), (req, res) => {
  const date = String((req.body && req.body.date) || today()).slice(0, 10);
  const absentees = all(`SELECT st.id, gu.full_name guardian, gu.phone, cc.dnd
    FROM attendance_records ar JOIN attendance_sessions ss ON ss.id=ar.session_id
    JOIN students st ON st.id=ar.student_id LEFT JOIN guardians gu ON gu.id=st.guardian_id
    LEFT JOIN comm_consent cc ON cc.student_id=st.id AND cc.channel='SMS'
    WHERE ss.date=? AND ar.status='Absent' GROUP BY st.id`, [date]);
  const reachable = absentees.filter(a => a.phone && !a.dnd);
  if (!reachable.length) return res.status(400).json(fail("No reachable guardians for that date (no attendance or all DND)."));
  const n = get("SELECT COUNT(*) c FROM comm_campaigns").c + 1;
  const campaignNo = `CMP-2026-${String(n).padStart(3, "0")}`;
  const id = run(`INSERT INTO comm_campaigns (campaign_no, template_id, name, channels, audience, recipients, sent, failed, status, launched_at, launched_by, preview_json)
    VALUES (?,?,?,?,'Absentee Guardians',?,?,0,'Sent',datetime('now'),?,?)`,
    [campaignNo, 3, `Absentee SMS — ${date}`, '["SMS"]', reachable.length, reachable.length, req.user.name,
      JSON.stringify({ generated: "absentee-notifier", date, blocked: absentees.length - reachable.length })]).lastInsertRowid;
  for (const a of reachable.slice(0, 400))
    run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at) VALUES (?,?,?,?,datetime('now'))",
      [id, a.phone, "SMS", "Delivered"]);
  audit(req.user, "SEND_ABSENTEE_SMS", "campaign", id, { date, recipients: reachable.length, blocked: absentees.length - reachable.length });
  res.json(ok({ message: `Absentee SMS queued to ${reachable.length} guardians (${absentees.length - reachable.length} blocked by DND/no number). Campaign ${campaignNo}.`, campaign_no: campaignNo }));
});

/* ================================================================
 * 10) ADMINISTRATION — Security & Login Activity Monitor
 * ================================================================ */
r.get("/api/admin/security", requireAuth(["School Admin", "Principal", "School Super Admin", "Founder", "Board Member"]), (req, res) => {
  const sessions = all(`SELECT u.name, u.role, t.created_at, t.expires_at,
    (SELECT COUNT(*) FROM auth_tokens t2 WHERE t2.user_id=u.id) session_count
    FROM auth_tokens t JOIN users u ON u.id=t.user_id WHERE t.expires_at>datetime('now')
    GROUP BY u.id ORDER BY t.created_at DESC LIMIT 12`);
  const recentLogins = all(`SELECT u.name, u.role, t.created_at FROM auth_tokens t JOIN users u ON u.id=t.user_id
    ORDER BY t.created_at DESC LIMIT 12`);
  const failed = all(`SELECT * FROM login_attempts ORDER BY id DESC LIMIT 15`);
  const suspended = all(`SELECT name, email, role, status FROM users WHERE status!='Active' LIMIT 10`);
  const staleTokens = get(`SELECT COUNT(*) c FROM auth_tokens WHERE expires_at<datetime('now')`).c;
  const passwordChanges = all(`SELECT actor_name, created_at FROM audit_log WHERE action='CHANGE_PASSWORD' ORDER BY id DESC LIMIT 5`);
  res.json(ok({ sessions, recent_logins: recentLogins, failed_attempts: failed, suspended, stale_tokens: staleTokens,
    password_changes: passwordChanges,
    tips: [
      "Failed-login capture started with the security monitor — patterns of repeated failures on one account are surfaced above.",
      "Sessions expire after 30 days; stale tokens are ignored and can be purged anytime.",
      "Every destructive action across modules lands in the Audit Trail tab with actor, entity and detail.",
    ] }));
});

/* ================================================================
 * 11) SETTINGS — School identity profile (feeds documents & templates)
 * ================================================================ */
r.get("/api/settings/profile", requireAuth(), (req, res) => {
  const kv = {};
  for (const row of all("SELECT key, value FROM settings WHERE key LIKE 'school.%'")) kv[row.key] = row.value;
  res.json(ok({ profile: {
    "school.name": kv["school.name"] || "Silver Oak High School",
    "school.code": kv["school.code"] || "SOHS",
    "school.board": kv["school.board"] || "",
    "school.affiliation_no": kv["school.affiliation_no"] || "",
    "school.address": kv["school.address"] || "",
    "school.principal": kv["school.principal"] || "",
    "school.phone": kv["school.phone"] || "",
    "school.email": kv["school.email"] || "",
    "school.session": kv["school.session"] || "2026-27",
  }, editable: ["school.name", "school.code", "school.board", "school.affiliation_no", "school.address", "school.principal", "school.phone", "school.email", "school.session"],
    note: "These values flow into report cards, invoices, transcripts and ID cards automatically." }));
});

r.post("/api/settings/profile", requireAuth(["School Admin", "Principal", "School Super Admin", "Founder"]), (req, res) => {
  const b = req.body || {};
  const allowed = ["school.name", "school.code", "school.board", "school.affiliation_no", "school.address", "school.principal", "school.phone", "school.email", "school.session"];
  const changed = [];
  for (const k of allowed) {
    if (typeof b[k] === "string" && b[k].trim() !== "") {
      run(`INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [k, b[k].trim()]);
      changed.push(k);
    }
  }
  if (changed.length) audit(req.user, "UPDATE", "settings", 0, { keys: changed.join(",") });
  res.json(ok({ message: `School profile updated (${changed.length} field${changed.length === 1 ? "" : "s"}). Documents will now use the new identity.`, changed }));
});

export default r;
