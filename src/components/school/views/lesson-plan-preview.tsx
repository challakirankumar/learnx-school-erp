"use client";
// Lesson Plan Preview (LearnX_Lesson_Plan_Guide.pdf §9-14): hero with AI badge and
// 5×5E chip, "Convert this lesson plan into" toolbar, metadata chips, title card,
// editable content cards (objectives / criteria / materials / five 5E session cards /
// homework / assessment), timetable linking, sharing, and Reflection & HOD review.
import * as React from "react";
import {
  Panel, Button, Select, StatusChip, FeaturePill, Modal, Field, inputCls, LoadingSkeleton,
  EmptyState, Banner, useApi, InlineLoader, GoTo,
} from "@/components/school/shared";
import { DocPreview, DocPage } from "@/components/school/doc-preview";
import { Presenter, DeckPanel, type Slide } from "./lesson-slides";
import { PAPER_CSS, paperBody, printBundle } from "@/components/school/paper-studio/render";
import { printDocumentHtml } from "@/lib/school/print";
import { ShareDialog } from "@/components/school/share-dialog";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import {
  Sparkles, Pencil, FileQuestion, ClipboardList, FileCheck2, Home as HomeIcon, Presentation,
  FileDown, CalendarClock, Send, Save, RefreshCw, Link2, Check, CheckCircle2, AlertCircle,
  ChevronRight, Target, Package, BookOpen, Clock, ClipboardCheck, MessageSquareText, ArrowLeft,
  GraduationCap, PenLine, ListChecks, X, Loader2, Maximize2, Lightbulb, TriangleAlert, Globe2, Eye, EyeOff, Printer, ExternalLink, Users, UserRound,
} from "lucide-react";

type PQ = { question: string; options?: string[] | null; answer?: string; type?: string; difficulty?: string; marks?: number; origin?: string; figure?: string | null; sub?: { text: string; answer: string }[] | null };
type Block = {
  period?: number; role?: string; teacher_does?: string[]; students_do?: string[]; practice?: PQ[]; figure?: { svg: string; caption?: string } | null;
  check?: { technique: string; question?: string; options?: string[] | null; answer?: string } | null;
  phase: string; title: string; duration_minutes: number; say_aloud: string; analogy: string;
  board_work: string; worked_examples: { question: string; steps: string[]; answer: string }[];
  discussion_questions: { question: string; expected: string }[];
  textbook_reference: string; differentiation: { support: string; extension: string };
};
type PlanContent = {
  title: string; board: string; grade: string; subject: string; chapter: string; subtopics: string[];
  academic_year: string; learning_objectives: string[]; success_criteria: string[]; materials_required: string[];
  blocks: Block[]; total_minutes: number;
  homework: { task: string; estimated_minutes: number; format: string; items?: PQ[] };
  assessment_for_learning: { strategy: string; exit_ticket: string[]; exit_answers?: string[] };
  version?: number; periods?: { n: number; focus: string; topics: string[]; minutes: number; objective: string }[]; periods_count?: number; period_minutes?: number;
  level_label?: string; approach_label?: string; key_vocabulary?: { term: string; meaning: string }[]; real_life?: string[]; key_ideas?: string[]; board_summary?: string[]; sources?: string[]; prior_knowledge?: string[];
  misconceptions: string[];
  generation: { engine: string; mode: string; note: string; generated_at: string; provenance: { source: string; board_integrity: string } };
};

/* ================================================================
 * PLAN PREVIEW
 * ================================================================ */
export function PlanPreview({ planId, onBack }: { planId: number; onBack: () => void }) {
  const user = useApp(s => s.user);
  const Q = useApi<any>(`/api/academics/lp/plans/${planId}`, [planId]);
  const [content, setContent] = React.useState<PlanContent | null>(null);
  const [versionId, setVersionId] = React.useState<number | null>(null);
  const [editCard, setEditCard] = React.useState<string | null>(null);
  const [editBlock, setEditBlock] = React.useState<number | null>(null);
  const [convert, setConvert] = React.useState<string | null>(null);
  const [doc, setDoc] = React.useState<{ title: string; meta: string[]; pages: React.ReactNode[] } | null>(null);
  const [ttOpen, setTtOpen] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [reflOpen, setReflOpen] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);
  const [savingLib, setSavingLib] = React.useState(false);
  const [present, setPresent] = React.useState<{ deck: Slide[]; meta: any } | null>(null);
  const [result, setResult] = React.useState<{ type: string; content: any } | null>(null);
  const [showAns, setShowAns] = React.useState(false);
  const navigate = useApp(s => s.navigate);

  React.useEffect(() => {
    if (Q.data?.content) { setContent(Q.data.content); setVersionId(Q.data.version_id); }
  }, [Q.data]);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 4200); };
  if (Q.loading && !content) return <LoadingSkeleton rows={6} />;
  if (Q.error) return <EmptyState title="Plan not found" description={Q.error} action={<Button variant="outline" onClick={onBack}>Back to library</Button>} />;
  if (!content) return null;
  const p = Q.data;

  const save = async (patch: any, section: string) => {
    try {
      const r = await api<{ content: PlanContent; version_id: number }>(`/api/academics/lp/plans/${planId}`, { method: "PATCH", body: JSON.stringify({ ...patch, section }) });
      setContent(r.content); setVersionId(r.version_id);
      flash("Saved — a new plan version was recorded."); Q.reload();
    } catch (e: any) { flash(`Save failed: ${e.message}`); }
  };
  const saveLibrary = async () => {
    setSavingLib(true);
    try { const r = await api<{ already?: boolean }>(`/api/academics/lp/plans/${planId}/save-library`, { method: "POST" }); flash(r.already ? "Already in the library." : "Saved to the Lesson Plan Library."); Q.reload(); }
    catch (e: any) { flash(`Save failed: ${e.message}`); } finally { setSavingLib(false); }
  };
  const downloadPdf = () => setDoc(lessonPlanDoc(p, content));
  const presentNow = async () => {
    try { const d = await api<any>(`/api/academics/lp/plans/${planId}/deck`); setPresent({ deck: d.deck, meta: { school: d.school, grade: d.grade, subject: d.subject, plan_title: d.plan_title } }); }
    catch (e: any) { flash(`Could not open slides: ${e.message}`); }
  };
  const v2 = (content.version || 0) >= 2;
  const byPeriod = (content.periods?.length ? content.periods : [{ n: 0, focus: "", topics: [], minutes: content.total_minutes, objective: "" }]).map(pd => ({ pd, blocks: content.blocks.map((b, i) => ({ b, i })).filter(({ b }) => !pd.n || b.period === pd.n) }));

  return (
    <div className="space-y-4">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-[20px] border border-[#C9D0E8] bg-gradient-to-r from-[#E0E3F2] to-[#E5E8F5] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-[#253C9D] to-[#203384] text-white shadow-[0_6px_14px_rgba(37,58,157,0.30)]"><Sparkles className="h-[21px] w-[21px]" /></div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-[21px] font-bold tracking-tight text-[#101729]">Lesson Plan Preview</h1>
                <FeaturePill kind="AI" />
                <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-px text-[10.5px] font-semibold text-lx-ai">{v2 ? `${content.periods_count} period${(content.periods_count || 1) > 1 ? "s" : ""} · ${content.approach_label}` : `${content.blocks.length} × 5E blocks`}</span>
                {p.in_library && <StatusChip status="Saved" />}
              </div>
              <p className="mt-1 text-[12.5px] text-[#667388]">Teach straight from it: what to say and draw, worked examples, practice and exit questions with answers, common mistakes, support and stretch. Every card is editable.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" icon={Maximize2} onClick={presentNow}>Present on smart board</Button>
            <Button icon={savingLib ? Loader2 : Save} disabled={savingLib} onClick={saveLibrary}>Save to Library</Button>
          </div>
        </div>
      </div>

      {toast && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[12.5px] font-medium text-emerald-800">{toast}</div>}

      {/* CONVERT THIS LESSON PLAN INTO */}
      <Panel>
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Convert this lesson plan into</div>
        <p className="mt-0.5 text-[12px] text-slate-500">Each conversion is pre-filled from this exact plan version — {p.subject_name} · {p.grade_name} · {p.chapter}.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { k: "QUESTION_PAPER", label: "Question Paper", icon: FileQuestion },
            { k: "WORKSHEET", label: "Worksheet", icon: ClipboardList },
            { k: "ASSESSMENT", label: "Assessment", icon: FileCheck2 },
            { k: "HOMEWORK", label: "Homework", icon: HomeIcon },
            { k: "PPT", label: "PPT Slides", icon: Presentation },
            { k: "PDF", label: "Download PDF", icon: FileDown },
            { k: "EDIT", label: "Edit", icon: Pencil },
          ].map(({ k, label, icon: Icon }) => (
            <button key={k} onClick={() => k === "PDF" ? downloadPdf() : k === "EDIT" ? setEditBlock(0) : setConvert(k)}
              className="inline-flex items-center gap-1.5 rounded-full border border-lx-border bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-lx-navy shadow-sm transition-all hover:-translate-y-px hover:border-[#B9C8EA] hover:bg-lx-soft hover:shadow-[0_4px_12px_rgba(23,43,85,0.10)]">
              <Icon className="h-3.5 w-3.5 text-lx-primary" />{label}
            </button>
          ))}
        </div>
        <div className="mt-2">
          <button onClick={() => setTtOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200 bg-cyan-50 px-3.5 py-1.5 text-[12.5px] font-semibold text-cyan-700 shadow-sm transition-all hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(6,182,212,0.15)]">
            <CalendarClock className="h-3.5 w-3.5" />Link to Timetable{p.links?.length ? ` (${p.links.length} linked)` : ""}
          </button>
        </div>
      </Panel>

      {/* Metadata chips */}
      <div className="flex flex-wrap items-center gap-2">
        {[content.board, content.grade, content.subject, content.chapter, `${p.periods} periods · ${p.period_minutes} min each`, content.level_label].filter(Boolean).map((m, i) => (
          <span key={i} className="rounded-full border border-lx-border bg-white px-3 py-1 text-[11.5px] font-medium text-lx-ink shadow-sm">{m}</span>
        ))}
      </div>

      {/* Title card */}
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-bold text-lx-navy">{content.title}</h2>
              <StatusChip status={p.status === "Saved" ? "Saved" : "AI-generated"} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-500">
              <span>Generated {String(content.generation.generated_at).slice(0, 16).replace("T", " ")}</span>
              <span>Last edited {p.updated_at}</span>
              <span>AY {content.academic_year}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {content.subtopics.map((s, i) => (
                <span key={i} className="rounded-md border border-lx-border bg-lx-soft px-2 py-0.5 text-[11px] font-medium text-lx-primary">{s}</span>
              ))}
            </div>
          </div>
          <Button variant="outline" size="sm" icon={Pencil} onClick={() => setEditCard("title")}>Edit</Button>
        </div>
        <div className="mt-2.5 rounded-lg border border-violet-200 bg-violet-50/60 px-3 py-2 text-[11.5px] text-violet-800">
          {content.generation.engine} · {content.generation.mode} — {content.generation.note}
        </div>
      </Panel>

      {/* Objectives / Criteria / Materials */}
      <div className="grid gap-4 lg:grid-cols-3">
        <EditableCard title="Learning Objectives" icon={Target} onEdit={() => setEditCard("objectives")}>
          <ul className="space-y-1.5">
            {content.learning_objectives.map((o, i) => (
              <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-lx-ink">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" strokeWidth={3} />{o}
              </li>
            ))}
          </ul>
        </EditableCard>
        <EditableCard title="Success Criteria" icon={CheckCircle2} onEdit={() => setEditCard("criteria")}>
          <ul className="space-y-1.5">
            {content.success_criteria.map((o, i) => (
              <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-lx-ink">
                <Target className="mt-0.5 h-4 w-4 shrink-0 text-lx-primary" />{o}
              </li>
            ))}
          </ul>
        </EditableCard>
        <EditableCard title="Materials Required" icon={Package} onEdit={() => setEditCard("materials")}>
          <div className="flex flex-wrap gap-1.5">
            {content.materials_required.map((m, i) => (
              <span key={i} className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11.5px] font-medium text-amber-800">{m}</span>
            ))}
          </div>
        </EditableCard>
      </div>

      {/* Key words, common mistakes, real life */}
      {v2 && (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="rounded-2xl border border-lx-border bg-white p-4">
            <div className="mb-2.5 flex items-center gap-2"><BookOpen className="h-4 w-4 text-lx-primary" /><h3 className="text-[13.5px] font-semibold text-lx-navy">Key words</h3></div>
            {content.key_vocabulary?.length ? <dl className="space-y-1.5">{content.key_vocabulary.slice(0, 8).map((v, i) => <div key={i} className="text-[12.5px] leading-relaxed"><dt className="inline font-semibold text-lx-navy">{v.term}</dt> <dd className="inline text-lx-ink">— {v.meaning}</dd></div>)}</dl> : <p className="text-[12px] text-slate-500">Note new words from the text on the board as they come up while reading.</p>}
          </section>
          <section className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
            <div className="mb-2.5 flex items-center gap-2"><TriangleAlert className="h-4 w-4 text-rose-600" /><h3 className="text-[13.5px] font-semibold text-rose-900">Common mistakes to watch for</h3></div>
            {content.misconceptions?.length ? <ul className="space-y-2">{content.misconceptions.slice(0, 5).map((m, i) => { const [w, f] = m.split(" → "); return <li key={i} className="text-[12px] leading-relaxed"><span className="text-rose-800">✗ {w}</span>{f && <span className="block text-emerald-800">✓ {f}</span>}</li>; })}</ul> : <p className="text-[12px] text-slate-500">—</p>}
          </section>
          <section className="rounded-2xl border border-cyan-200 bg-cyan-50/40 p-4">
            <div className="mb-2.5 flex items-center gap-2"><Globe2 className="h-4 w-4 text-cyan-700" /><h3 className="text-[13.5px] font-semibold text-cyan-900">Real-life connections</h3></div>
            <ul className="space-y-1.5">{(content.real_life || []).map((x, i) => <li key={i} className="text-[12px] leading-relaxed text-cyan-950">• {x}</li>)}</ul>
            {!!content.prior_knowledge?.length && <div className="mt-3 border-t border-cyan-200 pt-2 text-[11.5px] text-cyan-900"><b>Prior knowledge:</b> {content.prior_knowledge.join(" · ")}</div>}
          </section>
        </div>
      )}

      {/* Period-by-period plan */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-lx-navy">{v2 ? "Period-by-period plan" : "Lesson blocks"}</h2>
        <button onClick={() => setShowAns(a => !a)} className="inline-flex items-center gap-1.5 rounded-full border border-lx-border bg-white px-3 py-1 text-[12px] font-semibold text-lx-navy">{showAns ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{showAns ? "Hide answers" : "Show answers"}</button>
      </div>
      <div className="space-y-5">
        {byPeriod.map(({ pd, blocks }) => (
          <div key={pd.n} className="space-y-3">
            {pd.n > 0 && (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-gradient-to-r from-[#1E2A78] to-[#3048B8] px-4 py-3 text-white" data-testid="lp-period">
                <span className="rounded-lg bg-white/15 px-2.5 py-1 text-[12px] font-bold">Period {pd.n}</span>
                <span className="text-[14px] font-semibold">{pd.focus}</span>
                <span className="ml-auto text-[12px] text-white/80"><Clock className="mr-1 inline h-3.5 w-3.5" />{pd.minutes} min</span>
                {/* timeline of the stages */}
                <div className="flex w-full overflow-hidden rounded-full bg-white/10 text-[10px] font-semibold">
                  {blocks.map(({ b }, k) => <div key={k} className={cn("truncate px-2 py-1 text-center", k % 2 ? "bg-white/10" : "bg-white/20")} style={{ width: `${(b.duration_minutes / pd.minutes) * 100}%` }} title={`${b.phase} · ${b.duration_minutes} min`}>{b.duration_minutes}′ {b.phase.split(" ")[0]}</div>)}
                </div>
              </div>
            )}
            {blocks.map(({ b, i }) => <BlockCard key={i} b={b} showAns={showAns} onEdit={() => setEditBlock(i)} />)}
          </div>
        ))}
      </div>

      {/* Homework / Assessment */}
      <div className="grid gap-4 lg:grid-cols-2">
        <EditableCard title="Homework Assignment" icon={HomeIcon} onEdit={() => setEditCard("homework")}>
          <p className="text-[12.5px] leading-relaxed text-lx-ink">{content.homework.task}</p>
          {!!content.homework.items?.length && <ol className="mt-2 space-y-1.5 pl-4" style={{ listStyle: "decimal" }}>{content.homework.items.map((q, i) => <li key={i} className="text-[12px] text-lx-ink"><span className="whitespace-pre-line">{q.question}</span>{showAns && q.answer && <span className="block text-emerald-700">✓ {q.answer}</span>}</li>)}</ol>}
          <div className="mt-2 flex gap-2">
            <StatusChip status="Draft" />
            <span className="rounded-full border border-lx-border bg-white px-2.5 py-0.5 text-[11px] font-medium text-lx-ink">≈ {content.homework.estimated_minutes} min · {content.homework.format}</span>
          </div>
        </EditableCard>
        <EditableCard title="Assessment for Learning" icon={ClipboardCheck} onEdit={() => setEditCard("assessment")}>
          <p className="text-[12.5px] leading-relaxed text-lx-ink">{content.assessment_for_learning.strategy}</p>
          <ul className="mt-2 space-y-1">
            {content.assessment_for_learning.exit_ticket.map((q, i) => (
              <li key={i} className="text-[12px] text-lx-ink"><span className="font-semibold text-lx-primary">Exit ticket {i + 1}:</span> {q}{showAns && content.assessment_for_learning.exit_answers?.[i] && <span className="block text-emerald-700">✓ {content.assessment_for_learning.exit_answers[i]}</span>}</li>
            ))}
          </ul>
        </EditableCard>
      </div>

      {/* Bottom: Link to My Timetable + Send to Teachers + Save + Reflection */}
      <Panel title="Link to My Timetable">
        <p className="text-[12.5px] text-lx-ink">
          This plan runs <b>{p.periods * p.period_minutes} minutes</b>. Suggested slots below are the {p.subject_name} periods of every {p.grade_name} section — the teacher of the chosen period gets a portal alert, and the plan appears on that period in the timetable.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button icon={CalendarClock} onClick={() => setTtOpen(true)}>Choose slot & link</Button>
          {p.links?.length > 0 && <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[12px] font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />{p.links.length} timetable link{p.links.length > 1 ? "s" : ""} — {p.links.map((l: any) => `${l.grade} ${l.section} ${l.day} P${l.period}`).join(" · ")}
          </span>}
        </div>
      </Panel>

      <Panel title="Send to Teachers">
        <p className="text-[12.5px] text-lx-ink">Share this plan with the {p.subject_name} teachers of {p.grade_name} — or search anyone, filter by grade/subject, and multi-select.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button icon={Send} onClick={() => setShareOpen(true)}>Send Lesson Plan to Subject Teachers</Button>
          <Button variant="outline" icon={Save} onClick={saveLibrary} disabled={savingLib}>{p.in_library ? "Saved ✓ (idempotent)" : "Save to Library"}</Button>
        </div>
      </Panel>

      {/* Reflection & HOD review */}
      <Panel title="Reflection & HOD review">
        {p.reflection?.status === "Submitted" || p.reflection?.status === "Approved" || p.reflection?.status === "Changes Requested" ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2"><StatusChip status={p.reflection.status === "Changes Requested" ? "Rejected" : p.reflection.status} />
              {p.reflection.submitted_at && <span className="text-[11.5px] text-slate-400">submitted {p.reflection.submitted_at}</span>}</div>
            {(["went_well", "improve", "engagement", "next_steps"] as const).map(f => (
              <div key={f} className="rounded-lg border border-lx-border bg-lx-soft/50 px-3.5 py-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{{ went_well: "What went well", improve: "What could be improved", engagement: "Student response / engagement", next_steps: "Next steps / follow-up" }[f]}</div>
                <p className="mt-0.5 text-[12.5px] text-lx-ink">{p.reflection[f] || "—"}</p>
              </div>
            ))}
            {p.reflection.decision_note && <Banner tone={p.reflection.status === "Approved" ? "success" : "warn"} title={`HOD: ${p.reflection.status}`}>{p.reflection.decision_note}</Banner>}
            {p.reflection.status !== "Approved" && <Button variant="outline" size="sm" icon={PenLine} onClick={() => setReflOpen(true)}>Amend & resubmit</Button>}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <StatusChip status="Draft" />
              <p className="mt-2 max-w-2xl text-[12.5px] leading-relaxed text-lx-ink">
                No reflection submitted yet. Click below to draft your post-class reflection; it persists as a Draft until you submit it to the HOD.
              </p>
            </div>
            <Button icon={PenLine} onClick={() => setReflOpen(true)}>Fill Reflection & Submit to HOD</Button>
          </div>
        )}
      </Panel>

      {/* Converted artifacts */}
      {p.artifacts?.length > 0 && (
        <Panel title="Converted resources" subtitle="Children of this plan — they keep the source version">
          <div className="grid gap-2 sm:grid-cols-2">
            {p.artifacts.map((a: any) => (
              <button key={a.id} onClick={() => openArtifact(a, p, setDoc, flash, setResult)}
                className="flex items-center justify-between rounded-xl border border-lx-border bg-white px-3.5 py-2.5 text-left transition-all hover:-translate-y-px hover:border-[#B9C8EA] hover:shadow-[0_4px_12px_rgba(23,43,85,0.10)]">
                <span>
                  <span className="block text-[13px] font-semibold text-lx-navy">{a.title}</span>
                  <span className="block text-[11px] text-slate-400">{ART_LABEL[a.type] || a.type} · {a.created_at}</span>
                </span>
                <GoTo label="Open" />
              </button>
            ))}
          </div>
        </Panel>
      )}

      {/* Dialogs */}
      <TitleEdit open={editCard === "title"} onClose={() => setEditCard(null)} content={content} onSave={v => save({ title: v }, "title")} />
      <ListEdit open={editCard === "objectives"} onClose={() => setEditCard(null)} title="Learning Objectives" field="learning_objectives" content={content} onSave={save} />
      <ListEdit open={editCard === "criteria"} onClose={() => setEditCard(null)} title="Success Criteria" field="success_criteria" content={content} onSave={save} />
      <ChipsEdit open={editCard === "materials"} onClose={() => setEditCard(null)} content={content} onSave={save} />
      <HomeworkEdit open={editCard === "homework"} onClose={() => setEditCard(null)} content={content} onSave={save} />
      <AssessmentEdit open={editCard === "assessment"} onClose={() => setEditCard(null)} content={content} onSave={save} />
      <BlockEdit open={editBlock !== null} index={editBlock} onClose={() => setEditBlock(null)} content={content} onSave={save} />
      <ConvertDialog kind={convert} plan={p} content={content} onClose={() => setConvert(null)} onResult={(r) => { setResult(r); Q.reload(); }} />
      <ResultModal result={result} onClose={() => setResult(null)} onPresent={(deck, meta) => setPresent({ deck, meta })} onOpenStudio={(id) => navigate("ai", "studio", { id })} />
      {present && <Presenter deck={present.deck} meta={present.meta} onClose={() => setPresent(null)} />}
      <TimetableLinkModal open={ttOpen} onClose={() => setTtOpen(false)} plan={p} onLinked={() => { Q.reload(); flash("Linked — the period's teacher got a portal alert."); }} onFlash={flash} />
      <ReflectionModal open={reflOpen} onClose={() => setReflOpen(false)} plan={p} onSaved={() => { Q.reload(); flash("Reflection saved."); }} />
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} docTitle={content.title} docSubtitle={`${p.grade_name} ${p.subject_name} · ${p.chapter}`} docKind="lesson_plan" refId={p.id} module="academics" view="lesson-plan" params={{ id: p.id, open: String(p.id) }}
        context={{ board: content.board, grade: p.grade_name, subject: p.subject_name, chapter: p.chapter, periods: p.periods, periodMinutes: p.period_minutes, summary: "5E structured · objectives, worked examples, differentiation" }} />
      <DocPreview open={!!doc} onClose={() => setDoc(null)} title={doc?.title || ""} meta={doc?.meta} pages={doc?.pages || []}
        footerNote="Print / Save as PDF prints ONLY this document — no menus, no app chrome." />
    </div>
  );
}

const ART_LABEL: Record<string, string> = { QUESTION_PAPER: "Question Paper", WORKSHEET: "Worksheet", ASSESSMENT: "Assessment", HOMEWORK: "Homework", PPT: "PPT slides" };

async function openArtifact(a: any, p: any, setDoc: (d: any) => void, flash: (m: string) => void, setResult: (r: { type: string; content: any }) => void) {
  try {
    const d = await api<any>(`/api/academics/lp/plans/${p.id}`);
    const art = (d.artifacts || []).find((x: any) => x.id === a.id);
    if (!art?.content) { flash("Artifact content not found — regenerate it from the Convert menu."); return; }
    if (art.content.ps_paper_id || art.content.deck) { setResult({ type: a.type, content: art.content }); return; }
    setDoc(artifactDoc(a.type, art.content, p));
  } catch (e: any) { flash(e.message); }
}

function EditableCard({ title, icon: Icon, onEdit, children }: { title: string; icon: any; onEdit: () => void; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-lx-border bg-white p-4 shadow-[0_1px_2px_rgba(23,43,85,0.04)]">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Icon className="h-4 w-4 text-lx-primary" /><h3 className="text-[13.5px] font-semibold text-lx-navy">{title}</h3></div>
        <button onClick={onEdit} className="rounded-full border border-lx-border px-2.5 py-1 text-[11px] font-semibold text-lx-navy transition-colors hover:border-[#B9C8EA] hover:bg-lx-soft">Edit</button>
      </div>
      {children}
    </section>
  );
}

function ColoredBox({ tone, label, action, children }: { tone: "blue" | "amber" | "red"; label: string; action: string; children: React.ReactNode }) {
  const tones = {
    blue: "border-blue-200 bg-blue-50/70",
    amber: "border-amber-200 bg-amber-50/70",
    red: "border-red-200 bg-red-50/60",
  };
  const labelTones = { blue: "text-blue-700", amber: "text-amber-700", red: "text-red-700" };
  return (
    <div className={cn("rounded-xl border px-3.5 py-3", tones[tone])}>
      <div className="flex items-center justify-between gap-2">
        <span className={cn("text-[10.5px] font-bold uppercase tracking-[0.12em]", labelTones[tone])}>{label}</span>
        <span className={cn("rounded-full border px-2 py-px text-[10px] font-bold", tones[tone], labelTones[tone], "bg-white/70")}>{action}</span>
      </div>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-lx-ink">{children}</p>
    </div>
  );
}

/* ---------- card editors ---------- */
function TitleEdit({ open, onClose, content, onSave }: { open: boolean; onClose: () => void; content: PlanContent; onSave: (title: string) => void }) {
  const [v, setV] = React.useState(content.title);
  React.useEffect(() => { if (open) setV(content.title); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Edit lesson title" footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => { onSave(v); onClose(); }}>Save</Button></div>}>
      <Field label="Lesson title"><input value={v} onChange={e => setV(e.target.value)} className={inputCls} /></Field>
    </Modal>
  );
}
function ListEdit({ open, onClose, title, field, content, onSave }: { open: boolean; onClose: () => void; title: string; field: "learning_objectives" | "success_criteria"; content: PlanContent; onSave: (patch: any, s: string) => void }) {
  const [rows, setRows] = React.useState<string[]>([]);
  React.useEffect(() => { if (open) setRows(content[field]); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={`Edit — ${title}`} wide
      footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => { onSave({ [field]: rows.filter(r => r.trim()) }, field); onClose(); }}>Save</Button></div>}>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input value={r} onChange={e => setRows(rows.map((x, j) => j === i ? e.target.value : x))} className={inputCls} aria-label={`${title} ${i + 1}`} />
            <button onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove" className="rounded-lg border border-lx-border px-2 text-slate-400 hover:bg-red-50 hover:text-red-500"><X className="h-4 w-4" /></button>
          </div>
        ))}
        <Button variant="soft" size="sm" onClick={() => setRows([...rows, ""])}>+ Add line</Button>
      </div>
    </Modal>
  );
}
function ChipsEdit({ open, onClose, content, onSave }: { open: boolean; onClose: () => void; content: PlanContent; onSave: (patch: any, s: string) => void }) {
  const [rows, setRows] = React.useState<string[]>([]);
  React.useEffect(() => { if (open) setRows(content.materials_required); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Edit — Materials Required" footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => { onSave({ materials_required: rows.filter(r => r.trim()) }, "materials"); onClose(); }}>Save</Button></div>}>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input value={r} onChange={e => setRows(rows.map((x, j) => j === i ? e.target.value : x))} className={inputCls} aria-label={`Material ${i + 1}`} />
            <button onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove" className="rounded-lg border border-lx-border px-2 text-slate-400 hover:bg-red-50 hover:text-red-500"><X className="h-4 w-4" /></button>
          </div>
        ))}
        <Button variant="soft" size="sm" onClick={() => setRows([...rows, ""])}>+ Add material</Button>
      </div>
    </Modal>
  );
}
function HomeworkEdit({ open, onClose, content, onSave }: { open: boolean; onClose: () => void; content: PlanContent; onSave: (patch: any, s: string) => void }) {
  const [task, setTask] = React.useState(""); const [mins, setMins] = React.useState(25);
  React.useEffect(() => { if (open) { setTask(content.homework.task); setMins(content.homework.estimated_minutes); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Edit — Homework Assignment" wide
      footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => { onSave({ homework: { task, estimated_minutes: mins } }, "homework"); onClose(); }}>Save</Button></div>}>
      <Field label="Task"><textarea value={task} onChange={e => setTask(e.target.value)} rows={3} className={cn(inputCls, "h-auto py-2")} /></Field>
      <div className="mt-3"><Field label={`Estimated time — ${mins} minutes`}><input type="range" min={10} max={90} step={5} value={mins} onChange={e => setMins(Number(e.target.value))} className="w-full accent-[#3048B8]" /></Field></div>
    </Modal>
  );
}
function AssessmentEdit({ open, onClose, content, onSave }: { open: boolean; onClose: () => void; content: PlanContent; onSave: (patch: any, s: string) => void }) {
  const [strategy, setStrategy] = React.useState(""); const [tickets, setTickets] = React.useState<string[]>([]);
  React.useEffect(() => { if (open) { setStrategy(content.assessment_for_learning.strategy); setTickets(content.assessment_for_learning.exit_ticket); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Edit — Assessment for Learning" wide
      footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => { onSave({ assessment_for_learning: { strategy, exit_ticket: tickets.filter(t => t.trim()) } }, "assessment"); onClose(); }}>Save</Button></div>}>
      <Field label="Strategy"><textarea value={strategy} onChange={e => setStrategy(e.target.value)} rows={2} className={cn(inputCls, "h-auto py-2")} /></Field>
      <div className="mt-3 space-y-2">
        <div className="text-[12.5px] font-medium text-lx-navy">Exit ticket questions</div>
        {tickets.map((t, i) => (
          <div key={i} className="flex gap-2">
            <input value={t} onChange={e => setTickets(tickets.map((x, j) => j === i ? e.target.value : x))} className={inputCls} aria-label={`Exit ticket ${i + 1}`} />
            <button onClick={() => setTickets(tickets.filter((_, j) => j !== i))} aria-label="Remove" className="rounded-lg border border-lx-border px-2 text-slate-400 hover:bg-red-50 hover:text-red-500"><X className="h-4 w-4" /></button>
          </div>
        ))}
        <Button variant="soft" size="sm" onClick={() => setTickets([...tickets, ""])}>+ Add question</Button>
      </div>
    </Modal>
  );
}
function BlockEdit({ open, index, onClose, content, onSave }: { open: boolean; index: number | null; onClose: () => void; content: PlanContent; onSave: (patch: any, s: string) => void }) {
  const [b, setB] = React.useState<Block | null>(null);
  React.useEffect(() => { if (open && index !== null && content.blocks[index]) setB({ ...content.blocks[index] }); }, [open, index]);
  if (!b) return null;
  const upd = (patch: Partial<Block>) => setB({ ...b, ...patch });
  return (
    <Modal open={open} onClose={onClose} title={`Edit — ${b.phase} block`} eyebrow="5E session card" wide
      footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={() => { onSave({ block: b, block_index: index }, "block"); onClose(); }}>Save block</Button></div>}>
      <div className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Stage title"><input value={b.title} onChange={e => upd({ title: e.target.value })} className={inputCls} /></Field>
          <Field label={`Duration — ${b.duration_minutes} min (all five must sum to ${content.total_minutes})`}>
            <input type="number" min={3} max={60} value={b.duration_minutes} onChange={e => upd({ duration_minutes: Number(e.target.value) })} className={inputCls} />
          </Field>
        </div>
        <Field label="Explanation to say aloud"><textarea value={b.say_aloud} onChange={e => upd({ say_aloud: e.target.value })} rows={3} className={cn(inputCls, "h-auto py-2")} /></Field>
        <Field label="Analogy to use"><textarea value={b.analogy} onChange={e => upd({ analogy: e.target.value })} rows={2} className={cn(inputCls, "h-auto py-2")} /></Field>
        <Field label="Board work / diagram"><textarea value={b.board_work} onChange={e => upd({ board_work: e.target.value })} rows={3} className={cn(inputCls, "h-auto py-2")} /></Field>
        <Field label="Worked examples (one per line — question | step;step | answer)">
          <textarea value={b.worked_examples.map(w => `${w.question} | ${w.steps.join("; ")} | ${w.answer}`).join("\n")}
            onChange={e => upd({ worked_examples: e.target.value.split("\n").filter(Boolean).map(line => { const [q, s, a] = line.split("|"); return { question: (q || "").trim(), steps: (s || "").split(";").map(x => x.trim()).filter(Boolean), answer: (a || "").trim() }; }) })}
            rows={4} className={cn(inputCls, "h-auto py-2")} />
        </Field>
        <Field label="Discussion questions (question | expected answer)">
          <textarea value={b.discussion_questions.map(d => `${d.question} | ${d.expected}`).join("\n")}
            onChange={e => upd({ discussion_questions: e.target.value.split("\n").filter(Boolean).map(line => { const [q, a] = line.split("|"); return { question: (q || "").trim(), expected: (a || "").trim() }; }) })}
            rows={3} className={cn(inputCls, "h-auto py-2")} />
        </Field>
        <Field label="Textbook reference"><input value={b.textbook_reference} onChange={e => upd({ textbook_reference: e.target.value })} className={inputCls} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Differentiation — support"><textarea value={b.differentiation.support} onChange={e => upd({ differentiation: { ...b.differentiation, support: e.target.value } })} rows={2} className={cn(inputCls, "h-auto py-2")} /></Field>
          <Field label="Extension"><textarea value={b.differentiation.extension} onChange={e => upd({ differentiation: { ...b.differentiation, extension: e.target.value } })} rows={2} className={cn(inputCls, "h-auto py-2")} /></Field>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- one teaching stage ---------- */
function PracticeList({ items, showAns }: { items: PQ[]; showAns: boolean }) {
  return (
    <ol className="space-y-2 pl-5" style={{ listStyle: "decimal" }}>
      {items.map((q, k) => (
        <li key={k} className="text-[12.5px] leading-relaxed text-lx-ink">
          {q.figure && <div className="mb-1 max-w-[260px] [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: q.figure }} />}
          <span className="whitespace-pre-line">{q.question}</span>
          {q.origin && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-px text-[10px] font-medium text-slate-500">{q.origin}</span>}
          {q.options && <div className="mt-0.5 grid gap-x-4 text-[12px] text-slate-600 sm:grid-cols-2">{q.options.map((o, j) => <span key={j} className={cn(showAns && o === q.answer && "font-semibold text-emerald-700")}>({"abcd"[j]}) {o}</span>)}</div>}
          {q.sub?.length ? <ol className="mt-0.5 pl-4 text-[12px]" style={{ listStyle: "lower-roman" }}>{q.sub.map((x, j) => <li key={j}>{x.text}</li>)}</ol> : null}
          {showAns && q.answer && !q.options && <div className="mt-0.5 whitespace-pre-line text-[12px] font-medium text-emerald-700">✓ {q.answer}</div>}
        </li>
      ))}
    </ol>
  );
}
function BlockCard({ b, showAns, onEdit }: { b: Block; showAns: boolean; onEdit: () => void }) {
  return (
    <Panel>
      <div className="-mx-4 -mt-4 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b border-lx-border/70 bg-slate-50/80 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#253C9D] px-2.5 py-1 text-[10.5px] font-bold tracking-wide text-white">{b.phase}</span>
          <span className="rounded-full border border-lx-border bg-white px-2.5 py-1 text-[10.5px] font-semibold text-lx-ink"><Clock className="mr-1 inline h-3 w-3 text-slate-400" />{b.duration_minutes} min</span>
          <span className="text-[14px] font-semibold text-lx-navy">{b.title}</span>
        </div>
        <Button variant="outline" size="sm" icon={Pencil} onClick={onEdit}>Edit</Button>
      </div>
      <div className="space-y-3">
        {b.say_aloud && <ColoredBox tone="blue" label={b.role ? "What to say and do" : "Explanation to say aloud"} action="SAY THIS">{b.say_aloud}</ColoredBox>}
        {(b.teacher_does?.length || b.students_do?.length) ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-lx-border bg-white px-3.5 py-2.5"><div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500"><UserRound className="h-3.5 w-3.5" />Teacher</div><ul className="space-y-0.5">{(b.teacher_does || []).map((x, k) => <li key={k} className="text-[12px] text-lx-ink">• {x}</li>)}</ul></div>
            <div className="rounded-xl border border-lx-border bg-white px-3.5 py-2.5"><div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500"><Users className="h-3.5 w-3.5" />Students</div><ul className="space-y-0.5">{(b.students_do || []).map((x, k) => <li key={k} className="text-[12px] text-lx-ink">• {x}</li>)}</ul></div>
          </div>
        ) : null}
        {b.analogy && <ColoredBox tone="amber" label={b.role ? "Real-life connection" : "Analogy to use"} action="CONNECT">{b.analogy}</ColoredBox>}
        {(b.board_work || b.figure) && (
          <ColoredBox tone="red" label="Board work / diagram" action="DRAW THIS">
            <div className="flex flex-wrap gap-4">
              {b.board_work && <div className="min-w-[220px] flex-1 whitespace-pre-line">{b.board_work}</div>}
              {b.figure && <div className="w-full max-w-[300px] rounded-lg bg-white p-2 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: b.figure.svg }} />}
            </div>
          </ColoredBox>
        )}
        {b.worked_examples.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-lx-border">
            <div className="border-b border-lx-border bg-slate-50 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Worked example{b.worked_examples.length > 1 ? "s" : ""}</div>
            <div className="divide-y divide-lx-border/60">
              {b.worked_examples.map((w, j) => (
                <div key={j} className="px-3.5 py-2.5">
                  <div className="text-[12.5px] font-semibold text-lx-navy">{w.question}</div>
                  <ol className="mt-1.5 space-y-0.5 pl-4 text-[12px] text-lx-ink" style={{ listStyle: "decimal" }}>{w.steps.map((x, k) => <li key={k}>{x}</li>)}</ol>
                  <div className="mt-1.5 text-[12px] font-semibold text-emerald-700">Answer: {w.answer}</div>
                </div>
              ))}
            </div>
          </div>
        )}
        {!!b.practice?.length && (
          <div className="rounded-xl border border-lx-border px-3.5 py-2.5">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">{b.role === "check" ? "Exit ticket" : b.role === "starter" ? "Recall questions" : "Questions for the class"}</div>
            <PracticeList items={b.practice} showAns={showAns} />
          </div>
        )}
        {b.discussion_questions.length > 0 && (
          <div className="space-y-1.5">
            {b.discussion_questions.map((d, j) => (
              <div key={j} className="rounded-lg border border-lx-border bg-white px-3.5 py-2.5">
                <div className="flex items-start gap-2 text-[12.5px] font-medium text-lx-navy">
                  <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lx-primary" />
                  <span>{d.question} <span className="ml-1 rounded bg-[#EEF2FF] px-1.5 py-px text-[10px] font-bold text-lx-primary">ASK ALOUD</span></span>
                </div>
                <div className="mt-1 pl-6 text-[12px] text-slate-500"><b className="text-slate-600">Look for:</b> {d.expected}</div>
              </div>
            ))}
          </div>
        )}
        {b.check && (
          <div className="flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50/60 px-3.5 py-2 text-[12px] text-violet-900">
            <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div><b>Check for understanding:</b> {b.check.technique}{b.check.question && <> — “{b.check.question}”</>}{b.check.options && <span className="text-violet-700"> ({b.check.options.map((o, k) => `${"abcd"[k]}) ${o}`).join("  ")})</span>}{showAns && b.check.answer && <span className="ml-1 font-semibold text-emerald-700">✓ {b.check.answer}</span>}</div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-lx-border bg-lx-soft/60 px-3.5 py-2 text-[12px]">
          <span className="flex items-center gap-1.5 text-lx-ink"><BookOpen className="h-3.5 w-3.5 text-slate-400" />{b.textbook_reference}</span>
        </div>
        {(b.differentiation.support || b.differentiation.extension) && (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5"><div className="text-[10.5px] font-bold uppercase tracking-wide text-amber-700">Support</div><p className="mt-1 text-[12px] leading-relaxed text-amber-900">{b.differentiation.support}</p></div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5"><div className="text-[10.5px] font-bold uppercase tracking-wide text-emerald-700">Stretch</div><p className="mt-1 text-[12px] leading-relaxed text-emerald-900">{b.differentiation.extension}</p></div>
          </div>
        )}
      </div>
    </Panel>
  );
}

/* ---------- conversions ---------- */
const TYPE_LABEL: Record<string, string> = { mcq: "Multiple choice", assertion: "Assertion–reason", fill: "Fill in the blanks", tf: "True / false", vshort: "Very short answer", short: "Short answer", long: "Long answer", numerical: "Numerical", case: "Case-based", picture: "Picture-based", label: "Label the diagram" };
function ConvertDialog({ kind, plan, content, onClose, onResult }: { kind: string | null; plan: any; content: PlanContent; onClose: () => void; onResult: (r: { type: string; content: any }) => void }) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const isMath = /math/i.test(content.subject);
  const [mix, setMix] = React.useState([{ type: "mcq", n: isMath ? 8 : 6, marks: 1 }, ...(isMath ? [] : [{ type: "assertion", n: 2, marks: 1 }]), { type: "vshort", n: 3, marks: 2 }, { type: "short", n: 3, marks: 3 }, { type: "long", n: 2, marks: 5 }, { type: "case", n: 1, marks: 4 }]);
  const [qp, setQp] = React.useState({ duration: 60, exam_name: "Unit Test" });
  const [ws, setWs] = React.useState({ count: 10, diagrams: true });
  const [as, setAs] = React.useState({ kind: "Formative", count: 10 });
  const [hw, setHw] = React.useState({ minutes: 30, parent_note: true });
  const [ppt, setPpt] = React.useState({ size: "standard" });
  const total = mix.reduce((a, m) => a + m.n * m.marks, 0);
  const titles: Record<string, string> = { QUESTION_PAPER: "Make a question paper", WORKSHEET: "Make a worksheet", ASSESSMENT: "Make an assessment", HOMEWORK: "Make homework", PPT: "Make slides for the smart board" };
  if (!kind) return null;
  const gen = async () => {
    setBusy(true); setErr(null);
    try {
      const cfg = kind === "QUESTION_PAPER" ? { ...qp, mix } : kind === "WORKSHEET" ? ws : kind === "ASSESSMENT" ? as : kind === "HOMEWORK" ? hw : ppt;
      const r = await api<{ content: any }>(`/api/academics/lp/plans/${plan.id}/artifact`, { method: "POST", body: JSON.stringify({ type: kind, config: cfg }) });
      onResult({ type: kind, content: r.content });
      onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!kind} onClose={onClose} title={titles[kind]} eyebrow="Convert this lesson plan" wide
      footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button icon={busy ? Loader2 : Sparkles} disabled={busy || (kind === "QUESTION_PAPER" && total <= 0)} onClick={gen}>{busy ? "Building…" : `Make ${ART_LABEL[kind]}`}</Button></div>}>
      <div className="mb-4 rounded-xl border border-lx-border bg-lx-soft/60 p-3.5 text-[12px] text-lx-ink">
        <b>{content.chapter}</b> · {content.grade} {content.subject} · {content.subtopics.join(", ")} · {content.level_label || plan.difficulty}
        <div className="mt-1 text-[11.5px] text-slate-500">{kind === "PPT" ? "Slides are made from this plan: objectives, hook, key words, key ideas with diagrams, worked examples, practice, common mistakes, exit ticket, summary and homework, with teacher notes on every slide." : "Questions with answers come from this chapter's question registry (textbook exercises, exemplar, sample and previous papers), the school bank and the concept notes, at the plan's level. The result is a Paper Studio document with answer key and marking scheme that you can edit, print or share."}</div>
      </div>
      {err && <div className="mb-3"><Banner tone="danger" title="Could not make it">{err}</Banner></div>}
      {kind === "QUESTION_PAPER" && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Exam name"><input value={qp.exam_name} onChange={e => setQp({ ...qp, exam_name: e.target.value })} className={inputCls} /></Field>
            <Field label="Duration (minutes)"><input type="number" min={10} max={240} value={qp.duration} onChange={e => setQp({ ...qp, duration: Number(e.target.value) })} className={inputCls} /></Field>
          </div>
          <div className="overflow-hidden rounded-xl border border-lx-border">
            <div className="grid grid-cols-[1fr_90px_110px_70px] gap-2 border-b border-lx-border bg-slate-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-500"><span>Question type</span><span>Count</span><span>Marks each</span><span className="text-right">Marks</span></div>
            {mix.map((m, i) => (
              <div key={m.type} className="grid grid-cols-[1fr_90px_110px_70px] items-center gap-2 border-b border-lx-border/60 px-3 py-1.5 last:border-0">
                <span className="text-[12.5px] font-medium text-lx-navy">{TYPE_LABEL[m.type]}</span>
                <input aria-label={`${TYPE_LABEL[m.type]} count`} type="number" min={0} max={20} value={m.n} onChange={e => setMix(mix.map((x, k) => k === i ? { ...x, n: Math.max(0, Math.min(20, Number(e.target.value) || 0)) } : x))} className={cn(inputCls, "h-8")} />
                <input aria-label={`${TYPE_LABEL[m.type]} marks`} type="number" min={1} max={20} value={m.marks} onChange={e => setMix(mix.map((x, k) => k === i ? { ...x, marks: Math.max(1, Math.min(20, Number(e.target.value) || 1)) } : x))} className={cn(inputCls, "h-8")} />
                <span className="text-right text-[12.5px] font-semibold text-lx-navy">{m.n * m.marks}</span>
              </div>
            ))}
            <div className="flex justify-between bg-emerald-50 px-3 py-2 text-[12.5px] font-bold text-emerald-800"><span>{mix.reduce((a, m) => a + m.n, 0)} questions in {mix.filter(m => m.n > 0).length} sections</span><span>Total: {total} marks</span></div>
          </div>
        </div>
      )}
      {kind === "WORKSHEET" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`Number of questions — ${ws.count}`}><input type="range" min={5} max={20} value={ws.count} onChange={e => setWs({ ...ws, count: Number(e.target.value) })} className="w-full accent-[#3048B8]" /></Field>
          <Field label="Diagrams"><label className="mt-2 flex cursor-pointer items-center gap-2 text-[12.5px] text-lx-navy"><input type="checkbox" checked={ws.diagrams} onChange={e => setWs({ ...ws, diagrams: e.target.checked })} className="h-4 w-4 accent-[#3048B8]" />Include picture and label-the-diagram questions where the chapter has diagrams</label></Field>
        </div>
      )}
      {kind === "ASSESSMENT" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Assessment type"><select value={as.kind} onChange={e => setAs({ ...as, kind: e.target.value })} className={inputCls}><option value="Formative">Formative — quick quiz (objective questions)</option><option value="Summative">Summative — short test (mixed questions)</option></select></Field>
          {as.kind === "Formative" && <Field label={`Questions — ${as.count}`}><input type="range" min={5} max={20} value={as.count} onChange={e => setAs({ ...as, count: Number(e.target.value) })} className="w-full accent-[#3048B8]" /></Field>}
        </div>
      )}
      {kind === "HOMEWORK" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`Time at home — about ${hw.minutes} minutes (${Math.max(3, Math.round(hw.minutes / 6))} questions)`}><input type="range" min={10} max={90} step={5} value={hw.minutes} onChange={e => setHw({ ...hw, minutes: Number(e.target.value) })} className="w-full accent-[#3048B8]" /></Field>
          <Field label="Parent note"><label className="mt-2 flex cursor-pointer items-center gap-2 text-[12.5px] text-lx-navy"><input type="checkbox" checked={hw.parent_note} onChange={e => setHw({ ...hw, parent_note: e.target.checked })} className="h-4 w-4 accent-[#3048B8]" />Add a parent signature line</label></Field>
        </div>
      )}
      {kind === "PPT" && (
        <div className="grid gap-2 sm:grid-cols-3">
          {[["compact", "Compact", "about 10 slides — one period"], ["standard", "Standard", "about 14 slides"], ["detailed", "Detailed", "about 20 slides — more examples and practice"]].map(([k, l, h]) => (
            <button key={k} onClick={() => setPpt({ size: k })} className={cn("rounded-xl border px-3.5 py-2.5 text-left", ppt.size === k ? "border-[#3048B8] bg-[#EEF2FF]" : "border-lx-border bg-white")}>
              <span className="block text-[13px] font-semibold text-lx-navy">{l}</span><span className="block text-[11px] text-slate-500">{h}</span>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** What a conversion made: a Paper Studio document (preview, print, open in the studio) or a slide deck. */
function ResultModal({ result, onClose, onPresent, onOpenStudio }: { result: { type: string; content: any } | null; onClose: () => void; onPresent: (deck: Slide[], meta: any) => void; onOpenStudio: (id: number) => void }) {
  const [theme, setTheme] = React.useState("navy");
  const [view, setView] = React.useState<"paper" | "key">("paper");
  const [paper, setPaper] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const c = result?.content;
  React.useEffect(() => {
    setPaper(null); setErr(""); setView("paper");
    if (!c?.ps_paper_id) return;
    if (c.paper) { setPaper(c.paper); return; }
    api<any>(`/api/ps/papers/${c.ps_paper_id}`).then(setPaper).catch(e => setErr(e.message));
  }, [c]);
  if (!result || !c) return null;
  const meta = { school: c.school, grade: c.grade, subject: c.subject, plan_title: c.plan_title };
  return (
    <Modal open onClose={onClose} title={c.heading || ART_LABEL[result.type]} eyebrow={`${ART_LABEL[result.type]} · made from the lesson plan`} wide
      footer={<div className="flex flex-wrap justify-end gap-2">
        {c.ps_paper_id && paper && <Button variant="outline" icon={Printer} onClick={() => printDocumentHtml(printBundle(paper, ["A"], ["paper", "key"]), `${paper.code} ${paper.title}`)}>Print with answer key</Button>}
        {c.ps_paper_id && <Button variant="outline" icon={ExternalLink} onClick={() => { onClose(); onOpenStudio(c.ps_paper_id); }}>Open in Paper Studio to edit</Button>}
        <Button onClick={onClose}>Done</Button></div>}>
      {c.deck ? (
        <DeckPanel deck={c.deck} meta={meta} theme={theme} onTheme={setTheme} onPresent={() => onPresent(c.deck, meta)} />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="rounded-full bg-[#1E2A78] px-2.5 py-1 font-bold text-white">{c.code}</span>
            <span className="rounded-full border border-lx-border px-2.5 py-1 font-semibold">{c.questions} questions · {c.total_marks} marks</span>
            {c.missing?.length > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">Fewer than asked: {c.missing.map((m: any) => `${TYPE_LABEL[m.type] || m.type} ${m.got}/${m.wanted}`).join(", ")} — the chapter's bank has no more of these</span>}
            <div className="ml-auto flex overflow-hidden rounded-lg border border-lx-border">{(["paper", "key"] as const).map(v => <button key={v} onClick={() => setView(v)} className={cn("px-3 py-1 text-[12px] font-semibold", view === v ? "bg-[#1E2A78] text-white" : "bg-white text-lx-navy")}>{v === "paper" ? "Paper" : "Answer key"}</button>)}</div>
          </div>
          {err && <Banner tone="danger">{err}</Banner>}
          <style>{PAPER_CSS}</style>
          <div className="max-h-[62vh] overflow-auto rounded-xl bg-[#EEF1F6] p-3" data-testid="lp-paper-preview">
            {paper ? <div className="mx-auto shadow-lg" style={{ width: 794 * 0.78 }}><div className="ps-a4" style={{ zoom: 0.78, minHeight: 0 } as any} dangerouslySetInnerHTML={{ __html: paperBody(paper, "A", view) }} /></div> : <LoadingSkeleton rows={6} />}
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------- timetable link modal ---------- */
function TimetableLinkModal({ open, onClose, plan, onLinked, onFlash }: { open: boolean; onClose: () => void; plan: any; onLinked: () => void; onFlash: (m: string) => void }) {
  const Q = useApi<any>(open ? `/api/academics/lp/plans/${plan.id}/timetable-suggestions` : null, [open]);
  const [busy, setBusy] = React.useState<number | null>(null);
  const linkedSlots = new Set((plan.links || []).map((l: any) => l.slot_id));
  const link = async (slotId: number) => {
    setBusy(slotId);
    try {
      await api(`/api/academics/lp/plans/${plan.id}/timetable-link`, { method: "POST", body: JSON.stringify({ slot_id: slotId }) });
      onLinked(); onClose();
    } catch (e: any) { onFlash(`Link failed: ${e.message}`); } finally { setBusy(null); }
  };
  const sug = (Q.data?.suggestions || []).slice(0, 12);
  return (
    <Modal open={open} onClose={onClose} title="Link to My Timetable" eyebrow="Best-fit periods" wide
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <Banner tone="info" title={`This plan needs ${Q.data?.total_minutes ?? plan.periods * plan.period_minutes} minutes`}>
        Suggested rows are the <b>{plan.subject_name}</b> periods across every <b>{plan.grade_name}</b> section with their assigned teacher. Selecting a row links this plan version to that exact period — the teacher gets a portal alert, and the plan appears whenever that period is opened. Existing links are never overwritten.
      </Banner>
      <div className="mt-3 space-y-1.5">
        {Q.loading ? <InlineLoader /> : sug.map((s: any) => (
          <button key={s.slot_id} onClick={() => !linkedSlots.has(s.slot_id) && link(s.slot_id)} disabled={linkedSlots.has(s.slot_id)}
            className={cn("flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all",
              linkedSlots.has(s.slot_id) ? "border-emerald-200 bg-emerald-50" : "border-lx-border bg-white hover:border-[#B9C8EA] hover:bg-lx-soft")}>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
              <span className="font-semibold text-lx-navy">{s.day} · P{s.period}</span>
              <span className="text-slate-500">{s.start_time}–{s.end_time}</span>
              <span className="rounded-md bg-lx-soft px-2 py-0.5 font-medium text-lx-primary">{s.grade} {s.section}</span>
              <span className="text-slate-500">{s.teacher}</span>
            </span>
            <span className={cn("text-[11.5px] font-semibold", linkedSlots.has(s.slot_id) ? "text-emerald-600" : "text-lx-primary")}>
              {linkedSlots.has(s.slot_id) ? "✓ Linked" : busy === s.slot_id ? "Linking…" : s.fit + " →"}
            </span>
          </button>
        ))}
        {!Q.loading && !sug.length && <EmptyState title="No subject periods found" description={`No ${plan.subject_name} periods exist for ${plan.grade_name} sections yet — generate a timetable first from Academics → Smart Timetable.`} icon={CalendarClock} />}
      </div>
    </Modal>
  );
}

/* ---------- reflection modal ---------- */
function ReflectionModal({ open, onClose, plan, onSaved }: { open: boolean; onClose: () => void; plan: any; onSaved: () => void }) {
  const existing = plan.reflection;
  const [f, setF] = React.useState({ went_well: "", improve: "", engagement: "", next_steps: "" });
  const [busy, setBusy] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open && existing) setF({ went_well: existing.went_well || "", improve: existing.improve || "", engagement: existing.engagement || "", next_steps: existing.next_steps || "" });
  }, [open]);
  const save = async (submit: boolean) => {
    setBusy(submit ? "submit" : "draft"); setErr(null);
    try {
      await api(`/api/academics/lp/plans/${plan.id}/reflection`, { method: "PUT", body: JSON.stringify(f) });
      if (submit) {
        const rf = await api<any>(`/api/academics/lp/plans/${plan.id}`);
        await api(`/api/academics/lp/reflections/${rf.reflection.id}/submit`, { method: "POST" });
      }
      onSaved(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  };
  const FIELDS = [
    ["went_well", "What went well in this lesson?", "e.g. The engage hook — every pair shared an example within a minute"],
    ["improve", "What could be improved?", "e.g. More wait time after questions; board model needs a second colour"],
    ["engagement", "Student response / engagement", "Participation levels, student signals, learners who needed extra support"],
    ["next_steps", "Next steps / follow-up", "Reteaching, remediation worksheet, grouping changes, follow-up lesson"],
  ] as const;
  return (
    <Modal open={open} onClose={onClose} title="Post-Class Reflection" eyebrow="Reflection & HOD review" wide
      footer={<div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="soft" icon={busy === "draft" ? Loader2 : Save} disabled={!!busy} onClick={() => save(false)}>Save as Draft</Button>
        <Button icon={busy === "submit" ? Loader2 : Send} disabled={!!busy} onClick={() => save(true)}>Submit to HOD</Button>
      </div>}>
      {err && <div className="mb-3"><Banner tone="danger" title="Cannot save">{err}</Banner></div>}
      <Banner tone="info">Your draft persists until you submit it. On submit, the assigned HOD receives a notification and a review-queue item with this exact plan version.</Banner>
      <div className="mt-3 space-y-3">
        {FIELDS.map(([k, label, ph]) => (
          <Field key={k} label={label}>
            <textarea value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} rows={2} placeholder={ph} className={cn(inputCls, "h-auto py-2")} />
          </Field>
        ))}
      </div>
    </Modal>
  );
}

/* ================================================================
 * LIBRARY + HOD REVIEWS
 * ================================================================ */
export function PlanLibrary({ plans, loading, onOpen, onNew }: { plans: any[]; loading: boolean; onOpen: (id: number) => void; onNew: () => void }) {
  if (loading) return <LoadingSkeleton rows={5} />;
  return (
    <Panel title="My plans & library" subtitle="Versioned plans — open one to preview, convert, link and share"
      actions={<Button size="sm" icon={Sparkles} onClick={onNew}>New lesson plan</Button>}>
      {plans.length === 0 ? (
        <EmptyState title="No lesson plans yet" description="Run the seven-step wizard to generate your first structured 5E plan." icon={Sparkles} action={<Button icon={Sparkles} onClick={onNew}>Open the wizard</Button>} />
      ) : (
        <div className="space-y-2">
          {plans.map(p => (
            <button key={p.id} onClick={() => onOpen(p.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-lx-border bg-white px-3.5 py-3 text-left transition-all hover:-translate-y-px hover:border-[#B9C8EA] hover:shadow-[0_4px_12px_rgba(23,43,85,0.10)]">
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-lx-navy">{p.title}</span>
                  {p.in_library ? <StatusChip status="Saved" /> : <StatusChip status="Draft" />}
                  {p.reflection?.status && p.reflection.status !== "Draft" && <StatusChip status={p.reflection.status === "Changes Requested" ? "Rejected" : p.reflection.status} />}
                </span>
                <span className="mt-0.5 block text-[11.5px] text-slate-400">{p.grade_name} · {p.subject_name} · {p.chapter} · by {p.owner_name} · updated {p.updated_at}</span>
              </span>
              <span className="flex items-center gap-3 text-[11.5px] text-slate-400">
                {p.artifacts?.length > 0 && <span>{p.artifacts.length} resource{p.artifacts.length > 1 ? "s" : ""}</span>}
                {p.links?.length > 0 && <span className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />{p.links.length}</span>}
                <GoTo label="Open" />
              </span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function HodReviews({ onChanged }: { onChanged: () => void }) {
  const Q = useApi<any>("/api/academics/lp/reviews");
  const [open, setOpen] = React.useState<any | null>(null);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const decide = async (decision: "approve" | "changes") => {
    setBusy(decision); setErr(null);
    try {
      await api(`/api/academics/lp/reviews/${open.id}`, { method: "POST", body: JSON.stringify({ decision, note }) });
      setOpen(null); setNote(""); Q.reload(); onChanged();
    } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  };
  const reviews = Q.data?.reviews || [];
  const counts = { Submitted: reviews.filter(r => r.status === "Submitted").length, Approved: reviews.filter(r => r.status === "Approved").length, Changes: reviews.filter(r => r.status === "Changes Requested").length };
  return (
    <Panel title="Reflection inbox — HOD review" subtitle={`${counts.Submitted} awaiting review · ${counts.Approved} approved · ${counts.Changes} changes requested`}>
      {Q.loading ? <LoadingSkeleton rows={3} /> : reviews.length === 0 ? <EmptyState title="Queue is clear" description="Submitted teacher reflections land here for approval or change requests." icon={CheckCircle2} /> : (
        <div className="space-y-2">
          {reviews.map(r => (
            <button key={r.id} onClick={() => { setOpen(r); setNote(r.decision_note || ""); }} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-lx-border bg-white px-3.5 py-3 text-left transition-all hover:border-[#B9C8EA] hover:shadow-[0_4px_12px_rgba(23,43,85,0.08)]">
              <span>
                <span className="text-[13.5px] font-semibold text-lx-navy">{r.plan_title}</span>
                <span className="mt-0.5 block text-[11.5px] text-slate-400">{r.teacher} · {r.grade} {r.subject} · submitted {r.submitted_at}</span>
              </span>
              <StatusChip status={r.status === "Changes Requested" ? "Rejected" : r.status} />
            </button>
          ))}
        </div>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title="Review reflection" eyebrow={open?.teacher} wide
        footer={<div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(null)}>Cancel</Button>
          <Button variant="dangerOutline" icon={busy === "changes" ? Loader2 : AlertCircle} disabled={!!busy} onClick={() => decide("changes")}>Request changes</Button>
          <Button icon={busy === "approve" ? Loader2 : Check} disabled={!!busy} onClick={() => decide("approve")}>Approve</Button>
        </div>}>
        {err && <div className="mb-3"><Banner tone="danger" title="Cannot review">{err}</Banner></div>}
        {open && (
          <div className="space-y-2">
            <div className="rounded-lg border border-lx-border bg-lx-soft/60 px-3.5 py-2 text-[12px] text-lx-ink"><b>{open.plan_title}</b> · {open.grade} · {open.subject}</div>
            {([["went_well", "What went well"], ["improve", "What could be improved"], ["engagement", "Student response / engagement"], ["next_steps", "Next steps / follow-up"]] as const).map(([k, label]) => (
              <div key={k} className="rounded-lg border border-lx-border px-3.5 py-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
                <p className="mt-0.5 text-[12.5px] text-lx-ink">{open[k] || "—"}</p>
              </div>
            ))}
            <Field label="Feedback to the teacher" hint="Required when requesting changes">
              <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} className={cn(inputCls, "h-auto py-2")} />
            </Field>
          </div>
        )}
      </Modal>
    </Panel>
  );
}

/* ================================================================
 * A4 DOCUMENT RENDERERS (shared DocPreview system)
 * ================================================================ */
function DocHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-4 border-b-2 border-[#172B55] pb-3">
      <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Silver Oak High School · Affiliated to CBSE · Affiliation No. 1130457</div>
      <h1 className="mt-1 text-[22px] font-bold leading-tight text-[#172B55]">{title}</h1>
      <div className="mt-1 text-[11.5px] text-slate-500">{sub}</div>
    </div>
  );
}

export function lessonPlanDoc(p: any, c: PlanContent): { title: string; meta: string[]; pages: React.ReactNode[] } {
  const pages: React.ReactNode[] = [];
  // Page 1 — header + overview + objectives + first blocks
  const overview = (
    <DocPage key="ov">
      <DocHead title={c.title} sub={`${c.board} · ${c.grade} · ${c.subject} · Chapter: ${c.chapter} · AY ${c.academic_year}`} />
      <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[11.5px]">
        <div className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">Total duration</span><b className="text-[#172B55]">{c.total_minutes} minutes</b></div>
        <div className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">Subtopics</span><b className="text-[#172B55]">{c.subtopics.join(", ")}</b></div>
        <div className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">Generated by</span><b className="text-[#172B55]">{c.generation.engine}</b></div>
        <div className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">Owner</span><b className="text-[#172B55]">{p.owner_name}</b></div>
      </div>
      <h2 className="mb-1.5 text-[13px] font-bold uppercase tracking-wide text-[#172B55]">Learning objectives</h2>
      <ul className="mb-4 space-y-1">{c.learning_objectives.map((o, i) => <li key={i} className="flex gap-2 text-[11.5px] leading-relaxed text-slate-700"><span className="font-bold text-emerald-600">✓</span>{o}</li>)}</ul>
      <h2 className="mb-1.5 text-[13px] font-bold uppercase tracking-wide text-[#172B55]">Success criteria</h2>
      <ul className="mb-4 space-y-1">{c.success_criteria.map((o, i) => <li key={i} className="flex gap-2 text-[11.5px] leading-relaxed text-slate-700"><span className="font-bold text-[#3048B8]">◎</span>{o}</li>)}</ul>
      <h2 className="mb-1.5 text-[13px] font-bold uppercase tracking-wide text-[#172B55]">Materials required</h2>
      <div className="mb-4 flex flex-wrap gap-1.5">{c.materials_required.map((m, i) => <span key={i} className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10.5px] font-medium text-amber-800">{m}</span>)}</div>
      <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-[#172B55]">Homework & assessment</h2>
      <div className="space-y-1.5 text-[11.5px] leading-relaxed text-slate-700">
        <p><b>Homework:</b> {c.homework.task} <i>(≈ {c.homework.estimated_minutes} min · {c.homework.format})</i></p>
        <p><b>Assessment for learning:</b> {c.assessment_for_learning.strategy}</p>
      </div>
    </DocPage>
  );
  pages.push(overview);
  // Blocks — up to 2 per page
  for (let i = 0; i < c.blocks.length; i += 2) {
    const pair = c.blocks.slice(i, i + 2);
    pages.push(
      <DocPage key={`b${i}`}>
        {pair.map((b, j) => (
          <div key={j} className={cn("mb-5", j === pair.length - 1 && "mb-0")}>
            <div className="mb-2 flex items-center justify-between border-b border-slate-300 pb-1">
              <div className="flex items-center gap-2">
                {b.period ? <span className="rounded border border-[#253C9D] px-1.5 py-0.5 text-[10px] font-bold text-[#253C9D]">P{b.period}</span> : null}
                <span className="rounded bg-[#253C9D] px-2 py-0.5 text-[10px] font-bold text-white">{b.phase}</span>
                <span className="text-[12.5px] font-bold text-[#172B55]">{b.title}</span>
              </div>
              <span className="text-[10.5px] font-semibold text-slate-500">{b.duration_minutes} min</span>
            </div>
            <div className="space-y-2 text-[11px] leading-relaxed text-slate-700">
              <p className="rounded border border-blue-200 bg-blue-50/60 px-2.5 py-1.5"><b className="text-blue-800">SAY ALOUD:</b> {b.say_aloud}</p>
              {b.analogy && <p className="rounded border border-amber-200 bg-amber-50/60 px-2.5 py-1.5"><b className="text-amber-800">{b.role ? "REAL LIFE:" : "ANALOGY:"}</b> {b.analogy}</p>}
              {b.board_work && <p className="whitespace-pre-line rounded border border-red-200 bg-red-50/50 px-2.5 py-1.5"><b className="text-red-700">BOARD WORK:</b> {b.board_work}</p>}
              {!!b.practice?.length && <div className="rounded border border-slate-200 px-2.5 py-1.5"><b>Questions (answers in italics):</b><ol className="mt-0.5 list-decimal pl-4">{b.practice.slice(0, 4).map((q, m) => <li key={m}>{q.question.split("\n")[0]}{q.options ? ` (${q.options.join(" / ")})` : ""} <i className="text-emerald-700">— {String(q.answer || "").split("\n")[0].slice(0, 140)}</i></li>)}</ol></div>}
              {b.check?.technique && <p><b>Check:</b> {b.check.technique}</p>}
              {b.worked_examples.slice(0, 1).map((w, k) => (
                <div key={k} className="rounded border border-slate-200 px-2.5 py-1.5">
                  <b>Worked example:</b> {w.question}
                  <ol className="mt-1 list-decimal pl-4">{w.steps.map((s, m) => <li key={m}>{s}</li>)}</ol>
                  <b className="text-emerald-700">Answer: {w.answer}</b>
                </div>
              ))}
              <p><b>Textbook:</b> {b.textbook_reference}</p>
              <p className="rounded border border-amber-200 bg-amber-50/40 px-2.5 py-1.5"><b>Support:</b> {b.differentiation.support} <b>Extension:</b> {b.differentiation.extension}</p>
            </div>
          </div>
        ))}
      </DocPage>
    );
  }
  return { title: c.title, meta: [c.board, `${c.grade} · ${c.subject}`, c.periods_count ? `${c.periods_count} periods · ${c.total_minutes} min` : `${c.blocks.length} × 5E · ${c.total_minutes} min`, "Lesson plan"], pages };
}

export function artifactDoc(kind: string, a: any, p: any): { title: string; meta: string[]; pages: React.ReactNode[] } {
  if (kind === "QUESTION_PAPER") {
    const secs = a.sections.filter((s: any) => a.sections.length <= 1 || s.count > 0);
    return {
      title: a.heading, meta: [`${a.total_marks} marks`, `${a.duration_min} min`, p.grade_name, p.subject_name],
      pages: [
        <DocPage key="qp">
          <DocHead title={a.heading} sub={`${p.grade_name} · ${p.subject_name} · Chapter: ${p.chapter} · Total marks: ${a.total_marks} · Duration: ${a.duration_min} minutes`} />
          <p className="mb-1 text-[11px] text-slate-500">Instructions: Attempt all sections. Marks are indicated against each question.</p>
          {secs.map((s: any) => (
            <div key={s.name} className="mt-4">
              <div className="flex items-center justify-between border-b border-slate-300 pb-1">
                <span className="text-[13px] font-bold text-[#172B55]">Section {s.name} — {s.label}</span>
                <span className="text-[11px] font-semibold text-slate-500">{s.count} × {s.marks_each} = {s.count * s.marks_each} marks</span>
              </div>
              <p className="mb-2 mt-1 text-[10.5px] italic text-slate-500">{s.instruction}</p>
              <div className="space-y-2.5">
                {s.questions.map((q: any, i: number) => (
                  <div key={i}>
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-[11.5px] leading-relaxed text-slate-800">Q{i + 1}. {q.q}</span>
                      <span className="shrink-0 text-[10.5px] font-semibold text-slate-500">[{s.marks_each}]</span>
                    </div>
                    {q.options && (
                      <div className="mt-1 grid grid-cols-2 gap-x-4 pl-4">
                        {q.options.map((o: string, j: number) => (
                          <div key={j} className="flex items-center gap-2 text-[11px] text-slate-700">
                            <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-400 text-[9px] font-bold">{String.fromCharCode(65 + j)}</span>{o}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {a.answer_key_note && <p className="mt-6 border-t border-slate-200 pt-2 text-[10px] italic text-slate-400">{a.answer_key_note}</p>}
        </DocPage>,
        <DocPage key="key">
          <DocHead title={`${a.heading} — Answer key & marking scheme`} sub="Teacher-facing — keep separate from the student paper" />
          {secs.map((s: any) => (
            <div key={s.name} className="mt-3">
              <div className="border-b border-slate-300 pb-0.5 text-[12.5px] font-bold text-[#172B55]">Section {s.name}</div>
              <div className="mt-1.5 space-y-1.5">
                {s.questions.map((q: any, i: number) => (
                  <div key={i} className="text-[11px] leading-relaxed text-slate-700">
                    <b>A{i + 1}.</b> {q.answer || "— see marking scheme"}{q.options ? <span className="text-emerald-700"> ({q.answer})</span> : null}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </DocPage>,
      ],
    };
  }
  if (kind === "WORKSHEET") {
    return {
      title: a.heading, meta: [`${a.count} questions`, a.difficulty, a.include_diagrams ? "with diagrams" : "no diagrams"],
      pages: [
        <DocPage key="ws">
          <DocHead title={a.heading} sub={`${p.grade_name} · ${p.subject_name} · ${p.chapter} · ${a.difficulty}`} />
          <div className="mb-4 flex gap-6 border-b border-slate-200 pb-2 text-[11px]">
            <span className="flex-1 text-slate-500">Name: <span className="ml-1 inline-block w-40 border-b border-slate-300" /></span>
            <span className="text-slate-500">Date: <span className="ml-1 inline-block w-24 border-b border-slate-300" /></span>
            <span className="text-slate-500">Marks: <span className="ml-1 inline-block w-12 border-b border-slate-300" /> / {a.count}</span>
          </div>
          <div className="space-y-3.5">
            {a.questions.map((q: any, i: number) => (
              <div key={i}>
                <div className="text-[11.5px] font-medium leading-relaxed text-slate-800">Q{i + 1}. {q.q} <span className="text-slate-400">[{a.difficulty.startsWith("Easy") ? "1" : "2"}]</span></div>
                <div className="mt-1 h-8 border-b border-dashed border-slate-200" />
              </div>
            ))}
            {a.diagram_note && <div className="mt-2 rounded border border-red-200 bg-red-50/50 px-3 py-2 text-[10.5px] text-red-800"><b>Diagram task:</b> {a.diagram_note}</div>}
          </div>
        </DocPage>,
        <DocPage key="key">
          <DocHead title={`${a.heading} — Teacher answer key`} sub="Keep separate from the student copy" />
          <div className="space-y-2">
            {a.questions.map((q: any, i: number) => (
              <div key={i} className="text-[11.5px] text-slate-700"><b>A{i + 1}.</b> {q.a}</div>
            ))}
          </div>
        </DocPage>,
      ],
    };
  }
  if (kind === "ASSESSMENT") {
    return {
      title: a.heading, meta: [a.kind, `${a.points} points`],
      pages: [
        <DocPage key="as">
          <DocHead title={a.heading} sub={`${a.kind} · ${p.grade_name} · ${p.subject_name} · ${p.chapter} · ${a.points} points`} />
          <h2 className="mb-1.5 text-[12.5px] font-bold text-[#172B55]">Rubric — aligned to success criteria</h2>
          <table className="mb-4 w-full border-collapse text-[11px]">
            <thead><tr className="border-b border-slate-300"><th className="py-1.5 text-left font-semibold text-slate-500">Criterion</th><th className="py-1.5 text-left font-semibold text-slate-500">Target band</th></tr></thead>
            <tbody>{a.rubric.map((r: any, i: number) => <tr key={i} className="border-b border-slate-100"><td className="py-1.5 pr-3 text-slate-800">{r.criterion}</td><td className="py-1.5 text-slate-600">{r.band}</td></tr>)}</tbody>
          </table>
          <h2 className="mb-1.5 text-[12.5px] font-bold text-[#172B55]">Items</h2>
          <div className="space-y-3">
            {a.items.map((it: any, i: number) => (
              <div key={i} className="rounded border border-slate-200 px-3 py-2">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[11.5px] text-slate-800">{i + 1}. {it.q}</span>
                  <span className="shrink-0 rounded bg-lx-soft px-1.5 py-0.5 text-[10px] font-bold text-lx-primary">{it.type} · {it.points} pts</span>
                </div>
                <div className="mt-1 text-[10.5px] text-slate-500"><b>Key:</b> {it.key}</div>
              </div>
            ))}
          </div>
        </DocPage>,
      ],
    };
  }
  if (kind === "HOMEWORK") {
    return {
      title: a.heading, meta: [`${a.minutes} min`, a.mode, a.parent_note ? "with parent note" : ""],
      pages: [
        <DocPage key="hw">
          <DocHead title={a.heading} sub={`${p.grade_name} · ${p.subject_name} · ${p.chapter} · ${a.estimated_note}`} />
          <div className="mb-3 flex gap-6 border-b border-slate-200 pb-2 text-[11px]">
            <span className="flex-1 text-slate-500">Name: <span className="ml-1 inline-block w-40 border-b border-slate-300" /></span>
            <span className="text-slate-500">Due: <span className="ml-1 inline-block w-24 border-b border-slate-300" /></span>
          </div>
          <ol className="space-y-3">
            {a.tasks.map((t: string, i: number) => (
              <li key={i} className="text-[11.5px] leading-relaxed text-slate-800"><b>{i + 1}.</b> {t}<div className="mt-1 h-6 border-b border-dashed border-slate-200" /></li>
            ))}
          </ol>
          {a.parent_line && <p className="mt-6 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">{a.parent_line}</p>}
        </DocPage>,
      ],
    };
  }
  // PPT — 2 slides per A4 page with speaker notes
  const pages: React.ReactNode[] = [];
  for (let i = 0; i < a.slides.length; i += 2) {
    const pair = a.slides.slice(i, i + 2);
    pages.push(
      <DocPage key={`s${i}`}>
        {pair.map((s: any, j: number) => (
          <div key={j} className={cn("mb-4", j === pair.length - 1 && "mb-0")}>
            <div className="overflow-hidden rounded-lg border border-slate-300">
              <div className="bg-gradient-to-r from-[#253C9D] to-[#3048B8] px-4 py-2.5 text-[14px] font-bold text-white">{s.title}</div>
              <div className="min-h-[130px] bg-white px-4 py-3">
                <ul className="space-y-1.5">{(s.bullets || []).map((b: string, k: number) => <li key={k} className="flex gap-2 text-[11px] leading-relaxed text-slate-700"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#3048B8]" />{b}</li>)}</ul>
              </div>
              <div className="border-t border-slate-200 bg-slate-50 px-4 py-1.5 text-[9.5px] text-slate-500">Slide {i + j + 1} · {a.style}</div>
            </div>
            <div className="mt-1.5 rounded border border-amber-200 bg-amber-50/60 px-3 py-1.5 text-[10px] leading-relaxed text-amber-900"><b>Speaker notes:</b> {s.notes}</div>
          </div>
        ))}
      </DocPage>
    );
  }
  return { title: a.heading, meta: [`${a.slides.length} slides`, a.style, "speaker notes included"], pages };
}
