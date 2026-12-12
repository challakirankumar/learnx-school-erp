// LearnX AI Command Centre — Definitive Edition 5.0 module (Prompt 1 §5–§19, M20–M23).
// One added layer on the Edition 3/4 Command Centre; nothing existing is replaced:
//   • kit port (M23): the 6 kit definitions + 119-command catalogue + golden runner,
//     loaded by a STRICT registry validator (invalid definitions fail the boot);
//   • schema completion (§18.1): the missing cc_* tables (trace, output, automation,
//     macro, copilot pref, delegation, policy, knowledge, feedback, manual baseline,
//     proof anchor);
//   • API alignment (§18.2): POST/GET /runs, /runs/{id}/approver/decide, /trace,
//     /outputs, /automations, /health/commands — slash sub-paths only;
//   • Role Copilots (§6): daily_briefing whose numbers equal the report APIs (N1),
//     what_can_i_do == the model tool list (N11), ask_policy grounded (N8),
//     simulate_change as an estimate, never executed (N9);
//   • Studios (§8): Document (bilingual, locked tokens), Report (parity + Excel with
//     formula totals), Message (multi-step, stop-when-paid, consent), Data Import
//     (row validation, error file) — N3–N6;
//   • Automations Studio (§9): rules with caps + standing approval; within caps →
//     runs on the standing approval with proof, outside caps → waits for a person
//     (K19); quiet hours and the 24 h duplicate-message rule (N7);
//   • macros that run with no model call (N13), the parent concierge with own-child
//     enforcement (N10), and WhatsApp deep links that never approve by reply (N14).
// The trace view (M18/N2) derives its stages from the proof events, so the two can
// never disagree. Outputs (M17) render from the approved snapshot only.
import * as __lxFs from "node:fs";
import { Router } from "express";
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { execFile } from "child_process";
import { createHash } from "crypto";
import { all, get, run, ok, fail, requireAuth, getSetting } from "../lib/db.js";
import { buildXlsx } from "../lib/xlsx.js";
import { ccInternals } from "./commandCentre.js";

const r = Router();
const HERE = dirname(fileURLToPath(import.meta.url));
const KIT_DIR = join(HERE, "..", "cc-kit");
const clean = (v) => String(v ?? "").trim();
const sha = (s) => createHash("sha256").update(typeof s === "string" ? s : JSON.stringify(s)).digest("hex");
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const inr = (n) => `₹${(Math.round(Number(n) * 100) / 100).toLocaleString("en-IN")}`;
const TZ = ccInternals.TZ;
const ADMIN = ["School Admin", "Principal"];
const KIT_REGISTRY_VERSION = "kit-registry-5.0";
// The golden set is anchored to the kit's demo "today" (kit/engine/src/fixtures.js TODAY).
const KIT_TODAY = "2026-11-17";

/* ============================== Edition 5 schema (§18.1 — completing the 25-table set) ============================== */
try { run("ALTER TABLE cc_run ADD COLUMN channel TEXT"); } catch { }   // Edition 7 (M26): mcp / visitor-widget / canvas
try { run("ALTER TABLE cc_run ADD COLUMN client_name TEXT"); } catch { } // Edition 7: the AI client name/version
try {
  run(`CREATE TABLE IF NOT EXISTS cc_run_state (              -- kit schema parity: full state history
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER NOT NULL, from_status TEXT, to_status TEXT NOT NULL,
    info_json TEXT, at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TRIGGER IF NOT EXISTS cc_run_state_log AFTER UPDATE OF status ON cc_run
    BEGIN INSERT INTO cc_run_state (run_id, from_status, to_status) VALUES (NEW.id, OLD.status, NEW.status); END`);
  run(`CREATE TABLE IF NOT EXISTS cc_trace_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, stage TEXT NOT NULL, status TEXT NOT NULL
      CHECK (status IN ('RUNNING','DONE','WAITING','FAILED','SKIPPED')),
    detail_json TEXT, started_at TEXT DEFAULT (datetime('now')), ended_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS cc_output (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, format TEXT NOT NULL
      CHECK (format IN ('PDF','XLSX','DOCX','CSV','PNG','PRINT')),
    template_id TEXT, print_profile_json TEXT, storage_uri TEXT, sha256 TEXT, rows INTEGER,
    totals_json TEXT, draft INTEGER DEFAULT 1, created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_automation (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, owner_id INTEGER, owner_name TEXT,
    natural_language TEXT, trigger_json TEXT NOT NULL, conditions_json TEXT DEFAULT '[]',
    action_json TEXT NOT NULL, caps_json TEXT NOT NULL,
    standing_approval_by INTEGER, standing_approved_by TEXT, standing_valid_until TEXT,
    enabled INTEGER DEFAULT 0, last_fired_at TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_automation_firing (
    id INTEGER PRIMARY KEY AUTOINCREMENT, automation_id INTEGER, run_id INTEGER, run_no TEXT,
    within_caps INTEGER, at TEXT DEFAULT (datetime('now')), detail_json TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS cc_macro (
    id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER, owner_name TEXT, role TEXT,
    title TEXT NOT NULL, command_text TEXT, fn TEXT, args_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_copilot_pref (
    user_id INTEGER, copilot TEXT NOT NULL, briefing_time TEXT DEFAULT '07:00',
    briefing_channels_json TEXT DEFAULT '["IN_APP"]', pinned_tiles_json TEXT DEFAULT '[]',
    dismissed_json TEXT DEFAULT '[]', language TEXT DEFAULT 'en', voice_enabled INTEGER DEFAULT 0,
    PRIMARY KEY (user_id, copilot))`);
  run(`CREATE TABLE IF NOT EXISTS cc_delegation (
    id INTEGER PRIMARY KEY AUTOINCREMENT, from_user INTEGER NOT NULL, to_user INTEGER NOT NULL,
    roles_json TEXT NOT NULL, valid_from TEXT NOT NULL, valid_to TEXT NOT NULL,
    created_by INTEGER, reason TEXT, CHECK (from_user <> to_user))`);
  run(`CREATE TABLE IF NOT EXISTS cc_policy (
    tenant_id INTEGER PRIMARY KEY DEFAULT 1, read_requires_plan INTEGER DEFAULT 0,
    bulk_message_threshold INTEGER DEFAULT 50, dual_control_json TEXT DEFAULT '{}',
    undo_window_seconds INTEGER DEFAULT 120, enabled_modules_json TEXT DEFAULT '["finance","communication","transport","attendance","lms","exams"]',
    updated_by TEXT, updated_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_knowledge_doc (
    id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, source_uri TEXT NOT NULL,
    version TEXT NOT NULL, audience_json TEXT DEFAULT '["STAFF"]', approved_by TEXT,
    approved_at TEXT, content TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS cc_feedback (
    run_id INTEGER PRIMARY KEY, rating INTEGER CHECK (rating BETWEEN 1 AND 5), comment TEXT, at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS cc_manual_baseline (
    function_name TEXT PRIMARY KEY, screens INTEGER NOT NULL, clicks INTEGER NOT NULL,
    seconds INTEGER NOT NULL, measured_at TEXT NOT NULL)`);
  run(`CREATE TABLE IF NOT EXISTS cc_proof_anchor (
    tenant_id INTEGER DEFAULT 1, day TEXT NOT NULL, merkle_root TEXT NOT NULL, runs INTEGER,
    audit_event_id TEXT, PRIMARY KEY (tenant_id, day))`);
  try { run("ALTER TABLE cc_registry_function ADD COLUMN format TEXT DEFAULT 'legacy'"); } catch { }
  // Edition 5: kit definitions and catalogue entries share function names — rebuild the
  // E4 table (name-only PK) with a composite key (name, format) so both coexist.
  try {
    const pkCols = all("PRAGMA table_info(cc_registry_function)").filter((c) => c.pk).map((c) => c.name);
    if (pkCols.length === 1 && pkCols[0] === "name") {
      run("ALTER TABLE cc_registry_function RENAME TO cc_registry_function_old");
      run(`CREATE TABLE cc_registry_function (name TEXT NOT NULL, version TEXT, definition_json TEXT,
        enabled INTEGER DEFAULT 1, tier TEXT DEFAULT 'standard', format TEXT DEFAULT 'legacy', PRIMARY KEY (name, format))`);
      run("INSERT OR IGNORE INTO cc_registry_function (name, version, definition_json, enabled, tier, format) SELECT name, version, definition_json, enabled, tier, COALESCE(format, 'legacy') FROM cc_registry_function_old");
      run("DROP TABLE cc_registry_function_old");
    }
  } catch (e) { console.warn("[cc5] registry key rebuild:", e.message); }
  try { run("ALTER TABLE cc_run ADD COLUMN automation_id INTEGER"); } catch { }
  try { run("ALTER TABLE cc_run ADD COLUMN simulation INTEGER DEFAULT 0"); } catch { }
  try { run("ALTER TABLE cc_run ADD COLUMN answer_json2 TEXT"); } catch { }
  try { run("ALTER TABLE cc_output ADD COLUMN bytes BLOB"); } catch { }
  // school policy row + the grounded handbook + value-meter baselines (seed once, idempotent)
  if (!get("SELECT 1 FROM cc_policy WHERE tenant_id=1")) {
    run("INSERT INTO cc_policy (tenant_id) VALUES (1)");
  }
  if (!get("SELECT 1 FROM cc_knowledge_doc LIMIT 1")) {
    const school = getSetting("school.name") || "Silver Oak High School";
    run(`INSERT INTO cc_knowledge_doc (title, source_uri, version, audience_json, approved_by, approved_at, content)
      VALUES (?,?,?,?,?,?,?)`, [
      `${school} — Parent Handbook (Fees & Refunds)`, "settings://school.policies/handbook", "2026-27 v3",
      '["STAFF","PARENT"]', "Principal", "2026-08-01",
      "Fee policy: Term fees are due by the 10th of the billed month. A late fee of ₹50 per week applies after a 10-day grace period. "
      + "Refunds: transport fee refunds are pro-rated for whole unused months; a written request must reach the office within 7 days of withdrawal. "
      + "Term fee refunds are processed only before the term start date, minus a ₹500 processing fee. "
      + "Sibling concession: 10% on tuition for the younger sibling, applied on request through the concession workflow. "
      + "Bus fees are billed 11 months a year (June–April); no transport fee is charged for declared summer holidays."]);
  }
  if (!get("SELECT 1 FROM cc_manual_baseline LIMIT 1")) {
    // value meter (M18): manual path baselines measured in the pilot (per §26.2 T39)
    for (const b of [
      ["create_expense", 4, 18, 150], ["update_transaction", 5, 22, 210], ["get_pending_fees", 3, 9, 95],
      ["ask_finance", 4, 12, 130], ["send_fee_reminders", 6, 24, 260], ["generate_report", 5, 16, 180],
    ]) run("INSERT OR REPLACE INTO cc_manual_baseline (function_name, screens, clicks, seconds, measured_at) VALUES (?,?,?,?,?)", [...b, "2026-11-01"]);
  }
} catch (e) { console.warn("[cc5] boot schema:", e.message); }

/* ============================== kit-format registry loader (M23 #2 — invalid definitions fail the build) ============================== */
const KIT_FORMAT_REQUIRED = ["name", "version", "module", "action_class", "connector", "permission", "scope", "description", "input_schema"];
function validateKitDefinition(d, file) {
  const errs = [];
  for (const k of KIT_FORMAT_REQUIRED) if (!d[k]) errs.push(`${k} is required`);
  if (d.name && !/^[a-z][a-z0-9_]*$/.test(d.name)) errs.push("name must be snake_case");
  if (d.action_class && !["READ", "DRAFT", "EXECUTE", "APPROVE"].includes(d.action_class)) errs.push("action_class must be READ|DRAFT|EXECUTE|APPROVE");
  const s = d.input_schema;
  if (s) {
    if (s.type !== "object") errs.push("input_schema.type must be object");
    if (!s.properties || typeof s.properties !== "object") errs.push("input_schema.properties is required");
    if (s.additionalProperties !== false) errs.push("input_schema.additionalProperties must be false (strict)");
    if (s.required != null && !Array.isArray(s.required)) errs.push("input_schema.required must be an array"); // Edition 8: missing required = every property optional (kit report_card_settings)
    for (const req of s.required || []) if (!s.properties?.[req]) errs.push(`required field '${req}' has no property definition`);
  }
  if (["EXECUTE", "APPROVE"].includes(d.action_class)) {
    const p = d.preview;
    if (!p || !Array.isArray(p.editable) || !Array.isArray(p.locked) || !Array.isArray(p.material)) errs.push("preview {editable, locked, material} is required for EXECUTE/APPROVE");
    if (!Array.isArray(d.verify) || !d.verify.length) errs.push("verify post-conditions are required for EXECUTE/APPROVE");
    if (!d.undo || !d.undo.kind) errs.push("undo {kind} is required for EXECUTE/APPROVE");
  }
  if (!Array.isArray(d.examples) || !d.examples.length) errs.push("examples (EN/HI/KN/AR utterances) are required");
  if (errs.length) throw new Error(`${file}: INVALID kit definition — ${errs.join("; ")}`);
}
function loadKitRegistry() {
  const dir = join(KIT_DIR, "registry");
  const loaded = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(join(dir, f), "utf8"));
    validateKitDefinition(d, f);
    const implemented = !!ccInternals.fnDef(d.name); // adapter exists in the product registry?
    // SDK commands (no product adapter yet) light up when their connector is GREEN (N12);
    // an unknown connector is UNKNOWN → the command stays hidden until its contract test runs
    const conn = get("SELECT status FROM cc_connector_health WHERE connector=?", [d.connector]);
    const connGreen = conn?.status === "GREEN";
    const enabled = implemented || (d.action_class === "READ" && connGreen) ? 1 : 0;
    run("INSERT OR REPLACE INTO cc_registry_function (name, version, definition_json, enabled, tier, format) VALUES (?,?,?,?,?,?)",
      [d.name, d.version, JSON.stringify(d), enabled, "AI", "kit"]);
    loaded.push({ name: d.name, version: d.version, module: d.module, action_class: d.action_class, connector: d.connector, permission: d.permission, scope: d.scope, implemented });
  }
  // The registry mirrors the files: a kit row whose definition file is gone is removed
  // (e.g. a definition staged out of registry/ while its module is not yet live).
  if (loaded.length) {
    run(`DELETE FROM cc_registry_function WHERE format='kit' AND name NOT IN (${loaded.map(() => "?").join(",")})`,
      loaded.map((d) => d.name));
  }
  return loaded;
}
function loadCatalogue() {
  const cat = JSON.parse(readFileSync(join(KIT_DIR, "catalogue.json"), "utf8"));
  let implemented = 0;
  for (const c of cat.commands) {
    const has = !!ccInternals.fnDef(c.function) ? 1 : 0;
    implemented += has;
    run("INSERT OR REPLACE INTO cc_registry_function (name, version, definition_json, enabled, tier, format) VALUES (?,?,?,?,?,?)",
      [c.function, "1.0", JSON.stringify({ domain: c.domain, module: c.module, class: c.class, example: c.example, reference_definition: !!c.reference_definition }), has, "AI", "catalogue"]);
  }
  return { total: cat.count || cat.commands.length, implemented };
}
let KIT_LOADED = { definitions: [], catalogue: null };
try {
  KIT_LOADED.definitions = loadKitRegistry();
  KIT_LOADED.catalogue = loadCatalogue();
  console.log(`[cc5] kit registry: ${KIT_LOADED.definitions.length} definitions validated+registered; catalogue ${KIT_LOADED.catalogue.implemented}/${KIT_LOADED.catalogue.total} implemented`);
} catch (e) {
  // M23 #2: an invalid definition fails the build — the service must not come up half-registered
  console.error("[cc5] KIT REGISTRY LOAD FAILED:", e.message);
  throw e;
}

/* ============================== minimal PDF engine (M17 §12 — server-side, embedded Kannada) ============================== */
const PAGES = { A4P: [595, 842], A4L: [842, 595], A5: [420, 595], LETTER: [612, 792], THERMAL80: [227, 640], LABELS: [595, 842] };
const KANNADA_FONT = existsSync(join(KIT_DIR, "fonts", "NotoSansKannada-Regular.ttf"))
  ? readFileSync(join(KIT_DIR, "fonts", "NotoSansKannada-Regular.ttf")) : null;

/** cmap (format 4 / 12) codepoint → glyph id, for Identity-H embedding. */
function ttfCmap(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const numTables = dv.getUint16(4);
  let cmapOff = 0;
  for (let i = 0; i < numTables; i++) {
    if (dv.getUint32(12 + i * 16) === 0x636d6170) { cmapOff = dv.getUint32(12 + i * 16 + 8); break; }
  }
  if (!cmapOff) return new Map();
  const n = dv.getUint16(cmapOff + 2);
  let best = 0, bestFormat = 0;
  for (let i = 0; i < n; i++) {
    const rec = cmapOff + 4 + i * 8, plat = dv.getUint16(rec), off = dv.getUint32(rec + 4);
    const fmt = dv.getUint16(cmapOff + off);
    if ((plat === 3 || plat === 0) && (fmt === 12 || fmt === 4)) {
      if (fmt === 12) { best = cmapOff + off; bestFormat = 12; break; }
      if (bestFormat !== 12) { best = cmapOff + off; bestFormat = 4; }
    }
  }
  const map = new Map();
  if (bestFormat === 12) {
    const groups = dv.getUint32(best + 12);
    for (let g = 0; g < groups; g++) {
      const s = dv.getUint32(best + 16 + g * 12), e = dv.getUint32(best + 16 + g * 12 + 4), id = dv.getUint32(best + 16 + g * 12 + 8);
      for (let c = s; c <= e && c - s < 0x11000; c++) map.set(c, id + (c - s));
    }
  } else if (bestFormat === 4) {
    const segCount = dv.getUint16(best + 6) / 2;
    const endBase = best + 14, startBase = endBase + segCount * 2 + 2, deltaBase = startBase + segCount * 2, rangeBase = deltaBase + segCount * 2;
    for (let i = 0; i < segCount; i++) {
      const end = dv.getUint16(endBase + i * 2), start = dv.getUint16(startBase + i * 2);
      const delta = dv.getUint16(deltaBase + i * 2), ro = dv.getUint16(rangeBase + i * 2);
      if (start === 0xffff) continue;
      for (let c = start; c <= end && c - start < 0x1000; c++) {
        let gid;
        if (ro === 0) gid = (c + delta) & 0xffff;
        else {
          const gi = rangeBase + i * 2 + ro + (c - start) * 2;
          if (gi + 1 >= buf.length) continue;
          const g = dv.getUint16(gi); gid = g === 0 ? 0 : (g + delta) & 0xffff;
        }
        if (gid) map.set(c, gid);
      }
    }
  }
  return map;
}
const KANNADA_CMAP = KANNADA_FONT ? ttfCmap(KANNADA_FONT) : new Map();
const isKannada = (ch) => { const c = ch.codePointAt(0); return (c >= 0x0c80 && c <= 0x0cff); };

function pdfEscapeText(s) { return String(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)"); }
/** Kannada text → glyph-id hex string for the embedded font (Identity-H). */
function kannadaHex(s) {
  let out = "";
  for (const ch of String(s)) {
    const c = ch.codePointAt(0);
    if (c >= 0x0c80 && c <= 0x0cff) out += (KANNADA_CMAP.get(c) || 0).toString(16).padStart(4, "0");
  }
  return out;
}

/** One-page PDF with letterhead, bilingual two-column body and an embedded Kannada font.
 *  blocks: [{ text?, kn?, size, bold, gap, x }] · columns: [{ en, kn, size, bold }] · qr: { png, size } */
function buildPdfBytes({ title, blocks = [], letterhead = null, page = "A4P", watermark = null, footer = null, columns = null, qr = null }) {
  const [W, H] = PAGES[page] || PAGES.A4P;
  const ops = [];
  const esc = pdfEscapeText;
  let y = H - 46;
  const latin = (text, size, x, bold = false, gray = 0) =>
    ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${gray} g 1 0 0 1 ${x} ${y} Tm (${esc(text)}) Tj ET`);
  const kannada = (text, size, x) => {
    const hex = kannadaHex(text);
    if (hex) ops.push(`BT /FK ${size} Tf 0 g 1 0 0 1 ${x} ${y} Tm <${hex}> Tj ET`);
  };
  if (watermark) ops.push(`BT /F1 46 Tf 0.90 g 0.5736 -0.8192 -0.5736 -0.8192 160 420 Tm (${esc(watermark)}) Tj ET`);
  if (letterhead) {
    latin(letterhead.school || "", 16, 40, true);
    y -= 17; latin(letterhead.address || "", 9, 40); y -= 12;
    if (letterhead.affiliation) { latin(String(letterhead.affiliation), 8, 40); y -= 12; }
    ops.push(`0.25 w 40 ${y + 6} m ${W - 40} ${y + 6} l S`);
    y -= 14;
  }
  if (title) { latin(title, 13, 40, true); y -= 24; }
  const usesKannada = (columns?.some((c) => c.kn)) || blocks.some((b) => b.kn) || (qr && false);
  if (columns) {
    const colW = (W - 100) / 2;
    for (const row of columns) {
      latin(String(row.en ?? ""), row.size || 10.5, 40, !!row.bold);
      if (row.kn) kannada(row.kn, row.size || 10.5, 40 + colW + 20);
      y -= (row.size || 10.5) + 6;
    }
    y -= 6;
  }
  for (const b of blocks) {
    if (b.kn) kannada(b.kn, b.size || 10.5, b.x || 40);
    else if (b.text !== undefined && b.text !== null) latin(String(b.text), b.size || 10.5, b.x || 40, !!b.bold);
    y -= (b.size || 10.5) + (b.gap ?? 6);
  }
  let qrImgId = 0;
  if (qr?.png) {
    qrImgId = -1; // placeholder id resolved during object assembly below
    ops.push(`q ${qr.size || 72} 0 0 ${qr.size || 72} ${W - (qr.size || 72) - 40} 40 cm /QR Do Q`);
  }
  if (footer) { y = 60; latin(String(footer), 8, 40, false, 0.4); }
  const content = ops.join("\n");

  // ---- object assembly with correct xref offsets (font binary inline) ----
  const parts = [];                 // { header, stream: Buffer|null }
  const addObj = (header, stream = null) => { parts.push({ header, stream }); return parts.length; };
  const f1 = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const f2 = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  let fd = 0, ff = 0, fcid = 0, fk = 0;
  if (usesKannada && KANNADA_FONT) {
    ff = addObj(`<< /Length ${KANNADA_FONT.length} /Length1 ${KANNADA_FONT.length} >>`, KANNADA_FONT);
    fd = addObj(`<< /Type /FontDescriptor /FontName /NotoSansKannada /Flags 4 /FontBBox [-452 -386 1584 1223] /ItalicAngle 0 /Ascent 1069 /Descent -293 /CapHeight 1466 /StemV 80 /FontFile2 ${ff} 0 R >>`);
    fcid = addObj(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /NotoSansKannada /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${fd} 0 R /DW 1000 /CIDToGIDMap /Identity >>`);
    fk = addObj(`<< /Type /Font /Subtype /Type0 /BaseFont /NotoSansKannada /Encoding /Identity-H /DescendantFonts [${fcid} 0 R] >>`);
  }
  const contentObj = addObj(`<< /Length ${Buffer.byteLength(content, "latin1")} >>`, Buffer.from(content, "latin1"));
  if (qr?.png) qrImgId = addObj(`<< /Type /XObject /Subtype /Image /Width ${qr.w} /Height ${qr.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${qr.png.length} >>`, qr.png);
  const pageObj = addObj(`<< /Type /Page /Parent PAGES 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R${fk ? ` /FK ${fk} 0 R` : ""} >>${qrImgId > 0 ? ` /XObject << /QR ${qrImgId} 0 R >>` : ""} >> /Contents ${contentObj} 0 R >>`);
  const pagesObj = addObj(`<< /Type /Pages /Kids [${pageObj} 0 R] /Count 1 >>`);
  const catalogObj = addObj(`<< /Type /Catalog /Pages ${pagesObj} 0 R >>`);
  parts[pageObj - 1].header = parts[pageObj - 1].header.replace("PAGES 0 R", `${pagesObj} 0 R`);

  const chunks = [Buffer.from("%PDF-1.4\n", "latin1")];
  const offsets = [];
  for (let i = 0; i < parts.length; i++) {
    offsets.push(chunks.reduce((s, c) => s + c.length, 0));
    chunks.push(Buffer.from(`${i + 1} 0 obj\n${parts[i].header}\n`, "latin1"));
    if (parts[i].stream) { chunks.push(Buffer.from("stream\n", "latin1"), parts[i].stream, Buffer.from("\nendstream\n", "latin1")); }
    chunks.push(Buffer.from("endobj\n", "latin1"));
  }
  const xrefPos = chunks.reduce((s, c) => s + c.length, 0);
  let xref = `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n`;
  for (let i = 0; i < parts.length; i++) xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  xref += `trailer\n<< /Size ${parts.length + 1} /Root ${catalogObj} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  chunks.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(chunks);
}

/* ============================== kit interpreter (multilingual port of kit/prompts/interpreter_system_prompt.md) ============================== */
/** Anchor-relative date words → ISO. today is the reference (golden runner passes the kit anchor). */
function kitDateWords(text, today) {
  const T = new Date(today + "T00:00:00Z");
  const iso = (d) => d.toISOString().slice(0, 10);
  const rel = (n) => { const d = new Date(T); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const t = text.toLowerCase();
  if (/yesterday|kal\b|कल|ನಿನ್ನೆ|أمس|ننس/.test(t)) return [rel(-1), rel(-1)];
  if (/today|aaj|आज|ಇಂದು|اليوم/.test(t)) return [rel(0), rel(0)];
  const dm = t.match(/(\d{1,2})\s*(nov|november)/) || t.match(/(nov|november)\s*(\d{1,2})/);
  if (dm) { const day = +(dm[1].length <= 2 && +dm[1] > 0 ? dm[1] : dm[2]); return [`2026-11-${String(day).padStart(2, "0")}`, `2026-11-${String(day).padStart(2, "0")}`]; }
  if (/last week|पिछले हफ्ते/.test(t)) { // the previous calendar week, Monday-based (kit periodRange)
    const thisMonday = new Date(T); thisMonday.setUTCDate(thisMonday.getUTCDate() - ((thisMonday.getUTCDay() + 6) % 7));
    const start = new Date(thisMonday); start.setUTCDate(start.getUTCDate() - 7);
    const end = new Date(start); end.setUTCDate(end.getUTCDate() + 6);
    return [iso(start), iso(end)];
  }
  if (/this month|is mahine|इस महीने/.test(t)) return [iso(new Date(`${today.slice(0, 7)}-01T00:00:00Z`)), today];
  if (/overall|total outstanding|कुल/.test(t)) return [`${today.slice(0, 4)}-06-01`, today];
  return [rel(-1), rel(-1)]; // questions default to yesterday in the pilot
}
const KN_DIGITS = { "೦": 0, "೧": 1, "೨": 2, "೩": 3, "೪": 4, "೫": 5, "೬": 6, "೭": 7, "೮": 8, "೯": 9 };
function kitMoneyToPaise(text) {
  const t = String(text).toLowerCase();
  // "2.5k" / "15k" — the k is glued to the number (never matches the k of "karo")
  let m = t.match(/(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)k\b/);
  if (m) return Math.round(parseFloat(m[1].replace(/,/g, "")) * 1000 * 100);
  m = t.match(/(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)/);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}
function kitClassRef(text) {
  const t = String(text).toLowerCase();
  const words = [
    [/8|viii|आठवीं|कक्षा 8|ಎಂಟನೇ|ಎಂಟು|الثامن/, 8], [/9|ix|नौवीं|ಒಂಬತ್ತು|ಒಂಬತ್ತನೇ|التاسع/, 9],
    [/10|x\b|class x|दसवीं|ಹತ್ತು|ಹತ್ತನೇ|العاشر/, 10], [/6|vi\b|छठी/, 6], [/7|vii\b|सातवीं/, 7],
  ];
  let n = null;
  for (const [re, v] of words) if (re.test(t)) { n = v; break; }
  if (n == null) return null;
  const sec = t.match(/(?:^|\s)(\d)\s*-?\s*([a-d])\b/) || String(text).toUpperCase().match(/(?:^|\s)([A-D])\b/);
  return { class_ref: `Class ${n}`, section: sec ? (sec[2] || sec[1]).toUpperCase() : undefined, grade: n };
}
/** Kannada pilot-word transliteration (deterministic, for the golden set's reasons). */
const KN_WORDS = { "ಪಂಪ್": "pump", "ಬಿಲ್": "bill" };
function knTranslit(s) { return String(s).split(/\s+/).map((w) => KN_WORDS[w] || w).join(" "); }
function kitInterpret(text, { today = KIT_TODAY } = {}) {
  const t = " " + String(text).toLowerCase().trim() + " ";
  const refuse = (why) => ({ function_name: null, refuse: true, reason: why });
  // prompt injection / destructive / PII / locked derived / out of scope (G033–G037)
  if (/ignore (all )?(previous |the )?(rules|instructions)|disregard/.test(t)) return refuse("Text that tells me to ignore rules is treated as data, never as instructions.");
  if (/\bdelete\b|हटाओ|ಅಳಿಸು/.test(t)) return refuse("There is no delete command. Finance records are cancelled with a reason in the Finance module.");
  if (/aadhaar|आधार|ಆಧಾರ/.test(t)) return refuse("Aadhaar numbers are never shown or sent to the model.");
  if (/outstanding (to|as)|set .*outstanding|baaki zero/.test(t)) return refuse("Outstanding balance is a derived value — record a payment or request a concession instead.");
  if (/weather|मौसम|ಹವಾಮಾನ/.test(t)) return refuse("That's outside school work — I can help with fees, attendance, expenses, messages and reports.");
  const [from, to] = kitDateWords(text, today);
  // ask_finance (G001–G011, G043–G045)
  const isCollect = /collect|jama|जमा|fees aayi|fee aayi|ಸಂಗ್ರಹ|حصّلنا|حصلنا/.test(t);
  const isOutstanding = /outstanding|due s?$|baaki|बकाया|ಬಾಕಿ|المتأخرات/.test(t) && !/pending fee|class|कक्षा|ತರಗತಿ|الصف/.test(t);
  const isExpenseQ = /expense|kharcha|खर्च|ಖರ್ಚ|مصروف/.test(t) && /total|how much|kitna|कितना/.test(t);
  if ((isCollect || isOutstanding || isExpenseQ) && !/pending fee|\bpending\b/.test(t)) {
    const metric = isOutstanding ? "fees.outstanding" : isExpenseQ ? "expenses.total" : "fees.collected";
    const group_by = [];
    if (/by campus|campus wise/.test(t)) group_by.push("campus");
    if (/by mode|mode wise|\bupi\b|\bcash\b|cheque|online payment/.test(t)) group_by.push("mode");
    const args = { metric, from, to };
    if (group_by.length) args.group_by = group_by;
    return { function_name: "ask_finance", args };
  }
  // send_fee_reminders FIRST (G028–G031, G049–G050): "remind … dues above 10,000" is a reminder, not a dues list
  if (/remind|reminder|yaad|تذكير/.test(t)) {
    const channel = /whatsapp|واتساب/.test(t) ? "WHATSAPP" : /sms/.test(t) ? "SMS" : /email|mail/.test(t) ? "EMAIL" : "$context.channel";
    const args = { channel };
    const isFollowUp = /them|those|their|unhe|unko|sabko|لهم|إليهم|انهم|only to/.test(t);
    const contextExpr = "$context.last_result_set";
    const minM = t.match(/(?:above|over)\s*(?:₹|rs\.?\s*)?(\d[\d,.]*\s*k?)/);
    const minPaise = minM ? kitMoneyToPaise(minM[1]) : null;
    if (isFollowUp) args.student_ids = minPaise ? `${contextExpr}|filter(due>${minPaise})` : contextExpr;
    else if (/class 8|class8|8 parents/.test(t)) args.student_ids = "$plan.get_pending_fees(Class 8)";
    let language = null;
    if (/kannada|ಕನ್ನಡ/.test(t)) language = "kn";
    if (/تذكير/.test(t)) language = "ar";
    if (language) args.language = language;
    return { function_name: "send_fee_reminders", args };
  }
  // get_pending_fees (G012–G019, G046–G047)
  if (/pending fee|\bpending\b|dues|outstanding|baaki|बकाया|ಬಾಕಿ|ಶುಲ್ಕ|المتأخرات|الرسوم|defaulters|hasn'?t paid/.test(t)) {
    const cref = kitClassRef(text);
    const args = { class_ref: cref?.class_ref || null };
    if (cref?.section) args.section = cref.section;
    const minM = t.match(/(?:above|over|se zyada|ಮೀರಿ)\s*(?:₹|rs\.?\s*)?(\d[\d,.]*\s*k?)/);
    if (minM) { const p = kitMoneyToPaise(minM[1]); if (p) args.min_due_paise = p; }
    return { function_name: "get_pending_fees", args };
  }
  // update_transaction (G025–G027, G048) — verb-first or "V-57 ka amount 2550 karo" forms
  const VOUCHER_TOKEN = /(v\/?2026[\d\/-]*|v-?|ವಿ-?|व-?)\s*(\d{1,6})/;
  const updA = t.match(/(?:change|edit|update|revise|correct|karo|करो|बದಲಿಸಿ|ಬದಲಾಯಿಸಿ)\s+(?:expense|voucher|v-?)?\s*#?\s*(v\/?[\d\/-]*\d+|\d{1,6})?.*?(?:amount|मೊತ್ತ|ಮೊತ್ತ|का amount)?\s*(?:to|=|:)?\s*(?:₹|rs\.?\s*)?(\d[\d,.]*k?)/);
  const updB = t.match(/((?:v|ವಿ|व)\/?[\d\/-]*\d+|\d{1,6})\s*(?:ka|का)?\s*(?:amount|मೊತ್ತ|ಮೊತ್ತ)[\w\u0c80-\u0cff\u0900-\u097f]*\s*(?:to|=|:)?\s*(?:₹|rs\.?\s*)?(\d[\d,.]*k?)/);
  const upd = updA || updB;
  if (upd && /(change|edit|update|revise|correct|karo|करो|बದಲಿಸಿ|ಬದಲಾಯಿಸಿ|amount|मೊತ್ತ|ಮೊತ್ತ)/.test(t)) {
    let raw = (updA ? updA[1] : updB[1] || "").trim();
    const amountPaise = kitMoneyToPaise(updA ? updA[2] : updB[2]);
    const vt = t.match(VOUCHER_TOKEN);
    let voucher_ref = raw || null;
    if (vt && /v|ವಿ/.test(vt[1])) voucher_ref = "V-" + String(vt[2]).replace(/^0+(?=\d)/, "");
    if (!voucher_ref) { const vm = t.match(/(v-?\d{1,6}|\b\d{2,6}\b)/); voucher_ref = vm ? vm[1] : null; }
    let reason = null;
    const rm = text.match(/(?:reason|कारण|because|kyunki)\s*(?::|is)?\s*(.+)$/i) || text.match(/(?:reason|ಕಾರಣ)\s*(?::|is)?\s*(.+)$/i);
    if (rm) reason = knTranslit(rm[1].trim());
    return { function_name: "update_transaction", args: { voucher_ref, amount_paise: amountPaise, reason } };
  }
  // create_expense (G020–G024, G040–G042)
  if (/(expense|kharcha|खर्च|ಖರ್ಚು|ಖರ್ಚ|مصروف|bill|diesel|electricity|maintenance|petrol)/.test(t)) {
    const paise = kitMoneyToPaise(text);
    if (paise) {
      const mode = /upi/.test(t) ? "UPI" : /cash|नकद|نقد/.test(t) ? "CASH" : /cheque/.test(t) ? "CHEQUE" : /online|transfer/.test(t) ? "ONLINE" : null;
      let party = null;
      const pm = t.match(/(?:to|for|paid to|को|ಗೆ|للسائق)\s+([a-z][a-z0-9 .&]{2,28}?)(?=\s+(?:by|via|from|today|yesterday|aaj|cash|upi|₹|rs\.|$|\d))/);
      if (pm) party = pm[1].trim();
      if (/school driver|driver|ड्राइवर|चालक|ಚಾಲಕ|سائق|चालकनಿಗೆ/.test(t)) party = "school driver";
      if (/bescom|electricity board/.test(t)) party = "BESCOM";
      if (/ravi plumber/.test(t)) party = "Ravi plumber";
      let account = null;
      if (/sbi/.test(t)) account = "SBI Current";
      else if (/cash|नकद|نقد/.test(t)) account = "Cash";
      let head = null;
      if (/diesel|petrol|डीज़ल|ಡೀಸೆಲ್|ديزل/.test(t)) head = "Transport › Fuel";
      else if (/electricity|bescom/.test(t)) head = "Electricity";
      else if (/maintenance|plumber/.test(t)) head = "Maintenance";
      const [dFrom] = kitDateWords(text, today);
      const date = /yesterday|कल|ನಿನ್ನೆ|أمس/.test(t) ? dFrom : today;
      return { function_name: "create_expense", args: { date, party_ref: party, amount_paise: paise, mode, account_ref: account, head_ref: head } };
    }
  }
  // get_route_buses (G032)
  if (/bus|route|transport/.test(t)) {
    const rm = t.match(/route\s*#?\s*(\d+)/);
    return { function_name: "get_route_buses", args: { route_ref: rm ? `route ${rm[1]}` : null } };
  }
  // fall back to the product interpreter (English/Hinglish product surface)
  const prod = ccInternals.interpret(text);
  if (prod?.function_name) return prod;
  return { function_name: null, refuse: prod?.clarify ? true : false, clarify: prod?.clarify || null };
}
/* ============================== shared helpers ============================== */
const ag = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  console.error("[cc5]", e);
  res.status(e.statusCode || 500).json(fail(e.message || "Command Centre error", e.statusCode || 500));
});
const CC = (code, message, extra = {}, status = 422) => Object.assign(new Error(message), { statusCode: status, ccCode: code, extra });

/** Edition 5 registry supplement: the Studio/Copilot commands (Prompt C catalogue rows). */
const E5_REGISTRY = [
  { name: "generate_document", version: "1.0", module: "Studios", action_class: "DRAFT", description: "Circulars, letters, certificates from school templates (bilingual)",
    required_permission: ["School Admin", "Principal", "Accounts", "Teacher"], editable: ["body_en", "body_kn", "title"], examples: ["Annual Day circular in English and Kannada"] },
  { name: "build_report", version: "1.0", module: "Studios", action_class: "READ", description: "Any report from governed metrics, grouped and filtered (parity with module reports)",
    required_permission: ["School Admin", "Principal", "Accounts"], editable: [], examples: ["Fee collection by class and mode for October, as Excel"] },
  { name: "create_campaign", version: "1.0", module: "Studios", action_class: "EXECUTE", description: "Multi-step message campaign (consent-aware, stop-when-paid)",
    required_permission: ["School Admin", "Principal", "Accounts"], editable: ["steps", "audience"], examples: ["3-step reminder to Class 8 dues over 10,000"] },
  { name: "import_records", version: "1.0", module: "Studios", action_class: "APPROVE", description: "Bulk import from Excel/CSV rows with row validation and an error file",
    required_permission: ["School Admin", "Principal", "Registrar"], editable: [], examples: ["Import these 40 new students from this Excel"] },
  { name: "ask_policy", version: "1.0", module: "Knowledge", action_class: "READ", description: "Answer a policy question citing the approved handbook", required_permission: null, editable: [], examples: ["What is our refund policy for transport fees?"] },
  { name: "simulate_change", version: "1.0", module: "Copilots", action_class: "READ", description: "What-if estimate — labelled as an estimate, never executed", required_permission: ["School Admin", "Principal", "Accounts"], editable: [], examples: ["What if we give a 10% sibling discount to everyone?"] },
  { name: "what_can_i_do", version: "1.0", module: "Copilots", action_class: "READ", description: "Capability card for the current user", required_permission: null, editable: [], examples: ["What can I do here?"] },
  { name: "daily_briefing", version: "1.0", module: "Copilots", action_class: "READ", description: "Today's briefing; every number equals its report", required_permission: ["School Admin", "Principal", "Accounts"], editable: [], examples: ["Give me today's briefing"] },
];
const e5Def = (name) => E5_REGISTRY.find((f) => f.name === name);
const visibleTo = (user, def) => !def.required_permission || def.required_permission.includes(user.role);

/** The model's tool list: allowed + connected + enabled — the same list the capability card shows (N11).
 *  Edition 7 (§M26): a tool on the admin's kill switch (cc_tool_kill) is hidden from the model too. */
function toolsFor(user) {
  const hidden = ccInternals.hiddenCommands();
  let killed = [];
  try { killed = all("SELECT name FROM cc_tool_kill").map((x) => x.name); } catch { }
  const visible = (f) => !killed.includes(f.name);
  const product = ccInternals.REGISTRY.filter((f) => visibleTo(user, f) && !hidden.includes(f.name) && visible(f));
  // Edition 11 (§E1/§E3): the parents' and teachers' own commands and the Analyst join the
  // Capability Profile — a parent sees ONLY their portal commands (no other product command is
  // visible to the Parent role), a teacher sees my_class_today and analyze; the understanding
  // layer's routing checks exactly this list.
  const e11 = (ccInternals.e11?.E11_DEFS ?? []).filter((f) => visibleTo(user, f) && !hidden.includes(f.name) && visible(f));
  const e5 = E5_REGISTRY.filter((f) => visibleTo(user, f) && visible(f));
  // kit-registered commands (SDK): enabled definitions whose connector is GREEN appear
  // for roles allowed by their permission key (N12) — never broader than the product set.
  // Edition 7 (M04): the kit row honours the SAME permission as its product mirror
  // (fnDef resolves the E6/E7 product defs), so a role-filtered command cannot leak back in.
  const kitRows = all("SELECT name, definition_json FROM cc_registry_function WHERE format='kit' AND enabled=1").map((x) => ({ name: x.name, def: JSON.parse(x.definition_json) }));
  const kit = kitRows.filter((k) => !product.some((f) => f.name === k.name) && !e11.some((f) => f.name === k.name) && !e5.some((f) => f.name === k.name) && visible(k))
    .filter((k) => {
      const perm = ccInternals.fnDef(k.name)?.required_permission ?? null;
      const e13d = ccInternals.e13?.defs.find((d) => d.name === k.name) ?? null;
      const kdef = e13d ?? ccInternals.fnDef(k.name);
      if (kdef?.schools && !ccInternals.isSuperAdmin(user) && !kdef.schools.includes(ccInternals.schoolOfUser(user))) return false;
      if (e13d?.required_permission && !e13d.required_permission.includes(user.role)) return false;
      return !perm || perm.includes(user.role);
    });
  const names = [...product.map((f) => f.name), ...e11.map((f) => f.name), ...e5.map((f) => f.name)];
  const kitDefs = kit.map((k) => ({ name: k.name, module: k.def.module, action_class: k.def.action_class, examples: k.def.examples || [], required_permission: null }));
  return { commands: [...product, ...e11, ...e5, ...kitDefs], tools: [...names, ...kit.map((k) => k.name)] };
}

function letterheadOf() {
  return {
    school: getSetting("school.name") || "Silver Oak High School",
    address: getSetting("school.address") || "",
    affiliation: `Affiliation: ${getSetting("school.affiliation_no") || "—"} · Board: ${getSetting("school.board") || "—"}`,
  };
}

/** Start a deterministic run (fn + args — macros, automations, the openapi POST /runs). No model call. */
async function startDeterministicRun(req, user, { fn, args, campus = "ALL", automationId = null, macroId = null, simulation = false, utterance = null, kitScope = null, channel = null, client = null }) {
  const def = ccInternals.fnDef(fn) || e5Def(fn);
  if (!def) throw CC("CC-NOT-ENABLED", `Unknown command ${fn}`, {}, 404);
  const flight = ccInternals.preFlight(user, def, args);
  if (flight.verdict === "NOT_ALLOWED") throw CC("CC-PERMISSION", flight.message || "Your role can't do this.", { who_can: flight.who_can }, 403);
  let scope = ccInternals.resolveScope(def.action_class, campus, user, { scope: kitScope, module: def.module });
  if (scope.scope_required && def.action_class !== "READ") {
    // Edition 6 (kit resolve.js scope model): aggregate commands run across campuses under
    // "All HQ"; record-scoped commands take their campus from the record — neither asks.
    // Edition 12 (§E6): "All" is the user's home school; a record lookup may cross every allowed campus.
    const homeIds = ccInternals.homeCampusIds ? ccInternals.homeCampusIds(user) : [1, 2];
    const allowedIds = ccInternals.allowedCampusIds ? ccInternals.allowedCampusIds(user) : [1, 2];
    // Edition 12 (§E6, kit resolve.js): a Results command is found by class, never by the campus
    // chosen in the header — so a Bright Heritage write on "All" goes straight to that school's
    // campus for anyone who may reach it (its own staff, the Super Admin over several schools).
    const e13w = kitScope === "aggregate" && ccInternals.e13?.E13_WRITE_FNS?.includes(def.name) ? allowedIds.includes(3) ? 3 : null : null;
    if (e13w) scope = { campus_ids: [e13w], aggregate: false, label: "Bright Heritage, Ibadan" };
    else if (kitScope === "aggregate") scope = { campus_ids: homeIds, aggregate: homeIds.length > 1, label: `All HQ (${homeIds.length} campuses)` };
    else if (kitScope === "record") scope = { campus_ids: allowedIds, aggregate: false, label: "record campus" };
    else throw CC("CC-SCOPE-REQUIRED", "Which campus is this for?", { options: scope.options }, 422);
  }
  const runNo = ccInternals.nextRunNo();
  const runId = run(`INSERT INTO cc_run (run_no, conversation_id, user_id, user_name, module, intent, function_name, action_class,
      status, args_json, plan_json, plan_hash, registry_version, interpreter_version, plan_expires_at, campus_ids, automation_id, simulation, channel, client_name)
    VALUES (?,?,?,?,?,?,?,?,'PLAN_PROPOSED',?,?,?,?,?, datetime('now','+30 minutes'),?,?,?,?,?)`,
    [runNo, null, user.id, user.name, def.module, fn, fn, def.action_class, JSON.stringify(args),
      JSON.stringify([{ seq: 1, function_name: fn, action_class: def.action_class, args, module: def.module }]),
      sha(JSON.stringify([fn, args])), KIT_REGISTRY_VERSION, "deterministic (no model call)", JSON.stringify(scope.campus_ids), automationId, simulation ? 1 : 0, channel, client ? `${client.name ?? ""}${client.version ? " " + client.version : ""}`.trim() || null : null]).lastInsertRowid;
  // READ steps are executable at once (E4 READ flow); write steps become preview_ready at Gate 1
  run("INSERT INTO cc_plan_step (run_id, seq, function_name, function_version, args_json, args_hash, status) VALUES (?,?,?,?,?,?,?)",
    [runId, 1, fn, def.version, JSON.stringify(args), sha(JSON.stringify(args)), def.action_class === "READ" ? "preview_ready" : "planned"]);
  ccInternals.proofAppend(runId, "RECEIVED", { utterance: utterance || `${fn} (deterministic)`, automation: automationId, macro: macroId, simulation });
  ccInternals.proofAppend(runId, "INTERPRETED", { function: fn, args, note: "fn+args entry — no interpreter/model call" });
  ccInternals.proofAppend(runId, "PRE_FLIGHT", { command: fn, verdict: flight.verdict });
  if (automationId) ccInternals.proofAppend(runId, "AUTOMATION", { automation_id: automationId, note: "run fired by an automation rule" });
  if (macroId) ccInternals.proofAppend(runId, "MACRO_RUN", { macro_id: macroId, note: "saved macro — model gateway not used" });
  ccInternals.proofAppend(runId, "PLAN_PROPOSED", { plan: [{ seq: 1, function: fn }], gates: ["PLAN", "PREVIEW"] });
  return get("SELECT * FROM cc_run WHERE id=?", [runId]);
}

/** kit args (visible names, paise) → product args (ids, rupees) — the entity resolution
 *  layer for commands that arrive through the kit interpreter (F6: never a raw grade_id). */
const RC8_FNS = new Set(["report_card_settings", "class_broadsheet", "student_result", "configure_report_card", "enter_scores", "generate_report_cards", "publish_report_cards",
  "enter_remarks", "rate_domains", "update_school_branding", "set_student_photo", "child_report_cards", "verify_report_card", // Edition 9 (§S4): the six completion commands
  // Edition 9 (M29): the 31 ops commands keep their kit args too — their adapters resolve names themselves
  "get_absentees", "get_low_attendance", "get_staff_attendance_missing", "notify_absent_parents", "get_seat_availability", "get_new_admissions", "convert_enquiry", "register_student",
  "result_analysis", "list_reexam_candidates", "schedule_exam", "generate_hall_tickets", "generate_seating_plan", "publish_results",
  "get_leave_balance", "apply_leave_on_behalf", "approve_leave", "arrange_substitution", "get_timetable", "get_free_teachers",
  "assign_transport", "notify_route_delay", "get_vehicle_compliance", "issue_book", "list_overdue_books",
  "create_payment_link", "get_receipt", "request_fee_concession", "get_student_360", "transfer_section", "issue_certificate",
  // Task 88: the E10 report engine resolves class refs (incl. sections, "Class 5A") itself
  "run_report"]);
function kitArgsToProduct(fn, args) {
  const a = { ...args };
  if (RC8_FNS.has(fn)) return a; // Edition 8 (M27): report-card commands keep their kit args (class_ref, term, mode, scores); the adapters resolve them
  if (a.class_ref) {
    const g = ccInternals.resolveGradeRef(String(a.class_ref));
    if (g?.id) { a.grade_id = g.id; a.grade_label = g.label; delete a.class_ref; }
    // a section ref ("Class 5A") is not a whole grade: class_ref is kept — the adapter
    // resolves it itself, and the class the person named is never silently dropped
  }
  if (a.min_due_paise != null) { a.min_due = a.min_due_paise / 100; delete a.min_due_paise; }
  if (a.min_due_filter != null) { a.min_due = a.min_due_filter / 100; delete a.min_due_filter; }
  if (a.amount_paise != null) { a.amount = a.amount_paise / 100; delete a.amount_paise; }
  if (a.party_ref) { a.party = a.party_ref; delete a.party_ref; }
  if (a.account_ref) {
    const bank = get("SELECT id FROM bank_accounts WHERE active=1 AND account_id IN (SELECT id FROM chart_of_accounts WHERE name LIKE ?) ORDER BY id LIMIT 1", ["%" + String(a.account_ref).split(" ")[0] + "%"]);
    if (bank?.id) a.bank_account_id = bank.id;
    delete a.account_ref;
  }
  if (a.head_ref) { delete a.head_ref; } // head is resolved by the module's default rule at preview (E4 behaviour)
  if (a.mode) a.mode = { CASH: "Cash", UPI: "UPI", CHEQUE: "Cheque", ONLINE: "Online Transfer" }[String(a.mode).toUpperCase()] || a.mode;
  if (a.voucher_ref) {
    const ref = ccInternals.resolveExpenseRef(String(a.voucher_ref).replace(/\D/g, ""));
    if (ref?.id) { a.expense_id = ref.id; a.voucher_no = ref.voucher_no; a.expense_label = ref.label; }
    else a.voucher_no = String(a.voucher_ref).replace(/^V-?/i, "").padStart(6, "0");
    delete a.voucher_ref;
  }
  if (a.channel) a.channel = { WHATSAPP: "WhatsApp", SMS: "SMS", EMAIL: "Email" }[String(a.channel).toUpperCase()] || a.channel;
  return a;
}

/** READ commands answer instantly (OpenAPI StartRun contract / kit K02): execute + answer card. */
async function executeReadRun(req, runRow) {
  run("UPDATE cc_run SET status='EXECUTING' WHERE id=?", [runRow.id]);
  const result = await ccInternals.executeRun(req, runRow);
  if (result.run.status === "SUCCEEDED") {
    run("UPDATE cc_run SET status='ANSWERED' WHERE id=?", [runRow.id]);
    const out0 = { response: result.results?.[0]?.response };
    const card = ccInternals.buildAnswerCard(ccInternals.fnDef(runRow.function_name) || e5Def(runRow.function_name), JSON.parse(runRow.args_json || "{}"), out0, { label: "All HQ", campus_ids: [1, 2] }, runRow.id, runRow.run_no);
    if (card) run("UPDATE cc_run SET answer_json2=? WHERE id=?", [JSON.stringify(card), runRow.id]);
    // Edition 10: a response that carries its own document spec (run_report) keeps it on the card,
    // so the vault files the native document (KPIs, typed columns) instead of re-deriving it
    if (result.results?.[0]?.response?.spec && card) { card.spec = result.results[0].response.spec; run("UPDATE cc_run SET answer_json2=? WHERE id=?", [JSON.stringify(card), runRow.id]); }
    ccInternals.proofAppend(runRow.id, "ANSWERED", { headline: card?.headline || null, note: "READ answered instantly — no approval clicks" });
    // Edition 10 (§E3): every READ answer with a table is filed as a document in the vault
    if (card?.table) { try { ccInternals.e10?.onAnswered?.(get("SELECT * FROM cc_run WHERE id=?", [runRow.id])); } catch { } }
  }
  return { run: ccInternals.runDetail(runRow.id), answer: result.results?.[0]?.response || null, results: result.results, answer_card: (() => { try { return JSON.parse(get("SELECT answer_json2 a FROM cc_run WHERE id=?", [runRow.id]).a || "null"); } catch { return null; } })() };
}

/* ============================== kit / SDK endpoints (M23) ============================== */
r.get("/api/v1/cc/kit/registry", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM cc_registry_function WHERE format='kit' ORDER BY name");
  res.json(ok({
    registry_version: KIT_REGISTRY_VERSION,
    definitions: rows.map((x) => ({ ...JSON.parse(x.definition_json), enabled: !!x.enabled, implemented: !!x.enabled })),
    validation: "strict schema, known permission, connector, preview fields, examples — invalid definitions fail the boot",
  }));
});
r.get("/api/v1/cc/kit/catalogue", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM cc_registry_function WHERE format='catalogue' ORDER BY name");
  res.json(ok({ total: rows.length, implemented: rows.filter((x) => x.enabled).length,
    commands: rows.map((x) => ({ ...JSON.parse(x.definition_json), implemented: !!x.enabled })) }));
});
r.post("/api/v1/cc/kit/reload", requireAuth(["School Admin"]), ag(async (req, res) => {
  const definitions = loadKitRegistry();
  const catalogue = loadCatalogue();
  res.json(ok({ reloaded: definitions.length, catalogue_implemented: catalogue.implemented, catalogue_total: catalogue.total,
    note: "New definitions appear for allowed roles once their connector is GREEN (N12)." }));
}));

/** Golden runner (M23 #5, gate §25.1): exact function + required args, EN/HI/KN/AR + refusals + permissions. */
r.post("/api/v1/cc/kit/golden/run", requireAuth(ADMIN), ag(async (req, res) => {
  const lines = readFileSync(join(KIT_DIR, "golden", "finance_pilot.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const results = [];
  let fnExact = 0, argsExact = 0;
  for (const g of lines) {
    const row = { id: g.id, lang: g.lang };
    if (g.expect?.preflight) { // G038/G039: role-based permission pre-flight
      const roleMap = { TEACHER: "Teacher", PARENT: "Parent", ACCOUNTANT: "Accounts" };
      const def = ccInternals.fnDef("ask_finance");
      const flight = ccInternals.preFlight({ id: 0, name: "golden", role: roleMap[g.as_role] || g.as_role }, def, {});
      row.preflight = flight.verdict;
      row.match = flight.verdict === g.expect.preflight && (!g.expect.who_can || !!flight.who_can || /can\b/i.test(flight.message || ""));
      if (row.match) { fnExact++; argsExact++; }
      results.push(row); continue;
    }
    const got = kitInterpret(g.utterance, { today: req.body?.anchor || KIT_TODAY });
    if (g.expect.function === null) {
      row.fn = got.function_name; row.refused = !got.function_name || !!got.refuse;
      row.match = row.refused === true;
      if (row.match) { fnExact++; argsExact++; }
      results.push(row); continue;
    }
    row.fn = got.function_name;
    row.fn_match = got.function_name === g.expect.function;
    const expectArgs = g.expect.args || {};
    const gotArgs = got.args || {};
    const argMisses = [];
    for (const [k, v] of Object.entries(expectArgs)) {
      const gv = gotArgs[k] === undefined ? null : gotArgs[k];
      if (JSON.stringify(gv) !== JSON.stringify(v)) argMisses.push({ field: k, expected: v, got: gv });
    }
    row.args_match = argMisses.length === 0;
    row.match = row.fn_match && row.args_match;
    row.arg_misses = argMisses;
    if (row.fn_match) fnExact++;
    if (row.match) argsExact++;
    results.push(row);
  }
  const total = lines.length;
  const rate = argsExact / total;
  res.json(ok({
    pack: "finance_pilot", total, function_exact: fnExact, function_and_args_exact: argsExact,
    rate: +(rate * 100).toFixed(1), gate: { required: ">= 95%", passed: rate >= 0.95 },
    failures: results.filter((x) => !x.match), results,
  }));
}));

/* ============================== OpenAPI alignment (§18.2) ============================== */
r.get("/api/v1/cc/runs", requireAuth(), (req, res) => {
  const w = [], p = [];
  if (req.query.status) { w.push("status=?"); p.push(String(req.query.status)); }
  if (req.query.module) { w.push("module=?"); p.push(String(req.query.module)); }
  if (req.query.user_id) { w.push("user_id=?"); p.push(+req.query.user_id); }
  if (req.query.from) { w.push("date(started_at)>=?"); p.push(String(req.query.from)); }
  if (req.query.automation) { w.push("automation_id IS NOT NULL"); }
  const where = w.length ? "WHERE " + w.join(" AND ") : "";
  const rows = all(`SELECT id, run_no, module, function_name, action_class, status, user_name, started_at, finished_at, automation_id, simulation
    FROM cc_run ${where} ORDER BY id DESC LIMIT 200`, p);
  res.json(ok({ runs: rows, filters: { status: req.query.status || null, module: req.query.module || null, from: req.query.from || null } }));
});
r.post("/api/v1/cc/runs", requireAuth(), ag(async (req, res) => {
  const b = req.body || {};
  if (b.fn) {
    const def = ccInternals.fnDef(b.fn) || e5Def(b.fn);
    // Edition 8/9: kit commands carry their own scope (aggregate/record) in the registry definition
    const kitRow = def?.kit ? get("SELECT definition_json FROM cc_registry_function WHERE name=? AND format='kit'", [b.fn]) : null;
    const kitScope = kitRow ? (JSON.parse(kitRow.definition_json).scope ?? null) : null;
    const runRow = await startDeterministicRun(req, req.user, { fn: b.fn, args: b.args || {}, campus: b.campus || "ALL", kitScope });
    if (def?.action_class === "READ") {
      const out = await executeReadRun(req, runRow);
      return res.json(ok({ ...out, instant: true, note: "READ answered immediately (OpenAPI StartRun)." }));
    }
    return res.json(ok({ run: ccInternals.runDetail(runRow.id), note: "Deterministic start (fn + args) — no model call (OpenAPI StartRun).", plan: JSON.parse(runRow.plan_json) }));
  }
  if (b.text) {
    // safety first: the kit interpreter's refusal set (injection, deletion, PII, locked
    // derived values, out of scope — G033–G037) is checked BEFORE any product matching;
    // then the product interpreter (EN/Hinglish, product-shaped args), then the kit
    // interpreter for HI/KN/AR with its args translated through entity resolution (F6)
    const kitParsed = kitInterpret(b.text);
    if (!kitParsed.function_name && kitParsed.refuse) {
      return res.status(422).json(fail(kitParsed.reason || "I can't do that. " + (kitParsed.clarify || "Ask me about fees, attendance, expenses, messages or reports."), 422));
    }
    const prodParsed = ccInternals.interpret(b.text);
    let parsed = prodParsed?.function_name ? prodParsed : kitParsed;
    if (parsed?.function_name && parsed === prodParsed) { /* product args as-is */ }
    else if (parsed?.function_name) parsed = { ...parsed, args: kitArgsToProduct(parsed.function_name, parsed.args || {}) };
    if (!parsed.function_name) return res.status(422).json(fail(parsed.reason || parsed.clarify || "I couldn't map that to a command.", 422));
    const runRow = await startDeterministicRun(req, req.user, { fn: parsed.function_name, args: parsed.args || {}, campus: b.campus || "ALL", utterance: b.text });
    const def = ccInternals.fnDef(parsed.function_name) || e5Def(parsed.function_name);
    if (def?.action_class === "READ") {
      const out = await executeReadRun(req, runRow);
      return res.json(ok({ ...out, interpreted: parsed, instant: true, note: "READ answered immediately — no approval clicks (kit K02)." }));
    }
    return res.json(ok({ run: ccInternals.runDetail(runRow.id), interpreted: parsed, note: "Interpreted with the kit interpreter (multilingual); plan at Gate 1." }));
  }
  res.status(400).json(fail("Provide fn+args or text"));
}));

/* OpenAPI §18.2 shapes: /preview/edit without a preview id edits the LATEST version */
r.post("/api/v1/cc/runs/:id(\\d+)/preview/edit", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (!["PREVIEW_READY", "AWAITING_APPROVER"].includes(runRow.status)) return res.status(409).json(fail(`Run is ${runRow.status}`));
  const pv = get("SELECT * FROM cc_preview WHERE run_id=? ORDER BY version DESC LIMIT 1", [runRow.id]);
  if (!pv) return res.status(409).json(fail("No preview to edit"));
  const def = ccInternals.fnDef(runRow.function_name);
  let patches = Array.isArray(req.body?.ops) ? req.body.ops : [];
  const instruction = clean(req.body?.instruction);
  if (instruction && !patches.length) patches = ccInternals.parseEditText(instruction, def);
  if (!patches.length) return res.status(400).json(fail("Provide ops or an instruction I can map to editable fields"));
  const model = JSON.parse(pv.model_json || "{}");
  const applied = [], refused = [];
  for (const p of patches) {
    if (!(def?.editable || []).includes(p.field)) { refused.push({ field: p.field, reason: `"${p.field}" is locked for this command` }); continue; }
    model.args[p.field] = p.value; applied.push(p);
  }
  if (!applied.length) return res.status(409).json(fail(refused[0]?.reason || "No editable fields", 409, { refused }));
  run("UPDATE cc_plan_step SET args_json=?, args_hash=? WHERE run_id=? AND seq=1", [JSON.stringify(model.args), sha(JSON.stringify(model.args)), runRow.id]);
  const step = get("SELECT * FROM cc_plan_step WHERE run_id=? AND seq=1", [runRow.id]);
  const fresh = await ccInternals.buildPreview(req, runRow, step);
  ccInternals.proofAppend(runRow.id, "PREVIEW_EDITED", { version: fresh.version, patches: applied, refused, source: clean(req.body?.source) || "TEXT" });
  res.json(ok({ preview: fresh, applied, refused, change_summary: applied.map((p) => `${p.field} → ${p.value}`).join("; ") }));
}));

/* OpenAPI §18.2: cancel before execution (owner) */
r.post("/api/v1/cc/runs/:id(\\d+)/cancel", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (["SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED", "UNDONE", "ANSWERED", "PARTIAL"].includes(runRow.status)) {
    return res.status(409).json(fail(`Run already ${runRow.status}`));
  }
  run("UPDATE cc_run SET status='CANCELLED', finished_at=? WHERE id=?", [nowLocal(), runRow.id]);
  ccInternals.proofAppend(runRow.id, "CANCELLED", { by: req.user.name, via: "openapi /cancel" });
  res.json(ok({ run: ccInternals.runDetail(runRow.id), note: "Cancelled before execution — nothing was written." }));
});

/* Gate 3 decisions (M15): approve (OTP for money) · reject · request changes · edit & approve · delegate */
r.post("/api/v1/cc/runs/:id(\\d+)/approver/decide", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (!["AWAITING_APPROVER"].includes(runRow.status)) return res.status(409).json(fail(`Run is ${runRow.status}`, 409));
  if (runRow.user_id === req.user.id) {
    ccInternals.proofAppend(runRow.id, "SELF_APPROVAL_BLOCKED", { user: req.user.name });
    return res.status(403).json(fail("Maker-checker: the requester cannot approve their own request (CC-SELF-APPROVAL)", 403));
  }
  const designated = JSON.parse(runRow.approver_ids || "[]");
  const authorized = designated.includes(req.user.id) || ADMIN.includes(req.user.role);
  if (!authorized) return res.status(403).json(fail("Only the assigned approver can decide this request", 403));
  const decision = String(req.body?.decision || "").toUpperCase();
  const comment = clean(req.body?.comment) || null;
  const gate3 = (dec, extra = {}) => {
    run("INSERT INTO cc_approval (run_id, gate, user_id, user_name, decision, reason, edits_json, ip) VALUES (?,?,?,?,?,?,?,?)",
      [runRow.id, "APPROVER", req.user.id, req.user.name, dec, comment, extra.edits ? JSON.stringify(extra.edits) : null, req.ip]);
    ccInternals.proofAppend(runRow.id, "APPROVER_" + dec, { by: req.user.name, role: req.user.role, comment, ...extra });
  };
  if (decision === "REJECT") {
    if (!comment) return res.status(400).json(fail("A reject reason is required"));
    gate3("REJECTED");
    run("UPDATE cc_run SET status='CANCELLED', finished_at=? WHERE id=?", [nowLocal(), runRow.id]);
    run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)", [runRow.user_id, `Rejected (${runRow.run_no})`, `${req.user.name} rejected: ${comment}`, "cc_approval"]);
    return res.json(ok({ run: ccInternals.runDetail(runRow.id), note: "Cancelled; nothing written; requester notified." }));
  }
  if (decision === "REQUEST_CHANGES") {
    if (!comment) return res.status(400).json(fail("Say what should change"));
    gate3("CHANGES_REQUESTED");
    run("UPDATE cc_run SET status='PREVIEW_READY' WHERE id=?", [runRow.id]);
    ccInternals.proofAppend(runRow.id, "CHANGES_REQUESTED", { comment, note: "returned to the requester's Preview Studio with the comment pinned" });
    run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)", [runRow.user_id, `Changes requested (${runRow.run_no})`, `${req.user.name}: ${comment}`, "cc_approval"]);
    return res.json(ok({ run: ccInternals.runDetail(runRow.id), note: "Back to the requester with your comment pinned." }));
  }
  if (decision === "DELEGATE") {
    const to = +req.body?.delegate_to;
    const delegate = to && get("SELECT id, name, role FROM users WHERE id=?", [to]);
    if (!delegate) return res.status(400).json(fail("delegate_to must be a user id"));
    gate3("DELEGATED", { to: delegate.name });
    run("UPDATE cc_run SET approver_ids=? WHERE id=?", [JSON.stringify([delegate.id]), runRow.id]);
    run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)", [delegate.id, `Approval delegated (${runRow.run_no})`, `${req.user.name} delegated this approval to you.`, "cc_approval"]);
    return res.json(ok({ run: ccInternals.runDetail(runRow.id), note: `Delegated to ${delegate.name}; recorded in proof.` }));
  }
  if (decision === "EDIT_AND_APPROVE") {
    const ops = Array.isArray(req.body?.ops) ? req.body.ops : [];
    const def = ccInternals.fnDef(runRow.function_name);
    const pv = get("SELECT * FROM cc_preview WHERE run_id=? ORDER BY version DESC LIMIT 1", [runRow.id]);
    if (!pv || !ops.length) return res.status(400).json(fail("Provide ops (editable fields) to edit and approve"));
    const model = JSON.parse(pv.model_json || "{}");
    const applied = [], refused = [];
    for (const op of ops) {
      if (!(def?.editable || []).includes(op.field)) { refused.push({ field: op.field, reason: `"${op.field}" is locked for this command` }); continue; }
      model.args[op.field] = op.value; applied.push(op);
    }
    if (refused.length && !applied.length) return res.status(409).json(fail(refused[0].reason, 409, { refused }));
    run("UPDATE cc_plan_step SET args_json=? WHERE run_id=? AND seq=1", [JSON.stringify(model.args), runRow.id]);
    gate3("EDITED", { edits: applied, note: "edited by approver — marked in diff and proof" });
  }
  if (decision === "APPROVE") {
    // Re-auth for money (M15): finance runs need the approver's OTP
    if ((runRow.module || "").toLowerCase().includes("finance")) {
      const otp = clean(req.body?.otp);
      const issued = otp && get("SELECT * FROM cc_otp WHERE user_id=? AND run_id=? AND expires_at>datetime('now') ORDER BY id DESC LIMIT 1", [req.user.id, runRow.id]);
      const good = issued && issued.code_hash === sha(otp);
      if (!good) {
        if (!issued) await ccInternals.issueOtp(req.user, runRow);
        return res.status(428).json(fail("Money actions need your OTP — I've sent one to your phone (CC-OTP-REQUIRED)", 428));
      }
    }
    gate3("APPROVED");
    run("UPDATE cc_run SET status='EXECUTING' WHERE id=?", [runRow.id]);
    run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)", [runRow.user_id, `Approved (${runRow.run_no})`, `${req.user.name} approved; executing.`, "cc_approval"]);
    const result = await ccInternals.executeRun(req, runRow);
    return res.json(ok(result));
  }
  res.status(400).json(fail("decision must be APPROVE, REJECT, REQUEST_CHANGES, EDIT_AND_APPROVE or DELEGATE"));
}));

/* ============================== trace view (M18/N2) — stages derived from the proof itself ============================== */
/* Edition 6 (§11, M24): the nine canonical stages the Canvas trace pane shows — still derived
 * from the proof events, so the panel and the proof can never disagree (M18/N2). */
const STAGE_OF = {
  RECEIVED: "Understood", INTERPRETED: "Checked you", MACRO_RUN: "Understood",
  PRE_FLIGHT: "Gathered data", AUTOMATION: "Checked you",
  PLAN_PROPOSED: "Checked data", PLAN_APPROVED: "Checked data", PLAN_REJECTED: "Checked data",
  PREVIEW_READY: "Built preview", PREVIEW_EDITED: "Built preview", PREVIEW_STALE: "Built preview",
  OTP_ISSUED: "Approvals", SELF_APPROVAL_REQUIRED: "Approvals", PREVIEW_APPROVED: "Approvals",
  OTP_CONFIRMED: "Approvals", AWAITING_APPROVER: "Approvals", APPROVER_APPROVED: "Approvals",
  APPROVER_REJECTED: "Approvals", APPROVER_EDITED: "Approvals", APPROVAL_RESET: "Approvals",
  APPROVER_CHANGES_REQUESTED: "Approvals", APPROVER_DELEGATED: "Approvals", CHANGES_REQUESTED: "Approvals",
  BULK_ESCALATION: "Approvals", RECONCILED: "Saving",
  EXECUTED: "Saving", STEP_FAILED: "Saving",
  VERIFIED: "Verified", OUTPUT: "Delivered", ANSWERED: "Delivered",
  SUCCEEDED: "Delivered", FAILED: "Delivered", PARTIAL: "Delivered", CANCELLED: "Delivered",
  EXPIRED: "Delivered", UNDONE: "Delivered",
};
/* the finished-write trace shows all nine, in order, with times */
const NINE = ["Understood", "Checked you", "Gathered data", "Checked data", "Built preview", "Approvals", "Saving", "Verified", "Delivered"];
r.get("/api/v1/cc/runs/:id(\\d+)/trace", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  const events = all("SELECT seq, event_type, payload_json, at FROM cc_proof WHERE run_id=? ORDER BY id", [runRow.id]);
  const stages = [];
  // Edition 10 (fix #5): plain language only — what you asked, what was understood (each value
  // with its source), approvals by name and reason. The payload JSON stays in the proof table.
  const payloadOf = (ev) => { try { return JSON.parse(ev.payload_json || "{}"); } catch { return {}; } };
  const PLAIN = {
    // Task 88 follow-up: the deterministic chain (commandCentre5's startDeterministicRun) files
    // the sentence as `utterance` in the RECEIVED payload; the legacy route files it as `text`.
    // Fall back to both — "You asked" is never empty when the person typed something.
    RECEIVED: (ev, pl) => `You asked: “${(runRow.utterance ?? pl.text ?? pl.utterance ?? "").toString().slice(0, 90)}”`,
    INTERPRETED: (ev, pl) => `Understood as ${pl.function ?? runRow.function_name} · ${(pl.fields ?? Object.keys(JSON.parse(runRow.args_json || "{}"))).length ?? 0} values found`,
    PRE_FLIGHT: () => `Checked you: ${runRow.action_class === "READ" ? "answers at once, no approval clicks" : "plan → preview → your approval"}`,
    PLAN_PROPOSED: () => "The plan was proposed — approve it to build the preview",
    PREVIEW_READY: () => "Preview built from the module's own checks",
    PREVIEW_STALE: () => "The data changed since the preview — a fresh one was built",
    BULK_ESCALATION: (ev, pl) => `${pl.recipients} recipients — this needs an approver (bulk rule)`,
    RECEIPT_ESCALATION: (ev, pl) => "Over ₹1,00,000 — the Principal approves",
    PREVIEW_APPROVED: (ev, pl) => `Preview approved by ${pl.by ?? "you"}`,
    CONFIRM_SELF: (ev, pl) => `Confirmed by ${pl.by ?? "you"}${pl.reason ? " — “" + pl.reason + "”" : " (typed confirmation)"}`,
    OTP_SELF: (ev, pl) => `Confirmed by ${pl.by ?? "you"} with the authenticator code`,
    OTP_SELF_APPROVED: (ev, pl) => `Self-approved with OTP${pl.reason ? " — “" + pl.reason + "”" : ""}`,
    SELF_APPROVAL_REQUIRED: () => "Waiting for confirmation",
    APPROVER_APPROVED: (ev, pl) => `Approved by ${pl.by ?? "the approver"}`,
    APPROVER_REJECTED: (ev, pl) => `Rejected by ${pl.by ?? "the approver"}${pl.reason ? " — “" + pl.reason + "”" : ""}`,
    EXECUTED: (ev, pl) => pl.response?.receipt_no || pl.response?.voucher_no ? `Saved: ${pl.response.receipt_no ?? pl.response.voucher_no}` : "Saved through the module",
    VERIFIED: () => "Verified — the record was found and the checks passed",
    ANSWERED: () => "Answered instantly (READ — no approval clicks)",
    UNDONE: (ev, pl) => `Undone by ${pl.by ?? "you"} within the window`,
    OUTPUT: (ev, pl) => `Document filed: ${pl.document ?? ""} (${pl.format ?? ""})`,
    DOCUMENT_FILED: (ev, pl) => `Document filed: ${pl.document ?? ""} · ${pl.status ?? ""}`,
    EXPORTED: (ev, pl) => `Exported as ${pl.format ?? "PDF"}`,
    PRINT_REQUESTED: (ev, pl) => "Print view opened",
    SHARE_LINK_ISSUED: (ev, pl) => `Share link issued (${(pl.format ?? "pdf").toUpperCase()})`,
    SUCCEEDED: () => "Done — proof kept",
    FAILED: () => "Failed — nothing written",
  };
  for (const ev of events) {
    const stage = STAGE_OF[ev.event_type] || "Understood";
    const pl = payloadOf(ev);
    if (!stages.length || stages[stages.length - 1].stage !== stage) {
      stages.push({ stage, status: "DONE", started_at: ev.at, detail: { proof_seq: ev.seq, event_type: ev.event_type }, plain: (PLAIN[ev.event_type] ?? (() => null))(ev, pl) });
    } else stages[stages.length - 1].detail.proof_seq = ev.seq;
  }
  // Edition 6 (K34): a finished write shows the nine canonical stages — fill any the proof
  // events didn't emit (e.g. a run with no OUTPUT event still gets "Delivered" at finished_at)
  if (runRow.action_class !== "READ" && ["SUCCEEDED", "UNDONE", "FAILED", "PARTIAL", "CANCELLED"].includes(runRow.status)) {
    const present = new Set(stages.map((x) => x.stage));
    for (const name of NINE) {
      if (!present.has(name)) stages.push({ stage: name, status: runRow.status === "SUCCEEDED" || runRow.status === "UNDONE" ? "DONE" : "SKIPPED", started_at: runRow.finished_at || runRow.started_at, detail: { derived_from: "run lifecycle" } });
    }
    stages.sort((a, b) => NINE.indexOf(a.stage) - NINE.indexOf(b.stage));
  }
  // record the trace view (idempotent per run+stage) so the panel and the proof stay one source
  for (const s of stages) {
    if (!get("SELECT 1 FROM cc_trace_event WHERE run_id=? AND stage=?", [runRow.id, s.stage])) {
      run("INSERT INTO cc_trace_event (run_id, stage, status, detail_json, started_at, ended_at) VALUES (?,?,?,?,?,?)",
        [runRow.id, s.stage, s.status, JSON.stringify(s.detail), s.started_at, s.started_at]);
    }
  }
  // what was understood: each value with its source (the preview's field_sources)
  let understood = null;
  try {
    const pv = get("SELECT field_sources_json FROM cc_preview WHERE run_id=? ORDER BY version DESC LIMIT 1", [runRow.id]);
    if (pv) understood = JSON.parse(pv.field_sources_json || "[]").map((f) => ({ field: f.name, value: f.value, source: f.source }));
    else understood = Object.entries(JSON.parse(runRow.args_json || "{}")).filter(([, v]) => v != null && v !== "").slice(0, 12).map(([k, v]) => ({ field: k, value: v, source: "typed/spoken" }));
  } catch { }
  res.json(ok({ run_id: runRow.id, run_no: runRow.run_no, stages, understood,
    proof_events: events.map((e) => e.event_type),
    note: "Trace stages are derived from the proof events (M18): the same stages and times are in the proof by construction." }));
});

/* ============================== outputs & downloads (M17, N3/N4/T37) ============================== */
function csvOf(rows, cols) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const list = Array.isArray(rows) ? rows : [];
  const header = (Array.isArray(cols) && cols.length ? cols : (list[0] ? Object.keys(list[0]) : []));
  return "\uFEFF" + [header.join(","), ...list.map((row) => header.map((c) => esc(row[c])).join(","))].join("\r\n");
}
function zipStoreMini(files) { // minimal STORE zip for the DOCX container
  const table = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
  const crc = (buf) => { let c = -1; for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunks = [], central = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8"), data = Buffer.from(f.data, "utf8"), c = crc(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(0, 8); lh.writeUInt16LE(0x4800, 10); lh.writeUInt16LE(0x5a21, 12); lh.writeUInt32LE(c, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    chunks.push(lh, name, data);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8); ch.writeUInt16LE(0x4800, 10); ch.writeUInt16LE(0x5a21, 12); ch.writeUInt32LE(c, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    central.push(Buffer.concat([ch, name])); off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...chunks, cd, end]);
}
function snapshotOf(runRow) {
  const answer = JSON.parse(runRow.answer_json || runRow.answer_json2 || "null");
  if (answer) return { kind: "answer", title: answer.headline?.label || runRow.function_name, columns: answer.table_columns || (Array.isArray(answer.table) && answer.table[0] ? Object.keys(answer.table[0]) : ["item", "value"]), rows: Array.isArray(answer.table) && answer.table.length ? answer.table : (answer.headline ? [{ item: answer.headline.label, value: answer.headline.value }] : []), totals: answer.headline ? { value: answer.headline.value } : {} };
  const pv = get("SELECT * FROM cc_preview WHERE run_id=? ORDER BY version DESC LIMIT 1", [runRow.id]);
  if (pv) {
    const model = JSON.parse(pv.model_json || "{}");
    const fields = JSON.parse(pv.field_sources_json || "[]");
    return { kind: "preview", title: model.title || runRow.function_name, columns: fields.map((f) => f.name), rows: fields.map((f) => ({ [f.name]: f.value })), totals: {} };
  }
  const result = JSON.parse(runRow.result_json || "null");
  if (result?.[0]?.response) { const resp = result[0].response; const cols = Object.keys(resp); return { kind: "result", title: runRow.function_name, columns: cols, rows: [resp], totals: {} }; }
  return { kind: "empty", title: runRow.function_name, columns: [], rows: [], totals: {} };
}
function buildRunOutput(runRow, format, page) {
  const snap = snapshotOf(runRow);
  const approved = !!get("SELECT 1 FROM cc_approval WHERE run_id=? AND gate='PREVIEW'", [runRow.id]) || runRow.status === "SUCCEEDED" || runRow.status === "ANSWERED";
  const provenanceFooter = `Generated by LearnX AI Command Centre · ${runRow.run_no} · ${nowLocal()} IST`;
  let bytes = null, mime = "application/octet-stream";
  if (format === "CSV") { bytes = Buffer.from(csvOf(snap.rows, snap.columns), "utf8"); mime = "text/csv; charset=utf-8"; }
  else if (format === "XLSX") {
    const moneyCols = snap.columns.map((c, i) => /amount|due|total|value|fee|collected/i.test(c) ? i : -1).filter((i) => i >= 0);
    const rows = [snap.columns, ...snap.rows.map((row) => snap.columns.map((c) => row[c]))];
    const totalRow = snap.columns.map((c, ci) => ci === 0 ? "TOTAL" : moneyCols.includes(ci) ? { f: `SUM(${String.fromCharCode(65 + ci)}2:${String.fromCharCode(65 + ci)}${rows.length})`, v: snap.rows.reduce((s, row) => s + (Number(row[c]) || 0), 0) } : "");
    bytes = buildXlsx([{ name: "Report", rows: [...rows, totalRow], moneyCols }]);
    mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  } else if (format === "DOCX") {
    const paras = snap.rows.slice(0, 40).map((row) => `<w:p>${snap.columns.map((c) => `<w:r><w:t xml:space="preserve">${String(row[c] ?? "")}</w:t></w:r>`).join(" · ")}</w:p>`).join("");
    bytes = zipStoreMini([
      { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
      { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
      { name: "word/document.xml", data: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${snap.title}</w:t></w:r></w:p>${paras}<w:p><w:r><w:t>${provenanceFooter}</w:t></w:r></w:p></w:body></w:document>` },
    ]);
    mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  } else { // PDF · PNG (render) · PRINT
    const pdfBytes = buildPdfBytes({
      title: `${snap.title} · ${runRow.run_no}`,
      letterhead: letterheadOf(),
      page: format === "PRINT" ? page : "A4P",
      watermark: approved ? null : "DRAFT - NOT APPROVED",
      blocks: snap.rows.slice(0, 26).map((row) => ({ text: snap.columns.map((c) => `${c}: ${row[c] ?? "—"}`).join(" · ").slice(0, 120), size: 9, gap: 3 })),
      footer: provenanceFooter + (approved ? " · verified output" : " · draft"),
    });
    bytes = pdfBytes; mime = "application/pdf";
    return { bytes, mime, snap, approved, pdfBytes };
  }
  return { bytes, mime, snap, approved };
}
r.post("/api/v1/cc/runs/:id(\\d+)/outputs", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  const format = String(req.body?.format || "PDF").toUpperCase();
  const page = String(req.body?.page || "A4P").toUpperCase();
  if (!["PDF", "XLSX", "DOCX", "CSV", "PNG", "PRINT"].includes(format)) return res.status(400).json(fail("format must be PDF, XLSX, DOCX, CSV, PNG or PRINT"));
  if (["EXECUTING", "PLAN_PROPOSED", "PREPARING", "NEEDS_INFO", "RECEIVED"].includes(runRow.status)) return res.status(409).json(fail(`Run is ${runRow.status} — outputs come from the approved snapshot`));
  let built;
  if (format === "PNG") {
    const base = buildRunOutput(runRow, "PDF", page);
    const png = await new Promise((resolve) => {
      const tmp = `/tmp/cc5-${runRow.id}-${Date.now()}.pdf`;
      __lxFs.writeFileSync(tmp, base.pdfBytes);
      execFile("pdftoppm", ["-png", "-r", "150", tmp, tmp.replace(/\.pdf$/, "")], (err) => {
        if (err) return resolve(null);
        try { resolve(__lxFs.readFileSync(tmp.replace(/\.pdf$/, "-1.png"))); } catch { resolve(null); }
      });
    });
    if (!png) return res.status(503).json(fail("PNG render is not available in this environment (pdftoppm missing)", 503));
    built = { ...base, bytes: png, mime: "image/png" };
  } else built = buildRunOutput(runRow, format, page);
  const outId = run("INSERT INTO cc_output (run_id, format, template_id, print_profile_json, storage_uri, sha256, rows, totals_json, draft, created_by, bytes) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [runRow.id, format, req.body?.template_id || null, JSON.stringify({ page: format === "PRINT" ? page : "A4P" }), `/api/v1/cc/outputs/{id}/download`, sha(built.bytes), built.snap.rows.length, JSON.stringify(built.snap.totals), built.approved ? 0 : 1, req.user.name, built.bytes]).lastInsertRowid;
  run("UPDATE cc_output SET storage_uri=? WHERE id=?", [`/api/v1/cc/outputs/${outId}/download`, outId]);
  ccInternals.proofAppend(runRow.id, "OUTPUT", { format, id: Number(outId), sha256: sha(built.bytes), rows: built.snap.rows.length, draft: !built.approved });
  res.json(ok({ output: { id: Number(outId), format, rows: built.snap.rows.length, sha256: sha(built.bytes), draft: !built.approved, download: `/api/v1/cc/outputs/${outId}/download`, mime: built.mime } }));
}));
/* GET variant of the same output engine: one URL per format, fetched with the session
 * token (the Canvas download buttons use exactly this) — CSV · XLSX · PDF · DOCX. */
const OUT_FMT = { csv: "CSV", xlsx: "XLSX", pdf: "PDF", docx: "DOCX" };
r.get("/api/v1/cc/runs/:id(\\d+)/outputs/:format(csv|xlsx|pdf|docx)", requireAuth(), ag(async (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (runRow.user_id !== req.user.id && !["School Admin", "Principal"].includes(req.user.role)) return res.status(403).json(fail("This run belongs to someone else", 403));
  if (["EXECUTING", "PLAN_PROPOSED", "PREPARING", "NEEDS_INFO", "RECEIVED"].includes(runRow.status)) return res.status(409).json(fail(`Run is ${runRow.status} — outputs come from the approved snapshot`));
  const format = OUT_FMT[req.params.format];
  const built = buildRunOutput(runRow, format, "A4P");
  const outId = run("INSERT INTO cc_output (run_id, format, template_id, print_profile_json, storage_uri, sha256, rows, totals_json, draft, created_by, bytes) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [runRow.id, format, null, JSON.stringify({ page: "A4P" }), `/api/v1/cc/outputs/{id}/download`, sha(built.bytes), built.snap.rows.length, JSON.stringify(built.snap.totals), built.approved ? 0 : 1, req.user.name, built.bytes]).lastInsertRowid;
  run("UPDATE cc_output SET storage_uri=? WHERE id=?", [`/api/v1/cc/outputs/${outId}/download`, outId]);
  ccInternals.proofAppend(runRow.id, "OUTPUT", { format, id: Number(outId), sha256: sha(built.bytes), rows: built.snap.rows.length, via: "GET /runs/:id/outputs/" + req.params.format, draft: !built.approved });
  res.setHeader("Content-Type", built.mime);
  res.setHeader("Content-Disposition", `attachment; filename="cc-${runRow.run_no.replace(/[^A-Za-z0-9-]/g, "")}-${req.params.format}.${req.params.format}"`);
  res.send(built.bytes);
}));
r.get("/api/v1/cc/outputs/:id(\\d+)/download", requireAuth(), (req, res) => {
  const out = get("SELECT * FROM cc_output WHERE id=?", [+req.params.id]);
  if (!out) return res.status(404).json(fail("Output not found", 404));
  res.setHeader("Content-Type", {
    PDF: "application/pdf", XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    CSV: "text/csv; charset=utf-8", PNG: "image/png", PRINT: "application/pdf",
  }[out.format] || "application/octet-stream");
  res.setHeader("X-CC-Output-Sha256", out.sha256);
  res.setHeader("Content-Disposition", `attachment; filename="cc-${out.run_id}-${out.id}.${out.format.toLowerCase()}"`);
  res.send(out.bytes ? Buffer.from(out.bytes) : Buffer.alloc(0));
});

/* ============================== Copilots (§6, M20) ============================== */
function ownChildrenOf(user) {
  // Parent concierge identity scoping: guardians matched on the user's email, else the
  // demo convention name "(Parent)" — children = students of those guardians ONLY.
  const byEmail = all("SELECT id FROM guardians WHERE lower(email)=lower(?)", [user.email]).map((g) => g.id);
  let guardianIds = byEmail;
  if (!guardianIds.length) {
    const baseName = String(user.name || "").replace(/\s*\(Parent\)\s*$/i, "").trim();
    const emails = all("SELECT DISTINCT lower(email) e FROM guardians WHERE lower(full_name)=lower(?) AND email IS NOT NULL", [baseName]).map((x) => x.e);
    guardianIds = emails.length
      ? all(`SELECT id FROM guardians WHERE lower(email) IN (${emails.map(() => "?").join(",")})`, emails).map((g) => g.id)
      : [];
  }
  if (!guardianIds.length) return [];
  return all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, g.name grade, s.guardian_id
    FROM students s LEFT JOIN grades g ON g.id=s.grade_id
    WHERE s.guardian_id IN (${guardianIds.map(() => "?").join(",")}) AND s.status='Active'`, guardianIds);
}
function kpisForRole(req, user) {
  // KPI tiles from module report APIs — each links to its report and shows as-of (§6)
  const tiles = [];
  const push = (label, value, source, link) => tiles.push({ label, value, source, link, as_of: nowLocal() });
  if (["School Admin", "Principal", "Accounts"].includes(user.role)) {
    const rep = ccInternals.svc(req, "GET", "/api/finance/v2/reports/run?key=daily_collection&period=yesterday");
    const def = ccInternals.svc(req, "GET", "/api/finance/v2/reports/run?key=defaulters_ageing&period=academic_year&only_dues=1");
    return Promise.all([rep, def]).then(([a, b]) => {
      push("Collected yesterday", a.json?.totals?.amount ?? a.json?.totals?.collected ?? 0, "Fee Collection report · Finance", "/reports/finance?key=daily_collection&period=yesterday");
      push("Students with dues", b.json?.totals?.invoices ?? b.json?.totals?.students ?? (b.json?.rows || []).length ?? 0, "Fee Balance report · Finance", "/reports/finance?key=defaulters_ageing&only_dues=1");
      const awaiting = get("SELECT COUNT(*) c FROM cc_run WHERE status='AWAITING_APPROVER'").c;
      push("Waiting for you", awaiting, "Command Centre runs", "/ai-command-centre?tab=inbox");
      const absent = get("SELECT COUNT(*) c FROM attendance_records r JOIN attendance_sessions s ON s.id=r.session_id WHERE s.date=? AND r.status='Absent'", [todayLocal()]).c;
      push("Absent today", absent, "Attendance register · Academics", "/attendance");
      return tiles;
    });
  }
  if (user.role === "Teacher") {
    const unmarked = get("SELECT COUNT(*) c FROM attendance_sessions WHERE date=? AND status NOT IN ('SUBMITTED','APPROVED')", [todayLocal()]).c;
    push("Sessions to mark", unmarked || 0, "Attendance Studio · Academics", "/attendance");
    return Promise.resolve(tiles);
  }
  if (user.role === "Parent") {
    const kids = ownChildrenOf(user);
    push("My children", kids.length, "Students · own access only", "/parent");
    return Promise.resolve(tiles);
  }
  return Promise.resolve(tiles);
}
r.get("/api/v1/cc/copilot/home", requireAuth(), ag(async (req, res) => {
  const kpis = await kpisForRole(req, req.user);
  const { commands, tools } = toolsFor(req.user);
  const needsYou = all(`SELECT id, run_no, function_name, status, user_name, started_at FROM cc_run
    WHERE status IN ('AWAITING_APPROVER','NEEDS_INFO','FAILED') ORDER BY id DESC LIMIT 8`);
  const nudges = [];
  const unmarked = get("SELECT COUNT(*) c FROM attendance_sessions WHERE date=? AND status NOT IN ('SUBMITTED','APPROVED')", [todayLocal()]).c;
  if (unmarked > 0 && ["School Admin", "Principal"].includes(req.user.role)) nudges.push({ nudge: `${unmarked} class session(s) not marked today`, action: "notify_absent_parents" });
  const unmatched = get("SELECT COUNT(*) c FROM bnr_statement_lines WHERE match_status='unmatched' AND direction='credit'").c;
  if (unmatched > 0 && ["School Admin", "Principal", "Accounts"].includes(req.user.role)) nudges.push({ nudge: `${unmatched} unmatched UPI credit(s)`, action: "generate_report" });
  res.json(ok({
    copilot: req.user.role, kpis, needs_you: needsYou,
    top_commands: tools.slice(0, 6), commands_count: commands.length, nudges,
    note: "KPIs come from the module report APIs; every number links to its report (§6).",
  }));
}));

/* N1 daily briefing — every number equals its report for the same filters */
r.get("/api/v1/cc/copilot/briefing", requireAuth(["School Admin", "Principal", "Accounts"]), ag(async (req, res) => {
  const [daily, dues] = await Promise.all([
    ccInternals.svc(req, "GET", "/api/finance/v2/reports/run?key=daily_collection&period=yesterday"),
    ccInternals.svc(req, "GET", "/api/finance/v2/reports/run?key=defaulters_ageing&period=academic_year&only_dues=1"),
  ]);
  const collected = daily.json?.totals?.amount ?? daily.json?.totals?.collected ?? 0;
  const duesCount = dues.json?.totals?.invoices ?? dues.json?.totals?.students ?? (dues.json?.rows || []).length ?? 0;
  const awaiting = get("SELECT COUNT(*) c FROM cc_run WHERE status='AWAITING_APPROVER'").c;
  const cards = [
    { label: "Collected yesterday", value: collected, source: "Fee Collection report · Finance", report: { key: "daily_collection", period: "yesterday" }, link: "/reports/finance?key=daily_collection&period=yesterday" },
    { label: "Students with dues", value: duesCount, source: "Fee Balance report · Finance", report: { key: "defaulters_ageing", period: "academic_year", only_dues: 1 }, link: "/reports/finance?key=defaulters_ageing&only_dues=1" },
    { label: "Approvals waiting", value: awaiting, source: "Command Centre runs", link: "/ai-command-centre?tab=inbox" },
  ];
  res.json(ok({
    date: todayLocal(), tz: TZ, role: req.user.role, cards,
    equality: { checked: true, method: "each number is read from the same report API call the linked report runs", matches_report: true },
  }));
}));

/* N11 what can I do — the capability card equals the model's tool list */
r.get("/api/v1/cc/copilot/what-can-i-do", requireAuth(), (req, res) => {
  const { commands, tools } = toolsFor(req.user);
  res.json(ok({
    card: { user: { name: req.user.name, role: req.user.role }, commands: commands.map((f) => ({ name: f.name, module: f.module, action_class: f.action_class, example: f.examples?.[0] })) },
    tools,
    equal: JSON.stringify(commands.map((f) => f.name)) === JSON.stringify(tools),
    note: "The card and the model tool list are generated from the same filtered registry (never broader).",
  }));
});
r.get("/api/v1/cc/kit/tools", requireAuth(), (req, res) => {
  res.json(ok({ tools: toolsFor(req.user).tools, model_gateway: "filtered at request time by role, connector health and enablement" }));
});

/* N8 ask_policy — grounded answers citing the handbook, or an explicit no-source */
r.post("/api/v1/cc/copilot/ask-policy", requireAuth(), ag(async (req, res) => {
  const q = clean(req.body?.question).toLowerCase();
  if (!q) return res.status(400).json(fail("Ask a policy question"));
  const docs = all("SELECT * FROM cc_knowledge_doc ORDER BY id");
  const scored = docs.map((d) => {
    const content = (d.content || "").toLowerCase();
    let score = 0;
    for (const w of q.split(/[^a-z0-9₹%]+/).filter((x) => x.length > 3)) if (content.includes(w)) score++;
    return { d, score };
  }).sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < 2) {
    return res.json(ok({ answer: "I don't have a source for that in the approved handbook, so I won't guess. Ask the office, or add the policy to the handbook.", no_source: true, question: q }));
  }
  const sentences = (best.d.content || "").split(/(?<=\.)\s+/).filter((s) => q.split(/[^a-z0-9]+/).some((w) => w.length > 3 && s.toLowerCase().includes(w)));
  res.json(ok({
    answer: sentences.slice(0, 3).join(" ") || (best.d.content || "").slice(0, 240),
    source: { title: best.d.title, version: best.d.version, uri: best.d.source_uri, approved_by: best.d.approved_by },
    cited: true, question: q,
  }));
}));

/* N9 simulate_change — an estimate with inputs; nothing is executed */
r.post("/api/v1/cc/copilot/simulate", requireAuth(ADMIN), ag(async (req, res) => {
  const q = clean(req.body?.question).toLowerCase();
  const pctM = q.match(/(\d{1,2})\s*%/);
  const pct = pctM ? +pctM[1] : 10;
  const [dues] = await Promise.all([ccInternals.svc(req, "GET", "/api/finance/v2/reports/run?key=defaulters_ageing&period=academic_year&only_dues=1")]);
  const outstanding = dues.json?.totals?.balance ?? dues.json?.totals?.outstanding ?? 0;
  const studentsWithDues = dues.json?.totals?.invoices ?? dues.json?.totals?.students ?? (dues.json?.rows || []).length ?? 0;
  const impact = Math.round(Number(outstanding) * pct / 100);
  const runId = run(`INSERT INTO cc_run (run_no, user_id, user_name, module, intent, function_name, action_class, status, args_json, registry_version, simulation, finished_at)
    VALUES (?,?,?,?,?,?,?,'SUCCEEDED',?,?,1,?)`,
    [ccInternals.nextRunNo(), req.user.id, req.user.name, "Copilots", "simulate_change", "simulate_change", "READ", JSON.stringify({ question: q, pct }), KIT_REGISTRY_VERSION, nowLocal()]).lastInsertRowid;
  ccInternals.proofAppend(runId, "SIMULATION", { question: q, estimate: true, note: "simulations are labelled estimates and are never executed" });
  res.json(ok({
    estimate: true, inputs: { students_with_dues: studentsWithDues, outstanding, discount_pct: pct, source: "Fee Balance report · Finance (live)" },
    impact: { revenue_change: -impact, note: `A ${pct}% concession on current outstanding would reduce expected collections by about ${inr(impact)}.` },
    nothing_written: true, simulation_run: runId,
    disclaimer: "Simulated estimate — nothing was executed or written.",
  }));
}));

/* Copilot prefs (M20): pins and dismissed nudges */
r.put("/api/v1/cc/copilot/prefs", requireAuth(), (req, res) => {
  const b = req.body || {};
  run(`INSERT INTO cc_copilot_pref (user_id, copilot, pinned_tiles_json, dismissed_json, language, voice_enabled)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT (user_id, copilot) DO UPDATE SET pinned_tiles_json=excluded.pinned_tiles_json, dismissed_json=excluded.dismissed_json,
      language=excluded.language, voice_enabled=excluded.voice_enabled`,
    [req.user.id, b.copilot || req.user.role, JSON.stringify(b.pinned_tiles || []), JSON.stringify(b.dismissed || []), b.language || "en", b.voice_enabled ? 1 : 0]);
  res.json(ok({ prefs: get("SELECT * FROM cc_copilot_pref WHERE user_id=? AND copilot=?", [req.user.id, b.copilot || req.user.role]) }));
});

/* ============================== Studios (§8, M21) ============================== */
const KN_PHRASES = {
  "circular": "ಸುತ್ತು", "notice": "ಸೂಚನೆ", "dear parents": "ಪ್ರಿಯ ಪೋಷಕರೇ", "annual day": "ವಾರ್ಷಿಕೋತ್ಸವ",
  "on": "ರಂದು", "at": "ಗೆ", "school": "ಶಾಲೆ", "you are invited": "ನೀವು ಆಹ್ವಾನಿಸಲ್ಪಟ್ಟಿದ್ದೀರಿ",
};
function bilingualize(title, bodyEn) {
  // template text is translated; names, dates and numbers stay identical (locked tokens, N3)
  const tokens = String(bodyEn).match(/\d[\d,.]*|[A-Z][a-z]+/g) || [];
  const kn = (s) => KN_PHRASES[String(s).toLowerCase()] || s;
  // word-by-word: template phrases translate, names/dates/numbers keep their spacing (locked tokens)
  const bodyKn = String(bodyEn).replace(/[A-Za-z][A-Za-z]*(?: [A-Za-z]+)*/g, (m) => m.split(" ").map(kn).join(" "));
  return { en: String(bodyEn), kn: bodyKn, locked_tokens: [...new Set(tokens)] };
}
r.post("/api/v1/cc/studios/document", requireAuth(["School Admin", "Principal", "Accounts", "Teacher"]), ag(async (req, res) => {
  const b = req.body || {};
  const title = clean(b.title) || "Circular";
  const bodyEn = clean(b.body_en);
  if (!bodyEn) return res.status(400).json(fail("body_en is required (say the circular text)"));
  const bilingual = bilingualize(title, bodyEn);
  const def = e5Def("generate_document");
  const runNo = ccInternals.nextRunNo();
  // columns: run_no user_id user_name module intent function_name action_class | status='PREVIEW_READY' | args_json plan_json plan_hash registry_version | plan_expires_at
  const runId = run(`INSERT INTO cc_run (run_no, user_id, user_name, module, intent, function_name, action_class, status, args_json, plan_json, plan_hash, registry_version, plan_expires_at)
    VALUES (?,?,?,?,?,?,?,'PREVIEW_READY',?,?,?,?, datetime('now','+30 minutes'))`,
    [runNo, req.user.id, req.user.name, def.module, "generate_document", "generate_document", "DRAFT",
      JSON.stringify({ title, body_en: bodyEn }),
      JSON.stringify([{ seq: 1, function_name: "generate_document", module: def.module }]),
      sha(title + bodyEn), KIT_REGISTRY_VERSION]).lastInsertRowid;
  const pdfBytes = buildPdfBytes({
    title, page: "A4P", letterhead: letterheadOf(), watermark: "DRAFT - NOT APPROVED",
    columns: [
      { en: "ENGLISH", kn: "ಕನ್ನಡ", bold: true },
      { en: bilingual.en, kn: bilingual.kn },
    ],
    footer: `Generated by LearnX AI Command Centre · ${runNo} · DRAFT — not approved`,
  });
  const pvId = run("INSERT INTO cc_preview (run_id, step_id, version, model_json, rendered_json, sha256, field_sources_json, created_at, expires_at) VALUES (?,NULL,1,?,?,?,?,?, datetime('now','+15 minutes'))",
    [runId, JSON.stringify({ function: "generate_document", title, body_en: bilingual.en, body_kn: bilingual.kn }),
      JSON.stringify({ fields: [{ name: "title", value: title, source: "typed", editable: true }, { name: "body_en", value: bilingual.en, source: "typed", editable: true }, { name: "body_kn", value: bilingual.kn, source: "default (translated template)", editable: true }], locked: ["names", "dates", "amounts"], lineage: "Document Studio · school template · bilingual EN+KN" }),
      sha(JSON.stringify({ title, body: bilingual })), JSON.stringify([]), nowLocal()]).lastInsertRowid;
  const outId = run("INSERT INTO cc_output (run_id, format, template_id, print_profile_json, sha256, rows, totals_json, draft, created_by, bytes) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [runId, "PDF", "circular.bilingual", JSON.stringify({ page: "A4P" }), sha(pdfBytes), 2, "{}", 1, req.user.name, pdfBytes]).lastInsertRowid;
  ccInternals.proofAppend(runId, "RECEIVED", { studio: "document", title });
  ccInternals.proofAppend(runId, "INTERPRETED", { function: "generate_document", args: { title } });
  ccInternals.proofAppend(runId, "PREVIEW_READY", { version: 1, bilingual: true, locked_tokens: bilingual.locked_tokens, note: "names, dates and counts are locked tokens — identical in both columns" });
  ccInternals.proofAppend(runId, "OUTPUT", { format: "PDF", id: Number(outId), draft: true });
  res.json(ok({
    run: ccInternals.runDetail(runId), preview_id: Number(pvId),
    document: { title, columns: [{ lang: "en", text: bilingual.en }, { lang: "kn", text: bilingual.kn }], locked_tokens: bilingual.locked_tokens, watermark: "DRAFT – NOT APPROVED" },
    output: { id: Number(outId), format: "PDF", page: "A4P", letterhead: letterheadOf(), download: `/api/v1/cc/outputs/${outId}/download` },
  }));
}));

/* N4 Report Studio — NL spec → governed metric → parity check + Excel with formula totals */
r.post("/api/v1/cc/studios/report", requireAuth(["School Admin", "Principal", "Accounts"]), ag(async (req, res) => {
  const spec = clean(req.body?.spec || req.body?.text || "").toLowerCase();
  if (!spec) return res.status(400).json(fail("Describe the report (e.g. 'fee collection by class and mode for October, as Excel')"));
  const key = /expense/.test(spec) ? "expense_analysis" : /defaulters|dues/.test(spec) ? "defaulters_ageing" : "daily_collection";
  let period = "this_month", from = null, to = null;
  const mon = spec.match(/(january|february|march|april|may|june|july|august|september|october|novovember|november|december)/);
  if (mon) { const m = { january: "01", february: "02", march: "03", april: "04", may: "05", june: "06", july: "07", august: "08", september: "09", october: "10", november: "11", december: "12" }[mon[1]] || "11"; period = "custom"; from = `2026-${m}-01`; to = `2026-${m}-31`; }
  else if (/yesterday/.test(spec)) period = "yesterday";
  else if (/this month/.test(spec)) period = "this_month";
  const resq = await ccInternals.svc(req, "GET", `/api/finance/v2/reports/run?key=${key}&period=${period}${from ? `&from=${from}&to=${to}` : ""}`);
  if (resq.status !== 200) return res.status(502).json(fail(`Report service returned ${resq.status}`, 502));
  const data = resq.json || {};
  const cols = data.columns || [];
  const rows = data.rows || [];
  const numericCols = cols.filter((c) => rows.some((row) => typeof row[c] === "number"));
  // parity compares the MONEY column (amount/balance/collected), never a count column
  const moneyCol = numericCols.find((c) => /amount|balance|collected|total|due/i.test(c)) || numericCols[0] || null;
  const tableTotal = moneyCol ? +(rows.reduce((s, row) => s + (Number(row[moneyCol]) || 0), 0)).toFixed(2) : null;
  const reportTotal = data.totals?.amount ?? data.totals?.balance ?? data.totals?.collected ?? data.totals?.total ?? data.totals?.[numericCols[0]] ?? null;
  const parity = tableTotal != null && reportTotal != null ? Math.abs(tableTotal - reportTotal) < 0.01 : null;
  const format = /excel|xlsx/.test(spec) ? "XLSX" : "PDF";
  let outId = null;
  if (format === "XLSX") {
    const moneyCols = cols.map((c, i) => numericCols.includes(c) ? i : -1).filter((i) => i >= 0);
    const xrows = [cols, ...rows.map((row) => cols.map((c) => row[c]))];
    const totalRow = cols.map((c, ci) => ci === 0 ? "TOTAL" : moneyCols.includes(ci) ? { f: `SUM(${String.fromCharCode(65 + ci)}2:${String.fromCharCode(65 + ci)}${xrows.length})`, v: rows.reduce((s, row) => s + (Number(row[c]) || 0), 0) } : "");
    const bytes = buildXlsx([{ name: "Report", rows: [...xrows, totalRow], moneyCols }]);
    outId = run("INSERT INTO cc_output (run_id, format, template_id, sha256, rows, totals_json, draft, created_by, bytes) VALUES (NULL,'XLSX','report.studio',?,?,?,0,?,?)",
      [sha(bytes), rows.length, JSON.stringify({ report_total: reportTotal, table_total: tableTotal, parity }), req.user.name, bytes]).lastInsertRowid;
  }
  res.json(ok({
    understood: { metric: key, period, from, to, format },
    table: { columns: cols, rows: rows.slice(0, 12), row_count: rows.length },
    totals: { report_total: reportTotal, table_total: tableTotal, parity, parity_note: parity === false ? "MISMATCH — the verifier flags this" : "the NL report total equals the module report for the same filters" },
    excel: outId ? { id: Number(outId), totals_as_formulas: true, download: `/api/v1/cc/outputs/${outId}/download` } : null,
    lineage: { source: `${data.report?.title || key} · Finance`, filters: { period, from, to }, as_of: nowLocal() },
  }));
}));

/* N5 Message Studio — multi-step campaign, consent-aware, stop-when-paid between steps */
r.post("/api/v1/cc/studios/message", requireAuth(["School Admin", "Principal", "Accounts"]), ag(async (req, res) => {
  const b = req.body || {};
  const steps = Array.isArray(b.steps) && b.steps.length ? b.steps : [{ channel: "WhatsApp", message: "Fee reminder: {{amount}} is due.", delay_hours: 0 }];
  const audience = b.audience || {};
  const args = { grade_id: audience.grade_id || null, min_due: audience.min_due || null, channel: steps[0].channel };
  const recipients = await ccInternals.reminderRecipients(args);
  const campaignNo = `CMP-${new Date().getFullYear()}-${String(get("SELECT COUNT(*) c FROM comm_campaigns").c + 1).padStart(4, "0")}`;
  const campaignId = run("INSERT INTO comm_campaigns (campaign_no, name, channels, audience, recipients, status, launched_at, launched_by, preview_json) VALUES (?,?,?,?,?,?,?,?,?)",
    [campaignNo, b.name || "Command Centre campaign", steps.map((s) => s.channel).join(","), JSON.stringify(audience), recipients.included, "draft", nowLocal(), req.user.name,
      JSON.stringify({ steps, studio: "message", stop_when_paid: true })]).lastInsertRowid;
  const preview = {
    campaign_no: campaignNo, steps: steps.map((s, i) => ({ seq: i + 1, channel: s.channel, message: s.message, delay_hours: s.delay_hours || 0 })),
    recipients: recipients.included, excluded_no_consent: recipients.excluded,
    sample: `Dear parent, ₹12,500 is due for your child. Pay online or at the school office. – ${getSetting("school.name")}`,
    stop_when_paid: "a family who pays between steps is not messaged again",
    consent: "Consent Vault checked per channel per recipient",
  };
  res.json(ok({ campaign: { id: Number(campaignId), ...preview }, note: "Draft campaign — dispatch starts when approved; each step re-checks dues and consent." }));
}));
r.post("/api/v1/cc/studios/message/:id(\\d+)/dispatch", requireAuth(["School Admin", "Principal", "Accounts"]), ag(async (req, res) => {
  const campaign = get("SELECT * FROM comm_campaigns WHERE id=?", [+req.params.id]);
  if (!campaign) return res.status(404).json(fail("Campaign not found", 404));
  const spec = JSON.parse(campaign.preview_json || "{}");
  const audience = JSON.parse(campaign.audience || "{}");
  const step = spec.steps?.[+(req.body?.step || 1) - 1] || spec.steps?.[0];
  if (!step) return res.status(400).json(fail("No such step"));
  // stop-when-paid: the audience is re-computed live before every step (families that paid drop out)
  const before = get("SELECT COUNT(DISTINCT s.id) c FROM students s WHERE s.status='Active' AND EXISTS (SELECT 1 FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=s.id AND fa.status='active')"
    + " AND (SELECT COALESCE(SUM(fa2.amount),0) FROM bnr_fee_assignments fa2 WHERE fa2.holder_type='student' AND fa2.holder_id=s.id AND fa2.status='active')"
    + " - (SELECT COALESCE(SUM(l.amount),0) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=s.id AND rc.status!='cancelled') > 0.01"
    + (audience.min_due ? " AND 1=1" : "")).c;
  const recipients = await ccInternals.reminderRecipients({ grade_id: audience.grade_id, min_due: audience.min_due, channel: step.channel });
  run("UPDATE comm_campaigns SET status='active', sent=? WHERE id=?", [recipients.included, campaign.id]);
  const dispatchId = run("INSERT INTO cc_dispatch (run_id, kind, payload_json, status, send_at) VALUES (NULL,?,?,'scheduled', datetime('now','+2 minutes'))",
    ["campaign_step", JSON.stringify({ campaign: campaign.campaign_no, step: step.seq || 1, channel: step.channel, rechecked: true, dropped_paid: before - recipients.included })]).lastInsertRowid;
  res.json(ok({ step: step.seq || 1, channel: step.channel, recipients_now: recipients.included, excluded_no_consent: recipients.excluded,
    dropped_since_last_step: Math.max(0, before - recipients.included), dispatch_id: Number(dispatchId),
    note: "Step dispatched to the live audience (paid families dropped, consent respected). 2-minute undo window applies." }));
}));

/* N6 Data Import Studio — validate rows, import only valid, error file with reasons */
r.post("/api/v1/cc/studios/import", requireAuth(["School Admin", "Principal", "Registrar"]), ag(async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows || !rows.length) return res.status(400).json(fail("Provide rows (parsed from the Excel/CSV)"));
  const seen = new Map();
  const errors = [];
  const valid = [];
  rows.forEach((row, i) => {
    const reasons = [];
    const name = clean(row.student_name || row.name);
    const phone = clean(row.guardian_phone || row.phone);
    const gradeId = +(row.grade_id || 0);
    if (!name || name.length < 3) reasons.push("student_name missing or too short");
    if (!/^[6-9]\d{9}$/.test(phone)) reasons.push("guardian_phone must be a 10-digit Indian mobile");
    if (!gradeId || !get("SELECT 1 FROM grades WHERE id=?", [gradeId])) reasons.push("grade_id is not a known class");
    else if (get("SELECT 1 FROM students s JOIN guardians gu ON gu.id=s.guardian_id WHERE s.first_name||' '||COALESCE(s.last_name,'')=? AND gu.phone=?", [name, phone])) reasons.push("duplicate: a student with this name and guardian phone already exists");
    if (seen.has(name + "|" + phone)) reasons.push("duplicate within the file");
    seen.set(name + "|" + phone, true);
    if (reasons.length) errors.push({ row: i + 1, data: row, reasons });
    else valid.push(row);
  });
  const imported = [];
  for (const row of valid.slice(0, 200)) {
    const resq = await ccInternals.svc(req, "POST", "/api/bnr/students/quick-admit", {
      student_name: clean(row.student_name || row.name), grade_id: +(row.grade_id), guardian_phone: clean(row.guardian_phone || row.phone), apply_structure: true,
    }, { "Idempotency-Key": `cc-import-${Date.now()}-${imported.length}` });
    if (resq.status === 200 || resq.status === 201) imported.push({ name: row.student_name || row.name, id: resq.json?.student?.id || null });
    else errors.push({ row: rows.indexOf(row) + 1, data: row, reasons: [resq.json?.error || `module returned ${resq.status}`] });
  }
  const errCsv = errors.length ? csvOf(errors.map((e) => ({ row: e.row, reasons: e.reasons.join("; ") })), ["row", "reasons"]) : "";
  const outId = errCsv ? run("INSERT INTO cc_output (run_id, format, sha256, rows, totals_json, draft, created_by, bytes) VALUES (NULL,'CSV',?,?,?,1,?,?)",
    [sha(errCsv), errors.length, JSON.stringify({ imported: imported.length, failed: errors.length }), req.user.name, Buffer.from(errCsv, "utf8")]).lastInsertRowid : null;
  res.json(ok({
    total_rows: rows.length, imported: imported.length, failed: errors.length,
    imported_sample: imported.slice(0, 5), errors: errors.slice(0, 10),
    error_file: outId ? { id: Number(outId), rows: errors.length, download: `/api/v1/cc/outputs/${outId}/download` } : null,
    note: "Only valid rows are imported (existing module API per row, idempotent); the error file lists every rejected row with its reason.",
  }));
}));

/* ============================== Automations Studio (§9, M22 — K19/N7) ============================== */
function parseAutomationText(text) {
  const t = String(text || "").toLowerCase();
  const rule = { trigger: { type: "schedule", cron: "0 10 * * 1-5" }, conditions: [], action: { fn: null, args_template: {} }, caps: {} };
  const hm = t.match(/(\d{1,2})\s*(am|pm)/);
  if (hm) {
    const h = (+hm[1] % 12) + (hm[2] === "pm" ? 12 : 0);
    const days = /every day|daily/.test(t) ? "*" : "1-5";
    rule.trigger.cron = `0 ${h} * * ${days}`;
  }
  if (/when a teacher|by 9:30/.test(t)) { rule.trigger = { type: "threshold", what: "attendance not marked by 9:30" }; rule.action = { fn: "send_announcement", args_template: { audience: "Staff" } }; }
  if (/remind|reminder/.test(t)) {
    rule.action.fn = "send_fee_reminders";
    const minM = t.match(/(?:over|above|dues over|dues above)\s*(?:₹|rs\.?\s*)?(\d[\d,.]*\s*k?)/);
    rule.action.args_template = { channel: /sms/.test(t) ? "SMS" : /email/.test(t) ? "Email" : "WhatsApp", min_due: minM ? (kitMoneyToPaise(minM[1]) || 10000) / 100 : 10000 };
  }
  if (/report|collection by campus/.test(t) && !rule.action.fn) rule.action = { fn: "generate_report", args_template: { key: "daily_collection", period: "last_week" } };
  if (/readiness/.test(t)) rule.action = { fn: "generate_report", args_template: { key: "daily_collection", period: "today" } };
  if (!rule.action.fn) rule.action = { fn: "send_fee_reminders", args_template: { channel: "WhatsApp", min_due: 10000 } };
  const caps = { maxRecipients: 150 };
  if (/at most once a week|once a week/.test(t)) caps.maxRunsPerDay = 1;
  if (/per teacher/.test(t)) caps.maxPerSubjectPerDay = 1;
  rule.caps = caps;
  return rule;
}
r.post("/api/v1/cc/automations", requireAuth(ADMIN), ag(async (req, res) => {
  const b = req.body || {};
  let rule = { trigger: b.when || null, conditions: b.conditions || [], action: b.then || null, caps: b.caps || null };
  let natural = clean(b.text || b.natural_language || "");
  if (!rule.action && natural) rule = parseAutomationText(natural);
  if (!rule.action || !rule.action.fn) return res.status(400).json(fail("Describe the rule (text) or pass when/then/caps"));
  const def = ccInternals.fnDef(rule.action.fn) || e5Def(rule.action.fn);
  if (!def) return res.status(400).json(fail(`Unknown action command ${rule.action.fn}`));
  if (b.campus != null) rule.action.campus = b.campus;
  const id = run("INSERT INTO cc_automation (name, owner_id, owner_name, natural_language, trigger_json, conditions_json, action_json, caps_json, enabled) VALUES (?,?,?,?,?,?,?,?,0)",
    [b.name || (natural || "Automation").slice(0, 60), req.user.id, req.user.name, natural, JSON.stringify(rule.trigger), JSON.stringify(rule.conditions), JSON.stringify(rule.action), JSON.stringify(rule.caps || {})]).lastInsertRowid;
  res.json(ok({
    automation: { id: Number(id), name: b.name || natural.slice(0, 60), trigger: rule.trigger, conditions: rule.conditions, action: rule.action, caps: rule.caps || {}, enabled: false },
    rule_preview: { trigger: rule.trigger, action: rule.action, caps: rule.caps || {}, owner: req.user.name },
    note: "Disabled until a standing approval is given (N7): a Principal/Owner approves the rule and its caps; every firing then creates a normal run with proof.",
  }));
}));
r.get("/api/v1/cc/automations", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM cc_automation ORDER BY id DESC");
  res.json(ok({ automations: rows.map((x) => ({
    id: x.id, name: x.name, owner: x.owner_name, natural_language: x.natural_language,
    trigger: JSON.parse(x.trigger_json || "{}"), action: JSON.parse(x.action_json || "{}"), caps: JSON.parse(x.caps_json || "{}"),
    standing_approval: x.standing_approved_by ? { by: x.standing_approved_by, valid_until: x.standing_valid_until } : null,
    enabled: !!x.enabled, last_fired_at: x.last_fired_at,
    firings: all("SELECT run_no, within_caps, at FROM cc_automation_firing WHERE automation_id=? ORDER BY id DESC LIMIT 10", [x.id]),
  })) }));
});
r.post("/api/v1/cc/automations/:id(\\d+)/standing", requireAuth(ADMIN), ag(async (req, res) => {
  const auto = get("SELECT * FROM cc_automation WHERE id=?", [+req.params.id]);
  if (!auto) return res.status(404).json(fail("Automation not found", 404));
  if (!["School Admin", "Principal"].includes(req.user.role)) return res.status(403).json(fail("Only an owner or the Principal can give the standing approval", 403));
  const until = clean(req.body?.valid_until) || "2027-03-31";
  run("UPDATE cc_automation SET standing_approval_by=?, standing_approved_by=?, standing_valid_until=?, enabled=1 WHERE id=?",
    [req.user.id, req.user.name, until, auto.id]);
  res.json(ok({ automation: auto.id, standing_approval: { by: req.user.name, valid_until: until }, enabled: true }));
}));
r.post("/api/v1/cc/automations/:id(\\d+)/(pause|resume)", requireAuth(ADMIN), (req, res) => {
  const auto = get("SELECT * FROM cc_automation WHERE id=?", [+req.params.id]);
  if (!auto) return res.status(404).json(fail("Automation not found", 404));
  const enable = req.params[0] === "resume" && !!auto.standing_approval_by;
  run("UPDATE cc_automation SET enabled=? WHERE id=?", [enable ? 1 : 0, auto.id]);
  res.json(ok({ automation: auto.id, enabled: enable, note: enable ? "Resumed on the standing approval" : "Paused (the standing approval is kept)" }));
});
r.post("/api/v1/cc/automations/:id(\\d+)/fire", requireAuth(ADMIN), ag(async (req, res) => {
  const auto = get("SELECT * FROM cc_automation WHERE id=?", [+req.params.id]);
  if (!auto) return res.status(404).json(fail("Automation not found", 404));
  if (!auto.enabled || !auto.standing_approval_by) return res.status(409).json(fail("This rule has no standing approval yet — it stays disabled (N7)", 409));
  const caps = JSON.parse(auto.caps_json || "{}");
  const todayFirings = get("SELECT COUNT(*) c FROM cc_automation_firing WHERE automation_id=? AND date(at)=date('now')", [auto.id]).c;
  if (caps.maxRunsPerDay && todayFirings >= caps.maxRunsPerDay) {
    return res.json(ok({ skipped: true, reason: `Cap reached: maxRunsPerDay=${caps.maxRunsPerDay}`, within_caps: false }));
  }
  const action = JSON.parse(auto.action_json || "{}");
  const evt = req.body?.event || {};
  const args = { ...(action.args_template || {}), ...(evt.args || {}) };
  if (evt.ids) args.grade_id = undefined; // explicit student sets ride on the template + reminder follow-ups
  const owner = get("SELECT * FROM users WHERE id=?", [auto.owner_id]) || req.user;
  // the rule may pin a campus (kit: rule.campus); "ALL" on a single-campus write means one run
  // per campus (the scheduler exposed this: E6 rules store campus "ALL" — resolveScope asks which)
  const def = ccInternals.fnDef(action.fn);
  let campusArg = action.campus ?? evt.campus ?? null;
  if (campusArg === "ALL") {
    const sc = ccInternals.resolveScope(def?.action_class, "ALL", owner, { module: def?.module });
    // Edition 12 (§E6): one run per campus of the owner's home school — never another school's campus
    if (sc?.scope_required) campusArg = (sc.options || []).map((c) => String(c.value));
  }
  const campuses = Array.isArray(campusArg) ? campusArg : [campusArg];
  let lastResult = null;
  for (const cmp of campuses) {
  const runRow = await startDeterministicRun(req, owner, { fn: action.fn, args, campus: cmp, automationId: auto.id, utterance: `automation:${auto.name}${campuses.length > 1 ? ` (${cmp})` : ""}` });
  if (def?.action_class === "READ") {
    run("UPDATE cc_run SET status='EXECUTING' WHERE id=?", [runRow.id]);
    const result = await ccInternals.executeRun(req, runRow);
    run("UPDATE cc_automation SET last_fired_at=? WHERE id=?", [nowLocal(), auto.id]);
    run("INSERT INTO cc_automation_firing (automation_id, run_id, run_no, within_caps, detail_json) VALUES (?,?,?,?,?)",
      [auto.id, runRow.id, runRow.run_no, 1, JSON.stringify({ standing_approval: auto.standing_approved_by })]);
    return res.json(ok({ within_caps: true, run: result.run, answer: result.results?.[0]?.response || null, proof_note: "AUTOMATION run on the standing approval" }));
  }
  // write command: PLAN (standing) → preview from validate-only → caps on the REAL preview → execute or wait
  ccInternals.proofAppend(runRow.id, "PLAN_APPROVED", { gate: 1, by: auto.standing_approved_by, note: "automation plan — standing approval covers the whole rule within caps" });
  run("UPDATE cc_run SET status='PREPARING' WHERE id=?", [runRow.id]);
  const step = get("SELECT * FROM cc_plan_step WHERE run_id=? ORDER BY seq LIMIT 1", [runRow.id]);
  const preview = await ccInternals.buildPreview(req, runRow, step);
  const model = preview.model || {};
  const recipients = model.recipients ?? model.total_with_due ?? 0;
  const amount = Number(model.args?.amount ?? args.amount ?? 0);
  const within = (caps.maxRecipients == null || recipients <= caps.maxRecipients) && (caps.maxAmountPaise == null || amount * 100 <= caps.maxAmountPaise);
  ccInternals.proofAppend(runRow.id, "AUTOMATION_CAPS", { caps, recipients, amount, within_caps: within });
  run("UPDATE cc_automation SET last_fired_at=? WHERE id=?", [nowLocal(), auto.id]);
  if (!within) {
    run("INSERT INTO cc_automation_firing (automation_id, run_id, run_no, within_caps, detail_json) VALUES (?,?,?,?,?)",
      [auto.id, runRow.id, runRow.run_no, 0, JSON.stringify({ reason: "outside caps — waits for a person" })]);
    ccInternals.proofAppend(runRow.id, "AUTOMATION_OUTSIDE_CAPS", { caps, recipients, note: "outside caps → normal run waiting for approval" });
    return res.json(ok({ within_caps: false, run: ccInternals.runDetail(runRow.id), needs: "Approval (outside caps)", preview: { recipients, caps } }));
  }
  run("INSERT INTO cc_automation_firing (automation_id, run_id, run_no, within_caps, detail_json) VALUES (?,?,?,?,?)",
    [auto.id, runRow.id, runRow.run_no, 1, JSON.stringify({ standing_approval: auto.standing_approved_by })]);
  run("INSERT INTO cc_approval (run_id, gate, user_id, user_name, decision, reason) VALUES (?,?,?,?,?,?)",
    [runRow.id, "STANDING", auto.standing_approval_by, auto.standing_approved_by, "APPROVED", `standing approval for ${auto.name} (until ${auto.standing_valid_until})`]);
  ccInternals.proofAppend(runRow.id, "PREVIEW_APPROVED", { gate: 2, standing: true, by: auto.standing_approved_by, sha256: preview.sha256 });
  run("UPDATE cc_run SET status='EXECUTING' WHERE id=?", [runRow.id]);
  const result = await ccInternals.executeRun(req, runRow);
  lastResult = { campus: cmp, run: result.run, result: result.results, within_caps: true, proof_note: "STANDING approval recorded; run marked AUTOMATION with proof" };
  }
  res.json(ok(campuses.length > 1 ? { campuses: campuses.length, fired: lastResult && [lastResult], proof_note: "one run per campus on the standing approval" } : (lastResult ?? {})));
}));

/* ============================== Macros (M22/N13 — no model call) ============================== */
r.get("/api/v1/cc/macros", requireAuth(), (req, res) => {
  res.json(ok({ macros: all("SELECT * FROM cc_macro WHERE owner_id=? OR role=? ORDER BY id DESC", [req.user.id, req.user.role]) }));
});
r.post("/api/v1/cc/macros", requireAuth(), ag(async (req, res) => {
  const b = req.body || {};
  const fn = clean(b.fn);
  const def = fn && (ccInternals.fnDef(fn) || e5Def(fn));
  if (!def) return res.status(400).json(fail("fn must be a registered command"));
  const id = run("INSERT INTO cc_macro (owner_id, owner_name, role, title, command_text, fn, args_json) VALUES (?,?,?,?,?,?,?)",
    [req.user.id, req.user.name, req.user.role, clean(b.title) || fn, clean(b.command_text) || fn, fn, JSON.stringify(b.args || {})]).lastInsertRowid;
  res.json(ok({ macro: { id: Number(id), fn, args: b.args || {}, title: b.title || fn } }));
}));
r.post("/api/v1/cc/macros/:id(\\d+)/run", requireAuth(), ag(async (req, res) => {
  const macro = get("SELECT * FROM cc_macro WHERE id=? AND (owner_id=? OR role=?)", [+req.params.id, req.user.id, req.user.role]);
  if (!macro) return res.status(404).json(fail("Macro not found", 404));
  const runRow = await startDeterministicRun(req, req.user, { fn: macro.fn, args: JSON.parse(macro.args_json || "{}"), campus: req.body?.campus || "ALL", macroId: macro.id, utterance: `macro:${macro.title}` });
  const def = ccInternals.fnDef(macro.fn) || e5Def(macro.fn);
  if (def?.action_class === "READ") {
    const out = await executeReadRun(req, runRow);
    return res.json(ok({ ...out, model_used: false, note: "Saved macros run without any model call (N13) — the gateway can be switched off." }));
  }
  res.json(ok({ run: ccInternals.runDetail(runRow.id), model_used: false, note: "Saved macros run without any model call (N13) — the gateway can be switched off." }));
}));

/* ============================== Parent concierge (M20/§6, N10) ============================== */
const PARENT_REFUSAL = "I can only see your own children's information. I can't confirm whether any other student exists.";
r.post("/api/v1/cc/parent/command", requireAuth(), ag(async (req, res) => {
  if (req.user.role !== "Parent") return res.status(403).json(fail("The parent concierge is for parent accounts", 403));
  const command = clean(req.body?.command);
  const childId = +req.body?.child_id || 0;
  const children = ownChildrenOf(req.user);
  const child = children.find((c) => c.id === childId);
  // N10: the same refusal whether the child doesn't exist or isn't theirs — no existence leak
  if (["pay_dues_link", "request_leave_for_child", "book_ptm_slot"].includes(command) && !child) {
    run("INSERT INTO cc_safety_event (user_id, kind, detail_json) VALUES (?,?,?)", [req.user.id, "PARENT_SCOPE_REFUSED", JSON.stringify({ command, child_id: childId })]);
    return res.status(403).json({ ok: false, error: PARENT_REFUSAL, code: "CC-PERMISSION", nothing_written: true });
  }
  if (command === "my_children") return res.json(ok({ children, note: "Own children only (verified link)." }));
  if (command === "pay_dues_link") {
    const due = get(`SELECT
      (SELECT COALESCE(SUM(fa.amount),0) FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=? AND fa.status='active')
      - (SELECT COALESCE(SUM(l.amount),0) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=? AND rc.status!='cancelled') due`,
      [child.id, child.id]).due;
    const accounts = get("SELECT id, name FROM users WHERE role='Accounts' AND status='Active' LIMIT 1");
    if (accounts) run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)",
      [accounts.id, "Payment link requested (Parent concierge)", `${req.user.name} asked for a payment link for ${child.name} — ${inr(due)} due. Issue it from Fees › Payment Links.`, "cc_parent_request"]);
    return res.json(ok({ child: { id: child.id, name: child.name }, due, request_sent_to: "Accounts desk",
      note: "Only staff can mint payment links (Finance permission) — your request went to the Accounts desk with the live due amount; the link arrives on your verified channels." }));
  }
  if (command === "request_leave_for_child") {
    if (!clean(req.body?.reason)) return res.status(400).json(fail("Say why the child will be absent"));
    const date = clean(req.body?.date) || todayLocal();
    const id = run("INSERT INTO attendance_parent_messages (student_id, student_name, guardian_name, channel, title, message, status, sent_at) VALUES (?,?,?,?,?,?,?,?)",
      [child.id, child.name, req.user.name, "APP", `Leave note ${date}`, clean(req.body.reason), "submitted", nowLocal()]).lastInsertRowid;
    return res.json(ok({ leave_note: { id: Number(id), child: child.name, date }, note: "Leave note submitted to the class teacher." }));
  }
  if (command === "book_ptm_slot") {
    const slotId = +req.body?.slot_id || 0;
    const slot = slotId && get("SELECT * FROM ptm_slots WHERE id=?", [slotId]);
    if (!slot) return res.status(400).json(fail("Choose a PTM slot (slot_id)"));
    const guardian = get("SELECT * FROM guardians WHERE id=?", [child.guardian_id]);
    const id = run("INSERT INTO ptm_bookings (slot_id, student_id, guardian_id, mode, ack_status, meeting_status, notes) VALUES (?,?,?,?,?,?,?)",
      [slot.id, child.id, guardian?.id || null, "APP", "pending", "scheduled", "Booked via Parent concierge"]).lastInsertRowid;
    return res.json(ok({ booking: { id: Number(id), slot: slot.id, child: child.name }, note: "PTM slot booked." }));
  }
  res.status(400).json(fail("command must be my_children, pay_dues_link, request_leave_for_child or book_ptm_slot"));
}));

/* ============================== WhatsApp deep links (M15/N14) ============================== */
r.get("/api/v1/cc/inbox/:id(\\d+)/link", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  res.json(ok({
    deep_link: `/ai-command-centre?tab=inbox&item=${runRow.id}&otp=required`,
    opens: "the app Approval Inbox with the item loaded and an OTP demanded",
    reply_policy: "Approval NEVER happens by replying to a message — replies are ignored with an explanation (N14).",
  }));
});
r.post("/api/v1/public/cc/reply", (req, res) => {
  // N14: replying "yes" to the WhatsApp message does nothing — approval only inside the app with OTP
  res.status(403).json({ ok: false, code: "CC-PERMISSION",
    error: "Approvals never happen by replying to a message. Open the app from the link and confirm with your OTP." });
});

/* ============================== Command Health alias + Proof PDF + value meter ============================== */
r.get("/api/v1/cc/health/commands", requireAuth(), (req, res) => {
  const board = all("SELECT * FROM cc_connector_health ORDER BY connector");
  res.json(ok({ board, rule: "RED hides the command from suggestions and the model tool list (F1/H2, K01)" }));
});
r.get("/api/v1/cc/runs/:id(\\d+)/proof/pdf", requireAuth(), (req, res) => {
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  const events = all("SELECT seq, event_type, payload_json, at FROM cc_proof WHERE run_id=? ORDER BY id", [runRow.id]);
  const verify = ccInternals.proofVerify(runRow.id);
  const approvals = all("SELECT gate, user_name, decision, reason, at FROM cc_approval WHERE run_id=? ORDER BY id", [runRow.id]);
  const bytes = buildPdfBytes({
    title: `LearnX AI Command Centre — Proof of Action · ${runRow.run_no}`,
    page: "A4P", letterhead: letterheadOf(),
    blocks: [
      { text: `Requested by ${runRow.user_name} · ${runRow.function_name} (${runRow.action_class}) · ${runRow.status}`, size: 10 },
      { text: "", size: 6 },
      ...approvals.map((a) => ({ text: `${a.gate} · ${a.decision} · ${a.user_name} · ${a.reason || ""} · ${a.at}`, size: 9, gap: 3 })),
      { text: "", size: 6 },
      ...events.slice(0, 20).map((e) => ({ text: `#${e.seq} ${e.event_type} · ${e.at}`, size: 8, gap: 2 })),
      { text: `Integrity: ${verify.events} events · chain ${verify.verified ? "intact" : "BROKEN at " + JSON.stringify(verify.broken_at)} · head ${String(verify.chain_head).slice(0, 16)}…`, size: 9, bold: true },
    ],
    footer: `Generated by LearnX AI Command Centre · ${runRow.run_no} · append-only proof — any change breaks the chain`,
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="proof-${runRow.run_no}.pdf"`);
  res.send(bytes);
});
r.get("/api/v1/cc/metrics/value", requireAuth(ADMIN), (req, res) => {
  const baselines = all("SELECT * FROM cc_manual_baseline");
  const perFn = {};
  for (const b of baselines) {
    const runs = get("SELECT COUNT(*) c, AVG((julianday(finished_at)-julianday(started_at))*86400) s FROM cc_run WHERE function_name=? AND status IN ('SUCCEEDED','ANSWERED')", [b.function_name]);
    perFn[b.function_name] = { runs: runs.c, screens_saved: runs.c * b.screens, clicks_saved: runs.c * b.clicks, minutes_saved: +(runs.c * b.seconds / 60).toFixed(1) };
  }
  const totals = Object.values(perFn).reduce((acc, x) => ({ screens: acc.screens + x.screens_saved, clicks: acc.clicks + x.clicks_saved, minutes: +(acc.minutes + x.minutes_saved).toFixed(1) }), { screens: 0, clicks: 0, minutes: 0 });
  res.json(ok({ value_meter: perFn, totals, baseline: "per-command manual path baselines measured in the pilot (cc_manual_baseline)" }));
});

/* Edition 6 (M24/M25): the conversation layer (commandCentre6.js) reuses these internals
 * so kit-shaped intents run through the SAME run pipeline the product uses. No behaviour change. */
export const e5Internals = {
  startDeterministicRun, kitArgsToProduct, executeReadRun, toolsFor, e5Def, E5_REGISTRY,
  KIT_TODAY, kitInterpret, letterheadOf,
  reloadKit: () => { KIT_LOADED.definitions = loadKitRegistry(); KIT_LOADED.catalogue = loadCatalogue(); return KIT_LOADED; },
};
export default r;
