"use client";
import React from "react";
import {
  ArrowDown, ArrowLeft, ArrowUp, BarChart3, BookmarkPlus, CheckCircle2, ChevronDown, Copy, Eye, FileCheck2, FileText, GitCompare, History, ImagePlus, KeyRound,
  ListPlus, Loader2, Lock, Minus, Pencil, Plus, Printer, RefreshCw, Repeat, RotateCcw, Save, Send, Settings2, Shuffle, SplitSquareHorizontal, Trash2, Undo2,
  Unlock, Users, Volume2, VolumeX, Wand2, X, ZoomIn, ZoomOut, AlertTriangle, Zap, BookOpen,
} from "lucide-react";
import { Banner, Button, ErrorState, Field, inputCls, LoadingSkeleton, Modal } from "../shared";
import { toast } from "@/hooks/use-toast";
import { useApp } from "@/lib/school/store";
import { printDocumentHtml } from "@/lib/school/print";
import { cn } from "@/lib/utils";
import { DIFF_TONE, KIND_LABEL, Segmented, StatusPill, Toggle, fmtDate, fmtMin, ps } from "./common";
import { DiagramModal } from "./DiagramModal";
import { PAPER_CSS, allotmentDocument, paperBody, printBundle, setTotal, speakText, type Item, type Paper } from "./render";
import { BankPickModal } from "./Library";

const CELL = ["School Admin", "Principal", "HOD"];
const OBJECTIVE = ["mcq", "tf", "fill", "match", "assertion", "picture"];
const BLOOMS = ["Remember", "Understand", "Apply", "Analyse", "Evaluate", "Create"];
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const norm = (s: string) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const uid = () => "q" + Math.random().toString(36).slice(2, 10);

export function PaperEditor({ id, catalog, onBack, onOpen }: { id: number; catalog: any; onBack: () => void; onOpen: (id: number) => void }) {
  const role = useApp((s) => s.user?.role) || "";
  const cell = CELL.includes(role);
  const [paper, setPaper] = React.useState<Paper | null>(null);
  const [err, setErr] = React.useState("");
  const [setCode, setSetCode] = React.useState("A");
  const [view, setView] = React.useState<"paper" | "key" | "scheme">("paper");
  const [sel, setSel] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState<string>("");
  const [panel, setPanel] = React.useState<"question" | "paper" | "analysis" | "history">("question");
  const [modal, setModal] = React.useState<"" | "edit" | "diagram" | "replace" | "convert" | "allot" | "print" | "status" | "bank" | "compare">("");
  const [undoStack, setUndo] = React.useState<Paper[]>([]);
  const [zoom, setZoom] = React.useState(1);
  const [speaking, setSpeaking] = React.useState(false);
  const wrap = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState(1);

  const load = React.useCallback(() => {
    setErr("");
    ps<Paper>(`/papers/${id}`).then((p) => { setPaper(p); setDirty(false); setUndo([]); if (!p.sets[setCode]) setSetCode(Object.keys(p.sets)[0]); }).catch((e) => setErr(e.message));
     
  }, [id]);
  React.useEffect(load, [load]);
  React.useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setFit(Math.min(1, (el.clientWidth - 24) / 794)));
    ro.observe(el); return () => ro.disconnect();
  }, [paper === null]);
  React.useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  React.useEffect(() => () => { try { window.speechSynthesis?.cancel(); } catch {} }, []);

  if (err) return <ErrorState message={err} onRetry={load} />;
  if (!paper) return <LoadingSkeleton rows={8} />;

  const locked = paper.status === "Final" || (paper.status === "Approved" && !cell);
  const codes = Object.keys(paper.sets);
  const set = paper.sets[setCode] || paper.sets[codes[0]];
  const loc = (() => { for (let si = 0; si < set.sections.length; si++) { const ii = set.sections[si].items.findIndex((x: Item) => x.id === sel); if (ii >= 0) return { si, ii }; } return null; })();
  const item: Item | null = loc ? set.sections[loc.si].items[loc.ii] : null;
  const section = loc ? set.sections[loc.si] : null;
  const qNo = loc ? set.sections.slice(0, loc.si).reduce((a: number, s: any) => a + s.items.length, 0) + loc.ii + 1 : 0;

  function mutate(fn: (p: Paper) => void, keepUndo = true) {
    if (locked) { toast({ title: "This paper is locked", description: paper!.status === "Final" ? "Ask the exam cell to reopen it." : "Approved papers can only be changed by the exam cell." }); return; }
    setPaper((cur: Paper) => { const next = clone(cur); fn(next); if (keepUndo) setUndo((u) => [...u.slice(-29), cur]); return next; });
    setDirty(true);
  }
  const mutSet = (fn: (s: any) => void) => mutate((p) => fn(p.sets[setCode]));
  const undo = () => { const last = undoStack[undoStack.length - 1]; if (!last) return; setPaper(last); setUndo((u) => u.slice(0, -1)); setDirty(true); };

  async function save(note?: string) {
    setBusy("save");
    try {
      const p = await ps<Paper>(`/papers/${paper!.id}`, "PUT", { title: paper!.title, examDate: paper!.examDate, duration: paper!.duration, instructions: paper!.instructions, header: paper!.header, settings: paper!.settings, homework: paper!.homework, quiz: paper!.quiz, sets: paper!.sets, note });
      setPaper(p); setDirty(false);
      toast({ title: "Saved", description: `${p.code} · ${p.title}` });
      return p;
    } catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); return null; } finally { setBusy(""); }
  }
  async function newQuestion(opts: { type: string; marks: number; difficulty?: string; chapterId?: string | null }) {
    return ps<any>(`/papers/${paper!.id}/question`, "POST", { type: opts.type, marks: opts.marks, difficulty: opts.difficulty || "medium", chapterId: opts.chapterId || undefined }).then((d) => d.item as Item);
  }
  async function regenerate() {
    if (!item || !section) return;
    setBusy("regen");
    try {
      const it = await newQuestion({ type: item.type, marks: item.marks, difficulty: item.difficulty, chapterId: item.chapterId });
      mutSet((s) => { const old = s.sections[loc!.si].items[loc!.ii]; s.sections[loc!.si].items[loc!.ii] = { ...it, marks: old.marks, alt: old.alt || null }; });
      setSel(it.id);
      toast({ title: `Question ${qNo} regenerated` });
    } catch (e: any) { toast({ title: "No new question", description: e.message }); } finally { setBusy(""); }
  }
  async function addQuestion(si: number, after?: number) {
    const sec = set.sections[si];
    setBusy("add");
    try {
      const it = await newQuestion({ type: sec.type, marks: sec.marks, difficulty: "medium" });
      mutSet((s) => { const items = s.sections[si].items; items.splice(after === undefined ? items.length : after + 1, 0, { ...it, marks: sec.marks }); });
      setSel(it.id);
    } catch (e: any) { toast({ title: "No new question", description: e.message }); } finally { setBusy(""); }
  }
  async function addAlt() {
    if (!item) return;
    setBusy("alt");
    try {
      const it = await newQuestion({ type: item.type, marks: item.marks, difficulty: item.difficulty, chapterId: item.chapterId });
      mutSet((s) => { s.sections[loc!.si].items[loc!.ii].alt = { ...it, marks: item.marks }; });
    } catch (e: any) { toast({ title: "No alternative found", description: e.message }); } finally { setBusy(""); }
  }
  const move = (d: number) => mutSet((s) => { const items = s.sections[loc!.si].items; const j = loc!.ii + d; if (j < 0 || j >= items.length) return; [items[loc!.ii], items[j]] = [items[j], items[loc!.ii]]; });
  const del = () => { if (!item) return; const id0 = item.id; mutSet((s) => { s.sections[loc!.si].items = s.sections[loc!.si].items.filter((x: Item) => x.id !== id0); }); setSel(null); };
  const replaceWith = (it: Item) => { mutSet((s) => { const old = s.sections[loc!.si].items[loc!.ii]; s.sections[loc!.si].items[loc!.ii] = { ...it, id: it.id || uid(), marks: old.marks, alt: old.alt || null, reused: false }; }); setSel(it.id); setModal(""); };
  async function toBank(it: Item) {
    try { await ps("/bank", "POST", { board: paper!.board, grade: paper!.grade, subject: paper!.subject, chapterId: it.chapterId, chapterTitle: it.chapter, item: it }); toast({ title: "Saved to the question bank", description: "Reuse it from Question bank in any paper." }); }
    catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); }
  }
  async function regenAll(fresh: boolean) {
    if (dirty && !window.confirm("Regenerating replaces every question, including your edits. Continue?")) return;
    setBusy("all");
    try { const p = await ps<Paper>(`/papers/${paper!.id}/regenerate`, "POST", { fresh }); setPaper(p); setDirty(false); setSel(null); toast({ title: "New questions generated", description: `${Object.keys(p.sets).length} set(s)` }); }
    catch (e: any) { toast({ title: "Could not regenerate", description: e.message, variant: "destructive" }); } finally { setBusy(""); }
  }
  async function status(action: string, note?: string) {
    if (dirty) { const ok = await save(); if (!ok) return; }
    setBusy("status");
    try { const p = await ps<Paper>(`/papers/${paper!.id}/status`, "POST", { action, note }); setPaper((x: Paper) => ({ ...x, ...p })); toast({ title: `Paper ${p.status.toLowerCase()}`, description: p.code }); setModal(""); }
    catch (e: any) { toast({ title: "Not allowed", description: e.message, variant: "destructive" }); } finally { setBusy(""); }
  }
  async function duplicate() {
    if (dirty) await save();
    try { const p = await ps<Paper>(`/papers/${paper!.id}/duplicate`, "POST"); toast({ title: "Copy created", description: p.code }); onOpen(p.id); } catch (e: any) { toast({ title: "Could not copy", description: e.message, variant: "destructive" }); }
  }
  function speak() {
    const s = window.speechSynthesis; if (!s) return toast({ title: "Read-aloud is not available in this browser" });
    if (speaking) { s.cancel(); setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(speakText(paper, setCode)); u.rate = 0.95; u.onend = () => setSpeaking(false);
    s.cancel(); s.speak(u); setSpeaking(true);
  }

  const onPaperClick = (e: React.MouseEvent) => { const el = (e.target as HTMLElement).closest("[data-qid]"); if (el) { setSel(el.getAttribute("data-qid")); setPanel("question"); } };
  const onPaperDbl = (e: React.MouseEvent) => { const el = (e.target as HTMLElement).closest("[data-qid]"); if (el && !locked) { setSel(el.getAttribute("data-qid")); setModal("edit"); } };
  const total = setTotal(set);
  const html = paperBody(paper, setCode, view, { selectedId: sel || undefined, interactive: true });
  const scale = fit * zoom;
  const review = set.sections.reduce((a: number, s: any) => a + s.items.filter((i: Item) => i.needsReview || i.placeholder).length, 0);
  const repeats = set.sections.reduce((a: number, s: any) => a + s.items.filter((i: Item) => i.reused).length, 0);

  return (
    <div className="space-y-3">
      <style>{PAPER_CSS}</style>
      {/* Header bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E2E6EF] bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => { if (!dirty || window.confirm("You have unsaved changes. Leave without saving?")) onBack(); }}>Back</Button>
        <div className="min-w-[340px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[#EEF1F8] px-1.5 py-px font-mono text-[11px] font-bold text-[#1E2A78]">{paper.code}</span>
            <span className="truncate text-[15px] font-bold text-[#0B1020]">{paper.title}</span>
            <StatusPill status={paper.status} />
            {dirty && <span className="text-[11px] font-semibold text-amber-600">● Unsaved changes</span>}
          </div>
          <div className="text-[11.5px] text-slate-500">{KIND_LABEL[paper.kind]} · {paper.boardName} · {paper.grade} · {paper.subject} · {total} marks · {fmtMin(+paper.duration || 0)}{paper.reviewNote ? ` · Note: ${paper.reviewNote}` : ""}</div>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          <Button size="sm" variant="outline" icon={Undo2} disabled={!undoStack.length} onClick={undo} title="Undo">Undo</Button>
          <Button size="sm" variant="outline" icon={busy === "all" ? Loader2 : RefreshCw} disabled={locked || !!busy} onClick={() => regenAll(true)} title="New questions for every slot, avoiding the current ones">Regenerate all</Button>
          <Button size="sm" variant="outline" icon={Printer} onClick={() => setModal("print")}>Print / PDF</Button>
          <Button size="sm" variant="outline" icon={Copy} onClick={duplicate}>Duplicate</Button>
          {paper.kind === "paper" && <Button size="sm" variant="outline" icon={Zap} onClick={() => setModal("convert")}>Quiz / Homework</Button>}
          <Button size="sm" variant="outline" icon={Users} onClick={() => setModal("allot")}>{codes.length > 1 ? "Allot sets" : "Assign"}</Button>
          <WorkflowButton paper={paper} cell={cell} busy={busy === "status"} onAction={(a) => (a === "return" ? setModal("status") : status(a))} />
          <Button size="sm" icon={busy === "save" ? Loader2 : Save} disabled={!dirty || !!busy} onClick={() => save()}>Save</Button>
        </div>
      </div>

      {locked && <Banner tone="info" title={paper.status === "Final" ? "Final — locked for printing" : "Approved by the exam cell"}>{paper.status === "Final" ? "This paper is final. The exam cell can reopen it for changes." : "Only the exam cell can change an approved paper. You can still print it, duplicate it or allot sets."}</Banner>}
      {paper.status === "Returned" && paper.reviewNote && <Banner tone="warn" title="Returned by the exam cell">{paper.reviewNote}</Banner>}

      <div className="grid gap-3 xl:grid-cols-[1fr_360px]">
        {/* Paper */}
        <div className="min-w-0 rounded-2xl border border-[#E2E6EF] bg-[#EEF1F6]">
          <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E6EF] bg-white/80 px-3 py-2 backdrop-blur">
            {codes.length > 1 && (
              <Segmented size="sm" value={setCode} onChange={(c) => { setSetCode(c); setSel(null); }} options={codes.map((c) => ({ value: c, label: `Set ${c}` }))} />
            )}
            <Segmented size="sm" value={view} onChange={setView} options={[
              { value: "paper", label: <span className="flex items-center gap-1"><FileText className="h-3.5 w-3.5" />Question paper</span> },
              { value: "key", label: <span className="flex items-center gap-1"><KeyRound className="h-3.5 w-3.5" />Answer key</span> },
              { value: "scheme", label: <span className="flex items-center gap-1"><FileCheck2 className="h-3.5 w-3.5" />Marking scheme</span> },
            ]} />
            <div className="ml-auto flex items-center gap-1">
              {codes.length > 1 && <Button size="sm" variant="ghost" icon={GitCompare} onClick={() => setModal("compare")}>Compare sets</Button>}
              <button className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={speak} title={speaking ? "Stop reading" : "Read the paper aloud"} aria-label="Read aloud">{speaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</button>
              <button className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))} aria-label="Zoom out"><ZoomOut className="h-4 w-4" /></button>
              <span className="w-10 text-center text-[11.5px] font-semibold text-slate-500">{Math.round(scale * 100)}%</span>
              <button className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.1).toFixed(2)))} aria-label="Zoom in"><ZoomIn className="h-4 w-4" /></button>
            </div>
          </div>
          {(review > 0 || repeats > 0) && view === "paper" && <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{review > 0 && <>{review} question{review > 1 ? "s are" : " is"} marked for review. </>}{repeats > 0 && <>{repeats} question{repeats > 1 ? "s also appear" : " also appears"} in another set — the chosen chapters ran out of new questions of that type; regenerate, replace or edit {repeats > 1 ? "them" : "it"}, or add chapters. </>}Look for the orange edge.</span></div>}
          <div ref={wrap} className="lx-scroll max-h-[calc(100vh-210px)] min-h-[600px] overflow-auto p-3">
            <div className="mx-auto shadow-[0_12px_32px_rgba(15,23,42,.16)]" style={{ width: 794 * scale }}>
              <div className={cn("ps-a4 ps-int", paper.settings?.dyslexiaFont && "ps-dys")} style={{ ["--fs" as any]: `${paper.settings?.fontSize || 14}px`, zoom: scale }}
                onClick={onPaperClick} onDoubleClick={onPaperDbl} dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          </div>
        </div>

        {/* Side panel */}
        <aside className="space-y-3 xl:sticky xl:top-3 xl:self-start">
          <div className="rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
            <div className="flex gap-1 border-b border-lx-border p-1.5">
              {([["question", "Question", Pencil], ["paper", "Paper", Settings2], ["analysis", "Analysis", BarChart3], ["history", "History", History]] as const).map(([k, l, I]) => (
                <button key={k} onClick={() => setPanel(k)} className={cn("flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-semibold", panel === k ? "bg-[#1E2A78] text-white" : "text-slate-600 hover:bg-slate-100")}><I className="h-3.5 w-3.5" />{l}</button>
              ))}
            </div>
            <div className="p-3">
              {panel === "question" && (!item ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-dashed border-[#B9C3E2] bg-[#F7F9FE] p-4 text-center">
                    <Eye className="mx-auto h-6 w-6 text-[#1E2A78]" />
                    <div className="mt-1.5 text-[13px] font-bold text-[#0B1020]">Question actions</div>
                    <p className="mt-1 text-[12px] text-slate-500">Click any question on the paper to regenerate, replace, edit it or add a diagram. Double-click to edit straight away.</p>
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Sections in Set {setCode}</div>
                  <ul className="space-y-1.5">
                    {set.sections.map((s: any, si: number) => (
                      <li key={s.key} className="flex items-center justify-between gap-2 rounded-lg border border-lx-border px-2.5 py-1.5 text-[12px]">
                        <span className="min-w-0 truncate"><b>{s.key}</b> · {s.title} <span className="text-slate-400">({s.items.length})</span></span>
                        <span className="flex gap-1">
                          <button className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40" disabled={locked || !!busy} title="Add a generated question" onClick={() => addQuestion(si)}><Plus className="h-3.5 w-3.5" /></button>
                          <button className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40" disabled={locked} title="Add from question bank" onClick={() => { setSel(null); setModal("bank"); (window as any).__psBankSection = si; }}><BookmarkPlus className="h-3.5 w-3.5" /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Question {qNo} · Section {section?.key}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span className="rounded bg-[#EEF1F8] px-1.5 py-px text-[11px] font-semibold text-[#1E2A78]">{catalog.types?.[item.type]?.short || item.type}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-px text-[11px] font-semibold text-slate-700">{item.marks} mark{item.marks > 1 ? "s" : ""}</span>
                        <span className={cn("rounded px-1.5 py-px text-[11px] font-semibold capitalize", DIFF_TONE[item.difficulty || "medium"])}>{item.difficulty || "medium"}</span>
                        {item.bloom && <span className="rounded bg-violet-50 px-1.5 py-px text-[11px] font-semibold text-violet-700">{item.bloom}</span>}
                      </div>
                    </div>
                    <button onClick={() => setSel(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><X className="h-4 w-4" /></button>
                  </div>
                  {item.chapter && <div className="text-[12px] text-slate-500">Chapter: <b className="text-lx-navy">{item.chapter}</b></div>}
                  {(item.needsReview || item.placeholder) && <Banner tone="warn">{item.placeholder ? "No ready question was found for this slot. Write one with Edit, pick one with Replace or add one from the question bank." : "Check this question before printing — it was drafted from the syllabus topic, not from a worked question."}</Banner>}
                  <div className="grid grid-cols-2 gap-1.5">
                    <ActionBtn icon={busy === "regen" ? Loader2 : RefreshCw} label="Regenerate" hint="A new question of the same type and marks" disabled={locked || !!busy} onClick={regenerate} />
                    <ActionBtn icon={Repeat} label="Replace" hint="Choose from alternatives" disabled={locked} onClick={() => setModal("replace")} />
                    <ActionBtn icon={Pencil} label="Edit" hint="Text, options, answer, marks" disabled={locked} onClick={() => setModal("edit")} />
                    <ActionBtn icon={ImagePlus} label="Diagram" hint={item.figure ? "Change the figure" : "Library, upload or draw"} disabled={locked} onClick={() => setModal("diagram")} accent />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <IconBtn icon={ArrowUp} label="Move up" disabled={locked || loc!.ii === 0} onClick={() => move(-1)} />
                    <IconBtn icon={ArrowDown} label="Move down" disabled={locked || loc!.ii === section!.items.length - 1} onClick={() => move(1)} />
                    <IconBtn icon={BookmarkPlus} label="Save to question bank" onClick={() => toBank(item)} />
                    <IconBtn icon={Trash2} label="Delete question" danger disabled={locked} onClick={() => { if (window.confirm(`Delete question ${qNo}?`)) del(); }} />
                  </div>
                  {!OBJECTIVE.includes(item.type) && (
                    item.alt
                      ? <Button size="sm" variant="outline" className="w-full" icon={Minus} disabled={locked} onClick={() => mutSet((s) => { s.sections[loc!.si].items[loc!.ii].alt = null; })}>Remove the OR alternative</Button>
                      : <Button size="sm" variant="outline" className="w-full" icon={busy === "alt" ? Loader2 : SplitSquareHorizontal} disabled={locked || !!busy} onClick={addAlt}>Add an OR alternative (internal choice)</Button>
                  )}
                  <Button size="sm" variant="soft" className="w-full" icon={busy === "add" ? Loader2 : ListPlus} disabled={locked || !!busy} onClick={() => addQuestion(loc!.si, loc!.ii)}>Add a question below</Button>
                  <div className="rounded-xl bg-[#F6FBF7] p-2.5 text-[12px]">
                    <div className="mb-0.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-700">Answer</div>
                    <div className="whitespace-pre-line text-emerald-900">{item.type === "match" && item.key ? item.key.map((k) => `${k.left} → ${k.right}`).join("\n") : item.answer || "—"}</div>
                    {item.explanation && <div className="mt-1 whitespace-pre-line text-slate-600">{item.explanation}</div>}
                  </div>
                  <div className="text-[11px] text-slate-400">Source: {({ generator: "worked generator (answer computed)", concept: "concept notes", bank: "board question registry", school: "school question bank", topic: "syllabus topic (draft)", teacher: "written by teacher" } as any)[item.source || "teacher"] || item.source}</div>
                </div>
              ))}

              {panel === "paper" && <PaperSettings paper={paper} locked={locked} onChange={(fn) => mutate(fn)} />}
              {panel === "analysis" && <Analysis paper={paper} setCode={setCode} onPick={(qid) => { setSel(qid); setPanel("question"); }} />}
              {panel === "history" && <HistoryList paper={paper} />}
            </div>
          </div>
        </aside>
      </div>

      {/* Modals */}
      <EditModal open={modal === "edit"} item={item} types={catalog.types} chapters={paper.chapters} onClose={() => setModal("")}
        onSave={(it) => { mutSet((s) => { s.sections[loc!.si].items[loc!.ii] = it; }); setModal(""); }} />
      <DiagramModal open={modal === "diagram"} item={item} onClose={() => setModal("")}
        onInsert={(fig) => { mutSet((s) => { s.sections[loc!.si].items[loc!.ii].figure = fig; }); setModal(""); toast({ title: fig ? "Figure added" : "Figure removed" }); }}
        onDrafts={(drafts, fig) => { (window as any).__psDrafts = { drafts, fig }; setModal("replace"); }} />
      <ReplaceModal open={modal === "replace"} paper={paper} item={item} onClose={() => { (window as any).__psDrafts = null; setModal(""); }} onPick={replaceWith} />
      <BankPickModal open={modal === "bank"} paper={paper} onClose={() => setModal("")}
        onPick={(it) => { const si = (window as any).__psBankSection ?? 0; mutSet((s) => { const sec = s.sections[si]; sec.items.push({ ...it, id: uid(), marks: sec.marks, source: "school" }); }); setModal(""); toast({ title: "Question added from the bank" }); }} />
      <PrintModal open={modal === "print"} paper={paper} setCode={setCode} onClose={() => setModal("")} />
      <ConvertModal open={modal === "convert"} paper={paper} types={catalog.types} onClose={() => setModal("")} onDone={(p) => { setModal(""); onOpen(p.id); }} />
      <AllotModal open={modal === "allot"} paper={paper} onClose={() => setModal("")} />
      <CompareModal open={modal === "compare"} paper={paper} onClose={() => setModal("")} />
      <ReturnModal open={modal === "status"} onClose={() => setModal("")} onReturn={(note) => status("return", note)} />
    </div>
  );
}

function ActionBtn({ icon: I, label, hint, onClick, disabled, accent }: { icon: any; label: string; hint: string; onClick: () => void; disabled?: boolean; accent?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className={cn("flex flex-col items-start gap-0.5 rounded-xl border p-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-45",
        accent ? "border-violet-200 bg-gradient-to-br from-violet-50 to-white hover:border-violet-400" : "border-lx-border bg-white hover:border-[#9AA6CF] hover:bg-[#F7F9FE]")}>
      <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#0B1020]"><I className={cn("h-4 w-4", accent ? "text-violet-600" : "text-[#1E2A78]", I === Loader2 && "animate-spin")} />{label}</span>
      <span className="text-[10.5px] leading-tight text-slate-500">{hint}</span>
    </button>
  );
}
function IconBtn({ icon: I, label, onClick, disabled, danger }: { icon: any; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className={cn("flex h-9 items-center justify-center rounded-lg border border-lx-border bg-white disabled:opacity-40", danger ? "text-red-600 hover:bg-red-50" : "text-lx-navy hover:bg-slate-50")}><I className="h-4 w-4" /></button>;
}

function WorkflowButton({ paper, cell, busy, onAction }: { paper: Paper; cell: boolean; busy: boolean; onAction: (a: string) => void }) {
  const s = paper.status, I = busy ? Loader2 : undefined;
  if (s === "Draft" || s === "Returned") {
    if (paper.kind !== "paper" || cell) return <Button size="sm" variant="soft" icon={I || Lock} onClick={() => onAction("finalise")}>Mark final</Button>;
    return <Button size="sm" variant="soft" icon={I || Send} onClick={() => onAction("submit")}>Submit for review</Button>;
  }
  if (s === "Submitted") return cell ? <span className="flex gap-1.5"><Button size="sm" variant="dangerOutline" icon={RotateCcw} onClick={() => onAction("return")}>Return</Button><Button size="sm" variant="soft" icon={I || CheckCircle2} onClick={() => onAction("approve")}>Approve</Button></span> : <span className="px-2 text-[12px] font-semibold text-amber-700">Waiting for review</span>;
  if (s === "Approved") return cell ? <span className="flex gap-1.5"><Button size="sm" variant="outline" icon={RotateCcw} onClick={() => onAction("return")}>Return</Button><Button size="sm" variant="soft" icon={I || Lock} onClick={() => onAction("finalise")}>Mark final</Button></span> : null;
  if (s === "Final") return cell ? <Button size="sm" variant="outline" icon={I || Unlock} onClick={() => onAction("reopen")}>Reopen</Button> : null;
  return null;
}

/* ---------------- paper settings panel ---------------- */
function PaperSettings({ paper, locked, onChange }: { paper: Paper; locked: boolean; onChange: (fn: (p: Paper) => void) => void }) {
  const st = paper.settings || {}, hd = paper.header || {};
  const S = (k: string, v: any) => onChange((p) => { p.settings = { ...(p.settings || {}), [k]: v }; });
  const H = (k: string, v: any) => onChange((p) => { p.header = { ...(p.header || {}), [k]: v }; });
  return (
    <fieldset disabled={locked} className="space-y-2.5">
      <Field label="Title"><input className={inputCls} value={paper.title} onChange={(e) => onChange((p) => { p.title = e.target.value; })} /></Field>
      {paper.kind === "paper" && <Field label="Examination name (header)"><input className={inputCls} value={hd.examName || ""} onChange={(e) => H("examName", e.target.value)} /></Field>}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Date"><input type="date" className={inputCls} value={paper.examDate || ""} onChange={(e) => onChange((p) => { p.examDate = e.target.value; })} /></Field>
        <Field label="Minutes"><input type="number" className={inputCls} value={paper.duration} onChange={(e) => onChange((p) => { p.duration = Math.max(5, +e.target.value || 0); })} /></Field>
      </div>
      <Field label="School name"><input className={inputCls} value={hd.school || ""} onChange={(e) => H("school", e.target.value)} /></Field>
      <Field label="Address / affiliation line"><input className={inputCls} value={hd.address || ""} onChange={(e) => H("address", e.target.value)} /></Field>
      {paper.kind === "homework" && <>
        <Field label="Submit within (days)"><input type="number" className={inputCls} value={paper.homework?.dueDays || 3} onChange={(e) => onChange((p) => { p.homework = { ...(p.homework || {}), dueDays: Math.max(1, +e.target.value || 1) }; })} /></Field>
        <Field label="Note for parents"><textarea rows={2} className={cn(inputCls, "h-auto py-1.5")} value={paper.homework?.parentNote || ""} onChange={(e) => onChange((p) => { p.homework = { ...(p.homework || {}), parentNote: e.target.value }; })} /></Field>
      </>}
      <Field label="General instructions" hint="One per line"><textarea rows={4} className={cn(inputCls, "h-auto py-1.5 text-[12px]")} value={(paper.instructions || []).join("\n")} onChange={(e) => onChange((p) => { p.instructions = e.target.value.split("\n"); })} onBlur={() => onChange((p) => { p.instructions = (p.instructions || []).map((x: string) => x.trim()).filter(Boolean); })} /></Field>
      <Field label={`Font size — ${st.fontSize || 14}px`}><input type="range" min={11} max={20} value={st.fontSize || 14} onChange={(e) => S("fontSize", +e.target.value)} className="w-full accent-[#1E2A78]" /></Field>
      <Toggle checked={st.answerLines !== false && !!st.answerLines} onChange={(b) => S("answerLines", b)} label="Answer lines" />
      <Toggle checked={st.showMarks !== false} onChange={(b) => S("showMarks", b)} label="Show marks" />
      <Toggle checked={!!st.showChapter} onChange={(b) => S("showChapter", b)} label="Show chapter tags (screen only)" />
      <Toggle checked={!!st.dyslexiaFont} onChange={(b) => S("dyslexiaFont", b)} label="Dyslexia-friendly layout" hint="Sans-serif font with wider spacing" />
      <Toggle checked={hd.showNameBox !== false} onChange={(b) => H("showNameBox", b)} label="Name box" />
      <Toggle checked={hd.showRollBox !== false} onChange={(b) => H("showRollBox", b)} label="Roll no. and section boxes" />
    </fieldset>
  );
}

/* ---------------- analysis ---------------- */
function Analysis({ paper, setCode, onPick }: { paper: Paper; setCode: string; onPick: (id: string) => void }) {
  const set = paper.sets[setCode];
  const items: Item[] = set.sections.flatMap((s: any) => s.items);
  const total = items.reduce((a, i) => a + (+i.marks || 0), 0) || 1;
  const by = (f: (i: Item) => string) => items.reduce((a: Record<string, number>, i) => { const k = f(i); a[k] = (a[k] || 0) + (+i.marks || 0); return a; }, {});
  const diff = by((i) => i.difficulty || "medium"), bloom = by((i) => i.bloom || "Understand");
  const chapters = (paper.chapters || []).map((c: any) => ({ ...c, marks: items.filter((i) => i.chapterId === c.id).reduce((a, i) => a + i.marks, 0) }));
  const codes = Object.keys(paper.sets);
  const sigs: Record<string, Set<string>> = {};
  for (const c of codes) sigs[c] = new Set(paper.sets[c].sections.flatMap((s: any) => s.items.map((i: Item) => norm(i.text))));
  const pairs: { a: string; b: string; n: number }[] = [];
  for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) pairs.push({ a: codes[i], b: codes[j], n: [...sigs[codes[i]]].filter((x) => sigs[codes[j]].has(x)).length });
  const flagged = items.filter((i) => i.needsReview || i.placeholder || i.reused);
  const Bar = ({ label, v, tone }: { label: string; v: number; tone: string }) => (
    <div><div className="flex justify-between text-[11.5px]"><span className="capitalize text-slate-600">{label}</span><b>{v} <span className="font-normal text-slate-400">({Math.round((v / total) * 100)}%)</span></b></div>
      <div className="mt-0.5 h-1.5 rounded-full bg-slate-100"><div className={cn("h-1.5 rounded-full", tone)} style={{ width: `${(v / total) * 100}%` }} /></div></div>
  );
  return (
    <div className="space-y-4 text-[12px]">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-[#F5F7FD] p-2"><div className="text-[17px] font-bold">{setTotal(set)}</div><div className="text-[10px] font-bold uppercase text-slate-500">Marks</div></div>
        <div className="rounded-xl bg-[#F5F7FD] p-2"><div className="text-[17px] font-bold">{items.length}</div><div className="text-[10px] font-bold uppercase text-slate-500">Questions</div></div>
        <div className={cn("rounded-xl p-2", flagged.length ? "bg-amber-50" : "bg-emerald-50")}><div className="text-[17px] font-bold">{flagged.length}</div><div className="text-[10px] font-bold uppercase text-slate-500">To review</div></div>
      </div>
      <div className="space-y-1.5"><div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Difficulty (marks)</div>
        <Bar label="easy" v={diff.easy || 0} tone="bg-emerald-500" /><Bar label="medium" v={diff.medium || 0} tone="bg-amber-400" /><Bar label="hard" v={diff.hard || 0} tone="bg-rose-500" /></div>
      <div className="space-y-1.5"><div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Thinking skills (Bloom)</div>
        {BLOOMS.filter((b) => bloom[b]).map((b) => <Bar key={b} label={b} v={bloom[b]} tone="bg-violet-500" />)}</div>
      <div className="space-y-1.5"><div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Chapter coverage</div>
        {chapters.map((c: any) => <Bar key={c.id} label={c.title} v={c.marks} tone={c.marks ? "bg-[#1E2A78]" : "bg-red-400"} />)}
        {chapters.some((c: any) => !c.marks) && <p className="text-[11px] text-red-600">Some chosen chapters have no questions in this set.</p>}</div>
      {codes.length > 1 && <div className="space-y-1"><div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Repeated questions between sets</div>
        {pairs.map((p) => <div key={p.a + p.b} className="flex justify-between"><span>Set {p.a} ↔ Set {p.b}</span><b className={p.n ? "text-amber-700" : "text-emerald-700"}>{p.n === 0 ? "none" : `${p.n} same`}</b></div>)}
        {paper.setMode === "shuffle" && <p className="text-[11px] text-slate-500">Shuffled sets use the same questions on purpose.</p>}</div>}
      {flagged.length > 0 && <div className="space-y-1"><div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Needs review</div>
        {flagged.map((i) => <button key={i.id} onClick={() => onPick(i.id)} className="block w-full truncate rounded-lg bg-amber-50 px-2 py-1 text-left text-[11.5px] text-amber-900 hover:bg-amber-100">{i.placeholder ? "[empty slot]" : `${i.reused ? "[in another set] " : ""}${i.text}`}</button>)}</div>}
    </div>
  );
}

function HistoryList({ paper }: { paper: Paper }) {
  const ev = paper.events || [];
  return (
    <div className="space-y-2 text-[12px]">
      <div className="rounded-xl bg-[#F5F7FD] p-2.5">Created by <b>{paper.createdBy}</b> · {fmtDate(paper.createdAt)}{paper.reviewedBy ? <><br />Reviewed by <b>{paper.reviewedBy}</b> · {fmtDate(paper.reviewedAt)}</> : null}</div>
      {!ev.length ? <p className="text-slate-500">Saved changes and reviews appear here.</p> : (
        <ol className="relative space-y-2 border-l border-lx-border pl-3">
          {ev.map((e: any, i: number) => <li key={i}><span className="absolute -left-[5px] mt-1 h-2.5 w-2.5 rounded-full bg-[#1E2A78]" /><b className="capitalize">{e.action}</b>{e.note ? ` — ${e.note}` : ""}<div className="text-[11px] text-slate-400">{e.by_user} · {fmtDate(e.at)}</div></li>)}
        </ol>
      )}
    </div>
  );
}

/* ---------------- edit ---------------- */
function EditModal({ open, item, types, chapters, onClose, onSave }: { open: boolean; item: Item | null; types: any; chapters: any[]; onClose: () => void; onSave: (it: Item) => void }) {
  const [f, setF] = React.useState<Item | null>(null);
  React.useEffect(() => { if (open && item) setF(clone(item)); }, [open, item]);
  if (!open || !f) return null;
  const u = (p: Partial<Item>) => setF((x) => ({ ...(x as Item), ...p }));
  const hasOpts = ["mcq", "picture", "assertion"].includes(f.type);
  const err = !String(f.text || "").trim() ? "Write the question." : hasOpts && (!f.options || f.options.filter((o) => o.trim()).length < 2) ? "Add at least two options." : hasOpts && !f.options!.includes(f.answer || "") ? "Choose the correct option." : "";
  return (
    <Modal open={open} onClose={onClose} wide eyebrow="Question actions" title="Edit question"
      footer={<><span className="mr-auto text-[12px] text-red-600">{err}</span><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={CheckCircle2} disabled={!!err} onClick={() => onSave({ ...f, placeholder: false, needsReview: false, reused: false, source: f.source === "topic" || !f.source ? "teacher" : f.source, options: f.options?.filter((o) => o.trim()) })}>Apply</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-4">
          <Field label="Type"><select className={inputCls} value={f.type} onChange={(e) => u({ type: e.target.value, options: ["mcq", "picture"].includes(e.target.value) && !f.options ? ["", "", "", ""] : f.options })}>{Object.entries(types || {}).map(([k, v]: any) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
          <Field label="Marks"><input type="number" min={1} max={20} className={inputCls} value={f.marks} onChange={(e) => u({ marks: Math.max(1, +e.target.value || 1) })} /></Field>
          <Field label="Difficulty"><select className={inputCls} value={f.difficulty || "medium"} onChange={(e) => u({ difficulty: e.target.value })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></Field>
          <Field label="Thinking skill"><select className={inputCls} value={f.bloom || "Understand"} onChange={(e) => u({ bloom: e.target.value })}>{BLOOMS.map((b) => <option key={b}>{b}</option>)}</select></Field>
        </div>
        <Field label="Chapter"><select className={inputCls} value={f.chapterId || ""} onChange={(e) => u({ chapterId: e.target.value || null, chapter: chapters.find((c) => c.id === e.target.value)?.title || "" })}><option value="">—</option>{chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></Field>
        <Field label={f.type === "assertion" ? "Assertion and Reason (two lines)" : "Question"} hint={f.type === "fill" ? "Use ______ for the blank." : undefined}><textarea rows={f.type === "assertion" ? 3 : 4} className={cn(inputCls, "h-auto py-2")} value={f.text} onChange={(e) => u({ text: e.target.value })} /></Field>
        {(f.type === "case" || f.passage) && <Field label="Passage / case"><textarea rows={4} className={cn(inputCls, "h-auto py-2")} value={f.passage || ""} onChange={(e) => u({ passage: e.target.value })} /></Field>}
        {hasOpts && (
          <div className="space-y-1.5">
            <div className="text-[12.5px] font-medium text-lx-navy">Options — select the correct one</div>
            {(f.options || []).map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="radio" name="ans" aria-label={`Correct option ${i + 1}`} checked={f.answer === o && !!o} onChange={() => u({ answer: o })} className="accent-emerald-600" />
                <span className="w-5 text-[12px] font-bold text-slate-500">({"abcdefgh"[i]})</span>
                <input className={inputCls} value={o} onChange={(e) => { const opts = [...(f.options || [])]; const was = opts[i] === f.answer; opts[i] = e.target.value; u({ options: opts, ...(was ? { answer: e.target.value } : {}) }); }} />
                <button className="text-slate-400 hover:text-red-600" aria-label="Remove option" onClick={() => u({ options: (f.options || []).filter((_, j) => j !== i) })}><X className="h-4 w-4" /></button>
              </div>
            ))}
            {(f.options || []).length < 6 && <Button size="sm" variant="ghost" icon={Plus} onClick={() => u({ options: [...(f.options || []), ""] })}>Add option</Button>}
          </div>
        )}
        {f.type === "match" && (
          <div className="space-y-1.5">
            <div className="text-[12.5px] font-medium text-lx-navy">Pairs (enter the correct pairs; Column B is shuffled on the paper)</div>
            {(f.key || f.pairs || []).map((p, i) => (
              <div key={i} className="flex gap-2">
                <input className={inputCls} value={p.left} onChange={(e) => { const k = clone(f.key || f.pairs || []); k[i].left = e.target.value; u({ key: k, pairs: shufflePairs(k) }); }} />
                <input className={inputCls} value={p.right} onChange={(e) => { const k = clone(f.key || f.pairs || []); k[i].right = e.target.value; u({ key: k, pairs: shufflePairs(k) }); }} />
                <button className="text-slate-400 hover:text-red-600" aria-label="Remove pair" onClick={() => { const k = (f.key || []).filter((_, j) => j !== i); u({ key: k, pairs: shufflePairs(k) }); }}><X className="h-4 w-4" /></button>
              </div>
            ))}
            <Button size="sm" variant="ghost" icon={Plus} onClick={() => { const k = [...(f.key || f.pairs || []), { left: "", right: "" }]; u({ key: k, pairs: shufflePairs(k) }); }}>Add pair</Button>
          </div>
        )}
        {f.type === "case" && f.sub && (
          <div className="space-y-2">
            <div className="text-[12.5px] font-medium text-lx-navy">Sub-questions</div>
            {f.sub.map((s: any, i: number) => (
              <div key={i} className="grid gap-1.5 rounded-lg border border-lx-border p-2 sm:grid-cols-[1fr_1fr_64px]">
                <input className={inputCls} value={s.text} onChange={(e) => { const sub = clone(f.sub!); sub[i].text = e.target.value; u({ sub }); }} placeholder="Question" />
                <input className={inputCls} value={s.answer} onChange={(e) => { const sub = clone(f.sub!); sub[i].answer = e.target.value; u({ sub, answer: sub.map((x: any, j: number) => `(${["i", "ii", "iii", "iv", "v"][j]}) ${x.answer}`).join("\n") }); }} placeholder="Answer" />
                <input type="number" className={inputCls} value={s.marks} onChange={(e) => { const sub = clone(f.sub!); sub[i].marks = Math.max(1, +e.target.value || 1); u({ sub, marks: sub.reduce((a: number, x: any) => a + x.marks, 0) }); }} />
              </div>
            ))}
          </div>
        )}
        {!hasOpts && f.type !== "match" && f.type !== "case" && (
          <Field label={f.type === "tf" ? "Answer (True / False)" : "Answer / model answer"}><textarea rows={f.type === "long" ? 4 : 2} className={cn(inputCls, "h-auto py-2")} value={f.answer || ""} onChange={(e) => u({ answer: e.target.value })} /></Field>
        )}
        {f.type === "tf" && <Field label="Correct statement (for false statements)"><input className={inputCls} value={f.correction || ""} onChange={(e) => u({ correction: e.target.value })} /></Field>}
        <Field label="Explanation / working (answer key)"><textarea rows={2} className={cn(inputCls, "h-auto py-2")} value={f.explanation || ""} onChange={(e) => u({ explanation: e.target.value })} /></Field>
        {!OBJECTIVE.includes(f.type) && <Field label="Marking points" hint="One point per line — used in the marking scheme"><textarea rows={3} className={cn(inputCls, "h-auto py-2")} value={(f.marking || []).join("\n")} onChange={(e) => u({ marking: e.target.value.split("\n") })} onBlur={() => u({ marking: (f.marking || []).map((x) => x.trim()).filter(Boolean) })} /></Field>}
      </div>
    </Modal>
  );
}
function shufflePairs(k: { left: string; right: string }[]) {
  const rights = k.map((p) => p.right);
  const rot = rights.length > 1 ? [...rights.slice(1), rights[0]] : rights;
  return k.map((p, i) => ({ left: p.left, right: rot[i] }));
}

/* ---------------- replace (alternatives or figure drafts) ---------------- */
function ReplaceModal({ open, paper, item, onClose, onPick }: { open: boolean; paper: Paper; item: Item | null; onClose: () => void; onPick: (it: Item) => void }) {
  const [list, setList] = React.useState<Item[] | null>(null);
  const [err, setErr] = React.useState("");
  const [diff, setDiff] = React.useState("medium");
  const [chap, setChap] = React.useState("");
  const drafts = open ? (window as any).__psDrafts : null;
  const fetchList = React.useCallback(() => {
    if (!item) return;
    setList(null); setErr("");
    ps<any>(`/papers/${paper.id}/question`, "POST", { type: item.type, marks: item.marks, difficulty: diff, chapterId: chap || undefined, count: 8 })
      .then((d) => setList(d.items || [])).catch((e) => { setErr(e.message); setList([]); });
  }, [item, paper.id, diff, chap]);
  React.useEffect(() => {
    if (!open) return;
    if (drafts) { setList(drafts.drafts.map((d: any) => ({ ...d, id: uid(), difficulty: "medium", bloom: "Understand", source: "teacher", figure: drafts.fig, chapterId: item?.chapterId, chapter: item?.chapter }))); return; }
    if (item) { setDiff(item.difficulty || "medium"); setChap(item.chapterId || ""); }
     
  }, [open]);
  React.useEffect(() => { if (open && !drafts) fetchList();   }, [open, diff, chap]);
  if (!open) return null;
  return (
    <Modal open={open} onClose={onClose} wide eyebrow="Question actions" title={drafts ? "Questions from the figure" : "Replace question"}>
      {!drafts && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segmented size="sm" value={diff} onChange={setDiff} options={[{ value: "easy", label: "Easy" }, { value: "medium", label: "Medium" }, { value: "hard", label: "Hard" }]} />
          <select aria-label="Chapter" className={cn(inputCls, "h-8 w-56")} value={chap} onChange={(e) => setChap(e.target.value)}><option value="">All chosen chapters</option>{(paper.chapters || []).map((c: any) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
          <Button size="sm" variant="outline" icon={Shuffle} onClick={fetchList}>More</Button>
        </div>
      )}
      {err && <Banner tone="warn">{err}</Banner>}
      {!list ? <LoadingSkeleton rows={4} /> : !list.length ? <p className="py-6 text-center text-[13px] text-slate-500">No other questions of this type are available for these chapters. Use Edit to write one.</p> : (
        <ul className="space-y-2">
          {list.map((it) => (
            <li key={it.id} className="rounded-xl border border-lx-border p-3 hover:border-[#9AA6CF]">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  {it.figure && <div className="mb-1.5 max-h-24 overflow-hidden [&_img]:max-h-24 [&_svg]:max-h-24" dangerouslySetInnerHTML={{ __html: it.figure.dataUrl ? `<img src="${it.figure.dataUrl}" alt=""/>` : it.figure.svg || "" }} />}
                  <div className="whitespace-pre-line text-[13px] text-[#0B1020]">{it.text}</div>
                  {it.options && <div className="mt-1 grid grid-cols-2 gap-x-4 text-[12px] text-slate-600">{it.options.map((o, i) => <span key={i} className={o === it.answer ? "font-semibold text-emerald-700" : ""}>({"abcd"[i]}) {o}</span>)}</div>}
                  {!it.options && it.answer && <div className="mt-1 line-clamp-2 text-[12px] text-emerald-700">Ans: {it.answer}</div>}
                  <div className="mt-1 flex gap-1.5 text-[10.5px]"><span className="rounded bg-slate-100 px-1.5">{it.type}</span><span className={cn("rounded px-1.5 capitalize", DIFF_TONE[it.difficulty || "medium"])}>{it.difficulty}</span>{it.chapter && <span className="rounded bg-slate-100 px-1.5">{it.chapter}</span>}{it.needsReview && <span className="rounded bg-amber-100 px-1.5 text-amber-800">check</span>}</div>
                </div>
                <Button size="sm" onClick={() => onPick(it)}>Use this</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/* ---------------- print ---------------- */
function PrintModal({ open, paper, setCode, onClose }: { open: boolean; paper: Paper; setCode: string; onClose: () => void }) {
  const codes = Object.keys(paper.sets);
  const [sets, setSets] = React.useState<string[]>([setCode]);
  const [views, setViews] = React.useState<string[]>(["paper"]);
  const [font, setFont] = React.useState(paper.settings?.fontSize || 14);
  const [dys, setDys] = React.useState(!!paper.settings?.dyslexiaFont);
  React.useEffect(() => { if (open) { setSets(codes.length > 1 ? codes : [setCode]); setViews(["paper"]); setFont(paper.settings?.fontSize || 14); }   }, [open]);
  const tog = (arr: string[], v: string, f: (x: string[]) => void) => f(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const go = () => printDocumentHtml(printBundle(paper, sets, ["paper", "key", "scheme"].filter((v) => views.includes(v)) as any, { fontSize: font, dyslexia: dys }), `${paper.code} ${paper.title}`);
  return (
    <Modal open={open} onClose={onClose} eyebrow={paper.code} title="Print or save as PDF"
      footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button icon={Printer} disabled={!sets.length || !views.length} onClick={go}>Print / Save PDF</Button></>}>
      <div className="space-y-3 text-[12.5px]">
        {codes.length > 1 && <div><div className="mb-1 font-semibold text-lx-navy">Sets</div><div className="flex gap-3">{codes.map((c) => <label key={c} className="flex items-center gap-1.5"><input type="checkbox" className="accent-[#1E2A78]" checked={sets.includes(c)} onChange={() => tog(sets, c, setSets)} />Set {c}</label>)}</div></div>}
        <div><div className="mb-1 font-semibold text-lx-navy">Include</div>
          <div className="flex flex-wrap gap-3">{[["paper", "Question paper"], ["key", "Answer key"], ["scheme", "Marking scheme"]].map(([v, l]) => <label key={v} className="flex items-center gap-1.5"><input type="checkbox" className="accent-[#1E2A78]" checked={views.includes(v)} onChange={() => tog(views, v, setViews)} />{l}</label>)}</div></div>
        <Field label={`Font size — ${font}px`} hint="Use 16–18px for large-print copies."><input type="range" min={11} max={20} value={font} onChange={(e) => setFont(+e.target.value)} className="w-full accent-[#1E2A78]" /></Field>
        <Toggle checked={dys} onChange={setDys} label="Dyslexia-friendly layout" />
        <p className="text-[11.5px] text-slate-500">Each set and each document starts on a new A4 page. In the print window choose <b>Save as PDF</b> to download a PDF.</p>
      </div>
    </Modal>
  );
}

/* ---------------- convert to quiz / homework ---------------- */
function ConvertModal({ open, paper, types, onClose, onDone }: { open: boolean; paper: Paper; types: any; onClose: () => void; onDone: (p: Paper) => void }) {
  const [kind, setKind] = React.useState<"quiz" | "homework">("quiz");
  const [count, setCount] = React.useState(10);
  const [qt, setQt] = React.useState<string[]>(["mcq"]);
  const [diff, setDiff] = React.useState("");
  const [dur, setDur] = React.useState(15);
  const [due, setDue] = React.useState(3);
  const [note, setNote] = React.useState("");
  const [fresh, setFresh] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const objective = Object.entries(types || {}).filter(([, v]: any) => v.objective);
  async function go() {
    setBusy(true);
    try { const p = await ps<Paper>(`/papers/${paper.id}/convert`, "POST", { kind, count, types: qt, difficulty: diff || undefined, duration: dur, dueDays: due, parentNote: note, fresh }); toast({ title: `${kind === "quiz" ? "Quiz" : "Homework"} created`, description: p.code }); onDone(p); }
    catch (e: any) { toast({ title: "Could not create", description: e.message, variant: "destructive" }); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} eyebrow={`From ${paper.code}`} title="Make a quiz or homework from this paper"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={busy ? Loader2 : Wand2} disabled={busy || (kind === "quiz" && !qt.length)} onClick={go}>Create {kind}</Button></>}>
      <div className="space-y-3">
        <Segmented value={kind} onChange={(k) => { setKind(k); setCount(k === "quiz" ? 10 : 8); setDur(k === "quiz" ? 15 : 40); }} options={[{ value: "quiz", label: <span className="flex items-center gap-1"><Zap className="h-3.5 w-3.5" />Quick quiz</span> }, { value: "homework", label: <span className="flex items-center gap-1"><BookOpen className="h-3.5 w-3.5" />Homework</span> }]} />
        <p className="text-[12px] text-slate-500">Uses the same chapters ({(paper.chapters || []).map((c: any) => c.title).join(", ")}).</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Number of questions"><input type="number" min={3} max={40} className={inputCls} value={count} onChange={(e) => setCount(Math.max(3, Math.min(40, +e.target.value || 3)))} /></Field>
          <Field label={kind === "quiz" ? "Time (minutes)" : "Estimated time (minutes)"}><input type="number" min={5} className={inputCls} value={dur} onChange={(e) => setDur(Math.max(5, +e.target.value || 5))} /></Field>
        </div>
        {kind === "quiz" && <div><div className="mb-1 text-[12.5px] font-medium text-lx-navy">Question types</div><div className="flex flex-wrap gap-x-4 gap-y-1">{objective.map(([k, v]: any) => <label key={k} className="flex items-center gap-1.5 text-[12.5px]"><input type="checkbox" className="accent-[#1E2A78]" checked={qt.includes(k)} onChange={() => setQt(qt.includes(k) ? qt.filter((x) => x !== k) : [...qt, k])} />{v.label}</label>)}</div></div>}
        <Field label="Difficulty"><select className={inputCls} value={diff} onChange={(e) => setDiff(e.target.value)}><option value="">Mixed (40% easy, 40% medium, 20% hard)</option><option value="easy">All easy — practice / revision</option><option value="medium">All medium</option><option value="hard">All hard — challenge</option></select></Field>
        {kind === "homework" && <>
          <Field label="Submit within (days)"><input type="number" min={1} className={inputCls} value={due} onChange={(e) => setDue(Math.max(1, +e.target.value || 1))} /></Field>
          <Field label="Note for parents (optional)"><textarea rows={2} className={cn(inputCls, "h-auto py-2")} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </>}
        <Toggle checked={fresh} onChange={setFresh} label="Avoid questions already in the paper" hint="So the quiz or homework does not give away the exam." />
      </div>
    </Modal>
  );
}

/* ---------------- allot sets to students ---------------- */
function AllotModal({ open, paper, onClose }: { open: boolean; paper: Paper; onClose: () => void }) {
  const [sections, setSections] = React.useState<any[] | null>(null);
  const [pick, setPick] = React.useState<number[]>([]);
  const [pattern, setPattern] = React.useState<"roll" | "bench" | "random">("bench");
  const [result, setResult] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const codes = Object.keys(paper.sets);
  const loadAllot = () => ps<any>(`/papers/${paper.id}/allotments`).then(setResult).catch(() => setResult(null));
  React.useEffect(() => {
    if (!open) return;
    ps<any[]>("/sections").then((s) => { setSections(s); setPick(s.filter((x) => x.grade === paper.grade).map((x) => x.id)); }).catch(() => setSections([]));
    loadAllot();
     
  }, [open]);
  async function allot() {
    setBusy(true);
    try { const r = await ps<any>(`/papers/${paper.id}/allot`, "POST", { sectionIds: pick, pattern }); toast({ title: `${r.allotted} students allotted`, description: codes.length > 1 ? `Sets ${codes.join(", ")}` : "" }); await loadAllot(); }
    catch (e: any) { toast({ title: "Could not allot", description: e.message, variant: "destructive" }); } finally { setBusy(false); }
  }
  const list = (sections || []).filter((s) => showAll || s.grade === paper.grade);
  const sameGrade = (sections || []).some((s) => s.grade === paper.grade);
  return (
    <Modal open={open} onClose={onClose} wide eyebrow={paper.code} title={codes.length > 1 ? "Allot question paper sets to students" : "Assign to class sections"}
      footer={<>
        {result?.rows?.length > 0 && <Button variant="outline" icon={Printer} className="mr-auto" onClick={() => printDocumentHtml(allotmentDocument(paper, result.rows, paper.header?.school || ""), "Set allotment")}>Print allotment / seating list</Button>}
        <Button variant="outline" onClick={onClose}>Close</Button>
        <Button icon={busy ? Loader2 : Users} disabled={busy || !pick.length} onClick={allot}>{result?.rows?.length ? "Allot again" : "Allot"}</Button>
      </>}>
      <div className="space-y-3">
        {!sections ? <LoadingSkeleton rows={3} /> : (
          <>
            <div className="flex items-center justify-between">
              <div className="text-[12.5px] font-semibold text-lx-navy">Class sections {!showAll && sameGrade ? `· ${paper.grade}` : ""}</div>
              <label className="flex items-center gap-1.5 text-[12px] text-slate-600"><input type="checkbox" className="accent-[#1E2A78]" checked={showAll || !sameGrade} onChange={(e) => setShowAll(e.target.checked)} />Show all grades</label>
            </div>
            <div className="grid max-h-52 gap-1.5 overflow-y-auto lx-scroll sm:grid-cols-3">
              {(sameGrade ? list : sections).map((s) => (
                <label key={s.id} className={cn("flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[12.5px]", pick.includes(s.id) ? "border-[#1E2A78] bg-[#F3F5FD]" : "border-lx-border")}>
                  <span className="flex items-center gap-2"><input type="checkbox" className="accent-[#1E2A78]" checked={pick.includes(s.id)} onChange={() => setPick(pick.includes(s.id) ? pick.filter((x) => x !== s.id) : [...pick, s.id])} />{s.grade} – {s.section}</span>
                  <span className="text-[11px] text-slate-400">{s.students}</span>
                </label>
              ))}
            </div>
          </>
        )}
        {codes.length > 1 && (
          <div>
            <div className="mb-1 text-[12.5px] font-semibold text-lx-navy">How to give out the sets</div>
            <div className="grid gap-1.5 sm:grid-cols-3">
              {[
                { v: "bench", t: "Bench pairs", d: `Two students on one bench always get different sets (${codes.join(", ")}).` },
                { v: "roll", t: "By roll number", d: `${codes.join(", ")}, ${codes.join(", ")}… down the roll list.` },
                { v: "random", t: "Random", d: "Sets shuffled at random, still balanced." },
              ].map((o) => (
                <button key={o.v} type="button" onClick={() => setPattern(o.v as any)} className={cn("rounded-xl border p-2.5 text-left", pattern === o.v ? "border-[#1E2A78] bg-[#F3F5FD]" : "border-lx-border hover:border-[#9AA6CF]")}>
                  <div className="text-[12.5px] font-bold text-[#0B1020]">{o.t}</div><div className="text-[11.5px] text-slate-500">{o.d}</div>
                </button>
              ))}
            </div>
          </div>
        )}
        {result?.rows?.length > 0 && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
            <div className="flex flex-wrap items-center gap-3 text-[12.5px]"><b className="text-emerald-900">{result.rows.length} students allotted</b>{Object.entries(result.summary || {}).map(([k, v]) => <span key={k} className="rounded-full bg-white px-2 py-0.5 font-semibold text-emerald-800">Set {k}: {v as any}</span>)}</div>
            <div className="mt-2 max-h-52 overflow-y-auto lx-scroll">
              <table className="w-full text-[12px]"><thead><tr className="text-left text-slate-500"><th className="py-1">Class</th><th>Seat</th><th>Roll</th><th>Student</th><th>Set</th></tr></thead>
                <tbody>{result.rows.slice(0, 80).map((r: any) => <tr key={r.student_id} className="border-t border-emerald-100"><td className="py-0.5">{r.grade} {r.section}</td><td>{r.seat_no}</td><td>{r.roll_no ?? "—"}</td><td>{r.name}</td><td className="font-bold">{r.set_code}</td></tr>)}</tbody></table>
              {result.rows.length > 80 && <p className="mt-1 text-[11px] text-slate-500">…and {result.rows.length - 80} more — print the list for everyone.</p>}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ---------------- compare sets ---------------- */
function CompareModal({ open, paper, onClose }: { open: boolean; paper: Paper; onClose: () => void }) {
  if (!open) return null;
  const codes = Object.keys(paper.sets);
  const rows: { sec: string; n: number; cells: string[] }[] = [];
  const first = paper.sets[codes[0]];
  first.sections.forEach((s: any, si: number) => {
    const max = Math.max(...codes.map((c) => paper.sets[c].sections[si]?.items.length || 0));
    for (let i = 0; i < max; i++) rows.push({ sec: s.key, n: i + 1, cells: codes.map((c) => paper.sets[c].sections[si]?.items[i]?.text || "—") });
  });
  return (
    <Modal open={open} onClose={onClose} wide eyebrow={paper.code} title="Compare sets side by side">
      <div className="overflow-x-auto">
        <table className="w-full text-[12px]">
          <thead><tr className="text-left text-slate-500"><th className="w-12 py-1">Q</th>{codes.map((c) => <th key={c}>Set {c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => {
            const same = new Set(r.cells.map(norm)).size < r.cells.length;
            return <tr key={i} className={cn("border-t border-lx-border align-top", same && paper.setMode !== "shuffle" && "bg-amber-50")}><td className="py-1.5 font-bold text-slate-500">{r.sec}{r.n}</td>{r.cells.map((t, j) => <td key={j} className="py-1.5 pr-3"><span className="line-clamp-3">{t}</span></td>)}</tr>;
          })}</tbody>
        </table>
      </div>
      <p className="mt-2 text-[11.5px] text-slate-500">{paper.setMode === "shuffle" ? "Shuffled sets: same questions in a different order." : "Rows in amber have the same question in two sets."}</p>
    </Modal>
  );
}

function ReturnModal({ open, onClose, onReturn }: { open: boolean; onClose: () => void; onReturn: (n: string) => void }) {
  const [note, setNote] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Return to the teacher" eyebrow="Exam cell review"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="danger" icon={RotateCcw} disabled={!note.trim()} onClick={() => onReturn(note.trim())}>Return with note</Button></>}>
      <Field label="What should be changed?" required><textarea rows={4} className={cn(inputCls, "h-auto py-2")} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Section C is too long; add one more application question from Chapter 4." /></Field>
    </Modal>
  );
}
