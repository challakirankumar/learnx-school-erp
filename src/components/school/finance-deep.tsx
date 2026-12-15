"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Finance — PDF §14-16: hub cards (Fee Management, Scholarships & Grants, Accounting
// Management, Financial Planning, Payroll & Payables, Online Payment Gateway).
// Fee tabs: Collections/Defaulters/Reminders/Collect Fees/Proposals/Invoices/Structure/Reports.
// Accounting: Dashboard/Chart of Accounts/Vouchers/General Ledger/Trial Balance/Bank Recon.
// Planning: Budget/Budget vs Actual/Expense Approvals/P&L/Cash Flow/Vendors & POs/Designated Funds.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Wallet, GraduationCap, BookOpen, PieChart, Banknote, CreditCard, Plus, Search, Download,
  CheckCircle2, XCircle, RefreshCw, Link2,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { Breadcrumbs, PageHeader } from "@/components/school/shared";
import { KpiCard, TabBar, DataTable, Pager, Panel, Chip, Bar, FilterBar, Money } from "@/components/school/hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";

export function FinanceDeepView() {
  const [area, setArea] = useState("hub");
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      {area === "hub" && <FinanceHub onOpen={setArea} />}
      {area === "fee" && <FeeArea />}
      {area === "scholarships" && <ScholarshipsArea />}
      {area === "accounting" && <AccountingArea />}
      {area === "planning" && <PlanningArea />}
      {area === "gateway" && <GatewayArea />}
    </div>
  );
}

function FinanceHub({ onOpen }: { onOpen: (a: string) => void }) {
  const fee = useQuery({ queryKey: ["fee-overview"], queryFn: () => api<any>("/fee/overview") });
  const acc = useQuery({ queryKey: ["acc-dashboard"], queryFn: () => api<any>("/accounting/dashboard") });
  const plan = useQuery({ queryKey: ["finplan-overview"], queryFn: () => api<any>("/finplan/overview") });
  const cards = [
    { title: "Fee Management", desc: "Collections, defaulters, reminders, invoices, structure and reports.", icon: <Wallet className="h-[18px] w-[18px]" />, route: "fee", meta: `${fee.data?.collection_rate ?? "—"}% collected` },
    { title: "Scholarships & Grants", desc: "Programs, applications, review and disbursement.", icon: <GraduationCap className="h-[18px] w-[18px]" />, route: "scholarships", meta: "Programs" },
    { title: "Accounting Management", desc: "Chart of accounts, vouchers, ledger, trial balance, bank reconciliation.", icon: <BookOpen className="h-[18px] w-[18px]" />, route: "accounting", meta: "Double-entry" },
    { title: "Financial Planning", desc: "Budgets, expense approvals, P&L, cash flow, vendors & POs, designated funds.", icon: <PieChart className="h-[18px] w-[18px]" />, route: "planning", meta: "Planning" },
    { title: "Payroll & Payables", desc: "Payroll runs, payslips and statutory configuration (with Staff/HR).", icon: <Banknote className="h-[18px] w-[18px]" />, route: "payroll", meta: "Monthly" },
    { title: "Online Payment Gateway", desc: "Gateway transactions, settlements, failures and refunds.", icon: <CreditCard className="h-[18px] w-[18px]" />, route: "gateway", meta: "Razorpay · Billdesk" },
  ];
  return (
    <>
      <PageHeader title="Finance" description="Fee management, accounting, planning and payroll on a connected ledger." />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Billed" value={<Money v={fee.data?.billed} />} icon={<Wallet className="h-5 w-5" />} />
        <KpiCard label="Collected" value={<Money v={fee.data?.collected} />} tone="green" sub={`${fee.data?.collection_rate ?? 0}% rate`} icon={<CheckCircle2 className="h-5 w-5" />} />
        <KpiCard label="Outstanding" value={<Money v={fee.data?.outstanding} />} tone="orange" icon={<Wallet className="h-5 w-5" />} />
        <KpiCard label="Defaulters" value={fee.data?.defaulters ?? "—"} tone="red" icon={<XCircle className="h-5 w-5" />} />
        <KpiCard label="Vouchers (pending)" value={acc.data?.pending?.n ?? "—"} tone="purple" sub={`${plan.data?.pendingExpenses?.n ?? 0} expense requests`} icon={<BookOpen className="h-5 w-5" />} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <button key={c.title} onClick={() => c.route === "payroll" ? onOpen("fee") : onOpen(c.route)}
            className="group bg-white rounded-2xl border border-[#D8E0EF] p-5 text-left hover:shadow-md hover:border-[#4169C9]/40 transition-all flex flex-col min-h-[148px]">
            <div className="w-9 h-9 rounded-xl bg-[#EDF3FF] text-[#4169C9] flex items-center justify-center">{c.icon}</div>
            <p className="mt-3 font-bold text-[14.5px] text-[#182E55]">{c.title}</p>
            <p className="mt-1 text-[12.5px] text-slate-500 leading-relaxed flex-1">{c.desc}</p>
            <span className="mt-3 text-[11px] font-medium text-slate-400">{c.meta}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/* ================= Fee Management (8 tabs) ================= */
function FeeArea() {
  const [tab, setTab] = useState("collections");
  return (
    <>
      <PageHeader title="Fee Management" description="Collections, defaulters, reminders, proposals, invoices, structure and reports." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "collections", label: "Collections" }, { key: "defaulters", label: "Defaulters" },
        { key: "reminders", label: "Reminders" }, { key: "collect", label: "Collect Fees" },
        { key: "proposals", label: "Proposals" }, { key: "invoices", label: "Invoices" },
        { key: "structure", label: "Structure" }, { key: "reports", label: "Reports" },
      ]} />
      {tab === "collections" && <CollectionsTab />}
      {tab === "defaulters" && <DefaultersTab />}
      {tab === "reminders" && <RemindersTab />}
      {tab === "collect" && <CollectTab />}
      {tab === "proposals" && <ProposalsTab />}
      {tab === "invoices" && <InvoicesTab />}
      {tab === "structure" && <StructureTab />}
      {tab === "reports" && <FeeReportsTab />}
    </>
  );
}

function CollectionsTab() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["fee-collections", page, search],
    queryFn: () => api<any>(`/fee/collections?page=${page}&limit=15${search ? `&search=${encodeURIComponent(search)}` : ""}`),
    placeholderData: (p: any) => p,
  });
  return (
    <div className="space-y-4">
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search student or invoice…" className="pl-9 h-9 rounded-xl" />
        </div>
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable rows={data?.rows || []} columns={[
            { key: "receipt_no", label: "Receipt", render: (r) => <span className="font-semibold text-[#4169C9]">{r.receipt_no}</span> },
            { key: "full_name", label: "Student", render: (r) => (<div><p className="font-semibold text-[#182E55]">{r.full_name}</p><p className="text-[11px] text-slate-400">{r.grade} {r.section} · {r.invoice_no}</p></div>) },
            { key: "term", label: "Term" },
            { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
            { key: "method", label: "Method", render: (r) => <Chip>{r.method}</Chip> },
            { key: "paid_at", label: "Paid", render: (r) => fmtDate(r.paid_at?.slice(0, 10)) },
          ]} />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function DefaultersTab() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ["fee-defaulters", page], queryFn: () => api<any>(`/fee/defaulters?page=${page}&limit=15`), placeholderData: (p: any) => p });
  return (
    <div className="space-y-4">
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable rows={data?.rows || []} columns={[
            { key: "full_name", label: "Student", render: (r) => (<div><p className="font-semibold text-[#182E55]">{r.full_name}</p><p className="text-[11px] text-slate-400">{r.admission_no} · {r.grade} {r.section}</p></div>) },
            { key: "guardian_name", label: "Guardian", render: (r) => (<div><p>{r.guardian_name}</p><p className="text-[11px] text-slate-400">{r.guardian_phone}</p></div>) },
            { key: "invoices", label: "Invoices" },
            { key: "outstanding", label: "Outstanding", render: (r) => <span className="font-bold text-red-600">{CUR()}{Number(r.outstanding).toLocaleString(NLOC())}</span> },
            { key: "oldest_due", label: "Oldest due", render: (r) => fmtDate(r.oldest_due) },
            { key: "reminders_sent", label: "Reminders", render: (r) => <span className={r.reminders_sent ? "text-orange-600 font-semibold" : ""}>{r.reminders_sent}</span> },
          ]} />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function RemindersTab() {
  const { data, isLoading } = useQuery({ queryKey: ["fee-reminders"], queryFn: () => api<any>("/fee/reminders") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <KpiCard label="Total reminders" value={data?.summary?.total ?? "—"} />
        <KpiCard label="Sent" value={data?.summary?.sent ?? "—"} tone="green" />
        <KpiCard label="Queued" value={data?.summary?.queued ?? "—"} tone="orange" />
      </div>
      <DataTable rows={data?.rows || []} columns={[
        { key: "invoice_no", label: "Invoice" },
        { key: "full_name", label: "Student", render: (r) => <span className="font-semibold text-[#182E55]">{r.full_name}</span> },
        { key: "grade", label: "Grade" },
        { key: "channel", label: "Channel", render: (r) => <Chip>{r.channel}</Chip> },
        { key: "sent_at", label: "Sent", render: (r) => r.sent_at ? fmtDate(r.sent_at.slice(0, 10)) : "—" },
        { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
      ]} />
    </div>
  );
}

function CollectTab() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [invoice, setInvoice] = useState<any>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["collect-invoices", search],
    queryFn: () => api<any>(`/finance/invoices?page=1&limit=12${search ? `&q=${encodeURIComponent(search)}` : ""}`),
  });
  const collect = async () => {
    try {
      await api("/finance/payments", { method: "POST", body: { invoice_id: invoice.id, amount: invoice.amount - invoice.paid_amount, method: "Cash" } });
      toast({ title: "Payment recorded", description: `${invoice.invoice_no} → PAID. Receipt generated.` });
      setInvoice(null);
      qc.invalidateQueries({ queryKey: ["collect-invoices"] });
      qc.invalidateQueries({ queryKey: ["fee-overview"] });
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Panel title="Search student / invoice" className="lg:col-span-2">
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by student name…" className="pl-9 h-9 rounded-xl" />
        </div>
        {isLoading ? <Skeleton className="h-48 rounded-xl" /> : (
          <DataTable dense rows={(data?.rows || []).filter((r: any) => r.status !== "PAID").slice(0, 10)} onRow={(r) => setInvoice(r)} columns={[
            { key: "invoice_no", label: "Invoice" },
            { key: "full_name", label: "Student", render: (r) => <span className="font-medium text-[#182E55]">{r.full_name || r.student_name}</span> },
            { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
            { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
          ]} empty="No pending invoices" />
        )}
      </Panel>
      <Panel title="Collect payment">
        {invoice ? (
          <div className="space-y-3">
            <p className="text-[13px] text-slate-600">Invoice <span className="font-semibold text-[#182E55]">{invoice.invoice_no}</span></p>
            <div className="bg-[#F5F7FB] rounded-xl p-3.5 space-y-1.5 text-[13px]">
              <p className="flex justify-between"><span className="text-slate-500">Total</span><Money v={invoice.amount} /></p>
              <p className="flex justify-between"><span className="text-slate-500">Paid</span><Money v={invoice.paid_amount} /></p>
              <p className="flex justify-between font-bold text-[#182E55]"><span>Balance</span><Money v={invoice.amount - invoice.paid_amount} /></p>
            </div>
            <Button onClick={collect} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700">Record payment & issue receipt</Button>
            <p className="text-[11px] text-slate-400 leading-relaxed">Payment creates a receipt, updates the invoice and posts to the fee ledger.</p>
          </div>
        ) : <p className="text-[13px] text-slate-400 py-8 text-center">Select an invoice to collect a payment</p>}
      </Panel>
    </div>
  );
}

function ProposalsTab() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["fee-proposals"], queryFn: () => api<any>("/fee/proposals") });
  const decide = async (id: number, decision: string) => {
    await api(`/fee/proposals/${id}/decision`, { method: "POST", body: { decision } });
    toast({ title: `Proposal ${decision}` });
    qc.invalidateQueries({ queryKey: ["fee-proposals"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "full_name", label: "Student", render: (r) => (<div><p className="font-semibold text-[#182E55]">{r.full_name}</p><p className="text-[11px] text-slate-400">{r.grade} {r.section}</p></div>) },
      { key: "type", label: "Type", render: (r) => <Chip>{r.type}</Chip> },
      { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
      { key: "reason", label: "Reason" },
      { key: "requested_by", label: "Requested by" },
      { key: "created_at", label: "Date", render: (r) => fmtDate(r.created_at?.slice(0, 10)) },
      { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
      { key: "act", label: "Action", render: (r) => r.status === "pending" ? (
        <div className="flex gap-1.5">
          <button onClick={() => decide(r.id, "approved")} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11.5px] font-semibold hover:bg-emerald-100">Approve</button>
          <button onClick={() => decide(r.id, "rejected")} className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-[11.5px] font-semibold hover:bg-red-100">Reject</button>
        </div>
      ) : "—" },
    ]} />
  );
}

function InvoicesTab() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ["fin-invoices", page], queryFn: () => api<any>(`/finance/invoices?page=${page}&limit=15`), placeholderData: (p: any) => p });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <>
      <DataTable rows={data?.rows || []} columns={[
        { key: "invoice_no", label: "Invoice", render: (r) => <span className="font-semibold text-[#4169C9]">{r.invoice_no}</span> },
        { key: "student", label: "Student", render: (r) => r.full_name || r.student_name || "—" },
        { key: "term", label: "Term" },
        { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
        { key: "paid_amount", label: "Paid", render: (r) => <Money v={r.paid_amount} /> },
        { key: "due_date", label: "Due", render: (r) => fmtDate(r.due_date) },
        { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
      ]} />
      <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
    </>
  );
}

function StructureTab() {
  const { data, isLoading } = useQuery({ queryKey: ["fee-structure"], queryFn: () => api<any>("/fee/structure") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "grade", label: "Grade", render: (r) => <span className="font-semibold text-[#182E55]">{r.grade}</span> },
      { key: "tuition_annual", label: "Tuition (annual)", render: (r) => <Money v={r.tuition_annual} /> },
      { key: "activities_annual", label: "Activities", render: (r) => <Money v={r.activities_annual} /> },
      { key: "transport_annual", label: "Transport", render: (r) => <Money v={r.transport_annual} /> },
      { key: "total", label: "Total", render: (r) => <Money v={r.tuition_annual + r.activities_annual + r.transport_annual} /> },
      { key: "students", label: "Students" },
    ]} />
  );
}

function FeeReportsTab() {
  const { data, isLoading } = useQuery({ queryKey: ["fee-reports"], queryFn: () => api<any>("/fee/reports") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <Panel title="Billed vs collected by grade" actions={<Button variant="outline" size="sm" className="rounded-lg border-[#D8E0EF]"><Download className="h-3.5 w-3.5 mr-1" />Export</Button>}>
        <DataTable dense rows={data?.byGrade || []} columns={[
          { key: "grade", label: "Grade" }, { key: "students", label: "Students" },
          { key: "billed", label: "Billed", render: (r) => <Money v={r.billed} /> },
          { key: "collected", label: "Collected", render: (r) => <Money v={r.collected} /> },
          { key: "outstanding", label: "Outstanding", render: (r) => <span className="text-orange-600 font-semibold">{CUR()}{Number(r.outstanding).toLocaleString(NLOC())}</span> },
          { key: "rate", label: "Rate", render: (r) => <div className="flex items-center gap-2"><Bar pct={(r.collected / Math.max(1, r.billed)) * 100} tone="green" /><span className="text-[12px] font-semibold">{Math.round((r.collected / Math.max(1, r.billed)) * 100)}%</span></div> },
        ]} />
      </Panel>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Collections by method">
          <DataTable dense rows={data?.byMethod || []} columns={[
            { key: "method", label: "Method" }, { key: "n", label: "Payments" },
            { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
          ]} />
        </Panel>
        <Panel title="Monthly collection trend">
          <div className="space-y-2.5">
            {(data?.monthly || []).slice(-8).map((m: any) => (
              <div key={m.m} className="flex items-center gap-3">
                <span className="w-20 text-[12.5px] text-slate-600">{m.m}</span>
                <div className="flex-1"><Bar pct={(m.collected / Math.max(1, Math.max(...data.monthly.slice(-8).map((x: any) => x.collected)))) * 100} tone="green" /></div>
                <span className="text-[12px] font-semibold text-[#182E55] w-24 text-right">{CUR()}{Number(m.collected).toLocaleString(NLOC())}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ================= Scholarships ================= */
function ScholarshipsArea() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["scholarships"], queryFn: () => api<any>("/scholarships/applications") });
  const { data: programs } = useQuery({ queryKey: ["scholarship-programs"], queryFn: () => api<any>("/scholarships/programs") });
  const decide = async (id: number, decision: string) => {
    await api(`/scholarships/applications/${id}/decision`, { method: "POST", body: { decision } });
    toast({ title: `Application ${decision}` });
    qc.invalidateQueries({ queryKey: ["scholarships"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <>
      <PageHeader title="Scholarships & Grants" description="Programs, applications, review and disbursement." />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(programs?.rows || []).map((p: any) => (
          <Panel key={p.id}>
            <div className="flex items-start justify-between">
              <p className="font-bold text-[14px] text-[#182E55]">{p.name}</p>
              <Chip status="active">{p.status}</Chip>
            </div>
            <p className="text-[12px] text-slate-500 mt-1">{p.description}</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[11px] text-slate-400">Coverage</p><p className="font-bold text-[#182E55]">{p.coverage_pct}%</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[11px] text-slate-400">Budget</p><p className="font-bold text-[#182E55]">{CUR()}{(p.annual_budget / 100000).toFixed(1)}L</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[11px] text-slate-400">Applied</p><p className="font-bold text-[#182E55]">{p.applications}</p></div>
            </div>
          </Panel>
        ))}
      </div>
      <Panel title="Applications">
        <DataTable rows={data?.rows || []} columns={[
          { key: "full_name", label: "Student", render: (r) => (<div><p className="font-semibold text-[#182E55]">{r.full_name}</p><p className="text-[11px] text-slate-400">{r.grade} {r.section} · {r.admission_no}</p></div>) },
          { key: "program", label: "Program" },
          { key: "family_income", label: "Family income", render: (r) => <Money v={r.family_income} /> },
          { key: "requested_amount", label: "Requested", render: (r) => <Money v={r.requested_amount} /> },
          { key: "applied_at", label: "Applied", render: (r) => fmtDate(r.applied_at?.slice(0, 10)) },
          { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status.replace("_", " ")}</Chip> },
          { key: "act", label: "Action", render: (r) => ["submitted", "under_review"].includes(r.status) ? (
            <div className="flex gap-1.5">
              <button onClick={() => decide(r.id, "approved")} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11.5px] font-semibold">Approve</button>
              <button onClick={() => decide(r.id, "rejected")} className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-[11.5px] font-semibold">Reject</button>
            </div>
          ) : "—" },
        ]} />
      </Panel>
    </>
  );
}

/* ================= Accounting Management ================= */
function AccountingArea() {
  const [tab, setTab] = useState("dashboard");
  return (
    <>
      <PageHeader title="Accounting Management" description="Chart of accounts, double-entry vouchers, general ledger, trial balance and bank reconciliation." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "dashboard", label: "Dashboard" }, { key: "coa", label: "Chart of Accounts" },
        { key: "vouchers", label: "Vouchers" }, { key: "ledger", label: "General Ledger" },
        { key: "trial", label: "Trial Balance" }, { key: "recon", label: "Bank Reconciliation" },
      ]} />
      {tab === "dashboard" && <AccDashboard />}
      {tab === "coa" && <ChartOfAccounts />}
      {tab === "vouchers" && <Vouchers />}
      {tab === "ledger" && <GeneralLedger />}
      {tab === "trial" && <TrialBalance />}
      {tab === "recon" && <BankRecon />}
    </>
  );
}

function AccDashboard() {
  const { data, isLoading } = useQuery({ queryKey: ["acc-dashboard"], queryFn: () => api<any>("/accounting/dashboard") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <KpiCard label="Posted vouchers" value={data?.posted?.n ?? "—"} sub={<Money v={data?.posted?.amount} />} icon={<BookOpen className="h-5 w-5" />} />
      <KpiCard label="Pending approval" value={data?.pending?.n ?? "—"} tone="orange" icon={<RefreshCw className="h-5 w-5" />} />
      <KpiCard label="Unmatched bank txns" value={data?.unmatched?.n ?? "—"} tone="red" sub={<Money v={data?.unmatched?.amount} />} icon={<XCircle className="h-5 w-5" />} />
      <KpiCard label="Posted this month" value={<Money v={data?.thisMonth?.amount} />} tone="green" icon={<CheckCircle2 className="h-5 w-5" />} />
    </div>
  );
}

function ChartOfAccounts() {
  const { data, isLoading } = useQuery({ queryKey: ["acc-accounts"], queryFn: () => api<any>("/accounting/accounts") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable dense rows={data?.rows || []} columns={[
      { key: "code", label: "Code", render: (r) => <span className="font-mono text-[12px] font-semibold text-[#4169C9]">{r.code}</span> },
      { key: "name", label: "Account", render: (r) => <span className={r.parent_code === null ? "font-bold text-[#182E55]" : "pl-3"}>{r.parent_code === null ? "" : "└ "}{r.name}</span> },
      { key: "type", label: "Type", render: (r) => <Chip>{r.type}</Chip> },
      { key: "balance", label: "Balance (Dr)", render: (r) => <span className={r.balance < 0 ? "text-red-600" : "text-[#182E55] font-medium"}>{CUR()}{Number(Math.abs(r.balance)).toLocaleString(NLOC())}{r.balance < 0 ? " Cr" : ""}</span> },
      { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
    ]} />
  );
}

function Vouchers() {
  const qc = useQueryClient();
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<any>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["acc-vouchers", type, status, page],
    queryFn: () => api<any>(`/accounting/vouchers?page=${page}&limit=15${type ? `&type=${type}` : ""}${status ? `&status=${status}` : ""}`),
    placeholderData: (p: any) => p,
  });
  const d = useQuery({ queryKey: ["acc-voucher", detail?.id], queryFn: () => api<any>(`/accounting/vouchers/${detail.id}`), enabled: !!detail });
  const post = async (id: number) => {
    try {
      await api(`/accounting/vouchers/${id}/post`, { method: "POST" });
      toast({ title: "Voucher posted", description: "Ledger entries created." });
      qc.invalidateQueries({ queryKey: ["acc-vouchers"] }); qc.invalidateQueries({ queryKey: ["acc-voucher", id] });
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  const reverse = async (id: number, no: string) => {
    try {
      const r = await api<any>(`/accounting/vouchers/${id}/reverse`, { method: "POST", body: { reason: "Correction requested" } });
      toast({ title: "Voucher reversed", description: `${no} → ${r.reversal_no} (reversal posted)` });
      qc.invalidateQueries({ queryKey: ["acc-vouchers"] });
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  if (detail) {
    const v = d.data?.voucher, lines = d.data?.lines || [];
    return (
      <>
        <PageHeader title={v?.voucher_no} description={`${v?.type} · ${fmtDate(v?.voucher_date)} · ${v?.narration}`}
          actions={<div className="flex gap-2">
            {v?.status !== "posted" && <Button onClick={() => post(v.id)} className="rounded-xl bg-emerald-600 hover:bg-emerald-700">Post voucher</Button>}
            {v?.status === "posted" && <Button onClick={() => reverse(v.id, v.voucher_no)} variant="outline" className="rounded-xl border-red-200 text-red-600 hover:bg-red-50">Reverse</Button>}
            <Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setDetail(null)}>Back</Button>
          </div>} />
        <div className="grid grid-cols-3 gap-3">
          <KpiCard label="Amount" value={<Money v={v?.amount} />} />
          <KpiCard label="Status" value={v?.status} tone={v?.status === "posted" ? "green" : "orange"} />
          <KpiCard label="Balanced" value={d.data?.balanced ? "Yes ✓" : "No ✗"} tone={d.data?.balanced ? "green" : "red"} />
        </div>
        <Panel title="Voucher lines (double entry)">
          <DataTable dense rows={lines} columns={[
            { key: "code", label: "Account code" },
            { key: "account_name", label: "Account" },
            { key: "debit", label: "Debit", render: (r) => r.debit ? <Money v={r.debit} /> : "—" },
            { key: "credit", label: "Credit", render: (r) => r.credit ? <Money v={r.credit} /> : "—" },
            { key: "memo", label: "Memo" },
          ]} />
        </Panel>
      </>
    );
  }
  return (
    <div className="space-y-4">
      <FilterBar>
        <TabBar active={type} onChange={(t) => { setType(t); setPage(1); }} tabs={[{ key: "", label: "All types" }, { key: "Journal", label: "Journal" }, { key: "Payment", label: "Payment" }, { key: "Receipt", label: "Receipt" }, { key: "Contra", label: "Contra" }]} />
        <TabBar active={status} onChange={(s) => { setStatus(s); setPage(1); }} tabs={[{ key: "", label: "All statuses" }, { key: "draft", label: "Draft" }, { key: "pending_approval", label: "Pending" }, { key: "posted", label: "Posted" }]} />
        <Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl ml-auto"><Plus className="h-4 w-4 mr-1.5" />New voucher</Button>
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable onRow={(r) => setDetail(r)} rows={data?.rows || []} columns={[
            { key: "voucher_no", label: "Voucher", render: (r) => <span className="font-semibold text-[#4169C9]">{r.voucher_no}</span> },
            { key: "type", label: "Type", render: (r) => <Chip>{r.type}</Chip> },
            { key: "voucher_date", label: "Date", render: (r) => fmtDate(r.voucher_date) },
            { key: "narration", label: "Narration", render: (r) => <span className="line-clamp-1 max-w-[240px]">{r.narration}</span> },
            { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
            { key: "cost_centre", label: "Cost centre" },
            { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status.replace("_", " ")}</Chip> },
          ]} />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function GeneralLedger() {
  const [account, setAccount] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ["acc-ledger", account, page], queryFn: () => api<any>(`/accounting/ledger?page=${page}&limit=20${account ? `&account_id=${account}` : ""}`), placeholderData: (p: any) => p });
  return (
    <div className="space-y-4">
      <FilterBar>
        <select value={account} onChange={(e) => { setAccount(e.target.value); setPage(1); }} className="h-9 rounded-xl border border-[#D8E0EF] px-3 text-[13px] bg-white min-w-[280px]">
          <option value="">All accounts</option>
          {(data?.accounts || []).map((a: any) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
        </select>
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable dense rows={data?.rows || []} columns={[
            { key: "voucher_date", label: "Date", render: (r) => fmtDate(r.voucher_date) },
            { key: "voucher_no", label: "Voucher", render: (r) => <span className="font-semibold text-[#4169C9]">{r.voucher_no}</span> },
            { key: "account_name", label: "Account" },
            { key: "narration", label: "Narration", render: (r) => <span className="line-clamp-1 max-w-[220px]">{r.narration}</span> },
            { key: "cost_centre", label: "Cost centre" },
            { key: "debit", label: "Debit", render: (r) => r.debit ? <Money v={r.debit} /> : "—" },
            { key: "credit", label: "Credit", render: (r) => r.credit ? <Money v={r.credit} /> : "—" },
          ]} />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function TrialBalance() {
  const { data, isLoading } = useQuery({ queryKey: ["acc-trial"], queryFn: () => api<any>("/accounting/trial-balance") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <KpiCard label="Total debit" value={<Money v={data?.totalDebit} />} />
        <KpiCard label="Total credit" value={<Money v={data?.totalCredit} />} tone="purple" />
        <KpiCard label="Balanced" value={data?.balanced ? "Yes ✓" : "No ✗"} tone={data?.balanced ? "green" : "red"} />
      </div>
      <DataTable dense rows={data?.rows || []} columns={[
        { key: "code", label: "Code", render: (r) => <span className="font-mono text-[12px] font-semibold text-[#4169C9]">{r.code}</span> },
        { key: "name", label: "Account" },
        { key: "type", label: "Type", render: (r) => <Chip>{r.type}</Chip> },
        { key: "debit", label: "Debit", render: (r) => r.debit ? <Money v={r.debit} /> : "—" },
        { key: "credit", label: "Credit", render: (r) => r.credit ? <Money v={r.credit} /> : "—" },
      ]} />
    </div>
  );
}

function BankRecon() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["acc-recon"], queryFn: () => api<any>("/accounting/bank-recon") });
  const match = async (id: number) => {
    await api(`/accounting/bank-recon/${id}/match`, { method: "POST" });
    toast({ title: "Transaction matched" });
    qc.invalidateQueries({ queryKey: ["acc-recon"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <KpiCard label="Matched" value={data?.summary?.matched ?? "—"} tone="green" />
        <KpiCard label="Unmatched" value={data?.summary?.unmatched ?? "—"} tone="orange" />
        <KpiCard label="Duplicates" value={data?.summary?.duplicate ?? "—"} tone="red" />
      </div>
      <Panel title="Bank statement lines" actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl h-8"><RefreshCw className="h-3.5 w-3.5 mr-1.5" />Bank Recon</Button>}>
        <DataTable rows={data?.rows || []} columns={[
          { key: "txn_date", label: "Date", render: (r) => fmtDate(r.txn_date) },
          { key: "description", label: "Description" },
          { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
          { key: "direction", label: "Direction", render: (r) => <Chip status={r.direction === "credit" ? "ok" : "failed"}>{r.direction}</Chip> },
          { key: "reference", label: "Reference", render: (r) => <span className="font-mono text-[12px]">{r.reference}</span> },
          { key: "status", label: "Status", render: (r) => <Chip status={r.status === "matched" ? "matched" : r.status === "duplicate" ? "failed" : "unmatched"}>{r.status_label}</Chip> },
          { key: "act", label: "Action", render: (r) => r.status === "unmatched" ? (
            <button onClick={() => match(r.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF3FF] text-[#4169C9] text-[11.5px] font-semibold hover:bg-[#4169C9] hover:text-white"><Link2 className="h-3 w-3" />Match</button>
          ) : "—" },
        ]} />
      </Panel>
    </div>
  );
}

/* ================= Financial Planning ================= */
function PlanningArea() {
  const [tab, setTab] = useState("budget");
  return (
    <>
      <PageHeader title="Financial Planning" description="Budget, budget vs actual, expense approvals, P&L, cash flow, vendors & POs, designated funds." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "budget", label: "Budget" }, { key: "bva", label: "Budget vs Actual" },
        { key: "expenses", label: "Expense Approvals" }, { key: "pnl", label: "P&L Statement" },
        { key: "cashflow", label: "Cash Flow" }, { key: "vendors", label: "Vendors & POs" }, { key: "funds", label: "Designated Funds" },
      ]} />
      {tab === "budget" && <Budgets />}
      {tab === "bva" && <BudgetVsActual />}
      {tab === "expenses" && <Expenses />}
      {tab === "pnl" && <Pnl />}
      {tab === "cashflow" && <CashFlow />}
      {tab === "vendors" && <VendorsPos />}
      {tab === "funds" && <Funds />}
    </>
  );
}

function Budgets() {
  const { data, isLoading } = useQuery({ queryKey: ["finplan-budgets"], queryFn: () => api<any>("/finplan/budgets") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <Panel title="Budget lines 2026-27" actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl h-8"><Plus className="h-3.5 w-3.5 mr-1.5" />Budget Line</Button>}>
      <DataTable rows={data?.rows || []} columns={[
        { key: "department", label: "Department" },
        { key: "category", label: "Category" },
        { key: "budget_amount", label: "Budget", render: (r) => <Money v={r.budget_amount} /> },
        { key: "committed", label: "Committed (PO)", render: (r) => <Money v={r.committed} /> },
        { key: "actual", label: "Actual", render: (r) => <Money v={r.actual} /> },
        { key: "pending", label: "Pending", render: (r) => <Money v={r.pending} /> },
        { key: "used_pct", label: "Used", render: (r) => <div className="flex items-center gap-2"><Bar pct={r.used_pct} tone={r.used_pct > 85 ? "red" : r.used_pct > 65 ? "orange" : "green"} /><span className="text-[12px] font-semibold">{r.used_pct}%</span></div> },
        { key: "available", label: "Available", render: (r) => <span className="text-emerald-600 font-semibold">{CUR()}{Number(r.available).toLocaleString(NLOC())}</span> },
      ]} />
    </Panel>
  );
}

function BudgetVsActual() {
  const { data, isLoading } = useQuery({ queryKey: ["finplan-bva"], queryFn: () => api<any>("/finplan/budget-vs-actual") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const t = data?.totals || {};
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Approved budget" value={<Money v={t.budget} />} />
        <KpiCard label="Committed (POs)" value={<Money v={t.committed} />} tone="purple" />
        <KpiCard label="Actual posted" value={<Money v={t.actual} />} tone="orange" />
        <KpiCard label="Pending requests" value={<Money v={t.pending} />} tone="red" />
      </div>
      <Panel title="By department & category">
        <DataTable dense rows={data?.rows || []} columns={[
          { key: "department", label: "Department" },
          { key: "category", label: "Category" },
          { key: "budget_amount", label: "Budget", render: (r) => <Money v={r.budget_amount} /> },
          { key: "committed", label: "Committed", render: (r) => <Money v={r.committed} /> },
          { key: "actual", label: "Actual", render: (r) => <Money v={r.actual} /> },
          { key: "consumed_pct", label: "Consumed", render: (r) => <div className="flex items-center gap-2"><Bar pct={r.consumed_pct} tone={r.consumed_pct > 90 ? "red" : "blue"} /><span className="text-[12px] font-semibold">{r.consumed_pct}%</span></div> },
        ]} />
      </Panel>
    </div>
  );
}

function Expenses() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["finplan-expenses"], queryFn: () => api<any>("/finplan/expenses") });
  const decide = async (id: number, decision: string, no: string) => {
    await api(`/finplan/expenses/${id}/decision`, { method: "POST", body: { decision } });
    toast({ title: `Expense ${decision}`, description: no });
    qc.invalidateQueries({ queryKey: ["finplan-expenses"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <Panel title="Expense requests" actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl h-8"><Plus className="h-3.5 w-3.5 mr-1.5" />Expense Request</Button>}>
      <DataTable rows={data?.rows || []} columns={[
        { key: "request_no", label: "Request", render: (r) => <span className="font-semibold text-[#4169C9]">{r.request_no}</span> },
        { key: "department", label: "Department" },
        { key: "requested_by", label: "By" },
        { key: "purpose", label: "Purpose", render: (r) => <span className="line-clamp-1 max-w-[220px]">{r.purpose}</span> },
        { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
        { key: "submitted_at", label: "Submitted", render: (r) => fmtDate(r.submitted_at?.slice(0, 10)) },
        { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status.replace("_", " ")}</Chip> },
        { key: "act", label: "Action", render: (r) => r.status === "submitted" ? (
          <div className="flex gap-1.5">
            <button onClick={() => decide(r.id, "approved", r.request_no)} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11.5px] font-semibold">Approve</button>
            <button onClick={() => decide(r.id, "rejected", r.request_no)} className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-[11.5px] font-semibold">Reject</button>
          </div>
        ) : "—" },
      ]} />
    </Panel>
  );
}

function Pnl() {
  const { data, isLoading } = useQuery({ queryKey: ["finplan-pnl"], queryFn: () => api<any>("/finplan/pnl") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Fee income (receipts)" value={<Money v={data?.feeIncome} />} tone="green" />
        <KpiCard label="Salary expense" value={<Money v={data?.salaryExpense} />} tone="red" />
        <KpiCard label="Voucher income" value={<Money v={data?.income} />} tone="blue" />
        <KpiCard label="Voucher expense" value={<Money v={data?.expense} />} tone="orange" />
      </div>
      <Panel title="Profit & Loss — AY 2026-27 (live basis)" actions={<Button variant="outline" size="sm" className="rounded-lg border-[#D8E0EF]"><Download className="h-3.5 w-3.5 mr-1" />Export</Button>}>
        <div className="space-y-2.5 max-w-lg">
          {[["Income — fee receipts", data?.feeIncome], ["Income — other (vouchers)", data?.income],
            ["Expense — salaries & payables", -data?.salaryExpense], ["Expense — operating (vouchers)", -data?.expense]].map(([label, v]: any) => (
            <div key={label} className="flex justify-between items-center bg-[#F5F7FB] rounded-xl px-4 py-2.5">
              <span className="text-[13px] text-slate-600">{label}</span>
              <span className={`font-semibold ${v >= 0 ? "text-emerald-600" : "text-red-600"}`}>{v >= 0 ? "+" : ""}{CUR()}{Number(v || 0).toLocaleString(NLOC())}</span>
            </div>
          ))}
          <div className="flex justify-between items-center bg-[#EDF3FF] rounded-xl px-4 py-3">
            <span className="text-[14px] font-bold text-[#182E55]">Surplus / Deficit (voucher basis)</span>
            <span className={`font-bold ${data?.surplus >= 0 ? "text-emerald-600" : "text-red-600"}`}>{CUR()}{Number(data?.surplus || 0).toLocaleString(NLOC())}</span>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-slate-400">Reporting period: AY 2026-27 to date · Branch scope: All HQ · Basis: live data (no close snapshot).</p>
      </Panel>
    </div>
  );
}

function CashFlow() {
  const { data, isLoading } = useQuery({ queryKey: ["finplan-cf"], queryFn: () => api<any>("/finplan/cash-flow") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const max = Math.max(1, ...(data?.rows || []).map((r: any) => Math.max(r.inflow, r.outflow)));
  return (
    <Panel title="Cash flow — last 6 months">
      <div className="space-y-3">
        {(data?.rows || []).map((r: any) => (
          <div key={r.month} className="space-y-1">
            <div className="flex justify-between text-[12.5px]"><span className="font-semibold text-slate-600">{r.month}</span>
              <span className={r.net >= 0 ? "text-emerald-600 font-semibold" : "text-red-600 font-semibold"}>Net {r.net >= 0 ? "+" : ""}{CUR()}{Number(r.net).toLocaleString(NLOC())}</span></div>
            <div className="flex items-center gap-2">
              <span className="w-14 text-[11px] text-emerald-600 font-medium">In</span><Bar pct={(r.inflow / max) * 100} tone="green" /><span className="text-[11px] text-slate-500 w-24 text-right">{CUR()}{Number(r.inflow).toLocaleString(NLOC())}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14 text-[11px] text-red-500 font-medium">Out</span><Bar pct={(r.outflow / max) * 100} tone="red" /><span className="text-[11px] text-slate-500 w-24 text-right">{CUR()}{Number(r.outflow).toLocaleString(NLOC())}</span>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function VendorsPos() {
  const [tab, setTab] = useState("vendors");
  const vendors = useQuery({ queryKey: ["finplan-vendors"], queryFn: () => api<any>("/finplan/vendors") });
  const pos = useQuery({ queryKey: ["finplan-pos"], queryFn: () => api<any>("/finplan/pos") });
  return (
    <div className="space-y-4">
      <TabBar active={tab} onChange={setTab} tabs={[{ key: "vendors", label: "Vendors" }, { key: "pos", label: "Purchase Orders" }]} />
      {tab === "vendors" ? (
        <Panel title="Vendor master" actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl h-8"><Plus className="h-3.5 w-3.5 mr-1.5" />Vendor</Button>}>
          <DataTable rows={vendors.data?.rows || []} columns={[
            { key: "name", label: "Vendor", render: (r) => <span className="font-semibold text-[#182E55]">{r.name}</span> },
            { key: "category", label: "Category", render: (r) => <Chip>{r.category}</Chip> },
            { key: "contact_person", label: "Contact" },
            { key: "phone", label: "Phone", render: (r) => <span className="font-mono text-[12px]">{r.phone}</span> },
            { key: "gstin", label: "GSTIN", render: (r) => <span className="font-mono text-[11px]">{r.gstin}</span> },
            { key: "po_count", label: "POs" },
            { key: "rating", label: "Rating", render: (r) => <span className="font-semibold text-amber-600">★ {r.rating}</span> },
          ]} />
        </Panel>
      ) : (
        <Panel title="Purchase orders" actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl h-8"><Plus className="h-3.5 w-3.5 mr-1.5" />Issue PO</Button>}>
          <DataTable rows={pos.data?.rows || []} columns={[
            { key: "po_no", label: "PO", render: (r) => <span className="font-semibold text-[#4169C9]">{r.po_no}</span> },
            { key: "vendor_name", label: "Vendor" },
            { key: "items", label: "Items", render: (r) => <span className="line-clamp-1 max-w-[260px] text-[12px] text-slate-600">{JSON.parse(r.items_json || "[]").join(", ")}</span> },
            { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
            { key: "issued_at", label: "Issued", render: (r) => fmtDate(r.issued_at?.slice(0, 10)) },
            { key: "expected_delivery", label: "Expected", render: (r) => fmtDate(r.expected_delivery) },
            { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status.replace("_", " ")}</Chip> },
          ]} />
        </Panel>
      )}
    </div>
  );
}

function Funds() {
  const { data, isLoading } = useQuery({ queryKey: ["finplan-funds"], queryFn: () => api<any>("/finplan/funds") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {(data?.rows || []).map((f: any) => (
        <Panel key={f.id}>
          <div className="flex items-start justify-between">
            <p className="font-bold text-[14px] text-[#182E55]">{f.name}</p>
            <Chip status="active">restricted</Chip>
          </div>
          <p className="text-[12px] text-slate-500 mt-1">{f.purpose}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{f.restriction}</p>
          <div className="mt-3 flex items-end justify-between">
            <div><p className="text-[11px] text-slate-400">Available balance</p><p className="text-xl font-bold text-[#182E55]">{CUR()}{Number(f.balance).toLocaleString(NLOC())}</p></div>
            <p className="text-[11px] text-slate-400">from {f.received_from}</p>
          </div>
        </Panel>
      ))}
    </div>
  );
}

/* ================= Gateway ================= */
function GatewayArea() {
  const { data, isLoading } = useQuery({ queryKey: ["gateway"], queryFn: () => api<any>("/gateway/overview") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const s = data?.stats || {};
  return (
    <>
      <PageHeader title="Online Payment Gateway" description="Gateway transactions, settlements, failures and refunds (Razorpay · Billdesk)." />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Total txns" value={s.total ?? "—"} icon={<CreditCard className="h-5 w-5" />} />
        <KpiCard label="Captured" value={s.captured ?? "—"} tone="green" sub={<Money v={s.captured_amount} />} icon={<CheckCircle2 className="h-5 w-5" />} />
        <KpiCard label="Failed" value={s.failed ?? "—"} tone="red" icon={<XCircle className="h-5 w-5" />} />
        <KpiCard label="Refunded" value={s.refunded ?? "—"} tone="orange" icon={<RefreshCw className="h-5 w-5" />} />
        <KpiCard label="Success rate" value={s.total ? `${Math.round(((s.captured || 0) / s.total) * 100)}%` : "—"} tone="purple" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Panel title="By provider" className="lg:col-span-1">
          <DataTable dense rows={data?.byProvider || []} columns={[
            { key: "provider", label: "Provider" }, { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
            { key: "n", label: "Count" }, { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
          ]} />
        </Panel>
        <Panel title="Recent transactions" className="lg:col-span-2">
          <DataTable dense rows={data?.recent || []} columns={[
            { key: "provider_ref", label: "Reference", render: (r) => <span className="font-mono text-[11px]">{r.provider_ref}</span> },
            { key: "provider", label: "Provider" },
            { key: "invoice_no", label: "Invoice" },
            { key: "amount", label: "Amount", render: (r) => <Money v={r.amount} /> },
            { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
            { key: "initiated_at", label: "Initiated", render: (r) => fmtDate(r.initiated_at?.slice(0, 10)) },
          ]} />
        </Panel>
      </div>
    </>
  );
}
