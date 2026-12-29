"use client";
// AI Smart Counsellor v3 — "My career goal" (grade-by-grade plan from today to the first job) and
// "Compare careers" (up to three side by side). Data comes from /api/cs/goal and /api/cs/compare.
import * as React from "react";
import {
  Check, Flag, GraduationCap, Target, Route as RouteIcon, Sparkles, CalendarCheck, AlertTriangle, Printer, Shuffle, FlaskConical, ArrowRight,
  BookOpen, Info, Columns3, X, MapPin, Rocket, Plus,
} from "lucide-react";
import { Panel, Button, Modal, inputCls, EmptyState, LoadingSkeleton, Banner, useApi } from "../shared";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { printDocumentHtml } from "@/lib/school/print";
import { post, Ring, Pill, CodeTiles, ScoreBar } from "./ui";

type Cx = { qs: string; staff: boolean; lib: any; home: any; reloadHome: () => void; go: (t: any, extra?: any) => void; extra: any };
const card = "rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
const eyebrow = "text-[10.5px] font-bold uppercase tracking-[0.16em]";
const lakh = (s?: number[] | null) => (s ? `₹${s[0]}L → ₹${s[1]}L` : "Varies");
const yrs = (n: number) => `${n % 1 ? n.toFixed(1) : n} ${n === 1 ? "year" : "years"}`;
const statusTone = (s: number) => (s >= 75 ? "#1F9D74" : s >= 50 ? "#263FA8" : "#B7791F");
const qsJoin = (qs: string, rest: string) => `${qs ? qs + "&" : "?"}${rest}`;

/* ================================================================== My career goal */
export function GoalPlanner({ qs, staff, lib, home, reloadHome, go, extra }: Cx) {
  const [career, setCareer] = React.useState<string>(extra?.career || "");
  React.useEffect(() => { if (extra?.career) setCareer(extra.career); }, [extra]);
  const g = useApi<any>(`/api/cs/goal${career ? qsJoin(qs, `career=${career}`) : qs}`, [career]);
  const [plan, setPlan] = React.useState<any>(null);
  React.useEffect(() => { if (g.data?.plan) setPlan(g.data.plan); }, [g.data]);
  const [tryOpen, setTryOpen] = React.useState<any>(null);
  const [note, setNote] = React.useState("");

  const shortlist = React.useMemo(() => Array.from(new Set([...(home.goal ? [home.goal] : []), ...home.saved.filter((s: any) => s.kind === "career").map((s: any) => s.key), ...((home.latest?.careers || []).map((c: any) => c.id))])) as string[], [home]);
  const title = (id: string) => lib.careers.find((c: any) => c.id === id)?.title || id;

  if (g.loading && !plan) return <LoadingSkeleton rows={5} />;
  if (!g.data?.plan && !plan) return (
    <div className="space-y-4">
      <Picker {...{ lib, shortlist, career, setCareer, title }} />
      <EmptyState icon={Flag} title="Choose the career you are aiming for" description="Pick one of your matches, your shortlist or any career. You will get a year-by-year plan from your class today to your first job." />
    </div>
  );
  const p = plan || g.data.plan;
  const cid = p.career.id;
  const isGoal = home.goal === cid;

  const toggle = async (key: string) => {
    if (staff) return;
    setPlan((x: any) => ({ ...x, stages: x.stages.map((s: any) => ({ ...s, actions: s.actions.map((a: any) => (a.key === key ? { ...a, done: !a.done } : a)) })) }));
    await post(`/api/cs/roadmap/toggle${qs}`, { career: cid, item: key }).catch(() => {});
    g.reload(); reloadHome();
  };
  const setGoal = async (id: string | null) => {
    await post(`/api/cs/goal${qs}`, { career: id || "" });
    toast({ title: id ? `${title(id)} is now your career goal` : "Goal cleared", description: id ? "Your plan, checklist and readiness score will follow this career." : undefined });
    reloadHome(); g.reload();
  };
  const saveTry = async (clear = false) => {
    await post(`/api/cs/goal/evidence${qs}`, { career: cid, item: tryOpen.key, note: clear ? "" : note });
    toast({ title: clear ? "Challenge reopened" : "Saved to your evidence folder", description: clear ? undefined : "It also appears in your take-it-with-you portfolio." });
    setTryOpen(null); g.reload(); reloadHome();
  };
  const current = p.stages.find((s: any) => s.current) || p.stages[0];

  return (
    <div className="space-y-4" data-testid="goal-planner">
      <Picker {...{ lib, shortlist, career: cid, setCareer, title }} />

      {/* ---------- destination + journey ribbon */}
      <section className={cn(card, "relative overflow-hidden")}>
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(38,63,168,0.10),transparent_70%)]" />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <CodeTiles code={p.career.code} size="lg" />
            <div className="min-w-0">
              <div className={cn(eyebrow, "text-[#B7791F]")}>{isGoal ? "My career goal" : "Exploring"} · {p.career.cluster}</div>
              <h2 className="mt-0.5 text-[24px] font-bold tracking-[-0.03em] text-[#0B1020]">{p.career.title}</h2>
              <p className="mt-1 max-w-[680px] text-[12.5px] leading-relaxed text-[#475569]">{p.career.day}</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><Pill tone="green">{p.career.outlook} demand</Pill><Pill>{lakh(p.career.salary)} a year</Pill><Pill tone={p.career.ai === "Low" ? "green" : p.career.ai === "Medium" ? "amber" : "red"}>AI impact: {String(p.career.ai).toLowerCase()}</Pill>{p.career.future && <Pill tone="violet"><Rocket className="h-3 w-3" />{p.career.future}</Pill>}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!staff && (isGoal ? <Button size="sm" variant="outline" icon={X} onClick={() => setGoal(null)}>Clear goal</Button> : <Button size="sm" icon={Flag} onClick={() => setGoal(cid)} data-testid="set-goal">Set as my goal</Button>)}
            <Button size="sm" variant="outline" icon={Columns3} onClick={() => go("compare", { ids: [cid, ...p.planB.slice(0, 2).map((x: any) => x.id)] })}>Compare</Button>
            <Button size="sm" variant="outline" icon={Printer} onClick={() => printDocumentHtml(planDoc(p, home.student), `Career plan · ${p.career.title}`)}>Print plan</Button>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-4" data-testid="journey">
          {[
            { icon: MapPin, k: "You are here", v: p.student.grade, s: "today" },
            { icon: BookOpen, k: "School left", v: yrs(p.yearsToRole.school), s: `stream: ${p.stream.name}` },
            { icon: GraduationCap, k: "College", v: yrs(p.yearsToRole.college), s: p.courses[0] },
            { icon: Flag, k: "First role in about", v: yrs(p.yearsToRole.total), s: p.career.roles[0] },
          ].map((x, i) => (
            <div key={x.k} className="relative rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] p-3">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#64748B]"><x.icon className="h-3.5 w-3.5 text-[#263FA8]" />{x.k}</div>
              <div className="mt-0.5 text-[17px] font-bold text-[#0B1020]">{x.v}</div>
              <div className="truncate text-[11.5px] text-[#64748B]" title={x.s}>{x.s}</div>
              {i < 3 && <ArrowRight className="absolute -right-2.5 top-1/2 z-10 hidden h-4 w-4 -translate-y-1/2 rounded-full bg-white text-[#94A3B8] sm:block" />}
            </div>
          ))}
        </div>
      </section>

      {/* ---------- readiness · this month · gaps */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className={card} data-testid="readiness">
          <div className={cn(eyebrow, "text-[#64748B]")}>Goal readiness</div>
          <div className="mt-2 flex items-center gap-3">
            <Ring value={p.readiness.score} size={72} stroke={7} color={statusTone(p.readiness.score)} />
            <div><div className="text-[17px] font-bold text-[#0B1020]">{p.readiness.status}</div><div className="text-[11.5px] text-[#64748B]">From your marks, assessment, plan and experience</div></div>
          </div>
          <div className="mt-3 space-y-2.5">{p.readiness.components.map((c: any) => <ScoreBar key={c.key} label={c.label} value={c.value} suffix={c.value == null ? "" : "%"} hint={c.detail} color={c.value == null ? "#CBD5E1" : statusTone(c.value)} />)}</div>
        </section>
        <section className={card} data-testid="this-month">
          <div className={cn(eyebrow, "text-[#64748B]")}>This month</div>
          <h3 className="mt-1 text-[15px] font-bold text-[#0B1020]">Your next steps</h3>
          <div className="mt-2.5 space-y-1.5">{p.month.map((m: any, i: number) => {
            const on = m.key && p.stages.some((s: any) => s.actions.some((a: any) => a.key === m.key && a.done));
            const isTry = m.from === "try";
            return (
              <button key={i} disabled={staff || !m.key} onClick={() => (isTry ? (setTryOpen(p.tries.find((t: any) => t.key === m.key)), setNote("")) : m.key && toggle(m.key))}
                className={cn("flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-[12px]", on ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-[#EEF1F7] bg-[#FAFBFE] text-[#334155] hover:border-[#B9C8EA]")}>
                <span className={cn("mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-emerald-500 bg-emerald-500 text-white" : "border-[#CBD5E1] bg-white")}>{on ? <Check className="h-3 w-3" /> : isTry ? <FlaskConical className="h-2.5 w-2.5 text-[#B7791F]" /> : null}</span>{m.text}
              </button>
            );
          })}</div>
        </section>
        <section className={card} data-testid="gaps">
          <div className={cn(eyebrow, "text-[#64748B]")}>Gaps to close</div>
          <h3 className="mt-1 text-[15px] font-bold text-[#0B1020]">What stands between you and the goal</h3>
          <ul className="mt-2.5 space-y-2">{p.gaps.length ? p.gaps.map((x: any, i: number) => (
            <li key={i} className="flex gap-2 text-[12.5px] leading-relaxed text-[#334155]">
              {x.kind === "marks" && x.subject ? <span className="mt-0.5 shrink-0 rounded-md bg-amber-50 px-1.5 text-[11px] font-bold tabular-nums text-amber-800">{x.now}%</span> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B7791F]" />}<span>{x.text}</span>
            </li>)) : <li className="text-[12.5px] text-emerald-700">No gaps right now. Keep going!</li>}</ul>
          {p.marks.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{p.marks.map((m: any) => <Pill key={m.subject} tone={m.pct >= p.target ? "green" : "amber"}>{m.subject}: {m.pct}% / {p.target}%</Pill>)}</div>}
        </section>
      </div>

      {/* ---------- year-by-year path */}
      <section className={card}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><div className={cn(eyebrow, "text-[#B7791F]")}>Your path, year by year</div><h3 className="mt-1 text-[18px] font-bold tracking-[-0.02em] text-[#0B1020]">From {p.student.grade} to {p.career.roles[0].toLowerCase()}</h3></div>
          <span className="text-[12px] font-semibold text-[#475569]">{p.stages.flatMap((s: any) => s.actions).filter((a: any) => a.done).length} of {p.stages.flatMap((s: any) => s.actions).length} steps done</span>
        </div>
        <ol className="relative mt-4 space-y-3 before:absolute before:bottom-3 before:left-[15px] before:top-3 before:w-[2px] before:bg-[#E2E6EF]" data-testid="stages">
          {p.stages.map((s: any, si: number) => {
            const n = s.actions.filter((a: any) => a.done).length;
            const future = !s.current && p.stages.findIndex((x: any) => x.current) < si && !/^g\d/.test(s.key) ? true : false;
            return (
              <li key={s.key} className="relative pl-11">
                <span className={cn("absolute left-0 top-3 flex h-8 w-8 items-center justify-center rounded-full border-2 text-[11px] font-bold", n === s.actions.length ? "border-emerald-500 bg-emerald-500 text-white" : s.current ? "border-[#263FA8] bg-[#263FA8] text-white" : "border-[#D9E0FB] bg-white text-[#263FA8]")}>
                  {n === s.actions.length ? <Check className="h-4 w-4" /> : s.key === "college" ? <GraduationCap className="h-4 w-4" /> : s.key === "launch" ? <Flag className="h-4 w-4" /> : s.grade.replace(/\D+/g, " ").trim().split(" ").pop()}
                </span>
                <div className={cn("rounded-xl border p-3.5", s.current ? "border-[#B9C8EA] bg-[#F7F9FF] shadow-[0_6px_18px_rgba(30,42,120,0.08)]" : "border-[#EEF1F7] bg-white", future && "opacity-95")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2"><span className="text-[13.5px] font-bold text-[#0B1020]">{s.grade}</span><span className="text-[13px] text-[#334155]">· {s.title}</span>{s.when && <Pill>{s.when}</Pill>}{s.current && <Pill tone="blue">You are here</Pill>}</div>
                    <span className="text-[11px] font-semibold text-[#64748B]">{n}/{s.actions.length}</span>
                  </div>
                  <div className="mt-2 grid gap-1.5 md:grid-cols-2">{s.actions.map((a: any) => (
                    <button key={a.key} onClick={() => toggle(a.key)} disabled={staff} data-testid="goal-action"
                      className={cn("flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition-colors", a.done ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-[#EEF1F7] bg-[#FAFBFE] text-[#334155] hover:border-[#B9C8EA]")}>
                      <span className={cn("mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded border", a.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-[#CBD5E1] bg-white")}>{a.done && <Check className="h-3 w-3" />}</span><span className={cn(a.done && "line-through decoration-emerald-400")}>{a.text}</span>
                    </button>))}</div>
                  {s.milestone && <div className="mt-2 flex items-start gap-1.5 text-[11.5px] text-[#64748B]"><CalendarCheck className="mt-px h-3.5 w-3.5 shrink-0 text-[#B7791F]" /><span>{s.milestone}</span></div>}
                </div>
              </li>
            );
          })}
        </ol>
        {current && <p className="mt-3 text-[11.5px] text-[#94A3B8]">Tick a step when it is done: your readiness score and the counsellor&apos;s view update straight away.</p>}
      </section>

      {/* ---------- stream & subjects · exams */}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.25fr]">
        <section className={card}>
          <div className={cn(eyebrow, "text-[#64748B]")}>Stream and Grade 11 subjects</div>
          <h3 className="mt-1 text-[15px] font-bold text-[#0B1020]">{p.stream.name}{p.stream.fit != null && <span className="ml-2 text-[12px] font-semibold text-[#263FA8]">{p.stream.fit}% fit for you</span>}</h3>
          {p.subjects && <>
            <div className="mt-2.5 flex flex-wrap gap-1.5">{p.subjects.core.map((x: string) => <Pill key={x} tone="blue">{x}</Pill>)}{p.subjects.fifth && <Pill tone="violet"><Plus className="h-3 w-3" />{p.subjects.fifth}</Pill>}</div>
            <div className="mt-2 text-[11.5px] text-[#64748B]">Other fifth-subject options: {p.subjects.options.filter((x: string) => x !== p.subjects.fifth).join(" · ")}</div>
          </>}
          <ul className="mt-3 space-y-1.5 text-[12.5px] text-[#334155]">
            <li className="flex gap-2"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#263FA8]" />{p.needsStandardMaths ? "Needs Mathematics in Class 11–12: take Standard Mathematics (041) in Class 10." : "Standard or Basic Mathematics both work for this path, but Standard keeps more doors open."}</li>
            {p.stream.alternatives.length > 0 && <li className="flex gap-2"><Shuffle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#263FA8]" />Also reachable from: {p.stream.alternatives.map((a: any) => a.name).join(", ")}.</li>}
            <li className="flex gap-2"><Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B7791F]" />Aim for {p.target}% or more in {p.relevant.join(", ")}.</li>
          </ul>
        </section>
        <section className={card} data-testid="goal-exams">
          <div className={cn(eyebrow, "text-[#64748B]")}>Entrance exams and eligibility</div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[12px]">
              <thead><tr className="border-b border-[#EEF1F7] text-[10.5px] uppercase tracking-[0.1em] text-[#64748B]"><th className="py-1.5 pr-2">Exam</th><th className="py-1.5 pr-2">Usually held</th><th className="py-1.5">Eligibility</th></tr></thead>
              <tbody>{p.exams.map((e: any) => <tr key={e.name} className="border-b border-[#F3F5F9] align-top"><td className="py-2 pr-2 font-semibold text-[#0B1020]">{e.name}{e.later && <div className="text-[10.5px] font-normal text-[#94A3B8]">later in your career</div>}</td><td className="py-2 pr-2 text-[#334155]">{e.when}</td><td className="py-2 text-[#334155]">{e.eligibility || "—"}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-[#94A3B8]">{p.note}</p>
        </section>
      </div>

      {/* ---------- try-it challenges */}
      <section className={card} data-testid="tries">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><div className={cn(eyebrow, "text-[#B7791F]")}>Try it before you choose it</div><h3 className="mt-1 text-[16px] font-bold text-[#0B1020]">Three small challenges that feel like the real work</h3></div>
          <span className="text-[12px] font-semibold text-[#475569]">{p.tries.filter((t: any) => t.done).length}/3 done · saved to your portfolio</span>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">{p.tries.map((t: any) => (
          <div key={t.key} className={cn("flex flex-col rounded-xl border p-3.5", t.done ? "border-emerald-200 bg-emerald-50/60" : "border-[#E2E6EF] bg-[#FAFBFE]")}>
            <div className="flex items-center gap-2"><span className={cn("flex h-7 w-7 items-center justify-center rounded-lg", t.done ? "bg-emerald-500 text-white" : "bg-white text-[#B7791F] shadow-[0_1px_2px_rgba(15,23,42,0.08)]")}>{t.done ? <Check className="h-4 w-4" /> : <FlaskConical className="h-4 w-4" />}</span><h4 className="text-[13.5px] font-bold text-[#0B1020]">{t.title}</h4></div>
            <p className="mt-2 text-[12px] leading-relaxed text-[#334155]">{t.how}</p>
            <div className="mt-1.5 text-[11px] text-[#64748B]"><b>Evidence:</b> {t.evidence}</div>
            {t.done && <blockquote className="mt-2 rounded-lg border-l-2 border-emerald-400 bg-white px-2.5 py-1.5 text-[11.5px] italic text-[#334155]">“{t.note}”</blockquote>}
            {!staff && <div className="mt-auto pt-3"><Button size="sm" variant={t.done ? "outline" : "primary"} onClick={() => { setTryOpen(t); setNote(t.note || ""); }} data-testid="try-open">{t.done ? "Edit reflection" : "I did this"}</Button></div>}
          </div>))}</div>
      </section>

      {/* ---------- what-if streams + plan B */}
      <div className="grid gap-4 lg:grid-cols-2">
        <StreamWhatIf p={p} lib={lib} home={home} setCareer={setCareer} />
        <section className={card}>
          <div className={cn(eyebrow, "text-[#64748B]")}>Plan B: close neighbours</div>
          <h3 className="mt-1 text-[15px] font-bold text-[#0B1020]">If things change, these use the same strengths</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">{p.planB.map((x: any) => (
            <button key={x.id} onClick={() => setCareer(x.id)} className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E6EF] bg-[#FAFBFE] p-3 text-left hover:border-[#B9C8EA] hover:bg-white">
              <span className="min-w-0"><span className="block truncate text-[12.5px] font-semibold text-[#0B1020]">{x.title}</span><span className="block text-[11px] text-[#64748B]">{x.why}</span></span>
              {x.match != null && <span className="text-[12px] font-bold tabular-nums text-[#263FA8]">{x.match}%</span>}
            </button>))}</div>
        </section>
      </div>

      <Modal open={!!tryOpen} onClose={() => setTryOpen(null)} eyebrow="Try-it challenge" title={tryOpen?.title || ""}
        footer={<>{tryOpen?.done && <Button variant="outline" onClick={() => saveTry(true)}>Mark as not done</Button>}<Button variant="outline" onClick={() => setTryOpen(null)}>Cancel</Button><Button icon={Check} disabled={note.trim().length < 10} onClick={() => saveTry()} data-testid="try-save">Save to my evidence</Button></>}>
        {tryOpen && <div className="space-y-3">
          <p className="text-[13px] text-[#334155]">{tryOpen.how}</p>
          <label className="block"><span className="text-[12px] font-semibold text-[#0B1020]">What did you do, what did you enjoy and what was hard?</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={5} className={cn(inputCls, "mt-1.5 h-auto py-2")} placeholder={`For example: ${tryOpen.evidence}. I enjoyed… The hardest part was…`} aria-label="Reflection" /></label>
          <p className="text-[11.5px] text-[#64748B]">A few honest lines are enough. Your counsellor can see this, and it goes into your portfolio as evidence of real experience.</p>
        </div>}
      </Modal>
    </div>
  );
}

function Picker({ lib, shortlist, career, setCareer, title }: { lib: any; shortlist: string[]; career: string; setCareer: (s: string) => void; title: (id: string) => string }) {
  return (
    <section className={cn(card, "py-4")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#0B1020]"><RouteIcon className="h-4 w-4 text-[#263FA8]" />Career</span>
        <select value={career} onChange={(e) => setCareer(e.target.value)} className={cn(inputCls, "w-auto min-w-[260px]")} aria-label="Career goal">
          <option value="">Choose a career…</option>
          {shortlist.length > 0 && <optgroup label="Your goal, matches & shortlist">{shortlist.map((id) => <option key={id} value={id}>{title(id)}</option>)}</optgroup>}
          <optgroup label="All careers">{lib.careers.filter((c: any) => !shortlist.includes(c.id)).map((c: any) => <option key={c.id} value={c.id}>{c.title}</option>)}</optgroup>
        </select>
        <div className="flex flex-wrap gap-1.5">{shortlist.slice(0, 5).map((id) => <button key={id} onClick={() => setCareer(id)} className={cn("rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold", career === id ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#E2E6EF] bg-white text-[#1E2A78] hover:border-[#B9C8EA]")}>{title(id)}</button>)}</div>
      </div>
    </section>
  );
}

function StreamWhatIf({ p, lib, home, setCareer }: { p: any; lib: any; home: any; setCareer: (s: string) => void }) {
  const [k, setK] = React.useState<string>(p.stream.key);
  React.useEffect(() => setK(p.stream.key), [p.stream.key]);
  const s = lib.streams.find((x: any) => x.key === k);
  const match = Object.fromEntries((home.latest?.allCareers || []).map((x: any) => [x.id, x.match]));
  const fit = (home.latest?.streams || []).find((x: any) => x.key === k)?.fit;
  const ok = (lib.careers.find((c: any) => c.id === p.career.id)?.streams || []).includes(k);
  const opens = (s?.careers || []).map((id: string) => lib.careers.find((c: any) => c.id === id)).filter(Boolean).sort((a: any, b: any) => (match[b.id] ?? 0) - (match[a.id] ?? 0));
  return (
    <section className={card} data-testid="whatif">
      <div className={cn(eyebrow, "text-[#64748B]")}>What if I choose…</div>
      <div className="mt-2 flex flex-wrap gap-1.5">{lib.streams.map((x: any) => <button key={x.key} onClick={() => setK(x.key)} className={cn("rounded-full border px-2.5 py-1 text-[11.5px] font-semibold", k === x.key ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#E2E6EF] bg-white text-[#1E2A78] hover:border-[#B9C8EA]")}>{x.short || x.name}</button>)}</div>
      {s && <div className="mt-3 space-y-2.5">
        <div className={cn("flex items-start gap-2 rounded-xl border px-3 py-2 text-[12.5px]", ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900")}>
          {ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{ok ? `${s.name} keeps ${p.career.title} open.` : `${s.name} does not lead to ${p.career.title}: you would need ${p.stream.name}${p.stream.alternatives.length ? ` or ${p.stream.alternatives.map((a: any) => a.name).join(" / ")}` : ""}.`}{fit != null && ` Your fit for this stream: ${fit}%.`}</span>
        </div>
        <div className="text-[12px] text-[#334155]"><b>Subjects:</b> {s.subjects.join(", ")}</div>
        <div className="text-[12px] text-[#334155]"><b>Main exams:</b> {s.exams.slice(0, 4).join(", ")}</div>
        <div><div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#64748B]">Opens {opens.length} careers, for example</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">{opens.slice(0, 8).map((c: any) => <button key={c.id} onClick={() => setCareer(c.id)} className="rounded-full border border-[#E2E6EF] bg-white px-2.5 py-0.5 text-[11.5px] font-semibold text-[#1E2A78] hover:border-[#B9C8EA]">{c.title}{match[c.id] != null && <span className="ml-1 text-[#64748B]">{match[c.id]}%</span>}</button>)}</div></div>
      </div>}
    </section>
  );
}

/* ================================================================== Compare careers */
export function CompareCareers({ qs, lib, home, extra, go }: Cx) {
  const initial = React.useMemo(() => {
    if (extra?.ids?.length) return extra.ids.slice(0, 3);
    const ids = [...(home.goal ? [home.goal] : []), ...((home.latest?.careers || []).map((c: any) => c.id)), ...home.saved.filter((s: any) => s.kind === "career").map((s: any) => s.key)];
    return (Array.from(new Set(ids)) as string[]).slice(0, 3);
  }, [extra, home]);
  const [ids, setIds] = React.useState<string[]>(initial);
  React.useEffect(() => setIds(initial), [initial]);
  const cmp = useApi<any>(ids.length ? `/api/cs/compare${qsJoin(qs, `ids=${ids.join(",")}`)}` : null, [ids.join(",")]);
  const rows: any[] = cmp.data?.rows || [];
  const best = (f: (r: any) => number | null, hi = true) => { const v = rows.map(f).filter((x) => x != null) as number[]; return v.length ? (hi ? Math.max(...v) : Math.min(...v)) : null; };
  const bMatch = best((r) => r.match), bYears = best((r) => r.yearsToRole, false), bPay = best((r) => r.salary?.[1] ?? null), bMarks = best((r) => (r.yourMarks == null ? null : r.yourMarks - r.target));
  const L = ({ children }: { children: React.ReactNode }) => <td className="w-[180px] whitespace-nowrap py-2.5 pr-3 align-top text-[11px] font-bold uppercase tracking-[0.08em] text-[#64748B]">{children}</td>;
  const Win = ({ on, children }: { on: boolean; children: React.ReactNode }) => <span className={cn(on && "rounded-md bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-800")}>{children}</span>;
  return (
    <div className="space-y-4" data-testid="compare">
      <section className={cn(card, "py-4")}>
        <div className={cn(eyebrow, "text-[#B7791F]")}>Compare careers</div>
        <p className="mt-1 text-[12.5px] text-[#475569]">Put up to three careers side by side: your fit, the stream, how long it takes, exams, pay and future demand.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {ids.map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-full border border-[#D9E0FB] bg-[#EEF2FF] py-0.5 pl-2.5 pr-1 text-[12px] font-semibold text-[#263FA8]">{lib.careers.find((c: any) => c.id === id)?.title}<button aria-label="Remove" onClick={() => setIds(ids.filter((x) => x !== id))} className="rounded-full p-0.5 hover:bg-white"><X className="h-3 w-3" /></button></span>)}
          {ids.length < 3 && <select value="" onChange={(e) => e.target.value && setIds([...ids, e.target.value])} className={cn(inputCls, "w-auto min-w-[220px]")} aria-label="Add a career to compare">
            <option value="">+ Add a career…</option>{lib.careers.filter((c: any) => !ids.includes(c.id)).map((c: any) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>}
        </div>
      </section>
      {!ids.length && <EmptyState icon={Columns3} title="Pick careers to compare" description="Add up to three careers from the list." />}
      {cmp.loading && ids.length > 0 && <LoadingSkeleton rows={4} />}
      {rows.length > 0 && (
        <section className={cn(card, "overflow-x-auto p-0")}>
          <table className="w-full min-w-[760px] text-left text-[12.5px] text-[#334155]">
            <thead><tr className="border-b border-[#EEF1F7]"><th className="p-4" />{rows.map((r) => <th key={r.id} className="p-4 align-top"><div className="flex items-center gap-2"><CodeTiles code={r.code} size="sm" /><div><div className="text-[14px] font-bold text-[#0B1020]">{r.title}</div><div className="text-[11px] font-normal text-[#64748B]">{r.cluster}</div></div></div></th>)}</tr></thead>
            <tbody className="[&_td]:px-4 [&_tr]:border-b [&_tr]:border-[#F3F5F9]">
              <tr><L>Your fit</L>{rows.map((r) => <td key={r.id} className="py-2.5">{r.match == null ? <span className="text-[#94A3B8]">Take the assessment</span> : <Win on={r.match === bMatch}>{r.match}%</Win>}</td>)}</tr>
              <tr><L>Your marks vs target</L>{rows.map((r) => <td key={r.id} className="py-2.5">{r.yourMarks == null ? <span className="text-[#94A3B8]">No marks yet</span> : <Win on={r.yourMarks - r.target === bMarks}>{r.yourMarks}% / {r.target}%</Win>}<div className="text-[11px] text-[#64748B]">{r.subjects.join(", ")}</div></td>)}</tr>
              <tr><L>Stream after Grade 10</L>{rows.map((r) => <td key={r.id} className="py-2.5">{r.stream}{r.otherStreams.length > 0 && <div className="text-[11px] text-[#64748B]">also {r.otherStreams.join(", ")}</div>}{r.standardMaths && <div className="text-[11px] text-[#B7791F]">Standard Maths in Class 10</div>}</td>)}</tr>
              <tr><L>Degree</L>{rows.map((r) => <td key={r.id} className="py-2.5">{r.course}</td>)}</tr>
              <tr><L>Time to first job</L>{rows.map((r) => <td key={r.id} className="py-2.5"><Win on={r.yearsToRole === bYears}>about {yrs(r.yearsToRole)}</Win><div className="text-[11px] text-[#64748B]">college {yrs(r.collegeYears)}</div></td>)}</tr>
              <tr><L>Entrance exams</L>{rows.map((r) => <td key={r.id} className="py-2.5">{r.exams.join(", ")}</td>)}</tr>
              <tr><L>Pay (entry → mid)</L>{rows.map((r) => <td key={r.id} className="py-2.5"><Win on={(r.salary?.[1] ?? null) === bPay}>{lakh(r.salary)}</Win></td>)}</tr>
              <tr><L>Demand</L>{rows.map((r) => <td key={r.id} className="py-2.5">{r.outlook}{r.future && <div className="text-[11px] text-[#64748B]">{r.future}</div>}</td>)}</tr>
              <tr><L>AI impact</L>{rows.map((r) => <td key={r.id} className="py-2.5">{r.ai}</td>)}</tr>
              <tr><L>Core skills</L>{rows.map((r) => <td key={r.id} className="py-2.5">{r.skills.join(", ")}</td>)}</tr>
              <tr><L>A day in the job</L>{rows.map((r) => <td key={r.id} className="py-2.5 text-[12px]">{r.day}</td>)}</tr>
              <tr><L> </L>{rows.map((r) => <td key={r.id} className="py-3"><Button size="sm" variant="outline" icon={Sparkles} onClick={() => go("roadmap", { career: r.id })}>See the plan</Button></td>)}</tr>
            </tbody>
          </table>
          <p className="px-4 py-3 text-[11px] text-[#94A3B8]">Highlighted = best of the three. Pay is indicative for India. {cmp.data.note}</p>
        </section>
      )}
    </div>
  );
}

/* ================================================================== printable plan */
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
function planDoc(p: any, st: any) {
  const stages = p.stages.map((s: any) => `<div class="st"><h3>${esc(s.grade)} · ${esc(s.title)}${s.current ? ' <span class="now">You are here</span>' : ""}</h3><ul>${s.actions.map((a: any) => `<li>${a.done ? "☑" : "☐"} ${esc(a.text)}</li>`).join("")}</ul>${s.milestone ? `<div class="ms">${esc(s.milestone)}</div>` : ""}</div>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Career plan</title><style>
  body{font-family:Inter,Arial,sans-serif;color:#0B1020;margin:28px;font-size:12.5px;line-height:1.5}h1{font-size:22px;margin:0}h2{font-size:14px;margin:18px 0 6px;color:#1E2A78;border-bottom:1px solid #E2E6EF;padding-bottom:4px}
  h3{font-size:13px;margin:0 0 4px}.sub{color:#64748B}.st{border:1px solid #E2E6EF;border-radius:8px;padding:8px 12px;margin:6px 0;page-break-inside:avoid}.st ul{margin:2px 0;padding-left:4px;list-style:none}.ms{color:#B7791F;font-size:11.5px}
  .now{background:#263FA8;color:#fff;border-radius:10px;padding:0 6px;font-size:10px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #E2E6EF;padding:5px 7px;text-align:left;vertical-align:top;font-size:11.5px}.k{display:flex;gap:18px;flex-wrap:wrap;margin-top:8px}.k div{border:1px solid #E2E6EF;border-radius:8px;padding:6px 10px}
  </style></head><body><div class="sub">AI Smart Counsellor · Career plan for ${esc(st.name)} (${esc(st.grade)}${st.section ? "-" + esc(st.section) : ""})</div><h1>${esc(p.career.title)}</h1><div class="sub">${esc(p.career.day)}</div>
  <div class="k"><div><b>Readiness</b><br>${p.readiness.score}% · ${esc(p.readiness.status)}</div><div><b>Stream</b><br>${esc(p.stream.name)}</div><div><b>Grade 11 subjects</b><br>${esc([...(p.subjects?.core || []), p.subjects?.fifth].filter(Boolean).join(", "))}</div><div><b>First role in about</b><br>${yrs(p.yearsToRole.total)}</div></div>
  <h2>Year by year</h2>${stages}
  <h2>Entrance exams</h2><table><tr><th>Exam</th><th>Usually held</th><th>Eligibility</th></tr>${p.exams.map((e: any) => `<tr><td>${esc(e.name)}</td><td>${esc(e.when)}</td><td>${esc(e.eligibility || "—")}</td></tr>`).join("")}</table>
  <h2>Gaps to close</h2><ul>${p.gaps.map((g: any) => `<li>${esc(g.text)}</li>`).join("")}</ul>
  <h2>Try-it challenges</h2><ul>${p.tries.map((t: any) => `<li>${t.done ? "☑" : "☐"} <b>${esc(t.title)}</b>: ${esc(t.how)}${t.done ? `<br><i>“${esc(t.note)}”</i>` : ""}</li>`).join("")}</ul>
  <h2>Plan B</h2><p>${p.planB.map((x: any) => esc(x.title)).join(" · ")}</p><p class="sub">${esc(p.note)}</p></body></html>`;
}
