"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Students deep — PDF §12: Portfolio & Exhibition, Parent Accounts (linked children),
// Parent Engagement (Family Directory / Family Inbox / Grievances), profile actions
// (discipline incident, payment plan, grade promotion, transfer certificate, siblings).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FolderOpen, Users, HeartHandshake, Search, Plus, ArrowUpRight, FileWarning, CreditCard,
  GraduationCap, FileText, MessageSquare, CalendarCheck,
} from "lucide-react";
import { api, fmtDate, fmtDateTime } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, Avatar } from "@/components/school/shared";
import { KpiCard, TabBar, DataTable, Pager, Panel, Chip, Bar, FilterBar, Money } from "@/components/school/hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export function StudentsDeepView({ initialView }: { initialView?: string }) {
  const [view, setView] = useState(initialView || "hub");
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      {view === "hub" && <StudentsDeepHub onOpen={setView} />}
      {view === "portfolio" && <Portfolio />}
      {view === "parents" && <ParentAccounts />}
      {view === "engagement" && <ParentEngagement />}
    </div>
  );
}

function StudentsDeepHub({ onOpen }: { onOpen: (v: string) => void }) {
  const { go } = useApp();
  const { data } = useQuery({ queryKey: ["stu-dir-stats"], queryFn: () => api<any>("/stu/directory-stats") });
  const cards = [
    { title: "Student Directory", desc: "Search 2,500 students with grade/section/status filters.", icon: <Users className="h-[18px] w-[18px]" />, route: "directory", meta: `${data?.active ?? 2500} active` },
    { title: "Portfolio & Exhibition", desc: "Student projects, exhibitions and artefacts.", icon: <FolderOpen className="h-[18px] w-[18px]" />, route: "portfolio", meta: "Projects" },
    { title: "Parent Accounts", desc: "Family logins with linked children and access flags.", icon: <Users className="h-[18px] w-[18px]" />, route: "parents", meta: "Portal" },
    { title: "Parent Engagement", desc: "Family directory, inbox, broadcasts and grievances.", icon: <HeartHandshake className="h-[18px] w-[18px]" />, route: "engagement", meta: "Engagement" },
  ];
  return (
    <>
      <PageHeader title="Students & Families"
        description="Canonical student records, family engagement and cross-module views (fees, academics, attendance consume this data)." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total students" value={data?.total ?? "—"} icon={<Users className="h-5 w-5" />} />
        <KpiCard label="Active" value={data?.active ?? "—"} tone="green" />
        <KpiCard label="New (90 days)" value={data?.new_students ?? "—"} tone="blue" />
        <KpiCard label="Transferred out" value={data?.transferred_out ?? "—"} tone="orange" />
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
        <button onClick={() => go({ module: "attendance" })}
          className="group bg-white rounded-2xl border border-[#D8E0EF] p-5 text-left hover:shadow-md hover:border-[#4169C9]/40 transition-all flex flex-col min-h-[148px]">
          <div className="w-9 h-9 rounded-xl bg-[#EDF3FF] text-[#4169C9] flex items-center justify-center"><CalendarCheck className="h-[18px] w-[18px]" /></div>
          <p className="mt-3 font-bold text-[14.5px] text-[#182E55]">Attendance Management</p>
          <p className="mt-1 text-[12.5px] text-slate-500 leading-relaxed flex-1">Attendance registers, sessions and review.</p>
          <span className="mt-3 text-[11px] font-medium text-slate-400">Registers</span>
        </button>
      </div>
    </>
  );
}

function Portfolio() {
  const { data, isLoading } = useQuery({ queryKey: ["stu-portfolio"], queryFn: () => api<any>("/stu/portfolio") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <>
      <PageHeader title="Portfolio & Exhibition" description="Student-led projects under the mentorship programme, curated for exhibitions." />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(data?.rows || []).slice(0, 24).map((p: any) => (
          <Panel key={p.id}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Avatar name={p.full_name} size={34} />
                <div><p className="font-semibold text-[13.5px] text-[#182E55]">{p.full_name}</p>
                  <p className="text-[11px] text-slate-400">{p.grade} {p.section}</p></div>
              </div>
              <Chip status={p.status === "published" ? "ok" : "draft"}>{p.status}</Chip>
            </div>
            <p className="font-bold text-[14px] text-[#182E55] mt-3">{p.title}</p>
            <p className="text-[12px] text-slate-500 mt-1">{p.category} · exhibition {fmtDate(p.exhibition_date)}</p>
            <p className="text-[12.5px] text-slate-500 mt-1.5 leading-relaxed line-clamp-2">{p.description}</p>
          </Panel>
        ))}
      </div>
    </>
  );
}

function ParentAccounts() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["stu-parents", page, search],
    queryFn: () => api<any>(`/stu/parent-accounts?page=${page}&limit=12${search ? `&search=${encodeURIComponent(search)}` : ""}`),
    placeholderData: (p: any) => p,
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Parent Accounts" description="Family portal identities with linked children and last-login tracking." />
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search guardian or email…" className="pl-9 h-9 rounded-xl" />
        </div>
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable rows={data?.rows || []} columns={[
            { key: "guardian_name", label: "Guardian", render: (r) => (<div className="flex items-center gap-2.5"><Avatar name={r.guardian_name} size={30} />
              <div><p className="font-semibold text-[#182E55]">{r.guardian_name}</p><p className="text-[11px] text-slate-400">{r.email}</p></div></div>) },
            { key: "relation", label: "Relation", render: (r) => <Chip>{r.relation}</Chip> },
            { key: "children", label: "Linked children", render: (r) => <span className="font-semibold">{r.children}</span> },
            { key: "children_names", label: "Children", render: (r) => <span className="text-[12px] text-slate-600 line-clamp-1 max-w-[220px]">{r.children_names || "—"}</span> },
            { key: "status", label: "Account", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
            { key: "last_login", label: "Last login", render: (r) => r.last_login ? fmtDateTime(r.last_login) : <span className="text-slate-400">never</span> },
          ]} />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function ParentEngagement() {
  const [tab, setTab] = useState("inbox");
  return (
    <>
      <PageHeader title="Parent Engagement" description="Family inbox, grievance tracking and engagement analytics." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "inbox", label: "Family Inbox" }, { key: "grievances", label: "Grievances" },
      ]} />
      {tab === "inbox" && <FamilyInbox />}
      {tab === "grievances" && <Grievances />}
    </>
  );
}

function FamilyInbox() {
  const { data, isLoading } = useQuery({ queryKey: ["stu-inbox"], queryFn: () => api<any>("/stu/family-inbox") });
  const [open, setOpen] = useState<any>(null);
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Panel title="Conversations" className="lg:col-span-1" >
        <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
          {(data?.rows || []).map((c: any) => (
            <button key={c.id} onClick={() => setOpen(c)}
              className={cn("w-full text-left rounded-xl border px-3.5 py-2.5 transition-colors",
                open?.id === c.id ? "border-[#4169C9] bg-[#EDF3FF]" : "border-[#D8E0EF] hover:border-[#4169C9]/50")}>
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-semibold text-[#182E55] truncate">{c.guardian_name}</p>
                <Chip status={c.status}>{c.status}</Chip>
              </div>
              <p className="text-[11.5px] text-slate-500 truncate mt-0.5">{c.subject}</p>
              <p className="text-[10.5px] text-slate-400 mt-0.5">{fmtDateTime(c.last_message_at)}</p>
            </button>
          ))}
        </div>
      </Panel>
      <Panel title={open ? `${open.subject} — ${open.guardian_name}` : "Select a conversation"} className="lg:col-span-2">
        {open ? (
          <div className="space-y-3">
            {open.messages.map((m: any, i: number) => (
              <div key={i} className={cn("rounded-xl p-3.5 max-w-[80%]", m.from === "school" ? "bg-[#EDF3FF] ml-auto" : "bg-[#F5F7FB]")}>
                <p className="text-[11px] font-semibold text-slate-500 mb-0.5">{m.name} · {fmtDateTime(m.at)}</p>
                <p className="text-[13px] text-slate-700 leading-relaxed">{m.body}</p>
              </div>
            ))}
            <div className="flex gap-2 pt-2">
              <Input placeholder="Reply to the family…" className="h-9 rounded-xl" />
              <Button className="rounded-xl bg-[#4169C9] hover:bg-[#3557b0]">Send</Button>
            </div>
          </div>
        ) : <p className="text-[13px] text-slate-400 py-10 text-center">Choose a conversation to view the thread</p>}
      </Panel>
    </div>
  );
}

function Grievances() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["stu-grievances"], queryFn: () => api<any>("/stu/grievances") });
  const resolve = async (id: number, no: string) => {
    await api(`/stu/grievances/${id}/resolve`, { method: "POST" });
    toast({ title: "Grievance resolved", description: `${no} closed.` });
    qc.invalidateQueries({ queryKey: ["stu-grievances"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <DataTable rows={data?.rows || []} columns={[
      { key: "ticket_no", label: "Ticket", render: (r) => <span className="font-semibold text-[#4169C9]">{r.ticket_no}</span> },
      { key: "student", label: "Student", render: (r) => r.student || "—" },
      { key: "category", label: "Category", render: (r) => <Chip>{r.category}</Chip> },
      { key: "subject", label: "Subject" },
      { key: "priority", label: "Priority", render: (r) => <Chip status={r.priority === "high" ? "failed" : "open"}>{r.priority}</Chip> },
      { key: "assigned_to", label: "Assigned to" },
      { key: "created_at", label: "Raised", render: (r) => fmtDate(r.created_at?.slice(0, 10)) },
      { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status.replace("_", " ")}</Chip> },
      { key: "act", label: "Action", render: (r) => r.status !== "resolved" ? (
        <button onClick={() => resolve(r.id, r.ticket_no)} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11.5px] font-semibold hover:bg-emerald-100">Resolve</button>
      ) : "—" },
    ]} />
  );
}

/* ------------------ Profile actions (used in StudentProfile) ------------------ */
export function ProfileActionsPanel({ studentId, studentName }: { studentId: number; studentName: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ category: "Classroom disruption", severity: "low", description: "", action_taken: "Parents informed", incident_date: new Date().toISOString().slice(0, 10) });
  const tc = useQuery({ queryKey: ["stu-tc", studentId], queryFn: () => api<any>(`/stu/${studentId}/transfer-certificate`) });
  const plans = useQuery({ queryKey: ["stu-plans", studentId], queryFn: () => api<any>(`/stu/${studentId}/payment-plans`) });

  const recordIncident = async () => {
    try {
      await api(`/stu/${studentId}/discipline`, { method: "POST", body: form });
      toast({ title: "Incident recorded", description: `${form.category} — ${studentName}. Parents notified per policy.` });
      setOpen(null); qc.invalidateQueries({ queryKey: ["stu-discipline", studentId] });
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  const createPlan = async () => {
    try {
      const r = await api<any>(`/stu/${studentId}/payment-plans`, { method: "POST", body: { installments: 4 } });
      toast({ title: "Payment plan created", description: `4 instalments of ${CUR()}${Number(r.installments[0].amount).toLocaleString(NLOC())}.` });
      qc.invalidateQueries({ queryKey: ["stu-plans", studentId] });
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  const promote = async () => {
    try {
      const r = await api<any>(`/stu/${studentId}/promote`, { method: "POST" });
      toast({ title: "Student promoted", description: `${studentName}: ${r.from} → ${r.to}.` });
      qc.invalidateQueries({ queryKey: ["students"] });
    } catch (e: any) { toast({ title: "Promotion failed", description: e.message, variant: "destructive" }); }
  };

  const ACTIONS = [
    { key: "discipline", label: "Record discipline incident", icon: <FileWarning className="h-4 w-4" />, tone: "text-red-600 bg-red-50" },
    { key: "plan", label: "Create payment plan", icon: <CreditCard className="h-4 w-4" />, tone: "text-blue-600 bg-blue-50" },
    { key: "promote", label: "Promote student", icon: <GraduationCap className="h-4 w-4" />, tone: "text-emerald-600 bg-emerald-50" },
    { key: "tc", label: "Transfer certificate", icon: <FileText className="h-4 w-4" />, tone: "text-slate-600 bg-slate-100" },
  ];
  return (
    <Panel title="Profile actions">
      <div className="flex flex-wrap gap-2">
        {ACTIONS.map((a) => (
          <button key={a.key} onClick={() => setOpen(open === a.key ? null : a.key)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D8E0EF] text-[12.5px] font-semibold text-slate-700 hover:border-[#4169C9]/50 hover:text-[#4169C9] transition-colors">
            <span className={cn("h-6 w-6 rounded-lg flex items-center justify-center", a.tone)}>{a.icon}</span>
            {a.label}
          </button>
        ))}
      </div>

      {open === "discipline" && (
        <div className="mt-4 border-t border-slate-100 pt-4 space-y-3 max-w-xl">
          <div className="grid grid-cols-3 gap-3">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="h-10 rounded-xl border border-[#D8E0EF] px-3 text-[13px]">
              {["Classroom disruption", "Late arrival", "Uniform violation", "Property damage", "Verbal altercation", "Phone usage"].map((c) => <option key={c}>{c}</option>)}
            </select>
            <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className="h-10 rounded-xl border border-[#D8E0EF] px-3 text-[13px]">
              {["low", "medium", "high"].map((s) => <option key={s}>{s}</option>)}
            </select>
            <Input value={form.incident_date} onChange={(e) => setForm({ ...form, incident_date: e.target.value })} placeholder="Date" className="h-10 rounded-xl" />
          </div>
          <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What happened?" className="h-10 rounded-xl" />
          <Input value={form.action_taken} onChange={(e) => setForm({ ...form, action_taken: e.target.value })} placeholder="Action taken" className="h-10 rounded-xl" />
          <Button onClick={recordIncident} className="rounded-xl bg-red-600 hover:bg-red-700">Record incident (audited)</Button>
        </div>
      )}

      {open === "plan" && (
        <div className="mt-4 border-t border-slate-100 pt-4 space-y-3 max-w-xl">
          {plans.data?.rows?.length > 0 ? (
            <div className="bg-[#F5F7FB] rounded-xl p-4">
              <p className="text-[13px] font-semibold text-[#182E55] mb-2">Active plan — total due {CUR()}{Number(plans.data.rows[0].total_due).toLocaleString(NLOC())}</p>
              <div className="space-y-1.5">
                {plans.data.rows[0].installments.map((i: any) => (
                  <div key={i.no} className="flex items-center justify-between text-[12.5px]">
                    <span className="text-slate-600">Instalment {i.no} · due {fmtDate(i.due)}</span>
                    <span className="font-semibold">{CUR()}{Number(i.amount).toLocaleString(NLOC())}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-slate-500">No active plan. A 4-instalment plan will be created from the current outstanding balance.</p>
          )}
          <Button onClick={createPlan} className="rounded-xl bg-[#4169C9] hover:bg-[#3557b0]">Create / recreate plan</Button>
        </div>
      )}

      {open === "promote" && (
        <div className="mt-4 border-t border-slate-100 pt-4 space-y-3 max-w-xl">
          <p className="text-[13px] text-slate-500">Promotes {studentName} to the next grade's first section. This action is audit-logged and updates class lists everywhere.</p>
          <Button onClick={promote} className="rounded-xl bg-emerald-600 hover:bg-emerald-700"><ArrowUpRight className="h-4 w-4 mr-1.5" />Promote to next grade</Button>
        </div>
      )}

      {open === "tc" && tc.data && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="bg-white border-2 border-[#D8E0EF] rounded-2xl p-5 max-w-2xl">
            <div className="text-center border-b border-slate-200 pb-3">
              <p className="font-bold text-[16px] text-[#182E55]">Silver Oak High School</p>
              <p className="text-[12px] text-slate-500">Transfer Certificate · {tc.data.tc_no}</p>
            </div>
            <div className="grid grid-cols-2 gap-x-8 gap-y-2 mt-4 text-[13px]">
              {[["Student", tc.data.student.full_name], ["Admission No", tc.data.student.admission_no],
                ["Class", `${tc.data.student.grade} ${tc.data.student.section}`], ["Date of birth", fmtDate(tc.data.student.dob)],
                ["Days present", String(tc.data.days_present)], ["Days on roll", String(tc.data.days_total)],
                ["Conduct", tc.data.conduct], ["Reason for leaving", tc.data.reason_for_leaving],
                ["Fee dues", tc.data.fee_dues > 0 ? `${CUR()}${Number(tc.data.fee_dues).toLocaleString(NLOC())}` : "Nil"],
                ["Issued on", fmtDate(tc.data.issued_on)]].map(([l, v]: any) => (
                <div key={l} className="flex justify-between border-b border-dotted border-slate-200 py-1">
                  <span className="text-slate-500">{l}</span><span className="font-semibold text-[#182E55]">{v}</span>
                </div>
              ))}
            </div>
            {!tc.data.eligible && (
              <p className="mt-3 text-[12px] text-orange-600 font-medium">⚠ Fee dues pending — TC is provisional until cleared.</p>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
