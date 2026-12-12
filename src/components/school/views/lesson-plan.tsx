"use client";
// AI Lesson Plan Generator (LearnX_Lesson_Plan_Guide.pdf): 7-step wizard
// (Board → Grade → Subject → Chapters → Configure → Generate → Preview & Save),
// versioned 5E plans, conversions, timetable links, reflection & HOD review.
// Placement: Academics > Lesson Planning.
import * as React from "react";
import {
  Hero, Panel, Button, Select, SearchInput, StatusChip, FeaturePill, Modal, Field, inputCls,
  LoadingSkeleton, EmptyState, Banner, KpiCard, useApi, TabBar, InlineLoader, ErrorState,
} from "@/components/school/shared";
import { DocPreview, DocPage, DocKV } from "@/components/school/doc-preview";
import { ShareDialog } from "@/components/school/share-dialog";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import {
  Sparkles, BookOpen, Layers, ListChecks, Settings2, Cpu, Eye, ChevronLeft, ChevronRight, Check,
  Pencil, FileQuestion, ClipboardList, FileCheck2, Home as HomeIcon, Presentation, FileDown,
  CalendarClock, Send, Save, RefreshCw, GraduationCap, Award, Clock, AlertCircle, Link2, BookMarked,
  Users, MessageSquareText, CheckCircle2, RotateCcw, ChevronDown, Lock,
} from "lucide-react";
import { PlanPreview, PlanLibrary, HodReviews } from "./lesson-plan-preview";

const STEPS = ["Board", "Grade", "Subject", "Chapters", "Configure", "Generate", "Preview & Save"];

export function LessonPlanningView({ prefillId, prefillTab }: { prefillId?: number; prefillTab?: string }) {
  const [tab, setTab] = React.useState(prefillTab || (prefillId ? "library" : "wizard"));
  const [openPlan, setOpenPlan] = React.useState<number | null>(prefillId ?? null);
  const user = useApp(s => s.user);
  const canReview = ["HOD", "Principal", "School Admin"].includes(user?.role || "");
  const plansQ = useApi<any>(tab === "library" ? "/api/academics/lp/plans" : null, [tab]);

  return (
    <div className="space-y-4">
      <Hero title="AI Lesson Plan Generator" subtitle="Seven-step 5E lesson plans · conversions · timetable links · HOD review" icon={Sparkles}
        action={<TabBar value={tab} onChange={setTab} tabs={[
          { key: "wizard", label: "Generate" },
          { key: "library", label: "My plans & library", count: plansQ.data?.plans?.length },
          ...(canReview ? [{ key: "reviews", label: "HOD reviews" }] : []),
        ]} />} />
      {tab === "wizard" && <WizardStep onGenerated={(id) => { setOpenPlan(id); setTab("library"); }} />}
      {tab === "library" && (openPlan
        ? <PlanPreview planId={openPlan} onBack={() => setOpenPlan(null)} />
        : <PlanLibrary plans={plansQ.data?.plans || []} loading={plansQ.loading} onOpen={id => setOpenPlan(id)} onNew={() => setTab("wizard")} />)}
      {tab === "reviews" && canReview && <HodReviews onChanged={() => plansQ.reload()} />}
    </div>
  );
}

/* ================================================================
 * THE 7-STEP WIZARD
 * ================================================================ */
function Stepper({ step }: { step: number }) {
  return (
    <div className="lx-scroll overflow-x-auto pb-1">
      <ol className="flex min-w-[720px] items-center gap-1">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const done = n < step, current = n === step;
          return (
            <React.Fragment key={label}>
              {i > 0 && <span className={cn("h-[3px] flex-1 rounded-full", n <= step ? "bg-emerald-400" : "bg-slate-200")} aria-hidden />}
              <li className="flex items-center gap-2">
                <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold transition-colors",
                  current ? "bg-[#253C9D] text-white shadow-[0_4px_10px_rgba(37,60,157,0.35)]" : done ? "bg-emerald-500 text-white" : "border-2 border-slate-200 bg-white text-slate-400")}>
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : n}
                </span>
                <span className={cn("whitespace-nowrap text-[12.5px]", current ? "font-bold text-[#101729]" : done ? "font-semibold text-emerald-700" : "font-medium text-slate-400")}>{label}</span>
              </li>
            </React.Fragment>
          );
        })}
      </ol>
    </div>
  );
}

function WizardStep({ onGenerated }: { onGenerated: (id: number) => void }) {
  const [step, setStep] = React.useState(1);
  const [board, setBoard] = React.useState<string>("");
  const boardsQ = useApi<any>("/api/academics/lp/boards");
  const gradesQ = useApi<any>("/api/academics/grades");
  const [gradeId, setGradeId] = React.useState<number | null>(null);
  const [subjectId, setSubjectId] = React.useState<number | null>(null);
  const [chapter, setChapter] = React.useState<string | null>(null);
  const [topics, setTopics] = React.useState<Set<number>>(new Set());
  const [cfg, setCfg] = React.useState({ difficulty: "Medium - grade-level", periods: 5, period_minutes: 10, language: "English", slides: 8, images: true });
  const [expanded, setExpanded] = React.useState<number | null>(null);
  const [generating, setGenerating] = React.useState(false);
  const [genError, setGenError] = React.useState<string | null>(null);

  const boards = boardsQ.data?.boards || [];
  const grades = (gradesQ.data?.grades || []).filter((g: any) => board === "CBSE");
  const chaptersQ = useApi<any>(gradeId && subjectId ? `/api/academics/lp/chapters?grade_id=${gradeId}&subject_id=${subjectId}` : null, [gradeId, subjectId]);
  const chapters = chaptersQ.data?.chapters || [];
  const sectionsQ = useApi<any>(gradeId ? "/api/academics/sections" : null, [gradeId]);
  const gradeSubjects = React.useMemo(() => {
    const sec = (sectionsQ.data?.sections || []).find((s: any) => s.grade_id === gradeId);
    return sec ? null : null;
  }, [sectionsQ.data, gradeId]);
  const [gsList, setGsList] = React.useState<any[]>([]);
  React.useEffect(() => {
    setGsList([]);
    if (!gradeId) return;
    const sec = (sectionsQ.data?.sections || []).find((s: any) => s.grade_id === gradeId);
    if (sec) void api<any>(`/api/academics/sections/${sec.id}`).then(d => setGsList(d?.subjects || [])).catch(() => { });
  }, [gradeId, sectionsQ.data]);
  const subjects = gsList.filter((s: any) => s.id);

  const selectedTopics = chapters.find(c => c.chapter === chapter)?.topics.filter((t: any) => topics.has(t.id)) || [];
  const selectedSubtopics = selectedTopics.map((t: any) => t.title);

  // Board integrity check state
  const integrity = (() => {
    if (!board) return { state: "idle" as const, text: "Select a board + grade + subject to run the assertion." };
    const b = boards.find((x: any) => x.code === board);
    if (!b?.available) return { state: "fail" as const, text: `${b?.label} has no curriculum mapped at Silver Oak High School — generation is blocked to prevent cross-board contamination. Select CBSE (NCERT), the school's configured board.` };
    if (!gradeId || !subjectId) return { state: "partial" as const, text: "Board matched. Pick a grade and subject to finish the integrity check." };
    const sub = subjects.find((s: any) => s.id === subjectId);
    return {
      state: "pass" as const,
      text: `Matched — ${b.label} · ${grades.find((g: any) => g.id === gradeId)?.name} · ${sub?.name}. Curriculum source: ${b.source}. Chapter rows: ${chapters.length}. No cross-board contamination.`,
    };
  })();

  const canNext = (() => {
    if (step === 1) return !!board && boards.find((b: any) => b.code === board)?.available;
    if (step === 2) return !!gradeId;
    if (step === 3) return !!subjectId;
    if (step === 4) return !!chapter && topics.size > 0;
    if (step === 5) return true;
    return true;
  })();

  const changeBoard = (code: string) => { setBoard(code); setGradeId(null); setSubjectId(null); setChapter(null); setTopics(new Set()); };
  const changeGrade = (id: number) => { setGradeId(id); setSubjectId(null); setChapter(null); setTopics(new Set()); };
  const changeSubject = (id: number) => { setSubjectId(id); setChapter(null); setTopics(new Set()); };

  const generate = async () => {
    setGenerating(true); setGenError(null);
    try {
      const r = await api<{ id: number }>("/api/academics/lp/generate", {
        method: "POST",
        body: JSON.stringify({ board_code: board, grade_id: gradeId, subject_id: subjectId, chapter, subtopics: selectedSubtopics, ...cfg }),
      });
      onGenerated(r.id);
    } catch (e: any) {
      setGenError(e.message || "Generation failed");
    } finally { setGenerating(false); }
  };

  const stepBadge = <span className="inline-flex items-center rounded-full bg-[#EEF1FF] px-2.5 py-1 text-[11px] font-bold text-[#253C9D]">Step {step} / 7</span>;

  return (
    <div className="space-y-4">
      {/* Wizard hero */}
      <div className="relative overflow-hidden rounded-[20px] border border-[#C9D0E8] bg-gradient-to-r from-[#E0E3F2] to-[#E5E8F5] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <div className="flex h-[46px] w-[46px] items-center justify-center rounded-[14px] bg-gradient-to-br from-[#253C9D] to-[#203384] text-white shadow-[0_6px_14px_rgba(37,58,157,0.30)]"><Sparkles className="h-[21px] w-[21px]" /></div>
            <div>
              <h1 className="text-[21px] font-bold tracking-tight text-[#101729]">Lesson Plan Generator — Wizard</h1>
              <p className="mt-0.5 text-[13px] text-[#667388]">Structured 5E plan with teacher-ready explanations, board-work, worked examples and differentiation.</p>
            </div>
          </div>
          {stepBadge}
        </div>
        <div className="mt-4"><Stepper step={step} /></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Panel>
          {/* STEP 1 — Board */}
          {step === 1 && (
            <div>
              <StepHead n={1} title="Select board" required />
              <div className="grid gap-3 sm:grid-cols-2">
                {(boardsQ.loading ? [] : boards).map((b: any) => (
                  <button key={b.code} onClick={() => b.available && changeBoard(b.code)} disabled={!b.available}
                    className={cn("rounded-2xl border p-4 text-left transition-all",
                      board === b.code ? "border-[#3048B8] bg-[#EEF2FF] shadow-[0_6px_18px_rgba(48,72,184,0.15)]" : "border-lx-border bg-white hover:border-[#B9C8EA] hover:shadow-[0_6px_18px_rgba(23,43,85,0.08)]",
                      !b.available && "cursor-not-allowed opacity-55")}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14.5px] font-bold text-lx-navy">{b.label}</span>
                      {b.school_board ? <FeaturePill kind="NEW" /> : !b.available ? <StatusChip status="Locked" /> : null}
                    </div>
                    <div className="mt-1 text-[12px] text-slate-500">{b.note}</div>
                    <div className="mt-2 text-[11px] font-medium text-slate-400">{b.source}</div>
                  </button>
                ))}
                {boardsQ.loading && <LoadingSkeleton rows={3} />}
              </div>
            </div>
          )}
          {/* STEP 2 — Grade */}
          {step === 2 && (
            <div>
              <StepHead n={2} title="Select grade" required hint={`Grades configured for ${boards.find((b: any) => b.code === board)?.label}`} />
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
                {grades.map((g: any) => (
                  <button key={g.id} onClick={() => changeGrade(g.id)}
                    className={cn("rounded-xl border px-2 py-4 text-center transition-all",
                      gradeId === g.id ? "border-[#4F46E5] bg-[#E0E7FF] shadow-[0_4px_14px_rgba(79,70,229,0.18)]" : "border-lx-border bg-white hover:border-[#B9C8EA]")}>
                    <span className={cn("text-[14px] font-bold", gradeId === g.id ? "text-[#312E81]" : "text-lx-navy")}>{g.name}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">{g.sections} sections</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {/* STEP 3 — Subject */}
          {step === 3 && (
            <div>
              <StepHead n={3} title="Select subject" required hint="Only subjects offered for this grade — board-filtered" />
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {subjects.map((s: any) => (
                  <button key={s.id} onClick={() => changeSubject(s.id)}
                    className={cn("flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-all",
                      subjectId === s.id ? "border-[#4F46E5] bg-[#E0E7FF]" : "border-lx-border bg-white hover:border-[#B9C8EA]")}>
                    <span>
                      <span className={cn("block text-[13.5px] font-semibold", subjectId === s.id ? "text-[#312E81]" : "text-lx-navy")}>{s.name}</span>
                      <span className="block text-[11px] text-slate-400">{s.category} · {s.weekly_periods || "—"} periods/week</span>
                    </span>
                    {subjectId === s.id && <CheckCircle2 className="h-4 w-4 text-[#4F46E5]" />}
                  </button>
                ))}
                {!subjects.length && <div className="col-span-full"><LoadingSkeleton rows={2} /></div>}
              </div>
            </div>
          )}
          {/* STEP 4 — Chapters */}
          {step === 4 && (
            <div>
              <StepHead n={4} title="Select chapters & subtopics" required hint="Expand a chapter and tick the subtopics this lesson covers" />
              {chaptersQ.loading ? <LoadingSkeleton rows={4} /> : (
                <div className="space-y-2">
                  {chapters.map((c: any) => {
                    const open = expanded === c.id;
                    const selCount = c.topics.filter((t: any) => topics.has(t.id)).length;
                    const chapterSel = chapter === c.chapter;
                    return (
                      <div key={c.id} className={cn("overflow-hidden rounded-xl border transition-all", chapterSel ? "border-[#3048B8] shadow-[0_4px_14px_rgba(48,72,184,0.10)]" : "border-lx-border")}>
                        <div className="flex items-center gap-3 bg-slate-50/70 px-3.5 py-2.5">
                          <input type="checkbox" aria-label={`Chapter ${c.chapter}`} checked={chapterSel}
                            onChange={() => { changeSubject(subjectId!); setChapter(c.chapter); setTopics(new Set()); setExpanded(c.id); }}
                            className="h-4 w-4 accent-[#3048B8]" onClick={e => e.stopPropagation()} />
                          <button className="flex flex-1 items-center justify-between gap-2 text-left" onClick={() => setExpanded(open ? null : c.id)}>
                            <span className="text-[13.5px] font-semibold text-lx-navy">{c.chapter}</span>
                            <span className="flex items-center gap-1.5">
                              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-px text-[10.5px] font-semibold text-emerald-700">Active</span>
                              <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-px text-[10.5px] font-semibold text-blue-700">{c.marks} marks</span>
                              <ChevronDown className={cn("h-4 w-4 text-slate-400 transition-transform", open && "rotate-180")} />
                            </span>
                          </button>
                        </div>
                        {open && (
                          <div>
                            <div className="border-b border-lx-border/60 bg-[#F7F9FC] px-3.5 py-1.5 text-[11px] text-slate-500">
                              Source: {c.source} · verified {c.verified_at} · {c.term} {selCount > 0 && <span className="ml-1 font-semibold text-[#3048B8]">· {selCount} subtopic{selCount > 1 ? "s" : ""} selected</span>}
                            </div>
                            <div className="divide-y divide-lx-border/50">
                              {c.topics.map((t: any) => {
                                const on = topics.has(t.id);
                                return (
                                  <label key={t.id} className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 hover:bg-lx-soft/50">
                                    <input type="checkbox" checked={on} className="h-4 w-4 accent-[#3048B8]"
                                      onChange={() => { if (!chapterSel) { setChapter(c.chapter); } setTopics(prev => { const n = new Set(prev); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; }); }} />
                                    <span className="flex-1 text-[12.5px] font-medium text-lx-navy">{t.title}</span>
                                    <span className="text-[11px] text-slate-400">{t.planned_periods} periods</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {/* STEP 5 — Configure */}
          {step === 5 && (
            <div>
              <StepHead n={5} title="Configure generation" hint="Keep it light — difficulty plus the lesson's time budget" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Difficulty">
                  <select value={cfg.difficulty} onChange={e => setCfg({ ...cfg, difficulty: e.target.value })} className={inputCls}>
                    <option>Easy - below grade level</option>
                    <option>Medium - grade-level</option>
                    <option>Hard - extension</option>
                  </select>
                </Field>
                <Field label="Language">
                  <select value={cfg.language} onChange={e => setCfg({ ...cfg, language: e.target.value })} className={inputCls}>
                    <option>English</option><option>Hindi</option><option>Bilingual</option>
                  </select>
                </Field>
                <Field label="Number of periods" hint="The 5E blocks split this total">
                  <input type="number" min={1} max={10} value={cfg.periods} onChange={e => setCfg({ ...cfg, periods: Math.max(1, Math.min(10, Number(e.target.value) || 5)) })} className={inputCls} />
                </Field>
                <Field label="Minutes per period">
                  <input type="number" min={5} max={60} step={5} value={cfg.period_minutes} onChange={e => setCfg({ ...cfg, period_minutes: Math.max(5, Math.min(60, Number(e.target.value) || 10)) })} className={inputCls} />
                </Field>
                <Field label="Slide count (PPT conversion)">
                  <input type="number" min={5} max={16} value={cfg.slides} onChange={e => setCfg({ ...cfg, slides: Math.max(5, Math.min(16, Number(e.target.value) || 8)) })} className={inputCls} />
                </Field>
                <Field label="Images in slides">
                  <label className="mt-2 flex cursor-pointer items-center gap-2 text-[12.5px] text-lx-navy">
                    <input type="checkbox" checked={cfg.images} onChange={e => setCfg({ ...cfg, images: e.target.checked })} className="h-4 w-4 accent-[#3048B8]" />
                    Include diagram placeholders in the deck
                  </label>
                </Field>
              </div>
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[12.5px] text-blue-900">
                Lesson time budget: <b>{cfg.periods} × {cfg.period_minutes} = {cfg.periods * cfg.period_minutes} minutes</b> — split across the five 5E blocks and used for timetable matching.
              </div>
            </div>
          )}
          {/* STEP 6 — Generate */}
          {step === 6 && (
            <div>
              <StepHead n={6} title="Generate lesson plan" hint="Review the context, then run the structured generator" />
              <div className="grid gap-2 rounded-xl border border-lx-border bg-lx-soft/50 p-4 sm:grid-cols-2">
                <SummaryKV k="Board" v={boards.find((b: any) => b.code === board)?.label} />
                <SummaryKV k="Grade" v={grades.find((g: any) => g.id === gradeId)?.name} />
                <SummaryKV k="Subject" v={subjects.find((s: any) => s.id === subjectId)?.name} />
                <SummaryKV k="Chapter" v={chapter} />
                <SummaryKV k="Subtopics" v={`${topics.size} selected`} />
                <SummaryKV k="Difficulty" v={cfg.difficulty} />
                <SummaryKV k="Time budget" v={`${cfg.periods} periods × ${cfg.period_minutes} min`} />
                <SummaryKV k="Slides" v={`${cfg.slides} · ${cfg.images ? "with diagrams" : "text only"}`} />
              </div>
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900">
                <b>Generation takes a moment.</b> The structured composer builds objectives, five 5E blocks with teacher scripts, worked examples, questions and differentiation — every card stays editable afterwards.
              </div>
              {genError && <div className="mt-3"><Banner tone="danger" title="Generation failed">{genError}</Banner></div>}
              <div className="mt-4 flex justify-center">
                <Button size="md" icon={generating ? RefreshCw : Cpu} disabled={generating} onClick={generate}>
                  {generating ? "Generating…" : "Generate Lesson Plan"}
                </Button>
              </div>
              {generating && (
                <div className="mt-4 space-y-2">
                  <div className="h-2.5 w-full animate-pulse overflow-hidden rounded-full bg-slate-200">
                    <div className="h-full w-1/2 animate-[lxslide_1.2s_ease-in-out_infinite] rounded-full bg-amber-400" />
                  </div>
                  <p className="text-center text-[12px] text-slate-500">Composing the 5E structure from the school's verified curriculum rows…</p>
                </div>
              )}
            </div>
          )}
          {/* STEP 7 — Preview & Save is rendered by PlanPreview after generation */}
          {step === 7 && null}

          {/* Wizard footer */}
          <div className="mt-5 flex items-center justify-between border-t border-lx-border/70 pt-4">
            <Button variant="outline" icon={ChevronLeft} disabled={step <= 1 || generating} onClick={() => setStep(s => Math.max(1, s - 1))}>Back</Button>
            <span className="text-[11.5px] text-slate-400">Selections are kept when you go back</span>
            {step < 6 && <Button disabled={!canNext} onClick={() => setStep(s => Math.min(7, s + 1))}>Next Step <ChevronRight className="h-4 w-4" /></Button>}
          </div>
        </Panel>

        {/* Board integrity panel */}
        <Panel title="Board integrity check" subtitle="Assertion runs as you select">
          <div className={cn("rounded-xl border px-3.5 py-3 text-[12.5px] leading-relaxed",
            integrity.state === "pass" ? "border-emerald-200 bg-emerald-50 text-emerald-900" :
              integrity.state === "fail" ? "border-red-200 bg-red-50 text-red-800" :
                integrity.state === "partial" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-lx-border bg-lx-soft text-lx-ink")}>
            {integrity.state === "pass" && <CheckCircle2 className="mb-1 h-4 w-4 text-emerald-600" />}
            {integrity.state === "fail" && <AlertCircle className="mb-1 h-4 w-4 text-red-500" />}
            {integrity.text}
          </div>
          <div className="mt-3 space-y-1.5 text-[11.5px] text-slate-500">
            <DocLine label="Selected board" value={board ? (boards.find((b: any) => b.code === board)?.label || "—") : "—"} ok={!!board && boards.find((b: any) => b.code === board)?.available} />
            <DocLine label="Curriculum record" value={board === "CBSE" ? "CBSE · NCERT 2026-27" : "not mapped"} ok={board === "CBSE"} />
            <DocLine label="Grade" value={gradeId ? (grades.find((g: any) => g.id === gradeId)?.name || "—") : "—"} ok={!!gradeId} />
            <DocLine label="Subject" value={subjectId ? (subjects.find((s: any) => s.id === subjectId)?.name || "—") : "—"} ok={!!subjectId} />
            <DocLine label="Chapter rows" value={String(chapters.length || "—")} ok={chapters.length > 0} />
            <DocLine label="Cross-board contamination" value={board === "CBSE" ? "none" : "blocked"} ok={board === "CBSE"} />
          </div>
        </Panel>
      </div>
    </div>
  );
}

function StepHead({ n, title, required, hint }: { n: number; title: string; required?: boolean; hint?: string }) {
  return (
    <div className="mb-3.5">
      <h2 className="text-[15px] font-bold uppercase tracking-wide text-[#101729]">{title}{required && <span className="ml-1.5 rounded bg-[#EEF1FF] px-1.5 py-0.5 align-middle text-[10px] font-bold tracking-normal text-[#253C9D]">REQUIRED</span>}</h2>
      {hint && <p className="mt-0.5 text-[12.5px] text-slate-500">{hint}</p>}
    </div>
  );
}
function SummaryKV({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-b border-lx-border/50 py-1.5 last:border-0"><span className="text-[12px] text-slate-500">{k}</span><span className="text-[12.5px] font-semibold text-lx-navy">{v || "—"}</span></div>;
}
function DocLine({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <span className={cn("font-medium", ok ? "text-emerald-600" : "text-slate-400")}>{ok ? "✓ " : ""}{value}</span>
    </div>
  );
}
