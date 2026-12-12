"use client";
/* Edition 12 (M44) · Report Card Studio — the Results screen for schools that run three terms
 * (Nigeria: Nursery/KG, Primary 1–6, JSS 1–3, SSS 1–3). Ported from the kit's web/rc-studio.js.
 * It reads through /rc/* and never writes directly. Every change it makes (set-up, scores,
 * generating, publishing) starts the SAME Command Centre command a person could type or speak,
 * so it gets the same plan → preview → approval → proof. */
import { useState } from "react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, useApi } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { rcOpen } from "./academics-ng";

const TN: Record<number, string> = { 1: "First Term", 2: "Second Term", 3: "Third Term" };
const MODES: Record<string, string> = { TERM_ONLY: "This term only", TERM_WITH_PREVIOUS: "This term, with earlier term totals shown", CUMULATIVE_AVERAGE: "Cumulative: average of the terms so far", WEIGHTED: "Weighted session average" };
const SCALES: Record<string, string> = { WAEC: "WAEC / NECO (A1–F9)", PRIMARY_AF: "Primary (A–F)", EARLY_YEARS: "Early years (descriptive)" };
const SHORT: Record<string, string> = { honesty: "Hon.", leadership: "Lead.", punctuality: "Punc.", cleanliness: "Clean.", attentiveness: "Attn.", maturity: "Mat.", attendance: "Attend.", politeness: "Pol." };
const norm = (x: any) => String(x ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const f2 = (v: any) => (v == null || v === "" ? "—" : Number(v).toFixed(2));

export function ReportCardStudioView() {
  const app = useApp();
  const initTab = (app.route.params as any)?.studioTab;
  const [cid, setCid] = useState<number | null>(null);
  const [tab, setTab] = useState<"setup" | "scores" | "remarks" | "results" | "print">((["setup", "scores", "remarks", "results", "print"] as const).includes(initTab) ? initTab : "setup");
  const [term, setTerm] = useState<number | null>(null);
  const [sub, setSub] = useState<string | null>(null);
  const [grid, setGrid] = useState<any>(null);
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const [bs, setBs] = useState<any>(null); const [bsMode, setBsMode] = useState("");
  const [kind, setKind] = useState<"auto" | "termly" | "cumulative">("auto");
  const [pasteKey, setPasteKey] = useState<string | null>(null);
  const [paste, setPaste] = useState("");
  const [rm, setRm] = useState<any>(null);
  const [remEdits, setRemEdits] = useState<Record<string, Record<string, string>>>({});
  const [domEdits, setDomEdits] = useState<Record<string, any>>({});
  const [toast, setToast] = useState<string | null>(null);

  const classesQ = useApi<any>("/rc/classes");
  const presetsQ = useApi<any>("/rc/presets");
  const schoolQ = useApi<any>("/rc/school");
  const capsQ = useApi<any>("/api/v1/cc/me/capabilities");
  const caps = capsQ.data;
  const classes: any[] = classesQ.data?.classes ?? [];
  const presets = presetsQ.data; const school = schoolQ.data;
  const isLoading = classesQ.loading;
  const cls = classes.find(c => c.id === cid) ?? classes[0];
  const curTerm = term ?? cls?.current_term ?? 1;
  const can = (t: string) => (caps?.tools ?? []).includes(t);
  const shell = "rounded-2xl border border-lx-border bg-white p-4 shadow-sm";

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-8 w-72" /><Skeleton className="h-64 rounded-2xl" /></div>;
  if (!classes.length) return (<div className="space-y-4"><Breadcrumbs /><PageHeader title="Report Card Studio" description="No classes use termly report cards in your campus yet. Switch the campus to Bright Heritage, Ibadan (Mrs. Funmilayo Adebayo, Head Teacher) to see the Nigerian demo school." /></div>);

  const start = (fn: string, args: any, utterance: string) => app.navigate("ai", "command-centre", { seedRun: { fn, args, utterance } }, "Command Centre");
  const loadGrid = async (c = cls, t = curTerm, s = sub ?? c?.subjects?.[0]?.id) => { if (!c) return; const g = await api<any>(`/rc/grid?class_id=${encodeURIComponent(c.id)}&term=${t}&subject_id=${encodeURIComponent(s)}`); setGrid(g); setSub(s); setPasteKey(g.components?.at(-1)?.key ?? null); };
  const loadRemarks = async (c = cls, t = curTerm) => { if (!c) return; setRm(null); setRm(await api<any>(`/rc/remarks?class_id=${encodeURIComponent(c.id)}&term=${t}`)); };
  const loadBroadsheet = async (c = cls, t = curTerm, mode = bsMode) => { if (!c) return; setBs(null);
    try { const r = await api<any>("/api/v1/cc/runs", { method: "POST", body: JSON.stringify({ fn: "class_broadsheet", args: { class_ref: c.arm, term: t, ...(mode ? { mode } : {}) }, utterance: `Report Card Studio · ${c.arm} ${TN[t]} broadsheet`, channel: "canvas" }) }); setBs({ run: r.run.id, a: r.answer }); }
    catch (err: any) { setBs({ error: err.message }); } };
  const openTab = (t: typeof tab) => { setTab(t); if (t === "scores") loadGrid(); if (t === "results") loadBroadsheet(); if (t === "remarks") loadRemarks(); };
  const pickClass = (c: any) => { setCid(c.id); setTerm(c.current_term); setSub(c.subjects?.[0]?.id ?? null); setEdits({}); setBs(null); setBsMode(""); setRemEdits({}); setDomEdits({}); if (tab === "scores") loadGrid(c, c.current_term, c.subjects?.[0]?.id); if (tab === "results") loadBroadsheet(c, c.current_term); if (tab === "remarks") loadRemarks(c, c.current_term); };

  /* scores helpers (the kit's logic) */
  const cellVal = (sid: string, k: string) => { const e = edits[sid]?.[k]; if (e !== undefined) return e; return grid?.students?.find((s: any) => s.id === sid)?.values?.[k]; };
  const bad = (v: any, max: number) => v !== "" && v != null && !/^(abs|ex)$/i.test(String(v)) && (!/^\d+(\.\d+)?$/.test(String(v)) || Number(v) > max);
  const changes = () => { const out: any[] = []; for (const [sid, vals] of Object.entries(edits)) { const st = grid?.students?.find((s: any) => s.id === sid); if (!st) continue; const v = Object.fromEntries(Object.entries(vals).filter(([k, x]) => x !== "" && String(x) !== String(st.values[k] ?? ""))); if (Object.keys(v).length) out.push({ st, v }); } return out; };

  const tabs = (
    <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-lx-border" role="tablist">
      {([["setup", "1 · Set up the card"], ["scores", "2 · Enter scores"], ["remarks", "3 · Remarks & ratings"], ["results", "4 · Check results"], ["print", "5 · Generate, print & publish"]] as const).map(([k, label]) => (
        <button key={k} role="tab" aria-selected={tab === k} onClick={() => openTab(k)} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-[12.5px]", tab === k ? "border-lx-primary font-bold text-lx-primary" : "border-transparent font-medium text-slate-500 hover:text-slate-700")}>{label}</button>
      ))}
    </nav>
  );

  const termSel = () => (<label className="text-[12.5px] font-semibold text-slate-600">Term <select value={curTerm} onChange={(e) => { const t = Number(e.target.value); setTerm(t); setEdits({}); setRemEdits({}); setDomEdits({}); if (tab === "scores") loadGrid(cls, t); else if (tab === "remarks") loadRemarks(cls, t); else if (tab === "results") { if (t === 1 && bsMode && bsMode !== "TERM_ONLY") setBsMode(""); loadBroadsheet(cls, t, t === 1 ? "" : bsMode); } }} className="rounded-lg border border-lx-border bg-white px-2 py-1 font-normal">{[1, 2, 3].map(t => <option key={t} value={t}>{TN[t]}</option>)}</select></label>);

  /* ── 1 · Set up ── */
  const setup = () => {
    const cf = cls.config; const canCfg = can("configure_report_card");
    return (<>
      <div className="grid gap-2.5 lg:grid-cols-2">
        <div className={shell}><div className="text-[11px] font-bold uppercase tracking-wide text-lx-primary">How {cls.arm} is calculated now</div>
          <table className="mt-2 w-full text-[12.5px]"><tbody>{cls.settings.map((r: any) => <tr key={r.setting} className="border-t border-lx-border/60"><th className="w-[34%] py-1.5 text-left font-semibold">{r.setting}</th><td className="py-1.5">{r.value}</td></tr>)}</tbody></table></div>
        <div className={shell}><div className="text-[11px] font-bold uppercase tracking-wide text-lx-primary">The three terms</div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">{[1, 2, 3].map(t => <div key={t} className="rounded-lg border border-lx-border bg-slate-50 p-2"><b className="block text-[12.5px]">{TN[t]}</b><span className="text-[12px] text-slate-600">{cf.term_mode_labels[t]}</span></div>)}</div>
          <p className="mt-2 text-[12px] text-slate-500">Every school can choose differently. A third-term report can be a term-only card or the cumulative end-of-session report used for promotion.</p></div>
      </div>
      <h3 className="mb-2 mt-4 text-[13px] font-bold uppercase tracking-wide text-slate-500">Start from a ready set-up</h3>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {(presets?.presets ?? []).map((p: any) => <div key={p.id} className={cn(shell, cf.name === p.name && "border-lx-primary ring-1 ring-lx-primary")}>
          <b className="text-[13.5px]">{p.name}</b>
          <div className="mt-1 flex flex-wrap gap-1">{p.components.map((x: any) => <span key={x.key} className="rounded bg-slate-50 px-1.5 py-0.5 text-[11.5px] text-slate-600">{x.label} <b>/{x.max}</b></span>)}</div>
          <div className="mt-1 text-[12px] text-slate-500">{SCALES[p.scale] ?? p.scale} · Third term: {MODES[p.term_modes?.[3]]}</div>
          {cf.name === p.name ? <span className="mt-1.5 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-lx-primary">IN USE</span> : canCfg ? <button onClick={() => start("configure_report_card", { class_ref: cls.arm, preset: p.id }, `Use the “${p.name}” set-up for ${cls.arm}`)} className="mt-1.5 rounded-lg border border-lx-border px-2.5 py-1 text-[12px] font-semibold text-slate-600 hover:border-lx-primary">Use for {cls.arm} →</button> : null}
        </div>)}
      </div>
      <div className="mt-3 rounded-2xl border border-lx-border bg-white p-4">
        <div className="text-[12.5px] text-slate-600">Or type it: &ldquo;{`set up ${cls.arm} report card with CA1 20, CA2 20 and exam 60, WAEC grading, third term cumulative`}&rdquo;</div>
        <div className="mt-2 flex flex-wrap gap-1.5">{["set up JSS 1 report card with CA1 20, CA2 20 and exam 60, WAEC grading, third term cumulative", "use our own grading for KG 1: A 70, B 60, C 50, D 45, E 40, F 0", "make JSS 1-A second term cumulative"].map(x => <button key={x} onClick={() => app.navigate("ai", "command-centre", { seedSay: x }, "Command Centre")} className="rounded-full border border-dashed border-lx-border px-2.5 py-1 text-[12px] text-slate-600 hover:border-lx-primary hover:text-lx-primary">&ldquo;{x}&rdquo;</button>)}</div>
        {!canCfg && <p className="mt-2 text-[12px] text-slate-500">Only the Head Teacher can change how report cards are calculated. You can still enter scores and generate cards.</p>}
      </div>
    </>);
  };

  /* ── 2 · Scores ── */
  const scores = () => {
    const G = grid; const pr = G?.progress?.find((p: any) => p.id === sub);
    const ch = changes(); const invalid = G?.students?.some((st: any) => G.components.some((k: any) => bad(cellVal(st.id, k.key), k.max)));
    const incomplete = (G?.progress ?? []).filter((p: any) => p.complete < p.of);
    return (<>
      <div className="flex flex-wrap items-center gap-2">{termSel()}
        <label className="text-[12.5px] font-semibold text-slate-600">Subject <select value={sub ?? ""} onChange={(e) => { setSub(e.target.value); setEdits({}); loadGrid(cls, curTerm, e.target.value); }} className="rounded-lg border border-lx-border bg-white px-2 py-1 font-normal">{cls.subjects.map((s: any) => { const p = G?.progress?.find((x: any) => x.id === s.id); return <option key={s.id} value={s.id}>{s.name}{p ? ` (${p.complete}/${p.of})` : ""}</option>; })}</select></label>
        {pr && <span className="text-[12.5px] text-slate-600">{G.subject.name}: <b>{pr.complete} of {pr.of}</b> complete</span>}</div>
      {!G ? <div className="mt-3 text-[13px] text-slate-500">Loading scores…</div> : (<>
        {incomplete.length ? <div className="mt-2.5 flex flex-wrap gap-1.5">{incomplete.map((p: any) => <button key={p.id} onClick={() => { setSub(p.id); setEdits({}); loadGrid(cls, curTerm, p.id); }} className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-700">{p.name}: {p.of - p.complete} missing</button>)}</div>
          : <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[12.5px] text-emerald-700">All subjects complete for this term ✓</div>}
        <div className="learnx-scroll mt-2 overflow-x-auto rounded-xl border border-lx-border bg-white"><table className="w-full border-collapse text-[12.5px]">
          <thead><tr className="bg-lx-navy text-white"><th className="px-2 py-1.5 text-left">#</th><th className="px-2 py-1.5 text-left">Student</th>{G.components.map((k: any) => <th key={k.key} className="px-2 py-1.5 text-right">{k.label}<span className="text-[10px] opacity-70">/{k.max}</span></th>)}<th className="px-2 py-1.5 text-right">Total<span className="text-[10px] opacity-70">/{G.total_max}</span></th><th className="px-2 py-1.5 text-left">Status</th></tr></thead>
          <tbody>{G.students.map((st: any, i: number) => { const vals = G.components.map((k: any) => cellVal(st.id, k.key)); const done = vals.every(v => v !== "" && v != null); const tot = vals.every(v => /^\d+(\.\d+)?$/.test(String(v))) ? vals.reduce((s: number, v: any) => s + Number(v), 0) : null;
            return <tr key={st.id} className="border-t border-lx-border/60"><td className="px-2 py-1.5 tabular-nums">{i + 1}</td><td className="px-2 py-1.5">{st.name}</td>
              {G.components.map((k: any) => { const v = cellVal(st.id, k.key); const changed = edits[st.id]?.[k.key] !== undefined && String(edits[st.id][k.key]) !== String(st.values[k.key] ?? "");
                return <td key={k.key} className="px-2 py-1.5 text-right"><input value={v ?? ""} onChange={(e) => { const nv = e.target.value.trim(); setEdits(E => ({ ...E, [st.id]: { ...(E[st.id] || {}), [k.key]: nv } })); }} className={cn("w-14 rounded-md border px-1.5 py-1 text-right tabular-nums", bad(v, k.max) ? "border-red-400 bg-red-50" : changed ? "border-amber-400" : "border-lx-border")} inputMode="numeric" aria-label={`${st.name} ${k.label}`} placeholder="—" /></td>; })}
              <td className="px-2 py-1.5 text-right font-bold tabular-nums">{tot ?? (st.total ?? "—")}</td><td className="px-2 py-1.5">{done ? <span className="text-emerald-600">✓</span> : <span className="text-[11.5px] text-amber-600">missing {G.components.filter((k: any) => { const v = cellVal(st.id, k.key); return v === "" || v == null; }).map((k: any) => k.label).join(", ")}</span>}</td></tr>; })}</tbody>
        </table></div>
        <div className={cn(shell, "mt-2.5")}><div className="text-[11px] font-bold uppercase tracking-wide text-lx-primary">Paste a column from Excel or the teacher's mark sheet</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-slate-600">Into
            <select value={pasteKey ?? ""} onChange={e => setPasteKey(e.target.value)} className="rounded-lg border border-lx-border bg-white px-2 py-1">{G.components.map((k: any) => <option key={k.key} value={k.key}>{k.label} (/{k.max})</option>)}</select>
            <span className="text-slate-400">One student per line: name, then the score. ABS = absent, EX = exempt.</span></div>
          <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={3} placeholder={"Abdullahi Yakubu\t52\nBlessing Okafor\t47"} aria-label="Pasted scores" className="mt-1.5 w-full rounded-lg border border-lx-border px-2.5 py-2 text-[12.5px]" />
          <button onClick={() => { const miss: string[] = []; let n = 0; const E: any = { ...edits };
            for (const line of paste.split(/\n/).map(l => l.trim()).filter(Boolean)) { const m = line.match(/^(.*?)[\t,;:\s]+(\d{1,3}(?:\.\d+)?|abs|ex)\s*$/i); if (!m) { miss.push(line); continue; }
              const q = norm(m[1]); const st = G.students.find((s: any) => norm(s.name) === q) ?? G.students.find((s: any) => norm(s.name).includes(q) || q.includes(norm(s.name)));
              if (!st) { miss.push(m[1]); continue; } (E[st.id] ??= {})[pasteKey ?? G.components.at(-1).key] = /^(abs|ex)$/i.test(m[2]) ? m[2].toUpperCase() : m[2]; n++; }
            setEdits(E); setToast(`${n} score${n === 1 ? "" : "s"} filled${miss.length ? ` · not matched: ${miss.slice(0, 3).join(", ")}` : ""}. Check them, then preview and save.`); }}
            className="mt-1.5 rounded-lg border border-lx-border px-2.5 py-1 text-[12.5px] font-semibold text-slate-600">Fill the column</button></div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] text-slate-600"><b>{ch.length}</b> student{ch.length === 1 ? "" : "s"} changed{invalid ? " · " : ""}{invalid && <span className="font-semibold text-red-600">some scores are above the maximum</span>}</span>
          <button disabled={!ch.length || invalid} onClick={() => start("enter_scores", { class_ref: cls.arm, term: G.term, session: G.session, subject_ref: G.subject.name, scores: ch.map(x => ({ student_ref: x.st.name, values: Object.fromEntries(Object.entries(x.v).map(([k, v]: any) => [k, /^\d+$/.test(String(v)) ? Number(v) : String(v).toUpperCase()])) })) }, `Enter ${G.subject.name} scores for ${ch.length} student${ch.length === 1 ? "" : "s"} in ${cls.arm} (${TN[G.term]})`)}
            className="rounded-lg bg-lx-primary px-3 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-40">{ch.length ? `Preview and save ${ch.length} student${ch.length === 1 ? "" : "s"}` : "Preview and save"}</button>
          <button disabled={!ch.length} onClick={() => setEdits({})} className="rounded-lg border border-lx-border px-3 py-1.5 text-[12.5px] font-semibold text-slate-600 disabled:opacity-40">Discard</button>
          <span className="text-[12px] text-slate-500">Or say it: &ldquo;Enter {cls.arm} {String(G.subject.name).toLowerCase()} exam scores: …&rdquo;</span></div>
      </>)}
    </>);
  };

  /* ── 3 · Remarks ── */
  const remarks = () => {
    if (!rm) return <div className="mt-3 text-[13px] text-slate-500">Loading pupils…</div>; if (rm.error) return <div className="mt-3 text-[13px] text-red-600">{rm.error}</div>;
    const isHead = can("update_school_branding"); const A: any[] = rm.affective ?? []; const P: any[] = rm.psychomotor ?? [];
    const remCh = Object.values(remEdits).filter(v => Object.keys(v).length).length; const domCh = Object.keys(domEdits).length;
    return (<>
      <div className="flex flex-wrap items-center gap-2">{termSel()}{can("enter_remarks") && <button onClick={() => start("enter_remarks", { class_ref: cls.arm, term: curTerm, use_suggested: true }, `Fill every empty remark for ${cls.arm} (${TN[curTerm]}) with LearnX's suggestions`)} className="rounded-lg border border-lx-border px-2.5 py-1 text-[12.5px] font-semibold text-slate-600">Fill every empty remark with LearnX's suggestion</button>}</div>
      <p className="mt-1.5 text-[12px] text-slate-500">Empty boxes print LearnX's suggestion (shown as the placeholder), written from each pupil's own result. Ratings: 1 very poor … 5 excellent.</p>
      <div className="learnx-scroll mt-2 overflow-x-auto rounded-xl border border-lx-border bg-white"><table className="w-full border-collapse text-[12.5px]">
        <thead><tr className="bg-lx-navy text-white"><th className="px-2 py-1.5 text-left">Pupil</th><th className="min-w-[220px] px-2 py-1.5 text-left">Class teacher's remark</th>{isHead && <th className="min-w-[200px] px-2 py-1.5 text-left">Head teacher's remark</th>}{A.map(([k, l]: any) => <th key={k} title={l} className="px-2 py-1.5">{SHORT[k] ?? l}</th>)}{P.map(([k, l]: any) => <th key={k} title={l} className="px-2 py-1.5">{SHORT[k] ?? l}</th>)}</tr></thead>
        <tbody>{rm.students.map((st: any) => <tr key={st.id} className="border-t border-lx-border/60">
          <td className="px-2 py-1.5"><b>{st.name}</b><span className="block text-[11.5px] text-slate-500">{st.average != null ? `${f2(st.average)}% · ${st.grade}${st.position ? " · pos " + st.position : ""}` : "incomplete"}</span></td>
          <td className="px-2 py-1.5"><textarea rows={2} value={remEdits[st.id]?.class_teacher ?? st.remarks?.class_teacher ?? ""} placeholder={st.suggested?.class_teacher ?? ""} aria-label={`Class teacher remark for ${st.name}`}
            onChange={e => setRemEdits(R => { const o = st.remarks?.class_teacher ?? ""; const N = { ...R }; const cur = { ...(N[st.id] || {}) }; if (e.target.value.trim() === o) delete cur.class_teacher; else cur.class_teacher = e.target.value; if (Object.keys(cur).length) N[st.id] = cur; else delete N[st.id]; return N; })}
            className="w-full rounded-md border border-lx-border px-2 py-1 text-[12.5px]" /></td>
          {isHead && <td className="px-2 py-1.5"><textarea rows={2} value={remEdits[st.id]?.head_teacher ?? st.remarks?.head_teacher ?? ""} placeholder={st.suggested?.head_teacher ?? ""} aria-label={`Head teacher remark for ${st.name}`}
            onChange={e => setRemEdits(R => { const o = st.remarks?.head_teacher ?? ""; const N = { ...R }; const cur = { ...(N[st.id] || {}) }; if (e.target.value.trim() === o) delete cur.head_teacher; else cur.head_teacher = e.target.value; if (Object.keys(cur).length) N[st.id] = cur; else delete N[st.id]; return N; })}
            className="w-full rounded-md border border-lx-border px-2 py-1 text-[12.5px]" /></td>}
          {A.map(([k]: any) => <td key={k} className="px-2 py-1.5 text-center"><select value={domEdits[st.id]?.affective?.[k] ?? st.domains?.affective?.[k] ?? ""} aria-label={`${st.name} ${k}`}
            onChange={e => setDomEdits(D => { const N = JSON.parse(JSON.stringify(D)); if (e.target.value === "") delete N[st.id]?.affective?.[k]; else { ((N[st.id] ??= {}).affective ??= {})[k] = Number(e.target.value); } return N; })}
            className="rounded-md border border-lx-border px-1 py-0.5 text-[12px]"><option value="">–</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></td>)}
          {P.map(([k]: any) => <td key={k} className="px-2 py-1.5 text-center"><select value={domEdits[st.id]?.psychomotor?.[k] ?? st.domains?.psychomotor?.[k] ?? ""} aria-label={`${st.name} ${k}`}
            onChange={e => setDomEdits(D => { const N = JSON.parse(JSON.stringify(D)); if (e.target.value === "") delete N[st.id]?.psychomotor?.[k]; else { ((N[st.id] ??= {}).psychomotor ??= {})[k] = Number(e.target.value); } return N; })}
            className="rounded-md border border-lx-border px-1 py-0.5 text-[12px]"><option value="">–</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></td>)}
        </tr>)}</tbody>
      </table></div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] text-slate-600"><b>{remCh}</b> remark{remCh === 1 ? "" : "s"} and <b>{domCh}</b> pupil{domCh === 1 ? "'s" : "s'"} ratings changed</span>
        <button disabled={!remCh} onClick={() => { const list = Object.entries(remEdits).filter(([, v]) => Object.keys(v).length).map(([sid, v]) => ({ student_ref: rm.students.find((s: any) => s.id === sid).name, ...v })); start("enter_remarks", { class_ref: cls.arm, term: curTerm, remarks: list }, `Save remarks for ${list.length} pupil${list.length === 1 ? "" : "s"} in ${cls.arm} (${TN[curTerm]})`); }} className="rounded-lg bg-lx-primary px-3 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-40">Preview and save remarks</button>
        <button disabled={!domCh} onClick={() => { const list = Object.entries(domEdits).map(([sid, v]: any) => ({ student_ref: rm.students.find((s: any) => s.id === sid).name, ...(v.affective ? { affective: v.affective } : {}), ...(v.psychomotor ? { psychomotor: v.psychomotor } : {}) })); start("rate_domains", { class_ref: cls.arm, term: curTerm, ratings: list }, `Save affective and psychomotor ratings for ${list.length} pupil${list.length === 1 ? "" : "s"} in ${cls.arm} (${TN[curTerm]})`); }} className="rounded-lg bg-lx-primary px-3 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-40">Preview and save ratings</button>
        <span className="text-[12px] text-slate-500">Or say: &ldquo;remark for {rm.students?.[0]?.name ?? "Tobi Adeyemi"}: …&rdquo;</span></div>
    </>);
  };

  /* ── 4 · Results ── */
  const results = () => {
    if (!bs) return <div className="mt-3 text-[13px] text-slate-500">Calculating…</div>; if (bs.error) return <div className="mt-3 text-[13px] text-red-600">{bs.error}</div>;
    const a = bs.a; const items = a?.checks?.items ?? [];
    return (<>
      <div className="flex flex-wrap items-center gap-2">{termSel()}
        <label className="text-[12.5px] font-semibold text-slate-600">Calculate as <select value={bsMode} onChange={e => { setBsMode(e.target.value); loadBroadsheet(cls, curTerm, e.target.value); }} className="rounded-lg border border-lx-border bg-white px-2 py-1 font-normal">
          <option value="">School setting · {cls.config.term_mode_labels[curTerm]}</option>{Object.entries(MODES).filter(([k]) => curTerm > 1 || k === "TERM_ONLY").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
      <div className="mt-2.5 rounded-xl border border-lx-border bg-indigo-50/60 p-3.5"><div className="text-[30px] font-bold tabular-nums">{a?.headline?.display}</div><p className="text-[13px] text-slate-600">{a?.headline?.label}</p></div>
      {items.length ? <div className="mt-2.5 space-y-1.5">{items.map((i: any, x: number) => <div key={x} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px]", i.severity === "error" ? "border-red-200 bg-red-50 text-red-700" : i.severity === "warn" ? "border-amber-200 bg-amber-50 text-amber-700" : "border-lx-border bg-slate-50 text-slate-600")}><span>{i.severity === "error" ? "✕" : i.severity === "warn" ? "!" : "i"}</span>{i.text}{i.where && <span className="text-slate-400"> · {i.where}</span>}</div>)}</div>
        : <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[12.5px] text-emerald-700">No problems found ✓</div>}
      <div className="learnx-scroll mt-2 overflow-x-auto rounded-xl border border-lx-border bg-white"><table className="w-full border-collapse text-[12.5px]">
        <thead><tr className="bg-lx-navy text-white">{(a?.columns ?? []).map((k: string) => <th key={k} className="px-2 py-1.5 text-left">{k}</th>)}</tr></thead>
        <tbody>{(a?.table ?? []).map((r: any, x: number) => <tr key={x} className="border-t border-lx-border/60">{(a.columns ?? []).map((k: string) => <td key={k} className={cn("px-2 py-1.5", k !== "student" && "tabular-nums", r[k] === "missing" && "text-amber-600")}>{String(r[k] ?? "")}</td>)}</tr>)}</tbody>
      </table></div>
      <div className="mt-2.5 flex flex-wrap gap-2 text-[12.5px]"><span className="text-slate-500">Click a student to preview their card.</span>
        <button onClick={() => rcOpen(`/api/v1/cc/runs/${bs.run}/outputs/broadsheet`).catch((e: any) => alert(e?.message))} className="rounded-lg border border-lx-border px-2.5 py-1 font-semibold text-slate-600">Print broadsheet</button>
        <button onClick={() => rcOpen(`/api/v1/cc/runs/${bs.run}/outputs/broadsheet_csv`, "broadsheet.csv").catch((e: any) => alert(e?.message))} className="rounded-lg border border-lx-border px-2.5 py-1 font-semibold text-slate-600">Broadsheet CSV</button>
        <button onClick={() => rcOpen(`/api/v1/cc/runs/${bs.run}/outputs/reportcards`).catch((e: any) => alert(e?.message))} className="rounded-lg border border-lx-border px-2.5 py-1 font-semibold text-slate-600">Preview all cards (draft)</button></div>
    </>);
  };

  /* ── 5 · Print ── */
  const print = () => {
    const canPub = can("publish_report_cards"); const auto = cls.config.term_mode_labels[curTerm];
    const kinds: [string, string, string][] = [["auto", `As set for ${cls.arm}`, auto], ["termly", "Termly report", curTerm > 1 ? "This term, with earlier term totals shown" : "This term only"], ["cumulative", "Cumulative session report", "Each subject averaged over the terms so far; promotion on the Third Term"]];
    return (<>
      <div>{termSel()}</div>
      <div className="mt-2 grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Report type">{kinds.map(([k, l, s]) => <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k as any)} className={cn("rounded-xl border bg-white p-3 text-left", kind === k ? "border-lx-primary ring-1 ring-lx-primary" : "border-lx-border")}><b className="block text-[13px]">{l}</b><span className="text-[12px] text-slate-500">{s}</span></button>)}</div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2"><button onClick={() => start("generate_report_cards", { class_ref: cls.arm, term: curTerm, kind }, `Generate ${TN[curTerm]} ${kind === "cumulative" ? "cumulative " : kind === "termly" ? "termly " : ""}report cards for ${cls.arm}`)} className="rounded-lg bg-lx-primary px-3 py-1.5 text-[12.5px] font-semibold text-white">Check and preview {TN[curTerm]} report cards</button><span className="text-[12px] text-slate-500">Checks for missing or out-of-range scores first. Nothing is visible to parents until you publish.</span></div>
      <h3 className="mb-2 mt-4 text-[13px] font-bold uppercase tracking-wide text-slate-500">Generated report cards</h3>
      {cls.batches?.length ? <div className="learnx-scroll overflow-x-auto rounded-xl border border-lx-border bg-white"><table className="w-full border-collapse text-[12.5px]">
        <thead><tr className="bg-lx-navy text-white">{["Batch", "Term", "Calculation", "Cards", "By", "Status", ""].map((x, i) => <th key={i} className="px-2 py-1.5 text-left">{x}</th>)}</tr></thead>
        <tbody>{[...cls.batches].reverse().map((b: any) => <tr key={b.id} className="border-t border-lx-border/60">
          <td className="px-2 py-1.5 font-mono text-[11.5px]">{b.batch_no}</td><td className="px-2 py-1.5">{TN[b.term]} {b.session}</td><td className="px-2 py-1.5">{b.mode_label}</td><td className="px-2 py-1.5 tabular-nums">{b.cards}</td><td className="px-2 py-1.5">{b.by}</td>
          <td className="px-2 py-1.5"><span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", b.status === "PUBLISHED" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{b.status}</span></td>
          <td className="px-2 py-1.5"><span className="flex flex-wrap gap-1.5">
            <button onClick={() => rcOpen(`/rc/batches/${b.id}/outputs/reportcards`).catch((e: any) => alert(e?.message))} className="rounded-lg border border-lx-border px-2 py-0.5 text-[11.5px] font-semibold text-slate-600">Print all cards</button>
            <button onClick={() => rcOpen(`/rc/batches/${b.id}/outputs/broadsheet`).catch((e: any) => alert(e?.message))} className="rounded-lg border border-lx-border px-2 py-0.5 text-[11.5px] font-semibold text-slate-600">Broadsheet</button>
            {b.status !== "PUBLISHED" && canPub && <button onClick={() => start("publish_report_cards", { class_ref: cls.arm, term: b.term, session: b.session }, `Publish ${TN[b.term]} report cards for ${cls.arm} to parents`)} className="rounded-lg bg-emerald-600 px-2 py-0.5 text-[11.5px] font-semibold text-white">Publish to parents</button>}
          </span></td></tr>)}</tbody>
      </table></div> : <div className="rounded-xl border border-dashed border-lx-border p-4 text-center text-[12.5px] text-slate-500">None yet for this class. Generate above; the cards and broadsheet are kept as a frozen, numbered batch.</div>}
      {!canPub && <p className="mt-2 text-[12px] text-slate-500">Publishing to parents is done by the Head Teacher.</p>}
    </>);
  };

  return (<div className="space-y-4">
    <Breadcrumbs />
    <PageHeader title={`Report cards for ${cls.arm}`} description="Set how the card is calculated, enter scores, check the broadsheet, then generate termly or cumulative report cards. Every change shows a preview first and is kept with proof." />
    <div className="flex flex-wrap gap-1.5">{classes.map(x => <button key={x.id} onClick={() => pickClass(x)} className={cn("rounded-xl border px-3 py-1.5 text-left text-[12px]", x.id === cls.id ? "border-lx-primary bg-indigo-50" : "border-lx-border bg-white")}><b className="block text-[12.5px]">{x.arm}</b><span className="text-slate-500">{x.level} · {x.students} students · {x.teacher}</span></button>)}</div>
    {tabs}
    {tab === "setup" ? setup() : tab === "scores" ? scores() : tab === "remarks" ? remarks() : tab === "results" ? results() : print()}
    {toast && <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-lx-navy px-4 py-2 text-[12.5px] text-white shadow-lg" onClick={() => setToast(null)}>{toast}</div>}
    <button onClick={() => classesQ.reload()} className="hidden" aria-hidden />
  </div>);
}
