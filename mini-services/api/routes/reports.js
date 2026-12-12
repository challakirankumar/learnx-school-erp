// Reports — Express bridge for the Python analytics report endpoints.
//
// WHY THIS EXISTS: the published bundle only ships JS mini-services (the platform
// build bundles entries with a JS/TS index — mini-services/analytics is Python-only
// and is not packaged, and the deploy start.sh never starts it). In that environment
// port 8000 has no listener, so every /api/reports/* call 502s and the five Reports
// modules (Executive Board Pack, Attendance Report Studio, Results & Analytics Hub,
// Report Card Vault, UDISE+ Compliance Pack) sit on endless loading skeletons when
// the app is opened in a new tab, while the live preview (where FastAPI runs) works.
//
// These handlers are a faithful port of the FastAPI originals in
// mini-services/analytics/main.py (board_pack / attendance_report / results_report /
// udise_pack) so /api/reports/* resolves on the Express service (:3001) too. The
// client falls back to :3001 automatically whenever :8000 is unreachable
// (src/lib/school/api.ts) — in the live preview nothing changes: FastAPI keeps
// serving exactly as before. Like the FastAPI originals these are PUBLIC routes:
// they return aggregate, non-PII data only ("Aggregations exclude personally
// identifiable data" — same guarantee the UI prints on the Board Pack).
import { Router } from "express";
import { all, get, ok, int } from "../lib/db.js";

const r = Router();

const todayStr = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, n) => {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
// Same rounding as the Python originals (round(x, 1)).
const r1 = (x) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 10) / 10);

/* ==================== /api/reports/board-pack (port of board_pack) ==================== */
r.get("/board-pack", (req, res) => {
  try {
    const to_date = String(req.query.to_date || "") || todayStr();
    const from_date = String(req.query.from_date || "") || addDays(todayStr(), -30);
    const branch = String(req.query.branch || "All HQ") || "All HQ";

    const students = get("SELECT COUNT(*) c FROM students WHERE status = 'Active'").c;
    const att = get(`SELECT ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 WHEN ar.status = 'Late' THEN 50.0 ELSE 0 END), 1) v
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id WHERE ss.date BETWEEN ? AND ?`, [from_date, to_date]);
    const billed = get("SELECT COALESCE(SUM(net_amount), 0) v FROM invoices").v;
    const collected = get("SELECT COALESCE(SUM(paid_amount), 0) v FROM invoices").v;
    const outstanding = get("SELECT COALESCE(SUM(balance), 0) v FROM invoices WHERE status != 'Paid'").v;
    const staff = get("SELECT COUNT(*) c FROM users WHERE role IN ('Teacher', 'HOD') AND status = 'Active'").c;
    const pipeline = get("SELECT COUNT(*) c FROM admissions WHERE stage NOT IN ('Enrolment')").c;
    const at_risk = get(`SELECT COUNT(DISTINCT student_id) c FROM (
        SELECT ar.student_id, AVG(CASE WHEN ar.status = 'Present' THEN 100.0 ELSE 0 END) a
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        WHERE ss.date >= date('now', '-30 days') GROUP BY ar.student_id) WHERE a < 85`).c;
    const fee_trend = all(`SELECT strftime('%Y-%m', paid_at) m, SUM(amount) v FROM payments
        WHERE paid_at >= date('now', '-6 months') GROUP BY m ORDER BY m`);
    const grade_distribution = all(`SELECT g.name, COUNT(st.id) c FROM grades g LEFT JOIN students st ON st.grade_id = g.id AND st.status = 'Active'
        GROUP BY g.id ORDER BY g.order_no`);

    return res.json(ok({
      period: { from: from_date, to: to_date }, branch,
      kpis: {
        students, attendance: att.v || 0, billed, collected, outstanding,
        collectionRate: billed ? r1(collected / billed * 100) : 0,
        staff, pipeline, atRisk: at_risk,
      },
      fee_trend, grade_distribution,
      meta: { generated_at: new Date().toISOString(), note: "Aggregations exclude personally identifiable data." },
    }));
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

/* ==================== /api/reports/attendance (port of attendance_report) ==================== */
r.get("/attendance", (req, res) => {
  try {
    const period = String(req.query.period || "this_month") || "this_month";
    const from_date = String(req.query.from_date || "");
    const to_date = String(req.query.to_date || "");
    const grade_id = int(req.query.grade_id, 0);
    const section_id = int(req.query.section_id, 0);
    const student_id = int(req.query.student_id, 0);

    // Same presets as the FastAPI original.
    const bounds = { today: [0, 0], this_week: [-6, 0], this_month: [-29, 0], last_3_months: [-89, 0], this_year: [-120, 0] };
    let f, t;
    if (period === "custom") {
      f = from_date || todayStr();
      t = to_date || todayStr();
    } else {
      const off = bounds[period] || [-29, 0];
      f = addDays(todayStr(), off[0]);
      t = addDays(todayStr(), off[1]);
    }

    let flt = "ss.date BETWEEN ? AND ?";
    const params = [f, t];
    if (grade_id) { flt += " AND st.grade_id = ?"; params.push(grade_id); }
    if (section_id) { flt += " AND st.section_id = ?"; params.push(section_id); }
    if (student_id) { flt += " AND ar.student_id = ?"; params.push(student_id); }

    const counts = get(`SELECT COUNT(*) marked,
        SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) present,
        SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) absent,
        SUM(CASE WHEN ar.status = 'Late' THEN 1 ELSE 0 END) late,
        SUM(CASE WHEN ar.status = 'Half-day' THEN 1 ELSE 0 END) half_day
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        JOIN students st ON st.id = ar.student_id WHERE ${flt}`, params);
    const rate = counts.marked ? r1(counts.present / counts.marked * 100) : 0;
    const trend = all(`SELECT ss.date, ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 WHEN ar.status = 'Late' THEN 50.0 ELSE 0 END), 1) rate
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        JOIN students st ON st.id = ar.student_id WHERE ${flt} GROUP BY ss.date ORDER BY ss.date`, params);
    const by_section = all(`SELECT g.name grade, s.name section, ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 ELSE 0 END), 1) rate
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        JOIN sections s ON s.id = ss.section_id JOIN grades g ON g.id = s.grade_id
        JOIN students st ON st.id = ar.student_id WHERE ${flt} GROUP BY s.id ORDER BY g.order_no, s.name`, params);

    return res.json(ok({
      period: { kind: period, from: f, to: t },
      kpis: {
        marked: counts.marked, present: counts.present, absent: counts.absent,
        late: counts.late, half_day: counts.half_day, rate,
        denominator_note: "Rate = Present ÷ Marked. Late counts as present with remark; Half-day = 0.5 weight in trend only.",
      },
      trend, by_section,
    }));
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

/* ==================== /api/reports/results (port of results_report) ==================== */
r.get("/results", (req, res) => {
  try {
    const exam_id = int(req.query.exam_id, 1);
    const overall = get(`SELECT COUNT(DISTINCT student_id) students, ROUND(AVG(score), 1) avg_score,
        ROUND(MAX(score), 0) top, ROUND(MIN(score), 0) lowest FROM marks WHERE exam_id = ?`, [exam_id]);
    const by_subject = all(`SELECT sub.name subject, ROUND(AVG(m.score), 1) avg, ROUND(MAX(m.score), 0) top,
        ROUND(MIN(m.score), 0) low, COUNT(*) entries FROM marks m JOIN subjects sub ON sub.id = m.subject_id
        WHERE m.exam_id = ? GROUP BY sub.id HAVING entries > 30 ORDER BY avg DESC`, [exam_id]);
    const grade_distribution = all(`SELECT CASE WHEN score >= 91 THEN 'A+' WHEN score >= 81 THEN 'A' WHEN score >= 71 THEN 'B'
        WHEN score >= 61 THEN 'C' WHEN score >= 51 THEN 'D' ELSE 'E' END band, COUNT(*) c
        FROM marks WHERE exam_id = ? GROUP BY band`, [exam_id]);
    const by_grade = all(`SELECT g.name grade, ROUND(AVG(m.score), 1) avg FROM marks m
        JOIN students st ON st.id = m.student_id JOIN grades g ON g.id = st.grade_id
        WHERE m.exam_id = ? GROUP BY g.id ORDER BY g.order_no`, [exam_id]);
    return res.json(ok({ exam_id, overall, by_subject, grade_distribution, by_grade }));
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

/* ==================== /api/reports/udise-pack (port of udise_pack) ==================== */
r.get("/udise-pack", (req, res) => {
  try {
    const total = get("SELECT COUNT(*) c FROM students WHERE status='Active'").c;
    const by_category = all("SELECT social_category cat, COUNT(*) c FROM students WHERE status='Active' GROUP BY cat ORDER BY c DESC");
    const by_religion = all("SELECT religion r, COUNT(*) c FROM students WHERE status='Active' GROUP BY r ORDER BY c DESC");
    const by_gender = all("SELECT gender, COUNT(*) c FROM students WHERE status='Active' GROUP BY gender");
    const by_grade = all(`SELECT g.name grade, COUNT(*) c, SUM(CASE WHEN s.gender='Female' THEN 1 ELSE 0 END) girls
        FROM students s JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' GROUP BY g.id ORDER BY g.order_no`);
    const dropout = all("SELECT status, COUNT(*) c FROM students WHERE status!='Active' GROUP BY status");
    const teachers = get("SELECT COUNT(*) c FROM users WHERE role IN ('Teacher','HOD') AND status='Active'").c;
    const sections = get("SELECT COUNT(*) c FROM sections").c;
    const classrooms = all("SELECT name FROM sqlite_master WHERE name='lms_classrooms'").length
      ? get("SELECT COUNT(*) c FROM lms_classrooms").c : 0;
    const by_qual = all("SELECT qualification, COUNT(*) c FROM employee_profiles GROUP BY qualification ORDER BY c DESC");
    const scholarships = get("SELECT COUNT(*) programs, IFNULL(SUM(budget),0) budget, IFNULL(SUM(disbursed),0) disbursed FROM scholarships WHERE status='Active'");
    // (The FastAPI original also computes fees_waived but never returns it — omitted here too.)
    const ptr = teachers ? r1(total / teachers) : null;
    const girls_pct = total ? r1(by_grade.reduce((s, g) => s + (g.girls || 0), 0) / total * 100) : 0;
    return res.json(ok({
      as_on: todayStr(),
      enrollment: {
        total, by_category, by_religion, by_gender, by_grade, girls_pct, dropout,
      },
      teachers: { total: teachers, by_qualification: by_qual, ptr, sections },
      infrastructure: { classrooms: sections, digital_classrooms: classrooms },
      inclusion: {
        scholarship_programs: scholarships ? scholarships.programs : 0,
        scholarship_budget: scholarships ? scholarships.budget : 0,
        scholarship_disbursed: scholarships ? scholarships.disbursed : 0,
        transport_students: get("SELECT COUNT(*) c FROM students WHERE transport_route_id IS NOT NULL AND status='Active'").c,
      },
      note: "Mirrors the structure of the UDISE+ annual data return. Verify figures before submission — the pack computes from live records.",
    }));
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

export default r;
