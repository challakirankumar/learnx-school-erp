"use client";
/* Staff → Hiring & Onboarding. One desk for the Admin, Principal and HR: openings, candidate pipeline,
 * interviews and feedback, professional offer letters for every kind of school staff, onboarding checklists that
 * turn an accepted offer into a staff record, and exits (clearance, full & final, relieving / experience letters). */
import * as React from "react";
import {
  Briefcase, Users, CalendarClock, FileSignature, ClipboardCheck, LogOut, LayoutTemplate, Plus, X, Check, Loader2, Printer, Send,
  Star, ChevronRight, UserPlus, Phone, Mail, AlertTriangle, BadgeCheck, Calculator,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { money, fmtDay } from "@/lib/school/locale";
import { printDocumentHtml } from "@/lib/school/print";
import { toast } from "@/hooks/use-toast";
import { Hero, KpiCard, Panel, EmptyState, ErrorState, LoadingSkeleton, useApi, StatusChip } from "@/components/school/shared";
import { cn } from "@/lib/utils";
import { offerLetterHtml, relievingLetterHtml, experienceLetterHtml } from "./hiring-letters";

const inp = "h-9 w-full rounded-lg border border-lx-border bg-white px-2.5 text-[13px] text-lx-navy focus:border-lx-primary focus:outline-none";
const area = "w-full rounded-lg border border-lx-border bg-white px-2.5 py-2 text-[13px] text-lx-navy focus:border-lx-primary focus:outline-none";
const TABS = [
  { k: "overview", label: "Overview", icon: Briefcase }, { k: "openings", label: "Openings", icon: Briefcase }, { k: "candidates", label: "Candidates", icon: Users },
  { k: "interviews", label: "Interviews", icon: CalendarClock }, { k: "offers", label: "Offer letters", icon: FileSignature }, { k: "onboarding", label: "Onboarding", icon: ClipboardCheck },
  { k: "exits", label: "Exits & release", icon: LogOut }, { k: "templates", label: "Role templates", icon: LayoutTemplate },
] as const;
const PIPE = ["Applied", "Screening", "Interview", "Offer", "Hired"];
const today = () => new Date().toISOString().slice(0, 10);
const plus = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
async function call(path: string, body?: any, method = "POST") { return api<any>(path, { method, body: body ? JSON.stringify(body) : undefined }); }
const note = (r: any, title = "Saved") => toast({ title, description: r?.message });
const oops = (e: any) => toast({ title: "Could not save", description: e.message, variant: "destructive" });

function Sheet({ title, eyebrow, onClose, children, footer, wide }: { title: string; eyebrow?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  React.useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-lx-navy/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn("relative flex max-h-[94vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl", wide ? "max-w-6xl" : "max-w-2xl")}>
        <header className="flex items-start justify-between gap-3 border-b border-lx-border px-5 py-3.5">
          <div>{eyebrow && <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-lx-primary">{eyebrow}</div>}<h2 className="text-[16px] font-bold text-lx-navy">{title}</h2></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>
        <div className="lx-scroll flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-lx-border px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}
const Btn = ({ kind = "primary", icon: I, busy, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "outline" | "danger" | "ghost" | "success"; icon?: any; busy?: boolean }) => (
  <button {...p} disabled={p.disabled || busy} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-semibold disabled:opacity-50",
    kind === "primary" && "bg-lx-primary text-white hover:bg-[#2940a5]", kind === "outline" && "border border-lx-border text-lx-navy hover:bg-slate-50",
    kind === "danger" && "border border-red-200 text-red-700 hover:bg-red-50", kind === "ghost" && "text-slate-600 hover:bg-slate-100", kind === "success" && "bg-emerald-600 text-white hover:bg-emerald-700", p.className)}>
    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : I ? <I className="h-4 w-4" /> : null}{p.children}</button>
);
const L = ({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) => <label className={cn("block", className)}><span className="mb-1 block text-[12px] font-semibold text-lx-navy">{label}</span>{children}</label>;

export function HiringDesk() {
  const Q = useApi<any>("/api/hiring/overview");
  const [tab, setTab] = React.useState<string>("overview");
  const [cand, setCand] = React.useState<number | null>(null);
  const [offer, setOffer] = React.useState<{ id?: number; candidate: any } | null>(null);
  const [modal, setModal] = React.useState<string>("");
  const [exit, setExit] = React.useState<any>(null);
  const [tplPeek, setTplPeek] = React.useState<any>(null);
  const [ver, setVer] = React.useState(0);
  if (Q.loading && !Q.data) return <LoadingSkeleton rows={10} />;
  if (Q.error) return <ErrorState message={Q.error} onRetry={Q.reload} />;
  const d = Q.data; const k = d.kpis; const edit = d.can_edit;
  const reload = () => { Q.reload(); setVer(v => v + 1); };

  return (
    <div className="space-y-4">
      <Hero title="Hiring & Onboarding" subtitle="Openings, interviews, offer letters, joining and exits for teaching and non-teaching staff" icon={Briefcase}
        action={edit ? <div className="flex gap-2"><Btn kind="outline" icon={UserPlus} onClick={() => setModal("candidate")}>Add candidate</Btn><Btn icon={Plus} onClick={() => setModal("opening")}>New opening</Btn></div> : undefined} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Open positions" value={k.open_positions} icon={Briefcase} />
        <KpiCard label="Candidates in process" value={k.candidates} icon={Users} tone="bg-indigo-50 text-indigo-700" />
        <KpiCard label="Interviews this week" value={k.interviews_week} icon={CalendarClock} tone="bg-amber-50 text-amber-700" />
        <KpiCard label="Offers awaiting reply" value={k.offers_out} icon={FileSignature} tone="bg-violet-50 text-violet-700" />
        <KpiCard label="Joiners onboarding" value={k.joining_soon} icon={ClipboardCheck} tone="bg-emerald-50 text-emerald-700" />
        <KpiCard label="Exits in progress" value={k.exits_open} icon={LogOut} tone="bg-rose-50 text-rose-700" />
      </div>
      <div className="lx-scroll flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map(t => <button key={t.k} onClick={() => setTab(t.k)} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold", tab === t.k ? "bg-lx-navy text-white" : "text-slate-600 hover:bg-white hover:shadow-sm")}><t.icon className="h-4 w-4" />{t.label}</button>)}
      </div>
      {!edit && <div className="rounded-xl border border-lx-border bg-slate-50 px-3 py-2 text-[12.5px] text-slate-600">You can view hiring. The Admin, Principal and HR Manager make changes.</div>}

      {tab === "overview" && <Overview d={d} openCand={setCand} go={setTab} />}
      {tab === "openings" && <Openings d={d} edit={edit} reload={reload} addCand={(rid: number) => setModal(`candidate:${rid}`)} />}
      {tab === "candidates" && <Pipeline d={d} openCand={setCand} />}
      {tab === "interviews" && <Interviews d={d} edit={edit} reload={reload} openCand={setCand} />}
      {tab === "offers" && <Offers d={d} openOffer={(o: any) => setOffer({ id: o.id, candidate: d.candidates.find((c: any) => c.id === o.candidate_id) })} />}
      {tab === "onboarding" && <Onboarding d={d} edit={edit} reload={reload} openCand={setCand} />}
      {tab === "exits" && <Exits d={d} edit={edit} openExit={setExit} start={() => setModal("exit")} />}
      {tab === "templates" && <Templates d={d} peek={setTplPeek} />}

      {modal === "opening" && <OpeningModal d={d} onClose={() => setModal("")} onDone={reload} />}
      {modal.startsWith("candidate") && <CandidateForm d={d} rid={Number(modal.split(":")[1]) || null} onClose={() => setModal("")} onDone={reload} />}
      {modal === "exit" && <StartExit d={d} onClose={() => setModal("")} onDone={reload} />}
      {cand && <CandidateSheet id={cand} ver={ver} d={d} edit={edit} onClose={() => setCand(null)} reload={reload} openOffer={(o: any, c: any) => setOffer({ id: o?.id, candidate: c })} />}
      {offer && <OfferEditor d={d} id={offer.id} candidate={offer.candidate} edit={edit} onClose={() => setOffer(null)} reload={reload} />}
      {exit && <ExitSheet e={exit} d={d} edit={edit} onClose={() => setExit(null)} reload={() => { reload(); setExit(null); }} />}
      {tplPeek && <OfferEditor d={d} sample={tplPeek} candidate={{ name: "Sample Candidate", email: "candidate@example.com", phone: "+91 90000 00000" }} edit={false} onClose={() => setTplPeek(null)} reload={() => {}} />}
    </div>
  );
}

/* ───── overview ───── */
function Overview({ d, openCand, go }: any) {
  const counts = PIPE.map(s => ({ s, n: d.candidates.filter((c: any) => c.stage === s).length })); const max = Math.max(1, ...counts.map(c => c.n));
  const upcoming = d.interviews.filter((i: any) => i.status === "Scheduled").slice(0, 6);
  return (
    <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
      <Panel title="Hiring pipeline" subtitle="Every active candidate by stage">
        <div className="space-y-2">{counts.map(c => <button key={c.s} onClick={() => go("candidates")} className="grid w-full grid-cols-[90px_1fr_32px] items-center gap-2 text-left text-[12.5px]"><span className="font-semibold text-lx-navy">{c.s}</span>
          <span className="h-3 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-gradient-to-r from-[#3048B8] to-[#7C3AED]" style={{ width: `${(c.n / max) * 100}%` }} /></span><b className="text-right tabular-nums">{c.n}</b></button>)}</div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">{d.requisitions.filter((r: any) => r.status === "Open").map((r: any) => (
          <div key={r.id} className="rounded-xl border border-lx-border px-3 py-2"><div className="text-[13px] font-bold text-lx-navy">{r.title}</div><div className="text-[11.5px] text-slate-500">{r.hired}/{r.positions} filled · {r.active} in process · by {fmtDay(r.target_date)}</div></div>))}</div>
      </Panel>
      <div className="space-y-4">
        <Panel title="Upcoming interviews">{upcoming.length ? <div className="space-y-1.5">{upcoming.map((i: any) => (
          <button key={i.id} onClick={() => openCand(i.candidate_id)} className="flex w-full items-center gap-2.5 rounded-xl border border-lx-border px-3 py-2 text-left hover:bg-slate-50">
            <CalendarClock className="h-4 w-4 text-amber-600" /><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold text-lx-navy">{i.candidate} · {i.round}</span><span className="text-[11.5px] text-slate-500">{i.role} · {i.scheduled_at} · {i.mode}</span></span><ChevronRight className="h-4 w-4 text-slate-400" /></button>))}</div>
          : <EmptyState title="No interviews scheduled" />}</Panel>
        <Panel title="Offers & joiners">{[...d.offers.filter((o: any) => o.status === "Sent").map((o: any) => ({ t: `${o.candidate} — offer sent`, s: `${o.designation} · reply by ${fmtDay(o.valid_until)}`, c: o.candidate_id })),
          ...d.onboarding.filter((o: any) => o.done < o.total).map((o: any) => ({ t: `${o.name} — joining ${fmtDay(o.joining_date)}`, s: `${o.designation} · ${o.done}/${o.total} onboarding steps`, c: o.candidate_id }))].map((x: any, i: number) => (
          <button key={i} onClick={() => openCand(x.c)} className="mb-1.5 flex w-full items-center gap-2.5 rounded-xl border border-lx-border px-3 py-2 text-left hover:bg-slate-50"><FileSignature className="h-4 w-4 text-violet-600" /><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold text-lx-navy">{x.t}</span><span className="text-[11.5px] text-slate-500">{x.s}</span></span></button>))}</Panel>
      </div>
    </div>
  );
}

/* ───── openings ───── */
function Openings({ d, edit, reload, addCand }: any) {
  const set = async (r: any, status: string) => { try { note(await call(`/api/hiring/requisitions/${r.id}`, { status }, "PUT")); reload(); } catch (e) { oops(e); } };
  return (
    <div className="grid gap-3 md:grid-cols-2">{d.requisitions.map((r: any) => (
      <div key={r.id} className="rounded-2xl border border-lx-border bg-white p-4">
        <div className="flex items-start justify-between gap-2"><div><div className="text-[14.5px] font-bold text-lx-navy">{r.title}</div><div className="text-[12px] text-slate-500">{d.templates.find((t: any) => t.key === r.role_type)?.label} · {r.department} · {r.employment_type}</div></div><StatusChip status={r.status} /></div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[12px]">{[["Positions", r.positions], ["In process", r.active], ["Hired", r.hired]].map(([a, b]) => <div key={a as string} className="rounded-lg bg-slate-50 py-1.5"><div className="text-[16px] font-bold text-lx-navy">{b}</div><div className="text-slate-500">{a}</div></div>)}</div>
        <div className="mt-2 text-[12px] text-slate-600"><b>Salary:</b> {money(r.salary_min, 0)} – {money(r.salary_max, 0)} a year · <b>Fill by</b> {fmtDay(r.target_date)}</div>
        {r.requirements && <div className="mt-1 text-[12px] text-slate-600"><b>Needs:</b> {r.requirements}</div>}
        {edit && <div className="mt-3 flex flex-wrap gap-2"><Btn kind="outline" icon={UserPlus} onClick={() => addCand(r.id)}>Add candidate</Btn>
          {r.status === "Open" ? <><Btn kind="ghost" onClick={() => set(r, "On hold")}>Put on hold</Btn><Btn kind="ghost" onClick={() => set(r, "Filled")}>Mark filled</Btn></> : <Btn kind="ghost" onClick={() => set(r, "Open")}>Reopen</Btn>}
          {r.status !== "Closed" && <Btn kind="ghost" onClick={() => set(r, "Closed")}>Close</Btn>}</div>}
      </div>))}</div>
  );
}
function OpeningModal({ d, onClose, onDone }: any) {
  const [f, setF] = React.useState<any>({ role_type: "teacher", title: "", positions: 1, employment_type: "Full-time", target_date: plus(30) });
  const t = d.templates.find((x: any) => x.key === f.role_type);
  React.useEffect(() => { setF((x: any) => ({ ...x, salary_min: t.ctc[0], salary_max: t.ctc[1], department: t.department })); }, [f.role_type]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = React.useState(false);
  const save = async () => { setBusy(true); try { note(await call("/api/hiring/requisitions", f), "Opening created"); onDone(); onClose(); } catch (e) { oops(e); } finally { setBusy(false); } };
  return (
    <Sheet title="New opening" eyebrow="Hiring" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={busy} icon={Check} onClick={save}>Create opening</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <L label="Kind of role"><select className={inp} value={f.role_type} onChange={e => setF({ ...f, role_type: e.target.value })}>{d.templates.map((x: any) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></L>
        <L label="Job title"><input className={inp} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder={t.designation} /></L>
        <L label="Positions"><input type="number" min={1} className={inp} value={f.positions} onChange={e => setF({ ...f, positions: e.target.value })} /></L>
        <L label="Employment type"><select className={inp} value={f.employment_type} onChange={e => setF({ ...f, employment_type: e.target.value })}>{["Full-time", "Part-time", "Contract", "Visiting"].map(x => <option key={x}>{x}</option>)}</select></L>
        <L label="Salary from (annual)"><input className={inp} inputMode="numeric" value={f.salary_min ?? ""} onChange={e => setF({ ...f, salary_min: e.target.value })} /></L>
        <L label="Salary up to (annual)"><input className={inp} inputMode="numeric" value={f.salary_max ?? ""} onChange={e => setF({ ...f, salary_max: e.target.value })} /></L>
        <L label="Fill by"><input type="date" className={inp} value={f.target_date} onChange={e => setF({ ...f, target_date: e.target.value })} /></L>
        <L label="Why we need this role"><input className={inp} value={f.reason || ""} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="e.g. New section from April" /></L>
        <L label="Requirements" className="sm:col-span-2"><textarea className={cn(area, "h-20")} value={f.requirements || ""} onChange={e => setF({ ...f, requirements: e.target.value })} placeholder="Qualifications, experience, certifications…" /></L>
      </div>
      <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[12px] text-blue-900">Interview rounds for this role: <b>{t.rounds.join(" → ")}</b>. Joining documents and the offer-letter clauses come from the “{t.label}” template.</div>
    </Sheet>
  );
}
function CandidateForm({ d, rid, onClose, onDone }: any) {
  const [f, setF] = React.useState<any>({ requisition_id: rid || d.requisitions.find((r: any) => r.status === "Open")?.id || "", source: "Direct" });
  const [busy, setBusy] = React.useState(false);
  const save = async () => { setBusy(true); try { note(await call("/api/hiring/candidates", f), "Candidate added"); onDone(); onClose(); } catch (e) { oops(e); } finally { setBusy(false); } };
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <Sheet title="Add candidate" eyebrow="Hiring" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={busy} icon={Check} onClick={save}>Add to pipeline</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <L label="Applying for" className="sm:col-span-2"><select className={inp} value={f.requisition_id} onChange={set("requisition_id")}>{d.requisitions.map((r: any) => <option key={r.id} value={r.id}>{r.title} ({r.status})</option>)}</select></L>
        <L label="Full name"><input className={inp} value={f.name || ""} onChange={set("name")} /></L>
        <L label="Source"><select className={inp} value={f.source} onChange={set("source")}>{["Direct", "Referral", "School website", "Naukri", "LinkedIn", "Walk-in", "Campus / college", "Agency"].map(x => <option key={x}>{x}</option>)}</select></L>
        <L label="Email"><input className={inp} value={f.email || ""} onChange={set("email")} /></L>
        <L label="Phone"><input className={inp} value={f.phone || ""} onChange={set("phone")} /></L>
        <L label="Qualification"><input className={inp} value={f.qualification || ""} onChange={set("qualification")} placeholder="e.g. M.Sc., B.Ed., CTET" /></L>
        <L label="Experience (years)"><input type="number" className={inp} value={f.experience_years || ""} onChange={set("experience_years")} /></L>
        <L label="Current salary (annual)"><input className={inp} inputMode="numeric" value={f.current_ctc || ""} onChange={set("current_ctc")} /></L>
        <L label="Expected salary (annual)"><input className={inp} inputMode="numeric" value={f.expected_ctc || ""} onChange={set("expected_ctc")} /></L>
        <L label="Notice period (days)"><input type="number" className={inp} value={f.notice_days || ""} onChange={set("notice_days")} /></L>
        <L label="Notes"><input className={inp} value={f.notes || ""} onChange={set("notes")} /></L>
      </div>
    </Sheet>
  );
}

/* ───── pipeline board ───── */
function Pipeline({ d, openCand }: any) {
  const [showClosed, setShowClosed] = React.useState(false);
  const cols = showClosed ? [...PIPE, "Rejected", "Withdrawn"] : PIPE;
  return (
    <div>
      <label className="mb-2 flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} />Show rejected and withdrawn</label>
      <div className="lx-scroll flex gap-3 overflow-x-auto pb-2">{cols.map(s => { const list = d.candidates.filter((c: any) => c.stage === s); return (
        <div key={s} className="w-[250px] shrink-0 rounded-2xl bg-slate-100/70 p-2">
          <div className="mb-2 flex items-center justify-between px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">{s}<span className="rounded-full bg-white px-2 text-[11px]">{list.length}</span></div>
          <div className="space-y-2">{list.map((c: any) => (
            <button key={c.id} onClick={() => openCand(c.id)} className="block w-full rounded-xl border border-lx-border bg-white p-2.5 text-left shadow-sm hover:shadow">
              <div className="text-[13px] font-semibold text-lx-navy">{c.name}</div><div className="truncate text-[11.5px] text-slate-500">{c.requisition}</div>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[10.5px]"><span className="rounded bg-slate-100 px-1.5">{c.experience_years || 0} yrs</span>{c.expected_ctc ? <span className="rounded bg-slate-100 px-1.5">{money(c.expected_ctc, 0)}</span> : null}
                {c.rating ? <span className="flex items-center rounded bg-amber-50 px-1.5 text-amber-700"><Star className="mr-0.5 h-3 w-3" />{c.rating}</span> : null}
                {c.next_interview && <span className="rounded bg-amber-100 px-1.5 text-amber-800">{c.next_interview.slice(5, 16)}</span>}{c.offer_status && <span className="rounded bg-violet-100 px-1.5 text-violet-800">Offer {c.offer_status}</span>}</div>
            </button>))}{!list.length && <div className="px-1 py-3 text-center text-[11.5px] text-slate-400">—</div>}</div>
        </div>); })}</div>
    </div>
  );
}

/* ───── candidate sheet ───── */
function CandidateSheet({ id, ver, d, edit, onClose, reload, openOffer }: any) {
  const Q = useApi<any>(`/api/hiring/candidates/${id}`);
  const first = React.useRef(true);
  React.useEffect(() => { if (first.current) { first.current = false; return; } Q.reload(); }, [ver]); // eslint-disable-line react-hooks/exhaustive-deps
  const [iv, setIv] = React.useState<any>(null); const [fb, setFb] = React.useState<any>(null); const [busy, setBusy] = React.useState(""); const [hired, setHired] = React.useState<any>(null);
  const c = Q.data?.candidate; const r2 = () => { Q.reload(); reload(); };
  const move = async (stage: string) => { let reject_reason; if (stage === "Rejected") { reject_reason = prompt("Reason for rejecting (shared only with the hiring team):") || ""; if (!reject_reason) return; }
    setBusy(stage); try { note(await call(`/api/hiring/candidates/${id}`, { stage, reject_reason }, "PUT")); r2(); } catch (e) { oops(e); } finally { setBusy(""); } };
  const hire = async () => { setBusy("hire"); try { const r = await call(`/api/hiring/candidates/${id}/hire`); setHired(r); note(r, "Staff record created"); r2(); } catch (e) { oops(e); } finally { setBusy(""); } };
  const tick = async (it: any) => { try { await call(`/api/hiring/onboarding/${it.id}`, { done: !it.done }, "PUT"); Q.reload(); reload(); } catch (e) { oops(e); } };
  const offerAccepted = Q.data?.offers?.find((o: any) => o.status === "Accepted");
  return (
    <Sheet wide title={c ? c.name : "Candidate"} eyebrow={c ? `${c.requisition} · ${c.stage}` : "Candidate"} onClose={onClose}>
      {!Q.data ? <LoadingSkeleton rows={6} /> : <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <div className="space-y-3">
          <div className="rounded-xl border border-lx-border p-3 text-[12.5px]">
            {[[Mail, c.email], [Phone, c.phone]].filter(x => x[1]).map(([I, v]: any, i) => <div key={i} className="flex items-center gap-2 text-slate-600"><I className="h-3.5 w-3.5" />{v}</div>)}
            <div className="mt-2 grid grid-cols-2 gap-1.5">{[["Qualification", c.qualification], ["Experience", `${c.experience_years || 0} years`], ["Current", c.current_ctc ? money(c.current_ctc, 0) : "—"], ["Expected", c.expected_ctc ? money(c.expected_ctc, 0) : "—"], ["Notice", `${c.notice_days || 0} days`], ["Source", c.source]].map(([a, b]) => <div key={a}><div className="text-[10.5px] uppercase text-slate-400">{a}</div><div className="font-semibold text-lx-navy">{b || "—"}</div></div>)}</div>
            {c.notes && <div className="mt-2 text-slate-600">{c.notes}</div>}{c.reject_reason && <div className="mt-2 text-red-700">Reason: {c.reject_reason}</div>}
          </div>
          {edit && !["Hired", "Rejected", "Withdrawn"].includes(c.stage) && <div className="rounded-xl border border-lx-border p-3"><div className="mb-2 text-[12px] font-bold text-lx-navy">Move to</div><div className="flex flex-wrap gap-1.5">
            {["Screening", "Interview", "Offer"].filter(s => s !== c.stage).map(s => <Btn key={s} kind="outline" busy={busy === s} onClick={() => move(s)}>{s}</Btn>)}<Btn kind="danger" busy={busy === "Rejected"} onClick={() => move("Rejected")}>Reject</Btn></div></div>}
          {edit && offerAccepted && !c.staff_user_id && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[12.5px] text-emerald-900"><b>Offer accepted.</b> Create the staff record: login, HR profile, salary from the offer{offerAccepted.role_type === "driver" ? " and the driver register" : ""}.<Btn kind="success" className="mt-2" icon={BadgeCheck} busy={busy === "hire"} onClick={hire}>Create staff record</Btn></div>}
          {(hired || c.staff_user_id) && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[12.5px] text-emerald-900"><b>Staff record created.</b>{hired && <div className="mt-1">Employee ID <b>{hired.employee_id}</b><br />Login {hired.email}<br />One-time password <code className="rounded bg-white px-1">{hired.temp_password}</code> — share it privately.</div>}</div>}
        </div>
        <div className="space-y-4">
          <section><div className="mb-2 flex items-center justify-between"><h3 className="text-[13px] font-bold text-lx-navy">Interviews</h3>{edit && !["Hired", "Rejected", "Withdrawn"].includes(c.stage) && <Btn kind="outline" icon={Plus} onClick={() => setIv({ candidate_id: id, round: Q.data.rounds[0], scheduled_at: `${plus(2)}T11:00`, mode: "In person", location: "Principal's office" })}>Schedule</Btn>}</div>
            {Q.data.interviews.length ? <div className="space-y-1.5">{Q.data.interviews.map((i: any) => (
              <div key={i.id} className="rounded-xl border border-lx-border px-3 py-2 text-[12.5px]"><div className="flex items-center justify-between gap-2"><b className="text-lx-navy">{i.round}</b><StatusChip status={i.status} /></div>
                <div className="text-slate-500">{i.scheduled_at} · {i.mode}{i.panel ? ` · panel: ${i.panel}` : ""}</div>
                {i.status === "Completed" ? <div className="mt-1"><span className="mr-2 rounded bg-amber-50 px-1.5 text-amber-700">{i.score}/5</span><b>{i.recommendation}</b> — {i.feedback}</div>
                  : edit && <div className="mt-1.5 flex gap-1.5"><Btn kind="outline" onClick={() => setFb({ ...i, status: "Completed", score: 4, recommendation: "Hire" })}>Add feedback</Btn><Btn kind="ghost" onClick={async () => { try { note(await call(`/api/hiring/interviews/${i.id}`, { status: "Cancelled" }, "PUT")); r2(); } catch (e) { oops(e); } }}>Cancel</Btn></div>}</div>))}</div>
              : <p className="text-[12.5px] text-slate-500">No interviews yet. Suggested rounds: {Q.data.rounds.join(" → ")}.</p>}</section>
          <section><div className="mb-2 flex items-center justify-between"><h3 className="text-[13px] font-bold text-lx-navy">Offer letter</h3>{edit && !Q.data.offers.some((o: any) => ["Draft", "Sent", "Accepted"].includes(o.status)) && !["Rejected", "Withdrawn"].includes(c.stage) && <Btn icon={FileSignature} onClick={() => openOffer(null, c)}>Create offer letter</Btn>}</div>
            {Q.data.offers.length ? Q.data.offers.map((o: any) => <button key={o.id} onClick={() => openOffer(o, c)} className="mb-1.5 flex w-full items-center gap-2 rounded-xl border border-lx-border px-3 py-2 text-left text-[12.5px] hover:bg-slate-50"><FileSignature className="h-4 w-4 text-violet-600" /><span className="flex-1"><b className="text-lx-navy">{o.designation}</b> · {money(o.annual_ctc, 0)} a year · joining {fmtDay(o.joining_date)}<span className="block text-[11px] text-slate-500">{o.letter_no}</span></span><StatusChip status={o.status} /></button>)
              : <p className="text-[12.5px] text-slate-500">No offer yet.</p>}</section>
          {Q.data.onboarding.length > 0 && <section><h3 className="mb-2 text-[13px] font-bold text-lx-navy">Onboarding checklist · {Q.data.onboarding.filter((x: any) => x.done).length}/{Q.data.onboarding.length}</h3><Checklist items={Q.data.onboarding} edit={edit} tick={tick} /></section>}
        </div>
      </div>}
      {iv && <Sheet title="Schedule interview" eyebrow={c?.name} onClose={() => setIv(null)} footer={<><Btn kind="outline" onClick={() => setIv(null)}>Cancel</Btn><Btn icon={CalendarClock} onClick={async () => { try { note(await call("/api/hiring/interviews", iv), "Interview scheduled"); setIv(null); r2(); } catch (e) { oops(e); } }}>Schedule</Btn></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Round"><select className={inp} value={iv.round} onChange={e => setIv({ ...iv, round: e.target.value })}>{[...Q.data.rounds, "Background check", "Final discussion"].map((x: string) => <option key={x}>{x}</option>)}</select></L>
          <L label="Date & time"><input type="datetime-local" className={inp} value={iv.scheduled_at} onChange={e => setIv({ ...iv, scheduled_at: e.target.value })} /></L>
          <L label="Mode"><select className={inp} value={iv.mode} onChange={e => setIv({ ...iv, mode: e.target.value })}>{["In person", "Video", "Phone"].map(x => <option key={x}>{x}</option>)}</select></L>
          <L label="Where / link"><input className={inp} value={iv.location || ""} onChange={e => setIv({ ...iv, location: e.target.value })} /></L>
          <L label="Panel (staff names, comma separated)" className="sm:col-span-2"><input className={inp} list="lx-staff-names" value={iv.panel || ""} onChange={e => setIv({ ...iv, panel: e.target.value })} placeholder="e.g. Dr. Anjali Menon, HOD Mathematics" />
            <datalist id="lx-staff-names">{d.staff.map((s: any) => <option key={s.id} value={s.name} />)}</datalist></L>
        </div><p className="mt-2 text-[12px] text-slate-500">Panel members who are staff get a notification.</p></Sheet>}
      {fb && <Sheet title={`Feedback · ${fb.round}`} eyebrow={c?.name} onClose={() => setFb(null)} footer={<><Btn kind="outline" onClick={() => setFb(null)}>Cancel</Btn><Btn icon={Check} onClick={async () => { try { note(await call(`/api/hiring/interviews/${fb.id}`, { status: "Completed", score: Number(fb.score), recommendation: fb.recommendation, feedback: fb.feedback }, "PUT")); setFb(null); r2(); } catch (e) { oops(e); } }}>Save feedback</Btn></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Score"><div className="flex gap-1">{[1, 2, 3, 4, 5].map(n => <button key={n} onClick={() => setFb({ ...fb, score: n })} className={cn("flex h-9 w-9 items-center justify-center rounded-lg border", fb.score >= n ? "border-amber-300 bg-amber-50 text-amber-600" : "border-lx-border text-slate-300")}><Star className="h-4 w-4" /></button>)}</div></L>
          <L label="Recommendation"><select className={inp} value={fb.recommendation} onChange={e => setFb({ ...fb, recommendation: e.target.value })}>{["Strong hire", "Hire", "Hold", "No hire"].map(x => <option key={x}>{x}</option>)}</select></L>
          <L label="Feedback" className="sm:col-span-2"><textarea className={cn(area, "h-24")} value={fb.feedback || ""} onChange={e => setFb({ ...fb, feedback: e.target.value })} placeholder="Subject knowledge, communication, classroom management, attitude…" /></L>
        </div></Sheet>}
    </Sheet>
  );
}
function Checklist({ items, edit, tick }: any) {
  const cats: Record<string, any[]> = {}; for (const i of items) (cats[i.category] ||= []).push(i);
  return <div className="grid gap-3 md:grid-cols-2">{Object.entries(cats).map(([k, list]) => <div key={k} className="rounded-xl border border-lx-border p-2.5"><div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">{k}</div>
    {list.map((i: any) => <label key={i.id} className={cn("flex cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 text-[12.5px]", i.done ? "text-slate-500" : "text-lx-navy")}>
      <input type="checkbox" disabled={!edit} checked={!!i.done} onChange={() => tick(i)} className="mt-0.5 accent-emerald-600" /><span className={cn("flex-1", i.done && "line-through")}>{i.label}</span>{i.due && !i.done && <span className={cn("text-[10.5px]", i.due < today() ? "font-bold text-red-600" : "text-slate-400")}>{fmtDay(i.due, { day: "numeric", month: "short" })}</span>}</label>)}</div>)}</div>;
}

/* ───── interviews ───── */
function Interviews({ d, openCand }: any) {
  const up = d.interviews.filter((i: any) => i.status === "Scheduled"); const past = d.interviews.filter((i: any) => i.status !== "Scheduled");
  const Table = ({ rows }: any) => <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-[12.5px]"><thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1.5">When</th><th>Candidate</th><th>Role</th><th>Round</th><th>Panel</th><th>Result</th></tr></thead>
    <tbody>{rows.map((i: any) => <tr key={i.id} onClick={() => openCand(i.candidate_id)} className="cursor-pointer border-t border-lx-border hover:bg-slate-50"><td className="py-2">{i.scheduled_at}</td><td className="font-semibold text-lx-navy">{i.candidate}</td><td>{i.role}</td><td>{i.round}<span className="block text-[11px] text-slate-500">{i.mode}</span></td><td className="text-slate-600">{i.panel || "—"}</td>
      <td>{i.status === "Completed" ? <span><b>{i.recommendation}</b> · {i.score}/5</span> : <StatusChip status={i.status} />}</td></tr>)}</tbody></table></div>;
  return <div className="space-y-4"><Panel title={`Upcoming (${up.length})`} subtitle="Open a row to record feedback or reschedule">{up.length ? <Table rows={up} /> : <EmptyState title="Nothing scheduled" />}</Panel><Panel title="Completed & cancelled">{past.length ? <Table rows={past} /> : <EmptyState title="No past interviews" />}</Panel></div>;
}

/* ───── offers ───── */
function Offers({ d, openOffer }: any) {
  return <Panel title="Offer letters" subtitle="Open a letter to edit, print or record the candidate's reply">{d.offers.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-[12.5px]"><thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1.5">Letter</th><th>Candidate</th><th>Role</th><th>Annual CTC</th><th>Joining</th><th>Reply by</th><th>Status</th></tr></thead>
    <tbody>{d.offers.map((o: any) => <tr key={o.id} onClick={() => openOffer(o)} className="cursor-pointer border-t border-lx-border hover:bg-slate-50"><td className="py-2 text-slate-500">{o.letter_no}</td><td className="font-semibold text-lx-navy">{o.candidate}</td><td>{o.designation}</td><td className="tabular-nums">{money(o.annual_ctc, 0)}</td><td>{fmtDay(o.joining_date)}</td><td>{fmtDay(o.valid_until)}</td><td><StatusChip status={o.status} /></td></tr>)}</tbody></table></div>
    : <EmptyState title="No offer letters yet" description="Open a candidate and press “Create offer letter”." />}</Panel>;
}
function OfferEditor({ d, id, candidate, edit, onClose, reload, sample }: any) {
  const existing = id ? d.offers.find((o: any) => o.id === id) : null;
  const rtKey = sample?.key || existing?.role_type || candidate?.role_type || "teacher"; const t = d.templates.find((x: any) => x.key === rtKey) || d.templates[0];
  const [o, setO] = React.useState<any>(() => existing ? { ...existing, split: safe(existing.split_json, { BASIC: 0.45, HRA: 0.2, DA: 0.1 }), duties: safe(existing.duties_json, t.duties), clauses: safe(existing.clauses_json, t.clauses) } : {
    role_type: t.key, designation: t.designation, department: t.department, reporting_to: t.category === "Teaching" ? "Principal" : t.key === "driver" ? "Transport Manager" : "Principal",
    joining_date: plus(21), employment_type: "Full-time", probation_months: t.probation, annual_ctc: candidate?.expected_ctc || Math.round((t.ctc[0] + t.ctc[1]) / 2), split: { BASIC: 0.45, HRA: 0.2, DA: 0.1 },
    hours: t.hours, benefits: "Provident fund, group medical insurance, fee concession for own children as per policy", notice_days: t.notice, duties: t.duties, clauses: t.clauses, valid_until: plus(7),
    signatory_name: d.school?.principal_name || "Principal", signatory_title: "Principal", letter_no: sample ? "SAMPLE" : "Draft" });
  const [busy, setBusy] = React.useState("");
  const locked = !edit || !!sample || (existing && !["Draft", "Sent"].includes(existing.status));
  const set = (k: string) => (e: any) => setO({ ...o, [k]: e.target.value });
  const html = offerLetterHtml(o, candidate || {}, d.school);
  const save = async () => { setBusy("save"); try { if (existing) note(await call(`/api/hiring/offers/${existing.id}`, o, "PUT")); else { const r = await call("/api/hiring/offers", { ...o, candidate_id: candidate.id }); note(r, "Offer drafted"); } reload(); onClose(); } catch (e) { oops(e); } finally { setBusy(""); } };
  const status = async (s: string) => { let n2; if (s === "Declined" || s === "Withdrawn") { n2 = prompt(s === "Declined" ? "Why did the candidate decline?" : "Reason for withdrawing the offer:") || ""; if (!n2) return; }
    setBusy(s); try { note(await call(`/api/hiring/offers/${existing.id}/status`, { status: s, note: n2 })); reload(); onClose(); } catch (e) { oops(e); } finally { setBusy(""); } };
  const lines = (k: "duties" | "clauses") => <textarea disabled={locked} className={cn(area, "h-28 text-[12px]")} value={(o[k] || []).join("\n")} onChange={e => setO({ ...o, [k]: e.target.value.split("\n") })} />;
  return (
    <Sheet wide eyebrow={sample ? `Role template · ${t.label}` : existing ? `${existing.letter_no} · ${existing.status}` : "New offer letter"} title={sample ? "Sample offer letter" : `Offer letter — ${candidate?.name}`} onClose={onClose}
      footer={<>
        <Btn kind="outline" icon={Printer} onClick={() => printDocumentHtml(html, `Offer letter - ${candidate?.name}`)}>Print / Save PDF</Btn>
        <span className="flex-1" />
        {existing?.status === "Draft" && edit && <><Btn kind="ghost" busy={busy === "Withdrawn"} onClick={() => status("Withdrawn")}>Discard</Btn><Btn kind="outline" icon={Send} busy={busy === "Sent"} onClick={() => status("Sent")}>Mark as sent</Btn></>}
        {existing?.status === "Sent" && edit && <><Btn kind="ghost" busy={busy === "Withdrawn"} onClick={() => status("Withdrawn")}>Withdraw</Btn><Btn kind="danger" busy={busy === "Declined"} onClick={() => status("Declined")}>Declined</Btn><Btn kind="success" icon={Check} busy={busy === "Accepted"} onClick={() => status("Accepted")}>Accepted</Btn></>}
        {!locked && <Btn icon={Check} busy={busy === "save"} onClick={save}>{existing ? "Save changes" : "Save draft"}</Btn>}
        {locked && <Btn kind="outline" onClick={onClose}>Close</Btn>}
      </>}>
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="space-y-3">
          {!sample && <div className="grid grid-cols-2 gap-2.5">
            <L label="Role template" className="col-span-2"><select disabled={locked} className={inp} value={o.role_type} onChange={e => { const nt = d.templates.find((x: any) => x.key === e.target.value); setO({ ...o, role_type: nt.key, designation: nt.designation, department: nt.department, hours: nt.hours, duties: nt.duties, clauses: nt.clauses, probation_months: nt.probation, notice_days: nt.notice }); }}>{d.templates.map((x: any) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></L>
            <L label="Designation"><input disabled={locked} className={inp} value={o.designation} onChange={set("designation")} /></L>
            <L label="Department"><input disabled={locked} className={inp} value={o.department} onChange={set("department")} /></L>
            <L label="Reports to"><input disabled={locked} className={inp} value={o.reporting_to} onChange={set("reporting_to")} /></L>
            <L label="Employment type"><select disabled={locked} className={inp} value={o.employment_type} onChange={set("employment_type")}>{["Full-time", "Part-time", "Contract", "Visiting"].map(x => <option key={x}>{x}</option>)}</select></L>
            <L label="Joining date"><input disabled={locked} type="date" className={inp} value={o.joining_date} onChange={set("joining_date")} /></L>
            <L label="Reply by"><input disabled={locked} type="date" className={inp} value={o.valid_until} onChange={set("valid_until")} /></L>
            <L label="Annual CTC"><input disabled={locked} className={inp} inputMode="numeric" value={o.annual_ctc} onChange={set("annual_ctc")} /></L>
            <L label="Basic % of CTC"><input disabled={locked} type="number" className={inp} value={Math.round((o.split?.BASIC ?? 0.45) * 100)} onChange={e => setO({ ...o, split: { ...o.split, BASIC: (Number(e.target.value) || 0) / 100 } })} /></L>
            <L label="Probation (months)"><input disabled={locked} type="number" className={inp} value={o.probation_months} onChange={set("probation_months")} /></L>
            <L label="Notice (days)"><input disabled={locked} type="number" className={inp} value={o.notice_days} onChange={set("notice_days")} /></L>
            <L label="Working hours" className="col-span-2"><input disabled={locked} className={inp} value={o.hours} onChange={set("hours")} /></L>
            <L label="Benefits" className="col-span-2"><input disabled={locked} className={inp} value={o.benefits} onChange={set("benefits")} /></L>
            <L label="Responsibilities (one per line)" className="col-span-2">{lines("duties")}</L>
            <L label="Role conditions (one per line)" className="col-span-2">{lines("clauses")}</L>
            <L label="Special terms (optional)" className="col-span-2"><textarea disabled={locked} className={cn(area, "h-16")} value={o.special_terms || ""} onChange={set("special_terms")} placeholder="e.g. Relocation support of 25,000 on joining" /></L>
            <L label="Signed by"><input disabled={locked} className={inp} value={o.signatory_name} onChange={set("signatory_name")} /></L>
            <L label="Title"><input disabled={locked} className={inp} value={o.signatory_title} onChange={set("signatory_title")} /></L>
          </div>}
          {sample && <div className="space-y-2 text-[12.5px]"><div className="rounded-xl border border-lx-border p-3"><b>Interview rounds</b><div className="text-slate-600">{t.rounds.join(" → ")}</div></div>
            <div className="rounded-xl border border-lx-border p-3"><b>Joining documents</b><ul className="ml-4 list-disc text-slate-600">{t.docs.map((x: string) => <li key={x}>{x}</li>)}</ul></div>
            <div className="rounded-xl border border-lx-border p-3"><b>Typical salary</b><div className="text-slate-600">{money(t.ctc[0], 0)} – {money(t.ctc[1], 0)} a year · probation {t.probation} months · notice {t.notice} days</div></div></div>}
        </div>
        <div className="rounded-xl bg-slate-100 p-3"><div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-500">Letter preview</div><div className="overflow-hidden rounded-lg shadow-sm" dangerouslySetInnerHTML={{ __html: html }} /></div>
      </div>
    </Sheet>
  );
}
function safe(s: any, d: any) { try { return s ? JSON.parse(s) : d; } catch { return d; } }

/* ───── onboarding ───── */
function Onboarding({ d, openCand }: any) {
  if (!d.onboarding.length) return <EmptyState title="No one is joining right now" description="When a candidate accepts an offer, their joining checklist appears here." />;
  return <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{d.onboarding.map((o: any) => { const pct = Math.round((o.done / Math.max(1, o.total)) * 100); return (
    <button key={o.candidate_id} onClick={() => openCand(o.candidate_id)} className="rounded-2xl border border-lx-border bg-white p-4 text-left hover:shadow">
      <div className="flex items-center justify-between"><b className="text-[14px] text-lx-navy">{o.name}</b>{o.staff_user_id ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">STAFF RECORD</span> : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700">NOT YET STAFF</span>}</div>
      <div className="text-[12px] text-slate-500">{o.designation} · joining {fmtDay(o.joining_date)}</div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
      <div className="mt-1 text-[12px] text-slate-600">{o.done} of {o.total} steps done · open to tick items{!o.staff_user_id ? " or create the staff record" : ""}</div>
    </button>); })}</div>;
}

/* ───── exits ───── */
function Exits({ d, edit, openExit, start }: any) {
  return <Panel title="Exits & release" subtitle="Resignations, terminations, retirements and contract ends — clearance, full & final and letters"
    actions={edit ? <Btn icon={Plus} onClick={start}>Start an exit</Btn> : undefined}>
    {d.exits.length ? <div className="space-y-2">{d.exits.map((e: any) => { const done = Object.values(e.clearance || {}).filter(Boolean).length; return (
      <button key={e.id} onClick={() => openExit(e)} className="flex w-full items-center gap-3 rounded-xl border border-lx-border px-3 py-2.5 text-left hover:bg-slate-50">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-50 text-rose-600"><LogOut className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold text-lx-navy">{e.name} <span className="font-normal text-slate-500">· {e.role}</span></span><span className="text-[11.5px] text-slate-500">{e.type} · last day {fmtDay(e.last_working_day)} · clearance {done}/{d.clearance_items.length}{e.settlement ? ` · F&F ${money(e.settlement.net, 0)}` : ""}</span></span>
        <StatusChip status={e.status} /></button>); })}</div> : <EmptyState title="No exits" />}
  </Panel>;
}
function StartExit({ d, onClose, onDone }: any) {
  const [f, setF] = React.useState<any>({ type: "Resignation", notice_date: today(), last_working_day: plus(30) }); const [busy, setBusy] = React.useState(false);
  const save = async () => { setBusy(true); try { note(await call("/api/hiring/exits", f), "Exit started"); onDone(); onClose(); } catch (e) { oops(e); } finally { setBusy(false); } };
  return <Sheet title="Start an exit" eyebrow="Release a staff member" onClose={onClose} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={busy} icon={Check} onClick={save}>Start clearance</Btn></>}>
    <div className="grid gap-3 sm:grid-cols-2">
      <L label="Staff member" className="sm:col-span-2"><select className={inp} value={f.user_id || ""} onChange={e => setF({ ...f, user_id: e.target.value })}><option value="">Choose…</option>{d.staff.map((s: any) => <option key={s.id} value={s.id}>{s.name} · {s.role}{s.employee_id ? ` · ${s.employee_id}` : ""}</option>)}</select></L>
      <L label="Type"><select className={inp} value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{["Resignation", "Termination", "Retirement", "Contract end", "Mutual separation", "Absconding"].map(x => <option key={x}>{x}</option>)}</select></L>
      <L label="Notice given on"><input type="date" className={inp} value={f.notice_date} onChange={e => setF({ ...f, notice_date: e.target.value })} /></L>
      <L label="Last working day"><input type="date" className={inp} value={f.last_working_day} onChange={e => setF({ ...f, last_working_day: e.target.value })} /></L>
      <L label="Reason" className="sm:col-span-2"><textarea className={cn(area, "h-20")} value={f.reason || ""} onChange={e => setF({ ...f, reason: e.target.value })} /></L>
    </div>
    {f.type === "Termination" && <div className="mt-3 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0" />Make sure a show-cause notice and the inquiry outcome are on file before terminating.</div>}
  </Sheet>;
}
function ExitSheet({ e, d, edit, onClose, reload }: any) {
  const [cl, setCl] = React.useState<Record<string, boolean>>(e.clearance || {}); const [s, setS] = React.useState<any>(e.settlement); const [busy, setBusy] = React.useState("");
  const [xi, setXi] = React.useState<any>(e.exit_interview || { reason: "Personal / family", rating: 4, rejoin: "Yes", comments: "" });
  const open = e.status !== "Closed";
  const tick = async (k: string) => { const next = { ...cl, [k]: !cl[k] }; setCl(next); try { await call(`/api/hiring/exits/${e.id}`, { clearance: { [k]: next[k] } }, "PUT"); } catch (er) { oops(er); } };
  const compute = async () => { setBusy("fnf"); try { const r = await call(`/api/hiring/exits/${e.id}`, { compute: true, exit_interview: xi }, "PUT"); setS(r.settlement); note(r); } catch (er) { oops(er); } finally { setBusy(""); } };
  const close = async () => { setBusy("close"); try { note(await call(`/api/hiring/exits/${e.id}/close`), "Exit closed"); reload(); } catch (er) { oops(er); } finally { setBusy(""); } };
  return <Sheet wide title={`${e.name} — ${e.type}`} eyebrow={`Exit · ${e.status}`} onClose={onClose} footer={<>
    <Btn kind="outline" icon={Printer} onClick={() => printDocumentHtml(relievingLetterHtml(e, d.school), "Relieving letter")}>Relieving letter</Btn>
    <Btn kind="outline" icon={Printer} onClick={() => printDocumentHtml(experienceLetterHtml(e, d.school, s?.joined), "Experience certificate")}>Experience certificate</Btn>
    <span className="flex-1" />{edit && open && <Btn kind="success" icon={Check} busy={busy === "close"} onClick={close}>Close exit</Btn>}</>}>
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="rounded-xl border border-lx-border p-3 text-[12.5px]"><div className="grid grid-cols-2 gap-2">{[["Role", e.role], ["Employee ID", e.employee_id || "—"], ["Notice given", fmtDay(e.notice_date)], ["Last working day", fmtDay(e.last_working_day)]].map(([a, b]) => <div key={a}><div className="text-[10.5px] uppercase text-slate-400">{a}</div><b className="text-lx-navy">{b}</b></div>)}</div><div className="mt-2 text-slate-600">{e.reason}</div></div>
        <div><h3 className="mb-1.5 text-[13px] font-bold text-lx-navy">Clearance</h3><div className="space-y-1">{d.clearance_items.map(([k, label]: any) => <label key={k} className="flex items-start gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12.5px]">
          <input type="checkbox" disabled={!edit || !open} checked={!!cl[k]} onChange={() => tick(k)} className="mt-0.5 accent-emerald-600" /><span><b>{k}</b> — {label}</span></label>)}</div></div>
        <div><h3 className="mb-1.5 text-[13px] font-bold text-lx-navy">Exit interview</h3><div className="grid grid-cols-2 gap-2.5">
          <L label="Main reason"><select disabled={!open} className={inp} value={xi.reason} onChange={ev => setXi({ ...xi, reason: ev.target.value })}>{["Personal / family", "Relocation", "Better salary", "Career growth", "Higher studies", "Workload", "Management / culture", "Health", "Retirement", "Other"].map(x => <option key={x}>{x}</option>)}</select></L>
          <L label="Would rejoin?"><select disabled={!open} className={inp} value={xi.rejoin} onChange={ev => setXi({ ...xi, rejoin: ev.target.value })}>{["Yes", "Maybe", "No"].map(x => <option key={x}>{x}</option>)}</select></L>
          <L label="Comments" className="col-span-2"><textarea disabled={!open} className={cn(area, "h-16")} value={xi.comments} onChange={ev => setXi({ ...xi, comments: ev.target.value })} /></L></div></div>
      </div>
      <div><div className="mb-1.5 flex items-center justify-between"><h3 className="text-[13px] font-bold text-lx-navy">Full & final settlement</h3>{edit && open && <Btn kind="outline" icon={Calculator} busy={busy === "fnf"} onClick={compute}>{s ? "Recalculate" : "Work it out"}</Btn>}</div>
        {s ? <div className="overflow-hidden rounded-xl border border-lx-border text-[12.5px]">
          <div className="bg-slate-50 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-500">Payable</div>{s.earnings.map(([a, b]: any) => <div key={a} className="flex justify-between border-t border-lx-border px-3 py-1.5"><span>{a}</span><b className="tabular-nums">{money(b, 0)}</b></div>)}
          <div className="bg-slate-50 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-500">Recoveries</div>{s.deductions.map(([a, b]: any) => <div key={a} className="flex justify-between border-t border-lx-border px-3 py-1.5"><span>{a}</span><span className="tabular-nums">− {money(b, 0)}</span></div>)}
          <div className="flex justify-between bg-emerald-50 px-3 py-2 text-[14px]"><b>Net settlement</b><b className="tabular-nums text-emerald-800">{money(s.net, 0)}</b></div>
          <div className="px-3 py-1.5 text-[11px] text-slate-500">Monthly CTC {money(s.monthly, 0)} · basic {money(s.basic, 0)} · {s.years} years of service. Gratuity applies from 5 years.</div></div>
          : <p className="text-[12.5px] text-slate-500">Work out salary for the final month, leave encashment, gratuity and any recoveries (loans, notice shortfall).</p>}
        <p className="mt-3 text-[12px] text-slate-500">Closing the exit disables the login, removes the person from payroll and class-teacher duty, and dates the relieving and experience letters.</p>
      </div>
    </div>
  </Sheet>;
}

/* ───── templates ───── */
function Templates({ d, peek }: any) {
  return <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{d.templates.map((t: any) => (
    <div key={t.key} className="flex flex-col rounded-2xl border border-lx-border bg-white p-4">
      <div className="text-[11px] font-bold uppercase tracking-wide text-lx-primary">{t.category}</div><div className="text-[14px] font-bold text-lx-navy">{t.label}</div>
      <div className="mt-1 text-[12px] text-slate-500">{money(t.ctc[0], 0)} – {money(t.ctc[1], 0)} a year · probation {t.probation} m · notice {t.notice} d</div>
      <div className="mt-2 text-[12px] text-slate-600"><b>Interviews:</b> {t.rounds.join(" → ")}</div>
      <ul className="mt-2 ml-4 list-disc text-[12px] text-slate-600">{t.duties.slice(0, 3).map((x: string) => <li key={x}>{x}</li>)}</ul>
      <Btn kind="outline" className="mt-auto self-start" icon={FileSignature} onClick={() => peek(t)}>Preview offer letter</Btn>
    </div>))}</div>;
}
