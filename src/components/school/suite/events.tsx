"use client";
import { CUR } from "@/lib/school/locale";
// M5 Events & Projects (Volume 2 §13) — event register with budgets, participants
// and consent, expenses (income posts per event, expenses above ₹50,000 need
// approval), one-click Event P&L and settlements.
import * as React from "react";
import { PartyPopper, Plus, Printer, Scale, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/school/api";
import { printFromUrl } from "@/lib/school/print";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState,
} from "./kit";

export function EventsModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Event & Project Accounts" icon={PartyPopper}
      description="Plan, fund, run and close events and trips with their own budget and result — every event carries the ledger dimension."
      tabs={[
        { key: "overview", label: "Overview" }, { key: "projects", label: "Events" }, { key: "participants", label: "Participants" }, { key: "expenses", label: "Income & Expenses" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <EventsOverview />}
      {tab === "projects" && <ProjectsRegister />}
      {tab === "participants" && <ParticipantsTab />}
      {tab === "expenses" && <ExpensesRegister />}
      {tab === "reports" && <ReportsTab module="events" />}
      {tab === "audit" && <AuditTab module="events" />}
      {tab === "docs" && <DocsTab module="events" />}
    </ModuleShell>
  );
}

function EventsOverview() {
  const { data, loading, reload } = useApi<any>("/api/suite/v2/events/overview", []);
  if (loading) return <LoadingSkeleton rows={5} />;
  const settle = async (id: number) => {
    if (!window.confirm("Settle this event? Income and expenses are verified and the event is marked completed.")) return;
    try {
      const r = await api(`/api/suite/v2/events/${id}/settle`, { method: "POST", body: JSON.stringify({ notes: "Settled from the Events module" }) });
      toastS(`Settled — income ${INR(r.income)}, expense ${INR(r.expense)}, result ${INR(r.result)}`);
      reload();
    } catch (e: any) { toastS(e.message || "Settle failed"); }
  };
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Events in planning", value: data?.kpis?.planning ?? "—", icon: <PartyPopper className="h-5 w-5" /> },
        { label: "Live net result (all events)", value: INR(data?.kpis?.live_result), tone: (data?.kpis?.live_result || 0) >= 0 ? "green" : "red", sub: "Income − expenses, posted to the ledger" },
        { label: "Consent pending", value: (data?.events || []).reduce((s: number, e: any) => s + (e.consent_pending || 0), 0), tone: "orange", sub: "Reminders queued" },
        { label: "Events completed", value: (data?.events || []).filter((e: any) => e.status === "completed").length, tone: "navy" },
      ]} />
      <Panel title="Event P&L — one click" subtitle="Live income vs expense per event, printed as a one-page statement">
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead><tr className="border-b border-[#D8E0EF] text-left text-[10.5px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-2">Event</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Budget</th><th className="px-3 py-2 text-right">Income</th><th className="px-3 py-2 text-right">Expense</th><th className="px-3 py-2 text-right">Result</th><th className="px-3 py-2 text-right">Actions</th>
            </tr></thead>
            <tbody>
              {(data?.events || []).map((e: any) => (
                <tr key={e.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2"><span className="font-medium text-lx-navy">{e.name}</span><span className="block text-[10.5px] text-slate-400">{e.code} · {dmy(e.start_date)} · {e.participants} participants</span></td>
                  <td className="px-3 py-2"><StatusChip status={e.status} /></td>
                  <td className="px-3 py-2 tabular-nums text-slate-600">{INR(e.budget)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{INR(e.income)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-orange-700">{INR(e.expense)}</td>
                  <td className={`px-3 py-2 text-right font-bold tabular-nums ${e.result >= 0 ? "text-emerald-700" : "text-red-600"}`}>{INR(e.result)}</td>
                  <td className="px-3 py-2 text-right">
                    <span className="inline-flex gap-1.5">
                      <button title="Print Event P&L" aria-label="Print event P and L" onClick={() => printFromUrl(`/api/suite/v2/events/${e.id}/pl/print`, `${e.name} — P&L`)}
                        className="rounded-lg border border-lx-border p-1.5 text-slate-400 hover:border-[#B9C8EA] hover:text-lx-navy"><Printer className="h-3.5 w-3.5" /></button>
                      {e.status !== "completed" && e.status !== "cancelled" && (
                        <button title="Settle & close" aria-label="Settle event" onClick={() => settle(e.id)}
                          className="rounded-lg border border-lx-border p-1.5 text-slate-400 hover:border-emerald-300 hover:text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /></button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function ProjectsRegister() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "events/projects",
      searchPlaceholder: "Search code, name, coordinator…",
      filters: [
        { key: "status", label: "statuses", options: [{ value: "planning", label: "Planning" }, { value: "confirmed", label: "Confirmed" }, { value: "completed", label: "Completed" }, { value: "cancelled", label: "Cancelled" }] },
        { key: "kind", label: "kinds", options: [{ value: "cultural", label: "Cultural" }, { value: "sports", label: "Sports" }, { value: "trip", label: "Trip" }, { value: "academic", label: "Academic" }, { value: "community", label: "Community" }] },
      ],
      columns: [
        { key: "code", label: "Code", render: r => <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{r.code}</span> },
        { key: "name", label: "Event" },
        { key: "kind", label: "Kind", render: r => <Chip>{r.kind}</Chip> },
        { key: "start_date", label: "Dates", render: r => `${dmy(r.start_date)} – ${dmy(r.end_date)}` },
        { key: "budget", label: "Budget", render: r => <b className="tabular-nums text-lx-navy">{INR(r.budget)}</b> },
        { key: "coordinator", label: "Coordinator" },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
      ],
      rowTitle: r => `${r.code} — ${r.name}`,
      rowChips: r => <><Chip>{r.kind}</Chip><StatusChip status={r.status} /></>,
      summaryFields: r => [
        ["Code", r.code], ["Event", r.name], ["Kind", r.kind], ["Dates", `${dmy(r.start_date)} – ${dmy(r.end_date)}`],
        ["Budget", INR(r.budget)], ["Coordinator", r.coordinator], ["Status", r.status],
        ["Income (posted)", INR(r.income)], ["Expense (posted)", INR(r.expense)], ["Result", INR(r.result)],
      ],
      printPath: r => `/api/suite/v2/events/${r.id}/pl/print`,
      detailTabs: r => [
        {
          key: "pl", label: "P&L & participants", content: (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {[["Income", INR(r.income), "text-emerald-700"], ["Expense", INR(r.expense), "text-orange-700"], ["Result", INR(r.result), r.result >= 0 ? "text-emerald-700" : "text-red-600"]].map(([k2, v, tone]) => (
                  <div key={k2 as string} className="rounded-lg border border-lx-border px-3 py-2 text-center">
                    <div className="text-[10px] font-bold uppercase text-slate-400">{k2}</div>
                    <div className={`text-[14px] font-bold ${tone}`}>{v}</div>
                  </div>
                ))}
              </div>
              <Panel title="Participants & consent">
                {(r.participants || []).length ? (
                  <table className="w-full text-[12px]">
                    <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Participant</th><th>Grade</th><th className="text-right">Fee</th><th>Paid</th><th>Consent</th></tr></thead>
                    <tbody>{r.participants.map((p: any, i: number) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0">
                        <td className="py-1.5 font-medium text-lx-navy">{p.participant_name}</td><td>{p.grade || "—"}</td>
                        <td className="text-right tabular-nums">{INR(p.fee)}</td>
                        <td>{p.paid ? <Chip status="posted">Paid</Chip> : <Chip status="watch">Due</Chip>}</td>
                        <td><StatusChip status={p.consent_status === "received" ? "Received" : "Pending"} /></td>
                      </tr>))}</tbody>
                  </table>
                ) : <p className="text-[12px] text-slate-400">No participants enrolled yet.</p>}
              </Panel>
              {r.settlement && <Banner tone="success" title="Settled">Income {INR(r.settlement.total_income)} · expense {INR(r.settlement.total_expense)} · result {INR(r.settlement.result)} — closed by {r.settlement.closed_by}.</Banner>}
            </div>
          ),
        },
      ],
      cancel: { label: "Cancel event", reasonHint: "e.g. Postponed by the district administration" },
      create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>New event</Button>,
    }} />
      <EventCreateModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function EventCreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = React.useState({ name: "", kind: "academic", start_date: new Date().toISOString().slice(0, 10), end_date: "", budget: "", coordinator: "" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/events/projects", { method: "POST", body: JSON.stringify({ ...f, budget: Number(f.budget || 0), end_date: f.end_date || f.start_date }) });
      toastS(`Event ${r.code} created — record fees as income lines in the Income & Expenses tab`);
      onClose();
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New event or project">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" required className="sm:col-span-2"><input className={inputCls} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="e.g. Inter-school Debate Cup" /></Field>
        <Field label="Kind">
          <Select value={f.kind} onChange={v => setF({ ...f, kind: v })} options={[
            { value: "academic", label: "Academic" }, { value: "cultural", label: "Cultural" }, { value: "sports", label: "Sports" }, { value: "trip", label: "Trip" }, { value: "community", label: "Community" }]} />
        </Field>
        <Field label={`Budget (${CUR()})`}><input className={inputCls} value={f.budget} onChange={e => setF({ ...f, budget: e.target.value })} placeholder="e.g. 75000" /></Field>
        <Field label="Start date" required><input type="date" className={inputCls} value={f.start_date} onChange={e => setF({ ...f, start_date: e.target.value })} /></Field>
        <Field label="End date"><input type="date" className={inputCls} value={f.end_date} onChange={e => setF({ ...f, end_date: e.target.value })} /></Field>
        <Field label="Coordinator"><input className={inputCls} value={f.coordinator} onChange={e => setF({ ...f, coordinator: e.target.value })} placeholder="e.g. Meera Krishnan" /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={PartyPopper} loading={busy} disabled={!f.name} onClick={submit}>Create event</Button>
      </div>
    </Modal>
  );
}

function ExpensesRegister() {
  const [open, setOpen] = React.useState(false);
  const [events, setEvents] = React.useState<any[]>([]);
  React.useEffect(() => { api<any>("/api/suite/v2/events/overview").then(r => setEvents(r.events || [])).catch(() => { }); }, []);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "events/expenses",
        searchPlaceholder: "Search description, event…",
        filters: [{ key: "kind", label: "kinds", options: [{ value: "income", label: "Income (fees)" }, { value: "expense", label: "Expense" }] }],
        columns: [
          { key: "event", label: "Event", render: r => <span className="text-[12px] font-medium text-lx-navy">{r.event}</span> },
          { key: "description", label: "Description" },
          { key: "kind", label: "Kind", render: r => r.kind === "income" ? <Chip status="posted">Income</Chip> : <Chip status="watch">Expense</Chip> },
          { key: "spend_date", label: "Date", render: r => dmy(r.spend_date) },
          { key: "amount", label: "Amount", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
          { key: "voucher_no", label: "Voucher", render: r => r.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.voucher_no}</span> : <span className="text-[11.5px] text-amber-600">{r.status === "pending" ? "awaiting approval" : "—"}</span> },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "pending" ? "Pending" : r.status === "posted" ? "Posted" : "Posted"} /> },
        ],
        rowTitle: r => `${r.description} — ${r.code}`,
        rowChips: r => <>{r.kind === "income" ? <Chip status="posted">Income</Chip> : <Chip status="watch">Expense</Chip>}<Chip>{r.code}</Chip></>,
        summaryFields: r => [["Event", `${r.event} (${r.code})`], ["Description", r.description], ["Kind", r.kind], ["Date", dmy(r.spend_date)], ["Amount", INR(r.amount)], ["Voucher", r.voucher_no || "—"], ["Status", r.status]],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Record income / expense</Button>,
      }} />
      <EventExpenseModal open={open} onClose={() => setOpen(false)} events={events} />
    </>
  );
}

function EventExpenseModal({ open, onClose, events }: { open: boolean; onClose: () => void; events: any[] }) {
  const [f, setF] = React.useState({ event_id: "", description: "", amount: "", kind: "expense" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/events/expenses", { method: "POST", body: JSON.stringify({ ...f, event_id: Number(f.event_id), amount: Number(f.amount) }) });
      toastS(r.approval ? `Saved — approval requested (${r.approval})` : `Saved${r.voucher_no ? ` — voucher ${r.voucher_no} posted` : ""}`);
      onClose(); setF({ event_id: "", description: "", amount: "", kind: "expense" });
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Record event income or expense">
      <Banner tone="blue">Participant fees post as event income; expenses above {CUR()}50,000 go to the universal approvals inbox first.</Banner>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Event" required className="sm:col-span-2">
          <Select value={f.event_id} onChange={v => setF({ ...f, event_id: v })} placeholder="Select event"
            options={events.filter((e: any) => e.status !== "cancelled").map((e: any) => ({ value: String(e.id), label: `${e.code} — ${e.name}` }))} />
        </Field>
        <Field label="Kind" required>
          <Select value={f.kind} onChange={v => setF({ ...f, kind: v })} options={[
            { value: "income", label: "Income (participant fee)" }, { value: "expense", label: "Expense / advance" }]} />
        </Field>
        <Field label={`Amount (${CUR()})`} required><input className={inputCls} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} placeholder="e.g. 4500" /></Field>
        <Field label="Description" required className="sm:col-span-2"><input className={inputCls} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} placeholder="e.g. KSRTC bus hire (2 buses)" /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={Scale} loading={busy} disabled={!f.event_id || !f.description || !f.amount} onClick={submit}>Save</Button>
      </div>
    </Modal>
  );
}

/* ==== §13 M5 addition: Participants register with consent tracking ==== */
function ParticipantsTab() {
  const [open, setOpen] = React.useState(false);
  const [events, setEvents] = React.useState<any[]>([]);
  const [nonce, setNonce] = React.useState(0);
  React.useEffect(() => { api<any>("/api/suite/v2/events/projects?limit=50").then((r) => setEvents(r.rows || [])).catch(() => { }); }, []);
  const consentBtn = (r: any) => (
    <div className="flex justify-end gap-1">
      {[["received", "Received"], ["declined", "Declined"], ["pending", "Remind"]].map(([value, label]) => (
        <button key={value} type="button" aria-label={`Consent ${label} for ${r.participant_name}`}
          onClick={(e) => { e.stopPropagation(); api(`/api/suite/v2/events/participants/${r.id}/consent`, { method: "POST", body: JSON.stringify({ status: value }) }).then(() => { toastS(value === "received" ? `Consent recorded for ${r.participant_name}` : value === "declined" ? `Consent declined for ${r.participant_name}` : `${r.participant_name} marked for reminder`); setNonce(n => n + 1); }).catch((err: any) => toastS(err.message || "Could not update")); }}
          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${r.consent_status === value && value !== "pending" ? (value === "received" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-red-300 bg-red-50 text-red-700") : "border-lx-border bg-white text-slate-500 hover:bg-slate-50"}`}>{label}</button>
      ))}
    </div>
  );
  return (
    <>
      <SuiteRegister key={nonce} cfg={{
        entity: "events/participants",
        searchPlaceholder: "Search participant, event, grade…",
        filters: [
          { key: "consent", label: "consent states", options: [{ value: "pending", label: "Pending" }, { value: "received", label: "Received" }, { value: "declined", label: "Declined" }] },
          { key: "paid", label: "payment", options: [{ value: "1", label: "Paid" }, { value: "0", label: "Unpaid" }] },
        ],
        columns: [
          { key: "participant_name", label: "Participant", render: r => <span className="font-semibold text-lx-navy">{r.participant_name}</span> },
          { key: "event", label: "Event" },
          { key: "grade", label: "Grade", render: r => r.grade || "—" },
          { key: "fee", label: "Fee", render: r => <span className="tabular-nums">{INR(r.fee)}</span> },
          { key: "paid", label: "Paid", render: r => r.paid ? <Chip status="paid">Paid</Chip> : <Chip status="overdue">Due</Chip> },
          { key: "consent_status", label: "Consent", render: r => <StatusChip status={r.consent_status === "received" ? "Active" : r.consent_status === "declined" ? "Closed" : "Pending"} /> },
          { key: "act", label: "", className: "text-right", render: consentBtn },
        ],
        rowTitle: r => `${r.participant_name} — ${r.event}`,
        rowChips: r => <>{r.paid ? <Chip status="paid">Paid</Chip> : <Chip status="overdue">Fee due</Chip>}<Chip>{r.consent_status}</Chip></>,
        summaryFields: r => [
          ["Participant", r.participant_name], ["Event", r.event], ["Grade", r.grade || "—"],
          ["Fee", INR(r.fee)], ["Paid", r.paid ? "Yes" : "No"], ["Consent", r.consent_status],
          ["Coordinator", r.coordinator || "—"], ["Event dates", r.start_date ? `${dmy(r.start_date)} → ${r.end_date ? dmy(r.end_date) : "—"}` : "—"],
        ],
        detailTabs: r => [
          {
            key: "consent", label: "Consent & reminders", content: (
              <div className="space-y-2">
                <Banner tone={r.consent_status === "received" ? "success" : r.consent_status === "declined" ? "warn" : "info"} title={`Consent: ${r.consent_status}`}>
                  {r.consent_status === "received" ? "Parent consent is on file — the participant may join the event." : r.consent_status === "declined" ? "The parent declined — the participant is excluded and any collected fee follows the refund flow." : "Consent is pending — reminders go out with the event notifications until a parent responds."}
                </Banner>
                <p className="text-[11.5px] text-slate-400">Consent forms live in the Document Vault (§13 M5: "Consent via Vault"); this register tracks the response. Every change is audited.</p>
              </div>
            ),
          },
        ],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Participant</Button>,
      }} />
      <ParticipantsCreateModal open={open} onClose={() => setOpen(false)} events={events} />
    </>
  );
}

function ParticipantsCreateModal({ open, onClose, events }: { open: boolean; onClose: () => void; events: any[] }) {
  const [f, setF] = React.useState({ event_id: "", participant_name: "", fee: "", grade: "", consent_status: "pending", paid: false });
  const [busy, setBusy] = React.useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Add participant">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Event" required>
          <Select value={f.event_id} onChange={(v) => setF({ ...f, event_id: v })} placeholder="Select event" options={events.map((e) => ({ value: String(e.id), label: `${e.code || e.name} — ${e.name}` }))} />
        </Field>
        <Field label="Participant name" required><input className={inputCls} value={f.participant_name} onChange={(e) => setF({ ...f, participant_name: e.target.value })} placeholder="Student or staff name" /></Field>
        <Field label={`Fee (${CUR()})`}><input className={inputCls} inputMode="numeric" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} placeholder="e.g. 750" /></Field>
        <Field label="Grade"><input className={inputCls} value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })} placeholder="e.g. Grade 8" /></Field>
        <Field label="Consent">
          <Select value={f.consent_status} onChange={(v) => setF({ ...f, consent_status: v })} options={[
            { value: "pending", label: "Pending — reminder will go out" }, { value: "received", label: "Received" }, { value: "declined", label: "Declined" }]} />
        </Field>
        <Field label="Fee collected">
          <Select value={f.paid ? "1" : "0"} onChange={(v) => setF({ ...f, paid: v === "1" })} options={[{ value: "0", label: "Not yet" }, { value: "1", label: "Collected" }]} />
        </Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={Plus} loading={busy} disabled={!f.event_id || !f.participant_name} onClick={async () => {
          setBusy(true);
          try {
            await api("/api/suite/v2/events/participants", { method: "POST", body: JSON.stringify({ event_id: Number(f.event_id), participant_name: f.participant_name, fee: Number(f.fee) || 0, grade: f.grade || undefined, consent_status: f.consent_status, paid: f.paid }) });
            toastS("Participant added to the event");
            onClose();
            setF({ ...f, participant_name: "", fee: "", grade: "" });
          } catch (e: any) { toastS(e.message || "Could not save"); }
          finally { setBusy(false); }
        }}>Add participant</Button>
      </div>
    </Modal>
  );
}
