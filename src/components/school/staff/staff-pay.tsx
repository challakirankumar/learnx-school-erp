"use client";
// Staff "Pay & bank" — everything payroll needs about one person, editable in place:
// salary (CTC) and its monthly breakup, salary revisions (approvers apply them at once,
// others propose), bank account and statutory numbers (PAN, UAN, PF, ESI, tax regime),
// loans and advances (EMI recovered by payroll), one-off pay items for a month
// (bonus, arrears, deductions) and the payslip history. Payroll runs read these
// same tables, so the next computed run reflects every change made here.
import * as React from "react";
import { TrendingUp, Landmark, HandCoins, PlusCircle, Trash2, CheckCircle2, XCircle, Receipt } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { api, INR } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { Panel, Button, Modal, Field, inputCls, EmptyState, StatusChip, Banner, useApi, LoadingSkeleton, ErrorState, DataTable, KpiCard } from "../shared";
import { EditableCard } from "../edit-kit";

type Any = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);

export function StaffPay({ id }: { id: number }) {
  const q = useApi<Any>(`/api/staff/${id}/pay`, [id]);
  const [dlg, setDlg] = React.useState<{ k: string; arg?: any } | null>(null);
  if (q.loading && !q.data) return <LoadingSkeleton rows={5} />;
  if (q.error && !q.data) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data!; const s = d.staff, can = d.can || {};
  const close = () => setDlg(null);
  const done = (t: string) => { setDlg(null); toast({ title: t }); q.reload(); };
  const act = async (fn: () => Promise<any>, t: string) => { try { await fn(); done(t); } catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); } };
  const pending = (d.revisions || []).filter((r: Any) => r.status === "Pending");
  const activeLoans = (d.loans || []).filter((l: Any) => l.status !== "Closed");

  return (
    <div className="space-y-4 lg:col-span-2">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Annual CTC" icon={IndianRupee} value={d.ctc ? INR(d.ctc.annual_ctc) : "Not set"} context={d.ctc ? `${INR(d.ctc.monthly)} a month · from ${d.ctc.effective_from || "—"}` : "Payroll skips staff without a CTC"} />
        <KpiCard label="Earned this year (gross)" icon={TrendingUp} value={INR(d.ytd.gross)} context={`${INR(d.ytd.net)} net · ${INR(d.ytd.deductions)} deducted`} />
        <KpiCard label="Loans outstanding" icon={HandCoins} value={INR(activeLoans.reduce((a: number, l: Any) => a + (l.outstanding || 0), 0))} context={`${activeLoans.length} active · ${INR(activeLoans.filter((l: Any) => l.status === "Active").reduce((a: number, l: Any) => a + (l.emi || 0), 0))} recovered monthly`} />
        <KpiCard label="Bank details" icon={Landmark} value={s.bank_account ? `•••• ${String(s.bank_account).slice(-4)}` : "Missing"} context={s.bank_account ? `${s.bank_name || "Bank"} · ${s.ifsc || "no IFSC"}` : "Salary cannot be released without it"} />
      </div>

      {pending.length > 0 && <Banner tone="warn" title={`Salary revision awaiting approval: ${INR(pending[0].old_ctc)} → ${INR(pending[0].new_ctc)} from ${pending[0].effective_from}`}>
        {can.approve && <div className="mt-2 flex gap-2">
          <Button size="sm" icon={CheckCircle2} onClick={() => act(() => api(`/api/staff/salary-revisions/${pending[0].id}/decision`, { method: "POST", body: JSON.stringify({ decision: "approve" }) }), "Revision approved — new CTC is active")}>Approve</Button>
          <Button size="sm" variant="outline" icon={XCircle} onClick={() => act(() => api(`/api/staff/salary-revisions/${pending[0].id}/decision`, { method: "POST", body: JSON.stringify({ decision: "decline" }) }), "Revision declined")}>Decline</Button>
        </div>}
        {!can.approve && <span>Requested by {pending[0].requested_by || "HR"} — the Principal or School Admin approves it.</span>}
      </Banner>}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Salary structure" subtitle={d.ctc ? `${d.ctc.template || "Custom"}${d.ctc.band ? ` · ${d.ctc.band}` : ""}` : "No active CTC"}
          actions={can.edit && <Button size="sm" variant="outline" icon={TrendingUp} onClick={() => setDlg({ k: "revise" })}>{d.ctc ? "Revise salary" : "Set salary"}</Button>}>
          {d.breakup.length ? (
            <table className="w-full text-[12.5px]"><tbody>
              {d.breakup.map((b: Any) => <tr key={b.code} className="border-b border-lx-border/60"><td className="py-1.5 text-slate-600">{b.label}</td><td className="py-1.5 text-right font-semibold tabular-nums text-lx-navy">{INR(b.amount)}</td></tr>)}
              <tr><td className="pt-2 font-bold text-lx-navy">Monthly gross</td><td className="pt-2 text-right font-bold tabular-nums text-lx-navy">{INR(d.ctc.monthly)}</td></tr>
            </tbody></table>
          ) : <EmptyState title="No salary set" description="Set a CTC so this person is included in payroll." icon={IndianRupee} />}
          {(d.revisions || []).length > 0 && <div className="mt-3 border-t border-lx-border pt-2">
            <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Revision history</div>
            <ul className="space-y-1 text-[11.5px]">{d.revisions.slice(0, 5).map((r: Any) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2"><span className="tabular-nums text-lx-navy">{INR(r.old_ctc)} → <b>{INR(r.new_ctc)}</b></span><span className="text-slate-500">from {r.effective_from}</span><StatusChip status={r.status} /><span className="truncate text-slate-400">{r.note}</span></li>))}</ul>
          </div>}
        </Panel>

        <EditableCard title="Bank & statutory" subtitle="Used for the bank advice, PF/ESI challans and TDS" canEdit={can.adjust} columns={2} values={s}
          onSave={c => api(`/api/staff/${id}/bank`, { method: "PUT", body: JSON.stringify(c) }).then(q.reload)} fields={[
            { key: "bank_name", label: "Bank" }, { key: "bank_branch", label: "Branch" },
            { key: "bank_account", label: "Account number", render: v => v ? `•••• ${String(v).slice(-4)}` : "—" }, { key: "ifsc", label: "IFSC", placeholder: "SBIN0001234" },
            { key: "pan", label: "PAN", placeholder: "ABCDE1234F" }, { key: "uan", label: "UAN (12 digits)" },
            { key: "pf_no", label: "PF number" }, { key: "esi_no", label: "ESI number" },
            { key: "tax_regime", label: "Tax regime", type: "select", options: [{ value: "New", label: "New regime" }, { value: "Old", label: "Old regime" }] },
          ]} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Loans & advances" subtitle="EMI is recovered automatically in each payroll run"
          actions={can.adjust && <Button size="sm" variant="outline" icon={PlusCircle} onClick={() => setDlg({ k: "loan" })}>New loan / advance</Button>}>
          <DataTable rows={d.loans} rowKey={(r: Any) => r.id} columns={[
            { key: "kind", label: "Item", render: (r: Any) => <span><b className="text-lx-navy">{r.kind}</b>{r.note && <span className="block text-[11px] text-slate-400">{r.note}</span>}</span> },
            { key: "principal", label: "Amount", render: (r: Any) => INR(r.principal) },
            { key: "outstanding", label: "Outstanding", render: (r: Any) => <b className={r.outstanding > 0 ? "text-amber-700" : "text-emerald-700"}>{INR(r.outstanding)}</b> },
            { key: "emi", label: "EMI", render: (r: Any) => INR(r.emi) },
            { key: "status", label: "Status", render: (r: Any) => <StatusChip status={r.status} /> },
            { key: "act", label: "", render: (r: Any) => can.adjust && r.status !== "Closed" ? <Button size="sm" variant="ghost" onClick={() => setDlg({ k: "loanEdit", arg: r })}>Manage</Button> : null },
          ]} empty={<EmptyState title="No loans or advances" icon={HandCoins} />} />
        </Panel>

        <Panel title="One-off pay items" subtitle={`Bonus, arrears, incentives or deductions · next open month ${d.next_period}`}
          actions={can.adjust && <Button size="sm" variant="outline" icon={PlusCircle} onClick={() => setDlg({ k: "adj" })}>Add item</Button>}>
          <DataTable rows={d.adjustments} rowKey={(r: Any) => r.id} columns={[
            { key: "period", label: "Month" },
            { key: "label", label: "Item", render: (r: Any) => <span><b className="text-lx-navy">{r.label}</b>{r.reason && <span className="block text-[11px] text-slate-400">{r.reason}</span>}</span> },
            { key: "amount", label: "Amount", render: (r: Any) => <b className={r.kind === "earning" ? "text-emerald-700" : "text-red-600"}>{r.kind === "earning" ? "+" : "−"}{INR(r.amount)}</b> },
            { key: "act", label: "", render: (r: Any) => can.adjust && r.period >= d.next_period ? <Button size="sm" variant="ghost" icon={Trash2} onClick={() => act(() => api(`/api/staff/pay-adjustments/${r.id}`, { method: "DELETE" }), "Item removed")}>Remove</Button> : null },
          ]} empty={<EmptyState title="No one-off items" icon={Receipt} />} />
        </Panel>
      </div>

      <Panel title="Payslips" subtitle="Last 18 months">
        <DataTable rows={d.payslips} rowKey={(r: Any) => r.id} columns={[
          { key: "period", label: "Month" }, { key: "days_paid", label: "Days paid", render: (r: Any) => <span>{r.days_paid ?? "—"}{r.lop_days ? <span className="ml-1 text-[11px] text-red-600">({r.lop_days} LOP)</span> : null}</span> },
          { key: "gross", label: "Gross", render: (r: Any) => INR(r.gross) }, { key: "deductions", label: "Deductions", render: (r: Any) => INR(r.deductions) },
          { key: "net", label: "Net pay", render: (r: Any) => <b className="text-lx-navy">{INR(r.net)}</b> },
          { key: "run_status", label: "Run", render: (r: Any) => <StatusChip status={r.run_status} /> },
        ]} empty={<EmptyState title="No payslips yet" icon={Receipt} />} />
      </Panel>

      {dlg?.k === "revise" && <ReviseDialog d={d} approver={!!can.approve} onClose={close} onSubmit={b => act(() => api(`/api/staff/${id}/salary-revision`, { method: "POST", body: JSON.stringify(b) }), can.approve ? "Salary revised" : "Revision sent for approval")} />}
      {dlg?.k === "loan" && <LoanDialog period={d.next_period} onClose={close} onSubmit={b => act(() => api(`/api/staff/${id}/loans`, { method: "POST", body: JSON.stringify(b) }), "Loan recorded")} />}
      {dlg?.k === "loanEdit" && <LoanEditDialog l={dlg.arg} onClose={close} onSubmit={b => act(() => api(`/api/staff/loans/${dlg.arg.id}`, { method: "PUT", body: JSON.stringify(b) }), "Loan updated")} />}
      {dlg?.k === "adj" && <AdjDialog period={d.next_period} onClose={close} onSubmit={b => act(() => api(`/api/staff/${id}/pay-adjustments`, { method: "POST", body: JSON.stringify(b) }), "Pay item added")} />}
    </div>
  );
}

function Dlg({ title, onClose, onSave, saveLabel = "Save", children }: { title: string; onClose: () => void; onSave: () => void; saveLabel?: string; children: React.ReactNode }) {
  return <Modal open onClose={onClose} title={title} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={onSave}>{saveLabel}</Button></>}><div className="grid gap-3 sm:grid-cols-2">{children}</div></Modal>;
}

function ReviseDialog({ d, approver, onClose, onSubmit }: { d: Any; approver: boolean; onClose: () => void; onSubmit: (b: Any) => void }) {
  const cur = d.ctc?.annual_ctc || 0;
  const [f, setF] = React.useState<Any>({ new_ctc: cur || "", pct: "", effective_from: today(), template_id: d.ctc?.template_id || "", note: "" });
  const setPct = (p: string) => setF({ ...f, pct: p, new_ctc: cur && p ? Math.round(cur * (1 + Number(p) / 100)) : f.new_ctc });
  return (
    <Dlg title={d.ctc ? "Revise salary" : "Set salary"} onClose={onClose} saveLabel={approver ? "Apply revision" : "Send for approval"} onSave={() => onSubmit({ new_ctc: Number(f.new_ctc), effective_from: f.effective_from, template_id: f.template_id || undefined, note: f.note })}>
      {cur > 0 && <Field label="Increase %"><input type="number" className={inputCls} value={f.pct} onChange={e => setPct(e.target.value)} placeholder="e.g. 8" /></Field>}
      <Field label="New annual CTC" required hint={cur ? `Now ${INR(cur)}` : undefined}><input type="number" className={inputCls} value={f.new_ctc} onChange={e => setF({ ...f, new_ctc: e.target.value, pct: "" })} /></Field>
      <Field label="Effective from" required><input type="date" className={inputCls} value={f.effective_from} onChange={e => setF({ ...f, effective_from: e.target.value })} /></Field>
      <Field label="Salary template"><select className={inputCls} value={f.template_id} onChange={e => setF({ ...f, template_id: e.target.value })}>
        <option value="">Keep current</option>{d.templates.map((t: Any) => <option key={t.id} value={t.id}>{t.name}{t.grade_band ? ` (${t.grade_band})` : ""}</option>)}</select></Field>
      <div className="sm:col-span-2"><Field label="Reason" required><input className={inputCls} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="Annual increment, promotion, correction…" /></Field></div>
      {!approver && <div className="sm:col-span-2 text-[11.5px] text-amber-700">The Principal or School Admin approves the revision before payroll uses it.</div>}
    </Dlg>
  );
}

function LoanDialog({ period, onClose, onSubmit }: { period: string; onClose: () => void; onSubmit: (b: Any) => void }) {
  const [f, setF] = React.useState<Any>({ kind: "Salary advance", principal: "", emi: "", start_period: period, note: "" });
  const months = Number(f.principal) > 0 && Number(f.emi) > 0 ? Math.ceil(Number(f.principal) / Number(f.emi)) : null;
  return (
    <Dlg title="New loan or advance" onClose={onClose} onSave={() => onSubmit({ ...f, principal: Number(f.principal), emi: Number(f.emi) })}>
      <Field label="Type" required><select className={inputCls} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{["Salary advance", "Festival advance", "Personal loan", "Vehicle loan", "Housing loan", "Other"].map(k => <option key={k}>{k}</option>)}</select></Field>
      <Field label="Amount" required><input type="number" className={inputCls} value={f.principal} onChange={e => setF({ ...f, principal: e.target.value })} /></Field>
      <Field label="Monthly recovery (EMI)" required hint={months ? `Recovered in ${months} month${months > 1 ? "s" : ""}` : undefined}><input type="number" className={inputCls} value={f.emi} onChange={e => setF({ ...f, emi: e.target.value })} /></Field>
      <Field label="First recovery month"><input type="month" className={inputCls} value={f.start_period} onChange={e => setF({ ...f, start_period: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="Note"><input className={inputCls} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field></div>
    </Dlg>
  );
}

function LoanEditDialog({ l, onClose, onSubmit }: { l: Any; onClose: () => void; onSubmit: (b: Any) => void }) {
  const [f, setF] = React.useState<Any>({ emi: l.emi, status: l.status, repay: "" });
  return (
    <Dlg title={`${l.kind} · ${INR(l.outstanding)} outstanding`} onClose={onClose} onSave={() => {
      const b: Any = {}; if (Number(f.emi) !== l.emi) b.emi = Number(f.emi); if (f.status !== l.status) b.status = f.status; if (Number(f.repay) > 0) b.repay = Number(f.repay); onSubmit(b);
    }}>
      <Field label="Monthly recovery (EMI)"><input type="number" className={inputCls} value={f.emi} onChange={e => setF({ ...f, emi: e.target.value })} /></Field>
      <Field label="Status" hint="Paused loans are skipped by payroll"><select className={inputCls} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{["Active", "Paused", "Closed"].map(k => <option key={k}>{k}</option>)}</select></Field>
      <div className="sm:col-span-2"><Field label="Record a direct repayment (cash / transfer)"><input type="number" className={inputCls} value={f.repay} onChange={e => setF({ ...f, repay: e.target.value })} placeholder={`Up to ${l.outstanding}`} /></Field></div>
    </Dlg>
  );
}

function AdjDialog({ period, onClose, onSubmit }: { period: string; onClose: () => void; onSubmit: (b: Any) => void }) {
  const [f, setF] = React.useState<Any>({ kind: "earning", label: "", amount: "", period, reason: "" });
  return (
    <Dlg title="One-off pay item" onClose={onClose} onSave={() => onSubmit({ ...f, amount: Number(f.amount) })}>
      <Field label="Type" required><select className={inputCls} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="earning">Earning (bonus, arrears, incentive)</option><option value="deduction">Deduction (recovery, fine)</option></select></Field>
      <Field label="Payroll month" required><input type="month" className={inputCls} value={f.period} onChange={e => setF({ ...f, period: e.target.value })} /></Field>
      <Field label="Item" required><input className={inputCls} value={f.label} onChange={e => setF({ ...f, label: e.target.value })} placeholder="Diwali bonus" /></Field>
      <Field label="Amount" required><input type="number" className={inputCls} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="Reason"><input className={inputCls} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></Field></div>
    </Dlg>
  );
}
