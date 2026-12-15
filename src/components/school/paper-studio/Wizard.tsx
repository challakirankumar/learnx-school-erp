"use client";
import React from "react";
import {
  ArrowLeft, ArrowRight, BookOpen, CheckSquare, ChevronDown, ChevronUp, ClipboardList, FileText, GraduationCap, Info, Layers, ListChecks, Loader2, Plus,
  Shuffle, Sparkles, Square, Trash2, Wand2, Zap, Copy, Scale,
} from "lucide-react";
import { Banner, Button, EmptyState, Field, inputCls, LoadingSkeleton, Panel, SearchInput } from "../shared";
import { Chip, Num, Segmented, Toggle, fmtMin, ps, RICH_LABEL, RICH_TONE } from "./common";
import { cn } from "@/lib/utils";

export type Kind = "paper" | "quiz" | "homework";
export type SectionSpec = { key: string; type: string; title: string; instruction: string; count: number; marks: number; easy: number; medium: number; hard: number; attempt: number | null; orChoice: boolean };
export type Draft = {
  kind: Kind; board: string; grade: string; year: string; subject: string; chapterIds: string[];
  templateId: string; sections: SectionSpec[]; sets: string[]; setMode: "parallel" | "graded" | "shuffle";
  title: string; examName: string; examDate: string; duration: number; instructions: string;
  showNameBox: boolean; showRollBox: boolean; answerLines: boolean; showMarks: boolean; dueDays: number; parentNote: string;
};

export const blankDraft = (kind: Kind, board: string, year: string): Draft => ({
  kind, board, grade: "", year, subject: "", chapterIds: [], templateId: "", sections: [], sets: ["A"], setMode: "parallel",
  title: "", examName: "", examDate: "", duration: kind === "quiz" ? 15 : kind === "homework" ? 40 : 90, instructions: "",
  showNameBox: true, showRollBox: true, answerLines: kind !== "quiz", showMarks: true, dueDays: 3, parentNote: "",
});

const sum = (s: SectionSpec[]) => s.reduce((a, x) => a + (x.attempt && x.attempt < x.count ? x.attempt : x.count) * x.marks, 0);

/* ======================= Step 1 — Curriculum ======================= */
export function CurriculumStep({ catalog, draft, set, onNext }: { catalog: any; draft: Draft; set: (p: Partial<Draft>) => void; onNext: () => void }) {
  const boards: any[] = catalog.boards || [];
  const board = boards.find((b) => b.code === draft.board) || boards[0];
  const [syl, setSyl] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    if (!draft.board || !draft.grade) { setSyl(null); return; }
    let live = true;
    setLoading(true); setErr("");
    ps(`/syllabus?board=${encodeURIComponent(draft.board)}&grade=${encodeURIComponent(draft.grade)}`)
      .then((d) => { if (!live) return; setSyl(d); if (draft.subject && !d.subjects.some((s: any) => s.name === draft.subject)) set({ subject: "", chapterIds: [] }); })
      .catch((e) => live && setErr(e.message)).finally(() => live && setLoading(false));
    return () => { live = false; };
     
  }, [draft.board, draft.grade]);

  const subject = syl?.subjects?.find((s: any) => s.name === draft.subject);
  const chapters: any[] = subject?.chapters || [];
  const shown = q ? chapters.filter((c) => (c.title + " " + c.topics.join(" ")).toLowerCase().includes(q.toLowerCase())) : chapters;
  const regions = Array.from(new Set(boards.map((b) => b.region)));
  const toggle = (id: string) => set({ chapterIds: draft.chapterIds.includes(id) ? draft.chapterIds.filter((x) => x !== id) : [...draft.chapterIds, id] });
  const picked = chapters.filter((c) => draft.chapterIds.includes(c.id));

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <Panel title="1 · Education board" subtitle="The board decides the syllabus, chapter list and the paper pattern.">
          <div className="space-y-3">
            {regions.map((r) => (
              <div key={r}>
                <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{r}</div>
                <div className="flex flex-wrap gap-1.5">
                  {boards.filter((b) => b.region === r).map((b) => (
                    <Chip key={b.code} active={draft.board === b.code} title={b.full} onClick={() => set({ board: b.code, grade: b.grades.some((g: any) => g.name === draft.grade) ? draft.grade : "", subject: "", chapterIds: [] })}>
                      {b.name}{b.code === catalog.schoolBoard && <span className={cn("rounded px-1 text-[10px] font-bold", draft.board === b.code ? "bg-white/20" : "bg-lx-selected text-lx-primary")}>School</span>}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {board && <p className="mt-3 text-[12px] text-slate-500"><b className="text-lx-navy">{board.full}</b>{board.exam ? ` · ${board.exam}` : ""}</p>}
        </Panel>

        <Panel title="2 · Grade and academic year" actions={
          <select aria-label="Academic year" className={cn(inputCls, "h-8 w-36")} value={draft.year} onChange={(e) => set({ year: e.target.value })}>
            {(catalog.years?.length ? catalog.years : [catalog.currentYear]).map((y: string) => <option key={y} value={y}>{y}{y === catalog.currentYear ? " (current)" : ""}</option>)}
          </select>}>
          <div className="flex flex-wrap gap-1.5">
            {(board?.grades || []).map((g: any) => (
              <Chip key={g.name} active={draft.grade === g.name} onClick={() => set({ grade: g.name, subject: "", chapterIds: [] })}>{g.name}</Chip>
            ))}
          </div>
        </Panel>

        <Panel title="3 · Subject" subtitle={syl ? `${syl.subjects.length} subjects for ${syl.grade.name}` : "Choose a grade first."}>
          {loading ? <LoadingSkeleton rows={2} /> : err ? <Banner tone="danger">{err}</Banner> : !syl ? (
            <p className="text-[12.5px] text-slate-500">Pick a board and a grade to see the subjects and the current syllabus.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {syl.subjects.map((s: any) => (
                <button key={s.name} type="button" onClick={() => set({ subject: s.name, chapterIds: [] })}
                  className={cn("rounded-xl border p-3 text-left transition-all", draft.subject === s.name ? "border-[#1E2A78] bg-[#F3F5FD] shadow-[0_6px_16px_rgba(30,42,120,.12)]" : "border-lx-border bg-white hover:border-[#9AA6CF]")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-bold text-[#0B1020]">{s.name}</span>
                    {draft.subject === s.name && <CheckSquare className="h-4 w-4 text-[#1E2A78]" />}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-slate-500">{s.chapters.length} chapters · {s.status === "outline" ? "outline" : s.status === "registry" ? "board registry" : s.status === "school" ? "school syllabus" : "textbook contents"}{s.edited ? " · edited" : ""}</div>
                </button>
              ))}
            </div>
          )}
        </Panel>

        {subject && (
          <Panel title="4 · Chapters" subtitle={subject.source}
            actions={<>
              <SearchInput value={q} onChange={setQ} placeholder="Search chapters or topics" className="w-56" />
              <Button size="sm" variant="outline" icon={CheckSquare} onClick={() => set({ chapterIds: Array.from(new Set([...draft.chapterIds, ...shown.map((c) => c.id)])) })}>Select all</Button>
              <Button size="sm" variant="ghost" onClick={() => set({ chapterIds: [] })}>Clear</Button>
            </>}>
            {subject.status === "outline" && (
              <div className="mb-3"><Banner tone="warn" title="Outline syllabus">These chapters follow the core grade-level sequence. Check them against your textbook; the exam cell can edit them in the Syllabus tab.</Banner></div>
            )}
            {!shown.length ? <EmptyState title="No chapters match" /> : (
              <ul className="divide-y divide-lx-border rounded-xl border border-lx-border">
                {shown.map((c) => {
                  const on = draft.chapterIds.includes(c.id);
                  return (
                    <li key={c.id} className={cn("px-3 py-2.5 transition-colors", on && "bg-[#F5F7FD]")}>
                      <div className="flex items-start gap-3">
                        <button type="button" onClick={() => toggle(c.id)} aria-pressed={on} aria-label={`Select ${c.title}`} className="mt-0.5 text-[#1E2A78]">
                          {on ? <CheckSquare className="h-[18px] w-[18px]" /> : <Square className="h-[18px] w-[18px] text-slate-400" />}
                        </button>
                        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => toggle(c.id)}>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-400">{String(c.order).padStart(2, "0")}</span>
                            <span className="text-[13px] font-semibold text-[#0B1020]">{c.title}</span>
                            <span className={cn("rounded-full border px-1.5 py-px text-[10px] font-bold", RICH_TONE[c.richness])} title={RICH_LABEL[c.richness]}>{c.richness}</span>
                          </div>
                          {c.topics?.length > 0 && <div className={cn("mt-0.5 text-[11.5px] text-slate-500", !open[c.id] && "line-clamp-1")}>{c.topics.join(" · ")}</div>}
                        </button>
                        {c.topics?.length > 3 && (
                          <button type="button" className="text-slate-400 hover:text-lx-navy" aria-label="Show topics" onClick={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))}>
                            {open[c.id] ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-slate-500"><Info className="h-3.5 w-3.5" />Pool size: <b>rich</b> = worked generators and concept notes; <b>basic</b> = fewer ready questions, so check the paper more carefully.</p>
          </Panel>
        )}
      </div>

      <aside className="xl:sticky xl:top-3 xl:self-start">
        <Panel title="Your selection">
          <dl className="space-y-2 text-[12.5px]">
            <Row k="Document" v={draft.kind === "paper" ? "Question paper" : draft.kind === "quiz" ? "Quiz" : "Homework"} />
            <Row k="Board" v={board?.name} />
            <Row k="Grade" v={draft.grade} />
            <Row k="Session" v={draft.year} />
            <Row k="Subject" v={draft.subject} />
            <Row k="Chapters" v={picked.length ? `${picked.length} selected` : ""} />
          </dl>
          {picked.length > 0 && (
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto lx-scroll">
              {picked.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F5F7FD] px-2 py-1 text-[11.5px] text-lx-navy"><span className="truncate">{c.title}</span><button className="text-slate-400 hover:text-red-500" onClick={() => toggle(c.id)} aria-label="Remove">×</button></li>)}
            </ul>
          )}
          <Button className="mt-3 w-full" icon={ArrowRight} disabled={!draft.subject || !draft.chapterIds.length} onClick={onNext}>Next: Blueprint</Button>
          {!draft.chapterIds.length && <p className="mt-1.5 text-center text-[11px] text-slate-400">Choose at least one chapter.</p>}
        </Panel>
      </aside>
    </div>
  );
}

function Row({ k, v }: { k: string; v?: React.ReactNode }) {
  return <div className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className={cn("text-right font-semibold", v ? "text-[#0B1020]" : "text-slate-300")}>{v || "—"}</dd></div>;
}

/* ======================= Step 2 — Blueprint ======================= */
export function BlueprintStep({ catalog, draft, set, onBack, onGenerate, busy }: { catalog: any; draft: Draft; set: (p: Partial<Draft>) => void; onBack: () => void; onGenerate: () => void; busy: boolean }) {
  const types: Record<string, any> = catalog.types || {};
  const [tpl, setTpl] = React.useState<any>(null);
  React.useEffect(() => {
    let live = true;
    ps(`/templates?board=${encodeURIComponent(draft.board)}&grade=${encodeURIComponent(draft.grade)}&subject=${encodeURIComponent(draft.subject)}`).then((d) => {
      if (!live) return;
      setTpl(d);
      if (!draft.sections.length) {
        const first = d.templates.find((t: any) => t.kind === draft.kind) || (draft.kind === "quiz" ? quickQuiz(d.band) : d.templates[0]);
        if (first) apply(first);
      }
    }).catch(() => setTpl({ templates: [] }));
    return () => { live = false; };
     
  }, [draft.board, draft.grade, draft.subject, draft.kind]);

  function apply(t: any) {
    set({ templateId: t.id, sections: t.sections.map((s: any) => ({ ...s })), duration: t.duration || draft.duration, examName: draft.examName || (t.kind === "paper" ? t.name : "") });
  }
  const templates = (tpl?.templates || []).filter((t: any) => (draft.kind === "paper" ? t.kind === "paper" : t.kind === draft.kind));
  if (draft.kind === "quiz" && tpl && !templates.length) templates.push(quickQuiz(tpl.band));

  const upd = (i: number, p: Partial<SectionSpec>) => {
    const s = draft.sections.map((x, j) => {
      if (j !== i) return x;
      const n = { ...x, ...p };
      if (p.type && p.type !== x.type) { n.title = types[p.type]?.label || n.title; n.instruction = types[p.type]?.instruction || n.instruction; n.marks = types[p.type]?.marks || n.marks; }
      if (p.count !== undefined) Object.assign(n, spread(n.count, x));
      if (p.easy !== undefined || p.hard !== undefined) n.medium = Math.max(0, n.count - n.easy - n.hard);
      if (p.medium !== undefined) n.hard = Math.max(0, n.count - n.easy - n.medium);
      if (n.attempt && n.attempt >= n.count) n.attempt = null;
      return n;
    });
    set({ sections: s, templateId: "custom" });
  };
  const move = (i: number, d: number) => { const s = [...draft.sections]; const [x] = s.splice(i, 1); s.splice(i + d, 0, x); set({ sections: relabel(s), templateId: "custom" }); };
  const remove = (i: number) => set({ sections: relabel(draft.sections.filter((_, j) => j !== i)), templateId: "custom" });
  const add = () => set({ sections: relabel([...draft.sections, { key: "", type: "short", title: types.short?.label || "Short answer", instruction: types.short?.instruction || "", count: 3, marks: 3, easy: 1, medium: 1, hard: 1, attempt: null, orChoice: false }]), templateId: "custom" });

  const total = sum(draft.sections);
  const qn = draft.sections.reduce((a, x) => a + x.count, 0);
  const diff = draft.sections.reduce((a, x) => ({ easy: a.easy + x.easy * x.marks, medium: a.medium + x.medium * x.marks, hard: a.hard + x.hard * x.marks }), { easy: 0, medium: 0, hard: 0 });
  const dt = diff.easy + diff.medium + diff.hard || 1;
  const bad = draft.sections.filter((x) => x.easy + x.medium + x.hard !== x.count);

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_330px]">
      <div className="space-y-4">
        <Panel title="Start from a pattern" subtitle={`Patterns for ${draft.grade} ${draft.subject}. Pick one, then change anything below.`}>
          {!tpl ? <LoadingSkeleton rows={1} /> : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {templates.map((t: any) => (
                <button key={t.id} type="button" onClick={() => apply(t)}
                  className={cn("rounded-xl border p-3 text-left transition-all", draft.templateId === t.id ? "border-[#1E2A78] bg-[#F3F5FD] shadow-[0_6px_16px_rgba(30,42,120,.12)]" : "border-lx-border bg-white hover:border-[#9AA6CF]")}>
                  <div className="flex items-center gap-2"><ClipboardList className="h-4 w-4 text-[#1E2A78]" /><span className="text-[13px] font-bold text-[#0B1020]">{t.name}</span></div>
                  <div className="mt-1 text-[11.5px] text-slate-500">{t.marks ? `${t.marks} marks · ` : ""}{fmtMin(t.duration)} · {t.sections.length} sections</div>
                  <div className="mt-1.5 flex flex-wrap gap-1">{t.sections.map((s: any) => <span key={s.key} className="rounded bg-slate-100 px-1.5 py-px text-[10.5px] font-semibold text-slate-600">{types[s.type]?.short || s.type}×{s.count}</span>)}</div>
                </button>
              ))}
              <button type="button" onClick={() => set({ templateId: "custom", sections: [] })}
                className={cn("flex flex-col items-start justify-center rounded-xl border border-dashed p-3 text-left", draft.templateId === "custom" && !draft.sections.length ? "border-[#1E2A78] bg-[#F3F5FD]" : "border-lx-border hover:border-[#9AA6CF]")}>
                <div className="flex items-center gap-2"><Plus className="h-4 w-4 text-[#1E2A78]" /><span className="text-[13px] font-bold text-[#0B1020]">Build your own</span></div>
                <div className="mt-1 text-[11.5px] text-slate-500">Start empty and add sections.</div>
              </button>
            </div>
          )}
        </Panel>

        <Panel title="Sections and marks" subtitle="Each row is one section of the paper. Easy / medium / hard is the number of questions at each level."
          actions={<Button size="sm" variant="soft" icon={Plus} onClick={add}>Add section</Button>}>
          {!draft.sections.length ? <EmptyState icon={Layers} title="No sections yet" description="Pick a pattern above or add a section." action={<Button size="sm" icon={Plus} onClick={add}>Add section</Button>} /> : (
            <div className="space-y-2">
              {draft.sections.map((s, i) => (
                <div key={i} className="rounded-xl border border-lx-border bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-7 min-w-7 items-center justify-center rounded-lg bg-[#1E2A78] px-1.5 text-[12px] font-bold text-white">{s.key}</span>
                    <select aria-label="Question type" value={s.type} onChange={(e) => upd(i, { type: e.target.value })} className={cn(inputCls, "h-8 w-52")}>
                      {Object.entries(types).map(([k, v]: any) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                    <input aria-label="Section title" value={s.title} onChange={(e) => upd(i, { title: e.target.value })} className={cn(inputCls, "h-8 min-w-40 flex-1")} />
                    <div className="ml-auto flex items-center gap-1">
                      <button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-lx-navy disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ChevronUp className="h-4 w-4" /></button>
                      <button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-lx-navy disabled:opacity-30" disabled={i === draft.sections.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ChevronDown className="h-4 w-4" /></button>
                      <button className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => remove(i)} aria-label="Remove section"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-slate-600">
                    <label className="flex items-center gap-1.5">Questions <Num label="Questions" value={s.count} min={1} max={60} onChange={(n) => upd(i, { count: n })} /></label>
                    <label className="flex items-center gap-1.5">Marks each <Num label="Marks each" value={s.marks} min={1} max={20} onChange={(n) => upd(i, { marks: n })} /></label>
                    <span className="flex items-center gap-1.5"><span className="rounded bg-emerald-50 px-1.5 text-emerald-700">Easy</span><Num label="Easy" value={s.easy} max={s.count} onChange={(n) => upd(i, { easy: Math.min(n, s.count - s.hard) })} /></span>
                    <span className="flex items-center gap-1.5"><span className="rounded bg-amber-50 px-1.5 text-amber-700">Medium</span><Num label="Medium" value={s.medium} max={s.count} onChange={(n) => upd(i, { medium: Math.min(n, s.count - s.easy) })} /></span>
                    <span className="flex items-center gap-1.5"><span className="rounded bg-rose-50 px-1.5 text-rose-700">Hard</span><Num label="Hard" value={s.hard} max={s.count} onChange={(n) => upd(i, { hard: Math.min(n, s.count - s.easy) })} /></span>
                    <label className="flex items-center gap-1.5" title="Students answer only this many questions of the section">Attempt any
                      <Num label="Attempt any" value={s.attempt || 0} max={Math.max(0, s.count - 1)} onChange={(n) => upd(i, { attempt: n || null })} />
                    </label>
                    {!["mcq", "tf", "fill", "match", "picture", "assertion"].includes(s.type) && (
                      <label className="flex cursor-pointer items-center gap-1.5" title="Each question gets an OR alternative of the same marks"><input type="checkbox" checked={s.orChoice} onChange={(e) => upd(i, { orChoice: e.target.checked })} className="accent-[#1E2A78]" />Internal choice (OR)</label>
                    )}
                    <span className="ml-auto font-bold text-[#0B1020]">{(s.attempt || s.count) * s.marks} marks</span>
                  </div>
                  <input aria-label="Section instruction" value={s.instruction} onChange={(e) => upd(i, { instruction: e.target.value })} placeholder="Instruction for students" className={cn(inputCls, "mt-2 h-8 text-[12px] italic")} />
                </div>
              ))}
            </div>
          )}
          {bad.length > 0 && <p className="mt-2 text-[12px] text-amber-700">Easy + medium + hard should add up to the number of questions in section {bad.map((b) => b.key).join(", ")}.</p>}
        </Panel>

        <Panel title={draft.kind === "homework" ? "Homework details" : draft.kind === "quiz" ? "Quiz details" : "Paper details"}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title"><input className={inputCls} value={draft.title} placeholder={`${draft.kind === "paper" ? "Examination" : draft.kind === "quiz" ? "Quiz" : "Homework"} — ${draft.subject}`} onChange={(e) => set({ title: e.target.value })} /></Field>
            {draft.kind === "paper" && <Field label="Examination name" hint="Printed in the header, e.g. Half-Yearly Examination"><input className={inputCls} value={draft.examName} onChange={(e) => set({ examName: e.target.value })} /></Field>}
            <Field label={draft.kind === "homework" ? "Set on" : "Date"}><input type="date" className={inputCls} value={draft.examDate} onChange={(e) => set({ examDate: e.target.value })} /></Field>
            <Field label={draft.kind === "homework" ? "Estimated time (minutes)" : "Duration (minutes)"}><input type="number" min={5} max={300} className={inputCls} value={draft.duration} onChange={(e) => set({ duration: Math.max(5, Math.min(300, +e.target.value || 0)) })} /></Field>
            {draft.kind === "homework" && <>
              <Field label="Submit within (days)"><input type="number" min={1} max={30} className={inputCls} value={draft.dueDays} onChange={(e) => set({ dueDays: Math.max(1, +e.target.value || 1) })} /></Field>
              <Field label="Note for parents (optional)"><input className={inputCls} value={draft.parentNote} onChange={(e) => set({ parentNote: e.target.value })} placeholder="e.g. Please let your child try first; help only if stuck." /></Field>
            </>}
          </div>
          <div className="mt-3">
            <Field label="General instructions" hint="One instruction per line. Leave empty to use the standard instructions for this grade."><textarea rows={3} className={cn(inputCls, "h-auto py-2")} value={draft.instructions} onChange={(e) => set({ instructions: e.target.value })} /></Field>
          </div>
          <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
            <Toggle checked={draft.showNameBox} onChange={(b) => set({ showNameBox: b })} label="Name box on the paper" />
            <Toggle checked={draft.showRollBox} onChange={(b) => set({ showRollBox: b })} label="Roll number and section boxes" />
            <Toggle checked={draft.answerLines} onChange={(b) => set({ answerLines: b })} label="Answer lines under written questions" hint="For papers answered on the question sheet." />
            <Toggle checked={draft.showMarks} onChange={(b) => set({ showMarks: b })} label="Show marks beside each question" />
          </div>
        </Panel>
      </div>

      <aside className="space-y-4 xl:sticky xl:top-3 xl:self-start">
        <Panel title="Blueprint summary">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat v={total} l="Marks" />
            <Stat v={qn} l="Questions" />
            <Stat v={fmtMin(draft.duration)} l="Time" />
          </div>
          <div className="mt-3">
            <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-500"><span>Difficulty by marks</span><span>{Math.round((diff.easy / dt) * 100)} / {Math.round((diff.medium / dt) * 100)} / {Math.round((diff.hard / dt) * 100)} %</span></div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className="bg-emerald-500" style={{ width: `${(diff.easy / dt) * 100}%` }} />
              <div className="bg-amber-400" style={{ width: `${(diff.medium / dt) * 100}%` }} />
              <div className="bg-rose-500" style={{ width: `${(diff.hard / dt) * 100}%` }} />
            </div>
          </div>
          <ul className="mt-3 space-y-1 text-[12px]">
            {draft.sections.map((s) => <li key={s.key} className="flex justify-between"><span className="text-slate-600">{s.key} · {types[s.type]?.short || s.type} × {s.count}{s.attempt ? ` (any ${s.attempt})` : ""}{s.orChoice ? " · OR" : ""}</span><b>{(s.attempt || s.count) * s.marks}</b></li>)}
          </ul>
        </Panel>

        {draft.kind === "paper" && (
          <Panel title="Question paper sets" subtitle="Different sets for students sitting next to each other.">
            <div className="flex gap-1.5">
              {["A", "B", "C", "D"].map((c) => (
                <Chip key={c} active={draft.sets.includes(c)} disabled={c === "A"} onClick={() => set({ sets: draft.sets.includes(c) ? draft.sets.filter((x) => x !== c) : ["A", "B", "C", "D"].filter((x) => x === c || draft.sets.includes(x)) })}>Set {c}</Chip>
              ))}
            </div>
            {draft.sets.length > 1 && (
              <div className="mt-3 space-y-1.5">
                {[
                  { v: "parallel", i: Copy, t: "Different questions, same level", d: "Every set has its own questions with the same blueprint and difficulty." },
                  { v: "shuffle", i: Shuffle, t: "Same questions, shuffled", d: "Same questions; the order of questions and options changes per set." },
                  { v: "graded", i: Scale, t: "Different questions, graded level", d: "New questions in every set; Set B is a little harder and Set C a little easier, for remedial or advanced groups." },
                ].map((o) => (
                  <button key={o.v} type="button" onClick={() => set({ setMode: o.v as any })}
                    className={cn("flex w-full items-start gap-2 rounded-xl border p-2.5 text-left", draft.setMode === o.v ? "border-[#1E2A78] bg-[#F3F5FD]" : "border-lx-border hover:border-[#9AA6CF]")}>
                    <o.i className="mt-0.5 h-4 w-4 shrink-0 text-[#1E2A78]" />
                    <span><span className="block text-[12.5px] font-bold text-[#0B1020]">{o.t}</span><span className="block text-[11.5px] text-slate-500">{o.d}</span></span>
                  </button>
                ))}
              </div>
            )}
          </Panel>
        )}

        <div className="flex gap-2">
          <Button variant="outline" icon={ArrowLeft} onClick={onBack}>Back</Button>
          <Button className="flex-1 hover:translate-y-0" icon={busy ? Loader2 : Wand2} disabled={busy || !draft.sections.length || bad.length > 0} onClick={onGenerate}>
            {busy ? "Generating…" : `Generate ${draft.kind === "paper" ? (draft.sets.length > 1 ? `${draft.sets.length} sets` : "paper") : draft.kind}`}
          </Button>
        </div>
      </aside>
    </div>
  );
}

function Stat({ v, l }: { v: React.ReactNode; l: string }) {
  return <div className="rounded-xl bg-[#F5F7FD] px-2 py-2"><div className="text-[18px] font-bold text-[#0B1020]">{v}</div><div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{l}</div></div>;
}

function relabel(s: SectionSpec[]) { return s.map((x, i) => ({ ...x, key: String.fromCharCode(65 + i) })); }
function spread(n: number, old: SectionSpec) {
  const t = old.easy + old.medium + old.hard || 1;
  const easy = Math.round((n * old.easy) / t), hard = Math.round((n * old.hard) / t);
  return { easy, hard: Math.min(hard, n - easy), medium: Math.max(0, n - easy - Math.min(hard, n - easy)) };
}
function quickQuiz(band: string) {
  const kg = band === "kg";
  const S = (key: string, type: string, count: number, marks: number, title: string, instruction: string, d: number[]) => ({ key, type, count, marks, title, instruction, easy: d[0], medium: d[1], hard: d[2], attempt: null, orChoice: false });
  return {
    id: "quiz-quick", name: "Quick quiz", kind: "quiz", marks: 10, duration: 15,
    sections: kg ? [S("A", "picture", 5, 1, "Look and tick", "Look at the picture and tick the right answer.", [5, 0, 0]), S("B", "fill", 5, 1, "Fill in the blanks", "Fill in the blanks.", [5, 0, 0])]
      : [S("A", "mcq", 6, 1, "Choose the correct answer", "Choose the correct option.", [3, 2, 1]), S("B", "tf", 4, 1, "True or False", "Write True or False.", [2, 2, 0])],
  };
}
export { sum as blueprintTotal };
export const KIND_ICON = { paper: FileText, quiz: Zap, homework: BookOpen };
