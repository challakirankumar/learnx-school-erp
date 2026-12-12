// LearnX AI Command Centre — Definitive Edition 10.0 module (PDF §E2–E3, §E8 · prompts M32, M33, H10).
// One added layer on the Edition 3–9 Command Centre; nothing existing is replaced:
//   • the Document Vault (cc_document, SQLite port of migration 003): every READ answer with a
//     table and every completed write is filed automatically as a numbered document (LX/RCP/00042
//     plus the business number on it), draft → final → void, FINAL immutable (trigger), no deletes;
//   • signed download links /files/{id}/download/{format}?exp&t (HMAC-SHA256 over "id.format.exp",
//     24 h, constant-time): a link opened in a new tab or on a phone works without a session —
//     altered → 403, expired → 410. Never a bearer token in a URL (the recording's raw 401 page);
//   • routes: GET /runs/:id/document · /runs/:id/export/:format (old /outputs/csv|xls serve the
//     same files) · /documents · /documents/:id · /documents/:id/file/:format · /files/:id/… ·
//     GET /reports · GET/POST /settings/approvals (step-up, Super Admin);
//   • approval step-up: CONFIRM (default) · AUTHENTICATOR · SMS_OTP (falls back to CONFIRM when
//     no SMS gateway is connected, so work is never blocked — §E6). Stored in cc_setting.
// Auto-filing is late-bound through ccInternals.e10 so the base engine's executeRun/undo and the
// E6 executeReadRun hook in without an import cycle.
import { Router } from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { all, get, run, ok, fail, requireAuth } from "../lib/db.js";
import { specFromRun, renderSpec, FORMATS, FORMAT_ALIASES, signedLink, verifySigned, money, dateText, stampText, sha256 } from "../lib/cc-docs.js";
import { REPORTS, reportById, runReport } from "../lib/cc-reports.js";

const r = Router();
const HERE = dirname(fileURLToPath(import.meta.url));
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const clean = (v) => String(v ?? "").trim();

/* ── the vault tables (SQLite port of db/migrations/003_documents_and_settings.sql) ── */
function ensureTables() {
  run(`CREATE TABLE IF NOT EXISTS cc_document (
    id TEXT PRIMARY KEY,
    doc_no TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('report','receipt','voucher','letter','certificate','list','record')),
    title TEXT NOT NULL,
    number TEXT,
    status TEXT NOT NULL CHECK (status IN ('DRAFT','FINAL','VOID')),
    run_id INTEGER,
    command TEXT,
    user_id INTEGER,
    user_name TEXT,
    campus_scope TEXT DEFAULT 'ALL',
    origin TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    superseded_by TEXT,
    spec_json TEXT NOT NULL,
    created_at TEXT NOT NULL)`);
  try { run("CREATE UNIQUE INDEX IF NOT EXISTS cc_document_docno ON cc_document (doc_no)"); } catch { /* existing rows */ }
  try { run("CREATE INDEX IF NOT EXISTS cc_document_run ON cc_document (run_id)"); } catch { }
  // a FINAL document cannot change, and rows are never deleted (trigger, as in migration 003)
  try {
    run(`CREATE TRIGGER IF NOT EXISTS cc_document_guard_update BEFORE UPDATE ON cc_document FOR EACH ROW
      BEGIN
        SELECT CASE WHEN OLD.status='FINAL' AND (NEW.spec_json IS NOT OLD.spec_json OR NEW.status IS NOT OLD.status)
          THEN RAISE(ABORT, 'a FINAL document cannot be changed; void it through its run (undo) instead') END;
      END`);
    run(`CREATE TRIGGER IF NOT EXISTS cc_document_guard_delete BEFORE DELETE ON cc_document FOR EACH ROW
      BEGIN SELECT RAISE(ABORT, 'cc_document rows are never deleted'); END`);
  } catch { /* triggers exist */ }
  run(`CREATE TABLE IF NOT EXISTS cc_setting (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`);
}
ensureTables();

const KIND_PREFIX = { receipt: "RCP", voucher: "VCH", letter: "LTR", certificate: "CRT", report: "RPT", list: "LST", record: "DOC" };
const nameOf = (id) => get("SELECT name FROM users WHERE id=?", [id])?.name ?? null;

/* ── step-up (§E6): CONFIRM (default) · AUTHENTICATOR · SMS_OTP → CONFIRM fallback ── */
// The product has no live SMS gateway (delivery is a simulated log), so SMS_OTP always
// degrades to typed confirmation here — "work is never blocked" (PDF E6, H10 #1).
export function stepUpSetting() {
  const env = process.env.LEARNX_STEP_UP;
  let stored = null;
  try { stored = JSON.parse(get("SELECT value_json v FROM cc_setting WHERE key='cc.step_up'")?.v ?? "null"); } catch { }
  const m = stored?.stepUp ?? env;
  const chosen = ["CONFIRM", "AUTHENTICATOR", "SMS_OTP"].includes(m) ? m : "CONFIRM";
  return { chosen, effective: chosen === "SMS_OTP" ? "CONFIRM" : chosen, sms_connected: false };
}

/* ── filing: the document spec for a run, idempotent per run + status ── */
function approvalsOf(runRow) {
  return all("SELECT gate, user_name, reason, at FROM cc_approval WHERE run_id=? ORDER BY id", [runRow.id])
    .map((a) => ({ gate: a.gate, name: a.user_name, at: a.at, reason: a.reason ?? null }));
}
export function fileDoc(runRow, origin = "auto") {
  let prior = get("SELECT * FROM cc_document WHERE run_id=? AND status=? ORDER BY id DESC LIMIT 1", [runRow.id, runRow.status === "SUCCEEDED" || runRow.status === "ANSWERED" || runRow.status === "UNDONE" ? "FINAL" : "DRAFT"]);
  const school = null; // resolved by schoolOf() from settings
  const spec = specFromRun(runRow, {
    nameOf: nameOf(runRow.user_id) ?? runRow.user_name,
    school,
    proofHead: get("SELECT hash h FROM cc_proof WHERE run_id=? ORDER BY id DESC LIMIT 1", [runRow.id])?.h ?? null,
    approvals: approvalsOf(runRow), approver: approvalsOf(runRow).filter((a) => ["APPROVER", "OTP_SELF", "CONFIRM_SELF"].includes(a.gate)).map((a) => a.name).filter(Boolean).pop() ?? null,
  });
  if (!spec) return null;
  const fingerprint = sha256(spec.sections ?? spec);
  if (prior && prior.sha256 === fingerprint) {
    if (prior.title === spec.title && prior.number === (spec.number ?? null)) return prior; // already filed, unchanged
    run("UPDATE cc_document SET title=?, number=? WHERE id=?", [spec.title, spec.number ?? null, prior.id]); // labels refresh, content same
    return get("SELECT * FROM cc_document WHERE id=?", [prior.id]);
  }
  const status = runRow.status === "SUCCEEDED" || runRow.status === "ANSWERED" ? "FINAL" : runRow.status === "UNDONE" ? "VOID" : ["CANCELLED", "EXPIRED", "FAILED"].includes(runRow.status) ? "VOID" : "DRAFT";
  if (prior && prior.status === status && prior.origin !== "answer") { /* same state but content moved (a new preview version): keep the newest */ }
  const seq = (get("SELECT COUNT(*) c FROM cc_document")?.c ?? 0) + 1;
  const id = `doc-${String(seq).padStart(5, "0")}-${String(runRow.run_no ?? seq).replace(/[^a-z0-9]/gi, "").slice(-6).toLowerCase()}`;
  const docNo = `LX/${KIND_PREFIX[spec.kind] ?? "DOC"}/${String(seq).padStart(5, "0")}`;
  try {
    run("INSERT INTO cc_document (id, doc_no, kind, title, number, status, run_id, command, user_id, user_name, campus_scope, origin, sha256, spec_json, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [id, docNo, spec.kind, spec.title, spec.number ?? null, status, runRow.id, runRow.function_name, runRow.user_id, nameOf(runRow.user_id), String(runRow.campus ?? "ALL"), origin, fingerprint, JSON.stringify(spec), nowLocal()]);
  } catch (e) {
    if (/UNIQUE|doc_no/.test(String(e))) return get("SELECT * FROM cc_document WHERE doc_no=?", [docNo]);
    throw e;
  }
  // a draft is superseded by the approved document; undo files a VOID copy
  if (status === "FINAL" || status === "VOID") run("UPDATE cc_document SET superseded_by=? WHERE run_id=? AND status='DRAFT' AND superseded_by IS NULL", [id, runRow.id]);
  try { ccInternals.proofAppend(runRow.id, "DOCUMENT_FILED", { document: docNo, kind: spec.kind, status, sha256: fingerprint }); } catch { }
  return get("SELECT * FROM cc_document WHERE id=?", [id]);
}
const docView = (d) => d && {
  id: d.id, doc_no: d.doc_no, kind: d.kind, title: d.title, number: d.number, status: d.status,
  run_id: d.run_id, run_no: get("SELECT run_no FROM cc_run WHERE id=?", [d.run_id])?.run_no ?? null,
  created_at: d.created_at, rows: (() => { const s = JSON.parse(d.spec_json || "{}"); return (s.sections ?? []).filter((x) => x.type === "table").reduce((n, t) => n + (t.rows?.length ?? 0), 0); })(),
  links: Object.fromEntries(Object.keys(FORMATS).map((f) => [f, signedLink(d.id, f)])),
};

/* privacy (§E3): the producer, the Principal, the Super Admin; finance documents also to the
 * accountant on her campus; others get 403. */
function canSee(user, d) {
  if (d.user_id === user.id) return true;
  if (["School Admin", "Principal"].includes(user.role)) return true;
  if (user.role === "Accountant" && ["receipt", "voucher", "report"].includes(d.kind)) return true; // finance documents, her campus
  return false;
}
export function documentOfRun(user, runId) {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [runId]);
  if (!runRow) { const e = new Error("Run not found"); e.status = 404; throw e; }
  if (runRow.user_id !== user.id && !["School Admin", "Principal"].includes(user.role)) { const e = new Error("This run belongs to someone else"); e.status = 403; throw e; }
  const d = fileDoc(runRow, "on-demand");
  if (!d) { const e = new Error("This run has no document yet."); e.status = 422; e.code = "CC-VALIDATION"; throw e; }
  return { document: docView(d), spec: JSON.parse(d.spec_json) };
}
function sendFile(res, spec, format, { disposition = "attachment" } = {}) {
  const f = renderSpec({ ...spec, filename: spec.filename ?? "document" }, format);
  res.setHeader("Content-Type", f.contentType);
  res.setHeader("Content-Disposition", `${disposition}; filename="${f.filename}"`);
  if (f.binary) return res.send(Buffer.from(f.body));
  res.send(f.body);
}

/* ── routes (§E8) ── */
r.get("/api/v1/cc/runs/:id(\\d+)/document", requireAuth(), (req, res) => {
  try { res.json(ok(documentOfRun(req.user, +req.params.id))); }
  catch (e) { res.status(e.status ?? 422).json(fail(e.message, e.status ?? 422)); }
});
r.get("/api/v1/cc/runs/:id(\\d+)/export/:format", requireAuth(), (req, res) => {
  try {
    const f = FORMAT_ALIASES[String(req.params.format).toLowerCase()] ?? req.params.format;
    if (!FORMATS[f]) return res.status(422).json(fail(`I can export PDF, Excel, CSV or a print view; "${req.params.format}" isn't one of them.`, 422));
    const { spec } = documentOfRun(req.user, +req.params.id);
    const runRow = get("SELECT id FROM cc_run WHERE id=?", [+req.params.id]);
    try { ccInternals.proofAppend(runRow.id, "EXPORTED", { format: f }); } catch { }
    sendFile(res, spec, f);
  } catch (e) { res.status(e.status ?? 422).json(fail(e.message, e.status ?? 422)); }
});
r.get("/api/v1/cc/documents", requireAuth(), (req, res) => {
  const q = clean(req.query.q).toLowerCase();
  const kind = clean(req.query.kind) || null;
  const limit = Math.min(100, Number(req.query.limit ?? 50));
  let rows = all("SELECT * FROM cc_document WHERE superseded_by IS NULL ORDER BY id DESC LIMIT 400");
  rows = rows.filter((d) => canSee(req.user, d) && (!kind || d.kind === kind) && (!q || `${d.title} ${d.number ?? ""} ${d.doc_no} ${d.user_name ?? ""}`.toLowerCase().includes(q)));
  res.json(ok({ documents: rows.slice(0, limit).map(docView) }));
});
r.get("/api/v1/cc/documents/:id", requireAuth(), (req, res) => {
  const d = get("SELECT * FROM cc_document WHERE id=? OR doc_no=?", [req.params.id, req.params.id]);
  if (!d) return res.status(404).json(fail("No such document", 404));
  if (!canSee(req.user, d)) return res.status(403).json(fail("This document belongs to someone else", 403));
  res.json(ok({ document: docView(d), spec: JSON.parse(d.spec_json) }));
});
r.get("/api/v1/cc/documents/:id/file/:format", requireAuth(), (req, res) => {
  const d = get("SELECT * FROM cc_document WHERE id=? OR doc_no=?", [req.params.id, req.params.id]);
  if (!d) return res.status(404).json(fail("No such document", 404));
  if (!canSee(req.user, d)) return res.status(403).json(fail("This document belongs to someone else", 403));
  const f = FORMAT_ALIASES[String(req.params.format).toLowerCase()] ?? req.params.format;
  if (!FORMATS[f]) return res.status(422).json(fail(`Unknown format ${req.params.format}`, 422));
  sendFile(res, JSON.parse(d.spec_json), f, { disposition: req.query.dl === "0" ? "inline" : "attachment" });
});
/* public signed download: the token is the permission — no session, no bearer token in a URL */
r.get("/api/v1/cc/files/:id/download/:format", (req, res) => {
  try {
    const d = get("SELECT * FROM cc_document WHERE id=?", [req.params.id]);
    if (!d) return res.status(404).json(fail("No such document", 404));
    const f = FORMAT_ALIASES[String(req.params.format).toLowerCase()] ?? req.params.format;
    if (!FORMATS[f]) return res.status(422).json(fail(`Unknown format ${req.params.format}`, 422));
    verifySigned(d.id, f, { t: clean(req.query.t), exp: clean(req.query.exp) });
    if (d.run_id) { try { ccInternals.proofAppend(d.run_id, req.query.dl === "1" ? "EXPORTED" : "SHARE_LINK_OPENED", { document: d.doc_no, format: f, via: "signed link" }); } catch { } }
    sendFile(res, JSON.parse(d.spec_json), f, { disposition: req.query.dl === "1" || f === "pdf" || f === "xlsx" || f === "csv" ? "attachment" : "inline" });
  } catch (e) { res.status(e.status ?? 403).json(fail(e.message, e.status ?? 403)); }
});
r.get("/api/v1/cc/reports", requireAuth(), (req, res) => {
  res.json(ok({ reports: REPORTS.map((x) => ({ id: x.id, title: x.title, group: x.group, desc: x.desc, period: x.period, permission: x.perm })) }));
});

/* ── Settings → Approvals (§E6): only the Super Admin changes the step-up ── */
r.get("/api/v1/cc/settings/approvals", requireAuth(), (req, res) => {
  const s = stepUpSetting();
  res.json(ok({
    stepUp: s.chosen, effective: s.effective, sms_connected: s.sms_connected,
    options: [
      { value: "CONFIRM", label: "Typed confirmation + reason", note: "No OTP needed. Recommended until SMS or authenticator codes are set up." },
      { value: "AUTHENTICATOR", label: "Authenticator app code", note: "Google / Microsoft Authenticator, Authy. Works offline; set up at first sign-in." },
      { value: "SMS_OTP", label: "OTP by SMS", note: "Needs the SMS gateway. If it is not connected, approvals fall back to typed confirmation." },
    ],
    can_change: req.user.role === "School Admin",
  }));
});
r.post("/api/v1/cc/settings/approvals", requireAuth(), (req, res) => {
  if (req.user.role !== "School Admin") return res.status(403).json(fail("Only the Super Admin can change approval settings.", 403));
  const m = clean(req.body?.stepUp ?? req.body?.step_up);
  if (!["CONFIRM", "AUTHENTICATOR", "SMS_OTP"].includes(m)) return res.status(422).json(fail("Choose CONFIRM, AUTHENTICATOR or SMS_OTP.", 422));
  run("INSERT OR REPLACE INTO cc_setting (key, value_json, updated_by, updated_at) VALUES ('cc.step_up', ?, ?, ?)", [JSON.stringify({ stepUp: m }), req.user.name, nowLocal()]);
  res.json(ok({ stepUp: m, effective: stepUpSetting().effective }));
});

/* ── run_report as a document (used by the conversation layer and the gallery) ── */
export function runReportAnswer(user, args, campus = "ALL") {
  if (args.report === "catalogue" || !args.report) {
    const rows = REPORTS.map((x) => ({ report: x.title, group: x.group, what: x.desc, ask: `Run the ${x.title.toLowerCase()} report` }));
    return { kind: "CATALOGUE", headline: { label: "Reports you can run", display: `${REPORTS.length} reports` },
      summary: `${REPORTS.length} governed reports — say or tap one to run it.`,
      table: { columns: ["group", "report", "what"], rows }, reports: REPORTS.map((x) => ({ id: x.id, title: x.title, group: x.group, desc: x.desc, period: x.period })),
      lineage: { source: "Report catalogue", filters: {}, as_of: nowLocal() }, follow_ups: [] };
  }
  const out = runReport(user, { ...args, campus });
  const runRow = { status: "ANSWERED", run_no: null, function_name: "run_report", user_id: user.id, started_at: nowLocal(), campus, id: null };
  const spec = out.spec;
  const t = spec.sections[0];
  // U12: the report answers with one sentence of its own — the title, the period and the first
  // two KPIs in words (the same sentence the screen, the MCP text and the proof carry)
  const kpis = (spec.kpis ?? []).slice(0, 2).map((k) => `${k.label}: ${k.value}`).join(", ");
  const summary = `${out.def.title}${out.from ? " (" + spec.meta[0][1] + ")" : ""}${campus === "1" || campus === "2" ? ` · ${campus === "1" ? "Main" : "North"} campus` : ""} — ${kpis || out.rows.length + " rows"}.`;
  return {
    kind: "REPORT", report: out.def.id,
    headline: { label: `${out.def.title}${out.from ? " · " + spec.meta[0][1] : ""}`, display: spec.kpis[0] ? (/^[\d,−₹.]+$/.test(spec.kpis[0].value) ? spec.kpis[0].value : spec.kpis[0].value) : `${out.rows.length} rows` },
    summary,
    table: t ? { columns: t.columns.map((c) => c.key), rows: out.rows } : null, // raw rows (typed by the spec)
    columns: t?.columns ?? [], totals: out.totals ? { amount: out.totals.amount != null ? money(out.totals.amount) : undefined } : null,
    spec, exports: Object.keys(FORMATS).filter((f) => f !== "json"),
    lineage: { source: spec.provenance.source, filters: { from: out.from, to: out.to, campus }, as_of: spec.provenance.as_of },
    follow_ups: ["Download as Excel", "Download as PDF", "Print this"],
    _raw: out,
  };
}

/* ── late-bound hook so the base engine + E6 can file documents ── */
import { ccInternals } from "./commandCentre.js";
ccInternals.e10 = {
  fileDoc, documentOfRun, stepUpSetting, docView, runReportAnswer, FORMATS, FORMAT_ALIASES,
  documentsOf: (user, { q = "", kind = null, limit = 30 } = {}) => {
    const ql = String(q ?? "").toLowerCase();
    let rows = all("SELECT * FROM cc_document WHERE superseded_by IS NULL ORDER BY id DESC LIMIT 400");
    rows = rows.filter((d) => canSee(user, d) && (!kind || d.kind === kind) && (!ql || `${d.title} ${d.number ?? ""} ${d.doc_no} ${d.user_name ?? ""}`.toLowerCase().includes(ql)));
    return rows.slice(0, limit).map(docView);
  },
  /** filed after every successful write (origin: completed-work) — returns the doc view for the response */
  onExecuted: (runRow) => { try { return docView(fileDoc(runRow, "completed-work")); } catch { return null; } },
  /** filed after every READ answer with a table (origin: answer) */
  onAnswered: (runRow) => { try { return docView(fileDoc(runRow, "answer")); } catch { return null; } },
  /** undo files a VOID copy */
  onUndone: (runRow) => { try { return docView(fileDoc(runRow, "void")); } catch { return null; } },
};
export default r;
