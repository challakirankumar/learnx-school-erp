// LearnX Suite Volume 2 — module-specific endpoints (wow items + document prints).
// Complements suiteCore.js (generic registers, reports, docs, Control Tower):
//   • Fleet: cost dashboard + Fuel Guard list + Payout Desk linkage
//   • Store: Price Memory + smart reorder
//   • Assets: depreciation run (draft → post) + Scan-to-Report QR lookup
//   • Donations: Impact Report (auto-drafted, human-edited) + receipt / utilisation certificate prints
//   • Events: one-click Event P&L print + settlement
//   • Wallet: POS sale with Parent Control Wallet (limits + allowed items), top-up,
//     refund (approval), monthly hostel & mess billing
//   • Compliance: Never-miss calendar with escalation ladder
//   • Vault: e-Sign with OTP + auditor request lists
//   • Budget: cycle publish + board pack generate
//   • Portals: OTP sign-in + parent / staff / vendor self-service (own records only)
//   • Master Data: duplicate merge (never delete), change requests, data health
import { Router } from "express";
import { createHash, randomInt } from "crypto";
import { all, get, run, ok, fail, requireAuth, getSetting } from "../lib/db.js";
import { docShell, emitPostingEvent } from "./accountingV2.js";

const r = Router();
// V14 (§17/§21): Auditor is read-only — in READ, never in WRITE/APPROVE.
const READ = ["School Admin", "Principal", "Accounts", "Registrar", "HOD", "Teacher", "Transport Manager", "HR Manager", "Auditor"];
const WRITE = ["School Admin", "Principal", "Accounts"];
const APPROVE = ["School Admin", "Principal"];

const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
const Q = (sql, ...params) => all(sql, params);
const Q1 = (sql, ...params) => get(sql, params);
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const pad = (n, w = 4) => String(n).padStart(w, "0");
const clean = (v) => String(v ?? "").trim();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (n) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (iso) => { const d = String(iso || ""); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : (d || "—"); };
function schoolMeta() {
  // Print standard (user request): the school letterhead on every suite document
  // (donation receipts, POs, event P&L, wallet statements…) reads the LIVE school
  // settings — board, affiliation, address, phone, email — never a stale hardcode.
  return {
    name: getSetting("school.name") || "Silver Oak High School",
    code: getSetting("school.code") || "SOHS",
    address: getSetting("school.address") || "12 Silver Oak Avenue, Indiranagar, Bengaluru, Karnataka 560038",
    phone: getSetting("school.phone") || "+91 80 4123 5600",
    email: getSetting("school.email") || "office@silveroakhigh.edu.in",
    affiliation: `Affiliation No. ${getSetting("school.affiliation_no") || "1130457"} · ${getSetting("school.board") || "CBSE"}`,
    principal: getSetting("school.principal") || "Principal",
    session: getSetting("school.session") || "2026-27",
  };
}
function auditSuite(req, action, entity, entityId, detail) {
  try {
    const prev = Q1("SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1")?.hash || null;
    const actor = req?.user?.name || "System";
    const detailStr = detail ? JSON.stringify(detail) : null;
    const id = run(`INSERT INTO audit_events (actor_id, actor, role, action, entity, entity_id, detail, prev_hash, created_at)
      VALUES (?,?,?,?,?,?,?,?,datetime('now'))`, [req?.user?.id ?? null, actor, req?.user?.role ?? "System", action, entity, String(entityId ?? ""), detailStr, prev]).lastInsertRowid;
    const canonical = `${prev}|${actor}|${action}|${entity}|${entityId}|${detailStr || ""}`;
    run("UPDATE audit_events SET hash=? WHERE id=?", [sha256(canonical), id]);
  } catch (e) { console.warn("[suite-mod] audit:", e.message); }
}

/* stocktake lines are stored as a JSON array; the historical Task 62 seed stored a
   plain object — treat anything that is not an array as an empty count sheet */
function parseStocktakeLines(json) {
  try { const v = JSON.parse(json || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

function sendDocHtml(res, html, slug) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (slug) res.setHeader("X-Doc-Slug", slug);
  res.send(html);
}
function requestApproval({ module, entity, entity_id, title, amount, requested_by }) {
  run(`INSERT INTO suite_approvals (module, entity, entity_id, title, amount, requested_by, requested_at, status, sla_due)
    VALUES (?,?,?,?,?,?,?, 'pending', datetime('now','+2 days'))`,
    [module, entity, String(entity_id ?? ""), title, r2(amount || 0), requested_by || "Module owner", nowLocal()]);
}

/* ============================ M1 Fleet overview + Fuel Guard ============================ */
r.get("/api/suite/v2/fleet/overview", requireAuth(READ), (req, res) => {
  const mtd = todayLocal().slice(0, 8) + "01";
  const vehicles = Q("SELECT COUNT(*) c FROM fleet_vehicles WHERE status='active'").c;
  const fuelMtd = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM fleet_fuel_log WHERE entry_date >= ?", mtd).v);
  const fuelYtd = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM fleet_fuel_log").v);
  const maintYtd = r2(Q1("SELECT COALESCE(SUM(cost),0) v FROM fleet_service_orders WHERE status='completed'").v);
  const km = Q1("SELECT COALESCE(AVG(km_run),0) v FROM fleet_trip_sheets").v;
  const guard = Q(`SELECT f.*, v.reg_no, v.tank_capacity FROM fleet_fuel_log f JOIN fleet_vehicles v ON v.id=f.vehicle_id
    WHERE f.flags_json LIKE '%fuel_guard%' ORDER BY f.entry_date DESC`);
  const perChild = (() => {
    const routes = Q("SELECT DISTINCT route_id FROM fleet_vehicles WHERE route_id IS NOT NULL").length || 1;
    const carried = Q1("SELECT COALESCE(SUM(students_carried),0) v FROM fleet_trip_sheets").v || 1;
    const days = Q1("SELECT COUNT(DISTINCT trip_date) v FROM fleet_trip_sheets").v || 1;
    return r2((fuelYtd + maintYtd) / carried * days);
  })();
  res.json(ok({
    kpis: { vehicles, fuel_mtd: fuelMtd, fuel_ytd: fuelYtd, maint_ytd: maintYtd, cost_per_child_per_day: perChild, avg_trip_km: r2(km) },
    fuel_guard: guard.map((g) => {
      let flags = []; try { flags = JSON.parse(g.flags_json).fuel_guard || []; } catch { }
      return { id: g.id, vehicle: g.reg_no, date: g.entry_date, litres: g.litres, tank: g.tank_capacity, amount: g.amount, flags };
    }),
    payout_link: "Fuel paid through the Payout Desk creates the Fuel Log entry automatically — mileage and cost per km update without extra entry.",
  }));
});

/* ============================ M2 Store overview + smart reorder ============================ */
r.get("/api/suite/v2/store/overview", requireAuth(READ), (req, res) => {
  const items = Q("SELECT * FROM store_items ORDER BY name");
  const reorder = items.filter((i) => i.stock_qty < i.reorder_level).map((i) => {
    const issued30 = Q1(`SELECT COALESCE(SUM(qty),0) v FROM store_movements WHERE item_id=? AND kind='issue' AND move_date >= date('now','-90 days')`, [i.id]).v;
    const avgRate = Q1(`SELECT COALESCE(AVG(rate),0) v FROM store_movements WHERE item_id=? AND kind='issue'`, [i.id]).v || i.avg_cost;
    return { ...i, quarterly_consumption: issued30, suggested_qty: Math.max(0, Math.ceil((issued30 || i.reorder_level) - i.stock_qty + i.reorder_level)), suggested_value: r2(Math.max(0, Math.ceil((issued30 || i.reorder_level) - i.stock_qty + i.reorder_level)) * avgRate) };
  });
  const stockValue = r2(Q1("SELECT COALESCE(SUM(stock_qty*avg_cost),0) v FROM store_items").v);
  const openPo = Q1("SELECT COUNT(*) c FROM store_pos WHERE status IN ('draft','approved')")?.c ?? 0;
  const pendingBills = Q1("SELECT COUNT(*) c FROM store_bills WHERE status='pending'")?.c ?? 0;
  res.json(ok({
    kpis: { items: items.length, below_reorder: reorder.length, stock_value: stockValue, open_pos: openPo, pending_bills: pendingBills },
    reorder,
    price_memory_note: "Price Memory shows the last three prices and vendors while raising an indent — see any item's preview.",
  }));
});

/* ============================ M3 Assets: depreciation + Scan-to-Report ============================ */
r.get("/api/suite/v2/assets/overview", requireAuth(READ), (req, res) => {
  const active = Q("SELECT COUNT(*) c FROM asset_register WHERE status='active'").c;
  const gross = r2(Q1("SELECT COALESCE(SUM(cost),0) v FROM asset_register WHERE status='active'").v);
  const openTickets = Q("SELECT COUNT(*) c FROM asset_tickets WHERE status IN ('open','assigned')").c;
  const overdueSla = Q("SELECT COUNT(*) c FROM asset_tickets WHERE status IN ('open','assigned') AND sla_due < datetime('now')").c;
  const lastRun = Q1("SELECT * FROM asset_depreciation_runs ORDER BY id DESC LIMIT 1");
  res.json(ok({
    kpis: { active_assets: active, gross_block: gross, open_tickets: openTickets, overdue_sla: overdueSla },
    last_depreciation: lastRun ? { ...lastRun, lines: (() => { try { return JSON.parse(lastRun.lines_json || "[]"); } catch { return []; } })() } : null,
    scan_note: "Scan an asset's QR to raise a ticket with asset and location prefilled — Scan-to-Report.",
  }));
});
/* Depreciation run: draft (computed) → post (single journal through the posting engine) */
r.get("/api/suite/v2/assets/depreciation/draft", requireAuth(READ), (req, res) => {
  const period = clean(req.query.period) || todayLocal().slice(0, 7);
  const lines = Q(`SELECT a.id, a.tag_no, a.name, a.cost, c.life_years, c.name category
    FROM asset_register a JOIN asset_categories c ON c.id=a.category_id WHERE a.status='active' AND c.life_years > 0`)
    .map((a) => ({ asset_id: a.id, tag_no: a.tag_no, name: a.name, category: a.category, monthly: r2(a.cost / (a.life_years * 12)) }))
    .filter((l) => l.monthly > 0);
  const total = r2(lines.reduce((s, l) => s + l.monthly, 0));
  res.json(ok({ period, lines, total }));
});
r.post("/api/suite/v2/assets/depreciation/run", requireAuth(WRITE), (req, res) => {
  const period = clean(req.body?.period) || todayLocal().slice(0, 7);
  const draft = Q(`SELECT a.id, a.tag_no, a.name, a.cost, c.life_years FROM asset_register a JOIN asset_categories c ON c.id=a.category_id WHERE a.status='active' AND c.life_years > 0`)
    .map((a) => ({ asset_id: a.id, tag_no: a.tag_no, name: a.name, monthly: r2(a.cost / (a.life_years * 12)) }))
    .filter((l) => l.monthly > 0);
  const total = r2(draft.reduce((s, l) => s + l.monthly, 0));
  if (total <= 0) return res.status(400).json(fail("Nothing to depreciate"));
  const n = Q1("SELECT COUNT(*) c FROM asset_depreciation_runs").c + 1;
  const runNo = `DEP-2026-${pad(n, 4)}`;
  const ins = run(`INSERT INTO asset_depreciation_runs (run_no, period, status, total, lines_json, run_by, created_at)
    VALUES (?,?,?,?,?,?,?)`, [runNo, period, "draft", total, JSON.stringify(draft), req.user.name, nowLocal()]);
  let voucher_no = null;
  try {
    const evx = emitPostingEvent({ source_module: "Assets", source_id: `dep-${ins.lastInsertRowid}`, event_type: "depreciation.run",
      payload: { amount: total, date: todayLocal(), narration: `Depreciation for ${period} — ${draft.length} assets (run ${runNo})` }, actor: req.user.name });
    voucher_no = evx?.voucher?.voucher_no || null;
    if (voucher_no) run("UPDATE asset_depreciation_runs SET status='posted', voucher_no=?, posted_at=? WHERE id=?", [voucher_no, nowLocal(), ins.lastInsertRowid]);
  } catch (e) { console.warn("[suite-mod] dep post:", e.message); }
  auditSuite(req, "DEPRECIATION_RUN", "asset_depreciation_run", ins.lastInsertRowid, { run_no: runNo, total });
  res.json(ok({ id: Number(ins.lastInsertRowid), run_no: runNo, total, voucher_no, status: voucher_no ? "posted" : "draft" }));
});
/* asset categories (for create forms) */
r.get("/api/suite/v2/assets/categories", requireAuth(READ), (req, res) => {
  res.json(ok({ rows: Q("SELECT id, name, life_years, method FROM asset_categories ORDER BY id") }));
});
/* Scan-to-Report: QR token → asset + prefilled ticket */
r.get("/api/suite/v2/assets/scan/:token", requireAuth(READ), (req, res) => {
  const asset = Q1("SELECT * FROM asset_register WHERE qr_token=?", [req.params.token]);
  if (!asset) return res.status(404).json(fail("Unknown asset QR"));
  res.json(ok({ asset, scan_to_report: true }));
});
/* Asset disposal request (goes to approvals) */
r.post("/api/suite/v2/assets/:id/dispose", requireAuth(WRITE), (req, res) => {
  const a = Q1("SELECT * FROM asset_register WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Asset not found"));
  if (a.status !== "active") return res.status(400).json(fail(`Asset is ${a.status}`));
  requestApproval({ module: "Assets", entity: "asset_disposal", entity_id: a.id, title: `Disposal — ${a.name} (${a.tag_no})`, amount: r2(a.cost * 0.4), requested_by: req.user.name });
  auditSuite(req, "DISPOSAL_REQUEST", "asset", a.id, { tag_no: a.tag_no });
  res.json(ok({ requested: true, note: "Disposal awaits approval — the ledger entry posts only after the Principal decides." }));
});

/* ---- M3 / V09: physical verification drive — record a sighting, close with variance ---- */
r.post("/api/suite/v2/assets/verification/:id/record", requireAuth(WRITE), (req, res) => {
  const d = Q1("SELECT * FROM asset_verification_drives WHERE id=?", [req.params.id]);
  if (!d) return res.status(404).json(fail("Verification drive not found"));
  if (d.status !== "open") return res.status(400).json(fail(`Drive ${d.drive_no} is ${d.status}`));
  const assetId = Number(req.body?.asset_id);
  const lines = JSON.parse(d.lines_json || "[]");
  const line = lines.find((l) => l.asset_id === assetId);
  if (!line) return res.status(404).json(fail("Asset is not part of this drive"));
  line.found = req.body?.found === false ? false : true;
  line.seen_location = clean(req.body?.seen_location) || (line.found ? line.expected_location : null);
  line.sighted_by = req.user.name;
  run("UPDATE asset_verification_drives SET lines_json=? WHERE id=?", [JSON.stringify(lines), d.id]);
  auditSuite(req, "VERIFICATION_SIGHTING", "asset_verification_drive", d.id, { asset_id: assetId, found: line.found, seen_location: line.seen_location });
  res.json(ok({ drive_no: d.drive_no, asset_id: assetId, found: line.found, sighted: lines.filter((l) => l.found != null).length, total: lines.length }));
});
r.post("/api/suite/v2/assets/verification/:id/close", requireAuth(APPROVE), (req, res) => {
  const d = Q1("SELECT * FROM asset_verification_drives WHERE id=?", [req.params.id]);
  if (!d) return res.status(404).json(fail("Verification drive not found"));
  if (d.status !== "open") return res.status(400).json(fail(`Drive ${d.drive_no} is already ${d.status}`));
  const lines = JSON.parse(d.lines_json || "[]");
  const found = lines.filter((l) => l.found === true).length;
  const missing = lines.filter((l) => l.found === false).length;
  const notSighted = lines.filter((l) => l.found == null).length;
  const moved = lines.filter((l) => l.found && l.seen_location && l.expected_location && l.seen_location !== l.expected_location).length;
  const missingLines = lines.filter((l) => l.found === false);
  for (const m of missingLines) {
    requestApproval({ module: "Assets", entity: "asset_verification", entity_id: m.asset_id, title: `Verification — ${m.name} (${m.tag_no}) not sighted`, amount: r2(m.cost || 0), requested_by: req.user.name });
  }
  run(`UPDATE asset_verification_drives SET status='closed', found_count=?, missing_count=?, moved_count=?, notes=?, closed_by=?, closed_at=? WHERE id=?`,
    [found, missing, moved, clean(req.body?.notes) || `Closed with ${found} verified, ${missing} missing, ${moved} moved.`, req.user.name, nowLocal(), d.id]);
  auditSuite(req, "VERIFICATION_CLOSED", "asset_verification_drive", d.id, { drive_no: d.drive_no, found, missing, moved, not_sighted: notSighted });
  res.json(ok({ drive_no: d.drive_no, status: "closed", found, missing, moved, not_sighted: notSighted,
    note: missing > 0 ? `${missing} missing asset(s) sent to the approvals inbox for review — assets are never deleted.` : "Register verified — no exceptions." }));
});
/* verification report print (§15 M3) */
r.get("/api/suite/v2/assets/verification/print", requireAuth(READ), (req, res) => {
  const d = Q1("SELECT * FROM asset_verification_drives ORDER BY id DESC LIMIT 1");
  const lines = d ? JSON.parse(d.lines_json || "[]") : [];
  const body = `
    <h2 class="dt">Asset Verification Report</h2>
    <div class="dsub">${d ? `Drive ${esc(d.drive_no)} · ${dmy(d.drive_date)} · ${esc(d.scope)} · ${d.status}` : "No drive yet"}</div>
    <table class="doc" style="margin-top:8px">
      <thead><tr><th>Tag</th><th>Asset</th><th>Expected at</th><th>Sighted</th><th>Seen at</th><th>Status</th></tr></thead>
      <tbody>${lines.map((l) => `<tr><td>${esc(l.tag_no)}</td><td>${esc(l.name)}</td><td>${esc(l.expected_location || "—")}</td>
        <td>${l.found == null ? "—" : (l.found ? "Yes" : "No")}</td><td>${esc(l.found ? (l.seen_location || l.expected_location || "—") : "—")}</td>
        <td>${l.found === false ? "Missing — review" : (l.seen_location && l.expected_location && l.seen_location !== l.expected_location ? "Moved" : "Verified")}</td></tr>`).join("") || `<tr><td colspan="6" style="text-align:center;color:#5B6B8C">No drive recorded</td></tr>`}</tbody>
      ${d ? `<tfoot><tr class="tot"><td>${esc(d.drive_no)}</td><td>${lines.length} assets</td><td></td><td>${d.found_count} found</td><td></td><td>${d.missing_count} missing · ${d.moved_count} moved</td></tr></tfoot>` : ""}
    </table>
    <div class="sign"><div class="s"><div class="line">Counted by</div>Facilities</div><div class="s"><div class="line">Verified by</div>Assets owner</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: "Asset Verification Report", docMeta: ["Assets & Maintenance", "Physical verification"], bodyHtml: body, school: schoolMeta(), verifyUrl: null, footerNote: "Missing assets go to the approvals inbox — the register is never edited to match a count." }), "asset-verification");
});

/* ---- M2: stocktake record + close (variance report; stock adjusted by movement rows) ---- */
r.post("/api/suite/v2/store/stocktakes/:id/record", requireAuth(WRITE), (req, res) => {
  const t = Q1("SELECT * FROM store_stocktakes WHERE id=?", [req.params.id]);
  if (!t) return res.status(404).json(fail("Stocktake not found"));
  if (t.status !== "open") return res.status(400).json(fail(`Take ${t.take_no} is ${t.status}`));
  const itemId = Number(req.body?.item_id);
  const counted = Number(req.body?.counted_qty);
  if (counted < 0) return res.status(400).json(fail("Counted quantity cannot be negative"));
  const lines = parseStocktakeLines(t.lines_json);
  const line = lines.find((l) => l.item_id === itemId);
  if (!line) return res.status(404).json(fail("Item is not part of this stocktake"));
  line.counted_qty = counted;
  run("UPDATE store_stocktakes SET lines_json=? WHERE id=?", [JSON.stringify(lines), t.id]);
  auditSuite(req, "STOCKTAKE_COUNT", "store_stocktake", t.id, { item_id: itemId, counted_qty: counted, book_qty: line.book_qty });
  res.json(ok({ take_no: t.take_no, item_id: itemId, variance: r2(counted - line.book_qty), counted_lines: lines.filter((l) => l.counted_qty != null).length, total: lines.length }));
});
r.post("/api/suite/v2/store/stocktakes/:id/close", requireAuth(APPROVE), (req, res) => {
  const t = Q1("SELECT * FROM store_stocktakes WHERE id=?", [req.params.id]);
  if (!t) return res.status(404).json(fail("Stocktake not found"));
  if (t.status !== "open") return res.status(400).json(fail(`Take ${t.take_no} is already ${t.status}`));
  const lines = parseStocktakeLines(t.lines_json);
  const counted = lines.filter((l) => l.counted_qty != null);
  const varianceValue = r2(counted.reduce((s, l) => s + (l.counted_qty - l.book_qty) * (l.avg_cost || 0), 0));
  for (const l of counted) {
    const diff = r2(l.counted_qty - l.book_qty);
    if (diff === 0) continue;
    run(`INSERT INTO store_movements (item_id, move_date, kind, qty, rate, ref_no, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      [l.item_id, todayLocal(), "adjustment", diff, l.avg_cost || 0, t.take_no, req.user.name, nowLocal()]);
    run("UPDATE store_items SET stock_qty=? WHERE id=?", [l.counted_qty, l.item_id]);
  }
  run(`UPDATE store_stocktakes SET status='closed', variance_value=? WHERE id=?`, [varianceValue, t.id]);
  auditSuite(req, "STOCKTAKE_CLOSED", "store_stocktake", t.id, { take_no: t.take_no, counted: counted.length, variance_value: varianceValue });
  res.json(ok({ take_no: t.take_no, status: "closed", counted_lines: counted.length, variance_value: varianceValue,
    note: Math.abs(varianceValue) > 5000 ? "Variance above ₹5,000 — post a stock adjustment voucher from Vouchers after review (confirm treatment with the CA)." : "Stock adjusted to the counted quantities; variance recorded for the audit file." }));
});
/* stocktake variance print (§15 M2) */
r.get("/api/suite/v2/store/stocktakes/print", requireAuth(READ), (req, res) => {
  const t = Q1("SELECT * FROM store_stocktakes ORDER BY id DESC LIMIT 1");
  const lines = t ? parseStocktakeLines(t.lines_json) : [];
  const body = `
    <h2 class="dt">Stocktake Variance</h2>
    <div class="dsub">${t ? `Take ${esc(t.take_no)} · ${dmy(t.take_date)} · ${t.status}` : "No stocktake yet"}</div>
    <table class="doc" style="margin-top:8px">
      <thead><tr><th>SKU</th><th>Item</th><th class="r">Book</th><th class="r">Counted</th><th class="r">Variance</th><th class="r">Value</th></tr></thead>
      <tbody>${lines.map((l) => `<tr><td>${esc(l.sku)}</td><td>${esc(l.name)}</td><td class="r">${l.book_qty}</td>
        <td class="r">${l.counted_qty ?? "—"}</td><td class="r">${l.counted_qty == null ? "—" : r2(l.counted_qty - l.book_qty)}</td>
        <td class="r">${l.counted_qty == null ? "—" : fmt(r2((l.counted_qty - l.book_qty) * (l.avg_cost || 0)))}</td></tr>`).join("") || `<tr><td colspan="6" style="text-align:center;color:#5B6B8C">No stocktake recorded</td></tr>`}</tbody>
      ${t ? `<tfoot><tr class="tot"><td>${esc(t.take_no)}</td><td>${lines.length} items</td><td></td><td></td><td></td><td class="r">${fmt(t.variance_value || 0)}</td></tr></tfoot>` : ""}
    </table>
    <div class="sign"><div class="s"><div class="line">Counted by</div>Store keeper</div><div class="s"><div class="line">Verified by</div>Accounts</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: "Stocktake Variance", docMeta: ["Procurement & Store", "Stocktake"], bodyHtml: body, school: schoolMeta(), verifyUrl: null, footerNote: "Adjustments are recorded as stock movements — the books keep the full audit trail." }), "stocktake-variance");
});

/* ---- M2: quotes comparative statement (§13: "Quotes and comparative statement") ---- */
r.get("/api/suite/v2/store/quotes/comparative", requireAuth(READ), (req, res) => {
  const indentId = Number(req.query.indent_id) || Q1("SELECT indent_id FROM store_quotes ORDER BY id LIMIT 1")?.indent_id;
  if (!indentId) return res.json(ok({ indent: null, quotes: [], note: "No quotes recorded yet." }));
  const indent = Q1("SELECT * FROM store_indents WHERE id=?", [indentId]);
  const quotes = Q(`SELECT q.*, p.display_name vendor, p.gstin FROM store_quotes q LEFT JOIN parties p ON p.id=q.vendor_party_id WHERE q.indent_id=? ORDER BY q.amount`, [indentId]);
  const lowest = quotes[0] || null;
  res.json(ok({ indent, quotes, lowest_quote: lowest ? { quote_no: lowest.quote_no, vendor: lowest.vendor, amount: lowest.amount } : null,
    note: quotes.length >= 3 ? "Minimum three quotes compared as required above the threshold (§13 M2)." : "Fewer than three quotes — record more before converting to a PO." }));
});
r.get("/api/suite/v2/store/quotes/comparative/print", requireAuth(READ), (req, res) => {
  const indentId = Number(req.query.indent_id) || Q1("SELECT indent_id FROM store_quotes ORDER BY id LIMIT 1")?.indent_id;
  const indent = indentId ? Q1("SELECT * FROM store_indents WHERE id=?", [indentId]) : null;
  const quotes = indentId ? Q(`SELECT q.*, p.display_name vendor FROM store_quotes q LEFT JOIN parties p ON p.id=q.vendor_party_id WHERE q.indent_id=? ORDER BY q.amount`, [indentId]) : [];
  const lowest = quotes[0];
  const body = `
    <h2 class="dt">Comparative Statement of Quotes</h2>
    <div class="dsub">${indent ? `Indent ${esc(indent.indent_no)} · ${esc(indent.department)} · needed by ${dmy(indent.needed_by)}` : "No indent"}</div>
    <table class="doc" style="margin-top:8px">
      <thead><tr><th>Quote</th><th>Vendor</th><th class="r">Amount (₹)</th><th class="r">GST (₹)</th><th class="r">Total (₹)</th><th class="r">Delivery (days)</th><th>Remarks</th></tr></thead>
      <tbody>${quotes.map((q) => `<tr${lowest && q.id === lowest.id ? ' class="sel"' : ""}><td>${esc(q.quote_no)}</td><td>${esc(q.vendor || "—")}</td>
        <td class="r">${fmt(q.amount)}</td><td class="r">${fmt(q.gst)}</td><td class="r">${fmt(r2((q.amount || 0) + (q.gst || 0)))}</td>
        <td class="r">${q.delivery_days ?? "—"}</td><td>${lowest && q.id === lowest.id ? "L1 — lowest" : esc(q.notes || "—")}</td></tr>`).join("") || `<tr><td colspan="7" style="text-align:center;color:#5B6B8C">No quotes for this indent</td></tr>`}</tbody>
    </table>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Purchase Office</div><div class="s"><div class="line">Verified by</div>Department Head</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: "Comparative Statement of Quotes", docMeta: ["Procurement & Store", "Quote comparison"], bodyHtml: body, school: schoolMeta(), verifyUrl: null, footerNote: "Price Memory shows the last three paid rates while raising the indent — this sheet closes the loop." }), "quote-comparative");
});

/* ---- M5: participant consent toggle (parent consent tracking with reminders, §13 M5) ---- */
r.post("/api/suite/v2/events/participants/:id/consent", requireAuth(WRITE), (req, res) => {
  const p = Q1("SELECT * FROM event_participants WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Participant not found"));
  const status = clean(req.body?.status);
  if (!["pending", "received", "declined"].includes(status)) return res.status(400).json(fail("Consent status must be pending, received or declined"));
  run("UPDATE event_participants SET consent_status=? WHERE id=?", [status, p.id]);
  auditSuite(req, "CONSENT_UPDATED", "event_participant", p.id, { from: p.consent_status, to: status, participant: p.participant_name });
  res.json(ok({ id: p.id, participant_name: p.participant_name, consent_status: status }));
});

/* ============================ M4 Donations: overview + Impact Report + prints ============================ */
r.get("/api/suite/v2/donations/overview", requireAuth(READ), (req, res) => {
  const total = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_entries").v);
  const donors = Q1("SELECT COUNT(DISTINCT donor_party_id) c FROM donation_entries").c;
  const restricted = r2(Q1(`SELECT COALESCE(SUM(d.amount),0) v FROM donation_entries d JOIN donation_funds f ON f.id=d.fund_id WHERE f.restricted=1`).v);
  const utilised = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_utilisations").v);
  const pledgesOpen = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_pledges WHERE status IN ('open','part_paid')").v);
  const funds = Q("SELECT f.*, (SELECT COALESCE(SUM(amount),0) FROM donation_entries d WHERE d.fund_id=f.id) received, (SELECT COALESCE(SUM(amount),0) FROM donation_utilisations u WHERE u.fund_id=f.id) utilised FROM donation_funds f ORDER BY f.id").map((f) => ({ ...f, available: r2(f.received - f.utilised) }));
  res.json(ok({ kpis: { total, donors, restricted, utilised, pledges_open: pledgesOpen }, funds }));
});
/* Donation receipt print (branded, QR-verified) */
r.get("/api/suite/v2/donations/entries/:id/print", requireAuth(READ), (req, res) => {
  const d = Q1(`SELECT d.*, p.display_name donor, p.mobile, f.name fund, f.restricted, c.name campaign
    FROM donation_entries d LEFT JOIN parties p ON p.id=d.donor_party_id LEFT JOIN donation_funds f ON f.id=d.fund_id
    LEFT JOIN donation_campaigns c ON c.id=d.campaign_id WHERE d.id=?`, [req.params.id]);
  if (!d) return res.status(404).json(fail("Donation not found"));
  const school = schoolMeta();
  const verifyUrl = d.verify_token ? `https://schoolerp.space-z.ai/verify/doc/${d.verify_token}` : null;
  const body = `
    <h2 class="dt">Donation Receipt</h2>
    <div class="dsub">80G eligible where applicable · ${esc(d.fund ? `${d.fund}${d.restricted ? " (restricted)" : ""}` : "General")}</div>
    <table class="kv">
      <tr><td class="k">Receipt no</td><td class="v">${esc(d.receipt_no)}</td><td class="k">Date</td><td class="v">${dmy(d.donate_date)}</td></tr>
      <tr><td class="k">Donor</td><td class="v">${esc(d.anonymous ? "Well-wisher (anonymous)" : d.donor)}</td><td class="k">Mode</td><td class="v">${esc(d.mode)}</td></tr>
      <tr><td class="k">Campaign</td><td class="v">${esc(d.campaign || "—")}</td><td class="k">Voucher</td><td class="v">${esc(d.voucher_no || "—")}</td></tr>
    </table>
    <table class="doc" style="margin-top:10px">
      <thead><tr><th>Purpose</th><th class="r">Amount (₹)</th></tr></thead>
      <tbody><tr><td>${esc(d.purpose || "Donation")}</td><td class="r">${fmt(d.amount)}</td></tr>
      <tr class="tot"><td>Total received</td><td class="r">${fmt(d.amount)}</td></tr></tbody>
    </table>
    <div class="words">Received with thanks: ${esc(amountWordsLocal(d.amount))}</div>
    <p style="font-size:9.5px;color:#5B6B8C;line-height:1.6">This receipt is computer generated and carries a verification QR. Tax benefits apply only if the school's registration is current — confirm with the office before filing. Restricted donations are held in the named fund and utilised only through the approval process.</p>
    <div class="sign"><div class="s"><div class="line">Received by</div>Accounts</div><div class="s"><div class="line">Authorised signatory</div>${esc(school.name)}</div><div class="s"><div class="line">Principal</div>&nbsp;</div></div>`;
  sendDocHtml(res, docShell({ title: "Donation Receipt", docMeta: [d.receipt_no, dmy(d.donate_date)], bodyHtml: body, school,
    verifyUrl, verifyLabel: "Scan to verify receipt", footerNote: `Donation receipt ${d.receipt_no} · restricted funds held per donor intent` }), `donation-receipt-${d.id}`);
});
function amountWordsLocal(n) {
  const v = Number(n) || 0, w = Math.floor(v), p = Math.round((v - w) * 100);
  const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x) => x < 20 ? ONES[x] : TENS[Math.floor(x / 10)] + (x % 10 ? " " + ONES[x % 10] : "");
  const wr = (x) => { if (x <= 0) return "Zero"; const o = []; if (x >= 1e7) { o.push(two(Math.floor(x / 1e7)) + " Crore"); x %= 1e7; } if (x >= 1e5) { o.push(two(Math.floor(x / 1e5)) + " Lakh"); x %= 1e5; } if (x >= 1e3) { o.push(two(Math.floor(x / 1e3)) + " Thousand"); x %= 1e3; } if (x >= 100) { o.push(ONES[Math.floor(x / 100)] + " Hundred"); x %= 100; } if (x) o.push(two(x)); return o.join(" "); };
  return `Rupees ${wr(w)}${p ? ` and ${wr(p)} Paise` : ""} Only`;
}
/* Utilisation certificate print */
r.get("/api/suite/v2/donations/utilisations/:id/print", requireAuth(READ), (req, res) => {
  const u = Q1(`SELECT u.*, f.name fund, f.purpose fund_purpose FROM donation_utilisations u LEFT JOIN donation_funds f ON f.id=u.fund_id WHERE u.id=?`, [req.params.id]);
  if (!u) return res.status(404).json(fail("Utilisation not found"));
  const school = schoolMeta();
  const received = Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_entries WHERE fund_id=?", [u.fund_id]).v;
  const utilised = Q1("SELECT COALESCE(SUM(amount),0) v FROM donation_utilisations WHERE fund_id=?", [u.fund_id]).v;
  const body = `
    <h2 class="dt">Fund Utilisation Certificate</h2>
    <div class="dsub">${esc(u.fund || "Fund")} · certificate ${esc(u.util_no)}</div>
    <table class="kv">
      <tr><td class="k">Fund</td><td class="v">${esc(u.fund)}</td><td class="k">Date</td><td class="v">${dmy(u.util_date)}</td></tr>
      <tr><td class="k">Purpose</td><td class="v">${esc(u.purpose || "—")}</td><td class="k">Voucher</td><td class="v">${esc(u.voucher_no || "pending approval")}</td></tr>
    </table>
    <table class="doc" style="margin-top:10px">
      <thead><tr><th>Fund position</th><th class="r">Amount (₹)</th></tr></thead>
      <tbody>
        <tr><td>Total received into the fund</td><td class="r">${fmt(received)}</td></tr>
        <tr><td>Total utilised to date (including this)</td><td class="r">${fmt(utilised)}</td></tr>
        <tr class="tot"><td>Available balance</td><td class="r">${fmt(r2(received - utilised))}</td></tr>
      </tbody>
    </table>
    <div class="words">This certificate covers utilisation of ${esc(amountWordsLocal(u.amount))} for ${esc(u.purpose || "the fund's stated purpose")}.</div>
    <div class="sign"><div class="s"><div class="line">Finance Head</div>&nbsp;</div><div class="s"><div class="line">Principal</div>&nbsp;</div><div class="s"><div class="line">Auditor</div>&nbsp;</div></div>`;
  sendDocHtml(res, docShell({ title: "Utilisation Certificate", docMeta: [u.util_no, u.fund], bodyHtml: body, school,
    footerNote: "Utilisation certificates feed donor reporting and the audited fund statement" }), `utilisation-${u.id}`);
});
/* Impact Report (wow): auto-drafted per donor, human edits before sending */
r.get("/api/suite/v2/donations/donors/:partyId/impact", requireAuth(READ), (req, res) => {
  const donor = Q1("SELECT * FROM parties WHERE id=?", [req.params.partyId]);
  if (!donor) return res.status(404).json(fail("Donor not found"));
  const gifts = Q(`SELECT d.*, f.name fund FROM donation_entries d LEFT JOIN donation_funds f ON f.id=d.fund_id WHERE d.donor_party_id=? ORDER BY d.donate_date`, [donor.id]);
  const total = r2(gifts.reduce((s, g) => s + g.amount, 0));
  const fundsTouched = [...new Set(gifts.map((g) => g.fund).filter(Boolean))];
  const utilised = Q(`SELECT u.purpose, u.amount, u.util_date, f.name fund FROM donation_utilisations u JOIN donation_funds f ON f.id=u.fund_id WHERE f.id IN (SELECT DISTINCT fund_id FROM donation_entries WHERE donor_party_id=?) ORDER BY u.util_date DESC LIMIT 6`, [donor.id]);
  const impact = [];
  if (fundsTouched.includes("Building Fund")) impact.push("Your gift to the Building Fund helped complete the A-wing classroom block — 4 new classrooms in use since August 2026.");
  if (fundsTouched.includes("Science Lab Fund")) impact.push("The Science Lab Fund bought new physics apparatus and chemistry fume hoods; 640 students use these labs every week.");
  if (fundsTouched.includes("Scholarship Endowment")) impact.push("Endowment income supported 12 merit-cum-means scholarships this year — families who could not otherwise stay with us.");
  if (!impact.length) impact.push("Your generous support funds the school's general operations, keeping the fee structure moderate for every family.");
  res.json(ok({
    donor: { id: donor.id, name: donor.display_name, mobile: donor.mobile },
    total, gifts: gifts.length, funds: fundsTouched, utilised,
    draft_letter: `Dear ${donor.display_name},\n\nThank you for standing with ${schoolMeta().name}. Your total support of ${inr(total)} across ${gifts.length} gift${gifts.length > 1 ? "s" : ""} has gone directly to work on campus:\n\n${impact.map((x) => `• ${x}`).join("\n")}\n\nWe would be glad to host you on campus so you can see the difference yourself.\n\nWith gratitude,\nThe Development Office`,
    note: "Auto-drafted — the Development Office edits and approves before sending (AI assists, never sends).",
  }));
});
r.get("/api/suite/v2/donations/donors/:partyId/impact/print", requireAuth(READ), (req, res) => {
  const donor = Q1("SELECT * FROM parties WHERE id=?", [req.params.partyId]);
  if (!donor) return res.status(404).json(fail("Donor not found"));
  const gifts = Q(`SELECT d.*, f.name fund FROM donation_entries d LEFT JOIN donation_funds f ON f.id=d.fund_id WHERE d.donor_party_id=? ORDER BY d.donate_date`, [donor.id]);
  const total = r2(gifts.reduce((s, g) => s + g.amount, 0));
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Impact Report</h2>
    <div class="dsub">${esc(donor.display_name)} · how your gifts were used</div>
    <table class="doc" style="margin-top:8px">
      <thead><tr><th>Receipt</th><th>Date</th><th>Fund / purpose</th><th class="r">Amount (₹)</th></tr></thead>
      <tbody>${gifts.map((g) => `<tr><td>${esc(g.receipt_no)}</td><td>${dmy(g.donate_date)}</td><td>${esc(g.fund || g.purpose || "General")}</td><td class="r">${fmt(g.amount)}</td></tr>`).join("") || `<tr><td colspan="4" style="text-align:center;color:#5B6B8C">No gifts recorded</td></tr>`}
      <tr class="tot"><td colspan="3">Total support</td><td class="r">${fmt(total)}</td></tr></tbody>
    </table>
    <p style="font-size:11px;line-height:1.8;margin-top:14px">Dear ${esc(donor.display_name)},<br/><br/>Thank you for standing with ${esc(school.name)}. Your support of <b>${inr(total)}</b> has gone directly to work on campus — classrooms, laboratories and scholarships that serve our students every day. We would be glad to host you on campus so you can see the difference yourself.</p>
    <p style="font-size:11px">With gratitude,<br/>The Development Office</p>
    <div class="sign"><div class="s"><div class="line">Development Office</div>&nbsp;</div><div class="s"><div class="line">Principal</div>&nbsp;</div><div class="s"><div class="line">Date</div>${dmy(todayLocal())}</div></div>`;
  sendDocHtml(res, docShell({ title: "Impact Report", docMeta: [donor.display_name, `Total ${inr(total)}`], bodyHtml: body, school,
    footerNote: "Auto-drafted for the Development Office to edit before sending" }), `impact-${donor.id}`);
});

/* ============================ M5 Events: P&L print + settle ============================ */
r.get("/api/suite/v2/events/overview", requireAuth(READ), (req, res) => {
  const events = Q("SELECT * FROM event_projects ORDER BY start_date DESC").map((e) => {
    const income = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='income'", [e.id]).v);
    const expense = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='expense'", [e.id]).v);
    const parts = Q1("SELECT COUNT(*) c FROM event_participants WHERE event_id=?", [e.id]).c;
    const consentPending = Q1("SELECT COUNT(*) c FROM event_participants WHERE event_id=? AND consent_status != 'received'", [e.id]).c;
    return { ...e, income, expense, result: r2(income - expense), participants: parts, consent_pending: consentPending };
  });
  res.json(ok({ events, kpis: { planning: events.filter((e) => e.status === "planning").length, live_result: r2(events.reduce((s, e) => s + e.result, 0)) } }));
});
r.get("/api/suite/v2/events/:id/pl/print", requireAuth(READ), (req, res) => {
  const e = Q1("SELECT * FROM event_projects WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Event not found"));
  const income = Q("SELECT * FROM event_expenses WHERE event_id=? AND kind='income' ORDER BY id", [e.id]);
  const expense = Q("SELECT * FROM event_expenses WHERE event_id=? AND kind='expense' ORDER BY id", [e.id]);
  const inc = r2(income.reduce((s, x) => s + x.amount, 0));
  const exp = r2(expense.reduce((s, x) => s + x.amount, 0));
  const parts = Q1("SELECT COUNT(*) c FROM event_participants WHERE event_id=?", [e.id]).c;
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Event Profit & Loss</h2>
    <div class="dsub">${esc(e.name)} (${esc(e.code)}) · ${dmy(e.start_date)} to ${dmy(e.end_date)} · coordinator ${esc(e.coordinator || "—")}</div>
    <table class="kv">
      <tr><td class="k">Status</td><td class="v">${esc(e.status)}</td><td class="k">Budget</td><td class="v">${inr(e.budget)}</td></tr>
      <tr><td class="k">Participants</td><td class="v">${parts}</td><td class="k">Variance vs budget</td><td class="v">${inr(r2(inc - exp - e.budget))}</td></tr>
    </table>
    <table class="doc" style="margin-top:10px">
      <thead><tr><th>Income</th><th class="r">Amount (₹)</th></tr></thead>
      <tbody>${income.map((x) => `<tr><td>${esc(x.description)}</td><td class="r">${fmt(x.amount)}</td></tr>`).join("") || `<tr><td colspan="2" style="text-align:center;color:#5B6B8C">No income recorded</td></tr>`}
      <tr class="tot"><td>Total income</td><td class="r">${fmt(inc)}</td></tr></tbody>
    </table>
    <table class="doc" style="margin-top:10px">
      <thead><tr><th>Expenditure</th><th class="r">Amount (₹)</th></tr></thead>
      <tbody>${expense.map((x) => `<tr><td>${esc(x.description)}${x.voucher_no ? ` <span style="color:#5B6B8C">· ${esc(x.voucher_no)}</span>` : ""}</td><td class="r">${fmt(x.amount)}</td></tr>`).join("") || `<tr><td colspan="2" style="text-align:center;color:#5B6B8C">No expenses recorded</td></tr>`}
      <tr class="tot"><td>Total expenditure</td><td class="r">${fmt(exp)}</td></tr></tbody>
    </table>
    <div class="words" style="margin-top:10px"><b>Result: ${inc - exp >= 0 ? "Surplus" : "Deficit"} ${esc(amountWordsLocal(Math.abs(inc - exp)))}</b> (₹ ${fmt(Math.abs(inc - exp))})</div>
    <div class="sign"><div class="s"><div class="line">Coordinator</div>${esc(e.coordinator || "")}</div><div class="s"><div class="line">Accounts</div>&nbsp;</div><div class="s"><div class="line">Principal</div>&nbsp;</div></div>`;
  sendDocHtml(res, docShell({ title: "Event P&L", docMeta: [e.code, e.name], bodyHtml: body, school,
    footerNote: "One-click Event P&L — every figure ties to posted vouchers" }), `event-pl-${e.id}`);
});
/* settle an event (closure) */
r.post("/api/suite/v2/events/:id/settle", requireAuth(WRITE), (req, res) => {
  const e = Q1("SELECT * FROM event_projects WHERE id=?", [req.params.id]);
  if (!e) return res.status(404).json(fail("Event not found"));
  if (e.status === "cancelled") return res.status(400).json(fail("Cancelled events cannot be settled"));
  const inc = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='income'", [e.id]).v);
  const exp = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM event_expenses WHERE event_id=? AND kind='expense'", [e.id]).v);
  run(`INSERT INTO event_settlements (event_id, total_income, total_expense, result, closed_by, closed_at, notes)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(event_id) DO UPDATE SET total_income=excluded.total_income, total_expense=excluded.total_expense,
    result=excluded.result, closed_by=excluded.closed_by, closed_at=excluded.closed_at, notes=excluded.notes`,
    [e.id, inc, exp, r2(inc - exp), req.user.name, nowLocal(), clean(req.body?.notes) || "Settled from the Events module"]);
  run("UPDATE event_projects SET status='completed' WHERE id=?", [e.id]);
  auditSuite(req, "SETTLE", "event", e.id, { income: inc, expense: exp, result: r2(inc - exp) });
  res.json(ok({ event_id: e.id, income: inc, expense: exp, result: r2(inc - exp), status: "completed" }));
});
/* PO print (Store) */
r.get("/api/suite/v2/store/pos/:id/print", requireAuth(READ), (req, res) => {
  const po = Q1(`SELECT p.*, pr.display_name vendor, pr.address vendor_addr, pr.gstin vendor_gstin FROM store_pos p LEFT JOIN parties pr ON pr.id=p.vendor_party_id WHERE p.id=?`, [req.params.id]);
  if (!po) return res.status(404).json(fail("PO not found"));
  const lines = JSON.parse(po.lines_json || "[]");
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Purchase Order</h2>
    <div class="dsub">${esc(po.po_no)} · date ${dmy(po.po_date)}</div>
    <table class="kv">
      <tr><td class="k">Vendor</td><td class="v">${esc(po.vendor || "—")}</td><td class="k">Status</td><td class="v">${esc(po.status)}</td></tr>
      <tr><td class="k">Vendor GSTIN</td><td class="v">${esc(po.vendor_gstin || "—")}</td><td class="k">Approved by</td><td class="v">${esc(po.approved_by || "pending approval")}</td></tr>
    </table>
    <table class="doc" style="margin-top:10px">
      <thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate (₹)</th><th class="r">Amount (₹)</th></tr></thead>
      <tbody>${lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td class="r">${fmt(l.qty)}</td><td class="r">${fmt(l.rate)}</td><td class="r">${fmt(l.amount)}</td></tr>`).join("")}
      <tr><td colspan="4" style="text-align:right;font-weight:700">Total</td><td class="r" style="font-weight:800">${fmt(po.total)}</td></tr>
      <tr><td colspan="4" style="text-align:right">GST (as applicable)</td><td class="r">${fmt(po.gst)}</td></tr></tbody>
    </table>
    <p style="font-size:9.5px;color:#5B6B8C">Delivery: ${esc(school.name)}, ${esc(school.address)}. Please quote ${esc(po.po_no)} on the invoice and delivery challan. Goods are subject to inspection at receipt (GRN).</p>
    <div class="sign"><div class="s"><div class="line">Purchase Owner</div>&nbsp;</div><div class="s"><div class="line">Accounts</div>&nbsp;</div><div class="s"><div class="line">Vendor acceptance</div>&nbsp;</div></div>`;
  sendDocHtml(res, docShell({ title: "Purchase Order", docMeta: [po.po_no, po.vendor], bodyHtml: body, school,
    footerNote: "POs above ₹20,000 require approval before issue to the vendor" }), `po-${po.id}`);
});

/* ============================ M6 Wallet: POS + top-up + controls + hostel billing ============================ */
r.get("/api/suite/v2/wallet/overview", requireAuth(READ), (req, res) => {
  const liability = r2(Q1("SELECT COALESCE(SUM(balance),0) v FROM wallet_accounts").v);
  const gl = (() => { try { return r2(Q1(`SELECT COALESCE(SUM(vl.credit - vl.debit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE a.code='2400' AND v.status IN ('posted','reversed')`).v); } catch { return null; } })();
  const topups = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM wallet_txns WHERE kind='topup'").v);
  const spend = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM wallet_txns WHERE kind='spend'").v);
  const hostelBilled = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM wallet_txns WHERE kind='hostel_bill'").v);
  const lowBalance = Q("SELECT s.first_name || ' ' || s.last_name name, w.balance, w.low_balance_alert FROM wallet_accounts w JOIN students s ON s.id=w.student_id WHERE w.balance < w.low_balance_alert LIMIT 10");
  const rooms = Q(`SELECT h.*, (SELECT COUNT(*) FROM hostel_allocations a WHERE a.room_id=h.id AND a.status='active') allocated
    FROM hostel_rooms h ORDER BY h.block, h.room_no`);
  res.json(ok({
    kpis: { liability, gl_2400: gl, reconciled: gl != null && Math.abs(gl - liability) < 1, topups, spend, hostel_billed: hostelBilled },
    low_balance: lowBalance, rooms,
    pos_items: Q("SELECT * FROM pos_items WHERE active=1 ORDER BY category, name"),
    mess_plans: Q("SELECT * FROM mess_plans ORDER BY id"),
    mess_attendance_today: (() => { try { return Q1(`SELECT COUNT(*) c FROM mess_attendance WHERE meal_date=? AND status='present'`, [todayLocal()]).c; } catch { return 0; } })(),
  }));
});
/* POS sale — Parent Control Wallet enforced (limits + allowed items) */
r.post("/api/suite/v2/wallet/pos-sale", requireAuth(WRITE), (req, res) => {
  const { student_id, item_id, qty } = req.body || {};
  if (!student_id || !item_id) return res.status(400).json(fail("student and item are required"));
  const w = Q1("SELECT * FROM wallet_accounts WHERE student_id=?", [student_id]);
  if (!w) return res.status(404).json(fail("No wallet for this student"));
  const item = Q1("SELECT * FROM pos_items WHERE id=?", [item_id]);
  if (!item) return res.status(404).json(fail("POS item not found"));
  const allowed = w.allowed_items ? w.allowed_items.split(",").map((x) => x.trim()) : null;
  if (allowed && item.category && !allowed.includes(item.category)) {
    return res.status(400).json(fail(`Parent Control Wallet: "${item.category}" is not allowed for this wallet (allowed: ${allowed.join(", ")})`));
  }
  const q = Math.max(1, Number(qty) || 1);
  const amount = r2(item.price * q);
  if (w.daily_limit) {
    const todaySpend = r2(Q1("SELECT COALESCE(SUM(amount),0) v FROM wallet_txns WHERE wallet_id=? AND kind='spend' AND txn_date=?", [w.id, todayLocal()]).v);
    if (todaySpend + amount > w.daily_limit) return res.status(400).json(fail(`Parent Control Wallet: daily limit ${inr(w.daily_limit)} would be crossed (today ${inr(todaySpend)}, this sale ${inr(amount)})`));
  }
  if (w.balance < amount) return res.status(400).json(fail(`Insufficient wallet balance (${inr(w.balance)} left, sale ${inr(amount)})`));
  const bal = r2(w.balance - amount);
  const t = run(`INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, pos_item, by_user, created_at)
    VALUES (?,?,?,?,?,?,?,?)`, [w.id, todayLocal(), "spend", amount, bal, `${item.name} × ${q}`, req.user.name, nowLocal()]);
  run("UPDATE wallet_accounts SET balance=?, updated_at=? WHERE id=?", [bal, nowLocal(), w.id]);
  let voucher_no = null;
  try {
    const evx = emitPostingEvent({ source_module: "Wallet", source_id: `wspend-${t.lastInsertRowid}`, event_type: "wallet.spent",
      payload: { amount, date: todayLocal(), narration: `${item.name} × ${q} — canteen POS` }, actor: req.user.name });
    voucher_no = evx?.voucher?.voucher_no || null;
    if (voucher_no) run("UPDATE wallet_txns SET voucher_no=? WHERE id=?", [voucher_no, t.lastInsertRowid]);
  } catch (e) { console.warn("[suite-mod] pos post:", e.message); }
  auditSuite(req, "POS_SALE", "wallet_txn", t.lastInsertRowid, { student_id, item: item.name, amount });
  res.json(ok({ id: Number(t.lastInsertRowid), amount, balance_after: bal, voucher_no, low_balance: bal < w.low_balance_alert }));
});
/* Top-up */
r.post("/api/suite/v2/wallet/topup", requireAuth(WRITE), (req, res) => {
  const { student_id, amount, mode } = req.body || {};
  if (!student_id || !amount || amount <= 0) return res.status(400).json(fail("student and a positive amount are required"));
  const w = Q1("SELECT * FROM wallet_accounts WHERE student_id=?", [student_id]);
  if (!w) return res.status(404).json(fail("No wallet for this student"));
  const bal = r2(w.balance + r2(amount));
  const t = run(`INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, mode, by_user, note, created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`, [w.id, todayLocal(), "topup", r2(amount), bal, mode || "UPI", "Parent", "Wallet top-up", nowLocal()]);
  run("UPDATE wallet_accounts SET balance=?, updated_at=? WHERE id=?", [bal, nowLocal(), w.id]);
  let voucher_no = null;
  try {
    const evx = emitPostingEvent({ source_module: "Wallet", source_id: `wtop-${t.lastInsertRowid}`, event_type: "wallet.topped_up",
      payload: { amount: r2(amount), mode: "Bank", date: todayLocal(), narration: `Wallet top-up — student #${student_id}` }, actor: req.user.name });
    voucher_no = evx?.voucher?.voucher_no || null;
    if (voucher_no) run("UPDATE wallet_txns SET voucher_no=? WHERE id=?", [voucher_no, t.lastInsertRowid]);
  } catch (e) { console.warn("[suite-mod] topup post:", e.message); }
  auditSuite(req, "WALLET_TOPUP", "wallet_txn", t.lastInsertRowid, { student_id, amount: r2(amount) });
  res.json(ok({ id: Number(t.lastInsertRowid), balance_after: bal, voucher_no }));
});
/* Refund on exit — approval first */
r.post("/api/suite/v2/wallet/:id/refund", requireAuth(WRITE), (req, res) => {
  const w = Q1("SELECT w.*, s.first_name || ' ' || s.last_name student FROM wallet_accounts w JOIN students s ON s.id=w.student_id WHERE w.id=?", [req.params.id]);
  if (!w) return res.status(404).json(fail("Wallet not found"));
  if (w.balance <= 0) return res.status(400).json(fail("Nothing to refund"));
  requestApproval({ module: "Wallet", entity: "wallet_refund", entity_id: w.id, title: `Wallet refund on exit — ${w.student} ${inr(w.balance)}`, amount: w.balance, requested_by: req.user.name });
  auditSuite(req, "REFUND_REQUEST", "wallet", w.id, { amount: w.balance });
  res.json(ok({ requested: true, note: "Refunds need approval — the wallet liability clears only after the Principal decides." }));
});
/* Parent controls */
r.post("/api/suite/v2/wallet/:id/controls", requireAuth(WRITE), (req, res) => {
  const { daily_limit, allowed_items, low_balance_alert } = req.body || {};
  const w = Q1("SELECT * FROM wallet_accounts WHERE id=?", [req.params.id]);
  if (!w) return res.status(404).json(fail("Wallet not found"));
  run(`UPDATE wallet_accounts SET daily_limit=?, allowed_items=?, low_balance_alert=?, updated_at=? WHERE id=?`,
    [daily_limit != null ? r2(daily_limit) : w.daily_limit, allowed_items !== undefined ? allowed_items : w.allowed_items,
      low_balance_alert != null ? r2(low_balance_alert) : w.low_balance_alert, nowLocal(), w.id]);
  auditSuite(req, "WALLET_CONTROLS", "wallet", w.id, { daily_limit, allowed_items });
  res.json(ok({ id: w.id, note: "Parent Control Wallet updated — limits and allowed categories apply from the next sale." }));
});
/* Monthly hostel & mess billing run */
r.post("/api/suite/v2/wallet/hostel-bill", requireAuth(WRITE), (req, res) => {
  const { month } = req.body || {};
  const mon = clean(month) || todayLocal().slice(0, 7);
  const billed = [];
  const allocs = Q(`SELECT a.student_id, w.id wallet_id FROM hostel_allocations a JOIN wallet_accounts w ON w.student_id=a.student_id WHERE a.status='active'`);
  for (const a of allocs) {
    const plan = Q1("SELECT * FROM mess_plans WHERE active=1 ORDER BY id LIMIT 1");
    const fee = plan ? plan.monthly_fee : 3200;
    const already = Q1("SELECT COUNT(*) c FROM wallet_txns WHERE wallet_id=? AND kind='hostel_bill' AND substr(txn_date,1,7)=?", [a.wallet_id, mon]).c;
    if (already) continue;
    const t = run(`INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, mode, by_user, note, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`, [a.wallet_id, `${mon}-05`, "hostel_bill", fee, 0, "Bill", "Hostel Office", `Hostel & mess — ${mon}`, nowLocal()]);
    let voucher_no = null;
    try {
      const evx = emitPostingEvent({ source_module: "Wallet", source_id: `hostel-${mon}-${a.student_id}`, event_type: "hostel.billed",
        payload: { amount: fee, date: `${mon}-05`, narration: `Hostel & mess billing ${mon} — student #${a.student_id}` }, actor: req.user.name });
      voucher_no = evx?.voucher?.voucher_no || null;
      if (voucher_no) run("UPDATE wallet_txns SET voucher_no=? WHERE id=?", [voucher_no, t.lastInsertRowid]);
    } catch (e) { console.warn("[suite-mod] hostel bill post:", e.message); }
    billed.push({ student_id: a.student_id, amount: fee, voucher_no });
  }
  auditSuite(req, "HOSTEL_BILL_RUN", "wallet", null, { month: mon, billed: billed.length });
  res.json(ok({ month: mon, billed: billed.length, detail: billed }));
});
/* Wallet statement print (per student) */
r.get("/api/suite/v2/wallet/:id/statement/print", requireAuth(READ), (req, res) => {
  const w = Q1(`SELECT w.*, s.first_name || ' ' || s.last_name student, s.admission_no, g.name grade
    FROM wallet_accounts w JOIN students s ON s.id=w.student_id JOIN grades g ON g.id=s.grade_id WHERE w.id=?`, [req.params.id]);
  if (!w) return res.status(404).json(fail("Wallet not found"));
  const txns = Q("SELECT * FROM wallet_txns WHERE wallet_id=? ORDER BY txn_date, id", [req.params.id]);
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Wallet Statement</h2>
    <div class="dsub">${esc(w.student)} (${esc(w.admission_no)}) · ${esc(w.grade)} · balance ${inr(w.balance)}</div>
    <table class="kv">
      <tr><td class="k">Daily limit</td><td class="v">${w.daily_limit ? inr(w.daily_limit) : "No limit"}</td><td class="k">Allowed items</td><td class="v">${esc(w.allowed_items || "All")}</td></tr>
      <tr><td class="k">Low balance alert</td><td class="v">${inr(w.low_balance_alert)}</td><td class="k">Parent mobile</td><td class="v">${esc(w.parent_mobile || "—")}</td></tr>
    </table>
    <table class="doc" style="margin-top:10px">
      <thead><tr><th>Date</th><th>Kind</th><th>Detail</th><th class="r">Amount (₹)</th><th class="r">Balance (₹)</th></tr></thead>
      <tbody>${txns.map((t) => `<tr><td>${dmy(t.txn_date)}</td><td>${esc(t.kind.replace("_", " "))}</td><td>${esc(t.pos_item || t.note || t.mode || "—")}</td><td class="r">${t.kind === "topup" ? "+" : "−"}${fmt(t.amount)}</td><td class="r">${fmt(t.balance_after)}</td></tr>`).join("")}</tbody>
    </table>
    <div class="sign"><div class="s"><div class="line">Accounts</div>&nbsp;</div><div class="s"><div class="line">Parent acknowledgement</div>&nbsp;</div><div class="s"><div class="line">Date</div>${dmy(todayLocal())}</div></div>`;
  sendDocHtml(res, docShell({ title: "Wallet Statement", docMeta: [w.student, `Balance ${inr(w.balance)}`], bodyHtml: body, school,
    footerNote: "Wallet liability reconciles to GL 2400 Student Deposits & Wallet" }), `wallet-statement-${w.id}`);
});

/* ============================ M7 Compliance: Never-miss calendar ============================ */
r.get("/api/suite/v2/compliance/overview", requireAuth(READ), (req, res) => {
  const t = todayLocal();
  const items = Q("SELECT * FROM compliance_items ORDER BY due_date").map((c) => {
    const days = Math.round((new Date(c.due_date) - new Date(t)) / 86400000);
    let escalationLevel = 0;
    if (days < 0) escalationLevel = 3;
    else if (days <= 7) escalationLevel = 2;
    else if (days <= 30) escalationLevel = 1;
    return { ...c, days_left: days, escalation_level: escalationLevel, bucket: days < 0 ? "overdue" : days <= 30 ? "30d" : days <= 60 ? "60d" : "90d+" };
  });
  const policies = Q(`SELECT p.*, v.reg_no vehicle FROM insurance_policies p LEFT JOIN fleet_vehicles v ON v.id=p.vehicle_id ORDER BY p.end_date`);
  res.json(ok({
    kpis: {
      overdue: items.filter((x) => x.days_left < 0 && x.status !== "compliant").length,
      due_30: items.filter((x) => x.days_left >= 0 && x.days_left <= 30).length,
      compliant: items.filter((x) => x.status === "compliant").length,
      policies_active: policies.filter((p) => p.status === "active").length,
    },
    calendar: items, policies,
    ladder: ["Owner reminder", "Owner + Principal", "Principal + Chairman", "Escalated to board"],
    never_miss_note: "Overdue items escalate automatically: owner → principal → chairman; the board view shows the whole ladder.",
  }));
});

/* ============================ M8 Vault: e-Sign + auditor requests ============================ */
r.get("/api/suite/v2/vault/overview", requireAuth(READ), (req, res) => {
  const docs = Q1("SELECT COUNT(*) c FROM vault_docs").c;
  const pendingSign = Q1("SELECT COUNT(*) c FROM sign_requests WHERE status='pending'").c;
  const legalHold = Q1("SELECT COUNT(*) c FROM vault_docs WHERE legal_hold=1").c;
  const retentionSoon = Q(`SELECT doc_no, title, retention_until FROM vault_docs WHERE retention_until <= date('now','+180 days') ORDER BY retention_until`);
  res.json(ok({
    kpis: { docs, pending_sign: pendingSign, legal_hold: legalHold, retention_soon: retentionSoon.length },
    retention_soon: retentionSoon,
    auditor_requests: Q("SELECT * FROM auditor_requests ORDER BY id DESC"),
    evidence_note: "Evidence Chain: every document carries a SHA-256 hash; tampering is visible immediately.",
  }));
});
r.get("/api/suite/v2/vault/sign-requests", requireAuth(READ), (req, res) => {
  res.json(ok({ rows: Q(`SELECT s.*, d.doc_no, d.title doc_title FROM sign_requests s JOIN vault_docs d ON d.id=s.doc_id ORDER BY s.status='pending' DESC, s.id DESC LIMIT 100`) }));
});
r.post("/api/suite/v2/vault/sign-requests", requireAuth(WRITE), (req, res) => {
  const { doc_id, signer, note } = req.body || {};
  if (!doc_id || !signer) return res.status(400).json(fail("document and signer are required"));
  const doc = Q1("SELECT * FROM vault_docs WHERE id=?", [doc_id]);
  if (!doc) return res.status(404).json(fail("Document not found"));
  const otp = String(randomInt(100000, 999999));
  const ins = run(`INSERT INTO sign_requests (doc_id, requester, signer, method, status, otp, note, created_at)
    VALUES (?,?,?,?, 'pending', ?, ?, ?)`, [doc_id, req.user.name, signer, "otp", otp, note || null, nowLocal()]);
  auditSuite(req, "SIGN_REQUEST", "sign_request", ins.lastInsertRowid, { doc: doc.doc_no, signer });
  res.json(ok({ id: Number(ins.lastInsertRowid), doc: doc.doc_no, signer, demo_otp: otp, note: "Demo environment: the OTP is returned for testing. In production it goes to the signer's registered mobile by SMS." }));
});
r.post("/api/suite/v2/vault/sign-requests/:id/sign", requireAuth(READ), (req, res) => {
  const s = Q1("SELECT * FROM sign_requests WHERE id=?", [req.params.id]);
  if (!s) return res.status(404).json(fail("Sign request not found"));
  if (s.status !== "pending") return res.status(400).json(fail(`Already ${s.status}`));
  const otp = clean(req.body?.otp);
  if (!otp || otp !== s.otp) return res.status(400).json(fail("Incorrect OTP — the signature was not applied"));
  run(`UPDATE sign_requests SET status='signed', signed_at=?, ip=? WHERE id=?`, [nowLocal(), req.ip || null, s.id]);
  const doc = Q1("SELECT * FROM vault_docs WHERE id=?", [s.doc_id]);
  auditSuite(req, "E_SIGN", "sign_request", s.id, { doc: doc?.doc_no, signer: s.signer });
  res.json(ok({ id: s.id, status: "signed", signed_at: nowLocal(), hash: doc?.sha256?.slice(0, 16) + "…" }));
});

/* ============================ M9 Budget: publish + board pack ============================ */
r.get("/api/suite/v2/budget/overview", requireAuth(READ), (req, res) => {
  const cycle = Q1("SELECT * FROM budget_cycles ORDER BY id DESC LIMIT 1");
  const proposals = Q(`SELECT p.*, a.name account, a.code FROM budget_proposals p LEFT JOIN chart_of_accounts a ON a.id=p.account_id
    ${cycle ? "WHERE p.cycle_id=" + cycle.id : ""} ORDER BY p.proposed DESC`);
  const actuals = (() => {
    const out = {};
    for (const p of proposals) if (p.code) {
      try { out[p.code] = r2(Q1(`SELECT COALESCE(SUM(vl.debit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id WHERE a.code=? AND v.status IN ('posted','reversed')`, [p.code]).v); } catch { out[p.code] = 0; }
    }
    return out;
  })();
  res.json(ok({
    cycle, proposals: proposals.map((p) => ({ ...p, actual: actuals[p.code] || 0, variance: r2((p.approved || p.proposed) - (actuals[p.code] || 0)) })),
    scenarios: Q("SELECT * FROM budget_scenarios ORDER BY id"),
    kpis: Q("SELECT * FROM kpi_definitions ORDER BY id"),
    board_packs: Q("SELECT * FROM board_packs ORDER BY id DESC"),
  }));
});
r.post("/api/suite/v2/budget/cycles/:id/publish", requireAuth(APPROVE), (req, res) => {
  const c = Q1("SELECT * FROM budget_cycles WHERE id=?", [req.params.id]);
  if (!c) return res.status(404).json(fail("Cycle not found"));
  if (c.status === "locked") return res.status(400).json(fail("Cycle is locked"));
  run("UPDATE budget_proposals SET approved=proposed, status='approved' WHERE cycle_id=?", [c.id]);
  run("UPDATE budget_cycles SET status='published', published_at=? WHERE id=?", [nowLocal(), c.id]);
  auditSuite(req, "BUDGET_PUBLISH", "budget_cycle", c.id, { name: c.name });
  res.json(ok({ status: "published", note: "Department budgets are now visible in indents' budget checks and the Board Pack." }));
});
r.post("/api/suite/v2/budget/board-packs", requireAuth(WRITE), (req, res) => {
  const n = Q1("SELECT COUNT(*) c FROM board_packs").c + 1;
  const packNo = `BP-2026-${pad(100 + n, 3)}`;
  const title = clean(req.body?.title) || `Board Pack — ${todayLocal()}`;
  const ins = run(`INSERT INTO board_packs (pack_no, title, pack_date, contents_json, commentary, status, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?)`, [packNo, title, todayLocal(),
    JSON.stringify(["Income & Expenditure (YTD)", "Balance Sheet", "Fee collection & defaulters", "Fleet cost per child", "Compliance status", "Exceptions & approvals"]),
    clean(req.body?.commentary) || "Draft commentary — the Finance Head edits and signs before issue.", "draft", req.user.name, nowLocal()]);
  auditSuite(req, "BOARD_PACK_CREATE", "board_pack", ins.lastInsertRowid, { pack_no: packNo });
  res.json(ok({ id: Number(ins.lastInsertRowid), pack_no: packNo }));
});

/* ============================ M10 Portals: OTP sign-in + parent/staff/vendor views ============================ */
const OTP_STORE = new Map();
r.post("/api/suite/v2/portals/otp", (req, res) => {
  const { identifier, portal } = req.body || {};
  if (!identifier) return res.status(400).json(fail("identifier is required"));
  const otp = String(randomInt(100000, 999999));
  OTP_STORE.set(identifier, { otp, portal: portal || "parent", at: Date.now() });
  res.json(ok({ sent: true, demo_otp: otp, note: "Demo environment: the OTP is returned for testing. In production it is delivered by SMS to the registered mobile." }));
});
r.post("/api/suite/v2/portals/verify", (req, res) => {
  const { identifier, otp } = req.body || {};
  const rec = OTP_STORE.get(identifier);
  if (!rec || rec.otp !== clean(otp)) return res.status(400).json(fail("Incorrect OTP"));
  if (Date.now() - rec.at > 10 * 60 * 1000) return res.status(400).json(fail("OTP expired — request a new one"));
  OTP_STORE.delete(identifier);
  /* resolve the portal identity from the registered identifier (own records only) */
  let identity = null;
  // students.guardian_id → guardians.id (fixed: the earlier guardians.student_id form
  // crashed on this schema, so parent sign-in 500'd for every identifier)
  const student = Q1(`SELECT s.id, s.first_name || ' ' || s.last_name name, s.admission_no FROM students s
    WHERE s.admission_no=? OR s.guardian_id IN (SELECT g.id FROM guardians g WHERE g.phone=? OR g.email=?) LIMIT 1`, [clean(identifier), clean(identifier), clean(identifier)]);
  if (student) identity = { portal: "parent", student_id: student.id, name: student.name, admission_no: student.admission_no };
  if (!identity) {
    const staff = Q1("SELECT id, name, role, employee_id FROM users WHERE email=? OR employee_id=?", [clean(identifier), clean(identifier)]);
    if (staff) identity = { portal: "staff", user_id: staff.id, name: staff.name, role: staff.role, employee_id: staff.employee_id };
  }
  if (!identity) {
    const vendor = Q1("SELECT id, display_name FROM parties WHERE party_type='vendor' AND (display_name LIKE ? OR mobile=?)", [`%${clean(identifier)}%`, clean(identifier)]);
    if (vendor) identity = { portal: "vendor", party_id: vendor.id, name: vendor.display_name };
  }
  if (!identity) return res.status(404).json(fail("No portal account matches that identifier — contact the school office"));
  auditSuite({ user: { name: identity.name, role: "Portal", id: null } }, "PORTAL_SIGNIN", "portal", identity.portal, { identifier: clean(identifier) });
  res.json(ok({ identity, note: "Every view in the portal is logged. Portal users see only their own records." }));
});
r.get("/api/suite/v2/portals/parent/:studentId", requireAuth(READ), (req, res) => {
  const sid = req.params.studentId;
  const student = Q1(`SELECT s.*, g.name grade FROM students s JOIN grades g ON g.id=s.grade_id WHERE s.id=?`, [sid]);
  if (!student) return res.status(404).json(fail("Student not found"));
  const invoices = Q("SELECT invoice_no, term, net_amount, paid_amount, balance, status, due_date FROM invoices WHERE student_id=? ORDER BY id DESC LIMIT 12", [sid]);
  const payments = Q("SELECT receipt_no, amount, mode, paid_at FROM payments WHERE student_id=? ORDER BY id DESC LIMIT 12", [sid]);
  const wallet = Q1(`SELECT w.* FROM wallet_accounts w WHERE w.student_id=?`, [sid]);
  const walletTxns = wallet ? Q("SELECT * FROM wallet_txns WHERE wallet_id=? ORDER BY id DESC LIMIT 10", [wallet.id]) : [];
  const events = Q(`SELECT e.name, e.start_date, p.fee, p.paid, p.consent_status FROM event_participants p JOIN event_projects e ON e.id=p.event_id WHERE p.student_id=? ORDER BY e.start_date DESC LIMIT 6`, [sid]);
  res.json(ok({ student: { name: `${student.first_name} ${student.last_name}`, admission_no: student.admission_no, grade: student.grade }, dues: r2(invoices.reduce((s, x) => s + x.balance, 0)), invoices, payments, wallet, wallet_txns: walletTxns, events, certificates_note: "Fee, no-dues and bonafide certificates generate on demand from the same records." }));
});
r.get("/api/suite/v2/portals/staff/:userId", requireAuth(READ), (req, res) => {
  const u = Q1("SELECT id, name, role, employee_id, email FROM users WHERE id=?", [req.params.userId]);
  if (!u) return res.status(404).json(fail("Staff account not found"));
  const payslips = Q(`SELECT p.id, r.period, p.gross, p.deductions, p.net, r.status FROM payslips p JOIN payroll_runs r ON r.id=p.run_id WHERE p.employee_id=? ORDER BY r.period DESC LIMIT 12`, [u.id]);
  const claims = (() => { try { return Q("SELECT request_code, description, amount, status, requested_at FROM expense_requests WHERE requested_by=? ORDER BY id DESC LIMIT 10", [u.name]); } catch { return []; } })();
  res.json(ok({ staff: u, payslips, claims, claim_by_photo: "Photograph a receipt — the system reads it and drafts the claim for approval (AI assists, never approves)." }));
});
r.get("/api/suite/v2/portals/vendor/:partyId", requireAuth(READ), (req, res) => {
  const v = Q1("SELECT id, display_name, gstin FROM parties WHERE id=? AND party_type='vendor'", [req.params.partyId]);
  if (!v) return res.status(404).json(fail("Vendor not found"));
  const pos = Q("SELECT po_no, po_date, total, status FROM store_pos WHERE vendor_party_id=? ORDER BY id DESC LIMIT 10", [v.id]);
  const bills = Q("SELECT bill_no, bill_date, amount, status, due_date FROM store_bills WHERE vendor_party_id=? ORDER BY id DESC LIMIT 10", [v.id]);
  res.json(ok({ vendor: v, pos, bills, note: "Vendors upload bills against POs; Accounts approves from the same inbox." }));
});

/* ============================ M11 Master Data: duplicates, change requests, health ============================ */
r.get("/api/suite/v2/master-data/overview", requireAuth(READ), (req, res) => {
  const openDupes = Q(`SELECT d.*, a.display_name name_a, b.display_name name_b FROM party_duplicates d
    JOIN parties a ON a.id=d.party_a JOIN parties b ON b.id=d.party_b WHERE d.status='open' ORDER BY d.score DESC`);
  const dq = Q("SELECT * FROM data_quality_issues WHERE status='open' ORDER BY severity DESC, id LIMIT 50");
  const changeRequests = Q(`SELECT c.*, p.display_name party_name FROM md_change_requests c LEFT JOIN parties p ON p.id=c.party_id ORDER BY c.id DESC`);
  const byType = Q("SELECT party_type, COUNT(*) c FROM parties GROUP BY party_type");
  const noDriver = Q("SELECT reg_no FROM fleet_vehicles WHERE driver_party_id IS NULL");
  const noMobile = Q("SELECT COUNT(*) c FROM parties WHERE mobile IS NULL OR TRIM(COALESCE(mobile,''))=''").c;
  let score = 100;
  score -= Math.min(30, openDupes.length * 5 + dq.length * 2);
  score -= Math.min(25, noDriver.length * 8);
  score -= Math.min(25, Math.ceil(noMobile / 5));
  res.json(ok({
    data_health: { score: Math.max(0, Math.min(100, score)), open_duplicates: openDupes.length, open_issues: dq.length, unassigned_vehicles: noDriver.length, parties_missing_mobile: noMobile },
    duplicates: openDupes, quality_issues: dq, change_requests: changeRequests, parties_by_type: byType,
    merge_note: "Merge keeps the older party and re-points every link and voucher — financial history never breaks; nothing is deleted.",
  }));
});
r.post("/api/suite/v2/master-data/duplicates/:id/decide", requireAuth(APPROVE), (req, res) => {
  const { action } = req.body || {};
  if (!["merge", "ignore"].includes(action)) return res.status(400).json(fail("action must be merge or ignore"));
  const d = Q1("SELECT * FROM party_duplicates WHERE id=?", [req.params.id]);
  if (!d) return res.status(404).json(fail("Duplicate candidate not found"));
  if (d.status !== "open") return res.status(400).json(fail(`Already ${d.status}`));
  let merged = null;
  if (action === "merge") {
    const a = Q1("SELECT * FROM parties WHERE id=?", [d.party_a]);
    const b = Q1("SELECT * FROM parties WHERE id=?", [d.party_b]);
    if (!a || !b) return res.status(404).json(fail("Party missing"));
    const [keep, drop] = a.id <= b.id ? [a, b] : [b, a];
    run("UPDATE party_links SET party_id=? WHERE party_id=?", [keep.id, drop.id]);
    run("UPDATE vouchers SET party_id=? WHERE party_id=?", [keep.id, drop.id]);
    run("UPDATE voucher_lines SET party_id=? WHERE party_id=?", [keep.id, drop.id]);
    try { run("UPDATE donation_entries SET donor_party_id=? WHERE donor_party_id=?", [keep.id, drop.id]); } catch { }
    try { run("UPDATE store_pos SET vendor_party_id=? WHERE vendor_party_id=?", [keep.id, drop.id]); } catch { }
    try { run("UPDATE store_bills SET vendor_party_id=? WHERE vendor_party_id=?", [keep.id, drop.id]); } catch { }
    try { run("UPDATE store_grns SET vendor_party_id=? WHERE vendor_party_id=?", [keep.id, drop.id]); } catch { }
    run("UPDATE parties SET status='merged' WHERE id=?", [drop.id]);
    run(`INSERT INTO party_links (party_id, link_type, label, source_module, updated_at) VALUES (?,?,?,?,?)`,
      [keep.id, "merged_from", `Merged from #${drop.id} ${drop.display_name}`, "Master Data", nowLocal()]);
    merged = { kept: keep.display_name, merged_away: drop.display_name, note: "Links, vouchers and module records re-pointed to the surviving party." };
  }
  run("UPDATE party_duplicates SET status=?, decided_by=?, decided_at=? WHERE id=?", [action === "merge" ? "merged" : "ignored", req.user.name, nowLocal(), d.id]);
  auditSuite(req, action === "merge" ? "PARTY_MERGE" : "DUPLICATE_IGNORE", "party_duplicate", d.id, { action });
  res.json(ok({ status: action, merged }));
});
r.post("/api/suite/v2/master-data/change-requests/:id/decide", requireAuth(APPROVE), (req, res) => {
  const { action } = req.body || {};
  if (!["apply", "reject"].includes(action)) return res.status(400).json(fail("action must be apply or reject"));
  const c = Q1("SELECT * FROM md_change_requests WHERE id=?", [req.params.id]);
  if (!c) return res.status(404).json(fail("Change request not found"));
  if (c.status !== "pending") return res.status(400).json(fail(`Already ${c.status}`));
  if (action === "apply" && ["display_name", "mobile", "email", "gstin", "address"].includes(c.field)) {
    run(`UPDATE parties SET ${c.field}=? WHERE id=?`, [c.new_value, c.party_id]);
  }
  run("UPDATE md_change_requests SET status=?, decided_by=?, decided_at=? WHERE id=?", [action === "apply" ? "applied" : "rejected", req.user.name, nowLocal(), c.id]);
  auditSuite(req, action === "apply" ? "MD_CHANGE_APPLY" : "MD_CHANGE_REJECT", "md_change_request", c.id, { field: c.field });
  res.json(ok({ status: action === "apply" ? "applied" : "rejected" }));
});

/* wallet_refund approval execution (called from the approvals inbox decide flow) */
export function executeWalletRefund(approval, actor) {
  const w = Q1("SELECT * FROM wallet_accounts WHERE id=?", [approval.entity_id]);
  if (!w || w.balance <= 0) return { executed: null, note: "Wallet already cleared" };
  const bal = r2(w.balance - w.balance);
  const t = run(`INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, mode, by_user, note, created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`, [w.id, todayLocal(), "refund", w.balance, bal, "Bank", actor, "Wallet refund on exit", nowLocal()]);
  run("UPDATE wallet_accounts SET balance=0, status='closed', updated_at=? WHERE id=?", [nowLocal(), w.id]);
  let voucher_no = null;
  try {
    const evx = emitPostingEvent({ source_module: "Wallet", source_id: `wref-${t.lastInsertRowid}`, event_type: "wallet.refunded",
      payload: { amount: w.balance, date: todayLocal(), narration: `Wallet refund on exit — wallet #${w.id}` }, actor });
    voucher_no = evx?.voucher?.voucher_no || null;
    if (voucher_no) run("UPDATE wallet_txns SET voucher_no=? WHERE id=?", [voucher_no, t.lastInsertRowid]);
  } catch (e) { console.warn("[suite-mod] refund post:", e.message); }
  return { executed: `Refunded ${inr(w.balance)}${voucher_no ? ` — ${voucher_no}` : ""}` };
}

export default r;
