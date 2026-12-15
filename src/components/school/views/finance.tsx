"use client";
import { CUR, NLOC, DLOC } from "@/lib/school/locale";
import { useFlagOn } from "@/components/school/suite/hub";
import { Package as PackageIco, PieChart as PieChartIco, HeartHandshake as HeartIco, PartyPopper as PartyIco } from "lucide-react";
// Finance — hub (6 cards), Fee Management (8 tabs), Financial Planning (7 tabs), Payroll, Gateway, Accounting.
import * as React from "react";
import {
  Sparkles, BookOpenCheck, PiggyBank, Wallet, CreditCard, Plus, RefreshCw, BellRing, FileText, Eye,
  ThumbsDown, ThumbsUp, AlertTriangle, Lock, Send, Scale, Landmark, Download, CheckCircle2, Search, Calculator, Printer, Gauge, ShieldAlert, Settings2, BarChart3,
} from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { api, INR, fmt } from "@/lib/school/api";
// Extracurricular Activities (Task 65): the Collect-for-ECA button on the desk.
import { EcaCollectModal } from "../eca";
import { toast } from "@/hooks/use-toast";
import { HubCards, Hero, ModuleCard, CardGrid, KpiCard, Panel, TabBar, DataTable, Pager, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls, EmptyState, InlineLoader, ErrorState, useApi, Banner, LoadingSkeleton, FeaturePill, BarChart, LineChart } from "../shared";
import { DocPage, DocPreview, DocLetterhead, DocSignatures, DocFooter, amountInWords } from "../doc-preview";
import { PayslipDoc } from "../staff-360";
import { BnrSetupHealthPanel, BnrCashflowMatrixPanel } from "../bnr-health";
// Finance v2 write side (handoff v3.0) — cockpit strip/budget table, Payout Desk,
// approval inbox, receipts & settlement, reimbursements, fee add-on/concession/
// instalment/refund/day-end tabs, student fee read model, accounting modals.
import {
  TodayStrip, BudgetTableV2, BudgetLedgerDrawer, PayoutDeskView, ApprovalInboxTab, ReceiptsSettlementTab,
  ReimbursementsTab, AddOnItemsTab, ConcessionsTab, InstalmentsTab, RefundsTab, DayEndCloseTab,
  SellItemModal, ApplyConcessionModal, StudentFeeV2Panels, NewVoucherModal, ReverseVoucherModal,
  AddAccountModal, BudgetLineModal, BudgetTransferModal, VendorModal, IssuePOModal,
} from "./finance-v2";
// BNR fee ledger UI (BNR handoff): collect desk v2, receipts register, fee assignment,
// fee heads & discounts masters — rendered inside FeeManagement below.
import { BnrCollectDesk, BnrReceiptsTab, BnrFeeAssignmentTab, BnrFeeHeadsTab, BnrDiscountsTab } from "../bnr-finance";
import { FeeKpis, FeeOverview, RiskBoard, ReminderAutomation, LateFines, GenerateWizard, FeeApprovals, FeeRulesSettings, FeeReports } from "../finance/fee-workspace";
import { FeeAccountFinder } from "../finance/fee-account";

/* ---------- Fee invoice document (user request: proper preview + print/PDF of ONLY the invoice) ---------- */
function InvoiceDoc({ d }: { d: any }) {
  const i = d.invoice, st = d.student, sc = d.school;
  return (
    <DocPage>
      {/* Class-standard letterhead (user request — the reference invoice design,
         then better): shared print header with logo, school name, affiliation,
         contact strip and ruled divider; document badge carries the identity. */}
      <DocLetterhead docTitle="Fee Invoice" docMeta={[
        i.invoice_no,
        `Due ${i.due_date} · ${i.term}`,
        `Status: ${i.status}`,
      ]} />
      {/* Twin info cards — the reference invoice's blocks, invoice edition:
         structured, aligned, print-class. */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-[#DCE4F2] bg-[#F8FAFD] px-4 py-2.5">
          <div className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#5B6B8C]">Billed to</div>
          <div className="mt-1 text-[13.5px] font-bold text-[#172B55]">{st.name}</div>
          <div className="mt-0.5 space-y-0.5 text-[10.5px] leading-relaxed text-[#5B6B8C]">
            <div>Admission No. <b className="text-[#172B55]">{st.admission_no}</b> · Roll <b className="text-[#172B55]">{st.roll_no}</b></div>
            <div>Class <b className="text-[#172B55]">{st.grade}</b> · Section <b className="text-[#172B55]">{st.section}</b> · {sc.campus}</div>
            <div>Guardian: {st.guardian || "—"}{st.guardian_phone ? ` · ${st.guardian_phone}` : ""}</div>
          </div>
        </div>
        <div className="rounded-lg border border-[#DCE4F2] bg-[#F8FAFD] px-4 py-2.5 text-right">
          <div className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#5B6B8C]">Invoice details</div>
          <div className="mt-1 space-y-0.5 text-[10.5px] leading-relaxed text-[#5B6B8C]">
            <div>Invoice No. <b className="font-mono text-[#172B55]">{i.invoice_no}</b></div>
            <div>Issued <b className="text-[#172B55]">{i.issue_date}</b> · Due <b className="text-[#172B55]">{i.due_date}</b></div>
            <div>Term <b className="text-[#172B55]">{i.term}</b>{d.structure?.title ? ` · ${d.structure.title}` : ""}</div>
            <div>Status <b className="text-[#172B55]">{i.status}</b></div>
          </div>
        </div>
      </div>
      <table className="mt-5 w-full border-collapse text-[12.5px]">
        <thead><tr className="bg-[#F1F4F9] text-[10.5px] uppercase tracking-wide text-slate-600">
          <th className="border border-slate-200 px-3 py-2 text-left">#</th>
          <th className="border border-slate-200 px-3 py-2 text-left">Fee head</th>
          <th className="border border-slate-200 px-3 py-2 text-left">Code</th>
          <th className="border border-slate-200 px-3 py-2 text-right">Amount</th>
        </tr></thead>
        <tbody>
          {(d.heads || []).map((h: any, x: number) => (
            <tr key={x} className="odd:bg-white even:bg-slate-50/60">
              <td className="border border-slate-200 px-3 py-2 text-slate-500">{x + 1}</td>
              <td className="border border-slate-200 px-3 py-2 text-[#172B55]">{h.name}</td>
              <td className="border border-slate-200 px-3 py-2 font-mono text-[11px] text-slate-500">{h.code}</td>
              <td className="border border-slate-200 px-3 py-2 text-right tabular-nums text-[#172B55]">{INR(h.amount)}</td>
            </tr>
          ))}
          <tr className="bg-[#F1F4F9] font-bold text-[#172B55]">
            <td className="border border-slate-200 px-3 py-2" colSpan={3}>Net amount payable</td>
            <td className="border border-slate-200 px-3 py-2 text-right tabular-nums">{INR(i.net_amount)}</td>
          </tr>
        </tbody>
      </table>
      {(d.payments || []).length > 0 && (
        <>
          <div className="mt-5 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Payments recorded against this invoice</div>
          <table className="mt-1.5 w-full border-collapse text-[12px]">
            <thead><tr className="bg-[#F1F4F9] text-[10.5px] uppercase tracking-wide text-slate-600">
              <th className="border border-slate-200 px-3 py-1.5 text-left">Receipt</th>
              <th className="border border-slate-200 px-3 py-1.5 text-left">Mode</th>
              <th className="border border-slate-200 px-3 py-1.5 text-right">Amount</th>
              <th className="border border-slate-200 px-3 py-1.5 text-left">Date</th>
              <th className="border border-slate-200 px-3 py-1.5 text-left">Status</th>
            </tr></thead>
            <tbody>
              {d.payments.map((p: any, x: number) => (
                <tr key={x}>
                  <td className="border border-slate-200 px-3 py-1.5 font-mono text-[11px] text-slate-600">{p.receipt_no}</td>
                  <td className="border border-slate-200 px-3 py-1.5 text-[#172B55]">{p.mode}</td>
                  <td className="border border-slate-200 px-3 py-1.5 text-right tabular-nums text-[#172B55]">{INR(p.amount)}</td>
                  <td className="border border-slate-200 px-3 py-1.5 text-slate-600">{p.paid_at}</td>
                  <td className="border border-slate-200 px-3 py-1.5 text-slate-600">{p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <div className="mt-5 grid grid-cols-2 gap-4">
        <div className="rounded-lg bg-[#F8FAFE] p-4 text-[12px]">
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Amount in words</div>
          <div className="mt-1 font-medium text-[#172B55]">{amountInWords(i.net_amount)}</div>
          {i.balance > 0 ? <div className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800">Outstanding balance {INR(i.balance)} — please pay by {i.due_date}.</div>
            : <div className="mt-2 rounded-md bg-emerald-50 px-3 py-2 text-[11.5px] text-emerald-700">Paid in full — thank you.</div>}
        </div>
        <div className="space-y-1 text-[12.5px]">
          <div className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">Net amount</span><span className="font-medium tabular-nums text-[#172B55]">{INR(i.net_amount)}</span></div>
          <div className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">Received</span><span className="font-medium tabular-nums text-[#172B55]">{INR(i.paid_amount)}</span></div>
          <div className="flex justify-between py-1"><span className="text-slate-500">Balance due</span><span className={cn("text-[15px] font-bold tabular-nums", i.balance > 0 ? "text-red-600" : "text-emerald-700")}>{INR(i.balance)}</span></div>
        </div>
      </div>
      {/* Signature area + e-document clause — the shared print standard (user
          request, from the reference invoice design): four ruled signatory slots
          with role subtitles, then the e-invoice footer. */}
      <DocSignatures slots={[
        { label: "Prepared by", sub: "Finance Officer" },
        { label: "Verified by", sub: "Accountant" },
        { label: "Approved by", sub: "Principal" },
        { label: "Received by", sub: "Parent / Guardian" },
      ]} note="School seal and signatures are applied at issue; payments already recorded are reflected above." />
      <DocFooter note={`Computer-generated e-invoice of ${sc.name} (${sc.code}) — does not require a physical signature or seal to be valid. Generated ${new Date().toLocaleString(NLOC())}.`} />
    </DocPage>
  );
}

export function InvoicePreviewButton({ id, label = "Preview" }: { id: number; label?: string }) {
  const [busy, setBusy] = React.useState(false);
  const [preview, setPreview] = React.useState<{ title: string; meta: string[]; pages: React.ReactNode[] } | null>(null);
  const open = async () => {
    setBusy(true);
    try {
      const d = await api<any>(`/api/finance/invoice/${id}/detail`);
      setPreview({
        title: `Fee invoice ${d.invoice.invoice_no} — ${d.student.name}`,
        meta: [d.student.grade + " · " + d.student.section, d.invoice.term, d.invoice.status],
        pages: [<InvoiceDoc key={id} d={d} />],
      });
    } catch (e: any) { window.alert(e.message); }
    setBusy(false);
  };
  return (
    <>
      <Button variant="outline" size="sm" icon={FileText} disabled={busy} onClick={open}>{busy ? "Loading…" : label}</Button>
      <DocPreview open={!!preview} onClose={() => setPreview(null)} title={preview?.title || ""} meta={preview?.meta} pages={preview?.pages || []}
        footerNote="Print / Save as PDF prints ONLY this invoice — no menus, no app chrome. Colors and the school letterhead are preserved in the PDF." />
    </>
  );
}

export function FinanceHub() {
  const n = useApp(s => s.navigate);
  const on = useFlagOn();
  return (
    <div className="space-y-5">
      <Hero title="Finance" subtitle="Fees, accounting & payroll" icon={IndianRupee} />
      {/* B25 + B07 (BNR v3): Setup Health gates onboarding; the Cashflow Matrix reads the fee sub-ledger per term */}
      <HubCards name="finance">
        <ModuleCard title="Money Command Center" description="Money in/out, Money Map, budget health, decisions & audit readiness" icon={Wallet} badge="NEW" onClick={() => n("finance", "command-center")} tint="bg-violet-50 text-lx-ai" />
        <ModuleCard title="Payout Desk" description={`Search payee → request → pay → invoice → notify (auto-approve ≤ ${CUR()}5,000)`} icon={IndianRupee} badge="NEW" onClick={() => n("finance", "payout")} tint="bg-emerald-50 text-lx-positive" />
        <ModuleCard title="Fee Management" description="Collections, invoice desk, reminders, add-ons & defaulters" icon={IndianRupee} cta="Create invoice" onClick={() => n("finance", "fee")} />
        <ModuleCard title="Bank & Cash" description="Balances, ledgers, fund transfers & day-sheet close with cash tally" icon={Landmark} badge="NEW" onClick={() => n("finance", "bnr-bank", undefined, "Bank & Cash")} tint="bg-cyan-50 text-cyan-700" />
        <ModuleCard title="Expenses & Payments" description="Payment vouchers, vendor payments, revision & cancellation trails" icon={Wallet} badge="NEW" onClick={() => n("finance", "bnr-expenses", undefined, "Expenses & Payments")} tint="bg-amber-50 text-amber-700" />
        <ModuleCard title="Scholarships & Grants" description="Programs, eligibility, approvals & disbursements" icon={Sparkles} onClick={() => n("finance", "scholarships")} tint="bg-emerald-50 text-lx-positive" />
        <ModuleCard title="Accounting Management" description="Vouchers, ledger, accounts, bank reconciliation and cost centers" icon={BookOpenCheck} onClick={() => n("finance", "accounting")} />
        <ModuleCard title="Financial Planning" description="Budget lines, expense approvals, vendors, funds & reimbursements" icon={PiggyBank} onClick={() => n("finance", "planning")} />
        <ModuleCard title="Payroll & Payslips" description="Monthly runs, disbursements and staff portal" icon={Wallet} onClick={() => n("finance", "payroll")} />
        <ModuleCard title="Online Payments" description="Payment links, gateway transactions, reconciliation & receipts" icon={CreditCard} onClick={() => n("finance", "gateway", undefined, "Online Payments")} />
        <ModuleCard title="Report Centre" description="Day/week/month/term/FY reports, PDF · Excel · CSV, Board Audit Pack" icon={FileText} badge="NEW" onClick={() => n("finance", "reports")} tint="bg-cyan-50 text-cyan-700" />
        {on("store") && <ModuleCard title="Procurement & Purchase" description="Indents with budget check, purchase orders, GRNs, vendor bills, three-way match and stocktake" icon={PackageIco} onClick={() => n("finance", "procurement", undefined, "Procurement & Purchase")} />}
        {on("budget") && <ModuleCard title="Budget & Board Studio" description="Budget cycles, department proposals vs actuals, what-if scenarios, KPI scorecard and Board Packs" icon={PieChartIco} onClick={() => n("finance", "budget", undefined, "Budget & Board Studio")} />}
        {on("donations") && <ModuleCard title="Donations & Alumni" description="Donors, campaigns, restricted funds with utilisation certificates, pledges and alumni" icon={HeartIco} onClick={() => n("finance", "donations", undefined, "Donations & Alumni")} />}
        {on("events") && <ModuleCard title="Event & Project Accounts" description="Event budgets, participant fees and consent, expenses with approvals and one-click event P&L" icon={PartyIco} onClick={() => n("finance", "events", undefined, "Event & Project Accounts")} />}
      </HubCards>
      {/* B25 + B07 (BNR v3): Setup Health and the per-term Cashflow Matrix, below the module cards */}
      <BnrSetupHealthPanel />
      <BnrCashflowMatrixPanel />
    </div>
  );
}

/* ================= FEE MANAGEMENT ================= */
// Seven sections instead of sixteen flat tabs. Old deep links (?tab=collect,
// ?tab=receipts …) still land on the right section.
const FEE_SECTIONS: { key: string; label: string; icon: any; tabs: { key: string; label: string }[] }[] = [
  { key: "overview", label: "Overview", icon: Gauge, tabs: [] },
  { key: "collect", label: "Collect", icon: IndianRupee, tabs: [{ key: "accounts", label: "Student accounts" }, { key: "collect", label: "Counter desk" }, { key: "receipts", label: "Receipts" }, { key: "dayend", label: "Day-end close" }] },
  { key: "recover", label: "Recover dues", icon: ShieldAlert, tabs: [{ key: "risk", label: "Defaulter risk" }, { key: "reminders", label: "Reminder automation" }, { key: "fines", label: "Late fees" }] },
  { key: "billing", label: "Billing", icon: FileText, tabs: [{ key: "invoices", label: "Invoices" }, { key: "generate", label: "Generate invoices" }, { key: "assignment", label: "Fee assignment" }, { key: "instalments", label: "Instalment plans" }, { key: "addons", label: "Add-on items" }] },
  { key: "approvals", label: "Approvals", icon: CheckCircle2, tabs: [{ key: "inbox", label: "Inbox" }, { key: "concessions", label: "Concessions" }, { key: "refunds", label: "Refunds" }, { key: "proposals", label: "Proposal history" }] },
  { key: "setup", label: "Setup", icon: Settings2, tabs: [{ key: "structures", label: "Fee structures" }, { key: "rules", label: "Fee rules" }] },
  { key: "insights", label: "Reports", icon: BarChart3, tabs: [{ key: "reports", label: "Fee reports" }, { key: "simulator", label: "What-if simulator" }] },
];
const LEGACY_TAB: Record<string, string> = { collections: "invoices", defaulters: "risk", "ai-defaulters": "risk" };
function feeSectionOf(tab: string) {
  const t = LEGACY_TAB[tab] || tab;
  const sec = FEE_SECTIONS.find(s => s.key === t || s.tabs.some(x => x.key === t));
  return sec ? { section: sec.key, tab: sec.tabs.some(x => x.key === t) ? t : sec.tabs[0]?.key || "" } : { section: "overview", tab: "" };
}

export function FeeManagement({ params }: { params?: Record<string, any> }) {
  const init = feeSectionOf(typeof params?.tab === "string" ? params.tab : "overview");
  const [section, setSection] = React.useState(init.section);
  const [tab, setTab] = React.useState(init.tab);
  React.useEffect(() => { if (typeof params?.tab === "string") { const x = feeSectionOf(params.tab); setSection(x.section); setTab(x.tab); } }, [params?.tab]);
  const [term, setTerm] = React.useState("");
  const dash = useApi<any>(`/api/fee-account/dashboard${term ? `?term=${encodeURIComponent(term)}` : ""}`, [term]);
  const legacy = useApi<any>("/api/finance/fee/overview");
  const go = (s: string, t?: string) => { const sec = FEE_SECTIONS.find(x => x.key === s)!; setSection(s); setTab(t || sec.tabs[0]?.key || ""); };
  const sec = FEE_SECTIONS.find(s => s.key === section)!;
  const refresh = () => dash.reload();
  const approvals = dash.data?.kpis?.approvals || 0;
  return (
    <div className="space-y-4">
      <Hero title="Fee Management" icon={IndianRupee}
        subtitle="Bill, collect, recover and approve — one student fee account behind every screen, posted to the ledger as it happens"
        action={<div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={Search} onClick={() => go("collect", "accounts")}>Find a student</Button>
          <Button size="sm" variant="outline" icon={BellRing} onClick={() => go("recover", "reminders")}>Reminders</Button>
          <Button size="sm" variant="primary" icon={FileText} onClick={() => go("billing", "generate")}>Generate invoices</Button>
        </div>} />
      <FeeKpis d={dash.data} />
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-lx-border bg-white p-1.5" role="tablist" aria-label="Fee sections">
        {FEE_SECTIONS.map(s => (
          <button key={s.key} role="tab" aria-selected={section === s.key} onClick={() => go(s.key)}
            className={cn("inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12.5px] font-semibold transition-colors", section === s.key ? "bg-lx-primary text-white shadow" : "text-lx-navy hover:bg-lx-soft")}>
            <s.icon className="h-4 w-4" />{s.label}
            {s.key === "approvals" && approvals > 0 && <span className={cn("rounded-full px-1.5 text-[10.5px] font-bold", section === s.key ? "bg-white text-lx-primary" : "bg-red-500 text-white")}>{approvals}</span>}
          </button>
        ))}
      </div>
      {sec.tabs.length > 0 && <TabBar value={tab} onChange={setTab} tabs={sec.tabs} />}

      {section === "overview" && (dash.error && !dash.data ? <ErrorState message={dash.error} onRetry={dash.reload} /> : <FeeOverview d={dash.data} term={term} setTerm={setTerm} go={go} />)}

      {section === "collect" && tab === "accounts" && <FeeAccountFinder initialId={params?.student_id ? Number(params.student_id) : undefined} />}
      {section === "collect" && tab === "collect" && (
        <BnrCollectDesk routeHolder={params?.holder_type && params?.holder_id ? { type: String(params.holder_type), id: Number(params.holder_id) } : undefined} />
      )}
      {section === "collect" && tab === "receipts" && <BnrReceiptsTab />}
      {section === "collect" && tab === "dayend" && <DayEndCloseTab />}

      {section === "recover" && tab === "risk" && <RiskBoard />}
      {section === "recover" && tab === "reminders" && <ReminderAutomation />}
      {section === "recover" && tab === "fines" && <LateFines onChanged={refresh} />}

      {section === "billing" && tab === "invoices" && <CollectionsTab />}
      {section === "billing" && tab === "generate" && <GenerateWizard onDone={refresh} />}
      {section === "billing" && tab === "assignment" && <BnrFeeAssignmentTab />}
      {section === "billing" && tab === "instalments" && <InstalmentsTab />}
      {section === "billing" && tab === "addons" && <AddOnItemsTab />}

      {section === "approvals" && tab === "inbox" && <FeeApprovals onChanged={refresh} />}
      {section === "approvals" && tab === "concessions" && <ConcessionsTab />}
      {section === "approvals" && tab === "refunds" && <RefundsTab />}
      {section === "approvals" && tab === "proposals" && <ProposalsTab />}

      {section === "setup" && tab === "structures" && <StructuresTab structures={legacy.data?.structures} heads={legacy.data?.heads} onChanged={legacy.reload} />}
      {section === "setup" && tab === "rules" && <FeeRulesSettings />}

      {section === "insights" && tab === "reports" && <FeeReports />}
      {section === "insights" && tab === "simulator" && <FeeSimulator />}
    </div>
  );
}

function CollectionsTab() {
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState("");
  const [search, setSearch] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/finance/fee/invoices?page=${page}&limit=15&status=${status}&search=${encodeURIComponent(search)}`, [page, status, search]);
  const navigate = useApp(s => s.navigate);
  return (
    <Panel title="Collections" subtitle="Latest invoices with payment status"
      actions={<>
        <SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="Invoice / student…" className="w-52" />
        <Select value={status} onChange={v => { setStatus(v); setPage(1); }} placeholder="All statuses" options={["Paid", "Partial", "Overdue", "Issued"].map(s => ({ value: s, label: s }))} />
      </>}>
      {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          <DataTable rows={data?.invoices || []} columns={[
            { key: "invoice_no", label: "Invoice" },
            { key: "student", label: "Student", render: r => <span className="font-medium">{r.student}<span className="block text-[11px] text-slate-400">{r.admission_no} · {r.grade}</span></span> },
            { key: "term", label: "Term" },
            { key: "net_amount", label: "Net", render: r => INR(r.net_amount) },
            { key: "paid_amount", label: "Paid", render: r => INR(r.paid_amount) },
            { key: "balance", label: "Balance", render: r => <span className={r.balance > 0 ? "font-semibold text-lx-attention" : ""}>{INR(r.balance)}</span> },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "act", label: "", render: r => <Button size="sm" variant="soft" onClick={() => navigate("finance", "collect-student", { id: r.student_id }, r.student)}>Open account</Button> },
          ]} empty={<EmptyState title="No invoices match" />} />
          <div className="mt-3"><Pager page={page} total={data?.total || 0} limit={15} onPage={setPage} unit="invoices" /></div>
        </>
      )}
    </Panel>
  );
}

function CollectDesk() {
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<any[]>([]);
  const [selected, setSelected] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api<any>(`/api/students?search=${encodeURIComponent(q)}&limit=8`).then(r => setResults(r.students)).catch(() => { }), 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <Panel title="Collect Fee" subtitle="Search a student to open their collection desk"
      actions={<SearchInput value={q} onChange={setQ} placeholder="Search name, admission no, student code…" className="w-72" />}>
      {results.length > 0 && !selected && (
        <div className="mb-3 grid gap-1.5">
          {results.map(r => (
            <button key={r.id} onClick={() => setSelected(r.id)} className="flex items-center justify-between rounded-xl border border-lx-border px-3.5 py-2.5 text-left hover:border-lx-primary hover:bg-lx-selected/40">
              <span><span className="text-[13px] font-semibold text-lx-navy">{r.name}</span><span className="ml-2 text-[11.5px] text-slate-400">{r.admission_no} · {r.grade} {r.section}</span></span>
              <span className="text-[12px] font-semibold text-lx-primary">Open desk →</span>
            </button>
          ))}
        </div>
      )}
      {selected ? <StudentFeeDesk id={selected} onBack={() => { setSelected(null); setQ(""); }} /> :
        <EmptyState title="Switch student" description="Use the search above to switch between student fee accounts. The desk shows family details, fee position, invoices, receipts and open proposals." icon={Search} />}
    </Panel>
  );
}

export function StudentFeeDesk({ id, onBack }: { id: number; onBack?: () => void }) {
  const { data, loading, error, reload } = useApi<any>(`/api/finance/fee/student/${id}`);
  const [collect, setCollect] = React.useState<any>(null);
  const [amount, setAmount] = React.useState("");
  const [mode, setMode] = React.useState("Online");
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [sellOpen, setSellOpen] = React.useState(false);
  const [concOpen, setConcOpen] = React.useState(false);
  const [ecaOpen, setEcaOpen] = React.useState(false);
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const s = data?.student || {}, pos = data?.position || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lx-selected text-[13px] font-bold text-lx-primary">{s.name?.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
          <div>
            <h2 className="text-[16px] font-bold text-lx-navy">{s.name}</h2>
            <div className="flex items-center gap-2 text-[12.5px] text-lx-ink">{s.admission_no} · {s.grade} {s.section} · Roll {s.roll_no}
              <StatusChip status={pos.outstanding <= 0 ? "Paid" : "Partial"} />{pos.outstanding <= 0 && <span className="text-[11.5px] font-semibold text-lx-positive">Paid in full</span>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {onBack && <Button variant="outline" onClick={onBack}>Switch student</Button>}
          <Button variant="primary" onClick={() => { const inv = (data?.invoices || []).find((i: any) => i.balance > 0); if (!inv) { setErr("No outstanding invoice to collect against."); return; } setCollect(inv); setAmount(String(inv.balance)); setErr(""); }}>Collect fee</Button>
          <Button variant="outline" onClick={() => setSellOpen(true)}>Sell item</Button>
          <Button variant="outline" onClick={() => { setConcOpen(true); setErr(""); }}>Apply concession</Button>
          <Button variant="outline" icon={Sparkles} onClick={() => { setEcaOpen(true); setErr(""); }}>Extracurricular Activities</Button>
          <Button variant="outline" icon={BellRing} onClick={async () => { const inv = (data?.invoices || []).find((i: any) => i.balance > 0); if (!inv) { setMsg("Nothing outstanding — no reminder needed."); return; } await api("/api/finance/fee/remind", { method: "POST", body: JSON.stringify({ invoice_id: inv.id }) }); setMsg("Overdue reminder sent (email + WhatsApp, consent-checked)."); reload(); }}>Overdue reminder</Button>
        </div>
      </div>
      {msg && <Banner tone="info">{msg}</Banner>}
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Student & Family">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
            {[["Class", `${s.grade} · ${s.section}`], ["Roll no", s.roll_no], ["Guardian", s.guardian], ["Phone", s.guardian_phone], ["Email", s.guardian_email]].map(([kk, v]) => (
              <div key={kk as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt><dd className="text-lx-navy">{(v as string) || "—"}</dd></div>
            ))}
          </dl>
        </Panel>
        <Panel title="Fee Position">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
            {[["Total billed", INR(pos.billed)], ["Received", INR(pos.received)], ["Outstanding", INR(pos.outstanding)], ["Reminders sent", pos.reminders ?? 0]].map(([kk, v]) => (
              <div key={kk as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt><dd className="font-semibold text-lx-navy">{v as string}</dd></div>
            ))}
          </dl>
        </Panel>
      </div>
      <Panel title="Invoices" subtitle="Every invoice previews as a print-ready A4 document">
        <DataTable rows={data?.invoices || []} columns={[
          { key: "invoice_no", label: "Invoice" }, { key: "term", label: "Term" },
          { key: "net_amount", label: "Net", render: r => INR(r.net_amount) },
          { key: "paid_amount", label: "Paid", render: r => INR(r.paid_amount) },
          { key: "balance", label: "Balance", render: r => INR(r.balance) },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          { key: "doc", label: "", render: r => <InvoicePreviewButton id={r.id} label="Preview" /> },
        ]} empty={<EmptyState title="No invoices" />} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Payments / Receipts">
          <DataTable rows={data?.payments || []} columns={[
            { key: "receipt_no", label: "Receipt" }, { key: "amount", label: "Amount", render: r => INR(r.amount) },
            { key: "mode", label: "Mode" }, { key: "paid_at", label: "Date", render: r => r.paid_at?.slice(0, 10) },
          ]} empty={<EmptyState title="No payments yet" />} />
        </Panel>
        <Panel title="Open Proposals">
          <DataTable rows={data?.proposals || []} columns={[
            { key: "proposal_no", label: "Proposal" }, { key: "kind", label: "Kind" },
            { key: "amount", label: "Amount", render: r => INR(r.amount) },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          ]} empty={<EmptyState title="No proposals" />} />
        </Panel>
      </div>
      {/* Finance v2 read model: add-ons, concessions, instalments, refunds + single fee ledger */}
      <StudentFeeV2Panels studentId={id} />
      <SellItemModal studentId={id} open={sellOpen} onClose={() => setSellOpen(false)} onDone={() => { setMsg("Sale completed — invoice + receipt generated and the ledger updated."); reload(); }} />
      {/* Extracurricular Activities: apply → collect the fee → the student is
          allotted to the activity group; the fee lands in the Other Activities
          Income register (Report Centre — never the govt-submitted reports).
          No desk reload here by design: ECA money never touches this desk's
          invoices/payments, and a reload would unmount the modal mid-flow. */}
      <EcaCollectModal studentId={id} open={ecaOpen} onClose={() => setEcaOpen(false)} onDone={m => { setMsg(m || ""); }} />
      <ApplyConcessionModal studentId={id} open={concOpen} onClose={() => setConcOpen(false)} onDone={() => { setMsg("Concession proposed — awaiting human approval (see Fee Management → Concessions)."); reload(); }} />
      <Modal open={!!collect} onClose={() => setCollect(null)} title="Collect fee" eyebrow={collect?.invoice_no}
        footer={<><Button variant="outline" onClick={() => setCollect(null)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            setErr("");
            try { const r = await api<any>("/api/finance/fee/collect", { method: "POST", body: JSON.stringify({ invoice_id: collect.id, amount: Number(amount), mode }) }); setMsg(`Payment recorded — receipt ${r.receipt_no}. Balance ${INR(r.balance)}.`); setCollect(null); reload(); }
            catch (e: any) { setErr(e.message); }
          }}>Record payment</Button></>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label={`Amount (${CUR()})`} required hint={`Outstanding balance: ${INR(collect?.balance)}`}>
            <input type="number" className={inputCls} value={amount} onChange={e => setAmount(e.target.value)} /></Field>
          <Field label="Mode" required>
            <select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>
              {["Online", "UPI", "Bank Transfer", "Cheque", "Cash"].map(m => <option key={m}>{m}</option>)}
            </select></Field>
        </div>
        <p className="mt-3 text-[11.5px] text-slate-400">Payments are idempotent per receipt; the invoice balance updates only after this recorded payment.</p>
      </Modal>
    </div>
  );
}

function ProposalsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/fee/proposals");
  const [view, setView] = React.useState<any>(null);
  const [deciding, setDeciding] = React.useState<any>(null);
  const [note, setNote] = React.useState("");
  const [err, setErr] = React.useState("");
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const pending = (data?.proposals || []).filter((p: any) => p.status === "Pending");
  return (
    <div className="space-y-3">
      <Banner tone="warn" title="Finance Agent cannot apply these itself!">
        You must approve or decline each proposal — every decision is logged with your name. AI/finance agents may recommend but never commit a concession or waiver (separation of duties).
      </Banner>
      <Panel title={`Proposals (${pending.length} pending)`}>
        <DataTable rows={data?.proposals || []} columns={[
          { key: "proposal_no", label: "Proposal" },
          { key: "kind", label: "Type", render: r => <span className="font-medium">{r.kind}</span> },
          { key: "amount", label: "Amount", render: r => INR(r.amount) },
          { key: "student", label: "Student", render: r => <span>{r.student}<span className="block text-[11px] text-slate-400">{r.admission_no} · {r.grade}</span></span> },
          { key: "reason", label: "Rationale", render: r => <span className="line-clamp-2 max-w-[240px] text-[11.5px]">{r.reason}</span> },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          { key: "act", label: "Actions", className: "text-right", render: r => r.status === "Pending" ? (
            <div className="flex justify-end gap-1.5">
              <Button size="sm" variant="outline" icon={Eye} onClick={() => setView(r)}>View</Button>
              <Button size="sm" variant="dangerOutline" icon={ThumbsDown} onClick={() => { setDeciding({ ...r, decision: "Declined" }); setNote(""); setErr(""); }}>Decline</Button>
              <Button size="sm" variant="primary" icon={ThumbsUp} onClick={() => { setDeciding({ ...r, decision: "Approved" }); setNote(""); setErr(""); }}>Approve</Button>
            </div>) : <span className="text-[11.5px] text-slate-400">{r.decided_by} · {r.decided_at?.slice(0, 10)}</span> },
        ]} empty={<EmptyState title="No proposals" description="Proposals raised from the collection desk or the AI defaulter scan appear here." />} />
      </Panel>
      <Modal open={!!view} onClose={() => setView(null)} title={`${view?.kind} — ${view?.proposal_no}`} eyebrow="Proposal detail"
        footer={<Button variant="primary" onClick={() => setView(null)}>Close</Button>}>
        <dl className="grid grid-cols-2 gap-4 text-[12.5px]">
          {[["Student", `${view?.student} (${view?.grade})`], ["Amount", INR(view?.amount)], ["Raised by", view?.created_by], ["Reason", view?.reason], ["Status", view?.status], ["Impact on receivable", `−${INR(view?.amount)} once approved`]].map(([kk, v]) => (
            <div key={kk as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt><dd className="text-lx-navy">{(v as string) || "—"}</dd></div>
          ))}
        </dl>
      </Modal>
      <Modal open={!!deciding} onClose={() => setDeciding(null)} title={`${deciding?.decision === "Approved" ? "Approve" : "Decline"} proposal`} eyebrow={deciding?.proposal_no}
        footer={<>
          <Button variant="outline" onClick={() => setDeciding(null)}>Cancel</Button>
          <Button variant={deciding?.decision === "Approved" ? "primary" : "danger"} onClick={async () => {
            setErr("");
            try { await api(`/api/finance/fee/proposals/${deciding.id}/decision`, { method: "POST", body: JSON.stringify({ decision: deciding.decision === "Approved" ? "approve" : "decline", note }) }); setDeciding(null); reload(); }
            catch (e: any) { setErr(e.message); }
          }}>{deciding?.decision === "Approved" ? "Approve" : "Decline"}</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <p className="text-[13px] text-lx-ink">{deciding?.decision === "Approved"
          ? "Approving applies one atomic ledger adjustment to the oldest unpaid invoice and posts an audit trail. This cannot be undone silently."
          : "Declining closes the proposal with your recorded reason."}</p>
        <div className="mt-3"><Field label="Decision note" required hint="Recorded with your name and timestamp."><textarea rows={2} className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></Field></div>
      </Modal>
    </div>
  );
}

function InvoicesTab() {
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState("");
  const [q, setQ] = React.useState("");
  const qs = [`page=${page}`, `limit=15`, status && `status=${encodeURIComponent(status)}`, q && `search=${encodeURIComponent(q)}`].filter(Boolean).join("&");
  const { data, loading, error } = useApi<any>(`/api/finance/fee/invoices?${qs}`, [page, status, q]);
  return (
    <Panel title="Invoices" subtitle="Search, filter and preview any invoice as a print-ready A4 document"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Invoice no, student…" className="w-60" />
          <Select value={status} onChange={v => { setStatus(v); setPage(1); }} placeholder="All statuses" options={["Paid", "Partial", "Overdue"].map(s => ({ value: s, label: s }))} />
        </div>
      }>
      {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} /> : (
        <>
          <DataTable rows={data?.invoices || []} columns={[
            { key: "invoice_no", label: "Invoice", render: r => <span className="font-mono text-[11.5px]">{r.invoice_no}</span> }, { key: "student", label: "Student", render: r => <span className="font-medium">{r.student}</span> }, { key: "term", label: "Term" },
            { key: "net_amount", label: "Net", render: r => INR(r.net_amount) }, { key: "balance", label: "Balance", render: r => INR(r.balance) },
            { key: "due_date", label: "Due" }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "doc", label: "", render: r => <InvoicePreviewButton id={r.id} label="Preview" /> },
          ]} />
          <div className="mt-3"><Pager page={page} total={data?.total || 0} limit={15} onPage={setPage} unit="invoices" /></div>
        </>
      )}
    </Panel>
  );
}

function StructuresTab({ structures, heads, onChanged }: { structures?: any[]; heads?: any[]; onChanged: () => void }) {
  const [sub, setSub] = React.useState("structures");
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<any>({ academic_year: "2026-27", board: "CBSE", grade_id: "", name: "", term: "Term 1", billing_percent: 100, late_fee_per_day: 50, heads: [{ head_id: "", amount: "" }] });
  const [err, setErr] = React.useState(""); const [msg, setMsg] = React.useState("");
  const gradesQ = useApi<any>("/api/academics/grades");
  return (
    <div className="space-y-3">
      <TabBar value={sub} onChange={setSub} tabs={[
        { key: "structures", label: "Structures" }, { key: "fee-heads", label: "Fee Heads" }, { key: "discounts", label: "Discounts" },
      ]} />
      {sub === "fee-heads" && <BnrFeeHeadsTab />}
      {sub === "discounts" && <BnrDiscountsTab />}
      {sub === "structures" && (<>
      <Panel title="Fee Structures" actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => setOpen(true)}>Add Fee Structure</Button>}>
        <DataTable rows={structures || []} columns={[
          { key: "name", label: "Structure", render: r => <span className="font-medium">{r.name}</span> },
          { key: "grade", label: "Grade" }, { key: "term", label: "Term" },
          { key: "total", label: "Total", render: r => INR(r.total) },
          { key: "billing_percent", label: "Billing %", render: r => `${r.billing_percent}%` },
          { key: "late_fee_per_day", label: "Late fee/day", render: r => INR(r.late_fee_per_day) },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ]} empty={<EmptyState title="No fee structures" />} />
      </Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Add Fee Structure"
        footer={<>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            setErr(""); setMsg("");
            try {
              const r = await api<any>("/api/finance/fee/structures", { method: "POST", body: JSON.stringify({ ...form, grade_id: Number(form.grade_id), heads: form.heads.filter((h: any) => h.head_id && h.amount).map((h: any) => ({ head_id: Number(h.head_id), amount: Number(h.amount) })) }) });
              setMsg(r.note); onChanged(); setTimeout(() => { setMsg(""); setOpen(false); }, 1800);
            } catch (e: any) { setErr(e.message); }
          }}>Save Structure</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        {msg && <Banner tone="info">{msg}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Academic Year" required><input className={inputCls} value={form.academic_year} onChange={e => setForm({ ...form, academic_year: e.target.value })} /></Field>
          <Field label="Board"><select className={inputCls} value={form.board} onChange={e => setForm({ ...form, board: e.target.value })}><option>CBSE</option></select></Field>
          <Field label="Grade" required>
            <select className={inputCls} value={form.grade_id} onChange={e => setForm({ ...form, grade_id: e.target.value })}>
              <option value="">Select…</option>
              {(gradesQ.data?.grades || []).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select></Field>
          <Field label="Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. G3 Term 1 2026-27" /></Field>
          <Field label="Term" required><select className={inputCls} value={form.term} onChange={e => setForm({ ...form, term: e.target.value })}><option>Term 1</option><option>Term 2</option><option>Term 3</option></select></Field>
          <Field label={`Late fee / day (${CUR()})`}><input type="number" className={inputCls} value={form.late_fee_per_day} onChange={e => setForm({ ...form, late_fee_per_day: e.target.value })} /></Field>
        </div>
        <div className="mt-3 space-y-2">
          <div className="text-[12px] font-semibold text-lx-navy">Fee heads</div>
          {form.heads.map((h: any, i: number) => (
            <div key={i} className="flex items-center gap-2">
              <select className={inputCls} value={h.head_id} onChange={e => { const heads2 = [...form.heads]; heads2[i] = { ...h, head_id: e.target.value }; setForm({ ...form, heads: heads2 }); }} aria-label="Fee head">
                <option value="">Select head…</option>
                {(heads || []).map((hd: any) => <option key={hd.id} value={hd.id}>{hd.name} ({hd.code})</option>)}
              </select>
              <input type="number" className={inputCls} placeholder="Amount" value={h.amount} onChange={e => { const heads2 = [...form.heads]; heads2[i] = { ...h, amount: e.target.value }; setForm({ ...form, heads: heads2 }); }} aria-label="Amount" />
              {form.heads.length > 1 && <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, heads: form.heads.filter((_: any, j: number) => j !== i) })}>Remove</Button>}
            </div>
          ))}
          <div className="flex items-center justify-between">
            <Button variant="soft" size="sm" icon={Plus} onClick={() => setForm({ ...form, heads: [...form.heads, { head_id: "", amount: "" }] })}>+ Add head</Button>
            <div className="text-[13px] font-semibold text-lx-navy">Total: {INR(form.heads.reduce((t: number, h: any) => t + (Number(h.amount) || 0), 0))}</div>
          </div>
          <Field label="Billing %"><input type="number" className={inputCls} value={form.billing_percent} onChange={e => setForm({ ...form, billing_percent: e.target.value })} /></Field>
          <p className="text-[11.5px] text-slate-400">Saving a structure does NOT generate invoices — use Generate Invoices when ready.</p>
        </div>
      </Modal>
      </>)}
    </div>
  );
}

/* ================= FINANCIAL PLANNING ================= */
export function FinancialPlanning() {
  const navigateFM = useApp(s => s.navigate);
  const [tab, setTab] = React.useState("cockpit");
  const { data, loading, error, reload } = useApi<any>("/api/finance/planning");
  const v2 = useApi<any>("/api/finance/v2/overview");
  const [budOpen, setBudOpen] = React.useState(false);
  const [trfOpen, setTrfOpen] = React.useState(false);
  const [venOpen, setVenOpen] = React.useState(false);
  const [poOpen, setPoOpen] = React.useState(false);
  const [ledgerId, setLedgerId] = React.useState<number | null>(null);
  const [msg, setMsg] = React.useState("");
  const k = data?.kpis || {};
  const budgets = v2.data?.budgets || data?.budgets || [];
  return (
    <div className="space-y-4">
      <Hero title="Financial Management" icon={PiggyBank} subtitle="FY 2026-27 · budgets vs actual, spend approvals, receipts, P&L, cash flow, vendors and designated funds"
        action={<div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={PiggyBank} onClick={() => setBudOpen(true)}>Budget line</Button>
          <Button size="sm" variant="outline" icon={Landmark} onClick={() => setVenOpen(true)}>Vendor</Button>
          <Button size="sm" variant="outline" icon={FileText} onClick={() => setPoOpen(true)}>Issue PO</Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => navigateFM("finance", "payout")}>Payout Desk</Button>
        </div>} />
      {msg && <Banner tone="info">{msg}</Banner>}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-6">
        <KpiCard label="Budget Lines" value={k.budgetLines ?? "—"} icon={PiggyBank} />
        <KpiCard label="Pending Expenses" value={k.pendingExpenses ?? "—"} icon={AlertTriangle} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Vendors Registered" value={k.vendors ?? "—"} icon={Landmark} tone="bg-cyan-50 text-cyan-700" />
        <KpiCard label="Active Funds" value={k.activeFunds ?? "—"} icon={Wallet} />
        <KpiCard label="Net Profit (YTD)" value={<span className={k.netProfitYtd < 0 ? "text-red-600" : ""}>{INR(k.netProfitYtd)}</span>} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Approved Spend" value={INR(k.approvedSpend)} icon={IndianRupee} tone="bg-violet-50 text-lx-ai" />
      </div>
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "cockpit", label: "Cockpit" }, { key: "payout", label: "Payout Desk" }, { key: "budget", label: "Budget vs Actual" },
        { key: "expenses", label: "Expense Approvals" }, { key: "receipts", label: "Receipts & Settlement" },
        { key: "reimbursements", label: "Reimbursements" }, { key: "pl", label: "P&L Statement" }, { key: "cash", label: "Cash Flow" },
        { key: "vendors", label: "Vendors & POs" }, { key: "funds", label: "Designated Funds" },
      ]} />
      {tab === "payout" && <PayoutDeskView />}
      {tab === "expenses" && <ApprovalInboxTab />}
      {tab === "receipts" && <ReceiptsSettlementTab />}
      {tab === "reimbursements" && <ReimbursementsTab />}
      {tab !== "payout" && tab !== "expenses" && tab !== "receipts" && tab !== "reimbursements" && (loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {tab === "cockpit" && (
            <div className="space-y-4">
              <TodayStrip today={v2.data?.today} />
              <Panel title="Departmental Budget Snapshot" subtitle="Remaining = allocated − committed − actual; every approval and payment moves it live">
                <BudgetTableV2 budgets={budgets} onLedger={setLedgerId} />
              </Panel>
            </div>
          )}
          {tab === "budget" && (
            <Panel title="Budget vs Actual" subtitle="Committed = approved but not yet paid · transfers create paired movements, never edits"
              actions={<Button size="sm" variant="outline" icon={Scale} onClick={() => setTrfOpen(true)}>Transfer</Button>}>
              <BudgetTableV2 budgets={budgets} onLedger={setLedgerId} />
            </Panel>
          )}
          {tab === "pl" && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Income">
                <DataTable rows={data?.pnl?.income || []} columns={[
                  { key: "name", label: "Account" }, { key: "credit", label: "Amount", render: r => INR(r.credit) },
                ]} />
                <div className="mt-2 flex justify-between border-t border-lx-border pt-2 text-[13px] font-bold text-lx-navy"><span>Total income</span><span>{INR(data?.pnl?.totalIncome)}</span></div>
              </Panel>
              <Panel title="Operating expenses">
                <DataTable rows={data?.pnl?.expense || []} columns={[
                  { key: "name", label: "Account" }, { key: "debit", label: "Amount", render: r => INR(r.debit) },
                ]} />
                <div className="mt-2 flex justify-between border-t border-lx-border pt-2 text-[13px] font-bold text-lx-navy"><span>Total expenses</span><span>{INR(data?.pnl?.totalExpense)}</span></div>
              </Panel>
              <Panel title="Net operating profit / loss" className="lg:col-span-2">
                <div className={`text-3xl font-bold ${(data?.pnl?.net ?? 0) >= 0 ? "text-lx-positive" : "text-red-600"}`}>{INR(data?.pnl?.net)}</div>
                <p className="mt-1 text-[12px] text-slate-400">Derived from the posted ledger (chart of accounts); reconciles to vouchers.</p>
              </Panel>
            </div>
          )}
          {tab === "cash" && (
            <Panel title="Cash Flow — last 6 months">
              <div className="space-y-2">
                {(data?.cashflow || []).map((m: any) => {
                  const net = m.inflow - m.outflow;
                  return (
                    <div key={m.month} className="flex items-center gap-3 rounded-xl border border-lx-border px-4 py-2.5">
                      <span className="w-12 text-[12.5px] font-semibold text-lx-navy">{m.month}</span>
                      <div className="flex h-6 flex-1 items-center gap-1">
                        <div className="flex h-full items-center rounded-l-md bg-emerald-100" style={{ width: `${m.inflow / 5500000 * 100}%` }} title={`Inflow ${INR(m.inflow)}`} />
                        <div className="flex h-full items-center rounded-r-md bg-red-100" style={{ width: `${m.outflow / 5500000 * 100}%` }} title={`Outflow ${INR(m.outflow)}`} />
                      </div>
                      <span className={`w-24 text-right text-[12.5px] font-bold ${net >= 0 ? "text-lx-positive" : "text-red-600"}`}>{net >= 0 ? "+" : ""}{INR(net)}</span>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}
          {tab === "vendors" && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Vendors" actions={<Button size="sm" variant="outline" icon={Plus} onClick={() => setVenOpen(true)}>Create vendor</Button>}>
                <DataTable rows={data?.vendors || []} columns={[
                  { key: "name", label: "Vendor", render: r => <span className="font-medium">{r.name}</span> },
                  { key: "category", label: "Category" }, { key: "contact", label: "Contact" },
                  { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                ]} />
              </Panel>
              <Panel title="Purchase Orders" actions={<Button size="sm" variant="outline" icon={Plus} onClick={() => setPoOpen(true)}>Issue PO</Button>}>
                <DataTable rows={data?.pos || []} columns={[
                  { key: "po_no", label: "PO" }, { key: "vendor", label: "Vendor" },
                  { key: "amount", label: "Amount", render: r => INR(r.amount) },
                  { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                ]} empty={<EmptyState title="No purchase orders" />} />
              </Panel>
            </div>
          )}
          {tab === "funds" && (
            <Panel title="Designated Funds">
              <DataTable rows={data?.funds || []} columns={[
                { key: "name", label: "Fund", render: r => <span className="font-medium">{r.name}</span> },
                { key: "kind", label: "Kind" },
                { key: "allocated", label: "Allocated", render: r => INR(r.allocated) },
                { key: "spent", label: "Spent", render: r => INR(r.spent) },
                { key: "utilization", label: "Utilization %", render: r => `${r.utilization}%` },
              ]} />
            </Panel>
          )}
        </>
      ))}
      <BudgetLineModal open={budOpen} onClose={() => setBudOpen(false)} onDone={() => { setMsg("Budget line created — committed starts at zero."); v2.reload(); reload(); }} costCenters={data?.costCenters || []} />
      <BudgetTransferModal open={trfOpen} onClose={() => setTrfOpen(false)} onDone={(m) => { setMsg(m || "Transfer recorded."); v2.reload(); reload(); }} budgets={budgets} />
      <VendorModal open={venOpen} onClose={() => setVenOpen(false)} onDone={() => { setMsg("Vendor created in the master — GSTIN/PAN duplicate-checked."); reload(); }} />
      <IssuePOModal open={poOpen} onClose={() => setPoOpen(false)} onDone={() => { setMsg("PO issued with a unique number; PO, invoice and payment statuses stay separate."); reload(); }} vendors={data?.vendors || []} />
      <BudgetLedgerDrawer id={ledgerId} onClose={() => setLedgerId(null)} />
    </div>
  );
}

/* ================= PAYROLL (full engine: attendance -> LOP -> statutory -> reimbursements) ================= */
function PayrollRunWizard({ open, onClose, onCreated, defaultPeriod }: { open: boolean; onClose: () => void; onCreated: (runId: number) => void; defaultPeriod: string }) {
  const [period, setPeriod] = React.useState(defaultPeriod);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  React.useEffect(() => { if (open) { setPeriod(defaultPeriod); setErr(""); } }, [open, defaultPeriod]);
  const months = React.useMemo(() => {
    const out: string[] = [];
    const d = new Date();
    for (let i = 0; i < 6; i++) {
      const m = new Date(d.getUTCFullYear(), d.getUTCMonth() - i, 1);
      out.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`);
    }
    return out;
  }, []);
  const create = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<any>("/api/finance/payroll/runs", { method: "POST", body: JSON.stringify({ period }) });
      onCreated(r.run_id); onClose();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Payroll engine" title="Run payroll for a month"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" icon={Calculator} onClick={create} disabled={busy}>{busy ? "Computing…" : "Run attendance & compute"}</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 space-y-3">
        <Field label="Salary month" required>
          <select className={inputCls} value={period} onChange={e => setPeriod(e.target.value)}>
            {months.map(m => <option key={m} value={m}>{new Date(m + "-01").toLocaleDateString(DLOC(), { month: "long", year: "numeric" })}</option>)}
          </select>
        </Field>
        <div className="rounded-xl border border-lx-border bg-lx-soft/60 px-3.5 py-3 text-[12px] leading-relaxed text-lx-ink">
          The engine runs in this order — exactly what the school does each month:
          <ol className="ml-4 mt-1.5 list-decimal space-y-0.5">
            <li>Takes the month&apos;s <b>staff attendance register</b> (present / leave / half-day / absent)</li>
            <li>Computes <b>per-day pay</b> from the active CTC and applies <b>loss of pay</b> for unplanned absences</li>
            <li>Adds statutory deductions — <b>PF, Professional Tax, TDS</b> (old-regime slabs)</li>
            <li>Recovers active <b>loan EMIs</b> and repays approved <b>reimbursements</b></li>
            <li>Produces a full <b>preview of every payslip</b> before anything is submitted</li>
          </ol>
          Existing draft runs for the same month are recomputed; locked/approved runs are never touched.
        </div>
      </div>
    </Modal>
  );
}

function DepartmentReportDoc({ open, onClose, d }: { open: boolean; onClose: () => void; d: any }) {
  const g = d?.grand || {};
  return (
    <DocPreview open={open} onClose={onClose} title="Department-wise Salary Register"
      meta={[d?.run?.period, `${g.employees} employees`, `Net ${INR(g.net)}`]}
      footerNote="Generated by LearnX · Silver Oak High School — for the Principal / Management / Bank"
      pages={[
        <DocPage key="cover">
          <div className="flex items-start justify-between border-b-2 border-[#1D2C83] pb-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#3048B8]">Silver Oak High School</div>
              <div className="mt-1 text-[24px] font-black leading-tight text-[#172B55]">Department-wise Salary Register</div>
              <div className="mt-0.5 text-[12px] text-slate-500">Payroll period {d?.run?.period} · status {d?.run?.status}</div>
            </div>
            <div className="text-right text-[11px] text-slate-500">
              <div>Generated {new Date().toLocaleDateString(DLOC())}</div>
              <div>{g.employees} employees</div>
              <div className="font-bold text-[#172B55]">Net payable {INR(g.net)}</div>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-3 text-center">
            {[["Employees", g.employees], ["Gross", INR(g.gross)], ["Deductions", INR(g.deductions)], ["Net payable", INR(g.net)]].map(([l, v]) => (
              <div key={l as string} className="rounded-lg border border-slate-200 px-2 py-2.5">
                <div className="text-[9.5px] uppercase tracking-wide text-slate-400">{l}</div>
                <div className="text-[13px] font-bold text-[#172B55]">{v as string}</div>
              </div>
            ))}
          </div>
          <div className="mt-5">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#EDF3FF] text-left text-[10px] uppercase tracking-wide text-[#3048B8]">
                  <th className="border border-slate-200 px-2 py-2">Department</th>
                  <th className="border border-slate-200 px-2 py-2 text-right">Employees</th>
                  <th className="border border-slate-200 px-2 py-2 text-right">Gross</th>
                  <th className="border border-slate-200 px-2 py-2 text-right">Deductions</th>
                  <th className="border border-slate-200 px-2 py-2 text-right">Reimb.</th>
                  <th className="border border-slate-200 px-2 py-2 text-right">Net</th>
                </tr>
              </thead>
              <tbody>
                {(d?.departments || []).map((dep: any) => (
                  <tr key={dep.department} className="odd:bg-slate-50/50">
                    <td className="border border-slate-200 px-2 py-1.5 font-semibold text-[#172B55]">{dep.department}</td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right">{dep.totals.employees}</td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right">{INR(dep.totals.gross)}</td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right">{INR(dep.totals.deductions)}</td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right">{INR(dep.totals.reimbursements)}</td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right font-bold">{INR(dep.totals.net)}</td>
                  </tr>
                ))}
                <tr className="bg-[#EDF3FF] font-bold text-[#172B55]">
                  <td className="border border-slate-200 px-2 py-2">Grand total</td>
                  <td className="border border-slate-200 px-2 py-2 text-right">{g.employees}</td>
                  <td className="border border-slate-200 px-2 py-2 text-right">{INR(g.gross)}</td>
                  <td className="border border-slate-200 px-2 py-2 text-right">{INR(g.deductions)}</td>
                  <td className="border border-slate-200 px-2 py-2 text-right">{INR(g.reimbursements)}</td>
                  <td className="border border-slate-200 px-2 py-2 text-right">{INR(g.net)}</td>
                </tr>
              </tbody>
            </table>
            <div className="mt-2 text-[10.5px] text-slate-400">{amountInWords(g.net)}</div>
          </div>
          <div className="mt-10 grid grid-cols-3 gap-8 text-center text-[10.5px] text-slate-500">
            <div className="border-t border-slate-300 pt-1.5">Prepared by (Accounts)</div>
            <div className="border-t border-slate-300 pt-1.5">Approved by (Principal)</div>
            <div className="border-t border-slate-300 pt-1.5">Countersigned (Chairman / Board)</div>
          </div>
        </DocPage>,
        ...(d?.departments || []).map((dep: any, i: number) => (
          <DocPage key={`dep-${i}`}>
            <div className="flex items-center justify-between border-b border-slate-300 pb-2">
              <div className="text-[15px] font-black text-[#172B55]">{dep.department} — {d?.run?.period}</div>
              <div className="text-[10px] text-slate-400">{dep.totals.employees} employees · net {INR(dep.totals.net)}</div>
            </div>
            <table className="mt-3 w-full border-collapse text-[10.5px]">
              <thead>
                <tr className="bg-[#EDF3FF] text-left text-[9.5px] uppercase tracking-wide text-[#3048B8]">
                  <th className="border border-slate-200 px-1.5 py-1.5">#</th>
                  <th className="border border-slate-200 px-1.5 py-1.5">Employee</th>
                  <th className="border border-slate-200 px-1.5 py-1.5">Code</th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-right">Gross</th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-right">LOP days</th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-right">Deductions</th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-right">Reimb.</th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-right">Net pay</th>
                </tr>
              </thead>
              <tbody>
                {dep.employees.map((e: any, j: number) => (
                  <tr key={e.code + j} className="odd:bg-slate-50/50">
                    <td className="border border-slate-200 px-1.5 py-1 text-slate-400">{j + 1}</td>
                    <td className="border border-slate-200 px-1.5 py-1 font-semibold text-[#172B55]">{e.name}</td>
                    <td className="border border-slate-200 px-1.5 py-1">{e.code}</td>
                    <td className="border border-slate-200 px-1.5 py-1 text-right">{INR(e.gross)}</td>
                    <td className="border border-slate-200 px-1.5 py-1 text-right">{e.lop_days || "—"}</td>
                    <td className="border border-slate-200 px-1.5 py-1 text-right">{INR(e.deductions)}</td>
                    <td className="border border-slate-200 px-1.5 py-1 text-right">{e.reimbursement ? INR(e.reimbursement) : "—"}</td>
                    <td className="border border-slate-200 px-1.5 py-1 text-right font-bold">{INR(e.net)}</td>
                  </tr>
                ))}
                <tr className="bg-[#EDF3FF] font-bold text-[#172B55]">
                  <td colSpan={3} className="border border-slate-200 px-1.5 py-1.5">Department total</td>
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right">{INR(dep.totals.gross)}</td>
                  <td className="border border-slate-200 px-1.5 py-1.5"></td>
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right">{INR(dep.totals.deductions)}</td>
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right">{INR(dep.totals.reimbursements)}</td>
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right">{INR(dep.totals.net)}</td>
                </tr>
              </tbody>
            </table>
          </DocPage>
        )),
      ]} />
  );
}

function BankAdviceDoc({ open, onClose, d }: { open: boolean; onClose: () => void; d: any }) {
  return (
    <DocPreview open={open} onClose={onClose} title="Bank Salary Advice"
      meta={[d?.advice_no, d?.run?.period, `Total ${INR(d?.total)}`]}
      footerNote="Generated by LearnX · Silver Oak High School — to be submitted to the bank for salary credit"
      pages={[
        <DocPage key="advice">
          <div className="flex items-start justify-between border-b-2 border-[#1D2C83] pb-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#3048B8]">Silver Oak High School</div>
              <div className="mt-1 text-[24px] font-black leading-tight text-[#172B55]">Bank Salary Advice — {d?.run?.period}</div>
              <div className="mt-0.5 text-[12px] text-slate-500">Advice no. {d?.advice_no} · released {d?.released_at} by {d?.released_by}</div>
            </div>
            <div className="text-right text-[11px] text-slate-500">
              <div className="font-bold text-[#172B55]">Debit from school account</div>
              <div>{d?.school?.account}</div>
              <div>{d?.school?.name}</div>
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-[12px]">
            Please credit the following {d?.entries?.length} employee accounts with a total of <b className="text-[#172B55]">{INR(d?.total)}</b> ({amountInWords(d?.total)}).
          </div>
          <table className="mt-4 w-full border-collapse text-[10.5px]">
            <thead>
              <tr className="bg-[#EDF3FF] text-left text-[9.5px] uppercase tracking-wide text-[#3048B8]">
                <th className="border border-slate-200 px-1.5 py-1.5">#</th>
                <th className="border border-slate-200 px-1.5 py-1.5">Employee</th>
                <th className="border border-slate-200 px-1.5 py-1.5">Code</th>
                <th className="border border-slate-200 px-1.5 py-1.5">Bank</th>
                <th className="border border-slate-200 px-1.5 py-1.5">Account</th>
                <th className="border border-slate-200 px-1.5 py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(d?.entries || []).map((e: any, i: number) => (
                <tr key={e.code + i} className="odd:bg-slate-50/50">
                  <td className="border border-slate-200 px-1.5 py-1 text-slate-400">{i + 1}</td>
                  <td className="border border-slate-200 px-1.5 py-1 font-semibold text-[#172B55]">{e.name}{e.note ? <span className="block text-[9px] text-red-500">{e.note}</span> : null}</td>
                  <td className="border border-slate-200 px-1.5 py-1">{e.code}</td>
                  <td className="border border-slate-200 px-1.5 py-1">{e.bank}</td>
                  <td className="border border-slate-200 px-1.5 py-1">{e.account}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right font-bold">{INR(e.amount)}</td>
                </tr>
              ))}
              <tr className="bg-[#EDF3FF] font-bold text-[#172B55]">
                <td colSpan={5} className="border border-slate-200 px-1.5 py-2">Total to debit</td>
                <td className="border border-slate-200 px-1.5 py-2 text-right">{INR(d?.total)}</td>
              </tr>
            </tbody>
          </table>
          <div className="mt-10 grid grid-cols-2 gap-10 text-center text-[10.5px] text-slate-500">
            <div className="border-t border-slate-300 pt-1.5">Authorised signatory (School)</div>
            <div className="border-t border-slate-300 pt-1.5">Bank stamp / acknowledgment</div>
          </div>
        </DocPage>,
      ]} />
  );
}

export function PayrollView() {
  const [tab, setTab] = React.useState("runs");
  const { data, loading, error, reload } = useApi<any>("/api/finance/payroll");
  const [runId, setRunId] = React.useState<number | null>(null);
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [wizardPeriod, setWizardPeriod] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [openSlip, setOpenSlip] = React.useState<any | null>(null);
  const [deptDoc, setDeptDoc] = React.useState<any | null>(null);
  const [adviceDoc, setAdviceDoc] = React.useState<any | null>(null);
  const k = data?.kpis || {};
  const runs = data?.runs || [];
  const activeRun = runId ? runs.find((r: any) => r.id === runId) : runs[0];
  const previewQ = useApi<any>(activeRun ? `/api/finance/payroll/runs/${activeRun.id}/preview` : "/api/finance/payroll", [activeRun?.id]);
  const preview = previewQ.data;
  const adviceQ = useApi<any>(activeRun && activeRun.status === "Bank Released" ? `/api/finance/payroll/runs/${activeRun.id}/bank-advice` : "/api/finance/payroll", [activeRun?.id, activeRun?.status]);
  const t = preview?.totals || {};
  const navigate = useApp(s => s.navigate);
  const [pq, setPq] = React.useState(""); const [dept, setDept] = React.useState(""); const [pg, setPg] = React.useState(1);
  React.useEffect(() => { setPg(1); }, [activeRun?.id, pq, dept]);
  const deskQ = useApi<any>(activeRun ? `/api/payroll/desk?run_id=${activeRun.id}&q=${encodeURIComponent(pq)}&department=${encodeURIComponent(dept)}&page=${pg}` : null, [activeRun?.id, pq, dept, pg]);
  const desk = deskQ.data;
  const slipById = (id: number) => (preview?.payslips || []).find((p: any) => p.id === id);
  const act = async (path: string, note?: (r: any) => string) => {
    try {
      const r = await api<any>(path, { method: "POST" });
      setMsg(note ? note(r) : "Done.");
      reload(); previewQ.reload(); deskQ.reload();
    } catch (e: any) { setMsg(e.message); }
  };
  const decideRevision = async (id: number, decision: string) => {
    try { await api(`/api/staff/salary-revisions/${id}/decision`, { method: "POST", body: JSON.stringify({ decision }) }); toast({ title: decision === "approve" ? "Revision approved — new CTC active" : "Revision declined" }); deskQ.reload(); } catch (e: any) { toast({ title: "Could not decide", description: e.message, variant: "destructive" }); }
  };
  return (
    <div className="space-y-4">
      <Hero title="Payroll & Payslips" icon={Wallet} subtitle="Compute from attendance, CTC, loans and one-off items · approve · release to bank · payslips and statutory registers"
        action={<Button size="sm" variant="primary" icon={Plus} onClick={() => setWizardOpen(true)}>New payroll run</Button>} />
      <Panel title="Payroll runs" subtitle="Each run moves Draft → Pending approval → Approved → Released to bank">
        <div className="mb-3 grid grid-cols-2 gap-3.5 sm:grid-cols-5">
          <KpiCard label="Total Runs" value={k.totalRuns ?? "—"} icon={Wallet} />
          <KpiCard label="Finalised Runs" value={k.lockedRuns ?? "—"} icon={Lock} tone="bg-violet-50 text-lx-ai" />
          <KpiCard label="Payslips" value={k.payslips ?? "—"} icon={FileText} tone="bg-cyan-50 text-cyan-700" />
          <KpiCard label="Current Month" value={<span className="text-[15px]">{k.nextPeriod ?? "—"}</span>} icon={RefreshCw} tone="bg-emerald-50 text-lx-positive" context={k.pendingApproval ? `${k.pendingApproval} run(s) awaiting approval` : "No runs pending approval"} />
          <KpiCard label="Latest Net" value={runs[0] ? INR(runs[0].net) : "—"} icon={Calculator} tone="bg-amber-50 text-lx-attention" context={runs[0] ? `${runs[0].period} · ${runs[0].employees} employees` : undefined} />
        </div>
        <TabBar value={tab} onChange={setTab} tabs={[
          { key: "runs", label: "Payslips" }, { key: "people", label: "Salary, loans & items", count: (desk?.pending_revisions?.length || 0) + (desk?.adjustments?.length || 0) }, { key: "departments", label: "Department Report" },
          { key: "bank", label: "Bank Advice" }, { key: "health", label: "Health Checks", count: preview?.health?.length || 0 },
          { key: "statutory", label: "Statutory Config" }, { key: "compliance", label: "Compliance" },
        ]} />
        {loading ? <div className="mt-3"><LoadingSkeleton rows={5} /></div> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <div className="mt-3 space-y-3">
            {/* run selector + status flow */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-semibold text-slate-500">Run</span>
              <select aria-label="Payroll run" className={inputCls + " h-9 w-64"} value={activeRun?.id || ""} onChange={e => setRunId(Number(e.target.value))}>
                {runs.map((r: any) => <option key={r.id} value={r.id}>{r.period} · {r.status} · {INR(r.net)}</option>)}
              </select>
              {desk?.prev && activeRun && <span className="text-[12px] text-slate-500">vs {desk.prev.period}: <b className={activeRun.net >= desk.prev.net ? "text-amber-700" : "text-emerald-700"}>{activeRun.net >= desk.prev.net ? "+" : "−"}{INR(Math.abs(activeRun.net - desk.prev.net))}</b> net</span>}
              {(desk?.no_ctc > 0 || desk?.no_bank > 0) && <button className="ml-auto text-[12px] font-semibold text-red-600 hover:underline" onClick={() => setTab("people")}>{desk.no_ctc} without salary · {desk.no_bank} without bank details</button>}
            </div>
            {activeRun && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lx-border bg-lx-soft/50 px-4 py-3">
                <div className="text-[12.5px] text-lx-ink">
                  <b className="text-lx-navy">{activeRun.period}</b> · {activeRun.employees} payslips · Gross {INR(activeRun.gross)} · Net <b className="text-lx-navy">{INR(activeRun.net)}</b> · <StatusChip status={activeRun.status} />
                  {activeRun.locked_at && <span className="ml-1 text-[11px] text-slate-400">finalised {activeRun.locked_at?.slice(0, 16)} by {activeRun.locked_by}</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeRun.status === "Draft" && <Button size="sm" variant="outline" icon={RefreshCw} onClick={() => { setWizardPeriod(activeRun.period); setWizardOpen(true); }}>Recompute</Button>}
                  {activeRun.status === "Draft" && <Button size="sm" variant="primary" icon={Send} onClick={() => act(`/api/finance/payroll/runs/${activeRun.id}/submit`, r => `Submitted for approval — Principal notified${r.flagged ? ` (${r.flagged} payslip(s) flagged for review)` : ""}.`)}>Submit for approval</Button>}
                  {activeRun.status === "Pending Approval" && <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => act(`/api/finance/payroll/runs/${activeRun.id}/approve`, r => `Approved by ${r.approved_by}. Ready to release to the bank.`)}>Approve</Button>}
                  {activeRun.status === "Approved" && <Button size="sm" variant="primary" icon={Landmark} onClick={() => act(`/api/finance/payroll/runs/${activeRun.id}/bank-release`, r => `Released to the bank — advice ${r.advice} generated, ${r.notified} employees notified.`)}>Release to bank</Button>}
                  {(activeRun.status === "Locked" || activeRun.status === "Bank Released") && <Button size="sm" variant="outline" icon={Send} onClick={() => act(`/api/finance/payroll/${activeRun.id}/send`, r => `${r.sent} payslips queued for email delivery.`)}>Send payslips</Button>}
                </div>
              </div>
            )}

            {tab === "runs" && (
              <>
                {preview?.run && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <KpiCard label="Employees" value={t.employees ?? "—"} icon={Wallet} />
                    <KpiCard label="Gross" value={INR(t.gross)} icon={Calculator} />
                    <KpiCard label="Deductions" value={INR(t.deductions)} icon={Lock} tone="bg-red-50 text-red-600" context="PF + PT + TDS + LOP + loans" />
                    <KpiCard label="Reimbursements" value={INR(t.reimbursements)} icon={PiggyBank} tone="bg-emerald-50 text-lx-positive" context="Repaid with salary" />
                    <KpiCard label="Net payable" value={INR(t.net)} icon={IndianRupee} tone="bg-violet-50 text-lx-ai" context={`${t.lop_days ?? 0} LOP day(s) across staff`} />
                  </div>
                )}
                {desk && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
                  {[["PF (employee)", desk.statutory.PF], ["PF (employer)", desk.statutory.employer_pf], ["ESI", desk.statutory.ESI], ["Prof. tax", desk.statutory.PT], ["TDS", desk.statutory.TDS], ["LOP", desk.statutory.LOP], ["Loan EMI", desk.statutory.LOAN], ["Other items", desk.statutory.ADJ]].map(([k, v]) => (
                    <div key={k as string} className="rounded-xl border border-lx-border bg-white px-3 py-2"><div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{k}</div><div className="text-[13px] font-bold tabular-nums text-lx-navy">{INR(v as number)}</div></div>))}
                </div>}
                <div className="flex flex-wrap items-center gap-2">
                  <SearchInput value={pq} onChange={setPq} placeholder="Name or code…" className="w-56" />
                  <Select value={dept} onChange={setDept} placeholder="All departments" options={(desk?.departments || []).map((d: string) => ({ value: d, label: d }))} />
                  <span className="ml-auto text-[12px] text-slate-500">{desk?.total ?? 0} payslips{desk?.flag_count ? <> · <button className="font-semibold text-amber-700 hover:underline" onClick={() => setTab("health")}>{desk.flag_count} flagged</button></> : null}</span>
                </div>
                <DataTable rows={desk?.payslips || []} rowKey={(r: any) => r.id} onRowClick={r => { const x = slipById(r.id); if (x) setOpenSlip(x); }} columns={[
                  { key: "name", label: "Employee", render: r => <span><button className="font-medium text-lx-navy hover:underline" onClick={e => { e.stopPropagation(); navigate("staff", "employee", { id: r.employee_id }, r.name); }}>{r.name}</button><span className="block text-[11px] text-slate-400">{r.code} · {r.role}</span>{r.flags?.length ? <span className="block text-[10.5px] text-amber-700">⚑ {r.flags[0]}</span> : null}</span> },
                  { key: "department", label: "Department", render: r => r.department || "—" },
                  { key: "days_paid", label: "Days paid", render: r => <span>{r.days_paid || <span className="text-slate-400">Full month</span>}{r.lop_days ? <span className="ml-1 font-semibold text-red-600">({r.lop_days} LOP)</span> : null}</span> },
                  { key: "gross", label: "Gross", render: r => INR(r.gross) },
                  { key: "deductions", label: "Deductions", render: r => INR(r.deductions) },
                  { key: "reimb", label: "Reimb.", render: r => r.reimb ? INR(r.reimb) : <span className="text-slate-300">—</span> },
                  { key: "net", label: "Net pay", render: r => <span className="font-bold text-lx-navy">{INR(r.net)}</span> },
                  { key: "act", label: "", className: "text-right", render: r => (
                    <Button size="sm" variant="ghost" icon={Eye} onClick={e => { e.stopPropagation(); const x = slipById(r.id); if (x) setOpenSlip(x); }}>Payslip</Button>) },
                ]} empty={<EmptyState title="No payslips match" description="Change the search or department, or create a run for the month." />} />
                {desk && desk.pages > 1 && <Pager page={pg} total={desk.total} limit={25} onPage={setPg} unit="payslips" />}
              </>
            )}
            {tab === "people" && desk && (
              <div className="space-y-3">
                {(desk.no_ctc > 0 || desk.no_bank > 0) && <Banner tone="warn" title={`${desk.no_ctc} active staff have no salary (CTC) and ${desk.no_bank} have no bank account on file.`}>Open a staff profile → “Pay, bank & loans” to set them; payroll skips staff without a CTC and cannot pay staff without bank details.</Banner>}
                <div className="grid gap-3 xl:grid-cols-2">
                  <div className="rounded-xl border border-lx-border p-3">
                    <div className="mb-2 text-[13px] font-bold text-lx-navy">Salary revisions awaiting approval ({desk.pending_revisions.length})</div>
                    <DataTable rows={desk.pending_revisions} rowKey={(r: any) => r.id} columns={[
                      { key: "name", label: "Employee", render: r => <button className="font-medium text-lx-navy hover:underline" onClick={() => navigate("staff", "employee", { id: r.employee_id }, r.name)}>{r.name}</button> },
                      { key: "ctc", label: "CTC", render: r => <span className="tabular-nums">{INR(r.old_ctc)} → <b>{INR(r.new_ctc)}</b></span> },
                      { key: "effective_from", label: "From" }, { key: "note", label: "Reason", render: r => <span className="text-[11.5px]">{r.note}</span> },
                      { key: "act", label: "", render: r => <div className="flex gap-1"><Button size="sm" onClick={() => decideRevision(r.id, "approve")}>Approve</Button><Button size="sm" variant="ghost" onClick={() => decideRevision(r.id, "decline")}>Decline</Button></div> },
                    ]} empty={<EmptyState title="No revisions waiting" />} />
                  </div>
                  <div className="rounded-xl border border-lx-border p-3">
                    <div className="mb-2 text-[13px] font-bold text-lx-navy">One-off items in {activeRun?.period} ({desk.adjustments.length})</div>
                    <DataTable rows={desk.adjustments} rowKey={(r: any) => r.id} columns={[
                      { key: "name", label: "Employee" }, { key: "label", label: "Item" },
                      { key: "amount", label: "Amount", render: r => <b className={r.kind === "earning" ? "text-emerald-700" : "text-red-600"}>{r.kind === "earning" ? "+" : "−"}{INR(r.amount)}</b> },
                      { key: "created_by", label: "Added by" },
                    ]} empty={<EmptyState title="No bonus, arrears or deductions this month" description="Add them from the staff profile; recompute the draft run to include them." />} />
                  </div>
                </div>
                <div className="rounded-xl border border-lx-border p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-[13px] font-bold text-lx-navy">Loans & advances</span><span className="text-[12px] text-slate-500">{desk.loan_totals.n} active · {INR(desk.loan_totals.outstanding)} outstanding · {INR(desk.loan_totals.emi)} recovered each month</span></div>
                  <DataTable rows={desk.loans} rowKey={(r: any) => r.id} columns={[
                    { key: "name", label: "Employee", render: r => <button className="font-medium text-lx-navy hover:underline" onClick={() => navigate("staff", "employee", { id: r.employee_id }, r.name)}>{r.name}</button> },
                    { key: "kind", label: "Type" }, { key: "principal", label: "Amount", render: r => INR(r.principal) },
                    { key: "outstanding", label: "Outstanding", render: r => <b className="text-amber-700">{INR(r.outstanding)}</b> }, { key: "emi", label: "EMI", render: r => INR(r.emi) },
                    { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                  ]} empty={<EmptyState title="No active loans" />} />
                </div>
              </div>
            )}
            {tab === "departments" && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12.5px] text-lx-ink">Department-wise salary register — employees under each department with their gross, deductions, reimbursements and net for <b className="text-lx-navy">{activeRun?.period}</b>.</div>
                  <Button size="sm" variant="primary" icon={Printer} disabled={!activeRun} onClick={async () => {
                    try { setDeptDoc(await api<any>(`/api/finance/payroll/runs/${activeRun.id}/department-report`)); }
                    catch (e: any) { toast({ title: "Could not load report", description: e.message }); }
                  }}>Print department report</Button>
                </div>
                {(preview?.departments || []).map((dep: any) => (
                  <div key={dep.department} className="rounded-xl border border-lx-border p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-lx-navy">{dep.department}</span>
                      <span className="flex flex-wrap gap-3 text-[11.5px] text-slate-500">
                        <span>{dep.employees} employees</span><span>Gross <b className="text-lx-navy">{INR(dep.gross)}</b></span>
                        <span>Deductions <b className="text-red-600">{INR(dep.deductions)}</b></span><span>Net <b className="text-lx-navy">{INR(dep.net)}</b></span>
                      </span>
                    </div>
                    <div className="mt-2 max-h-64 overflow-y-auto lx-scroll">
                      <DataTable rows={(preview?.payslips || []).filter((p: any) => (p.department || p.components?.department) === dep.department)} columns={[
                        { key: "name", label: "Employee", render: r => <span className="font-medium">{r.name}</span> },
                        { key: "employee_id_code", label: "Code" },
                        { key: "gross", label: "Gross", render: r => INR(r.gross) },
                        { key: "lop_days", label: "LOP days" },
                        { key: "deductions", label: "Deductions", render: r => INR(r.deductions) },
                        { key: "net", label: "Net pay", render: r => <b className="text-lx-navy">{INR(r.net)}</b> },
                      ]} />
                    </div>
                  </div>
                ))}
              </>
            )}
            {tab === "bank" && (
              activeRun?.status === "Bank Released" ? (
                <>
                  <Banner tone="info">Advice {adviceQ.data?.advice_no} · released {adviceQ.data?.released_at} by {adviceQ.data?.released_by} · total {INR(adviceQ.data?.total)} for {adviceQ.data?.entries?.length} employees.</Banner>
                  <DataTable rows={adviceQ.data?.entries || []} columns={[
                    { key: "name", label: "Employee", render: r => <span className="font-medium">{r.name}{r.note ? <span className="block text-[10px] text-red-500">{r.note}</span> : null}</span> },
                    { key: "code", label: "Code" }, { key: "bank", label: "Bank" }, { key: "account", label: "Account" },
                    { key: "amount", label: "Amount", render: r => <b className="text-lx-navy">{INR(r.amount)}</b> },
                  ]} />
                  <div className="flex justify-end"><Button variant="primary" icon={Printer} onClick={() => setAdviceDoc(adviceQ.data)}>Print bank advice</Button></div>
                </>
              ) : <EmptyState icon={Landmark} title="Bank advice appears after release" description={`Current status of ${activeRun?.period || "the run"}: ${activeRun?.status || "—"}. Flow: draft → submit for approval → approve → release to bank.`} />
            )}
            {tab === "health" && (
              preview?.health?.length ? (
                <div className="space-y-1.5">
                  <Banner tone="warn">Payroll health check — anomalies the engine flagged before you submit. Review each one; nothing is blocked automatically.</Banner>
                  {preview.health.map((h: any, i: number) => (
                    <div key={i} className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 px-3.5 py-2.5">
                      <span className="text-[12.5px] text-amber-900"><b>{h.name}</b> — {h.detail}</span>
                      <StatusChip status={h.type === "net_change" ? "vs last month" : "flag"} />
                    </div>
                  ))}
                </div>
              ) : <EmptyState icon={CheckCircle2} title="All clean" description="No anomalies detected — every payslip passed the health checks (net vs last month, LOP, CTC, bank details, reimbursements)." />
            )}
            {tab === "statutory" && (
              <div className="space-y-2">
                {(data?.statutory || []).map((s: any) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lx-border px-4 py-3">
                    <span className="text-[13px] font-semibold text-lx-navy">{s.key}</span>
                    <span className="text-[12.5px] text-lx-ink">{s.value}</span>
                  </div>
                ))}
                <Banner tone="warn">Statutory configuration is jurisdiction-sensitive — confirm with product/legal owners before production changes.</Banner>
              </div>
            )}
            {tab === "compliance" && <Banner tone="info">PF/ESI/PT filings and challan registers are generated from approved runs only; drafts are excluded. Every run, approval and bank release is audit-logged with the acting user.</Banner>}
          </div>
        )}
        {msg && <div className="mt-3"><Banner tone="info">{msg}</Banner></div>}
      </Panel>
      <PayrollRunWizard open={wizardOpen} onClose={() => { setWizardOpen(false); setWizardPeriod(""); }} defaultPeriod={wizardPeriod || k.nextPeriod || new Date().toISOString().slice(0, 7)} onCreated={rid => { setRunId(rid); reload(); }} />
      {openSlip && <PayslipDoc slip={openSlip} user={{ ...openSlip, employee_id: openSlip.employee_id_code, name: openSlip.name }} onClose={() => setOpenSlip(null)} />}
      {deptDoc && <DepartmentReportDoc open onClose={() => setDeptDoc(null)} d={deptDoc} />}
      {adviceDoc && <BankAdviceDoc open onClose={() => setAdviceDoc(null)} d={adviceDoc} />}
    </div>
  );
}

/* ================= ONLINE PAYMENTS (S01–S04) ================= */
// Finance > Online Payments — Transactions, Payment Links, Reconciliation, Gateway,
// Reports. Page shell per School_ERP_Module_Architecture_Handoff.pdf §5.6/§15.
export function GatewayView() {
  const [tab, setTab] = React.useState("transactions");
  const { data, loading, error, reload } = useApi<any>("/api/finance/gateway");
  const cfg = useApi<any>("/api/finance/gateway-config");
  const k = data?.kpis || {};
  const isDemo = (cfg.data?.config?.provider || "Demo Simulator") === "Demo Simulator";
  const isTest = (cfg.data?.config?.environment || "Test") === "Test";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => useApp.getState().navigate("finance", "hub", undefined, "Finance")}>← Finance</Button>
          <div>
            <h1 className="text-xl font-bold text-lx-navy">Online Payments</h1>
            <p className="text-[12.5px] text-lx-ink">Payment links, gateway transactions and receipt verification — settled funds reconcile to the fee ledger.</p>
          </div>
        </div>
      </div>

      {isDemo || isTest ? (
        <Banner tone="warn" title={isDemo ? "Demo gateway active — payments are simulated" : "Gateway is in Test mode"}>
          {isDemo
            ? "The current provider is a demo/simulator. Configure a live provider under the Gateway tab before collecting real fees — a front-end click never marks an invoice paid."
            : "Gateway runs in Test mode: transactions use sandbox credentials and no money moves. Switching to Live requires credentials, a verified webhook URL and an audited confirmation."}
        </Banner>
      ) : (
        <Banner tone="success" title="Live gateway active">{cfg.data?.config?.display_name} · settlements verified by signed webhooks.</Banner>
      )}

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Success Rate" value={`${k.successRate ?? 0}%`} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Collected Online" value={INR(k.collectedOnline)} icon={CreditCard} />
        <KpiCard label="Failed" value={k.failed ?? "—"} icon={AlertTriangle} tone="bg-red-50 text-red-600" />
        <KpiCard label="Pending" value={k.pending ?? "—"} icon={RefreshCw} tone="bg-amber-50 text-lx-attention" />
      </div>

      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "transactions", label: "Transactions" }, { key: "links", label: "Payment Links" },
        { key: "recon", label: "Reconciliation" }, { key: "gateway", label: "Gateway" }, { key: "reports", label: "Reports" },
      ]} />

      {loading && !data ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {tab === "transactions" && <TransactionsTab data={data} reload={reload} />}
          {tab === "links" && <PaymentLinksTab />}
          {tab === "recon" && <ReconciliationTab data={data} reload={reload} />}
          {tab === "gateway" && <GatewayConfigTab cfg={cfg} />}
          {tab === "reports" && <PaymentReportsTab />}
        </>
      )}
    </div>
  );
}

function TransactionsTab({ data, reload }: { data: any; reload: () => void }) {
  const [detail, setDetail] = React.useState<any>(null);
  const [refundFor, setRefundFor] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const [issued, setIssued] = React.useState<any>(null);
  /* G16/A18 — a verified gateway payment issues exactly one BNR receipt through the
     posting engine (idempotent: a retried webhook can never double-post). */
  const verifyAndReceipt = async (r: any) => {
    setErr(""); setBusy(true);
    try {
      const res = await api<any>(`/api/bnr/gateway/${r.id}/verify`, { method: "POST", body: JSON.stringify({ allow_advance: true }) });
      setIssued(res.receipt); reload();
    } catch (e: any) { setErr(`Verify failed for ${r.receipt_no}: ${e.message}`); }
    setBusy(false);
  };
  const openDetail = async (r: any) => {
    setDetail({ ...r, _loading: true });
    try {
      const d = await api<any>(`/api/finance/invoice/${r.invoice_id}/detail`);
      setDetail({ ...r, invoice: d.invoice, student: d.student, heads: d.heads, _loading: false });
    } catch { setDetail({ ...r, _loading: false }); }
  };
  return (
    <div className="space-y-3">
      {err && <Banner tone="danger">{err}</Banner>}
      {issued && (
        <Banner tone="success" title={`Receipt ${issued.receipt_no} issued`}>
          {INR(issued.total)} collected from {issued.holder?.name || "the student"} — mode Online with the gateway reference, posted to the settlement bank (G16). It now appears in Fee Collection and the Day Sheet bank block; a retried webhook returns the same receipt without duplicating.
        </Banner>
      )}
      <Panel title="Transactions" subtitle="Gateway payments with their TIN, invoice, receipt and state — actions appear only for valid states"
        actions={<Button size="sm" variant="outline" icon={RefreshCw} onClick={reload}>Refresh</Button>}>
        <DataTable rows={data?.transactions || []} rowKey={r => r.id} columns={[
          { key: "receipt_no", label: "TIN / Reference", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{r.receipt_no}</span> },
          { key: "student", label: "Student", render: r => <span className="font-medium">{r.student}</span> },
          { key: "invoice_no", label: "Invoice", render: r => <span className="font-mono text-[11.5px]">{r.invoice_no}</span> },
          { key: "amount", label: "Amount", render: r => INR(r.amount) },
          { key: "mode", label: "Mode" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          { key: "receipt", label: "Receipt", render: r => (
            <button onClick={() => openDetail(r)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-lx-primary hover:underline">
              <FileText className="h-3.5 w-3.5" />{r.receipt_no}
            </button>) },
          { key: "act", label: "Actions", className: "text-right", render: r => (
            <div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" onClick={() => openDetail(r)}>Open</Button>
              {r.settle_available && <Button size="sm" variant="soft" onClick={() => openDetail(r)}>Settle</Button>}
              {r.status === "Success" && <Button size="sm" variant="outline" onClick={() => { setRefundFor(r); setReason(""); }}>Refund</Button>}
              {r.status === "Success" && ["Online", "UPI"].includes(r.mode) && (
                <Button size="sm" variant="soft" disabled={busy} title="Verified payment issues one BNR receipt via the posting engine (G16)"
                  onClick={() => verifyAndReceipt(r)}>{String(r.gateway_txn_id || "").startsWith("BNR-") ? "Receipt ✓" : "Verify & Receipt"}</Button>
              )}
            </div>) },
        ]} empty={<EmptyState title="No gateway transactions" description="Online payments appear here as parents pay through links or the portal." />} />
      </Panel>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `${detail.receipt_no} — ${INR(detail.amount)}` : ""} eyebrow="Transaction detail" wide
        footer={detail?.settle_available ? (
          <SettleControls txn={detail} onDone={() => { setDetail(null); reload(); }} />
        ) : <Button variant="outline" size="sm" onClick={() => setDetail(null)}>Close</Button>}>
        {detail?._loading ? <InlineLoader /> : detail && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 text-[12.5px]">
              {[["Student", detail.student], ["Invoice", detail.invoice_no], ["Mode", detail.mode], ["Status", detail.status],
              ["Paid at", String(detail.paid_at || "").slice(0, 16)], ["Gateway ref", detail.gateway_txn_id || "—"]].map(([kk, v]) => (
                <div key={kk} className="rounded-lg border border-lx-border px-3 py-2">
                  <div className="text-[11px] font-semibold uppercase text-slate-400">{kk}</div>
                  <div className="text-lx-navy">{v as string}</div>
                </div>
              ))}
            </div>
            {detail.invoice && (
              <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3.5 py-3 text-[12.5px]">
                <div className="font-semibold text-lx-navy">Fee ledger position</div>
                <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-lx-ink">
                  <span>Net {INR(detail.invoice.net_amount)}</span>
                  <span>Paid {INR(detail.invoice.paid_amount)}</span>
                  <span>Balance {INR(detail.invoice.balance)}</span>
                  <span>Status {detail.invoice.status}</span>
                </div>
              </div>
            )}
            <Banner tone="info">“Success” and “settled” are distinct states — the ledger posts exactly once, on authoritative gateway confirmation only.</Banner>
          </div>
        )}
      </Modal>

      <Modal open={!!refundFor} onClose={() => setRefundFor(null)} title={`Refund ${refundFor ? INR(refundFor.amount) : ""} — ${refundFor?.receipt_no || ""}`} eyebrow="Refund"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setRefundFor(null)}>Cancel</Button>
          <Button variant="danger" size="sm" disabled={busy || reason.trim().length < 5} onClick={async () => {
            setErr(""); setBusy(true);
            try {
              await api(`/api/finance/gateway/${refundFor.id}/refund`, { method: "POST", body: JSON.stringify({ reason }) });
              setRefundFor(null); reload();
            } catch (e: any) { setErr(e.message); setRefundFor(null); }
            setBusy(false);
          }}>{busy ? "Processing…" : "Issue refund"}</Button>
        </>}>
        <Field label="Reason (required)" hint="Recorded in the finance audit trail; provider reference is issued automatically">
          <textarea className={inputCls + " min-h-[80px] py-2"} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Duplicate UPI debit for the same invoice" />
        </Field>
      </Modal>
    </div>
  );
}

function SettleControls({ txn, onDone }: { txn: any; onDone: () => void }) {
  const [reason, setReason] = React.useState("");
  const [evidence, setEvidence] = React.useState("");
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  return (
    <div className="flex w-full flex-wrap items-end justify-end gap-2">
      <div className="mr-auto flex-1 space-y-1.5">
        <input className={inputCls + " h-8"} placeholder="Settlement reason (required)" value={reason} onChange={e => setReason(e.target.value)} />
        <input className={inputCls + " h-8"} placeholder="Bank reference / evidence (optional)" value={evidence} onChange={e => setEvidence(e.target.value)} />
        {err && <div className="text-[11.5px] font-medium text-red-600">{err}</div>}
      </div>
      <Button variant="outline" size="sm" onClick={onDone}>Close</Button>
      <Button size="sm" icon={Scale} disabled={busy || reason.trim().length < 5} onClick={async () => {
        setErr(""); setBusy(true);
        try {
          await api(`/api/finance/gateway/${txn.id}/reconcile`, { method: "POST", body: JSON.stringify({ reason, evidence_ref: evidence }) });
          onDone();
        } catch (e: any) { setErr(e.message); }
        setBusy(false);
      }}>{busy ? "Settling…" : "Mark Settled"}</Button>
    </div>
  );
}

function PaymentLinksTab() {
  const q = useApi<any>("/api/finance/payment-links");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [invoiceId, setInvoiceId] = React.useState("");
  const [days, setDays] = React.useState("7");
  const [created, setCreated] = React.useState<any>(null);
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState<number | null>(null);
  const [expireFor, setExpireFor] = React.useState<any>(null);
  const links: any[] = q.data?.links || [];
  const invoices: any[] = q.data?.invoices || [];
  const copy = (l: any) => {
    const url = `https://pay.learnx.school/l/${l.token}`;
    navigator.clipboard?.writeText(url).then(() => { setCopied(l.id); setTimeout(() => setCopied(null), 1600); }).catch(() => { });
  };
  return (
    <div className="space-y-3">
      {err && <Banner tone="danger">{err}</Banner>}
      <Panel title="Payment Links" subtitle="One active link per invoice — copy to share with the guardian, expire to revoke"
        actions={<Button size="sm" icon={Plus} onClick={() => { setCreateOpen(true); setCreated(null); setInvoiceId(""); }}>Create link</Button>}>
        <DataTable rows={links} rowKey={r => r.id} columns={[
          { key: "invoice_no", label: "Invoice", render: r => <span className="font-mono text-[11.5px]">{r.invoice_no}</span> },
          { key: "student", label: "Student", render: r => <span className="font-medium">{r.student}</span> },
          { key: "amount", label: "Amount", render: r => INR(r.amount) },
          { key: "link", label: "Link", render: r => <span className="font-mono text-[11.5px] text-lx-ink">pay.learnx.school/l/{r.token.slice(0, 10)}…</span> },
          { key: "expires_at", label: "Expires", render: r => r.expires_at?.slice(0, 10) },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "active" ? "Active" : r.status === "redeemed" ? "Paid" : "Disabled"} /> },
          { key: "act", label: "Actions", className: "text-right", render: r => (
            <div className="flex justify-end gap-1">
              <Button size="sm" variant="outline" onClick={() => copy(r)}>{copied === r.id ? "Copied ✓" : "Copy"}</Button>
              {r.status === "active" && <Button size="sm" variant="dangerOutline" onClick={() => setExpireFor(r)}>Expire</Button>}
            </div>) },
        ]} empty={<EmptyState title="No payment links yet" description="Create a link for an unpaid invoice and share it with the guardian." />} />
      </Panel>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create payment link" eyebrow="Online Payments"
        footer={<Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>Close</Button>}>
        {created ? (
          <div className="space-y-3">
            <Banner tone="success">Link created for {created.link ? INR(created.link.amount) : ""} — share it with the guardian.</Banner>
            <div className="break-all rounded-lg border border-lx-border bg-lx-soft px-3 py-2 font-mono text-[12px] text-lx-navy">{created.url}</div>
            <Button size="sm" variant="soft" onClick={() => { navigator.clipboard?.writeText(created.url); }}>Copy URL</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <Field label="Invoice" required hint="Unpaid invoices only — one active link per invoice">
              <select className={inputCls} value={invoiceId} onChange={e => setInvoiceId(e.target.value)}>
                <option value="">Select an invoice…</option>
                {invoices.map(i => <option key={i.id} value={i.id}>{i.invoice_no} · {i.student} · {i.grade} · {INR(i.balance)} · due {i.due_date?.slice(0, 10)}</option>)}
              </select>
            </Field>
            <Field label="Valid for (days)" hint="1–90 · the link expires automatically">
              <input type="number" min={1} max={90} className={inputCls} value={days} onChange={e => setDays(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button size="sm" disabled={busy || !invoiceId} onClick={async () => {
                setErr(""); setBusy(true);
                try {
                  const d = await api<any>("/api/finance/payment-links", { method: "POST", body: JSON.stringify({ invoice_id: Number(invoiceId), expires_days: Number(days) }) });
                  setCreated(d); q.reload();
                } catch (e: any) { setErr(e.message); }
                setBusy(false);
              }}>{busy ? "Creating…" : "Create link"}</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!expireFor} onClose={() => setExpireFor(null)} title="Expire payment link?" eyebrow="Confirm action"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setExpireFor(null)}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={async () => {
            setErr("");
            try { await api(`/api/finance/payment-links/${expireFor.id}/expire`, { method: "POST" }); setExpireFor(null); q.reload(); }
            catch (e: any) { setErr(e.message); setExpireFor(null); }
          }}>Expire link</Button>
        </>}>
        <p className="text-[13px] text-lx-ink">The link for {expireFor?.invoice_no} ({expireFor ? INR(expireFor.amount) : ""}) stops working immediately. The invoice stays payable — a new link can be issued anytime.</p>
      </Modal>
    </div>
  );
}

/* W2 — bank statement import + UTR Shield: paste the bank CSV, credits auto-match
   desk UPI receipts by UTR (or amount+date), and everything unmatched lands in an
   exception list that needs a reason to clear. */
function StatementImportPanel() {
  const [csv, setCsv] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<any>(null);
  const q = useApi<any>(open ? "/api/bnr/statements" : null, [open, msg]);
  const [ignoreFor, setIgnoreFor] = React.useState<any>(null);
  const [ignoreReason, setIgnoreReason] = React.useState("");
  const importCsv = async () => {
    setBusy(true);
    try {
      const r = await api<any>("/api/bnr/statements/import", { method: "POST", body: JSON.stringify({ csv_text: csv }) });
      setMsg(r); setCsv("");
    } catch (e: any) { setMsg({ error: e.message }); }
    setBusy(false);
  };
  const lines: any[] = q.data?.lines || [];
  const summary = q.data?.summary;
  return (
    <Panel title="Bank statement import & UTR match" subtitle="W2 · UTR Shield — auto-match credits to desk UPI receipts; exceptions need a reason"
      actions={<Button size="sm" variant="outline" onClick={() => setOpen(!open)}>{open ? "Hide" : "Open"}</Button>}>
      {open && (
        <div className="space-y-3">
          <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <textarea rows={4} value={csv} onChange={e => setCsv(e.target.value)} className={inputCls + " font-mono text-[11.5px]"}
                placeholder={"date,narration,reference,amount\n2026-11-07,UPI/412345678901,412345678901,4500\n…"} />
              <div className="mt-2 flex items-center gap-2">
                <Button size="sm" variant="primary" disabled={busy || !csv.trim()} onClick={importCsv}>{busy ? "Importing…" : "Import statement"}</Button>
                <span className="text-[11px] text-slate-400">Header row optional — date, narration, reference/UTR, amount (or separate credit/debit columns).</span>
              </div>
            </div>
            <div className="rounded-xl border border-lx-border bg-lx-soft/40 p-3 text-[12px]">
              <div className="font-bold text-lx-navy">Match status</div>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <div><div className="text-[10.5px] font-semibold uppercase text-slate-400">Matched</div><div className="text-lg font-bold text-lx-positive">{summary?.matched ?? "—"}</div></div>
                <div><div className="text-[10.5px] font-semibold uppercase text-slate-400">Exceptions</div><div className="text-lg font-bold text-lx-attention">{summary?.unmatched ?? "—"}</div></div>
              </div>
              {msg && !msg.error && <div className="mt-2 text-[11.5px] text-lx-positive">Imported {msg.imported} rows · {msg.matched} auto-matched · {msg.exceptions} exceptions.</div>}
              {msg?.error && <div className="mt-2 text-[11.5px] text-red-600">{msg.error}</div>}
            </div>
          </div>
          {lines.length > 0 && (
            <DataTable rows={lines.slice(0, 40)} rowKey={r => r.id} columns={[
              { key: "txn_date", label: "Date" },
              { key: "narration", label: "Narration", render: r => <span className="max-w-[220px] truncate block" title={r.narration}>{r.narration}</span> },
              { key: "reference", label: "Ref / UTR", render: r => <span className="font-mono text-[11px]">{r.reference || "—"}</span> },
              { key: "amount", label: "Amount", render: r => <span className={r.direction === "debit" ? "text-red-600" : ""}>{r.direction === "debit" ? "− " : ""}{INR(r.amount)}</span> },
              { key: "match_status", label: "Status", render: r => <StatusChip status={r.match_status === "matched" ? "Approved" : r.match_status === "ignored" ? "Cancelled" : "Pending"} /> },
              { key: "matched_receipt_no", label: "Receipt", render: r => r.matched_receipt_no ? <span className="font-mono text-[11px] font-semibold text-lx-primary">{r.matched_receipt_no}</span> : "—" },
              { key: "act", label: "", className: "text-right", render: r => r.match_status === "unmatched" && (
                <Button size="sm" variant="outline" onClick={() => { setIgnoreFor(r); setIgnoreReason(""); }}>Clear…</Button>) },
            ]} empty={<EmptyState title="No statement lines yet" description="Import a bank statement CSV to auto-match UPI credits by UTR." />} />
          )}
          <Modal open={!!ignoreFor} onClose={() => setIgnoreFor(null)} title="Clear the exception" eyebrow="W2 · audit trail"
            footer={<>
              <Button variant="outline" size="sm" onClick={() => setIgnoreFor(null)}>Cancel</Button>
              <Button variant="primary" size="sm" disabled={ignoreReason.trim().length < 5} onClick={async () => {
                try { await api(`/api/bnr/statements/${ignoreFor.id}/ignore`, { method: "POST", body: JSON.stringify({ reason: ignoreReason }) }); setIgnoreFor(null); q.reload(); }
                catch (e: any) { setIgnoreFor(null); setMsg({ error: e.message }); }
              }}>Clear with reason</Button>
            </>}>
            <p className="text-[13px] text-lx-ink">Clearing <b>{ignoreFor?.narration}</b> ({ignoreFor ? INR(ignoreFor.amount) : ""}) from the exception list. The reason is audit-logged.</p>
            <div className="mt-3"><Field label="Reason" required><textarea rows={2} value={ignoreReason} onChange={e => setIgnoreReason(e.target.value)} className={inputCls} placeholder="e.g. interest credit, not a fee collection" /></Field></div>
          </Modal>
        </div>
      )}
    </Panel>
  );
}

function ReconciliationTab({ data, reload }: { data: any; reload: () => void }) {
  const [settleFor, setSettleFor] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const [evidence, setEvidence] = React.useState("");
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const settledTxns: any[] = (data?.transactions || []).filter((t: any) => t.status === "Success" && !(t.gateway_txn_id || "").startsWith("SETTLED"));
  return (
    <div className="space-y-3">
      {err && <Banner tone="danger">{err}</Banner>}
      <StatementImportPanel />
      <Banner tone="info">
        Mark successful gateway settlements as reconciled with the fee ledger. “Mark Settled” requires a verified settlement
        match and a reason — mismatches and duplicates stay visible as exceptions.
      </Banner>
      <Panel title="Successful transactions awaiting reconciliation" subtitle={`${settledTxns.length} awaiting · ${data?.unreconciled ?? 0} unreconciled bank entries`}
        actions={<Button size="sm" variant="outline" icon={Scale}>Auto-match</Button>}>
        <DataTable rows={settledTxns} rowKey={r => r.id} columns={[
          { key: "receipt_no", label: "TIN", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{r.receipt_no}</span> },
          { key: "student", label: "Student" },
          { key: "amount", label: "Amount", render: r => INR(r.amount) },
          { key: "mode", label: "Mode" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          { key: "settled", label: "Settled?", render: r => <StatusChip status={(r.gateway_txn_id || "").startsWith("SETTLED") ? "Approved" : "Pending"} /> },
          { key: "act", label: "Action", className: "text-right", render: r => (
            <Button size="sm" variant="soft" onClick={() => { setSettleFor(r); setReason(""); setEvidence(""); }}>Mark Settled</Button>) },
        ]} empty={<EmptyState title="All settlements reconciled" description="Successful gateway transactions appear here until matched to the fee ledger." icon={Scale} />} />
      </Panel>
      <Panel title="Bank feed" subtitle="Latest bank statement entries — auto-matched to invoices where possible">
        <DataTable rows={data?.reconciliation || []} rowKey={r => r.id} columns={[
          { key: "txn_date", label: "Date", render: r => r.txn_date?.slice(0, 10) },
          { key: "description", label: "Description" },
          { key: "amount", label: "Amount", render: r => INR(r.amount) },
          { key: "kind", label: "Type" },
          { key: "reconciled", label: "Reconciled", render: r => <StatusChip status={r.reconciled ? "Approved" : "Pending"} /> },
        ]} />
      </Panel>

      <Modal open={!!settleFor} onClose={() => setSettleFor(null)} title={`Mark settled — ${settleFor?.receipt_no || ""}`} eyebrow="Reconciliation"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setSettleFor(null)}>Cancel</Button>
          <Button size="sm" icon={Scale} disabled={busy || reason.trim().length < 5} onClick={async () => {
            setErr(""); setBusy(true);
            try {
              await api(`/api/finance/gateway/${settleFor.id}/reconcile`, { method: "POST", body: JSON.stringify({ reason, evidence_ref: evidence }) });
              setSettleFor(null); reload();
            } catch (e: any) { setErr(e.message); setSettleFor(null); }
            setBusy(false);
          }}>{busy ? "Settling…" : "Mark Settled"}</Button>
        </>}>
        <div className="space-y-3">
          <div className="rounded-xl border border-lx-border bg-lx-soft/60 px-3.5 py-3 text-[12.5px]">
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-lx-ink">
              <span>Amount <b className="text-lx-navy">{settleFor ? INR(settleFor.amount) : ""}</b></span>
              <span>Mode <b className="text-lx-navy">{settleFor?.mode}</b></span>
              <span>Student <b className="text-lx-navy">{settleFor?.student}</b></span>
            </div>
          </div>
          <Field label="Settlement reason (required)" hint="What evidence matches this settlement to the ledger">
            <input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. HDFC settlement file 16-Oct matches amount + reference" />
          </Field>
          <Field label="Bank / evidence reference" hint="UTR, settlement file line or bank statement ref">
            <input className={inputCls} value={evidence} onChange={e => setEvidence(e.target.value)} placeholder="e.g. UTR N0522610161234" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function GatewayConfigTab({ cfg }: { cfg: ReturnType<typeof useApi<any>> }) {
  const c = cfg.data?.config;
  const [form, setForm] = React.useState<any>(null);
  const [secrets, setSecrets] = React.useState({ api_key: "", api_secret: "" });
  const [err, setErr] = React.useState(""); const [msg, setMsg] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const [confirmLive, setConfirmLive] = React.useState(false);
  React.useEffect(() => { if (c && !form) setForm({ provider: c.provider, display_name: c.display_name, environment: c.environment, active: !!c.active, modes: c.modes || [], callback_url: c.callback_url || "" }); }, [c]);
  if (cfg.loading || !form) return cfg.loading ? <LoadingSkeleton rows={3} /> : <ErrorState message={cfg.error || "No config"} onRetry={cfg.reload} />;
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const toggleMode = (m: string) => set("modes", form.modes.includes(m) ? form.modes.filter((x: string) => x !== m) : [...form.modes, m]);
  const goingLive = form.environment === "Live";
  return (
    <div className="space-y-3">
      {err && <Banner tone="danger" title="Could not save config">{err}</Banner>}
      {msg && <Banner tone="success">{msg}</Banner>}
      <Panel title="Gateway configuration" subtitle="Secrets are stored server-side and never returned to the browser — only their masked status is shown"
        actions={<Button size="sm" disabled={busy} onClick={async () => {
          setErr(""); setMsg(""); setBusy(true);
          try {
            await api("/api/finance/gateway-config", { method: "PUT", body: JSON.stringify({ ...form, ...secrets, confirm: confirmLive }) });
            setMsg("Gateway config saved — audit-logged with provider, environment and modes."); setSecrets({ api_key: "", api_secret: "" }); setConfirmLive(false);
            cfg.reload();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>{busy ? "Saving…" : "Save Gateway Config"}</Button>}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Payment provider" required hint="Allowlisted providers only">
            <Select value={form.provider} onChange={v => set("provider", v)} options={(cfg.data?.providers || []).map((p: string) => ({ value: p, label: p }))} />
          </Field>
          <Field label="Display name" required hint="Shown to parents on the payment page">
            <input className={inputCls} value={form.display_name} onChange={e => set("display_name", e.target.value)} />
          </Field>
          <Field label="Environment" required hint={goingLive ? "Live mode moves real money — extra checks apply" : "Sandbox credentials; no money moves"}>
            <div className="flex gap-1.5">
              {["Test", "Live"].map(env => (
                <button key={env} onClick={() => set("environment", env)}
                  className={cn("rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-all",
                    form.environment === env ? (env === "Live" ? "bg-red-600 text-white shadow-sm" : "bg-lx-primary text-white shadow-sm") : "border border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>
                  {env}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Gateway active" hint="Inactive gateways reject new payment attempts">
            <label className="flex h-9 cursor-pointer items-center gap-2.5 text-[12.5px] text-lx-navy">
              <input type="checkbox" checked={form.active} onChange={() => set("active", !form.active)} className="h-4 w-4 rounded border-slate-300 accent-[#3048B8]" />
              Accept online payments
            </label>
          </Field>
          <Field label="Enabled payment modes" required hint="At least one mode">
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(cfg.data?.modes_available || ["UPI", "Card", "Netbanking", "Wallet"]).map((m: string) => (
                <button key={m} onClick={() => toggleMode(m)}
                  className={cn("rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all",
                    form.modes.includes(m) ? "bg-lx-selected text-lx-primary border border-[#B9C8EA]" : "border border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>
                  {m}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Credentials" hint={c?.secrets_present ? "Present (masked) — entering new values rotates them" : "Not configured"}>
            <div className="grid grid-cols-2 gap-2">
              <input type="password" className={inputCls} placeholder={c?.secrets_masked || "API key"} value={secrets.api_key} onChange={e => setSecrets(s => ({ ...s, api_key: e.target.value }))} />
              <input type="password" className={inputCls} placeholder="API secret" value={secrets.api_secret} onChange={e => setSecrets(s => ({ ...s, api_secret: e.target.value }))} />
            </div>
          </Field>
          {form.provider !== "Demo Simulator" && (
            <Field label="Webhook / callback URL" hint="HTTPS required — signature verified server-side" >
              <input className={inputCls} value={form.callback_url || ""} onChange={e => set("callback_url", e.target.value)} placeholder="https://erp.school/webhooks/payments" />
            </Field>
          )}
        </div>
        {goingLive && (
          <div className="mt-4 space-y-2 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3">
            <div className="text-[13px] font-semibold text-red-800">Live activation checklist</div>
            <ul className="list-inside list-disc space-y-1 text-[12px] leading-relaxed text-red-700">
              <li>Provider credentials entered (stored encrypted, never displayed again)</li>
              <li>Webhook URL is HTTPS and will be signature-verified</li>
              <li>Refund, duplicate-webhook and reconciliation test cases pass in Test mode first</li>
              <li>Finance sign-off recorded — this action is audit-logged</li>
            </ul>
            <label className="mt-1 flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-red-800">
              <input type="checkbox" checked={confirmLive} onChange={() => setConfirmLive(!confirmLive)} className="h-4 w-4 rounded border-red-300 accent-red-600" />
              I confirm the checklist is complete and finance has signed off
            </label>
          </div>
        )}
      </Panel>
    </div>
  );
}

function PaymentReportsTab() {
  const [days, setDays] = React.useState("30");
  const q = useApi<any>(`/api/finance/gateway/reports?days=${days}`);
  const d = q.data;
  const [notice, setNotice] = React.useState("");
  const csv = () => {
    if (!d) return;
    const rows = [["Mode", "Transactions", "Collected"], ...d.by_mode.map((m: any) => [m.mode, m.count, m.amount])];
    const blob = new Blob([rows.map(r => r.join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `online-payments-${days}d.csv`;
    a.click();
    setNotice("CSV exported with the same filters as the on-screen report.");
  };
  if (q.loading) return <LoadingSkeleton rows={4} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const k = d?.kpis || {};
  return (
    <div className="space-y-4">
      {notice && <Banner tone="success">{notice}</Banner>}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Success Rate" value={k.success_rate !== null && k.success_rate !== undefined ? k.success_rate + "%" : "—"} context={`${k.success_count} successful`} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Collected" value={INR(k.success_amount)} context={`failed ${INR(k.failed_amount)}`} icon={CreditCard} />
        <KpiCard label="Pending" value={INR(k.pending_amount)} context={`${k.pending_count} awaiting gateway`} icon={RefreshCw} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Refunds" value={INR(k.refund_total)} context="all time" icon={ThumbsDown} tone="bg-red-50 text-red-600" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Collected by payment mode" subtitle={`Last ${d?.window_days} days`}
          actions={<Button size="sm" variant="outline" icon={Download} onClick={csv}>Export CSV</Button>}>
          <BarChart data={(d?.by_mode || []).map((m: any) => ({ label: m.mode, value: Math.round(m.amount) }))} unit="" height={170} />
          <div className="mt-3">
            <DataTable rows={d?.by_mode || []} columns={[
              { key: "mode", label: "Mode", render: r => <span className="font-medium">{r.mode}</span> },
              { key: "count", label: "Transactions" }, { key: "amount", label: "Collected", render: r => INR(r.amount) },
            ]} />
          </div>
        </Panel>
        <Panel title="Settlement match rate" subtitle="Successful transactions reconciled to the fee ledger">
          <div className="flex items-center gap-4">
            <div className="text-3xl font-bold text-lx-navy">{k.settlement_match_rate ?? 0}%</div>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-gradient-to-r from-[#5B74D6] to-[#3048B8]" style={{ width: `${k.settlement_match_rate ?? 0}%` }} />
            </div>
          </div>
          <div className="mt-4">
            <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-400">Exception queue — success not yet settled</div>
            <DataTable rows={d?.exceptions || []} rowKey={r => r.id} columns={[
              { key: "receipt_no", label: "TIN", render: r => <span className="font-mono text-[11.5px] text-lx-primary">{r.receipt_no}</span> },
              { key: "student", label: "Student" }, { key: "amount", label: "Amount", render: r => INR(r.amount) },
            ]} empty={<EmptyState title="No exceptions" description="Every successful transaction is reconciled." icon={CheckCircle2} />} />
          </div>
        </Panel>
      </div>
      <Panel title="Daily collection trend" subtitle={`Last ${d?.window_days} days`}>
        <LineChart data={(d?.trend || []).map((t: any) => ({ label: t.date, value: Math.round(t.collected / 1000) }))} unit="k" />
      </Panel>
    </div>
  );
}

/* ================= ACCOUNTING + SCHOLARSHIPS ================= */
export function AccountingView() {
  const [tab, setTab] = React.useState("ledger");
  const { data, loading, error, reload } = useApi<any>("/api/finance/accounting");
  const [newOpen, setNewOpen] = React.useState(false);
  const [accOpen, setAccOpen] = React.useState(false);
  const [reverse, setReverse] = React.useState<any>(null);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Hero title="Accounting Management" subtitle="Vouchers, ledger, accounts, bank reconciliation and cost centers" icon={BookOpenCheck} />
        <div className="flex gap-2">
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setNewOpen(true)}>New Voucher</Button>
          <Button size="sm" variant="outline" onClick={() => setAccOpen(true)}>Add Account</Button>
        </div>
      </div>
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "ledger", label: "Vouchers" }, { key: "trial", label: "Trial Balance" }, { key: "coa", label: "Chart of Accounts" },
        { key: "bank", label: "Bank Reconciliation" }, { key: "scholarships", label: "Scholarships" },
      ]} />
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {tab === "ledger" && (
            <Panel title="Vouchers" subtitle="Balanced double-entry postings · reverse, never delete">
              <DataTable rows={data?.vouchers || []} columns={[
                { key: "voucher_no", label: "Voucher" }, { key: "kind", label: "Kind" }, { key: "date", label: "Date" },
                { key: "amount", label: "Amount", render: r => INR(r.amount) },
                { key: "narration", label: "Narration", render: r => <span className="line-clamp-1 max-w-[220px]">{r.narration}</span> },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                { key: "act", label: "", className: "text-right", render: r => r.status === "Posted" ? (
                  <Button size="sm" variant="ghost" onClick={() => setReverse(r)}>Reverse</Button>) : (
                  <span className="text-[11px] text-slate-400">{r.status === "Reversed" ? "reversal posted" : "—"}</span>) },
              ]} />
            </Panel>
          )}
          {tab === "trial" && (
            <Panel title={`Trial Balance — Dr ${INR(data?.totals?.dr)} = Cr ${INR(data?.totals?.cr)}`}>
              <DataTable rows={data?.trialBalance || []} columns={[
                { key: "code", label: "Code" }, { key: "name", label: "Account" }, { key: "type", label: "Type" },
                { key: "dr", label: "Debit", render: r => r.dr ? INR(r.dr) : "—" },
                { key: "cr", label: "Credit", render: r => r.cr ? INR(r.cr) : "—" },
              ]} />
            </Panel>
          )}
          {tab === "coa" && (
            <Panel title="Chart of Accounts" actions={<Button size="sm" variant="outline" icon={Plus} onClick={() => setAccOpen(true)}>Add Account</Button>}>
              <DataTable rows={data?.accounts || []} columns={[
                { key: "code", label: "Code" }, { key: "name", label: "Account" }, { key: "type", label: "Type", render: r => <StatusChip status={r.type} /> },
              ]} />
            </Panel>
          )}
          {tab === "bank" && (
            <Panel title="Bank Reconciliation">
              <DataTable rows={data?.bank || []} columns={[
                { key: "txn_date", label: "Date" }, { key: "description", label: "Description" },
                { key: "amount", label: "Amount", render: r => INR(r.amount) },
                { key: "kind", label: "Type" },
                { key: "reconciled", label: "Status", render: r => <StatusChip status={r.reconciled ? "Approved" : "Pending"} /> },
              ]} />
            </Panel>
          )}
          {tab === "scholarships" && (
            <Panel title="Scholarships & Grants">
              <DataTable rows={data?.scholarships || []} columns={[
                { key: "name", label: "Program", render: r => <span className="font-medium">{r.name}</span> },
                { key: "kind", label: "Kind" }, { key: "coverage_percent", label: "Coverage", render: r => `${r.coverage_percent}%` },
                { key: "budget", label: "Budget", render: r => INR(r.budget) },
                { key: "disbursed", label: "Disbursed", render: r => INR(r.disbursed) },
                { key: "applications", label: "Applications" },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
              ]} />
            </Panel>
          )}
        </>
      )}
      <NewVoucherModal open={newOpen} onClose={() => setNewOpen(false)} onDone={() => reload()} accounts={data?.accounts || []} />
      <AddAccountModal open={accOpen} onClose={() => setAccOpen(false)} onDone={() => reload()} />
      <ReverseVoucherModal open={!!reverse} onClose={() => setReverse(null)} onDone={() => reload()} voucher={reverse} />
    </div>
  );
}

export function ScholarshipsView() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/accounting");
  return (
    <div className="space-y-4">
      <Hero title="Scholarships & Grants" subtitle="Programs, eligibility, approvals & disbursements" icon={Sparkles} />
      <Panel title="Programs" subtitle="NEW module — approvals follow the same human-review rules as fee proposals">
        {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.scholarships || []} columns={[
            { key: "name", label: "Program", render: r => <span className="font-medium">{r.name}</span> },
            { key: "kind", label: "Kind" }, { key: "eligibility", label: "Eligibility", render: r => <span className="line-clamp-1 max-w-[260px]">{r.eligibility}</span> },
            { key: "coverage_percent", label: "Coverage", render: r => `${r.coverage_percent}%` },
            { key: "budget", label: "Budget", render: r => INR(r.budget) },
            { key: "applications", label: "Applications" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          ]} />
        )}
      </Panel>
    </div>
  );
}

/* ===== WHAT-FEE SIMULATOR (wow) — model a revision before the board sees it ===== */
function FeeSimulator() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/fee/simulator");
  const [changes, setChanges] = React.useState<Record<string, number>>({});
  const [result, setResult] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const heads = data?.heads || [];
  const simulate = async () => {
    setBusy(true); setErr(""); setResult(null);
    try { const r = await api<any>("/api/finance/fee/simulator", { method: "POST", body: JSON.stringify({ changes }) }); setResult(r); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const pct = (id: number) => changes[String(id)] ?? 0;
  const setPct = (id: number, v: number) => setChanges(c => ({ ...c, [String(id)]: v }));
  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
        <Panel title="Adjust fee heads" subtitle="Drag or type a revision — nothing is saved until the board approves a real structure change">
          <div className="space-y-3">
            {heads.map((h: any) => (
              <div key={h.id} className="rounded-xl border border-lx-border bg-white px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[13px] font-semibold text-lx-navy">{h.name}</span>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-px text-[10px] font-bold text-slate-500">{h.code}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="range" min={-20} max={25} step={1} value={pct(h.id)} onChange={e => setPct(h.id, Number(e.target.value))}
                      className="h-1.5 w-36 accent-[#3048B8]" />
                    <span className={`w-14 rounded-md px-1.5 py-0.5 text-center text-[11.5px] font-bold ${pct(h.id) > 0 ? "bg-emerald-50 text-lx-positive" : pct(h.id) < 0 ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-400"}`}>
                      {pct(h.id) > 0 ? "+" : ""}{pct(h.id)}%
                    </span>
                  </div>
                </div>
              </div>
            ))}
            <div className="flex items-center gap-2 pt-1">
              <Button variant="primary" icon={Calculator} disabled={busy} onClick={simulate}>{busy ? "Projecting…" : "Project impact"}</Button>
              <Button variant="outline" onClick={() => { setChanges({}); setResult(null); }}>Reset</Button>
            </div>
          </div>
        </Panel>
        <Panel title="Projection" subtitle="Live invoice base × structure weights — annualised">
          {err && <Banner tone="danger">{err}</Banner>}
          {!result ? (
            <div className="rounded-xl border-2 border-dashed border-lx-border bg-lx-soft/40 px-4 py-8 text-center">
              <Calculator className="mx-auto h-6 w-6 text-slate-300" />
              <p className="mt-2 text-[12.5px] text-slate-500">Set one or more revisions and project — the model applies an affordability elasticity to collection rates.</p>
              <p className="mt-1 text-[11px] text-slate-400">{data?.assumptions?.note}</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className={`rounded-xl px-3.5 py-3 ${result.net_delta >= 0 ? "border border-emerald-200 bg-emerald-50/70" : "border border-red-200 bg-red-50/70"}`}>
                <div className={`text-[11px] font-bold uppercase tracking-wide ${result.net_delta >= 0 ? "text-lx-positive" : "text-red-600"}`}>{result.verdict}</div>
                <div className="mt-0.5 text-[20px] font-bold text-lx-navy">{result.net_delta >= 0 ? "+" : "−"}{INR(Math.abs(result.net_delta))} <span className="text-[12px] font-medium text-slate-500">net / year</span></div>
                <div className="text-[11.5px] text-lx-ink">Gross billing {INR(result.annual_delta)} higher, offset by collection-rate risk.</div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                {[["Annual billed (now)", INR(result.current_annual)], ["Annual billed (projected)", INR(result.projected_annual)],
                  ["Collection rate (now)", `${result.collection_rate_current}%`], ["Collection rate (projected)", `${result.collection_rate_projected}%`],
                  ["Net collected (now)", INR(result.net_current)], ["Net collected (projected)", INR(result.net_projected)],
                  ["Scholarship buffer", INR(result.scholarship_buffer)], ["Elasticity used", `${result.elasticity} default-pts per 1%`]].map(([l, v]) => (
                  <div key={l as string} className="rounded-lg border border-lx-border bg-white px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-slate-400">{l}</div>
                    <div className="font-bold text-lx-navy">{v}</div>
                  </div>
                ))}
              </div>
              <BarChart height={130} unit={CUR()} data={[
                { label: "Now", value: Math.round(result.net_current / 100000) },
                { label: "Projected", value: Math.round(result.net_projected / 100000), tone: "#3048B8" },
              ]} />
              <p className="text-[11px] text-slate-400">{result.note}</p>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
