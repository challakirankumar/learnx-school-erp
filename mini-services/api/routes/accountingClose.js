// Accounting v2 completion — per LearnX_Finance_and_School_Operations_Suite_Volume2.pdf
// sections 6-10 (PROPOSED design):
//   • Financial Statements (§7): Income & Expenditure, Receipts & Payments, Balance
//     Sheet, Cash Flow, Fund statement — board-ready, drillable, printable through the
//     same Document Studio (docShell), with current vs previous columns and notes.
//   • Bank & Cash (§8): cheque register with full lifecycle (issue → print → hand over →
//     present → clear / bounce / stale / stop), petty cash imprest with cash counts.
//   • Period & Close (§7B, §10): day/month close checklist with owners and evidence,
//     month lock, year-end close (surplus → corpus transfer, next-year opening balances,
//     FY lock) — reopen always needs reason + second approver (existing behaviour).
// Additive: new tables + endpoints only; existing accounting endpoints untouched.
import { Router } from "express";
import { createHash } from "crypto";
import { all, get, run, ok, fail, requireAuth, getSetting } from "../lib/db.js";
import { docShell } from "./accountingV2.js";

const r = Router();
// V14 (§17/§21): Auditor is read-only — in READ, never in WRITE.
const READ = ["School Admin", "Principal", "Accounts", "Registrar", "Auditor"];
const WRITE = ["School Admin", "Principal", "Accounts"];

/* Feature flag accounting_v2 (master prompt): off = these NEW v2 areas 404 and their
   tabs disappear from Accounting Management — the five pre-existing tabs are untouched
   (§20 "flags off equals the current application" / V15 zero regression). */
const flagOn = (name) => (getSetting(`flag.${name}`) ?? "1") !== "0";
const flagGate = (name) => (req, res, next) => (flagOn(name) ? next() : res.status(404).json(fail(`The ${name} module is switched off by feature flag — enable it from Suite ▸ Module flags.`)));
for (const p of ["statements", "cheques", "petty-cash", "close"])
  r.use(`/api/accounting/v2/${p}`, flagGate("accounting_v2"));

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
  return {
    name: getSetting("school.name") || "Silver Oak High School",
    code: getSetting("school.code") || "SOHS",
    address: getSetting("school.address") || "18 Hesaraghatta Road, Bengaluru — 560088",
    phone: getSetting("school.phone") || "+91 80 2234 5678",
    email: getSetting("school.email") || "office@silveroak.edu.in",
    affiliation: getSetting("school.affiliation_no") || "Affiliation No. 830123 · SOHS",
    session: getSetting("school.session") || "2026-27",
  };
}
function auditAcc(req, action, entity, entityId, detail) {
  try {
    const prev = Q1("SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1")?.hash || null;
    const actor = req?.user?.name || "System";
    const detailStr = detail ? JSON.stringify(detail) : null;
    const id = run(`INSERT INTO audit_events (actor_id, actor, role, action, entity, entity_id, detail, prev_hash, created_at)
      VALUES (?,?,?,?,?,?,?,?,datetime('now'))`, [req?.user?.id ?? null, actor, req?.user?.role ?? "System", action, entity, String(entityId ?? ""), detailStr, prev]).lastInsertRowid;
    run("UPDATE audit_events SET hash=? WHERE id=?", [sha256(`${prev}|${actor}|${action}|${entity}|${entityId}|${detailStr || ""}`), id]);
  } catch (e) { console.warn("[stmt] audit:", e.message); }
}
function sendDocHtml(res, html, slug) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (slug) res.setHeader("X-Doc-Slug", slug);
  res.send(html);
}
function ensureTable(name, ddl) { run(`CREATE TABLE IF NOT EXISTS ${name} (${ddl})`); }
export function bootAccountingClose() {
  ensureTable("cheque_leaves", `
    id INTEGER PRIMARY KEY, bank_account_id INTEGER, leaf_no TEXT UNIQUE, series TEXT,
    status TEXT DEFAULT 'in_book', voucher_id INTEGER, payee TEXT, amount REAL,
    issue_date TEXT, handed_to TEXT, handed_ack TEXT, presented_at TEXT, cleared_at TEXT,
    bounced_at TEXT, stale_alerted INTEGER DEFAULT 0, stopped_reason TEXT, notes TEXT,
    created_at TEXT`);
  ensureTable("petty_cash_floats", `
    id INTEGER PRIMARY KEY, custodian TEXT, float_amount REAL, current_balance REAL,
    replenish_level REAL, status TEXT DEFAULT 'active', created_at TEXT, updated_at TEXT`);
  ensureTable("petty_cash_vouchers", `
    id INTEGER PRIMARY KEY, pv_no TEXT UNIQUE, float_id INTEGER, spend_date TEXT, amount REAL,
    description TEXT, category TEXT, created_by TEXT, created_at TEXT, status TEXT DEFAULT 'posted',
    voucher_no TEXT`);
  ensureTable("cash_counts", `
    id INTEGER PRIMARY KEY, count_no TEXT UNIQUE, count_date TEXT, float_id INTEGER, counted_by TEXT,
    system_balance REAL, counted_balance REAL, variance REAL, variance_reason TEXT,
    denominations_json TEXT, created_at TEXT`);
  ensureTable("close_checklist_steps", `
    id INTEGER PRIMARY KEY, period_key TEXT NOT NULL, step_key TEXT NOT NULL, label TEXT, owner TEXT,
    status TEXT DEFAULT 'open', evidence TEXT, done_by TEXT, done_at TEXT, UNIQUE(period_key, step_key)`);
  ensureTable("deposit_slips", `
    id INTEGER PRIMARY KEY, slip_no TEXT UNIQUE, slip_date TEXT, bank_account_id INTEGER,
    cash_amount REAL, cheque_amount REAL, cheque_count INTEGER, deposited_by TEXT,
    confirmation_ref TEXT, created_at TEXT`);
}

/* ============================ financial statements (§7) ============================ */
function ledgerTotals(from, to) {
  /* posted + reversed vouchers only; reversal vouchers carry opposite signs, so a
     reversed pair nets to zero automatically (status 'reversed' rows remain in the
     books alongside their reversal — standard immutable-ledger treatment). */
  const where = `v.status IN ('posted','reversed') AND v.date >= ? AND v.date <= ?`;
  const byAccount = Q(`SELECT a.id, a.code, a.name, a.type,
      COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr
    FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE ${where} GROUP BY a.id ORDER BY a.code`, from, to);
  return byAccount.map((x) => ({ ...x, net: r2(x.dr - x.cr) }));
}
function balanceTotals(asOf) {
  return Q(`SELECT a.id, a.code, a.name, a.type,
      COALESCE(SUM(vl.debit - vl.credit),0) net
    FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE v.status IN ('posted','reversed') AND v.date <= ? GROUP BY a.id ORDER BY a.code`, asOf);
}
const INCOME_HEADS = [
  ["4100", "Tuition fees"], ["4200", "Transport fees"], ["4300", "Add-on sales & other income"],
  ["4400", "Admission fees"], ["4500", "Donations"], ["4600", "Canteen & store"], ["4700", "Hostel & mess"], ["4800", "Events"],
];
const EXPENSE_HEADS = [
  ["5100", "Salaries and wages"], ["5200", "Utilities"], ["5300", "Maintenance and facilities"],
  ["5400", "Transport and fuel"], ["5500", "Academics"], ["5700", "Events and projects"],
  ["5800", "Scholarships and concessions"], ["5900", "Depreciation"],
];
function statementsFor(from, to) {
  const periodDays = Math.max(1, Math.round((new Date(to) - new Date(from)) / 86400000) + 1);
  const prevTo = new Date(new Date(from).getTime() - 86400000).toISOString().slice(0, 10);
  const prevFrom = new Date(new Date(prevTo).getTime() - (periodDays - 1) * 86400000).toISOString().slice(0, 10);
  const cur = ledgerTotals(from, to);
  const prev = ledgerTotals(prevFrom, prevTo);
  const byCode = (rows, code) => rows.find((x) => x.code === code)?.net || 0;
  /* 1 · Income & Expenditure (accrual view by account type) */
  const income = INCOME_HEADS.map(([code, label]) => ({ code, label, note: `4.${INCOME_HEADS.findIndex((h) => h[0] === code) + 1}`, current: r2(-byCode(cur, code)), previous: r2(-byCode(prev, code)) }));
  const expenditure = EXPENSE_HEADS.map(([code, label]) => ({ code, label, note: `5.${EXPENSE_HEADS.findIndex((h) => h[0] === code) + 1}`, current: r2(byCode(cur, code)), previous: r2(byCode(prev, code)) }));
  const incomeTotal = r2(income.reduce((s, x) => s + x.current, 0));
  const expenditureTotal = r2(expenditure.reduce((s, x) => s + x.current, 0));
  const incomeExpenditure = {
    income, expenditure, income_total: incomeTotal, expenditure_total: expenditureTotal,
    surplus: r2(incomeTotal - expenditureTotal),
    income_total_prev: r2(income.reduce((s, x) => s + x.previous, 0)),
    expenditure_total_prev: r2(expenditure.reduce((s, x) => s + x.previous, 0)),
    surplus_prev: r2(income.reduce((s, x) => s + x.previous, 0) - expenditure.reduce((s, x) => s + x.previous, 0)),
  };
  /* 2 · Receipts & Payments (cash basis: everything through 1100/1200) */
  const cashHeads = ["1100", "1200"];
  const rpAccounts = Q(`SELECT a.code, a.name, a.type,
      COALESCE(SUM(CASE WHEN vl.credit > 0 THEN vl.credit ELSE 0 END),0) receipts,
      COALESCE(SUM(CASE WHEN vl.debit > 0 THEN vl.debit ELSE 0 END),0) payments
    FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE v.status IN ('posted','reversed') AND v.date >= ? AND v.date <= ? AND a.code NOT IN ('1100','1200')
    GROUP BY a.id ORDER BY a.code`, from, to);
  const receipts = rpAccounts.filter((x) => x.receipts > 0).map((x) => ({ code: x.code, label: x.name, amount: r2(x.receipts) }));
  const payments = rpAccounts.filter((x) => x.payments > 0).map((x) => ({ code: x.code, label: x.name, amount: r2(x.payments) }));
  const opening = (() => {
    const o = Q1(`SELECT COALESCE(SUM(vl.debit - vl.credit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
      WHERE v.status IN ('posted','reversed') AND v.date < ? AND a.code IN ('1100','1200')`, from);
    return r2(o.v);
  })();
  const closing = (() => {
    const c = Q1(`SELECT COALESCE(SUM(vl.debit - vl.credit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
      WHERE v.status IN ('posted','reversed') AND v.date <= ? AND a.code IN ('1100','1200')`, to);
    return r2(c.v);
  })();
  const receiptsPayments = {
    opening, receipts: r2(receipts.reduce((s, x) => s + x.amount, 0)), payments: r2(payments.reduce((s, x) => s + x.amount, 0)),
    closing, receipts_detail: receipts, payments_detail: payments,
    check: r2(opening + receipts.reduce((s, x) => s + x.amount, 0) - payments.reduce((s, x) => s + x.amount, 0)),
  };
  /* 3 · Balance Sheet (as at the end date, with prior-year comparatives) */
  const bal = balanceTotals(to);
  const prevBal = balanceTotals(prevTo);
  const bsRow = (rows, code) => rows.find((x) => x.code === code)?.net || 0;
  const assets = [
    { code: "1100", label: "Bank — Operations A/c", schedule: "1.1" },
    { code: "1200", label: "Cash (including petty cash)", schedule: "1.2" },
    { code: "1300", label: "Fee receivable (less: scholarships)", schedule: "2" },
    { code: "1400", label: "Advances to staff and drivers", schedule: "2" },
    { code: "1250", label: "Stock and stores", schedule: "3" },
    { code: "1350", label: "GST input recoverable", schedule: "2" },
    { code: "1500", label: "Fixed assets (gross)", schedule: "4" },
    { code: "1550", label: "Less: accumulated depreciation", schedule: "4", negate: true },
    { code: "1600", label: "Prepaid insurance", schedule: "2" },
    { code: "1650", label: "Claims receivable", schedule: "2" },
  ].map((x) => ({ ...x, current: r2(x.negate ? -bsRow(bal, x.code) : bsRow(bal, x.code)), previous: r2(x.negate ? -bsRow(prevBal, x.code) : bsRow(prevBal, x.code)) }));
  const liabilities = [
    { code: "2100", label: "Salaries payable", schedule: "5" },
    { code: "2200", label: "Vendor payables (incl. GRN accruals)", schedule: "5" },
    { code: "2300", label: "GST payable", schedule: "5" },
    { code: "2350", label: "Deferred fee income", schedule: "5" },
    { code: "2400", label: "Student deposits and wallets", schedule: "5" },
  ].map((x) => ({ ...x, current: r2(-bsRow(bal, x.code)), previous: r2(-bsRow(prevBal, x.code)) }));
  const surplusToDate = (() => {
    const i = Q1(`SELECT COALESCE(SUM(vl.credit - vl.debit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
      WHERE v.status IN ('posted','reversed') AND v.date <= ? AND a.type='Income'`, to).v;
    const e = Q1(`SELECT COALESCE(SUM(vl.debit - vl.credit),0) v FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
      WHERE v.status IN ('posted','reversed') AND v.date <= ? AND a.type='Expense'`, to).v;
    return r2(i - e);
  })();
  const funds = [
    { code: "3100", label: "Corpus / general fund", schedule: "6" },
    { code: "3200", label: "Restricted and endowment funds", schedule: "6" },
  ].map((x) => ({ ...x, current: r2(-bsRow(bal, x.code)), previous: r2(-bsRow(prevBal, x.code)) }));
  const balanceSheet = {
    assets, liabilities, funds, surplus_to_date: surplusToDate,
    assets_total: r2(assets.reduce((s, x) => s + x.current, 0)),
    liabilities_total: r2(liabilities.reduce((s, x) => s + x.current, 0)),
    funds_total: r2(funds.reduce((s, x) => s + x.current, 0) + surplusToDate),
  };
  /* 4 · Cash Flow (direct method, from cash/bank counterparties) */
  const cfRows = Q(`SELECT a.code, a.name, a.type,
      COALESCE(SUM(vl.credit),0) inflow, COALESCE(SUM(vl.debit),0) outflow
    FROM voucher_lines vl JOIN chart_of_accounts a ON a.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE v.status IN ('posted','reversed') AND v.date >= ? AND v.date <= ? AND a.code NOT IN ('1100','1200')
    GROUP BY a.id ORDER BY a.code`, from, to);
  const operating = cfRows.filter((x) => ["1300", "1400", "2100", "2200", "2400", "2350"].includes(x.code) || x.type === "Income" || (x.type === "Expense" && !["1500", "1600"].includes(x.code)));
  const investing = cfRows.filter((x) => ["1500", "1650"].includes(x.code));
  const financing = cfRows.filter((x) => ["3100", "3200"].includes(x.code));
  const cashFlow = {
    operating_in: r2(operating.reduce((s, x) => s + x.inflow, 0)), operating_out: r2(operating.reduce((s, x) => s + x.outflow, 0)),
    investing_in: r2(investing.reduce((s, x) => s + x.inflow, 0)), investing_out: r2(investing.reduce((s, x) => s + x.outflow, 0)),
    financing_in: r2(financing.reduce((s, x) => s + x.inflow, 0)), financing_out: r2(financing.reduce((s, x) => s + x.outflow, 0)),
    opening, closing,
  };
  /* 5 · Fund statement */
  const fundStatement = Q(`SELECT f.id, f.name, f.restricted,
      (SELECT COALESCE(SUM(amount),0) FROM donation_entries d WHERE d.fund_id=f.id) additions,
      (SELECT COALESCE(SUM(amount),0) FROM donation_utilisations u WHERE u.fund_id=f.id) utilisation
    FROM donation_funds f ORDER BY f.id`).map((f) => ({ ...f, opening: 0, closing: r2(f.additions - f.utilisation) }));
  return { from, to, prev_from: prevFrom, prev_to: prevTo, incomeExpenditure, receiptsPayments, balanceSheet, cashFlow, fundStatement };
}
r.get("/api/accounting/v2/statements", requireAuth(READ), (req, res) => {
  try {
    const to = clean(req.query.to) || todayLocal();
    const from = clean(req.query.from) || `${to.slice(0, 4)}-04-01`;
    res.json(ok(statementsFor(from, to)));
  } catch (e) { res.status(500).json(fail(e.message)); }
});
const STMT_META = {
  "income-expenditure": { title: "Income and Expenditure Account", no: "I&E", note: "Surplus/(deficit) is carried to the Corpus Fund." },
  "receipts-payments": { title: "Receipts and Payments Account", no: "R&P", note: "Cash-basis summary; common for trusts and societies." },
  "balance-sheet": { title: "Balance Sheet", no: "BS", note: "Schedules follow; figures as at the date shown." },
  "cash-flow": { title: "Cash Flow Statement", no: "CF", note: "Direct method over bank and cash movements." },
};
r.get("/api/accounting/v2/statements/:key/print", requireAuth(READ), (req, res) => {
  const meta = STMT_META[req.params.key];
  if (!meta) return res.status(404).json(fail("Unknown statement"));
  const to = clean(req.query.to) || todayLocal();
  const from = clean(req.query.from) || `${to.slice(0, 4)}-04-01`;
  const s = statementsFor(from, to);
  const school = schoolMeta();
  let body = "";
  const rowHtml = (label, note, cur, prev) => `<tr><td>${esc(label)}</td><td style="text-align:center">${esc(note)}</td><td class="r">${fmt(cur)}</td><td class="r">${fmt(prev)}</td></tr>`;
  if (req.params.key === "income-expenditure") {
    const ie = s.incomeExpenditure;
    body = `
      <h2 class="dt">Income and Expenditure Account</h2>
      <div class="dsub">For the period ${dmy(s.from)} to ${dmy(s.to)} · Basis: Accrual · INR</div>
      <table class="doc" style="margin-top:8px">
        <thead><tr><th>Expenditure</th><th style="text-align:center">Note</th><th class="r">Current (₹)</th><th class="r">Previous (₹)</th></tr></thead>
        <tbody>
          ${ie.expenditure.map((x) => rowHtml(x.label, x.note, x.current, x.previous)).join("")}
          <tr class="tot"><td>Total expenditure</td><td></td><td class="r">${fmt(ie.expenditure_total)}</td><td class="r">${fmt(ie.expenditure_total_prev)}</td></tr>
        </tbody>
      </table>
      <table class="doc" style="margin-top:10px">
        <thead><tr><th>Income</th><th style="text-align:center">Note</th><th class="r">Current (₹)</th><th class="r">Previous (₹)</th></tr></thead>
        <tbody>
          ${ie.income.map((x) => rowHtml(x.label, x.note, x.current, x.previous)).join("")}
          <tr class="tot"><td>Total income</td><td></td><td class="r">${fmt(ie.income_total)}</td><td class="r">${fmt(ie.income_total_prev)}</td></tr>
          <tr class="tot"><td><b>Surplus / (Deficit) carried to Corpus Fund</b></td><td></td><td class="r">${fmt(ie.surplus)}</td><td class="r">${fmt(ie.surplus_prev)}</td></tr>
        </tbody>
      </table>
      <p style="font-size:9.5px;color:#5B6B8C">Notes: accounting policies and schedules follow. Every figure links to the ledger and drills to the voucher. Presentation to be confirmed with the school's chartered accountant for the applicable statutory form.</p>
      <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Finance Head</div><div class="s"><div class="line">Approved by</div>Principal</div><div class="s"><div class="line">Received by</div>Board</div></div>`;
  } else if (req.params.key === "receipts-payments") {
    const rp = s.receiptsPayments;
    body = `
      <h2 class="dt">Receipts and Payments Account</h2>
      <div class="dsub">For the period ${dmy(s.from)} to ${dmy(s.to)} · Cash and bank basis · INR</div>
      <table class="doc" style="margin-top:8px">
        <thead><tr><th>Receipts</th><th class="r">Amount (₹)</th><th>Payments</th><th class="r">Amount (₹)</th></tr></thead>
        <tbody>
          <tr><td><b>Opening cash & bank balance</b></td><td class="r">${fmt(rp.opening)}</td><td><b>Payments (by head)</b></td><td class="r"></td></tr>
          ${(() => {
      const n = Math.max(rp.receipts_detail.length, rp.payments_detail.length);
      const out = [];
      for (let i = 0; i < n; i++) {
        const rd = rp.receipts_detail[i], pd = rp.payments_detail[i];
        out.push(`<tr><td>${rd ? esc(rd.label) : ""}</td><td class="r">${rd ? fmt(rd.amount) : ""}</td><td>${pd ? esc(pd.label) : ""}</td><td class="r">${pd ? fmt(pd.amount) : ""}</td></tr>`);
      }
      return out.join("");
    })()}
          <tr class="tot"><td>Total (with opening)</td><td class="r">${fmt(rp.opening + rp.receipts)}</td><td>Total payments</td><td class="r">${fmt(rp.payments)}</td></tr>
          <tr class="tot"><td></td><td class="r"></td><td><b>Closing cash & bank balance</b></td><td class="r">${fmt(rp.closing)}</td></tr>
        </tbody>
      </table>
      <p style="font-size:9.5px;color:#5B6B8C">Check: opening ${fmt(rp.opening)} + receipts ${fmt(rp.receipts)} − payments ${fmt(rp.payments)} = ${fmt(rp.check)} (ledger closing ${fmt(rp.closing)}).</p>
      <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Finance Head</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  } else if (req.params.key === "balance-sheet") {
    const bs = s.balanceSheet;
    body = `
      <h2 class="dt">Balance Sheet</h2>
      <div class="dsub">As at ${dmy(s.to)} · with prior-period comparison · INR</div>
      <table class="doc" style="margin-top:8px">
        <thead><tr><th>Liabilities and Funds</th><th style="text-align:center">Sch.</th><th class="r">Current (₹)</th><th class="r">Previous (₹)</th></tr></thead>
        <tbody>
          ${bs.funds.map((x) => rowHtml(x.label, x.schedule, x.current, x.previous)).join("")}
          ${rowHtml("Surplus / (deficit) for the period to date", "6", bs.surplus_to_date, 0)}
          ${bs.liabilities.map((x) => rowHtml(x.label, x.schedule, x.current, x.previous)).join("")}
          <tr class="tot"><td>Total liabilities and funds</td><td></td><td class="r">${fmt(bs.liabilities_total + bs.funds_total)}</td><td class="r">${fmt(bs.liabilities.reduce((a, x) => a + x.previous, 0) + bs.funds.reduce((a, x) => a + x.previous, 0))}</td></tr>
        </tbody>
      </table>
      <table class="doc" style="margin-top:10px">
        <thead><tr><th>Assets</th><th style="text-align:center">Sch.</th><th class="r">Current (₹)</th><th class="r">Previous (₹)</th></tr></thead>
        <tbody>
          ${bs.assets.map((x) => rowHtml(x.label, x.schedule, x.current, x.previous)).join("")}
          <tr class="tot"><td>Total assets</td><td></td><td class="r">${fmt(bs.assets_total)}</td><td class="r">${fmt(bs.assets.reduce((a, x) => a + x.previous, 0))}</td></tr>
        </tbody>
      </table>
      <p style="font-size:9.5px;color:#5B6B8C">Schedules: 1 cash & bank, 2 receivables and advances, 3 stock, 4 fixed assets, 5 payables, 6 funds. Fixed-asset schedule and fee-receivable ageing follow in the Notes pack.</p>
      <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Finance Head</div><div class="s"><div class="line">Approved by</div>Principal</div><div class="s"><div class="line">Trustees</div>&nbsp;</div></div>`;
  } else {
    const cf = s.cashFlow;
    const netOp = r2(cf.operating_in - cf.operating_out);
    const netInv = r2(cf.investing_in - cf.investing_out);
    const netFin = r2(cf.financing_in - cf.financing_out);
    body = `
      <h2 class="dt">Cash Flow Statement</h2>
      <div class="dsub">For the period ${dmy(s.from)} to ${dmy(s.to)} · Direct method · INR</div>
      <table class="doc" style="margin-top:8px">
        <thead><tr><th></th><th class="r">Inflow (₹)</th><th class="r">Outflow (₹)</th><th class="r">Net (₹)</th></tr></thead>
        <tbody>
          <tr><td>Operating activities</td><td class="r">${fmt(cf.operating_in)}</td><td class="r">${fmt(cf.operating_out)}</td><td class="r">${fmt(netOp)}</td></tr>
          <tr><td>Investing activities</td><td class="r">${fmt(cf.investing_in)}</td><td class="r">${fmt(cf.investing_out)}</td><td class="r">${fmt(netInv)}</td></tr>
          <tr><td>Financing activities (funds)</td><td class="r">${fmt(cf.financing_in)}</td><td class="r">${fmt(cf.financing_out)}</td><td class="r">${fmt(netFin)}</td></tr>
          <tr><td><b>Net change in cash & bank</b></td><td class="r"></td><td class="r"></td><td class="r"><b>${fmt(r2(netOp + netInv + netFin))}</b></td></tr>
          <tr><td>Opening cash & bank</td><td class="r"></td><td class="r"></td><td class="r">${fmt(cf.opening)}</td></tr>
          <tr class="tot"><td>Closing cash & bank</td><td class="r"></td><td class="r"></td><td class="r">${fmt(cf.closing)}</td></tr>
        </tbody>
      </table>
      <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Finance Head</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  }
  sendDocHtml(res, docShell({ title: meta.title, docMeta: [`Period ${dmy(s.from)} – ${dmy(s.to)}`, meta.no], bodyHtml: body, school,
    footerNote: `${meta.note} · every figure drills to the voucher through the ledger` }), `statement-${req.params.key}`);
});

/* ============================ cheques & petty cash (§8) ============================ */
function ensureChequeBooks() {
  if (Q1("SELECT COUNT(*) c FROM cheque_leaves").c > 0) return;
  const at = nowLocal();
  const bank = Q1("SELECT * FROM bank_accounts ORDER BY id LIMIT 1") || { id: 1 };
  /* register two cheque books; a few leaves issued, one cleared, one bounced, one stale-dated */
  let n = 0;
  for (let book = 1; book <= 2; book++) {
    const series = `SB-073${book}`;
    for (let leaf = 1; leaf <= 25; leaf++) {
      n++;
      const leafNo = `${series}${pad(480100 + leaf * 2, 6)}`;
      run(`INSERT INTO cheque_leaves (bank_account_id, leaf_no, series, status, created_at) VALUES (?,?,?, 'in_book', ?)`, [bank.id, leafNo, series, at]);
    }
  }
  const leaves = Q("SELECT * FROM cheque_leaves ORDER BY id");
  const ISSUED = [
    [0, "Sri Venkateswara Textiles", 107130, "cleared", "2026-10-02", "2026-10-05", "2026-10-09"],
    [1, "Bharati AXA General Insurance", 648000, "cleared", "2026-10-03", "2026-10-04", "2026-10-08"],
    [2, "Karnataka Power Corporation", 88450, "presented", "2026-10-20", "2026-10-21", null],
    [3, "Novelty Stationers", 24960, "bounced", "2026-10-12", "2026-10-13", null],
    [4, "Anand Sound & Light", 75000, "printed", "2026-10-30", null, null],
    [5, "Medilab Agencies", 15200, "issued", "2026-10-28", null, null],
  ];
  ISSUED.forEach((x) => {
    const leaf = leaves[x[0]];
    run(`UPDATE cheque_leaves SET status=?, payee=?, amount=?, issue_date=?, handed_to=?, handed_ack=?, presented_at=?, cleared_at=?
      WHERE id=?`,
      [x[3], x[1], x[2], x[4], x[5] ? "Accounts — handover signed" : null, x[5] ? "ACK-2026-" + pad(400 + x[0], 3) : null,
        x[3] === "presented" || x[3] === "cleared" ? x[6] || x[5] : null, x[3] === "cleared" ? x[6] : null, leaf.id]);
  });
  /* one stale cheque: issued 4 months back, never presented */
  const stale = leaves[10];
  run(`UPDATE cheque_leaves SET status='stale_alert', payee='Bright Books & Prints', amount=8600, issue_date='2026-06-14', stale_alerted=1 WHERE id=?`, [stale.id]);
}
function ensurePettyFloat() {
  if (Q1("SELECT COUNT(*) c FROM petty_cash_floats").c > 0) return;
  const at = nowLocal();
  const custodian = "Front Office — Mrs. Daisy D'Souza";
  run(`INSERT INTO petty_cash_floats (custodian, float_amount, current_balance, replenish_level, status, created_at, updated_at)
    VALUES (?,?,?,?, 'active', ?, ?)`, [custodian, 15000, 6480, 3000, at, at]);
  const PV = [
    ["Auto fare — documents to RTO", 640, "Transport"], ["Courier — affiliation papers", 380, "Administration"],
    ["Stationery for front office", 950, "Administration"], ["Marker pens & board dusters", 720, "Academics"],
    ["Refreshments — parent meeting", 1250, "Administration"], ["Bandages & first-aid refill", 480, "Health"],
  ];
  PV.forEach((p, i) => {
    run(`INSERT INTO petty_cash_vouchers (pv_no, float_id, spend_date, amount, description, category, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?)`, [`PC-2026-${pad(101 + i, 4)}`, 1, `2026-10-${pad(3 + i * 4, 2)}`, p[1], p[0], p[2], "Front Office", at]);
  });
  run(`UPDATE petty_cash_floats SET current_balance = 15000 - (SELECT COALESCE(SUM(amount),0) FROM petty_cash_vouchers) WHERE id=1`);
  run(`INSERT INTO cash_counts (count_no, count_date, float_id, counted_by, system_balance, counted_balance, variance, denominations_json, created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`, ["CC-2026-010", "2026-10-28", 1, "Sunita Rao", 6480, 6480, 0,
    JSON.stringify({ "2000": 2, "500": 4, "200": 6, "100": 8, "50": 4, "20": 4, "10": 8 }), at]);
}
r.get("/api/accounting/v2/cheques", requireAuth(READ), (req, res) => {
  try { ensureChequeBooks(); ensurePettyFloat(); } catch (e) { console.warn("[stmt] seed:", e.message); }
  const status = clean(req.query.status);
  const rows = Q(`SELECT c.*, b.bank_name, b.account_no_masked FROM cheque_leaves c LEFT JOIN bank_accounts b ON b.id=c.bank_account_id
    ${status && status !== "all" ? "WHERE c.status=?" : ""} ORDER BY c.id`, ...(status && status !== "all" ? [status] : []));
  const outstanding = rows.filter((x) => ["issued", "printed", "presented", "stale_alert"].includes(x.status));
  res.json(ok({
    rows,
    kpis: {
      in_book: rows.filter((x) => x.status === "in_book").length,
      outstanding: outstanding.length,
      outstanding_value: r2(outstanding.reduce((s, x) => s + (x.amount || 0), 0)),
      bounced: rows.filter((x) => x.status === "bounced").length,
      stale: rows.filter((x) => x.status === "stale_alert").length,
    },
    floats: Q("SELECT * FROM petty_cash_floats ORDER BY id"),
    petty_vouchers: Q(`SELECT * FROM petty_cash_vouchers ORDER BY spend_date DESC, id DESC`),
    cash_counts: Q("SELECT * FROM cash_counts ORDER BY id DESC LIMIT 10"),
  }));
});
r.post("/api/accounting/v2/cheques/:id/lifecycle", requireAuth(WRITE), (req, res) => {
  const { action, payee, amount, issue_date, reason } = req.body || {};
  const leaf = Q1("SELECT * FROM cheque_leaves WHERE id=?", [req.params.id]);
  if (!leaf) return res.status(404).json(fail("Cheque leaf not found"));
  const FLOW = {
    issue: { from: ["in_book"], to: "issued" },
    print: { from: ["in_book", "issued"], to: "printed" },
    handover: { from: ["issued", "printed"], to: "handed" },
    present: { from: ["issued", "printed", "handed"], to: "presented" },
    clear: { from: ["presented"], to: "cleared" },
    bounce: { from: ["presented", "handed", "issued"], to: "bounced" },
    stop: { from: ["issued", "printed", "handed", "presented"], to: "stopped" },
  };
  const step = FLOW[action];
  if (!step) return res.status(400).json(fail("Unknown lifecycle action"));
  if (!step.from.includes(leaf.status)) return res.status(400).json(fail(`A ${leaf.status} cheque cannot move to ${step.to}`));
  if (action === "issue" && (!payee || !amount)) return res.status(400).json(fail("payee and amount are required to issue a cheque"));
  run(`UPDATE cheque_leaves SET status=?, payee=COALESCE(?, payee), amount=COALESCE(?, amount), issue_date=COALESCE(?, issue_date),
    handed_to=CASE WHEN ?='handover' THEN 'Accounts — handover signed' ELSE handed_to END,
    handed_ack=CASE WHEN ?='handover' THEN ? ELSE handed_ack END,
    presented_at=CASE WHEN ?='present' THEN ? ELSE presented_at END,
    cleared_at=CASE WHEN ?='clear' THEN ? ELSE cleared_at END,
    bounced_at=CASE WHEN ?='bounce' THEN ? ELSE bounced_at END,
    stopped_reason=CASE WHEN ?='stop' THEN ? ELSE stopped_reason END
    WHERE id=?`,
    [step.to, payee || null, amount != null ? r2(amount) : null, issue_date || null,
      action, action, "ACK-" + todayLocal().replace(/-/g, "") + "-" + pad(leaf.id, 3),
      action, todayLocal(), action, todayLocal(), action, todayLocal(),
      action, reason || null, leaf.id]);
  auditAcc(req, `CHEQUE_${action.toUpperCase()}`, "cheque_leaf", leaf.id, { leaf: leaf.leaf_no, to: step.to, reason });
  res.json(ok({ id: leaf.id, status: step.to }));
});
r.post("/api/accounting/v2/petty-cash/vouchers", requireAuth(WRITE), (req, res) => {
  const { float_id, spend_date, amount, description, category } = req.body || {};
  if (!float_id || !amount || !description) return res.status(400).json(fail("float, amount and description are required"));
  const f = Q1("SELECT * FROM petty_cash_floats WHERE id=?", [float_id]);
  if (!f) return res.status(404).json(fail("Float not found"));
  if (r2(amount) > f.current_balance) return res.status(400).json(fail(`Float has only ${inr(f.current_balance)} — replenish first`));
  const n = Q1("SELECT COUNT(*) c FROM petty_cash_vouchers").c + 102;
  const pvNo = `PC-2026-${pad(n, 4)}`;
  const ins = run(`INSERT INTO petty_cash_vouchers (pv_no, float_id, spend_date, amount, description, category, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?)`, [pvNo, float_id, spend_date || todayLocal(), r2(amount), description, category || "Administration", req.user.name, nowLocal()]);
  run("UPDATE petty_cash_floats SET current_balance = current_balance - ?, updated_at=? WHERE id=?", [r2(amount), nowLocal(), float_id]);
  auditAcc(req, "PETTY_CASH_VOUCHER", "petty_cash_voucher", ins.lastInsertRowid, { pv_no: pvNo, amount: r2(amount) });
  res.json(ok({ id: Number(ins.lastInsertRowid), pv_no: pvNo }));
});
r.post("/api/accounting/v2/petty-cash/replenish", requireAuth(WRITE), (req, res) => {
  const { float_id, amount } = req.body || {};
  const f = Q1("SELECT * FROM petty_cash_floats WHERE id=?", [float_id]);
  if (!f) return res.status(404).json(fail("Float not found"));
  const topUp = amount != null ? r2(amount) : r2(f.float_amount - f.current_balance);
  if (topUp <= 0) return res.status(400).json(fail("Float is already at full imprest"));
  run("UPDATE petty_cash_floats SET current_balance = current_balance + ?, updated_at=? WHERE id=?", [topUp, nowLocal(), float_id]);
  auditAcc(req, "PETTY_CASH_REPLENISH", "petty_cash_float", float_id, { amount: topUp });
  res.json(ok({ replenished: topUp, current_balance: r2(f.current_balance + topUp) }));
});
r.post("/api/accounting/v2/petty-cash/count", requireAuth(WRITE), (req, res) => {
  const { float_id, counted_balance, denominations, variance_reason } = req.body || {};
  const f = Q1("SELECT * FROM petty_cash_floats WHERE id=?", [float_id]);
  if (!f) return res.status(404).json(fail("Float not found"));
  const variance = r2((counted_balance || 0) - f.current_balance);
  if (Math.abs(variance) > 0.01 && !variance_reason) return res.status(400).json(fail("A variance needs a written reason"));
  const n = Q1("SELECT COUNT(*) c FROM cash_counts").c + 11;
  const ins = run(`INSERT INTO cash_counts (count_no, count_date, float_id, counted_by, system_balance, counted_balance, variance, variance_reason, denominations_json, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`, [`CC-2026-${pad(n, 3)}`, todayLocal(), float_id, req.user.name, f.current_balance, r2(counted_balance || 0), variance, variance_reason || null,
    denominations ? JSON.stringify(denominations) : null, nowLocal()]);
  auditAcc(req, "CASH_COUNT", "cash_count", ins.lastInsertRowid, { variance, reason: variance_reason || null });
  res.json(ok({ id: Number(ins.lastInsertRowid), variance, counted: r2(counted_balance || 0), system: f.current_balance }));
});
/* outstanding cheques + cash count print */
r.get("/api/accounting/v2/cheques/print", requireAuth(READ), (req, res) => {
  ensureChequeBooks();
  const rows = Q("SELECT * FROM cheque_leaves WHERE status IN ('issued','printed','handed','presented','stale_alert') ORDER BY issue_date");
  const school = schoolMeta();
  const body = `
    <h2 class="dt">Outstanding Cheques</h2>
    <div class="dsub">As at ${dmy(todayLocal())} · feeds the Bank Reconciliation Statement</div>
    <table class="doc" style="margin-top:8px">
      <thead><tr><th>Cheque no</th><th>Payee</th><th>Issued</th><th>Status</th><th class="r">Amount (₹)</th><th class="r">Age (days)</th></tr></thead>
      <tbody>${rows.map((x) => `<tr><td>${esc(x.leaf_no)}</td><td>${esc(x.payee || "—")}</td><td>${dmy(x.issue_date)}</td><td>${esc(x.status.replace("_", " "))}</td><td class="r">${fmt(x.amount)}</td><td class="r">${x.issue_date ? Math.max(0, Math.round((new Date(todayLocal()) - new Date(x.issue_date)) / 86400000)) : "—"}</td></tr>`).join("") || `<tr><td colspan="6" style="text-align:center;color:#5B6B8C">No outstanding cheques</td></tr>`}
      <tr class="tot"><td colspan="4">Total outstanding</td><td class="r">${fmt(r2(rows.reduce((s, x) => s + (x.amount || 0), 0)))}</td><td class="r"></td></tr></tbody>
    </table>
    <div class="sign"><div class="s"><div class="line">Prepared by</div>Accounts</div><div class="s"><div class="line">Verified by</div>Finance Head</div><div class="s"><div class="line">Approved by</div>Principal</div></div>`;
  sendDocHtml(res, docShell({ title: "Outstanding Cheques", docMeta: ["Cheque register", `As at ${dmy(todayLocal())}`], bodyHtml: body, school,
    footerNote: "Stale-dated cheques are flagged after 3 months; stops need a written reason" }), "outstanding-cheques");
});

/* ============================ period close (§7B, §10) ============================ */
const CLOSE_STEPS = [
  ["receipts_matched", "All fee receipts of the month matched and banked", "Accounts"],
  ["bank_reconciled", "Bank reconciliation completed (BRS signed)", "Accounts"],
  ["payroll_posted", "Payroll journal reviewed and posted", "Accounts"],
  ["accruals", "Accruals and prepaids posted (utilities, insurance)", "Accounts"],
  ["depreciation", "Depreciation run posted from the Assets module", "Accounts"],
  ["subledgers", "Sub-ledgers reconciled to control accounts (1300, 2200, 2400)", "Accounts"],
  ["exceptions", "Posting exceptions cleared", "Accounts"],
  ["statements_draft", "Draft statements generated and reviewed", "Finance Head"],
  ["notes_review", "Notes and variance commentary reviewed", "Finance Head"],
  ["approve", "Principal approval to lock the month", "Principal"],
];
function monthKey(d) { return String(d || todayLocal()).slice(0, 7); }
r.get("/api/accounting/v2/close", requireAuth(READ), (req, res) => {
  const periodKey = clean(req.query.month) || monthKey(todayLocal());
  /* seed the checklist rows for this month if absent */
  for (const [key, label, owner] of CLOSE_STEPS) {
    run(`INSERT OR IGNORE INTO close_checklist_steps (period_key, step_key, label, owner, status) VALUES (?,?,?,?,'open')`, [periodKey, key, label, owner]);
  }
  const steps = Q("SELECT * FROM close_checklist_steps WHERE period_key=? ORDER BY id", periodKey);
  const period = Q1("SELECT * FROM accounting_periods WHERE ? BETWEEN start_date AND end_date", periodKey + "-01")
    || { name: periodKey, status: "open" };
  const exceptions = (() => { try { return Q1("SELECT COUNT(*) c FROM posting_exceptions WHERE status='open'").c; } catch { return 0; } })();
  const unmatched = (() => { try { return Q1("SELECT COUNT(*) c FROM bank_statement_lines WHERE status='unmatched'").c; } catch { return 0; } })();
  const tb = (() => {
    try {
      const v = Q1(`SELECT COALESCE(SUM(vl.debit),0) dr, COALESCE(SUM(vl.credit),0) cr FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status IN ('posted','reversed')`);
      return { balanced: Math.abs(v.dr - v.cr) < 0.01, dr: r2(v.dr), cr: r2(v.cr) };
    } catch { return null; }
  })();
  const done = steps.filter((x) => x.status === "done").length;
  res.json(ok({
    period_key: periodKey, period, steps,
    progress: Math.round(done * 100 / steps.length),
    can_lock: steps.every((x) => x.status === "done") && (tb?.balanced ?? false) && exceptions === 0,
    integrity: { exceptions, unmatched_bank_lines: unmatched, trial_balance: tb },
    year_end: {
      fy: "2026-27", steps: ["Day and month closes done", "Accruals, prepaid, depreciation posted", "Bank, cash, sub-ledgers reconciled",
        "Trial Balance balanced; exceptions clear", "Draft statements generated", "Review, notes, approvals (Finance Head, Principal)",
        "Auditor review (read-only workspace)", "LOCK the year (reopen needs reason + second approver)",
        "System close entries: surplus to corpus / funds", "Opening balances posted for next year; budgets rolled forward; Board Pack + Documentation Pack stored in Vault"],
    },
  }));
});
r.post("/api/accounting/v2/close/steps/:key", requireAuth(WRITE), (req, res) => {
  const periodKey = clean(req.body?.month) || monthKey(todayLocal());
  const { evidence, done } = req.body || {};
  /* seed the step row if this month's checklist hasn't been opened yet */
  const def = CLOSE_STEPS.find(([k]) => k === req.params.key);
  if (!def) return res.status(404).json(fail("Unknown close step"));
  run(`INSERT OR IGNORE INTO close_checklist_steps (period_key, step_key, label, owner, status) VALUES (?,?,?,?,'open')`,
    [periodKey, def[0], def[1], def[2]]);
  const step = Q1("SELECT * FROM close_checklist_steps WHERE period_key=? AND step_key=?", [periodKey, req.params.key]);
  if (!step) return res.status(404).json(fail("Unknown close step"));
  run(`UPDATE close_checklist_steps SET status=?, evidence=?, done_by=?, done_at=? WHERE id=?`,
    [done === false ? "open" : "done", evidence || step.evidence, done === false ? null : req.user.name, done === false ? null : nowLocal(), step.id]);
  auditAcc(req, "CLOSE_STEP", "close_checklist", step.id, { step: step.step_key, month: periodKey, done: done !== false });
  res.json(ok({ id: step.id, status: done === false ? "open" : "done" }));
});
r.post("/api/accounting/v2/close/lock-month", requireAuth(WRITE), (req, res) => {
  const periodKey = clean(req.body?.month) || monthKey(todayLocal());
  /* seed the checklist for this month if absent so an unseeded month can't lock silently */
  for (const [key, label, owner] of CLOSE_STEPS) {
    run(`INSERT OR IGNORE INTO close_checklist_steps (period_key, step_key, label, owner, status) VALUES (?,?,?,?,'open')`, [periodKey, key, label, owner]);
  }
  const steps = Q("SELECT * FROM close_checklist_steps WHERE period_key=?", [periodKey]);
  const openSteps = steps.filter((x) => x.status !== "done");
  if (openSteps.length) return res.status(400).json(fail(`Cannot lock: ${openSteps.length} step(s) still open — ${openSteps.slice(0, 3).map((x) => x.label).join("; ")}${openSteps.length > 3 ? "…" : ""}`));
  const exceptions = (() => { try { return Q1("SELECT COUNT(*) c FROM posting_exceptions WHERE status='open'").c; } catch { return 0; } })();
  if (exceptions > 0) return res.status(400).json(fail("Cannot lock: posting exceptions are still open"));
  /* find or create the accounting period for this month */
  let period = Q1("SELECT * FROM accounting_periods WHERE ? BETWEEN start_date AND end_date", [periodKey + "-01"]);
  if (!period) {
    const start = periodKey + "-01";
    const end = new Date(new Date(start).getFullYear(), new Date(start).getMonth() + 1, 0).toISOString().slice(0, 10);
    run(`INSERT INTO accounting_periods (name, start_date, end_date, status, locked_by, locked_at) VALUES (?,?,?,?,?,?)`,
      [`${start.slice(0, 4)}-${start.slice(5, 7)} month`, start, end, "locked", req.user.name, nowLocal()]);
  } else {
    if (period.status === "locked") return res.status(400).json(fail(`${period.name} is already locked`));
    run("UPDATE accounting_periods SET status='locked', locked_by=?, locked_at=? WHERE id=?", [req.user.name, nowLocal(), period.id]);
  }
  auditAcc(req, "PERIOD_LOCK", "accounting_period", period?.id || periodKey, { month: periodKey });
  res.json(ok({ locked: true, month: periodKey, note: "Back-dated posting into this month is now rejected; reopening needs a reason plus the Principal." }));
});
/* Year-end close: close income/expense heads to corpus, next-year opening
   balances from closing balance-sheet accounts, then lock the FY period. */
r.post("/api/accounting/v2/close/year-end", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const fyStart = "2026-04-01", fyEnd = "2027-03-31";
  const out = { entries: [] };
  /* 1 · close every income and expense head to the Corpus Fund (one journal) */
  const existsClose = Q1("SELECT id FROM vouchers WHERE source_module='Close' AND narration LIKE 'Year-end close FY 2026-27 — income and expenditure heads closed to Corpus%' AND date=?", [fyEnd]);
  if (!existsClose) {
    const corpus = Q1("SELECT * FROM chart_of_accounts WHERE code='3100'");
    const heads = ledgerTotals(fyStart, fyEnd).filter((x) => (x.type === "Income" || x.type === "Expense") && Math.abs(x.net) > 0.01);
    const lines = [];
    for (const h of heads) {
      if (h.type === "Income") lines.push({ account_id: h.id, debit: r2(-h.net), credit: 0, memo: `Close ${h.code} ${h.name}` });
      else lines.push({ account_id: h.id, debit: 0, credit: r2(h.net), memo: `Close ${h.code} ${h.name}` });
    }
    const netToCorpus = r2(heads.filter((h) => h.type === "Income").reduce((s, h) => s - h.net, 0) - heads.filter((h) => h.type === "Expense").reduce((s, h) => s + h.net, 0));
    if (netToCorpus > 0) lines.push({ account_id: corpus.id, debit: 0, credit: netToCorpus, memo: "Surplus for the year transferred to Corpus Fund" });
    else if (netToCorpus < 0) lines.push({ account_id: corpus.id, debit: -netToCorpus, credit: 0, memo: "Deficit for the year met from Corpus Fund" });
    const dr = r2(lines.reduce((s, l) => s + l.debit, 0));
    const cr = r2(lines.reduce((s, l) => s + l.credit, 0));
    if (lines.length < 2 || Math.abs(dr - cr) > 0.01) return res.status(400).json(fail(`Close entries do not balance (Dr ${inr(dr)} vs Cr ${inr(cr)}) — review the year before closing`));
    const no = "YEC-2026-0001";
    const ins = run(`INSERT INTO vouchers (voucher_no, kind, date, amount, status, narration, created_by, created_at, prepared_by, prepared_at, posted_by, posted_at, source_module, campus)
      VALUES (?, 'Journal', ?, ?, 'posted', 'Year-end close FY 2026-27 — income and expenditure heads closed to Corpus', 3, ?, 'Close engine', ?, 'Close engine', ?, 'Close', 'HQ')`,
      [no, fyEnd, dr, nowLocal(), nowLocal(), nowLocal()]);
    const vid = Number(ins.lastInsertRowid);
    for (const l of lines) run(`INSERT INTO voucher_lines (voucher_id, account_id, debit, credit, memo) VALUES (?,?,?,?,?)`, [vid, l.account_id, l.debit, l.credit, l.memo]);
    out.entries.push({ type: "close_income_expenditure_to_corpus", voucher_no: no, surplus: netToCorpus, heads_closed: heads.length });
    out.surplus = netToCorpus;
  } else {
    out.surplus = "already closed";
  }
  /* 2 · next-year opening balances (balance-sheet accounts only, from FY-end closings) */
  const existsOB = Q1("SELECT id FROM vouchers WHERE source_module='Close' AND narration LIKE 'Opening balances FY 2027-28%' AND date='2027-04-01'");
  if (!existsOB) {
    const bal = balanceTotals(fyEnd).filter((x) => ["Asset", "Liability", "Equity"].includes(x.type) && Math.abs(x.net) > 0.01);
    const dr = r2(bal.filter((x) => x.net > 0).reduce((s, x) => s + x.net, 0));
    const cr = r2(bal.filter((x) => x.net < 0).reduce((s, x) => s - x.net, 0));
    if (Math.abs(dr - cr) > 0.01) return res.status(400).json(fail(`Opening balances do not balance (Dr ${inr(dr)} vs Cr ${inr(cr)}) — review the year before closing`));
    const no = "OB-2027-0001";
    const ins = run(`INSERT INTO vouchers (voucher_no, kind, date, amount, status, narration, created_by, created_at, prepared_by, prepared_at, posted_by, posted_at, source_module, campus)
      VALUES (?, 'Journal', '2027-04-01', ?, 'posted', 'Opening balances FY 2027-28 (from closing balances FY 2026-27)', 3, ?, 'Close engine', ?, 'Close engine', ?, 'Close', 'HQ')`,
      [no, dr, nowLocal(), nowLocal(), nowLocal()]);
    const vid = Number(ins.lastInsertRowid);
    for (const x of bal) run(`INSERT INTO voucher_lines (voucher_id, account_id, debit, credit, memo) VALUES (?,?,?,?,?)`,
      [vid, x.id, x.net > 0 ? r2(x.net) : 0, x.net < 0 ? r2(-x.net) : 0, `Opening balance ${x.code} ${x.name}`]);
    out.entries.push({ type: "opening_balances_fy_2027_28", voucher_no: no, amount: dr, accounts: bal.length });
  }
  /* 3 · lock the FY period (reopen needs reason + second approver, already enforced) */
  let fyPeriod = Q1("SELECT * FROM accounting_periods WHERE start_date=? AND end_date=?", [fyStart, fyEnd]);
  if (!fyPeriod) {
    run(`INSERT INTO accounting_periods (name, start_date, end_date, status, locked_by, locked_at) VALUES (?,?,?,?,?,?)`,
      ["FY 2026-27 (year-end close)", fyStart, fyEnd, "locked", req.user.name, nowLocal()]);
  } else if (fyPeriod.status !== "locked") {
    run("UPDATE accounting_periods SET status='locked', locked_by=?, locked_at=? WHERE id=?", [req.user.name, nowLocal(), fyPeriod.id]);
  }
  out.locked_fy = "2026-27";
  auditAcc(req, "YEAR_END_CLOSE", "accounting_period", fyPeriod?.id || "FY-2026-27", { entries: out.entries });
  res.json(ok(out));
});

export default r;
