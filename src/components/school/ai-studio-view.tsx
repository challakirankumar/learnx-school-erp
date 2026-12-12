"use client";
// AI Academic Studio — Lesson Plan Generator (deterministic engine, never errors),
// Reflection & HOD review ("persists as a Draft until submitted to the HOD"),
// and the HOD monitor: chapter-wise syllabus tree with coverage tracking,
// lesson-plan detail and AI pacing suggestions.
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Sparkles, Wand2, RefreshCw, Save, BookOpen, ChevronDown, MessageSquareText, CheckCircle2,
  ClipboardList, Send, Timer, Users2, FileText, ListChecks, Loader2, AlertCircle,
} from "lucide-react";
import { api, PY_PORT, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, EmptyState, Avatar } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { CoverageChip, StatusChip, PctBar, daysLabel } from "./academics/module-shared";
import { cn } from "@/lib/utils";

/* ============================== Generator ============================== */
export function LessonPlanStudio() {
  const qc = useQueryClient();
  const { user } = useApp();
  const { data: classes, isLoading: loadingClasses } = useQuery({
    queryKey: ["studio-classes"],
    queryFn: () => api<any>("/lessonplans/my-classes"),
  });
  const [sectionId, setSectionId] = useState<number | "">("");
  const [subjectId, setSubjectId] = useState<number | "">("");
  const [nodeId, setNodeId] = useState<number | null>(null);
  const [topicName, setTopicName] = useState("");
  const [duration, setDuration] = useState(40);
  const [plan, setPlan] = useState<any>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);

  // available classes = teacher's own (admin sees all); dedupe to one entry per section
  const myClasses: any[] = classes?.rows || [];
  const uniqueSections: any[] = Array.from(new Map(myClasses.map((c) => [c.section_id, c])).values());
  const selected = myClasses.find((c) => c.section_id === sectionId && c.subject_id === subjectId);

  const { data: topics } = useQuery({
    queryKey: ["studio-topics", sectionId, subjectId],
    queryFn: () => api<any>(`/lessonplans/topics?section_id=${sectionId}&subject_id=${subjectId}`),
    enabled: !!sectionId && !!subjectId,
  });

  const generate = useMutation({
    mutationFn: async () => {
      setGenError(null);
      setSavedId(null);
      const chapter = topics?.chapters?.find((c: any) => c.topics?.some((t: any) => t.id === nodeId))?.title;
      const res = await api<any>("/ai/lesson-plan", {
        port: PY_PORT,
        method: "POST",
        body: {
          subject: selected?.subject || "General",
          grade_level: selected?.level,
          chapter: chapter || `${selected?.subject} — current unit`,
          topic: topicName || chapter || undefined,
          duration,
          class_size: selected?.student_count,
        },
      });
      if (!res?.plan) throw new Error("The generator returned an empty plan");
      return res.plan;
    },
    onSuccess: (p) => setPlan(p),
    onError: (e: any) => setGenError(e?.message || "Generation failed — please try again."),
  });

  const save = useMutation({
    mutationFn: () => api<any>("/lessonplans", {
      method: "POST",
      body: {
        section_id: sectionId, subject_id: subjectId, node_id: nodeId,
        plan_date: new Date().toISOString().slice(0, 10), period_no: 1,
        title: plan.title, duration_min: plan.duration_min, objectives: plan.objectives,
        stages: plan.stages, materials: plan.materials, homework: plan.homework,
        differentiation: plan.differentiation, assessment: plan.assessment,
        ai_generated: 1, meta: { ...plan.meta, topic: topicName },
      },
    }),
    onSuccess: (r: any) => { setSavedId(r.id); qc.invalidateQueries({ queryKey: ["studio-list"] }); },
  });

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="AI Academic Studio — Lesson Plan Generator"
        description="Generate a structured, classroom-ready lesson plan from your syllabus chapters in one click — objectives, staged activities, differentiation, assessment and homework."
        actions={<span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-50 text-violet-700 text-[12px] font-semibold border border-violet-200"><Sparkles className="h-3.5 w-3.5" /> LearnX lesson engine</span>}
      />

      {/* generator form */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="text-[12px] font-semibold text-slate-600">Class (section)</label>
            <select value={sectionId} onChange={(e) => { const v = e.target.value ? parseInt(e.target.value) : ""; setSectionId(v as any); setSubjectId(""); setNodeId(null); setTopicName(""); }}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
              <option value="">{loadingClasses ? "Loading…" : "Select class…"}</option>
              {uniqueSections.map((c: any) => (
                <option key={c.section_id} value={c.section_id}>{c.grade}-{c.section_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[12px] font-semibold text-slate-600">Subject</label>
            <select value={subjectId} onChange={(e) => { const v = e.target.value ? parseInt(e.target.value) : ""; setSubjectId(v as any); setNodeId(null); setTopicName(""); }}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" disabled={!sectionId}>
              <option value="">Select subject…</option>
              {myClasses.filter((c: any) => c.section_id === sectionId).map((c: any) => (
                <option key={c.subject_id} value={c.subject_id}>{c.subject}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-1">
            <label className="text-[12px] font-semibold text-slate-600">Chapter / topic</label>
            <select value={nodeId ?? ""} onChange={(e) => { const v = e.target.value ? parseInt(e.target.value) : null; setNodeId(v); const ch = (topics?.chapters || []).find((c: any) => c.topics?.some((t: any) => t.id === v)); const tp = ch?.topics?.find((t: any) => t.id === v); setTopicName(tp?.title?.split(" — ")[0] || ""); }}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" disabled={!subjectId}>
              <option value="">{topics ? "Optional — pick a syllabus topic…" : "Select chapter first…"}</option>
              {(topics?.chapters || []).map((c: any) => (
                <optgroup key={c.id} label={c.title}>
                  {(c.topics || []).map((t: any) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[12px] font-semibold text-slate-600">Duration (min)</label>
            <div className="mt-1 flex gap-2">
              <input type="number" min={20} max={90} value={duration} onChange={(e) => setDuration(parseInt(e.target.value) || 40)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
              <button onClick={() => generate.mutate()} disabled={!sectionId || !subjectId || generate.isPending}
                className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-700 text-white text-[13px] font-semibold hover:bg-violet-800 disabled:opacity-50">
                {generate.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                {generate.isPending ? "Generating…" : "Generate"}
              </button>
            </div>
          </div>
        </div>
        {genError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 text-red-700 text-[12.5px] px-3.5 py-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" /> {genError}
          </div>
        )}
        {topics && (topics.chapters || []).length === 0 && (
          <p className="mt-3 text-[12.5px] text-amber-600 bg-amber-50 border border-amber-100 rounded-xl px-3.5 py-2.5">
            No syllabus plan exists for this class yet — the generator will still produce a plan from the subject defaults.
          </p>
        )}
      </div>

      {/* generated plan */}
      {plan && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-0">
              <h3 className="text-[15px] font-bold text-slate-900">{plan.title}</h3>
              <p className="text-[11.5px] text-slate-400 mt-0.5">
                {plan.duration_min} min · {plan.meta?.pedagogy} · engine: {plan.meta?.engine}{topicName ? ` · topic: ${topicName}` : ""}
              </p>
            </div>
            <button onClick={() => generate.mutate()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold text-slate-600 hover:bg-slate-50">
              <RefreshCw className="h-3.5 w-3.5" /> Regenerate
            </button>
            <button onClick={() => save.mutate()} disabled={save.isPending || savedId != null}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-800 text-white text-[12px] font-semibold hover:bg-indigo-900 disabled:opacity-60">
              {savedId ? <CheckCircle2 className="h-3.5 w-3.5" /> : save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {savedId ? "Saved" : "Save to my plans"}
            </button>
          </div>
          <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-4">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Learning objectives</p>
                <ul className="mt-1.5 space-y-1.5">
                  {plan.objectives.map((o: string, i: number) => (
                    <li key={i} className="flex gap-2 text-[13px] text-slate-700"><span className="text-violet-500 font-bold">{i + 1}.</span>{o}</li>
                  ))}
                </ul>
              </div>
              {(["starter", "main", "plenary"] as const).map((stage) => {
                const st = plan.stages[stage];
                if (!st) return null;
                return (
                  <div key={stage} className="rounded-xl border border-slate-100 bg-slate-50/50 p-4">
                    <div className="flex items-center gap-2">
                      <span className={cn("w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-bold",
                        stage === "starter" ? "bg-amber-100 text-amber-700" : stage === "main" ? "bg-indigo-100 text-indigo-700" : "bg-emerald-100 text-emerald-700")}>
                        {st.minutes}′
                      </span>
                      <p className="text-[13.5px] font-bold text-slate-800">{st.title}</p>
                    </div>
                    <p className="mt-2 text-[12.5px] text-slate-600 leading-relaxed">{st.detail}</p>
                    {st.activities && (
                      <div className="mt-3 space-y-2">
                        {st.activities.map((a: any, i: number) => (
                          <div key={i} className="rounded-lg bg-white border border-slate-100 px-3 py-2">
                            <p className="text-[12.5px] font-semibold text-slate-800">{a.title} <span className="font-normal text-slate-400">· {a.minutes} min</span></p>
                            <p className="text-[12px] text-slate-500 mt-0.5">{a.detail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-100 p-4">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Materials</p>
                <ul className="mt-1.5 space-y-1">{plan.materials.map((m: string, i: number) => <li key={i} className="text-[12.5px] text-slate-600">• {m}</li>)}</ul>
              </div>
              <div className="rounded-xl border border-slate-100 p-4">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Differentiation</p>
                <p className="mt-1.5 text-[12.5px] text-slate-600"><b className="text-emerald-700">Support:</b> {plan.differentiation.support}</p>
                <p className="mt-1.5 text-[12.5px] text-slate-600"><b className="text-orange-700">Challenge:</b> {plan.differentiation.challenge}</p>
              </div>
              <div className="rounded-xl border border-slate-100 p-4">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Assessment</p>
                <p className="mt-1.5 text-[12.5px] text-slate-600">{plan.assessment}</p>
              </div>
              <div className="rounded-xl border border-slate-100 p-4">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Homework</p>
                <p className="mt-1.5 text-[12.5px] text-slate-600">{plan.homework}</p>
              </div>
            </div>
          </div>
          {savedId && <ReflectionCard lessonPlanId={savedId} />}
        </div>
      )}

      {!plan && (
        <EmptyState
          icon={<Wand2 className="h-6 w-6" />}
          title="Generate a lesson plan to begin"
          description="Pick a class and subject, optionally choose a syllabus topic, and click Generate. The plan appears here instantly and can be saved — after which the Reflection & HOD review opens below."
        />
      )}
      <MyLessonPlans />
    </div>
  );
}

/* ============================== Reflection & HOD review ============================== */
export function ReflectionCard({ lessonPlanId }: { lessonPlanId: number }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false); // teacher typed in this session
  const [flash, setFlash] = useState<"saved" | "submitted" | null>(null);
  const save = useMutation({
    mutationFn: (submit: boolean) => api<any>(`/lessonplans/${lessonPlanId}/reflection`, {
      method: "POST", body: { content: value, submit },
    }),
    onSuccess: (r: any) => {
      setFlash(r.status === "SUBMITTED" ? "submitted" : "saved");
      if (r.status === "SUBMITTED") setTouched(false);
      qc.invalidateQueries({ queryKey: ["reflection", lessonPlanId] });
      qc.invalidateQueries({ queryKey: ["reflection-queue"] });
      qc.invalidateQueries({ queryKey: ["studio-list"] });
    },
  });
  const existing = useQuery({
    queryKey: ["reflection", lessonPlanId],
    queryFn: () => api<any>(`/lessonplans/${lessonPlanId}`),
  });
  const refl = (existing.data?.reflections || [])[0];
  // read-only once submitted / reviewed (drafts stay editable across sessions)
  const readOnly = refl?.status === "SUBMITTED" || refl?.status === "REVIEWED";
  const value = touched ? text : (refl?.content || text);

  if (existing.isLoading) {
    return <div className="px-5 py-4 border-t border-slate-100"><Skeleton className="h-20 w-full" /></div>;
  }

  if (readOnly) {
    return (
      <div className="px-5 py-4 border-t border-slate-100">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-indigo-500" />
          <h4 className="text-[13.5px] font-bold text-slate-800">Reflection &amp; HOD review</h4>
          <StatusChip status={refl.status} />
        </div>
        <p className="mt-2 text-[12.5px] text-slate-600 whitespace-pre-wrap leading-relaxed">{refl?.content}</p>
        {refl?.status === "REVIEWED" && (
          <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-100 px-3.5 py-2.5">
            <p className="text-[11.5px] font-bold text-emerald-700">HOD review</p>
            <p className="text-[12.5px] text-emerald-800 mt-0.5">{refl.hod_comment}</p>
          </div>
        )}
        {refl?.status === "SUBMITTED" && (
          <p className="mt-2 text-[12px] text-slate-400">Submitted to the HOD — awaiting review. You can no longer edit this reflection.</p>
        )}
      </div>
    );
  }

  // editable state: no reflection yet, or an existing DRAFT (persists across sessions / reloads)
  return (
    <div className="px-5 py-4 border-t border-slate-100 bg-amber-50/40">
      <div className="flex items-center gap-2">
        <MessageSquareText className="h-4 w-4 text-amber-600" />
        <h4 className="text-[13.5px] font-bold text-slate-800">Reflection &amp; HOD review</h4>
        {refl?.status === "DRAFT" && <StatusChip status="DRAFT" />}
      </div>
      <p className="mt-1 text-[12.5px] text-slate-500">
        {refl?.status === "DRAFT"
          ? "Your draft is saved. Keep editing below — it persists as a Draft until you submit it to the HOD."
          : "No reflection submitted yet. Click below to draft your post-class reflection; it persists as a Draft until you submit it to the HOD."}
      </p>
      <textarea value={value} onChange={(e) => { setText(e.target.value); setTouched(true); }} rows={4}
        placeholder="What went well? What would you change? Which students needed extra support?"
        className="mt-3 w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-amber-200" />
      <div className="mt-2.5 flex gap-2">
        <button onClick={() => save.mutate(false)} disabled={!value.trim() || save.isPending}
          className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Save draft</button>
        <button onClick={() => save.mutate(true)} disabled={!value.trim() || save.isPending}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 text-white text-[12.5px] font-semibold hover:bg-amber-700 disabled:opacity-50">
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Submit to HOD
        </button>
        {flash === "saved" && <span className="self-center text-[12px] font-semibold text-amber-700">Draft saved ✓</span>}
        {flash === "submitted" && <span className="self-center text-[12px] font-semibold text-emerald-700">Submitted to HOD ✓</span>}
      </div>
      {save.isError && <p className="mt-2 text-[12px] text-red-600">{(save.error as any)?.message}</p>}
    </div>
  );
}

function MyLessonPlans() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["studio-list"],
    queryFn: () => api<any>("/lessonplans?mine=1&limit=10"),
  });
  const [open, setOpen] = useState<number | null>(null);
  const del = useMutation({
    mutationFn: (id: number) => api<any>(`/lessonplans/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["studio-list"] }),
  });
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
        <ClipboardList className="h-4 w-4 text-indigo-500" />
        <h3 className="text-[14px] font-semibold text-slate-800">My saved lesson plans</h3>
      </div>
      {isLoading && <div className="p-5 space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}</div>}
      {!isLoading && (data?.rows || []).length === 0 && <p className="px-5 py-5 text-[13px] text-slate-400">No saved plans yet — generate one above and click “Save to my plans”.</p>}
      {(data?.rows || []).map((p: any) => (
        <div key={p.id} className="border-b border-slate-50 last:border-0">
          <button onClick={() => setOpen(open === p.id ? null : p.id)} className="w-full px-5 py-3 flex items-center gap-3 hover:bg-slate-50/60 text-left">
            <ChevronDown className={cn("h-4 w-4 text-slate-400 transition-transform", open === p.id && "rotate-180")} />
            <div className="flex-1 min-w-0">
              <p className="text-[13.5px] font-semibold text-slate-800 truncate">{p.title}</p>
              <p className="text-[11px] text-slate-400">{p.section_label} · {fmtDate(p.plan_date)} · {p.subject}</p>
            </div>
            {p.reflection && <StatusChip status={p.reflection.status} />}
          </button>
          {open === p.id && (
            <div className="px-5 pb-4 bg-slate-50/40">
              <ul className="space-y-1">
                {(p.objectives || []).map((o: string, i: number) => <li key={i} className="text-[12.5px] text-slate-600">• {o}</li>)}
              </ul>
              <p className="mt-2 text-[12px] text-slate-500">{p.homework}</p>
              {p.reflection && <ReflectionCard lessonPlanId={p.id} />}
              {!p.reflection && <p className="mt-2 text-[12px] text-amber-600">Reflection not drafted yet.</p>}
              <button onClick={() => del.mutate(p.id)} className="mt-2 text-[11.5px] font-semibold text-red-500 hover:underline">Delete plan</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ============================== HOD monitor ============================== */
export function HodStudioMonitor() {
  const { data, isLoading } = useQuery({ queryKey: ["hod-coverage"], queryFn: () => api<any>("/coverage/hod") });
  const { data: queue } = useQuery({ queryKey: ["reflection-queue"], queryFn: () => api<any>("/lessonplans/reflections/queue") });
  const qc = useQueryClient();
  const [comment, setComment] = useState<Record<number, string>>({});
  const review = useMutation({
    mutationFn: ({ id, text }: any) => api<any>(`/lessonplans/reflections/${id}/review`, { method: "POST", body: { comment: text } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["reflection-queue"] }); qc.invalidateQueries({ queryKey: ["studio-list"] }); },
  });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-72" /><Skeleton className="h-64 rounded-2xl" /></div>;
  if (!data || data.detail) return <EmptyState icon={<Users2 className="h-6 w-6" />} title="HOD access required" description="Available to Heads of Department, Principal and Admin." />;

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title={`HOD monitor — ${data.department}`} description="Chapter-wise syllabus tree with coverage tracking, lesson-plan detail and AI pacing suggestions for your department." />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* syllabus tree with coverage */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-indigo-500" />
            <h3 className="text-[14px] font-semibold text-slate-800">Syllabus tree &amp; coverage</h3>
          </div>
          <div className="max-h-[480px] overflow-y-auto learnx-scroll">
            {data.subjectRows.map((s: any, i: number) => (
              <div key={i} className="px-5 py-3 border-b border-slate-50">
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-slate-800">{s.grade} · {s.subject}</p>
                    <p className="text-[11px] text-slate-400">{s.delayed} delayed · {s.atRisk} at risk · plan {s.status}</p>
                  </div>
                  <div className="w-24"><PctBar pct={s.avgPct} /></div>
                  <span className="text-[12.5px] font-bold text-slate-700 tabular-nums">{s.avgPct}%</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {s.sections.map((sec: any, j: number) => (
                    <span key={j} className={cn("px-2 py-0.5 rounded-md text-[10.5px] font-semibold",
                      sec.atRisk ? "bg-orange-50 text-orange-700" : sec.delayed ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}>
                      {sec.section} {sec.pct}% ({sec.teacher?.split(" ")[0]})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5">
          {/* AI pacing */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
              <Timer className="h-4 w-4 text-orange-500" />
              <h3 className="text-[14px] font-semibold text-slate-800">AI pacing suggestions</h3>
            </div>
            <div className="max-h-[220px] overflow-y-auto learnx-scroll">
              {data.suggestions.slice(0, 12).map((s: any, i: number) => (
                <div key={i} className="px-5 py-2.5 border-b border-slate-50 last:border-0">
                  <p className="text-[12.5px] font-semibold text-slate-800">{s.grade}-{s.section} · {s.subject}</p>
                  <p className="text-[11.5px] text-slate-500 mt-0.5">{s.suggestion}</p>
                </div>
              ))}
              {data.suggestions.length === 0 && <p className="px-5 py-4 text-[13px] text-slate-400">Department is on track.</p>}
            </div>
          </div>

          {/* reflection review queue */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
              <FileText className="h-4 w-4 text-amber-500" />
              <h3 className="text-[14px] font-semibold text-slate-800">Teacher reflections awaiting review</h3>
              <span className="ml-auto text-[11px] font-bold text-amber-600 bg-amber-50 rounded-md px-1.5 py-0.5">{(queue?.rows || []).length}</span>
            </div>
            <div className="max-h-[280px] overflow-y-auto learnx-scroll">
              {(queue?.rows || []).map((r: any) => (
                <div key={r.id} className="px-5 py-3 border-b border-slate-50 last:border-0">
                  <div className="flex items-center gap-2">
                    <Avatar name={r.teacher || "?"} size={26} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[12.5px] font-semibold text-slate-800">{r.teacher} · {r.subject} · {r.section_label}</p>
                      <p className="text-[10.5px] text-slate-400">{r.lesson_title} · submitted {fmtDate(r.submitted_at)}</p>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[12px] text-slate-600 leading-relaxed">{r.content}</p>
                  <div className="mt-2 flex gap-2">
                    <input value={comment[r.id] || ""} onChange={(e) => setComment({ ...comment, [r.id]: e.target.value })}
                      placeholder="HOD review comment…" className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12px]" />
                    <button onClick={() => review.mutate({ id: r.id, text: comment[r.id] || "Reviewed — thank you for the detailed reflection." })}
                      disabled={review.isPending}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[12px] font-semibold hover:bg-emerald-700">Mark reviewed</button>
                  </div>
                </div>
              ))}
              {(queue?.rows || []).length === 0 && <p className="px-5 py-4 text-[13px] text-slate-400">No reflections awaiting review.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
