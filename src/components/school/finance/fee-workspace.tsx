"use client";
import { CUR, DLOC, moneyShort } from "@/lib/school/locale";
// Fee Management workspace — the parts that were missing or scattered:
//  • Overview: collection health at a glance (ageing, 12-month trend, grade-wise,
//    dues in the next 14 days, today's collectors, modes, 30-day forecast)
//  • Recover: explainable defaulter risk board with bulk reminders, reminder
//    automation rules (before/on/after due), late fines applied as invoice lines
//  • Billing: invoice generation wizard (any grades, any term, preview first)
//  • Approvals: one inbox for discount/waiver proposals, concessions and refunds
//  • Setup: approval limit, grace days, late-fee cap
//  • Insights: eight fee reports with date/grade filters and CSV export
// All of it works on the same invoices the Student 360, Parent account and
// collection desk use, and every money movement posts to the ledger.
import * as React from "react";
import { AlertTriangle, BellRing, CalendarClock, CheckCircle2, Download, FileText, Gauge, Play, PlusCircle, Settings2, ShieldAlert, Sparkles, Timer, Trash2, TrendingUp, Users, XCircle, Zap, Pencil } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { api, INR } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { Panel, Button, Modal, Field, inputCls, EmptyState, ErrorState, LoadingSkeleton, StatusChip, Banner, useApi, DataTable, KpiCard, BarChart } from "../shared";
import { cn } from "@/lib/utils";

type Any = Record<string, any>;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const shortINR = (n: number) => moneyShort(n);
const monthLabel = (m: string) => new Date(m + "-01").toLocaleDateString(DLOC(), { month: "short" });
const fail = (e: any) => toast({ title: "Could not complete", description: e.message, variant: "destructive" });

/* ============ KPI strip (shared by every section) ============ */
export function FeeKpis({ d }: { d?: Any }) {
  const k = d?.kpis || {};
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <KpiCard label="Billed" icon={FileText} value={d ? shortINR(k.billed) : "—"} context={`${k.students_due ?? "—"} students with dues`} />
      <KpiCard label="Collected" icon={IndianRupee} tone="bg-emerald-50 text-lx-positive" value={d ? shortINR(k.collected) : "—"} context={`${k.rate ?? 0}% collection rate`} />
      <KpiCard label="Outstanding" icon={AlertTriangle} tone="bg-amber-50 text-lx-attention" value={d ? shortINR(k.outstanding) : "—"} context={`${shortINR(k.overdue_amount || 0)} overdue`} />
      <KpiCard label="Overdue invoices" icon={ShieldAlert} tone="bg-red-50 text-red-600" value={k.overdue_count ?? "—"} context="Past due date, unpaid" />
      <KpiCard label="Collected today" icon={TrendingUp} tone="bg-cyan-50 text-cyan-700" value={d ? INR(k.today) : "—"} context={`${k.today_receipts ?? 0} receipts · ${shortINR(k.month || 0)} this month`} />
      <KpiCard label="Expected in 30 days" icon={Sparkles} tone="bg-violet-50 text-violet-700" value={d ? shortINR(k.forecast_30d) : "—"} context="Forecast from ageing" />
    </div>
  );
}

/* ============ OVERVIEW ============ */
export function FeeOverview({ d, term, setTerm, go }: { d?: Any; term: string; setTerm: (t: string) => void; go: (section: string, tab?: string) => void }) {
  const navigate = useApp(s => s.navigate);
  if (!d) return <LoadingSkeleton rows={6} />;
  const ageMax = Math.max(1, ...d.ageing.map((a: Any) => a.amount));
  const ageTone = ["bg-emerald-500", "bg-amber-400", "bg-orange-500", "bg-red-500", "bg-red-700"];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-semibold text-slate-500">Term</span>
        {["", ...d.terms].map((t: string) => (
          <button key={t || "all"} onClick={() => setTerm(t)} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", term === t ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-lx-navy hover:bg-lx-soft")}>{t || "All terms"}</button>
        ))}
      </div>
      {d.kpis.approvals > 0 && <Banner tone="warn" title={`${d.kpis.approvals} fee approval${d.kpis.approvals > 1 ? "s" : ""} waiting`}><button className="font-semibold underline" onClick={() => go("approvals")}>Open the approvals inbox</button></Banner>}
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel title="Collections — last 12 months" subtitle="Successful receipts by month">
          <BarChart height={180} data={d.trend.map((t: Any) => ({ label: monthLabel(t.month), value: Math.round(t.amount / 1000), tone: "bg-lx-primary" }))} unit="k" />
        </Panel>
        <Panel title="Outstanding by age" subtitle="How late the unpaid money is" actions={<Button size="sm" variant="ghost" onClick={() => go("recover", "risk")}>Recover →</Button>}>
          <div className="space-y-2.5">
            {d.ageing.map((a: Any, i: number) => (
              <div key={a.label}>
                <div className="flex justify-between text-[12px]"><span className="font-semibold text-lx-navy">{a.label}</span><span className="tabular-nums text-slate-600">{INR(a.amount)} · {a.count} inv</span></div>
                <div className="mt-1 h-2 rounded-full bg-slate-100"><div className={cn("h-2 rounded-full", ageTone[i])} style={{ width: `${(a.amount / ageMax) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Due in the next 14 days" subtitle={`${d.upcoming_total.count} invoices · ${INR(d.upcoming_total.amount)}`} className="xl:col-span-2">
          <DataTable rows={d.upcoming} rowKey={(r: Any) => r.id} onRowClick={(r: Any) => navigate("finance", "collect-student", { id: r.student_id }, r.student)} columns={[
            { key: "due_date", label: "Due" }, { key: "student", label: "Student", render: (r: Any) => <span className="font-medium">{r.student}<span className="block text-[11px] text-slate-400">{r.grade} · {r.invoice_no}</span></span> },
            { key: "balance", label: "Balance", render: (r: Any) => <b className="tabular-nums">{INR(r.balance)}</b> },
          ]} empty={<EmptyState title="Nothing falls due in the next two weeks" icon={CalendarClock} />} />
        </Panel>
        <div className="space-y-4">
          <Panel title="Today at the counter">
            {d.collectors.length ? <ul className="space-y-1.5 text-[12.5px]">{d.collectors.map((c: Any) => <li key={c.name} className="flex justify-between"><span className="text-lx-navy">{c.name} <span className="text-slate-400">· {c.n}</span></span><b className="tabular-nums">{INR(c.amount)}</b></li>)}</ul>
              : <div className="text-[12px] text-slate-500">No receipts yet today.</div>}
          </Panel>
          <Panel title="Payment modes (12 months)">
            <ul className="space-y-1.5 text-[12.5px]">{d.modes.map((m: Any) => {
              const tot = d.modes.reduce((t: number, x: Any) => t + x.amount, 0);
              return <li key={m.mode}><div className="flex justify-between"><span className="text-lx-navy">{m.mode}</span><span className="tabular-nums text-slate-600">{pct(m.amount, tot)}%</span></div><div className="mt-0.5 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-cyan-500" style={{ width: `${pct(m.amount, tot)}%` }} /></div></li>;
            })}</ul>
          </Panel>
        </div>
      </div>
      <Panel title="Grade-wise collection" subtitle={term ? term : "Invoices issued in the last 12 months"}>
        <DataTable rows={d.grades} rowKey={(r: Any) => r.id} columns={[
          { key: "grade", label: "Grade", render: (r: Any) => <b className="text-lx-navy">{r.grade}</b> }, { key: "students", label: "Students" },
          { key: "billed", label: "Billed", render: (r: Any) => INR(r.billed) }, { key: "collected", label: "Collected", render: (r: Any) => INR(r.collected) },
          { key: "outstanding", label: "Outstanding", render: (r: Any) => <span className={r.outstanding > 0 ? "font-semibold text-amber-700" : ""}>{INR(r.outstanding)}</span> },
          { key: "overdue", label: "Overdue inv." },
          { key: "rate", label: "Rate", render: (r: Any) => <span className="flex items-center gap-2"><span className="h-1.5 w-16 rounded-full bg-slate-100"><span className={cn("block h-1.5 rounded-full", r.rate >= 90 ? "bg-emerald-500" : r.rate >= 75 ? "bg-amber-400" : "bg-red-500")} style={{ width: `${Math.min(100, r.rate)}%` }} /></span><span className="tabular-nums">{r.rate}%</span></span> },
        ]} empty={<EmptyState title="No invoices" />} />
      </Panel>
    </div>
  );
}

/* ============ RECOVER: risk board ============ */
const SEG_TONE: Record<string, string> = { Escalate: "border-red-200 bg-red-50 text-red-800", "At risk": "border-orange-200 bg-orange-50 text-orange-800", "Needs a nudge": "border-amber-200 bg-amber-50 text-amber-800", "Likely to pay": "border-emerald-200 bg-emerald-50 text-emerald-800" };
export function RiskBoard() {
  const navigate = useApp(s => s.navigate);
  const [seg, setSeg] = React.useState("");
  const [limit, setLimit] = React.useState(50);
  const q = useApi<Any>(`/api/fee-account/risk?limit=${limit}${seg ? `&segment=${encodeURIComponent(seg)}` : ""}`, [seg, limit]);
  const [sel, setSel] = React.useState<Set<number>>(new Set());
  const [open, setOpen] = React.useState<number | null>(null);
  const [channel, setChannel] = React.useState("WhatsApp");
  const rows: Any[] = q.data?.rows || [];
  const toggle = (id: number) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const remind = async () => {
    try { const r = await api<Any>("/api/fee-account/risk/remind", { method: "POST", body: JSON.stringify({ student_ids: [...sel], channel }) }); toast({ title: `${r.sent} reminders sent to ${r.students} families` }); setSel(new Set()); q.reload(); } catch (e) { fail(e); }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(q.data?.segments || []).map((s: Any) => (
          <button key={s.segment} onClick={() => { setSeg(seg === s.segment ? "" : s.segment); setSel(new Set()); setLimit(50); }} className={cn("rounded-2xl border p-3 text-left transition-shadow hover:shadow-md", SEG_TONE[s.segment], seg === s.segment && "ring-2 ring-lx-primary")}>
            <div className="text-[11px] font-bold uppercase tracking-wide">{s.segment}</div>
            <div className="mt-1 text-[20px] font-bold">{s.count}</div><div className="text-[12px]">{INR(s.amount)} overdue</div>
          </button>
        ))}
      </div>
      <Banner tone="ai" title="How the score works">Each family gets 0–100 from five visible factors: days overdue (35), amount (20), past late payments (20), ignored reminders (15) and time since last payment (10). Open a row to see its factors. Nothing is charged automatically.</Banner>
      <Panel title={seg ? `${seg} — ${rows.length} families` : `Highest risk first — ${rows.length} shown`}
        actions={<div className="flex flex-wrap items-center gap-2">
          <select className={inputCls + " h-8 w-32"} value={channel} onChange={e => setChannel(e.target.value)}>{["WhatsApp", "SMS", "Email"].map(c => <option key={c}>{c}</option>)}</select>
          <Button size="sm" variant="outline" onClick={() => setSel(sel.size === rows.length ? new Set() : new Set(rows.map(r => r.student_id)))}>{sel.size === rows.length && rows.length ? "Clear" : "Select all"}</Button>
          <Button size="sm" icon={BellRing} disabled={!sel.size} onClick={remind}>Remind {sel.size || ""}</Button>
        </div>}>
        {q.loading && !q.data ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : rows.length ? (
          <div className="divide-y divide-lx-border">
            {rows.map(r => (
              <div key={r.student_id} className="py-2">
                <div className="flex flex-wrap items-center gap-3">
                  <input type="checkbox" checked={sel.has(r.student_id)} onChange={() => toggle(r.student_id)} className="h-4 w-4" aria-label={`Select ${r.student}`} />
                  <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold", r.score >= 65 ? "bg-red-100 text-red-700" : r.score >= 45 ? "bg-orange-100 text-orange-700" : r.score >= 25 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700")}>{r.score}</span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === r.student_id ? null : r.student_id)}>
                    <div className="truncate text-[13px] font-bold text-lx-navy">{r.student} <span className="font-normal text-slate-400">· {r.grade} {r.section} · {r.admission_no}</span></div>
                    <div className="truncate text-[11.5px] text-slate-500">{r.why.join(" · ")}</div>
                  </button>
                  <div className="text-right"><div className="text-[13px] font-bold tabular-nums text-amber-700">{INR(r.due)}</div><div className="text-[11px] text-slate-400">{r.overdue_days}d · {r.open_invoices} inv</div></div>
                  <Button size="sm" variant="soft" onClick={() => navigate("finance", "collect-student", { id: r.student_id }, r.student)}>Account</Button>
                </div>
                {open === r.student_id && (
                  <div className="ml-[76px] mt-2 grid gap-2 rounded-xl bg-lx-soft/60 p-3 sm:grid-cols-2">
                    {r.factors.map((f: Any) => (
                      <div key={f.k} className="text-[12px]"><div className="flex justify-between"><span className="font-semibold text-lx-navy">{f.k}</span><span className="tabular-nums text-slate-500">{Math.round(f.v * f.w)}/{f.w}</span></div>
                        <div className="mt-0.5 h-1.5 rounded-full bg-white"><div className="h-1.5 rounded-full bg-lx-primary" style={{ width: `${f.v * 100}%` }} /></div><div className="mt-0.5 text-[11px] text-slate-500">{f.text}</div></div>
                    ))}
                    <div className="sm:col-span-2 text-[12px]"><b className="text-lx-navy">Suggested next step:</b> {r.action}. Guardian {r.guardian || "—"} · {r.phone || "no phone"}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : <EmptyState title="No overdue families in this segment" icon={CheckCircle2} />}
        {rows.length >= limit && limit < 300 && <div className="mt-3 text-center"><Button size="sm" variant="outline" onClick={() => setLimit(l => l + 50)}>Show 50 more</Button></div>}
      </Panel>
    </div>
  );
}

/* ============ RECOVER: reminder automation ============ */
export function ReminderAutomation() {
  const q = useApi<Any>("/api/fee-account/reminder-rules");
  const [edit, setEdit] = React.useState<Any | null>(null);
  const run = async (rule_id?: number) => {
    try { const r = await api<Any>("/api/fee-account/reminder-rules/run", { method: "POST", body: JSON.stringify(rule_id ? { rule_id } : {}) }); toast({ title: `${r.sent} reminders sent`, description: r.result.map((x: Any) => `${x.rule}: ${x.sent}`).join(" · ") }); q.reload(); } catch (e) { fail(e); }
  };
  const toggle = async (r: Any) => { try { await api(`/api/fee-account/reminder-rules/${r.id}`, { method: "PUT", body: JSON.stringify({ active: r.active ? 0 : 1 }) }); q.reload(); } catch (e) { fail(e); } };
  const del = async (r: Any) => { if (!confirm(`Delete the rule "${r.name}"?`)) return; try { await api(`/api/fee-account/reminder-rules/${r.id}`, { method: "DELETE" }); q.reload(); } catch (e) { fail(e); } };
  if (q.loading && !q.data) return <LoadingSkeleton rows={5} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data!, st = d.stats || {};
  const due = d.rules.filter((r: Any) => r.active).reduce((t: number, r: Any) => t + r.matches, 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Reminders sent (90 days)" icon={BellRing} value={st.sent ?? 0} context={`${st.families ?? 0} families`} />
        <KpiCard label="Paid within 7 days" icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" value={`${st.response_rate ?? 0}%`} context={`${st.paid_within_7d ?? 0} reminders led to payment`} />
        <KpiCard label="Active rules" icon={Zap} value={d.rules.filter((r: Any) => r.active).length} context={`${d.rules.length} defined`} />
        <KpiCard label="Due to send today" icon={Timer} tone="bg-amber-50 text-lx-attention" value={due} context="Matches across active rules" />
      </div>
      <Panel title="Reminder schedule" subtitle="Each rule fires on its day relative to the due date. Families reminded recently are skipped (cool-down)."
        actions={<><Button size="sm" variant="outline" icon={PlusCircle} onClick={() => setEdit({ name: "", offset_days: 3, channel: "WhatsApp", template: "Dear {guardian}, {student}'s {term} fee of {balance} was due on {due_date}. Pay: {link}", min_balance: 0, cooldown_days: 3 })}>New rule</Button>
          <Button size="sm" icon={Play} disabled={!due} onClick={() => run()}>Run all now ({due})</Button></>}>
        <div className="space-y-2">
          {d.rules.map((r: Any) => (
            <div key={r.id} className={cn("rounded-xl border p-3", r.active ? "border-lx-border bg-white" : "border-dashed border-slate-300 bg-slate-50 opacity-70")}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-lx-selected px-2 py-0.5 text-[11px] font-bold text-lx-primary">{r.offset_days < 0 ? `${-r.offset_days} days before due` : r.offset_days === 0 ? "On due date" : `${r.offset_days} days after due`}</span>
                <b className="text-[13px] text-lx-navy">{r.name}</b><span className="text-[11.5px] text-slate-500">· {r.channel}{r.min_balance ? ` · balance ≥ ${INR(r.min_balance)}` : ""} · cool-down {r.cooldown_days}d</span>
                <span className="ml-auto text-[12px]"><b className="text-lx-navy">{r.matches}</b> due today{r.matches ? ` · ${INR(r.amount)}` : ""}</span>
              </div>
              <div className="mt-1.5 rounded-lg bg-lx-soft/60 px-3 py-2 text-[12px] italic text-slate-600">“{r.sample}”</div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(r)}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => toggle(r)}>{r.active ? "Pause" : "Resume"}</Button>
                {r.active && r.matches > 0 && <Button size="sm" variant="soft" icon={Play} onClick={() => run(r.id)}>Send {r.matches} now</Button>}
                <Button size="sm" variant="ghost" icon={Trash2} onClick={() => del(r)}>Delete</Button>
                {r.last_run_at && <span className="ml-auto text-[11px] text-slate-400">Last run {r.last_run_at.slice(0, 16)} · {r.last_run_count} sent</span>}
              </div>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Recent reminders">
        <DataTable rows={d.log} rowKey={(r: Any) => r.id} columns={[
          { key: "sent_at", label: "Sent", render: (r: Any) => r.sent_at?.slice(0, 16) }, { key: "student", label: "Student", render: (r: Any) => <span>{r.student}<span className="block text-[11px] text-slate-400">{r.grade} · {r.invoice_no}</span></span> },
          { key: "channel", label: "Channel" }, { key: "rule", label: "Rule", render: (r: Any) => r.rule || <span className="text-slate-400">Manual</span> },
          { key: "message", label: "Message", render: (r: Any) => <span className="line-clamp-2 text-[11.5px] text-slate-600">{r.message || "—"}</span> },
          { key: "result", label: "Status", render: (r: Any) => <StatusChip status={r.result} /> },
        ]} empty={<EmptyState title="No reminders yet" icon={BellRing} />} />
      </Panel>
      {edit && <RuleDialog rule={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </div>
  );
}
function RuleDialog({ rule, onClose, onSaved }: { rule: Any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = React.useState<Any>({ ...rule });
  const save = async () => {
    const body = { name: f.name, offset_days: Number(f.offset_days), channel: f.channel, template: f.template, min_balance: Number(f.min_balance) || 0, cooldown_days: Number(f.cooldown_days) || 0 };
    try { await api(rule.id ? `/api/fee-account/reminder-rules/${rule.id}` : "/api/fee-account/reminder-rules", { method: rule.id ? "PUT" : "POST", body: JSON.stringify(body) }); toast({ title: "Rule saved" }); onSaved(); } catch (e) { fail(e); }
  };
  return (
    <Modal open onClose={onClose} title={rule.id ? "Edit reminder rule" : "New reminder rule"} wide footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>Save rule</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" required><input className={inputCls} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Days from due date" required hint="Negative = before due (e.g. −7), 0 = on the day"><input type="number" className={inputCls} value={f.offset_days} onChange={e => setF({ ...f, offset_days: e.target.value })} /></Field>
        <Field label="Channel"><select className={inputCls} value={f.channel} onChange={e => setF({ ...f, channel: e.target.value })}>{["WhatsApp", "SMS", "Email"].map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Only if balance at least"><input type="number" className={inputCls} value={f.min_balance} onChange={e => setF({ ...f, min_balance: e.target.value })} /></Field>
        <Field label="Cool-down (days)" hint="Skip families reminded within this many days"><input type="number" className={inputCls} value={f.cooldown_days} onChange={e => setF({ ...f, cooldown_days: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Message" required hint="Placeholders: {guardian} {student} {term} {balance} {due_date} {days} {grace} {link}">
          <textarea rows={3} className={inputCls} value={f.template} onChange={e => setF({ ...f, template: e.target.value })} /></Field></div>
      </div>
    </Modal>
  );
}

/* ============ RECOVER: late fines ============ */
export function LateFines({ onChanged }: { onChanged?: () => void }) {
  const q = useApi<Any>("/api/fee-account/late-fines");
  const [sel, setSel] = React.useState<Set<number>>(new Set());
  const apply = async (all: boolean) => {
    if (!confirm(all ? `Apply late fees to all ${q.data?.count} invoices (${INR(q.data?.total)})?` : `Apply late fees to ${sel.size} selected invoices?`)) return;
    try { const r = await api<Any>("/api/fee-account/late-fines/apply", { method: "POST", body: JSON.stringify(all ? {} : { invoice_ids: [...sel] }) }); toast({ title: `Late fees added to ${r.applied} invoices`, description: INR(r.total) }); setSel(new Set()); q.reload(); onChanged?.(); } catch (e) { fail(e); }
  };
  if (q.loading && !q.data) return <LoadingSkeleton rows={5} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data!, s = d.settings;
  return (
    <Panel title="Late fees" subtitle={`Per-day rate from each fee structure, after a ${s.grace_days}-day grace period, capped at ${INR(s.late_fee_cap)} per invoice. Each fee is added as a line on the invoice and can be waived from the student's account.`}
      actions={<><Button size="sm" variant="outline" disabled={!sel.size} onClick={() => apply(false)}>Apply to {sel.size || "selected"}</Button><Button size="sm" disabled={!d.count} onClick={() => apply(true)}>Apply all ({d.count} · {INR(d.total)})</Button></>}>
      <DataTable rows={d.rows} rowKey={(r: Any) => r.id} columns={[
        { key: "sel", label: "", render: (r: Any) => <input type="checkbox" checked={sel.has(r.id)} onChange={() => setSel(x => { const n = new Set(x); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n; })} aria-label={`Select ${r.invoice_no}`} /> },
        { key: "student", label: "Student", render: (r: Any) => <span className="font-medium">{r.student}<span className="block text-[11px] text-slate-400">{r.grade} · {r.invoice_no}</span></span> },
        { key: "balance", label: "Balance", render: (r: Any) => INR(r.balance) }, { key: "days", label: "Days late", render: (r: Any) => `${r.days} (after grace)` },
        { key: "per_day", label: "Rate", render: (r: Any) => `${INR(r.per_day)}/day` }, { key: "already", label: "Already charged", render: (r: Any) => INR(r.already) },
        { key: "add", label: "To add", render: (r: Any) => <b className="text-red-600">{INR(r.add)}</b> },
      ]} empty={<EmptyState title="No late fees to apply" description="Everything overdue is already fined up to date or within grace." icon={CheckCircle2} />} />
      {d.count > d.rows.length && <div className="mt-2 text-[11.5px] text-slate-500">Showing the first {d.rows.length} of {d.count}. “Apply all” covers every one.</div>}
    </Panel>
  );
}

/* ============ BILLING: generate invoices ============ */
export function GenerateWizard({ onDone }: { onDone?: () => void }) {
  const o = useApi<Any>("/api/fee-account/generate/options");
  const [term, setTerm] = React.useState("");
  const [grades, setGrades] = React.useState<number[]>([]);
  const [due, setDue] = React.useState(new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10));
  const [plan, setPlan] = React.useState<Any | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (o.data && !term) setTerm(o.data.terms[o.data.terms.length - 1] || ""); }, [o.data]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { setPlan(null); }, [term, grades]);
  if (o.loading && !o.data) return <LoadingSkeleton rows={4} />;
  const preview = async () => { try { setPlan(await api<Any>("/api/fee-account/generate/preview", { method: "POST", body: JSON.stringify({ term, grade_ids: grades }) })); } catch (e) { fail(e); } };
  const commit = async () => {
    setBusy(true);
    try { const r = await api<Any>("/api/fee-account/generate/commit", { method: "POST", body: JSON.stringify({ term, grade_ids: grades, due_date: due }) }); toast({ title: `${r.created} invoices raised`, description: `${INR(r.total)} billed and posted to Fee Receivable` }); setPlan(null); setGrades([]); onDone?.(); } catch (e) { fail(e); }
    setBusy(false);
  };
  const all = o.data?.grades || [];
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_1.3fr]">
      <Panel title="1 · Choose term and classes" subtitle="Invoices are created from each grade's active fee structure. Students already billed for that structure are skipped.">
        <div className="space-y-3">
          <Field label="Term"><select className={inputCls} value={term} onChange={e => setTerm(e.target.value)}>{(o.data?.terms || []).map((t: string) => <option key={t}>{t}</option>)}</select></Field>
          <div>
            <div className="mb-1 flex items-center justify-between text-[12px] font-semibold text-slate-600">Classes <button className="text-lx-primary" onClick={() => setGrades(grades.length === all.length ? [] : all.map((g: Any) => g.id))}>{grades.length === all.length ? "Clear" : "All classes"}</button></div>
            <div className="flex flex-wrap gap-1.5">{all.map((g: Any) => (
              <button key={g.id} onClick={() => setGrades(x => x.includes(g.id) ? x.filter(y => y !== g.id) : [...x, g.id])} className={cn("rounded-full border px-2.5 py-1 text-[12px] font-semibold", grades.includes(g.id) ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-lx-navy")}>{g.name}</button>))}</div>
          </div>
          <Field label="Due date"><input type="date" className={inputCls} value={due} onChange={e => setDue(e.target.value)} /></Field>
          <Button icon={Gauge} disabled={!term || !grades.length} onClick={preview}>Preview</Button>
        </div>
      </Panel>
      <Panel title="2 · Check and raise" subtitle={plan ? `${plan.invoices} new invoices · ${INR(plan.total)}` : "Preview shows what will be created before anything is saved"}
        actions={plan && <Button icon={FileText} disabled={busy || !plan.invoices} onClick={commit}>{busy ? "Raising…" : `Raise ${plan.invoices} invoices`}</Button>}>
        {plan ? <DataTable rows={plan.plan} rowKey={(r: Any) => r.grade_id} columns={[
          { key: "grade", label: "Class", render: (r: Any) => <b className="text-lx-navy">{r.grade}</b> },
          { key: "structure", label: "Structure", render: (r: Any) => r.structure || <span className="text-red-600">{r.problem}</span> },
          { key: "per_student", label: "Per student", render: (r: Any) => r.per_student ? INR(r.per_student) : "—" },
          { key: "students", label: "Students" }, { key: "skip", label: "Already billed" },
          { key: "create", label: "New", render: (r: Any) => <b>{r.create}</b> }, { key: "amount", label: "Amount", render: (r: Any) => INR(r.amount) },
        ]} /> : <EmptyState title="Nothing previewed yet" icon={FileText} />}
      </Panel>
    </div>
  );
}

/* ============ APPROVALS inbox ============ */
const TYPE_TONE: Record<string, string> = { proposal: "bg-violet-50 text-violet-700", concession: "bg-cyan-50 text-cyan-700", refund: "bg-amber-50 text-amber-700" };
export function FeeApprovals({ onChanged }: { onChanged?: () => void }) {
  const navigate = useApp(s => s.navigate);
  const q = useApi<Any>("/api/fee-account/approvals");
  const [decide, setDecide] = React.useState<{ item: Any; decision: string } | null>(null);
  const [note, setNote] = React.useState("");
  const [filter, setFilter] = React.useState("");
  if (q.loading && !q.data) return <LoadingSkeleton rows={5} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data!;
  const items = d.items.filter((i: Any) => !filter || i.type === filter);
  const submit = async () => {
    if (!decide) return;
    if (note.trim().length < 3) { toast({ title: "Add a short note", description: "Every decision is recorded with a note.", variant: "destructive" }); return; }
    try { await api(decide.item.decide, { method: "POST", body: JSON.stringify({ decision: decide.decision, note, reason: note }) }); toast({ title: decide.decision === "approve" ? "Approved and applied" : "Declined" }); setDecide(null); setNote(""); q.reload(); onChanged?.(); } catch (e) { fail(e); }
  };
  const counts = (t: string) => d.items.filter((i: Any) => i.type === t).length;
  return (
    <div className="space-y-4">
      {!d.can_decide && <Banner tone="info" title="You can see the queue; the Principal or School Admin decides.">Reductions up to {INR(d.auto_approve_limit)} are applied straight away; larger ones land here.</Banner>}
      <div className="flex flex-wrap gap-2">
        {[["", `All (${d.items.length})`], ["proposal", `Discounts & waivers (${counts("proposal")})`], ["concession", `Concessions (${counts("concession")})`], ["refund", `Refunds (${counts("refund")})`]].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", filter === k ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-lx-navy")}>{l}</button>))}
      </div>
      <Panel title="Waiting for a decision">
        {items.length ? <div className="divide-y divide-lx-border">{items.map((i: Any) => (
          <div key={i.type + i.id} className="flex flex-wrap items-center gap-3 py-2.5">
            <span className={cn("rounded-md px-2 py-0.5 text-[10.5px] font-bold uppercase", TYPE_TONE[i.type])}>{i.type}</span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-bold text-lx-navy">{i.title} {i.amount != null && <span className="tabular-nums">· {INR(i.amount)}</span>}</div>
              <div className="text-[11.5px] text-slate-500"><button className="font-semibold text-lx-primary hover:underline" onClick={() => navigate("finance", "collect-student", { id: i.student_id }, i.student)}>{i.student}</button> · {i.grade} · {i.ref}{i.invoice_no ? ` · ${i.invoice_no}` : ""} · by {i.by || "—"} {i.at ? `on ${String(i.at).slice(0, 10)}` : ""}</div>
              {i.reason && <div className="mt-0.5 text-[12px] text-slate-600">“{i.reason}”</div>}
            </div>
            {d.can_decide && <div className="flex gap-1.5"><Button size="sm" icon={CheckCircle2} onClick={() => setDecide({ item: i, decision: "approve" })}>Approve</Button><Button size="sm" variant="outline" icon={XCircle} onClick={() => setDecide({ item: i, decision: "decline" })}>Decline</Button></div>}
          </div>))}</div> : <EmptyState title="Nothing waiting" description="All fee approvals are cleared." icon={CheckCircle2} />}
      </Panel>
      <Panel title="Recently decided">
        <DataTable rows={d.recent} rowKey={(r: Any, i: number) => r.ref + i} columns={[
          { key: "ref", label: "Ref" }, { key: "title", label: "Item" }, { key: "student", label: "Student" }, { key: "amount", label: "Amount", render: (r: Any) => INR(r.amount) },
          { key: "status", label: "Decision", render: (r: Any) => <StatusChip status={r.status} /> }, { key: "decided_by", label: "By", render: (r: Any) => <span>{r.decided_by || "—"}<span className="block text-[11px] text-slate-400">{r.decision_note || ""}</span></span> },
        ]} empty={<EmptyState title="No decisions yet" />} />
      </Panel>
      {decide && (
        <Modal open onClose={() => setDecide(null)} title={`${decide.decision === "approve" ? "Approve" : "Decline"} · ${decide.item.title}`} footer={<><Button variant="outline" onClick={() => setDecide(null)}>Cancel</Button><Button variant={decide.decision === "approve" ? "primary" : "danger"} onClick={submit}>{decide.decision === "approve" ? "Approve" : "Decline"}</Button></>}>
          <div className="space-y-2 text-[12.5px]"><div>{decide.item.student} · {decide.item.amount != null ? INR(decide.item.amount) : ""}</div>
            <Field label="Note (shown in the student's history)" required><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></Field></div>
        </Modal>
      )}
    </div>
  );
}

/* ============ SETUP: fee rules ============ */
export function FeeRulesSettings() {
  const q = useApi<Any>("/api/fee-account/settings");
  const [f, setF] = React.useState<Any | null>(null);
  React.useEffect(() => { if (q.data) setF(q.data.settings); }, [q.data]);
  if (!f) return <LoadingSkeleton rows={3} />;
  const save = async () => { try { await api("/api/fee-account/settings", { method: "PUT", body: JSON.stringify({ auto_approve_limit: Number(f.auto_approve_limit), late_fee_cap: Number(f.late_fee_cap), grace_days: Number(f.grace_days) }) }); toast({ title: "Fee rules saved" }); q.reload(); } catch (e) { fail(e); } };
  return (
    <Panel title="Fee rules" subtitle="Controls for discounts, waivers and late fees across every student account" actions={<Button size="sm" icon={Settings2} onClick={save}>Save rules</Button>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={`Approve automatically up to (${CUR()})`} hint="Discounts/waivers above this need the Principal or School Admin"><input type="number" className={inputCls} value={f.auto_approve_limit} onChange={e => setF({ ...f, auto_approve_limit: e.target.value })} /></Field>
        <Field label="Grace period (days)" hint="Late fees start after this many days past due"><input type="number" className={inputCls} value={f.grace_days} onChange={e => setF({ ...f, grace_days: e.target.value })} /></Field>
        <Field label={`Late-fee cap per invoice (${CUR()})`}><input type="number" className={inputCls} value={f.late_fee_cap} onChange={e => setF({ ...f, late_fee_cap: e.target.value })} /></Field>
      </div>
    </Panel>
  );
}

/* ============ INSIGHTS: reports ============ */
export function FeeReports() {
  const meta = useApi<Any>("/api/fee-account/reports");
  const [key, setKey] = React.useState("collection-register");
  const [from, setFrom] = React.useState(new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10));
  const [to, setTo] = React.useState(new Date().toISOString().slice(0, 10));
  const [grade, setGrade] = React.useState("");
  const q = useApi<Any>(`/api/fee-account/reports/${key}?from=${from}&to=${to}${grade ? `&grade_id=${grade}` : ""}`, [key, from, to, grade]);
  const rows: Any[] = q.data?.rows || [];
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const csv = () => {
    const esc = (v: any) => v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const blob = new Blob(["﻿" + [cols.join(","), ...rows.map(r => cols.map(c => esc(r[c])).join(","))].join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${key}-${from}-to-${to}.csv`; a.click();
  };
  const money = (c: string) => /amount|billed|collected|outstanding|balance/.test(c);
  return (
    <div className="grid gap-4 xl:grid-cols-[240px_1fr]">
      <Panel title="Reports">
        <div className="space-y-1">{(meta.data?.reports || []).map((r: Any) => (
          <button key={r.key} onClick={() => setKey(r.key)} className={cn("block w-full rounded-lg px-3 py-2 text-left text-[12.5px] font-semibold", key === r.key ? "bg-lx-selected text-lx-primary" : "text-lx-navy hover:bg-lx-soft")}>{r.title}</button>))}</div>
      </Panel>
      <Panel title={q.data?.title || "Report"} subtitle={`${rows.length} rows`}
        actions={<div className="flex flex-wrap items-center gap-2">
          <input type="date" className={inputCls + " h-8 w-36"} value={from} onChange={e => setFrom(e.target.value)} aria-label="From" />
          <input type="date" className={inputCls + " h-8 w-36"} value={to} onChange={e => setTo(e.target.value)} aria-label="To" />
          <select className={inputCls + " h-8 w-32"} value={grade} onChange={e => setGrade(e.target.value)} aria-label="Grade"><option value="">All grades</option>{(meta.data?.grades || []).map((g: Any) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <Button size="sm" variant="outline" icon={Download} disabled={!rows.length} onClick={csv}>CSV</Button>
        </div>}>
        {q.loading && !q.data ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
          <>
            {q.data?.totals && Object.keys(q.data.totals).length > 0 && <div className="mb-3 flex flex-wrap gap-3">{Object.entries(q.data.totals).map(([k, v]) => <div key={k} className="rounded-lg bg-lx-soft px-3 py-1.5 text-[12px]"><span className="text-slate-500">Total {k.replace(/_/g, " ")}</span> <b className="tabular-nums text-lx-navy">{INR(v as number)}</b></div>)}</div>}
            <div className="max-h-[520px] overflow-auto lx-scroll">
              <DataTable rows={rows.slice(0, 500)} rowKey={(_r: Any, i: number) => i} columns={cols.map(c => ({ key: c, label: c.replace(/_/g, " "), render: (r: Any) => money(c) && typeof r[c] === "number" ? <span className="tabular-nums">{INR(r[c])}</span> : <span className={c === "message" ? "line-clamp-2 text-[11.5px]" : ""}>{r[c] ?? "—"}</span> }))}
                empty={<EmptyState title="No rows for these filters" icon={FileText} />} />
            </div>
            {rows.length > 500 && <div className="mt-2 text-[11.5px] text-slate-500">Showing 500 of {rows.length}; the CSV has all rows.</div>}
          </>
        )}
      </Panel>
    </div>
  );
}

