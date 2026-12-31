"use client";
/* Results workspace — examinations, marks entry, review, calculation, promotion, publishing and
 * report cards in ONE place, for any country's format (India CBSE/ICSE/State, Nigeria WAEC/Primary,
 * Ghana, Kenya, UK, US, or the school's own). Pick the country and the format once, enter marks,
 * and every later step (review → calculate → publish → print) follows on the same screen. */
import * as React from "react";
import {
  Settings2, PencilLine, ClipboardCheck, Calculator, TrendingUp, SlidersHorizontal, PenTool, Send, Table2, Eye, BarChart3,
  LayoutTemplate, Printer, RotateCcw, ArrowRight, ChevronRight, RefreshCw, Download, Upload, History, Save, Undo2, Users,
  CheckCircle2, Plus, Trash2, Search, ScanLine, Columns3, Globe2, Check as CheckIcon, X, AlertTriangle, Lock, CalendarDays, Wand2, FileSpreadsheet, Sparkles,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { Modal, Hero } from "@/components/school/shared";
import { cn } from "@/lib/utils";
import { rw, useRw, rwDownload, fileToBase64, ToastHost, useToast, Card, Stat, Pill, Btn, Sel, inp, Progress, Avatar, fmtDate } from "./rw-ui";
import { TemplatePreviewModal, CountryApplyModal } from "./rw-template-preview";
import { ClassResults } from "./results-simple";
import { OcrMarksModal, LayoutModal, useLayout, useNotes, orderCols } from "./marks-tools";
import { CalculateView, BroadsheetView, PromotionsView, SettingsView, ReleaseView, PrintView, PreviewView, AnalyticsView, CorrectionsView } from "./results-workspace-tools";

export type View = "home" | "tools" | "setup" | "entry" | "sheet" | "review" | "calculate" | "promotions" | "settings" | "publish" | "broadsheet" | "preview" | "analytics" | "print" | "corrections";
export type Ctx = {
  meta: any; reloadMeta: () => void; termId: number; setTermId: (id: number) => void; classId: number | null; setClassId: (id: number | null) => void;
  go: (v: View, extra?: { sheetId?: number; classId?: number; anchor?: string }) => void; admin: boolean; sheetId: number | null; anchor?: string;
};
const TITLES: Record<View, [string, string]> = {
  home: ["Class results", "Choose a class, enter marks, check the report card, calculate and publish."],
  tools: ["Advanced tools", "Formats, broadsheets, print runs, promotions, analytics and corrections for the whole school."],
  setup: ["Scoring setup", "Choose the country and format, adjust the parts and grades, and assign classes."],
  entry: ["Score entry", "Open a class, pick a sheet and enter marks — or download, fill and import Excel."],
  sheet: ["Score sheet", ""],
  review: ["Review sheets", "Approve submitted marks or return them to the teacher with a correction note."],
  calculate: ["Calculate term results", "Validate the class, resolve gaps, then generate totals, grades and positions."],
  promotions: ["Promotion decisions", "Confirm or override the recommendation for each learner."],
  settings: ["Results settings & signatures", "Access, delivery, signatures and reporting rules for future publications."],
  publish: ["Release desk", "Resolve release blockers, then publish report cards now or schedule them."],
  broadsheet: ["Class broadsheet", "Positions, totals and subject performance before preparing report cards."],
  preview: ["Report cards", "Pick a grade and section to see every learner's card in the school's country format."],
  analytics: ["Performance analytics", "Class, subject and grade trends across the term."],
  print: ["Print centre", "Prepare merged class PDFs or a ZIP of individual report cards."],
  corrections: ["Correct published results", "Reopen an approved sheet with a reason, recalculate and republish."],
};

export function ResultsWorkspace({ params }: { params?: any }) {
  return <ToastHost><Workspace params={params} /></ToastHost>;
}

function Workspace({ params }: { params?: any }) {
  const saved = React.useMemo(() => { try { return JSON.parse(localStorage.getItem("rw_ctx") || "{}"); } catch { return {}; } }, []);
  const [termId, setTermId] = React.useState<number>(saved.termId || 0);
  const [classId, setClassId] = React.useState<number | null>(saved.classId || null);
  const [view, setView] = React.useState<View>((params?.view as View) || "home");
  const [sheetId, setSheetId] = React.useState<number | null>(params?.sheet ? Number(params.sheet) : null);
  const [anchor, setAnchor] = React.useState<string | undefined>();
  const meta = useRw<any>(`/meta${termId ? `?term_id=${termId}` : ""}`);
  React.useEffect(() => { if (meta.data?.term && !termId) setTermId(meta.data.term.id); }, [meta.data, termId]);
  React.useEffect(() => { localStorage.setItem("rw_ctx", JSON.stringify({ termId, classId })); }, [termId, classId]);
  React.useEffect(() => { // first visible class by default
    const cls = meta.data?.classes ?? [];
    if (cls.length && (!classId || !cls.some((c: any) => c.id === classId))) setClassId((cls.find((c: any) => c.scheme_id) ?? cls[0]).id);
  }, [meta.data, classId]);
  const topRef = React.useRef<HTMLDivElement>(null);
  const go: Ctx["go"] = (v, extra) => {
    if (extra?.classId) setClassId(extra.classId);
    if (extra?.sheetId) setSheetId(extra.sheetId);
    setAnchor(extra?.anchor); setView(v);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  if (meta.error && !meta.data) return <Card title="Results workspace could not load" sub={meta.error}><Btn onClick={meta.reload} icon={RefreshCw}>Try again</Btn></Card>;
  if (!meta.data || !termId) return <div className="space-y-3"><div className="h-28 animate-pulse rounded-2xl bg-slate-100" /><div className="h-64 animate-pulse rounded-2xl bg-slate-100" /></div>;
  const ctx: Ctx = { meta: meta.data, reloadMeta: meta.reload, termId, setTermId, classId, setClassId, go, admin: !!meta.data.user?.admin, sheetId, anchor };
  return (
    <div ref={topRef} className="scroll-mt-4 space-y-4">
      {view === "home" ? <ClassResults ctx={ctx} /> : <>
      <Header ctx={ctx} view={view} />
      <StepNav ctx={ctx} view={view} />
      {view === "tools" && <Home ctx={ctx} />}
      {view === "setup" && <Setup ctx={ctx} />}
      {view === "entry" && <Entry ctx={ctx} />}
      {view === "sheet" && sheetId && <SheetEditor ctx={ctx} id={sheetId} />}
      {view === "review" && <Review ctx={ctx} />}
      {view === "calculate" && <CalculateView ctx={ctx} />}
      {view === "promotions" && <PromotionsView ctx={ctx} />}
      {view === "settings" && <SettingsView ctx={ctx} />}
      {view === "publish" && <ReleaseView ctx={ctx} />}
      {view === "broadsheet" && <BroadsheetView ctx={ctx} />}
      {view === "preview" && <PreviewView ctx={ctx} />}
      {view === "analytics" && <AnalyticsView ctx={ctx} />}
      {view === "print" && <PrintView ctx={ctx} />}
      {view === "corrections" && <CorrectionsView ctx={ctx} />}
      </>}
    </div>
  );
}

/* ───────────────────────── header: country, format, session, term ───────────────────────── */
function Header({ ctx, view }: { ctx: Ctx; view: View }) {
  const { meta } = ctx;
  const term = meta.terms.find((t: any) => t.id === ctx.termId) || meta.term;
  const [pending, setPending] = React.useState<string | null>(null);
  const setCountry = (code: string) => { if (code !== meta.profile.country) setPending(code); };
  const [title, sub] = TITLES[view];
  const chip = "flex h-9 items-center gap-2 rounded-xl border border-[#C9D1E6] bg-white/80 px-3 text-[12.5px] font-semibold text-[#0B1020] shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
  const lab = "text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]";
  return (
    <>
    <Hero icon={ClipboardCheck} title={title}
      subtitle={<span className="flex flex-wrap items-center gap-1.5">
        <button onClick={() => ctx.go("home")} className="font-semibold text-[#1B2B6E] hover:underline">Class results</button>
        {view !== "tools" && <><ChevronRight className="h-3 w-3" /><button onClick={() => ctx.go("tools")} className="font-semibold text-[#1B2B6E] hover:underline">Advanced tools</button></>}
        {sub && <><span className="text-[#94A3B8]">·</span><span>{sub}</span></>}
      </span>}>
      <div className="flex flex-wrap items-center gap-2">
        <label className={chip}>
          <span className={lab}>Country format</span>
          <select disabled={!ctx.admin} value={meta.profile.country} onChange={e => setCountry(e.target.value)} aria-label="Country format" className="bg-transparent font-semibold focus:outline-none disabled:opacity-80">
            {meta.countries.map((c: any) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
          </select>
        </label>
        <label className={chip}>
          <span className={lab}>Session · Term</span>
          <select value={ctx.termId} onChange={e => ctx.setTermId(Number(e.target.value))} aria-label="Term" className="max-w-[230px] bg-transparent font-semibold focus:outline-none">
            {meta.terms.map((t: any) => <option key={t.id} value={t.id}>{t.session} · {t.name}{t.is_current ? " (current)" : ""}</option>)}
          </select>
        </label>
        {term && <span className="text-[12px] text-[#64748B]">{fmtDate(term.starts)} – {fmtDate(term.ends)}</span>}
      </div>
    </Hero>
      {pending && <CountryApplyModal meta={meta} code={pending} termId={ctx.termId} onClose={() => setPending(null)} onDone={() => { setPending(null); ctx.reloadMeta(); ctx.go("preview"); }} />}
    </>
  );
}

const STEPS: { v: View; n: string; label: string; icon: any }[] = [
  { v: "setup", n: "1", label: "Set up", icon: Settings2 }, { v: "entry", n: "2", label: "Enter", icon: PencilLine }, { v: "review", n: "3", label: "Review", icon: ClipboardCheck },
  { v: "calculate", n: "4", label: "Calculate", icon: Calculator }, { v: "publish", n: "5", label: "Publish", icon: Send },
];
const TOOLS: { v: View; label: string; icon: any }[] = [
  { v: "broadsheet", label: "Broadsheet", icon: Table2 }, { v: "preview", label: "Report cards", icon: Eye }, { v: "print", label: "Print centre", icon: Printer },
  { v: "promotions", label: "Promotions", icon: TrendingUp }, { v: "analytics", label: "Analytics", icon: BarChart3 }, { v: "settings", label: "Settings", icon: SlidersHorizontal },
];
function StepNav({ ctx, view }: { ctx: Ctx; view: View }) {
  const active = view === "sheet" ? "entry" : view;
  return (
    <nav aria-label="Results steps" className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#E2E6EF] bg-white/95 px-2 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur">
      <button onClick={() => ctx.go("home")} className="flex items-center gap-1 rounded-lg bg-[#0E1A3F] px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#1B2B6E]"><ChevronRight className="h-3.5 w-3.5 rotate-180" />Class results</button>
      <button onClick={() => ctx.go("tools")} className={cn("rounded-lg px-3 py-1.5 text-[12.5px] font-semibold", active === "tools" ? "bg-[#1B2B6E] text-white" : "text-[#3D4A6B] hover:bg-[#EEF2FF]")}>Overview</button>
      <span className="mx-0.5 h-5 w-px bg-[#E2E6EF]" />
      {STEPS.map((s, i) => (
        <React.Fragment key={s.v}>
          <button onClick={() => ctx.go(s.v)} className={cn("flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold transition-colors", active === s.v ? "bg-[#1B2B6E] text-white" : "text-[#3D4A6B] hover:bg-[#EEF2FF]")}>
            <span className={cn("flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-bold", active === s.v ? "bg-white/20" : "bg-[#EEF2FF] text-[#263FA8]")}>{s.n}</span>{s.label}
          </button>
          {i < STEPS.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
        </React.Fragment>
      ))}
      <span className="mx-0.5 hidden h-5 w-px bg-[#E2E6EF] md:block" />
      <div className="flex flex-wrap items-center gap-1 md:ml-auto">
        {TOOLS.map(t => (
          <button key={t.v} onClick={() => ctx.go(t.v)} title={t.label} className={cn("flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold", active === t.v ? "bg-[#EEF2FF] text-[#263FA8]" : "text-[#5B677E] hover:bg-[#F3F5FA] hover:text-[#172B55]")}>
            <t.icon className="h-3.5 w-3.5" />{t.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

/* ───────────────────────── home ───────────────────────── */
function Home({ ctx }: { ctx: Ctx }) {
  const ov = useRw<any>(`/overview?term_id=${ctx.termId}`);
  const d = ov.data; const app = useApp();
  if (!d) return <div className="h-80 animate-pulse rounded-2xl bg-slate-100" />;
  const steps = [
    { n: 1, t: "Set up", d: "Scoring rules", v: "setup" as View, done: d.setup.assigned >= d.setup.classes && d.setup.scheme_active, info: `${d.setup.assigned}/${d.setup.classes} classes assigned` },
    { n: 2, t: "Enter", d: "Teacher score sheets", v: "entry" as View, done: d.sheets.total > 0 && d.sheets.draft + d.sheets.returned === 0, info: `${d.sheets.draft + d.sheets.returned} sheets still in draft` },
    { n: 3, t: "Review", d: "Approve submitted marks", v: "review" as View, done: d.sheets.total > 0 && d.sheets.approved === d.sheets.total, info: `${d.sheets.submitted} waiting for review` },
    { n: 4, t: "Calculate", d: "Totals, grades, positions", v: "calculate" as View, done: d.calc.calculated >= d.calc.classes && d.calc.stale === 0 && d.calc.classes > 0, info: `${d.calc.calculated}/${d.calc.classes} classes calculated${d.calc.stale ? ` · ${d.calc.stale} stale` : ""}` },
    { n: 5, t: "Publish", d: "Cards and broadsheets", v: "publish" as View, done: d.release.classes >= d.calc.classes && d.calc.classes > 0, info: `${d.release.classes} classes released · ${d.release.cards} cards` },
  ];
  const cur = steps.find(s => !s.done) ?? steps[4];
  const country = ctx.meta.country;
  const workflow = [
    { n: "01", t: "Scoring setup", d: "Country, format, parts and grades used this term.", cta: "Assign classes to a scheme", v: "setup" as View, icon: Settings2, stat: `${d.setup.schemes} schemes · ${d.setup.assigned} classes` },
    { n: "02", t: "Score entry", d: "Enter marks for the classes and subjects assigned to you.", cta: "Open score entry", v: "entry" as View, icon: PencilLine, stat: `${d.sheets.draft} draft · ${d.sheets.returned} returned` },
    { n: "03", t: "Review sheets", d: "Verify submitted marks and return sheets that need correction.", cta: "Review sheets", v: "review" as View, icon: ClipboardCheck, stat: `${d.sheets.submitted} waiting · ${d.sheets.approved} approved`, hot: d.sheets.submitted > 0 },
    { n: "04", t: "Calculate results", d: "Process scores into totals, grades and class positions.", cta: "Calculate results", v: "calculate" as View, icon: Calculator, stat: `${d.calc.calculated} calculated${d.calc.stale ? ` · ${d.calc.stale} stale` : ""}` },
    { n: "05", t: "Promotion decisions", d: "Confirm or override final-term recommendations before moving learners.", cta: "Review promotions", v: "promotions" as View, icon: TrendingUp, stat: `${d.promotions} decisions recorded` },
    { n: "06", t: "Custom data & objectives", d: "Report fields: skills, ratings, comments and competency objectives.", cta: "Configure result data", v: "setup" as View, anchor: "fields", icon: Sparkles, stat: "Per scheme" },
    { n: "07", t: "Settings & signatures", d: "Publishing policies, communication, signatures and analytics rules.", cta: "Open publishing settings", v: "settings" as View, icon: PenTool, stat: "Access · delivery · signers" },
    { n: "08", t: "Publish report cards", d: "Generate and publish report cards for completed results.", cta: "Publish report cards", v: "publish" as View, icon: Send, stat: `${d.release.cards} cards published${d.release.scheduled ? ` · ${d.release.scheduled} scheduled` : ""}` },
  ];
  const tools = [
    { t: "Broadsheet", d: "Every learner, every subject, positions and totals in one table.", v: "broadsheet" as View, icon: Table2, cta: "Open broadsheet" },
    { t: "Preview report cards", d: "Pick a grade and section to see each learner's card in this term's format.", v: "preview" as View, icon: Eye, cta: "Open preview" },
    { t: "Performance analytics", d: "Subject trends, class comparison and grade distribution.", v: "analytics" as View, icon: BarChart3, cta: "Open analytics" },
    { t: "Report-card templates", d: `Browse and preview formats for ${country.flag} ${country.name} and other countries before using one.`, v: "setup" as View, anchor: "formats", icon: LayoutTemplate, cta: "Browse & preview templates" },
    { t: "Print centre", d: "Merged class PDFs or a ZIP of individual report cards.", v: "print" as View, icon: Printer, cta: "Prepare print files" },
    { t: "Correct published results", d: "Reopen an approved sheet with a reason and republish.", v: "corrections" as View, icon: RotateCcw, cta: "Open corrections" },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Card eyebrow="Term path" title="Where this term is now" sub={`${d.term.session} · ${d.term.name} · format ${country.flag} ${country.name}`}
          actions={<span className="rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[12px] font-bold text-[#263FA8]">Step {cur.n} of 5</span>}>
          <div className="flex items-center gap-4">
            <Ring pct={d.readiness} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-[#172B55]">Term readiness {d.readiness}%</div>
              <div className="mt-0.5 text-[12.5px] text-[#5B677E]">Next: <b className="text-[#172B55]">{cur.t}</b> — {cur.info}.</div>
              <Btn className="mt-2" size="sm" onClick={() => ctx.go(cur.v)} icon={ArrowRight}>Continue with {cur.t.toLowerCase()}</Btn>
            </div>
          </div>
          <ol className="mt-4 grid gap-2 sm:grid-cols-5">
            {steps.map(s => (
              <li key={s.n}>
                <button onClick={() => ctx.go(s.v)} className={cn("w-full rounded-xl border px-3 py-2.5 text-left transition-all hover:-translate-y-px hover:shadow-md",
                  s.done ? "border-emerald-200 bg-emerald-50/60" : s === cur ? "border-[#263FA8] bg-[#EEF2FF] ring-2 ring-[#E0E7FF]" : "border-[#E6EAF2] bg-white")}>
                  <div className="flex items-center gap-1.5">
                    <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold", s.done ? "bg-emerald-600 text-white" : s === cur ? "bg-[#263FA8] text-white" : "bg-slate-200 text-slate-600")}>{s.done ? <CheckIcon className="h-3 w-3" /> : s.n}</span>
                    <span className="text-[13px] font-bold text-[#172B55]">{s.t}</span>
                  </div>
                  <div className="mt-1 text-[11.5px] leading-snug text-[#5B677E]">{s.d}</div>
                  <div className="mt-1 line-clamp-2 text-[11px] font-semibold text-[#3D4A6B]">{s.info}</div>
                </button>
              </li>
            ))}
          </ol>
        </Card>
        <Card eyebrow="Scoring conditions" title="Setup health" sub="What the term needs before teachers enter marks."
          actions={<Btn size="sm" kind="outline" onClick={() => ctx.go("setup")}>Manage schemes</Btn>}>
          <ul className="space-y-2 text-[12.5px]">
            {[
              [d.setup.scheme_active, `${d.setup.schemes} scoring scheme${d.setup.schemes === 1 ? "" : "s"} active`],
              [d.setup.assigned >= d.setup.classes, `${d.setup.assigned} of ${d.setup.classes} classes assigned to a scheme`],
              [!!d.term.days_opened, d.term.days_opened ? `${d.term.days_opened} days school opened · next term ${fmtDate(d.term.next_begins)}` : "Days school opened not set"],
              [d.sheets.returned === 0, d.sheets.returned ? `${d.sheets.returned} sheets returned for correction` : "No sheets waiting on corrections"],
              [d.calc.stale === 0, d.calc.stale ? `${d.calc.stale} class results are stale — recalculate` : "Calculated results are current"],
            ].map(([ok, t], i) => (
              <li key={i} className="flex items-start gap-2"><span className={cn("mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full", ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{ok ? <CheckIcon className="h-3 w-3" /> : <AlertTriangle className="h-2.5 w-2.5" />}</span><span className="text-[#3D4A6B]">{t as string}</span></li>
            ))}
          </ul>
        </Card>
      </div>

      <section>
        <SectionTitle title="Term workflow" sub="Move results from setup to release — every step is on this page." count="8 core steps" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {workflow.map(w => (
            <button key={w.n} onClick={() => ctx.go(w.v, { anchor: (w as any).anchor })}
              className={cn("group relative flex min-h-[168px] flex-col overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-[0_12px_26px_rgba(27,43,110,0.12)]", (w as any).hot ? "border-[#263FA8]/40" : "border-[#E2E6EF]")}>
              <span className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-gradient-to-br from-[#EEF2FF] to-white" />
              <div className="relative flex w-full items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#263FA8] transition-colors group-hover:bg-[#1B2B6E] group-hover:text-white"><w.icon className="h-[18px] w-[18px]" /></span>
                <span className="rounded-full border border-[#E2E6EF] bg-white px-2 py-0.5 text-[10.5px] font-bold text-[#5B677E]">{w.n}</span>
              </div>
              <div className="relative mt-3 text-[14px] font-bold text-[#0B1020]">{w.t}</div>
              <div className="relative mt-1 text-[12.5px] leading-snug text-[#5B677E]">{w.d}</div>
              <div className="relative mt-auto pt-3">
                <div className={cn("mb-1.5 text-[11.5px] font-semibold", (w as any).hot ? "text-[#263FA8]" : "text-[#3D4A6B]")}>{w.stat}</div>
                <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#1B2B6E] group-hover:gap-2">{w.cta}<ArrowRight className="h-3 w-3" /></span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle title="Supporting tools" sub="Inspect, design and correct." count="6 tools" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tools.map(t => (
            <button key={t.t} onClick={() => ctx.go(t.v, { anchor: (t as any).anchor })} className="group flex items-start gap-3 rounded-2xl border border-[#E2E6EF] bg-white p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(27,43,110,0.10)]">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3F5FA] text-[#1B2B6E] group-hover:bg-[#1B2B6E] group-hover:text-white"><t.icon className="h-[18px] w-[18px]" /></span>
              <span className="min-w-0 flex-1"><span className="flex items-center justify-between text-[14px] font-bold text-[#0B1020]">{t.t}<ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-[#1B2B6E]" /></span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-[#5B677E]">{t.d}</span></span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-[#D7DFED] bg-[#FAFBFE] px-4 py-3 text-[12.5px] text-[#5B677E]">
          <span className="font-semibold text-[#172B55]">Also for exams:</span>
          {[["Exam clearance desk", "academics", "exam-clearance"], ["Question papers", "ai", "studio"], ["Unit tests", "academics", "unit-tests"], ["Transcripts", "academics", "transcript-generator"], ["Progress reports", "academics", "progress"]].map(([l, m, v]) => (
            <button key={l} onClick={() => app.navigate(m, v)} className="rounded-full border border-[#E2E6EF] bg-white px-2.5 py-1 font-semibold text-[#263FA8] hover:border-[#B9C8EA]">{l}</button>
          ))}
        </div>
      </section>
    </div>
  );
}
function SectionTitle({ title, sub, count }: { title: string; sub?: string; count?: string }) {
  return (
    <div className="mb-2.5 flex items-end justify-between gap-3 px-0.5">
      <div className="flex items-start gap-2.5"><span className="mt-[3px] h-[18px] w-[4px] rounded-full bg-[#263FA8]" />
        <div><h2 className="text-[15px] font-bold text-[#172B55]">{title}</h2>{sub && <p className="text-[12.5px] text-[#667388]">{sub}</p>}</div></div>
      {count && <span className="rounded-full border border-[#E2E6EF] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#667388]">{count}</span>}
    </div>
  );
}
function Ring({ pct }: { pct: number }) {
  const r = 26, c = 2 * Math.PI * r;
  return (
    <svg width="68" height="68" viewBox="0 0 68 68" className="shrink-0" aria-label={`${pct}% ready`}>
      <circle cx="34" cy="34" r={r} fill="none" stroke="#E9EDF5" strokeWidth="7" />
      <circle cx="34" cy="34" r={r} fill="none" stroke="url(#rwg)" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform="rotate(-90 34 34)" />
      <defs><linearGradient id="rwg" x1="0" x2="1"><stop offset="0" stopColor="#1B2B6E" /><stop offset="1" stopColor="#2F57E4" /></linearGradient></defs>
      <text x="34" y="39" textAnchor="middle" className="fill-[#0B1020] text-[14px] font-bold">{pct}%</text>
    </svg>
  );
}

/* ───────────────────────── 1 · setup ───────────────────────── */
function Setup({ ctx }: { ctx: Ctx }) {
  const { meta } = ctx; const toast = useToast();
  const [country, setCountry] = React.useState<string>(meta.profile.country);
  const [editing, setEditing] = React.useState<any>(null);
  const [assign, setAssign] = React.useState<any>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [peek, setPeek] = React.useState<any>(null);
  const C = meta.countries.find((c: any) => c.code === country) || meta.countries[0];
  React.useEffect(() => { if (ctx.anchor) setTimeout(() => document.getElementById(`rw-${ctx.anchor}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 120); }, [ctx.anchor]);
  const useTemplate = async (t: any) => {
    setBusy(t.key);
    try { const r = await rw<any>("/schemes", { template: t.key }); toast(`“${r.scheme.name}” created. Assign it to classes below.`); ctx.reloadMeta(); setAssign(r.scheme); }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); }
  };
  const byScheme = (id: number) => meta.classes.filter((c: any) => c.scheme_id === id);
  return (
    <div className="space-y-4">
      <Card eyebrow="Country & format" title="Report-card templates" sub="Pick a country to see its formats. Press Preview to see exactly how a card looks before you use it — nothing changes until you press “Use this format”." className="scroll-mt-20">
        <div id="rw-formats" className="scroll-mt-24" />
        <div className="flex flex-wrap gap-2">
          {meta.countries.map((c: any) => (
            <button key={c.code} onClick={() => setCountry(c.code)} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-semibold transition-all",
              country === c.code ? "border-[#263FA8] bg-[#EEF2FF] text-[#1B2B6E] ring-2 ring-[#E0E7FF]" : "border-[#E2E6EF] bg-white text-[#3D4A6B] hover:border-[#B9C8EA]")}>
              <span className="text-[18px] leading-none">{c.flag}</span>{c.name}<span className="rounded-full bg-white px-1.5 text-[10.5px] text-[#5B677E]">{c.templates.length}</span>
              {meta.profile.country === c.code && <span className="rounded-full bg-emerald-100 px-1.5 text-[10px] font-bold text-emerald-700">SCHOOL</span>}
            </button>
          ))}
        </div>
        <div className="mt-3 text-[12px] text-[#5B677E]">{C.flag} {C.name}: {C.terms.length} terms a session ({C.terms.join(" · ")}) · classes are called “{C.arm.toLowerCase()}s”.</div>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {C.templates.map((t: any) => (
            <div key={t.key} className="flex flex-col rounded-2xl border border-[#E2E6EF] bg-[#FAFBFE] p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="text-[13.5px] font-bold text-[#0B1020]">{t.name}</div>
                {t.report_mode === "cumulative" && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10.5px] font-bold text-violet-700">CUMULATIVE</span>}
              </div>
              <div className="mt-1 text-[12px] leading-snug text-[#5B677E]">{t.desc}</div>
              <div className="mt-2 flex flex-wrap gap-1">{t.components.map((c: any) => <span key={c.key} className="rounded-md border border-[#D7DFED] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#172B55]">{c.label} <span className="text-[#5B677E]">/{c.max}</span></span>)}</div>
              <div className="mt-2 text-[11px] leading-snug text-[#5B677E]"><b className="text-[#3D4A6B]">Grades:</b> {t.scale.map((s: any) => `${s.g} ${s.min}+`).join(" · ")}</div>
              <div className="mt-1 text-[11px] leading-snug text-[#5B677E]"><b className="text-[#3D4A6B]">Card shows:</b> {t.traits.join(", ")}</div>
              {t.levels?.length ? <div className="mt-1.5 flex flex-wrap gap-1">{t.levels.map((l: string) => <span key={l} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">Default for {l}</span>)}</div> : null}
              <div className="mt-auto flex flex-wrap gap-2 pt-3">
                <Btn size="sm" kind="outline" icon={Eye} onClick={() => setPeek(t)}>Preview</Btn>
                {ctx.admin && <Btn size="sm" busy={busy === t.key} onClick={() => useTemplate(t)} icon={Plus}>Use this format</Btn>}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card eyebrow="Scoring schemes" title="Schemes in use" sub="Edit the parts, grades and report fields, then assign classes. Changes after a calculation mark the result stale until you recalculate."
        actions={ctx.admin && <Btn size="sm" kind="outline" icon={Plus} onClick={() => setEditing({ name: "", components: [{ key: "ca", label: "CA", max: 40 }, { key: "ex", label: "Exam", max: 60 }], scale: meta.countries[0].templates[0].scale, traits: ["Punctuality", "Neatness"], rating: ["Excellent", "Very Good", "Good", "Fair", "Poor"], report_mode: "term", country: meta.profile.country })}>Custom scheme</Btn>}>
        <div className="grid gap-3 lg:grid-cols-2">
          {meta.schemes.map((s: any) => {
            const cls = byScheme(s.id); const ct = meta.countries.find((c: any) => c.code === s.country);
            return (
              <div key={s.id} className="rounded-2xl border border-[#E2E6EF] p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><div className="text-[13.5px] font-bold text-[#0B1020]">{ct?.flag} {s.name}</div>
                    <div className="mt-0.5 text-[11.5px] text-[#5B677E]">{s.components.map((c: any) => `${c.label} ${c.max}`).join(" · ")} = {s.components.reduce((a: number, c: any) => a + c.max, 0)} · {s.report_mode === "cumulative" ? "cumulative" : "term only"}</div></div>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold", cls.length ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{cls.length} classes</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">{cls.slice(0, 14).map((c: any) => <span key={c.id} className="rounded-md bg-[#F3F5FA] px-1.5 py-0.5 text-[11px] text-[#3D4A6B]">{c.label}</span>)}{cls.length > 14 && <span className="text-[11px] text-[#5B677E]">+{cls.length - 14} more</span>}</div>
                {ctx.admin && <div className="mt-3 flex flex-wrap gap-2">
                  <Btn size="sm" kind="soft" icon={Users} onClick={() => setAssign(s)}>Assign classes</Btn>
                  <Btn size="sm" kind="outline" icon={Eye} onClick={() => setPeek({ ...s, key: `scheme-${s.id}`, desc: s.components.map((c: any) => `${c.label} ${c.max}`).join(" · "), levels: [] })}>Preview</Btn>
                  <Btn size="sm" kind="outline" icon={PencilLine} onClick={() => setEditing(s)}>Edit parts & grades</Btn>
                  {!cls.length && <Btn size="sm" kind="danger" icon={Trash2} onClick={async () => { try { await rw(`/schemes/${s.id}`, { active: false }, "PUT"); toast("Scheme removed."); ctx.reloadMeta(); } catch (e: any) { toast(e.message, "err"); } }}>Remove</Btn>}
                </div>}
              </div>
            );
          })}
        </div>
        {meta.classes.some((c: any) => !c.scheme_id) && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">{meta.classes.filter((c: any) => !c.scheme_id).length} classes have no scheme this term: {meta.classes.filter((c: any) => !c.scheme_id).slice(0, 8).map((c: any) => c.label).join(", ")}…</div>}
      </Card>

      <div id="rw-fields" className="scroll-mt-24" />
      <TermsCard ctx={ctx} />
      {editing && <SchemeEditor ctx={ctx} scheme={editing} onClose={() => setEditing(null)} />}
      {assign && <AssignModal ctx={ctx} scheme={assign} onClose={() => setAssign(null)} />}
      {peek && <TemplatePreviewModal meta={meta} t={peek} onClose={() => setPeek(null)} busy={busy === peek.key} onUse={ctx.admin && !String(peek.key).startsWith("scheme-") ? async () => { await useTemplate(peek); setPeek(null); } : undefined} />}
    </div>
  );
}

function SchemeEditor({ ctx, scheme, onClose }: { ctx: Ctx; scheme: any; onClose: () => void }) {
  const toast = useToast();
  const [s, setS] = React.useState(() => JSON.parse(JSON.stringify(scheme)));
  const [busy, setBusy] = React.useState(false);
  const total = s.components.reduce((a: number, c: any) => a + (Number(c.max) || 0), 0);
  const set = (k: string, v: any) => setS((x: any) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true);
    try {
      const body = { name: s.name, components: s.components.map((c: any) => ({ ...c, max: Number(c.max) })), scale: s.scale.map((b: any) => ({ ...b, min: Number(b.min) })), traits: s.traits, rating: s.rating, report_mode: s.report_mode, country: s.country };
      if (s.id) await rw(`/schemes/${s.id}`, body, "PUT"); else await rw(`/schemes`, body);
      toast("Scheme saved."); ctx.reloadMeta(); onClose();
    } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} wide eyebrow="Scoring scheme" title={s.id ? `Edit ${scheme.name}` : "New custom scheme"}
      footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={busy} onClick={save} icon={Save}>Save scheme</Btn></>}>
      <div className="space-y-4">
        <label className="block"><span className="mb-1 block text-[12px] font-semibold text-[#172B55]">Scheme name</span><input className={inp} value={s.name} onChange={e => set("name", e.target.value)} placeholder="e.g. JSS 1–3 · CA1 20 · CA2 20 · Exam 60" /></label>
        <div>
          <div className="mb-1.5 flex items-center justify-between"><span className="text-[12px] font-semibold text-[#172B55]">Assessment parts <span className="font-normal text-[#5B677E]">(1–6, total {total})</span></span>
            {s.components.length < 6 && <Btn size="sm" kind="ghost" icon={Plus} onClick={() => set("components", [...s.components, { key: `c${Date.now() % 1000}`, label: "", max: 10 }])}>Add part</Btn>}</div>
          <div className="space-y-1.5">{s.components.map((c: any, i: number) => (
            <div key={i} className="flex items-center gap-2">
              <input className={cn(inp, "flex-1")} value={c.label} placeholder="Part name (e.g. CA1)" onChange={e => set("components", s.components.map((x: any, j: number) => j === i ? { ...x, label: e.target.value } : x))} />
              <input className={cn(inp, "w-24")} type="number" min={1} value={c.max} aria-label="Maximum" onChange={e => set("components", s.components.map((x: any, j: number) => j === i ? { ...x, max: e.target.value } : x))} />
              <button aria-label="Remove part" disabled={s.components.length < 2} onClick={() => set("components", s.components.filter((_: any, j: number) => j !== i))} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
            </div>))}</div>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between"><span className="text-[12px] font-semibold text-[#172B55]">Grading key</span>
            <Btn size="sm" kind="ghost" icon={Plus} onClick={() => set("scale", [...s.scale, { g: "", min: 0, r: "", fail: false }])}>Add grade</Btn></div>
          <div className="grid gap-1.5 sm:grid-cols-2">{s.scale.map((b: any, i: number) => (
            <div key={i} className="flex items-center gap-1.5 rounded-lg border border-[#E6EAF2] p-1.5">
              <input className={cn(inp, "h-8 w-16")} value={b.g} placeholder="A1" onChange={e => set("scale", s.scale.map((x: any, j: number) => j === i ? { ...x, g: e.target.value } : x))} />
              <input className={cn(inp, "h-8 w-16")} type="number" value={b.min} aria-label="From %" onChange={e => set("scale", s.scale.map((x: any, j: number) => j === i ? { ...x, min: e.target.value } : x))} />
              <input className={cn(inp, "h-8 flex-1")} value={b.r} placeholder="Remark" onChange={e => set("scale", s.scale.map((x: any, j: number) => j === i ? { ...x, r: e.target.value } : x))} />
              <label className="flex items-center gap-1 text-[11px] text-[#5B677E]"><input type="checkbox" checked={!!b.fail} onChange={e => set("scale", s.scale.map((x: any, j: number) => j === i ? { ...x, fail: e.target.checked } : x))} />fail</label>
              <button aria-label="Remove grade" onClick={() => set("scale", s.scale.filter((_: any, j: number) => j !== i))} className="p-1 text-slate-400 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>
            </div>))}</div>
          <p className="mt-1 text-[11.5px] text-[#5B677E]">Grades are matched from the highest minimum down; the lowest must start at 0%.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-[12px] font-semibold text-[#172B55]">Skills / co-scholastic areas on the card</span>
            <textarea className={cn(inp, "h-24 py-2")} value={s.traits.join("\n")} onChange={e => set("traits", e.target.value.split("\n"))} placeholder="One per line" /></label>
          <label className="block"><span className="mb-1 block text-[12px] font-semibold text-[#172B55]">Rating options</span>
            <textarea className={cn(inp, "h-24 py-2")} value={s.rating.join("\n")} onChange={e => set("rating", e.target.value.split("\n"))} placeholder="One per line" /></label>
        </div>
        <Sel label="How each term is reported" value={s.report_mode} onChange={v => set("report_mode", v)} options={[{ value: "term", label: "This term only" }, { value: "cumulative", label: "Cumulative — earlier term totals and the cumulative average (third-term card)" }]} />
      </div>
    </Modal>
  );
}

function AssignModal({ ctx, scheme, onClose }: { ctx: Ctx; scheme: any; onClose: () => void }) {
  const toast = useToast();
  const [sel, setSel] = React.useState<Set<number>>(() => new Set(ctx.meta.classes.filter((c: any) => c.scheme_id === scheme.id).map((c: any) => c.id)));
  const [busy, setBusy] = React.useState(false);
  const grades: Record<string, any[]> = {};
  for (const c of ctx.meta.classes) (grades[c.grade] ||= []).push(c);
  const name = (id: number) => ctx.meta.schemes.find((s: any) => s.id === id)?.name;
  const toggle = (ids: number[], on: boolean) => setSel(s => { const n = new Set(s); ids.forEach(i => on ? n.add(i) : n.delete(i)); return n; });
  const save = async () => {
    setBusy(true);
    try { const r = await rw<any>(`/schemes/${scheme.id}/assign`, { term_id: ctx.termId, section_ids: [...sel] }); toast(`${r.assigned} class${r.assigned === 1 ? "" : "es"} now use “${scheme.name}”.${r.skipped?.length ? ` Kept ${r.skipped.join(", ")}: they already have marks in different parts.` : ""}`, r.skipped?.length ? "info" : "ok"); ctx.reloadMeta(); onClose(); }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} wide eyebrow="Assign classes" title={scheme.name}
      footer={<><span className="mr-auto text-[12px] text-[#5B677E]">{sel.size} selected</span><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={busy} onClick={save} icon={CheckIcon}>Assign to this scheme</Btn></>}>
      <div className="space-y-3">
        {Object.entries(grades).map(([g, list]) => {
          const all = list.every(c => sel.has(c.id));
          return (
            <div key={g} className="rounded-xl border border-[#E6EAF2] p-2.5">
              <label className="flex items-center gap-2 text-[13px] font-bold text-[#172B55]"><input type="checkbox" checked={all} onChange={e => toggle(list.map(c => c.id), e.target.checked)} />{g}</label>
              <div className="mt-2 flex flex-wrap gap-1.5">{list.map(c => (
                <label key={c.id} className={cn("flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px]", sel.has(c.id) ? "border-[#263FA8] bg-[#EEF2FF] text-[#1B2B6E]" : "border-[#E2E6EF] text-[#3D4A6B]")}>
                  <input type="checkbox" className="sr-only" checked={sel.has(c.id)} onChange={e => toggle([c.id], e.target.checked)} />
                  <b>{c.arm}</b><span className="text-[10.5px] text-[#5B677E]">{c.scheme_id && c.scheme_id !== scheme.id ? `· ${name(c.scheme_id)?.split("·")[0]}` : ""}</span>
                </label>))}</div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

function TermsCard({ ctx }: { ctx: Ctx }) {
  const toast = useToast(); const { meta } = ctx;
  const [adding, setAdding] = React.useState(false);
  const sess = meta.term?.session || meta.sessions[0];
  const names = meta.country.terms as string[];
  const [form, setForm] = React.useState({ session: sess, name: names.find((n: string) => !meta.terms.some((t: any) => t.session === sess && t.name === n)) || "", starts: "", ends: "", days_opened: "" });
  return (
    <Card eyebrow="Calendar" title="Sessions and terms" sub="Days school opened, closing date and next term print on every card. Copy class assignments into a new term in one step."
      actions={ctx.admin && <Btn size="sm" kind="outline" icon={Plus} onClick={() => setAdding(true)}>Add term</Btn>}>
      <div className="overflow-x-auto"><table className="w-full text-[12.5px]">
        <thead><tr className="text-left text-[10.5px] uppercase tracking-[0.08em] text-[#5B677E]"><th className="py-1.5">Session</th><th>Term</th><th>Starts</th><th>Ends</th><th>Days opened</th><th>Next term</th><th></th></tr></thead>
        <tbody>{meta.terms.map((t: any) => (
          <tr key={t.id} className="border-t border-[#EEF1F6]"><td className="py-2 font-semibold text-[#172B55]">{t.session}</td><td>{t.name} {t.is_current ? <Pill s="Current">Current</Pill> : null}</td><td>{fmtDate(t.starts)}</td><td>{fmtDate(t.ends)}</td><td>{t.days_opened ?? "—"}</td><td>{fmtDate(t.next_begins)}</td>
            <td className="text-right">{ctx.admin && !t.is_current && <Btn size="sm" kind="ghost" onClick={async () => { await rw(`/terms/${t.id}`, { make_current: true }, "PUT"); ctx.setTermId(t.id); ctx.reloadMeta(); toast(`${t.name} is now the current term.`); }}>Make current</Btn>}</td></tr>))}</tbody>
      </table></div>
      {adding && (
        <Modal open onClose={() => setAdding(false)} eyebrow="New term" title="Add a term"
          footer={<><Btn kind="outline" onClick={() => setAdding(false)}>Cancel</Btn><Btn onClick={async () => { try { const r = await rw<any>("/terms", { ...form, copy_from: ctx.termId }); toast(`${r.term.name} added with the same class assignments.`); setAdding(false); ctx.reloadMeta(); } catch (e: any) { toast(e.message, "err"); } }}>Add term</Btn></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-[12px] font-semibold">Session</span><input className={inp} value={form.session} onChange={e => setForm({ ...form, session: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-[12px] font-semibold">Term name</span><input className={inp} list="rw-term-names" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /><datalist id="rw-term-names">{names.map(n => <option key={n} value={n} />)}</datalist></label>
            <label className="block"><span className="mb-1 block text-[12px] font-semibold">Starts</span><input type="date" className={inp} value={form.starts} onChange={e => setForm({ ...form, starts: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-[12px] font-semibold">Ends</span><input type="date" className={inp} value={form.ends} onChange={e => setForm({ ...form, ends: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-[12px] font-semibold">Days school opened</span><input type="number" className={inp} value={form.days_opened} onChange={e => setForm({ ...form, days_opened: e.target.value })} /></label>
          </div>
        </Modal>
      )}
    </Card>
  );
}

/* ───────────────────────── 2 · score entry ───────────────────────── */
export function ClassPicker({ ctx, label = "Class", onlyAssigned = true }: { ctx: Ctx; label?: string; onlyAssigned?: boolean }) {
  const list = ctx.meta.classes.filter((c: any) => !onlyAssigned || c.scheme_id);
  return <Sel label={label} value={ctx.classId ?? ""} onChange={v => ctx.setClassId(Number(v))} options={list.map((c: any) => ({ value: c.id, label: `${c.label} · ${c.students} learners` }))} />;
}
function TermPicker({ ctx }: { ctx: Ctx }) {
  return <Sel label="Term" value={ctx.termId} onChange={v => ctx.setTermId(Number(v))} options={ctx.meta.terms.map((t: any) => ({ value: t.id, label: `${t.session} · ${t.name}` }))} />;
}
export { TermPicker };

function Entry({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const data = useRw<any>(ctx.classId ? `/sheets?term_id=${ctx.termId}&section_id=${ctx.classId}` : null);
  const [q, setQ] = React.useState(""); const [newSub, setNewSub] = React.useState("");
  const d = data.data; const sheets: any[] = d?.sheets ?? [];
  const counts = { total: sheets.length, todo: sheets.filter(s => s.status === "Draft" || s.status === "Returned").length, approved: sheets.filter(s => s.status === "Approved").length, submitted: sheets.filter(s => s.status === "Submitted").length };
  const shown = sheets.filter(s => !q || s.subject.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Sheets" value={counts.total} hint={d?.class?.label} />
        <Stat label="To complete" value={counts.todo} tone={counts.todo ? "warn" : "ok"} hint="Draft or returned" />
        <Stat label="Waiting for review" value={counts.submitted} hint="Submitted" />
        <Stat label="Approved" value={counts.approved} tone="ok" hint={`${d?.scheme?.name ?? ""}`} />
      </div>
      <Card eyebrow="Step one" title="Open a class workspace" sub="Choose the term and class. Every subject has its own sheet, and the general sheet holds attendance, skills and comments.">
        <div className="grid gap-3 sm:grid-cols-3">
          <Sel label="Academic session" value={ctx.meta.terms.find((t: any) => t.id === ctx.termId)?.session} onChange={() => {}} options={ctx.meta.sessions.map((s: string) => ({ value: s, label: s }))} />
          <TermPicker ctx={ctx} />
          <ClassPicker ctx={ctx} label="Class" />
        </div>
      </Card>
      <Card eyebrow="Your class" title="Choose a sheet to work on" sub={d?.scheme ? `${d.scheme.name} — ${d.scheme.components.map((c: any) => `${c.label} ${c.max}`).join(" · ")}` : undefined}
        actions={<div className="w-56"><input className={inp} value={q} onChange={e => setQ(e.target.value)} placeholder="Filter subjects…" /></div>}>
        {data.loading && !d ? <div className="h-40 animate-pulse rounded-xl bg-slate-100" /> : !d?.scheme ? (
          <div className="rounded-xl border border-dashed border-[#D7DFED] p-6 text-center text-[13px] text-[#5B677E]">This class has no scoring scheme for the term. <button className="font-semibold text-[#263FA8]" onClick={() => ctx.go("setup")}>Assign one in Scoring setup →</button></div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {shown.map(s => (
              <button key={s.id} onClick={() => ctx.go("sheet", { sheetId: s.id })} className={cn("group flex flex-col rounded-2xl border bg-white p-3.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_22px_rgba(27,43,110,0.10)]", s.status === "Returned" ? "border-amber-300" : "border-[#E2E6EF]")}>
                <div className="flex items-start justify-between gap-2">
                  <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl", s.kind === "general" ? "bg-violet-50 text-violet-700" : "bg-[#EEF2FF] text-[#263FA8]")}>{s.kind === "general" ? <CalendarDays className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}</span>
                  <Pill s={s.status} />
                </div>
                <div className="mt-2.5 text-[14px] font-bold text-[#0B1020]">{s.kind === "general" ? "General sheet" : s.subject}</div>
                <div className="mt-0.5 text-[11.5px] text-[#5B677E]">{s.kind === "general" ? "Attendance · skills · comments · term dates" : s.teacher ? `Teacher: ${s.teacher}` : "Subject sheet"}</div>
                <div className="mt-3 flex items-center gap-2"><Progress pct={s.progress?.pct ?? 0} tone={s.progress?.pct === 100 ? "green" : "blue"} /><span className="text-[11px] font-semibold text-[#3D4A6B]">{s.progress?.pct ?? 0}%</span></div>
                <div className="mt-2 flex items-center justify-between text-[11.5px]"><span className="text-[#5B677E]">rev {s.revision}{s.updated_by ? ` · ${s.updated_by}` : ""}</span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#1B2B6E] group-hover:gap-2">{s.status === "Draft" || s.status === "Returned" ? "Open sheet" : "View sheet"}<ArrowRight className="h-3 w-3" /></span></div>
              </button>
            ))}
            {ctx.admin && (
              <div className="flex flex-col justify-center gap-2 rounded-2xl border border-dashed border-[#D7DFED] p-3.5">
                <div className="text-[12.5px] font-semibold text-[#172B55]">Add a subject to this class</div>
                <input className={inp} value={newSub} onChange={e => setNewSub(e.target.value)} placeholder="e.g. Basic Science" />
                <Btn size="sm" kind="soft" icon={Plus} disabled={!newSub.trim()} onClick={async () => { try { await rw(`/classes/${ctx.classId}/subjects`, { term_id: ctx.termId, name: newSub }); setNewSub(""); data.reload(); toast("Subject sheet added."); } catch (e: any) { toast(e.message, "err"); } }}>Add subject sheet</Btn>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ───────────────────────── sheet editor ───────────────────────── */
type Edits = Record<string, Record<string, string>>; // student → key → value
function SheetEditor({ ctx, id }: { ctx: Ctx; id: number }) {
  const toast = useToast();
  const data = useRw<any>(`/sheet/${id}`);
  const [edits, setEdits] = React.useState<Edits>({});
  const [busy, setBusy] = React.useState<string | null>(null);
  const [q, setQ] = React.useState(""); const [onlyMissing, setOnlyMissing] = React.useState(false);
  const [showHist, setShowHist] = React.useState(false); const [confirm, setConfirm] = React.useState<null | "submit">(null);
  const [returning, setReturning] = React.useState(false); const [note, setNote] = React.useState("");
  const [bulk, setBulk] = React.useState({ key: "", text: "", replace: false });
  const [issues, setIssues] = React.useState<string[]>([]);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [ocrOpen, setOcrOpen] = React.useState(false); const [layoutOpen, setLayoutOpen] = React.useState(false);
  const { layout, save: saveLayout } = useLayout("marks-layout");
  const { notes, set: setPrivNote } = useNotes(id);
  const d = data.data;
  React.useEffect(() => { setEdits({}); }, [id]);
  const dirty = Object.values(edits).reduce((a, r) => a + Object.keys(r).length, 0);
  React.useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  if (!d) return data.error ? <Card title="Sheet unavailable" sub={data.error} /> : <div className="h-96 animate-pulse rounded-2xl bg-slate-100" />;
  const sh = d.sheet; const cols: any[] = d.columns; const editable = d.editable;
  const scoreCols = cols.filter(c => c.type === "score"); const maxSum = scoreCols.reduce((a, c) => a + c.max, 0);
  const textCols = cols.filter(c => c.type === "text");
  const val = (sid: number, k: string) => edits[sid]?.[k] ?? d.rows.find((r: any) => r.id === sid)?.values?.[k] ?? "";
  const setVal = (sid: number, k: string, v: string) => setEdits(e => { const saved = d.rows.find((r: any) => r.id === sid)?.values?.[k] ?? ""; const row = { ...(e[sid] || {}) }; if (v === saved) delete row[k]; else row[k] = v; const n = { ...e, [sid]: row }; if (!Object.keys(row).length) delete n[sid]; return n; });
  const cellErr = (c: any, v: string) => {
    const x = String(v ?? "").trim(); if (!x) return null;
    if (c.type === "score") { if (/^(abs|ex)$/i.test(x)) return null; const n = Number(x); return Number.isNaN(n) ? "Not a mark" : n < 0 || n > c.max ? `0–${c.max}` : null; }
    if (c.type === "int") return /^\d+$/.test(x) && (!d.term.days_opened || Number(x) <= d.term.days_opened) ? null : `0–${d.term.days_opened ?? "∞"}`;
    if (c.type === "text") return x.length > c.limit ? `Max ${c.limit}` : null;
    return null;
  };
  const errors = Object.entries(edits).flatMap(([sid, row]) => Object.entries(row).map(([k, v]) => cellErr(cols.find(c => c.key === k), v)).filter(Boolean));
  const totalOf = (sid: number) => scoreCols.reduce((a, c) => { const x = Number(String(val(sid, c.key)).trim()); return a + (Number.isNaN(x) ? 0 : x); }, 0);
  const rows = d.rows.filter((r: any) => (!q || `${r.name} ${r.admission_no} ${r.roll_no ?? ""}`.toLowerCase().includes(q.toLowerCase())) && (!onlyMissing || cols.filter(c => c.required).some(c => !String(val(r.id, c.key)).trim())))
    .sort((a: any, b: any) => layout.sort === "roll" ? (Number(a.roll_no) || 9999) - (Number(b.roll_no) || 9999) : layout.sort === "admission" ? String(a.admission_no).localeCompare(String(b.admission_no)) : layout.sort === "total" ? totalOf(b.id) - totalOf(a.id) : String(a.name).localeCompare(String(b.name)));
  const shownCols = orderCols(cols, layout); const label = (c: any) => layout.labels[c.key] || c.label;
  const privCols = layout.privateCols || [];
  const missing = d.rows.reduce((a: number, r: any) => a + cols.filter(c => c.required && !String(val(r.id, c.key)).trim()).length, 0);
  const save = async (silent = false) => {
    if (errors.length) { toast(`Fix ${errors.length} highlighted cell(s) first.`, "err"); return false; }
    if (!dirty) return true;
    setBusy("save");
    try {
      const changes = Object.entries(edits).flatMap(([sid, row]) => Object.entries(row).map(([key, value]) => ({ student_id: Number(sid), key, value })));
      const r = await rw<any>(`/sheet/${id}`, { revision: sh.revision, changes }, "PUT");
      setEdits({}); data.reload(); if (!silent) toast(`${r.saved} change${r.saved === 1 ? "" : "s"} saved · revision ${r.revision}.`); return true;
    } catch (e: any) { toast(e.message, "err"); return false; } finally { setBusy(null); }
  };
  const act = async (path: string, body: any, msg: string) => { setBusy(path); try { await rw(`/sheet/${id}/${path}`, body); toast(msg); data.reload(); setConfirm(null); setReturning(false); setNote(""); } catch (e: any) { toast(e.message, "err"); setConfirm(null); if (/empty/.test(e.message)) setOnlyMissing(true); } finally { setBusy(null); } };
  const submit = async () => { if (dirty && !(await save(true))) return; const fresh = await rw<any>(`/sheet/${id}`); await act("submit", { revision: fresh.sheet.revision }, "Sheet submitted for review."); };
  const importFile = async (f: File) => {
    setBusy("import");
    try {
      const r = await rw<any>(`/sheet/${id}/import`, { file: await fileToBase64(f) });
      setEdits(e => { const n = { ...e }; for (const ch of r.changes) n[ch.student_id] = { ...(n[ch.student_id] || {}), [ch.key]: ch.value }; return n; });
      setIssues(r.issues || []); toast(`${r.changes.length} value(s) loaded from ${f.name}. Review them, then Save changes.`, r.issues?.length ? "info" : "ok");
    } catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };
  const fillAttendance = async () => {
    setBusy("att");
    try { const r = await rw<any>(`/sheet/${id}/fill-attendance`, {}); setEdits(e => { const n = { ...e }; for (const ch of r.changes) n[ch.student_id] = { ...(n[ch.student_id] || {}), [ch.key]: ch.value }; return n; }); toast(`Days present filled for ${r.changes.length} learners from ${r.register_days} register days (scaled to ${r.opened} days opened). Save to keep them.`, "info"); }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); }
  };
  const applyBulk = () => {
    if (!bulk.key || !bulk.text.trim()) return;
    let n = 0; setEdits(e => { const x = { ...e }; for (const r of d.rows) { if (!bulk.replace && String(val(r.id, bulk.key)).trim()) continue; x[r.id] = { ...(x[r.id] || {}), [bulk.key]: bulk.text.replace(/\{name\}/g, r.name.split(" ")[0]) }; n++; } return x; });
    toast(`Comment applied to ${n} learner(s). Save to keep it.`, "info");
  };
  const empties = bulk.key ? d.rows.filter((r: any) => !String(val(r.id, bulk.key)).trim()).length : 0;
  const onPaste = (e: React.ClipboardEvent, rowIdx: number, colIdx: number) => {
    const text = e.clipboardData.getData("text"); if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault(); const lines = text.replace(/\r/g, "").split("\n").filter((l, i, a) => l !== "" || i < a.length - 1);
    const editCols = shownCols; let n = 0;
    setEdits(ed => { const x = { ...ed }; lines.forEach((line, i) => { const r = rows[rowIdx + i]; if (!r) return; line.split("\t").forEach((v, j) => { const c = editCols[colIdx + j]; if (!c) return; x[r.id] = { ...(x[r.id] || {}), [c.key]: v.trim() }; n++; }); }); return x; });
    toast(`${n} cell(s) pasted. Save to keep them.`, "info");
  };
  const move = (e: React.KeyboardEvent<HTMLElement>, ri: number, ci: number) => {
    const dir = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0; if (!dir) return;
    e.preventDefault(); (document.querySelector(`[data-cell="${ri + dir}-${ci}"]`) as HTMLElement | null)?.focus();
  };
  const isGeneral = sh.kind === "general";
  return (
    <div className="space-y-4">
      <Card className="overflow-hidden" pad={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#263FA8]">Current sheet · {d.term.name} · {d.class.label}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2"><h2 className="text-[18px] font-bold text-[#0B1020]">{isGeneral ? "General sheet" : sh.subject}</h2><Pill s={sh.status} /><span className="text-[11.5px] text-[#5B677E]">revision {sh.revision}{sh.updated_by ? ` · last saved by ${sh.updated_by}` : ""}</span></div>
            {!isGeneral && <div className="mt-0.5 text-[12px] text-[#5B677E]">{scoreCols.map(c => `${c.label} max ${c.max}`).join(" · ")} = {maxSum}</div>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn kind="outline" size="sm" icon={RefreshCw} onClick={() => { if (dirty && !confirmLeave()) return; setEdits({}); data.reload(); }}>Refresh</Btn>
            <Btn kind="outline" size="sm" onClick={() => { if (dirty && !confirmLeave()) return; ctx.go("entry"); }}>All sheets</Btn>
            {editable && <Btn size="sm" icon={Send} busy={busy === "submit"} onClick={() => setConfirm("submit")}>Submit for review</Btn>}
            {ctx.admin && sh.status === "Submitted" && <>
              <Btn size="sm" kind="danger" icon={Undo2} onClick={() => setReturning(true)}>Return for correction</Btn>
              <Btn size="sm" kind="success" icon={CheckCircle2} busy={busy === "approve"} onClick={() => act("approve", {}, "Sheet approved.")}>Approve sheet</Btn></>}
          </div>
        </div>
        {sh.status === "Returned" && sh.note && <div className="flex items-start gap-2 border-t border-amber-200 bg-amber-50 px-4 py-2.5 text-[12.5px] text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span><b>Returned for correction:</b> {sh.note}</span></div>}
        {!editable && <div className="flex items-start gap-2 border-t border-[#E2E6EF] bg-[#FAFBFE] px-4 py-2.5 text-[12.5px] text-[#3D4A6B]"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#5B677E]" />
          {sh.status === "Submitted" ? `Submitted by ${sh.submitted_by} on ${fmtDate(sh.submitted_at)} — locked while it is reviewed.` : `Approved by ${sh.approved_by} on ${fmtDate(sh.approved_at)}. ${ctx.admin ? "Use Correct published results to reopen it." : "Ask an administrator to reopen it for correction."}`}</div>}
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <Card eyebrow="Excel, scan or type" title="Download, fill offline, import — or scan the paper list" sub={isGeneral ? "Ratings, days present and comments for the whole class in one workbook." : "Type a mark, ABS for absent or EX for exempt. Blank cells keep what is saved. Scan reads a photographed marks list and lets you check every value first."}>
          <div className="flex flex-wrap gap-2">
            <Btn kind="outline" size="sm" icon={History} onClick={() => setShowHist(true)}>History</Btn>
            <Btn kind="outline" size="sm" icon={Download} onClick={() => rwDownload(`/sheet/${id}/xlsx`, "scores.xlsx").catch(e => toast(e.message, "err"))}>Download</Btn>
            {editable && <><Btn kind="soft" size="sm" icon={Upload} busy={busy === "import"} onClick={() => fileRef.current?.click()}>Import workbook</Btn>
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => e.target.files?.[0] && importFile(e.target.files[0])} /></>}
            {editable && !isGeneral && scoreCols.length > 0 && <Btn kind="soft" size="sm" icon={ScanLine} onClick={() => setOcrOpen(true)}>Scan &amp; read marks</Btn>}
            {editable && isGeneral && <Btn kind="soft" size="sm" icon={CalendarDays} busy={busy === "att"} onClick={fillAttendance}>Fill attendance from register</Btn>}
          </div>
          {issues.length > 0 && <div className="mt-2 max-h-24 overflow-auto rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">{issues.slice(0, 8).map((x, i) => <div key={i}>• {x}</div>)}{issues.length > 8 && <div>…and {issues.length - 8} more</div>}</div>}
          <p className="mt-2 text-[11.5px] text-[#5B677E]">Tip: copy a block of marks from Excel and paste it into the first cell — the rows and columns fill in order.</p>
        </Card>
        {editable && textCols.length > 0 ? (
          <Card eyebrow="Write once, apply to many" title="Bulk comments" sub="Write a comment once and apply it to every empty cell. {name} becomes the learner's first name.">
            <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
              <Sel value={bulk.key} onChange={v => setBulk({ ...bulk, key: v })} placeholder="Pick a comment field" options={textCols.map(c => ({ value: c.key, label: c.label }))} />
              <input className={inp} value={bulk.text} onChange={e => setBulk({ ...bulk, text: e.target.value })} placeholder="e.g. {name} is attentive and hardworking. Keep it up." maxLength={500} />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[12px] text-[#3D4A6B]"><input type="checkbox" checked={bulk.replace} onChange={e => setBulk({ ...bulk, replace: e.target.checked })} />Replace existing comments</label>
              <div className="flex gap-2">{!isGeneral && <SuggestBtn rows={d.rows} val={val} scoreCols={scoreCols} maxSum={maxSum} scale={d.scheme.scale} onApply={(map) => { setEdits(e => { const x = { ...e }; for (const [sid, t] of Object.entries(map)) x[sid as any] = { ...(x[sid as any] || {}), comment: t }; return x; }); toast("Suggested comments added from each learner's score. Review, then save.", "info"); }} />}
                <Btn size="sm" kind="soft" icon={Wand2} disabled={!bulk.key || !bulk.text.trim()} onClick={applyBulk}>{bulk.replace ? `Apply to all ${d.rows.length}` : `Apply to ${empties} empty`}</Btn></div>
            </div>
          </Card>
        ) : isGeneral ? <TermIdentity ctx={ctx} term={d.term} onSaved={data.reload} /> : <Card eyebrow="Status" title={sh.status} sub={sh.status === "Approved" ? "Marks are final for this term." : "Waiting for the reviewer."} />}
      </div>
      {isGeneral && editable && <TermIdentity ctx={ctx} term={d.term} onSaved={data.reload} />}

      <Card pad={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EF] bg-white px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div><div className="text-[13px] font-bold text-[#0B1020]">{isGeneral ? "Class record — general result cells" : "Assessment record"}</div>
              <div className={cn("text-[11.5px] font-semibold", dirty ? "text-amber-700" : "text-emerald-700")}>{dirty ? `${dirty} unsaved change${dirty === 1 ? "" : "s"}${errors.length ? ` · ${errors.length} to fix` : ""} — your edits stay here until you save` : "All changes saved"}</div></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input className={cn(inp, "h-8 pl-8 text-[12.5px]")} value={q} onChange={e => setQ(e.target.value)} placeholder="Find a learner" /></div>
            <label className="flex items-center gap-1.5 text-[12px] text-[#3D4A6B]"><input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} />Only incomplete ({missing})</label>
            <Btn size="sm" kind="outline" icon={Columns3} onClick={() => setLayoutOpen(true)}>My layout</Btn>
            {editable && <><Btn size="sm" kind="outline" icon={Undo2} disabled={!dirty} onClick={() => setEdits({})}>Discard</Btn>
              <Btn size="sm" icon={Save} busy={busy === "save"} disabled={!dirty} onClick={() => save()}>Save changes</Btn></>}
          </div>
        </div>
        <div className="lx-scroll max-h-[68vh] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-[12.5px]">
            <thead className="sticky top-0 z-[5] bg-[#F6F8FC]">
              <tr className="text-left text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#5B677E]">
                <th className="sticky left-0 z-[6] min-w-[220px] border-b border-[#E2E6EF] bg-[#F6F8FC] px-3 py-2">Learner</th>
                {shownCols.map(c => <th key={c.key} className={cn("border-b border-[#E2E6EF] px-2 py-2", c.type === "text" ? "min-w-[240px]" : layout.dense ? "min-w-[84px]" : "min-w-[104px]")} title={label(c) !== c.label ? `School name: ${c.label}` : undefined}>{label(c)}{c.type === "score" && <span className="ml-1 font-semibold normal-case text-[#263FA8]">max {c.max}</span>}</th>)}
                {privCols.map(p => <th key={p.key} className="min-w-[140px] border-b border-[#E2E6EF] bg-violet-50/60 px-2 py-2 text-violet-800" title="Private — only you see this column">{p.label} <span className="font-semibold normal-case">· private</span></th>)}
                {!isGeneral && <th className="min-w-[90px] border-b border-[#E2E6EF] px-2 py-2 text-right">Total · grade</th>}
                {isGeneral && <th className="min-w-[70px] border-b border-[#E2E6EF] px-2 py-2 text-right">Absent</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any, ri: number) => {
                let total = 0, any = false, ex = false; for (const c of scoreCols) { const x = String(val(r.id, c.key)).trim().toUpperCase(); if (x === "EX") ex = true; else if (x && x !== "ABS") { total += Number(x) || 0; any = true; } else if (x === "ABS") any = true; }
                const pct = maxSum ? (total / maxSum) * 100 : 0; const g = any && !ex ? d.scheme.scale.find((b: any) => pct >= b.min) : null;
                const dp = isGeneral ? String(val(r.id, "days_present")).trim() : "";
                return (
                  <tr key={r.id} className="group hover:bg-[#FAFBFE]">
                    <td className={cn("sticky left-0 z-[4] border-b border-[#EEF1F6] bg-white px-3 group-hover:bg-[#FAFBFE]", layout.dense ? "py-1" : "py-2")}>
                      <div className="flex items-center gap-2.5">{layout.showRoll && <span className="w-6 shrink-0 text-right text-[11px] font-bold tabular-nums text-[#5B677E]">{r.roll_no ?? ""}</span>}{!layout.dense && <Avatar name={r.name} />}<div className="min-w-0"><div className="truncate font-semibold text-[#172B55]">{r.name}</div>{!layout.dense && <div className="text-[11px] text-[#5B677E]">{r.admission_no}</div>}</div></div>
                    </td>
                    {shownCols.map((c, ci) => {
                      const v = String(val(r.id, c.key)); const edited = edits[r.id]?.[c.key] !== undefined; const err = cellErr(c, v);
                      const base = cn("w-full rounded-md border bg-white px-2 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF] disabled:bg-transparent disabled:text-[#172B55]", err ? "border-red-400 bg-red-50" : edited ? "border-amber-400 bg-amber-50/60" : "border-[#DDE3EE]");
                      return (
                        <td key={c.key} className={cn("border-b border-[#EEF1F6] px-2 align-top", layout.dense ? "py-0.5" : "py-1.5")}>
                          {c.type === "rating" ? (
                            <select data-cell={`${ri}-${ci}`} disabled={!editable} value={v} onChange={e => setVal(r.id, c.key, e.target.value)} onKeyDown={e => move(e, ri, ci)} className={cn(base, "h-8")}>
                              <option value="">—</option>{c.options.map((o: string) => <option key={o}>{o}</option>)}<option value="ABS">Absent</option><option value="EX">Exempt</option>
                            </select>
                          ) : c.type === "text" ? (
                            <div><textarea data-cell={`${ri}-${ci}`} disabled={!editable} value={v} rows={1} maxLength={c.limit + 50} onChange={e => setVal(r.id, c.key, e.target.value)} className={cn(base, "min-h-8 resize-y py-1.5")} placeholder={editable ? "Write a comment" : ""} />
                              {editable && <div className={cn("text-right text-[10px]", v.length > c.limit ? "text-red-600" : "text-slate-400")}>{v.length}/{c.limit}</div>}</div>
                          ) : (
                            <div>
                              <input data-cell={`${ri}-${ci}`} disabled={!editable} value={v} inputMode="decimal" onChange={e => setVal(r.id, c.key, e.target.value)} onKeyDown={e => move(e, ri, ci)} onPaste={e => onPaste(e, ri, ci)}
                                className={cn(base, layout.dense ? "h-7" : "h-8", "text-center font-semibold tabular-nums", /^(ABS|EX)$/i.test(v) && "text-amber-700")} placeholder={editable ? "—" : ""} aria-label={`${r.name} ${c.label}`} title={err || undefined} />
                              {editable && c.type === "score" && <div className="mt-0.5 flex justify-center gap-1.5 text-[10px] opacity-0 transition-opacity group-hover:opacity-100">
                                <button className="text-[#5B677E] hover:text-[#263FA8]" onClick={() => setVal(r.id, c.key, "ABS")}>Absent</button><button className="text-[#5B677E] hover:text-[#263FA8]" onClick={() => setVal(r.id, c.key, "EX")}>Exempt</button></div>}
                              {err && <div className="mt-0.5 text-center text-[10px] font-semibold text-red-600">{err}</div>}
                            </div>
                          )}
                        </td>
                      );
                    })}
                    {privCols.map(p => <td key={p.key} className={cn("border-b border-[#EEF1F6] bg-violet-50/30 px-2", layout.dense ? "py-0.5" : "py-1.5")}>
                      <input value={notes[r.id]?.[p.key] ?? ""} onChange={e => setPrivNote(r.id, p.key, p.kind === "number" ? e.target.value.replace(/[^\d.]/g, "").slice(0, 6) : e.target.value.slice(0, 200))} inputMode={p.kind === "number" ? "decimal" : undefined}
                        aria-label={`${r.name} ${p.label} (private)`} className={cn("w-full rounded-md border border-violet-200 bg-white px-2 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-violet-100", layout.dense ? "h-7" : "h-8", p.kind === "number" && "text-center tabular-nums")} /></td>)}
                    {!isGeneral && <td className={cn("border-b border-[#EEF1F6] px-2 py-2 text-right tabular-nums", any && !ex && layout.passPct != null && pct < layout.passPct && "bg-red-50")}>{ex ? <span className="text-amber-700">Exempt</span> : any ? <><b className={cn(layout.passPct != null && pct < layout.passPct ? "text-red-700" : "text-[#172B55]")}>{+total.toFixed(1)}</b> <span className={cn("ml-1 rounded px-1 text-[11px] font-bold", g?.fail ? "bg-red-50 text-red-700" : "bg-[#EEF2FF] text-[#263FA8]")}>{g?.g}</span></> : <span className="text-slate-300">—</span>}</td>}
                    {isGeneral && <td className="border-b border-[#EEF1F6] px-2 py-2 text-right tabular-nums text-[#3D4A6B]">{dp && /^\d+$/.test(dp) && d.term.days_opened ? Math.max(0, d.term.days_opened - Number(dp)) : "—"}</td>}
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={shownCols.length + privCols.length + 2} className="px-4 py-10 text-center text-[13px] text-[#5B677E]">No learners match.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      {ocrOpen && <OcrMarksModal sheetId={id} subject={sh.subject} learners={d.rows.map((r: any) => ({ id: r.id, name: r.name, roll_no: r.roll_no, admission_no: r.admission_no }))}
        cols={scoreCols.map(c => ({ key: c.key, label: label(c), max: c.max }))} current={val} onClose={() => setOcrOpen(false)}
        onApply={(ch) => { setEdits(e => { const n = { ...e }; for (const x of ch) n[x.student_id] = { ...(n[x.student_id] || {}), [x.key]: x.value }; return n; }); toast(`${ch.length} mark(s) filled from the scan. Check the highlighted cells, then Save changes.`, "info"); }} />}
      {layoutOpen && <LayoutModal cols={cols} layout={layout} scoreSheet={!isGeneral} onSave={saveLayout} onClose={() => setLayoutOpen(false)} />}
      {confirm === "submit" && (
        <Modal open onClose={() => setConfirm(null)} eyebrow="Submit for review" title={`Submit ${isGeneral ? "the general sheet" : sh.subject}?`}
          footer={<><Btn kind="outline" onClick={() => setConfirm(null)}>Cancel</Btn><Btn busy={!!busy} onClick={submit} icon={Send}>Submit sheet</Btn></>}>
          <p className="text-[13px] leading-relaxed text-[#3D4A6B]">{dirty ? `Your ${dirty} unsaved change(s) are saved first. ` : ""}The server checks the latest revision and blocks submission if required cells are still empty{missing ? ` (${missing} now)` : ""}. After submitting, the sheet is locked until a reviewer approves it or returns it.</p>
        </Modal>
      )}
      {returning && (
        <Modal open onClose={() => setReturning(false)} eyebrow="Return for correction" title={`${d.class.label} · ${sh.subject}`}
          footer={<><Btn kind="outline" onClick={() => setReturning(false)}>Cancel</Btn><Btn kind="danger" busy={busy === "return"} disabled={!note.trim()} onClick={() => act("return", { note }, "Sheet returned to the teacher.")} icon={Undo2}>Return sheet</Btn></>}>
          <label className="block"><span className="mb-1 block text-[12px] font-semibold text-[#172B55]">Correction note</span>
            <textarea className={cn(inp, "h-28 py-2")} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. CA2 marks for rows 4–9 look swapped with CA1. Please check against the register." />
            <span className="mt-1 block text-right text-[11px] text-slate-400">{note.length}/2000</span></label>
        </Modal>
      )}
      {showHist && (
        <Modal open onClose={() => setShowHist(false)} eyebrow="Sheet history" title={`${isGeneral ? "General sheet" : sh.subject} · ${d.class.label}`}>
          {d.history.length ? <ol className="space-y-2">{d.history.map((h: any) => (
            <li key={h.id} className="rounded-lg border border-[#E6EAF2] px-3 py-2 text-[12.5px]"><div className="flex justify-between"><b className="text-[#172B55]">{h.action}</b><span className="text-[#5B677E]">rev {h.revision} · {fmtDate(h.at)}</span></div>
              <div className="text-[#5B677E]">{h.by}{h.changes ? ` · ${h.changes} cells` : ""}</div>{h.note && <div className="mt-1 text-[#3D4A6B]">“{h.note}”</div>}</li>))}</ol>
            : <p className="text-[13px] text-[#5B677E]">No saves yet on this sheet.</p>}
        </Modal>
      )}
    </div>
  );
}
const confirmLeave = () => window.confirm("You have unsaved changes on this sheet. Leave without saving?");

function SuggestBtn({ rows, val, scoreCols, maxSum, scale, onApply }: { rows: any[]; val: (s: number, k: string) => string; scoreCols: any[]; maxSum: number; scale: any[]; onApply: (m: Record<number, string>) => void }) {
  return <Btn size="sm" kind="outline" icon={Sparkles} onClick={() => {
    const out: Record<number, string> = {};
    for (const r of rows) {
      if (String(val(r.id, "comment")).trim()) continue;
      let t = 0, any = false; for (const c of scoreCols) { const x = String(val(r.id, c.key)).trim(); if (x && !/^(ABS|EX)$/i.test(x)) { t += Number(x); any = true; } }
      if (!any) continue; const p = (t / maxSum) * 100; const g = scale.find((b: any) => p >= b.min); const f = r.name.split(" ")[0];
      out[r.id] = p >= 85 ? `Excellent work, ${f}. A consistently strong performance.` : p >= 70 ? `${f} has done very well. Keep up the steady effort.` : p >= 55 ? `A good result, ${f}. More practice will lift the grade further.` : p >= 40 ? `${f} is progressing. Regular revision is needed to improve.` : `${f} needs close support and extra practice in this subject.`;
      void g;
    }
    onApply(out);
  }}>Suggest from scores</Btn>;
}

function TermIdentity({ ctx, term, onSaved }: { ctx: Ctx; term: any; onSaved: () => void }) {
  const toast = useToast();
  const [t, setT] = React.useState(term); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setT(term), [term]);
  const f = (k: string, label: string, type = "date") => <label className="block"><span className="mb-1 block text-[11px] font-semibold text-[#5B677E]">{label}</span><input type={type} className={cn(inp, "h-8")} value={t[k] ?? ""} onChange={e => setT({ ...t, [k]: e.target.value })} /></label>;
  return (
    <Card eyebrow="Term identity · calendar & handover" title={`${t.session} · ${t.name}`} sub="Printed on every card in this term. Saved for the whole school."
      actions={<Btn size="sm" kind="soft" icon={Save} busy={busy} onClick={async () => { setBusy(true); try { await rw(`/terms/${t.id}`, { name: t.name, short: t.short, starts: t.starts, ends: t.ends, closing: t.closing, next_begins: t.next_begins, days_opened: t.days_opened, fees_notice: t.fees_notice }, "PUT"); toast("Term details saved."); onSaved(); ctx.reloadMeta(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); } }}>Save term details</Btn>}>
      <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {f("name", "Term name", "text")}{f("short", "Short label", "text")}{f("starts", "Starts")}{f("ends", "Ends")}{f("closing", "Closing date")}{f("next_begins", "Next term begins")}
      </div>
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-[160px_1fr]">
        {f("days_opened", "Days school opened", "number")}
        <label className="block"><span className="mb-1 block text-[11px] font-semibold text-[#5B677E]">Fees notice ({String(t.fees_notice || "").length}/2000)</span><input className={cn(inp, "h-8")} maxLength={2000} value={t.fees_notice ?? ""} onChange={e => setT({ ...t, fees_notice: e.target.value })} /></label>
      </div>
    </Card>
  );
}

/* ───────────────────────── 3 · review ───────────────────────── */
function Review({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const [cls, setCls] = React.useState<string>(""); const [status, setStatus] = React.useState("Submitted");
  const data = useRw<any>(`/review?term_id=${ctx.termId}${cls ? `&section_id=${cls}` : ""}${status ? `&status=${status}` : ""}`);
  const [ret, setRet] = React.useState<any>(null); const [note, setNote] = React.useState(""); const [busy, setBusy] = React.useState<string | null>(null);
  const sheets: any[] = data.data?.sheets ?? []; const ready = sheets.filter(s => s.status === "Submitted");
  const c = data.data?.counts ?? {};
  const act = async (key: string, fn: () => Promise<any>, msg: string) => { setBusy(key); try { await fn(); toast(msg); data.reload(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(null); } };
  const groups: Record<string, any[]> = {}; for (const s of sheets) (groups[s.class] ||= []).push(s);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Waiting for review" value={c.Submitted || 0} tone={c.Submitted ? "warn" : "ok"} />
        <Stat label="Returned" value={c.Returned || 0} hint="With teachers for correction" />
        <Stat label="Approved" value={c.Approved || 0} tone="ok" />
        <Stat label="Still in draft" value={c.Draft || 0} hint="Not submitted yet" />
      </div>
      <Card eyebrow="Step one" title="Set your review context" actions={ctx.admin && <Btn kind="success" icon={CheckCircle2} disabled={!ready.length} busy={busy === "all"} onClick={() => act("all", () => rw("/review/approve-all", { term_id: ctx.termId, section_id: cls || null }), `${ready.length} sheet(s) approved.`)}>Approve all ready ({ready.length})</Btn>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <TermPicker ctx={ctx} />
          <Sel label="Class" value={cls} onChange={setCls} placeholder="All classes" options={ctx.meta.classes.filter((x: any) => x.scheme_id).map((x: any) => ({ value: x.id, label: x.label }))} />
          <Sel label="Status" value={status} onChange={setStatus} placeholder="Submitted, returned and approved" options={["Submitted", "Returned", "Approved"].map(s => ({ value: s, label: s }))} />
        </div>
      </Card>
      {data.loading && !data.data ? <div className="h-60 animate-pulse rounded-2xl bg-slate-100" /> : !sheets.length ? (
        <Card><div className="py-8 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" /><div className="mt-2 text-[14px] font-bold text-[#172B55]">Nothing {status ? status.toLowerCase() : "here"} for this selection</div><div className="text-[12.5px] text-[#5B677E]">Sheets appear here as teachers submit them.</div></div></Card>
      ) : Object.entries(groups).map(([label, list]) => (
        <Card key={label} eyebrow="Review queue" title={label} sub={`${list.length} sheet${list.length === 1 ? "" : "s"}`}
          actions={ctx.admin && list.some(s => s.status === "Submitted") && <Btn size="sm" kind="soft" icon={CheckCircle2} busy={busy === label} onClick={() => act(label, () => rw("/review/approve-all", { term_id: ctx.termId, section_id: list[0].section_id }), `${label}: sheets approved.`)}>Approve class</Btn>}>
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {list.map(s => (
              <div key={s.id} className="rounded-xl border border-[#E6EAF2] p-3">
                <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-[13.5px] font-bold text-[#0B1020]">{s.kind === "general" ? "General sheet" : s.subject}</div>
                  <div className="text-[11.5px] text-[#5B677E]">rev {s.revision} · {s.status === "Approved" ? `approved by ${s.approved_by}` : s.submitted_by ? `submitted by ${s.submitted_by}` : "—"} · {fmtDate(s.status === "Approved" ? s.approved_at : s.submitted_at)}</div></div><Pill s={s.status} /></div>
                <div className="mt-2 flex items-center gap-2"><Progress pct={s.progress?.pct ?? 0} tone={s.progress?.pct === 100 ? "green" : "amber"} /><span className="text-[11px] font-semibold text-[#3D4A6B]">{s.progress?.filled}/{s.progress?.required}</span></div>
                {s.note && s.status === "Returned" && <div className="mt-2 line-clamp-2 rounded-md bg-amber-50 px-2 py-1 text-[11.5px] text-amber-900">{s.note}</div>}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <Btn size="sm" kind="outline" onClick={() => ctx.go("sheet", { sheetId: s.id, classId: s.section_id })}>Open sheet</Btn>
                  {ctx.admin && s.status === "Submitted" && <>
                    <Btn size="sm" kind="danger" onClick={() => { setRet(s); setNote(""); }}>Return</Btn>
                    <Btn size="sm" kind="success" busy={busy === String(s.id)} onClick={() => act(String(s.id), () => rw(`/sheet/${s.id}/approve`, {}), `${label} · ${s.subject} approved.`)}>Approve</Btn></>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}
      {ret && (
        <Modal open onClose={() => setRet(null)} eyebrow="Return for correction" title={`${ret.class} · ${ret.subject}`}
          footer={<><Btn kind="outline" onClick={() => setRet(null)}>Cancel</Btn><Btn kind="danger" disabled={!note.trim()} busy={busy === "ret"} onClick={() => act("ret", () => rw(`/sheet/${ret.id}/return`, { note }), "Sheet returned to the teacher.").then(() => setRet(null))}>Return sheet</Btn></>}>
          <label className="block"><span className="mb-1 block text-[12px] font-semibold text-[#172B55]">Correction note</span>
            <textarea className={cn(inp, "h-28 py-2")} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} placeholder="Tell the teacher exactly what to fix." /><span className="mt-1 block text-right text-[11px] text-slate-400">{note.length}/2000</span></label>
        </Modal>
      )}
    </div>
  );
}
