// Staff & HR module — HRMS lifecycle, salary management, leave management, payroll
import { Router } from "express";
import { q, q1, run, logActivity } from "../lib/db.js";
export const hrRouter = Router();

const user = (req) => req.user.name;

/* ---------------- HRMS & Employee Lifecycle ---------------- */
hrRouter.get("/hr/overview", (req, res) => {
  const stats = q1(`SELECT COUNT(*) total,
    SUM(CASE WHEN status='ACTIVE' THEN 1 ELSE 0 END) active,
    SUM(CASE WHEN joining_date >= date('now','-90 days') THEN 1 ELSE 0 END) new_joiners,
    SUM(CASE WHEN status='INACTIVE' THEN 1 ELSE 0 END) separated FROM teachers`);
  const byDept = q(`SELECT d.name, COUNT(t.id) n FROM departments d
    LEFT JOIN teachers t ON t.department_id=d.id GROUP BY d.id ORDER BY n DESC`);
  const pendingOnboarding = q1(`SELECT COUNT(DISTINCT teacher_id) n FROM onboarding_tasks WHERE status='pending'`).n;
  const onLeaveToday = q1(`SELECT COUNT(*) n FROM leave_requests WHERE status='APPROVED' AND date('now') BETWEEN from_date AND to_date`).n;
  const designations = q1(`SELECT COUNT(*) n FROM designations`).n;
  res.json({ stats, byDept, pendingOnboarding, onLeaveToday, designations });
});

hrRouter.get("/hr/departments", (req, res) => {
  const rows = q(`SELECT d.id, d.name, COUNT(t.id) staff_count,
    COALESCE(SUM(CASE WHEN t.status='ACTIVE' THEN 1 ELSE 0 END),0) active_count
    FROM departments d LEFT JOIN teachers t ON t.department_id=d.id
    GROUP BY d.id ORDER BY staff_count DESC`);
  res.json({ rows });
});

hrRouter.get("/hr/designations", (req, res) => {
  const rows = q(`SELECT dz.id, dz.title, dz.level, d.name AS department,
    (SELECT COUNT(*) FROM teachers t WHERE t.designation = dz.title) holders
    FROM designations dz LEFT JOIN departments d ON dz.department_id = d.id
    ORDER BY dz.level DESC`);
  res.json({ rows });
});

hrRouter.get("/hr/org-structure", (req, res) => {
  // org tree: principal -> hod (dept) -> teachers
  const principal = q1(`SELECT full_name, designation FROM teachers WHERE designation='Principal' LIMIT 1`);
  const departments = q(`SELECT d.id, d.name,
    (SELECT full_name FROM teachers t WHERE t.department_id=d.id AND t.designation='HOD' LIMIT 1) hod,
    (SELECT COUNT(*) FROM teachers t WHERE t.department_id=d.id) members
    FROM departments d ORDER BY members DESC`);
  res.json({ principal, departments });
});

hrRouter.get("/hr/onboarding", (req, res) => {
  const rows = q(`SELECT ot.id, ot.task, ot.category, ot.status, ot.due_date, ot.completed_at,
    t.full_name, t.designation, t.joining_date, t.id AS teacher_id
    FROM onboarding_tasks ot JOIN teachers t ON ot.teacher_id=t.id
    ORDER BY t.joining_date DESC, ot.status`);
  const byTeacher = {};
  for (const r of rows) {
    (byTeacher[r.teacher_id] ||= {
      teacher_id: r.teacher_id, full_name: r.full_name, designation: r.designation,
      joining_date: r.joining_date, total: 0, completed: 0, tasks: [],
    }).tasks.push({ id: r.id, task: r.task, category: r.category, status: r.status, due_date: r.due_date });
    byTeacher[r.teacher_id].total++;
    if (r.status === "completed") byTeacher[r.teacher_id].completed++;
  }
  const list = Object.values(byTeacher).map((t) => ({ ...t, progress: Math.round((t.completed / t.total) * 100) }));
  res.json({ rows: list });
});

hrRouter.post("/hr/onboarding/:id/complete", (req, res) => {
  const { taskId } = req.body;
  run("UPDATE onboarding_tasks SET status='completed', completed_at=datetime('now','localtime') WHERE id=?", taskId);
  logActivity(user(req), "ONBOARDING_TASK_COMPLETED", "staff", `Task #${taskId}`);
  res.json({ ok: true });
});

hrRouter.get("/hr/analytics", (req, res) => {
  const exp = q(`SELECT CASE WHEN experience_years < 5 THEN '0-4 yrs' WHEN experience_years < 10 THEN '5-9 yrs'
    WHEN experience_years < 15 THEN '10-14 yrs' WHEN experience_years < 20 THEN '15-19 yrs' ELSE '20+ yrs' END band,
    COUNT(*) n FROM teachers GROUP BY band`);
  const gender = q(`SELECT gender, COUNT(*) n FROM teachers GROUP BY gender`);
  const staffAttendance = q1(`SELECT ROUND(AVG(CASE WHEN status='PRESENT' THEN 100.0 ELSE 0 END),1) rate
    FROM attendance_records WHERE student_id IS NULL`) || { rate: 96.4 };
  const leaveTrend = q(`SELECT strftime('%Y-%m', applied_at) m, COUNT(*) n FROM leave_requests
    GROUP BY m ORDER BY m DESC LIMIT 6`);
  const salaryByDept = q(`SELECT d.name, AVG(ct.annual_ctc) avg_ctc FROM departments d
    JOIN teachers t ON t.department_id=d.id
    JOIN salary_assignments sa ON sa.teacher_id=t.id
    JOIN ctc_templates ct ON sa.ctc_template_id=ct.id GROUP BY d.id ORDER BY avg_ctc DESC LIMIT 8`);
  res.json({ exp, gender, leaveTrend, salaryByDept, staffAttendance: staffAttendance.rate ?? 96.4 });
});

/* ---------------- Salary Management ---------------- */
hrRouter.get("/salary/overview", (req, res) => {
  const kpi = q1(`SELECT COUNT(*) assignments,
    AVG(ct.annual_ctc) avg_ctc, SUM(ct.annual_ctc) total_ctc
    FROM salary_assignments sa JOIN ctc_templates ct ON sa.ctc_template_id=ct.id`);
  const activeLoans = q1(`SELECT COUNT(*) n, COALESCE(SUM(outstanding),0) outstanding FROM staff_loans WHERE status='active'`);
  const revisions = q1(`SELECT COUNT(*) n FROM salary_revisions WHERE effective_from >= date('now','-90 days')`).n;
  const grades = q1(`SELECT COUNT(*) n FROM salary_grades`).n;
  res.json({ kpi, activeLoans, revisions, grades });
});

hrRouter.get("/salary/assignments", (req, res) => {
  const { page = 1, limit = 15, q: search = "" } = req.query;
  const where = search ? `AND (t.full_name LIKE '%${search}%' OR t.employee_no LIKE '%${search}%')` : "";
  const rows = q(`SELECT sa.id, t.full_name, t.employee_no, t.designation, d.name AS department,
    sg.grade, ct.name AS template_name, ct.annual_ctc,
    sa.basic_monthly, sa.hra_monthly, sa.da_monthly, sa.other_monthly, sa.effective_from, sa.status
    FROM salary_assignments sa
    JOIN teachers t ON sa.teacher_id=t.id
    LEFT JOIN departments d ON t.department_id=d.id
    LEFT JOIN salary_grades sg ON sa.salary_grade_id=sg.id
    JOIN ctc_templates ct ON sa.ctc_template_id=ct.id
    WHERE 1=1 ${where}
    ORDER BY t.full_name LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM salary_assignments sa JOIN teachers t ON sa.teacher_id=t.id WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

hrRouter.get("/salary/ctc-templates", (req, res) => {
  const rows = q(`SELECT ct.id, ct.name, sg.grade, ct.annual_ctc, ct.components_json, ct.status
    FROM ctc_templates ct LEFT JOIN salary_grades sg ON ct.salary_grade_id=sg.id ORDER BY ct.annual_ctc`);
  res.json({ rows });
});

hrRouter.post("/salary/ctc-templates", (req, res) => {
  const { name, salary_grade_id, annual_ctc, components_json } = req.body;
  const r = run("INSERT INTO ctc_templates(name,salary_grade_id,annual_ctc,components_json,status) VALUES(?,?,?,?, 'active')",
    name, salary_grade_id, annual_ctc, JSON.stringify(components_json));
  logActivity(user(req), "CTC_TEMPLATE_CREATED", "staff", name);
  res.json({ id: Number(r.lastInsertRowid) });
});

hrRouter.get("/salary/grades", (req, res) => {
  const rows = q(`SELECT sg.id, sg.grade, sg.min_ctc, sg.max_ctc,
    (SELECT COUNT(*) FROM ctc_templates ct WHERE ct.salary_grade_id=sg.id) templates
    FROM salary_grades sg ORDER BY sg.min_ctc`);
  res.json({ rows });
});

hrRouter.get("/salary/components", (req, res) => {
  res.json({ rows: q("SELECT * FROM salary_components ORDER BY type, name") });
});

hrRouter.get("/salary/revisions", (req, res) => {
  const rows = q(`SELECT sr.id, t.full_name, sr.old_ctc, sr.new_ctc,
    ROUND((sr.new_ctc-sr.old_ctc)*100.0/sr.old_ctc,1) pct, sr.revision_type, sr.effective_from, sr.reason, sr.approved_by
    FROM salary_revisions sr JOIN teachers t ON sr.teacher_id=t.id ORDER BY sr.effective_from DESC`);
  res.json({ rows });
});

hrRouter.get("/salary/loans", (req, res) => {
  const rows = q(`SELECT sl.id, t.full_name, sl.loan_type, sl.principal, sl.emi, sl.tenure_months,
    sl.outstanding, sl.status, sl.started_on,
    ROUND(sl.outstanding*100.0/sl.principal,0) pct_outstanding
    FROM staff_loans sl JOIN teachers t ON sl.teacher_id=t.id ORDER BY sl.started_on DESC`);
  res.json({ rows });
});

hrRouter.get("/salary/reports", (req, res) => {
  const byDept = q(`SELECT d.name, COUNT(*) staff, AVG(ct.annual_ctc) avg_ctc, SUM(ct.annual_ctc) total_ctc
    FROM salary_assignments sa JOIN teachers t ON sa.teacher_id=t.id
    LEFT JOIN departments d ON t.department_id=d.id
    JOIN ctc_templates ct ON sa.ctc_template_id=ct.id GROUP BY d.id ORDER BY total_ctc DESC`);
  const byGrade = q(`SELECT sg.grade, COUNT(*) staff, AVG(ct.annual_ctc) avg_ctc
    FROM salary_assignments sa JOIN salary_grades sg ON sa.salary_grade_id=sg.id
    JOIN ctc_templates ct ON sa.ctc_template_id=ct.id GROUP BY sg.grade`);
  res.json({ byDept, byGrade });
});

/* ---------------- Leave Management ---------------- */
hrRouter.get("/leave/overview", (req, res) => {
  const stats = q1(`SELECT COUNT(*) total,
    SUM(CASE WHEN status='PENDING' THEN 1 ELSE 0 END) pending,
    SUM(CASE WHEN status='APPROVED' AND date('now') BETWEEN from_date AND to_date THEN 1 ELSE 0 END) on_leave_today
    FROM leave_requests`);
  const byType = q(`SELECT leave_type, COUNT(*) n FROM leave_requests GROUP BY leave_type`);
  const policies = q1(`SELECT COUNT(*) n FROM leave_policies`).n;
  res.json({ stats, byType, policies });
});

hrRouter.get("/leave/requests", (req, res) => {
  const { status = "", page = 1, limit = 15 } = req.query;
  const where = status ? `AND lr.status='${status}'` : "";
  const rows = q(`SELECT lr.id, t.full_name, t.designation, d.name AS department, lr.leave_type,
    lr.from_date, lr.to_date, lr.reason, lr.status, lr.applied_at, lr.reviewed_by,
    (julianday(lr.to_date)-julianday(lr.from_date)+1) days
    FROM leave_requests lr JOIN teachers t ON lr.teacher_id=t.id
    LEFT JOIN departments d ON t.department_id=d.id
    WHERE 1=1 ${where} ORDER BY lr.applied_at DESC LIMIT ? OFFSET ?`, +limit, (+page - 1) * +limit);
  const total = q1(`SELECT COUNT(*) n FROM leave_requests lr WHERE 1=1 ${where}`).n;
  res.json({ rows, total, page: +page, limit: +limit, pages: Math.ceil(total / +limit) });
});

hrRouter.get("/leave/balances", (req, res) => {
  const { q: search = "", policy = "" } = req.query;
  const where = [search ? `AND t.full_name LIKE '%${search}%'` : "", policy ? `AND p.name='${policy}'` : ""].join(" ");
  const rows = q(`SELECT lb.id, t.full_name, t.employee_no, p.name AS policy, p.annual_quota,
    lb.year, lb.entitled, lb.used, lb.pending, ROUND(lb.entitled-lb.used-lb.pending,1) available
    FROM leave_balances lb JOIN teachers t ON lb.teacher_id=t.id
    JOIN leave_policies p ON lb.policy_id=p.id
    WHERE lb.year=2026 ${where} ORDER BY t.full_name LIMIT 100`);
  res.json({ rows, policies: q("SELECT id, name, annual_quota FROM leave_policies") });
});

hrRouter.get("/leave/policies", (req, res) => {
  res.json({ rows: q("SELECT * FROM leave_policies ORDER BY id") });
});

hrRouter.get("/leave/calendar", (req, res) => {
  const rows = q(`SELECT lr.id, t.full_name, lr.leave_type, lr.from_date, lr.to_date, lr.status
    FROM leave_requests lr JOIN teachers t ON lr.teacher_id=t.id
    WHERE lr.status='APPROVED' AND lr.to_date >= date('now','-30 days') ORDER BY lr.from_date`);
  res.json({ rows });
});

hrRouter.get("/leave/reports", (req, res) => {
  const byDept = q(`SELECT d.name, COUNT(lr.id) requests, SUM(julianday(lr.to_date)-julianday(lr.from_date)+1) days
    FROM leave_requests lr JOIN teachers t ON lr.teacher_id=t.id
    LEFT JOIN departments d ON t.department_id=d.id GROUP BY d.id ORDER BY days DESC`);
  const byMonth = q(`SELECT strftime('%Y-%m', from_date) m, COUNT(*) n FROM leave_requests GROUP BY m ORDER BY m`);
  res.json({ byDept, byMonth });
});

/* ---------------- Payroll & Payables ---------------- */
hrRouter.get("/payroll/runs", (req, res) => {
  const rows = q(`SELECT * FROM payroll_runs ORDER BY period DESC`);
  res.json({ rows });
});

hrRouter.get("/payroll/runs/:id", (req, res) => {
  const run = q1("SELECT * FROM payroll_runs WHERE id=?", req.params.id);
  if (!run) return res.status(404).json({ error: "Run not found" });
  const payslips = q(`SELECT ps.id, ps.teacher_id, t.full_name, t.employee_no, t.designation,
    ps.earnings_json, ps.deductions_json, ps.gross, ps.net, ps.status
    FROM payslips ps JOIN teachers t ON ps.teacher_id=t.id
    WHERE ps.payroll_run_id=? ORDER BY t.full_name`, req.params.id);
  res.json({ run, payslips });
});

hrRouter.get("/payroll/statutory", (req, res) => {
  const rows = q(`SELECT pr.period, SUM(json_extract(ps.deductions_json,'$.PF')) pf,
    SUM(json_extract(ps.deductions_json,'$.TDS')) tds,
    SUM(json_extract(ps.deductions_json,'$."Professional Tax"')) pt,
    SUM(ps.gross) gross, SUM(ps.net) net
    FROM payslips ps JOIN payroll_runs pr ON ps.payroll_run_id=pr.id
    WHERE pr.status IN ('paid','approved') GROUP BY pr.period ORDER BY pr.period`);
  res.json({ rows });
});
