"use client";
// Admissions — PDF §8-9: KPI cards (Active Pipeline, Enrolled, Conversion Rate, Stale 7d+),
// stage funnel (Enquiry→Application→Document→Interview→Offer→Fee→Enrolment), tabs
// (Applications, Pipeline, All Applicants), Manual Admission Entry wizard, Admission
// Settings (grade seats), KG Admission + Campus Visits, Run Follow-ups, New Enquiry.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus, TrendingUp, CheckCircle2, AlertTriangle, Search, Plus, Phone, CalendarDays,
  Settings, Baby, ClipboardList, ChevronLeft, ChevronRight, Send, FileText, ArrowRight,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, Avatar } from "@/components/school/shared";
import { KpiCard, TabBar, DataTable, Pager, Panel, Chip, Bar, FilterBar } from "@/components/school/hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const STAGE_SEQ = ["Enquiry", "Application", "Document", "Interview", "Offer", "Fee", "Enrolment"];
const NEXT_STAGE: Record<string, string> = { Enquiry: "Application", Application: "Document", Document: "Interview", Interview: "Offer", Offer: "Fee", Fee: "Enrolment" };

export function AdmissionsView() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("applications");
  const [page, setPage] = useState(1);
  const [stage, setStage] = useState("");
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["adm-dashboard"],
    queryFn: () => api<any>("/adm/dashboard"),
  });
  const apps = useQuery({
    queryKey: ["adm-applicants", page, stage, search],
    queryFn: () => api<any>(`/adm/all-applicants?page=${page}&limit=15${stage ? `&stage=${stage}` : ""}${search ? `&q=${encodeURIComponent(search)}` : ""}`),
    placeholderData: (p: any) => p,
  });
  const followups = useQuery({ queryKey: ["adm-followups"], queryFn: () => api<any>("/adm/followups") });

  const advance = async (a: any) => {
    const next = NEXT_STAGE[a.stage];
    if (!next) return;
    try {
      await api(`/adm/${a.id}/transition`, { method: "POST", body: { to_stage: next } });
      toast({ title: `Advanced to ${next}`, description: `${a.student_name} · ${a.application_no}` });
      qc.invalidateQueries({ queryKey: ["adm-dashboard"] });
      qc.invalidateQueries({ queryKey: ["adm-applicants"] });
    } catch (e: any) { toast({ title: "Transition failed", description: e.message, variant: "destructive" }); }
  };

  const k = data?.kpis || {};
  const funnelMax = Math.max(1, ...(data?.funnel || []).map((f: any) => f.n));
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Admissions"
        description="Admission pipeline for AY 2026-27 — enquiry to enrolment with full stage history."
        actions={<div className="flex flex-wrap gap-2">
          <Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setTab("followups")}><Phone className="h-4 w-4 mr-1.5" />Run Follow-ups</Button>
          <Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setTab("kg")}><Baby className="h-4 w-4 mr-1.5" />KG Admission</Button>
          <Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setTab("settings")}><Settings className="h-4 w-4 mr-1.5" />Settings</Button>
          <Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setTab("manual")}><ClipboardList className="h-4 w-4 mr-1.5" />Manual Admission Entry</Button>
          <Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl" onClick={() => setTab("manual")}><UserPlus className="h-4 w-4 mr-1.5" />New Enquiry</Button>
        </div>}
      />

      {/* KPI cards per PDF */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Active Pipeline" value={k.active_pipeline ?? "—"} sub="in-flight applications" icon={<UserPlus className="h-5 w-5" />} />
        <KpiCard label="Enrolled" value={k.enrolled ?? "—"} tone="green" sub="this academic year" icon={<CheckCircle2 className="h-5 w-5" />} />
        <KpiCard label="Conversion Rate" value={k.conversion_rate !== undefined ? `${k.conversion_rate}%` : "—"} tone="purple" sub="application → enrolment" icon={<TrendingUp className="h-5 w-5" />} />
        <KpiCard label="Stale (7d+)" value={k.stale_7d ?? "—"} tone="orange" sub="awaiting review over a week" icon={<AlertTriangle className="h-5 w-5" />} />
      </div>

      {/* Tabs per PDF: Applications, Pipeline, All Applicants */}
      <TabBar active={tab} onChange={(t) => { setTab(t); setPage(1); }} tabs={[
        { key: "applications", label: "Applications", icon: <ClipboardList className="h-4 w-4" /> },
        { key: "pipeline", label: "Pipeline", icon: <TrendingUp className="h-4 w-4" /> },
        { key: "all", label: "All Applicants", icon: <UserPlus className="h-4 w-4" /> },
        { key: "followups", label: "Follow-ups", icon: <Phone className="h-4 w-4" />, count: followups.data?.rows?.length },
        { key: "kg", label: "KG Campus Visits", icon: <Baby className="h-4 w-4" /> },
        { key: "settings", label: "Admission Settings", icon: <Settings className="h-4 w-4" /> },
      ]} />

      {(tab === "applications" || tab === "all") && (
        <>
          <FilterBar>
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name, application no, guardian…" className="pl-9 h-9 rounded-xl" />
            </div>
            {STAGE_SEQ.slice(0, 6).map((s) => (
              <button key={s} onClick={() => setStage(stage === s ? "" : s)}
                className={cn("px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors",
                  stage === s ? "bg-[#4169C9] text-white border-[#4169C9]" : "bg-white border-[#D8E0EF] text-slate-600")}>{s}</button>
            ))}
          </FilterBar>
          {apps.isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
            <>
              <DataTable
                rows={apps.data?.rows || []}
                onRow={() => {}}
                columns={[
                  { key: "application_no", label: "Application", render: (r) => <span className="font-semibold text-[#4169C9]">{r.application_no}</span> },
                  { key: "student_name", label: "Applicant", render: (r) => (
                    <div className="flex items-center gap-2.5"><Avatar name={r.student_name} size={28} />
                      <div><p className="font-semibold text-[#182E55]">{r.student_name}</p><p className="text-[11px] text-slate-400">{r.gender === "F" ? "Female" : "Male"} · {r.grade_applied || "—"}</p></div></div>
                  ) },
                  { key: "guardian_name", label: "Guardian", render: (r) => <div><p>{r.guardian_name}</p><p className="text-[11px] text-slate-400">{r.phone}</p></div> },
                  { key: "stage", label: "Stage", render: (r) => <Chip status={r.stage === "Enrolment" ? "enrolled" : "open"}>{r.stage}</Chip> },
                  { key: "source", label: "Source" },
                  { key: "applied_at", label: "Applied", render: (r) => fmtDate(r.applied_at?.slice(0, 10)) },
                  { key: "act", label: "Action", render: (r) => NEXT_STAGE[r.stage] ? (
                    <button onClick={(e) => { e.stopPropagation(); advance(r); }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF3FF] text-[#4169C9] text-[11.5px] font-semibold hover:bg-[#4169C9] hover:text-white transition-colors">
                      Move to {NEXT_STAGE[r.stage]} <ArrowRight className="h-3 w-3" />
                    </button>
                  ) : <Chip status="enrolled">Enrolled</Chip> },
                ]}
              />
              <Pager page={apps.data?.page || 1} pages={apps.data?.pages || 1} total={apps.data?.total || 0} onPage={setPage} />
            </>
          )}
        </>
      )}

      {tab === "pipeline" && (
        <div className="space-y-4">
          <Panel title="Admission funnel — AY 2026-27">
            <div className="space-y-3">
              {(data?.funnel || []).map((f: any) => (
                <div key={f.stage} className="flex items-center gap-3">
                  <span className="w-24 text-[12.5px] font-semibold text-slate-600 text-right">{f.stage}</span>
                  <div className="flex-1"><div className="h-8 rounded-lg bg-[#EDF3FF] relative overflow-hidden">
                    <div className="h-full bg-[#4169C9] rounded-lg transition-all flex items-center px-3"
                      style={{ width: `${Math.max(8, (f.n / funnelMax) * 100)}%` }}>
                      <span className="text-[12px] font-bold text-white">{f.n}</span>
                    </div>
                  </div></div>
                  <span className="w-20 text-[11.5px] text-slate-400">{Math.round((f.n / funnelMax) * 100)}% of max</span>
                </div>
              ))}
            </div>
          </Panel>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel title="Applications by source">
              <div className="space-y-2.5">
                {(data?.bySource || []).map((s: any) => (
                  <div key={s.source} className="flex items-center gap-3">
                    <span className="w-32 text-[12.5px] text-slate-600 truncate">{s.source}</span>
                    <div className="flex-1"><Bar pct={(s.n / Math.max(1, data.bySource[0].n)) * 100} /></div>
                    <span className="text-[12px] font-semibold text-[#182E55] w-8 text-right">{s.n}</span>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="Grade seats & availability">
              <DataTable dense rows={data?.settings || []} columns={[
                { key: "grade", label: "Grade" },
                { key: "seats_filled", label: "Filled" },
                { key: "seats_total", label: "Total" },
                { key: "available", label: "Available", render: (r) => <span className="font-semibold text-emerald-600">{r.seats_total - r.seats_filled}</span> },
                { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
              ]} />
            </Panel>
          </div>
        </div>
      )}

      {tab === "followups" && <FollowUpsPanel />}
      {tab === "kg" && <KGVisitsPanel />}
      {tab === "settings" && <AdmissionSettingsPanel />}
      {tab === "manual" && <ManualEntryWizard onDone={() => { setTab("applications"); qc.invalidateQueries({ queryKey: ["adm-dashboard"] }); qc.invalidateQueries({ queryKey: ["adm-applicants"] }); }} />}
    </div>
  );
}

/* ------------------------- Follow-ups ------------------------- */
function FollowUpsPanel() {
  const { data, isLoading } = useQuery({ queryKey: ["adm-followups"], queryFn: () => api<any>("/adm/followups") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <Panel title="Run Follow-ups — applications awaiting review" description={"" as any}>
      <DataTable rows={data?.rows || []} columns={[
        { key: "application_no", label: "Application" },
        { key: "student_name", label: "Applicant", render: (r) => <span className="font-semibold text-[#182E55]">{r.student_name}</span> },
        { key: "phone", label: "Phone", render: (r) => <span className="font-mono text-[12px]">{r.phone || "—"}</span> },
        { key: "stage", label: "Stage", render: (r) => <Chip>{r.stage}</Chip> },
        { key: "follow_up_due", label: "Due", render: (r) => fmtDate(r.follow_up_due) },
        { key: "due_state", label: "State", render: (r) => <Chip status={r.due_state === "overdue" ? "overdue" : r.due_state === "due-soon" ? "open" : "scheduled"}>{r.due_state.replace("-", " ")}</Chip> },
      ]} empty="No follow-ups pending" />
    </Panel>
  );
}

/* ------------------------- KG Campus Visits ------------------------- */
function KGVisitsPanel() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["adm-kg"], queryFn: () => api<any>("/adm/kg-visits") });
  const [form, setForm] = useState({ family_name: "", phone: "", child_name: "", child_dob: "", visit_date: "", slot: "09:00 AM", guardian_attending: "Mother" });
  const submit = async () => {
    try {
      await api("/adm/kg-visits", { method: "POST", body: form });
      toast({ title: "Campus visit scheduled", description: `${form.family_name} — ${form.visit_date} ${form.slot}` });
      setForm({ family_name: "", phone: "", child_name: "", child_dob: "", visit_date: "", slot: "09:00 AM", guardian_attending: "Mother" });
      qc.invalidateQueries({ queryKey: ["adm-kg"] });
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Panel title="Schedule a KG campus visit" className="lg:col-span-1">
        <div className="space-y-3">
          {([["family_name", "Family name"], ["child_name", "Child name"], ["child_dob", "Child DOB (YYYY-MM-DD)"], ["phone", "Phone"], ["visit_date", "Visit date (YYYY-MM-DD)"]] as const).map(([k, ph]) => (
            <Input key={k} value={(form as any)[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} placeholder={ph} className="h-9 rounded-xl" />
          ))}
          <select value={form.slot} onChange={(e) => setForm({ ...form, slot: e.target.value })} className="w-full h-9 rounded-xl border border-[#D8E0EF] px-3 text-[13px]">
            {["09:00 AM", "10:30 AM", "12:00 PM", "02:00 PM", "03:30 PM"].map((s) => <option key={s}>{s}</option>)}
          </select>
          <Button onClick={submit} disabled={!form.family_name || !form.child_name || !form.visit_date} className="w-full bg-[#4169C9] hover:bg-[#3557b0] rounded-xl">Schedule visit</Button>
        </div>
      </Panel>
      <Panel title="Visit log" className="lg:col-span-2">
        {isLoading ? <Skeleton className="h-48 rounded-xl" /> : (
          <DataTable rows={data?.rows || []} columns={[
            { key: "family_name", label: "Family" },
            { key: "child_name", label: "Child" },
            { key: "visit_date", label: "Date", render: (r) => fmtDate(r.visit_date) },
            { key: "slot", label: "Slot" },
            { key: "guardian_attending", label: "Attending" },
            { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
            { key: "notes", label: "Notes", render: (r) => r.notes || "—" },
          ]} empty="No visits scheduled" />
        )}
      </Panel>
    </div>
  );
}

/* ------------------------- Admission Settings ------------------------- */
function AdmissionSettingsPanel() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["adm-settings"], queryFn: () => api<any>("/adm/settings") });
  const save = async (row: any, patch: any) => {
    try {
      await api(`/adm/settings/${row.id}`, { method: "PUT", body: patch });
      toast({ title: "Settings updated", description: `${row.grade}: ${patch.status || `${patch.seats_total} seats`}` });
      qc.invalidateQueries({ queryKey: ["adm-settings"] });
      qc.invalidateQueries({ queryKey: ["adm-dashboard"] });
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <Panel title="Admission Settings — grade-level seats for AY 2026-27">
      <DataTable rows={data?.rows || []} columns={[
        { key: "grade", label: "Grade", render: (r) => <span className="font-semibold text-[#182E55]">{r.grade}</span> },
        { key: "seats_filled", label: "Filled" },
        { key: "seats_available", label: "Available", render: (r) => <span className={r.seats_available > 5 ? "text-emerald-600 font-semibold" : "text-orange-600 font-semibold"}>{r.seats_available}</span> },
        { key: "seats_total", label: "Seat count", render: (r) => (
          <Input type="number" defaultValue={r.seats_total} onBlur={(e) => +e.target.value !== r.seats_total && save(r, { seats_total: +e.target.value })}
            className="h-8 w-20 rounded-lg" />
        ) },
        { key: "util", label: "Utilisation", render: (r) => <Bar pct={(r.seats_filled / r.seats_total) * 100} /> },
        { key: "status", label: "Status", render: (r) => (
          <button onClick={() => save(r, { status: r.status === "active" ? "closed" : "active" })}
            className={cn("px-3 py-1 rounded-lg text-[11.5px] font-semibold border transition-colors",
              r.status === "active" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-500 border-slate-200")}>
            {r.status === "active" ? "Active — accepting" : "Closed"}
          </button>
        ) },
      ]} />
    </Panel>
  );
}

/* ------------------------- Manual Admission Entry wizard ------------------------- */
const WIZARD_STEPS = ["Student Identity", "Family", "Address & Contact", "Academics", "Documents", "Review & Submit"];
export function ManualEntryWizard({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<any>({
    student_name: "", gender: "M", dob: "", nationality: "Indian",
    guardian_name: "", relation: "Father", father_name: "", mother_name: "", phone: "", email: "",
    address: "", city: "Bengaluru", grade_applied_id: "", previous_school: "", second_language: "Kannada",
    documents: { "Birth Certificate": "pending", "Transfer Certificate": "pending", Aadhaar: "pending", Photographs: "pending" },
    source: "Manual entry",
  });
  const { data: grades } = useQuery({ queryKey: ["adm-settings"], queryFn: () => api<any>("/adm/settings") });
  const canNext = [
    f.student_name && f.dob, f.guardian_name, f.address, f.grade_applied_id, true, true,
  ][step];
  const submit = async () => {
    try {
      const res = await api<any>("/adm/manual-entry", { method: "POST", body: { ...f, grade_applied_id: +f.grade_applied_id } });
      toast({ title: "Application created", description: `${res.application_no} — ${f.student_name} submitted for review.` });
      onDone();
    } catch (e: any) { toast({ title: "Failed", description: e.message, variant: "destructive" }); }
  };
  return (
    <Panel title="Manual Admission Entry" >
      {/* step tabs */}
      <div className="flex items-center gap-1.5 flex-wrap mb-5">
        {WIZARD_STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-1.5">
            <button onClick={() => i <= step && setStep(i)}
              className={cn("px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors",
                i === step ? "bg-[#4169C9] text-white border-[#4169C9]" : i < step ? "bg-[#EDF3FF] text-[#4169C9] border-[#D8E0EF]" : "bg-white text-slate-400 border-[#D8E0EF]")}>
              {i + 1}. {s}
            </button>
            {i < WIZARD_STEPS.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
          </div>
        ))}
      </div>
      <div className="space-y-3 max-w-2xl">
        {step === 0 && (<>
          <div className="grid grid-cols-2 gap-3">
            <Input value={f.student_name} onChange={(e) => setF({ ...f, student_name: e.target.value })} placeholder="Student full name *" className="h-10 rounded-xl" />
            <select value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })} className="h-10 rounded-xl border border-[#D8E0EF] px-3 text-[13px]">
              <option value="M">Male</option><option value="F">Female</option>
            </select>
            <Input value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} placeholder="Date of birth (YYYY-MM-DD) *" className="h-10 rounded-xl" />
            <Input value={f.nationality} onChange={(e) => setF({ ...f, nationality: e.target.value })} placeholder="Nationality" className="h-10 rounded-xl" />
          </div>
        </>)}
        {step === 1 && (<>
          <div className="grid grid-cols-2 gap-3">
            <Input value={f.guardian_name} onChange={(e) => setF({ ...f, guardian_name: e.target.value })} placeholder="Primary guardian name *" className="h-10 rounded-xl" />
            <select value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} className="h-10 rounded-xl border border-[#D8E0EF] px-3 text-[13px]">
              {["Father", "Mother", "Guardian"].map((r) => <option key={r}>{r}</option>)}
            </select>
            <Input value={f.father_name} onChange={(e) => setF({ ...f, father_name: e.target.value })} placeholder="Father's name" className="h-10 rounded-xl" />
            <Input value={f.mother_name} onChange={(e) => setF({ ...f, mother_name: e.target.value })} placeholder="Mother's name" className="h-10 rounded-xl" />
          </div>
        </>)}
        {step === 2 && (<>
          <div className="grid grid-cols-2 gap-3">
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Phone" className="h-10 rounded-xl" />
            <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Email" className="h-10 rounded-xl" />
            <Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="City" className="h-10 rounded-xl" />
            <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Street address" className="h-10 rounded-xl" />
          </div>
        </>)}
        {step === 3 && (<>
          <div className="grid grid-cols-2 gap-3">
            <select value={f.grade_applied_id} onChange={(e) => setF({ ...f, grade_applied_id: e.target.value })} className="h-10 rounded-xl border border-[#D8E0EF] px-3 text-[13px]">
              <option value="">Select grade applying for *</option>
              {(grades?.rows || []).filter((r: any) => r.status === "active").map((r: any) => (
                <option key={r.id} value={r.grade_id} disabled={r.seats_available <= 0}>{r.grade} ({r.seats_available} seats)</option>
              ))}
            </select>
            <Input value={f.previous_school} onChange={(e) => setF({ ...f, previous_school: e.target.value })} placeholder="Previous school (if any)" className="h-10 rounded-xl" />
            <Input value={f.second_language} onChange={(e) => setF({ ...f, second_language: e.target.value })} placeholder="Second language" className="h-10 rounded-xl" />
          </div>
        </>)}
        {step === 4 && (
          <div className="space-y-2.5">
            {Object.entries(f.documents).map(([doc, st]) => (
              <div key={doc} className="flex items-center justify-between bg-[#F5F7FB] rounded-xl px-4 py-2.5">
                <span className="text-[13px] font-medium text-[#182E55] flex items-center gap-2"><FileText className="h-4 w-4 text-slate-400" />{doc}</span>
                <select value={st as string} onChange={(e) => setF({ ...f, documents: { ...f.documents, [doc]: e.target.value } })}
                  className="h-8 rounded-lg border border-[#D8E0EF] px-2 text-[12px] bg-white">
                  <option value="pending">Pending</option><option value="received">Received</option><option value="verified">Verified</option>
                </select>
              </div>
            ))}
          </div>
        )}
        {step === 5 && (
          <div className="bg-[#F5F7FB] rounded-xl p-4 space-y-1.5 text-[13px]">
            <p className="font-bold text-[#182E55] mb-1">{f.student_name} · {f.gender === "M" ? "Male" : "Female"} · DOB {f.dob || "—"}</p>
            <p className="text-slate-600">Guardian: {f.guardian_name} ({f.relation}) · {f.phone || "no phone"}</p>
            <p className="text-slate-600">Address: {f.address || "—"}, {f.city}</p>
            <p className="text-slate-600">Applying for: {(grades?.rows || []).find((g: any) => g.grade_id === +f.grade_applied_id)?.grade || "—"}</p>
            <p className="text-slate-600">Documents: {Object.values(f.documents).filter((s) => s !== "pending").length}/4 received</p>
          </div>
        )}
        <div className="flex items-center justify-between pt-3">
          <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)} className="rounded-xl border-[#D8E0EF]"><ChevronLeft className="h-4 w-4 mr-1" />Back</Button>
          {step < 5
            ? <Button disabled={!canNext} onClick={() => setStep(step + 1)} className="rounded-xl bg-[#4169C9] hover:bg-[#3557b0]">Next <ChevronRight className="h-4 w-4 ml-1" /></Button>
            : <Button onClick={submit} className="rounded-xl bg-emerald-600 hover:bg-emerald-700"><Send className="h-4 w-4 mr-1.5" />Submit application</Button>}
        </div>
      </div>
    </Panel>
  );
}
