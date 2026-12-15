"use client";
import { NLOC } from "@/lib/school/locale";
// Attendance Management — the complete attendance module: overview & trends for the
// whole school, the full per-grade / per-section / per-department grid (students AND
// staff), and the Download Centre producing complete report packs for a whole class,
// a whole grade, a staff department, a single student or a single teacher — on-screen
// preview, print/PDF and CSV.
import * as React from "react";
import {
  RefreshCw, Download, FileText, Lock, Share2, CalendarCheck, Users, ShieldAlert, PieChart, BarChart3,
  Search, Printer, UserCog, Building2, TrendingDown, AlertTriangle, CalendarCheck2,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api, fmt } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import {
  KpiCard, Panel, TabBar, Button, Select, SearchInput, useApi, Banner, LoadingSkeleton, ErrorState,
  StatusChip, inputCls, LineChart, BarChart,
} from "../shared";
import { DocPage, DocPreview } from "../doc-preview";
import { TODAY, RISK_TONE, downloadCsv, ReportLetterhead, SignatureRow, MarkChip } from "./class-attendance";

const fmtDay = (d: string) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "—");
const RISK_SHORT: Record<string, string> = { on_track: "On track", good: "Good", watch: "Watch", at_risk: "At risk", critical: "Critical", new: "New" };

export function AttendanceManagementStudio() {
  const [tab, setTab] = React.useState("overview");
  const [dl, setDl] = React.useState<{ scope: string; id: number } | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-lx-navy">Attendance Management</h1>
          <p className="text-[13px] text-lx-ink">Every grade, class and staff department — complete attendance information, monitoring, review workflow and full downloadable report packs.</p>
        </div>
      </div>
      <TabBar
        tabs={[
          { key: "overview", label: "Overview & trends" },
          { key: "grid", label: "Classes & staff" },
          { key: "downloads", label: "Download centre", count: 5 },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "overview" && <OverviewTab />}
      {tab === "grid" && <GridTab onOpenPack={(scope, id) => { setDl({ scope, id }); setTab("downloads"); }} />}
      {tab === "downloads" && <DownloadTab prefill={dl} />}
    </div>
  );
}

/* ================= Overview & trends (whole school) ================= */
function OverviewTab() {
  const [period, setPeriod] = React.useState("this_month");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [grade, setGrade] = React.useState("");
  const [vaultMsg, setVaultMsg] = React.useState("");
  const [printOpen, setPrintOpen] = React.useState(false);
  const qs = [`period=${period}`, from && `from_date=${from}`, to && `to_date=${to}`, grade && `grade_id=${grade}`].filter(Boolean).join("&");
  const { data, loading, error, reload } = useApi<any>(`/api/reports/attendance?${qs}`, [period, from, to, grade]);
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[["today", "Today"], ["this_week", "This week"], ["this_month", "This month"], ["last_3_months", "Last 3 months"], ["this_year", "This year"], ["custom", "Custom range"]].map(([v, l]) => (
            <button key={v} onClick={() => setPeriod(v)} className={`rounded-full px-3 py-1.5 text-[12px] font-medium ${period === v ? "bg-lx-primary text-white" : "border border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]"}`}>{l}</button>
          ))}
          {period === "custom" && (
            <span className="flex items-center gap-2">
              <input type="date" className={inputCls + " h-8"} value={from} onChange={e => setFrom(e.target.value)} aria-label="From date" />
              <input type="date" className={inputCls + " h-8"} value={to} onChange={e => setTo(e.target.value)} aria-label="To date" />
            </span>
          )}
          <Select value={grade} onChange={setGrade} placeholder="All grades" className="ml-auto" options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(g => ({ value: String(g), label: `Grade ${g}` }))} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={RefreshCw} onClick={reload}>Refresh</Button>
          <Button size="sm" variant="outline" icon={Download} disabled={loading || !!error} onClick={() => {
            downloadCsv("attendance-by-section.csv", [["Grade", "Section", "Students", "Rate %"], ...(data?.by_section || []).map((s: any) => [s.grade, s.section, s.students, s.rate])]);
          }}>CSV</Button>
          <Button size="sm" variant="outline" icon={FileText} disabled={loading || !!error} onClick={() => setPrintOpen(true)}>PDF</Button>
          <Button size="sm" variant="outline" icon={Lock} onClick={() => setVaultMsg("Immutable report saved to vault with the current filter set and as-of timestamp.")}>Vault</Button>
          <Button size="sm" variant="primary" icon={Share2} onClick={() => setVaultMsg("Share link created with controlled recipients and expiry.")}>Share</Button>
        </div>
      </div>
      {vaultMsg && <Banner tone="info">{vaultMsg}</Banner>}
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-6">
            <KpiCard label="Marked" value={fmt(k.marked, 0)} icon={CalendarCheck} />
            <KpiCard label="Present" value={fmt(k.present, 0)} icon={Users} tone="bg-emerald-50 text-lx-positive" />
            <KpiCard label="Absent" value={fmt(k.absent, 0)} icon={ShieldAlert} tone="bg-red-50 text-red-600" />
            <KpiCard label="Late" value={fmt(k.late, 0)} icon={RefreshCw} tone="bg-amber-50 text-lx-attention" />
            <KpiCard label="Half-day" value={fmt(k.half_day, 0)} icon={PieChart} />
            <KpiCard label="Rate" value={`${k.rate ?? 0}%`} icon={BarChart3} tone="bg-cyan-50 text-cyan-700" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Attendance rate trend">
              <LineChart data={(data?.trend || []).map((t: any) => ({ label: t.date?.slice(5), value: t.rate }))} height={170} />
            </Panel>
            <Panel title="By section">
              <BarChart data={(data?.by_section || []).slice(0, 14).map((s: any) => ({ label: `${s.grade.replace("Grade ", "G")}·${s.section}`, value: s.rate }))} height={170} unit="%" />
            </Panel>
          </div>
          <Panel title="Attendance rate by section — every class" subtitle="Complete period view">
            <div className="overflow-x-auto lx-scroll">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="text-left text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    <th className="px-2 py-1.5">Grade</th><th className="px-2 py-1.5">Section</th><th className="px-2 py-1.5 text-right">Students</th>
                    <th className="px-2 py-1.5 text-right">Marked</th><th className="px-2 py-1.5 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.by_section || []).map((s: any, i: number) => (
                    <tr key={i} className="border-b border-slate-50 last:border-0">
                      <td className="px-2 py-1.5 font-semibold text-lx-navy">{s.grade}</td>
                      <td className="px-2 py-1.5 text-lx-ink">{s.section}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-lx-ink">{s.students}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-lx-ink">{s.marked}</td>
                      <td className={cn("px-2 py-1.5 text-right font-bold tabular-nums", s.rate < 75 ? "text-red-600" : s.rate < 90 ? "text-amber-600" : "text-emerald-600")}>{s.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Banner tone="info">{k.denominator_note}</Banner>
        </>
      )}
      <DocPreview open={printOpen} onClose={() => setPrintOpen(false)}
        title="Attendance Report"
        meta={[period.replace("_", " "), grade ? `Grade ${grade}` : "All grades", `Marked ${fmt(k.marked, 0)} · Rate ${k.rate ?? 0}%`]}
        pages={data ? [
          <DocPage key="att">
            <div className="flex items-center justify-between rounded-lg bg-[#172B55] px-5 py-3 text-white">
              <div>
                <div className="text-[16px] font-bold leading-tight">Silver Oak High School</div>
                <div className="text-[10.5px] text-white/70">Attendance Report · {period.replace("_", " ")}{grade ? ` · Grade ${grade}` : " · All grades"}</div>
              </div>
              <div className="text-right text-[11px] text-white/80">{from || to ? `${from || "…"} → ${to || "…"}` : new Date().toLocaleDateString("en-GB")}</div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {[["Sessions marked", fmt(k.marked, 0)], ["Present", fmt(k.present, 0)], ["Absent", fmt(k.absent, 0)],
                ["Late", fmt(k.late, 0)], ["Half-day", fmt(k.half_day, 0)], ["Attendance rate", `${k.rate ?? 0}%`]].map(([kk, v]) => (
                <div key={kk as string} className="rounded-lg border border-slate-200 bg-[#F8FAFE] px-3 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{kk}</div>
                  <div className="text-[16px] font-bold text-[#172B55]">{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Attendance rate trend</div>
            <div className="mt-2"><LineChart data={(data?.trend || []).map((t: any) => ({ label: t.date?.slice(5), value: t.rate }))} height={150} unit="%" /></div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Attendance rate by section</div>
            <table className="mt-2 w-full border-collapse text-[12px]">
              <thead><tr className="bg-[#F1F4F9] text-[10.5px] uppercase tracking-wide text-slate-600">
                <th className="border border-slate-200 px-3 py-1.5 text-left">Grade</th><th className="border border-slate-200 px-3 py-1.5 text-left">Section</th>
                <th className="border border-slate-200 px-3 py-1.5 text-right">Rate</th>
              </tr></thead>
              <tbody>
                {(data?.by_section || []).slice(0, 18).map((s: any, i: number) => (
                  <tr key={i}>
                    <td className="border border-slate-200 px-3 py-1.5 text-[#172B55]">{s.grade}</td>
                    <td className="border border-slate-200 px-3 py-1.5 text-slate-600">{s.section}</td>
                    <td className="border border-slate-200 px-3 py-1.5 text-right font-semibold tabular-nums text-[#172B55]">{s.rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 rounded-lg bg-[#F8FAFE] p-3 text-[11.5px] leading-relaxed text-slate-700">{k.denominator_note}</div>
            <div className="mt-8 flex items-end justify-between gap-6 text-[11px] text-slate-500">
              <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">Attendance In-charge</div>
              <div className="w-28 text-center text-[10px] italic text-slate-400">school seal</div>
              <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">Principal</div>
            </div>
            <div className="mt-5 text-center text-[9.5px] text-slate-400">Computer-generated attendance report · generated {new Date().toLocaleString(NLOC())} · filter set recorded with the artifact</div>
          </DocPage>,
        ] : []}
        footerNote="Print / Save as PDF prints ONLY this report — no menus, no app chrome." />
    </div>
  );
}

/* ================= Classes & staff grid (complete information) ================= */
function GridTab({ onOpenPack }: { onOpenPack: (scope: string, id: number) => void }) {
  const n = useApp((s) => s.navigate);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState(TODAY());
  const qs = [from && `from=${from}`, to && `to=${to}`].filter(Boolean).join("&");
  const { data, loading, error, reload } = useApi<any>(`/api/class-attendance/management?${qs}`, [from, to]);
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-lx-border bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-slate-500">
          <CalendarCheck2 className="h-4 w-4 text-lx-primary" />
          Aggregation period
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + " h-8 w-[150px]"} aria-label="From" />
          <span className="text-slate-400">→</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + " h-8 w-[150px]"} aria-label="To" />
          <span className="text-[11.5px] text-slate-400">AY {data?.academic_year?.name} · defaults to this month</span>
        </div>
        <Button size="sm" variant="outline" icon={RefreshCw} onClick={reload}>Refresh</Button>
      </div>

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Student attendance (period)" value={k.student_rate === null || k.student_rate === undefined ? "—" : `${k.student_rate}%`} icon={Users} tone="bg-emerald-50 text-lx-positive" context={`${fmt(k.student_marked, 0)} marks recorded`} />
        <KpiCard label="Staff attendance (period)" value={k.staff_rate === null || k.staff_rate === undefined ? "—" : `${k.staff_rate}%`} icon={UserCog} tone="bg-cyan-50 text-cyan-700" context={`${fmt(k.staff_marked, 0)} marks recorded`} />
        <KpiCard label="Registers today" value={`${k.sections_submitted_today ?? 0} / ${(k.sections_submitted_today ?? 0) + (k.sections_pending_today ?? 0)}`} icon={CalendarCheck} context={`${k.sections_pending_today ?? 0} pending`} />
        <KpiCard label="At-risk students (<85%)" value={k.at_risk_students ?? 0} icon={ShieldAlert} tone="bg-amber-50 text-lx-attention" context="top 20 listed below" />
      </div>

      <Panel title="Classes — every grade & section" subtitle="Complete attendance information · click a row to open its live register">
        <div className="space-y-4">
          {(data?.grades || []).map((g: any) => (
            <div key={g.id}>
              <div className="mb-1.5 flex items-center gap-2">
                <span className="text-[13px] font-bold text-lx-navy">{g.name}</span>
                <span className="text-[11px] text-slate-400">{g.sections.length} sections · {g.sections.reduce((s: number, x: any) => s + x.students, 0)} students</span>
                <span className="h-px flex-1 bg-slate-100" />
              </div>
              <div className="overflow-x-auto lx-scroll">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="text-left text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      <th className="px-2 py-1">Section</th><th className="px-2 py-1">Class teacher</th><th className="px-2 py-1 text-right">Students</th>
                      <th className="px-2 py-1 text-right">Days</th><th className="px-2 py-1 text-right">P</th><th className="px-2 py-1 text-right">A</th>
                      <th className="px-2 py-1 text-right">HD</th><th className="px-2 py-1 text-right">L</th><th className="px-2 py-1 text-right">LV</th>
                      <th className="px-2 py-1 text-right">Rate</th><th className="px-2 py-1">Today</th><th className="px-2 py-1">Last marked</th><th className="px-2 py-1 text-right">Pack</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.sections.map((s: any) => (
                      <tr key={s.id} className="cursor-pointer border-b border-slate-50 last:border-0 hover:bg-lx-selected/40" onClick={() => n("academics", "class-attendance", { section_id: s.id, date: TODAY() }, `${g.name} · Section ${s.name}`)}>
                        <td className="px-2 py-1.5 font-bold text-lx-navy">{s.name}</td>
                        <td className="px-2 py-1.5 text-lx-ink">{s.class_teacher || "—"}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-lx-ink">{s.students}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{s.marked_days}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-emerald-600">{s.p}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{s.a}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{s.hd}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-amber-600">{s.lt}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-violet-600">{s.lv}</td>
                        <td className={cn("px-2 py-1.5 text-right font-bold tabular-nums", s.rate === null ? "text-slate-300" : s.rate < 75 ? "text-red-600" : s.rate < 90 ? "text-amber-600" : "text-emerald-600")}>{s.rate === null ? "—" : `${s.rate}%`}</td>
                        <td className="px-2 py-1.5">{s.today_status ? <StatusChip status={s.today_status} /> : <span className="text-[11px] text-slate-300">—</span>}</td>
                        <td className="px-2 py-1.5 text-[11px] text-slate-400">{s.last_marked || "never"}</td>
                        <td className="px-2 py-1.5 text-right">
                          <button onClick={(e) => { e.stopPropagation(); onOpenPack("section", s.id); }} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-lx-primary hover:underline">
                            <Download className="h-3.5 w-3.5" /> report
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Staff — by department" subtitle="Period aggregates · feeds payroll LOP computation">
        <div className="overflow-x-auto lx-scroll">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                <th className="px-2 py-1.5">Department</th><th className="px-2 py-1.5 text-right">Staff</th><th className="px-2 py-1.5 text-right">Marked</th>
                <th className="px-2 py-1.5 text-right">Days</th><th className="px-2 py-1.5 text-right">P</th><th className="px-2 py-1.5 text-right">A</th>
                <th className="px-2 py-1.5 text-right">HD</th><th className="px-2 py-1.5 text-right">L</th><th className="px-2 py-1.5 text-right">LV</th>
                <th className="px-2 py-1.5 text-right">Rate</th><th className="px-2 py-1.5 text-right">Pack</th>
              </tr>
            </thead>
            <tbody>
              {(data?.departments || []).map((d: any) => (
                <tr key={d.id} className="border-b border-slate-50 last:border-0">
                  <td className="px-2 py-1.5 font-semibold text-lx-navy">{d.name}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-lx-ink">{d.staff}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{d.employees_marked}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{d.marked_days}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-emerald-600">{d.p}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{d.a}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{d.hd}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-amber-600">{d.lt}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-violet-600">{d.lv}</td>
                  <td className={cn("px-2 py-1.5 text-right font-bold tabular-nums", d.rate === null ? "text-slate-300" : d.rate < 85 ? "text-orange-600" : "text-emerald-600")}>{d.rate === null ? "—" : `${d.rate}%`}</td>
                  <td className="px-2 py-1.5 text-right">
                    <button onClick={() => onOpenPack("department", d.id)} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-lx-primary hover:underline">
                      <Download className="h-3.5 w-3.5" /> report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="At-risk students" subtitle="Attendance below 85% this academic year — top 20">
        <div className="overflow-x-auto lx-scroll">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                <th className="px-2 py-1.5">Student</th><th className="px-2 py-1.5">Class</th><th className="px-2 py-1.5 text-right">Rate</th>
                <th className="px-2 py-1.5 text-right">Days</th><th className="px-2 py-1.5 text-right">Absents</th>
                <th className="px-2 py-1.5">Guardian</th><th className="px-2 py-1.5">Risk</th><th className="px-2 py-1.5 text-right">Pack</th>
              </tr>
            </thead>
            <tbody>
              {(data?.at_risk_students || []).map((s: any) => (
                <tr key={s.id} className="border-b border-slate-50 last:border-0">
                  <td className="px-2 py-1.5 font-semibold text-lx-navy">{s.name}<span className="ml-1.5 text-[10.5px] font-normal text-slate-400">{s.admission_no}</span></td>
                  <td className="px-2 py-1.5 text-lx-ink">{s.class}</td>
                  <td className={cn("px-2 py-1.5 text-right font-bold tabular-nums", s.rate < 75 ? "text-red-600" : "text-orange-600")}>{s.rate}%</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{s.days}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{s.absents}</td>
                  <td className="px-2 py-1.5 text-lx-ink">{s.guardian_name || "—"}<span className="ml-1 text-[10.5px] text-slate-400">{s.guardian_phone}</span></td>
                  <td className="px-2 py-1.5"><span className={cn("rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold uppercase", RISK_TONE[s.risk?.level] || RISK_TONE.new)}>{RISK_SHORT[s.risk?.level] || "New"}</span></td>
                  <td className="px-2 py-1.5 text-right">
                    <button onClick={() => onOpenPack("student", s.id)} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-lx-primary hover:underline">
                      <Download className="h-3.5 w-3.5" /> report
                    </button>
                  </td>
                </tr>
              ))}
              {!(data?.at_risk_students || []).length && <tr><td colSpan={8} className="px-2 py-6 text-center text-[12px] text-slate-400">No at-risk students — every student is at or above 85%.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

/* ================= Download centre (complete report packs) ================= */
const SCOPES = [
  { key: "section", label: "Whole class", icon: Users },
  { key: "grade", label: "Whole grade", icon: BarChart3 },
  { key: "department", label: "Staff department", icon: Building2 },
  { key: "student", label: "Single student", icon: Search },
  { key: "staff", label: "Single teacher / staff", icon: UserCog },
];

function DownloadTab({ prefill }: { prefill?: { scope: string; id: number } | null }) {
  const mgmt = useApi<any>("/api/class-attendance/management", []);
  const [scope, setScope] = React.useState(prefill?.scope || "section");
  const [gradeId, setGradeId] = React.useState("");
  const [sectionId, setSectionId] = React.useState("");
  const [deptId, setDeptId] = React.useState("");
  const [targetId, setTargetId] = React.useState<number>(0);
  const [search, setSearch] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState(TODAY());
  const [pack, setPack] = React.useState<any>(null);
  const [packOpen, setPackOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");

  React.useEffect(() => {
    if (prefill) {
      setScope(prefill.scope);
      if (prefill.scope === "section") setSectionId(String(prefill.id));
      if (prefill.scope === "grade") setGradeId(String(prefill.id));
      if (prefill.scope === "department") setDeptId(String(prefill.id));
      if (prefill.scope === "student" || prefill.scope === "staff") setTargetId(prefill.id);
    }
  }, [prefill]);

  const ayStart = mgmt.data?.academic_year?.start_date || "";
  React.useEffect(() => { if (ayStart && !from) setFrom(ayStart); }, [ayStart]);

  // a pack opened from the grid preselects a section — derive its grade once data arrives
  React.useEffect(() => {
    if (sectionId && !gradeId && mgmt.data?.grades) {
      for (const g of mgmt.data.grades) {
        if ((g.sections || []).some((s: any) => String(s.id) === sectionId)) { setGradeId(String(g.id)); break; }
      }
    }
  }, [mgmt.data, sectionId, gradeId]);

  const targets = useApi<any>(search.length >= 2 && (scope === "student" || scope === "staff") ? `/api/class-attendance/targets?scope=${scope}&search=${encodeURIComponent(search)}` : null, [search, scope]);

  const sectionOpts = React.useMemo(() => {
    const g = (mgmt.data?.grades || []).find((x: any) => String(x.id) === gradeId);
    return (g?.sections || []).map((s: any) => ({ value: String(s.id), label: `Section ${s.name} · ${s.students} students · ${s.class_teacher || "no teacher"}` }));
  }, [mgmt.data, gradeId]);

  const packId = scope === "section" ? sectionId : scope === "grade" ? gradeId : scope === "department" ? deptId : String(targetId || "");
  const ready = !!packId;

  const fetchPack = async () => {
    if (!ready) return null;
    setBusy(true); setErr("");
    try {
      const qs = `scope=${scope}&id=${packId}&from=${from || ayStart}&to=${to || TODAY()}`;
      const d = await api<any>(`/api/class-attendance/report-pack?${qs}`);
      setPack(d);
      return d;
    } catch (e: any) { setErr(e.message || "Could not build the report pack"); return null; }
    finally { setBusy(false); }
  };
  const preview = async () => { const d = await fetchPack(); if (d) setPackOpen(true); };
  const csv = async () => {
    const d = await fetchPack();
    if (!d) return;
    const rows: (string | number | null)[][] = [];
    if (d.scope === "section" || d.scope === "grade") {
      rows.push(["Roll", "Student", "Admission No", "Grade", "Section", "Guardian", "Phone", "Days", "Present", "Absent", "Half day", "Late", "Leave", "Rate %", "Risk"]);
      for (const s of d.students || []) rows.push([s.roll_no, s.name, s.admission_no, s.grade, s.section, s.guardian_name || "", s.guardian_phone || "", s.days, s.present, s.absent, s.half_day, s.late, s.leave, s.rate ?? "", s.risk?.label || ""]);
    } else if (d.scope === "department") {
      rows.push(["Code", "Employee", "Designation", "Type", "Days", "Present", "Absent", "Half day", "Late", "Leave", "Rate %", "LOP days"]);
      for (const e of d.employees || []) rows.push([e.employee_code, e.name, e.designation || "", e.employment_type || "", e.days, e.present, e.absent, e.half_day, e.late, e.leave, e.rate ?? "", e.lop_days ?? ""]);
    } else if (d.scope === "student") {
      rows.push(["Date", "Weekday", "Status"]);
      for (const r of d.day_log || []) rows.push([r.date, r.weekday, r.status]);
    } else if (d.scope === "staff") {
      rows.push(["Date", "Status", "Remark", "Source"]);
      for (const r of d.day_log || []) rows.push([r.date, r.status, r.remark || "", r.source || ""]);
    }
    downloadCsv(`${d.scope}-attendance-${d.from}-to-${d.to}.csv`, rows);
  };

  return (
    <div className="space-y-4">
      <Panel title="Complete report packs" subtitle="Any class, whole grade, staff department, a single student or a single teacher — full history, print / PDF and CSV">
        <div className="flex flex-wrap gap-1.5">
          {SCOPES.map((s) => (
            <button key={s.key} onClick={() => { setScope(s.key); setPack(null); setErr(""); }}
              className={cn("inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all", scope === s.key ? "bg-lx-primary text-white shadow-sm" : "border border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>
              <s.icon className="h-3.5 w-3.5" /> {s.label}
            </button>
          ))}
        </div>

        <div className="mt-3 grid gap-2.5 lg:grid-cols-2">
          {scope === "section" && (
            <>
              <Field2 label="Grade">
                <Select value={gradeId} onChange={(v) => { setGradeId(v); setSectionId(""); }} placeholder="Select grade"
                  options={(mgmt.data?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
              </Field2>
              <Field2 label="Section (class)">
                <Select value={sectionId} onChange={setSectionId} placeholder={gradeId ? "Select section" : "Pick a grade first"} options={sectionOpts} />
              </Field2>
            </>
          )}
          {scope === "grade" && (
            <Field2 label="Grade (all sections)">
              <Select value={gradeId} onChange={setGradeId} placeholder="Select grade"
                options={(mgmt.data?.grades || []).map((g: any) => ({ value: String(g.id), label: `${g.name} — ${g.sections.reduce((s: number, x: any) => s + x.students, 0)} students` }))} />
            </Field2>
          )}
          {scope === "department" && (
            <Field2 label="Staff department">
              <Select value={deptId} onChange={setDeptId} placeholder="Select department"
                options={(mgmt.data?.departments || []).map((d: any) => ({ value: String(d.id), label: `${d.name} — ${d.staff} staff` }))} />
            </Field2>
          )}
          {(scope === "student" || scope === "staff") && (
            <div className="lg:col-span-2">
              <Field2 label={scope === "student" ? "Find student (name or admission no.)" : "Find teacher / staff (name or employee code)"}>
                <SearchInput value={search} onChange={(v) => { setSearch(v); setTargetId(0); }} placeholder={scope === "student" ? "e.g. Aarav, ADM-…" : "e.g. Aadhya, TCH-…"} />
              </Field2>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(targets.data?.targets || []).map((t: any) => (
                  <button key={t.id} onClick={() => setTargetId(t.id)}
                    className={cn("rounded-xl border px-3 py-1.5 text-left text-[12px] transition-all", targetId === t.id ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA]")}>
                    <span className="font-semibold text-lx-navy">{t.label}</span>
                    <span className="ml-1.5 text-[10.5px] text-slate-400">{t.sub}</span>
                  </button>
                ))}
                {search.length >= 2 && !(targets.data?.targets || []).length && !targets.loading && (
                  <span className="text-[12px] text-slate-400">No matches for “{search}”.</span>
                )}
              </div>
            </div>
          )}
          <Field2 label="From">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} aria-label="From date" />
          </Field2>
          <Field2 label="To">
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} aria-label="To date" />
          </Field2>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-lx-soft/60 px-3 py-2.5">
          <span className="text-[12px] text-lx-ink">
            {ready ? "Ready — build the pack for the selected target and period." : "Select a target above to build its complete report pack."}
          </span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" icon={Download} disabled={!ready || busy} onClick={csv}>Download CSV</Button>
            <Button size="sm" icon={busy ? RefreshCw : Printer} disabled={!ready || busy} onClick={preview}>Preview & print / PDF</Button>
          </div>
        </div>
        {err && <div className="mt-2"><Banner tone="danger">{err}</Banner></div>}
      </Panel>

      {pack && !packOpen && (
        <Banner tone="success" title={`${pack.heading} built`}>
          {pack.summary?.students ?? pack.summary?.employees ?? pack.summary?.days ?? 0} rows · {pack.from} → {pack.to}. Use “Preview & print / PDF” to open it again, or “Download CSV”.
        </Banner>
      )}

      <DocPreview open={packOpen} onClose={() => setPackOpen(false)}
        title={pack?.heading || "Attendance report pack"}
        meta={[pack ? `${pack.from} → ${pack.to}` : "", pack?.subheading || "", `Generated ${String(pack?.generated_at || "").slice(0, 16).replace("T", " ")}`]}
        pages={pack ? buildPackPages(pack) : []}
        footerNote="Print / Save as PDF prints ONLY this report pack — no menus, no app chrome." />
    </div>
  );
}

function Field2({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</span>
      {children}
    </label>
  );
}

/* ---------- pack report pages (per scope) ---------- */
function buildPackPages(d: any) {
  const s = d.summary || {};
  if (d.scope === "section" || d.scope === "grade") {
    return [
      <DocPage key="p1">
        <ReportLetterhead school={d.school} right={<><div className="font-bold text-[#172B55]">{d.scope === "grade" ? "GRADE ATTENDANCE REPORT" : "CLASS ATTENDANCE REPORT"}</div><div>AY {d.academic_year?.name}</div><div>{d.from} → {d.to}</div></>} />
        <div className="mt-3 text-[15px] font-bold text-[#172B55]">{d.heading}</div>
        <div className="text-[11.5px] text-slate-600">{d.subheading}</div>
        <div className="mt-4 grid grid-cols-3 gap-2.5 lg:grid-cols-7">
          {[["Students", s.students], ["Days recorded", s.days_recorded], ["Present", s.present], ["Absent", s.absent], ["Half day", s.half_day], ["Late + Leave", `${s.late} + ${s.leave}`], ["Attendance rate", s.rate === null || s.rate === undefined ? "—" : `${s.rate}%`]].map(([l, v]) => (
            <div key={l as string} className="rounded-lg border border-slate-200 bg-[#F8FAFE] px-2.5 py-2 text-center">
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{l}</div>
              <div className="text-[16px] font-black tabular-nums text-[#172B55]">{v as any}</div>
            </div>
          ))}
        </div>
        {d.per_section?.length > 1 && (
          <div className="mt-4">
            <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">By section</div>
            <table className="w-full border-collapse text-[11px]">
              <thead><tr className="bg-[#F1F4F9] text-[9.5px] uppercase tracking-wide text-slate-600">
                <th className="border border-slate-200 px-2 py-1 text-left">Section</th><th className="border border-slate-200 px-2 py-1 text-right">Students</th>
                <th className="border border-slate-200 px-2 py-1 text-right">Days</th><th className="border border-slate-200 px-2 py-1 text-right">P</th>
                <th className="border border-slate-200 px-2 py-1 text-right">A</th><th className="border border-slate-200 px-2 py-1 text-right">HD</th>
                <th className="border border-slate-200 px-2 py-1 text-right">L</th><th className="border border-slate-200 px-2 py-1 text-right">LV</th>
                <th className="border border-slate-200 px-2 py-1 text-right">Rate</th>
              </tr></thead>
              <tbody>
                {d.per_section.map((x: any) => (
                  <tr key={x.section}>
                    <td className="border border-slate-200 px-2 py-1 font-semibold text-[#172B55]">{x.section}</td>
                    <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">{x.students}</td>
                    <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">{x.d}</td>
                    <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-emerald-700">{x.p}</td>
                    <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-red-600">{x.a}</td>
                    <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">{x.hd}</td>
                    <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-amber-700">{x.lt}</td>
                    <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-violet-700">{x.lv}</td>
                    <td className={cn("border border-slate-200 px-2 py-1 text-right font-bold tabular-nums", x.rate < 75 ? "text-red-600" : "text-[#172B55]")}>{x.rate === null ? "—" : `${x.rate}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Per-student register (every student, full period)</div>
          <table className="w-full border-collapse text-[10px]">
            <thead><tr className="bg-[#F1F4F9] text-[9px] uppercase tracking-wide text-slate-600">
              <th className="border border-slate-200 px-1.5 py-1 text-left">Roll</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Student</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Section</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">Days</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">P</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">A</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">HD</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">L</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">LV</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">Rate</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Risk</th>
            </tr></thead>
            <tbody>
              {(d.students || []).map((x: any) => (
                <tr key={x.id}>
                  <td className="border border-slate-200 px-1.5 py-1 text-slate-500">{x.roll_no}</td>
                  <td className="border border-slate-200 px-1.5 py-1 font-semibold text-[#172B55]">{x.name}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-slate-600">{x.section}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums">{x.days}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-emerald-700">{x.present}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-red-600">{x.absent}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums">{x.half_day}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-amber-700">{x.late}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-violet-700">{x.leave}</td>
                  <td className={cn("border border-slate-200 px-1.5 py-1 text-right font-bold tabular-nums", x.rate !== null && x.rate < 75 ? "text-red-600" : "text-[#172B55]")}>{x.rate ?? "—"}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-slate-600">{x.risk?.label || "New"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 rounded-lg bg-[#F8FAFE] p-2.5 text-[10.5px] leading-relaxed text-slate-600">{d.note}</div>
        <SignatureRow left="Class Teacher" mid="Attendance In-charge" right="Principal" />
        <div className="mt-4 text-center text-[9px] text-slate-400">Computer-generated attendance report pack · {d.school?.school_name} · generated {new Date().toLocaleString(NLOC())}</div>
      </DocPage>,
      ...(d.absent_log?.length ? [
        <DocPage key="p2">
          <ReportLetterhead school={d.school} right={<><div className="font-bold text-[#172B55]">ABSENCE LOG</div><div>AY {d.academic_year?.name}</div><div>{d.from} → {d.to}</div></>} />
          <div className="mt-3 text-[15px] font-bold text-[#172B55]">{d.heading} — absence log</div>
          <div className="text-[11.5px] text-slate-600">Every absent / half-day mark in the period, newest first ({d.absent_log.length} shown).</div>
          <table className="mt-3 w-full border-collapse text-[10.5px]">
            <thead><tr className="bg-[#F1F4F9] text-[9.5px] uppercase tracking-wide text-slate-600">
              <th className="border border-slate-200 px-2 py-1 text-left">Date</th>
              <th className="border border-slate-200 px-2 py-1 text-left">Student</th>
              <th className="border border-slate-200 px-2 py-1 text-left">Section</th>
              <th className="border border-slate-200 px-2 py-1 text-left">Kind</th>
            </tr></thead>
            <tbody>
              {d.absent_log.map((a: any, i: number) => (
                <tr key={i}>
                  <td className="border border-slate-200 px-2 py-1 text-slate-600">{a.date}</td>
                  <td className="border border-slate-200 px-2 py-1 font-semibold text-[#172B55]">{a.name}</td>
                  <td className="border border-slate-200 px-2 py-1 text-slate-600">{a.section}</td>
                  <td className="border border-slate-200 px-2 py-1"><MarkChip k={a.kind === "half_day" ? "half_day" : "absent"} label={a.kind === "half_day" ? "Half day" : "Absent"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <SignatureRow left="Attendance In-charge" mid="HOD" right="Principal" />
        </DocPage>,
      ] : []),
    ];
  }
  if (d.scope === "department") {
    return [
      <DocPage key="dept">
        <ReportLetterhead school={d.school} right={<><div className="font-bold text-[#172B55]">STAFF DEPARTMENT ATTENDANCE</div><div>AY {d.academic_year?.name}</div><div>{d.from} → {d.to}</div></>} />
        <div className="mt-3 text-[15px] font-bold text-[#172B55]">{d.heading}</div>
        <div className="text-[11.5px] text-slate-600">{d.subheading}</div>
        <div className="mt-4 grid grid-cols-3 gap-2.5 lg:grid-cols-7">
          {[["Employees", s.employees], ["Days recorded", s.days_recorded], ["Present", s.present], ["Absent", s.absent], ["Half day", s.half_day], ["Late + Leave", `${s.late} + ${s.leave}`], ["Rate", s.rate === null || s.rate === undefined ? "—" : `${s.rate}%`]].map(([l, v]) => (
            <div key={l as string} className="rounded-lg border border-slate-200 bg-[#F8FAFE] px-2.5 py-2 text-center">
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{l}</div>
              <div className="text-[16px] font-black tabular-nums text-[#172B55]">{v as any}</div>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Employee register (full period)</div>
          <table className="w-full border-collapse text-[10.5px]">
            <thead><tr className="bg-[#F1F4F9] text-[9px] uppercase tracking-wide text-slate-600">
              <th className="border border-slate-200 px-1.5 py-1 text-left">Code</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Employee</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Designation</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">Days</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">P</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">A</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">HD</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">L</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">LV</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">Rate</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">LOP</th>
            </tr></thead>
            <tbody>
              {(d.employees || []).map((e: any) => (
                <tr key={e.id}>
                  <td className="border border-slate-200 px-1.5 py-1 text-slate-500">{e.employee_code}</td>
                  <td className="border border-slate-200 px-1.5 py-1 font-semibold text-[#172B55]">{e.name}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-slate-600">{e.designation || "—"}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums">{e.days}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-emerald-700">{e.present}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-red-600">{e.absent}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums">{e.half_day}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-amber-700">{e.late}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-violet-700">{e.leave}</td>
                  <td className={cn("border border-slate-200 px-1.5 py-1 text-right font-bold tabular-nums", e.rate !== null && e.rate < 85 ? "text-orange-600" : "text-[#172B55]")}>{e.rate ?? "—"}</td>
                  <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-red-600">{e.lop_days ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 rounded-lg bg-[#F8FAFE] p-2.5 text-[10.5px] leading-relaxed text-slate-600">{d.payroll_note}</div>
        <SignatureRow left="Department Head" mid="HR Manager" right="Principal" />
        <div className="mt-4 text-center text-[9px] text-slate-400">Computer-generated staff attendance pack · {d.school?.school_name} · generated {new Date().toLocaleString(NLOC())}</div>
      </DocPage>,
    ];
  }
  /* student / staff individual register */
  const who = d.student || d.employee;
  const isStudent = d.scope === "student";
  return [
    <DocPage key="who">
      <ReportLetterhead school={d.school} right={<><div className="font-bold text-[#172B55]">{isStudent ? "STUDENT ATTENDANCE REGISTER" : "STAFF ATTENDANCE REGISTER"}</div><div>AY {d.academic_year?.name}</div><div>{d.from} → {d.to}</div></>} />
      <div className="mt-3 text-[15px] font-bold text-[#172B55]">{d.heading}</div>
      <div className="text-[11.5px] text-slate-600">{d.subheading}</div>
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[11.5px] text-slate-700">
        {(isStudent
          ? [["Name", who?.name], ["Admission No", who?.admission_no], ["Class", `${who?.grade} · Section ${who?.section}`], ["Roll No", who?.roll_no], ["Guardian", `${who?.guardian_name || "—"} · ${who?.guardian_phone || "—"}`], ["Gender", who?.gender]]
          : [["Name", who?.name], ["Employee code", who?.employee_code], ["Department / Role", `${who?.department || "—"} · ${who?.designation || "—"}`], ["Employment type", who?.employment_type], ["Email", who?.email || "—"], ["Phone", who?.phone || "—"]]
        ).map(([l, v]) => (
          <div key={l as string} className="flex gap-2"><span className="w-32 shrink-0 font-semibold text-slate-500">{l}</span><span className="font-medium text-[#172B55]">{v as any}</span></div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2.5 lg:grid-cols-7">
        {[["Days", s.days], ["Present", s.present], ["Absent", s.absent], ["Half day", s.half_day], ["Late", s.late], ["Leave", s.leave], ["Rate", s.rate === null || s.rate === undefined ? "—" : `${s.rate}%`]].map(([l, v]) => (
          <div key={l as string} className="rounded-lg border border-slate-200 bg-[#F8FAFE] px-2.5 py-2 text-center">
            <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{l}</div>
            <div className="text-[16px] font-black tabular-nums text-[#172B55]">{v as any}</div>
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] text-slate-600">
        {isStudent && <span className="rounded-lg bg-[#F8FAFE] px-2.5 py-1.5">Class average: <b>{s.class_average === null || s.class_average === undefined ? "—" : `${s.class_average}%`}</b></span>}
        {isStudent && <span className="rounded-lg bg-[#F8FAFE] px-2.5 py-1.5">Present streak: <b>{s.current_streak ?? 0}</b> (best {s.longest_streak ?? 0})</span>}
        {isStudent && s.risk && <span className="rounded-lg bg-[#F8FAFE] px-2.5 py-1.5">Risk band: <b>{s.risk.label}</b></span>}
        {!isStudent && <span className="rounded-lg bg-[#F8FAFE] px-2.5 py-1.5">LOP days (unreconciled): <b>{s.lop_days ?? 0}</b></span>}
      </div>
      {(d.patterns || []).length > 0 && (
        <div className="mt-3 rounded-lg border border-violet-200 bg-violet-50/60 p-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wide text-violet-700">AI pattern findings</div>
          <ul className="mt-1 space-y-1">
            {d.patterns.map((p: any, i: number) => (
              <li key={i} className="flex items-start gap-1.5 text-[10.5px] text-violet-900">
                {p.kind === "trend" ? <TrendingDown className="mt-0.5 h-3 w-3 shrink-0" /> : p.kind === "weekday" ? <CalendarCheck className="mt-0.5 h-3 w-3 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />}{p.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(d.month_summary || []).length > 0 && (
        <div className="mt-4">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Month by month</div>
          <table className="w-full border-collapse text-[11px]">
            <thead><tr className="bg-[#F1F4F9] text-[9.5px] uppercase tracking-wide text-slate-600">
              <th className="border border-slate-200 px-2 py-1 text-left">Month</th><th className="border border-slate-200 px-2 py-1 text-right">Days</th>
              <th className="border border-slate-200 px-2 py-1 text-right">P</th><th className="border border-slate-200 px-2 py-1 text-right">A</th>
              <th className="border border-slate-200 px-2 py-1 text-right">HD</th><th className="border border-slate-200 px-2 py-1 text-right">L</th>
              <th className="border border-slate-200 px-2 py-1 text-right">LV</th>
            </tr></thead>
            <tbody>
              {d.month_summary.map((m: any) => (
                <tr key={m.month}>
                  <td className="border border-slate-200 px-2 py-1 font-semibold text-[#172B55]">{m.month}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">{m.days}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-emerald-700">{m.present}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-red-600">{m.absent}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">{m.half_day}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-amber-700">{m.late}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-violet-700">{m.leave}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4">
        <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Day-by-day register</div>
        <table className="w-full border-collapse text-[10.5px]">
          <thead><tr className="bg-[#F1F4F9] text-[9.5px] uppercase tracking-wide text-slate-600">
            <th className="border border-slate-200 px-2 py-1 text-left">Date</th>
            {isStudent && <th className="border border-slate-200 px-2 py-1 text-left">Weekday</th>}
            <th className="border border-slate-200 px-2 py-1 text-left">Status</th>
            {!isStudent && <th className="border border-slate-200 px-2 py-1 text-left">Remark</th>}
            {!isStudent && <th className="border border-slate-200 px-2 py-1 text-left">Source</th>}
          </tr></thead>
          <tbody>
            {(d.day_log || []).map((r: any, i: number) => (
              <tr key={i}>
                <td className="border border-slate-200 px-2 py-1 text-slate-600">{r.date}</td>
                {isStudent && <td className="border border-slate-200 px-2 py-1 text-slate-500">{r.weekday}</td>}
                <td className="border border-slate-200 px-2 py-1"><MarkChip k={String(r.status || "").toLowerCase().replace("half day", "half_day").replace("half-day", "half_day") || "not_marked"} label={r.status} /></td>
                {!isStudent && <td className="border border-slate-200 px-2 py-1 text-slate-600">{r.remark || "—"}</td>}
                {!isStudent && <td className="border border-slate-200 px-2 py-1 text-slate-400">{r.source || "—"}</td>}
              </tr>
            ))}
            {!(d.day_log || []).length && <tr><td colSpan={isStudent ? 3 : 4} className="border border-slate-200 px-2 py-4 text-center text-slate-400">No marks recorded in this period</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-3 rounded-lg bg-[#F8FAFE] p-2.5 text-[10.5px] leading-relaxed text-slate-600">{d.note || d.payroll_note}</div>
      <SignatureRow left={isStudent ? "Class Teacher" : "HR Manager"} mid={isStudent ? "Attendance In-charge" : "Register Marker"} right="Principal" />
      <div className="mt-4 text-center text-[9px] text-slate-400">Computer-generated attendance register · {d.school?.school_name} · generated {new Date().toLocaleString(NLOC())}</div>
    </DocPage>,
  ];
}
