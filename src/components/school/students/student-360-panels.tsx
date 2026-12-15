"use client";
import { NLOC } from "@/lib/school/locale";
// Student 360 lower panels — Student_Directory_Student360_Architecture.pdf §6–7:
// subject mastery radar, fees & billing history, recent exam marks, behaviour records,
// health records, hostel, documents, transport, siblings, lifecycle timeline,
// staff quick actions, parent/teacher messaging, discipline-uniform-house-points tabs, AI brief.
import * as React from "react";
import { Radar as RadarIcon, BookOpen, HeartPulse, BedDouble, FileText, Bus, Users, CalendarClock, ArrowUpRight, Award, ShieldAlert, Shirt, Send, Sparkles, IdCard, Link2, KeyRound, GraduationCap, MessageSquare, Pencil, Bus as BusIcon, FileWarning, ArrowUpCircle, Loader2 } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { Panel, Button, StatusChip, EmptyState, TabBar, Banner, Select } from "../shared";
import { api, INR } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";

type Any = Record<string, any>;

/* ---------- Subject Mastery & Strengths Radar (SVG, dependency-free) ---------- */
export function MasteryRadar({ data }: { data: Any[] }) {
  const W = 300, H = 250, cx = W / 2, cy = H / 2 + 4, R = 78;
  const n = Math.max(3, data.length);
  const angle = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const pt = (i: number, v: number) => [cx + Math.cos(angle(i)) * R * (v / 100), cy + Math.sin(angle(i)) * R * (v / 100)] as const;
  const poly = data.map((d, i) => pt(i, Math.max(4, d.pct)).join(",")).join(" ");
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-[300px] max-w-full shrink-0" role="img" aria-label="Subject mastery radar">
        {[25, 50, 75, 100].map(r => (
          <polygon key={r} points={data.length ? data.map((_, i) => pt(i, r).join(",")).join(" ") : ""}
            fill="none" stroke="#D7DFED" strokeWidth={r === 100 ? 1.4 : 0.8} strokeDasharray={r === 100 ? "none" : "3 3"} />
        ))}
        {data.map((_, i) => <line key={i} x1={cx} y1={cy} x2={pt(i, 100)[0]} y2={pt(i, 100)[1]} stroke="#D7DFED" strokeWidth="0.8" />)}
        <polygon points={poly} fill="rgba(48,72,184,0.18)" stroke="#3048B8" strokeWidth="2" strokeLinejoin="round" />
        {data.map((d, i) => { const [x, y] = pt(i, Math.max(4, d.pct)); return <circle key={i} cx={x} cy={y} r="3" fill="#fff" stroke="#3048B8" strokeWidth="1.6" />; })}
        {data.map((d, i) => {
          const [x, y] = pt(i, 122);
          return (
            <text key={i} x={x} y={y} textAnchor={x > cx + 6 ? "start" : x < cx - 6 ? "end" : "middle"} dominantBaseline="middle"
              className="fill-slate-500" style={{ fontSize: 9, fontWeight: 600 }}>{d.subject.split(" ")[0]} {d.pct}%</text>
          );
        })}
      </svg>
      <div className="min-w-0 flex-1 space-y-2 text-[12px]">
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Strengths</div>
          <div className="flex flex-wrap gap-1.5">
            {data.filter(d => d.pct >= 65).map(d => <span key={d.subject} className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">{d.subject} · {d.pct}%</span>)}
            {!data.some(d => d.pct >= 65) && <span className="text-slate-400">No subject above 65% yet</span>}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Focus areas</div>
          <div className="flex flex-wrap gap-1.5">
            {data.filter(d => d.pct < 60).map(d => <span key={d.subject} className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">{d.subject} · {d.pct}%</span>)}
            {!data.some(d => d.pct < 60) && <span className="text-slate-400">None below 60% — steady across subjects</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Lifecycle timeline node styling ---------- */
const TL_STYLE: Any = {
  created_enrolled: { icon: GraduationCap, cls: "bg-blue-50 text-blue-700 border-blue-200" },
  id_card_issued: { icon: IdCard, cls: "bg-violet-50 text-lx-ai border-violet-200" },
  id_card_sent: { icon: Send, cls: "bg-violet-50 text-lx-ai border-violet-200" },
  parent_message: { icon: MessageSquare, cls: "bg-emerald-50 text-[#18A957] border-emerald-200" },
  ptm_scheduled: { icon: CalendarClock, cls: "bg-blue-50 text-lx-primary border-blue-200" },
  commendation: { icon: Award, cls: "bg-amber-50 text-lx-attention border-amber-200" },
  promoted: { icon: ArrowUpCircle, cls: "bg-blue-50 text-lx-primary border-blue-200" },
  sibling_linked: { icon: Link2, cls: "bg-violet-50 text-lx-ai border-violet-200" },
  tc_issued: { icon: FileWarning, cls: "bg-red-50 text-[#D65E6A] border-red-200" },
  portal_invite: { icon: KeyRound, cls: "bg-slate-50 text-slate-600 border-slate-200" },
  portal_password: { icon: KeyRound, cls: "bg-slate-50 text-slate-600 border-slate-200" },
  transport_updated: { icon: BusIcon, cls: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  document_added: { icon: FileText, cls: "bg-slate-50 text-slate-600 border-slate-200" },
  behaviour_incident: { icon: ShieldAlert, cls: "bg-red-50 text-[#D65E6A] border-red-200" },
  behaviour_note: { icon: FileText, cls: "bg-amber-50 text-lx-attention border-amber-200" },
  updated: { icon: Pencil, cls: "bg-slate-50 text-slate-500 border-slate-200" },
};
function TimelineNode({ ev }: { ev: Any }) {
  const s = TL_STYLE[ev.type] || TL_STYLE.updated;
  const Icon = s.icon;
  const at = ev.at ? new Date(ev.at.replace(" ", "T")).toLocaleString(NLOC(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <div className="relative flex gap-3 pb-4 last:pb-0">
      <span className={cn("z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border", s.cls)}><Icon className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <span className="text-[12.5px] font-semibold text-lx-navy">{ev.title}</span>
          <span className="text-[11px] text-slate-400">{at}</span>
        </div>
        {ev.detail && <p className="mt-0.5 text-[12px] leading-relaxed text-lx-ink">{ev.detail}</p>}
        {ev.actor && <span className="mt-0.5 block text-[11px] text-slate-400">by {ev.actor}{ev.source ? ` · ${ev.source}` : ""}</span>}
      </div>
    </div>
  );
}

/* ---------- Discipline, Uniform & House Points tabs ---------- */
function DisciplinePanel({ d, student, open }: { d: Any; student: Any; open: (k: string) => void }) {
  const [tab, setTab] = React.useState("incidents");
  const incidents = d.behaviour.filter((b: Any) => b.category === "Incident");
  const uniform = d.behaviour.filter((b: Any) => b.category === "Uniform Check");
  const house = d.commendations || [];
  return (
    <Panel title="Discipline, Uniform & House Points" subtitle="Authoritative record — every entry is audited"
      actions={<Button size="sm" variant="outline" icon={ShieldAlert} onClick={() => open("incident")}>Log Incident</Button>}>
      <TabBar value={tab} onChange={setTab}
        tabs={[{ key: "incidents", label: "Incidents", count: incidents.length }, { key: "uniform", label: "Uniform Checks", count: uniform.length }, { key: "house", label: "House Points", count: house.length }]} />
      <div className="mt-3 space-y-1.5">
        {tab === "incidents" && (incidents.length ? incidents.map((b: Any) => (
          <div key={b.id} className="rounded-lg border border-red-100 bg-red-50/40 px-3 py-2 text-[12px]">
            <div className="flex items-center justify-between gap-2"><b className="text-lx-navy">{b.date}</b><span className="text-[11px] text-slate-500">{b.reported_by || "—"}</span></div>
            <p className="mt-0.5 text-lx-ink">{b.description}{b.action ? ` — action: ${b.action}` : ""}</p>
          </div>
        )) : <EmptyState icon={ShieldAlert} title="No incidents on record" description="Incidents logged by authorised staff appear here and on the timeline." />)}
        {tab === "uniform" && (uniform.length ? uniform.map((b: Any) => (
          <div key={b.id} className="rounded-lg border border-amber-100 bg-amber-50/40 px-3 py-2 text-[12px]">
            <div className="flex items-center justify-between gap-2"><b className="text-lx-navy">{b.date}</b><span className="text-[11px] text-slate-500">{b.reported_by || "—"}</span></div>
            <p className="mt-0.5 text-lx-ink">{b.description}{b.action ? ` — action: ${b.action}` : ""}</p>
          </div>
        )) : <EmptyState icon={Shirt} title="No uniform checks" description="Uniform checks are logged per occasion with any action taken." />)}
        {tab === "house" && (house.length ? <>
          <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
            Total <b>{d.house_points}</b> house point{d.house_points === 1 ? "" : "s"} for <b>{student.house}</b> house
          </div>
          {house.map((c: Any) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
              <span className="min-w-0"><b className="text-lx-navy">+{c.points} · {c.category}</b>{c.badge_title ? <span className="text-slate-500"> · badge “{c.badge_title}”</span> : null}
                {c.note ? <span className="block text-[11px] text-slate-500">{c.note}</span> : null}</span>
              <span className="shrink-0 text-[11px] text-slate-400">{c.created_by} · {c.created_at?.slice(0, 10)}</span>
            </div>
          ))}
        </> : <EmptyState icon={Award} title="No house points yet" description="Issue a commendation to add house points and notify the parent." />)}
      </div>
    </Panel>
  );
}

/* ---------- Message Parent or Class Teacher (inline composer) ---------- */
const CHANNELS = ["In-app", "WhatsApp", "Email", "SMS"];
function MessagePanel({ student, onDone }: { student: Any; onDone: () => void }) {
  const [body, setBody] = React.useState("");
  const [chans, setChans] = React.useState<string[]>(["In-app", "SMS"]);
  const [outcomes, setOutcomes] = React.useState<Any[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const send = async (target: "parent" | "teacher") => {
    if (body.trim().length < 3) return toast({ title: "Write a message first" });
    setBusy(true);
    try {
      const r = await api<any>(`/api/students/${student.id}/message`, { method: "POST", body: JSON.stringify({ body, channels: chans, target }) });
      if (r.ok === false) throw new Error(r.error);
      setOutcomes(r.outcomes);
      toast({ title: target === "parent" ? "Message sent to parent" : "Class teacher informed", description: r.message });
      if (target === "parent") { setBody(""); }
      onDone();
    } catch (e: any) { toast({ title: "Something went wrong", description: e.message }); }
    finally { setBusy(false); }
  };
  return (
    <Panel title="Message Parent or Class Teacher" subtitle="Guardian: quick, channel-aware outreach">
      <div className="space-y-3">
        <div className="rounded-lg border border-lx-border bg-lx-soft/60 px-3 py-2 text-[12px] leading-relaxed text-lx-ink">
          Guardian <b className="text-lx-navy">{student.guardian || "not on file"}</b> ({student.relation || "—"}) · {student.guardian_phone || "no phone"} · {student.guardian_email || "no email"}<br />
          Class teacher <b className="text-lx-navy">{student.class_teacher || "not assigned"}</b>
        </div>
        <textarea className="h-[92px] w-full rounded-lg border border-lx-border bg-white px-3 py-2 text-[12.5px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none"
          placeholder={`Write about ${student.first_name || "the student"}…`} value={body} onChange={e => setBody(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          {CHANNELS.map(c => {
            const on = chans.includes(c);
            return <button key={c} aria-pressed={on} onClick={() => setChans(p => on ? p.filter(x => x !== c) : [...p, c])}
              className={cn("rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition-colors", on ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>{c}</button>;
          })}
        </div>
        {outcomes && (
          <div className="space-y-1">
            {outcomes.map((o, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-1.5 text-[11.5px]">
                <span className="text-lx-navy">{o.to === "class_teacher" ? "Class teacher" : "Parent"} · {o.channel}</span>
                <StatusChip status={o.status === "sent" ? "Delivered" : o.status === "skipped" ? "Skipped" : o.status} />
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" icon={MessageSquare} onClick={() => send("teacher")} disabled={busy}>Inform Class Teacher</Button>
          <Button className="!bg-[#18A957] hover:!bg-[#149a4e]" icon={Send} onClick={() => send("parent")} disabled={busy}>Message Parent</Button>
        </div>
        <p className="text-[11px] text-slate-400">Channel availability is reported honestly — WhatsApp delivers via the SMS gateway (no WhatsApp provider configured); in-app requires a parent portal account.</p>
      </div>
    </Panel>
  );
}

/* ---------- AI Brief panel (latest, source-grounded) ---------- */
function AiBriefPanel({ brief, student, onGenerate }: { brief: Any | null; student: Any; onGenerate: () => void }) {
  const [open, setOpen] = React.useState(true);
  return (
    <Panel title="AI Brief" subtitle="Attendance, marks, fees & wellbeing — source-grounded"
      actions={<Button size="sm" icon={Sparkles} onClick={onGenerate}>Generate AI Brief</Button>}>
      {!brief ? (
        <EmptyState icon={Sparkles} title="No AI brief yet"
          description={`Generate a staff brief for ${student.first_name} from attendance, published marks, fees and permitted wellbeing records — facts carry source dates; nothing is diagnosed or decided automatically.`} />
      ) : (
        <div className="space-y-2.5 text-[12.5px] leading-relaxed">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <StatusChip status="AI brief ready" />
            <span>{brief.requested_by ? `by ${brief.requested_by} · ` : ""}{brief.created_at} · {brief.engine}</span>
            <button className="ml-auto font-medium text-lx-primary" onClick={() => setOpen(o => !o)}>{open ? "Hide" : "Show"}</button>
          </div>
          {open && (
            <div className="space-y-2.5">
              <p className="text-lx-ink">{brief.brief.overview}</p>
              {[
                ["Attendance", brief.brief.attendance?.fact], ["Academic progress", brief.brief.academic?.fact],
                ["Fees / action needed", brief.brief.fees?.fact], ["Wellbeing", brief.brief.wellbeing?.fact],
              ].map(([k, v]) => v ? (
                <div key={k as string} className="rounded-lg border border-lx-border bg-lx-soft/50 px-3 py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k}</div>
                  <div className="text-lx-navy">{v}</div>
                </div>
              ) : null)}
              <div className="rounded-lg border border-violet-200 bg-violet-50/60 px-3 py-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-lx-ai">Suggested human follow-up</div>
                <ul className="ml-4 list-disc space-y-0.5 text-lx-navy">
                  {brief.brief.follow_up?.suggestions?.map((s: string, i: number) => <li key={i}>{s}</li>)}
                </ul>
                <p className="mt-1 text-[11px] text-lx-ai">{brief.brief.follow_up?.note}</p>
              </div>
              <div className="text-[11px] text-slate-400">
                Sources: {(brief.brief.sources || []).filter((s: Any) => s.as_of).map((s: Any) => `${s.category} (as of ${s.as_of})`).join(" · ")}
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

/* ---------- Main lower-panels grid ---------- */
export function Student360Panels({ d, open, reload }: { d: Any; open: (k: string, arg?: any) => void; reload: () => void }) {
  const navigate = useApp(s => s.navigate);
  const st = d.student;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Subject mastery */}
      <Panel title="Academic Subject Mastery & Strengths Radar" subtitle="Published weekly / unit / term marks"
        actions={<Button size="sm" variant="ghost" onClick={() => navigate("academics", "results")}>Open full result →</Button>}
        className="lg:col-span-2">
        {d.subject_mastery.length
          ? <MasteryRadar data={d.subject_mastery} />
          : <EmptyState icon={RadarIcon} title="No published marks yet" description="The radar appears after weekly, unit or term marks are published by Academics." />}
      </Panel>

      {/* Fees */}
      <Panel title="Fees & Billing History" subtitle="Finance owns invoices, payments and balances"
        actions={<><StatusChip status={`${d.fees_history.length} invoices`} /><Button size="sm" variant="outline" icon={IndianRupee} onClick={() => navigate("finance", "collect-student", { id: st.id }, `Fee desk — ${st.name}`)}>View fees</Button></>}>
        {d.fees_history.length ? (
          <div className="space-y-1.5">
            {d.fees_history.slice(0, 4).map((i: Any) => (
              <div key={i.invoice_no} className="flex items-center justify-between gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                <span className="min-w-0"><b className="text-lx-navy">{i.invoice_no}</b> <span className="text-slate-500">· {i.term} · due {i.due_date}</span></span>
                <span className="flex shrink-0 items-center gap-2">{INR(i.balance)} <StatusChip status={i.status} /></span>
              </div>
            ))}
            {d.fees.state === "loaded" && (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-900">
                Outstanding: {INR(d.fees.outstanding)}{d.fees.next_due ? ` · earliest open due date ${d.fees.next_due}` : ""}
              </div>
            )}
            {d.payments.length > 0 && (
              <div className="text-[11.5px] text-slate-500">Last payment: {INR(d.payments[0].amount)} · {d.payments[0].mode} · {d.payments[0].paid_at?.slice(0, 10)} ({d.payments[0].receipt_no})</div>
            )}
          </div>
        ) : <EmptyState icon={IndianRupee} title="No invoices on file yet" />}
      </Panel>

      {/* Recent exam marks */}
      <Panel title="Recent Exam Marks" subtitle="Published exams only">
        {d.recent_marks.length ? (
          <div className="space-y-1.5">
            {d.recent_marks.slice(0, 6).map((m: Any, i: number) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                <span className="min-w-0"><b className="text-lx-navy">{m.subject}</b> <span className="text-slate-500">· {m.exam}</span></span>
                <span className="shrink-0"><b className="text-lx-navy">{m.score}</b>/{m.max_score} <StatusChip status={m.grade} /></span>
              </div>
            ))}
          </div>
        ) : <EmptyState icon={BookOpen} title="No published marks yet" />}
      </Panel>

      {/* Behaviour records */}
      <Panel title="Behaviour Records" subtitle="Authorised staff observations"
        actions={<Button size="sm" variant="outline" icon={Pencil} onClick={() => open("behaviour")}>Add / Edit</Button>}>
        {d.behaviour.length ? (
          <div className="space-y-1.5">
            {d.behaviour.slice(0, 5).map((b: Any) => (
              <button key={b.id} onClick={() => open("behaviour", b)}
                className="flex w-full items-start justify-between gap-2 rounded-lg border border-lx-border px-3 py-2 text-left text-[12px] hover:bg-lx-soft">
                <span className="min-w-0"><b className="text-lx-navy">{b.category} · {b.date}</b><span className="block text-lx-ink">{b.description}</span></span>
                <Pencil className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        ) : <EmptyState icon={Pencil} title="No behaviour records" description="Add an observation — it persists to the record and updates the timeline." />}
      </Panel>

      {/* Health */}
      <Panel title="Health Records" subtitle="Access-controlled · factual, never diagnostic"
        actions={<Button size="sm" variant="outline" icon={HeartPulse} onClick={() => open("edit", "medical")}>Edit Health</Button>}>
        {d.health.state === "forbidden" ? (
          <EmptyState icon={HeartPulse} title="Health details restricted" description={d.health.message} />
        ) : d.health.state === "loaded" ? (
          <div className="space-y-1.5 text-[12.5px]">
            <div className="rounded-lg border border-lx-border px-3 py-2"><span className="text-[11px] font-semibold uppercase text-slate-500">Allergies</span><div className="text-lx-navy">{d.health.allergies || "None recorded"}</div></div>
            <div className="rounded-lg border border-lx-border px-3 py-2"><span className="text-[11px] font-semibold uppercase text-slate-500">Emergency contact</span><div className="text-lx-navy">{d.health.emergency_contact || "Not on file"}</div></div>
            {d.health.behaviour_count ? <div className="text-[11.5px] text-slate-500">{d.health.behaviour_count} behaviour record(s) — see Behaviour Records.</div> : null}
          </div>
        ) : <EmptyState icon={HeartPulse} title="No allergies or medical notes on file" />}
      </Panel>

      {/* Hostel */}
      <Panel title="Hostel & Residential Status" subtitle="Operations owns residence"
        actions={<Button size="sm" variant="outline" icon={BedDouble} onClick={() => navigate("operations", "hostel")}>Manage Hostel</Button>}>
        <EmptyState icon={BedDouble} title="Not enrolled in hostel or residential care" description="Residence status is owned by Operations — this panel reflects it live." />
      </Panel>

      {/* Documents */}
      <Panel title="Documents" subtitle={`${d.documents.length} on file`}
        actions={<Button size="sm" variant="outline" icon={FileText} onClick={() => open("document")}>Edit Docs</Button>}>
        {d.documents.length ? (
          <div className="space-y-1.5">
            {d.documents.map((x: Any) => (
              <div key={x.id} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                <span className="min-w-0"><b className="text-lx-navy">{x.doc_type}</b><span className="block text-[11px] text-slate-500">{x.name}{x.expiry ? ` · expires ${x.expiry}` : ""}</span></span>
                <span className="shrink-0 text-[11px] text-slate-400">{x.created_at?.slice(0, 10)}</span>
              </div>
            ))}
          </div>
        ) : <EmptyState icon={FileText} title="No documents on file" description="Add document records with type, name and expiry." />}
      </Panel>

      {/* Transport */}
      <Panel title="Transport Details" subtitle="Operations owns route allocation"
        actions={<Button size="sm" variant="outline" icon={Bus} onClick={() => open("transport")}>Edit Transport</Button>}>
        {d.transport.assigned
          ? <div className="rounded-lg border border-cyan-200 bg-cyan-50/60 px-3 py-2.5 text-[12.5px] text-cyan-900">Assigned to bus route <b>{d.transport.route}</b></div>
          : <EmptyState icon={Bus} title="Not assigned to a bus route" />}
      </Panel>

      {/* Siblings */}
      <Panel title="Siblings in School" subtitle="Normalized links — visible on both profiles"
        actions={<Button size="sm" variant="outline" icon={Users} onClick={() => open("sibling")}>Link Sibling</Button>}>
        {d.siblings.length ? (
          <div className="space-y-1.5">
            {d.siblings.map((s: Any) => (
              <button key={s.id} onClick={() => navigate("students", "profile", { id: s.id }, ["Student Directory", s.name])}
                className="flex w-full items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-left text-[12px] hover:bg-lx-soft">
                <span className="min-w-0"><b className="text-lx-navy">{s.name}</b> <span className="text-slate-500">· {s.admission_no} · {s.grade} {s.section}</span></span>
                <StatusChip status={s.status} />
              </button>
            ))}
          </div>
        ) : <EmptyState icon={Users} title="No siblings linked" description="Link an enrolled sibling — the relationship appears on both profiles." />}
      </Panel>

      {/* Staff quick actions */}
      <Panel title="Staff Quick Actions" subtitle="Principal / HOD / board / office staff">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {[
            { k: "ptm", icon: CalendarClock, title: "Schedule PTM", desc: "Book on the PTM calendar; parent & class teacher notified, reminder on the day." },
            { k: "brief", icon: Sparkles, title: "Generate AI Brief", desc: "Attendance, marks, fees & permitted wellbeing — grounded, non-diagnostic." },
            { k: "commendation", icon: Award, title: "Issue Commendation", desc: "Adds house points and notifies the parent (and class teacher)." },
          ].map(a => (
            <button key={a.k} onClick={() => open(a.k)}
              className="flex flex-col items-start gap-1.5 rounded-xl border border-lx-border bg-white p-3 text-left transition-all hover:-translate-y-0.5 hover:border-[#B9C8EA] hover:shadow-[0_8px_20px_rgba(23,43,85,0.10)]">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-lx-selected text-lx-primary"><a.icon className="h-4 w-4" /></span>
              <span className="text-[13px] font-semibold text-lx-navy">{a.title}</span>
              <span className="text-[11.5px] leading-snug text-lx-ink">{a.desc}</span>
            </button>
          ))}
        </div>
        {d.ptm.length > 0 && (
          <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-[12px] text-blue-900">
            Next meeting: <b>{d.ptm[0].event_date} {d.ptm[0].start_time}</b> · {d.ptm[0].mode} · {d.ptm[0].venue} ({d.ptm[0].meeting_status})
          </div>
        )}
      </Panel>

      {/* Message parent / class teacher */}
      <MessagePanel student={st} onDone={reload} />

      {/* Discipline tabs */}
      <DisciplinePanel d={d} student={st} open={open} />

      {/* AI brief */}
      <AiBriefPanel brief={d.ai_brief} student={st} onGenerate={() => open("brief")} />

      {/* Lifecycle timeline */}
      <Panel title="Lifecycle Timeline" subtitle={`${d.timeline.length} event${d.timeline.length === 1 ? "" : "s"}`} className="lg:col-span-2">
        <div className="relative before:absolute before:left-4 before:top-2 before:bottom-2 before:w-px before:bg-lx-border">
          <div className="max-h-[420px] space-y-0 overflow-y-auto lx-scroll pr-1">
            {d.timeline.map((ev: Any, i: number) => <TimelineNode key={`${ev.type}-${i}`} ev={ev} />)}
          </div>
        </div>
      </Panel>
    </div>
  );
}
