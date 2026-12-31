"use client";
/* Year-end promotion wizard — promote whole grades at once, with per-student exceptions.
 * 1 Choose grades → 2 Review class mapping and exceptions → 3 Confirm → done (with Undo). */
import * as React from "react";
import { ArrowRight, GraduationCap, Undo2, CheckCircle2, AlertTriangle, Users, Search, History } from "lucide-react";
import { Modal, Button, Banner, Field, inputCls, LoadingSkeleton } from "@/components/school/shared";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";

type Act = "promote" | "repeat" | "skip" | "graduate";
const ACT_LABEL: Record<Act, string> = { promote: "Promote", repeat: "Repeat the year", skip: "Leave out of this run", graduate: "Graduate" };

export function PromotionWizard({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [step, setStep] = React.useState(1);
  const [grades, setGrades] = React.useState<any[]>([]);
  const [runs, setRuns] = React.useState<any[]>([]);
  const [picked, setPicked] = React.useState<Set<number>>(new Set());
  const [plan, setPlan] = React.useState<any | null>(null);
  const [actions, setActions] = React.useState<Record<number, Act>>({});
  const [secMap, setSecMap] = React.useState<Record<number, number>>({});
  const [onlyEx, setOnlyEx] = React.useState(false); const [q, setQ] = React.useState("");
  const [note, setNote] = React.useState(""); const [renumber, setRenumber] = React.useState(true); const [confirm, setConfirm] = React.useState("");
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState(""); const [result, setResult] = React.useState<any | null>(null);
  const load = React.useCallback(() => {
    api<any>("/api/students/promotion/preview?grades_only=1").then((r) => setGrades(r.all_grades || [])).catch((e) => setErr(e.message));
    api<any>("/api/students/promotion/runs").then((r) => setRuns(r.runs || [])).catch(() => {});
  }, []);
  React.useEffect(() => { if (open) { setStep(1); setPlan(null); setResult(null); setErr(""); setConfirm(""); setActions({}); setSecMap({}); load(); } }, [open, load]);
  const review = async () => {
    setBusy(true); setErr("");
    try { const r = await api<any>(`/api/students/promotion/preview?grade_ids=${[...picked].join(",")}`); setPlan(r); setStep(2); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const actOf = (g: any, s: any): Act => actions[s.id] || s.default_action;
  const tally = React.useMemo(() => {
    const t = { promote: 0, repeat: 0, skip: 0, graduate: 0 } as Record<Act, number>;
    for (const g of plan?.grades || []) for (const s of g.students) t[actOf(g, s)]++;
    return t;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, actions]);
  const run = async () => {
    setBusy(true); setErr("");
    try {
      const changed = Object.fromEntries(Object.entries(actions));
      const r = await api<any>("/api/students/promotion/run", { method: "POST", body: JSON.stringify({ grade_ids: plan.grades.map((g: any) => g.id), actions: changed, section_map: secMap, renumber, note, confirm }) });
      setResult(r); setStep(4); onDone(); load();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const undo = async (id: number) => {
    if (!window.confirm("Undo this promotion run? Learners go back to their previous class, roll number and status.")) return;
    setBusy(true); setErr("");
    try { const r = await api<any>(`/api/students/promotion/runs/${id}/undo`, { method: "POST", body: "{}" }); setResult({ undone: true, ...r }); setStep(4); onDone(); load(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const allOn = grades.length > 0 && picked.size === grades.length;
  const footer = step === 1 ? <><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={ArrowRight} disabled={!picked.size || busy} onClick={review}>{busy ? "Loading…" : `Review ${picked.size || ""} grade${picked.size === 1 ? "" : "s"}`}</Button></>
    : step === 2 ? <><Button variant="outline" onClick={() => setStep(1)}>Back</Button><Button icon={ArrowRight} onClick={() => setStep(3)}>Continue</Button></>
    : step === 3 ? <><Button variant="outline" onClick={() => setStep(2)}>Back</Button><Button icon={GraduationCap} disabled={busy || confirm.trim().toUpperCase() !== "PROMOTE"} onClick={run}>{busy ? "Promoting…" : "Run promotion"}</Button></>
    : <Button onClick={onClose}>Done</Button>;
  return (
    <Modal open={open} onClose={onClose} wide eyebrow={`Year-end promotion · step ${Math.min(step, 3)} of 3`} title={step === 1 ? "Choose the grades to promote" : step === 2 ? "Check the new classes and the exceptions" : step === 3 ? "Confirm the promotion" : result?.undone ? "Promotion undone" : "Promotion complete"} footer={footer}>
      {err && <div className="mb-3"><Banner tone="danger">{err}</Banner></div>}
      {step === 1 && (
        <div className="space-y-4">
          <p className="text-[12.5px] text-slate-600">Every learner in the chosen grades moves up one grade. Sections keep their letter (8 B → 9 B). The final grade graduates. You can change any learner before running it, and undo the whole run afterwards.</p>
          {!grades.length ? <LoadingSkeleton rows={3} /> : <>
            <label className="flex items-center gap-2 text-[13px] font-semibold text-lx-navy"><input type="checkbox" checked={allOn} onChange={(e) => setPicked(e.target.checked ? new Set(grades.map((g) => g.id)) : new Set())} />Whole school ({grades.length} grades)</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {grades.map((g) => <label key={g.id} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] font-semibold", picked.has(g.id) ? "border-lx-primary bg-lx-soft text-lx-primary" : "border-lx-border text-lx-navy")}>
                <input type="checkbox" checked={picked.has(g.id)} onChange={(e) => setPicked((p) => { const x = new Set(p); if (e.target.checked) x.add(g.id); else x.delete(g.id); return x; })} />{g.name}</label>)}
            </div>
          </>}
          {runs.length > 0 && <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-slate-500"><History className="h-3.5 w-3.5" />Recent promotion runs</div>
            <ul className="divide-y divide-lx-border rounded-lg border border-lx-border text-[12.5px]">
              {runs.slice(0, 5).map((r, i) => <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="font-semibold text-lx-navy">#{r.id}</span><span className="text-slate-500">{r.at} · {r.by_name}</span>
                <span className="text-slate-600">{r.promoted} promoted · {r.graduated} graduated · {r.repeated} repeating</span>
                <span className="ml-auto">{r.undone_at ? <span className="text-[11.5px] text-slate-500">Undone {r.undone_at}</span> : i === runs.findIndex((x) => !x.undone_at) ? <Button size="sm" variant="dangerOutline" icon={Undo2} disabled={busy} onClick={() => undo(r.id)}>Undo</Button> : null}</span>
              </li>)}
            </ul>
          </div>}
        </div>
      )}
      {step === 2 && plan && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="rounded-full bg-lx-soft px-2.5 py-1 font-semibold text-lx-primary">{plan.session} → {plan.next_session || "next session"}</span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">{tally.promote} promote</span>
            {tally.graduate > 0 && <span className="rounded-full bg-violet-50 px-2.5 py-1 font-semibold text-violet-700">{tally.graduate} graduate</span>}
            {tally.repeat > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">{tally.repeat} repeat</span>}
            {tally.skip > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">{tally.skip} left out</span>}
            <label className="ml-auto flex items-center gap-1.5"><input type="checkbox" checked={onlyEx} onChange={(e) => setOnlyEx(e.target.checked)} />Show only exceptions</label>
            <div className="relative w-44"><Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input className={cn(inputCls, "h-8 pl-7 text-[12px]")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a learner" /></div>
          </div>
          {plan.totals.repeat_suggested > 0 && <Banner tone="info">{plan.totals.repeat_suggested} learner(s) start as “Repeat the year” because the results workspace recorded that decision. Change any of them below.</Banner>}
          {plan.grades.map((g: any) => {
            const list = g.students.filter((s: any) => (!onlyEx || actOf(g, s) !== s.default_action || s.recommendation) && (!q || `${s.name} ${s.admission_no}`.toLowerCase().includes(q.toLowerCase())));
            return (
              <details key={g.id} className="rounded-xl border border-lx-border" open={plan.grades.length <= 2}>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2.5 text-[13px]">
                  <b className="text-lx-navy">{g.name}</b><ArrowRight className="h-3.5 w-3.5 text-slate-400" /><b className={g.final ? "text-violet-700" : "text-lx-primary"}>{g.final ? "Graduates" : g.next.name}</b>
                  <span className="text-slate-500">· {g.count} learners</span>
                  {g.next_occupied > 0 && <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 text-[11.5px] font-semibold text-amber-800"><AlertTriangle className="h-3 w-3" />{g.next.name} still has {g.next_occupied} learners — include it too</span>}
                </summary>
                <div className="border-t border-lx-border px-3 py-2">
                  {!g.final && <div className="mb-2 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">{g.mapping.map((m: any) => (
                    <div key={m.from} className="flex items-center gap-2 text-[12px]"><span className="w-24 font-semibold text-lx-navy">{m.from_label}</span><ArrowRight className="h-3 w-3 text-slate-400" />
                      <select className={cn(inputCls, "h-7 flex-1 text-[12px]")} value={secMap[m.from] || m.to || ""} onChange={(e) => setSecMap((x) => ({ ...x, [m.from]: Number(e.target.value) }))} aria-label={`New class for ${m.from_label}`}>
                        {g.next.sections.map((n: any) => <option key={n.id} value={n.id}>{n.label}</option>)}</select>
                      <span className="w-20 shrink-0 text-right text-[11.5px] text-slate-500">{m.students} learners</span></div>))}</div>}
                  <div className="lx-scroll max-h-56 overflow-auto">
                    <table className="w-full text-[12px]"><tbody>{list.slice(0, 300).map((s: any) => (
                      <tr key={s.id} className="border-b border-lx-border last:border-0">
                        <td className="py-1 pr-2 text-slate-500">{s.section}</td><td className="py-1 pr-2 font-semibold text-lx-navy">{s.name}</td><td className="py-1 pr-2 text-slate-500">{s.admission_no}</td>
                        <td className="py-1 pr-2">{s.recommendation && <span className="rounded bg-amber-50 px-1.5 text-[10.5px] font-semibold text-amber-800" title={s.rec_note || ""}>Results: {s.recommendation}</span>}</td>
                        <td className="py-1 text-right"><select className={cn(inputCls, "h-7 w-44 text-[12px]", actOf(g, s) !== "promote" && actOf(g, s) !== "graduate" && "border-amber-400 bg-amber-50")} value={actOf(g, s)} onChange={(e) => setActions((a) => ({ ...a, [s.id]: e.target.value as Act }))} aria-label={`Action for ${s.name}`}>
                          {(g.final ? ["graduate", "repeat", "skip"] : ["promote", "repeat", "skip"]).map((k) => <option key={k} value={k}>{ACT_LABEL[k as Act]}</option>)}</select></td>
                      </tr>))}</tbody></table>
                    {!list.length && <div className="py-3 text-center text-[12px] text-slate-500">No learners match.</div>}
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      )}
      {step === 3 && plan && (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-4">
            {([["promote", "Move up", "text-emerald-700 bg-emerald-50"], ["graduate", "Graduate", "text-violet-700 bg-violet-50"], ["repeat", "Repeat", "text-amber-800 bg-amber-50"], ["skip", "Left out", "text-slate-600 bg-slate-100"]] as const).map(([k, l, t]) =>
              <div key={k} className={cn("rounded-xl px-3 py-2.5", t)}><div className="text-[11px] font-bold uppercase tracking-wider">{l}</div><div className="text-[22px] font-bold">{tally[k]}</div></div>)}
          </div>
          <ul className="space-y-1 text-[12.5px] text-slate-600">
            <li>• Learners move to their new class; their marks, attendance and history stay with them.</li>
            <li>• Graduating learners are marked <b>Graduated</b> and their portal access ends.</li>
            <li>• Each class teacher is told that their class list changed. Every learner&apos;s profile gets a lifecycle entry.</li>
            <li>• The current session does not change here — switch the session in Settings when the new year starts.</li>
          </ul>
          <label className="flex items-center gap-2 text-[12.5px] text-lx-navy"><input type="checkbox" checked={renumber} onChange={(e) => setRenumber(e.target.checked)} />Renumber roll numbers alphabetically in every class that receives learners</label>
          <Field label="Note (optional)"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder="e.g. Promotion to session 2027-28 as approved by the Principal" /></Field>
          <Field label="Type PROMOTE to confirm" required><input className={cn(inputCls, "font-semibold tracking-wider")} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="PROMOTE" aria-label="Type PROMOTE to confirm" /></Field>
        </div>
      )}
      {step === 4 && result && (
        <div className="space-y-3 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          {result.undone ? <p className="text-[13.5px] text-lx-navy">{result.restored} learners were returned to their previous class.{result.changed ? ` ${result.changed} had changed since and were left as they are.` : ""}</p>
            : <p className="text-[13.5px] text-lx-navy"><b>{result.promoted}</b> promoted · <b>{result.graduated}</b> graduated · <b>{result.repeated}</b> repeating · <b>{result.skipped}</b> left out</p>}
          {!result.undone && <Button variant="dangerOutline" icon={Undo2} disabled={busy} onClick={() => undo(result.run_id)}>Undo this run</Button>}
          <p className="text-[11.5px] text-slate-500"><Users className="mr-1 inline h-3.5 w-3.5" />Run #{result.run_id || ""} is kept in the promotion history.</p>
        </div>
      )}
    </Modal>
  );
}
