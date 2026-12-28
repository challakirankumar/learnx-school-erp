"use client";
// AI Smart Counsellor — the student's side (Grade 5 and above). One inline workspace with tabs:
// Overview · Assessment · My report · Path Finder · Careers · Roadmap · Opportunities · Ask the counsellor.
import * as React from "react";
import {
  Compass, Sparkles, ClipboardCheck, FileText, Route as RouteIcon, Search, GraduationCap, Award, MessageCircle, ArrowRight, Check, ChevronLeft,
  ChevronRight, Bookmark, BookmarkCheck, Printer, RotateCcw, Send, Loader2, HeartHandshake, Lightbulb, Target, TrendingUp, Clock, Lock, X, Map as MapIcon,
  Brain, Star, CalendarCheck, Info, BookOpen, Users, FolderDown, ShieldCheck, Rocket, Shuffle,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { Hero, Panel, KpiCard, Button, Modal, Field, inputCls, EmptyState, LoadingSkeleton, ErrorState, Banner, UnderlineTabs, useApi } from "../shared";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { post, Radar, ScoreBar, CodeTiles, Ring, Pill, SubHead, Md, RIASEC_META, ORDER } from "./ui";
import { printFullReport, printPortfolio } from "./report-doc";

type Tab = "overview" | "assessment" | "report" | "pathfinder" | "careers" | "roadmap" | "opportunities" | "ask";
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" }, { key: "assessment", label: "Assessment" }, { key: "report", label: "My report" },
  { key: "pathfinder", label: "Path Finder" }, { key: "careers", label: "Careers" }, { key: "roadmap", label: "Roadmap" },
  { key: "opportunities", label: "Exams & scholarships" }, { key: "ask", label: "Ask the counsellor" },
];
const Ctx = React.createContext<{ qs: string; studentId?: number; staff: boolean; lib: any; home: any; reloadHome: () => void; go: (t: Tab, extra?: any) => void; extra: any }>(null as any);
const useCs = () => React.useContext(Ctx);
const greet = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const lakh = (s?: number[] | null) => (s ? `₹${s[0]}L → ₹${s[1]}L` : "Varies");
const OUT_TONE: Record<string, any> = { "Very high": "green", High: "blue", Moderate: "slate", Stable: "violet" };

export function StudentCounsellor({ studentId, embedded = false, onExit }: { studentId?: number; embedded?: boolean; onExit?: () => void }) {
  const qs = studentId ? `?student=${studentId}` : "";
  const home = useApi<any>(`/api/cs/home${qs}`);
  const lib = useApi<any>("/api/cs/library");
  const [tab, setTab] = React.useState<Tab>("overview");
  const [extra, setExtra] = React.useState<any>(null);
  const go = React.useCallback((t: Tab, x?: any) => { setTab(t); setExtra(x ?? null); if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" }); }, []);
  if (home.loading || lib.loading) return <div className="space-y-4">{!embedded && <div className="h-[86px] animate-pulse rounded-[18px] bg-[#E1E5F1]" />}<LoadingSkeleton rows={5} /></div>;
  if (home.error) return <ErrorState message={home.error} onRetry={home.reload} />;
  const h = home.data;
  if (!h.eligible) return (
    <div className="space-y-4">
      {!embedded && <Hero title="AI Smart Counsellor" subtitle="Career discovery and guidance" icon={Compass} />}
      <EmptyState icon={Lock} title="Opens from Grade 5" description={`The AI Smart Counsellor and its assessments are designed for students from Grade 5 upwards. ${h.student.name} is in ${h.student.grade}.`} />
    </div>
  );
  return (
    <Ctx.Provider value={{ qs, studentId, staff: !!studentId, lib: lib.data, home: h, reloadHome: home.reload, go, extra }}>
      <div className="space-y-4">
        {!embedded && (
          <Hero title="AI Smart Counsellor" icon={Compass}
            subtitle={`${h.band.name} · ${h.band.audience} — discover your interests, strengths and the paths that fit you`}
            action={<Button variant="primary" size="sm" icon={MessageCircle} onClick={() => go("ask")}>Ask the counsellor</Button>} />
        )}
        {studentId && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-[12.5px] text-violet-900">
            <span><b>Student view</b> — you are seeing {h.student.name}&apos;s counsellor exactly as they do ({h.student.grade}-{h.student.section}). Anything you try in the chat here is not saved.</span>
            {onExit && <Button size="sm" variant="outline" onClick={onExit}>Back to the student file</Button>}
          </div>
        )}
        <UnderlineTabs tabs={TABS.map((t) => ({ ...t, count: t.key === "assessment" && h.draft ? undefined : undefined }))} value={tab} onChange={(k) => go(k as Tab)} label="AI Smart Counsellor" />
        {tab === "overview" && <Overview />}
        {tab === "assessment" && <Assessment />}
        {tab === "report" && <ReportTab />}
        {tab === "pathfinder" && <PathFinder />}
        {tab === "careers" && <Careers />}
        {tab === "roadmap" && <Roadmap />}
        {tab === "opportunities" && <Opportunities />}
        {tab === "ask" && <Ask />}
      </div>
    </Ctx.Provider>
  );
}

/* ------------------------------------------------------------------ Overview */
function Overview() {
  const { home: h, go } = useCs();
  const L = h.latest;
  const done = h.profile.filter((p: any) => p.done).length;
  const pct = Math.round((done / h.profile.length) * 100);
  const steps = h.progress.reduce((n: number, p: any) => n + p.n, 0);
  const savedCareers = h.saved.filter((s: any) => s.kind === "career").length;
  const date = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="space-y-4">
      {h.assignment && !L && (
        <Banner tone="ai" title="Your counsellor has asked you to take the assessment">
          {h.assignment.note || `Please complete the ${h.band.name}`}{h.assignment.due ? ` by ${new Date(h.assignment.due).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}. It takes about {h.band.minutes} minutes and saves as you go.
        </Banner>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <section className="relative overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[radial-gradient(circle,rgba(38,63,168,0.10),transparent_70%)]" />
          <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#B7791F]">— {date}</div>
          <h2 className="mt-1 text-[24px] font-bold tracking-[-0.03em] text-[#0B1020]">{greet()}, <span className="text-[#263FA8]">{h.student.first_name}</span>.</h2>
          <p className="mt-1 text-[13px] text-[#475569]">{L ? "Your profile is ready. Explore the careers and paths that match you — or ask your counsellor anything." : `Start with the ${h.band.name} — about ${h.band.minutes} minutes, and there are no wrong answers.`}</p>
          <div className="mt-4">
            <div className="flex items-center justify-between text-[12px]"><span className="font-semibold text-[#0B1020]">Your profile</span><span className="font-bold tabular-nums text-[#263FA8]">{pct}%</span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#EEF1F7]"><div className="h-full rounded-full bg-[linear-gradient(90deg,#263FA8,#7C5CE0)]" style={{ width: `${pct}%` }} /></div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {h.profile.map((p: any) => <span key={p.key} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-[2px] text-[11px] font-semibold", p.done ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-[#E2E8F0] bg-white text-[#94A3B8]")}>{p.done ? <Check className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}{p.label}</span>)}
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {[
              { icon: ClipboardCheck, title: h.draft ? "Continue assessment" : L ? "Retake assessment" : "Take assessment", sub: h.draft ? `${h.draft.answered} of ${h.band.questions} answered` : `${h.band.questions} questions · ${h.band.minutes} min`, on: () => go("assessment") },
              { icon: MessageCircle, title: "Ask the counsellor", sub: "Careers, streams, stress — anything", on: () => go("ask") },
              { icon: MapIcon, title: "Path Finder", sub: h.student.level <= 10 ? "Streams after Grade 10" : "Courses after Grade 12", on: () => go("pathfinder") },
            ].map((a) => (
              <button key={a.title} onClick={a.on} className="group flex items-start gap-2.5 rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] p-3 text-left transition-all hover:-translate-y-px hover:border-[#B9C8EA] hover:bg-white hover:shadow-[0_6px_16px_rgba(30,42,120,0.08)]">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#1E2A78] shadow-[0_1px_2px_rgba(15,23,42,0.08)] group-hover:bg-[#1E2A78] group-hover:text-white"><a.icon className="h-4 w-4" /></span>
                <span className="min-w-0"><span className="block text-[12.5px] font-bold text-[#0B1020]">{a.title}</span><span className="block text-[11.5px] text-[#64748B]">{a.sub}</span></span>
              </button>
            ))}
          </div>
        </section>
        <section className="rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {L ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div><div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#64748B]">Latest assessment</div><div className="mt-0.5 text-[12px] text-[#64748B]">{L.bandName} · {new Date(L.completed_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</div></div>
                <CodeTiles code={L.code} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">{L.top.map((t: any) => <Pill key={t.key} tone="blue">{t.name} · {t.nick}</Pill>)}</div>
              <div className="mt-2 flex justify-center"><Radar scores={L.riasec} size={190} /></div>
              <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">{L.careers ? "Top matches" : "Career families"}</div>
              <div className="mt-1.5 space-y-1.5">
                {(L.careers || []).slice(0, 3).map((c: any) => <div key={c.id} className="flex items-center justify-between gap-2 text-[12.5px]"><span className="truncate font-semibold text-[#0B1020]">{c.title}</span><span className="font-bold tabular-nums text-[#263FA8]">{c.match}%</span></div>)}
                {(L.clusters || []).map((c: any) => <div key={c.key} className="text-[12.5px] font-semibold text-[#0B1020]">{c.title} <span className="font-normal text-[#64748B]">— {c.examples.slice(0, 3).join(", ")}</span></div>)}
              </div>
              <div className="mt-3 flex gap-2"><Button size="sm" onClick={() => go("report")} icon={FileText}>View full report</Button><Button size="sm" variant="outline" icon={RotateCcw} onClick={() => go("assessment")}>Retake</Button></div>
            </>
          ) : (
            <div className="flex h-full flex-col">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#64748B]">Your assessment</div>
              <h3 className="mt-1 text-[17px] font-bold text-[#0B1020]">{h.band.name}</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#475569]">{h.band.purpose}</p>
              <div className="mt-3 grid grid-cols-6 gap-1.5">{ORDER.map((k) => <div key={k} className="rounded-lg border border-[#E2E6EF] py-2 text-center"><div className="text-[15px] font-extrabold" style={{ color: RIASEC_META[k].color }}>{k}</div><div className="text-[9.5px] text-[#64748B]">{RIASEC_META[k].nick.replace("The ", "")}</div></div>)}</div>
              <div className="mt-auto pt-4"><Button onClick={() => go("assessment")} icon={ArrowRight}>{h.draft ? "Continue where you left off" : "Start the assessment"}</Button></div>
            </div>
          )}
        </section>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label="Assessments" value={h.history.length} icon={ClipboardCheck} context="completed" />
        <KpiCard label="Saved careers" value={savedCareers} icon={Bookmark} context="on your shortlist" />
        <KpiCard label="AI chats" value={h.chats} icon={MessageCircle} context="questions asked" />
        <KpiCard label="Roadmap steps" value={steps} icon={RouteIcon} context="ticked off" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Your marks at school" subtitle="From your two most recent exams — used as evidence in your report">
          {h.academics.bySubject.length ? (
            <div className="grid gap-2.5 sm:grid-cols-2">{h.academics.bySubject.slice(0, 8).map((s: any) => <ScoreBar key={s.subject} label={s.subject} value={s.pct} suffix="%" color={s.pct >= 75 ? "#1F9D74" : s.pct >= 55 ? "#263FA8" : "#D97706"} />)}</div>
          ) : <p className="text-[12.5px] text-[#64748B]">No marks on record yet.</p>}
          {h.attendance != null && <p className="mt-3 text-[12px] text-[#475569]">Attendance this year: <b className="text-[#0B1020]">{h.attendance}%</b></p>}
        </Panel>
        <Panel title="Assessment history" subtitle="Interests change as you grow — retake once a year">
          {h.history.length ? (
            <div className="divide-y divide-[#EEF1F7]">{h.history.map((a: any) => (
              <button key={a.id} onClick={() => go("report", { id: a.id })} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-[#FAFBFE]">
                <CodeTiles code={a.code} size="sm" />
                <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-semibold text-[#0B1020]">{a.bandName}</span><span className="block truncate text-[11.5px] text-[#64748B]">{a.top.join(" · ")}</span></span>
                <span className="text-[11.5px] text-[#64748B]">{new Date(a.completed_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span><ChevronRight className="h-4 w-4 text-[#B4BFD6]" />
              </button>))}</div>
          ) : <p className="text-[12.5px] text-[#64748B]">Your completed assessments will appear here.</p>}
        </Panel>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Assessment */
function Assessment() {
  const { qs, home, reloadHome, go, lib } = useCs();
  const bank = useApi<any>(`/api/cs/assessment${qs}`);
  const [answers, setAnswers] = React.useState<Record<string, number>>({});
  const [idx, setIdx] = React.useState(-1); // -1 = intro
  const [phase, setPhase] = React.useState<"run" | "scoring">("run");
  const dirty = React.useRef(0);
  React.useEffect(() => { if (bank.data?.answers) setAnswers(bank.data.answers); }, [bank.data]);
  const flat = React.useMemo(() => (bank.data?.sections || []).flatMap((s: any) => s.questions.map((q: any) => ({ ...q, key: `${s.key}.${q.id}`, section: s }))), [bank.data]);
  const save = React.useCallback((a: Record<string, number>) => post(`/api/cs/assessment/save${qs}`, { answers: a }).catch(() => {}), [qs]);
  const q = flat[idx];
  const answer = React.useCallback((v: number) => {
    if (!q) return;
    const next = { ...answers, [q.key]: v };
    setAnswers(next);
    if (++dirty.current >= 4) { dirty.current = 0; save(next); }
    setTimeout(() => setIdx((i) => Math.min(flat.length, i + 1)), 160);
  }, [q, answers, flat.length, save]);
  React.useEffect(() => {
    if (idx < 0 || idx >= flat.length || phase !== "run") return;
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t && /input|textarea|select/i.test(t.tagName)) return;
      const n = Number(e.key); const max = q?.type === "mcq" ? q.options.length : 5;
      if (n >= 1 && n <= max) { e.preventDefault(); answer(q.type === "mcq" ? n - 1 : n); }
      if (e.key === "ArrowLeft" && idx > 0) setIdx(idx - 1);
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [idx, flat.length, q, answer, phase]);
  if (bank.loading) return <LoadingSkeleton rows={4} />;
  if (bank.error) return <ErrorState message={bank.error} onRetry={bank.reload} />;
  const B = bank.data.band;
  const answered = Object.keys(answers).length;
  const exit = () => { save(answers); setIdx(-1); reloadHome(); };
  const submit = async () => {
    setPhase("scoring");
    try {
      const [res] = await Promise.all([post(`/api/cs/assessment/submit${qs}`, { answers }), new Promise((r) => setTimeout(r, 1400))]);
      toast({ title: "Your report is ready", description: `Holland code ${(res as any).report.code}` });
      reloadHome(); go("report", { id: (res as any).id, fresh: true });
    } catch (e: any) { setPhase("run"); toast({ title: "Not quite finished", description: e.message, variant: "destructive" }); }
  };
  if (phase === "scoring") return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E2E6EF] bg-white py-20 text-center">
      <div className="relative flex h-16 w-16 items-center justify-center"><span className="absolute inset-0 animate-ping rounded-full bg-[#263FA8]/15" /><Sparkles className="h-8 w-8 text-[#263FA8]" /></div>
      <h3 className="mt-4 text-[18px] font-bold text-[#0B1020]">Scoring your profile…</h3>
      <p className="mt-1 text-[12.5px] text-[#64748B]">Matching your interests, aptitudes and marks with {home.student.level <= 7 ? "career families" : `${lib?.careers?.length || 59} careers and 5 streams`}.</p>
    </div>
  );
  if (idx < 0) {
    const sections = bank.data.sections;
    return (
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-[#E2E6EF] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#B7791F]">{B.audience}</div>
          <h2 className="mt-1 text-[24px] font-bold tracking-[-0.03em] text-[#0B1020]">{B.name}</h2>
          <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-[#475569]">{B.purpose}</p>
          {bank.data.retake && <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-900"><Shuffle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span><b>Attempt {bank.data.attempt} — a fresh set of questions.</b> None of the questions you answered before are repeated, and number puzzles are new every time.</span></div>}
          <div className="mt-4 flex flex-wrap gap-2 text-[12px] text-[#334155]">
            <Pill tone="blue"><ClipboardCheck className="h-3 w-3" />{flat.length} questions</Pill><Pill tone="blue"><Clock className="h-3 w-3" />About {B.minutes} minutes</Pill><Pill tone="green"><Check className="h-3 w-3" />Saves as you go</Pill>
          </div>
          <div className="mt-5 space-y-2">
            {sections.map((s: any, i: number) => {
              const n = s.questions.filter((q: any) => answers[`${s.key}.${q.id}`] != null).length;
              return (
                <div key={s.key} className="flex items-center gap-3 rounded-xl border border-[#EEF1F7] bg-[#FAFBFE] px-3.5 py-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[12px] font-bold text-[#1E2A78] shadow-sm">{i + 1}</span>
                  <div className="min-w-0 flex-1"><div className="text-[13px] font-semibold text-[#0B1020]">{s.title}</div><div className="truncate text-[11.5px] text-[#64748B]">{s.intro}</div></div>
                  <span className={cn("text-[11.5px] font-semibold tabular-nums", n === s.questions.length ? "text-emerald-600" : "text-[#64748B]")}>{n}/{s.questions.length}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button icon={ArrowRight} onClick={() => setIdx(Math.max(0, Math.min(flat.length - 1, flat.findIndex((x: any) => answers[x.key] == null))))}>{answered ? "Continue" : "Start assessment"}</Button>
            {answered >= flat.length && <Button variant="soft" icon={Sparkles} onClick={submit}>See my results</Button>}
            {answered > 0 && <span className="text-[12px] text-[#64748B]">{answered}/{flat.length} answered</span>}
          </div>
        </section>
        <section className="rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <h3 className="text-[14px] font-bold text-[#0B1020]">What this measures</h3>
          <div className="mt-3 space-y-2">
            {(B.measures || []).map((m: string, i: number) => <div key={m} className="flex items-center gap-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EEF2FF] text-[11px] font-bold text-[#263FA8]">{i + 1}</span><span className="text-[12.5px] font-medium text-[#0B1020]">{m}</span></div>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-1">{ORDER.map((k) => <span key={k} title={`${RIASEC_META[k].name} · ${RIASEC_META[k].nick}`} className="flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-extrabold text-white" style={{ background: RIASEC_META[k].color }}>{k}</span>)}</div>
          <div className="mt-4 rounded-xl bg-[#F6F7FB] p-3 text-[12px] leading-relaxed text-[#475569]">
            <b className="text-[#0B1020]">No right or wrong answers</b> in the interest, values and subject sections — answer how you really feel, not how you think you should.
            {home.student.level >= 8 ? " The aptitude questions do have right answers; skip any you can't solve." : " The brain teasers are just for fun."}
          </div>
        </section>
      </div>
    );
  }
  if (idx >= flat.length) {
    const missing = flat.filter((x: any) => x.type === "likert" && answers[x.key] == null).length;
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-[#E2E6EF] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600"><Check className="h-7 w-7" /></div>
        <h3 className="mt-3 text-[19px] font-bold text-[#0B1020]">{missing ? "Almost there" : "All done — great work!"}</h3>
        <p className="mt-1 text-[13px] text-[#475569]">{missing ? `${missing} question${missing > 1 ? "s" : ""} still need an answer before we can build your report.` : "Ready to see your profile, matches and next steps?"}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="outline" icon={ChevronLeft} onClick={() => setIdx(missing ? flat.findIndex((x: any) => x.type === "likert" && answers[x.key] == null) : flat.length - 1)}>{missing ? "Answer the rest" : "Back"}</Button>
          {!missing && <Button icon={Sparkles} onClick={submit}>See my results</Button>}
        </div>
      </div>
    );
  }
  const sec = q.section;
  const scale: string[] | null = q.scale || sec.scale;
  const cur = answers[q.key];
  const progress = Math.round(((idx) / flat.length) * 100);
  return (
    <div className="mx-auto max-w-3xl rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F7] px-5 py-3">
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748B]">Question {idx + 1} of {flat.length}</div>
        <div className="flex items-center gap-2"><Pill tone="blue">{sec.title}</Pill><button onClick={exit} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-[#64748B] hover:bg-[#F1F4FA] hover:text-[#0B1020]"><X className="h-3.5 w-3.5" />Save & exit</button></div>
      </div>
      <div className="h-1.5 bg-[#EEF1F7]"><div className="h-full bg-[linear-gradient(90deg,#263FA8,#7C5CE0,#D94B5E)] transition-all duration-300" style={{ width: `${progress}%` }} /></div>
      <div className="px-5 py-7 sm:px-8">
        {q.type === "likert" && sec.key === "interests" && RIASEC_META[q.dim] && <div className="mb-2 text-[11.5px] font-bold uppercase tracking-[0.12em]" style={{ color: RIASEC_META[q.dim].color }}>{sec.intro.split(".")[0]}</div>}
        <h3 className="text-[20px] font-bold leading-snug tracking-[-0.02em] text-[#0B1020] sm:text-[22px]">{q.text}</h3>
        <div className={cn("mt-6 grid gap-2", q.type === "mcq" ? "sm:grid-cols-2" : "sm:grid-cols-5")}>
          {(q.type === "mcq" ? q.options : scale || []).map((o: string, i: number) => {
            const v = q.type === "mcq" ? i : i + 1;
            const on = cur === v;
            return (
              <button key={i} onClick={() => answer(v)} aria-pressed={on}
                className={cn("group flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left transition-all sm:flex-col sm:items-center sm:gap-1.5 sm:px-2 sm:py-3.5 sm:text-center", q.type === "mcq" && "sm:flex-row sm:items-center sm:text-left",
                  on ? "border-[#263FA8] bg-[#EEF2FF] shadow-[0_0_0_3px_rgba(38,63,168,0.12)]" : "border-[#E2E6EF] bg-white hover:-translate-y-px hover:border-[#B9C8EA] hover:shadow-[0_6px_14px_rgba(30,42,120,0.08)]")}>
                <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[12.5px] font-bold", on ? "bg-[#263FA8] text-white" : "bg-[#F1F4FA] text-[#475569] group-hover:bg-[#E2E8FC]")}>{i + 1}</span>
                <span className={cn("text-[12.5px] font-semibold leading-tight", on ? "text-[#1E2A78]" : "text-[#334155]")}>{o}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF1F7] px-5 py-3 text-[12px] text-[#64748B]">
        <Button variant="ghost" size="sm" icon={ChevronLeft} disabled={idx === 0} onClick={() => setIdx(idx - 1)}>Back</Button>
        <span className="hidden sm:inline">Press <kbd className="rounded border border-[#E2E6EF] bg-[#F6F7FB] px-1.5 font-semibold">1</kbd>–<kbd className="rounded border border-[#E2E6EF] bg-[#F6F7FB] px-1.5 font-semibold">{q.type === "mcq" ? q.options.length : 5}</kbd> to answer</span>
        <span className="flex items-center gap-2"><span className="tabular-nums">{answered}/{flat.length} answered</span>
          {q.type === "mcq" ? <Button variant="outline" size="sm" onClick={() => setIdx(idx + 1)}>Skip</Button> : cur != null && <Button variant="outline" size="sm" onClick={() => setIdx(idx + 1)}>Next</Button>}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Report */
function ReportTab() {
  const { home, extra, go } = useCs();
  const id = extra?.id || home.latest?.id;
  const rep = useApi<any>(id ? `/api/cs/report/${id}` : null, [id]);
  if (!id) return <EmptyState icon={FileText} title="No report yet" description="Take the assessment to get your personal report — your interests, strengths, the streams and careers that fit, and a plan." action={<Button icon={ArrowRight} onClick={() => go("assessment")}>Take the assessment</Button>} />;
  if (rep.error) return <ErrorState message={rep.error} onRetry={rep.reload} />;
  if (rep.loading || !rep.data) return <LoadingSkeleton rows={5} />;
  return <ReportView data={rep.data} fresh={!!extra?.fresh} />;
}

export function ReportView({ data, fresh = false, compact = false }: { data: any; fresh?: boolean; compact?: boolean }) {
  const ctx = useCs();
  const R = data.report;
  const st = data.student;
  const isExplorer = R.band === "explorer";
  const [busy, setBusy] = React.useState<"" | "report" | "portfolio">("");
  const doPrint = async () => { setBusy("report"); try { if (!(await printFullReport(data, { lib: ctx?.lib }))) toast({ title: "Allow pop-ups to open the report", variant: "destructive" }); } finally { setBusy(""); } };
  const doPortfolio = async () => { setBusy("portfolio"); try { await printPortfolio(!ctx || ctx.staff ? `?student=${st.id}` : ""); } catch (e: any) { toast({ title: "Could not build the portfolio", description: e.message, variant: "destructive" }); } finally { setBusy(""); } };
  return (
    <div className="space-y-4">
      {fresh && <Banner tone="success" title="Your report is ready!">Here is what your answers and your school record say about you. Save the careers you like and open their roadmaps.</Banner>}
      <section className="relative overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(ellipse_at_right,rgba(124,92,224,0.08),transparent_65%)]" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 basis-[420px]">
            <div className="flex flex-wrap items-center gap-2"><span className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#B7791F]">{R.bandName}{R.attempt ? ` · attempt ${R.attempt}` : ""} · {new Date(String(data.completed_at).replace(" ", "T")).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>{R.quality && <Pill tone={R.quality.level === "High" ? "green" : R.quality.level === "Moderate" ? "blue" : "amber"}><ShieldCheck className="h-3 w-3" />Reliability: {R.quality.level}</Pill>}</div>
            <h2 className="mt-1 text-[22px] font-bold tracking-[-0.03em] text-[#0B1020]">Your Holland code: {R.code}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-3"><CodeTiles code={R.code} size="lg" /><div className="text-[12.5px] text-[#475569]">{R.top.map((t: any) => <div key={t.key}><b className="text-[#0B1020]">{t.name}</b> — {t.nick} <span className="text-[#94A3B8]">({t.score})</span></div>)}</div></div>
            <div className="mt-3 space-y-1.5 text-[13px] leading-relaxed text-[#334155]">{(R.summary || []).map((s: string, i: number) => <p key={i}>{s}</p>)}</div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="flex flex-wrap justify-end gap-2"><Button size="sm" icon={Printer} onClick={doPrint} disabled={!!busy}>{busy === "report" ? "Preparing…" : "Full report (PDF)"}</Button><Button size="sm" variant="outline" icon={FolderDown} onClick={doPortfolio} disabled={!!busy}>{busy === "portfolio" ? "Preparing…" : "Career portfolio"}</Button>{!compact && !ctx?.staff && <Button size="sm" variant="outline" icon={RotateCcw} onClick={() => ctx?.go("assessment")}>Retake</Button>}</div>
            <Radar scores={R.riasec} size={210} />
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Interest profile" subtitle="How strongly each of the six interest types shows in your answers (0–100)">
          <div className="space-y-2.5">{ORDER.map((k) => <ScoreBar key={k} label={<span><b style={{ color: RIASEC_META[k].color }}>{k}</b> · {RIASEC_META[k].name} <span className="font-normal text-[#94A3B8]">{RIASEC_META[k].nick}</span></span>} value={R.riasec[k]} color={RIASEC_META[k].color} />)}</div>
        </Panel>
        {isExplorer ? (
          <Panel title="Your strengths" subtitle="The kinds of 'smart' that shine in you right now">
            <div className="space-y-2.5">{Object.entries(R.intelligences || {}).sort((a: any, b: any) => b[1] - a[1]).map(([k, v]: any) => {
              const names: any = { words: "Word smart", logic: "Number & logic smart", space: "Picture smart", body: "Body smart", music: "Music smart", people: "People smart", self: "Self smart", nature: "Nature smart" };
              return <ScoreBar key={k} label={names[k]} value={v} color="#7C5CE0" />;
            })}</div>
          </Panel>
        ) : (
          <Panel title="Aptitude" subtitle={`Reasoning questions you answered correctly · overall ${R.aptOverall ?? "—"}%`}>
            <div className="space-y-2.5">{(R.aptRanked || []).map((a: any) => <ScoreBar key={a.key} label={a.name} value={a.score} suffix="%" color={a.score >= 75 ? "#1F9D74" : a.score >= 50 ? "#263FA8" : "#D97706"} />)}</div>
            {R.growth?.length ? <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900">{R.growth.map((g: string, i: number) => <div key={i} className="flex gap-1.5"><TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0" />{g}</div>)}</div> : null}
          </Panel>
        )}
      </div>

      <ProfileDepth R={R} />

      {isExplorer ? (
        <>
          <SubHead title="Career families you might love" desc="Big groups of jobs that match your interests — it's far too early to pick just one!" />
          <div className="grid gap-4 md:grid-cols-2">{R.clusters.map((c: any) => (
            <section key={c.key} className="rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl text-[16px] font-extrabold text-white" style={{ background: RIASEC_META[c.key].color }}>{c.key}</span><h3 className="text-[15px] font-bold text-[#0B1020]">{c.title}</h3></div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">{c.examples.map((x: string) => <Pill key={x}>{x}</Pill>)}</div>
              <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Try this year</div>
              <ul className="mt-1 space-y-1 text-[12.5px] text-[#334155]">{c.activities.map((a: string) => <li key={a} className="flex gap-2"><Star className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B7791F]" />{a}</li>)}</ul>
            </section>))}</div>
          <div className="grid gap-4 lg:grid-cols-2">
            {R.style && <Panel title={`You learn best by ${R.style.name.toLowerCase()}`} subtitle={R.style.desc}>
              <ul className="space-y-1.5 text-[12.5px] text-[#334155]">{R.style.tips.map((t: string) => <li key={t} className="flex gap-2"><Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#263FA8]" />{t}</li>)}</ul>
            </Panel>}
            <Panel title="Brain teasers" subtitle="How you did on the fun puzzles">
              <div className="grid grid-cols-2 gap-2.5">{Object.entries(R.puzzles || {}).map(([k, v]: any) => <ScoreBar key={k} label={({ num: "Numbers", verb: "Words", logic: "Patterns", space: "Shapes" } as any)[k] || k} value={v} suffix="%" color="#1F9D74" />)}</div>
              {R.someday?.length ? <div className="mt-3 text-[12px] text-[#475569]"><b className="text-[#0B1020]">Jobs to read about:</b> {R.someday.map((c: any) => c.title).join(", ")}</div> : null}
            </Panel>
          </div>
        </>
      ) : (
        <>
          {R.band === "navigator" && R.streams && (
            <>
              <SubHead title="Your stream fit after Grade 10" desc="Interests 40% · aptitude 25% · subjects you enjoy 20% · your marks 15%" right={!compact && ctx ? <Button size="sm" variant="ghost" icon={MapIcon} onClick={() => ctx.go("pathfinder")}>Open Path Finder</Button> : undefined} />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{R.streams.map((s: any, i: number) => (
                <section key={s.key} className={cn("rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]", i === 0 ? "border-[#263FA8]/50 ring-2 ring-[#263FA8]/10" : "border-[#E2E6EF]")}>
                  <div className="flex items-start justify-between gap-2"><h4 className="text-[13.5px] font-bold leading-tight text-[#0B1020]">{s.name}</h4><Ring value={s.fit} size={46} stroke={5} color={i === 0 ? "#263FA8" : "#94A3B8"} /></div>
                  {i === 0 && <Pill tone="blue" className="mt-1.5">Best fit</Pill>}
                  <ul className="mt-2 space-y-1 text-[11.5px] text-[#475569]">{s.why.map((w: string) => <li key={w} className="flex gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />{w}</li>)}{s.watch.map((w: string) => <li key={w} className="flex gap-1.5 text-amber-700"><Info className="mt-0.5 h-3 w-3 shrink-0" />{w}</li>)}</ul>
                </section>))}</div>
            </>
          )}
          <SubHead title="Your top career matches" desc="Interests 45% · aptitude 20% · subjects 15% · values 10% · marks 10%" />
          <div className="grid gap-3 md:grid-cols-2">{R.careers.map((c: any) => <MatchCard key={c.id} c={c} compact={compact} />)}</div>
          {R.future?.length ? (
            <>
              <SubHead title="Future-ready careers for you" desc="Fast-growing fields in India to 2030 and beyond, ranked by how well they fit your profile" />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{R.future.map((f: any) => (
                <section key={f.id} className="rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex items-start justify-between gap-2"><div><h4 className="text-[13.5px] font-bold leading-tight text-[#0B1020]">{f.title}</h4><div className="mt-0.5 text-[11.5px] text-[#64748B]">{f.cluster}</div></div><Ring value={f.match} size={42} stroke={4.5} color="#1F9D74" /></div>
                  <p className="mt-2 flex gap-1.5 text-[12px] leading-relaxed text-[#475569]"><Rocket className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />{f.note}</p>
                  {!compact && ctx && !ctx.staff && <div className="mt-2 flex gap-1.5"><Button size="sm" variant="ghost" onClick={() => ctx.go("careers", { open: f.id })}>Deep-dive</Button><Button size="sm" variant="ghost" icon={RouteIcon} onClick={() => ctx.go("roadmap", { career: f.id })}>Roadmap</Button></div>}
                </section>))}</div>
            </>
          ) : null}
          {R.cbse && (
            <Panel title="Your CBSE Class 11 subject plan" subtitle="Suggested combinations for your two best-fit streams">
              <div className="grid gap-3 md:grid-cols-2">{R.cbse.plans.map((p: any) => (
                <div key={p.stream} className="rounded-xl border border-[#EEF1F7] bg-[#FAFBFE] p-3.5">
                  <div className="text-[13px] font-bold text-[#0B1020]">{p.name}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">{p.core.map((x: string) => <Pill key={x} tone="blue">{x}</Pill>)}</div>
                  <div className="mt-2 text-[11px] font-bold uppercase tracking-[0.1em] text-[#64748B]">Fifth / sixth subject</div>
                  <div className="mt-1 text-[12px] text-[#334155]">{p.fifth.join(" · ")}</div>
                </div>))}</div>
              <ul className="mt-3 space-y-1.5 text-[12px] leading-relaxed text-[#475569]">{R.cbse.notes.map((n: string) => <li key={n} className="flex gap-2"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#263FA8]" />{n}</li>)}</ul>
            </Panel>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="What matters to you" subtitle="Your most important work values">
              <div className="space-y-2.5">{Object.entries(R.values || {}).sort((a: any, b: any) => b[1] - a[1]).slice(0, 5).map(([k, v]: any) => {
                const n: any = { help: "Helping people and society", create: "Creativity", money: "High income", secure: "Stability & security", lead: "Leading people", freedom: "Freedom & independence", discover: "Learning & discovery", adventure: "Variety & adventure" };
                return <ScoreBar key={k} label={n[k]} value={v} color="#B7791F" />;
              })}</div>
            </Panel>
            {R.courses?.length ? (
              <Panel title="Courses after Grade 12" subtitle="Degrees that lead to your top matches">
                <div className="divide-y divide-[#EEF1F7]">{R.courses.map((k: any) => <div key={k.id} className="flex items-start justify-between gap-3 py-2"><div className="min-w-0"><div className="text-[12.5px] font-semibold text-[#0B1020]">{k.title}</div><div className="text-[11.5px] text-[#64748B]">{k.years} yrs · via {k.exams.slice(0, 2).join(", ")}</div></div><Pill>{k.for}</Pill></div>)}</div>
              </Panel>
            ) : null}
          </div>
          {R.readiness && (
            <Panel title={`Career readiness · ${R.readinessOverall}%`} subtitle="Where you are in your planning — your counsellor can help with the low ones">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(R.readiness).map(([k, v]: any) => <ScoreBar key={k} label={({ self: "Self-knowledge", options: "Knowing your options", exams: "Exam awareness", family: "Family conversation", experience: "Real-world experience", plan: "A 12-month plan" } as any)[k]} value={v} color={v >= 60 ? "#1F9D74" : "#D97706"} />)}</div>
            </Panel>
          )}
        </>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Your next steps" subtitle="A short plan for the next three months">
          <ol className="space-y-2">{(R.nextSteps || []).map((s: string, i: number) => <li key={i} className="flex gap-2.5 text-[12.5px] text-[#334155]"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[11px] font-bold text-[#263FA8]">{i + 1}</span>{s}</li>)}</ol>
        </Panel>
        <Panel title="Evidence from school" subtitle="Marks from your two most recent exams">
          {R.academics?.bySubject?.length ? <div className="flex flex-wrap gap-1.5">{R.academics.bySubject.map((s: any) => <Pill key={s.subject} tone={s.pct >= 75 ? "green" : s.pct >= 55 ? "blue" : "amber"}>{s.subject} {s.pct}%</Pill>)}</div> : <p className="text-[12.5px] text-[#64748B]">No marks on record — the report uses your answers only.</p>}
          <p className="mt-3 text-[11.5px] leading-relaxed text-[#64748B]">This report is guidance, not a verdict. Interests grow and change — talk it through with your family and your counsellor before big decisions.</p>
        </Panel>
      </div>
    </div>
  );
}

/** Personality, emotional skills, learning style and how reliable the answers were. */
function ProfileDepth({ R }: { R: any }) {
  const P = R.personality, Q = R.eq, L = R.style, junior = R.band === "explorer";
  if (!P && !Q && !(L && !junior) && !R.quality) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {P && <Panel title={junior ? "How you work and play" : "Personality — your work style"} subtitle={P.headline}>
        <div className="space-y-2.5">{P.traits.map((t: any) => <div key={t.key}><ScoreBar label={t.name} value={t.score} color="#7C5CE0" /><div className="mt-0.5 text-[11.5px] text-[#64748B]">{t.text}</div></div>)}</div>
      </Panel>}
      {Q ? <Panel title={`Emotional skills · ${Q.overall}`} subtitle="Self-awareness, focus, motivation, empathy and teamwork">
        <div className="space-y-2.5">{Q.areas.map((a: any) => <ScoreBar key={a.key} label={a.name} value={a.score} color={a.score >= 65 ? "#1F9D74" : a.score >= 40 ? "#263FA8" : "#D97706"} />)}</div>
        <div className="mt-3 rounded-lg bg-[#F6F7FB] px-3 py-2 text-[12px] text-[#475569]"><b className="text-[#0B1020]">Grow next:</b> {Q.focus.name} — {Q.focus.tip}</div>
      </Panel> : !junior && L ? null : null}
      {!junior && L && <Panel title={`You learn best by ${L.name.toLowerCase()}`} subtitle={L.desc}>
        <ul className="space-y-1.5 text-[12.5px] text-[#334155]">{L.tips.map((t: string) => <li key={t} className="flex gap-2"><Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#263FA8]" />{t}</li>)}</ul>
      </Panel>}
      {R.quality && <Panel title={`How reliable this profile is · ${R.quality.level}`} subtitle={`${R.quality.completion}% of questions answered`}>
        <p className="text-[12.5px] leading-relaxed text-[#334155]">{R.quality.text}</p>
        {R.quality.notes?.length ? <ul className="mt-2 space-y-1 text-[12px] text-amber-800">{R.quality.notes.map((n: string) => <li key={n} className="flex gap-1.5"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{n}</li>)}</ul> : <p className="mt-2 flex items-center gap-1.5 text-[12px] text-emerald-700"><ShieldCheck className="h-3.5 w-3.5" />Attention check passed, answers consistent.</p>}
      </Panel>}
    </div>
  );
}

function MatchCard({ c, compact }: { c: any; compact?: boolean }) {
  const ctx = useCs();
  const saved = ctx?.home?.saved?.some((s: any) => s.kind === "career" && s.key === c.id);
  return (
    <section className="flex gap-3 rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_8px_20px_rgba(15,23,42,0.07)]">
      <Ring value={c.match} size={52} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2"><div><h4 className="text-[14px] font-bold leading-tight text-[#0B1020]">{c.title}</h4><div className="mt-0.5 text-[11.5px] text-[#64748B]">{c.cluster} · <span className="font-semibold">{c.code}</span> · {lakh(c.salary)}</div></div>
          {c.outlook && <Pill tone={OUT_TONE[c.outlook] || "slate"}>{c.outlook}</Pill>}</div>
        {c.why?.length ? <div className="mt-1.5 text-[12px] text-[#475569]">Why: {c.why.join(" · ")}</div> : null}
        {!compact && ctx && !ctx.staff && <div className="mt-2 flex gap-1.5"><Button size="sm" variant="soft" icon={RouteIcon} onClick={() => ctx.go("roadmap", { career: c.id })}>Roadmap</Button><SaveBtn kind="career" id={c.id} saved={saved} /><Button size="sm" variant="ghost" onClick={() => ctx.go("careers", { open: c.id })}>Deep-dive</Button></div>}
      </div>
    </section>
  );
}
function SaveBtn({ kind, id, saved }: { kind: string; id: string; saved?: boolean }) {
  const { qs, reloadHome, staff } = useCs();
  const [on, setOn] = React.useState(!!saved);
  React.useEffect(() => setOn(!!saved), [saved]);
  if (staff) return null;
  return <Button size="sm" variant="outline" icon={on ? BookmarkCheck : Bookmark} onClick={async () => { const r = await post(`/api/cs/save${qs}`, { kind, key: id }); setOn(r.saved); reloadHome(); toast({ title: r.saved ? "Saved to your shortlist" : "Removed from your shortlist" }); }}>{on ? "Saved" : "Save"}</Button>;
}

/* ------------------------------------------------------------------ Path Finder */
function PathFinder() {
  const { lib, home } = useCs();
  const [mode, setMode] = React.useState<"10" | "12">(home.student.level >= 11 ? "12" : "10");
  const [open, setOpen] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState("all");
  const fit = home.latest?.streams || null;
  const careersById = Object.fromEntries(lib.careers.map((c: any) => [c.id, c]));
  const s = open ? lib.streams.find((x: any) => x.key === open) : null;
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#B7791F]">Path Finder</div><h2 className="mt-1 text-[21px] font-bold tracking-[-0.03em] text-[#0B1020]">Where can you go after Grade 10 or 12?</h2>
            <p className="mt-1 text-[12.5px] text-[#475569]">{mode === "10" ? "Pick a stream to see its subjects, who it suits, and every career it opens." : "Courses after Grade 12 — duration, entrance exams and the careers they lead to."}</p></div>
          <div className="inline-flex rounded-xl border border-[#E2E6EF] bg-[#F6F7FB] p-1">
            {[["10", "After Grade 10 — choose a stream"], ["12", "After Grade 12 — choose a course"]].map(([k, l]) => <button key={k} onClick={() => { setMode(k as any); setOpen(null); }} className={cn("rounded-lg px-3 py-1.5 text-[12.5px] font-semibold", mode === k ? "bg-white text-[#1E2A78] shadow-sm" : "text-[#64748B] hover:text-[#0B1020]")}>{l}</button>)}
          </div>
        </div>
      </section>
      {mode === "10" && !s && (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{lib.streams.map((x: any) => {
            const f = fit?.find((y: any) => y.key === x.key);
            return (
              <button key={x.key} onClick={() => setOpen(x.key)} className="group flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-[#C9D0E6] hover:shadow-[0_10px_24px_rgba(30,42,120,0.10)]">
                <div className="flex w-full items-start justify-between gap-2"><div><h3 className="text-[15.5px] font-bold text-[#0B1020]">{x.name}</h3><p className="mt-0.5 text-[11.5px] text-[#64748B]">{x.subjects.slice(0, 4).join(" · ")}</p></div>{f && <Ring value={f.fit} size={46} stroke={5} />}</div>
                <ul className="mt-3 space-y-1 text-[12px] text-[#334155]">{x.suits.map((t: string) => <li key={t} className="flex gap-1.5"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />{t}</li>)}</ul>
                <div className="mt-auto flex items-center justify-between border-t border-[#EEF1F7] pt-3 text-[12px]"><span className="text-[#64748B]">{x.careers.length} career paths</span><span className="inline-flex items-center gap-1 font-bold text-[#1E2A78]">See all paths<ArrowRight className="h-3 w-3" /></span></div>
              </button>
            );
          })}</div>
          <Banner tone="info">{lib.anyStream}</Banner>
        </>
      )}
      {mode === "10" && s && (
        <section className="rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <button onClick={() => setOpen(null)} className="mb-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#1E2A78] hover:underline"><ChevronLeft className="h-3.5 w-3.5" />All streams</button>
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-[20px] font-bold text-[#0B1020]">{s.name}</h2><p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-[#475569]">{s.note}</p></div>
            {fit && <div className="flex items-center gap-2 rounded-xl bg-[#F6F7FB] px-3 py-2"><Ring value={fit.find((y: any) => y.key === s.key)?.fit || 0} size={48} /><span className="text-[12px] text-[#475569]">your fit</span></div>}</div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Subjects</div><div className="mt-1.5 flex flex-wrap gap-1.5">{s.subjects.map((x: string) => <Pill key={x} tone="blue">{x}</Pill>)}</div></div>
            <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Suits you if</div><ul className="mt-1.5 space-y-1 text-[12px] text-[#334155]">{s.suits.map((x: string) => <li key={x}>• {x}</li>)}</ul></div>
            <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Entrance exams later</div><div className="mt-1.5 flex flex-wrap gap-1.5">{s.exams.map((x: string) => <Pill key={x}>{x}</Pill>)}</div></div>
          </div>
          <div className="mt-5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Career paths ({s.careers.length})</div>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{s.careers.map((id: string) => { const c = careersById[id]; return <CareerMini key={id} c={c} />; })}</div>
        </section>
      )}
      {mode === "12" && (
        <>
          <div className="flex flex-wrap gap-1.5">{[["all", "All streams"], ...lib.streams.map((x: any) => [x.key, x.short])].map(([k, l]: any) => <button key={k} onClick={() => setFilter(k)} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", filter === k ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#E2E6EF] bg-white text-[#475569] hover:border-[#B9C8EA]")}>{l}</button>)}</div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{lib.courses.filter((k: any) => filter === "all" || k.streams.includes(filter)).map((k: any) => (
            <section key={k.id} className="flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-2"><h3 className="text-[14px] font-bold leading-tight text-[#0B1020]">{k.title}</h3><Pill tone="blue">{k.years} yrs</Pill></div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[#475569]">{k.note}</p>
              <div className="mt-2 text-[11.5px] text-[#64748B]"><b className="text-[#334155]">Entrance:</b> {k.exams.join(", ")}</div>
              <div className="mt-1 text-[11.5px] text-[#64748B]"><b className="text-[#334155]">Streams:</b> {k.streams.join(", ")}</div>
              <div className="mt-auto flex flex-wrap gap-1.5 pt-3">{k.careers.map((id: string) => <Pill key={id}>{careersById[id]?.title}</Pill>)}</div>
            </section>))}</div>
        </>
      )}
    </div>
  );
}
function CareerMini({ c }: { c: any }) {
  const { go, home } = useCs();
  const m = home.latest?.allCareers?.find((x: any) => x.id === c.id)?.match;
  return (
    <button onClick={() => go("careers", { open: c.id })} className="flex items-center gap-3 rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] p-3 text-left transition-all hover:border-[#B9C8EA] hover:bg-white">
      <CodeTiles code={c.code} size="sm" />
      <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-[#0B1020]">{c.title}</span><span className="block text-[11px] text-[#64748B]">{lakh(c.salary)} · {c.outlook}</span></span>
      {m != null && <span className="text-[12px] font-bold tabular-nums text-[#263FA8]">{m}%</span>}
    </button>
  );
}

/* ------------------------------------------------------------------ Careers library + deep-dive */
function Careers() {
  const { lib, home, extra, go, staff } = useCs();
  const [q, setQ] = React.useState("");
  const [cluster, setCluster] = React.useState("all");
  const [sort, setSort] = React.useState(home.latest?.allCareers ? "match" : "name");
  const [open, setOpen] = React.useState<string | null>(extra?.open || null);
  React.useEffect(() => { if (extra?.open) setOpen(extra.open); }, [extra]);
  const match = Object.fromEntries((home.latest?.allCareers || []).map((x: any) => [x.id, x.match]));
  const clusters = Array.from(new Set(lib.careers.map((c: any) => c.cluster))) as string[];
  let list = lib.careers.filter((c: any) => (cluster === "all" || c.cluster === cluster) && (!q || `${c.title} ${c.cluster} ${c.skills.join(" ")}`.toLowerCase().includes(q.toLowerCase())));
  list = [...list].sort((a: any, b: any) => sort === "match" ? (match[b.id] ?? 0) - (match[a.id] ?? 0) : sort === "pay" ? ((b.salary?.[1] ?? 0) - (a.salary?.[1] ?? 0)) : a.title.localeCompare(b.title));
  const c = open ? lib.careers.find((x: any) => x.id === open) : null;
  const saved = (id: string) => home.saved.some((s: any) => s.kind === "career" && s.key === id);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search 45 careers, skills or fields…" className={cn(inputCls, "pl-9")} /></div>
        <select value={cluster} onChange={(e) => setCluster(e.target.value)} className={cn(inputCls, "w-auto")} aria-label="Field"><option value="all">All fields</option>{clusters.map((x) => <option key={x}>{x}</option>)}</select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className={cn(inputCls, "w-auto")} aria-label="Sort">{home.latest?.allCareers && <option value="match">Best match</option>}<option value="name">A–Z</option><option value="pay">Highest pay</option></select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((x: any) => (
        <button key={x.id} onClick={() => setOpen(x.id)} className="group flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-[#C9D0E6] hover:shadow-[0_10px_24px_rgba(30,42,120,0.10)]">
          <div className="flex w-full items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-[14px] font-bold text-[#0B1020]">{x.title}</h3><div className="mt-0.5 text-[11.5px] text-[#64748B]">{x.cluster}</div></div>{match[x.id] != null ? <Ring value={match[x.id]} size={42} stroke={4.5} /> : <CodeTiles code={x.code} size="sm" />}</div>
          <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-[#475569]">{x.day}</p>
          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3"><Pill tone={OUT_TONE[x.outlook] || "slate"}>{x.outlook} demand</Pill><Pill>{lakh(x.salary)}</Pill>{saved(x.id) && <Pill tone="violet"><BookmarkCheck className="h-3 w-3" />Saved</Pill>}</div>
        </button>))}</div>
      {!list.length && <EmptyState icon={Search} title="No careers match" description="Try a different word or field." />}
      <Modal open={!!c} onClose={() => setOpen(null)} wide eyebrow={`Career deep-dive · ${c?.cluster || ""}`} title={c?.title || ""}
        footer={c && !staff ? <><SaveBtn kind="career" id={c.id} saved={saved(c.id)} /><Button icon={RouteIcon} onClick={() => { setOpen(null); go("roadmap", { career: c.id }); }}>View roadmap</Button></> : undefined}>
        {c && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3"><CodeTiles code={c.code} /><Pill tone={OUT_TONE[c.outlook] || "slate"}>{c.outlook} demand</Pill><Pill tone={c.ai === "Low" ? "green" : c.ai === "Medium" ? "amber" : "red"}>AI impact: {c.ai.toLowerCase()}</Pill>{match[c.id] != null && <Pill tone="blue">Your match {match[c.id]}%</Pill>}</div>
            <div className="rounded-xl bg-[#F6F7FB] p-3.5"><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">A day in this career</div><p className="mt-1 text-[13px] leading-relaxed text-[#334155]">{c.day}</p></div>
            <div className="grid grid-cols-3 gap-2">{(c.salary || [null, null, null]).map((v: any, i: number) => <div key={i} className="rounded-xl border border-[#E2E6EF] p-3 text-center"><div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#64748B]">{["Entry", "Mid-career", "Senior"][i]}</div><div className="mt-0.5 text-[17px] font-bold text-[#0B1020]">{v ? `₹${v}L` : "Varies"}</div></div>)}</div>
            <p className="-mt-2 text-[11px] text-[#94A3B8]">Indicative yearly pay in India (lakh ₹) — varies by city, employer and skill.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Stream after Grade 10</div><div className="mt-1.5 flex flex-wrap gap-1.5">{c.streams.map((x: string) => <Pill key={x} tone="blue">{lib.streams.find((s: any) => s.key === x)?.name || x}</Pill>)}</div></div>
              <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Entrance exams</div><div className="mt-1.5 flex flex-wrap gap-1.5">{c.exams.map((x: string) => <Pill key={x}>{x}</Pill>)}</div></div>
              <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Courses</div><ul className="mt-1.5 space-y-1 text-[12.5px] text-[#334155]">{c.courses.map((x: string) => <li key={x} className="flex gap-1.5"><GraduationCap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#263FA8]" />{x}</li>)}</ul></div>
              <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Core skills</div><ul className="mt-1.5 space-y-1 text-[12.5px] text-[#334155]">{c.skills.map((x: string) => <li key={x} className="flex gap-1.5"><Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B7791F]" />{x}</li>)}</ul></div>
            </div>
            <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Roles you could grow into</div><div className="mt-1.5 flex flex-wrap gap-1.5">{c.roles.map((x: string) => <Pill key={x} tone="violet">{x}</Pill>)}</div></div>
            <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Neighbouring paths</div><div className="mt-1.5 flex flex-wrap gap-1.5">{lib.careers.filter((x: any) => x.id !== c.id && (x.cluster === c.cluster || x.code.slice(0, 2) === c.code.slice(0, 2))).slice(0, 6).map((x: any) => <button key={x.id} onClick={() => setOpen(x.id)} className="rounded-full border border-[#E2E6EF] bg-white px-2.5 py-0.5 text-[11.5px] font-semibold text-[#1E2A78] hover:border-[#B9C8EA]">{x.title}</button>)}</div></div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ Roadmap */
function Roadmap() {
  const { lib, home, extra, qs, reloadHome, staff } = useCs();
  const options = React.useMemo(() => {
    const ids = [...home.saved.filter((s: any) => s.kind === "career").map((s: any) => s.key), ...((home.latest?.careers || []).map((c: any) => c.id))];
    return Array.from(new Set(ids)) as string[];
  }, [home]);
  const [career, setCareer] = React.useState<string>(extra?.career || options[0] || "");
  React.useEffect(() => { if (extra?.career) setCareer(extra.career); }, [extra]);
  const rm = useApi<any>(career ? `/api/cs/roadmap${qs ? qs + "&" : "?"}career=${career}` : null, [career]);
  const [done, setDone] = React.useState<string[]>([]);
  React.useEffect(() => { if (rm.data) setDone(rm.data.done); }, [rm.data]);
  const toggle = async (item: string) => {
    if (staff) return;
    setDone((d) => (d.includes(item) ? d.filter((x) => x !== item) : [...d, item]));
    await post(`/api/cs/roadmap/toggle${qs}`, { career, item }).catch(() => {});
    reloadHome();
  };
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#B7791F]">Career roadmap</div>
        <h2 className="mt-1 text-[21px] font-bold tracking-[-0.03em] text-[#0B1020]">Pick your destination</h2>
        <p className="mt-1 text-[12.5px] text-[#475569]">Choose a career and get a step-by-step path from where you are today ({home.student.grade}) to your first job.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select value={career} onChange={(e) => setCareer(e.target.value)} className={cn(inputCls, "w-auto min-w-[260px]")} aria-label="Career">
            <option value="">Choose a career…</option>
            {options.length > 0 && <optgroup label="Your matches & shortlist">{options.map((id) => <option key={id} value={id}>{lib.careers.find((c: any) => c.id === id)?.title}</option>)}</optgroup>}
            <optgroup label="All careers">{lib.careers.filter((c: any) => !options.includes(c.id)).map((c: any) => <option key={c.id} value={c.id}>{c.title}</option>)}</optgroup>
          </select>
        </div>
        {options.length > 0 && <div className="mt-2.5 flex flex-wrap gap-1.5">{options.slice(0, 6).map((id) => <button key={id} onClick={() => setCareer(id)} className={cn("rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold", career === id ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#E2E6EF] bg-white text-[#1E2A78] hover:border-[#B9C8EA]")}>{lib.careers.find((c: any) => c.id === id)?.title}</button>)}</div>}
      </section>
      {!career && <EmptyState icon={RouteIcon} title="Choose a career to chart your path" description="Pick from your top matches, your shortlist or any of the 45 careers." />}
      {career && (rm.loading || !rm.data) && !rm.error && <LoadingSkeleton rows={4} />}
      {career && rm.data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5"><CodeTiles code={rm.data.career.code} size="sm" /><h3 className="text-[16px] font-bold text-[#0B1020]">{rm.data.career.title}</h3></div>
            <span className="text-[12.5px] font-semibold text-[#475569]">{done.length}/12 steps done</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#EEF1F7]"><div className="h-full rounded-full bg-[linear-gradient(90deg,#1F9D74,#263FA8)] transition-all" style={{ width: `${(done.length / 12) * 100}%` }} /></div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{rm.data.phases.map((p: any, pi: number) => {
            const n = p.items.filter((_: any, i: number) => done.includes(`${p.key}.${i}`)).length;
            return (
              <section key={p.key} className="relative flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="flex items-center gap-2"><span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-bold", n === 3 ? "bg-emerald-500 text-white" : "bg-[#EEF2FF] text-[#263FA8]")}>{n === 3 ? <Check className="h-4 w-4" /> : pi + 1}</span><div><h4 className="text-[13.5px] font-bold text-[#0B1020]">{p.title}</h4><div className="text-[11px] text-[#64748B]">{p.when}</div></div></div>
                <div className="mt-3 space-y-1.5">{p.items.map((it: string, i: number) => {
                  const k = `${p.key}.${i}`; const on = done.includes(k);
                  return <button key={k} onClick={() => toggle(k)} disabled={staff} className={cn("flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-[12px] transition-colors", on ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-[#EEF1F7] bg-[#FAFBFE] text-[#334155] hover:border-[#B9C8EA]")}>
                    <span className={cn("mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-emerald-500 bg-emerald-500 text-white" : "border-[#CBD5E1] bg-white")}>{on && <Check className="h-3 w-3" />}</span><span className={cn(on && "line-through decoration-emerald-400")}>{it}</span></button>;
                })}</div>
                <div className="mt-auto pt-2.5 text-[11px] font-semibold text-[#64748B]">{n}/3 actions done</div>
              </section>
            );
          })}</div>
          <Panel title="Career insights">
            <div className="grid gap-3 sm:grid-cols-4">
              <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Demand</div><div className="mt-0.5 text-[15px] font-bold text-[#0B1020]">{rm.data.detail.outlook}</div></div>
              <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Starting pay</div><div className="mt-0.5 text-[15px] font-bold text-[#0B1020]">{rm.data.detail.salary ? `₹${rm.data.detail.salary[0]}L / yr` : "Varies"}</div></div>
              <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Senior pay</div><div className="mt-0.5 text-[15px] font-bold text-[#0B1020]">{rm.data.detail.salary ? `₹${rm.data.detail.salary[2]}L+ / yr` : "Varies"}</div></div>
              <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">AI impact</div><div className="mt-0.5 text-[15px] font-bold text-[#0B1020]">{rm.data.detail.ai}</div></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">{rm.data.detail.skills.map((s: string) => <Pill key={s} tone="blue">{s}</Pill>)}</div>
          </Panel>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Exams & scholarships */
function Opportunities() {
  const { lib, home } = useCs();
  const fit = (home.latest?.streams || []).slice(0, 2).map((s: any) => s.key);
  const [stream, setStream] = React.useState<string>(fit[0] || "all");
  const exams = lib.exams.filter((e: any) => stream === "all" || e.streams.includes(stream));
  const lvl = home.student.level;
  return (
    <div className="space-y-4">
      <Banner tone="warn">{lib.note}</Banner>
      <SubHead title="Entrance exams" desc="The national exams that open the main degree courses in India" right={
        <div className="flex flex-wrap gap-1.5">{[["all", "All"], ...lib.streams.map((x: any) => [x.key, x.short])].map(([k, l]: any) => <button key={k} onClick={() => setStream(k)} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", stream === k ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#E2E6EF] bg-white text-[#475569] hover:border-[#B9C8EA]")}>{l}{fit.includes(k) && " ★"}</button>)}</div>} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{exams.map((e: any) => (
        <section key={e.name} className="rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-start justify-between gap-2"><h3 className="text-[14px] font-bold text-[#0B1020]">{e.name}</h3><Pill>{e.by}</Pill></div>
          <p className="mt-1.5 text-[12.5px] text-[#475569]">{e.for}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-[#64748B]"><CalendarCheck className="h-3.5 w-3.5" />{e.when}</div>
        </section>))}</div>
      <SubHead title="Scholarships & awards" desc={lvl <= 8 ? "Start early — some open as soon as Grade 8" : "Check eligibility and apply on the official portals"} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{lib.scholarships.map((s: any) => {
        const now = s.grades.includes(lvl), soon = !now && s.grades.some((g: number) => g > lvl);
        return (
          <section key={s.name} className="flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex items-start justify-between gap-2"><h3 className="text-[13.5px] font-bold leading-tight text-[#0B1020]">{s.name}</h3>{now ? <Pill tone="green">For you now</Pill> : soon ? <Pill tone="blue">Later</Pill> : <Pill>Earlier grades</Pill>}</div>
            <p className="mt-1.5 text-[12.5px] text-[#475569]">{s.for}</p>
            <div className="mt-auto pt-2 text-[11.5px] font-semibold text-[#1E2A78]">{s.link}</div>
          </section>
        );
      })}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ Ask the counsellor */
function Ask() {
  const { qs, home, staff, go, lib, reloadHome } = useCs();
  const chat = useApi<any>(`/api/cs/chat${qs}${qs ? "&" : "?"}preview=1`);
  const [msgs, setMsgs] = React.useState<any[]>([]);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [req, setReq] = React.useState(false);
  const end = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { if (chat.data) setMsgs(chat.data.messages); }, [chat.data]);
  React.useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);
  const send = async (t?: string) => {
    const v = (t ?? text).trim(); if (!v || busy) return;
    if (/^take the assessment$/i.test(v)) return go("assessment");
    if (/request a meeting/i.test(v)) return setReq(true);
    const rm = /^show the roadmap for (.+)$/i.exec(v);
    if (rm) { const c = lib.careers.find((x: any) => x.title.toLowerCase().startsWith(rm[1].toLowerCase())); if (c) return go("roadmap", { career: c.id }); }
    setText(""); setMsgs((m) => [...m, { id: `u${Date.now()}`, role: "user", content: v }]); setBusy(true);
    try { const r = await post(`/api/cs/chat${qs}`, { text: v }); setMsgs((m) => [...m, r.message]); if (!staff) reloadHome(); }
    catch (e: any) { toast({ title: "Couldn't reach the counsellor", description: e.message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const starters = [home.latest ? "Explain my report" : "What should I become?", home.student.level <= 10 ? "Which stream should I choose?" : "Which courses suit me after 12th?", "How do I become a doctor?", "Doctor vs Software Engineer", "Scholarships I can apply for", "I'm stressed about exams"];
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <section className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <header className="flex items-center justify-between gap-2 border-b border-[#EEF1F7] px-4 py-3">
          <div className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1A2C80] to-[#0B1A5C] text-white"><Compass className="h-[18px] w-[18px]" /></span>
            <div><div className="text-[13.5px] font-bold text-[#0B1020]">AI Smart Counsellor</div><div className="flex items-center gap-1.5 text-[11px] text-[#64748B]"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{chat.data?.engine || "Online"} · {staff ? "preview — not saved" : "private to you"}</div></div></div>
          {!staff && msgs.length > 0 && <Button size="sm" variant="ghost" onClick={async () => { await post(`/api/cs/chat/clear${qs}`, {}); setMsgs([]); }}>Clear chat</Button>}
        </header>
        <div className="lx-scroll flex-1 space-y-3 overflow-y-auto bg-[#FAFBFE] px-4 py-4" style={{ maxHeight: 560 }}>
          {msgs.length === 0 && !chat.loading && (
            <div className="py-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#263FA8]"><Sparkles className="h-6 w-6" /></div>
              <h3 className="mt-2 text-[16px] font-bold text-[#0B1020]">Hi {home.student.first_name}! What would you like to talk about?</h3>
              <p className="mt-1 text-[12.5px] text-[#64748B]">Careers, streams, courses, exams, scholarships, study habits — or how you are feeling.</p>
              <div className="mx-auto mt-4 grid max-w-lg gap-2 sm:grid-cols-2">{starters.map((s) => <button key={s} onClick={() => send(s)} className="rounded-xl border border-[#E2E6EF] bg-white px-3 py-2 text-left text-[12.5px] font-semibold text-[#1E2A78] hover:border-[#B9C8EA] hover:shadow-sm">{s}</button>)}</div>
            </div>
          )}
          {msgs.map((m, i) => m.role === "user" ? (
            <div key={m.id || i} className="flex justify-end"><div className="max-w-[80%] rounded-2xl rounded-br-md bg-[#1E2A78] px-3.5 py-2 text-[13px] text-white">{m.content}</div></div>
          ) : (
            <div key={m.id || i} className="flex gap-2">
              <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[#263FA8] shadow-sm ring-1 ring-[#E2E6EF]"><Compass className="h-4 w-4" /></span>
              <div className="min-w-0 max-w-[85%]">
                <div className="rounded-2xl rounded-tl-md border border-[#E2E6EF] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"><Md text={m.content} /></div>
                {(m.followups?.length || m.action === "request_meeting" || m.action === "roadmap") && i === msgs.length - 1 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {m.action === "request_meeting" && <button onClick={() => setReq(true)} className="rounded-full bg-[#1E2A78] px-3 py-1 text-[11.5px] font-semibold text-white">Request a meeting</button>}
                    {m.action === "roadmap" && m.career && <button onClick={() => go("roadmap", { career: m.career })} className="rounded-full bg-[#1E2A78] px-3 py-1 text-[11.5px] font-semibold text-white">Open roadmap</button>}
                    {(m.followups || []).map((f: string) => <button key={f} onClick={() => send(f)} className="rounded-full border border-[#D9E0FB] bg-[#EEF2FF] px-3 py-1 text-[11.5px] font-semibold text-[#263FA8] hover:bg-[#E2E8FC]">{f}</button>)}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 pl-9 text-[12px] text-[#64748B]"><Loader2 className="h-3.5 w-3.5 animate-spin" />Thinking…</div>}
          <div ref={end} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-end gap-2 border-t border-[#EEF1F7] p-3">
          <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} rows={1} aria-label="Ask the counsellor"
            placeholder="Ask about careers, streams, exams — or how you're feeling…" className="max-h-32 min-h-[40px] flex-1 resize-none rounded-xl border border-[#E2E6EF] bg-white px-3 py-2.5 text-[13px] text-[#0B1020] placeholder:text-slate-400 focus:border-[#263FA8] focus:outline-none" />
          <Button type="submit" disabled={busy || !text.trim()} icon={Send}>Send</Button>
        </form>
      </section>
      <aside className="space-y-3">
        <Panel title="Talk to a person">
          <p className="text-[12.5px] leading-relaxed text-[#475569]">The AI is here any time, but your school counsellor is a real person who can meet you and your family.</p>
          <Button className="mt-2.5 w-full" variant="soft" icon={HeartHandshake} onClick={() => setReq(true)} disabled={staff}>{home.meetingRequest ? "Request sent ✓" : "Request a meeting"}</Button>
        </Panel>
        <Panel title="Need help right now?">
          <ul className="space-y-1.5 text-[12.5px] text-[#334155]">{lib.helplines.map((h: any) => <li key={h.number} className="flex justify-between gap-2"><span>{h.name}</span><b className="tabular-nums text-[#0B1020]">{h.number}</b></li>)}</ul>
          <p className="mt-2 text-[11.5px] text-[#64748B]">If something you write sounds worrying, your counsellor is told so they can check on you. You are never in trouble for asking for help.</p>
        </Panel>
      </aside>
      <RequestMeeting open={req} onClose={() => setReq(false)} />
    </div>
  );
}
function RequestMeeting({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { qs, reloadHome } = useCs();
  const [topic, setTopic] = React.useState("Career guidance");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Modal open={open} onClose={onClose} eyebrow="Your school counsellor" title="Request a meeting"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} icon={Send} onClick={async () => { setBusy(true); try { const r = await post(`/api/cs/request${qs}`, { topic, note }); toast({ title: r.already ? "You already have a request open" : "Request sent", description: "Your counsellor will reach out to you soon." }); reloadHome(); onClose(); } finally { setBusy(false); } }}>Send request</Button></>}>
      <div className="space-y-3">
        <Field label="What would you like to talk about?"><select value={topic} onChange={(e) => setTopic(e.target.value)} className={inputCls}>{["Career guidance", "Stream choice", "Courses & colleges", "Exam stress", "Friendships", "Something at home", "Something else"].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="A short note (optional)" hint="Only your counsellor sees this."><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={cn(inputCls, "h-auto py-2")} /></Field>
      </div>
    </Modal>
  );
}
