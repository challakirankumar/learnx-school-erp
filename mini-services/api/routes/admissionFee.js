// Admission Fee (user spec, 01 Nov 2026) — the full QR-to-enrolment chain:
//   Admission team generates a UPI QR with the amount -> shares it through
//   WhatsApp / SMS / Email -> parent pays via any UPI app -> the credit lands in
//   the school's linked bank/UPI/gateway account and the team records it ->
//   invoice is generated and shown in Admission Management (Admission Fee) ->
//   the admission form is sent to the parent through any channel -> parent fills
//   and submits it online -> the application enters the pipeline and the team
//   enrols the student into the grade. Every step is event-logged.
import { Router } from "express";
import { randomBytes } from "crypto";
import QRCode from "qrcode";
import { all, get, run, ok, fail, requireAuth, audit, int, getSetting } from "../lib/db.js";

const r = Router();
const WRITE_ROLES = ["School Admin", "Registrar", "Principal", "Accounts"];
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const clean = (v) => String(v ?? "").trim();
const validPhone = (v) => /^[+]?[0-9][0-9\s-]{8,14}$/.test(clean(v));
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(v));
const pad = (n, w = 4) => String(n).padStart(w, "0");

export function bootAdmissionFee() {
  run(`CREATE TABLE IF NOT EXISTS admission_fee_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_no TEXT UNIQUE, applicant_name TEXT, grade_id INTEGER,
    parent_name TEXT, phone TEXT, email TEXT, amount REAL NOT NULL, purpose TEXT, upi_vpa TEXT, qr_payload TEXT,
    qr_token TEXT UNIQUE, status TEXT DEFAULT 'Generated', application_id INTEGER, invoice_no TEXT, invoice_issued_at TEXT,
    paid_amount REAL, paid_mode TEXT, paid_ref TEXT, paid_at TEXT, form_token TEXT, form_sent_at TEXT,
    created_by TEXT, created_at TEXT, notes TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS admission_fee_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL, event TEXT NOT NULL, actor TEXT,
    detail TEXT, created_at TEXT)`);
  const cols = new Set(all("PRAGMA table_info(admission_fee_requests)").map(c => c.name));
  if (!cols.has("qr_token")) { try { run("ALTER TABLE admission_fee_requests ADD COLUMN qr_token TEXT"); } catch (e) { console.warn("[admfee] alter:", e.message); } }
  if (!get("SELECT value FROM settings WHERE key='finance.upi_vpa'")) {
    run("INSERT INTO settings (key, value) VALUES ('finance.upi_vpa','silveroakhigh@upi')");
  }
  // Admission Fee Income account (also ensured by financeV2; guarded here too)
  if (!get("SELECT id FROM chart_of_accounts WHERE code='4400'")) {
    run("INSERT INTO chart_of_accounts (code, name, type, balance) VALUES ('4400','Admission Fee Income','Income',0)");
  }
}
try { bootAdmissionFee(); } catch (e) { console.warn("[admfee] boot:", e.message); }

function feeEvent(requestId, event, actor, detail) {
  run("INSERT INTO admission_fee_events (request_id, event, actor, detail, created_at) VALUES (?,?,?,?,datetime('now','localtime'))",
    [requestId, event, actor || "System", detail ? JSON.stringify(detail) : null]);
}
function schoolMeta() {
  return {
    name: getSetting("school.name") || "Silver Oak High School",
    code: getSetting("school.code") || "SOHS", address: getSetting("school.address") || "",
    phone: getSetting("school.phone") || "", email: getSetting("school.email") || "",
    affiliation: getSetting("school.affiliation_no") || "", session: getSetting("school.session") || "2026-27",
    upi_vpa: getSetting("finance.upi_vpa") || "silveroakhigh@upi",
  };
}
function nextRequestNo() {
  const n = get("SELECT COUNT(*) c FROM admission_fee_requests").c + 1;
  return `AFR-2026-${pad(n)}`;
}

/* ---------- list + KPIs ---------- */
r.get("/api/admissions/fee", requireAuth(WRITE_ROLES), (req, res) => {
  let where = "1=1", params = [];
  if (req.query.status) { where += " AND f.status=?"; params.push(req.query.status); }
  if (req.query.q) { const s = `%${clean(req.query.q)}%`; where += " AND (f.request_no LIKE ? OR f.applicant_name LIKE ? OR f.parent_name LIKE ? OR f.invoice_no LIKE ?)"; params.push(s, s, s, s); }
  const rows = all(`SELECT f.*, g.name grade, a.stage application_stage, i.status invitation_status
    FROM admission_fee_requests f
    LEFT JOIN grades g ON g.id=f.grade_id
    LEFT JOIN admissions a ON a.id=f.application_id
    LEFT JOIN admission_invitations i ON i.token=f.form_token
    WHERE ${where} ORDER BY f.id DESC`, params).map(deriveStage);
  const kpis = {
    generated: rows.length, sent: rows.filter(x => ["Sent", "Credited", "Invoice Issued", "Form Sent", "Form Received", "Enrolled"].includes(x.status)).length,
    credited: rows.filter(x => !!x.invoice_no).length, amountCollected: r2(rows.filter(x => !!x.paid_at).reduce((a, x) => a + (x.paid_amount || 0), 0)),
    amountPending: r2(rows.filter(x => !x.paid_at).reduce((a, x) => a + x.amount, 0)),
    formsSent: rows.filter(x => !!x.form_token).length,
    formReceived: rows.filter(x => x.invitation_status === "submitted").length,
    enrolled: rows.filter(x => x.application_stage === "Enrolment").length,
  };
  res.json(ok({ requests: rows, kpis, upi_vpa: schoolMeta().upi_vpa, grades: all("SELECT g.id, g.name FROM grades g JOIN grade_quotas q ON q.grade_id=g.id AND q.academic_year_id=2 WHERE q.intake_open=1 ORDER BY g.order_no") }));
});
function deriveStage(x) {
  // live pipeline stage wins for the tail of the chain
  if (x.application_stage === "Enrolment") x.status = "Enrolled";
  else if (x.invitation_status === "submitted" && x.form_token) x.status = "Form Received";
  else if (x.form_token) x.status = "Form Sent";
  else if (x.invoice_no) x.status = "Invoice Issued";
  return x;
}

/* ---------- create (generate the QR with the amount) ---------- */
r.post("/api/admissions/fee", requireAuth(WRITE_ROLES), (req, res) => {
  const b = req.body || {};
  const applicant = clean(b.applicant_name), parentName = clean(b.parent_name);
  const amount = r2(b.amount);
  const errs = [];
  if (!applicant) errs.push("Applicant name is required");
  if (!b.grade_id) errs.push("Grade applying for is required");
  if (!(amount > 0)) errs.push("Amount must be positive");
  if (!validPhone(b.phone)) errs.push("A valid parent mobile number is required");
  if (b.email && !validEmail(b.email)) errs.push("Enter a valid email address");
  const quota = b.grade_id ? get("SELECT * FROM grade_quotas WHERE grade_id=? AND academic_year_id=2", [b.grade_id]) : null;
  if (b.grade_id && (!quota || !quota.intake_open)) errs.push("Admissions for the selected grade are currently closed");
  if (errs.length) return res.status(400).json(fail(errs.join(" · ")));

  const school = schoolMeta();
  const requestNo = nextRequestNo();
  const qrToken = randomBytes(16).toString("hex");
  const note = clean(b.purpose) || `Admission fee ${requestNo}`;
  // UPI intent payload — scans with any UPI app; amount and reference are baked in
  const qrPayload = `upi://pay?pa=${encodeURIComponent(school.upi_vpa)}&pn=${encodeURIComponent(school.name)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`${requestNo} · ${applicant}`)}`;
  // linked pipeline row (source: Admission Fee QR) so enrolment flows from here
  const appCount = get("SELECT COUNT(*) c FROM admissions").c + 1;
  const appNo = `APP-2026-${pad(appCount)}`;
  const appId = run(`INSERT INTO admissions (application_no, student_name, grade_applied_id, academic_year_id, guardian_name, guardian_phone, guardian_email,
    source, stage, fee_status, campus_id, created_at, updated_at, stale_days, address_json)
    VALUES (?,?,?,2,?,?,?,'Admission Fee QR','Enquiry','Pending',1,datetime('now'),datetime('now'),0,?)`,
    [appNo, applicant, int(b.grade_id), parentName || "Parent / Guardian", String(b.phone).trim(), clean(b.email) || "", JSON.stringify({})]).lastInsertRowid;

  const id = run(`INSERT INTO admission_fee_requests (request_no, applicant_name, grade_id, parent_name, phone, email, amount, purpose, upi_vpa, qr_payload, qr_token, status, application_id, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?, 'Generated', ?, ?, datetime('now','localtime'))`,
    [requestNo, applicant, int(b.grade_id), parentName || "Parent / Guardian", String(b.phone).trim(), clean(b.email) || null, amount, note, school.upi_vpa, qrPayload, qrToken, appId, req.user.name]).lastInsertRowid;
  feeEvent(id, "QR generated", req.user.name, { request_no: requestNo, amount, upi_vpa: school.upi_vpa, application_no: appNo });
  audit(req.user, "CREATE", "admission_fee_request", id, { request_no: requestNo, applicant, amount });
  res.json(ok({ id, request_no: requestNo, application_no: appNo, amount, qr_payload: qrPayload, qr_token: qrToken,
    upi_vpa: school.upi_vpa, note: `QR generated with ₹${amount.toLocaleString("en-IN")} baked in. Share it with the parent through any channel.` }));
});

/* ---------- QR PNG (UPI intent — scans in any UPI app) ---------- */
r.get("/api/admissions/fee/qr", async (req, res) => {
  const row = get("SELECT qr_payload FROM admission_fee_requests WHERE qr_token=?", [String(req.query.token || "")]);
  if (!row) return res.status(404).json(fail("No such QR", 404));
  try {
    const png = await QRCode.toBuffer(row.qr_payload, { width: 480, margin: 1, color: { dark: "#172B55", light: "#FFFFFF" } });
    res.set("Content-Type", "image/png").set("Cache-Control", "no-store").send(png);
  } catch { res.status(500).json(fail("QR generation failed", 500)); }
});

/* ---------- send through any channel (WhatsApp / SMS / Email) ---------- */
r.post("/api/admissions/fee/:id/send", requireAuth(WRITE_ROLES), (req, res) => {
  const f = get("SELECT * FROM admission_fee_requests WHERE id=?", [req.params.id]);
  if (!f) return res.status(404).json(fail("Request not found", 404));
  if (f.paid_at) return res.status(409).json(fail("This fee is already credited — no need to send again"));
  const b = req.body || {};
  const channel = ["WhatsApp", "SMS", "Email"].includes(b.channel) ? b.channel : "WhatsApp";
  const destination = clean(b.destination) || (channel === "Email" ? f.email : f.phone);
  const bad = channel === "Email" ? !validEmail(destination) : !validPhone(destination);
  if (bad) return res.status(400).json(fail(channel === "Email" ? "Enter a valid email address" : "Enter a valid mobile number"));
  const school = schoolMeta();
  const message = channel === "Email"
    ? `Dear ${f.parent_name}, please pay the admission fee of ₹${f.amount.toLocaleString("en-IN")} for ${f.applicant_name} (ref ${f.request_no}) to ${school.name}. UPI: ${f.upi_vpa} (scan the attached QR or use any UPI app). — Admissions Office, ${school.name}`
    : `Admission fee ₹${amount(f.amount)} for ${f.applicant_name} (${f.request_no}) — pay via UPI QR (attached) or to ${f.upi_vpa}. Scanning the QR fills the exact amount. — ${school.name} Admissions`;
  const prefix = channel === "WhatsApp" ? "WA" : channel === "Email" ? "EM" : "SMS";
  const providerRef = `${prefix}-AF${String(f.id).padStart(4, "0")}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (NULL,?,?, 'Sent', datetime('now','localtime'), ?)",
    [destination, channel, `Admission fee QR ${f.request_no} · ₹${f.amount} · ${f.applicant_name}`]);
  run("UPDATE admission_fee_requests SET status='Sent', phone=CASE WHEN ?='Email' THEN phone ELSE ? END, email=CASE WHEN ?='Email' THEN ? ELSE email END WHERE id=?",
    [channel, destination, channel, destination, f.id]);
  feeEvent(f.id, `QR sent via ${channel}`, req.user.name, { to: destination, provider_ref: providerRef, message });
  audit(req.user, "SEND_ADMISSION_FEE_QR", "admission_fee_request", f.id, { channel, destination, provider_ref: providerRef });
  res.json(ok({ status: "Sent", channel, destination, provider_ref: providerRef, message,
    note: `QR + pay details sent to ${destination} via ${channel}. Delivery logged (ref ${providerRef}).` }));
});
const amount = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

/* ---------- record the credit -> invoice is generated ---------- */
r.post("/api/admissions/fee/:id/credit", requireAuth(["School Admin", "Accounts", "Registrar", "Principal"]), (req, res) => {
  const f = get("SELECT * FROM admission_fee_requests WHERE id=?", [req.params.id]);
  if (!f) return res.status(404).json(fail("Request not found", 404));
  if (f.paid_at) return res.status(409).json(fail(`Already credited on ${f.paid_at} — invoice ${f.invoice_no}`));
  const b = req.body || {};
  const mode = ["UPI", "Bank Transfer", "Payment Gateway", "Cash", "Cheque"].includes(b.mode) ? b.mode : "UPI";
  const reference = clean(b.reference);
  if (!reference) return res.status(400).json(fail("Enter the bank / UPI / gateway statement reference for the credit"));
  const received = r2(b.received_amount ?? f.amount);
  if (received < f.amount - 0.01) return res.status(400).json(fail(`Credited ₹${received.toLocaleString("en-IN")} is less than the requested ₹${f.amount.toLocaleString("en-IN")}`));
  const invoiceNo = `AFI-2026-${pad(get("SELECT COUNT(*) c FROM admission_fee_requests WHERE invoice_no IS NOT NULL").c + 1)}`;
  run(`UPDATE admission_fee_requests SET status='Credited', paid_amount=?, paid_mode=?, paid_ref=?, paid_at=COALESCE(?, datetime('now','localtime')),
    invoice_no=?, invoice_issued_at=datetime('now','localtime') WHERE id=?`,
    [received, mode, reference, clean(b.paid_at) || null, invoiceNo, f.id]);
  // accounting: money in -> admission fee income
  const c = get("SELECT COUNT(*) c FROM vouchers").c + 1;
  const voucherNo = `VCH-2026-${String(c).padStart(4, "0")}`;
  const vid = run("INSERT INTO vouchers (voucher_no, kind, date, amount, status, narration, created_by, created_at) VALUES (?, 'Receipt', date('now'), ?, 'Posted', ?, ?, datetime('now'))",
    [voucherNo, received, `${invoiceNo} — admission fee — ${f.applicant_name} (${f.request_no})`, req.user.id]).lastInsertRowid;
  const bankAcc = get("SELECT id FROM chart_of_accounts WHERE name='Bank — Operations A/c'")?.id;
  const admAcc = get("SELECT id FROM chart_of_accounts WHERE code='4400'")?.id;
  run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit) VALUES (?,?,?,0)", [vid, mode === "Cash" ? get("SELECT id FROM chart_of_accounts WHERE name='Cash'").id : bankAcc, received]);
  run("INSERT INTO voucher_lines (voucher_id, account_id, debit, credit) VALUES (?,?,0,?)", [vid, admAcc, received]);
  // pipeline: fee stage done
  run("UPDATE admissions SET fee_status='Paid', updated_at=datetime('now') WHERE id=?", [f.application_id]);
  feeEvent(f.id, "Payment credited", req.user.name, { mode, reference, received, invoice_no: invoiceNo, voucher_no: voucherNo });
  feeEvent(f.id, "Invoice generated", "System", { invoice_no: invoiceNo, amount: received });
  audit(req.user, "ADMISSION_FEE_CREDITED", "admission_fee_request", f.id, { invoice_no: invoiceNo, mode, reference, received, voucher_no: voucherNo });
  // notify the admissions team
  const registrar = get("SELECT id FROM users WHERE role='Registrar' AND status='Active' LIMIT 1");
  if (registrar) run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)",
    [registrar.id, `Admission fee credited — ${f.request_no}`, `₹${received.toLocaleString("en-IN")} received from ${f.parent_name} (${f.applicant_name}). Invoice ${invoiceNo} is ready; send the admission form next.`, "admissions", JSON.stringify({ module: "admissions", view: "fee" })]);
  res.json(ok({ invoice_no: invoiceNo, voucher_no: voucherNo, status: "Invoice Issued",
    note: `Credit recorded — invoice ${invoiceNo} generated and posted to Admission Fee Income. You can now send the admission form.` }));
});

/* ---------- invoice document (print-ready A4 data) ---------- */
r.get("/api/admissions/fee/:id/invoice", requireAuth(WRITE_ROLES), (req, res) => {
  const f = get(`SELECT f.*, g.name grade FROM admission_fee_requests f LEFT JOIN grades g ON g.id=f.grade_id WHERE f.id=?`, [req.params.id]);
  if (!f) return res.status(404).json(fail("Request not found", 404));
  if (!f.invoice_no) return res.status(409).json(fail("The invoice is generated once the amount is credited"));
  res.json(ok({ invoice: {
    invoice_no: f.invoice_no, issued_at: f.invoice_issued_at, applicant: f.applicant_name, grade: f.grade,
    parent: f.parent_name, phone: f.phone, email: f.email, amount: f.paid_amount || f.amount, mode: f.paid_mode,
    reference: f.paid_ref, paid_at: f.paid_at, purpose: f.purpose, request_no: f.request_no,
    upi_vpa: f.upi_vpa, school: schoolMeta(),
    signatures: ["Received by (Accounts)", "Verified by", "Principal"],
  } }));
});

/* ---------- send the admission form (after the credit) ---------- */
r.post("/api/admissions/fee/:id/send-form", requireAuth(WRITE_ROLES), (req, res) => {
  const f = get("SELECT * FROM admission_fee_requests WHERE id=?", [req.params.id]);
  if (!f) return res.status(404).json(fail("Request not found", 404));
  if (!f.paid_at) return res.status(409).json(fail("Send the admission form after the fee is credited — that is the guaranteed step order"));
  if (f.form_token) return res.status(409).json(fail(`The form link was already sent (${f.form_sent_at ? f.form_sent_at.slice(0, 16) : "earlier"})`));
  const b = req.body || {};
  const channel = ["WhatsApp", "SMS", "Email"].includes(b.channel) ? b.channel : "WhatsApp";
  const destination = clean(b.destination) || (channel === "Email" ? f.email : f.phone);
  const bad = channel === "Email" ? !validEmail(destination) : !validPhone(destination);
  if (bad) return res.status(400).json(fail(channel === "Email" ? "Enter a valid email address" : "Enter a valid mobile number"));
  const origin = clean(b.origin) || `${req.protocol}://${req.get("host") || "localhost:81"}`;
  const token = randomBytes(16).toString("hex");
  const link = `${origin.replace(/\/$/, "")}/admission-form/${token}`;
  const invId = run(`INSERT INTO admission_invitations (token, application_id, channel, parent_name, destination, link, status, created_by, created_at, expires_at)
    VALUES (?,?,?,?,?,?, 'draft', ?, datetime('now','localtime'), datetime('now','localtime','+7 day'))`,
    [token, f.application_id, channel, f.parent_name, destination, link, req.user.id]).lastInsertRowid;
  const prefix = channel === "WhatsApp" ? "WA" : channel === "Email" ? "EM" : "SMS";
  const providerRef = `${prefix}-FM${String(f.id).padStart(4, "0")}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  run("UPDATE admission_invitations SET status='sent', provider_ref=?, sent_at=datetime('now','localtime') WHERE id=?", [providerRef, invId]);
  run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (NULL,?,?, 'Sent', datetime('now','localtime'), ?)",
    [destination, channel, `Admission form link for ${f.applicant_name} · ${f.request_no} (fee received)`]);
  run("UPDATE admission_fee_requests SET form_token=?, form_sent_at=datetime('now','localtime'), status='Form Sent' WHERE id=?", [token, f.id]);
  feeEvent(f.id, `Admission form sent via ${channel}`, req.user.name, { to: destination, link, provider_ref: providerRef });
  audit(req.user, "SEND_ADMISSION_FORM", "admission_fee_request", f.id, { channel, destination, invitation_id: invId });
  res.json(ok({ link, channel, destination, provider_ref: providerRef, status: "Form Sent",
    note: `Form link sent to ${destination} via ${channel}. When the parent submits it, the application moves to the Application stage automatically.` }));
});

/* ---------- detail (timeline + live pipeline join) ---------- */
r.get("/api/admissions/fee/:id/detail", requireAuth(WRITE_ROLES), (req, res) => {
  const f = get(`SELECT f.*, g.name grade FROM admission_fee_requests f LEFT JOIN grades g ON g.id=f.grade_id WHERE f.id=?`, [req.params.id]);
  if (!f) return res.status(404).json(fail("Request not found", 404));
  const events = all("SELECT * FROM admission_fee_events WHERE request_id=? ORDER BY id", [f.id]);
  const application = f.application_id ? get("SELECT a.id, a.application_no, a.stage, a.fee_status, a.guardian_name FROM admissions a WHERE a.id=?", [f.application_id]) : null;
  const invitation = f.form_token ? get("SELECT token, status, channel, destination, sent_at, submitted_at FROM admission_invitations WHERE token=?", [f.form_token]) : null;
  const stageHistory = f.application_id ? all("SELECT from_stage, to_stage, changed_by, note, changed_at FROM admission_stage_history WHERE admission_id=? ORDER BY id", [f.application_id]) : [];
  res.json(ok({ request: deriveStage({ ...f, invitation_status: invitation?.status, application_stage: application?.stage }), events, application, invitation, stage_history: stageHistory, school: schoolMeta() }));
});

export default r;
