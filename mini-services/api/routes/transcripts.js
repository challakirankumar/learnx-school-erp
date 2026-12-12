// Academic Modules (Developer Handoff PDF) — Module A: Student Transcript Generator.
// Eight-screen governed workflow: select student → grade years → validation →
// template/options → preview/remarks → approval chain → generate & issue →
// register & distribute. Official content uses FINAL PUBLISHED MARKS ONLY.
// Serial is allocated once; QR verification is public, minimal and opaque.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, db } from "../lib/db.js";
import crypto from "crypto";

const r = Router();
const j = (s, d) => { try { return JSON.parse(s ?? "null") ?? d; } catch { return d; } };
const REGISTRAR = ["Registrar", "School Admin", "Principal"];
const CHAIN = [
  { sequence: 1, stage: "Class Teacher", roles: ["Teacher", "School Admin"] },
  { sequence: 2, stage: "Registrar/Admin", roles: ["Registrar", "School Admin"] },
  { sequence: 3, stage: "Principal", roles: ["Principal", "School Admin"] },
];

function studentBrief(id) {
  return get(`SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') name, s.gender, s.dob,
    s.nationality, s.status, g.name grade, sec.name section, sec.id section_id, gu.full_name guardian,
    ay.name year_name
    FROM students s JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
    LEFT JOIN guardians gu ON gu.id=s.guardian_id
    LEFT JOIN academic_years ay ON ay.id=2
    WHERE s.id=?`, [id]);
}

// Academic history: enrolled grade-years (academic years), terms, subjects and
// published-mark completeness per year — the transcript's source of truth.
function academicHistory(id) {
  const years = all(`SELECT ay.id, ay.name, ay.is_current,
      (SELECT COUNT(*) FROM marks m JOIN exams e ON e.id=m.exam_id WHERE m.student_id=? AND e.academic_year_id=ay.id) mark_rows,
      (SELECT COUNT(*) FROM marks m JOIN exams e ON e.id=m.exam_id WHERE m.student_id=? AND e.academic_year_id=ay.id AND e.published=1) published_rows
    FROM academic_years ay ORDER BY ay.id`, [id, id]);
  const terms = all(`SELECT e.id, e.name, e.term, e.academic_year_id, e.published, e.exam_date,
      (SELECT COUNT(*) FROM marks m WHERE m.student_id=? AND m.exam_id=e.id) subjects_entered
    FROM exams e ORDER BY e.id`, [id]);
  const subjects = all(`SELECT DISTINCT sub.id, sub.name FROM marks m JOIN subjects sub ON sub.id=m.subject_id
    WHERE m.student_id=? ORDER BY sub.id`, [id]);
  return {
    years: years.map(y => ({ ...y, complete: y.published_rows > 0, has_unpublished: y.mark_rows > y.published_rows })),
    terms, subjects,
  };
}

// Snapshot builder — published marks ONLY (hard boundary: no analytics, no AI,
// no flags ever enter an official transcript payload).
function buildSnapshot(studentId, yearIds) {
  const student = studentBrief(studentId);
  if (!student) return null;
  const years = (yearIds && yearIds.length ? yearIds : all("SELECT id FROM academic_years").map(y => y.id)).map(yid => {
    const ay = get("SELECT * FROM academic_years WHERE id=?", [yid]);
    const terms = all(`SELECT e.id, e.name, e.term, e.published FROM exams e WHERE e.academic_year_id=? AND e.published=1 ORDER BY e.id`, [yid])
      .map(e => {
        const rows = all(`SELECT sub.name subject, m.score, m.max_score, m.grade
          FROM marks m JOIN subjects sub ON sub.id=m.subject_id
          WHERE m.student_id=? AND m.exam_id=? ORDER BY sub.id`, [studentId, e.id]);
        const total = rows.reduce((a, x) => a + x.score, 0);
        const max = rows.reduce((a, x) => a + x.max_score, 0);
        return { exam: e.name, term: e.term, subjects: rows, total, max, percent: max ? Math.round(total / max * 1000) / 10 : null };
      }).filter(t => t.subjects.length > 0);
    const allTerms = all(`SELECT e.name, e.term FROM exams e WHERE e.academic_year_id=? ORDER BY e.id`, [yid]);
    return { year_id: yid, year: ay?.name, terms, exams_in_year: allTerms.length, published_terms: terms.length };
  });
  const flat = years.flatMap(y => y.terms.flatMap(t => t.subjects.map(s => ({ ...s, year: y.year }))));
  const cumTotal = flat.reduce((a, x) => a + x.score, 0);
  const cumMax = flat.reduce((a, x) => a + x.max_score, 0);
  return {
    student,
    years,
    computed: {
      subject_rows: flat.length,
      cumulative_total: cumTotal, cumulative_max: cumMax,
      cumulative_average: cumMax ? Math.round(cumTotal / cumMax * 1000) / 10 : null,
      built_from: "final published marks only",
    },
    template_boundary: "No AI narrative, trend flags or engagement signals are included in official transcripts.",
  };
}

// ---------- 1. Student search (authorized identifiers) ----------
r.get("/api/academics/students", requireAuth(), (req, res) => {
  const q = `%${(req.query.search || "").trim()}%`;
  if (!req.query.search || req.query.search.trim().length < 2) return res.json(ok({ students: [] }));
  const students = all(`SELECT s.id, s.admission_no, s.first_name||' '||COALESCE(s.last_name,'') name,
    g.name grade, sec.name section, s.status, gu.full_name guardian
    FROM students s JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
    LEFT JOIN guardians gu ON gu.id=s.guardian_id
    WHERE (s.first_name LIKE ? OR s.last_name LIKE ? OR s.admission_no LIKE ? OR g.name LIKE ? OR sec.name LIKE ?
      OR (s.first_name||' '||COALESCE(s.last_name,'')) LIKE ?)
      AND s.status IN ('Active','Transferred') ORDER BY s.grade_id, s.roll_no LIMIT 12`,
    [q, q, q, q, q, q]);
  res.json(ok({ students }));
});

// ---------- 2. Academic history ----------
r.get("/api/students/:id/academic-history", requireAuth(), (req, res) => {
  const student = studentBrief(req.params.id);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  res.json(ok({ student, history: academicHistory(student.id) }));
});

// ---------- 3. Validation (blocking errors vs warnings) ----------
r.post("/api/transcripts/validate", requireAuth(), (req, res) => {
  const { student_id, grade_years, template_id } = req.body || {};
  const errors = [], warnings = [];
  const student = studentBrief(student_id);
  if (!student) errors.push({ field: "student_id", level: "blocking", code: "STUDENT_NOT_FOUND", message: "Student not found." });
  // A template is chosen in the next wizard step — only an explicitly supplied
  // unknown/inactive template is blocking here. Draft creation re-validates.
  const tpl = template_id ? get("SELECT * FROM transcript_templates WHERE id=? AND active=1", [template_id]) : null;
  if (template_id && !tpl) errors.push({ field: "template_id", level: "blocking", code: "TEMPLATE_INVALID", message: "Selected template is unknown or inactive." });
  if (!template_id) warnings.push({ field: "template_id", level: "warning", code: "TEMPLATE_NEXT_STEP", message: "Choose a versioned template in the next step before the draft is created." });
  if (student && (!Array.isArray(grade_years) || grade_years.length === 0))
    errors.push({ field: "grade_years", level: "blocking", code: "YEARS_REQUIRED", message: "Select at least one academic year to include." });
  if (student && Array.isArray(grade_years) && grade_years.length) {
    const hist = academicHistory(student.id);
    for (const yid of grade_years) {
      const y = hist.years.find(x => x.id === yid);
      if (!y) { errors.push({ field: "grade_years", level: "blocking", code: "YEAR_UNKNOWN", message: `Unknown academic year #${yid}.` }); continue; }
      if (y.published_rows === 0)
        errors.push({ field: "grade_years", level: "blocking", code: "NO_PUBLISHED_MARKS", message: `${y.name}: no published marks on record — official transcripts use final published marks only.` });
      if (y.has_unpublished)
        warnings.push({ field: "grade_years", level: "warning", code: "UNPUBLISHED_TERMS", message: `${y.name}: some terms are not yet published and will be excluded.` });
    }
    if (!student.nationality) warnings.push({ field: "identity", level: "warning", code: "IDENTITY_FIELD_MISSING", message: "Student nationality is missing — required by MOE-aligned templates." });
    if (!student.dob) warnings.push({ field: "identity", level: "warning", code: "IDENTITY_FIELD_MISSING", message: "Student date of birth is missing." });
    if (student.status !== "Active")
      warnings.push({ field: "student", level: "warning", code: "NOT_ACTIVE", message: `Student status is ${student.status} — confirm this transcript copy type is correct.` });
  }
  res.json(ok({ valid: errors.length === 0, errors, warnings }));
});

// ---------- 4. Drafts ----------
r.post("/api/transcripts/drafts", requireAuth(), (req, res) => {
  const { student_id, grade_years, template_id, purpose, copy_type, language, orientation, marks_display } = req.body || {};
  // Re-validate server-side (never trust only the browser)
  const chk = buildSnapshot(student_id, grade_years);
  if (!chk) return res.status(404).json(fail("Student not found", 404));
  const hist = academicHistory(student_id);
  const bad = (grade_years || []).some(yid => !(hist.years.find(y => y.id === yid)?.published_rows > 0));
  if (bad) return res.status(400).json(fail("Selected years contain no published marks — validation failed."));
  const tpl = get("SELECT * FROM transcript_templates WHERE id=? AND active=1", [template_id]);
  if (!tpl) return res.status(400).json(fail("Template is required."));
  const info = run(`INSERT INTO transcript_documents
    (student_id, template_id, purpose, copy_type, language, orientation, marks_display, grade_years_json, snapshot_json, status, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,'Draft',?)`,
    [student_id, template_id, purpose || "University Admission", copy_type || "Official",
      language || "English", orientation || tpl.orientation, marks_display || tpl.marks_display,
      JSON.stringify(grade_years || []), JSON.stringify(chk), req.user.id]);
  const doc = get("SELECT * FROM transcript_documents WHERE id=?", [info.lastInsertRowid]);
  audit(req.user, "TRANSCRIPT_DRAFT_CREATE", "transcript", doc.id, { student_id, template: tpl.code + " v" + tpl.version });
  res.json(ok({ document: docView(doc.id) }));
});

function docView(id) {
  const d = get(`SELECT d.*, t.code tpl_code, t.name tpl_name, t.version tpl_version,
      s.first_name||' '||COALESCE(s.last_name,'') student_name, s.admission_no, g.name grade, sec.name section
    FROM transcript_documents d
    JOIN transcript_templates t ON t.id=d.template_id
    JOIN students s ON s.id=d.student_id JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
    WHERE d.id=?`, [id]);
  if (!d) return null;
  const approvals = all("SELECT * FROM transcript_approvals WHERE document_id=? ORDER BY sequence", [id]);
  const issue = get("SELECT * FROM transcript_issues WHERE document_id=? ORDER BY id DESC LIMIT 1", [id]);
  const deliveries = all("SELECT * FROM transcript_deliveries WHERE document_id=? ORDER BY id DESC", [id]);
  return {
    id: d.id, status: d.status, purpose: d.purpose, copy_type: d.copy_type, language: d.language,
    orientation: d.orientation, marks_display: d.marks_display, remarks: d.remarks,
    grade_years: j(d.grade_years_json, []), snapshot: j(d.snapshot_json, null),
    template: { id: d.template_id, code: d.tpl_code, name: d.tpl_name, version: d.tpl_version },
    student: { id: d.student_id, name: d.student_name, admission_no: d.admission_no, grade: d.grade, section: d.section },
    approvals, issue: issue ? { ...issue, attestation: j(issue.attestation_json, null), verify_url: null } : null,
    deliveries, supersedes_id: d.supersedes_id || null,
    created_at: d.created_at, updated_at: d.updated_at,
  };
}

// Templates list (for the options step) — registered BEFORE /:id so "templates"
// is never captured as an :id parameter.
r.get("/api/transcripts/templates", requireAuth(), (req, res) => {
  res.json(ok({ templates: all("SELECT * FROM transcript_templates WHERE active=1 ORDER BY id") }));
});

r.get("/api/transcripts/:id", requireAuth(), (req, res) => {
  const v = docView(req.params.id);
  if (!v) return res.status(404).json(fail("Transcript not found", 404));
  if (v.issue) v.issue.verify_url = `/verify/transcript/${v.issue.qr_token}`;
  res.json(ok({ document: v }));
});

// ---------- 5. Options / remarks update (draft only) ----------
r.post("/api/transcripts/:id/options", requireAuth(), (req, res) => {
  const d = get("SELECT * FROM transcript_documents WHERE id=?", [req.params.id]);
  if (!d) return res.status(404).json(fail("Transcript not found", 404));
  if (d.status !== "Draft" && d.status !== "Rejected") return res.status(409).json(fail("Options can only be changed on a draft."));
  const { template_id, purpose, copy_type, language, orientation, marks_display, remarks } = req.body || {};
  if (template_id) {
    const tpl = get("SELECT * FROM transcript_templates WHERE id=? AND active=1", [template_id]);
    if (!tpl) return res.status(400).json(fail("Unknown template."));
    run("UPDATE transcript_documents SET template_id=?, orientation=COALESCE(?,?), marks_display=COALESCE(?,?) WHERE id=?",
      [template_id, orientation, tpl.orientation, marks_display, tpl.marks_display, d.id]);
  }
  run(`UPDATE transcript_documents SET purpose=COALESCE(?,purpose), copy_type=COALESCE(?,copy_type),
    language=COALESCE(?,language), remarks=?, updated_at=datetime('now') WHERE id=?`,
    [purpose, copy_type, language, remarks ?? d.remarks, d.id]);
  audit(req.user, "TRANSCRIPT_OPTIONS_UPDATE", "transcript", d.id, { template_id, purpose, copy_type });
  res.json(ok({ document: docView(d.id) }));
});

// ---------- 6. Preview (no issuance side effects) ----------
r.post("/api/transcripts/:id/preview", requireAuth(), (req, res) => {
  const d = get("SELECT * FROM transcript_documents WHERE id=?", [req.params.id]);
  if (!d) return res.status(404).json(fail("Transcript not found", 404));
  const snap = j(d.snapshot_json, null);
  if (!snap) return res.status(409).json(fail("Draft has no calculation snapshot — recreate the draft."));
  res.json(ok({
    preview: snap,
    render: {
      profile: "PDF/A-2b", page: snap.student?.name ? "A4 " + (d.orientation || "Portrait") : "A4",
      note: "Faithful preview of the official document. Rendered only from the stored calculation snapshot of final published marks.",
    },
  }));
});

// ---------- 7. Approval chain (submit / approve / reject / send back) ----------
r.post("/api/transcripts/:id/approvals", requireAuth(), (req, res) => {
  const d = get("SELECT * FROM transcript_documents WHERE id=?", [req.params.id]);
  if (!d) return res.status(404).json(fail("Transcript not found", 404));
  const { action, comment } = req.body || {};
  const existing = all("SELECT * FROM transcript_approvals WHERE document_id=? ORDER BY sequence", [d.id]);

  if (action === "submit") {
    if (d.status !== "Draft" && d.status !== "Rejected") return res.status(409).json(fail(`Cannot submit a document in status ${d.status}.`));
    if (existing.length) run("DELETE FROM transcript_approvals WHERE document_id=?", [d.id]);
    for (const st of CHAIN) {
      run("INSERT INTO transcript_approvals (document_id, sequence, stage, approver_role, decision) VALUES (?,?,?,?,'Pending')",
        [d.id, st.sequence, st.stage, st.roles.join("/")]);
    }
    run("UPDATE transcript_documents SET status='Pending Approval', updated_at=datetime('now') WHERE id=?", [d.id]);
    audit(req.user, "TRANSCRIPT_SUBMIT_APPROVAL", "transcript", d.id, { chain: CHAIN.map(c => c.stage) });
    return res.json(ok({ document: docView(d.id) }));
  }

  if (!["approve", "reject", "send_back"].includes(action)) return res.status(400).json(fail("action must be submit, approve, reject or send_back"));
  if (d.status !== "Pending Approval") return res.status(409).json(fail(`Document is not awaiting approvals (status: ${d.status}).`));
  const current = existing.find(a => a.decision === "Pending");
  if (!current) return res.status(409).json(fail("No pending approval stage."));
  const stage = CHAIN.find(c => c.sequence === current.sequence);
  const override = !stage.roles.includes(req.user.role);
  if (override && req.user.role !== "School Admin")
    return res.status(403).json(fail(`Stage ${current.stage} must be decided by: ${stage.roles.join(" or ")}.`, 403));
  if ((action === "reject" || action === "send_back") && !comment)
    return res.status(400).json(fail("A comment/reason is required to reject or send back."));

  const decision = action === "approve" ? "Approved" : action === "reject" ? "Rejected" : "Sent Back";
  run(`UPDATE transcript_approvals SET decision=?, comment=?, approver_id=?, approver_name=?, decided_at=datetime('now') WHERE id=?`,
    [decision, comment ? (override ? `${comment} (policy-controlled override by School Super Admin)` : comment) : (override ? "Policy-controlled override by School Super Admin" : null),
      req.user.id, req.user.name, current.id]);

  if (action === "approve") {
    const allRows = all("SELECT * FROM transcript_approvals WHERE document_id=? ORDER BY sequence", [d.id]);
    const fully = allRows.every(a => a.decision === "Approved");
    run(`UPDATE transcript_documents SET status=?, updated_at=datetime('now') WHERE id=?`, [fully ? "Approved" : "Pending Approval", d.id]);
  } else if (action === "reject") {
    run(`UPDATE transcript_documents SET status='Rejected', updated_at=datetime('now') WHERE id=?`, [d.id]);
  } else {
    run("DELETE FROM transcript_approvals WHERE document_id=?", [d.id]);
    run(`UPDATE transcript_documents SET status='Draft', updated_at=datetime('now') WHERE id=?`, [d.id]);
  }
  audit(req.user, `TRANSCRIPT_${action.toUpperCase()}`, "transcript", d.id, { stage: current.stage, override, comment: comment || null });
  res.json(ok({ document: docView(d.id) }));
});

// ---------- 8. Generate & issue (transactional, serial once, QR token) ----------
r.post("/api/transcripts/:id/issue", requireAuth(REGISTRAR), (req, res) => {
  const d = get("SELECT * FROM transcript_documents WHERE id=?", [req.params.id]);
  if (!d) return res.status(404).json(fail("Transcript not found", 404));
  if (d.status === "Issued") return res.status(409).json(fail(`Already issued with serial ${d.serial}.`, 409));
  if (d.status !== "Approved") return res.status(409).json(fail("Issue is blocked until every required approval is Approved (current status: " + d.status + ")."));

  // Hard gate: re-check the approval chain inside the issue path.
  const approvals = all("SELECT * FROM transcript_approvals WHERE document_id=? ORDER BY sequence", [d.id]);
  if (approvals.length !== CHAIN.length || approvals.some(a => a.decision !== "Approved"))
    return res.status(409).json(fail("Required approvals are pending — issuance is blocked."));

  // Re-verify marks are still published (source of truth unchanged since snapshot).
  const hist = academicHistory(d.student_id);
  const years = j(d.grade_years_json, []);
  for (const yid of years) {
    const y = hist.years.find(x => x.id === yid);
    if (!y || y.published_rows === 0) return res.status(409).json(fail("Source marks changed — a selected year no longer has published marks. Validate again."));
  }

  const yearName = (get("SELECT name FROM academic_years WHERE id=?", [years[0]])?.name) || "2026-27";
  const serial = (() => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const n = (get("SELECT COUNT(*) c FROM transcript_issues").c) + 1 + attempt;
      const s = `SOHS/TRN/${yearName}/${String(n).padStart(5, "0")}`;
      if (!get("SELECT id FROM transcript_issues WHERE serial=?", [s])) return s;
    }
    return `SOHS/TRN/${yearName}/${Date.now()}`;
  })();
  const token = crypto.randomBytes(20).toString("hex");
  try {
    run("INSERT INTO transcript_issues (document_id, serial, qr_token, status, issued_by, issued_by_name) VALUES (?,?,?,'Active',?,?)",
      [d.id, serial, token, req.user.id, req.user.name]);
  } catch (e) {
    return res.status(409).json(fail("Issue already recorded for this document.", 409));
  }
  run(`UPDATE transcript_documents SET status='Issued', serial=?, qr_token=?, updated_at=datetime('now') WHERE id=?`, [serial, token, d.id]);
  audit(req.user, "TRANSCRIPT_ISSUE", "transcript", d.id, { serial, copy_type: d.copy_type, purpose: d.purpose });
  const v = docView(d.id);
  v.issue.verify_url = `/verify/transcript/${token}`;
  res.json(ok({ document: v, issued: { serial, qr_token: token, verify_url: `/verify/transcript/${token}` } }));
});

// ---------- Issue register ----------
r.get("/api/transcripts", requireAuth(), (req, res) => {
  const search = `%${req.query.search || ""}%`;
  let where = "1=1", params = [];
  if (req.query.status) { where += " AND d.status=?"; params.push(req.query.status); }
  if (req.query.search) {
    where += ` AND (d.serial LIKE ? OR s.first_name||' '||COALESCE(s.last_name,'') LIKE ? OR s.admission_no LIKE ?)`;
    params.push(search, search, search);
  }
  const rows = all(`SELECT d.id, d.status, d.serial, d.copy_type, d.purpose, d.language, d.created_at, d.updated_at,
      s.first_name||' '||COALESCE(s.last_name,'') student_name, s.admission_no, g.name grade, sec.name section,
      i.qr_token, i.status issue_status, i.issued_at, i.issued_by_name, i.attestation_json,
      (SELECT COUNT(*) FROM transcript_deliveries dl WHERE dl.document_id=d.id) deliveries
    FROM transcript_documents d
    JOIN students s ON s.id=d.student_id JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
    LEFT JOIN transcript_issues i ON i.document_id=d.id
    WHERE ${where} ORDER BY d.id DESC LIMIT 100`, params)
    .map(x => ({ ...x, attestation: j(x.attestation_json, null), verify_url: x.qr_token ? `/verify/transcript/${x.qr_token}` : null }));
  res.json(ok({ register: rows, generated_at: new Date().toISOString() }));
});

// ---------- 9. Register & distribute ----------
r.post("/api/transcripts/:id/deliveries", requireAuth(REGISTRAR), (req, res) => {
  const d = get("SELECT * FROM transcript_documents WHERE id=?", [req.params.id]);
  if (!d || d.status !== "Issued") return res.status(409).json(fail("Deliveries are only possible for issued transcripts."));
  const { recipient, channel, detail } = req.body || {};
  const RECIPIENTS = ["Parent", "Class Teacher", "Principal", "Student"];
  const CHANNELS = ["Email", "Parent Portal", "Print", "Internal Mail"];
  if (!RECIPIENTS.includes(recipient)) return res.status(400).json(fail(`recipient must be one of ${RECIPIENTS.join(", ")}`));
  if (!CHANNELS.includes(channel)) return res.status(400).json(fail(`channel must be one of ${CHANNELS.join(", ")}`));
  run("INSERT INTO transcript_deliveries (document_id, recipient, channel, status, detail, created_by) VALUES (?,?,?,?,?,?)",
    [d.id, recipient, channel, "Delivered", detail || null, req.user.id]);
  audit(req.user, "TRANSCRIPT_DELIVERY", "transcript", d.id, { recipient, channel, serial: d.serial });
  res.json(ok({ document: docView(d.id) }));
});

r.post("/api/transcripts/:id/attestation", requireAuth(REGISTRAR), (req, res) => {
  const issue = get("SELECT * FROM transcript_issues WHERE document_id=? ORDER BY id DESC LIMIT 1", [req.params.id]);
  if (!issue) return res.status(409).json(fail("Only issued transcripts can carry a ministry attestation record."));
  const { attested_by, reference_no, attestation_date, notes } = req.body || {};
  if (!attested_by || !reference_no) return res.status(400).json(fail("attested_by and reference_no are required."));
  const att = { attested_by, reference_no, attestation_date: attestation_date || new Date().toISOString().slice(0, 10), notes: notes || null, recorded_by: req.user.name, recorded_at: new Date().toISOString() };
  run("UPDATE transcript_issues SET attestation_json=? WHERE id=?", [JSON.stringify(att), issue.id]);
  audit(req.user, "TRANSCRIPT_ATTESTATION", "transcript", req.params.id, { reference_no, serial: issue.serial });
  res.json(ok({ attestation: att }));
});

// Corrections supersede the old record — an issued PDF is never silently changed.
r.post("/api/transcripts/:id/reissue", requireAuth(REGISTRAR), (req, res) => {
  const d = get("SELECT * FROM transcript_documents WHERE id=?", [req.params.id]);
  if (!d || d.status !== "Issued") return res.status(409).json(fail("Only issued transcripts can be reissued."));
  const reason = (req.body || {}).reason;
  if (!reason) return res.status(400).json(fail("A correction reason is required for reissue."));
  const info = run(`INSERT INTO transcript_documents
    (student_id, template_id, purpose, copy_type, language, orientation, marks_display, grade_years_json, snapshot_json, remarks, status, supersedes_id, created_by)
    SELECT student_id, template_id, purpose, 'Duplicate', language, orientation, marks_display, grade_years_json, snapshot_json,
      ?, 'Draft', ?, ? FROM transcript_documents WHERE id=?`,
    [`Reissue of ${d.serial}: ${reason}`, d.id, req.user.id, d.id]);
  run("UPDATE transcript_issues SET status='Superseded' WHERE document_id=?", [d.id]);
  run(`UPDATE transcript_documents SET status='Superseded', updated_at=datetime('now') WHERE id=?`, [d.id]);
  audit(req.user, "TRANSCRIPT_REISSUE", "transcript", d.id, { reason, new_draft: Number(info.lastInsertRowid) });
  res.json(ok({ document: docView(Number(info.lastInsertRowid)) }));
});

r.post("/api/transcripts/:id/revoke", requireAuth(REGISTRAR), (req, res) => {
  const reason = (req.body || {}).reason;
  if (!reason) return res.status(400).json(fail("A revocation reason is required."));
  const issue = get("SELECT * FROM transcript_issues WHERE document_id=? ORDER BY id DESC LIMIT 1", [req.params.id]);
  if (!issue) return res.status(409).json(fail("No issued record to revoke."));
  run("UPDATE transcript_issues SET status='Revoked' WHERE id=?", [issue.id]);
  audit(req.user, "TRANSCRIPT_REVOKE", "transcript", req.params.id, { reason, serial: issue.serial });
  res.json(ok({ revoked: true, serial: issue.serial }));
});

// ---------- Public QR verification (outside the authenticated shell) ----------
// Returns the MINIMUM needed to validate authenticity. No marks, no IDs.
r.get("/api/public/transcript-verification/:token", (req, res) => {
  const issue = get(`SELECT i.*, s.first_name||' '||COALESCE(s.last_name,'') student_name
    FROM transcript_issues i JOIN students s ON s.id=(SELECT student_id FROM transcript_documents WHERE id=i.document_id)
    WHERE i.qr_token=?`, [req.params.token]);
  if (!issue) return res.json(ok({ valid: false, status: "Not found", message: "No transcript matches this verification code." }));
  const active = issue.status === "Active";
  res.json(ok({
    valid: active,
    status: active ? "Valid" : issue.status,
    serial: issue.serial,
    issued_on: (issue.issued_at || "").slice(0, 10),
    student_name: issue.student_name,
    school: "Silver Oak High School",
    message: active ? "This transcript was issued by Silver Oak High School and is currently valid."
      : `This transcript record is ${issue.status.toLowerCase()} — contact the school registrar.`,
  }));
});

export default r;
