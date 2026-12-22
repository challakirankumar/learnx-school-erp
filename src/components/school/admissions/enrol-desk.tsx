"use client";
import { DLOC } from "@/lib/school/locale";
// Enrolment & Section Allotment desk — the last step of the admission pipeline.
// Fee-paid applicants are allotted a grade section and a house using the
// school's own criteria (previous results, interview, entrance test, per-section
// bands, language, learning support, gender balance, sibling rule). Every
// suggestion is explained; the team can override with a reason; one click runs
// the canonical Admit flow and prints an allotment letter.
import * as React from "react";
import { GraduationCap, Sparkles, SlidersHorizontal, Wand2, CheckCircle2, AlertTriangle, XCircle, Info, Users, Clock, Star, Save, Printer, ArrowRight, Search, Inbox, ShieldCheck } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { AdmissionsNav } from "../views/admissions";
import { api } from "@/lib/school/api";
import {
  Hero, KpiCard, Panel, TabBar, Button, Modal, Field, inputCls, EmptyState, ErrorState, useApi, Banner,
  LoadingSkeleton, StatusChip, Select,
} from "../shared";
import { DocPreview, DocPage, DocLetterhead, DocSignatures } from "../doc-preview";
import { cn } from "@/lib/utils";

type Any = Record<string, any>;
const initials = (n?: string) => (n || "?").split(" ").map(x => x[0]).slice(0, 2).join("").toUpperCase();
const gLabel = (g?: string) => (g === "M" || g === "Male" ? "Boy" : g === "F" || g === "Female" ? "Girl" : "—");
const REASON_ICON: Record<string, { icon: any; cls: string }> = {
  good: { icon: CheckCircle2, cls: "text-emerald-600" }, warn: { icon: AlertTriangle, cls: "text-amber-600" },
  bad: { icon: XCircle, cls: "text-red-600" }, info: { icon: Info, cls: "text-slate-400" },
};

function ScorePill({ v, label }: { v: number | null | undefined; label?: string }) {
  if (v == null) return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">{label ? `${label} · ` : ""}not scored</span>;
  const tone = v >= 80 ? "bg-emerald-50 text-emerald-700" : v >= 60 ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700";
  return <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", tone)}>{label ? `${label} ` : ""}{v}</span>;
}

function CapacityBar({ strength, capacity }: { strength: number; capacity: number | null }) {
  const pct = capacity ? Math.min(100, Math.round((strength / capacity) * 100)) : 0;
  return (
    <div className="mt-1.5">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={cn("h-full rounded-full", pct >= 100 ? "bg-red-500" : pct >= 90 ? "bg-amber-500" : "bg-lx-primary")} style={{ width: `${capacity ? pct : 30}%` }} />
      </div>
      <div className="mt-1 text-[10.5px] text-slate-500">{strength}{capacity ? ` / ${capacity} seats` : " students · no cap"}</div>
    </div>
  );
}

/* ================= main view ================= */
export function EnrolmentDesk({ focusId }: { focusId?: number }) {
  const navigate = useApp(s => s.navigate);
  const [grade, setGrade] = React.useState("");
  const q = useApi<Any>(`/api/admissions/enrolment${grade ? `?grade_id=${grade}` : ""}`, [grade]);
  const housesQ = useApi<Any>("/api/houses");
  const [tab, setTab] = React.useState("ready");
  const [sel, setSel] = React.useState<number | null>(focusId || null);
  const [search, setSearch] = React.useState("");
  const [criteria, setCriteria] = React.useState(false);
  const [plan, setPlan] = React.useState(false);

  React.useEffect(() => { if (focusId) setSel(focusId); }, [focusId]);
  const d = q.data;
  React.useEffect(() => {
    if (!d || sel) return;
    const first = d.ready?.[0] || d.awaiting_fee?.[0];
    if (first) setSel(first.id);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.loading && !d) return <LoadingSkeleton rows={6} />;
  if (q.error && !d) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!d) return null;
  const k = d.kpis || {};
  const list: Any[] = (tab === "ready" ? d.ready : tab === "fee" ? d.awaiting_fee : [])
    .filter((x: Any) => !search || `${x.student_name} ${x.application_no} ${x.guardian_name}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-4">
      <Hero title="Enrolment & Section Allotment" subtitle="Fee-paid applicants → grade section and house, using your school's criteria" icon={GraduationCap}
        action={<div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={SlidersHorizontal} onClick={() => setCriteria(true)}>Allotment criteria</Button>
          <Button size="sm" variant="primary" icon={Wand2} onClick={() => setPlan(true)} disabled={!k.ready}>Auto-plan batch ({k.ready || 0})</Button>
        </div>} />
      <AdmissionsNav active="enrolment" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard label="Ready to enrol" value={k.ready ?? 0} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" context="Fee paid · awaiting section" />
        <KpiCard label="Awaiting fee" value={k.awaiting_fee ?? 0} icon={IndianRupee} tone="bg-amber-50 text-lx-attention" context="At Fee Payment stage" />
        <KpiCard label="Offers out" value={k.incoming_offers ?? 0} icon={Clock} context="Will arrive after fee" />
        <KpiCard label="Allotted" value={k.allotted ?? 0} icon={GraduationCap} tone="bg-violet-50 text-lx-ai" context="Through this desk" />
        <KpiCard label="Overrides" value={k.overrides ?? 0} icon={ShieldCheck} tone="bg-slate-100 text-slate-600" context="Placed against the suggestion (reason kept)" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
        {/* queue */}
        <Panel title="Applicants" actions={
          <Select value={grade} onChange={v => { setGrade(v); setSel(null); }} placeholder="All grades"
            options={(d.grades || []).map((g: Any) => ({ value: String(g.id), label: `${g.name}${g.waiting ? ` (${g.waiting})` : ""}` }))} />}>
          <TabBar value={tab} onChange={setTab} tabs={[
            { key: "ready", label: "Ready", count: d.ready.length }, { key: "fee", label: "Awaiting fee", count: d.awaiting_fee.length },
            { key: "recent", label: "Enrolled", count: d.recent.length },
          ]} />
          {tab !== "recent" && (
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search applicant…" className={cn(inputCls, "pl-8")} aria-label="Search applicant" />
            </div>
          )}
          <div className="mt-3 max-h-[640px] space-y-2 overflow-y-auto pr-1 lx-scroll">
            {tab === "recent" ? (d.recent.length ? d.recent.map((r: Any) => (
              <button key={r.id} onClick={() => r.student_id && navigate("students", "profile", { id: r.student_id }, r.student)}
                className="w-full rounded-xl border border-lx-border bg-white p-2.5 text-left hover:border-[#B9C8EA]">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[12.5px] font-semibold text-lx-navy">{r.student}</span>
                  {r.overridden ? <span className="ml-auto rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">Override</span> : <span className="ml-auto rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">As suggested</span>}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">{r.grade} · Section {r.section}{r.house ? ` · ${r.house}` : ""} · {r.admission_no}</div>
                {r.reason && <div className="mt-0.5 truncate text-[10.5px] text-slate-400">{r.reason}</div>}
              </button>
            )) : <EmptyState title="No one enrolled here yet" icon={Inbox} />)
              : list.length ? list.map((a: Any) => (
                <button key={a.id} onClick={() => setSel(a.id)} aria-pressed={sel === a.id}
                  className={cn("w-full rounded-xl border p-2.5 text-left transition-colors", sel === a.id ? "border-lx-primary bg-lx-selected/60" : "border-lx-border bg-white hover:border-[#B9C8EA]")}>
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lx-selected text-[11px] font-bold text-lx-primary">{initials(a.student_name)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-semibold text-lx-navy">{a.student_name}</div>
                      <div className="truncate text-[11px] text-slate-500">{a.grade} · {gLabel(a.gender)} · {a.application_no}</div>
                    </div>
                    <ScorePill v={a.composite} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <StatusChip status={a.fee_status === "Paid" ? "Paid" : "Pending"} />
                    {!a.scored && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">Needs scores</span>}
                    {(a.missing_ids || []).map((t: string) => <span key={t} className="rounded-full bg-red-50 px-2 py-0.5 text-[10.5px] font-semibold text-red-600">{t} missing</span>)}
                  </div>
                </button>
              )) : <EmptyState title={tab === "ready" ? "No fee-paid applicants waiting" : "No one is waiting on the fee"} description={tab === "ready" ? "Applicants appear here once the admission fee is paid." : undefined} icon={Inbox} />}
          </div>
        </Panel>

        {/* workspace */}
        <div>{sel ? <AllotWorkspace key={sel} id={sel} houses={housesQ.data?.houses || []} houseLabel={housesQ.data?.label || "House"} onDone={() => { q.reload(); }} />
          : <Panel title="Allotment"><EmptyState title="Pick an applicant" description="Choose someone from the list to see section suggestions." icon={Users} /></Panel>}</div>
      </div>

      <CriteriaModal open={criteria} onClose={() => { setCriteria(false); q.reload(); }} grades={d.grades || []} weights={d.weights} requireFee={d.require_fee} />
      {plan && <PlanModal onClose={() => { setPlan(false); q.reload(); }} grade={grade} houses={housesQ.data?.houses || []} capacity={d.capacity || []} />}
    </div>
  );
}

/* ================= per-applicant workspace ================= */
function AllotWorkspace({ id, houses, houseLabel, onDone }: { id: number; houses: Any[]; houseLabel: string; onDone: () => void }) {
  const navigate = useApp(s => s.navigate);
  const q = useApi<Any>(`/api/admissions/enrolment/${id}`, [id]);
  const [section, setSection] = React.useState<number | null>(null);
  const [house, setHouse] = React.useState<number | null>(null);
  const [reason, setReason] = React.useState("");
  const [waiver, setWaiver] = React.useState("");
  const [ids, setIds] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [done, setDone] = React.useState<Any | null>(null);
  const [letter, setLetter] = React.useState(false);

  const d = q.data;
  React.useEffect(() => {
    if (!d) return;
    setSection(s => s ?? d.recommended?.id ?? null);
    setHouse(h => h ?? d.house?.suggested ?? null);
  }, [d]);

  if (q.loading && !d) return <LoadingSkeleton rows={6} />;
  if (q.error && !d) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!d) return null;
  const a = d.application;
  const already = a.stage === "Enrolment";
  const overriding = d.recommended && section && section !== d.recommended.id;
  const secName = (d.sections || []).find((s: Any) => s.id === section)?.name;
  const houseName = (d.house?.houses || houses).find((h: Any) => h.id === house)?.name;

  const enrol = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<Any>(`/api/admissions/enrolment/${id}/enrol`, { method: "POST", body: JSON.stringify({
        section_id: section, house_id: house, override_reason: reason, fee_waiver_reason: waiver || undefined, identifiers: ids,
      }) });
      setDone(r); onDone();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  if (done) {
    return (
      <Panel title="Enrolled">
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <CheckCircle2 className="h-12 w-12 text-emerald-500" />
          <div className="text-[18px] font-bold text-lx-navy">{a.student_name} is enrolled</div>
          <div className="text-[13px] text-lx-ink">{a.grade_name} · Section {done.section}{done.house ? ` · ${done.house}` : ""} · Admission no. <b>{done.admission_no}</b></div>
          <div className="text-[12px] text-slate-500">{done.structure_applied ? `${done.structure_applied} fee term(s) applied · ` : ""}Family notified by SMS and email{done.overridden ? " · override reason recorded" : ""}</div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button icon={Printer} variant="outline" onClick={() => setLetter(true)}>Allotment letter</Button>
            <Button icon={ArrowRight} onClick={() => navigate("students", "profile", { id: done.student_id }, a.student_name)}>Open student profile</Button>
          </div>
        </div>
        <AllotmentLetter open={letter} onClose={() => setLetter(false)} a={a} done={done} composite={d.composite} houseLabel={houseLabel} />
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      {/* applicant card */}
      <div className="rounded-2xl border border-lx-border bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#263FA8] to-[#1B2B6E] text-[15px] font-bold text-white">{initials(a.student_name)}</span>
            <div>
              <h2 className="text-[17px] font-bold text-lx-navy">{a.student_name}</h2>
              <div className="text-[12px] text-lx-ink">{a.application_no} · applying for <b>{a.grade_name}</b> · {gLabel(a.gender)}{a.dob ? ` · born ${a.dob}` : ""}</div>
              <div className="text-[11.5px] text-slate-500">Guardian {a.guardian_name || "—"} · {a.guardian_phone || "—"}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Composite score</div>
            <div className="text-[28px] font-bold leading-none text-lx-navy">{d.composite ?? "—"}</div>
            <div className="mt-1 text-[10.5px] text-slate-500">Weights: results {d.weights.prev} · interview {d.weights.interview} · entrance {d.weights.entrance}</div>
          </div>
        </div>
        {/* stage trail */}
        <div className="mt-3 flex flex-wrap items-center gap-1 text-[10.5px]">
          {(d.history || []).map((h: Any, i: number) => (
            <React.Fragment key={i}>
              {i > 0 && <ArrowRight className="h-3 w-3 text-slate-300" />}
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600" title={`${h.changed_at || ""} ${h.actor || ""} ${h.note || ""}`}>{h.to_stage}</span>
            </React.Fragment>
          ))}
          <ArrowRight className="h-3 w-3 text-slate-300" />
          <span className="rounded-md bg-lx-primary px-1.5 py-0.5 font-semibold text-white">{already ? "Enrolled" : "Section allotment"}</span>
        </div>
      </div>

      {already && <Banner tone="success" title="Already enrolled">{d.allotment ? `Section ${d.allotment.section}${d.allotment.house ? ` · ${d.allotment.house}` : ""} — change it from the Student 360 profile.` : "This applicant already has a student record."}</Banner>}
      {!already && a.stage !== "Fee" && <Banner tone="warn" title={`At ${a.stage} stage`}>Enrolment opens once the applicant reaches Fee Payment.</Banner>}

      <AssessmentCard id={id} d={d} onSaved={q.reload} />

      {/* section suggestions */}
      <Panel title="Section suggestion" subtitle={`${d.policy.mode === "bands" ? "Banded by ability" : d.policy.mode === "balanced" ? "Mixed-ability balancing" : "Manual allotment"} · gender balance ${d.policy.gender_balance ? "on" : "off"} · siblings ${d.policy.sibling_policy}`}>
        {d.siblings?.length > 0 && <div className="mb-3 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-[12px] text-violet-900">Siblings in school: {d.siblings.map((s: Any) => `${s.name} (${s.grade} ${s.section}${s.house ? ", " + s.house : ""})`).join(" · ")}</div>}
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {d.sections.map((s: Any) => {
            const on = section === s.id, rec = d.recommended?.id === s.id;
            return (
              <button key={s.id} type="button" disabled={!s.eligible || already} onClick={() => setSection(s.id)} aria-pressed={on} aria-label={`Section ${s.name}`}
                className={cn("relative rounded-2xl border p-3 text-left transition-all", !s.eligible ? "cursor-not-allowed border-red-100 bg-red-50/40 opacity-75"
                  : on ? "border-lx-primary bg-lx-selected/50 ring-2 ring-lx-primary/30" : "border-lx-border bg-white hover:border-[#B9C8EA]")}>
                {rec && <span className="absolute -top-2 right-3 inline-flex items-center gap-1 rounded-full bg-lx-primary px-2 py-0.5 text-[10px] font-bold text-white"><Star className="h-3 w-3" /> Suggested</span>}
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-[16px] font-bold text-lx-navy">Section {s.name}</div>
                  <div className="text-[11px] font-bold text-slate-500">fit {s.score}</div>
                </div>
                <div className="text-[11.5px] font-medium text-lx-ink">{s.label || "No profile set"}{s.min_score != null || s.max_score != null ? ` · ${s.min_score ?? 0}–${s.max_score ?? 100}` : ""}</div>
                <CapacityBar strength={s.strength} capacity={s.capacity} />
                <div className="mt-1 flex flex-wrap gap-x-3 text-[10.5px] text-slate-500">
                  <span>{s.boys} boys · {s.girls} girls</span>{s.avg_percent != null && <span>class avg {s.avg_percent}%</span>}
                  {s.language && <span>2nd lang {s.language}</span>}{s.support ? <span className="font-semibold text-violet-700">learning support</span> : null}
                </div>
                {s.class_teacher && <div className="text-[10.5px] text-slate-400">Class teacher {s.class_teacher}</div>}
                <ul className="mt-2 space-y-1">
                  {s.reasons.map((r: Any, i: number) => { const I = REASON_ICON[r.w] || REASON_ICON.info; return (
                    <li key={i} className="flex items-start gap-1.5 text-[11px] leading-snug text-lx-ink"><I.icon className={cn("mt-px h-3.5 w-3.5 shrink-0", I.cls)} />{r.t}</li>); })}
                </ul>
              </button>
            );
          })}
        </div>
      </Panel>

      {/* house */}
      <Panel title={`${houseLabel} allotment`} subtitle={d.house?.reason}>
        <div className="flex flex-wrap gap-2">
          {(d.house?.houses || []).map((h: Any) => (
            <button key={h.id} type="button" disabled={already} onClick={() => setHouse(h.id)} aria-pressed={house === h.id}
              className={cn("inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-[12.5px] font-semibold", house === h.id ? "border-transparent text-white shadow" : "border-lx-border bg-white text-lx-navy")}
              style={house === h.id ? { background: h.color } : undefined}>
              <span className="h-3 w-3 rounded-full ring-2 ring-white" style={{ background: h.color }} />{h.name}
              <span className={cn("text-[10.5px] font-medium", house === h.id ? "text-white/85" : "text-slate-400")}>{h.in_grade} in grade</span>
              {d.house?.suggested === h.id && <Star className="h-3 w-3" />}
            </button>
          ))}
          <button type="button" disabled={already} onClick={() => setHouse(null)} className={cn("rounded-xl border px-3 py-2 text-[12px]", house === null ? "border-lx-primary text-lx-primary" : "border-lx-border text-slate-500")}>Decide later</button>
        </div>
      </Panel>

      {!already && a.stage === "Fee" && (
        <Panel title="Confirm enrolment">
          {!d.fee_ok && (
            <Banner tone="warn" title="Admission fee not paid">
              <div className="flex flex-wrap items-center gap-2">Collect the fee first, or record why it is waived.
                <Button size="sm" variant="outline" icon={IndianRupee} onClick={() => navigate("admissions", "fee", undefined, "Admission Fee")}>Open Admission Fee</Button></div>
            </Banner>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(d.missing_ids || []).map((t: string) => (
              <Field key={t} label={`${t} number`} required hint={t === "PEN" ? "11-digit Permanent Education Number — required at admission" : "Required at admission"}>
                <input className={inputCls} value={ids[t] || ""} onChange={e => setIds({ ...ids, [t]: e.target.value.trim() })} placeholder={t === "PEN" ? "11 digits" : ""} />
              </Field>
            ))}
            {overriding && (
              <div className="sm:col-span-2">
                <Field label={`Reason for placing in Section ${secName} instead of ${d.recommended.name}`} required hint="Kept on the allotment record and the student's timeline.">
                  <textarea rows={2} className={inputCls + " h-auto py-2"} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Parent requested — needs French as second language" />
                </Field>
              </div>
            )}
            {!d.fee_ok && (
              <div className="sm:col-span-2">
                <Field label="Fee waiver reason (only if waived)" hint="Leave empty to wait for payment.">
                  <input className={inputCls} value={waiver} onChange={e => setWaiver(e.target.value)} placeholder="e.g. RTE quota — fee exempt" />
                </Field>
              </div>
            )}
          </div>
          {err && <div className="mt-3"><Banner tone="danger">{err}</Banner></div>}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-lx-soft/70 px-3 py-2.5">
            <div className="text-[12.5px] text-lx-navy">Enrol <b>{a.student_name}</b> into <b>{a.grade_name} · Section {secName || "—"}</b>{houseName ? <> · <b>{houseName}</b></> : null}</div>
            <Button icon={GraduationCap} onClick={enrol} disabled={busy || !section || (!!overriding && reason.trim().length < 5)}>{busy ? "Enrolling…" : "Confirm enrolment"}</Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

/* ---- assessment inputs ---- */
function AssessmentCard({ id, d, onSaved }: { id: number; d: Any; onSaved: () => void }) {
  const a0 = d.assessment || {};
  const [f, setF] = React.useState<Any>({
    prev_school: a0.prev_school || (d.old_school?.name || ""), prev_percent: a0.prev_percent ?? "", interview_score: a0.interview_score ?? "",
    entrance_score: a0.entrance_score ?? "", language: a0.language || "", needs_support: !!a0.needs_support, interview_notes: a0.interview_notes || "", interviewer: a0.interviewer || "",
  });
  const [msg, setMsg] = React.useState<{ tone: "success" | "danger"; t: string } | null>(null);
  const [open, setOpen] = React.useState(!a0.prev_percent && !a0.interview_score);
  const save = async () => {
    setMsg(null);
    try { await api(`/api/admissions/enrolment/${id}/assessment`, { method: "PUT", body: JSON.stringify(f) }); setMsg({ tone: "success", t: "Scores saved — suggestions updated." }); onSaved(); }
    catch (e: any) { setMsg({ tone: "danger", t: e.message }); }
  };
  return (
    <Panel title="Assessment" subtitle="Previous-grade results · admission interview · entrance test"
      actions={<Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>{open ? "Hide" : "Edit scores"}</Button>}>
      <div className="grid grid-cols-3 gap-3">
        {[["Previous grade", a0.prev_percent, "%"], ["Interview", a0.interview_score, "/100"], ["Entrance test", a0.entrance_score, "/100"]].map(([k, v, u]) => (
          <div key={k as string} className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</div>
            <div className="text-[18px] font-bold text-lx-navy">{v ?? "—"}<span className="text-[11px] font-medium text-slate-400">{v != null ? u : ""}</span></div>
          </div>
        ))}
      </div>
      {(a0.interview_notes || a0.language || a0.prev_school) && !open && (
        <div className="mt-2 text-[11.5px] text-lx-ink">{a0.prev_school ? `From ${a0.prev_school}. ` : ""}{a0.language ? `Second language: ${a0.language}. ` : ""}{a0.needs_support ? "Flagged for learning support. " : ""}{a0.interview_notes ? `“${a0.interview_notes}”` : ""}</div>
      )}
      {open && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Previous grade %"><input aria-label="Previous grade %" type="number" min={0} max={100} className={inputCls} value={f.prev_percent} onChange={e => setF({ ...f, prev_percent: e.target.value })} /></Field>
          <Field label="Interview score"><input aria-label="Interview score" type="number" min={0} max={100} className={inputCls} value={f.interview_score} onChange={e => setF({ ...f, interview_score: e.target.value })} /></Field>
          <Field label="Entrance test score"><input aria-label="Entrance test score" type="number" min={0} max={100} className={inputCls} value={f.entrance_score} onChange={e => setF({ ...f, entrance_score: e.target.value })} /></Field>
          <Field label="Previous school"><input className={inputCls} value={f.prev_school} onChange={e => setF({ ...f, prev_school: e.target.value })} /></Field>
          <Field label="Second language"><select className={inputCls} value={f.language} onChange={e => setF({ ...f, language: e.target.value })}>
            <option value="">—</option>{["Hindi", "Kannada", "Sanskrit", "French", "Tamil", "Telugu", "German"].map(x => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Interviewer"><input className={inputCls} value={f.interviewer} onChange={e => setF({ ...f, interviewer: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Interview notes"><input className={inputCls} value={f.interview_notes} onChange={e => setF({ ...f, interview_notes: e.target.value })} placeholder="Strengths, concerns, observations" /></Field></div>
          <label className="flex items-center gap-2 self-end pb-2 text-[12.5px] text-lx-navy"><input type="checkbox" checked={f.needs_support} onChange={e => setF({ ...f, needs_support: e.target.checked })} /> Needs learning support</label>
          <div className="sm:col-span-3 flex items-center gap-3"><Button size="sm" icon={Save} onClick={save}>Save scores</Button>{msg && <span className={cn("text-[12px]", msg.tone === "success" ? "text-emerald-700" : "text-red-600")}>{msg.t}</span>}</div>
        </div>
      )}
    </Panel>
  );
}

/* ---- allotment letter ---- */
function AllotmentLetter({ open, onClose, a, done, composite, houseLabel }: { open: boolean; onClose: () => void; a: Any; done: Any; composite: any; houseLabel: string }) {
  const today = new Date().toLocaleDateString(DLOC(), { day: "numeric", month: "long", year: "numeric" });
  return (
    <DocPreview open={open} onClose={onClose} title="Allotment letter" meta={[done.admission_no, `Section ${done.section}`]} pages={[
      <DocPage key="1">
        <DocLetterhead docTitle="Admission & Section Allotment" docMeta={[done.admission_no, today]} />
        <div className="mt-6 space-y-3 text-[12.5px] leading-relaxed text-[#172B55]">
          <p>Dear {a.guardian_name || "Parent"},</p>
          <p>We are delighted to confirm the admission of <b>{a.student_name}</b> (application {a.application_no}) to <b>{a.grade_name}</b> for the academic year 2026-27.</p>
          <table className="w-full border-collapse text-[12px]"><tbody>
            {[["Admission number", done.admission_no], ["Grade & section", `${a.grade_name} · Section ${done.section}`], [houseLabel, done.house || "To be announced"],
              ["Assessment composite", composite ?? "—"], ["Fee terms applied", done.structure_applied ?? "—"]].map(([k, v]) => (
              <tr key={k as string}><td className="w-1/3 border border-slate-200 bg-slate-50 px-2 py-1.5 font-semibold">{k}</td><td className="border border-slate-200 px-2 py-1.5">{v as any}</td></tr>))}
          </tbody></table>
          <p>The class teacher will contact you before the session begins with the joining kit, timetable and transport details. Please keep this letter for your records.</p>
          <p>Warm regards,<br />Admissions Office</p>
        </div>
        <div className="mt-10"><DocSignatures slots={[{ label: "Admissions Officer" }, { label: "Principal" }]} /></div>
      </DocPage>,
    ]} />
  );
}

/* ================= criteria editor ================= */
function CriteriaModal({ open, onClose, grades, weights, requireFee }: { open: boolean; onClose: () => void; grades: Any[]; weights: Any; requireFee: boolean }) {
  const [w, setW] = React.useState<Any>(weights || { prev: 40, interview: 35, entrance: 25 });
  const [rf, setRf] = React.useState(!!requireFee);
  const [gid, setGid] = React.useState<string>(String(grades.find(g => g.waiting)?.id || grades[0]?.id || ""));
  const [msg, setMsg] = React.useState<{ tone: "success" | "danger"; t: string } | null>(null);
  React.useEffect(() => { if (open) { setW(weights); setRf(!!requireFee); setMsg(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveW = async () => {
    try { await api("/api/admissions/enrolment/weights", { method: "PUT", body: JSON.stringify({ ...w, require_fee: rf }) }); setMsg({ tone: "success", t: "Weights saved." }); }
    catch (e: any) { setMsg({ tone: "danger", t: e.message }); }
  };
  const total = (+w.prev || 0) + (+w.interview || 0) + (+w.entrance || 0);
  return (
    <Modal open={open} onClose={onClose} title="Allotment criteria" eyebrow="Set by your school" wide>
      <div className="space-y-4">
        <section className="rounded-xl border border-lx-border p-3">
          <h3 className="text-[13px] font-bold text-lx-navy">1 · How the composite score is built</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-4">
            {[["prev", "Previous-grade results"], ["interview", "Admission interview"], ["entrance", "Entrance test"]].map(([k, l]) => (
              <Field key={k} label={`${l} weight`}><input type="number" min={0} max={100} className={inputCls} value={w[k]} onChange={e => setW({ ...w, [k]: e.target.value })} aria-label={`${l} weight`} /></Field>
            ))}
            <div className="flex flex-col justify-end gap-2 pb-1">
              <label className="flex items-center gap-2 text-[12px] text-lx-navy"><input type="checkbox" checked={rf} onChange={e => setRf(e.target.checked)} /> Fee must be paid first</label>
              <Button size="sm" icon={Save} onClick={saveW}>Save weights</Button>
            </div>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Each score is weighted {total ? `${Math.round((+w.prev / total) * 100)}% / ${Math.round((+w.interview / total) * 100)}% / ${Math.round((+w.entrance / total) * 100)}%` : "—"}. Missing scores are skipped and the rest re-weighted.</p>
          {msg && <p className={cn("mt-1 text-[12px]", msg.tone === "success" ? "text-emerald-700" : "text-red-600")}>{msg.t}</p>}
        </section>
        <section className="rounded-xl border border-lx-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-lx-navy">2 · Rules for each grade and section</h3>
            <Select value={gid} onChange={setGid} options={grades.map(g => ({ value: String(g.id), label: g.name }))} placeholder="Grade" />
          </div>
          {gid && <GradeRules key={gid} gradeId={Number(gid)} />}
        </section>
      </div>
    </Modal>
  );
}

function GradeRules({ gradeId }: { gradeId: number }) {
  const q = useApi<Any>(`/api/admissions/enrolment?grade_id=${gradeId}`, [gradeId]);
  const cap = q.data?.capacity?.find((c: Any) => c.grade_id === gradeId);
  const [pol, setPol] = React.useState<Any | null>(null);
  const [msg, setMsg] = React.useState("");
  React.useEffect(() => { if (cap) setPol(cap.policy); }, [cap?.grade_id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.loading && !q.data) return <LoadingSkeleton rows={3} />;
  if (!cap || !pol) return <EmptyState title="No sections in this grade" />;
  const savePol = async (next: Any) => {
    setPol(next); setMsg("");
    try { await api(`/api/admissions/enrolment/policy/${gradeId}`, { method: "PUT", body: JSON.stringify(next) }); setMsg("Rules saved"); } catch (e: any) { setMsg(e.message); }
  };
  const Opt = ({ k, v, l }: { k: string; v: string; l: string }) => (
    <button type="button" onClick={() => savePol({ ...pol, [k]: v })} aria-pressed={pol[k] === v}
      className={cn("rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold", pol[k] === v ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-lx-navy")}>{l}</button>
  );
  return (
    <div className="mt-3 space-y-3">
      <div className="grid gap-2 text-[12px] lg:grid-cols-2">
        <div><div className="mb-1 font-semibold text-slate-500">Placement style</div><div className="flex flex-wrap gap-1.5"><Opt k="mode" v="bands" l="Banded by ability" /><Opt k="mode" v="balanced" l="Mixed ability" /><Opt k="mode" v="manual" l="Manual" /></div></div>
        <div><div className="mb-1 font-semibold text-slate-500">Siblings / twins in same grade</div><div className="flex flex-wrap gap-1.5"><Opt k="sibling_policy" v="separate" l="Keep apart" /><Opt k="sibling_policy" v="together" l="Keep together" /><Opt k="sibling_policy" v="ignore" l="Ignore" /></div></div>
        <div><div className="mb-1 font-semibold text-slate-500">House rule</div><div className="flex flex-wrap gap-1.5"><Opt k="house_policy" v="sibling" l="Same as sibling, else balance" /><Opt k="house_policy" v="balance" l="Balance numbers" /><Opt k="house_policy" v="manual" l="Manual" /></div></div>
        <label className="flex items-center gap-2 self-end text-[12px] text-lx-navy"><input type="checkbox" checked={!!pol.gender_balance} onChange={e => savePol({ ...pol, gender_balance: e.target.checked })} /> Keep boys and girls balanced across sections</label>
      </div>
      {msg && <p className="text-[11.5px] text-emerald-700">{msg}</p>}
      <div className="overflow-x-auto lx-scroll">
        <table className="w-full min-w-[760px] text-[12px]">
          <thead><tr className="text-left text-[10.5px] uppercase tracking-wide text-slate-400"><th className="py-1.5">Section</th><th>Profile / label</th><th>Min</th><th>Max</th><th>Capacity</th><th>2nd language</th><th>Support</th><th /></tr></thead>
          <tbody>{cap.sections.map((s: Any) => <SectionRow key={s.id} s={s} onSaved={q.reload} />)}</tbody>
        </table>
      </div>
    </div>
  );
}
function SectionRow({ s, onSaved }: { s: Any; onSaved: () => void }) {
  const [f, setF] = React.useState<Any>({ label: s.label || "", min_score: s.min_score ?? "", max_score: s.max_score ?? "", capacity: s.capacity ?? "", language: s.language || "", support: !!s.support });
  const [st, setSt] = React.useState("");
  const save = async () => {
    setSt("…");
    try { await api(`/api/admissions/enrolment/sections/${s.id}`, { method: "PUT", body: JSON.stringify(f) }); setSt("Saved"); onSaved(); } catch (e: any) { setSt(e.message); }
  };
  const c = "h-8 rounded-md border border-lx-border px-2 text-[12px]";
  return (
    <tr className="border-t border-lx-border">
      <td className="py-1.5 font-bold text-lx-navy">{s.name}<div className="text-[10px] font-normal text-slate-400">{s.strength} students</div></td>
      <td><input aria-label={`Section ${s.name} label`} className={cn(c, "w-48")} value={f.label} onChange={e => setF({ ...f, label: e.target.value })} placeholder="e.g. High achievers" /></td>
      <td><input aria-label={`Section ${s.name} min`} type="number" className={cn(c, "w-16")} value={f.min_score} onChange={e => setF({ ...f, min_score: e.target.value })} /></td>
      <td><input aria-label={`Section ${s.name} max`} type="number" className={cn(c, "w-16")} value={f.max_score} onChange={e => setF({ ...f, max_score: e.target.value })} /></td>
      <td><input aria-label={`Section ${s.name} capacity`} type="number" className={cn(c, "w-20")} value={f.capacity} onChange={e => setF({ ...f, capacity: e.target.value })} /></td>
      <td><input aria-label={`Section ${s.name} language`} className={cn(c, "w-24")} value={f.language} onChange={e => setF({ ...f, language: e.target.value })} placeholder="Any" /></td>
      <td className="text-center"><input type="checkbox" aria-label={`Section ${s.name} learning support`} checked={f.support} onChange={e => setF({ ...f, support: e.target.checked })} /></td>
      <td className="whitespace-nowrap"><Button size="sm" variant="soft" onClick={save}>Save</Button> <span className="text-[10.5px] text-slate-500">{st}</span></td>
    </tr>
  );
}

/* ================= batch auto-plan ================= */
function PlanModal({ onClose, grade, houses, capacity }: { onClose: () => void; grade: string; houses: Any[]; capacity: Any[] }) {
  const q = useApi<Any>(`/api/admissions/enrolment/plan${grade ? `?grade_id=${grade}` : ""}`, [grade]);
  const [rows, setRows] = React.useState<Any[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [res, setRes] = React.useState<Any | null>(null);
  React.useEffect(() => { if (q.data) setRows(q.data.plan.map((p: Any) => ({ ...p, pen: "", include: !!p.section_id }))); }, [q.data]);
  const secsFor = (gid: number) => capacity.find(c => c.grade_id === gid)?.sections || [];
  const run = async () => {
    setBusy(true);
    try {
      const items = rows.filter(r => r.include && r.section_id).map(r => ({ id: r.id, section_id: r.section_id, house_id: r.house_id, identifiers: r.pen ? { PEN: r.pen } : undefined }));
      setRes(await api<Any>("/api/admissions/enrolment/bulk", { method: "POST", body: JSON.stringify({ items }) }));
    } catch (e: any) { setRes({ error: e.message }); }
    setBusy(false);
  };
  const count = rows.filter(r => r.include && r.section_id).length;
  return (
    <Modal open onClose={onClose} title="Auto-plan this batch" eyebrow="Strongest composite first · seats filled as it goes" wide
      footer={res ? <Button onClick={onClose}>Done</Button> : <>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button icon={Sparkles} onClick={run} disabled={busy || !count}>{busy ? "Enrolling…" : `Enrol ${count} applicant${count === 1 ? "" : "s"}`}</Button></>}>
      {q.loading ? <LoadingSkeleton rows={4} /> : res ? (
        <div className="space-y-2">
          {res.error ? <Banner tone="danger">{res.error}</Banner> : <Banner tone={res.failed ? "warn" : "success"} title={`${res.enrolled} enrolled${res.failed ? ` · ${res.failed} need attention` : ""}`}>Each family has been notified. Overrides from the plan are recorded as “Batch auto-plan”.</Banner>}
          {(res.results || []).map((r: Any) => (
            <div key={r.id} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
              <span className="font-semibold text-lx-navy">{r.student_name}</span>
              {r.ok ? <span className="text-emerald-700">Section {r.section}{r.house ? ` · ${r.house}` : ""} · {r.admission_no}</span> : <span className="text-red-600">{r.error}</span>}
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? <EmptyState title="No fee-paid applicants to plan" icon={Inbox} /> : (
        <div className="overflow-x-auto lx-scroll">
          <table className="w-full min-w-[820px] text-[12px]">
            <thead><tr className="text-left text-[10.5px] uppercase tracking-wide text-slate-400"><th className="py-1.5" /><th>Applicant</th><th>Composite</th><th>Section</th><th>House</th><th>PEN</th><th>Why</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.id} className="border-t border-lx-border align-top">
                <td className="py-2"><input type="checkbox" aria-label={`Include ${r.student_name}`} checked={r.include} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, include: e.target.checked } : x))} /></td>
                <td className="py-2"><div className="font-semibold text-lx-navy">{r.student_name}</div><div className="text-[10.5px] text-slate-400">{r.grade} · {gLabel(r.gender)}</div></td>
                <td className="py-2"><ScorePill v={r.composite} /></td>
                <td className="py-2"><select aria-label={`Section for ${r.student_name}`} className="h-8 rounded-md border border-lx-border px-1.5" value={r.section_id || ""} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, section_id: Number(e.target.value) || null } : x))}>
                  <option value="">—</option>{secsFor(r.grade_id).map((s: Any) => <option key={s.id} value={s.id} disabled={s.full}>{s.name}{s.label ? ` · ${s.label}` : ""}{s.full ? " (full)" : ""}</option>)}</select></td>
                <td className="py-2"><select aria-label={`House for ${r.student_name}`} className="h-8 rounded-md border border-lx-border px-1.5" value={r.house_id || ""} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, house_id: Number(e.target.value) || null } : x))}>
                  <option value="">—</option>{houses.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></td>
                <td className="py-2"><input aria-label={`PEN for ${r.student_name}`} className="h-8 w-28 rounded-md border border-lx-border px-2" value={r.pen} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, pen: e.target.value.trim() } : x))} placeholder="if missing" /></td>
                <td className="py-2 text-[11px] text-lx-ink">{(r.why || []).join(" · ")}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

