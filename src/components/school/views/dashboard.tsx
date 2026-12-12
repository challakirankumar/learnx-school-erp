"use client";
// Dashboard — role-specific overview with live metrics.
import * as React from "react";
import { SmartActionsCard } from "../shell/bnr-shell-upgrades";
import { GraduationCap, CalendarCheck, IndianRupee, AlertTriangle, Bus, UserPlus, ClipboardList, ArrowRight, Calendar, Sparkles, Cake, ChevronRight } from "lucide-react";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { KpiCard, Panel, useApi, InlineLoader, ErrorState } from "../shared";
import { fmt, INR } from "@/lib/school/api";

function CommandBrief() {
  const { navigate } = useApp();
  const { data, loading, error, reload } = useApi<any>("/api/dashboard/brief");
  if (loading) return <InlineLoader label="Assembling today's brief" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const items = data?.items || [];
  /* Compact signal rows (attached dashboard design): one line each — title · detail —
     with a right arrow; the first (highest-priority) row sits on a light-blue tile,
     the rest are quiet white rows. The whole row deep-links to its module. */
  return (
    <Panel title="Today's command brief" subtitle={`Auto-assembled ${data?.date_label || ""} — every signal deep-links to its module`}
      actions={<button onClick={reload} className="text-[12px] font-semibold text-lx-primary hover:underline">Refresh</button>}>
      {items.length === 0 && <EmptyBrief />}
      <div>
        {items.map((it: any, i: number) => (
          <button key={i} onClick={() => it.action && navigate(it.action.module, it.action.view)}
            className={cn("flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors",
              i === 0 ? "rounded-xl bg-[#EBF2FE]" : "border-b border-lx-border/60 last:border-b-0 hover:bg-slate-50")}>
            <span className="min-w-0 truncate text-[13px] font-semibold text-lx-navy">
              {it.title}{it.detail ? <span className="font-medium text-lx-ink"> · {it.detail}</span> : null}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-lx-primary" />
          </button>
        ))}
      </div>
    </Panel>
  );
}
function EmptyBrief() {
  return <div className="rounded-xl border border-lx-border bg-emerald-50/60 px-4 py-3 text-[12.5px] font-medium text-lx-positive">All clear — no pending signals for today. Enjoy the calm.</div>;
}

/* Teacher's portal strip (user request + architecture §15): today's teaching periods with
   linked lesson plans surfacing right on the period — the plan shows up when the teacher
   has that period, deep-linking to its preview. Hidden automatically when the signed-in
   user has no teaching periods today (admins see no change). */
function MyTeachingDay() {
  const { navigate } = useApp();
  const { data } = useApi<any>("/api/academics/timetable/my-day");
  const periods = data?.periods || [];
  if (!periods.length) return null;
  const withPlans = periods.filter((p: any) => p.plan_id).length;
  return (
    <div className="rounded-[20px] border border-violet-200 bg-gradient-to-r from-[#F3F0FD] via-[#F7F4FE] to-[#F0EFFB] px-5 py-4 shadow-[0_4px_20px_rgba(120,100,200,0.07)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#7C5CE0] to-[#6247C9] text-white shadow-[0_5px_12px_rgba(124,92,224,0.30)]"><CalendarCheck className="h-[18px] w-[18px]" /></span>
          <div>
            <h2 className="text-[15px] font-bold tracking-tight text-[#2A1F4D]">My {data.day} — today&apos;s teaching periods</h2>
            <p className="text-[12px] text-[#6B6390]">{periods.length} periods{withPlans ? ` · ${withPlans} with a linked lesson plan ready to teach` : ""}</p>
          </div>
        </div>
        <button onClick={() => navigate("academics", "timetable")} className="rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-[#5B46B5] hover:bg-violet-50">Full timetable →</button>
      </div>
      <div className="lx-scroll mt-3 flex gap-2 overflow-x-auto pb-1">
        {periods.map((p: any) => (
          <div key={p.id} className={"min-w-[188px] rounded-xl border px-3.5 py-2.5 " + (p.plan_id ? "border-violet-300 bg-white" : "border-lx-border bg-white/80")}>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>P{p.period} · {p.start_time}</span>
              {p.plan_id && <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-1.5 py-px text-[9.5px] font-bold text-violet-700"><Sparkles className="h-2.5 w-2.5" />PLAN</span>}
            </div>
            <div className="mt-0.5 text-[12.5px] font-semibold text-lx-navy">{p.subject} · {p.grade} {p.section}</div>
            {p.plan_id ? (
              <button onClick={() => navigate("academics", "lesson-plan", { id: p.plan_id, open: String(p.plan_id) }, "Lesson Plan Preview")}
                className="mt-1 text-[11.5px] font-semibold text-[#5B46B5] hover:underline">Open “{(p.plan_title || "").slice(0, 26)}{((p.plan_title || "").length > 26) ? "…" : ""}” →</button>
            ) : <div className="mt-1 text-[11px] text-slate-400">No lesson plan linked</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardView() {
  const { user, navigate } = useApp();
  const { data, loading, error, reload } = useApi<any>("/api/dashboard");
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  if (loading) return <InlineLoader label="Loading dashboard" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const m = data?.metrics || {};

  return (
    <div className="space-y-4">
      {/* Dashboard header card — attached design (Screenshot 2026-10-15 15.25.34):
          green status dot + greeting, school name, tagline; no action buttons, exactly as attached. */}
      <div className="rounded-[20px] border border-[#D5DFF0] bg-gradient-to-r from-[#EBF3FE] via-[#F2F6FD] to-[#EBEEF7] px-5 py-5 shadow-[0_4px_20px_rgba(100,100,150,0.06)] sm:px-6">
        <div>
          <div className="flex items-center gap-2 text-[13px] font-medium text-[#667388]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#54B785]" />
              {greeting}
            </span>
          </div>
          {/* School name — 22px: pixel-measured on the attached reference (cap-height 16.5css / 0.727 ≈ 22.7px).
              The old sm:text-[28px] made desktop render 28px — the "still too big" the user reported; removed. */}
          <h1 className="mt-1 text-[22px] font-bold leading-tight tracking-tight text-[#101729]">{data?.school?.name || "Silver Oak High School"}</h1>
          <p className="mt-0.5 text-[13.5px] text-[#667388]">Approvals first. Operations and boardroom when you need them.</p>
        </div>
      </div>

      {/* Teacher's portal strip — linked lesson plans surface on today's periods */}
      <MyTeachingDay />

      {/* §7 department workspace — role-based live KPIs + report shortcuts (BNR v2) */}
      <SmartActionsCard />
      <BnrWorkspacePanel />

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-3">
        <KpiCard label="Enrolled Students" value={fmt(m.enrolledStudents, 0)} icon={GraduationCap} context="Active enrolment, all campuses" />
        <KpiCard label="Attendance 30d" value={`${m.attendance30d?.value ?? "—"}%`} icon={CalendarCheck} tone="bg-emerald-50 text-lx-positive"
          context={<span className="inline-flex items-center gap-1"><span className="rounded-md bg-emerald-50 px-1.5 py-px text-[10.5px] font-semibold text-lx-positive">{m.attendance30d?.status}</span>rolling 30 days</span>} />
        <KpiCard label="Collected MTD" value={INR(m.collectedMtd)} icon={IndianRupee} tone="bg-amber-50 text-lx-attention" context="October fee collections" />
        <KpiCard label="Outstanding Fees" value={INR(m.outstandingFees)} icon={AlertTriangle} tone="bg-red-50 text-red-600" context={`${m.overdueInvoices} invoices overdue`} />
        <KpiCard label="Live Bus Trips" value={m.liveBusTrips} icon={Bus} tone="bg-red-50 text-red-600" context={<span className="text-[10.5px] font-bold text-[#C93A32]">On Time</span>} />
        <KpiCard label="Active Pipeline" value={m.activePipeline} icon={UserPlus} context="Admissions in flight" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* min-w-0 on both columns: nowrap brief rows otherwise inflate the grid item's
            min-content width and blow out the 1.4fr/1fr ratio (measured 945/219 before fix) */}
        <div className="min-w-0 space-y-4">
          <CommandBrief />
          {/* Next 7 days (attached dashboard design): exams, PTM, events and holidays */}
          <Panel title={`Next 7 days ${(data?.next7?.length ?? 0) > 0 ? `(${data.next7.length})` : "(0)"}`} subtitle="Exams, PTM, events and holidays"
            actions={<button onClick={() => navigate("academics", "calendar")} className="text-[12px] font-semibold text-lx-primary hover:underline">Calendar →</button>}>
            {(data?.next7 || []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-lx-border bg-lx-soft/40 px-4 py-5 text-center text-[12.5px] text-slate-400">Nothing scheduled in the next 7 days — enjoy the quiet week.</div>
            ) : (
              <div>
                {(data.next7 || []).map((e: any, i: number) => (
                  <div key={i} className={cn("flex items-center gap-3 px-1 py-2.5", i !== data.next7.length - 1 && "border-b border-lx-border/50")}>
                    <span className="flex w-[52px] shrink-0 flex-col items-center rounded-lg bg-lx-selected py-1 leading-tight">
                      <span className="text-[10px] font-bold uppercase text-lx-primary">{new Date(e.date).toLocaleDateString("en-US", { month: "short" })}</span>
                      <span className="text-[15px] font-bold text-lx-navy">{new Date(e.date).getUTCDate()}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-lx-navy">{e.title}</div>
                      <div className="text-[11.5px] text-slate-400">{e.venue ? `${e.venue} · ` : ""}{e.kind}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
        <div className="min-w-0 space-y-4">
          <Panel title={`Attendance registers submitted today (${m.attendanceRegisters})`} actions={<button onClick={() => navigate("academics", "exams")} className="text-[12px] font-semibold text-lx-primary hover:underline">Report studio →</button>}>
            <div className="flex items-start gap-3 rounded-xl border-2 border-dashed border-lx-border bg-lx-soft/50 p-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lx-selected text-lx-primary"><ClipboardList className="h-[18px] w-[18px]" /></div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-lx-navy">Daily register workflow</div>
                <p className="text-[12px] leading-snug text-lx-ink">Class teachers mark today's roster; HODs review submissions and the office monitors completion.</p>
                <button onClick={() => navigate("academics", "academic-management")} className="mt-2 inline-flex items-center gap-1 rounded-lg bg-lx-primary px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#2940a5]">Open attendance <ArrowRight className="h-3 w-3" /></button>
              </div>
            </div>
          </Panel>
          {/* Birthdays today (attached dashboard design) */}
          <Panel title={`Birthdays today (${(data?.birthdays || []).length})`} subtitle="Students and staff">
            {(data?.birthdays || []).length === 0 ? (
              <div className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-lx-border bg-lx-soft/40 px-4 py-6 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-400"><Cake className="h-5 w-5" /></span>
                <div className="text-[12.5px] font-medium text-lx-ink">No birthdays on today's calendar.</div>
                <div className="text-[11.5px] text-slate-400">Student and staff birthdays appear here on the day.</div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(data.birthdays || []).map((b: any) => (
                  <span key={b.id} className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1.5 text-[12.5px] font-semibold text-rose-600">
                    <Cake className="h-3.5 w-3.5" /> {b.name}
                  </span>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ============================ §7 department workspaces (BNR v2) ============================
   The role-based home from the handoff: every department lands on its own KPI strip,
   computed live from the same data (never demo numbers). */
function BnrWorkspacePanel() {
  const q = useApi<any>("/api/bnr/workspaces?with_clearance=1");
  const [sel, setSel] = React.useState("");
  if (q.loading || q.error || !q.data?.workspaces?.length) return null;
  const mine = q.data.workspaces.find((w: any) => w.key === (sel || q.data.workspace));
  const others = q.data.workspaces.filter((w: any) => w.key !== mine?.key);
  if (!mine) return null;
  return (
    <div className="rounded-[20px] border border-[#D5DFF0] bg-white p-4 shadow-[0_4px_20px_rgba(100,100,150,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-bold text-lx-navy">{mine.title} <span className="ml-1 rounded-md bg-lx-selected px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lx-primary">your workspace</span></h2>
          <p className="text-[12px] text-slate-500">Live KPIs from the posting engine — no demo numbers. Switch to any department view:</p>
        </div>
        <div className="flex flex-wrap gap-1">
          {q.data.workspaces.map((w: any) => (
            <button key={w.key} onClick={() => setSel(w.key)}
              className={cn("rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
                w.key === mine.key ? "bg-lx-selected text-lx-primary" : "text-slate-500 hover:bg-lx-soft")}>
              {w.title.split(" (")[0]}
            </button>
          ))}
        </div>
      </div>
      {mine.kpis.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
          {mine.kpis.map((k: any, i: number) => (
            <div key={i} className="rounded-xl border border-lx-border bg-lx-soft/30 px-3 py-2">
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{k.label}</div>
              <div className="text-[16px] font-bold tabular-nums text-lx-navy">{String(k.value)}</div>
              {k.context && <div className="mt-0.5 truncate text-[10.5px] text-slate-400" title={k.context}>{k.context}</div>}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-[12.5px] text-slate-500">Read-only workspace — all reports and exports are available from the Reports hub.</p>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-500">
        <span className="font-semibold uppercase tracking-wide text-slate-400">Reports:</span>
        {mine.reports.map((r: string) => <span key={r} className="rounded-md border border-lx-border bg-white px-2 py-0.5">{r}</span>)}
      </div>
    </div>
  );
}
