"use client";
// AI Center — PDF §19-20: hub (AI Academic Studio, AI Agent Matrix, AI Risk & Insights,
// Attendance Forecast, Route Optimizer, Performance Forecast). Studio: Lesson PPT,
// Question Paper, Answer Evaluator as queued AIJobs with review; keeps existing
// Lesson Plan Studio + Reflection. All AI output = draft requiring human review.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GraduationCap, Bot, TrendingUp, MapPinned, LineChart, Sparkles, Plus, Check, X,
  Brain, Clock, AlertTriangle, RefreshCw,
} from "lucide-react";
import { api, fmtDateTime } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader } from "@/components/school/shared";
import { KpiCard, TabBar, DataTable, Panel, Chip, Bar } from "@/components/school/hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import { LessonPlanStudio } from "@/components/school/ai-studio-view";

export function AiDeepView() {
  const { route } = useApp();
  const [view, setView] = useState(route.view || "hub");
  const onOpen = (r: any) => setView(r.view);
  return (
    <div className="space-y-5">
      {view !== "hub" && <Breadcrumbs />}
      {view === "hub" && <AiHub onOpen={onOpen} />}
      {view === "studio" && <AiStudio />}
      {view === "agents" && <AgentMatrix />}
      {view === "risk" && <RiskInsights />}
      {view === "attendance-forecast" && <AttendanceForecast />}
      {view === "performance-forecast" && <PerformanceForecast />}
      {view === "route-optimizer" && <RouteOptimizer />}
    </div>
  );
}

function AiHub({ onOpen }: { onOpen: (r: any) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ["ai-center"], queryFn: () => api<any>("/ai/center/overview") });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 rounded-2xl" /></div>;
  const k = data?.kpi || {};
  const cards = [
    { title: "AI Academic Studio", desc: "Lesson PPT, question papers and answer evaluation as trackable jobs.", icon: <GraduationCap className="h-[18px] w-[18px]" />, route: { view: "studio" }, meta: `${k.jobs ?? 0} jobs`, accent: "purple" as const },
    { title: "AI Agent Matrix", desc: "Agents with owners, triggers, approval policies and run history.", icon: <Bot className="h-[18px] w-[18px]" />, route: { view: "agents" }, meta: `${k.agents ?? 0} active`, accent: "purple" as const },
    { title: "AI Risk & Insights", desc: "Early-warning signals with evidence and reviewer actions.", icon: <TrendingUp className="h-[18px] w-[18px]" />, route: { view: "risk" }, meta: "Signals", accent: "blue" as const },
    { title: "Attendance Forecast", desc: "Section-level attendance trends and watch flags.", icon: <Clock className="h-[18px] w-[18px]" />, route: { view: "attendance-forecast" }, meta: "Forecast", accent: "blue" as const },
    { title: "Route Optimizer", desc: "Transport route proposals — manager approval before publishing.", icon: <MapPinned className="h-[18px] w-[18px]" />, route: { view: "route-optimizer" }, meta: "Proposals", accent: "blue" as const },
    { title: "Performance Forecast", desc: "Student and cohort performance projections with evidence.", icon: <LineChart className="h-[18px] w-[18px]" />, route: { view: "performance-forecast" }, meta: "Forecast", accent: "blue" as const },
  ];
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title="AI Center" description="Assistive AI with guardrails — every output is a draft with evidence, and requires human review before use." />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="AI jobs" value={k.jobs ?? "—"} icon={<Sparkles className="h-5 w-5" />} tone="purple" />
        <KpiCard label="Running" value={k.jobsRunning ?? "—"} tone="blue" icon={<RefreshCw className="h-5 w-5" />} />
        <KpiCard label="Queued" value={k.jobsQueued ?? "—"} tone="orange" icon={<Clock className="h-5 w-5" />} />
        <KpiCard label="Awaiting review" value={k.pendingReview ?? "—"} tone="green" icon={<Check className="h-5 w-5" />} />
        <KpiCard label="Failed" value={k.failed ?? "—"} tone="red" icon={<AlertTriangle className="h-5 w-5" />} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <button key={c.title} onClick={() => onOpen(c.route)}
            className="group bg-white rounded-2xl border border-[#D8E0EF] p-5 text-left hover:shadow-md hover:border-[#7456C7]/40 transition-all flex flex-col min-h-[148px]">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${c.accent === "purple" ? "bg-purple-50 text-[#7456C7]" : "bg-[#EDF3FF] text-[#4169C9]"}`}>{c.icon}</div>
            <p className="mt-3 font-bold text-[14.5px] text-[#182E55]">{c.title}</p>
            <p className="mt-1 text-[12.5px] text-slate-500 leading-relaxed flex-1">{c.desc}</p>
            <span className="mt-3 text-[11px] font-medium text-slate-400">{c.meta}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------- AI Academic Studio ------------------------- */
const JOB_TYPES = [
  { key: "lesson_ppt", label: "Lesson PPT", desc: "Structured slide deck draft from curriculum + objectives." },
  { key: "question_paper", label: "Question Paper", desc: "Blueprint-driven question paper draft with difficulty split." },
  { key: "answer_evaluator", label: "Answer Evaluator", desc: "Rubric-based suggested scores — teacher confirms marks." },
];
function AiStudio() {
  const qc = useQueryClient();
  const [type, setType] = useState("");
  const [open, setOpen] = useState<any>(null);
  const [creating, setCreating] = useState<any>(null);
  const jobs = useQuery({ queryKey: ["ai-jobs", type], queryFn: () => api<any>(`/ai/jobs${type ? `?type=${type}` : ""}`) });
  const detail = useQuery({ queryKey: ["ai-job", open?.id], queryFn: () => api<any>(`/ai/jobs/${open.id}`), enabled: !!open });
  const review = async (id: number, decision: string) => {
    await api(`/ai/jobs/${id}/review`, { method: "POST", body: { decision } });
    toast({ title: `Output ${decision}`, description: "Review recorded in the audit log." });
    qc.invalidateQueries({ queryKey: ["ai-jobs"] }); qc.invalidateQueries({ queryKey: ["ai-job", id] });
  };
  if (creating) return <CreateJobForm jobType={creating} onDone={() => { setCreating(null); qc.invalidateQueries({ queryKey: ["ai-jobs"] }); }} onCancel={() => setCreating(null)} />;
  if (open) {
    const j = detail.data?.job;
    return (
      <>
        <PageHeader title={j?.title} description={`${j?.job_type.replace("_", " ")} · model ${j?.model} · prompt ${j?.prompt_version} · submitted by ${j?.submitted_by}`}
          actions={<Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setOpen(null)}>Back to jobs</Button>} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard label="Status" value={<Chip status={j?.status}>{j?.status}</Chip>} tone="purple" />
          <KpiCard label="Submitted" value={fmtDateTime(j?.submitted_at)} />
          <KpiCard label="Completed" value={j?.completed_at ? fmtDateTime(j?.completed_at) : "—"} tone="green" />
          <KpiCard label="Review" value={<Chip status={j?.review_status === "accepted" ? "ok" : j?.review_status === "rejected" ? "failed" : "open"}>{j?.review_status || "—"}</Chip>} tone={j?.review_status === "accepted" ? "green" : "orange"} />
        </div>
        {j?.output && (
          <Panel title="AI output (draft — teacher review required)" actions={<span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7456C7]"><Brain className="h-3.5 w-3.5" />AI DRAFT</span>}>
            <pre className="text-[12.5px] text-slate-700 bg-[#F5F7FB] rounded-xl p-4 overflow-x-auto whitespace-pre-wrap leading-relaxed">{JSON.stringify(j.output, null, 2)}</pre>
            <div className="mt-4 flex gap-2">
              <Button onClick={() => review(j.id, "accepted")} className="rounded-xl bg-emerald-600 hover:bg-emerald-700"><Check className="h-4 w-4 mr-1.5" />Accept draft</Button>
              <Button onClick={() => review(j.id, "rejected")} variant="outline" className="rounded-xl border-red-200 text-red-600 hover:bg-red-50"><X className="h-4 w-4 mr-1.5" />Reject</Button>
            </div>
          </Panel>
        )}
        {j?.status === "failed" && (
          <Panel title="Job failed"><p className="text-[13px] text-red-600">The model call timed out. The job is queued for retry with backoff — no partial output is stored.</p></Panel>
        )}
      </>
    );
  }
  return (
    <div className="space-y-4">
      <PageHeader title="AI Academic Studio" description="Lesson PPT, Question Paper and Answer Evaluator — long-running generation as trackable jobs, never blocking a page."
        actions={<Button onClick={() => useApp.getState().go({ module: "ai", view: "lesson-plan" })} variant="outline" className="rounded-xl border-[#7456C7]/40 text-[#7456C7]">Lesson Plan Studio →</Button>} />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {JOB_TYPES.map((t) => (
          <Panel key={t.key}>
            <p className="font-bold text-[14px] text-[#182E55]">{t.label}</p>
            <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">{t.desc}</p>
            <Button onClick={() => setCreating(t.key)} className="mt-3 w-full rounded-xl bg-[#7456C7] hover:bg-[#654bb0]"><Plus className="h-4 w-4 mr-1.5" />New {t.label} job</Button>
          </Panel>
        ))}
      </div>
      <FilterTabs type={type} setType={setType} />
      {jobs.isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <DataTable onRow={(r) => setOpen(r)} rows={jobs.data?.rows || []} columns={[
          { key: "title", label: "Job", render: (r) => <span className="font-semibold text-[#182E55]">{r.title}</span> },
          { key: "job_type", label: "Type", render: (r) => <Chip>{r.job_type.replace("_", " ")}</Chip> },
          { key: "submitted_by", label: "By" },
          { key: "submitted_at", label: "Submitted", render: (r) => fmtDateTime(r.submitted_at) },
          { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
          { key: "review_status", label: "Review", render: (r) => <Chip status={r.review_status === "accepted" ? "ok" : r.review_status === "rejected" ? "failed" : "open"}>{r.review_status || "—"}</Chip> },
        ]} />
      )}
    </div>
  );
}
function FilterTabs({ type, setType }: { type: string; setType: (t: string) => void }) {
  return <TabBar active={type} onChange={setType} tabs={[{ key: "", label: "All jobs" }, ...JOB_TYPES.map((t) => ({ key: t.key, label: t.label }))]} />;
}

function CreateJobForm({ jobType, onDone, onCancel }: { jobType: string; onDone: () => void; onCancel: () => void }) {
  const t = JOB_TYPES.find((x) => x.key === jobType)!;
  const [grade, setGrade] = useState("8");
  const [subject, setSubject] = useState("Science");
  const [title, setTitle] = useState("");
  const submit = async () => {
    try {
      const r = await api<any>("/ai/jobs", { method: "POST", body: { job_type: jobType, title: title || `${t.label} — ${subject} (Grade ${grade})`, params: { grade: +grade, subject } } });
      toast({
        title: r.status === "succeeded" ? `Job #${r.id} succeeded` : `Job #${r.id} ${r.status}`,
        description: r.status === "succeeded" ? "Draft ready — review required before use." : r.error || "Queued for retry.",
      });
      onDone();
    } catch (e: any) { toast({ title: "Submission failed", description: e.message, variant: "destructive" }); }
  };
  return (
    <>
      <PageHeader title={`New ${t.label} job`} description={t.desc}
        actions={<Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={onCancel}>Cancel</Button>} />
      <Panel title="Job parameters">
        <div className="grid grid-cols-3 gap-3 max-w-xl">
          <div><label className="text-[12px] font-semibold text-slate-600">Grade</label>
            <select value={grade} onChange={(e) => setGrade(e.target.value)} className="w-full h-10 rounded-xl border border-[#D8E0EF] px-3 text-[13px] mt-1 bg-white">
              {[6, 7, 8, 9, 10, 11, 12].map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </select></div>
          <div><label className="text-[12px] font-semibold text-slate-600">Subject</label>
            <select value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full h-10 rounded-xl border border-[#D8E0EF] px-3 text-[13px] mt-1 bg-white">
              {["Science", "Mathematics", "English", "Social Science"].map((s) => <option key={s}>{s}</option>)}
            </select></div>
          <div><label className="text-[12px] font-semibold text-slate-600">Title (optional)</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`${t.label} — ${subject}`} className="h-10 rounded-xl mt-1" /></div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={submit} className="rounded-xl bg-[#7456C7] hover:bg-[#654bb0]"><Sparkles className="h-4 w-4 mr-1.5" />Submit job</Button>
          <p className="text-[11.5px] text-slate-400">Job runs async — queued → running → succeeded/failed. Output is a draft requiring review.</p>
        </div>
      </Panel>
    </>
  );
}

/* ------------------------- Agent Matrix ------------------------- */
function AgentMatrix() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["ai-agents"], queryFn: () => api<any>("/ai/agents") });
  const run = async (a: any) => {
    await api(`/ai/agents/${a.id}/run`, { method: "POST" });
    toast({ title: `${a.name} run completed`, description: `Approval policy: ${a.approval_policy}` });
    qc.invalidateQueries({ queryKey: ["ai-agents"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <>
      <PageHeader title="AI Agent Matrix" description="Every agent has an owner, scope, trigger, approval policy and run history. No hidden auto-actions." />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(data?.rows || []).map((a: any) => (
          <Panel key={a.id}>
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-bold text-[14px] text-[#182E55]">{a.name}</p>
                <p className="text-[11.5px] text-slate-400 mt-0.5">{a.code} · owner {a.owner}</p></div>
              <div className="flex gap-1.5"><Chip>{a.category}</Chip><Chip status="active">{a.status}</Chip></div>
            </div>
            <p className="text-[12.5px] text-slate-600 mt-2 leading-relaxed">{a.description}</p>
            <div className="mt-3 grid grid-cols-4 gap-2 text-center">
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10px] text-slate-400">Trigger</p><p className="text-[11.5px] font-bold text-[#182E55]">{a.trigger}</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10px] text-slate-400">Approval</p><p className="text-[11.5px] font-bold text-[#182E55]">{a.approval_policy}</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10px] text-slate-400">Runs</p><p className="text-[11.5px] font-bold text-[#182E55]">{a.runs}</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10px] text-slate-400">Success</p><p className="text-[11.5px] font-bold text-emerald-600">{Math.round(a.success_rate * 100)}%</p></div>
            </div>
            <div className="mt-3 flex items-center justify-between">
              <div className="flex gap-1.5 flex-wrap">{a.tags.map((t: string) => <span key={t} className="text-[10.5px] bg-purple-50 text-[#7456C7] px-1.5 py-0.5 rounded font-medium">{t}</span>)}</div>
              <Button onClick={() => run(a)} size="sm" className="rounded-lg bg-[#7456C7] hover:bg-[#654bb0] h-7 text-[12px]">Launch</Button>
            </div>
            {a.recent_runs?.length > 0 && (
              <div className="mt-3 space-y-1">
                {a.recent_runs.slice(0, 2).map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between text-[11.5px] text-slate-500 bg-[#F5F7FB] rounded-lg px-2.5 py-1.5">
                    <span>{fmtDateTime(r.started_at)} · {r.outcome}</span>
                    <Chip status={r.status}>{r.status}</Chip>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        ))}
      </div>
    </>
  );
}

/* ------------------------- Risk & Insights ------------------------- */
function RiskInsights() {
  const { data, isLoading } = useQuery({ queryKey: ["lms-ai-insights"], queryFn: () => api<any>("/lms/ai-insights") });
  const forecast = useQuery({ queryKey: ["ai-att-forecast"], queryFn: () => api<any>("/ai/attendance-forecast") });
  if (isLoading || forecast.isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const watch = (forecast.data?.rows || []).filter((r: any) => r.signal === "watch");
  return (
    <>
      <PageHeader title="AI Risk & Insights" description="Signals, confidence, evidence window and reviewer actions — never the sole basis for adverse action." />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Students flagged for review" actions={<span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7456C7]"><Brain className="h-3.5 w-3.5" />AI SIGNALS</span>}>
          <DataTable dense rows={data?.struggling || []} columns={[
            { key: "full_name", label: "Student", render: (r) => <span className="font-medium text-[#182E55]">{r.full_name}</span> },
            { key: "class", label: "Class", render: (r) => `${r.grade} ${r.section}` },
            { key: "attendance_pct", label: "Attendance", render: (r) => <span className={r.attendance_pct < 85 ? "text-orange-600 font-semibold" : ""}>{r.attendance_pct}%</span> },
            { key: "signal", label: "Signal", render: () => <Chip status="watch">review</Chip> },
          ]} />
        </Panel>
        <Panel title="Section watchlist (attendance)">
          <DataTable dense rows={watch} columns={[
            { key: "grade", label: "Section", render: (r) => `${r.grade} ${r.section}` },
            { key: "current_pct", label: "Current", render: (r) => `${r.current_pct}%` },
            { key: "forecast_pct", label: "Forecast", render: (r) => <span className="font-semibold">{r.forecast_pct}%</span> },
            { key: "direction", label: "Direction", render: (r) => <Chip status={r.direction === "improving" ? "ok" : r.direction === "declining" ? "failed" : "stable"}>{r.direction}</Chip> },
          ]} empty="No sections under watch" />
        </Panel>
      </div>
      <Panel title="Insight recommendations">
        <div className="space-y-3">
          {(data?.recommendations || []).map((r: any, i: number) => (
            <div key={i} className="flex items-start justify-between gap-3 bg-[#F5F7FB] rounded-xl p-3.5">
              <div><p className="text-[13px] font-bold text-[#182E55]">{r.area}</p>
                <p className="text-[12.5px] text-slate-600 mt-0.5 leading-relaxed">{r.insight}</p></div>
              <Chip status={r.confidence === "high" ? "ok" : "watch"}>{r.confidence} confidence</Chip>
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}

/* ------------------------- Attendance Forecast ------------------------- */
function AttendanceForecast() {
  const { data, isLoading } = useQuery({ queryKey: ["ai-att-forecast"], queryFn: () => api<any>("/ai/attendance-forecast") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <>
      <PageHeader title="Attendance Forecast" description={`Evidence window: ${data?.evidence_window} · data freshness: ${data?.data_freshness}`} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <DataTable rows={data?.rows || []} columns={[
            { key: "grade", label: "Section", render: (r) => `${r.grade} ${r.section}` },
            { key: "students", label: "Students" },
            { key: "current_pct", label: "Current attendance", render: (r) => <div className="flex items-center gap-2"><Bar pct={r.current_pct} tone={r.current_pct < 85 ? "orange" : "green"} /><span className="text-[12px] font-semibold">{r.current_pct}%</span></div> },
            { key: "forecast_pct", label: "Forecast", render: (r) => <span className="font-bold text-[#182E55]">{r.forecast_pct}%</span> },
            { key: "direction", label: "Direction", render: (r) => <Chip status={r.direction === "improving" ? "ok" : r.direction === "declining" ? "failed" : "stable"}>{r.direction}</Chip> },
            { key: "signal", label: "Signal", render: (r) => <Chip status={r.signal}>{r.signal}</Chip> },
          ]} />
        </div>
        <Panel title="Limitations & governance">
          <ul className="space-y-2 text-[12.5px] text-slate-600">
            {(data?.limitations || []).map((l: string, i: number) => (
              <li key={i} className="flex gap-2"><AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />{l}</li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

/* ------------------------- Performance Forecast ------------------------- */
function PerformanceForecast() {
  const { data, isLoading } = useQuery({ queryKey: ["ai-perf-forecast"], queryFn: () => api<any>("/ai/performance-forecast") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <>
      <PageHeader title="Performance Forecast" description={`Evidence window: ${data?.evidence_window} — forecasts are projections, not results.`} />
      <DataTable rows={data?.rows || []} columns={[
        { key: "full_name", label: "Student", render: (r) => <span className="font-semibold text-[#182E55]">{r.full_name}</span> },
        { key: "grade", label: "Class", render: (r) => `${r.grade} ${r.section}` },
        { key: "prev_pct", label: "Previous avg", render: (r) => r.prev_pct ? `${r.prev_pct}%` : "—" },
        { key: "avg_pct", label: "Current avg", render: (r) => <span className="font-semibold">{r.avg_pct}%</span> },
        { key: "forecast", label: "Forecast", render: (r) => <span className="font-bold text-[#4169C9]">{r.forecast}%</span> },
        { key: "trend", label: "Trend", render: (r) => <Chip status={r.trend === "improving" ? "ok" : r.trend === "declining" ? "failed" : "stable"}>{r.trend}</Chip> },
      ]} />
    </>
  );
}

/* ------------------------- Route Optimizer ------------------------- */
function RouteOptimizer() {
  const { data, isLoading } = useQuery({ queryKey: ["ai-route"], queryFn: () => api<any>("/ai/route-optimizer") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <>
      <PageHeader title="Route Optimizer" description="Proposed route plans with constraints and warnings — an authorised transport manager must review before publishing." />
      <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-4 text-[12.5px] text-[#7456C7] leading-relaxed">
        <p className="font-semibold flex items-center gap-1.5"><MapPinned className="h-4 w-4" />Proposals only</p>
        <p className="mt-1">Routes are never auto-reassigned. {data?.note} Constraints: {(data?.constraints || []).join(" · ")}.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(data?.proposals || []).map((p: any) => (
          <Panel key={p.route_id}>
            <div className="flex items-center justify-between">
              <p className="font-bold text-[14px] text-[#182E55]">{p.route_name}</p>
              <Chip status="proposal">proposal · approval required</Chip>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2 text-center">
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10px] text-slate-400">Stops</p><p className="font-bold text-[13px] text-[#182E55]">{p.current_stops}</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10px] text-slate-400">Riders</p><p className="font-bold text-[13px] text-[#182E55]">{p.riders}</p></div>
              <div className="bg-emerald-50 rounded-xl py-2"><p className="text-[10px] text-emerald-500">Saves</p><p className="font-bold text-[13px] text-emerald-700">{p.estimated_save_min} min</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10px] text-slate-400">Utilisation</p><p className="font-bold text-[13px] text-[#182E55]">{p.utilization}%</p></div>
            </div>
            <p className="mt-3 text-[12px] text-slate-600"><span className="font-semibold">Proposed sequence:</span> {p.proposed_sequence.join(" → ")}</p>
            {p.warnings.length > 0 && <p className="mt-2 text-[12px] text-orange-600 font-medium">⚠ {p.warnings.join("; ")}</p>}
          </Panel>
        ))}
      </div>
    </>
  );
}
