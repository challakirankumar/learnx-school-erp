"use client";
import { DLOC } from "@/lib/school/locale";
// Academics — grades overview, grade sections, section detail (students, subjects,
// timetable, attendance, performance), academic calendar
import { useQuery } from "@tanstack/react-query";
import {
  GraduationCap, Users, BookOpen, ArrowRight, Clock, CalendarDays, User as UserIcon,
  CheckCheck, TrendingUp, ClipboardList, School, ListChecks, FileText, LineChart,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, Avatar, StatusPill, SectionTag } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/* ------------------------------ Overview: grades ------------------------------ */
export function AcademicsView() {
  const { drill, go, route } = useApp();
  const { data, isLoading } = useQuery({ queryKey: ["academics-overview"], queryFn: () => api<any>("/academics/overview") });
  const tab = (route.view || "classes").startsWith("coverage") ? "coverage"
    : (route.view || "").startsWith("transcript") ? "transcripts"
    : (route.view || "").startsWith("progress") ? "progress"
    : route.view === "calendar" ? "calendar" : "classes";

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-64" /><div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div></div>;
  const bands = [
    { label: "Primary Wing", levels: [1, 2, 3, 4, 5], color: "from-orange-500 to-amber-500" },
    { label: "Middle School", levels: [6, 7, 8], color: "from-emerald-500 to-teal-500" },
    { label: "Secondary School", levels: [9, 10], color: "from-blue-500 to-indigo-500" },
    { label: "Senior Secondary", levels: [11, 12], color: "from-violet-500 to-purple-500" },
  ];

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Academics"
        description="12 grades · 58 sections · CBSE curriculum. Classes, curriculum coverage, transcripts and student progress — all connected."
      />
      <div className="flex flex-wrap gap-2">
        {[
          ["classes", "Classes & sections", BookOpen, { module: "academics" }],
          ["coverage", "Curriculum coverage", ListChecks, { module: "academics", view: "coverage" }],
          ["transcripts", "Transcripts", FileText, { module: "academics", view: "transcripts" }],
          ["progress", "Student progress", LineChart, { module: "academics", view: "progress" }],
          ["calendar", "Calendar", CalendarDays, { module: "academics", view: "calendar" }],
        ].map(([key, label, Icon, r]: any) => (
          <button key={key} onClick={() => go(r)}
            className={cn("inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-semibold border transition-colors",
              tab === key ? "bg-indigo-800 text-white border-indigo-800" : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300")}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      {bands.map((band) => {
        const grades = (data?.grades || []).filter((g: any) => band.levels.includes(g.level));
        return (
          <div key={band.label}>
            <h3 className="text-[13px] font-bold text-slate-500 uppercase tracking-wide mb-3">{band.label}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
              {grades.map((g: any) => {
                const secs = (data?.sections || []).filter((s: any) => s.grade_id === g.id);
                return (
                  <button
                    key={g.id}
                    onClick={() => drill(
                      { module: "academics", view: "grade", gradeId: g.id },
                      { label: g.name, route: { module: "academics", view: "grade", gradeId: g.id } }
                    )}
                    className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 text-left hover:shadow-md hover:border-indigo-200 transition-all group"
                  >
                    <div className={cn("w-10 h-10 rounded-xl bg-gradient-to-br text-white flex items-center justify-center font-bold", band.color)}>
                      {g.level}
                    </div>
                    <p className="mt-3 font-bold text-slate-800 group-hover:text-indigo-700 transition-colors">{g.name}</p>
                    <p className="text-[12.5px] text-slate-500 mt-1">
                      {g.section_count} sections · {g.student_count} students
                    </p>
                    <div className="mt-3 flex gap-1.5 flex-wrap">
                      {secs.map((s: any) => (
                        <span key={s.id} className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600">
                          {s.name} · {s.student_count}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------ Grade view ------------------------------ */
export function GradeView({ gradeId }: { gradeId: number }) {
  const { drill } = useApp();
  const { data, isLoading } = useQuery({ queryKey: ["academics-overview"], queryFn: () => api<any>("/academics/overview") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const grade = (data?.grades || []).find((g: any) => g.id === gradeId);
  const sections = (data?.sections || []).filter((s: any) => s.grade_id === gradeId);

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title={grade?.name}
        description={`${sections.length} sections · ${grade?.student_count} students. Click a section to see the full class — students, subjects, timetable and analytics.`}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {sections.map((s: any) => (
          <button
            key={s.id}
            onClick={() => drill(
              { module: "academics", view: "section", sectionId: s.id },
              { label: `${grade.name}-${s.name}`, route: { module: "academics", view: "section", sectionId: s.id } }
            )}
            className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 text-left hover:shadow-md hover:border-indigo-200 transition-all group"
          >
            <div className="flex items-center justify-between">
              <SectionTag grade={grade.name} section={s.name} />
              {s.stream && <span className="text-[10.5px] font-semibold text-violet-600 bg-violet-50 rounded-md px-1.5 py-0.5">{s.stream}</span>}
            </div>
            <p className="mt-3 text-[13px] text-slate-600 flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-slate-400" /> {s.student_count} students · cap {s.capacity}</p>
            <p className="text-[12.5px] text-slate-500 mt-1 flex items-center gap-1.5 truncate"><UserIcon className="h-3.5 w-3.5 text-slate-400" /> {s.class_teacher || "—"}</p>
            <p className="text-[12px] text-slate-400 mt-1 flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" /> {s.subject_count} subjects · Room {s.room}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-indigo-600">
              Open class <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------ Section view ------------------------------ */
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

export function SectionView({ sectionId }: { sectionId: number }) {
  const { drill, go } = useApp();
  const { data, isLoading } = useQuery({
    queryKey: ["section", sectionId],
    queryFn: () => api<any>(`/academics/sections/${sectionId}`),
  });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-44 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>;
  if (!data) return null;
  const { section: sec, students, subjects, timetable, attendance, performance } = data;

  const tt: Record<string, Record<number, any>> = {};
  for (const slot of timetable) {
    tt[slot.day] = tt[slot.day] || {};
    tt[slot.day][slot.period] = slot;
  }

  const openStudent = (s: any) =>
    drill(
      { module: "students", view: "profile", studentId: s.id },
      { label: s.full_name, route: { module: "students", view: "profile", studentId: s.id } }
    );

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title={`${sec.grade} · Section ${sec.name}${sec.stream ? ` (${sec.stream})` : ""}`}
        description={`Class teacher: ${sec.class_teacher || "—"} · Room ${sec.room} · ${students.length} students enrolled · ${subjects.length} subjects`}
        actions={
          <button
            onClick={() => go({ module: "attendance", view: "mark", extra: { sectionId } })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13.5px] font-semibold hover:bg-indigo-900 transition-colors"
          >
            <ClipboardList className="h-4 w-4" /> Mark attendance
          </button>
        }
      />

      {/* stat strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { icon: Users, label: "Students", value: String(students.length), color: "text-indigo-600 bg-indigo-50" },
          { icon: CheckCheck, label: "Attendance (30d)", value: attendance.pct != null ? `${attendance.pct}%` : "—", color: "text-emerald-600 bg-emerald-50" },
          { icon: TrendingUp, label: "Mid-term class avg", value: performance.length ? `${Math.round(performance.reduce((a: number, p: any) => a + p.avg_pct, 0) / performance.length)}%` : "—", color: "text-violet-600 bg-violet-50" },
          { icon: BookOpen, label: "Subjects", value: String(subjects.length), color: "text-orange-600 bg-orange-50" },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex items-center gap-3">
            <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", s.color)}><s.icon className="h-5 w-5" /></div>
            <div>
              <p className="text-[12px] text-slate-500 font-medium">{s.label}</p>
              <p className="text-xl font-bold text-slate-900">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Timetable */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
            <Clock className="h-4 w-4 text-indigo-500" />
            <h3 className="text-[14px] font-semibold text-slate-800">Weekly timetable</h3>
          </div>
          <div className="overflow-x-auto learnx-scroll">
            <table className="w-full text-[11.5px]">
              <thead>
                <tr className="bg-slate-50/80 text-slate-500">
                  <th className="px-2 py-2 text-left font-semibold">Day</th>
                  {Array.from({ length: 8 }).map((_, i) => (
                    <th key={i} className="px-2 py-2 text-center font-semibold">{i + 1}<span className="block text-[9px] text-slate-400 font-normal">{timetable.find((t: any) => t.period === i + 1)?.start_time || ""}</span></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DAYS.map((day) => (
                  <tr key={day} className="border-t border-slate-50">
                    <td className="px-2 py-2 font-semibold text-slate-600 whitespace-nowrap">{day.slice(0, 3)}</td>
                    {Array.from({ length: 8 }).map((_, i) => {
                      const slot = tt[day]?.[i + 1];
                      return (
                        <td key={i} className="px-1.5 py-1.5">
                          {slot ? (
                            <div className="rounded-lg bg-indigo-50/70 border border-indigo-100 px-1.5 py-1.5 text-center">
                              <p className="font-semibold text-indigo-800 leading-tight truncate max-w-[64px]">{slot.subject}</p>
                              <p className="text-[9px] text-indigo-400 truncate max-w-[64px]">{slot.teacher?.split(" ")[0] || ""}</p>
                            </div>
                          ) : (
                            <div className="rounded-lg bg-slate-50 border border-slate-100 px-1.5 py-1.5 text-center text-slate-300">—</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-2.5 text-[11px] text-slate-400 border-t border-slate-100">Lunch break 11:20 AM – 12:10 PM between periods 4 and 5.</p>
        </div>

        {/* Subjects + performance */}
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-orange-500" />
              <h3 className="text-[14px] font-semibold text-slate-800">Subjects & teachers</h3>
            </div>
            {subjects.map((s: any) => {
              const perf = performance.find((p: any) => p.subject === s.name);
              return (
                <div key={s.id} className="px-5 py-3 border-b border-slate-50 last:border-0 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center text-[11px] font-bold shrink-0">{s.code.slice(0, 3)}</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13.5px] font-semibold text-slate-800">{s.name} <span className="font-normal text-slate-400">· {s.teacher}</span></p>
                    <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden max-w-[220px]">
                      <div className={cn("h-full rounded-full", (perf?.avg_pct ?? 0) >= 70 ? "bg-emerald-500" : (perf?.avg_pct ?? 0) >= 50 ? "bg-amber-400" : "bg-red-400")} style={{ width: `${perf?.avg_pct || 0}%` }} />
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[13px] font-bold text-slate-700 tabular-nums">{perf?.avg_pct ?? "—"}{perf ? "%" : ""}</p>
                    <p className="text-[10px] text-slate-400">mid-term avg</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Students table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><Users className="h-4 w-4 text-indigo-500" /> Students of {sec.grade}-{sec.name}</h3>
          <span className="text-[12px] text-slate-400">click a row for the full profile</span>
        </div>
        <div className="overflow-x-auto learnx-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
                {["Roll", "Student", "Admission No", "House", "Attendance (30d)", "Mid-term %", ""].map((h) => (
                  <th key={h} className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {students.map((s: any) => (
                <tr key={s.id} onClick={() => openStudent(s)} className="border-b border-slate-50 hover:bg-indigo-50/40 cursor-pointer transition-colors">
                  <td className="px-4 py-2.5 text-slate-400 tabular-nums">{s.roll_no}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={s.full_name} color={s.photo_color} size={28} />
                      <span className="font-semibold text-slate-800">{s.full_name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 font-mono text-[12px]">{s.admission_no}</td>
                  <td className="px-4 py-2.5 text-[12px] text-slate-500">{s.house}</td>
                  <td className="px-4 py-2.5">
                    <span className={cn("text-[12.5px] font-semibold tabular-nums", s.attendance_pct >= 90 ? "text-emerald-600" : s.attendance_pct >= 85 ? "text-amber-600" : "text-red-600")}>
                      {s.attendance_pct}%
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={cn("text-[12.5px] font-semibold tabular-nums", s.midterm_pct >= 70 ? "text-emerald-600" : s.midterm_pct >= 50 ? "text-amber-600" : "text-red-600")}>
                      {s.midterm_pct || 0}%
                    </span>
                  </td>
                  <td className="px-4 py-2.5"><ArrowRight className="h-4 w-4 text-slate-300" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Academic calendar ------------------------------ */
export function AcademicCalendar() {
  const { data: exams } = useQuery({ queryKey: ["exams"], queryFn: () => api<any>("/academics/exams") });
  const events = [
    { date: "2026-10-16", title: "Term 1 exam analysis — staff meeting", tag: "Meeting" },
    { date: "2026-10-17", title: "UT-2 mark entry deadline", tag: "Deadline" },
    { date: "2026-10-22", title: "Science fair registration closes", tag: "Event" },
    { date: "2026-10-24", title: "Parent-Teacher Meeting (9 AM – 1 PM)", tag: "PTM" },
    { date: "2026-10-28", title: "Annual Day auditions — Round 2", tag: "Event" },
    { date: "2026-11-15", title: "Term 2 fee payment last date", tag: "Finance" },
    { date: "2026-11-20", title: "Inter-house cricket finals", tag: "Sports" },
    { date: "2026-12-01", title: "Final Exam begins (Dec 1-12)", tag: "Exam" },
  ];
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title="Academic calendar" description="Exam schedule and key events for AY 2026-27." />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2"><CalendarDays className="h-4 w-4 text-indigo-500" /><h3 className="text-[14px] font-semibold text-slate-800">Exam schedule</h3></div>
          {(exams?.exams || []).map((e: any) => (
            <div key={e.id} className="px-5 py-3.5 border-b border-slate-50 last:border-0 flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex flex-col items-center justify-center shrink-0">
                <span className="text-[15px] font-bold leading-none">{e.start_date.slice(8, 10)}</span>
                <span className="text-[9px] font-semibold uppercase">{new Date(e.start_date).toLocaleDateString(DLOC(), { month: "short" })}</span>
              </div>
              <div className="flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800">{e.name} <span className="font-normal text-slate-400">· {e.term}</span></p>
                <p className="text-[12px] text-slate-500">{fmtDate(e.start_date)} → {fmtDate(e.end_date)}{e.avg_pct ? ` · school avg ${e.avg_pct}%` : ""}</p>
              </div>
              <StatusPill status={e.status} />
            </div>
          ))}
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2"><School className="h-4 w-4 text-orange-500" /><h3 className="text-[14px] font-semibold text-slate-800">School events</h3></div>
          {events.map((e) => (
            <div key={e.title} className="px-5 py-3.5 border-b border-slate-50 last:border-0 flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-orange-50 text-orange-700 flex flex-col items-center justify-center shrink-0">
                <span className="text-[15px] font-bold leading-none">{e.date.slice(8, 10)}</span>
                <span className="text-[9px] font-semibold uppercase">{new Date(e.date).toLocaleDateString(DLOC(), { month: "short" })}</span>
              </div>
              <div className="flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800">{e.title}</p>
                <p className="text-[12px] text-slate-500">{fmtDate(e.date)}</p>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 rounded-md px-2 py-0.5">{e.tag}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
