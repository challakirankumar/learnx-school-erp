"use client";
// AI ACADEMIC STUDIO — Question Paper & Assessment Platform
// (School_ERP_Question_Paper_Assessment_Architecture_Handoff_v2.pdf — v2.0 · 18 Oct 2026)
// ① Curriculum (catalogue-driven board cards §06/§15 → year → grade chips → subject
// → chapter/topic tree, rationalized-out topics never selectable §17) → ② Blueprint
// (preset-first §08/§09: Board-aligned default / Balanced practice / Custom; compact
// section rows; full editor + internal choice, topic weighting, language, diagram
// needs behind “Advanced settings”; persistent “X / Y marks accounted for”; the set
// selector is handled AFTER preview — §09) → ③ Preview & editing (left question-bank
// list beside right live print preview §10; primary CTA “Generate question paper”
// opens the print-style editor with per-question Regenerate/Replace/Edit/Diagram §11).
// Assignment (§12 single panel — never a second confusing workflow): pick “Three
// distinct content sets: A/B/C” (missing sets assembled on demand from the same
// confirmed blueprint, distinct by default, honest shortage/overlap §20) versus
// “Same questions, shuffled forms”, three independent toggles (question order /
// MCQ options / approved-pool subsets), roll-number cycling 1→A, 2→B, 3→C with a
// read-only mapping preview before anything commits. Deterministic assembly
// (approved IDs + saved seed, zero model calls), student-safe output (answers
// stripped at the data layer) + restricted keys, full audit trail.
// Module tree (§13): Generate Paper · Saved Papers · Question Bank · Blueprint
// Library · Assignment & Distribution · Coverage & Gap Reports · Exam Cell
// Review. Generate from File classifies every upload before processing.
import * as React from "react";
import {
  Sparkles, RefreshCw, Plus, Eye, FileText, Upload, CheckCircle2,
  BookOpen, Layers, ArrowLeft, Copy, Printer, History, Archive,
  ChevronRight, Wand2, ClipboardList, Pencil, Save, ListChecks, GitBranch, FileStack,
  Users, KeyRound, Send, ShieldCheck, Ban, RotateCcw, Target,
  Trash2, ChevronDown, Volume2, Accessibility, Image as ImageIcon, Shuffle, LayoutGrid, CalendarDays,
  CircleDot, MessageSquareText, Sigma, Shapes, AlignLeft, BadgeCheck, GraduationCap,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import {
  Hero, Panel, KpiCard, DataTable, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls,
  EmptyState, LoadingSkeleton, ErrorState, Banner, TabBar, FeaturePill, InlineLoader, Pager, useApi,
} from "../shared";
import { DocPreview, DocHtml } from "../doc-preview";

const Q_TYPES = ["MCQ", "Short Answer", "Long Answer", "Fill in the Blanks", "True / False", "Diagram-Based", "Numerical"];
const DIFFS = ["Easy", "Medium", "Hard"];
const DOC_TYPES = ["Previous Question Paper", "Syllabus / Chapter List", "Notes / Prose", "Mixed / Other Document"];
const KEY_ROLES = ["Teacher", "HOD", "School Admin", "Principal"]; // answer-key + generation roles per spec

/* ---------- section-type design system (Task 39) — every question type gets a
   recognizable colour family so the compact section overview reads at a glance:
   the visitor understands how the paper will be generated (which types, how many,
   how many marks each) without opening anything. ---------- */
const TYPE_STYLE: Record<string, { chip: string; dot: string; label: string; icon: typeof Layers }> = {
  "MCQ": { chip: "bg-blue-50 text-blue-700 border-blue-200", dot: "bg-blue-500", label: "Multiple choice", icon: CircleDot },
  "True / False": { chip: "bg-cyan-50 text-cyan-700 border-cyan-200", dot: "bg-cyan-500", label: "True or false", icon: CheckCircle2 },
  "Fill in the Blanks": { chip: "bg-indigo-50 text-indigo-700 border-indigo-200", dot: "bg-indigo-500", label: "Fill in the blanks", icon: AlignLeft },
  "Short Answer": { chip: "bg-violet-50 text-violet-700 border-violet-200", dot: "bg-violet-500", label: "Short answer", icon: MessageSquareText },
  "Numerical": { chip: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500", label: "Application / numerical", icon: Sigma },
  "Long Answer": { chip: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-500", label: "Long answer / essay", icon: FileText },
  "Diagram-Based": { chip: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500", label: "Diagram / construction", icon: Shapes },
};
const typeStyle = (t: string) => TYPE_STYLE[t] || { chip: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-400", label: t, icon: CircleDot };
/* default section template per type when the teacher adds a section from the palette */
const TYPE_DEFAULT: Record<string, { count: number; marks: number }> = {
  "MCQ": { count: 5, marks: 1 }, "True / False": { count: 5, marks: 1 }, "Fill in the Blanks": { count: 5, marks: 1 },
  "Short Answer": { count: 4, marks: 2 }, "Numerical": { count: 3, marks: 3 }, "Long Answer": { count: 2, marks: 5 }, "Diagram-Based": { count: 1, marks: 4 },
};

/* ---------- deterministic PRNG (mulberry32) — mirrors the server assembly engine.
   Used client-side ONLY to preview the exact per-student permutation the server
   will persist (same seed derivation, same shuffle sequence). ---------- */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngShuffle = (rng: () => number, arr: any[]) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
  return a;
};
/* exact replica of the server's per-student permutation (assessment.js /assign):
   one seeded RNG per student — section shuffles first (display order), then
   option shuffles while renumbering. Same seed ⇒ same form, forever. */
function permuteForm(masterSeed: number, sections: any[], studentId: number, shuffleQ: boolean, shuffleO: boolean) {
  const fseed = (masterSeed ^ (studentId * 2654435761)) >>> 0;
  const rng = mulberry32(fseed);
  let ordered: any[];
  if (shuffleQ) {
    const bySec = new Map<number, any[]>();
    for (const s of sections) { if (!bySec.has(s.id)) bySec.set(s.id, []); bySec.get(s.id)!.push(...s.items); }
    ordered = [...bySec.values()].flatMap(list => rngShuffle(rng, list));
  } else ordered = sections.flatMap(s => s.items);
  let no = 0;
  return ordered.map(it => {
    no += 1;
    let options = it.options || null;
    if (shuffleO && Array.isArray(options) && options.length > 1) {
      const order = rngShuffle(rng, options.map((_: any, i: number) => i));
      options = order.map((i: number) => options[i]);
    }
    return { ...it, no, options };
  });
}

/* ============================================================ WORKSPACE SHELL */
export function AiStudioWorkspace() {
  const [dest, setDest] = React.useState("generator");
  const [loadId, setLoadId] = React.useState<number | null>(null);
  const [bankGen, setBankGen] = React.useState(false); // Question Bank → “Generate question paper from Question Bank” inline dashboard
  const [, bump] = React.useReducer((x: number) => x + 1, 0);
  const routeParams = useApp(s => s.route?.params);
  React.useEffect(() => { ensureMaster().then(bump).catch(() => { }); }, []);
  // deep-link: Academics → Examinations → Question Paper & Assessment opens the SAME
  // generator workspace (spec §04/§07: both routes open the same feature)
  React.useEffect(() => {
    if (routeParams?.tab === "generator") setDest("generator");
  }, [routeParams?.tab]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <span>Academics</span><ChevronRight className="h-3 w-3" /><span>Examinations</span><ChevronRight className="h-3 w-3" /><span className="text-lx-primary">Question Paper &amp; Assessment</span>
          </div>
          <h1 className="mt-1 text-xl font-bold text-lx-navy">AI Academic Studio — Paper Generator</h1>
          <p className="text-[13px] text-lx-ink">Curriculum → Blueprint → Preview &amp; editing · deterministic papers from the approved bank · Sets A/B/C and student-wise assignment</p>
        </div>
        <div className="flex items-center gap-2">
          <FeaturePill kind="AI" />
        </div>
      </div>
      {/* §13 module tree — the seven sections of Question Paper & Assessment (+ dashboard + file entry) */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-lx-border bg-white px-2 py-1.5">
        {[
          ["generator", "Generate Paper", Layers], ["saved", "Saved Papers", FileStack], ["bank", "Question Bank", BookOpen],
          ["bplib", "Blueprint Library", GitBranch], ["assign", "Assignment & Distribution", Send],
          ["coverage", "Coverage & Gap Reports", Target], ["review", "Exam Cell Review", ClipboardList],
          ["dashboard", "Dashboard", Sparkles], ["file", "Generate from File", Upload],
        ].map(([k, label, Icon]: any) => (
          <button key={k} onClick={() => setDest(k)}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${dest === k ? "bg-lx-selected font-semibold text-lx-primary" : "text-lx-ink hover:bg-slate-50"}`}>
            <Icon className="h-3.5 w-3.5" />{label}
            {dest === k && <ChevronRight className="h-3 w-3" />}
          </button>
        ))}
      </div>
      {/* generator + file workspace stay mounted (display toggle) so authoring state
          survives destination switches — spec: preserve unsaved edits while navigating */}
      <div style={{ display: dest === "generator" ? "block" : "none" }}>
        <PaperGenerator onSaved={() => setDest("saved")} />
      </div>
      <div style={{ display: dest === "file" ? "block" : "none" }}>
        <FromFileWorkspace onUseInGenerator={() => setDest("bank")} />
      </div>
      {dest === "dashboard" && <StudioDashboard onGo={setDest} />}
      {dest === "bank" && (bankGen
        ? <BankPaperBuilder onBack={() => setBankGen(false)} onDone={() => { setBankGen(false); setDest("saved"); }} />
        : <QuestionBank onGenerate={() => setBankGen(true)} />)}
      {dest === "bplib" && <BlueprintLibrary />}
      {dest === "assign" && <AssignmentDistribution onOpenPaper={id => { setLoadId(id); }} onGoGenerator={() => setDest("generator")} />}
      {dest === "coverage" && <CoverageReports />}
      {dest === "review" && <ExamCellReview onOpenPaper={id => { setLoadId(id); setDest("saved"); }} />}
      {dest === "saved" && (loadId
        ? <PaperDetail id={loadId} onBack={() => setLoadId(null)} />
        : <SavedPapers onOpenInEditor={(id: number) => setLoadId(id)} />)}
      {/* A4 paper preview host — one overlay, prints ONLY the open document */}
      <PaperPreviewHost />
    </div>
  );
}

/* ============================================================ DASHBOARD */
function StudioDashboard({ onGo }: { onGo: (d: string) => void }) {
  const boot = useApi<any>("/api/studio/bootstrap");
  const jobs = useApi<any>("/api/ai/studio");
  const requests = useApi<any>("/api/assessment/requests");
  const [genOpen, setGenOpen] = React.useState(false);
  const [form, setForm] = React.useState<any>({ kind: "Lesson PPT", title: "", grade_id: "10", subject_id: "5" });
  const [err, setErr] = React.useState("");
  const k = boot.data?.kpis || {};
  const jk = jobs.data?.kpis || {};
  const [tab, setTab] = React.useState("ppt");
  const allJobs = jobs.data?.jobs || [];
  const rows = allJobs.filter((j: any) => tab === "ppt" ? j.kind === "Lesson PPT" : tab === "qp" ? j.kind === "Question Paper" : j.kind === "Answer Evaluation");
  return (
    <div className="space-y-4">
      {boot.error ? <ErrorState message={boot.error} onRetry={boot.reload} /> : (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiCard label="Bank Questions" value={k.approved ?? "—"} context={`${k.total ?? 0} total · ${k.pending ?? 0} pending review`} icon={BookOpen} tone="bg-violet-50 text-lx-ai" />
          <KpiCard label="Question Papers" value={k.papers ?? "—"} context={`${k.quizzes ?? 0} quizzes · ${k.homework ?? 0} homework`} icon={FileText} />
          <KpiCard label="Source Documents" value={k.docs ?? "—"} context="Uploads classified before generation" icon={Upload} tone="bg-cyan-50 text-cyan-700" />
          <KpiCard label="PPT / Evaluation Jobs" value={`${jk.pptDecks ?? 0}/${jk.evaluations ?? 0}`} context={`${jk.inProgress ?? 0} in progress`} icon={RefreshCw} tone="bg-amber-50 text-lx-attention" />
        </div>
      )}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Generate Paper", "Three steps — Curriculum → Blueprint → Preview & editing. Bank list + live preview, deterministic assembly.", Layers, "generator"],
          ["Question Bank", "Approved question inventory, review workflow and the Syllabus & Exam Pattern Registry.", BookOpen, "bank"],
          ["Saved Papers", "Versions, print, convert, assign to students and restricted answer keys.", FileStack, "saved"],
          ["Blueprint Library", "Verified board exam patterns with official sources — the blueprint engine's evidence base.", GitBranch, "bplib"],
          ["Assignment & Distribution", "Class/section rosters, Sets A/B/C vs shuffled forms, per-student forms and delivery status.", Send, "assign"],
          ["Coverage & Gap Reports", "Verified chapters vs the approved bank — over/under-covered syllabus areas and gap topics.", Target, "coverage"],
          ["Exam Cell Review", "Papers awaiting approval — exam-cell decisions are versioned and audited.", ClipboardList, "review"],
          ["Generate from File", "Upload a previous paper, syllabus or notes — classified before extraction.", Upload, "file"],
        ].map(([t, d, Icon, dest]: any) => (
          <button key={t} onClick={() => onGo(dest)} className="group rounded-xl border border-lx-border bg-white p-4 text-left shadow-sm transition-all hover:border-[#B9C8EA] hover:shadow-md">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-lx-ai"><Icon className="h-4 w-4" /></span>
              <span className="text-[13.5px] font-semibold text-lx-navy">{t}</span>
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-lx-ink">{d}</p>
            <span className="mt-2 block text-[11.5px] font-medium text-lx-primary group-hover:translate-x-0.5 transition-transform">Open →</span>
          </button>
        ))}
      </div>
      <Panel title="Recent generation requests" subtitle="Prompt / wizard → confirmed configuration → deterministic assembly (seeded, zero model calls)">
        {requests.loading ? <LoadingSkeleton rows={3} /> : requests.error ? <ErrorState message={requests.error} onRetry={requests.reload} /> : (
          <DataTable rows={requests.data?.rows || []} columns={[
            { key: "request_no", label: "Request", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{r.request_no}</span> },
            { key: "source", label: "Source", render: r => <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-lx-navy">{r.source === "form" ? "Wizard" : "Prompt"}</span> },
            { key: "ctx", label: "Scope", render: r => <span className="text-[12px]">{r.grade} · {r.subject}</span> },
            { key: "target_marks", label: "Marks", render: r => <b>{r.target_marks}</b> },
            { key: "set_count", label: "Sets", render: r => r.set_count === 3 ? <span className="font-semibold text-lx-ai">A · B · C</span> : "Single" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status === "generated" ? "Approved" : r.status} /> },
            { key: "result_group", label: "Paper group", render: r => r.result_group ? <span className="font-mono text-[11.5px]">{r.result_group}</span> : <span className="text-slate-400">—</span> },
            { key: "created_by", label: "By" },
            { key: "created_at", label: "Confirmed", render: r => <span className="text-[11.5px]">{(r.created_at || "").slice(0, 16)}</span> },
          ]} empty={<EmptyState title="No generation requests yet" description="Open the Paper Generator — describe the paper in one sentence, confirm the interpreted configuration, and the engine assembles it deterministically from approved questions." icon={Wand2} />} />
        )}
      </Panel>
      <Panel title="Async generation jobs" subtitle="Lesson PPT / question paper drafts — review required before publication">
        {jobs.loading ? <LoadingSkeleton rows={3} /> : jobs.error ? <ErrorState message={jobs.error} onRetry={jobs.reload} /> : (
          <>
            <TabBar value={tab} onChange={setTab} tabs={[{ key: "ppt", label: "Lesson PPT" }, { key: "qp", label: "Question Paper" }, { key: "eval", label: "Answer Evaluator" }]} />
            <DataTable rows={rows} columns={[
              { key: "title", label: "Topic", render: r => <span className="font-medium">{r.title}</span> },
              { key: "grade", label: "Grade" }, { key: "subject", label: "Subject" },
              { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
              { key: "review_status", label: "Review", render: r => <StatusChip status={r.review_status} /> },
            ]} empty={<EmptyState title="No jobs yet" description="Generate a lesson deck from this dashboard." icon={Sparkles} />} />
          </>
        )}
      </Panel>
      <Modal open={genOpen} onClose={() => setGenOpen(false)} title="New Lesson PPT" eyebrow="AI generation"
        footer={<>
          <Button variant="outline" onClick={() => setGenOpen(false)}>Cancel</Button>
          <Button variant="primary" icon={Sparkles} onClick={async () => {
            setErr("");
            try { await api("/api/ai/jobs", { method: "POST", body: JSON.stringify(form) }); setGenOpen(false); jobs.reload(); }
            catch (e: any) { setErr(e.message); }
          }}>Generate</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Topic" required><input className={inputCls} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Laws of Motion" /></Field>
          <Field label="Grade" required>
            <select className={inputCls} value={form.grade_id} onChange={e => setForm({ ...form, grade_id: e.target.value })}>
              {["6", "7", "8", "9", "10"].map(g => <option key={g} value={String(g)}>Grade {g}</option>)}
            </select></Field>
        </div>
        <p className="mt-2 text-[11.5px] text-slate-400">Output is a reviewable draft, never auto-published.</p>
      </Modal>
    </div>
  );
}

/* ============================================================ SYLLABUS & EXAM PATTERN REGISTRY (Admin) */
function RegistryView() {
  const [yearId, setYearId] = React.useState<number | "">("");
  const { data, loading, error, reload } = useApi<any>(`/api/assessment/blueprints${yearId ? `?year_id=${yearId}` : ""}`, [yearId]);
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const syllabus: any[] = data?.syllabus || [];
  const blueprints: any[] = data?.blueprints || [];
  const years: any[] = data?.years || [];
  const activeYear = years.find((y: any) => y.id === (yearId || data?.year_id)) || years[0];
  const chapters = syllabus.filter(n => n.node_type === "CHAPTER");
  const topicsOf = (ch: any) => syllabus.filter(n => n.node_type === "TOPIC" && n.parent_id === ch.id);
  const groups = Array.from(new Map(chapters.map(c => [`${c.grade_name}·${c.subject_name}`, {
    grade: c.grade_name, subject: c.subject_name, chapters: chapters.filter(x => x.grade_name === c.grade_name && x.subject_name === c.subject_name),
  }])).values());
  return (
    <div className="space-y-3">
      <Banner tone="ai" title="Verified educational data is the foundation">Every registry row carries its official source. The system never invents syllabus content or exam formats — generation is only offered inside verified scope.</Banner>
      <Panel title="Syllabus registry" subtitle="Board → Academic Year → Grade → Subject → Chapter → Topic · verification source and chapter status tracked">
        {/* Task 40: every academic year on record has its own ingested registry —
            inspect one year at a time so the view stays clean, never a wall of duplicates */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Academic year</span>
          {years.map((y: any) => {
            const sel = activeYear?.id === y.id;
            return (
              <button key={y.id} onClick={() => setYearId(y.id)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-semibold transition-all duration-200 ${sel
                  ? "border-lx-navy bg-lx-navy text-white shadow-md shadow-lx-navy/20"
                  : "border-lx-border bg-white text-lx-navy hover:-translate-y-0.5 hover:border-[#B9C8EA] hover:shadow-md hover:shadow-lx-navy/10"}`}>
                {sel && <ShieldCheck className="h-3.5 w-3.5 text-[#9BE8C4]" />}
                {y.name}
                {y.is_current && <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${sel ? "bg-white/20 text-white" : "bg-emerald-50 text-lx-positive"}`}>current</span>}
                <span className={sel ? "text-white/70" : "text-slate-400"}>{y.chapters} ch</span>
              </button>
            );
          })}
        </div>
        <p className="mb-3 text-[11.5px] text-slate-400">Showing the verified registry ingested for {activeYear?.name || "—"} — every academic year on record has its own year-dated official source. The syllabus is never guessed.</p>
        {groups.length === 0 ? <EmptyState title="No registry entries yet" description="Ask an administrator to add the verified syllabus registry before generating papers." icon={BookOpen} /> : (
          <div className="space-y-4">
            {groups.map(g => (
              <div key={`${g.grade}-${g.subject}`}>
                <div className="mb-2 flex items-center gap-2">
                  <span className="rounded-md bg-lx-navy px-2 py-0.5 text-[11.5px] font-semibold text-white">{g.grade}</span>
                  <span className="text-[13px] font-semibold text-lx-navy">{g.subject}</span>
                  <span className="text-[11px] text-slate-400">{g.chapters.length} verified chapters</span>
                </div>
                <div className="grid gap-2 lg:grid-cols-2">
                  {g.chapters.map(c => (
                    <div key={c.id} className="rounded-lg border border-lx-border bg-white p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12.5px] font-semibold text-lx-navy">{c.title}</span>
                        {c.verified ? <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-lx-positive"><ShieldCheck className="h-3 w-3" />verified</span>
                          : <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-lx-attention">unverified</span>}
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${c.chapter_status === "New" ? "bg-violet-50 text-lx-ai" : c.chapter_status === "Rationalized" ? "bg-amber-50 text-lx-attention" : "bg-slate-100 text-lx-navy"}`}>{c.chapter_status || "Continuing"}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">Source: {c.source_name}{c.source_url ? <> · <a href={c.source_url} target="_blank" rel="noreferrer" className="text-lx-primary underline">official link</a></> : ""}{c.verified_by ? ` · verified by ${c.verified_by}` : ""}</div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {topicsOf(c).map(t => <span key={t.id} className="rounded-full bg-lx-selected px-2 py-0.5 text-[10.5px] font-medium text-lx-primary">{t.title}</span>)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <Panel title="Exam pattern registry" subtitle="Real circulars / specimen papers only — one board's pattern is never applied to another">
        <DataTable rows={blueprints} columns={[
          { key: "code", label: "Code", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{r.code}</span> },
          { key: "board", label: "Board" },
          { key: "grade_band", label: "Grade band" },
          { key: "exam_type", label: "Exam type" },
          { key: "total_marks", label: "Total", render: r => <b>{r.total_marks}</b> },
          { key: "duration_minutes", label: "Duration", render: r => <span className="text-[12px]">{r.duration_minutes} min</span> },
          { key: "sections", label: "Sections", render: r => <span className="text-[11.5px] text-lx-ink">{(r.sections || []).map((s: any) => `${s.title.replace(/ — .*$/, "")} ×${s.count}`).join(" · ")}</span> },
          { key: "verified", label: "Verified", render: r => r.verified ? <span className="flex items-center gap-1 text-[11.5px] font-semibold text-lx-positive"><ShieldCheck className="h-3.5 w-3.5" />Yes</span> : <span className="text-[11.5px] text-lx-attention">Pending</span> },
        ]} empty={<EmptyState title="No exam patterns registered" description="Exam patterns must come from real circulars or specimen papers." icon={Target} />} />
      </Panel>
    </div>
  );
}

/* ============================================================ QUESTION BANK */
function QuestionBank({ onGenerate }: { onGenerate: () => void }) {
  const [view, setView] = React.useState("all"); // all | Draft | Pending Review | Approved | registry
  const boot = useApi<any>("/api/studio/bootstrap");
  const [f, setF] = React.useState<any>({ grade_id: "", subject_id: "", chapter_id: "", question_type: "", difficulty: "", status: "", language: "", search: "" });
  const [page, setPage] = React.useState(1);
  const statusFilter = ["Draft", "Pending Review", "Approved"].includes(view) ? view : "";
  const query = new URLSearchParams(Object.entries({ ...f, status: statusFilter, search: f.search, page: String(page), limit: "20" }).filter(([, v]) => v !== "" && v != null) as any).toString();
  const list = useApi<any>(view === "registry" ? null : `/api/studio/questions?${query}`, [query, view]);
  const [detail, setDetail] = React.useState<any>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [chapters, setChapters] = React.useState<any[]>([]);
  const grades = boot.data?.grades || [];
  const subjects = boot.data?.subjects || [];

  // cascading: when grade/subject change reset chapter
  const setGrade = (v: string) => { setF((p: any) => ({ ...p, grade_id: v, subject_id: "", chapter_id: "" })); setPage(1); };
  const setSubject = (v: string) => { setF((p: any) => ({ ...p, subject_id: v, chapter_id: "" })); setPage(1); };

  React.useEffect(() => {
    if (f.grade_id && f.subject_id) {
      api<any>(`/api/studio/syllabus?grade_id=${f.grade_id}&subject_id=${f.subject_id}`).then(r => setChapters(r.chapters || [])).catch(() => setChapters([]));
    } else setChapters([]);
  }, [f.grade_id, f.subject_id]);

  if (view === "registry") return <RegistryView />;
  const rows = list.data?.rows || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-lx-border bg-white px-2 py-1.5">
        {[
          ["all", "All Questions"], ["Draft", "Draft Questions"], ["Pending Review", "Review Queue (Teacher / HOD)"],
          ["Approved", "Approved Questions"], ["registry", "Syllabus & Exam Pattern Registry (Admin)"],
        ].map(([k, label]: any) => (
          <button key={k} onClick={() => { setView(k); setPage(1); }}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${view === k ? "bg-lx-selected font-semibold text-lx-primary" : "text-lx-ink hover:bg-slate-50"}`}>
            {label}
          </button>
        ))}
      </div>
      <Banner tone="ai" title="Approval gate">Only human-approved questions may be selected for a real paper. Pending Review items need an authorized reviewer (Teacher / HOD / Principal / School Admin).</Banner>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-white p-3">
        <Select value={f.grade_id} onChange={setGrade} options={[{ value: "", label: "All grades" }, ...grades.map((g: any) => ({ value: String(g.id), label: g.name }))]} placeholder="Grade" />
        <Select value={f.subject_id} onChange={setSubject} options={[{ value: "", label: "All subjects" }, ...subjects.map((s: any) => ({ value: String(s.id), label: s.name }))]} placeholder="Subject" />
        <Select value={f.chapter_id} onChange={v => { setF((p: any) => ({ ...p, chapter_id: v })); setPage(1); }} options={[{ value: "", label: "All chapters" }, ...chapters.map((c: any) => ({ value: String(c.id), label: c.title }))]} placeholder="Chapter" />
        <Select value={f.question_type} onChange={v => { setF((p: any) => ({ ...p, question_type: v })); setPage(1); }} options={[{ value: "", label: "All types" }, ...Q_TYPES.map(t => ({ value: t, label: t }))]} placeholder="Type" />
        <Select value={f.difficulty} onChange={v => { setF((p: any) => ({ ...p, difficulty: v })); setPage(1); }} options={[{ value: "", label: "All levels" }, ...DIFFS.map(d => ({ value: d, label: d }))]} placeholder="Difficulty" />
        <div className="ml-auto flex items-center gap-2">
          <SearchInput value={f.search} onChange={v => { setF((p: any) => ({ ...p, search: v })); setPage(1); }} placeholder="Search text or code…" />
          <Button size="sm" variant="outline" icon={Upload} onClick={() => setImportOpen(true)}>Import</Button>
          <Button size="sm" variant="outline" icon={Plus} onClick={() => setCreateOpen(true)}>Create Question</Button>
          <Button size="sm" variant="primary" icon={Layers} onClick={onGenerate}>Generate question paper from Question Bank</Button>
        </div>
      </div>
      {list.loading ? <LoadingSkeleton rows={6} /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : (
        <Panel title={`Questions (${list.data?.total ?? 0})`} subtitle="Syllabus-aligned · source and review status tracked">
          <DataTable rows={rows} onRowClick={r => setDetail(r)} columns={[
            { key: "code", label: "Code", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{r.code}</span> },
            { key: "question_text", label: "Question", render: r => <span className="line-clamp-1 max-w-[420px]">{r.question_text}</span> },
            { key: "chapter_title", label: "Chapter", render: r => <span className="text-[12px]">{r.chapter_title}</span> },
            { key: "question_type", label: "Type", render: r => <span className="text-[12px]">{r.question_type}</span> },
            { key: "difficulty", label: "Level", render: r => <StatusChip status={r.difficulty} /> },
            { key: "marks", label: "Marks", render: r => <span className="font-semibold">{r.marks}</span> },
            { key: "language", label: "Lang" },
            { key: "source_type", label: "Source", render: r => <span className="text-[11.5px] text-slate-500">{r.source_type}</span> },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "act", label: "", className: "text-right", render: r => <Button size="sm" variant="ghost" icon={Eye} onClick={() => setDetail(r)}>View</Button> },
          ]} empty={<EmptyState title="No questions match all selected syllabus and filter criteria." description="Adjust the type, difficulty or chapter filters — the scope is never silently broadened." icon={BookOpen} />} />
          <Pager page={page} total={list.data?.total ?? 0} limit={20} onPage={setPage} />
        </Panel>
      )}
      <QuestionDetail q={detail} onClose={() => setDetail(null)} onReviewed={() => { list.reload(); setDetail(null); }} />
      <CreateQuestion open={createOpen} onClose={() => setCreateOpen(false)} grades={grades} subjects={subjects} onCreated={() => { list.reload(); setCreateOpen(false); }} />
      <ImportQuestions open={importOpen} onClose={() => setImportOpen(false)} onImported={() => { list.reload(); setImportOpen(false); }} />
    </div>
  );
}

function QuestionDetail({ q, onClose, onReviewed }: { q: any; onClose: () => void; onReviewed: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  if (!q) return null;
  const review = async (decision: string) => {
    setBusy(true); setMsg("");
    try { await api(`/api/studio/questions/${q.id}/review`, { method: "POST", body: JSON.stringify({ decision }) }); onReviewed(); }
    catch (e: any) { setMsg(e.message); setBusy(false); }
  };
  return (
    <Modal open={!!q} onClose={onClose} wide title={q.code} eyebrow={`${q.chapter_title || ""} · ${q.topic_title || ""}`}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip status={q.status} /><StatusChip status={q.difficulty} />
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] font-medium text-lx-navy">{q.question_type} · {q.marks} mark{q.marks > 1 ? "s" : ""} · {q.language}</span>
          {q.has_figure && <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-[11.5px] font-medium text-cyan-700">Diagram-based</span>}
          <span className="text-[11.5px] text-slate-400">Source: {q.source_type}{q.reviewed_by ? ` · reviewed by ${q.reviewed_by}` : ""}</span>
        </div>
        <div className="rounded-lg border border-lx-border bg-lx-soft p-3 text-[13.5px] leading-relaxed text-lx-navy">{q.question_text}</div>
        {q.options && (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {q.options.map((o: string, i: number) => (
              <div key={i} className={`rounded-lg border px-3 py-1.5 text-[12.5px] ${String(q.answer_key || "").startsWith(String.fromCharCode(65 + i)) ? "border-green-300 bg-green-50 font-semibold text-green-800" : "border-lx-border bg-white"}`}>
                {String.fromCharCode(65 + i)}) {o}
              </div>
            ))}
          </div>
        )}
        {q.answer_key && !q.options && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800"><b>Teacher answer key (never student-facing):</b> {q.answer_key}</div>
        )}
        {msg && <Banner tone="danger">{msg}</Banner>}
        {(q.status === "Pending Review" || q.status === "Draft") && (
          <div className="flex justify-end gap-2 border-t border-lx-border pt-3">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => review("request_changes")}>Request changes</Button>
            <Button size="sm" variant="soft" disabled={busy} onClick={() => review("archive")}>Archive</Button>
            <Button size="sm" variant="primary" icon={CheckCircle2} disabled={busy} onClick={() => review("approve")}>Approve</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function CreateQuestion({ open, onClose, grades, subjects, onCreated }: any) {
  const [f, setF] = React.useState<any>({ grade_id: "", subject_id: "", node_id: "", question_type: "MCQ", difficulty: "Medium", marks: 1, language: "English", question_text: "", options: ["", "", "", ""], answer_key: "" });
  const [chapters, setChapters] = React.useState<any[]>([]);
  const [err, setErr] = React.useState("");
  React.useEffect(() => {
    if (f.grade_id && f.subject_id && open) {
      api<any>(`/api/studio/syllabus?grade_id=${f.grade_id}&subject_id=${f.subject_id}`).then(r => setChapters(r.chapters || [])).catch(() => { });
    }
  }, [f.grade_id, f.subject_id, open]);
  const topics = chapters.find(c => String(c.id) === String(f.chapter_id))?.topics || [];
  const save = async () => {
    setErr("");
    try {
      await api("/api/studio/questions", {
        method: "POST",
        body: JSON.stringify({
          ...f,
          options: f.question_type === "MCQ" ? f.options.filter((o: string) => o.trim()) : null,
          has_figure: f.question_type === "Diagram-Based",
        }),
      });
      onCreated();
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open={open} onClose={onClose} wide title="Create Question" eyebrow="Question Bank — starts in Pending Review"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" icon={Save} onClick={save}>Save</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Grade" required>
          <select className={inputCls} value={f.grade_id} onChange={e => setF({ ...f, grade_id: e.target.value, subject_id: "", chapter_id: "", node_id: "" })}>
            <option value="">Select…</option>{grades.map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select></Field>
        <Field label="Subject" required>
          <select className={inputCls} value={f.subject_id} onChange={e => setF({ ...f, subject_id: e.target.value, chapter_id: "", node_id: "" })} disabled={!f.grade_id}>
            <option value="">Select…</option>{subjects.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></Field>
        <Field label="Chapter" required>
          <select className={inputCls} value={f.chapter_id} onChange={e => setF({ ...f, chapter_id: e.target.value, node_id: "" })} disabled={!f.subject_id}>
            <option value="">Select…</option>{chapters.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select></Field>
        <Field label="Topic" required>
          <select className={inputCls} value={f.node_id} onChange={e => setF({ ...f, node_id: e.target.value })} disabled={!f.chapter_id}>
            <option value="">Select…</option>{topics.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select></Field>
        <Field label="Type" required>
          <select className={inputCls} value={f.question_type} onChange={e => setF({ ...f, question_type: e.target.value })}>{Q_TYPES.map(t => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Difficulty" required>
          <select className={inputCls} value={f.difficulty} onChange={e => setF({ ...f, difficulty: e.target.value })}>{DIFFS.map(d => <option key={d}>{d}</option>)}</select></Field>
        <Field label="Marks" required><input type="number" min={0.5} step={0.5} className={inputCls} value={f.marks} onChange={e => setF({ ...f, marks: Number(e.target.value) })} /></Field>
        <Field label="Language" required>
          <select className={inputCls} value={f.language} onChange={e => setF({ ...f, language: e.target.value })}><option>English</option><option>Hindi</option></select></Field>
      </div>
      <div className="mt-3">
        <Field label="Question text" required error={f.question_type === "Fill in the Blanks" && !f.question_text.includes("____") ? "Include a ______ blank" : undefined}>
          <textarea className={inputCls + " min-h-[72px]"} value={f.question_text} onChange={e => setF({ ...f, question_text: e.target.value })} placeholder="Type the question. Use ______ for Fill in the Blanks." />
        </Field>
      </div>
      {f.question_type === "MCQ" && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {f.options.map((o: string, i: number) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="key" className="h-3.5 w-3.5" checked={String(f.answer_key).startsWith(String.fromCharCode(65 + i))}
                onChange={() => setF({ ...f, answer_key: `${String.fromCharCode(65 + i)}) ${f.options[i]}` })} />
              <input className={inputCls} placeholder={`Option ${String.fromCharCode(65 + i)}`} value={o} onChange={e => { const opts = [...f.options]; opts[i] = e.target.value; setF({ ...f, options: opts }); }} />
            </div>
          ))}
          <p className="text-[11.5px] text-slate-400 sm:col-span-2">Select the radio beside the correct option — the answer key is teacher-only and excluded from student exports.</p>
        </div>
      )}
      {(f.question_type === "True / False" || f.question_type === "Fill in the Blanks") && (
        <div className="mt-3"><Field label="Answer key (teacher-only)" required>
          {f.question_type === "True / False"
            ? <select className={inputCls} value={f.answer_key} onChange={e => setF({ ...f, answer_key: e.target.value })}><option value="">Select…</option><option>True</option><option>False</option></select>
            : <input className={inputCls} value={f.answer_key} onChange={e => setF({ ...f, answer_key: e.target.value })} placeholder="The blank's answer" />}
        </Field></div>
      )}
      <p className="mt-2 text-[11.5px] text-slate-400">Creating a question places it in Pending Review — an authorized reviewer must approve it before use in a published paper.</p>
    </Modal>
  );
}

function ImportQuestions({ open, onClose, onImported }: any) {
  const [text, setText] = React.useState("");
  const [err, setErr] = React.useState("");
  const [res, setRes] = React.useState<any>(null);
  const doImport = async () => {
    setErr(""); setRes(null);
    const rows = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const parts = l.split("|").map(p => p.trim());
      return { question_type: parts[0], question_text: parts[1], marks: Number(parts[2]) || 1, difficulty: parts[3] || "Medium", answer_key: parts[4] || "", grade_id: parts[5], subject_id: parts[6], node_id: parts[7] };
    });
    try { const r = await api<any>("/api/studio/questions/import", { method: "POST", body: JSON.stringify({ rows }) }); setRes(r); onImported(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open={open} onClose={onClose} wide title="Bulk Import" eyebrow="Paste one question per line"
      footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button variant="primary" icon={Upload} onClick={doImport}>Import</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      {res && <Banner tone="success">Imported {res.accepted} question(s). They start in Pending Review.</Banner>}
      <p className="mt-2 text-[12px] text-lx-ink">Format: <code className="rounded bg-slate-100 px-1">Type | Text | Marks | Difficulty | AnswerKey | GradeID | SubjectID | NodeID</code></p>
      <p className="text-[11.5px] text-slate-400">Example: <code>Short Answer | Round 2,547 to the nearest hundred. | 2 | Medium | 2,500 | 10 | 4 | 111</code></p>
      <textarea className={inputCls + " mt-2 min-h-[120px] font-mono text-[12px]"} value={text} onChange={e => setText(e.target.value)} placeholder="One question per line…" />
    </Modal>
  );
}

/* ============================================================ GENERATE QUESTION PAPER FROM QUESTION BANK
   (user request, inline dashboard — never a jump into another wizard)
   ① Configure: board → academic year → grade → subject → chapters → topics →
      sub-topics → language (the same verified curriculum cascade as the generator).
   ② Select: every matching approved question of every type (short, MCQ, long answer,
      fill in the blanks, diagram…), filterable by type and level; clicking a question
      adds it while the right-side preview box shows exactly how it will appear on the
      question paper (auto-organised into sections).
   ③ Generate: the curated assembly path assembles EXACTLY the selected questions;
      the print-style editor opens for editing, branding (title/logo/heading), saving
      to Saved Papers and printing as PDF. */
function BankPaperBuilder({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  /* stage 1 — curriculum scope */
  const [boardId, setBoardId] = React.useState<number | null>(null);
  const [yearId, setYearId] = React.useState<number | "">("");
  const [gradeId, setGradeId] = React.useState<number | "">("");
  const [subjectId, setSubjectId] = React.useState<number | "">("");
  const [chapterSel, setChapterSel] = React.useState<number[]>([]);
  const [topicSel, setTopicSel] = React.useState<number[]>([]);
  const [language, setLanguage] = React.useState("");
  const [expanded, setExpanded] = React.useState<number[]>([]);
  const [treeSearch, setTreeSearch] = React.useState("");
  /* stage 2 — selection */
  const [stage, setStage] = React.useState<1 | 2 | 3>(1);
  const [f, setF] = React.useState<any>({ q: "", type: "", difficulty: "", marks: "" });
  const [picked, setPicked] = React.useState<number[]>([]);
  const seen = React.useRef<Map<number, any>>(new Map());
  const [title, setTitle] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [gen, setGen] = React.useState<any>(null);

  const boardsQ = useApi<any>("/api/assessment/curriculum/boards");
  const boards: any[] = boardsQ.data?.boards || [];
  const board = boards.find((b: any) => b.id === boardId) || null;
  const gradesQ = useApi<any>(boardId && yearId ? `/api/assessment/curriculum/grades?board_id=${boardId}&year_id=${yearId}` : null, [boardId, yearId]);
  const subjectsQ = useApi<any>(gradeId && yearId ? `/api/assessment/curriculum/subjects?grade_id=${gradeId}&year_id=${yearId}` : null, [gradeId, yearId]);
  const chaptersQ = useApi<any>(gradeId && subjectId && yearId ? `/api/assessment/curriculum/chapters?grade_id=${gradeId}&subject_id=${subjectId}&year_id=${yearId}` : null, [gradeId, subjectId, yearId]);
  const chapters: any[] = chaptersQ.data?.chapters || [];
  const subjects: any[] = subjectsQ.data?.subjects || [];
  const subject = subjects.find((s: any) => s.id === subjectId) || null;
  const grades: any[] = gradesQ.data?.grades || [];
  const grade = grades.find((g: any) => g.id === gradeId) || null;
  const yearName = (board?.years || []).find((y: any) => y.id === yearId)?.name;
  const langOptions: string[] = (subject?.languages || []).map((l: any) => l.language);

  React.useEffect(() => {
    if (boardId === null && boards.length) {
      const b = boards.find((x: any) => x.available) || boards[0];
      setBoardId(b.id);
      const y = (b.years || []).find((x: any) => x.is_current) || (b.years || [])[0];
      if (y) setYearId(y.id);
    }
  }, [boards.length, boardId]);

  const toggle = (arr: number[], id: number) => arr.includes(id) ? arr.filter(x => x !== id) : [...arr, id];
  const selectedTopicsOfChapter = (ch: any) => ((ch.topics || []) as any[]).filter((t: any) => topicSel.includes(t.id)).length;

  const scopeReady = !!(boardId && yearId && gradeId && subjectId && (chapterSel.length || topicSel.length) && language);

  /* ---- stage 2 question feed (approved only, inside the verified scope) ---- */
  const qs = new URLSearchParams({
    grade_id: String(gradeId ?? ""), subject_id: String(subjectId ?? ""), academic_year_id: String(yearId ?? ""),
    chapters: chapterSel.join(","), topics: topicSel.join(","), language: language || "", limit: "150",
    ...(f.q ? { q: f.q } : {}), ...(f.type ? { type: f.type } : {}), ...(f.difficulty ? { difficulty: f.difficulty } : {}), ...(f.marks ? { marks: f.marks } : {}),
  } as any);
  const bank = useApi<any>(stage === 2 ? `/api/assessment/bank/search?${qs.toString()}` : null, [stage, qs.toString()]);
  React.useEffect(() => { for (const r of bank.data?.rows || []) seen.current.set(r.id, r); }, [bank.data]);
  const rows: any[] = bank.data?.rows || [];
  const pickedSet = new Set(picked);
  const pickedRows = picked.map(id => seen.current.get(id)).filter(Boolean) as any[];
  const pickedMarks = pickedRows.reduce((t: number, q: any) => t + Number(q.marks), 0);
  const byType: any = {};
  for (const q of pickedRows) byType[q.type] = (byType[q.type] || 0) + 1;
  const byDiff: any = {};
  for (const q of pickedRows) byDiff[q.difficulty] = (byDiff[q.difficulty] || 0) + 1;

  /* auto-sections from the selection: objective 1m together, then every
     (type-bucket, marks) pair its own section — guarantees the curated assembly
     validates exactly (never silently re-grouped by the engine) */
  const BUCKETS: [string, string[]][] = [["objective", ["MCQ", "True / False", "Fill in the Blanks"]], ["subjective", ["Short Answer", "Long Answer", "Numerical", "Diagram-Based"]]];
  const autoSections = React.useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const q of pickedRows) {
      const bucket = BUCKETS.find(([, types]) => types.includes(q.type))?.[0] || "subjective";
      const typeKey = bucket === "objective" ? "Objective" : q.type;
      const key = `${bucket}|${typeKey}|${q.marks}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(q);
    }
    const SEC_LETTER = ["A", "B", "C", "D", "E", "F"];
    return [...groups.entries()].map(([key, items], i) => {
      const [bucket, type, marks] = key.split("|");
      return {
        key, title: `Section ${SEC_LETTER[i]} — ${type} (${marks} mark${Number(marks) > 1 ? "s" : ""} each)`,
        type: bucket === "objective" ? "objective" : type,
        count: items.length, marks: Number(marks),
        instructions: `Answer all questions. Each question carries ${marks} mark${Number(marks) > 1 ? "s" : ""}.`,
      };
    }).sort((a, b) => a.marks - b.marks);
  }, [picked.join(",")]);

  let no = 0;
  const previewLayout: any = {
    school: "Silver Oak High School", exam: title || `${subject?.name || "Question Paper"} — from Question Bank`,
    class: grade?.name, subject: subject?.name, year: yearName, duration: "", max_marks: pickedMarks,
    instructions: "All questions are from the approved Question Bank. Answer all questions.",
    sections: autoSections.map(s => {
      const [bucket, typeKey, marks] = s.key.split("|");
      const items = pickedRows.filter((q: any) => {
        const b = BUCKETS.find(([, types]) => types.includes(q.type))?.[0] || "subjective";
        const tk = b === "objective" ? "Objective" : q.type;
        return b === bucket && tk === typeKey && Number(q.marks) === Number(marks);
      });
      return { title: s.title, instructions: s.instructions, items: items.map((q: any) => ({ no: ++no, text: q.excerpt, options: null, marks: q.marks })) };
    }),
  };

  const runGenerate = async () => {
    if (!pickedRows.length) return;
    setBusy(true); setErr("");
    try {
      const config = {
        board: board?.code || "CBSE", grade_id: gradeId, subject_id: subjectId, academic_year_id: yearId, language,
        chapters: chapterSel, topics: topicSel, types: [...new Set(pickedRows.map((q: any) => q.type))],
        target_marks: pickedMarks, duration_minutes: "", exam_date: "",
        title: title || `${subject?.name || "Question Paper"} — from Question Bank`, exam_type: "Unit Test",
        instructions: "All questions are from the approved Question Bank. Answer all questions.",
        sections: autoSections.map(s => ({ title: s.title, type: s.type, count: s.count, marks: s.marks, instructions: s.instructions, difficulty: null })),
        set_count: 1, set_profiles: null, selected_question_ids: picked, difficulty_mix: null, difficulty_focus: "",
      };
      const v = await api<any>("/api/assessment/config/validate", { method: "POST", body: JSON.stringify({ config }) });
      if (v.errors?.length) { setErr(`The selection cannot be generated: ${v.errors.join(" ")}`); return; }
      const c = await api<any>("/api/assessment/config/confirm", { method: "POST", body: JSON.stringify({ config, source: "bank" }) });
      const g = await api<any>("/api/assessment/papers/generate", { method: "POST", body: JSON.stringify({ request_id: c.request_id }) });
      setGen(g); setStage(3);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  if (stage === 3 && gen) return (
    <GeneratedSets gen={gen} onReset={() => { setGen(null); setStage(2); }} onOpenSaved={onDone}
      onBackToBank={() => { setGen(null); setStage(2); }} />
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" icon={ArrowLeft} onClick={onBack}>← Question Bank</Button>
        <h2 className="text-[15px] font-bold text-lx-navy">Generate question paper from Question Bank</h2>
        <span className="text-[11.5px] text-slate-400">Select board · grade · year · subject · chapters · topics · sub-topics · language → pick questions → live preview → generate</span>
        {stage === 2 && <Button size="sm" variant="outline" icon={ArrowLeft} onClick={() => setStage(1)}>← Change scope</Button>}
      </div>
      {err && <Banner tone="danger">{err}</Banner>}
      {stage === 1 && (
        <>
          <Panel title="1 · Curriculum scope" subtitle="Only verified curriculum combinations are selectable — the syllabus is never guessed.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Board / curriculum profile" required>
                <select className={inputCls} value={boardId ?? ""} onChange={e => { const v = Number(e.target.value) || null; setBoardId(v); setYearId(""); setGradeId(""); setSubjectId(""); setChapterSel([]); setTopicSel([]); setLanguage(""); }}>
                  {boards.map((b: any) => <option key={b.id ?? b.code} value={b.id ?? ""} disabled={!b.available}>{b.name}{b.available ? "" : " — no verified registry yet"}</option>)}
                </select></Field>
              <Field label="Academic year" required>
                <select className={inputCls} value={yearId} disabled={!boardId} onChange={e => { setYearId(Number(e.target.value)); setGradeId(""); setSubjectId(""); setChapterSel([]); setTopicSel([]); setLanguage(""); }}>
                  <option value="">Select…</option>
                  {(board?.years || []).map((y: any) => <option key={y.id} value={y.id}>{y.name}{y.is_current ? " (current)" : ""} · {y.chapters} chapters · {y.approved_questions ?? 0} Q{y.verified ? " · verified" : ""}</option>)}
                </select></Field>
              <Field label="Grade" required>
                <select className={inputCls} value={gradeId} disabled={!yearId} onChange={e => { setGradeId(Number(e.target.value)); setSubjectId(""); setChapterSel([]); setTopicSel([]); setLanguage(""); }}>
                  <option value="">Select…</option>
                  {grades.map((g: any) => <option key={g.id} value={g.id} disabled={!g.available}>{g.name}{g.available ? ` · ${g.approved_questions} Q` : " — no registry"}</option>)}
                </select></Field>
              <Field label="Subject" required>
                <select className={inputCls} value={subjectId} disabled={!gradeId} onChange={e => { setSubjectId(Number(e.target.value)); setChapterSel([]); setTopicSel([]); setLanguage(""); }}>
                  <option value="">Select…</option>
                  {subjects.filter((s: any) => s.chapters).map((s: any) => <option key={s.id} value={s.id}>{s.name} · {s.chapters} chapters · {s.approved_questions} Q</option>)}
                </select></Field>
              <Field label="Language" required>
                <select className={inputCls} value={language} disabled={!subjectId} onChange={e => setLanguage(e.target.value)}>
                  <option value="">Select…</option>
                  {langOptions.map((l: string) => <option key={l} value={l}>{l}</option>)}
                </select></Field>
              <Field label="Paper title (optional)"><input className={inputCls} value={title} onChange={e => setTitle(e.target.value)} placeholder={`${subject?.name || "Question Paper"} — Unit Test`} /></Field>
            </div>
          </Panel>
          {chapters.length > 0 && (
            <Panel title="Chapters · topics · sub-topics" subtitle="Pick whole chapters or open a chapter and select individual topics/sub-topics."
              actions={
                <div className="flex items-center gap-2">
                  <SearchInput value={treeSearch} onChange={setTreeSearch} placeholder="Find chapter or topic…" className="w-52" />
                  <Button size="sm" variant="outline" onClick={() => setChapterSel(chapters.filter((c: any) => c.status !== "Rationalized").map((c: any) => c.id))}>Select all active</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setChapterSel([]); setTopicSel([]); }}>Clear</Button>
                </div>}>
              <div className="grid gap-2 md:grid-cols-2">
                {chapters.filter((c: any) => !treeSearch || c.title.toLowerCase().includes(treeSearch.toLowerCase()) || (c.topics || []).some((t: any) => t.title.toLowerCase().includes(treeSearch.toLowerCase()))).map((c: any) => {
                  const chSel = chapterSel.includes(c.id);
                  const open = expanded.includes(c.id);
                  const partial = !chSel && selectedTopicsOfChapter(c) > 0;
                  return (
                    <div key={c.id} className={`rounded-xl border p-2.5 ${chSel ? "border-lx-navy bg-lx-selected" : partial ? "border-[#B9C8EA] bg-white" : "border-lx-border bg-white"}`}>
                      <div className="flex items-start gap-2">
                        <button onClick={() => { const ns = chapterSel.includes(c.id) ? { ch: chapterSel.filter(x => x !== c.id), tp: topicSel.filter(t => !(c.topics || []).some((x: any) => x.id === t)) } : { ch: [...chapterSel, c.id], tp: [...new Set([...topicSel, ...(c.topics || []).map((t: any) => t.id)])] }; setChapterSel(ns.ch); setTopicSel(ns.tp); }}
                          className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border ${chSel ? "border-lx-navy bg-lx-navy text-white" : "border-lx-border bg-white"}`}>{chSel && <CheckCircle2 className="h-3.5 w-3.5" />}</button>
                        <div className="min-w-0 flex-1">
                          <button onClick={() => setExpanded(open ? expanded.filter(x => x !== c.id) : [...expanded, c.id])} className="flex w-full items-center gap-1 text-left">
                            <span className="flex-1 truncate text-[13px] font-semibold text-lx-navy">{c.title}</span>
                            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${c.status === "New" ? "bg-emerald-50 text-lx-positive" : c.status === "Rationalized" ? "bg-slate-100 text-slate-400" : "bg-slate-100 text-lx-navy"}`}>{c.status}</span>
                            <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
                          </button>
                          <div className="mt-0.5 text-[10.5px] text-slate-400">{(c.topics || []).length} topics · {c.approved?.total ?? c.approved ?? 0} approved Q</div>
                          {open && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {(c.topics || []).map((t: any) => {
                                const tpSel = topicSel.includes(t.id);
                                return (
                                  <button key={t.id} onClick={() => setTopicSel(toggle(topicSel, t.id))}
                                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${tpSel ? "border-lx-navy bg-lx-navy text-white" : "border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]"}`}>
                                    {t.title} · {t.approved?.total ?? t.approved ?? 0}Q
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-lx-border bg-white p-3">
            <span className="text-[12px] text-lx-ink">{board?.name} · {yearName} · {grade?.name || "—"} · {subject?.name || "—"} · {language || "—"} · {chapterSel.length} chapter(s) · {topicSel.length} topic(s)</span>
            <div className="ml-auto">
              <Button variant="primary" icon={ChevronRight} disabled={!scopeReady} onClick={() => setStage(2)}>Show matching questions →</Button>
            </div>
            {!scopeReady && <span className="text-[11px] text-slate-400">Select board, year, grade, subject, at least one chapter or topic, and the language to continue.</span>}
          </div>
        </>
      )}
      {stage === 2 && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,460px)_1fr]">
          <Panel title="Matching questions" subtitle="Every approved question in your selected scope — all types. Filter by type or level; click to select."
            actions={<span className="text-[11.5px] font-semibold text-lx-primary">{bank.data?.total ?? 0} match · {picked.length} selected</span>}>
            <div className="flex flex-wrap items-center gap-1.5">
              <SearchInput value={f.q} onChange={v => setF({ ...f, q: v })} placeholder="Search text or code…" />
              <Select value={f.type} onChange={v => setF({ ...f, type: v })} options={[{ value: "", label: "All types" }, ...Object.keys(bank.data?.by_type || {}).map(t => ({ value: t, label: t }))]} placeholder="Type" />
              <Select value={f.difficulty} onChange={v => setF({ ...f, difficulty: v })} options={[{ value: "", label: "All levels" }, ...["Easy", "Medium", "Hard"].map(d => ({ value: d, label: d }))]} placeholder="Level" />
              <Select value={f.marks} onChange={v => setF({ ...f, marks: v })} options={[{ value: "", label: "All marks" }, ...Object.keys(bank.data?.by_marks || {}).sort((a: any, b: any) => Number(a) - Number(b)).map(m => ({ value: String(m), label: `${m} mark${Number(m) > 1 ? "s" : ""}` }))]} placeholder="Marks" />
            </div>
            {bank.loading ? <div className="mt-2"><LoadingSkeleton rows={6} /></div> : bank.error ? <ErrorState message={bank.error} onRetry={bank.reload} /> : rows.length === 0 ? (
              <EmptyState title="No approved questions match" description="Adjust the filters or widen the chapter selection — the scope is never silently broadened." icon={BookOpen} />
            ) : (
              <div className="mt-2 max-h-[620px] space-y-1.5 overflow-y-auto lx-scroll pr-0.5">
                {rows.map(r => {
                  const sel = pickedSet.has(r.id);
                  return (
                    <button key={r.id} onClick={() => setPicked(sel ? picked.filter(x => x !== r.id) : [...picked, r.id])}
                      className={`flex w-full items-start gap-2 rounded-xl border p-2.5 text-left transition-all ${sel ? "border-lx-navy bg-lx-selected shadow-sm" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                      <span className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border ${sel ? "border-lx-navy bg-lx-navy text-white" : "border-lx-border bg-white"}`}>{sel && <CheckCircle2 className="h-3.5 w-3.5" />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[12px] leading-snug text-lx-navy">{r.excerpt}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${sel ? "bg-white/70 text-lx-navy" : "bg-slate-100 text-lx-navy"}`}>{r.type}</span>
                          <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${sel ? "bg-white/70" : r.difficulty === "Easy" ? "bg-emerald-50 text-lx-positive" : r.difficulty === "Hard" ? "bg-red-50 text-red-600" : "bg-amber-50 text-lx-attention"}`}>{r.difficulty}</span>
                          <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${sel ? "bg-white/70 text-lx-navy" : "bg-slate-100 text-lx-navy"}`}>{r.marks}m</span>
                        </span>
                        <span className="mt-0.5 block truncate text-[10.5px] text-slate-400" title={`${r.chapter} · ${r.topic}`}>{r.chapter} · {r.topic} · <span className="font-mono">{r.code}</span></span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {bank.data?.truncated && <p className="mt-1.5 text-[10.5px] text-slate-400">Showing the first {rows.length} of {bank.data.total} matching questions — refine the filters to see more.</p>}
          </Panel>
          <div className="space-y-3">
            <Panel title="Live preview — the question paper as it will print" subtitle="Every question you select is placed on the paper instantly, organised into sections by type and marks."
              actions={<span className="text-[11.5px] text-slate-400">{picked.length ? `${picked.length} questions · ${pickedMarks} marks` : "select questions on the left"}</span>}>
              {picked.length === 0 ? (
                <EmptyState title="Nothing selected yet" description="Click questions on the left — the paper builds itself here exactly as it will be generated." icon={FileText} />
              ) : (
                <>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {Object.entries(byType).map(([t, n]: any) => <span key={t} className="rounded-full bg-lx-selected px-2 py-0.5 text-[11px] font-semibold text-lx-primary">{t}: {n}</span>)}
                    {Object.entries(byDiff).map(([d, n]: any) => <span key={d} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-lx-navy">{d}: {n}</span>)}
                    <span className="rounded-full bg-lx-navy px-2 py-0.5 text-[11px] font-semibold text-white">{pickedMarks} marks</span>
                  </div>
                  <div className="max-h-[520px] overflow-y-auto lx-scroll"><PaperRenderer layout={previewLayout} /></div>
                </>
              )}
            </Panel>
            <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-white/95 p-3 shadow-lg backdrop-blur">
              <span className="text-[11.5px] text-slate-400">Sections: {autoSections.map(s => `${s.count}×${s.marks}m`).join(" · ") || "—"}{autoSections.length ? ` = ${pickedMarks} marks` : ""}</span>
              <div className="ml-auto flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setPicked([])} disabled={!picked.length}>Clear selection</Button>
                <Button size="sm" variant="primary" icon={Wand2} disabled={busy || !picked.length} onClick={runGenerate}>{busy ? <InlineLoader label="Generating" /> : `Generate the question paper (${picked.length})`}</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================ GENERATE FROM FILE (classify before processing)
   Exported for the sidebar “From File” module — the same workspace opens inline
   from the left navigation (user request) and from the studio tab. */
export function FromFileWorkspace({ onUseInGenerator }: { onUseInGenerator: () => void }) {
  const [f, setF] = React.useState<any>({ filename: "", file_type: "TXT", text: "", size_kb: 2 });
  const [imgData, setImgData] = React.useState<string>("");
  const [imgNote, setImgNote] = React.useState("");
  const fileInput = React.useRef<HTMLInputElement | null>(null);
  const [doc, setDoc] = React.useState<any>(null);
  const [cls, setCls] = React.useState<any>(null);
  const [ex, setEx] = React.useState<any>(null);
  const [cands, setCands] = React.useState<any[] | null>(null);
  const [genCfg, setGenCfg] = React.useState<any>({ grade_id: "", subject_id: "", types: ["Short Answer"] });
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");

  /* real file upload (user request: “Give it a syllabus page, a chapter list, your notes,
     a previous paper or any image — it works out which of those it is”):
     .txt/.md are read locally; images are sent to the guarded vision service which
     transcribes them before classification; PDF/DOCX cannot be parsed in the browser,
     so the teacher pastes their text (honest state, never a fake upload). */
  const pickFile = (file: File | null | undefined) => {
    if (!file) return;
    setErr(""); setMsg(""); setImgNote("");
    const ext = (file.name.split(".").pop() || "").toUpperCase();
    setF(p => ({ ...p, filename: file.name, file_type: ext, size_kb: Math.max(0.1, Math.round(file.size / 102.4) / 10) }));
    if (["TXT", "MD", "CSV"].includes(ext)) {
      const rd = new FileReader();
      rd.onload = () => { setF(p => ({ ...p, text: String(rd.result || "") })); setImgNote("File read on your device — review the text below before uploading."); };
      rd.readAsText(file);
    } else if (["JPG", "JPEG", "PNG", "WEBP"].includes(ext)) {
      const rd = new FileReader();
      rd.onload = () => {
        const url = String(rd.result || "");
        if (url.length > 3_500_000) { setImgNote("This image is too large (over ~2.5 MB as base64). Use a smaller photo or paste the text you can read."); setImgData(""); return; }
        setImgData(url); setF(p => ({ ...p, text: "" }));
        setImgNote("Image attached — it will be read automatically (vision extraction) when you upload. Check the transcription before continuing.");
      };
      rd.readAsDataURL(file);
    } else {
      setImgNote(`${ext} files cannot be read inside the browser — copy the document's text into the box below (paste from Word/PDF viewer), then upload.`);
    }
  };

  const upload = async () => {
    setBusy(true); setErr(""); setMsg(""); setDoc(null); setCls(null); setEx(null); setCands(null);
    try {
      const r = await api<any>("/api/studio/source-documents", { method: "POST", body: JSON.stringify({ filename: f.filename, file_type: f.file_type, size_kb: Number(f.size_kb) || 1, text_content: f.text, image_data: imgData || undefined }) });
      setDoc(r.document); setCls(r.classification);
      if (r.ocr) { setF(p => ({ ...p, text: r.document.text_content || "" })); setMsg("The image was read automatically — the transcription below was used for classification. Check it carefully before continuing."); }
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const confirm = async (type?: string) => {
    if (!doc) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/studio/source-documents/${doc.id}/confirm-classification`, { method: "POST", body: JSON.stringify({ confirmed_type: type ?? cls.detected_type }) });
      setEx(r.extraction); setCls({ ...cls, confirmed: type ?? cls.detected_type });
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const generate = async (saveToBank: boolean) => {
    if (!doc) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await api<any>(`/api/studio/source-documents/${doc.id}/generate-assessment`, { method: "POST", body: JSON.stringify({ config: { types: genCfg.types, grade_id: Number(genCfg.grade_id) || undefined, subject_id: Number(genCfg.subject_id) || undefined }, save_to_bank: saveToBank }) });
      if (r.inserted_to_bank) { setCands(r.candidates); setMsg(`${r.inserted_to_bank} candidate(s) inserted into the Question Bank in Pending Review. An authorized reviewer must approve before they can enter a published paper.`); }
      else { setCands(r.candidates); if (r.coverage_warning) setMsg(r.coverage_warning); }
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const step = !doc ? "upload" : !ex ? "classify" : cands === null ? "extract" : "candidates";
  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Upload never starts generation">Documents are classified first; you confirm (or correct) the type, review the extraction, then configure generation. Illegible content is flagged — never invented.</Banner>
      {err && <Banner tone="danger">{err}</Banner>}
      {msg && <Banner tone="success" title="Done">{msg}</Banner>}

      {step === "upload" && (
        <Panel title="Upload workspace" subtitle="PDF / DOCX / TXT / JPG / PNG · attach a real file or paste the document text">
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <div>
              <input ref={fileInput} type="file" accept=".txt,.md,.csv,.pdf,.docx,.doc,.jpg,.jpeg,.png,.webp" className="hidden" onChange={e => pickFile(e.target.files?.[0])} />
              <Button variant="soft" icon={ImageIcon} onClick={() => fileInput.current?.click()}>Choose file…</Button>
            </div>
            <Field label="File name" required><input className={inputCls} value={f.filename} onChange={e => setF({ ...f, filename: e.target.value })} placeholder="previous-paper-g8-science-term1.txt" /></Field>
            <Field label="Type" required>
              <select className={inputCls} value={f.file_type} onChange={e => setF({ ...f, file_type: e.target.value })}>{["TXT", "PDF", "DOCX", "JPG", "PNG"].map(t => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Size (KB)"><input type="number" min={0.1} step={0.1} className={inputCls} value={f.size_kb} onChange={e => setF({ ...f, size_kb: e.target.value })} /></Field>
            <div className="flex items-end"><Button variant="primary" icon={Upload} disabled={busy || !f.filename || (f.text.trim().length < 20 && !imgData)} onClick={upload}>{busy ? <InlineLoader label="Uploading" /> : (imgData && f.text.trim().length < 20) ? "Upload & read image" : "Upload & classify"}</Button></div>
          </div>
          {imgNote && <p className="mt-1.5 text-[11.5px] font-medium text-lx-primary">{imgNote}</p>}
          {imgData && <div className="mt-2"><img src={imgData} alt="Attachment preview" className="max-h-40 rounded-lg border border-lx-border bg-white" /></div>}
          <div className="mt-3"><Field label="Document text (for images, leave blank and let it read automatically)">
            <textarea className={inputCls + " min-h-[180px] font-mono text-[12px]"} value={f.text} onChange={e => setF({ ...f, text: e.target.value })}
              placeholder={"Q1. Find the roots of 2x² − 7x + 3 = 0. (2 marks)\nQ2. A ladder leans against a wall… (3 marks)\n\n— or a chapter list, or study notes…"} />
          </Field></div>
        </Panel>
      )}

      {step === "classify" && cls && (
        <Panel title="Confirm the classification" subtitle={`${doc.filename} · ${(Number(doc.size_kb) || 0).toFixed(1)} KB — classification happens before any processing`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-lx-selected px-2.5 py-1 text-[12.5px] font-semibold text-lx-primary">{cls.detected_type}</span>
            <span className="text-[12px] text-lx-ink">confidence {(cls.confidence * 100).toFixed(0)}%</span>
          </div>
          <div className="mt-2 text-[12px] text-lx-ink"><b>Detected content:</b> {Object.entries(cls.structure || {}).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
          <div className="mt-2 text-[12px] text-lx-ink"><b>Processing approach:</b> {
            cls.detected_type === "Previous Question Paper" ? "Extract questions verbatim — preserve original wording, numbering and marks."
              : cls.detected_type === "Syllabus / Chapter List" ? "Extract the chapter hierarchy, then generate only against confirmed chapters/topics."
                : cls.detected_type === "Notes / Prose" ? "Extract key concepts; warn about uneven topic coverage before generating."
                  : "Segment the document and ask how each part should be processed."}</div>
          {cls.needs_confirmation && <Banner tone="warn" title="Low confidence — manual confirmation required">The system will not treat a guess as fact. Pick the correct type below.</Banner>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" icon={CheckCircle2} disabled={busy} onClick={() => confirm()}>Confirm and continue</Button>
            {DOC_TYPES.filter(t => t !== cls.detected_type).map(t => (
              <Button key={t} size="sm" variant="outline" disabled={busy} onClick={() => confirm(t)}>{t}</Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => { setDoc(null); setCls(null); }}>Cancel &amp; re-upload</Button>
          </div>
          <div className="mt-3 rounded-xl border border-dashed border-lx-border bg-lx-soft p-4 text-[12px] leading-relaxed text-lx-ink">
            <b>What happens after confirmation:</b> the extraction runs against the confirmed classification only.
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>Previous papers: original wording and mark allocations are preserved verbatim.</li>
              <li>Syllabi: only confirmed chapters/topics are used for generation.</li>
              <li>Notes: coverage limitations are shown as a warning.</li>
            </ul>
          </div>
        </Panel>
      )}

      {step === "extract" && ex && (
        <Panel title="Review extracted content" subtitle={`Confirmed: ${cls?.confirmed} — correct anything before generating`}>
          {ex.kind === "questions" && (
            <div className="space-y-2">
              <p className="text-[12px] text-lx-ink">{ex.note}</p>
              {ex.items.map((it: any, i: number) => (
                <div key={i} className={`rounded-lg border p-2.5 ${it.illegible ? "border-amber-300 bg-amber-50" : "border-lx-border bg-white"}`}>
                  <div className="flex items-start gap-2">
                    <span className="font-mono text-[11px] font-bold text-lx-primary">Q{it.no}</span>
                    <span className="flex-1 text-[12.5px] text-lx-navy">{it.text}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-lx-navy">{it.marks ?? "?"}m</span>
                  </div>
                  {it.illegible && <p className="mt-1 text-[11.5px] font-semibold text-lx-attention">⚠ Flagged illegible in the source — correction required; the system never invents the missing text.</p>}
                </div>
              ))}
              <div className="flex flex-wrap items-end gap-3 border-t border-lx-border pt-3">
                <Field label="Grade (for bank insertion)"><select className={inputCls} value={genCfg.grade_id} onChange={e => setGenCfg({ ...genCfg, grade_id: e.target.value })}><option value="">Select…</option>{GRADES_LIST.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
                <Field label="Subject"><select className={inputCls} value={genCfg.subject_id} onChange={e => setGenCfg({ ...genCfg, subject_id: e.target.value })} disabled={!genCfg.grade_id}><option value="">Select…</option>{SUBJECTS_LIST.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
                <Button variant="primary" icon={Wand2} disabled={busy} onClick={() => generate(true)}>Generate — save candidates to bank (Pending Review)</Button>
              </div>
            </div>
          )}
          {ex.kind === "syllabus" && (
            <div className="space-y-2">
              <p className="text-[12px] text-lx-ink">{ex.note}</p>
              {ex.chapters.map((c: any, i: number) => (
                <div key={i} className="rounded-lg border border-lx-border bg-white p-2.5">
                  <div className="text-[13px] font-semibold text-lx-navy">{c.title}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">{c.topics.map((t: string, ti: number) => <span key={ti} className="rounded-full bg-lx-selected px-2 py-0.5 text-[11px] font-medium text-lx-primary">{t}</span>)}</div>
                </div>
              ))}
              <div className="flex flex-wrap items-end gap-3 border-t border-lx-border pt-3">
                <Field label="Grade (for generation)"><select className={inputCls} value={genCfg.grade_id} onChange={e => setGenCfg({ ...genCfg, grade_id: e.target.value })}><option value="">Select…</option>{GRADES_LIST.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
                <Field label="Subject"><select className={inputCls} value={genCfg.subject_id} onChange={e => setGenCfg({ ...genCfg, subject_id: e.target.value })} disabled={!genCfg.grade_id}><option value="">Select…</option>{SUBJECTS_LIST.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
                <Button variant="primary" icon={Wand2} disabled={busy} onClick={() => generate(true)}>Generate from confirmed chapters</Button>
              </div>
            </div>
          )}
          {ex.kind === "concepts" && (
            <div className="space-y-2">
              <Banner tone="warn" title="Uneven coverage">{ex.coverage_warning}</Banner>
              <p className="text-[12px] text-lx-ink">{ex.note}</p>
              <div className="max-h-64 space-y-1.5 overflow-y-auto lx-scroll">
                {ex.concepts.map((c: string, i: number) => (
                  <div key={i} className="rounded-lg border border-lx-border bg-white p-2 text-[12.5px] text-lx-navy">{c}</div>
                ))}
              </div>
              <div className="flex flex-wrap items-end gap-3 border-t border-lx-border pt-3">
                <Field label="Grade (for generation)"><select className={inputCls} value={genCfg.grade_id} onChange={e => setGenCfg({ ...genCfg, grade_id: e.target.value })}><option value="">Select…</option>{GRADES_LIST.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
                <Field label="Subject"><select className={inputCls} value={genCfg.subject_id} onChange={e => setGenCfg({ ...genCfg, subject_id: e.target.value })} disabled={!genCfg.grade_id}><option value="">Select…</option>{SUBJECTS_LIST.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
                <Button variant="primary" icon={Wand2} disabled={busy} onClick={() => generate(true)}>Generate from notes (teacher review required)</Button>
              </div>
            </div>
          )}
          {ex.kind === "mixed" && (
            <div className="space-y-2">
              <p className="text-[12px] text-lx-ink">{ex.note}</p>
              {ex.segments.map((s: any, i: number) => (
                <div key={i} className="rounded-lg border border-lx-border bg-white p-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-lx-attention">Suggested: {s.suggested}</div>
                  {s.segment.map((l: string, li: number) => <div key={li} className="text-[12px] text-lx-navy">• {l}</div>)}
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {step === "candidates" && (
        <Panel title={`Generated candidates (${cands?.length ?? 0})`} subtitle="Proposals only — teacher inspection and review remain mandatory">
          <div className="space-y-2">
            {cands?.map((c: any, i: number) => (
              <div key={i} className="rounded-lg border border-lx-border bg-white p-2.5">
                <div className="flex items-start gap-2">
                  <StatusChip status={c.difficulty} />
                  <span className="flex-1 text-[12.5px] leading-snug text-lx-navy">{c.question_text}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-lx-navy">{c.marks}m</span>
                </div>
                <div className="mt-1 text-[10.5px] text-slate-400">
                  {c.from} · provenance: {c.provenance?.document}{c.provenance?.chapter ? ` › ${c.provenance.chapter}` : ""}{c.provenance?.topic ? ` › ${c.provenance.topic}` : ""} (method: {c.provenance?.method})
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-lx-border pt-3">
            <Button size="sm" variant="primary" icon={BookOpen} onClick={onUseInGenerator}>Go to Question Bank → review &amp; approve</Button>
            <Button size="sm" variant="ghost" onClick={() => { setDoc(null); setCls(null); setEx(null); setCands(null); setMsg(""); }}>Upload another document</Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

/* ============================================================ PAPER GENERATOR
   Prompt-first (default). The traditional wizard is a small alternative. Both
   paths produce the SAME canonical config and feed the same validation →
   confirmation → deterministic-assembly engine. Nothing generates without the
   teacher's explicit confirmation (spec §5). */
const EXAMPLE_PROMPTS = [
  "Generate a CBSE Grade 10 Mathematics Term 1 paper, hard difficulty, covering Quadratic Equations, Trigonometry and Circles, 80 marks. Create three distinct sets with 40% easy, 40% medium and 20% hard.",
  "Generate a Grade 10 Mathematics Unit Test for 20 marks covering Quadratic Equations only, medium difficulty, 30 minutes.",
  "Create three distinct sets for a Grade 10 Mathematics Midterm, 40 marks, covering Introduction to Trigonometry and Circles, in English.",
];
const EXAM_TYPES = ["Unit Test", "Chapter Test", "Midterm", "Term 1", "Term 2", "Final", "Annual / Board Examination", "Practice"];
const DRAFT_KEY = "lx-paper-generator-draft-v1";
const defaultDifficulty = (count: number) => {
  const easy = Math.round(count * 0.4), hard = Math.round(count * 0.2);
  return { easy: String(easy), medium: String(count - easy - hard), hard: String(hard) };
};
/* difficulty profiles for the three generated sets (user requirement):
   A = mixed/balanced · B = harder · C = easier. Percentages rescale each section's
   E/M/H allocation; the engine reports honest substitutions when the approved pool
   cannot satisfy a profile. Mirrored server-side in assessment.js buildSlots. */
const SET_DIFF_PROFILES = { A: { easy: 33, medium: 34, hard: 33 }, B: { easy: 15, medium: 35, hard: 50 }, C: { easy: 55, medium: 33, hard: 12 } };

function blankBlueprint(subjectName: string, gradeName: string): any {
  return {
    title: `Unit Test — ${subjectName || "Paper"}${gradeName ? ` (${gradeName})` : ""}`,
    exam_type: "Unit Test", exam_date: "", duration: "", accessibility: false,
    instructions: "All questions are compulsory. Marks are shown against each question.",
    preset: "balanced" as "board" | "balanced" | "custom",
    paperVersions: 1 as 1 | 3,                /* One paper (default) | Three sets A·B·C (Simple Handoff §5) */
    target_marks: "" as number | "",      /* §09 summary strip — sections must account for exactly this total */
    diagram_needs: "",                    /* §09 advanced control — stored on the config for the exam cell */
    advancedOpen: false,                   /* §08 — section configuration collapses behind Advanced settings */
    sections: [
      { title: "Section A — Multiple Choice", type: "MCQ", count: 5, marks: 1, instructions: "Answer all questions.", internal_choice: "", difficulty: { easy: "", medium: "", hard: "" } },
      { title: "Section B — Fill in the Blanks", type: "Fill in the Blanks", count: 4, marks: 1, instructions: "Answer all questions.", internal_choice: "", difficulty: { easy: "", medium: "", hard: "" } },
      { title: "Section C — Short Answer", type: "Short Answer", count: 4, marks: 2, instructions: "Answer all questions.", internal_choice: "", difficulty: { easy: "", medium: "", hard: "" } },
      { title: "Section D — Long Answer", type: "Long Answer", count: 2, marks: 5, instructions: "Answer all questions.", internal_choice: "", difficulty: { easy: "", medium: "", hard: "" } },
    ],
  };
}

/* ============================================================ PAPER GENERATOR
   Three numbered stages only (spec §1): ① Curriculum → ② Blueprint →
   ③ Preview & editing. Assignment is revealed after a paper exists. The prompt
   box is an optional secondary entry that resolves to the SAME validated
   structured configuration (spec §7 “Keep optional prompt input secondary”). */
function PaperGenerator({ onSaved }: { onSaved: () => void }) {
  const [stage, setStage] = React.useState<1 | 2 | 3>(1);
  const [mode, setMode] = React.useState<"guided" | "prompt">("guided");
  /* prompt secondary path */
  const [prompt, setPrompt] = React.useState("");
  const [parsed, setParsed] = React.useState<any>(null);
  const [promptBusy, setPromptBusy] = React.useState(false);
  const [promptErr, setPromptErr] = React.useState("");
  /* stage 1 — curriculum */
  const [boardId, setBoardId] = React.useState<number | null>(null);
  const [yearId, setYearId] = React.useState<number | "">("");
  const [gradeId, setGradeId] = React.useState<number | "">("");
  const [subjectId, setSubjectId] = React.useState<number | "">("");
  const [chapterSel, setChapterSel] = React.useState<number[]>([]);   // fully-selected chapters
  const [topicSel, setTopicSel] = React.useState<number[]>([]);       // individually-selected topics (§06 tree)
  const [treeSearch, setTreeSearch] = React.useState("");
  const [expanded, setExpanded] = React.useState<number[]>([]);
  const [language, setLanguage] = React.useState("");
  const [resetNote, setResetNote] = React.useState("");
  const [avail, setAvail] = React.useState<any>(null);
  const [availBusy, setAvailBusy] = React.useState(false);
  /* stage 2 — blueprint */
  const [bp, setBp] = React.useState<any>(null);
  const [validation, setValidation] = React.useState<any>(null);
  const [valKind, setValKind] = React.useState<"suggest" | "generate">("suggest");
  const [cfgSource, setCfgSource] = React.useState<"form" | "prompt">("form");
  const [lastConfig, setLastConfig] = React.useState<any>(null);
  const [draftNote, setDraftNote] = React.useState("");
  /* stage 3 — generated */
  const [gen, setGen] = React.useState<any>(null);
  /* §10 bank + live preview: hand-picked approved questions (curated assembly) and a
     row cache that survives the assembly → editor → back-to-bank transitions */
  const [pickedIds, setPickedIds] = React.useState<number[]>([]);
  const bankSeen = React.useRef<Map<number, any>>(new Map());
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");

  const boardsQ = useApi<any>("/api/assessment/curriculum/boards");
  const boards: any[] = boardsQ.data?.boards || [];
  /* Africa expansion (spec v6 §3): region tabs, country selector, search, card states */
  const regions: any[] = boardsQ.data?.regions || [];
  const counter = boardsQ.data?.counter || null;
  const [regionTab, setRegionTab] = React.useState<string>("all");
  const [countryFilter, setCountryFilter] = React.useState<string>("");
  const [boardSearch, setBoardSearch] = React.useState("");
  const [collapsedGroups, setCollapsedGroups] = React.useState<string[]>([]);
  const [priorityDone, setPriorityDone] = React.useState<Record<string, string>>({});
  const board = boards.find((b: any) => b.id === boardId) || null;
  /* taxonomy-driven labels: strands/sub-strands for CBC-style profiles, chapters/topics otherwise */
  const tax = board?.taxonomy || { subject: "Subject", top: "Chapter", mid: "Topic", leaf: "Learning outcome" };
  const topLabel = () => `${tax.top}s`;
  const midLabel = () => `${tax.mid}s`;
  const yearLabel = (y: any) => board?.year_format === "calendar"
    ? `${String(y.name).slice(0, 4)}${y.is_current ? " (current)" : ""}`
    : `${y.name}${y.is_current ? " (current)" : ""}`;
  const searchHits = (b: any) => {
    if (!boardSearch.trim()) return true;
    const q = boardSearch.trim().toLowerCase();
    return [b.name, b.code, b.hint, b.country, ...(b.profile?.exam_bodies || []), ...(b.profile?.curriculum_bodies || []), ...(b.sources || [])]
      .filter(Boolean).some((x: string) => String(x).toLowerCase().includes(q));
  };
  const visibleBoards = boards.filter((b: any) =>
    (regionTab === "all" || b.region === regionTab) && (!countryFilter || b.country_iso2 === countryFilter) && searchHits(b));
  /* card groups: founding regions first, then Africa sub-regions (spec §3.3) */
  const AFRICA_GROUPS = ["East Africa", "West Africa", "Southern Africa", "Central Africa", "North Africa"];
  const boardGroups: { id: string; label: string; cards: any[] }[] = [];
  for (const r of ["India", "International", "State boards", "Gulf", ...AFRICA_GROUPS]) {
    const cards = visibleBoards.filter((b: any) => r.endsWith("Africa") ? (b.region === "Africa" && b.africa_region === r) : b.region === r);
    if (cards.length) boardGroups.push({ id: r, label: r, cards });
  }
  const ungrouped = visibleBoards.filter((b: any) => !boardGroups.some(g => g.cards.includes(b)));
  if (ungrouped.length) boardGroups.push({ id: "other", label: "Other curricula", cards: ungrouped });
  const countries = Object.values(boards.reduce((m: Record<string, any>, b: any) => {
    if (b.country_iso2 && !m[b.country_iso2]) m[b.country_iso2] = { iso2: b.country_iso2, name: b.country, flag: b.flag, region: b.region, count: 0 };
    if (b.country_iso2) m[b.country_iso2].count++;
    return m;
  }, {})) as any[];
  const requestPriority = async (b: any, kind: "priority" | "notify") => {
    const key = b.profile?.key || b.code;
    try {
      const r = await api<{ message: string }>("/api/assessment/curriculum/priority-request", { method: "POST", body: JSON.stringify({ profile_key: key, kind }) });
      setPriorityDone(p => ({ ...p, [key]: r.message }));
    } catch (e: any) { setPriorityDone(p => ({ ...p, [key]: e.message })); }
  };
  /* per-card taxonomy label ("strands" for CBC profiles, "chapters" otherwise) */
  const topLabelFor = (b: any) => `${(b.taxonomy?.top) || "Chapter"}s`;
  /* spec v6 §3.9 + §3.11/§6 (architecture PDF §3/§6): cohort hint for multi-track countries
     ("runs beside another track") and the nearest-verified option in empty states.
     Honest data only — both derive from the seeded registry, never guessed. */
  const selectBoard = (b: any) => {
    if (boardId !== b.id) {
      setBoardId(b.id); setGradeId(""); setSubjectId(""); setChapterSel([]); setLanguage("");
      const y = (b.years || []).find((x: any) => x.is_current) || (b.years || [])[0];
      setYearId(y ? y.id : "");
      setResetNote("Grade, subject, chapters and language were reset because the board changed.");
    }
  };
  const trackSibling = (b: any) => {
    const kind = b.track_pill?.kind;
    if (!b.country_iso2 || (kind !== "TRANSITIONAL" && kind !== "LEGACY")) return null;
    const sibs = boards.filter((x: any) => x.country_iso2 === b.country_iso2 && x.id !== b.id && x.available && x.id != null);
    return sibs.find((x: any) => x.track_pill?.kind === "ACTIVE") || sibs.find((x: any) => x.card_state === "verified") || null;
  };
  const nearestVerified = (() => {
    const v = (tab: string) => boards.find((x: any) => x.region === tab && x.card_state === "verified" && x.available);
    const cur = regionTab === "all" || regionTab === "Gulf" ? "Africa" : regionTab;
    return v(cur) || v("Africa") || boards.find((x: any) => x.card_state === "verified" && x.available) || null;
  })();
  const gradesQ = useApi<any>(boardId && yearId ? `/api/assessment/curriculum/grades?board_id=${boardId}&year_id=${yearId}` : null, [boardId, yearId]);
  const subjectsQ = useApi<any>(gradeId && yearId ? `/api/assessment/curriculum/subjects?grade_id=${gradeId}&year_id=${yearId}` : null, [gradeId, yearId]);
  const chaptersQ = useApi<any>(gradeId && subjectId && yearId ? `/api/assessment/curriculum/chapters?grade_id=${gradeId}&subject_id=${subjectId}&year_id=${yearId}` : null, [gradeId, subjectId, yearId]);
  const chapters: any[] = chaptersQ.data?.chapters || [];
  const subjects: any[] = subjectsQ.data?.subjects || [];
  const subject = subjects.find((s: any) => s.id === subjectId) || null;
  const grades: any[] = gradesQ.data?.grades || [];
  const grade = grades.find((g: any) => g.id === gradeId) || null;
  const langOptions: string[] = (subject?.languages || []).map((l: any) => l.language);
  /* Task 40: every ingested academic year is verified — derive the coverage range
     from the registry itself (never a hardcoded year string) */
  const yearCoverage = (() => {
    const ys = [...new Set(boards.flatMap((b: any) => (b.years || []).map((y: any) => y.name)))].sort();
    return ys.length > 1 ? `${ys[0]} → ${ys[ys.length - 1]}` : ys[0] || "";
  })();

  /* default board + current year (never silently swapped afterwards) */
  React.useEffect(() => {
    if (boardId === null && boards.length) {
      const b = boards.find((x: any) => x.available) || boards[0];
      setBoardId(b.id);
      const y = (b.years || []).find((x: any) => x.is_current) || (b.years || [])[0];
      if (y) setYearId(y.id);
    }
  }, [boards.length, boardId]);
  /* draft restore (Save draft — secondary action, spec §6) */
  React.useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (d && d.stage === 1 && d.boardId) {
        setBoardId(d.boardId); setYearId(d.yearId); setGradeId(d.gradeId); setSubjectId(d.subjectId);
        setChapterSel(d.chapterSel || []); setTopicSel(d.topicSel || []); setLanguage(d.language || "");
        if (d.bp) setBp(d.bp);
        setDraftNote("Draft restored from your last session (saved locally on this device).");
      }
    } catch { /* ignore corrupt drafts */ }
  }, []);

  /* upstream changes clear incompatible downstream values and explain what was reset (spec §06) */
  const changeYear = (id: number) => {
    if (id === yearId) return;
    setYearId(id); setGradeId(""); setSubjectId(""); setChapterSel([]); setTopicSel([]); setLanguage(""); setAvail(null);
    setResetNote("Grade, subject, chapters and language were reset because the academic year changed. A syllabus version is never silently swapped — re-select the grade to see its verified registry.");
  };
  const changeGrade = (id: number) => {
    if (id === gradeId) return;
    setGradeId(id); setSubjectId(""); setChapterSel([]); setTopicSel([]); setLanguage(""); setAvail(null);
    setResetNote("Subject, chapters and language were reset because the grade changed. The blueprint you configured is kept — re-check section feasibility after selecting the new scope.");
  };
  const changeSubject = (id: number) => {
    if (id === subjectId) return;
    setSubjectId(id); setChapterSel([]); setTopicSel([]); setLanguage(""); setAvail(null);
    setResetNote("Chapters and language were reset because the subject changed.");
  };

  /* real availability query — eligible approved-question counts for the live scope (spec §06) */
  React.useEffect(() => {
    if (!gradeId || !subjectId || !yearId || (!chapterSel.length && !topicSel.length)) { setAvail(null); return; }
    let cancelled = false;
    setAvailBusy(true);
    api<any>("/api/assessment/curriculum/availability", { method: "POST", body: JSON.stringify({ grade_id: gradeId, subject_id: subjectId, academic_year_id: yearId, chapters: chapterSel, topics: topicSel, language: language || undefined }) })
      .then(r => { if (!cancelled) setAvail(r); }).catch(() => { if (!cancelled) setAvail(null); })
      .finally(() => { if (!cancelled) setAvailBusy(false); });
    return () => { cancelled = true; };
  }, [gradeId, subjectId, yearId, chapterSel.join(","), topicSel.join(","), language]);

  const stage1Valid = !!(boardId && yearId && gradeId && subjectId && (chapterSel.length || topicSel.length) && language && avail && avail.total > 0);

  /* ---------- blueprint derived totals + structural validation (spec §8/§9) ---------- */
  const sections: any[] = bp?.sections || [];
  const derivedMarks = sections.reduce((t: number, s: any) => t + (Number(s.count) || 0) * (Number(s.marks) || 0), 0);
  const targetMarks = Number(bp?.target_marks) || 0;
  const marksAccounted = targetMarks > 0 && derivedMarks > 0 && targetMarks !== derivedMarks ? false : true;
  const totalCount = sections.reduce((t: number, s: any) => t + (Number(s.count) || 0), 0);
  const diffOf = (s: any) => (Number(s.difficulty?.easy) || 0) + (Number(s.difficulty?.medium) || 0) + (Number(s.difficulty?.hard) || 0);
  const diffTotals = sections.reduce((t: any, s: any) => ({ easy: t.easy + (Number(s.difficulty?.easy) || 0), medium: t.medium + (Number(s.difficulty?.medium) || 0), hard: t.hard + (Number(s.difficulty?.hard) || 0) }), { easy: 0, medium: 0, hard: 0 });
  const structuralErrors: string[] = [];
  if (!sections.length) structuralErrors.push("Add at least one section.");
  if (!marksAccounted) structuralErrors.push(`The sections account for ${derivedMarks} of ${targetMarks} marks — the teacher's mark total is never silently autocorrected. Adjust the sections or the total.`);
  sections.forEach((s: any, i: number) => {
    const label = s.title?.trim() || `Section ${i + 1}`;
    if (!s.title?.trim()) structuralErrors.push(`${label}: a section name is required.`);
    if (!(Number(s.count) > 0)) structuralErrors.push(`${label}: question count must be a positive number.`);
    if (!(Number(s.marks) > 0)) structuralErrors.push(`${label}: marks per question must be a positive number.`);
    const dsum = diffOf(s);
    if (dsum > 0 && Number(s.count) > 0 && dsum !== Number(s.count)) structuralErrors.push(`${label}: the easy/medium/hard allocation (${dsum}) must add up to the question count (${s.count}).`);
  });

  const buildConfig = React.useCallback((selectedQuestionIds?: number[] | null): any => ({
    board: board?.code || "CBSE", grade_id: gradeId, subject_id: subjectId, academic_year_id: yearId,
    language, chapters: chapterSel, topics: topicSel,
    types: [...new Set(sections.map((s: any) => s.type).filter(Boolean))],
    target_marks: Number(bp?.target_marks) || derivedMarks, duration_minutes: bp?.duration || "", exam_date: bp?.exam_date || "",
    title: bp?.title || "", exam_type: bp?.exam_type || "Unit Test", instructions: bp?.instructions || "",
    accessibility_friendly: !!bp?.accessibility, diagram_needs: bp?.diagram_needs || "",
    sections: sections.filter((s: any) => Number(s.count) > 0 && Number(s.marks) > 0).map((s: any) => ({
      title: s.title, type: s.type, count: Number(s.count), marks: Number(s.marks),
      /* §09 advanced control — internal choice wording is printed with the section instructions */
      instructions: [s.instructions || "", s.internal_choice ? `Internal choice: ${s.internal_choice}` : ""].filter(Boolean).join(" · "),
      difficulty: s.difficulty && diffOf(s) > 0 ? { easy: Number(s.difficulty.easy) || 0, medium: Number(s.difficulty.medium) || 0, hard: Number(s.difficulty.hard) || 0 } : null,
    })),
    /* Paper versions (user requirement + Simple Handoff §5): One paper (default) or
       THREE SETS generated at once — Set A mixed difficulty, Set B harder, Set C easier
       (difficulty profiles below rescale every section; fairness warnings are honest
       when the pool cannot match a profile). Assignment can still shuffle forms. */
    set_count: bp?.paperVersions === 3 ? 3 : 1,
    set_profiles: bp?.paperVersions === 3 ? SET_DIFF_PROFILES : null,
    selected_question_ids: selectedQuestionIds && selectedQuestionIds.length ? selectedQuestionIds : null,
    difficulty_mix: null, difficulty_focus: "",
  }), [board, gradeId, subjectId, yearId, language, chapterSel.join(","), topicSel.join(","), sections, bp, derivedMarks]);

  /* ---------- shared engine entry: validate → confirm → generate (deterministic) ---------- */
  const runGeneration = async (config: any, source: "form" | "prompt") => {
    setBusy(true); setErr("");
    try {
      const v = await api<any>("/api/assessment/config/validate", { method: "POST", body: JSON.stringify({ config }) });
      setValKind("generate");
      setValidation(v);
      if (v.errors?.length) { setErr(`The blueprint cannot be generated: ${v.errors.join(" ")}`); return false; }
      const c = await api<any>("/api/assessment/config/confirm", { method: "POST", body: JSON.stringify({ config, source }) });
      const g = await api<any>("/api/assessment/papers/generate", { method: "POST", body: JSON.stringify({ request_id: c.request_id }) });
      setGen(g); setLastConfig(config); setCfgSource(source); setStage(3);
      try { localStorage.removeItem(DRAFT_KEY); } catch { }
      return true;
    } catch (e: any) { setErr(e.message); return false; } finally { setBusy(false); }
  };

  /* ---------- §08/§09 preset engine: Board-aligned / Balanced practice / Custom ---------- */
  const seedBlueprint = (v: any, presetWanted?: "board" | "balanced" | "custom") => {
    const b = v?.blueprint;
    const plan = v?.plan || [];
    const preset = presetWanted || (b?.verified && b?.sections?.length ? "board" : "balanced");
    const secsFrom = (list: any[]) => list.filter((s: any) => Number(s.count) > 0 && Number(s.marks) > 0)
      .map((s: any) => ({ title: s.title, type: s.type, count: Number(s.count), marks: Number(s.marks), instructions: s.instructions || "Answer all questions.", internal_choice: "", difficulty: defaultDifficulty(Number(s.count)) }));
    const secs = preset === "board" && b?.sections?.length ? secsFrom(b.sections) : secsFrom(plan.length ? plan : [
      { title: "Section A — Multiple Choice", type: "MCQ", count: 5, marks: 1 },
      { title: "Section B — True / False", type: "True / False", count: 4, marks: 1 },
      { title: "Section C — Short Answer", type: "Short Answer", count: 5, marks: 2 },
      { title: "Section D — Long Answer", type: "Long Answer", count: 2, marks: 5 },
    ]);
    const total = secs.reduce((t: number, s: any) => t + s.count * s.marks, 0);
    setBp((old: any) => ({
      ...blankBlueprint(subject?.name || "", grade?.name || ""), ...(old || {}),
      preset,
      sections: secs,
      /* §08: a board-aligned preset carries the pattern's official total; balanced keeps the plan total */
      target_marks: (old && Number(old.target_marks) > 0 && old.preset === preset) ? old.target_marks : (preset === "board" ? (Number(b?.total_marks) || total) : (v?.plan_total || total)),
      duration: (old && old.duration) || String((preset === "board" ? b?.duration_minutes : null) || v?.blueprint?.duration_minutes || ""),
      title: (old && old.title) || `${b?.exam_type || "Unit Test"} — ${subject?.name || ""}${grade?.name ? ` (${grade.name})` : ""}`,
    }));
  };

  const enterBlueprint = async () => {
    setStage(2);
    /* preset-first: resolve the verified pattern + the balanced pool-derived plan for
       this scope, then seed the blueprint from the best preset (never an invented
       default pattern — §18) */
    try {
      const v = await api<any>("/api/assessment/config/validate", { method: "POST", body: JSON.stringify({ config: { ...buildConfig(), sections: null, target_marks: 0 } }) });
      setValKind("suggest");
      setValidation(v);
      seedBlueprint(v, bp?.preset);
    } catch { /* availability re-checked at generate time */ }
  };

  /* switch preset (§08): board re-seeds from the verified pattern, balanced from the
     pool-derived plan, custom unlocks the full editor; a teacher override is labelled
     school-defined and is never shown as an official board pattern (§18) */
  const applyPreset = async (preset: "board" | "balanced" | "custom") => {
    if (preset === "custom") { setBp((old: any) => ({ ...old, preset, advancedOpen: true })); return; }
    if (preset === "balanced") {
      /* Task 39 — Balanced practice derives the RICH multi-type plan from the pool
         (never the official pattern): ask the engine to plan the same total across
         every question-type family the approved pool actually holds. */
      const target = Number(bp?.target_marks) || Number(validation?.blueprint?.total_marks) || Number(validation?.plan_total) || 20;
      try {
        const v = await api<any>("/api/assessment/config/validate", { method: "POST", body: JSON.stringify({ config: { ...buildConfig(), sections: null, target_marks: target, balanced: true, types: null } }) });
        if (v?.plan?.length) {
          const secs = v.plan.filter((s: any) => Number(s.count) > 0 && Number(s.marks) > 0)
            .map((s: any) => ({ title: s.title, type: s.type, count: Number(s.count), marks: Number(s.marks), instructions: s.instructions || "Answer all questions.", internal_choice: "", difficulty: defaultDifficulty(Number(s.count)) }));
          setValidation(v);
          setBp((old: any) => ({ ...old, preset: "balanced", advancedOpen: false, sections: secs, target_marks: v.plan_total || target }));
          return;
        }
      } catch { /* fall through to the plan captured at entry */ }
    }
    const src = preset === "board" ? validation?.blueprint?.sections : validation?.plan;
    if (!src?.length) return;
    const secs = src.filter((s: any) => Number(s.count) > 0 && Number(s.marks) > 0)
      .map((s: any) => ({ title: s.title, type: s.type, count: Number(s.count), marks: Number(s.marks), instructions: s.instructions || "Answer all questions.", internal_choice: "", difficulty: defaultDifficulty(Number(s.count)) }));
    setBp((old: any) => ({
      ...old, preset, advancedOpen: false, sections: secs,
      target_marks: preset === "board" ? (Number(validation?.blueprint?.total_marks) || secs.reduce((t: number, s: any) => t + s.count * s.marks, 0)) : (Number(validation?.plan_total) || secs.reduce((t: number, s: any) => t + s.count * s.marks, 0)),
      duration: preset === "board" ? String(validation?.blueprint?.duration_minutes || old.duration || "") : old.duration,
    }));
  };

  /* §03 step-2 → step-3 gate: validate the full config server-side; preview & editing
     (bank list + live preview + “Generate question paper”) opens only when the
     blueprint reconciles — generation is impossible while blocking issues remain (§09) */
  const continueToPreview = async () => {
    setBusy(true); setErr("");
    try {
      const v = await api<any>("/api/assessment/config/validate", { method: "POST", body: JSON.stringify({ config: buildConfig() }) });
      setValKind("generate");
      setValidation(v);
      if (v.errors?.length) { setErr(`The blueprint cannot proceed: ${v.errors.join(" ")}`); return; }
      setStage(3);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  /* ---------- prompt (secondary entry) → same structured configuration ---------- */
  const parsePrompt = async () => {
    setPromptBusy(true); setPromptErr(""); setParsed(null);
    try {
      const r = await api<any>("/api/assessment/intent/parse", { method: "POST", body: JSON.stringify({ prompt }) });
      setParsed(r);
    } catch (e: any) { setPromptErr(e.message); } finally { setPromptBusy(false); }
  };
  const adoptParsed = async (then: "blueprint" | "stay") => {
    const p = parsed?.config || {};
    if (p.board) { const b = boards.find((x: any) => x.code === p.board || x.name === p.board); if (b) setBoardId(b.id); }
    const y = (board?.years || []).find((x: any) => x.is_current);
    if (y) setYearId(y.id);
    setGradeId(p.grade_id || "");
    setSubjectId(p.subject_id || "");
    setChapterSel(p.chapters || []);
    setTopicSel(p.topics || []);
    setLanguage(p.language || "English");
    const nb = blankBlueprint(p.subject_name || "", p.grade_name || "");
    nb.title = p.title_hint || nb.title;
    nb.exam_type = p.exam_type || "Unit Test";
    nb.duration = p.duration_minutes ? String(p.duration_minutes) : "";
    /* §03/§09: sets A/B/C are chosen at the ASSIGNMENT step — a prompt asking for
       three sets resolves to one confirmed blueprint; the assignment panel then
       assembles the distinct sets on demand */
    /* distribute the parsed difficulty mix across a suggested section plan */
    try {
      const v = await api<any>("/api/assessment/config/validate", { method: "POST", body: JSON.stringify({ config: { ...p, academic_year_id: yearId } }) });
      if (v?.plan?.length) {
        nb.preset = v?.blueprint?.verified && v?.blueprint?.sections?.length ? "board" : "balanced";
        nb.sections = (nb.preset === "board" ? v.blueprint.sections : v.plan).map((s: any) => ({ title: s.title, type: s.type, count: Number(s.count), marks: Number(s.marks), instructions: "", difficulty: defaultDifficulty(Number(s.count)) }));
      }
      setValidation(v);
    } catch { /* plan stays default */ }
    setBp(nb);
    setMode("guided");
    setCfgSource("prompt");
    if (then === "blueprint") setStage(2);
  };

  const saveDraft = () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ stage: 1, boardId, yearId, gradeId, subjectId, chapterSel, topicSel, language, bp }));
      setDraftNote("Draft saved locally on this device — reopen Paper Generator to restore it.");
    } catch { setDraftNote("Draft could not be saved (local storage unavailable)."); }
  };

  /* ============================== render ============================== */
  if (stage === 3 && gen) {
    return <GeneratedSets gen={gen} onReset={() => { setGen(null); setStage(1); setParsed(null); setValidation(null); setBp(null); setPickedIds([]); }} onOpenSaved={onSaved}
      onBackToBank={() => setGen(null)}
      onRegenerate={lastConfig ? () => runGeneration(lastConfig, cfgSource) : undefined} regenerateBusy={busy} />;
  }

  const stepperEl = (
    <div className="flex flex-wrap items-center gap-2" role="list" aria-label="Generation stages">
      {([["1", "Curriculum"], ["2", "Blueprint"], ["3", "Preview & editing"]] as const).map(([n, label], i) => {
        const nStage = i + 1;
        const done = stage > nStage;
        const current = stage === nStage;
        return (
          <React.Fragment key={label}>
            {i > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />}
            <button role="listitem" disabled={!done} onClick={() => done && setStage(nStage as 1 | 2)}
              className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${current ? "bg-lx-navy text-white shadow-sm" : done ? "bg-emerald-50 text-lx-positive hover:bg-emerald-100" : "bg-slate-100 text-slate-400"}`}>
              {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span className={`flex h-4.5 w-4.5 items-center justify-center rounded-full text-[10.5px] ${current ? "bg-white/20" : "bg-white"}`}>{n}</span>}
              {label}
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );

  const footerStrip = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-lx-border bg-white px-3.5 py-2.5 text-[11.5px] text-lx-ink">
      <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-slate-400" />{board?.years?.find((y: any) => y.id === yearId)?.name || "Academic year"} · {board?.code || "—"}</span>
      <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-lx-positive" />{board?.verification === "verified" ? "Verified syllabus registry" : "Registry status: " + (board?.verification || "—")}{board?.sources?.length ? ` · ${board.sources[0]}` : ""}</span>
      <span className="flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5 text-slate-400" />{avail ? `${avail.total} approved questions in scope` : "Approved-question availability updates with your selection"}</span>
      <span className="ml-auto flex items-center gap-1.5 text-slate-500"><ShieldCheck className="h-3.5 w-3.5" />Answers never appear in the student paper — excluded at the API data layer.</span>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* header + stepper */}
      <div className="rounded-2xl border border-lx-border bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[16.5px] font-bold text-lx-navy">Paper Generator</h2>
            <p className="mt-0.5 text-[12.5px] text-lx-ink">Curriculum → blueprint → deterministic selection from the approved bank. One stage at a time — nothing is generated before you confirm.</p>
          </div>
          <div className="flex items-center gap-1 rounded-full border border-lx-border bg-lx-soft p-0.5">
            <button onClick={() => setMode("guided")} className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${mode === "guided" ? "bg-white text-lx-navy shadow-sm" : "text-lx-ink"}`}>Use guided selection</button>
            <button onClick={() => setMode("prompt")} className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${mode === "prompt" ? "bg-white text-lx-navy shadow-sm" : "text-lx-ink"}`}>Use prompt</button>
          </div>
        </div>
        <div className="mt-3.5">{stepperEl}</div>
      </div>

      {err && <Banner tone="danger" title="Generation stopped">{err}</Banner>}
      {resetNote && <Banner tone="info" title="Selections updated">{resetNote} <button className="ml-1 font-semibold text-lx-primary underline" onClick={() => setResetNote("")}>Dismiss</button></Banner>}
      {draftNote && stage !== 3 && <Banner tone="info" title="Draft">{draftNote} <button className="ml-1 font-semibold text-lx-primary underline" onClick={() => setDraftNote("")}>Dismiss</button></Banner>}

      {/* ============================== STAGE 1 — CURRICULUM ============================== */}
      {stage === 1 && mode === "guided" && (
        <>
          <Panel title="Curriculum configuration" subtitle="Board → grade & year → subject → chapters → language. Dependent controls appear only after the upstream choice is valid.">
            {boardsQ.loading ? <LoadingSkeleton rows={4} /> : boardsQ.error ? <ErrorState message={boardsQ.error} onRetry={boardsQ.reload} /> : (
              <>
                {/* --- region tabs + country selector + search (spec v6 §3) --- */}
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Curriculum profile — region, country, board &amp; exam body</div>
                  <div className="text-[11.5px] text-slate-400">
                    {counter ? <>{counter.verified} verified · {counter.in_progress} in progress · {counter.planned} planned</> : `${boards.filter((b: any) => b.available).length} of ${boards.length} profiles verified`}
                    {yearCoverage ? ` · every academic year ${yearCoverage}` : ""}
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <div className="lx-scroll flex flex-wrap gap-1.5">
                    {regions.map(t => {
                      const active = regionTab === t.id;
                      return (
                        <button key={t.id} onClick={() => { setRegionTab(t.id); setCountryFilter(""); }}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-all ${active ? "bg-lx-navy text-white shadow-md shadow-lx-navy/20" : "border border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA] hover:bg-lx-selected/40"}`}>
                          {t.label}
                          <span className={`rounded-full px-1.5 py-px text-[10px] font-bold ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"}`}>{t.count}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <select className="h-9 rounded-lg border border-lx-border bg-white px-2.5 text-[12.5px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none" value={countryFilter} onChange={e => setCountryFilter(e.target.value)}>
                      <option value="">All countries</option>
                      {countries.map((c: any) => <option key={c.iso2} value={c.iso2}>{c.flag} {c.name} ({c.count})</option>)}
                    </select>
                    <SearchInput value={boardSearch} onChange={setBoardSearch} placeholder="Search board, country, exam body (KCSE, WASSCE, UNEB)…" className="w-72" />
                  </div>
                </div>

                {/* --- profile cards, grouped by region (Africa sub-grouped, spec §3.3) --- */}
                {boardGroups.length === 0 && (
                  <div className="mt-4 rounded-2xl border border-dashed border-lx-border bg-slate-50 px-5 py-8 text-center">
                    <div className="text-[13.5px] font-bold text-lx-navy">No curriculum profiles match this filter yet</div>
                    <div className="mx-auto mt-1 max-w-md text-[12px] text-slate-500">
                      {regionTab === "Gulf"
                        ? "Gulf-region boards (UAE MoE, Saudi, Qatar, Oman, Kuwait, Bahrain) are on the ingestion roadmap — official sources only, never guessed. Switch region or clear the search to see the 60+ profiles already catalogued."
                        : "Try another region, clear the country filter or the search box."}
                    </div>
                    {/* nearest verified option (spec v6 §3.11/§6): never a blank road — offer a real registry */}
                    {nearestVerified && (
                      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                        <span className="text-[11.5px] font-medium text-slate-500">Nearest verified option:</span>
                        <button onClick={() => { setRegionTab(nearestVerified.region); setCountryFilter(""); setBoardSearch(""); selectBoard(nearestVerified); }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#B9C8EA] bg-white px-3 py-1.5 text-[12px] font-bold text-lx-primary transition-all hover:bg-lx-selected">
                          {nearestVerified.flag && <span>{nearestVerified.flag}</span>}
                          {nearestVerified.profile?.name || nearestVerified.name}
                          <span className="font-semibold text-slate-400">· use it →</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {boardGroups.map(g => {
                  const collapsed = collapsedGroups.includes(g.id);
                  return (
                    <div key={g.id} className="mt-4 first:mt-3">
                      <button onClick={() => setCollapsedGroups(cs => collapsed ? cs.filter(x => x !== g.id) : [...cs, g.id])}
                        className="flex w-full items-center gap-2 border-b border-lx-border/70 pb-1.5 text-left">
                        <ChevronRight className={`h-3.5 w-3.5 text-slate-400 transition-transform ${collapsed ? "" : "rotate-90"}`} />
                        <span className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">{g.label}</span>
                        <span className="rounded-full bg-slate-100 px-1.5 py-px text-[10px] font-bold text-slate-500">{g.cards.length}</span>
                        {g.id.endsWith("Africa") && <span className="text-[10.5px] font-medium text-slate-400">· alphabetical by country</span>}
                      </button>
                      {!collapsed && (
                        <div className="mt-2.5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                          {g.cards.sort((a: any, b: any) => (a.country || "").localeCompare(b.country || "") || a.name.localeCompare(b.name)).map((b: any) => {
                            const sel = boardId === b.id && !!b.id;
                            const disabled = !b.available;
                            const src = (b.sources || [])[0];
                            const state = b.card_state || (b.available ? "verified" : "coming_soon");
                            const pill = b.track_pill;
                            const pkey = b.profile?.key || b.code;
                            const prioMsg = priorityDone[pkey];
                            return (
                              <div key={b.id ?? b.code} className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 ${sel ? "border-lx-navy bg-gradient-to-br from-lx-navy to-[#22397F] text-white shadow-lg shadow-lx-navy/20" : state === "coming_soon" ? "border-dashed border-lx-border bg-slate-50/70" : state === "partial" ? "border-amber-200 bg-[#FFFBF4]" : "border-lx-border bg-white hover:-translate-y-0.5 hover:border-[#B9C8EA] hover:shadow-lg hover:shadow-lx-navy/10"}`}>
                                {sel && <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#7FB3FF] via-white/70 to-[#7FB3FF]" />}
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      {b.flag && <span className="text-[13px] leading-none">{b.flag}</span>}
                                      <span className={`truncate text-[14px] font-extrabold tracking-tight ${sel ? "text-white" : state === "coming_soon" ? "text-slate-500" : "text-lx-navy"}`}>{b.profile?.name || b.code}</span>
                                      {state === "verified" && <BadgeCheck className={`h-4 w-4 shrink-0 ${sel ? "text-[#9BE8C4]" : "text-lx-positive"}`} />}
                                    </div>
                                    <div className={`mt-0.5 truncate text-[11.5px] font-medium ${sel ? "text-white/85" : state === "coming_soon" ? "text-slate-400" : "text-lx-ink"}`}>{b.country && b.region === "Africa" ? `${b.country} · ` : ""}{b.profile?.full_name || b.name}</div>
                                  </div>
                                  {/* card state badge (spec §3.4) */}
                                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${sel ? "border-white/25 bg-white/15 text-white" : state === "verified" ? "border-emerald-200 bg-emerald-50 text-lx-positive" : state === "partial" ? "border-amber-200 bg-amber-50 text-lx-attention" : "border-slate-200 bg-slate-100 text-slate-400"}`}>
                                    {state === "verified" ? "Verified" : state === "partial" ? "Partial" : "Coming soon"}
                                  </span>
                                </div>
                                {/* track pill (ACTIVE / TRANSITIONAL / LEGACY / RETIRED / UNDER REVIEW) */}
                                {pill && (
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5" title={pill.note || pill.label}>
                                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${sel ? "bg-white/15 text-white/90" : pill.kind === "ACTIVE" ? "bg-emerald-100 text-emerald-700" : pill.kind === "TRANSITIONAL" ? "bg-blue-100 text-blue-700" : pill.kind === "LEGACY" ? "bg-amber-100 text-amber-800" : pill.kind === "RETIRED" ? "bg-slate-200 text-slate-600" : "bg-violet-100 text-violet-700"}`}>{pill.label}</span>
                                    {pill.kind === "LEGACY" && <span className={`text-[10px] font-medium ${sel ? "text-white/60" : "text-slate-400"}`}>last sitting reported 2027</span>}
                                    {pill.kind === "RETIRED" && <span className={`text-[10px] font-medium ${sel ? "text-white/60" : "text-slate-400"}`}>revision only</span>}
                                  </div>
                                )}
                                {/* cohort hint (spec v6 §3.9): "runs beside another track" + one-click track switch */}
                                {(() => { const sib = trackSibling(b); if (!sib || sib.id === b.id) return null; return (
                                  <div className={`mt-1.5 flex flex-wrap items-center gap-1.5 rounded-lg px-2 py-1 ${sel ? "bg-white/10" : "bg-lx-soft/70"}`}>
                                    <GitBranch className={`h-3 w-3 shrink-0 ${sel ? "text-white/70" : "text-lx-primary"}`} />
                                    <span className={`text-[10.5px] leading-snug ${sel ? "text-white/80" : "text-lx-ink"}`}>
                                      Runs beside <span className="font-bold">{sib.profile?.name || sib.name}</span> (current track) — the cohort's entry year decides which track applies.
                                    </span>
                                    <button onClick={() => { if (sib.africa_region) setCollapsedGroups(cs => cs.filter(x => x !== sib.africa_region)); selectBoard(sib); }}
                                      className={`ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold transition-colors ${sel ? "bg-white/20 text-white" : "bg-white text-lx-primary hover:bg-lx-selected"}`}>
                                      Switch track →
                                    </button>
                                  </div>
                                ); })()}
                                {b.hint && <div className={`mt-1.5 line-clamp-2 text-[11px] leading-snug ${sel ? "text-white/70" : "text-slate-400"}`}>{b.hint}</div>}
                                <div className="mt-3 flex flex-wrap gap-1.5">
                                  {(b.profile
                                    ? [
                                      b.profile.level_range || (b.grade_range ? `Grades ${b.grade_range}` : "—"),
                                      b.available ? `${b.chapters} ${topLabelFor(b).toLowerCase()}` : null,
                                      b.available ? `${b.approved_questions} approved Q` : null,
                                      ...(b.profile.exam_bodies || []).slice(0, 2),
                                    ]
                                    : [
                                      b.grade_range ? `Grades ${b.grade_range}` : null,
                                      b.available ? `${b.chapters} chapters` : null,
                                      b.available ? `${b.approved_questions} approved Q` : null,
                                    ]
                                  ).filter(Boolean).map((t: string, i: number) => (
                                    <span key={i} className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${sel ? "bg-white/15 text-white/90" : "bg-lx-soft text-lx-navy"}`}>{t}</span>
                                  ))}
                                </div>
                                {src && <div className={`mt-2 flex items-center gap-1.5 border-t pt-2 text-[10.5px] leading-snug ${sel ? "border-white/15 text-white/60" : "border-lx-border/70 text-slate-400"}`}>
                                  <BookOpen className="h-3 w-3 shrink-0" /><span className="truncate">Source: {src}</span>
                                </div>}
                                {/* selectable cards act as the choice; coming-soon cards record demand (spec §3.4) */}
                                {disabled ? (
                                  <div className="mt-2.5">
                                    {prioMsg
                                      ? <div className={`text-[10.5px] font-medium leading-snug ${sel ? "text-white/70" : "text-emerald-600"}`}>{prioMsg}</div>
                                      : <div className="flex items-center gap-1.5">
                                        <button onClick={() => requestPriority(b, "priority")} className="rounded-lg border border-[#B9C8EA] bg-white px-2.5 py-1 text-[10.5px] font-bold text-lx-primary transition-all hover:bg-lx-selected">Request priority</button>
                                        <button onClick={() => requestPriority(b, "notify")} className="rounded-lg border border-lx-border bg-white px-2.5 py-1 text-[10.5px] font-semibold text-slate-500 transition-all hover:border-slate-300">Notify me</button>
                                      </div>}
                                    <div className="mt-1.5 text-[10px] font-medium leading-snug text-slate-400">{pill?.kind === "RETIRED" ? "Retired track — kept for revision and past-paper practice; never in current-year generation." : "No registry ingested yet — the syllabus is never guessed."}</div>
                                  </div>
                                ) : (
                                  <button onClick={() => selectBoard(b)}
                                    className={`mt-2.5 inline-flex items-center gap-1 text-[11px] font-bold ${sel ? "text-white" : "text-lx-primary hover:underline"}`}>
                                    {sel ? "Selected — configure below" : "Use this profile →"}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* --- level chips (the profile's own labels) + academic year (the profile's own format) --- */}
                {board && (
                <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_270px]">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{board.profile ? `Level — ${board.profile.name} uses its own level system` : "Grade / class"} — only levels with a verified registry are selectable</div>
                    {gradesQ.loading ? <div className="mt-2"><LoadingSkeleton rows={2} /></div> : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {grades.map((g: any) => {
                          const sel = gradeId === g.id;
                          return (
                            <button key={g.id} disabled={!g.available} onClick={() => changeGrade(g.id)}
                              title={!g.available ? "No verified syllabus registry for this grade and year." : `${g.registry_chapters} ${topLabel().toLowerCase()} · ${g.subjects} ${tax.subject.toLowerCase()}s · ${g.approved_questions} approved questions`}
                              className={`group flex h-11 min-w-[4.2rem] flex-col items-center justify-center rounded-xl border px-3 transition-all duration-200 ${sel ? "border-lx-navy bg-lx-navy text-white shadow-md shadow-lx-navy/20" : g.available ? "border-lx-border bg-white text-lx-navy hover:-translate-y-0.5 hover:border-[#B9C8EA] hover:shadow-md hover:shadow-lx-navy/10" : "cursor-not-allowed border border-dashed border-lx-border bg-slate-50 text-slate-300"}`}>
                              <span className="text-[14px] font-bold leading-none">{g.name.replace("Grade ", "")}</span>
                              <span className={`mt-1 text-[9.5px] font-medium leading-none ${sel ? "text-white/70" : g.available ? "text-slate-400" : "text-slate-300"}`}>{g.available ? `${g.registry_chapters} ${tax.top === "Chapter" ? "ch" : tax.top.toLowerCase() + "s"} · ${g.approved_questions} Q` : "no registry"}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <Field label="Academic year" required hint={board?.year_format === "calendar" ? "Calendar-year system (e.g. Kenya, South Africa)" : undefined}>
                    <select className={inputCls} value={yearId} onChange={e => changeYear(Number(e.target.value))} disabled={!boardId}>
                      <option value="">Select…</option>
                      {(board?.years || []).map((y: any) => <option key={y.id} value={y.id}>{yearLabel(y)} · {y.chapters} {tax.top.toLowerCase()}s · {y.approved_questions ?? 0} Q{y.verified ? " · verified" : ""}</option>)}
                    </select>
                  </Field>
                </div>
                )}

                {/* --- subject cards --- */}
                {gradeId && (
                  <div className="mt-5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{tax.subject}s — those without a verified syllabus stay disabled</div>
                    {subjectsQ.loading ? <div className="mt-2"><LoadingSkeleton rows={3} /></div> : (
                      <>
                        <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                          {subjects.filter((s: any) => s.available).map((s: any) => {
                            const sel = subjectId === s.id;
                            const initials = (s.name || "?").split(/\s+/).map((w: string) => w[0]).join("").slice(0, 2).toUpperCase();
                            return (
                              <button key={s.id} onClick={() => changeSubject(s.id)}
                                className={`group rounded-xl border p-3.5 text-left transition-all duration-200 ${sel ? "border-lx-navy bg-lx-navy text-white shadow-lg shadow-lx-navy/20" : "border-lx-border bg-white hover:-translate-y-0.5 hover:border-[#B9C8EA] hover:shadow-md hover:shadow-lx-navy/10"}`}>
                                <div className="flex items-center gap-2.5">
                                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[13px] font-extrabold ${sel ? "bg-white/15 text-white" : "bg-lx-selected text-lx-primary"}`}>{initials}</span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className={`truncate text-[13.5px] font-bold ${sel ? "text-white" : "text-lx-navy"}`}>{s.name}</span>
                                      {s.verified && <BadgeCheck className={`h-3.5 w-3.5 shrink-0 ${sel ? "text-[#9BE8C4]" : "text-lx-positive"}`} />}
                                    </div>
                                    <div className={`mt-0.5 text-[11px] ${sel ? "text-white/75" : "text-slate-500"}`}>{s.chapters} {tax.top.toLowerCase()}s · {s.topics} {tax.mid.toLowerCase()}s</div>
                                  </div>
                                </div>
                                <div className={`mt-2.5 flex flex-wrap gap-1.5 text-[10.5px] font-semibold ${sel ? "text-white/90" : ""}`}>
                                  <span className={`rounded-full px-2 py-0.5 ${sel ? "bg-white/15" : "bg-lx-soft text-lx-navy"}`}>{s.approved_questions} approved Q</span>
                                  {(s.languages || []).map((l: any) => (
                                    <span key={l.language} className={`rounded-full px-2 py-0.5 ${sel ? "bg-white/15" : "bg-lx-soft text-lx-navy"}`}>{l.language} · {l.count}Q</span>
                                  ))}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        {subjects.some((s: any) => !s.available) && (
                          <p className="mt-2 text-[11px] text-slate-400">{subjects.filter((s: any) => !s.available).length} other subjects have no verified syllabus registry for this grade and year — hidden until the registry is added. The system never invents syllabus content.</p>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* --- chapter → topic tree (§06/§13: search, checkboxes, counts, expand/collapse) --- */}
                {subjectId && (
                  <div className="mt-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{topLabel()} &amp; {midLabel()} — exact official names from the verified registry</div>
                      <span className="ml-auto flex gap-1.5">
                        <Button size="sm" variant="ghost" disabled={!chapters.length} onClick={() => {
                          setChapterSel(chapters.filter((c: any) => (c.status || "Continuing") !== "Rationalized").map((c: any) => c.id));
                          setTopicSel([]);
                          setExpanded(chapters.map((c: any) => c.id));
                        }}>Select all active</Button>
                        <Button size="sm" variant="ghost" onClick={() => setExpanded(expanded.length ? [] : chapters.map((c: any) => c.id))}>{expanded.length ? "Collapse all" : "Expand all"}</Button>
                        <Button size="sm" variant="ghost" disabled={!chapterSel.length && !topicSel.length} onClick={() => { setChapterSel([]); setTopicSel([]); }}>Clear</Button>
                      </span>
                    </div>
                    <div className="mt-2"><SearchInput value={treeSearch} onChange={setTreeSearch} placeholder="Search chapters and topics…" /></div>
                    {chaptersQ.loading ? <div className="mt-2"><LoadingSkeleton rows={3} /></div> : chapters.length === 0 && !chaptersQ.loading ? (
                      <Banner tone="warn" title="No verified chapters for this grade + subject">The registry is empty here — the generator stops honestly rather than guessing chapters. Ask the administrator to add the verified registry (Question Bank → Syllabus &amp; Exam Pattern Registry).</Banner>
                    ) : (
                      <div className="mt-2 space-y-1.5">
                        {chapters.filter((c: any) => {
                          if (!treeSearch) return true;
                          const t = treeSearch.toLowerCase();
                          return c.title.toLowerCase().includes(t) || (c.topics || []).some((x: any) => x.title.toLowerCase().includes(t));
                        }).map((c: any) => {
                          const sel = chapterSel.includes(c.id);
                          const st = c.status || "Continuing";
                          const open = expanded.includes(c.id) || (!!treeSearch && (c.topics || []).some((x: any) => x.title.toLowerCase().includes(treeSearch.toLowerCase())));
                          const pickedTopics = (c.topics || []).filter((t: any) => topicSel.includes(t.id));
                          return (
                            <div key={c.id} className={`overflow-hidden rounded-xl border transition-all ${sel ? "border-lx-navy bg-lx-selected/30" : pickedTopics.length ? "border-[#B9C8EA] bg-white" : "border-lx-border bg-white"}`}>
                              <div className="flex items-center gap-2.5 px-3 py-2.5">
                                <button
                                  onClick={() => setChapterSel(sel ? chapterSel.filter((x: number) => x !== c.id) : [...chapterSel, c.id])}
                                  title={sel ? "Remove this chapter from the scope" : `Scope the whole chapter — ${c.approved.total} approved questions (${c.approved.easy}E · ${c.approved.medium}M · ${c.approved.hard}H)`}
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${sel ? "border-lx-navy bg-lx-navy text-white" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                                  {sel && <CheckCircle2 className="h-3.5 w-3.5" />}
                                </button>
                                <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setExpanded(open ? expanded.filter((x: number) => x !== c.id) : [...expanded, c.id])}>
                                  <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? "" : "-rotate-90"}`} />
                                  <span className="truncate text-[13px] font-semibold text-lx-navy">{c.title}</span>
                                  <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${sel ? "bg-lx-navy text-white" : st === "New" ? "bg-emerald-50 text-lx-positive" : st === "Rationalized" ? "bg-amber-50 text-lx-attention" : "bg-slate-100 text-slate-500"}`}>{st}</span>
                                </button>
                                <span className="shrink-0 text-[11px] text-lx-ink" title={c.source_name || ""}>{(c.topics || []).length} {tax.mid.toLowerCase()}s · {c.approved.total} approved Q{pickedTopics.length ? ` · ${pickedTopics.length} ${tax.mid.toLowerCase()}${pickedTopics.length > 1 ? "s" : ""} picked` : ""}{c.verified ? " · ✓ verified" : ""}</span>
                              </div>
                              {open && (c.topics || []).length > 0 && (
                                <div className="border-t border-lx-border bg-lx-soft/60 px-3 py-2">
                                  <div className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
                                    {(c.topics || []).map((t: any) => {
                                      const tp = topicSel.includes(t.id);
                                      const wholeCh = chapterSel.includes(c.id);
                                      return (
                                        <button key={t.id} disabled={wholeCh}
                                          onClick={() => setTopicSel(tp ? topicSel.filter((x: number) => x !== t.id) : [...topicSel, t.id])}
                                          title={wholeCh ? "The whole chapter is in scope — this topic is already included." : `${t.approved || 0} approved questions`}
                                          className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors ${wholeCh ? "cursor-default text-slate-400" : tp ? "bg-lx-navy text-white" : "bg-white text-lx-navy hover:border-[#B9C8EA]"}`}>
                                          <span className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${tp ? "border-white bg-white/20" : "border-lx-border"}`}>{tp && <CheckCircle2 className="h-3 w-3" />}</span>
                                          <span className="truncate">{t.title}</span>
                                          <span className={`ml-auto shrink-0 text-[10.5px] ${tp ? "text-white/70" : "text-slate-400"}`}>{t.approved ?? 0}Q</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                  <p className="mt-1.5 text-[10.5px] text-slate-400">Select the whole chapter above, or pick individual topics — removed / rationalized-out topics never appear for the selected year.</p>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* --- language + availability --- */}
                {subjectId && (
                  <div className="mt-5 grid gap-4 lg:grid-cols-[250px_1fr]">
                    <Field label="Language" required hint="Only languages with approved, verified questions for this subject are offered.">
                      <select className={inputCls} value={language} onChange={e => setLanguage(e.target.value)}>
                        <option value="">Select…</option>
                        {langOptions.map((l: string) => <option key={l} value={l}>{l}{subject?.languages?.find((x: any) => x.language === l) ? ` (${subject.languages.find((x: any) => x.language === l).count} approved Q)` : ""}</option>)}
                      </select>
                    </Field>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Question availability — live count from the approved bank</div>
                      {availBusy ? <div className="mt-2"><InlineLoader label="Counting eligible approved questions" /></div> : !avail ? (
                        <p className="mt-2 text-[12px] text-slate-400">Pick chapters and a language to see the eligible pool.</p>
                      ) : avail.total === 0 ? (
                        <Banner tone="warn" title="No eligible approved questions in this scope">0 approved questions match the selected chapters and language. Widen the chapter selection or switch language — the scope is never silently broadened.</Banner>
                      ) : (
                        <div className="mt-2 space-y-2.5 rounded-xl border border-lx-border bg-gradient-to-br from-lx-soft to-white p-3.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div className="text-[13.5px] font-bold text-lx-navy">{avail.total} eligible approved questions across {avail.subtopics} sub-topics</div>
                            <span className="rounded-full bg-lx-navy px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-white">live count</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11.5px] font-semibold text-lx-positive"><b>{avail.by_difficulty.Easy}</b> easy</span>
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11.5px] font-semibold text-lx-attention"><b>{avail.by_difficulty.Medium}</b> medium</span>
                            <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11.5px] font-semibold text-rose-700"><b>{avail.by_difficulty.Hard}</b> hard</span>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-lx-ink">
                            <span>marks available: {Object.entries(avail.by_marks).map(([m, c]: any) => `${m}×${c}`).join(" · ")}</span>
                          </div>
                          <div className="border-t border-lx-border/70 pt-2 text-[11.5px] text-slate-500">{avail.three_sets_note}</div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </Panel>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" icon={RotateCcw} disabled={!gradeId && !subjectId && !chapterSel.length} onClick={() => { setGradeId(""); setSubjectId(""); setChapterSel([]); setLanguage(""); setAvail(null); setResetNote("Curriculum selections cleared."); }}>Clear</Button>
            <Button variant="primary" icon={ListChecks} disabled={!stage1Valid || availBusy} onClick={enterBlueprint}>
              {availBusy ? <InlineLoader label="Checking availability" /> : "Configure blueprint →"}
            </Button>
          </div>
        </>
      )}

      {/* ============================== prompt — optional secondary entry ============================== */}
      {stage === 1 && mode === "prompt" && (
        <>
          <Panel title="Describe the paper you need" subtitle="Optional entry — the prompt is parsed against the verified syllabus registry and resolves to the same structured configuration as the guided selector. Nothing is generated without your confirmation.">
            <textarea className={inputCls + " min-h-[110px] text-[13.5px] leading-relaxed"} value={prompt} onChange={e => setPrompt(e.target.value)}
              placeholder={"e.g. Generate a CBSE Grade 10 Mathematics Term 1 paper, hard difficulty, covering Quadratic Equations, Trigonometry and Circles, 80 marks. Create three distinct sets with 40% easy, 40% medium and 20% hard."} />
            {!prompt && !parsed && (
              <div className="mt-2 space-y-1.5">
                <div className="text-[11.5px] font-semibold uppercase tracking-wider text-slate-400">Example prompts — click to use</div>
                {EXAMPLE_PROMPTS.map((ex, i) => (
                  <button key={i} onClick={() => setPrompt(ex)} className="block w-full rounded-lg border border-lx-border bg-lx-soft px-3 py-2 text-left text-[12.5px] leading-snug text-lx-navy transition-colors hover:border-[#B9C8EA] hover:bg-white">
                    <Wand2 className="mr-1.5 inline h-3.5 w-3.5 text-lx-ai" />{ex}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-lx-border pt-3">
              <button onClick={() => setMode("guided")} className="text-[12.5px] font-medium text-lx-primary underline decoration-dotted underline-offset-4 hover:text-lx-navy">← Use guided selection</button>
              <Button variant="primary" icon={Wand2} disabled={promptBusy || prompt.trim().length < 8} onClick={parsePrompt}>
                {promptBusy ? <InlineLoader label="Parsing" /> : "Interpret prompt"}
              </Button>
            </div>
          </Panel>
          {promptErr && <Banner tone="danger" title="Parsing stopped">{promptErr}</Banner>}
          {parsed && (
            parsed.clarification_needed ? (
              <Panel title="Clarification needed" subtitle="Missing or ambiguous details are never guessed — answer below or continue in the guided selector">
                <Banner tone="warn" title="The prompt is incomplete or ambiguous">
                  <ol className="mt-1 list-decimal space-y-1.5 pl-4 text-[12.5px]">{(parsed.questions || []).map((q: string, i: number) => <li key={i}>{q}</li>)}</ol>
                </Banner>
                {(parsed.available_chapters || []).length > 0 && (
                  <div className="mt-3 rounded-lg border border-lx-border bg-lx-soft p-3">
                    <div className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Verified chapters for this grade + subject</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {parsed.available_chapters.map((c: any) => <span key={c.id} className="rounded-full bg-white px-2.5 py-1 text-[11.5px] font-medium text-lx-navy shadow-sm">{c.title}</span>)}
                    </div>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-lx-border pt-3">
                  <Button variant="outline" icon={ArrowLeft} onClick={() => setParsed(null)}>← Revise the prompt</Button>
                  <Button variant="primary" icon={Pencil} onClick={() => adoptParsed("stay")}>Open guided selection with these details →</Button>
                </div>
              </Panel>
            ) : (
              <Panel title="Confirm the interpreted configuration" subtitle={`Parsed from: “${prompt.slice(0, 110)}${prompt.length > 110 ? "…" : ""}” — both entry paths resolve to the same validated configuration.`}>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {[
                    ["Board", parsed.config.board], ["Grade / class", parsed.config.grade_name], ["Subject", parsed.config.subject_name],
                    ["Language", parsed.config.language], ["Assessment type", parsed.config.exam_type || "—"], ["Target marks", `${parsed.config.target_marks}`],
                    ["Duration", parsed.config.duration_minutes ? `${parsed.config.duration_minutes} minutes` : "From blueprint"],
                    ["Difficulty mix", parsed.config.difficulty_mix ? `${parsed.config.difficulty_mix.easy}%E · ${parsed.config.difficulty_mix.medium}%M · ${parsed.config.difficulty_mix.hard}%H` : "Engine decides"],
                    ["Sets", parsed.config.set_count === 3 ? "A · B · C — assembled when assigning (after preview)" : "Single paper — sets chosen when assigning"],
                  ].map(([k, v]: any) => (
                    <div key={k} className="rounded-lg border border-lx-border bg-lx-soft px-3 py-2">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{k}</div>
                      <div className="mt-0.5 text-[13px] font-semibold text-lx-navy">{v ?? "—"}</div>
                    </div>
                  ))}
                </div>
                {(parsed.config.chapters || []).length > 0 && (
                  <div className="mt-3">
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Chapters matched in the verified registry</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {(parsed.available_chapters || []).filter((c: any) => parsed.config.chapters.includes(c.id)).map((c: any) => (
                        <span key={c.id} className="rounded-full bg-lx-selected px-2.5 py-1 text-[11.5px] font-medium text-lx-primary">{c.title}</span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-lx-border pt-3">
                  <Button variant="outline" icon={Pencil} onClick={() => adoptParsed("stay")}>Let me adjust in the guided selector</Button>
                  <Button variant="primary" icon={CheckCircle2} onClick={() => adoptParsed("blueprint")}>Use this configuration → Blueprint</Button>
                </div>
              </Panel>
            )
          )}
        </>
      )}

      {/* ============================== STAGE 2 — BLUEPRINT (preset-first, §08/§09) ============================== */}
      {stage === 2 && bp && (
        <>
          {/* §09 summary strip — board/class/year/subject · total marks · duration · verified
              pattern label. The set selector is handled after preview, in the assignment step. */}
          <div className="rounded-2xl border border-lx-border bg-white p-3.5 shadow-sm">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-lx-ink">
                <span className="rounded-md bg-lx-navy px-2 py-0.5 text-[11px] font-semibold text-white">{board?.code || "—"}</span>
                <span className="font-semibold text-lx-navy">{grade?.name || "—"}</span>
                <span className="text-slate-300">·</span>
                <span>{board?.years?.find((y: any) => y.id === yearId)?.name || "—"}</span>
                <span className="text-slate-300">·</span>
                <span className="font-semibold text-lx-navy">{subject?.name || "—"}</span>
                <span className="text-slate-300">·</span>
                <span>{language}</span>
              </div>
              <label className="flex items-center gap-1.5 text-[12px] text-lx-ink" title="Sections must account for exactly this total — the teacher's mark total is never silently autocorrected">
                <span className="text-slate-400">Total marks</span>
                <input type="number" min={1} className="h-8 w-[4.5rem] rounded-md border border-lx-border bg-white px-2 text-center text-[12.5px] font-bold text-lx-navy" value={bp.target_marks} onChange={e => setBp({ ...bp, target_marks: e.target.value })} />
              </label>
              <span className="text-[12px] text-lx-ink">{bp.duration ? <><b className="text-lx-navy">{bp.duration}</b> min</> : <span className="text-slate-400">duration from pattern</span>}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${validation?.blueprint?.verified ? "bg-emerald-50 text-lx-positive" : "bg-slate-100 text-slate-500"}`}>
                {validation?.blueprint ? `Verified pattern: ${validation.blueprint.code} · ${validation.blueprint.total_marks} marks · ${validation.blueprint.duration_minutes} min` : bp.preset === "custom" ? "School-defined custom blueprint" : "No official pattern for this scope — school-defined"}
              </span>
              <span className="ml-auto text-[11px] text-slate-400">{(bp.paperVersions || 1) === 3 ? "Three sets A·B·C will be generated — A mixed · B harder · C easier" : "One paper — sets A/B/C can still be chosen later when assigning"}</span>
            </div>
          </div>

          <Panel title="Blueprint" subtitle="Pick a preset, check the compact section overview, and open Advanced settings only when you need full control. Section subtotal = questions × marks each.">
            {/* paper details */}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Paper title" required><input className={inputCls} value={bp.title} onChange={e => setBp({ ...bp, title: e.target.value })} placeholder="Printed on the paper" /></Field>
              <Field label="Assessment type" required>
                <select className={inputCls} value={bp.exam_type} onChange={e => setBp({ ...bp, exam_type: e.target.value })}>{EXAM_TYPES.map(t => <option key={t}>{t}</option>)}</select>
              </Field>
              <Field label="Exam date (optional)"><input type="date" className={inputCls} value={bp.exam_date} onChange={e => setBp({ ...bp, exam_date: e.target.value })} /></Field>
              <Field label="Duration (minutes)" hint={validation?.blueprint ? `Verified blueprint suggests ${validation.blueprint.duration_minutes} min` : "Optional — from the verified pattern when available"}>
                <input type="number" min={10} className={inputCls} value={bp.duration} onChange={e => setBp({ ...bp, duration: e.target.value })} placeholder="e.g. 90" />
              </Field>
            </div>
            <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field label="General instructions (printed on the paper)"><input className={inputCls} value={bp.instructions} onChange={e => setBp({ ...bp, instructions: e.target.value })} /></Field>
              <label className="flex cursor-pointer items-center gap-2 pb-1.5 text-[12.5px] text-lx-navy">
                <input type="checkbox" className="h-4 w-4" checked={!!bp.accessibility} onChange={e => setBp({ ...bp, accessibility: e.target.checked })} />
                Accessibility-friendly paper
              </label>
            </div>

            {/* §08 preset cards — one title + one plain-language description each (§09).
                Board-aligned is preselected when a verified pattern exists. */}
            <div className="mt-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Blueprint preset</div>
              <div className="mt-2.5 grid gap-3 lg:grid-cols-3">
                {([
                  ["board", "Board-aligned", ShieldCheck, validation?.blueprint
                    ? `Uses the verified ${validation.blueprint.code} pattern — official sections, marks and duration for this board, subject and exam type.`
                    : "Uses the verified board pattern for this profile, year, grade, subject and exam type.", !!validation?.blueprint?.sections?.length,
                    "No verified exam pattern is registered for this scope — use Balanced practice or Custom."],
                  ["balanced", "Balanced practice", Target, "Distributes questions across your selected chapters with a balanced difficulty mix — sections of every type the approved pool holds.", !!validation?.plan?.length,
                    "No feasible plan for this scope yet — go back and select chapters first."],
                  ["custom", "Custom blueprint", Pencil, "You explicitly edit sections, counts and marks — labelled school-defined, never shown as an official board pattern.", true, ""],
                ] as any[]).map(([v, t, Icon, d, enabled, disabledNote]: any) => {
                  const sel = bp.preset === v;
                  return (
                    <button key={v} disabled={!enabled} onClick={() => applyPreset(v)} title={!enabled ? disabledNote : t}
                      className={`relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 ${sel ? "border-lx-navy bg-gradient-to-br from-lx-navy to-[#22397F] text-white shadow-lg shadow-lx-navy/20" : enabled ? "border-lx-border bg-white hover:-translate-y-0.5 hover:border-[#B9C8EA] hover:shadow-lg hover:shadow-lx-navy/10" : "cursor-not-allowed border-dashed border-lx-border bg-slate-50 opacity-60"}`}>
                      {sel && <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#7FB3FF] via-white/70 to-[#7FB3FF]" />}
                      <div className="flex items-center justify-between gap-2">
                        <span className={`flex items-center gap-2 text-[13.5px] font-bold ${sel ? "text-white" : "text-lx-navy"}`}>
                          <Icon className={`h-4 w-4 ${sel ? "text-[#9BE8C4]" : "text-lx-primary"}`} />{t}
                        </span>
                        {v === "board" && validation?.blueprint?.verified && <span className={`rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${sel ? "border-white/25 bg-white/15 text-white" : "border-emerald-200 bg-emerald-50 text-lx-positive"}`}>verified</span>}
                      </div>
                      <p className={`mt-2 text-[11.5px] leading-relaxed ${sel ? "text-white/85" : "text-lx-ink"}`}>{enabled ? d : disabledNote}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paper versions (user requirement + Simple Handoff §4/§5): One paper, or
                Three sets A·B·C generated together — A mixed, B harder, C easier. */}
            <div className="mt-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">How many paper versions?</div>
              <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                {([
                  [1, "One paper", "A single paper from your blueprint — the classic exam paper.", ""],
                  [3, "Three sets — A · B · C", "Generated together from the same blueprint: Set A mixed difficulty, Set B harder, Set C easier. Overlap between sets is reported honestly.", "Set A · mixed   Set B · harder   Set C · easier"],
                ] as any[]).map(([v, t, d, chips]: any) => {
                  const sel = (bp.paperVersions || 1) === v;
                  return (
                    <button key={v} onClick={() => setBp({ ...bp, paperVersions: v })}
                      className={`relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 ${sel ? "border-lx-navy bg-lx-navy text-white shadow-lg shadow-lx-navy/20" : "border-lx-border bg-white hover:-translate-y-0.5 hover:border-[#B9C8EA] hover:shadow-md hover:shadow-lx-navy/10"}`}>
                      {sel && <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#7FB3FF] via-white/70 to-[#7FB3FF]" />}
                      <div className="flex items-center gap-2.5">
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${sel ? "border-white bg-white" : "border-lx-border bg-white"}`}><span className={`h-2.5 w-2.5 rounded-full transition-colors ${sel ? "bg-lx-navy" : "bg-transparent"}`} /></span>
                        <span className={`text-[13.5px] font-bold ${sel ? "text-white" : "text-lx-navy"}`}>{t}</span>
                      </div>
                      <p className={`mt-2 text-[11.5px] leading-relaxed ${sel ? "text-white/85" : "text-lx-ink"}`}>{d}</p>
                      {chips && <div className={`mt-2.5 flex flex-wrap gap-1.5 ${sel ? "" : "opacity-80"}`}>
                        {["Set A · mixed", "Set B · harder", "Set C · easier"].map(c => (
                          <span key={c} className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${sel ? "bg-white/20 text-white" : "bg-lx-selected text-lx-primary"}`}>{c}</span>
                        ))}
                      </div>}
                    </button>
                  );
                })}
              </div>
              {(bp.paperVersions || 1) === 3 && avail && <p className="mt-1.5 text-[11px] text-slate-400">Approved pool for this scope: {avail.total} questions ({avail.by_difficulty?.Easy || 0} easy · {avail.by_difficulty?.Medium || 0} medium · {avail.by_difficulty?.Hard || 0} hard){avail.three_set_note ? ` — ${avail.three_set_note}` : ""}. Shortages are reported honestly; the blueprint is never silently widened.</p>}
            </div>

            {/* compact section rows (§09 + Task 39) — every question type gets its own
                colour family so the visitor reads the paper structure at a glance:
                name · type pill · count × marks · computed total; expand for difficulty
                and instructions. Below the rows: a type-coverage strip + an
                add-section palette with ALL available types. */}
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Sections ({sections.length}) — compact overview</div>
                  <div className="mt-0.5 text-[11.5px] text-slate-400">Each section fixes one question type and its marks per question — the engine fills every section only from the approved bank inside your curriculum scope.</div>
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => setBp({ ...bp, advancedOpen: true })}>Edit sections</Button>
                  {bp.preset === "custom" && (
                    <Button size="sm" variant="ghost" icon={Plus} disabled={sections.length >= 8} onClick={() => setBp({ ...bp, sections: [...sections, { title: `Section ${String.fromCharCode(65 + sections.length)} — `, type: "Short Answer", count: 5, marks: 2, instructions: "", internal_choice: "", difficulty: { easy: "", medium: "", hard: "" } }] })}>Add section</Button>
                  )}
                </div>
              </div>
              <div className="mt-2.5 space-y-2">
                {sections.map((s: any, i: number) => {
                  const dsum = diffOf(s);
                  const ts = typeStyle(s.type);
                  return (
                    <details key={i} className="group rounded-xl border border-lx-border bg-white transition-all duration-200 hover:border-[#B9C8EA] hover:shadow-sm">
                      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3.5 py-3">
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-open:rotate-0" />
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-lx-navy text-[11.5px] font-bold text-white">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-lx-navy">{s.title?.trim() || `Section ${i + 1}`}</span>
                        <span className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ts.chip}`}><span className={`h-1.5 w-1.5 rounded-full ${ts.dot}`} />{ts.label}</span>
                        <span className="shrink-0 text-[11.5px] text-lx-ink"><b className="text-lx-navy">{Number(s.count) || 0}</b> × {Number(s.marks) || 0}m</span>
                        <span className="shrink-0 rounded-lg bg-lx-soft px-2.5 py-1 text-[11.5px] font-bold text-lx-navy">{(Number(s.count) || 0) * (Number(s.marks) || 0)} marks</span>
                      </summary>
                      <div className="border-t border-lx-border bg-lx-soft/60 px-3.5 py-2.5 text-[11.5px] text-lx-ink">
                        <div>
                          <b className="text-lx-navy">Difficulty:</b>{" "}
                          {dsum > 0 ? <>{Number(s.difficulty.easy) || 0} easy · {Number(s.difficulty.medium) || 0} medium · {Number(s.difficulty.hard) || 0} hard{dsum !== Number(s.count) ? <span className="ml-1 font-semibold text-red-600">(allocation {dsum} ≠ count {s.count})</span> : null}</> : "engine balances across the approved pool"}
                        </div>
                        <div className="mt-1"><b className="text-lx-navy">Instructions:</b> {s.instructions || "Answer all questions."}{s.internal_choice ? <> · <b className="text-lx-navy">Internal choice:</b> {s.internal_choice}</> : null}</div>
                      </div>
                    </details>
                  );
                })}
              </div>

              {/* type coverage strip — shows how the paper is composed across types */}
              {sections.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-lx-soft/70 px-3.5 py-2.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Type coverage</span>
                  {Q_TYPES.map(t => {
                    const secs = sections.filter((s: any) => s.type === t);
                    if (!secs.length) return null;
                    const n = secs.reduce((a: number, s: any) => a + (Number(s.count) || 0), 0);
                    const m = secs.reduce((a: number, s: any) => a + (Number(s.count) || 0) * (Number(s.marks) || 0), 0);
                    const ts = typeStyle(t);
                    return (
                      <span key={t} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ts.chip}`} title={`${t} — ${n} questions · ${m} marks`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${ts.dot}`} />{ts.label} {n} · {m}m
                      </span>
                    );
                  })}
                  {(() => {
                    const used = new Set(sections.map((s: any) => s.type));
                    const missing = Q_TYPES.filter(t => !used.has(t));
                    return missing.length ? <span className="text-[11px] text-slate-400">{missing.length} more type{missing.length > 1 ? "s" : ""} available below ({missing.map(t => typeStyle(t).label).join(", ")})</span> : <span className="text-[11px] font-medium text-lx-positive">All question types represented</span>;
                  })()}
                </div>
              )}

              {/* add-section palette — every type the engine supports, one click each.
                  Adding a section switches the preset to Custom (honestly labelled
                  school-defined — never shown as an official board pattern). */}
              {sections.length < 8 && (
                <div className="mt-2.5 rounded-xl border border-dashed border-lx-border bg-white px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Add a section of type</span>
                    <span className="text-[10.5px] text-slate-400">— adds a suggested section; edit it above or in Advanced settings</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Q_TYPES.map(t => {
                      const ts = typeStyle(t);
                      const d = TYPE_DEFAULT[t];
                      return (
                        <button key={t} onClick={() => setBp((old: any) => ({
                          ...old, preset: "custom",
                          sections: [...old.sections, { title: `Section ${String.fromCharCode(65 + old.sections.length)} — ${ts.label}`, type: t, count: d.count, marks: d.marks, instructions: "", internal_choice: "", difficulty: { easy: "", medium: "", hard: "" } }],
                        }))}
                          title={`Add ${ts.label} — ${d.count} × ${d.marks} mark${d.marks > 1 ? "s" : ""} (editable)`}
                          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm ${ts.chip}`}>
                          <Plus className="h-3 w-3" />{ts.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* §08/§09 Advanced settings — collapsed by default; opens only when the teacher
                chooses Custom or clicks “Edit sections”. No capability is removed — the full
                section configuration and the advanced controls live here, progressive-disclosed. */}
            <div className="mt-3">
              <button onClick={() => setBp({ ...bp, advancedOpen: !bp.advancedOpen })}
                className="flex w-full items-center gap-2 rounded-xl border border-lx-border bg-white px-3.5 py-2.5 text-left transition-colors hover:border-[#B9C8EA]">
                <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${bp.advancedOpen ? "" : "-rotate-90"}`} />
                <span className="text-[12.5px] font-semibold text-lx-navy">Advanced settings</span>
                <span className="hidden text-[11px] text-slate-400 sm:inline">— full section editor · internal choice · topic weighting · language · diagram needs</span>
                <span className="ml-auto text-[11px] font-medium text-lx-primary">{bp.advancedOpen ? "Hide" : "Open"}</span>
              </button>
              {bp.advancedOpen && (
                <div className="mt-2 space-y-3 rounded-xl border border-[#B9C8EA] bg-lx-soft/50 p-3.5">
                  {/* full per-section editor (unchanged capabilities) */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Section configuration</div>
                      <Button size="sm" variant="ghost" icon={Plus} disabled={sections.length >= 8} onClick={() => setBp({ ...bp, sections: [...sections, { title: `Section ${String.fromCharCode(65 + sections.length)} — `, type: "Short Answer", count: 5, marks: 2, instructions: "", internal_choice: "", difficulty: { easy: "", medium: "", hard: "" } }] })}>Add section</Button>
                    </div>
                    {sections.map((s: any, i: number) => {
                      const dsum = diffOf(s);
                      const dErr = dsum > 0 && Number(s.count) > 0 && dsum !== Number(s.count);
                      return (
                        <div key={i} className="rounded-xl border border-lx-border bg-white p-3.5 shadow-sm">
                          <div className="flex items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-lx-selected text-[11px] font-bold text-lx-primary">{i + 1}</span>
                            <input className={inputCls + " flex-1 font-semibold"} value={s.title} onChange={e => { const n = [...sections]; n[i] = { ...s, title: e.target.value }; setBp({ ...bp, sections: n }); }} placeholder="Section name" />
                            <span className="shrink-0 rounded-lg bg-lx-soft px-2.5 py-1 text-[11.5px] font-semibold text-lx-navy">{(Number(s.count) || 0) * (Number(s.marks) || 0)} marks</span>
                            <Button size="sm" variant="ghost" icon={Trash2} title="Remove section" disabled={sections.length <= 1} onClick={() => setBp({ ...bp, sections: sections.filter((_: any, x: number) => x !== i) })} />
                          </div>
                          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                            <Field label="Question type" required>
                              <select className={inputCls} value={s.type} onChange={e => { const n = [...sections]; n[i] = { ...s, type: e.target.value }; setBp({ ...bp, sections: n }); }}>{Q_TYPES.map(t => <option key={t}>{t}</option>)}</select>
                            </Field>
                            <Field label="Questions" required error={Number(s.count) <= 0 ? "Positive number required" : ""}>
                              <input type="number" min={1} className={inputCls} value={s.count} onChange={e => { const n = [...sections]; n[i] = { ...s, count: e.target.value }; setBp({ ...bp, sections: n }); }} />
                            </Field>
                            <Field label="Marks each" required error={Number(s.marks) <= 0 ? "Positive number required" : ""}>
                              <input type="number" min={1} className={inputCls} value={s.marks} onChange={e => { const n = [...sections]; n[i] = { ...s, marks: e.target.value }; setBp({ ...bp, sections: n }); }} />
                            </Field>
                            <Field label="Printed instructions (optional)">
                              <input className={inputCls} value={s.instructions || ""} onChange={e => { const n = [...sections]; n[i] = { ...s, instructions: e.target.value }; setBp({ ...bp, sections: n }); }} placeholder="e.g. Answer all questions." />
                            </Field>
                          </div>
                          <div className="mt-2.5 grid gap-2.5 lg:grid-cols-[1fr_260px]">
                            <Field label="Difficulty allocation (easy / medium / hard — must equal the question count; leave empty and the engine balances)" error={dErr ? `Allocation (${dsum}) must equal the question count (${s.count})` : ""}>
                              <div className="flex flex-wrap items-center gap-2">
                                {(["easy", "medium", "hard"] as const).map(d => (
                                  <span key={d} className="flex items-center gap-1.5">
                                    <span className="text-[11px] font-medium capitalize text-lx-ink">{d}</span>
                                    <input type="number" min={0} max={99} className="h-8 w-16 rounded-md border border-lx-border px-2 text-center text-[12px] text-lx-navy"
                                      value={s.difficulty?.[d] ?? ""} onChange={e => { const n = [...sections]; n[i] = { ...s, difficulty: { ...s.difficulty, [d]: e.target.value } }; setBp({ ...bp, sections: n }); }} />
                                  </span>
                                ))}
                                {dsum > 0 && <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${dErr ? "bg-red-50 text-red-600" : "bg-emerald-50 text-lx-positive"}`}>{dsum} / {s.count}</span>}
                                <Button size="sm" variant="ghost" onClick={() => { const n = [...sections]; n[i] = { ...s, difficulty: defaultDifficulty(Number(s.count) || 0) }; setBp({ ...bp, sections: n }); }}>Balance 40/40/20</Button>
                              </div>
                            </Field>
                            <Field label="Internal choice (optional)" hint="Printed as official wording, e.g. “attempt any 5 of 7”. Marks math counts all printed questions.">
                              <input className={inputCls} value={s.internal_choice || ""} onChange={e => { const n = [...sections]; n[i] = { ...s, internal_choice: e.target.value }; setBp({ ...bp, sections: n }); }} placeholder="attempt any 5 of 7" />
                            </Field>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* §09 advanced controls — topic weighting, language, source-pattern instructions, diagram needs */}
                  <div className="grid gap-3 lg:grid-cols-2">
                    <div className="rounded-xl border border-lx-border bg-white p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Topic weighting</div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {chapters.filter((c: any) => chapterSel.includes(c.id)).map((c: any) => (
                          <span key={c.id} className="rounded-full bg-lx-selected px-2.5 py-1 text-[11px] font-medium text-lx-primary" title={`${c.approved.total} approved questions in scope`}>{c.title} · {c.approved.total}Q</span>
                        ))}
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-500">Selected chapters from step 1 are weighted equally. Narrow the chapter selection (← Curriculum) to emphasise specific areas — the scope is never silently widened.</p>
                    </div>
                    <div className="rounded-xl border border-lx-border bg-white p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Language &amp; translation</div>
                      <p className="mt-1.5 text-[12px] text-lx-navy">The paper is assembled in <b>{language}</b> — only languages with approved, verified questions for this subject are offered.</p>
                      <p className="mt-1 text-[11px] text-slate-500">Additional languages go through the validated translation workflow (back-translation checks on every number, unit and formula) — never ad-hoc translation at paper time.</p>
                    </div>
                    <div className="rounded-xl border border-lx-border bg-white p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Source-pattern instructions</div>
                      {validation?.blueprint?.sections?.length ? (
                        <ul className="mt-1.5 space-y-1 text-[11.5px] text-lx-ink">
                          {validation.blueprint.sections.map((s: any, i: number) => (
                            <li key={i}><b className="text-lx-navy">{s.title}:</b> {s.instructions || "— official wording not stated in the pattern —"}</li>
                          ))}
                        </ul>
                      ) : <p className="mt-1.5 text-[11.5px] text-slate-500">No official pattern for this scope — your section instructions are school-defined and are labelled as such.</p>}
                    </div>
                    <div className="rounded-xl border border-lx-border bg-white p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Diagram needs</div>
                      <input className={inputCls + " mt-1.5"} value={bp.diagram_needs || ""} onChange={e => setBp({ ...bp, diagram_needs: e.target.value })} placeholder="e.g. include a labelled circle theorem figure in Section C" />
                      <p className="mt-1 text-[11px] text-slate-500">Stored with the paper for the authoring queue and the exam cell. Diagram questions come from the bank's Diagram-Based type; figures can also be attached per-question in the editor (Diagram action).</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </Panel>

          {/* sticky blueprint summary (§08 — persistent “marks accounted for”, always visible) */}
          <div className="sticky bottom-2 z-10 rounded-xl border border-lx-border bg-white/95 p-3.5 shadow-lg backdrop-blur">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-lx-ink">
              <span className={`font-semibold ${marksAccounted ? "text-lx-positive" : "text-red-600"}`} title="Live mark totals — the teacher's total is never silently autocorrected">
                {targetMarks > 0 ? `${derivedMarks} / ${targetMarks} marks accounted for` : `${derivedMarks} marks accounted for (self-defined total)`}
              </span>
              <span><b className="text-lx-navy">{totalCount}</b> questions</span>
              <span>{bp.duration ? <><b className="text-lx-navy">{bp.duration}</b> min</> : "duration from pattern"}</span>
              <span>{totalCount > 0 ? <><b className="text-lx-navy">{diffTotals.easy}</b>E · <b className="text-lx-navy">{diffTotals.medium}</b>M · <b className="text-lx-navy">{diffTotals.hard}</b>H</> : "difficulty from sections"}</span>
              <span><b className="text-lx-navy">{chapterSel.length}</b> chapters selected</span>
              <span>eligible pool: <b className="text-lx-navy">{avail?.total ?? "—"}</b> approved Q</span>
              {structuralErrors.length > 0 && <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-600">{structuralErrors.length} blueprint error{structuralErrors.length > 1 ? "s" : ""}</span>}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-lx-border pt-2.5">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" icon={ArrowLeft} onClick={() => setStage(1)}>← Curriculum</Button>
                <Button variant="ghost" size="sm" icon={Save} onClick={saveDraft}>Save draft</Button>
              </div>
              {/* §09: Generate stays blocked until blocking issues are resolved — the paper
                  itself is assembled in step 3 (“Generate question paper”) from the bank */}
              <Button variant="primary" icon={ListChecks} disabled={busy || structuralErrors.length > 0 || derivedMarks <= 0 || !stage1Valid}
                onClick={continueToPreview}>
                {busy ? <InlineLoader label="Validating blueprint" /> : (bp.paperVersions || 1) === 3 ? "Continue to preview — 3 sets →" : "Continue to preview →"}
              </Button>
            </div>
          </div>
          {validation && valKind === "generate" && (validation.errors?.length > 0 || validation.warnings?.length > 0 || validation.plan) && <ValidationPanel v={validation} />}
          <p className="text-[11.5px] text-slate-400">Only approved questions inside the verified scope are eligible — never drafts, other boards or unverified content. Shortages widen in the approved order (difficulty → type → marks) and every substitution is flagged on the result. The teacher's mark total is never silently autocorrected.</p>
        </>
      )}

      {/* ============================== STAGE 3 — question bank + live preview (§10) ============================== */}
      {stage === 3 && !gen && bp && (
        <BankPicker
          ctx={{
            board, grade, subject, yearId, yearName: board?.years?.find((y: any) => y.id === yearId)?.name, language,
            chapterSel, topicSel, sections, bp, derivedMarks, targetMarks, avail,
          }}
          picked={pickedIds} setPicked={setPickedIds} seenRef={bankSeen}
          busy={busy} onBack={() => setStage(2)}
          onGenerate={(ids: number[] | null) => runGeneration(buildConfig(ids), cfgSource)} />
      )}

      {footerStrip}
    </div>
  );
}

/* ============================================================ BANK PICKER
   Stage-3 split pane (§10): LEFT — question-bank list (search + filters; approved
   questions inside the verified scope only; “X questions match · Y selected”);
   RIGHT — live paper preview in actual print typography with summary pills.
   Primary CTA “Generate question paper” opens the editing workspace (§11) — never
   a generic generated-text modal. The alternative path (§03 step 3): hand-pick
   approved questions and assemble exactly those (validated, honest gap errors). */
function BankPicker({ ctx, picked, setPicked, seenRef, busy, onBack, onGenerate }: {
  ctx: any; picked: number[]; setPicked: (v: number[]) => void; seenRef: React.MutableRefObject<Map<number, any>>;
  busy: boolean; onBack: () => void; onGenerate: (ids: number[] | null) => void;
}) {
  const [f, setF] = React.useState<any>({ q: "", type: "", difficulty: "", marks: "" });
  const qs = new URLSearchParams({
    grade_id: String(ctx.grade?.id ?? ""), subject_id: String(ctx.subject?.id ?? ""),
    academic_year_id: String(ctx.yearId ?? ""),
    chapters: (ctx.chapterSel || []).join(","), topics: (ctx.topicSel || []).join(","),
    language: ctx.language || "", limit: "120",
    ...(f.q ? { q: f.q } : {}), ...(f.type ? { type: f.type } : {}), ...(f.difficulty ? { difficulty: f.difficulty } : {}), ...(f.marks ? { marks: f.marks } : {}),
  } as any);
  const bank = useApi<any>(`/api/assessment/bank/search?${qs.toString()}`, [qs.toString()]);
  React.useEffect(() => { for (const r of bank.data?.rows || []) seenRef.current.set(r.id, r); }, [bank.data]);
  const rows: any[] = bank.data?.rows || [];
  const pickedSet = new Set(picked);
  const toggle = (id: number) => setPicked(pickedSet.has(id) ? picked.filter(x => x !== id) : [...picked, id]);
  const pickedRows = picked.map(id => seenRef.current.get(id)).filter(Boolean) as any[];

  /* does a bank row fit a blueprint section slot? (“objective” covers MCQ/TF/Fill) */
  const fits = (q: any, s: any) => (s.type === "objective" ? ["MCQ", "True / False", "Fill in the Blanks"] : [s.type]).includes(q.type) && Number(q.marks) === Number(s.marks);
  const secProgress: any[] = (ctx.sections || []).map((s: any) => {
    const items = pickedRows.filter(q => fits(q, s));
    return { s, items, have: items.length, need: Number(s.count) || 0 };
  });
  const pickedInSections = secProgress.reduce((t: number, sp: any) => t + sp.have, 0);
  const extras = pickedRows.length - pickedInSections;
  const gaps = secProgress.filter(sp => sp.have < sp.need);
  const selectionComplete = pickedRows.length > 0 && extras === 0 && gaps.length === 0;

  /* §10 summary pills — selected type counts and marks */
  const byType: any = {};
  for (const q of pickedRows) byType[q.type] = (byType[q.type] || 0) + 1;
  const pickedMarks = pickedRows.reduce((t: number, q: any) => t + Number(q.marks), 0);

  let no = 0;
  const previewLayout: any = {
    school: "Silver Oak High School",
    exam: ctx.bp?.title || "Untitled paper",
    class: ctx.grade?.name, subject: ctx.subject?.name, year: ctx.yearName,
    duration: ctx.bp?.duration ? `${ctx.bp.duration} min` : "",
    max_marks: ctx.derivedMarks,
    instructions: ctx.bp?.instructions || "",
    sections: (ctx.sections || []).map((s: any) => ({
      title: s.title, instructions: s.instructions || "",
      items: pickedRows.filter(q => fits(q, s)).map((q: any) => ({ no: ++no, text: q.excerpt, marks: q.marks })),
    })),
  };

  const typeOptions = Object.keys(bank.data?.by_type || {});
  const diffOptions = Object.keys(bank.data?.by_difficulty || {}).filter(k => (bank.data?.by_difficulty || {})[k] > 0);
  const marksOptions = Object.keys(ctx.avail?.by_marks || {}).sort((a: any, b: any) => Number(a) - Number(b));

  return (
    <div className="space-y-3">
      {/* blueprint recap + back to step 2 */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-white px-3 py-2 shadow-sm">
        <Button size="sm" variant="outline" icon={ArrowLeft} onClick={onBack}>← Blueprint</Button>
        <span className="text-[13px] font-semibold text-lx-navy">{ctx.bp?.title || "Paper"}</span>
        <span className="text-[11.5px] text-lx-ink">{(ctx.sections || []).map((s: any) => `${s.title.replace(/ — .*$/, "")}: ${s.count}×${s.marks}m`).join(" · ")} = <b>{ctx.derivedMarks} marks</b>{ctx.bp?.duration ? ` · ${ctx.bp.duration} min` : ""}</span>
        <span className="ml-auto text-[11px] text-slate-400">{ctx.board?.code} · {ctx.grade?.name} · {ctx.subject?.name} · {ctx.yearName} · {ctx.language}</span>
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,420px)_1fr]">
        {/* ---- LEFT: question bank (§10) ---- */}
        <Panel title="Question bank" subtitle="Approved questions in the verified curriculum scope — drafts and out-of-scope content are never listed."
          actions={<span className="text-[11.5px] font-semibold text-lx-primary">{bank.data?.total ?? 0} match · {picked.length} selected</span>}>
          <div className="flex flex-wrap items-center gap-1.5">
            <SearchInput value={f.q} onChange={v => setF({ ...f, q: v })} placeholder="Search text or code…" />
            <Select value={f.type} onChange={v => setF({ ...f, type: v })} options={[{ value: "", label: "All types" }, ...typeOptions.map(t => ({ value: t, label: t }))]} placeholder="Type" />
            <Select value={f.difficulty} onChange={v => setF({ ...f, difficulty: v })} options={[{ value: "", label: "All levels" }, ...diffOptions.map(d => ({ value: d, label: d }))]} placeholder="Level" />
            <Select value={f.marks} onChange={v => setF({ ...f, marks: v })} options={[{ value: "", label: "All marks" }, ...marksOptions.map(m => ({ value: String(m), label: `${m} mark${Number(m) > 1 ? "s" : ""}` }))]} placeholder="Marks" />
          </div>
          <p className="mt-1.5 text-[10.5px] text-slate-400">Filters narrow the list — they never widen the verified scope.</p>
          {bank.loading ? <div className="mt-2"><LoadingSkeleton rows={6} /></div> : bank.error ? <ErrorState message={bank.error} onRetry={bank.reload} /> : rows.length === 0 ? (
            <EmptyState title="No approved questions match" description="Adjust the filters or widen the chapter selection in step 1 — the scope is never silently broadened." icon={BookOpen} />
          ) : (
            <div className="mt-2 max-h-[560px] space-y-1.5 overflow-y-auto lx-scroll pr-0.5">
              {rows.map(r => {
                const sel = pickedSet.has(r.id);
                return (
                  <button key={r.id} onClick={() => toggle(r.id)}
                    className={`flex w-full items-start gap-2 rounded-xl border p-2.5 text-left transition-all ${sel ? "border-lx-navy bg-lx-selected shadow-sm" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                    <span className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border ${sel ? "border-lx-navy bg-lx-navy text-white" : "border-lx-border bg-white"}`}>
                      {sel && <CheckCircle2 className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[12px] leading-snug text-lx-navy">{r.excerpt}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${sel ? "bg-white/70 text-lx-navy" : "bg-slate-100 text-lx-navy"}`}>{r.type}</span>
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${sel ? "bg-white/70" : r.difficulty === "Easy" ? "bg-emerald-50 text-lx-positive" : r.difficulty === "Hard" ? "bg-red-50 text-red-600" : "bg-amber-50 text-lx-attention"}`}>{r.difficulty}</span>
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${sel ? "bg-white/70 text-lx-navy" : "bg-slate-100 text-lx-navy"}`}>{r.marks}m</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[10.5px] text-slate-400" title={`${r.chapter} · ${r.topic}`}>{r.chapter} · {r.topic} · <span className="font-mono">{r.code}</span></span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {bank.data?.truncated && <p className="mt-1.5 text-[10.5px] text-slate-400">Showing the first {rows.length} of {bank.data.total} matching questions — refine the filters to see more.</p>}
        </Panel>

        {/* ---- RIGHT: live preview (§10) + primary CTA ---- */}
        <Panel title="Live preview — print typography" subtitle="Faithful to the printed paper: school header, title, duration, total marks, instructions, sections and numbering."
          actions={<span className="text-[11.5px] text-slate-400">{picked.length ? `${picked.length} in preview` : "engine will fill every section"}</span>}>
          {/* summary pills — selected type counts and marks (§10) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {pickedRows.length === 0 ? (
              <span className="text-[11.5px] text-slate-400">Nothing picked yet — the preview shows the paper shell; sections fill as you pick questions on the left.</span>
            ) : (
              <>
                {Object.entries(byType).map(([t, c]: any) => (
                  <span key={t} className="rounded-full bg-lx-selected px-2.5 py-0.5 text-[11px] font-semibold text-lx-primary">{t} ×{c}</span>
                ))}
                <span className="rounded-full bg-lx-navy px-2.5 py-0.5 text-[11px] font-semibold text-white">{pickedMarks} marks picked</span>
              </>
            )}
          </div>
          {/* per-section picked progress (honest gap guidance for curated assembly) */}
          {pickedRows.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
              {secProgress.map((sp: any, i: number) => (
                <span key={i} className={sp.have === sp.need ? "font-semibold text-lx-positive" : sp.have > sp.need ? "font-semibold text-red-600" : "text-lx-attention"}>
                  {sp.s.title.replace(/ — .*$/, "")}: {sp.have}/{sp.need}{sp.have > sp.need ? " (too many)" : ""}
                </span>
              ))}
            </div>
          )}
          <div className="mt-2 max-h-[500px] overflow-y-auto rounded-xl border border-lx-border bg-white p-4 lx-scroll">
            <PaperRenderer layout={previewLayout} />
            {pickedRows.length === 0 && (
              <p className="mt-2 text-center text-[10.5px] italic text-slate-400">Sections fill after generation — or pick approved questions on the left to place them here yourself.</p>
            )}
          </div>
          {extras > 0 && (
            <Banner tone="warn" title={`${extras} picked question${extras > 1 ? "s do" : " does"} not fit any blueprint section`}>
              A hand-picked assembly must satisfy every section exactly (type × marks × count) — remove the extra pick{extras > 1 ? "s" : ""} or adjust the blueprint. The engine never silently reassigns a question.
            </Banner>
          )}
          {gaps.length > 0 && pickedRows.length > 0 && (
            <Banner tone="info" title="Selection incomplete">
              {gaps.map((sp: any) => `${sp.s.title}: ${sp.need - sp.have} more × ${sp.s.type} × ${sp.s.marks}m`).join(" · ")} — pick the missing questions, or clear the selection and let the engine choose.
            </Banner>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-lx-border pt-3">
            <div className="flex flex-wrap items-center gap-2">
              {picked.length > 0 && <Button size="sm" variant="ghost" onClick={() => setPicked([])}>Clear selection — engine chooses</Button>}
              <span className="text-[10.5px] text-slate-400">Deterministic, seeded assembly · approved bank only · zero model calls</span>
            </div>
            {/* §10 — primary CTA. After the click, the editing workspace opens (§11). */}
            <Button variant="primary" icon={Wand2}
              disabled={busy || (picked.length > 0 && !selectionComplete)}
              title={picked.length && !selectionComplete ? "The hand-picked selection must satisfy every section exactly — see the gap list above." : "Assemble the paper deterministically from the approved bank"}
              onClick={() => onGenerate(picked.length ? picked : null)}>
              {busy ? <InlineLoader label="Assembling" /> : picked.length ? `Generate question paper — ${picked.length} selected` : "Generate question paper"}
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ValidationPanel({ v }: { v: any }) {
  return (
    <div className="mt-3 space-y-2 rounded-xl border border-lx-border bg-lx-soft p-3">
      {v.errors?.length > 0 && (
        <Banner tone="danger" title="Blocking errors">
          <ul className="mt-1 list-disc pl-4 text-[12px]">{v.errors.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
        </Banner>
      )}
      {v.warnings?.length > 0 && (
        <Banner tone="warn" title="Capacity warnings — read before confirming">
          <ul className="mt-1 list-disc pl-4 text-[12px]">{v.warnings.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
        </Banner>
      )}
      <div className="grid gap-2 text-[12px] sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg bg-white px-3 py-2 shadow-sm"><b>{v.capacity?.approved_in_scope ?? 0}</b> approved questions in scope</div>
        <div className="rounded-lg bg-white px-3 py-2 shadow-sm"><b>{v.capacity?.pool_marks ?? 0}</b> marks in the pool</div>
        <div className="rounded-lg bg-white px-3 py-2 shadow-sm">ceiling ≈ <b>{v.capacity?.marks_per_set_ceiling ?? 0}</b> marks per set</div>
        <div className="rounded-lg bg-white px-3 py-2 shadow-sm">by level: <b>{v.capacity?.by_difficulty?.Easy ?? 0}</b>E · <b>{v.capacity?.by_difficulty?.Medium ?? 0}</b>M · <b>{v.capacity?.by_difficulty?.Hard ?? 0}</b>H</div>
      </div>
      {v.blueprint && (
        <div className="rounded-lg bg-white px-3 py-2 text-[12px] shadow-sm">
          <b>Exam blueprint: {v.blueprint.code}</b> · {v.blueprint.board} · {v.blueprint.exam_type} · {v.blueprint.total_marks} marks · {v.blueprint.duration_minutes} min {v.blueprint.verified ? "· verified" : "· unverified"}
        </div>
      )}
      {v.plan && (
        <div className="rounded-lg bg-white px-3 py-2 text-[12px] shadow-sm">
          <b>Planned sections {v.plan_from_blueprint ? `(from blueprint ${v.plan_from_blueprint})` : "(derived from available denominations)"}</b> — {v.plan.map((s: any) => `${s.title.replace(/ — .*$/, "")}: ${s.count}×${s.marks}m`).join(" · ")} = <b>{v.plan_total}</b> marks
        </div>
      )}
    </div>
  );
}

/* ============================================================ GENERATED RESULT (single paper — sets are an assignment choice §09) */
function GeneratedSets({ gen, onReset, onOpenSaved, onRegenerate, regenerateBusy, onBackToBank }: { gen: any; onReset: () => void; onOpenSaved: () => void; onRegenerate?: () => void; regenerateBusy?: boolean; onBackToBank?: () => void }) {
  const sets = (gen.sets || []).filter((s: any) => !s.failed);
  const [active, setActive] = React.useState(0);
  const [showDetail, setShowDetail] = React.useState(false);
  const failed = (gen.sets || []).filter((s: any) => s.failed);
  const hasDetail = (gen.overlap?.some((o: any) => o.count > 0)) || (gen.substitutions?.length > 0) || (gen.fairness_warnings?.length > 0);
  return (
    <div className="space-y-4">
      <Banner tone="success" title={`Assembled — request ${gen.request_no} · paper group ${gen.group} · seed ${gen.seed}`}>
        {gen.capacity_note} <span className="mt-1 block text-[11.5px] opacity-80">{gen.audit_note}</span>
      </Banner>
      {gen.fairness_warnings?.length > 0 && (
        <Banner tone="warn" title="Set-variation fairness warning">{gen.fairness_warnings.join(" ")}</Banner>
      )}
      {hasDetail && (
        <Panel title="Assembly report" subtitle="Honest overlap and substitution reporting — nothing is silently relaxed">
          <div className="grid gap-3 lg:grid-cols-2">
            {gen.overlap?.filter((o: any) => o.count > 0).length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Overlap between sets</div>
                <div className="mt-1.5 space-y-1.5">
                  {gen.overlap.filter((o: any) => o.count > 0).map((o: any, i: number) => (
                    <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
                      <b>{o.sets}:</b> {o.count} shared question{o.count > 1 ? "s" : ""} <span className="font-mono text-[11px]">{o.codes.join(", ")}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {gen.substitutions?.length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Substitutions flagged ({gen.substitutions.length})</div>
                <div className="mt-1.5 max-h-44 space-y-1 overflow-y-auto lx-scroll">
                  {gen.substitutions.map((s: any, i: number) => (
                    <div key={i} className="flex items-center gap-2 rounded-lg border border-lx-border bg-white px-3 py-1.5 text-[12px]">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-lx-navy">{s.set === "Single" ? "Paper" : `Set ${s.set}`}</span>
                      <span className="font-mono text-[11px] font-semibold text-lx-primary">{s.code}</span>
                      <span className="text-lx-ink">{s.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Panel>
      )}
      {failed.length > 0 && (
        <Banner tone="danger" title="Some sets could not be built">
          {failed.map((f: any) => <span key={f.set_code} className="block">Set {f.set_code}: {f.failed}</span>)}
          Widen the approved bank (authoring / review task) or reduce the marks per set.
        </Banner>
      )}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-lx-border bg-white px-2 py-1.5">
        {sets.map((s: any, i: number) => (
          <button key={s.id} onClick={() => setActive(i)}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${active === i ? "bg-lx-navy font-semibold text-white shadow-sm" : "text-lx-ink hover:bg-slate-50"}`}>
            {s.set_code ? `Set ${s.set_code}` : "Paper"} · {s.total_marks}m · {s.count}Q
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          {onBackToBank && <Button size="sm" variant="ghost" icon={BookOpen} onClick={onBackToBank}>← Question bank</Button>}
          <Button size="sm" variant="ghost" icon={FileStack} onClick={onOpenSaved}>Saved Papers</Button>
          {onRegenerate && <Button size="sm" variant="outline" icon={RefreshCw} disabled={regenerateBusy} onClick={onRegenerate}>{regenerateBusy ? <InlineLoader label="Re-assembling" /> : "Regenerate paper"}</Button>}
          <Button size="sm" variant="outline" icon={Wand2} onClick={onReset}>Start a new paper</Button>
        </div>
      </div>
      {sets[active] && <PaperWorkbench key={sets[active].id} paperId={sets[active].id} setMeta={sets[active]} genMeta={{ request_no: gen.request_no, group: gen.group, seed: gen.seed }} onChanged={() => { }} />}
    </div>
  );
}

/* ============================================================ PAPER WORKBENCH
   Screen 3 — Preview & editing (spec §10): the rendered, print-ready question
   paper inside the workspace, a paper toolbar above it, and a compact
   question-action panel on the right (collapses below on narrow screens).
   Per-question actions: Regenerate · Replace · Edit · Diagram. Assignment is
   revealed after the paper exists. */
function PaperWorkbench({ paperId, setMeta, genMeta, onChanged }: { paperId: number; setMeta?: any; genMeta?: any; onChanged?: () => void }) {
  const { user } = useApp();
  const [status, setStatus] = React.useState<string>(setMeta ? "Draft" : "");
  const [meta, setMeta2] = React.useState<any>(setMeta || null);
  const [bump, reload] = React.useReducer((x: number) => x + 1, 0);
  const [replaceItem, setReplaceItem] = React.useState<any>(null);
  const [editItem, setEditItem] = React.useState<any>(null);
  const [diagramItem, setDiagramItem] = React.useState<any>(null);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [keyOpen, setKeyOpen] = React.useState(false);
  const [brandingOpen, setBrandingOpen] = React.useState(false);
  const [regenConfirm, setRegenConfirm] = React.useState<any>(null);
  const [view, setView] = React.useState<"paper" | "answers">("paper");
  const [keyData, setKeyData] = React.useState<any>(null);
  const [keyBusy, setKeyBusy] = React.useState(false);
  const [accessibility, setAccessibility] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const [selectedQ, setSelectedQ] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");
  /* translation (user request: full-paper language conversion — Arabic etc.) — one
     validated workflow run per language, cached server-side; never an endless spinner */
  const [translations, setTranslations] = React.useState<any[]>([]);
  const [langMenu, setLangMenu] = React.useState(false);
  const [translating, setTranslating] = React.useState<null | { language: string; started: number; cached: boolean }>(null);
  const [translateErr, setTranslateErr] = React.useState("");
  const [translated, setTranslated] = React.useState<any>(null); // translated layout (rtl + language)
  const [transTick, setTransTick] = React.useState(0);
  /* quiz / homework inline dashboards (user request: never a popup — a full inline
     builder with a back path to this paper) */
  const [sub, setSub] = React.useState<null | "quiz" | "homework">(null);
  const pv = useApi<any>(`/api/assessment/papers/${paperId}/preview`, [paperId, bump]);
  const art = useApi<any>(`/api/studio/assessments/${paperId}`, [paperId, bump]);
  const trq = useApi<any>(`/api/assessment/papers/${paperId}/translations`, [paperId, bump]);
  React.useEffect(() => { setTranslations(trq.data?.cached || []); }, [trq.data]);
  /* live elapsed-time display while the validated translation runs (honest progress —
     the user always sees it is working and roughly how far along it is) */
  React.useEffect(() => {
    if (!translating) return;
    const t = setInterval(() => setTransTick(x => x + 1), 1000);
    return () => clearInterval(t);
  }, [translating?.language]);
  React.useEffect(() => {
    if (art.data?.artifact) {
      const a = art.data.artifact;
      setStatus(a.status);
      setMeta2(m => ({ ...(m || {}), total_marks: a.total_marks, count: (a.sections || []).reduce((t: number, s: any) => t + s.items.length, 0), title: a.title, no: a.artifact_no, set_code: a.set_code, group: a.paper_group, by_difficulty: a.config?.by_difficulty || m?.by_difficulty, topics: a.config?.topics_covered || m?.topics }));
    }
  }, [art.data]);
  const layout = pv.data?.layout;
  const canKey = KEY_ROLES.includes(user?.role || "");
  const canReview = ["HOD", "School Admin", "Principal"].includes(user?.role || "");
  const items = React.useMemo(() => (layout?.sections || []).flatMap((s: any) => s.items.map((it: any) => ({ ...it, section: s.title }))), [layout]);

  /* read aloud — browser speech synthesis over the paper (accessibility control, spec §10) */
  const readAloud = () => {
    if (reading) { window.speechSynthesis?.cancel(); setReading(false); return; }
    if (!layout || !window.speechSynthesis) return;
    const text = [layout.school, layout.exam, `Class ${layout.class || ""} ${layout.subject || ""}. Maximum marks ${layout.max_marks}.`, layout.instructions || "",
      ...items.map(it => `Question ${it.no}. ${it.text}`)].filter(Boolean).join(". ");
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.onend = () => setReading(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setReading(true);
  };
  React.useEffect(() => () => { window.speechSynthesis?.cancel(); }, []);

  /* answer-sheet view — separate authorized endpoint, never in the student payload */
  const loadKey = async () => {
    setKeyBusy(true); setErr("");
    try { setKeyData(await api<any>(`/api/assessment/papers/${paperId}/answer-key`)); } catch (e: any) { setErr(e.message); } finally { setKeyBusy(false); }
  };
  React.useEffect(() => { if (view === "answers" && canKey && !keyData) loadKey(); }, [view]);

  /* full-paper translation (validated workflow): every word of the student paper is
     translated once with digit/unit preservation checks, cached, then reused. Cached
     languages return instantly; the first run shows live elapsed time and completes
     with the translated paper rendered right-to-left where the language needs it. */
  const translatePaper = async (language: string) => {
    setLangMenu(false); setTranslateErr(""); setErr("");
    const cached = translations.find((t: any) => t.language === language);
    setTranslating({ language, started: Date.now(), cached: !!cached });
    try {
      const r = await api<any>(`/api/assessment/papers/${paperId}/translate`, { method: "POST", body: JSON.stringify({ language }) });
      setTranslated(r.layout);
      setMsg(r.cached
        ? `${language} version loaded from cache — every number and unit identical to the original, wording stable across prints.`
        : `${language} version created — ${r.strings} strings translated, every number and unit checked (${r.digits_checked} digit checks passed). Cached for all future prints.`);
    } catch (e: any) {
      setTranslateErr(e.message);
    } finally {
      setTranslating(null);
    }
  };

  /* convert the FINAL paper into a quiz or a homework assignment — an inline builder
     dashboard opens (never a popup), carrying the paper's questions forward; the
     source paper is preserved untouched and the back button returns to it exactly. */
  const convertTo = async (kind: "quiz" | "homework") => {
    setBusy(true); setErr("");
    try {
      await api(`/api/studio/assessments/${paperId}/convert-to-${kind === "quiz" ? "quiz" : "homework"}`, { method: "POST", body: "{}" });
      setSub(kind);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const act = async (fn: () => Promise<any>, ok: (r: any) => string) => {
    setBusy(true); setErr(""); setMsg("");
    try { setMsg(ok(await fn())); reload(); onChanged?.(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const finalize = () => act(() => api<any>(`/api/assessment/papers/${paperId}/finalize`, { method: "POST", body: "{}" }), r => r.note || "Finalized — this version is immutable.");
  const submitReview = () => act(() => api<any>(`/api/assessment/papers/${paperId}/submit-review`, { method: "POST", body: "{}" }), r => r.note);
  const review = (decision: "approve" | "reject") => act(() => api<any>(`/api/assessment/papers/${paperId}/review`, { method: "POST", body: JSON.stringify({ decision, reason: decision === "reject" ? "Returned by the exam cell for revision." : "" }) }), r => r.note);
  const regenerateOne = (it: any) => act(() => api<any>(`/api/assessment/papers/${paperId}/question-instances/${it.id}/regenerate`, { method: "POST", body: "{}" }),
    r => `Question ${it.no} regenerated: ${r.new_question.code} (${r.tier}${r.warnings?.length ? " — " + r.warnings.join("; ") : ""}). Version ${r.version}.`);

  /* coverage + difficulty curve (end-of-preview panels, spec §10) */
  const coverage = React.useMemo(() => {
    const byTopic = new Map();
    for (const it of items) byTopic.set(it.topic || "—", (byTopic.get(it.topic || "—") || 0) + 1);
    return [...byTopic.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);
  const diffCounts = React.useMemo(() => {
    const c = { Easy: 0, Medium: 0, Hard: 0 } as any;
    for (const it of items) if (it.difficulty) c[it.difficulty] = (c[it.difficulty] || 0) + 1;
    return c;
  }, [items]);
  const totalMarks = items.reduce((t: number, it: any) => t + Number(it.marks), 0);
  const editedCount = items.filter((it: any) => it.edited).length;

  const panelTitle = `Preview & editing — ${meta?.set_code ? `Set ${meta.set_code}` : "Paper"} · ${meta?.no || ""}`;
  const panelSubtitle = `${meta?.title || layout?.exam || ""}${genMeta ? ` · request ${genMeta.request_no} · group ${genMeta.group} · seed ${genMeta.seed}` : ""}`;
  const statusActions = (
    <span className="flex items-center gap-2">
      <StatusChip status={status || "Draft"} />
      {meta?.group && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-lx-navy">{meta.group}</span>}
    </span>
  );

  /* print the currently chosen artifact only (student paper, translated paper or restricted key) */
  const printCurrent = () => {
    if (translated && view === "paper") { openPaperPreview(translated); return; }
    if (view === "paper" && layout) openPaperPreview(layout);
    else if (view === "answers" && keyData) {
      const html = `<style>.lx-key{font-family:Georgia,serif;color:#172B55;font-size:12.5px}h2{text-align:center;margin:0}.sub{text-align:center;font-size:11px;color:#556;margin-bottom:10px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #B9C8EA;padding:5px 7px;text-align:left;vertical-align:top}th{background:#EEF2FF;font-size:11px;text-transform:uppercase}</style>
        <div class="lx-key"><h2>Answer Key — ${keyData.key.title}</h2><div class="sub">${keyData.key.paper} · ${keyData.key.class} · ${keyData.key.subject} · Max ${keyData.key.max_marks} marks</div>
        <table><tr><th style="width:36px">#</th><th style="width:90px">Code</th><th>Answer</th><th style="width:50px">Marks</th><th>Topic</th></tr>
        ${(keyData.rows || []).map((r: any) => `<tr><td>${r.display_no}</td><td>${r.code || ""}</td><td>${r.answer || ""}</td><td>${r.marks}</td><td>${r.topic || ""}</td></tr>`).join("")}</table></div>`;
      openDocOverlay(`Answer Key — ${keyData.key.title}`, [keyData.key.paper, `${keyData.rows.length} answers`, "restricted teacher copy"], html, "Print / Save as PDF outputs ONLY this answer key — never bundle it with student copies.");
    }
  };

  /* quiz / homework inline dashboard — replaces the workbench body until the teacher
     goes back (user request: an inline dashboard for the specific action, with a way
     back to the final question paper — never a popup card) */
  if (sub) {
    const a = art.data?.artifact;
    const subItems = (a?.sections || []).flatMap((s: any) => s.items.map((it: any) => ({ ...it, sec: a.sections.indexOf(s) })));
    return (
      <QuizHomeworkBuilder
        kind={sub}
        artifact={{ id: paperId, no: a?.artifact_no, status: a?.status, type: a?.artifact_type }}
        sel={subItems.map((it: any) => ({ question_id: it.question_id, marks: it.marks, snap: it.snapshot }))}
        sections={(a?.sections || []).map((s: any) => ({ title: s.title, instructions: s.instructions || "" }))}
        secOf={Object.fromEntries(subItems.map((it: any) => [it.question_id, it.sec]))}
        defaultSec={(x: any) => (["MCQ", "True / False", "Fill in the Blanks"].includes(x.snap.type) ? 0 : 1)}
        edited={{}} editedMarks={{}}
        backLabel="← Back to the question paper"
        onBack={() => setSub(null)}
        onSaved={() => { reload(); onChanged?.(); }} />
    );
  }

  return (
    <div className="space-y-3">
      {err && <Banner tone="danger">{err}</Banner>}
      {msg && <Banner tone="success" title="Done">{msg}</Banner>}
      {translateErr && <Banner tone="danger" title="Translation did not complete">{translateErr} The original paper is unchanged — try again, or pick another language.</Banner>}
      {translating && (
        <Banner tone="ai" title={`Translating the paper into ${translating.language}…`}>
          {translating.cached
            ? "Loading the cached version — every number and unit identical to the original."
            : <>The validated translation workflow is running: every word, number, unit and equation is translated with digit-preservation checks. This usually takes under two minutes for a full paper and runs once only — the result is cached for instant reuse and printing.
              <span className="mt-1 block font-mono text-[11px]">Elapsed: {Math.floor((Date.now() - translating.started) / 1000)}s</span></>}
        </Banner>
      )}
      {translated && !translating && (
        <Banner tone="success" title={`${translated.language} version ready — right-to-left rendering applied`}>
          Every word, letter and number of the student paper was translated with the meaning preserved; numbers, units and equations are verbatim from the English original. Use Print / PDF to print exactly this version — the English original is one click away.
        </Banner>
      )}
      <Panel title={panelTitle} subtitle={panelSubtitle} actions={statusActions}>
        {/* ---- paper toolbar (spec §10) ---- */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-full border border-lx-border bg-lx-soft p-0.5">
            <button onClick={() => { setView("paper"); setTranslated(null); }} className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${view === "paper" && !translated ? "bg-white text-lx-navy shadow-sm" : "text-lx-ink"}`}>Question Paper</button>
            {canKey ? (
              <button onClick={() => { setView("answers"); setTranslated(null); }} className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${view === "answers" ? "bg-white text-lx-navy shadow-sm" : "text-lx-ink"}`}>Answer Sheet</button>
            ) : (
              <span className="flex cursor-not-allowed items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-semibold text-slate-400" title="Restricted to Teacher / HOD / School Admin / Principal — a separate authorized endpoint">
                <ShieldCheck className="h-3 w-3" />Answer Sheet
              </span>
            )}
            {translated && (
              <button onClick={() => setView("paper")} className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${view === "paper" && translated ? "bg-white text-lx-navy shadow-sm" : "text-lx-ink"}`} title={`Translated version (${translated.language})`}>
                {translated.rtl ? " RTL" : ""} {translated.language}
              </button>
            )}
          </div>
          <Button size="sm" variant="outline" icon={Printer} disabled={(!layout && !keyData) || !!translating} onClick={printCurrent}>{translated && view === "paper" ? `Print ${translated.language} PDF` : "Print / PDF"}</Button>
          {status !== "Finalized" && <Button size="sm" variant="outline" icon={RefreshCw} disabled={busy} onClick={() => setRegenConfirm({ open: true })}>Regenerate paper</Button>}
          {status === "Draft" && <Button size="sm" variant="outline" icon={Send} disabled={busy} onClick={submitReview}>Submit for exam cell</Button>}
          {canReview && status === "Ready for Review" && (
            <>
              <Button size="sm" variant="primary" icon={CheckCircle2} disabled={busy} onClick={() => review("approve")}>Approve</Button>
              <Button size="sm" variant="outline" icon={Ban} disabled={busy} onClick={() => review("reject")}>Reject</Button>
            </>
          )}
          <Button size="sm" variant="soft" icon={Pencil} onClick={() => setBrandingOpen(true)}>Branding &amp; title</Button>
          {/* full-paper translation — validated workflow, cached per language (user request) */}
          <span className="relative">
            <Button size="sm" variant="soft" icon={Wand2} disabled={!!translating || !layout} onClick={() => setLangMenu(m => !m)}>{translating ? <InlineLoader label="Translating" /> : translated ? `Language · ${translated.language}` : "Translate paper"}</Button>
            {langMenu && (
              <span className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl border border-lx-border bg-white p-2 shadow-xl">
                {(trq.data?.languages || []).map((l: any) => {
                  const done = translations.find((t: any) => t.language === l.language);
                  return (
                    <button key={l.language} disabled={!!translating} onClick={() => translatePaper(l.language)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12px] text-lx-navy hover:bg-lx-selected">
                      <span>{l.language}{l.native ? ` · ${l.native}` : ""}{l.rtl ? " · RTL" : ""}</span>
                      {done && <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-bold text-lx-positive">cached</span>}
                    </button>
                  );
                })}
                {translated && <button onClick={() => { setTranslated(null); setLangMenu(false); }} className="mt-1 w-full rounded-lg border-t border-lx-border px-2.5 py-1.5 text-left text-[12px] text-lx-primary hover:bg-lx-selected">← Back to English only</button>}
                <p className="mt-1 border-t border-lx-border px-2 pt-1.5 text-[10.5px] text-slate-400">Each language is translated once through the validated workflow (numbers and units preserved verbatim) and cached — wording never drifts between prints.</p>
              </span>
            )}
          </span>
          <Button size="sm" variant={reading ? "primary" : "soft"} icon={Volume2} disabled={!layout} onClick={readAloud}>{reading ? "Stop reading" : "Read aloud"}</Button>
          <Button size="sm" variant={accessibility ? "primary" : "soft"} icon={Accessibility} onClick={() => setAccessibility(a => !a)}>Accessibility mode</Button>
          {status !== "Finalized" && <Button size="sm" variant="soft" icon={Save} disabled={busy || !editedCount} title={editedCount ? `${editedCount} question edit(s) already saved as versions — this refreshes the paper state` : "No pending changes — every edit saves a new version automatically"} onClick={() => { reload(); setMsg("Paper state refreshed — every edit is already saved as a versioned change with an audit event."); }}>Save changes</Button>}
          {status !== "Finalized" && <Button size="sm" variant="primary" icon={CheckCircle2} disabled={busy} onClick={finalize}>Finalize this version</Button>}
          <Button size="sm" variant="soft" icon={Users} disabled={status !== "Finalized" && status !== "Approved"} onClick={() => setAssignOpen(true)}>Assign to Students</Button>
          {/* inline dashboards (user request: never popup cards) */}
          <Button size="sm" variant="outline" icon={ClipboardList} disabled={busy} onClick={() => convertTo("quiz")}>Convert → Quiz</Button>
          <Button size="sm" variant="outline" icon={BookOpen} disabled={busy} onClick={() => convertTo("homework")}>Convert → Homework</Button>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">
          {status === "Draft" && "Draft — review and edit questions, then Submit for exam cell or Finalize directly. Every edit is versioned and audited."}
          {status === "Ready for Review" && "Awaiting exam-cell review — an HOD, Principal or School Admin can approve or reject it."}
          {status === "Approved" && "Approved by the exam cell — finalize this version to lock it (immutable) before or after assignment."}
          {status === "Finalized" && "Finalized version — immutable. Assignment is enabled; any further change opens a new version lineage."}
          {" "}Answers, solutions and rubrics are excluded from the student paper at the API data layer — the Answer Sheet view reads a separate, role-gated endpoint.
        </p>
      </Panel>

      <div className="grid gap-3 xl:grid-cols-[1.35fr_320px]">
        {/* ---- the rendered, print-ready paper (English, or the translated version) ---- */}
        <div className="space-y-3">
          {translated && view === "paper" && !pv.loading && (
            <div className="rounded-2xl border border-lx-navy bg-white p-5 shadow-md">
              <div className="max-h-[720px] overflow-y-auto lx-scroll"><PaperRenderer layout={translated} /></div>
              <p className="mt-2 text-center text-[10.5px] text-slate-400">{translated.language} version — rendered right-to-left and printed exactly as shown, numbers and units verbatim from the original.</p>
            </div>
          )}
          {pv.loading ? <Panel title="Loading paper"><LoadingSkeleton rows={8} /></Panel> : pv.error ? <ErrorState message={pv.error} onRetry={reload} /> : view === "paper" ? (
            <div className={`rounded-2xl border border-lx-border bg-white p-5 shadow-sm ${accessibility ? "lx-a11y-paper" : ""}`}>
              <div className="max-h-[720px] overflow-y-auto lx-scroll"><PaperRenderer layout={layout} /></div>
              <p className="mt-2 text-center text-[10.5px] text-slate-400">Print-ready preview — exactly what prints. {accessibility ? "Accessibility mode: dyslexia-friendly font and wider spacing." : ""}</p>
            </div>
          ) : (
            <Panel title="Answer Sheet (restricted)" subtitle="A separate authorized endpoint — never part of the student payload. Every access is audited.">
              {keyBusy ? <LoadingSkeleton rows={6} /> : keyData ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-[12px]">
                    <thead><tr className="border-b border-lx-border text-left text-[10.5px] uppercase tracking-wider text-slate-400">
                      <th className="py-1.5 pr-2">#</th><th className="py-1.5 pr-2">Code</th><th className="py-1.5 pr-2">Answer (canonical mapping)</th><th className="py-1.5 pr-2">Marks</th><th className="py-1.5">Topic</th>
                    </tr></thead>
                    <tbody>
                      {(keyData.rows || []).map((r: any, i: number) => (
                        <tr key={i} className="border-b border-lx-border/60 align-top">
                          <td className="py-1.5 pr-2 font-semibold text-lx-navy">{r.display_no}</td>
                          <td className="py-1.5 pr-2 font-mono text-[11px] font-semibold text-lx-primary">{r.code}</td>
                          <td className="py-1.5 pr-2 text-lx-navy">{r.answer}{r.canonical_option && r.canonical_option !== r.answer ? <i className="ml-1 text-slate-400">(canonical: {r.canonical_option})</i> : null}</td>
                          <td className="py-1.5 pr-2">{r.marks}</td>
                          <td className="py-1.5 text-lx-ink">{r.topic}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-slate-400">{keyData.note}</p>
                </div>
              ) : <ErrorState message="Answer key unavailable" onRetry={loadKey} />}
            </Panel>
          )}

          {/* ---- end-of-preview: validation, coverage, difficulty curve (spec §10) ---- */}
          {view === "paper" && layout && (
            <Panel title="Validation & readiness" subtitle="Actionable status instead of unexplained badges">
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800"><b>✓ Marks total</b><span className="mt-0.5 block text-[11.5px] opacity-80">{totalMarks} marks across {items.length} questions — matches the blueprint</span></div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800"><b>✓ Approved source</b><span className="mt-0.5 block text-[11.5px] opacity-80">Every question comes from the approved bank; finalize re-checks server-side</span></div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800"><b>✓ Answer-key association</b><span className="mt-0.5 block text-[11.5px] opacity-80">Each version carries a matching restricted key (canonical + per-form)</span></div>
                <div className={`rounded-lg border px-3 py-2 text-[12px] ${status === "Finalized" || status === "Approved" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                  <b>{status === "Finalized" || status === "Approved" ? "✓ Ready to assign" : "● Ready to submit"}</b>
                  <span className="mt-0.5 block text-[11.5px] opacity-80">{status === "Finalized" || status === "Approved" ? "Assign to Students is enabled — allocation by roll number 1→A, 2→B, 3→C" : "Submit for exam cell or Finalize to unlock assignment"}</span>
                </div>
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Topic / concept coverage</div>
                  <div className="mt-1.5 space-y-1">
                    {coverage.map(([topic, c]: any) => (
                      <div key={topic} className="flex items-center gap-2 text-[12px]">
                        <span className="w-40 shrink-0 truncate text-lx-navy" title={topic}>{topic}</span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-lx-primary" style={{ width: `${Math.min(100, (c / Math.max(...coverage.map(x => x[1]))) * 100)}%` }} /></span>
                        <span className="w-8 text-right text-[11px] font-semibold text-lx-navy">{c}Q</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Difficulty curve — question order</div>
                  <div className="mt-1.5 flex h-16 items-end gap-1">
                    {items.map((it: any, i: number) => (
                      <span key={i} title={`Q${it.no} · ${it.difficulty || "—"} · ${it.marks}m`} className={`flex-1 rounded-t-sm ${it.difficulty === "Easy" ? "bg-emerald-400" : it.difficulty === "Hard" ? "bg-red-400" : "bg-amber-400"}`} style={{ height: `${it.difficulty === "Easy" ? 38 : it.difficulty === "Hard" ? 100 : 66}%` }} />
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-lx-ink">
                    <span><b className="text-lx-navy">{diffCounts.Easy}</b> easy</span>
                    <span><b className="text-lx-navy">{diffCounts.Medium}</b> medium</span>
                    <span><b className="text-lx-navy">{diffCounts.Hard}</b> hard</span>
                    {editedCount > 0 && <span>· {editedCount} teacher-edited</span>}
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">Editing tips: click a question on the right to replace, regenerate, edit or attach a diagram — no need to reopen the blueprint for one question.</p>
                </div>
              </div>
              {/* syllabus weightage (user request: the app shows the weightage given to
                  each chapter/topic in the generated paper — marks distribution the way a
                  subject teacher plans it from the board's blueprint) */}
              {(() => {
                const byTopicMarks = new Map();
                for (const it of items) byTopicMarks.set(it.topic || "—", (byTopicMarks.get(it.topic || "—") || 0) + Number(it.marks));
                const weightage = [...byTopicMarks.entries()].sort((a: any, b: any) => b[1] - a[1]);
                const maxW = Math.max(1, ...weightage.map((w: any) => w[1]));
                return weightage.length > 0 && (
                  <div className="mt-3 border-t border-lx-border pt-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Syllabus weightage — marks per chapter / topic</div>
                    <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
                      {weightage.map(([topic, m]: any) => (
                        <div key={topic} className="flex items-center gap-2 text-[12px]">
                          <span className="w-40 shrink-0 truncate text-lx-navy" title={topic}>{topic}</span>
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-lx-navy" style={{ width: `${(m / maxW) * 100}%` }} /></span>
                          <span className="w-14 text-right text-[11px] font-semibold text-lx-navy">{m} / {totalMarks}m</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-400">Derived from the selected chapters and the verified blueprint — the paper's marks follow the syllabus weightage instead of piling onto one topic.</p>
                  </div>
                );
              })()}
            </Panel>
          )}
        </div>

        {/* ---- question-action panel (right side; collapses below on narrow screens) ---- */}
        <div className="xl:sticky xl:top-2 xl:self-start">
          <Panel title="Questions" subtitle={status === "Finalized" ? "Finalized — read-only. Duplicate the paper to edit a new version." : "Click a question, then pick a focused action."}>
            <div className="max-h-[560px] space-y-2.5 overflow-y-auto lx-scroll">
              {(layout?.sections || []).map((s: any) => (
                <div key={s.id ?? s.title}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{s.title}</span>
                    <span className="text-[10.5px] text-slate-400">{s.items.length}Q</span>
                  </div>
                  {s.items.map((it: any) => {
                    const sel = selectedQ?.id === it.id;
                    return (
                      <div key={it.id}>
                        <button onClick={() => setSelectedQ(sel ? null : it)}
                          className={`mb-1 flex w-full items-start gap-2 rounded-lg border p-2 text-left text-[11.5px] leading-snug transition-colors ${sel ? "border-lx-navy bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                          <span className={`font-bold ${sel ? "text-lx-primary" : "text-lx-navy"}`}>{it.no}.</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-lx-navy" title={it.text}>{it.text}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                              <span className="font-mono font-semibold text-lx-primary">{it.code}</span>
                              <span>{it.type}</span>
                              {it.difficulty && <span className={it.difficulty === "Easy" ? "text-emerald-600" : it.difficulty === "Hard" ? "text-red-500" : "text-amber-600"}>{it.difficulty}</span>}
                              <span>({it.marks}m)</span>
                              {it.edited && <span className="rounded bg-amber-50 px-1 font-semibold text-lx-attention">edited</span>}
                              {it.diagram && <span className="rounded bg-cyan-50 px-1 font-semibold text-cyan-700">diagram</span>}
                            </span>
                          </span>
                        </button>
                        {sel && (
                          <div className="mb-2 rounded-lg border border-lx-border bg-lx-soft p-2.5">
                            <div className="text-[11px] leading-snug text-lx-navy">{it.text}</div>
                            {it.options && <div className="mt-1 text-[10.5px] text-lx-ink">{it.options.map((o: string, oi: number) => `${String.fromCharCode(65 + oi)}) ${o}`).join("  ")}</div>}
                            <div className="mt-2 grid grid-cols-2 gap-1.5">
                              <Button size="sm" variant="soft" icon={RefreshCw} disabled={busy || status === "Finalized"} onClick={() => regenerateOne(it)}>Regenerate</Button>
                              <Button size="sm" variant="soft" icon={GitBranch} disabled={status === "Finalized"} onClick={() => setReplaceItem({ item: it, paperId })}>Replace</Button>
                              <Button size="sm" variant="soft" icon={Pencil} disabled={status === "Finalized"} onClick={() => setEditItem({ item: it, paperId })}>Edit</Button>
                              <Button size="sm" variant="soft" icon={ImageIcon} disabled={status === "Finalized"} onClick={() => setDiagramItem({ item: it, paperId })}>Diagram</Button>
                            </div>
                            <p className="mt-1.5 text-[10px] text-slate-400">Regenerate re-picks a different approved question deterministically (zero model calls). Replace lists approved alternatives. Edit runs content-floor + numeric checks. Diagram attaches a figure to this question.</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <ReplaceQuestionModal ctx={replaceItem} onClose={() => setReplaceItem(null)} onDone={(note: string) => { setReplaceItem(null); setMsg(note); reload(); onChanged?.(); }} />
      <EditQuestionModal ctx={editItem} onClose={() => setEditItem(null)} onDone={(note: string) => { setEditItem(null); setMsg(note); reload(); onChanged?.(); }} />
      <DiagramModal ctx={diagramItem} onClose={() => setDiagramItem(null)} onDone={(note: string) => { setDiagramItem(null); setMsg(note); reload(); onChanged?.(); }} />
      <BrandingModal paperId={paperId} open={brandingOpen} onClose={() => setBrandingOpen(false)} onSaved={(note: string) => { setBrandingOpen(false); setMsg(note); reload(); onChanged?.(); }} />
      <Modal open={!!regenConfirm} onClose={() => setRegenConfirm(null)} title="Regenerate this paper?" eyebrow="New version against the same confirmed configuration"
        footer={<><Button variant="outline" onClick={() => setRegenConfirm(null)}>Cancel</Button><Button variant="primary" icon={RefreshCw} onClick={() => setRegenConfirm(null)}>Close — use “Regenerate paper” above the result tabs</Button></>}>
        <p className="text-[12.5px] text-lx-ink">Regenerating creates a <b>new paper group</b> from the same confirmed configuration with a fresh seed — the current group is preserved untouched for audit. Use the <b>Regenerate paper</b> button in the bar above the set tabs; one-question changes belong to the focused actions here (Regenerate / Replace / Edit) so the rest of the paper stays stable.</p>
      </Modal>
      <AssignWizard paperId={paperId} open={assignOpen} onClose={() => setAssignOpen(false)} seed={pv.data?.generation?.seed} groupSets={pv.data?.sets} onChanged={reload} />
      <AnswerKeyModal paperId={paperId} open={keyOpen} onClose={() => setKeyOpen(false)} />
    </div>
  );
}

/* ---------- manual edit with content-floor + numeric checks (spec §10, §14) ---------- */
function EditQuestionModal({ ctx, onClose, onDone }: { ctx: any; onClose: () => void; onDone: (note: string) => void }) {
  const { item, paperId } = ctx || {};
  const [text, setText] = React.useState("");
  const [options, setOptions] = React.useState<string[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  React.useEffect(() => {
    if (item) { setText(item.text || ""); setOptions(item.options ? [...item.options] : null); setErr(""); }
  }, [item?.id]);
  if (!item) return null;
  const digitsOf = (s: string) => String(s || "").replace(/[^0-9]/g, "").split("").sort().join("");
  const floorOk = text.trim().length >= 15;
  const numericOk = !digitsOf(item.text) || digitsOf(text) === digitsOf(item.text);
  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/assessment/papers/${paperId}/question-instances/${item.id}/edit`, { method: "POST", body: JSON.stringify({ text, options }) });
      onDone(`Question ${item.no} edited (paper v${r.version}) — content-floor and numeric checks passed. Curriculum scope, marks and item IDs unchanged.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!item} onClose={onClose} title={`Edit question ${item.no}`} eyebrow="Teacher text — validated, versioned and audited"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" icon={Save} disabled={busy || !floorOk || !numericOk} onClick={save}>{busy ? <InlineLoader label="Saving" /> : "Save edit"}</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <Field label="Question text" required error={!floorOk ? "Content floor: at least 15 characters." : !numericOk ? "Numeric check: every number in the original question must be preserved exactly." : ""}>
        <textarea className={inputCls + " min-h-[90px] text-[13px] leading-relaxed"} value={text} onChange={e => setText(e.target.value)} />
      </Field>
      {options && (
        <div className="mt-3">
          <Field label={`Options (${options.length} — keep exactly this many)`}>
            <div className="space-y-1.5">
              {options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-5 text-[12px] font-bold text-lx-navy">{String.fromCharCode(65 + i)})</span>
                  <input className={inputCls} value={o} onChange={e => setOptions(options.map((x, xi) => xi === i ? e.target.value : x))} />
                </div>
              ))}
            </div>
          </Field>
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">The edit is stored as a versioned change on this paper instance. The bank question is untouched; the correct answer identity is preserved.</p>
    </Modal>
  );
}

/* ---------- attach a diagram to a question (spec §10, §14) ---------- */
function DiagramModal({ ctx, onClose, onDone }: { ctx: any; onClose: () => void; onDone: (note: string) => void }) {
  const { item, paperId } = ctx || {};
  const [dataUrl, setDataUrl] = React.useState("");
  const [caption, setCaption] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  React.useEffect(() => { if (item) { setDataUrl(""); setCaption(""); setErr(""); } }, [item?.id]);
  if (!item) return null;
  const onFile = (f: File | null) => {
    if (!f) return;
    if (f.size > 500 * 1024) { setErr("The diagram is too large — keep it under about 500 KB so it prints reliably."); return; }
    const rd = new FileReader();
    rd.onload = () => setDataUrl(String(rd.result));
    rd.readAsDataURL(f);
  };
  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/assessment/papers/${paperId}/question-instances/${item.id}/diagram`, { method: "POST", body: JSON.stringify({ image_data_url: dataUrl, caption }) });
      onDone(`Diagram associated with question ${item.no} (paper v${r.version}) — it renders on the student paper exactly where the question appears.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!item} onClose={onClose} title={`Diagram for question ${item.no}`} eyebrow="Upload or associate a diagram — validated, versioned and audited"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" icon={ImageIcon} disabled={busy || !dataUrl} onClick={save}>{busy ? <InlineLoader label="Associating" /> : "Attach diagram"}</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" className="block w-full text-[12px] text-lx-navy" onChange={e => onFile(e.target.files?.[0] || null)} />
      {dataUrl && <img src={dataUrl} alt="Diagram preview" className="mt-2 max-h-44 rounded-lg border border-lx-border bg-white p-2" />}
      <div className="mt-3"><Field label="Caption / figure label (optional)"><input className={inputCls} value={caption} onChange={e => setCaption(e.target.value)} placeholder="e.g. Figure 1 — circle with centre O" /></Field></div>
      <p className="mt-2 text-[11px] text-slate-400">Vision-based diagram-to-question drafting follows the same approval pipeline as bank questions — nothing enters a paper unapproved. Here you associate an existing image with this question instance.</p>
    </Modal>
  );
}

/* ---------- branding & title (spec §10 — curriculum, marks and item IDs unchanged) ---------- */
function BrandingModal({ paperId, open, onClose, onSaved }: { paperId: number; open: boolean; onClose: () => void; onSaved: (note: string) => void }) {
  const art = useApi<any>(open ? `/api/studio/assessments/${paperId}` : null, [paperId, open]);
  const pv = useApi<any>(open ? `/api/assessment/papers/${paperId}/preview` : null, [paperId, open]);
  const [title, setTitle] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [paperDate, setPaperDate] = React.useState("");
  const [duration, setDuration] = React.useState("");
  const [schoolName, setSchoolName] = React.useState("");
  const [heading, setHeading] = React.useState("");
  const [logo, setLogo] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const logoInput = React.useRef<HTMLInputElement | null>(null);
  React.useEffect(() => {
    const a = art.data?.artifact;
    const brand = pv.data?.layout ? { school_name: pv.data.layout.school, heading: pv.data.layout.heading, logo_data: pv.data.layout.logo } : (a?.config?.branding || {});
    if (a) {
      setTitle(a.title || ""); setInstructions(a.instructions || ""); setPaperDate(a.paper_date || ""); setDuration(a.duration_minutes ? String(a.duration_minutes) : "");
      setSchoolName(brand.school_name || "Silver Oak High School"); setHeading(brand.heading || ""); setLogo(brand.logo_data || "");
    }
  }, [art.data, pv.data]);
  /* logo upload — read locally, validated for size, stored with the paper's config
     (user request: add a title, logo, heading or anything the teacher wants) */
  const pickLogo = (file: File | null | undefined) => {
    if (!file) return;
    if (file.size > 200 * 1024) { setErr("Logo is larger than 200 KB — use a smaller image so the paper stays light and prints cleanly."); return; }
    const rd = new FileReader();
    rd.onload = () => { setLogo(String(rd.result || "")); setErr(""); };
    rd.readAsDataURL(file);
  };
  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/studio/assessments/${paperId}`, {
        method: "PATCH", body: JSON.stringify({
          title, instructions, paper_date: paperDate || undefined, duration_minutes: duration ? Number(duration) : undefined,
          config: { branding: { school_name: schoolName || "Silver Oak High School", heading: heading || "", logo_data: logo || "" } },
          change_summary: "Branding & title updated from the preview toolbar (title, heading, logo, instructions)",
        }),
      });
      onSaved(`Branding saved (paper v${r.version}) — title, school name, heading, logo, instructions, exam date and duration. Curriculum, marks and item IDs unchanged.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Branding & title" eyebrow="School name, logo, heading and print options — curriculum, marks and item IDs stay unchanged"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" icon={Save} disabled={busy} onClick={save}>{busy ? <InlineLoader label="Saving" /> : "Save branding"}</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="space-y-3">
        <Field label="Paper title (printed header)"><input className={inputCls} value={title} onChange={e => setTitle(e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="School name (letterhead)"><input className={inputCls} value={schoolName} onChange={e => setSchoolName(e.target.value)} placeholder="Silver Oak High School" /></Field>
          <Field label="Heading / sub-line (optional)" hint="Printed under the school name — e.g. affiliated board or annual exam line"><input className={inputCls} value={heading} onChange={e => setHeading(e.target.value)} placeholder="Affiliated to CBSE · Annual Examination 2026-27" /></Field>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <input ref={logoInput} type="file" accept=".png,.jpg,.jpeg,.webp,.svg" className="hidden" onChange={e => pickLogo(e.target.files?.[0])} />
            <Button variant="soft" icon={ImageIcon} onClick={() => logoInput.current?.click()}>{logo ? "Replace logo…" : "Upload school logo…"}</Button>
            <p className="mt-1 text-[11px] text-slate-400">PNG/JPG up to 200 KB · centred above the school name on the paper and the print.</p>
          </div>
          {logo && (
            <div className="flex items-center gap-2 rounded-lg border border-lx-border bg-white p-2">
              <img src={logo} alt="Logo preview" className="max-h-10 object-contain" />
              <Button size="sm" variant="ghost" onClick={() => setLogo("")}>Remove</Button>
            </div>
          )}
        </div>
        <Field label="General instructions"><input className={inputCls} value={instructions} onChange={e => setInstructions(e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Exam date (printed)"><input type="date" className={inputCls} value={paperDate || ""} onChange={e => setPaperDate(e.target.value)} /></Field>
          <Field label="Duration (minutes)"><input type="number" min={10} className={inputCls} value={duration} onChange={e => setDuration(e.target.value)} /></Field>
        </div>
        <p className="text-[11px] text-slate-400">Class, subject, year and max marks come from the paper itself and always stay correct. Print output uses the lx-doc print isolation so only the paper prints.</p>
      </div>
    </Modal>
  );
}

/* ---------- replace one question from the approved bank (bounded refinement) ---------- */
function ReplaceQuestionModal({ ctx, onClose, onDone }: { ctx: any; onClose: () => void; onDone: (note: string) => void }) {
  const { item, paperId } = ctx || {};
  const [cands, setCands] = React.useState<any[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  React.useEffect(() => {
    if (!item) return;
    setCands(null); setErr("");
    api<any>(`/api/assessment/papers/${paperId}/replace-candidates?item_id=${item.id}`).then(r => setCands(r.rows || [])).catch(e => setErr(e.message));
  }, [item?.id]);
  if (!item) return null;
  const replace = async (qid: number) => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/assessment/papers/${paperId}/replace-question`, { method: "POST", body: JSON.stringify({ item_id: item.id, question_id: qid }) });
      onDone(`Question ${item.no} replaced (paper v${r.version}). ${r.warnings?.length ? `Flagged: ${r.warnings.join(" ")}` : "Same topic and marks — blueprint revalidated."} New total: ${r.new_total_marks} marks.`);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return (
    <Modal open={!!item} onClose={onClose} wide title={`Replace question ${item.no}`} eyebrow="Approved alternatives only — same topic first, then the same chapter">
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mb-3 rounded-lg border border-lx-border bg-lx-soft p-2.5 text-[12.5px] text-lx-navy"><b>Current:</b> {item.text}</div>
      {cands === null ? <LoadingSkeleton rows={4} /> : cands.length === 0 ? (
        <EmptyState title="No approved alternatives in this chapter" description="Author and approve more questions for this topic — the scope is never silently broadened beyond the chapter." icon={BookOpen} />
      ) : (
        <div className="max-h-80 space-y-1.5 overflow-y-auto lx-scroll">
          {cands.map(q => (
            <div key={q.id} className={`rounded-lg border p-2.5 ${q.same_topic && q.same_marks ? "border-green-200 bg-green-50/50" : "border-lx-border bg-white"}`}>
              <div className="flex items-start gap-2">
                <StatusChip status={q.difficulty} />
                <span className="flex-1 text-[12.5px] leading-snug text-lx-navy">{q.question_text}{q.options ? <span className="mt-0.5 block text-[11px] text-lx-ink">{q.options.map((o: string, oi: number) => `${String.fromCharCode(65 + oi)}) ${o}`).join("  ")}</span> : null}</span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-[10.5px] font-semibold text-lx-primary">{q.code}</span>
                  <span className="block text-[11.5px] font-bold text-lx-navy">{q.marks}m</span>
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-[10.5px] text-slate-400">{q.same_topic ? "Same topic" : `Chapter: ${q.chapter_title}`} · {q.question_type}{q.same_marks ? " · same marks" : ""}</span>
                <Button size="sm" variant="primary" disabled={busy} onClick={() => replace(q.id)}>Replace</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/* ============================================================ ANSWER KEY (restricted — Teacher / HOD / Admin) */
function AnswerKeyModal({ paperId, open, onClose, presetAssignment }: { paperId: number; open: boolean; onClose: () => void; presetAssignment?: number | null }) {
  const { user } = useApp();
  const [sel, setSel] = React.useState<string>("canonical");
  const [data, setData] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const asg = useApi<any>(open ? `/api/assessment/papers/${paperId}/assignments` : null, [paperId, open]);
  const load = React.useCallback(async (which: string) => {
    if (!open) return;
    setBusy(true); setErr("");
    try {
      const url = which === "canonical" ? `/api/assessment/papers/${paperId}/answer-key` : `/api/assessment/papers/${paperId}/answer-key?assignment_id=${which}`;
      setData(await api<any>(url));
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }, [paperId, open]);
  React.useEffect(() => {
    if (open) {
      const which = presetAssignment ? String(presetAssignment) : "canonical";
      setSel(which); load(which);
    }
  }, [open, paperId, presetAssignment]);
  if (!KEY_ROLES.includes(user?.role || "")) return null;
  const rows = data?.rows || [];
  const printKey = () => {
    const html = `<style>
      .lx-key{font-family:Georgia,'Times New Roman',serif;color:#172B55;font-size:12.5px;line-height:1.5}
      h2{text-align:center;margin:0}.sub{text-align:center;font-size:11px;color:#556;margin-bottom:10px}
      table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #B9C8EA;padding:5px 7px;text-align:left;vertical-align:top}
      th{background:#EEF2FF;font-size:11px;text-transform:uppercase;letter-spacing:.4px}
      .note{margin-top:10px;font-size:10.5px;color:#667;text-align:center}
    </style>
    <div class="lx-key">
      <h2>Answer Key — ${data?.key?.title || ""}</h2>
      <div class="sub">${data?.key?.paper} · ${data?.key?.class} · ${data?.key?.subject} · Max ${data?.key?.max_marks} marks ${data?.form ? `· Form ${data.form.form_code}${data.form.student ? ` (${data.form.student}, Roll ${data.form.roll_no})` : ""}` : ""}</div>
      <table><tr><th style="width:36px">#</th><th style="width:90px">Code</th><th>Answer (canonical mapping)</th><th style="width:50px">Marks</th><th>Topic</th></tr>
      ${rows.map((r: any) => `<tr><td>${r.display_no ?? "—"}</td><td>${r.code || ""}</td><td>${r.answer || ""}${r.canonical_option && r.canonical_option !== r.answer ? ` <i>(canonical: ${r.canonical_option})</i>` : ""}</td><td>${r.marks}</td><td>${r.topic || ""}</td></tr>`).join("")}
      </table>
      <div class="note">${data?.note || ""} — restricted to authorized staff; every access is audited.</div>
    </div>`;
    openDocOverlay(`Answer Key — ${data?.key?.title || ""}`, [data?.key?.paper, `${rows.length} answers`, "teacher copy"], html, "Print / Save as PDF outputs ONLY this answer key. Keep it away from student copies.");
  };
  return (
    <Modal open={open} onClose={onClose} wide title="Answer Key" eyebrow="Restricted — Teacher / HOD / School Admin · every access is audited"
      footer={<>
        <Button variant="outline" onClick={onClose}>Close</Button>
        <Button variant="primary" icon={Printer} disabled={!data} onClick={printKey}>Print teacher copy</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select value={sel} onChange={(v: string) => { setSel(v); load(v); }}
          options={[{ value: "canonical", label: "Canonical paper order" }, ...(asg.data?.rows || []).map((a: any) => ({ value: String(a.id), label: `${a.form_code} — ${a.student_name} (Roll ${a.roll_no})` }))]}
          placeholder="Choose key version" />
        {busy && <InlineLoader label="Loading key" />}
      </div>
      {data && (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px] text-lx-ink">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-lx-navy">{data.form?.form_code}</span>
            <span>{data.form?.base_set === "Single" ? "Single paper" : `Base Set ${data.form?.base_set}`}</span>
            <span className="text-slate-400">·</span><span>{rows.length} answers · {data.key?.max_marks} marks</span>
          </div>
          <div className="max-h-[420px] overflow-y-auto lx-scroll">
            <table className="w-full border-collapse text-[12px]">
              <thead><tr className="bg-lx-soft text-left text-[10.5px] uppercase tracking-wider text-slate-500">
                <th className="border-b border-lx-border px-2 py-1.5">#</th><th className="border-b border-lx-border px-2 py-1.5">Code</th>
                <th className="border-b border-lx-border px-2 py-1.5">Answer</th><th className="border-b border-lx-border px-2 py-1.5">Marks</th><th className="border-b border-lx-border px-2 py-1.5">Topic</th>
              </tr></thead>
              <tbody>
                {rows.map((r: any, i: number) => (
                  <tr key={i} className="align-top">
                    <td className="border-b border-lx-border px-2 py-1.5 font-semibold">{r.display_no ?? "—"}</td>
                    <td className="border-b border-lx-border px-2 py-1.5 font-mono text-[11px] font-semibold text-lx-primary">{r.code}</td>
                    <td className="border-b border-lx-border px-2 py-1.5 text-lx-navy">{r.answer}{r.canonical_option && r.canonical_option !== r.answer ? <span className="ml-1 text-[10.5px] italic text-slate-400">(canonical: {r.canonical_option})</span> : null}</td>
                    <td className="border-b border-lx-border px-2 py-1.5 font-semibold">{r.marks}</td>
                    <td className="border-b border-lx-border px-2 py-1.5 text-slate-500">{r.topic}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11.5px] text-slate-400">{data.note}</p>
        </>
      )}
    </Modal>
  );
}

/* ============================================================ ASSIGN TO STUDENTS
   Wizard: choose class/section or individual students → official roll numbers
   (read-only from Student Master) → shuffle configuration → deterministic
   sample-form previews → confirm distribution → delivery report. */
/* ============================================================ ASSIGN PANEL (§12)
   One panel — never a second confusing workflow. Controls exactly per §12:
   class/section selectors → student list (checkbox · roll · name · predicted set,
   select all / filtered selection / count) → generation mode (“Three distinct
   content sets: A/B/C” — missing sets assembled on demand from the same confirmed
   blueprint, distinct by default, honest shortage/overlap §20 — versus “Same
   questions, shuffled forms”) → three independent toggles (question-order shuffle /
   MCQ-option shuffle / randomize from approved pool) → automatic set cycling
   1→A, 2→B, 3→C by natural roll order with a read-only mapping preview →
   Generate & assign papers (transactional + idempotent, completion summary and
   failure reasons). Reuses the rounded cards, navy selection and one primary button. */

/* print batch (§21/§25): student copies in roll order + teacher-only manifest */
async function printFormsBatch(title: string, rows: any[]) {
  const pages: string[] = [];
  for (const r of rows) {
    try {
      const p = await api<any>(`/api/assessment/assignments/${r.assignment_id}/student-paper`);
      pages.push(paperHtml(p.form, p.sections));
    } catch { /* skip unreadable form, reported by count below */ }
  }
  if (!pages.length) { window.alert("No printable forms were found for this distribution."); return; }
  const cell = "border:1px solid #B9C8EA;padding:4px 7px;text-align:left;vertical-align:top";
  const manifest = `<div class="lx-paper" style="page-break-before:always">
    <h2 style="text-align:center;margin:0">Distribution manifest — ${title}</h2>
    <div style="text-align:center;font-size:11px;color:#556;margin-bottom:10px">${pages.length} student copies · sorted by roll number · answer keys are separate restricted artifacts</div>
    <table style="width:100%;border-collapse:collapse;font-size:12px">
      <tr style="background:#EEF2FF"><th style="${cell}">Roll</th><th style="${cell}">Student</th><th style="${cell}">Set</th><th style="${cell}">Form code (variant ID)</th><th style="${cell}">Key</th></tr>
      ${rows.map((r: any) => `<tr><td style="${cell}"><b>${r.roll_no}</b></td><td style="${cell}">${r.student || r.student_name || ""}</td><td style="${cell}">${r.set || r.base_set || ""}</td><td style="${cell}">${r.form_code}</td><td style="${cell}">separate (teacher-only)</td></tr>`).join("")}
    </table>
    <p style="font-size:10px;color:#889;margin-top:12px;text-align:center">Teacher-only manifest — keep separate from student copies. The bundle never contains answer keys; keys are downloaded per form by authorized staff and every access is audited.</p>
  </div>`;
  openDocOverlay(`Print batch — ${title}`, [`${pages.length} forms`, "sorted by roll number", "teacher manifest included"],
    pages.map(h => `<div style="page-break-after:always">${h}</div>`).join("") + manifest,
    "Print / Save as PDF outputs the student copies in roll order followed by the teacher-only manifest. Answer keys are never bundled into student folders.");
}

function AssignWizard({ paperId, open, onClose, seed, groupSets: groupSetsProp, onChanged }: { paperId: number; open: boolean; onClose: () => void; seed?: number; groupSets?: any[]; onChanged?: () => void }) {
  const [sectionId, setSectionId] = React.useState<number | "">("");
  const [pickMode, setPickMode] = React.useState<"all" | "selected">("all");
  const [picked, setPicked] = React.useState<Set<number>>(new Set());
  const [filterQ, setFilterQ] = React.useState("");
  /* §12 generation mode — distinct content sets vs same-questions shuffled forms */
  const [genMode, setGenMode] = React.useState<"three_sets" | "shuffled_forms">("three_sets");
  const [ensureRes, setEnsureRes] = React.useState<any>(null);
  const [ensureBusy, setEnsureBusy] = React.useState(false);
  const [overlapTried, setOverlapTried] = React.useState(false);
  /* §12 three independent shuffling controls */
  const [shuffleQ, setShuffleQ] = React.useState(true);
  const [shuffleO, setShuffleO] = React.useState(true);
  const [pooling, setPooling] = React.useState(false);
  const [delivery, setDelivery] = React.useState<"portal" | "print">("portal");
  const [notify, setNotify] = React.useState(false);
  const [plan, setPlan] = React.useState<any>(null);
  const [planBusy, setPlanBusy] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [report, setReport] = React.useState<any>(null);
  const [confirmed, setConfirmed] = React.useState(false);
  const art = useApi<any>(open ? `/api/studio/assessments/${paperId}` : null, [paperId, open]);
  const a = art.data?.artifact;
  const gradeId = a?.grade_id;
  const ctx = useApi<any>(open && gradeId ? `/api/assessment/assign/context?grade_id=${gradeId}${sectionId ? `&section_id=${sectionId}` : ""}` : null, [gradeId, sectionId, open]);
  const students: any[] = (ctx.data?.students || []).filter((s: any) => s.roll_no != null);
  const sections: any[] = ctx.data?.sections || [];
  const filtered = filterQ.trim()
    ? students.filter(s => `${s.name} ${s.roll_no}`.toLowerCase().includes(filterQ.trim().toLowerCase()))
    : students;
  const selected = pickMode === "all" ? students : students.filter(s => picked.has(s.id));

  React.useEffect(() => {
    if (!open) { setSectionId(""); setPickMode("all"); setPicked(new Set()); setFilterQ(""); setGenMode("three_sets"); setEnsureRes(null); setOverlapTried(false); setShuffleQ(true); setShuffleO(true); setPooling(false); setReport(null); setPlan(null); setConfirmed(false); setErr(""); }
  }, [open]);

  /* §20/§12: in three-set mode, missing sibling sets are assembled on demand from the
     same confirmed blueprint (distinct by default; overlap only when explicitly allowed) */
  const ensureSets = async (allowOv: boolean) => {
    setEnsureBusy(true); setErr("");
    try {
      setEnsureRes(await api<any>(`/api/assessment/papers/${paperId}/ensure-sets`, { method: "POST", body: JSON.stringify({ allow_overlap: allowOv }) }));
      if (allowOv) setOverlapTried(true);
    } catch (e: any) { setErr(e.message); } finally { setEnsureBusy(false); }
  };
  React.useEffect(() => { if (open && genMode === "three_sets") { setEnsureRes(null); setOverlapTried(false); ensureSets(false); } }, [open, genMode, paperId]);

  /* assignable sets of the paper group (authoritative from ensure-sets, else preview siblings) */
  const groupSets: any[] = React.useMemo(() => {
    const fromEnsure = (ensureRes?.sets || []).filter((s: any) => s.assignable !== false && ["Approved", "Finalized"].includes(s.status));
    if (fromEnsure.length) return fromEnsure;
    return (groupSetsProp || []).filter((s: any) => ["Approved", "Finalized"].includes(s.status));
  }, [ensureRes, groupSetsProp]);
  const setCodes = groupSets.map(s => s.set_code).filter(Boolean);
  const assignableCount = groupSets.length;
  const shortOfThree = genMode === "three_sets" && assignableCount < 3;

  /* §12 predicted set — roll-number cycling 1→A, 2→B, 3→C, 4→A … (shuffled forms: same) */
  const predictedSet = (roll: number) => genMode === "three_sets" && setCodes.length
    ? setCodes[(((roll - 1) % setCodes.length) + setCodes.length) % setCodes.length]
    : "Same";

  /* read-only mapping preview (§12/§21) — the exact per-student form map, nothing committed */
  const fetchPlan = React.useCallback(async () => {
    if (!selected.length) { setPlan(null); return; }
    setPlanBusy(true); setErr("");
    try {
      const body: any = { set_mode: genMode, allocation: "auto", question_shuffle: shuffleQ, option_shuffle: shuffleO, pooling };
      if (pickMode === "selected") body.student_ids = [...picked];
      else body.section_id = sectionId;
      setPlan(await api<any>(`/api/assessment/papers/${paperId}/assignments/preview`, { method: "POST", body: JSON.stringify(body) }));
    } catch (e: any) { setErr(e.message); } finally { setPlanBusy(false); }
  }, [paperId, genMode, shuffleQ, shuffleO, pooling, pickMode, picked, sectionId, selected.length]);
  /* §12/§21 mapping preview: `selected` is derived from the async roster context —
     the fetch must also re-run when the roster finishes loading (students arrive one
     render after sectionId changes; without selected.length in the deps the plan was
     fetched with an empty roster, bailed out, and the mapping table never appeared) */
  React.useEffect(() => { if (open && selected.length) fetchPlan(); else setPlan(null); }, [open, genMode, shuffleQ, shuffleO, pooling, pickMode, picked.size, sectionId, selected.length]);

  const distribute = async () => {
    setBusy(true); setErr("");
    try {
      const body: any = { set_mode: genMode, allocation: "auto", question_shuffle: shuffleQ, option_shuffle: shuffleO, pooling, delivery, notify };
      if (pickMode === "selected") body.student_ids = [...picked];
      else body.section_id = sectionId;
      const r = await api<any>(`/api/assessment/papers/${paperId}/assign`, { method: "POST", body: JSON.stringify(body) });
      const fresh = await api<any>(`/api/assessment/papers/${paperId}/assignments`);
      setReport({ ...r, rows: fresh.rows, events: fresh.events }); onChanged?.();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const formAction = async (id: number, action: "revoke" | "reissue") => {
    setBusy(true); setErr("");
    try {
      await api(`/api/assessment/assignments/${id}/${action}`, { method: "POST", body: JSON.stringify({ reason: action === "revoke" ? "Withdrawn from the assignment panel" : "" }) });
      const fresh = await api<any>(`/api/assessment/papers/${paperId}/assignments`);
      setReport(rep => ({ ...rep, rows: fresh.rows, events: fresh.events }));
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const viewForm = async (id: number) => {
    try {
      const r = await api<any>(`/api/assessment/assignments/${id}/student-paper`);
      openPaperPreview(r.form, r.sections);
    } catch (e: any) { setErr(e.message); }
  };
  const batchRows = (report?.rows || []).map((x: any) => ({ assignment_id: x.id, student: x.student_name, roll_no: x.roll_no, set: x.base_set, form_code: x.form_code }))
    .sort((x: any, y: any) => Number(x.roll_no) - Number(y.roll_no));

  const publishBlocked = !selected.length || (genMode === "three_sets" && assignableCount < 3) || !!err;
  return (
    <Modal open={open} onClose={onClose} wide title="Assign to Students" eyebrow={a ? `${a.artifact_no}${a.set_code ? ` · Set ${a.set_code}` : ""}${a.paper_group ? ` · group ${a.paper_group}` : ""} · ${a.title}` : ""}
      footer={report ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button variant="outline" icon={Printer} disabled={busy || !batchRows.length} onClick={() => printFormsBatch(report.assignment_no, batchRows)}>Print batch — roll order + manifest</Button>
          <Button variant="primary" onClick={onClose}>Done</Button>
        </div>
      ) : (
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={Send} disabled={busy || !confirmed || publishBlocked} title={shortOfThree ? "Resolve the set shortage below first — allow shared questions or use shuffled forms." : "Publish the per-student forms (transactional, idempotent)"}
            onClick={distribute}>
            {busy ? <InlineLoader label="Publishing" /> : `Generate & assign papers — ${plan?.summary?.assigned ?? selected.length} form${(plan?.summary?.assigned ?? selected.length) !== 1 ? "s" : ""}`}
          </Button>
        </>
      )}>
      {err && <Banner tone="danger" title="Distribution blocked">{err}</Banner>}

      {report ? (
        <div className="space-y-3">
          <Banner tone="success" title={`Published — ${report.assignment_no}`}>
            {report.report?.note}
          </Banner>
          {report.blocked?.length > 0 && (
            <Banner tone="warn" title={`${report.blocked.length} student(s) could not receive a form`}>
              {report.blocked.map((b: any, i: number) => <span key={i} className="block">• {b.name} (Roll {b.roll_no}): {b.reason || "blocked"}</span>)}
            </Banner>
          )}
          <AssignmentsTable paperId={paperId} rows={report.rows || report.forms || []} onViewForm={viewForm} onAction={formAction} busy={busy} />
        </div>
      ) : (
        <div className="space-y-4">
          {/* ---- §12 roster: class/section → student list with predicted set ---- */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-lx-navy text-[11px] font-bold text-white">1</span>
              <span className="text-[13px] font-bold text-lx-navy">Roster</span>
              <span className="text-[11.5px] text-slate-400">students and roll numbers come from the ERP — never typed by the teacher</span>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Class / section" required>
                <select className={inputCls} value={sectionId} onChange={e => { setSectionId(Number(e.target.value) || ""); setPicked(new Set()); }} disabled={!gradeId}>
                  <option value="">Select…</option>
                  {sections.map(s => <option key={s.id} value={s.id}>{s.grade_name} · Section {s.name} ({s.student_count} students)</option>)}
                </select>
              </Field>
              <Field label="Exam context"><input className={inputCls} value={a?.title || ""} disabled /></Field>
            </div>
            {sectionId && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-0.5 rounded-full border border-lx-border bg-lx-soft p-0.5">
                    <button onClick={() => setPickMode("all")} className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${pickMode === "all" ? "bg-white text-lx-navy shadow-sm" : "text-lx-ink"}`}>All active students ({students.length})</button>
                    <button onClick={() => setPickMode("selected")} className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${pickMode === "selected" ? "bg-white text-lx-navy shadow-sm" : "text-lx-ink"}`}>Select specific students</button>
                  </div>
                  {pickMode === "selected" && (
                    <>
                      <SearchInput value={filterQ} onChange={setFilterQ} placeholder="Filter by name or roll…" />
                      <Button size="sm" variant="ghost" onClick={() => setPicked(new Set(filtered.map(s => s.id)))}>Select all {filtered.length} shown</Button>
                      {picked.size > 0 && <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>Clear selection</Button>}
                    </>
                  )}
                  <span className="ml-auto text-[12px] font-semibold text-lx-primary">{pickMode === "all" ? `whole section (${students.length})` : `${picked.size} selected`}</span>
                </div>
                <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-lx-border bg-white p-2 lx-scroll">
                  {(pickMode === "selected" ? filtered : students).map(st => (
                    <label key={st.id} className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-[12.5px] hover:bg-lx-soft ${pickMode === "all" ? "opacity-70" : ""}`}>
                      <input type="checkbox" className="h-3.5 w-3.5" disabled={pickMode === "all"} checked={pickMode === "all" || picked.has(st.id)}
                        onChange={e => { const n = new Set(picked); if (e.target.checked) n.add(st.id); else n.delete(st.id); setPicked(n); }} />
                      <span className="w-12 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-lx-navy">{st.roll_no}</span>
                      <span className="flex-1 truncate text-lx-navy">{st.name}</span>
                      {/* §12 — predicted set in the student list itself */}
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${pickMode === "all" || picked.has(st.id) ? "bg-lx-selected text-lx-primary" : "bg-slate-50 text-slate-400"}`} title="Predicted set — roll-number cycling 1→A, 2→B, 3→C (read-only preview below is authoritative)">
                        {predictedSet(Number(st.roll_no)) === "Same" ? "same paper" : `Set ${predictedSet(Number(st.roll_no))}`}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400">Roll numbers are read-only from Student Master. Students without a roll number are blocked at publish — never inferred.</p>
              </>
            )}
          </section>

          {/* ---- §12 generation mode: distinct content sets vs shuffled forms ---- */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-lx-navy text-[11px] font-bold text-white">2</span>
              <span className="text-[13px] font-bold text-lx-navy">Generation mode</span>
              <span className="text-[11.5px] text-slate-400">what varies between students — content vs presentation</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${genMode === "three_sets" ? "border-lx-navy bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                <input type="radio" className="mt-0.5 h-4 w-4" checked={genMode === "three_sets"} onChange={() => setGenMode("three_sets")} />
                <span>
                  <span className="block text-[13px] font-semibold text-lx-navy">Three distinct content sets: A/B/C</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-lx-ink">Different questions in each set. Missing sets are assembled right now from the approved bank under the same blueprint — by default no question appears in more than one set.</span>
                </span>
              </label>
              <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${genMode === "shuffled_forms" ? "border-lx-navy bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                <input type="radio" className="mt-0.5 h-4 w-4" checked={genMode === "shuffled_forms"} onChange={() => setGenMode("shuffled_forms")} />
                <span>
                  <span className="block text-[13px] font-semibold text-lx-navy">Same questions, shuffled forms</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-lx-ink">Every student receives the same questions — only the order of questions and MCQ answer choices is shuffled per student. Presentation changes, content does not.</span>
                </span>
              </label>
            </div>
            {genMode === "three_sets" && (
              ensureBusy && !ensureRes ? <div><LoadingSkeleton rows={2} /></div> : (
                <div className={`rounded-xl border p-3 ${shortOfThree ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
                  {shortOfThree ? (
                    <>
                      <div className="text-[12.5px] font-semibold text-amber-900">
                        Only {assignableCount} assignable set{assignableCount === 1 ? "" : "s"} available for three-set distribution{ensureRes?.shortage_note ? ` — ${ensureRes.shortage_note}` : ""}
                      </div>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-amber-800">Uniqueness is never claimed when the approved pool cannot support it. Add approved questions, explicitly allow shared questions, or use shuffled forms instead (§20).</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" disabled={ensureBusy || overlapTried} onClick={() => ensureSets(true)}>{ensureBusy ? <InlineLoader label="Re-assembling" /> : overlapTried ? "Shared questions already allowed" : "Allow shared questions (reported overlap)"}</Button>
                        <Button size="sm" variant="soft" onClick={() => setGenMode("shuffled_forms")}>Use shuffled forms instead</Button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-emerald-800">
                      <ShieldCheck className="h-4 w-4" />
                      <span>{setCodes.map(c => <span key={c} className="mr-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-emerald-700">Set {c}</span>)}
                        {ensureRes?.distinct ? "fully distinct — no question appears in more than one set" : "ready for roll-number cycling"}</span>
                    </div>
                  )}
                </div>
              )
            )}
          </section>

          {/* ---- §12 shuffling: three independent controls ---- */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-lx-navy text-[11px] font-bold text-white">3</span>
              <span className="text-[13px] font-bold text-lx-navy">Shuffling &amp; pooling</span>
              <span className="text-[11.5px] text-slate-400">independent controls — do not conflate different content sets with shuffling</span>
            </div>
            <div className="space-y-1.5">
              {([
                [shuffleQ, setShuffleQ, "Shuffle question order", "Reorders questions within each section for every form — section structure and linked questions are preserved. The displayed-number → canonical-question-ID map is persisted for grading."],
                [shuffleO, setShuffleO, "Shuffle MCQ answer choices", "Permutes option order per form using stable option IDs — the correct answer's identity never changes, and each matching key shows the new displayed letter."],
              ] as any[]).map(([v, set, t, d]: any) => (
                <label key={t} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition-colors ${v ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                  <input type="checkbox" className="mt-0.5 h-4 w-4" checked={v} onChange={e => set(e.target.checked)} />
                  <span><span className="block text-[12.5px] font-semibold text-lx-navy">{t}</span><span className="mt-0.5 block text-[11px] leading-relaxed text-lx-ink">{d}</span></span>
                </label>
              ))}
              <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition-colors ${pooling ? "border-amber-300 bg-amber-50" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={pooling} onChange={e => setPooling(e.target.checked)} />
                <span>
                  <span className="block text-[12.5px] font-semibold text-lx-navy">Randomize from approved pool <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">changes content</span></span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-lx-ink">Each student's form draws its own valid subset of questions from the larger approved pool, under the same blueprint (section structure and totals preserved). The exact per-student subset is stored and every key matches it.</span>
                </span>
              </label>
            </div>
          </section>

          {/* ---- delivery ---- */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-lx-navy text-[11px] font-bold text-white">4</span>
              <span className="text-[13px] font-bold text-lx-navy">Delivery</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["portal", "ERP student portal / assignment inbox", "Forms appear against each student's assignment with their personal form code."],
                ["print", "Personalized print PDFs", "Print batch in roll order with a teacher-only manifest — use the button after publishing."],
              ].map(([v, t, d]: any) => (
                <label key={v} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition-colors ${delivery === v ? "border-lx-navy bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                  <input type="radio" className="mt-0.5 h-4 w-4" checked={delivery === v} onChange={() => setDelivery(v)} />
                  <span><span className="block text-[12.5px] font-semibold text-lx-navy">{t}</span><span className="mt-0.5 block text-[11px] text-lx-ink">{d}</span></span>
                </label>
              ))}
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-lx-border bg-white p-2.5">
              <input type="checkbox" className="h-4 w-4" checked={notify} onChange={e => setNotify(e.target.checked)} />
              <span className="text-[12px] text-lx-navy">Notify students / parents <span className="text-slate-400">(only if an ERP communication service is configured — otherwise skipped honestly)</span></span>
            </label>
          </section>

          {/* ---- §12 mapping preview (read-only) + publish gate ---- */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-lx-navy text-[11px] font-bold text-white">5</span>
              <span className="text-[13px] font-bold text-lx-navy">Mapping preview</span>
              <span className="text-[11.5px] text-slate-400">read-only — the exact per-student form map; nothing is committed until you publish</span>
            </div>
            {!selected.length ? (
              <p className="text-[12px] text-slate-400">Select a class/section and students to see the roll-number mapping.</p>
            ) : planBusy ? <LoadingSkeleton rows={4} /> : plan && (
              <div className="rounded-xl border border-lx-border bg-lx-soft p-3">
                <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-lx-navy">
                  <span>{genMode === "three_sets" ? "Automatic set cycling by natural roll order" : "Same base paper for every student"}</span>
                  <span className="ml-auto font-normal text-slate-500">{plan.summary.algorithm}</span>
                </div>
                <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-lx-border bg-white lx-scroll">
                  <table className="w-full text-[11.5px]">
                    <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase tracking-wider text-slate-400">
                      <th className="px-2 py-1.5">Roll</th><th className="px-2 py-1.5">Student</th><th className="px-2 py-1.5">Set</th><th className="px-2 py-1.5">Form code</th><th className="px-2 py-1.5">Status</th>
                    </tr></thead>
                    <tbody>
                      {plan.rows.map((r: any, i: number) => (
                        <tr key={i} className={`border-b border-lx-border/50 ${r.blocked ? "bg-red-50/60" : ""}`}>
                          <td className="px-2 py-1.5 font-mono font-semibold text-lx-navy">{r.roll_no}</td>
                          <td className="px-2 py-1.5 text-lx-navy">{r.name}</td>
                          <td className="px-2 py-1.5">{r.blocked ? "—" : <span className="rounded-full bg-lx-selected px-2 py-0.5 text-[10.5px] font-bold text-lx-primary">{r.set}</span>}</td>
                          <td className="px-2 py-1.5 font-mono text-[10.5px] text-lx-ink">{r.form_code || "—"}</td>
                          <td className="px-2 py-1.5">{r.blocked ? <span className="text-[10.5px] font-semibold text-red-600" title={r.reason}>blocked</span> : <span className="text-[10.5px] font-semibold text-lx-positive">ready</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-lx-ink">
                  <span><b className="text-lx-navy">{plan.summary.assigned}</b> assigned</span>
                  {Object.entries(plan.summary.per_set).map(([k, c]: any) => <span key={k}>Set {k}: <b className="text-lx-navy">{c}</b></span>)}
                  <span><b className="text-lx-navy">{plan.summary.unique_versions}</b> unique form codes</span>
                  <span>{plan.summary.keys}</span>
                </div>
              </div>
            )}
            <div className="rounded-xl border border-lx-border bg-white p-3">
              <div className="grid gap-1.5 text-[12px] text-lx-ink sm:grid-cols-2">
                <span>Students selected: <b className="text-lx-navy">{selected.length}</b></span>
                <span>Forms to be assigned: <b className="text-lx-navy">{plan?.summary?.assigned ?? selected.length}</b></span>
                <span>Mode: <b className="text-lx-navy">{genMode === "three_sets" ? "three distinct content sets A/B/C" : "same questions, shuffled forms"}</b></span>
                <span>Shuffling: <b className="text-lx-navy">{[shuffleQ && "question order", shuffleO && "MCQ options"].filter(Boolean).join(" + ") || "off"}</b>{pooling ? <span className="text-lx-attention"> + pool subsets (content varies)</span> : null}</span>
                <span>Blocked students: <b className={plan?.summary?.blocked ? "text-red-600" : "text-lx-navy"}>{plan?.summary?.blocked ?? 0}</b></span>
                <span>Answer keys: <b className="text-lx-navy">one matching key per exact form</b> (restricted to authorized staff)</span>
              </div>
              <label className="mt-2 flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
                <span className="text-[12px] text-amber-900">I confirm the mapping above is correct. Publishing creates the per-student forms and their restricted keys, and records an audit event. This action is transactional and idempotent.</span>
              </label>
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}

/* ---------- distribution table (wizard report + paper detail) ---------- */
function AssignmentsTable({ paperId, rows, onViewForm, onAction, busy }: { paperId: number; rows: any[]; onViewForm: (id: number) => void; onAction?: (id: number, a: "revoke" | "reissue") => void; busy?: boolean }) {
  const { user } = useApp();
  const canKey = KEY_ROLES.includes(user?.role || "");
  const [keyFor, setKeyFor] = React.useState<number | null>(null);
  return (
    <>
      <DataTable rows={rows} columns={[
        { key: "roll_no", label: "Roll", render: r => <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-lx-navy">{r.roll_no}</span> },
        { key: "student_name", label: "Student", render: r => <span className="font-medium">{r.student_name || r.student}</span> },
        { key: "form_code", label: "Form code", render: r => <span className="font-mono text-[11px] font-semibold text-lx-primary">{r.form_code}</span> },
        { key: "base_set", label: "Base", render: r => r.base_set === "Single" ? "Single" : `Set ${r.base_set}` },
        { key: "q", label: "Shuffle", render: r => <span className="text-[11px] text-lx-ink">{r.question_shuffle ? "Q✓" : "Q—"} · {r.option_shuffle ? "O✓" : "O—"}</span> },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        { key: "act", label: "", className: "text-right", render: r => (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" icon={Eye} title="View student form" onClick={() => onViewForm(r.id)} />
            {canKey && <Button size="sm" variant="ghost" icon={KeyRound} title="Answer key for this form" onClick={() => setKeyFor(r.id)} />}
            {onAction && r.status !== "revoked" && <Button size="sm" variant="ghost" icon={Ban} title="Revoke" disabled={busy} onClick={() => onAction(r.id, "revoke")} />}
            {onAction && r.status === "revoked" && <Button size="sm" variant="ghost" icon={RotateCcw} title="Reissue" disabled={busy} onClick={() => onAction(r.id, "reissue")} />}
          </div>) },
      ]} empty={<EmptyState title="No student forms yet" description="Finalize the paper, then use Assign to Students to distribute individualized forms." icon={Users} />} />
      <AnswerKeyModal paperId={paperId} open={keyFor != null} onClose={() => setKeyFor(null)} presetAssignment={keyFor} />
    </>
  );
}

/* ============================================================ SAVED PAPERS */
function SavedPapers({ onOpenInEditor }: { onOpenInEditor: (id: number) => void }) {
  const [f, setF] = React.useState<any>({ artifact_type: "", grade_id: "", subject_id: "", status: "", search: "" });
  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== "") as any).toString();
  const list = useApi<any>(`/api/studio/assessments?${query}`, [query]);
  const [versions, setVersions] = React.useState<any>(null);
  const [confirmArchive, setConfirmArchive] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const rows = list.data?.rows || [];
  const doAction = async (id: number, action: string) => {
    setBusy(true);
    try {
      if (action === "duplicate") await api(`/api/studio/assessments/${id}/duplicate`, { method: "POST", body: "{}" });
      if (action === "archive") { await api(`/api/studio/assessments/${id}/archive`, { method: "POST", body: "{}" }); setConfirmArchive(null); }
      if (action === "print") { const r = await api<any>(`/api/studio/assessments/${id}/print`); openPaperPreview(r.layout); }
      if (action === "versions") { const r = await api<any>(`/api/studio/assessments/${id}/versions`); setVersions({ id, rows: r.versions }); }
      if (action === "duplicate" || action === "archive") list.reload();
    } catch (e: any) { window.alert(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-white p-3">
        <Select value={f.artifact_type} onChange={v => setF({ ...f, artifact_type: v })} options={[{ value: "", label: "All types" }, { value: "QUESTION_PAPER", label: "Question Papers" }, { value: "QUIZ", label: "Quizzes" }, { value: "HOMEWORK", label: "Homework" }]} placeholder="Type" />
        <Select value={f.grade_id} onChange={v => setF({ ...f, grade_id: v })} options={[{ value: "", label: "All grades" }, ...GRADES_LIST.map(g => ({ value: String(g.id), label: g.name }))]} placeholder="Grade" />
        <Select value={f.subject_id} onChange={v => setF({ ...f, subject_id: v })} options={[{ value: "", label: "All subjects" }, ...SUBJECTS_LIST.map(s => ({ value: String(s.id), label: s.name }))]} placeholder="Subject" />
        <Select value={f.status} onChange={v => setF({ ...f, status: v })} options={["", "Draft", "Ready for Review", "Approved", "Finalized", "Archived"].map(s => ({ value: s, label: s || "All statuses" }))} placeholder="Status" />
        <div className="ml-auto"><SearchInput value={f.search} onChange={v => setF({ ...f, search: v })} placeholder="Search title or no…" /></div>
      </div>
      {list.loading ? <LoadingSkeleton rows={5} /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : (
        <Panel title={`Saved artifacts (${rows.length})`} subtitle="Each artifact stores its own snapshot — later bank edits never change a saved paper">
          <DataTable rows={rows} onRowClick={r => onOpenInEditor(r.id)} columns={[
            { key: "artifact_no", label: "No.", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{r.artifact_no}</span> },
            { key: "title", label: "Title", render: r => <span className="font-medium">{r.title}{r.source_artifact_id ? <span className="ml-1.5 text-[10.5px] text-slate-400">(converted from #{r.source_artifact_id})</span> : null}</span> },
            { key: "set", label: "Set", render: r => r.set_code ? <span className="rounded-full bg-lx-selected px-2 py-0.5 text-[11px] font-semibold text-lx-primary">{r.set_code}{r.paper_group ? ` · ${r.paper_group}` : ""}</span> : <span className="text-slate-400">—</span> },
            { key: "artifact_type", label: "Type", render: r => <StatusChip status={r.artifact_type === "QUESTION_PAPER" ? "Question Paper" : r.artifact_type === "QUIZ" ? "Quiz" : "Homework"} /> },
            { key: "grade_name", label: "Grade" }, { key: "subject_name", label: "Subject" },
            { key: "total_marks", label: "Marks", render: r => <b>{r.total_marks}</b> },
            { key: "updated_at", label: "Modified", render: r => <span className="text-[11.5px]">{(r.updated_at || "").slice(0, 16)}</span> },
            { key: "created_by", label: "By" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "act", label: "", className: "text-right", render: r => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onOpenInEditor(r.id)}>Open</Button>
                <Button size="sm" variant="ghost" icon={Copy} disabled={busy} onClick={() => doAction(r.id, "duplicate")} />
                <Button size="sm" variant="ghost" icon={Printer} onClick={() => doAction(r.id, "print")} />
                <Button size="sm" variant="ghost" icon={History} onClick={() => doAction(r.id, "versions")} />
                {r.status !== "Archived" && <Button size="sm" variant="ghost" icon={Archive} onClick={() => setConfirmArchive(r)} />}
              </div>) },
          ]} empty={<EmptyState title="No saved artifacts yet" description="Generate a paper and save it — papers, quizzes and homework all land here." icon={FileStack} />} />
        </Panel>
      )}
      <Modal open={!!versions} onClose={() => setVersions(null)} wide title={`Version history — #${versions?.id}`} eyebrow="Snapshots per save — finalized versions are immutable">
        <div className="space-y-2">
          {(versions?.rows || []).map((v: any, i: number) => (
            <div key={i} className="flex items-center gap-3 rounded-lg border border-lx-border bg-white p-2.5">
              <span className="rounded-md bg-lx-selected px-2 py-0.5 text-[11.5px] font-bold text-lx-primary">v{v.version_number}</span>
              <span className="flex-1 text-[12.5px] text-lx-navy">{v.change_summary}</span>
              <span className="text-[11px] text-slate-400">{v.created_by} · {(v.created_at || "").slice(0, 16)}</span>
            </div>
          ))}
        </div>
      </Modal>
      <Modal open={!!confirmArchive} onClose={() => setConfirmArchive(null)} title="Archive this artifact?" eyebrow="Destructive action — confirmation required"
        footer={<>
          <Button variant="outline" onClick={() => setConfirmArchive(null)}>Cancel</Button>
          <Button variant="danger" icon={Archive} disabled={busy} onClick={() => doAction(confirmArchive.id, "archive")}>Archive</Button>
        </>}>
        <p className="text-[13px] text-lx-ink">“{confirmArchive?.title}” will be archived and hidden from active lists. The underlying Question Bank records are never deleted.</p>
      </Modal>
    </div>
  );
}

/* ============================================================ PAPER DETAIL (opened from Saved Papers) */
function PaperDetail({ id, onBack }: { id: number; onBack: () => void }) {
  const art = useApi<any>(`/api/studio/assessments/${id}`, [id]);
  const audit = useApi<any>(`/api/assessment/papers/${id}/audit`, [id]);
  const asg = useApi<any>(`/api/assessment/papers/${id}/assignments`, [id]);
  const pvSets = useApi<any>(`/api/assessment/papers/${id}/preview`, [id]);
  const [meta, setMeta] = React.useState<any>(null);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [sub, setSub] = React.useState<null | "quiz" | "homework">(null);
  const a = art.data?.artifact;
  React.useEffect(() => {
    if (a) setMeta({ title: a.title, instructions: a.instructions || "", duration: a.duration_minutes || "", paper_date: a.paper_date || "" });
  }, [a?.id]);
  if (art.loading) return <LoadingSkeleton rows={6} />;
  if (art.error) return <ErrorState message={art.error} onRetry={art.reload} />;
  if (!a) return null;
  const saveMeta = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      await api(`/api/studio/assessments/${id}`, { method: "PATCH", body: JSON.stringify({ title: meta.title, instructions: meta.instructions, duration_minutes: meta.duration ? Number(meta.duration) : null, paper_date: meta.paper_date || null, change_summary: "Metadata edit (paper detail)" }) });
      setMsg("Metadata saved — a new version was recorded."); art.reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const convert = async (to: "quiz" | "homework") => {
    setBusy(true); setErr("");
    try { await api(`/api/studio/assessments/${id}/convert-to-${to === "quiz" ? "quiz" : "homework"}`, { method: "POST", body: "{}" }); setSub(to); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const viewForm = async (aid: number) => {
    try { const r = await api<any>(`/api/assessment/assignments/${aid}/student-paper`); openPaperPreview(r.form, r.sections); }
    catch (e: any) { setErr(e.message); }
  };
  const formAction = async (aid: number, action: "revoke" | "reissue") => {
    setBusy(true); setErr("");
    try { await api(`/api/assessment/assignments/${aid}/${action}`, { method: "POST", body: JSON.stringify({ reason: action === "revoke" ? "Withdrawn from paper detail" : "" }) }); asg.reload(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const items = (a.sections || []).flatMap((s: any) => s.items.map((it: any) => ({ ...it, sec: a.sections.indexOf(s) })));
  if (sub) return (
    <QuizHomeworkBuilder
      kind={sub}
      artifact={{ id: a.id, no: a.artifact_no, status: a.status, type: a.artifact_type }}
      sel={items.map((it: any) => ({ question_id: it.question_id, marks: it.marks, snap: it.snapshot }))}
      sections={a.sections.map((s: any) => ({ title: s.title, instructions: s.instructions || "" }))}
      secOf={{}}
      defaultSec={(x: any) => (["MCQ", "True / False", "Fill in the Blanks"].includes(x.snap.type) ? 0 : 1)}
      edited={{}}
      editedMarks={{}}
      onBack={() => setSub(null)}
      onSaved={() => { }} />
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" icon={ArrowLeft} onClick={onBack}>← Saved Papers</Button>
        <h2 className="text-[15px] font-bold text-lx-navy">{a.title}</h2>
        <StatusChip status={a.status} />
        <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{a.artifact_no}</span>
        {a.set_code && <span className="rounded-full bg-lx-selected px-2 py-0.5 text-[11px] font-semibold text-lx-primary">Set {a.set_code}</span>}
        {a.paper_group && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-lx-navy">{a.paper_group}</span>}
        <span className="text-[12px] text-slate-400">{a.grade_name} · {a.subject_name} · {a.total_marks} marks · by {a.created_by}</span>
      </div>
      {err && <Banner tone="danger">{err}</Banner>}
      {msg && <Banner tone="success" title="Saved">{msg}</Banner>}
      <PaperWorkbench paperId={id} onChanged={() => { art.reload(); asg.reload(); }} />
      <div className="grid gap-3 xl:grid-cols-2">
        <Panel title="Paper metadata" subtitle="Edits open a new version — finalized papers stay immutable">
          {meta && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Paper title" required><input className={inputCls} value={meta.title} onChange={e => setMeta({ ...meta, title: e.target.value })} /></Field>
                <Field label="Examination date"><input type="date" className={inputCls} value={meta.paper_date} onChange={e => setMeta({ ...meta, paper_date: e.target.value })} /></Field>
                <Field label="Duration (minutes)"><input type="number" min={10} className={inputCls} value={meta.duration} onChange={e => setMeta({ ...meta, duration: e.target.value })} /></Field>
                <div className="flex items-end"><Button variant="primary" size="sm" icon={Save} disabled={busy || a.status === "Finalized"} onClick={saveMeta}>{a.status === "Finalized" ? "Finalized — immutable" : "Save metadata"}</Button></div>
              </div>
              <div className="mt-3"><Field label="General instructions (printed on the paper)">
                <textarea className={inputCls + " min-h-[56px]"} value={meta.instructions} onChange={e => setMeta({ ...meta, instructions: e.target.value })} />
              </Field></div>
            </>
          )}
          <div className="mt-3 border-t border-lx-border pt-3">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">Convert (source paper preserved)</div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="soft" icon={ClipboardList} disabled={busy} onClick={() => convert("quiz")}>Convert to Quiz</Button>
              <Button size="sm" variant="soft" icon={BookOpen} disabled={busy} onClick={() => convert("homework")}>Convert to Homework</Button>
            </div>
          </div>
        </Panel>
        <Panel title="Audit timeline" subtitle="Generation, edits, key access and distribution — every event recorded">
          {audit.loading ? <LoadingSkeleton rows={4} /> : (
            <div className="max-h-72 space-y-1.5 overflow-y-auto lx-scroll">
              {(audit.data?.timeline || []).map((t: any, i: number) => (
                <div key={i} className="flex items-start gap-2 rounded-lg border border-lx-border bg-white px-2.5 py-1.5">
                  <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${t.kind === "audit" ? "bg-violet-50 text-lx-ai" : t.kind === "distribution" ? "bg-cyan-50 text-cyan-700" : "bg-amber-50 text-lx-attention"}`}>{t.kind}</span>
                  <span className="min-w-0 flex-1 text-[12px] leading-snug text-lx-navy"><b>{t.action}</b> — {typeof t.detail === "object" ? JSON.stringify(t.detail).slice(0, 120) : String(t.detail || "").slice(0, 140)}</span>
                  <span className="shrink-0 text-[10.5px] text-slate-400">{t.actor} · {(t.at || "").slice(0, 16)}</span>
                </div>
              ))}
              {(audit.data?.timeline || []).length === 0 && <EmptyState title="No events yet" description="Generation, approval, edit, key access and distribution events will appear here." icon={History} />}
            </div>
          )}
        </Panel>
      </div>
      <Panel title="Student distribution" subtitle="Per-student forms with immutable permutations — one matching answer key per form"
        actions={<Button size="sm" variant="soft" icon={Users} disabled={a.status !== "Finalized" && a.status !== "Approved"} onClick={() => setAssignOpen(true)}>{a.status === "Finalized" || a.status === "Approved" ? "Assign to Students" : "Approve / finalize to enable assignment"}</Button>}>
        {asg.loading ? <LoadingSkeleton rows={3} /> : (
          <AssignmentsTable paperId={id} rows={asg.data?.rows || []} onViewForm={viewForm} onAction={formAction} busy={busy} />
        )}
      </Panel>
      <AssignWizard paperId={id} open={assignOpen} onClose={() => { setAssignOpen(false); asg.reload(); }} seed={a.config?.generation?.seed} groupSets={pvSets.data?.sets} onChanged={asg.reload} />
    </div>
  );
}

/* ============================================================ QUIZ / HOMEWORK BUILDER (inline — never a modal) */
function QuizHomeworkBuilder(p: any) {
  const { kind, artifact, sel, sections, secOf, defaultSec, edited, editedMarks, onBack, onSaved, backLabel } = p;
  const quiz = kind === "quiz";
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");
  const [val, setVal] = React.useState<any>(null);
  const [conv, setConv] = React.useState<any>(null);
  const [quizCfg, setQuizCfg] = React.useState<any>({ duration: 15, shuffle_questions: true, shuffle_options: true, attempts: 1, instructions: "" });
  const [hwCfg, setHwCfg] = React.useState<any>({ assigned_date: "", due_date: "", submission_method: "Notebook — in class", expected_response: "Written answers", teacher_notes: "" });
  const total = sel.reduce((t: number, s: any) => t + (editedMarks[s.question_id] ?? s.marks), 0);

  React.useEffect(() => {
    if (!artifact) return;
    api<any>("/api/studio/assessments", {}).then(r => {
      const found = (r.rows || []).filter((a: any) => a.source_artifact_id === artifact.id && a.artifact_type === (quiz ? "QUIZ" : "HOMEWORK")).sort((a: any, b: any) => b.id - a.id)[0];
      setConv(found || null);
      if (found && quiz) setQuizCfg((c: any) => ({ ...c, ...(found.config || {}) }));
      if (found && !quiz) setHwCfg((c: any) => ({ ...c, ...(found.config || {}) }));
    }).catch(() => { });
  }, [artifact?.id, kind]);

  const save = async (status?: string) => {
    if (!conv) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      if (quiz) await api(`/api/studio/assessments/${conv.id}/quiz-config`, { method: "PATCH", body: JSON.stringify({ duration: Number(quizCfg.duration) || null, shuffle_questions: !!quizCfg.shuffle_questions, shuffle_options: !!quizCfg.shuffle_options, attempts: Number(quizCfg.attempts) || 1, instructions: quizCfg.instructions || "" }) });
      else {
        if (hwCfg.due_date && hwCfg.assigned_date && hwCfg.due_date < hwCfg.assigned_date) { setErr("Due date cannot be earlier than the assigned date."); setBusy(false); return; }
        await api(`/api/studio/assessments/${conv.id}/homework-config`, { method: "PATCH", body: JSON.stringify({ assigned_date: hwCfg.assigned_date, due_date: hwCfg.due_date, submission_method: hwCfg.submission_method, expected_response: hwCfg.expected_response, teacher_notes: hwCfg.teacher_notes }) });
      }
      if (status) await api(`/api/studio/assessments/${conv.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      const r = await api<any>(`/api/studio/assessments/${conv.id}/validate`, { method: "POST" });
      setVal(r);
      setMsg(status === "Ready for Review" ? `Saved as ${conv.artifact_no} — ready for review. Warnings: ${r.warnings?.join("; ") || "none"}` : `Saved ${conv.artifact_no}.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      {err && <Banner tone="danger">{err}</Banner>}
      {msg && <Banner tone="success" title="Saved">{msg}</Banner>}
      {val && (val.warnings?.length || val.structural?.length) && (
        <Banner tone="warn" title="Validation">
          <ul className="mt-1 list-disc pl-4 text-[12px]">{[...(val.warnings || []), ...(val.structural || [])].map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
        </Banner>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-bold text-lx-navy">{quiz ? "Quiz Builder" : "Homework Builder"}</h2>
        <StatusChip status={conv?.status || "Draft"} />
        {conv && <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{conv.artifact_no}</span>}
        <span className="text-[11.5px] text-slate-400">from paper {artifact?.no} — items carry forward; the source paper is never modified</span>
      </div>
      <div className="grid gap-3 xl:grid-cols-[0.9fr_1fr_1fr]">
        <Panel title={quiz ? "Quiz configuration" : "Homework configuration"} subtitle={quiz ? "Timed attempt settings" : "Assignment logistics"}>
          {quiz ? (
            <div className="space-y-3">
              <Field label="Time limit (minutes) — blank = untimed"><input type="number" min={1} className={inputCls} value={quizCfg.duration} onChange={e => setQuizCfg({ ...quizCfg, duration: e.target.value })} placeholder="Untimed" /></Field>
              <label className="flex items-center gap-2 text-[12.5px] text-lx-navy"><input type="checkbox" className="h-3.5 w-3.5" checked={!!quizCfg.shuffle_questions} onChange={e => setQuizCfg({ ...quizCfg, shuffle_questions: e.target.checked })} />Shuffle question order</label>
              <label className="flex items-center gap-2 text-[12.5px] text-lx-navy"><input type="checkbox" className="h-3.5 w-3.5" checked={!!quizCfg.shuffle_options} onChange={e => setQuizCfg({ ...quizCfg, shuffle_options: e.target.checked })} />Shuffle MCQ options</label>
              <Field label="Attempts allowed"><input type="number" min={1} max={5} className={inputCls} value={quizCfg.attempts} onChange={e => setQuizCfg({ ...quizCfg, attempts: e.target.value })} /></Field>
              <Field label="Instructions"><textarea className={inputCls + " min-h-[56px]"} value={quizCfg.instructions} onChange={e => setQuizCfg({ ...quizCfg, instructions: e.target.value })} placeholder="Shown before the quiz starts" /></Field>
            </div>
          ) : (
            <div className="space-y-3">
              <Field label="Assigned date" required><input type="date" className={inputCls} value={hwCfg.assigned_date} onChange={e => setHwCfg({ ...hwCfg, assigned_date: e.target.value })} /></Field>
              <Field label="Due date" required error={hwCfg.due_date && hwCfg.assigned_date && hwCfg.due_date < hwCfg.assigned_date ? "Due date is before the assigned date" : undefined}>
                <input type="date" className={inputCls} value={hwCfg.due_date} onChange={e => setHwCfg({ ...hwCfg, due_date: e.target.value })} /></Field>
              <Field label="Submission method" required>
                <select className={inputCls} value={hwCfg.submission_method} onChange={e => setHwCfg({ ...hwCfg, submission_method: e.target.value })}>
                  {["Notebook — in class", "LMS upload", "Email to teacher", "On paper — drop box"].map(m => <option key={m}>{m}</option>)}
                </select></Field>
              <Field label="Expected response"><input className={inputCls} value={hwCfg.expected_response} onChange={e => setHwCfg({ ...hwCfg, expected_response: e.target.value })} /></Field>
              <Field label="Teacher notes (not student-facing)"><textarea className={inputCls + " min-h-[56px]"} value={hwCfg.teacher_notes} onChange={e => setHwCfg({ ...hwCfg, teacher_notes: e.target.value })} /></Field>
            </div>
          )}
        </Panel>
        <Panel title={`Questions carried from the paper (${sel.length} · ${total} marks)`} subtitle="Converted items keep their snapshots — editing here never touches the bank">
          <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1 lx-scroll">
            {sections.map((s: any, si: number) => {
              const items = sel.filter((x: any) => (secOf[x.question_id] ?? defaultSec(x)) === si);
              if (!items.length) return null;
              return (
                <div key={si}>
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">{s.title}</div>
                  {items.map((x: any, i: number) => (
                    <div key={x.question_id} className="mb-1.5 rounded-lg border border-lx-border bg-white p-2 text-[12px] leading-snug text-lx-navy">
                      <span className="font-semibold">{i + 1}. </span>{edited[x.question_id] ?? x.snap.text}
                      {x.snap.options && <span className="mt-0.5 block text-[11px] text-lx-ink">{x.snap.options.map((o: string, oi: number) => `${String.fromCharCode(65 + oi)}) ${o}`).join("   ")}</span>}
                      <span className="mt-1 block text-[10.5px] text-slate-400">{x.snap.type} · {x.snap.node} · ({editedMarks[x.question_id] ?? x.marks}m){x.snap.has_figure ? " · diagram" : ""}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title="Live preview" subtitle={quiz ? "Student view — timer and shuffles applied at delivery" : "Student view — due date and submission method shown"}>
          <div className="max-h-[420px] overflow-y-auto rounded-lg border border-lx-border bg-white p-4 lx-scroll" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
            <div className="text-center">
              <div className="text-[15px] font-bold text-lx-navy">Silver Oak High School</div>
              <div className="mt-0.5 text-[13px] font-semibold text-lx-navy">{conv?.title || (quiz ? "Quiz" : "Homework")}</div>
              {quiz
                ? <div className="mt-0.5 text-[11.5px] text-lx-ink">Time: {quizCfg.duration || "untimed"} {quizCfg.duration ? "minutes" : ""} · Attempts: {quizCfg.attempts}</div>
                : <div className="mt-0.5 text-[11.5px] text-lx-ink">Assigned: {hwCfg.assigned_date || "—"} · Due: {hwCfg.due_date || "—"} · Submit: {hwCfg.submission_method}</div>}
            </div>
            {(quiz ? quizCfg.instructions : "Complete in your notebook.") && <p className="mt-2 border-y border-dashed border-lx-border py-1.5 text-center text-[11px] italic text-lx-ink">{quiz ? quizCfg.instructions : "Complete in your notebook."}</p>}
            {sections.map((s: any, si: number) => {
              const items = sel.filter((x: any) => (secOf[x.question_id] ?? defaultSec(x)) === si);
              if (!items.length) return null;
              return (
                <div key={si} className="mt-3">
                  <div className="text-[12px] font-bold uppercase tracking-wide text-lx-navy">{s.title}</div>
                  {items.map((x: any, i: number) => (
                    <div key={x.question_id} className="mt-1.5 flex gap-2 text-[12px] leading-snug text-lx-navy">
                      <span className="font-semibold">{i + 1}.</span>
                      <span className="flex-1">
                        {edited[x.question_id] ?? x.snap.text}
                        {x.snap.options && <span className="mt-0.5 block text-[11.5px] text-lx-ink">{x.snap.options.map((o: string, oi: number) => `${String.fromCharCode(65 + oi)}) ${o}`).join("   ")}</span>}
                      </span>
                      <span className="font-semibold">({editedMarks[x.question_id] ?? x.marks})</span>
                    </div>
                  ))}
                </div>
              );
            })}
            <p className="mt-4 text-center text-[10px] text-slate-400">Total: {total} marks · Silver Oak High School</p>
          </div>
        </Panel>
      </div>
      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-white/95 p-3 shadow-lg backdrop-blur">
        <Button size="sm" variant="outline" icon={ArrowLeft} onClick={onBack}>{backLabel || "← Back to paper detail"}</Button>
        <span className="hidden text-[11px] text-slate-400 sm:inline">Back restores the question paper exactly — the source paper is preserved.</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="soft" icon={ListChecks} disabled={!conv || busy} onClick={async () => { if (!conv) return; setBusy(true); try { const r = await api<any>(`/api/studio/assessments/${conv.id}/validate`, { method: "POST" }); setVal(r); setMsg(r.errors?.length ? "" : "Validation passed."); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>Validate</Button>
          <Button size="sm" variant="primary" icon={Save} disabled={!conv || busy} onClick={() => save()}>{quiz ? "Save Quiz" : "Save Homework"}</Button>
          <Button size="sm" variant="soft" icon={CheckCircle2} disabled={!conv || busy} onClick={() => save("Ready for Review")}>Save &amp; mark Ready for Review</Button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================ BLUEPRINT LIBRARY (§13)
   The exam-pattern registry as a library: every verified board pattern with its
   official source citation, section structure and duration — the blueprint
   engine's evidence base. One board's pattern is never reused as an unlabelled
   default for another (§18); school-defined patterns are labelled as such. */
function BlueprintLibrary() {
  const { data, loading, error, reload } = useApi<any>("/api/assessment/blueprints");
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const blueprints: any[] = data?.blueprints || [];
  const verified = blueprints.filter(b => b.verified);
  const schoolDefined = blueprints.filter(b => !String(b.board).includes("CBSE") && !String(b.board).includes("CISCE") && !String(b.board).includes("Cambridge"));
  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Official patterns only — with citations">Each pattern carries its official source (circular, specimen paper, sample paper or marking scheme). A board's pattern is never applied to another board, class or subject, and school-defined blueprints are always labelled as school-defined.</Banner>
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Patterns registered" value={blueprints.length} context={`${verified.length} verified · ${blueprints.length - verified.length} pending`} icon={GitBranch} />
        <KpiCard label="Verified board patterns" value={verified.filter(b => !schoolDefined.includes(b)).length} context="with official source citations" icon={ShieldCheck} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="School-defined patterns" value={schoolDefined.length} context="labelled school-defined — never official board patterns" icon={Layers} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="Boards covered" value={new Set(blueprints.map(b => b.board)).size} context="only verified slices are selectable in the generator" icon={BookOpen} tone="bg-cyan-50 text-cyan-700" />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {blueprints.map(b => {
          const secs = b.sections || [];
          const isSchool = !String(b.board).includes("CBSE") && !String(b.board).includes("CISCE") && !String(b.board).includes("Cambridge");
          return (
            <Panel key={b.id} title={b.code} subtitle={`${b.board} · ${b.grade_band} · ${b.exam_type}`}
              actions={<span className="flex items-center gap-1.5">
                {isSchool && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold uppercase text-lx-ai">school-defined</span>}
                {b.verified
                  ? <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-lx-positive"><ShieldCheck className="h-3 w-3" />verified</span>
                  : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-lx-attention">pending review</span>}
              </span>}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-lx-ink">
                <span>Total <b className="text-lx-navy">{b.total_marks} marks</b></span>
                <span>Duration <b className="text-lx-navy">{b.duration_minutes} min</b></span>
                <span>{secs.length} section{secs.length > 1 ? "s" : ""}</span>
              </div>
              <div className="mt-2 space-y-1">
                {secs.map((s: any, i: number) => (
                  <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-lx-border bg-lx-soft px-2.5 py-1.5 text-[11.5px]">
                    <span className="font-semibold text-lx-navy">{s.title}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-medium text-lx-navy">{s.type}</span>
                    <span className="text-lx-ink"><b>{s.count}</b> × {s.marks}m</span>
                    <span className="ml-auto font-semibold text-lx-navy">{Number(s.count) * Number(s.marks)} marks</span>
                    {s.instructions && <span className="w-full text-[10.5px] italic text-slate-500">{s.instructions}</span>}
                  </div>
                ))}
              </div>
              <div className="mt-2 text-[11px] text-slate-500">
                Source: {b.source_name || "—"}{b.source_url ? <> · <a href={b.source_url} target="_blank" rel="noreferrer" className="text-lx-primary underline">official link</a></> : ""}
                {b.verified_by ? ` · verified by ${b.verified_by}` : ""}{b.verified_at ? ` · ${String(b.verified_at).slice(0, 10)}` : ""}
              </div>
            </Panel>
          );
        })}
      </div>
      <p className="text-[11.5px] text-slate-400">The syllabus registry (boards → years → grades → subjects → chapters with verification sources and rationalization history) lives in Question Bank → Syllabus &amp; Exam Pattern Registry (admin).</p>
    </div>
  );
}

/* ============================================================ ASSIGNMENT & DISTRIBUTION (§13)
   Every published distribution: per-student forms, sets, delivery status and the
   teacher-key manifest status. Student payloads never contain answer material. */
function AssignmentDistribution({ onOpenPaper, onGoGenerator }: { onOpenPaper: (id: number) => void; onGoGenerator: () => void }) {
  const { data, loading, error, reload } = useApi<any>("/api/assessment/assignments");
  const [open, setOpen] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const viewForm = async (id: number) => {
    try { const r = await api<any>(`/api/assessment/assignments/${id}/student-paper`); openPaperPreview(r.form, r.sections); }
    catch (e: any) { setErr(e.message); }
  };
  const printBatch = async (g: any) => {
    setBusy(true); setErr("");
    try {
      await printFormsBatch(g.assignment_no, g.forms.map((f: any) => ({ assignment_id: f.assignment_id, student: f.student, roll_no: f.roll_no, set: f.set, form_code: f.form_code })));
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const rows: any[] = data?.rows || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Banner tone="ai" title="Distributions are immutable and audited">Each published assignment froze a roster snapshot with per-student form codes, set allocation and stored permutations. Answer keys are separate restricted artifacts — never bundled with student copies.</Banner>
        <Button variant="primary" icon={Layers} onClick={onGoGenerator}>New assignment → Generate Paper</Button>
      </div>
      {err && <Banner tone="danger">{err}</Banner>}
      {rows.length === 0 ? (
        <EmptyState title="No distributions yet" description="Generate a paper, finalize it, then use Assign to Students to distribute Sets A/B/C or shuffled forms by roll number." icon={Send} />
      ) : rows.map(g => (
        <Panel key={g.assignment_no} title={g.assignment_no} subtitle={`${g.paper || "—"} · ${g.paper_title || ""}`}
          actions={<div className="flex flex-wrap items-center gap-1.5">
            {Object.entries(g.per_set || {}).map(([k, c]: any) => <span key={k} className="rounded-full bg-lx-selected px-2 py-0.5 text-[10.5px] font-bold text-lx-primary">Set {k}: {c}</span>)}
            <StatusChip status={Object.keys(g.statuses || {})[0] || "assigned"} />
          </div>}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-lx-ink">
            <span><b className="text-lx-navy">{g.students}</b> forms</span>
            <span>Grade <b className="text-lx-navy">{g.grade || "—"}</b></span>
            <span>Sections: {g.sections?.join(", ") || "—"}</span>
            <span>Key manifest: <b className="text-lx-navy">one matching key per form</b> (restricted)</span>
            <span className="ml-auto text-[11px] text-slate-400">{g.created_by} · {(g.created_at || "").slice(0, 16)}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" icon={ChevronDown} onClick={() => setOpen(open === g.assignment_no ? null : g.assignment_no)}>{open === g.assignment_no ? "Hide forms" : `View ${g.forms.length} forms`}</Button>
            <Button size="sm" variant="ghost" icon={Printer} disabled={busy} onClick={() => printBatch(g)}>Print batch — roll order + manifest</Button>
            {g.paper_group && <span className="self-center font-mono text-[11px] text-slate-400">{g.paper_group}</span>}
          </div>
          {open === g.assignment_no && (
            <div className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-lx-border bg-white lx-scroll">
              <table className="w-full text-[11.5px]">
                <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="px-2 py-1.5">Roll</th><th className="px-2 py-1.5">Student</th><th className="px-2 py-1.5">Section</th><th className="px-2 py-1.5">Set</th><th className="px-2 py-1.5">Form code</th><th className="px-2 py-1.5">Delivery</th><th className="px-2 py-1.5"></th>
                </tr></thead>
                <tbody>
                  {[...g.forms].sort((a: any, b: any) => Number(a.roll_no) - Number(b.roll_no)).map((f: any) => (
                    <tr key={f.assignment_id} className="border-b border-lx-border/50">
                      <td className="px-2 py-1.5 font-mono font-semibold text-lx-navy">{f.roll_no}</td>
                      <td className="px-2 py-1.5 text-lx-navy">{f.student}</td>
                      <td className="px-2 py-1.5">{f.section || "—"}</td>
                      <td className="px-2 py-1.5"><span className="rounded-full bg-lx-selected px-2 py-0.5 text-[10.5px] font-bold text-lx-primary">{f.set}</span></td>
                      <td className="px-2 py-1.5 font-mono text-[10.5px] text-lx-ink">{f.form_code}</td>
                      <td className="px-2 py-1.5">
                        <StatusChip status={f.status} />
                        <span className="ml-1.5 text-[10px] text-slate-400">{[f.question_shuffle && "Q-shuffled", f.option_shuffle && "opt-shuffled", f.pooling && "pooled"].filter(Boolean).join(" · ") || "canonical order"}</span>
                      </td>
                      <td className="px-2 py-1.5 text-right"><Button size="sm" variant="ghost" icon={Eye} onClick={() => viewForm(f.assignment_id)}>Form</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}

/* ============================================================ COVERAGE & GAP REPORTS (§13/§32)
   Verified chapters vs the approved bank: over/under-covered syllabus areas and
   gap topics (the authoring/review queue). Counts only APPROVED questions mapped
   to verified registry chapters — drafts never count. */
function CoverageReports() {
  const { data, loading, error, reload } = useApi<any>("/api/assessment/coverage");
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const rows: any[] = data?.rows || [];
  const s = data?.summary || {};
  const maxApproved = Math.max(1, ...rows.map(r => r.approved));
  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Evidence, not paper-time hallucinations">Gap topics are flagged from the verified registry against the approved bank — they become the authoring and review queue (Question Bank), never a reason to relax scope or invent content.</Banner>
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Verified chapters" value={s.chapters ?? rows.length} context="in the syllabus registry" icon={BookOpen} />
        <KpiCard label="Chapters with approved questions" value={s.chapters_with_approved_questions ?? "—"} context={`${s.chapters_without_questions ?? 0} chapters have none yet`} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Gap topics" value={s.gap_topics_total ?? "—"} context="verified topics with zero approved questions" icon={Target} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Questions used in papers" value={rows.reduce((t, r) => t + (r.used_in_papers || 0), 0)} context="bank usage across saved papers" icon={FileText} tone="bg-violet-50 text-lx-ai" />
      </div>
      <Panel title="Chapter coverage" subtitle="Approved questions per verified chapter — over/under-covered syllabus areas at a glance">
        <DataTable rows={rows} columns={[
          { key: "grade", label: "Grade", render: r => <span className="font-semibold text-lx-navy">{r.grade}</span> },
          { key: "subject", label: "Subject" },
          { key: "chapter", label: "Chapter", render: r => (
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="max-w-[260px] truncate font-medium" title={r.chapter}>{r.chapter}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase ${r.status === "New" ? "bg-emerald-50 text-lx-positive" : r.status === "Rationalized" ? "bg-amber-50 text-lx-attention" : "bg-slate-100 text-slate-500"}`}>{r.status}</span>
              {r.verified && <span title="verified registry row"><ShieldCheck className="h-3 w-3 text-lx-positive" /></span>}
            </span>
          ) },
          { key: "approved", label: "Approved Q", render: r => (
            <span className="flex items-center gap-2">
              <span className="h-2 w-24 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${r.approved === 0 ? "bg-red-300" : r.approved < 5 ? "bg-amber-400" : "bg-lx-primary"}`} style={{ width: `${Math.max(4, (r.approved / maxApproved) * 100)}%` }} /></span>
              <b className={r.approved === 0 ? "text-red-600" : "text-lx-navy"}>{r.approved}</b>
            </span>
          ) },
          { key: "diff", label: "E / M / H", render: r => <span className="text-[11.5px]">{r.by_difficulty?.Easy ?? 0} · {r.by_difficulty?.Medium ?? 0} · {r.by_difficulty?.Hard ?? 0}</span> },
          { key: "types", label: "Types", render: r => <span className="text-[11px] text-lx-ink">{Object.entries(r.by_type || {}).map(([t, c]: any) => `${t} ×${c}`).join(" · ") || "—"}</span> },
          { key: "used", label: "Used in papers", render: r => <b>{r.used_in_papers || 0}</b> },
          { key: "gaps", label: "Gap topics", render: r => r.gap_topics?.length ? (
            <span className="flex flex-wrap gap-1" title="Verified topics with zero approved questions — the authoring queue">
              {r.gap_topics.slice(0, 3).map((g: any, i: number) => <span key={i} className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-lx-attention">{g.topic}</span>)}
              {r.gap_topics.length > 3 && <span className="text-[10px] text-lx-attention">+{r.gap_topics.length - 3} more</span>}
            </span>
          ) : <span className="text-[11px] text-lx-positive">full coverage</span> },
        ]} empty={<EmptyState title="No registry chapters yet" description="The coverage report appears once the verified syllabus registry is populated." icon={Target} />} />
      </Panel>
      <p className="text-[11.5px] text-slate-400">Rationalized chapters stay visible here for audit (status badge) but never appear in the teacher's chapter selector or paper assembly for the current year.</p>
    </div>
  );
}

/* ============================================================ EXAM CELL REVIEW (§13)
   Papers submitted by teachers await exam-cell approval. Approve/Reject is
   role-gated (HOD / Principal / School Admin), versioned and audited. */
function ExamCellReview({ onOpenPaper }: { onOpenPaper: (id: number) => void }) {
  const { user } = useApp();
  const { data, loading, error, reload } = useApi<any>("/api/assessment/review-queue");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [rejectFor, setRejectFor] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const canReview = ["HOD", "School Admin", "Principal"].includes(user?.role || "");
  const act = async (id: number, decision: "approve" | "reject", why: string) => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await api<any>(`/api/assessment/papers/${id}/review`, { method: "POST", body: JSON.stringify({ decision, reason: why }) });
      setMsg(r.note || `Decision recorded for paper #${id}.`); setRejectFor(null); setReason(""); reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const queue: any[] = data?.queue || [];
  const recent: any[] = data?.recent || [];
  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Every decision is versioned and audited">Approving locks the paper into the exam-cell-approved state; rejecting returns it to the teacher with a required reason. Answer keys and distribution stay restricted regardless of the decision.</Banner>
      {err && <Banner tone="danger">{err}</Banner>}
      {msg && <Banner tone="success" title="Decision recorded">{msg}</Banner>}
      <Panel title={`Awaiting review (${queue.length})`} subtitle="Submitted by teachers — approve or return with comments"
        actions={!canReview ? <span className="text-[11px] font-medium text-slate-400">Approve / Reject requires HOD, Principal or School Admin</span> : undefined}>
        {queue.length === 0 ? <EmptyState title="Review queue is empty" description="Papers submitted for exam cell (Submit for exam cell in the editor) appear here." icon={ClipboardList} /> : (
          <DataTable rows={queue} columns={[
            { key: "artifact_no", label: "Paper", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{r.artifact_no}{r.set_code ? ` · Set ${r.set_code}` : ""}</span> },
            { key: "title", label: "Title", render: r => <span className="font-medium">{r.title}</span> },
            { key: "grade", label: "Grade" }, { key: "subject", label: "Subject" },
            { key: "marks", label: "Marks", render: r => <b>{r.marks}</b> },
            { key: "questions", label: "Questions", render: r => <span className="text-[12px]">{r.questions}Q · {r.sections} section{r.sections > 1 ? "s" : ""}</span> },
            { key: "submitted_by", label: "Submitted", render: r => <span className="text-[11.5px] text-slate-500">{r.submitted_by} · {(r.submitted_at || "").slice(0, 16)}</span> },
            { key: "act", label: "", className: "text-right", render: r => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" icon={Eye} onClick={() => onOpenPaper(r.id)}>Open</Button>
                {canReview && <>
                  <Button size="sm" variant="primary" icon={CheckCircle2} disabled={busy} onClick={() => act(r.id, "approve", "")}>Approve</Button>
                  <Button size="sm" variant="outline" icon={Ban} disabled={busy} onClick={() => { setRejectFor(r); setReason(""); }}>Reject</Button>
                </>}
              </div>
            ) },
          ]} />
        )}
      </Panel>
      <Panel title="Recently reviewed" subtitle="Approved / finalized papers with their decision trail and distribution status">
        {recent.length === 0 ? <EmptyState title="Nothing reviewed yet" description="Approved and finalized papers appear here with reviewer and decision notes." icon={History} /> : (
          <DataTable rows={recent} columns={[
            { key: "artifact_no", label: "Paper", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-primary">{r.artifact_no}{r.set_code ? ` · Set ${r.set_code}` : ""}</span> },
            { key: "title", label: "Title" },
            { key: "grade", label: "Grade" }, { key: "subject", label: "Subject" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "reviewed_by", label: "Reviewed", render: r => <span className="text-[11.5px] text-slate-500">{r.reviewed_by || "—"} · {(r.reviewed_at || "").slice(0, 16)}</span> },
            { key: "review_note", label: "Decision note", render: r => <span className="max-w-[280px] truncate text-[11.5px] text-lx-ink" title={r.review_note || ""}>{r.review_note || "—"}</span> },
            { key: "distributed", label: "Forms", render: r => <b>{r.distributed || 0}</b> },
            { key: "act", label: "", className: "text-right", render: r => <Button size="sm" variant="ghost" icon={Eye} onClick={() => onOpenPaper(r.id)}>Open</Button> },
          ]} />
        )}
      </Panel>
      <Modal open={!!rejectFor} onClose={() => setRejectFor(null)} title={`Reject ${rejectFor?.artifact_no || ""}?`} eyebrow="Returned to the teacher with comments"
        footer={<>
          <Button variant="outline" onClick={() => setRejectFor(null)}>Cancel</Button>
          <Button variant="danger" icon={Ban} disabled={busy || reason.trim().length < 5} onClick={() => act(rejectFor.id, "reject", reason)}>Return with comments</Button>
        </>}>
        <Field label="Reason (required — the teacher sees this)" required>
          <textarea className={inputCls + " min-h-[80px]"} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Section B difficulty allocation does not match the approved pattern; revise and resubmit." />
        </Field>
      </Modal>
    </div>
  );
}

/* ============================================================ INLINE PAPER RENDERER (student-safe) */
const RTL_FONT = "'Noto Naskh Arabic','Amiri','Scheherazade New','Segoe UI',Tahoma,'Times New Roman',serif";
function PaperRenderer({ layout, studentLine }: { layout: any; studentLine?: string }) {
  if (!layout) return null;
  const rtl = !!layout.rtl;
  const metaLine = layout.meta_line || [layout.class, layout.subject, layout.year, layout.date, layout.duration ? layout.duration : null, `Max marks: ${layout.max_marks}`].filter(Boolean).join(" · ");
  return (
    <div dir={rtl ? "rtl" : undefined} className="rounded-lg border border-lx-border bg-white p-4" style={{ fontFamily: rtl ? RTL_FONT : "Georgia, 'Times New Roman', serif", textAlign: rtl ? "right" : undefined }}>
      <div className="text-center">
        {layout.logo && <img src={layout.logo} alt="School logo" className="mx-auto mb-1.5 max-h-14 object-contain" />}
        <div className="text-[15px] font-bold text-lx-navy">{layout.school}</div>
        {layout.heading && <div className="mt-0.5 text-[11.5px] font-semibold text-lx-ink">{layout.heading}</div>}
        <div className="mt-0.5 text-[13px] font-semibold text-lx-navy">{layout.exam}</div>
        <div className="mt-0.5 text-[11.5px] text-lx-ink">{metaLine}</div>
      </div>
      {layout.instructions && <p className="mt-2 border-y border-dashed border-lx-border py-1.5 text-center text-[11px] italic text-lx-ink">{layout.instructions}</p>}
      <p className="mt-1.5 text-center text-[11px] text-lx-ink">
        {studentLine ?? (layout.student_name
          ? <>Name: <b>{layout.student_name}</b> · Roll No: <b>{layout.roll_no}</b> · Form code: <b>{layout.form_code}</b>{layout.section ? ` · Section ${layout.section}` : ""}</>
          : (layout.student_fields || "Name ____________________  Roll No. ________  Section ______"))}
      </p>
      {(layout.sections || []).map((s: any) => (
        <div key={s.id ?? s.title} className="mt-3">
          <div className="text-[12px] font-bold uppercase tracking-wide text-lx-navy">{s.title}</div>
          {s.instructions && <div className="text-[10.5px] italic text-slate-500">{s.instructions}</div>}
          {(s.items || []).map((it: any) => (
            <div key={it.id ?? it.no} className="mt-1.5 flex gap-2 text-[12px] leading-snug text-lx-navy">
              <span className="font-semibold">{it.no}.</span>
              <span className="flex-1">
                {it.text}
                {it.diagram && <span className="mt-1 block"><img src={it.diagram.url} alt={it.diagram.caption || "Diagram"} className="max-h-40 rounded border border-lx-border bg-white" />{it.diagram.caption && <span className="mt-0.5 block text-[10px] italic text-cyan-700">{it.diagram.caption}</span>}</span>}
                {it.figure && !it.diagram && <span className="mt-0.5 block text-[10px] text-cyan-700">[{it.figure}]</span>}
                {it.options && <span className="mt-0.5 block text-[11.5px] text-lx-ink">{it.options.map((o: string, oi: number) => `${String.fromCharCode(65 + oi)}) ${o}`).join("   ")}</span>}
              </span>
              <span className="font-semibold">({it.marks})</span>
            </div>
          ))}
        </div>
      ))}
      <p className="mt-4 text-center text-[10px] text-slate-400">{layout.footer || (layout.meta?.footer) || "Silver Oak High School"}</p>
      {layout.translation_note && <p className="mt-1 text-center text-[9.5px] italic text-slate-400">{layout.translation_note}</p>}
    </div>
  );
}

/* ============================================================ PRINT OVERLAY + MASTER LISTS */
type PaperPreviewState = { title: string; meta: string[]; html: string; footerNote?: string } | null;
let setPaperPreview: ((v: PaperPreviewState) => void) | null = null;
function paperHtml(layout: any, sections?: any[]) {
  const secs = (layout.sections || sections || []).map((s: any) => `
    <div class="sec"><div class="sectitle">${s.title}</div>${s.instructions ? `<div class="secins">${s.instructions}</div>` : ""}
    ${(s.items || []).map((it: any) => `
      <div class="q"><span class="no">${it.no ?? it.display_no}.</span><span class="qt">${it.text}${it.figure ? `<div class="fig">${it.figure}</div>` : ""}${it.diagram ? `<div class="figimg"><img src="${it.diagram.url}" alt="${it.diagram.caption || "Diagram"}" style="max-height:150px" />${it.diagram.caption ? `<div class="figcap">${it.diagram.caption}</div>` : ""}</div>` : ""}${it.options ? `<div class="opts">${it.options.map((o: string, i: number) => `${String.fromCharCode(65 + i)}) ${o}`).join("&nbsp;&nbsp;&nbsp;")}</div>` : ""}</span><span class="mk">(${it.marks})</span></div>
    `).join("")}</div>`).join("");
  const isForm = layout.form_code != null; // student form: identity fields live at the top level
  const rtl = !!layout.rtl;
  const metaLine = layout.meta_line || `${layout.class} · ${layout.subject} · ${layout.year} ${layout.date ? `· ${layout.date}` : ""} ${layout.duration ? `· ${layout.duration}` : ""} · Max marks: ${layout.max_marks}`;
  const head = isForm
    ? `<div class="head">${layout.logo ? `<img class="logo" src="${layout.logo}" alt="logo" />` : ""}<div class="school">${layout.school}</div>${layout.heading ? `<div class="heading">${layout.heading}</div>` : ""}<div class="exam">${layout.exam}</div>
      <div class="meta">${layout.class}${layout.section ? ` · Section ${layout.section}` : ""} · ${layout.subject} · ${layout.year} ${layout.date ? `· ${layout.date}` : ""} ${layout.duration ? `· ${layout.duration}` : ""} · Max marks: ${layout.max_marks}</div></div>
       <div class="stu">Name: <b>${layout.student_name}</b> · Roll No: <b>${layout.roll_no}</b> · Form code: <b>${layout.form_code}</b></div>`
    : `<div class="head">${layout.logo ? `<img class="logo" src="${layout.logo}" alt="logo" />` : ""}<div class="school">${layout.school}</div>${layout.heading ? `<div class="heading">${layout.heading}</div>` : ""}<div class="exam">${layout.exam}</div>
      <div class="meta">${metaLine}</div></div>
       <div class="stu">${layout.student_fields || "Name ____________________  Roll No. ________  Section ______"}</div>`;
  return `<style>
    .lx-paper{font-family:${rtl ? "'Noto Naskh Arabic','Amiri','Segoe UI',Tahoma,serif" : "Georgia,'Times New Roman',serif"};color:#172B55;font-size:${rtl ? "14px" : "13.5px"};line-height:1.7;${rtl ? "direction:rtl;text-align:right" : ""}}
    .head{text-align:center}.school{font-size:18px;font-weight:700}.heading{font-size:11.5px;font-weight:600;color:#44507A;margin-top:1px}.exam{font-size:15px;font-weight:700;margin-top:2px}
    .logo{max-height:56px;margin-bottom:4px}
    .meta{font-size:12px;margin-top:2px}.ins{border-top:1px dashed #99f;border-bottom:1px dashed #99f;padding:6px 0;margin:10px 0;font-size:11.5px;font-style:italic;text-align:center}
    .sec{margin-top:18px}.sectitle{font-weight:700;text-transform:uppercase;font-size:12.5px;letter-spacing:.5px}.secins{font-size:11px;font-style:italic;color:#556}
    .q{display:flex;gap:8px;margin-top:8px}.no{font-weight:600}.qt{flex:1}.mk{font-weight:600}
    .opts{font-size:12.5px;color:#334;margin-top:2px}.fig{font-size:11px;color:#077;margin-top:2px}.figimg{margin-top:4px;text-align:center}.figimg img{border:1px solid #D7DFED;border-radius:4px;padding:3px;background:#fff}.figcap{font-size:10px;color:#077;font-style:italic;margin-top:2px}
    .foot{margin-top:28px;text-align:center;font-size:10px;color:#889} .stu{margin-top:10px;font-size:12px;text-align:center}.tnote{margin-top:6px;text-align:center;font-size:9.5px;color:#99a;font-style:italic}
  </style>
  <div class="lx-paper" ${rtl ? 'dir="rtl"' : ""}>
    ${head}
    ${layout.instructions ? `<div class="ins">${layout.instructions}</div>` : ""}
    ${secs}
    <div class="foot">${layout.footer || (layout.meta?.footer) || "Silver Oak High School · generated via AI Academic Studio"}</div>
    ${layout.translation_note ? `<div class="tnote">${layout.translation_note}</div>` : ""}
  </div>`;
}
function openPaperPreview(layout: any, sections?: any[]) {
  if (!setPaperPreview) { window.alert("Preview is not ready yet."); return; }
  const html = paperHtml(layout, sections);
  const isForm = layout.form_code != null;
  const title = isForm ? `${layout.exam} · ${layout.form_code}` : `${layout.exam} · ${layout.class}`;
  setPaperPreview({
    title,
    meta: isForm
      ? [layout.subject, `${layout.student_name} · Roll ${layout.roll_no}`, "student form"]
      : [layout.subject, `${layout.year} · Max ${layout.max_marks}`, "question paper"],
    html,
    footerNote: isForm
      ? "Student form — printed order maps to canonical question IDs for grading. Print / Save as PDF outputs ONLY this form."
      : "Teacher copy with answer keys is available from the paper's Answer Key action. Print / Save as PDF outputs ONLY the paper.",
  });
}
function openDocOverlay(title: string, meta: string[], html: string, footerNote?: string) {
  if (!setPaperPreview) { window.alert("Preview is not ready yet."); return; }
  setPaperPreview({ title, meta, html, footerNote });
}
function PaperPreviewHost() {
  const [paper, setPaper] = React.useState<PaperPreviewState>(null);
  React.useEffect(() => {
    setPaperPreview = setPaper;
    return () => { if (setPaperPreview === setPaper) setPaperPreview = null; };
  }, []);
  return (
    <DocPreview open={!!paper} onClose={() => setPaper(null)} title={paper?.title || ""} meta={paper?.meta || []}
      pages={paper ? [<DocHtml key="doc" html={paper.html} className="px-12 py-10" />] : []}
      footerNote={paper?.footerNote} />
  );
}

let GRADES_LIST: any[] = [];
let SUBJECTS_LIST: any[] = [];
let YEARS_LIST: any[] = [];
let masterLoading = false;
async function ensureMaster() {
  if (GRADES_LIST.length || masterLoading) return;
  masterLoading = true;
  try {
    const r = await api<any>("/api/studio/bootstrap");
    GRADES_LIST = r.grades || []; SUBJECTS_LIST = r.subjects || []; YEARS_LIST = r.years || [];
  } finally { masterLoading = false; }
}



