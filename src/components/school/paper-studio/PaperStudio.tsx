"use client";
import React from "react";
import {
  ArrowRight, BookOpen, CheckCircle2, ClipboardCheck, FileText, GraduationCap, Layers, Library, ListChecks, Loader2, PenTool, ScrollText, Shapes, Sparkles, Users, Wand2, Zap,
} from "lucide-react";
import { Banner, ErrorState, Hero, KpiCard, LoadingSkeleton, Panel, TabBar } from "../shared";
import { toast } from "@/hooks/use-toast";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { KIND_LABEL, StatusPill, Stepper, fmtDate, ps } from "./common";
import { BlueprintStep, CurriculumStep, blankDraft, type Draft, type Kind } from "./Wizard";
import { PaperEditor } from "./Editor";
import { QuestionBank, SavedPapers, SyllabusAdmin } from "./Library";

const CELL = ["School Admin", "Principal", "HOD"];

/** AI Academic Studio — Paper Studio: question papers, quizzes and homework from Nursery to Grade 12. */
export function PaperStudio({ openPaper }: { openPaper?: number } = {}) {
  const role = useApp((s) => s.user?.role) || "";
  const [tab, setTab] = React.useState<"home" | "create" | "papers" | "bank" | "syllabus">("home");
  const [step, setStep] = React.useState(1);
  const [openId, setOpenId] = React.useState<number | null>(null);
  const [catalog, setCatalog] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [listKind, setListKind] = React.useState("");

  const loadCatalog = React.useCallback(() => { setErr(""); ps("/catalog").then(setCatalog).catch((e) => setErr(e.message)); }, []);
  React.useEffect(loadCatalog, [loadCatalog]);

  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...(d as Draft), ...p }));
  const start = (kind: Kind) => { setDraft(blankDraft(kind, catalog?.schoolBoard || "CBSE", catalog?.currentYear || "")); setOpenId(null); setStep(1); setTab("create"); };
  const open = (id: number) => { setOpenId(id); setStep(3); setTab("create"); };
  // Opened from elsewhere (e.g. a lesson-plan conversion): go straight to that paper.
  React.useEffect(() => { if (openPaper) open(openPaper); }, [openPaper]);

  async function generate() {
    if (!draft) return;
    setBusy(true);
    try {
      const sections = draft.sections.map((s) => ({ ...s }));
      const p = await ps<any>("/generate", "POST", {
        kind: draft.kind, board: draft.board, grade: draft.grade, subject: draft.subject, year: draft.year, chapterIds: draft.chapterIds,
        sections, sets: draft.kind === "paper" ? draft.sets : ["A"], setMode: draft.setMode, title: draft.title || undefined, examDate: draft.examDate, duration: draft.duration,
        instructions: draft.instructions.split("\n").map((x) => x.trim()).filter(Boolean),
        header: { examName: draft.examName, showNameBox: draft.showNameBox, showRollBox: draft.showRollBox },
        settings: { answerLines: draft.answerLines, showMarks: draft.showMarks },
        homework: draft.kind === "homework" ? { dueDays: draft.dueDays, parentNote: draft.parentNote, estMinutes: draft.duration } : undefined,
      });
      toast({ title: `${KIND_LABEL[p.kind]} ready`, description: `${p.code} · ${Object.keys(p.sets).length > 1 ? `Sets ${Object.keys(p.sets).join(", ")} · ` : ""}${p.totalMarks ?? ""} marks` });
      setOpenId(p.id); setStep(3);
    } catch (e: any) { toast({ title: "Could not generate", description: e.message, variant: "destructive" }); } finally { setBusy(false); }
  }

  if (err) return <ErrorState message={err} onRetry={loadCatalog} />;
  if (!catalog) return <div className="space-y-4"><Hero title="AI Academic Studio — Paper Studio" subtitle="Loading boards and syllabus…" icon={ScrollText} /><LoadingSkeleton rows={6} /></div>;

  const inFlow = tab === "create";
  return (
    <div className="space-y-4">
      <Hero title="AI Academic Studio — Paper Studio" icon={ScrollText}
        subtitle={`Question papers, quizzes and homework for Nursery to Grade 12 · ${catalog.boards.length} boards · Session ${catalog.currentYear}`}>
        <TabBar value={tab} onChange={(k) => { setTab(k as any); if (k === "create" && !draft && !openId) start("paper"); }} tabs={[
          { key: "home", label: "Home" }, { key: "create", label: "Create" }, { key: "papers", label: "Saved papers" }, { key: "bank", label: "Question bank" }, { key: "syllabus", label: "Syllabus" },
        ]} />
      </Hero>

      {tab === "home" && <Home catalog={catalog} onStart={start} onOpen={open} onList={(k) => { setListKind(k); setTab("papers"); }} />}

      {inFlow && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Stepper step={step} onStep={(n) => { if (n === 3 && !openId) return; if (n < 3 && openId && !draft) return; setStep(n); }}
              canGo={(n) => (n === 3 ? !!openId : !!draft && (n === 1 || !!draft.chapterIds.length))} />
            {step < 3 && draft && (
              <div className="inline-flex rounded-xl border border-lx-border bg-white p-0.5">
                {(["paper", "quiz", "homework"] as Kind[]).map((k) => {
                  const I = k === "paper" ? FileText : k === "quiz" ? Zap : BookOpen;
                  return <button key={k} onClick={() => set({ kind: k, sections: [], templateId: "", duration: k === "quiz" ? 15 : k === "homework" ? 40 : 90, sets: k === "paper" ? draft.sets : ["A"], answerLines: k !== "quiz" })}
                    className={cn("flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold", draft.kind === k ? "bg-[#1E2A78] text-white" : "text-slate-600 hover:bg-slate-50")}><I className="h-3.5 w-3.5" />{KIND_LABEL[k]}</button>;
                })}
              </div>
            )}
          </div>
          {step === 1 && draft && <CurriculumStep catalog={catalog} draft={draft} set={set} onNext={() => setStep(2)} />}
          {step === 2 && draft && <BlueprintStep catalog={catalog} draft={draft} set={set} busy={busy} onBack={() => setStep(1)} onGenerate={generate} />}
          {step === 3 && openId && <PaperEditor key={openId} id={openId} catalog={catalog} onOpen={(id) => setOpenId(id)} onBack={() => { if (draft) setStep(2); else { setOpenId(null); setTab("papers"); } }} />}
          {busy && step === 2 && <div className="fixed inset-0 z-40 flex items-center justify-center bg-white/50 backdrop-blur-[1px]"><div className="flex items-center gap-3 rounded-2xl bg-white px-5 py-4 shadow-2xl"><Loader2 className="h-5 w-5 animate-spin text-[#1E2A78]" /><span className="text-[13px] font-semibold text-lx-navy">Writing questions, answer keys and sets…</span></div></div>}
        </div>
      )}

      {tab === "papers" && <SavedPapers key={listKind} initialKind={listKind} onOpen={(id) => { setDraft(null); open(id); }} />}
      {tab === "bank" && <QuestionBank catalog={catalog} onOpen={(id) => { setDraft(null); open(id); }} />}
      {tab === "syllabus" && <SyllabusAdmin catalog={catalog} canEdit={CELL.includes(role)} />}
    </div>
  );
}

function Home({ catalog, onStart, onOpen, onList }: { catalog: any; onStart: (k: Kind) => void; onOpen: (id: number) => void; onList: (k: string) => void }) {
  const role = useApp((s) => s.user?.role) || "";
  const [st, setSt] = React.useState<any>(null);
  React.useEffect(() => { ps("/stats").then(setSt).catch(() => setSt({ recent: [], pending: [] })); }, []);
  const cards: { k: Kind; t: string; d: string; i: any; tone: string; pts: string[] }[] = [
    { k: "paper", t: "Question paper", d: "Unit tests, periodic tests, half-yearly and board-pattern papers with answer key and marking scheme.", i: FileText, tone: "from-[#1E2A78] to-[#3048B8]", pts: ["Board patterns for every grade", "Sets A / B / C with different questions", "Internal choice (OR), case-based, A–R"] },
    { k: "quiz", t: "Quick quiz", d: "Short objective quizzes for a class check — MCQ, true/false, fill-ups, match, picture questions.", i: Zap, tone: "from-[#7C3AED] to-[#A855F7]", pts: ["10–20 questions in seconds", "Auto answer key", "Picture quizzes for KG and primary"] },
    { k: "homework", t: "Homework", d: "Practice sheets with due date and a note for parents — fill-ups, short answers and problems.", i: BookOpen, tone: "from-[#047857] to-[#10B981]", pts: ["Graded practice", "Due date and parent note", "Answer key for checking"] },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-3">
        {cards.map((c) => (
          <button key={c.k} onClick={() => onStart(c.k)} className="group relative overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,.04)] transition-all hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(15,23,42,.10)]">
            <div className={cn("mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg", c.tone)}><c.i className="h-5 w-5" /></div>
            <div className="text-[16px] font-bold text-[#0B1020]">New {c.t.toLowerCase()}</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-slate-600">{c.d}</p>
            <ul className="mt-2.5 space-y-1">{c.pts.map((p) => <li key={p} className="flex items-center gap-1.5 text-[12px] text-slate-600"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />{p}</li>)}</ul>
            <div className="mt-3 flex items-center gap-1 text-[12.5px] font-bold text-[#1E2A78]">Start <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Question papers" value={st?.papers ?? "—"} icon={FileText} context="Generated and saved" />
        <KpiCard label="Quizzes & homework" value={st ? st.quizzes + st.homework : "—"} icon={Zap} tone="text-violet-700 bg-violet-50" context={st ? `${st.quizzes} quizzes · ${st.homework} homework` : ""} />
        <KpiCard label="Awaiting review" value={st?.submitted ?? "—"} icon={ClipboardCheck} tone="text-amber-700 bg-amber-50" context="Submitted to the exam cell" />
        <KpiCard label="Question bank" value={st?.bank ?? "—"} icon={Library} tone="text-emerald-700 bg-emerald-50" context={st ? `${st.allotted} papers allotted to students` : ""} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel title="Recent" actions={<button className="text-[12px] font-semibold text-[#1E2A78] hover:underline" onClick={() => onList("")}>See all</button>}>
          {!st ? <LoadingSkeleton rows={3} /> : !st.recent.length ? <p className="py-6 text-center text-[12.5px] text-slate-500">No papers yet. Start with one of the cards above.</p> : (
            <ul className="divide-y divide-lx-border">
              {st.recent.map((r: any) => (
                <li key={r.id}><button onClick={() => onOpen(r.id)} className="flex w-full items-center gap-3 py-2 text-left hover:bg-[#F7F9FE]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF1F8] text-[#1E2A78]">{r.kind === "quiz" ? <Zap className="h-4 w-4" /> : r.kind === "homework" ? <BookOpen className="h-4 w-4" /> : <FileText className="h-4 w-4" />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold text-[#0B1020]">{r.title}</span><span className="text-[11.5px] text-slate-500">{r.code} · {r.grade} · {r.subject}{r.kind !== "homework" ? ` · ${r.total_marks} marks` : ""}{String(r.sets).includes(",") ? ` · Sets ${r.sets.split(",").join("/")}` : ""}</span></span>
                  <StatusPill status={r.status} />
                </button></li>
              ))}
            </ul>
          )}
        </Panel>
        <div className="space-y-4">
          {CELL.includes(role) && (
            <Panel title="Exam cell — waiting for your review">
              {!st ? <LoadingSkeleton rows={2} /> : !st.pending.length ? <p className="text-[12.5px] text-slate-500">Nothing to review right now.</p> : (
                <ul className="space-y-1.5">{st.pending.map((r: any) => <li key={r.id}><button onClick={() => onOpen(r.id)} className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-1.5 text-left text-[12.5px] hover:bg-amber-50"><span className="min-w-0 truncate"><b>{r.code}</b> · {r.title}<span className="block text-[11px] text-slate-500">{r.created_by} · {fmtDate(r.updated_at)}</span></span><ArrowRight className="h-4 w-4 shrink-0 text-amber-700" /></button></li>)}</ul>
              )}
            </Panel>
          )}
          <Panel title="How it works">
            <ol className="space-y-2.5 text-[12.5px]">
              {[
                { i: GraduationCap, t: "Curriculum", d: `Board, grade, subject and chapters for session ${catalog.currentYear}.` },
                { i: Layers, t: "Blueprint", d: "Pick a pattern, adjust sections, marks, difficulty, OR choices and sets." },
                { i: PenTool, t: "Preview & edit", d: "Click any question: regenerate, replace, edit or add a diagram. Print the paper, answer key and marking scheme." },
                { i: Users, t: "Allot & share", d: "Give Sets A/B/C to students bench-wise, submit for review and make quizzes or homework from the paper." },
              ].map((s, n) => (
                <li key={s.t} className="flex gap-2.5"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EEF1F8] text-[#1E2A78]"><s.i className="h-4 w-4" /></span><span><b className="text-[#0B1020]">{n + 1}. {s.t}</b><span className="block text-slate-500">{s.d}</span></span></li>
              ))}
            </ol>
          </Panel>
          <Banner tone="ai" title="About the questions">
            Questions come from worked generators (maths, physics, chemistry, accountancy and grammar — answers are calculated), concept notes written for each chapter, the board question registry and your school's own bank. Anything drafted only from a topic name is marked <b>Review</b> so a teacher checks it before printing.
          </Banner>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-[11.5px] text-slate-500">
        <span className="flex items-center gap-1"><Shapes className="h-3.5 w-3.5" />{catalog.diagrams?.length || 0} ready diagrams</span>·
        <span className="flex items-center gap-1"><ListChecks className="h-3.5 w-3.5" />{Object.keys(catalog.types || {}).length} question types</span>·
        <span className="flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" />Boards: {catalog.boards.map((b: any) => b.name).join(", ")}</span>
      </div>
    </div>
  );
}
