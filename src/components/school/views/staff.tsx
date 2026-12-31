"use client";
// Staff — hub (4 cards), Staff & Users (+Add User modal), Employee profile (6 tabs), HRMS (+Add Designation), Salary, Leave.
import * as React from "react";
import {
  Users, IdCard, Banknote, CalendarOff, CalendarCheck, Plus, UserPlus, Download, LogIn, ArrowUpRight, ShieldCheck, FileText, Calculator, Power, Ban, Check,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api, INR, fmt } from "@/lib/school/api";
import { RowActions } from "../shared";
import { HubCards, Hero, ModuleCard, CardGrid, KpiCard, Panel, TabBar, DataTable, Pager, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls, EmptyState, InlineLoader, ErrorState, useApi, Banner, LoadingSkeleton } from "../shared";
import { StaffPayrollTab, StaffTimetableTab, StaffPromotionsTab, StaffAttendanceTab } from "../staff-360";
import { StaffHero, StaffBio, StaffDocuments, TransportStaffList } from "../staff/staff-plus";
import { StaffPay } from "../staff/staff-pay";
import { AssignCtcModal } from "../staff/assign-ctc";

export function StaffHub() {
  const n = useApp(s => s.navigate);
  return (
    <div className="space-y-5">
      <Hero title="Staff" subtitle="HR, staff lifecycle & leaves" icon={Users} />
      <HubCards name="staff">
        <ModuleCard title="Staff & Users" description="Manage staff accounts and login roles" icon={Users} onClick={() => n("staff", "users")} />
        <ModuleCard title="HRMS & Employee Lifecycle" description="360-degree employee profiles and onboarding" icon={IdCard} onClick={() => n("staff", "hrms")} />
        <ModuleCard title="Salary Structure" description="CTC templates, grades and component definitions" icon={Banknote} onClick={() => n("staff", "salary")} />
        <ModuleCard title="Leave Management" description="Leave requests, balances and approvals" icon={CalendarOff} onClick={() => n("staff", "leave")} />
        <ModuleCard title="Hiring & Onboarding" description="Openings, interviews, offer letters, joining checklists and exits" icon={UserPlus} onClick={() => n("staff", "hiring")} />
      </HubCards>
    </div>
  );
}

/* ===== Staff & Users ===== */
export function StaffUsers() {
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [role, setRole] = React.useState("");
  const [branch, setBranch] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [kind, setKind] = React.useState("users");
  const { data, loading, error, reload } = useApi<any>(`/api/staff/users?page=${page}&limit=15&search=${encodeURIComponent(search)}&role=${role}&branch=${branch}`, [page, search, role, branch]);
  const navigate = useApp(s => s.navigate);
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title="Staff & Users" subtitle="Login accounts, roles and branch assignments — open anyone for the full profile" icon={Users}
        action={kind === "users" ? <Button size="sm" variant="primary" icon={UserPlus} onClick={() => setOpen(true)}>Add User</Button> : undefined} />
      <TabBar value={kind} onChange={setKind} tabs={[{ key: "users", label: "Staff & login users" }, { key: "transport", label: "Transport staff (drivers & attendants)" }]} />
      {kind === "transport" ? <Panel title="Transport staff" subtitle="Bus drivers and attendants — open a driver for the full profile"><TransportStaffList /></Panel> : <>
      <Panel title="All staff accounts" subtitle="Search, filter by role or branch, and open anyone for the full profile">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="Search by name or email…" className="w-56" />
          <Select value={role} onChange={v => { setRole(v); setPage(1); }} placeholder="All Staff Roles" options={(data?.roles || []).map((r: any) => ({ value: r.role, label: r.role }))} />
          <Select value={branch} onChange={v => { setBranch(v); setPage(1); }} placeholder="All Branches" options={(data?.branches || []).map((b: string) => ({ value: b, label: b }))} />
        </div>
        <div className="mb-3 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <KpiCard label="Total in list" value={data?.total ?? "—"} icon={Users} />
          <KpiCard label="Active" value={k.active ?? "—"} icon={ShieldCheck} tone="bg-emerald-50 text-lx-positive" />
          <KpiCard label="Teachers" value={k.teachers ?? "—"} icon={FileText} tone="bg-cyan-50 text-cyan-700" />
          <KpiCard label="Suspended" value={k.suspended ?? "—"} icon={Ban} tone="bg-red-50 text-red-600" />
        </div>
        {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <>
            <DataTable rows={data?.users || []} onRowClick={r => navigate("staff", "employee", { id: r.id }, r.name)}
              columns={[
                { key: "name", label: "User", render: r => (
                  <span className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-lx-selected text-[10px] font-bold text-lx-primary">{r.name?.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
                    <span><span className="font-medium">{r.name}</span><span className="block text-[11px] text-slate-400">{r.email}</span></span>
                  </span>) },
                { key: "employee_id", label: "Employee ID" },
                { key: "role", label: "Role", render: r => <StatusChip status={r.role} /> },
                { key: "branch", label: "Branch" },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                { key: "act", label: "Actions", className: "text-right", render: r => (
                  <div className="flex justify-end gap-1.5" onClick={e => e.stopPropagation()}>
                    {r.status === "Active"
                      ? <Button size="sm" variant="dangerOutline" onClick={async () => { await api(`/api/staff/users/${r.id}/status`, { method: "POST", body: JSON.stringify({ status: "Suspended" }) }); reload(); }}>Suspend</Button>
                      : <Button size="sm" variant="soft" onClick={async () => { await api(`/api/staff/users/${r.id}/status`, { method: "POST", body: JSON.stringify({ status: "Active" }) }); reload(); }}>Reactivate</Button>}
                  </div>) },
              ]} empty={<EmptyState title="No users match your filters" />} />
            <div className="mt-3"><Pager page={page} total={data?.total || 0} limit={15} onPage={setPage} unit="users" /></div>
          </>
        )}
      </Panel>
      </>}
      <AddUserModal open={open} onClose={() => setOpen(false)} onCreated={reload} />
    </div>
  );
}

function AddUserModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = React.useState<any>({ name: "", email: "", phone: "", employee_id: "", role: "Teacher", branch: "All HQ", password: "" });
  const [err, setErr] = React.useState("");
  const [ok, setOk] = React.useState("");
  return (
    <Modal open={open} onClose={() => { onClose(); setOk(""); }} title="Add New User" eyebrow="Staff identity & access"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => {
          setErr("");
          try {
            const r = await api<any>("/api/staff/users", { method: "POST", body: JSON.stringify(form) });
            setOk(`User created — Employee ID ${r.employee_id} generated. Audit-logged.`);
            onCreated();
            setTimeout(() => { setOk(""); onClose(); }, 1600);
          } catch (e: any) { setErr(e.message); }
        }}>Add User</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      {ok && <Banner tone="info">{ok}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Full Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Gahana Jain" /></Field>
        <Field label="Email Address" required><input type="email" className={inputCls} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="name@silveroak.edu.in" /></Field>
        <Field label="Phone Number"><input className={inputCls} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+91…" /></Field>
        <Field label="Employee ID / Number" hint="Auto-generated on save (TCH-0001 / ADM-0001) if left blank.">
          <input className={inputCls} value={form.employee_id} onChange={e => setForm({ ...form, employee_id: e.target.value })} placeholder="Auto-generate" /></Field>
        <Field label="Role Privilege" required>
          <select className={inputCls} value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
            {["Teacher", "HOD", "School Admin", "Principal", "Registrar", "Accounts"].map(r => <option key={r}>{r}</option>)}
          </select></Field>
        <Field label="Branch Assignment">
          <select className={inputCls} value={form.branch} onChange={e => setForm({ ...form, branch: e.target.value })}>
            {["All HQ", "HQ", "North Campus"].map(b => <option key={b}>{b}</option>)}
          </select></Field>
        <div className="sm:col-span-2">
          <Field label="Initial Password" required hint="Securely hashed — never displayed or logged after save.">
            <input type="password" className={inputCls} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></Field>
        </div>
      </div>
    </Modal>
  );
}

/* ===== Employee Profile (6 tabs) ===== */
export function EmployeeProfile({ id }: { id: number }) {
  const navigate = useApp(s => s.navigate);
  const [tab, setTab] = React.useState("overview");
  const { data, loading, error, reload } = useApi<any>(`/api/staff/employees/${id}`);
  if (loading && !data) return <LoadingSkeleton rows={5} />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const u = data?.user || {}, p = data?.profile || {}, c = data?.compensation;
  return (
    <div className="space-y-4">
      <StaffHero id={id} onChanged={reload} />
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "overview", label: "Bio data & today" }, { key: "employment", label: "Employment" }, { key: "compensation", label: "Compensation" },
        { key: "pay", label: "Pay, bank & loans" }, { key: "payroll", label: "Payroll & Payslips" }, { key: "attendance", label: "Attendance" },
        { key: "timetable", label: "Timetable & Workload" }, { key: "promotions", label: "Promotions & Role" },
        { key: "leave", label: "Leave" }, { key: "documents", label: "Documents" }, { key: "academics", label: "Academics" },
      ]} />
      <div className="grid gap-4 lg:grid-cols-2">
        {tab === "overview" && <StaffBio id={id} />}
        {tab === "employment" && (
          <Panel title="Employment record" className="lg:col-span-2">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px] sm:grid-cols-3">
              {[["Joined", p.joined_at], ["Employment type", p.employment_type], ["Qualification", p.qualification],
                ["Experience", p.experience_years ? `${p.experience_years} yrs` : "—"], ["Onboarding stage", p.onboarding_stage], ["Emergency contact", p.emergency_contact]].map(([kk, v]) => (
                <div key={kk as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt><dd className="text-lx-navy">{(v as string) || "—"}</dd></div>
              ))}
            </dl>
          </Panel>
        )}
        {tab === "compensation" && (
          <>
            <Panel title="Active CTC assignment">
              {c && !c.masked ? (
                <dl className="grid grid-cols-2 gap-4 text-[12.5px]">
                  {[["Template", c.template], ["Band", c.grade_band], ["Annual CTC", INR(c.annual_ctc)], ["Effective from", c.effective_from]].map(([kk, v]) => (
                    <div key={kk as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt><dd className="font-semibold text-lx-navy">{(v as string) || "—"}</dd></div>
                  ))}
                </dl>
              ) : <EmptyState title="Compensation restricted" description={c?.masked ? "Your role cannot view compensation for this employee." : "No active CTC assignment."} />}
            </Panel>
            <Panel title="Active loans">
              <DataTable rows={data?.loans || []} columns={[
                { key: "kind", label: "Loan" }, { key: "principal", label: "Principal", render: r => INR(r.principal) },
                { key: "outstanding", label: "Outstanding", render: r => INR(r.outstanding) }, { key: "emi", label: "EMI", render: r => INR(r.emi) },
              ]} empty={<EmptyState title="No active loans" />} />
            </Panel>
          </>
        )}
        {tab === "pay" && <StaffPay id={id} />}
        {tab === "payroll" && <div className="lg:col-span-2"><StaffPayrollTab id={id} user={{ ...u, ...p }} /></div>}
        {tab === "attendance" && <div className="lg:col-span-2"><StaffAttendanceTab id={id} /></div>}
        {tab === "timetable" && <div className="lg:col-span-2"><StaffTimetableTab id={id} /></div>}
        {tab === "promotions" && <div className="lg:col-span-2"><StaffPromotionsTab id={id} onPromoted={reload} /></div>}
        {tab === "leave" && (
          <>
            <Panel title="Leave balances (2026)">
              <DataTable rows={data?.balances || []} columns={[
                { key: "code", label: "Type" }, { key: "entitled", label: "Entitled" }, { key: "used", label: "Used" },
                { key: "avail", label: "Available", render: r => <span className="font-semibold text-lx-positive">{r.entitled - r.used}</span> },
              ]} empty={<EmptyState title="No balances" />} />
            </Panel>
            <Panel title="Leave requests">
              <DataTable rows={data?.leave || []} columns={[
                { key: "leave_name", label: "Type" }, { key: "from_date", label: "From" }, { key: "to_date", label: "To" },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
              ]} empty={<EmptyState title="No requests" />} />
            </Panel>
          </>
        )}
        {tab === "documents" && <StaffDocuments id={id} />}
        {tab === "academics" && (
          <Panel title="Teaching allocation" className="lg:col-span-2">
            <DataTable rows={data?.teaching || []} columns={[
              { key: "grade", label: "Grade" }, { key: "section", label: "Section" }, { key: "subject", label: "Subject" },
            ]} empty={<EmptyState title="No teaching allocation (non-teaching role)" />} />
          </Panel>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => navigate("staff", "hrms")}>HRMS directory</Button>
        <Button variant="outline" size="sm" onClick={() => navigate("staff", "salary")}>Salary structures</Button>
        <Button variant="outline" size="sm" onClick={() => navigate("finance", "payroll")}>Payroll</Button>
        <Button variant="outline" size="sm" onClick={() => navigate("administration", "audit")}>Document vault</Button>
      </div>
    </div>
  );
}

/* ===== HRMS ===== */
export function HrmsView() {
  const [tab, setTab] = React.useState("directory");
  const [desigOpen, setDesigOpen] = React.useState(false);
  const navigate = useApp(s => s.navigate);
  const { data, loading, error, reload } = useApi<any>("/api/staff/hrms");
  const [exitFor, setExitFor] = React.useState<any>(null);
  const [exitForm, setExitForm] = React.useState<any>({ effective_date: "", reason: "" });
  const [exitErr, setExitErr] = React.useState("");
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title="HRMS & Employee Lifecycle" subtitle="Staff directory, onboarding, org structure and analytics" icon={IdCard} action={<>
          <Button size="sm" variant="outline" icon={Download} disabled={!data?.directory?.length} onClick={() => exportStaffCsv(data?.directory || [])}>Export CSV</Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setDesigOpen(true)}>Create Employee Profile</Button>
        </>} />
      <Panel>
        <div className="mb-3 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <KpiCard label="Active employees" value={k.activeEmployees ?? "—"} context={`${k.totalStaffUsers ?? "—"} staff accounts`} icon={IdCard} tone="bg-emerald-50 text-lx-positive" />
          <KpiCard label="Onboarding" value={k.onboarding ?? "—"} context="still in induction or documents" icon={ArrowUpRight} tone="bg-amber-50 text-lx-attention" />
          <KpiCard label="Departments" value={k.departments ?? "—"} icon={Users} tone="bg-cyan-50 text-cyan-700" />
          <KpiCard label="Accounts without a profile" value={k.unlinkedUsers ?? "—"} context={k.unlinkedUsers ? "create their employee profile" : "every account is linked"} icon={Ban} tone="bg-red-50 text-red-600" />
        </div>
        <TabBar value={tab} onChange={setTab} tabs={[
          { key: "directory", label: "Staff Directory" }, { key: "onboarding", label: "Onboarding Console" },
          { key: "org", label: "Org Structure" }, { key: "analytics", label: "HR Analytics & Insights" },
        ]} />
        <div className="mt-3">
          {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : tab === "directory" ? (
            <DataTable rows={data?.directory || []} onRowClick={r => navigate("staff", "employee", { id: r.id }, r.name)}
              columns={[
                { key: "name", label: "Employee", render: r => <span className="font-medium">{r.name}</span> },
                { key: "employee_id", label: "Code" }, { key: "role", label: "Role" },
                { key: "department", label: "Department" }, { key: "designation", label: "Designation" },
                { key: "joined_at", label: "Joined" },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                { key: "act", label: "", className: "w-10 text-right", render: r => (
                  <RowActions items={[
                    { label: "Open profile", icon: IdCard, onClick: () => navigate("staff", "employee", { id: r.id }, r.name) },
                    r.status !== "Exited" && { label: "Start exit…", icon: Ban, danger: true, onClick: () => { setExitFor(r); setExitErr(""); } },
                  ]} />) },
              ]} />
          ) : tab === "onboarding" ? (
            <DataTable rows={(data?.directory || []).filter((d: any) => d.onboarding_stage && d.onboarding_stage !== "Onboarded")} columns={[
              { key: "name", label: "Employee" }, { key: "employee_id", label: "Code" }, { key: "department", label: "Department" },
              { key: "onboarding_stage", label: "Stage", render: r => <StatusChip status={r.onboarding_stage || "—"} /> },
            ]} empty={<EmptyState title="Everyone is fully onboarded" description="New hires in documents-pending or induction appear here." />} />
          ) : tab === "org" ? (
            <DataTable rows={data?.org || []} columns={[
              { key: "department", label: "Department" }, { key: "designation", label: "Designation" },
              { key: "code", label: "Code" }, { key: "level", label: "Level" }, { key: "employees", label: "Employees" },
            ]} />
          ) : (
            <HrAnalytics directory={data?.directory || []} org={data?.org || []} />
          )}
        </div>
      </Panel>

      <Modal open={desigOpen} onClose={() => setDesigOpen(false)} title="Add Designation" eyebrow="Org structure"
        footer={<Button variant="outline" onClick={() => setDesigOpen(false)}>Close</Button>}>
        <p className="text-[13px] text-lx-ink">Employee profiles are linked to existing accounts via a stable identifier. To add a new designation for the org structure, use the form below.</p>
        <DesignationForm onCreated={() => reload()} />
      </Modal>
      <Modal open={!!exitFor} onClose={() => setExitFor(null)} title="Start employee exit" eyebrow="Offboarding workflow"
        footer={<>
          <Button variant="outline" onClick={() => setExitFor(null)}>Cancel</Button>
          <Button variant="danger" onClick={async () => {
            setExitErr("");
            try { await api(`/api/staff/employees/${exitFor.id}/exit`, { method: "POST", body: JSON.stringify(exitForm) }); setExitFor(null); reload(); }
            catch (e: any) { setExitErr(e.message); }
          }}>Confirm exit</Button>
        </>}>
        {exitErr && <Banner tone="danger">{exitErr}</Banner>}
        <p className="text-[13px] text-lx-ink">Offboarding <b className="text-lx-navy">{exitFor?.name}</b>: access is revoked from the effective date, assets/hand-offs are tracked and records are preserved (never hard-deleted).</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Effective date" required><input type="date" className={inputCls} value={exitForm.effective_date} onChange={e => setExitForm({ ...exitForm, effective_date: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Reason" required hint="Minimum 5 characters — audit-logged."><input className={inputCls} value={exitForm.reason} onChange={e => setExitForm({ ...exitForm, reason: e.target.value })} /></Field></div>
        </div>
      </Modal>
    </div>
  );
}

function DesignationForm({ onCreated }: { onCreated: () => void }) {
  const { data } = useApi<any>("/api/staff/hrms");
  const [form, setForm] = React.useState<any>({ department_id: "", code: "", name: "", level: 1 });
  const [err, setErr] = React.useState(""); const [ok, setOk] = React.useState("");
  return (
    <div className="mt-3 space-y-3">
      {err && <Banner tone="danger">{err}</Banner>}
      {ok && <Banner tone="info">{ok}</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Department" required>
          <select className={inputCls} value={form.department_id} onChange={e => setForm({ ...form, department_id: e.target.value })}>
            <option value="">Select…</option>
            {(data?.departments || []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></Field>
        <Field label="Code" required><input className={inputCls} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="e.g. SEN" /></Field>
        <Field label="Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Senior Teacher" /></Field>
        <Field label="Level"><input type="number" min={1} max={5} className={inputCls} value={form.level} onChange={e => setForm({ ...form, level: e.target.value })} /></Field>
      </div>
      <Button variant="primary" onClick={async () => {
        setErr("");
        try { await api("/api/staff/designations", { method: "POST", body: JSON.stringify(form) }); setOk("Designation added."); onCreated(); }
        catch (e: any) { setErr(e.message); }
      }}>Add Designation</Button>
    </div>
  );
}

/* ===== Salary Management ===== */
export function SalaryView() {
  const [tab, setTab] = React.useState("assignments");
  const { data, loading, error, reload } = useApi<any>("/api/staff/salary");
  const [preview, setPreview] = React.useState<any>(null);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title="Salary Management" subtitle="CTC assignments, components, deductions and payroll handoff" icon={Banknote} action={<>
          <Button size="sm" variant="outline" icon={Calculator} onClick={async () => setPreview(await api<any>("/api/staff/salary/preview", { method: "POST" }))}>Run Preview</Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setAssignOpen(true)}>Assign CTC</Button>
        </>} />
      <Panel>
        <div className="mb-3 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <KpiCard label="Active Assignments" value={k.activeAssignments ?? "—"} icon={IdCard} />
          <KpiCard label="Total CTC (annual)" value={INR(k.totalCtc)} icon={Banknote} tone="bg-emerald-50 text-lx-positive" />
          <KpiCard label="Pending Revisions" value={k.pendingRevisions ?? "—"} icon={ArrowUpRight} tone="bg-amber-50 text-lx-attention" />
          <KpiCard label="Active Loans" value={k.activeLoans ?? "—"} icon={Banknote} tone="bg-cyan-50 text-cyan-700" />
        </div>
        <TabBar value={tab} onChange={setTab} tabs={[
          { key: "assignments", label: "Assignments" }, { key: "templates", label: "CTC Templates" },
          { key: "components", label: "Salary Components" }, { key: "deductions", label: "Deductions" },
          { key: "revisions", label: "Payroll Runs" }, { key: "reports", label: "Reports" },
        ]} />
        <div className="mt-3">
          {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
            <>
              {tab === "assignments" && (
                <DataTable rows={data?.assignments || []} columns={[
                  { key: "employee", label: "Employee", render: r => <span className="font-medium">{r.employee}</span> },
                  { key: "employee_id", label: "Code" }, { key: "template", label: "Template" }, { key: "grade_band", label: "Band" },
                  { key: "annual_ctc", label: "Annual CTC", render: r => INR(r.annual_ctc) },
                  { key: "effective_from", label: "Effective" }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                ]} />)}
              {tab === "templates" && (
                <DataTable rows={data?.templates || []} columns={[
                  { key: "name", label: "Template" }, { key: "grade_band", label: "Band" },
                  { key: "annual_ctc", label: "Annual CTC", render: r => INR(r.annual_ctc) }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                ]} />)}
              {tab === "components" && (
                <DataTable rows={(data?.components || []).filter((c: any) => c.kind === "Earning")} columns={[
                  { key: "code", label: "Code" }, { key: "name", label: "Component" }, { key: "kind", label: "Kind", render: r => <StatusChip status={r.kind} /> },
                ]} />)}
              {tab === "deductions" && (
                <DataTable rows={data?.deductions || []} columns={[
                  { key: "code", label: "Code" }, { key: "name", label: "Deduction" },
                ]} />)}
              {tab === "revisions" && (
                <DataTable rows={data?.payrollRuns || []} columns={[
                  { key: "period", label: "Period", render: r => <span className="font-semibold">{r.period}</span> },
                  { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                  { key: "employees", label: "Payslips" }, { key: "net", label: "Net", render: r => INR(r.net) },
                  { key: "run_at", label: "Run at" },
                ]} />)}
              {tab === "reports" && (
                <DataTable rows={data?.revisions || []} columns={[
                  { key: "employee", label: "Employee" },
                  { key: "old_ctc", label: "Current CTC", render: r => INR(r.old_ctc) },
                  { key: "new_ctc", label: "Proposed CTC", render: r => INR(r.new_ctc) },
                  { key: "effective_from", label: "Effective" }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                ]} empty={<EmptyState title="No pending revisions" />} />)}
            </>
          )}
        </div>
      </Panel>
      {assignOpen && <AssignCtcModal onClose={() => setAssignOpen(false)} onDone={reload} />}
      <Modal open={!!preview} onClose={() => setPreview(null)} title="Payroll preview" eyebrow="No commitment"
        footer={<Button variant="primary" onClick={() => setPreview(null)}>Close preview</Button>}>
        <p className="text-[13px] text-lx-ink">{preview?.preview?.length ?? 0} active assignments previewed — calculated without committing a payroll run.</p>
        <div className="mt-3 max-h-72 overflow-y-auto lx-scroll">
          <DataTable rows={preview?.preview || []} columns={[
            { key: "employee", label: "Employee" }, { key: "gross_monthly", label: "Gross", render: r => INR(r.gross_monthly) },
            { key: "pf", label: "PF" }, { key: "pt", label: "PT" }, { key: "net", label: "Net", render: r => INR(r.net) },
          ]} />
        </div>
      </Modal>
    </div>
  );
}

/* ===== Leave Management ===== */
export function LeaveView() {
  const [tab, setTab] = React.useState("requests");
  const { data, loading, error, reload } = useApi<any>("/api/staff/leave");
  const [applyOpen, setApplyOpen] = React.useState(false);
  const [form, setForm] = React.useState<any>({ leave_type_id: "1", from_date: "", to_date: "", reason: "" });
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title="Leave Management" subtitle="Requests, approvals, balances, policies and calendar" icon={CalendarOff} action={<Button size="sm" variant="primary" icon={Plus} onClick={() => setApplyOpen(true)}>Apply Leave</Button>} />
      <Panel>
        <div className="mb-3 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <KpiCard label="Pending" value={k.pending ?? "—"} icon={CalendarOff} tone="bg-amber-50 text-lx-attention" />
          <KpiCard label="Approved" value={k.approved ?? "—"} icon={Check} tone="bg-emerald-50 text-lx-positive" />
          <KpiCard label="Available Days" value={fmt(k.availableDays, 0)} icon={CalendarOff} />
          <KpiCard label="Leave Types" value={k.leaveTypes ?? "—"} icon={FileText} tone="bg-cyan-50 text-cyan-700" />
        </div>
        <TabBar value={tab} onChange={setTab} tabs={[
          { key: "requests", label: "Requests" }, { key: "approvals", label: "Approvals" }, { key: "sub-desk", label: "Substitute Desk" }, { key: "balances", label: "Balances" },
          { key: "policies", label: "Policies" }, { key: "types", label: "Leave Types" }, { key: "reports", label: "Reports" },
        ]} />
        <div className="mt-3">
          {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
            <>
              {tab === "requests" && (
                <DataTable rows={data?.requests || []} columns={[
                  { key: "employee", label: "Employee", render: r => <span className="font-medium">{r.employee}</span> },
                  { key: "leave_name", label: "Type" }, { key: "from_date", label: "From" }, { key: "to_date", label: "To" },
                  { key: "days", label: "Days" }, { key: "reason", label: "Reason" },
                  { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                ]} />)}
              {tab === "approvals" && (
                <DataTable rows={(data?.requests || []).filter((r: any) => r.status === "Pending")} columns={[
                  { key: "employee", label: "Employee" }, { key: "leave_name", label: "Type" }, { key: "from_date", label: "From" }, { key: "days", label: "Days" },
                  { key: "act", label: "Decision", className: "text-right", render: r => (
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="primary" onClick={async () => { await api(`/api/staff/leave/${r.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "approve" }) }); reload(); }}>Approve</Button>
                      <Button size="sm" variant="dangerOutline" onClick={async () => { const note = prompt("Rejection note (required):") || ""; if (!note) return; await api(`/api/staff/leave/${r.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "reject", note }) }); reload(); }}>Reject</Button>
                    </div>) },
                ]} empty={<EmptyState title="No pending approvals" />} />)}
              {tab === "balances" && (
                <DataTable rows={data?.balances || []} columns={[
                  { key: "employee", label: "Employee" }, { key: "code", label: "Type" }, { key: "entitled", label: "Entitled" },
                  { key: "used", label: "Used" }, { key: "avail", label: "Available", render: r => <span className="font-semibold text-lx-positive">{r.entitled - r.used}</span> },
                ]} />)}
              {tab === "policies" && (
                <div className="space-y-2">
                  {(data?.policies || []).map((p: any) => (
                    <div key={p.id} className="rounded-xl border border-lx-border px-4 py-3">
                      <div className="text-[13px] font-semibold text-lx-navy">{p.name}</div>
                      <div className="text-[12.5px] text-lx-ink">{p.detail}</div>
                    </div>
                  ))}
                </div>)}
              {tab === "types" && (
                <DataTable rows={data?.types || []} columns={[
                  { key: "code", label: "Code" }, { key: "name", label: "Leave Type", render: r => <span className="font-medium">{r.name}</span> },
                  { key: "annual_quota", label: "Annual Quota" },
                  { key: "paid", label: "Paid", render: r => <StatusChip status={r.paid ? "Active" : "Disabled"} /> },
                ]} />)}
              {tab === "sub-desk" && <SubstituteDesk />}
              {tab === "reports" && (
                <Banner tone="info">Leave reports (monthly utilisation, department heatmap) are generated from the same engine as the Reports module.</Banner>)}
            </>
          )}
        </div>
      </Panel>
      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title="Apply Leave"
        footer={<>
          <Button variant="outline" onClick={() => setApplyOpen(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            setErr(""); setMsg("");
            try { const r = await api<any>("/api/staff/leave", { method: "POST", body: JSON.stringify(form) }); setMsg(`Leave applied for ${r.days} day(s) — pending approval.`); reload(); setTimeout(() => { setMsg(""); setApplyOpen(false); }, 1500); }
            catch (e: any) { setErr(e.message); }
          }}>Submit request</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        {msg && <Banner tone="info">{msg}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Leave type" required>
            <select className={inputCls} value={form.leave_type_id} onChange={e => setForm({ ...form, leave_type_id: e.target.value })}>
              {(data?.types || []).map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select></Field>
          <div />
          <Field label="From" required><input type="date" className={inputCls} value={form.from_date} onChange={e => setForm({ ...form, from_date: e.target.value })} /></Field>
          <Field label="To" required><input type="date" className={inputCls} value={form.to_date} onChange={e => setForm({ ...form, to_date: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Reason"><input className={inputCls} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="e.g. Family function" /></Field></div>
        </div>
      </Modal>
    </div>
  );
}

/* ===== SUBSTITUTE DESK (wow) — timetable-aware cover suggestions ===== */
function SubstituteDesk() {
  const [date, setDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = React.useState<number | null>(null);
  const [toast, setToast] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/staff/sub-desk?date=${date}`, [date]);
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const slots = data?.open_slots || [];
  const assignments = data?.assignments || [];
  const assign = async (slot: any, cand: any) => {
    setBusy(slot.slot_id); setToast("");
    try {
      const r = await api<any>("/api/staff/sub-desk/assign", { method: "POST", body: JSON.stringify({ slot_id: slot.slot_id, date, substitute_user_id: cand.id }) });
      setToast(r.message); reload();
    } catch (e: any) { setToast(e.message); }
    setBusy(null);
  };
  return (
    <div className="space-y-3">
      {toast && <Banner tone="info">{toast}</Banner>}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-3">
        <div className="flex items-center gap-2">
          <CalendarCheck className="h-4 w-4 text-lx-primary" />
          <span className="text-[12.5px] font-semibold text-lx-navy">Cover desk for</span>
          <input type="date" className="h-8 rounded-lg border border-lx-border bg-white px-2.5 text-[12.5px] text-lx-navy" value={date} onChange={e => setDate(e.target.value)} />
          <span className="text-[12px] font-medium text-slate-500">{data?.weekday}</span>
        </div>
        <div className="ml-auto flex gap-2 text-[11.5px]">
          <span className="rounded-md bg-white px-2 py-1 font-semibold text-lx-navy shadow-sm">{data?.absentees?.length ?? 0} on leave</span>
          <span className={`rounded-md px-2 py-1 font-semibold shadow-sm ${slots.length ? "bg-red-50 text-red-600" : "bg-emerald-50 text-lx-positive"}`}>{slots.length} periods uncovered</span>
          <span className="rounded-md bg-white px-2 py-1 font-semibold text-lx-navy shadow-sm">{assignments.length} already covered</span>
        </div>
      </div>
      {data?.absentees?.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {data.absentees.map((a: any) => (
            <span key={a.user_id} className="inline-flex items-center gap-1.5 rounded-full border border-red-100 bg-red-50 px-2.5 py-1 text-[11.5px] font-medium text-red-700">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400" />{a.name}<span className="text-red-400">· {a.reason}</span>
            </span>
          ))}
        </div>
      )}
      {slots.length === 0 && (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-[12.5px] font-medium text-lx-positive">
          {assignments.length ? "Every affected period has a substitute assigned — the timetable is fully covered." : "No teacher on approved leave has classes scheduled that day — nothing to cover."}
        </div>
      )}
      <div className="space-y-2.5">
        {slots.map((s: any) => (
          <div key={s.slot_id} className="rounded-xl border border-lx-border bg-white p-3.5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-lx-selected px-2 py-1 text-[11px] font-bold text-lx-primary">P{s.period} · {s.time}</span>
              <span className="text-[13px] font-semibold text-lx-navy">{s.subject} · {s.class_name}</span>
              <span className="text-[12px] text-slate-500">for <span className="font-medium">{s.teacher}</span>{s.reason ? ` (${s.reason})` : ""}</span>
            </div>
            <div className="mt-2.5 grid gap-2 md:grid-cols-3">
              {(s.candidates || []).map((c: any) => (
                <button key={c.id} disabled={busy === s.slot_id} onClick={() => assign(s, c)}
                  className="group rounded-lg border border-lx-border bg-white px-3 py-2 text-left transition-all hover:border-lx-primary hover:shadow-[0_3px_12px_rgba(48,72,184,0.14)] disabled:opacity-50">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12.5px] font-semibold text-lx-navy">{c.name}</span>
                    {c.teaches_subject > 0 && <span className="rounded bg-emerald-50 px-1 py-px text-[9.5px] font-bold text-lx-positive">SAME SUBJECT</span>}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-slate-500">{c.employee_code ? `ID ${c.employee_code} · ` : ""}free this period · {c.subs_today} sub(s) today</div>
                  <div className="mt-1 text-[10.5px] font-semibold text-lx-primary opacity-0 transition-opacity group-hover:opacity-100">Assign →</div>
                </button>
              ))}
              {(s.candidates || []).length === 0 && <div className="rounded-lg border border-dashed border-lx-border px-3 py-2 text-[11.5px] text-slate-400">No free teacher in this period — split the class or arrange a combined period.</div>}
            </div>
          </div>
        ))}
      </div>
      {assignments.length > 0 && (
        <div>
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Already assigned today</div>
          <DataTable rows={assignments} columns={[
            { key: "period", label: "Period", render: r => <span className="font-semibold">P{r.period}</span> },
            { key: "class_name", label: "Class" }, { key: "subject", label: "Subject" },
            { key: "absent_teacher", label: "Absent" },
            { key: "substitute_teacher", label: "Substitute", render: r => <span className="font-semibold text-lx-primary">{r.substitute_teacher}</span> },
          ]} />
        </div>
      )}
      <p className="text-[11px] text-slate-400">{data?.note}</p>
    </div>
  );
}

/* HR analytics — worked out from the staff directory itself (no sample figures). */
function exportStaffCsv(rows: any[]) {
  const cols = ["name", "employee_id", "role", "department", "designation", "joined_at", "status", "email"];
  const esc = (v: any) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `staff-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function HrAnalytics({ directory, org }: { directory: any[]; org: any[] }) {
  const active = directory.filter((d) => d.status === "Active");
  const years = active.map((d) => d.joined_at ? (Date.now() - new Date(d.joined_at).getTime()) / (365.25 * 864e5) : null).filter((x): x is number => x != null && x >= 0);
  const avg = years.length ? (years.reduce((a, b) => a + b, 0) / years.length).toFixed(1) : "—";
  const year = new Date().getFullYear();
  const joinedThisYear = directory.filter((d) => String(d.joined_at || "").startsWith(String(year))).length;
  const byDept = Object.entries(active.reduce((m: Record<string, number>, d) => { const k = d.department || "Unassigned"; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...byDept.map(([, n]) => n));
  return (
    <div className="space-y-4">
      <div className="grid gap-3.5 sm:grid-cols-3">
        <KpiCard label="Active headcount" value={active.length} context={`${org.length} designations`} icon={Users} />
        <KpiCard label="Average service" value={avg === "—" ? "—" : `${avg} yrs`} context={`from ${years.length} joining dates`} icon={CalendarOff} tone="bg-cyan-50 text-cyan-700" />
        <KpiCard label={`Joined in ${year}`} value={joinedThisYear} icon={ArrowUpRight} tone="bg-emerald-50 text-lx-positive" />
      </div>
      <div className="rounded-xl border border-lx-border p-4">
        <div className="mb-2 text-[12px] font-bold uppercase tracking-wide text-slate-500">Headcount by department</div>
        <div className="space-y-1.5">{byDept.map(([k, n]) => (
          <div key={k} className="flex items-center gap-3 text-[12.5px]"><span className="w-40 truncate text-lx-navy">{k}</span>
            <div className="h-2 flex-1 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-lx-primary" style={{ width: `${(n / max) * 100}%` }} /></div>
            <span className="w-10 text-right font-semibold tabular-nums text-lx-navy">{n}</span></div>))}</div>
      </div>
    </div>
  );
}
