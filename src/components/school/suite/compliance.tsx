"use client";
// M7 Compliance & Insurance (Volume 2 §13) — the Never-miss Calendar with the
// escalation ladder, licences, insurance policies and claims, inspections with
// evidence, and reports.
import * as React from "react";
import { CalendarCheck, Plus, ShieldAlert, ArrowUp } from "lucide-react";
import { api } from "@/lib/school/api";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState,
} from "./kit";

export function ComplianceModuleView() {
  const [tab, setTab] = React.useState("calendar");
  return (
    <ModuleShell
      title="Compliance Calendar & Insurance" icon={CalendarCheck}
      description="Never miss a due date, renewal or claim — owner accountability, automatic escalation to the principal and chairman, and evidence in the Vault."
      tabs={[
        { key: "calendar", label: "Never-miss Calendar" }, { key: "items", label: "Compliance Items" },
        { key: "policies", label: "Insurance" }, { key: "claims", label: "Claims" }, { key: "inspections", label: "Inspections" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "calendar" && <NeverMissCalendar />}
      {tab === "items" && <ItemsRegister />}
      {tab === "policies" && <PoliciesRegister />}
      {tab === "claims" && <ClaimsRegister />}
      {tab === "inspections" && <InspectionsRegister />}
      {tab === "reports" && <ReportsTab module="compliance" />}
      {tab === "audit" && <AuditTab module="compliance" />}
      {tab === "docs" && <DocsTab module="compliance" />}
    </ModuleShell>
  );
}

function NeverMissCalendar() {
  const { data, loading } = useApi<any>("/api/suite/v2/compliance/overview", []);
  if (loading) return <LoadingSkeleton rows={5} />;
  const items = data?.calendar || [];
  const buckets = [
    { key: "overdue", label: "Overdue", tone: "border-red-200 bg-red-50", chip: "overdue" },
    { key: "30d", label: "Next 30 days", tone: "border-amber-200 bg-amber-50", chip: "watch" },
    { key: "60d", label: "31–60 days", tone: "border-blue-200 bg-blue-50", chip: "upcoming" },
    { key: "90d+", label: "Later", tone: "border-slate-200 bg-slate-50", chip: "stable" },
  ];
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Overdue", value: data?.kpis?.overdue ?? 0, tone: (data?.kpis?.overdue || 0) > 0 ? "red" : "green", icon: <ShieldAlert className="h-5 w-5" /> },
        { label: "Due in 30 days", value: data?.kpis?.due_30 ?? 0, tone: "orange", icon: <CalendarCheck className="h-5 w-5" /> },
        { label: "Compliant", value: data?.kpis?.compliant ?? 0, tone: "green", sub: "Evidence filed" },
        { label: "Active policies", value: data?.kpis?.policies_active ?? 0, tone: "navy" },
      ]} />
      <Banner tone="warn" title="Escalation ladder">{data?.never_miss_note}</Banner>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {buckets.map(b => {
          const rows = items.filter((i: any) => i.bucket === b.key);
          return (
            <Panel key={b.key} title={<span className="flex items-center gap-2">{b.label} <Chip status={b.chip}>{rows.length}</Chip></span>}>
              {rows.length === 0 ? <p className="py-3 text-center text-[12px] text-slate-400">Nothing here</p> : (
                <div className="space-y-2">
                  {rows.map((i: any) => (
                    <div key={i.id} className={`rounded-xl border p-2.5 ${b.tone}`}>
                      <div className="text-[12.5px] font-semibold text-lx-navy">{i.title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{i.authority} · owner {i.owner || "—"}</div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className={`text-[11px] font-bold ${i.days_left < 0 ? "text-red-600" : "text-slate-500"}`}>
                          {i.days_left < 0 ? `${-i.days_left} days overdue` : `due in ${i.days_left} days · ${dmy(i.due_date)}`}
                        </span>
                        {i.escalation_level >= 2 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-red-600 ring-1 ring-red-200">
                            <ArrowUp className="h-2.5 w-2.5" />Escalated
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          );
        })}
      </div>
      <Panel title="Escalation ladder (per item)" subtitle="Owner → Principal → Chairman — automatic, with the board view showing the whole ladder">
        <div className="flex flex-wrap items-center gap-2">
          {(data?.ladder || []).map((l: string, i: number) => (
            <React.Fragment key={l}>
              {i > 0 && <span className="text-slate-300">→</span>}
              <span className="rounded-full border border-lx-border bg-white px-3 py-1 text-[12px] font-semibold text-lx-navy">{l}</span>
            </React.Fragment>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function ItemsRegister() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "compliance/items",
      searchPlaceholder: "Search item, authority, owner…",
      filters: [
        { key: "status", label: "statuses", options: [{ value: "compliant", label: "Compliant" }, { value: "due", label: "Due" }, { value: "overdue", label: "Overdue" }] },
        { key: "kind", label: "kinds", options: [{ value: "licence", label: "Licence" }, { value: "affiliation", label: "Affiliation" }, { value: "permit", label: "Permit" }, { value: "fitness", label: "Fitness" }, { value: "statutory", label: "Statutory" }, { value: "inspection", label: "Inspection" }] },
      ],
      columns: [
        { key: "title", label: "Item" },
        { key: "kind", label: "Kind", render: r => <Chip>{r.kind}</Chip> },
        { key: "authority", label: "Authority" },
        { key: "owner", label: "Owner" },
        { key: "due_date", label: "Due", render: r => dmy(r.due_date) },
        { key: "frequency", label: "Frequency", render: r => <span className="text-[11.5px] text-slate-500">{r.frequency}</span> },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
      ],
      rowTitle: r => r.title,
      rowChips: r => <><Chip>{r.kind}</Chip><StatusChip status={r.status} /></>,
      summaryFields: r => [["Item", r.title], ["Kind", r.kind], ["Authority", r.authority], ["Owner", r.owner], ["Due", dmy(r.due_date)], ["Frequency", r.frequency], ["Last done", r.last_done ? dmy(r.last_done) : "—"], ["Evidence", r.evidence_ref || "—"], ["Status", r.status]],
      detailTabs: r => [
        {
          key: "esc", label: "Escalation", content: (
            <div className="space-y-2">
              <p className="text-[12px] text-slate-500">Reminders escalate automatically if the item stays open past its due date.</p>
              <div className="flex flex-wrap items-center gap-2">
                {((r.escalation && r.escalation.ladder) || ["Owner", "Principal", "Chairman"]).map((l: string, i: number) => (
                  <React.Fragment key={l}>
                    {i > 0 && <span className="text-slate-300">→</span>}
                    <span className="rounded-full border border-lx-border bg-white px-3 py-1 text-[12px] font-semibold text-lx-navy">{l}</span>
                  </React.Fragment>
                ))}
              </div>
              {r.evidence_ref ? <Banner tone="success" title="Evidence on file">{r.evidence_ref}</Banner> : <Banner tone="warn" title="No evidence filed">Upload the certificate to the Document Vault and link it here.</Banner>}
            </div>
          ),
        },
      ],
      create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Add compliance item</Button>,
    }} />
      <ItemCreateModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ItemCreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = React.useState({ title: "", kind: "licence", authority: "", owner: "", due_date: "", frequency: "annual" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/suite/v2/compliance/items", { method: "POST", body: JSON.stringify(f) });
      toastS("Compliance item added — reminders and escalation start immediately");
      onClose(); setF({ title: "", kind: "licence", authority: "", owner: "", due_date: "", frequency: "annual" });
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add compliance item">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title" required className="sm:col-span-2"><input className={inputCls} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="e.g. Fire safety certificate renewal" /></Field>
        <Field label="Kind">
          <Select value={f.kind} onChange={v => setF({ ...f, kind: v })} options={[
            { value: "licence", label: "Licence" }, { value: "affiliation", label: "Affiliation" }, { value: "permit", label: "Permit" },
            { value: "fitness", label: "Vehicle fitness" }, { value: "statutory", label: "Statutory return" }, { value: "inspection", label: "Inspection" }]} />
        </Field>
        <Field label="Frequency">
          <Select value={f.frequency} onChange={v => setF({ ...f, frequency: v })} options={[
            { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "half-yearly", label: "Half-yearly" }, { value: "annual", label: "Annual" }]} />
        </Field>
        <Field label="Authority"><input className={inputCls} value={f.authority} onChange={e => setF({ ...f, authority: e.target.value })} placeholder="e.g. Fire Dept, Bengaluru" /></Field>
        <Field label="Owner"><input className={inputCls} value={f.owner} onChange={e => setF({ ...f, owner: e.target.value })} placeholder="e.g. Facilities Manager" /></Field>
        <Field label="Due date" required><input type="date" className={inputCls} value={f.due_date} onChange={e => setF({ ...f, due_date: e.target.value })} /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={CalendarCheck} loading={busy} disabled={!f.title || !f.due_date} onClick={submit}>Add item</Button>
      </div>
    </Modal>
  );
}

function PoliciesRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "compliance/policies",
      searchPlaceholder: "Search policy no, provider…",
      columns: [
        { key: "policy_no", label: "Policy", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.policy_no}</span> },
        { key: "kind", label: "Cover" },
        { key: "provider", label: "Provider" },
        { key: "premium", label: "Premium", render: r => <b className="tabular-nums text-lx-navy">{INR(r.premium)}</b> },
        { key: "cover", label: "Sum insured", render: r => <span className="tabular-nums text-slate-600">{INR(r.cover)}</span> },
        { key: "end_date", label: "Renewal due", render: r => dmy(r.end_date) },
        { key: "vehicle", label: "Vehicle", render: r => r.vehicle ? <span className="font-mono text-[11px]">{r.vehicle}</span> : "—" },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
      ],
      rowTitle: r => r.policy_no,
      rowChips: r => <><Chip>{r.kind}</Chip><StatusChip status={r.status} /></>,
      summaryFields: r => [["Policy", r.policy_no], ["Cover", r.kind], ["Provider", r.provider], ["Premium", INR(r.premium)], ["Sum insured", INR(r.cover)], ["Period", `${dmy(r.start_date)} – ${dmy(r.end_date)}`], ["Vehicle", r.vehicle || "—"], ["Status", r.status]],
      detailTabs: r => [
        {
          key: "claims", label: "Claims", content: (
            <div className="space-y-2">
              {(r.claims || []).length ? r.claims.map((c: any) => (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                  <span className="min-w-0 truncate"><b className="text-lx-navy">{c.claim_no}</b> · {c.incident}</span>
                  <span className="flex shrink-0 items-center gap-2"><b className="tabular-nums text-lx-navy">{INR(c.amount)}</b><StatusChip status={c.status} /></span>
                </div>)) : <p className="text-[12px] text-slate-400">No claims against this policy.</p>}
            </div>
          ),
        },
      ],
    }} />
  );
}

function ClaimsRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "compliance/claims",
      searchPlaceholder: "Search claim no, incident…",
      filters: [{ key: "status", label: "statuses", options: [{ value: "filed", label: "Filed" }, { value: "approved", label: "Approved" }, { value: "received", label: "Received" }, { value: "rejected", label: "Rejected" }] }],
      columns: [
        { key: "claim_no", label: "Claim", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.claim_no}</span> },
        { key: "policy_no", label: "Policy", render: r => <span className="font-mono text-[11px] text-[#4169C9]">{r.policy_no}</span> },
        { key: "incident", label: "Incident" },
        { key: "claim_date", label: "Date", render: r => dmy(r.claim_date) },
        { key: "amount", label: "Amount", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
        { key: "voucher_no", label: "Voucher", render: r => r.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.voucher_no}</span> : "—" },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
      ],
      rowTitle: r => r.claim_no,
      rowChips: r => <StatusChip status={r.status} />,
      summaryFields: r => [["Claim", r.claim_no], ["Policy", r.policy_no], ["Incident", r.incident], ["Date", dmy(r.claim_date)], ["Amount", INR(r.amount)], ["Voucher", r.voucher_no || "—"], ["Status", r.status]],
    }} />
  );
}

function InspectionsRegister() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "compliance/inspections",
        searchPlaceholder: "Search inspection, inspector…",
        columns: [
          { key: "title", label: "Inspection" },
          { key: "kind", label: "Kind", render: r => <Chip>{r.kind}</Chip> },
          { key: "inspect_date", label: "Date", render: r => dmy(r.inspect_date) },
          { key: "inspect_by", label: "By" },
          { key: "result", label: "Result", render: r => <StatusChip status={r.result === "pass" ? "Approved" : r.result} /> },
          { key: "findings", label: "Findings", render: r => <span className="text-[11.5px] text-slate-500">{r.findings || "—"}</span> },
          { key: "next_due", label: "Next due", render: r => dmy(r.next_due) },
        ],
        rowTitle: r => r.title,
        rowChips: r => <><Chip>{r.kind}</Chip><StatusChip status={r.result === "pass" ? "Approved" : r.result} /></>,
        summaryFields: r => [["Inspection", r.title], ["Kind", r.kind], ["Date", dmy(r.inspect_date)], ["By", r.inspect_by], ["Result", r.result], ["Findings", r.findings || "—"], ["Next due", dmy(r.next_due)]],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Log inspection</Button>,
      }} />
      <InspectionCreateModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function InspectionCreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = React.useState({ title: "", kind: "safety", inspect_date: new Date().toISOString().slice(0, 10), inspect_by: "", result: "pass", findings: "", next_due: "" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/suite/v2/compliance/inspections", { method: "POST", body: JSON.stringify(f) });
      toastS("Inspection logged with findings as evidence");
      onClose(); setF({ ...f, title: "", findings: "" });
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Log inspection">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title" required className="sm:col-span-2"><input className={inputCls} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="e.g. Fire drill & evacuation" /></Field>
        <Field label="Kind">
          <Select value={f.kind} onChange={v => setF({ ...f, kind: v })} options={[{ value: "safety", label: "Safety" }, { value: "fire", label: "Fire" }, { value: "statutory", label: "Statutory" }]} />
        </Field>
        <Field label="Date" required><input type="date" className={inputCls} value={f.inspect_date} onChange={e => setF({ ...f, inspect_date: e.target.value })} /></Field>
        <Field label="Inspected by"><input className={inputCls} value={f.inspect_by} onChange={e => setF({ ...f, inspect_by: e.target.value })} placeholder="e.g. Fire Dept" /></Field>
        <Field label="Result">
          <Select value={f.result} onChange={v => setF({ ...f, result: v })} options={[{ value: "pass", label: "Pass" }, { value: "pass_with_minor", label: "Pass with minors" }, { value: "fail", label: "Fail" }]} />
        </Field>
        <Field label="Findings" className="sm:col-span-2"><textarea className={inputCls} rows={2} value={f.findings} onChange={e => setF({ ...f, findings: e.target.value })} placeholder="e.g. Evacuation 6m 40s — target 8 min" /></Field>
        <Field label="Next due"><input type="date" className={inputCls} value={f.next_due} onChange={e => setF({ ...f, next_due: e.target.value })} /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={CalendarCheck} loading={busy} disabled={!f.title} onClick={submit}>Log inspection</Button>
      </div>
    </Modal>
  );
}
