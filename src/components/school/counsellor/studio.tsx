"use client";
// AI Smart Counsellor — Counsellor Studio (the school counsellor's side). A module home with focus pills and
// grouped cards; every module opens inline with "← All modules", KPI tiles and an "About this module" panel.
import * as React from "react";
import {
  Compass, Users, HeartPulse, Activity, Inbox, ShieldAlert, ClipboardList, CalendarClock, BarChart3, History, FileDown, Plus, Printer, Download,
  ChevronDown, Check, X, Search, FileText, Eye, Sparkles, AlertTriangle, BellRing, CalendarCheck, GraduationCap, UserRound, Phone, ArrowRight, Send,
  BookOpen, Target, Info,
} from "lucide-react";
import { Hero, KpiCard, Button, Modal, Field, inputCls, EmptyState, LoadingSkeleton, ErrorState, Banner, ModuleCard, CardSection, DataTable, useApi, Panel } from "../shared";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { post, Radar, ScoreBar, CodeTiles, Pill, SubHead, BackTo, TIER_TONE, RIASEC_META, ORDER, downloadCsv, printSheet, esc } from "./ui";
import { StudentCounsellor, ReportView } from "./student";

type View = "home" | "caseload" | "pulse" | "directory" | "referrals" | "flags" | "screening" | "meetings" | "insights" | "records" | "reports";
type Nav = { view: View; student?: number; preview?: boolean };
const StudioCtx = React.createContext<{ go: (v: View, x?: Partial<Nav>) => void; openStudent: (id: number) => void; home: any; reloadHome: () => void }>(null as any);
const useStudio = () => React.useContext(StudioCtx);
const d = (s?: string | null) => (s ? new Date(String(s).replace(" ", "T")).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
const greet = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const PRI_TONE: Record<string, any> = { high: "red", medium: "amber", low: "slate" };
const STATUS_TONE: Record<string, any> = { open: "blue", monitoring: "violet", closed: "slate", new: "amber", accepted: "green", declined: "slate", pending: "amber", scheduled: "blue", done: "green", acknowledged: "slate", resolved: "green" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const ABOUT: Record<Exclude<View, "home">, { title: string; desc: string; icon: any; what: string; can: string[]; out: string[] }> = {
  caseload: { title: "Caseload", icon: Users, desc: "Every student you are supporting — open, monitoring and closed cases with their session history.", what: "One place for the students on your caseload, sorted by status and priority, with follow-ups that are due.",
    can: ["Open a case with concerns and priority", "Log a session: mood, notes, what was agreed and next steps", "Move a case to monitoring or close it"], out: ["Caseload summary and session log in the Reports Center", "A printable case file for each student"] },
  pulse: { title: "Pulse — early warning", icon: Activity, desc: "An explainable watch list built from attendance, marks trend, wellbeing checks and flags.", what: "Spots students who may need a check-in before a problem grows. Every score shows its reasons — no black box.",
    can: ["See who is on Attention or Watch and why", "Open the student's 360° record", "Open a case straight from the list"], out: ["Pulse watch list export"] },
  directory: { title: "Student directory", icon: GraduationCap, desc: "Every student from Grade 5 up, with their pulse tier, assessment status and open cases.", what: "Find any eligible student quickly and see where they are in career guidance and wellbeing.",
    can: ["Search and filter by grade or status", "Open the 360° record or the assessment report", "See the counsellor exactly as the student sees it"], out: ["Assessment results export"] },
  referrals: { title: "Referral inbox", icon: Inbox, desc: "Requests for support from teachers, parents and students themselves.", what: "Nothing slips through: every referral is accepted into a case or declined with a record.",
    can: ["Accept a referral — it opens a case automatically", "Decline or close a referral", "Log a new referral you received in person"], out: ["Referrals log"] },
  flags: { title: "Safety & wellbeing flags", icon: ShieldAlert, desc: "Worrying messages to the AI counsellor and low 'feeling safe' scores — raised to you automatically.", what: "Students' chats stay private, but if a message suggests distress or danger, you get a flag with the excerpt so you can act.",
    can: ["Acknowledge a flag and add a note", "Mark it resolved after follow-up", "Open the student's record"], out: ["Flags appear in the student's 360° timeline"] },
  screening: { title: "Wellbeing screening", icon: HeartPulse, desc: "Quick six-domain wellbeing checks — mood, worry, friendships, family, studies and feeling safe.", what: "A light-touch check you can run in a short conversation; any domain at 2 or below is flagged.",
    can: ["Record a wellbeing check (1–5 on each domain)", "See school-wide domain averages", "Spot flagged checks quickly"], out: ["Screening summary export"] },
  meetings: { title: "Guardian meetings", icon: CalendarClock, desc: "Offer parents up to three time slots, confirm one, and record the outcome.", what: "Schedules parent conversations about careers, streams or wellbeing without back-and-forth calls.",
    can: ["Propose a meeting with 2–3 slots", "Confirm the slot the family chose", "Mark it done or declined"], out: ["Guardian meetings export"] },
  insights: { title: "Assessment insights", icon: BarChart3, desc: "How students are taking the career assessments — by grade, interest type, stream fit and careers.", what: "Plan career talks, stream-choice sessions and clubs from real data about your students' interests.",
    can: ["Track completion by grade", "See the spread of Holland codes, stream fit and popular careers", "Assign the assessment to a grade or class with a due date"], out: ["Assessment results and stream-fit exports"] },
  records: { title: "Records 360°", icon: History, desc: "Everything about one student on one timeline — assessments, sessions, referrals, checks, meetings and flags.", what: "Prepare for a meeting in a minute with the full picture of a student.",
    can: ["Pick any student", "Read the full timeline", "Print the record"], out: ["Printable student record"] },
  reports: { title: "Reports Center", icon: FileDown, desc: "Every counselling report in one place — download as CSV or print a clean copy.", what: "Ready-made reports for the principal, governors and your own records. Private session notes are never exported.",
    can: ["Preview any report", "Download CSV", "Print or save as PDF"], out: ["Caseload, sessions, referrals, screening, meetings, assessments, pulse, stream fit"] },
};

export function CounsellorStudio() {
  const home = useApi<any>("/api/cs/studio/home");
  const [nav, setNav] = React.useState<Nav>({ view: "home" });
  const go = React.useCallback((view: View, x: Partial<Nav> = {}) => { setNav({ view, ...x }); if (typeof window !== "undefined") window.scrollTo({ top: 0 }); }, []);
  const openStudent = React.useCallback((id: number) => go("records", { student: id }), [go]);
  if (home.loading) return <div className="space-y-4"><div className="h-[86px] animate-pulse rounded-[18px] bg-[#E1E5F1]" /><LoadingSkeleton rows={5} /></div>;
  if (home.error) return <ErrorState message={home.error} onRetry={home.reload} />;
  const h = home.data;
  return (
    <StudioCtx.Provider value={{ go, openStudent, home: h, reloadHome: home.reload }}>
      {nav.view === "home" ? <StudioHome /> : (
        <Workspace view={nav.view}>
          {nav.view === "caseload" && <Caseload startNew={!!nav.preview} />}
          {nav.view === "pulse" && <Pulse />}
          {nav.view === "directory" && <Directory />}
          {nav.view === "referrals" && <Referrals />}
          {nav.view === "flags" && <Flags />}
          {nav.view === "screening" && <Screening />}
          {nav.view === "meetings" && <Meetings />}
          {nav.view === "insights" && <Insights />}
          {nav.view === "records" && <Records student={nav.student} preview={nav.preview} />}
          {nav.view === "reports" && <Reports />}
        </Workspace>
      )}
    </StudioCtx.Provider>
  );
}

/* ------------------------------------------------------------------ home */
function StudioHome() {
  const { go, home: h } = useStudio();
  const first = String(h.name || "").replace(/^(Ms|Mr|Mrs|Dr)\.?\s+/i, "").split(" ")[0];
  const date = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const pills = ([
    { n: h.focus.crisis, label: "safety flags", tone: "border-rose-300 bg-rose-50 text-rose-800", view: "flags" },
    { n: h.focus.attention, label: "need attention", tone: "border-rose-200 bg-rose-50 text-rose-700", view: "pulse" },
    { n: h.focus.concerns, label: "wellbeing flags", tone: "border-amber-200 bg-amber-50 text-amber-800", view: "flags" },
    { n: h.focus.referrals, label: "new referrals", tone: "border-blue-200 bg-blue-50 text-blue-800", view: "referrals" },
    { n: h.focus.meetings, label: "meetings to confirm", tone: "border-violet-200 bg-violet-50 text-violet-800", view: "meetings" },
    { n: h.focus.followups, label: "follow-ups due", tone: "border-emerald-200 bg-emerald-50 text-emerald-800", view: "caseload" },
  ] as { n: number; label: string; tone: string; view: View }[]).filter((p) => p.n > 0);
  return (
    <div className="space-y-6">
      <Hero title="Counsellor Studio" icon={Compass} subtitle="AI Smart Counsellor — care, career guidance and wellbeing for every student from Grade 5 up"
        action={<Button size="sm" variant="primary" icon={Plus} onClick={() => go("caseload", { preview: true })}>New case</Button>} />
      <section className="relative overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-[radial-gradient(circle,rgba(183,121,31,0.10),transparent_70%)]" />
        <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#B7791F]">— {date}</div>
        <h2 className="mt-1 text-[24px] font-bold tracking-[-0.03em] text-[#0B1020]">{greet()}, {first}.</h2>
        <p className="mt-0.5 text-[13px] text-[#475569]">{pills.length ? "Here is today's focus." : "All clear — nothing urgent today. A good day for career sessions."}</p>
        {pills.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{pills.map((p) => <button key={p.label} onClick={() => go(p.view)} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-transform hover:-translate-y-px", p.tone)}><b className="tabular-nums">{p.n}</b>{p.label}<ArrowRight className="h-3 w-3 opacity-60" /></button>)}</div>}
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard label="Eligible students" value={h.eligible.toLocaleString("en-IN")} icon={GraduationCap} context="Grade 5 and above" />
          <KpiCard label="Active caseload" value={h.caseload} icon={Users} context={`${h.cases.open} open · ${h.cases.monitoring} monitoring`} />
          <KpiCard label="Assessed" value={h.assessed} icon={ClipboardList} context={`${Math.round((h.assessed / Math.max(1, h.eligible)) * 100)}% of eligible students`} />
          <KpiCard label="Pulse watch" value={h.tiers.Attention + h.tiers.Watch} icon={Activity} context={`${h.tiers.Attention} attention · ${h.tiers.Watch} watch`} />
        </div>
      </section>
      <CardSection title="Care & caseload" description="The students you are supporting right now" cols={4}>
        <ModuleCard title="Caseload" icon={Users} description="Open, monitoring and closed cases with sessions and follow-ups." onClick={() => go("caseload")} />
        <ModuleCard title="Pulse — early warning" icon={Activity} badge="AI" description="Explainable watch list from attendance, marks, checks and flags." onClick={() => go("pulse")} />
        <ModuleCard title="Referral inbox" icon={Inbox} description="Requests from teachers, parents and students themselves." onClick={() => go("referrals")} />
        <ModuleCard title="Safety & wellbeing flags" icon={ShieldAlert} description="Worrying messages and low 'feeling safe' scores, raised to you." onClick={() => go("flags")} />
      </CardSection>
      <CardSection title="Career guidance" description="Assessments, reports and stream counselling" cols={3}>
        <ModuleCard title="Assessment insights" icon={BarChart3} badge="AI" description="Completion by grade, interest types, stream fit and popular careers." onClick={() => go("insights")} />
        <ModuleCard title="Student directory" icon={GraduationCap} description="Every eligible student with pulse tier and assessment status." onClick={() => go("directory")} />
        <ModuleCard title="Wellbeing screening" icon={HeartPulse} description="Six-domain wellbeing checks with automatic flags." onClick={() => go("screening")} />
      </CardSection>
      <CardSection title="Coordination & records" description="Families, history and reporting" cols={3}>
        <ModuleCard title="Guardian meetings" icon={CalendarClock} description="Offer slots, confirm the family's choice, record outcomes." onClick={() => go("meetings")} />
        <ModuleCard title="Records 360°" icon={History} description="One student, one timeline — everything in one place." onClick={() => go("records")} />
        <ModuleCard title="Reports Center" icon={FileDown} description="CSV and print-ready reports for every part of your work." onClick={() => go("reports")} />
      </CardSection>
    </div>
  );
}

function Workspace({ view, children }: { view: Exclude<View, "home">; children: React.ReactNode }) {
  const { go } = useStudio();
  const a = ABOUT[view];
  const [open, setOpen] = React.useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]"><BackTo label="All modules" onClick={() => go("home")} /><span className="text-[#94A3B8]">/</span><span className="font-semibold text-[#0B1020]">{a.title}</span></div>
      <section className="rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-start gap-3 p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF1F8] text-[#1E2A78]"><a.icon className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><h1 className="text-[18px] font-bold tracking-[-0.02em] text-[#0B1020]">{a.title}</h1><p className="mt-0.5 text-[12.5px] text-[#475569]">{a.desc}</p></div>
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-[#1E2A78] hover:bg-[#F1F4FA]"><Info className="h-3.5 w-3.5" />About this module<ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} /></button>
        </div>
        {open && (
          <div className="grid gap-4 border-t border-[#EEF1F7] bg-[#FAFBFE] p-4 text-[12.5px] text-[#334155] md:grid-cols-3">
            <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">What it&apos;s for</div><p className="mt-1">{a.what}</p></div>
            <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">What you can do</div><ul className="mt-1 space-y-0.5">{a.can.map((x) => <li key={x}>• {x}</li>)}</ul></div>
            <div><div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Reports & outputs</div><ul className="mt-1 space-y-0.5">{a.out.map((x) => <li key={x}>• {x}</li>)}</ul></div>
          </div>
        )}
      </section>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ pick a student */
function StudentPicker({ value, onChange, label = "Student" }: { value: any; onChange: (s: any) => void; label?: string }) {
  const [q, setQ] = React.useState("");
  const [deb, setDeb] = React.useState("");
  React.useEffect(() => { const t = setTimeout(() => setDeb(q), 250); return () => clearTimeout(t); }, [q]);
  const res = useApi<any>(deb.length >= 2 ? `/api/cs/studio/students?q=${encodeURIComponent(deb)}&limit=8` : null, [deb]);
  if (value) return (
    <Field label={label}><div className="flex items-center justify-between gap-2 rounded-lg border border-[#D9E0FB] bg-[#EEF2FF] px-3 py-2 text-[13px]"><span><b className="text-[#0B1020]">{value.name}</b> <span className="text-[#64748B]">· {value.grade}-{value.section}</span></span><button type="button" onClick={() => onChange(null)} className="text-[#64748B] hover:text-[#0B1020]" aria-label="Change student"><X className="h-4 w-4" /></button></div></Field>
  );
  return (
    <Field label={label}>
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name or admission number…" className={cn(inputCls, "pl-9")} autoFocus /></div>
      {deb.length >= 2 && (
        <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-[#E2E6EF] bg-white">
          {res.loading ? <div className="px-3 py-2 text-[12px] text-[#64748B]">Searching…</div> : (res.data?.students || []).length ? res.data.students.map((s: any) => (
            <button type="button" key={s.id} onClick={() => onChange(s)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px] hover:bg-[#F6F7FB]"><span><b className="text-[#0B1020]">{s.name}</b> <span className="text-[#64748B]">· {s.grade}-{s.section} · {s.admission_no}</span></span><Pill tone={TIER_TONE[s.pulse.tier]}>{s.pulse.tier}</Pill></button>
          )) : <div className="px-3 py-2 text-[12px] text-[#64748B]">No students from Grade 5 up match.</div>}
        </div>
      )}
    </Field>
  );
}

function Chips({ options, value, onChange }: { options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return <div className="flex flex-wrap gap-1.5">{options.map((o) => { const on = value.includes(o); return <button type="button" key={o} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])} className={cn("rounded-full border px-2.5 py-1 text-[12px] font-semibold", on ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#E2E6EF] bg-white text-[#475569] hover:border-[#B9C8EA]")}>{on && <Check className="mr-1 inline h-3 w-3" />}{o}</button>; })}</div>;
}
function Seg({ options, value, onChange }: { options: { value: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void }) {
  return <div className="inline-flex flex-wrap rounded-xl border border-[#E2E6EF] bg-[#F6F7FB] p-1">{options.map((o) => <button key={o.value} onClick={() => onChange(o.value)} className={cn("rounded-lg px-3 py-1.5 text-[12.5px] font-semibold", value === o.value ? "bg-white text-[#1E2A78] shadow-sm" : "text-[#64748B] hover:text-[#0B1020]")}>{o.label}{o.count != null && <span className="ml-1.5 tabular-nums text-[#94A3B8]">{o.count}</span>}</button>)}</div>;
}

/* ------------------------------------------------------------------ caseload */
function NewCase({ open, onClose, onDone, preset }: { open: boolean; onClose: () => void; onDone: () => void; preset?: any }) {
  const { home } = useStudio();
  const [st, setSt] = React.useState<any>(preset || null);
  const [concerns, setConcerns] = React.useState<string[]>([]);
  const [priority, setPriority] = React.useState("medium");
  const [summary, setSummary] = React.useState("");
  const [follow, setFollow] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setSt(preset || null); setConcerns([]); setPriority("medium"); setSummary(""); setFollow(""); } }, [open, preset]);
  return (
    <Modal open={open} onClose={onClose} eyebrow="Caseload" title="Open a new case" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || !st || !concerns.length} icon={Plus} onClick={async () => {
      setBusy(true); try { await post("/api/cs/studio/cases", { student: st.id, concerns, priority, summary, next_follow_up: follow || null }); toast({ title: "Case opened", description: st.name }); onDone(); onClose(); } catch (e: any) { toast({ title: "Couldn't open the case", description: e.message, variant: "destructive" }); } finally { setBusy(false); } }}>Open case</Button></>}>
      <div className="space-y-3.5">
        <StudentPicker value={st} onChange={setSt} />
        <Field label="Concerns" required><Chips options={home.concerns} value={concerns} onChange={setConcerns} /></Field>
        <Field label="Priority"><Seg value={priority} onChange={setPriority} options={[{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }]} /></Field>
        <Field label="Summary" hint="Private to counselling staff."><textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} className={cn(inputCls, "h-auto py-2")} /></Field>
        <Field label="First follow-up"><input type="date" value={follow} onChange={(e) => setFollow(e.target.value)} className={inputCls} /></Field>
      </div>
    </Modal>
  );
}
function Caseload({ startNew = false }: { startNew?: boolean }) {
  const { openStudent, reloadHome } = useStudio();
  const res = useApi<any>("/api/cs/studio/cases");
  const [f, setF] = React.useState("all");
  const [q, setQ] = React.useState("");
  const [creating, setCreating] = React.useState(startNew);
  const [file, setFile] = React.useState<any>(null);
  if (res.loading) return <LoadingSkeleton rows={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  const all = res.data.cases;
  const count = (s: string) => all.filter((c: any) => c.status === s).length;
  const today = res.data.today;
  const list = all.filter((c: any) => (f === "all" || c.status === f) && (!q || c.name.toLowerCase().includes(q.toLowerCase())));
  const refresh = () => { res.reload(); reloadHome(); };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Open" value={count("open")} icon={Users} context="being actively supported" />
        <KpiCard label="Monitoring" value={count("monitoring")} icon={Eye} context="checking in from time to time" />
        <KpiCard label="Follow-ups due" value={all.filter((c: any) => c.status !== "closed" && c.next_follow_up && c.next_follow_up <= today).length} icon={BellRing} context="today or overdue" />
        <KpiCard label="Closed" value={count("closed")} icon={Check} context="this year" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Seg value={f} onChange={setF} options={[{ value: "all", label: "All", count: all.length }, { value: "open", label: "Open", count: count("open") }, { value: "monitoring", label: "Monitoring", count: count("monitoring") }, { value: "closed", label: "Closed", count: count("closed") }]} />
        <div className="flex gap-2"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search caseload…" className={cn(inputCls, "w-56 pl-9")} /></div><Button icon={Plus} onClick={() => setCreating(true)}>New case</Button></div>
      </div>
      {list.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((c: any) => {
          const due = c.status !== "closed" && c.next_follow_up && c.next_follow_up <= today;
          return (
            <button key={c.id} onClick={() => setFile(c)} className="flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-[#C9D0E6] hover:shadow-[0_10px_24px_rgba(30,42,120,0.10)]">
              <div className="flex w-full items-start justify-between gap-2"><div><div className="text-[14px] font-bold text-[#0B1020]">{c.name}</div><div className="text-[11.5px] text-[#64748B]">{c.grade}-{c.section} · opened {d(c.opened_at)}</div></div><div className="flex flex-col items-end gap-1"><Pill tone={STATUS_TONE[c.status]}>{cap(c.status)}</Pill><Pill tone={PRI_TONE[c.priority]}>{cap(c.priority)}</Pill></div></div>
              <div className="mt-2 flex flex-wrap gap-1">{c.concerns.map((x: string) => <Pill key={x}>{x}</Pill>)}</div>
              {c.summary && <p className="mt-2 line-clamp-2 text-[12px] text-[#475569]">{c.summary}</p>}
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#EEF1F7] pt-2.5 text-[11.5px] text-[#64748B]"><span>{c.sessions} session{c.sessions === 1 ? "" : "s"}{c.last_session ? ` · last ${d(c.last_session)}` : ""}</span>{c.next_follow_up && c.status !== "closed" && <span className={cn("font-semibold", due ? "text-rose-600" : "text-[#475569]")}>Follow-up {d(c.next_follow_up)}</span>}</div>
            </button>
          );
        })}</div>
      ) : <EmptyState icon={Users} title="No cases here" description="Open a case when a student needs ongoing support." action={<Button icon={Plus} onClick={() => setCreating(true)}>New case</Button>} />}
      <NewCase open={creating} onClose={() => setCreating(false)} onDone={refresh} />
      {file && <CaseFile c={file} onClose={() => setFile(null)} onChanged={refresh} openStudent={(id) => { setFile(null); openStudent(id); }} />}
    </div>
  );
}
function CaseFile({ c, onClose, onChanged, openStudent }: { c: any; onClose: () => void; onChanged: () => void; openStudent: (id: number) => void }) {
  const rec = useApi<any>(`/api/cs/studio/student/${c.student_id}`);
  const [log, setLog] = React.useState(false);
  const [status, setStatus] = React.useState(c.status);
  const sessions = (rec.data?.sessions || []).filter((s: any) => s.case_id === c.id);
  const setTo = async (s: string) => { await post(`/api/cs/studio/cases/${c.id}`, { status: s }); setStatus(s); onChanged(); toast({ title: `Case ${s === "closed" ? "closed" : `moved to ${s}`}` }); };
  const print = () => printSheet(`Case file — ${c.name}`, `${c.grade}-${c.section} · opened ${d(c.opened_at)} · ${cap(status)} · ${cap(c.priority)} priority`,
    `<h2>Concerns</h2><p>${c.concerns.map((x: string) => `<span class="chip">${esc(x)}</span>`).join("")}</p>${c.summary ? `<h2>Summary</h2><p>${esc(c.summary)}</p>` : ""}
     <h2>Sessions (${sessions.length})</h2>${sessions.map((s: any) => `<p><b>${d(s.date)}</b> · ${esc(s.mood || "—")} · ${s.minutes} min · ${esc(s.by_user || "")}<br/>${esc(s.notes)}${s.agreed.length ? `<br/><span class="muted">Agreed:</span> ${esc(s.agreed.join("; "))}` : ""}${s.next_steps.length ? `<br/><span class="muted">Next:</span> ${esc(s.next_steps.join("; "))}` : ""}</p>`).join("") || "<p class='muted'>No sessions yet.</p>"}`);
  return (
    <Modal open onClose={onClose} wide eyebrow={`Case file · ${c.grade}-${c.section}`} title={c.name}
      footer={<><Button variant="ghost" icon={History} onClick={() => openStudent(c.student_id)}>Open 360° record</Button><Button variant="outline" icon={Printer} onClick={print}>Print</Button><Button icon={Plus} onClick={() => setLog(true)}>Log a session</Button></>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2"><Pill tone={PRI_TONE[c.priority]}>{cap(c.priority)} priority</Pill>{c.concerns.map((x: string) => <Pill key={x}>{x}</Pill>)}
          <span className="ml-auto"><Seg value={status} onChange={setTo} options={[{ value: "open", label: "Open" }, { value: "monitoring", label: "Monitoring" }, { value: "closed", label: "Closed" }]} /></span></div>
        {c.summary && <div className="rounded-xl bg-[#F6F7FB] p-3 text-[12.5px] text-[#334155]">{c.summary}</div>}
        <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Session timeline</div>
        {rec.loading ? <LoadingSkeleton rows={2} /> : sessions.length ? (
          <ol className="relative space-y-3 border-l-2 border-[#E2E6EF] pl-4">{sessions.map((s: any) => (
            <li key={s.id} className="relative"><span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-white bg-[#263FA8]" />
              <div className="flex flex-wrap items-center gap-2 text-[12px]"><b className="text-[#0B1020]">{d(s.date)}</b>{s.mood && <Pill tone="violet">Mood: {s.mood}</Pill>}<span className="text-[#64748B]">{s.minutes} min · {s.by_user}</span></div>
              <p className="mt-1 text-[12.5px] text-[#334155]">{s.notes}</p>
              {s.agreed.length > 0 && <div className="mt-1 text-[12px] text-[#475569]"><b>Agreed:</b> {s.agreed.join(" · ")}</div>}
              {s.next_steps.length > 0 && <div className="text-[12px] text-[#475569]"><b>Next steps:</b> {s.next_steps.join(" · ")}</div>}
            </li>))}</ol>
        ) : <p className="text-[12.5px] text-[#64748B]">No sessions logged yet.</p>}
      </div>
      <LogSession open={log} onClose={() => setLog(false)} caseId={c.id} onDone={() => { rec.reload(); onChanged(); }} />
    </Modal>
  );
}
function LogSession({ open, onClose, caseId, onDone }: { open: boolean; onClose: () => void; caseId: number; onDone: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = React.useState<any>({ date: today, mood: "Okay", minutes: 30, notes: "", agreed: "", next_steps: "", next_follow_up: "" });
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) setF({ date: today, mood: "Okay", minutes: 30, notes: "", agreed: "", next_steps: "", next_follow_up: "" }); }, [open, today]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open={open} onClose={onClose} eyebrow="Case file" title="Log a session" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || !f.notes.trim()} onClick={async () => {
      setBusy(true); try { await post(`/api/cs/studio/cases/${caseId}/sessions`, f); toast({ title: "Session logged" }); onDone(); onClose(); } catch (e: any) { toast({ title: "Couldn't save", description: e.message, variant: "destructive" }); } finally { setBusy(false); } }}>Save session</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date"><input type="date" value={f.date} onChange={set("date")} className={inputCls} /></Field>
          <Field label="Mood"><select value={f.mood} onChange={set("mood")} className={inputCls}>{["Very low", "Low", "Okay", "Good", "Very good"].map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Minutes"><input type="number" min={5} max={120} value={f.minutes} onChange={set("minutes")} className={inputCls} /></Field>
        </div>
        <Field label="Notes" required hint="Private — never exported or shown to the student or family."><textarea value={f.notes} onChange={set("notes")} rows={3} className={cn(inputCls, "h-auto py-2")} /></Field>
        <Field label="What was agreed" hint="One per line"><textarea value={f.agreed} onChange={set("agreed")} rows={2} className={cn(inputCls, "h-auto py-2")} /></Field>
        <Field label="Next steps" hint="One per line"><textarea value={f.next_steps} onChange={set("next_steps")} rows={2} className={cn(inputCls, "h-auto py-2")} /></Field>
        <Field label="Next follow-up"><input type="date" value={f.next_follow_up} onChange={set("next_follow_up")} className={inputCls} /></Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ pulse */
function Pulse() {
  const { openStudent, reloadHome } = useStudio();
  const res = useApi<any>("/api/cs/studio/pulse");
  const [tier, setTier] = React.useState("all");
  const [caseFor, setCaseFor] = React.useState<any>(null);
  if (res.loading) return <LoadingSkeleton rows={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  const p = res.data;
  const rows = p.students.filter((s: any) => tier === "all" || s.tier === tier);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Attention" value={p.attention} icon={AlertTriangle} context="score 40 or more" tone="text-rose-700 bg-rose-50" />
        <KpiCard label="Watch" value={p.watch} icon={Eye} context="score 20–39" tone="text-amber-700 bg-amber-50" />
        <KpiCard label="On the list" value={p.total} icon={Activity} context="students with any signal" />
        <KpiCard label="Signals used" value={5} icon={Sparkles} context="attendance · marks · checks · flags · cases" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Panel title="Watch list" subtitle="Highest score first — open a record or a case in one click" actions={<Seg value={tier} onChange={setTier} options={[{ value: "all", label: "All" }, { value: "Attention", label: "Attention" }, { value: "Watch", label: "Watch" }]} />}>
          <DataTable rows={rows} rowKey={(r: any) => r.id} empty={<EmptyState icon={Check} title="Nobody on the list" />}
            columns={[
              { key: "name", label: "Student", render: (r: any) => <div><div className="font-semibold text-[#0B1020]">{r.name}</div><div className="text-[11.5px] text-[#64748B]">{r.grade}-{r.section}</div></div> },
              { key: "score", label: "Pulse", render: (r: any) => <div className="flex items-center gap-2"><span className="w-7 text-right font-bold tabular-nums">{r.score}</span><Pill tone={TIER_TONE[r.tier]}>{r.tier}</Pill></div> },
              { key: "factors", label: "Why", render: (r: any) => <div className="max-w-[420px] text-[12px] text-[#475569]">{r.factors.join(" · ")}</div> },
              { key: "a", label: "", render: (r: any) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => openStudent(r.id)}>Record</Button><Button size="sm" variant="soft" onClick={() => setCaseFor({ id: r.id, name: r.name, grade: r.grade, section: r.section })}>Open case</Button></div> },
            ]} />
        </Panel>
        <Panel title="How Pulse is scored" subtitle="Transparent and explainable">
          <ul className="space-y-1.5 text-[12px] text-[#334155]">{p.method.map((m: string) => <li key={m} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#263FA8]" />{m}</li>)}</ul>
          <p className="mt-3 text-[11.5px] text-[#64748B]">Pulse is a prompt to check in, never a label. Use your professional judgement.</p>
        </Panel>
      </div>
      <NewCase open={!!caseFor} onClose={() => setCaseFor(null)} preset={caseFor} onDone={() => { res.reload(); reloadHome(); }} />
    </div>
  );
}

/* ------------------------------------------------------------------ directory */
function Directory() {
  const { openStudent, go } = useStudio();
  const [grade, setGrade] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [q, setQ] = React.useState("");
  const [deb, setDeb] = React.useState("");
  React.useEffect(() => { const t = setTimeout(() => setDeb(q), 250); return () => clearTimeout(t); }, [q]);
  const res = useApi<any>(`/api/cs/studio/students?limit=60${grade ? `&grade=${grade}` : ""}${status ? `&status=${status}` : ""}${deb ? `&q=${encodeURIComponent(deb)}` : ""}`);
  const [report, setReport] = React.useState<number | null>(null);
  const grades = res.data?.grades || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or admission number…" className={cn(inputCls, "pl-9")} /></div>
        <Seg value={status} onChange={setStatus} options={[{ value: "", label: "All" }, { value: "assessed", label: "Assessed" }, { value: "pending", label: "Not assessed" }, { value: "attention", label: "On Pulse" }]} />
      </div>
      <div className="flex flex-wrap gap-1.5">{[{ id: "", name: "All grades" }, ...grades].map((g: any) => <button key={g.id} onClick={() => setGrade(String(g.id))} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", grade === String(g.id) ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#E2E6EF] bg-white text-[#475569] hover:border-[#B9C8EA]")}>{g.name}</button>)}</div>
      {res.error ? <ErrorState message={res.error} onRetry={res.reload} /> : res.loading || !res.data ? <LoadingSkeleton rows={4} /> : (
        <>
          <div className="text-[12px] text-[#64748B]">Showing {res.data.students.length} of {res.data.total.toLocaleString("en-IN")} students</div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{res.data.students.map((s: any) => (
            <section key={s.id} className="flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF1F8] text-[12px] font-bold text-[#1E2A78]">{s.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span><div className="min-w-0"><div className="truncate text-[13.5px] font-bold text-[#0B1020]">{s.name}</div><div className="text-[11.5px] text-[#64748B]">{s.grade}-{s.section} · {s.admission_no}</div></div></div>
                <Pill tone={TIER_TONE[s.pulse.tier]}>{s.pulse.tier} · {s.pulse.score}</Pill>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                {s.assessment ? <><CodeTiles code={s.assessment.code} size="sm" /><span className="truncate text-[#475569]">{s.assessment.stream || s.assessment.top}</span></> : <Pill>Not assessed</Pill>}
                {s.cases > 0 && <Pill tone="blue">{s.cases} open case</Pill>}
              </div>
              <div className="mt-auto flex gap-1.5 pt-3">
                <Button size="sm" variant="outline" icon={History} onClick={() => openStudent(s.id)}>360°</Button>
                {s.assessment && <Button size="sm" variant="outline" icon={FileText} onClick={() => setReport(s.id)}>Report</Button>}
                <Button size="sm" variant="ghost" icon={Eye} onClick={() => go("records", { student: s.id, preview: true })}>Student view</Button>
              </div>
            </section>
          ))}</div>
          {!res.data.students.length && <EmptyState icon={Search} title="No students match" />}
        </>
      )}
      {report && <ReportModal studentId={report} onClose={() => setReport(null)} />}
    </div>
  );
}
function ReportModal({ studentId, onClose }: { studentId: number; onClose: () => void }) {
  const rec = useApi<any>(`/api/cs/studio/student/${studentId}`);
  const rep = useApi<any>(rec.data?.latest ? `/api/cs/report/${rec.data.latest.id}` : null, [rec.data?.latest?.id]);
  return (
    <Modal open onClose={onClose} wide eyebrow="Assessment report" title={rec.data?.student?.name || "Report"}>
      {rec.loading || !rec.data || rep.loading || (rec.data.latest && !rep.data) ? <LoadingSkeleton rows={4} /> : rep.data ? <ReportView data={rep.data} compact /> : <EmptyState icon={FileText} title="No completed assessment" />}
    </Modal>
  );
}

/* ------------------------------------------------------------------ referrals */
function Referrals() {
  const { home, openStudent, reloadHome } = useStudio();
  const res = useApi<any>("/api/cs/studio/referrals");
  const [f, setF] = React.useState("new");
  const [adding, setAdding] = React.useState(false);
  if (res.loading) return <LoadingSkeleton rows={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  const all = res.data.referrals;
  const c = (s: string) => all.filter((x: any) => x.status === s).length;
  const act = async (x: any, status: string) => { const r = await post(`/api/cs/studio/referrals/${x.id}`, { status }); toast({ title: status === "accepted" ? "Accepted — case opened" : `Referral ${status}`, description: x.name }); res.reload(); reloadHome(); return r; };
  const list = all.filter((x: any) => f === "all" || x.status === f);
  const SRC: Record<string, string> = { self: "Student (self)", teacher: "Teacher", parent: "Parent", counsellor: "Counsellor" };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="New" value={c("new")} icon={Inbox} context="waiting for you" />
        <KpiCard label="Self-referrals" value={all.filter((x: any) => x.source === "self").length} icon={UserRound} context="students who asked for help" />
        <KpiCard label="Accepted" value={c("accepted")} icon={Check} context="turned into cases" />
        <KpiCard label="Urgent" value={all.filter((x: any) => x.urgency === "urgent" && x.status === "new").length} icon={AlertTriangle} context="new and urgent" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2"><Seg value={f} onChange={setF} options={[{ value: "new", label: "New", count: c("new") }, { value: "accepted", label: "Accepted", count: c("accepted") }, { value: "declined", label: "Declined", count: c("declined") }, { value: "all", label: "All", count: all.length }]} /><Button icon={Plus} onClick={() => setAdding(true)}>Log a referral</Button></div>
      {list.length ? <div className="space-y-2.5">{list.map((x: any) => (
        <section key={x.id} className="flex flex-wrap items-start gap-3 rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="min-w-0 flex-1 basis-[300px]">
            <div className="flex flex-wrap items-center gap-2"><b className="text-[14px] text-[#0B1020]">{x.name}</b><span className="text-[12px] text-[#64748B]">{x.grade}-{x.section}</span><Pill tone={STATUS_TONE[x.status]}>{cap(x.status)}</Pill>{x.urgency === "urgent" && <Pill tone="red">Urgent</Pill>}</div>
            <div className="mt-0.5 text-[11.5px] text-[#64748B]">{SRC[x.source] || x.source}{x.referred_by && x.source !== "self" ? ` · ${x.referred_by}` : ""} · {d(x.created_at)}</div>
            <p className="mt-1.5 text-[12.5px] text-[#334155]">{x.reason}</p>
            {x.concerns.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{x.concerns.map((k: string) => <Pill key={k}>{k}</Pill>)}</div>}
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => openStudent(x.student_id)}>Record</Button>
            {x.status === "new" && <><Button size="sm" variant="outline" onClick={() => act(x, "declined")}>Decline</Button><Button size="sm" icon={Check} onClick={() => act(x, "accepted")}>Accept</Button></>}
          </div>
        </section>))}</div> : <EmptyState icon={Inbox} title="Inbox zero" description="No referrals in this view." />}
      <NewReferral open={adding} onClose={() => setAdding(false)} concerns={home.concerns} onDone={() => { res.reload(); reloadHome(); }} />
    </div>
  );
}
function NewReferral({ open, onClose, concerns: options, onDone }: { open: boolean; onClose: () => void; concerns: string[]; onDone: () => void }) {
  const [st, setSt] = React.useState<any>(null);
  const [f, setF] = React.useState<any>({ source: "teacher", referred_by: "", reason: "", urgency: "normal", concerns: [] });
  React.useEffect(() => { if (open) { setSt(null); setF({ source: "teacher", referred_by: "", reason: "", urgency: "normal", concerns: [] }); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} eyebrow="Referral inbox" title="Log a referral" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!st || !f.reason.trim()} onClick={async () => { try { await post("/api/cs/studio/referrals", { ...f, student: st.id }); toast({ title: "Referral logged" }); onDone(); onClose(); } catch (e: any) { toast({ title: "Couldn't save", description: e.message, variant: "destructive" }); } }}>Save referral</Button></>}>
      <div className="space-y-3">
        <StudentPicker value={st} onChange={setSt} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From"><select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} className={inputCls}><option value="teacher">Teacher</option><option value="parent">Parent</option><option value="self">Student (self)</option><option value="counsellor">Counsellor</option></select></Field>
          <Field label="Referred by"><input value={f.referred_by} onChange={(e) => setF({ ...f, referred_by: e.target.value })} placeholder="Name" className={inputCls} /></Field>
        </div>
        <Field label="Reason" required><textarea value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} rows={3} className={cn(inputCls, "h-auto py-2")} /></Field>
        <Field label="Concerns"><Chips options={options} value={f.concerns} onChange={(v) => setF({ ...f, concerns: v })} /></Field>
        <Field label="Urgency"><Seg value={f.urgency} onChange={(v) => setF({ ...f, urgency: v })} options={[{ value: "normal", label: "Normal" }, { value: "urgent", label: "Urgent" }]} /></Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ flags */
function Flags() {
  const { openStudent, reloadHome } = useStudio();
  const res = useApi<any>("/api/cs/studio/alerts");
  const [note, setNote] = React.useState<any>(null);
  const [text, setText] = React.useState("");
  if (res.loading) return <LoadingSkeleton rows={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  const all = res.data.alerts;
  const open = all.filter((x: any) => x.status === "new");
  const set = async (x: any, status: string, n?: string) => { await post(`/api/cs/studio/alerts/${x.id}`, { status, note: n }); toast({ title: status === "resolved" ? "Flag resolved" : "Flag acknowledged" }); res.reload(); reloadHome(); };
  return (
    <div className="space-y-4">
      <Banner tone="info" title="Students' chats stay private">You only see the short excerpt that raised a flag. Crisis replies to the student always include Tele-MANAS 14416, Childline 1098 and 112.</Banner>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Safety flags" value={open.filter((x: any) => x.kind === "crisis").length} icon={ShieldAlert} context="new — act today" tone="text-rose-700 bg-rose-50" />
        <KpiCard label="Wellbeing flags" value={open.filter((x: any) => x.kind !== "crisis").length} icon={HeartPulse} context="new" tone="text-amber-700 bg-amber-50" />
        <KpiCard label="Acknowledged" value={all.filter((x: any) => x.status === "acknowledged").length} icon={Eye} context="being followed up" />
        <KpiCard label="Resolved" value={all.filter((x: any) => x.status === "resolved").length} icon={Check} context="closed out" />
      </div>
      {all.length ? <div className="space-y-2.5">{all.map((x: any) => (
        <section key={x.id} className={cn("flex flex-wrap items-start gap-3 rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]", x.status === "new" && x.kind === "crisis" ? "border-rose-300" : x.status === "new" ? "border-amber-200" : "border-[#E2E6EF]")}>
          <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", x.kind === "crisis" ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-600")}>{x.kind === "crisis" ? <ShieldAlert className="h-5 w-5" /> : <HeartPulse className="h-5 w-5" />}</span>
          <div className="min-w-0 flex-1 basis-[280px]">
            <div className="flex flex-wrap items-center gap-2"><b className="text-[14px] text-[#0B1020]">{x.name}</b><span className="text-[12px] text-[#64748B]">{x.grade}-{x.section}</span><Pill tone={x.kind === "crisis" ? "red" : "amber"}>{x.kind === "crisis" ? "Safety" : "Wellbeing"}</Pill><Pill tone={STATUS_TONE[x.status]}>{cap(x.status)}</Pill></div>
            <div className="mt-0.5 text-[11.5px] text-[#64748B]">From the {x.source === "chat" ? "AI counsellor chat" : x.source} · {d(x.created_at)}</div>
            {x.excerpt && <blockquote className="mt-1.5 border-l-2 border-[#E2E6EF] pl-2.5 text-[12.5px] italic text-[#334155]">“{x.excerpt}”</blockquote>}
            {x.note && <div className="mt-1.5 text-[12px] text-[#475569]"><b>Note:</b> {x.note} <span className="text-[#94A3B8]">— {x.ack_by}</span></div>}
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => openStudent(x.student_id)}>Record</Button>
            {x.status === "new" && <Button size="sm" onClick={() => { setNote(x); setText(""); }}>Acknowledge</Button>}
            {x.status === "acknowledged" && <Button size="sm" variant="outline" icon={Check} onClick={() => set(x, "resolved")}>Resolve</Button>}
          </div>
        </section>))}</div> : <EmptyState icon={ShieldAlert} title="No flags" description="Nothing has been raised." />}
      <Modal open={!!note} onClose={() => setNote(null)} eyebrow="Safety & wellbeing" title="Acknowledge flag" footer={<><Button variant="outline" onClick={() => setNote(null)}>Cancel</Button><Button onClick={async () => { await set(note, "acknowledged", text); setNote(null); }}>Acknowledge</Button></>}>
        <Field label="What will you do?" hint="e.g. Spoke to the student at break; informed the class teacher."><textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={cn(inputCls, "h-auto py-2")} /></Field>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ screening */
function Screening() {
  const { home, openStudent, reloadHome } = useStudio();
  const res = useApi<any>("/api/cs/studio/screenings");
  const [rec, setRec] = React.useState(false);
  if (res.loading) return <LoadingSkeleton rows={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  const { screenings, domains, averages } = res.data;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Checks recorded" value={screenings.length} icon={ClipboardList} context="all time" />
        <KpiCard label="Flagged" value={screenings.filter((x: any) => x.flagged).length} icon={AlertTriangle} context="any domain at 2 or below" tone="text-amber-700 bg-amber-50" />
        <KpiCard label="Students checked" value={new Set(screenings.map((x: any) => x.student_id)).size} icon={Users} context="unique students" />
        <KpiCard label="Lowest domain" value={(() => { const e = Object.entries(averages).filter(([, v]) => v != null).sort((a: any, b: any) => a[1] - b[1])[0]; return e ? domains.find((x: any) => x.key === e[0])?.name : "—"; })()} icon={HeartPulse} context="school-wide average" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Panel title="Domain averages" subtitle="1 = struggling · 5 = doing well" actions={<Button size="sm" icon={Plus} onClick={() => setRec(true)}>Record a check</Button>}>
          <div className="space-y-2.5">{domains.map((x: any) => <ScoreBar key={x.key} label={x.name} value={averages[x.key]} max={5} color={(averages[x.key] ?? 5) <= 2.5 ? "#D97706" : "#1F9D74"} />)}</div>
        </Panel>
        <Panel title="Recent checks">
          <DataTable rows={screenings.slice(0, 50)} rowKey={(r: any) => r.id} empty={<EmptyState icon={HeartPulse} title="No checks yet" action={<Button icon={Plus} onClick={() => setRec(true)}>Record a check</Button>} />}
            columns={[
              { key: "name", label: "Student", render: (r: any) => <button onClick={() => openStudent(r.student_id)} className="text-left"><div className="font-semibold text-[#0B1020] hover:underline">{r.name}</div><div className="text-[11.5px] text-[#64748B]">{r.grade}-{r.section} · {d(r.date)}</div></button> },
              ...domains.map((x: any) => ({ key: x.key, label: x.name.split(" ")[0], render: (r: any) => <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-md text-[12px] font-bold", r.scores[x.key] <= 2 ? "bg-amber-100 text-amber-800" : "bg-[#F1F4F9] text-[#334155]")}>{r.scores[x.key] ?? "—"}</span> })),
              { key: "flagged", label: "", render: (r: any) => r.flagged ? <Pill tone="amber">Flagged</Pill> : null },
            ]} />
        </Panel>
      </div>
      <RecordCheck open={rec} onClose={() => setRec(false)} domains={home.domains} onDone={() => { res.reload(); reloadHome(); }} />
    </div>
  );
}
function RecordCheck({ open, onClose, domains, onDone }: { open: boolean; onClose: () => void; domains: any[]; onDone: () => void }) {
  const [st, setSt] = React.useState<any>(null);
  const [scores, setScores] = React.useState<Record<string, number>>({});
  const [note, setNote] = React.useState("");
  React.useEffect(() => { if (open) { setSt(null); setScores({}); setNote(""); } }, [open]);
  const done = domains.every((x) => scores[x.key]);
  return (
    <Modal open={open} onClose={onClose} eyebrow="Wellbeing screening" title="Record a wellbeing check" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!st || !done} onClick={async () => { try { const r = await post("/api/cs/studio/screenings", { student: st.id, scores, note }); toast({ title: r.flagged ? "Saved — flagged for follow-up" : "Check saved", description: st.name }); onDone(); onClose(); } catch (e: any) { toast({ title: "Couldn't save", description: e.message, variant: "destructive" }); } }}>Save check</Button></>}>
      <div className="space-y-3.5">
        <StudentPicker value={st} onChange={setSt} />
        {domains.map((x) => (
          <div key={x.key} className="flex flex-wrap items-center justify-between gap-2"><span className="text-[13px] font-semibold text-[#0B1020]">{x.name}</span>
            <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} onClick={() => setScores({ ...scores, [x.key]: n })} className={cn("h-8 w-8 rounded-lg border text-[12.5px] font-bold", scores[x.key] === n ? (n <= 2 ? "border-amber-500 bg-amber-500 text-white" : "border-[#263FA8] bg-[#263FA8] text-white") : "border-[#E2E6EF] bg-white text-[#475569] hover:border-[#B9C8EA]")}>{n}</button>)}</div></div>
        ))}
        <p className="text-[11.5px] text-[#64748B]">1 = struggling a lot · 3 = okay · 5 = doing really well. A 'Feeling safe' score of 2 or below also raises a flag.</p>
        <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={cn(inputCls, "h-auto py-2")} /></Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ meetings */
function Meetings() {
  const { openStudent, reloadHome } = useStudio();
  const res = useApi<any>("/api/cs/studio/meetings");
  const [f, setF] = React.useState("pending");
  const [adding, setAdding] = React.useState(false);
  if (res.loading) return <LoadingSkeleton rows={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  const all = res.data.meetings;
  const c = (s: string) => all.filter((x: any) => x.status === s).length;
  const upd = async (x: any, body: any, msg: string) => { await post(`/api/cs/studio/meetings/${x.id}`, body); toast({ title: msg, description: x.name }); res.reload(); reloadHome(); };
  const slot = (s: string) => new Date(s).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const list = all.filter((x: any) => f === "all" || x.status === f);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Pending" value={c("pending")} icon={CalendarClock} context="waiting for a slot" />
        <KpiCard label="Scheduled" value={c("scheduled")} icon={CalendarCheck} context="confirmed" />
        <KpiCard label="Done" value={c("done")} icon={Check} context="held" />
        <KpiCard label="Declined" value={c("declined")} icon={X} context="not taken up" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2"><Seg value={f} onChange={setF} options={[{ value: "pending", label: "Pending", count: c("pending") }, { value: "scheduled", label: "Scheduled", count: c("scheduled") }, { value: "done", label: "Done", count: c("done") }, { value: "declined", label: "Declined", count: c("declined") }, { value: "all", label: "All", count: all.length }]} /><Button icon={Plus} onClick={() => setAdding(true)}>Propose a meeting</Button></div>
      {list.length ? <div className="grid gap-3 md:grid-cols-2">{list.map((x: any) => (
        <section key={x.id} className="flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-start justify-between gap-2"><div><b className="text-[14px] text-[#0B1020]">{x.topic}</b><div className="text-[11.5px] text-[#64748B]">{x.guardian} · for {x.name} ({x.grade}-{x.section})</div></div><Pill tone={STATUS_TONE[x.status]}>{cap(x.status)}</Pill></div>
          <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[#64748B]">{x.status === "pending" ? "Tap the slot the family chose" : "Slots offered"}</div>
          <div className="mt-1.5 grid gap-1.5">{x.slots.map((s: string, i: number) => {
            const chosen = x.chosen === i;
            return <button key={i} disabled={x.status !== "pending"} onClick={() => upd(x, { chosen: i }, "Meeting confirmed")} className={cn("flex items-center justify-between rounded-lg border px-3 py-2 text-left text-[12.5px] font-semibold", chosen ? "border-emerald-300 bg-emerald-50 text-emerald-800" : x.status === "pending" ? "border-[#E2E6EF] bg-white text-[#1E2A78] hover:border-[#263FA8] hover:bg-[#EEF2FF]" : "border-[#EEF1F7] bg-[#FAFBFE] text-[#94A3B8]")}>{slot(s)}{chosen && <Check className="h-4 w-4" />}</button>;
          })}</div>
          {x.notes && <p className="mt-2 text-[12px] text-[#475569]"><b>Outcome:</b> {x.notes}</p>}
          <div className="mt-auto flex justify-end gap-1.5 pt-3">
            <Button size="sm" variant="ghost" onClick={() => openStudent(x.student_id)}>Record</Button>
            {(x.status === "pending" || x.status === "scheduled") && <Button size="sm" variant="outline" onClick={() => upd(x, { status: "declined" }, "Marked declined")}>Declined</Button>}
            {x.status === "scheduled" && <Button size="sm" icon={Check} onClick={() => upd(x, { status: "done" }, "Meeting marked done")}>Mark done</Button>}
          </div>
        </section>))}</div> : <EmptyState icon={CalendarClock} title="No meetings here" action={<Button icon={Plus} onClick={() => setAdding(true)}>Propose a meeting</Button>} />}
      <NewMeeting open={adding} onClose={() => setAdding(false)} onDone={() => { res.reload(); reloadHome(); }} />
    </div>
  );
}
function NewMeeting({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const base = () => { const t = new Date(); return [1, 2, 3].map((n) => { const x = new Date(t); x.setDate(t.getDate() + n + (x.getDay() === 5 ? 2 : 0)); return `${x.toISOString().slice(0, 10)}T${["10:00", "13:30", "15:30"][n - 1]}`; }); };
  const [st, setSt] = React.useState<any>(null);
  const [topic, setTopic] = React.useState("Stream choice after Grade 10");
  const [guardian, setGuardian] = React.useState("");
  const [slots, setSlots] = React.useState<string[]>(base());
  React.useEffect(() => { if (open) { setSt(null); setTopic("Stream choice after Grade 10"); setGuardian(""); setSlots(base()); } }, [open]);
  React.useEffect(() => { if (st?.guardian) setGuardian(st.guardian); }, [st]);
  return (
    <Modal open={open} onClose={onClose} eyebrow="Guardian meetings" title="Propose a meeting" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Send} disabled={!st || !topic.trim() || slots.filter(Boolean).length < 2} onClick={async () => { try { await post("/api/cs/studio/meetings", { student: st.id, topic, guardian, slots: slots.filter(Boolean) }); toast({ title: "Meeting proposed", description: "Confirm the slot once the family replies." }); onDone(); onClose(); } catch (e: any) { toast({ title: "Couldn't save", description: e.message, variant: "destructive" }); } }}>Send proposal</Button></>}>
      <div className="space-y-3">
        <StudentPicker value={st} onChange={setSt} />
        <Field label="Guardian"><input value={guardian} onChange={(e) => setGuardian(e.target.value)} className={inputCls} /></Field>
        <Field label="Topic" required><input value={topic} onChange={(e) => setTopic(e.target.value)} className={inputCls} /></Field>
        <Field label="Offer up to three slots" hint="At least two."><div className="grid gap-2">{slots.map((s, i) => <input key={i} type="datetime-local" value={s} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? e.target.value : x)))} className={inputCls} />)}</div></Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ assessment insights */
function Insights() {
  const { go, reloadHome } = useStudio();
  const [grade, setGrade] = React.useState("");
  const res = useApi<any>(`/api/cs/studio/analytics${grade ? `?grade=${grade}` : ""}`);
  const [assign, setAssign] = React.useState(false);
  if (res.loading && !res.data) return <LoadingSkeleton rows={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  const a = res.data;
  const totalCodes = Math.max(1, Object.values(a.riasec as Record<string, number>).reduce((x, y) => x + y, 0));
  const share = Object.fromEntries(ORDER.map((k) => [k, Math.round((a.riasec[k] / totalCodes) * 100)]));
  const maxShare = Math.max(1, ...Object.values(share) as number[]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">{[{ id: "", name: "All grades" }, ...a.grades].map((g: any) => <button key={g.id} onClick={() => setGrade(String(g.id))} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", grade === String(g.id) ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-[#E2E6EF] bg-white text-[#475569] hover:border-[#B9C8EA]")}>{g.name}</button>)}</div>
        <Button icon={Send} onClick={() => setAssign(true)}>Assign assessment</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Students" value={a.students.toLocaleString("en-IN")} icon={GraduationCap} context={grade ? "in this grade" : "Grade 5 and above"} />
        <KpiCard label="Assessed" value={a.assessed} icon={ClipboardList} context={`${Math.round((a.assessed / Math.max(1, a.students)) * 100)}% completion`} />
        <KpiCard label="Most common type" value={(() => { const k = ORDER.slice().sort((x, y) => a.riasec[y] - a.riasec[x])[0]; return a.assessed ? RIASEC_META[k].name : "—"; })()} icon={Target} context="first letter of Holland code" />
        <KpiCard label="Top stream fit" value={a.streams[0]?.name || "—"} icon={BookOpen} context={a.streams[0] ? `${a.streams[0].n} students (Grade 8–10)` : "no Grade 8–10 results"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Completion by grade">
          <div className="space-y-2.5">{a.byGrade.map((g: any) => <ScoreBar key={g.grade_id} label={g.grade} value={Math.round((g.assessed / Math.max(1, g.students)) * 100)} suffix="%" hint={`${g.assessed} of ${g.students}`} />)}</div>
        </Panel>
        <Panel title="Interest types" subtitle="Share of students by first Holland letter">
          <div className="flex justify-center"><Radar scores={Object.fromEntries(ORDER.map((k) => [k, Math.round((share[k] / maxShare) * 100)]))} size={200} /></div>
          <div className="mt-1 grid grid-cols-3 gap-1.5 text-center text-[11.5px]">{ORDER.map((k) => <div key={k} className="rounded-lg bg-[#F6F7FB] py-1"><b style={{ color: RIASEC_META[k].color }}>{k}</b> <span className="tabular-nums text-[#475569]">{share[k]}%</span></div>)}</div>
        </Panel>
        <Panel title="Best stream fit" subtitle="Grade 8–10 students">
          {a.streams.length ? <div className="space-y-2.5">{a.streams.map((s: any) => <ScoreBar key={s.name} label={s.name} value={s.n} max={Math.max(...a.streams.map((x: any) => x.n))} hint={`${s.n} students`} color="#7C5CE0" />)}</div> : <p className="text-[12.5px] text-[#64748B]">No Grade 8–10 results yet.</p>}
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Popular career matches" subtitle="How often each career appears in students' top three">
          <div className="space-y-2">{a.careers.map((c: any) => <ScoreBar key={c.name} label={c.name} value={c.n} max={a.careers[0]?.n || 1} hint={undefined} color="#B7791F" />)}</div>
        </Panel>
        <Panel title="Recently completed">
          <div className="divide-y divide-[#EEF1F7]">{a.recent.map((r: any) => <button key={r.id} onClick={() => go("records", { student: r.id })} className="flex w-full items-center gap-3 py-2 text-left hover:bg-[#FAFBFE]"><CodeTiles code={r.code} size="sm" /><span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-[#0B1020]">{r.name}</span><span className="block truncate text-[11.5px] text-[#64748B]">{r.grade}-{r.section} · {r.stream || r.top}</span></span><span className="text-[11.5px] text-[#64748B]">{d(r.completed_at)}</span></button>)}</div>
        </Panel>
      </div>
      {a.assignments.length > 0 && (
        <Panel title="Assigned assessments">
          <DataTable rows={a.assignments} rowKey={(r: any) => r.id} columns={[{ key: "grade", label: "Class", render: (r: any) => `${r.grade}${r.section ? `-${r.section}` : " (all sections)"}` }, { key: "due", label: "Due", render: (r: any) => d(r.due) }, { key: "note", label: "Note" }, { key: "by_user", label: "By" }, { key: "created_at", label: "Assigned", render: (r: any) => d(r.created_at) }]} />
        </Panel>
      )}
      <AssignModal open={assign} onClose={() => setAssign(false)} grades={a.grades} onDone={() => { res.reload(); reloadHome(); }} />
    </div>
  );
}
function AssignModal({ open, onClose, grades, onDone }: { open: boolean; onClose: () => void; grades: any[]; onDone: () => void }) {
  const [g, setG] = React.useState("");
  const [s, setS] = React.useState("");
  const [due, setDue] = React.useState("");
  const [note, setNote] = React.useState("");
  const secs = useApi<any>(g ? `/api/cs/studio/sections?grade=${g}` : null, [g]);
  React.useEffect(() => { if (open) { setG(""); setS(""); setDue(""); setNote(""); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} eyebrow="Assessment insights" title="Assign the assessment" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!g} icon={Send} onClick={async () => { try { await post("/api/cs/studio/assign", { grade_id: g, section_id: s || null, due: due || null, note }); toast({ title: "Assigned", description: "Students see a banner on their AI Smart Counsellor home." }); onDone(); onClose(); } catch (e: any) { toast({ title: "Couldn't assign", description: e.message, variant: "destructive" }); } }}>Assign</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Grade" required><select value={g} onChange={(e) => { setG(e.target.value); setS(""); }} className={inputCls}><option value="">Choose…</option>{grades.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Section"><select value={s} onChange={(e) => setS(e.target.value)} className={inputCls} disabled={!g}><option value="">All sections</option>{(secs.data?.sections || []).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        </div>
        <Field label="Due date"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} /></Field>
        <Field label="Message to students"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please complete before the stream-choice talk on Friday." className={inputCls} /></Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ records 360 */
const KIND_TONE: Record<string, string> = { Assessment: "#263FA8", Session: "#7C5CE0", Referral: "#D97706", Screening: "#1F9D74", Meeting: "#0EA5E9", Flag: "#E11D48", Case: "#334155" };
function Records({ student, preview }: { student?: number; preview?: boolean }) {
  const { go } = useStudio();
  const [pick, setPick] = React.useState<any>(null);
  const id = student || pick?.id;
  const [mode, setMode] = React.useState<"record" | "report" | "student">(preview ? "student" : "record");
  React.useEffect(() => { setMode(preview ? "student" : "record"); }, [student, preview]);
  const rec = useApi<any>(id ? `/api/cs/studio/student/${id}` : null, [id]);
  const rep = useApi<any>(rec.data?.latest ? `/api/cs/report/${rec.data.latest.id}` : null, [rec.data?.latest?.id]);
  if (!id) return (
    <Panel title="Pick a student"><div className="max-w-lg"><StudentPicker value={null} onChange={(s) => go("records", { student: s.id })} label="Search students from Grade 5 up" /></div></Panel>
  );
  if (rec.error) return <ErrorState message={rec.error} onRetry={rec.reload} />;
  if (rec.loading || !rec.data) return <LoadingSkeleton rows={5} />;
  if (rec.error) return <ErrorState message={rec.error} onRetry={rec.reload} />;
  const r = rec.data, s = r.student;
  const print = () => printSheet(`Student record — ${s.name}`, `${s.grade}-${s.section} · ${s.admission_no} · Pulse ${r.pulse.tier} (${r.pulse.score})`,
    `<h2>Snapshot</h2><table><tr><th>Attendance</th><td>${r.attendance ?? "—"}%</td><th>Exam average</th><td>${r.academics.overall ?? "—"}%</td><th>Holland code</th><td>${r.latest?.code || "—"}</td></tr><tr><th>Guardian</th><td colspan="5">${esc(s.guardian || "—")} ${esc(s.guardian_phone || "")}</td></tr></table>
     ${r.pulse.factors.length ? `<h2>Pulse reasons</h2><ul>${r.pulse.factors.map((f: string) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
     <h2>Timeline</h2><table><tr><th>Date</th><th>Type</th><th>Event</th></tr>${r.timeline.map((t: any) => `<tr><td>${d(t.at)}</td><td>${t.kind}</td><td>${esc(t.title)}</td></tr>`).join("")}</table>`);
  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EEF1F8] text-[15px] font-bold text-[#1E2A78]">{s.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-[18px] font-bold text-[#0B1020]">{s.name}</h2><Pill tone={TIER_TONE[r.pulse.tier]}>Pulse {r.pulse.tier} · {r.pulse.score}</Pill>{r.latest && <CodeTiles code={r.latest.code} size="sm" />}</div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-[#64748B]"><span>{s.grade}-{s.section} · {s.admission_no}</span>{s.guardian && <span className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" />{s.guardian}</span>}{s.guardian_phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{s.guardian_phone}</span>}</div></div>
        <div className="flex flex-wrap gap-2">
          <Seg value={mode} onChange={(v) => setMode(v as any)} options={[{ value: "record", label: "Record 360°" }, { value: "report", label: "Assessment report" }, { value: "student", label: "Student view" }]} />
          {!student && <Button size="sm" variant="ghost" onClick={() => setPick(null)}>Change</Button>}
        </div>
      </section>
      {mode === "student" && <StudentCounsellor studentId={s.id} embedded onExit={() => setMode("record")} />}
      {mode === "report" && (rep.loading || (r.latest && !rep.data) ? <LoadingSkeleton rows={4} /> : rep.data ? <ReportView data={rep.data} compact /> : <EmptyState icon={FileText} title="No completed assessment yet" description={s.level >= 5 ? "Ask the student to take the assessment, or assign it to their class from Assessment insights." : undefined} />)}
      {mode === "record" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard label="Attendance" value={r.attendance != null ? `${r.attendance}%` : "—"} icon={CalendarCheck} context="this year" />
            <KpiCard label="Exam average" value={r.academics.overall != null ? `${r.academics.overall}%` : "—"} icon={BarChart3} context="last two exams" />
            <KpiCard label="Open cases" value={r.cases.filter((c: any) => c.status !== "closed").length} icon={Users} context={`${r.sessions.length} sessions in total`} />
            <KpiCard label="Assessments" value={r.attempts.length} icon={ClipboardList} context={r.latest ? `latest ${d(r.latest.completed_at)}` : "none yet"} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <Panel title="Timeline" subtitle="Everything, newest first" actions={<Button size="sm" variant="outline" icon={Printer} onClick={print}>Print record</Button>}>
              {r.timeline.length ? <ol className="relative space-y-3 border-l-2 border-[#EEF1F7] pl-4">{r.timeline.map((t: any, i: number) => (
                <li key={i} className="relative"><span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-white" style={{ background: KIND_TONE[t.kind] || "#94A3B8" }} />
                  <div className="flex flex-wrap items-center gap-2 text-[12px]"><b className="text-[#0B1020]">{d(t.at)}</b><span className="rounded-full px-2 py-[1px] text-[10.5px] font-bold text-white" style={{ background: KIND_TONE[t.kind] || "#94A3B8" }}>{t.kind}</span></div>
                  <div className="mt-0.5 text-[12.5px] text-[#334155]">{t.title}</div></li>))}</ol> : <p className="text-[12.5px] text-[#64748B]">Nothing recorded yet.</p>}
            </Panel>
            <div className="space-y-4">
              <Panel title="Pulse reasons">{r.pulse.factors.length ? <ul className="space-y-1.5 text-[12.5px] text-[#334155]">{r.pulse.factors.map((f: string) => <li key={f} className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />{f}</li>)}</ul> : <p className="text-[12.5px] text-[#64748B]">No warning signals.</p>}</Panel>
              <Panel title="Marks">{r.academics.bySubject.length ? <div className="space-y-2">{r.academics.bySubject.slice(0, 7).map((x: any) => <ScoreBar key={x.subject} label={x.subject} value={x.pct} suffix="%" color={x.pct >= 55 ? "#263FA8" : "#D97706"} />)}</div> : <p className="text-[12.5px] text-[#64748B]">No marks.</p>}</Panel>
              {r.latest && <Panel title="Career profile"><div className="flex justify-center"><Radar scores={r.latest.riasec} size={180} /></div><div className="mt-1 text-[12px] text-[#475569]">{(r.latest.careers || r.latest.clusters || []).slice(0, 3).map((c: any) => c.title).join(" · ")}</div></Panel>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ reports center */
function Reports() {
  const res = useApi<any>("/api/cs/studio/exports");
  const [prev, setPrev] = React.useState<any>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const ICONS: Record<string, any> = { caseload: Users, sessions: ClipboardList, referrals: Inbox, screenings: HeartPulse, meetings: CalendarClock, assessments: BarChart3, pulse: Activity, stream_fit: BookOpen };
  const fetchIt = async (k: string) => { setBusy(k); try { return await (await import("@/lib/school/api")).api<any>(`/api/cs/studio/export/${k}`); } finally { setBusy(null); } };
  const csv = async (k: string) => { const r = await fetchIt(k); if (!r.rows.length) return toast({ title: "Nothing to export yet" }); downloadCsv(r.title, r.columns, r.rows); };
  const print = (r: any) => printSheet(r.title, `${r.desc} · ${r.rows.length} rows`, `<table><tr>${r.columns.map((c: string) => `<th>${esc(c)}</th>`).join("")}</tr>${r.rows.map((x: any) => `<tr>${r.columns.map((c: string) => `<td>${esc(x[c])}</td>`).join("")}</tr>`).join("")}</table>`);
  if (res.loading) return <LoadingSkeleton rows={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  return (
    <div className="space-y-4">
      <Banner tone="info">Private session notes and students' chats are never included in any export.</Banner>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{res.data.exports.map((e: any) => { const I = ICONS[e.key] || FileText; return (
        <section key={e.key} className="flex flex-col rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF1F8] text-[#1E2A78]"><I className="h-[18px] w-[18px]" /></span>
          <h3 className="mt-2.5 text-[14px] font-bold text-[#0B1020]">{e.title}</h3>
          <p className="mt-0.5 text-[12px] text-[#64748B]">{e.desc}</p>
          <div className="mt-auto flex gap-1.5 pt-3"><Button size="sm" variant="outline" icon={Eye} disabled={busy === e.key} onClick={async () => setPrev(await fetchIt(e.key))}>Preview</Button><Button size="sm" variant="soft" icon={Download} disabled={busy === e.key} onClick={() => csv(e.key)}>CSV</Button></div>
        </section>); })}</div>
      <Modal open={!!prev} onClose={() => setPrev(null)} wide eyebrow="Reports Center" title={prev?.title || ""} footer={prev ? <><Button variant="outline" icon={Printer} onClick={() => print(prev)}>Print / PDF</Button><Button icon={Download} onClick={() => downloadCsv(prev.title, prev.columns, prev.rows)} disabled={!prev.rows.length}>Download CSV</Button></> : undefined}>
        {prev && (prev.rows.length ? <><p className="mb-2 text-[12px] text-[#64748B]">{prev.desc} · {prev.rows.length} rows{prev.rows.length > 100 ? " (first 100 shown)" : ""}</p>
          <DataTable rows={prev.rows.slice(0, 100)} rowKey={(_: any, i: number) => i} columns={prev.columns.map((c: string) => ({ key: c, label: c, render: (r: any) => <span className="whitespace-nowrap">{String(r[c] ?? "")}</span> }))} /></> : <EmptyState icon={FileText} title="Nothing to report yet" />)}
      </Modal>
    </div>
  );
}
