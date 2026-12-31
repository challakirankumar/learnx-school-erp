"use client";
// LMS for students and parents — read-only, built around the student's own class.
//   My Classes  : live classes on now (Join), today's periods, the next live lessons, every subject with its teacher and digital classroom
//   Live Classes: on now, scheduled by the teachers (with the class, subject, teacher and time), recent sessions and live-class quizzes
//   Assessments : what teachers have set — answer online (auto-marked) or upload an answer sheet; scores and feedback come back here
//   Assignments : homework, with hand-in (files + note) for the student
// Nothing here creates classrooms, live classes or assessments: only teaching staff do that.
import * as React from "react";
import {
  MonitorPlay, Radio, CalendarClock, ClipboardCheck, BookOpen, Clock, CheckCircle2, Upload, FileText, X, Loader2,
  PlayCircle, Link2, AlertTriangle, Timer, Trophy, ChevronRight, Lock, GraduationCap, Send,
} from "lucide-react";
import { api, apiUrl } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { ScanButton } from "@/components/school/scan";
import { useApi, Hero, Button, Panel, EmptyState, ErrorState, LoadingSkeleton, StatusChip, DataTable } from "../shared";
import { AssignmentStudio } from "./assignment-studio";

const NAV = [
  { key: "classrooms", label: "My Classes" }, { key: "live", label: "Live Classes" },
  { key: "assessments", label: "Assessments" }, { key: "assignments", label: "Assignments" }, { key: "resources", label: "Learning Resources" },
];
const card = "rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-29 08:00:00" (school time) → "Tue 29 Dec · 08:00" */
function when(t?: string | null, withDay = true) {
  if (!t) return "—";
  const s = String(t).replace("T", " ");
  const [d, hm = ""] = s.split(" ");
  const [y, m, dd] = d.split("-").map(Number);
  if (!y || !m || !dd) return s;
  const wd = WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  return `${withDay ? `${wd} ` : ""}${dd} ${MON[m - 1]}${hm ? ` · ${hm.slice(0, 5)}` : ""}`;
}
const dayKey = (t: string) => String(t).replace("T", " ").slice(0, 10);
const minsUntil = (t: string, now: string) => {
  const a = new Date(String(t).replace(" ", "T") + "Z").getTime(), b = new Date(String(now).replace(" ", "T") + "Z").getTime();
  return Math.round((a - b) / 60000);
};
const toB64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });
const kb = (n: number) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/* ───────── shell ───────── */
export function FamilyLms({ view }: { view: string }) {
  const navigate = useApp(s => s.navigate);
  const role = useApp(s => s.user?.role);
  const v = NAV.some(n => n.key === view) ? view : "classrooms";
  const [child, setChild] = React.useState<string>("");
  const qs = child ? `?student_id=${child}` : "";
  const my = useApi<any>(`/api/lms/my${qs}`, [qs]);
  React.useEffect(() => { const t = setInterval(() => my.reload(), 20000); return () => clearInterval(t); }, [qs]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = my.data;
  const parent = role === "Parent";
  return (
    <div className="space-y-5">
      {v !== "assignments" && (
        <Hero title={parent ? "Learning — your child's classes" : "My Classes"} icon={MonitorPlay}
          subtitle={d ? `${d.student.name} · ${d.class_label}${d.class_teacher ? ` · Class teacher ${d.class_teacher}` : ""}` : "Your live classes, digital classrooms, assessments and homework."}
          action={d?.children?.length > 1 ? (
            <select value={child || d.student.id} onChange={e => setChild(e.target.value)} aria-label="Child"
              className="h-10 rounded-xl border border-[#D5DCEA] bg-white px-3 text-[13.5px] font-semibold text-[#0B1020]">
              {d.children.map((c: any) => <option key={c.id} value={c.id}>{c.name} · {c.grade} {c.section}</option>)}
            </select>) : undefined} />
      )}
      <nav className="flex flex-wrap items-center gap-1.5" aria-label="Learning sections">
        {NAV.map(n => (
          <button key={n.key} onClick={() => navigate("lms", n.key)} aria-current={v === n.key ? "page" : undefined}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
              v === n.key ? "border-[#1E2A78] bg-[#1E2A78] text-white shadow-sm" : "border-[#DBE1EC] bg-white text-[#334155] hover:border-[#B9C3E0] hover:bg-[#F6F7FB]")}>
            {n.label}
            {n.key === "live" && d?.counts?.live > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[10.5px] font-bold text-white">LIVE</span>}
            {n.key === "assessments" && d?.counts?.assessments_open > 0 && <span className={cn("rounded-full px-1.5 text-[10.5px] font-bold", v === n.key ? "bg-white/20 text-white" : "bg-[#EEF2FF] text-[#2343B0]")}>{d.counts.assessments_open}</span>}
          </button>
        ))}
      </nav>
      {v === "assignments" ? <AssignmentStudio />
        : v === "resources" ? <Resources />
        : v === "assessments" ? <Assessments qs={qs} canSubmit={!parent} />
        : my.error ? <ErrorState message={my.error} onRetry={my.reload} />
        : !d ? <LoadingSkeleton rows={6} />
        : v === "live" ? <LiveView d={d} /> : <ClassesView d={d} />}
    </div>
  );
}

/* ───────── live-now banner ───────── */
function LiveNow({ rooms }: { rooms: any[] }) {
  if (!rooms?.length) return null;
  return (
    <div className="space-y-2.5">
      {rooms.map(r => (
        <div key={r.code} className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-[linear-gradient(100deg,#ECFDF5,#F7FFFB)] px-4 py-3.5 shadow-[0_1px_2px_rgba(16,185,129,0.12)]">
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Radio className="h-5 w-5" /><span className="absolute -right-1 -top-1 h-3 w-3 animate-ping rounded-full bg-red-500" /><span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-red-500" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-red-500 px-2 py-0.5 text-[10.5px] font-bold tracking-wide text-white">LIVE NOW</span>
              <span className="text-[12.5px] font-semibold text-emerald-800">{r.subject || "Class"} · {r.teacher}</span></div>
            <div className="mt-0.5 truncate text-[15px] font-bold text-[#0B1020]">{r.title}</div>
            <div className="text-[12px] text-[#3D4A6B]">Started {String(r.started_at || r.created_at || "").slice(11, 16) || "just now"} · {r.in_class} in class{r.locked ? " · locked by the teacher" : ""}</div>
          </div>
          <a href={`/live/${r.code}`} target="_blank" rel="noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-[14px] font-bold text-white shadow-sm transition hover:bg-emerald-700">
            <PlayCircle className="h-5 w-5" />Join class
          </a>
        </div>
      ))}
    </div>
  );
}

/** the join control for a scheduled lesson: live → Join; otherwise when it opens */
function JoinState({ s, now, compact }: { s: any; now: string; compact?: boolean }) {
  if (s.room_code) return <a href={`/live/${s.room_code}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-[13px] font-bold text-white hover:bg-emerald-700"><PlayCircle className="h-4 w-4" />Join now</a>;
  const m = minsUntil(s.start_time, now);
  const label = m <= 0 ? "Waiting for the teacher to start" : m <= 15 ? `Starts in ${m} min` : `Opens ${dayKey(s.start_time) === dayKey(now) ? "today" : when(s.start_time).split(" · ")[0]} · ${String(s.start_time).slice(11, 16)}`;
  return <span title="The Join button appears here as soon as your teacher starts the class." className={cn("inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6EF] bg-[#F7F9FD] px-3 text-[12.5px] font-semibold text-[#3D4A6B]", compact ? "h-8" : "h-9")}><Lock className="h-3.5 w-3.5" />{label}</span>;
}

/* ───────── My Classes ───────── */
function ClassesView({ d }: { d: any }) {
  const navigate = useApp(s => s.navigate);
  const next = (d.upcoming || []).slice(0, 4);
  return (
    <div className="space-y-4">
      <LiveNow rooms={d.live_now} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        {[["Live now", d.counts.live, Radio, "text-emerald-700 bg-emerald-50"], ["Scheduled live classes", d.counts.upcoming, CalendarClock, "text-[#1E2A78] bg-[#EEF1F8]"],
          ["Assessments open", d.counts.assessments_open, ClipboardCheck, "text-violet-700 bg-violet-50"], ["Subjects", d.counts.subjects, BookOpen, "text-amber-700 bg-amber-50"]].map(([l, v, I, tone]: any) => (
          <div key={l} className={cn(card, "flex items-center gap-3 px-4 py-3")}>
            <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tone)}><I className="h-5 w-5" /></span>
            <div className="min-w-0"><div className="text-[22px] font-bold leading-none tabular-nums text-[#0B1020]">{v}</div><div className="mt-1 truncate text-[12px] font-semibold text-[#5B677E]">{l}</div></div>
          </div>))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <Panel title={`Today · ${d.day}`} subtitle="Your periods and who teaches them">
          <div className="px-1 pb-1">
            {d.today_periods.length === 0 ? <EmptyState title="No classes today" description="Enjoy the day off — your next live classes are listed alongside." icon={CalendarClock} /> : (
              <ol className="divide-y divide-[#EEF1F7]">
                {d.today_periods.map((p: any) => (
                  <li key={p.period} className={cn("flex items-center gap-3 py-2.5", p.state === "now" && "rounded-xl bg-[#F3F6FF] px-2")}>
                    <span className={cn("w-[86px] shrink-0 text-[12px] font-semibold tabular-nums", p.state === "done" ? "text-slate-400" : "text-[#1E2A78]")}>{p.start_time}–{p.end_time}</span>
                    <div className="min-w-0 flex-1">
                      <div className={cn("truncate text-[13.5px] font-semibold", p.state === "done" ? "text-slate-400" : "text-[#0B1020]")}>{p.subject}</div>
                      <div className="truncate text-[12px] text-[#5B677E]">{p.teacher || "—"} · Period {p.period}</div>
                    </div>
                    {p.live ? <a href={`/live/${p.live.code}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-[12.5px] font-bold text-white hover:bg-emerald-700"><PlayCircle className="h-4 w-4" />Join</a>
                      : <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", p.state === "now" ? "bg-[#1E2A78] text-white" : p.state === "done" ? "bg-slate-100 text-slate-500" : "bg-[#EEF2FF] text-[#2343B0]")}>{p.state === "now" ? "Now" : p.state === "done" ? "Done" : "Later"}</span>}
                  </li>))}
              </ol>)}
          </div>
        </Panel>
        <Panel title="Next live classes" subtitle="Scheduled by your teachers" actions={<Button size="sm" variant="ghost" onClick={() => navigate("lms", "live")}>See all</Button>}>
          <div className="space-y-2 px-1 pb-1">
            {next.length === 0 ? <EmptyState title="No live classes scheduled" description="When a teacher schedules a live lesson for your class, it appears here with a Join button." icon={Radio} />
              : next.map((s: any) => (
                <div key={s.id} className="rounded-xl border border-[#EEF1F7] p-3">
                  <div className="flex items-start gap-3">
                    <div className="w-[62px] shrink-0 rounded-lg bg-[#F3F6FF] py-1.5 text-center"><div className="text-[10.5px] font-bold uppercase text-[#5B677E]">{when(s.start_time).split(" ")[0]}</div><div className="text-[16px] font-bold leading-tight text-[#1E2A78]">{String(s.start_time).slice(11, 16)}</div></div>
                    <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-bold text-[#0B1020]">{s.title}</div>
                      <div className="truncate text-[12px] text-[#5B677E]">{s.subject} · {s.teacher} · {when(s.start_time, false).split(" · ")[0]}</div>
                      {s.shared_assessments > 0 && <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700"><ClipboardCheck className="h-3 w-3" />{s.shared_assessments} assessment shared</div>}
                    </div>
                  </div>
                  <div className="mt-2 flex justify-end"><JoinState s={s} now={d.now} compact /></div>
                </div>))}
          </div>
        </Panel>
      </div>

      <Panel title="Your subjects & digital classrooms" subtitle={`Every subject on the ${d.class_label} timetable, with its teacher`}>
        <div className="grid gap-3 px-1 pb-1 sm:grid-cols-2 xl:grid-cols-3">
          {d.subjects.map((s: any) => (
            <div key={s.subject_id} className={cn("flex flex-col rounded-xl border p-3.5", s.live ? "border-emerald-300 bg-emerald-50/50" : "border-[#E4E8F1] bg-white")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><div className="truncate text-[14.5px] font-bold text-[#0B1020]">{s.subject}</div>
                  <div className="mt-0.5 flex items-center gap-1 truncate text-[12.5px] text-[#3D4A6B]"><GraduationCap className="h-3.5 w-3.5 shrink-0" />{s.teacher}</div></div>
                {s.live ? <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10.5px] font-bold text-white">LIVE</span> : s.periods_per_week ? <span className="whitespace-nowrap rounded-full bg-[#F1F4FB] px-2 py-0.5 text-[11px] font-semibold text-[#3D4A6B]">{s.periods_per_week}/week</span> : null}
              </div>
              <div className="mt-2 space-y-1 text-[12px] text-[#5B677E]">
                <div className="flex items-center gap-1.5"><MonitorPlay className="h-3.5 w-3.5" />{s.classroom ? s.classroom.name : "No digital classroom yet"}</div>
                <div className="flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5" />{s.next_session ? `Next live: ${when(s.next_session.start_time)}` : "No live class scheduled"}</div>
              </div>
              <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                {s.live ? <a href={`/live/${s.live.code}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-[12.5px] font-bold text-white hover:bg-emerald-700"><PlayCircle className="h-4 w-4" />Join live class</a> : null}
                {s.classroom?.online_link && <a href={s.classroom.online_link} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#D5DCEA] px-3 text-[12.5px] font-semibold text-[#172B55] hover:bg-[#F7F9FD]"><Link2 className="h-3.5 w-3.5" />Class link</a>}
              </div>
            </div>))}
        </div>
      </Panel>
    </div>
  );
}

/* ───────── Live Classes ───────── */
function LiveView({ d }: { d: any }) {
  const groups = React.useMemo(() => {
    const m = new Map<string, any[]>();
    for (const s of d.upcoming || []) { const k = dayKey(s.start_time); m.set(k, [...(m.get(k) || []), s]); }
    return [...m.entries()];
  }, [d.upcoming]);
  return (
    <div className="space-y-4">
      <LiveNow rooms={d.live_now} />
      {!d.live_now?.length && (
        <div className={cn(card, "flex items-start gap-3 px-4 py-3.5")}>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF1F8] text-[#1E2A78]"><Radio className="h-5 w-5" /></span>
          <div className="text-[13px] leading-relaxed text-[#3D4A6B]"><b className="text-[#0B1020]">No class is live right now.</b> When one of your teachers starts a live class for {d.class_label}, it shows here at once with a <b>Join class</b> button — this page refreshes by itself.</div>
        </div>)}
      <Panel title="Scheduled live classes" subtitle={`Every live lesson your teachers have planned for ${d.class_label}`}>
        <div className="space-y-4 px-1 pb-1">
          {groups.length === 0 ? <EmptyState title="Nothing scheduled yet" description="Your teachers schedule live classes from their periods. They appear here with the subject, teacher and time." icon={CalendarClock} />
            : groups.map(([day, rows]) => (
              <div key={day}>
                <div className="mb-1.5 text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">{dayKey(d.now) === day ? "Today" : when(`${day} 00:00`).split(" · ")[0]}</div>
                <div className="overflow-hidden rounded-xl border border-[#E4E8F1]">
                  {rows.map((s: any, i: number) => (
                    <div key={s.id} className={cn("flex flex-wrap items-center gap-3 px-3.5 py-3", i > 0 && "border-t border-[#EEF1F7]")}>
                      <span className="w-[92px] shrink-0 text-[13px] font-bold tabular-nums text-[#1E2A78]">{String(s.start_time).slice(11, 16)}–{String(s.end_time).slice(11, 16)}</span>
                      <div className="min-w-[180px] flex-1">
                        <div className="text-[13.5px] font-bold text-[#0B1020]">{s.title}</div>
                        <div className="text-[12px] text-[#5B677E]">{s.subject} · {s.teacher} · {d.class_label}{s.classroom ? ` · ${s.classroom}` : ""}</div>
                        {s.description && <div className="mt-0.5 line-clamp-1 text-[12px] text-[#8090AE]">{s.description}</div>}
                      </div>
                      {s.shared_assessments > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700"><ClipboardCheck className="h-3 w-3" />Assessment shared</span>}
                      <JoinState s={s} now={d.now} />
                    </div>))}
                </div>
              </div>))}
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Panel title="Recent live classes" subtitle="Sessions that have finished">
          <div className="px-1 pb-1">{(d.past || []).length === 0 ? <EmptyState title="No past sessions yet" icon={Clock} /> : (
            <ul className="divide-y divide-[#EEF1F7]">{d.past.map((s: any) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold text-[#0B1020]">{String(s.title || "").replace(/^Live session · /, "")}</div><div className="text-[12px] text-[#5B677E]">{s.subject} · {s.teacher}</div></div>
                <span className="whitespace-nowrap text-[12px] text-[#5B677E]">{when(s.start_time)}</span></li>))}</ul>)}</div>
        </Panel>
        <Panel title="Quizzes from live classes" subtitle="Questions your teachers asked during live lessons">
          <div className="px-1 pb-1">{(d.live_quizzes || []).length === 0 ? <EmptyState title="No live quizzes yet" description="When a teacher launches a quiz during a live class, your result is kept here." icon={Trophy} /> : (
            <ul className="divide-y divide-[#EEF1F7]">{d.live_quizzes.map((z: any) => (
              <li key={z.id} className="flex items-center gap-3 py-2.5"><Trophy className="h-4 w-4 shrink-0 text-amber-500" />
                <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold text-[#0B1020]">{z.title}</div><div className="truncate text-[12px] text-[#5B677E]">{z.subject || "Class"} · {z.teacher} · {when(z.created_at)}</div></div>
                <span className="whitespace-nowrap text-[12.5px] font-bold text-[#1E2A78]">{z.answered ? `${z.correct}/${z.questions} · ${z.points} pts` : "Not answered"}</span></li>))}</ul>)}</div>
        </Panel>
      </div>
    </div>
  );
}

/* ───────── Assessments ───────── */
const STATE: Record<string, [string, string]> = {
  open: ["Open", "bg-emerald-50 text-emerald-700"], upcoming: ["Opens soon", "bg-[#EEF2FF] text-[#2343B0]"], submitted: ["Submitted — awaiting check", "bg-amber-50 text-amber-800"],
  checked: ["Checked", "bg-[#0E1A3F] text-white"], closed: ["Closed", "bg-slate-100 text-slate-500"],
};
function Assessments({ qs, canSubmit }: { qs: string; canSubmit: boolean }) {
  const list = useApi<any>(`/api/lms/my/assessments${qs}`, [qs]);
  const [tab, setTab] = React.useState<"todo" | "done" | "all">("todo");
  const [open, setOpen] = React.useState<number | null>(null);
  if (list.error) return <ErrorState message={list.error} onRetry={list.reload} />;
  if (!list.data) return <LoadingSkeleton rows={5} />;
  const all: any[] = list.data.assessments || [];
  const todo = all.filter(a => a.state === "open" || a.state === "upcoming");
  const done = all.filter(a => a.state === "submitted" || a.state === "checked" || a.state === "closed");
  const rows = tab === "todo" ? todo : tab === "done" ? done : all;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-[#E2E6EF] bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {([["todo", `To do · ${todo.length}`], ["done", `Done · ${done.length}`], ["all", "All"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={cn("h-8 rounded-lg px-3 text-[13px] font-semibold", tab === k ? "bg-[#1E2A78] text-white" : "text-[#5B677E] hover:text-[#0B1020]")}>{l}</button>))}
        </div>
        <span className="text-[12.5px] text-[#5B677E]">Set by your teachers for {list.data.student?.grade} {list.data.student?.section}</span>
      </div>
      {rows.length === 0 ? <EmptyState title={tab === "todo" ? "Nothing to do right now" : "Nothing here yet"} description="When a teacher sets an online assessment or an answer-sheet task for your class, it appears here." icon={ClipboardCheck} /> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(a => { const [lab, tone] = STATE[a.state] || STATE.closed; return (
            <button key={a.id} onClick={() => setOpen(a.id)} className={cn(card, "group flex flex-col p-4 text-left transition-shadow hover:shadow-[0_14px_30px_-16px_rgba(14,26,63,0.35)]")}>
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F1F4FB] text-[#1B2B6E]">{a.mode === "upload" ? <Upload className="h-[18px] w-[18px]" /> : <ClipboardCheck className="h-[18px] w-[18px]" />}</span>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", tone)}>{lab}</span>
              </div>
              <div className="mt-2 line-clamp-2 text-[14.5px] font-bold leading-snug text-[#0B1020]">{a.title}</div>
              <div className="mt-0.5 text-[12.5px] text-[#5B677E]">{a.subject}{a.teacher ? ` · ${a.teacher}` : ""}</div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-[#3D4A6B]">
                <span className="inline-flex items-center gap-1">{a.mode === "upload" ? <><Upload className="h-3.5 w-3.5" />Upload answer sheet</> : a.mode === "both" ? <><ClipboardCheck className="h-3.5 w-3.5" />Online + upload</> : <><ClipboardCheck className="h-3.5 w-3.5" />{a.questions || a.total_questions} questions online</>}</span>
                {a.mode !== "upload" && <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5" />{a.duration_min} min</span>}
                <span>{a.max_score} marks</span>
              </div>
              {a.live_title && <div className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700"><Radio className="h-3 w-3" />Shared in live class: {a.live_title}</div>}
              <div className="mt-auto flex items-center justify-between border-t border-[#F0F2F7] pt-2.5 text-[12px]">
                <span className="text-[#5B677E]">{a.state === "upcoming" ? `Opens ${when(a.window_start)}` : a.state === "open" ? `Closes ${when(a.window_end)}` : a.result?.submitted_at ? `Submitted ${when(a.result.submitted_at)}` : `Closed ${when(a.window_end)}`}</span>
                {a.result?.score != null ? <span className="font-bold text-[#1E2A78]">{a.result.score}/{a.max_score}</span> : <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-[#1E2A78]" />}
              </div>
            </button>); })}
        </div>)}
      {open && <AssessmentDialog id={open} qs={qs} canSubmit={canSubmit} onClose={() => setOpen(null)} onChanged={() => list.reload()} />}
    </div>
  );
}

function Overlay({ title, sub, onClose, children, footer }: { title: React.ReactNode; sub?: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  React.useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#0B1020]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-[#EEF1F7] px-5 py-4">
          <div className="min-w-0"><h2 className="text-[17px] font-bold tracking-[-0.01em] text-[#0B1020]">{title}</h2>{sub && <div className="mt-0.5 text-[12.5px] text-[#5B677E]">{sub}</div>}</div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>
        <div className="lx-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#EEF1F7] bg-[#FAFBFD] px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

function AssessmentDialog({ id, qs, canSubmit, onClose, onChanged }: { id: number; qs: string; canSubmit: boolean; onClose: () => void; onChanged: () => void }) {
  const d = useApi<any>(`/api/lms/assess/${id}${qs}`, [id, qs]);
  const [taking, setTaking] = React.useState(false);
  const [answers, setAnswers] = React.useState<Record<number, number>>({});
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [done, setDone] = React.useState<any>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [note, setNote] = React.useState("");
  const [left, setLeft] = React.useState<number | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const a = d.data?.assessment; const qsList: any[] = d.data?.questions || []; const res = d.data?.result; const can = d.data?.can || {};
  const submitRef = React.useRef<() => void>(() => { });
  const submit = async () => {
    setBusy(true); setErr("");
    try { const r = await api<any>(`/api/lms/assess/${id}/attempt`, { method: "POST", body: JSON.stringify({ answers }) }); setDone(r); setTaking(false); setLeft(null); d.reload(); onChanged(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  submitRef.current = submit;
  React.useEffect(() => {
    if (!taking || left == null) return;
    if (left <= 0) { submitRef.current(); return; }
    const t = setTimeout(() => setLeft(x => (x == null ? x : x - 1)), 1000); return () => clearTimeout(t);
  }, [taking, left]);
  const upload = async () => {
    if (!file) { setErr("Choose a photo or PDF of your answer sheet first."); return; }
    if (file.size > 8 * 1024 * 1024) { setErr(`${file.name} is over 8 MB — take a smaller photo or compress the PDF.`); return; }
    setBusy(true); setErr("");
    try { await api(`/api/lms/assess/${id}/upload`, { method: "POST", body: JSON.stringify({ name: file.name, data: await toB64(file), note }) }); setFile(null); setNote(""); d.reload(); onChanged(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const openSheet = async () => {
    const token = localStorage.getItem("learnx_token");
    const r = await fetch(apiUrl(`/api/lms/assess/${id}/file/${d.data.student.id}`), { headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (!r.ok) { setErr("Could not open the file."); return; }
    const u = URL.createObjectURL(await r.blob()); window.open(u, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(u), 60000);
  };
  const answered = Object.keys(answers).length;
  const mm = left != null ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "";
  return (
    <Overlay onClose={() => { if (taking && !window.confirm("Leave without submitting? Your answers will be lost.")) return; onClose(); }}
      title={a ? a.title : "Loading…"} sub={a ? `${a.subject} · ${a.section_label || a.grade}${a.teacher ? ` · set by ${a.teacher}` : ""}` : undefined}
      footer={!a ? undefined : taking ? <>
        <span className="mr-auto text-[12.5px] font-semibold text-[#3D4A6B]">{answered} of {qsList.length} answered</span>
        <Button variant="primary" icon={Send} disabled={busy} onClick={() => { if (answered < qsList.length && !window.confirm(`You have ${qsList.length - answered} unanswered question(s). Submit anyway?`)) return; submit(); }}>{busy ? "Submitting…" : "Submit answers"}</Button>
      </> : <Button variant="outline" onClick={onClose}>Close</Button>}>
      {!a ? <div className="h-64 animate-pulse rounded-xl bg-[#EEF1F7]" /> : (
        <div className="space-y-4">
          {err && <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{err}</div>}
          {taking ? (
            <>
              <div className="sticky top-0 z-10 -mx-1 flex items-center justify-between rounded-xl bg-[#0E1A3F] px-4 py-2.5 text-white">
                <span className="text-[13px] font-semibold">Answer every question, then submit — one attempt.</span>
                {left != null && <span className={cn("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[14px] font-bold tabular-nums", left < 60 ? "bg-red-500" : "bg-white/15")}><Timer className="h-4 w-4" />{mm}</span>}
              </div>
              <ol className="space-y-3">
                {qsList.map((x, i) => (
                  <li key={x.id} className="rounded-2xl border border-[#E4E8F1] p-4">
                    <div className="flex gap-2 text-[14px] font-semibold leading-snug text-[#0B1020]"><span className="text-[#1E2A78]">{i + 1}.</span><span>{x.prompt}</span><span className="ml-auto whitespace-nowrap text-[11.5px] font-semibold text-[#8090AE]">{x.marks} mark{x.marks === 1 ? "" : "s"}</span></div>
                    <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                      {x.options.map((o: string, oi: number) => (
                        <label key={oi} className={cn("flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[13.5px] transition-colors", answers[x.id] === oi ? "border-[#1E2A78] bg-[#EEF2FF] font-semibold text-[#0B1020]" : "border-[#E2E6EF] hover:bg-[#F7F9FD]")}>
                          <input type="radio" name={`q${x.id}`} className="mt-0.5 accent-[#1E2A78]" checked={answers[x.id] === oi} onChange={() => setAnswers(s => ({ ...s, [x.id]: oi }))} />
                          <span><b className="mr-1 text-[#5B677E]">{String.fromCharCode(65 + oi)}.</b>{o}</span>
                        </label>))}
                    </div>
                  </li>))}
              </ol>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[["Type", a.mode === "upload" ? "Answer-sheet upload" : a.mode === "both" ? "Online + upload" : "Online questions"], ["Marks", a.max_score], ["Time", a.mode === "upload" ? "—" : `${a.duration_min} min`], ["Closes", when(a.window_end)]].map(([l, v]) => (
                  <div key={l as string} className="rounded-xl bg-[#F7F9FD] px-3 py-2"><div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#6B7790]">{l}</div><div className="mt-0.5 text-[13.5px] font-bold text-[#0B1020]">{v}</div></div>))}
              </div>
              {a.live_title && <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-1 text-[12px] font-bold text-violet-700"><Radio className="h-3.5 w-3.5" />Shared in the live class “{a.live_title}”</div>}
              {a.instructions && <div className="whitespace-pre-wrap rounded-2xl border border-[#E4E8F1] bg-[#FCFCFE] p-4 text-[13.5px] leading-relaxed text-[#1E293B]">{a.instructions}</div>}

              {(done || res) && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white"><Trophy className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-emerald-800">{(res?.status || "") === "Submitted" ? "Submitted — your teacher will check it" : "Your result"}</div>
                      <div className="text-[22px] font-bold leading-tight text-[#0B1020]">{(done?.score ?? res?.score ?? res?.online_score) != null ? `${done?.score ?? res?.score ?? res?.online_score} / ${a.max_score}` : "Awaiting marks"}</div>
                      {done && <div className="text-[12.5px] text-[#3D4A6B]">{done.correct} of {done.total} correct</div>}
                    </div>
                    {res?.submitted_at && <span className="text-[12px] text-[#5B677E]">Submitted {when(res.submitted_at)}</span>}
                  </div>
                  {res?.feedback && <div className="mt-2 rounded-xl bg-white px-3 py-2 text-[13px] text-[#1E293B]"><b>Teacher's feedback:</b> {res.feedback}</div>}
                  {res?.file_name && <button onClick={openSheet} className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#2B47B8] hover:underline"><FileText className="h-4 w-4" />{res.file_name}{res.file_size ? ` · ${kb(res.file_size)}` : ""}</button>}
                </div>)}

              {res && qsList.length > 0 && qsList[0].answer_index !== undefined && (
                <div>
                  <div className="mb-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[#6B7790]">Review your answers</div>
                  <ol className="space-y-2">
                    {qsList.map((x, i) => { const ok = x.your_answer === x.answer_index; return (
                      <li key={x.id} className={cn("rounded-xl border p-3", ok ? "border-emerald-200 bg-emerald-50/40" : "border-red-200 bg-red-50/40")}>
                        <div className="text-[13.5px] font-semibold text-[#0B1020]">{i + 1}. {x.prompt}</div>
                        <div className="mt-1 text-[12.5px]"><span className={ok ? "text-emerald-700" : "text-red-700"}>{ok ? "✓ " : "✗ "}Your answer: {x.your_answer != null ? x.options[x.your_answer] : "not answered"}</span>
                          {!ok && <span className="ml-2 text-emerald-700">Correct: {x.options[x.answer_index]}</span>}</div>
                        {x.explanation && <div className="mt-0.5 text-[12px] text-[#5B677E]">{x.explanation}</div>}
                      </li>); })}
                  </ol>
                </div>)}

              {a.state === "upcoming" && <div className="rounded-xl border border-[#E4E8F1] bg-[#F7F9FD] px-3 py-2.5 text-[13px] text-[#3D4A6B]">This opens on <b>{when(a.window_start)}</b>.</div>}
              {a.state === "closed" && !res && <div className="rounded-xl border border-[#E4E8F1] bg-[#F7F9FD] px-3 py-2.5 text-[13px] text-[#3D4A6B]">This closed on {when(a.window_end)} without a submission.</div>}
              {!canSubmit && a.state === "open" && !res && <div className="rounded-xl border border-[#E4E8F1] bg-[#F7F9FD] px-3 py-2.5 text-[13px] text-[#3D4A6B]">Your child answers this from their own student account.</div>}

              {canSubmit && can.attempt && !done && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#C9D4F2] bg-[#F3F6FF] p-4">
                  <div className="min-w-0 flex-1 text-[13px] text-[#3D4A6B]"><b className="text-[#0B1020]">{qsList.length} questions · {a.duration_min} minutes.</b> The timer starts when you begin and the answers submit by themselves when it runs out. One attempt.</div>
                  <Button variant="primary" icon={PlayCircle} onClick={() => { setTaking(true); setLeft(a.duration_min * 60); setErr(""); }}>Start assessment</Button>
                </div>)}

              {canSubmit && can.upload && (
                <div className="rounded-2xl border border-[#E4E8F1] p-4">
                  <div className="text-[13.5px] font-bold text-[#0B1020]">{res?.file_name ? "Replace your answer sheet" : "Upload your answer sheet"}</div>
                  <div className="text-[12px] text-[#5B677E]">A clear photo of your notebook pages or a PDF · up to 8 MB</div>
                  <div onClick={() => fileRef.current?.click()} role="button" tabIndex={0} onKeyDown={e => e.key === "Enter" && fileRef.current?.click()}
                    className="mt-2.5 flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-[#D5DCEA] px-4 py-4 hover:border-[#9FB0DA] hover:bg-[#FAFBFE]">
                    <Upload className="h-5 w-5 text-[#1B2B6E]" /><span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[#0B1020]">{file ? `${file.name} · ${kb(file.size)}` : "Choose a photo or PDF"}</span>
                  </div>
                  <input ref={fileRef} type="file" accept="image/*,.pdf" capture="environment" className="hidden" onChange={e => { setFile(e.target.files?.[0] || null); e.target.value = ""; }} />
                  <div className="mt-2"><ScanButton onFiles={fl => setFile(fl[0] || null)} output="pdf" label="Scan several pages into one PDF" name="answer-sheet" title="Scan your answer sheet" /></div>
                  <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={1000} placeholder="A note for your teacher (optional)"
                    className="mt-2 w-full rounded-xl border border-[#D5DCEA] px-3 py-2 text-[13.5px] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]" />
                  <div className="mt-2 flex justify-end"><Button variant="primary" icon={Upload} disabled={busy || !file} onClick={upload}>{busy ? "Uploading…" : "Upload and submit"}</Button></div>
                </div>)}
            </>
          )}
        </div>
      )}
    </Overlay>
  );
}

/* ───────── resources (read-only) ───────── */
function Resources() {
  const { data, loading, error, reload } = useApi<any>("/api/academics/resources");
  return (
    <Panel title="Learning Resources" subtitle="Material your teachers have shared for your classes">
      <div className="px-1 pb-1">
        {loading && !data ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.resources || []} columns={[
            { key: "title", label: "Resource", render: (r: any) => r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="font-medium text-lx-primary hover:underline">{r.title}</a> : <span className="font-medium">{r.title}</span> },
            { key: "grade", label: "Grade" }, { key: "subject", label: "Subject" },
            { key: "type", label: "Type", render: (r: any) => <StatusChip status={r.type} /> },
            { key: "uploader", label: "Shared by" },
          ]} empty={<EmptyState title="No learning resources yet" description="Your teachers' notes, worksheets and links appear here." icon={BookOpen} />} />)}
      </div>
    </Panel>
  );
}
