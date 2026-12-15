"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Student Fee Account — one component used by the Student 360 fees tab, Parent
// Accounts and Fee Management. Every action writes to the same invoices /
// payments / ledger, so the change shows up in every screen at once.
import * as React from "react";
import { Plus, Percent, CalendarClock, Send, FileText, Printer, Receipt, ChevronDown, ChevronRight, Ban, SplitSquareHorizontal, Users, Pencil, AlertTriangle, CheckCircle2, Clock, Wallet, Undo2, Loader2 } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { api, INR } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { Panel, Button, Modal, Field, inputCls, Banner, EmptyState, LoadingSkeleton, ErrorState, StatusChip, TabBar, useApi } from "../shared";
import { DocPage, DocPreview, DocLetterhead, DocSignatures, DocFooter, amountInWords } from "../doc-preview";

type Any = any;
const MODES = ["Cash", "UPI", "Card", "Cheque", "NEFT", "Bank Transfer", "Online"];
const KIND_STYLE: Record<string, string> = {
  charge: "text-lx-navy", late_fee: "text-amber-700", discount: "text-emerald-700", waiver: "text-emerald-700", late_fee_waiver: "text-emerald-700",
};
const KIND_LABEL: Record<string, string> = { charge: "Charge", late_fee: "Late fee", discount: "Discount", waiver: "Waiver", late_fee_waiver: "Late fee waived" };
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

export function StudentFeeAccount({ id, compact, onChanged }: { id: number; compact?: boolean; onChanged?: () => void }) {
  const q = useApi<Any>(`/api/fee-account/student/${id}`, [id]);
  const [tab, setTab] = React.useState("invoices");
  const [dlg, setDlg] = React.useState<{ k: string; inv?: Any; pay?: Any; preset?: string } | null>(null);
  const [doc, setDoc] = React.useState<{ title: string; pages: React.ReactNode[] } | null>(null);
  const [open, setOpen] = React.useState<Record<number, boolean>>({});
  const d = q.data;
  const reload = () => { q.reload(); onChanged?.(); };
  if (q.loading && !d) return <LoadingSkeleton rows={4} />;
  if (q.error && !d) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!d) return null;
  const t = d.totals, can = d.can || {};
  const openInv = d.invoices.filter((i: Any) => i.balance > 0.009 && i.status !== "Cancelled");
  const famDue = d.family.reduce((s: number, f: Any) => s + (f.due || 0), 0);
  const pending = d.proposals.filter((p: Any) => p.status === "Pending");

  const statementDoc = () => setDoc({ title: `Statement of account — ${d.student.name}`, pages: [<StatementDoc key="s" d={d} />] });
  const invoiceDoc = (inv: Any) => setDoc({ title: `Invoice ${inv.invoice_no}`, pages: [<InvoiceDoc key="i" d={d} inv={inv} />] });
  const receiptDoc = (inv: Any, p: Any) => setDoc({ title: `Receipt ${p.receipt_no}`, pages: [<ReceiptDoc key="r" d={d} inv={inv} p={p} />] });

  return (
    <div className="space-y-4">
      {/* account summary */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-2 divide-x divide-y divide-slate-100 sm:grid-cols-5 sm:divide-y-0">
          {[
            ["Billed", INR(t.billed), "All invoices incl. adjustments", "text-lx-navy"],
            ["Paid", INR(t.paid), `${d.invoices.reduce((s: number, i: Any) => s + i.payments.filter((p: Any) => p.status === "Success").length, 0)} receipts`, "text-emerald-700"],
            ["Balance due", INR(t.due), d.next_due ? `Next due ${d.next_due.due_date}` : t.due > 0 ? "Past due" : "Nothing due", t.due > 0 ? "text-amber-700" : "text-emerald-700"],
            ["Overdue", INR(t.overdue), t.overdue > 0 ? `${d.invoices.filter((i: Any) => i.overdue_days > 0).length} invoice(s) late` : "On time", t.overdue > 0 ? "text-red-600" : "text-slate-500"],
            ["Pays on time", d.behaviour.paid_on_time != null ? `${d.behaviour.paid_on_time}%` : "—", d.behaviour.invoices_paid ? `of ${d.behaviour.invoices_paid} paid invoices` : "No history yet", "text-lx-primary"],
          ].map(([k, v, s, c]) => (
            <div key={k} className="px-4 py-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</div>
              <div className={cn("mt-0.5 text-[19px] font-bold tracking-tight", c)}>{v}</div>
              <div className="text-[11px] text-slate-500">{s}</div>
            </div>
          ))}
        </div>
        {can.edit && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5">
            <Button size="sm" icon={IndianRupee} onClick={() => setDlg({ k: "pay" })} disabled={!openInv.length}>Collect payment</Button>
            <Button size="sm" variant="outline" icon={Plus} onClick={() => setDlg({ k: "charge" })}>Add charge / invoice</Button>
            <Button size="sm" variant="outline" icon={Percent} onClick={() => setDlg({ k: "adjust", inv: openInv[0], preset: "discount" })} disabled={!openInv.length}>Discount or waiver</Button>
            <Button size="sm" variant="outline" icon={SplitSquareHorizontal} onClick={() => setDlg({ k: "plan", inv: openInv[0] })} disabled={!openInv.length}>Instalment plan</Button>
            <Button size="sm" variant="outline" icon={Send} onClick={() => setDlg({ k: "remind" })} disabled={!openInv.length}>Send reminder</Button>
            <Button size="sm" variant="ghost" icon={Printer} onClick={statementDoc}>Statement</Button>
          </div>
        )}
      </section>

      {pending.length > 0 && (
        <Banner tone="warn" title={`${pending.length} change(s) waiting for approval`}>
          {pending.map((p: Any) => `${p.kind} ${CUR()}${Math.round(p.amount).toLocaleString(NLOC())} (${p.created_by})`).join(" · ")} — the Principal or School Admin approves these in Fee Management → Approvals.
        </Banner>
      )}

      {d.family.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2 text-[12px]">
          <Users className="h-4 w-4 text-lx-primary" />
          <span className="font-semibold text-lx-navy">Family account</span>
          {d.family.map((f: Any) => (
            <span key={f.id} className={cn("rounded-full border px-2 py-0.5", f.id === d.student.id ? "border-lx-primary bg-white font-semibold text-lx-primary" : "border-slate-200 bg-white text-slate-600")}>
              {f.name} · {f.grade}{f.section ? "-" + f.section : ""} · <b className={f.due > 0 ? "text-amber-700" : "text-emerald-700"}>{INR(f.due)}</b>
            </span>
          ))}
          <span className="ml-auto text-slate-500">Family due <b className="text-lx-navy">{INR(famDue)}</b></span>
          {can.collect && famDue > 0 && <Button size="sm" variant="soft" onClick={() => setDlg({ k: "pay", preset: "family" })}>Collect for family</Button>}
        </div>
      )}

      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "invoices", label: "Invoices", count: d.invoices.length },
        { key: "statement", label: "Statement of account" },
        { key: "history", label: "Plans, reminders & approvals", count: d.plans.length + d.reminders.length + d.proposals.length },
      ]} />

      {tab === "invoices" && (
        d.invoices.length === 0 ? <EmptyState icon={FileText} title="No invoices yet" description="Raise one with “Add charge / invoice”, or generate term invoices in Fee Management." /> :
        <div className="space-y-2.5">
          {d.invoices.map((inv: Any) => {
            const isOpen = open[inv.id] ?? (inv.balance > 0 && !compact);
            const active = inv.balance > 0.009 && inv.status !== "Cancelled";
            return (
              <div key={inv.id} className={cn("rounded-xl border bg-white", inv.overdue_days > 0 ? "border-red-200" : "border-lx-border")}>
                <button type="button" onClick={() => setOpen(o => ({ ...o, [inv.id]: !isOpen }))} aria-expanded={isOpen}
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2.5 text-left">
                  {isOpen ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                  <span className="font-mono text-[12px] font-semibold text-lx-primary">{inv.invoice_no}</span>
                  <span className="text-[13px] font-semibold text-lx-navy">{inv.term}</span>
                  <StatusChip status={inv.status} />
                  {inv.overdue_days > 0 && <span className="text-[11px] font-semibold text-red-600">{inv.overdue_days} days overdue</span>}
                  <span className="ml-auto flex items-center gap-4 text-[12px]">
                    <span className="text-slate-500">Due <b className="text-lx-navy">{inv.due_date || "—"}</b></span>
                    <span className="text-slate-500">Net <b className="text-lx-navy">{INR(inv.net_amount)}</b></span>
                    <span className="text-slate-500">Paid <b className="text-emerald-700">{INR(inv.paid_amount)}</b></span>
                    <span className="text-slate-500">Balance <b className={active ? "text-amber-700" : "text-lx-navy"}>{INR(inv.balance)}</b></span>
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-slate-100 px-3.5 pb-3 pt-2.5">
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div>
                        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">What was billed</div>
                        <table className="w-full text-[12.5px]"><tbody>
                          {inv.lines.map((l: Any, k: number) => <tr key={k} className="border-b border-slate-50"><td className="py-1 text-lx-ink">{l.head}</td><td className="py-1 text-right font-medium">{INR(l.amount)}</td></tr>)}
                          {inv.adjustments.map((a: Any) => (
                            <tr key={"a" + a.id} className="border-b border-slate-50">
                              <td className={cn("py-1", KIND_STYLE[a.kind])}>
                                <span className="mr-1 rounded bg-slate-100 px-1 text-[10px] font-semibold uppercase text-slate-500">{KIND_LABEL[a.kind] || a.kind}</span>{a.label}
                                {a.reason && <span className="block text-[11px] text-slate-400">{a.reason} · {a.created_by} · {String(a.created_at).slice(0, 10)}</span>}
                              </td>
                              <td className={cn("py-1 text-right font-medium", a.amount < 0 ? "text-emerald-700" : "")}>{a.amount < 0 ? "− " : "+ "}{INR(Math.abs(a.amount))}</td>
                            </tr>
                          ))}
                          <tr><td className="pt-1.5 font-bold text-lx-navy">Net payable</td><td className="pt-1.5 text-right font-bold text-lx-navy">{INR(inv.net_amount)}</td></tr>
                        </tbody></table>
                      </div>
                      <div>
                        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Payments</div>
                        {inv.payments.length === 0 ? <div className="text-[12px] text-slate-400">No payments yet</div> : (
                          <ul className="space-y-1.5">
                            {inv.payments.map((p: Any) => (
                              <li key={p.id} className={cn("flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px]", p.status === "Success" ? "border-emerald-100 bg-emerald-50/40" : "border-slate-200 bg-slate-50 line-through decoration-slate-400")}>
                                <Receipt className="h-3.5 w-3.5 text-emerald-600" />
                                <span className="font-mono font-semibold">{p.receipt_no}</span>
                                <span>{p.mode}{p.reference ? ` · ${p.reference}` : ""}</span>
                                <span className="text-slate-500">{String(p.paid_at).slice(0, 10)}{p.collected_by_name ? ` · ${p.collected_by_name}` : ""}</span>
                                <b className="ml-auto">{INR(p.amount)}</b>
                                {p.status === "Success" ? <>
                                  <button className="text-lx-primary hover:underline" onClick={() => receiptDoc(inv, p)}>Receipt</button>
                                  {can.edit && <button className="text-red-600 hover:underline" onClick={() => setDlg({ k: "cancel", pay: p })}>Cancel</button>}
                                </> : <span className="no-underline text-[11px] text-red-600" style={{ textDecoration: "none" }}>Cancelled: {p.cancelled_reason}</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                        {inv.notes && <div className="mt-2 text-[11.5px] text-slate-500">Note: {inv.notes}</div>}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {can.edit && active && <Button size="sm" icon={IndianRupee} onClick={() => setDlg({ k: "pay", inv })}>Collect</Button>}
                      {can.edit && inv.status !== "Cancelled" && <Button size="sm" variant="outline" icon={Plus} onClick={() => setDlg({ k: "adjust", inv, preset: "charge" })}>Add charge</Button>}
                      {can.edit && active && <Button size="sm" variant="outline" icon={Percent} onClick={() => setDlg({ k: "adjust", inv, preset: "discount" })}>Discount / waiver</Button>}
                      {can.edit && active && <Button size="sm" variant="outline" icon={CalendarClock} onClick={() => setDlg({ k: "due", inv })}>Change due date</Button>}
                      {can.edit && active && <Button size="sm" variant="outline" icon={SplitSquareHorizontal} onClick={() => setDlg({ k: "plan", inv })}>Instalments</Button>}
                      <Button size="sm" variant="ghost" icon={FileText} onClick={() => invoiceDoc(inv)}>Preview invoice</Button>
                      {can.approve && inv.paid_amount <= 0 && inv.status !== "Cancelled" && <Button size="sm" variant="dangerOutline" icon={Ban} onClick={() => setDlg({ k: "cancelInv", inv })}>Cancel invoice</Button>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === "statement" && (
        <Panel title="Statement of account" subtitle="Every charge, adjustment and payment in order — running balance on the right"
          actions={<Button size="sm" variant="outline" icon={Printer} onClick={statementDoc}>Print / PDF</Button>}>
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead><tr className="border-b border-slate-200 text-left text-[10.5px] uppercase tracking-wide text-slate-400">
                <th className="py-2 pr-3">Date</th><th className="pr-3">Reference</th><th className="pr-3">Particulars</th><th className="pr-3 text-right">Debit</th><th className="pr-3 text-right">Credit</th><th className="text-right">Balance</th>
              </tr></thead>
              <tbody>
                {d.statement.map((e: Any, k: number) => (
                  <tr key={k} className="border-b border-slate-50">
                    <td className="py-1.5 pr-3 text-slate-500">{e.date}</td>
                    <td className="pr-3 font-mono text-[11.5px]">{e.ref}</td>
                    <td className="pr-3"><span className={cn("mr-1 rounded px-1 text-[10px] font-semibold uppercase", e.kind === "payment" ? "bg-emerald-50 text-emerald-700" : e.kind === "invoice" ? "bg-indigo-50 text-lx-primary" : "bg-slate-100 text-slate-500")}>{(KIND_LABEL[e.kind] || e.kind).replace("_", " ")}</span>{e.text}</td>
                    <td className="pr-3 text-right">{e.debit ? INR(e.debit) : ""}</td>
                    <td className="pr-3 text-right text-emerald-700">{e.credit ? INR(e.credit) : ""}</td>
                    <td className="text-right font-semibold text-lx-navy">{INR(e.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === "history" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Instalment plans">
            {d.plans.length === 0 ? <div className="text-[12px] text-slate-400">No plans</div> : d.plans.map((p: Any) => (
              <div key={p.id} className="mb-2 rounded-lg border border-slate-100 p-2 text-[12px]">
                <div className="flex justify-between"><b>{p.term}</b><StatusChip status={p.status} /></div>
                {p.instalments.map((x: Any, k: number) => <div key={k} className="flex justify-between text-slate-600"><span>#{k + 1} · {x.due_date}</span><span>{INR(x.amount)}</span></div>)}
                <div className="mt-1 text-[11px] text-slate-400">by {p.created_by} · {String(p.created_at).slice(0, 10)}</div>
              </div>
            ))}
          </Panel>
          <Panel title="Reminders sent">
            {d.reminders.length === 0 ? <div className="text-[12px] text-slate-400">None yet</div> : d.reminders.map((r: Any) => (
              <div key={r.id} className="mb-1.5 border-b border-slate-50 pb-1.5 text-[12px]">
                <div className="flex justify-between"><span className="font-medium">{r.channel}</span><span className="text-slate-400">{String(r.sent_at).slice(0, 16)}</span></div>
                {r.message && <div className="text-[11.5px] text-slate-500">{r.message}</div>}
              </div>
            ))}
          </Panel>
          <Panel title="Approvals">
            {d.proposals.length === 0 ? <div className="text-[12px] text-slate-400">None</div> : d.proposals.map((p: Any) => (
              <div key={p.id} className="mb-1.5 border-b border-slate-50 pb-1.5 text-[12px]">
                <div className="flex justify-between"><b>{p.kind}</b><StatusChip status={p.status} /></div>
                <div className="text-slate-500">{INR(p.amount)} · {p.reason}</div>
                <div className="text-[11px] text-slate-400">{p.created_by}{p.decided_by ? ` → ${p.decided_by}: ${p.decision_note}` : ""}</div>
              </div>
            ))}
          </Panel>
        </div>
      )}

      {dlg?.k === "pay" && <PayDialog d={d} inv={dlg.inv} family={dlg.preset === "family"} onClose={() => setDlg(null)} onDone={(r) => { reload(); if (r?.receipt) receiptDocFromResult(r); }} />}
      {dlg?.k === "adjust" && <AdjustDialog d={d} inv={dlg.inv} preset={dlg.preset} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.k === "charge" && <ChargeDialog d={d} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.k === "due" && <DueDialog inv={dlg.inv} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.k === "plan" && <PlanDialog d={d} inv={dlg.inv} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.k === "remind" && <RemindDialog d={d} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.k === "cancel" && <ReasonDialog title={`Cancel receipt ${dlg.pay.receipt_no}`} hint="The amount goes back onto the invoice and a reversal posts to the ledger." placeholder="e.g. Cheque bounced, wrong student" confirm="Cancel receipt"
        onClose={() => setDlg(null)} onSubmit={(reason) => api(`/api/fee-account/payments/${dlg.pay.id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }).then(reload)} />}
      {dlg?.k === "cancelInv" && <ReasonDialog title={`Cancel invoice ${dlg.inv.invoice_no}`} hint="Only invoices with no payments can be cancelled." placeholder="e.g. Raised twice, student left before term" confirm="Cancel invoice"
        onClose={() => setDlg(null)} onSubmit={(reason) => api(`/api/fee-account/invoices/${dlg.inv.id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }).then(reload)} />}
      <DocPreview open={!!doc} onClose={() => setDoc(null)} title={doc?.title || ""} pages={doc?.pages || []} />
    </div>
  );

  function receiptDocFromResult(r: Any) {
    // after a payment, offer the receipt straight away
    setTimeout(() => api<Any>(`/api/fee-account/student/${id}`).then(fresh => {
      for (const inv of fresh.invoices) { const p = inv.payments.find((x: Any) => x.receipt_no === r.receipt); if (p) { setDoc({ title: `Receipt ${p.receipt_no}`, pages: [<ReceiptDoc key="r" d={fresh} inv={inv} p={p} />] }); return; } }
    }).catch(() => {}), 50);
  }
}

/* ---------------- dialogs ---------------- */
function useSubmit() {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const go = async (fn: () => Promise<any>) => { setBusy(true); setErr(""); try { const r = await fn(); setBusy(false); return r ?? true; } catch (e: Any) { setErr(e?.message || "Something went wrong"); setBusy(false); return null; } };
  return { busy, err, go, setErr };
}
function Footer({ onClose, busy, label, onClick, disabled }: { onClose: () => void; busy: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return <><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={onClick} disabled={busy || disabled} icon={busy ? Loader2 : undefined}>{busy ? "Saving…" : label}</Button></>;
}

function PayDialog({ d, inv, family, onClose, onDone }: { d: Any; inv?: Any; family?: boolean; onClose: () => void; onDone: (r?: Any) => void }) {
  const open = d.invoices.filter((i: Any) => i.balance > 0.009 && i.status !== "Cancelled");
  const [target, setTarget] = React.useState<string>(inv ? String(inv.id) : "auto");
  const due = family ? d.family.reduce((s: number, f: Any) => s + (f.due || 0), 0) : target === "auto" ? d.totals.due : open.find((i: Any) => String(i.id) === target)?.balance || 0;
  const [amount, setAmount] = React.useState(String(Math.round(due * 100) / 100));
  const [mode, setMode] = React.useState("Cash");
  const [ref, setRef] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const s = useSubmit();
  React.useEffect(() => { setAmount(String(Math.round(due * 100) / 100)); }, [target]); // eslint-disable-line
  const submit = async () => {
    const body = JSON.stringify({ amount: Number(amount), mode, reference: ref, remarks, family });
    const r = await s.go(() => target === "auto" || family ? api<Any>(`/api/fee-account/student/${d.student.id}/pay`, { method: "POST", body }) : api<Any>(`/api/fee-account/invoices/${target}/pay`, { method: "POST", body }));
    if (r) {
      const rc = r.receipt_no || r.receipts?.[0]?.receipt_no;
      toast({ title: "Payment recorded", description: `${INR(Number(amount))} · ${r.receipts ? r.receipts.length + " receipt(s)" : rc}. Fee Management, the ledger and the parent's account are updated.` });
      onDone({ receipt: rc }); onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title={family ? "Collect for the whole family" : "Collect payment"} eyebrow={`${d.student.name} · ${d.student.grade}${d.student.section ? "-" + d.student.section : ""}`}
      footer={<Footer onClose={onClose} busy={s.busy} label={`Record ${INR(Number(amount) || 0)}`} onClick={submit} disabled={!(Number(amount) > 0)} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        {!family && <Field label="Apply to">
          <select className={inputCls} value={target} onChange={e => setTarget(e.target.value)}>
            <option value="auto">Oldest dues first ({INR(d.totals.due)})</option>
            {open.map((i: Any) => <option key={i.id} value={i.id}>{i.invoice_no} · {i.term} · {INR(i.balance)}</option>)}
          </select>
        </Field>}
        <Field label={`Amount (${CUR()})`} required hint={`Up to ${INR(due)}`}><input className={inputCls} type="number" min={1} value={amount} onChange={e => setAmount(e.target.value)} /></Field>
        <Field label="Mode" required><select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>{MODES.map(m => <option key={m}>{m}</option>)}</select></Field>
        <Field label={mode === "Cheque" ? "Cheque number" : mode === "Cash" ? "Reference (optional)" : "Transaction / UTR reference"} required={!["Cash", "Online"].includes(mode)}>
          <input className={inputCls} value={ref} onChange={e => setRef(e.target.value)} placeholder={mode === "UPI" ? "UPI ref no." : ""} />
        </Field>
        <div className="sm:col-span-2"><Field label="Remarks"><input className={inputCls} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Paid by father at the counter" /></Field></div>
      </div>
      {family && <div className="mt-2 text-[12px] text-slate-500">Split across {d.family.map((f: Any) => f.name).join(", ")} — oldest dues first.</div>}
      {s.err && <div className="mt-3"><Banner tone="danger">{s.err}</Banner></div>}
    </Modal>
  );
}

function AdjustDialog({ d, inv, preset, onClose, onDone }: { d: Any; inv?: Any; preset?: string; onClose: () => void; onDone: () => void }) {
  const invs = d.invoices.filter((i: Any) => i.status !== "Cancelled");
  const [invId, setInvId] = React.useState(String(inv?.id || invs[0]?.id || ""));
  const [kind, setKind] = React.useState(preset === "charge" ? "charge" : "discount");
  const [head, setHead] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [mode, setMode] = React.useState<"amount" | "percent">("amount");
  const [val, setVal] = React.useState("");
  const [reason, setReason] = React.useState("");
  const s = useSubmit();
  const cur = invs.find((i: Any) => String(i.id) === invId);
  const amount = mode === "percent" && cur ? Math.round((cur.base || cur.net_amount) * (Number(val) || 0)) / 100 : Number(val) || 0;
  const reduces = kind !== "charge" && kind !== "late_fee";
  const limit = d.settings?.auto_approve_limit ?? 2000;
  const needsApproval = reduces && !d.can?.approve && amount > limit;
  const submit = async () => {
    const r = await s.go(() => api<Any>(`/api/fee-account/invoices/${invId}/adjust`, { method: "POST", body: JSON.stringify({ kind, head_id: head || undefined, label: label || undefined, amount, reason }) }));
    if (r) { toast({ title: r.status === "pending_approval" ? "Sent for approval" : "Applied", description: r.message || "The invoice, statement, Fee Management and the ledger are updated." }); onDone(); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title={kind === "charge" ? "Add a charge" : "Discount, waiver or late-fee waiver"} eyebrow={d.student.name}
      footer={<Footer onClose={onClose} busy={s.busy} label={needsApproval ? "Send for approval" : kind === "charge" ? `Add ${INR(amount)}` : `Reduce by ${INR(amount)}`} onClick={submit} disabled={!(amount > 0) || reason.trim().length < 4} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Invoice"><select className={inputCls} value={invId} onChange={e => setInvId(e.target.value)}>{invs.map((i: Any) => <option key={i.id} value={i.id}>{i.invoice_no} · {i.term} · bal {INR(i.balance)}</option>)}</select></Field>
        <Field label="Type">
          <select className={inputCls} value={kind} onChange={e => setKind(e.target.value)}>
            <option value="charge">Add a charge</option><option value="discount">Discount</option><option value="waiver">Waiver (write-off)</option><option value="late_fee_waiver">Waive late fee</option><option value="late_fee">Add late fee</option>
          </select>
        </Field>
        <Field label="Fee head"><select className={inputCls} value={head} onChange={e => setHead(e.target.value)}><option value="">—</option>{d.heads.map((h: Any) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field>
        <Field label="Label on the invoice"><input className={inputCls} value={label} onChange={e => setLabel(e.target.value)} placeholder={kind === "charge" ? "e.g. Annual day costume" : "e.g. Sibling discount 10%"} /></Field>
        <Field label={mode === "percent" ? "Percent of the invoice" : `Amount (${CUR()})`} required hint={mode === "percent" && cur ? `= ${INR(amount)}` : undefined}>
          <div className="flex gap-1.5">
            <input className={inputCls} type="number" min={0} value={val} onChange={e => setVal(e.target.value)} />
            {reduces && <select className={cn(inputCls, "w-20")} value={mode} onChange={e => setMode(e.target.value as Any)} aria-label="Amount or percent"><option value="amount">{CUR()}</option><option value="percent">%</option></select>}
          </div>
        </Field>
        <Field label="Reason" required hint="Shown on the statement and the audit trail"><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Second child in school" /></Field>
      </div>
      {needsApproval && <div className="mt-3"><Banner tone="warn">Above your {CUR()}{limit.toLocaleString(NLOC())} limit — this goes to the Principal / School Admin for approval before it changes the invoice.</Banner></div>}
      {s.err && <div className="mt-3"><Banner tone="danger">{s.err}</Banner></div>}
    </Modal>
  );
}

function ChargeDialog({ d, onClose, onDone }: { d: Any; onClose: () => void; onDone: () => void }) {
  const [items, setItems] = React.useState<{ head_id: string; label: string; amount: string }[]>([{ head_id: "", label: "", amount: "" }]);
  const [term, setTerm] = React.useState("Ad-hoc");
  const [due, setDue] = React.useState(new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10));
  const [notes, setNotes] = React.useState("");
  const s = useSubmit();
  const total = items.reduce((t, i) => t + (Number(i.amount) || 0), 0);
  const submit = async () => {
    const r = await s.go(() => api<Any>(`/api/fee-account/student/${d.student.id}/invoice`, { method: "POST", body: JSON.stringify({ term, due_date: due, notes, items: items.map(i => ({ head_id: i.head_id || null, label: i.label, amount: Number(i.amount) })) }) }));
    if (r) { toast({ title: `Invoice ${r.invoice.invoice_no} raised`, description: `${INR(total)} — visible to the parent and in Fee Management.` }); onDone(); onClose(); }
  };
  return (
    <Modal open wide onClose={onClose} title="New invoice / one-off charge" eyebrow={d.student.name}
      footer={<Footer onClose={onClose} busy={s.busy} label={`Raise ${INR(total)}`} onClick={submit} disabled={!(total > 0)} />}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Title"><input className={inputCls} value={term} onChange={e => setTerm(e.target.value)} placeholder="e.g. Educational trip" /></Field>
        <Field label="Due date"><input className={inputCls} type="date" value={due} onChange={e => setDue(e.target.value)} /></Field>
        <Field label="Note"><input className={inputCls} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      </div>
      <div className="mt-3 space-y-2">
        {items.map((it, k) => (
          <div key={k} className="grid grid-cols-[1fr_1.4fr_0.8fr_auto] gap-2">
            <select className={inputCls} value={it.head_id} aria-label="Fee head" onChange={e => setItems(x => x.map((y, j) => j === k ? { ...y, head_id: e.target.value } : y))}><option value="">Fee head…</option>{d.heads.map((h: Any) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
            <input className={inputCls} placeholder="Description" aria-label="Description" value={it.label} onChange={e => setItems(x => x.map((y, j) => j === k ? { ...y, label: e.target.value } : y))} />
            <input className={inputCls} type="number" placeholder={CUR()} aria-label="Amount" value={it.amount} onChange={e => setItems(x => x.map((y, j) => j === k ? { ...y, amount: e.target.value } : y))} />
            <Button variant="ghost" size="sm" onClick={() => setItems(x => x.filter((_, j) => j !== k))} disabled={items.length === 1} aria-label="Remove item">✕</Button>
          </div>
        ))}
        <Button size="sm" variant="soft" icon={Plus} onClick={() => setItems(x => [...x, { head_id: "", label: "", amount: "" }])}>Add item</Button>
      </div>
      {s.err && <div className="mt-3"><Banner tone="danger">{s.err}</Banner></div>}
    </Modal>
  );
}

function DueDialog({ inv, onClose, onDone }: { inv: Any; onClose: () => void; onDone: () => void }) {
  const [due, setDue] = React.useState(inv.due_date || today());
  const [reason, setReason] = React.useState("");
  const s = useSubmit();
  const submit = async () => {
    const r = await s.go(() => api(`/api/fee-account/invoices/${inv.id}`, { method: "PATCH", body: JSON.stringify({ due_date: due, reason }) }));
    if (r) { toast({ title: "Due date changed", description: `${inv.invoice_no} is now due ${due}. Reminders and late fees follow the new date.` }); onDone(); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title={`Change due date — ${inv.invoice_no}`} footer={<Footer onClose={onClose} busy={s.busy} label="Save" onClick={submit} disabled={reason.trim().length < 4} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="New due date" required><input className={inputCls} type="date" value={due} onChange={e => setDue(e.target.value)} /></Field>
        <Field label="Reason" required><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="Parent asked for time till salary day" /></Field>
      </div>
      {s.err && <div className="mt-3"><Banner tone="danger">{s.err}</Banner></div>}
    </Modal>
  );
}

function PlanDialog({ d, inv, onClose, onDone }: { d: Any; inv: Any; onClose: () => void; onDone: () => void }) {
  const open = d.invoices.filter((i: Any) => i.balance > 0.009 && i.status !== "Cancelled");
  const [invId, setInvId] = React.useState(String(inv?.id || open[0]?.id));
  const cur = open.find((i: Any) => String(i.id) === invId) || open[0];
  const build = (n: number) => {
    const bal = cur?.balance || 0, each = Math.floor(bal / n);
    return Array.from({ length: n }, (_, k) => { const dt = new Date(); dt.setDate(10); dt.setMonth(dt.getMonth() + k + 1); return { due_date: dt.toISOString().slice(0, 10), amount: String(k === n - 1 ? Math.round((bal - each * (n - 1)) * 100) / 100 : each) }; });
  };
  const [n, setN] = React.useState(3);
  const [parts, setParts] = React.useState(build(3));
  React.useEffect(() => { setParts(build(n)); }, [n, invId]); // eslint-disable-line
  const s = useSubmit();
  const sum = parts.reduce((t, p) => t + (Number(p.amount) || 0), 0);
  const submit = async () => {
    const r = await s.go(() => api(`/api/fee-account/student/${d.student.id}/instalments`, { method: "POST", body: JSON.stringify({ invoice_id: Number(invId), instalments: parts.map(p => ({ due_date: p.due_date, amount: Number(p.amount) })) }) }));
    if (r) { toast({ title: "Instalment plan saved", description: "Reminders follow the instalment dates." }); onDone(); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title="Split into instalments" eyebrow={d.student.name}
      footer={<Footer onClose={onClose} busy={s.busy} label="Save plan" onClick={submit} disabled={Math.abs(sum - (cur?.balance || 0)) > 1} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Invoice"><select className={inputCls} value={invId} onChange={e => setInvId(e.target.value)}>{open.map((i: Any) => <option key={i.id} value={i.id}>{i.invoice_no} · {INR(i.balance)}</option>)}</select></Field>
        <Field label="Number of instalments"><select className={inputCls} value={n} onChange={e => setN(Number(e.target.value))}>{[2, 3, 4, 6].map(x => <option key={x}>{x}</option>)}</select></Field>
      </div>
      <div className="mt-3 space-y-1.5">
        {parts.map((p, k) => (
          <div key={k} className="grid grid-cols-[2rem_1fr_1fr] items-center gap-2 text-[12.5px]">
            <span className="font-semibold text-slate-500">#{k + 1}</span>
            <input className={inputCls} type="date" value={p.due_date} aria-label={`Instalment ${k + 1} date`} onChange={e => setParts(x => x.map((y, j) => j === k ? { ...y, due_date: e.target.value } : y))} />
            <input className={inputCls} type="number" value={p.amount} aria-label={`Instalment ${k + 1} amount`} onChange={e => setParts(x => x.map((y, j) => j === k ? { ...y, amount: e.target.value } : y))} />
          </div>
        ))}
        <div className={cn("text-right text-[12px]", Math.abs(sum - (cur?.balance || 0)) > 1 ? "text-red-600" : "text-slate-500")}>Total {INR(sum)} of {INR(cur?.balance || 0)}</div>
      </div>
      {s.err && <div className="mt-3"><Banner tone="danger">{s.err}</Banner></div>}
    </Modal>
  );
}

function RemindDialog({ d, onClose, onDone }: { d: Any; onClose: () => void; onDone: () => void }) {
  const [channel, setChannel] = React.useState("WhatsApp");
  const [msg, setMsg] = React.useState("Dear {guardian}, {student}'s fee of {balance} ({term}) is due on {due_date}. Pay online: {link}");
  const s = useSubmit();
  const first = d.invoices.find((i: Any) => i.balance > 0.009);
  const preview = msg.replace("{guardian}", d.student.guardian || "Parent").replace("{student}", d.student.name).replace("{balance}", INR(first?.balance)).replace("{term}", first?.term || "").replace("{due_date}", first?.due_date || "").replace("{link}", `pay.learnx.school/i/${first?.invoice_no}`);
  const submit = async () => {
    const r = await s.go(() => api<Any>(`/api/fee-account/student/${d.student.id}/remind`, { method: "POST", body: JSON.stringify({ channel, message: msg }) }));
    if (r) { toast({ title: "Reminder sent", description: `${r.sent} invoice(s) · ${channel} to ${d.student.phone || "the guardian"}` }); onDone(); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title="Send a fee reminder" eyebrow={`${d.student.guardian || "Guardian"} · ${d.student.phone || ""}`} footer={<Footer onClose={onClose} busy={s.busy} label="Send" onClick={submit} />}>
      <div className="grid gap-3">
        <Field label="Channel"><select className={inputCls} value={channel} onChange={e => setChannel(e.target.value)}>{["WhatsApp", "SMS", "Email", "SMS+WhatsApp", "Email+WhatsApp"].map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Message" hint="{guardian} {student} {balance} {term} {due_date} {link} are filled in for you"><textarea className={cn(inputCls, "h-24 py-2")} value={msg} onChange={e => setMsg(e.target.value)} /></Field>
        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900"><b className="block text-[10.5px] uppercase tracking-wide text-emerald-700">Preview</b>{preview}</div>
      </div>
      {s.err && <div className="mt-3"><Banner tone="danger">{s.err}</Banner></div>}
    </Modal>
  );
}

export function ReasonDialog({ title, hint, placeholder, confirm, onClose, onSubmit }: { title: string; hint?: string; placeholder?: string; confirm: string; onClose: () => void; onSubmit: (reason: string) => Promise<any> }) {
  const [reason, setReason] = React.useState("");
  const s = useSubmit();
  return (
    <Modal open onClose={onClose} title={title}
      footer={<><Button variant="outline" onClick={onClose}>Back</Button><Button variant="danger" disabled={s.busy || reason.trim().length < 5} onClick={async () => { const r = await s.go(() => onSubmit(reason)); if (r) { toast({ title: "Done", description: title }); onClose(); } }}>{s.busy ? "Working…" : confirm}</Button></>}>
      <Field label="Reason" required hint={hint}><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder={placeholder} autoFocus /></Field>
      {s.err && <div className="mt-3"><Banner tone="danger">{s.err}</Banner></div>}
    </Modal>
  );
}

/* ---------------- printable documents ---------------- */
function StudentBlock({ d }: { d: Any }) {
  const s = d.student;
  return (
    <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg border border-slate-200 px-4 py-3 text-[12px]">
      <div><span className="text-slate-500">Student:</span> <b>{s.name}</b></div>
      <div><span className="text-slate-500">Admission no:</span> <b>{s.admission_no}</b></div>
      <div><span className="text-slate-500">Class:</span> <b>{s.grade}{s.section ? " - " + s.section : ""}</b></div>
      <div><span className="text-slate-500">Guardian:</span> <b>{s.guardian || "—"}</b> {s.phone ? `· ${s.phone}` : ""}</div>
    </div>
  );
}
function InvoiceDoc({ d, inv }: { d: Any; inv: Any }) {
  return (
    <DocPage>
      <DocLetterhead docTitle="FEE INVOICE" docMeta={[inv.invoice_no, `Issued ${inv.issue_date || ""}`, `Due ${inv.due_date || ""}`]} />
      <StudentBlock d={d} />
      <table className="w-full border-collapse text-[12px]">
        <thead><tr className="bg-slate-100 text-left"><th className="border border-slate-200 px-2 py-1.5">#</th><th className="border border-slate-200 px-2">Particulars</th><th className="border border-slate-200 px-2 text-right">Amount ({CUR()})</th></tr></thead>
        <tbody>
          {inv.lines.map((l: Any, k: number) => <tr key={k}><td className="border border-slate-200 px-2 py-1">{k + 1}</td><td className="border border-slate-200 px-2">{l.head}</td><td className="border border-slate-200 px-2 text-right">{INR(l.amount)}</td></tr>)}
          {inv.adjustments.map((a: Any, k: number) => <tr key={"a" + k}><td className="border border-slate-200 px-2 py-1">{inv.lines.length + k + 1}</td><td className="border border-slate-200 px-2">{a.label}{a.reason ? ` (${a.reason})` : ""}</td><td className="border border-slate-200 px-2 text-right">{a.amount < 0 ? "−" : ""}{INR(Math.abs(a.amount))}</td></tr>)}
          <tr className="font-bold"><td className="border border-slate-200 px-2 py-1.5" colSpan={2}>Net payable</td><td className="border border-slate-200 px-2 text-right">{INR(inv.net_amount)}</td></tr>
          <tr><td className="border border-slate-200 px-2 py-1" colSpan={2}>Paid so far</td><td className="border border-slate-200 px-2 text-right">{INR(inv.paid_amount)}</td></tr>
          <tr className="font-bold"><td className="border border-slate-200 px-2 py-1.5" colSpan={2}>Balance due</td><td className="border border-slate-200 px-2 text-right">{INR(inv.balance)}</td></tr>
        </tbody>
      </table>
      <p className="mt-2 text-[11.5px] text-slate-600">Amount in words: <b>{amountInWords(inv.balance)}</b></p>
      <p className="mt-1 text-[11.5px] text-slate-600">Pay online: pay.learnx.school/i/{inv.invoice_no} · UPI / card / net banking. A late fee applies after the due date as per school policy.</p>
      <DocSignatures slots={[{ label: "Accounts", sub: "Prepared by" }, { label: "Principal", sub: "Approved by" }]} />
      <DocFooter note="Computer-generated invoice." />
    </DocPage>
  );
}
function ReceiptDoc({ d, inv, p }: { d: Any; inv: Any; p: Any }) {
  return (
    <DocPage>
      <DocLetterhead docTitle="FEE RECEIPT" docMeta={[p.receipt_no, String(p.paid_at).slice(0, 10), p.mode]} />
      <StudentBlock d={d} />
      <table className="w-full border-collapse text-[12px]"><tbody>
        {[["Against invoice", `${inv.invoice_no} · ${inv.term}`], ["Mode", `${p.mode}${p.reference ? " · " + p.reference : ""}`], ["Amount received", INR(p.amount)], ["Balance on invoice after this", INR(inv.balance)], ["Received by", p.collected_by_name || "Online / gateway"]]
          .map(([k, v]) => <tr key={k}><td className="w-1/3 border border-slate-200 bg-slate-50 px-2 py-1.5 text-slate-600">{k}</td><td className="border border-slate-200 px-2 font-semibold">{v}</td></tr>)}
      </tbody></table>
      <p className="mt-2 text-[12px]">Received with thanks a sum of <b>{amountInWords(p.amount)}</b>.</p>
      <DocSignatures slots={[{ label: "Cashier", sub: "Received by" }, { label: "Parent / Guardian", sub: "Paid by" }]} />
      <DocFooter note="Computer-generated receipt. Verify at the accounts office with the receipt number." />
    </DocPage>
  );
}
function StatementDoc({ d }: { d: Any }) {
  const rows = [...d.statement].reverse();
  return (
    <DocPage>
      <DocLetterhead docTitle="STATEMENT OF ACCOUNT" docMeta={[`As on ${today()}`]} />
      <StudentBlock d={d} />
      <table className="w-full border-collapse text-[11.5px]">
        <thead><tr className="bg-slate-100 text-left">{["Date", "Reference", "Particulars", "Debit", "Credit", "Balance"].map(h => <th key={h} className={cn("border border-slate-200 px-2 py-1.5", ["Debit", "Credit", "Balance"].includes(h) && "text-right")}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((e: Any, k: number) => <tr key={k}>
            <td className="border border-slate-200 px-2 py-1">{e.date}</td><td className="border border-slate-200 px-2">{e.ref}</td><td className="border border-slate-200 px-2">{e.text}</td>
            <td className="border border-slate-200 px-2 text-right">{e.debit ? INR(e.debit) : ""}</td><td className="border border-slate-200 px-2 text-right">{e.credit ? INR(e.credit) : ""}</td><td className="border border-slate-200 px-2 text-right font-semibold">{INR(e.balance)}</td>
          </tr>)}
          <tr className="font-bold"><td className="border border-slate-200 px-2 py-1.5" colSpan={5}>Balance due</td><td className="border border-slate-200 px-2 text-right">{INR(d.totals.due)}</td></tr>
        </tbody>
      </table>
      <DocSignatures slots={[{ label: "Accounts Officer" }]} />
      <DocFooter />
    </DocPage>
  );
}

/* compact search → account (used by Fee Management "Student accounts" and Parent Accounts) */
export function FeeAccountFinder({ initialId }: { initialId?: number }) {
  const [q, setQ] = React.useState("");
  const [sel, setSel] = React.useState<number | null>(initialId || null);
  const res = useApi<Any>(q.trim().length >= 2 ? `/api/fee-account/search?q=${encodeURIComponent(q.trim())}` : null, [q]);
  return (
    <div className="space-y-4">
      <Panel title="Find a student's fee account" subtitle="Name, admission number, parent's name, phone or invoice number">
        <input className={inputCls} value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Aarav, SOHS2026…, 98765…, INV-2026-…" aria-label="Search fee accounts" autoFocus />
        {q.trim().length >= 2 && (
          <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-slate-100">
            {res.loading && !res.data ? <div className="p-3 text-[12px] text-slate-400">Searching…</div> :
              (res.data?.results || []).length === 0 ? <div className="p-3 text-[12px] text-slate-400">No match</div> :
              res.data.results.map((r: Any) => (
                <button key={r.id} onClick={() => { setSel(r.id); setQ(""); }} className={cn("flex w-full items-center gap-3 border-b border-slate-50 px-3 py-2 text-left text-[12.5px] hover:bg-lx-soft", sel === r.id && "bg-lx-selected")}>
                  <span className="font-semibold text-lx-navy">{r.name}</span>
                  <span className="text-slate-500">{r.admission_no} · {r.grade}{r.section ? "-" + r.section : ""}</span>
                  <span className="text-slate-400">{r.guardian} {r.phone}</span>
                  <b className={cn("ml-auto", r.due > 0 ? "text-amber-700" : "text-emerald-700")}>{INR(r.due)}</b>
                </button>
              ))}
          </div>
        )}
      </Panel>
      {sel ? <StudentFeeAccount key={sel} id={sel} /> : <EmptyState icon={Wallet} title="Search above to open an account" description="See every invoice, payment and adjustment — and change anything from here." />}
    </div>
  );
}
