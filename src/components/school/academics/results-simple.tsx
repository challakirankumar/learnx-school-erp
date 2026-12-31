"use client";
/* Class results — the simple, guided way to produce a term's report cards.
 * One class at a time, five plain steps: choose the class → enter marks → check the report card →
 * calculate → publish. Marks save on their own. Everything advanced (templates, broadsheets, print
 * runs, promotions, corrections) stays in "Advanced tools" for coordinators. */
import * as React from "react";
import {
  Check as CheckIcon, ChevronLeft, ChevronRight, ArrowRight, Globe2, Users, GraduationCap, PencilLine, FileText, Calculator, Send,
  CheckCircle2, Circle, Clock, Lock, AlertTriangle, Loader2, Search, Download, Eye, Undo2, Sparkles, Trophy, Info, Wrench, Printer,
  CloudCheck, CloudUpload, CalendarClock, X, ShieldCheck, BookOpen, ClipboardList, ScanLine, Columns3,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Hero, Button as KitButton } from "@/components/school/shared";
import { rw, useRw, rwBlobUrl, rwDownload, useToast, fmtDate, Avatar } from "./rw-ui";
import { TemplatePreviewModal, CountryApplyModal } from "./rw-template-preview";
import type { Ctx } from "./results-workspace";
import { OcrMarksModal, LayoutModal, useLayout, useNotes, orderCols } from "./marks-tools";

/* ───────────────────────── look & feel ───────────────────────── */
const NAVY = "#0E1A3F";
const GOLD = "#C8A24A";
const card = "rounded-[20px] border border-[#E4E8F1] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,26,63,0.10)]";

function Button({ kind = "primary", busy, icon: Icon, children, className, size = "md", ...p }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "gold" | "outline" | "ghost" | "success" | "danger"; busy?: boolean; icon?: any; size?: "sm" | "md" | "lg" }) {
  const k = {
    primary: "bg-[#0E1A3F] text-white hover:bg-[#1B2B6E] shadow-[0_6px_16px_-6px_rgba(14,26,63,0.5)]",
    gold: "bg-[linear-gradient(135deg,#D9B75F,#B8913A)] text-[#1A1405] hover:brightness-105 shadow-[0_6px_16px_-6px_rgba(184,145,58,0.6)]",
    outline: "border border-[#D5DCEA] bg-white text-[#172B55] hover:border-[#B4C2E2] hover:bg-[#F7F9FD]",
    ghost: "text-[#2B47B8] hover:bg-[#EEF2FF]",
    success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-[0_6px_16px_-6px_rgba(5,150,105,0.55)]",
    danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
  }[kind];
  const s = { sm: "h-8 px-3 text-[12.5px] rounded-lg", md: "h-10 px-4 text-[13.5px] rounded-xl", lg: "h-12 px-6 text-[15px] rounded-xl" }[size];
  return (
    <button {...p} disabled={p.disabled || busy}
      className={cn("inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2F57E4]/40 disabled:cursor-not-allowed disabled:opacity-45", s, k, className)}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" strokeWidth={2.2} /> : null}{children}
    </button>
  );
}

function Panel({ title, sub, icon: Icon, actions, children, className }: { title?: React.ReactNode; sub?: React.ReactNode; icon?: any; actions?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <section className={cn(card, "overflow-hidden", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF1F7] px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            {Icon && <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F1F4FB] text-[#1B2B6E]"><Icon className="h-[18px] w-[18px]" /></span>}
            <div className="min-w-0">
              {title && <h3 className="text-[15.5px] font-bold tracking-[-0.01em] text-[#0B1020]">{title}</h3>}
              {sub && <p className="mt-0.5 text-[13px] leading-snug text-[#5B677E]">{sub}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

function Notice({ tone = "info", icon, children, className }: { tone?: "info" | "warn" | "ok" | "lock"; icon?: any; children: React.ReactNode; className?: string }) {
  const t = { info: "border-[#D9E2F7] bg-[#F5F8FF] text-[#22376F]", warn: "border-amber-200 bg-amber-50 text-amber-900", ok: "border-emerald-200 bg-emerald-50 text-emerald-900", lock: "border-[#E4E8F1] bg-[#FAFBFD] text-[#3D4A6B]" }[tone];
  const I = icon || (tone === "warn" ? AlertTriangle : tone === "ok" ? CheckCircle2 : tone === "lock" ? Lock : Info);
  return <div className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] leading-snug", t, className)}><I className="mt-0.5 h-4 w-4 shrink-0" /><div className="min-w-0">{children}</div></div>;
}

const Spinner = ({ h = 240 }: { h?: number }) => <div className="animate-pulse rounded-[20px] bg-[#EEF1F7]" style={{ height: h }} />;

/* plain-language status for a sheet */
function sheetState(s: any): { label: string; tone: "grey" | "blue" | "amber" | "green" | "violet"; icon: any } {
  const pct = s.progress?.pct ?? 0;
  if (s.status === "Approved") return { label: "Approved", tone: "green", icon: CheckCircle2 };
  if (s.status === "Submitted") return { label: "Complete · awaiting approval", tone: "violet", icon: Clock };
  if (s.status === "Returned") return { label: "Sent back for correction", tone: "amber", icon: Undo2 };
  if (pct >= 100) return { label: "All marks in", tone: "blue", icon: CheckCircle2 };
  if (pct > 0) return { label: `${pct}% entered`, tone: "blue", icon: PencilLine };
  return { label: "Not started", tone: "grey", icon: Circle };
}
const TONE: Record<string, string> = {
  grey: "bg-slate-100 text-slate-600", blue: "bg-[#EAF0FF] text-[#2343B0]", amber: "bg-amber-50 text-amber-800",
  green: "bg-emerald-50 text-emerald-700", violet: "bg-violet-50 text-violet-700",
};
function Tag({ tone, children, icon: I }: { tone: string; children: React.ReactNode; icon?: any }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-[3px] text-[11.5px] font-semibold", TONE[tone])}>{I && <I className="h-3 w-3" />}{children}</span>;
}

/* ───────────────────────── flow shell ───────────────────────── */
type Step = 1 | 2 | 3 | 4 | 5;
const STEP_META: { n: Step; title: string; hint: string; icon: any }[] = [
  { n: 1, title: "Choose class", hint: "Format, grade & section", icon: GraduationCap },
  { n: 2, title: "Enter marks", hint: "Subject by subject", icon: PencilLine },
  { n: 3, title: "Check report card", hint: "See what parents get", icon: FileText },
  { n: 4, title: "Calculate", hint: "Totals, grades, positions", icon: Calculator },
  { n: 5, title: "Publish", hint: "Send to parents", icon: Send },
];

export function ClassResults({ ctx }: { ctx: Ctx }) {
  const { meta, termId } = ctx;
  const saved = React.useMemo(() => { try { return JSON.parse(localStorage.getItem("rw_flow") || "{}"); } catch { return {}; } }, []);
  const [step, setStepRaw] = React.useState<Step>((saved.step as Step) || 1);
  const cls = meta.classes.find((c: any) => c.id === ctx.classId) || null;
  const hasFormat = !!cls?.scheme_id;
  const sheets = useRw<any>(cls && hasFormat ? `/sheets?term_id=${termId}&section_id=${cls.id}` : null);
  const calc = useRw<any>(cls && hasFormat ? `/calc?term_id=${termId}&section_id=${cls.id}` : null);
  const release = useRw<any>(cls && hasFormat ? `/release?term_id=${termId}&grade=${encodeURIComponent(cls.grade)}` : null);
  const topRef = React.useRef<HTMLDivElement>(null);
  const setStep = (s: Step) => { setStepRaw(s); localStorage.setItem("rw_flow", JSON.stringify({ step: s })); requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  React.useEffect(() => { if ((step > 1 && (!cls || !hasFormat)) || (!ctx.admin && step > 2)) setStepRaw(1); }, [cls, hasFormat, step, ctx.admin]);
  const refreshAll = () => { sheets.reload(); calc.reload(); release.reload(); };

  const list: any[] = sheets.data?.sheets ?? [];
  const subjects = list.filter(s => s.kind === "subject");
  const subjDone = subjects.filter(s => s.status === "Submitted" || s.status === "Approved").length;
  const allApproved = list.length > 0 && list.every(s => s.status === "Approved");
  const latest = calc.data?.latest;
  const calculated = !!latest && !latest.stale;
  const arm = release.data?.arms?.find((a: any) => a.section_id === cls?.id);
  const published = arm?.release?.status === "Published";
  const done: Record<Step, boolean> = {
    1: !!cls && hasFormat,
    2: list.length > 0 && list.every(s => s.status === "Submitted" || s.status === "Approved"),
    3: calculated,
    4: calculated && allApproved,
    5: !!published,
  };
  const status: Record<Step, string> = {
    1: cls ? `${cls.label}${hasFormat ? "" : " · needs a format"}` : "Pick a class",
    2: !cls || !hasFormat ? "—" : sheets.data ? `${subjDone} of ${subjects.length} subjects complete` : "…",
    3: calculated ? "Final figures" : "Preview available",
    4: !latest ? "Not calculated yet" : latest.stale ? "Marks changed · recalculate" : `Done ${fmtDate(latest.at)}`,
    5: published ? `Published ${fmtDate(arm.release.published_at)}` : arm?.release?.status === "Scheduled" ? `Scheduled ${fmtDate(arm.release.scheduled_for)}` : "Not published",
  };

  return (
    <div ref={topRef} className="scroll-mt-4 space-y-5">
      <FlowHero ctx={ctx} cls={cls} />
      <Stepper step={step} setStep={setStep} done={done} status={status} locked={!cls || !hasFormat} steps={ctx.admin ? STEP_META : STEP_META.slice(0, 2)} />
      {step === 1 && <StepChoose ctx={ctx} cls={cls} onNext={() => setStep(2)} />}
      {step === 2 && cls && <StepMarks ctx={ctx} cls={cls} sheets={sheets} onChanged={() => { sheets.reload(); calc.reload(); }} onBack={() => setStep(1)} onNext={() => setStep(3)} />}
      {step === 3 && cls && <StepPreview ctx={ctx} cls={cls} calculated={calculated} onBack={() => setStep(2)} onNext={() => setStep(4)} />}
      {step === 4 && cls && <StepCalculate ctx={ctx} cls={cls} sheets={list} calc={calc} onChanged={refreshAll} onBack={() => setStep(3)} onNext={() => setStep(5)} goMarks={() => setStep(2)} />}
      {step === 5 && cls && <StepPublish ctx={ctx} cls={cls} arm={arm} loading={!release.data} onChanged={refreshAll} onBack={() => setStep(4)} goCalc={() => setStep(4)} onAnother={() => setStep(1)} />}
    </div>
  );
}

function FlowHero({ ctx, cls }: { ctx: Ctx; cls: any }) {
  const { meta } = ctx;
  const term = meta.terms.find((t: any) => t.id === ctx.termId) || meta.term;
  const chip = "flex h-9 items-center gap-2 rounded-xl border border-[#C9D1E6] bg-white/80 px-3 text-[12.5px] font-semibold text-[#0B1020] shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
  const lab = "text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]";
  return (
    <Hero title="Class results" icon={ClipboardList}
      subtitle={(ctx.admin ? "Five simple steps for one class at a time — choose the class, enter marks, check the report card, calculate and publish." : "Choose your class and enter marks for the subjects you teach.") + " Your marks save automatically."}
      action={ctx.admin ? <KitButton variant="outline" size="sm" icon={Wrench} onClick={() => ctx.go("tools")}>Advanced tools</KitButton> : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={chip}><span className={lab}>Country</span>{meta.country.flag} {meta.country.name}</span>
        <label className={chip}>
          <span className={lab}>Term</span>
          <select value={ctx.termId} onChange={e => ctx.setTermId(Number(e.target.value))} aria-label="Term" className="max-w-[230px] bg-transparent font-semibold focus:outline-none">
            {meta.terms.map((t: any) => <option key={t.id} value={t.id}>{t.session} · {t.name}{t.is_current ? " (current)" : ""}</option>)}
          </select>
        </label>
        {cls && <span className={chip}><span className={lab}>Working on</span>{cls.label} · {cls.students} learners</span>}
        {term && <span className="text-[12px] text-[#64748B]">{term.session} · {term.name} runs {fmtDate(term.starts)} – {fmtDate(term.ends)}</span>}
      </div>
    </Hero>
  );
}

function Stepper({ step, setStep, done, status, locked, steps }: { step: Step; setStep: (s: Step) => void; done: Record<Step, boolean>; status: Record<Step, string>; locked: boolean; steps: typeof STEP_META }) {
  return (
    <nav aria-label="Steps" className={cn(card, "p-2")}>
      <ol className={cn("grid gap-1.5", steps.length === 5 ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" : "grid-cols-1 sm:grid-cols-3")}>
        {steps.map(s => {
          const active = s.n === step; const ok = done[s.n] && !active; const disabled = locked && s.n > 1;
          return (
            <li key={s.n}>
              <button onClick={() => !disabled && setStep(s.n)} disabled={disabled} aria-current={active ? "step" : undefined}
                className={cn("group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50",
                  active ? "bg-[#0E1A3F] text-white shadow-[0_10px_22px_-12px_rgba(14,26,63,0.8)]" : "hover:bg-[#F4F6FB]")}>
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold transition-colors",
                  active ? "bg-[linear-gradient(135deg,#D9B75F,#B8913A)] text-[#1A1405]" : ok ? "bg-emerald-500 text-white" : "border border-[#D5DCEA] bg-white text-[#3D4A6B]")}>
                  {ok ? <CheckIcon className="h-4 w-4" strokeWidth={3} /> : s.n}
                </span>
                <span className="min-w-0">
                  <span className={cn("block text-[13.5px] font-bold leading-tight", active ? "text-white" : "text-[#0B1020]")}>{s.title}</span>
                  <span className={cn("block truncate text-[11.5px]", active ? "text-white/65" : "text-[#6B7790]")}>{status[s.n] || s.hint}</span>
                </span>
              </button>
            </li>
          );
        })}
        {steps.length < 5 && <li className="flex items-center gap-3 rounded-2xl bg-[#F7F9FD] px-3 py-2.5 text-[12px] leading-snug text-[#5B677E]">
          <ShieldCheck className="h-5 w-5 shrink-0 text-[#1B2B6E]" />Your coordinator approves the marks, calculates results and publishes report cards.</li>}
      </ol>
    </nav>
  );
}

function FooterNav({ onBack, back, next, onNext, nextDisabled, hint }: { onBack?: () => void; back?: string; next?: string; onNext?: () => void; nextDisabled?: boolean; hint?: React.ReactNode }) {
  return (
    <div className={cn(card, "flex flex-wrap items-center justify-between gap-3 px-4 py-3")}>
      {onBack ? <Button kind="outline" icon={ChevronLeft} onClick={onBack}>{back || "Back"}</Button> : <span />}
      {hint && <div className="order-3 w-full text-center text-[12.5px] text-[#5B677E] sm:order-none sm:w-auto">{hint}</div>}
      {onNext && <Button onClick={onNext} disabled={nextDisabled}>{next}<ArrowRight className="h-4 w-4" /></Button>}
    </div>
  );
}

/* ───────────────────────── step 1: choose ───────────────────────── */
function StepChoose({ ctx, cls, onNext }: { ctx: Ctx; cls: any; onNext: () => void }) {
  const { meta } = ctx; const toast = useToast();
  const grades: string[] = Array.from(new Set(meta.classes.map((c: any) => c.grade)));
  const [grade, setGrade] = React.useState<string>(cls?.grade || grades[0] || "");
  React.useEffect(() => { if (cls?.grade) setGrade(cls.grade); }, [cls?.grade]);
  const sections = meta.classes.filter((c: any) => c.grade === grade);
  const [countryPick, setCountryPick] = React.useState<string | null>(null);
  const [showCountries, setShowCountries] = React.useState(false);
  const [peek, setPeek] = React.useState<any>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const scheme = cls?.scheme_id ? (meta.schemes.find((s: any) => s.id === cls.scheme_id) || { name: "Assigned format", components: [], scale: [] }) : null;
  const templates: any[] = meta.countries.find((c: any) => c.code === meta.profile.country)?.templates || [];

  const useTemplate = async (t: any) => {
    if (!cls) return; setBusy(t.key);
    try {
      const r = await rw<any>("/schemes", { template: t.key });
      await rw(`/schemes/${r.scheme.id}/assign`, { term_id: ctx.termId, section_ids: [cls.id] });
      toast(`${cls.label} now uses “${t.name}”.`); setPeek(null); ctx.reloadMeta();
    } catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); }
  };

  if (!meta.classes.length) return (
    <Panel title="No classes yet" icon={Users}>
      <div className="p-5"><Notice>{ctx.admin ? "Create grades and sections under Academics first, then come back here." : "No classes are assigned to you yet. Ask your coordinator to add you as a class or subject teacher."}</Notice></div>
    </Panel>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* class picker */}
        <Panel title="Which class are you working on?" sub="Tap the grade, then the section." icon={GraduationCap}>
          <div className="space-y-5 p-5">
            <div>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#6B7790]">Grade</div>
              <div className="flex flex-wrap gap-2">
                {grades.map(g => (
                  <button key={g} onClick={() => { setGrade(g); const first = meta.classes.find((c: any) => c.grade === g); if (first && first.grade !== cls?.grade) ctx.setClassId(first.id); }}
                    className={cn("h-11 min-w-[92px] rounded-xl border px-4 text-[14px] font-semibold transition-all",
                      g === grade ? "border-[#0E1A3F] bg-[#0E1A3F] text-white shadow-[0_8px_18px_-10px_rgba(14,26,63,0.8)]" : "border-[#D5DCEA] bg-white text-[#172B55] hover:border-[#9FB0DA] hover:bg-[#F7F9FD]")}>
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#6B7790]">Section</div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {sections.map((c: any) => {
                  const on = c.id === cls?.id;
                  return (
                    <button key={c.id} onClick={() => ctx.setClassId(c.id)}
                      className={cn("relative flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-all",
                        on ? "border-[#C8A24A] bg-[#FFFCF3] shadow-[0_0_0_3px_rgba(200,162,74,0.18)]" : "border-[#E4E8F1] bg-white hover:border-[#B4C2E2] hover:shadow-sm")}>
                      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[15px] font-bold", on ? "bg-[#0E1A3F] text-white" : "bg-[#F1F4FB] text-[#1B2B6E]")}>{c.arm}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-bold text-[#0B1020]">{c.label}</span>
                        <span className="block truncate text-[12px] text-[#5B677E]">{c.students} learners{c.class_teacher ? ` · ${c.class_teacher}` : ""}</span>
                        {!c.scheme_id && <span className="mt-1 inline-block text-[11px] font-semibold text-amber-700">Needs a report format</span>}
                      </span>
                      {on && <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: GOLD }} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Panel>

        {/* format */}
        <Panel title="Report card format" sub="Decides the marks you enter and how the card looks." icon={Globe2}
          actions={ctx.admin ? <Button size="sm" kind="outline" onClick={() => setShowCountries(v => !v)}>{showCountries ? "Close" : "Change country"}</Button> : undefined}>
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-3 rounded-2xl border border-[#E4E8F1] bg-[linear-gradient(135deg,#FAFBFE,#F3F6FD)] p-3.5">
              <span className="text-[30px] leading-none">{meta.country.flag}</span>
              <div className="min-w-0"><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#6B7790]">Country</div><div className="text-[15px] font-bold text-[#0B1020]">{meta.country.name}</div></div>
            </div>
            {showCountries && ctx.admin && (
              <div className="grid grid-cols-2 gap-2">
                {meta.countries.map((c: any) => (
                  <button key={c.code} onClick={() => { if (c.code !== meta.profile.country) setCountryPick(c.code); }}
                    className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px] font-semibold transition-colors",
                      c.code === meta.profile.country ? "border-[#0E1A3F] bg-[#F1F4FB] text-[#0E1A3F]" : "border-[#E4E8F1] hover:border-[#B4C2E2] hover:bg-[#F7F9FD] text-[#172B55]")}>
                    <span className="text-[18px]">{c.flag}</span><span className="truncate">{c.name}</span>
                  </button>
                ))}
              </div>
            )}
            {cls && scheme && (
              <div className="rounded-2xl border border-[#E4E8F1] p-4">
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#6B7790]">{cls.label} uses</div>
                <div className="mt-0.5 text-[15px] font-bold text-[#0B1020]">{scheme.name}</div>
                <div className="mt-3 text-[12px] font-semibold text-[#3D4A6B]">Marks you will enter for each subject</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {scheme.components.map((c: any) => <span key={c.key} className="rounded-lg bg-[#F1F4FB] px-2.5 py-1 text-[12px] font-semibold text-[#1B2B6E]">{c.label} <span className="text-[#6B7790]">/ {c.max}</span></span>)}
                  <span className="rounded-lg bg-[#0E1A3F] px-2.5 py-1 text-[12px] font-semibold text-white">Total / {scheme.components.reduce((a: number, c: any) => a + c.max, 0)}</span>
                </div>
                <div className="mt-3 text-[12px] font-semibold text-[#3D4A6B]">Grades</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {scheme.scale.map((g: any) => <span key={g.g} title={g.r} className={cn("rounded-md border px-2 py-0.5 text-[11.5px] font-semibold", g.fail ? "border-red-200 bg-red-50 text-red-700" : "border-[#E4E8F1] bg-white text-[#3D4A6B]")}>{g.g} <span className="font-normal text-[#6B7790]">{g.min}%+</span></span>)}
                </div>
              </div>
            )}
            {cls && !scheme && (ctx.admin ? (
              <div className="space-y-2">
                <Notice tone="warn">{cls.label} has no report format for this term yet. Pick one below — you can preview it first.</Notice>
                {templates.map(t => (
                  <div key={t.key} className="flex items-center gap-3 rounded-xl border border-[#E4E8F1] p-3">
                    <div className="min-w-0 flex-1"><div className="text-[13.5px] font-bold text-[#0B1020]">{t.name}</div><div className="truncate text-[12px] text-[#5B677E]">{t.levels?.length ? t.levels.join(", ") : t.desc}</div></div>
                    <Button size="sm" kind="ghost" icon={Eye} onClick={() => setPeek(t)}>Preview</Button>
                    <Button size="sm" busy={busy === t.key} onClick={() => useTemplate(t)}>Use</Button>
                  </div>
                ))}
              </div>
            ) : <Notice tone="warn">{cls.label} has no report format for this term yet. Your coordinator needs to choose one before marks can be entered.</Notice>)}
          </div>
        </Panel>
      </div>

      <FooterNav next="Next: enter marks" onNext={onNext} nextDisabled={!cls || !scheme}
        hint={cls && scheme ? <>Ready to enter marks for <b className="text-[#0B1020]">{cls.label}</b>.</> : "Choose a class with a report format to continue."} />

      {countryPick && <CountryApplyModal meta={meta} code={countryPick} termId={ctx.termId} onClose={() => setCountryPick(null)} onDone={() => { setCountryPick(null); setShowCountries(false); ctx.reloadMeta(); }} />}
      {peek && <TemplatePreviewModal meta={meta} t={{ ...peek, country: meta.profile.country }} onClose={() => setPeek(null)} onUse={() => useTemplate(peek)} busy={busy === peek.key} />}
    </div>
  );
}

/* ───────────────────────── step 2: marks ───────────────────────── */
function StepMarks({ ctx, cls, sheets, onChanged, onBack, onNext }: { ctx: Ctx; cls: any; sheets: any; onChanged: () => void; onBack: () => void; onNext: () => void }) {
  const list: any[] = sheets.data?.sheets ?? [];
  const ordered = [...list.filter(s => s.kind === "subject"), ...list.filter(s => s.kind !== "subject")];
  const [sel, setSel] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!ordered.length) return;
    if (!sel || !ordered.some(s => s.id === sel)) setSel((ordered.find(s => s.status === "Draft" || s.status === "Returned") ?? ordered[0]).id);
  }, [ordered.map(s => s.id).join(","), sel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (sheets.error) return <Panel title="Could not load subjects"><div className="p-5"><Notice tone="warn">{sheets.error}</Notice></div></Panel>;
  if (!sheets.data) return <Spinner h={420} />;
  if (!ordered.length) return <Panel title={ctx.admin ? "No subjects yet" : "No subjects of yours in this class"} icon={BookOpen}><div className="p-5"><Notice>{ctx.admin ? "Add subjects to this class (Advanced tools → Scoring setup), then enter marks here." : "You can enter marks only for the subjects you teach. If this class should be yours, ask your coordinator to update your subject allocation or timetable."}</Notice></div></Panel>;
  const idx = ordered.findIndex(s => s.id === sel); const cur = ordered[idx];
  const complete = ordered.filter(s => s.status === "Submitted" || s.status === "Approved").length;
  const nextOpen = (from: number) => ordered.find((s, i) => i > from && (s.status === "Draft" || s.status === "Returned")) ?? ordered.find(s => s.status === "Draft" || s.status === "Returned");

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
        <aside className={cn(card, "h-max p-3 lg:sticky lg:top-[76px]")}>
          <div className="px-2 pb-2 pt-1">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#6B7790]">{cls.label} · {ctx.admin ? "All subjects" : "Your subjects"}</div>
            <div className="mt-0.5 text-[14px] font-bold text-[#0B1020]">{complete} of {ordered.length} complete</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EEF1F7]"><div className="h-full rounded-full bg-[linear-gradient(90deg,#1B2B6E,#C8A24A)] transition-all" style={{ width: `${(complete / ordered.length) * 100}%` }} /></div>
          </div>
          <ul className="mt-1 space-y-1">
            {ordered.map(s => {
              const st = sheetState(s); const on = s.id === sel;
              return (
                <li key={s.id}>
                  <button onClick={() => setSel(s.id)} className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors", on ? "bg-[#0E1A3F] text-white" : "hover:bg-[#F4F6FB]")}>
                    <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", on ? "bg-white/15" : TONE[st.tone])}><st.icon className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[13px] font-semibold", on ? "text-white" : "text-[#0B1020]")}>{s.kind === "subject" ? s.subject : "Attendance & comments"}</span>
                      <span className={cn("block truncate text-[11.5px]", on ? "text-white/65" : "text-[#6B7790]")}>{st.label}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
        {cur && <MarksGrid key={cur.id} ctx={ctx} id={cur.id} onChanged={onChanged}
          onCompleted={() => { const n = nextOpen(idx); if (n && n.id !== cur.id) setSel(n.id); }}
          prev={idx > 0 ? () => setSel(ordered[idx - 1].id) : undefined} next={idx < ordered.length - 1 ? () => setSel(ordered[idx + 1].id) : undefined} />}
      </div>
      <FooterNav onBack={onBack} back="Change class" next={ctx.admin ? "Next: check report card" : undefined} onNext={ctx.admin ? onNext : undefined}
        hint={complete === ordered.length ? "Every subject is complete." : `${ordered.length - complete} still to complete — you can come back any time.`} />
    </div>
  );
}

type Vals = Record<number, Record<string, string>>;
function MarksGrid({ ctx, id, onChanged, onCompleted, prev, next }: { ctx: Ctx; id: number; onChanged: () => void; onCompleted: () => void; prev?: () => void; next?: () => void }) {
  const toast = useToast();
  const data = useRw<any>(`/sheet/${id}`);
  const [edits, setEdits] = React.useState<Vals>({});
  const [base, setBase] = React.useState<Vals>({});
  const [state, setState] = React.useState<"idle" | "saving" | "saved" | "error">("idle");
  const [q, setQ] = React.useState(""); const [onlyMissing, setOnlyMissing] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [sendBack, setSendBack] = React.useState(false); const [note, setNote] = React.useState("");
  const [showComments, setShowComments] = React.useState(true);
  const [ocrOpen, setOcrOpen] = React.useState(false); const [layoutOpen, setLayoutOpen] = React.useState(false);
  const { layout, save: saveLayout } = useLayout("marks-layout");
  const { notes, set: setPrivNote } = useNotes(id);
  const rev = React.useRef(0); const saving = React.useRef<Promise<boolean> | null>(null);
  const editsRef = React.useRef(edits); editsRef.current = edits;
  const d = data.data;
  React.useEffect(() => { if (d) { rev.current = d.sheet.revision; setBase(Object.fromEntries(d.rows.map((r: any) => [r.id, { ...r.values }]))); } }, [d]);

  const cols: any[] = d?.columns ?? [];
  const isGeneral = d?.sheet.kind === "general";
  const markCols = orderCols(cols.filter(c => c.type !== "text"), layout);
  const textCols = orderCols(cols.filter(c => c.type === "text"), layout);
  const label = (c: any) => layout.labels[c.key] || c.label;
  const privCols = layout.privateCols || [];
  const scoreCols = cols.filter(c => c.type === "score");
  const maxSum = scoreCols.reduce((a, c) => a + c.max, 0);
  const scale: any[] = d?.scheme?.scale ?? [];
  const val = (sid: number, k: string) => edits[sid]?.[k] ?? base[sid]?.[k] ?? "";
  const cellErr = React.useCallback((c: any, v: string) => {
    const x = String(v ?? "").trim(); if (!x || !c) return null;
    if (c.type === "score") { if (/^(abs|ex)$/i.test(x)) return null; const n = Number(x); return Number.isNaN(n) ? "Type a number, ABS or EX" : n < 0 || n > c.max ? `Between 0 and ${c.max}` : null; }
    if (c.type === "int") return /^\d+$/.test(x) && (!d?.term?.days_opened || Number(x) <= d.term.days_opened) ? null : `0 to ${d?.term?.days_opened ?? "…"}`;
    if (c.type === "text") return x.length > c.limit ? `At most ${c.limit} characters` : null;
    return null;
  }, [d]);

  const save = React.useCallback(async (): Promise<boolean> => {
    if (saving.current) { await saving.current; }
    const cur = editsRef.current;
    const changes = Object.entries(cur).flatMap(([sid, row]) => Object.entries(row).filter(([k, v]) => !cellErr(cols.find(c => c.key === k), v)).map(([key, value]) => ({ student_id: Number(sid), key, value })));
    if (!changes.length) return true;
    setState("saving");
    const p = (async () => {
      try {
        const r = await rw<any>(`/sheet/${id}`, { revision: rev.current, changes }, "PUT");
        rev.current = r.revision;
        setBase(b => { const n = { ...b }; for (const ch of changes) n[ch.student_id] = { ...(n[ch.student_id] || {}), [ch.key]: String(ch.value).trim().toUpperCase() === "ABS" || String(ch.value).trim().toUpperCase() === "EX" ? String(ch.value).trim().toUpperCase() : String(ch.value).trim() }; return n; });
        setEdits(e => { const n = { ...e }; for (const ch of changes) { if (n[ch.student_id]?.[ch.key] === ch.value) { const row = { ...n[ch.student_id] }; delete row[ch.key]; if (Object.keys(row).length) n[ch.student_id] = row; else delete n[ch.student_id]; } } return n; });
        setState("saved"); onChanged(); return true;
      } catch (e: any) {
        setState("error");
        if (/revision|changed|409|conflict/i.test(e.message)) { toast("Someone else just saved this subject. The latest marks were loaded — your typing is kept.", "info"); data.reload(); }
        else toast(e.message, "err");
        return false;
      } finally { saving.current = null; }
    })();
    saving.current = p; return p;
  }, [id, cols, cellErr, onChanged, toast, data]);

  // autosave shortly after typing stops
  const dirty = Object.values(edits).reduce((a, r) => a + Object.keys(r).length, 0);
  React.useEffect(() => { if (!dirty) return; setState(s => s === "saving" ? s : "idle"); const t = setTimeout(() => { save(); }, 900); return () => clearTimeout(t); }, [edits]); // eslint-disable-line react-hooks/exhaustive-deps
  // save anything pending when leaving this subject
  const saveRef = React.useRef(save); saveRef.current = save;
  React.useEffect(() => () => { saveRef.current(); }, []);
  React.useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (Object.keys(editsRef.current).length) { e.preventDefault(); e.returnValue = ""; } }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, []);

  if (data.error && !d) return <Panel title="This subject could not open"><div className="p-5"><Notice tone="warn">{data.error}</Notice></div></Panel>;
  if (!d) return <Spinner h={460} />;
  const sh = d.sheet; const editable = d.editable; const open = sh.status === "Draft" || sh.status === "Returned";
  const setVal = (sid: number, k: string, v: string) => setEdits(e => { const savedV = base[sid]?.[k] ?? ""; const row = { ...(e[sid] || {}) }; if (v === savedV) delete row[k]; else row[k] = v; const n = { ...e, [sid]: row }; if (!Object.keys(row).length) delete n[sid]; return n; });
  const missingOf = (sid: number) => cols.filter(c => c.required && !String(val(sid, c.key)).trim()).length;
  const missing = d.rows.reduce((a: number, r: any) => a + missingOf(r.id), 0);
  const badCells = Object.entries(edits).reduce((a, [, row]) => a + Object.entries(row).filter(([k, v]) => cellErr(cols.find(c => c.key === k), v)).length, 0);
  const totalOf = (sid: number) => { let t = 0, any = false, all = true; for (const c of scoreCols) { const v = String(val(sid, c.key)).trim(); const n = Number(v); if (v && !Number.isNaN(n)) { t += n; any = true; } else if (!/^(abs|ex)$/i.test(v)) all = false; } return { t, any, all }; };
  const rows = d.rows.filter((r: any) => (!q || `${r.name} ${r.admission_no} ${r.roll_no ?? ""}`.toLowerCase().includes(q.toLowerCase())) && (!onlyMissing || missingOf(r.id) > 0))
    .sort((a: any, b: any) => layout.sort === "roll" ? (Number(a.roll_no) || 9999) - (Number(b.roll_no) || 9999) : layout.sort === "admission" ? String(a.admission_no).localeCompare(String(b.admission_no)) : layout.sort === "total" ? totalOf(b.id).t - totalOf(a.id).t : String(a.name).localeCompare(String(b.name)));
  const gradeFor = (pct: number) => scale.find(b => pct >= b.min) || scale[scale.length - 1];

  const complete = async () => {
    if (badCells) { toast(`Fix the ${badCells} highlighted box${badCells === 1 ? "" : "es"} first.`, "err"); return; }
    if (missing) { setOnlyMissing(true); toast(`${missing} mark${missing === 1 ? " is" : "s are"} still empty. Fill them in, or type ABS for absent.`, "err"); return; }
    setBusy("submit");
    try { if (!(await save())) return; await rw(`/sheet/${id}/submit`, { revision: rev.current }); toast(`${isGeneral ? "Attendance & comments" : sh.subject} marked complete.`); data.reload(); onChanged(); onCompleted(); }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); }
  };
  const approve = async () => { setBusy("approve"); try { await rw(`/sheet/${id}/approve`, {}); toast("Marks approved."); data.reload(); onChanged(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); } };
  const doSendBack = async () => { if (!note.trim()) return; setBusy("return"); try { await rw(`/sheet/${id}/return`, { note: note.trim() }); toast("Sent back to the teacher with your note."); setSendBack(false); setNote(""); data.reload(); onChanged(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); } };
  const move = (e: React.KeyboardEvent<HTMLElement>, ri: number, ci: number) => {
    const dir = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0; if (!dir) return;
    e.preventDefault(); (document.querySelector(`[data-mk="${ri + dir}-${ci}"]`) as HTMLElement | null)?.focus();
  };
  const st = sheetState(sh);
  const shownText = isGeneral || showComments ? textCols : [];

  return (
    <section className={cn(card, "min-w-0 overflow-hidden")}>
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF1F7] px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[19px] font-bold tracking-[-0.02em] text-[#0B1020]">{isGeneral ? "Attendance & comments" : sh.subject}</h2>
            <Tag tone={st.tone} icon={st.icon}>{st.label}</Tag>
          </div>
          <p className="mt-1 text-[13px] text-[#5B677E]">
            {isGeneral ? `Days present${d.term.days_opened ? ` (out of ${d.term.days_opened})` : ""}, conduct ratings and the comments printed on each card.`
              : <>Out of: {scoreCols.map(c => `${c.label} ${c.max}`).join(" + ")} = <b className="text-[#0B1020]">{maxSum}</b></>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {editable && open && d.rows.length > 12 && <Button size="sm" kind="success" icon={CheckCircle2} busy={busy === "submit"} onClick={complete}>Mark complete</Button>}
          {editable && <SaveBadge state={dirty ? (state === "saving" ? "saving" : badCells ? "error" : "idle") : state} />}
          {prev && <Button size="sm" kind="outline" icon={ChevronLeft} onClick={prev} aria-label="Previous subject" />}
          {next && <Button size="sm" kind="outline" onClick={next} aria-label="Next subject"><ChevronRight className="h-4 w-4" /></Button>}
        </div>
      </div>

      {/* state notices */}
      <div className="space-y-2 px-5 pt-4 empty:hidden">
        {sh.status === "Returned" && sh.note && <Notice tone="warn"><b>Sent back for correction:</b> {sh.note}</Notice>}
        {sh.status === "Submitted" && <Notice tone={ctx.admin ? "info" : "lock"} icon={Clock}>Marked complete by {sh.submitted_by || "the teacher"} on {fmtDate(sh.submitted_at)}. {ctx.admin ? "As an administrator you can still correct any mark or comment, then approve or send it back." : "It is locked while your coordinator checks it."}</Notice>}
        {sh.status === "Approved" && <Notice tone="ok">Approved by {sh.approved_by} on {fmtDate(sh.approved_at)}. {ctx.admin ? "You can still correct marks and comments as an administrator — calculate again afterwards so report cards pick up the change." : "These marks are final. Ask your coordinator if something must change."}</Notice>}
        {editable && open && !isGeneral && <Notice>Type each mark. Type <b>ABS</b> if the learner was absent or <b>EX</b> if exempt. Press <b>Enter</b> to go down the column. Everything saves on its own.</Notice>}
      </div>

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8090AE]" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a learner" aria-label="Find a learner"
            className="h-10 w-full rounded-xl border border-[#D5DCEA] bg-white pl-9 pr-3 text-[13.5px] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]" />
        </div>
        <button onClick={() => setOnlyMissing(v => !v)} className={cn("h-10 rounded-xl border px-3.5 text-[13px] font-semibold transition-colors", onlyMissing ? "border-amber-300 bg-amber-50 text-amber-800" : "border-[#D5DCEA] bg-white text-[#3D4A6B] hover:bg-[#F7F9FD]")}>
          {onlyMissing ? "Showing empty only" : `Show empty only${missing ? ` (${missing})` : ""}`}
        </button>
        {!isGeneral && textCols.length > 0 && <button onClick={() => setShowComments(v => !v)} className={cn("h-10 rounded-xl border px-3.5 text-[13px] font-semibold transition-colors", showComments ? "border-[#0E1A3F] bg-[#F1F4FB] text-[#0E1A3F]" : "border-[#D5DCEA] bg-white text-[#3D4A6B] hover:bg-[#F7F9FD]")}>
          {showComments ? "Hide comments" : "Add comments"}
        </button>}
        {editable && open && !isGeneral && <Button size="sm" kind="outline" icon={ScanLine} onClick={() => setOcrOpen(true)}>Scan &amp; read marks</Button>}
        <Button size="sm" kind="ghost" icon={Columns3} onClick={() => setLayoutOpen(true)}>My layout</Button>
        <span className="ml-auto text-[12.5px] text-[#6B7790]">{d.rows.length} learners{missing ? ` · ${missing} empty` : " · all filled"}</span>
      </div>

      {/* grid */}
      <div className="lx-scroll overflow-x-auto border-t border-[#EEF1F7]">
        <table className="w-full min-w-[560px] border-collapse text-[13.5px]">
          <thead>
            <tr className="bg-[#F7F9FD] text-left text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">
              <th className="sticky left-0 z-10 bg-[#F7F9FD] px-5 py-3">Learner</th>
              {markCols.map(c => <th key={c.key} className="px-2 py-3 text-center" title={label(c) !== c.label ? `School name: ${c.label}` : undefined}>{label(c)}{c.type === "score" && <span className="block text-[10.5px] font-semibold normal-case tracking-normal text-[#8090AE]">out of {c.max}</span>}</th>)}
              {!isGeneral && <th className="px-3 py-3 text-center">Total<span className="block text-[10.5px] font-semibold normal-case tracking-normal text-[#8090AE]">out of {maxSum}</span></th>}
              {!isGeneral && <th className="px-3 py-3 text-center">Grade</th>}
              {shownText.map(c => <th key={c.key} className="min-w-[240px] px-2 py-3">{label(c)}</th>)}
              {privCols.map(p => <th key={p.key} className="min-w-[140px] bg-violet-50/70 px-2 py-3 text-violet-800" title="Private — only you see this column">{p.label}<span className="block text-[10.5px] font-semibold normal-case tracking-normal">private</span></th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r: any, ri: number) => {
              const tot = totalOf(r.id); const pct = maxSum ? (tot.t / maxSum) * 100 : 0; const g = !isGeneral && tot.all && tot.any ? gradeFor(pct) : null;
              return (
                <tr key={r.id} className="border-t border-[#F0F2F7] hover:bg-[#FAFBFE]">
                  <td className={cn("sticky left-0 z-[1] bg-white px-5", layout.dense ? "py-1" : "py-2")}>
                    <div className="flex items-center gap-2.5">{layout.showRoll && r.roll_no != null && <span className="w-6 shrink-0 text-right text-[11.5px] font-bold tabular-nums text-[#5B677E]">{r.roll_no}</span>}{!layout.dense && <Avatar name={r.name} />}<div className="min-w-0"><div className="truncate font-semibold text-[#0B1020]">{r.name}</div>{!layout.dense && <div className="text-[11.5px] text-[#8090AE]">{r.admission_no}</div>}</div></div>
                  </td>
                  {markCols.map((c, ci) => {
                    const v = val(r.id, c.key); const err = cellErr(c, v); const changed = edits[r.id]?.[c.key] !== undefined;
                    return (
                      <td key={c.key} className="px-2 py-2 text-center">
                        {c.type === "rating" ? (
                          <select disabled={!editable} value={v} onChange={e => setVal(r.id, c.key, e.target.value)} aria-label={`${c.label} for ${r.name}`} data-mk={`${ri}-${ci}`} onKeyDown={e => move(e, ri, ci)}
                            className="h-10 w-full min-w-[84px] rounded-lg border border-[#D5DCEA] bg-white px-2 text-[13px] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF] disabled:bg-[#FAFBFD]">
                            <option value="">—</option>{(c.options || []).map((o: string) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : (
                          <input disabled={!editable} value={v} inputMode="decimal" onChange={e => setVal(r.id, c.key, e.target.value)} onKeyDown={e => move(e, ri, ci)} data-mk={`${ri}-${ci}`}
                            aria-label={`${c.label} for ${r.name}`} aria-invalid={!!err} title={err || undefined} placeholder="—"
                            className={cn("h-10 w-[76px] rounded-lg border text-center text-[14px] font-semibold tabular-nums transition-colors focus:outline-none focus:ring-2 disabled:border-transparent disabled:bg-transparent disabled:text-[#3D4A6B]",
                              err ? "border-red-400 bg-red-50 text-red-700 focus:ring-red-100" : changed ? "border-[#C8A24A] bg-[#FFFCF3] text-[#0B1020] focus:ring-[#F3E6C4]" : "border-[#D5DCEA] bg-white text-[#0B1020] focus:border-[#2F57E4] focus:ring-[#E0E7FF]")} />
                        )}
                        {err && <div className="mt-0.5 text-[10.5px] font-semibold text-red-600">{err}</div>}
                      </td>
                    );
                  })}
                  {!isGeneral && <td className={cn("px-3 py-2 text-center text-[14.5px] font-bold tabular-nums", tot.any && layout.passPct != null && pct < layout.passPct ? "bg-red-50 text-red-700" : "text-[#0B1020]")} title={tot.any && layout.passPct != null && pct < layout.passPct ? `Below ${layout.passPct}%` : undefined}>{tot.any ? +tot.t.toFixed(1) : <span className="text-slate-300">—</span>}</td>}
                  {!isGeneral && <td className="px-3 py-2 text-center">{g ? <span title={g.r} className={cn("inline-flex h-8 min-w-[40px] items-center justify-center rounded-lg px-2 text-[13px] font-bold", g.fail ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}>{g.g}</span> : <span className="text-slate-300">—</span>}</td>}
                  {shownText.map(c => {
                    const v = val(r.id, c.key); const err = cellErr(c, v);
                    return <td key={c.key} className="px-2 py-2"><input disabled={!editable} value={v} maxLength={c.limit} onChange={e => setVal(r.id, c.key, e.target.value)} placeholder={editable ? "Optional" : ""} aria-label={`${c.label} for ${r.name}`}
                      className={cn("h-10 w-full rounded-lg border px-3 text-[13px] focus:outline-none focus:ring-2 disabled:border-transparent disabled:bg-transparent", err ? "border-red-400 bg-red-50 focus:ring-red-100" : "border-[#D5DCEA] bg-white focus:border-[#2F57E4] focus:ring-[#E0E7FF]")} /></td>;
                  })}
                  {privCols.map(p => <td key={p.key} className="bg-violet-50/30 px-2 py-2">
                    <input value={notes[r.id]?.[p.key] ?? ""} onChange={e => setPrivNote(r.id, p.key, p.kind === "number" ? e.target.value.replace(/[^\d.]/g, "").slice(0, 6) : e.target.value.slice(0, 200))} inputMode={p.kind === "number" ? "decimal" : undefined}
                      aria-label={`${r.name} ${p.label} (private)`} className={cn("w-full rounded-lg border border-violet-200 bg-white px-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-violet-100", layout.dense ? "h-8" : "h-10", p.kind === "number" && "text-center tabular-nums")} /></td>)}
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={99} className="px-5 py-10 text-center text-[13.5px] text-[#6B7790]">{onlyMissing ? "Nothing is empty — every mark is in." : "No learner matches that search."}</td></tr>}
          </tbody>
        </table>
      </div>

      {/* actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF1F7] bg-[#FAFBFD] px-5 py-3.5">
        <Button size="sm" kind="ghost" icon={Download} onClick={() => rwDownload(`/sheet/${id}/xlsx`, "marks.xlsx").catch(e => toast(e.message, "err"))}>Download as Excel</Button>
        <div className="flex flex-wrap items-center gap-2">
          {editable && open && <Button kind="success" icon={CheckCircle2} busy={busy === "submit"} onClick={complete}>Mark {isGeneral ? "as" : "subject"} complete</Button>}
          {ctx.admin && sh.status === "Submitted" && <>
            <Button kind="danger" icon={Undo2} onClick={() => setSendBack(v => !v)}>Send back</Button>
            <Button kind="success" icon={ShieldCheck} busy={busy === "approve"} onClick={approve}>Approve marks</Button></>}
        </div>
      </div>
      {sendBack && (
        <div className="border-t border-amber-200 bg-amber-50/60 px-5 py-4">
          <label className="block text-[13px] font-semibold text-amber-900">What needs fixing?</label>
          <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={300} placeholder="e.g. Please re-check the exam marks for Ravi and Meera."
            className="mt-1.5 w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-amber-100" />
          <div className="mt-2 flex justify-end gap-2"><Button size="sm" kind="outline" onClick={() => setSendBack(false)}>Cancel</Button><Button size="sm" kind="danger" busy={busy === "return"} disabled={!note.trim()} onClick={doSendBack}>Send back to teacher</Button></div>
        </div>
      )}
      {ocrOpen && <OcrMarksModal sheetId={id} subject={sh.subject} learners={d.rows.map((r: any) => ({ id: r.id, name: r.name, roll_no: r.roll_no, admission_no: r.admission_no }))}
        cols={scoreCols.map(c => ({ key: c.key, label: label(c), max: c.max }))} current={val} onClose={() => setOcrOpen(false)}
        onApply={(ch) => { setEdits(e => { const n = { ...e }; for (const x of ch) n[x.student_id] = { ...(n[x.student_id] || {}), [x.key]: x.value }; return n; }); toast(`${ch.length} mark${ch.length === 1 ? "" : "s"} filled from the scan and saving now. Check the gold boxes.`, "info"); }} />}
      {layoutOpen && <LayoutModal cols={cols} layout={layout} scoreSheet={!isGeneral} onSave={saveLayout} onClose={() => setLayoutOpen(false)} />}
    </section>
  );
}

function SaveBadge({ state }: { state: "idle" | "saving" | "saved" | "error" }) {
  const m = {
    idle: { t: "Saving soon…", c: "text-[#6B7790] bg-[#F4F6FB]", I: CloudUpload },
    saving: { t: "Saving…", c: "text-[#2343B0] bg-[#EAF0FF]", I: Loader2 },
    saved: { t: "All changes saved", c: "text-emerald-700 bg-emerald-50", I: CloudCheck },
    error: { t: "Check highlighted boxes", c: "text-red-700 bg-red-50", I: AlertTriangle },
  }[state];
  return <span aria-live="polite" className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold", m.c)}><m.I className={cn("h-3.5 w-3.5", state === "saving" && "animate-spin")} />{m.t}</span>;
}

/* ───────────────────────── step 3: preview ───────────────────────── */
function StepPreview({ ctx, cls, calculated, onBack, onNext }: { ctx: Ctx; cls: any; calculated: boolean; onBack: () => void; onNext: () => void }) {
  const toast = useToast();
  const st = useRw<any>(`/students?term_id=${ctx.termId}&section_id=${cls.id}`);
  const studs: any[] = st.data?.students ?? [];
  const [sid, setSid] = React.useState<number | null>(null);
  const [url, setUrl] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => { if (studs.length && (!sid || !studs.some(s => s.id === sid))) setSid(studs[0].id); }, [studs, sid]);
  React.useEffect(() => {
    if (!sid) return; let live = true; let made: string | null = null; setLoading(true);
    rwBlobUrl(`/card?term_id=${ctx.termId}&section_id=${cls.id}&student_id=${sid}`).then(u => { made = u; if (live) setUrl(u); else URL.revokeObjectURL(u); }).catch(e => toast(e.message, "err")).finally(() => live && setLoading(false));
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [sid, ctx.termId, cls.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const i = studs.findIndex(s => s.id === sid); const cur = studs[i];
  return (
    <div className="space-y-5">
      {!calculated && <Notice tone="info" icon={Eye}>This is a <b>preview</b>. Figures marked as sample fill any gaps so you can see the layout. Real totals, grades and positions appear once results are calculated in step 4.</Notice>}
      <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
        <aside className={cn(card, "h-max overflow-hidden lg:sticky lg:top-[76px]")}>
          <div className="border-b border-[#EEF1F7] px-4 py-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#6B7790]">{cls.label}</div>
            <div className="text-[14px] font-bold text-[#0B1020]">{studs.length} report cards</div>
            {st.data?.format && <div className="mt-0.5 truncate text-[12px] text-[#5B677E]">{st.data.format.flag} {st.data.format.name}</div>}
          </div>
          <ul className="lx-scroll max-h-[560px] overflow-y-auto p-2">
            {!st.data && <li className="p-3 text-[13px] text-[#6B7790]">Loading learners…</li>}
            {studs.map(s => (
              <li key={s.id}><button onClick={() => setSid(s.id)} className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left", s.id === sid ? "bg-[#0E1A3F] text-white" : "hover:bg-[#F4F6FB]")}>
                <span className="min-w-0 flex-1"><span className={cn("block truncate text-[13px] font-semibold", s.id === sid ? "text-white" : "text-[#0B1020]")}>{s.name}</span>
                  <span className={cn("block text-[11.5px]", s.id === sid ? "text-white/65" : "text-[#6B7790]")}>{s.average != null ? `Average ${s.average}%` : "No marks yet"}{s.grade ? ` · ${s.grade}` : ""}</span></span>
                {s.position && <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-bold", s.id === sid ? "bg-white/15" : "bg-[#F1F4FB] text-[#1B2B6E]")}>{s.position}</span>}
              </button></li>
            ))}
          </ul>
        </aside>
        <section className={cn(card, "min-w-0 overflow-hidden")}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF1F7] px-5 py-3.5">
            <div className="min-w-0"><div className="truncate text-[15.5px] font-bold text-[#0B1020]">{cur?.name || "Report card"}</div><div className="text-[12.5px] text-[#5B677E]">{i >= 0 ? `Learner ${i + 1} of ${studs.length}` : "—"}</div></div>
            <div className="flex items-center gap-2">
              <Button size="sm" kind="outline" icon={ChevronLeft} disabled={i <= 0} onClick={() => setSid(studs[i - 1].id)}>Previous</Button>
              <Button size="sm" kind="outline" disabled={i < 0 || i >= studs.length - 1} onClick={() => setSid(studs[i + 1].id)}>Next<ChevronRight className="h-4 w-4" /></Button>
              {sid && <Button size="sm" kind="ghost" icon={Download} onClick={() => rwDownload(`/card?term_id=${ctx.termId}&section_id=${cls.id}&student_id=${sid}`, "report-card.pdf").catch(e => toast(e.message, "err"))}>PDF</Button>}
            </div>
          </div>
          <div className="relative bg-[#EEF1F7] p-3 sm:p-5">
            {loading && <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/50"><Loader2 className="h-6 w-6 animate-spin text-[#1B2B6E]" /></div>}
            {url ? <iframe key={url} src={url} title="Report card preview" className="h-[760px] w-full rounded-xl border border-[#D5DCEA] bg-white shadow-[0_12px_30px_-16px_rgba(14,26,63,0.4)]" />
              : <div className="flex h-[480px] items-center justify-center text-[13.5px] text-[#6B7790]">{st.data && !studs.length ? "No learners in this class." : "Preparing the card…"}</div>}
          </div>
        </section>
      </div>
      <FooterNav onBack={onBack} back="Back to marks" next="Next: calculate" onNext={onNext} />
    </div>
  );
}

/* ───────────────────────── step 4: calculate ───────────────────────── */
function StepCalculate({ ctx, cls, sheets, calc, onChanged, onBack, onNext, goMarks }: { ctx: Ctx; cls: any; sheets: any[]; calc: any; onChanged: () => void; onBack: () => void; onNext: () => void; goMarks: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const summary = useRw<any>(`/calc/summary?term_id=${ctx.termId}`);
  const students = useRw<any>(calc.data?.latest ? `/students?term_id=${ctx.termId}&section_id=${cls.id}&sample=0` : null, [calc.data?.latest?.at]);
  if (!calc.data) return <Spinner h={360} />;
  const latest = calc.data.latest; const rd = calc.data.readiness;
  const waiting = sheets.filter(s => s.status === "Submitted").length;
  const open = sheets.filter(s => s.status === "Draft" || s.status === "Returned");
  const row = summary.data?.classes?.find((c: any) => c.section_id === cls.id);
  const pos = (s: any) => parseInt(String(s.position), 10) || 9999;
  const top = (students.data?.students ?? []).filter((s: any) => s.position).sort((a: any, b: any) => pos(a) - pos(b)).slice(0, 3);
  const fresh = latest && !latest.stale;

  const approveAll = async () => { setBusy("approve"); try { const r = await rw<any>("/review/approve-all", { term_id: ctx.termId, section_id: cls.id }); toast(`${r.approved} subject${r.approved === 1 ? "" : "s"} approved.`); onChanged(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); } };
  const run = async () => {
    setBusy("calc");
    try { const r = await rw<any>("/calc", { term_id: ctx.termId, section_ids: [cls.id] }); const x = r.results?.[0];
      if (x && !x.ok) toast(x.error, "err"); else { toast(`Results calculated for ${cls.label}.`); onChanged(); summary.reload(); } }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Panel title="Before calculating" sub="Every subject must be complete and approved." icon={ClipboardList}>
          <ul className="divide-y divide-[#F0F2F7]">
            {sheets.map(s => { const st = sheetState(s); const ok = s.status === "Approved"; return (
              <li key={s.id} className="flex items-center gap-3 px-5 py-2.5">
                <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", ok ? "bg-emerald-500 text-white" : TONE[st.tone])}>{ok ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : <st.icon className="h-3.5 w-3.5" />}</span>
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[#0B1020]">{s.kind === "subject" ? s.subject : "Attendance & comments"}</span>
                <Tag tone={st.tone}>{st.label}</Tag>
              </li>); })}
          </ul>
          <div className="space-y-2 border-t border-[#EEF1F7] bg-[#FAFBFD] px-5 py-4">
            {open.length > 0 && <Notice tone="warn">{open.length} subject{open.length === 1 ? " is" : "s are"} not complete yet. <button onClick={goMarks} className="font-semibold underline underline-offset-2">Go to marks</button></Notice>}
            {waiting > 0 && (ctx.admin
              ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2.5 text-[13px] text-violet-900"><span>{waiting} complete subject{waiting === 1 ? " is" : "s are"} waiting for your approval.</span><Button size="sm" kind="success" icon={ShieldCheck} busy={busy === "approve"} onClick={approveAll}>Approve all {waiting}</Button></div>
              : <Notice tone="lock" icon={Clock}>{waiting} subject{waiting === 1 ? " is" : "s are"} waiting for your coordinator's approval.</Notice>)}
            {rd.ready && <Notice tone="ok">Everything is approved. Ready to calculate.</Notice>}
          </div>
        </Panel>

        <Panel title="Calculate results" sub="Works out totals, averages, grades and class positions." icon={Calculator}>
          <div className="space-y-4 p-5">
            {latest ? (
              <div className={cn("rounded-2xl border p-4", fresh ? "border-emerald-200 bg-emerald-50/60" : "border-amber-200 bg-amber-50/60")}>
                <div className={cn("flex items-center gap-2 text-[13.5px] font-bold", fresh ? "text-emerald-800" : "text-amber-800")}>{fresh ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}{fresh ? "Results are up to date" : "Marks changed after the last calculation"}</div>
                <div className="mt-0.5 text-[12.5px] text-[#5B677E]">Last calculated {fmtDate(latest.at)}{latest.by ? ` by ${latest.by}` : ""} · {latest.students} learners</div>
              </div>
            ) : <Notice tone="lock" icon={Calculator}>Not calculated yet for this term.</Notice>}
            {row?.calc && <div className="grid grid-cols-2 gap-3">
              <Metric label="Class average" value={row.calc.class_average != null ? `${row.calc.class_average}%` : "—"} />
              <Metric label="Pass rate" value={row.calc.pass_rate != null ? `${row.calc.pass_rate}%` : "—"} />
            </div>}
            {top.length > 0 && <div>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#6B7790]">Top of the class</div>
              <div className="space-y-1.5">{top.map((s: any, k: number) => (
                <div key={s.id} className="flex items-center gap-3 rounded-xl border border-[#EEF1F7] px-3 py-2">
                  <span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-bold", k === 0 ? "bg-[linear-gradient(135deg,#E8CB7A,#B8913A)] text-[#1A1405]" : "bg-[#F1F4FB] text-[#1B2B6E]")}>{k === 0 ? <Trophy className="h-3.5 w-3.5" /> : parseInt(String(s.position), 10)}</span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[#0B1020]">{s.name}</span>
                  <span className="text-[13px] font-bold tabular-nums text-[#0B1020]">{s.average}%</span>{s.grade && <Tag tone="green">{s.grade}</Tag>}
                </div>))}</div>
            </div>}
            {ctx.admin
              ? <Button size="lg" className="w-full" kind={fresh ? "outline" : "gold"} icon={Calculator} busy={busy === "calc"} disabled={!rd.ready} onClick={run}>{latest ? "Calculate again" : "Calculate results"}</Button>
              : <Notice tone="lock">Your coordinator calculates results once every subject is approved.</Notice>}
            {ctx.admin && !rd.ready && <p className="text-center text-[12px] text-[#6B7790]">Available once every subject is approved.</p>}
          </div>
        </Panel>
      </div>
      <FooterNav onBack={onBack} back="Back to report card" next="Next: publish" onNext={onNext} nextDisabled={!fresh} hint={!fresh ? "Calculate first, then publish." : undefined} />
    </div>
  );
}
function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-2xl border border-[#EEF1F7] bg-[#FAFBFD] px-4 py-3"><div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6B7790]">{label}</div><div className="mt-0.5 text-[24px] font-bold tabular-nums tracking-[-0.02em] text-[#0B1020]">{value}</div></div>;
}

/* ───────────────────────── step 5: publish ───────────────────────── */
function StepPublish({ ctx, cls, arm, loading, onChanged, onBack, goCalc, onAnother }: { ctx: Ctx; cls: any; arm: any; loading: boolean; onChanged: () => void; onBack: () => void; goCalc: () => void; onAnother: () => void }) {
  const toast = useToast();
  const [confirm, setConfirm] = React.useState(false);
  const [later, setLater] = React.useState(false); const [when, setWhen] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  if (loading) return <Spinner h={320} />;
  if (!arm) return <Panel title="Publish report cards"><div className="p-5"><Notice tone="warn">This class has no report format for the term.</Notice></div></Panel>;
  const rel = arm.release; const published = rel?.status === "Published"; const scheduled = rel?.status === "Scheduled";
  const go = async () => {
    setBusy(true);
    try { const r = await rw<any>("/release", { term_id: ctx.termId, section_ids: [cls.id], schedule_for: later && when ? when : undefined }); const x = r.results?.[0];
      if (x && !x.ok) toast(x.error, "err"); else { toast(x?.scheduled ? `Scheduled for ${fmtDate(x.scheduled)}.` : `${x?.cards ?? ""} report cards published to parents.`); setConfirm(false); onChanged(); } }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };
  const PLAIN: Record<string, string> = { sheets: "All subjects approved", calc: "Results calculated and up to date", pdfs: "Report cards ready", fit: "Each card fits on one A4 page", stats: "Class statistics recorded" };
  return (
    <div className="space-y-5">
      {published ? (
        <div className="relative overflow-hidden rounded-[24px] border border-emerald-200 bg-[linear-gradient(135deg,#ECFDF5,#F7FFFB)] p-6">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-[0_10px_24px_-10px_rgba(16,185,129,0.8)]"><CheckIcon className="h-7 w-7" strokeWidth={3} /></span>
            <div className="min-w-0 flex-1"><h2 className="text-[20px] font-bold tracking-[-0.02em] text-emerald-900">{cls.label} report cards are published</h2>
              <p className="text-[13.5px] text-emerald-800/80">{arm.published} cards released {fmtDate(rel.published_at)}{rel.by ? ` by ${rel.by}` : ""}. Parents can see them in the parent portal{rel.delivery?.email_sent ? ` and ${rel.delivery.email_sent} were emailed` : ""}.</p></div>
            <div className="flex flex-wrap gap-2">
              {ctx.admin && <Button kind="outline" icon={Printer} onClick={() => ctx.go("print")}>Print all cards</Button>}
              <Button icon={GraduationCap} onClick={onAnother}>Do another class</Button>
            </div>
          </div>
        </div>
      ) : scheduled ? <Notice tone="info" icon={CalendarClock}>Publishing is scheduled for <b>{fmtDate(rel.scheduled_for)}</b>. {ctx.admin && <>To change it, open <button onClick={() => ctx.go("publish")} className="font-semibold underline underline-offset-2">Advanced tools → Release desk</button>.</>}</Notice> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Final checks" sub="All must be green to publish." icon={ShieldCheck}>
          <ul className="divide-y divide-[#F0F2F7]">
            {arm.checks.map((c: any) => (
              <li key={c.key} className="flex items-start gap-3 px-5 py-3">
                <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full", c.ok ? "bg-emerald-500 text-white" : "bg-amber-100 text-amber-700")}>{c.ok ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : <AlertTriangle className="h-3.5 w-3.5" />}</span>
                <span className="min-w-0"><span className="block text-[13.5px] font-semibold text-[#0B1020]">{PLAIN[c.key] || c.label}</span>{(!c.ok || c.key === "pdfs") && <span className="block text-[12.5px] text-[#5B677E]">{c.detail}</span>}</span>
              </li>))}
          </ul>
          {arm.outstanding?.length > 0 && <div className="border-t border-[#EEF1F7] bg-[#FAFBFD] px-5 py-3.5"><div className="mb-1.5 text-[12px] font-bold text-[#3D4A6B]">Good to know (won't stop publishing)</div>
            <ul className="space-y-1 text-[12.5px] text-[#5B677E]">{arm.outstanding.map((o: string, k: number) => <li key={k}>• {o}</li>)}</ul></div>}
        </Panel>

        <Panel title={published ? "Publish again" : "Send report cards to parents"} sub={published ? "Use this if marks were corrected and recalculated." : "Parents see the cards in their portal and get an email where one is on file."} icon={Send}>
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-3 gap-3">
              <Metric label="Learners" value={arm.students} />
              <Metric label="Published" value={arm.published} />
              <Metric label="On hold" value={arm.held} />
            </div>
            {!arm.eligible && <Notice tone="warn">Not ready yet — fix the checks on the left first. <button onClick={goCalc} className="font-semibold underline underline-offset-2">Go to calculate</button></Notice>}
            {ctx.admin ? (!confirm ? (
              <Button size="lg" kind="gold" className="w-full" icon={Send} disabled={!arm.eligible} onClick={() => setConfirm(true)}>{published ? "Publish updated cards" : "Publish report cards"}</Button>
            ) : (
              <div className="rounded-2xl border border-[#E4D3A3] bg-[#FFFCF3] p-4">
                <div className="flex items-start justify-between gap-2"><div className="text-[14px] font-bold text-[#0B1020]">Publish {cls.label} report cards?</div><button onClick={() => setConfirm(false)} aria-label="Cancel" className="rounded-md p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button></div>
                <p className="mt-1 text-[13px] text-[#5B677E]">{arm.students - arm.held} parents will be able to see their child's card. This can't be quietly undone.</p>
                <label className="mt-3 flex items-center gap-2 text-[13px] font-semibold text-[#3D4A6B]"><input type="checkbox" checked={later} onChange={e => setLater(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />Publish later at a set time</label>
                {later && <input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} aria-label="Publish at"
                  className="mt-2 h-10 w-full rounded-xl border border-[#D5DCEA] bg-white px-3 text-[13.5px] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]" />}
                <div className="mt-3 flex justify-end gap-2"><Button kind="outline" onClick={() => setConfirm(false)}>Cancel</Button><Button kind="gold" icon={later ? CalendarClock : Send} busy={busy} disabled={later && !when} onClick={go}>{later ? "Schedule" : "Yes, publish now"}</Button></div>
              </div>
            )) : <Notice tone="lock">Your coordinator publishes report cards once results are calculated.</Notice>}
          </div>
        </Panel>
      </div>
      <FooterNav onBack={onBack} back="Back to calculate" />
    </div>
  );
}
