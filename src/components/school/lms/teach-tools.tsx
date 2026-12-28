"use client";
// Teaching-staff tools for the LMS: pick one of your own classes, set online assessments (questions, an
// answer-sheet upload, or both — optionally shared with a live class), and check what learners hand in.
// Teachers work on the classes and subjects they teach; school leadership on any class.
import * as React from "react";
import { Plus, ClipboardCheck, Upload, Trash2, X, Timer, Radio, FileText, CheckCircle2, AlertTriangle, Send, Users, Eye } from "lucide-react";
import { api, apiUrl } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { useApi, Panel, Button, EmptyState, ErrorState, LoadingSkeleton, StatusChip, FeaturePill } from "../shared";

const input = "h-10 w-full rounded-xl border border-[#D5DCEA] bg-white px-3 text-[13.5px] text-[#0B1020] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]";
const label = "mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]";
const TEACH = ["School Admin", "Super Admin", "Principal", "Vice Principal", "Academic Coordinator", "HOD", "Teacher"];

export function useTeachOptions(enabled = true) {
  return useApi<any>(enabled ? "/api/lms/teach/options" : null, [enabled]);
}

/** class + subject: a teacher picks one of their own (section · subject) pairs; leadership picks any section and subject */
export function ClassPicker({ opts, value, onChange }: { opts: any; value: { section_id?: any; subject_id?: any }; onChange: (v: { section_id: number; subject_id: number }) => void }) {
  if (!opts) return <div className="h-10 animate-pulse rounded-xl bg-[#EEF1F7]" />;
  if (!opts.leader) {
    if (!opts.pairs.length) return <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">No classes are allotted to you on the timetable yet. Ask the academic office to allot your classes.</div>;
    return (
      <select className={input} value={value.section_id && value.subject_id ? `${value.section_id}:${value.subject_id}` : ""}
        onChange={e => { const [s, sub] = e.target.value.split(":").map(Number); onChange({ section_id: s, subject_id: sub }); }} aria-label="Class and subject">
        <option value="">Choose one of your classes…</option>
        {opts.pairs.map((p: any) => <option key={`${p.section_id}:${p.subject_id}`} value={`${p.section_id}:${p.subject_id}`}>{p.label}</option>)}
      </select>);
  }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <select className={input} value={value.section_id || ""} onChange={e => onChange({ section_id: Number(e.target.value), subject_id: Number(value.subject_id) })} aria-label="Class">
        <option value="">Class…</option>{opts.sections.map((s: any) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      <select className={input} value={value.subject_id || ""} onChange={e => onChange({ section_id: Number(value.section_id), subject_id: Number(e.target.value) })} aria-label="Subject">
        <option value="">Subject…</option>{opts.subjects.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </div>);
}

function Overlay({ title, sub, onClose, children, footer, wide }: { title: React.ReactNode; sub?: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  React.useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#0B1020]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn("relative flex max-h-[94vh] w-full flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl", wide ? "max-w-5xl" : "max-w-3xl")}>
        <header className="flex items-start justify-between gap-3 border-b border-[#EEF1F7] px-5 py-4">
          <div className="min-w-0"><h2 className="text-[17px] font-bold tracking-[-0.01em] text-[#0B1020]">{title}</h2>{sub && <div className="mt-0.5 text-[12.5px] text-[#5B677E]">{sub}</div>}</div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>
        <div className="lx-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#EEF1F7] bg-[#FAFBFD] px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}
const Err = ({ m }: { m: string }) => m ? <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{m}</div> : null;

/* ───────── list ───────── */
export function TeachAssessments() {
  const role = useApp(s => s.user?.role) || "";
  const canTeach = TEACH.includes(role);
  const { data, loading, error, reload } = useApi<any>("/api/lms/assessments");
  const [tab, setTab] = React.useState<"mine" | "all">("mine");
  const [creating, setCreating] = React.useState(false);
  const [open, setOpen] = React.useState<number | null>(null);
  const [msg, setMsg] = React.useState("");
  const all: any[] = data?.assessments || [];
  const mine = all.filter(a => a.can_manage);
  const rows = tab === "mine" && canTeach ? mine : all;
  return (
    <Panel title="Online Assessments & Quizzes" subtitle="Set questions or an answer-sheet task for a class — learners answer from their own account"
      actions={canTeach ? <Button size="sm" variant="primary" icon={Plus} onClick={() => setCreating(true)}>New assessment</Button> : undefined}>
      <div className="px-1 pb-1">
        {msg && <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800"><CheckCircle2 className="h-4 w-4" />{msg}</div>}
        {canTeach && <div className="mb-3 inline-flex rounded-xl bg-[#F1F4FB] p-1">
          {([["mine", `My classes · ${mine.length}`], ["all", `All · ${all.length}`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={cn("h-8 rounded-lg px-3 text-[13px] font-semibold", tab === k ? "bg-white text-[#0E1A3F] shadow-sm" : "text-[#5B677E]")}>{l}</button>))}
        </div>}
        {loading && !data ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : rows.length === 0 ? (
          <EmptyState title="No assessments here yet" description={canTeach ? "Set one in a few minutes: pick your class, add questions (auto-marked) or ask for an answer-sheet upload, and choose when it opens." : "Assessments set by teachers appear here."} icon={ClipboardCheck}
            action={canTeach ? <Button size="sm" variant="primary" icon={Plus} onClick={() => setCreating(true)}>New assessment</Button> : undefined} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map(a => (
              <button key={a.id} onClick={() => setOpen(a.id)} className="flex flex-col rounded-xl border border-lx-border bg-white p-4 text-left transition-shadow hover:shadow-[0_10px_24px_-14px_rgba(14,26,63,0.35)]">
                <div className="flex items-start justify-between gap-2">
                  <div className="rounded-lg bg-lx-selected p-2 text-lx-primary">{a.mode === "upload" ? <Upload className="h-4 w-4" /> : <ClipboardCheck className="h-4 w-4" />}</div>
                  <div className="flex items-center gap-1.5">{a.adaptive ? <FeaturePill kind="AI" /> : null}<StatusChip status={a.status} /></div>
                </div>
                <div className="mt-2 text-[13.5px] font-semibold text-lx-navy">{a.title}</div>
                <div className="text-[12px] text-lx-ink">{a.grade} · {a.subject}{a.teacher ? ` · ${a.teacher}` : ""}</div>
                <div className="mt-1.5 text-[11.5px] text-slate-500">{a.mode === "upload" ? "Answer-sheet upload" : a.mode === "both" ? `${a.questions} Qs + upload` : `${a.questions || a.total_questions} Qs · ${a.duration_min} min`} · max {a.max_score}</div>
                <div className="mt-1 text-[11.5px] text-slate-500">Window: {String(a.window_start || "").slice(0, 16)} → {String(a.window_end || "").slice(0, 16)}</div>
                <div className="mt-auto flex items-center justify-between pt-2 text-[11.5px] text-lx-ink">
                  <span>{a.attempts} submitted · avg {a.avg_score ?? "—"}</span>
                  {a.to_check > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">{a.to_check} to check</span>}
                </div>
              </button>))}
          </div>)}
      </div>
      {creating && <AssessmentBuilder onClose={() => setCreating(false)} onSaved={(m, id) => { setCreating(false); setMsg(m); reload(); setOpen(id); }} />}
      {open && <AssessmentDetail id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </Panel>
  );
}

/* ───────── create ───────── */
type Q = { prompt: string; options: string[]; answer_index: number; marks: number; explanation: string };
const blankQ = (): Q => ({ prompt: "", options: ["", "", "", ""], answer_index: 0, marks: 1, explanation: "" });
const localDT = (offsetDays = 0, h = 9) => { const d = new Date(Date.now() + offsetDays * 86400000); d.setHours(h, 0, 0, 0); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

export function AssessmentBuilder({ onClose, onSaved, preset }: { onClose: () => void; onSaved: (msg: string, id: number) => void; preset?: { section_id?: number; subject_id?: number; live_class_id?: number; title?: string } }) {
  const opts = useTeachOptions().data;
  const [f, setF] = React.useState<any>({ title: preset?.title || "", section_id: preset?.section_id || "", subject_id: preset?.subject_id || "", mode: "online", duration_min: 20,
    window_start: localDT(0, new Date().getHours()), window_end: localDT(7, 17), instructions: "", live_class_id: preset?.live_class_id || "", max_score: "" });
  const [qs, setQs] = React.useState<Q[]>([blankQ()]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [err, setErr] = React.useState("");
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const setQ = (i: number, patch: Partial<Q>) => setQs(list => list.map((q, j) => j === i ? { ...q, ...patch } : q));
  const total = qs.reduce((s, q) => s + (Number(q.marks) || 0), 0);
  const save = async (status: "Published" | "Draft") => {
    setErr("");
    if (f.title.trim().length < 3) { setErr("Give the assessment a title."); return; }
    if (!f.section_id || !f.subject_id) { setErr("Choose the class and subject."); return; }
    setBusy(status);
    try {
      const body = { ...f, status, questions: f.mode === "upload" ? [] : qs.map(q => ({ ...q, options: q.options.map(o => o.trim()).filter(Boolean) })),
        max_score: f.max_score === "" ? undefined : Number(f.max_score), live_class_id: f.live_class_id || undefined };
      const r = await api<any>("/api/lms/assessments", { method: "POST", body: JSON.stringify(body) });
      onSaved(status === "Draft" ? "Saved as a draft — learners can't see it yet." : `Published to ${r.class_label}. Learners see it in their Assessments.`, r.id);
    } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  };
  return (
    <Overlay wide onClose={onClose} title="New assessment" sub="Learners in the class see it in Assessments when it opens. Online questions are marked automatically."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="outline" disabled={!!busy} onClick={() => save("Draft")}>Save draft</Button><Button variant="primary" icon={Send} disabled={!!busy} onClick={() => save("Published")}>{busy === "Published" ? "Publishing…" : "Publish to class"}</Button></>}>
      <div className="space-y-4">
        <Err m={err} />
        <label className="block"><span className={label}>Title</span><input className={input} value={f.title} onChange={e => set("title", e.target.value)} maxLength={160} placeholder="e.g. Chapter 3 — quick check" autoFocus /></label>
        <div><span className={label}>Class and subject</span><ClassPicker opts={opts} value={f} onChange={v => setF((x: any) => ({ ...x, ...v }))} /></div>
        <div><span className={label}>How learners answer</span>
          <div className="grid gap-2 sm:grid-cols-3">
            {([["online", "Online questions", "Multiple choice, marked automatically"], ["upload", "Upload answer sheet", "Learners upload a photo or PDF; you mark it"], ["both", "Both", "Online questions plus an uploaded sheet"]] as const).map(([k, t, h]) => (
              <button key={k} type="button" onClick={() => set("mode", k)} className={cn("rounded-xl border p-3 text-left transition-colors", f.mode === k ? "border-[#1E2A78] bg-[#EEF2FF]" : "border-[#D5DCEA] hover:bg-[#F7F9FD]")}>
                <div className="text-[13.5px] font-bold text-[#0B1020]">{t}</div><div className="text-[12px] text-[#5B677E]">{h}</div></button>))}
          </div></div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="block sm:col-span-1"><span className={label}>Opens</span><input type="datetime-local" className={input} value={f.window_start} onChange={e => set("window_start", e.target.value)} /></label>
          <label className="block sm:col-span-1"><span className={label}>Closes</span><input type="datetime-local" className={input} value={f.window_end} min={f.window_start} onChange={e => set("window_end", e.target.value)} /></label>
          <label className="block"><span className={label}>Time allowed (min)</span><input type="number" min={5} max={240} className={input} value={f.duration_min} onChange={e => set("duration_min", e.target.value)} disabled={f.mode === "upload"} /></label>
          <label className="block"><span className={label}>Total marks</span><input type="number" min={1} className={input} value={f.max_score} onChange={e => set("max_score", e.target.value)} placeholder={f.mode === "upload" ? "e.g. 20" : `${total || 0} (from questions)`} /></label>
        </div>
        <label className="block"><span className={label}>Share in a live class (optional)</span>
          <select className={input} value={f.live_class_id} onChange={e => set("live_class_id", e.target.value)}>
            <option value="">Not linked to a live class</option>
            {(opts?.sessions || []).map((s: any) => <option key={s.id} value={s.id}>{String(s.start_time).slice(0, 16)} · {s.grade}{s.section ? ` ${s.section}` : ""} · {s.subject} — {s.title}</option>)}
          </select></label>
        <label className="block"><span className={label}>Instructions for learners</span>
          <textarea rows={3} value={f.instructions} onChange={e => set("instructions", e.target.value)} maxLength={4000} placeholder={f.mode === "upload" ? "e.g. Solve questions 1–8 in your notebook and upload a clear photo of every page." : "e.g. Answer every question. One attempt."}
            className="w-full rounded-xl border border-[#D5DCEA] px-3 py-2.5 text-[13.5px] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]" /></label>
        {f.mode !== "upload" && (
          <div>
            <div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-bold text-[#0B1020]">Questions · {qs.length} · {total} marks</span>
              <Button size="sm" variant="outline" icon={Plus} onClick={() => setQs(l => [...l, blankQ()].slice(0, 60))}>Add question</Button></div>
            <ol className="space-y-3">
              {qs.map((q, i) => (
                <li key={i} className="rounded-2xl border border-[#E4E8F1] p-3.5">
                  <div className="flex items-start gap-2">
                    <span className="mt-2.5 text-[13px] font-bold text-[#1E2A78]">{i + 1}.</span>
                    <textarea rows={2} value={q.prompt} onChange={e => setQ(i, { prompt: e.target.value })} placeholder="Question" aria-label={`Question ${i + 1}`}
                      className="min-w-0 flex-1 rounded-xl border border-[#D5DCEA] px-3 py-2 text-[13.5px] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]" />
                    <input type="number" min={0.5} max={20} step={0.5} value={q.marks} onChange={e => setQ(i, { marks: Number(e.target.value) })} aria-label="Marks" className="h-10 w-16 rounded-xl border border-[#D5DCEA] px-2 text-center text-[13px]" />
                    {qs.length > 1 && <button onClick={() => setQs(l => l.filter((_, j) => j !== i))} aria-label="Remove question" className="mt-2 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
                  </div>
                  <div className="mt-2 grid gap-2 pl-5 sm:grid-cols-2">
                    {q.options.map((o, oi) => (
                      <label key={oi} className={cn("flex items-center gap-2 rounded-xl border px-2.5 py-1.5", q.answer_index === oi ? "border-emerald-400 bg-emerald-50" : "border-[#E2E6EF]")}>
                        <input type="radio" name={`ans${i}`} checked={q.answer_index === oi} onChange={() => setQ(i, { answer_index: oi })} className="accent-emerald-600" title="Correct answer" />
                        <input value={o} onChange={e => setQ(i, { options: q.options.map((x, k) => k === oi ? e.target.value : x) })} placeholder={`Option ${String.fromCharCode(65 + oi)}`} className="min-w-0 flex-1 bg-transparent text-[13px] focus:outline-none" />
                      </label>))}
                  </div>
                  <input value={q.explanation} onChange={e => setQ(i, { explanation: e.target.value })} placeholder="Why this is the answer (shown to learners after they submit) — optional" className="mt-2 ml-5 h-9 w-[calc(100%-1.25rem)] rounded-xl border border-[#E2E6EF] px-3 text-[12.5px] focus:outline-none" />
                </li>))}
            </ol>
            <p className="mt-2 text-[12px] text-[#5B677E]">Tick the circle beside the correct option. Learners see the right answers only after they have submitted.</p>
          </div>)}
      </div>
    </Overlay>
  );
}

/* ───────── detail: questions + who has submitted + marking ───────── */
function AssessmentDetail({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const d = useApi<any>(`/api/lms/assess/${id}`, [id]);
  const [tab, setTab] = React.useState<"roster" | "questions">("roster");
  const [edit, setEdit] = React.useState<Record<number, { score: string; feedback: string }>>({});
  const [busy, setBusy] = React.useState<number | null>(null);
  const [err, setErr] = React.useState("");
  const a = d.data?.assessment; const can = d.data?.can || {};
  const roster: any[] = d.data?.roster || [];
  const submitted = roster.filter(r => r.submitted_at || r.score != null).length;
  const mark = async (r: any) => {
    const e = edit[r.student_id] || { score: r.score ?? "", feedback: r.feedback ?? "" };
    setBusy(r.student_id); setErr("");
    try { await api(`/api/lms/assess/${id}/results/${r.student_id}`, { method: "PUT", body: JSON.stringify({ score: e.score === "" ? null : Number(e.score), feedback: e.feedback }) }); d.reload(); onChanged(); }
    catch (x: any) { setErr(x.message); } finally { setBusy(null); }
  };
  const openSheet = async (r: any) => {
    const token = localStorage.getItem("learnx_token");
    const res = await fetch(apiUrl(`/api/lms/assess/${id}/file/${r.student_id}`), { headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (!res.ok) { setErr("Could not open the answer sheet."); return; }
    const u = URL.createObjectURL(await res.blob()); window.open(u, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(u), 60000);
  };
  const setStatus = async (status: string) => { try { await api(`/api/lms/assess/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }); d.reload(); onChanged(); } catch (x: any) { setErr(x.message); } };
  return (
    <Overlay wide onClose={onClose} title={a ? a.title : "Loading…"} sub={a ? `${a.section_label || a.grade} · ${a.subject}${a.teacher ? ` · ${a.teacher}` : ""} · ${String(a.window_start || "").slice(0, 16)} → ${String(a.window_end || "").slice(0, 16)}` : undefined}
      footer={a && can.manage ? <>
        {a.status === "Draft" ? <Button variant="primary" icon={Send} onClick={() => setStatus("Published")}>Publish to class</Button>
          : <><Button variant="outline" onClick={() => setStatus("Draft")}>Hide from learners</Button><Button variant="outline" onClick={() => { if (window.confirm("Close this assessment now? Learners can no longer submit.")) setStatus("Closed"); }}>Close now</Button></>}
        <Button variant="outline" onClick={onClose}>Done</Button></> : <Button variant="outline" onClick={onClose}>Close</Button>}>
      {!a ? <div className="h-64 animate-pulse rounded-xl bg-[#EEF1F7]" /> : (
        <div className="space-y-3">
          <Err m={err} />
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={a.status} />
            <span className="rounded-full bg-[#F1F4FB] px-2.5 py-0.5 text-[12px] font-semibold text-[#3D4A6B]">{a.mode === "upload" ? "Answer-sheet upload" : a.mode === "both" ? "Online + upload" : "Online questions"}</span>
            {a.mode !== "upload" && <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F4FB] px-2.5 py-0.5 text-[12px] font-semibold text-[#3D4A6B]"><Timer className="h-3.5 w-3.5" />{a.duration_min} min</span>}
            {a.live_title && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-[12px] font-bold text-violet-700"><Radio className="h-3.5 w-3.5" />Shared in live class: {a.live_title}</span>}
            <span className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#3D4A6B]"><Users className="h-4 w-4" />{submitted} of {roster.length} submitted</span>
          </div>
          <div className="inline-flex rounded-xl bg-[#F1F4FB] p-1">
            {([["roster", "Learners"], ["questions", `Questions · ${d.data.questions.length}`]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn("h-8 rounded-lg px-3 text-[13px] font-semibold", tab === k ? "bg-white text-[#0E1A3F] shadow-sm" : "text-[#5B677E]")}>{l}</button>)}
          </div>
          {tab === "questions" ? (
            d.data.questions.length === 0 ? <EmptyState title="No online questions" description={a.mode === "upload" ? "Learners upload an answer sheet for this one." : "This assessment was created without questions."} icon={FileText} /> : (
              <ol className="space-y-2">{d.data.questions.map((x: any, i: number) => (
                <li key={x.id} className="rounded-xl border border-[#E4E8F1] p-3">
                  <div className="text-[13.5px] font-semibold text-[#0B1020]">{i + 1}. {x.prompt} <span className="text-[11.5px] font-normal text-[#8090AE]">· {x.marks} mark{x.marks === 1 ? "" : "s"}</span></div>
                  <div className="mt-1 grid gap-1 sm:grid-cols-2">{x.options.map((o: string, oi: number) => <div key={oi} className={cn("rounded-lg px-2 py-1 text-[12.5px]", oi === x.answer_index ? "bg-emerald-50 font-semibold text-emerald-800" : "text-[#3D4A6B]")}>{String.fromCharCode(65 + oi)}. {o}{oi === x.answer_index ? " ✓" : ""}</div>)}</div>
                  {x.explanation && <div className="mt-1 text-[12px] text-[#5B677E]">{x.explanation}</div>}
                </li>))}</ol>)
          ) : roster.length === 0 ? <EmptyState title="No learners in this class" icon={Users} /> : (
            <div className="overflow-hidden rounded-2xl border border-[#E4E8F1]">
              <div className="lx-scroll max-h-[460px] overflow-auto">
                <table className="w-full min-w-[720px] text-[13px]">
                  <thead className="sticky top-0 bg-[#F7F9FD] text-left text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B677E]"><tr>
                    <th className="px-4 py-2.5">Learner</th><th className="px-2 py-2.5">Status</th>{a.mode !== "upload" && <th className="px-2 py-2.5">Online</th>}{a.mode !== "online" && <th className="px-2 py-2.5">Sheet</th>}
                    <th className="px-2 py-2.5">Score / {a.max_score}</th><th className="px-2 py-2.5">Feedback</th><th className="px-4 py-2.5 text-right"></th></tr></thead>
                  <tbody>{roster.map(r => {
                    const e = edit[r.student_id] || { score: r.score ?? "", feedback: r.feedback ?? "" };
                    const setE = (k: string, v: string) => setEdit(x => ({ ...x, [r.student_id]: { ...e, [k]: v } }));
                    const st = r.status === "Checked" || (r.status == null && r.score != null) ? ["Checked", "bg-emerald-50 text-emerald-700"] : r.status === "Submitted" ? ["To check", "bg-amber-50 text-amber-800"] : ["Not yet", "bg-slate-100 text-slate-500"];
                    return (
                      <tr key={r.student_id} className="border-t border-[#F0F2F7]">
                        <td className="px-4 py-2"><div className="font-semibold text-[#0B1020]">{r.name}</div><div className="text-[11.5px] text-[#8090AE]">{r.admission_no}{r.submitted_at ? ` · ${String(r.submitted_at).slice(0, 16)}` : ""}</div></td>
                        <td className="px-2 py-2"><span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-semibold", st[1])}>{st[0]}</span></td>
                        {a.mode !== "upload" && <td className="px-2 py-2 tabular-nums">{r.online_score ?? "—"}</td>}
                        {a.mode !== "online" && <td className="px-2 py-2">{r.file_name ? <button onClick={() => openSheet(r)} className="inline-flex items-center gap-1 font-semibold text-[#2B47B8] hover:underline"><Eye className="h-3.5 w-3.5" />Open</button> : <span className="text-slate-400">—</span>}</td>}
                        <td className="px-2 py-2"><input disabled={!can.manage} value={e.score} onChange={x => setE("score", x.target.value)} inputMode="decimal" className="h-9 w-20 rounded-lg border border-[#D5DCEA] px-2 text-center tabular-nums disabled:bg-transparent" aria-label={`Score for ${r.name}`} /></td>
                        <td className="px-2 py-2"><input disabled={!can.manage} value={e.feedback} onChange={x => setE("feedback", x.target.value)} maxLength={600} placeholder={can.manage ? "Well done…" : ""} className="h-9 w-full min-w-[160px] rounded-lg border border-[#D5DCEA] px-2.5 disabled:bg-transparent" aria-label={`Feedback for ${r.name}`} /></td>
                        <td className="px-4 py-2 text-right">{can.manage && <Button size="sm" variant="soft" disabled={busy === r.student_id || e.score === ""} onClick={() => mark(r)}>{r.status === "Checked" ? "Update" : "Save mark"}</Button>}</td>
                      </tr>); })}</tbody>
                </table>
              </div>
            </div>)}
        </div>)}
    </Overlay>
  );
}
