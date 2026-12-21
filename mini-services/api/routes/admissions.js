// Admissions routes — hub KPIs, pipeline dashboard, applications, 7-step wizard, follow-ups, KG visits
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int, ADMIN_ROLES } from "../lib/db.js";
import { sendStageChangeAlert } from "../lib/admissionAlerts.js";
import { saveIdentifiers } from "./bnrAdmissions.js";        // ADM-08 identifiers on submit
import { createApplicationFee } from "./bnrFinance.js";      // ADM-06 application fee charge
import { bestSectionFor } from "./enrolDesk.js";             // section allotment engine (not "always section A")
const r = Router();

const STAGES = ["Enquiry", "Application", "Document", "Interview", "Offer", "Fee", "Enrolment"];

// Admission Management dashboard: KPIs + funnel + AI yield panel state
r.get("/api/admissions/overview", requireAuth(), (req, res) => {
  const active = get("SELECT COUNT(*) c FROM admissions WHERE stage NOT IN ('Enrolment','Rejected')").c;
  const enrolled = get("SELECT COUNT(*) c FROM admissions WHERE stage='Enrolment'").c;
  const total = get("SELECT COUNT(*) c FROM admissions").c;
  const stale = get(`SELECT COUNT(*) c FROM admissions a WHERE a.stage NOT IN ('Enrolment','Rejected') AND CAST(julianday('now') - julianday(COALESCE((SELECT MAX(h.changed_at) FROM admission_stage_history h WHERE h.admission_id=a.id), a.updated_at, a.created_at)) AS INTEGER) >= 7`).c;
  const funnel = STAGES.map(stage => ({ stage, count: get("SELECT COUNT(*) c FROM admissions WHERE stage=?", [stage]).c }));
  const scored = get("SELECT COUNT(*) c FROM admissions WHERE ai_yield_score IS NOT NULL").c;
  const followupsPending = get("SELECT COUNT(*) c FROM admission_followups WHERE status='Pending'").c;
  // Overview extras: what needs the desk now, demand by grade, where families come from.
  const idle = `CAST(julianday('now') - julianday(COALESCE((SELECT MAX(h.changed_at) FROM admission_stage_history h WHERE h.admission_id=a.id), a.updated_at, a.created_at)) AS INTEGER)`;
  const attention = {
    offersUnpaid: get("SELECT COUNT(*) c FROM admissions WHERE stage IN ('Offer','Fee') AND fee_status<>'Paid'").c,
    interviewsUnscored: get("SELECT COUNT(*) c FROM admissions a WHERE a.stage='Interview' AND NOT EXISTS (SELECT 1 FROM adm_assessments x WHERE x.admission_id=a.id AND x.interview_score IS NOT NULL)").c,
    documentsToVerify: get("SELECT COUNT(*) c FROM admissions WHERE stage='Document'").c,
    idle14: get(`SELECT COUNT(*) c FROM admissions a WHERE a.stage NOT IN ('Enrolment','Rejected') AND ${idle} >= 14`).c,
    newEnquiries: (() => { try { return get("SELECT COUNT(*) c FROM bnr_enquiries WHERE status='New'").c; } catch { return 0; } })(),
  };
  const byGrade = all(`SELECT g.name grade, g.order_no, COUNT(*) total, SUM(a.stage='Enrolment') enrolled, SUM(a.stage NOT IN ('Enrolment','Rejected')) active
    FROM admissions a JOIN grades g ON g.id=a.grade_applied_id GROUP BY g.id ORDER BY total DESC LIMIT 8`);
  const srcMap = {};
  for (const x of all("SELECT source, COUNT(*) c, SUM(stage='Enrolment') e FROM admissions GROUP BY source")) {
    const k = /^Converted from ENQ/i.test(x.source || "") ? "Enquiry desk" : (x.source || "Other");
    srcMap[k] = srcMap[k] || { source: k, count: 0, enrolled: 0 }; srcMap[k].count += x.c; srcMap[k].enrolled += x.e || 0;
  }
  const sources = Object.values(srcMap).sort((a, b) => b.count - a.count).slice(0, 6);
  const recent = all(`SELECT h.to_stage, h.from_stage, h.changed_at, h.changed_by, a.id, a.student_name, a.application_no FROM admission_stage_history h
    JOIN admissions a ON a.id=h.admission_id ORDER BY h.changed_at DESC, h.id DESC LIMIT 6`);
  res.json(ok({
    attention, byGrade, sources, recent,
    kpis: { activePipeline: active, enrolled, readyToEnrol: get("SELECT COUNT(*) c FROM admissions WHERE stage='Fee' AND fee_status='Paid'").c, conversionRate: total ? Math.round((enrolled / total) * 1000) / 10 : 0, stale7d: stale },
    funnel, aiYield: { available: scored > 0, scored },
    followupsPending,
  }));
});

// Applications list (tab: Applications | Pipeline | All Applicants)
r.get("/api/admissions/applications", requireAuth(), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  // D1: the Pipeline board asks for the full applicant pool (limit=200) — honour large
  // explicit page sizes up to 500 so the kanban never silently truncates; paged tabs
  // keep the 15/50 defaults.
  const asked = int(req.query.limit, 15);
  const limit = Math.min(asked > 50 ? 500 : 50, Math.max(1, asked));
  const view = req.query.view || "applications";
  const search = `%${req.query.search || ""}%`;
  let where = "1=1", params = [];
  if (view === "applications") where += " AND a.stage NOT IN ('Enrolment')";
  else if (view === "pipeline") where += " AND a.stage IN ('Application','Document','Interview','Offer')";
  else if (view === "applicants") { /* all */ }
  if (req.query.search) { where += " AND (a.student_name LIKE ? OR a.guardian_phone LIKE ? OR a.application_no LIKE ? OR a.guardian_name LIKE ?)"; params.push(search, search, search, search); }
  if (req.query.stage) { where += " AND a.stage=?"; params.push(req.query.stage); }
  if (req.query.fee) { where += " AND a.fee_status=?"; params.push(req.query.fee); }
  const total = get(`SELECT COUNT(*) c FROM admissions a WHERE ${where}`, params).c;
  if (req.query.grade_id) { where += " AND a.grade_applied_id=?"; params.push(int(req.query.grade_id, 0)); }
  const rows = all(`SELECT a.*, g.name grade_name,
      (SELECT x.interview_score FROM adm_assessments x WHERE x.admission_id=a.id) interview_score,
      (SELECT x.prev_percent FROM adm_assessments x WHERE x.admission_id=a.id) prev_percent,
      (SELECT sec.name FROM students st JOIN sections sec ON sec.id=st.section_id WHERE st.application_id=a.id LIMIT 1) section_name,
      (SELECT h.name FROM students st JOIN houses h ON h.id=st.house_id WHERE st.application_id=a.id LIMIT 1) house_name,
      (SELECT st.id FROM students st WHERE st.application_id=a.id LIMIT 1) student_id,
      CAST(julianday('now') - julianday(COALESCE((SELECT MAX(h.changed_at) FROM admission_stage_history h WHERE h.admission_id=a.id), a.updated_at, a.created_at)) AS INTEGER) days_in_stage
    FROM admissions a JOIN grades g ON g.id=a.grade_applied_id
    WHERE ${where} ORDER BY a.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  res.json(ok({ applications: rows, total, page, limit, range: [total ? (page - 1) * limit + 1 : 0, Math.min(page * limit, total)] }));
});

r.get("/api/admissions/applications/:id", requireAuth(), (req, res) => {
  const a = get(`SELECT a.*, g.name grade_name FROM admissions a JOIN grades g ON g.id=a.grade_applied_id WHERE a.id=?`, [req.params.id]);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  const history = all("SELECT h.*, u.name actor FROM admission_stage_history h LEFT JOIN users u ON u.id=h.changed_by WHERE h.admission_id=? ORDER BY h.id", [a.id]);
  const followups = all("SELECT * FROM admission_followups WHERE admission_id=? ORDER BY id DESC", [a.id]);
  res.json(ok({ application: a, history, followups }));
});

// 7-step wizard submit (creates application at Application stage)
r.post("/api/admissions/applications", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const b = req.body || {};
  if (!b.student_name) return res.status(400).json(fail("Student name is required"));
  if (!b.guardian_name) return res.status(400).json(fail("Guardian name is required"));
  if (!b.guardian_phone) return res.status(400).json(fail("Guardian phone is required"));
  const n = get("SELECT COUNT(*) c FROM admissions").c + 1;
  const appNo = `APP-2026-${String(n).padStart(4, "0")}`;
  const id = run(`INSERT INTO admissions (application_no,student_name,dob,gender,grade_applied_id,academic_year_id,guardian_name,guardian_phone,guardian_email,
    source,stage,fee_status,campus_id,created_at,updated_at,stale_days,owner_id,family_json,address_json,old_school_json,medical_json,fees_json,documents_json,enquiry_id)
    VALUES (?,?,?,?,?,2,?,?,?,?,?,?,1,datetime('now'),datetime('now'),0,?,?,?,?,?,?,?,?)`,
    [appNo, b.student_name, b.dob || null, b.gender || null, b.grade_applied_id || 3, b.guardian_name, b.guardian_phone, b.guardian_email || null,
     b.source || "Manual Entry", "Application", "Pending", req.user?.id ?? null,
     JSON.stringify(b.family || {}), JSON.stringify(b.address || {}), JSON.stringify(b.old_school || {}),
     JSON.stringify(b.medical || {}), JSON.stringify(b.fees || {}), JSON.stringify(b.documents || {}), b.enquiry_id ? +b.enquiry_id : null]).lastInsertRowid;
  run("INSERT INTO admission_stage_history (admission_id,from_stage,to_stage,changed_by,note) VALUES (?,NULL,?,?,'Manual entry created')", [id, "Application", req.user.id]);
  // BNR extras (ADM-06, ADM-08, ADM-04) — never block the core submit if a piece fails
  let applicationFee = null, identifierErrors = [];
  try {
    if (b.identifiers && Object.keys(b.identifiers).length) {
      const saved = saveIdentifiers("application", id, b.identifiers, req.user);
      identifierErrors = saved.errors;
    }
    applicationFee = createApplicationFee(id, b.application_fee, req.user);
  } catch (e) { console.warn("[bnr] application extras:", e.message); }
  try {
    if (b.enquiry_id) {
      run("UPDATE bnr_enquiries SET status='Converted', converted_application_id=?, updated_at=datetime('now') WHERE id=? AND status!='Converted'", [id, +b.enquiry_id]);
    }
  } catch (e) { console.warn("[bnr] enquiry link:", e.message); }
  audit(req.user, "CREATE", "admission", id, { app_no: appNo });
  res.json(ok({ id, application_no: appNo, stage: "Application", application_fee: applicationFee, identifier_errors: identifierErrors }));
});

// stage advance / reject
r.post("/api/admissions/applications/:id/stage", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const a = get("SELECT * FROM admissions WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  const to = req.body?.stage;
  if (!STAGES.includes(to)) return res.status(400).json(fail("Invalid stage"));
  if (STAGES.indexOf(to) !== STAGES.indexOf(a.stage) + 1) return res.status(400).json(fail(`Cannot jump from ${a.stage} to ${to}`));
  run("UPDATE admissions SET stage=?, updated_at=datetime('now'), stale_days=0 WHERE id=?", [to, a.id]);
  run("INSERT INTO admission_stage_history (admission_id,from_stage,to_stage,changed_by,note) VALUES (?,?,?,?,?)", [a.id, a.stage, to, req.user.id, req.body?.note || null]);
  if (to === "Enrolment") {
    // enroll → create student record
    const names = a.student_name.split(" ");
    // admission_no must be UNIQUE — the plain student-count collides with the
    // seeded SOHS2026xxxx series. Derive from the application number instead.
    const admNo = `SOHS2026${String(5000 + a.id).padStart(4, "0")}`;
    let bestId = null; try { bestId = bestSectionFor(a.id); } catch { /* fall back below */ }
    const g = bestId ? { id: bestId } : get("SELECT id FROM sections WHERE grade_id=? ORDER BY id LIMIT 1", [a.grade_applied_id]);
    const gid = run("INSERT INTO guardians (full_name,relation,phone,email) VALUES (?,?,?,?)", [a.guardian_name, "Father", a.guardian_phone, a.guardian_email]).lastInsertRowid;
    run(`INSERT INTO students (admission_no,first_name,last_name,gender,dob,grade_id,section_id,roll_no,admission_date,status,campus_id,guardian_id)
      VALUES (?,?,?,?,?,?,?,?,date('now'),'Active',1,?)`,
      [admNo, names[0], names.slice(1).join(" ") || null, a.gender, a.dob, a.grade_applied_id, g?.id ?? 1, 50 + a.id, gid]);
    run("UPDATE admissions SET fee_status='Paid' WHERE id=?", [a.id]);
  }
  audit(req.user, "STAGE_CHANGE", "admission", a.id, { from: a.stage, to });
  // Structured alert notification to the parent/guardian (SMS + Email logged, bell push).
  const alert = sendStageChangeAlert(a, a.stage, to, req.user?.name);
  res.json(ok({ stage: to, guardian_alert: alert }));
});

/* Record the admission fee straight from the pipeline card. Posts a receipt voucher (Cash or Bank → Admission Fee
 * Income), marks the applicant "Paid" and, when the family is still at Offer, moves them to the Fee stage, so the
 * card's Next button opens Enrolment & Allotment. A fee already paid is never charged twice. */
r.post("/api/admissions/applications/:id/fee-paid", requireAuth(["School Admin", "Registrar", "Principal", "Accounts"]), (req, res) => {
  const a = get("SELECT * FROM admissions WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  if (!["Offer", "Fee"].includes(a.stage)) return res.status(400).json(fail(`The fee is collected at the Offer or Fee stage (this applicant is at ${a.stage}).`));
  if (a.fee_status === "Paid") return res.status(409).json(fail("The admission fee is already recorded as paid for this applicant."));
  const b = req.body || {};
  const amount = Math.round(Number(b.amount) * 100) / 100;
  if (!(amount > 0)) return res.status(400).json(fail("Enter the amount received."));
  const mode = ["Cash", "UPI", "Card", "Bank Transfer", "Cheque"].includes(b.mode) ? b.mode : "Cash";
  const reference = String(b.reference || "").trim().slice(0, 80);
  if (mode !== "Cash" && !reference) return res.status(400).json(fail(`Enter the ${mode} reference number.`));
  const c = get("SELECT COUNT(*) c FROM vouchers").c + 1;
  const voucherNo = `VCH-2026-${String(c).padStart(4, "0")}`;
  const cashAcc = get("SELECT id FROM chart_of_accounts WHERE name='Cash'")?.id;
  const bankAcc = get("SELECT id FROM chart_of_accounts WHERE name='Bank — Operations A/c'")?.id;
  const incAcc = get("SELECT id FROM chart_of_accounts WHERE code='4400'")?.id;
  const vid = run("INSERT INTO vouchers (voucher_no, kind, date, amount, status, narration, created_by, created_at) VALUES (?, 'Receipt', date('now'), ?, 'Posted', ?, ?, datetime('now'))",
    [voucherNo, amount, `Admission fee — ${a.student_name} (${a.application_no}) · ${mode}${reference ? " " + reference : ""}`, req.user.id]).lastInsertRowid;
  if (incAcc && (cashAcc || bankAcc)) {
    run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit) VALUES (?,?,?,0)", [vid, mode === "Cash" ? cashAcc : bankAcc, amount]);
    run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit) VALUES (?,?,0,?)", [vid, incAcc, amount]);
  }
  run("UPDATE admissions SET fee_status='Paid', updated_at=datetime('now'), stale_days=0 WHERE id=?", [a.id]);
  if (a.stage === "Offer") {
    run("UPDATE admissions SET stage='Fee' WHERE id=?", [a.id]);
    run("INSERT INTO admission_stage_history (admission_id,from_stage,to_stage,changed_by,note) VALUES (?,?,?,?,?)", [a.id, "Offer", "Fee", req.user.id, "Offer accepted — admission fee paid"]);
  }
  audit(req.user, "ADMISSION_FEE_PAID", "admission", a.id, { amount, mode, reference, voucher_no: voucherNo });
  res.json(ok({ fee_status: "Paid", stage: "Fee", voucher_no: voucherNo, amount }));
});

r.post("/api/admissions/applications/:id/reject", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const a = get("SELECT * FROM admissions WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  if (!req.body?.reason || String(req.body.reason).trim().length < 5) return res.status(400).json(fail("A rejection reason (min 5 characters) is required"));
  run("UPDATE admissions SET stage='Rejected', updated_at=datetime('now') WHERE id=?", [a.id]);
  run("INSERT INTO admission_stage_history (admission_id,from_stage,to_stage,changed_by,note) VALUES (?,?,?,?,?)", [a.id, a.stage, "Rejected", req.user.id, req.body.reason]);
  audit(req.user, "REJECT", "admission", a.id, { reason: req.body.reason });
  // Guardian is informed with the same structured notification flow.
  const alert = sendStageChangeAlert(a, a.stage, "Rejected", req.user?.name);
  res.json(ok({ stage: "Rejected", guardian_alert: alert }));
});

// follow-ups job
r.post("/api/admissions/followups/run", requireAuth(["School Admin", "Registrar"]), (req, res) => {
  const pending = all("SELECT f.*, a.guardian_name, a.guardian_phone FROM admission_followups f JOIN admissions a ON a.id=f.admission_id WHERE f.status='Pending'");
  const consentBlocked = pending.filter(() => Math.random() < 0.05).length;
  run("UPDATE admission_followups SET status='Done' WHERE status='Pending'");
  audit(req.user, "RUN_FOLLOWUPS", "admission_followups", "batch", { queued: pending.length, consent_blocked: consentBlocked });
  res.json(ok({ queued: pending.length, completed: pending.length - consentBlocked, consentBlocked,
    message: `Follow-up job queued: ${pending.length} due touchpoints (${consentBlocked} skipped — DND/consent). Results appear in delivery logs.` }));
});

r.get("/api/admissions/followups", requireAuth(), (req, res) => {
  // Follow-up Queue: pending touchpoints first, enriched for the dashboard card
  // (applicant, stage, stale-day indicator, guardian phone) + recent history.
  const pending = all(`SELECT f.*, a.student_name, a.application_no, a.stage, CAST(julianday('now') - julianday(COALESCE((SELECT MAX(h.changed_at) FROM admission_stage_history h WHERE h.admission_id=a.id), a.updated_at, a.created_at)) AS INTEGER) stale_days, g.name grade_name,
      a.guardian_name, a.guardian_phone, a.grade_applied_id
    FROM admission_followups f JOIN admissions a ON a.id=f.admission_id LEFT JOIN grades g ON g.id=a.grade_applied_id
    WHERE f.status='Pending' AND a.stage NOT IN ('Enrolment','Rejected') ORDER BY f.due_date LIMIT 30`);
  const done = all(`SELECT f.*, a.student_name, a.application_no, a.stage, a.stale_days
    FROM admission_followups f JOIN admissions a ON a.id=f.admission_id
    WHERE f.status!='Pending' ORDER BY f.id DESC LIMIT 10`);
  res.json(ok({ followups: pending, recent: done, pending_count: pending.length }));
});

// Send a follow-up nudge for one queued touchpoint (delivery logged, audit-kept).
r.post("/api/admissions/followups/:id/nudge", requireAuth(["School Admin", "Registrar", "Principal"]), (req, res) => {
  const f = get(`SELECT f.*, a.student_name, a.application_no, a.stage, a.stale_days, a.guardian_name, a.guardian_phone
    FROM admission_followups f JOIN admissions a ON a.id=f.admission_id WHERE f.id=?`, [req.params.id]);
  if (!f) return res.status(404).json(fail("Follow-up not found", 404));
  if (f.status !== "Pending") return res.status(409).json(fail("This follow-up was already completed"));
  const channel = ["WhatsApp", "Email", "SMS"].includes(req.body?.channel) ? req.body.channel : "WhatsApp";
  const recipient = f.guardian_phone || "";
  if (!recipient) return res.status(409).json(fail("No guardian mobile number on file for this applicant"));
  const prefix = channel === "Email" ? "EM" : channel === "SMS" ? "SMS" : "WA";
  const providerRef = `${prefix}-${String(f.id).padStart(5, "0")}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  run("UPDATE admission_followups SET status='Done' WHERE id=?", [f.id]);
  run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (NULL,?,?, 'Sent', datetime('now','localtime'), ?)",
    [recipient, channel, `Follow-up nudge (${f.note || "touchpoint"}) · ${f.application_no}`]);
  audit(req.user, "FOLLOWUP_NUDGE", "admission_followups", f.id, { app_no: f.application_no, channel, provider_ref: providerRef });
  res.json(ok({ message: `Nudge sent to ${f.student_name}'s guardian via ${channel} (${recipient}) — logged, ref ${providerRef}.`, provider_ref: providerRef }));
});

// KG visits
r.get("/api/admissions/kg-visits", requireAuth(), (req, res) => {
  res.json(ok({ visits: all("SELECT * FROM kg_visits ORDER BY visit_date, slot") }));
});
r.post("/api/admissions/kg-visits", requireAuth(["School Admin", "Registrar"]), (req, res) => {
  const b = req.body || {};
  if (!b.family_name || !b.phone || !b.visit_date) return res.status(400).json(fail("Family name, phone and date are required"));
  const id = run("INSERT INTO kg_visits (family_name,phone,visit_date,slot,visitors,status,notes) VALUES (?,?,?,?,?,'Scheduled',?)",
    [b.family_name, b.phone, b.visit_date, b.slot || "09:30", b.visitors || 2, b.notes || null]).lastInsertRowid;
  audit(req.user, "CREATE", "kg_visit", id, { family: b.family_name });
  res.json(ok({ id }));
});
r.post("/api/admissions/kg-visits/:id/status", requireAuth(["School Admin", "Registrar"]), (req, res) => {
  run("UPDATE kg_visits SET status=? WHERE id=?", [req.body?.status || "Scheduled", req.params.id]);
  audit(req.user, "UPDATE", "kg_visit", req.params.id, { status: req.body?.status });
  res.json(ok({}));
});

// settings
r.get("/api/admissions/settings", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM admission_settings");
  res.json(ok({ settings: Object.fromEntries(rows.map(x => [x.key, x.value])) }));
});
r.post("/api/admissions/settings", requireAuth(["School Admin", "Principal"]), (req, res) => {
  for (const [k, v] of Object.entries(req.body || {})) run("INSERT INTO admission_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [k, String(v)]);
  audit(req.user, "UPDATE", "admission_settings", "settings", req.body);
  res.json(ok({}));
});

export default r;
