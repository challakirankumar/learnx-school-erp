"use client";
// Module B (Developer Handoff PDF): Curriculum Coverage & Syllabus Tracker —
// Executive Dashboard / Teacher Daily Update / HOD View / Timeline (Gantt) /
// Reports. One deterministic coverage formula across every view:
// coverage % = completed required topics ÷ total required topics × 100.
import * as React from "react";
import {
  CalendarCheck, Users, GanttChartSquare, FileDown, CheckCircle2, Minus, Plus,
  TrendingUp, AlertTriangle, Timer, Download,
} from "lucide-react";
import { api } from "@/lib/school/api";
import {
  Hero, Panel, KpiCard, TabBar, Button, StatusChip, Select, DataTable, Modal, Field, inputCls,
  EmptyState, Banner, LoadingSkeleton, ErrorState, useApi,
} from "../shared";

// Syllabus & Lessons lives here as a tab (it used to be a separate Academics card).
const SyllabusLessons = React.lazy(() => import("./academics").then(m => ({ default: m.SyllabusView })));

const TABS = [
  { key: "dashboard", label: "Executive Dashboard" },
  { key: "syllabus", label: "Syllabus & Lessons" },
  { key: "daily", label: "Teacher Daily Update" },
  { key: "hod", label: "HOD View" },
  { key: "timeline", label: "Timeline / Gantt" },
  { key: "reports", label: "Reports" },
];

export function CurriculumCoverageView({ initialTab }: { initialTab?: string }) {
  const [tab, setTab] = React.useState(initialTab && TABS.some(t => t.key === initialTab) ? initialTab : "dashboard");
  const switchTab = (k: string) => setTab(k);
  return (
    <div className="space-y-4">
      <Hero title="Curriculum Coverage & Syllabus Tracker" subtitle="Planned vs covered topics · pace and delay detection · HOD summary · timeline and export" icon={GanttChartSquare} />
      <TabBar tabs={TABS} value={tab} onChange={switchTab} />
      {tab === "dashboard" && <ExecutiveDashboard />}
      {tab === "syllabus" && <React.Suspense fallback={<LoadingSkeleton rows={6} />}><SyllabusLessons /></React.Suspense>}
      {tab === "daily" && <TeacherDailyUpdate />}
      {tab === "hod" && <HodView />}
      {tab === "timeline" && <TimelineView />}
      {tab === "reports" && <ReportsView />}
    </div>
  );
}

function heatColor(pct: number) {
  if (pct >= 80) return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (pct >= 60) return "bg-lime-100 text-lime-800 border-lime-200";
  if (pct >= 40) return "bg-amber-100 text-amber-800 border-amber-200";
  if (pct >= 20) return "bg-orange-100 text-orange-800 border-orange-200";
  return "bg-red-100 text-red-800 border-red-200";
}

/* ---------- Executive Dashboard ---------- */
function ExecutiveDashboard() {
  const q = useApi<any>("/api/curriculum/coverage/summary?term=Term%201");
  const [drill, setDrill] = React.useState<any>(null);
  const drillQ = useApi<any>(drill ? `/api/curriculum/hod-summary?term=Term%201&grade_id=${drill.grade_id}&subject_id=${drill.subject_id}` : null, [drill]);
  if (q.loading) return <LoadingSkeleton rows={6} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data;
  const grades = [...new Set<string>((d.heatmap || []).map((x: any) => x.grade as string))];
  const subjects = [...new Set<string>((d.heatmap || []).map((x: any) => x.subject as string))];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Overall coverage" value={`${d.overall.coverage}%`} context={`${d.overall.completed} of ${d.overall.topics_tracked} topic-sections completed`} icon={TrendingUp} />
        <KpiCard label="On track" value={d.overall.on_track} context="Completed or in progress" icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Delayed" value={d.overall.delayed} context="Behind plan or past target" icon={AlertTriangle} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="At risk" value={d.overall.at_risk} context="Flagged for re-teaching" icon={Timer} tone="bg-red-50 text-red-600" />
      </div>
      <Panel title="Grade × subject heatmap" subtitle="Click a cell to drill down into that grade + subject" >
        <div className="overflow-x-auto lx-scroll">
          <table className="min-w-[560px] text-left text-[12px]">
            <thead><tr className="border-b border-lx-border">
              <th className="px-2 py-2 text-[11px] font-semibold uppercase text-slate-400">Grade</th>
              {subjects.map(s => <th key={s} className="px-2 py-2 text-[11px] font-semibold uppercase text-slate-400">{s}</th>)}
            </tr></thead>
            <tbody>
              {grades.map(g => (
                <tr key={g} className="border-b border-lx-border/40">
                  <td className="px-2 py-2 font-semibold text-lx-navy">{g}</td>
                  {subjects.map(s => {
                    const cell = d.heatmap.find((x: any) => x.grade === g && x.subject === s);
                    return (
                      <td key={s} className="px-1.5 py-1.5">
                        {cell ? (
                          <button onClick={() => setDrill(cell)} className={`w-[76px] rounded-lg border px-2 py-1.5 text-center font-semibold transition-transform hover:scale-[1.04] ${heatColor(cell.coverage)}`}>
                            {cell.coverage}%
                            <span className="block text-[10px] font-normal opacity-75">{cell.completed}/{cell.total}</span>
                          </button>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 text-[11.5px] text-slate-400">{d.formula}</div>
      </Panel>
      <Panel title="Top delayed topics" subtitle="Earliest target dates still not completed">
        {d.top_delayed.length === 0 ? <EmptyState title="Nothing delayed" description="Every tracked topic is on schedule." icon={CheckCircle2} /> : (
          <DataTable rows={d.top_delayed} columns={[
            { key: "title", label: "Topic", render: r => <span><span className="block font-medium text-lx-navy">{r.title}</span><span className="block text-[11px] text-slate-400">{r.chapter} · {r.grade} {r.section} · {r.subject}</span></span> },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "target_end", label: "Target end", render: r => <span className="text-[12px]">{r.target_end}</span> },
            { key: "periods", label: "Periods", render: r => <span className="text-[12px]">{r.periods_used ?? 0} / {r.planned_periods}</span> },
            { key: "teacher", label: "Teacher", render: r => <span className="text-[12px] text-lx-ink">{r.teacher || "—"}</span> },
          ]} />
        )}
      </Panel>
      <Modal open={!!drill} onClose={() => setDrill(null)} wide eyebrow="Drill-down"
        title={drill ? `${drill.grade} · ${drill.subject} — section detail` : ""}>
        {drill && <div className="space-y-3">
          <Banner tone="info" title={`${drill.coverage}% coverage — ${drill.completed} of ${drill.total} topic-sections completed`}>Deterministic formula shared by the dashboard, HOD summary, timeline and exports.</Banner>
          <div className="rounded-xl border border-lx-border">
            <table className="w-full text-left text-[12px]">
              <thead><tr className="border-b border-lx-border text-[10.5px] uppercase text-slate-400"><th className="px-3 py-2">Section</th><th className="px-3 py-2">Topics</th><th className="px-3 py-2">Completed</th><th className="px-3 py-2">In progress</th><th className="px-3 py-2">Delayed</th><th className="px-3 py-2">Coverage</th></tr></thead>
              <tbody>
                {(drillQ.data?.summary || []).map((row: any) => (
                  <tr key={row.grade} className="border-b border-lx-border/40">
                    <td className="px-3 py-2 font-medium text-lx-navy">All {row.sections} sections</td>
                    <td className="px-3 py-2">{row.topic_count} topics × {row.sections}</td>
                    <td className="px-3 py-2 text-emerald-700">{row.completed}</td>
                    <td className="px-3 py-2">{row.in_progress}</td>
                    <td className="px-3 py-2 text-amber-700">{row.delayed}</td>
                    <td className="px-3 py-2 font-semibold text-lx-primary">{row.coverage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>}
      </Modal>
    </div>
  );
}

/* ---------- Teacher Daily Update ---------- */
function TeacherDailyUpdate() {
  const sectionsQ = useApi<any>("/api/curriculum/teacher/sections");
  const [sectionId, setSectionId] = React.useState<string>("");
  const todayQ = useApi<any>(sectionId ? `/api/curriculum/sections/${sectionId}/today` : null, [sectionId]);
  const [drafts, setDrafts] = React.useState<Record<number, { status: string; periods: number; remarks: string }>>({});
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");
  const sections = sectionsQ.data?.sections || [];
  React.useEffect(() => { if (!sectionId && sections.length) setSectionId(String(sections[0].id)); }, [sections, sectionId]);
  const topics = (todayQ.data?.topics || []).filter((t: any) => t.status !== "Completed" || true);

  const save = async (t: any) => {
    const d = drafts[t.id] || { status: t.status, periods: t.periods_used, remarks: t.remarks || "" };
    setBusy(true); setErr(""); setMsg("");
    try {
      await api("/api/curriculum/coverage-updates", { method: "POST", body: JSON.stringify({ topic_id: t.id, section_id: Number(sectionId), status: d.status, periods_used: d.periods, remarks: d.remarks }) });
      setMsg(`Saved “${t.title}” — ${d.status}. Coverage metrics recalculate immediately.`);
      todayQ.reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <Banner tone="info" title="Teachers update only their assigned sections and subjects">Status, periods used and remarks are validated and audited; duplicate submissions are safe (latest update wins).</Banner>
      <Panel title="Today's teaching" subtitle={todayQ.data ? `${todayQ.data.today.day} · ${todayQ.data.section.grade} ${todayQ.data.section.name} · ${todayQ.data.today.periods.length} periods scheduled` : "Select a section"}
        actions={sections.length > 0 ? <Select value={sectionId} onChange={setSectionId} options={sections.map((s: any) => ({ value: String(s.id), label: `${s.grade} · ${s.name} (${s.students} students)` }))} /> : undefined}>
        {todayQ.loading ? <LoadingSkeleton rows={4} /> : todayQ.error ? <ErrorState message={todayQ.error} onRetry={todayQ.reload} /> : !todayQ.data ? <EmptyState title="Select a section" description="Choose one of your assigned sections to see today's topics." icon={CalendarCheck} /> : topics.length === 0 ? (
          <EmptyState title="No tracked topics today" description="This grade has no syllabus topics in the active term for today's subjects, or the timetable has no periods today." icon={CalendarCheck} />
        ) : (
          <div className="space-y-2.5">
            {todayQ.data.today.periods.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {todayQ.data.today.periods.map((p: any) => (
                  <span key={p.period} className="rounded-lg border border-lx-border bg-white px-2.5 py-1 text-[11.5px] text-lx-navy">P{p.period} · {p.subject} <span className="text-slate-400">{p.start_time}</span></span>
                ))}
              </div>
            )}
            {topics.map((t: any) => {
              const d = drafts[t.id] || { status: t.status, periods: t.periods_used, remarks: t.remarks || "" };
              const setD = (patch: any) => setDrafts(prev => ({ ...prev, [t.id]: { ...d, ...patch } }));
              return (
                <div key={t.id} className={`rounded-xl border px-4 py-3 ${d.status === "Completed" ? "border-emerald-200 bg-emerald-50/40" : d.status === "Delayed" || d.status === "At Risk" ? "border-amber-200 bg-amber-50/40" : "border-lx-border bg-white"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold text-lx-navy">{t.title}</div>
                      <div className="text-[11.5px] text-slate-400">{t.subject} · {t.chapter} · planned {t.planned_periods} periods · target {t.target_start} → {t.target_end}{!t.in_window && " (outside window)"}</div>
                    </div>
                    <StatusChip status={d.status} />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-end gap-2.5">
                    <Field label="Status">
                      <Select value={d.status} onChange={v => setD({ status: v })} options={["Planned", "In Progress", "Completed", "At Risk", "Delayed"].map(x => ({ value: x, label: x }))} />
                    </Field>
                    <div>
                      <span className="mb-1 block text-[12.5px] font-medium text-lx-navy">Periods used</span>
                      <div className="flex items-center gap-1.5">
                        <Button variant="outline" size="sm" icon={Minus} onClick={() => setD({ periods: Math.max(0, d.periods - 1) })} aria-label="Decrease periods" />
                        <span className="w-10 rounded-lg border border-lx-border bg-white py-1.5 text-center text-[13px] font-semibold text-lx-navy">{d.periods}</span>
                        <Button variant="outline" size="sm" icon={Plus} onClick={() => setD({ periods: Math.min(99, d.periods + 1) })} aria-label="Increase periods" />
                        <span className="text-[11px] text-slate-400">of {t.planned_periods} planned</span>
                      </div>
                    </div>
                    <Field label="Remarks"><input className={inputCls + " w-64"} value={d.remarks || ""} onChange={e => setD({ remarks: e.target.value })} placeholder="Optional remarks" /></Field>
                    <Button size="sm" icon={CheckCircle2} disabled={busy} onClick={() => save(t)}>Save update</Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      {msg && <Banner tone="success" title={msg}>{null}</Banner>}
      {err && <Banner tone="danger" title={err}>{null}</Banner>}
    </div>
  );
}

/* ---------- HOD View ---------- */
function HodView() {
  const [grade, setGrade] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const q = useApi<any>(`/api/curriculum/hod-summary?term=Term%201${grade ? `&grade_id=${grade}` : ""}${subject ? `&subject_id=${subject}` : ""}`, [grade, subject]);
  const facets = useApi<any>("/api/curriculum/teacher/sections");
  const gradeOpts = [...new Set<string>((facets.data?.sections || []).map((s: any) => s.grade as string))]
    .map(g => ({ value: String((facets.data?.sections || []).find((s: any) => s.grade === g).grade_id), label: g }));
  return (
    <Panel title="Department summary" subtitle="By grade, subject and term — plan status uses one shared coverage formula"
      actions={<div className="flex items-center gap-2">
        <Select value={grade} onChange={setGrade} placeholder="All grades" options={gradeOpts} />
        <Select value={subject} onChange={setSubject} placeholder="All subjects" options={(facets.data?.subjects || []).map((s: any) => ({ value: String(s.id), label: s.name }))} />
      </div>}>
      {q.loading ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (q.data?.summary || []).length === 0 ? <EmptyState title="No tracked curriculum" description="No syllabus topics match these filters." icon={Users} /> : (
        <DataTable rows={q.data.summary} columns={[
          { key: "grade", label: "Grade", render: r => <span className="font-semibold text-lx-navy">{r.grade}</span> },
          { key: "subject", label: "Subject" },
          { key: "topic_count", label: "Topics", render: r => <span className="text-[12px]">{r.topic_count} × {r.sections} sections</span> },
          { key: "completed", label: "Completed", render: r => <span className="font-medium text-emerald-700">{r.completed}</span> },
          { key: "in_progress", label: "In progress", render: r => <span className="font-medium text-lx-primary">{r.in_progress}</span> },
          { key: "delayed", label: "Delayed", render: r => <span className="font-medium text-amber-700">{r.delayed}</span> },
          { key: "coverage", label: "Coverage", render: r => <span className="font-bold text-lx-navy">{r.coverage}%</span> },
          { key: "plan_status", label: "Plan status", render: r => <StatusChip status={r.plan_status} /> },
        ]} />
      )}
    </Panel>
  );
}

/* ---------- Timeline / Gantt ---------- */
function TimelineView() {
  const facets = useApi<any>("/api/curriculum/teacher/sections");
  const [grade, setGrade] = React.useState("8");
  const [subject, setSubject] = React.useState("1");
  const q = useApi<any>(`/api/curriculum/timeline?term=Term%201&grade_id=${grade}&subject_id=${subject}`, [grade, subject]);
  const rows = q.data?.timeline || [];
  const minDate = rows.length ? rows.map(r => r.target_start).sort()[0] : null;
  const maxDate = rows.length ? rows.map(r => r.target_end).sort().reverse()[0] : null;
  const span = minDate && maxDate ? Math.max(1, (new Date(maxDate).getTime() - new Date(minDate).getTime()) / 86400000) : 1;
  const pos = (d: string) => Math.max(0, Math.min(100, ((new Date(d).getTime() - new Date(minDate).getTime()) / 86400000 / span) * 100));
  const gradeOpts = [...new Set<string>((facets.data?.sections || []).map((s: any) => s.grade as string))]
    .map(g => ({ value: String((facets.data?.sections || []).find((s: any) => s.grade === g).grade_id), label: g }))
    .filter((g: any) => ["8", "9", "10", "11", "12"].includes(g.value));
  return (
    <Panel title="Planned vs actual timeline" subtitle="Term 1 · bars show planned windows, fill shows progress, red markers show slippage"
      actions={<div className="flex items-center gap-2">
        <Select value={grade} onChange={setGrade} options={gradeOpts} placeholder="Grade" />
        <Select value={subject} onChange={setSubject} options={(facets.data?.subjects || []).filter((s: any) => ["English", "Mathematics", "Science", "Social Studies"].includes(s.name)).map((s: any) => ({ value: String(s.id), label: s.name }))} placeholder="Subject" />
      </div>}>
      {q.loading ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : rows.length === 0 ? <EmptyState title="No topics" description="No tracked topics for this grade + subject." icon={GanttChartSquare} /> : (
        <div className="space-y-1.5">
          {rows.map(t => (
            <div key={t.id} className="flex items-center gap-3">
              <div className="w-44 shrink-0 truncate text-right">
                <div className="truncate text-[12px] font-medium text-lx-navy" title={t.title}>{t.title}</div>
                <div className="text-[10.5px] text-slate-400">{t.status === "Completed" ? `Completed ${t.completed_on}` : `Target ${t.target_end}`}</div>
              </div>
              <div className="relative h-6 flex-1 rounded-lg bg-slate-50">
                <div className={`absolute top-1 h-4 rounded-md ${t.status === "Completed" ? "bg-emerald-400" : t.status === "In Progress" ? "bg-lx-primary" : t.status === "Delayed" ? "bg-amber-400" : t.status === "At Risk" ? "bg-red-400" : "bg-slate-300"}`}
                  style={{ left: `${pos(t.target_start)}%`, width: `${Math.max(3, pos(t.target_end) - pos(t.target_start))}%` }} title={`${t.target_start} → ${t.target_end}`} />
                {t.slippage_days > 0 && <span className="absolute top-0.5 text-[10px] font-bold text-red-500" style={{ left: `${Math.min(96, pos(t.target_end))}%` }}>+{t.slippage_days}d</span>}
                {t.milestone && <span className="absolute -top-0.5 right-1 text-[9px] font-bold uppercase tracking-wide text-lx-primary">milestone</span>}
              </div>
              <div className="w-16 shrink-0 text-right text-[11px] text-slate-500">{t.periods_used ?? "—"}/{t.planned_periods}p</div>
            </div>
          ))}
          <div className="mt-2 flex flex-wrap gap-3 border-t border-lx-border pt-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded bg-emerald-400" />Completed</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded bg-lx-primary" />In progress</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded bg-amber-400" />Delayed</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded bg-slate-300" />Planned</span>
            <span className="text-red-500">+Nd = days of slippage past target end</span>
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ---------- Reports ---------- */
function ReportsView() {
  const facets = useApi<any>("/api/curriculum/teacher/sections");
  const [grade, setGrade] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const q = useApi<any>(`/api/curriculum/reports?term=Term%201${grade ? `&grade_id=${grade}` : ""}${subject ? `&subject_id=${subject}` : ""}`, [grade, subject]);
  const rows = q.data?.report || [];
  const downloadCsv = () => {
    if (!rows.length) return;
    const head = ["Grade", "Section", "Subject", "Chapter", "Topic", "Term", "Status", "Periods planned", "Periods used", "Target start", "Target end", "Last update", "Teacher"];
    const lines = rows.map((r: any) => [r.grade, r.section, r.subject, r.chapter, r.title, r.term, r.status, r.planned_periods, r.periods_used ?? "", r.target_start, r.target_end, r.update_date || "", r.teacher || ""].map(x => `"${String(x ?? "").replace(/"/g, '""')}"`).join(","));
    const csv = [head.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `curriculum-coverage-${q.data.filters.term}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
  };
  const gradeOpts = [...new Set<string>((facets.data?.sections || []).map((s: any) => s.grade as string))]
    .map(g => ({ value: String((facets.data?.sections || []).find((s: any) => s.grade === g).grade_id), label: g }));
  return (
    <Panel title="Coverage / pace / delay report" subtitle={`As-of snapshot · generated ${q.data?.generated_at?.replace("T", " ").slice(0, 16) || "…"} · filters preserved in export`}
      actions={<div className="flex items-center gap-2">
        <Select value={grade} onChange={setGrade} placeholder="All grades" options={gradeOpts} />
        <Select value={subject} onChange={setSubject} placeholder="All subjects" options={(facets.data?.subjects || []).map((s: any) => ({ value: String(s.id), label: s.name }))} />
        <Button size="sm" variant="outline" icon={Download} disabled={!rows.length} onClick={downloadCsv}>Export CSV</Button>
      </div>}>
      {q.loading ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : rows.length === 0 ? <EmptyState title="No rows" description="Adjust the filters to include tracked topics." icon={FileDown} /> : (
        <div className="lx-scroll max-h-[520px] overflow-y-auto">
          <DataTable rows={rows} columns={[
            { key: "grade", label: "Grade" },
            { key: "section", label: "Section" },
            { key: "subject", label: "Subject" },
            { key: "title", label: "Topic", render: r => <span><span className="block font-medium text-lx-navy">{r.title}</span><span className="block text-[11px] text-slate-400">{r.chapter}</span></span> },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "periods", label: "Periods", render: r => <span className="text-[12px]">{r.periods_used ?? 0}/{r.planned_periods}</span> },
            { key: "target", label: "Target", render: r => <span className="text-[11.5px] text-slate-500">{r.target_start} → {r.target_end}</span> },
            { key: "teacher", label: "Teacher", render: r => <span className="text-[12px]">{r.teacher || "—"}</span> },
          ]} />
        </div>
      )}
    </Panel>
  );
}
