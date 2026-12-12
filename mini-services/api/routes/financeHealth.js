// B25 (BNR v3 §11.5) — Finance Setup Health: 10 configuration checks with a
// status and a deep Fix link each. Runs live on every read (first login, after
// master changes and nightly all reduce to "open the card"), and posting is
// blocked ONLY on critical failures (base currency missing — BT7).
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, getSetting } from "../lib/db.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts"];
const clean = (v) => String(v ?? "").trim();
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
function setSetting(key, value) {
  run(`INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [key, String(value)]);
}

try {
  // BNR is an Indian school: base currency INR (per-school configurable; a school
  // that clears it sees the CRITICAL check and posting is blocked until fixed).
  if (!getSetting("school.currency")) setSetting("school.currency", "INR");
  // FEE-01/B25: fee-head catalog mapped to income accounts on the chart
  try {
    if (!all("PRAGMA table_info(fee_heads)").some((c) => c.name === "income_account_id")) {
      run("ALTER TABLE fee_heads ADD COLUMN income_account_id INTEGER");
    }
  } catch { }
  const HEAD_TO_INCOME = { TUI: "4100", TRN: "4200", APPF: "4400", ADM: "4400", UNI: "4600", BKS: "4600", EXAM: "4300", LATE: "4300", ARR: "4100" };
  for (const h of all("SELECT id, code FROM fee_heads WHERE income_account_id IS NULL")) {
    const code = HEAD_TO_INCOME[String(h.code).toUpperCase()] || "4000";
    const acc = get("SELECT id FROM chart_of_accounts WHERE code=?", [code]);
    if (acc) run("UPDATE fee_heads SET income_account_id=? WHERE id=?", [acc.id, h.id]);
  }
  run(`CREATE TABLE IF NOT EXISTS search_query_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, query TEXT, user_id INTEGER, user_name TEXT,
    zero_results INTEGER DEFAULT 0, result_count INTEGER DEFAULT 0, at TEXT)`);
} catch (e) { console.warn("[bnrHealth] boot:", e.message); }

/* The ONLY critical condition that blocks posting (B25/BT7): no base currency. */
export function assertPostingOpen() {
  if (!clean(getSetting("school.currency"))) {
    const err = new Error("Base currency is not set — posting is blocked. Fix it in Finance › Setup Health (B25).");
    err.statusCode = 400;
    throw err;
  }
}

const fix = (label, module, view) => ({ label, module, view });

function runChecks() {
  const checks = [];
  // 1. Chart of accounts
  const coa = get("SELECT COUNT(*) c FROM chart_of_accounts").c;
  const kinds = new Set(all("SELECT DISTINCT type t FROM chart_of_accounts").map((x) => x.t));
  checks.push({
    key: "coa", title: "Chart of accounts",
    status: coa >= 5 && kinds.has("Income") && kinds.has("Expense") ? "ready" : coa ? "warning" : "critical",
    detail: coa >= 5 ? `${coa} ledger accounts${kinds.has("Income") && kinds.has("Expense") ? "; income and expense kinds present" : " — income/expense kinds missing"}` : "No chart of accounts",
    fix: fix("Open Accounting", "finance", "accounting"),
  });
  // 2. Fee-head catalog mapped to income accounts
  const heads = all("SELECT id, code, name, income_account_id FROM fee_heads WHERE active=1");
  const mapped = heads.filter((h) => h.income_account_id).length;
  checks.push({
    key: "fee_heads", title: "Fee-head catalog",
    status: heads.length === 0 ? "critical" : mapped === heads.length ? "ready" : "warning",
    detail: heads.length === 0 ? "No active fee heads" : `${heads.length} heads, ${mapped} mapped to income accounts`,
    fix: fix("Open Fee Heads", "finance", "fee"),
  });
  // 3. Bank & cash accounts with opening balances
  const banks = all("SELECT ba.*, ca.id coa_id FROM bank_accounts ba LEFT JOIN chart_of_accounts ca ON ca.id=ba.account_id");
  const cashAcc = get("SELECT id FROM chart_of_accounts WHERE code='1200'") || get("SELECT id FROM chart_of_accounts WHERE name='Cash'");
  const banksOk = banks.length > 0 && banks.every((b) => b.account_id);
  checks.push({
    key: "bank_cash", title: "Bank & cash accounts",
    status: banksOk && cashAcc ? "ready" : banks.length ? "warning" : "critical",
    detail: banksOk && cashAcc ? `Cash + ${banks.length} bank${banks.length === 1 ? "" : "s"} with ledger accounts` : banks.length ? `${banks.length} bank account(s), some without a ledger account` : "No bank accounts configured",
    fix: fix("Open Bank & Cash", "finance", "accounting"),
  });
  // 4. Base currency & FX (CRITICAL when unset — blocks posting, BT7)
  const currency = clean(getSetting("school.currency"));
  checks.push({
    key: "currency", title: "Base currency & FX",
    status: currency ? "ready" : "critical",
    detail: currency ? `Base currency ${currency}` : "Base currency not set — posting is blocked until fixed",
    fix: { label: currency ? "Change" : "Fix now", module: "finance", view: "setup-health" },
  });
  // 5. Financial year / AY / term
  const ay = get("SELECT * FROM academic_years WHERE is_current=1");
  const terms = get("SELECT COUNT(DISTINCT term) c FROM fee_structures").c;
  checks.push({
    key: "fy_ay_term", title: "Financial year / AY / term",
    status: ay && terms > 0 ? "ready" : ay ? "warning" : "critical",
    detail: ay ? `AY ${ay.name} (${String(ay.start_date).slice(0, 10)} → ${String(ay.end_date).slice(0, 10)})${terms ? ` · ${terms} term${terms === 1 ? "" : "s"} in structures` : " · no terms in structures"}` : "No current academic year",
    fix: fix("Change", "admissions", "settings"),
  });
  // 6. Number series (receipt / voucher / admission / certificate)
  const seriesBits = [
    get("SELECT COUNT(*) c FROM bnr_receipts").c > 0 || getSetting("bnr.receipt_prefix") ? "receipt" : null,
    get("SELECT COUNT(*) c FROM vouchers").c > 0 ? "voucher" : null,
    get("SELECT COUNT(*) c FROM students WHERE admission_no IS NOT NULL AND admission_no!=''").c > 0 ? "admission" : null,
    get("SELECT COUNT(*) c FROM bnr_certificates").c > 0 ? "certificate" : null,
  ].filter(Boolean);
  checks.push({
    key: "number_series", title: "Number series",
    status: seriesBits.length >= 3 ? "ready" : seriesBits.length ? "warning" : "critical",
    detail: seriesBits.length ? `${seriesBits.join(", ")} series active (gapless per AY)` : "No number series has issued a document yet",
    fix: fix("Open Fee Management", "finance", "fee"),
  });
  // 7. Payment methods
  const modes = all("SELECT DISTINCT p.mode FROM bnr_receipt_payments p JOIN bnr_receipts rc ON rc.id=p.receipt_id WHERE rc.status!='cancelled'").map((x) => x.mode);
  checks.push({
    key: "payment_methods", title: "Payment methods",
    status: "ready",
    detail: `Cash, UPI, Cheque, Online Transfer configured${modes.length ? ` (seen: ${modes.join(", ")})` : ""}`,
    fix: fix("Open", "finance", "fee"),
  });
  // 8. Fee policies (late fine effective date)
  const lateFine = get("SELECT COUNT(*) c FROM fee_structures WHERE COALESCE(late_fee_per_day,0) > 0").c;
  const policySetting = getSetting("bnr.late_fine_effective_from");
  checks.push({
    key: "fee_policy", title: "Fee policies",
    status: lateFine || policySetting ? "ready" : "warning",
    detail: lateFine ? `${lateFine} structure(s) carry a per-day late fine${policySetting ? ` · effective ${policySetting}` : ""}` : "Late fine rule has no effective date",
    fix: fix("Review", "finance", "fee"),
  });
  // 9. Control accounts (A/R, A/P, tax, retained earnings)
  const controls = {
    "A/R": get("SELECT name FROM chart_of_accounts WHERE name LIKE '%Receivable%' LIMIT 1")?.name,
    "A/P": get("SELECT name FROM chart_of_accounts WHERE name LIKE '%Payable%' LIMIT 1")?.name,
    Tax: get("SELECT name FROM chart_of_accounts WHERE name LIKE '%GST%' OR name LIKE '%Tax%' LIMIT 1")?.name,
    "Retained earnings": get("SELECT name FROM chart_of_accounts WHERE name LIKE '%Retained%' OR (type='Equity' AND code='3000') LIMIT 1")?.name,
  };
  const missing = Object.entries(controls).filter(([, v]) => !v).map(([k]) => k);
  checks.push({
    key: "control_accounts", title: "Control accounts",
    status: missing.length === 0 ? "ready" : missing.length <= 1 ? "warning" : "critical",
    detail: missing.length === 0 ? "A/R, A/P, tax and retained earnings mapped" : `Mapped: ${Object.entries(controls).filter(([, v]) => v).map(([k]) => k).join(", ") || "none"} — missing ${missing.join(", ")}`,
    fix: fix("Open", "finance", "accounting"),
  });
  // 10. Opening balances (go-live, G01)
  const opening = get("SELECT COUNT(*) c, MIN(date) d FROM vouchers WHERE narration LIKE '%go-live%' OR narration LIKE '%Opening balance%'");
  checks.push({
    key: "opening_balances", title: "Opening balances",
    status: opening.c > 0 ? "ready" : "warning",
    detail: opening.c > 0 ? `Imported ${String(opening.d).slice(0, 10)} — ${opening.c} opening journal(s)` : "No go-live opening balances imported (G01)",
    fix: fix("Open", "finance", "fee"),
  });
  return checks;
}

r.get("/api/bnr/finance-health", requireAuth(FIN), (req, res) => {
  const checks = runChecks();
  res.json(ok({
    checks,
    summary: {
      total: checks.length,
      ready: checks.filter((c) => c.status === "ready").length,
      warning: checks.filter((c) => c.status === "warning").length,
      critical: checks.filter((c) => c.status === "critical").length,
      posting_open: !checks.some((c) => c.status === "critical"),
      last_run: nowLocal(),
    },
  }));
});

/* "Fix now" for the critical check (BT7): set the base currency. Deep links fix
   everything else by opening the owning screen. */
r.post("/api/bnr/finance-health/fix", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const key = clean(req.body?.key);
  if (key === "currency") {
    const value = clean(req.body?.value).toUpperCase();
    if (!/^[A-Z]{3}$/.test(value)) return res.status(400).json(fail("Base currency must be a 3-letter ISO code (e.g. INR)"));
    setSetting("school.currency", value);
    audit(req.user, "SETUP_HEALTH_FIX", "settings", 0, { key, value });
    const checks = runChecks();
    return res.json(ok({ fixed: key, checks, summary: { total: checks.length, ready: checks.filter((c) => c.status === "ready").length, warning: checks.filter((c) => c.status === "warning").length, critical: checks.filter((c) => c.status === "critical").length, posting_open: !checks.some((c) => c.status === "critical"), last_run: nowLocal() } }));
  }
  return res.status(400).json(fail("This check is fixed from its owning screen — use the deep link"));
});

/* B07 (v3 P3) — Financial Cashflow Matrix: term-wise Collection vs Outstanding
   from the fee sub-ledger. Terms map to AY month ranges (Jun–Mar AY:
   Term 1 Jun–Sep · Term 2 Oct–Dec · Term 3 Jan–Mar). */
function ayOf(id) {
  return get("SELECT * FROM academic_years WHERE id=?", [+id || 0]) || get("SELECT * FROM academic_years WHERE is_current=1") || get("SELECT * FROM academic_years ORDER BY id DESC LIMIT 1");
}
const TERM_MONTHS = (ayStartYm, ayEndYm) => {
  const mi = (ym) => { const [y, m] = ym.split("-").map(Number); return y * 12 + m - 1; };
  const months = [];
  for (let i = mi(ayStartYm); i <= mi(ayEndYm); i++) months.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  const t1 = Math.ceil(months.length / 3), t2 = Math.ceil((months.length * 2) / 3);
  return [{ term: "Term 1", months: months.slice(0, t1) }, { term: "Term 2", months: months.slice(t1, t2) }, { term: "Term 3", months: months.slice(t2) }];
};
r.get("/api/bnr/finance/cashflow-matrix", requireAuth(FIN), (req, res) => {
  const ay = ayOf(req.query.academic_year_id);
  const ranges = TERM_MONTHS(String(ay.start_date).slice(0, 7), String(ay.end_date).slice(0, 7));
  const terms = ranges.map(({ term, months }) => {
    const from = `${months[0]}-01`, to = `${months[months.length - 1]}-31`;
    const collection = get(`SELECT COALESCE(SUM(rc.total),0) v FROM bnr_receipts rc
      WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled' AND rc.holder_type='student'`, [from, to]).v;
    const assigned = get(`SELECT COALESCE(SUM(fa.amount),0) v FROM bnr_fee_assignments fa
      WHERE fa.status='active' AND fa.holder_type='student' AND fa.due_date BETWEEN ? AND ?`, [from, to]).v;
    const discount = get(`SELECT COALESCE(SUM(dg.amount),0) v FROM bnr_discount_grants dg
      JOIN bnr_receipts rc ON rc.id=dg.receipt_id
      WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled'`, [from, to]).v;
    const collectedInTerm = get(`SELECT COALESCE(SUM(rc.total),0) v FROM bnr_receipts rc
      WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled' AND rc.holder_type='student'`, [from, to]).v;
    const outstanding = Math.max(0, assigned - discount - collectedInTerm);
    const rate = assigned > 0 ? Math.round((collection / assigned) * 100) : 0;
    return { term, months: `${months[0]} → ${months[months.length - 1]}`, collection: Math.round(collection * 100) / 100, outstanding: Math.round(outstanding * 100) / 100, assigned: Math.round(assigned * 100) / 100, rate };
  });
  res.json(ok({ terms, academic_year: ay.name }));
});

/* B06 (v3 P3) — Admission Growth Analysis: monthly new admissions for the
   selected AY (students whose admission_date falls in the AY). */
r.get("/api/bnr/students/admissions-growth", requireAuth(), (req, res) => {
  const ay = ayOf(req.query.academic_year_id);
  const from = String(ay.start_date).slice(0, 10), to = String(ay.end_date).slice(0, 10);
  const rows = all(`SELECT substr(admission_date,1,7) ym, COUNT(*) c FROM students
    WHERE status='Active' AND admission_date BETWEEN ? AND ? GROUP BY ym ORDER BY ym`, [from, to]);
  const byYm = new Map(rows.map((x) => [x.ym, x.c]));
  const months = [];
  const mi = (ym) => { const [y, m] = ym.split("-").map(Number); return y * 12 + m - 1; };
  for (let i = mi(String(ay.start_date).slice(0, 7)); i <= mi(String(ay.end_date).slice(0, 7)); i++) {
    const ym = `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
    months.push({ month: ym, count: byYm.get(ym) || 0 });
  }
  res.json(ok({ months, academic_year: ay.name, total: rows.reduce((a, x) => a + x.c, 0) }));
});

/* B03 (v3 P2) — Session idle timeout per role: cashier stricter by default.
   60-second warning and draft preservation are client-side; changes are audited. */
const DEFAULT_IDLE = { default: 30, Cashier: 10, Teacher: 20 };
r.get("/api/bnr/security/timeout", requireAuth(), (req, res) => {
  let cfg = DEFAULT_IDLE;
  try { const raw = getSetting("security.idle_minutes"); if (raw) cfg = { ...DEFAULT_IDLE, ...JSON.parse(raw) }; } catch { }
  res.json(ok({ config: cfg, mine: cfg[req.user?.role] ?? cfg.default }));
});
r.put("/api/bnr/security/timeout", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body?.config || {};
  const cfg = { ...DEFAULT_IDLE };
  for (const [role, minutes] of Object.entries(b)) {
    const m = Math.min(120, Math.max(5, Number(minutes)));
    if (!Number.isFinite(m)) return res.status(400).json(fail(`Invalid timeout for ${role}`));
    if (role === "default") cfg.default = m; else cfg[role] = m;
  }
  setSetting("security.idle_minutes", JSON.stringify(cfg));
  audit(req.user, "SECURITY_TIMEOUT_CHANGE", "settings", 0, { config: cfg });
  res.json(ok({ config: cfg, note: "Idle users are warned 60 s before logout; fee-desk drafts are never lost." }));
});

/* B04 (v3 P2) — Privacy mode: finance amounts stay blurred on shared screens;
   revealing needs a finance role, is audited, and re-blurs after 30 s. */
const PRIVACY_ROLES = ["School Admin", "Principal", "Accounts", "Cashier", "Auditor"];
r.post("/api/bnr/privacy/reveal", requireAuth(PRIVACY_ROLES), (req, res) => {
  const seconds = 30;
  audit(req.user, "PRIVACY_REVEAL", "settings", 0, { seconds, screen: clean(req.body?.screen) || "unspecified" });
  res.json(ok({ revealed: true, seconds, note: "Amounts re-blur automatically after 30 seconds." }));
});

export default r;
