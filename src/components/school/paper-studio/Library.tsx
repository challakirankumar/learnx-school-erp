"use client";
import React from "react";
import { BookmarkPlus, Copy, FileText, Library as LibIcon, Loader2, Plus, RotateCcw, Save, Search, Sparkles, Trash2, ChevronUp, ChevronDown, Pencil, BookOpen, Zap, Users } from "lucide-react";
import { Banner, Button, EmptyState, ErrorState, Field, inputCls, LoadingSkeleton, Modal, Panel, SearchInput, TabBar } from "../shared";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Chip, DIFF_TONE, KIND_LABEL, Segmented, StatusPill, fmtDate, ps } from "./common";
import type { Item, Paper } from "./render";

const KIND_ICON: Record<string, any> = { paper: FileText, quiz: Zap, homework: BookOpen };

/* ======================= Saved papers ======================= */
export function SavedPapers({ onOpen, initialKind = "" }: { onOpen: (id: number) => void; initialKind?: string }) {
  const [kind, setKind] = React.useState(initialKind);
  const [status, setStatus] = React.useState("");
  const [q, setQ] = React.useState("");
  const [mine, setMine] = React.useState(false);
  const [data, setData] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const load = React.useCallback(() => {
    const p = new URLSearchParams(); if (kind) p.set("kind", kind); if (status) p.set("status", status); if (q) p.set("q", q); if (mine) p.set("mine", "1");
    setErr(""); ps<any>(`/papers?${p}`).then(setData).catch((e) => setErr(e.message));
  }, [kind, status, q, mine]);
  React.useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  const counts = (k: string) => (data?.counts || []).filter((c: any) => !k || c.kind === k).reduce((a: number, c: any) => a + c.n, 0);
  async function dup(id: number) { try { const p = await ps<Paper>(`/papers/${id}/duplicate`, "POST"); toast({ title: "Copy created", description: p.code }); load(); } catch (e: any) { toast({ title: "Could not copy", description: e.message, variant: "destructive" }); } }
  async function del(r: any) { if (!window.confirm(`Delete ${r.code} — ${r.title}?`)) return; try { await ps(`/papers/${r.id}`, "DELETE"); load(); } catch (e: any) { toast({ title: "Could not delete", description: e.message, variant: "destructive" }); } }
  return (
    <Panel title="Saved papers, quizzes and homework" actions={<>
      <SearchInput value={q} onChange={setQ} placeholder="Search title, code, subject" className="w-60" />
      <select aria-label="Status" className={cn(inputCls, "h-9 w-36")} value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">Any status</option>{["Draft", "Submitted", "Returned", "Approved", "Final"].map((s) => <option key={s}>{s}</option>)}
      </select>
      <Chip active={mine} onClick={() => setMine(!mine)}>Mine</Chip>
    </>}>
      <div className="mb-3"><TabBar value={kind} onChange={setKind} tabs={[{ key: "", label: "All", count: counts("") }, { key: "paper", label: "Question papers", count: counts("paper") }, { key: "quiz", label: "Quizzes", count: counts("quiz") }, { key: "homework", label: "Homework", count: counts("homework") }]} /></div>
      {err ? <ErrorState message={err} onRetry={load} /> : !data ? <LoadingSkeleton rows={5} /> : !data.rows.length ? (
        <EmptyState icon={FileText} title="Nothing here yet" description="Papers you generate are saved automatically and listed here." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead><tr className="border-b border-lx-border text-left text-[11px] font-bold uppercase tracking-wider text-slate-500"><th className="py-2 pr-3">Document</th><th className="pr-3">Class</th><th className="pr-3">Marks</th><th className="pr-3">Sets</th><th className="pr-3">Status</th><th className="pr-3">Updated</th><th /></tr></thead>
            <tbody>
              {data.rows.map((r: any) => {
                const I = KIND_ICON[r.kind] || FileText;
                return (
                  <tr key={r.id} className="cursor-pointer border-b border-lx-border/70 hover:bg-[#F7F9FE]" onClick={() => onOpen(r.id)}>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF1F8] text-[#1E2A78]"><I className="h-4 w-4" /></span>
                        <span className="min-w-0"><span className="block truncate font-semibold text-[#0B1020]">{r.title}</span><span className="font-mono text-[11px] text-slate-500">{r.code}</span> <span className="text-[11px] text-slate-400">· {KIND_LABEL[r.kind]} · {r.created_by}</span></span>
                      </div>
                    </td>
                    <td className="pr-3">{r.grade}<div className="text-[11px] text-slate-500">{r.subject}</div></td>
                    <td className="pr-3 font-semibold">{r.kind === "homework" ? "—" : r.total_marks}</td>
                    <td className="pr-3">{String(r.sets || "A").split(",").join(" · ")}{r.allotted > 0 && <div className="flex items-center gap-1 text-[11px] text-emerald-700"><Users className="h-3 w-3" />{r.allotted}</div>}</td>
                    <td className="pr-3"><StatusPill status={r.status} /></td>
                    <td className="pr-3 text-[11.5px] text-slate-500">{fmtDate(r.updated_at)}</td>
                    <td className="whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                      <button className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-lx-navy" title="Duplicate" onClick={() => dup(r.id)}><Copy className="h-4 w-4" /></button>
                      {!["Approved", "Final"].includes(r.status) && <button className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Delete" onClick={() => del(r)}><Trash2 className="h-4 w-4" /></button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/* ======================= Question bank ======================= */
function useCurriculum(catalog: any, initialBoard?: string) {
  const [board, setBoard] = React.useState(initialBoard || catalog.schoolBoard || "CBSE");
  const [grade, setGrade] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [syl, setSyl] = React.useState<any>(null);
  React.useEffect(() => {
    if (!grade) { setSyl(null); return; }
    let live = true;
    ps(`/syllabus?board=${encodeURIComponent(board)}&grade=${encodeURIComponent(grade)}`).then((d) => { if (live) { setSyl(d); if (!d.subjects.some((s: any) => s.name === subject)) setSubject(d.subjects[0]?.name || ""); } }).catch(() => live && setSyl(null));
    return () => { live = false; };
     
  }, [board, grade]);
  const b = (catalog.boards || []).find((x: any) => x.code === board);
  return { board, setBoard: (v: string) => { setBoard(v); setGrade(""); setSyl(null); }, grade, setGrade, subject, setSubject, syl, boardObj: b, reload: () => setGrade((g) => g) };
}

function CurriculumPickers({ c, catalog, withSubject = true }: { c: ReturnType<typeof useCurriculum>; catalog: any; withSubject?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Board" className={cn(inputCls, "h-9 w-48")} value={c.board} onChange={(e) => c.setBoard(e.target.value)}>{(catalog.boards || []).map((b: any) => <option key={b.code} value={b.code}>{b.name}</option>)}</select>
      <select aria-label="Grade" className={cn(inputCls, "h-9 w-36")} value={c.grade} onChange={(e) => c.setGrade(e.target.value)}><option value="">Grade…</option>{(c.boardObj?.grades || []).map((g: any) => <option key={g.name}>{g.name}</option>)}</select>
      {withSubject && <select aria-label="Subject" className={cn(inputCls, "h-9 w-48")} value={c.subject} disabled={!c.syl} onChange={(e) => c.setSubject(e.target.value)}>{(c.syl?.subjects || []).map((s: any) => <option key={s.name}>{s.name}</option>)}</select>}
    </div>
  );
}

export function QuestionBank({ catalog }: { catalog: any }) {
  const [tab, setTab] = React.useState<"school" | "explore">("school");
  return (
    <div className="space-y-3">
      <Segmented value={tab} onChange={setTab} options={[{ value: "school", label: <span className="flex items-center gap-1.5"><LibIcon className="h-3.5 w-3.5" />School question bank</span> }, { value: "explore", label: <span className="flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5" />Explore by chapter</span> }]} />
      {tab === "school" ? <SchoolBank catalog={catalog} /> : <Explore catalog={catalog} />}
    </div>
  );
}

function QuestionCard({ it, actions, types }: { it: Item; actions: React.ReactNode; types: any }) {
  return (
    <li className="rounded-xl border border-lx-border bg-white p-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {it.figure && <div className="mb-1.5 max-h-24 overflow-hidden [&_img]:max-h-24 [&_svg]:max-h-24" dangerouslySetInnerHTML={{ __html: it.figure.dataUrl ? `<img src="${it.figure.dataUrl}" alt=""/>` : it.figure.svg || "" }} />}
          <div className="whitespace-pre-line text-[13px] text-[#0B1020]">{it.text}</div>
          {it.options && <div className="mt-1 grid grid-cols-2 gap-x-4 text-[12px] text-slate-600">{it.options.map((o, i) => <span key={i} className={o === it.answer ? "font-semibold text-emerald-700" : ""}>({"abcdef"[i]}) {o}</span>)}</div>}
          {it.type === "match" && it.key && <div className="mt-1 text-[12px] text-slate-600">{it.key.map((k) => `${k.left} → ${k.right}`).join(" · ")}</div>}
          {!it.options && it.type !== "match" && it.answer && <div className="mt-1 line-clamp-2 whitespace-pre-line text-[12px] text-emerald-700">Ans: {it.answer}</div>}
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10.5px]"><span className="rounded bg-[#EEF1F8] px-1.5 font-semibold text-[#1E2A78]">{types?.[it.type]?.short || it.type}</span><span className={cn("rounded px-1.5 capitalize", DIFF_TONE[it.difficulty || "medium"])}>{it.difficulty || "medium"}</span><span className="rounded bg-slate-100 px-1.5">{it.marks} mark{it.marks > 1 ? "s" : ""}</span>{it.chapter && <span className="rounded bg-slate-100 px-1.5">{it.chapter}</span>}</div>
        </div>
        <div className="flex shrink-0 flex-col gap-1">{actions}</div>
      </div>
    </li>
  );
}

function SchoolBank({ catalog }: { catalog: any }) {
  const c = useCurriculum(catalog);
  const [type, setType] = React.useState("");
  const [q, setQ] = React.useState("");
  const [rows, setRows] = React.useState<any[] | null>(null);
  const load = React.useCallback(() => {
    const p = new URLSearchParams(); if (c.grade) { p.set("board", c.board); p.set("grade", c.grade); } if (c.grade && c.subject) p.set("subject", c.subject); if (type) p.set("type", type); if (q) p.set("q", q);
    ps<any[]>(`/bank?${p}`).then(setRows).catch(() => setRows([]));
  }, [c.board, c.grade, c.subject, type, q]);
  React.useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  return (
    <Panel title="School question bank" subtitle="Questions your teachers saved — reuse them in any paper (Question actions → Save to question bank, or Add from bank)."
      actions={<><CurriculumPickers c={c} catalog={catalog} /><select aria-label="Type" className={cn(inputCls, "h-9 w-40")} value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{Object.entries(catalog.types || {}).map(([k, v]: any) => <option key={k} value={k}>{v.label}</option>)}</select><SearchInput value={q} onChange={setQ} className="w-48" /></>}>
      {!rows ? <LoadingSkeleton rows={4} /> : !rows.length ? <EmptyState icon={BookmarkPlus} title="The bank is empty for this filter" description="Open a paper, click a question and choose Save to question bank. Or use Explore by chapter to add questions." /> : (
        <ul className="space-y-2">{rows.map((r) => <QuestionCard key={r.id} types={catalog.types} it={{ ...r.item, chapter: r.chapter_title }} actions={<>
          <span className="text-right text-[10.5px] text-slate-400">{r.grade}<br />{r.subject}<br />{r.created_by}</span>
          <button className="self-end rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Delete" onClick={async () => { if (window.confirm("Delete this question from the bank?")) { await ps(`/bank/${r.id}`, "DELETE"); load(); } }}><Trash2 className="h-4 w-4" /></button>
        </>} />)}</ul>
      )}
    </Panel>
  );
}

function Explore({ catalog }: { catalog: any }) {
  const c = useCurriculum(catalog);
  const [chapter, setChapter] = React.useState("");
  const [type, setType] = React.useState("mcq");
  const [diff, setDiff] = React.useState("medium");
  const [items, setItems] = React.useState<Item[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [saved, setSaved] = React.useState<Record<string, boolean>>({});
  const subject = c.syl?.subjects?.find((s: any) => s.name === c.subject);
  async function go() {
    setBusy(true); setErr("");
    try { const d = await ps<any>("/bank/explore", "POST", { board: c.board, grade: c.grade, subject: c.subject, chapterId: chapter || undefined, type, difficulty: diff, count: 12 }); setItems(d.items); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function save(it: Item) {
    try { await ps("/bank", "POST", { board: c.board, grade: c.grade, subject: c.subject, chapterId: it.chapterId, chapterTitle: it.chapter, item: it }); setSaved((s) => ({ ...s, [it.id]: true })); }
    catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); }
  }
  return (
    <Panel title="Explore questions by chapter" subtitle="Browse the question pool for any board, grade and chapter, and keep the good ones in the school bank.">
      <div className="flex flex-wrap items-end gap-2">
        <CurriculumPickers c={c} catalog={catalog} />
        <select aria-label="Chapter" className={cn(inputCls, "h-9 w-64")} value={chapter} disabled={!subject} onChange={(e) => setChapter(e.target.value)}><option value="">All chapters</option>{(subject?.chapters || []).map((ch: any) => <option key={ch.id} value={ch.id}>{ch.order}. {ch.title}</option>)}</select>
        <select aria-label="Type" className={cn(inputCls, "h-9 w-48")} value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(catalog.types || {}).map(([k, v]: any) => <option key={k} value={k}>{v.label}</option>)}</select>
        <Segmented size="sm" value={diff} onChange={setDiff} options={[{ value: "easy", label: "Easy" }, { value: "medium", label: "Medium" }, { value: "hard", label: "Hard" }]} />
        <Button icon={busy ? Loader2 : Search} disabled={busy || !c.subject || !c.grade} onClick={go}>Show questions</Button>
      </div>
      <div className="mt-3">
        {err && <Banner tone="warn">{err}</Banner>}
        {items && (!items.length ? <EmptyState title="No questions of this type for this chapter" description="Try another type or chapter." /> : (
          <ul className="space-y-2">{items.map((it) => <QuestionCard key={it.id} it={it} types={catalog.types} actions={saved[it.id] ? <span className="text-[11.5px] font-semibold text-emerald-700">Saved</span> : <Button size="sm" variant="soft" icon={BookmarkPlus} onClick={() => save(it)}>Save to bank</Button>} />)}</ul>
        ))}
      </div>
    </Panel>
  );
}

/** Pick a saved bank question into a paper section. */
export function BankPickModal({ open, paper, onClose, onPick }: { open: boolean; paper: Paper; onClose: () => void; onPick: (it: Item) => void }) {
  const [rows, setRows] = React.useState<any[] | null>(null);
  const [all, setAll] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setRows(null);
    const p = new URLSearchParams(); if (!all) { p.set("grade", paper.grade); p.set("subject", paper.subject); }
    ps<any[]>(`/bank?${p}`).then(setRows).catch(() => setRows([]));
  }, [open, all, paper.grade, paper.subject]);
  return (
    <Modal open={open} onClose={onClose} wide eyebrow="Question bank" title="Add a question from the school bank">
      <label className="mb-2 flex items-center gap-1.5 text-[12px] text-slate-600"><input type="checkbox" className="accent-[#1E2A78]" checked={all} onChange={(e) => setAll(e.target.checked)} />Show every grade and subject</label>
      {!rows ? <LoadingSkeleton rows={3} /> : !rows.length ? <EmptyState icon={BookmarkPlus} title="No saved questions yet" description={`Nothing saved for ${paper.grade} ${paper.subject}. Use Save to question bank on any question.`} /> : (
        <ul className="space-y-2">{rows.map((r) => <QuestionCard key={r.id} it={{ ...r.item, chapter: r.chapter_title }} types={{}} actions={<Button size="sm" icon={Plus} onClick={() => onPick(r.item)}>Add</Button>} />)}</ul>
      )}
    </Modal>
  );
}

/* ======================= Syllabus (exam cell) ======================= */
export function SyllabusAdmin({ catalog, canEdit }: { catalog: any; canEdit: boolean }) {
  const c = useCurriculum(catalog);
  const [rows, setRows] = React.useState<{ title: string; topics: string }[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [tick, setTick] = React.useState(0);
  const subject = c.syl?.subjects?.find((s: any) => s.name === c.subject);
  React.useEffect(() => { setRows(null); }, [c.subject, c.grade, c.board, tick]);
  const edit = () => setRows((subject?.chapters || []).map((ch: any) => ({ title: ch.title, topics: (ch.topics || []).join("; ") })));
  async function save() {
    setBusy(true);
    try {
      await ps("/syllabus/chapters", "PUT", { board: c.board, grade: c.grade, subject: c.subject, chapters: rows!.filter((r) => r.title.trim()).map((r) => ({ title: r.title.trim(), topics: r.topics.split(";").map((t) => t.trim()).filter(Boolean) })) });
      toast({ title: "Syllabus saved", description: `${c.subject} · ${c.grade}` });
      refresh();
    } catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); } finally { setBusy(false); }
  }
  async function reset() {
    if (!window.confirm(`Reset ${c.subject} (${c.grade}) to the board's chapter list? Your edits will be removed.`)) return;
    await ps(`/syllabus/chapters?board=${encodeURIComponent(c.board)}&grade=${encodeURIComponent(c.grade)}&subject=${encodeURIComponent(c.subject)}`, "DELETE");
    toast({ title: "Reset to the board syllabus" }); refresh();
  }
  const refresh = () => { const g = c.grade; c.setGrade(""); setTimeout(() => c.setGrade(g), 0); setTick((t) => t + 1); };
  return (
    <Panel title="Syllabus and chapters" subtitle={`Session ${catalog.currentYear}. Chapter lists come from the board textbooks; the exam cell can adjust them to match what your school teaches.`} actions={<CurriculumPickers c={c} catalog={catalog} />}>
      {!c.grade ? <EmptyState icon={BookOpen} title="Choose a board and a grade" /> : !c.syl ? <LoadingSkeleton rows={4} /> : !subject ? <EmptyState title="No subjects" /> : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-[#F5F7FD] p-3 text-[12px]">
            <div><b className="text-[#0B1020]">{subject.name}</b> · {subject.chapters.length} chapters · <span className="capitalize">{subject.status === "toc" ? "textbook contents" : subject.status}</span>{subject.edited && <> · edited by {subject.edited.by}</>}<div className="mt-0.5 text-slate-500">{subject.source}</div></div>
            {canEdit && !rows && <div className="flex gap-1.5"><Button size="sm" variant="outline" icon={Pencil} onClick={edit}>Edit chapters</Button>{(subject.edited || subject.status === "school") && <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reset}>Reset</Button>}</div>}
          </div>
          {subject.status === "outline" && <Banner tone="warn">This subject uses a grade-level outline. Check it against your textbook and edit the chapters if needed.</Banner>}
          {!rows ? (
            <ol className="divide-y divide-lx-border rounded-xl border border-lx-border">
              {subject.chapters.map((ch: any) => (
                <li key={ch.id} className="px-3 py-2">
                  <div className="flex items-center gap-2"><span className="w-6 text-[11px] font-bold text-slate-400">{ch.order}</span><span className="text-[13px] font-semibold text-[#0B1020]">{ch.title}</span><span className="text-[10.5px] text-slate-400">{ch.sources.generators ? `${ch.sources.generators} generators · ` : ""}{ch.sources.concepts ? `${ch.sources.concepts} concept sets · ` : ""}{ch.sources.registry ? "registry" : ""}</span></div>
                  {ch.topics?.length > 0 && <div className="ml-8 text-[11.5px] text-slate-500">{ch.topics.join(" · ")}</div>}
                </li>
              ))}
            </ol>
          ) : (
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={i} className="grid items-start gap-2 rounded-xl border border-lx-border p-2 sm:grid-cols-[28px_1fr_1.4fr_auto]">
                  <span className="pt-2 text-center text-[11px] font-bold text-slate-400">{i + 1}</span>
                  <input aria-label="Chapter title" className={inputCls} value={r.title} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                  <input aria-label="Topics" className={inputCls} value={r.topics} placeholder="Topics separated by ;" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, topics: e.target.value } : x)))} />
                  <span className="flex">
                    <button className="rounded p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" disabled={i === 0} aria-label="Up" onClick={() => { const n = [...rows]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setRows(n); }}><ChevronUp className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" disabled={i === rows.length - 1} aria-label="Down" onClick={() => { const n = [...rows]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setRows(n); }}><ChevronDown className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
                  </span>
                </div>
              ))}
              <div className="flex justify-between">
                <Button size="sm" variant="ghost" icon={Plus} onClick={() => setRows([...rows, { title: "", topics: "" }])}>Add chapter</Button>
                <span className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setRows(null)}>Cancel</Button><Button size="sm" icon={busy ? Loader2 : Save} disabled={busy} onClick={save}>Save chapters</Button></span>
              </div>
              <p className="text-[11.5px] text-slate-500">Chapters that keep their title keep their linked question pool. New chapters are matched to the question pool by their title and topics.</p>
            </div>
          )}
          {!canEdit && <p className="text-[11.5px] text-slate-500">Only the exam cell (HOD, Principal or School Admin) can edit chapters.</p>}
        </div>
      )}
    </Panel>
  );
}
