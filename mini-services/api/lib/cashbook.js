// Single source of truth for "money in / money out / cash & bank" figures.
// Everything is read from the posted books (vouchers + voucher_lines) on the
// accounts flagged is_cash / is_bank (plus the petty-cash float, code 1050),
// so the Command Center, Finance Home and Bank & Cash screens always agree.
import { all, get } from "./db.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const LIVE = "v.status IN ('posted','reversed')"; // balances: a reversal posts an offsetting voucher, so both count
// Flows: a cancelled entry and its reversal never happened, so leave both out of money in / out.
const GENUINE = "v.status='posted' AND v.reversal_of IS NULL";

export function cashAccountIds() {
  return all("SELECT id FROM chart_of_accounts WHERE is_cash=1 OR is_bank=1 OR code='1050'").map((x) => x.id);
}
const inList = (ids) => (ids.length ? ids.join(",") : "-1");

export function cashBankBalance(asOf) {
  const ids = cashAccountIds();
  return r2(get(`SELECT COALESCE(SUM(vl.debit - vl.credit),0) s FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id IN (${inList(ids)}) AND ${LIVE} ${asOf ? "AND v.date<=?" : ""}`, asOf ? [asOf] : []).s);
}

const SRC_IN = [
  ["Fee collections", ["bnr_receipts", "Fee Management", "legacy"]],
  ["Donations", ["Donations"]],
  ["Scholarship grants", ["Scholarships"]],
];
const SRC_OUT = [
  ["Salaries & payroll", ["bnr_payroll"]],
  ["Expenses & vendor payments", ["bnr_expenses", "manual", "Recurring schedule", "legacy"]],
  ["Fee refunds", ["bnr_refunds"]],
];
function bucket(rows, defs, other) {
  const out = defs.map(([label]) => ({ label, value: 0 }));
  const rest = { label: other, value: 0 };
  for (const r of rows) {
    const i = defs.findIndex(([, srcs]) => srcs.includes(r.src));
    (i >= 0 ? out[i] : rest).value += r.v;
  }
  return [...out, rest].map((x) => ({ ...x, value: r2(x.value) }));
}

/** Cash-book flows for a period (contra transfers between own accounts excluded). */
export function cashFlows(from, to) {
  const ids = inList(cashAccountIds());
  const rows = all(`SELECT COALESCE(v.source_module,'legacy') src, SUM(vl.debit) dr, SUM(vl.credit) cr
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id IN (${ids}) AND ${GENUINE} AND v.kind != 'Contra' AND v.date BETWEEN ? AND ?
    GROUP BY 1`, [from, to]);
  const moneyIn = r2(rows.reduce((a, r) => a + r.dr, 0));
  const moneyOut = r2(rows.reduce((a, r) => a + r.cr, 0));
  return {
    moneyIn, moneyOut, net: r2(moneyIn - moneyOut),
    mapIn: bucket(rows.map((r) => ({ src: r.src, v: r.dr })), SRC_IN, "Other receipts"),
    mapOut: bucket(rows.map((r) => ({ src: r.src, v: r.cr })), SRC_OUT, "Other payments"),
  };
}

/** Month-by-month inflow / outflow for the last n months (real data, not samples). */
export function monthlyCashflow(n = 6) {
  const ids = inList(cashAccountIds());
  const rows = all(`SELECT strftime('%Y-%m', v.date) m, SUM(vl.debit) inflow, SUM(vl.credit) outflow
    FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    WHERE vl.account_id IN (${ids}) AND ${GENUINE} AND v.kind != 'Contra' AND v.date >= date('now','start of month','-${n - 1} months')
    GROUP BY 1 ORDER BY 1`);
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return rows.map((r) => ({ month: names[Number(r.m.slice(5)) - 1] + " " + r.m.slice(2, 4), key: r.m, inflow: r2(r.inflow), outflow: r2(r.outflow) }));
}

/** Everything the school owes: net credit balance of all liability accounts
 *  (vendors, salaries, GST, student deposits, fees received in advance) —
 *  the same definition the Accounting dashboard and trial balance use. */
export function payablesBalance() {
  return r2(get(`SELECT COALESCE(SUM(vl.credit - vl.debit),0) s FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
    JOIN chart_of_accounts c ON c.id=vl.account_id
    WHERE ${LIVE} AND c.type='Liability'`).s);
}

export function netProfit(from, to) {
  return r2(get(`SELECT COALESCE(SUM(CASE WHEN c.type='Income' THEN vl.credit - vl.debit ELSE -(vl.debit - vl.credit) END),0) s
    FROM voucher_lines vl JOIN chart_of_accounts c ON c.id=vl.account_id JOIN vouchers v ON v.id=vl.voucher_id
    WHERE ${LIVE} AND c.type IN ('Income','Expense') ${from ? "AND v.date BETWEEN ? AND ?" : ""}`, from ? [from, to] : []).s);
}
