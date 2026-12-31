"use client";
/* Marks-entry helpers for the score sheet:
 *  - OcrMarksModal: photograph or scan the paper marks list → read it (on this device, or with the
 *    school's AI reader when one is set up) → review every value with its confidence → fill the sheet.
 *    Nothing is saved until the teacher presses Save changes on the sheet.
 *  - Sheet layout: each teacher arranges the sheet for themselves — column order, hidden columns,
 *    display names, row order, density, a pass-mark highlight and private note columns. Saved per
 *    teacher on the server; report cards and the official scheme do not change. */
import * as React from "react";
import { X, ScanLine, Camera, ImagePlus, Cpu, Sparkles, CheckCircle2, AlertTriangle, ArrowUp, ArrowDown, Eye, EyeOff, Plus, Trash2, SlidersHorizontal, RotateCcw, Type } from "lucide-react";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import { renderPage } from "@/components/school/scan";
import { readImages, parseMarks, mapServerRows, type ParsedRow, type ScoreCol, type Learner } from "@/lib/school/ocr";
import { Btn, inp, Sel } from "./rw-ui";

function Sheet({ title, eyebrow, onClose, children, footer }: { title: string; eyebrow?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  React.useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[#0B1020]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-[#E2E6EF] px-5 py-3.5">
          <div>{eyebrow && <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#263FA8]">{eyebrow}</div>}<h2 className="text-[15px] font-bold text-[#0B1020]">{title}</h2></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </header>
        <div className="lx-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E6EF] bg-[#FAFBFE] px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

type Shot = { id: string; src: string; rotate: number };
const readUrl = (f: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
const blobUrl = (b: Blob) => readUrl(b);
const confTone = (c: number) => c >= 80 ? "bg-emerald-50 text-emerald-700 border-emerald-200" : c >= 60 ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-red-50 text-red-700 border-red-200";

export function OcrMarksModal({ sheetId, subject, learners, cols, current, onApply, onClose }:
  { sheetId: number; subject: string; learners: Learner[]; cols: ScoreCol[]; current: (sid: number, key: string) => string; onApply: (changes: { student_id: number; key: string; value: string }[]) => void; onClose: () => void }) {
  const [shots, setShots] = React.useState<Shot[]>([]);
  const [enhance, setEnhance] = React.useState(true);
  const [mode, setMode] = React.useState<"device" | "server" | "text">("device");
  const [server, setServer] = React.useState(false);
  const [pasted, setPasted] = React.useState("");
  const [byOrder, setByOrder] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null); const [pct, setPct] = React.useState(0);
  const [err, setErr] = React.useState("");
  const [rows, setRows] = React.useState<(ParsedRow & { use: boolean })[] | null>(null);
  const [unmatched, setUnmatched] = React.useState<(ParsedRow & { use: boolean })[]>([]);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const [overwrite, setOverwrite] = React.useState(false);
  const cam = React.useRef<HTMLInputElement>(null); const pick = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { api<any>("/api/academics/desk/ocr-status").then((r) => setServer(!!r.server)).catch(() => {}); }, []);
  const add = async (fl: FileList | null) => {
    if (!fl) return; const out: Shot[] = [];
    for (const f of [...fl].filter((x) => x.type.startsWith("image/")).slice(0, 8 - shots.length)) out.push({ id: Math.random().toString(36).slice(2), src: await readUrl(f), rotate: 0 });
    if (!out.length) setErr("Choose photos of the marks list (JPG or PNG). For a PDF or Excel file, use Import workbook instead.");
    else setErr("");
    setShots((s) => [...s, ...out]);
  };
  const finishRows = (r: { rows: ParsedRow[]; unmatched: ParsedRow[] }) => {
    const keep = (x: ParsedRow) => x.conf >= 60 && !x.issues.some((i) => /above the maximum|more than one line/.test(i));
    setRows(r.rows.map((x) => ({ ...x, use: keep(x) })));
    setUnmatched(r.unmatched.map((x) => ({ ...x, use: false })));
  };
  const read = async () => {
    setErr(""); setWarnings([]); setRows(null);
    try {
      if (mode === "text") {
        if (!pasted.trim()) throw new Error("Paste or type the marks list first.");
        finishRows(parseMarks(pasted.split(/\n/).map((t) => ({ text: t.trim(), conf: 95 })).filter((x) => x.text), learners, cols, { byOrder })); return;
      }
      if (!shots.length) throw new Error("Add a photo of the marks list first.");
      setBusy("prep"); setPct(0);
      const pages: { blob: Blob; width: number; height: number }[] = []; for (const s of shots) pages.push(await renderPage(s, { enhance, max: 2400, quality: 0.92, minWidth: mode === "server" ? undefined : 1800 }));
      if (mode === "server") {
        setBusy("server");
        const images = await Promise.all(pages.map((p) => blobUrl(p.blob)));
        const r = await api<any>("/api/academics/desk/ocr-marks", { method: "POST", body: JSON.stringify({ sheet_id: sheetId, images, columns: cols.map((c) => ({ label: c.label, max: c.max })) }) });
        if (!r.server) { setServer(false); throw new Error("The school's AI reader is not set up. Read on this device instead."); }
        setWarnings(r.warnings || []);
        finishRows(mapServerRows(r.rows || [], learners, cols)); return;
      }
      setBusy("ocr");
      const res = await readImages(pages.map((p) => p.blob), (p) => setPct(Math.round(p * 100)));
      if (res.conf < 55) setWarnings([`The photo was hard to read (average confidence ${res.conf}%). Retake it flat, in good light, or type the doubtful marks.`]);
      finishRows(parseMarks(res.lines, learners, cols, { byOrder }));
    } catch (e: any) { setErr(e.message || "The sheet could not be read."); } finally { setBusy(null); }
  };
  const setVal = (list: "rows" | "un", i: number, key: string, v: string) => (list === "rows" ? setRows : setUnmatched as any)((rs: any[]) => rs.map((r, j) => j === i ? { ...r, values: { ...r.values, [key]: v } } : r));
  const setUse = (list: "rows" | "un", i: number, use: boolean) => (list === "rows" ? setRows : setUnmatched as any)((rs: any[]) => rs.map((r, j) => j === i ? { ...r, use } : r));
  const assign = (i: number, sid: number) => setUnmatched((rs) => rs.map((r, j) => j === i ? { ...r, student_id: sid || null, name: learners.find((l) => l.id === sid)?.name || null, matched_by: sid ? "name" : null, use: !!sid } : r));
  const bad = (c: ScoreCol, v: string) => { const x = String(v ?? "").trim().toUpperCase(); if (!x || x === "ABS" || x === "EX") return false; const n = Number(x); return Number.isNaN(n) || n < 0 || n > c.max; };
  const chosen = [...(rows || []), ...unmatched].filter((r) => r.use && r.student_id);
  const changes = chosen.flatMap((r) => cols.map((c) => ({ c, v: String(r.values[c.key] ?? "").trim() }))
    .filter(({ c, v }) => v && !bad(c, v) && (overwrite || !String(current(r.student_id!, c.key)).trim()))
    .map(({ c, v }) => ({ student_id: r.student_id!, key: c.key, value: v })));
  const invalid = chosen.some((r) => cols.some((c) => bad(c, r.values[c.key])));
  const missingLearners = learners.filter((l) => !(rows || []).some((r) => r.student_id === l.id) && !unmatched.some((r) => r.student_id === l.id));
  const grid = (list: (ParsedRow & { use: boolean })[], which: "rows" | "un") => (
    <table className="w-full border-separate border-spacing-0 text-[12.5px]">
      <thead className="sticky top-0 bg-[#F6F8FC] text-left text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#5B677E]">
        <tr><th className="border-b border-[#E2E6EF] px-2 py-2">Use</th><th className="border-b border-[#E2E6EF] px-2 py-2">Learner</th>
          {cols.map((c) => <th key={c.key} className="border-b border-[#E2E6EF] px-2 py-2">{c.label} <span className="normal-case text-[#263FA8]">/{c.max}</span></th>)}
          <th className="border-b border-[#E2E6EF] px-2 py-2">Read as</th></tr>
      </thead>
      <tbody>{list.map((r, i) => (
        <tr key={i} className={cn(!r.use && "opacity-60")}>
          <td className="border-b border-[#EEF1F6] px-2 py-1.5"><input type="checkbox" checked={r.use} disabled={!r.student_id} onChange={(e) => setUse(which, i, e.target.checked)} aria-label="Use this row" /></td>
          <td className="min-w-[190px] border-b border-[#EEF1F6] px-2 py-1.5">
            {which === "un" ? <select className={cn(inp, "h-8 text-[12px]")} value={r.student_id ?? ""} onChange={(e) => assign(i, Number(e.target.value))}>
              <option value="">Choose the learner…</option>{learners.map((l) => <option key={l.id} value={l.id}>{l.roll_no ? `${l.roll_no}. ` : ""}{l.name}</option>)}</select>
              : <div><div className="font-semibold text-[#172B55]">{r.name}</div><div className="flex items-center gap-1.5 text-[11px] text-[#5B677E]">matched by {r.matched_by}<span className={cn("rounded border px-1 text-[10px] font-bold", confTone(r.conf))}>{r.conf}%</span></div></div>}
          </td>
          {cols.map((c) => { const v = r.values[c.key] ?? ""; const cur = r.student_id ? String(current(r.student_id, c.key)) : "";
            return <td key={c.key} className="border-b border-[#EEF1F6] px-2 py-1.5">
              <input value={v} onChange={(e) => setVal(which, i, c.key, e.target.value)} aria-label={`${r.name || "row"} ${c.label}`}
                className={cn("h-8 w-20 rounded-md border px-2 text-center font-semibold tabular-nums", bad(c, v) ? "border-red-400 bg-red-50" : v ? "border-[#DDE3EE]" : "border-dashed border-[#DDE3EE]")} />
              {cur && cur !== v && <div className="mt-0.5 text-[10px] text-slate-500">sheet: {cur}</div>}</td>; })}
          <td className="max-w-[260px] border-b border-[#EEF1F6] px-2 py-1.5 text-[11px] text-[#5B677E]"><div className="truncate font-mono" title={r.raw}>{r.raw}</div>
            {r.issues.map((x, k) => <div key={k} className="text-amber-700">• {x}</div>)}</td>
        </tr>))}</tbody>
    </table>
  );
  return (
    <Sheet eyebrow="Scan & read marks" title={`Fill ${subject} from a paper marks list`} onClose={onClose}
      footer={rows ? <>
        <label className="mr-auto flex items-center gap-1.5 text-[12px] text-[#3D4A6B]"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />Replace marks already on the sheet</label>
        <Btn kind="outline" onClick={() => setRows(null)}>Back</Btn>
        <Btn icon={CheckCircle2} disabled={!changes.length || invalid} onClick={() => { onApply(changes); onClose(); }}>{invalid ? "Fix the red cells" : `Fill ${changes.length} mark${changes.length === 1 ? "" : "s"}`}</Btn></>
        : <><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn icon={ScanLine} busy={!!busy} onClick={read}>{busy === "ocr" ? `Reading… ${pct}%` : busy === "server" ? "Reading with AI…" : busy ? "Preparing…" : "Read the marks"}</Btn></>}>
      {err && <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{err}</div>}
      {!rows ? (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {([["device", Cpu, "Read on this device", "Private — the photo never leaves this device. Best with printed or neatly written digits."],
              ["server", Sparkles, "School AI reader", server ? "Better with handwriting. Photos are sent to the school's configured AI reader." : "Not set up for this school yet."],
              ["text", Type, "Paste or type a list", "Paste text from a phone's own scanner, or type: roll, name, marks."]] as const).map(([k, Icon, t, d]) => (
              <button key={k} disabled={k === "server" && !server} onClick={() => setMode(k)}
                className={cn("rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50", mode === k ? "border-[#2F57E4] bg-[#EEF2FF] ring-2 ring-[#E0E7FF]" : "border-[#E2E6EF] hover:border-[#B9C8EA]")}>
                <div className="flex items-center gap-2 text-[13px] font-bold text-[#172B55]"><Icon className="h-4 w-4 text-[#263FA8]" />{t}</div>
                <div className="mt-1 text-[11.5px] leading-snug text-[#5B677E]">{d}</div></button>))}
          </div>
          {mode === "text" ? (
            <textarea className={cn(inp, "h-56 py-2 font-mono text-[12.5px]")} value={pasted} onChange={(e) => setPasted(e.target.value)}
              placeholder={`1  Aarav Sharma  18  17  52\n2  Diya Patel    15  AB  40\n…  (columns in this order: ${cols.map((c) => c.label).join(", ")})`} />
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Btn icon={Camera} onClick={() => cam.current?.click()}>{shots.length ? "Add another page" : "Take a photo"}</Btn>
                <Btn kind="outline" icon={ImagePlus} onClick={() => pick.current?.click()}>Choose photos</Btn>
                <label className="ml-auto flex items-center gap-1.5 text-[12px] text-[#3D4A6B]"><input type="checkbox" checked={enhance} onChange={(e) => setEnhance(e.target.checked)} />Document mode (clean up the photo)</label>
                <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
                <input ref={pick} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              </div>
              {shots.length ? (
                <div className="mt-3 flex flex-wrap gap-3">{shots.map((s, i) => (
                  <div key={s.id} className="relative w-40 overflow-hidden rounded-lg border border-[#E2E6EF] bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.src} alt={`Page ${i + 1}`} className={cn("h-48 w-full object-contain", enhance && "grayscale contrast-125")} style={{ transform: `rotate(${s.rotate}deg)` }} />
                    <div className="flex justify-between border-t border-[#E2E6EF] bg-white px-2 py-1 text-[11px]">
                      <button className="font-semibold text-[#263FA8]" onClick={() => setShots((x) => x.map((y) => y.id === s.id ? { ...y, rotate: y.rotate + 90 } : y))}>Rotate</button>
                      <button className="font-semibold text-red-600" onClick={() => setShots((x) => x.filter((y) => y.id !== s.id))}>Remove</button></div>
                  </div>))}</div>
              ) : (
                <button onClick={() => cam.current?.click()} className="mt-3 flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#D7DFED] text-[#5B677E] hover:border-[#2F57E4] hover:text-[#263FA8]">
                  <Camera className="h-7 w-7" /><span className="text-[13px] font-semibold">Photograph the marks list</span><span className="text-[11.5px]">Flat, well lit, the whole table in the frame</span></button>
              )}
            </div>
          )}
          <div className="rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] px-3.5 py-3 text-[12px] leading-relaxed text-[#3D4A6B]">
            <b className="text-[#172B55]">How each line is matched:</b> admission number first, then the learner&apos;s name (small spelling slips are allowed), then the roll number at the start of the line.
            Marks are read left to right in this order: <b>{cols.map((c) => `${c.label} (max ${c.max})`).join(" → ")}</b>. AB/ABS means absent, EX means exempt.
            <label className="mt-1.5 flex items-center gap-1.5"><input type="checkbox" checked={byOrder} onChange={(e) => setByOrder(e.target.checked)} />The list has no names or roll numbers — match rows in register order</label>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-[12px]">
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">{rows.length} learners matched</span>
            {unmatched.length > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">{unmatched.length} lines need a learner</span>}
            {missingLearners.length > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">{missingLearners.length} learners not found on the photo</span>}
            <span className="rounded-full bg-[#EEF2FF] px-2.5 py-1 font-semibold text-[#263FA8]">Rows under 60% confidence start unticked</span>
          </div>
          {warnings.map((w, i) => <div key={i} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">{w}</div>)}
          {rows.length ? <div className="lx-scroll max-h-[46vh] overflow-auto rounded-xl border border-[#E2E6EF]">{grid(rows, "rows")}</div>
            : <div className="rounded-xl border border-dashed border-[#D7DFED] p-6 text-center text-[13px] text-[#5B677E]">No learner could be matched. Check the photo, or use “Paste or type a list”.</div>}
          {unmatched.length > 0 && <div><div className="mb-1.5 text-[12.5px] font-bold text-[#172B55]">Lines without a clear learner — choose who each belongs to</div>
            <div className="lx-scroll max-h-[30vh] overflow-auto rounded-xl border border-amber-200">{grid(unmatched, "un")}</div></div>}
          {missingLearners.length > 0 && <div className="text-[11.5px] text-[#5B677E]">Not found: {missingLearners.slice(0, 12).map((l) => l.name).join(", ")}{missingLearners.length > 12 ? ` and ${missingLearners.length - 12} more` : ""}.</div>}
          <p className="text-[11.5px] text-[#5B677E]">Filled marks appear on the sheet highlighted as unsaved. Check them, then press <b>Save changes</b>.</p>
        </div>
      )}
    </Sheet>
  );
}

/* ───────────── sheet layout (per teacher) ───────────── */
export type PrivateCol = { key: string; label: string; kind: "text" | "number" };
export type Layout = { order: string[]; hidden: string[]; labels: Record<string, string>; sort: "roll" | "name" | "admission" | "total"; dense: boolean; passPct: number | null; showRoll: boolean; privateCols: PrivateCol[] };
export const DEFAULT_LAYOUT: Layout = { order: [], hidden: [], labels: {}, sort: "name", dense: false, passPct: 33, showRoll: true, privateCols: [] };

export function useLayout(key: string) {
  const [layout, setLayout] = React.useState<Layout>(DEFAULT_LAYOUT);
  const [loaded, setLoaded] = React.useState(false);
  React.useEffect(() => { let live = true; api<any>(`/api/academics/desk/prefs/${key}`).then((r) => { if (live && r.value) setLayout({ ...DEFAULT_LAYOUT, ...r.value }); }).catch(() => {}).finally(() => live && setLoaded(true)); return () => { live = false; }; }, [key]);
  const save = React.useCallback(async (l: Layout) => { setLayout(l); await api(`/api/academics/desk/prefs/${key}`, { method: "PUT", body: JSON.stringify({ value: l }) }); }, [key]);
  return { layout, save, loaded };
}
/** Teacher-only note values for private columns, per sheet. */
export function useNotes(sheetId: number) {
  const key = `marks-notes-${sheetId}`;
  const [notes, setNotes] = React.useState<Record<string, Record<string, string>>>({});
  const t = React.useRef<any>(null);
  React.useEffect(() => { api<any>(`/api/academics/desk/prefs/${key}`).then((r) => setNotes(r.value || {})).catch(() => {}); }, [key]);
  const set = (sid: number, k: string, v: string) => setNotes((n) => {
    const x = { ...n, [sid]: { ...(n[sid] || {}), [k]: v } };
    clearTimeout(t.current); t.current = setTimeout(() => api(`/api/academics/desk/prefs/${key}`, { method: "PUT", body: JSON.stringify({ value: x }) }).catch(() => {}), 700);
    return x;
  });
  return { notes, set };
}
export function orderCols<T extends { key: string }>(cols: T[], l: Layout) {
  const pos = new Map(l.order.map((k, i) => [k, i]));
  return [...cols].sort((a, b) => (pos.get(a.key) ?? 999 + cols.indexOf(a)) - (pos.get(b.key) ?? 999 + cols.indexOf(b))).filter((c) => !l.hidden.includes(c.key));
}

export function LayoutModal({ cols, layout, onSave, onClose, scoreSheet }: { cols: { key: string; label: string; required?: boolean }[]; layout: Layout; onSave: (l: Layout) => Promise<void>; onClose: () => void; scoreSheet: boolean }) {
  const [l, setL] = React.useState<Layout>(layout);
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState("");
  const [newCol, setNewCol] = React.useState({ label: "", kind: "text" as "text" | "number" });
  const all = orderCols(cols, { ...l, hidden: [] });
  const move = (k: string, d: number) => { const ks = all.map((c) => c.key); const i = ks.indexOf(k), j = i + d; if (j < 0 || j >= ks.length) return; [ks[i], ks[j]] = [ks[j], ks[i]]; setL({ ...l, order: ks }); };
  return (
    <Sheet eyebrow="My sheet layout" title="Arrange the marks sheet your way" onClose={onClose}
      footer={<><Btn kind="ghost" icon={RotateCcw} className="mr-auto" onClick={() => setL(DEFAULT_LAYOUT)}>Reset to the school layout</Btn><Btn kind="outline" onClick={onClose}>Cancel</Btn>
        <Btn icon={CheckCircle2} busy={busy} onClick={async () => { setBusy(true); try { await onSave(l); onClose(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>Save layout</Btn></>}>
      {err && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800">{err}</div>}
      <p className="mb-3 text-[12.5px] text-[#3D4A6B]">These settings change only how <b>you</b> see and enter the sheet. The marking scheme, the maximum marks and the report card stay as the school set them.</p>
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Columns — order, name on screen, show or hide</div>
          <div className="divide-y divide-[#EEF1F6] rounded-xl border border-[#E2E6EF]">
            {all.map((c, i) => { const hid = l.hidden.includes(c.key); return (
              <div key={c.key} className={cn("flex items-center gap-2 px-3 py-2", hid && "bg-slate-50")}>
                <div className="flex flex-col"><button aria-label="Move up" disabled={i === 0} onClick={() => move(c.key, -1)} className="text-slate-400 hover:text-[#263FA8] disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button aria-label="Move down" disabled={i === all.length - 1} onClick={() => move(c.key, 1)} className="text-slate-400 hover:text-[#263FA8] disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button></div>
                <input className={cn(inp, "h-8 flex-1 text-[12.5px]")} value={l.labels[c.key] ?? c.label} onChange={(e) => setL({ ...l, labels: { ...l.labels, [c.key]: e.target.value.slice(0, 40) } })} aria-label={`Name for ${c.label}`} />
                <span className="w-24 truncate text-[11px] text-slate-500" title={c.label}>{c.label}</span>
                <button onClick={() => setL({ ...l, hidden: hid ? l.hidden.filter((x) => x !== c.key) : [...l.hidden, c.key] })} disabled={!hid && c.required}
                  title={c.required && !hid ? "Required columns stay visible" : undefined} className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-semibold disabled:opacity-40", hid ? "text-slate-500 hover:bg-slate-100" : "text-[#263FA8] hover:bg-[#EEF2FF]")}>
                  {hid ? <><EyeOff className="h-3.5 w-3.5" />Hidden</> : <><Eye className="h-3.5 w-3.5" />Shown</>}</button>
              </div>); })}
          </div>
          <div className="mt-4 mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">My private columns (not on report cards)</div>
          <div className="space-y-1.5">
            {l.privateCols.map((p) => <div key={p.key} className="flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/50 px-3 py-1.5 text-[12.5px]">
              <span className="flex-1 font-semibold text-violet-900">{p.label}</span><span className="text-[11px] text-violet-700">{p.kind === "number" ? "Number" : "Note"}</span>
              <button aria-label={`Remove ${p.label}`} onClick={() => setL({ ...l, privateCols: l.privateCols.filter((x) => x.key !== p.key) })} className="text-red-600"><Trash2 className="h-3.5 w-3.5" /></button></div>)}
            <div className="flex gap-2">
              <input className={cn(inp, "h-8 text-[12.5px]")} value={newCol.label} onChange={(e) => setNewCol({ ...newCol, label: e.target.value.slice(0, 30) })} placeholder="e.g. Notebook check, Retest, Remarks to self" />
              <select className={cn(inp, "h-8 w-28 text-[12.5px]")} value={newCol.kind} onChange={(e) => setNewCol({ ...newCol, kind: e.target.value as any })}><option value="text">Note</option><option value="number">Number</option></select>
              <Btn size="sm" kind="soft" icon={Plus} disabled={!newCol.label.trim() || l.privateCols.length >= 6} onClick={() => { setL({ ...l, privateCols: [...l.privateCols, { key: `p_${Date.now().toString(36)}`, label: newCol.label.trim(), kind: newCol.kind }] }); setNewCol({ label: "", kind: "text" }); }}>Add</Btn>
            </div>
            <p className="text-[11px] text-[#5B677E]">Private columns are saved for you only, per sheet. To put a new column on the report card, ask the results coordinator to add it to the marking scheme.</p>
          </div>
        </div>
        <div className="space-y-3">
          <Sel label="Order learners by" value={l.sort} onChange={(v) => setL({ ...l, sort: v as any })} options={[{ value: "roll", label: "Roll number" }, { value: "name", label: "Name (A–Z)" }, { value: "admission", label: "Admission number" }, ...(scoreSheet ? [{ value: "total", label: "Total (highest first)" }] : [])]} />
          <label className="block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Highlight totals below (%)</span>
            <input className={inp} type="number" min={0} max={100} value={l.passPct ?? ""} onChange={(e) => setL({ ...l, passPct: e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value))) })} placeholder="Off" /></label>
          <label className="flex items-center gap-2 rounded-lg border border-[#E2E6EF] px-3 py-2 text-[12.5px] text-[#172B55]"><input type="checkbox" checked={l.dense} onChange={(e) => setL({ ...l, dense: e.target.checked })} /><SlidersHorizontal className="h-3.5 w-3.5 text-[#5B677E]" />Compact rows (more learners on screen)</label>
          <label className="flex items-center gap-2 rounded-lg border border-[#E2E6EF] px-3 py-2 text-[12.5px] text-[#172B55]"><input type="checkbox" checked={l.showRoll} onChange={(e) => setL({ ...l, showRoll: e.target.checked })} />Show the roll number beside each name</label>
        </div>
      </div>
    </Sheet>
  );
}
