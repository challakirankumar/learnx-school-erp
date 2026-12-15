"use client";
// Report Studio — report cards, class summaries, attendance & financial reports
// All computed by the Python analytics service from live marks/attendance/fee data
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, FileText, Printer, GraduationCap, Users, Search, ArrowRight, CheckCheck } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { api, inr, fmtDate, PY_PORT } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, Avatar, GradeBadge, StatusPill } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type StudioTab = "report-card" | "class-summary" | "attendance" | "financial";

export function ReportsView() {
  const [tab, setTab] = useState<StudioTab>("report-card");
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Report Studio"
        description="Generate report cards, class summaries, attendance analytics and financial reports — computed live from the school database by the Python analytics engine."
      />
      <div className="flex items-center gap-1.5 bg-white rounded-2xl border border-slate-100 shadow-sm p-1.5 w-fit">
        {[
          ["report-card", "Report cards", FileText],
          ["class-summary", "Class summaries", Users],
          ["attendance", "Attendance report", CheckCheck],
          ["financial", "Financial report", IndianRupee],
        ].map(([k, label, Icon]: any) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13px] font-semibold transition-all",
              tab === k ? "bg-indigo-800 text-white shadow" : "text-slate-600 hover:bg-slate-50"
            )}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      {tab === "report-card" && <ReportCardStudio />}
      {tab === "class-summary" && <ClassSummaryStudio />}
      {tab === "attendance" && <AttendanceReportStudio />}
      {tab === "financial" && <FinancialReportStudio />}
    </div>
  );
}

/* ------------------------------ Report card ------------------------------ */
function ReportCardStudio() {
  const presetStudent = useApp((s) => s.route.studentId);
  const [q, setQ] = useState("");
  const [studentId, setStudentId] = useState<number | null>(presetStudent ?? null);
  const [examId, setExamId] = useState(2);

  const { data: searchRes } = useQuery({
    queryKey: ["report-search", q],
    queryFn: () => api<any>(`/search?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length >= 2,
  });
  const { data: exams } = useQuery({ queryKey: ["exams"], queryFn: () => api<any>("/academics/exams") });
  const { data: card, isLoading } = useQuery({
    queryKey: ["report-card", studentId, examId],
    queryFn: () => api<any>(`/reports/report-card/${studentId}?exam_id=${examId}`, { port: PY_PORT }),
    enabled: !!studentId,
  });

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5">
      {/* Picker */}
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input className="pl-9 rounded-xl bg-slate-50 border-0 h-10" placeholder="Search student by name..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="mt-3 max-h-[280px] overflow-y-auto learnx-scroll space-y-1">
            {(searchRes?.students || []).map((s: any) => (
              <button
                key={s.id}
                onClick={() => setStudentId(s.id)}
                className={cn(
                  "w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors",
                  studentId === s.id ? "bg-indigo-50 border border-indigo-200" : "hover:bg-slate-50 border border-transparent"
                )}
              >
                <Avatar name={s.full_name} color={s.photo_color} size={28} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-slate-800 truncate">{s.full_name}</p>
                  <p className="text-[11px] text-slate-400">{s.admission_no} · {s.grade}-{s.section}</p>
                </div>
              </button>
            ))}
            {q.trim().length >= 2 && (searchRes?.students || []).length === 0 && (
              <p className="text-center text-[12.5px] text-slate-400 py-4">No students found.</p>
            )}
            {q.trim().length < 2 && <p className="text-center text-[12.5px] text-slate-400 py-4">Type a name — e.g. “Aarav” or open any student profile.</p>}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <p className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide mb-2">Exam</p>
          <Select value={String(examId)} onValueChange={(v) => setExamId(Number(v))}>
            <SelectTrigger className="rounded-xl h-10"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(exams?.exams || []).filter((e: any) => e.status !== "SCHEDULED").map((e: any) => (
                <SelectItem key={e.id} value={String(e.id)}>{e.name} ({e.term})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Card */}
      {!studentId ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 py-24 flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-500"><FileText className="h-6 w-6" /></div>
          <h3 className="mt-4 text-base font-semibold text-slate-800">Select a student</h3>
          <p className="mt-2 text-sm text-slate-500 max-w-md">Search and pick a student to generate their exam report card with subject marks, class rank, attendance and teacher remarks.</p>
        </div>
      ) : isLoading || !card ? (
        <Skeleton className="h-[560px] rounded-2xl" />
      ) : (
        <div className="print-area bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-900 to-violet-800 text-white px-6 py-5 flex items-start justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-indigo-200">Silver Oak High School · CBSE</p>
              <h2 className="text-xl font-bold mt-1">{card.exam.name} — Report Card</h2>
              <p className="text-[12.5px] text-indigo-200 mt-0.5">Academic Year 2026-27 · {card.exam.term}</p>
            </div>
            <GraduationCap className="h-9 w-9 text-orange-400" />
          </div>
          <div className="px-6 py-5 border-b border-slate-100 flex flex-wrap items-center gap-5">
            <Avatar name={card.student.full_name} color={card.student.photo_color} size={56} />
            <div className="flex-1 min-w-[240px]">
              <h3 className="text-lg font-bold text-slate-900">{card.student.full_name}</h3>
              <p className="text-[12.5px] text-slate-500">
                {card.student.admission_no} · Roll #{card.student.roll_no} · {card.student.grade} · Section {card.student.section}
                {card.student.stream ? ` (${card.student.stream})` : ""} · Class teacher: {card.student.class_teacher}
              </p>
            </div>
            <div className="flex gap-3">
              <div className="text-center rounded-xl bg-indigo-50 border border-indigo-100 px-4 py-2.5">
                <p className="text-[10px] font-bold text-indigo-500 uppercase">Overall</p>
                <p className="text-xl font-bold text-indigo-800">{card.summary.pct ?? "—"}{card.summary.pct != null ? "%" : ""}</p>
                <p className="text-[10px] font-bold text-indigo-600">{card.summary.grade}</p>
              </div>
              <div className="text-center rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-2.5">
                <p className="text-[10px] font-bold text-emerald-600 uppercase">Class rank</p>
                <p className="text-xl font-bold text-emerald-700">{card.summary.rank ?? "—"}</p>
                <p className="text-[10px] text-emerald-600">of {card.summary.class_size}</p>
              </div>
              <div className="text-center rounded-xl bg-amber-50 border border-amber-100 px-4 py-2.5">
                <p className="text-[10px] font-bold text-amber-600 uppercase">Attendance</p>
                <p className="text-xl font-bold text-amber-700">{card.summary.attendance_pct ?? "—"}{card.summary.attendance_pct != null ? "%" : ""}</p>
                <p className="text-[10px] text-amber-600">{card.summary.absent_days} absences</p>
              </div>
            </div>
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
                {["Subject", "Teacher", "Max", "Marks", "Grade", "Class avg"].map((h) => (
                  <th key={h} className="px-6 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {card.subjects.map((s: any) => (
                <tr key={s.id} className="border-b border-slate-50">
                  <td className="px-6 py-2.5 font-semibold text-slate-800">{s.name}</td>
                  <td className="px-6 py-2.5 text-slate-500 text-[12.5px]">{s.teacher || "—"}</td>
                  <td className="px-6 py-2.5 text-slate-400 tabular-nums">{s.max_marks}</td>
                  <td className="px-6 py-2.5 font-bold text-slate-800 tabular-nums">{s.marks_obtained ?? "—"}</td>
                  <td className="px-6 py-2.5">{s.grade ? <GradeBadge grade={s.grade} /> : <span className="text-slate-300">awaited</span>}</td>
                  <td className="px-6 py-2.5 text-slate-500 tabular-nums">{s.class_avg_pct != null ? `${s.class_avg_pct}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="px-6 py-5 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Performance trend</p>
              <div className="mt-2 flex items-end gap-3 h-20">
                {card.trend.map((t: any) => {
                  const max = Math.max(...card.trend.map((x: any) => x.pct || 0), 100);
                  return (
                    <div key={t.exam} className="flex-1 flex flex-col items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-500">{t.pct ?? "—"}{t.pct != null ? "%" : ""}</span>
                      <div className="w-full max-w-[46px] rounded-t-md bg-indigo-500/80" style={{ height: `${((t.pct || 0) / max) * 56}px` }} />
                      <span className="text-[9.5px] text-slate-400 text-center leading-tight">{t.exam.replace(" Exam", "").replace("Unit Test", "UT")}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Class teacher remark</p>
              <p className="mt-2 text-[13.5px] text-slate-700 leading-relaxed bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">{card.remark}</p>
            </div>
          </div>
          <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between no-print">
            <p className="text-[11px] text-slate-400">Generated {fmtDate(card.generated_at)} · totals {card.summary.obtained}/{card.summary.max} across {card.summary.entered} subjects</p>
            <Button variant="outline" className="rounded-xl gap-1.5" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print report card
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Class summary ------------------------------ */
function ClassSummaryStudio() {
  const [sectionId, setSectionId] = useState<string>("");
  const [examId, setExamId] = useState(2);
  const { data: facets } = useQuery({ queryKey: ["students-facets"], queryFn: () => api<any>("/students/facets") });
  const { data: exams } = useQuery({ queryKey: ["exams"], queryFn: () => api<any>("/academics/exams") });
  const { data, isLoading } = useQuery({
    queryKey: ["class-summary", sectionId, examId],
    queryFn: () => api<any>(`/reports/class-summary?section_id=${sectionId}&exam_id=${examId}`, { port: PY_PORT }),
    enabled: !!sectionId,
  });

  const grouped: Record<string, any[]> = {};
  for (const s of facets?.sections || []) {
    const g = (facets?.grades || []).find((x: any) => x.id === s.grade_id);
    (grouped[g?.name || `Grade ${s.level}`] = grouped[g?.name || `Grade ${s.level}`] || []).push(s);
  }

  const gradeOrder = ["A+", "A", "B+", "B", "C", "D", "E"];
  const dist = new Map((data?.grade_dist || []).map((g: any) => [g.grade, g.n]));
  const maxDist = Math.max(...(data?.grade_dist || []).map((g: any) => g.n), 1);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <Select value={sectionId} onValueChange={setSectionId}>
          <SelectTrigger className="w-[260px] rounded-xl h-10"><SelectValue placeholder="Select class section" /></SelectTrigger>
          <SelectContent>
            {Object.entries(grouped).map(([gName, secs]) => (
              <div key={gName}>
                <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">{gName}</p>
                {secs.map((s) => <SelectItem key={s.id} value={String(s.id)}>Section {s.name}</SelectItem>)}
              </div>
            ))}
          </SelectContent>
        </Select>
        <Select value={String(examId)} onValueChange={(v) => setExamId(Number(v))}>
          <SelectTrigger className="w-[210px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(exams?.exams || []).filter((e: any) => e.status !== "SCHEDULED").map((e: any) => (
              <SelectItem key={e.id} value={String(e.id)}>{e.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {!sectionId ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 py-24 flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-500"><Users className="h-6 w-6" /></div>
          <h3 className="mt-4 text-base font-semibold text-slate-800">Select a class</h3>
          <p className="mt-2 text-sm text-slate-500 max-w-md">Class summaries show subject averages, pass rates, grade distribution and toppers.</p>
        </div>
      ) : isLoading || !data ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Class average", value: `${data.overall?.avg_pct ?? "—"}%`, cls: "text-indigo-600 bg-indigo-50" },
              { label: "Pass rate", value: data.overall?.n ? `${Math.round((data.overall.passed / data.overall.n) * 100)}%` : "—", cls: "text-emerald-600 bg-emerald-50" },
              { label: "Attendance (30d)", value: data.attendance_pct != null ? `${data.attendance_pct}%` : "—", cls: "text-amber-600 bg-amber-50" },
              { label: "Students below 45%", value: String(data.weak_students.length), cls: "text-red-600 bg-red-50" },
            ].map((s) => (
              <div key={s.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                <p className="text-[12px] text-slate-500 font-medium">{s.label}</p>
                <p className={cn("mt-1 inline-block px-2.5 py-0.5 rounded-lg text-xl font-bold", s.cls)}>{s.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100"><h3 className="text-[14px] font-semibold text-slate-800">Subject performance</h3></div>
              {data.subjects.map((s: any) => (
                <div key={s.name} className="px-5 py-3 border-b border-slate-50 last:border-0">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-semibold text-slate-700">{s.name}</span>
                    <span className="font-bold text-slate-800 tabular-nums">{s.avg_pct ?? "—"}{s.avg_pct != null ? "%" : ""}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className={cn("h-full rounded-full", s.avg_pct >= 70 ? "bg-emerald-500" : s.avg_pct >= 50 ? "bg-amber-400" : "bg-red-400")} style={{ width: `${s.avg_pct || 0}%` }} />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">min {s.min_pct ?? "—"}% · max {s.max_pct ?? "—"}% · pass {s.n ? Math.round((s.passed / s.n) * 100) : 0}%</p>
                </div>
              ))}
            </div>
            <div className="space-y-5">
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <h3 className="text-[14px] font-semibold text-slate-800">Grade distribution</h3>
                <div className="mt-3 flex items-end gap-2 h-28">
                  {gradeOrder.map((g) => {
                    const n = dist.get(g) || 0;
                    return (
                      <div key={g} className="flex-1 flex flex-col items-center gap-1">
                        <span className="text-[10px] font-bold text-slate-500">{n}</span>
                        <div className="w-full rounded-t-md bg-indigo-500/70" style={{ height: `${(n / maxDist) * 76}px` }} />
                        <span className="text-[10px] font-bold text-slate-400">{g}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100"><h3 className="text-[14px] font-semibold text-slate-800">Class toppers</h3></div>
                {data.toppers.map((t: any, i: number) => (
                  <div key={t.id} className="flex items-center gap-3 px-5 py-2.5 border-b border-slate-50 last:border-0">
                    <span className={cn("w-6 text-center text-[12px] font-bold", i < 3 ? "text-amber-500" : "text-slate-400")}>#{i + 1}</span>
                    <Avatar name={t.full_name} color={t.photo_color} size={26} />
                    <span className="flex-1 text-[13px] font-semibold text-slate-800 truncate">{t.full_name}</span>
                    <span className="text-[13px] font-bold text-emerald-600 tabular-nums">{t.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Attendance report ------------------------------ */
function AttendanceReportStudio() {
  const [sectionId, setSectionId] = useState("");
  const { data: facets } = useQuery({ queryKey: ["students-facets"], queryFn: () => api<any>("/students/facets") });
  const { data, isLoading } = useQuery({
    queryKey: ["att-report", sectionId],
    queryFn: () => api<any>(`/reports/attendance?section_id=${sectionId}`, { port: PY_PORT }),
    enabled: !!sectionId,
  });

  const grouped: Record<string, any[]> = {};
  for (const s of facets?.sections || []) {
    const g = (facets?.grades || []).find((x: any) => x.id === s.grade_id);
    (grouped[g?.name || `Grade ${s.level}`] = grouped[g?.name || `Grade ${s.level}`] || []).push(s);
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
        <Select value={sectionId} onValueChange={setSectionId}>
          <SelectTrigger className="w-[260px] rounded-xl h-10"><SelectValue placeholder="Select class section" /></SelectTrigger>
          <SelectContent>
            {Object.entries(grouped).map(([gName, secs]) => (
              <div key={gName}>
                <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">{gName}</p>
                {secs.map((s) => <SelectItem key={s.id} value={String(s.id)}>Section {s.name}</SelectItem>)}
              </div>
            ))}
          </SelectContent>
        </Select>
      </div>
      {!sectionId ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 py-24 flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-500"><CheckCheck className="h-6 w-6" /></div>
          <h3 className="mt-4 text-base font-semibold text-slate-800">Select a class</h3>
          <p className="mt-2 text-sm text-slate-500 max-w-md">Per-student attendance percentages over the last 30 school days, sorted lowest first.</p>
        </div>
      ) : isLoading || !data ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-[14px] font-semibold text-slate-800">Students by attendance % (ascending)</h3>
          </div>
          <div className="max-h-[540px] overflow-y-auto learnx-scroll">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50/95 backdrop-blur">
                <tr className="text-left border-b border-slate-100">
                  {["Student", "Class", "Days recorded", "Present", "Absent", "Attendance %"].map((h) => (
                    <th key={h} className="px-5 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.students.map((s: any) => (
                  <tr key={s.id} className="border-b border-slate-50">
                    <td className="px-5 py-2.5 font-semibold text-slate-800">{s.full_name}</td>
                    <td className="px-5 py-2.5"><span className="text-[11.5px] font-semibold text-indigo-700 bg-indigo-50 rounded-md px-2 py-0.5">{s.grade}-{s.section}</span></td>
                    <td className="px-5 py-2.5 text-slate-500 tabular-nums">{s.days}</td>
                    <td className="px-5 py-2.5 text-emerald-600 tabular-nums font-semibold">{s.present}</td>
                    <td className="px-5 py-2.5 text-red-600 tabular-nums font-semibold">{s.absent}</td>
                    <td className="px-5 py-2.5">
                      <span className={cn("text-[13px] font-bold tabular-nums", s.pct >= 90 ? "text-emerald-600" : s.pct >= 85 ? "text-amber-600" : "text-red-600")}>{s.pct}%</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Financial report ------------------------------ */
function FinancialReportStudio() {
  const { data, isLoading } = useQuery({
    queryKey: ["fin-report"],
    queryFn: () => api<any>(`/reports/financial`, { port: PY_PORT }),
  });
  if (isLoading || !data) return <Skeleton className="h-96 rounded-2xl" />;
  const maxOut = Math.max(...data.outstanding_by_grade.map((g: any) => g.outstanding), 1);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total collected", value: inr(data.summary?.collected, { compact: true }), cls: "text-emerald-600 bg-emerald-50" },
          { label: "Payments recorded", value: String(data.summary?.payments || 0), cls: "text-indigo-600 bg-indigo-50" },
          { label: "Overdue invoices", value: String(data.outstanding_by_grade.reduce((a: number, g: any) => a + g.invoices, 0)), cls: "text-red-600 bg-red-50" },
          { label: "Total outstanding", value: inr(data.outstanding_by_grade.reduce((a: number, g: any) => a + g.outstanding, 0), { compact: true }), cls: "text-orange-600 bg-orange-50" },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
            <p className="text-[12px] text-slate-500 font-medium">{s.label}</p>
            <p className={cn("mt-1 inline-block px-2.5 py-0.5 rounded-lg text-xl font-bold", s.cls)}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-[14px] font-semibold text-slate-800">Outstanding by grade</h3>
          <div className="mt-4 space-y-2.5">
            {data.outstanding_by_grade.map((g: any) => (
              <div key={g.grade} className="flex items-center gap-3">
                <span className="text-[12.5px] font-semibold text-slate-700 w-20">{g.grade}</span>
                <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-red-400" style={{ width: `${(g.outstanding / maxOut) * 100}%` }} />
                </div>
                <span className="text-[12px] font-bold text-red-600 w-20 text-right tabular-nums">{inr(g.outstanding, { compact: true })}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-[14px] font-semibold text-slate-800">Collections by month</h3>
          <div className="mt-4 space-y-2.5">
            {data.collected_by_month.map((m: any) => (
              <div key={m.month} className="flex items-center justify-between text-[13px]">
                <span className="text-slate-600 font-medium">{m.month}</span>
                <span className="font-bold text-slate-800">{inr(m.total)} <span className="font-normal text-slate-400">({m.n} payments)</span></span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
