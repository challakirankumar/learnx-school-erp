"use client";
// Finance Home — the bursar's start page: today's position, one-click daily jobs,
// every finance tool grouped by the job it does, and the latest documents with preview.
import * as React from "react";
import {
  Wallet, Landmark, ArrowDownCircle, ArrowUpCircle, CheckCircle2, AlertTriangle, FileText, Receipt, ArrowLeftRight,
  Lock, Users, BookOpenCheck, PiggyBank, CreditCard, Sparkles, BarChart3, ShieldCheck, Package, PieChart, HeartHandshake,
  PartyPopper, Gauge, Plus, Search, ChevronRight, Eye, HandCoins, ClipboardList,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { INR } from "@/lib/school/api";
import { CUR } from "@/lib/school/locale";
import { cn } from "@/lib/utils";
import { useFlagOn } from "@/components/school/suite/hub";
import { moneyShort } from "@/lib/school/locale";
import { Hero, Panel, KpiCard, Button, StatusChip, ErrorState, LoadingSkeleton, useApi } from "../shared";
import { FinDocViewer } from "./doc-centre";

type Tool = { title: string; desc: string; icon: any; view: string; params?: Record<string, any>; crumb?: string; flag?: string; badge?: string };
const GROUPS: { key: string; title: string; hint: string; icon: any; tone: string; tools: Tool[] }[] = [
  {
    key: "collect", title: "Collect money", hint: "Bill, collect, recover and approve fees", icon: ArrowDownCircle, tone: "text-emerald-700 bg-emerald-50",
    tools: [
      { title: "Fee Management", desc: "Counter desk, invoices, receipts, reminders, concessions & refunds", icon: HandCoins, view: "fee" },
      { title: "Online Payments", desc: "Payment links, gateway transactions & reconciliation", icon: CreditCard, view: "gateway", crumb: "Online Payments" },
      { title: "Scholarships & Grants", desc: "Programs, eligibility, approvals & award letters", icon: Sparkles, view: "scholarships" },
      { title: "Donations & Alumni", desc: "Donors, campaigns, restricted funds & donation receipts", icon: HeartHandshake, view: "donations", crumb: "Donations & Alumni", flag: "donations" },
    ],
  },
  {
    key: "spend", title: "Spend money", hint: "Request, approve and pay — every payment posts to the books", icon: ArrowUpCircle, tone: "text-amber-700 bg-amber-50",
    tools: [
      { title: "Payout Desk", desc: `Staff & vendor payouts with approvals (auto-approve ≤ ${CUR()}5,000) and payout advices`, icon: Wallet, view: "payout" },
      { title: "Expenses & Payments", desc: "Payment vouchers for bills and vendors, with revision & cancel trails", icon: Receipt, view: "bnr-expenses", crumb: "Expenses & Payments" },
      { title: "Procurement & Purchase", desc: "Indents, purchase orders, GRNs, vendor bills & three-way match", icon: Package, view: "procurement", crumb: "Procurement & Purchase", flag: "store" },
      { title: "Payroll & Payslips", desc: "Monthly runs, approvals, bank advice & payslips", icon: Users, view: "payroll" },
    ],
  },
  {
    key: "books", title: "Books & bank", hint: "Balances, ledgers, vouchers and documents", icon: BookOpenCheck, tone: "text-cyan-700 bg-cyan-50",
    tools: [
      { title: "Bank & Cash", desc: "Balances, running ledgers, fund transfers & day sheet close & lock", icon: Landmark, view: "bnr-bank", crumb: "Bank & Cash" },
      { title: "Accounting Management", desc: "Vouchers, ledgers, trial balance, bank reconciliation & statements", icon: BookOpenCheck, view: "accounting" },
      { title: "Document Centre", desc: "Every receipt, bill, invoice, voucher & payslip — preview, print, download", icon: FileText, view: "documents", crumb: "Document Centre", badge: "NEW" },
      { title: "Approvals", desc: "Payouts, claims, fee adjustments, refunds & payroll waiting for a decision", icon: CheckCircle2, view: "approvals", crumb: "Approvals", badge: "NEW" },
      { title: "Audit Trail", desc: "Tamper-evident log of every finance action", icon: ShieldCheck, view: "audit", crumb: "Audit Trail" },
    ],
  },
  {
    key: "plan", title: "Plan & report", hint: "Budgets, forecasts and board-ready reports", icon: BarChart3, tone: "text-violet-700 bg-violet-50",
    tools: [
      { title: "Money Command Center", desc: "Money in / out, Money Map, decisions, forecast & audit readiness", icon: Gauge, view: "command-center" },
      { title: "Report Centre", desc: "Day to FY reports in PDF · Excel · CSV, and the Board Audit Pack", icon: ClipboardList, view: "reports" },
      { title: "Budgets, Vendors & Funds", desc: "Department budgets vs actual, P&L, cash flow, vendors & POs, designated funds", icon: PiggyBank, view: "planning", crumb: "Budgets, Vendors & Funds" },
      { title: "Budget & Board Studio", desc: "Budget cycles, proposals vs actuals, what-if & Board Packs", icon: PieChart, view: "budget", crumb: "Budget & Board Studio", flag: "budget" },
      { title: "Event & Project Accounts", desc: "Event budgets, participant fees, expenses & event P&L", icon: PartyPopper, view: "events", crumb: "Event & Project Accounts", flag: "events" },
    ],
  },
];

const SHORT_LABEL: Record<string, string> = {
  fee_receipt: "Fee receipt", donation_receipt: "Donation receipt", refund: "Refund", expense_voucher: "Payment voucher",
  payout_advice: "Payout advice", purchase_order: "Purchase order", day_sheet: "Day sheet", voucher: "Voucher", payslip: "Payslip",
};

export function FinanceHome({ children }: { children?: React.ReactNode }) {
  const n = useApp((s) => s.navigate);
  const on = useFlagOn();
  const home = useApi<any>("/api/finance/home");
  const [q, setQ] = React.useState("");
  const [doc, setDoc] = React.useState<number | null>(null);
  const d = home.data;
  const k = d?.kpis;
  const go = (t: Tool) => n("finance", t.view, t.params, t.crumb);
  const needle = q.trim().toLowerCase();
  const groups = GROUPS.map((g) => ({ ...g, tools: g.tools.filter((t) => (!t.flag || on(t.flag)) && (!needle || `${t.title} ${t.desc} ${g.title}`.toLowerCase().includes(needle))) })).filter((g) => g.tools.length);

  const quick: { label: string; icon: any; onClick: () => void; primary?: boolean }[] = [
    { label: "Collect fee", icon: HandCoins, primary: true, onClick: () => n("finance", "fee", { tab: "collect" }) },
    { label: "New payment", icon: Plus, onClick: () => n("finance", "bnr-expenses", undefined, "Expenses & Payments") },
    { label: "Payout request", icon: Wallet, onClick: () => n("finance", "payout") },
    { label: "Fund transfer", icon: ArrowLeftRight, onClick: () => n("finance", "bnr-bank", undefined, "Bank & Cash") },
    { label: "Close the day", icon: Lock, onClick: () => n("finance", "bnr-bank", undefined, "Bank & Cash") },
    { label: "Generate invoices", icon: FileText, onClick: () => n("finance", "fee", { tab: "generate" }) },
    { label: "Run payroll", icon: Users, onClick: () => n("finance", "payroll") },
    { label: "Approvals", icon: CheckCircle2, onClick: () => n("finance", "approvals", undefined, "Approvals") },
  ];
  const flowMax = Math.max(1, ...(d?.cashflow || []).flatMap((m: any) => [m.inflow, m.outflow]));

  return (
    <div className="space-y-4">
      <Hero title="Finance & Accounts" icon={Landmark}
        subtitle="Fees, payments, payroll, bank & books — today's position, daily jobs and every finance tool in one place"
        action={<div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={FileText} onClick={() => n("finance", "documents", undefined, "Document Centre")}>Document Centre</Button>
          <Button size="sm" variant="primary" icon={HandCoins} onClick={() => n("finance", "fee", { tab: "collect" })}>Collect fee</Button>
        </div>} />

      {/* today's position */}
      {home.error && !d ? <ErrorState message={home.error} onRetry={home.reload} /> : !d ? <LoadingSkeleton rows={2} /> : (
        <div className="grid grid-cols-2 items-stretch gap-3 lg:grid-cols-5">
          <button className="h-full text-left" onClick={() => n("finance", "bnr-bank", undefined, "Bank & Cash")}>
            <KpiCard label="Cash + bank" value={INR(k.cash_bank)} icon={Landmark} context="All cash, petty & bank accounts" />
          </button>
          <KpiCard label="Collected today" value={INR(k.today_in)} icon={ArrowDownCircle} tone="text-emerald-700 bg-emerald-50"
            context={`${k.receipts_today} receipt(s) · this month ${INR(k.month_in)}`} />
          <KpiCard label="Paid out today" value={INR(k.today_out)} icon={ArrowUpCircle} tone="text-amber-700 bg-amber-50"
            context={`This month ${INR(k.month_out)}`} />
          <button className="h-full text-left" onClick={() => n("finance", "approvals", undefined, "Approvals")}>
            <KpiCard label="Waiting for approval" value={k.approvals_total} icon={CheckCircle2} tone={k.approvals_total ? "text-red-700 bg-red-50" : undefined}
              context={[k.approvals.payouts && `${k.approvals.payouts} payout/claim`, k.approvals.fees && `${k.approvals.fees} fee`, k.approvals.payroll && `${k.approvals.payroll} payroll`].filter(Boolean).join(" · ") || "Nothing pending"} />
          </button>
          <button className="h-full text-left" onClick={() => n("finance", "fee", { tab: "risk" })}>
            <KpiCard label="Overdue fees" value={INR(k.overdue_amount)} icon={AlertTriangle} tone="text-red-700 bg-red-50" context={`${k.overdue_count.toLocaleString("en-IN")} overdue invoice(s)`} />
          </button>
        </div>
      )}

      {/* daily jobs */}
      <Panel title="Daily jobs" subtitle={d ? (d.day.status === "closed"
        ? `Today's day sheet is closed & locked by ${d.day.closed_by}.`
        : `Today's day sheet is open — close & lock it after the last collection${d.day.last_closed ? ` (last closed ${d.day.last_closed})` : ""}.`) : undefined}>
        <div className="grid grid-cols-2 gap-2 px-4 pb-4 sm:grid-cols-4 xl:grid-cols-8">
          {quick.map((x) => (
            <button key={x.label} onClick={x.onClick}
              className={cn("flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center text-[12.5px] font-semibold transition-colors",
                x.primary ? "border-lx-primary bg-lx-primary text-white hover:bg-[#2940a5]" : "border-lx-border bg-white text-lx-navy hover:border-[#B9C8EA] hover:bg-lx-soft")}>
              <x.icon className="h-5 w-5" />{x.label}
            </button>
          ))}
        </div>
      </Panel>

      {/* tools grouped by job */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-lx-navy">Finance tools</h2>
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter finance tools…" aria-label="Filter finance tools"
            className="h-[34px] w-full rounded-xl border border-[#DBE1EC] bg-white pl-9 pr-3 text-[13px] focus:border-[#9AA6CF] focus:outline-none" />
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((g) => (
          <section key={g.key} className="rounded-2xl border border-[#E2E6EF] bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <header className="mb-2 flex items-center gap-2 px-1">
              <span className={cn("flex h-7 w-7 items-center justify-center rounded-lg", g.tone)}><g.icon className="h-4 w-4" /></span>
              <div><div className="text-[13.5px] font-bold text-lx-navy">{g.title}</div><div className="text-[11.5px] text-[#64748B]">{g.hint}</div></div>
            </header>
            <div className="divide-y divide-[#EEF1F6]">
              {g.tools.map((t) => (
                <button key={t.title} onClick={() => go(t)} className="group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-[#F7F9FC]">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF1F8] text-[#1E2A78]"><t.icon className="h-[18px] w-[18px]" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[13.5px] font-semibold text-lx-navy">{t.title}
                      {t.badge && <span className="rounded-full bg-emerald-50 px-1.5 py-px text-[9.5px] font-bold text-emerald-700">{t.badge}</span>}</span>
                    <span className="block truncate text-[12px] text-[#64748B]">{t.desc}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#94A3B8] transition-transform group-hover:translate-x-0.5" />
                </button>
              ))}
            </div>
          </section>
        ))}
        {groups.length === 0 && <div className="rounded-2xl border border-dashed border-lx-border p-6 text-center text-[13px] text-lx-ink lg:col-span-2">No finance tool matches “{q}”.</div>}
      </div>

      {/* this month + recent documents */}
      {d && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel title="Cash flow — last 6 months" subtitle="Real money in and out of cash & bank (fund transfers and cancelled entries excluded)">
            <div className="space-y-2 px-4 pb-4">
              {d.cashflow.map((m: any) => (
                <div key={m.key} className="grid grid-cols-[52px_1fr_84px] items-center gap-3 text-[12px]">
                  <span className="font-semibold text-lx-navy">{m.month}</span>
                  <span className="space-y-1">
                    <span className="block h-2 rounded-full bg-emerald-500" style={{ width: `${Math.max(1, (m.inflow / flowMax) * 100)}%` }} title={`In ${INR(m.inflow)}`} />
                    <span className="block h-2 rounded-full bg-amber-500" style={{ width: `${Math.max(1, (m.outflow / flowMax) * 100)}%` }} title={`Out ${INR(m.outflow)}`} />
                  </span>
                  <span className="text-right text-[11.5px] font-semibold tabular-nums leading-[1.35]"><span className="block text-emerald-700" title={INR(m.inflow)}>{moneyShort(m.inflow)}</span><span className="block text-amber-700" title={INR(m.outflow)}>{moneyShort(m.outflow)}</span></span>
                </div>
              ))}
              <div className="flex gap-4 pt-1 text-[11px] text-[#64748B]"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />Money in</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500" />Money out</span></div>
              <div className="grid grid-cols-2 gap-3 border-t border-[#EEF1F6] pt-3 text-[12px]">
                {(["in", "out"] as const).map((side) => (
                  <div key={side}>
                    <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">This month — {side === "in" ? "where money came from" : "where it went"}</div>
                    {d.month_map[side].filter((x: any) => x.value > 0).map((x: any) => (
                      <div key={x.label} className="flex justify-between py-0.5"><span className="text-lx-ink">{x.label}</span><span className="font-semibold tabular-nums">{INR(x.value)}</span></div>
                    ))}
                    {!d.month_map[side].some((x: any) => x.value > 0) && <div className="text-[#94A3B8]">Nothing yet this month</div>}
                  </div>
                ))}
              </div>
            </div>
          </Panel>
          <Panel title="Latest documents" subtitle="Receipts, vouchers and advices as they are issued"
            actions={<Button size="sm" variant="ghost" onClick={() => n("finance", "documents", undefined, "Document Centre")}>All documents</Button>}>
            <div className="divide-y divide-[#EEF1F6] px-2 pb-2">
              {d.recent.map((r: any, i: number) => (
                <button key={`${r.type}-${r.id}`} onClick={() => setDoc(i)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-[#F7F9FC]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF1F8] text-[#1E2A78]"><FileText className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold text-lx-navy">{r.no} <span className="font-normal text-[#64748B]">· {SHORT_LABEL[r.type] || r.type_label}</span></span>
                    <span className="block truncate text-[11.5px] text-[#64748B]">{r.date} · {r.party || "—"}</span>
                  </span>
                  <span className="w-[92px] shrink-0 text-right text-[12.5px] font-semibold tabular-nums">{INR(r.amount)}</span>
                  <span className="flex w-[86px] shrink-0 justify-end"><StatusChip status={String(r.status || "").replace(/^\w/, (c: string) => c.toUpperCase())} /></span>
                  <Eye className="h-4 w-4 shrink-0 text-lx-primary" />
                </button>
              ))}
            </div>
          </Panel>
        </div>
      )}
      {children}
      {doc != null && d && <FinDocViewer docs={d.recent.map((r: any) => ({ type: r.type, id: r.id, label: r.no }))} index={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}
