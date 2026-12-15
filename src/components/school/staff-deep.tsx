"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Staff & HR — PDF §13: hub (Staff & Users, HRMS & Employee Lifecycle, Salary
// Management, Leave Management) with sub-tabs: HRMS (directory/onboarding/org structure/
// HR analytics/departments/designations), Salary (Assignments/CTC Templates/Grades/
// Components/Revisions/Loans/Reports), Leave (Requests/Approvals/Balances/Policies/
// Calendar/Reports), Payroll runs/payslips/statutory.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Users, GitBranch, Wallet, CalendarOff, Search, Building2, TrendingUp, Download,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { Breadcrumbs, PageHeader } from "@/components/school/shared";
import { KpiCard, TabBar, DataTable, Pager, Panel, Chip, Bar, FilterBar, Money } from "@/components/school/hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";

export function StaffDeepView() {
  const [area, setArea] = useState("hub");
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      {area === "hub" && <StaffHub onOpen={setArea} />}
      {area === "hrms" && <HrmsArea />}
      {area === "salary" && <SalaryArea />}
      {area === "leave" && <LeaveArea />}
      {area === "payroll" && <PayrollArea />}
    </div>
  );
}

function StaffHub({ onOpen }: { onOpen: (a: string) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ["hr-overview"], queryFn: () => api<any>("/hr/overview") });
  const cards = [
    { title: "Staff & Users", desc: "Directory, profiles, user accounts and roles.", icon: <Users className="h-[18px] w-[18px]" />, route: "directory", meta: `${data?.stats?.active ?? 150} staff` },
    { title: "HRMS & Staff Lifecycle", desc: "Onboarding, org structure, HR analytics, departments, designations.", icon: <GitBranch className="h-[18px] w-[18px]" />, route: "hrms", meta: "Lifecycle" },
    { title: "Salary Management", desc: "Assignments, CTC templates, grades, components, revisions, loans.", icon: <Wallet className="h-[18px] w-[18px]" />, route: "salary", meta: "CTC & payroll" },
    { title: "Leave Management", desc: "Requests, approvals, balances, policies, calendar, reports.", icon: <CalendarOff className="h-[18px] w-[18px]" />, route: "leave", meta: `${data?.stats?.pending ?? 0} pending` },
  ];
  return (
    <>
      <PageHeader title="Staff" description="Employee lifecycle, compensation, leave and payroll — restricted HR data with role-based visibility." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Active staff" value={data?.stats?.active ?? "—"} sub={`${data?.stats?.total ?? "—"} on roll`} icon={<Users className="h-5 w-5" />} />
        <KpiCard label="New joiners (90d)" value={data?.stats?.new_joiners ?? "—"} tone="green" icon={<TrendingUp className="h-5 w-5" />} />
        <KpiCard label="Onboarding pending" value={data?.pendingOnboarding ?? "—"} tone="orange" icon={<GitBranch className="h-5 w-5" />} />
        <KpiCard label="On leave today" value={data?.onLeaveToday ?? "—"} tone="purple" icon={<CalendarOff className="h-5 w-5" />} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <button key={c.title} onClick={() => onOpen(c.route)}
            className="group bg-white rounded-2xl border border-[#D8E0EF] p-5 text-left hover:shadow-md hover:border-[#4169C9]/40 transition-all flex flex-col min-h-[148px]">
            <div className="w-9 h-9 rounded-xl bg-[#EDF3FF] text-[#4169C9] flex items-center justify-center">{c.icon}</div>
            <p className="mt-3 font-bold text-[14.5px] text-[#182E55]">{c.title}</p>
            <p className="mt-1 text-[12.5px] text-slate-500 leading-relaxed flex-1">{c.desc}</p>
            <span className="mt-3 text-[11px] font-medium text-slate-400">{c.meta}</span>
          </button>
        ))}
      </div>
      <Panel title="Staff by department">
        <div className="space-y-2.5">
          {(data?.byDept || []).map((d: any) => (
            <div key={d.name} className="flex items-center gap-3">
              <span className="w-40 text-[12.5px] text-slate-600 truncate">{d.name}</span>
              <div className="flex-1"><Bar pct={(d.n / Math.max(1, data.byDept[0].n)) * 100} /></div>
              <span className="text-[12px] font-semibold text-[#182E55] w-8 text-right">{d.n}</span>
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}

/* ------------------------- HRMS ------------------------- */
function HrmsArea() {
  const [tab, setTab] = useState("onboarding");
  return (
    <>
      <PageHeader title="HRMS & Staff Lifecycle" description="Directory, onboarding, org structure, HR analytics, departments and designations." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "onboarding", label: "Onboarding" }, { key: "org", label: "Org Structure" },
        { key: "analytics", label: "HR Analytics" }, { key: "departments", label: "Departments" },
        { key: "designations", label: "Designations" },
      ]} />
      {tab === "onboarding" && <OnboardingConsole />}
      {tab === "org" && <OrgStructure />}
      {tab === "analytics" && <HrAnalytics />}
      {tab === "departments" && <Departments />}
      {tab === "designations" && <Designations />}
    </>
  );
}

function OnboardingConsole() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["hr-onboarding"], queryFn: () => api<any>("/hr/onboarding") });
  const complete = async (taskId: number, name: string) => {
    await api(`/hr/onboarding/${taskId}/complete`, { method: "POST", body: { taskId } });
    toast({ title: "Task completed", description: name });
    qc.invalidateQueries({ queryKey: ["hr-onboarding"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {(data?.rows || []).map((t: any) => (
        <Panel key={t.teacher_id}>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-bold text-[14px] text-[#182E55]">{t.full_name}</p>
              <p className="text-[12px] text-slate-500">{t.designation} · joined {fmtDate(t.joining_date?.slice(0, 10))}</p>
            </div>
            <Chip status={t.progress === 100 ? "completed" : "open"}>{t.completed}/{t.total} done</Chip>
          </div>
          <div className="mt-3"><Bar pct={t.progress} tone={t.progress === 100 ? "green" : "blue"} /></div>
          <div className="mt-3 space-y-1.5">
            {t.tasks.map((task: any) => (
              <div key={task.id} className="flex items-center justify-between bg-[#F5F7FB] rounded-lg px-3 py-1.5">
                <span className="text-[12.5px] text-slate-700">{task.task}</span>
                {task.status === "completed"
                  ? <span className="text-[11px] font-semibold text-emerald-600">Completed</span>
                  : <button onClick={() => complete(task.id, task.task)} className="text-[11px] font-semibold text-[#4169C9] hover:underline">Mark done</button>}
              </div>
            ))}
          </div>
        </Panel>
      ))}
    </div>
  );
}

function OrgStructure() {
  const { data, isLoading } = useQuery({ queryKey: ["hr-org"], queryFn: () => api<any>("/hr/org-structure") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <Panel title="Leadership">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#EDF3FF] text-[#4169C9] flex items-center justify-center font-bold">{data?.principal?.full_name?.[0] || "P"}</div>
          <div><p className="font-bold text-[#182E55]">{data?.principal?.full_name}</p><p className="text-[12px] text-slate-500">{data?.principal?.designation}</p></div>
        </div>
      </Panel>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(data?.departments || []).map((d: any) => (
          <Panel key={d.name}>
            <p className="font-bold text-[14px] text-[#182E55]">{d.name}</p>
            <p className="text-[12px] text-slate-500 mt-0.5">HOD: {d.hod || "—"}</p>
            <div className="mt-2.5 flex items-center gap-2">
              <Users className="h-3.5 w-3.5 text-slate-400" /><span className="text-[12.5px] text-slate-600">{d.members} staff</span>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

function HrAnalytics() {
  const { data, isLoading } = useQuery({ queryKey: ["hr-analytics"], queryFn: () => api<any>("/hr/analytics") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Panel title="Experience distribution">
        <div className="space-y-2.5">
          {(data?.exp || []).map((b: any) => (
            <div key={b.band} className="flex items-center gap-3">
              <span className="w-20 text-[12.5px] text-slate-600">{b.band}</span>
              <div className="flex-1"><Bar pct={(b.n / Math.max(1, data.exp[0].n)) * 100} /></div>
              <span className="text-[12px] font-semibold text-[#182E55] w-8 text-right">{b.n}</span>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Leave requests trend (months)">
        <div className="space-y-2.5">
          {(data?.leaveTrend || []).slice().reverse().map((m: any) => (
            <div key={m.m} className="flex items-center gap-3">
              <span className="w-20 text-[12.5px] text-slate-600">{m.m}</span>
              <div className="flex-1"><Bar pct={(m.n / Math.max(1, Math.max(...data.leaveTrend.map((x: any) => x.n)))) * 100} tone="orange" /></div>
              <span className="text-[12px] font-semibold text-[#182E55] w-8 text-right">{m.n}</span>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Average CTC by department" className="lg:col-span-2">
        <DataTable dense rows={data?.salaryByDept || []} columns={[
          { key: "name", label: "Department" },
          { key: "avg_ctc", label: "Average annual CTC", render: (r) => <Money v={r.avg_ctc} /> },
        ]} />
      </Panel>
    </div>
  );
}

function Departments() {
  const { data, isLoading } = useQuery({ queryKey: ["hr-departments"], queryFn: () => api<any>("/hr/departments") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "name", label: "Department", render: (r) => <span className="font-semibold text-[#182E55] flex items-center gap-2"><Building2 className="h-4 w-4 text-slate-400" />{r.name}</span> },
      { key: "staff_count", label: "Staff" },
      { key: "active_count", label: "Active" },
      { key: "util", label: "Composition", render: (r) => <Bar pct={(r.active_count / Math.max(1, r.staff_count)) * 100} tone="green" /> },
    ]} />
  );
}

function Designations() {
  const { data, isLoading } = useQuery({ queryKey: ["hr-designations"], queryFn: () => api<any>("/hr/designations") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "title", label: "Designation", render: (r) => <span className="font-semibold text-[#182E55]">{r.title}</span> },
      { key: "department", label: "Department" },
      { key: "level", label: "Level", render: (r) => <span className="px-2 py-0.5 rounded-md bg-[#EDF3FF] text-[#4169C9] text-[11px] font-bold">L{r.level}</span> },
      { key: "holders", label: "Holders" },
    ]} />
  );
}

/* ------------------------- Salary Management ------------------------- */
function SalaryArea() {
  const [tab, setTab] = useState("assignments");
  return (
    <>
      <PageHeader title="Salary Management" description="Assignments, CTC templates, grades, components, revisions, loans and reports." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "assignments", label: "Assignments" }, { key: "ctc", label: "CTC Templates" },
        { key: "grades", label: "Grades" }, { key: "components", label: "Components" },
        { key: "revisions", label: "Revisions" }, { key: "loans", label: "Loans" }, { key: "reports", label: "Reports" },
      ]} />
      {tab === "assignments" && <SalaryAssignments />}
      {tab === "ctc" && <CtcTemplates />}
      {tab === "grades" && <SalaryGrades />}
      {tab === "components" && <SalaryComponents />}
      {tab === "revisions" && <Revisions />}
      {tab === "loans" && <Loans />}
      {tab === "reports" && <SalaryReports />}
    </>
  );
}

function SalaryAssignments() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["salary-assignments", page, search],
    queryFn: () => api<any>(`/salary/assignments?page=${page}&limit=15${search ? `&q=${encodeURIComponent(search)}` : ""}`),
    placeholderData: (p: any) => p,
  });
  return (
    <div className="space-y-4">
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search staff…" className="pl-9 h-9 rounded-xl" />
        </div>
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable rows={data?.rows || []} columns={[
            { key: "full_name", label: "Staff", render: (r) => (<div><p className="font-semibold text-[#182E55]">{r.full_name}</p><p className="text-[11px] text-slate-400">{r.employee_no} · {r.designation}</p></div>) },
            { key: "department", label: "Department" },
            { key: "grade", label: "Grade", render: (r) => <span className="px-2 py-0.5 rounded-md bg-[#EDF3FF] text-[#4169C9] text-[11px] font-bold">{r.grade}</span> },
            { key: "template_name", label: "CTC template" },
            { key: "annual_ctc", label: "Annual CTC", render: (r) => <Money v={r.annual_ctc} /> },
            { key: "basic_monthly", label: "Basic /mo", render: (r) => <Money v={r.basic_monthly} /> },
            { key: "effective_from", label: "Effective", render: (r) => fmtDate(r.effective_from) },
            { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
          ]} />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function CtcTemplates() {
  const { data, isLoading } = useQuery({ queryKey: ["salary-ctc"], queryFn: () => api<any>("/salary/ctc-templates") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "name", label: "Template", render: (r) => <span className="font-semibold text-[#182E55]">{r.name}</span> },
      { key: "grade", label: "Grade", render: (r) => <span className="px-2 py-0.5 rounded-md bg-[#EDF3FF] text-[#4169C9] text-[11px] font-bold">{r.grade}</span> },
      { key: "annual_ctc", label: "Annual CTC", render: (r) => <Money v={r.annual_ctc} /> },
      { key: "components", label: "Components", render: (r) => {
        const c = JSON.parse(r.components_json || "{}");
        return <span className="text-[12px] text-slate-600">{Object.entries(c).map(([k, v]) => `${k}: ${CUR()}${Number(v).toLocaleString(NLOC())}`).join(" · ")}</span>;
      } },
      { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
    ]} />
  );
}

function SalaryGrades() {
  const { data, isLoading } = useQuery({ queryKey: ["salary-grades"], queryFn: () => api<any>("/salary/grades") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "grade", label: "Grade", render: (r) => <span className="px-2.5 py-1 rounded-lg bg-[#EDF3FF] text-[#4169C9] text-[12px] font-bold">{r.grade}</span> },
      { key: "min_ctc", label: "Min CTC", render: (r) => <Money v={r.min_ctc} /> },
      { key: "max_ctc", label: "Max CTC", render: (r) => <Money v={r.max_ctc} /> },
      { key: "templates", label: "Templates" },
      { key: "range", label: "Band width", render: (r) => <Bar pct={(r.min_ctc / r.max_ctc) * 100} /> },
    ]} />
  );
}

function SalaryComponents() {
  const { data, isLoading } = useQuery({ queryKey: ["salary-components"], queryFn: () => api<any>("/salary/components") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "name", label: "Component", render: (r) => <span className="font-semibold text-[#182E55]">{r.name}</span> },
      { key: "type", label: "Type", render: (r) => <Chip status={r.type === "earning" ? "ok" : "failed"}>{r.type}</Chip> },
      { key: "calc", label: "Calculation" },
      { key: "taxable", label: "Taxable", render: (r) => r.taxable ? "Yes" : "No" },
    ]} />
  );
}

function Revisions() {
  const { data, isLoading } = useQuery({ queryKey: ["salary-revisions"], queryFn: () => api<any>("/salary/revisions") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "full_name", label: "Staff", render: (r) => <span className="font-semibold text-[#182E55]">{r.full_name}</span> },
      { key: "old_ctc", label: "From", render: (r) => <Money v={r.old_ctc} /> },
      { key: "new_ctc", label: "To", render: (r) => <Money v={r.new_ctc} /> },
      { key: "pct", label: "Change", render: (r) => <span className={r.pct >= 0 ? "text-emerald-600 font-semibold" : "text-red-600 font-semibold"}>+{r.pct}%</span> },
      { key: "revision_type", label: "Type", render: (r) => <Chip>{r.revision_type}</Chip> },
      { key: "effective_from", label: "Effective", render: (r) => fmtDate(r.effective_from) },
      { key: "approved_by", label: "Approved by" },
    ]} />
  );
}

function Loans() {
  const { data, isLoading } = useQuery({ queryKey: ["salary-loans"], queryFn: () => api<any>("/salary/loans") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "full_name", label: "Staff", render: (r) => <span className="font-semibold text-[#182E55]">{r.full_name}</span> },
      { key: "loan_type", label: "Loan" },
      { key: "principal", label: "Principal", render: (r) => <Money v={r.principal} /> },
      { key: "emi", label: "EMI", render: (r) => <Money v={r.emi} /> },
      { key: "tenure_months", label: "Tenure (mo)" },
      { key: "outstanding", label: "Outstanding", render: (r) => <Money v={r.outstanding} /> },
      { key: "pct_outstanding", label: "Remaining", render: (r) => <Bar pct={r.pct_outstanding} tone="orange" /> },
      { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
    ]} />
  );
}

function SalaryReports() {
  const { data, isLoading } = useQuery({ queryKey: ["salary-reports"], queryFn: () => api<any>("/salary/reports") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Panel title="Cost by department" actions={<Button variant="outline" size="sm" className="rounded-lg border-[#D8E0EF]"><Download className="h-3.5 w-3.5 mr-1" />Export</Button>}>
        <DataTable dense rows={data?.byDept || []} columns={[
          { key: "name", label: "Department" }, { key: "staff", label: "Staff" },
          { key: "avg_ctc", label: "Avg CTC", render: (r) => <Money v={r.avg_ctc} /> },
          { key: "total_ctc", label: "Total CTC", render: (r) => <Money v={r.total_ctc} /> },
        ]} />
      </Panel>
      <Panel title="Cost by salary grade">
        <DataTable dense rows={data?.byGrade || []} columns={[
          { key: "grade", label: "Grade" }, { key: "staff", label: "Staff" },
          { key: "avg_ctc", label: "Avg CTC", render: (r) => <Money v={r.avg_ctc} /> },
        ]} />
      </Panel>
    </div>
  );
}

/* ------------------------- Leave Management ------------------------- */
function LeaveArea() {
  const [tab, setTab] = useState("requests");
  return (
    <>
      <PageHeader title="Leave Management" description="Requests, approvals, balances, policies, calendar and reports." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "requests", label: "Requests" }, { key: "balances", label: "Balances" },
        { key: "policies", label: "Policies" }, { key: "calendar", label: "Calendar" }, { key: "reports", label: "Reports" },
      ]} />
      {tab === "requests" && <LeaveRequests />}
      {tab === "balances" && <LeaveBalances />}
      {tab === "policies" && <LeavePolicies />}
      {tab === "calendar" && <LeaveCalendar />}
      {tab === "reports" && <LeaveReports />}
    </>
  );
}

function LeaveRequests() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["leave-requests", status], queryFn: () => api<any>(`/leave/requests${status ? `?status=${status}` : ""}`) });
  const act = async (id: number, decision: string, name: string) => {
    try {
      await api(`/staff/leave/${id}/${decision}`, { method: "POST" });
      toast({ title: `Leave ${decision}`, description: name });
      qc.invalidateQueries({ queryKey: ["leave-requests"] });
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <TabBar active={status} onChange={setStatus} tabs={[{ key: "", label: "All" }, { key: "PENDING", label: "Pending" }, { key: "APPROVED", label: "Approved" }, { key: "REJECTED", label: "Rejected" }]} />
      <DataTable rows={data?.rows || []} columns={[
        { key: "full_name", label: "Staff", render: (r) => <span className="font-semibold text-[#182E55]">{r.full_name}</span> },
        { key: "leave_type", label: "Type" },
        { key: "days", label: "Days", render: (r) => <span className="font-semibold">{r.days}</span> },
        { key: "from_date", label: "From", render: (r) => fmtDate(r.from_date) },
        { key: "to_date", label: "To", render: (r) => fmtDate(r.to_date) },
        { key: "reason", label: "Reason" },
        { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
        { key: "act", label: "Action", render: (r) => r.status === "PENDING" ? (
          <div className="flex gap-1.5">
            <button onClick={() => act(r.id, "approve", r.full_name)} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11.5px] font-semibold hover:bg-emerald-100">Approve</button>
            <button onClick={() => act(r.id, "reject", r.full_name)} className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-[11.5px] font-semibold hover:bg-red-100">Reject</button>
          </div>
        ) : "—" },
      ]} />
    </div>
  );
}

function LeaveBalances() {
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["leave-balances", search], queryFn: () => api<any>(`/leave/balances${search ? `?q=${encodeURIComponent(search)}` : ""}`) });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search staff…" className="pl-9 h-9 rounded-xl" />
        </div>
      </FilterBar>
      <DataTable dense rows={data?.rows || []} columns={[
        { key: "full_name", label: "Staff", render: (r) => <span className="font-semibold text-[#182E55]">{r.full_name}</span> },
        { key: "policy", label: "Policy" },
        { key: "entitled", label: "Entitled" },
        { key: "used", label: "Used" },
        { key: "pending", label: "Pending" },
        { key: "available", label: "Available", render: (r) => <span className={r.available < 3 ? "text-orange-600 font-semibold" : "text-emerald-600 font-semibold"}>{r.available}</span> },
        { key: "util", label: "Utilisation", render: (r) => <Bar pct={(r.used / Math.max(1, r.entitled)) * 100} tone="orange" /> },
      ]} />
    </div>
  );
}

function LeavePolicies() {
  const { data, isLoading } = useQuery({ queryKey: ["leave-policies"], queryFn: () => api<any>("/leave/policies") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "name", label: "Policy", render: (r) => <span className="font-semibold text-[#182E55]">{r.name}</span> },
      { key: "annual_quota", label: "Annual quota" },
      { key: "carry_forward", label: "Carry forward", render: (r) => `${r.carry_forward} days` },
      { key: "paid", label: "Paid", render: (r) => <Chip status="ok">{r.paid ? "Paid" : "Unpaid"}</Chip> },
      { key: "description", label: "Description" },
    ]} />
  );
}

function LeaveCalendar() {
  const { data, isLoading } = useQuery({ queryKey: ["leave-calendar"], queryFn: () => api<any>("/leave/calendar") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "full_name", label: "Staff", render: (r) => <span className="font-semibold text-[#182E55]">{r.full_name}</span> },
      { key: "leave_type", label: "Type" },
      { key: "from_date", label: "From", render: (r) => fmtDate(r.from_date) },
      { key: "to_date", label: "To", render: (r) => fmtDate(r.to_date) },
    ]} />
  );
}

function LeaveReports() {
  const { data, isLoading } = useQuery({ queryKey: ["leave-reports"], queryFn: () => api<any>("/leave/reports") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Panel title="Leave days by department">
        <DataTable dense rows={data?.byDept || []} columns={[
          { key: "name", label: "Department" }, { key: "requests", label: "Requests" },
          { key: "days", label: "Days" },
        ]} />
      </Panel>
      <Panel title="Requests by month">
        <div className="space-y-2.5">
          {(data?.byMonth || []).map((m: any) => (
            <div key={m.m} className="flex items-center gap-3">
              <span className="w-20 text-[12.5px] text-slate-600">{m.m}</span>
              <div className="flex-1"><Bar pct={(m.n / Math.max(1, Math.max(...data.byMonth.map((x: any) => x.n)))) * 100} /></div>
              <span className="text-[12px] font-semibold text-[#182E55] w-8 text-right">{m.n}</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

/* ------------------------- Payroll ------------------------- */
function PayrollArea() {
  const [openRun, setOpenRun] = useState<any>(null);
  const { data, isLoading } = useQuery({ queryKey: ["payroll-runs"], queryFn: () => api<any>("/payroll/runs") });
  const detail = useQuery({ queryKey: ["payroll-run", openRun?.id], queryFn: () => api<any>(`/payroll/runs/${openRun.id}`), enabled: !!openRun });
  if (openRun) {
    return (
      <>
        <PageHeader title={`Payroll run — ${detail.data?.run?.period}`}
          description={`Status: ${detail.data?.run?.status} · ${detail.data?.run?.processed_count} payslips · net ${Number(detail.data?.run?.net_total || 0).toLocaleString(NLOC())}`}
          actions={<Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setOpenRun(null)}>Back to runs</Button>} />
        <DataTable dense rows={detail.data?.payslips || []} columns={[
          { key: "full_name", label: "Staff", render: (r) => (<div><p className="font-semibold text-[#182E55]">{r.full_name}</p><p className="text-[11px] text-slate-400">{r.employee_no}</p></div>) },
          { key: "earnings", label: "Earnings", render: (r) => {
            const e = JSON.parse(r.earnings_json || "{}");
            return <span className="text-[12px] text-slate-600">{Object.entries(e).map(([k, v]) => `${k} ${CUR()}${Number(v).toLocaleString(NLOC())}`).join(" · ")}</span>;
          } },
          { key: "deductions", label: "Deductions", render: (r) => {
            const d = JSON.parse(r.deductions_json || "{}");
            return <span className="text-[12px] text-slate-600">{Object.entries(d).map(([k, v]) => `${k} ${CUR()}${Number(v).toLocaleString(NLOC())}`).join(" · ")}</span>;
          } },
          { key: "gross", label: "Gross", render: (r) => <Money v={r.gross} /> },
          { key: "net", label: "Net pay", render: (r) => <span className="font-bold text-emerald-700">{CUR()}{Number(r.net).toLocaleString(NLOC())}</span> },
        ]} />
      </>
    );
  }
  return (
    <>
      <PageHeader title="Payroll & Payables" description="Monthly payroll runs with payslips, statutory configuration and compliance." />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <DataTable onRow={(r) => setOpenRun(r)} rows={data?.rows || []} columns={[
          { key: "period", label: "Period", render: (r) => <span className="font-semibold text-[#182E55]">{r.period}</span> },
          { key: "run_date", label: "Run date", render: (r) => fmtDate(r.run_date) },
          { key: "processed_count", label: "Payslips" },
          { key: "gross_total", label: "Gross", render: (r) => <Money v={r.gross_total} /> },
          { key: "deductions_total", label: "Deductions", render: (r) => <Money v={r.deductions_total} /> },
          { key: "net_total", label: "Net", render: (r) => <span className="font-bold text-emerald-700">{CUR()}{Number(r.net_total).toLocaleString(NLOC())}</span> },
          { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
        ]} />
      )}
    </>
  );
}
