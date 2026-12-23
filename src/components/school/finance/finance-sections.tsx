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
import { Hero, KpiCard, Panel, Button, ModuleCard, ErrorState, LoadingSkeleton, useApi, EmbeddedContext, EmbedActionSlot, BackPill } from "../shared";
import { DocFinder } from "./finance-nav";

type Nav = { module: string; view?: string; params?: any; label?: string };
export type Tool = { key: string; title: string; desc: string; icon: any; view: string; params?: any; flag?: string };
type Act = { label: string; icon: any; tool: string; params?: any; primary?: boolean };
export type SectionKey = "fees" | "approvals" | "payments" | "payroll" | "bank" | "accounting" | "documents" | "reports";
type Section = { key: SectionKey; title: string; icon: any; card: string; subtitle: string; actions: Act[]; tools: Tool[] };

/* ---------------------------------------------------------------- the eight sections */
// Every workspace opens INSIDE its section page (a tab under the section header), so a user
// never leaves the section they are working in. `view`/`params` say which screen the tab shows.
const t = (key: string, title: string, desc: string, icon: any, view: string, params?: any, flag?: string): Tool => ({ key, title, desc, icon, view, params, flag });
export const FIN_SECTIONS: Section[] = [
  {
    key: "fees", title: "Fees", icon: HandCoins, card: "Billing, the collection counter, reminders, concessions, scholarships and online payments.",
    subtitle: "Bill, collect and recover fees — one student fee account behind every screen",
    actions: [{ label: "Find a student", icon: Users, tool: "collect", params: { tab: "accounts" } }, { label: "Collect fee", icon: HandCoins, tool: "collect", params: { tab: "collect" }, primary: true }],
    tools: [
      t("collect", "Collect", "Counter desk, student fee accounts, receipts and the day-end close.", HandCoins, "fee", { tab: "collect" }),
      t("billing", "Billing", "Invoices, invoice generation, fee assignment, instalments and add-ons.", FileText, "fee", { tab: "invoices" }),
      t("recover", "Recover dues", "Defaulter risk, reminder automation and late fees.", AlertTriangle, "fee", { tab: "risk" }),
      t("adjust", "Concessions", "Fee proposals, concessions, refunds and their history.", Percent, "fee", { tab: "inbox" }),
      t("online", "Online payments", "Payment links, gateway transactions and reconciliation.", CreditCard, "gateway"),
      t("scholarships", "Scholarships", "Programmes, eligibility, approvals and award letters.", Sparkles, "scholarships"),
      t("donations", "Donations", "Donors, campaigns, restricted funds and donation receipts.", HeartHandshake, "donations", undefined, "donations"),
      t("setup", "Setup", "Fee heads, structures and the rules every invoice follows.", UserCog, "fee", { tab: "structures" }),
      t("insights", "Reports", "Fee reports and the what-if simulator.", BarChart3, "fee", { tab: "reports" }),
    ],
  },
  {
    key: "approvals", title: "Approvals", icon: Inbox, card: "Payouts, staff claims, fee adjustments, refunds and payroll waiting for a decision.",
    subtitle: "Every request that needs a decision, in one inbox — oldest first",
    actions: [{ label: "Open the inbox", icon: Inbox, tool: "all", primary: true }],
    tools: [
      t("all", "All requests", "Approve or reject every pending request with its full context.", Inbox, "approvals", { group: "" }),
      t("spend", "Payouts & claims", "Staff and vendor payouts and expense claims.", Wallet, "approvals", { group: "Spend" }),
      t("fees", "Fee adjustments", "Concessions, refunds and other fee proposals.", BadgeIndianRupee, "approvals", { group: "Fees" }),
      t("payroll", "Payroll release", "Payroll runs waiting for approval before bank release.", Users, "approvals", { group: "Payroll" }),
    ],
  },
  {
    key: "payments", title: "Payments", icon: Wallet, card: "Payout requests, expense vouchers, purchases and event accounts — every payment posts to the books.",
    subtitle: "Request, approve and pay — staff, vendors, purchases and events",
    actions: [{ label: "Payment voucher", icon: Receipt, tool: "expenses" }, { label: "New payout", icon: Plus, tool: "payout", primary: true }],
    tools: [
      t("payout", "Payout Desk", "Staff and vendor payouts with approvals, payout advices and bill settlement.", Wallet, "payout"),
      t("expenses", "Expenses & payments", "Payment vouchers for bills and vendors, with revision and cancel trails.", Receipt, "bnr-expenses"),
      t("procurement", "Procurement", "Indents, purchase orders, goods received and vendor bills.", Package, "procurement", undefined, "store"),
      t("events", "Event accounts", "Event budgets, participant fees, expenses and event P&L.", PartyPopper, "events", undefined, "events"),
    ],
  },
  {
    key: "payroll", title: "Payroll", icon: Users, card: "Monthly runs, approvals, bank advice, payslips, loans and statutory registers.",
    subtitle: "Compute, approve and release salaries — payslips and statutory registers included",
    actions: [{ label: "Salary structures", icon: UserCog, tool: "salary" }, { label: "Run payroll", icon: Users, tool: "runs", primary: true }],
    tools: [
      t("runs", "Payroll runs", "Run the month, check every payslip and release to the bank.", Users, "payroll"),
      t("salary", "Salary & CTC", "CTC templates, assignments, revisions and staff loans.", Banknote, "salary"),
      t("payslips", "Payslips", "Preview, print or download any payslip.", FileText, "documents", { type: "payslip" }),
      t("approve", "Payroll approvals", "Runs waiting for approval before bank release.", CheckCircle2, "approvals", { group: "Payroll" }),
    ],
  },
  {
    key: "bank", title: "Bank & Cash", icon: Landmark, card: "Balances, running ledgers, fund transfers and the daily close & lock.",
    subtitle: "Every bank and cash account, the day sheet and transfers between accounts",
    actions: [{ label: "Reconcile", icon: Scale, tool: "recon" }, { label: "Accounts & day sheet", icon: Landmark, tool: "accounts", primary: true }],
    tools: [
      t("accounts", "Accounts & day sheet", "Balances, running ledgers, fund transfers and the daily close & lock.", Landmark, "bnr-bank"),
      t("recon", "Reconciliation", "Match the bank statement with the books; track cheques and cash.", Scale, "accounting", { tab: "recon" }),
      t("daysheets", "Day sheets", "Every closed day sheet, ready to print.", FileText, "documents", { type: "day_sheet" }),
    ],
  },
  {
    key: "accounting", title: "Accounting", icon: BookOpenCheck, card: "Vouchers, ledgers, trial balance, period close and financial statements.",
    subtitle: "The books — vouchers, ledgers, trial balance and statements, always in balance",
    actions: [{ label: "Trial balance", icon: Scale, tool: "statements" }, { label: "Vouchers", icon: BookOpenCheck, tool: "books", primary: true }],
    tools: [
      t("books", "Vouchers", "Receipt, payment, journal and contra vouchers, the day book and recurring entries.", BookOpenCheck, "accounting", { tab: "vouchers" }),
      t("statements", "Statements", "Trial balance, income & expenditure, balance sheet and tax registers.", Scale, "accounting", { tab: "trial" }),
      t("masters", "Ledgers", "Chart of accounts, parties and scholarship ledgers.", ClipboardList, "accounting", { tab: "coa" }),
      t("close", "Period close", "Period close, posting exceptions, migration and settings.", Lock, "accounting", { tab: "close" }),
      t("vouchers", "Voucher documents", "Preview and print any accounting voucher.", FileText, "documents", { type: "voucher" }),
      t("audit", "Audit trail", "Tamper-evident log of every finance action.", ShieldCheck, "audit"),
    ],
  },
  {
    key: "documents", title: "Documents", icon: FileText, card: "Every receipt, bill, invoice, voucher and payslip — preview, print and download.",
    subtitle: "Every finance document in one register — find, preview, print and download",
    actions: [{ label: "Search all documents", icon: ScrollText, tool: "all", primary: true }],
    tools: [
      t("all", "All documents", "Search the whole register by number, name or date.", ScrollText, "documents", { type: "" }),
      t("receipts", "Fee receipts", "Counter and online fee receipts.", Receipt, "documents", { type: "fee_receipt" }),
      t("invoices", "Invoices & bills", "Every fee invoice issued to families.", FileText, "documents", { type: "fee_invoice" }),
      t("payvouchers", "Payment vouchers", "Expense and payout vouchers and advices.", Wallet, "documents", { type: "expense_voucher" }),
    ],
  },
  {
    key: "reports", title: "Reports", icon: BarChart3, card: "The money picture, report packs, budgets, forecasts and the Board Pack.",
    subtitle: "Where the money came from and went — reports, budgets and board-ready packs",
    actions: [{ label: "Money Command Center", icon: Gauge, tool: "money" }, { label: "Report Centre", icon: FileSpreadsheet, tool: "centre", primary: true }],
    tools: [
      t("centre", "Report Centre", "Day to financial-year reports in PDF, Excel and CSV, and the Board Pack.", ClipboardList, "reports"),
      t("money", "Money Command Center", "Money in and out, the money map, forecast and audit readiness.", Gauge, "command-center"),
      t("planning", "Budgets & funds", "Budgets vs actual, cash flow, vendors and designated funds.", PiggyBank, "planning"),
      t("board", "Board Studio", "Budget cycles, proposals vs actuals, what-if and Board Packs.", PieChart, "budget", undefined, "budget"),
    ],
  },
];
const BY_KEY = Object.fromEntries(FIN_SECTIONS.map((s) => [s.key, s])) as Record<SectionKey, Section>;

/* ---------------------------------------------------------------- which section a screen belongs to */
// Sub-tabs that live together inside one workspace (so "receipts" still lights the Collect fees tab).
const TAB_GROUP: Record<string, Record<string, string>> = {
  fee: {
    accounts: "collect", collect: "collect", receipts: "collect", dayend: "collect",
    risk: "recover", reminders: "recover", fines: "recover", defaulters: "recover", "ai-defaulters": "recover",
    invoices: "billing", collections: "billing", generate: "billing", assignment: "billing", instalments: "billing", addons: "billing",
    inbox: "approvals", concessions: "approvals", refunds: "approvals", proposals: "approvals",
    structures: "setup", rules: "setup", reports: "insights", simulator: "insights",
  },
  accounting: {
    vouchers: "books", daybook: "books", recurring: "books", trial: "reports", statements: "reports", tax: "reports",
    recon: "bank", cheques: "bank", coa: "masters", parties: "masters", sch: "masters",
    close: "close", exc: "close", migration: "close", set: "close", docs: "close",
  },
};
/** The fee / accounting screens' own overview is the section Overview, not a tab. */
export function isOverviewRoute(view?: string, params?: any) {
  if (view === "section") return true;
  if (view === "fee" || view === "accounting") return !TAB_GROUP[view][String(params?.tab || "")];
  return false;
}
const OWNER: Record<string, SectionKey> = {
  fee: "fees", gateway: "fees", scholarships: "fees", donations: "fees", "collect-student": "fees",
  approvals: "approvals", payout: "payments", "bnr-expenses": "payments", procurement: "payments", events: "payments",
  payroll: "payroll", salary: "payroll", "bnr-bank": "bank", accounting: "accounting", audit: "accounting",
  documents: "documents", reports: "reports", "command-center": "reports", planning: "reports", budget: "reports",
};
function sameTab(view: string, a?: string, b?: string) {
  const g = TAB_GROUP[view];
  return g ? (g[a || ""] || a || "") === (g[b || ""] || b || "") : (a || "") === (b || "");
}
/** The tab of section `sec` that shows this screen, if any. */
export function toolFor(sec: Section, view?: string, params?: any): Tool | undefined {
  let best: Tool | undefined; let score = -1;
  for (const tl of sec.tools) {
    if (tl.view !== view) continue;
    const ps = Object.entries(tl.params || {});
    const ok = ps.every(([k, v]) => k === "tab" ? sameTab(view!, String(v), params?.tab) : String(params?.[k] ?? "") === String(v));
    if (ok && ps.length > score) { best = tl; score = ps.length; }
  }
  return best;
}
// The section the user opened last stays the frame while they work inside it, even when a
// screen also appears in another section (Payslips sits in Payroll and in Documents).
let lastSection: SectionKey | null = null;
export function sectionFor(view?: string, params?: any): SectionKey {
  if (view === "section") return (BY_KEY[params?.s as SectionKey] ? params.s : "fees") as SectionKey;
  const has = (k?: any) => k && BY_KEY[k as SectionKey] && (toolFor(BY_KEY[k as SectionKey], view, params) || OWNER[view || ""] === k || BY_KEY[k as SectionKey].tools.some((x) => x.view === view));
  if (has(params?._s)) return params._s;
  if (has(lastSection)) return lastSection!;
  if (view === "accounting" && TAB_GROUP.accounting[params?.tab] === "bank") return "bank";
  return OWNER[view || ""] || "fees";
}
/** Open a section's Overview. */
export function openSection(navigate: any, key: SectionKey) {
  navigate("finance", "section", { s: key }, BY_KEY[key]?.title);
}
/** Open a tab inside a section — the workspace shows under the section header. */
export function openTool(navigate: any, key: SectionKey, tool: Tool, extra?: any) {
  navigate("finance", tool.view, { ...(tool.params || {}), ...(extra || {}), _s: key },
    [{ label: BY_KEY[key].title, view: "section", params: { s: key } }, tool.title]);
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
  const go = (n?: Nav) => { if (n) navigate(n.module, n.view, n.params, n.label); };
  const tool = (sk: SectionKey, tk: string, extra?: any) => { const tl = BY_KEY[sk].tools.find((x) => x.key === tk); if (tl) openTool(navigate, sk, tl, extra); };
  const flowMax = Math.max(1, ...(d?.cashflow || []).flatMap((m: any) => [m.inflow, m.outflow]));
  return (
    <div className="space-y-5">
      <Hero title="Finance & Accounts" icon={Landmark}
        subtitle="Fees, payments, payroll, bank and books — open a section to see its dashboard and do its work"
        action={<>
          <Button size="sm" variant="outline" icon={Plus} onClick={() => tool("payments", "payout")}>New payout</Button>
          <Button size="sm" variant="primary" icon={HandCoins} onClick={() => tool("fees", "collect")}>Collect fee</Button>
        </>} />

      {q.error && !d && <ErrorState message={q.error} onRetry={q.reload} />}

      {/* the eight sections */}
      <section aria-label="Finance sections">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3 px-0.5">
          <div className="flex items-start gap-2.5">
            <span aria-hidden className="mt-[3px] h-[18px] w-[4px] rounded-full bg-lx-primary" />
            <div><h2 className="text-[15px] font-bold leading-tight text-lx-navy">Sections</h2>
              <p className="mt-0.5 text-[12.5px] text-[#667388]">Each section opens on its dashboard; its workspaces open right inside it</p></div>
          </div>
          <DocFinder wide />
        </div>
        <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 xl:grid-cols-4">
          {FIN_SECTIONS.map((s) => <SectionCard key={s.key} s={s} c={d?.cards?.[s.key]} onClick={() => openSection(navigate, s.key)} />)}
        </div>
      </section>

      {d && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] [&>*]:min-w-0">
          <Panel title="Cash flow — last 6 months" subtitle="Money in and out of cash and bank (transfers between own accounts left out)"
            actions={<LinkBtn onClick={() => tool("reports", "money")}>Money Command Center</LinkBtn>}>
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

/* ---------------------------------------------------------------- one section: Overview + its workspaces as tabs */
/**
 * The page for one Finance section. The header and the tab row stay put; the Overview tab is the
 * section dashboard and every other tab shows its workspace right here, underneath — the user
 * never leaves the section. Back goes one step up: workspace → section Overview → Finance home.
 */
export function FinanceSectionPage({ view, params, children }: { view?: string; params?: any; children?: React.ReactNode }) {
  const navigate = useApp((st) => st.navigate);
  const on = useFlagOn();
  const key = sectionFor(view, params);
  const sec = BY_KEY[key];
  const overview = !children || isOverviewRoute(view, params);
  const active = overview ? null : toolFor(sec, view, params);
  React.useEffect(() => { lastSection = key; }, [key]);
  React.useEffect(() => () => { lastSection = null; }, []);
  React.useEffect(() => { window.scrollTo({ top: 0 }); }, [key, active?.key]);
  const tools = sec.tools.filter((x) => !x.flag || on(x.flag));
  const openKey = (tk: string, extra?: any) => { const tl = sec.tools.find((x) => x.key === tk); if (tl) openTool(navigate, key, tl, extra); };
  const toOverview = () => openSection(navigate, key);
  const back = overview ? () => navigate("finance", undefined, undefined, "Finance") : toOverview;
  const [slot, setSlot] = React.useState<HTMLDivElement | null>(null);
  return (
    <div className="space-y-4">
      <BackPill label={overview ? "Finance" : sec.title} onClick={back} />
      {/* one header card: the section banner with its tabs attached underneath */}
      <div className="overflow-hidden rounded-[18px] border border-[#C3CBE3] bg-white shadow-[0_2px_10px_rgba(30,42,120,0.06)]">
        <Hero flush title={sec.title} subtitle={sec.subtitle} icon={sec.icon}
          action={overview && <>{sec.actions.filter((a) => { const tl = sec.tools.find((x) => x.key === a.tool); return tl && (!tl.flag || on(tl.flag)); }).map((a) => (
            <Button key={a.label} size="sm" variant={a.primary ? "primary" : "outline"} icon={a.icon} onClick={() => openKey(a.tool, a.params)}>{a.label}</Button>
          ))}</>} />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-[#DCE1EF] px-2 sm:px-3">
          <nav aria-label={`${sec.title} tabs`} className="-mb-px min-w-0 max-w-full overflow-x-auto [scrollbar-width:none]">
            <div role="tablist" className="flex min-w-max">
              <SecTab label="Overview" on={overview} onClick={toOverview} />
              {tools.map((x) => <SecTab key={x.key} label={x.title} on={!overview && active?.key === x.key} onClick={() => openKey(x.key)} />)}
            </div>
          </nav>
          <div ref={setSlot} className="flex shrink-0 items-center gap-2 py-2 empty:hidden" />
        </div>
      </div>

      {overview ? <SectionOverview sec={sec} tools={tools} openKey={openKey} /> : (
        <EmbeddedContext.Provider value={true}>
          <EmbedActionSlot.Provider value={slot}>
            <React.Suspense fallback={<LoadingSkeleton rows={6} />}><div className="space-y-4">{children}</div></React.Suspense>
          </EmbedActionSlot.Provider>
        </EmbeddedContext.Provider>
      )}
    </div>
  );
}
/** Kept for old links: the Overview of a section. */
export function FinanceSectionDashboard({ s }: { s?: string }) {
  return <FinanceSectionPage view="section" params={{ s }} />;
}

function SecTab({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button role="tab" aria-selected={on} aria-current={on ? "page" : undefined} onClick={onClick}
      className={cn("relative h-11 whitespace-nowrap px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1E2A78]/40",
        on ? "text-[#1E2A78]" : "text-[#64748B] hover:text-[#0B1020]")}>
      {label}
      <span aria-hidden className={cn("absolute inset-x-2.5 bottom-0 h-[2.5px] rounded-t-full transition-colors", on ? "bg-[#1E2A78]" : "bg-transparent")} />
    </button>
  );
}

function SectionOverview({ sec, tools, openKey }: { sec: Section; tools: Tool[]; openKey: (k: string, extra?: any) => void }) {
  const navigate = useApp((st) => st.navigate);
  const q = useApi<any>(`/api/finance/section/${sec.key}`, [sec.key]);
  const d = q.data;
  // Every link on the dashboard opens inside this section when the screen is one of its tabs.
  const go = (n?: Nav) => {
    if (!n) return;
    if ((n.module || "finance") === "finance" && n.view) {
      const tl = toolFor(sec, n.view, n.params);
      if (tl) return openTool(navigate, sec.key, tl, n.params);
      return navigate("finance", n.view, { ...(n.params || {}), _s: sec.key }, [{ label: sec.title, view: "section", params: { s: sec.key } }, n.label || sec.title]);
    }
    navigate(n.module, n.view, n.params, n.label);
  };
  if (q.error && !d) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!d) return <LoadingSkeleton rows={4} />;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {d.kpis.map((k: any) => {
          const card = <KpiCard label={k.label} value={fmtVal(k)} context={hint(k.hint)} icon={KPI_ICON[k.icon] || Banknote} tone={k.tone ? TONE[k.tone] : undefined} />;
          return k.nav ? <Click key={k.label} onClick={() => go(k.nav)}>{card}</Click> : <div key={k.label}>{card}</div>;
        })}
      </div>

      <Panel title="Workspaces" subtitle={`Everything in ${sec.title} — each opens here, as a tab`}>
        <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
          {tools.map((x) => {
            const Icon = x.icon;
            return (
              <button key={x.key} onClick={() => openKey(x.key)} aria-label={`Open ${x.title}`}
                className="group flex items-center gap-3 border-b border-[#EEF1F6] py-3 text-left transition-colors hover:bg-[#F8FAFD] sm:px-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF1F8] text-[#1E2A78] transition-colors group-hover:bg-[#1E2A78] group-hover:text-white"><Icon className="h-[17px] w-[17px]" strokeWidth={1.9} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-[#0B1020]">{x.title}</span>
                  <span className="block truncate text-[12px] text-[#64748B]">{x.desc}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#B4BFD6] transition-transform group-hover:translate-x-0.5 group-hover:text-[#1E2A78]" />
              </button>
            );
          })}
        </div>
      </Panel>

      {d.chart?.series?.length > 0 && <ChartPanel chart={d.chart} />}
      {sec.key === "fees" && d.ageing && <AgeingPanel ageing={d.ageing} onOpen={() => openKey("recover")} />}

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        {d.panels.map((p: any) => <WorkList key={p.key} p={p} go={go} />)}
      </div>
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
            <div className="mb-1 text-center text-[11px] font-semibold tabular-nums text-[#334155]">{(two ? x.a || x.b : x.a) ? moneyShort(two ? x.a - (x.b || 0) : x.a) : "—"}</div>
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
