// Staff routes — Staff & Users, Add User, Employee profile, HRMS, Designations, Salary, Leave
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
import { hash } from "../lib/crypto.js";
const r = Router();
const ADMIN = ["School Admin", "Principal"];
const HR = ["School Admin", "Principal", "Registrar"];

r.get("/api/staff/users", requireAuth(), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  const limit = Math.min(50, int(req.query.limit, 15));
  const search = `%${req.query.search || ""}%`;
  let where = "1=1", params = [];
  if (req.query.role) { where += " AND u.role=?"; params.push(req.query.role); }
  if (req.query.branch) { where += " AND u.branch=?"; params.push(req.query.branch); }
  if (req.query.search) { where += " AND (u.name LIKE ? OR u.email LIKE ?)"; params.push(search, search); }
  const total = get(`SELECT COUNT(*) c FROM users u WHERE ${where}`, params).c;
  const rows = all(`SELECT u.id, u.name, u.email, u.role, u.branch, u.employee_id, u.status, u.phone
    FROM users u WHERE ${where} ORDER BY u.id LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  const kpis = {
    total, active: get("SELECT COUNT(*) c FROM users WHERE status='Active'").c,
    teachers: get("SELECT COUNT(*) c FROM users WHERE role IN ('Teacher','HOD') AND status='Active'").c,
    suspended: get("SELECT COUNT(*) c FROM users WHERE status='Suspended'").c,
  };
  res.json(ok({ users: rows, total, page, limit, kpis, roles: all("SELECT DISTINCT role FROM users"), branches: ["All HQ", "HQ", "North Campus"] }));
});

r.post("/api/staff/users", requireAuth(ADMIN), (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.email) return res.status(400).json(fail("Full Name and Email Address are required"));
  if (!b.password || b.password.length < 6) return res.status(400).json(fail("Initial Password must be at least 6 characters"));
  if (get("SELECT id FROM users WHERE lower(email)=lower(?)", [b.email])) return res.status(400).json(fail("A user with this email already exists"));
  let empId = b.employee_id;
  if (!empId) {
    const prefix = { Teacher: "TCH", HOD: "HOD", Principal: "PRN", "School Admin": "ADM", Accounts: "ACC", Registrar: "REG" }[b.role] || "STF";
    const n = (get("SELECT COUNT(*) c FROM users WHERE employee_id LIKE ?", [`${prefix}-%`]).c || 0) + 1;
    empId = `${prefix}-${String(n).padStart(4, "0")}`;
    if (get("SELECT id FROM users WHERE employee_id=?", [empId])) return res.status(400).json(fail("Generated employee ID collision — please provide Employee ID"));
  } else if (get("SELECT id FROM users WHERE employee_id=?", [empId])) {
    return res.status(400).json(fail("Employee ID already exists"));
  }
  const id = run("INSERT INTO users (name,email,password_hash,role,branch,employee_id,phone,status) VALUES (?,?,?,?,?,?,?,'Active')",
    [b.name, b.email, hash(b.password), b.role || "Teacher", b.branch || "All HQ", empId, b.phone || null]).lastInsertRowid;
  audit(req.user, "CREATE_USER", "user", id, { email: b.email, role: b.role });
  res.json(ok({ id, employee_id: empId }));
});

r.post("/api/staff/users/:id/status", requireAuth(ADMIN), (req, res) => {
  const u = get("SELECT * FROM users WHERE id=?", [req.params.id]);
  if (!u) return res.status(404).json(fail("User not found", 404));
  const status = req.body?.status;
  if (!["Active", "Suspended"].includes(status)) return res.status(400).json(fail("Status must be Active or Suspended"));
  if (status === "Suspended") run("DELETE FROM auth_tokens WHERE user_id=?", [u.id]);
  run("UPDATE users SET status=? WHERE id=?", [status, u.id]);
  audit(req.user, "USER_STATUS", "user", u.id, { status });
  res.json(ok({ status }));
});

// Employee profile (6 tabs)
r.get("/api/staff/employees/:id", requireAuth(), (req, res) => {
  const u = get("SELECT id, name, email, role, branch, employee_id, phone, status FROM users WHERE id=?", [req.params.id]);
  if (!u) return res.status(404).json(fail("Employee not found", 404));
  const p = get(`SELECT p.*, d.name department, des.name designation, des.level designation_level
    FROM employee_profiles p LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN designations des ON des.id=p.designation_id
    WHERE p.user_id=?`, [u.id]);
  const compensation = req.user.role in { "School Admin": 1, Principal: 1, Accounts: 1 } || req.user.id === u.id
    ? get(`SELECT ca.*, ct.name template, ct.grade_band, ct.structure_json FROM ctc_assignments ca LEFT JOIN ctc_templates ct ON ct.id=ca.template_id WHERE ca.employee_id=? AND ca.status='Active'`, [u.id]) || null
    : null;
  const leave = all(`SELECT lr.*, lt.code, lt.name leave_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id
    WHERE lr.employee_id=? ORDER BY lr.id DESC LIMIT 10`, [u.id]);
  const balances = all(`SELECT lb.*, lt.code, lt.name FROM leave_balances lb JOIN leave_types lt ON lt.id=lb.leave_type_id WHERE lb.employee_id=? AND lb.year=2026`, [u.id]);
  const teaching = all(`SELECT ts.section_id, s.name section, g.name grade, sub.name subject FROM teacher_subjects ts
    JOIN sections s ON s.id=ts.section_id JOIN grades g ON g.id=s.grade_id JOIN subjects sub ON sub.id=ts.subject_id WHERE ts.teacher_id=?`, [u.id]);
  const loans = all("SELECT * FROM staff_loans WHERE employee_id=?", [u.id]);
  const isSelf = req.user.id === u.id;
  const maskedCtc = compensation && !isSelf && !(req.user.role in { "School Admin": 1, Principal: 1, Accounts: 1 })
    ? { ...compensation, annual_ctc: null, masked: true } : compensation;
  res.json(ok({ user: u, profile: p || { linked: false }, compensation: maskedCtc, leave, balances, teaching, loans: req.user.role in { "School Admin": 1, Principal: 1, Accounts: 1 } ? loans : [] }));
});

r.post("/api/staff/employees/:id/ctc", requireAuth(["School Admin", "Principal", "Accounts"]), (req, res) => {
  const b = req.body || {};
  if (!b.template_id || !b.annual_ctc) return res.status(400).json(fail("CTC template and annual amount are required"));
  run("UPDATE ctc_assignments SET status='Historical' WHERE employee_id=? AND status='Active'", [req.params.id]);
  const id = run("INSERT INTO ctc_assignments (employee_id,template_id,annual_ctc,effective_from,status,revised_by,revision_note) VALUES (?,?,?,?, 'Active',?,?)",
    [req.params.id, b.template_id, b.annual_ctc, b.effective_from || new Date().toISOString().slice(0, 10), req.user.name, b.note || null]).lastInsertRowid;
  audit(req.user, "ASSIGN_CTC", "employee", req.params.id, { ctc: b.annual_ctc });
  res.json(ok({ id }));
});

// HRMS
r.get("/api/staff/hrms", requireAuth(), (req, res) => {
  const kpis = {
    totalStaffUsers: get("SELECT COUNT(*) c FROM users WHERE status='Active'").c,
    activeEmployees: get("SELECT COUNT(*) c FROM employee_profiles WHERE status='Active'").c,
    onboarding: get("SELECT COUNT(*) c FROM employee_profiles WHERE onboarding_stage != 'Onboarded'").c,
    departments: get("SELECT COUNT(*) c FROM departments").c,
    unlinkedUsers: get(`SELECT COUNT(*) c FROM users u WHERE u.role IN ('Teacher','HOD','Accounts','Registrar') AND u.status='Active'
      AND NOT EXISTS (SELECT 1 FROM employee_profiles p WHERE p.user_id=u.id)`).c,
  };
  const directory = all(`SELECT u.id, u.name, u.email, u.role, u.employee_id, u.status, p.employment_type, p.joined_at,
    d.name department, des.name designation
    FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id
    LEFT JOIN designations des ON des.id=p.designation_id
    WHERE u.role NOT IN ('Parent') ORDER BY u.name LIMIT 200`);
  const org = all(`SELECT d.name department, des.name designation, des.code, des.level, COUNT(p.id) employees
    FROM designations des JOIN departments d ON d.id=des.department_id LEFT JOIN employee_profiles p ON p.designation_id=des.id
    GROUP BY des.id ORDER BY d.name, des.level DESC`);
  res.json(ok({ kpis, directory, org, departments: all("SELECT * FROM departments"), designations: all(`SELECT des.*, d.name department FROM designations des JOIN departments d ON d.id=des.department_id`) }));
});

r.post("/api/staff/designations", requireAuth(HR), (req, res) => {
  const b = req.body || {};
  if (!b.department_id || !b.name || !b.code) return res.status(400).json(fail("Department, code and name are required"));
  if (get("SELECT id FROM designations WHERE code=? OR name=?", [b.code, b.name])) return res.status(400).json(fail("A designation with this code or name already exists"));
  const id = run("INSERT INTO designations (department_id,code,name,level,status) VALUES (?,?,?,?, 'Active')",
    [b.department_id, b.code, b.name, int(b.level, 1)]).lastInsertRowid;
  audit(req.user, "CREATE", "designation", id, { name: b.name });
  res.json(ok({ id }));
});

// exit / offboard
r.post("/api/staff/employees/:id/exit", requireAuth(HR), (req, res) => {
  const u = get("SELECT * FROM users WHERE id=?", [req.params.id]);
  if (!u) return res.status(404).json(fail("Employee not found", 404));
  if (!req.body?.effective_date) return res.status(400).json(fail("Effective date is required"));
  if (!req.body?.reason || String(req.body.reason).trim().length < 5) return res.status(400).json(fail("Exit reason is required"));
  run("UPDATE employee_profiles SET status='Offboarded', onboarding_stage='Exit Processed' WHERE user_id=?", [u.id]);
  run("UPDATE users SET status='Suspended' WHERE id=?", [u.id]);
  run("DELETE FROM auth_tokens WHERE user_id=?", [u.id]);
  audit(req.user, "EMPLOYEE_EXIT", "employee", u.id, { reason: req.body.reason, effective: req.body.effective_date });
  res.json(ok({ status: "Offboarded" }));
});

// Salary management
r.get("/api/staff/salary", requireAuth(["School Admin", "Principal", "Accounts"]), (req, res) => {
  const kpis = {
    activeAssignments: get("SELECT COUNT(*) c FROM ctc_assignments WHERE status='Active'").c,
    totalCtc: get("SELECT COALESCE(SUM(annual_ctc),0) v FROM ctc_assignments WHERE status='Active'").v,
    pendingRevisions: get("SELECT COUNT(*) c FROM salary_revisions WHERE status='Pending'").c,
    activeLoans: get("SELECT COUNT(*) c FROM staff_loans WHERE status='Active'").c,
  };
  const assignments = all(`SELECT ca.id, u.name employee, u.employee_id, ct.name template, ct.grade_band, ca.annual_ctc, ca.effective_from, ca.status
    FROM ctc_assignments ca JOIN users u ON u.id=ca.employee_id LEFT JOIN ctc_templates ct ON ct.id=ca.template_id
    WHERE ca.status='Active' ORDER BY ca.annual_ctc DESC LIMIT 200`);
  res.json(ok({
    kpis, assignments,
    templates: all("SELECT * FROM ctc_templates WHERE status='Active'"),
    components: all("SELECT * FROM salary_components ORDER BY kind, name"),
    deductions: all("SELECT * FROM salary_components WHERE kind='Deduction' ORDER BY name"),
    revisions: all(`SELECT sr.*, u.name employee FROM salary_revisions sr JOIN users u ON u.id=sr.employee_id WHERE sr.status='Pending'`),
    payrollRuns: all("SELECT * FROM payroll_runs ORDER BY period DESC"),
  }));
});

r.post("/api/staff/salary/preview", requireAuth(["School Admin", "Principal", "Accounts"]), (req, res) => {
  const rows = all(`SELECT u.name, u.employee_id, ca.annual_ctc FROM ctc_assignments ca JOIN users u ON u.id=ca.employee_id WHERE ca.status='Active' LIMIT 20`);
  const preview = rows.map(x => ({ ...x, gross_monthly: Math.round(x.annual_ctc / 12), pf: 1800, pt: 200, net: Math.round(x.annual_ctc / 12) - 2000 }));
  audit(req.user, "PAYROLL_PREVIEW", "salary", "preview", { count: rows.length });
  res.json(ok({ preview, generated_at: new Date().toISOString() }));
});

// Leave management
r.get("/api/staff/leave", requireAuth(), (req, res) => {
  const kpis = {
    pending: get("SELECT COUNT(*) c FROM leave_requests WHERE status='Pending'").c,
    approved: get("SELECT COUNT(*) c FROM leave_requests WHERE status='Approved'").c,
    availableDays: get("SELECT COALESCE(SUM(entitled-used),0) v FROM leave_balances WHERE year=2026").v,
    leaveTypes: get("SELECT COUNT(*) c FROM leave_types WHERE status='Active'").c,
  };
  const requests = all(`SELECT lr.*, u.name employee, u.employee_id, lt.code, lt.name leave_name FROM leave_requests lr
    JOIN users u ON u.id=lr.employee_id JOIN leave_types lt ON lt.id=lr.leave_type_id ORDER BY lr.id DESC LIMIT 100`);
  const mine = req.user.role in { Teacher: 1, HOD: 1 } ? all(`SELECT lr.*, lt.name leave_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id WHERE lr.employee_id=?`, [req.user.id]) : [];
  res.json(ok({
    kpis, requests, mine,
    types: all("SELECT * FROM leave_types WHERE status='Active'"),
    balances: all(`SELECT lb.*, u.name employee, lt.code, lt.name FROM leave_balances lb JOIN users u ON u.id=lb.employee_id JOIN leave_types lt ON lt.id=lb.leave_type_id WHERE lb.year=2026 LIMIT 300`),
    policies: [
      { id: 1, name: "Carry-forward", detail: "Up to 10 unused EL days carry to next year." },
      { id: 2, name: "Medical certificate", detail: "Required for sick leave beyond 3 consecutive days." },
      { id: 3, name: "Approval chain", detail: "Class teacher → HOD → Principal for > 3 days." },
    ],
  }));
});

r.post("/api/staff/leave", requireAuth(), (req, res) => {
  const b = req.body || {};
  if (!b.leave_type_id || !b.from_date || !b.to_date) return res.status(400).json(fail("Leave type and dates are required"));
  const from = new Date(b.from_date), to = new Date(b.to_date);
  if (to < from) return res.status(400).json(fail("End date cannot be before start date"));
  const days = Math.max(1, Math.round((to - from) / 86400000) + 1);
  const bal = get("SELECT entitled-used available FROM leave_balances WHERE employee_id=? AND leave_type_id=? AND year=2026", [req.user.id, b.leave_type_id]);
  if (bal && bal.available < days) return res.status(400).json(fail(`Insufficient balance: ${bal.available} day(s) available, ${days} requested`));
  const id = run("INSERT INTO leave_requests (employee_id,leave_type_id,from_date,to_date,days,reason,status,applied_at) VALUES (?,?,?,?,?,?, 'Pending',datetime('now'))",
    [req.user.id, b.leave_type_id, b.from_date, b.to_date, days, b.reason || null]).lastInsertRowid;
  audit(req.user, "APPLY_LEAVE", "leave_request", id, { days });
  res.json(ok({ id, days }));
});

r.post("/api/staff/leave/:id/decision", requireAuth(["School Admin", "Principal", "HOD"]), (req, res) => {
  const lr = get("SELECT * FROM leave_requests WHERE id=?", [req.params.id]);
  if (!lr) return res.status(404).json(fail("Request not found", 404));
  const decision = req.body?.decision === "approve" ? "Approved" : "Rejected";
  if (!req.body?.note && decision === "Rejected") return res.status(400).json(fail("A note is required when rejecting"));
  run("UPDATE leave_requests SET status=?, decided_by=?, decided_at=datetime('now'), decision_note=? WHERE id=?", [decision, req.user.name, req.body?.note || null, lr.id]);
  if (decision === "Approved") run("UPDATE leave_balances SET used=used+? WHERE employee_id=? AND leave_type_id=? AND year=2026", [lr.days, lr.employee_id, lr.leave_type_id]);
  audit(req.user, `LEAVE_${decision.toUpperCase()}`, "leave_request", lr.id, { note: req.body?.note });
  res.json(ok({ status: decision }));
});

r.post("/api/staff/leave/types", requireAuth(HR), (req, res) => {
  const b = req.body || {};
  if (!b.code || !b.name || !b.annual_quota) return res.status(400).json(fail("Code, name and annual quota are required"));
  if (get("SELECT id FROM leave_types WHERE code=?", [b.code])) return res.status(400).json(fail("Leave type code already exists"));
  const id = run("INSERT INTO leave_types (code,name,annual_quota,paid) VALUES (?,?,?,?)", [b.code, b.name, b.annual_quota, b.paid === false ? 0 : 1]).lastInsertRowid;
  audit(req.user, "CREATE", "leave_type", id, { code: b.code });
  res.json(ok({ id }));
});

/* ================================================================
 * STAFF 360 — complete employee dossier: payroll history with full
 * component breakdown, promotion & role history, monthly attendance,
 * teaching timetable, workload analysis and reimbursements.
 * ================================================================ */
try { run("ALTER TABLE payslips ADD COLUMN components_json TEXT"); } catch (e) { /* already present */ }

const FIN_ROLES = { "School Admin": 1, Principal: 1, Accounts: 1, "HR Manager": 1 };
function staffPayrollVisible(req, targetId) {
  return req.user.id === Number(targetId) || !!FIN_ROLES[req.user.role];
}

r.get("/api/staff/employees/:id/360", requireAuth(), (req, res) => {
  const u = get(`SELECT u.id, u.name, u.email, u.role, u.branch, u.employee_id, u.phone, u.status,
      p.department_id, p.designation_id, p.joined_at, p.employment_type, p.qualification, p.experience_years,
      p.bank_name, p.bank_account, p.pan, d.name department, des.name designation
    FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id
    LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN designations des ON des.id=p.designation_id
    WHERE u.id=?`, [req.params.id]);
  if (!u) return res.status(404).json(fail("Employee not found", 404));
  const canSeePay = staffPayrollVisible(req, u.id);

  // ---- payroll history (all runs, newest first) with component breakdown ----
  const payroll = canSeePay ? all(`SELECT ps.id, ps.run_id, pr.period, pr.status run_status, pr.locked_at,
      ps.days_paid, ps.lop_days, ps.gross, ps.deductions, ps.net, ps.sent, ps.components_json
    FROM payslips ps JOIN payroll_runs pr ON pr.id=ps.run_id WHERE ps.employee_id=? ORDER BY pr.period DESC`, [u.id]).map(p => ({
    ...p, components: (() => { try { return p.components_json ? JSON.parse(p.components_json) : null; } catch { return null; } })(),
  })) : [];

  // ---- promotion & role history ----
  const promotions = all(`SELECT * FROM staff_promotions WHERE employee_id=? ORDER BY effective_date DESC`, [u.id]);
  const ctcHistory = canSeePay ? all(`SELECT ca.*, ct.name template, ct.grade_band FROM ctc_assignments ca
    LEFT JOIN ctc_templates ct ON ct.id=ca.template_id WHERE ca.employee_id=? ORDER BY ca.effective_from DESC`, [u.id]) : [];

  // ---- attendance: current month daily + monthly summaries ----
  const month = String(req.query.month || new Date().toISOString().slice(0, 7));
  const attendance_days = all(`SELECT date, status, remark, source FROM staff_attendance WHERE employee_id=? AND date LIKE ? ORDER BY date`, [u.id, `${month}%`]);
  const attendance_summary = (() => {
    if (!attendance_days.length) return null;
    const c = { Present: 0, Absent: 0, Leave: 0, "Half Day": 0, Late: 0 };
    for (const d of attendance_days) c[d.status] = (c[d.status] || 0) + 1;
    const total = attendance_days.length;
    return { ...c, total, rate: Math.round((c.Present + c.Late * 0.5 + c["Half Day"] * 0.5) / total * 1000) / 10 };
  })();
  const attendance_months = all(`SELECT substr(date,1,7) month, status, COUNT(*) c FROM staff_attendance
    WHERE employee_id=? GROUP BY month, status ORDER BY month DESC`, [u.id]);

  // ---- teaching timetable (weekly grid) ----
  const slots = all(`SELECT ts.day, ts.period, ts.start_time, ts.end_time, sub.name subject,
      g.name grade, s.name section
    FROM timetable_slots ts JOIN subjects sub ON sub.id=ts.subject_id
    JOIN sections s ON s.id=ts.section_id JOIN grades g ON g.id=s.grade_id
    WHERE ts.teacher_id=? ORDER BY CASE ts.day WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
      WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6 ELSE 7 END, ts.period`, [u.id]);
  const days = [...new Set(slots.map(s => s.day))];
  const periods = [...new Set(slots.map(s => s.period))].sort((a, b) => a - b);
  // workload: periods/week, distinct classes, subjects + substitution load
  const classes = [...new Set(slots.map(s => `${s.grade} ${s.section}`))];
  const subjects = [...new Set(slots.map(s => s.subject))];
  const substitutionsTaken = get("SELECT COUNT(*) c FROM substitutions WHERE substitute_teacher_id=? AND date >= date('now','-30 day')", [u.id]).c;
  const workload = {
    periods_per_week: slots.length,
    teaching_days: days.length,
    classes, subjects, classes_count: classes.length,
    substitutions_last_30d: substitutionsTaken,
    load_label: slots.length === 0 ? "No teaching allocation" : slots.length >= 30 ? "Full load" : slots.length >= 20 ? "Balanced" : "Light",
  };

  // ---- reimbursements ----
  const reimbursements = canSeePay ? all(`SELECT * FROM staff_reimbursements WHERE employee_id=? ORDER BY period DESC, id DESC`, [u.id]) : [];

  // ---- leave (recent + balances) ----
  const leave = all(`SELECT lr.*, lt.name leave_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id
    WHERE lr.employee_id=? ORDER BY lr.id DESC LIMIT 12`, [u.id]);
  const balances = all(`SELECT lb.*, lt.code, lt.name FROM leave_balances lb JOIN leave_types lt ON lt.id=lb.leave_type_id WHERE lb.employee_id=? AND lb.year=2026`, [u.id]);

  res.json(ok({
    user: u, payroll_visible: canSeePay, payroll, promotions, ctc_history: ctcHistory,
    attendance: { month, days: attendance_days, summary: attendance_summary, months: attendance_months },
    timetable: { days, periods, slots }, workload, reimbursements, leave, balances,
  }));
});

/* ---- Promote / role change: full history + notification + audit ---- */
r.post("/api/staff/employees/:id/promote", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const u = get("SELECT u.*, des.name current_designation FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN designations des ON des.id=p.designation_id WHERE u.id=?", [req.params.id]);
  if (!u) return res.status(404).json(fail("Employee not found", 404));
  const b = req.body || {};
  const ROLES = ["Teacher", "HOD", "School Admin", "Principal", "Registrar", "Accounts", "HR Manager", "Transport Manager"];
  if (!b.to_role && !b.to_designation_id) return res.status(400).json(fail("Choose a new role or designation"));
  if (b.to_role && !ROLES.includes(b.to_role)) return res.status(400).json(fail("Role must be one of: " + ROLES.join(", ")));
  if (!b.effective_date) return res.status(400).json(fail("Effective date is required"));
  if (!b.note || String(b.note).trim().length < 5) return res.status(400).json(fail("A promotion note is required"));

  const desig = b.to_designation_id ? get("SELECT * FROM designations WHERE id=?", [int(b.to_designation_id)]) : null;
  if (b.to_designation_id && !desig) return res.status(400).json(fail("Designation not found"));

  const toRole = b.to_role || u.role;
  const toDesigName = desig ? desig.name : u.current_designation;
  run("INSERT INTO staff_promotions (employee_id, from_role, to_role, from_designation, to_designation, effective_date, note, created_by) VALUES (?,?,?,?,?,?,?,?)",
    [u.id, u.role, toRole, u.current_designation, toDesigName, b.effective_date, b.note, req.user.name]);
  if (b.to_role) run("UPDATE users SET role=? WHERE id=?", [toRole, u.id]);
  if (desig) run("UPDATE employee_profiles SET designation_id=? WHERE user_id=?", [desig.id, u.id]);

  // notify the employee in-app with a deep link to their own profile
  const payload = JSON.stringify({ module: "staff", view: "employee", params: { id: u.id } });
  run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)",
    [u.id, `Congratulations — role updated to ${toRole}`, `Effective ${b.effective_date}: ${u.role}${u.role === toRole ? "" : " → " + toRole}${desig ? ` · designation ${desig.name}` : ""}. Note: ${b.note}`, "hr", payload]);
  audit(req.user, "STAFF_PROMOTION", "employee", u.id, { from: u.role, to: toRole, designation: toDesigName, effective: b.effective_date });
  res.json(ok({ to_role: toRole, designation: toDesigName }));
});

/* ---- Staff attendance register (all employees, per-month) ---- */
r.get("/api/staff/attendance", requireAuth(), (req, res) => {
  const month = String(req.query.month || new Date().toISOString().slice(0, 7));
  const staff = all(`SELECT u.id, u.name, u.role, u.employee_id, d.name department
    FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id
    WHERE u.status='Active' AND u.role NOT IN ('Parent','Student') ORDER BY u.name`);
  const days = all(`SELECT DISTINCT date FROM staff_attendance WHERE date LIKE ? ORDER BY date`, [`${month}%`]).map(x => x.date);
  const recs = all(`SELECT employee_id, date, status FROM staff_attendance WHERE date LIKE ?`, [`${month}%`]);
  const grid = new Map(recs.map(x => [`${x.employee_id}|${x.date}`, x.status]));
  const rows = staff.map(s => {
    const c = { Present: 0, Absent: 0, Leave: 0, "Half Day": 0, Late: 0 };
    let marked = 0;
    for (const d of days) {
      const st = grid.get(`${s.id}|${d}`);
      if (st) { c[st] = (c[st] || 0) + 1; marked++; }
    }
    return {
      ...s, days: days.map(d => grid.get(`${s.id}|${d}`) || null), counts: c, marked,
      rate: marked ? Math.round((c.Present + c.Late * 0.5 + c["Half Day"] * 0.5) / marked * 1000) / 10 : null,
    };
  });
  const summary = {
    staff: rows.length, days_marked: days.length,
    avg_rate: rows.length ? Math.round(rows.reduce((a, x) => a + (x.rate || 0), 0) / rows.filter(x => x.rate != null).length * 10) / 10 : null,
    on_leave_today: get("SELECT COUNT(*) c FROM staff_attendance WHERE status='Leave' AND date=(SELECT MAX(date) FROM staff_attendance)").c,
  };
  res.json(ok({ month, days, rows, summary }));
});

export default r;
