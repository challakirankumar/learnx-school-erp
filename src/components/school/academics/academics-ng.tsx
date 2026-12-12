"use client";
/* Edition 12 (M44) · Academics → Nigerian schools (Africa) — ported from the kit's web/academics.js.
 * One section for schools that run Nigeria's structure: Early Childhood (Creche, Nursery, KG),
 * Primary 1–6, JSS 1–3, SSS 1–3, a three-term session and a report card per term (term-only or
 * cumulative). It reads through the API and never writes directly: every change starts the SAME
 * Command Centre command a person could type or speak (plan → preview → approval → proof). */
import { useEffect, useState } from "react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, useApi } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const TN: Record<number, string> = { 1: "First Term", 2: "Second Term", 3: "Third Term" };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];
const fd = (d?: string | null) => { if (!d) return "—"; const [y, m, x] = d.split("-").map(Number); return `${x} ${MON[m - 1]} ${y}`; };
const STAGE: Record<string, { short: string; icon: string; exam: string }> = {
  "Early Childhood": { short: "Creche · Nursery · KG", icon: "◔", exam: "Often Test · Assignment · Exam, descriptive or A1–F9 grading" },
  Primary: { short: "Primary 1–6", icon: "◑", exam: "Usually CA + Exam (e.g. 30/70)" },
  "Junior Secondary": { short: "JSS 1–3", icon: "◕", exam: "Often 1st CA 20 · 2nd CA 20 · Exam 60, WAEC-style A1–F9" },
  "Senior Secondary": { short: "SSS 1–3", icon: "●", exam: "Often CA 40 · Exam 60, A1–F9 as in WASSCE" },
};
const SETTINGS = [
  { n: 1, t: "Assessment components", d: "Any 1–6 parts with their own maximum: Test 30 · Assignment 20 · Exam 70, or 1st CA 20 · 2nd CA 20 · Exam 60, or CA 40 · Exam 60, or projects and classwork.", say: "set up JSS 1 report card with CA1 20, CA2 20 and exam 60, WAEC grading, third term cumulative" },
  { n: 2, t: "Grading scale", d: "WAEC / NECO A1–F9, Primary A–F, early-years descriptive — or the school's own bands and remarks.", say: "use our own grading for KG 1: A 70, B 60, C 50, D 45, E 40, F 0" },
  { n: 3, t: "How each term is calculated", d: "Per term: this term only · this term with earlier term totals printed · cumulative average of the terms so far · weighted (e.g. 30/30/40). Third Term cumulative is the end-of-session report used for promotion.", say: "make KG 1 second term cumulative" },
];
const PRESET_OPTS: [string, string][] = [["", "Default for the level"], ["ng-sample-tae", "Test 30 · Assignment 20 · Exam 70"], ["ng-primary-30-70", "CA1 15 · CA2 15 · Exam 70 (30/70)"], ["ng-jss-40-60", "CA1 20 · CA2 20 · Exam 60 (40/60)"], ["ng-weighted-session", "CA 40 · Exam 60, weighted session"]];
const MODE_ARG: Record<number, string> = { 1: "term1_mode", 2: "term2_mode", 3: "term3_mode" };
type Step = { k: string; t: string; d: string; act?: string; arg?: string; say: string };
const GUIDE: { phase: string; steps: Step[] }[] = [
  { phase: "Set up", steps: [
    { k: "structure", t: "See the school structure", d: "Levels, classes and arms, pupils, class teachers, and the three terms of the session with the dates that print on every card.", act: "ac-tab", arg: "structure", say: "show the school structure" },
    { k: "arm", t: "Create a class arm with its pupils", d: "Primary 4-A with a class teacher and three pupils. LearnX adds the level's default subjects and report card format; you see it all before approving.", say: "create Primary 4-A with class teacher Mrs. Ngozi Eze and pupils Ada Obi, Musa Bello, Tunde Ade" },
    { k: "calendar", t: "Set the term dates", d: "\u201CDays school opened\u201D and \u201CNext term begins\u201D print on every card, so the term calendar is set once for the whole school.", say: "second term 2026/2027 begins 4 January 2027 and ends 1 April 2027, 60 days, next term begins 26 April 2027" },
    { k: "formats", t: "Choose the report card format", d: "Compare every format with real figures — the three sample cards are reproduced exactly — and choose term-only or cumulative for each term.", act: "ac-tab", arg: "formats", say: "show me the report card formats" },
    { k: "configure", t: "Configure components, grading and terms", d: "Example: JSS 1-A second term becomes cumulative (First + Second Term). The preview shows exactly which settings change.", say: "make JSS 1-A second term cumulative" },
  ] },
  { phase: "Enter", steps: [
    { k: "scores", t: "Enter or paste scores", d: "Score sheet per subject (type, paste from Excel, or say it). Out-of-range and missing scores are flagged before anything is saved.", act: "ac-studio", arg: "scores", say: "enter JSS 1-A mathematics exam scores: Abdullahi Yakubu 44, Blessing Okafor 51, Chiamaka Nnadi 38" },
    { k: "remarks", t: "Ratings and remarks", d: "Affective and psychomotor ratings (1–5) and class / head teacher remarks, with suggested remarks drawn from each pupil's own result.", act: "ac-studio", arg: "remarks", say: "rate Tobi Adeyemi honesty 4, punctuality 5" },
  ] },
  { phase: "Check", steps: [
    { k: "broadsheet", t: "Check the broadsheet", d: "Every pupil, every subject, averages and positions (ties share a position), with anything missing listed.", say: "show the KG 1-Gold third term broadsheet" },
  ] },
  { phase: "Generate & share", steps: [
    { k: "termly", t: "An individual termly report", d: "One pupil's First Term card — the same layout as sample card 1 — previewed and printed.", say: "show Tobi Adeyemi's first term result" },
    { k: "session", t: "The cumulative end-of-session report", d: "Third Term cumulative cards for the whole class: First and Second Term totals, cumulative average, position and promotion. Checked, previewed, approved, then printed.", say: "generate third term cumulative report cards for KG 1" },
    { k: "publish", t: "Publish to parents and verify", d: "Parents see the cards in their portal; each printed card carries a code anyone can verify.", say: "publish KG 1 third term report cards" },
  ] },
];

const chip = "rounded-full border border-dashed border-lx-border px-2.5 py-1 text-[12px] text-slate-600 hover:border-lx-primary hover:text-lx-primary";

/** Open an authenticated Studio file (the sample card, a batch output): fetch with the
 *  session token, then open it — HTML in a new tab (its own blob reference), the rest as a
 *  download. Same pattern as the Canvas's openDoc/ccDownload. */
export async function rcOpen(url: string, fallbackName = "learnx-report.html") {
  const { apiUrl } = await import("@/lib/school/api");
  const token = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
  const res = await fetch(apiUrl(url), { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) { let msg = `Could not open (${res.status})`; try { const j = await res.json(); if (j?.error) msg = j.error; } catch { } throw new Error(msg); }
  const blob = await res.blob();
  if ((res.headers.get("content-type") || "").includes("text/html")) { window.open(URL.createObjectURL(blob), "_blank", "noopener"); return; }
  const a = document.createElement("a");
  const cd = res.headers.get("content-disposition") || "";
  a.href = URL.createObjectURL(blob);
  a.download = /filename="?([^";]+)"?/.exec(cd)?.[1] || fallbackName;
  a.click();
}

export function AcademicsNgView() {
  const app = useApp();
  const [tab, setTab] = useState<"overview" | "structure" | "formats" | "guide">("overview");
  const [form, setForm] = useState<string | null>(null);
  const [cal, setCal] = useState<{ s: string; t: number } | null>(null);
  const [applyTo, setApplyTo] = useState<string | null>(null);
  const [bands, setBands] = useState<[string, number, string][]>([["A", 70, "Excellent"], ["B", 60, "Very Good"], ["C", 50, "Good"], ["D", 45, "Fair"], ["E", 40, "Poor"], ["F", 0, "Fail"]]);
  /* the demonstration's progress survives navigation — like the kit, a step stays done */
  const [done, setDone] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem("ac12_guide_done") || "{}"); } catch { return {}; } });
  const markDone = (k: string) => setDone(d => { const n = { ...d, [k]: true }; try { localStorage.setItem("ac12_guide_done", JSON.stringify(n)); } catch { } return n; });

  /* reads through the API, exactly the kit's run() helper: POST /runs with the command name */
  const [st, setSt] = useState<any>(null);
  const [fm, setFm] = useState<any>(null);
  const cls = useApi<any>("/rc/classes");
  const classes: any[] = cls.data?.classes ?? [];
  useEffect(() => {
    let live = true;
    api<any>("/api/v1/cc/runs", { method: "POST", body: JSON.stringify({ fn: "school_structure", args: {}, campus: "ALL", utterance: "Academics · school structure", channel: "canvas" }) })
      .then((r: any) => { if (live) setSt(r?.answer); }).catch(() => { });
    api<any>("/api/v1/cc/runs", { method: "POST", body: JSON.stringify({ fn: "report_card_formats", args: {}, campus: "ALL", utterance: "Academics · report card formats", channel: "canvas" }) })
      .then((r: any) => { if (live) setFm(r?.answer); }).catch(() => { });
    return () => { live = false; };
  }, []);
  const clsLoading = cls.loading;

  useEffect(() => { if (classes.length && !applyTo) setApplyTo(classes[0].arm); }, [classes.length]);
  const send = (text: string) => app.navigate("ai", "command-centre", { seedSay: text }, "Command Centre");
  const start = (fn: string, args: any, utterance: string) => app.navigate("ai", "command-centre", { seedRun: { fn, args, utterance } }, "Command Centre");
  const openStudio = (t?: string) => app.navigate("academics", "rc-studio", t ? { studioTab: t } : undefined, "Report Card Studio");

  const S = st?.structure; const cur = S?.current;
  const shell = "rounded-2xl border border-lx-border bg-white p-4 shadow-sm";
  const h2 = (t: string, s?: string) => <h2 className="mt-5 mb-2 flex flex-wrap items-baseline gap-2 text-[15px] font-bold text-lx-navy">{t}{s && <small className="text-[12px] font-normal text-slate-500">{s}</small>}</h2>;

  if (clsLoading) return <div className="space-y-4"><Skeleton className="h-8 w-72" /><Skeleton className="h-64 rounded-2xl" /></div>;
  if (cls.error) return <div className="space-y-4"><Breadcrumbs /><PageHeader title="Results & report cards — Nigeria" description="For schools running Early Childhood, Primary 1–6, JSS 1–3 and SSS 1–3 with three terms a session." /><div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700">{cls.error}</div></div>;
  if (!classes.length) return (
    <div className="space-y-4">
      <Breadcrumbs /><PageHeader title="Results & report cards — Nigeria" description="For schools running Early Childhood, Primary 1–6, JSS 1–3 and SSS 1–3 with three terms a session." />
      <div className={shell}><b>No Nigerian school is linked to this account.</b><p className="mt-1 text-[13px] text-slate-600">This section works for schools set up with the Nigerian structure. In the demo, switch the campus to <b>Bright Heritage, Ibadan</b> (Mrs. Funmilayo Adebayo · head teacher) or use the Super Admin.</p></div>
    </div>
  );

  const tabs = (
    <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-lx-border" role="tablist">
      {([["overview", "Overview"], ["structure", "School structure"], ["formats", "Report card formats"], ["studio", "Report Card Studio ↗"], ["guide", "Show me how · demonstration"]] as const).map(([k, label]) => (
        <button key={k} role="tab" aria-selected={tab === k || (k === "studio" && false)} onClick={() => (k === "studio" ? openStudio("setup") : setTab(k as any))}
          className={cn("whitespace-nowrap border-b-2 px-3.5 py-2 text-[13px]", tab === k ? "border-lx-primary font-bold text-lx-primary" : "border-transparent font-medium text-slate-500 hover:text-slate-700")}>{label}</button>
      ))}
    </nav>
  );

  /* ── Overview ── */
  const overview = () => {
    const L = S.levels; const T = S.sessions[cur.session];
    const kg = classes.find((c) => c.config?.term_modes) ?? classes[0];
    const opt = (t: number, mode: string, label: string, d: string) => (
      <div className={cn("rounded-md border px-2 py-1.5 text-[12.5px]", kg?.config?.term_modes?.[t] === mode ? "border-lx-primary bg-indigo-50" : "border-lx-border bg-slate-50")}><b className="block text-[12.5px]">{label}</b>{d}</div>
    );
    return (<>
      {h2("The school", st?.summary)}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-2.5">
        {L.map((l: any) => { const arms = l.classes.flatMap((c: any) => c.arms); const pupils = arms.reduce((n: number, a: any) => n + a.students, 0);
          return (<div key={l.group} className="rounded-xl border border-lx-border border-t-4 border-t-lx-primary bg-white p-3.5 shadow-sm">
            <h3 className="text-[15px] font-bold">{l.group}</h3><div className="text-[12.5px] text-slate-500">{STAGE[l.group]?.short} · {l.note}</div>
            <div className="mt-1.5 flex flex-wrap gap-1">{l.classes.map((c: any) => <span key={c.name} className={cn("rounded-full border px-1.5 py-0.5 text-[12px]", c.arms.length ? "border-lx-primary bg-indigo-50 font-semibold text-lx-primary" : "border-lx-border bg-slate-50 text-slate-600")}>{c.name}</span>)}</div>
            <div className="mt-1.5 text-[22px] font-bold">{arms.length} <small className="text-[12px] font-normal text-slate-500">arm{arms.length === 1 ? "" : "s"} in use · {pupils} pupils</small></div>
            <div className="text-[12.5px] text-slate-500">{STAGE[l.group]?.exam}</div>
          </div>); })}
      </div>
      {h2("One session · three terms · a report card each term", `Session ${cur.session} · highlighted: how ${kg?.arm} is set`)}
      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-lx-border bg-white md:grid-cols-3">
        {[1, 2, 3].map((t) => (<div key={t} className={cn("grid content-start gap-1.5 border-lx-border p-3.5", t < 3 && "border-b md:border-b-0 md:border-r")}>
          <h3 className="flex flex-wrap items-baseline justify-between gap-1.5 text-[15px] font-bold">{TN[t]} <span className="text-[12px] font-normal text-slate-500">{fd(T[t]?.start)} – {fd(T[t]?.end)}</span></h3>
          {t === 1 && opt(1, "TERM_ONLY", "This term only", "CA + exam for the term")}
          {t === 2 && <>{opt(2, "TERM_ONLY", "This term only", "Second Term work alone")}{opt(2, "TERM_WITH_PREVIOUS", "With First Term total", "graded on this term")}{opt(2, "CUMULATIVE_AVERAGE", "Cumulative", "First + Second averaged")}</>}
          {t === 3 && <>{opt(3, "TERM_ONLY", "This term only", "Third Term work alone")}{opt(3, "CUMULATIVE_AVERAGE", "Cumulative end-of-session", "all three terms; promotion")}{opt(3, "WEIGHTED", "Weighted session", "e.g. 30/30/40")}</>}
          <div className="text-[12px] text-slate-500">Next term begins {fd(T[t]?.next_term_begins)}{T[t]?.days_opened ? ` · ${T[t].days_opened} days opened` : ""}</div>
        </div>))}
      </div>
      {h2("What do you want to do?")}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-2.5">
        {([["structure", "Set up classes", "Levels, arms, pupils, class teachers, term dates"], ["formats", "Choose a format", "Term-only or cumulative, with real previews"], ["scores", "Enter scores", "Score sheets, paste from Excel, or say them"],
          ["results", "Check results", "Broadsheet, positions, anything missing"], ["print", "Generate & print", "Termly and end-of-session cards, publish"], ["guide", "Show me how", "A step-by-step demonstration"]] as const).map(([k, b, s]) => (
          <button key={k} onClick={() => (k === "structure" || k === "formats" || k === "guide" ? setTab(k as any) : openStudio(k))}
            className="grid gap-1 rounded-xl border border-lx-border bg-white p-3 text-left shadow-sm hover:border-lx-primary"><b className="text-[14px]">{b}</b><span className="text-[12.5px] text-slate-600">{s}</span><i className="not-italic text-[12px] font-bold text-lx-primary">Open →</i></button>
        ))}
      </div>
      {h2("Or just say it", "Opens the Command Centre with your words; you see a preview before anything is saved")}
      <div className="flex flex-wrap gap-1.5">
        {["show the school structure", "which report card formats can we use for second term?", "how is the KG 1 report card calculated?", "show the JSS 1-A first term broadsheet", "show Tobi Adeyemi's third term result", "generate third term cumulative report cards for KG 1"].map((x) =>
          <button key={x} onClick={() => send(x)} className={chip}>&ldquo;{x}&rdquo;</button>)}
      </div>
    </>);
  };

  /* ── School structure ── */
  const structure = () => {
    const SESS = S.sessions;
    return (<>
      {h2("Levels, classes and arms", "Click an arm to open it in Report Card Studio; add an arm to start a new class")}
      {L2(S.levels).map((l: any) => (<div key={l.group} className="mb-2.5 overflow-hidden rounded-xl border border-lx-border bg-white">
        <h3 className="flex flex-wrap items-baseline gap-2 border-b border-lx-border bg-slate-50 px-3.5 py-2.5 text-[14px] font-bold">{l.group} <small className="text-[12.5px] font-normal text-slate-500">{l.note}</small></h3>
        {l.classes.map((c: any) => (<div key={c.name} className="grid grid-cols-1 items-center gap-2.5 border-b border-lx-border px-3.5 py-2 last:border-b-0 md:grid-cols-[110px_1fr_auto]">
          <b>{c.name}</b>
          <div className="flex flex-wrap gap-1.5">
            {c.arms.length ? c.arms.map((a: any) => <button key={a.id} onClick={() => openStudio("setup")} className="rounded-lg border border-lx-primary bg-indigo-50 px-2.5 py-1 text-[12.5px] hover:border-lx-primary/70"><b className="text-lx-ink">{a.arm}</b> <span className="text-slate-600">· {a.students} pupils · {a.teacher}</span></button>) : <span className="text-[12.5px] text-slate-400">Not set up yet</span>}
          </div>
          <button onClick={() => setForm(form === c.name ? null : c.name)} className="rounded-lg border border-lx-border px-2.5 py-1 text-[12.5px] font-semibold text-slate-600 hover:border-lx-primary">+ Add arm</button>
        </div>))}
        {form && l.classes.some((c: any) => c.name === form) && (<ArmForm cls={form} onDone={() => setDone(d => ({ ...d, arm: true }))} start={start} onCancel={() => setForm(null)} />)}
      </div>))}
      {h2("Term calendar", "Set once for the school; it prints on every card")}
      <div className="learnx-scroll overflow-x-auto rounded-xl border border-lx-border bg-white"><table className="w-full border-collapse text-[12.5px]">
        <thead><tr className="bg-lx-navy text-white">{["Session", "Term", "Begins", "Ends", "Days opened", "Next term begins", ""].map((x) => <th key={x} className="whitespace-nowrap px-2 py-1.5 text-left font-semibold">{x}</th>)}</tr></thead>
        <tbody>
          {Object.entries(SESS).flatMap(([s, T]: any) => [1, 2, 3].map((t) => (<tr key={s + t} className="border-t border-lx-border/60">
            <td className="px-2 py-1.5">{s}</td><td className="px-2 py-1.5 font-bold">{TN[t]}</td><td className="px-2 py-1.5">{fd(T[t]?.start)}</td><td className="px-2 py-1.5">{fd(T[t]?.end)}</td>
            <td className="px-2 py-1.5 tabular-nums">{T[t]?.days_opened ?? "—"}</td><td className="px-2 py-1.5">{fd(T[t]?.next_term_begins)}</td>
            <td className="px-2 py-1.5"><button onClick={() => setCal(cal?.s === s && cal?.t === t ? null : { s, t })} className="rounded-lg border border-lx-border px-2 py-0.5 text-[12px] font-semibold text-slate-600 hover:border-lx-primary">Edit</button></td>
          </tr>)))}
          {cal && SESS[cal.s] && (<tr className="border-t-2 border-lx-border bg-indigo-50/50"><td colSpan={7} className="p-0">
            <CalForm s={cal.s} t={cal.t} cur={SESS[cal.s][cal.t]} onDone={() => setDone(d => ({ ...d, calendar: true }))} start={start} onCancel={() => setCal(null)} />
          </td></tr>)}
        </tbody>
      </table></div>
    </>);
  };

  /* ── Report card formats ── */
  const formats = () => {
    const KEY = /Total|Cumulative|Weighted|Grade/;
    const F: any[] = fm?.formats ?? [];
    return (<>
      {h2("How LearnX fits each school's method", "Every report card is three settings; a school changes any of them per class")}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-2.5">
        {SETTINGS.map((s) => (<div key={s.n} className={shell}><div className="flex items-center gap-2"><span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-lx-primary text-[13px] font-bold text-white">{s.n}</span><b className="text-[14px]">{s.t}</b></div>
          <p className="mt-1 text-[13px] text-slate-600">{s.d}</p><div className="mt-1.5"><button onClick={() => send(s.say)} className={chip}>&ldquo;{s.say}&rdquo;</button></div></div>))}
      </div>
      {h2("Formats", fm?.summary)}
      <div className="mb-2.5 flex flex-wrap items-center gap-2 text-[12.5px] text-slate-600">Apply a format to
        <select value={applyTo ?? ""} onChange={(e) => setApplyTo(e.target.value)} className="rounded-lg border border-lx-border bg-white px-2 py-1">{classes.map((c) => <option key={c.id}>{c.arm}</option>)}</select>
        <span className="text-slate-400">&ldquo;Use for …&rdquo; opens a preview of the change; nothing changes until it is approved.</span></div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-2.5">
        {F.map((f) => (<div key={f.id} className={cn("grid content-start gap-2 rounded-xl border bg-white p-3.5 shadow-sm", f.in_use ? "border-lx-primary ring-1 ring-lx-primary" : "border-lx-border")}>
          <div className="flex items-start justify-between gap-2"><h3 className="text-[14.5px] font-bold">{f.title}</h3>
            {f.in_use ? <span className="whitespace-nowrap rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-lx-primary">In use</span> : f.matches ? <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700">Sample</span> : <span className="whitespace-nowrap rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-sky-700">{TN[f.term]}</span>}</div>
          <div className="flex flex-wrap gap-1">{String(f.columns).split(" · ").map((c: string, i: number) => <span key={i} className={cn("rounded border px-1.5 py-0.5 text-[11px]", KEY.test(c) ? "border-lx-primary bg-indigo-50 font-semibold text-lx-primary" : "border-lx-border bg-slate-50 text-slate-600")}>{c}</span>)}</div>
          <p className="text-[12.5px] text-slate-600">{f.when}</p>
          {f.matches && <p className="text-[12.5px] text-slate-600"><b>Matches:</b> {f.matches}</p>}
          <div className="text-[12.5px]">Sample pupil: <b className="tabular-nums">{f.example}</b></div>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => rcOpen(`/rc/sample?class_id=${f.preview?.class_id}&term=${f.preview?.term}&mode=${f.preview?.mode}&student=${encodeURIComponent(f.preview?.student ?? "")}`).catch((e: any) => alert(e?.message || "could not open"))} className="rounded-lg border border-lx-primary bg-indigo-50 px-2.5 py-1 text-[12px] font-semibold text-lx-primary">Preview with real figures</button>
            <button onClick={() => start("configure_report_card", { class_ref: applyTo, [MODE_ARG[f.term]]: f.mode }, `Use “${f.title}” for ${applyTo}`)} className="rounded-lg border border-lx-border px-2.5 py-1 text-[12px] font-semibold text-slate-600 hover:border-lx-primary">Use for {applyTo}</button>
          </div>
        </div>))}
      </div>
      {h2("The school's own grading scale", "Highest band first; the last band starts at 0")}
      <div className="max-w-[520px] rounded-2xl border border-lx-border bg-white p-4">
        <div className="grid grid-cols-[70px_80px_1fr] gap-1.5 pb-1 text-[12px] font-semibold text-slate-400"><span>Grade</span><span>From %</span><span>Remark</span></div>
        {bands.map((b, i) => (<div key={i} className="grid grid-cols-[70px_80px_1fr] gap-1.5 py-0.5">
          <input aria-label={`Grade ${i + 1}`} value={b[0]} onChange={(e) => setBands(bs => bs.map((x, j) => (j === i ? [e.target.value, x[1], x[2]] : x)))} className="min-w-0 rounded-md border border-lx-border px-2 py-1" />
          <input aria-label="From %" type="number" min={0} max={100} value={b[1]} onChange={(e) => setBands(bs => bs.map((x, j) => (j === i ? [x[0], Number(e.target.value), x[2]] : x)))} className="min-w-0 rounded-md border border-lx-border px-2 py-1" />
          <input aria-label="Remark" value={b[2]} onChange={(e) => setBands(bs => bs.map((x, j) => (j === i ? [x[0], x[1], e.target.value] : x)))} className="min-w-0 rounded-md border border-lx-border px-2 py-1" />
        </div>))}
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button onClick={() => setBands(bs => [...bs.slice(0, -1), ["", Math.max(1, (bs.at(-2)?.[1] ?? 40) - 5), ""], bs.at(-1)!])} className="rounded-lg border border-lx-border px-2.5 py-1 text-[12.5px] font-semibold text-slate-600">+ Band</button>
          {bands.length > 2 && <button onClick={() => setBands(bs => bs.filter((_, j) => j !== bs.length - 2))} className="rounded-lg border border-lx-border px-2.5 py-1 text-[12.5px] font-semibold text-slate-600">− Band</button>}
          <button onClick={() => { const bs = bands.filter(b => b[0]).map(b => ({ grade: String(b[0]).toUpperCase().slice(0, 4), min: Number(b[1]) || 0, ...(b[2] ? { remark: b[2] } : {}) })); start("configure_report_card", { class_ref: applyTo, bands: bs }, `Use our own grading for ${applyTo}: ${bs.map(b => `${b.grade} ${b.min}`).join(", ")}`); }}
            className="rounded-lg border border-lx-primary bg-indigo-50 px-2.5 py-1 text-[12.5px] font-semibold text-lx-primary">Preview this scale for {applyTo}</button>
        </div>
      </div>
    </>);
  };

  /* ── Guided demonstration ── */
  const guide = () => {
    const all = GUIDE.flatMap(p => p.steps); const n = all.filter(s => done[s.k]).length; let i = 0;
    return (<>
      {h2("A practical demonstration, step by step", "Each step does the real work in this demo school. “Do it” uses the screen; the quoted sentence does the same thing by typing or voice.")}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="h-1.5 min-w-[160px] flex-1 overflow-hidden rounded-full border border-lx-border bg-slate-100"><i className="block h-full bg-lx-primary" style={{ width: `${Math.round(n * 100 / all.length)}%` }} /></div>
        <span className="text-[12px] text-slate-500">{n} of {all.length} steps done</span>
        {n > 0 && <button onClick={() => { setDone({}); try { localStorage.removeItem("ac12_guide_done"); } catch { } }} className="rounded-lg border border-lx-border px-2.5 py-1 text-[12.5px] font-semibold text-slate-600">Start again</button>}
      </div>
      <div className="grid gap-4">
        {GUIDE.map(p => (<div key={p.phase}><h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-lx-primary">{p.phase}</h3>
          {p.steps.map(s => { i++; return (<div key={s.k} data-step={s.k} className={cn("mb-2 grid grid-cols-[36px_1fr] gap-3 rounded-xl border bg-white p-3.5", done[s.k] ? "border-lx-primary bg-indigo-50/50" : "border-lx-border")}>
            <span className={cn("grid h-8 w-8 place-items-center rounded-full border-2 border-lx-primary font-extrabold text-lx-primary", done[s.k] && "bg-lx-primary text-white")}>{done[s.k] ? "✓" : i}</span>
            <div><h4 className="text-[14.5px] font-bold">{s.t}</h4><p className="mb-2 text-[13px] text-slate-600">{s.d}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => { markDone(s.k); if (s.act === "ac-tab") setTab((s.arg || "structure") as any); else if (s.act === "ac-studio") openStudio(s.arg); else send(s.say); }}
                  className="rounded-lg border border-lx-primary bg-indigo-50 px-2.5 py-1 text-[12.5px] font-semibold text-lx-primary">{s.act ? "Open" : "Do it"}</button>
                <q className="text-[12.5px] text-slate-400">&ldquo;{s.say}&rdquo;</q>
              </div></div></div>); })}
        </div>))}
      </div>
    </>);
  };

  return (<div className="space-y-4">
    <Breadcrumbs />
    <PageHeader title="Results & report cards — Nigeria" description="For schools running Early Childhood, Primary 1–6, JSS 1–3 and SSS 1–3 with three terms a session. Set up classes and the term calendar, choose how each term's report card is calculated, enter scores, and generate termly or cumulative end-of-session report cards. Every change shows a preview first and is kept with proof — and anything here can also be typed or spoken in the Command Centre." />
    {tabs}
    {!S ? <div className="text-[13px] text-slate-500">Loading the school…</div> : tab === "structure" ? structure() : tab === "formats" ? formats() : tab === "guide" ? guide() : overview()}
  </div>);
}

const L2 = (levels: any) => levels ?? [];

function ArmForm({ cls, onDone, start, onCancel }: { cls: string; onDone: () => void; start: (fn: string, args: any, u: string) => void; onCancel: () => void }) {
  const [arm, setArm] = useState("A"); const [teacher, setTeacher] = useState(""); const [preset, setPreset] = useState(""); const [students, setStudents] = useState("");
  return (<form onSubmit={(e) => { e.preventDefault();
    const list = students.split(/\r?\n|\t|,/).map(x => x.trim()).filter(Boolean);
    const args = { class_name: cls, arm: arm.trim() || "A", ...(teacher ? { teacher: teacher.trim() } : {}), ...(preset ? { preset } : {}), ...(list.length ? { students: list } : {}) };
    onDone(); start("create_class_arm", args, `Create ${cls}-${args.arm}${args.teacher ? ` with class teacher ${args.teacher}` : ""}${list.length ? ` and ${list.length} pupils` : ""}`);
  }} className="grid gap-2.5 border-t border-lx-border bg-indigo-50/60 px-3.5 py-3">
    <b className="text-[13px]">New arm for {cls}</b>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5">
      <label className="grid gap-1 text-[12.5px] font-semibold text-slate-600">Arm <input value={arm} onChange={e => setArm(e.target.value)} maxLength={12} required className="rounded-md border border-lx-border bg-white px-2 py-1.5 font-normal text-lx-ink" placeholder="A, B, Gold…" /></label>
      <label className="grid gap-1 text-[12.5px] font-semibold text-slate-600">Class teacher <input value={teacher} onChange={e => setTeacher(e.target.value)} className="rounded-md border border-lx-border bg-white px-2 py-1.5 font-normal text-lx-ink" placeholder="Mrs. Ngozi Eze" /></label>
      <label className="grid gap-1 text-[12.5px] font-semibold text-slate-600">Report card format <select value={preset} onChange={e => setPreset(e.target.value)} className="rounded-md border border-lx-border bg-white px-2 py-1.5 font-normal text-lx-ink">{PRESET_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    </div>
    <label className="grid gap-1 text-[12.5px] font-semibold text-slate-600">Pupils (one per line, or paste a column from Excel) <textarea value={students} onChange={e => setStudents(e.target.value)} className="min-h-[70px] resize-y rounded-md border border-lx-border bg-white px-2 py-1.5 font-normal text-lx-ink" placeholder={"Ada Obi\nMusa Bello"} /></label>
    <div className="flex flex-wrap items-center gap-2"><button className="rounded-lg bg-lx-primary px-3 py-1.5 text-[12.5px] font-semibold text-white">Preview new arm</button><button type="button" onClick={onCancel} className="rounded-lg border border-lx-border px-3 py-1.5 text-[12.5px] font-semibold text-slate-600">Cancel</button><span className="text-[12px] text-slate-500">Nothing is saved until you approve the preview.</span></div>
  </form>);
}

function CalForm({ s, t, cur, onDone, start, onCancel }: { s: string; t: number; cur: any; onDone: () => void; start: (fn: string, args: any, u: string) => void; onCancel: () => void }) {
  const [v, setV] = useState({ start: cur?.start ?? "", end: cur?.end ?? "", days_opened: cur?.days_opened ?? "", next_term_begins: cur?.next_term_begins ?? "" });
  return (<form onSubmit={(e) => { e.preventDefault();
    const args: any = { session: s, term: t };
    for (const k of ["start", "end", "next_term_begins"] as const) if (v[k] && v[k] !== cur?.[k]) args[k] = v[k];
    if (v.days_opened !== "" && Number(v.days_opened) !== cur?.days_opened) args.days_opened = Number(v.days_opened);
    if (Object.keys(args).length === 2) return;
    onDone(); start("set_term_calendar", args, `Set ${TN[t]} ${s} dates`);
  }} className="grid gap-2.5 bg-indigo-50/60 px-3.5 py-3">
    <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5">
      <label className="grid gap-1 text-[12.5px] font-semibold text-slate-600">Term begins <input type="date" value={v.start} onChange={e => setV({ ...v, start: e.target.value })} className="rounded-md border border-lx-border bg-white px-2 py-1.5 font-normal text-lx-ink" /></label>
      <label className="grid gap-1 text-[12.5px] font-semibold text-slate-600">Term ends <input type="date" value={v.end} onChange={e => setV({ ...v, end: e.target.value })} className="rounded-md border border-lx-border bg-white px-2 py-1.5 font-normal text-lx-ink" /></label>
      <label className="grid gap-1 text-[12.5px] font-semibold text-slate-600">Days school opened <input type="number" min={1} max={150} value={v.days_opened} onChange={e => setV({ ...v, days_opened: e.target.value })} className="rounded-md border border-lx-border bg-white px-2 py-1.5 font-normal text-lx-ink" /></label>
      <label className="grid gap-1 text-[12.5px] font-semibold text-slate-600">Next term begins <input type="date" value={v.next_term_begins} onChange={e => setV({ ...v, next_term_begins: e.target.value })} className="rounded-md border border-lx-border bg-white px-2 py-1.5 font-normal text-lx-ink" /></label>
    </div>
    <div className="flex flex-wrap items-center gap-2"><button className="rounded-lg bg-lx-primary px-3 py-1.5 text-[12.5px] font-semibold text-white">Preview date change</button><button type="button" onClick={onCancel} className="rounded-lg border border-lx-border px-3 py-1.5 text-[12.5px] font-semibold text-slate-600">Cancel</button><span className="text-[12px] text-slate-500">Prints on every {TN[t]} card as &ldquo;Days school opened&rdquo; and &ldquo;Next term begins&rdquo;.</span></div>
  </form>);
}
