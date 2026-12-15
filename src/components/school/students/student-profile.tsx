"use client";
// Student profile — class assignment, attendance, marks by exam, fees, bus, subjects
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ExitFlow } from "@/components/school/academics/progress-views";
import { GraduationCap, MapPin, Phone, Mail, Droplets, CalendarDays, User, Bus, CheckCheck, BookOpen, Printer, ArrowRight, Home as HomeIcon, FileText, LineChart, LogOut, Fingerprint, Globe2 } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { api, inr, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, Avatar, StatusPill, GradeBadge, SectionTag } from "@/components/school/shared";
import { Sparkline } from "@/components/school/sparkline";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function StudentProfile({ studentId }: { studentId: number }) {
  const { drill, go } = useApp();
  const { data, isLoading } = useQuery({
    queryKey: ["student", studentId],
    queryFn: () => api<any>(`/students/${studentId}`),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-40 rounded-2xl" />
        <div className="grid grid-cols-3 gap-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      </div>
    );
  }
  if (!data) return null;
  const st = data.student;

  const openSection = () =>
    drill(
      { module: "academics", view: "section", sectionId: st.section_id },
      { label: `${st.grade}-${st.section}`, route: { module: "academics", view: "section", sectionId: st.section_id } }
    );

  const openReportCard = () =>
    drill(
      { module: "reports", view: "report-card", studentId: st.id, extra: { exam: "Mid Term Exam" } },
      { label: `Report Card`, route: { module: "reports", view: "report-card", studentId: st.id } }
    );

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      {/* Header card */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar name={st.full_name} color={st.photo_color} size={72} />
          <div className="flex-1 min-w-[260px]">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900">{st.full_name}</h1>
              <StatusPill status={st.status} />
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {st.admission_no} · Roll #{st.roll_no} · {st.gender === "M" ? "Male" : "Female"} · DOB {fmtDate(st.dob)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={openSection} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 text-[13px] font-semibold hover:bg-indigo-100 transition-colors">
                <GraduationCap className="h-4 w-4" />
                Enrolled in {st.grade} · Section {st.section}
                {st.stream ? ` (${st.stream})` : ""} — Room {st.room}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-[13px] font-medium">
                <User className="h-4 w-4 text-slate-400" /> Class teacher: {st.class_teacher || "—"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-100 text-amber-700 text-[13px] font-medium">
                🏠 House: {st.house}
              </span>
              {st.transport ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-100 text-rose-700 text-[13px] font-medium">
                  <Bus className="h-4 w-4" /> {data.busRoute?.name || "School transport"}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Button variant="outline" className="rounded-xl gap-1.5" onClick={openReportCard}>
              <Printer className="h-4 w-4" /> Report card
            </Button>
            <Button className="rounded-xl gap-1.5 bg-indigo-800 hover:bg-indigo-900" onClick={() =>
              drill(
                { module: "academics", view: "transcript-wizard", extra: { studentId: st.id } },
                { label: "New Transcript", route: { module: "academics", view: "transcript-wizard", extra: { studentId: st.id } } }
              )}>
              <FileText className="h-4 w-4" /> Generate transcript
            </Button>
          </div>
        </div>

        {/* Academic journey / documents row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5">
          <button onClick={() =>
            drill(
              { module: "academics", view: "progress-journey", studentId: st.id, extra: { fromLevel: Math.max(1, (st.level || 10) - 5), toLevel: st.level || 10 } },
              { label: "Academic Journey", route: { module: "academics", view: "progress-journey", studentId: st.id, extra: { fromLevel: Math.max(1, (st.level || 10) - 5), toLevel: st.level || 10 } } }
            )}
            className="rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-left hover:border-indigo-300 transition-colors">
            <p className="text-[13px] font-bold text-indigo-800 flex items-center gap-1.5"><LineChart className="h-4 w-4" /> Academic journey</p>
            <p className="text-[11.5px] text-slate-500 mt-0.5">Longitudinal progress analysis across grades — improved, needing support, engagement.</p>
          </button>
          <div className="rounded-xl border border-slate-100 bg-white px-4 py-3">
            <p className="text-[12px] font-bold text-slate-600 flex items-center gap-1.5"><Fingerprint className="h-4 w-4 text-slate-400" /> Identity records</p>
            <p className="text-[11.5px] text-slate-500 mt-1">
              Civil ID <b className="text-slate-700">{st.civil_id || "—"}</b> · Seat no. <b className="text-slate-700">{st.seat_no || "—"}</b>
            </p>
            <p className="text-[11.5px] text-slate-400 flex items-center gap-1 mt-0.5"><Globe2 className="h-3 w-3" /> {st.nationality || "—"} · born {st.place_of_birth || "—"}</p>
          </div>
          <ExitEntry st={st} />
        </div>

        {/* quick facts row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5">
          {[
            { icon: MapPin, label: "Address", value: `${st.address}, ${st.city}` },
            { icon: Phone, label: "Guardian", value: `${st.guardian_name} (${st.guardian_relation}) · ${st.guardian_phone}` },
            { icon: Mail, label: "Guardian email", value: st.guardian_email || "—" },
            { icon: CalendarDays, label: "Admitted", value: fmtDate(st.admission_date) },
          ].map((f) => (
            <div key={f.label} className="rounded-xl bg-slate-50 px-3.5 py-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide flex items-center gap-1"><f.icon className="h-3 w-3" /> {f.label}</p>
              <p className="text-[13px] text-slate-700 mt-1 font-medium truncate">{f.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><CheckCheck className="h-4.5 w-4.5 h-[18px] w-[18px]" /></div>
            <div>
              <p className="text-[12px] text-slate-500 font-medium">Attendance (30 days)</p>
              <p className="text-2xl font-bold text-slate-900">{data.attendance.pct ?? "—"}{data.attendance.pct != null ? "%" : ""}</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
            {[["P", data.attendance.present, "text-emerald-600 bg-emerald-50"], ["A", data.attendance.absent, "text-red-600 bg-red-50"], ["L", data.attendance.late, "text-amber-600 bg-amber-50"], ["E", data.attendance.excused, "text-blue-600 bg-blue-50"]].map(([k, v, cls]) => (
              <div key={String(k)} className={cn("rounded-lg py-1.5", String(cls))}>
                <p className="text-[10px] font-bold">{k}</p>
                <p className="text-[13px] font-bold tabular-nums">{String(v ?? 0)}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><BookOpen className="h-[18px] w-[18px]" /></div>
            <div>
              <p className="text-[12px] text-slate-500 font-medium">Mid-term average</p>
              <p className="text-2xl font-bold text-slate-900">
                {data.recentMarks.length ? Math.round(data.recentMarks.reduce((a: number, m: any) => a + (m.marks_obtained / m.max_marks) * 100, 0) / data.recentMarks.length) : "—"}%
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {data.recentMarks.map((m: any) => (
              <span key={m.subject} className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-50 rounded-lg px-2 py-1">
                {m.subject.slice(0, 10)} <GradeBadge grade={m.grade} />
              </span>
            ))}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center"><IndianRupee className="h-[18px] w-[18px]" /></div>
            <div>
              <p className="text-[12px] text-slate-500 font-medium">Fee status (AY 2026-27)</p>
              <p className="text-2xl font-bold text-slate-900">{inr(data.feeSummary?.due)}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">due of {inr(data.feeSummary?.billed)} billed</p>
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            {data.invoices.map((i: any) => (
              <div key={i.id} className="flex items-center justify-between text-[12px]">
                <span className="text-slate-600">{i.term} · {inr(i.amount)}</span>
                <StatusPill status={i.status} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Marks by exam + subjects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-[14px] font-semibold text-slate-800">Exam performance</h3>
          </div>
          {data.marksByExam.map((e: any) => (
            <div key={e.exam_id} className="px-5 py-3.5 border-b border-slate-50 last:border-0 flex items-center gap-4">
              <div className="flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800">{e.exam} <span className="font-normal text-slate-400">· {e.term}</span></p>
                <div className="mt-1.5 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className={cn("h-full rounded-full", e.avg_pct >= 70 ? "bg-emerald-500" : e.avg_pct >= 50 ? "bg-amber-400" : "bg-red-400")} style={{ width: `${e.avg_pct || 0}%` }} />
                </div>
              </div>
              <div className="text-right">
                <p className="text-[15px] font-bold text-slate-900 tabular-nums">{e.avg_pct ?? "—"}{e.avg_pct != null ? "%" : ""}</p>
                <p className="text-[11px] text-slate-400">{e.subjects ? `${e.subjects} subjects` : "awaited"}</p>
              </div>
              <button
                className="text-[12px] font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
                onClick={() => drill(
                  { module: "reports", view: "report-card", studentId: st.id },
                  { label: "Report Card", route: { module: "reports", view: "report-card", studentId: st.id } }
                )}
              >
                Card <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-[14px] font-semibold text-slate-800">Subjects & teachers — {st.grade} · {st.section}</h3>
          </div>
          {data.subjects.map((s: any) => (
            <div key={s.id} className="px-5 py-3 border-b border-slate-50 last:border-0 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center text-[11px] font-bold">{s.code.slice(0, 3)}</div>
              <div className="flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800">{s.name} <span className="font-normal text-slate-400">· max {s.max_marks}</span></p>
                <p className="text-[12px] text-slate-500">{s.teacher || "Unassigned"}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}


function ExitEntry({ st }: { st: any }) {
  const [open, setOpen] = useState(false);
  if (st.exit_status === "EXITED" || st.status === "ALUMNI") {
    return (
      <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
        <p className="text-[12px] font-bold text-slate-500 flex items-center gap-1.5"><LogOut className="h-4 w-4 text-slate-400" /> Exit record</p>
        <p className="text-[11.5px] text-slate-500 mt-1">Exited on {fmtDate(st.exit_date)} — alumni. Leaving transcript is on the transcript register.</p>
      </div>
    );
  }
  return (
    <>
      <button onClick={() => setOpen(true)}
        className="rounded-xl border border-red-100 bg-red-50/50 px-4 py-3 text-left hover:border-red-300 transition-colors">
        <p className="text-[13px] font-bold text-red-700 flex items-center gap-1.5"><LogOut className="h-4 w-4" /> Exit / leaving transcript</p>
        <p className="text-[11.5px] text-slate-500 mt-0.5">Start the exit workflow and convert the record into an official leaving transcript.</p>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 p-4 flex items-start justify-center overflow-y-auto" onClick={() => setOpen(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-8" onClick={(e) => e.stopPropagation()}>
            <ExitFlow studentId={st.id} studentName={st.full_name} />
          </div>
        </div>
      )}
    </>
  );
}
