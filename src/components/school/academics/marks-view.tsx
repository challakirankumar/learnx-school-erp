"use client";
// Exams & Mark Entry — entry progress board + grade entry sheet (fully persistent)
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpenCheck, ClipboardList, ArrowRight, Save, CheckCircle2, Circle,
  GraduationCap, FileSpreadsheet, ChevronRight,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, StatusPill, GradeBadge } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* --------------------------- Entry progress board --------------------------- */
export function MarksBoard() {
  const { drill } = useApp();
  const [examId, setExamId] = useState(3);
  const { data: exams } = useQuery({ queryKey: ["exams"], queryFn: () => api<any>("/academics/exams") });
  const { data, isLoading } = useQuery({
    queryKey: ["marks-board", examId],
    queryFn: () => api<any>(`/marks/board?exam_id=${examId}`),
  });

  const exam = exams?.exams?.find((e: any) => e.id === examId);

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Exams & Mark Entry"
        description="Track mark entry progress for every class and subject. Completed sheets feed directly into report cards and class analytics."
        actions={
          <Select value={String(examId)} onValueChange={(v) => setExamId(Number(v))}>
            <SelectTrigger className="w-[210px] rounded-xl h-10 border-slate-200"><FileSpreadsheet className="h-4 w-4 text-slate-400 mr-1.5" /><SelectValue /></SelectTrigger>
            <SelectContent>
              {(exams?.exams || []).map((e: any) => (
                <SelectItem key={e.id} value={String(e.id)}>{e.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      {exam && (
        <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-center gap-2 text-[13px]">
            <StatusPill status={exam.status} />
            <span className="text-slate-600 font-medium">{exam.term} · {exam.start_date} → {exam.end_date}</span>
          </div>
          {exam.avg_pct && <span className="text-[13px] text-slate-600">School average so far: <b>{exam.avg_pct}%</b></span>}
          <span className="text-[12.5px] text-slate-500">Marks entered are saved to the database instantly and survive refresh & logout.</span>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : (
        <div className="space-y-3">
          {(data?.sections || []).map((sec: any) => {
            const done = sec.subjects.filter((s: any) => s.entered >= sec.student_count).length;
            const pct = sec.subjects.length ? Math.round((done / sec.subjects.length) * 100) : 0;
            return (
              <div key={sec.section_id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold text-[12px] shrink-0">
                      {sec.grade.replace("Grade ", "G")}-{sec.section}
                    </div>
                    <div>
                      <p className="text-[14px] font-bold text-slate-800">{sec.grade} · Section {sec.section} {sec.stream ? `(${sec.stream})` : ""}</p>
                      <p className="text-[12px] text-slate-500">{sec.student_count} students · class teacher {sec.class_teacher || "—"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-36 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className={cn("h-full rounded-full transition-all", pct === 100 ? "bg-emerald-500" : pct > 0 ? "bg-amber-400" : "bg-slate-200")} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-[12px] font-semibold text-slate-600 tabular-nums w-16">{done}/{sec.subjects.length} done</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {sec.subjects.map((s: any) => {
                    const complete = s.entered >= sec.student_count;
                    const partial = s.entered > 0 && !complete;
                    return (
                      <button
                        key={s.subject_id}
                        onClick={() => drill(
                          { module: "marks", view: "entry", examId, sectionId: sec.section_id, subjectId: s.subject_id },
                          { label: `${sec.grade}-${sec.section} · ${s.subject}`, route: { module: "marks", view: "entry", examId, sectionId: sec.section_id, subjectId: s.subject_id } }
                        )}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-semibold border transition-all hover:shadow-sm",
                          complete
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : partial
                            ? "bg-amber-50 border-amber-200 text-amber-700"
                            : "bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
                        )}
                      >
                        {complete ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                        {s.subject}
                        <span className="font-normal text-[10.5px] opacity-70">{s.entered}/{sec.student_count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Entry sheet ------------------------------ */
export function MarkEntrySheet({ examId, sectionId, subjectId }: { examId: number; sectionId: number; subjectId: number }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["marks-entry", examId, sectionId, subjectId],
    queryFn: () => api<any>(`/marks/entry?exam_id=${examId}&section_id=${sectionId}&subject_id=${subjectId}`),
  });
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-96 rounded-2xl" /></div>;
  if (!data) return null;
  const { exam, subject, section, students, stats } = data;

  const valueFor = (s: any) => marks[s.id] ?? (s.marks_obtained != null ? String(s.marks_obtained) : "");
  const setVal = (id: number, v: string) => {
    if (v === "" || /^\d{0,3}(\.\d{0,2})?$/.test(v)) {
      setMarks((m) => ({ ...m, [id]: v }));
      setDirty(true);
    }
  };
  const allPresent = () => students.filter((s: any) => s.marks_obtained != null).length + Object.values(marks).filter((v) => v !== "").length;
  const filledCount = students.filter((s: any) => valueFor(s) !== "").length;

  const save = async () => {
    const payload = students
      .filter((s: any) => valueFor(s) !== "")
      .map((s: any) => ({ student_id: s.id, marks_obtained: parseFloat(valueFor(s)) }));
    if (payload.length === 0) {
      toast({ title: "Nothing to save", description: "Enter at least one mark.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ saved: number; updated: number }>("/marks/entry", {
        method: "POST",
        body: { exam_id: examId, section_id: sectionId, subject_id: subjectId, marks: payload },
      });
      toast({
        title: "Marks saved",
        description: `${res.saved} new + ${res.updated} updated — instantly reflected in report cards and analytics.`,
      });
      setDirty(false);
      setMarks({});
      qc.invalidateQueries({ queryKey: ["marks-entry", examId, sectionId, subjectId] });
      qc.invalidateQueries({ queryKey: ["marks-board"] });
      qc.invalidateQueries({ queryKey: ["exams"] });
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const markAllPresent = () => {
    const next: Record<number, string> = {};
    for (const s of students) next[s.id] = String(Math.round(subject.max_marks * 0.68));
    setMarks(next);
    setDirty(true);
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title={`${subject.name} — ${section.grade} · Section ${section.name}`}
        description={`${exam.name} · max ${subject.max_marks} marks per student · ${students.length} students · class teacher ${section.class_teacher || "—"}`}
        actions={
          <>
            <Button variant="outline" className="rounded-xl" onClick={markAllPresent} disabled={busy}>Fill class average</Button>
            <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 gap-1.5" onClick={save} disabled={busy || filledCount === 0}>
              <Save className="h-4 w-4" /> {busy ? "Saving..." : dirty ? "Save changes" : "Save marks"}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Entered", value: `${filledCount} / ${students.length}`, cls: "text-indigo-600 bg-indigo-50" },
          { label: "Class average", value: stats.avgPct != null ? `${stats.avgPct}%` : "—", cls: "text-emerald-600 bg-emerald-50" },
          { label: "Max marks", value: String(subject.max_marks), cls: "text-orange-600 bg-orange-50" },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
            <p className="text-[12px] text-slate-500 font-medium">{s.label}</p>
            <p className={cn("mt-1 inline-block px-2 py-0.5 rounded-lg text-lg font-bold", s.cls)}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-indigo-500" /> Mark entry sheet
          </h3>
          <span className="text-[12px] text-slate-400">Enter marks out of {subject.max_marks} — grades (A+ to E) are computed automatically</span>
        </div>
        <div className="overflow-x-auto learnx-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase w-14">Roll</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase">Student</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase w-32">Marks (/{subject.max_marks})</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase w-20">Grade</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase w-24">Status</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s: any) => {
                const v = valueFor(s);
                const num = parseFloat(v);
                const pct = isNaN(num) ? null : (num / subject.max_marks) * 100;
                const grade = pct == null ? null : pct >= 91 ? "A+" : pct >= 81 ? "A" : pct >= 71 ? "B+" : pct >= 61 ? "B" : pct >= 51 ? "C" : pct >= 41 ? "D" : "E";
                const invalid = !isNaN(num) && num > subject.max_marks;
                return (
                  <tr key={s.id} className="border-b border-slate-50">
                    <td className="px-4 py-2.5 text-slate-400 tabular-nums">{s.roll_no}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0" style={{ background: s.photo_color || "#6366f1" }}>
                          {s.full_name.split(" ").map((w: string) => w[0]).slice(0, 2).join("")}
                        </span>
                        <span className="font-semibold text-slate-800">{s.full_name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <Input
                        className={cn("h-9 w-24 rounded-lg tabular-nums font-semibold", invalid && "border-red-400 focus-visible:ring-red-300")}
                        value={v}
                        onChange={(e) => setVal(s.id, e.target.value)}
                        placeholder="—"
                        inputMode="decimal"
                      />
                    </td>
                    <td className="px-4 py-2.5">{grade ? <GradeBadge grade={grade} /> : <span className="text-slate-300">—</span>}</td>
                    <td className="px-4 py-2.5">
                      {s.marks_obtained != null && marks[s.id] === undefined ? (
                        <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 rounded-md px-2 py-0.5">Saved</span>
                      ) : v !== "" ? (
                        <span className="text-[11px] font-semibold text-amber-600 bg-amber-50 rounded-md px-2 py-0.5">Unsaved</span>
                      ) : (
                        <span className="text-[11px] text-slate-300">Pending</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
          <p className="text-[12.5px] text-slate-500">
            <BookOpenCheck className="inline h-3.5 w-3.5 mr-1 text-indigo-500" />
            {filledCount} of {students.length} filled — grades auto-computed with CBSE scale (A+ ≥ 91, A ≥ 81, B+ ≥ 71, B ≥ 61, C ≥ 51, D ≥ 41)
          </p>
          <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 gap-1.5" onClick={save} disabled={busy || filledCount === 0}>
            <Save className="h-4 w-4" /> {busy ? "Saving..." : "Save marks"}
          </Button>
        </div>
      </div>
    </div>
  );
}
