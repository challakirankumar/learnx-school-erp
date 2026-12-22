"use client";
// Finance Approvals — every finance decision waiting on someone, in one inbox.
import * as React from "react";
import { CheckCircle2, XCircle, ExternalLink, Inbox, Wallet, HandCoins, Users, Clock } from "lucide-react";
import { api, INR } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { Hero, Panel, Button, Modal, Field, inputCls, EmptyState, ErrorState, LoadingSkeleton, Banner, KpiCard, useApi, EmbeddedContext } from "../shared";

const KIND_LABEL: Record<string, string> = {
  payout: "Payout request", reimbursement: "Reimbursement claim", fee_proposal: "Fee adjustment",
  concession: "Concession", fee_refund: "Fee refund", payroll: "Payroll run",
};
const FILTERS = [
  { key: "", label: "All" }, { key: "Spend", label: "Payouts & claims" }, { key: "Fees", label: "Fees" }, { key: "Payroll", label: "Payroll" },
];

export function FinanceApprovalsView({ initialGroup }: { initialGroup?: string } = {}) {
  const n = useApp((s) => s.navigate);
  const q = useApi<any>("/api/finance/approvals");
  const [group, setGroup] = React.useState(initialGroup || "");
  // Inside the Approvals section the section tabs already filter by request type.
  const embedded = React.useContext(EmbeddedContext);
  const [decide, setDecide] = React.useState<{ item: any; approve: boolean } | null>(null);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const items: any[] = (q.data?.items || []).filter((x: any) => !group || x.group === group);
  const all: any[] = q.data?.items || [];
  const sumOf = (g: string) => all.filter((x) => x.group === g).length;

  const submit = async () => {
    if (!decide) return;
    const { item, approve } = decide;
    if (!approve && note.trim().length < 3) { setErr("Give a reason of at least 3 characters."); return; }
    setBusy(true); setErr("");
    const text = note.trim() || "Approved from the Finance approvals inbox";
    try {
      await api(item.decide.url, { method: "POST", body: JSON.stringify({ decision: approve ? "approve" : "reject", reason: text, note: text, ...(approve ? item.decide.approveBody || {} : {}) }) });
      toast({ title: approve ? "Approved" : "Rejected", description: `${KIND_LABEL[item.kind]} ${item.ref}` });
      setDecide(null); setNote(""); q.reload();
    } catch (e: any) { setErr(e.message || "Could not record the decision"); }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <Hero title="Approvals" icon={Inbox}
        subtitle="Every finance decision waiting on you — payouts, claims, fee adjustments, concessions, refunds and payroll — approve or reject in one place" />
      {q.error && !q.data ? <ErrorState message={q.error} onRetry={q.reload} /> : !q.data ? <LoadingSkeleton rows={6} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard label="Waiting" value={q.data.total} icon={Clock} tone={q.data.total ? "text-red-700 bg-red-50" : undefined} context={INR(q.data.amount) + " in total"} />
            <KpiCard label="Payouts & claims" value={sumOf("Spend")} icon={Wallet} tone="text-amber-700 bg-amber-50" />
            <KpiCard label="Fees" value={sumOf("Fees")} icon={HandCoins} tone="text-emerald-700 bg-emerald-50" />
            <KpiCard label="Payroll" value={sumOf("Payroll")} icon={Users} />
          </div>
          <Panel title="Waiting for a decision" subtitle="Oldest first. Approve or reject here, or open the item in its own screen for full detail."
            actions={embedded ? undefined : <div className="flex flex-wrap gap-1.5">{FILTERS.map((f) => (
              <button key={f.key} onClick={() => setGroup(f.key)} className={cn("rounded-full px-3 py-1 text-[12px] font-semibold", group === f.key ? "bg-lx-primary text-white" : "border border-lx-border bg-white text-lx-navy hover:bg-lx-soft")}>{f.label}</button>
            ))}</div>}>
            {items.length === 0 ? <div className="px-4 pb-4"><EmptyState icon={CheckCircle2} title="Nothing waiting" description="Every finance request has been decided." /></div> : (
              <div className="divide-y divide-[#EEF1F6] px-2 pb-2">
                {items.map((it) => (
                  <div key={`${it.kind}-${it.id}`} className="grid items-center gap-3 px-2 py-3 md:grid-cols-[1fr_130px_auto]">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#EEF1F8] px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#1E2A78]">{KIND_LABEL[it.kind]}</span>
                        <span className="font-mono text-[11.5px] text-[#475569]">{it.ref}</span>
                        {it.age_days != null && <span className={cn("text-[11px]", it.age_days > 7 ? "font-semibold text-red-600" : "text-[#64748B]")}>{it.age_days === 0 ? "today" : `${it.age_days} day${it.age_days > 1 ? "s" : ""} waiting`}</span>}
                      </div>
                      <div className="mt-0.5 truncate text-[13.5px] font-semibold text-lx-navy">{it.title} · {it.party || "—"}</div>
                      <div className="truncate text-[12px] text-[#64748B]">{[it.by && `Requested by ${it.by}`, it.reason].filter(Boolean).join(" · ") || "—"}</div>
                    </div>
                    <div className="text-right text-[15px] font-bold tabular-nums text-lx-navy">{it.amount != null ? INR(it.amount) : "—"}</div>
                    <div className="flex items-center justify-end gap-1.5">
                      <Button size="sm" variant="ghost" icon={ExternalLink} onClick={() => n("finance", it.open.view, it.open.params)}>Open</Button>
                      {it.can_decide ? <>
                        {it.decide.reject && <Button size="sm" variant="dangerOutline" icon={XCircle} onClick={() => { setDecide({ item: it, approve: false }); setNote(""); setErr(""); }}>Reject</Button>}
                        <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => { setDecide({ item: it, approve: true }); setNote(""); setErr(""); }}>Approve</Button>
                      </> : <span className="text-[11.5px] text-[#94A3B8]">Needs {it.decide.roles.join(" / ")}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
      <Modal open={!!decide} onClose={() => setDecide(null)} eyebrow={decide ? KIND_LABEL[decide.item.kind] : ""}
        title={decide ? `${decide.approve ? "Approve" : "Reject"} ${decide.item.ref}` : ""}
        footer={<>
          <Button variant="outline" onClick={() => setDecide(null)}>Cancel</Button>
          <Button variant={decide?.approve ? "primary" : "danger"} disabled={busy} onClick={submit}>{busy ? "Saving…" : decide?.approve ? "Approve" : "Reject"}</Button>
        </>}>
        {decide && (
          <div className="space-y-3">
            {err && <Banner tone="danger">{err}</Banner>}
            <div className="rounded-xl border border-lx-border bg-[#F7F9FC] p-3 text-[13px]">
              <div className="font-semibold text-lx-navy">{decide.item.title}</div>
              <div className="text-[#475569]">{decide.item.party} · <b>{decide.item.amount != null ? INR(decide.item.amount) : "—"}</b></div>
              {decide.item.reason && <div className="mt-1 text-[12px] text-[#64748B]">{decide.item.reason}</div>}
            </div>
            <Field label={decide.approve ? "Note (optional)" : "Reason for rejecting"} required={!decide.approve} hint="Recorded on the audit trail.">
              <textarea className={cn(inputCls, "min-h-[70px] py-2")} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
