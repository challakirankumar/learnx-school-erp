"use client";
// Paper Studio → Question bank → Build from the bank.
// Configure board, grade, subject, chapters and question types; questions from textbook exercises,
// exemplar problems, sample and previous papers, the school's own papers, worksheets and class
// assessments appear on the left. Each one the teacher adds is laid out on the right exactly as the
// paper will print (same renderer as the editor). "Generate paper" saves it and opens the editor.
import React from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, Eye, EyeOff, FileText, Filter, Layers, Loader2, Plus, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { Banner, Button, EmptyState, inputCls, LoadingSkeleton, SearchInput } from "../shared";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { DIFF_TONE, Segmented, ps } from "./common";
import { PAPER_CSS, paperBody, setTotal, type Item } from "./render";

type BItem = Item & { origin?: string; group?: string };
const TYPE_ORDER = ["mcq", "assertion", "fill", "tf", "match", "picture", "vshort", "short", "numerical", "label", "long", "case"];
const GROUPS: { key: string; tone: string }[] = [
  { key: "Textbook exercises", tone: "bg-sky-50 text-sky-800 border-sky-200" },
  { key: "Exemplar problems", tone: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  { key: "Previous year papers", tone: "bg-rose-50 text-rose-800 border-rose-200" },
  { key: "Sample & specimen papers", tone: "bg-amber-50 text-amber-800 border-amber-200" },
  { key: "School exam papers", tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  { key: "Worksheets & quizzes", tone: "bg-teal-50 text-teal-800 border-teal-200" },
  { key: "Class assessments", tone: "bg-violet-50 text-violet-800 border-violet-200" },
  { key: "Question banks", tone: "bg-slate-50 text-slate-700 border-slate-200" },
  { key: "Textbook concept notes", tone: "bg-cyan-50 text-cyan-800 border-cyan-200" },
  { key: "Practice generator", tone: "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200" },
];
const toneOf = (g?: string) => GROUPS.find((x) => x.key === g)?.tone || "bg-slate-50 text-slate-700 border-slate-200";
const ORIGIN_LABEL: Record<string, string> = { "Seed registry": "School question registry", "Curriculum Authoring": "Curriculum question bank", "Teacher Edited": "Teacher-edited bank question", "Teacher Question Bank": "Teachers' question bank" };
const originText = (o?: string) => ORIGIN_LABEL[o || ""] || o || "Question bank";

/** The same grouping the server uses: one section per type and marks, objective types first. */
function sectionsOf(items: BItem[], types: any, groupBy: "type" | "asis") {
  const groups: { key: string; type: string; marks: number; items: BItem[] }[] = [];
  for (const it of items) {
    const key = groupBy === "asis" ? "all" : `${it.type}|${it.marks}`;
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push(g = { key, type: it.type, marks: +it.marks || 1, items: [] });
    g.items.push(it);
  }
  if (groupBy !== "asis") groups.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.marks - b.marks);
  return groups.map((g, i) => ({
    key: String.fromCharCode(65 + i), type: g.type, count: g.items.length, marks: g.marks, items: g.items, attempt: null, orChoice: false,
    title: groupBy === "asis" ? "Questions" : `${types?.[g.type]?.label || g.type}${g.items.length > 1 ? ` — ${g.marks} mark${g.marks > 1 ? "s" : ""} each` : ""}`,
    instruction: groupBy === "asis" ? "Answer all the questions." : types?.[g.type]?.instruction || "",
  }));
}

export function BankBuilder({ catalog, onOpen }: { catalog: any; onOpen: (id: number) => void }) {
  const [board, setBoard] = React.useState<string>(catalog.schoolBoard || "CBSE");
  const boardObj = (catalog.boards || []).find((b: any) => b.code === board);
  const [grade, setGrade] = React.useState<string>("");
  const [syl, setSyl] = React.useState<any>(null);
  const [subject, setSubject] = React.useState("");
  const [chapterIds, setChapterIds] = React.useState<string[]>([]);
  const [types, setTypes] = React.useState<string[]>([]);
  const [diffs, setDiffs] = React.useState<string[]>([]);
  const [groups, setGroups] = React.useState<string[]>([]);
  const [needle, setNeedle] = React.useState("");
  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [shown, setShown] = React.useState(40);
  const [showAns, setShowAns] = React.useState<Record<string, boolean>>({});
  const [picked, setPicked] = React.useState<BItem[]>([]);
  const [sel, setSel] = React.useState<string | null>(null);
  const [kind, setKind] = React.useState<"paper" | "quiz" | "homework">("paper");
  const [examName, setExamName] = React.useState("Unit Test");
  const [duration, setDuration] = React.useState(60);
  const [examDate, setExamDate] = React.useState("");
  const [groupBy, setGroupBy] = React.useState<"type" | "asis">("type");
  const [busy, setBusy] = React.useState(false);
  const [chOpen, setChOpen] = React.useState(false);

  // Grade list for the board; default to the first grade that has chapters.
  React.useEffect(() => { if (!grade && boardObj?.grades?.length) setGrade(boardObj.grades.find((g: any) => /grade 10/i.test(g.name))?.name || boardObj.grades[0].name); }, [boardObj, grade]);
  React.useEffect(() => {
    if (!grade) return;
    let live = true;
    setSyl(null);
    ps(`/syllabus?board=${encodeURIComponent(board)}&grade=${encodeURIComponent(grade)}`).then((d) => { if (!live) return; setSyl(d); setSubject((s) => (d.subjects.some((x: any) => x.name === s) ? s : d.subjects[0]?.name || "")); setChapterIds([]); }).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [board, grade]);
  const subj = syl?.subjects?.find((s: any) => s.name === subject);

  // Keep the teacher's picks per class and subject (they survive filter changes and reloads).
  const storeKey = `lx.ps.bank.${board}.${grade}.${subject}`;
  React.useEffect(() => { if (!subject) return; try { const v = JSON.parse(sessionStorage.getItem(storeKey) || "[]"); setPicked(Array.isArray(v) ? v : []); } catch { setPicked([]); } setSel(null); }, [storeKey, subject]);
  React.useEffect(() => { if (subject) try { sessionStorage.setItem(storeKey, JSON.stringify(picked)); } catch { /* storage full */ } }, [picked, storeKey, subject]);

  const load = React.useCallback(() => {
    if (!subject || !grade) return;
    setLoading(true); setErr("");
    ps<any>("/bank/browse", "POST", { board, grade, subject, chapterIds, types, difficulty: diffs, groups, q: needle })
      .then((d) => { setData(d); setShown(40); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [board, grade, subject, chapterIds, types, diffs, groups, needle]);
  React.useEffect(() => { const t = setTimeout(load, needle ? 350 : 60); return () => clearTimeout(t); }, [load, needle]);

  const isPicked = (it: BItem) => picked.some((p) => p.sig === it.sig);
  const toggle = (it: BItem) => setPicked((p) => (p.some((x) => x.sig === it.sig) ? p.filter((x) => x.sig !== it.sig) : [...p, { ...it, id: it.id || it.sig || String(Math.random()) }]));
  const tog = (arr: string[], v: string, f: (x: string[]) => void) => f(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const sections = sectionsOf(picked, catalog.types, groupBy);
  const ordered = sections.flatMap((s) => s.items);
  const preview = {
    kind, title: examName, grade, subject, year: catalog.currentYear, duration, examDate, boardName: boardObj?.name || board,
    header: { school: catalog.school?.name || "", address: catalog.school?.address || "", logo: catalog.school?.logo || "", examName, showNameBox: true, showRollBox: true },
    instructions: kind === "paper" ? ["All questions are compulsory.", "Marks for each question are shown against it.", "Write the serial number of the question before attempting it."] : kind === "quiz" ? ["Answer all the questions."] : ["Complete the work neatly in your notebook.", "Show all your working."],
    settings: { answerLines: kind !== "quiz", showMarks: true }, homework: kind === "homework" ? { estMinutes: duration, dueDays: 3 } : undefined,
    sets: { A: { code: "A", sections } },
  };
  const total = setTotal({ code: "A", sections } as any);
  const byDiff = ["easy", "medium", "hard"].map((d) => ({ d, m: ordered.filter((i) => (i.difficulty || "medium") === d).reduce((a, i) => a + (+i.marks || 0), 0) }));
  const chaptersUsed = [...new Set(ordered.map((i) => i.chapter).filter(Boolean))];
  const selItem = ordered.find((i) => i.id === sel) || null;

  const move = (dir: -1 | 1) => setPicked((p) => {
    if (!selItem) return p;
    const sec = sections.find((s) => s.items.some((i) => i.id === selItem.id))!;
    const idx = sec.items.findIndex((i) => i.id === selItem.id), other = sec.items[idx + dir];
    if (!other) return p;
    const a = p.findIndex((x) => x.id === selItem.id), b = p.findIndex((x) => x.id === other.id);
    const n = [...p]; [n[a], n[b]] = [n[b], n[a]]; return n;
  });
  const setMarks = (m: number) => setPicked((p) => p.map((x) => (x.id === sel ? { ...x, marks: Math.max(1, Math.min(20, m || 1)) } : x)));

  async function generate() {
    setBusy(true);
    try {
      const p = await ps<any>("/bank/compose", "POST", { board, grade, subject, items: ordered, kind, title: `${examName || "Examination"} — ${subject}`, examName, duration, examDate, groupBy });
      toast({ title: "Paper generated", description: `${p.code} · ${ordered.length} questions · ${p.totalMarks ?? total} marks` });
      sessionStorage.removeItem(storeKey); setPicked([]);
      onOpen(p.id);
    } catch (e: any) { toast({ title: "Could not generate", description: e.message, variant: "destructive" }); } finally { setBusy(false); }
  }

  // Fit the A4 sheet to the preview column.
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(0.6);
  React.useEffect(() => {
    const el = boxRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, (el.clientWidth - 24) / 794)));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const f = data?.facets;
  const items: BItem[] = data?.items || [];
  const chLabel = !chapterIds.length ? "All chapters" : chapterIds.length === 1 ? subj?.chapters.find((c: any) => c.id === chapterIds[0])?.title || "1 chapter" : `${chapterIds.length} chapters`;

  return (
    <div className="space-y-3">
      <style>{PAPER_CSS}</style>
      {/* Configure */}
      <div className="rounded-2xl border border-[#E2E6EF] bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-[15px] font-bold text-[#0B1020]"><Layers className="h-4 w-4 text-[#1E2A78]" />Build a paper from the question bank</div>
            <p className="text-[12px] text-slate-500">Choose the class and chapters, pick questions on the left and watch the paper take shape on the right.</p>
          </div>
          {data && <span className="rounded-full bg-[#EEF1F8] px-2.5 py-1 text-[11.5px] font-semibold text-[#1E2A78]">{data.pool} questions available · {data.total} match</span>}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Board
            <select aria-label="Board" className={cn(inputCls, "mt-1 h-9")} value={board} onChange={(e) => { setBoard(e.target.value); setGrade(""); }}>{(catalog.boards || []).map((b: any) => <option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
          <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Grade
            <select aria-label="Grade" className={cn(inputCls, "mt-1 h-9")} value={grade} onChange={(e) => setGrade(e.target.value)}>{(boardObj?.grades || []).map((g: any) => <option key={g.name}>{g.name}</option>)}</select></label>
          <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Subject
            <select aria-label="Subject" className={cn(inputCls, "mt-1 h-9")} value={subject} disabled={!syl} onChange={(e) => { setSubject(e.target.value); setChapterIds([]); }}>{(syl?.subjects || []).map((s: any) => <option key={s.name}>{s.name}</option>)}</select></label>
          <div className="relative text-[11px] font-semibold uppercase tracking-wide text-slate-500">Chapters
            <button type="button" aria-label="Chapters" onClick={() => setChOpen((o) => !o)} disabled={!subj} className={cn(inputCls, "mt-1 flex h-9 items-center justify-between gap-2 text-left normal-case tracking-normal")}>
              <span className="truncate text-[13px] font-medium text-[#0B1020]">{chLabel}</span><ChevronDown className="h-4 w-4 shrink-0 text-slate-400" /></button>
            {chOpen && subj && (
              <div className="absolute left-0 right-0 z-30 mt-1 max-h-80 overflow-auto rounded-xl border border-[#E2E6EF] bg-white p-1.5 normal-case tracking-normal shadow-2xl sm:min-w-[340px]" onMouseLeave={() => setChOpen(false)}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] font-semibold text-[#0B1020] hover:bg-slate-50"><input type="checkbox" className="accent-[#1E2A78]" checked={!chapterIds.length} onChange={() => setChapterIds([])} />All chapters</label>
                <div className="my-1 h-px bg-slate-100" />
                {subj.chapters.map((c: any) => (
                  <label key={c.id} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-[#0B1020] hover:bg-slate-50">
                    <input type="checkbox" className="mt-0.5 accent-[#1E2A78]" checked={chapterIds.includes(c.id)} onChange={() => tog(chapterIds, c.id, setChapterIds)} />
                    <span className="flex-1">{c.order}. {c.title}{f?.chapters?.[c.id] != null && <span className="ml-1 text-[11px] text-slate-400">· {f.chapters[c.id]}</span>}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="mt-2.5 space-y-2">
          <FilterRow label="Question type">
            {Object.entries(catalog.types || {}).filter(([k]) => !f || f.types?.[k] || types.includes(k)).map(([k, v]: any) => (
              <FChip key={k} on={types.includes(k)} onClick={() => tog(types, k, setTypes)}>{v.short || v.label}{f?.types?.[k] != null && <i className="ml-1 not-italic opacity-60">{f.types[k]}</i>}</FChip>
            ))}
          </FilterRow>
          <FilterRow label="Source">
            {GROUPS.filter((g) => !f || f.groups?.[g.key] || groups.includes(g.key)).map((g) => (
              <FChip key={g.key} on={groups.includes(g.key)} onClick={() => tog(groups, g.key, setGroups)}>{g.key}{f?.groups?.[g.key] != null && <i className="ml-1 not-italic opacity-60">{f.groups[g.key]}</i>}</FChip>
            ))}
          </FilterRow>
          <div className="flex flex-wrap items-center gap-2">
            <FilterRow label="Difficulty">
              {["easy", "medium", "hard"].map((d) => <FChip key={d} on={diffs.includes(d)} onClick={() => tog(diffs, d, setDiffs)}><span className="capitalize">{d}</span>{f?.difficulty?.[d] != null && <i className="ml-1 not-italic opacity-60">{f.difficulty[d]}</i>}</FChip>)}
            </FilterRow>
            <SearchInput value={needle} onChange={setNeedle} placeholder="Search question text" className="ml-auto w-full sm:w-64" />
            {(types.length || groups.length || diffs.length || chapterIds.length || needle) ? <button className="text-[12px] font-semibold text-[#1E2A78] hover:underline" onClick={() => { setTypes([]); setGroups([]); setDiffs([]); setChapterIds([]); setNeedle(""); }}>Clear filters</button> : null}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
        {/* Left: questions */}
        <div className="min-w-0 rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
          <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F6] px-3.5 py-2.5">
            <div className="text-[13px] font-bold text-[#0B1020]">Questions <span className="font-medium text-slate-500">· {data ? `${data.total} found` : "…"}</span></div>
            <div className="text-[11.5px] text-slate-500"><Filter className="mr-1 inline h-3.5 w-3.5" />{chLabel}</div>
          </div>
          <div className="max-h-[calc(100vh-150px)] min-h-[420px] space-y-2 overflow-y-auto p-3" data-testid="bank-list">
            {err && <Banner tone="warn">{err}</Banner>}
            {loading && !data ? <LoadingSkeleton rows={6} /> : !items.length ? (
              <EmptyState icon={Sparkles} title="No questions match these filters" description="Clear a filter, or pick more chapters or question types." />
            ) : items.slice(0, shown).map((it) => {
              const on = isPicked(it);
              return (
                <div key={it.sig} className={cn("rounded-xl border p-3 transition-colors", on ? "border-emerald-300 bg-emerald-50/40" : "border-[#E2E6EF] bg-white hover:border-[#B9C8EA]")}>
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                    <span className={cn("rounded-md border px-1.5 py-px font-semibold", toneOf(it.group))} title={originText(it.origin)}>{originText(it.origin)}</span>
                    <span className="rounded-md bg-[#EEF1F8] px-1.5 py-px font-semibold text-[#1E2A78]">{catalog.types?.[it.type]?.short || it.type}</span>
                    <span className={cn("rounded-md px-1.5 py-px capitalize", DIFF_TONE[it.difficulty || "medium"])}>{it.difficulty || "medium"}</span>
                    <span className="rounded-md bg-slate-100 px-1.5 py-px">{it.marks} mark{+it.marks > 1 ? "s" : ""}</span>
                    {it.chapter && <span className="truncate rounded-md bg-slate-100 px-1.5 py-px text-slate-600">{it.chapter}</span>}
                    {it.needsReview && <span className="rounded-md bg-amber-50 px-1.5 py-px font-semibold text-amber-700">Check before use</span>}
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1 text-[13px] leading-relaxed text-[#0B1020]">
                      {it.figure && <div className="mb-1.5 max-h-28 overflow-hidden [&_img]:max-h-28 [&_svg]:max-h-28" dangerouslySetInnerHTML={{ __html: it.figure.dataUrl ? `<img src="${it.figure.dataUrl}" alt=""/>` : it.figure.svg || "" }} />}
                      <div className="whitespace-pre-line">{it.text}</div>
                      {it.passage && <div className="mt-1 line-clamp-3 rounded-lg bg-slate-50 p-2 text-[12px] text-slate-600">{it.passage}</div>}
                      {it.options && <div className="mt-1 grid gap-x-4 text-[12.5px] text-slate-700 sm:grid-cols-2">{it.options.map((o, i) => <span key={i} className={showAns[it.sig!] && o === it.answer ? "font-semibold text-emerald-700" : ""}>({"abcdef"[i]}) {o}</span>)}</div>}
                      {it.type === "match" && it.pairs && <div className="mt-1 text-[12px] text-slate-600">{it.pairs.map((p, i) => <div key={i}>{i + 1}. {p.left} — ({"abcdef"[i]}) {p.right}</div>)}</div>}
                      {it.sub?.length ? <ol className="mt-1 list-[lower-roman] pl-5 text-[12.5px] text-slate-700">{it.sub.map((s: any, i: number) => <li key={i}>{s.text}</li>)}</ol> : null}
                      {showAns[it.sig!] && (
                        <div className="mt-1.5 rounded-lg bg-emerald-50 px-2 py-1.5 text-[12px] text-emerald-900">
                          <b>Answer:</b> <span className="whitespace-pre-line">{it.type === "match" && it.key ? it.key.map((k) => `${k.left} → ${k.right}`).join(" · ") : it.answer}</span>
                          {it.explanation && <div className="mt-0.5 whitespace-pre-line text-emerald-800/80">{it.explanation}</div>}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <button onClick={() => toggle(it)} aria-label={on ? "Remove from paper" : "Add to paper"} data-testid="bank-add"
                        className={cn("flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-bold transition-colors", on ? "bg-emerald-600 text-white hover:bg-red-600" : "bg-[#1E2A78] text-white hover:bg-[#283a9c]")}>
                        {on ? <><Check className="h-3.5 w-3.5" />Added</> : <><Plus className="h-3.5 w-3.5" />Add</>}
                      </button>
                      <button onClick={() => setShowAns((s) => ({ ...s, [it.sig!]: !s[it.sig!] }))} className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#1E2A78]">
                        {showAns[it.sig!] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}Answer</button>
                    </div>
                  </div>
                </div>
              );
            })}
            {items.length > shown && <div className="pt-1 text-center"><Button size="sm" variant="outline" onClick={() => setShown((n) => n + 40)}>Show 40 more ({items.length - shown} left)</Button></div>}
          </div>
        </div>

        {/* Right: live paper preview */}
        <div className="min-w-0 rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)] lg:sticky lg:top-3">
          <div className="flex flex-wrap items-center gap-2 border-b border-[#EEF1F6] px-3.5 py-2.5">
            <div className="text-[13px] font-bold text-[#0B1020]">Paper preview</div>
            <span className="rounded-full bg-[#1E2A78] px-2 py-0.5 text-[11px] font-bold text-white" data-testid="bank-total">{ordered.length} questions · {total} marks</span>
            <div className="ml-auto"><Segmented size="sm" value={kind} onChange={(k) => { setKind(k); if (k === "quiz") setDuration(20); else if (k === "homework") setDuration(40); else setDuration(60); if (k !== "paper") setExamName(k === "quiz" ? "Class Quiz" : "Worksheet"); else setExamName("Unit Test"); }} options={[{ value: "paper", label: "Paper" }, { value: "quiz", label: "Quiz" }, { value: "homework", label: "Worksheet" }]} /></div>
          </div>
          <div className="grid gap-2 border-b border-[#EEF1F6] px-3.5 py-2.5 sm:grid-cols-[1.4fr_.7fr_1fr_auto]">
            <input aria-label="Exam name" className={cn(inputCls, "h-8 text-[12.5px]")} value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="Exam name, e.g. Periodic Test 2" />
            <label className="flex items-center gap-1 text-[11.5px] text-slate-500"><input aria-label="Duration in minutes" type="number" min={5} max={240} className={cn(inputCls, "h-8 w-16 text-[12.5px]")} value={duration} onChange={(e) => setDuration(Math.max(5, Math.min(240, +e.target.value || 5)))} />min</label>
            <input aria-label="Exam date" type="date" className={cn(inputCls, "h-8 text-[12.5px]")} value={examDate} onChange={(e) => setExamDate(e.target.value)} />
            <button className="text-[11.5px] font-semibold text-[#1E2A78] hover:underline" onClick={() => setGroupBy((g) => (g === "type" ? "asis" : "type"))}>{groupBy === "type" ? "Sections by type" : "One section"}</button>
          </div>
          {selItem ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-[#EEF1F6] bg-[#F7F9FE] px-3.5 py-2 text-[12px]">
              <span className="font-semibold text-[#0B1020]">Q{ordered.findIndex((i) => i.id === selItem.id) + 1} selected</span>
              <button className="rounded p-1 hover:bg-white" aria-label="Move up" onClick={() => move(-1)}><ArrowUp className="h-4 w-4" /></button>
              <button className="rounded p-1 hover:bg-white" aria-label="Move down" onClick={() => move(1)}><ArrowDown className="h-4 w-4" /></button>
              <label className="flex items-center gap-1">Marks <input aria-label="Marks" type="number" min={1} max={20} className={cn(inputCls, "h-7 w-14 text-[12px]")} value={selItem.marks} onChange={(e) => setMarks(+e.target.value)} /></label>
              <button className="flex items-center gap-1 rounded px-1.5 py-1 font-semibold text-red-600 hover:bg-red-50" onClick={() => { setPicked((p) => p.filter((x) => x.id !== selItem.id)); setSel(null); }}><Trash2 className="h-3.5 w-3.5" />Remove</button>
              <button className="ml-auto rounded p-1 text-slate-400 hover:bg-white" aria-label="Close" onClick={() => setSel(null)}><X className="h-4 w-4" /></button>
            </div>
          ) : picked.length ? <div className="border-b border-[#EEF1F6] bg-[#F7F9FE] px-3.5 py-1.5 text-[11.5px] text-slate-500">Click a question in the paper to move it, change its marks or remove it.</div> : null}
          <div ref={boxRef} className="max-h-[calc(100vh-250px)] min-h-[420px] overflow-auto bg-[#EEF1F6] p-3" data-testid="bank-preview">
            {!picked.length ? (
              <div className="flex h-[400px] flex-col items-center justify-center gap-2 text-center">
                <FileText className="h-10 w-10 text-slate-300" />
                <div className="text-[14px] font-bold text-[#0B1020]">Your paper starts here</div>
                <p className="max-w-xs text-[12.5px] text-slate-500">Press <b>Add</b> on any question. It appears in the right section with numbering and marks, exactly as it will print.</p>
              </div>
            ) : (
              <div className="mx-auto shadow-[0_12px_32px_rgba(15,23,42,.16)]" style={{ width: 794 * scale }}>
                <div className="ps-a4 ps-int" style={{ zoom: scale, minHeight: 0 } as any}
                  onClick={(e) => { const el = (e.target as HTMLElement).closest("[data-qid]"); if (el) setSel(el.getAttribute("data-qid")); }}
                  dangerouslySetInnerHTML={{ __html: paperBody(preview, "A", "paper", { selectedId: sel || undefined, interactive: true }) }} />
              </div>
            )}
          </div>
          <div className="space-y-2 border-t border-[#EEF1F6] px-3.5 py-3">
            {!!picked.length && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {byDiff.map(({ d, m }) => <span key={d} className={cn("rounded-md px-1.5 py-0.5 capitalize", DIFF_TONE[d])}>{d}: {m} marks{total ? ` (${Math.round((m / total) * 100)}%)` : ""}</span>)}
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">{chaptersUsed.length} chapter{chaptersUsed.length === 1 ? "" : "s"}: {chaptersUsed.slice(0, 3).join(", ")}{chaptersUsed.length > 3 ? "…" : ""}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {!!picked.length && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => { if (window.confirm("Remove every question from this paper?")) { setPicked([]); setSel(null); } }}>Clear</Button>}
              <span className="text-[11.5px] text-slate-500">Opens in the editor: answer key, marking scheme, print, sets and review.</span>
              <Button className="ml-auto" icon={busy ? Loader2 : Wand2} disabled={!picked.length || busy} onClick={generate}>Generate {kind === "paper" ? "question paper" : kind === "quiz" ? "quiz" : "worksheet"}</Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-1.5"><span className="w-24 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>{children}</div>;
}
function FChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} aria-pressed={on} className={cn("rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors", on ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#D9DFEA] bg-white text-slate-700 hover:border-[#9FB0DA]")}>{children}</button>;
}
