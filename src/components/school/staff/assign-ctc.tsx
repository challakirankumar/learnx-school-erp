"use client";
/* Assign CTC — pick a staff member, start from a CTC band (or enter a custom amount), set the salary split and
 * start date, and see the monthly breakup and take-home before saving. A staff member who already has a CTC gets a
 * salary revision instead (approved at once by the Principal / School Admin, otherwise sent for approval). */
import * as React from "react";
import { X, Search, Check, Loader2, Banknote, AlertTriangle } from "lucide-react";
import { api, INR } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const inp = "h-9 w-full rounded-lg border border-lx-border bg-white px-2.5 text-[13px] text-lx-navy focus:border-lx-primary focus:outline-none";
const today = () => new Date().toISOString().slice(0, 10);

export function AssignCtcModal({ onClose, onDone, presetEmployee }: { onClose: () => void; onDone: () => void; presetEmployee?: number }) {
  const [d, setD] = React.useState<any>(null); const [err, setErr] = React.useState("");
  const [q, setQ] = React.useState(""); const [only, setOnly] = React.useState(true);
  const [emp, setEmp] = React.useState<number | null>(presetEmployee ?? null);
  const [tpl, setTpl] = React.useState<number | null>(null);
  const [annual, setAnnual] = React.useState<string>("");
  const [split, setSplit] = React.useState({ BASIC: 45, HRA: 20, DA: 10 });
  const [pf, setPf] = React.useState(true);
  const [from, setFrom] = React.useState(today().slice(0, 8) + "01");
  const [note, setNote] = React.useState(""); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { api<any>("/api/staff/salary/assignable").then(r => { setD(r); if (presetEmployee) setOnly(false); }).catch(e => setErr(e.message)); }, [presetEmployee]);
  React.useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const staff: any[] = d?.staff || []; const me = staff.find(s => s.id === emp);
  const list = staff.filter(s => (!only || !s.current_ctc) && (!q.trim() || `${s.name} ${s.employee_id || ""} ${s.role} ${s.department || ""}`.toLowerCase().includes(q.trim().toLowerCase())));
  const pickTpl = (t: any) => { setTpl(t.id); setAnnual(String(t.annual_ctc)); const s = t.structure || {}; setSplit({ BASIC: Math.round((s.BASIC ?? 0.45) * 100), HRA: Math.round((s.HRA ?? 0.2) * 100), DA: Math.round((s.DA ?? 0.1) * 100) }); };
  const A = Number(annual) || 0; const M = A / 12;
  const basic = M * split.BASIC / 100, hra = M * split.HRA / 100, da = M * split.DA / 100, spl = Math.max(0, M - basic - hra - da);
  const pfAmt = pf ? Math.min(1800, Math.round(basic * 0.12)) : 0, pt = M ? 200 : 0, net = Math.max(0, M - pfAmt - pt);
  const over = split.BASIC + split.HRA + split.DA > 100;
  const revision = !!me?.current_ctc;
  const valid = emp && A >= 12000 && !over && split.BASIC >= 30 && split.BASIC <= 70 && /^\d{4}-\d{2}-\d{2}$/.test(from) && (!revision || note.trim().length >= 4);

  const save = async () => {
    setBusy(true);
    try {
      const r = await api<any>("/api/staff/salary/assign", { method: "POST", body: JSON.stringify({ employee_id: emp, template_id: tpl, annual_ctc: A, effective_from: from, split: { BASIC: split.BASIC / 100, HRA: split.HRA / 100, DA: split.DA / 100 }, pf, note }) });
      toast({ title: revision ? (r.status === "Pending" ? "Revision sent for approval" : "CTC revised") : "CTC assigned", description: r.message }); onDone(); onClose();
    } catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Assign CTC">
      <div className="absolute inset-0 bg-lx-navy/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-lx-border px-5 py-3.5">
          <div><div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-lx-primary">Salary Management</div>
            <h2 className="text-[16px] font-bold text-lx-navy">Assign CTC</h2>
            <p className="text-[12.5px] text-slate-500">Choose the staff member, a salary band and the start date. The breakup and take-home update as you type.</p></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>
        {err ? <div className="p-8 text-center text-[13px] text-red-600">{err}</div> : !d ? <div className="flex items-center justify-center gap-2 p-16 text-[13px] text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading staff…</div> : (
          <div className="lx-scroll grid flex-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[300px_1fr]">
            <div className="flex min-h-0 flex-col">
              <div className="mb-1.5 text-[12px] font-bold text-lx-navy">1 · Staff member</div>
              <label className="relative mb-2"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" /><input className={cn(inp, "pl-8")} value={q} onChange={e => setQ(e.target.value)} placeholder="Name, code, role or department" /></label>
              <label className="mb-2 flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} className="accent-[#3048B8]" />Only staff without a CTC ({staff.filter(s => !s.current_ctc).length})</label>
              <div className="lx-scroll max-h-[50vh] space-y-1 overflow-y-auto rounded-xl border border-lx-border p-1.5">
                {list.length ? list.slice(0, 200).map(s => (
                  <button key={s.id} onClick={() => setEmp(s.id)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left", emp === s.id ? "bg-[#EEF2FF]" : "hover:bg-slate-50")}>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">{s.name.charAt(0)}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-lx-navy">{s.name}</span>
                      <span className="block truncate text-[11px] text-slate-500">{s.role}{s.department ? ` · ${s.department}` : ""}{s.employee_id ? ` · ${s.employee_id}` : ""}</span></span>
                    {s.current_ctc ? <span className="text-[10.5px] font-semibold text-slate-500">{INR(s.current_ctc)}</span> : <span className="rounded-full bg-amber-50 px-1.5 text-[10px] font-bold text-amber-700">NO CTC</span>}
                    {emp === s.id && <Check className="h-4 w-4 text-lx-primary" />}
                  </button>)) : <div className="p-4 text-center text-[12px] text-slate-500">{only ? "Everyone has a CTC. Untick the filter to revise someone." : "No staff match."}</div>}
              </div>
            </div>
            <div className="space-y-4">
              {revision && <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span><b>{me.name}</b> already earns {INR(me.current_ctc)} a year{me.template ? ` (${me.template})` : ""} from {me.effective_from}. Saving records a salary revision{d.can_approve ? " and applies it" : " and sends it for approval"}.</span></div>}
              <div>
                <div className="mb-1.5 text-[12px] font-bold text-lx-navy">2 · Salary band <span className="font-normal text-slate-500">(or type a custom amount)</span></div>
                <div className="grid gap-2 sm:grid-cols-3">{d.templates.map((t: any) => (
                  <button key={t.id} onClick={() => pickTpl(t)} className={cn("rounded-xl border px-3 py-2 text-left", tpl === t.id ? "border-lx-primary bg-[#EEF2FF] ring-2 ring-[#E0E7FF]" : "border-lx-border hover:border-slate-300")}>
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{t.grade_band}</div><div className="text-[14px] font-bold text-lx-navy">{INR(t.annual_ctc)}</div><div className="text-[11px] text-slate-500">{INR(Math.round(t.annual_ctc / 12))} / month</div></button>))}</div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block"><span className="mb-1 block text-[12px] font-semibold text-lx-navy">Annual CTC</span><input className={inp} inputMode="numeric" value={annual} onChange={e => { setAnnual(e.target.value.replace(/[^\d.]/g, "")); setTpl(null); }} placeholder="e.g. 480000" /></label>
                <label className="block"><span className="mb-1 block text-[12px] font-semibold text-lx-navy">Salary starts on</span><input type="date" className={inp} value={from} onChange={e => setFrom(e.target.value)} /></label>
                <label className="block"><span className="mb-1 block text-[12px] font-semibold text-lx-navy">{revision ? "Reason (required)" : "Note"}</span><input className={inp} value={note} onChange={e => setNote(e.target.value)} placeholder={revision ? "e.g. Annual increment 2026" : "e.g. Joining salary"} /></label>
              </div>
              <div>
                <div className="mb-1.5 text-[12px] font-bold text-lx-navy">3 · Salary split <span className="font-normal text-slate-500">(% of monthly CTC — special allowance takes the rest)</span></div>
                <div className="grid gap-3 sm:grid-cols-4">
                  {(["BASIC", "HRA", "DA"] as const).map(k => <label key={k} className="block"><span className="mb-1 block text-[11.5px] font-semibold text-slate-600">{k === "BASIC" ? "Basic" : k} %</span>
                    <input type="number" min={0} max={k === "BASIC" ? 70 : 50} className={inp} value={split[k]} onChange={e => setSplit({ ...split, [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} /></label>)}
                  <label className="mt-6 flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={pf} onChange={e => setPf(e.target.checked)} className="accent-[#3048B8]" />Provident fund</label>
                </div>
                {over && <div className="mt-1 text-[12px] text-red-600">Basic + HRA + DA is more than 100%.</div>}
                {(split.BASIC < 30 || split.BASIC > 70) && <div className="mt-1 text-[12px] text-red-600">Basic should be between 30% and 70%.</div>}
              </div>
              <div className="rounded-xl border border-lx-border">
                <div className="flex items-center gap-2 border-b border-lx-border bg-slate-50 px-3 py-2 text-[12px] font-bold text-lx-navy"><Banknote className="h-4 w-4" />Monthly breakup{me ? ` · ${me.name}` : ""}</div>
                <div className="grid gap-x-6 px-3 py-2 text-[12.5px] sm:grid-cols-2">
                  {[["Basic", basic], ["HRA", hra], ["DA", da], ["Special allowance", spl]].map(([k, v]) => <div key={k as string} className="flex justify-between border-b border-dashed border-lx-border py-1"><span className="text-slate-600">{k}</span><b className="tabular-nums">{INR(Math.round(v as number))}</b></div>)}
                  <div className="flex justify-between py-1"><span className="font-semibold">Gross monthly</span><b className="tabular-nums">{INR(Math.round(M))}</b></div>
                  <div className="flex justify-between py-1 text-slate-600"><span>PF (employee) + professional tax</span><span className="tabular-nums">− {INR(pfAmt + pt)}</span></div>
                </div>
                <div className="flex items-center justify-between rounded-b-xl bg-emerald-50 px-3 py-2 text-[13px]"><span className="font-semibold text-emerald-900">Estimated take-home</span><b className="text-[16px] tabular-nums text-emerald-800">{INR(Math.round(net))}</b></div>
              </div>
            </div>
          </div>)}
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-lx-border px-5 py-3">
          <button onClick={onClose} className="rounded-lg border border-lx-border px-3 py-2 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
          <button onClick={save} disabled={!valid || busy} className="flex items-center gap-1.5 rounded-lg bg-lx-primary px-4 py-2 text-[12.5px] font-bold text-white hover:bg-[#2940a5] disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{revision ? (d?.can_approve ? "Save revision" : "Send revision for approval") : "Assign CTC"}</button>
        </footer>
      </div>
    </div>
  );
}
