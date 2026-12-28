"use client";
// Role dashboards — every non-admin role lands on a home built for its work: a greeting with the role,
// its own live KPIs, the tasks it does most (only screens open to the role) and the week ahead.
import * as React from "react";
import {
  PencilLine, ClipboardCheck, Sparkles, NotebookPen, CalendarDays, Library, FileText, MessageSquare, CalendarClock, Wallet, Receipt, Banknote,
  Landmark, BarChart3, UserPlus, Users, GraduationCap, ScrollText, Briefcase, Plane, Bus, Route, ShieldCheck, BookOpen, Bot, ArrowRight, MonitorPlay, Award,
} from "lucide-react";
import { CalendarCheck, Clock3, ChevronRight, Inbox, PartyPopper, Presentation } from "lucide-react";
import { useApp } from "@/lib/school/store";
import { canView, profileFor, type DashKind } from "@/lib/school/roles";
import { useApi, Hero } from "../shared";
import { cn } from "@/lib/utils";
import { hourNow, moneyShort, money, fmtDay } from "@/lib/school/locale";

const HOME_ICON: Partial<Record<DashKind, any>> = {
  teacher: GraduationCap, finance: Wallet, admissions: UserPlus, hr: Briefcase, transport: Bus, auditor: ShieldCheck, family: Users, visitor: BookOpen,
};
type Task = { label: string; desc: string; icon: any; module: string; view?: string; params?: any };
const TASKS: Record<DashKind, Task[]> = {
  admin: [],
  teacher: [
    { label: "Enter marks", desc: "Marks and comments for the subjects you teach", icon: PencilLine, module: "academics", view: "results-workspace" },
    { label: "Mark attendance", desc: "Today's register for your class", icon: ClipboardCheck, module: "academics", view: "class-attendance" },
    { label: "Assignments", desc: "Set, share and check homework", icon: NotebookPen, module: "lms", view: "assignments" },
    { label: "Lesson plans", desc: "Plan with AI and send for review", icon: Sparkles, module: "academics", view: "lesson-plan" },
    { label: "My timetable", desc: "Periods across the week", icon: CalendarDays, module: "academics", view: "timetable" },
    { label: "Syllabus coverage", desc: "Topics planned vs covered", icon: BookOpen, module: "academics", view: "coverage" },
    { label: "Question papers", desc: "Build papers and worksheets", icon: FileText, module: "ai", view: "studio" },
    { label: "Study resources", desc: "Notes, videos and files", icon: Library, module: "academics", view: "resources" },
  ],
  finance: [
    { label: "Collect fee", desc: "Receipt a payment at the desk", icon: Receipt, module: "finance", view: "fee", params: { tab: "collect" } },
    { label: "Fee management", desc: "Structures, invoices and dues", icon: Wallet, module: "finance", view: "fee" },
    { label: "Approvals", desc: "Payments waiting for sign-off", icon: ShieldCheck, module: "finance", view: "approvals" },
    { label: "Payroll", desc: "Monthly salary run", icon: Banknote, module: "finance", view: "payroll" },
    { label: "Accounting", desc: "Ledgers, journals and close", icon: Landmark, module: "finance", view: "accounting" },
    { label: "Finance reports", desc: "Collections, dues and statements", icon: BarChart3, module: "finance", view: "reports" },
  ],
  admissions: [
    { label: "Admission pipeline", desc: "Enquiries to enrolment", icon: UserPlus, module: "admissions", view: "pipeline" },
    { label: "Enrolment & allotment", desc: "Paid applicants → sections", icon: GraduationCap, module: "admissions", view: "enrolment" },
    { label: "Student directory", desc: "Profiles and records", icon: Users, module: "students", view: "directory" },
    { label: "Transcripts", desc: "Generate official transcripts", icon: Award, module: "academics", view: "transcript-generator" },
    { label: "Issue register", desc: "Issued documents and QR status", icon: ScrollText, module: "academics", view: "transcript-register" },
    { label: "Notices", desc: "Message families", icon: MessageSquare, module: "communication" },
  ],
  hr: [
    { label: "Staff directory", desc: "Employees and profiles", icon: Users, module: "staff", view: "employee" },
    { label: "Hiring", desc: "Openings, interviews, offers", icon: Briefcase, module: "staff", view: "hiring" },
    { label: "Leave", desc: "Requests and balances", icon: Plane, module: "staff", view: "leave" },
    { label: "Salary set-up", desc: "CTC and pay structures", icon: Banknote, module: "staff", view: "salary" },
    { label: "HR workspace", desc: "Attendance and HR records", icon: ClipboardCheck, module: "staff", view: "hrms" },
    { label: "Notices", desc: "Message staff", icon: MessageSquare, module: "communication" },
  ],
  transport: [
    { label: "Transport", desc: "Routes, stops and riders", icon: Route, module: "operations", view: "transport" },
    { label: "Fleet", desc: "Buses, fitness and fuel", icon: Bus, module: "operations", view: "fleet" },
    { label: "Operations overview", desc: "Today across the campus", icon: CalendarClock, module: "operations", view: "overview" },
    { label: "Alerts", desc: "Notify parents about delays", icon: MessageSquare, module: "communication", view: "alerts" },
  ],
  auditor: [
    { label: "Audit trail", desc: "Every finance change, tamper-checked", icon: ShieldCheck, module: "finance", view: "audit" },
    { label: "Accounting", desc: "Ledgers and journals", icon: Landmark, module: "finance", view: "accounting" },
    { label: "Finance reports", desc: "Statements and registers", icon: BarChart3, module: "finance", view: "reports" },
    { label: "Board pack", desc: "Management reports", icon: FileText, module: "reports", view: "board-pack" },
  ],
  family: [
    { label: "Homework", desc: "Assignments and due dates", icon: NotebookPen, module: "lms", view: "assignments" },
    { label: "Classrooms", desc: "Lessons and materials", icon: MonitorPlay, module: "lms", view: "classrooms" },
    { label: "School calendar", desc: "Events, PTMs and holidays", icon: CalendarDays, module: "communication", view: "events" },
    { label: "Notices", desc: "Messages from school", icon: MessageSquare, module: "communication" },
    { label: "AI Smart Counsellor", desc: "Career assessment, report and guidance", icon: Sparkles, module: "ai", view: "counsellor" },
  ],
  visitor: [
    { label: "Ask the AI assistant", desc: "Admissions, fees, facilities", icon: Bot, module: "ai" },
  ],
};

type Nav = { module: string; view?: string; params?: any } | null;
type Stat = { label: string; value: any; hint?: string; money?: boolean; tone?: string; nav?: Nav };
type Item = { title: string; sub?: string; meta?: string | null; amount?: number; progress?: number; tone?: string; badge?: { text: string; tone?: string } | null; nav?: Nav };
type Panel = { key: string; title: string; subtitle?: string; empty: string; action?: { label: string } & Nav; items: Item[] };

const TONE: Record<string, string> = {
  good: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  warn: "bg-amber-50 text-amber-700 ring-amber-200/70",
  bad: "bg-rose-50 text-rose-700 ring-rose-200/70",
  info: "bg-[#EEF2FF] text-[#2B47B8] ring-[#C9D3F5]",
  neutral: "bg-slate-100 text-slate-600 ring-slate-200",
};
const DOT: Record<string, string> = { good: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-rose-500", info: "bg-sky-500", neutral: "bg-slate-300" };
const KIND_ICON: Record<string, any> = { Exam: PencilLine, PTM: Users, Holiday: PartyPopper };
const initials = (s: string) => String(s || "").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "•";
const fmtStat = (s: Stat) => (s.money ? moneyShort(Number(s.value)) : typeof s.value === "number" ? s.value.toLocaleString() : String(s.value ?? "—"));

export function RoleDashboard(_: { teachingDay?: React.ReactNode } = {}) {
  const { user, navigate } = useApp();
  const p = profileFor(user?.role);
  const home = useApi<any>("/api/home");
  const tasks = TASKS[p.home].filter(t => canView(user?.role, t.module, t.view));
  const hour = hourNow();
  const go = (n?: Nav, label?: string) => { if (n && canView(user?.role, n.module, n.view)) navigate(n.module, n.view, n.params, label); };
  const d = home.data || {};
  const stats: Stat[] = d.stats || [];
  const panels: Panel[] = d.panels || [];
  const upcoming: any[] = d.upcoming || [];
  const chips: string[] = d.chips || [];
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="space-y-5">
      {/* Header — the same page header used across the app: who you are and what today looks like */}
      <Hero icon={HOME_ICON[p.home] || GraduationCap}
        title={`${hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, ${String(user?.name || "").replace(/\s*\(.*\)\s*$/, "").split(" ")[0]}`}
        subtitle={p.tagline}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-[#1B2B6E] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white">{p.label}</span>
          <span className="text-[12px] font-medium text-[#475569]">{today}</span>
          {(d.context || d.school) && <><span className="text-[#94A3B8]">·</span><span className="text-[12px] font-medium text-[#475569]">{d.context || d.school}</span></>}
          {chips.slice(0, 7).map(c => <span key={c} className="rounded-md border border-[#C9D1E6] bg-white/75 px-2 py-0.5 text-[11px] font-semibold text-[#1B2B6E]">{c}</span>)}
          {chips.length > 7 && <span className="px-1 text-[11px] font-semibold text-[#64748B]">+{chips.length - 7} more</span>}
        </div>
      </Hero>

      {/* Your four live figures */}
      {stats.length > 0 ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          {stats.map(s => {
            const can = !!s.nav && canView(user?.role, s.nav.module, s.nav.view);
            return (
              <button key={s.label} disabled={!can} onClick={() => go(s.nav, s.label)}
                className={cn("group min-w-0 rounded-[14px] border border-[#E4E8F1] bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all", can ? "hover:-translate-y-px hover:border-[#B9C8EA] hover:shadow-[0_8px_20px_-12px_rgba(23,43,85,0.25)]" : "cursor-default")}>
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748B]">
                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT[s.tone || "neutral"])} /><span className="truncate">{s.label}</span>
                  {can && <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-[#B4BFD6] transition-colors group-hover:text-[#1B2B6E]" />}
                </div>
                <div className="mt-1 truncate text-[24px] font-bold leading-tight tabular-nums tracking-[-0.02em] text-[#0B1020]" title={s.money ? money(Number(s.value)) : undefined}>{home.loading ? "…" : fmtStat(s)}</div>
                {s.hint && <div className="truncate text-[11.5px] text-[#64748B]">{s.hint}</div>}
              </button>
            );
          })}
        </div>
      ) : home.loading ? <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">{[0, 1, 2, 3].map(i => <div key={i} className="h-[86px] animate-pulse rounded-[14px] border border-[#E4E8F1] bg-white" />)}</div> : null}

      {p.home === "teacher" && <TodayPeriods />}

      {/* Two worklists — what needs this person now */}
      {panels.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {panels.map(pn => <WorkPanel key={pn.key} panel={pn} go={go} canGo={(n) => !!n && canView(user?.role, n.module, n.view)} />)}
        </div>
      )}
      {home.loading && !panels.length && <div className="grid gap-4 lg:grid-cols-2">{[0, 1].map(i => <div key={i} className="h-[320px] animate-pulse rounded-[20px] border border-[#E4E8F1] bg-white" />)}</div>}

      {/* Shortcuts + coming up */}
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="rounded-[20px] border border-[#E4E8F1] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:col-span-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-bold tracking-[-0.01em] text-[#0B1020]">Shortcuts</h2>
            <span className="text-[12px] text-[#8090AE]">Only what your role uses</span>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {tasks.map(t => (
              <button key={t.label} onClick={() => navigate(t.module, t.view, t.params, t.label)}
                className="group flex items-center gap-3 rounded-xl border border-[#EDF0F6] bg-[#FBFCFE] px-3.5 py-3 text-left transition-all hover:border-[#C9D3EC] hover:bg-white hover:shadow-[0_8px_20px_-14px_rgba(14,26,63,0.4)]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#1B2B6E] ring-1 ring-[#E4E8F1] transition-colors group-hover:bg-[#0E1A3F] group-hover:text-[#E3C47A] group-hover:ring-[#0E1A3F]"><t.icon className="h-[17px] w-[17px]" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold text-[#0B1020]">{t.label}</span><span className="block truncate text-[12px] text-[#6B7790]">{t.desc}</span></span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#C3CCE0] transition-all group-hover:translate-x-0.5 group-hover:text-[#1B2B6E]" />
              </button>
            ))}
          </div>
        </section>
        <section className="rounded-[20px] border border-[#E4E8F1] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-bold tracking-[-0.01em] text-[#0B1020]">Coming up</h2>
            {canView(user?.role, "communication", "events") && <button onClick={() => navigate("communication", "events")} className="text-[12.5px] font-semibold text-[#2B47B8] hover:underline">Calendar</button>}
          </div>
          {upcoming.length === 0 ? (
            <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-[#DDE3EE] px-4 py-7 text-center">
              <CalendarDays className="h-5 w-5 text-[#A9B4CA]" /><p className="mt-2 text-[13px] font-semibold text-[#334155]">A clear calendar</p><p className="text-[12px] text-[#8090AE]">Events, exams and parent meetings will show here.</p>
            </div>
          ) : (
            <ol className="relative mt-3 space-y-1">
              {upcoming.map((e: any, i: number) => {
                const Ico = KIND_ICON[e.kind] || CalendarDays;
                return (
                  <li key={i} className="flex items-center gap-3 rounded-xl px-1 py-2">
                    <span className="flex w-[50px] shrink-0 flex-col items-center rounded-xl border border-[#E4E8F1] bg-[#F7F9FD] py-1.5 leading-none">
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#B0862F]">{fmtDay(e.date, { month: "short" })}</span>
                      <span className="mt-0.5 text-[17px] font-bold tabular-nums text-[#0B1020]">{String(e.date).slice(8, 10).replace(/^0/, "")}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-semibold text-[#0B1020]">{e.title}</div>
                      <div className="flex items-center gap-1.5 text-[12px] text-[#6B7790]"><Ico className="h-3.5 w-3.5" />{e.kind}{e.venue ? ` · ${e.venue}` : ""}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function WorkPanel({ panel, go, canGo }: { panel: Panel; go: (n?: Nav, l?: string) => void; canGo: (n?: Nav) => boolean }) {
  const action = panel.action && canGo(panel.action) ? panel.action : null;
  return (
    <section className="flex flex-col rounded-[20px] border border-[#E4E8F1] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <header className="flex items-start justify-between gap-3 border-b border-[#F0F2F7] px-5 py-4">
        <div className="min-w-0"><h2 className="text-[15px] font-bold tracking-[-0.01em] text-[#0B1020]">{panel.title}</h2>{panel.subtitle && <p className="mt-0.5 truncate text-[12.5px] text-[#6B7790]">{panel.subtitle}</p>}</div>
        {action && <button onClick={() => go(action, action.label)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E4E8F1] px-2.5 py-1.5 text-[12px] font-semibold text-[#1B2B6E] transition-colors hover:border-[#1B2B6E] hover:bg-[#F5F7FC]">{action.label}<ChevronRight className="h-3.5 w-3.5" /></button>}
      </header>
      {panel.items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><Inbox className="h-5 w-5" /></span><p className="mt-2 text-[13px] font-medium text-[#475569]">{panel.empty}</p></div>
      ) : (
        <ul className="divide-y divide-[#F2F4F8] px-2 py-1.5">
          {panel.items.map((it, i) => {
            const can = canGo(it.nav);
            return (
              <li key={i}>
                <button disabled={!can} onClick={() => go(it.nav, it.title)} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors", can ? "hover:bg-[#F7F9FD]" : "cursor-default")}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF1F8] text-[11.5px] font-bold text-[#1B2B6E]">{initials(it.title)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="truncate text-[13.5px] font-semibold text-[#0B1020]">{it.title}</span>
                      {it.badge && typeof it.progress === "number" && <span className={cn("ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1", TONE[it.badge.tone || "neutral"])}>{it.badge.text}</span>}</span>
                    {(it.sub || it.meta) && <span className="block truncate text-[12px] text-[#6B7790]">{[it.sub, it.meta].filter(Boolean).join(" · ")}</span>}
                    {typeof it.progress === "number" && (
                      <span className="mt-1.5 flex items-center gap-2">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EEF1F6]"><span className={cn("block h-full rounded-full", it.progress >= 100 ? "bg-emerald-500" : "bg-[linear-gradient(90deg,#1B2B6E,#C8A24A)]")} style={{ width: `${Math.min(100, it.progress)}%` }} /></span>
                        <span className="w-9 text-right text-[11px] font-bold tabular-nums text-[#475569]">{it.progress}%</span>
                      </span>
                    )}
                  </span>
                  {typeof it.amount === "number" && <span className={cn("shrink-0 text-[13.5px] font-bold tabular-nums", it.tone === "bad" ? "text-rose-600" : "text-[#0B1020]")}>{money(it.amount, 0)}</span>}
                  {it.badge && typeof it.progress !== "number" && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1", TONE[it.badge.tone || "neutral"])}>{it.badge.text}</span>}
                  {can && <ChevronRight className="h-4 w-4 shrink-0 text-[#C3CCE0]" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {panel.items.length > 0 && panel.items.length < 4 && (
        <div className="mx-5 mb-5 mt-auto flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#DDE3EE] bg-[#FAFBFD] px-4 py-3">
          <span className="text-[12.5px] text-[#6B7790]">That&apos;s everything waiting here.</span>
          {action && <button onClick={() => go(action, action.label)} className="text-[12.5px] font-semibold text-[#2B47B8] hover:underline">{action.label} →</button>}
        </div>
      )}
    </section>
  );
}

/** Teacher's day — today's periods as a timeline, with the linked lesson plan on each period. */
function TodayPeriods() {
  const { navigate } = useApp();
  const { data, loading } = useApi<any>("/api/academics/timetable/my-day");
  const periods: any[] = data?.periods || [];
  if (loading || !periods.length) return null;
  const nowHM = new Date().toTimeString().slice(0, 5);
  return (
    <section className="rounded-[20px] border border-[#E4E8F1] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E1A3F] text-[#E3C47A]"><CalendarCheck className="h-[18px] w-[18px]" /></span>
          <div><h2 className="text-[15px] font-bold tracking-[-0.01em] text-[#0B1020]">Today&apos;s teaching · {data.day}</h2><p className="text-[12px] text-[#6B7790]">{periods.length} periods · {periods.filter(x => x.plan_id).length} with a lesson plan</p></div>
        </div>
        <button onClick={() => navigate("academics", "timetable")} className="inline-flex items-center gap-1 rounded-lg border border-[#E4E8F1] px-2.5 py-1.5 text-[12px] font-semibold text-[#1B2B6E] hover:border-[#1B2B6E] hover:bg-[#F5F7FC]">Full timetable<ChevronRight className="h-3.5 w-3.5" /></button>
      </div>
      <div className="lx-scroll mt-4 grid auto-cols-[minmax(200px,1fr)] grid-flow-col gap-2.5 overflow-x-auto pb-1">
        {periods.map((x: any) => {
          const live = x.start_time <= nowHM && (!x.end_time || nowHM < x.end_time);
          return (
            <div key={x.id} className={cn("relative rounded-xl border px-3.5 py-3", live ? "border-[#1B2B6E] bg-[#F5F7FD] shadow-[0_8px_20px_-14px_rgba(14,26,63,0.5)]" : "border-[#EDF0F6] bg-[#FBFCFE]")}>
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#8090AE]">
                <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />P{x.period} · {x.start_time}{x.end_time ? `–${x.end_time}` : ""}</span>
                {live && <span className="rounded-full bg-[#1B2B6E] px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wider text-white">Now</span>}
              </div>
              <div className="mt-1 truncate text-[13.5px] font-bold text-[#0B1020]">{x.subject}</div>
              <div className="text-[12px] text-[#5B677E]">{x.grade} {x.section}</div>
              {x.plan_id
                ? <button onClick={() => navigate("academics", "lesson-plan", { id: x.plan_id, open: String(x.plan_id) }, "Lesson Plan Preview")} className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-[#2B47B8] hover:underline"><Presentation className="h-3.5 w-3.5" />Open lesson plan</button>
                : <button onClick={() => navigate("academics", "lesson-plan")} className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-[#8090AE] hover:text-[#2B47B8]"><Sparkles className="h-3.5 w-3.5" />Plan this lesson</button>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
