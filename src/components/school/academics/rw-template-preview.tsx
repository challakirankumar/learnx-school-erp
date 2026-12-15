"use client";
/* Report-card template preview + "apply country format" confirmation.
 * The preview is drawn in HTML from the template itself (parts, grading key, traits, rating scale and the
 * country's card style) with demo scores, so a user can see how a format looks before choosing it. */
import * as React from "react";
import { Eye, X, Check, Globe2, Loader2, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { rw, useRw, Btn, useToast } from "./rw-ui";

const SUBJECTS: Record<string, string[]> = {
  IN: ["English", "Hindi", "Mathematics", "Science", "Social Science", "Computer Science"],
  NG: ["English Language", "Mathematics", "Basic Science", "Social Studies", "Civic Education", "Yoruba"],
  GH: ["English Language", "Mathematics", "Integrated Science", "Social Studies", "RME", "Ghanaian Language"],
  KE: ["English", "Kiswahili", "Mathematics", "Integrated Science", "Social Studies", "Creative Arts"],
  GB: ["English", "Mathematics", "Science", "History", "Geography", "Computing"],
  US: ["English Language Arts", "Mathematics", "Science", "Social Studies", "Art", "Physical Education"],
};
const EARLY = ["Language & literacy", "Numeracy", "Environmental awareness", "Creative arts", "Physical development"];
const NAMES: Record<string, [string, string]> = {
  IN: ["Aarav Sharma", "Grade 7 B"], NG: ["Chiamaka Okafor", "JSS 2 Gold"], GH: ["Kwame Mensah", "Basic 6 A"],
  KE: ["Wanjiru Kamau", "Grade 6 East"], GB: ["Oliver Bennett", "Year 7 Oak"], US: ["Emma Johnson", "Grade 4 Room 12"],
};
const h = (s: string) => { let x = 7; for (const ch of s) x = (x * 31 + ch.charCodeAt(0)) % 9973; return x; };
const gradeOf = (scale: any[], pct: number) => scale.find(b => pct >= b.min) || scale[scale.length - 1];

export function useCountryStyle(meta: any, code: string) {
  const c = meta.countries.find((x: any) => x.code === code) || meta.countries[0];
  return { c, st: c.style || { accent: "#1B2B6E", title: "Report Card", traits: "Co-scholastic areas", ct: "Class teacher's remarks", pr: "Principal's remarks" } };
}

/** HTML sample card for one template. */
export function SampleCard({ meta, t }: { meta: any; t: any }) {
  const { c, st } = useCountryStyle(meta, t.country);
  const early = /early|pre|kg|eyfs|pp|-k$/i.test(t.key);
  const subjects = early ? EARLY : SUBJECTS[c.code] || SUBJECTS.IN;
  const total = t.components.reduce((a: number, x: any) => a + x.max, 0) || 100;
  const cum = t.report_mode === "cumulative";
  const rows = subjects.map(s => {
    const base = 52 + (h(s + t.key) % 42);
    const parts = t.components.map((p: any, i: number) => Math.max(0, Math.min(p.max, Math.round(p.max * (base + ((h(s + i) % 13) - 6)) / 100))));
    const sum = parts.reduce((a: number, b: number) => a + b, 0); const pct = (sum / total) * 100;
    const prev = cum ? [Math.round(48 + (h(s + "p1") % 45)), Math.round(48 + (h(s + "p2") % 45))] : [];
    const overall = cum ? (prev[0] + prev[1] + pct) / 3 : pct;
    return { s, parts, sum, pct, prev, overall, g: gradeOf(t.scale, overall) };
  });
  const avg = rows.reduce((a, r) => a + r.overall, 0) / rows.length; const og = gradeOf(t.scale, avg);
  const [name, cls] = NAMES[c.code] || NAMES.IN;
  const rating: string[] = t.rating || []; const grid = rating.length >= 3 && rating.length <= 5 && c.code !== "IN";
  const term = c.terms[c.terms.length - 1];
  return (
    <div className="mx-auto w-full max-w-[720px] overflow-hidden rounded-lg border border-[#D7DFED] bg-white text-[#172B55] shadow-sm">
      <div className="h-1.5" style={{ background: st.accent }} />
      <div className="flex items-start gap-3 px-5 pt-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border text-[13px] font-bold" style={{ borderColor: st.accent, color: st.accent }}>SO</div>
        <div className="min-w-0 flex-1 text-center">
          <div className="text-[16px] font-bold tracking-tight" style={{ color: st.accent }}>SILVER OAK HIGH SCHOOL</div>
          <div className="text-[10.5px] text-[#5B677E]">{c.flag} {c.name} · {t.name}</div>
          <div className="mt-0.5 text-[13px] font-bold">{st.title} · {term} — 2026-27</div>
        </div>
        <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-md border border-dashed border-[#B9C8EA] text-[9px] text-[#8090AE]">Photo</div>
      </div>
      <div className="mx-5 mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border border-[#E2E6EF] px-3 py-2 text-[11px] sm:grid-cols-4">
        {[["Name", name], ["Class", cls], ["Admission no.", "SO-2026-0142"], ["Session", "2026-27"], ["Days opened", "98"], ["Days present", "93"], ["Position", "4th of 38"], ["Overall", `${avg.toFixed(1)}% · ${og.g}`]].map(([k, v]) => (
          <div key={k}><span className="text-[#8090AE]">{k}: </span><b>{v}</b></div>))}
      </div>
      <div className="mx-5 mt-3 overflow-x-auto">
        <div className="rounded-t-md px-2 py-1 text-[11px] font-bold text-white" style={{ background: st.accent }}>{early ? "Learning areas" : "Academic performance"}</div>
        <table className="w-full border-collapse text-[11px]">
          <thead><tr className="bg-[#F3F5FA] text-[#3D4A6B]">
            <th className="border border-[#E2E6EF] px-1.5 py-1 text-left">{early ? "Area" : "Subject"}</th>
            {cum && <><th className="border border-[#E2E6EF] px-1 py-1">{c.terms[0]} %</th><th className="border border-[#E2E6EF] px-1 py-1">{c.terms[1] || "Prev."} %</th></>}
            {t.components.map((p: any) => <th key={p.key} className="border border-[#E2E6EF] px-1 py-1">{p.label} ({p.max})</th>)}
            <th className="border border-[#E2E6EF] px-1 py-1">Total</th>{cum && <th className="border border-[#E2E6EF] px-1 py-1">Overall</th>}
            <th className="border border-[#E2E6EF] px-1 py-1">Grade</th><th className="border border-[#E2E6EF] px-1 py-1 text-left">Remark</th>
          </tr></thead>
          <tbody>{rows.map(r => <tr key={r.s}>
            <td className="border border-[#E2E6EF] px-1.5 py-0.5 font-semibold">{r.s}</td>
            {cum && r.prev.map((p, i) => <td key={i} className="border border-[#E2E6EF] text-center tabular-nums">{p}</td>)}
            {r.parts.map((p: number, i: number) => <td key={i} className="border border-[#E2E6EF] text-center tabular-nums">{p}</td>)}
            <td className="border border-[#E2E6EF] text-center font-semibold tabular-nums">{Math.round((r.sum / total) * 100)}</td>
            {cum && <td className="border border-[#E2E6EF] text-center tabular-nums">{r.overall.toFixed(1)}</td>}
            <td className="border border-[#E2E6EF] text-center font-bold" style={{ color: st.accent }}>{r.g.g}</td>
            <td className="border border-[#E2E6EF] px-1.5 text-[#5B677E]">{r.g.r}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="mx-5 mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <div className="rounded-t-md px-2 py-1 text-[11px] font-bold text-white" style={{ background: st.accent }}>{st.traits}</div>
          {grid ? <table className="w-full border-collapse text-[10.5px]"><thead><tr className="bg-[#F3F5FA]"><th className="border border-[#E2E6EF] px-1.5 text-left">Trait</th>
            {rating.map((_, i) => <th key={i} className="w-7 border border-[#E2E6EF]">{rating.length - i}</th>)}</tr></thead>
            <tbody>{t.traits.map((tr: string, i: number) => { const pick = h(tr) % Math.min(3, rating.length); return <tr key={tr}><td className="border border-[#E2E6EF] px-1.5">{tr}</td>
              {rating.map((_, j) => <td key={j} className="border border-[#E2E6EF] text-center font-bold" style={{ color: st.accent }}>{j === pick ? "✓" : ""}</td>)}</tr>; })}</tbody></table>
            : <div className="flex flex-wrap gap-1 rounded-b-md border border-t-0 border-[#E2E6EF] p-2">{t.traits.map((tr: string) => <span key={tr} className="rounded border border-[#E2E6EF] bg-[#FAFBFE] px-1.5 py-0.5 text-[10.5px]">{tr}: <b>{rating[h(tr) % Math.max(1, Math.min(2, rating.length))] ?? "—"}</b></span>)}</div>}
          {grid && <div className="mt-0.5 text-[9.5px] text-[#8090AE]">{rating.map((r, i) => `${rating.length - i} ${r}`).join(" · ")}</div>}
        </div>
        <div>
          <div className="rounded-t-md px-2 py-1 text-[11px] font-bold text-white" style={{ background: st.accent }}>Grading system</div>
          <table className="w-full border-collapse text-[10.5px]"><tbody>{t.scale.map((b: any, i: number) => <tr key={b.g}>
            <td className="w-10 border border-[#E2E6EF] px-1.5 font-bold" style={{ color: st.accent }}>{b.g}</td>
            <td className="w-16 border border-[#E2E6EF] px-1.5 tabular-nums">{b.min}–{i === 0 ? 100 : t.scale[i - 1].min - 1}</td>
            <td className="border border-[#E2E6EF] px-1.5 text-[#5B677E]">{b.r}</td></tr>)}</tbody></table>
        </div>
      </div>
      <div className="mx-5 mt-3 space-y-1 text-[11px]">
        {[[st.ct, "A focused and cheerful learner who participates well in class."], [st.pr, "Good result — keep up the steady effort next term."]].map(([k, v]) => (
          <div key={k} className="grid grid-cols-[150px_1fr] rounded border border-[#E2E6EF]"><span className="border-r border-[#E2E6EF] bg-[#FAFBFE] px-2 py-1 font-semibold text-[#3D4A6B]">{k}</span><span className="px-2 py-1">{v}</span></div>))}
      </div>
      <div className="mx-5 mb-4 mt-6 grid grid-cols-2 gap-8 text-center text-[10.5px]">
        <div className="border-t border-[#172B55] pt-1 font-semibold">Class teacher</div><div className="border-t border-[#172B55] pt-1 font-semibold">{c.code === "IN" || c.code === "US" ? "Principal" : "Head teacher"}</div>
      </div>
      <div className="border-t border-[#E2E6EF] bg-[#FAFBFE] px-5 py-1.5 text-[9.5px] text-[#8090AE]">Sample preview · demo scores · the real card uses your school's logo, marks and signatures.</div>
    </div>
  );
}

/** Full-screen modal like a template gallery: format facts on the left, live sample card on the right. */
export function TemplatePreviewModal({ meta, t, onClose, onUse, busy }: { meta: any; t: any; onClose: () => void; onUse?: () => void; busy?: boolean }) {
  const { c, st } = useCountryStyle(meta, t.country);
  React.useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const total = t.components.reduce((a: number, x: any) => a + x.max, 0);
  const facts: [string, React.ReactNode][] = [
    ["Format", `${c.flag} ${c.name} · ${t.report_mode === "cumulative" ? "Cumulative (all terms)" : "Term only"}`],
    ["Card heading", st.title],
    ["Used for", t.levels?.length ? t.levels.join(", ") : "Any class you assign"],
    ["Assessment parts", <span key="p" className="flex flex-wrap gap-1">{t.components.map((p: any) => <span key={p.key} className="rounded border border-[#D7DFED] bg-white px-1.5 text-[11px] font-semibold">{p.label} /{p.max}</span>)}<span className="text-[11px] text-[#5B677E]">= {total}</span></span>],
    ["Grading rule", `${t.scale.length} grades · pass mark ${t.scale.find((b: any) => b.fail) ? (t.scale[t.scale.findIndex((b: any) => b.fail) - 1]?.min ?? 0) : 0}%`],
    [st.traits, t.traits.join(", ")],
    ["Rating scale", (t.rating || []).join(" · ")],
    ["Signatures", `${st.ct.replace(/'s.*$/, "")} and ${st.pr.replace(/'s.*$/, "")}`],
  ];
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`${t.name} preview`}>
      <div className="absolute inset-0 bg-[#0B1020]/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-[#E2E6EF] px-5 py-3.5">
          <div className="min-w-0"><div className="text-[10.5px] font-bold uppercase tracking-[0.14em]" style={{ color: st.accent }}>Template preview</div>
            <h2 className="truncate text-[16px] font-bold text-[#0B1020]">{t.name}</h2><div className="text-[12px] text-[#5B677E]">{c.flag} {c.name} · {t.desc}</div></div>
          <button onClick={onClose} aria-label="Close preview" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0B1020]"><X className="h-5 w-5" /></button>
        </header>
        <div className="lx-scroll grid flex-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[270px_1fr]">
          <div className="space-y-2">{facts.map(([k, v]) => <div key={k} className="rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] px-3 py-2"><div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#8090AE]">{k}</div><div className="mt-0.5 text-[12.5px] font-semibold text-[#172B55]">{v}</div></div>)}</div>
          <div className="rounded-xl bg-[#E9EDF5] p-3"><div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#5B677E]">Live format preview · demo learner</div><SampleCard meta={meta} t={t} /></div>
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E6EF] px-5 py-3">
          <Btn kind="outline" onClick={onClose}>Close</Btn>{onUse && <Btn busy={busy} icon={Check} onClick={onUse}>Use this format</Btn>}
        </footer>
      </div>
    </div>
  );
}

/** Confirmation when the school's country changes: shows which format each class level gets, then applies it. */
export function CountryApplyModal({ meta, code, termId, onClose, onDone }: { meta: any; code: string; termId: number; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const plan = useRw<any>(`/country-plan?country=${code}`);
  const [busy, setBusy] = React.useState<"" | "apply" | "only">("");
  const [peek, setPeek] = React.useState<any>(null);
  const { c, st } = useCountryStyle(meta, code);
  const tplOf = (key: string) => c.templates.find((t: any) => t.key === key);
  const go = async (apply: boolean) => {
    setBusy(apply ? "apply" : "only");
    try { const r = await rw<any>("/profile", { country: code, apply, term_id: termId }, "PUT");
      toast(apply ? `${c.name} formats applied to ${r.classes} classes. Open Report cards to see them.` : `Country set to ${c.name}. Classes keep their current formats.`); onDone(); }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(""); }
  };
  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Change country format">
      <div className="absolute inset-0 bg-[#0B1020]/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-[#E2E6EF] px-5 py-3.5">
          <div><div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em]" style={{ color: st.accent }}><Globe2 className="h-3.5 w-3.5" />Country format</div>
            <h2 className="text-[16px] font-bold text-[#0B1020]">Switch report cards to {c.flag} {c.name}?</h2>
            <p className="mt-0.5 text-[12.5px] text-[#5B677E]">Each class level gets the {c.name} format below — “{st.title}” heading, its grading key and {st.traits.toLowerCase()}. Entered marks are kept.</p></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>
        <div className="lx-scroll flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {!plan.data ? <div className="flex items-center gap-2 text-[13px] text-[#5B677E]"><Loader2 className="h-4 w-4 animate-spin" />Matching formats to your classes…</div>
            : plan.data.plan.map((p: any) => { const t = tplOf(p.template); return (
              <div key={p.band} className="flex items-center gap-3 rounded-xl border border-[#E2E6EF] px-3 py-2.5">
                <div className="min-w-0 flex-1"><div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#8090AE]">{p.label}</div>
                  <div className="text-[13.5px] font-bold text-[#172B55]">{p.name}</div>
                  <div className="text-[11.5px] text-[#5B677E]">{p.grades.length ? `${p.grades.join(", ")} · ${p.sections} sections` : "No classes at this level"}</div></div>
                {t && <Btn size="sm" kind="outline" icon={Eye} onClick={() => setPeek(t)}>Preview</Btn>}
              </div>); })}
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-900"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />Classes that are not calculated yet show sample cards with demo scores in Report cards and Print centre, clearly marked “Sample”.</div>
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E6EF] px-5 py-3">
          <Btn kind="ghost" onClick={onClose}>Cancel</Btn>
          <Btn kind="outline" busy={busy === "only"} disabled={!!busy} onClick={() => go(false)}>Only change the country</Btn>
          <Btn busy={busy === "apply"} disabled={!!busy || !plan.data} icon={Check} onClick={() => go(true)}>Apply to all classes</Btn>
        </footer>
      </div>
      {peek && <TemplatePreviewModal meta={meta} t={peek} onClose={() => setPeek(null)} />}
    </div>
  );
}
void cn;
