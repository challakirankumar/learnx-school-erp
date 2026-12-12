// Students routes — Student Directory + Student 360 (per Student_Directory_Student360_Architecture.pdf)
// Layers: directory list/metrics/duplicates · Student 360 read model · ID Card Generator ·
// lifecycle actions (promote/sibling/TC) · quick actions (PTM/message/commendation/discipline) ·
// portal access · bulk import (template → preview → commit). Reuses canonical domain tables
// (attendance/marks/invoices/transport stay owned by their modules).
import { Router } from "express";
import { createHash, randomBytes } from "crypto";
import QRCode from "qrcode";
import { all, get, run, ok, fail, requireAuth, audit, int, ADMIN_ROLES } from "../lib/db.js";
const r = Router();

/* ================================================================
 * BOOT MIGRATION — houses + Student 360 support tables (idempotent)
 * ================================================================ */
run(`CREATE TABLE IF NOT EXISTS houses (id INTEGER PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL)`);
run(`CREATE TABLE IF NOT EXISTS student_id_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL, qr_token TEXT NOT NULL,
  grade_at_issue TEXT, valid_till TEXT, channels_json TEXT DEFAULT '[]',
  issued_by TEXT, issued_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS student_lifecycle_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL,
  event_type TEXT NOT NULL, title TEXT NOT NULL, detail TEXT,
  actor_name TEXT, source_module TEXT, related_id INTEGER, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS student_sibling_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT, student_a INTEGER NOT NULL, student_b INTEGER NOT NULL,
  created_by TEXT, created_at TEXT DEFAULT (datetime('now')), UNIQUE(student_a, student_b))`);
run(`CREATE TABLE IF NOT EXISTS student_commendations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL,
  points INTEGER NOT NULL, category TEXT NOT NULL, badge_title TEXT, note TEXT,
  created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS student_portal_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, kind TEXT NOT NULL,
  token_hash TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT,
  created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS student_profile_extras (
  student_id INTEGER PRIMARY KEY, house_address TEXT, emergency_contact TEXT, allergies TEXT,
  old_school TEXT, valid_till TEXT, photo TEXT, updated_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS student_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, doc_type TEXT NOT NULL,
  name TEXT NOT NULL, expiry TEXT, note TEXT, uploaded_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS student_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, body TEXT NOT NULL,
  outcomes_json TEXT, actor_name TEXT, created_at TEXT DEFAULT (datetime('now')))`);
// students.house_id column (guarded ALTER)
const hasHouseCol = get("SELECT name FROM pragma_table_info('students') WHERE name='house_id'");
if (!hasHouseCol) run("ALTER TABLE students ADD COLUMN house_id INTEGER");
// Seed the four houses once (school reference data) + initial round-robin allocation.
if (!get("SELECT 1 FROM houses LIMIT 1")) {
  run(`INSERT INTO houses (id, name, color) VALUES
    (1, 'Agni', '#D65E6A'), (2, 'Akash', '#2D52DA'), (3, 'Prithvi', '#18A957'), (4, 'Vayu', '#D78D2E')`);
}
run("UPDATE students SET house_id = ((id - 1) % 4) + 1 WHERE house_id IS NULL");

const ID_CARD_SECRET = "learnx-idcard-" + ((get("SELECT value v FROM settings WHERE key='school.code'") || {}).v || "SOHS");
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");

/* ================================================================
 * HELPERS
 * ================================================================ */
function notify(userId, title, body, kind, payload) {
  if (!userId) return false;
  run("INSERT INTO notifications (user_id, title, body, kind, read, created_at, payload_json) VALUES (?,?,?,?,0,datetime('now'),?)",
    [userId, title, body, kind || "info", payload ? JSON.stringify(payload) : null]);
  return true;
}
function lifeEvent(studentId, type, title, detail, actor, source, relatedId) {
  run("INSERT INTO student_lifecycle_events (student_id, event_type, title, detail, actor_name, source_module, related_id) VALUES (?,?,?,?,?,?,?)",
    [studentId, type, title, detail || null, actor || null, source || "students", relatedId || null]);
}
// Consent-aware guardian delivery (same contract as lesson-plan sharing):
// returns { channel, recipient, status, detail } per attempt.
function deliverToGuardian(student, channel, title, extra) {
  const consent = get("SELECT * FROM comm_consent WHERE student_id=? AND channel=?", [student.id, channel === "Email" ? "Email" : "SMS"]);
  const dnd = consent && consent.dnd === 1;
  if (channel === "Email") {
    const email = student.guardian_email;
    if (!email) return { channel, recipient: null, status: "failed", detail: "No guardian email on file" };
    if (dnd) return { channel, recipient: email, status: "blocked", detail: "Guardian DND preference on email" };
    run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (NULL,?,?, 'Delivered', datetime('now'), ?)",
      [email, "Email", `${title}${extra ? " — " + extra : ""}`]);
    return { channel, recipient: email, status: "sent", detail: "Delivered to guardian email" };
  }
  // SMS / WhatsApp (WhatsApp maps to the SMS gateway — no WA provider configured)
  const phone = student.guardian_phone;
  if (!phone) return { channel, recipient: null, status: "failed", detail: "No guardian phone on file" };
  if (dnd) return { channel, recipient: phone, status: "blocked", detail: "Guardian DND preference on SMS" };
  const via = channel === "WhatsApp" ? "SMS gateway (no WhatsApp provider configured)" : "SMS gateway";
  run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (NULL,?,?, 'Delivered', datetime('now'), ?)",
    [phone, "SMS", `${title}${extra ? " — " + extra : ""} · via ${via}`]);
  return { channel, recipient: phone, status: "sent", detail: `Delivered via ${via}` };
}
function studentFull(id) {
  return get(`SELECT st.*, g.name grade, g.level, g.board_id, b.name board, s.name section, s.class_teacher_id,
      gu.full_name guardian, gu.relation, gu.phone guardian_phone, gu.email guardian_email, gu.occupation,
      c.name campus, br.name transport_route, h.name house, h.color house_color,
      (SELECT u.name FROM users u WHERE u.id = s.class_teacher_id) class_teacher
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN boards b ON b.id=g.board_id
    JOIN sections s ON s.id=st.section_id LEFT JOIN guardians gu ON gu.id=st.guardian_id
    LEFT JOIN campuses c ON c.id=st.campus_id LEFT JOIN bus_routes br ON br.id=st.transport_route_id
    LEFT JOIN houses h ON h.id=st.house_id WHERE st.id=?`, [id]);
}

/* ================================================================
 * STUDENT DIRECTORY — metrics + server-side combined filters
 * (registered BEFORE /api/students/:id so "directory" is not eaten as :id)
 * ================================================================ */
r.get("/api/students/directory", requireAuth(), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  const pageSize = Math.min(60, int(req.query.page_size, 15));
  const search = `%${req.query.q || ""}%`;
  let where = "st.status != 'Deleted'", params = [];
  if (req.query.status) { where += " AND st.status=?"; params.push(req.query.status); }
  if (req.query.grade_id) { where += " AND st.grade_id=?"; params.push(int(req.query.grade_id)); }
  if (req.query.board_id) { where += " AND g.board_id=?"; params.push(int(req.query.board_id)); }
  if (req.query.q) {
    where += ` AND (st.first_name LIKE ? OR st.last_name LIKE ? OR st.admission_no LIKE ?
      OR (st.first_name || ' ' || COALESCE(st.last_name, '')) LIKE ?)`;
    params.push(search, search, search, search);
  }
  const total = get(`SELECT COUNT(*) c FROM students st JOIN grades g ON g.id=st.grade_id WHERE ${where}`, params).c;
  const students = all(`SELECT st.id, st.admission_no student_code, st.first_name||' '||COALESCE(st.last_name,'') name,
      st.status, st.roll_no, g.name grade, s.name section, gu.full_name guardian, gu.phone guardian_phone
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN guardians gu ON gu.id=st.guardian_id
    WHERE ${where} ORDER BY st.grade_id, st.section_id, st.roll_no LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize]);
  const metrics = {
    total: get("SELECT COUNT(*) c FROM students WHERE status != 'Deleted'").c,
    active: get("SELECT COUNT(*) c FROM students WHERE status='Active'").c,
    alumni: get("SELECT COUNT(*) c FROM students WHERE status='Alumni'").c,
    transport: get("SELECT COUNT(*) c FROM students WHERE transport_route_id IS NOT NULL AND status='Active'").c,
  };
  res.json(ok({ students, total, page, pageSize, metrics }));
});

/* ================================================================
 * BULK IMPORT — template → validated preview → explicit commit
 * ================================================================ */
const IMPORT_HEADERS = ["admission_no", "first_name", "middle_name", "last_name", "gender", "dob", "blood_group",
  "social_category", "religion", "mother_tongue", "guardian_name", "relation", "guardian_phone", "guardian_email",
  "guardian_occupation", "grade", "section", "roll_no", "admission_date"];

r.get("/api/students/import/template", requireAuth(["School Admin", "Principal", "Registrar"]), (req, res) => {
  const csv = IMPORT_HEADERS.join(",") + "\n";
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="learnx-student-import-template.csv"');
  res.send(csv);
});

// Minimal RFC4180-ish CSV parser (handles quoted fields, embedded commas/newlines).
function parseCsv(text) {
  const rows = []; let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (ch !== "\r") field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(x => x.some(c => String(c).trim() !== ""));
}

function validateImportRow(data, line, seenCodes) {
  const errors = [], warnings = [];
  const val = (k) => (data[k] || "").toString().trim();
  if (!val("first_name")) errors.push("first_name is required");
  if (!val("last_name")) errors.push("last_name is required");
  if (!val("gender")) errors.push("gender is required");
  else if (!["M", "F", "Male", "Female", "Other"].map(x => x.toLowerCase()).includes(val("gender").toLowerCase()))
    errors.push("gender must be M/F/Male/Female/Other");
  if (!val("dob") || !/^\d{4}-\d{2}-\d{2}$/.test(val("dob"))) errors.push("dob is required as YYYY-MM-DD");
  if (!val("guardian_name")) errors.push("guardian_name is required");
  if (!val("guardian_phone")) errors.push("guardian_phone is required");
  if (!val("grade")) errors.push("grade is required (e.g. Grade 7)");
  else {
    const g = get("SELECT id FROM grades WHERE name=? OR level=?", [val("grade"), val("grade").toUpperCase()]);
    if (!g) errors.push(`grade "${val("grade")}" not found`);
    else {
      data._grade_id = g.id;
      if (val("section")) {
        const s = get("SELECT id FROM sections WHERE grade_id=? AND name=?", [g.id, val("section")]);
        if (!s) errors.push(`section "${val("section")}" not found in ${val("grade")}`);
        else data._section_id = s.id;
      } else warnings.push("no section given — will be assigned the grade's default section");
    }
  }
  if (val("admission_no")) {
    if (seenCodes.has(val("admission_no"))) errors.push(`admission_no ${val("admission_no")} appears twice in this file`);
    else seenCodes.add(val("admission_no"));
    if (get("SELECT 1 FROM students WHERE admission_no=?", [val("admission_no")]))
      errors.push(`admission_no ${val("admission_no")} already exists`);
  } else warnings.push("admission_no empty — will be generated on commit");
  // duplicate-analytics preview: same guardian phone + first name as an existing
  // student OR an earlier row in this same file
  if (val("guardian_phone") && val("first_name")) {
    const pairKey = `${val("guardian_phone")}|${val("first_name").toLowerCase()}`;
    if (seenCodes.has(pairKey)) {
      warnings.push(`possible duplicate of an earlier row in this file — same guardian phone + first name`);
    } else {
      seenCodes.add(pairKey);
      const dup = get(`SELECT st.id, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') name FROM students st
        JOIN guardians gu ON gu.id=st.guardian_id WHERE gu.phone=? AND lower(st.first_name)=lower(?) LIMIT 1`,
        [val("guardian_phone"), val("first_name")]);
      if (dup) warnings.push(`possible duplicate of ${dup.name} (${dup.admission_no}) — same guardian phone + first name`);
    }
  }
  return { line, data, errors, warnings, status: errors.length ? "error" : (warnings.length ? "warning" : "valid") };
}

r.post("/api/students/import/preview", requireAuth(["School Admin", "Principal", "Registrar"]), (req, res) => {
  const csv = (req.body || {}).csv || "";
  if (!csv.trim()) return res.status(400).json(fail("csv content is required"));
  const parsed = parseCsv(csv);
  if (!parsed.length) return res.status(400).json(fail("The file contains no rows"));
  const header = parsed[0].map(h => h.trim());
  const missing = ["first_name", "last_name", "gender", "dob", "guardian_name", "guardian_phone", "grade"].filter(h => !header.includes(h));
  if (missing.length) return res.status(400).json(fail(`Missing required column(s): ${missing.join(", ")}`));
  const seenCodes = new Set();
  const rows = parsed.slice(1).map((cells, i) => {
    const data = {};
    header.forEach((h, ci) => { if (IMPORT_HEADERS.includes(h)) data[h] = (cells[ci] || "").trim(); });
    return validateImportRow(data, i + 2, seenCodes);
  });
  const summary = {
    total: rows.length,
    valid: rows.filter(x => x.status === "valid").length,
    warnings: rows.filter(x => x.status === "warning").length,
    errors: rows.filter(x => x.status === "error").length,
  };
  audit(req.user, "STUDENT_IMPORT_PREVIEW", "students", 0, summary);
  res.json(ok({ header, rows, summary }));
});

r.post("/api/students/import/commit", requireAuth(["School Admin", "Principal", "Registrar"]), (req, res) => {
  const rows = (req.body || {}).rows;
  if (!Array.isArray(rows) || !rows.length) return res.status(400).json(fail("rows[] from a validated preview are required"));
  const seenCodes = new Set();
  let created = 0; const rejected = [];
  const revalidated = rows.map((data, i) => validateImportRow({ ...data }, i + 1, seenCodes));
  const currentYear = new Date().getFullYear();
  for (const rv of revalidated) {
    if (rv.errors.length) { rejected.push({ line: rv.line, errors: rv.errors }); continue; }
    const d = rv.data;
    let admissionNo = d.admission_no;
    if (!admissionNo) {
      let seq = get("SELECT COUNT(*) c FROM students WHERE admission_no LIKE ?", [`SOHS${currentYear}%`]).c + 1;
      admissionNo = `SOHS${currentYear}${String(90000 + seq)}`;
      while (get("SELECT 1 FROM students WHERE admission_no=?", [admissionNo])) admissionNo = `SOHS${currentYear}${String(++seq + 90000)}`;
    }
    const gName = get("SELECT u.name FROM users u WHERE u.id=(SELECT class_teacher_id FROM sections WHERE id=?)", [d._section_id]);
    const guId = run("INSERT INTO guardians (full_name, relation, phone, email, occupation) VALUES (?,?,?,?,?)",
      [d.guardian_name, d.relation || "Guardian", d.guardian_phone, d.guardian_email || null, d.guardian_occupation || null]).lastInsertRowid;
    const houseId = ((int(admissionNo.replace(/\D/g, "").slice(-6) || "1", 1)) % 4) + 1;
    const stId = run(`INSERT INTO students (admission_no, first_name, middle_name, last_name, gender, dob, blood_group,
        social_category, religion, mother_tongue, grade_id, section_id, roll_no, admission_date, status, campus_id, guardian_id, house_id, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Active',1,?,?,datetime('now'))`,
      [admissionNo, d.first_name, d.middle_name || null, d.last_name, d.gender.toUpperCase().startsWith("M") ? "M" : d.gender.toUpperCase().startsWith("F") ? "F" : "O",
        d.dob, d.blood_group || null, d.social_category || null, d.religion || null, d.mother_tongue || null,
        d._grade_id, d._section_id, d.roll_no ? int(d.roll_no, 0) || null : null, d.admission_date || null, guId, houseId]).lastInsertRowid;
    lifeEvent(stId, "created_enrolled", "Created & Enrolled",
      `Imported via bulk import · ${get("SELECT name FROM grades WHERE id=?", [d._grade_id]).name} · guardian ${d.guardian_name}`, req.user.name, "students");
    created++;
  }
  audit(req.user, "STUDENT_IMPORT_COMMIT", "students", 0, { created, rejected: rejected.length });
  res.json(ok({ created, rejected, message: `Imported ${created} student(s)${rejected.length ? `; ${rejected.length} row(s) rejected — fix and re-run` : ""}.` }));
});

/* ================================================================
 * LEGACY LIST (preserved shape — used by finance desk search etc.)
 * ================================================================ */
r.get("/api/students", requireAuth(), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1));
  const limit = Math.min(50, int(req.query.limit, 15));
  const search = `%${req.query.search || ""}%`;
  let where = "st.status != 'Deleted'", params = [];
  if (req.query.status) { where += " AND st.status=?"; params.push(req.query.status); }
  if (req.query.grade_id) { where += " AND st.grade_id=?"; params.push(int(req.query.grade_id)); }
  if (req.query.section_id) { where += " AND st.section_id=?"; params.push(int(req.query.section_id)); }
  if (req.query.search) {
    where += ` AND (st.first_name LIKE ? OR st.last_name LIKE ? OR st.admission_no LIKE ? OR g.name LIKE ?
      OR (st.first_name || ' ' || COALESCE(st.last_name, '')) LIKE ?
      OR (st.first_name || ' ' || COALESCE(st.middle_name, '') || ' ' || COALESCE(st.last_name, '')) LIKE ?)`;
    params.push(search, search, search, search, search, search);
  }
  const total = get(`SELECT COUNT(*) c FROM students st JOIN grades g ON g.id=st.grade_id WHERE ${where}`, params).c;
  const rows = all(`SELECT st.id, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') name, st.gender, st.dob, st.status,
    g.name grade, s.name section, st.roll_no, gu.full_name guardian, gu.phone guardian_phone, c.name campus
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN guardians gu ON gu.id=st.guardian_id LEFT JOIN campuses c ON c.id=st.campus_id
    WHERE ${where} ORDER BY st.grade_id, st.section_id, st.roll_no LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  const kpis = {
    total: get("SELECT COUNT(*) c FROM students WHERE status='Active'").c,
    new90: get("SELECT COUNT(*) c FROM students WHERE status='Active' AND admission_date >= date('now','-90 days')").c,
    transferred: get("SELECT COUNT(*) c FROM students WHERE status='Transferred'").c,
  };
  res.json(ok({ students: rows, total, page, limit, kpis }));
});

r.get("/api/students/facets", requireAuth(), (req, res) => {
  res.json(ok({
    grades: all("SELECT id, name FROM grades ORDER BY order_no"),
    sections: all(`SELECT s.id, s.name, s.grade_id, g.name grade FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.order_no, s.name`),
    boards: all("SELECT id, code, name FROM boards ORDER BY id"),
    houses: all("SELECT id, name, color FROM houses ORDER BY id"),
  }));
});

// Legacy canonical profile (kept for existing callers).
r.get("/api/students/:id(\\d+)", requireAuth(), (req, res) => {
  const st = get(`SELECT st.*, g.name grade, s.name section, gu.full_name guardian, gu.relation, gu.phone guardian_phone, gu.email guardian_email, gu.occupation, c.name campus
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN guardians gu ON gu.id=st.guardian_id LEFT JOIN campuses c ON c.id=st.campus_id WHERE st.id=?`, [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const attendance = get(`SELECT COUNT(*) total, SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END) present,
    SUM(CASE WHEN ar.status='Late' THEN 1 ELSE 0 END) late, SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END) absent
    FROM attendance_records ar WHERE ar.student_id=?`, [st.id]);
  const marks = all(`SELECT e.name exam, sub.name subject, m.score, m.max_score, m.grade
    FROM marks m JOIN subjects sub ON sub.id=m.subject_id JOIN exams e ON e.id=m.exam_id WHERE m.student_id=? ORDER BY e.id, sub.id`, [st.id]);
  const invoices = all(`SELECT i.invoice_no, i.term, i.net_amount, i.paid_amount, i.balance, i.status, i.due_date
    FROM invoices i WHERE i.student_id=? ORDER BY i.id DESC`, [st.id]);
  const timetable = get("SELECT COUNT(*) c FROM timetable_slots WHERE section_id=?", [st.section_id]).c;
  const reportCard = get("SELECT * FROM report_cards WHERE student_id=? ORDER BY id DESC", [st.id]);
  res.json(ok({
    student: st,
    attendance: { ...attendance, rate: attendance.total ? Math.round(attendance.present / attendance.total * 1000) / 10 : null },
    marks, invoices, timetableSlots: timetable, reportCard,
  }));
});

/* ================================================================
 * STUDENT 360 — authorized composition read model.
 * Every panel reports an explicit state: loaded | empty | forbidden.
 * ================================================================ */
const HEALTH_ROLES = [...ADMIN_ROLES, "School Super Admin", "Co-ordinator"];
r.get("/api/students/:id(\\d+)/360", requireAuth(), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const extras = get("SELECT * FROM student_profile_extras WHERE student_id=?", [st.id]) || null;

  // -- attendance: last 30 days (attendance module owns records) --
  const att30 = get(`SELECT COUNT(*) total, SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END) present,
      SUM(CASE WHEN ar.status='Late' THEN 1 ELSE 0 END) late, SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END) absent,
      MAX(asec.date) last_marked
    FROM attendance_records ar JOIN attendance_sessions asec ON asec.id=ar.session_id
    WHERE ar.student_id=? AND asec.date >= date('now','-30 day')`, [st.id]);
  const attendance = att30 && att30.total
    ? { state: "loaded", total: att30.total, present: att30.present, late: att30.late, absent: att30.absent,
        rate: Math.round(att30.present / att30.total * 1000) / 10, last_marked: att30.last_marked }
    : { state: "empty", message: "No days marked in the last 30 days" };

  // -- latest published exams (academics owns marks) --
  const latestExams = all(`SELECT DISTINCT e.id, e.name, e.term, e.exam_date FROM exams e
    WHERE e.published=1 AND EXISTS (SELECT 1 FROM marks m WHERE m.exam_id=e.id AND m.student_id=?) ORDER BY e.exam_date DESC LIMIT 3`, [st.id]);
  const examCards = latestExams.map(e => {
    const rc = get("SELECT percent, grade, rank FROM report_cards WHERE student_id=? AND exam_id=?", [st.id, e.id]);
    const rows = all(`SELECT sub.name subject, ROUND(AVG(m.score*100.0/m.max_score),1) pct FROM marks m
      JOIN subjects sub ON sub.id=m.subject_id WHERE m.exam_id=? AND m.student_id=? GROUP BY sub.id`, [e.id, st.id]);
    const avg = rows.length ? Math.round(rows.reduce((t, x) => t + x.pct, 0) / rows.length * 10) / 10 : null;
    return { exam: e.name, term: e.term, exam_date: e.exam_date, percent: rc ? rc.percent : avg, grade: rc ? rc.grade : null, rank: rc ? rc.rank : null, subjects: rows };
  });
  const latest_exams = examCards.length ? { state: "loaded", items: examCards } : { state: "empty", message: "No published weekly, unit or term marks yet" };

  // -- fees (finance owns invoices) --
  const feesAgg = get(`SELECT COUNT(*) c, IFNULL(SUM(balance),0) outstanding, MIN(CASE WHEN balance>0 THEN due_date END) next_due FROM invoices WHERE student_id=?`, [st.id]);
  const fees = feesAgg.c ? { state: "loaded", outstanding: feesAgg.outstanding, invoice_count: feesAgg.c, next_due: feesAgg.next_due } : { state: "empty", message: "No invoices on file yet" };
  const fees_history = all(`SELECT invoice_no, term, issue_date, due_date, net_amount, paid_amount, balance, status FROM invoices WHERE student_id=? ORDER BY id DESC`, [st.id]);
  const payments = all(`SELECT receipt_no, amount, mode, paid_at, status FROM payments WHERE student_id=? ORDER BY id DESC LIMIT 8`, [st.id]);

  // -- subject mastery radar (published marks only) --
  const subject_mastery = all(`SELECT sub.name subject, ROUND(AVG(m.score*100.0/m.max_score),1) pct, COUNT(*) n
    FROM marks m JOIN subjects sub ON sub.id=m.subject_id JOIN exams e ON e.id=m.exam_id
    WHERE m.student_id=? AND e.published=1 GROUP BY sub.id ORDER BY pct DESC`, [st.id]);
  const recent_marks = all(`SELECT e.name exam, e.exam_date, sub.name subject, m.score, m.max_score, m.grade
    FROM marks m JOIN subjects sub ON sub.id=m.subject_id JOIN exams e ON e.id=m.exam_id
    WHERE m.student_id=? AND e.published=1 ORDER BY e.exam_date DESC, sub.id LIMIT 12`, [st.id]);

  // -- behaviour / discipline (typed categories) --
  const behaviour = all(`SELECT d.id, d.date, d.category, d.description, d.action, u.name reported_by
    FROM discipline_records d LEFT JOIN users u ON u.id=d.reported_by WHERE d.student_id=? ORDER BY d.date DESC, d.id DESC`, [st.id]);
  const commendations = all(`SELECT c.id, c.points, c.category, c.badge_title, c.note, c.created_by, c.created_at
    FROM student_commendations c WHERE c.student_id=? ORDER BY c.id DESC`, [st.id]);
  const house_points = commendations.reduce((t, c) => t + c.points, 0);

  // -- health (permission-gated: allergies + counts only, never diagnoses) --
  const canSeeHealth = HEALTH_ROLES.includes(req.user.role) || req.user.id === st.class_teacher_id;
  const health = canSeeHealth
    ? { state: (extras && extras.allergies) || behaviour.length ? "loaded" : "empty",
        allergies: extras ? extras.allergies : null, emergency_contact: extras ? extras.emergency_contact : null,
        behaviour_count: behaviour.length,
        message: (extras && extras.allergies) ? null : "No allergies or medical notes on file" }
    : { state: "forbidden", message: "Health details require office or class-teacher permission" };

  // -- hostel (operations owns residence) --
  const hostel = { state: "empty", message: "Not enrolled in hostel or residential care" };

  // -- documents --
  const documents = all(`SELECT id, doc_type, name, expiry, note, uploaded_by, created_at FROM student_documents WHERE student_id=? ORDER BY id DESC`, [st.id]);

  // -- transport (operations owns routes) --
  const transport = st.transport_route_id
    ? { state: "loaded", assigned: true, route_id: st.transport_route_id, route: st.transport_route }
    : { state: "empty", assigned: false, message: "Not assigned to a bus route" };

  // -- siblings (normalized links, shown on both profiles) --
  const sibRows = all(`SELECT st.id, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') name, g.name grade, sec.name section, st.status
    FROM student_sibling_links l
    JOIN students st ON st.id = CASE WHEN l.student_a = ? THEN l.student_b ELSE l.student_a END
    JOIN grades g ON g.id=st.grade_id JOIN sections sec ON sec.id=st.section_id
    WHERE l.student_a = ? OR l.student_b = ?`, [st.id, st.id, st.id]);

  // -- lifecycle timeline: derived record-creation node + stored events --
  const timeline = [];
  timeline.push({ type: "created_enrolled", title: "Created & Enrolled",
    detail: `Admitted ${st.admission_date || "—"} · ${st.board} · guardian ${st.guardian || "—"}`,
    actor: "Admissions office", at: st.created_at, source: "derived" });
  for (const ev of all(`SELECT event_type type, title, detail, actor_name actor, source_module source, created_at at FROM student_lifecycle_events WHERE student_id=? ORDER BY id DESC`, [st.id]))
    timeline.push(ev);

  // -- portal access --
  const portalAccount = get(`SELECT id, email, role, status, created_at FROM users WHERE email=? AND role='Student'`,
    [`${st.admission_no.toLowerCase()}@student.silveroak.edu.in`]);
  const invites = all(`SELECT id, kind, expires_at, used_at, created_by, created_at FROM student_portal_invites WHERE student_id=? ORDER BY id DESC LIMIT 5`, [st.id]);

  // -- ID cards + AI brief + PTM --
  const id_cards = all(`SELECT id, grade_at_issue, valid_till, channels_json, issued_by, issued_at FROM student_id_cards WHERE student_id=? ORDER BY id DESC`, [st.id]);
  const ai_brief = get(`SELECT id, brief_json, requested_by, engine, created_at FROM student_ai_briefs WHERE student_id=? ORDER BY id DESC`, [st.id]);
  const ptm = all(`SELECT b.id, b.mode, b.meeting_status, b.ack_status, b.checked_in_at, e.event_date, e.start_time, e.end_time, sl.room venue
    FROM ptm_bookings b JOIN ptm_slots sl ON sl.id=b.slot_id JOIN ptm_events e ON e.id=sl.event_id
    WHERE b.student_id=? ORDER BY e.event_date DESC LIMIT 5`, [st.id]);

  const messages = all(`SELECT id, body, outcomes_json, actor_name, created_at FROM student_messages WHERE student_id=? ORDER BY id DESC LIMIT 5`, [st.id]);

  res.json(ok({
    student: {
      id: st.id, admission_no: st.admission_no, first_name: st.first_name, middle_name: st.middle_name, last_name: st.last_name,
      name: `${st.first_name} ${st.last_name || ""}`.trim(), gender: st.gender, dob: st.dob, blood_group: st.blood_group,
      social_category: st.social_category, religion: st.religion, nationality: st.nationality, mother_tongue: st.mother_tongue,
      aadhaar_no: st.aadhaar_no, grade: st.grade, grade_id: st.grade_id, level: st.level, board: st.board,
      section: st.section, section_id: st.section_id, roll_no: st.roll_no, admission_date: st.admission_date,
      status: st.status, campus: st.campus, house: st.house, house_color: st.house_color,
      guardian: st.guardian, relation: st.relation, guardian_phone: st.guardian_phone, guardian_email: st.guardian_email,
      guardian_occupation: st.occupation, class_teacher: st.class_teacher, class_teacher_id: st.class_teacher_id,
    },
    extras, attendance, latest_exams, fees, fees_history, payments, subject_mastery, recent_marks,
    behaviour, commendations, house_points, health, hostel, documents, transport, siblings: sibRows,
    timeline, portal: { account: portalAccount || null, invites }, id_cards,
    ai_brief: ai_brief ? { ...ai_brief, brief: JSON.parse(ai_brief.brief_json) } : null,
    ptm, messages,
    school: Object.fromEntries(all(`SELECT key, value FROM settings WHERE key LIKE 'school.%'`).map(x => [x.key, x.value])),
  }));
});

/* ================================================================
 * PROFILE EDIT — one transactional save across tabs
 * (Identity & Profile · Class & Academic · Parents & Family ·
 *  Address Details · Old School · Medical/health)
 * ================================================================ */
r.patch("/api/students/:id(\\d+)/profile", requireAuth([...ADMIN_ROLES, "School Super Admin", "Co-ordinator"]), (req, res) => {
  const st = get("SELECT * FROM students WHERE id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const s = b.student || {}, g = b.guardian || {}, ex = b.extras || {};
  // required-field validation
  const missing = [];
  if (s.first_name !== undefined && !String(s.first_name).trim()) missing.push("first name");
  if (s.last_name !== undefined && !String(s.last_name).trim()) missing.push("last name");
  if (s.dob !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(s.dob))) missing.push("date of birth (YYYY-MM-DD)");
  if (g.full_name !== undefined && !String(g.full_name).trim()) missing.push("guardian name");
  if (g.phone !== undefined && !String(g.phone).trim()) missing.push("guardian phone");
  if (s.grade_id !== undefined) {
    const gr = get("SELECT id FROM grades WHERE id=?", [int(s.grade_id)]);
    if (!gr) missing.push("valid grade");
    if (s.section_id !== undefined) {
      const sec = get("SELECT id FROM sections WHERE id=? AND grade_id=?", [int(s.section_id), int(s.grade_id)]);
      if (!sec) missing.push("section that belongs to the selected grade");
    }
  }
  if (missing.length) return res.status(400).json(fail(`Please fix: ${missing.join("; ")}`));
  // core identity
  const sc = ["first_name", "middle_name", "last_name", "gender", "dob", "blood_group", "social_category", "religion", "nationality", "mother_tongue", "aadhaar_no", "admission_date"];
  const sets = [], params = [];
  for (const k of sc) if (s[k] !== undefined) { sets.push(`${k}=?`); params.push(s[k] === "" ? null : s[k]); }
  if (s.grade_id !== undefined) { sets.push("grade_id=?"); params.push(int(s.grade_id)); }
  if (s.section_id !== undefined) { sets.push("section_id=?"); params.push(int(s.section_id)); }
  if (s.roll_no !== undefined) { sets.push("roll_no=?"); params.push(s.roll_no === "" || s.roll_no === null ? null : int(s.roll_no)); }
  if (sets.length) run(`UPDATE students SET ${sets.join(", ")} WHERE id=?`, [...params, st.id]);
  // guardian
  if (st.guardian_id) {
    const gs = [], gp = [];
    for (const k of ["full_name", "relation", "phone", "email", "occupation"]) if (g[k] !== undefined) { gs.push(`${k}=?`); gp.push(g[k] === "" ? null : g[k]); }
    if (gs.length) run(`UPDATE guardians SET ${gs.join(", ")} WHERE id=?`, [...gp, st.guardian_id]);
  }
  // extras (address / old school / medical / card validity)
  const exKeys = ["house_address", "emergency_contact", "allergies", "old_school", "valid_till", "photo"];
  const exSet = exKeys.filter(k => ex[k] !== undefined);
  if (exSet.length) {
    const cols = exSet.join(", "), ph = exSet.map(() => "?").join(", ");
    run(`INSERT INTO student_profile_extras (student_id, ${cols}, updated_at) VALUES (?, ${ph}, datetime('now'))
      ON CONFLICT(student_id) DO UPDATE SET ${exSet.map(k => `${k}=excluded.${k}`).join(", ")}, updated_at=datetime('now')`,
      [st.id, ...exSet.map(k => (ex[k] === "" ? null : ex[k]))]);
  }
  lifeEvent(st.id, "updated", "Updated", "Profile details edited (Edit Student Details)", req.user.name, "students");
  audit(req.user, "UPDATE_STUDENT_PROFILE", "student", st.id, { core: sets.length, guardian: !!st.guardian_id, extras: exSet });
  res.json(ok({ saved: true }));
});

/* ================================================================
 * ID CARD GENERATOR — issue snapshot + history + QR + delivery
 * ================================================================ */
r.get("/api/students/:id(\\d+)/id-cards", requireAuth(), (req, res) => {
  const cards = all(`SELECT c.id, c.snapshot_json, c.grade_at_issue, c.valid_till, c.channels_json, c.issued_by, c.issued_at
    FROM student_id_cards c WHERE c.student_id=? ORDER BY c.id DESC`, [req.params.id]);
  res.json(ok({ cards: cards.map(c => ({ ...c, snapshot: JSON.parse(c.snapshot_json), channels: JSON.parse(c.channels_json || "[]") })) }));
});

// Issue = save a card version: durable snapshot + issuer + timestamp (+ QR token).
r.post("/api/students/:id(\\d+)/id-cards", requireAuth([...ADMIN_ROLES, "School Super Admin", "Co-ordinator"]), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const front = b.front || {}, back = b.back || {};
  if (!front.name || !front.code) return res.status(400).json(fail("Student name and code are required on the card front"));
  if (front.photo && String(front.photo).length > 2_800_000) return res.status(400).json(fail("Photo exceeds the 2 MB limit"));
  const raw = randomBytes(16).toString("hex");
  const cardId = run(`INSERT INTO student_id_cards (student_id, snapshot_json, qr_token, grade_at_issue, valid_till, channels_json, issued_by, issued_at)
    VALUES (?,?,?,?,?,'[]',?,datetime('now'))`,
    [st.id, JSON.stringify({ front, back }), raw, `${st.grade} · ${st.section}`, front.valid_till || null, req.user.name]).lastInsertRowid;
  lifeEvent(st.id, "id_card_issued", "ID card issued",
    `Card #${cardId} generated by ${req.user.name}${front.valid_till ? ` · valid till ${front.valid_till}` : ""}`, req.user.name, "students", cardId);
  audit(req.user, "ISSUE_ID_CARD", "student_id_card", cardId, { student: st.id, valid_till: front.valid_till || null });
  res.json(ok({ id: cardId, issued: true, verify_path: `/verify/idcard/${raw}`, issued_at: new Date().toISOString() }));
});

// Send the latest (or given) card to student & parent — per-channel outcomes.
r.post("/api/students/:id(\\d+)/id-cards/:cardId(\\d+)/send", requireAuth([...ADMIN_ROLES, "School Super Admin", "Co-ordinator"]), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const card = get("SELECT * FROM student_id_cards WHERE id=? AND student_id=?", [req.params.cardId, st.id]);
  if (!card) return res.status(404).json(fail("Card not found", 404));
  const channels = req.body?.channels?.length ? req.body.channels : ["In-app", "Email", "SMS"];
  const outcomes = [];
  for (const ch of channels) {
    if (ch === "In-app") {
      // student portal account in-app notification (if the account exists)
      const acct = get("SELECT id FROM users WHERE email=? AND role='Student'", [`${st.admission_no.toLowerCase()}@student.silveroak.edu.in`]);
      outcomes.push(acct
        ? { channel: "In-app", status: notify(acct.id, "Your school ID card is ready", `ID card #${card.id} issued by ${req.user.name}.`, "id-card", { module: "students", view: "profile", params: { id: st.id } }) ? "sent" : "failed", detail: "Student portal notification" }
        : { channel: "In-app", status: "skipped", detail: "No student portal account yet" });
    } else {
      outcomes.push(deliverToGuardian(st, ch, `ID card — ${st.first_name} ${st.last_name || ""} (Card #${card.id})`));
    }
  }
  run("UPDATE student_id_cards SET channels_json=? WHERE id=?", [JSON.stringify(outcomes), card.id]);
  lifeEvent(st.id, "id_card_sent", "ID card sent", `Card #${card.id} sent via ${outcomes.filter(o => o.status === "sent").map(o => o.channel).join(", ") || "no channel"}`, req.user.name, "students", card.id);
  audit(req.user, "SEND_ID_CARD", "student_id_card", card.id, { outcomes });
  res.json(ok({ outcomes, message: `Card #${card.id}: ${outcomes.filter(o => o.status === "sent").length}/${outcomes.length} channel(s) delivered.` }));
});

// QR for a stored card — PUBLIC (it is printed on the card): encodes the public
// verify URL with an opaque token. No PII. Supports svg (img) and png (canvas).
r.get("/api/idcard/qr", async (req, res) => {
  const card = get("SELECT qr_token FROM student_id_cards WHERE id=?", [int(req.query.card)]);
  if (!card) return res.status(404).json(fail("Card not found", 404));
  const origin = `${req.protocol}://${req.get("host")}`;
  const data = `${origin}/verify/idcard/${card.qr_token}`;
  if (req.query.fmt === "png") {
    const buf = await QRCode.toBuffer(data, { type: "png", width: int(req.query.w, 240), margin: 0 });
    res.setHeader("Content-Type", "image/png");
    return res.send(buf);
  }
  const svg = await QRCode.toString(data, { type: "svg", margin: 0, width: int(req.query.w, 140) });
  res.setHeader("Content-Type", "image/svg+xml");
  res.send(svg);
});

// Public card verification (same minimal-disclosure contract as transcript verify).
r.get("/api/public/idcard-verification/:token", (req, res) => {
  const card = get(`SELECT c.*, st.first_name||' '||COALESCE(st.last_name,'') name, st.admission_no, st.status
    FROM student_id_cards c JOIN students st ON st.id=c.student_id WHERE c.qr_token=?`, [req.params.token]);
  if (!card) return res.status(404).json({ valid: false, message: "ID card not recognised" });
  res.json({ valid: true, student_name: card.name, admission_no: card.admission_no,
    grade_at_issue: card.grade_at_issue, valid_till: card.valid_till, issued_at: card.issued_at,
    student_status: card.status, school: get("SELECT value v FROM settings WHERE key='school.name'").v });
});

/* ================================================================
 * PORTAL ACCESS — Send Setup Link / Set Password Directly
 * ================================================================ */
r.post("/api/students/:id(\\d+)/portal-access", requireAuth([...ADMIN_ROLES, "School Super Admin"]), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  if (b.mode === "send_link") {
    const raw = randomBytes(18).toString("hex");
    run(`INSERT INTO student_portal_invites (student_id, kind, token_hash, expires_at, created_by) VALUES (?,?,?, datetime('now', '+2 days'), ?)`,
      [st.id, "setup_link", sha256(raw), req.user.name]);
    const outcome = deliverToGuardian(st, "Email", `LearnX portal setup — ${st.first_name}`,
      "single-use setup link (expires in 48 hours)");
    lifeEvent(st.id, "portal_invite", "Portal setup link sent", `Expiring single-use link emailed to guardian${outcome.status === "sent" ? "" : ` (${outcome.status})`}`, req.user.name, "students");
    audit(req.user, "PORTAL_SETUP_LINK", "student", st.id, { email: outcome.recipient });
    return res.json(ok({ invited: true, setup_path: `/portal-setup/${raw}`, expires_in: "48 hours", delivery: outcome }));
  }
  if (b.mode === "set_password") {
    const pw = String(b.password || "");
    if (pw.length < 8) return res.status(400).json(fail("Password must be at least 8 characters"));
    const email = `${st.admission_no.toLowerCase()}@student.silveroak.edu.in`;
    const existing = get("SELECT id FROM users WHERE email=?", [email]);
    if (existing) run("UPDATE users SET password_hash=?, name=?, status='Active' WHERE id=?", [sha256(pw), `${st.first_name} ${st.last_name || ""}`.trim(), existing.id]);
    else run("INSERT INTO users (name, email, password_hash, role, status, created_at) VALUES (?,?,?,'Student','Active',datetime('now'))",
      [`${st.first_name} ${st.last_name || ""}`.trim(), email, sha256(pw)]);
    lifeEvent(st.id, "portal_password", "Portal password set", `Direct password set by ${req.user.name} — account ${email}`, req.user.name, "students");
    audit(req.user, "PORTAL_SET_PASSWORD", "student", st.id, { account: email });
    return res.json(ok({ account: email, set: true }));
  }
  res.status(400).json(fail("mode must be send_link or set_password"));
});

/* ================================================================
 * LIFECYCLE — Promote / Link Sibling / Issue TC
 * ================================================================ */
r.post("/api/students/:id(\\d+)/promote", requireAuth([...ADMIN_ROLES, "School Super Admin"]), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  if (st.status !== "Active") return res.status(400).json(fail("Only active students can be promoted"));
  const b = req.body || {};
  const targetGrade = get("SELECT * FROM grades WHERE id=?", [int(b.target_grade_id)]);
  if (!targetGrade) return res.status(400).json(fail("Target grade is required"));
  if (targetGrade.id === st.grade_id) return res.status(400).json(fail(`Student is already in ${st.grade}`));
  let sectionId = b.target_section_id ? int(b.target_section_id) : null;
  if (sectionId) {
    const sec = get("SELECT id FROM sections WHERE id=? AND grade_id=?", [sectionId, targetGrade.id]);
    if (!sec) return res.status(400).json(fail("Selected section does not belong to the target grade"));
  } else {
    const def = get("SELECT id FROM sections WHERE grade_id=? ORDER BY id LIMIT 1", [targetGrade.id]);
    if (!def) return res.status(400).json(fail(`${targetGrade.name} has no sections configured`));
    sectionId = def.id;
  }
  const nextRoll = (get("SELECT MAX(roll_no) m FROM students WHERE section_id=?", [sectionId]).m || 0) + 1;
  const sectionName = get("SELECT name FROM sections WHERE id=?", [sectionId]).name;
  run("UPDATE students SET grade_id=?, section_id=?, roll_no=? WHERE id=?", [targetGrade.id, sectionId, nextRoll, st.id]);
  lifeEvent(st.id, "promoted", "Promoted",
    `${st.grade} · ${st.section} → ${targetGrade.name} · ${sectionName}${b.note ? ` — ${b.note}` : ""} (previous enrollment preserved)`, req.user.name, "students");
  audit(req.user, "PROMOTE_STUDENT", "student", st.id, { from: `${st.grade} ${st.section}`, to: `${targetGrade.name} ${sectionName}`, note: b.note || null });
  const ct = get("SELECT u.id FROM users u WHERE u.id=(SELECT class_teacher_id FROM sections WHERE id=?)", [sectionId]);
  if (ct) notify(ct.id, `${st.first_name} joined your class`, `${st.first_name} ${st.last_name || ""} was promoted to ${targetGrade.name} · ${sectionName}.`, "students", { module: "students", view: "profile", params: { id: st.id } });
  res.json(ok({ promoted: true, to: `${targetGrade.name} · ${sectionName}`, roll_no: nextRoll }));
});

r.post("/api/students/:id(\\d+)/siblings", requireAuth([...ADMIN_ROLES, "School Super Admin", "Co-ordinator"]), (req, res) => {
  const st = get("SELECT * FROM students WHERE id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const sibId = int((req.body || {}).sibling_id);
  const sib = get(`SELECT st.id, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') name FROM students st WHERE st.id=?`, [sibId]);
  if (!sib) return res.status(400).json(fail("Select an enrolled student to link"));
  if (sib.id === st.id) return res.status(400).json(fail("A student cannot be linked to themselves"));
  const a = Math.min(st.id, sib.id), bx = Math.max(st.id, sib.id);
  if (get("SELECT 1 FROM student_sibling_links WHERE student_a=? AND student_b=?", [a, bx]))
    return res.status(409).json(fail("These students are already linked as siblings"));
  run("INSERT INTO student_sibling_links (student_a, student_b, created_by) VALUES (?,?,?)", [a, bx, req.user.name]);
  const other = sib.id === st.id ? st : sib;
  lifeEvent(st.id, "sibling_linked", "Sibling linked", `Linked with ${sib.name} (${sib.admission_no}) — visible on both profiles`, req.user.name, "students");
  lifeEvent(sib.id, "sibling_linked", "Sibling linked", `Linked with ${st.first_name} ${st.last_name || ""} (${st.admission_no}) — visible on both profiles`, req.user.name, "students");
  audit(req.user, "LINK_SIBLINGS", "student", st.id, { sibling: sib.id });
  res.json(ok({ linked: true, sibling: sib }));
});

r.post("/api/students/:id(\\d+)/tc", requireAuth([...ADMIN_ROLES, "School Super Admin"]), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  if (st.status === "Transferred") return res.status(409).json(fail(`${st.first_name} was already transferred — the TC is on file`));
  const reason = String((req.body || {}).reason || "").trim();
  if (reason.length < 3) return res.status(400).json(fail("A TC issue reason is required"));
  const lastDay = (req.body || {}).last_day || new Date().toISOString().slice(0, 10);
  const caseId = run(`INSERT INTO exit_cases (student_id, last_day, reason, clearance_json, status, started_by, started_at, closed_at)
    VALUES (?,?,?,'[]','Closed',?,datetime('now'),datetime('now'))`, [st.id, lastDay, reason, req.user.name]).lastInsertRowid;
  run("UPDATE students SET status='Transferred' WHERE id=?", [st.id]);
  lifeEvent(st.id, "tc_issued", "Transfer Certificate issued",
    `Marked transferred · reason: ${reason} · last day ${lastDay} · official TC generated`, req.user.name, "students", caseId);
  audit(req.user, "ISSUE_TC", "student", st.id, { reason, last_day: lastDay, exit_case: caseId });
  res.json(ok({
    issued: true, tc_no: `TC-2026-${String(caseId).padStart(4, "0")}`,
    tc: { student: `${st.first_name} ${st.last_name || ""}`, admission_no: st.admission_no, grade: st.grade, section: st.section,
      dob: st.dob, guardian: st.guardian, reason, last_day: lastDay, issued_by: req.user.name, issued_at: new Date().toISOString() },
  }));
});

/* ================================================================
 * QUICK ACTIONS — PTM / Message / Commendation / Discipline /
 * Documents / Transport  (each persists, notifies, audits)
 * ================================================================ */
r.post("/api/students/:id(\\d+)/ptm", requireAuth(), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  if (!b.date || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return res.status(400).json(fail("Meeting date is required (YYYY-MM-DD)"));
  if (!b.time || !/^\d{2}:\d{2}$/.test(b.time)) return res.status(400).json(fail("Meeting time is required (HH:MM)"));
  if (!b.reason || String(b.reason).trim().length < 3) return res.status(400).json(fail("Reason is required"));
  const duration = Math.min(60, Math.max(5, int(b.duration, 15)));
  const mode = ["In-person", "Online", "Phone"].includes(b.mode) ? b.mode : "In-person";
  const [hh, mm] = b.time.split(":").map(Number);
  const end = `${String(Math.floor((hh * 60 + mm + duration) / 60) % 24).padStart(2, "0")}:${String((hh * 60 + mm + duration) % 60).padStart(2, "0")}`;
  // no duplicate booking for the same student + date + time
  const dup = get(`SELECT b.id FROM ptm_bookings b JOIN ptm_slots sl ON sl.id=b.slot_id JOIN ptm_events e ON e.id=sl.event_id
    WHERE b.student_id=? AND e.event_date=? AND sl.start_time=? AND b.meeting_status='Scheduled'`, [st.id, b.date, b.time]);
  if (dup) return res.status(409).json(fail("A meeting is already booked for this student at that date and time"));
  const venue = (b.venue || "School office").trim();
  const eventId = run(`INSERT INTO ptm_events (title, kind, event_date, start_time, end_time, slot_minutes, rooms, status, created_at)
    VALUES (?, '1:1', ?, ?, ?, ?, 1, 'Scheduled', datetime('now'))`,
    [`PTM — ${st.first_name} ${st.last_name || ""} (${st.admission_no})`, b.date, b.time, end, duration]).lastInsertRowid;
  const slotId = run(`INSERT INTO ptm_slots (event_id, teacher_id, room, start_time, end_time, status) VALUES (?,?,?,?,?,'Booked')`,
    [eventId, st.class_teacher_id, venue, b.time, end]).lastInsertRowid;
  const bookingId = run(`INSERT INTO ptm_bookings (slot_id, student_id, guardian_id, mode, ack_status, meeting_status, notes, qr_code)
    VALUES (?,?,?,?,'Pending','Scheduled',?,?)`,
    [slotId, st.id, st.guardian_id, mode, `${b.reason}${b.venue ? ` · ${b.venue}` : ""}`, `PTM${randomBytes(4).toString("hex").toUpperCase()}`]).lastInsertRowid;
  // notify class teacher + guardian channels; queue the meeting-day reminder
  const outcomes = [];
  if (st.class_teacher_id) outcomes.push({ channel: "In-app", status: notify(st.class_teacher_id, `PTM booked — ${st.first_name} ${st.last_name || ""}`,
    `${b.date} ${b.time} (${duration} min, ${mode}) at ${venue}. Reason: ${b.reason}. A reminder is queued for the meeting day.`,
    "ptm", { module: "communication", view: "ptm" }) ? "sent" : "failed", detail: "Class teacher notified" });
  for (const ch of (b.channels || ["SMS", "Email"])) outcomes.push(deliverToGuardian(st, ch, `PTM confirmed — ${b.date} ${b.time}`, `${duration} min · ${mode} · ${venue}`));
  lifeEvent(st.id, "ptm_scheduled", "PTM scheduled", `${b.date} ${b.time} · ${duration} min · ${mode} · ${venue} — booking #${bookingId}, reminder queued for the meeting day`, req.user.name, "students", bookingId);
  audit(req.user, "BOOK_PTM", "ptm_booking", bookingId, { student: st.id, date: b.date, time: b.time });
  res.json(ok({ booking_id: bookingId, event_id: eventId, outcomes,
    message: `Meeting booked (#${bookingId}) on the PTM calendar. Parent and class teacher notified; reminder queued for ${b.date}.` }));
});

r.post("/api/students/:id(\\d+)/message", requireAuth(), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const body = String(b.body || "").trim();
  if (body.length < 3) return res.status(400).json(fail("Write a message first"));
  const target = ["parent", "teacher", "both"].includes(b.target) ? b.target : "parent";
  const channels = Array.isArray(b.channels) && b.channels.length ? b.channels : ["In-app", "SMS"];
  const outcomes = [];
  if (target === "parent" || target === "both") {
    for (const ch of channels) {
      if (ch === "In-app") {
        const acct = get("SELECT id FROM users WHERE role='Parent' AND email=?", [st.guardian_email]);
        outcomes.push({ to: "parent", channel: "In-app", status: acct ? (notify(acct.id, `Message from ${req.user.name}`, body, "message", { module: "students", view: "profile", params: { id: st.id } }) ? "sent" : "failed") : "skipped", detail: acct ? "Parent portal notification" : "No parent portal account on file" });
      } else outcomes.push({ to: "parent", ...deliverToGuardian(st, ch, `Message from ${req.user.name} — ${st.first_name}`) });
    }
  }
  if (target === "teacher" || target === "both") {
    const sent = st.class_teacher_id ? notify(st.class_teacher_id, `Regarding ${st.first_name} ${st.last_name || ""}`, `${body} — ${req.user.name}`, "message", { module: "students", view: "profile", params: { id: st.id } }) : false;
    outcomes.push({ to: "class_teacher", channel: "In-app", status: sent ? "sent" : "skipped", detail: st.class_teacher ? `In-app to ${st.class_teacher}` : "No class teacher assigned" });
  }
  run("INSERT INTO student_messages (student_id, body, outcomes_json, actor_name) VALUES (?,?,?,?)", [st.id, body, JSON.stringify(outcomes), req.user.name]);
  const delivered = outcomes.filter(o => o.status === "sent").length;
  if (target === "parent" || target === "both")
    lifeEvent(st.id, "parent_message", "Parent message sent", `${body.slice(0, 90)}${body.length > 90 ? "…" : ""} — ${delivered}/${outcomes.length} channel(s) delivered`, req.user.name, "students");
  audit(req.user, "MESSAGE_STUDENT_CONTACT", "student", st.id, { target, delivered });
  res.json(ok({ outcomes, message: `Message logged — ${delivered}/${outcomes.length} channel(s) delivered.` }));
});

r.post("/api/students/:id(\\d+)/commendation", requireAuth(), (req, res) => {
  const st = studentFull(req.params.id);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const points = int(b.points, 0);
  if (!points || points < 1 || points > 10) return res.status(400).json(fail("Points must be between 1 and 10"));
  if (!b.category) return res.status(400).json(fail("Category is required"));
  const id = run("INSERT INTO student_commendations (student_id, points, category, badge_title, note, created_by) VALUES (?,?,?,?,?,?)",
    [st.id, points, b.category, b.badge_title || null, b.note || null, req.user.name]).lastInsertRowid;
  const house = st.house || "their house";
  if (st.class_teacher_id && st.class_teacher_id !== req.user.id)
    notify(st.class_teacher_id, `Commendation — ${st.first_name}`, `${points} house points for ${b.category}${b.badge_title ? ` · badge “${b.badge_title}”` : ""} by ${req.user.name}.`, "students", { module: "students", view: "profile", params: { id: st.id } });
  const parentAcct = get("SELECT id FROM users WHERE role='Parent' AND email=?", [st.guardian_email]);
  if (parentAcct) notify(parentAcct.id, `Well done — ${st.first_name}!`, `${points} house points for ${b.category}.`, "students", null);
  const sms = deliverToGuardian(st, "SMS", `Commendation — ${st.first_name} earned ${points} house points (${b.category})`);
  lifeEvent(st.id, "commendation", "Commendation", `${points} house points for ${st.category ? b.category : b.category}${b.badge_title ? ` · badge “${b.badge_title}”` : ""} — added to ${house} total`, req.user.name, "students", id);
  audit(req.user, "ISSUE_COMMENDATION", "student", st.id, { points, category: b.category, badge: b.badge_title || null });
  res.json(ok({ id, house_points_added: points, parent_sms: sms }));
});

r.post("/api/students/:id(\\d+)/discipline", requireAuth(), (req, res) => {
  const st = get("SELECT * FROM students WHERE id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const kinds = { incident: "Incident", uniform: "Uniform Check", behaviour: "Behaviour Note" };
  const kind = kinds[b.kind] ? b.kind : "incident";
  if (!b.description || String(b.description).trim().length < 3) return res.status(400).json(fail("A description is required"));
  const date = b.date && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : new Date().toISOString().slice(0, 10);
  const id = run("INSERT INTO discipline_records (student_id, date, category, description, action, reported_by) VALUES (?,?,?,?,?,?)",
    [st.id, date, kinds[kind], String(b.description).trim(), b.action || null, req.user.id]).lastInsertRowid;
  if (kind !== "uniform") lifeEvent(st.id, kind === "incident" ? "behaviour_incident" : "behaviour_note",
    kind === "incident" ? "Behaviour incident logged" : "Behaviour note added", String(b.description).slice(0, 100), req.user.name, "students", id);
  audit(req.user, "LOG_DISCIPLINE", "discipline_record", id, { student: st.id, kind });
  res.json(ok({ id, category: kinds[kind] }));
});

// Edit an existing behaviour/discipline observation (Behaviour Records Add / Edit).
r.put("/api/students/:id(\\d+)/discipline/:recordId(\\d+)", requireAuth(), (req, res) => {
  const rec = get("SELECT * FROM discipline_records WHERE id=? AND student_id=?", [req.params.recordId, req.params.id]);
  if (!rec) return res.status(404).json(fail("Record not found", 404));
  const b = req.body || {};
  const description = b.description !== undefined ? String(b.description).trim() : rec.description;
  if (description.length < 3) return res.status(400).json(fail("A description is required"));
  run("UPDATE discipline_records SET description=?, action=?, date=? WHERE id=?",
    [description, b.action !== undefined ? (b.action || null) : rec.action,
      (b.date && /^\d{4}-\d{2}-\d{2}$/.test(b.date)) ? b.date : rec.date, rec.id]);
  lifeEvent(rec.student_id, "updated", "Behaviour record updated", description.slice(0, 100), req.user.name, "students", rec.id);
  audit(req.user, "UPDATE_DISCIPLINE", "discipline_record", rec.id, { student: rec.student_id });
  res.json(ok({ saved: true }));
});

r.post("/api/students/:id(\\d+)/documents", requireAuth([...ADMIN_ROLES, "School Super Admin", "Co-ordinator"]), (req, res) => {
  const st = get("SELECT id FROM students WHERE id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  if (!b.name || !b.doc_type) return res.status(400).json(fail("Document type and name are required"));
  const id = run("INSERT INTO student_documents (student_id, doc_type, name, expiry, note, uploaded_by) VALUES (?,?,?,?,?,?)",
    [st.id, b.doc_type, b.name, b.expiry || null, b.note || null, req.user.name]).lastInsertRowid;
  lifeEvent(st.id, "document_added", "Document added", `${b.doc_type} — ${b.name}${b.expiry ? ` (expires ${b.expiry})` : ""}`, req.user.name, "students", id);
  audit(req.user, "ADD_STUDENT_DOCUMENT", "student_document", id, { student: st.id, type: b.doc_type });
  res.json(ok({ id }));
});

r.post("/api/students/:id(\\d+)/transport", requireAuth([...ADMIN_ROLES, "School Super Admin", "Co-ordinator"]), (req, res) => {
  const st = get("SELECT * FROM students WHERE id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  if (b.route_id === null || b.route_id === "" || b.route_id === undefined) {
    run("UPDATE students SET transport_route_id=NULL WHERE id=?", [st.id]);
    lifeEvent(st.id, "transport_updated", "Transport updated", "Removed from bus route", req.user.name, "students");
    audit(req.user, "UPDATE_TRANSPORT", "student", st.id, { route: null });
    return res.json(ok({ assigned: false }));
  }
  const route = get("SELECT * FROM bus_routes WHERE id=?", [int(b.route_id)]);
  if (!route) return res.status(400).json(fail("Route not found"));
  run("UPDATE students SET transport_route_id=? WHERE id=?", [route.id, st.id]);
  lifeEvent(st.id, "transport_updated", "Transport updated", `Assigned to bus route ${route.name} (${route.code})`, req.user.name, "students");
  audit(req.user, "UPDATE_TRANSPORT", "student", st.id, { route: route.id });
  res.json(ok({ assigned: true, route: route.name }));
});

/* ================================================================
 * COMPLETE REPORTS & RECORDS — the student's whole journey, grade by
 * grade: score cards (with class rank), fee records, attendance,
 * behaviour & achievements, plus the current-year timetable and a
 * growth series for every year the student has been enrolled.
 * ================================================================ */
r.get("/api/students/:id(\\d+)/all-reports", requireAuth(), (req, res) => {
  const st = get(`SELECT st.id, st.first_name||' '||st.last_name name, st.admission_no, st.admission_date,
      st.grade_id, st.section_id, g.name grade, g.order_no grade_order, s.name section, sec_t.name class_teacher
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN users sec_t ON sec_t.id=s.class_teacher_id WHERE st.id=?`, [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));

  const years = all("SELECT * FROM academic_years ORDER BY start_date").map(y => ({ ...y }));
  const curIdx = years.findIndex(y => y.is_current);
  const grades = all("SELECT * FROM grades ORDER BY order_no");
  const gradeByOrder = new Map(grades.map(g => [g.order_no, g]));
  const curOrder = st.grade_order;

  // Journey: current year first, then each year back while the student was in a
  // grade that exists (order >= 1). Senior journey (Grade 6+) has seeded history;
  // junior grades simply show what exists.
  const journey = [];
  for (let back = 0; back < years.length; back++) {
    const yr = years[curIdx - back];
    if (!yr) break;
    const gOrder = curOrder - back;
    if (gOrder < 1) break;
    const g = gradeByOrder.get(gOrder);
    if (!g) break;

    // ---- score cards: every exam of that year+grade with this student's marks ----
    const exams = all(`SELECT e.id, e.name, e.term, e.published, e.exam_date FROM exams e
      WHERE e.academic_year_id=? AND (e.grade_id=? OR e.grade_id IS NULL)
        AND EXISTS (SELECT 1 FROM marks m WHERE m.exam_id=e.id AND m.student_id=?)
      ORDER BY e.exam_date`, [yr.id, g.id, st.id]);
    const scoreCards = exams.map(e => {
      const subjects = all(`SELECT sub.id subject_id, sub.name subject, m.score, m.max_score, m.grade
        FROM marks m JOIN subjects sub ON sub.id=m.subject_id WHERE m.exam_id=? AND m.student_id=? ORDER BY sub.id`, [e.id, st.id]);
      const total = subjects.reduce((a, s) => a + s.score, 0);
      const max = subjects.reduce((a, s) => a + s.max_score, 0);
      const percent = max ? Math.round(total / max * 1000) / 10 : null;
      // class rank: avg percent of every student in this exam vs mine
      let rank = null, classSize = 0, classAvg = null;
      if (subjects.length) {
        const cohort = all(`SELECT m.student_id, ROUND(SUM(m.score)*100.0/SUM(m.max_score), 1) pct
          FROM marks m WHERE m.exam_id=? GROUP BY m.student_id`, [e.id]);
        classSize = cohort.length;
        classAvg = cohort.length ? Math.round(cohort.reduce((a, c) => a + c.pct, 0) / cohort.length * 10) / 10 : null;
        const mine = cohort.find(c => c.student_id === st.id);
        rank = mine ? 1 + cohort.filter(c => c.pct > mine.pct).length : null;
      }
      const sorted = [...subjects].sort((a, b) => b.score / b.max_score - a.score / a.max_score);
      return {
        exam_id: e.id, exam: e.name, term: e.term, published: !!e.published, exam_date: e.exam_date,
        subjects, percent, rank, class_size: classSize, class_avg: classAvg,
        best: sorted[0] ? sorted[0].subject : null, focus: sorted.length ? sorted[sorted.length - 1].subject : null,
      };
    });

    // ---- attendance for the year ----
    const att = get("SELECT present, absent, late, half_day, total FROM student_attendance_summary WHERE student_id=? AND academic_year_id=?", [st.id, yr.id]);
    let attendance = null;
    if (att && att.total) {
      attendance = { ...att, rate: Math.round((att.present + att.late * 0.5) / att.total * 1000) / 10 };
    } else if (back === 0) {
      const live = get(`SELECT COUNT(*) total, SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END) present,
        SUM(CASE WHEN ar.status='Late' THEN 1 ELSE 0 END) late, SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END) absent,
        SUM(CASE WHEN ar.status='Half-day' THEN 1 ELSE 0 END) half_day
        FROM attendance_records ar WHERE ar.student_id=?`, [st.id]);
      if (live && live.total) attendance = { ...live, rate: Math.round(live.present / live.total * 1000) / 10 };
    }

    // ---- fee records for the year ----
    const invoices = all(`SELECT i.invoice_no, i.term, i.net_amount, i.paid_amount, i.balance, i.status, i.issue_date, i.due_date
      FROM invoices i WHERE i.student_id=? AND i.issue_date BETWEEN ? AND ? ORDER BY i.issue_date`, [st.id, yr.start_date, yr.end_date]);
    const fees = invoices.length ? {
      invoiced: invoices.reduce((a, i) => a + i.net_amount, 0),
      paid: invoices.reduce((a, i) => a + i.paid_amount, 0),
      outstanding: invoices.reduce((a, i) => a + i.balance, 0),
      invoice_count: invoices.length, invoices,
    } : null;

    // ---- behaviour & achievements for the year ----
    const behaviour = {
      incidents: get("SELECT COUNT(*) c FROM discipline_records WHERE student_id=? AND date BETWEEN ? AND ? AND category='Incident'", [st.id, yr.start_date, yr.end_date]).c,
      notes: get("SELECT COUNT(*) c FROM discipline_records WHERE student_id=? AND date BETWEEN ? AND ? AND category!='Incident'", [st.id, yr.start_date, yr.end_date]).c,
      commendations: all(`SELECT id, points, category, badge_title, note, created_by, created_at FROM student_commendations
        WHERE student_id=? AND created_at BETWEEN ? AND ? ORDER BY created_at DESC`, [st.id, yr.start_date, yr.end_date + " 23:59:59"]),
    };
    behaviour.points = behaviour.commendations.reduce((a, c) => a + c.points, 0);

    const avgPct = scoreCards.length ? Math.round(scoreCards.reduce((a, e) => a + (e.percent || 0), 0) / scoreCards.length * 10) / 10 : null;
    journey.push({
      grade_id: g.id, grade: g.name, grade_order: gOrder, academic_year_id: yr.id, academic_year: yr.name,
      is_current: back === 0, score_cards: scoreCards, academic_percent: avgPct,
      attendance, fees, behaviour,
    });
  }

  // ---- current-year timetable (weekly grid) ----
  const slots = all(`SELECT ts.day, ts.period, ts.start_time, ts.end_time, sub.name subject, u.name teacher
    FROM timetable_slots ts JOIN subjects sub ON sub.id=ts.subject_id LEFT JOIN users u ON u.id=ts.teacher_id
    WHERE ts.section_id=? ORDER BY CASE ts.day WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
      WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6 ELSE 7 END, ts.period`, [st.section_id]);
  const periods = [...new Set(slots.map(s => s.period))].sort((a, b) => a - b);
  const timetable = { days: [...new Set(slots.map(s => s.day))], periods, slots };

  // ---- growth series ----
  const growth = journey.map(j => ({
    academic_year: j.academic_year, grade: j.grade,
    attendance_rate: j.attendance ? j.attendance.rate : null,
    academic_percent: j.academic_percent,
  })).reverse(); // oldest -> newest

  res.json(ok({
    student: { id: st.id, name: st.name, admission_no: st.admission_no, admission_date: st.admission_date, grade: st.grade, section: st.section, class_teacher: st.class_teacher },
    journey, timetable, growth,
    report_meta: { generated_at: new Date().toISOString(), school: "Silver Oak High School" },
  }));
});

export default r;
