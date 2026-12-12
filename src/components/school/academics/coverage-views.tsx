"use client";
// Module A — Curriculum Coverage & Syllabus Tracker
// Screens: Executive dashboard (KPIs, heatmap, trend, delayed), drill-down
// (Grade > Section > Subject > Chapter > Topic), Syllabus Setup (workflow),
// Teacher Daily Update (3-click), HOD view, Gantt, Reports.
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard, ListChecks, CalendarClock, Users2, BarChart3, FileSpreadsheet, FileText,
  RefreshCw, ChevronRight, Lock, CheckCircle2, Clock, AlertTriangle, Flag, Search, Plus,
  ClipboardCheck, BookOpen, TrendingUp, TrendingDown, Timer, Ban, Upload, Save, X, ChevronDown,
} from "lucide-react";
import { api, PY_PORT, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, EmptyState, StatusPill } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { CoverageChip, StatusChip, PctBar, heatCls, daysLabel } from "./module-shared";
import { cn } from "@/lib/utils";
import { downloadFromUrl } from "@/lib/school/print";

/* ============================ Executive dashboard ============================ */
export function CoverageOverview() {
  const { drill, user } = useApp();
  const [gradeFilter, setGradeFilter] = useState("");
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["coverage-overview"],
    queryFn: () => api<any>("/coverage/overview"),
  });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div><Skeleton className="h-72 rounded-2xl" /></div>;
  if (!data) return null;
  const k = data.kpis;
  const isTeacher = user?.role === "TEACHER";

  const openSubject = (gradeName: string, planId: number) => {
    const level = parseInt(gradeName.replace(/\D/g, ""));
    drill(
      { module: "academics", view: "coverage-drill", gradeId: level },
      { label: `${gradeName}`, route: { module: "academics", view: "coverage-drill", gradeId: level, extra: { planId } } }
    );
  };

  const maxTrend = Math.max(10, ...data.trend.map((t: any) => Math.max(t.actual, t.planned)));
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Curriculum Coverage"
        description="Planned vs actual syllabus coverage for every grade, section, subject, chapter and topic — with pace, delays and risk flags."
        actions={
          <>
            <button onClick={() => refetch()} disabled={isFetching}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
              <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} /> Refresh
            </button>
            {!isTeacher && (
              <>
                <button onClick={() => drill({ module: "academics", view: "coverage-setup" }, { label: "Syllabus Setup", route: { module: "academics", view: "coverage-setup" } })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
                  <ListChecks className="h-4 w-4" /> Syllabus setup
                </button>
                <button onClick={() => drill({ module: "academics", view: "hod-coverage" }, { label: "HOD View", route: { module: "academics", view: "hod-coverage" } })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
                  <Users2 className="h-4 w-4" /> HOD view
                </button>
              </>
            )}
            {isTeacher && (
              <button onClick={() => drill({ module: "academics", view: "teacher-update" }, { label: "Daily Update", route: { module: "academics", view: "teacher-update" } })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-[13px] font-semibold hover:bg-emerald-700">
                <ClipboardCheck className="h-4 w-4" /> My daily update
              </button>
            )}
            <button onClick={() => drill({ module: "academics", view: "coverage-gantt" }, { label: "Timeline", route: { module: "academics", view: "coverage-gantt" } })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
              <CalendarClock className="h-4 w-4" /> Timeline
            </button>
            <button onClick={() => drill({ module: "academics", view: "coverage-reports" }, { label: "Coverage Reports", route: { module: "academics", view: "coverage-reports" } })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900">
              <BarChart3 className="h-4 w-4" /> Reports
            </button>
          </>
        }
      />

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { icon: BookOpen, label: "Overall coverage", value: `${k.overallPct}%`, sub: `${k.totalTopics.toLocaleString()} topics tracked`, cls: "bg-indigo-50 text-indigo-600" },
          { icon: CheckCircle2, label: "On track", value: k.onTrack.toLocaleString(), sub: "topics completed or on pace", cls: "bg-emerald-50 text-emerald-600" },
          { icon: Clock, label: "Delayed", value: k.delayed.toLocaleString(), sub: "past planned window", cls: "bg-red-50 text-red-600" },
          { icon: AlertTriangle, label: "Subjects at risk", value: k.atRiskCount, sub: "pace projects past term end", cls: "bg-orange-50 text-orange-600" },
        ].map((c) => (
          <div key={c.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <div className="flex items-center gap-3">
              <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", c.cls)}><c.icon className="h-5 w-5" /></div>
              <div>
                <p className="text-[12px] text-slate-500 font-medium">{c.label}</p>
                <p className="text-2xl font-bold text-slate-900 leading-tight">{c.value}</p>
              </div>
            </div>
            <p className="text-[11.5px] text-slate-400 mt-2">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* heatmap */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 xl:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-slate-800">Grade × Subject coverage</h3>
            <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
              {[
                ["≥80%", "bg-emerald-100"], ["65-79%", "bg-lime-100"], ["50-64%", "bg-amber-100"], ["<50%", "bg-red-100"],
              ].map(([l, c]) => (
                <span key={l} className="inline-flex items-center gap-1"><span className={cn("w-3 h-3 rounded", c)} />{l}</span>
              ))}
            </div>
          </div>
          <input
            value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)}
            placeholder="Filter grade or subject…"
            className="mt-3 w-full max-w-xs rounded-xl border border-slate-200 px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
          <div className="mt-4 space-y-3 max-h-[420px] overflow-y-auto learnx-scroll pr-1">
            {data.heatmap.rows
              .filter((r: any) => !gradeFilter || r.grade.toLowerCase().includes(gradeFilter.toLowerCase()) || r.cells.some((c: any) => c.subject.toLowerCase().includes(gradeFilter.toLowerCase())))
              .map((row: any) => (
                <div key={row.grade} className="flex items-start gap-3">
                  <span className="w-16 shrink-0 text-[12px] font-bold text-slate-600 pt-1.5">{row.grade.replace("Grade ", "G")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {row.cells.map((c: any) => (
                      <button key={c.subject} onClick={() => openSubject(row.grade, c.plan_id)}
                        title={`${row.grade} · ${c.subject} — ${c.pct}%${c.delayed ? ` · ${c.delayed} delayed` : ""}${c.atRisk ? " · at risk" : ""}`}
                        className={cn("px-2 py-1.5 rounded-lg text-[11px] font-semibold border border-white shadow-sm hover:scale-105 transition-transform relative",
                          heatCls(c.pct))}>
                        {c.subject.length > 11 ? c.subject.slice(0, 10) + "…" : c.subject}
                        <span className="ml-1 opacity-70">{c.pct}%</span>
                        {c.atRisk && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-orange-500 border-2 border-white" />}
                        {c.delayed > 0 && !c.atRisk && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 border-2 border-white" />}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </div>

        <div className="space-y-5">
          {/* planned vs actual trend */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <h3 className="text-[14px] font-semibold text-slate-800">Planned vs actual — weekly periods</h3>
            <svg viewBox="0 0 300 110" className="w-full mt-3">
              {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                <line key={f} x1="24" x2="296" y1={8 + f * 88} y2={8 + f * 88} stroke="#f1f5f9" strokeWidth="1" />
              ))}
              {data.trend.length > 1 && (() => {
                const n = data.trend.length;
                const px = (i: number) => 24 + (i / (n - 1)) * 272;
                const py = (v: number) => 96 - (v / maxTrend) * 88;
                const pl = data.trend.map((t: any, i: number) => `${i ? "L" : "M"}${px(i)},${py(t.planned)}`).join(" ");
                const ac = data.trend.map((t: any, i: number) => `${i ? "L" : "M"}${px(i)},${py(t.actual)}`).join(" ");
                return (
                  <>
                    <path d={pl} fill="none" stroke="#c7d2fe" strokeWidth="2" strokeDasharray="4 3" />
                    <path d={ac} fill="none" stroke="#4338ca" strokeWidth="2.4" />
                    <text x="26" y="106" fontSize="8" fill="#94a3b8">{data.trend[0].label}</text>
                    <text x="268" y="106" fontSize="8" fill="#94a3b8">{data.trend[n - 1].label}</text>
                  </>
                );
              })()}
            </svg>
            <div className="flex items-center gap-4 text-[11px] text-slate-500 mt-1">
              <span className="inline-flex items-center gap-1.5"><span className="w-4 h-0.5 bg-indigo-700 inline-block" />Actual</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-4 h-0.5 bg-indigo-200 inline-block" style={{ backgroundImage: "repeating-linear-gradient(90deg,#c7d2fe 0 4px,transparent 4px 7px)" }} />Planned</span>
            </div>
          </div>

          {/* top delayed */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
              <Clock className="h-4 w-4 text-red-500" />
              <h3 className="text-[14px] font-semibold text-slate-800">Top delayed topics</h3>
            </div>
            <div className="max-h-[260px] overflow-y-auto learnx-scroll">
              {data.topDelayed.length === 0 && <p className="px-5 py-6 text-[13px] text-slate-400">Nothing delayed — every topic is inside its planned window.</p>}
              {data.topDelayed.map((t: any, i: number) => (
                <div key={i} className="px-5 py-2.5 border-b border-slate-50 last:border-0">
                  <p className="text-[12.5px] font-semibold text-slate-800 truncate">{t.topic}</p>
                  <p className="text-[11px] text-slate-400">{t.grade}-{t.section.replace(/^Grade \d+-/, "")} · {t.subject} · window ended {fmtDate(t.planned_end)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================ Drill-down (grade → section → subject → chapter) ============================ */
export function CoverageDrill({ gradeId }: { gradeId: number }) {
  const { drill } = useApp();
  const [subjectFilter, setSearch] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["coverage-subjects", gradeId],
    queryFn: () => api<any>(`/coverage/plans?grade=${gradeId}&limit=50`),
  });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-64 rounded-2xl" /></div>;
  const rows = (data?.rows || []).filter((r: any) => !subjectFilter || r.subject.toLowerCase().includes(subjectFilter.toLowerCase()));
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title={`Grade ${gradeId} — coverage by subject`} description="Pick a subject to open its chapter-wise coverage, pace and pending list for every section." />
      <input value={subjectFilter} onChange={(e) => setSearch(e.target.value)} placeholder="Search subject…"
        className="w-full max-w-xs rounded-xl border border-slate-200 px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-200" />
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
              {["Subject", "Plan status", "Chapters", "Topics", "Periods", ""].map((h) => (
                <th key={h} className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r: any) => (
              <tr key={r.id} className="border-b border-slate-50 hover:bg-indigo-50/40 cursor-pointer transition-colors"
                onClick={() => drill(
                  { module: "academics", view: "coverage-subject", subjectId: r.subject_id, gradeId, extra: { planId: r.id } },
                  { label: `${r.subject}`, route: { module: "academics", view: "coverage-subject", subjectId: r.subject_id, gradeId, extra: { planId: r.id } } }
                )}>
                <td className="px-4 py-3 font-semibold text-slate-800">{r.subject}</td>
                <td className="px-4 py-3"><StatusChip status={r.status} /></td>
                <td className="px-4 py-3 text-slate-600 tabular-nums">{r.chapters}</td>
                <td className="px-4 py-3 text-slate-600 tabular-nums">{r.topics}</td>
                <td className="px-4 py-3 text-slate-600 tabular-nums">{r.total_periods}</td>
                <td className="px-4 py-3"><ChevronRight className="h-4 w-4 text-slate-300" /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <EmptyState icon={<BookOpen className="h-6 w-6" />} title="No syllabus plans" description="No plans exist for this grade yet — create one in Syllabus Setup." />}
      </div>
    </div>
  );
}

export function CoverageSubject({ gradeId, subjectId }: { gradeId: number; subjectId: number }) {
  const { data: secs } = useQuery({
    queryKey: ["coverage-sections", gradeId],
    queryFn: () => api<any>("/academics/overview"),
  });
  const secList: any[] = (secs?.sections || []).filter((s: any) => s.level === gradeId);
  const [pickedSection, setSectionId] = useState<number | null>(null);
  const sectionId = pickedSection ?? secList[0]?.id ?? null;
  const { data, isLoading } = useQuery({
    queryKey: ["coverage-section-subject", sectionId, subjectId],
    queryFn: () => api<any>(`/coverage/section/${sectionId}/subject/${subjectId}`),
    enabled: sectionId != null,
  });
  const [openChapter, setOpenChapter] = useState<number | null>(null);
  if (isLoading || !data) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-56 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>;
  const pace = data.pace;
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title={`${data.plan.subject} — Grade ${gradeId}`}
        description={`${secList.length} sections · teacher: ${data.teacher || "—"} · plan ${data.plan.status}`}
        actions={<StatusChip status={data.plan.status} />}
      />
      {/* section pills */}
      <div className="flex flex-wrap gap-2">
        {secList.map((s: any) => (
          <button key={s.id} onClick={() => setSectionId(s.id)}
            className={cn("px-3.5 py-1.5 rounded-xl text-[12.5px] font-semibold border transition-colors",
              sectionId === s.id ? "bg-indigo-800 text-white border-indigo-800" : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300")}>
            Section {s.name}
          </button>
        ))}
      </div>

      {/* pace strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <p className="text-[11.5px] text-slate-500 font-medium">Coverage</p>
          <p className="text-2xl font-bold text-slate-900">{data.rollup.pct}%</p>
          <PctBar pct={data.rollup.pct} className="mt-2" />
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <p className="text-[11.5px] text-slate-500 font-medium">Pace (planned to date)</p>
          <p className="text-2xl font-bold text-slate-900">{pace.plannedPct}%</p>
          <p className="text-[11.5px] text-slate-400">planned vs {pace.actualPct}% actual</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <p className="text-[11.5px] text-slate-500 font-medium">Days ahead / behind</p>
          <p className={cn("text-2xl font-bold", pace.paceDays >= 0 ? "text-emerald-600" : "text-red-600")}>{pace.paceDays >= 0 ? "+" : ""}{pace.paceDays}d</p>
          <p className="text-[11.5px] text-slate-400">{pace.projectionNote}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <p className="text-[11.5px] text-slate-500 font-medium">Topics</p>
          <p className="text-2xl font-bold text-slate-900">{data.rollup.completed}/{data.rollup.total}</p>
          <p className="text-[11.5px] text-slate-400">{data.rollup.delayed} delayed · {data.rollup.notStarted} pending</p>
        </div>
      </div>

      {/* chapter tree */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-[14px] font-semibold text-slate-800">Chapter-wise coverage</h3>
        </div>
        {data.units.map((u: any) => (
          <div key={u.id}>
            <div className="px-5 py-2 bg-slate-50/60 text-[11.5px] font-bold text-slate-500 uppercase tracking-wide">{u.title}</div>
            {u.chapters.map((ch: any) => (
              <div key={ch.id} className="border-b border-slate-50 last:border-0">
                <button onClick={() => setOpenChapter(openChapter === ch.id ? null : ch.id)}
                  className="w-full px-5 py-3 flex items-center gap-3 hover:bg-slate-50/60 text-left">
                  <ChevronDown className={cn("h-4 w-4 text-slate-400 transition-transform", openChapter === ch.id && "rotate-180")} />
                  <div className="flex-1 min-w-0">
                    <p className="text-[13.5px] font-semibold text-slate-800 truncate">{ch.title}</p>
                    <p className="text-[11px] text-slate-400">
                      {ch.planned_start ? `${fmtDate(ch.planned_start)} → ${fmtDate(ch.planned_end)}` : "not scheduled"} · {ch.periods_used}/{ch.planned_periods} periods · {ch.assessment_linked}
                    </p>
                  </div>
                  <div className="w-28 hidden sm:block"><PctBar pct={ch.pct} /></div>
                  <span className="text-[12.5px] font-bold text-slate-700 tabular-nums w-12 text-right">{ch.pct}%</span>
                  <CoverageChip status={ch.status} />
                </button>
                {openChapter === ch.id && (
                  <div className="px-5 pb-4 pt-1 bg-slate-50/40">
                    {ch.topics.map((t: any) => (
                      <div key={t.id} className="flex items-center gap-3 py-2 border-b border-slate-100/70 last:border-0">
                        <div className="flex-1 min-w-0">
                          <p className="text-[12.5px] font-medium text-slate-700 truncate">{t.title}</p>
                          <p className="text-[10.5px] text-slate-400">
                            {t.learning_outcomes ? t.learning_outcomes.split(";")[0] : ""}
                            {t.last_log ? ` · last log ${fmtDate(t.last_log.log_date)}${t.last_log.teacher ? ` (${t.last_log.teacher})` : ""}` : ""}
                          </p>
                        </div>
                        <span className="text-[11.5px] text-slate-500 tabular-nums">{t.periods_used}/{t.planned_periods}p</span>
                        <CoverageChip status={t.status} />
                      </div>
                    ))}
                    {ch.topics.length === 0 && <p className="text-[12px] text-slate-400 py-2">No topics in this chapter.</p>}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================ Syllabus Setup ============================ */
export function CoverageSetup() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["coverage-plans", status, search, page],
    queryFn: () => api<any>(`/coverage/plans?page=${page}&limit=15${status ? `&status=${status}` : ""}${search ? `&search=${encodeURIComponent(search)}` : ""}`),
  });
  const act = useMutation({
    mutationFn: ({ id, action, reason }: any) =>
      api<any>(`/coverage/plans/${id}/${action}`, { method: "POST", body: { reason } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["coverage-plans"] }),
  });
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Syllabus Setup"
        description="Create, review and lock syllabus plans. Locked plans drive coverage schedules for every section."
        actions={
          <button onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900">
            <Plus className="h-4 w-4" /> New plan
          </button>
        }
      />
      <div className="flex flex-wrap gap-2 items-center">
        {["", "Draft", "Submitted", "Approved", "Locked"].map((s) => (
          <button key={s} onClick={() => { setStatus(s); setPage(1); }}
            className={cn("px-3.5 py-1.5 rounded-xl text-[12.5px] font-semibold border transition-colors",
              status === s ? "bg-indigo-800 text-white border-indigo-800" : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300")}>
            {s || "All"}
          </button>
        ))}
        <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search subject…"
          className="ml-auto rounded-xl border border-slate-200 px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-200" />
      </div>
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
              {["Grade", "Subject", "Status", "Chapters", "Periods", "Created by", "Actions"].map((h) => (
                <th key={h} className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data?.rows || []).map((r: any) => (
              <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                <td className="px-4 py-3 font-semibold text-slate-800">{r.grade}</td>
                <td className="px-4 py-3 text-slate-700">{r.subject}</td>
                <td className="px-4 py-3"><StatusChip status={r.status} /></td>
                <td className="px-4 py-3 text-slate-600 tabular-nums">{r.chapters}</td>
                <td className="px-4 py-3 text-slate-600 tabular-nums">{r.total_periods}</td>
                <td className="px-4 py-3 text-slate-500 text-[12px]">{r.created_by_name || "—"}</td>
                <td className="px-4 py-3">
                  <div className="flex gap-1.5">
                    {r.status === "Draft" && (
                      <button onClick={() => act.mutate({ id: r.id, action: "submit" })}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold hover:bg-amber-100">Submit</button>
                    )}
                    {r.status === "Submitted" && (
                      <button onClick={() => act.mutate({ id: r.id, action: "approve" })}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold hover:bg-emerald-100">Approve</button>
                    )}
                    {r.status === "Approved" && (
                      <>
                        <button onClick={() => act.mutate({ id: r.id, action: "lock" })}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-semibold hover:bg-slate-900">Lock</button>
                        <button onClick={() => { const reason = prompt("Re-planning reason (mandatory):"); if (reason) act.mutate({ id: r.id, action: "replan", reason }); }}
                          className="px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 border border-orange-200 text-[11px] font-semibold hover:bg-orange-100">Re-plan</button>
                      </>
                    )}
                    {r.status === "Locked" && (
                      <button onClick={() => { const reason = prompt("Re-planning reason (mandatory):"); if (reason) act.mutate({ id: r.id, action: "replan", reason }); }}
                        className="px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 border border-orange-200 text-[11px] font-semibold hover:bg-orange-100">Re-plan</button>
                    )}
                    {r.status !== "Locked" && (
                      <button onClick={() => act.mutate({ id: r.id, action: "schedule" })}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold hover:bg-indigo-100">Schedule</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isLoading && <div className="p-5"><Skeleton className="h-8 w-full" /></div>}
        {!isLoading && (data?.rows || []).length === 0 && (
          <EmptyState icon={<ListChecks className="h-6 w-6" />} title="No plans found" description="Create a syllabus plan to start tracking coverage." />
        )}
      </div>
      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold disabled:opacity-40">Prev</button>
          <span className="text-[12px] text-slate-500">Page {data.page} of {data.pages}</span>
          <button disabled={page >= data.pages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold disabled:opacity-40">Next</button>
        </div>
      )}
      {creating && <CreatePlanModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreatePlanModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: facets } = useQuery({ queryKey: ["facets-cov"], queryFn: () => api<any>("/students/facets") });
  const [gradeId, setGradeId] = useState<number | "">("");
  const [subjectId, setSubjectId] = useState<number | "">("");
  const [chapters, setChapters] = useState<any[]>([{ title: "", planned_periods: 6, topics: [{ title: "", planned_periods: 2 }, { title: "", planned_periods: 2 }] }]);
  const create = useMutation({
    mutationFn: () => api<any>("/coverage/plans", {
      method: "POST",
      body: {
        grade_id: gradeId, subject_id: subjectId,
        chapters: chapters.filter((c) => c.title.trim()).map((c) => ({
          ...c, topics: (c.topics || []).filter((t: any) => t.title.trim()),
        })),
      },
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["coverage-plans"] }); onClose(); },
  });
  const subjects = (facets?.sections || []);
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[88vh] overflow-y-auto learnx-scroll" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-900">New syllabus plan</h3>
          <button onClick={onClose}><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Grade</label>
              <select value={gradeId} onChange={(e) => setGradeId(parseInt(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
                <option value="">Select grade…</option>
                {(facets?.grades || []).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Subject</label>
              <select value={subjectId} onChange={(e) => setSubjectId(parseInt(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
                <option value="">Select subject…</option>
                {subjects.length === 0 && <option disabled>Loading…</option>}
              </select>
            </div>
          </div>
          <p className="text-[11.5px] text-slate-400 -mt-1">Chapters and topics can also be imported from Excel after creation (Plans → Schedule).</p>
          {chapters.map((c, ci) => (
            <div key={ci} className="rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="flex gap-2">
                <input value={c.title} onChange={(e) => setChapters(chapters.map((x, i) => i === ci ? { ...x, title: e.target.value } : x))}
                  placeholder={`Chapter ${ci + 1} title`} className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-[13px]" />
                <input type="number" min={1} value={c.planned_periods} onChange={(e) => setChapters(chapters.map((x, i) => i === ci ? { ...x, planned_periods: parseInt(e.target.value) || 1 } : x))}
                  className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-[13px]" title="Planned periods" />
                <button onClick={() => setChapters(chapters.filter((_, i) => i !== ci))} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
              </div>
              {(c.topics || []).map((t: any, ti: number) => (
                <div key={ti} className="flex gap-2 pl-4">
                  <input value={t.title} onChange={(e) => setChapters(chapters.map((x, i) => i === ci ? { ...x, topics: x.topics.map((y: any, j: number) => j === ti ? { ...y, title: e.target.value } : y) } : x))}
                    placeholder={`Topic ${ti + 1}`} className="flex-1 rounded-lg border border-slate-100 bg-slate-50 px-3 py-1.5 text-[12.5px]" />
                  <input type="number" min={1} value={t.planned_periods} onChange={(e) => setChapters(chapters.map((x, i) => i === ci ? { ...x, topics: x.topics.map((y: any, j: number) => j === ti ? { ...y, planned_periods: parseInt(e.target.value) || 1 } : y) } : x))}
                    className="w-16 rounded-lg border border-slate-100 bg-slate-50 px-2 py-1.5 text-[12.5px]" />
                  <button onClick={() => setChapters(chapters.map((x, i) => i === ci ? { ...x, topics: x.topics.filter((_: any, j: number) => j !== ti) } : x))}
                    className="p-1 rounded text-slate-300 hover:text-slate-500"><X className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              <button onClick={() => setChapters(chapters.map((x, i) => i === ci ? { ...x, topics: [...x.topics, { title: "", planned_periods: 2 }] } : x))}
                className="text-[11.5px] font-semibold text-indigo-600 hover:underline">+ topic</button>
            </div>
          ))}
          <button onClick={() => setChapters([...chapters, { title: "", planned_periods: 6, topics: [{ title: "", planned_periods: 2 }] }])}
            className="text-[12.5px] font-semibold text-indigo-600 hover:underline">+ chapter</button>
          {create.isError && <p className="text-[12.5px] text-red-600">{(create.error as any)?.message}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] font-semibold">Cancel</button>
            <button disabled={!gradeId || !subjectId || create.isPending} onClick={() => create.mutate()}
              className="px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900 disabled:opacity-50">
              {create.isPending ? "Creating…" : "Create plan (Draft)"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================ Teacher daily update ============================ */
export function TeacherDailyUpdate() {
  const qc = useQueryClient();
  const { user } = useApp();
  const [day, setDay] = useState(new Date().toLocaleDateString("en-US", { weekday: "long" }));
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["teacher-today", day],
    queryFn: () => api<any>(`/coverage/teacher/today?date=${encodeURIComponent(day)}`),
  });
  const [picked, setPicked] = useState<Record<string, number>>({});
  const save = useMutation({
    mutationFn: (body: any) => api<any>("/coverage/logs", { method: "POST", body }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["teacher-today"] }); qc.invalidateQueries({ queryKey: ["coverage-overview"] }); refetch(); },
  });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-64 rounded-2xl" /></div>;
  const slots = data?.slots || [];
  const markCovered = (slot: any, topicId: number) => {
    save.mutate({
      section_id: slot.section_id, node_id: topicId, period_no: slot.period,
      periods_used: 1, status: "Completed", evidence: "Covered in class (teacher daily update)",
    });
    setPicked({});
  };
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Daily coverage update"
        description={`Today's periods for ${user?.name} — pick the topic you covered in each period and mark it. Three clicks: period → topic → save.`}
        actions={
          <select value={day} onChange={(e) => setDay(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-[13px] font-semibold">
            {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d) => <option key={d}>{d}</option>)}
          </select>
        }
      />
      {slots.length === 0 && (
        <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title="No periods today"
          description={`No timetable periods are assigned to you on ${day}.`} />
      )}
      <div className="space-y-4">
        {slots.map((slot: any) => {
          const due = slot.due_topics || [];
          return (
            <div key={slot.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center">{slot.period}</span>
                <div className="flex-1">
                  <p className="text-[14px] font-semibold text-slate-800">{slot.subject} · {slot.grade}-{slot.section_name}</p>
                  <p className="text-[11.5px] text-slate-400">{slot.start_time}–{slot.end_time}{slot.current_chapter ? ` · current chapter: ${slot.current_chapter}` : ""}</p>
                </div>
                {(slot.covered_today || []).length > 0 && (
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded-md px-2 py-1">
                    {slot.covered_today.length} topic(s) logged today
                  </span>
                )}
              </div>
              <div className="p-4">
                {due.length === 0 ? (
                  <p className="text-[13px] text-slate-400">Nothing pending — every scheduled topic in this class is covered.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {due.map((t: any) => (
                      <button key={t.id} onClick={() => markCovered(slot, t.id)}
                        disabled={save.isPending}
                        className="group text-left px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/50 transition-colors">
                        <p className="text-[12.5px] font-semibold text-slate-800 group-hover:text-indigo-800">{t.title}</p>
                        <p className="text-[10.5px] text-slate-400 mt-0.5">{t.chapter} · {t.periods_used}/{t.planned_periods} periods · {t.status}</p>
                      </button>
                    ))}
                  </div>
                )}
                {save.isSuccess && <p className="mt-2 text-[12px] text-emerald-600 font-semibold">Saved ✓</p>}
                {save.isError && <p className="mt-2 text-[12px] text-red-600">{(save.error as any)?.message}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================ HOD view ============================ */
export function HodCoverageView() {
  const { data, isLoading } = useQuery({ queryKey: ["hod-coverage"], queryFn: () => api<any>("/coverage/hod") });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-64 rounded-2xl" /></div>;
  if (!data || data.detail) return <EmptyState icon={<Users2 className="h-6 w-6" />} title="HOD access required" description="This view is available to Heads of Department, the Principal and Admin." />;
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title={`HOD view — ${data.department}`} description="Department summary with teacher-wise and section-wise comparison for the same subject, plus AI pacing suggestions." />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100"><h3 className="text-[14px] font-semibold text-slate-800">Subject summary</h3></div>
          <div className="max-h-[420px] overflow-y-auto learnx-scroll">
            {data.subjectRows.map((s: any, i: number) => (
              <div key={i} className="px-5 py-3 border-b border-slate-50 last:border-0">
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-slate-800">{s.grade} · {s.subject}</p>
                    <p className="text-[11px] text-slate-400">{s.sections.length} sections · {s.delayed} delayed topics · {s.atRisk} section(s) at risk</p>
                  </div>
                  <span className="text-[13px] font-bold text-slate-700 tabular-nums">{s.avgPct}%</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {s.sections.map((sec: any, j: number) => (
                    <span key={j} className={cn("px-2 py-0.5 rounded-md text-[10.5px] font-semibold",
                      sec.atRisk ? "bg-orange-50 text-orange-700" : sec.delayed ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}>
                      {sec.section} {sec.pct}% · {daysLabel(sec.paceDays)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100"><h3 className="text-[14px] font-semibold text-slate-800">Teacher-wise progress</h3></div>
            <div className="max-h-[240px] overflow-y-auto learnx-scroll">
              {data.teacherRows.map((t: any, i: number) => (
                <div key={i} className="px-5 py-2.5 border-b border-slate-50 last:border-0 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-[12.5px] font-semibold text-slate-800">{t.teacher}</p>
                    <p className="text-[10.5px] text-slate-400 truncate">{t.subjects.length} class-subject assignments · {t.delayed} delayed</p>
                  </div>
                  <div className="w-24"><PctBar pct={t.avgPct} /></div>
                  <span className="text-[12px] font-bold text-slate-700 tabular-nums">{t.avgPct}%</span>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
              <Timer className="h-4 w-4 text-orange-500" />
              <h3 className="text-[14px] font-semibold text-slate-800">AI pacing suggestions</h3>
            </div>
            <div className="max-h-[240px] overflow-y-auto learnx-scroll">
              {data.suggestions.map((s: any, i: number) => (
                <div key={i} className="px-5 py-3 border-b border-slate-50 last:border-0">
                  <p className="text-[12.5px] font-semibold text-slate-800">{s.grade}-{s.section} · {s.subject} <span className="font-normal text-slate-400">({s.teacher})</span></p>
                  <p className="text-[11.5px] text-slate-500 mt-0.5">{s.suggestion}</p>
                </div>
              ))}
              {data.suggestions.length === 0 && <p className="px-5 py-4 text-[13px] text-slate-400">No pacing concerns — the department is on track.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================ Gantt / timeline ============================ */
export function CoverageGantt() {
  const { data: overview } = useQuery({ queryKey: ["coverage-overview"], queryFn: () => api<any>("/coverage/overview") });
  const subjByGrade: Record<string, any[]> = {};
  (overview?.perSubject || []).forEach((s: any) => { (subjByGrade[s.grade] = subjByGrade[s.grade] || []).push(s); });
  const grades = Object.keys(subjByGrade).sort((a, b) => parseInt(a.replace(/\D/g, "")) - parseInt(b.replace(/\D/g, "")));
  const [grade, setGrade] = useState(grades[1] || "Grade 10");
  const [subject, setSubject] = useState("");
  const subs = subjByGrade[grade] || [];
  const activeRow = subject && subs.some((s) => s.subject === subject) ? subs.find((s) => s.subject === subject)! : subs[0];
  const activeSub = activeRow?.subject || "";
  const activeSubId = activeRow?.subject_id;
  const gradeLevel = parseInt(grade.replace(/\D/g, ""));
  const { data, isLoading } = useQuery({
    queryKey: ["coverage-gantt", gradeLevel, activeSubId],
    queryFn: () => api<any>(`/coverage/gantt?grade_id=${gradeLevel}&subject_id=${activeSubId}`),
    enabled: !!activeSubId,
  });
  if (!overview) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-72 rounded-2xl" /></div>;
  const T0 = new Date("2026-06-01").getTime();
  const T1 = new Date("2027-03-20").getTime();
  const span = T1 - T0;
  const x = (d: string) => ((new Date(d).getTime() - T0) / span) * 100;
  const todayX = x(new Date().toISOString().slice(0, 10));
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title="Coverage timeline" description="Planned window vs actual progress per chapter, with today's marker, exam dates and holidays." />
      <div className="flex flex-wrap gap-2">
        {grades.map((g) => (
          <button key={g} onClick={() => { setGrade(g); setSubject(""); }}
            className={cn("px-3.5 py-1.5 rounded-xl text-[12.5px] font-semibold border",
              grade === g ? "bg-indigo-800 text-white border-indigo-800" : "bg-white text-slate-600 border-slate-200")}>{g}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {subs.map((s) => (
          <button key={s.subject} onClick={() => setSubject(s.subject)}
            className={cn("px-3 py-1.5 rounded-lg text-[12px] font-semibold border",
              activeSub === s.subject ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200")}>
            {s.subject} · {s.pct}%
          </button>
        ))}
      </div>
      {isLoading || !data ? <Skeleton className="h-96 rounded-2xl" /> : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="relative">
            {/* month grid */}
            <div className="absolute inset-0 flex pointer-events-none">
              {["Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"].map((m, i) => (
                <div key={m} className="flex-1 border-l border-slate-50 first:border-0">
                  <span className="absolute -top-5 text-[10px] text-slate-300" style={{ marginLeft: `${i * 10}%` }}>{m}</span>
                </div>
              ))}
            </div>
            {/* events */}
            {data.events.filter((e: any) => e.type !== "EVENT").map((e: any, i: number) => (
              <div key={i} className="absolute top-0 bottom-0" style={{ left: `${x(e.event_date)}%`, width: `${Math.max(0.4, x(e.end_date || e.event_date) - x(e.event_date))}%` }}
                title={`${e.title} (${e.type})`}>
                <div className={cn("h-full", e.type === "EXAM" ? "bg-indigo-100/70 border-x border-indigo-200" : "bg-amber-100/60 border-x border-amber-200")} />
              </div>
            ))}
            {/* today marker */}
            <div className="absolute top-0 bottom-0 z-10" style={{ left: `${todayX}%` }}>
              <div className="h-full w-0.5 bg-red-500" />
              <span className="absolute -top-5 -translate-x-1/2 text-[10px] font-bold text-red-500">TODAY</span>
            </div>
            {/* bars */}
            <div className="space-y-2.5 pt-2">
              {data.bars.map((b: any) => (
                <div key={b.id} className="flex items-center gap-3">
                  <span className="w-44 shrink-0 text-[11.5px] font-medium text-slate-600 truncate" title={b.title}>{b.title}</span>
                  <div className="flex-1 relative h-6">
                    <div className="absolute h-6 rounded-lg border border-slate-300 bg-slate-50"
                      style={{ left: `${x(b.planned_start)}%`, width: `${Math.max(1.5, x(b.planned_end) - x(b.planned_start))}%` }} />
                    <div className={cn("absolute h-6 rounded-lg",
                        b.status === "Completed" ? "bg-emerald-500" : b.status === "Delayed" ? "bg-red-400" : b.status === "In Progress" ? "bg-indigo-600" : "bg-slate-200")}
                      style={{ left: `${x(b.planned_start)}%`, width: `${Math.max(0.6, (x(b.planned_end) - x(b.planned_start)) * (b.pct / 100))}%` }} />
                    <span className="absolute -top-0.5 text-[10px] font-bold text-slate-500"
                      style={{ left: `calc(${x(b.planned_end)}% + 6px)` }}>{b.pct}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 flex gap-4 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3 rounded bg-slate-200 border border-slate-300" />Planned</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3 rounded bg-indigo-600" />Actual progress</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3 bg-amber-100 border-x border-amber-300" />Holiday</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3 bg-indigo-100 border-x border-indigo-300" />Exam</span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================ Coverage reports ============================ */
export function CoverageReportsPage() {
  const REPORTS = [
    { key: "pending", title: "Pending Topics", desc: "Every topic yet to be covered, ordered by planned window.", icon: ListChecks },
    { key: "delay", title: "Delay Report", desc: "Topics past their planned window, with teachers and reasons.", icon: Clock },
    { key: "teacher", title: "Teacher-wise Progress", desc: "Coverage percentage and delayed topics per teacher.", icon: Users2 },
    { key: "certificate", title: "Term-end Coverage Certificate", desc: "Grade × subject coverage summary for the term record.", icon: FileText },
  ];
  const [active, setActive] = useState("pending");
  const { data, isLoading } = useQuery({
    queryKey: ["coverage-report", active],
    queryFn: () => api<any>(`/reports/coverage/${active}`, { port: PY_PORT }),
  });
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title="Coverage reports" description="Export any coverage report as Excel or print-ready PDF." />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {REPORTS.map((r) => (
          <button key={r.key} onClick={() => setActive(r.key)}
            className={cn("rounded-2xl border p-4 text-left transition-all",
              active === r.key ? "border-indigo-300 bg-indigo-50/50 shadow-sm" : "border-slate-100 bg-white hover:border-indigo-200")}>
            <r.icon className={cn("h-5 w-5", active === r.key ? "text-indigo-600" : "text-slate-400")} />
            <p className="mt-2 text-[13.5px] font-bold text-slate-800">{r.title}</p>
            <p className="text-[11.5px] text-slate-400 mt-0.5 leading-snug">{r.desc}</p>
          </button>
        ))}
      </div>
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-3">
          <h3 className="text-[14px] font-semibold text-slate-800">{data?.title || "Report"}</h3>
          <span className="text-[12px] text-slate-400">{isLoading ? "loading…" : `${(data?.rows || []).length} rows`}</span>
          <div className="ml-auto flex gap-2">
            <button onClick={() => downloadFromUrl(`/reports/coverage/${active}?format=xlsx`, 8000, `coverage-${active}.xlsx`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[12px] font-semibold hover:bg-emerald-100">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
            </button>
            <button onClick={() => downloadFromUrl(`/reports/coverage/${active}?format=pdf`, 8000, `coverage-${active}.pdf`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[12px] font-semibold hover:bg-red-100">
              <FileText className="h-3.5 w-3.5" /> PDF
            </button>
          </div>
        </div>
        <div className="overflow-x-auto learnx-scroll max-h-[520px] overflow-y-auto">
          {isLoading ? <div className="p-5 space-y-2">{[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-6 w-full" />)}</div> : (
            <table className="w-full text-[12.5px]">
              <thead className="sticky top-0">
                <tr className="bg-slate-50 border-b border-slate-100 text-left">
                  {active === "teacher" ? ["Teacher", "Classes", "Topics", "Completed", "Delayed", "Coverage %"]
                    : active === "certificate" ? ["Grade", "Subject", "Topics", "Completed", "Delayed", "Coverage %"]
                    : ["Grade", "Section", "Subject", "Chapter", "Topic", "Planned end", "Periods", "Status", "Teacher"].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(data?.rows || []).slice(0, 200).map((r: any, i: number) => (
                  <tr key={i} className="border-b border-slate-50">
                    {active === "teacher" ? (
                      <>
                        <td className="px-4 py-2 font-semibold text-slate-800">{r.teacher}</td>
                        <td className="px-4 py-2 text-slate-500 max-w-[220px] truncate">{r.classes}</td>
                        <td className="px-4 py-2 tabular-nums">{r.topics}</td>
                        <td className="px-4 py-2 tabular-nums">{r.completed}</td>
                        <td className="px-4 py-2 tabular-nums text-red-600">{r.delayed}</td>
                        <td className="px-4 py-2 font-bold tabular-nums">{r.pct}%</td>
                      </>
                    ) : active === "certificate" ? (
                      <>
                        <td className="px-4 py-2 font-semibold text-slate-800">{r.grade}</td>
                        <td className="px-4 py-2">{r.subject}</td>
                        <td className="px-4 py-2 tabular-nums">{r.topics}</td>
                        <td className="px-4 py-2 tabular-nums">{r.completed}</td>
                        <td className="px-4 py-2 tabular-nums text-red-600">{r.delayed}</td>
                        <td className="px-4 py-2 font-bold tabular-nums">{r.pct}%</td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-2">{r.grade}</td>
                        <td className="px-4 py-2">{r.section?.replace(/^Grade \d+-/, "")}</td>
                        <td className="px-4 py-2">{r.subject}</td>
                        <td className="px-4 py-2 max-w-[200px] truncate" title={r.chapter}>{r.chapter}</td>
                        <td className="px-4 py-2 max-w-[240px] truncate" title={r.topic}>{r.topic}</td>
                        <td className="px-4 py-2 tabular-nums">{fmtDate(r.planned_end)}</td>
                        <td className="px-4 py-2 tabular-nums">{r.periods_used}/{r.planned_periods}</td>
                        <td className="px-4 py-2"><CoverageChip status={r.status} /></td>
                        <td className="px-4 py-2 text-slate-500">{r.teacher}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
