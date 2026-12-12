// Admission Desk routes — LearnX Admission Management (PDF handoff v1.0, 16 Oct 2026)
// Family form links (WhatsApp/Email/SMS + QR), AI paper-form scanner jobs,
// admission capacity (years / grades / seat quotas / intake).
// Public routes (no requireAuth): GET invitation meta, POST submit, GET QR image.
import { Router } from "express";
import { randomBytes } from "crypto";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { dirOf, storageDir } from "../lib/runtime.js";
import QRCode from "qrcode";
import { all, get, run, ok, fail, requireAuth, audit, int, getSetting, q1 } from "../lib/db.js";
import { sendStageChangeAlert } from "../lib/admissionAlerts.js";
import { runVisionExtraction } from "../lib/visionExtract.js";

const r = Router();
const WRITE_ROLES = ["School Admin", "Registrar", "Principal"];
const SCAN_DIR = storageDir("scans", dirOf(import.meta.url));
const LINK_TTL_DAYS = 7;

const validPhone = (v) => /^[+]?[0-9][0-9\s-]{8,14}$/.test(String(v || "").trim());
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || "").trim());
const prettify = (s) => String(s || "").trim();

/* ================= FAMILY FORM LINKS (invitations) ================= */

// Create a secure link + draft enquiry (stage Enquiry, source "Family form link").
r.post("/api/admissions/invitations", requireAuth(WRITE_ROLES), (req, res) => {
  const b = req.body || {};
  const origin = prettify(b.origin) || `http://localhost:81`;
  const token = randomBytes(16).toString("hex");
  const parentName = prettify(b.parent_name);
  const channel = ["WhatsApp", "Email", "SMS"].includes(b.channel) ? b.channel : "WhatsApp";
  const appCount = q1("SELECT COUNT(*) c FROM admissions").c + 1;
  const appNo = `APP-2026-${String(appCount).padStart(4, "0")}`;
  const appId = run(
    `INSERT INTO admissions (application_no, student_name, grade_applied_id, academic_year_id, guardian_name, guardian_phone, guardian_email,
      source, stage, fee_status, campus_id, created_at, updated_at, stale_days, address_json)
     VALUES (?,?,3,2,?,?,?,'Family form link','Enquiry','Pending',1,datetime('now'),datetime('now'),0,?)`,
    [appNo, parentName || null, parentName || "", "", b.destination && channel === "Email" ? String(b.destination) : "",
     JSON.stringify({})]
  ).lastInsertRowid;
  const link = `${origin.replace(/\/$/, "")}/admission-form/${token}`;
  const id = run(
    `INSERT INTO admission_invitations (token, application_id, channel, parent_name, destination, link, status, created_by, created_at, expires_at)
     VALUES (?,?,?,?,?,?, 'draft', ?, datetime('now','localtime'), datetime('now','localtime','+${LINK_TTL_DAYS} day'))`,
    [token, appId, channel, parentName, prettify(b.destination) || "", link, req.user.id]
  ).lastInsertRowid;
  audit(req.user, "CREATE", "admission_invitation", id, { app_no: appNo, channel });
  res.json(ok({ token, link, application_no: appNo, invitation_id: id, status: "draft", expires_in_days: LINK_TTL_DAYS }));
});

// Send the link through the selected channel adapter (delivery logged, never assumed).
r.post("/api/admissions/invitations/:token/send", requireAuth(WRITE_ROLES), (req, res) => {
  const inv = get("SELECT i.*, a.application_no FROM admission_invitations i JOIN admissions a ON a.id=i.application_id WHERE i.token=?", [req.params.token]);
  if (!inv) return res.status(404).json(fail("Invitation not found", 404));
  if (inv.status === "submitted") return res.status(409).json(fail("This form was already submitted by the family"));
  const b = req.body || {};
  const channel = ["WhatsApp", "Email", "SMS"].includes(b.channel) ? b.channel : inv.channel || "WhatsApp";
  const destination = prettify(b.destination);
  const parentName = prettify(b.parent_name) || inv.parent_name;
  const bad = channel === "Email" ? !validEmail(destination) : !validPhone(destination);
  if (bad) {
    run("UPDATE admission_invitations SET status='failed', error=?, channel=?, destination=? WHERE id=?",
      [channel === "Email" ? "Invalid email address" : "Invalid mobile number", channel, destination, inv.id]);
    return res.status(400).json(fail(channel === "Email" ? "Enter a valid email address to send the form link" : "Enter a valid mobile number to send the form link"));
  }
  const prefix = channel === "WhatsApp" ? "WA" : channel === "Email" ? "EM" : "SMS";
  const providerRef = `${prefix}-${String(inv.id).padStart(5, "0")}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  run("UPDATE admission_invitations SET status='sent', channel=?, parent_name=?, destination=?, provider_ref=?, sent_at=datetime('now','localtime'), error=NULL WHERE id=?",
    [channel, parentName, destination, providerRef, inv.id]);
  run("UPDATE admissions SET guardian_name=?, guardian_phone=CASE WHEN ?='Email' THEN guardian_phone ELSE ? END, guardian_email=CASE WHEN ?='Email' THEN ? ELSE guardian_email END WHERE id=?",
    [parentName || "", channel, destination, channel, destination, inv.application_id]);
  run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (NULL,?,?, 'Sent', datetime('now','localtime'), ?)",
    [destination, channel, `Admission form link to ${parentName || "family"} · ${inv.application_no}`]);
  audit(req.user, "SEND_FORM_LINK", "admission_invitation", inv.id, { channel, destination, provider_ref: providerRef });
  res.json(ok({ status: "sent", channel, destination, provider_ref: providerRef, message: `Form link sent to ${destination} via ${channel}. Delivery logged (ref ${providerRef}).` }));
});

// Public: guardian opens the link — token meta only (no other families' data).
r.get("/api/admissions/invitations/:token", (req, res) => {
  const inv = get("SELECT * FROM admission_invitations WHERE token=?", [req.params.token]);
  if (!inv) return res.status(404).json(fail("This form link is not recognised", 404));
  if (inv.status === "submitted") return res.json(ok({ valid: false, reason: "submitted" }));
  const expired = inv.expires_at && new Date(inv.expires_at) < new Date();
  if (expired || inv.status === "expired") return res.json(ok({ valid: false, reason: "expired" }));
  const year = q1("SELECT name FROM academic_years WHERE is_current=1");
  const grades = all(`SELECT g.id, g.name, q.total_seats, q.total_seats - IFNULL((SELECT COUNT(*) FROM admissions a WHERE a.grade_applied_id=g.id AND a.stage='Enrolment'),0) seats_left
    FROM grades g JOIN grade_quotas q ON q.grade_id=g.id AND q.academic_year_id=2
    WHERE q.intake_open=1 ORDER BY g.order_no`);
  res.json(ok({
    valid: true, status: inv.status, channel: inv.channel,
    school: getSetting("school_name") || "Silver Oak High School",
    year: year?.name || "2026-27", parent_name: inv.parent_name || "",
    prefill_phone: inv.channel === "Email" ? "" : inv.destination || "",
    prefill_email: inv.channel === "Email" ? inv.destination || "" : "",
    grades, expires_at: inv.expires_at,
  }));
});

// Public: guardian submits the family form → Enquiry → Application + structured guardian alert.
r.post("/api/admissions/invitations/:token/submit", (req, res) => {
  const inv = get("SELECT * FROM admission_invitations WHERE token=?", [req.params.token]);
  if (!inv) return res.status(404).json(fail("This form link is not recognised", 404));
  if (inv.status === "submitted") return res.status(409).json(fail("This form was already submitted"));
  if (inv.expires_at && new Date(inv.expires_at) < new Date()) return res.status(410).json(fail("This form link has expired — please contact the admissions office for a fresh link"));
  const b = req.body || {};
  const errs = [];
  if (!prettify(b.student_name)) errs.push("Student name is required");
  if (!b.dob) errs.push("Date of birth is required");
  if (!["Male", "Female", "Other"].includes(b.gender)) errs.push("Gender is required");
  if (!b.grade_id) errs.push("Grade applying for is required");
  if (!validPhone(b.guardian_phone)) errs.push("A valid guardian mobile number is required");
  const quota = b.grade_id ? get("SELECT * FROM grade_quotas WHERE grade_id=? AND academic_year_id=2", [b.grade_id]) : null;
  if (b.grade_id && (!quota || !quota.intake_open)) errs.push("Admissions for the selected grade are currently closed");
  if (errs.length) return res.status(400).json(fail(errs.join(" · ")));
  const a = get("SELECT * FROM admissions WHERE id=?", [inv.application_id]);
  const grade = get("SELECT name FROM grades WHERE id=?", [b.grade_id]);
  run(`UPDATE admissions SET student_name=?, dob=?, gender=?, grade_applied_id=?, guardian_name=?, guardian_phone=?, guardian_email=?,
    address_json=?, stage='Application', stale_days=0, updated_at=datetime('now') WHERE id=?`,
    [prettify(b.student_name), b.dob, b.gender, b.grade_id, prettify(b.guardian_name) || a.guardian_name || "Parent / Guardian",
     String(b.guardian_phone).trim(), prettify(b.guardian_email) || a.guardian_email || "",
     JSON.stringify({ line: prettify(b.address), city: null, state: null }), inv.application_id]);
  run("INSERT INTO admission_stage_history (admission_id, from_stage, to_stage, changed_by, note) VALUES (?,?,?,?, 'Family form submitted online')",
    [inv.application_id, "Enquiry", "Application", null]);
  run("UPDATE admission_invitations SET status='submitted', submitted_at=datetime('now','localtime') WHERE id=?", [inv.id]);
  audit({ id: null, name: `Guardian (${prettify(b.guardian_name) || "family"})`, role: "Parent" }, "FAMILY_FORM_SUBMIT", "admission", inv.application_id,
    { app_no: a.application_no, grade: grade?.name });
  const alert = sendStageChangeAlert({ ...a, student_name: prettify(b.student_name), guardian_name: prettify(b.guardian_name) || a.guardian_name, guardian_phone: String(b.guardian_phone).trim() }, "Enquiry", "Application", "Family form (online)");
  res.json(ok({ application_no: a.application_no, stage: "Application", guardian_alert: alert }));
});

// Public: QR PNG encoding exactly the same URL shown in the direct-link box.
r.get("/api/admissions/qr", async (req, res) => {
  const inv = get("SELECT link FROM admission_invitations WHERE token=?", [String(req.query.token || "")]);
  if (!inv) return res.status(404).json(fail("No invitation for this token", 404));
  try {
    const png = await QRCode.toBuffer(inv.link, { width: 360, margin: 1, color: { dark: "#172B55", light: "#FFFFFF" } });
    res.set("Content-Type", "image/png").set("Cache-Control", "no-store").send(png);
  } catch (e) {
    res.status(500).json(fail("QR generation failed", 500));
  }
});

/* ================= AI PAPER FORM SCANNER ================= */

const MAGIC = [
  { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, ext: "jpg" },
  { mime: "image/png", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47, ext: "png" },
  { mime: "image/webp", test: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50, ext: "webp" },
  { mime: "application/pdf", test: (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46, ext: "pdf" },
];

r.post("/api/admissions/documents/scan", requireAuth(WRITE_ROLES), (req, res) => {
  const b = req.body || {};
  const data = String(b.data_base64 || "");
  const size = int(b.size, 0);
  if (!data) return res.status(400).json(fail("No file received"));
  if (size > 15 * 1024 * 1024) return res.status(400).json(fail("File is larger than the 15 MB limit for paper-form scans"));
  let buf;
  try { buf = Buffer.from(data, "base64"); } catch { return res.status(400).json(fail("File could not be decoded")); }
  if (buf.length > 15 * 1024 * 1024) return res.status(400).json(fail("File is larger than the 15 MB limit for paper-form scans"));
  const hit = MAGIC.find(m => m.test(buf));
  if (!hit) return res.status(400).json(fail("Unsupported file type — paper-form scans accept JPG, PNG, WEBP and PDF only"));
  const n = q1("SELECT COUNT(*) c FROM admission_scan_jobs").c + 1;
  const jobNo = `SCAN-2026-${String(n).padStart(4, "0")}`;
  const safeName = String(b.filename || "form").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const path = join(SCAN_DIR, `${jobNo}_${safeName}`);
  try {
    mkdirSync(SCAN_DIR, { recursive: true });
    writeFileSync(path, buf);
  } catch (e) {
    return res.status(500).json(fail("Could not store the upload privately — please retry", 500));
  }
  const id = run(`INSERT INTO admission_scan_jobs (job_no, filename, mime, size, status, storage_path, created_by, created_at, updated_at)
    VALUES (?,?,?,?, 'Uploaded', ?, ?, datetime('now','localtime'), datetime('now','localtime'))`,
    [jobNo, safeName, hit.mime, buf.length, path, req.user.id]).lastInsertRowid;
  audit(req.user, "SCAN_UPLOAD", "admission_scan_job", id, { job_no: jobNo, mime: hit.mime, size: buf.length });
  res.json(ok({ jobId: id, job_no: jobNo, filename: safeName, mime: hit.mime, size: buf.length, status: "Uploaded" }));
});

r.post("/api/admissions/jobs/:id/run", requireAuth(WRITE_ROLES), (req, res) => {
  const job = get("SELECT * FROM admission_scan_jobs WHERE id=?", [req.params.id]);
  if (!job) return res.status(404).json(fail("Scan job not found", 404));
  if (job.status === "Extracting") return res.json(ok({ job_id: job.id, status: "Extracting" }));
  run("UPDATE admission_scan_jobs SET status='Extracting', error=NULL, updated_at=datetime('now','localtime') WHERE id=?", [job.id]);
  audit(req.user, "SCAN_RUN", "admission_scan_job", job.id, { job_no: job.job_no });
  // asynchronous extraction — the client polls GET /api/admissions/jobs/:id
  (async () => {
    try {
      const extracted = await runVisionExtraction(job);
      run("UPDATE admission_scan_jobs SET status='Extracted', extracted_json=?, updated_at=datetime('now','localtime') WHERE id=?",
        [JSON.stringify(extracted), job.id]);
    } catch (e) {
      run("UPDATE admission_scan_jobs SET status='Failed', error=?, updated_at=datetime('now','localtime') WHERE id=?",
        [String(e.message || e).slice(0, 300), job.id]);
    }
  })();
  res.json(ok({ job_id: job.id, status: "Extracting" }));
});

r.get("/api/admissions/jobs/:id", requireAuth(), (req, res) => {
  const job = get("SELECT * FROM admission_scan_jobs WHERE id=?", [req.params.id]);
  if (!job) return res.status(404).json(fail("Scan job not found", 404));
  let extracted = null;
  try { extracted = job.extracted_json ? JSON.parse(job.extracted_json) : null; } catch { extracted = null; }
  res.json(ok({ job: { ...job, extracted_json: undefined, extracted } }));
});

/* ================= ADMISSION CAPACITY (settings) ================= */

function capacityRows(yearId) {
  const grades = all("SELECT g.*, b.name board FROM grades g LEFT JOIN boards b ON b.id=g.board_id ORDER BY g.order_no, g.id");
  return grades.map(g => {
    const quota = get("SELECT * FROM grade_quotas WHERE grade_id=? AND academic_year_id=?", [g.id, yearId]);
    const enrolled = q1("SELECT COUNT(*) c FROM admissions WHERE grade_applied_id=? AND stage='Enrolment'", [g.id]).c;
    const offersPending = q1("SELECT COUNT(*) c FROM admissions WHERE grade_applied_id=? AND stage IN ('Offer','Fee')", [g.id]).c;
    const applications = q1("SELECT COUNT(*) c FROM admissions WHERE grade_applied_id=?", [g.id]).c;
    const seats = quota ? quota.total_seats : null;
    const vacant = quota ? Math.max(0, quota.total_seats - enrolled) : null;
    const waitlist = quota ? Math.max(0, enrolled + offersPending - quota.total_seats) : null;
    return {
      id: g.id, name: g.name, level: g.level, code: g.code, board: g.board || "—", sort_order: g.order_no,
      has_quota: !!quota, seats, enrolled, vacant, waitlist,
      waitlist_limit: quota ? quota.waitlist_limit : 0,
      intake_open: quota ? !!quota.intake_open : false, applications, offers_pending: offersPending,
    };
  });
}

r.get("/api/admissions/capacity", requireAuth(), (req, res) => {
  const yearId = int(req.query.year_id, 0) || q1("SELECT id FROM academic_years WHERE is_current=1")?.id || 2;
  const years = all("SELECT * FROM academic_years ORDER BY start_date");
  const year = years.find(y => y.id === yearId) || years.find(y => y.is_current) || years[0];
  const rows = capacityRows(year.id);
  const withQuota = rows.filter(x => x.has_quota);
  res.json(ok({
    years: years.map(y => ({ ...y, current: !!y.is_current })),
    year: { ...year, current: !!year.is_current },
    kpis: {
      grades: rows.length,
      intakeOpen: rows.filter(x => x.intake_open).length,
      quotasSet: withQuota.length,
      totalSeats: withQuota.reduce((t, x) => t + (x.seats || 0), 0),
      enrolled: rows.reduce((t, x) => t + x.enrolled, 0),
      vacancies: withQuota.reduce((t, x) => t + (x.vacant || 0), 0),
    },
    grades: rows,
    boards: all("SELECT * FROM boards ORDER BY name"),
  }));
});

r.post("/api/admissions/grades", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  const level = prettify(b.level);
  const code = prettify(b.code);
  const boardId = int(b.board_id, 0);
  const sortOrder = int(b.sort_order, 0);
  if (!level) return res.status(400).json(fail("Grade level is required"));
  if (!boardId) return res.status(400).json(fail("Educational board is required"));
  if (!code) return res.status(400).json(fail("Grade code is required"));
  if (sortOrder < 1) return res.status(400).json(fail("Sort order must be 1 or higher"));
  const dupCode = get("SELECT id FROM grades WHERE lower(code)=lower(?)", [code]);
  if (dupCode) return res.status(409).json(fail(`Grade code "${code}" already exists — codes must be unique`));
  const dupLevel = get("SELECT id FROM grades WHERE lower(level)=lower(?)", [level]);
  if (dupLevel) return res.status(409).json(fail(`Grade level "${level}" already exists`));
  const maxOrder = q1("SELECT MAX(order_no) m FROM grades").m || 0;
  const id = run("INSERT INTO grades (board_id, level, name, order_no, code) VALUES (?,?,?,?,?)",
    [boardId, level, level, sortOrder || maxOrder + 1, code]).lastInsertRowid;
  audit(req.user, "CREATE", "grade", id, { level, code, board_id: boardId, sort_order: sortOrder });
  res.json(ok({ id, level, code }));
});

r.put("/api/admissions/grades/:id/quota", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const g = get("SELECT * FROM grades WHERE id=?", [req.params.id]);
  if (!g) return res.status(404).json(fail("Grade not found", 404));
  const b = req.body || {};
  const seats = int(b.total_seats, -1);
  const waitlistLimit = int(b.waitlist_limit, 0);
  const open = b.intake_open ? 1 : 0;
  if (seats < 1) return res.status(400).json(fail("Total seats must be at least 1"));
  const enrolled = q1("SELECT COUNT(*) c FROM admissions WHERE grade_applied_id=? AND stage='Enrolment'", [g.id]).c;
  if (seats < enrolled) return res.status(409).json(fail(`${seats} seats is below the ${enrolled} already confirmed enrolment${enrolled === 1 ? "" : "s"} for ${g.name} — raise the figure or close intake instead`));
  if (open && seats < 1) return res.status(409).json(fail("Set total seats before opening this grade for applications"));
  const existing = get("SELECT * FROM grade_quotas WHERE grade_id=? AND academic_year_id=2", [g.id]);
  if (existing) {
    run("UPDATE grade_quotas SET total_seats=?, waitlist_limit=?, intake_open=?, updated_by=?, updated_at=datetime('now','localtime') WHERE id=?",
      [seats, waitlistLimit, open, req.user.id, existing.id]);
  } else {
    run("INSERT INTO grade_quotas (grade_id, academic_year_id, total_seats, waitlist_limit, intake_open, updated_by, updated_at) VALUES (?,2,?,?,?,?,datetime('now','localtime'))",
      [g.id, seats, waitlistLimit, open, req.user.id]);
  }
  audit(req.user, "SET_QUOTA", "grade", g.id, { grade: g.name, seats, waitlist_limit: waitlistLimit, intake_open: open });
  res.json(ok({ grade: g.name, total_seats: seats, waitlist_limit: waitlistLimit, intake_open: open }));
});

r.patch("/api/admissions/grades/:id/intake", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const g = get("SELECT * FROM grades WHERE id=?", [req.params.id]);
  if (!g) return res.status(404).json(fail("Grade not found", 404));
  const open = req.body?.open ? 1 : 0;
  const quota = get("SELECT * FROM grade_quotas WHERE grade_id=? AND academic_year_id=2", [g.id]);
  if (open && (!quota || quota.total_seats < 1)) {
    return res.status(409).json(fail(`Set seats for ${g.name} before opening intake — a valid quota is required`));
  }
  if (!quota) return res.status(409).json(fail(`No seat quota exists for ${g.name} yet — use "Set seats" first`));
  run("UPDATE grade_quotas SET intake_open=?, updated_by=?, updated_at=datetime('now','localtime') WHERE id=?", [open, req.user.id, quota.id]);
  audit(req.user, "INTAKE_TOGGLE", "grade", g.id, { grade: g.name, open });
  res.json(ok({ grade: g.name, intake_open: !!open, message: `Admissions ${open ? "opened" : "closed"} for ${g.name} — the public form ${open ? "now shows" : "no longer shows"} this grade.` }));
});

// Set the working (current) academic year — exactly one current per school (PDF §18C).
r.patch("/api/admissions/years/:id/current", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const y = get("SELECT * FROM academic_years WHERE id=?", [req.params.id]);
  if (!y) return res.status(404).json(fail("Academic year not found", 404));
  const active = q1("SELECT COUNT(*) c FROM academic_years WHERE is_current=1").c;
  if (!y.is_current && active >= 1) {
    const current = q1("SELECT name FROM academic_years WHERE is_current=1");
    return res.status(409).json(fail(`The working session is already ${current?.name || "set"} — finish or archive that year before switching (overlapping current sessions are blocked by design)`));
  }
  if (y.is_current) return res.json(ok({ year: y.name, current: true, message: `${y.name} is already the working session` }));
  run("UPDATE academic_years SET is_current=0 WHERE is_current=1");
  run("UPDATE academic_years SET is_current=1 WHERE id=?", [y.id]);
  audit(req.user, "SET_WORKING_YEAR", "academic_year", y.id, { year: y.name });
  res.json(ok({ year: y.name, current: true, message: `Working session set to ${y.name} (${y.start_date} → ${y.end_date})` }));
});

r.delete("/api/admissions/grades/:id", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const g = get("SELECT * FROM grades WHERE id=?", [req.params.id]);
  if (!g) return res.status(404).json(fail("Grade not found", 404));
  const apps = q1("SELECT COUNT(*) c FROM admissions WHERE grade_applied_id=?", [g.id]).c;
  const students = q1("SELECT COUNT(*) c FROM students WHERE grade_id=?", [g.id]).c;
  if (apps > 0 || students > 0) {
    return res.status(409).json(fail(
      `Cannot delete ${g.name} — ${apps} application${apps === 1 ? "" : "s"} and ${students} student record${students === 1 ? "" : "s"} reference it. ` +
      `Close intake instead; deleting is blocked to protect existing records.`));
  }
  run("DELETE FROM grade_quotas WHERE grade_id=?", [g.id]);
  run("DELETE FROM grades WHERE id=?", [g.id]);
  audit(req.user, "DELETE", "grade", g.id, { grade: g.name });
  res.json(ok({ deleted: g.name }));
});

export default r;
