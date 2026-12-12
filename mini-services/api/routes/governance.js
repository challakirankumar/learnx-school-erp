// Governance routes — Roles & Permissions, Compliance/Audit/Backup, Support Ticketing,
// Online Payments extensions (gateway config, payment links, refunds, reports) and
// Result Sessions. Source of truth: School_ERP_Module_Architecture_Handoff.pdf (Oct 2026).
import { Router } from "express";
import { createHash } from "crypto";
import { all, get, run, ok, fail, requireAuth, audit } from "../lib/db.js";

const r = Router();
const ADMIN = ["School Admin", "Principal"];
const FIN = ["School Admin", "Principal", "Accounts"];
const STAFF = ["School Admin", "Principal", "Teacher", "Accounts", "Registrar", "Counsellor"];

/* ============================== SCHEMA (idempotent) ============================== */
run(`CREATE TABLE IF NOT EXISTS gov_roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#4169C9',
  description TEXT,
  is_system INTEGER DEFAULT 0,
  scope TEXT DEFAULT 'School',
  permissions_json TEXT DEFAULT '{}',
  user_count INTEGER DEFAULT 0,
  version INTEGER DEFAULT 1,
  status TEXT DEFAULT 'Active',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
)`);
run(`CREATE TABLE IF NOT EXISTS consent_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_name TEXT NOT NULL,
  person_role TEXT DEFAULT 'Guardian',
  purpose TEXT NOT NULL,
  consent_type TEXT DEFAULT 'Opt-in',
  status TEXT DEFAULT 'granted',
  source TEXT DEFAULT 'Web form',
  granted_at TEXT DEFAULT (datetime('now')),
  expires_at TEXT,
  revoked_at TEXT,
  captured_by TEXT,
  notice_version TEXT DEFAULT 'v1.2'
)`);
run(`CREATE TABLE IF NOT EXISTS retention_policy (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pii_masking INTEGER DEFAULT 1,
  dpo_mode INTEGER DEFAULT 0,
  audit_days INTEGER DEFAULT 3650,
  data_days INTEGER DEFAULT 1825,
  consent_expiry_days INTEGER DEFAULT 365,
  dpo_email TEXT DEFAULT 'dpo@silveroak.edu',
  updated_at TEXT DEFAULT (datetime('now')),
  updated_by TEXT DEFAULT 'System'
)`);
run(`CREATE TABLE IF NOT EXISTS backup_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_no TEXT UNIQUE,
  datasets TEXT NOT NULL,
  pii_mode INTEGER DEFAULT 0,
  status TEXT DEFAULT 'queued',
  size_bytes INTEGER DEFAULT 0,
  checksum TEXT,
  object_key TEXT,
  created_by TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT,
  expires_at TEXT,
  error TEXT
)`);
run(`CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_no TEXT UNIQUE NOT NULL,
  requester_id INTEGER,
  requester_name TEXT,
  team TEXT,
  category TEXT,
  priority TEXT DEFAULT 'Medium',
  subject TEXT NOT NULL,
  description TEXT,
  phone TEXT,
  attachment_name TEXT,
  status TEXT DEFAULT 'open',
  sla_response_min INTEGER DEFAULT 1440,
  sla_resolution_min INTEGER DEFAULT 4320,
  routing_rule TEXT,
  sla_breach INTEGER DEFAULT 0,
  first_response_at TEXT,
  resolved_at TEXT,
  resolution_summary TEXT,
  created_at TEXT DEFAULT (datetime('now'))
)`);
run(`CREATE TABLE IF NOT EXISTS ticket_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  actor TEXT,
  kind TEXT DEFAULT 'comment',
  body TEXT,
  created_at TEXT DEFAULT (datetime('now'))
)`);
run(`CREATE TABLE IF NOT EXISTS payment_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL,
  student_id INTEGER,
  token TEXT UNIQUE NOT NULL,
  amount REAL NOT NULL,
  status TEXT DEFAULT 'active',
  expires_at TEXT,
  created_by TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  redeemed_at TEXT
)`);
run(`CREATE TABLE IF NOT EXISTS gateway_config (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT DEFAULT 'Demo Simulator',
  display_name TEXT DEFAULT 'Demo Payment Gateway',
  environment TEXT DEFAULT 'Test',
  active INTEGER DEFAULT 1,
  modes TEXT DEFAULT '["UPI","Card","Netbanking","Wallet"]',
  callback_url TEXT,
  secrets_present INTEGER DEFAULT 0,
  secrets_masked TEXT,
  updated_at TEXT DEFAULT (datetime('now')),
  updated_by TEXT DEFAULT 'System'
)`);
run(`CREATE TABLE IF NOT EXISTS refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  reason TEXT,
  provider_ref TEXT,
  status TEXT DEFAULT 'refund_pending',
  requested_by TEXT,
  approved_by TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT
)`);
run(`CREATE TABLE IF NOT EXISTS result_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session TEXT NOT NULL,
  grade_id INTEGER,
  exam_id INTEGER NOT NULL,
  weightage INTEGER DEFAULT 100,
  students INTEGER DEFAULT 0,
  pass_rate REAL,
  avg_score REAL,
  at_risk INTEGER DEFAULT 0,
  status TEXT DEFAULT 'draft',
  policy_version TEXT DEFAULT 'POL-2026.1',
  created_by TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  computed_at TEXT,
  published_at TEXT
)`);

/* ============================== SEED (once) ============================== */
const MODULE_CATALOG = [
  { group: "Academics", modules: ["Academic Management", "Timetable", "Curriculum & Syllabus", "Lesson Plans", "Homework"] },
  { group: "Attendance", modules: ["Attendance Marking", "Attendance Reports", "Attendance Correction"] },
  { group: "Exams", modules: ["Exam Setup", "Marks Entry", "Results & Score Cards", "Transcripts"] },
  { group: "LMS", modules: ["Classrooms", "Content Library", "Assessments", "Forums"] },
  { group: "Admissions", modules: ["Enquiry Pipeline", "Applications", "KG Visits", "Seat Forecast"] },
  { group: "Student Directory", modules: ["Student Profiles", "Documents & ID Cards", "Lifecycle & Exit", "Promotions"] },
  { group: "Staff & HR", modules: ["Staff Directory", "Payroll", "Leave & Attendance", "Promotions"] },
  { group: "Finance", modules: ["Fee Management", "Online Payments", "Accounting", "Financial Planning", "Refunds"] },
  { group: "Communication", modules: ["Announcements", "SMS / WhatsApp", "PTM & Meetings", "Events"] },
  { group: "Operations", modules: ["Transport", "Hostel", "Inventory", "Grievances"] },
  { group: "Reports", modules: ["Executive Board Pack", "Attendance Studio", "Report Exports", "Report Card Vault"] },
  { group: "Administration", modules: ["Users & Roles", "Compliance & Audit", "Data Backup", "Support Tickets"] },
];
const ACTIONS = ["read", "create", "update", "delete", "manage"];

function seedRoles() {
  if (get("SELECT COUNT(*) c FROM gov_roles").c > 0) return;
  const P = (mods, acts) => JSON.stringify(Object.fromEntries(mods.map(m => [m, acts])));
  const readAll = MODULE_CATALOG.flatMap(g => g.modules);
  const seed = [
    ["school-owner", "School Owner / Admin", "#7C3AED", "Full control of the ERP including settings, roles, backups and finance", 1, "School", P(readAll, ACTIONS), 1],
    ["principal", "Principal", "#4169C9", "Academic and operational oversight with approval authority", 1, "School", P([...MODULE_CATALOG.filter(g => ["Academics", "Exams", "Reports", "Staff & HR"].includes(g.group)).flatMap(g => g.modules), "Fee Management", "Announcements"], ["read", "update", "manage"]), 1],
    ["board-member", "Board Member", "#0EA5E9", "Read-only visibility of board packs, compliance and high-level finance", 1, "School", P(["Executive Board Pack", "Attendance Studio", "Compliance & Audit"], ["read"]), 1],
    ["teacher", "Teacher", "#22C55E", "Marks entry, attendance, homework and lesson plans for assigned classes", 1, "Assigned classes", P(["Marks Entry", "Attendance Marking", "Homework", "Lesson Plans", "Classrooms", "Content Library", "Assessments", "Forums"], ["read", "create", "update"]), 1],
    ["hod", "HOD / Department Head", "#F59E0B", "Department curriculum, coverage and teacher workload oversight", 1, "Department", P(["Academic Management", "Curriculum & Syllabus", "Marks Entry", "Attendance Reports", "Attendance Correction"], ["read", "create", "update", "manage"]), 1],
    ["accounts", "Finance / Accounts", "#EF4444", "Fees, online payments, reconciliation, refunds and payroll", 1, "School", P(["Fee Management", "Online Payments", "Accounting", "Financial Planning", "Refunds", "Payroll"], ["read", "create", "update", "manage"]), 1],
    ["nurse", "Nurse", "#EC4899", "Health records and incident logs", 1, "School", P(["Student Profiles"], ["read", "update"]), 1],
    ["library", "Library Manager", "#8B5CF6", "Library catalog and issue registers", 1, "School", P(["Content Library"], ["read", "create", "update"]), 1],
    ["security", "Security Guard", "#64748B", "Gate logs and visitor registers", 1, "Campus", P(["Student Profiles"], ["read"]), 1],
    ["front-desk", "Front Desk / Biometric", "#14B8A6", "Enquiries, gate pass and visitor management", 1, "Campus", P(["Enquiry Pipeline", "Student Profiles"], ["read", "create", "update"]), 1],
    ["registrar", "Registrar", "#2563EB", "Admissions, student records and official document issuance", 1, "School", P(["Enquiry Pipeline", "Applications", "Student Profiles", "Documents & ID Cards", "Lifecycle & Exit", "Promotions", "Transcripts"], ["read", "create", "update", "manage"]), 1],
    ["counsellor", "Counsellor", "#06B6D4", "Student wellbeing flags and support plans", 1, "Assigned students", P(["Student Profiles", "Homework"], ["read", "update"]), 1],
  ];
  for (const [code, name, color, description, isSystem, scope, perms, v] of seed) {
    const userCount = code === "teacher" ? get(`SELECT COUNT(*) c FROM users WHERE role='Teacher'`).c
      : code === "accounts" ? get(`SELECT COUNT(*) c FROM users WHERE role='Accounts'`).c
        : code === "principal" ? get(`SELECT COUNT(*) c FROM users WHERE role='Principal'`).c
          : code === "school-owner" ? get(`SELECT COUNT(*) c FROM users WHERE role='School Admin'`).c : 0;
    run(`INSERT INTO gov_roles (code,name,color,description,is_system,scope,permissions_json,user_count,version) VALUES (?,?,?,?,?,?,?,?,?)`,
      [code, name, color, description, isSystem, scope, perms, userCount, v]);
  }
  // One sample custom role to demonstrate the custom filter
  run(`INSERT INTO gov_roles (code,name,color,description,is_system,scope,permissions_json,user_count,version) VALUES (?,?,?,?,?,?,?,?,?)`,
    ["transport-supervisor", "Transport Supervisor", "#F97316", "Bus routes, stops and trip logs", 0, "Campus",
      JSON.stringify({ "Transport": ["read", "update", "manage"], "Student Profiles": ["read"] }), 2, 1]);
}
seedRoles();

function seedCompliance() {
  if (!get("SELECT id FROM retention_policy WHERE id=1")) {
    run(`INSERT INTO retention_policy (id) VALUES (1)`);
  }
  if (get("SELECT COUNT(*) c FROM consent_records").c === 0) {
    const sample = [
      ["Rajesh Verma (guardian of Isha Verma)", "Guardian", "WhatsApp announcements", "Opt-in", "granted", "Web form", "2026-09-02 10:14", "2027-09-02", null, "Aarti Nair"],
      ["Priya Bhat (guardian of Aarav Bhat)", "Guardian", "Biometric attendance", "Opt-in", "granted", "On-paper form", "2026-08-18 09:30", "2027-08-18", null, "Aarti Nair"],
      ["Sunil Rao (guardian of Kavya Rao)", "Guardian", "Data sharing — third-party analytics", "Opt-in", "revoked", "Web form", "2026-07-05 16:02", "2027-07-05", "2026-09-12 11:45", "Meera Bhandari"],
      ["Anita Joseph (guardian of Joel Joseph)", "Guardian", "WhatsApp announcements", "Opt-in", "granted", "Web form", "2026-10-01 08:47", "2026-11-15", null, "Aarti Nair"],
      ["Farhan Qureshi (guardian of Sara Qureshi)", "Guardian", "Photo & media use", "Opt-in", "granted", "On-paper form", "2026-09-20 12:10", "2027-09-20", null, "Deepa Menon"],
      ["Deepa Iyer (guardian of Nisha Iyer)", "Guardian", "Data sharing — third-party analytics", "Opt-in", "granted", "Web form", "2026-09-25 15:33", "2026-11-02", null, "Meera Bhandari"],
      ["Vikram Shah (guardian of Sana Shah)", "Guardian", "WhatsApp announcements", "Opt-in", "granted", "Web form", "2026-10-05 09:05", "2027-10-05", null, "Aarti Nair"],
      ["Meera Bhandari (staff)", "Staff", "Biometric attendance", "Opt-in", "granted", "On-paper form", "2026-06-11 10:00", "2027-06-11", null, "Deepa Menon"],
      ["Staff body (48 members)", "Staff", "CCTV on campus", "Notice", "granted", "Notice board", "2026-06-01 09:00", "2027-06-01", null, "Deepa Menon"],
      ["Joseph Mathew (guardian of Mary Mathew)", "Guardian", "Photo & media use", "Opt-in", "revoked", "Web form", "2026-08-02 14:20", "2027-08-02", "2026-10-01 10:12", "Aarti Nair"],
    ];
    for (const s of sample) run(`INSERT INTO consent_records (person_name,person_role,purpose,consent_type,status,source,granted_at,expires_at,revoked_at,captured_by) VALUES (?,?,?,?,?,?,?,?,?,?)`, s);
  }
}
seedCompliance();

/* ============================== SUPPORT: routing + SLA engine ============================== */
const OFFICE_HOURS = { days: "Mon–Fri", from: "08:00", to: "17:00", tz: "Asia/Kolkata" };
const SLA_TARGETS = { Low: { response: 2880, resolution: 7200 }, Medium: { response: 1440, resolution: 4320 }, High: { response: 240, resolution: 1440 }, Urgent: { response: 60, resolution: 240 } };
const ROUTING_RULES = [
  { category: "Technical", team: "Technical Support", rule: "Category=Technical → Technical Support (L2 queue)" },
  { category: "Login & access", team: "IT Accounts", rule: "Category=Login & access → IT Accounts (credential resets)" },
  { category: "Fees & payments", team: "Finance Desk", rule: "Category=Fees & payments → Finance Desk (fee/gateway experts)" },
  { category: "Student data", team: "Registrar Office", rule: "Category=Student data → Registrar Office (records team)" },
  { category: "Data correction", team: "Registrar Office", rule: "Category=Data correction → Registrar Office (audit trail)" },
  { category: "Onboarding", team: "Onboarding Team", rule: "Category=Onboarding → Onboarding Team (new-school setup)" },
  { category: "Training", team: "Training Team", rule: "Category=Training → Training Team (workshops + guides)" },
  { category: "Feature request", team: "Product Team", rule: "Category=Feature request → Product Team (roadmap review)" },
  { category: "Other", team: "Helpdesk", rule: "Default → Helpdesk (triage within one business day)" },
];
export function routeTicket(category, priority) {
  const rule = ROUTING_RULES.find(x => x.category === category) || ROUTING_RULES[ROUTING_RULES.length - 1];
  const sla = SLA_TARGETS[priority] || SLA_TARGETS.Medium;
  return { team: rule.team, routing_rule: rule.rule, sla_response_min: sla.response, sla_resolution_min: sla.resolution };
}

function seedTickets() {
  if (get("SELECT COUNT(*) c FROM support_tickets").c > 0) return;
  const now = Date.now();
  const H = h => new Date(now - h * 3600_000).toISOString().slice(0, 19).replace("T", " ");
  const rows = [
    ["TKT-2026-0101", 2, "Ananya Sharma", "Technical Support", "Technical", "High", "Marks entry page slow during peak hours", "The marks entry grid takes 10+ seconds to save when all teachers enter Term 1 marks at the same time (11:00–12:00). Expected: under 2 seconds.", "in_progress", 240, 1440, "Category=Technical → Technical Support (L2 queue)", 0, H(30), null, "9876500011", 6],
    ["TKT-2026-0102", 2, "Ananya Sharma", "Finance Desk", "Fees & payments", "Medium", "Parent reports double charge on UPI payment", "A parent of Grade 5 (invoice INV-2026-06112) shows two debits of the same amount but only one receipt in the ERP. Needs gateway verification and possible refund.", "awaiting_response", 1440, 4320, "Category=Fees & payments → Finance Desk (fee/gateway experts)", 1, H(52), null, "9876500012", 2],
    ["TKT-2026-0103", 5, "Rohan Mehta", "IT Accounts", "Login & access", "Low", "New counsellor cannot log in", "Joined Monday; the welcome email link expired before first login. Needs a fresh invitation.", "resolved", 2880, 7200, "Category=Login & access → IT Accounts (credential resets)", 0, H(70), H(50), "9876500013", 30],
    ["TKT-2026-0104", 2, "Ananya Sharma", "Registrar Office", "Data correction", "Medium", "Spelling correction in student name — Grade 3", "Admission no SOHS20263188: 'Aarav' should be 'Arav' per birth certificate. Report card already generated with old spelling.", "resolved", 1440, 4320, "Category=Data correction → Registrar Office (audit trail)", 0, H(96), H(80), "9876500014", 96],
    ["TKT-2026-0105", 9, "Deepa Menon", "Helpdesk", "Other", "Urgent", "Bulk SMS delivery failures for absent list", "Today 07:45 absentee SMS batch failed for 214 students — provider returned timeout. Parents did not receive absence alerts.", "open", 60, 240, "Default → Helpdesk (triage within one business day)", 1, null, null, "9876500015", 4],
    ["TKT-2026-0106", 5, "Rohan Mehta", "Product Team", "Feature request", "Low", "Export attendance in biometric format", "Request to add a biometric-device-compatible CSV export option in Attendance Studio.", "open", 2880, 7200, "Category=Feature request → Product Team (roadmap review)", 0, null, null, "9876500016", 20],
    ["TKT-2026-0107", 2, "Ananya Sharma", "Technical Support", "Technical", "Medium", "Report card PDF missing second page for some students", "18 report cards in Grade 6 print without the co-scholastic page. Browser print dialog used.", "in_progress", 1440, 4320, "Category=Technical → Technical Support (L2 queue)", 0, H(12), null, "9876500017", 12],
    ["TKT-2026-0108", 100, "Meera Bhandari", "Training Team", "Training", "Medium", "Workshop for new payroll module", "Accounts team needs a walkthrough of the new payroll approval chain before October run.", "resolved", 1440, 4320, "Category=Training → Training Team (workshops + guides)", 0, H(120), H(103), null, 2],
    ["TKT-2026-0109", 2, "Ananya Sharma", "Registrar Office", "Student data", "High", "Transfer certificate data mismatch", "TC for a leaving student shows 2024-25 attendance but the student left in Sept 2026.", "awaiting_response", 240, 1440, "Category=Student data → Registrar Office (records team)", 0, H(20), null, "9876500018", 0],
    ["TKT-2026-0110", 5, "Rohan Mehta", "Onboarding Team", "Onboarding", "Low", "Add second campus to scope", "North Campus needs its own timetable settings and fee heads.", "open", 2880, 7200, "Category=Onboarding → Onboarding Team (new-school setup)", 0, null, null, null, 0],
  ];
  for (const [no, rid, rname, team, cat, pri, subj, desc, status, sresp, sres, rule, breach, fr, ra, phone, hrs] of rows) {
    const created = H(hrs);
    run(`INSERT INTO support_tickets (ticket_no,requester_id,requester_name,team,category,priority,subject,description,status,sla_response_min,sla_resolution_min,routing_rule,sla_breach,first_response_at,resolved_at,phone,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [no, rid, rname, team, cat, pri, subj, desc, status, sresp, sres, rule, breach, fr, ra, phone, created]);
    const tid = get("SELECT id FROM support_tickets WHERE ticket_no=?", [no]).id;
    run(`INSERT INTO ticket_events (ticket_id,actor,kind,body,created_at) VALUES (?,?,?,?,?)`, [tid, rname, "created", `Ticket raised via Support desk · category ${cat} · priority ${pri}.`, created]);
    if (fr) run(`INSERT INTO ticket_events (ticket_id,actor,kind,body,created_at) VALUES (?,?,?,?,?)`, [tid, team + " agent", "response", "We have started investigating and will keep you updated in this thread.", fr]);
    if (status === "resolved") run(`INSERT INTO ticket_events (ticket_id,actor,kind,body,created_at) VALUES (?,?,?,?,?)`, [tid, team + " agent", "resolved", ra ? "Issue fixed and verified with the requester. Ticket closed." : "Resolved.", ra || fr]);
  }
}
seedTickets();

/* ============================== ROLES & PERMISSIONS ============================== */
r.get("/api/admin/roles", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM gov_roles ORDER BY is_system DESC, name");
  const permissions = (p) => { try { return JSON.parse(p || "{}"); } catch { return {}; } };
  const roles = rows.map(x => ({ ...x, permissions: permissions(x.permissions_json), permissions_json: undefined,
    module_count: Object.keys(permissions(x.permissions_json)).length }));
  res.json(ok({
    roles,
    counts: { total: rows.length, system: rows.filter(x => x.is_system).length, custom: rows.filter(x => !x.is_system).length },
    catalog: MODULE_CATALOG, actions: ACTIONS,
  }));
});

r.post("/api/admin/roles", requireAuth(ADMIN), (req, res) => {
  const { name, color, description, permissions } = req.body || {};
  if (!name || String(name).trim().length < 3) return res.status(400).json(fail("Role name must be at least 3 characters"));
  const code = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (get("SELECT id FROM gov_roles WHERE code=? OR name=?", [code, name])) return res.status(409).json(fail("A role with this name already exists", 409));
  const perms = permissions && typeof permissions === "object" ? permissions : {};
  const granted = Object.entries(perms).filter(([, a]) => Array.isArray(a) && a.length);
  if (granted.length === 0) return res.status(400).json(fail("Grant at least one module permission before creating the role"));
  if (granted.some(([m]) => m === "Users & Roles") && perms["Users & Roles"]?.includes("manage"))
    return res.status(400).json(fail("Granting 'manage' on Users & Roles to a custom role risks admin lockout — use Read/Update instead"));
  run(`INSERT INTO gov_roles (code,name,color,description,is_system,scope,permissions_json,user_count) VALUES (?,?,?,?,0,'School',?,0)`,
    [code, String(name).trim(), color || "#4169C9", description || "", JSON.stringify(perms)]);
  audit(req.user, "created custom role", "gov_role", code, { modules: granted.length });
  res.json(ok({ role: get("SELECT * FROM gov_roles WHERE code=?", [code]) }));
});

r.patch("/api/admin/roles/:id", requireAuth(ADMIN), (req, res) => {
  const role = get("SELECT * FROM gov_roles WHERE id=?", [req.params.id]);
  if (!role) return res.status(404).json(fail("Role not found", 404));
  if (role.is_system) return res.status(403).json(fail("System roles are protected — duplicate one as a custom role to change its grants", 403));
  const { name, color, description, permissions } = req.body || {};
  if (name !== undefined && String(name).trim().length < 3) return res.status(400).json(fail("Role name must be at least 3 characters"));
  const perms = permissions && typeof permissions === "object" ? permissions : JSON.parse(role.permissions_json || "{}");
  const granted = Object.entries(perms).filter(([, a]) => Array.isArray(a) && a.length);
  if (granted.length === 0) return res.status(400).json(fail("A role needs at least one module permission"));
  run(`UPDATE gov_roles SET name=?, color=?, description=?, permissions_json=?, version=version+1, updated_at=datetime('now') WHERE id=?`,
    [name ? String(name).trim() : role.name, color || role.color, description !== undefined ? description : role.description, JSON.stringify(perms), role.id]);
  audit(req.user, "updated custom role", "gov_role", role.code, { version: role.version + 1 });
  res.json(ok({ role: get("SELECT * FROM gov_roles WHERE id=?", [role.id]) }));
});

r.delete("/api/admin/roles/:id", requireAuth(ADMIN), (req, res) => {
  const role = get("SELECT * FROM gov_roles WHERE id=?", [req.params.id]);
  if (!role) return res.status(404).json(fail("Role not found", 404));
  if (role.is_system) return res.status(403).json(fail("System roles cannot be deleted", 403));
  if (role.user_count > 0) return res.status(400).json(fail(`Role is assigned to ${role.user_count} user(s) — unassign them before retiring`));
  run("DELETE FROM gov_roles WHERE id=?", [role.id]);
  audit(req.user, "retired custom role", "gov_role", role.code, null);
  res.json(ok({ retired: true }));
});

/* ============================== COMPLIANCE / AUDIT / BACKUP ============================== */
r.get("/api/admin/compliance/summary", requireAuth(), (req, res) => {
  const policy = get("SELECT * FROM retention_policy WHERE id=1");
  const days = req.query.days ? Math.min(365, parseInt(req.query.days) || 30) : 30;
  const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 19).replace("T", " ");
  const auditEvents = get("SELECT COUNT(*) c FROM audit_log WHERE created_at >= ?", [since]).c;
  const activeConsents = get("SELECT COUNT(*) c FROM consent_records WHERE status='granted'").c;
  const expiringSoon = get(`SELECT COUNT(*) c FROM consent_records WHERE status='granted' AND expires_at IS NOT NULL AND expires_at <= datetime('now','+30 days')`).c;
  const revoked = get("SELECT COUNT(*) c FROM consent_records WHERE status='revoked'").c;
  const students = get("SELECT COUNT(*) c FROM students").c;
  const consentStudents = get(`SELECT COUNT(DISTINCT person_name) c FROM consent_records WHERE person_role='Guardian'`).c;
  const topActivity = all(`SELECT action, COUNT(*) c FROM audit_log WHERE created_at >= ? GROUP BY action ORDER BY c DESC LIMIT 6`, [since]);
  res.json(ok({
    kpis: {
      audit_events: auditEvents, active_consents: activeConsents, expiring_soon: expiringSoon,
      dpo_status: policy?.dpo_mode ? "Compliance mode" : "Standard",
    },
    policy, revoked,
    coverage: { students, consent_students: consentStudents, coverage_pct: students ? Math.round(consentStudents / students * 1000) / 10 : 0 },
    top_activity: topActivity,
    window_days: days,
  }));
});

r.get("/api/admin/audit-events", requireAuth(), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 25);
  const where = []; const args = [];
  if (req.query.action) { where.push("action LIKE ?"); args.push(`%${req.query.action}%`); }
  if (req.query.resource) { where.push("entity LIKE ?"); args.push(`%${req.query.resource}%`); }
  if (req.query.from) { where.push("created_at >= ?"); args.push(req.query.from); }
  if (req.query.to) { where.push("created_at <= ?"); args.push(req.query.to + " 23:59:59"); }
  const w = where.length ? " WHERE " + where.join(" AND ") : "";
  const total = get(`SELECT COUNT(*) c FROM audit_log${w}`, args).c;
  const rows = all(`SELECT * FROM audit_log${w} ORDER BY id DESC LIMIT ? OFFSET ?`, [...args, limit, (page - 1) * limit]);
  const actions = all("SELECT DISTINCT action FROM audit_log ORDER BY action LIMIT 60").map(x => x.action);
  res.json(ok({ events: rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), actions }));
});

r.get("/api/admin/consents", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM consent_records ORDER BY id DESC LIMIT 200");
  res.json(ok({ consents: rows, purposes: all("SELECT DISTINCT purpose FROM consent_records").map(x => x.purpose) }));
});

r.post("/api/admin/consents", requireAuth(ADMIN), (req, res) => {
  const { person_name, person_role, purpose, consent_type, expires_at, captured_by } = req.body || {};
  if (!person_name || String(person_name).trim().length < 3) return res.status(400).json(fail("Person name is required (who consents)"));
  if (!purpose) return res.status(400).json(fail("Consent purpose is required"));
  const exp = expires_at || null;
  run(`INSERT INTO consent_records (person_name,person_role,purpose,consent_type,status,source,granted_at,expires_at,captured_by) VALUES (?,?,?,?, 'granted', ?, datetime('now'), ?, ?)`,
    [String(person_name).trim(), person_role || "Guardian", purpose, consent_type || "Opt-in", "Admin record", exp, captured_by || req.user.name]);
  const id = get("SELECT last_insert_rowid() id").id;
  audit(req.user, "recorded consent", "consent", id, { person: person_name, purpose });
  res.json(ok({ consent: get("SELECT * FROM consent_records WHERE id=?", [id]) }));
});

r.post("/api/admin/consents/:id/revoke", requireAuth(ADMIN), (req, res) => {
  const c = get("SELECT * FROM consent_records WHERE id=?", [req.params.id]);
  if (!c) return res.status(404).json(fail("Consent record not found", 404));
  if (c.status === "revoked") return res.status(400).json(fail("Consent is already revoked"));
  run(`UPDATE consent_records SET status='revoked', revoked_at=datetime('now') WHERE id=?`, [c.id]);
  audit(req.user, "revoked consent", "consent", c.id, { person: c.person_name, purpose: c.purpose, reason: req.body?.reason || "" });
  res.json(ok({ consent: get("SELECT * FROM consent_records WHERE id=?", [c.id]) }));
});

r.get("/api/admin/retention-policy", requireAuth(), (req, res) => {
  if (!get("SELECT id FROM retention_policy WHERE id=1")) run("INSERT INTO retention_policy (id) VALUES (1)");
  res.json(ok({ policy: get("SELECT * FROM retention_policy WHERE id=1") }));
});

r.put("/api/admin/retention-policy", requireAuth(ADMIN), (req, res) => {
  const p = req.body || {};
  const num = (v, min, max, dflt) => { const n = parseInt(v); return Number.isNaN(n) ? dflt : Math.max(min, Math.min(max, n)); };
  const emailOk = !p.dpo_email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.dpo_email);
  if (!emailOk) return res.status(400).json(fail("DPO email is not a valid address"));
  const cur = get("SELECT * FROM retention_policy WHERE id=1");
  run(`UPDATE retention_policy SET pii_masking=?, dpo_mode=?, audit_days=?, data_days=?, consent_expiry_days=?, dpo_email=?, updated_at=datetime('now'), updated_by=? WHERE id=1`,
    [p.pii_masking ? 1 : 0, p.dpo_mode ? 1 : 0, num(p.audit_days, 30, 36500, cur.audit_days), num(p.data_days, 30, 36500, cur.data_days),
      num(p.consent_expiry_days, 7, 3650, cur.consent_expiry_days), p.dpo_email || cur.dpo_email, req.user.name]);
  const next = get("SELECT * FROM retention_policy WHERE id=1");
  audit(req.user, "updated retention & DPO policy", "retention_policy", 1,
    { changed: ["pii_masking", "dpo_mode", "audit_days", "data_days", "consent_expiry_days", "dpo_email"].filter(k => String(cur[k]) !== String(next[k])), effective: next.updated_at });
  res.json(ok({ policy: next }));
});

const BACKUP_DATASETS = ["Students", "Attendance", "Fee invoices", "Grades & sections", "Consent vault", "Audit logs"];

function processBackupJobs() {
  // Async simulation: queued → running (1s) → succeeded (3s) with real manifest + checksum.
  const pending = all(`SELECT * FROM backup_jobs WHERE status IN ('queued','running')`);
  for (const j of pending) {
    const age = (Date.now() - new Date(j.created_at.replace(" ", "T") + "Z").getTime()) / 1000;
    if (j.status === "queued" && age > 1) run(`UPDATE backup_jobs SET status='running' WHERE id=?`, [j.id]);
    if (age > 3) {
      const datasets = JSON.parse(j.datasets || "[]");
      const counts = {};
      const map = { "Students": "students", "Attendance": "attendance_records", "Fee invoices": "invoices", "Grades & sections": "sections", "Consent vault": "consent_records", "Audit logs": "audit_log" };
      for (const d of datasets) { try { counts[d] = get(`SELECT COUNT(*) c FROM ${map[d] || "students"}`).c; } catch { counts[d] = 0; } }
      const manifest = JSON.stringify({ school: "Silver Oak High School", code: "SOHS", generated_at: new Date().toISOString(), datasets: counts, pii_mode: j.pii_mode ? "unmasked (elevated)" : "masked", app_version: "LearnX ERP 2026.10" }, null, 2);
      const checksum = createHash("sha256").update(manifest).digest("hex").slice(0, 16);
      const objectKey = `sxo-private://backups/${j.job_no}.json.enc`;
      run(`UPDATE backup_jobs SET status='succeeded', completed_at=datetime('now'), size_bytes=?, checksum=?, object_key=?, expires_at=datetime('now','+30 days') WHERE id=?`,
        [manifest.length + 512, checksum, objectKey, j.id]);
      audit("Backup worker", "backup completed", "backup_job", j.job_no, { checksum, bytes: manifest.length + 512 });
    }
  }
}

r.get("/api/admin/backups", requireAuth(), (req, res) => {
  processBackupJobs();
  const rows = all("SELECT * FROM backup_jobs ORDER BY id DESC LIMIT 50");
  res.json(ok({ backups: rows, datasets: BACKUP_DATASETS }));
});

r.post("/api/admin/backups", requireAuth(ADMIN), (req, res) => {
  const datasets = Array.isArray(req.body?.datasets) ? req.body.datasets.filter(d => BACKUP_DATASETS.includes(d)) : [];
  if (datasets.length === 0) return res.status(400).json(fail("Select at least one data set to include in the backup"));
  const pii = req.body?.unmasked_pii ? 1 : 0;
  if (pii && !req.body?.confirm_pii) return res.status(400).json(fail("Unmasked PII exports need explicit confirmation and elevated permission"));
  const jobNo = "BK-" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + String(get("SELECT COUNT(*) c FROM backup_jobs").c + 1).padStart(3, "0");
  run(`INSERT INTO backup_jobs (job_no,datasets,pii_mode,status,created_by) VALUES (?,?,?,'queued',?)`, [jobNo, JSON.stringify(datasets), pii, req.user.name]);
  audit(req.user, "queued backup job", "backup_job", jobNo, { datasets, pii_mode: pii ? "unmasked" : "masked" });
  res.json(ok({ job: get("SELECT * FROM backup_jobs WHERE job_no=?", [jobNo]) }));
});

r.post("/api/admin/backups/:id/download", requireAuth(ADMIN), (req, res) => {
  const j = get("SELECT * FROM backup_jobs WHERE id=?", [req.params.id]);
  if (!j) return res.status(404).json(fail("Backup job not found", 404));
  if (j.status !== "succeeded") return res.status(400).json(fail(`Backup is ${j.status} — download is available only after the worker verifies the checksum`));
  audit(req.user, "downloaded backup artifact", "backup_job", j.job_no, { checksum: j.checksum });
  res.json(ok({ url: `/api/admin/backups/${j.id}/artifact?token=${encodeURIComponent(j.checksum)}`, expires_in: 900, checksum: j.checksum, size_bytes: j.size_bytes }));
});

/* ============================== SUPPORT TICKETING ============================== */
function ticketRow(t) {
  const sla = slaState(t);
  return { ...t, sla };
}
function slaState(t) {
  if (t.status === "resolved") return { label: "Met", breach: !!t.sla_breach };
  const created = new Date(t.created_at.replace(" ", "T") + "Z").getTime();
  const due = created + t.sla_response_min * 60_000;
  const overdue = Date.now() > due || !!t.sla_breach;
  return { label: overdue ? "Breached" : "On track", breach: overdue };
}

r.get("/api/support/overview", requireAuth(), (req, res) => {
  const open = get("SELECT COUNT(*) c FROM support_tickets WHERE status='open'").c;
  const inProgress = get("SELECT COUNT(*) c FROM support_tickets WHERE status='in_progress'").c;
  const awaiting = get("SELECT COUNT(*) c FROM support_tickets WHERE status='awaiting_response'").c;
  const resolved = get("SELECT COUNT(*) c FROM support_tickets WHERE status='resolved'").c;
  const breaches = get("SELECT COUNT(*) c FROM support_tickets WHERE sla_breach=1 OR (status!='resolved' AND datetime(created_at, '+' || sla_response_min || ' minutes') < datetime('now'))").c;
  const avg = get(`SELECT AVG(CAST((julianday(resolved_at)-julianday(created_at))*24 AS REAL)) h FROM support_tickets WHERE resolved_at IS NOT NULL`);
  const recent = all("SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 6").map(ticketRow);
  const byTeam = all("SELECT team, COUNT(*) c FROM support_tickets GROUP BY team ORDER BY c DESC");
  res.json(ok({
    kpis: {
      open, in_progress: inProgress, awaiting_response: awaiting, resolved,
      avg_resolution_hours: avg?.h ? Math.round(avg.h * 10) / 10 : null, sla_breaches: breaches,
    },
    recent, by_team: byTeam, office_hours: OFFICE_HOURS, sla_targets: SLA_TARGETS,
  }));
});

r.post("/api/support/routing-preview", requireAuth(), (req, res) => {
  const { category, priority } = req.body || {};
  const out = routeTicket(category || "Other", priority || "Medium");
  res.json(ok({ ...out, office_hours: OFFICE_HOURS, lifecycle: ["Open", "In Progress", "Awaiting Response", "Resolved"] }));
});

r.post("/api/support/tickets", requireAuth(STAFF), (req, res) => {
  const { subject, description, category, priority, phone, team: wantedTeam, attachment_name } = req.body || {};
  if (!subject || String(subject).trim().length < 8) return res.status(400).json(fail("Subject must be at least 8 characters — summarise the issue in one line"));
  if (!description || String(description).trim().length < 20) return res.status(400).json(fail("Describe the issue in at least 20 characters — include steps, expected vs actual result"));
  if (attachment_name && !/\.(png|jpe?g|pdf|csv|xlsx|txt|log|zip)$/i.test(attachment_name)) return res.status(400).json(fail("Attachment type not allowed (PNG, JPG, PDF, CSV, XLSX, TXT, LOG, ZIP only)"));
  const routed = routeTicket(category || "Other", priority || "Medium");
  const team = wantedTeam && req.user.role === "School Admin" ? wantedTeam : routed.team;
  const seq = get("SELECT COUNT(*) c FROM support_tickets").c + 101;
  const ticketNo = `TKT-2026-0${seq}`;
  run(`INSERT INTO support_tickets (ticket_no,requester_id,requester_name,team,category,priority,subject,description,phone,attachment_name,status,sla_response_min,sla_resolution_min,routing_rule)
    VALUES (?,?,?,?,?,?,?,?,?,?, 'open', ?, ?, ?)`,
    [ticketNo, req.user.id, req.user.name, team, category || "Other", priority || "Medium", String(subject).trim(), String(description).trim(), phone || null, attachment_name || null, routed.sla_response_min, routed.sla_resolution_min, routed.routing_rule]);
  const id = get("SELECT last_insert_rowid() id").id;
  run(`INSERT INTO ticket_events (ticket_id,actor,kind,body) VALUES (?,?,'created',?)`, [id, req.user.name, `Ticket raised via Support desk · auto-routed to ${team} (${routed.routing_rule}).`]);
  audit(req.user, "raised support ticket", "support_ticket", ticketNo, { team, priority, category });
  res.json(ok({ ticket: get("SELECT * FROM support_tickets WHERE id=?", [id]) }));
});

r.get("/api/support/tickets", requireAuth(), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 25);
  const where = []; const args = [];
  if (req.query.status && req.query.status !== "all") { where.push("status=?"); args.push(req.query.status); }
  if (req.query.priority) { where.push("priority=?"); args.push(req.query.priority); }
  if (req.query.team) { where.push("team=?"); args.push(req.query.team); }
  if (req.query.category) { where.push("category=?"); args.push(req.query.category); }
  if (req.query.search) { where.push("(subject LIKE ? OR ticket_no LIKE ?)"); args.push(`%${req.query.search}%`, `%${req.query.search}%`); }
  if (req.query.mine === "1") { where.push("(requester_id=? OR team IN (SELECT DISTINCT team FROM support_tickets WHERE requester_id=?))"); args.push(req.user.id, req.user.id); }
  if (req.query.raised_by_me === "1") { where.push("requester_id=?"); args.push(req.user.id); }
  const w = where.length ? " WHERE " + where.join(" AND ") : "";
  const total = get(`SELECT COUNT(*) c FROM support_tickets${w}`, args).c;
  const rows = all(`SELECT * FROM support_tickets${w} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...args, limit, (page - 1) * limit]).map(ticketRow);
  const teams = all("SELECT DISTINCT team FROM support_tickets").map(x => x.team);
  res.json(ok({ tickets: rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), teams }));
});

r.get("/api/support/tickets/:id", requireAuth(), (req, res) => {
  const t = get("SELECT * FROM support_tickets WHERE id=? OR ticket_no=?", [req.params.id, req.params.id]);
  if (!t) return res.status(404).json(fail("Ticket not found", 404));
  const events = all("SELECT * FROM ticket_events WHERE ticket_id=? ORDER BY id", [t.id]);
  res.json(ok({ ticket: ticketRow(t), events }));
});

const STATUS_FLOW = { open: ["in_progress", "awaiting_response", "resolved"], in_progress: ["awaiting_response", "resolved", "open"], awaiting_response: ["in_progress", "resolved"], resolved: ["open"] };

r.post("/api/support/tickets/:id/events", requireAuth(STAFF), (req, res) => {
  const t = get("SELECT * FROM support_tickets WHERE id=?", [req.params.id]);
  if (!t) return res.status(404).json(fail("Ticket not found", 404));
  const { body, kind, status } = req.body || {};
  if (kind === "comment" && (!body || String(body).trim().length < 2)) return res.status(400).json(fail("Comment cannot be empty"));
  if (kind === "internal" && (!body || String(body).trim().length < 2)) return res.status(400).json(fail("Internal note cannot be empty"));
  const isAgent = ["School Admin", "Principal"].includes(req.user.role);
  if (kind === "internal" && !isAgent) return res.status(403).json(fail("Internal notes are limited to support staff"));
  let newStatus = t.status;
  if (status && status !== t.status) {
    const allowed = STATUS_FLOW[t.status] || [];
    if (!allowed.includes(status)) return res.status(400).json(fail(`Cannot move a ${t.status.replace("_", " ")} ticket to ${status.replace("_", " ")} (allowed: ${allowed.join(", ") || "none"})`));
    newStatus = status;
    run(`UPDATE support_tickets SET status=? WHERE id=?`, [newStatus, t.id]);
    run(`INSERT INTO ticket_events (ticket_id,actor,kind,body) VALUES (?,?,?,?)`, [t.id, req.user.name, "status", `Status changed ${t.status.replace("_", " ")} → ${newStatus.replace("_", " ")}.`]);
  }
  if (body) run(`INSERT INTO ticket_events (ticket_id,actor,kind,body) VALUES (?,?,?,?)`, [t.id, req.user.name, kind === "internal" ? "internal" : "response", String(body).trim()]);
  if (kind !== "internal" && !t.first_response_at) run(`UPDATE support_tickets SET first_response_at=datetime('now') WHERE id=?`, [t.id]);
  audit(req.user, "added ticket event", "support_ticket", t.ticket_no, { kind, status: newStatus });
  res.json(ok({ ticket: get("SELECT * FROM support_tickets WHERE id=?", [t.id]), events: all("SELECT * FROM ticket_events WHERE ticket_id=? ORDER BY id", [t.id]) }));
});

r.patch("/api/support/tickets/:id/assignment", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const t = get("SELECT * FROM support_tickets WHERE id=?", [req.params.id]);
  if (!t) return res.status(404).json(fail("Ticket not found", 404));
  const { team, priority } = req.body || {};
  if (!team) return res.status(400).json(fail("Target team is required"));
  if (t.status === "resolved") return res.status(400).json(fail("Resolved tickets can only be reopened, not reassigned"));
  run(`UPDATE support_tickets SET team=?, priority=? WHERE id=?`, [team, priority || t.priority, t.id]);
  run(`INSERT INTO ticket_events (ticket_id,actor,kind,body) VALUES (?,?,?,?)`, [t.id, req.user.name, "assign", `Assigned to ${team}${priority && priority !== t.priority ? ` · priority raised to ${priority}` : ""}.`]);
  audit(req.user, "reassigned ticket", "support_ticket", t.ticket_no, { team, priority });
  res.json(ok({ ticket: get("SELECT * FROM support_tickets WHERE id=?", [t.id]) }));
});

r.post("/api/support/tickets/:id/resolve", requireAuth(STAFF), (req, res) => {
  const t = get("SELECT * FROM support_tickets WHERE id=?", [req.params.id]);
  if (!t) return res.status(404).json(fail("Ticket not found", 404));
  if (t.status === "resolved") return res.status(400).json(fail("Ticket is already resolved"));
  const summary = req.body?.summary;
  if (!summary || String(summary).trim().length < 10) return res.status(400).json(fail("A resolution summary (10+ characters) is required to close a ticket"));
  run(`UPDATE support_tickets SET status='resolved', resolved_at=datetime('now'), resolution_summary=?, sla_breach=CASE WHEN datetime(created_at,'+'||sla_response_min||' minutes') < datetime('now') THEN 1 ELSE sla_breach END WHERE id=?`,
    [String(summary).trim(), t.id]);
  run(`INSERT INTO ticket_events (ticket_id,actor,kind,body) VALUES (?,?,?,?)`, [t.id, req.user.name, "resolved", `Resolution: ${String(summary).trim()}`]);
  audit(req.user, "resolved ticket", "support_ticket", t.ticket_no, { summary: String(summary).trim() });
  res.json(ok({ ticket: get("SELECT * FROM support_tickets WHERE id=?", [t.id]) }));
});

r.get("/api/support/kb", requireAuth(), (req, res) => {
  const q = (req.query.q || "").toLowerCase();
  const kb = [
    { id: 1, title: "Reset a staff password", tags: ["Login & access"], summary: "Admins reset staff passwords from Administration → Users. The staff member gets a one-time link valid for 24 hours.", body: "Go to Administration → Users & Roles, open the user row, choose Reset password. Ask the staff member to complete the reset within 24 hours. Every reset is audit-logged." },
    { id: 2, title: "Why a fee receipt is missing after UPI payment", tags: ["Fees & payments"], summary: "Receipts are issued only after the gateway webhook confirms success. A pending bank debit alone does not create a receipt.", body: "Check Finance → Online Payments → Transactions for the TIN. If status is Pending, the gateway has not confirmed yet — receipts post exactly once after confirmation. Double debits are auto-detected by the idempotency key; raise a Fees & payments ticket if money left the account twice." },
    { id: 3, title: "Correct a student name after report cards are printed", tags: ["Data correction"], summary: "Registrar-corrected names flow into the next generation; reprints need a fresh vault artifact.", body: "Raise a Data correction ticket with the birth-certificate attachment. The Registrar office updates the record; the old report card stays in the vault for audit and a corrected card is generated with a new artifact ID." },
    { id: 4, title: "Bulk import students without creating duplicates", tags: ["Student data"], summary: "The import wizard blocks rows matching an existing guardian phone + first name.", body: "Use Students → Directory → Import. The duplicate review step shows matches by guardian phone and first name; confirm each before import completes." },
    { id: 5, title: "Marks entry window and late corrections", tags: ["Exams"], summary: "Teachers can edit marks until the result session is published; after publication only HOD-approved corrections apply.", body: "Enter marks under Academics → Exams. After the result session is published, corrections require an HOD ticket and produce an audit trail with before/after values." },
    { id: 6, title: "SLA definitions and escalation path", tags: ["Support"], summary: "Urgent: 1h first response / 4h fix. High: 4h / 1 business day. Medium: 1 / 3 days. Low: 2 / 5 days (office hours).", body: "SLA clocks run in office hours (Mon–Fri 08:00–17:00 IST) using the school timezone. Breached tickets escalate once to the team lead and appear on the SLA report." },
  ];
  const articles = q ? kb.filter(a => (a.title + " " + a.summary + " " + a.tags.join(" ")).toLowerCase().includes(q)) : kb;
  res.json(ok({ articles }));
});

r.get("/api/support/sla-report", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 200").map(ticketRow);
  const met = rows.filter(t => t.status === "resolved" && !t.sla_breach).length;
  const resolved = rows.filter(t => t.status === "resolved").length;
  const breached = rows.filter(t => t.sla?.breach);
  const byPriority = ["Urgent", "High", "Medium", "Low"].map(p => {
    const set = rows.filter(t => t.priority === p);
    return { priority: p, total: set.length, resolved: set.filter(t => t.status === "resolved").length, breached: set.filter(t => t.sla?.breach).length };
  });
  res.json(ok({
    compliance_pct: resolved ? Math.round(met / resolved * 1000) / 10 : null,
    met, resolved, breached: breached.length,
    by_priority: byPriority,
    breach_list: breached.slice(0, 12),
    window: "Last 200 tickets · SLA clock in office hours (IST)",
  }));
});

r.get("/api/support/staff-activity", requireAuth(), (req, res) => {
  const teams = all("SELECT DISTINCT team FROM support_tickets").map(x => x.team);
  const rows = teams.map(team => {
    const set = all("SELECT * FROM support_tickets WHERE team=?", [team]);
    const responses = all("SELECT actor, COUNT(*) c FROM ticket_events WHERE kind IN ('response','resolved') AND actor LIKE ? GROUP BY actor ORDER BY c DESC", [`%${team}%`]);
    const resolvedSet = set.filter(t => t.status === "resolved");
    const avg = resolvedSet.length ? resolvedSet.reduce((s, t) => s + (new Date(t.resolved_at).getTime() - new Date(t.created_at).getTime()) / 3600_000, 0) / resolvedSet.length : null;
    return { team, open: set.filter(t => t.status !== "resolved").length, resolved: resolvedSet.length,
      avg_resolution_hours: avg ? Math.round(avg * 10) / 10 : null, breached: set.filter(t => t.sla_breach).length,
      top_agents: responses.slice(0, 3).map(x => ({ agent: x.actor, events: x.c })) };
  });
  res.json(ok({ teams: rows }));
});

r.get("/api/support/ticket-reports", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 500");
  const byCategory = all("SELECT category, COUNT(*) c FROM support_tickets GROUP BY category ORDER BY c DESC");
  const byPriority = all("SELECT priority, COUNT(*) c FROM support_tickets GROUP BY priority ORDER BY c DESC");
  const byTeam = all("SELECT team, COUNT(*) c FROM support_tickets GROUP BY team ORDER BY c DESC");
  const byStatus = all("SELECT status, COUNT(*) c FROM support_tickets GROUP BY status ORDER BY c DESC");
  const trend = all(`SELECT substr(created_at,1,10) d, COUNT(*) c FROM support_tickets GROUP BY d ORDER BY d DESC LIMIT 14`);
  res.json(ok({ by_category: byCategory, by_priority: byPriority, by_team: byTeam, by_status: byStatus, trend: trend.reverse(), total: rows.length }));
});

/* ============================== ONLINE PAYMENTS EXTENSIONS ============================== */
r.get("/api/finance/gateway-config", requireAuth(FIN), (req, res) => {
  if (!get("SELECT id FROM gateway_config WHERE id=1")) run(`INSERT INTO gateway_config (id) VALUES (1)`);
  const c = get("SELECT * FROM gateway_config WHERE id=1");
  res.json(ok({ config: { ...c, modes: JSON.parse(c.modes || "[]") }, providers: ["Demo Simulator", "Razorpay", "Cashfree", "PayU", "Stripe"], modes_available: ["UPI", "Card", "Netbanking", "Wallet"] }));
});

r.put("/api/finance/gateway-config", requireAuth(["School Admin", "Accounts"]), (req, res) => {
  const { provider, display_name, environment, active, modes, callback_url, api_key, api_secret, confirm } = req.body || {};
  const ALLOWED = ["Demo Simulator", "Razorpay", "Cashfree", "PayU", "Stripe"];
  if (!ALLOWED.includes(provider)) return res.status(400).json(fail(`Provider must be one of: ${ALLOWED.join(", ")}`));
  if (!display_name || String(display_name).trim().length < 3) return res.status(400).json(fail("Display name must be at least 3 characters"));
  if (!["Test", "Live"].includes(environment)) return res.status(400).json(fail("Environment must be Test or Live"));
  const modeList = Array.isArray(modes) ? modes.filter(m => ["UPI", "Card", "Netbanking", "Wallet"].includes(m)) : [];
  if (modeList.length === 0) return res.status(400).json(fail("Enable at least one payment mode"));
  const goingLive = environment === "Live";
  if (goingLive) {
    if (provider === "Demo Simulator") return res.status(400).json(fail("The demo simulator cannot run in Live mode — select a real provider"));
    if (!api_key || !api_secret) return res.status(400).json(fail("Live mode requires provider API credentials (stored server-side, never shown again)"));
    if (!callback_url || !/^https:\/\/.+/.test(callback_url)) return res.status(400).json(fail("A valid HTTPS webhook/callback URL is required before live activation"));
    if (!confirm) return res.status(400).json(fail("Live activation needs explicit confirmation — review the checklist and confirm"));
  }
  const secretsPresent = goingLive ? 1 : (api_key ? 1 : 0);
  run(`UPDATE gateway_config SET provider=?, display_name=?, environment=?, active=?, modes=?, callback_url=?, secrets_present=?, secrets_masked=?, updated_at=datetime('now'), updated_by=? WHERE id=1`,
    [provider, String(display_name).trim(), environment, active ? 1 : 0, JSON.stringify(modeList), callback_url || null, secretsPresent,
      secretsPresent ? `key_live_****${String(api_key || "x").slice(-4)}` : null, req.user.name]);
  audit(req.user, `saved gateway config (${environment})`, "gateway_config", 1, { provider, environment, active: !!active, modes: modeList });
  const c = get("SELECT * FROM gateway_config WHERE id=1");
  res.json(ok({ config: { ...c, modes: JSON.parse(c.modes || "[]") } }));
});

r.get("/api/finance/payment-links", requireAuth(FIN), (req, res) => {
  const links = all(`SELECT pl.*, i.invoice_no, i.balance, i.due_date, s.first_name||' '||s.last_name student
    FROM payment_links pl JOIN invoices i ON i.id=pl.invoice_id JOIN students s ON s.id=pl.student_id
    ORDER BY pl.id DESC LIMIT 100`);
  const invoices = all(`SELECT i.id, i.invoice_no, i.balance, i.due_date, s.first_name||' '||s.last_name student, g.name grade
    FROM invoices i JOIN students s ON s.id=i.student_id JOIN grades g ON g.id=s.grade_id
    WHERE i.balance > 0 AND i.status != 'Paid' ORDER BY i.due_date LIMIT 60`);
  res.json(ok({ links, invoices }));
});

r.post("/api/finance/payment-links", requireAuth(["School Admin", "Accounts"]), (req, res) => {
  const { invoice_id, expires_days } = req.body || {};
  const inv = get(`SELECT i.*, s.first_name||' '||s.last_name student FROM invoices i JOIN students s ON s.id=i.student_id WHERE i.id=?`, [invoice_id]);
  if (!inv) return res.status(404).json(fail("Invoice not found", 404));
  if (inv.balance <= 0) return res.status(400).json(fail("Invoice is already fully paid — nothing to collect"));
  const existing = get("SELECT * FROM payment_links WHERE invoice_id=? AND status='active'", [inv.id]);
  if (existing) return res.status(409).json(fail(`An active link already exists for ${inv.invoice_no} — expire it first to issue a new one`, 409));
  const token = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const days = Math.min(90, Math.max(1, parseInt(expires_days) || 7));
  run(`INSERT INTO payment_links (invoice_id,student_id,token,amount,status,expires_at,created_by) VALUES (?,?,?,?,'active',datetime('now','+${days} days'),?)`,
    [inv.id, inv.student_id, token, inv.balance, req.user.name]);
  audit(req.user, "created payment link", "payment_link", token.slice(0, 8), { invoice: inv.invoice_no, amount: inv.balance });
  res.json(ok({ link: get("SELECT * FROM payment_links WHERE token=?", [token]), url: `https://pay.learnx.school/l/${token}` }));
});

r.post("/api/finance/payment-links/:id/expire", requireAuth(["School Admin", "Accounts"]), (req, res) => {
  const l = get("SELECT * FROM payment_links WHERE id=?", [req.params.id]);
  if (!l) return res.status(404).json(fail("Payment link not found", 404));
  if (l.status !== "active") return res.status(400).json(fail(`Link is already ${l.status}`));
  run(`UPDATE payment_links SET status='expired' WHERE id=?`, [l.id]);
  audit(req.user, "expired payment link", "payment_link", l.token.slice(0, 8), { reason: req.body?.reason || "manual expiry" });
  res.json(ok({ link: get("SELECT * FROM payment_links WHERE id=?", [l.id]) }));
});

r.post("/api/finance/gateway/:txnId/refund", requireAuth(["School Admin", "Accounts"]), (req, res) => {
  const p = get("SELECT p.*, s.first_name||' '||s.last_name student FROM payments p JOIN students s ON s.id=p.student_id WHERE p.id=?", [req.params.txnId]);
  if (!p) return res.status(404).json(fail("Transaction not found", 404));
  if (p.status !== "Success") return res.status(400).json(fail(`Only successful transactions can be refunded (current: ${p.status})`));
  const refunded = get("SELECT COALESCE(SUM(amount),0) v FROM refunds WHERE payment_id=? AND status IN ('refund_pending','refunded')", [p.id]).v;
  if (refunded >= p.amount) return res.status(400).json(fail("This transaction is already fully refunded"));
  const amount = Math.min(p.amount - refunded, Math.max(1, parseFloat(req.body?.amount) || p.amount));
  const reason = req.body?.reason;
  if (!reason || String(reason).trim().length < 5) return res.status(400).json(fail("A refund reason (5+ characters) is required for the audit trail"));
  const ref = "RFN-" + Date.now().toString().slice(-8);
  run(`INSERT INTO refunds (payment_id,amount,reason,provider_ref,status,requested_by,approved_by) VALUES (?,?,?,?, 'refund_pending', ?, ?)`,
    [p.id, amount, String(reason).trim(), ref, req.user.name, ["School Admin", "Principal"].includes(req.user.role) ? req.user.name : null]);
  run(`UPDATE payments SET status='Refunded' WHERE id=?`, [p.id]);
  audit(req.user, "issued refund", "payment", p.receipt_no, { amount, reason: String(reason).trim(), provider_ref: ref });
  res.json(ok({ refund: get("SELECT * FROM refunds WHERE provider_ref=?", [ref]), remaining: p.amount - refunded - amount }));
});

r.post("/api/finance/gateway/:txnId/reconcile", requireAuth(["School Admin", "Accounts"]), (req, res) => {
  const p = get(`SELECT p.*, s.first_name||' '||s.last_name student FROM payments p JOIN students s ON s.id=p.student_id WHERE p.id=?`, [req.params.txnId]);
  if (!p) return res.status(404).json(fail("Transaction not found", 404));
  if (p.status !== "Success") return res.status(400).json(fail("Only successful gateway transactions can be marked settled"));
  if ((p.gateway_txn_id || "").startsWith("SETTLED")) return res.status(400).json(fail("Transaction is already reconciled with the fee ledger"));
  const reason = req.body?.reason;
  const evidence = req.body?.evidence_ref;
  if (!reason || String(reason).trim().length < 5) return res.status(400).json(fail("Record the settlement reason/evidence (5+ characters) for the finance audit trail"));
  const ref = `SETTLED-${Date.now().toString().slice(-6)}`;
  run("UPDATE payments SET gateway_txn_id=? WHERE id=?", [ref, p.id]);
  audit(req.user, "reconciled gateway settlement", "payment", p.receipt_no, { reason: String(reason).trim(), evidence: evidence || "", settlement_ref: ref, amount: p.amount });
  res.json(ok({ settlement_ref: ref }));
});

r.get("/api/finance/gateway/reports", requireAuth(FIN), (req, res) => {
  const days = Math.min(365, Math.max(1, parseInt(req.query.days) || 30));
  const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 19).replace("T", " ");
  const txns = all(`SELECT p.*, s.first_name||' '||s.last_name student FROM payments p JOIN students s ON s.id=p.student_id WHERE p.paid_at >= ? ORDER BY p.paid_at DESC`, [since]);
  const success = txns.filter(t => t.status === "Success" || t.status === "Refunded");
  const failed = txns.filter(t => t.status === "Failed");
  const pending = txns.filter(t => t.status === "Pending");
  const byMode = ["UPI", "Card", "Netbanking", "Wallet", "Cash", "Cheque"].map(m => {
    const set = txns.filter(t => (t.mode || "").toLowerCase() === m.toLowerCase());
    return { mode: m, count: set.length, amount: set.reduce((s, t) => s + (t.status === "Success" || t.status === "Refunded" ? t.amount : 0), 0) };
  }).filter(x => x.count > 0);
  const refunds = all(`SELECT rf.*, p.receipt_no, s.first_name||' '||s.last_name student FROM refunds rf JOIN payments p ON p.id=rf.payment_id JOIN students s ON s.id=p.student_id ORDER BY rf.id DESC LIMIT 50`);
  const settled = txns.filter(t => (t.gateway_txn_id || "").startsWith("SETTLED")).length;
  const exceptions = all(`SELECT p.*, s.first_name||' '||s.last_name student FROM payments p JOIN students s ON s.id=p.student_id
    WHERE p.status='Success' AND (p.gateway_txn_id IS NULL OR p.gateway_txn_id NOT LIKE 'SETTLED%') ORDER BY p.paid_at DESC LIMIT 20`);
  const trend = [];
  for (let i = days - 1; i >= 0; i -= Math.ceil(days / 14)) {
    const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
    trend.push({ date: d.slice(5), collected: txns.filter(t => t.paid_at?.startsWith(d) && (t.status === "Success" || t.status === "Refunded")).reduce((s, t) => s + t.amount, 0) });
  }
  res.json(ok({
    kpis: {
      success_count: success.length, success_amount: success.reduce((s, t) => s + t.amount, 0),
      failed_count: failed.length, failed_amount: failed.reduce((s, t) => s + t.amount, 0),
      pending_count: pending.length, pending_amount: pending.reduce((s, t) => s + t.amount, 0),
      success_rate: txns.length ? Math.round(success.length / txns.length * 1000) / 10 : null,
      settlement_match_rate: success.length ? Math.round(settled / success.length * 1000) / 10 : null,
      refund_total: refunds.filter(x => x.status !== "refund_failed").reduce((s, x) => s + x.amount, 0),
    },
    by_mode: byMode, refunds, exceptions, trend, window_days: days,
  }));
});

/* ============================== RESULT SESSIONS ============================== */
r.get("/api/academics/result-sessions", requireAuth(), (req, res) => {
  const rows = all(`SELECT rs.*, g.name grade, e.name exam, e.term FROM result_sessions rs
    LEFT JOIN grades g ON g.id=rs.grade_id LEFT JOIN exams e ON e.id=rs.exam_id ORDER BY rs.created_at DESC`);
  const published = rows.filter(x => x.status === "published");
  const passRates = published.map(x => x.pass_rate).filter(x => x !== null);
  const atRisk = published.reduce((s, x) => s + (x.at_risk || 0), 0);
  const gradeList = all("SELECT id, name FROM grades ORDER BY order_no");
  const examList = all("SELECT id, name, term, grade_id FROM exams WHERE id IN (SELECT DISTINCT exam_id FROM marks) ORDER BY id LIMIT 40");
  res.json(ok({
    sessions: rows,
    kpis: { sessions: rows.length, published: published.length, pass_rate: passRates.length ? Math.round(passRates.reduce((a, b) => a + b, 0) / passRates.length * 10) / 10 : null, at_risk: atRisk },
    grades: gradeList, exams: examList,
  }));
});

r.post("/api/academics/result-sessions", requireAuth(["School Admin", "Principal", "Teacher", "HOD"]), (req, res) => {
  const { session, grade_id, exam_id, weightage } = req.body || {};
  if (!session || String(session).trim().length < 3) return res.status(400).json(fail("Session name must be at least 3 characters (e.g. 'Term 1 2026-27')"));
  const exam = get("SELECT * FROM exams WHERE id=?", [exam_id]);
  if (!exam) return res.status(404).json(fail("Exam not found — pick an exam that has marks entered", 404));
  // School-wide exams need an explicit grade; cohort exams inherit the exam's grade.
  const effGrade = exam.grade_id ? exam.grade_id : (grade_id ? Number(grade_id) : null);
  const dup = get("SELECT id FROM result_sessions WHERE session=? AND grade_id IS ? AND exam_id=?", [String(session).trim(), effGrade, exam.id]);
  if (dup) return res.status(409).json(fail("A session with this name, grade and exam already exists", 409));
  run(`INSERT INTO result_sessions (session,grade_id,exam_id,weightage,status,created_by) VALUES (?,?,?,?, 'draft', ?)`,
    [String(session).trim(), effGrade, exam.id, Math.min(100, Math.max(1, parseInt(weightage) || 100)), req.user.name]);
  const id = get("SELECT last_insert_rowid() id").id;
  audit(req.user, "created result session", "result_session", id, { session, exam: exam.name });
  res.json(ok({ session: get("SELECT * FROM result_sessions WHERE id=?", [id]) }));
});

r.post("/api/academics/result-sessions/:id/compute", requireAuth(["School Admin", "Principal", "Teacher", "HOD"]), (req, res) => {
  const s = get("SELECT * FROM result_sessions WHERE id=?", [req.params.id]);
  if (!s) return res.status(404).json(fail("Session not found", 404));
  if (s.status === "published") return res.status(400).json(fail("Published sessions are locked — corrections need an HOD-approved unpublish first"));
  const args = [s.exam_id]; let gradeFilter = "";
  // Historical exams carry their own cohort (exam.grade_id); filter by the student's
  // CURRENT grade only for school-wide exams (exam.grade_id IS NULL) — otherwise marks
  // of promoted students would never match.
  const exam = get("SELECT * FROM exams WHERE id=?", [s.exam_id]);
  if (s.grade_id && exam && !exam.grade_id) { gradeFilter = " AND st.grade_id=?"; args.push(s.grade_id); }
  const perStudent = all(`SELECT ms.student_id, SUM(ms.score) total, SUM(ms.max_score) max_total, COUNT(*) subjects
    FROM marks ms JOIN students st ON st.id=ms.student_id WHERE ms.exam_id=?${gradeFilter} GROUP BY ms.student_id`, args);
  if (perStudent.length === 0) return res.status(400).json(fail("No marks found for this exam/grade combination — enter marks first"));
  const pct = x => x.max_total ? (x.total / x.max_total) * 100 : 0;
  const passCount = perStudent.filter(x => pct(x) >= 33).length;
  const atRisk = perStudent.filter(x => pct(x) < 40).length;
  const avg = perStudent.reduce((a, x) => a + pct(x), 0) / perStudent.length;
  run(`UPDATE result_sessions SET students=?, pass_rate=?, avg_score=?, at_risk=?, status='computed', computed_at=datetime('now') WHERE id=?`,
    [perStudent.length, Math.round(passCount / perStudent.length * 1000) / 10, Math.round(avg * 10) / 10, atRisk, s.id]);
  audit(req.user, "computed result session", "result_session", s.id, { students: perStudent.length, pass_rate: Math.round(passCount / perStudent.length * 1000) / 10 });
  res.json(ok({ session: get("SELECT * FROM result_sessions WHERE id=?", [s.id]) }));
});

r.post("/api/academics/result-sessions/:id/publish", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const s = get("SELECT * FROM result_sessions WHERE id=?", [req.params.id]);
  if (!s) return res.status(404).json(fail("Session not found", 404));
  if (s.status === "draft") return res.status(400).json(fail("Compute the session before publishing — results must be deterministic"));
  if (s.status === "published") return res.status(400).json(fail("Session is already published"));
  run(`UPDATE result_sessions SET status='published', published_at=datetime('now') WHERE id=?`, [s.id]);
  audit(req.user, "published result session", "result_session", s.id, { policy_version: s.policy_version, students: s.students });
  res.json(ok({ session: get("SELECT * FROM result_sessions WHERE id=?", [s.id]) }));
});

r.get("/api/academics/result-sessions/:id/rank-list", requireAuth(), (req, res) => {
  const s = get("SELECT * FROM result_sessions WHERE id=?", [req.params.id]);
  if (!s) return res.status(404).json(fail("Session not found", 404));
  const args = [s.exam_id]; let gradeFilter = "";
  const exam = get("SELECT * FROM exams WHERE id=?", [s.exam_id]);
  if (s.grade_id && exam && !exam.grade_id) { gradeFilter = " AND st.grade_id=?"; args.push(s.grade_id); }
  const rows = all(`SELECT ms.student_id, st.first_name||' '||st.last_name name, st.admission_no, g.name grade, sec.name section,
      SUM(ms.score) total, SUM(ms.max_score) max_total, COUNT(*) subjects
    FROM marks ms JOIN students st ON st.id=ms.student_id JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id
    WHERE ms.exam_id=?${gradeFilter} GROUP BY ms.student_id ORDER BY total DESC, name ASC LIMIT 100`, args);
  let lastTotal = null; let rank = 0;
  const ranked = rows.map((x, i) => {
    if (x.total !== lastTotal) { rank = i + 1; lastTotal = x.total; }
    return { rank, ...x, percentage: x.max_total ? Math.round(x.total / x.max_total * 1000) / 10 : 0 };
  });
  res.json(ok({ session: { id: s.id, session: s.session, status: s.status }, ranks: ranked,
    policy: { pass: "≥ 33% aggregate", tie_break: "Higher total, then alphabetical", rounding: "One decimal", version: s.policy_version } }));
});

export default r;
