// Finance & Accounts — one dashboard per section (Fees, Approvals, Payments, Payroll, Bank & Cash,
// Accounting, Documents, Reports) plus the summary the Finance home's section cards show.
// Every figure is read from the same sources the section's own workspace uses (fee dashboard,
// approvals queue, cash book, posted vouchers), so a card, its dashboard and its workspace agree.
import { Router } from "express";
import { all, get, ok, fail, requireAuth } from "../lib/db.js";
import { cashBankBalance, cashFlows, monthlyCashflow, cashAccountIds } from "../lib/cashbook.js";
import { financeApprovals } from "./finApprovals.js";
import { feeDashboard } from "./feeAccount.js";
import { DOC_TYPES } from "./finDocs.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts"];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const safeAll = (sql, p = []) => { try { return all(sql, p); } catch { return []; } };
const safeGet = (sql, p = []) => { try { return get(sql, p); } catch { return null; } };
const n = (sql, p = []) => safeGet(sql, p)?.c || 0;
const v = (sql, p = []) => r2(safeGet(sql, p)?.v || 0);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fd = (d) => {
  if (!d) return "";
  const s = String(d).slice(0, 10), [y, m, day] = s.split("-");
  return m ? `${Number(day)} ${MONTHS[Number(m) - 1]} ${y}` : s;
};
const ym = (p) => { const [y, m] = String(p || "").split("-"); return m ? `${MONTHS[Number(m) - 1]} ${y}` : String(p || ""); };
// Money inside hint text goes out as a token; the page formats it in the school's own currency.
const M = (x) => `{{m:${r2(x)}}}`;
const nav = (view, params, label) => ({ module: "finance", view, ...(params ? { params } : {}), ...(label ? { label } : {}) });
const pending = ["Submitted", "Pending Approval", "PENDING_APPROVAL"];
const inQ = (xs) => xs.map((x) => `'${x}'`).join(",");

/* ---------------------------------------------------------------- one dashboard per section */
const SECTIONS = {
  fees() {
    const d = feeDashboard();
    const k = d.kpis;
    const lowest = [...(d.grades || [])].filter((g) => g.billed > 0).sort((a, b) => a.rate - b.rate).slice(0, 7);
    return {
      kpis: [
        { label: "Collected this month", value: k.month, money: true, hint: `${k.today_receipts} receipt(s) today`, tone: "good", icon: "in", nav: nav("fee", { tab: "receipts" }, "Receipts") },
        { label: "Collection rate", value: `${k.rate}%`, hint: "Of all fees billed", tone: k.rate >= 90 ? "good" : "warn", icon: "rate" },
        { label: "Outstanding", value: k.outstanding, money: true, hint: `${k.students_due} students with dues`, tone: "warn", icon: "due", nav: nav("fee", { tab: "invoices" }, "Invoices") },
        { label: "Overdue", value: k.overdue_amount, money: true, hint: `${k.overdue_count} invoices past due`, tone: k.overdue_count ? "bad" : "good", icon: "alert", nav: nav("fee", { tab: "risk" }, "Defaulter risk") },
      ],
      chart: { title: "Collections — last 6 months", subtitle: "Counter receipts and online payments", series: (d.trend || []).slice(-6).map((t) => ({ label: ym(t.month), a: t.amount })) },
      panels: [
        (d.upcoming || []).length ? { key: "due", title: "Due in the next 14 days", subtitle: `${d.upcoming_total?.count || 0} invoices · remind families before the date`,
          action: { label: "Send reminders", nav: nav("fee", { tab: "reminders" }, "Reminders") },
          items: d.upcoming.slice(0, 7).map((x) => ({ title: x.student, sub: `${x.grade || ""} · ${x.invoice_no}`, meta: `Due ${fd(x.due_date)}`, amount: x.balance, nav: { module: "finance", view: "collect-student", params: { id: x.student_id }, label: x.student } })),
          empty: "Nothing falls due in the next two weeks." }
        : { key: "due", title: "Largest overdue balances", subtitle: "Nothing falls due in the next 14 days — recover these first",
          action: { label: "Defaulter risk", nav: nav("fee", { tab: "risk" }, "Defaulter risk") },
          items: safeAll(`SELECT st.id, TRIM(st.first_name||' '||COALESCE(st.last_name,'')) student, g.name grade, COUNT(*) n, SUM(i.balance) due, MIN(i.due_date) oldest
              FROM invoices i JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id
              WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date<? GROUP BY st.id ORDER BY due DESC LIMIT 7`, [today()])
            .map((x) => ({ title: x.student, sub: `${x.grade || ""} · ${x.n} invoice${x.n === 1 ? "" : "s"}`, meta: `Since ${fd(x.oldest)}`, amount: r2(x.due), tone: "bad", nav: { module: "finance", view: "collect-student", params: { id: x.id }, label: x.student } })),
          empty: "No overdue balances — every fee is paid on time." },
        { key: "grades", title: "Collection by grade", subtitle: "Lowest collection rate first",
          action: { label: "Fee reports", nav: nav("fee", { tab: "reports" }, "Fee reports") },
          items: lowest.map((g) => ({ title: g.grade, sub: `${g.students} students · ${g.overdue} overdue`, amount: g.outstanding, progress: g.rate, badge: `${g.rate}%`, tone: g.rate >= 90 ? "good" : g.rate >= 75 ? "warn" : "bad" })),
          empty: "No fees billed yet." },
      ],
      ageing: d.ageing,
    };
  },

  approvals() {
    const q = financeApprovals();
    const KIND = { payout: "Payouts", reimbursement: "Staff claims", fee_proposal: "Fee adjustments", concession: "Concessions", fee_refund: "Fee refunds", payroll: "Payroll runs" };
    const amount = r2(q.reduce((a, x) => a + (x.amount || 0), 0));
    const old = q.filter((x) => (x.age_days || 0) > 3);
    const oldest = Math.max(0, ...q.map((x) => x.age_days || 0));
    const byKind = Object.entries(q.reduce((m, x) => { (m[x.kind] ||= { c: 0, a: 0 }); m[x.kind].c++; m[x.kind].a += x.amount || 0; return m; }, {}));
    return {
      kpis: [
        { label: "Waiting for a decision", value: q.length, hint: `Worth ${M(amount)}`, tone: q.length ? "warn" : "good", icon: "inbox", nav: nav("approvals", null, "Approvals") },
        { label: "Value waiting", value: amount, money: true, hint: "Across every request", icon: "money" },
        { label: "Older than 3 days", value: old.length, hint: "Past the usual turnaround", tone: old.length ? "bad" : "good", icon: "clock" },
        { label: "Oldest request", value: `${oldest} day${oldest === 1 ? "" : "s"}`, hint: q.length ? "Decide the oldest first" : "Nothing waiting", tone: oldest > 3 ? "bad" : "good", icon: "alert" },
      ],
      panels: [
        { key: "oldest", title: "Oldest first", subtitle: "Open the inbox to approve or reject",
          action: { label: "Open inbox", nav: nav("approvals", null, "Approvals") },
          items: [...q].sort((a, b) => (b.age_days || 0) - (a.age_days || 0)).slice(0, 8).map((x) => ({ title: x.title, sub: `${x.ref || ""}${x.party ? " · " + x.party : ""}`, meta: `${x.age_days || 0}d waiting`, amount: x.amount, badge: KIND[x.kind] || x.kind, tone: (x.age_days || 0) > 3 ? "bad" : "warn", nav: nav("approvals", null, "Approvals") })),
          empty: "All clear — nothing is waiting for a decision." },
        { key: "kinds", title: "By request type", subtitle: "What the queue is made of",
          items: byKind.map(([k, x]) => ({ title: KIND[k] || k, sub: `${x.c} request${x.c === 1 ? "" : "s"}`, amount: r2(x.a), badge: String(x.c), tone: "info", nav: nav("approvals", null, "Approvals") })),
          empty: "No request types waiting." },
      ],
    };
  },

  payments() {
    const t = today(), mStart = t.slice(0, 8) + "01";
    const flows = cashFlows(mStart, t);
    const wait = safeGet(`SELECT COUNT(*) c, COALESCE(SUM(amount),0) v FROM expense_requests WHERE status IN (${inQ(pending)})`) || {};
    const appr = safeGet("SELECT COUNT(*) c, COALESCE(SUM(amount),0) v FROM expense_requests WHERE status='Approved'") || {};
    const bills = n("SELECT COUNT(*) c FROM expense_requests WHERE status='RECEIPT_AWAITED'");
    const cats = safeAll(`SELECT COALESCE(category,'Other') k, COUNT(*) c, SUM(amount) v FROM expense_requests WHERE status NOT IN ('Rejected','Cancelled') GROUP BY 1 ORDER BY v DESC LIMIT 7`);
    const max = Math.max(1, ...cats.map((x) => x.v));
    return {
      kpis: [
        { label: "Paid out this month", value: flows.moneyOut, money: true, hint: "From the cash book", icon: "out", nav: nav("bnr-expenses", null, "Expenses & Payments") },
        { label: "Waiting for approval", value: wait.c || 0, hint: `${M(wait.v || 0)} requested`, tone: wait.c ? "warn" : "good", icon: "inbox", nav: nav("approvals", null, "Approvals") },
        { label: "Approved, not paid", value: appr.c || 0, hint: `${M(appr.v || 0)} to release`, tone: appr.c ? "warn" : "good", icon: "clock", nav: nav("payout", null, "Payout Desk") },
        { label: "Bills awaited", value: bills, hint: "Advances still to settle", tone: bills ? "bad" : "good", icon: "alert", nav: nav("payout", null, "Payout Desk") },
      ],
      chart: { title: "Money out — last 6 months", subtitle: "Expenses, vendors, salaries and refunds", series: monthlyCashflow(6).map((m) => ({ label: m.month, a: m.outflow })) },
      panels: [
        { key: "recent", title: "Recent payments", subtitle: "Payment vouchers as they were posted",
          action: { label: "All payments", nav: nav("bnr-expenses", null, "Expenses & Payments") },
          items: safeAll("SELECT id, voucher_no, expense_date, party_name, amount, mode, status FROM bnr_expenses ORDER BY expense_date DESC, id DESC LIMIT 7")
            .map((x) => ({ title: x.party_name || "—", sub: `${x.voucher_no} · ${x.mode || ""}`.replace(/ · $/, ""), meta: fd(x.expense_date), amount: x.amount, badge: x.status, tone: x.status === "cancelled" ? "bad" : x.status === "posted" ? "good" : "info" })),
          empty: "No payments posted yet." },
        { key: "cats", title: "Spend by category", subtitle: "Payout requests this year",
          action: { label: "Payout Desk", nav: nav("payout", null, "Payout Desk") },
          items: cats.map((x) => ({ title: x.k, sub: `${x.c} request${x.c === 1 ? "" : "s"}`, amount: r2(x.v), progress: Math.round((x.v / max) * 100), tone: "info" })),
          empty: "No payout requests yet." },
      ],
    };
  },

  payroll() {
    const runs = safeAll("SELECT id, period, status, gross, deductions, net, employees, run_at FROM payroll_runs ORDER BY period DESC LIMIT 6");
    const last = runs[0];
    const loans = safeGet("SELECT COUNT(*) c, COALESCE(SUM(outstanding),0) v FROM staff_loans WHERE status='Active'") || {};
    const pendingRuns = runs.filter((x) => !["Bank Released", "Locked"].includes(x.status)).length;
    const dept = last ? safeAll(`SELECT COALESCE(dp.name,'Unassigned') k, COUNT(*) c, SUM(ps.net) v FROM payslips ps
        LEFT JOIN employee_profiles ep ON ep.user_id=ps.employee_id LEFT JOIN departments dp ON dp.id=ep.department_id
        WHERE ps.run_id=? GROUP BY 1 ORDER BY v DESC LIMIT 7`, [last.id]) : [];
    const max = Math.max(1, ...dept.map((x) => x.v));
    return {
      kpis: [
        { label: "Latest net pay", value: last?.net || 0, money: true, hint: last ? `${ym(last.period)} · ${last.status}` : "No run yet", icon: "money", nav: nav("payroll", null, "Payroll") },
        { label: "Employees paid", value: last?.employees || 0, hint: last ? `Gross ${M(last.gross)}` : "—", icon: "people" },
        { label: "Runs in progress", value: pendingRuns, hint: pendingRuns ? "Draft or awaiting approval" : "Every run is released", tone: pendingRuns ? "warn" : "good", icon: "clock" },
        { label: "Staff loans", value: loans.v || 0, money: true, hint: `${loans.c || 0} active loan(s) recovering`, icon: "due" },
      ],
      chart: { title: "Net pay — recent runs", subtitle: "What reached staff bank accounts", series: [...runs].reverse().map((x) => ({ label: ym(x.period), a: x.net })) },
      panels: [
        { key: "runs", title: "Payroll runs", subtitle: "Draft → approval → bank release",
          action: { label: "Open payroll", nav: nav("payroll", null, "Payroll") },
          items: runs.map((x) => ({ title: ym(x.period), sub: `${x.employees} employees · deductions ${M(x.deductions)}`, amount: x.net, badge: x.status, tone: x.status === "Bank Released" ? "good" : x.status === "Locked" ? "info" : "warn", nav: nav("payroll", null, "Payroll") })),
          empty: "No payroll runs yet." },
        { key: "dept", title: "Cost by department", subtitle: last ? `Net pay · ${ym(last.period)}` : "Net pay of the latest run",
          items: dept.map((x) => ({ title: x.k, sub: `${x.c} staff`, amount: r2(x.v), progress: Math.round((x.v / max) * 100), tone: "info" })),
          empty: "No payslips in the latest run." },
      ],
    };
  },

  bank() {
    const t = today();
    const ids = cashAccountIds();
    const accts = safeAll(`SELECT ba.id, ba.bank_name, ba.account_no_masked, c.id acc, c.name, c.is_cash,
        (SELECT COALESCE(SUM(vl.debit-vl.credit),0) FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id WHERE vl.account_id=c.id AND v.status IN ('posted','reversed')) bal
      FROM bank_accounts ba JOIN chart_of_accounts c ON c.id=ba.account_id WHERE COALESCE(ba.active,1)=1 ORDER BY c.is_cash DESC, bal DESC`);
    const cash = r2(accts.filter((a) => a.is_cash || /cash/i.test(a.bank_name)).reduce((s, a) => s + a.bal, 0));
    const total = cashBankBalance();
    const unrec = n("SELECT COUNT(*) c FROM bnr_statement_lines WHERE match_status='unmatched'");
    const day = safeGet("SELECT status, closed_by FROM bnr_day_closes WHERE close_date=? ORDER BY id DESC LIMIT 1", [t]);
    const lastClose = safeGet("SELECT close_date, status FROM bnr_day_closes WHERE closed_at IS NOT NULL ORDER BY close_date DESC LIMIT 1");
    const moves = ids.length ? safeAll(`SELECT v.id, v.voucher_no, v.kind, v.date, v.narration, SUM(vl.debit) dr, SUM(vl.credit) cr
        FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id WHERE vl.account_id IN (${ids.join(",")}) AND v.status='posted'
        GROUP BY v.id ORDER BY v.date DESC, v.id DESC LIMIT 7`) : [];
    const max = Math.max(1, ...accts.map((a) => Math.abs(a.bal)));
    return {
      kpis: [
        { label: "Cash + bank", value: total, money: true, hint: "Every account, from posted entries", icon: "bank" },
        { label: "Cash in hand", value: cash, money: true, hint: "Counter and petty cash", icon: "money" },
        { label: "Unreconciled lines", value: unrec, hint: unrec ? "Bank lines not yet matched" : "Statement fully matched", tone: unrec ? "warn" : "good", icon: "alert", nav: nav("accounting", null, "Accounting") },
        { label: "Today's day sheet", value: day?.status === "closed" ? "Closed" : "Open", hint: day?.status === "closed" ? `Closed by ${day.closed_by || "—"}` : (lastClose ? `Last closed ${fd(lastClose.close_date)}${lastClose.status === "reopened" ? " · reopened" : ""}` : "Not closed yet"), tone: day?.status === "closed" ? "good" : "warn", icon: "lock", nav: nav("bnr-bank", null, "Bank & Cash") },
      ],
      chart: { title: "Money in and out — last 6 months", subtitle: "Transfers between own accounts left out", series: monthlyCashflow(6).map((m) => ({ label: m.month, a: m.inflow, b: m.outflow })), legend: ["Money in", "Money out"] },
      panels: [
        { key: "accounts", title: "Accounts", subtitle: "Balances from posted vouchers",
          action: { label: "Open ledgers", nav: nav("bnr-bank", null, "Bank & Cash") },
          items: accts.map((a) => ({ title: a.bank_name, sub: `${a.name}${a.account_no_masked && a.account_no_masked !== "—" ? " · " + a.account_no_masked : ""}`, amount: r2(a.bal), progress: Math.round((Math.abs(a.bal) / max) * 100), tone: "info", nav: nav("bnr-bank", null, "Bank & Cash") })),
          empty: "No bank or cash accounts set up." },
        { key: "moves", title: "Latest movements", subtitle: "Receipts, payments and transfers",
          action: { label: "Day sheet", nav: nav("bnr-bank", null, "Bank & Cash") },
          items: moves.map((m) => ({ title: (m.narration || m.kind || "").slice(0, 60) || m.kind, sub: `${m.voucher_no} · ${m.kind}`, meta: fd(m.date), amount: r2(m.dr - m.cr), signed: true })),
          empty: "No movements yet." },
      ],
    };
  },

  accounting() {
    const t = today(), mStart = t.slice(0, 8) + "01";
    const month = safeGet("SELECT COUNT(*) c, COALESCE(SUM(amount),0) v FROM vouchers WHERE status='posted' AND date>=?", [mStart]) || {};
    const year = safeGet("SELECT COUNT(*) c FROM vouchers WHERE status='posted'") || {};
    const tb = safeGet("SELECT COALESCE(SUM(vl.debit),0) d, COALESCE(SUM(vl.credit),0) c FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id WHERE v.status IN ('posted','reversed')") || { d: 0, c: 0 };
    const diff = r2(tb.d - tb.c);
    const per = safeGet("SELECT name, status FROM accounting_periods WHERE ? BETWEEN start_date AND end_date", [t]);
    const openPeriods = n("SELECT COUNT(*) c FROM accounting_periods WHERE status='open' AND end_date<?", [t]);
    const exceptions = n("SELECT COUNT(*) c FROM posting_exceptions WHERE COALESCE(status,'open')='open'");
    const kinds = safeAll("SELECT kind k, COUNT(*) c, SUM(amount) v FROM vouchers WHERE status='posted' GROUP BY kind ORDER BY v DESC");
    const max = Math.max(1, ...kinds.map((x) => x.v));
    return {
      kpis: [
        { label: "Vouchers this month", value: month.c || 0, hint: `${M(month.v || 0)} posted`, icon: "book" },
        { label: "Trial balance", value: Math.abs(diff) < 0.01 ? "Balanced" : `Off by ${M(Math.abs(diff))}`, hint: `Debits ${M(tb.d)} = credits`, tone: Math.abs(diff) < 0.01 ? "good" : "bad", icon: "rate" },
        { label: "Posting exceptions", value: exceptions, hint: exceptions ? "Entries that could not post" : "Every entry posted", tone: exceptions ? "bad" : "good", icon: "alert" },
        { label: "Current period", value: per?.name || "—", hint: openPeriods ? `${openPeriods} earlier period(s) still open` : "Earlier periods closed", tone: openPeriods ? "warn" : "good", icon: "lock" },
      ],
      panels: [
        { key: "recent", title: "Recent vouchers", subtitle: `${year.c || 0} posted in total`,
          action: { label: "Open books", nav: nav("accounting", null, "Accounting") },
          items: safeAll("SELECT id, voucher_no, kind, date, amount, status, narration FROM vouchers ORDER BY date DESC, id DESC LIMIT 7")
            .map((x) => ({ title: (x.narration || x.kind || "").slice(0, 60) || x.kind, sub: `${x.voucher_no} · ${x.kind}`, meta: fd(x.date), amount: x.amount, badge: x.status, tone: x.status === "posted" ? "good" : x.status === "reversed" ? "bad" : "info" })),
          empty: "No vouchers yet." },
        { key: "kinds", title: "Vouchers by type", subtitle: "Posted value by voucher type",
          items: kinds.map((x) => ({ title: x.k, sub: `${x.c} voucher${x.c === 1 ? "" : "s"}`, amount: r2(x.v), progress: Math.round((x.v / max) * 100), tone: "info" })),
          empty: "No posted vouchers." },
      ],
    };
  },

  documents() {
    const t = today(), mStart = t.slice(0, 8) + "01";
    const counts = DOC_TYPES.map((d) => ({ ...d, c: n(`SELECT COUNT(*) c FROM (${d.sql})`), m: n(`SELECT COUNT(*) c FROM (${d.sql}) WHERE date>=?`, [mStart]) }));
    const total = counts.reduce((a, x) => a + x.c, 0), month = counts.reduce((a, x) => a + x.m, 0);
    const c = (k) => counts.find((x) => x.key === k)?.c || 0;
    const union = DOC_TYPES.filter((x) => !["fee_invoice", "payslip", "voucher", "fee_payment"].includes(x.key)).map((x) => `SELECT * FROM (${x.sql})`).join(" UNION ALL ");
    const label = Object.fromEntries(DOC_TYPES.map((x) => [x.key, x.label]));
    return {
      kpis: [
        { label: "Documents on file", value: total, hint: "Every receipt, bill, voucher and payslip", icon: "doc" },
        { label: "Issued this month", value: month, hint: "New documents since the 1st", icon: "in" },
        { label: "Fee receipts", value: c("fee_receipt") + c("fee_payment"), hint: "Counter and online", icon: "money", nav: nav("documents", { type: "fee_receipt" }, "Document Centre") },
        { label: "Payslips", value: c("payslip"), hint: "Across every payroll run", icon: "people", nav: nav("documents", { type: "payslip" }, "Document Centre") },
      ],
      panels: [
        { key: "latest", title: "Latest documents", subtitle: "Receipts, vouchers and advices as they are issued",
          action: { label: "All documents", nav: nav("documents", null, "Document Centre") },
          items: safeAll(`SELECT * FROM (${union}) ORDER BY date DESC, id DESC LIMIT 7`).map((x) => ({ title: x.no, sub: `${label[x.type] || x.type} · ${x.party || "—"}`, meta: fd(x.date), amount: x.amount, badge: x.status, tone: /cancel|reject/i.test(x.status || "") ? "bad" : "good", nav: nav("documents", { type: x.type }, "Document Centre") })),
          empty: "No documents yet." },
        { key: "types", title: "By document type", subtitle: "Open a type to preview, print or download",
          items: counts.filter((x) => x.c > 0).sort((a, b) => b.c - a.c).map((x) => ({ title: x.label, sub: x.group, badge: x.c.toLocaleString("en-IN"), tone: "info", nav: nav("documents", { type: x.key }, "Document Centre") })),
          empty: "No documents yet." },
      ],
    };
  },

  reports() {
    const t = today(), mStart = t.slice(0, 8) + "01";
    const month = n("SELECT COUNT(*) c FROM report_runs WHERE generated_at>=?", [mStart]);
    const total = n("SELECT COUNT(*) c FROM report_runs");
    const pack = safeGet("SELECT generated_at FROM report_runs WHERE report_key='board_pack' ORDER BY generated_at DESC LIMIT 1");
    const audit = n("SELECT COUNT(*) c FROM audit_events");
    const fy = t.slice(5, 7) >= "04" ? `${t.slice(0, 4)}-04-01` : `${Number(t.slice(0, 4)) - 1}-04-01`;
    const yr = cashFlows(fy, t);
    const nice = (k) => String(k || "").replace(/^bnr_/, "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
    return {
      kpis: [
        { label: "Surplus this year", value: yr.net, money: true, hint: `In ${M(yr.moneyIn)} · out ${M(yr.moneyOut)}`, tone: yr.net >= 0 ? "good" : "bad", icon: "rate", nav: nav("command-center", null, "Money Command Center") },
        { label: "Reports this month", value: month, hint: `${total.toLocaleString("en-IN")} generated in all`, icon: "doc", nav: nav("reports", null, "Report Centre") },
        { label: "Last Board Pack", value: pack ? fd(pack.generated_at) : "Not yet", hint: "Audit-ready pack for the board", tone: pack ? "good" : "warn", icon: "book", nav: nav("reports", null, "Report Centre") },
        { label: "Audit events", value: audit, hint: "Tamper-evident finance log", icon: "lock", nav: nav("audit", null, "Audit Trail") },
      ],
      chart: { title: "Money in and out — last 6 months", subtitle: "From the posted books", series: monthlyCashflow(6).map((m) => ({ label: m.month, a: m.inflow, b: m.outflow })), legend: ["Money in", "Money out"] },
      panels: [
        { key: "recent", title: "Recently generated", subtitle: "Every report keeps a fingerprint for proof",
          action: { label: "Report Centre", nav: nav("reports", null, "Report Centre") },
          items: safeAll("SELECT id, report_key, title, period, format, actor, generated_at FROM report_runs ORDER BY generated_at DESC, id DESC LIMIT 7")
            .map((x) => ({ title: x.title || nice(x.report_key), sub: `${x.period || ""}${x.actor ? " · " + x.actor : ""}`.replace(/^ · /, ""), meta: fd(x.generated_at), badge: String(x.format || "").toUpperCase(), tone: "info", nav: nav("reports", null, "Report Centre") })),
          empty: "No reports generated yet." },
        { key: "popular", title: "Most used reports", subtitle: "How often each report is run",
          items: safeAll("SELECT report_key k, COUNT(*) c, MAX(generated_at) g FROM report_runs GROUP BY 1 ORDER BY c DESC LIMIT 7")
            .map((x) => ({ title: nice(x.k), sub: `Last run ${fd(x.g)}`, badge: `${x.c}×`, tone: "info", nav: nav("reports", null, "Report Centre") })),
          empty: "No reports generated yet." },
      ],
    };
  },
};

/* ---------------------------------------------------------------- the Finance home's section cards */
function cards() {
  const t = today(), mStart = t.slice(0, 8) + "01";
  const m = cashFlows(mStart, t);
  const q = financeApprovals();
  const feeMonth = feeDashboard().kpis.month;
  const fee = safeGet("SELECT COALESCE(SUM(balance),0) v, SUM(CASE WHEN balance>0.009 AND due_date<? THEN 1 ELSE 0 END) c FROM invoices WHERE status<>'Cancelled'", [t]) || {};
  const run = safeGet("SELECT period, status, net FROM payroll_runs ORDER BY period DESC LIMIT 1");
  const unrec = n("SELECT COUNT(*) c FROM bnr_statement_lines WHERE match_status='unmatched'");
  const vMonth = n("SELECT COUNT(*) c FROM vouchers WHERE status='posted' AND date>=?", [mStart]);
  const docs = DOC_TYPES.reduce((a, d) => a + n(`SELECT COUNT(*) c FROM (${d.sql})`), 0);
  const reps = n("SELECT COUNT(*) c FROM report_runs WHERE generated_at>=?", [mStart]);
  const waitPay = n(`SELECT COUNT(*) c FROM expense_requests WHERE status IN (${inQ(pending)})`);
  const day = safeGet("SELECT status FROM bnr_day_closes WHERE close_date=? ORDER BY id DESC LIMIT 1", [t]);
  return {
    kpis: { cash_bank: cashBankBalance(), month_in: m.moneyIn, month_out: m.moneyOut, approvals: q.length, overdue_amount: v("SELECT COALESCE(SUM(balance),0) v FROM invoices WHERE status<>'Cancelled' AND balance>0.009 AND due_date<?", [t]), overdue_count: fee.c || 0 },
    cards: {
      fees: { value: feeMonth, money: true, label: "Collected this month", flag: fee.c ? `${fee.c} overdue` : null, tone: fee.c ? "bad" : "good" },
      approvals: { value: q.length, label: "Requests waiting", flag: q.filter((x) => (x.age_days || 0) > 3).length ? `${q.filter((x) => (x.age_days || 0) > 3).length} over 3 days` : null, tone: q.length ? "warn" : "good" },
      payments: { value: m.moneyOut, money: true, label: "Paid out this month", flag: waitPay ? `${waitPay} to approve` : null, tone: waitPay ? "warn" : "good" },
      payroll: { value: run?.net || 0, money: true, label: run ? `Net pay · ${ym(run.period)}` : "No run yet", flag: run && !["Bank Released", "Locked"].includes(run.status) ? run.status : null, tone: "warn" },
      bank: { value: cashBankBalance(), money: true, label: "Cash + bank balance", flag: day?.status === "closed" ? null : "Day open", tone: "info" },
      accounting: { value: vMonth, label: "Vouchers this month", flag: unrec ? `${unrec} to reconcile` : null, tone: "warn" },
      documents: { value: docs, label: "Documents on file", flag: null },
      reports: { value: reps, label: "Reports this month", flag: null },
    },
    attention: [
      q.length && { text: `${q.length} request${q.length === 1 ? "" : "s"} waiting for approval`, tone: "warn", nav: nav("approvals", null, "Approvals") },
      fee.c && { text: `${fee.c.toLocaleString("en-IN")} fee invoices are overdue`, tone: "bad", nav: nav("fee", { tab: "risk" }, "Defaulter risk") },
      day?.status !== "closed" && { text: "Today's day sheet is still open", tone: "info", nav: nav("bnr-bank", null, "Bank & Cash") },
      unrec && { text: `${unrec} bank line${unrec === 1 ? "" : "s"} to reconcile`, tone: "warn", nav: nav("accounting", null, "Accounting") },
      n("SELECT COUNT(*) c FROM expense_requests WHERE status='RECEIPT_AWAITED'") && { text: "Advance bills are still awaited", tone: "warn", nav: nav("payout", null, "Payout Desk") },
    ].filter(Boolean),
    cashflow: monthlyCashflow(6),
  };
}

r.get("/api/finance/sections", requireAuth(FIN), (req, res) => {
  try { res.json(ok(cards())); } catch (e) { res.status(500).json(fail("Could not read the finance summary: " + e.message)); }
});

r.get("/api/finance/section/:key", requireAuth(FIN), (req, res) => {
  const fn = SECTIONS[req.params.key];
  if (!fn) return res.status(404).json(fail("Unknown finance section", 404));
  try { res.json(ok({ key: req.params.key, ...fn() })); } catch (e) { res.status(500).json(fail("Could not build this dashboard: " + e.message)); }
});

export default r;
