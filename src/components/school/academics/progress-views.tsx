"use client";
// Module C — Student Longitudinal Progress Report + Leaving Transcript Conversion.
// Screens: student selector with grade-range validation, Journey dashboard (heatmap,
// improved/lacking/engagement panels), Subject drill-down, Teacher review (confirm/dismiss
// flags, edit narrative), Report builder (Parent/Teacher/Principal), Share (email/portal/
// secure link), History, Convert to Leaving Transcript.
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search, ArrowRight, TrendingUp, TrendingDown, Minus, AlertTriangle, Eye, Pencil, Send,
  Printer, Download, History, LogOut, ClipboardCheck, ShieldCheck, Link2, Copy, CheckCircle2,
  XCircle, Loader2, Activity, BookOpen, Users2, Mail,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, EmptyState, Avatar, StatusPill } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip, TrendArrow, heatCls } from "./module-shared";
import { cn } from "@/lib/utils";
import { printDocumentHtml, downloadFromUrl } from "@/lib/school/print";
import { SendDialog } from "./transcript-admin";

/* ============================== Hub: student selector ============================== */
export function ProgressHub() {
  const { drill, user } = useApp();
  const [q, setQ] = useState("");
  const [studentId, setStudentId] = useState<number | null>(null);
  const [fromLevel, setFromLevel] = useState(5);
  const [toLevel, setToLevel] = useState(10);
  const students = useQuery({
    queryKey: ["progress-students", q],
    queryFn: () => api<any>(`/progress/students?q=${encodeURIComponent(q)}`),
    enabled: q.length > 1,
  });
  const years = useQuery({
    queryKey: ["progress-years", studentId],
    queryFn: () => api<any>(`/progress/students/${studentId!}/years`),
    enabled: !!studentId,
  });
  const st = years.data?.student;
  const yrs: any[] = years.data?.years || [];
  const hasGap = yrs.some((y, i) => i > 0 && yrs[i - 1].level !== y.level - 1);
  const start = async () => {
    drill(
      { module: "academics", view: "progress-journey", studentId: studentId ?? undefined, extra: { fromLevel, toLevel } },
      { label: st?.full_name || "Student", route: { module: "academics", view: "progress-journey", studentId: studentId ?? undefined, extra: { fromLevel, toLevel } } }
    );
  };
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Student Progress"
        description="Longitudinal analysis across grades — where the student improved, where they need support, and early engagement indicators — plus conversion to an official leaving transcript."
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name, admission no. or Civil ID…"
              className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-indigo-200" />
          </div>
          <div className="mt-3 divide-y divide-slate-50 max-h-[340px] overflow-y-auto learnx-scroll">
            {students.isLoading && <Skeleton className="h-12 w-full" />}
            {(students.data?.rows || []).map((s: any) => (
              <button key={s.id} onClick={() => setStudentId(s.id)}
                className={cn("w-full flex items-center gap-3 py-2.5 px-2 text-left rounded-lg hover:bg-indigo-50/50",
                  studentId === s.id && "bg-indigo-50/70")}>
                <Avatar name={s.full_name} size={32} />
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-semibold text-slate-800">{s.full_name}</p>
                  <p className="text-[11px] text-slate-400">{s.grade || "Alumni"} {s.section ? `- ${s.section}` : ""} · {s.admission_no}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-300" />
              </button>
            ))}
            {q.length > 1 && !students.isLoading && (students.data?.rows || []).length === 0 && (
              <p className="py-4 text-[13px] text-slate-400">No students match. (Access is limited to your own students.)</p>
            )}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-[14px] font-semibold text-slate-800">Choose grade range</h3>
          {!studentId ? (
            <p className="mt-3 text-[13px] text-slate-400">Select a student to see their available grade-years.</p>
          ) : years.isLoading ? <Skeleton className="mt-3 h-32 w-full" /> : (
            <>
              {st && (
                <div className="mt-3 flex items-center gap-3">
                  <Avatar name={st.full_name} size={40} />
                  <div>
                    <p className="text-[14px] font-bold text-slate-900">{st.full_name}</p>
                    <p className="text-[11.5px] text-slate-400">{st.admission_no} · {st.grade} {st.section ? `- ${st.section}` : ""} · class teacher {st.class_teacher || "—"}</p>
                  </div>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {yrs.map((y) => (
                  <span key={y.level} className={cn("px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border",
                    y.has_data ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-50 text-slate-400 border-slate-200")}
                    title={y.has_data ? `${y.marks} marks, ${y.published} published` : "No report-card data"}>
                    G{y.level} {y.has_data ? "✓" : "—"}
                  </span>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-semibold text-slate-600">From grade</label>
                  <select value={fromLevel} onChange={(e) => setFromLevel(parseInt(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
                    {yrs.map((y) => <option key={y.level} value={y.level}>Grade {y.level}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-slate-600">To grade</label>
                  <select value={toLevel} onChange={(e) => setToLevel(parseInt(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
                    {yrs.map((y) => <option key={y.level} value={y.level}>Grade {y.level}</option>)}
                  </select>
                </div>
              </div>
              {hasGap && <p className="mt-2 text-[12px] text-amber-600">⚠ Some years in this range have no report-card data — they will show “Not available”.</p>}
              <button onClick={start} disabled={fromLevel > toLevel}
                className="mt-4 w-full py-2.5 rounded-xl bg-indigo-800 text-white text-[13.5px] font-semibold hover:bg-indigo-900 disabled:opacity-50">
                Analyse journey (Grade {fromLevel} → {toLevel})
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================== Journey dashboard ============================== */
export function ProgressJourney({ studentId, fromLevel, toLevel }: { studentId: number; fromLevel: number; toLevel: number }) {
  const { drill, user } = useApp();
  const [reviewMode, setReviewMode] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const analysis = useMutation({
    mutationFn: () => api<any>("/progress/analyze", { method: "POST", body: { student_id: studentId, from_level: fromLevel, to_level: toLevel } }),
  });
  useState(() => { analysis.mutate(); });
  const d = analysis.data;
  if (analysis.isPending) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>;
  if (analysis.isError) return <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title="No published data" description={(analysis.error as any)?.message || "No published report cards found in this grade range."} />;
  if (!d) return null;
  const st = d.student || {};
  const dismissed = new Set((d.reviews || []).filter((r: any) => r.action === "DISMISS").map((r: any) => r.result_id));

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title={`${st.full_name || "Student"} — academic journey`}
        description={`Grades ${fromLevel}–${toLevel} · overall ${d.overall_trend} · consistency ${d.consistency_score ?? "—"}/100`}
        actions={
          <>
            {(user?.role === "TEACHER" || user?.role === "SUPER_ADMIN" || user?.role === "PRINCIPAL") && (
              <button onClick={() => setReviewMode(!reviewMode)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
                <Pencil className="h-4 w-4" /> {reviewMode ? "Close review" : "Teacher review"}
              </button>
            )}
            <button onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
              <History className="h-4 w-4" /> History
            </button>
            <button onClick={() => setBuilderOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900">
                <BookOpen className="h-4 w-4" /> Build report
              </button>
          </>
        }
      />

      {reviewMode && <TeacherReviewPanel data={d} studentId={studentId} />}

      {/* journey overall */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
        <h3 className="text-[14px] font-semibold text-slate-800">Overall % by grade</h3>
        <div className="mt-4 flex items-end gap-3 h-36">
          {d.journey.map((j: any) => {
            const h = Math.max(6, (j.overall_pct || 0));
            return (
              <div key={j.level} className="flex-1 flex flex-col items-center gap-1.5">
                <span className="text-[11.5px] font-bold text-slate-600 tabular-nums">{j.overall_pct ?? "—"}%</span>
                <div className="w-full rounded-t-lg bg-gradient-to-t from-indigo-700 to-indigo-400" style={{ height: `${h}%` }} />
                <span className="text-[10.5px] text-slate-400">G{j.level}</span>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <div className="rounded-xl border border-slate-100 p-3"><p className="text-[10.5px] font-bold text-slate-400 uppercase">Strongest</p><p className="text-[13px] font-semibold text-slate-700 mt-1">{(d.strongest || []).join(", ") || "—"}</p></div>
          <div className="rounded-xl border border-slate-100 p-3"><p className="text-[10.5px] font-bold text-slate-400 uppercase">Focus areas</p><p className="text-[13px] font-semibold text-slate-700 mt-1">{(d.weakest || []).join(", ") || "—"}</p></div>
          <div className="rounded-xl border border-slate-100 p-3"><p className="text-[10.5px] font-bold text-slate-400 uppercase">Improved</p><p className="text-[13px] font-semibold text-emerald-700 mt-1">{(d.improved_list || []).join(", ") || "—"}</p></div>
          <div className="rounded-xl border border-slate-100 p-3"><p className="text-[10.5px] font-bold text-slate-400 uppercase">Needs support</p><p className="text-[13px] font-semibold text-red-600 mt-1">{(d.lacking_list || []).join(", ") || "—"}</p></div>
        </div>
      </div>

      {/* heatmap */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
        <h3 className="text-[14px] font-semibold text-slate-800">Subject × grade heatmap</h3>
        <div className="mt-3 overflow-x-auto learnx-scroll">
          <table className="text-[12px] border-collapse">
            <thead>
              <tr>
                <th className="text-left px-2 py-2 text-[11px] text-slate-400 uppercase">Subject</th>
                {d.journey.map((j: any) => <th key={j.level} className="px-2 py-2 text-[11px] text-slate-400">G{j.level}</th>)}
                <th className="px-2 py-2 text-[11px] text-slate-400 uppercase">Trend</th>
              </tr>
            </thead>
            <tbody>
              {d.subject_results.map((s: any) => (
                <tr key={s.family}>
                  <td className="px-2 py-1.5 font-semibold text-slate-700 whitespace-nowrap">
                    {s.family} <TrendArrow classification={s.classification} />
                  </td>
                  {d.journey.map((j: any) => {
                    const pcts = (s.evidence || []).filter((e: any) => e.level === j.level && e.pct != null).map((e: any) => e.pct);
                    const val = pcts.length ? Math.round(pcts.reduce((a: number, b: number) => a + b, 0) / pcts.length) : null;
                    return (
                      <td key={j.level} className={cn("px-2 py-1.5 text-center font-semibold tabular-nums border border-white", heatCls(val))}>
                        {val ?? "—"}
                      </td>
                    );
                  })}
                  <td className="px-2 py-1.5"><StatusChip status={s.classification} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-400 mt-2">Colour + arrows stay legible in B/W print. Gaps show “—” (data not available — never counted as zero).</p>
      </div>

      {/* improved / support / engagement */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Panel title="Improved areas" icon={<TrendingUp className="h-4 w-4 text-emerald-500" />} accent="border-emerald-100">
          {d.subject_results.filter((s: any) => s.classification === "Improved" && !dismissed.has(s.family)).map((s: any) => (
            <Finding key={s.family} s={s} good />
          ))}
          {d.subject_results.filter((s: any) => s.classification === "Improved").length === 0 && <p className="text-[12.5px] text-slate-400">No subject meets the “Improved” criteria in this range.</p>}
        </Panel>
        <Panel title="Areas needing support" icon={<TrendingDown className="h-4 w-4 text-red-500" />} accent="border-red-100">
          {d.subject_results.filter((s: any) => ["Lacking", "Needs Attention", "Transition Year"].includes(s.classification) && !dismissed.has(s.family)).map((s: any) => (
            <Finding key={s.family} s={s} />
          ))}
          {d.subject_results.filter((s: any) => ["Lacking", "Needs Attention"].includes(s.classification)).length === 0 && <p className="text-[12.5px] text-slate-400">No subject is below the support threshold.</p>}
        </Panel>
        <Panel title="Engagement indicators" icon={<Activity className="h-4 w-4 text-orange-500" />} accent="border-orange-100">
          <div className="space-y-1.5">
            {(d.engagement_watch?.signals || []).map((sig: any) => (
              <div key={sig.type} className="flex items-center gap-2 text-[12px]">
                <span className="w-28 font-semibold text-slate-600">{{ ATTENDANCE: "Attendance", SUBMISSIONS: "Submissions", PARTICIPATION: "Participation", COCURRICULAR: "Co-curricular" }[sig.type] || sig.type}</span>
                <span className="text-slate-400 tabular-nums">{sig.start} → {sig.latest}</span>
                {sig.worsening ? <TrendingDown className="h-3.5 w-3.5 text-red-500" /> : <Minus className="h-3.5 w-3.5 text-slate-300" />}
              </div>
            ))}
            {d.engagement_watch?.triggered && (
              <div className="mt-2 rounded-lg bg-orange-50 border border-orange-100 px-3 py-2.5 text-[11.5px] text-orange-800 leading-relaxed">
                <b>Engagement indicator:</b> {d.engagement_watch.declining_signals.join(", ").toLowerCase()} have moved together over multiple terms. Indicators support conversation and are not a final judgement of the student.
              </div>
            )}
          </div>
        </Panel>
      </div>

      {builderOpen && <ReportBuilder data={d} studentId={studentId} onClose={() => setBuilderOpen(false)} />}
      {historyOpen && <HistoryPanel studentId={studentId} onClose={() => setHistoryOpen(false)} />}
    </div>
  );
}

function Panel({ title, icon, accent, children }: { title: string; icon: any; accent?: string; children: any }) {
  return (
    <div className={cn("bg-white rounded-2xl border shadow-sm overflow-hidden", accent || "border-slate-100")}>
      <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
        {icon}
        <h3 className="text-[13.5px] font-semibold text-slate-800">{title}</h3>
      </div>
      <div className="p-4 space-y-3 max-h-[360px] overflow-y-auto learnx-scroll">{children}</div>
    </div>
  );
}

function Finding({ s, good }: { s: any; good?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-100 p-3">
      <div className="flex items-center gap-2">
        <p className="text-[13px] font-bold text-slate-800">{s.family}</p>
        <StatusChip status={s.classification} />
      </div>
      <p className="text-[11.5px] text-slate-500 mt-1">
        G{s.evidence?.[0]?.level} {s.start_pct}% → G{s.evidence?.[s.evidence.length - 1]?.level} {s.latest_pct}% · slope {s.slope}/term · volatility {s.volatility}
      </p>
      <p className="text-[10.5px] text-slate-400 mt-1">Evidence: {(s.evidence || []).slice(0, 5).map((e: any) => `G${e.level} ${e.term[0]}${e.pct}%`).join(" · ")}</p>
      {s.transition_note && <p className="text-[10.5px] text-amber-600 mt-1">{s.transition_note}</p>}
    </div>
  );
}

/* ============================== Teacher review ============================== */
function TeacherReviewPanel({ data, studentId }: { data: any; studentId: number }) {
  const qc = useQueryClient();
  const [narrativeText, setNarrativeText] = useState("");
  const [reasons, setReason] = useState<Record<string, string>>({});
  const review = useMutation({
    mutationFn: (body: any) => api<any>("/progress/flags/review", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["progress-journey"] }),
  });
  const flaggable = data.subject_results.filter((s: any) => ["Lacking", "Needs Attention", "Improved"].includes(s.classification));
  return (
    <div className="bg-indigo-50/40 border border-indigo-100 rounded-2xl p-5 space-y-4">
      <h3 className="text-[14px] font-bold text-slate-800 flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-indigo-600" /> Teacher review — confirm or dismiss each flag</h3>
      <p className="text-[12.5px] text-slate-500">Dismissed flags never appear in shared reports. Add a reason for the record.</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {flaggable.map((s: any) => (
          <div key={s.family} className="rounded-xl bg-white border border-slate-100 p-3.5">
            <div className="flex items-center gap-2">
              <p className="text-[13px] font-bold text-slate-800">{s.family}</p>
              <StatusChip status={s.classification} />
            </div>
            <input value={reasons[s.family] || ""} onChange={(e) => setReason({ ...reasons, [s.family]: e.target.value })}
              placeholder="Reason (optional for confirm, required to dismiss)…"
              className="mt-2 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12px]" />
            <div className="mt-2 flex gap-2">
              <button onClick={() => review.mutate({ run_id: data.run_id, result_id: data.result_ids?.[s.family], flag_type: "SUBJECT", action: "CONFIRM", reason: reasons[s.family] || "Confirmed with evidence" })}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11.5px] font-semibold hover:bg-emerald-700">Confirm</button>
              <button disabled={!reasons[s.family]}
                onClick={() => review.mutate({ run_id: data.run_id, result_id: data.result_ids?.[s.family], flag_type: "SUBJECT", action: "DISMISS", reason: reasons[s.family] })}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-[11.5px] font-semibold hover:bg-slate-50 disabled:opacity-40">Dismiss</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================== Report builder ============================== */
function ReportBuilder({ data, studentId, onClose }: { data: any; studentId: number; onClose: () => void }) {
  const { user } = useApp();
  const [version, setVersion] = useState(user?.role === "TEACHER" ? "TEACHER" : "PARENT");
  const [language, setLanguage] = useState("en");
  const build = useMutation({
    mutationFn: () => api<any>("/progress/reports", {
      method: "POST",
      body: { run_id: data.run_id, version_type: version, language },
    }),
  });
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 p-4 flex items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="font-bold text-slate-900">Build progress report</h3>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-[12px] font-semibold text-slate-600">Version</label>
            <div className="mt-1.5 space-y-1.5">
              {[
                ["PARENT", "Parent version — simplified language, positive framing, no cohort rank. Blocked until teacher review."],
                ["TEACHER", "Teacher version — full analytics."],
                ["PRINCIPAL", "Principal-Confidential — adds cohort comparison (Principal only)."],
              ].map(([v, d]) => (
                <button key={v} onClick={() => setVersion(v)} disabled={v === "PRINCIPAL" && user?.role !== "PRINCIPAL" && user?.role !== "SUPER_ADMIN"}
                  className={cn("w-full rounded-xl border px-3.5 py-2.5 text-left disabled:opacity-40",
                    version === v ? "border-indigo-300 bg-indigo-50/60" : "border-slate-200")}>
                  <p className="text-[13px] font-semibold text-slate-800">{v}</p>
                  <p className="text-[11px] text-slate-400">{d}</p>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[12px] font-semibold text-slate-600">Language</label>
            <select value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
              <option value="en">English</option>
              <option value="ar">Arabic (RTL)</option>
            </select>
          </div>
          {build.data ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3.5">
              <p className="text-[13px] text-emerald-800 font-semibold">Report {build.data.serial_no} created (Draft).</p>
              <p className="text-[11.5px] text-emerald-700 mt-0.5">Open it from History to review, publish and share.</p>
            </div>
          ) : (
            <button onClick={() => build.mutate()} disabled={build.isPending}
              className="w-full py-2.5 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900 disabled:opacity-50">
              {build.isPending ? "Building…" : "Build report (A4, 4 pages)"}
            </button>
          )}
          {build.isError && <p className="text-[12.5px] text-red-600">{(build.error as any)?.message}</p>}
        </div>
      </div>
    </div>
  );
}

/* ============================== History + share + exit ============================== */
function HistoryPanel({ studentId, onClose }: { studentId: number; onClose: () => void }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["progress-history", studentId], queryFn: () => api<any>(`/progress/history/${studentId}`) });
  const [reportId, setReportId] = useState<number | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [linkResult, setLinkResult] = useState<any>(null);
  const createLink = useMutation({
    mutationFn: (reason: string) => api<any>("/progress/visitor-links", {
      method: "POST",
      body: { student_id: studentId, entity_type: "PROGRESS_REPORT", entity_id: reportId, reason, expiry_days: 7, require_otp: true },
    }),
    onSuccess: (r) => setLinkResult(r),
  });
  const publish = useMutation({
    mutationFn: (id: number) => api<any>(`/progress/reports/${id}/publish`, { method: "POST", body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["progress-history", studentId] }),
  });
  const reports = data?.reports || [];
  const active = reports.find((r: any) => r.id === reportId);
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 p-4 flex items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] overflow-y-auto learnx-scroll" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-slate-100 sticky top-0 bg-white flex items-center gap-2">
          <History className="h-4 w-4 text-indigo-600" />
          <h3 className="font-bold text-slate-900">Generated reports &amp; shares</h3>
        </div>
        <div className="p-5 space-y-3">
          {isLoading && <Skeleton className="h-24 w-full" />}
          {!isLoading && reports.length === 0 && <p className="text-[13px] text-slate-400">No reports generated yet — build one from the journey screen.</p>}
          {reports.map((r: any) => (
            <div key={r.id} className={cn("rounded-xl border p-4", reportId === r.id ? "border-indigo-300 bg-indigo-50/40" : "border-slate-100")}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-mono text-[12px] text-indigo-700">{r.serial_no}</p>
                <StatusChip status={r.version_type} />
                <StatusChip status={r.status} />
                <span className="text-[11.5px] text-slate-400">{fmtDate(r.created_at)} · {r.created_by_name}</span>
                <div className="ml-auto flex flex-wrap gap-1.5">
                  <button onClick={() => setReportId(r.id)} className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11.5px] font-semibold text-slate-600 hover:bg-slate-50">Select</button>
                  {r.status !== "Published" && (
                    <button onClick={() => publish.mutate(r.id)} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11.5px] font-semibold hover:bg-emerald-700">Publish</button>
                  )}
                  {r.status === "Published" && (
                    <button onClick={() => { setReportId(r.id); setSendOpen(true); }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-800 text-white text-[11.5px] font-semibold hover:bg-indigo-900">Share</button>
                  )}
                </div>
              </div>
              <p className="text-[11.5px] text-slate-500 mt-2 line-clamp-2">{r.narrative_text?.slice(0, 220)}…</p>
            </div>
          ))}
          {active && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/30 p-4 space-y-3">
              <p className="text-[13px] font-bold text-slate-800">Actions for {active.serial_no}</p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                <button onClick={() => downloadFromUrl(`/progress/reports/${active.id}/pdf`, 3001, `progress-${active.serial_no.replace(/\//g, "-")}.pdf`)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[12px] font-semibold hover:bg-red-100">
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
                <button onClick={async () => {
                  const token = localStorage.getItem("learnx_token");
                  const res = await fetch(`/api/progress/reports/${active.id}/preview.html?XTransformPort=3001`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
                  printDocumentHtml(await res.text(), `Progress ${active.serial_no}`);
                }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[12px] font-semibold text-slate-700 hover:bg-slate-50">
                  <Printer className="h-3.5 w-3.5" /> Print (clean)
                </button>
                <button onClick={() => { const reason = prompt("Reason for visitor access (recorded):"); if (reason) createLink.mutate(reason); }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-teal-200 bg-teal-50 text-teal-700 text-[12px] font-semibold hover:bg-teal-100">
                  <Link2 className="h-3.5 w-3.5" /> Secure link
                </button>
              </div>
              {linkResult && (
                <div className="rounded-lg bg-white border border-teal-200 p-3">
                  <p className="text-[12px] text-slate-600">Visitor link (expires {fmtDate(linkResult.expires_at)}, OTP {linkResult.otp}):</p>
                  <div className="flex items-center gap-2 mt-1">
                    <code className="flex-1 text-[11.5px] bg-slate-50 rounded px-2 py-1.5 truncate">{`${window.location.origin}/?v=${linkResult.token}`}</code>
                    <button onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/?v=${linkResult.token}`)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><Copy className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-slate-400">Print opens a window with just the 4-page report. Secure links are view-only, watermarked, expiring and audit-logged.</p>
            </div>
          )}
        </div>
      </div>
      {sendOpen && active && (
        <SendDialog entity="PROGRESS_REPORT" reportId={active.id} studentName={active.student_name || ""} serial={active.serial_no} onClose={() => setSendOpen(false)} />
      )}
    </div>
  );
}

/* ============================== Exit / convert ============================== */
export function ExitFlow({ studentId, studentName }: { studentId: number; studentName: string }) {
  const qc = useQueryClient();
  const [lastDay, setLastDay] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState("Relocating");
  const [destination, setDestination] = useState("");
  const [tcNo, setTcNo] = useState("");
  const [clearance, setClearance] = useState({ fees: false, library: false, lab: false, books: false, devices: false });
  const [exitId, setExitId] = useState<number | null>(null);
  const [converted, setConverted] = useState<any>(null);
  const exits = useQuery({ queryKey: ["exit-" + studentId], queryFn: () => api<any>(`/progress/exits/${studentId}`) });
  const start = useMutation({
    mutationFn: () => api<any>("/progress/exits", {
      method: "POST",
      body: { student_id: studentId, last_day: lastDay, reason, destination_school: destination, tc_no: tcNo, clearance },
    }),
    onSuccess: (r: any) => { setExitId(r.id); qc.invalidateQueries({ queryKey: ["exit-" + studentId] }); },
  });
  const convert = useMutation({
    mutationFn: () => api<any>(`/progress/exits/${exitId}/convert`, { method: "POST", body: { language: "en" } }),
    onSuccess: (r) => { setConverted(r); qc.invalidateQueries({ queryKey: ["exit-" + studentId] }); },
  });
  const existing = (exits.data?.rows || [])[0];
  const activeExit = exitId ? (exits.data?.rows || []).find((e: any) => e.id === exitId) : existing;
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
      <div className="flex items-center gap-2">
        <LogOut className="h-4 w-4 text-red-500" />
        <h3 className="text-[14px] font-bold text-slate-800">Convert to Leaving Transcript</h3>
        {activeExit && <StatusChip status={activeExit.status} className="ml-auto" />}
      </div>
      {converted ? (
        <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-4">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          <p className="text-[13.5px] font-bold text-emerald-800 mt-1.5">Leaving transcript issued — {converted.serial_no}</p>
          <p className="text-[12px] text-emerald-700 mt-0.5">Built from final, published marks only (no analytics, flags or narratives). {studentName} has been moved to Exited/Alumni.</p>
          <button onClick={() => downloadFromUrl(`/transcripts/issues/${converted.transcript_issue_id}/pdf`, 3001, `leaving-${converted.serial_no.replace(/\//g, "-")}.pdf`)}
            className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 bg-white text-red-700 text-[12.5px] font-semibold hover:bg-red-50">
            <Download className="h-4 w-4" /> Download PDF
          </button>
        </div>
      ) : activeExit && activeExit.status === "Completed" ? (
        <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-[12.5px] text-slate-600">
          Exit completed on {fmtDate(activeExit.approved_at)}. Leaving transcript <b>{activeExit.transcript_serial}</b> is on the transcript register.
        </div>
      ) : activeExit ? (
        <>
          <p className="text-[12.5px] text-slate-500">Exit workflow in progress (last day {fmtDate(activeExit.last_day)}). Complete the clearance checklist, then convert.</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {Object.entries(clearance).map(([k, v]) => (
              <button key={k} onClick={() => setClearance({ ...clearance, [k]: !v })}
                className={cn("rounded-xl border px-3 py-2.5 text-[12px] font-semibold capitalize",
                  v ? "bg-emerald-50 border-emerald-300 text-emerald-700" : "bg-white border-slate-200 text-slate-500")}>
                {v ? "✓ " : ""}{k}
              </button>
            ))}
          </div>
          <button onClick={() => convert.mutate()} disabled={!Object.values(clearance).every(Boolean) || convert.isPending}
            className="px-4 py-2.5 rounded-xl bg-teal-600 text-white text-[13px] font-semibold hover:bg-teal-700 disabled:opacity-50">
            {convert.isPending ? "Converting…" : "Convert to official leaving transcript"}
          </button>
          <p className="text-[11px] text-slate-400">Pulls only FINAL, published report-card data into the Module B template engine. Never includes AI narrative, trend flags or engagement watch.</p>
          {convert.isError && <p className="text-[12.5px] text-red-600">{(convert.error as any)?.message}</p>}
        </>
      ) : (
        <>
          <p className="text-[12.5px] text-slate-500">Start the exit workflow: confirm the last day, reason, destination and transfer certificate number, then complete the clearance checklist.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Last day</label>
              <input type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Reason</label>
              <select value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
                {["Relocating", "Graduated", "Transferring to another school", "Personal", "Other"].map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Destination school (optional)</label>
              <input value={destination} onChange={(e) => setDestination(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Transfer certificate no. (optional)</label>
              <input value={tcNo} onChange={(e) => setTcNo(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
            </div>
          </div>
          <button onClick={() => start.mutate()} disabled={start.isPending}
            className="px-4 py-2.5 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900 disabled:opacity-50">
            {start.isPending ? "Starting…" : "Start exit workflow"}
          </button>
          {start.isError && <p className="text-[12.5px] text-red-600">{(start.error as any)?.message}</p>}
        </>
      )}
    </div>
  );
}
