"use client";
// Staff — 150 teachers with departments, classes taught, leave history
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, ChevronLeft, ChevronRight, Mail, Phone, BookOpen, Users, ArrowRight } from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, Avatar, StatusPill } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function StaffView() {
  const { drill } = useApp();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [dept, setDept] = useState("all");
  const [desig, setDesig] = useState("all");
  const limit = 20;

  const { data: facets } = useQuery({ queryKey: ["staff-facets"], queryFn: () => api<any>("/staff/facets") });
  const { data, isLoading } = useQuery({
    queryKey: ["staff", page, search, dept, desig],
    queryFn: () => api<any>(`/staff?page=${page}&limit=${limit}` +
      `&department=${dept === "all" ? "" : encodeURIComponent(dept)}&designation=${desig === "all" ? "" : encodeURIComponent(desig)}` +
      (search ? `&q=${encodeURIComponent(search)}` : "")),
    placeholderData: (p) => p,
  });

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Staff"
        description={`${data?.total || "…"} teachers and administrators across ${facets?.departments?.length || 11} departments. Click a teacher to see their classes, timetable and leave history.`}
      />

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <form className="relative flex-1 min-w-[220px]" onSubmit={(e) => { e.preventDefault(); setPage(1); }}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input className="pl-9 rounded-xl bg-slate-50 border-0 h-10" placeholder="Search by name, email, specialty or employee no..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <Select value={dept} onValueChange={(v) => { setDept(v); setPage(1); }}>
          <SelectTrigger className="w-[180px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All departments</SelectItem>
            {(facets?.departments || []).map((d: any) => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={desig} onValueChange={(v) => { setDesig(v); setPage(1); }}>
          <SelectTrigger className="w-[160px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All designations</SelectItem>
            {(facets?.designations || []).map((d: any) => <SelectItem key={d.designation} value={d.designation}>{d.designation}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {isLoading && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
        {data?.rows?.map((t: any) => (
          <button
            key={t.id}
            onClick={() => drill(
              { module: "staff", view: "profile", teacherId: t.id },
              { label: t.full_name, route: { module: "staff", view: "profile", teacherId: t.id } }
            )}
            className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 text-left hover:shadow-md hover:border-indigo-200 transition-all group"
          >
            <div className="flex items-start gap-3.5">
              <Avatar name={t.full_name} color={t.gender === "F" ? "#ec4899" : "#6366f1"} size={46} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold text-slate-800 group-hover:text-indigo-700 transition-colors truncate">{t.full_name}</p>
                <p className="text-[12.5px] text-slate-500">{t.designation} · {t.department}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100">{t.specialty}</span>
                  {t.class_teacher_of > 0 && (
                    <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-100">Class teacher ×{t.class_teacher_of}</span>
                  )}
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all" />
            </div>
            <div className="mt-3.5 flex items-center gap-4 text-[11.5px] text-slate-400">
              <span className="flex items-center gap-1 truncate"><Mail className="h-3 w-3" /> {t.email}</span>
              <span className="flex items-center gap-1 shrink-0"><BookOpen className="h-3 w-3" /> {t.classes_count} classes</span>
            </div>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between bg-white rounded-2xl border border-slate-100 shadow-sm px-4 py-3">
        <p className="text-[12.5px] text-slate-500">Showing {data ? (page - 1) * limit + 1 : 0}–{data ? Math.min(page * limit, data.total) : 0} of {data?.total || "…"}</p>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /> Prev</Button>
          <span className="text-[12.5px] text-slate-600 px-2 tabular-nums">Page {page} / {data?.pages || 1}</span>
          <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={!!data && page >= data.pages} onClick={() => setPage(page + 1)}>Next <ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Teacher profile ------------------------------ */
export function StaffProfile({ teacherId }: { teacherId: number }) {
  const { drill } = useApp();
  const { data, isLoading } = useQuery({
    queryKey: ["teacher", teacherId],
    queryFn: () => api<any>(`/staff/${teacherId}`),
  });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-64" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></div>;
  if (!data) return null;
  const { teacher: t, classes, classTeacherOf, sessionsSubmitted, leaves, timetable, stats } = data;

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar name={t.full_name} color={t.gender === "F" ? "#ec4899" : "#6366f1"} size={72} />
          <div className="flex-1 min-w-[260px]">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900">{t.full_name}</h1>
              <StatusPill status={t.status} />
            </div>
            <p className="text-sm text-slate-500 mt-1">{t.designation} · {t.department} · {t.employee_no}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 text-[13px] font-semibold">
                <BookOpen className="h-4 w-4" /> Teaches {classes.length} class-subjects
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-[13px] font-medium">
                <Phone className="h-4 w-4 text-slate-400" /> {t.phone}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-[13px] font-medium">
                <Mail className="h-4 w-4 text-slate-400" /> {t.email}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 text-center">
              <p className="text-xl font-bold text-emerald-700">{sessionsSubmitted}</p>
              <p className="text-[10.5px] text-emerald-600 font-medium mt-0.5">registers submitted</p>
            </div>
            <div className="rounded-xl bg-violet-50 border border-violet-100 px-4 py-3 text-center">
              <p className="text-xl font-bold text-violet-700">{stats.marksEntered}</p>
              <p className="text-[10.5px] text-violet-600 font-medium mt-0.5">marks entered</p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5">
          {[
            ["Qualification", t.qualification],
            ["Experience", `${t.experience_years} years`],
            ["Joined", fmtDate(t.joining_date)],
            ["Specialty", t.specialty],
          ].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-slate-50 px-3.5 py-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">{l}</p>
              <p className="text-[13px] text-slate-700 mt-1 font-medium">{v}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Classes taught */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-500" />
            <h3 className="text-[14px] font-semibold text-slate-800">Teaching assignments</h3>
          </div>
          {classTeacherOf.length > 0 && (
            <div className="px-5 py-3 bg-amber-50/60 border-b border-amber-100 text-[12.5px] text-amber-800">
              <b>Class teacher</b> of {classTeacherOf.map((c: any) => `${c.grade}-${c.section}`).join(", ")}
            </div>
          )}
          {classes.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-400">No subject assignments.</p>}
          {classes.map((c: any) => (
            <button
              key={c.id}
              className="w-full px-5 py-3 border-b border-slate-50 last:border-0 hover:bg-indigo-50/40 text-left transition-colors flex items-center gap-3"
              onClick={() => drill(
                { module: "academics", view: "section", sectionId: c.section_id ?? c.id },
                { label: `${c.grade}-${c.section}`, route: { module: "academics", view: "section", sectionId: c.section_id ?? c.id } }
              )}
            >
              <span className="w-14 text-center text-[11px] font-bold text-indigo-700 bg-indigo-50 rounded-lg py-1.5">{c.grade.replace("Grade ", "G")}-{c.section}</span>
              <div className="flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800">{c.subject}</p>
                <p className="text-[11.5px] text-slate-400">{c.students} students</p>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-300" />
            </button>
          ))}
        </div>

        {/* Leave history */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
            <Users className="h-4 w-4 text-amber-500" />
            <h3 className="text-[14px] font-semibold text-slate-800">Leave history</h3>
          </div>
          {leaves.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-400">No leave requests.</p>}
          {leaves.map((l: any) => (
            <div key={l.id} className="px-5 py-3 border-b border-slate-50 last:border-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13.5px] font-semibold text-slate-800">{l.leave_type}</p>
                <StatusPill status={l.status} />
              </div>
              <p className="text-[12px] text-slate-500 mt-0.5">{fmtDate(l.from_date)} → {fmtDate(l.to_date)} · {l.reason}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Timetable */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
          <Users className="h-4 w-4 text-indigo-500" />
          <h3 className="text-[14px] font-semibold text-slate-800">Weekly teaching schedule</h3>
        </div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((day) => (
            <div key={day} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-2">{day}</p>
              {timetable.filter((s: any) => s.day === day).length === 0 && <p className="text-[11.5px] text-slate-400">Free</p>}
              {timetable.filter((s: any) => s.day === day).map((s: any, i: number) => (
                <div key={i} className="mb-1.5 rounded-lg bg-white border border-slate-200 px-2 py-1.5">
                  <p className="text-[11px] font-semibold text-slate-700">P{s.period} · {s.start_time}</p>
                  <p className="text-[10.5px] text-slate-500">{s.subject}</p>
                  <p className="text-[10px] text-indigo-500 font-medium">{s.grade}-{s.section}</p>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
