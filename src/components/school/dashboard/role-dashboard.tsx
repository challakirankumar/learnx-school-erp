"use client";
// Role dashboards — every non-admin role lands on a home built for its work: a greeting with the role,
// its own live KPIs, the tasks it does most (only screens open to the role) and the week ahead.
import * as React from "react";
import {
  PencilLine, ClipboardCheck, Sparkles, NotebookPen, CalendarDays, Library, FileText, MessageSquare, CalendarClock, Wallet, Receipt, Banknote,
  Landmark, BarChart3, UserPlus, Users, GraduationCap, ScrollText, Briefcase, Plane, Bus, Route, ShieldCheck, BookOpen, Bot, ArrowRight, MonitorPlay, Award,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { canView, profileFor, type DashKind } from "@/lib/school/roles";
import { useApi } from "../shared";
import { cn } from "@/lib/utils";
import { hourNow } from "@/lib/school/locale";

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
  ],
  visitor: [
    { label: "Ask the AI assistant", desc: "Admissions, fees, facilities", icon: Bot, module: "ai" },
  ],
};

export function RoleDashboard({ teachingDay }: { teachingDay?: React.ReactNode }) {
  const { user, navigate } = useApp();
  const p = profileFor(user?.role);
  const dash = useApi<any>("/api/dashboard");
  const ws = useApi<any>("/api/bnr/workspaces");
  const tasks = TASKS[p.home].filter(t => canView(user?.role, t.module, t.view));
  const hour = hourNow();
  const mine = ws.data?.workspaces?.find((w: any) => w.key === ws.data.workspace);
  const kpis = p.home === "teacher" || p.home === "family" || p.home === "visitor" ? [] : (mine?.kpis ?? []).slice(0, 5);
  const next7: any[] = dash.data?.next7 ?? [];
  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-[24px] px-6 py-6 text-white shadow-[0_18px_40px_-18px_rgba(14,26,63,0.6)] sm:px-8"
        style={{ background: "radial-gradient(120% 140% at 100% 0%, #2A3F9A 0%, transparent 55%), linear-gradient(120deg, #0E1A3F 0%, #15255C 60%, #1D3180 100%)" }}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,#C8A24A,transparent)]" />
        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#C8A24A]">{p.label}</div>
        <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.025em]">{hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, {String(user?.name || "").split(" ")[0]}</h1>
        <p className="mt-1 text-[14px] text-white/75">{p.tagline}</p>
        {dash.data?.school?.name && <p className="mt-3 text-[12px] text-white/55">{dash.data.school.name}</p>}
      </div>

      {teachingDay}

      {kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {kpis.map((k: any, i: number) => (
            <div key={i} className="rounded-2xl border border-[#E4E8F1] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="truncate text-[11px] font-bold uppercase tracking-[0.08em] text-[#6B7790]">{k.label}</div>
              <div className="mt-0.5 text-[20px] font-bold tabular-nums tracking-[-0.02em] text-[#0B1020]">{String(k.value)}</div>
              {k.context && <div className="mt-0.5 truncate text-[11.5px] text-[#8090AE]" title={k.context}>{k.context}</div>}
            </div>
          ))}
        </div>
      )}

      <section>
        <h2 className="mb-2.5 text-[15px] font-bold text-[#0B1020]">Your work</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {tasks.map(t => (
            <button key={t.label} onClick={() => navigate(t.module, t.view, t.params, t.label)}
              className="group flex items-start gap-3 rounded-2xl border border-[#E4E8F1] bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-[#B4C2E2] hover:shadow-[0_10px_24px_-14px_rgba(14,26,63,0.35)]">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F1F4FB] text-[#1B2B6E] transition-colors group-hover:bg-[#0E1A3F] group-hover:text-white"><t.icon className="h-[18px] w-[18px]" /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-bold text-[#0B1020]">{t.label}</span><span className="mt-0.5 block text-[12.5px] leading-snug text-[#5B677E]">{t.desc}</span></span>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#B4C2E2] transition-colors group-hover:text-[#1B2B6E]" />
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-[20px] border border-[#E4E8F1] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2"><h2 className="text-[15px] font-bold text-[#0B1020]">Next 7 days</h2>
          {canView(user?.role, "communication", "events") && <button onClick={() => navigate("communication", "events")} className="text-[13px] font-semibold text-[#2B47B8] hover:underline">Calendar</button>}</div>
        {next7.length === 0 ? <p className="mt-2 text-[13px] text-[#6B7790]">Nothing scheduled in the next 7 days.</p> : (
          <ul className="mt-2 divide-y divide-[#F0F2F7]">
            {next7.map((e: any, i: number) => (
              <li key={i} className="flex items-center gap-3 py-2.5">
                <span className="flex w-[52px] shrink-0 flex-col items-center rounded-lg bg-[#F1F4FB] py-1 leading-tight">
                  <span className="text-[10px] font-bold uppercase text-[#2B47B8]">{new Date(e.date).toLocaleDateString("en-US", { month: "short" })}</span>
                  <span className="text-[15px] font-bold text-[#0B1020]">{new Date(e.date).getUTCDate()}</span>
                </span>
                <div className="min-w-0"><div className={cn("truncate text-[13.5px] font-semibold text-[#0B1020]")}>{e.title}</div><div className="text-[12px] text-[#8090AE]">{e.venue ? `${e.venue} · ` : ""}{e.kind}</div></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
