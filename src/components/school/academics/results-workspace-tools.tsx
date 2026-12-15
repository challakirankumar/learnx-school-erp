"use client";
// Results workspace — steps 4–5 and the supporting tools (calculate, broadsheet, promotions,
// settings & signatures, release desk, print centre, preview, analytics, corrections).
import * as React from "react";
import { Calculator, CheckCircle2, AlertTriangle, Download, Eye, Printer, Send, Clock, Plus, X, Save, PenTool, Upload, Eraser, RotateCcw, ChevronLeft, ChevronRight, FileText, Package, Search, Loader2, ArrowRight } from "lucide-react";
import { Modal } from "@/components/school/shared";
import { cn } from "@/lib/utils";
import type { Ctx } from "./results-workspace";
import { rw, useRw, rwDownload, rwBlobUrl, useToast, Card, Stat, Pill, Btn, Sel, inp, Toggle, Progress, Check, Avatar, fmtDate, kb, fileToBase64 } from "./rw-ui";

function TermSel({ ctx }: { ctx: Ctx }) { return <Sel label="Term" value={ctx.termId} onChange={v => ctx.setTermId(Number(v))} options={ctx.meta.terms.map((t: any) => ({ value: t.id, label: `${t.session} · ${t.name}` }))} />; }
function ClassSel({ ctx, label = "Class" }: { ctx: Ctx; label?: string }) {
  return <Sel label={label} value={ctx.classId ?? ""} onChange={v => ctx.setClassId(Number(v))} options={ctx.meta.classes.filter((c: any) => c.scheme_id).map((c: any) => ({ value: c.id, label: c.label }))} />;
}
const n1 = (v: any) => (v == null || v === "" ? "—" : Number(v).toFixed(1));

/* ───────────────────────── 4 · calculate ───────────────────────── */
export function CalculateView({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const one = useRw<any>(ctx.classId ? `/calc?term_id=${ctx.termId}&section_id=${ctx.classId}` : null);
  const all = useRw<any>(`/calc/summary?term_id=${ctx.termId}`);
  const [confirm, setConfirm] = React.useState<number[] | null>(null);
  const [busy, setBusy] = React.useState(false); const [sel, setSel] = React.useState<Set<number>>(new Set());
  const rd = one.data?.readiness; const last = one.data?.latest;
  const cls = ctx.meta.classes.find((c: any) => c.id === ctx.classId);
  const run = async (ids: number[]) => {
    setBusy(true);
    try {
      const r = await rw<any>("/calc", { term_id: ctx.termId, section_ids: ids });
      const ok = r.results.filter((x: any) => x.ok).length; const bad = r.results.filter((x: any) => !x.ok);
      toast(`${ok} class${ok === 1 ? "" : "es"} calculated.${bad.length ? ` ${bad.length} skipped: ${bad[0].error}` : ""}`, bad.length ? "info" : "ok");
      one.reload(); all.reload(); setConfirm(null); setSel(new Set());
    } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };
  const rows: any[] = all.data?.classes ?? [];
  const readyIds = rows.filter(r => r.sheets && r.approved === r.sheets && (!r.calc || r.calc.stale)).map(r => r.section_id);
  return (
    <div className="space-y-4">
      <Card eyebrow="Result set" title="Choose the class to calculate" sub="Updates automatically as sheets are approved.">
        <div className="grid gap-3 sm:grid-cols-3"><Sel label="Academic session" value={ctx.meta.terms.find((t: any) => t.id === ctx.termId)?.session} onChange={() => {}} options={ctx.meta.sessions.map((s: string) => ({ value: s, label: s }))} /><TermSel ctx={ctx} /><ClassSel ctx={ctx} /></div>
      </Card>
      {rd && (
        <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <Card eyebrow="Calculation readiness" title={rd.ready ? "This class is ready to calculate" : "This class is not ready yet"} sub={rd.ready ? "All required inputs and approvals are in place." : rd.blockers.join(" · ")}
            actions={<Pill s={rd.ready ? "Eligible" : "Blocked"}>{rd.ready ? "Ready to run" : "Blocked"}</Pill>}>
            <div className="grid gap-2.5 sm:grid-cols-4">
              <Stat label="Unapproved sheets" value={rd.unapproved} tone={rd.unapproved ? "warn" : "ok"} />
              <Stat label="Pending required cells" value={rd.pending_cells} tone={rd.pending_cells ? "warn" : "ok"} hint="Blank cells count as missing" />
              <Stat label="Learners with no scores" value={rd.no_scores} tone={rd.no_scores ? "warn" : "ok"} hint="Left out of positions" />
              <Stat label="Subjects with no scores" value={rd.missing_subjects} tone={rd.missing_subjects ? "bad" : "ok"} />
            </div>
            {!rd.ready && <div className="mt-3 flex flex-wrap gap-2"><Btn size="sm" kind="soft" onClick={() => ctx.go("review")}>Go to review queue</Btn><Btn size="sm" kind="outline" onClick={() => ctx.go("entry")}>Open score sheets</Btn></div>}
          </Card>
          <Card eyebrow="Next action" title={last ? (last.stale ? "Recalculate results" : "Calculation completed") : "No calculation run yet"}
            sub={last ? (last.stale ? "Scores or the scheme changed after the last run." : "Re-running replaces the recorded result with the current inputs.") : "The first successful run records its engine version and warnings."}>
            {last && <div className="mb-3 grid grid-cols-2 gap-2 text-[12px]">
              <div><div className="text-[10.5px] font-bold uppercase text-[#5B677E]">Students</div><b>{last.students}</b></div><div><div className="text-[10.5px] font-bold uppercase text-[#5B677E]">Engine</div><b>{last.engine}</b></div>
              <div><div className="text-[10.5px] font-bold uppercase text-[#5B677E]">Requested</div>{fmtDate(last.at)}</div><div><div className="text-[10.5px] font-bold uppercase text-[#5B677E]">By</div>{last.by}</div>
              <div className="col-span-2"><Pill s={last.stale ? "Stale" : "Current"}>{last.stale ? "Stale" : "Current"}</Pill> {last.warnings?.length ? <span className="ml-1 text-amber-700">{last.warnings.length} warning(s)</span> : <span className="ml-1 text-emerald-700">Completed without engine warnings</span>}</div>
            </div>}
            {ctx.admin ? <Btn className="w-full" icon={Calculator} disabled={!rd.ready} onClick={() => setConfirm([ctx.classId!])}>Calculate results</Btn> : <p className="text-[12px] text-[#5B677E]">An administrator runs the calculation.</p>}
            {last && <div className="mt-2 flex gap-2"><Btn size="sm" kind="outline" className="flex-1" onClick={() => ctx.go("broadsheet")}>Broadsheet</Btn><Btn size="sm" kind="outline" className="flex-1" onClick={() => ctx.go("preview")}>Preview cards</Btn></div>}
            {last?.warnings?.length > 0 && <details className="mt-2 text-[11.5px] text-amber-800"><summary className="cursor-pointer font-semibold">Show warnings</summary><ul className="mt-1 max-h-32 overflow-auto">{last.warnings.slice(0, 30).map((w: string, i: number) => <li key={i}>• {w}</li>)}</ul></details>}
          </Card>
        </div>
      )}
      <Card eyebrow="All classes" title="Calculation status across the term" sub="Select classes whose sheets are all approved and calculate them together."
        actions={ctx.admin && <><Btn size="sm" kind="outline" disabled={!readyIds.length} onClick={() => setSel(new Set(readyIds))}>Select all ready ({readyIds.length})</Btn><Btn size="sm" icon={Calculator} disabled={!sel.size} onClick={() => setConfirm([...sel])}>Calculate selected ({sel.size})</Btn></>}>
        <div className="lx-scroll max-h-[420px] overflow-auto"><table className="w-full text-[12.5px]">
          <thead className="sticky top-0 bg-white"><tr className="text-left text-[10.5px] uppercase tracking-[0.06em] text-[#5B677E]"><th className="w-8 py-1.5"></th><th>Class</th><th>Sheets approved</th><th>Calculation</th><th className="text-right">Class avg</th><th className="text-right">Pass rate</th><th className="pl-5">Released</th></tr></thead>
          <tbody>{rows.map(r => { const ready = r.sheets && r.approved === r.sheets; return (
            <tr key={r.section_id} className={cn("border-t border-[#EEF1F6]", ctx.classId === r.section_id && "bg-[#F6F8FF]")}>
              <td className="py-1.5"><input type="checkbox" disabled={!ready || !ctx.admin} checked={sel.has(r.section_id)} onChange={e => setSel(s => { const n = new Set(s); e.target.checked ? n.add(r.section_id) : n.delete(r.section_id); return n; })} aria-label={`Select ${r.label}`} /></td>
              <td><button className="font-semibold text-[#172B55] hover:text-[#263FA8]" onClick={() => ctx.setClassId(r.section_id)}>{r.label}</button></td>
              <td><div className="flex items-center gap-2"><Progress className="w-24" pct={r.sheets ? (r.approved / r.sheets) * 100 : 0} tone={ready ? "green" : "blue"} /><span>{r.approved}/{r.sheets}</span>{r.submitted > 0 && <span className="text-[11px] text-blue-700">{r.submitted} waiting</span>}</div></td>
              <td><Pill s={!r.calc ? "Not calculated" : r.calc.stale ? "Stale" : "Current"} /></td>
              <td className="text-right tabular-nums">{n1(r.calc?.class_average)}</td><td className="text-right tabular-nums">{r.calc?.pass_rate != null ? `${r.calc.pass_rate}%` : "—"}</td>
              <td className="pl-5">{r.released ? <Pill s="Published" /> : <span className="text-[#5B677E]">—</span>}</td>
            </tr>); })}</tbody>
        </table></div>
      </Card>
      {confirm && (
        <Modal open onClose={() => setConfirm(null)} eyebrow="Calculation request" title="Calculate these results?"
          footer={<><Btn kind="outline" onClick={() => setConfirm(null)}>Cancel</Btn><Btn busy={busy} icon={Calculator} onClick={() => run(confirm)}>Calculate results</Btn></>}>
          <p className="text-[13px] text-[#3D4A6B]">The server snapshots the current inputs and generates totals, grades, averages and class positions for {confirm.length === 1 ? (rows.find(r => r.section_id === confirm[0])?.label ?? cls?.label) : `${confirm.length} classes`}. Ties share a position.</p>
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900"><CheckCircle2 className="h-4 w-4" />All readiness checks are re-run on the server before calculating.</div>
        </Modal>
      )}
    </div>
  );
}

/* ───────────────────────── broadsheet ───────────────────────── */
export function BroadsheetView({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const data = useRw<any>(ctx.classId ? `/broadsheet?term_id=${ctx.termId}&section_id=${ctx.classId}` : null);
  const [q, setQ] = React.useState(""); const [insights, setInsights] = React.useState(false);
  const c = data.data?.calc; const d = c?.data;
  const list = d ? [...d.students].filter((s: any) => !q || `${s.name} ${s.admission_no}`.toLowerCase().includes(q.toLowerCase())).sort((a: any, b: any) => (parseInt(a.position) || 1e9) - (parseInt(b.position) || 1e9)) : [];
  return (
    <div className="space-y-4">
      <Card eyebrow="Broadsheet scope" title="Choose the class" sub="Live: always the latest calculated result." actions={c && <Pill s={c.stale ? "Stale" : "Current"}>{c.stale ? "Stale — recalculate" : "Live results"}</Pill>}>
        <div className="grid gap-3 sm:grid-cols-3"><Sel label="Academic session" value={ctx.meta.terms.find((t: any) => t.id === ctx.termId)?.session} onChange={() => {}} options={ctx.meta.sessions.map((s: string) => ({ value: s, label: s }))} /><TermSel ctx={ctx} /><ClassSel ctx={ctx} /></div>
      </Card>
      {data.loading && !data.data ? <div className="h-80 animate-pulse rounded-2xl bg-slate-100" /> : !c ? (
        <Card><div className="py-8 text-center text-[13px] text-[#5B677E]"><div className="text-[14px] font-bold text-[#172B55]">No calculated result for this class yet</div>Approve its sheets and calculate — the broadsheet appears here.<div className="mt-3"><Btn size="sm" onClick={() => ctx.go("calculate")} icon={Calculator}>Go to calculate</Btn></div></div></Card>
      ) : (<>
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Students" value={d.stats.students} hint={`${d.stats.rankable} rankable`} /><Stat label="Class average" value={n1(d.stats.class_average)} hint="Server calculated" />
          <Stat label="Pass rate" value={`${d.stats.pass_rate ?? 0}%`} hint="Rankable students" tone={d.stats.pass_rate >= 80 ? "ok" : "warn"} /><Stat label="Calculation engine" value={c.engine} hint={`Updated ${fmtDate(c.at)}`} />
        </div>
        <Card pad={false}>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="relative w-64"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input className={cn(inp, "h-8 pl-8")} value={q} onChange={e => setQ(e.target.value)} placeholder="Find a student or admission number" /></div>
            <div className="flex gap-2"><Btn size="sm" kind="outline" onClick={() => setInsights(!insights)}>{insights ? "Hide insights" : "Subject insights"}</Btn>
              <Btn size="sm" icon={Download} onClick={() => rwDownload(`/broadsheet?term_id=${ctx.termId}&section_id=${ctx.classId}&format=xlsx`, "broadsheet.xlsx").catch(e => toast(e.message, "err"))}>Download Excel</Btn></div>
          </div>
          {insights && <div className="border-t border-[#EEF1F6] px-4 py-3"><div className="mb-2 text-[13px] font-bold text-[#172B55]">Subject insights <span className="font-normal text-[#5B677E]">· rankable students only</span></div>
            <table className="w-full text-[12.5px]"><thead><tr className="text-left text-[10.5px] uppercase text-[#5B677E]"><th className="py-1">Subject</th><th className="text-right">Average</th><th className="text-right">Highest</th><th className="text-right">Lowest</th><th className="text-right">Students</th><th className="text-right">Pass rate</th><th className="pl-4">Grade distribution</th></tr></thead>
              <tbody>{d.subjects.map((n: string) => { const x = d.stats.subjects[n] || {}; return <tr key={n} className="border-t border-[#EEF1F6]"><td className="py-1.5 font-semibold text-[#172B55]">{n}</td><td className="text-right tabular-nums">{n1(x.average)}</td><td className="text-right tabular-nums">{n1(x.highest)}</td><td className="text-right tabular-nums">{n1(x.lowest)}</td><td className="text-right">{x.students}</td><td className="text-right">{x.pass_rate ?? "—"}%</td>
                <td className="pl-4 text-[11.5px] text-[#3D4A6B]">{(x.distribution || []).sort((a: any, b: any) => a.g.localeCompare(b.g)).map((g: any) => `${g.g}·${g.n}`).join("  ")}</td></tr>; })}</tbody></table></div>}
          <div className="border-t border-[#EEF1F6] px-4 py-1.5 text-[11.5px] text-[#5B677E]">Student results · {list.length} of {d.students.length} · scroll sideways for more subjects</div>
          <div className="lx-scroll max-h-[62vh] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-[12px]">
              <thead className="sticky top-0 z-[5] bg-[#F6F8FC] text-[10.5px] font-bold uppercase tracking-[0.04em] text-[#5B677E]">
                <tr><th rowSpan={2} className="sticky left-0 z-[6] border-b border-[#E2E6EF] bg-[#F6F8FC] px-2 py-1.5 text-left">Pos.</th><th rowSpan={2} className="sticky left-[44px] z-[6] min-w-[200px] border-b border-[#E2E6EF] bg-[#F6F8FC] px-2 text-left">Student</th>
                  {d.subjects.map((n: string) => <th key={n} colSpan={2} className="border-b border-l border-[#E2E6EF] px-2 py-1.5">{n}</th>)}<th colSpan={3} className="border-b border-l border-[#E2E6EF] bg-[#EEF2FF] px-2">Overall</th></tr>
                <tr>{d.subjects.map((n: string) => <React.Fragment key={n}><th className="border-b border-l border-[#E2E6EF] px-2 py-1">Total</th><th className="border-b border-[#E2E6EF] px-2">Grade</th></React.Fragment>)}<th className="border-b border-l border-[#E2E6EF] bg-[#EEF2FF] px-2">Total</th><th className="border-b border-[#E2E6EF] bg-[#EEF2FF] px-2">Average</th><th className="border-b border-[#E2E6EF] bg-[#EEF2FF] px-2">Grade</th></tr>
              </thead>
              <tbody>{list.map((s: any) => (
                <tr key={s.id} className="hover:bg-[#FAFBFE]">
                  <td className="sticky left-0 z-[4] border-b border-[#EEF1F6] bg-white px-2 py-1.5 font-bold text-[#172B55]">{s.position ?? "—"}</td>
                  <td className="sticky left-[44px] z-[4] border-b border-[#EEF1F6] bg-white px-2"><div className="font-semibold text-[#172B55]">{s.name}</div><div className="text-[10.5px] text-[#5B677E]">{s.admission_no}</div></td>
                  {d.subjects.map((n: string) => { const x = s.subjects[n] || {}; return <React.Fragment key={n}><td className="border-b border-l border-[#EEF1F6] px-2 text-center tabular-nums">{x.exempt ? "EX" : n1(x.total)}</td><td className={cn("border-b border-[#EEF1F6] px-2 text-center font-bold", x.fail ? "text-red-600" : "text-[#263FA8]")}>{x.grade ?? "—"}</td></React.Fragment>; })}
                  <td className="border-b border-l border-[#EEF1F6] bg-[#F8FAFF] px-2 text-center font-semibold tabular-nums">{n1(s.total)}</td><td className="border-b border-[#EEF1F6] bg-[#F8FAFF] px-2 text-center font-bold tabular-nums">{n1(s.average)}</td><td className="border-b border-[#EEF1F6] bg-[#F8FAFF] px-2 text-center font-bold text-[#263FA8]">{s.grade ?? "—"}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </Card>
      </>)}
    </div>
  );
}

/* ───────────────────────── promotions ───────────────────────── */
const DECISIONS = ["Promote", "Promote on trial", "Repeat class", "Graduate", "Withdrawn"];
export function PromotionsView({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const data = useRw<any>(ctx.classId ? `/promotions?term_id=${ctx.termId}&section_id=${ctx.classId}` : null);
  const [ed, setEd] = React.useState<Record<number, { decision: string; note: string }>>({}); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setEd({}), [ctx.classId, ctx.termId]);
  const rows: any[] = data.data?.rows ?? [];
  const get = (r: any) => ed[r.id] ?? { decision: r.decision ?? "", note: r.note ?? "" };
  const counts = rows.reduce((m: any, r: any) => { const k = get(r).decision || r.recommendation; m[k] = (m[k] || 0) + 1; return m; }, {});
  const save = async () => { setBusy(true); try { const list = rows.map(r => ({ student_id: r.id, ...get(r) })).filter(x => x.decision); await rw("/promotions", { term_id: ctx.termId, decisions: list }); toast(`${list.length} decision(s) saved. They print on the report card.`); setEd({}); data.reload(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); } };
  return (
    <div className="space-y-4">
      <Card eyebrow="Promotion decisions" title="Confirm or override the recommendation" sub="Recommendations come from the calculated average, failed subjects and the at-risk line in Settings. The decision prints on the card."
        actions={ctx.admin && rows.length > 0 && <><Btn size="sm" kind="outline" onClick={() => setEd(Object.fromEntries(rows.map(r => [r.id, { decision: r.recommendation === "No result" ? "" : r.recommendation, note: get(r).note }])))}>Accept all recommendations</Btn><Btn size="sm" icon={Save} busy={busy} onClick={save}>Save decisions</Btn></>}>
        <div className="grid gap-3 sm:grid-cols-3"><TermSel ctx={ctx} /><ClassSel ctx={ctx} /><div className="flex flex-wrap items-end gap-1.5">{Object.entries(counts).map(([k, v]) => <span key={k} className="rounded-full bg-[#F3F5FA] px-2.5 py-1 text-[11.5px] font-semibold text-[#3D4A6B]">{k}: {v as number}</span>)}</div></div>
      </Card>
      {!data.data?.calc && !data.loading ? <Card><div className="py-6 text-center text-[13px] text-[#5B677E]">Calculate this class first — recommendations come from the result. <button className="font-semibold text-[#263FA8]" onClick={() => ctx.go("calculate")}>Calculate →</button></div></Card> : (
        <Card pad={false}><div className="lx-scroll max-h-[64vh] overflow-auto"><table className="w-full text-[12.5px]">
          <thead className="sticky top-0 bg-[#F6F8FC] text-left text-[10.5px] uppercase tracking-[0.06em] text-[#5B677E]"><tr><th className="px-3 py-2">Learner</th><th className="text-right">Average</th><th className="text-center">Grade</th><th className="text-center">Pos.</th><th className="text-center">Failed</th><th className="pl-3">Recommendation</th><th className="pl-3">Decision</th><th className="pl-3 pr-3">Note</th></tr></thead>
          <tbody>{rows.map(r => { const g = get(r); return (
            <tr key={r.id} className="border-t border-[#EEF1F6]">
              <td className="px-3 py-1.5"><div className="flex items-center gap-2"><Avatar name={r.name} /><div><div className="font-semibold text-[#172B55]">{r.name}</div><div className="text-[10.5px] text-[#5B677E]">{r.admission_no}</div></div></div></td>
              <td className="text-right tabular-nums">{n1(r.average)}</td><td className="text-center font-bold text-[#263FA8]">{r.grade ?? "—"}</td><td className="text-center">{r.position ?? "—"}</td><td className={cn("text-center", r.fails ? "font-bold text-red-600" : "")}>{r.fails}</td>
              <td className="pl-3"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", r.recommendation === "Promote" ? "bg-emerald-50 text-emerald-700" : r.recommendation === "Repeat class" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700")}>{r.recommendation}</span></td>
              <td className="pl-3"><select disabled={!ctx.admin} value={g.decision} onChange={e => setEd({ ...ed, [r.id]: { ...g, decision: e.target.value } })} className={cn(inp, "h-8 w-44", g.decision && g.decision !== r.recommendation && "border-amber-400")}><option value="">— not decided —</option>{DECISIONS.map(x => <option key={x}>{x}</option>)}</select></td>
              <td className="pl-3 pr-3"><input disabled={!ctx.admin} className={cn(inp, "h-8")} value={g.note} maxLength={300} placeholder={g.decision && g.decision !== r.recommendation ? "Why the override?" : ""} onChange={e => setEd({ ...ed, [r.id]: { ...g, note: e.target.value } })} /></td>
            </tr>); })}</tbody></table></div></Card>
      )}
    </div>
  );
}

/* ───────────────────────── settings & signatures ───────────────────────── */
export function SettingsView({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const data = useRw<any>("/settings"); const [tab, setTab] = React.useState("access");
  const [s, setS] = React.useState<any>(null); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (data.data) setS(JSON.parse(JSON.stringify(data.data))); }, [data.data]);
  if (!s) return <div className="h-80 animate-pulse rounded-2xl bg-slate-100" />;
  const save = async (part: string) => { setBusy(true); try { await rw("/settings", { [part]: s[part] }, "PUT"); toast("Settings saved. Existing report cards stay unchanged."); data.reload(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); } };
  const up = (part: string, k: string, v: any) => setS((x: any) => ({ ...x, [part]: { ...x[part], [k]: v } }));
  const TABS = [["access", "Access & output", "Visibility and broadsheet fields"], ["midterm", "Mid-term cards", "Enable and configure mid-term"], ["notifications", "Notifications", "Family delivery and email copy"], ["signatures", "Signatures", "Printed signers and images"], ["analytics", "Analytics", "Privacy and risk thresholds"]];
  const comps = [...new Map(ctx.meta.schemes.flatMap((x: any) => x.components).map((c: any) => [c.key, c])).values()] as any[];
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-5">{TABS.map(([k, l, d], i) => (
        <button key={k} onClick={() => setTab(k)} className={cn("rounded-xl border px-3 py-2.5 text-left transition-all", tab === k ? "border-[#263FA8] bg-[#EEF2FF] ring-2 ring-[#E0E7FF]" : "border-[#E2E6EF] bg-white hover:border-[#B9C8EA]")}>
          <div className="flex items-center gap-2"><span className="rounded-md bg-white px-1.5 text-[10.5px] font-bold text-[#5B677E]">0{i + 1}</span><span className="text-[13px] font-bold text-[#172B55]">{l}</span></div><div className="mt-0.5 text-[11.5px] text-[#5B677E]">{d}</div></button>))}</div>
      {!ctx.admin && <div className="rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] px-3 py-2 text-[12.5px] text-[#3D4A6B]">You can view these settings. An administrator changes them.</div>}
      {tab === "access" && <Card eyebrow="Editing access and output" title="Who can open released results, and what the broadsheet shows" actions={ctx.admin && <Btn size="sm" icon={Save} busy={busy} onClick={() => save("access")}>Save</Btn>}>
        <div className="grid gap-3 md:grid-cols-2">
          <Toggle on={s.access.teacher_view_published !== false} onChange={v => up("access", "teacher_view_published", v)} disabled={!ctx.admin} label="Let teachers view published cards" sub="Teachers only see learners in classes already assigned to them." />
          <Toggle on={!!s.access.self_approval} onChange={v => up("access", "self_approval", v)} disabled={!ctx.admin} label="Allow requester self-approval" sub="Recommended off: another authorised reviewer must approve a sheet they submitted." />
        </div>
        <div className="mt-4 text-[12px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Broadsheet output · columns shown for each subject</div>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">{["total", "grade", "position"].map(k => <Toggle key={k} disabled={!ctx.admin} on={s.access.columns?.[k] !== false} onChange={v => up("access", "columns", { ...(s.access.columns || {}), [k]: v })} label={k[0].toUpperCase() + k.slice(1)} />)}</div>
      </Card>}
      {tab === "midterm" && <Card eyebrow="Mid-term cards" title="Mid-term progress cards" sub="A lighter card printed from the continuous-assessment parts only." actions={ctx.admin && <Btn size="sm" icon={Save} busy={busy} onClick={() => save("midterm")}>Save</Btn>}>
        <Toggle on={!!s.midterm.enabled} onChange={v => up("midterm", "enabled", v)} disabled={!ctx.admin} label="Enable mid-term cards" sub="Uses the parts selected below; the exam part is left out." />
        <div className="mt-3 flex flex-wrap gap-2">{comps.map(c => <label key={c.key} className="flex items-center gap-1.5 rounded-lg border border-[#E2E6EF] px-2.5 py-1.5 text-[12.5px]"><input type="checkbox" disabled={!ctx.admin} checked={(s.midterm.components || []).includes(c.key)} onChange={e => up("midterm", "components", e.target.checked ? [...(s.midterm.components || []), c.key] : (s.midterm.components || []).filter((x: string) => x !== c.key))} />{c.label}</label>)}</div>
      </Card>}
      {tab === "notifications" && <Card eyebrow="Notifications" title="Family delivery and email copy" sub="{student} and {term} are filled in for each family." actions={ctx.admin && <Btn size="sm" icon={Save} busy={busy} onClick={() => save("notifications")}>Save</Btn>}>
        <div className="grid gap-3 md:grid-cols-2"><Toggle on={s.notifications.in_app !== false} disabled={!ctx.admin} onChange={v => up("notifications", "in_app", v)} label="Parent portal (in-app)" sub="Cards appear in the parent portal the moment they are published." /><Toggle on={s.notifications.email !== false} disabled={!ctx.admin} onChange={v => up("notifications", "email", v)} label="Email to guardians" sub="Sent to guardians with an email address; others are counted as skipped." /></div>
        <label className="mt-3 block"><span className="mb-1 block text-[12px] font-semibold">Email subject</span><input disabled={!ctx.admin} className={inp} value={s.notifications.email_subject || ""} onChange={e => up("notifications", "email_subject", e.target.value)} /></label>
        <label className="mt-3 block"><span className="mb-1 block text-[12px] font-semibold">Email message</span><textarea disabled={!ctx.admin} className={cn(inp, "h-24 py-2")} value={s.notifications.email_body || ""} onChange={e => up("notifications", "email_body", e.target.value)} /></label>
      </Card>}
      {tab === "signatures" && <div className="grid gap-4 xl:grid-cols-2">
        {(["principal", "class_teacher"] as const).map(who => <SignatureCard key={who} who={who} sig={s.signatures[who] || {}} admin={ctx.admin} onSave={async (v) => { try { await rw("/settings", { signatures: { [who]: v } }, "PUT"); toast("Signature saved. New cards print it."); data.reload(); } catch (e: any) { toast(e.message, "err"); } }} />)}
      </div>}
      {tab === "analytics" && <Card eyebrow="Analytics" title="Privacy and risk thresholds" actions={ctx.admin && <Btn size="sm" icon={Save} busy={busy} onClick={() => save("analytics")}>Save</Btn>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block"><span className="mb-1 block text-[12px] font-semibold">At risk below (average %)</span><input type="number" disabled={!ctx.admin} className={inp} value={s.analytics.at_risk_below ?? 40} onChange={e => up("analytics", "at_risk_below", Number(e.target.value))} /></label>
          <label className="block"><span className="mb-1 block text-[12px] font-semibold">Distinction from (average %)</span><input type="number" disabled={!ctx.admin} className={inp} value={s.analytics.distinction_from ?? 75} onChange={e => up("analytics", "distinction_from", Number(e.target.value))} /></label>
          <div className="pt-5"><Toggle on={s.analytics.show_positions_to_parents !== false} disabled={!ctx.admin} onChange={v => up("analytics", "show_positions_to_parents", v)} label="Show positions to parents" /></div>
        </div>
      </Card>}
    </div>
  );
}

function SignatureCard({ who, sig, admin, onSave }: { who: "principal" | "class_teacher"; sig: any; admin: boolean; onSave: (v: any) => Promise<void> }) {
  const [title, setTitle] = React.useState(sig.title || (who === "principal" ? "Principal" : "Class Teacher"));
  const [name, setName] = React.useState(sig.name || ""); const [img, setImg] = React.useState<string | null>(sig.image || null);
  const [mode, setMode] = React.useState<"draw" | null>(null); const [busy, setBusy] = React.useState(false);
  const canvas = React.useRef<HTMLCanvasElement>(null); const drawing = React.useRef(false); const fileRef = React.useRef<HTMLInputElement>(null);
  const toJpeg = (src: CanvasImageSource, w: number, h: number) => { const c = document.createElement("canvas"); const sc = Math.min(1, 600 / w); c.width = Math.round(w * sc); c.height = Math.round(h * sc); const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.9); };
  const pos = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return [(e.clientX - r.left) * (canvas.current!.width / r.width), (e.clientY - r.top) * (canvas.current!.height / r.height)]; };
  React.useEffect(() => { if (mode === "draw" && canvas.current) { const x = canvas.current.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, 600, 180); x.lineWidth = 3; x.lineCap = "round"; x.strokeStyle = "#0F1E45"; } }, [mode]);
  const upload = async (f: File) => { const url = await fileToBase64(f); const im = new Image(); im.onload = () => setImg(toJpeg(im, im.naturalWidth, im.naturalHeight)); im.src = url; };
  return (
    <Card eyebrow={who === "principal" ? "School-wide signer" : "Class signer"} title={who === "principal" ? "Principal signature" : "Class teacher signature"} sub={who === "principal" ? "Printed on report cards where the principal signs." : "Used when a class teacher has no personal signature. The class teacher's name prints under it."}
      actions={<Pill s={img ? "Current" : "Not calculated"}>{img ? "Image added" : "Image required"}</Pill>}>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block"><span className="mb-1 block text-[11.5px] font-semibold text-[#5B677E]">Printed title</span><input disabled={!admin} className={inp} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Principal or Head of School" /></label>
        <label className="block"><span className="mb-1 block text-[11.5px] font-semibold text-[#5B677E]">Printed name</span><input disabled={!admin} className={inp} value={name} onChange={e => setName(e.target.value)} placeholder="Shown below the signature" /></label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[200px_1fr]">
        <div><div className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Current signature</div>
          <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-[#D7DFED] bg-white">{img ? <img src={img} alt="Signature" className="max-h-20 max-w-[180px] object-contain" /> : <PenTool className="h-6 w-6 text-slate-300" />}</div></div>
        <div><div className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Signature method</div>
          {mode === "draw" ? (
            <div><canvas ref={canvas} width={600} height={180} className="h-28 w-full touch-none rounded-xl border border-[#D7DFED] bg-white"
              onPointerDown={e => { drawing.current = true; const [x, y] = pos(e); const c = canvas.current!.getContext("2d")!; c.beginPath(); c.moveTo(x, y); }}
              onPointerMove={e => { if (!drawing.current) return; const [x, y] = pos(e); const c = canvas.current!.getContext("2d")!; c.lineTo(x, y); c.stroke(); }}
              onPointerUp={() => (drawing.current = false)} onPointerLeave={() => (drawing.current = false)} />
              <div className="mt-2 flex gap-2"><Btn size="sm" kind="outline" icon={Eraser} onClick={() => { const c = canvas.current!.getContext("2d")!; c.fillStyle = "#fff"; c.fillRect(0, 0, 600, 180); }}>Clear</Btn><Btn size="sm" kind="soft" onClick={() => { setImg(toJpeg(canvas.current!, 600, 180)); setMode(null); }}>Use drawing</Btn><Btn size="sm" kind="ghost" onClick={() => setMode(null)}>Cancel</Btn></div></div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <button disabled={!admin} onClick={() => setMode("draw")} className="rounded-xl border border-[#E2E6EF] p-3 text-left hover:border-[#B9C8EA] disabled:opacity-50"><PenTool className="h-4 w-4 text-[#263FA8]" /><div className="mt-1 text-[12.5px] font-bold text-[#172B55]">Draw it here</div><div className="text-[11.5px] text-[#5B677E]">Use your pointer or touchscreen.</div></button>
              <button disabled={!admin} onClick={() => fileRef.current?.click()} className="rounded-xl border border-[#E2E6EF] p-3 text-left hover:border-[#B9C8EA] disabled:opacity-50"><Upload className="h-4 w-4 text-[#263FA8]" /><div className="mt-1 text-[12.5px] font-bold text-[#172B55]">Upload an image</div><div className="text-[11.5px] text-[#5B677E]">PNG or JPEG, up to 5 MB.</div></button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
            </div>
          )}</div>
      </div>
      {admin && <div className="mt-3 flex justify-end gap-2">{img && <Btn size="sm" kind="danger" onClick={() => setImg(null)}>Remove image</Btn>}<Btn size="sm" icon={Save} busy={busy} onClick={async () => { setBusy(true); await onSave({ title, name, image: img }); setBusy(false); }}>Save details</Btn></div>}
    </Card>
  );
}

/* ───────────────────────── 5 · release desk ───────────────────────── */
export function ReleaseView({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const [grade, setGrade] = React.useState("");
  const data = useRw<any>(`/release?term_id=${ctx.termId}${grade ? `&grade=${encodeURIComponent(grade)}` : ""}`);
  const [sel, setSel] = React.useState<Set<number>>(new Set()); const [timing, setTiming] = React.useState<"now" | "schedule">("now");
  const [when, setWhen] = React.useState(""); const [busy, setBusy] = React.useState<string | null>(null); const [result, setResult] = React.useState<any[] | null>(null);
  const [hold, setHold] = React.useState({ student: "", reason: "" }); const [holdOpen, setHoldOpen] = React.useState(false);
  const d = data.data; const arms: any[] = d?.arms ?? [];
  const eligible = arms.filter(a => a.eligible);
  const calcCurrent = arms.filter(a => a.checks.find((c: any) => c.key === "calc")?.ok).length;
  const publish = async () => {
    setBusy("pub");
    try { const r = await rw<any>("/release", { term_id: ctx.termId, section_ids: [...sel], schedule_for: timing === "schedule" ? when : null }); setResult(r.results); const ok = r.results.filter((x: any) => x.ok);
      toast(timing === "schedule" ? `${ok.length} release(s) scheduled for ${fmtDate(when.replace("T", " "))}.` : `Published ${ok.reduce((a: number, x: any) => a + (x.cards || 0), 0)} report cards in ${ok.length} class(es).`); setSel(new Set()); data.reload(); }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); }
  };
  const lastDelivery = d?.recent?.[0];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Calculation" value={arms.length ? (calcCurrent === arms.length ? "Current" : `${calcCurrent}/${arms.length}`) : "—"} tone={calcCurrent === arms.length ? "ok" : "warn"} hint="Classes with a current result" />
        <Stat label="Arms ready" value={`${eligible.length}/${arms.length}`} tone={eligible.length ? "ok" : "warn"} hint="Eligible to publish" />
        <Stat label="Cards published" value={arms.reduce((a, x) => a + x.published, 0)} hint={`${d?.holds?.length ?? 0} learner(s) held`} />
        <Stat label="Scheduled" value={d?.scheduled?.length ?? 0} hint="Waiting for their time" />
      </div>
      {arms.some(a => a.outstanding.some((o: string) => o.startsWith("Principal"))) && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12.5px] text-amber-900"><span><b>Signature image not added.</b> Cards print a signature line for the principal until an image is saved.</span><Btn size="sm" kind="outline" onClick={() => ctx.go("settings")}>Add signature</Btn></div>}
      <Card eyebrow="01 · Choose arms to release" title="Review the checks, then select every eligible class" sub="A class is eligible when every sheet is approved and its calculation is current."
        actions={<><Sel value={grade} onChange={g => { setGrade(g); setSel(new Set()); }} placeholder="All class levels" options={(d?.grades ?? []).map((g: string) => ({ value: g, label: g }))} className="w-44" /><Btn size="sm" kind="outline" disabled={!eligible.length} onClick={() => setSel(new Set(eligible.map(a => a.section_id)))}>Select all eligible</Btn></>}>
        {data.loading && !d ? <div className="h-40 animate-pulse rounded-xl bg-slate-100" /> : (
          <div className="lx-scroll max-h-[440px] overflow-auto"><table className="w-full text-[12.5px]">
            <thead className="sticky top-0 bg-white text-left text-[10.5px] uppercase tracking-[0.06em] text-[#5B677E]"><tr><th className="w-8 py-1.5"></th><th>Class arm</th><th>Release checks</th><th>Outstanding</th><th>Status</th></tr></thead>
            <tbody>{arms.map(a => (
              <tr key={a.section_id} className="border-t border-[#EEF1F6] align-top">
                <td className="py-2"><input type="checkbox" disabled={!a.eligible || !ctx.admin} checked={sel.has(a.section_id)} onChange={e => setSel(s => { const n = new Set(s); e.target.checked ? n.add(a.section_id) : n.delete(a.section_id); return n; })} aria-label={`Select ${a.label}`} /></td>
                <td className="py-2"><div className="font-bold text-[#172B55]">{a.label}</div><div className="text-[11px] text-[#5B677E]">{a.students} students · {a.published} published · {a.held} held</div></td>
                <td className="py-2"><div className="flex items-center gap-2"><div className="flex w-28 gap-0.5">{a.checks.map((c: any) => <span key={c.key} title={`${c.label}: ${c.detail}`} className={cn("h-1.5 flex-1 rounded-full", c.ok ? "bg-emerald-500" : "bg-slate-200")} />)}</div><span className="text-[11px] font-semibold text-[#3D4A6B]">{a.complete} of 5</span></div>
                  <div className="mt-1 flex flex-wrap gap-x-2">{a.checks.map((c: any) => <Check key={c.key} ok={c.ok} label={c.label} />)}</div></td>
                <td className="max-w-[300px] py-2 text-[11.5px] text-amber-800">{a.checks.filter((c: any) => !c.ok && !(c.key === "pdfs" && a.checks.some((x: any) => x.key === "calc" && !x.ok))).map((c: any) => <div key={c.key}>{c.detail}</div>)}{a.eligible && a.outstanding.filter((o: string) => !o.startsWith("Principal")).map((o: string, i: number) => <div key={i} className="text-[#5B677E]">{o}</div>)}</td>
                <td className="py-2">{a.release?.status === "Published" ? <Pill s="Published" /> : a.release?.status === "Scheduled" ? <Pill s="Scheduled" /> : <Pill s={a.eligible ? "Eligible" : "Blocked"} />}</td>
              </tr>))}</tbody></table></div>
        )}
        {ctx.admin && <div className="mt-3 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] px-3.5 py-3">
          <div className="text-[12.5px] text-[#3D4A6B]"><b className="text-[#172B55]">{sel.size} arm{sel.size === 1 ? "" : "s"} selected</b><br /><span className="text-[11.5px]">Blocked arms can be included once their checks pass.</span></div>
          <div className="flex flex-wrap items-end gap-2">
            <div><div className="mb-1 text-[10.5px] font-bold uppercase text-[#5B677E]">Release timing</div><div className="flex rounded-lg border border-[#D7DFED] bg-white p-0.5">{(["now", "schedule"] as const).map(t => <button key={t} onClick={() => setTiming(t)} className={cn("rounded-md px-3 py-1.5 text-[12.5px] font-semibold", timing === t ? "bg-[#1B2B6E] text-white" : "text-[#3D4A6B]")}>{t === "now" ? "Publish now" : "Schedule"}</button>)}</div></div>
            {timing === "schedule" && <label><div className="mb-1 text-[10.5px] font-bold uppercase text-[#5B677E]">Release date and time</div><input type="datetime-local" className={cn(inp, "w-56")} value={when} onChange={e => setWhen(e.target.value)} /></label>}
            <Btn icon={timing === "now" ? Send : Clock} busy={busy === "pub"} disabled={!sel.size || (timing === "schedule" && !when)} onClick={publish}>{timing === "now" ? "Publish report cards" : "Schedule release"}</Btn>
          </div>
        </div>}
      </Card>
      {(result || lastDelivery) && <Card eyebrow="Delivery status" title={result ? `Release finished · ${result.filter(r => r.ok).length} class(es)` : `Last release · ${lastDelivery.grade} ${lastDelivery.arm}`} sub="In-app notices and guardian email delivery.">
        {result && result.some(r => !r.ok) && <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">{result.filter(r => !r.ok).map(r => <div key={r.section_id}>{r.label}: {r.error}</div>)}</div>}
        {(() => { const dl = result ? result.filter(r => r.delivery).reduce((m: any, r: any) => { for (const k of Object.keys(r.delivery)) m[k] = (m[k] || 0) + r.delivery[k]; return m; }, {}) : lastDelivery.delivery || {}; return (
          <div className="grid gap-2 sm:grid-cols-5">{[["In-app", dl.in_app], ["Email sent", dl.email_sent], ["Pending", dl.pending], ["Skipped", dl.skipped], ["Failed", dl.failed]].map(([l, v]) => <Stat key={l as string} label={l as string} value={v ?? 0} tone={l === "Failed" && v ? "bad" : undefined} />)}</div>); })()}
        <div className="mt-2 flex gap-2"><Btn size="sm" kind="outline" icon={Printer} onClick={() => ctx.go("print")}>Print centre</Btn><Btn size="sm" kind="outline" icon={Eye} onClick={() => ctx.go("preview")}>Preview a card</Btn></div>
      </Card>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card eyebrow="Individual holds" title="Keep one learner out of the release" sub="e.g. outstanding fees or a pending correction. Held cards are skipped until you remove the hold."
          actions={ctx.admin && <Btn size="sm" kind="outline" icon={Plus} onClick={() => setHoldOpen(true)}>Add hold</Btn>}>
          {d?.holds?.length ? <ul className="space-y-1.5">{d.holds.map((h: any) => <li key={h.student_id} className="flex items-center justify-between rounded-lg border border-[#E6EAF2] px-3 py-2 text-[12.5px]"><span><b className="text-[#172B55]">{h.name}</b> · {h.grade} {h.arm} · {h.admission_no}<br /><span className="text-[11.5px] text-[#5B677E]">{h.reason} — {h.by}</span></span>
            {ctx.admin && <Btn size="sm" kind="ghost" onClick={async () => { await rw(`/holds/${h.student_id}?term_id=${ctx.termId}`, undefined, "DELETE"); data.reload(); toast("Hold removed."); }}>Release</Btn>}</li>)}</ul> : <p className="text-[12.5px] text-[#5B677E]">0 active holds.</p>}
        </Card>
        <Card eyebrow="Scheduled releases" title={d?.scheduled?.length ? `${d.scheduled.length} scheduled` : "Nothing is scheduled for this term"}>
          {d?.scheduled?.length ? <ul className="space-y-1.5">{d.scheduled.map((s: any) => <li key={s.id} className="flex items-center justify-between rounded-lg border border-[#E6EAF2] px-3 py-2 text-[12.5px]"><span><b>{s.grade} {s.arm}</b> · {fmtDate(s.scheduled_for)} · by {s.by}</span>{ctx.admin && <Btn size="sm" kind="danger" onClick={async () => { await rw(`/release/${s.id}`, undefined, "DELETE"); data.reload(); toast("Scheduled release cancelled."); }}>Cancel</Btn>}</li>)}</ul> : <p className="text-[12.5px] text-[#5B677E]">Use Schedule above to release at a set time — for example after a parents' meeting.</p>}
        </Card>
      </div>
      {holdOpen && <Modal open onClose={() => setHoldOpen(false)} eyebrow="Individual hold" title="Hold a learner's card"
        footer={<><Btn kind="outline" onClick={() => setHoldOpen(false)}>Cancel</Btn><Btn disabled={!hold.student.trim()} onClick={async () => { try { const r = await rw<any>("/holds", { term_id: ctx.termId, ...hold }); toast(`${r.student.name}'s card is held.`); setHoldOpen(false); setHold({ student: "", reason: "" }); data.reload(); } catch (e: any) { toast(e.message, "err"); } }}>Add hold</Btn></>}>
        <div className="space-y-3"><label className="block"><span className="mb-1 block text-[12px] font-semibold">Admission number (or full name)</span><input className={inp} value={hold.student} onChange={e => setHold({ ...hold, student: e.target.value })} placeholder="e.g. SOHS20263013" /></label>
          <label className="block"><span className="mb-1 block text-[12px] font-semibold">Reason</span><input className={inp} value={hold.reason} onChange={e => setHold({ ...hold, reason: e.target.value })} placeholder="e.g. Fees outstanding" /></label></div>
      </Modal>}
    </div>
  );
}

/* ───────────────────────── print centre ───────────────────────── */
export function PrintView({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const grades = [...new Set(ctx.meta.classes.filter((c: any) => c.scheme_id).map((c: any) => c.grade))] as string[];
  const [grade, setGrade] = React.useState<string>(() => ctx.meta.classes.find((c: any) => c.id === ctx.classId)?.grade || grades[0]);
  const arms = ctx.meta.classes.filter((c: any) => c.grade === grade && c.scheme_id);
  const [sel, setSel] = React.useState<Set<number>>(new Set(ctx.classId ? [ctx.classId] : []));
  const [opt, setOpt] = React.useState({ format: "pdf", order: "name", duplex: false, include_held: false, sample: false });
  const [job, setJob] = React.useState<{ state: "queued" | "done"; files?: any[]; skipped?: string[] } | null>(null);
  const files = useRw<any>("/files");
  const prepare = async () => {
    setJob({ state: "queued" }); toast("Print job started. You can stay on this page while the files are prepared.", "info");
    try { const r = await rw<any>("/print", { term_id: ctx.termId, section_ids: [...sel], ...opt }); setJob({ state: "done", files: r.files, skipped: r.skipped }); files.reload(); if (!r.files.length) toast(r.skipped.join(" · ") || "Nothing to print.", "err"); }
    catch (e: any) { setJob(null); toast(e.message, "err"); }
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <Card eyebrow="Prepare report cards" title="Choose the classes and output format" sub="Secure files, ready to download." actions={<Pill s={sel.size ? "Eligible" : "Blocked"}>{sel.size ? "Ready to prepare" : "Select at least one class"}</Pill>}>
          <div className="mb-2 flex items-center gap-2 text-[13px] font-bold text-[#172B55]"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1B2B6E] text-[10.5px] text-white">1</span>Choose report cards</div>
          <div className="grid gap-3 sm:grid-cols-3"><Sel label="Academic session" value={ctx.meta.terms.find((t: any) => t.id === ctx.termId)?.session} onChange={() => {}} options={ctx.meta.sessions.map((s: string) => ({ value: s, label: s }))} /><TermSel ctx={ctx} />
            <Sel label="Class level" value={grade} onChange={g => { setGrade(g); setSel(new Set()); }} options={grades.map(g => ({ value: g, label: g }))} /></div>
          <div className="mt-3 flex items-center justify-between"><span className="text-[11.5px] font-semibold text-[#5B677E]">Class arms · {sel.size} selected · up to 30 per job</span><div className="flex gap-2"><button className="text-[12px] font-semibold text-[#263FA8]" onClick={() => setSel(new Set(arms.map((a: any) => a.id)))}>Select all</button><button className="text-[12px] font-semibold text-[#5B677E]" onClick={() => setSel(new Set())}>Clear selection</button></div></div>
          <div className="mt-1.5 flex flex-wrap gap-2">{arms.map((a: any) => <label key={a.id} className={cn("flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-semibold", sel.has(a.id) ? "border-[#263FA8] bg-[#EEF2FF] text-[#1B2B6E]" : "border-[#E2E6EF] text-[#3D4A6B]")}>
            <input type="checkbox" checked={sel.has(a.id)} onChange={e => setSel(s => { const n = new Set(s); e.target.checked ? n.add(a.id) : n.delete(a.id); return n; })} />{a.arm}<span className="text-[11px] font-normal text-[#5B677E]">{a.students}</span></label>)}</div>
          <div className="mb-2 mt-5 flex items-center gap-2 text-[13px] font-bold text-[#172B55]"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1B2B6E] text-[10.5px] text-white">2</span>Set file options</div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Sel label="File format" value={opt.format} onChange={v => setOpt({ ...opt, format: v, duplex: v === "zip" ? false : opt.duplex })} options={[{ value: "pdf", label: "PDF for each class arm" }, { value: "zip", label: "ZIP of individual cards" }]} />
            <Sel label="Student order" value={opt.order} onChange={v => setOpt({ ...opt, order: v })} options={[{ value: "name", label: "Student name" }, { value: "admission", label: "Admission number" }, { value: "position", label: "Class position" }]} />
            <Toggle on={opt.duplex} disabled={opt.format === "zip"} onChange={v => setOpt({ ...opt, duplex: v })} label="Print-ready duplex" sub={opt.format === "zip" ? "Class PDFs only" : "Blank back pages"} />
            <Toggle on={opt.include_held} onChange={v => setOpt({ ...opt, include_held: v })} label="Include held cards" sub="Internal printing only" />
            <Toggle on={opt.sample} onChange={v => setOpt({ ...opt, sample: v })} label="Sample cards for uncalculated classes" sub="Demo scores, marked SAMPLE" />
          </div>
          <div className="mt-4 flex items-center justify-between rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] px-3.5 py-2.5"><span className="text-[12px] text-[#3D4A6B]"><b>{sel.size} class arm{sel.size === 1 ? "" : "s"} ready</b> · {opt.sample ? "uncalculated classes print as SAMPLE cards with demo scores." : "only calculated classes are included; skipped ones are explained after processing."}</span>
            {ctx.admin ? <Btn icon={Package} disabled={!sel.size || job?.state === "queued"} busy={job?.state === "queued"} onClick={prepare}>Prepare files</Btn> : <span className="text-[12px] text-[#5B677E]">Administrators prepare print files.</span>}</div>
        </Card>
        {job && <Card eyebrow="Step 3 · Files" title={job.state === "queued" ? "Collecting eligible report cards…" : `${job.files?.length ?? 0} file${job.files?.length === 1 ? " is" : "s are"} ready to download`} actions={<Pill s={job.state === "queued" ? "Submitted" : "Current"}>{job.state === "queued" ? "Queued" : "Preparation complete"}</Pill>}>
          {job.state === "queued" ? <div className="flex items-center gap-2 text-[12.5px] text-[#5B677E]"><Loader2 className="h-4 w-4 animate-spin" />Please wait — drawing each card as a PDF.</div> : <>
            {job.files?.map((f: any) => <FileRow key={f.id} f={f} toast={toast} />)}
            {job.skipped?.length ? <div className="mt-2 text-[12px] text-amber-800">{job.skipped.map((s, i) => <div key={i}>Skipped · {s}</div>)}</div> : null}
          </>}
        </Card>}
      </div>
      <Card eyebrow="Recent download history" title="Prepared files" sub="Available to administrators of this school.">
        {files.data?.files?.length ? <div className="space-y-1.5">{files.data.files.map((f: any) => <FileRow key={f.id} f={f} toast={toast} compact />)}</div> : <p className="text-[12.5px] text-[#5B677E]">No files prepared yet.</p>}
      </Card>
    </div>
  );
}
function FileRow({ f, toast, compact }: { f: any; toast: any; compact?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-2 rounded-xl border border-[#E6EAF2] px-3", compact ? "py-2" : "py-2.5")}>
      <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"><FileText className="h-4 w-4" /></span>
        <div className="min-w-0"><div className="truncate text-[12.5px] font-semibold text-[#172B55]">{f.name}</div><div className="text-[11px] text-[#5B677E]">{f.meta?.cards ? `${f.meta.cards} report cards · ` : ""}{kb(f.size)} · {fmtDate(f.at)}</div></div></div>
      <Btn size="sm" kind={compact ? "ghost" : "primary"} icon={Download} onClick={() => rwDownload(`/files/${f.id}`, f.name).catch((e: any) => toast(e.message, "err"))}>{compact ? "" : `Download ${f.meta?.format ?? ""}`}</Btn>
    </div>
  );
}

/* ───────────────────────── preview ───────────────────────── */
export function PreviewView({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const usable = ctx.meta.classes.filter((c: any) => c.scheme_id);
  const grades = [...new Set(usable.map((c: any) => c.grade))] as string[];
  const cur = usable.find((c: any) => c.id === ctx.classId);
  const [grade, setGrade] = React.useState<string>(cur?.grade || grades[0]);
  const arms = usable.filter((c: any) => c.grade === grade);
  React.useEffect(() => { if (!ctx.classId || !arms.some((a: any) => a.id === ctx.classId)) { if (arms[0]) ctx.setClassId(arms[0].id); } }, [grade]); // eslint-disable-line react-hooks/exhaustive-deps
  const studs = useRw<any>(ctx.classId ? `/students?term_id=${ctx.termId}&section_id=${ctx.classId}` : null);
  const list: any[] = studs.data?.students ?? [];
  const fmt = studs.data?.format; const sample = !!studs.data?.sample;
  const [sid, setSid] = React.useState<number | null>(null); const [url, setUrl] = React.useState<string | null>(null); const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { setSid(list[0]?.id ?? null); }, [studs.data]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!sid || !ctx.classId) { setUrl(null); return; }
    let live = true; setErr(null); setUrl(null);
    rwBlobUrl(`/card?term_id=${ctx.termId}&section_id=${ctx.classId}&student_id=${sid}`).then(u => { if (live) setUrl(u); }).catch(e => live && setErr(e.message));
    return () => { live = false; };
  }, [sid, ctx.classId, ctx.termId]);
  const i = list.findIndex(s => s.id === sid);
  return (
    <div className="space-y-3">
      {fmt && <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3.5 py-2.5 text-[12.5px]", sample ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900")}>
        <span className="font-bold">{fmt.flag} {fmt.country_name} · {fmt.name}</span>
        <span>{sample ? "Sample cards with demo scores — this class has no calculated result yet. Real marks appear after Calculate." : "Real results from the latest calculation."}</span>
        {sample && ctx.admin && <button className="font-semibold underline" onClick={() => ctx.go("calculate")}>Calculate this class →</button>}
        <button className="ml-auto font-semibold underline" onClick={() => ctx.go("setup", { anchor: "formats" })}>Change format</button>
      </div>}
      <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
      <Card eyebrow="Report cards" title="Choose grade, section and learner" sub="The preview is the exact PDF families receive.">
        <div className="space-y-3"><TermSel ctx={ctx} />
          <div className="grid grid-cols-2 gap-2"><Sel label="Grade" value={grade} onChange={g => setGrade(g)} options={grades.map(g => ({ value: g, label: g }))} />
            <Sel label="Section" value={ctx.classId ?? ""} onChange={v => ctx.setClassId(Number(v))} options={arms.map((a: any) => ({ value: a.id, label: `${a.arm} · ${a.students}` }))} /></div></div>
        <div className="lx-scroll mt-3 max-h-[52vh] space-y-1 overflow-auto">{list.map(s => <button key={s.id} onClick={() => setSid(s.id)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left", s.id === sid ? "bg-[#EEF2FF]" : "hover:bg-[#F6F8FC]")}>
          <Avatar name={s.name} /><span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-[#172B55]">{s.name}</span><span className="text-[11px] text-[#5B677E]">{s.position ?? "—"} · avg {n1(s.average)} · {s.grade ?? "—"}</span></span></button>)}
          {studs.loading && <p className="text-[12.5px] text-[#5B677E]">Loading learners…</p>}
          {!studs.loading && !list.length && <p className="text-[12.5px] text-[#5B677E]">No active learners in this section.</p>}</div>
      </Card>
      <Card pad={false} className="overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E6EF] px-4 py-2.5">
          <div className="flex items-center gap-1"><Btn size="sm" kind="outline" icon={ChevronLeft} disabled={i <= 0} onClick={() => setSid(list[i - 1].id)}>Previous</Btn><Btn size="sm" kind="outline" disabled={i < 0 || i >= list.length - 1} onClick={() => setSid(list[i + 1].id)}>Next<ChevronRight className="h-3.5 w-3.5" /></Btn></div>
          <span className="truncate text-[12.5px] font-semibold text-[#172B55]">{list[i]?.name}{sample && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">SAMPLE</span>}</span>
          <Btn size="sm" icon={Download} disabled={!sid} onClick={() => rwDownload(`/card?term_id=${ctx.termId}&section_id=${ctx.classId}&student_id=${sid}`, sample ? "SAMPLE-report-card.pdf" : "report-card.pdf").catch(e => toast(e.message, "err"))}>Download PDF</Btn>
        </div>
        <div className="h-[78vh] bg-[#E9EDF5]">{err ? <div className="p-8 text-center text-[13px] text-[#5B677E]">{err}</div> : url ? <iframe title="Report card preview" src={url} className="h-full w-full" /> : !sid ? <div className="flex h-full items-center justify-center text-[13px] text-[#5B677E]">Choose a learner to see the card.</div> : <div className="flex h-full items-center justify-center text-[13px] text-[#5B677E]"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Drawing the card…</div>}</div>
      </Card>
      </div>
    </div>
  );
}

/* ───────────────────────── analytics ───────────────────────── */
export function AnalyticsView({ ctx }: { ctx: Ctx }) {
  const data = useRw<any>(`/analytics?term_id=${ctx.termId}`); const d = data.data;
  if (!d) return <div className="h-80 animate-pulse rounded-2xl bg-slate-100" />;
  if (!d.classes.length) return <Card><div className="py-8 text-center text-[13px] text-[#5B677E]">No class has been calculated this term yet. <button className="font-semibold text-[#263FA8]" onClick={() => ctx.go("calculate")}>Calculate results →</button></div></Card>;
  const avg = d.classes.reduce((a: number, c: any) => a + (c.average || 0), 0) / d.classes.length;
  const maxDist = Math.max(...d.distribution.map((x: any) => x.n), 1);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4"><Stat label="Classes calculated" value={d.classes.length} /><Stat label="Mean class average" value={avg.toFixed(1)} /><Stat label="Learners at risk" value={d.at_risk} tone={d.at_risk ? "warn" : "ok"} hint={`Average below ${d.at_risk_below}%`} /><Stat label="Top average" value={n1(d.top[0]?.average)} hint={d.top[0]?.name} /></div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card eyebrow="Classes" title="Class averages and pass rates">{d.classes.sort((a: any, b: any) => b.average - a.average).map((c: any) => (
          <div key={c.section_id} className="mb-1.5 grid grid-cols-[110px_1fr_90px] items-center gap-2 text-[12px]"><span className="font-semibold text-[#172B55]">{c.label}</span><Progress pct={c.average} tone={c.average >= 60 ? "green" : "amber"} className="h-2.5" /><span className="text-right tabular-nums text-[#3D4A6B]">{n1(c.average)} · {c.pass_rate}%</span></div>))}</Card>
        <Card eyebrow="Subjects" title="Subject averages across calculated classes">{d.subjects.map((s: any) => (
          <div key={s.name} className="mb-1.5 grid grid-cols-[150px_1fr_60px] items-center gap-2 text-[12px]"><span className="truncate font-semibold text-[#172B55]">{s.name}</span><Progress pct={s.average} className="h-2.5" /><span className="text-right tabular-nums">{n1(s.average)}</span></div>))}</Card>
        <Card eyebrow="Grades" title="Overall grade distribution"><div className="flex h-40 items-end gap-2">{d.distribution.map((g: any) => (
          <div key={g.g} className="flex flex-1 flex-col items-center gap-1"><span className="text-[11px] font-semibold text-[#3D4A6B]">{g.n}</span><div className="w-full rounded-t-md bg-gradient-to-t from-[#1B2B6E] to-[#2F57E4]" style={{ height: `${(g.n / maxDist) * 120}px` }} /><span className="text-[11.5px] font-bold text-[#172B55]">{g.g}</span></div>))}</div></Card>
        <Card eyebrow="Top performers" title="Highest averages this term"><ol className="space-y-1.5">{d.top.map((s: any, i: number) => (
          <li key={i} className="flex items-center gap-2.5 text-[12.5px]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#EEF2FF] text-[11px] font-bold text-[#263FA8]">{i + 1}</span><Avatar name={s.name} /><span className="flex-1"><b className="text-[#172B55]">{s.name}</b> <span className="text-[#5B677E]">· {s.class}</span></span><b className="tabular-nums">{n1(s.average)}</b><span className="w-8 text-center font-bold text-[#263FA8]">{s.grade}</span></li>))}</ol></Card>
      </div>
    </div>
  );
}

/* ───────────────────────── corrections ───────────────────────── */
export function CorrectionsView({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const data = useRw<any>(`/corrections?term_id=${ctx.termId}`);
  const sheets = useRw<any>(ctx.classId ? `/sheets?term_id=${ctx.termId}&section_id=${ctx.classId}` : null);
  const [open, setOpen] = React.useState<any>(null); const [reason, setReason] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const approved = (sheets.data?.sheets ?? []).filter((s: any) => s.status === "Approved");
  return (
    <div className="space-y-4">
      <Card eyebrow="Correct published results" title="Reopen an approved sheet" sub="The sheet goes back to its teacher with your reason. After it is approved again, recalculate and republish — the card's verification code stays the same.">
        <div className="grid gap-3 sm:grid-cols-3"><TermSel ctx={ctx} /><ClassSel ctx={ctx} /><div className="flex items-end text-[12px] text-[#5B677E]">{(data.data?.published ?? []).length} class(es) already published this term.</div></div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{approved.map((s: any) => <div key={s.id} className="flex items-center justify-between rounded-xl border border-[#E6EAF2] px-3 py-2 text-[12.5px]"><span className="font-semibold text-[#172B55]">{s.kind === "general" ? "General sheet" : s.subject}</span>
          {ctx.admin && <Btn size="sm" kind="danger" icon={RotateCcw} onClick={() => { setOpen(s); setReason(""); }}>Reopen</Btn>}</div>)}
          {!approved.length && <p className="text-[12.5px] text-[#5B677E]">No approved sheets in this class.</p>}</div>
      </Card>
      <Card eyebrow="Correction log" title="Corrections this term">
        {data.data?.rows?.length ? <table className="w-full text-[12.5px]"><thead><tr className="text-left text-[10.5px] uppercase text-[#5B677E]"><th className="py-1">When</th><th>Class</th><th>Sheet</th><th>Reason</th><th>By</th></tr></thead>
          <tbody>{data.data.rows.map((r: any) => <tr key={r.id} className="border-t border-[#EEF1F6]"><td className="py-1.5">{fmtDate(r.requested_at)}</td><td>{r.grade} {r.arm}</td><td>{r.subject}</td><td className="text-[#3D4A6B]">{r.reason}</td><td>{r.requested_by}</td></tr>)}</tbody></table>
          : <p className="text-[12.5px] text-[#5B677E]">No corrections recorded.</p>}
      </Card>
      {open && <Modal open onClose={() => setOpen(null)} eyebrow="Reopen for correction" title={open.subject}
        footer={<><Btn kind="outline" onClick={() => setOpen(null)}>Cancel</Btn><Btn kind="danger" busy={busy} disabled={!reason.trim()} onClick={async () => { setBusy(true); try { await rw(`/sheet/${open.id}/reopen`, { reason }); toast("Sheet reopened and returned to the teacher."); setOpen(null); data.reload(); sheets.reload(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); } }}>Reopen sheet</Btn></>}>
        <label className="block"><span className="mb-1 block text-[12px] font-semibold">Reason</span><textarea className={cn(inp, "h-24 py-2")} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Exam marks for two learners were entered against the wrong names." /></label>
      </Modal>}
    </div>
  );
}
void ArrowRight; void AlertTriangle; void X;
