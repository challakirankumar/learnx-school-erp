"use client";
// Student portal — the student's own school life in one place: a rich home dashboard plus
// My Timetable, Homework, Attendance, Exams & Results, Fees, Library, Transport, Clubs & Events and
// My Profile. Read-only, scoped to the signed-in student, and available only while they are enrolled.
import * as React from "react";
import {
  CalendarDays, NotebookPen, CalendarCheck, Award, Wallet, Library, Bus, Trophy, UserRound, Sparkles, ArrowRight, Clock, BookOpen,
  Megaphone, CheckCircle2, AlertTriangle, XCircle, TrendingUp, TrendingDown, MapPin, ShieldCheck, FolderDown, GraduationCap, Compass, Bell, Home,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { TZ } from "@/lib/school/locale";
import { Panel, KpiCard, Button, EmptyState, LoadingSkeleton, ErrorState, Banner, UnderlineTabs, DataTable, useApi } from "./shared";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

/* ------------------------------------------------------------------ helpers */
const day = (v: any, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => (v ? new Date(String(v).replace(" ", "T").slice(0, 19) + (String(v).length <= 10 ? "T12:00:00" : "")).toLocaleDateString("en-IN", o) : "—");
const inr = (n: any) => (n == null ? "—" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`);
const pctTone = (v: number | null | undefined) => (v == null ? "text-[#64748B]" : v >= 85 ? "text-emerald-600" : v >= 60 ? "text-[#263FA8]" : "text-amber-600");
// The school's clock (school timezone), not the device's.
const schoolHM = () => { try { return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ() || "Asia/Kolkata" }).format(new Date()); } catch { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; } };
const greet = () => { const h = Number(schoolHM().slice(0, 2)); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const RIASEC_COLOR: Record<string, string> = { R: "#E07B39", I: "#3B6FD8", A: "#B04FC7", S: "#1F9D74", E: "#D94B5E", C: "#5B6B8C" };
const nowHM = () => schoolHM();

export const STUDENT_SECTIONS: { key: string; label: string; desc: string; icon: any }[] = [
  { key: "timetable", label: "My Timetable", desc: "Your weekly class schedule", icon: CalendarDays },
  { key: "homework", label: "Homework", desc: "What's due and what you've handed in", icon: NotebookPen },
  { key: "attendance", label: "Attendance", desc: "Your attendance, month by month", icon: CalendarCheck },
  { key: "results", label: "Exams & Results", desc: "Marks, grades and progress", icon: Award },
  { key: "fees", label: "Fees", desc: "Invoices, payments and dues", icon: Wallet },
  { key: "library", label: "Library", desc: "Books issued to you", icon: Library },
  { key: "transport", label: "Transport", desc: "Your bus route and stop", icon: Bus },
  { key: "activities", label: "Clubs & Events", desc: "Your clubs and what's coming up", icon: Trophy },
  { key: "profile", label: "My Profile", desc: "Your details and access", icon: UserRound },
];

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]", className)}>{children}</section>;
}
function Tag({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "green" | "amber" | "red" | "blue" | "violet" }) {
  const t = { slate: "bg-[#F1F4FA] text-[#475569]", green: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-800", red: "bg-rose-50 text-rose-700", blue: "bg-[#EEF2FF] text-[#263FA8]", violet: "bg-violet-50 text-violet-700" }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", t)}>{children}</span>;
}
function Bar({ value, color = "#263FA8" }: { value: number; color?: string }) {
  return <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF1F7]"><div className="h-full rounded-full transition-all" style={{ width: `${Math.max(0, Math.min(100, value || 0))}%`, background: color }} /></div>;
}
function Spark({ points }: { points: { name: string; pct: number }[] }) {
  if (points.length < 2) return null;
  const w = 220, h = 56, px = (i: number) => 6 + (i * (w - 12)) / (points.length - 1), py = (v: number) => h - 8 - ((h - 16) * (v || 0)) / 100;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-14 w-full" role="img" aria-label="Result trend">
      <polyline fill="none" stroke="#263FA8" strokeWidth={2} strokeLinejoin="round" points={points.map((p, i) => `${px(i)},${py(p.pct)}`).join(" ")} />
      {points.map((p, i) => <circle key={i} cx={px(i)} cy={py(p.pct)} r={3} fill="#fff" stroke="#263FA8" strokeWidth={2}><title>{`${p.name}: ${p.pct}%`}</title></circle>)}
    </svg>
  );
}
function SectionHead({ icon: Icon, title, desc, right }: { icon: any; title: string; desc: string; right?: React.ReactNode }) {
  return (
    <Card className="relative overflow-hidden p-5">
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(ellipse_at_right,rgba(38,63,168,0.07),transparent_65%)]" />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#263FA8]"><Icon className="h-5 w-5" /></span>
          <div><h1 className="text-[20px] font-bold tracking-[-0.03em] text-[#0B1020]">{title}</h1><p className="text-[12.5px] text-[#64748B]">{desc}</p></div></div>
        {right}
      </div>
    </Card>
  );
}
function useMy(section: string) { return useApi<any>(`/api/my/${section}`); }
function Gate({ q, children }: { q: any; children: (d: any) => React.ReactNode }) {
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (q.loading || !q.data) return <LoadingSkeleton rows={5} />;
  return <>{children(q.data)}</>;
}

/* ------------------------------------------------------------------ home dashboard */
export function StudentHome() {
  const { navigate } = useApp();
  const q = useApi<any>("/api/my/overview");
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (q.loading || !q.data) return <LoadingSkeleton rows={6} />;
  const d = q.data, p = d.profile, cl = d.classes, hw = d.homework, att = d.attendance, rs = d.results, cs = d.counsellor;
  const go = (m: string, view?: string, params?: any) => navigate(m as any, view as any, params);
  const now = nowHM();
  const periods = cl.periods.length ? cl.periods : cl.nextPeriods;
  const isToday = cl.periods.length > 0;
  const current = isToday ? periods.find((x: any) => x.start_time <= now && now < x.end_time) : null;
  const nextUp = isToday ? periods.find((x: any) => x.start_time > now) : periods[0];
  return (
    <div className="space-y-4">
      {/* greeting */}
      <section className="relative overflow-hidden rounded-2xl border border-[#1E2A78]/10 bg-[linear-gradient(135deg,#0F1B4D_0%,#1E2A78_55%,#3B2C8F_100%)] p-5 text-white shadow-[0_10px_30px_rgba(30,42,120,0.18)] sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/5" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-[#E8C77A]/10" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#E8C77A]">{day(d.today, { weekday: "long", day: "numeric", month: "long" })}</div>
            <h1 className="mt-1 text-[26px] font-bold tracking-[-0.03em]">{greet()}, {p.first_name}</h1>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11.5px]">
              {[p.className, p.roll_no ? `Roll ${p.roll_no}` : null, p.house ? `${p.house} House` : null, p.board, p.class_teacher ? `Class teacher: ${p.class_teacher}` : null].filter(Boolean).map((x) => <span key={x} className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-semibold">{x}</span>)}
            </div>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-sm">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">{current ? "In class now" : nextUp ? (isToday ? "Next class" : `${cl.nextDay || "Next"} — first class`) : isToday ? "School day" : "Today"}</div>
            <div className="mt-0.5 text-[15px] font-bold">{(current || nextUp)?.subject || (isToday ? "All classes done for today" : "No classes today")}</div>
            {(current || nextUp) && <div className="text-[11.5px] text-white/70">{(current || nextUp).start_time}–{(current || nextUp).end_time}{(current || nextUp).teacher ? ` · ${(current || nextUp).teacher}` : ""}</div>}
          </div>
        </div>
      </section>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <button className="text-left" onClick={() => go("myattendance")}><KpiCard label="Attendance" value={<span className={pctTone(att.rate)}>{att.rate == null ? "—" : `${att.rate}%`}</span>} context={`${att.present} present · ${att.absent} absent`} icon={CalendarCheck} /></button>
        <button className="text-left" onClick={() => go("myhomework")}><KpiCard label="Homework due" value={hw.pendingCount} context={hw.missed ? `${hw.missed} missed · ${hw.done} handed in` : `${hw.done} handed in`} icon={NotebookPen} tone={hw.pendingCount ? "text-amber-700 bg-amber-50" : undefined} /></button>
        <button className="text-left" onClick={() => go("myresults")}><KpiCard label="Latest result" value={<span className={pctTone(rs?.pct)}>{rs?.pct != null ? `${rs.pct}%` : "—"}</span>} context={rs?.exam || "No results yet"} icon={Award} /></button>
        <button className="text-left" onClick={() => go("myfees")}><KpiCard label="Fees due" value={d.fees.outstanding ? inr(d.fees.outstanding) : "Nil"} context={d.fees.next ? `${d.fees.next.term} · due ${day(d.fees.next.due_date)}` : "All paid"} icon={Wallet} tone={d.fees.outstanding ? "text-rose-700 bg-rose-50" : "text-emerald-700 bg-emerald-50"} /></button>
        <button className="col-span-2 text-left md:col-span-1" onClick={() => go("mylibrary")}><KpiCard label="Library" value={d.library.out} context={d.library.overdue ? `${d.library.overdue} overdue` : "books with you"} icon={Library} tone={d.library.overdue ? "text-rose-700 bg-rose-50" : undefined} /></button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        {/* today's classes */}
        <Panel title={isToday ? `Today's classes · ${cl.day}` : `No classes today — ${cl.nextDay || "next school day"}`} subtitle={isToday ? `${periods.length} periods` : "Your next school day"} actions={<Button size="sm" variant="ghost" icon={CalendarDays} onClick={() => go("mytimetable")}>Full week</Button>}>
          {periods.length ? (
            <ol className="relative space-y-1.5">{periods.map((x: any) => {
              const on = current && x.period === current.period; const done = isToday && x.end_time <= now;
              return (
                <li key={x.period} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2", on ? "border-[#263FA8]/40 bg-[#EEF2FF]" : "border-[#EEF1F7] bg-white", done && "opacity-60")}>
                  <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold", on ? "bg-[#263FA8] text-white" : "bg-[#F1F4FA] text-[#475569]")}>P{x.period}</span>
                  <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold text-[#0B1020]">{x.subject || "Free period"}</div><div className="truncate text-[11.5px] text-[#64748B]">{x.teacher || "—"}</div></div>
                  <span className="shrink-0 text-[11.5px] tabular-nums text-[#64748B]">{x.start_time}–{x.end_time}</span>
                  {on && <Tag tone="blue">Now</Tag>}
                </li>
              );
            })}</ol>
          ) : <EmptyState icon={CalendarDays} title="No timetable yet" description="Your class timetable appears here once the school publishes it." />}
        </Panel>
        {/* homework */}
        <Panel title="Homework due" subtitle="Soonest first" actions={<Button size="sm" variant="ghost" icon={NotebookPen} onClick={() => go("myhomework")}>All homework</Button>}>
          {hw.pending.length ? (
            <div className="space-y-2">{hw.pending.map((h: any) => (
              <div key={h.id} className="flex items-start gap-3 rounded-xl border border-[#EEF1F7] px-3 py-2.5">
                <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", h.daysLeft <= 1 ? "bg-rose-50 text-rose-600" : h.daysLeft <= 3 ? "bg-amber-50 text-amber-700" : "bg-[#F1F4FA] text-[#475569]")}><BookOpen className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold text-[#0B1020]">{h.title}</div><div className="truncate text-[11.5px] text-[#64748B]">{h.subject || "General"}{h.teacher ? ` · ${h.teacher}` : ""}</div></div>
                <Tag tone={h.daysLeft <= 1 ? "red" : h.daysLeft <= 3 ? "amber" : "slate"}>{h.daysLeft <= 0 ? "Due today" : h.daysLeft === 1 ? "Tomorrow" : `In ${h.daysLeft} days`}</Tag>
              </div>))}</div>
          ) : <EmptyState icon={CheckCircle2} title="You're all caught up" description="No homework due right now." />}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* results */}
        <Panel title="My results" subtitle={rs ? `${rs.exam} · ${day(rs.date, { month: "short", year: "numeric" })}` : "No published results yet"} actions={<Button size="sm" variant="ghost" icon={Award} onClick={() => go("myresults")}>Details</Button>} className="xl:col-span-1">
          {rs ? (
            <>
              <div className="flex items-end justify-between gap-3"><div className={cn("text-[30px] font-bold tracking-[-0.03em]", pctTone(rs.pct))}>{rs.pct}%</div><div className="w-40"><Spark points={rs.trend} /></div></div>
              <div className="mt-2 space-y-2">{rs.subjects.slice(0, 6).map((s: any) => (
                <div key={s.subject}><div className="flex justify-between text-[12px]"><span className="font-medium text-[#334155]">{s.subject}</span><span className="tabular-nums font-semibold text-[#0B1020]">{s.pct}%{s.change != null && s.change !== 0 && <span className={cn("ml-1.5 text-[10.5px]", s.change > 0 ? "text-emerald-600" : "text-rose-600")}>{s.change > 0 ? "▲" : "▼"}{Math.abs(s.change)}</span>}</span></div><Bar value={s.pct} color={s.pct >= 85 ? "#1F9D74" : s.pct >= 60 ? "#263FA8" : "#D97706"} /></div>))}</div>
            </>
          ) : <EmptyState icon={Award} title="No results yet" description="Published exam results appear here." />}
        </Panel>
        {/* counsellor */}
        <section className="flex flex-col rounded-2xl border border-[#E2E6EF] bg-[linear-gradient(160deg,#FFFFFF_0%,#F6F3FF_100%)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#263FA8,#7C5CE0)] text-white"><Sparkles className="h-4.5 w-4.5" /></span><div><div className="text-[14px] font-bold text-[#0B1020]">AI Smart Counsellor</div><div className="text-[11.5px] text-[#64748B]">Interests, strengths, streams and careers</div></div></div>
          {cs.taken ? (
            <div className="mt-3 flex-1">
              <div className="flex items-center gap-2"><span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Your code</span>{String(cs.code || "").split("").map((k: string) => <span key={k} className="flex h-7 w-7 items-center justify-center rounded-lg text-[13px] font-extrabold text-white" style={{ background: RIASEC_COLOR[k] || "#263FA8" }}>{k}</span>)}</div>
              {cs.stream && <div className="mt-2 text-[12.5px] text-[#334155]">Best stream fit: <b>{cs.stream}</b></div>}
              <div className="mt-1.5 flex flex-wrap gap-1">{cs.top.map((t: string) => <Tag key={t} tone="violet">{t}</Tag>)}</div>
            </div>
          ) : <p className="mt-3 flex-1 text-[12.5px] leading-relaxed text-[#475569]">{cs.eligible ? "Take your career assessment to discover the streams, courses and careers that fit you — about 35 minutes, and it saves as you go." : "The career assessment opens from Grade 5."}</p>}
          <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" icon={Compass} onClick={() => go("ai", "counsellor")}>{cs.taken ? "Open my report" : "Start assessment"}</Button>{cs.taken && <Button size="sm" variant="outline" onClick={() => go("ai", "counsellor")}>Ask the counsellor</Button>}</div>
        </section>
        {/* notices */}
        <Panel title="Notices" subtitle="From school" actions={<Button size="sm" variant="ghost" icon={Megaphone} onClick={() => go("communication", "center")}>All</Button>}>
          {d.notices.length ? <div className="divide-y divide-[#EEF1F7]">{d.notices.map((n: any) => (
            <div key={n.id} className="flex items-start gap-2.5 py-2"><Bell className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", /high|urgent/i.test(n.priority || "") ? "text-rose-600" : "text-[#94A3B8]")} /><div className="min-w-0"><div className="text-[12.5px] font-semibold text-[#0B1020]">{n.title}</div><div className="text-[11px] text-[#94A3B8]">{day(n.published_at)}{n.pinned ? " · pinned" : ""}</div></div></div>))}</div>
            : <EmptyState icon={Megaphone} title="No notices" />}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Coming up" subtitle="School events" actions={<Button size="sm" variant="ghost" onClick={() => go("myactivities")}>All</Button>}>
          {d.events.length ? <div className="space-y-2">{d.events.map((e: any) => (
            <div key={e.title + e.start_date} className="flex items-center gap-3"><div className="flex w-11 shrink-0 flex-col items-center rounded-lg border border-[#EEF1F7] bg-[#FAFBFE] py-1"><span className="text-[9.5px] font-bold uppercase text-[#B7791F]">{day(e.start_date, { month: "short" })}</span><span className="text-[15px] font-bold leading-none text-[#0B1020]">{day(e.start_date, { day: "numeric" })}</span></div><div className="min-w-0"><div className="truncate text-[12.5px] font-semibold text-[#0B1020]">{e.title}</div><div className="truncate text-[11px] text-[#64748B]">{e.kind || "Event"}{e.venue ? ` · ${e.venue}` : ""}</div></div></div>))}</div>
            : <EmptyState icon={CalendarDays} title="Nothing scheduled" />}
        </Panel>
        <Panel title="My clubs" subtitle="Activities you're part of" actions={<Button size="sm" variant="ghost" onClick={() => go("myactivities")}>All</Button>}>
          {d.clubs.length ? <div className="space-y-2">{d.clubs.map((c: any, i: number) => (
            <div key={i} className="flex items-center gap-3 rounded-xl border border-[#EEF1F7] px-3 py-2"><Trophy className="h-4 w-4 shrink-0 text-[#B7791F]" /><div className="min-w-0 flex-1"><div className="truncate text-[12.5px] font-semibold text-[#0B1020]">{c.name}</div><div className="truncate text-[11px] text-[#64748B]">{c.days || ""}{c.start_time ? ` · ${c.start_time}` : ""}{c.venue ? ` · ${c.venue}` : ""}</div></div></div>))}</div>
            : <EmptyState icon={Trophy} title="No clubs yet" description="Ask your class teacher about clubs you can join." />}
        </Panel>
        <Panel title="Getting to school" subtitle="Transport">
          {d.transport ? (
            <div className="space-y-2 text-[12.5px]"><div className="flex items-center gap-2.5"><Bus className="h-4 w-4 text-[#263FA8]" /><b className="text-[#0B1020]">{d.transport.route}</b></div>{d.transport.stop && <div className="flex items-center gap-2.5 text-[#475569]"><MapPin className="h-4 w-4 text-[#94A3B8]" />Stop: {d.transport.stop}</div>}<div className="flex items-center gap-2.5 text-[#475569]"><Clock className="h-4 w-4 text-[#94A3B8]" />{/both/i.test(d.transport.mode) ? "Pick-up and drop" : d.transport.mode}</div></div>
          ) : <EmptyState icon={Home} title="Own transport" description="No school bus is assigned to you." />}
        </Panel>
      </div>

      <AccessNote access={d.access} />
    </div>
  );
}

function AccessNote({ access }: { access: any }) {
  const { navigate } = useApp();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E6EF] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
      <div className="min-w-0 flex-1 text-[12px] leading-relaxed text-[#475569]"><b className="text-[#0B1020]">Your access:</b> enrolled since {day(access.since, { month: "short", year: "numeric" })} · session {access.session || "—"}. {access.policy}</div>
      <Button size="sm" variant="outline" icon={FolderDown} onClick={() => navigate("myprofile" as any)}>My portfolio</Button>
    </div>
  );
}

/* ------------------------------------------------------------------ sections */
export function StudentPortal({ section }: { section: string }) {
  const meta = STUDENT_SECTIONS.find((s) => s.key === section);
  if (!meta) return <EmptyState title="Not found" />;
  const View = ({ timetable: Timetable, homework: Homework, attendance: Attendance, results: Results, fees: Fees, library: LibraryView, transport: Transport, activities: Activities, profile: Profile } as any)[section];
  return <div className="space-y-4"><View meta={meta} /></div>;
}

function Timetable({ meta }: any) {
  const q = useMy("timetable");
  return <Gate q={q}>{(d) => {
    const days = d.week; const max = d.periods || 0;
    const now = nowHM(); const todayName = d.today?.day;
    return (
      <>
        <SectionHead icon={meta.icon} title={meta.label} desc={`${days.length} school days · ${max} periods a day`} />
        {days.length ? (
          <Card className="overflow-x-auto p-0 lx-scroll">
            <table className="w-full min-w-[720px] border-collapse text-[12px]">
              <thead><tr className="bg-[#F6F7FB]"><th className="sticky left-0 z-10 w-24 border-b border-[#E2E6EF] bg-[#F6F7FB] px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748B]">Day</th>
                {Array.from({ length: max }, (_, i) => { const t = days.flatMap((x: any) => x.periods).find((p: any) => p.period === i + 1); return <th key={i} className="border-b border-[#E2E6EF] px-2 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748B]">P{i + 1}<div className="font-medium normal-case tracking-normal text-[#94A3B8]">{t ? `${t.start_time}–${t.end_time}` : ""}</div></th>; })}</tr></thead>
              <tbody>{days.map((dd: any) => (
                <tr key={dd.day} className={cn(dd.day === todayName && "bg-[#F7F9FF]")}>
                  <td className={cn("sticky left-0 z-10 border-b border-[#EEF1F7] px-3 py-2 font-semibold", dd.day === todayName ? "bg-[#EEF2FF] text-[#1E2A78]" : "bg-white text-[#0B1020]")}>{dd.day.slice(0, 3)}{dd.day === todayName && <div className="text-[10px] font-bold text-[#263FA8]">Today</div>}</td>
                  {Array.from({ length: max }, (_, i) => { const p = dd.periods.find((x: any) => x.period === i + 1); const on = dd.day === todayName && p && p.start_time <= now && now < p.end_time;
                    return <td key={i} className="border-b border-[#EEF1F7] px-1.5 py-1.5 align-top">{p ? <div className={cn("rounded-lg border px-2 py-1.5", on ? "border-[#263FA8] bg-[#EEF2FF]" : "border-[#EEF1F7] bg-white")}><div className="truncate font-semibold text-[#0B1020]">{p.subject || "—"}</div><div className="truncate text-[10.5px] text-[#64748B]">{p.teacher || ""}</div></div> : <span className="text-[#CBD5E1]">—</span>}</td>; })}
                </tr>))}</tbody>
            </table>
          </Card>
        ) : <EmptyState icon={CalendarDays} title="No timetable yet" description="Your class timetable appears here once the school publishes it." />}
      </>
    );
  }}</Gate>;
}

function Homework({ meta }: any) {
  const q = useMy("homework");
  const [tab, setTab] = React.useState("Pending");
  return <Gate q={q}>{(d) => {
    const items = d.items; const by = (s: string) => items.filter((h: any) => (s === "Done" ? /Submitted|Graded/.test(h.state) : h.state === s));
    const list = tab === "All" ? items : by(tab);
    return (
      <>
        <SectionHead icon={meta.icon} title={meta.label} desc="Set by your teachers for your class" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard label="Pending" value={by("Pending").length} icon={Clock} tone="text-amber-700 bg-amber-50" />
          <KpiCard label="Handed in" value={by("Done").length} icon={CheckCircle2} tone="text-emerald-700 bg-emerald-50" />
          <KpiCard label="Missed" value={by("Missed").length} icon={XCircle} tone="text-rose-700 bg-rose-50" />
          <KpiCard label="Completion" value={items.length ? `${Math.round((100 * by("Done").length) / Math.max(1, items.length - by("Pending").length))}%` : "—"} context="of homework already due" icon={TrendingUp} />
        </div>
        <UnderlineTabs tabs={[{ key: "Pending", label: "Pending", count: by("Pending").length }, { key: "Done", label: "Handed in", count: by("Done").length }, { key: "Missed", label: "Missed", count: by("Missed").length }, { key: "All", label: "All", count: items.length }]} value={tab} onChange={setTab} />
        {list.length ? <div className="grid gap-3 md:grid-cols-2">{list.map((h: any) => (
          <Card key={h.id} className="p-4">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#B7791F]">{h.subject || "General"}</div><h3 className="mt-0.5 text-[14px] font-bold text-[#0B1020]">{h.title}</h3></div>
              <Tag tone={h.state === "Pending" ? (h.daysLeft <= 1 ? "red" : "amber") : h.state === "Missed" ? "red" : "green"}>{h.state === "Pending" ? (h.daysLeft <= 0 ? "Due today" : `Due in ${h.daysLeft}d`) : h.state}</Tag></div>
            {h.description && <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#475569]">{h.description}</p>}
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#EEF1F7] pt-2 text-[11.5px] text-[#64748B]"><span>Set {day(h.assigned_date)}</span><span>Due {day(h.due_date)}</span>{h.teacher && <span>{h.teacher}</span>}{h.submitted_at && <span>Handed in {day(h.submitted_at)}</span>}{h.score != null && <span className="font-semibold text-[#0B1020]">Score {h.score}</span>}</div>
          </Card>))}</div>
          : <EmptyState icon={NotebookPen} title={tab === "Pending" ? "Nothing pending" : "Nothing here"} description={tab === "Pending" ? "You're all caught up." : undefined} />}
        <Banner tone="info">To hand in work online, open the assignment from <b>LMS → Assignments</b>. Your teacher marks it here once it is received.</Banner>
      </>
    );
  }}</Gate>;
}

function Attendance({ meta }: any) {
  const q = useMy("attendance");
  return <Gate q={q}>{(d) => (
    <>
      <SectionHead icon={meta.icon} title={meta.label} desc="This academic year, from your class registers" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <KpiCard label="Attendance" value={<span className={pctTone(d.rate)}>{d.rate == null ? "—" : `${d.rate}%`}</span>} context={d.rate != null && d.rate < 75 ? "Below the 75% CBSE requirement" : "CBSE needs 75%+"} icon={CalendarCheck} />
        <KpiCard label="Present" value={d.present} icon={CheckCircle2} tone="text-emerald-700 bg-emerald-50" />
        <KpiCard label="Late" value={d.late} icon={Clock} tone="text-amber-700 bg-amber-50" />
        <KpiCard label="Half day" value={d.half} icon={Clock} />
        <KpiCard label="Absent" value={d.absent} icon={XCircle} tone="text-rose-700 bg-rose-50" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Panel title="Month by month" subtitle="Share of days present">
          {d.months.length ? <div className="space-y-2.5">{d.months.map((m: any) => (
            <div key={m.month}><div className="flex justify-between text-[12px]"><span className="font-medium text-[#334155]">{day(m.month + "-01", { month: "long", year: "numeric" })}</span><span className="tabular-nums text-[#64748B]"><b className="text-[#0B1020]">{m.rate}%</b> · {m.present + m.late}/{m.total} days</span></div><Bar value={m.rate} color={m.rate >= 90 ? "#1F9D74" : m.rate >= 75 ? "#263FA8" : "#D97706"} /></div>))}</div>
            : <EmptyState icon={CalendarCheck} title="No registers yet" />}
        </Panel>
        <Panel title="Recent days" subtitle="Latest register entries">
          <DataTable columns={[{ key: "date", label: "Date", render: (r: any) => day(r.date, { weekday: "short", day: "numeric", month: "short" }) }, { key: "status", label: "Status", render: (r: any) => <Tag tone={/present/i.test(r.status) ? "green" : /late|half/i.test(r.status) ? "amber" : "red"}>{r.status}</Tag> }, { key: "remark", label: "Note", render: (r: any) => r.remark || "—" }]} rows={d.recent} rowKey={(r: any, i: number) => `${r.date}${i}`} empty="No entries yet." />
        </Panel>
      </div>
      {d.years.length ? <Panel title="Previous years" subtitle="Your attendance history at this school">
        <DataTable columns={[{ key: "year", label: "Year" }, { key: "grade", label: "Class" }, { key: "present", label: "Present" }, { key: "absent", label: "Absent" }, { key: "total", label: "Working days" }, { key: "rate", label: "Attendance", render: (r: any) => <b className={pctTone(r.rate)}>{r.rate}%</b> }]} rows={d.years} rowKey={(r: any) => r.year} />
      </Panel> : null}
    </>
  )}</Gate>;
}

function Results({ meta }: any) {
  const q = useMy("results");
  const [sel, setSel] = React.useState<number | null>(null);
  return <Gate q={q}>{(d) => {
    const ex = d.exams; const cur = ex.find((e: any) => e.id === sel) || ex[0];
    const trend = [...ex].reverse().map((e: any) => ({ name: e.name, pct: e.pct }));
    const best = cur ? [...cur.subjects].sort((a: any, b: any) => b.pct - a.pct) : [];
    return (
      <>
        <SectionHead icon={meta.icon} title={meta.label} desc={`${ex.length} published examinations`} />
        {cur ? (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <KpiCard label={cur.name} value={<span className={pctTone(cur.pct)}>{cur.pct}%</span>} context={`${cur.score}/${cur.max} marks`} icon={Award} />
              <KpiCard label="Best subject" value={best[0]?.subject || "—"} context={best[0] ? `${best[0].pct}%` : ""} icon={TrendingUp} tone="text-emerald-700 bg-emerald-50" />
              <KpiCard label="Needs attention" value={best[best.length - 1]?.subject || "—"} context={best.length ? `${best[best.length - 1].pct}%` : ""} icon={TrendingDown} tone="text-amber-700 bg-amber-50" />
              <KpiCard label="Report cards" value={d.cards.length} context={d.cards[0] ? `${d.cards[0].term} · grade ${d.cards[0].grade}` : "none published"} icon={GraduationCap} />
            </div>
            <div className="flex flex-wrap gap-1.5">{ex.map((e: any) => <button key={e.id} onClick={() => setSel(e.id)} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", e.id === cur.id ? "border-[#263FA8] bg-[#263FA8] text-white" : "border-[#E2E6EF] bg-white text-[#475569] hover:border-[#B9C8EA]")}>{e.name} · {e.pct}%</button>)}</div>
            <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr] [&>*]:min-w-0">
              <Panel title={`${cur.name} — subject marks`} subtitle={day(cur.exam_date, { day: "numeric", month: "long", year: "numeric" })}>
                <DataTable columns={[{ key: "subject", label: "Subject", render: (r: any) => <b className="text-[#0B1020]">{r.subject}</b> }, { key: "score", label: "Marks", render: (r: any) => `${r.score}/${r.max_score}` }, { key: "pct", label: "%", render: (r: any) => <div className="flex min-w-[120px] items-center gap-2"><Bar value={r.pct} color={r.pct >= 85 ? "#1F9D74" : r.pct >= 60 ? "#263FA8" : "#D97706"} /><span className="w-10 text-right tabular-nums">{r.pct}</span></div> }, { key: "grade", label: "Grade", render: (r: any) => r.grade ? <Tag tone="blue">{r.grade}</Tag> : "—" }]} rows={cur.subjects} rowKey={(r: any) => r.subject} />
              </Panel>
              <Panel title="Progress over time" subtitle="Overall % in each examination">
                {trend.length > 1 ? <div className="px-1"><Spark points={trend} /><div className="mt-2 space-y-1.5">{[...ex].slice(0, 6).map((e: any) => <div key={e.id} className="flex justify-between text-[12px]"><span className="text-[#475569]">{e.name}</span><b className={pctTone(e.pct)}>{e.pct}%</b></div>)}</div></div> : <p className="text-[12.5px] text-[#64748B]">Your progress chart appears after two examinations.</p>}
              </Panel>
            </div>
          </>
        ) : <EmptyState icon={Award} title="No results yet" description="Results appear here once the school publishes them." />}
      </>
    );
  }}</Gate>;
}

function Fees({ meta }: any) {
  const q = useMy("fees");
  const [open, setOpen] = React.useState<number | null>(null);
  return <Gate q={q}>{(d) => (
    <>
      <SectionHead icon={meta.icon} title={meta.label} desc="Your fee invoices and payments — view only" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <KpiCard label="Outstanding" value={d.outstanding ? inr(d.outstanding) : "Nil"} context={d.next ? `${d.next.term} · due ${day(d.next.due_date)}` : "Nothing due"} icon={Wallet} tone={d.outstanding ? "text-rose-700 bg-rose-50" : "text-emerald-700 bg-emerald-50"} />
        <KpiCard label="Invoices" value={d.invoices.length} context="all years" icon={BookOpen} />
        <KpiCard label="Payments" value={d.payments.length} context={d.payments[0] ? `last ${day(d.payments[0].paid_at)}` : "none yet"} icon={CheckCircle2} />
      </div>
      {d.outstanding > 0 && <Banner tone="warn" title="Fees are due">Please remind your parent or guardian — fees can be paid at the school fee counter or from the parent account.</Banner>}
      <Panel title="Invoices" subtitle="Newest first · tap a row to see the fee heads">
        <DataTable columns={[{ key: "term", label: "Term", render: (r: any) => <b className="text-[#0B1020]">{r.term}</b> }, { key: "invoice_no", label: "Invoice" }, { key: "due_date", label: "Due", render: (r: any) => day(r.due_date, { day: "numeric", month: "short", year: "numeric" }) }, { key: "net_amount", label: "Amount", render: (r: any) => inr(r.net_amount) }, { key: "paid_amount", label: "Paid", render: (r: any) => inr(r.paid_amount) }, { key: "balance", label: "Balance", render: (r: any) => <b className={r.balance > 0 ? "text-rose-600" : "text-emerald-600"}>{inr(r.balance)}</b> }, { key: "status", label: "Status", render: (r: any) => <Tag tone={/paid/i.test(r.status) && !(r.balance > 0) ? "green" : /overdue/i.test(r.status) ? "red" : "amber"}>{r.balance > 0 && /paid/i.test(r.status) ? "Partial" : r.status}</Tag> }]}
          rows={d.invoices} rowKey={(r: any) => r.id} onRowClick={(r: any) => setOpen(open === r.id ? null : r.id)} />
        {open && (() => { const inv = d.invoices.find((x: any) => x.id === open); return inv?.lines?.length ? <div className="mt-3 rounded-xl border border-[#EEF1F7] bg-[#FAFBFE] p-3"><div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#64748B]">{inv.term} — fee heads</div>{inv.lines.map((l: any, i: number) => <div key={i} className="flex justify-between py-0.5 text-[12.5px]"><span className="text-[#334155]">{l.label}</span><span className={cn("tabular-nums", /discount|concession|waiver/i.test(l.kind) ? "text-emerald-600" : "text-[#0B1020]")}>{inr(l.amount)}</span></div>)}</div> : <p className="mt-3 text-[12px] text-[#64748B]">No itemised heads on this invoice.</p>; })()}
      </Panel>
      <Panel title="Payments" subtitle="Receipts on record">
        <DataTable columns={[{ key: "receipt_no", label: "Receipt" }, { key: "paid_at", label: "Date", render: (r: any) => day(r.paid_at, { day: "numeric", month: "short", year: "numeric" }) }, { key: "mode", label: "Mode" }, { key: "amount", label: "Amount", render: (r: any) => <b>{inr(r.amount)}</b> }]} rows={d.payments} rowKey={(r: any) => r.receipt_no} empty="No payments recorded." />
      </Panel>
    </>
  )}</Gate>;
}

function LibraryView({ meta }: any) {
  const q = useMy("library");
  return <Gate q={q}>{(d) => (
    <>
      <SectionHead icon={meta.icon} title={meta.label} desc="Books issued to you by the school library" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <KpiCard label="With you" value={d.out} icon={BookOpen} />
        <KpiCard label="Overdue" value={d.overdue} icon={AlertTriangle} tone={d.overdue ? "text-rose-700 bg-rose-50" : undefined} />
        <KpiCard label="Borrowed in total" value={d.loans.length} icon={Library} />
      </div>
      {d.loans.length ? <div className="grid gap-3 md:grid-cols-2">{d.loans.map((l: any, i: number) => (
        <Card key={i} className="flex gap-3 p-4"><span className="flex h-14 w-11 shrink-0 items-center justify-center rounded-md bg-[linear-gradient(160deg,#1E2A78,#7C5CE0)] text-white"><BookOpen className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-[13.5px] font-bold text-[#0B1020]">{l.title}</h3><div className="truncate text-[11.5px] text-[#64748B]">{l.author}{l.category ? ` · ${l.category}` : ""}</div></div><Tag tone={l.state === "Overdue" ? "red" : l.state === "Issued" ? "blue" : "green"}>{l.state}</Tag></div>
            <div className="mt-2 flex flex-wrap gap-x-4 text-[11.5px] text-[#64748B]"><span>Issued {day(l.issued_at)}</span>{l.returned_at ? <span>Returned {day(l.returned_at)}</span> : <span>Return by <b className="text-[#0B1020]">{day(l.due_at)}</b></span>}{l.fine > 0 && <span className="text-rose-600">Fine {inr(l.fine)}</span>}</div></div></Card>))}</div>
        : <EmptyState icon={Library} title="No books yet" description="Visit the school library to borrow books — they'll appear here." />}
    </>
  )}</Gate>;
}

function Transport({ meta }: any) {
  const q = useMy("transport");
  return <Gate q={q}>{(d) => (
    <>
      <SectionHead icon={meta.icon} title={meta.label} desc="Your school bus details" />
      {d.transport ? (
        <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
          <Card className="p-5"><div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#263FA8]"><Bus className="h-6 w-6" /></span><div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Route</div><div className="text-[16px] font-bold text-[#0B1020]">{d.transport.route}</div></div></div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-[12.5px]">{[["Stop", d.transport.stop || "—"], ["Service", /both/i.test(d.transport.mode) ? "Pick-up and drop" : d.transport.mode], ["Since", d.transport.since || "—"], ["Status", d.transport.status || "Assigned"]].map(([k, v]) => <div key={k} className="rounded-xl border border-[#EEF1F7] bg-[#FAFBFE] px-3 py-2"><div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#94A3B8]">{k}</div><div className="font-semibold text-[#0B1020]">{v}</div></div>)}</div></Card>
          <Card className="p-5 text-[12.5px] leading-relaxed text-[#475569]"><h3 className="mb-1.5 text-[14px] font-bold text-[#0B1020]">Bus safety</h3><ul className="list-disc space-y-1 pl-4"><li>Be at your stop five minutes early.</li><li>Carry your ID card and stay seated with the belt on.</li><li>If you miss the bus, tell your parent and the class teacher.</li><li>Changes to your stop are made by the transport office on your parent's request.</li></ul></Card>
        </div>
      ) : <EmptyState icon={Bus} title="No school bus assigned" description="You use your own transport. Your parent can request a bus seat from the school office." />}
    </>
  )}</Gate>;
}

function Activities({ meta }: any) {
  const q = useMy("activities");
  return <Gate q={q}>{(d) => (
    <>
      <SectionHead icon={meta.icon} title={meta.label} desc="Your clubs, school events and what's coming up" />
      <Panel title="My clubs & activities" subtitle={`${d.clubs.length} joined`}>
        {d.clubs.length ? <div className="grid gap-3 md:grid-cols-2">{d.clubs.map((c: any, i: number) => (
          <div key={i} className="rounded-xl border border-[#EEF1F7] p-3.5"><div className="flex items-start justify-between gap-2"><div><div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#B7791F]">{c.category || "Activity"}</div><div className="text-[14px] font-bold text-[#0B1020]">{c.name}{c.group_label ? <span className="font-medium text-[#64748B]"> · {c.group_label}</span> : null}</div></div><Tag tone="green">{c.status || "Active"}</Tag></div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 text-[11.5px] text-[#64748B]">{c.days && <span>{c.days}</span>}{c.start_time && <span>{c.start_time}–{c.end_time}</span>}{c.venue && <span>{c.venue}</span>}{c.coach && <span>Coach: {c.coach}</span>}</div></div>))}</div>
          : <EmptyState icon={Trophy} title="No clubs yet" description="Ask your class teacher about clubs and sports you can join." />}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Panel title="Coming up" subtitle="School events">
          {d.events.length ? <div className="divide-y divide-[#EEF1F7]">{d.events.map((e: any, i: number) => <div key={i} className="py-2"><div className="flex items-center justify-between gap-2"><b className="text-[13px] text-[#0B1020]">{e.title}</b><Tag tone="blue">{day(e.start_date)}</Tag></div><div className="text-[11.5px] text-[#64748B]">{e.kind || "Event"}{e.venue ? ` · ${e.venue}` : ""}</div>{e.description && <p className="mt-0.5 text-[12px] text-[#475569]">{e.description}</p>}</div>)}</div> : <EmptyState icon={CalendarDays} title="Nothing scheduled" />}
        </Panel>
        <Panel title="Recently" subtitle="Past events">
          {d.past.length ? <div className="divide-y divide-[#EEF1F7]">{d.past.map((e: any, i: number) => <div key={i} className="flex items-center justify-between gap-2 py-2"><span className="text-[12.5px] font-semibold text-[#334155]">{e.title}</span><span className="text-[11.5px] text-[#94A3B8]">{day(e.start_date, { day: "numeric", month: "short", year: "numeric" })}</span></div>)}</div> : <EmptyState icon={CalendarDays} title="No past events" />}
        </Panel>
      </div>
    </>
  )}</Gate>;
}

function Profile({ meta }: any) {
  const q = useMy("profile");
  const { navigate } = useApp();
  const [busy, setBusy] = React.useState(false);
  return <Gate q={q}>{(d) => {
    const p = d.profile, a = d.access;
    const rows: [string, any][] = [["Full name", p.name], ["Admission no.", p.admission_no], ["Class", p.className], ["Roll no.", p.roll_no], ["House", p.house], ["Board", p.board], ["Class teacher", p.class_teacher], ["Date of birth", day(p.dob, { day: "numeric", month: "long", year: "numeric" })], ["Blood group", p.blood_group], ["Admitted on", day(p.admission_date, { day: "numeric", month: "long", year: "numeric" })], ["Parent / guardian", p.guardian ? `${p.guardian}${p.guardian_relation ? ` (${p.guardian_relation})` : ""}` : "—"], ["Guardian phone", p.guardian_phone]];
    const download = async () => { setBusy(true); try { const { printPortfolio } = await import("./counsellor/report-doc"); await printPortfolio(""); } catch (e: any) { toast({ title: "Could not build the portfolio", description: e.message, variant: "destructive" }); } finally { setBusy(false); } };
    return (
      <>
        <SectionHead icon={meta.icon} title={meta.label} desc="Your school record — ask the office to correct anything that's wrong" />
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
          <Panel title="My details">
            <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">{rows.map(([k, v]) => <div key={k} className="border-b border-[#F1F4FA] pb-2"><dt className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#94A3B8]">{k}</dt><dd className="text-[13px] font-semibold text-[#0B1020]">{v || "—"}</dd></div>)}</dl>
          </Panel>
          <div className="space-y-4">
            <section className="rounded-2xl border border-emerald-200 bg-[linear-gradient(160deg,#FFFFFF,#F0FBF6)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-600" /><h3 className="text-[14px] font-bold text-[#0B1020]">Your LearnX access</h3><Tag tone="green">{a.status}</Tag></div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">{[["Enrolled since", day(a.since, { month: "short", year: "numeric" })], ["This session", a.session || "—"], ["Session ends", day(a.sessionEnds, { day: "numeric", month: "short", year: "numeric" })], ["Years left (to Class 12)", a.yearsLeft]].map(([k, v]) => <div key={k as string} className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-[#EEF1F7]"><div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#94A3B8]">{k}</div><div className="font-semibold text-[#0B1020]">{v}</div></div>)}</div>
              <p className="mt-3 text-[12px] leading-relaxed text-[#475569]">{a.policy}</p>
            </section>
            <section className="rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h3 className="text-[14px] font-bold text-[#0B1020]">Take it with you</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#475569]">Your career portfolio has every assessment, your shortlisted careers and courses, roadmap progress and your latest full counselling report — ready to save as PDF.</p>
              <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" icon={FolderDown} onClick={download} disabled={busy || !d.counsellor?.eligible}>{busy ? "Preparing…" : "Download career portfolio"}</Button><Button size="sm" variant="outline" icon={Compass} onClick={() => navigate("ai" as any, "counsellor" as any)}>AI Smart Counsellor</Button></div>
              {!d.counsellor?.taken && d.counsellor?.eligible && <p className="mt-2 text-[11.5px] text-[#64748B]">Take the career assessment first to fill your portfolio.</p>}
            </section>
          </div>
        </div>
      </>
    );
  }}</Gate>;
}
