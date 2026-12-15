"use client";
import { CUR } from "@/lib/school/locale";
// Accounting v2 completion (Volume 2 §7, §7B, §8) — financial statements
// (Income & Expenditure, Receipts & Payments, Balance Sheet, Cash Flow, Fund
// statement) with current-vs-previous columns and board-ready prints; the
// cheque register with its full lifecycle; petty cash imprest with cash counts;
// and the period close checklist with month lock and year-end close.
import * as React from "react";
import {
  Printer, Lock, CheckCircle2, CalendarDays, RefreshCw, ChevronRight, Landmark, Scale, Wallet, FileText, Flag,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { printFromUrl } from "@/lib/school/print";
import { Chip, KpiCard } from "@/components/school/hub";
import {
  Panel, StatusChip, Select, inputCls, useApi, LoadingSkeleton, EmptyState,
} from "@/components/school/shared";
import { Button, Banner, Field, Modal, DataTable, INR, dmy, toastS } from "./kit";

/* ============================ Statements tab (§7) ============================ */
const STMTS = [
  { key: "income-expenditure", label: "Income & Expenditure", icon: <Scale className="h-4 w-4" /> },
  { key: "receipts-payments", label: "Receipts & Payments", icon: <FileText className="h-4 w-4" /> },
  { key: "balance-sheet", label: "Balance Sheet", icon: <Landmark className="h-4 w-4" /> },
  { key: "cash-flow", label: "Cash Flow", icon: <Wallet className="h-4 w-4" /> },
];

export function StatementsTab() {
  const [from, setFrom] = React.useState("2026-04-01");
  const [to, setTo] = React.useState(new Date().toISOString().slice(0, 10));
  const [stmt, setStmt] = React.useState("income-expenditure");
  const { data, loading } = useApi<any>(`/api/accounting/v2/statements?from=${from}&to=${to}`, [from, to]);
  const s = data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#D8E0EF] bg-white p-3">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Period</span>
        <input type="date" className={`${inputCls} w-40`} value={from} onChange={e => setFrom(e.target.value)} aria-label="From date" />
        <span className="text-slate-400">to</span>
        <input type="date" className={`${inputCls} w-40`} value={to} onChange={e => setTo(e.target.value)} aria-label="To date" />
        <div className="ml-auto flex flex-wrap gap-2">
          {STMTS.map(x => (
            <button key={x.key} onClick={() => setStmt(x.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${stmt === x.key ? "border-[#4169C9] bg-[#4169C9] text-white" : "border-[#D8E0EF] bg-white text-slate-600 hover:border-[#4169C9]/50 hover:text-[#4169C9]"}`}>
              {x.icon}{x.label}
            </button>
          ))}
        </div>
        <Button size="sm" icon={Printer} onClick={() => printFromUrl(`/api/accounting/v2/statements/${stmt}/print?from=${from}&to=${to}`, `${STMTS.find(x => x.key === stmt)?.label} — Print`)}>Print / PDF</Button>
      </div>
      {loading && !s ? <LoadingSkeleton rows={6} /> : s && (
        <>
          {stmt === "income-expenditure" && <IncomeExpenditure s={s} />}
          {stmt === "receipts-payments" && <ReceiptsPayments s={s} />}
          {stmt === "balance-sheet" && <BalanceSheet s={s} />}
          {stmt === "cash-flow" && <CashFlow s={s} />}
          <FundStatement s={s} />
        </>
      )}
    </div>
  );
}

function StmtTable({ head, rows, totals, noteCol = true }:
  { head: [string, string, string]; rows: [string, string, any, any][]; totals?: [any, any]; noteCol?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="border-b border-[#D8E0EF] text-left text-[10.5px] uppercase tracking-wide text-slate-400">
            <th className="px-3 py-2">{head[0]}</th>
            {noteCol && <th className="px-3 py-2 text-center">Note</th>}
            <th className="px-3 py-2 text-right">{head[1]}</th>
            <th className="px-3 py-2 text-right">{head[2]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 last:border-0">
              <td className="px-3 py-2 font-medium text-lx-navy">{r[0]}</td>
              {noteCol && <td className="px-3 py-2 text-center text-[11px] text-slate-400">{r[1]}</td>}
              <td className="px-3 py-2 text-right tabular-nums text-lx-ink">{INR(r[2])}</td>
              <td className="px-3 py-2 text-right tabular-nums text-slate-500">{INR(r[3])}</td>
            </tr>
          ))}
          {totals && (
            <tr className="border-t-2 border-lx-navy font-bold">
              <td className="px-3 py-2 text-lx-navy" colSpan={noteCol ? 2 : 1}>{totals[0]}</td>
              <td className="px-3 py-2 text-right tabular-nums text-lx-navy">{INR(totals[1])}</td>
              <td className="px-3 py-2" />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function IncomeExpenditure({ s }: { s: any }) {
  const ie = s.incomeExpenditure;
  return (
    <div className="space-y-4">
      <Panel title="Income and Expenditure Account" subtitle={`For the period ${dmy(s.from)} to ${dmy(s.to)} · Basis: accrual · INR (current vs previous period)`}>
        <h4 className="mb-2 mt-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Expenditure</h4>
        <StmtTable head={["Expenditure", `Current (${CUR()})`, `Previous (${CUR()})`]}
          rows={ie.expenditure.map((x: any) => [x.label, x.note, x.current, x.previous])}
          totals={["Total expenditure", ie.expenditure_total]} />
        <h4 className="mb-2 mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-400">Income</h4>
        <StmtTable head={["Income", `Current (${CUR()})`, `Previous (${CUR()})`]}
          rows={ie.income.map((x: any) => [x.label, x.note, x.current, x.previous])}
          totals={["Total income", ie.income_total]} />
        <div className={`mt-3 flex items-center justify-between rounded-xl px-4 py-3 ${ie.surplus >= 0 ? "bg-emerald-50" : "bg-red-50"}`}>
          <span className="text-[12.5px] font-bold text-lx-navy">Surplus / (deficit) carried to Corpus Fund</span>
          <span className={`text-[18px] font-bold tabular-nums ${ie.surplus >= 0 ? "text-emerald-700" : "text-red-600"}`}>{INR(ie.surplus)}</span>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">Notes and schedules follow; every figure links to the ledger and drills to the voucher. Presentation to be confirmed with the school's chartered accountant for the applicable statutory form.</p>
      </Panel>
    </div>
  );
}

function ReceiptsPayments({ s }: { s: any }) {
  const rp = s.receiptsPayments;
  return (
    <Panel title="Receipts and Payments Account" subtitle={`For the period ${dmy(s.from)} to ${dmy(s.to)} · cash and bank basis · INR`}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Receipts</h4>
          <table className="w-full text-[12.5px]">
            <tbody>
              <tr className="border-b border-slate-100"><td className="py-2 font-semibold text-lx-navy">Opening cash & bank balance</td><td className="py-2 text-right font-bold tabular-nums text-lx-navy">{INR(rp.opening)}</td></tr>
              {rp.receipts_detail.map((r: any) => (
                <tr key={r.code} className="border-b border-slate-100"><td className="py-2 text-lx-ink">{r.label}</td><td className="py-2 text-right tabular-nums">{INR(r.amount)}</td></tr>
              ))}
              <tr className="border-t-2 border-lx-navy font-bold"><td className="py-2 text-lx-navy">Total (with opening)</td><td className="py-2 text-right tabular-nums text-lx-navy">{INR(rp.opening + rp.receipts)}</td></tr>
            </tbody>
          </table>
        </div>
        <div>
          <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Payments</h4>
          <table className="w-full text-[12.5px]">
            <tbody>
              {rp.payments_detail.map((r: any) => (
                <tr key={r.code} className="border-b border-slate-100"><td className="py-2 text-lx-ink">{r.label}</td><td className="py-2 text-right tabular-nums">{INR(r.amount)}</td></tr>
              ))}
              <tr className="border-t border-slate-200 font-bold"><td className="py-2 text-lx-navy">Total payments</td><td className="py-2 text-right tabular-nums text-lx-navy">{INR(rp.payments)}</td></tr>
              <tr className="border-t-2 border-lx-navy font-bold"><td className="py-2 text-lx-navy">Closing cash & bank balance</td><td className="py-2 text-right tabular-nums text-lx-navy">{INR(rp.closing)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-slate-400">Check: opening {INR(rp.opening)} + receipts {INR(rp.receipts)} − payments {INR(rp.payments)} = {INR(rp.check)} (ledger closing {INR(rp.closing)}).</p>
    </Panel>
  );
}

function BalanceSheet({ s }: { s: any }) {
  const bs = s.balanceSheet;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Liabilities and Funds" subtitle={`As at ${dmy(s.to)} · schedules follow`}>
        <StmtTable head={["Liabilities & funds", `Current (${CUR()})`, `Previous (${CUR()})`]}
          rows={[
            ...bs.funds.map((x: any) => [x.label, x.schedule, x.current, x.previous]),
            ["Surplus / (deficit) to date", "6", bs.surplus_to_date, 0],
            ...bs.liabilities.map((x: any) => [x.label, x.schedule, x.current, x.previous]),
          ]}
          totals={["Total liabilities and funds", bs.liabilities_total + bs.funds_total]} />
      </Panel>
      <Panel title="Assets" subtitle="Every line drills to the ledger">
        <StmtTable head={["Assets", `Current (${CUR()})`, `Previous (${CUR()})`]}
          rows={bs.assets.map((x: any) => [x.label, x.schedule, x.current, x.previous])}
          totals={["Total assets", bs.assets_total]} />
      </Panel>
    </div>
  );
}

function CashFlow({ s }: { s: any }) {
  const cf = s.cashFlow;
  const netOp = cf.operating_in - cf.operating_out;
  const netInv = cf.investing_in - cf.investing_out;
  const netFin = cf.financing_in - cf.financing_out;
  return (
    <Panel title="Cash Flow Statement" subtitle={`For the period ${dmy(s.from)} to ${dmy(s.to)} · direct method · INR`}>
      <table className="w-full text-[12.5px]">
        <thead><tr className="border-b border-[#D8E0EF] text-left text-[10.5px] uppercase tracking-wide text-slate-400">
          <th className="px-3 py-2">Activity</th><th className="px-3 py-2 text-right">Inflow ({CUR()})</th><th className="px-3 py-2 text-right">Outflow ({CUR()})</th><th className="px-3 py-2 text-right">Net ({CUR()})</th>
        </tr></thead>
        <tbody>
          {[["Operating activities", cf.operating_in, cf.operating_out, netOp],
          ["Investing activities", cf.investing_in, cf.investing_out, netInv],
          ["Financing activities (funds)", cf.financing_in, cf.financing_out, netFin]].map((r, i) => (
            <tr key={i} className="border-b border-slate-100">
              <td className="px-3 py-2 font-medium text-lx-navy">{r[0]}</td>
              <td className="px-3 py-2 text-right tabular-nums">{INR(r[1])}</td>
              <td className="px-3 py-2 text-right tabular-nums">{INR(r[2])}</td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums text-lx-ink">{INR(r[3])}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-lx-navy font-bold">
            <td className="px-3 py-2 text-lx-navy">Net change in cash & bank</td><td /><td />
            <td className="px-3 py-2 text-right tabular-nums text-lx-navy">{INR(netOp + netInv + netFin)}</td>
          </tr>
          <tr><td className="px-3 py-2 text-slate-500">Opening cash & bank</td><td /><td /><td className="px-3 py-2 text-right tabular-nums">{INR(cf.opening)}</td></tr>
          <tr><td className="px-3 py-2 font-bold text-lx-navy">Closing cash & bank</td><td /><td /><td className="px-3 py-2 text-right font-bold tabular-nums text-lx-navy">{INR(cf.closing)}</td></tr>
        </tbody>
      </table>
    </Panel>
  );
}

function FundStatement({ s }: { s: any }) {
  if (!s.fundStatement?.length) return null;
  return (
    <Panel title="Fund statement" subtitle="Restricted and designated funds: additions, utilisation, closing balances — feeds donor utilisation certificates">
      <DataTable dense rows={s.fundStatement} columns={[
        { key: "name", label: "Fund", render: (r: any) => <span className="font-medium text-lx-navy">{r.name}{r.restricted ? " (restricted)" : ""}</span> },
        { key: "additions", label: "Additions", render: (r: any) => INR(r.additions) },
        { key: "utilisation", label: "Utilisation", render: (r: any) => INR(r.utilisation) },
        { key: "closing", label: "Closing", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.closing)}</b> },
      ]} />
    </Panel>
  );
}

/* ============================ Cheques & petty cash tab (§8) ============================ */
export function ChequesTab() {
  const { data, loading, reload } = useApi<any>("/api/accounting/v2/cheques", []);
  const [issue, setIssue] = React.useState<any>(null);
  const [pvOpen, setPvOpen] = React.useState(false);
  const [countOpen, setCountOpen] = React.useState(false);
  const k = data?.kpis;
  const advance = async (leaf: any, action: string, extra: any = {}) => {
    try {
      await api(`/api/accounting/v2/cheques/${leaf.id}/lifecycle`, { method: "POST", body: JSON.stringify({ action, ...extra }) });
      toastS(`Cheque ${leaf.leaf_no} → ${action}`);
      reload();
    } catch (e: any) { toastS(e.message || "Failed"); }
  };
  const NEXT: Record<string, { label: string; action: string }[]> = {
    in_book: [{ label: "Issue", action: "issue" }],
    issued: [{ label: "Print", action: "print" }, { label: "Hand over", action: "handover" }],
    printed: [{ label: "Hand over", action: "handover" }],
    handed: [{ label: "Present", action: "present" }],
    presented: [{ label: "Clear", action: "clear" }, { label: "Bounce", action: "bounce" }],
    bounced: [{ label: "Stop", action: "stop" }],
    stale_alert: [{ label: "Stop", action: "stop" }],
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Leaves in book" value={k?.in_book ?? "—"} icon={<FileText className="h-5 w-5" />} />
        <KpiCard label="Outstanding" value={k?.outstanding ?? 0} sub={INR(k?.outstanding_value)} tone="orange" icon={<RefreshCw className="h-5 w-5" />} />
        <KpiCard label="Bounced" value={k?.bounced ?? 0} tone={(k?.bounced || 0) > 0 ? "red" : "green"} />
        <KpiCard label="Stale alerts" value={k?.stale ?? 0} tone={(k?.stale || 0) > 0 ? "red" : "green"} sub="Past 3-month validity" />
      </div>
      <Panel title="Cheque register" subtitle="Full lifecycle: in book → issued → printed → handed over → presented → cleared / bounced / stopped"
        actions={<div className="flex gap-2">
          <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl("/api/accounting/v2/cheques/print", "Outstanding Cheques — Print")}>Outstanding list</Button>
          <Button size="sm" icon={FileText} onClick={() => { const leaf = (data?.rows || []).find((x: any) => x.status === "in_book"); if (leaf) setIssue(leaf); else toastS("No leaves left in the book"); }}>Issue cheque</Button>
        </div>}>
        {loading && !data ? <LoadingSkeleton rows={5} /> : (
          <DataTable rows={(data?.rows || []).filter((r: any) => r.status !== "in_book")} columns={[
            { key: "leaf_no", label: "Cheque no", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.leaf_no}</span> },
            { key: "payee", label: "Payee" },
            { key: "amount", label: "Amount", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
            { key: "issue_date", label: "Issued", render: r => dmy(r.issue_date) },
            { key: "cleared_at", label: "Cleared", render: r => r.cleared_at ? dmy(String(r.cleared_at).slice(0, 10)) : "—" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status === "cleared" ? "Cleared" : r.status === "bounced" ? "Failed" : r.status === "stale_alert" ? "Watch" : r.status} /> },
            {
              key: "act", label: "", className: "text-right", render: r => (
                <span className="flex justify-end gap-1.5">
                  {(NEXT[r.status] || []).map(n => (
                    <Button key={n.action} size="sm" variant={n.action === "bounce" || n.action === "stop" ? "ghost" : "outline"}
                      onClick={() => n.action === "issue" ? setIssue(r) : advance(r, n.action)}>{n.label}</Button>
                  ))}
                </span>
              ),
            },
          ]} empty="No issued cheques" />
        )}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Petty cash — imprest" subtitle="Float, payment vouchers and replenishment"
          actions={<div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setPvOpen(true)}>Payment voucher</Button>
            <Button size="sm" variant="ghost" onClick={async () => {
              try { const r = await api("/api/accounting/v2/petty-cash/replenish", { method: "POST", body: JSON.stringify({ float_id: 1 }) }); toastS(`Replenished ${INR(r.replenished)} — float back to ${INR(r.current_balance)}`); reload(); }
              catch (e: any) { toastS(e.message || "Failed"); }
            }}>Replenish to imprest</Button>
          </div>}>
          {(data?.floats || []).map((f: any) => (
            <div key={f.id} className="mb-3 rounded-xl border border-lx-border bg-[#F8FAFE] p-3">
              <div className="flex items-center justify-between">
                <div><b className="text-[13px] text-lx-navy">{f.custodian}</b><div className="text-[11px] text-slate-400">Imprest {INR(f.float_amount)} · replenish at {INR(f.replenish_level)}</div></div>
                <div className="text-right"><div className="text-[10px] font-bold uppercase text-slate-400">Balance</div><div className="text-[18px] font-bold text-lx-navy">{INR(f.current_balance)}</div></div>
              </div>
            </div>
          ))}
          <DataTable dense rows={data?.petty_vouchers || []} columns={[
            { key: "pv_no", label: "PV", render: (r: any) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.pv_no}</span> },
            { key: "spend_date", label: "Date", render: (r: any) => dmy(r.spend_date) },
            { key: "description", label: "Description" },
            { key: "amount", label: "Amount", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
          ]} empty="No vouchers" />
        </Panel>
        <Panel title="Cash counts" subtitle="Periodic count with denominations; variance needs a written reason"
          actions={<Button size="sm" variant="outline" onClick={() => setCountOpen(true)}>Record count</Button>}>
          <DataTable dense rows={data?.cash_counts || []} columns={[
            { key: "count_no", label: "Count", render: (r: any) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.count_no}</span> },
            { key: "count_date", label: "Date", render: (r: any) => dmy(r.count_date) },
            { key: "counted_by", label: "By" },
            { key: "counted_balance", label: "Counted", render: (r: any) => INR(r.counted_balance) },
            { key: "variance", label: "Variance", render: (r: any) => <b className={r.variance === 0 ? "text-emerald-700" : "text-red-600"}>{INR(r.variance)}</b> },
          ]} empty="No counts yet" />
        </Panel>
      </div>
      <IssueChequeModal leaf={issue} onClose={() => setIssue(null)} onDone={reload} />
      <PettyVoucherModal open={pvOpen} onClose={() => setPvOpen(false)} onDone={reload} />
      <CashCountModal open={countOpen} onClose={() => setCountOpen(false)} onDone={reload} />
    </div>
  );
}

function IssueChequeModal({ leaf, onClose, onDone }: { leaf: any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = React.useState({ payee: "", amount: "", issue_date: new Date().toISOString().slice(0, 10) });
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (leaf) setF({ payee: "", amount: "", issue_date: new Date().toISOString().slice(0, 10) }); }, [leaf]);
  const submit = async () => {
    setBusy(true);
    try {
      await api(`/api/accounting/v2/cheques/${leaf.id}/lifecycle`, { method: "POST", body: JSON.stringify({ action: "issue", ...f, amount: Number(f.amount) }) });
      toastS(`Cheque ${leaf.leaf_no} issued to ${f.payee}`);
      onClose(); onDone();
    } catch (e: any) { toastS(e.message || "Failed"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={!!leaf} onClose={onClose} title={`Issue cheque ${leaf?.leaf_no || ""}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Payee" required className="sm:col-span-2"><input className={inputCls} value={f.payee} onChange={e => setF({ ...f, payee: e.target.value })} placeholder="e.g. Bharati AXA General Insurance" /></Field>
        <Field label={`Amount (${CUR()})`} required><input className={inputCls} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} placeholder="e.g. 648000" /></Field>
        <Field label="Issue date" required><input type="date" className={inputCls} value={f.issue_date} onChange={e => setF({ ...f, issue_date: e.target.value })} /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={FileText} loading={busy} disabled={!f.payee || !f.amount} onClick={submit}>Issue</Button>
      </div>
    </Modal>
  );
}

function PettyVoucherModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [f, setF] = React.useState({ spend_date: new Date().toISOString().slice(0, 10), amount: "", description: "", category: "Administration" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/accounting/v2/petty-cash/vouchers", { method: "POST", body: JSON.stringify({ float_id: 1, ...f, amount: Number(f.amount) }) });
      toastS(`Petty cash voucher ${r.pv_no} recorded`);
      onClose(); onDone();
    } catch (e: any) { toastS(e.message || "Failed"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Petty cash payment voucher">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date" required><input type="date" className={inputCls} value={f.spend_date} onChange={e => setF({ ...f, spend_date: e.target.value })} /></Field>
        <Field label={`Amount (${CUR()})`} required><input className={inputCls} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} placeholder="e.g. 640" /></Field>
        <Field label="Description" required className="sm:col-span-2"><input className={inputCls} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} placeholder="e.g. Auto fare — documents to RTO" /></Field>
        <Field label="Category">
          <Select value={f.category} onChange={(v: string) => setF({ ...f, category: v })} options={["Administration", "Transport", "Academics", "Health"].map(c => ({ value: c, label: c }))} />
        </Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={Wallet} loading={busy} disabled={!f.amount || !f.description} onClick={submit}>Record voucher</Button>
      </div>
    </Modal>
  );
}

function CashCountModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [counted, setCounted] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/accounting/v2/petty-cash/count", { method: "POST", body: JSON.stringify({ float_id: 1, counted_balance: Number(counted), variance_reason: reason || undefined }) });
      toastS(`Count recorded — variance ${INR(r.variance)}`);
      onClose(); setCounted(""); setReason("");
      onDone();
    } catch (e: any) { toastS(e.message || "Failed"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Record cash count">
      <div className="grid gap-3">
        <Field label={`Counted balance (${CUR()})`} required><input className={inputCls} value={counted} onChange={e => setCounted(e.target.value)} placeholder="Count the float and enter the total" /></Field>
        <Field label="Variance reason" hint="Required only when the count differs from the system balance"><textarea className={inputCls} rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Auto fare paid in cash, voucher pending" /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={CheckCircle2} loading={busy} disabled={!counted} onClick={submit}>Save count</Button>
      </div>
    </Modal>
  );
}

/* ============================ Close tab (§7B, §10) ============================ */
export function CloseTab() {
  const [month, setMonth] = React.useState(new Date().toISOString().slice(0, 7));
  const { data, loading, reload } = useApi<any>(`/api/accounting/v2/close?month=${month}`, [month]);
  const [busy, setBusy] = React.useState(false);
  const [yearEndOpen, setYearEndOpen] = React.useState(false);
  const toggleStep = async (stepKey: string, done: boolean) => {
    try {
      await api(`/api/accounting/v2/close/steps/${stepKey}`, { method: "POST", body: JSON.stringify({ done, month }) });
      reload();
    } catch (e: any) { toastS(e.message || "Failed"); }
  };
  const lockMonth = async () => {
    if (!window.confirm(`Lock ${month}? Back-dated posting into this month will be rejected; reopening needs a reason plus the Principal.`)) return;
    setBusy(true);
    try { const r = await api("/api/accounting/v2/close/lock-month", { method: "POST", body: JSON.stringify({ month }) }); toastS(r.note || "Month locked"); reload(); }
    catch (e: any) { toastS(e.message || "Lock failed"); }
    finally { setBusy(false); }
  };
  const runYearEnd = async () => {
    setBusy(true);
    try {
      const r = await api("/api/accounting/v2/close/year-end", { method: "POST", body: JSON.stringify({}) });
      toastS(`Year-end close complete — ${r.entries?.length || 0} entr${r.entries?.length === 1 ? "y" : "ies"}; FY ${r.locked_fy} locked`);
      setYearEndOpen(false); reload();
    } catch (e: any) { toastS(e.message || "Year-end failed"); }
    finally { setBusy(false); }
  };
  if (loading && !data) return <LoadingSkeleton rows={6} />;
  const steps = data?.steps || [];
  const doneCount = steps.filter((s: any) => s.status === "done").length;
  const integ = data?.integrity;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#D8E0EF] bg-white p-3">
        <CalendarDays className="h-4 w-4 text-[#3048B8]" />
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Close month</span>
        <input type="month" className={`${inputCls} w-40`} value={month} onChange={e => setMonth(e.target.value)} aria-label="Close month" />
        <div className="ml-auto flex items-center gap-2">
          <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-[11.5px] font-bold text-[#3048B8]">{doneCount}/{steps.length} steps done</span>
          <Button size="sm" variant="outline" icon={Flag} onClick={() => setYearEndOpen(true)}>Year-end close…</Button>
          <Button size="sm" icon={Lock} loading={busy} disabled={!data?.can_lock || data?.period?.status === "locked"} onClick={lockMonth}>
            {data?.period?.status === "locked" ? "Month locked" : "Lock month"}
          </Button>
        </div>
      </div>
      {data?.period?.status === "locked" && <Banner tone="warn" title="Month locked">Back-dated posting is rejected. Reopening needs a reason plus a second approver (Principal) and is shown on the verification certificate.</Banner>}
      <Panel title={`Close checklist — ${month}`} subtitle="Each step has an owner and evidence; the system blocks locking while mandatory steps are open">
        <div className="space-y-2">
          {steps.map((s: any, i: number) => (
            <div key={s.id} className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 ${s.status === "done" ? "border-emerald-200 bg-emerald-50/50" : "border-[#D8E0EF] bg-white"}`}>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[11px] font-bold text-[#3048B8]">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-semibold text-lx-navy">{s.label}</div>
                <div className="text-[11px] text-slate-400">Owner: {s.owner}{s.done_by ? ` · done by ${s.done_by}` : ""}{s.evidence ? ` · evidence: ${s.evidence}` : ""}</div>
              </div>
              <button onClick={() => toggleStep(s.step_key, s.status !== "done")}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11.5px] font-semibold transition-colors ${s.status === "done" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-lx-border bg-white text-slate-500 hover:border-[#4169C9]/50"}`}>
                {s.status === "done" ? "✓ Done" : "Mark done"}
              </button>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Integrity monitor" subtitle="Nightly checks — the same monitors gate the lock">
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            ["Trial balance", integ?.trial_balance?.balanced ? "Balanced" : "OUT OF BALANCE", integ?.trial_balance?.balanced ? "green" : "red", `Dr ${INR(integ?.trial_balance?.dr)} = Cr ${INR(integ?.trial_balance?.cr)}`],
            ["Posting exceptions", integ?.exceptions === 0 ? "Clear" : `${integ.exceptions} open`, integ?.exceptions === 0 ? "green" : "red", "Nothing lost, nothing half-posted"],
            ["Unmatched bank lines", integ?.unmatched_bank_lines === 0 ? "Clear" : `${integ.unmatched_bank_lines} unmatched`, integ?.unmatched_bank_lines === 0 ? "green" : "orange", "Feeds the Bank Reconciliation"],
          ].map(([label, value, tone, sub]) => (
            <div key={label as string} className={`rounded-xl border px-3.5 py-3 ${tone === "green" ? "border-emerald-200 bg-emerald-50/50" : tone === "orange" ? "border-amber-200 bg-amber-50/60" : "border-red-200 bg-red-50/60"}`}>
              <div className="text-[10px] font-bold uppercase text-slate-400">{label}</div>
              <div className={`text-[14px] font-bold ${tone === "green" ? "text-emerald-700" : tone === "orange" ? "text-amber-700" : "text-red-600"}`}>{value}</div>
              <div className="text-[10.5px] text-slate-400">{sub}</div>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Year-end close flow (FY 2026-27)" subtitle="The guided checklist that prevents rushed or incomplete closes">
        <ol className="grid gap-1.5 text-[12.5px] text-lx-ink sm:grid-cols-2">
          {(data?.year_end?.steps || []).map((s: string, i: number) => (
            <li key={i} className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[10.5px] font-bold text-[#3048B8]">{i + 1}</span>{s}</li>
          ))}
        </ol>
      </Panel>
      <Modal open={yearEndOpen} onClose={() => setYearEndOpen(false)} title="Year-end close — FY 2026-27">
        <div className="space-y-3">
          <Banner tone="warn" title="This runs the real close">
            Income and expenditure heads close to the Corpus Fund, opening balances post for FY 2027-28, and FY 2026-27 locks (reopen needs reason + second approver). Statements dated after the close reflect the new year.
          </Banner>
          <p className="text-[12.5px] text-lx-ink">Run this only when the audit is complete and the board has approved the accounts. For the demo, this demonstrates the full V06 flow.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setYearEndOpen(false)}>Not now</Button>
            <Button icon={Lock} loading={busy} onClick={runYearEnd}>Run year-end close</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
