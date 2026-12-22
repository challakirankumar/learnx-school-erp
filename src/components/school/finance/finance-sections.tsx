"use client";
// Finance & Accounts — the module home is a grid of eight section cards (like every other module),
// and each section opens its own dashboard: four live figures, the workspaces in that section as
// cards, a six-month chart where it helps, and two worklists. All figures come from
// /api/finance/sections and /api/finance/section/:key, which read the same books as the workspaces.
import * as React from "react";
import {
  HandCoins, Inbox, Wallet, Users, Landmark, BookOpenCheck, FileText, BarChart3, ArrowRight, ArrowDownCircle, ArrowUpCircle,
  AlertTriangle, CheckCircle2, Clock, Lock, Percent, Banknote, CreditCard, Sparkles, HeartHandshake, Receipt, Package,
  PartyPopper, ShieldCheck, Gauge, ClipboardList, PiggyBank, PieChart, Plus, ArrowLeftRight, ChevronRight, CalendarClock,
  ScrollText, BadgeIndianRupee, Scale, FileSpreadsheet, UserCog,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { money, moneyShort } from "@/lib/school/locale";
import { cn } from "@/lib/utils";
import { useFlagOn } from "@/components/school/suite/hub";
import { Hero, KpiCard, Panel, Button, ModuleCard, ErrorState, LoadingSkeleton, useApi } from "../shared";

type Nav = { module: string; view?: string; params?: any; label?: string };
type Tool = { title: string; desc: string; icon: any; view?: string; module?: string; params?: any; crumb?: string; flag?: string; badge?: string };
type Act = { label: string; icon: any; view: string; module?: string; params?: any; crumb?: string; primary?: boolean };
export type SectionKey = "fees" | "approvals" | "payments" | "payroll" | "bank" | "accounting" | "documents" | "reports";
type Section = { key: SectionKey; title: string; icon: any; card: string; subtitle: string; actions: Act[]; tools: Tool[]; views: string[] };

/* ---------------------------------------------------------------- the eight sections */
export const FIN_SECTIONS: Section[] = [
  {
    key: "fees", title: "Fees", icon: HandCoins, card: "Billing, the collection counter, reminders, concessions, scholarships and online payments.",
    subtitle: "Bill, collect and recover fees — one student fee account behind every screen",
    actions: [{ label: "Find a student", icon: Users, view: "fee", params: { tab: "accounts" } }, { label: "Collect fee", icon: HandCoins, view: "fee", params: { tab: "collect" }, primary: true }],
    views: ["fee", "gateway", "scholarships", "donations", "collect-student"],
    tools: [
      { title: "Collection counter", desc: "Take a payment, print the receipt and close the counter at day end.", icon: HandCoins, view: "fee", params: { tab: "collect" } },
      { title: "Invoices & billing", desc: "Generate term invoices, assign fees and set instalment plans.", icon: FileText, view: "fee", params: { tab: "invoices" } },
      { title: "Recover dues", desc: "Defaulter risk, reminder automation and late fees.", icon: AlertTriangle, view: "fee", params: { tab: "risk" } },
      { title: "Concessions & refunds", desc: "Propose, approve and track concessions and fee refunds.", icon: Percent, view: "fee", params: { tab: "concessions" } },
      { title: "Online payments", desc: "Payment links, gateway transactions and reconciliation.", icon: CreditCard, view: "gateway", crumb: "Online Payments" },
      { title: "Scholarships & grants", desc: "Programmes, eligibility, approvals and award letters.", icon: Sparkles, view: "scholarships", crumb: "Scholarships & Grants" },
      { title: "Donations & alumni", desc: "Donors, campaigns, restricted funds and donation receipts.", icon: HeartHandshake, view: "donations", crumb: "Donations & Alumni", flag: "donations" },
      { title: "Fee setup", desc: "Fee heads, structures and the rules every invoice follows.", icon: UserCog, view: "fee", params: { tab: "structures" } },
    ],
  },
  {
    key: "approvals", title: "Approvals", icon: Inbox, card: "Payouts, staff claims, fee adjustments, refunds and payroll waiting for a decision.",
    subtitle: "Every request that needs a decision, in one inbox — oldest first",
    actions: [{ label: "Open the inbox", icon: Inbox, view: "approvals", crumb: "Approvals", primary: true }],
    views: ["approvals"],
    tools: [
      { title: "Approvals inbox", desc: "Approve or reject every pending request with its full context.", icon: Inbox, view: "approvals", crumb: "Approvals" },
      { title: "Fee adjustments", desc: "Fee proposals waiting in the Fee Management inbox.", icon: BadgeIndianRupee, view: "fee", params: { tab: "inbox" } },
      { title: "Payout requests", desc: "Staff and vendor payouts on the Payout Desk.", icon: Wallet, view: "payout", crumb: "Payout Desk" },
      { title: "Payroll release", desc: "Payroll runs waiting for approval before bank release.", icon: Users, view: "payroll", crumb: "Payroll" },
    ],
  },
  {
    key: "payments", title: "Payments", icon: Wallet, card: "Payout requests, expense vouchers, purchases and event accounts — every payment posts to the books.",
    subtitle: "Request, approve and pay — staff, vendors, purchases and events",
    actions: [{ label: "Payment voucher", icon: Receipt, view: "bnr-expenses", crumb: "Expenses & Payments" }, { label: "New payout", icon: Plus, view: "payout", crumb: "Payout Desk", primary: true }],
    views: ["payout", "bnr-expenses", "procurement", "events"],
    tools: [
      { title: "Payout Desk", desc: "Staff and vendor payouts with approvals, payout advices and bill settlement.", icon: Wallet, view: "payout", crumb: "Payout Desk" },
      { title: "Expenses & payments", desc: "Payment vouchers for bills and vendors, with revision and cancel trails.", icon: Receipt, view: "bnr-expenses", crumb: "Expenses & Payments" },
      { title: "Procurement & purchase", desc: "Indents, purchase orders, goods received and vendor bills.", icon: Package, view: "procurement", crumb: "Procurement & Purchase", flag: "store" },
      { title: "Event & project accounts", desc: "Event budgets, participant fees, expenses and event P&L.", icon: PartyPopper, view: "events", crumb: "Event & Project Accounts", flag: "events" },
    ],
  },
  {
    key: "payroll", title: "Payroll", icon: Users, card: "Monthly runs, approvals, bank advice, payslips, loans and statutory registers.",
    subtitle: "Compute, approve and release salaries — payslips and statutory registers included",
    actions: [{ label: "Salary structures", icon: UserCog, module: "staff", view: "salary", crumb: "Salary Management" }, { label: "Open payroll", icon: Users, view: "payroll", crumb: "Payroll", primary: true }],
    views: ["payroll"],
    tools: [
      { title: "Payroll runs & payslips", desc: "Run the month, check every payslip and send them to staff.", icon: Users, view: "payroll", crumb: "Payroll" },
      { title: "Salary & CTC", desc: "CTC templates, assignments, revisions and staff loans.", icon: Banknote, module: "staff", view: "salary", crumb: "Salary Management" },
      { title: "Payslip documents", desc: "Preview, print or download any payslip.", icon: FileText, view: "documents", params: { type: "payslip" }, crumb: "Document Centre" },
      { title: "Payroll approvals", desc: "Runs waiting for approval before bank release.", icon: CheckCircle2, view: "approvals", crumb: "Approvals" },
    ],
  },
  {
    key: "bank", title: "Bank & Cash", icon: Landmark, card: "Balances, running ledgers, fund transfers and the daily close & lock.",
    subtitle: "Every bank and cash account, the day sheet and transfers between accounts",
    actions: [{ label: "Fund transfer", icon: ArrowLeftRight, view: "bnr-bank", crumb: "Bank & Cash" }, { label: "Close the day", icon: Lock, view: "bnr-bank", crumb: "Bank & Cash", primary: true }],
    views: ["bnr-bank"],
    tools: [
      { title: "Accounts & ledgers", desc: "Balances and running-balance ledgers for every account.", icon: Landmark, view: "bnr-bank", crumb: "Bank & Cash" },
      { title: "Day sheet — close & lock", desc: "Count the cash, explain any variance and lock the day.", icon: Lock, view: "bnr-bank", crumb: "Bank & Cash" },
      { title: "Bank reconciliation", desc: "Match the bank statement with the books.", icon: Scale, view: "accounting", crumb: "Accounting" },
      { title: "Day sheet documents", desc: "Every closed day sheet, ready to print.", icon: FileText, view: "documents", params: { type: "day_sheet" }, crumb: "Document Centre" },
    ],
  },
  {
    key: "accounting", title: "Accounting", icon: BookOpenCheck, card: "Vouchers, ledgers, trial balance, period close and financial statements.",
    subtitle: "The books — vouchers, ledgers, trial balance and statements, always in balance",
    actions: [{ label: "Audit trail", icon: ShieldCheck, view: "audit", crumb: "Audit Trail" }, { label: "Open the books", icon: BookOpenCheck, view: "accounting", crumb: "Accounting", primary: true }],
    views: ["accounting", "audit"],
    tools: [
      { title: "Vouchers & ledgers", desc: "Receipt, payment, journal and contra vouchers with every ledger.", icon: BookOpenCheck, view: "accounting", crumb: "Accounting" },
      { title: "Trial balance & statements", desc: "Trial balance, income & expenditure and balance sheet.", icon: Scale, view: "accounting", crumb: "Accounting" },
      { title: "Voucher documents", desc: "Preview and print any accounting voucher.", icon: FileText, view: "documents", params: { type: "voucher" }, crumb: "Document Centre" },
      { title: "Audit trail", desc: "Tamper-evident log of every finance action.", icon: ShieldCheck, view: "audit", crumb: "Audit Trail" },
    ],
  },
  {
    key: "documents", title: "Documents", icon: FileText, card: "Every receipt, bill, invoice, voucher and payslip — preview, print and download.",
    subtitle: "Every finance document in one register — find, preview, print and download",
    actions: [{ label: "Open Document Centre", icon: FileText, view: "documents", crumb: "Document Centre", primary: true }],
    views: ["documents"],
    tools: [
      { title: "Fee receipts", desc: "Counter and online fee receipts.", icon: Receipt, view: "documents", params: { type: "fee_receipt" }, crumb: "Document Centre" },
      { title: "Invoices & bills", desc: "Every fee invoice issued to families.", icon: FileText, view: "documents", params: { type: "fee_invoice" }, crumb: "Document Centre" },
      { title: "Payment vouchers", desc: "Expense and payout vouchers and advices.", icon: Wallet, view: "documents", params: { type: "expense_voucher" }, crumb: "Document Centre" },
      { title: "All documents", desc: "Search the whole register by number, name or date.", icon: ScrollText, view: "documents", crumb: "Document Centre" },
    ],
  },
  {
    key: "reports", title: "Reports", icon: BarChart3, card: "The money picture, report packs, budgets, forecasts and the Board Pack.",
    subtitle: "Where the money came from and went — reports, budgets and board-ready packs",
    actions: [{ label: "Money Command Center", icon: Gauge, view: "command-center", crumb: "Money Command Center" }, { label: "Report Centre", icon: FileSpreadsheet, view: "reports", crumb: "Report Centre", primary: true }],
    views: ["reports", "command-center", "planning", "budget"],
    tools: [
      { title: "Report Centre", desc: "Day to financial-year reports in PDF, Excel and CSV, and the Board Pack.", icon: ClipboardList, view: "reports", crumb: "Report Centre" },
      { title: "Money Command Center", desc: "Money in and out, the money map, forecast and audit readiness.", icon: Gauge, view: "command-center", crumb: "Money Command Center" },
      { title: "Budgets, vendors & funds", desc: "Budgets vs actual, cash flow, vendors and designated funds.", icon: PiggyBank, view: "planning", crumb: "Budgets, Vendors & Funds" },
      { title: "Budget & Board Studio", desc: "Budget cycles, proposals vs actuals, what-if and Board Packs.", icon: PieChart, view: "budget", crumb: "Budget & Board Studio", flag: "budget" },
    ],
  },
];
const BY_KEY = Object.fromEntries(FIN_SECTIONS.map((s) => [s.key, s])) as Record<SectionKey, Section>;
/** Which section a finance view belongs to (for the Finance bar). */
export function sectionOfView(view?: string, params?: any): SectionKey | null {
  if (view === "section") return (params?.s as SectionKey) || null;
  return FIN_SECTIONS.find((s) => s.views.includes(view || ""))?.key || null;
}
export function openSection(navigate: any, key: SectionKey) {
  navigate("finance", "section", { s: key }, BY_KEY[key]?.title);
}

/* ---------------------------------------------------------------- formatting */
const TONE: Record<string, string> = {
  good: "bg-emerald-50 text-emerald-700", warn: "bg-amber-50 text-amber-700", bad: "bg-rose-50 text-rose-700", info: "bg-[#EEF1F8] text-[#1E2A78]",
};
const BAR: Record<string, string> = { good: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-rose-500", info: "bg-[#3048B8]" };
const KPI_ICON: Record<string, any> = {
  in: ArrowDownCircle, out: ArrowUpCircle, rate: Percent, due: CalendarClock, alert: AlertTriangle, inbox: Inbox, money: Banknote,
  clock: Clock, people: Users, bank: Landmark, lock: Lock, book: BookOpenCheck, doc: FileText,
};
/** "Grade 1" → G1 · "Fee proposals" → FP · "Indian Oil" → IO · "BNR/2026/0001" → BN */
const initials = (t?: string) => {
  const w = String(t || "").split(/[\s/·—-]+/).filter((x) => /[A-Za-z0-9]/.test(x));
  if (!w.length) return "•";
  if (w.length === 1) return w[0].replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase();
  if (/^\d{1,2}$/.test(w[1])) return (w[0][0] + w[1]).toUpperCase();          // Grade 7 → G7, Grade 10 → G10
  if (/^\d/.test(w[1])) return w[0].replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase(); // Sep 2027 → SE
  return (w[0][0] + w[1][0]).toUpperCase();
};
const hint = (s?: string) => (s || "").replace(/\{\{m:(-?[\d.]+)\}\}/g, (_, x) => money(Number(x), 0));
const fmtVal = (k: { value: any; money?: boolean }) => (k.money ? money(Number(k.value) || 0, 0) : typeof k.value === "number" ? k.value.toLocaleString("en-IN") : k.value);

/* ---------------------------------------------------------------- Finance home: the section cards */
export function FinanceSectionsHome({ children }: { children?: React.ReactNode }) {
  const navigate = useApp((s) => s.navigate);
  const q = useApi<any>("/api/finance/sections");
  const d = q.data;
  const k = d?.kpis;
  const go = (n?: Nav) => { if (n) navigate(n.module, n.view, n.params, n.label); };
  const flowMax = Math.max(1, ...(d?.cashflow || []).flatMap((m: any) => [m.inflow, m.outflow]));
  return (
    <div className="space-y-5">
      <Hero title="Finance & Accounts" icon={Landmark}
        subtitle="Fees, payments, payroll, bank and books — open a section for its own dashboard"
        action={<>
          <Button size="sm" variant="outline" icon={Plus} onClick={() => navigate("finance", "payout", undefined, "Payout Desk")}>New payout</Button>
          <Button size="sm" variant="primary" icon={HandCoins} onClick={() => navigate("finance", "fee", { tab: "collect" })}>Collect fee</Button>
        </>} />

      {q.error && !d ? <ErrorState message={q.error} onRetry={q.reload} /> : !d ? <LoadingSkeleton rows={2} /> : (
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
          <Click onClick={() => openSection(navigate, "bank")}><KpiCard label="Cash + bank" value={money(k.cash_bank, 0)} icon={Landmark} context="All cash, petty and bank accounts" /></Click>
          <Click onClick={() => openSection(navigate, "fees")}><KpiCard label="Money in · month" value={money(k.month_in, 0)} icon={ArrowDownCircle} tone="bg-emerald-50 text-emerald-700" context="Posted to cash and bank" /></Click>
          <Click onClick={() => openSection(navigate, "payments")}><KpiCard label="Money out · month" value={money(k.month_out, 0)} icon={ArrowUpCircle} tone="bg-amber-50 text-amber-700" context="Expenses, salaries, refunds" /></Click>
          <Click onClick={() => openSection(navigate, "approvals")}><KpiCard label="Waiting approval" value={k.approvals} icon={Inbox} tone={k.approvals ? "bg-rose-50 text-rose-700" : undefined} context={k.approvals ? "Requests need a decision" : "Nothing waiting"} /></Click>
          <Click onClick={() => navigate("finance", "fee", { tab: "risk" })}><KpiCard label="Overdue fees" value={money(k.overdue_amount, 0)} icon={AlertTriangle} tone="bg-rose-50 text-rose-700" context={`${k.overdue_count.toLocaleString("en-IN")} invoices past due`} /></Click>
        </div>
      )}

      {/* the eight sections */}
      <section aria-label="Finance sections">
        <div className="mb-2.5 flex items-end justify-between px-0.5">
          <div className="flex items-start gap-2.5">
            <span aria-hidden className="mt-[3px] h-[18px] w-[4px] rounded-full bg-lx-primary" />
            <div><h2 className="text-[15px] font-bold leading-tight text-lx-navy">Sections</h2>
              <p className="mt-0.5 text-[12.5px] text-[#667388]">Each section has its own dashboard and the workspaces that belong to it</p></div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 xl:grid-cols-4">
          {FIN_SECTIONS.map((s) => <SectionCard key={s.key} s={s} c={d?.cards?.[s.key]} onClick={() => openSection(navigate, s.key)} />)}
        </div>
      </section>

      {d && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] [&>*]:min-w-0">
          <Panel title="Cash flow — last 6 months" subtitle="Money in and out of cash and bank (transfers between own accounts left out)"
            actions={<LinkBtn onClick={() => navigate("finance", "command-center", undefined, "Money Command Center")}>Money Command Center</LinkBtn>}>
            <div className="space-y-2.5">
              {(d.cashflow || []).map((m: any) => (
                <div key={m.key} className="grid grid-cols-[56px_1fr_96px] items-center gap-3 text-[12px]">
                  <span className="font-semibold text-[#475569]">{m.month}</span>
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${Math.max(1, (m.inflow / flowMax) * 100)}%` }} />
                    <div className="h-2 rounded-full bg-amber-500" style={{ width: `${Math.max(1, (m.outflow / flowMax) * 100)}%` }} />
                  </div>
                  <div className="text-right tabular-nums leading-tight"><div className="font-semibold text-emerald-700">{moneyShort(m.inflow)}</div><div className="font-semibold text-amber-700">{moneyShort(m.outflow)}</div></div>
                </div>
              ))}
              <div className="flex gap-4 pt-1 text-[11.5px] text-[#64748B]"><Legend c="bg-emerald-500">Money in</Legend><Legend c="bg-amber-500">Money out</Legend></div>
            </div>
          </Panel>
          <Panel title="Needs attention" subtitle="Open each item to act on it">
            {d.attention?.length ? (
              <ul className="-mx-1 divide-y divide-[#EEF1F6]">
                {d.attention.map((a: any) => (
                  <li key={a.text}>
                    <button onClick={() => go(a.nav)} className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-[#F7F9FC]">
                      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", TONE[a.tone] || TONE.info)}>
                        {a.tone === "bad" ? <AlertTriangle className="h-4 w-4" /> : a.tone === "info" ? <Lock className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1 text-[13px] font-semibold text-[#0B1020]">{a.text}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#94A3B8]" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-3 text-[13px] font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" />All clear — nothing needs attention.</div>}
          </Panel>
        </div>
      )}
      {children}
    </div>
  );
}

function SectionCard({ s, c, onClick }: { s: Section; c?: any; onClick: () => void }) {
  const Icon = s.icon;
  return (
    <button onClick={onClick} className="group relative flex h-full min-h-[212px] w-full flex-col items-start overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C9D0E6] hover:shadow-[0_10px_24px_rgba(30,42,120,0.10)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E2A78]">
      <div className="flex w-full items-start justify-between gap-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#EEF1F7] text-[#1E2A78] shadow-[0_1px_2px_rgba(15,23,42,0.08),0_2px_8px_rgba(15,23,42,0.07)] transition-colors duration-200 group-hover:from-[#1A2C80] group-hover:to-[#0B1A5C] group-hover:text-white"><Icon className="h-[18px] w-[18px]" strokeWidth={1.9} /></div>
        {c?.flag && <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", TONE[c.tone] || TONE.info)}>{c.flag}</span>}
      </div>
      <div className="mt-3.5 text-[14px] font-bold leading-tight tracking-[-0.03em] text-[#0B1020]">{s.title}</div>
      <div className="mt-1.5 line-clamp-2 text-[12.5px] leading-[1.4] text-[#475569]">{s.card}</div>
      <div className="mt-3 w-full rounded-xl bg-[#F6F8FC] px-3 py-2">
        <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">{c?.label || "\u00A0"}</div>
        <div className="truncate text-[18px] font-bold leading-tight tabular-nums tracking-[-0.01em] text-[#0B1020]">{c ? (c.money ? money(Number(c.value) || 0, 0) : Number(c.value).toLocaleString("en-IN")) : "…"}</div>
      </div>
      <div className="mt-auto w-full pt-3">
        <div className="flex border-t border-[#E2E8F0] pt-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold leading-4 text-[#1E2A78] transition-all group-hover:gap-2">Open dashboard<ArrowRight className="h-3 w-3" strokeWidth={2.4} /></span>
        </div>
      </div>
    </button>
  );
}

/* ---------------------------------------------------------------- one section's dashboard */
export function FinanceSectionDashboard({ s: key }: { s?: string }) {
  const navigate = useApp((st) => st.navigate);
  const on = useFlagOn();
  const sec = BY_KEY[(key as SectionKey) || "fees"] || BY_KEY.fees;
  const q = useApi<any>(`/api/finance/section/${sec.key}`, [sec.key]);
  const d = q.data;
  const go = (n?: Nav) => { if (n) navigate(n.module, n.view, n.params, n.label); };
  const open = (t: { module?: string; view?: string; params?: any; crumb?: string; title?: string; label?: string }) =>
    navigate(t.module || "finance", t.view, t.params, t.crumb || t.title || t.label);
  const tools = sec.tools.filter((t) => !t.flag || on(t.flag));
  return (
    <div className="space-y-5">
      <Hero title={sec.title} subtitle={sec.subtitle} icon={sec.icon}
        action={<>{sec.actions.map((a) => <Button key={a.label} size="sm" variant={a.primary ? "primary" : "outline"} icon={a.icon} onClick={() => open(a)}>{a.label}</Button>)}</>} />

      {q.error && !d ? <ErrorState message={q.error} onRetry={q.reload} /> : !d ? <LoadingSkeleton rows={4} /> : (
        <>
          <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
            {d.kpis.map((k: any) => {
              const card = <KpiCard label={k.label} value={fmtVal(k)} context={hint(k.hint)} icon={KPI_ICON[k.icon] || Banknote} tone={k.tone ? TONE[k.tone] : undefined} />;
              return k.nav ? <Click key={k.label} onClick={() => go(k.nav)}>{card}</Click> : <div key={k.label}>{card}</div>;
            })}
          </div>

          <section aria-label={`${sec.title} workspaces`}>
            <div className="mb-2.5 flex items-start gap-2.5 px-0.5">
              <span aria-hidden className="mt-[3px] h-[18px] w-[4px] rounded-full bg-lx-primary" />
              <div><h2 className="text-[15px] font-bold leading-tight text-lx-navy">Workspaces</h2>
                <p className="mt-0.5 text-[12.5px] text-[#667388]">Where the work in {sec.title.toLowerCase()} gets done</p></div>
            </div>
            <div className={cn("grid grid-cols-1 gap-[18px] sm:grid-cols-2", tools.length % 3 === 0 && tools.length !== 6 ? "lg:grid-cols-3" : "xl:grid-cols-4")}>
              {tools.map((t) => <ModuleCard key={t.title} title={t.title} description={t.desc} icon={t.icon} badge={t.badge} cta="Open" onClick={() => open(t)} />)}
            </div>
          </section>

          {d.chart?.series?.length > 0 && <ChartPanel chart={d.chart} />}
          {sec.key === "fees" && d.ageing && <AgeingPanel ageing={d.ageing} onOpen={() => navigate("finance", "fee", { tab: "risk" })} />}

          <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {d.panels.map((p: any) => <WorkList key={p.key} p={p} go={go} />)}
          </div>
        </>
      )}
    </div>
  );
}

function ChartPanel({ chart }: { chart: { title: string; subtitle?: string; series: { label: string; a: number; b?: number }[]; legend?: string[] } }) {
  const two = chart.series.some((x) => x.b != null);
  const max = Math.max(1, ...chart.series.flatMap((x) => [x.a || 0, x.b || 0]));
  return (
    <Panel title={chart.title} subtitle={chart.subtitle}
      actions={two ? <div className="flex gap-4 text-[11.5px] text-[#64748B]"><Legend c="bg-[#3048B8]">{chart.legend?.[0] || "In"}</Legend><Legend c="bg-amber-500">{chart.legend?.[1] || "Out"}</Legend></div> : undefined}>
      <div className="flex h-[190px] items-end gap-3 border-b border-[#E8ECF3] px-1 sm:gap-6">
        {chart.series.map((x) => (
          <div key={x.label} className="flex h-full min-w-0 flex-1 flex-col justify-end">
            <div className="mb-1 text-center text-[11px] font-semibold tabular-nums text-[#334155]">{moneyShort(two ? x.a - (x.b || 0) : x.a)}</div>
            <div className="flex h-[150px] items-end justify-center gap-1">
              <div title={money(x.a, 0)} className="w-full max-w-[38px] rounded-t-md bg-[#3048B8] transition-all" style={{ height: `${Math.max(2, (x.a / max) * 100)}%` }} />
              {two && <div title={money(x.b || 0, 0)} className="w-full max-w-[38px] rounded-t-md bg-amber-500" style={{ height: `${Math.max(2, ((x.b || 0) / max) * 100)}%` }} />}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-3 px-1 sm:gap-6">
        {chart.series.map((x) => <div key={x.label} className="min-w-0 flex-1 truncate text-center text-[11.5px] font-semibold text-[#64748B]">{x.label}</div>)}
      </div>
      {two && <p className="mt-2 text-[11.5px] text-[#94A3B8]">Figure above each month is the net (in minus out).</p>}
    </Panel>
  );
}

function AgeingPanel({ ageing, onOpen }: { ageing: { label: string; count: number; amount: number }[]; onOpen: () => void }) {
  const max = Math.max(1, ...ageing.map((a) => a.amount));
  const tone = ["bg-emerald-500", "bg-sky-500", "bg-amber-500", "bg-orange-500", "bg-rose-500"];
  return (
    <Panel title="Outstanding by age" subtitle="How late the unpaid fees are" actions={<LinkBtn onClick={onOpen}>Recover dues</LinkBtn>}>
      <div className="grid gap-3 sm:grid-cols-5">
        {ageing.map((a, i) => (
          <div key={a.label} className="rounded-xl border border-[#EEF1F6] bg-[#FAFBFD] px-3 py-2.5">
            <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[#64748B]">{a.label}</div>
            <div className="mt-0.5 truncate text-[16px] font-bold tabular-nums text-[#0B1020]">{money(a.amount, 0)}</div>
            <div className="text-[11.5px] text-[#64748B]">{a.count.toLocaleString("en-IN")} invoice{a.count === 1 ? "" : "s"}</div>
            <div className="mt-2 h-1.5 rounded-full bg-[#E8ECF3]"><div className={cn("h-1.5 rounded-full", tone[i])} style={{ width: `${a.amount ? Math.max(3, (a.amount / max) * 100) : 0}%` }} /></div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function WorkList({ p, go }: { p: any; go: (n?: Nav) => void }) {
  return (
    <Panel title={p.title} subtitle={hint(p.subtitle)} actions={p.action ? <LinkBtn onClick={() => go(p.action.nav)}>{p.action.label}</LinkBtn> : undefined}>
      {p.items?.length ? (
        <ul className="-mx-1 divide-y divide-[#EEF1F6]">
          {p.items.map((it: any, i: number) => {
            const inner = (
              <>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF1F8] text-[11px] font-bold text-[#1E2A78]">
                  {initials(it.title)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-[#0B1020]">{hint(it.title)}</span>
                  <span className="block truncate text-[11.5px] text-[#64748B]">{hint([it.sub, it.meta].filter(Boolean).join(" · "))}</span>
                  {it.progress != null && <span className="mt-1.5 block h-1.5 rounded-full bg-[#E8ECF3]"><span className={cn("block h-1.5 rounded-full", BAR[it.tone] || BAR.info)} style={{ width: `${Math.max(2, Math.min(100, it.progress))}%` }} /></span>}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {it.amount != null && <span className={cn("text-[13px] font-bold tabular-nums", it.signed ? (it.amount >= 0 ? "text-emerald-700" : "text-rose-700") : "text-[#0B1020]")}>{it.signed && it.amount > 0 ? "+" : ""}{money(it.amount, 0)}</span>}
                  {it.badge && <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold capitalize", TONE[it.tone] || TONE.info)}>{it.badge}</span>}
                </span>
                {it.nav && <ChevronRight className="h-4 w-4 shrink-0 text-[#B4BFD6]" />}
              </>
            );
            return (
              <li key={`${it.title}-${i}`}>
                {it.nav
                  ? <button onClick={() => go(it.nav)} className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-[#F7F9FC]">{inner}</button>
                  : <div className="flex items-center gap-3 px-1 py-2.5">{inner}</div>}
              </li>
            );
          })}
        </ul>
      ) : <div className="rounded-xl border border-dashed border-[#DBE1EC] px-4 py-8 text-center text-[13px] text-[#64748B]">{p.empty}</div>}
    </Panel>
  );
}

function Click({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className="h-full w-full text-left [&>*]:h-full">{children}</button>;
}
function LinkBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className="inline-flex items-center gap-1 rounded-lg border border-[#DBE1EC] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#1E2A78] hover:bg-[#F3F6FC]">{children}<ChevronRight className="h-3.5 w-3.5" /></button>;
}
function Legend({ c, children }: { c: string; children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><span className={cn("h-2.5 w-2.5 rounded-sm", c)} />{children}</span>;
}
