// Edit-anything from a profile — every section of the Student 360, Staff 360 and
// Parent profile can be changed where it is shown, and each change is written to
// the table the owning module reads, so it shows up everywhere:
//   · student: health profile (→ infirmary), transport route/stop (→ transport
//     module, optional transport charge on the fee account), department/contacts
//     go through the existing /profile endpoint
//   · staff pay: salary (CTC) revisions, bank & statutory IDs, loans/advances,
//     one-off pay adjustments (→ next payroll run), payslip history
//   · payroll desk: paginated payslips, statutory summary per run
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int, ADMIN_ROLES, db } from "../lib/db.js";
import { ensureOps } from "./opsSuite.js";
import { addInvoiceLine, openInvoicesOf } from "./feeAccount.js";

const r = Router();
const OFFICE = [...ADMIN_ROLES, "School Super Admin", "Co-ordinator"];
const HEALTH = [...OFFICE, "Nurse"];
const TRANSPORT = [...OFFICE, "Transport Manager"];
const HR = ["School Admin", "Principal", "HR Manager", "School Super Admin"];
const PAY = [...HR, "Accounts"];
const APPROVERS = ["School Admin", "Principal", "School Super Admin"];
const cols = (t) => new Set(all(`PRAGMA table_info(${t})`).map(c => c.name));
const m2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const blank = (v) => (v === "" || v === undefined ? null : v);

run(`CREATE TABLE IF NOT EXISTS payroll_adjustments (id INTEGER PRIMARY KEY AUTOINCREMENT, employee_id INTEGER NOT NULL, period TEXT NOT NULL,
  kind TEXT NOT NULL, label TEXT NOT NULL, amount REAL NOT NULL, reason TEXT, status TEXT DEFAULT 'Active', created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
for (const [c, t] of [["ifsc", "TEXT"], ["uan", "TEXT"], ["pf_no", "TEXT"], ["esi_no", "TEXT"], ["tax_regime", "TEXT"], ["bank_branch", "TEXT"]])
  if (!cols("employee_profiles").has(c)) run(`ALTER TABLE employee_profiles ADD COLUMN ${c} ${t}`);
for (const [c, t] of [["created_at", "TEXT"], ["note", "TEXT"], ["start_period", "TEXT"]]) if (!cols("staff_loans").has(c)) run(`ALTER TABLE staff_loans ADD COLUMN ${c} ${t}`);
for (const [c, t] of [["requested_by", "TEXT"], ["decided_by", "TEXT"], ["decided_at", "TEXT"], ["created_at", "TEXT"]]) if (!cols("salary_revisions").has(c)) run(`ALTER TABLE salary_revisions ADD COLUMN ${c} ${t}`);

/* ================= STUDENT ================= */
r.get("/api/students/:id(\\d+)/edit-context", requireAuth(OFFICE.concat(["Nurse", "Transport Manager"])), (req, res) => {
  try { ensureOps(); } catch (e) { console.warn("[profileEdit] ops:", e.message); }
  const id = int(req.params.id);
  const st = get("SELECT * FROM students WHERE id=?", [id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const health = get("SELECT * FROM ox_health_profile WHERE student_id=?", [id]) || {};
  const transport = get(`SELECT a.*, r.code route_code, r.name route_name, s.name stop_name FROM ox_tr_alloc a LEFT JOIN ox_routes r ON r.id=a.route_id LEFT JOIN ox_stops s ON s.id=a.stop_id
    WHERE a.student_id=? AND a.status='active' ORDER BY a.id DESC`, [id]) || null;
  const routes = all(`SELECT r.id, r.code, r.name, r.fee, r.bus_no, r.driver_name, v.capacity,
      (SELECT COUNT(*) FROM ox_tr_alloc a WHERE a.route_id=r.id AND a.status='active') riders FROM ox_routes r LEFT JOIN ox_vehicles v ON v.id=r.vehicle_id ORDER BY r.code`)
    .map(rt => ({ ...rt, stops: all("SELECT id, name, seq, pickup_time, drop_time, landmark FROM ox_stops WHERE route_id=? ORDER BY seq", [rt.id]) }));
  const wallet = get("SELECT * FROM wallet_accounts WHERE student_id=?", [id]) || null;
  res.json(ok({ health, transport, routes, wallet, open_invoices: openInvoicesOf(id), can: { health: HEALTH.includes(req.user.role), transport: TRANSPORT.includes(req.user.role) } }));
});

r.put("/api/students/:id(\\d+)/health", requireAuth(HEALTH), (req, res) => {
  try { ensureOps(); } catch {}
  const id = int(req.params.id);
  if (!get("SELECT 1 FROM students WHERE id=?", [id])) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const f = ["blood_group", "allergies", "conditions", "medication", "doctor", "doctor_phone", "notes"];
  if (b.doctor_phone && !/^[+\d][\d\s-]{6,15}$/.test(String(b.doctor_phone))) return res.status(400).json(fail("Doctor phone looks wrong"));
  const vals = f.map(k => blank(b[k] === undefined ? undefined : String(b[k]).trim()));
  db.transaction(() => {
    run(`INSERT INTO ox_health_profile (student_id, ${f.join(", ")}, updated_at) VALUES (?, ${f.map(() => "?").join(", ")}, datetime('now'))
      ON CONFLICT(student_id) DO UPDATE SET ${f.filter(k => b[k] !== undefined).map(k => `${k}=excluded.${k}`).concat(["updated_at=excluded.updated_at"]).join(", ")}`, [id, ...vals]);
    // keep the other copies in step: blood group on the student, allergies on the ID-card/emergency record
    if (b.blood_group !== undefined) run("UPDATE students SET blood_group=? WHERE id=?", [blank(b.blood_group), id]);
    if (b.allergies !== undefined) run(`INSERT INTO student_profile_extras (student_id, allergies, updated_at) VALUES (?,?,datetime('now'))
      ON CONFLICT(student_id) DO UPDATE SET allergies=excluded.allergies, updated_at=datetime('now')`, [id, blank(b.allergies)]);
  })();
  audit(req.user, "STUDENT_HEALTH_UPDATE", "student", id, { fields: f.filter(k => b[k] !== undefined) });
  res.json(ok({ saved: true }));
});

r.put("/api/students/:id(\\d+)/transport", requireAuth(TRANSPORT), (req, res) => {
  try { ensureOps(); } catch {}
  const id = int(req.params.id);
  if (!get("SELECT 1 FROM students WHERE id=?", [id])) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  if (b.remove) {
    run("UPDATE ox_tr_alloc SET status='cancelled' WHERE student_id=? AND status='active'", [id]);
    run("UPDATE students SET transport_route_id=NULL WHERE id=?", [id]);
    audit(req.user, "STUDENT_TRANSPORT_REMOVED", "student", id, { reason: b.reason });
    return res.json(ok({ removed: true }));
  }
  const route = get("SELECT * FROM ox_routes WHERE id=?", [int(b.route_id)]);
  if (!route) return res.status(400).json(fail("Choose a route"));
  const stop = b.stop_id ? get("SELECT * FROM ox_stops WHERE id=? AND route_id=?", [int(b.stop_id), route.id]) : null;
  if (b.stop_id && !stop) return res.status(400).json(fail("That stop is not on this route"));
  const fee = b.fee != null && b.fee !== "" ? m2(b.fee) : route.fee;
  const cap = get("SELECT capacity FROM ox_vehicles WHERE id=?", [route.vehicle_id])?.capacity;
  const riders = get("SELECT COUNT(*) c FROM ox_tr_alloc WHERE route_id=? AND status='active' AND student_id<>?", [route.id, id]).c;
  let billed = null;
  try {
    db.transaction(() => {
      run("UPDATE ox_tr_alloc SET status='moved' WHERE student_id=? AND status='active'", [id]);
      run("INSERT INTO ox_tr_alloc (student_id, route_id, stop_id, direction, fee, from_date) VALUES (?,?,?,?,?,?)", [id, route.id, stop?.id || null, b.direction || "Both", fee, b.from_date || today()]);
      run("UPDATE students SET transport_route_id=? WHERE id=?", [route.id, id]);
      if (b.bill_invoice_id && Number(b.bill_amount) > 0)
        billed = addInvoiceLine(int(b.bill_invoice_id), { kind: "charge", head_id: get("SELECT id FROM fee_heads WHERE code='TRN'")?.id, label: `Transport — ${route.code}${stop ? " · " + stop.name : ""}`, amount: m2(b.bill_amount), reason: b.reason || "Transport allotted from the student profile" }, req.user);
    })();
  } catch (e) { return res.status(e.status || 500).json(fail(e.message, e.status || 500)); }
  audit(req.user, "STUDENT_TRANSPORT_SET", "student", id, { route: route.code, stop: stop?.name, billed: billed?.line_id || null });
  res.json(ok({ saved: true, warning: cap && riders + 1 > cap ? `${route.code} is now over its seat capacity (${riders + 1}/${cap}).` : null, billed: !!billed }));
});

/* ================= STAFF PAY ================= */
function payContext(uid) {
  const u = get(`SELECT u.id, u.name, u.role, u.employee_id, p.bank_name, p.bank_account, p.bank_branch, p.ifsc, p.pan, p.uan, p.pf_no, p.esi_no, p.tax_regime, d.name department
    FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id WHERE u.id=?`, [uid]);
  if (!u) return null;
  const ctc = get(`SELECT ca.*, ca.structure_json own_structure, ct.name template, ct.grade_band, ct.structure_json FROM ctc_assignments ca LEFT JOIN ctc_templates ct ON ct.id=ca.template_id
    WHERE ca.employee_id=? AND ca.status='Active' ORDER BY ca.id DESC`, [uid]);
  let structure = {};
  try { structure = ctc?.own_structure ? JSON.parse(ctc.own_structure) : ctc?.structure_json ? JSON.parse(ctc.structure_json) : {}; } catch {}
  const monthly = ctc?.annual_ctc ? m2(ctc.annual_ctc / 12) : 0;
  const part = (k, dflt) => structure[k] != null ? m2(monthly * structure[k]) : dflt;
  const basic = part("BASIC", m2(monthly * 0.45)), hra = part("HRA", 0), da = part("DA", 0), cca = part("CCA", 0);
  const breakup = monthly ? [
    { code: "BASIC", label: "Basic", amount: basic }, { code: "HRA", label: "HRA", amount: hra }, { code: "DA", label: "DA", amount: da }, { code: "CCA", label: "CCA", amount: cca },
    { code: "SPL", label: "Special allowance", amount: part("SPL", m2(monthly - basic - hra - da - cca)) },
  ].filter(x => x.amount > 0) : [];
  const payslips = all(`SELECT ps.id, pr.period, pr.status run_status, ps.gross, ps.deductions, ps.net, ps.lop_days, ps.days_paid FROM payslips ps JOIN payroll_runs pr ON pr.id=ps.run_id
    WHERE ps.employee_id=? ORDER BY pr.period DESC LIMIT 18`, [uid]);
  const ytd = get(`SELECT COALESCE(SUM(ps.gross),0) gross, COALESCE(SUM(ps.net),0) net, COALESCE(SUM(ps.deductions),0) ded FROM payslips ps JOIN payroll_runs pr ON pr.id=ps.run_id
    WHERE ps.employee_id=? AND pr.period >= '2026-04'`, [uid]);
  return {
    staff: u, ctc: ctc ? { id: ctc.id, annual_ctc: ctc.annual_ctc, monthly, template: ctc.template, band: ctc.grade_band, effective_from: ctc.effective_from, template_id: ctc.template_id } : null,
    breakup, templates: all("SELECT id, name, grade_band, annual_ctc FROM ctc_templates WHERE COALESCE(status,'Active')='Active' ORDER BY annual_ctc"),
    revisions: all("SELECT * FROM salary_revisions WHERE employee_id=? ORDER BY id DESC", [uid]),
    loans: all("SELECT * FROM staff_loans WHERE employee_id=? ORDER BY status='Active' DESC, id DESC", [uid]),
    adjustments: all("SELECT * FROM payroll_adjustments WHERE employee_id=? ORDER BY period DESC, id DESC LIMIT 30", [uid]),
    reimbursements: all("SELECT * FROM staff_reimbursements WHERE employee_id=? ORDER BY period DESC LIMIT 20", [uid]),
    payslips, ytd: { gross: m2(ytd.gross), net: m2(ytd.net), deductions: m2(ytd.ded) },
    next_period: (() => { const lr = get("SELECT MAX(period) p FROM payroll_runs WHERE status IN ('Approved','Bank Released','Locked')")?.p; if (!lr) return today().slice(0, 7); const [y, m] = lr.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; })(),
  };
}
r.get("/api/staff/:id(\\d+)/pay", requireAuth(), (req, res) => {
  const uid = int(req.params.id);
  if (!PAY.includes(req.user.role) && req.user.id !== uid) return res.status(403).json(fail("Pay details are visible to HR, Accounts and the staff member", 403));
  const c = payContext(uid);
  if (!c) return res.status(404).json(fail("Staff member not found", 404));
  res.json(ok({ ...c, can: { edit: HR.includes(req.user.role), approve: APPROVERS.includes(req.user.role), adjust: PAY.includes(req.user.role) } }));
});

r.put("/api/staff/:id(\\d+)/bank", requireAuth(HR.concat(["Accounts"])), (req, res) => {
  const uid = int(req.params.id);
  const u = get("SELECT * FROM users WHERE id=?", [uid]);
  if (!u) return res.status(404).json(fail("Staff member not found", 404));
  const b = req.body || {};
  if (b.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(String(b.ifsc).trim())) return res.status(400).json(fail("IFSC should look like SBIN0001234"));
  if (b.pan && !/^[A-Z]{5}\d{4}[A-Z]$/i.test(String(b.pan).trim())) return res.status(400).json(fail("PAN should look like ABCDE1234F"));
  if (b.uan && !/^\d{12}$/.test(String(b.uan).trim())) return res.status(400).json(fail("UAN is 12 digits"));
  if (b.bank_account && !/^\d{9,18}$/.test(String(b.bank_account).replace(/\s/g, ""))) return res.status(400).json(fail("Bank account number should be 9–18 digits"));
  const f = ["bank_name", "bank_account", "bank_branch", "ifsc", "pan", "uan", "pf_no", "esi_no", "tax_regime"].filter(k => b[k] !== undefined);
  if (!f.length) return res.status(400).json(fail("Nothing to change"));
  if (!get("SELECT 1 FROM employee_profiles WHERE user_id=?", [uid])) run("INSERT INTO employee_profiles (user_id, employee_code, status) VALUES (?,?, 'Active')", [uid, u.employee_id || `EMP-${uid}`]);
  run(`UPDATE employee_profiles SET ${f.map(k => k + "=?").join(", ")} WHERE user_id=?`, [...f.map(k => { const v = blank(b[k]); return v == null ? null : ["ifsc", "pan"].includes(k) ? String(v).trim().toUpperCase() : k === "bank_account" ? String(v).replace(/\s/g, "") : String(v).trim(); }), uid]);
  audit(req.user, "STAFF_BANK_UPDATE", "user", uid, { fields: f });
  res.json(ok({ saved: true }));
});

r.post("/api/staff/:id(\\d+)/salary-revision", requireAuth(HR), (req, res) => {
  const uid = int(req.params.id);
  if (!get("SELECT 1 FROM users WHERE id=?", [uid])) return res.status(404).json(fail("Staff member not found", 404));
  const b = req.body || {};
  const newCtc = m2(b.new_ctc);
  if (!(newCtc > 0)) return res.status(400).json(fail("Enter the new annual CTC"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.effective_from || ""))) return res.status(400).json(fail("Pick the date the new salary starts"));
  if (String(b.note || "").trim().length < 4) return res.status(400).json(fail("Give a reason (annual increment, promotion …)"));
  const cur = get("SELECT * FROM ctc_assignments WHERE employee_id=? AND status='Active' ORDER BY id DESC", [uid]);
  const tpl = b.template_id ? int(b.template_id) : cur?.template_id || null;
  const approve = APPROVERS.includes(req.user.role);
  const out = db.transaction(() => {
    const rid = run("INSERT INTO salary_revisions (employee_id, old_ctc, new_ctc, effective_from, status, note, requested_by, created_at, decided_by, decided_at) VALUES (?,?,?,?,?,?,?,datetime('now'),?,?)",
      [uid, cur?.annual_ctc || 0, newCtc, b.effective_from, approve ? "Approved" : "Pending", b.note, req.user.name, approve ? req.user.name : null, approve ? new Date().toISOString() : null]).lastInsertRowid;
    if (approve) {
      if (cur) run("UPDATE ctc_assignments SET status='Superseded' WHERE id=?", [cur.id]);
      run("INSERT INTO ctc_assignments (employee_id, template_id, annual_ctc, effective_from, status, revised_by, revision_note) VALUES (?,?,?,?, 'Active', ?, ?)", [uid, tpl, newCtc, b.effective_from, req.user.name, b.note]);
    }
    return rid;
  })();
  audit(req.user, approve ? "SALARY_REVISED" : "SALARY_REVISION_PROPOSED", "user", uid, { from: cur?.annual_ctc, to: newCtc, effective_from: b.effective_from });
  res.json(ok({ revision_id: out, status: approve ? "Approved" : "Pending", message: approve ? "Salary updated — the next payroll run uses the new CTC." : "Sent to the Principal / School Admin for approval." }));
});
/* ---- Salary Management → Assign CTC: first salary for a staff member (or a revision if one exists) ---- */
try { run("ALTER TABLE ctc_assignments ADD COLUMN structure_json TEXT"); } catch { /* already there */ }
r.get("/api/staff/salary/assignable", requireAuth(PAY), (req, res) => {
  const staff = all(`SELECT u.id, u.name, u.role, u.employee_id, d.name department, ca.annual_ctc current_ctc, ca.effective_from, ct.name template
    FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id
    LEFT JOIN ctc_assignments ca ON ca.id=(SELECT MAX(id) FROM ctc_assignments WHERE employee_id=u.id AND status='Active') LEFT JOIN ctc_templates ct ON ct.id=ca.template_id
    WHERE u.status='Active' AND u.role NOT IN ('Parent','Student','Visitor') ORDER BY (ca.id IS NOT NULL), u.name`);
  const templates = all("SELECT id, name, grade_band, annual_ctc, structure_json FROM ctc_templates WHERE COALESCE(status,'Active') IN ('Active','active') ORDER BY annual_ctc")
    .map(t => { let st = {}; try { st = JSON.parse(t.structure_json || "{}"); } catch {} return { ...t, structure: st }; });
  res.json(ok({ staff, templates, can_approve: APPROVERS.includes(req.user.role) }));
});
r.post("/api/staff/salary/assign", requireAuth(HR), (req, res) => {
  const b = req.body || {}; const uid = int(b.employee_id);
  const u = get("SELECT id, name FROM users WHERE id=? AND status='Active'", [uid]);
  if (!u) return res.status(400).json(fail("Choose a staff member."));
  const annual = m2(b.annual_ctc);
  if (!(annual >= 12000)) return res.status(400).json(fail("Enter the annual CTC (at least 12,000)."));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.effective_from || ""))) return res.status(400).json(fail("Pick the date this salary starts."));
  const tpl = b.template_id ? int(b.template_id) : null;
  if (tpl && !get("SELECT id FROM ctc_templates WHERE id=?", [tpl])) return res.status(400).json(fail("Template not found."));
  const sp = b.split || {}; const basic = Number(sp.BASIC), hra = Number(sp.HRA || 0), da = Number(sp.DA || 0);
  if (!(basic >= 0.3 && basic <= 0.7)) return res.status(400).json(fail("Basic should be 30–70% of the monthly CTC."));
  if (basic + hra + da > 1) return res.status(400).json(fail("Basic + HRA + DA cannot exceed 100% of the CTC."));
  const structure = JSON.stringify({ BASIC: basic, HRA: hra, DA: da, SPL: m2(1 - basic - hra - da), PF: b.pf === false ? 0 : 1800, PT: 200 });
  const cur = get("SELECT * FROM ctc_assignments WHERE employee_id=? AND status='Active' ORDER BY id DESC", [uid]);
  const note = String(b.note || "").trim() || (cur ? "" : "First salary assignment");
  if (cur) {
    if (note.length < 4) return res.status(400).json(fail(`${u.name} already has a CTC — give a reason for the revision (increment, promotion …).`));
    const approve = APPROVERS.includes(req.user.role);
    db.transaction(() => {
      run("INSERT INTO salary_revisions (employee_id, old_ctc, new_ctc, effective_from, status, note, requested_by, created_at, decided_by, decided_at) VALUES (?,?,?,?,?,?,?,datetime('now'),?,?)",
        [uid, cur.annual_ctc, annual, b.effective_from, approve ? "Approved" : "Pending", note, req.user.name, approve ? req.user.name : null, approve ? new Date().toISOString() : null]);
      if (approve) {
        run("UPDATE ctc_assignments SET status='Superseded' WHERE id=?", [cur.id]);
        run("INSERT INTO ctc_assignments (employee_id, template_id, annual_ctc, effective_from, status, revised_by, revision_note, structure_json) VALUES (?,?,?,?, 'Active', ?, ?, ?)", [uid, tpl ?? cur.template_id, annual, b.effective_from, req.user.name, note, structure]);
      }
    })();
    audit(req.user, approve ? "SALARY_REVISED" : "SALARY_REVISION_PROPOSED", "user", uid, { from: cur.annual_ctc, to: annual });
    return res.json(ok({ status: approve ? "Approved" : "Pending", message: approve ? `${u.name}'s CTC revised to ${annual.toLocaleString("en-IN")} from ${b.effective_from}.` : `Revision for ${u.name} sent to the Principal / School Admin for approval.` }));
  }
  run("INSERT INTO ctc_assignments (employee_id, template_id, annual_ctc, effective_from, status, revised_by, revision_note, structure_json) VALUES (?,?,?,?, 'Active', ?, ?, ?)", [uid, tpl, annual, b.effective_from, req.user.name, note, structure]);
  audit(req.user, "CTC_ASSIGNED", "user", uid, { annual_ctc: annual, template_id: tpl, effective_from: b.effective_from });
  res.json(ok({ status: "Active", message: `CTC of ₹${annual.toLocaleString("en-IN")} a year assigned to ${u.name} from ${b.effective_from}. The next payroll run includes them.` }));
});
r.post("/api/staff/salary-revisions/:rid(\\d+)/decision", requireAuth(APPROVERS), (req, res) => {
  const rv = get("SELECT * FROM salary_revisions WHERE id=?", [req.params.rid]);
  if (!rv) return res.status(404).json(fail("Revision not found", 404));
  if (rv.status !== "Pending") return res.status(409).json(fail(`Already ${rv.status}`, 409));
  const approve = req.body?.decision === "approve";
  db.transaction(() => {
    run("UPDATE salary_revisions SET status=?, decided_by=?, decided_at=datetime('now') WHERE id=?", [approve ? "Approved" : "Rejected", req.user.name, rv.id]);
    if (approve) {
      const cur = get("SELECT * FROM ctc_assignments WHERE employee_id=? AND status='Active' ORDER BY id DESC", [rv.employee_id]);
      if (cur) run("UPDATE ctc_assignments SET status='Superseded' WHERE id=?", [cur.id]);
      run("INSERT INTO ctc_assignments (employee_id, template_id, annual_ctc, effective_from, status, revised_by, revision_note) VALUES (?,?,?,?, 'Active', ?, ?)", [rv.employee_id, cur?.template_id || null, rv.new_ctc, rv.effective_from, req.user.name, rv.note]);
    }
  })();
  audit(req.user, approve ? "SALARY_REVISION_APPROVED" : "SALARY_REVISION_REJECTED", "salary_revision", rv.id, {});
  res.json(ok({ status: approve ? "Approved" : "Rejected" }));
});

r.post("/api/staff/:id(\\d+)/loans", requireAuth(PAY), (req, res) => {
  const uid = int(req.params.id);
  if (!get("SELECT 1 FROM users WHERE id=?", [uid])) return res.status(404).json(fail("Staff member not found", 404));
  const b = req.body || {};
  const principal = m2(b.principal), emi = m2(b.emi);
  if (!String(b.kind || "").trim()) return res.status(400).json(fail("Say what it is (salary advance, festival advance, loan …)"));
  if (!(principal > 0) || !(emi > 0)) return res.status(400).json(fail("Enter the amount and the monthly recovery"));
  if (emi > principal) return res.status(400).json(fail("Monthly recovery cannot be more than the amount"));
  const id = run("INSERT INTO staff_loans (employee_id, kind, principal, outstanding, emi, status, created_at, note, start_period) VALUES (?,?,?,?,?, 'Active', datetime('now'), ?, ?)",
    [uid, String(b.kind).trim(), principal, principal, emi, b.note || null, b.start_period || today().slice(0, 7)]).lastInsertRowid;
  audit(req.user, "STAFF_LOAN_CREATED", "user", uid, { principal, emi });
  res.json(ok({ id, months: Math.ceil(principal / emi) }));
});
r.put("/api/staff/loans/:lid(\\d+)", requireAuth(PAY), (req, res) => {
  const l = get("SELECT * FROM staff_loans WHERE id=?", [req.params.lid]);
  if (!l) return res.status(404).json(fail("Loan not found", 404));
  const b = req.body || {};
  const sets = [], ps = [];
  if (b.emi !== undefined) { if (!(Number(b.emi) > 0)) return res.status(400).json(fail("Monthly recovery must be more than zero")); sets.push("emi=?"); ps.push(m2(b.emi)); }
  if (b.status !== undefined) { if (!["Active", "Paused", "Closed"].includes(b.status)) return res.status(400).json(fail("Status is Active, Paused or Closed")); sets.push("status=?"); ps.push(b.status); }
  if (b.repay !== undefined) { const amt = m2(b.repay); if (!(amt > 0) || amt > l.outstanding) return res.status(400).json(fail(`Repayment must be between ₹1 and ₹${l.outstanding}`)); sets.push("outstanding=?"); ps.push(m2(l.outstanding - amt)); if (amt >= l.outstanding) { sets.push("status=?"); ps.push("Closed"); } }
  if (!sets.length) return res.status(400).json(fail("Nothing to change"));
  run(`UPDATE staff_loans SET ${sets.join(", ")} WHERE id=?`, [...ps, l.id]);
  audit(req.user, "STAFF_LOAN_UPDATED", "staff_loan", l.id, b);
  res.json(ok({ loan: get("SELECT * FROM staff_loans WHERE id=?", [l.id]) }));
});

r.post("/api/staff/:id(\\d+)/pay-adjustments", requireAuth(PAY), (req, res) => {
  const uid = int(req.params.id);
  if (!get("SELECT 1 FROM users WHERE id=?", [uid])) return res.status(404).json(fail("Staff member not found", 404));
  const b = req.body || {};
  if (!["earning", "deduction"].includes(b.kind)) return res.status(400).json(fail("Is it an earning (bonus, arrears) or a deduction?"));
  if (!/^\d{4}-\d{2}$/.test(String(b.period || ""))) return res.status(400).json(fail("Pick the payroll month (YYYY-MM)"));
  const amount = m2(b.amount);
  if (!(amount > 0)) return res.status(400).json(fail("Enter an amount"));
  if (!String(b.label || "").trim()) return res.status(400).json(fail("Name the item (e.g. Diwali bonus, Arrears Apr–Jun)"));
  const runRow = get("SELECT status FROM payroll_runs WHERE period=?", [b.period]);
  if (runRow && ["Approved", "Bank Released", "Locked"].includes(runRow.status)) return res.status(409).json(fail(`The ${b.period} payroll is already ${runRow.status.toLowerCase()} — use the next month`, 409));
  const id = run("INSERT INTO payroll_adjustments (employee_id, period, kind, label, amount, reason, created_by) VALUES (?,?,?,?,?,?,?)", [uid, b.period, b.kind, String(b.label).trim(), amount, b.reason || null, req.user.name]).lastInsertRowid;
  audit(req.user, "PAY_ADJUSTMENT", "user", uid, { period: b.period, kind: b.kind, amount });
  res.json(ok({ id, note: runRow ? `Recompute the ${b.period} draft run to include it.` : `It will be included when the ${b.period} run is computed.` }));
});
r.delete("/api/staff/pay-adjustments/:aid(\\d+)", requireAuth(PAY), (req, res) => {
  const a = get("SELECT * FROM payroll_adjustments WHERE id=?", [req.params.aid]);
  if (!a) return res.status(404).json(fail("Not found", 404));
  const runRow = get("SELECT status FROM payroll_runs WHERE period=?", [a.period]);
  if (runRow && ["Approved", "Bank Released", "Locked"].includes(runRow.status)) return res.status(409).json(fail("That payroll is already approved", 409));
  run("UPDATE payroll_adjustments SET status='Removed' WHERE id=?", [a.id]);
  res.json(ok({ removed: true }));
});

/* ================= PAYROLL DESK ================= */
r.get("/api/payroll/desk", requireAuth(PAY), (req, res) => {
  const runs = all("SELECT * FROM payroll_runs ORDER BY period DESC");
  const runId = req.query.run_id ? int(req.query.run_id) : runs[0]?.id;
  const pr = runs.find(x => x.id === runId) || null;
  let slips = pr ? all(`SELECT ps.*, u.name, u.employee_id code, u.role, d.name department FROM payslips ps JOIN users u ON u.id=ps.employee_id
      LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id WHERE ps.run_id=? ORDER BY u.name`, [pr.id]) : [];
  const q = String(req.query.q || "").trim().toLowerCase();
  const dept = String(req.query.department || "");
  const departments = [...new Set(slips.map(s => s.department || "—"))].sort();
  const parse = (s) => { try { return JSON.parse(s.components_json || "{}"); } catch { return {}; } };
  // statutory summary for the run (from stored components)
  const stat = { PF: 0, ESI: 0, PT: 0, TDS: 0, LOP: 0, LOAN: 0, ADJ: 0, employer_pf: 0 };
  const flags = [];
  for (const s of slips) {
    const c = parse(s);
    for (const d of c.deductions || []) if (stat[d.code] != null) stat[d.code] = m2(stat[d.code] + d.amount);
    stat.employer_pf = m2(stat.employer_pf + (c.employer_pf || 0));
    for (const f of c.flags || []) flags.push({ name: s.name, flag: f, payslip_id: s.id });
  }
  const byDept = {};
  for (const s of slips) { const k = s.department || "—"; byDept[k] = byDept[k] || { department: k, staff: 0, gross: 0, net: 0 }; byDept[k].staff++; byDept[k].gross = m2(byDept[k].gross + s.gross); byDept[k].net = m2(byDept[k].net + s.net); }
  if (q) slips = slips.filter(s => `${s.name} ${s.code || ""}`.toLowerCase().includes(q));
  if (dept) slips = slips.filter(s => (s.department || "—") === dept);
  const page = Math.max(1, int(req.query.page, 1)), per = 25;
  const prevRun = pr ? runs.find(x => x.period < pr.period) : null;
  res.json(ok({
    runs: runs.map(x => ({ id: x.id, period: x.period, status: x.status, net: x.net, employees: x.employees })),
    run: pr, prev: prevRun ? { period: prevRun.period, net: prevRun.net, gross: prevRun.gross } : null,
    statutory: stat, departments, by_department: Object.values(byDept).sort((a, b) => b.net - a.net), flags: flags.slice(0, 50), flag_count: flags.length,
    total: slips.length, page, pages: Math.max(1, Math.ceil(slips.length / per)),
    payslips: slips.slice((page - 1) * per, page * per).map(s => { const c = parse(s); return { id: s.id, employee_id: s.employee_id, name: s.name, code: s.code, role: s.role, department: s.department, days_paid: s.days_paid, lop_days: s.lop_days, gross: s.gross, deductions: s.deductions, net: s.net, sent: s.sent, flags: c.flags || [], reimb: c.reimbursement_total || 0 }; }),
    adjustments: pr ? all(`SELECT a.*, u.name FROM payroll_adjustments a JOIN users u ON u.id=a.employee_id WHERE a.period=? AND a.status='Active' ORDER BY a.id DESC`, [pr.period]) : [],
    pending_revisions: all(`SELECT sr.*, u.name FROM salary_revisions sr JOIN users u ON u.id=sr.employee_id WHERE sr.status='Pending' ORDER BY sr.id DESC`),
    loans: all(`SELECT l.*, u.name FROM staff_loans l JOIN users u ON u.id=l.employee_id WHERE l.status IN ('Active','Paused') ORDER BY l.outstanding DESC LIMIT 100`),
    loan_totals: get("SELECT COUNT(*) n, COALESCE(SUM(outstanding),0) outstanding, COALESCE(SUM(emi),0) emi FROM staff_loans WHERE status='Active'"),
    no_ctc: get(`SELECT COUNT(*) c FROM users u WHERE u.status='Active' AND u.role NOT IN ('Parent','Student') AND NOT EXISTS (SELECT 1 FROM ctc_assignments ca WHERE ca.employee_id=u.id AND ca.status='Active')`).c,
    no_bank: get(`SELECT COUNT(*) c FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id WHERE u.status='Active' AND u.role NOT IN ('Parent','Student') AND COALESCE(p.bank_account,'')=''`).c,
  }));
});

export default r;
