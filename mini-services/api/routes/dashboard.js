// Dashboard routes — hero metrics, approvals, operations, boardroom
import { Router } from "express";
import { q, q1, getSetting } from "../lib/db.js";

const r = Router();

/** campus (wing) filter → SQL for section grade level */
function campusWhere(campus) {
  if (campus === "primary") return " AND g.level BETWEEN 1 AND 5";
  if (campus === "middle") return " AND g.level BETWEEN 6 AND 8";
  if (campus === "high") return " AND g.level BETWEEN 9 AND 12";
  return "";
}

/** number of school days in last N days that have sessions */
function recentSchoolDays(n) {
  return q(`SELECT DISTINCT session_date FROM attendance_sessions ORDER BY session_date DESC LIMIT ?`, n).map((x) => x.session_date);
}

r.get("/", (req, res) => {
  const campus = req.query.campus || "all";
  const cw = campusWhere(campus);

  const school = {
    name: getSetting("school_name"),
    tagline: getSetting("school_tagline"),
    address: getSetting("school_address"),
    phone: getSetting("school_phone"),
    email: getSetting("school_email"),
    affiliation: getSetting("affiliation"),
    principal: getSetting("principal_name"),
    academic_year: getSetting("academic_year"),
  };

  // 1 — enrolled students
  const enrolled = q1(`SELECT COUNT(*) AS n FROM students st JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
                        WHERE st.status='ACTIVE'${cw}`).n;
  // enrollment trend: students admitted per month, last 14 months
  const enrollTrend = q(`SELECT substr(admission_date,1,7) AS m, COUNT(*) AS n FROM students st
                          JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
                          WHERE admission_date >= date('2026-10-14','-14 months')${cw}
                          GROUP BY m ORDER BY m`).map((x) => x.n);

  // 2 — attendance last 30 school days
  const att = q1(`SELECT SUM(asess.present) AS present, SUM(asess.total) AS total FROM attendance_sessions asess
                  JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
                  WHERE asess.session_date >= date('2026-10-14','-45 days')${cw}`);
  const attPct = att && att.total > 0 ? Math.round((att.present / att.total) * 1000) / 10 : 0;
  const attTrend = q(`SELECT session_date, SUM(present)*100.0/SUM(total) AS pct FROM attendance_sessions asess
                      JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
                      WHERE session_date >= date('2026-10-14','-45 days')${cw}
                      GROUP BY session_date ORDER BY session_date`).map((x) => Math.round(x.pct * 10) / 10);
  // last month vs previous for delta
  const todayRegisters = q(`SELECT asess.*, g.level FROM attendance_sessions asess
      JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id WHERE 1=1${cw} AND asess.session_date='2026-10-14'`);

  // 3 — collected MTD (payments in current month)
  const mtd = q1(`SELECT SUM(p.amount) AS total FROM payments p
                  JOIN invoices i ON i.id=p.invoice_id
                  JOIN students st ON st.id=i.student_id
                  JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
                  WHERE p.paid_at >= '2026-10-01' AND p.paid_at < '2026-11-01'${cw}`).total || 0;
  const prevMtd = q1(`SELECT SUM(p.amount) AS total FROM payments p
                  JOIN invoices i ON i.id=p.invoice_id
                  JOIN students st ON st.id=i.student_id
                  JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
                  WHERE p.paid_at >= '2026-09-01' AND p.paid_at < '2026-10-01'${cw}`).total || 0;
  const collectedTrend = q(`SELECT substr(p.paid_at,1,10) AS d, SUM(p.amount) AS n FROM payments p
                  JOIN invoices i ON i.id=p.invoice_id
                  JOIN students st ON st.id=i.student_id
                  JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
                  WHERE p.paid_at >= date('2026-10-14','-30 days')${cw} GROUP BY d ORDER BY d`).map((x) => x.n);

  // 4 — outstanding fees
  const out = q1(`SELECT SUM(i.amount - i.paid_amount) AS total, SUM(CASE WHEN i.status='OVERDUE' THEN 1 ELSE 0 END) AS overdue
                  FROM invoices i JOIN students st ON st.id=i.student_id
                  JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
                  WHERE i.amount > i.paid_amount${cw}`);
  const outstandingTrend = q(`SELECT substr(p.paid_at,1,10) AS d, SUM(p.amount) AS n FROM payments p
                  JOIN invoices i ON i.id=p.invoice_id
                  JOIN students st ON st.id=i.student_id
                  JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
                  WHERE p.paid_at >= date('2026-10-14','-30 days')${cw} GROUP BY d ORDER BY d`).map((x) => -(x.n));

  // 5 — live bus trips (afternoon shift today)
  const bus = q(`SELECT bt.*, br.name AS route_name FROM bus_trips bt JOIN bus_routes br ON br.id=bt.route_id
                 WHERE bt.trip_date='2026-10-14' AND bt.shift='AFTERNOON' AND bt.status IN ('IN_TRANSIT','ON_TIME','DELAYED')`);
  const onTime = bus.length > 0 && bus.every((t) => t.status === "ON_TIME");

  // 6 — active admissions pipeline
  const pipeline = q1(`SELECT COUNT(*) AS n FROM admissions WHERE status IN ('NEW','REVIEW','INTERVIEW','OFFERED')`).n;
  const pipelineTrend = q(`SELECT substr(applied_at,1,10) AS d, COUNT(*) AS n FROM admissions
                           WHERE applied_at >= date('2026-10-14','-30 days') GROUP BY d ORDER BY d`).map((x) => x.n);

  // registers today
  const totalSections = q1(`SELECT COUNT(*) AS n FROM sections s JOIN grades g ON g.id=s.grade_id WHERE 1=1${cw}`).n;
  const submittedToday = todayRegisters.length;
  const recentRegisters = q(`SELECT asess.id, asess.session_date, asess.status, asess.total, asess.present, asess.absent, asess.late,
                              asess.submitted_at, s.name AS section, g.name AS grade, g.level, t.full_name AS teacher
                              FROM attendance_sessions asess
                              JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
                              LEFT JOIN teachers t ON t.id=asess.submitted_by
                              WHERE asess.session_date='2026-10-14'${cw}
                              ORDER BY asess.submitted_at DESC LIMIT 12`);

  const approvalsCount = q1(`SELECT
      (SELECT COUNT(*) FROM admissions WHERE status IN ('NEW','REVIEW','INTERVIEW','OFFERED')) AS admissions,
      (SELECT COUNT(*) FROM leave_requests WHERE status='PENDING') AS leaves,
      (SELECT COUNT(*) FROM attendance_sessions WHERE status='SUBMITTED') AS registers`);

  res.json({
    school,
    metrics: {
      enrolled: { value: enrolled, trend: enrollTrend.length ? enrollTrend : [enrolled] },
      attendance30d: { value: attPct, status: attPct >= 90 ? "Healthy" : attPct >= 85 ? "Watch" : "At Risk", trend: attTrend.length ? attTrend : [attPct] },
      collectedMtd: {
        value: mtd,
        deltaPct: prevMtd > 0 ? Math.round(((mtd - prevMtd) / prevMtd) * 1000) / 10 : null,
        trend: collectedTrend.length ? collectedTrend : [mtd],
      },
      outstanding: { value: out.total || 0, invoicesOverdue: out.overdue || 0, trend: outstandingTrend.length ? outstandingTrend : [0] },
      liveBusTrips: { value: bus.length, onTime, trips: bus },
      activePipeline: { value: pipeline, trend: pipelineTrend.length ? pipelineTrend : [pipeline] },
    },
    registers: { submitted: submittedToday, totalSections, recent: recentRegisters },
    counts: approvalsCount,
  });
});

r.get("/approvals", (req, res) => {
  const admissions = q(`SELECT a.*, g.name AS grade_name FROM admissions a JOIN grades g ON g.id=a.grade_applied_id
                        WHERE a.status IN ('NEW','REVIEW','INTERVIEW','OFFERED') ORDER BY a.applied_at DESC`);
  const leaves = q(`SELECT lr.*, t.full_name AS teacher, t.designation, d.name AS department
                    FROM leave_requests lr JOIN teachers t ON t.id=lr.teacher_id
                    JOIN departments d ON d.id=t.department_id
                    WHERE lr.status='PENDING' ORDER BY lr.applied_at DESC`);
  const pendingRegisters = q(`SELECT asess.id, asess.session_date, asess.total, asess.present, asess.absent, asess.late,
                              s.name AS section, g.name AS grade, t.full_name AS teacher
                              FROM attendance_sessions asess
                              JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
                              LEFT JOIN teachers t ON t.id=asess.submitted_by
                              WHERE asess.status='SUBMITTED' ORDER BY asess.session_date DESC, asess.id DESC LIMIT 10`);
  res.json({ admissions, leaves, pendingRegisters });
});

r.get("/operations", (req, res) => {
  const trips = q(`SELECT bt.*, br.name AS route_name, br.driver, br.vehicle_no FROM bus_trips bt
                   JOIN bus_routes br ON br.id=bt.route_id WHERE bt.trip_date='2026-10-14' ORDER BY bt.shift, br.name`);
  const registersSubmitted = q1(`SELECT COUNT(*) AS n FROM attendance_sessions WHERE session_date='2026-10-14'`).n;
  const registersPending = q1(`SELECT (SELECT COUNT(*) FROM sections) - (SELECT COUNT(DISTINCT section_id) FROM attendance_sessions WHERE session_date='2026-10-14') AS n`).n;
  const markEntryPending = q(`SELECT COUNT(*) AS n FROM class_subjects cs
      WHERE NOT EXISTS (SELECT 1 FROM marks m WHERE m.exam_id=3 AND m.subject_id=cs.subject_id
                        AND m.student_id IN (SELECT id FROM students WHERE section_id=cs.section_id))`)[0].n;
  const upcomingExams = q(`SELECT * FROM exams WHERE end_date >= '2026-10-14' ORDER BY start_date`);
  const lmsDue = q(`SELECT lc.title, lc.due_date, s.name AS subject, g.name AS grade, sec.name AS section FROM lms_content lc
                    JOIN subjects s ON s.id=lc.subject_id JOIN sections sec ON sec.id=lc.section_id
                    JOIN grades g ON g.id=sec.grade_id
                    WHERE lc.due_date IS NOT NULL AND lc.due_date >= '2026-10-14' ORDER BY lc.due_date LIMIT 8`);
  res.json({ trips, registersSubmitted, registersPending, markEntryPending, upcomingExams, lmsDue });
});

r.get("/boardroom", (req, res) => {
  const enrollmentByGrade = q(`SELECT g.name AS grade, COUNT(st.id) AS students FROM grades g
      LEFT JOIN sections s ON s.grade_id=g.id LEFT JOIN students st ON st.section_id=s.id AND st.status='ACTIVE'
      GROUP BY g.id ORDER BY g.level`);
  const finance = q(`SELECT substr(p.paid_at,1,7) AS m, SUM(p.amount) AS collected FROM payments p GROUP BY m ORDER BY m`);
  const outstandingByGrade = q(`SELECT g.name AS grade, SUM(i.amount - i.paid_amount) AS outstanding
      FROM invoices i JOIN students st ON st.id=i.student_id JOIN sections s ON s.id=st.section_id
      JOIN grades g ON g.id=s.grade_id WHERE i.amount > i.paid_amount GROUP BY g.id ORDER BY g.level`);
  const attendanceByGrade = q(`SELECT g.name AS grade, ROUND(SUM(asess.present)*100.0/SUM(asess.total),1) AS pct
      FROM attendance_sessions asess JOIN sections s ON s.id=asess.section_id JOIN grades g ON g.id=s.grade_id
      WHERE asess.session_date >= date('2026-10-14','-30 days') GROUP BY g.id ORDER BY g.level`);
  // mid-term average by grade
  const perfByGrade = q(`SELECT g.name AS grade, ROUND(AVG(m.marks_obtained*100.0/m.max_marks),1) AS avg_pct
      FROM marks m JOIN students st ON st.id=m.student_id JOIN sections s ON s.id=st.section_id
      JOIN grades g ON g.id=s.grade_id WHERE m.exam_id=2 GROUP BY g.id ORDER BY g.level`);
  const pipelineByStage = q(`SELECT status, COUNT(*) AS n FROM admissions GROUP BY status`);
  res.json({ enrollmentByGrade, finance, outstandingByGrade, attendanceByGrade, perfByGrade, pipelineByStage });
});

export default r;
