"use client";
import { NLOC } from "@/lib/school/locale";
// Class Attendance — student register. Grade → section → mark → save live register →
// submit to HOD / Principal → rich A4 class report (print / PDF) + automatic parent
// alerts for absentees (previewable). AI: weather strip, risk bands, streaks, radar.
import * as React from "react";
import {
  CalendarCheck, Save, Send, FileText, Loader2, CheckCircle2, Flame, Brain, CloudSun, TrendingDown, TrendingUp,
  MessageSquare, Phone, Users, ChevronRight, AlertTriangle, Printer, Download, History, ShieldCheck, Eye,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import {
  KpiCard, Panel, Button, Modal, useApi, Banner, LoadingSkeleton, ErrorState, EmptyState, StatusChip,
} from "../shared";
import { DocPage, DocPreview } from "../doc-preview";
import {
  TODAY, MARKS, STUDENT_LABEL, RISK_TONE, WEATHER_TONE, MarkButtons, MarkChip, downloadCsv, ReportLetterhead, SignatureRow,
} from "./class-attendance";
import type { MarkKey } from "./class-attendance";

const fmtDay = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
const RISK_ORDER = ["critical", "at_risk", "watch", "good", "on_track", "new"];
const RISK_SHORT: Record<string, string> = { on_track: "On track", good: "Good", watch: "Watch", at_risk: "At risk", critical: "Critical", new: "New" };

export function StudentRegister({ prefill }: { prefill?: any } = {}) {
  const [date, setDate] = React.useState<string>(typeof prefill?.date === "string" ? prefill.date : TODAY());
  const ctx = useApi<any>(`/api/class-attendance/context?date=${date}`, [date]);
  const [gradeId, setGradeId] = React.useState<number>(0);
  const [sectionId, setSectionId] = React.useState<number>(prefill?.section_id ? Number(prefill.section_id) : 0);
  const [marks, setMarks] = React.useState<Record<number, { key: string; remark: string }>>({});
  const [busy, setBusy] = React.useState(false);
  const [savedAt, setSavedAt] = React.useState("");
  const [toast, setToast] = React.useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [submitOpen, setSubmitOpen] = React.useState(false);
  const [result, setResult] = React.useState<any>(null);
  const [report, setReport] = React.useState<any>(null);
  const [reportOpen, setReportOpen] = React.useState(false);

  // prefill section → select its grade once context arrives
  React.useEffect(() => {
    if (sectionId && !gradeId && ctx.data?.sections) {
      const s = (ctx.data.sections as any[]).find((x) => x.id === sectionId);
      if (s) setGradeId(s.grade_id);
    }
  }, [ctx.data, gradeId, sectionId]);

  const rosterQ = useApi<any>(sectionId ? `/api/class-attendance/roster?section_id=${sectionId}&date=${date}` : null, [sectionId, date]);
  React.useEffect(() => {
    if (rosterQ.data?.roster) {
      const m: Record<number, { key: string; remark: string }> = {};
      for (const r of rosterQ.data.roster) if (r.mark?.key) m[r.id] = { key: r.mark.key, remark: r.mark.remark || "" };
      setMarks(m);
      setResult(null);
    }
  }, [rosterQ.data]);

  const k = ctx.data?.kpis || {};
  const roster: any[] = rosterQ.data?.roster || [];
  const section = rosterQ.data?.section;
  const classStats = rosterQ.data?.class_stats;
  const session = rosterQ.data?.session;
  const submission = rosterQ.data?.submission;
  const grade = (ctx.data?.grades || []).find((g: any) => g.id === gradeId);
  const markedCount = Object.keys(marks).length;
  const counts = MARKS.reduce((acc, m) => { acc[m.key] = roster.filter((s) => marks[s.id]?.key === m.key).length; return acc; }, {} as Record<string, number>);
  const absenteeCount = counts.absent + counts.half_day;

  const setMark = (id: number, mk: MarkKey | null, remark?: string) => {
    setMarks((prev) => {
      const next = { ...prev };
      if (mk === null) delete next[id];
      else next[id] = { key: mk, remark: remark !== undefined ? remark : (prev[id]?.remark || "") };
      return next;
    });
  };
  const markAllPresent = () => {
    const next: Record<number, { key: string; remark: string }> = {};
    for (const s of roster) next[s.id] = { key: "present", remark: "" };
    setMarks(next);
  };
  const records = () => roster.filter((s) => marks[s.id]).map((s) => ({ student_id: s.id, status: STUDENT_LABEL[marks[s.id].key], remark: marks[s.id].remark || undefined }));

  const saveLive = async () => {
    if (!sectionId || !markedCount) return;
    setBusy(true);
    try {
      const res = await api<any>("/api/class-attendance/save", { method: "POST", body: JSON.stringify({ section_id: sectionId, date, records: records() }) });
      setSavedAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
      setToast({ tone: "success", text: `Live register saved (${res.counts.present} present · ${res.counts.absent} absent · ${res.counts.half_day} half day · ${res.counts.leave} leave) — return anytime to continue.` });
      rosterQ.reload();
    } catch (e: any) {
      setToast({ tone: "danger", text: e.message || "Save failed" });
    } finally { setBusy(false); }
  };

  const openReport = async () => {
    try {
      const d = await api<any>(`/api/class-attendance/report?section_id=${sectionId}&date=${date}`);
      setReport(d); setReportOpen(true);
    } catch (e: any) { setToast({ tone: "danger", text: e.message || "Could not load report" }); }
  };

  const downloadRegisterCsv = async () => {
    try {
      const d = await api<any>(`/api/class-attendance/report?section_id=${sectionId}&date=${date}`);
      const rows: (string | number | null)[][] = [["Roll", "Student", "Admission No", "Status", "Till-date %", "Class avg %", "Guardian", "Phone", "Remark"]];
      for (const r of d.roster || [])
        rows.push([r.roll_no, r.name, r.admission_no, r.status_label || "Not marked", r.stats?.rate ?? "", d.class_avg_till_date ?? "", r.guardian_name || "", r.guardian_phone || "", r.remark || ""]);
      downloadCsv(`class-register-${d.section?.grade}-${d.section?.name}-${d.date}.csv`, rows);
    } catch (e: any) { setToast({ tone: "danger", text: e.message || "CSV export failed" }); }
  };

  const doSubmit = async (approverIds: number[]) => {
    setBusy(true);
    try {
      const res = await api<any>("/api/class-attendance/submit", {
        method: "POST",
        body: JSON.stringify({ section_id: sectionId, date, records: records(), submit_to: approverIds.length ? approverIds : undefined }),
      });
      setResult(res);
      setSubmitOpen(false);
      rosterQ.reload();
      setToast({
        tone: "success",
        text: `Register submitted to ${res.notified.map((a: any) => `${a.name} (${a.role})`).join(", ")}. ${res.parent_messages.length} parent alert(s) dispatched for absentees — preview below.`,
      });
      const d = await api<any>(`/api/class-attendance/report?section_id=${sectionId}&date=${date}`);
      setReport(d); setReportOpen(true);
    } catch (e: any) {
      setToast({ tone: "danger", text: e.message || "Submit failed" });
    } finally { setBusy(false); }
  };

  if (ctx.loading) return <LoadingSkeleton rows={6} />;
  if (ctx.error) return <ErrorState message={ctx.error} onRetry={ctx.reload} />;

  const todayStatus = (sid: number) => (ctx.data?.today_sessions || []).find((t: any) => t.section_id === sid);
  const lastMarked = (sid: number) => (ctx.data?.last_marked || []).find((t: any) => t.section_id === sid)?.d;

  return (
    <div className="space-y-4">
      {toast && <Banner tone={toast.tone}>{toast.text}</Banner>}
      {toast && <ToastClear onDone={() => setToast(null)} />}

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Registers submitted today" value={`${k.sections_submitted ?? 0} / ${k.sections_total ?? 0}`} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" context={`${k.sections_pending ?? 0} section(s) pending`} />
        <KpiCard label="Active students" value={k.students ?? "—"} icon={Users} />
        <KpiCard label="Staff marked today" value={k.staff_marked_today ?? 0} icon={CalendarCheck} tone="bg-cyan-50 text-cyan-700" context={`of ${k.staff_total ?? 0} employees`} />
        <KpiCard label="Academic year" value={ctx.data?.academic_year?.name || "—"} icon={History} tone="bg-violet-50 text-lx-ai" context={`AY ${ctx.data?.academic_year?.start_date} → ${ctx.data?.academic_year?.end_date}`} />
      </div>

      {/* selection panel */}
      <Panel title="Daily live register" subtitle="Pick the date, grade and section — registers already submitted today show a green tick"
        actions={
          <label className="flex items-center gap-2 text-[12px] font-medium text-slate-500">
            Date
            <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setResult(null); }}
              className="h-9 rounded-lg border border-lx-border bg-white px-3 text-[13px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none" />
          </label>
        }>
        <div className="flex flex-wrap items-center gap-1.5">
          {(ctx.data?.grades || []).map((g: any) => (
            <button key={g.id} onClick={() => setGradeId(g.id === gradeId ? 0 : g.id)}
              className={cn("rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all", gradeId === g.id ? "bg-lx-primary text-white shadow-sm" : "border border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>
              {g.name}
            </button>
          ))}
        </div>
        {gradeId ? (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {(grade?.sections || []).map((s: any) => {
              const ts = todayStatus(s.id);
              const active = sectionId === s.id;
              return (
                <button key={s.id} onClick={() => setSectionId(s.id)}
                  className={cn("group rounded-xl border p-3 text-left transition-all", active ? "border-lx-primary bg-lx-selected shadow-sm" : "border-lx-border bg-white hover:border-[#B9C8EA] hover:shadow-sm")}>
                  <div className="flex items-center justify-between">
                    <span className="text-[13.5px] font-bold text-lx-navy">Section {s.name}</span>
                    {ts?.status === "SUBMITTED" ? <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-600" title="Submitted today"><CheckCircle2 className="h-3.5 w-3.5" /></span>
                      : ts?.status === "DRAFT" ? <span className="h-2.5 w-2.5 rounded-full bg-amber-400" title="Draft saved today" />
                        : <span className="h-2.5 w-2.5 rounded-full bg-slate-200" title="Not marked today" />}
                  </div>
                  <div className="mt-1 text-[11.5px] text-slate-500">{s.students} students · {s.class_teacher || "No class teacher"}</div>
                  <div className="text-[10.5px] text-slate-400">{ts ? `Today: ${ts.status}` : `Last marked: ${lastMarked(s.id) || "never"}`}</div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-dashed border-lx-border bg-lx-soft/50 px-4 py-6 text-center text-[13px] text-lx-ink">
            Pick a grade to see its sections, their live status for {fmtDay(date)} and class teachers.
          </div>
        )}
      </Panel>

      {/* roster + AI rail */}
      {!!sectionId && rosterQ.error && <ErrorState message={rosterQ.error} onRetry={rosterQ.reload} />}
      {!!sectionId && rosterQ.loading && <LoadingSkeleton rows={7} />}
      {!!sectionId && !rosterQ.loading && rosterQ.data && (
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            {submission && (
              <Banner tone="info" title={`Register submitted — ${submission.submitted_at?.slice(0, 16).replace("T", " ")} by ${submission.submitted_by_name}${submission.corrected ? " (corrected)" : ""}`}>
                Editing and submitting again issues a <b>corrected register</b> to the approvers. Parent alerts are never duplicated for the same student and date.
              </Banner>
            )}
            {!submission && session && (
              <Banner tone="warn" title="Draft register found">
                A draft was saved for this section and date — continue marking and submit to the HOD / Principal to make it official.
              </Banner>
            )}
            {result && (
              <Panel title="Submission complete" subtitle={`Session #${result.session_id} · ${result.corrected ? "Corrected resubmission" : "New submission"}`}
                actions={<Button size="sm" variant="outline" icon={Printer} onClick={() => setReportOpen(true)}>Open report</Button>}>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {[["Present", result.counts.present, "text-emerald-600"], ["Absent", result.counts.absent, "text-red-600"], ["Half day", result.counts.half_day, "text-slate-600"], ["Leave", result.counts.leave, "text-violet-600"], ["Late", result.counts.late, "text-amber-600"]].map(([l, v, c]) => (
                    <div key={l as string} className="rounded-xl border border-lx-border bg-white px-3 py-2 text-center">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{l}</div>
                      <div className={cn("text-[17px] font-bold", c as string)}>{v as number}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {result.notified?.map((a: any) => <StatusChip key={a.id} status={`${a.name} · ${a.role} notified`} />)}
                </div>
              </Panel>
            )}

            <Panel title={<span>{section?.grade} · Section {section?.name} — {fmtDay(date)}</span>}
              subtitle={`${roster.length} students · Class teacher: ${section?.class_teacher || "—"} · ${rosterQ.data?.weekday || ""}`}
              actions={
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={markAllPresent}>All present</Button>
                  <Button size="sm" variant="outline" icon={Download} onClick={downloadRegisterCsv}>CSV</Button>
                  <Button size="sm" variant="outline" icon={FileText} onClick={openReport}>Report</Button>
                </div>
              }>
              <div className="max-h-[540px] overflow-y-auto lx-scroll">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#E5EAF3]">
                    <tr className="text-left text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                      <th className="px-2 py-2">Roll</th>
                      <th className="px-2 py-2">Student</th>
                      <th className="px-2 py-2">Till-date attendance</th>
                      <th className="px-2 py-2 text-right">Mark</th>
                      <th className="px-2 py-2 w-[150px]">Remark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((s) => {
                      const mk = marks[s.id]?.key || null;
                      const rate = s.stats?.rate;
                      return (
                        <tr key={s.id} className={cn("border-b border-slate-50 last:border-0", mk === "absent" && "bg-red-50/40", mk === "half_day" && "bg-slate-50/60")}>
                          <td className="px-2 py-1.5 text-[11.5px] tabular-nums text-slate-400">{s.roll_no}</td>
                          <td className="px-2 py-1.5">
                            <div className="text-[13px] font-semibold leading-tight text-lx-navy">{s.name}</div>
                            <div className="text-[10.5px] text-slate-400">{s.admission_no}{s.guardian_phone ? ` · ${s.guardian_phone}` : ""}</div>
                          </td>
                          <td className="px-2 py-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={cn("text-[12px] font-bold tabular-nums", rate === null ? "text-slate-300" : rate < 75 ? "text-red-600" : rate < 90 ? "text-amber-600" : "text-emerald-600")}>
                                {rate === null ? "—" : `${rate}%`}
                              </span>
                              <span className={cn("rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide", RISK_TONE[s.risk?.level] || RISK_TONE.new)}>{RISK_SHORT[s.risk?.level] || "New"}</span>
                              {(s.last5 || []).map((d2: string, i: number) => (
                                <span key={i} className={cn("inline-flex h-4 min-w-[18px] items-center justify-center rounded px-0.5 text-[8.5px] font-bold text-white",
                                  d2 === "P" ? "bg-emerald-500" : d2 === "A" ? "bg-red-500" : d2 === "HD" ? "bg-slate-400" : d2 === "L" ? "bg-amber-500" : "bg-violet-500")}>{d2}</span>
                              ))}
                              {s.stats?.current_streak >= 5 && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-orange-500" title={`${s.stats.current_streak}-day present streak`}>
                                  <Flame className="h-3 w-3" />{s.stats.current_streak}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <div className="flex justify-end"><MarkButtons value={mk} onChange={(v) => setMark(s.id, v)} /></div>
                          </td>
                          <td className="px-2 py-1.5">
                            {mk && mk !== "present" ? (
                              <input value={marks[s.id]?.remark || ""} onChange={(e) => setMark(s.id, mk as MarkKey, e.target.value)}
                                placeholder="reason / note…" className="h-8 w-full rounded-lg border border-lx-border bg-white px-2 text-[11.5px] focus:border-lx-primary focus:outline-none" />
                            ) : <span className="text-[11px] text-slate-300">{mk ? "—" : "not marked"}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {/* live bar */}
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-lx-soft/60 px-3 py-2.5">
                <span className="text-[12px] font-semibold text-lx-ink">{markedCount} / {roster.length} marked</span>
                {MARKS.map((m) => (
                  <span key={m.key} className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", mkTone(m.key))}>
                    {m.short}: <b className="tabular-nums">{counts[m.key]}</b>
                  </span>
                ))}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  {savedAt && <span className="text-[11px] text-slate-400">draft saved {savedAt}</span>}
                  <Button size="sm" variant="outline" icon={busy ? Loader2 : Save} disabled={busy || !markedCount} onClick={saveLive}>Save live register</Button>
                  <Button size="sm" icon={busy ? Loader2 : Send} disabled={busy || !markedCount} onClick={() => setSubmitOpen(true)}>Submit to HOD / Principal</Button>
                </div>
              </div>
            </Panel>
          </div>

          {/* AI rail */}
          <div className="space-y-4">
            <Panel title="Attendance weather" subtitle={`Last 5 register days · ${section?.grade}·${section?.name}`}>
              <div className="flex gap-2">
                {(classStats?.weather_strip || []).map((w: any, i: number) => (
                  <div key={i} className={cn("flex-1 rounded-xl border px-2 py-2 text-center", WEATHER_TONE[w.weather?.tone] || WEATHER_TONE.slate)}>
                    <div className="text-[15px] leading-none">{w.weather?.icon}</div>
                    <div className="mt-1 text-[10px] font-bold tabular-nums">{w.rate === null ? "—" : `${w.rate}%`}</div>
                    <div className="text-[9px] opacity-70">{fmtDay(w.date)}</div>
                  </div>
                ))}
                {!(classStats?.weather_strip || []).length && <div className="w-full py-3 text-center text-[12px] text-slate-400">No registers yet</div>}
              </div>
              <div className="mt-3 space-y-1.5 text-[12px] text-lx-ink">
                <div className="flex justify-between"><span className="text-slate-500">Class average (till date)</span><b>{classStats?.avg_rate === null || classStats?.avg_rate === undefined ? "—" : `${classStats.avg_rate}%`}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">Weakest weekday</span><b>{classStats?.weakest_weekday ? `${classStats.weakest_weekday.weekday} (${classStats.weakest_weekday.rate}%)` : "—"}</b></div>
              </div>
            </Panel>

            <Panel title="Risk distribution" subtitle="CBSE board eligibility line: 75%">
              <div className="flex h-3 w-full overflow-hidden rounded-full">
                {RISK_ORDER.map((lv) => {
                  const n = classStats?.risk_distribution?.[lv] || 0;
                  const w = roster.length ? (n / roster.length) * 100 : 0;
                  const bg = { critical: "bg-red-500", at_risk: "bg-orange-500", watch: "bg-amber-400", good: "bg-lime-500", on_track: "bg-emerald-500", new: "bg-slate-300" }[lv]!;
                  return n ? <div key={lv} className={bg} style={{ width: `${w}%` }} title={`${RISK_SHORT[lv]}: ${n}`} /> : null;
                })}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                {RISK_ORDER.filter((lv) => (classStats?.risk_distribution?.[lv] || 0) > 0).map((lv) => (
                  <div key={lv} className="flex items-center gap-1.5 text-[11.5px] text-lx-ink">
                    <span className={cn("h-2.5 w-2.5 rounded-full", { critical: "bg-red-500", at_risk: "bg-orange-500", watch: "bg-amber-400", good: "bg-lime-500", on_track: "bg-emerald-500", new: "bg-slate-300" }[lv])} />
                    {RISK_SHORT[lv]} <b className="ml-auto tabular-nums">{classStats.risk_distribution[lv]}</b>
                  </div>
                ))}
              </div>
            </Panel>

            {(classStats?.top_streaks || []).length > 0 && (
              <Panel title="Streak leaders" subtitle="Consecutive present days">
                <div className="space-y-1.5">
                  {classStats.top_streaks.map((s: any, i: number) => (
                    <div key={s.id} className="flex items-center gap-2 text-[12.5px]">
                      <span className="w-4 text-[10.5px] font-bold text-slate-400">{i + 1}</span>
                      <span className="font-semibold text-lx-navy">{s.name}</span>
                      <span className="text-[11px] text-slate-400">#{s.roll_no}</span>
                      <span className="ml-auto inline-flex items-center gap-0.5 text-[11.5px] font-bold text-orange-500"><Flame className="h-3.5 w-3.5" />{s.streak}d</span>
                      <span className="text-[11.5px] font-semibold tabular-nums text-emerald-600">{s.rate}%</span>
                    </div>
                  ))}
                </div>
              </Panel>
            )}

            <Panel title={<span className="inline-flex items-center gap-1.5"><Brain className="h-4 w-4 text-lx-ai" /> AI Pattern Radar</span>}
              subtitle="Detected while you mark — act early">
              {(classStats?.radar_findings || []).length ? (
                <div className="space-y-2.5">
                  {classStats.radar_findings.map((f: any) => (
                    <div key={f.id} className="rounded-xl border border-violet-100 bg-violet-50/50 p-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[12.5px] font-bold text-lx-navy">{f.name}</span>
                        <span className="text-[10.5px] text-slate-400">#{f.roll_no}</span>
                        <span className={cn("ml-auto text-[11.5px] font-bold tabular-nums", f.rate < 75 ? "text-red-600" : "text-amber-600")}>{f.rate}%</span>
                      </div>
                      <ul className="mt-1.5 space-y-1">
                        {f.patterns.map((p: any, i: number) => (
                          <li key={i} className="flex items-start gap-1.5 text-[11.5px] leading-snug text-violet-900">
                            {p.kind === "trend" ? (p.text.startsWith("Slipping") ? <TrendingDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" /> : <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />)
                              : p.kind === "weekday" ? <CalendarCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                                : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" />}
                            {p.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : <div className="py-4 text-center text-[12px] text-slate-400">No patterns yet — appears once students have ~8+ recorded days.</div>}
            </Panel>
          </div>
        </div>
      )}

      {/* parent alerts (preview) */}
      {(result?.parent_messages?.length || report?.parent_messages?.length) ? (
        <Panel title={<span className="inline-flex items-center gap-1.5"><MessageSquare className="h-4 w-4 text-lx-primary" /> Parent alerts dispatched ({(result?.parent_messages || report?.parent_messages).length})</span>}
          subtitle={`Automatic SMS to guardians of students marked absent / half day on ${fmtDay(date)} — preview the exact message each parent received`}>
          <div className="space-y-2.5">
            {(result?.parent_messages || report?.parent_messages).map((m: any) => (
              <details key={m.id} className="group rounded-xl border border-lx-border bg-white" open={false}>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3.5 py-2.5 text-[12.5px]">
                  <span className="font-bold text-lx-navy">{m.student_name}</span>
                  <StatusChip status={m.title?.includes("half day") ? "Half day" : "Absent"} />
                  <span className="text-slate-500">{m.guardian_name || "Guardian"}</span>
                  {m.guardian_phone && <span className="inline-flex items-center gap-1 text-[11.5px] text-slate-400"><Phone className="h-3 w-3" />{m.guardian_phone}</span>}
                  <span className="ml-auto text-[11px] text-slate-400 group-open:hidden">preview ▾</span>
                </summary>
                <div className="border-t border-lx-border bg-lx-soft/40 px-4 py-3">
                  <pre className="whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-lx-ink">{m.message}</pre>
                  {m.view_url ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-[#D7DFED] bg-white px-3 py-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#172B55]">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#3048B8]" /> Secure parent link
                      </span>
                      <code className="max-w-[280px] truncate rounded bg-[#F4F6FB] px-2 py-0.5 text-[10.5px] text-slate-500" title={m.view_url}>…/alerts/{String(m.view_token || "").slice(0, 10)}…</code>
                      <button
                        onClick={() => { navigator.clipboard?.writeText(m.view_url).then(() => setToast({ tone: "success", text: "Secure parent link copied — the guardian can open it to view and print the full record." })); }}
                        className="rounded-lg border border-[#D7DFED] px-2.5 py-1 text-[11px] font-semibold text-[#3048B8] hover:bg-[#EEF2FF]">Copy link</button>
                      <a href={m.view_url} target="_blank" rel="noreferrer"
                        className="rounded-lg border border-[#D7DFED] px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-[#F4F6FB]">Open ↗</a>
                      <span className="text-[10.5px] text-slate-400">included in the SMS/email · Clerk-verified sign-in</span>
                    </div>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <StatusChip status={`SMS · ${m.status}`} /> sent {String(m.sent_at || "").replace("T", " ").slice(0, 16)}
                    {m.viewed_at ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-600"><Eye className="h-3 w-3" /> opened by parent {String(m.viewed_at).replace("T", " ").slice(0, 16)}</span> : null}
                  </div>
                </div>
              </details>
            ))}
          </div>
        </Panel>
      ) : null}

      {/* recent submissions */}
      {(ctx.data?.recent_submissions || []).length > 0 && (
        <Panel title="Recent register submissions" subtitle="Across all classes — the live audit trail">
          <div className="overflow-x-auto lx-scroll">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-left text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                  <th className="px-2 py-1.5">Class</th><th className="px-2 py-1.5">Date</th><th className="px-2 py-1.5">Submitted by</th>
                  <th className="px-2 py-1.5">At</th><th className="px-2 py-1.5">Parent alerts</th><th className="px-2 py-1.5">Type</th><th className="px-2 py-1.5"></th>
                </tr>
              </thead>
              <tbody>
                {ctx.data.recent_submissions.map((s: any) => (
                  <tr key={s.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-2 py-1.5"><span className="font-semibold text-lx-navy">{s.grade} · {s.section}</span></td>
                    <td className="px-2 py-1.5 text-lx-ink">{s.register_date}</td>
                    <td className="px-2 py-1.5 text-lx-ink">{s.submitted_by_name}</td>
                    <td className="px-2 py-1.5 text-slate-500">{String(s.submitted_at || "").slice(0, 16).replace("T", " ")}</td>
                    <td className="px-2 py-1.5"><span className="font-semibold tabular-nums text-lx-primary">{s.parent_messages}</span></td>
                    <td className="px-2 py-1.5">{s.corrected ? <StatusChip status="Corrected" /> : <StatusChip status="Original" />}</td>
                    <td className="px-2 py-1.5 text-right">
                      <button className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-lx-primary hover:underline"
                        onClick={() => { setSectionId(s.section_id); setDate(s.register_date); }}>
                        open <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* submit modal */}
      <SubmitModal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        approvers={ctx.data?.approvers || []}
        sectionLabel={section ? `${section.grade} · Section ${section.name}` : ""}
        date={date}
        counts={counts}
        marked={markedCount}
        total={roster.length}
        absentees={absenteeCount}
        busy={busy}
        onConfirm={doSubmit}
      />

      {/* printable report */}
      <DocPreview open={reportOpen} onClose={() => setReportOpen(false)}
        title={`Daily Class Register — ${report?.section?.grade} · ${report?.section?.name} · ${report?.date}`}
        meta={[`${report?.weekday || ""} ${report?.date || ""}`, report?.register ? `Register ${report.register.status}` : "Not submitted", `${report?.counts?.present ?? 0} present · ${report?.counts?.absent ?? 0} absent`]}
        pages={report ? buildStudentReportPages(report) : []}
        footerNote="Print / Save as PDF prints ONLY this register report — no menus, no app chrome." />
    </div>
  );
}

function mkTone(key: string) {
  return { present: "bg-emerald-50 text-emerald-700 border-emerald-200", absent: "bg-red-50 text-red-700 border-red-200", half_day: "bg-slate-100 text-slate-700 border-slate-300", late: "bg-amber-50 text-amber-700 border-amber-200", leave: "bg-violet-50 text-violet-700 border-violet-200" }[key] || "";
}

function ToastClear({ onDone }: { onDone: () => void }) {
  React.useEffect(() => { const t = setTimeout(onDone, 9000); return () => clearTimeout(t); }, [onDone]);
  return null;
}

/* ---------- submit confirmation ---------- */
function SubmitModal({ open, onClose, approvers, sectionLabel, date, counts, marked, total, absentees, busy, onConfirm }:
  { open: boolean; onClose: () => void; approvers: any[]; sectionLabel: string; date: string; counts: Record<string, number>; marked: number; total: number; absentees: number; busy: boolean; onConfirm: (ids: number[]) => void }) {
  const [sel, setSel] = React.useState<number[]>([]);
  React.useEffect(() => { if (open) setSel(approvers.map((a) => a.id)); }, [open, approvers]);
  return (
    <Modal open={open} onClose={onClose} title="Submit register to HOD / Principal" eyebrow={`${sectionLabel} · ${date}`}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11.5px] text-slate-500">{marked} of {total} students marked{absentees ? ` · ${absentees} parent alert(s) will be sent` : ""}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button size="sm" icon={busy ? Loader2 : Send} disabled={busy} onClick={() => onConfirm(sel)}>Submit register</Button>
          </div>
        </div>
      }>
      <div className="space-y-3">
        <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3.5 py-3 text-[12.5px] leading-relaxed text-lx-ink">
          On submit: the register becomes official, the selected approvers get an in-app notification with the full counts,
          and every student marked <b>Absent</b> or <b>Half day</b> triggers an automatic SMS to their guardian with the
          absence details and their attendance record till date. You can preview every message right after.
        </div>
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Send to</div>
          {approvers.length ? approvers.map((a) => {
            const on = sel.includes(a.id);
            return (
              <button key={a.id} onClick={() => setSel((s) => (on ? s.filter((x) => x !== a.id) : [...s, a.id]))}
                className={cn("flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all", on ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white")}>
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-md border", on ? "border-lx-primary bg-lx-primary text-white" : "border-slate-300")}>
                  {on && <CheckCircle2 className="h-3.5 w-3.5" />}
                </span>
                <span className="text-[13px] font-semibold text-lx-navy">{a.name}</span>
                <StatusChip status={a.role} />
              </button>
            );
          }) : <div className="rounded-xl border border-dashed border-lx-border px-3 py-3 text-center text-[12px] text-slate-400">No HOD / Principal users — the register will still be recorded.</div>}
        </div>
      </div>
    </Modal>
  );
}

/* ---------- printable A4 report ---------- */
function buildStudentReportPages(d: any) {
  const groups: { key: string; label: string }[] = [
    { key: "present", label: "Present" }, { key: "absent", label: "Absent" }, { key: "half_day", label: "Half day" },
    { key: "late", label: "Late" }, { key: "leave", label: "Leave" }, { key: "not_marked", label: "Not marked" },
  ];
  const c = d.counts || {};
  return [
    <DocPage key="reg">
      <ReportLetterhead school={d.school} right={<><div className="font-bold text-[#172B55]">DAILY CLASS ATTENDANCE REGISTER</div><div>{d.weekday}, {d.date}</div><div>AY {d.academic_year?.name}</div></>} />
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[11.5px] text-slate-700 sm:grid-cols-2">
        {[["Class", `${d.section?.grade} · Section ${d.section?.name}`], ["Class teacher", d.section?.class_teacher || "—"],
        ["Register status", d.register ? `${d.register.status}${d.submission?.corrected ? " (corrected)" : ""}` : "Not submitted"],
        ["Marked by", d.register?.marked_by_name || "—"], ["Submitted at", d.submission?.submitted_at ? String(d.submission.submitted_at).slice(0, 16).replace("T", " ") : "—"],
        ["Class strength", String(d.roster?.length || 0)]].map(([l, v]) => (
          <div key={l} className="flex gap-2"><span className="w-32 shrink-0 font-semibold text-slate-500">{l}</span><span className="font-medium text-[#172B55]">{v}</span></div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2.5 lg:grid-cols-6">
        {[["Present", c.present, "text-emerald-700 bg-emerald-50"], ["Absent", c.absent, "text-red-700 bg-red-50"], ["Half day", c.half_day, "text-slate-700 bg-slate-100"],
        ["Late", c.late, "text-amber-700 bg-amber-50"], ["Leave", c.leave, "text-violet-700 bg-violet-50"], ["Not marked", c.not_marked, "text-slate-500 bg-slate-50"]].map(([l, v, cls]) => (
          <div key={l as string} className={cn("rounded-lg border border-slate-200 px-2.5 py-2 text-center", cls as string)}>
            <div className="text-[9.5px] font-bold uppercase tracking-wide opacity-70">{l}</div>
            <div className="text-[18px] font-black tabular-nums">{v as number}</div>
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] text-slate-600">
        <span className="rounded-lg bg-[#F8FAFE] px-2.5 py-1.5">Day attendance rate: <b>{d.day_rate === null ? "—" : `${d.day_rate}%`}</b></span>
        <span className="rounded-lg bg-[#F8FAFE] px-2.5 py-1.5">Class average till date: <b>{d.class_avg_till_date === null ? "—" : `${d.class_avg_till_date}%`}</b></span>
        <span className="rounded-lg bg-[#F8FAFE] px-2.5 py-1.5">Parent alerts sent: <b>{d.parent_messages?.length || 0}</b></span>
      </div>
      <div className="mt-4 space-y-3">
        {groups.filter((g) => d.roster.some((x: any) => (x.status || "not_marked") === g.key)).map((g) => (
          <div key={g.key}>
            <div className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
              {g.label} — {d.roster.filter((x: any) => (x.status || "not_marked") === g.key).length}
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#F1F4F9] text-[9.5px] uppercase tracking-wide text-slate-600">
                  <th className="border border-slate-200 px-2 py-1 text-left">Roll</th>
                  <th className="border border-slate-200 px-2 py-1 text-left">Student</th>
                  <th className="border border-slate-200 px-2 py-1 text-left">Admission No</th>
                  <th className="border border-slate-200 px-2 py-1 text-left">Status</th>
                  <th className="border border-slate-200 px-2 py-1 text-right">Till-date %</th>
                  <th className="border border-slate-200 px-2 py-1 text-left">Remark</th>
                </tr>
              </thead>
              <tbody>
                {d.roster.filter((x: any) => (x.status || "not_marked") === g.key).map((r: any) => (
                  <tr key={r.id}>
                    <td className="border border-slate-200 px-2 py-1 text-slate-500">{r.roll_no}</td>
                    <td className="border border-slate-200 px-2 py-1 font-semibold text-[#172B55]">{r.name}</td>
                    <td className="border border-slate-200 px-2 py-1 text-slate-600">{r.admission_no}</td>
                    <td className="border border-slate-200 px-2 py-1"><MarkChip k={r.status || "not_marked"} label={g.label} /></td>
                    <td className={cn("border border-slate-200 px-2 py-1 text-right font-bold tabular-nums", r.stats?.rate !== null && r.stats?.rate < 75 ? "text-red-600" : "text-[#172B55]")}>{r.stats?.rate ?? "—"}</td>
                    <td className="border border-slate-200 px-2 py-1 text-slate-600">{r.remark || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <div className="mt-3 rounded-lg bg-[#F8FAFE] p-2.5 text-[10.5px] leading-relaxed text-slate-600">
        Attendance % = (Present + Late + ½ × Half day) ÷ recorded days. CBSE board eligibility requires 75%. Students below the line are flagged red above.
      </div>
      <SignatureRow left="Class Teacher" mid="HOD" right="Principal" />
      <div className="mt-4 text-center text-[9px] text-slate-400">Computer-generated daily register · {d.school?.school_name} · generated {new Date().toLocaleString(NLOC())}</div>
    </DocPage>,
    ...(d.parent_messages?.length ? [
      <DocPage key="alerts">
        <ReportLetterhead school={d.school} right={<><div className="font-bold text-[#172B55]">PARENT ALERT ANNEX</div><div>{d.weekday}, {d.date}</div><div>{d.section?.grade} · Section {d.section?.name}</div></>} />
        <div className="mt-3 text-[11.5px] text-slate-600">
          Automatic SMS dispatched to guardians of students marked absent / half day when this register was submitted. {d.parent_messages.length} message(s).
        </div>
        <div className="mt-3 space-y-3">
          {d.parent_messages.map((m: any) => (
            <div key={m.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                <span className="font-bold text-[#172B55]">{m.student_name}</span>
                <MarkChip k={m.title?.includes("half day") ? "half_day" : "absent"} />
                <span className="text-slate-500">To: {m.guardian_name || "Guardian"} · {m.guardian_phone || "—"}</span>
                <span className="ml-auto text-[10px] text-slate-400">SMS · {String(m.sent_at || "").slice(0, 16).replace("T", " ")}</span>
              </div>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-[10.5px] leading-relaxed text-slate-700">{m.message}</pre>
            </div>
          ))}
        </div>
        <SignatureRow left="Class Teacher" mid="Attendance In-charge" right="Principal" />
      </DocPage>,
    ] : []),
  ];
}

export { buildStudentReportPages };
