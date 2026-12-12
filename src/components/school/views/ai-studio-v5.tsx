"use client";
// AI ACADEMIC STUDIO — v5 master-architecture views
// (LearnX_QuestionPaper_Architecture_v5.pdf + Developer_Prompt_v5.md)
//   Smart Presets      §4A  Exam-type auto-configuration — four selections load
//                      everything else, every item carrying source + verification
//                      date; Compliance Meter with one-click Restore; school exam
//                      types scaled from the national pattern; unverified packs
//                      block generation with a clear message instead of guessing.
//   Curriculum Packs   §10  Africa cohort-aware model — country → education system
//                      → curriculum track (active/transitional/legacy/retired) with
//                      cohort rules, official source map, country dossiers and
//                      Pack Health badges on every selection screen.
//   Allotment Board    §9   Delivery modes M1–M4, allotment rules (roll rule /
//                      seating-aware / manual / random+seed / performance OFF by
//                      default), hall board with live counts + adjacency warnings,
//                      absentee re-balance, lock via the hash-chained custody
//                      ledger, per-set print quantities, student copy with QR.
//   Exam Lifecycle     §11/§12  15-state lifecycle with the school's live papers,
//                      permission matrix, role consoles, the 13-agent AI team with
//                      guardrails, and the custody ledger with chain verification.
import * as React from "react";
import {
  Wand2, Globe2, LayoutGrid, ShieldCheck, CheckCircle2, AlertTriangle, Circle,
  ChevronRight, Landmark, GraduationCap, CalendarDays, Languages, Sigma,
  BookOpen, Users, Lock, LockOpen, Printer, Eye, RefreshCw, Send, FileCheck2,
  QrCode, Rows3, Columns3, Sparkles, Bot, GitBranch, ArrowRight, Ban, KeyRound,
  ListChecks, Clock, MapPin, Building2, ScrollText, Scale, BadgeCheck, Info,
} from "lucide-react";
import { api } from "@/lib/school/api";
import {
  Panel, KpiCard, Button, Select, Modal, Field, Banner, StatusChip, EmptyState,
  LoadingSkeleton, ErrorState, InlineLoader, useApi,
} from "../shared";
// @ts-ignore — tiny pure-JS QR encoder (no types shipped); renders real scannable QR
import qrcode from "qrcode-generator";

/* ---------- real QR — §9.3 "per-student answer key + QR on every copy" ---------- */
export function QRCodeBadge({ data, size = 64, label }: { data: string; size?: number; label?: string }) {
  const svg = React.useMemo(() => {
    try {
      const qr = qrcode(0, "M");
      qr.addData(data);
      qr.make();
      return qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
    } catch { return null; }
  }, [data]);
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className="rounded border border-lx-border bg-white p-1"
        style={{ width: size, height: size }}
        dangerouslySetInnerHTML={{ __html: svg ? svg.replace("<svg ", `<svg width="100%" height="100%" `) : "" }}
      />
      {label && <span className="text-center text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>}
    </div>
  );
}

const HEALTH_STYLE: Record<string, { chip: string; label: string }> = {
  verified: { chip: "bg-emerald-50 text-emerald-700 border-emerald-200", label: "Verified" },
  partial: { chip: "bg-amber-50 text-amber-700 border-amber-200", label: "Partially verified" },
  needs_review: { chip: "bg-rose-50 text-rose-700 border-rose-200", label: "Needs review" },
};
const TRACK_STYLE: Record<string, { chip: string; label: string; dot: string }> = {
  active: { chip: "bg-emerald-50 text-emerald-700 border-emerald-200", label: "Active", dot: "bg-emerald-500" },
  transitional: { chip: "bg-amber-50 text-amber-700 border-amber-200", label: "Transitional", dot: "bg-amber-500" },
  legacy: { chip: "bg-orange-50 text-orange-700 border-orange-200", label: "Legacy", dot: "bg-orange-500" },
  retired: { chip: "bg-slate-100 text-slate-500 border-slate-300", label: "Retired", dot: "bg-slate-400" },
};
const SET_COLORS: Record<string, string> = {
  A: "bg-blue-600", B: "bg-amber-500", C: "bg-violet-600", D: "bg-rose-500", E: "bg-cyan-600", F: "bg-lime-600",
  Single: "bg-slate-500",
};
const setBg = (s?: string) => SET_COLORS[s || "Single"] || "bg-slate-500";

/* ============================================================ §4A SMART PRESET ENGINE */
export function SmartPresetEngineView({ onOpenGenerator }: { onOpenGenerator: (scope: any) => void }) {
  const [country, setCountry] = React.useState<string>("");
  const [boardCode, setBoardCode] = React.useState<string>("");
  const [level, setLevel] = React.useState<string>("");
  const [examType, setExamType] = React.useState<string>("");
  const [subjectId, setSubjectId] = React.useState<number | "">("");
  const cascade = useApi<any>("/api/assessment/presets");
  const resolved = useApi<any>(
    boardCode && level && examType
      ? `/api/assessment/presets/resolve?board=${encodeURIComponent(boardCode)}&level=${level}&exam_type=${encodeURIComponent(examType)}${subjectId ? `&subject_id=${subjectId}` : ""}`
      : null,
    [boardCode, level, examType, subjectId],
  );

  const countries: any[] = cascade.data?.countries || [];
  const selCountry = countries.find(c => c.country_code === country) || null;
  const boards: any[] = selCountry?.boards || [];
  const nationalTypes: string[] = cascade.data?.exam_types?.national || [];
  const schoolVerified: any[] = cascade.data?.exam_types?.school_verified || [];
  const schoolScaled: any[] = cascade.data?.exam_types?.school_scaled || [];
  const levels: string[] = (cascade.data?.levels || []).filter((l: string) => l.startsWith("G"));

  const r: any = resolved.data;
  const locked = r && !r.resolved.generation_ready;
  const subjects: any[] = r?.subjects_offered || [];

  /* compliance meter — tracks the teacher's deviations from the official pattern */
  const [deviations, setDeviations] = React.useState<string[]>([]);
  React.useEffect(() => { setDeviations([]); }, [boardCode, level, examType, subjectId]);
  const toggleDeviation = (d: string) =>
    setDeviations(ds => ds.includes(d) ? ds.filter(x => x !== d) : [...ds, d]);

  const Step = ({ n, title, children, done }: any) => (
    <div className={`min-w-0 rounded-xl border p-3 ${done ? "border-lx-primary/40 bg-lx-selected/40" : "border-lx-border bg-white"}`}>
      <div className="flex items-center gap-1.5">
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-extrabold ${done ? "bg-lx-primary text-white" : "bg-slate-100 text-slate-500"}`}>{n}</span>
        <span className="text-[12px] font-bold text-lx-navy">{title}</span>
        {done && <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-lx-positive" />}
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Smart Preset Engine — one selection loads everything else">
        Choose <b>country / board → curriculum track → level → exam type</b>. The preset engine auto-configures subjects, papers,
        sections, chapter weightage (TOS), difficulty profiles for Sets A/B/C, marking &amp; grading, instructions, the calendar window
        and languages — <b>each item showing its source and verification date</b>. School exam types (opener, CAT, mid-term, end-term,
        mock, pre-board, promotion) are templates scaled from the national pattern. The generator reads <b>only verified preset
        fields</b> — unverified items block generation with a clear message instead of guessing.
      </Banner>

      {/* the four selections */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Step n={1} title="Country / board" done={!!boardCode}>
          <Select value={country} onChange={v => { setCountry(v); setBoardCode(""); }}
            options={[{ value: "", label: "Select country" }, ...countries.map(c => ({ value: c.country_code, label: c.country_name }))]}
            placeholder="Country / region" />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {boards.map(b => (
              <button key={b.code} onClick={() => setBoardCode(b.code)}
                className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${boardCode === b.code ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:bg-slate-50"}`}>
                {b.code}
              </button>
            ))}
            {selCountry && !selCountry.generation_ready && (
              <span className="text-[10px] font-semibold text-rose-600">catalog only — see Curriculum Packs</span>
            )}
          </div>
        </Step>
        <Step n={2} title="Curriculum track" done={!!boardCode}>
          <div className="rounded-lg border border-lx-border bg-slate-50/60 px-2.5 py-2 text-[11.5px] leading-snug text-lx-ink">
            {boardCode ? (r?.resolved?.track
              ? <span><b>{r.resolved.track.name}</b> — <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${TRACK_STYLE[r.resolved.track.status]?.chip || ""}`}><span className={`h-1.5 w-1.5 rounded-full ${TRACK_STYLE[r.resolved.track.status]?.dot || "bg-slate-400"}`} />{TRACK_STYLE[r.resolved.track.status]?.label}</span><span className="mt-1 block text-[10.5px] text-slate-500">{r.resolved.track.cohort_rule}</span></span>
              : <span className="text-slate-400">Track resolves with the level…</span>)
              : <span className="text-slate-400">Suggested automatically from the cohort rule once a board is chosen — old and new curricula never mix (§10 cohort-aware tracks).</span>}
          </div>
        </Step>
        <Step n={3} title="Level + pathway" done={!!level}>
          <div className="flex flex-wrap gap-1">
            {levels.map(l => (
              <button key={l} onClick={() => setLevel(l)}
                className={`rounded-lg border px-2.5 py-1 text-[11.5px] font-bold transition-colors ${level === l ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:bg-slate-50"}`}>
                {l.startsWith("G") ? `Grade ${l.slice(1)}` : l}
              </button>
            ))}
          </div>
        </Step>
        <Step n={4} title="Exam type" done={!!examType}>
          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
            <div className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">National / board</div>
            {nationalTypes.map(t => (
              <button key={t} onClick={() => setExamType(t)}
                className={`flex w-full items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left text-[11.5px] font-semibold transition-colors ${examType === t ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:bg-slate-50"}`}>
                {t}{examType === t && <ChevronRight className="h-3 w-3 shrink-0" />}
              </button>
            ))}
            <div className="pt-1 text-[9.5px] font-bold uppercase tracking-wide text-slate-400">School — verified internal patterns</div>
            {schoolVerified.map(t => (
              <button key={t.exam_type} onClick={() => setExamType(t.exam_type)}
                className={`flex w-full items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left text-[11.5px] font-semibold transition-colors ${examType === t.exam_type ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:bg-slate-50"}`}>
                <span className="min-w-0 truncate">{t.exam_type}</span>
                <span className="shrink-0 text-[9.5px] font-medium text-slate-400">{t.total_marks}m · {t.duration_minutes}min</span>
              </button>
            ))}
            <div className="pt-1 text-[9.5px] font-bold uppercase tracking-wide text-slate-400">School — scaled from the national pattern</div>
            {schoolScaled.map(t => (
              <button key={t.exam_type} onClick={() => setExamType(t.exam_type)}
                className={`flex w-full items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left text-[11.5px] font-semibold transition-colors ${examType === t.exam_type ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-dashed border-lx-border bg-white text-lx-ink hover:bg-slate-50"}`}>
                <span className="min-w-0 truncate">{t.exam_type}</span>
                <span className="shrink-0 text-[9.5px] font-medium text-slate-400">{t.marks}m</span>
              </button>
            ))}
          </div>
        </Step>
      </div>

      {/* resolved preset */}
      {resolved.loading && <Panel title="Resolving preset…"><LoadingSkeleton rows={5} /></Panel>}
      {resolved.error && <ErrorState message={resolved.error} onRetry={resolved.reload} />}
      {locked && r && (
        <Banner tone="danger" title="Generation locked for this pack">
          {r.restrictions?.[0]} Open the <b>Curriculum Packs</b> tab to see the ingestion workflow — a country subject-matter reviewer
          must approve the registry before any paper can be generated for this board.
        </Banner>
      )}
      {r && !resolved.loading && (
        <React.Fragment>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Pattern" value={r.blueprint.code} context={`${r.blueprint.total_marks} marks · ${r.blueprint.duration_minutes} min`} icon={FileCheck2} />
            <KpiCard label="Kind" value={r.resolved.kind === "national" ? "National pattern" : r.resolved.kind === "school-verified" ? "School pattern" : "Scaled template"} context={r.resolved.scaled_from ? `from ${r.resolved.scaled_from.split("→")[0]}` : r.blueprint.source?.slice(0, 40)} icon={ScrollText} />
            <KpiCard label="Subjects offered" value={subjects.length} context={`${r.resolved.grade_names.join(", ")} · ${r.resolved.academic_year}`} icon={BookOpen} />
            <KpiCard label="Pack health" value={HEALTH_STYLE[r.resolved.pack_health]?.label || r.resolved.pack_health} context={r.resolved.generation_ready ? "generation unlocked" : "generation locked (§4A.3)"} icon={ShieldCheck} />
          </div>

          <Panel title="Auto-loaded configuration" subtitle="Everything the preset engine loads from the four selections — with source and verification beside each item"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Select value={String(subjectId)} onChange={v => setSubjectId(v === "" ? "" : Number(v))}
                  options={[{ value: "", label: "All subjects (TOS needs one)" }, ...subjects.map(s => ({ value: String(s.id), label: s.name }))]} placeholder="Subject" />
              </div>
            }>
            <div className="grid gap-3 xl:grid-cols-2">
              {/* sections */}
              <div className="min-w-0 rounded-xl border border-lx-border bg-white p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><Sigma className="h-3.5 w-3.5" /> Papers &amp; sections</div>
                <div className="mt-1.5 text-[11.5px] text-lx-ink">
                  {r.papers.map((p: any) => (
                    <div key={p.code} className="flex flex-wrap items-baseline gap-x-2">
                      <b className="text-lx-navy">{p.paper}</b>
                      <span>{p.max_marks} marks · {p.duration_minutes} min · {p.code}</span>
                      {p.verified && <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-700">verified</span>}
                    </div>
                  ))}
                </div>
                <div className="mt-2 space-y-1">
                  {r.sections.map((s: any, i: number) => (
                    <div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/70 px-2.5 py-1.5 text-[11.5px]">
                      <span className="min-w-0 truncate font-semibold text-lx-navy" title={s.title}>{s.title}</span>
                      <span className="shrink-0 text-slate-500">{s.count} × {s.marks_each}m · {s.type}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 break-words text-[10.5px] text-slate-400">Source: {r.blueprint.source}{r.blueprint.verified_at ? ` · verified ${String(r.blueprint.verified_at).slice(0, 10)} by ${r.blueprint.verified_by}` : ""}</div>
              </div>
              {/* TOS */}
              <div className="min-w-0 rounded-xl border border-lx-border bg-white p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><ListChecks className="h-3.5 w-3.5" /> Weightage — Table of Specifications</div>
                {r.tos.rows?.length ? (
                  <React.Fragment>
                    <div className="mt-1.5 space-y-1">
                      {r.tos.rows.map((t: any, i: number) => (
                        <div key={i} className="flex items-center gap-2 text-[11.5px]">
                          <span className="w-14 shrink-0 text-right font-bold text-lx-navy">{t.marks}m</span>
                          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-lx-primary" style={{ width: `${(t.marks / r.blueprint.total_marks) * 100}%` }} />
                          </div>
                          <span className="min-w-0 truncate text-lx-ink" title={t.chapter}>{t.chapter}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-1.5 text-[10.5px] text-slate-500">Sums to {r.tos.sums_to} / {r.blueprint.total_marks} marks · {r.tos.source}</div>
                  </React.Fragment>
                ) : <p className="mt-1.5 text-[11.5px] text-slate-400">{r.tos.note}</p>}
              </div>
              {/* difficulty profiles */}
              <div className="min-w-0 rounded-xl border border-lx-border bg-white p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><Sigma className="h-3.5 w-3.5" /> Difficulty profile — Sets A / B / C</div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {r.difficulty_profiles.map((p: any) => (
                    <div key={p.set} className="rounded-lg border border-lx-border p-2 text-center">
                      <div className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold text-white ${setBg(p.set)}`}>{p.set}</div>
                      <div className="mt-1 text-[10.5px] font-bold text-lx-navy">{p.purpose}</div>
                      <div className="mt-1 text-[9.5px] leading-tight text-slate-500">{p.easy}% easy<br />{p.medium}% medium<br />{p.hard}% hard</div>
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 text-[10.5px] text-slate-400">Defaults per the authoring standard — editable; equal-difficulty sets are available for seating-based anti-copying.</div>
              </div>
              {/* calendar + languages + grading */}
              <div className="min-w-0 rounded-xl border border-lx-border bg-white p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><CalendarDays className="h-3.5 w-3.5" /> Calendar window · grading · languages</div>
                <div className="mt-1.5 space-y-1">
                  {r.calendar_window.slice(0, 4).map((c: any, i: number) => (
                    <div key={i} className="flex min-w-0 items-center justify-between gap-2 text-[11px]">
                      <span className="min-w-0 truncate text-lx-ink" title={c.title}>{c.title}</span>
                      <span className="shrink-0 text-slate-400">{c.start}{c.end && c.end !== c.start ? ` → ${c.end}` : ""}{c.status === "official" ? " · official" : ""}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 border-t border-lx-border pt-1.5 text-[11px] text-lx-ink"><b>Grading:</b> {r.marking_and_grading.grading}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <Languages className="h-3.5 w-3.5 text-slate-400" />
                  {r.languages.map((l: string) => <span key={l} className="rounded-full bg-lx-selected px-2 py-0.5 text-[10px] font-bold text-lx-primary">{l}</span>)}
                </div>
              </div>
            </div>
          </Panel>

          {/* compliance meter */}
          <Panel title="Compliance Meter" subtitle="Every deviation from the official pattern is tracked — one click restores the board pattern"
            actions={
              <div className="flex items-center gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${deviations.length === 0 ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
                  {deviations.length === 0 ? `Matches board pattern: 100%` : `${deviations.length} deviation${deviations.length > 1 ? "s" : ""}`}
                </span>
                <Button size="sm" variant="outline" icon={RefreshCw} disabled={!deviations.length}
                  onClick={() => setDeviations([])}>Restore official pattern</Button>
              </div>
            }>
            <div className="flex flex-wrap gap-1.5">
              {["Adjust section counts", "Change marks per question", "Drop a section", "Change difficulty mix", "Swap a chapter's weightage"].map(d => (
                <button key={d} onClick={() => toggleDeviation(d)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${deviations.includes(d) ? "border-amber-300 bg-amber-50 text-amber-700" : "border-lx-border bg-white text-lx-ink hover:bg-slate-50"}`}>
                  {deviations.includes(d) ? "✓ " : "+ "}{d}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11.5px] leading-snug text-slate-500">
              In the generator (stage 2) every customization updates this meter live — the paper always reports how closely it matches
              the verified board blueprint. {r.compliance.note}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-lx-border pt-3">
              <p className="min-w-0 flex-1 text-[11.5px] text-lx-ink">
                {locked
                  ? "Generation is locked for this pack (needs review). Verified packs open the generator with this configuration pre-applied."
                  : "Opens the generator with the board, grade, subject and the board-aligned blueprint pre-selected — you review and confirm before anything generates."}
              </p>
              <Button variant="primary" icon={Wand2} disabled={locked || !boardCode || !level || !examType}
                onClick={() => onOpenGenerator({
                  board_code: boardCode, level, exam_type: examType,
                  subject_id: subjectId || null, pattern: r.blueprint.code,
                  board_id: (boards.find((b: any) => b.code === boardCode) || {}).id,
                })}>
                Generate with this preset
              </Button>
            </div>
          </Panel>
        </React.Fragment>
      )}
    </div>
  );
}

/* ============================================================ §10 CURRICULUM PACKS */
export function CurriculumPacksView() {
  const packsQ = useApi<any>("/api/assessment/packs");
  const packs: any[] = packsQ.data?.packs || [];
  const [sel, setSel] = React.useState<string>("");
  React.useEffect(() => { if (!sel && packs.length) setSel(packs[0].country_code); }, [packs.length, sel]);
  const pack = packs.find(p => p.country_code === sel) || null;
  const statusLegend: any[] = packsQ.data?.status_legend || [];
  const healthLegend: any[] = packsQ.data?.health_legend || [];

  if (packsQ.loading) return <Panel title="Curriculum packs"><LoadingSkeleton rows={6} /></Panel>;
  if (packsQ.error) return <ErrorState message={packsQ.error} onRetry={packsQ.reload} />;

  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Curriculum packs — cohort-aware, never old-and-new mixed">
        Curriculum is modelled per <b>learner cohort</b>, not just board + grade: <b>country → education system → curriculum track →
        level → subject → strand</b>, with a cohort rule that suggests the right track for a class. Tracks carry a lifecycle status —
        <b> active · transitional · legacy · retired</b> — so mid-reform systems (Kenya, Uganda, Tanzania, Ghana) can run old and new
        curricula side by side without ever mixing retired content into a current-year paper. Every pack shows <b>Pack Health</b>;
        where a pack is incomplete the app says so and restricts generation to verified subjects instead of guessing.
      </Banner>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Country packs catalogued" value={packs.length} context="India · International · Kenya · Uganda · Tanzania · Ghana · Nigeria · South Africa" icon={Globe2} />
        <KpiCard label="Generation-ready packs" value={packs.filter(p => p.pack_health === "verified").length} context="verified against official documents" icon={BadgeCheck} />
        <KpiCard label="Curriculum tracks modelled" value={packs.reduce((t, p) => t + p.tracks.length, 0)} context="with lifecycle status + cohort rules" icon={GitBranch} />
        <KpiCard label="Africa waves in progress" value={packs.filter(p => ["KE", "UG", "TZ", "GH", "NG", "ZA"].includes(p.country_code)).length} context="wave 1 (KE UG TZ GH) + wave 2 (NG ZA) — needs review" icon={MapPin} />
      </div>

      {/* country cards */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {packs.map(p => (
          <button key={p.country_code} onClick={() => setSel(p.country_code)}
            className={`min-w-0 rounded-xl border p-3 text-left transition-colors ${sel === p.country_code ? "border-lx-primary bg-lx-selected/50" : "border-lx-border bg-white hover:bg-slate-50"}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-bold text-lx-navy">{p.country_name}</span>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${HEALTH_STYLE[p.pack_health]?.chip}`}>{HEALTH_STYLE[p.pack_health]?.label}{p.verified_on ? ` ${String(p.verified_on).slice(0, 4)}` : ""}</span>
            </div>
            <p className="mt-1 line-clamp-2 break-words text-[10.5px] leading-snug text-slate-500">{p.education_system}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {p.tracks.slice(0, 3).map(t => (
                <span key={t.code} className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${TRACK_STYLE[t.status]?.chip}`}>{t.code}</span>
              ))}
              {p.tracks.length > 3 && <span className="text-[9px] font-semibold text-slate-400">+{p.tracks.length - 3}</span>}
            </div>
          </button>
        ))}
      </div>

      {pack && (
        <React.Fragment>
          <div className="grid gap-3 xl:grid-cols-3">
            <Panel title={`${pack.country_name} — curriculum tracks`} subtitle="Lifecycle status · cohort rule · last exam year"
              className="xl:col-span-2">
              <div className="space-y-2">
                {pack.tracks.map(t => (
                  <div key={t.id} className="min-w-0 rounded-xl border border-lx-border bg-white p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${TRACK_STYLE[t.status]?.chip}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${TRACK_STYLE[t.status]?.dot}`} />{TRACK_STYLE[t.status]?.label}
                      </span>
                      <span className="text-[13px] font-bold text-lx-navy">{t.name}</span>
                      {t.last_exam_year && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700">last exam {t.last_exam_year}</span>}
                      {t.starts && <span className="text-[10.5px] text-slate-400">from {t.starts}</span>}
                    </div>
                    <p className="mt-1 break-words text-[11.5px] leading-snug text-lx-ink"><b>Cohort rule:</b> {t.cohort_rule}</p>
                    {t.note && <p className="mt-0.5 break-words text-[11px] leading-snug text-slate-500">{t.note}</p>}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-400">
                      <span className="inline-flex items-center gap-1"><GraduationCap className="h-3 w-3" />{t.levels}</span>
                      {t.source_name && <span className="inline-flex items-center gap-1"><Landmark className="h-3 w-3" />{t.source_name}</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {statusLegend.map((l: any) => (
                  <div key={l.status} className="rounded-lg bg-slate-50/70 px-2.5 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${TRACK_STYLE[l.status]?.dot}`} />
                      <b className="text-[11.5px] text-lx-navy">{l.status} — {l.meaning}</b>
                    </div>
                    <span className="text-[10.5px] text-slate-500">{l.behaviour}</span>
                  </div>
                ))}
              </div>
            </Panel>
            <div className="space-y-3">
              <Panel title="Official source map" subtitle="What to ingest, from whom — §10A">
                <div className="space-y-2 text-[11.5px]">
                  {pack.sources.map((s: any, i: number) => (
                    <div key={i} className="min-w-0 rounded-lg border border-lx-border bg-white px-2.5 py-2">
                      <div className="text-[11px] font-bold text-lx-navy">{s.item}</div>
                      <div className="text-[10.5px] text-slate-500">{s.source}{s.url ? ` · ${s.url}` : ""}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-2 space-y-1 border-t border-lx-border pt-2 text-[11px]">
                  <div><b className="text-lx-navy">Curriculum body:</b> <span className="text-lx-ink">{pack.curriculum_body}</span></div>
                  <div><b className="text-lx-navy">Exam body:</b> <span className="text-lx-ink">{pack.exam_body}</span></div>
                  <div><b className="text-lx-navy">Also:</b> <span className="text-lx-ink">{pack.other_authorities}</span></div>
                  <div><b className="text-lx-navy">Languages:</b> <span className="text-lx-ink">{pack.languages}</span></div>
                  <div><b className="text-lx-navy">Calendar:</b> <span className="text-lx-ink">{pack.calendar_note}</span></div>
                </div>
              </Panel>
              <Panel title="Pack Health" subtitle="Delivery honesty on every selection screen">
                <div className="space-y-1.5">
                  {healthLegend.map((l: any) => (
                    <div key={l.health} className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${HEALTH_STYLE[l.health]?.chip}`}>
                      <b>{HEALTH_STYLE[l.health]?.label}</b> — <span className="font-medium">{l.meaning}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11px] leading-snug text-slate-500">{pack.note}</p>
              </Panel>
            </div>
          </div>

          <div className="grid gap-3 xl:grid-cols-2">
            <Panel title="Country dossier" subtitle="Reported status → registry action (verify before publishing)">
              <div className="space-y-2">
                {pack.dossier.map((d: any, i: number) => (
                  <div key={i} className="min-w-0 rounded-lg border border-lx-border bg-white p-2.5">
                    <div className="text-[12px] font-bold text-lx-navy">{d.item}</div>
                    <p className="mt-0.5 break-words text-[11px] leading-snug text-lx-ink">{d.reported_status}</p>
                    <p className="mt-0.5 break-words text-[10.5px] leading-snug text-slate-500"><b>Registry:</b> {d.registry_action}</p>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="Ingestion workflow" subtitle="How a pack becomes verified — human review, never model memory">
              <ol className="space-y-2.5">
                {[
                  ["Collect official documents", "Ministry circulars, curriculum body designs/syllabi, examination council regulations and specimen papers.", Landmark],
                  ["Curriculum Agent drafts registry rows", "Parsed from the documents with source citations — never typed from model memory.", Bot],
                  ["Country subject-matter reviewer approves", `For ${pack.country_name}: ${pack.pack_health === "verified" ? "approved (" + pack.verified_by + ", " + pack.verified_on + ")" : "PENDING — this pack is generation-locked until approval"}.`, Scale],
                  ["Version + monitor", "effective_from, change_log, verified_by/on; official sites watched for circulars — a review task opens, nothing auto-publishes.", ScrollText],
                  ["Pack Health published", "Verified (date) / Partially verified / Needs review — shown on every selection screen; a change radar opens review tasks when circulars change.", BadgeCheck],
                ].map(([t, d, Icon]: any, i: number) => (
                  <li key={t} className="flex items-start gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-lx-selected text-lx-primary"><Icon className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-bold text-lx-navy">{i + 1}. {t}</span>
                      <span className="block break-words text-[11.5px] leading-snug text-lx-ink">{d}</span>
                    </span>
                  </li>
                ))}
              </ol>
              {!!pack.capabilities.length && (
                <React.Fragment>
                  <div className="mt-3 border-t border-lx-border pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Africa-specific capabilities prepared for this pack</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {pack.capabilities.map((c: string) => <span key={c} className="rounded-full bg-lx-selected px-2.5 py-1 text-[10.5px] font-semibold text-lx-primary">{c}</span>)}
                  </div>
                </React.Fragment>
              )}
            </Panel>
          </div>
        </React.Fragment>
      )}
    </div>
  );
}

/* ============================================================ §9 ALLOTMENT BOARD */
const DELIVERY_MODES = [
  { mode: "M1", title: "Multiple sets", desc: "N papers (A–F) + N keys, allotted to students", use: "Anti-copying · difficulty tracks · makeup" },
  { mode: "M2", title: "Single paper", desc: "One paper, one key — same for every student", use: "Practice tests · small classes" },
  { mode: "M3", title: "Single paper, shuffled", desc: "Unique question/option order per student + per-student key", use: "Anti-copying without extra papers" },
  { mode: "M4", title: "Hybrid", desc: "Sets A/B/C, each also shuffled per student", use: "High-stakes exams · large halls" },
];
export function AllotmentBoardView({ onOpenPaper }: { onOpenPaper?: (id: number) => void }) {
  /* paper picker — finalized/approved groups with sets (studio assessments list) */
  const papersQ = useApi<any>("/api/studio/assessments");
  const papers: any[] = (papersQ.data?.rows || []).filter((p: any) => ["Finalized", "Approved"].includes(p.status) && p.artifact_type !== "QUIZ" && p.set_code);
  const groups = React.useMemo(() => {
    const m = new Map<string, any[]>();
    for (const p of papers) {
      const k = p.paper_group || `solo-${p.id}`;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(p);
    }
    return [...m.values()].map(g => ({
      group: g[0].paper_group || null,
      lead: g.find(x => x.set_code === "A") || g[0],
      sets: g.filter(x => x.set_code).sort((a, b) => a.set_code.localeCompare(b.set_code)),
      title: g[0].title?.replace(/ — Set [A-F]$/, ""),
      grade: g[0].grade_name, subject: g[0].subject_name, status: g[0].status,
    })).filter(g => g.sets.length > 0).sort((a, b) => (b.lead.id || 0) - (a.lead.id || 0)).slice(0, 12);
  }, [papers.length]);
  const [groupId, setGroupId] = React.useState<string>("");
  React.useEffect(() => { if (!groupId && groups.length) setGroupId(String(groups[0].lead.id)); }, [groups.length, groupId]);
  const selGroup = groups.find(g => String(g.lead.id) === groupId) || null;
  const leadPaper = selGroup?.lead;

  /* sections of the paper's grade */
  const [sectionId, setSectionId] = React.useState<number | "">("");
  const sectionsQ = useApi<any>(leadPaper ? `/api/assessment/assign/context?grade_id=${leadPaper.grade_id}` : null, [leadPaper?.grade_id]);
  const sections: any[] = sectionsQ.data?.sections || [];
  React.useEffect(() => { setSectionId(""); }, [groupId]);
  React.useEffect(() => { if (!sectionId && sections.length) setSectionId(sections[0].id); }, [sections.length, sectionId, groupId]);

  /* board config */
  const [delivery, setDelivery] = React.useState("M1");
  const [rule, setRule] = React.useState("seating");
  const [rollRule, setRollRule] = React.useState("mod_n");
  const [modN, setModN] = React.useState(3);
  const [seed, setSeed] = React.useState(20261027);
  const [cols, setCols] = React.useState(8);
  const [sparePct, setSparePct] = React.useState(5);
  const [absentees, setAbsentees] = React.useState<Set<number>>(new Set());
  const [overrides, setOverrides] = React.useState<Record<number, string>>({});
  const [special, setSpecial] = React.useState<any[]>([]);
  const [allowPerformance, setAllowPerformance] = React.useState(false);
  const [preview, setPreview] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [lockInfo, setLockInfo] = React.useState<any>(null);
  const [qrFor, setQrFor] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");

  const body = React.useMemo(() => ({
    section_id: sectionId || undefined,
    rule, roll_rule: rule === "roll_rule" ? rollRule : undefined,
    mod_n: modN, seed, cols, spare_pct: sparePct,
    absentees: [...absentees], overrides,
    special, allow_performance: allowPerformance,
  }), [sectionId, rule, rollRule, modN, seed, cols, sparePct, absentees, overrides, special, allowPerformance]);

  const fetchPreview = React.useCallback(async () => {
    if (!leadPaper || !sectionId) { setPreview(null); return; }
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/assessment/papers/${leadPaper.id}/allotment/preview`, { method: "POST", body: JSON.stringify(body) });
      setPreview(r);
    } catch (e: any) { setErr(e.message); setPreview(null); }
    finally { setBusy(false); }
  }, [leadPaper?.id, JSON.stringify(body)]);
  React.useEffect(() => { fetchPreview(); }, [leadPaper?.id, sectionId, rule, rollRule, modN, seed, cols, sparePct, absentees.size, Object.keys(overrides).length, special.length, allowPerformance]);

  const lock = async () => {
    if (!leadPaper || !sectionId) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/assessment/papers/${leadPaper.id}/allotment/lock`, { method: "POST", body: JSON.stringify({ ...body, override_reason: reason || undefined }) });
      setLockInfo(r); setReason("");
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const toggleAbsent = (id: number) => setAbsentees(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const setOverride = (id: number, set: string) => setOverrides(o => { const n = { ...o }; if (set) n[id] = set; else delete n[id]; return n; });

  const seats: any[] = preview?.seats || [];
  const rules = [
    { key: "roll_rule", label: "By roll rule", icon: Users, desc: "odd/even · roll mod N · ranges · alphabetical · by section" },
    { key: "seating", label: "Seating-aware", icon: LayoutGrid, desc: "adjacent seats never share a set (recommended)" },
    { key: "manual", label: "Manual", icon: ListChecks, desc: "assign every student by hand / bulk / CSV" },
    { key: "random_seed", label: "Random + seed", icon: Sparkles, desc: "balanced draw; seed stored for audit & reproduction" },
    { key: "performance", label: "Performance-based", icon: Ban, desc: "OFF by default — a pedagogical choice, flagged" },
  ];

  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Set Allotment Board — from sets to seats in one screen">
        Choose the delivery mode (<b>M1 multiple sets · M2 single paper · M3 shuffled per student · M4 hybrid</b>), pick the allotment
        rule (roll number, <b>seating-aware</b>, manual, random with seed), preview the hall board with live counts and adjacency
        warnings, re-balance for absentees, then <b>lock the allotment</b> — a hash-chained custody event. Changes after lock need an
        Exam Cell reason. Per-set print quantities include the spare percentage; every student copy carries a QR with
        (paper, student, seed) for reproducibility.
      </Banner>

      {/* 1. paper group */}
      <Panel title="1 · Paper group" subtitle="Approved / finalized groups with their sets — the board allots these to a section">
        {papersQ.loading ? <LoadingSkeleton rows={3} /> : !groups.length ? (
          <EmptyState title="No finalized multi-set papers yet" description="Generate a paper with sets A/B/C and finalize it (Saved Papers → Finalize) — the board allots those sets to a class." icon={LayoutGrid} />
        ) : (
          <div className="flex flex-wrap gap-2">
            {groups.map(g => (
              <button key={g.lead.id} onClick={() => setGroupId(String(g.lead.id))}
                className={`min-w-0 max-w-full rounded-xl border p-2.5 text-left transition-colors ${String(g.lead.id) === groupId ? "border-lx-primary bg-lx-selected/50" : "border-lx-border bg-white hover:bg-slate-50"}`}>
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[12.5px] font-bold text-lx-navy">{g.title || g.lead.title}</span>
                  {g.sets.map(s => <span key={s.id} className={`rounded px-1.5 py-0.5 text-[9.5px] font-extrabold text-white ${setBg(s.set_code)}`}>{s.set_code}</span>)}
                </div>
                <div className="mt-0.5 text-[10.5px] text-slate-400">{g.grade} · {g.subject} · {g.group || "single"} · {g.status}</div>
              </button>
            ))}
          </div>
        )}
      </Panel>

      {leadPaper && (
        <React.Fragment>
          {/* 2. delivery mode + section */}
          <div className="grid gap-3 xl:grid-cols-2">
            <Panel title="2 · Delivery mode" subtitle="§9.1 — how papers reach students">
              <div className="grid gap-2 sm:grid-cols-2">
                {DELIVERY_MODES.map(m => (
                  <button key={m.mode} onClick={() => setDelivery(m.mode)}
                    className={`min-w-0 rounded-xl border p-2.5 text-left transition-colors ${delivery === m.mode ? "border-lx-primary bg-lx-selected/50" : "border-lx-border bg-white hover:bg-slate-50"}`}>
                    <div className="flex items-center gap-1.5">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white ${delivery === m.mode ? "bg-lx-primary" : "bg-slate-400"}`}>{m.mode}</span>
                      <span className="text-[12.5px] font-bold text-lx-navy">{m.title}</span>
                    </div>
                    <p className="mt-0.5 break-words text-[11px] leading-snug text-lx-ink">{m.desc}</p>
                    <p className="mt-0.5 text-[10px] text-slate-400">{m.use}</p>
                  </button>
                ))}
              </div>
              <div className="mt-2.5 rounded-lg bg-slate-50/70 px-2.5 py-2 text-[11px] leading-snug text-lx-ink">
                <b>Shuffle safeguards (M3/M4, enforced by the engine):</b> shuffle question order within sections ✓ · shuffle MCQ options
                (all/none-of-the-above stay last) ✓ · passages &amp; case studies stay together (pinned groups) ✓ · numeric options stay
                ascending ✓ · per-student answer key + QR on every copy ✓ · optional shuffle within difficulty tiers keeps the
                easy-to-hard flow · marks per section and totals never change · every copy reproduces from (paper, student, seed).
              </div>
            </Panel>
            <Panel title="3 · Section &amp; allotment rule" subtitle="The class roster comes from Student Master (official roll numbers)">
              <div className="flex flex-wrap items-center gap-2">
                <Select value={String(sectionId)} onChange={v => setSectionId(v === "" ? "" : Number(v))}
                  options={[{ value: "", label: "Select section" }, ...sections.map(s => ({ value: String(s.id), label: `${s.name} — ${s.student_count} students` }))]} placeholder="Section" />
                <span className="text-[11px] text-slate-400">{sectionsQ.data?.roll_authority}</span>
              </div>
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {rules.map(rl => (
                  <button key={rl.key} onClick={() => setRule(rl.key)}
                    className={`min-w-0 rounded-lg border p-2 text-left transition-colors ${rule === rl.key ? "border-lx-primary bg-lx-selected/50" : "border-lx-border bg-white hover:bg-slate-50"} ${rl.key === "performance" ? "sm:col-span-2" : ""}`}>
                    <div className="flex items-center gap-1.5">
                      <rl.icon className={`h-3.5 w-3.5 ${rl.key === "performance" ? "text-rose-500" : "text-lx-primary"}`} />
                      <span className="text-[12px] font-bold text-lx-navy">{rl.label}</span>
                      {rl.key === "seating" && <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">recommended</span>}
                      {rl.key === "performance" && <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-600">off by default</span>}
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500">{rl.desc}</p>
                  </button>
                ))}
              </div>
              {rule === "roll_rule" && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Select value={rollRule} onChange={setRollRule} options={[
                    { value: "mod_n", label: "Roll mod N (1→A, 2→B, 3→C …)" },
                    { value: "odd_even", label: "Odd / even" },
                    { value: "ranges", label: "Roll ranges (teacher-defined)" },
                    { value: "alphabetical", label: "Alphabetical" },
                  ]} placeholder="Roll rule" />
                  {rollRule === "mod_n" && <Field label=""><input type="number" min={2} max={6} value={modN} onChange={e => setModN(Number(e.target.value) || 3)} className="w-16 rounded-lg border border-lx-border px-2 py-1.5 text-[12px]" /></Field>}
                </div>
              )}
              {rule === "performance" && (
                <label className="mt-2 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50/60 px-2.5 py-2 text-[11px] text-rose-800">
                  <input type="checkbox" checked={allowPerformance} onChange={e => setAllowPerformance(e.target.checked)} className="accent-rose-600" />
                  I understand this assigns easier sets to weaker students — a pedagogical choice the exam cell will see and the decision is logged.
                </label>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-lx-ink">
                <label className="flex items-center gap-1.5"><Columns3 className="h-3.5 w-3.5 text-slate-400" />Seats per row
                  <input type="number" min={2} max={12} value={cols} onChange={e => setCols(Number(e.target.value) || 8)} className="w-14 rounded-lg border border-lx-border px-2 py-1 text-[12px]" /></label>
                <label className="flex items-center gap-1.5"><Printer className="h-3.5 w-3.5 text-slate-400" />Spare
                  <input type="number" min={0} max={25} value={sparePct} onChange={e => setSparePct(Number(e.target.value) || 0)} className="w-14 rounded-lg border border-lx-border px-2 py-1 text-[12px]" />%</label>
                <label className="flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-slate-400" />Seed
                  <input type="number" value={seed} onChange={e => setSeed(Number(e.target.value) || 1)} className="w-28 rounded-lg border border-lx-border px-2 py-1 text-[12px]" /></label>
              </div>
            </Panel>
          </div>

          {err && <Banner tone="danger" title="Board blocked">{err}</Banner>}

          {/* 4. the board */}
          {busy && !preview ? <Panel title="4 · Allotment board"><LoadingSkeleton rows={5} /></Panel> : preview && (
            <Panel title={`4 · Allotment board — ${preview.hall}`} subtitle={`${preview.algorithm}`}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  {Object.entries(preview.counts).map(([s, n]: any) => (
                    <span key={s} className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold text-white ${setBg(s)}`}>{s} {n}</span>
                  ))}
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${preview.adjacent_same === 0 ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
                    same-set neighbours: {preview.adjacent_same}
                  </span>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${preview.unassigned === 0 ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
                    unassigned: {preview.unassigned}
                  </span>
                </div>
              }>
              {!!preview.warnings.length && (
                <div className="mb-3 space-y-1">
                  {preview.warnings.slice(0, 4).map((w: any, i: number) => (
                    <div key={i} className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="min-w-0 break-words">{w.detail}</span>
                    </div>
                  ))}
                  {preview.warnings.length > 4 && <div className="text-[10.5px] text-slate-400">+{preview.warnings.length - 4} more warnings — switch to the seating-aware rule or adjust overrides to resolve.</div>}
                </div>
              )}
              {/* the grid — R1..Rn seats, roll order, row-major */}
              <div className="overflow-x-auto">
                <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${preview.cols}, minmax(96px, 1fr))` }}>
                  {seats.map((s: any) => {
                    const isAbsent = absentees.has(Number(s.student_id));
                    const ov = overrides[Number(s.student_id)];
                    return (
                      <div key={s.seat} className={`min-w-0 rounded-lg border p-1.5 ${isAbsent ? "border-dashed border-slate-300 bg-slate-50 opacity-60" : "border-lx-border bg-white"}`}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-extrabold text-slate-400">{s.seat}</span>
                          <button title={isAbsent ? "Mark present (re-balance)" : "Mark absent → one-click re-balance"} onClick={() => toggleAbsent(Number(s.student_id))}>
                            {isAbsent ? <Circle className="h-3.5 w-3.5 text-slate-400" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                          </button>
                        </div>
                        <div className="truncate text-[11px] font-semibold text-lx-navy" title={s.name}>{s.name}</div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] text-slate-400">R{s.roll_no}</span>
                          <select value={ov || s.set || ""} onChange={e => setOverride(Number(s.student_id), e.target.value)}
                            className="rounded border border-lx-border bg-white px-1 py-0.5 text-[10px] font-bold text-lx-navy">
                            {preview.sets.map((x: any) => <option key={x.set_code} value={x.set_code}>{x.set_code}</option>)}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {!!preview.absent_seats.length && (
                <div className="mt-2 text-[11px] text-slate-500">
                  <b>Absent ({preview.absent_seats.length}):</b> {preview.absent_seats.map((s: any) => `${s.name} (R${s.roll_no})`).join(" · ")} — marked absent, excluded from counts; the board re-balances instantly.
                </div>
              )}
              {/* lock + outputs */}
              <div className="mt-3 grid gap-3 border-t border-lx-border pt-3 lg:grid-cols-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Per-set print quantities (strength + spare {preview.spare_pct}%)</div>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {preview.print_quantities.map((q: any) => (
                      <span key={q.set} className={`rounded-lg px-2.5 py-1 text-[11.5px] font-bold text-white ${setBg(q.set)}`}>{q.set}: {q.total} <span className="font-medium opacity-80">({q.students} + {q.spare} spare)</span></span>
                    ))}
                  </div>
                  <div className="mt-2 text-[11px] leading-snug text-lx-ink">
                    <b>Allotment sheet per hall:</b> roll, name, seat and set for every student; invigilator copy; answer-key mapping by
                    roll. {preview.note}
                  </div>
                  {lockInfo && (
                    <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-[11px] text-emerald-800">
                      <b>Locked — {lockInfo.event.event_no}</b> · hash {lockInfo.event.hash.slice(0, 20)}… — written to the hash-chained
                      custody ledger. Re-locking needs an Exam Cell reason.
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Exam Cell reason (only needed to re-lock after a lock)"
                      className="min-w-0 flex-1 rounded-lg border border-lx-border px-2.5 py-1.5 text-[11.5px]" />
                    <Button variant="primary" icon={Lock} disabled={busy || preview.unassigned > 0} onClick={lock}>
                      {busy ? <InlineLoader label="Locking" /> : lockInfo ? "Re-lock allotment" : "Lock allotment + print sheets"}
                    </Button>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Student copy preview — QR + per-student key</div>
                  <div className="mt-1.5 flex flex-wrap items-start gap-3 rounded-xl border border-lx-border bg-white p-3">
                    {seats.slice(0, 3).map((s: any) => (
                      <button key={s.seat} onClick={() => setQrFor(s)} className="group flex flex-col items-center gap-1">
                        <QRCodeBadge size={58} data={`${leadPaper.artifact_no}|${s.set}|R${s.roll_no}|${s.student_id}`} />
                        <span className="text-[10px] font-bold text-lx-navy group-hover:underline">R{s.roll_no} · Set {s.set}</span>
                      </button>
                    ))}
                    <div className="min-w-0 flex-1 text-[11px] leading-snug text-lx-ink">
                      Every printed copy carries a QR holding <b>(paper, set, roll, student)</b> and a form code; the same data
                      reproduces the exact shuffled order and the per-student answer key. Click a badge to preview the copy.
                    </div>
                  </div>
                </div>
              </div>
            </Panel>
          )}
        </React.Fragment>
      )}

      {/* QR / student-copy modal */}
      <Modal open={!!qrFor} onClose={() => setQrFor(null)} title="Student copy — fingerprint & key"
        eyebrow={qrFor ? `${leadPaper?.artifact_no} · Set ${qrFor.set} · Roll ${qrFor.roll_no}` : ""}>
        {qrFor && (
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-xl border border-lx-border bg-white p-3">
              <QRCodeBadge size={96} data={`${leadPaper?.artifact_no}|${qrFor.set}|R${qrFor.roll_no}|${qrFor.student_id}`} label="copy fingerprint" />
              <div className="min-w-0 flex-1 space-y-1 text-[12px]">
                <div><b className="text-lx-navy">{qrFor.name}</b> · Roll {qrFor.roll_no} · Seat {qrFor.seat}</div>
                <div className="text-lx-ink">Paper {leadPaper?.artifact_no} · Set {qrFor.set} — {leadPaper?.title}</div>
                <div className="text-[11px] text-slate-500">Form code: {leadPaper?.artifact_no}-{qrFor.set}-R{String(qrFor.roll_no).padStart(2, "0")}-{qrFor.student_id}</div>
                <div className="text-[11px] text-slate-500">Reproducible from (paper, student, seed) — the printed order maps back to canonical question IDs for grading; the answer key for this exact copy is restricted to authorized staff.</div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-slate-400">Distribution (print / portal) runs from the paper's Assign to Students wizard — this board owns the allotment + lock.</p>
              {onOpenPaper && leadPaper && <Button variant="outline" icon={Send} onClick={() => onOpenPaper(leadPaper.id)}>Open paper →</Button>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ============================================================ §11/§12 EXAM LIFECYCLE */
export function ExamLifecycleView() {
  const lifeQ = useApi<any>("/api/assessment/lifecycle");
  const agentsQ = useApi<any>("/api/assessment/agents");
  const custodyQ = useApi<any>("/api/assessment/custody");
  const life = lifeQ.data;
  const states: any[] = life?.states || [];
  const agents: any[] = agentsQ.data?.agents || [];
  const custody: any[] = custodyQ.data?.events || [];
  const chain = custodyQ.data?.chain;

  if (lifeQ.loading || agentsQ.loading) return <Panel title="Exam lifecycle"><LoadingSkeleton rows={6} /></Panel>;
  if (lifeQ.error) return <ErrorState message={lifeQ.error} onRetry={lifeQ.reload} />;

  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Exam lifecycle, roles and the AI agent team">
        Every paper and every exam cycle moves through the same states — <b>a paper cannot skip a state; rejection returns it to the
        previous state with mandatory comments; sealed papers are immutable</b>. Role consoles (Teacher · HOD · Exam Cell · Principal)
        follow the permission matrix, and a team of <b>13 bounded AI agents</b> does the preparation work — with schema-locked
        outputs, full audit logs and <b>human approval at every stage</b>. Nothing auto-releases.
      </Banner>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Papers in the lifecycle" value={life?.live_now?.papers_total ?? 0} context="all drafts, finals and approved sets" icon={FileCheck2} />
        <KpiCard label="Distributions published" value={life?.live_now?.assignments ?? 0} context={`${life?.live_now?.distribution_events ?? 0} per-student events logged`} icon={Send} />
        <KpiCard label="Custody ledger events" value={life?.live_now?.custody_events ?? 0} context={chain?.verified ? "hash chain verified ✓" : "chain check failed"} icon={ShieldCheck} />
        <KpiCard label="AI agents on the team" value={agents.length} context="bounded services, human approval gates" icon={Bot} />
      </div>

      {/* the 15-state chain */}
      <Panel title="Exam cycle state machine" subtitle="15 states · every transition logged · the school's live papers mapped honestly">
        <div className="flex flex-wrap items-stretch gap-1.5">
          {states.map((s, i) => (
            <React.Fragment key={s.state}>
              <div className={`min-w-0 rounded-xl border px-2.5 py-2 ${s.exercised ? "border-lx-primary/50 bg-lx-selected/60" : "border-dashed border-lx-border bg-slate-50/60"}`}>
                <div className="flex items-center gap-1.5">
                  {s.exercised
                    ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    : <Circle className="h-3.5 w-3.5 shrink-0 text-slate-300" />}
                  <span className={`text-[11.5px] font-bold ${s.exercised ? "text-lx-navy" : "text-slate-400"}`}>{s.state}</span>
                </div>
                <div className={`mt-0.5 text-[10px] font-semibold ${s.exercised ? "text-lx-primary" : "text-slate-400"}`}>
                  {s.exercised ? `${s.papers} live` : "in the model"}
                </div>
              </div>
              {i < states.length - 1 && <ArrowRight className="h-3.5 w-3.5 shrink-0 self-center text-slate-300" />}
            </React.Fragment>
          ))}
        </div>
        <p className="mt-2 text-[11.5px] leading-snug text-lx-ink">{life?.rules}</p>
        <p className="mt-1 text-[10.5px] text-slate-400">States not yet exercised (Sealed in Vault → Analytics) activate with the exam-cell workflow — the state machine, custody ledger and permission gates for them are already live.</p>
      </Panel>

      <div className="grid gap-3 xl:grid-cols-2">
        {/* permission matrix */}
        <Panel title="Permission matrix" subtitle="Who can do what — enforced by role on every endpoint">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[11.5px]">
              <thead>
                <tr className="border-b border-lx-border text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="py-1.5 pr-2 font-bold">Action</th>
                  <th className="py-1.5 pr-2 font-bold">Teacher</th>
                  <th className="py-1.5 pr-2 font-bold">HOD</th>
                  <th className="py-1.5 pr-2 font-bold">Exam Cell</th>
                  <th className="py-1.5 pr-2 font-bold">Principal</th>
                  <th className="py-1.5 font-bold">Admin</th>
                </tr>
              </thead>
              <tbody>
                {(life?.permission_matrix || []).map((m: any) => (
                  <tr key={m.action} className="border-b border-lx-border/60">
                    <td className="py-1.5 pr-2 font-semibold text-lx-navy">{m.action}</td>
                    {["Teacher", "HOD", "Exam Cell", "Principal", "Admin"].map(role => {
                      const v = String(m[role] || "—");
                      const bad = v === "No";
                      const good = v.startsWith("Yes");
                      return <td key={role} className={`py-1.5 pr-2 ${bad ? "text-rose-500" : good ? "text-emerald-700 font-semibold" : "text-lx-ink"}`}>{v}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        {/* role consoles */}
        <Panel title="Role consoles" subtitle="Must-have (P0) per role — live features marked">
          <div className="space-y-2">
            {(life?.roles || []).map((role: any) => (
              <div key={role.role} className="min-w-0 rounded-xl border border-lx-border bg-white p-2.5">
                <div className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-lx-primary" />
                  <span className="text-[12.5px] font-bold text-lx-navy">{role.role}</span>
                  <span className="rounded-full bg-lx-selected px-2 py-0.5 text-[10px] font-semibold text-lx-primary">{role.console}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {role.must_have.map((f: string) => {
                    const live = f.includes("(live") || f.includes("live:");
                    return <span key={f} className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${live ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-lx-border bg-white text-lx-ink"}`}>{live ? "✓ " : ""}{f}</span>;
                  })}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {role.should_have.map((f: string) => <span key={f} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">{f}</span>)}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* AI agent team */}
      <Panel title="AI agent team" subtitle={agentsQ.data?.guardrails}>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {agents.map(a => (
            <div key={a.name} className="min-w-0 rounded-xl border border-lx-border bg-white p-3">
              <div className="flex items-center gap-1.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600"><Bot className="h-3.5 w-3.5" /></span>
                <span className="truncate text-[12.5px] font-bold text-lx-navy">{a.name}</span>
              </div>
              <p className="mt-1 break-words text-[11px] leading-snug text-lx-ink">{a.role}</p>
              <div className="mt-1.5 border-t border-lx-border/70 pt-1.5">
                <div className="flex items-start gap-1 text-[10.5px] leading-snug text-slate-500">
                  <BadgeCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                  <span className="min-w-0 break-words"><b className="text-slate-600">Live:</b> {a.live}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-slate-500">{agentsQ.data?.ethics}</p>
      </Panel>

      {/* custody ledger */}
      <Panel title="Chain of custody" subtitle={chain?.algorithm}
        actions={<span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${chain?.verified ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"}`}>{chain?.verified ? "Chain verified" : "Chain broken"}</span>}>
        {!custody.length ? (
          <EmptyState title="No custody events yet" description="Locking an allotment in the Set Allotment Board writes the first hash-chained event. Every later change needs an Exam Cell reason and is fully logged." icon={ShieldCheck} />
        ) : (
          <div className="space-y-1.5">
            {custody.map((e: any) => (
              <div key={e.id} className="min-w-0 rounded-lg border border-lx-border bg-white px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-lx-primary" />
                  <span className="text-[12px] font-bold text-lx-navy">{e.event_no} · {String(e.event_type).replaceAll("_", " ")}</span>
                  <span className="text-[11px] text-lx-ink">{e.detail?.paper} · {e.detail?.section} · by {e.actor}</span>
                  <span className="ml-auto font-mono text-[10px] text-slate-400" title={e.hash}>#{e.hash?.slice(0, 12)}… ← {e.prev_hash?.slice(0, 8) ?? "GENESIS"}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-[10.5px] text-slate-500">
                  {Object.entries(e.detail?.counts || {}).map(([s, n]: any) => <span key={s} className={`rounded px-1.5 font-bold text-white ${setBg(s)}`}>{s}: {n}</span>)}
                  <span>same-set neighbours: {e.detail?.adjacent_same} · absentees: {e.detail?.absentees}</span>
                  {e.detail?.override_reason && <span className="text-amber-700">reason: {e.detail.override_reason}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
