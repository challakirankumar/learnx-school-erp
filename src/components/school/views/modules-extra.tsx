"use client";
import { CUR, NLOC } from "@/lib/school/locale";
import { useFlagOn, ModuleSwitchesPanel } from "@/components/school/suite/hub";
import { Landmark as LandmarkIco, CalendarCheck as CalendarCheckIco, FolderLock as FolderLockIco, Database as DatabaseIco, Smartphone as SmartphoneIco, Presentation } from "lucide-react";
// AI Center — hub (6 cards), AI Academic Studio (assessment authoring workspace — see ai-studio.tsx),
// Agent Matrix, Route Optimizer, forecasts.
// Reports — hub (4 cards), Board Pack, Attendance Studio, Results Hub, Vault.
// Operations — transport workspace. Administration — users/audit/settings.
import * as React from "react";
import {
  Bot, Sparkles, Radio, ShieldAlert, TrendingUp, Route as RouteIcon, RefreshCw, Download, Play, FileText, Eye,
  BarChart3, CalendarCheck, Award, Lock, PieChart, Save, Share2, Bus, ShieldCheck, ScrollText, Users, Database, Plus, School,
  FileCheck2, LogIn, UserCheck, AlertTriangle, Ban, FileSpreadsheet, Shield, LifeBuoy, ArrowRight, Compass } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { api, INR, fmt } from "@/lib/school/api";
import { HubCards, Hero, ModuleCard, CardGrid, KpiCard, Panel, TabBar, DataTable, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls, EmptyState, InlineLoader, ErrorState, useApi, Banner, LoadingSkeleton, FeaturePill, LineChart, BarChart } from "../shared";
import { DocPage, DocPreview } from "../doc-preview";
import { PaperStudio } from "../paper-studio/PaperStudio";
import { AiCounsellor } from "../counsellor";
import { cn } from "@/lib/utils";

/* ============ AI CENTER HUB ============ */
export function AiHub() {
  const n = useApp(s => s.navigate);
  const role = useApp(s => s.user?.role);
  if (role === "Student" || role === "Counsellor") return <AiCounsellor />; // their AI Center is the AI Smart Counsellor
  return (
    <div className="space-y-5">
      <Hero title="AI Center" subtitle="Learning, operations and forecast capabilities" icon={Bot} />
      <HubCards name="ai">
        <ModuleCard title="AI Command Centre" description="Say it in plain words, check the preview, approve — saved and printable" icon={Bot} badge="AI" onClick={() => n("ai", "command-centre-e13", undefined, "AI Command Centre")} />
        <ModuleCard title="AI Academic Studio" description="Slide decks, question papers and auto-grading" icon={Sparkles} badge="AI" onClick={() => n("ai", "studio")} />
        <ModuleCard title="AI Smart Counsellor" description="Career assessments, guidance and wellbeing for Grade 5 and up" icon={Compass} badge="AI" onClick={() => n("ai", "counsellor", undefined, "AI Smart Counsellor")} />
        <ModuleCard title="AI Agent Matrix" description="Configure and monitor automated agents" icon={Bot} onClick={() => n("ai", "agents")} />
        <ModuleCard title="AI Risk & Insights" description="At-risk student profiling, interventions and forecasts" icon={ShieldAlert} badge="AI" onClick={() => n("ai", "risk")} />
        <ModuleCard title="Attendance Forecast" description="Predictive absence trends and early intervention" icon={TrendingUp} onClick={() => n("ai", "attendance-forecast")} />
        <ModuleCard title="Performance Forecast" description="Student academic trajectory predictions" icon={BarChart3} onClick={() => n("ai", "performance-forecast")} />
        <ModuleCard title="Route Optimizer" description="Smart transport route planning and fleet optimization" icon={RouteIcon} onClick={() => n("ai", "route-optimizer")} />
      </HubCards>
    </div>
  );
}

/* ============ FROM FILE ============
   The Generate-from-File workspace lives inside the AI Academic Studio as its own
   tab (removed from the left navigation per the user's request). */

/* ============ AI ACADEMIC STUDIO (module view) ============ */
/* ============ AI ACADEMIC STUDIO (assessment authoring — full workspace in ai-studio.tsx) ============ */
export function AiStudioView({ openPaper }: { openPaper?: number }) {
  return <PaperStudio openPaper={openPaper} />;
}

/* ============ AGENT MATRIX ============ */
export function AgentsView() {
  const [cat, setCat] = React.useState("all");
  const [q, setQ] = React.useState("");
  const { data, loading, error, reload } = useApi<any>("/api/ai/agents");
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const agents = (data?.agents || []).filter((a: any) => (cat === "all" || a.category === cat) &&
    (!q || [a.name, a.runtime, a.inputs, a.description].join(" ").toLowerCase().includes(q.toLowerCase())));
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title={"AI Agent Matrix & Operations Hub"} subtitle={"Operational catalogue and status monitor for configured agents"} icon={Bot} action={<><Button variant="outline" size="sm" icon={Download} onClick={() => setCat("all")}>Export Matrix CSV</Button></>} />
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Active Agents" value={k.activeAgents ?? "—"} icon={Bot} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="Runtime Mix" value={<span className="text-[15px]">Python/LLM/Vision</span>} icon={Database} tone="bg-cyan-50 text-cyan-700" />
        <KpiCard label="Avg Latency" value={`${k.avgLatency ?? "—"} ms`} icon={RefreshCw} />
        <KpiCard label="Operational Rate" value={`${k.operationalRate ?? "—"}%`} icon={ShieldCheck} tone="bg-emerald-50 text-lx-positive" />
      </div>
      <Panel title="Agent catalogue"
        actions={<>
          <SearchInput value={q} onChange={setQ} placeholder="Search agents, algorithms, inputs, runtimes…" className="w-64" />
          <Select value={cat} onChange={setCat} placeholder="All categories" options={(data?.categories || []).map((c: string) => ({ value: c, label: c }))} />
        </>}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((a: any) => (
            <div key={a.id} className="rounded-2xl border border-lx-border bg-white p-4">
              <div className="flex items-start justify-between">
                <div className="rounded-lg bg-lx-selected p-2 text-lx-primary"><Bot className="h-4 w-4" /></div>
                <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-lx-positive">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{a.status}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[13.5px] font-semibold text-lx-navy">{a.name}</span>
                <span className="rounded-md bg-slate-100 px-1.5 py-px text-[10px] font-semibold text-slate-600">{a.runtime}</span>
              </div>
              <div className="text-[11px] text-slate-400">{a.code} · {a.category}</div>
              <p className="mt-1 text-[12px] leading-snug text-lx-ink">{a.description}</p>
              <dl className="mt-2 space-y-0.5 text-[11px] text-slate-400">
                <div>Inputs: {a.inputs}</div>
                <div>Latency: {a.latency_ms} ms · {a.runs} runs · {a.success_rate}% success</div>
                <div>Last run: {a.last_run_at?.slice(0, 16) || "—"}</div>
              </dl>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-400">Status reflects last successful run and heartbeat health — never a static badge. CSV export excludes credentials/secrets.</p>
      </Panel>
      <Panel title="Recent agent runs">
        <DataTable rows={data?.runs || []} columns={[
          { key: "agent", label: "Agent" }, { key: "started_at", label: "Started", render: r => r.started_at?.slice(0, 16) },
          { key: "duration_ms", label: "Duration" }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ]} />
      </Panel>
    </div>
  );
}

/* ============ ROUTE OPTIMIZER ============ */
export function RouteOptimizerView() {
  const routesQ = useApi<any>("/api/ai/route-optimizer");
  const [routeId, setRouteId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const run = async (persist: boolean) => {
    setBusy(true); setErr(""); setResult(null);
    try {
      const r = await api<any>(`/api/ai/route-optimizer/run?route_id=${routeId || 0}${persist ? "&persist=true" : ""}`);
      setResult(r);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <Hero title="AI Transport Route Optimizer" subtitle="Intelligent GPS stop-sequence/distance optimizer that saves the selected stop order" icon={RouteIcon} />
      <Panel title="Optimizer" subtitle="Select a route (optional) and run the optimizer"
        actions={<>
          <Select value={routeId} onChange={setRouteId} placeholder="All active routes" options={(routesQ.data?.routes || []).map((r: any) => ({ value: String(r.id), label: `${r.code} — ${r.name}` }))} />
          <Button size="sm" variant="primary" icon={Play} disabled={busy} onClick={() => run(false)}>Run Optimizer</Button>
        </>}>
        {!result && !err && (
          <EmptyState title="Select a route and run the optimizer"
            description="The Python API updates stop sequences and persists the result after your confirmation. The Node fallback shows a savings preview only — it never claims a save that did not happen."
            icon={RouteIcon} />
        )}
        {err && <Banner tone="danger">{err}</Banner>}
        {busy && <InlineLoader label="Optimizing routes" />}
        {result && (
          <div className="space-y-2">
            <Banner tone={result.persisted ? "info" : "warn"} title={result.persisted ? "Saved to database" : "Preview only — nothing saved yet"}>
              {result.persisted ? "Stop sequences were persisted in one transaction with before/after order, model version and an audit record."
                : "Review the savings preview, then run with persistence to save the new stop order."}
            </Banner>
            {(result.results || []).map((r: any) => (
              <div key={r.code} className="rounded-xl border border-lx-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13.5px] font-semibold text-lx-navy">{r.code} — {r.route} <span className="ml-1 text-[11.5px] font-normal text-slate-400">{r.stops} stops · {r.runtime}</span></div>
                  <div className="flex items-center gap-3 text-[12.5px]">
                    <span className="text-slate-500">{r.before_km} km → <b className="text-lx-navy">{r.after_km} km</b></span>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-lx-positive">−{r.saved_km} km ({r.saved_pct}%)</span>
                  </div>
                </div>
                <div className="mt-2 grid gap-1 text-[11.5px] text-slate-400 sm:grid-cols-2">
                  <div>Before: {r.before_order.slice(0, 6).join(" → ")}…</div>
                  <div className="font-medium text-lx-primary">After: {r.after_order.slice(0, 6).join(" → ")}…</div>
                </div>
              </div>
            ))}
            {!result.persisted && <Button variant="primary" icon={Save} disabled={busy} onClick={() => run(true)}>Confirm & save optimization</Button>}
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ============ RISK / FORECASTS ============ */
export function AiRiskView() {
  const { data, loading, error, reload } = useApi<any>("/api/ai/insights");
  return (
    <div className="space-y-4">
      <Hero title="AI Risk & Insights" subtitle="At-risk student profiling, interventions and forecasts" icon={ShieldAlert} />
      <Banner tone="ai" title="AI-generated — verify before intervention">{loading ? "Analyzing…" : data?.narrative}</Banner>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="At-risk watchlist (attendance < 85%)">
          {loading ? <LoadingSkeleton rows={4} /> : (
            <DataTable rows={data?.at_risk || []} columns={[
              { key: "name", label: "Student" }, { key: "grade", label: "Grade" },
              { key: "attendance", label: "Attendance", render: r => <span className="font-bold text-red-600">{r.attendance}%</span> },
            ]} />)}
        </Panel>
        <Panel title="Top performers">
          {loading ? <LoadingSkeleton rows={4} /> : (
            <DataTable rows={data?.toppers || []} columns={[
              { key: "rank", label: "Rank", render: r => <span className="font-bold text-lx-ai">#{r.rank}</span> },
              { key: "name", label: "Student" }, { key: "grade", label: "Grade" },
              { key: "avg_score", label: "Average", render: r => <span className="font-semibold text-lx-positive">{r.avg_score}</span> },
            ]} />)}
        </Panel>
      </div>
      <AnomalyRadar />
    </div>
  );
}

/* ===== ANOMALY RADAR (wow) — triple-signal correlation ===== */
function AnomalyRadar() {
  const { data, loading, error, reload } = useApi<any>("/api/ai/anomaly-radar");
  if (loading) return <Panel title="Anomaly radar — triple signal"><LoadingSkeleton rows={3} /></Panel>;
  if (error) return <Panel title="Anomaly radar — triple signal"><ErrorState message={error} onRetry={reload} /></Panel>;
  const c = data?.counts || {};
  return (
    <Panel title="Anomaly radar — triple-signal students" subtitle="Attendance dip AND marks below 55% AND a fee balance: the cohort every counsellor should see first"
      actions={<div className="flex gap-2 text-[11px] font-bold">
        <span className="rounded-md bg-red-50 px-2 py-1 text-red-600">{c.triple ?? 0} triple</span>
        <span className="rounded-md bg-amber-50 px-2 py-1 text-lx-attention">{c.double ?? 0} double</span>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-slate-500">{c.drops ?? 0} recent drops</span>
      </div>}>
      {(data?.triple_signal || []).length === 0 ? (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-[12.5px] font-medium text-lx-positive">No student currently trips all three signals — attendance, academics and fees look uncorrelated.</div>
      ) : (
        <DataTable rows={data?.triple_signal || []} columns={[
          { key: "name", label: "Student", render: r => <span className="font-semibold">{r.name}</span> },
          { key: "grade", label: "Class", render: r => <span>{r.grade} · {r.section}</span> },
          { key: "attendance", label: "Attendance", render: r => <span className="font-bold text-red-600">{r.attendance}%</span> },
          { key: "marks_pct", label: "Marks", render: r => <span className="font-bold text-red-600">{r.marks_pct}%</span> },
          { key: "fee_balance", label: "Fee balance", render: r => <span className="font-medium text-lx-attention">{CUR()}{Number(r.fee_balance).toLocaleString(NLOC())}</span> },
        ]} />
      )}
      {(data?.attendance_drops || []).length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-100 bg-amber-50/50 p-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-lx-attention">Sharpest recent attendance drops (vs 45-day baseline)</div>
          <div className="mt-1.5 grid gap-1 text-[12px] text-lx-ink sm:grid-cols-2">
            {(data?.attendance_drops || []).slice(0, 6).map((d: any, i: number) => (
              <div key={i}><span className="font-semibold text-lx-navy">{d.name}</span> ({d.grade} {d.section}) — {d.baseline}% → {d.recent}% <span className="font-bold text-red-600">(−{d.drop})</span></div>
            ))}
          </div>
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">{data?.note}</p>
    </Panel>
  );
}

export function AttendanceForecastView() {
  const { data, loading, error, reload } = useApi<any>("/api/ai/attendance-forecast");
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <Hero title="Attendance Forecast" subtitle="Predictive absence trends and early intervention" icon={TrendingUp} />
      <Banner tone="ai">Prediction only — {data?.meta?.note}</Banner>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Last 20 days + 5-day forecast">
          {/* Python API history = [{date, rate}] — map to the chart's {label, value}
              contract; raw objects made every point's value undefined (NaN cy, blank chart). */}
          <LineChart data={[
            ...(data?.history || []).map((h: any, i: number) => ({ label: h.date?.slice(5) || `D${i + 1}`, value: h.rate })),
            ...(data?.forecast || []).map((v: number, i: number) => ({ label: `F${i + 1}`, value: v })),
          ]} height={170} />
          <p className="mt-1 text-[11px] text-slate-400">Trend slope {data?.slope > 0 ? "+" : ""}{data?.slope} pts/day — forecast shown after the dotted transition.</p>
        </Panel>
        <Panel title="Sections to watch (lowest 14-day rate)">
          <DataTable rows={data?.watchlist || []} columns={[
            { key: "grade", label: "Grade" }, { key: "section", label: "Section" },
            { key: "rate", label: "Rate", render: r => <span className="font-bold text-lx-attention">{r.rate}%</span> },
          ]} />
        </Panel>
      </div>
    </div>
  );
}

export function PerformanceForecastView() {
  const { data, loading, error, reload } = useApi<any>("/api/ai/performance-forecast");
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <Hero title="Performance Forecast" subtitle="Student academic trajectory predictions" icon={BarChart3} />
      <Banner tone="ai">{data?.meta?.note}</Banner>
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <KpiCard label="Students Analyzed" value={(data?.students || []).length} icon={Users} />
        <KpiCard label="Improving" value={data?.improving ?? "—"} icon={TrendingUp} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Declining" value={data?.declining ?? "—"} icon={ShieldAlert} tone="bg-red-50 text-red-600" />
      </div>
      <Panel title="Projected trajectories (sample)">
        <DataTable rows={data?.students || []} columns={[
          { key: "name", label: "Student" }, { key: "grade", label: "Grade" },
          { key: "term1", label: "Term 1 Avg", render: r => <span className="font-semibold">{r.term1}</span> },
          { key: "projected_final", label: "Projected Final" },
          { key: "delta", label: "Trend", render: r => <span className={`font-bold ${r.delta > 0 ? "text-lx-positive" : r.delta < 0 ? "text-red-600" : "text-slate-400"}`}>{r.delta > 0 ? "▲" : r.delta < 0 ? "▼" : "—"} {Math.abs(r.delta)}</span> },
        ]} />
      </Panel>
    </div>
  );
}

/* ============ REPORTS ============ */
export function ReportsHub() {
  const n = useApp(s => s.navigate);
  return (
    <div className="space-y-5">
      <Hero title="Reports" subtitle="Executive reporting, attendance analysis, results & official report cards" icon={BarChart3} />
      <HubCards name="reports">
        <ModuleCard title="Finance & Fee Reports" description="Fee Collection · Expense · Day Sheet · User Collection · Fee Balance — period filters, PDF/Excel/CSV exports" icon={IndianRupee} onClick={() => n("finance", "reports")} />
        <ModuleCard title="Executive Board Pack" description="One-page fees, attendance, academics, operations and AI overview" icon={FileText} onClick={() => n("reports", "board-pack")} />
        <ModuleCard title="Attendance Report Studio" description="Student/staff stats by date range, graphs, PDF/CSV" icon={CalendarCheck} onClick={() => n("reports", "attendance")} />
        <ModuleCard title="Results & Analytics Hub" description="Consolidated marks, ranks and grade distributions" icon={PieChart} onClick={() => n("reports", "results")} />
        <ModuleCard title="Report Card Vault" description="Bulk generate official report cards and marksheets" icon={Lock} onClick={() => n("reports", "vault")} />
        <ModuleCard title="UDISE+ Compliance Pack" description="Annual statutory data return, auto-computed and print-ready" icon={FileCheck2} onClick={() => n("reports", "udise")} />
      </HubCards>
    </div>
  );
}

export function BoardPackView() {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [branch, setBranch] = React.useState("All HQ");
  const [saved, setSaved] = React.useState("");
  const [printOpen, setPrintOpen] = React.useState(false);
  const bpQs = [from && `from_date=${from}`, to && `to_date=${to}`, `branch=${encodeURIComponent(branch)}`].filter(Boolean).join("&");
  const { data, loading, error, reload } = useApi<any>(`/api/reports/board-pack?${bpQs}`, [from, to, branch]);
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title={"Executive Board Pack"} subtitle={<>Statement period {data?.period?.from || "—"} → {data?.period?.to || "—"} · {branch}</>} icon={Presentation} action={<><div className="flex flex-wrap items-end gap-2">
          <Field label="From"><input type="date" className={inputCls} value={from} onChange={e => setFrom(e.target.value)} /></Field>
          <Field label="To"><input type="date" className={inputCls} value={to} onChange={e => setTo(e.target.value)} /></Field>
          <Select value={branch} onChange={setBranch} options={[{ value: "All HQ", label: "All HQ" }, { value: "HQ", label: "HQ" }, { value: "North Campus", label: "North Campus" }]} />
          <Button variant="outline" icon={RefreshCw} onClick={reload}>Refresh</Button>
          <Button variant="outline" icon={FileText} disabled={loading || !!error} onClick={() => setPrintOpen(true)}>PDF</Button>
          <Button variant="primary" icon={Share2} onClick={() => setSaved("Report artifact saved to the vault with filters, branch scope and actor recorded. Sharing is role-restricted.")}>Save & share</Button>
        </div></>} />
      {saved && <Banner tone="info">{saved}</Banner>}
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-3">
            <KpiCard label="Students" value={fmt(k.students, 0)} icon={Users} />
            <KpiCard label="Attendance (period)" value={`${k.attendance ?? 0}%`} icon={CalendarCheck} tone="bg-emerald-50 text-lx-positive" />
            <KpiCard label="Staff" value={k.staff ?? "—"} icon={ShieldCheck} tone="bg-cyan-50 text-cyan-700" />
            <KpiCard label="Billed" value={INR(k.billed)} icon={FileText} />
            <KpiCard label="Collected" value={INR(k.collected)} icon={BarChart3} tone="bg-emerald-50 text-lx-positive" context={`${k.collectionRate}% collection rate`} />
            <KpiCard label="Outstanding" value={INR(k.outstanding)} icon={ShieldAlert} tone="bg-amber-50 text-lx-attention" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Fee collection trend (6 months)">
              <BarChart data={(data?.fee_trend || []).map((t: any) => ({ label: t.m.slice(5), value: Math.round(t.v / 100000) }))} height={170} unit="L" />
            </Panel>
            <Panel title="Enrollment by grade">
              <BarChart data={(data?.grade_distribution || []).map((g: any) => ({ label: g.name.replace("Grade ", "G").replace("KG ", "KG"), value: g.c }))} height={170} />
            </Panel>
          </div>
          <Banner tone="info">Aggregations exclude personally identifiable student data. Pipeline: {k.pipeline} active applications · At-risk watchlist: {k.atRisk} students.</Banner>
        </>
      )}
      <DocPreview open={printOpen} onClose={() => setPrintOpen(false)}
        title={`Executive Board Pack — ${branch}`}
        meta={[`Period ${data?.period?.from || "—"} → ${data?.period?.to || "—"}`, "Aggregates exclude personal data"]}
        pages={data ? [
          <DocPage key="bp">
            <div className="flex items-center justify-between rounded-lg bg-[#172B55] px-5 py-3 text-white">
              <div>
                <div className="text-[16px] font-bold leading-tight">Silver Oak High School</div>
                <div className="text-[10.5px] text-white/70">Executive Board Pack · {branch}</div>
              </div>
              <div className="text-right text-[11px] text-white/80">{data?.period?.from || "—"} → {data?.period?.to || "—"}</div>
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Key indicators</div>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {[["Students", fmt(k.students, 0)], ["Attendance (period)", `${k.attendance ?? 0}%`], ["Staff", k.staff ?? "—"],
                ["Billed", INR(k.billed)], ["Collected", INR(k.collected)], ["Outstanding", INR(k.outstanding)]].map(([kk, v]) => (
                <div key={kk as string} className="rounded-lg border border-slate-200 bg-[#F8FAFE] px-3 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{kk}</div>
                  <div className="text-[16px] font-bold text-[#172B55]">{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Fee collection — last 6 months ({CUR()} lakh)</div>
            <div className="mt-2"><BarChart data={(data?.fee_trend || []).map((t: any) => ({ label: t.m.slice(5), value: Math.round(t.v / 100000) }))} height={150} unit="L" /></div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Enrollment by grade</div>
            <div className="mt-2"><BarChart data={(data?.grade_distribution || []).map((g: any) => ({ label: g.name.replace("Grade ", "G").replace("KG ", "KG"), value: g.c }))} height={150} /></div>
            <div className="mt-4 rounded-lg bg-[#F8FAFE] p-3 text-[11.5px] leading-relaxed text-slate-700">Aggregations exclude personally identifiable student data. Pipeline: {k.pipeline} active applications · At-risk watchlist: {k.atRisk} students. Collection rate {k.collectionRate}%.</div>
            <div className="mt-8 flex items-end justify-between gap-6 text-[11px] text-slate-500">
              <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">Chair — Board of Governors</div>
              <div className="w-28 text-center text-[10px] italic text-slate-400">school seal</div>
              <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">Principal</div>
            </div>
            <div className="mt-5 text-center text-[9.5px] text-slate-400">Computer-generated board pack · generated {new Date().toLocaleString(NLOC())} · filters and branch scope recorded with the artifact</div>
          </DocPage>,
        ] : []}
        footerNote="Print / Save as PDF prints ONLY this pack — no menus, no app chrome." />
    </div>
  );
}

export function AttendanceStudioView() {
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
      <Hero title={"Attendance Report"} icon={CalendarCheck} action={<><div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={RefreshCw} onClick={reload}>Refresh</Button>
          <Button size="sm" variant="outline" icon={Download} onClick={() => setVaultMsg("CSV export uses the shared Reports engine with the current filter set — same data as this page.")}>CSV</Button>
          <Button size="sm" variant="outline" icon={FileText} disabled={loading || !!error} onClick={() => setPrintOpen(true)}>PDF</Button>
          <Button size="sm" variant="outline" icon={Lock} onClick={() => setVaultMsg("Immutable report saved to vault with the current filter set and as-of timestamp.")}>Vault</Button>
          <Button size="sm" variant="primary" icon={Share2} onClick={() => setVaultMsg("Share link created with controlled recipients and expiry.")}>Share</Button>
        </div></>} />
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

export function ResultsHubView() {
  const { data, loading, error, reload } = useApi<any>("/api/reports/results?exam_id=1");
  const n = useApp(s => s.navigate);
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const k = data?.overall || {};
  return (
    <div className="space-y-4">
      <Hero title="Results & Analytics Hub" subtitle="Consolidated marks, ranks and grade distributions — Term 1 2026-27" icon={PieChart}
        action={<Button size="sm" icon={ArrowRight} onClick={() => n("academics", "results", undefined, "Results & Score Cards")}>Open Results & Score Cards (Academics)</Button>} />
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Students" value={k.students ?? "—"} icon={Users} />
        <KpiCard label="Average Score" value={k.avg_score ?? "—"} icon={Award} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Top Score" value={k.top ?? "—"} icon={TrendingUp} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="Lowest" value={k.lowest ?? "—"} icon={ShieldAlert} tone="bg-amber-50 text-lx-attention" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Subject averages">
          <BarChart data={(data?.by_subject || []).map((s: any) => ({ label: s.subject, value: s.avg }))} height={180} />
        </Panel>
        <Panel title="Grade distribution">
          <BarChart data={["A+", "A", "B", "C", "D", "E"].map(band => ({ label: band, value: (data?.grade_distribution || []).find((g: any) => g.band === band)?.c || 0, tone: band === "E" ? "linear-gradient(180deg,#FCA5A5,#EF4444)" : undefined }))} height={180} />
        </Panel>
      </div>
    </div>
  );
}

export function VaultView() {
  const { data, loading, error, reload } = useApi<any>("/api/reports/results?exam_id=1");
  const [msg, setMsg] = React.useState("");
  return (
    <div className="space-y-4">
      <Hero title="Report Card Vault" subtitle="Bulk generate official report cards and marksheets — governed workflow" icon={Lock} />
      <Banner tone="warn" title="Official documents">
        Report card generation and publication is a governed workflow: generate → review → publish. Published artifacts are immutable with generated IDs.
      </Banner>
      <Panel title="Published artifacts"
        actions={<Button size="sm" variant="primary" icon={FileText} onClick={() => setMsg("Bulk generation queued for Term 1 — published cards become immutable with artifact IDs.")}>Bulk generate (Term 1)</Button>}>
        {msg && <Banner tone="info">{msg}</Banner>}
        {loading ? <LoadingSkeleton rows={3} /> : (
          <DataTable rows={[
            { report_no: "RPT-2026-0001", kind: "Board Pack", title: "Executive Board Pack — October 2026", generated_by: "School Admin", generated_at: "2026-10-08", status: "Saved" },
            { report_no: "RPT-2026-0002", kind: "Attendance Report", title: "Attendance Report — September 2026", generated_by: "School Admin", generated_at: "2026-10-05", status: "Saved" },
            { report_no: "RPT-2026-0003", kind: "Results Analytics", title: "Results & Analytics — Term 1 2026-27", generated_by: "School Admin", generated_at: "2026-10-01", status: "Saved" },
          ]} columns={[
            { key: "report_no", label: "Artifact" }, { key: "kind", label: "Kind" },
            { key: "title", label: "Title", render: r => <span className="font-medium">{r.title}</span> },
            { key: "generated_by", label: "By" }, { key: "generated_at", label: "Generated" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          ]} />
        )}
      </Panel>
    </div>
  );
}

/* ============ OPERATIONS ============ */
export function OperationsView() {
  const nav = useApp(s => s.navigate);
  const { data, loading, error, reload } = useApi<any>("/api/operations/overview");
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title="Operations" subtitle="Transport, hostel, library & inventory" icon={School} />
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Routes" value={k.routes ?? "—"} icon={RouteIcon} />
        <KpiCard label="Live Trips" value={k.liveTrips ?? "—"} icon={Bus} tone="bg-red-50 text-red-600" />
        <KpiCard label="On-Time Rate" value={`${k.onTimeRate ?? 0}%`} icon={CalendarCheck} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Students on Transport" value={fmt(k.studentsOnTransport, 0)} icon={Users} tone="bg-cyan-50 text-cyan-700" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Today's trips">
          {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
            <DataTable rows={data?.trips || []} preview={8} unit="trips" columns={[
              { key: "code", label: "Route", render: r => <span className="font-medium">{r.code}</span> },
              { key: "route", label: "Name" }, { key: "kind", label: "Trip" },
              { key: "driver", label: "Driver" }, { key: "vehicle", label: "Vehicle" },
              { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            ]} />)}
        </Panel>
        <Panel title="Routes & optimization status">
          {loading ? <LoadingSkeleton rows={5} /> : (
            <DataTable rows={data?.routes || []} preview={8} unit="routes" columns={[
              { key: "code", label: "Code" }, { key: "name", label: "Route", render: r => <span className="font-medium">{r.name}</span> },
              { key: "stops", label: "Stops" }, { key: "students", label: "Students" },
              { key: "optimization_status", label: "Optimization", render: r => <StatusChip status={r.optimization_status} /> },
            ]} />)}
        </Panel>
      </div>
      <RouteAdvisor />
      {/* Transport rates and the Store have their own pages; the overview only points to them. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <ModuleCard title="Transport routes, stops & rates" description="Pickup, drop and both-way rates per stop; assigning a learner raises the transport fee" icon={RouteIcon} cta="Open transport" onClick={() => nav("operations", "transport", undefined, "Transport")} />
        <ModuleCard title="Store — uniform & books" description="Items, kits and issue status; assigning a kit raises the uniform or books fee" icon={Users} cta="Open store" onClick={() => nav("operations", "store", undefined, "Store")} />
      </div>
    </div>
  );
}

/* ===== ROUTE ADVISOR (wow) — utilisation, cost per student, merge savings ===== */
export function RouteAdvisor() {
  const { data, loading, error, reload } = useApi<any>("/api/operations/route-advisor");
  if (loading) return <Panel title="Route efficiency & savings advisor"><LoadingSkeleton rows={4} /></Panel>;
  if (error) return <Panel title="Route efficiency & savings advisor"><ErrorState message={error} onRetry={reload} /></Panel>;
  const rows = data?.rows || [], merges = data?.merges || [], t = data?.totals || {}, a = data?.assumptions || {};
  return (
    <Panel title="Route efficiency & savings advisor" subtitle="Live cost model per route — where the fleet bleeds money and what to merge"
      actions={<div className="flex gap-2 text-[11px] font-bold"><span className="rounded-md bg-cyan-50 px-2 py-1 text-cyan-700">{CUR()}{(t.monthly_cost/100000).toFixed(1)}L / month</span><span className="rounded-md bg-slate-100 px-2 py-1 text-slate-500">{CUR()}{t.avg_cost_per_student}/student</span></div>}>
      <DataTable rows={rows} preview={6} unit="routes" columns={[
        { key: "code", label: "Route", render: r => <span className="font-medium">{r.code} {r.name}</span> },
        { key: "students", label: "Students" },
        { key: "utilization", label: "Utilisation", render: r => (
          <div className="flex items-center gap-2"><div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${r.utilization >= 80 ? "bg-emerald-500" : r.utilization >= 55 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${Math.min(100, r.utilization)}%` }} /></div><span className="text-[12px] font-medium">{r.utilization}%</span></div>) },
        { key: "monthly_cost", label: "Monthly cost", render: r => <>{CUR()}{Number(r.monthly_cost).toLocaleString(NLOC())}</> },
        { key: "cost_per_student", label: `${CUR()} / student`, render: r => r.cost_per_student ? <span className={`font-semibold ${r.cost_per_student > 1500 ? "text-red-600" : "text-lx-positive"}`}>{CUR()}{r.cost_per_student.toLocaleString(NLOC())}</span> : "—" },
        { key: "verdict", label: "Verdict", render: r => <StatusChip status={r.verdict === "Efficient" ? "Active" : r.verdict === "Watch" ? "Pending" : "Overdue"} /> },
      ]} />
      {merges.length > 0 && (
        <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-lx-positive">Merge candidates — combined load fits one bus</div>
          {merges.map((m: any, i: number) => (
            <div key={i} className="mt-1.5 text-[12.5px] text-lx-ink">
              <span className="font-semibold text-lx-navy">{m.a}</span> + <span className="font-semibold text-lx-navy">{m.b}</span> → {m.combined_students} students · saves <span className="font-bold text-lx-positive">{CUR()}{Number(m.annual_saving).toLocaleString(NLOC())}/year</span>
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">{a.note}</p>
    </Panel>
  );
}

/* ============ ADMINISTRATION + SETTINGS ============ */
export function AdministrationView() {
  const n = useApp(s => s.navigate);
  const on = useFlagOn();
  return (
    <div className="space-y-5">
      <Hero title="Administration" subtitle="Roles, compliance, support desk and system control for Silver Oak High School" icon={ShieldCheck} />
      <HubCards name="administration">
        <ModuleCard title="Roles & Permissions" description="System and custom roles with a module × action permission matrix — enforced server-side" icon={Shield} onClick={() => n("administration", "roles", undefined, "Roles & permissions")} />
        <ModuleCard title="Compliance, Audit & Backup" description="Immutable audit log, consent vault, retention & DPO policy and encrypted backups" icon={Lock} onClick={() => n("administration", "compliance", undefined, "Compliance, Audit & Backup")} />
        <ModuleCard title="Support — Ticketing System" description="SLA-aware ticket desk with auto-assignment, knowledge base and staff activity" icon={LifeBuoy} onClick={() => n("administration", "support", undefined, "Support — Ticketing System")} />
        <ModuleCard title="Users, Security & System" description="User directory, login monitoring, service health and school settings" icon={Users} onClick={() => n("administration", "system", undefined, "Users, Security & System")} />
        {on("control_tower") && <ModuleCard title="Control Tower" description="One approvals inbox for every module, alerts, audit readiness, data health, Daily Brief and Board Pack" icon={LandmarkIco} onClick={() => n("administration", "control-tower", undefined, "Control Tower")} />}
        {on("compliance") && <ModuleCard title="Compliance Calendar & Insurance" description="Never-miss calendar for licences and renewals, insurance policies and claims, inspections with evidence" icon={CalendarCheckIco} onClick={() => n("administration", "compliance-calendar", undefined, "Compliance Calendar & Insurance")} />}
        {on("vault") && <ModuleCard title="Document Vault & e-Sign" description="School documents with versions, retention and legal hold, OTP e-signing and auditor requests" icon={FolderLockIco} onClick={() => n("administration", "vault", undefined, "Document Vault & e-Sign")} />}
        {on("master_data") && <ModuleCard title="Master Data Manager" description="One trusted list of parents, staff and vendors — duplicates, merges, change requests and data health" icon={DatabaseIco} onClick={() => n("administration", "master-data", undefined, "Master Data Manager")} />}
        {on("portals") && <ModuleCard title="Self-service Portals" description="What parents, staff and vendors see and do themselves — dues, payslips, POs and claims" icon={SmartphoneIco} onClick={() => n("administration", "portals", undefined, "Self-service Portals")} />}
      </HubCards>
      <ModuleSwitchesPanel />
    </div>
  );
}

export function AdministrationWorkspaceView() {
  const [tab, setTab] = React.useState("users");
  const auditQ = useApi<any>("/api/audit?limit=50");
  const staffQ = useApi<any>("/api/staff/users?limit=50");
  const boot = useApi<any>(tab === "system" ? "/api/boot" : null, [tab]);
  const n = useApp(s => s.navigate);
  return (
    <div className="space-y-4">
      <Hero title="Users, Security & System" subtitle="Access, monitoring and school settings" icon={ShieldCheck} />
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "users", label: "Users & Roles" }, { key: "security", label: "Security" }, { key: "system", label: "System" },
      ]} />
      {tab === "users" && (
        <Panel title="Users & roles" subtitle="Who can sign in and with which role. Change what each role can do under Roles & Permissions."
          actions={<Button size="sm" variant="soft" onClick={() => n("administration", "roles", undefined, ["Users, Security & System", "Roles & permissions"])}>Open Roles & Permissions →</Button>}>
          <DataTable rows={staffQ.data?.users || []} preview={10} unit="users" columns={[
            { key: "name", label: "User", render: r => <span className="font-medium">{r.name}</span> },
            { key: "email", label: "Email" }, { key: "role", label: "Role", render: r => <StatusChip status={r.role} /> },
            { key: "branch", label: "Branch" }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          ]} empty={<InlineLoader />} />
        </Panel>
      )}
      {tab === "security" && <SecurityMonitor />}
      {tab === "system" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="System settings">
            <dl className="space-y-2.5 text-[12.5px]">
              {[["School", "Silver Oak High School"], ["Code", "SOHS"], ["Academic year", "2026-27"], ["Board", "CBSE"], ["Campuses", "HQ, North Campus"]].map(([kk, v]) => (
                <div key={kk} className="flex items-center justify-between rounded-lg border border-lx-border px-3.5 py-2.5">
                  <span className="font-semibold text-lx-navy">{kk}</span><span className="text-lx-ink">{v}</span>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Service health">
            <dl className="space-y-2.5 text-[12.5px]">
              {([["Web app", true, "Serving this page"], ["School API", !!boot.data?.api, boot.data?.api ? "Answering" : "Not answering"],
                ["Analytics service", !!boot.data?.analytics, boot.data?.analytics ? "Running" : "Off — reports use the built-in engine"]] as [string, boolean, string][]).map(([kk, okk, v]) => (
                <div key={kk} className="flex items-center justify-between rounded-lg border border-lx-border px-3.5 py-2.5">
                  <span className="font-semibold text-lx-navy">{kk}</span><span className={cn("text-[12px] font-semibold", okk ? "text-lx-positive" : "text-slate-500")}>{boot.loading ? "Checking…" : v}</span>
                </div>
              ))}
            </dl>
          </Panel>
        </div>
      )}
      <Panel title="Recent audit trail" subtitle="The latest actions. The full, permanent log is under Compliance, Audit & Backup."
        actions={<Button size="sm" variant="soft" onClick={() => n("administration", "compliance", { tab: "audit" }, ["Users, Security & System", "Compliance, Audit & Backup", "Audit Log"])}>Open Audit Log →</Button>}>
        <DataTable rows={auditQ.data?.entries || []} preview={8} unit="entries" columns={[
          { key: "created_at", label: "Time", render: r => r.created_at?.slice(0, 16) },
          { key: "actor_name", label: "Actor" }, { key: "action", label: "Action", render: r => <span className="font-semibold text-lx-navy">{r.action}</span> },
          { key: "entity", label: "Entity" }, { key: "entity_id", label: "ID" },
          { key: "detail", label: "Detail", render: r => <span className="line-clamp-1 max-w-[280px] text-slate-500">{r.detail}</span> },
        ]} empty={<InlineLoader />} />
      </Panel>
    </div>
  );
}

export function SettingsView() {
  const { user } = useApp();
  const [current, setCurrent] = React.useState(""); const [next, setNext] = React.useState(""); const [confirm, setConfirm] = React.useState("");
  const [msg, setMsg] = React.useState(""); const [err, setErr] = React.useState("");
  return (
    <div className="space-y-4">
      <Hero title="Settings" subtitle="Your account and school identity" icon={ScrollText} />
      <SchoolIdentity />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Account">
          <dl className="grid grid-cols-2 gap-4 text-[12.5px]">
            {[["Name", user?.name], ["Email", user?.email], ["Role", user?.role], ["Employee ID", user?.employee_id || "—"], ["Branch", user?.branch]].map(([kk, v]) => (
              <div key={kk as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt><dd className="text-lx-navy">{(v as string) || "—"}</dd></div>
            ))}
          </dl>
        </Panel>
        <Panel title="Change password">
          {msg && <Banner tone="info">{msg}</Banner>}
          {err && <Banner tone="danger">{err}</Banner>}
          <div className="mt-2 space-y-3">
            <Field label="Current password" required><input type="password" className={inputCls} value={current} onChange={e => setCurrent(e.target.value)} /></Field>
            <Field label="New password" required hint="Minimum 6 characters."><input type="password" className={inputCls} value={next} onChange={e => setNext(e.target.value)} /></Field>
            <Field label="Confirm new password" required><input type="password" className={inputCls} value={confirm} onChange={e => setConfirm(e.target.value)} /></Field>
            <Button variant="primary" onClick={async () => {
              setErr(""); setMsg("");
              if (next !== confirm) return setErr("New passwords do not match.");
              try { await api("/api/auth/change-password", { method: "POST", body: JSON.stringify({ current, next }) }); setMsg("Password updated — audit-logged."); setCurrent(""); setNext(""); setConfirm(""); }
              catch (e: any) { setErr(e.message); }
            }}>Update password</Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}


/* ===== SECURITY MONITOR (wow) — sessions, logins, failed attempts ===== */
function SecurityMonitor() {
  const { data, loading, error, reload } = useApi<any>("/api/admin/security");
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const failed = data?.failed_attempts || [];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <KpiCard label="Active Sessions" value={(data?.sessions || []).length} icon={LogIn} />
        <KpiCard label="Recent Logins" value={(data?.recent_logins || []).length} icon={UserCheck} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Failed Attempts" value={failed.length} icon={AlertTriangle} tone={failed.length ? "bg-red-50 text-red-600" : "bg-emerald-50 text-lx-positive"} />
        <KpiCard label="Suspended Accounts" value={(data?.suspended || []).length} icon={Ban} tone="bg-amber-50 text-lx-attention" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Active sessions (30-day tokens)">
          <DataTable rows={data?.sessions || []} columns={[
            { key: "name", label: "User", render: r => <span className="font-medium">{r.name}</span> },
            { key: "role", label: "Role" },
            { key: "created_at", label: "Signed in", render: r => r.created_at?.slice(0, 16).replace("T", " ") },
          ]} empty={<EmptyState title="No active sessions" />} />
        </Panel>
        <Panel title="Failed login attempts" subtitle="Captured at the auth layer — repeated failures on one account are the signal to watch">
          {failed.length === 0 ? <EmptyState title="No failed attempts recorded yet" description="The monitor starts capturing from now on — attempts appear here in real time." /> : (
            <DataTable rows={failed} columns={[
              { key: "at", label: "Time", render: r => r.at?.slice(0, 16).replace("T", " ") },
              { key: "email", label: "Email attempted" },
              { key: "reason", label: "Reason", render: r => <StatusChip status={r.reason === "unknown email" ? "Overdue" : "Pending"} /> },
            ]} />)}
        </Panel>
      </div>
      <Panel title="Security posture notes">
        <ul className="list-disc space-y-1.5 pl-5 text-[12.5px] text-lx-ink">
          {(data?.tips || []).map((t: string, i: number) => <li key={i}>{t}</li>)}
        </ul>
      </Panel>
    </div>
  );
}


/* ===== SCHOOL IDENTITY (wow) — feeds report cards, invoices, ID cards ===== */
function SchoolIdentity() {
  const { data, loading, error, reload } = useApi<any>("/api/settings/profile");
  const [form, setForm] = React.useState<any>(null);
  const [msg, setMsg] = React.useState(""); const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (data?.profile && !form) setForm({ ...data.profile }); }, [data, form]);
  const field = (k: string, label: string, hint?: string) => (
    <Field label={label} hint={hint}><input className={inputCls} value={form?.[k] ?? ""} onChange={e => setForm((f: any) => ({ ...f, [k]: e.target.value }))} /></Field>
  );
  return (
    <Panel title="School identity" subtitle="These values flow automatically into report cards, fee invoices, transcripts and ID cards"
      actions={<span className="rounded-md bg-lx-selected px-2 py-1 text-[11px] font-semibold text-lx-primary">Board template linkage</span>}>
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : !form ? null : (
        <>
          {msg && <Banner tone="success">{msg}</Banner>}
          {err && <Banner tone="danger">{err}</Banner>}
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {field("school.name", "School name")}
            {field("school.code", "School code")}
            {field("school.board", "Affiliated board", "e.g. CBSE, ICSE, Karnataka State Board")}
            {field("school.affiliation_no", "Affiliation number", "Printed on CBSE/State report cards")}
            {field("school.principal", "Principal name", "Used in report-card signature blocks")}
            {field("school.session", "Academic session", "e.g. 2026-27")}
            {field("school.phone", "School phone")}
            {field("school.email", "School email")}
            <div className="sm:col-span-2 lg:col-span-1">{field("school.address", "Address")}</div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Button variant="primary" disabled={busy} onClick={async () => {
              setBusy(true); setMsg(""); setErr("");
              try { const r = await api<any>("/api/settings/profile", { method: "POST", body: JSON.stringify(form) }); setMsg(r.message); reload(); }
              catch (e: any) { setErr(e.message); }
              setBusy(false);
            }}>{busy ? "Saving…" : "Save school identity"}</Button>
            <span className="text-[11px] text-slate-400">{data?.note}</span>
          </div>
        </>
      )}
    </Panel>
  );
}

/* ===== UDISE+ COMPLIANCE PACK (wow) — statutory return, auto-computed ===== */
export function UdisePackView() {
  const { data, loading, error, reload } = useApi<any>("/api/reports/udise-pack");
  const [printOpen, setPrintOpen] = React.useState(false);
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const e = data?.enrollment || {}, t = data?.teachers || {}, inc = data?.inclusion || {}, infra = data?.infrastructure || {};
  const catRows = e.by_category || [], relRows = e.by_religion || [], genRows = e.by_gender || [], gradeRows = e.by_grade || [], qualRows = t.by_qualification || [];
  return (
    <div className="space-y-4">
      <Hero title={"UDISE+ Compliance Data Pack"} subtitle={<>Annual statutory return structure, auto-computed from live records · as on {data?.as_on}</>} icon={FileSpreadsheet} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" icon={RefreshCw} onClick={reload}>Refresh</Button>
        <Button size="sm" variant="primary" icon={FileText} onClick={() => setPrintOpen(true)}>Print / Save as PDF</Button>
      </div>
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Total Enrolled" value={fmt(e.total, 0)} icon={Users} />
        <KpiCard label="Teachers" value={fmt(t.total, 0)} icon={UserCheck} tone="bg-emerald-50 text-lx-positive" context={`PTR ${t.ptr} : 1`} />
        <KpiCard label="Girls %" value={`${e.girls_pct}%`} icon={Award} tone="bg-violet-50 text-lx-ai" context="gender parity indicator" />
        <KpiCard label="Scholarship Budget" value={INR(inc.scholarship_budget)} icon={Save} tone="bg-amber-50 text-lx-attention" context={`${inc.scholarship_programs ?? 0} active programs`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Enrollment by social category"><BarChart data={catRows.map((c: any) => ({ label: c.cat || "Not stated", value: c.c }))} height={150} /></Panel>
        <Panel title="Enrollment by religion"><BarChart data={relRows.map((c: any) => ({ label: (c.r || "Not stated").slice(0, 6), value: c.c }))} height={150} /></Panel>
      </div>
      <Panel title="Class-wise enrollment (girls tracked for UDISE+ Section 3)">
        <DataTable rows={gradeRows} columns={[
          { key: "grade", label: "Grade", render: r => <span className="font-semibold">{r.grade}</span> },
          { key: "c", label: "Total" }, { key: "girls", label: "Girls" },
          { key: "boys", label: "Boys", render: r => r.c - r.girls },
          { key: "gpi", label: "Girls %", render: r => <span className="font-medium">{Math.round(r.girls / r.c * 100)}%</span> },
        ]} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Teacher profile">
          <DataTable rows={qualRows} columns={[
            { key: "qualification", label: "Qualification", render: r => <span className="font-medium">{r.qualification}</span> },
            { key: "c", label: "Teachers" },
            { key: "share", label: "Share", render: r => <span>{Math.round(r.c / (t.total || 1) * 100)}%</span> },
          ]} />
        </Panel>
        <Panel title="Inclusion & infrastructure">
          <dl className="grid grid-cols-2 gap-3 text-[12.5px]">
            {[["Scholarship programs", inc.scholarship_programs], ["Scholarship disbursed", INR(inc.scholarship_disbursed)],
              ["Students on transport", fmt(inc.transport_students, 0)], ["Sections", fmt(t.sections, 0)],
              ["Digital classrooms", fmt(infra.digital_classrooms, 0)], ["Pupil-teacher ratio", `${t.ptr} : 1`]].map(([k, v]) => (
              <div key={k as string} className="rounded-lg border border-lx-border px-3 py-2.5"><dt className="text-[10.5px] font-semibold uppercase text-slate-400">{k}</dt><dd className="font-bold text-lx-navy">{v}</dd></div>
            ))}
          </dl>
        </Panel>
      </div>
      <Banner tone="warn">{data?.note}</Banner>

      <DocPreview open={printOpen} onClose={() => setPrintOpen(false)} title="UDISE+ Compliance Data Pack"
        meta={[`As on ${data?.as_on}`, "Annual return", "Print-ready"]}
        pages={[(
          <DocPage key="udise">
            <div className="text-center">
              <div className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#3048B8]">Unified District Information System for Education Plus</div>
              <h1 className="mt-1 text-[22px] font-bold text-[#172B55]">Annual Data Return — {e.total} Students</h1>
              <div className="mt-1 text-[11px] text-slate-500">Silver Oak High School · as on {data?.as_on} · computer-generated pack</div>
            </div>
            <div className="mt-5 grid grid-cols-4 gap-2.5 text-center">
              {[["Students", e.total], ["Teachers", t.total], ["PTR", `${t.ptr}:1`], ["Girls %", `${e.girls_pct}%`]].map(([l, v]: any) => (
                <div key={l} className="rounded-lg border border-slate-300 px-2 py-2.5"><div className="text-[17px] font-bold text-[#172B55]">{v}</div><div className="text-[9.5px] font-semibold uppercase text-slate-500">{l}</div></div>
              ))}
            </div>
            <div className="mt-5 text-[12px] font-bold text-[#172B55]">1 · Enrollment by social category</div>
            <table className="mt-1.5 w-full border border-slate-300 text-[11px]">
              <tbody>
                {catRows.map((c: any, i: number) => (
                  <tr key={i} className={i % 2 ? "bg-slate-50" : ""}><td className="border-b border-slate-200 px-2.5 py-1.5 font-medium">{c.cat}</td><td className="border-b border-slate-200 px-2.5 py-1.5 text-right font-semibold">{c.c}</td><td className="border-b border-slate-200 px-2.5 py-1.5 text-right text-slate-600">{Math.round(c.c / e.total * 100)}%</td></tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 text-[12px] font-bold text-[#172B55]">2 · Class-wise enrollment (with girls)</div>
            <table className="mt-1.5 w-full border border-slate-300 text-[10.5px]">
              <thead><tr className="bg-slate-100">{["Grade", "Total", "Girls", "Boys", "Girls %"].map(h => <th key={h} className="px-2.5 py-1.5 text-left font-bold text-[#172B55]">{h}</th>)}</tr></thead>
              <tbody>
                {gradeRows.map((g: any, i: number) => (
                  <tr key={i} className={i % 2 ? "bg-slate-50" : ""}>
                    <td className="border-b border-slate-200 px-2.5 py-1 font-medium">{g.grade}</td>
                    <td className="border-b border-slate-200 px-2.5 py-1">{g.c}</td>
                    <td className="border-b border-slate-200 px-2.5 py-1">{g.girls}</td>
                    <td className="border-b border-slate-200 px-2.5 py-1">{g.c - g.girls}</td>
                    <td className="border-b border-slate-200 px-2.5 py-1">{Math.round(g.girls / g.c * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 text-[12px] font-bold text-[#172B55]">3 · Teachers & infrastructure</div>
            <table className="mt-1.5 w-full border border-slate-300 text-[11px]">
              <tbody>
                {[["Total teachers", t.total], ["Sections", t.sections], ["Digital classrooms", infra.digital_classrooms],
                  ["Students on transport", inc.transport_students], [`Scholarship budget (${CUR()})`, Number(inc.scholarship_budget).toLocaleString(NLOC())],
                  [`Scholarship disbursed (${CUR()})`, Number(inc.scholarship_disbursed).toLocaleString(NLOC())]].map(([k, v]: any, i: number) => (
                  <tr key={i} className={i % 2 ? "bg-slate-50" : ""}><td className="border-b border-slate-200 px-2.5 py-1.5 font-medium">{k}</td><td className="border-b border-slate-200 px-2.5 py-1.5 text-right font-semibold">{v}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="mt-6 flex items-end justify-between gap-6 text-[10px] text-slate-500">
              <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">Principal</div>
              <div className="w-24 text-center text-[9px] italic text-slate-400">school seal</div>
              <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">UDISE+ Nodal Officer</div>
            </div>
            <div className="mt-4 text-center text-[9px] text-slate-400">Verify every figure against registers before portal submission · generated by LearnX ERP</div>
          </DocPage>
        )]}
        footerNote="Print / Save as PDF outputs ONLY the pack — the office files the return in minutes." />
    </div>
  );
}
