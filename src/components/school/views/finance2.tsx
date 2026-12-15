"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Finance v2 — Payout Desk, Receipts & Settlement, Reimbursements, Approval Policy,
// Fee add-ons / concessions / instalments / refunds / day-end, Report Centre, Audit Trail.
// Built to LearnX_Finance_and_Fee_Management_Handoff.pdf (Edition 1.0, 31 Oct 2026) —
// Figures 3, 4 and 5, sections 6-14. Additive: every existing screen stays as-is.
import * as React from "react";
import { Search, Fuel, Wallet, Landmark, FileText, Printer, Share2, Send, HandCoins, Receipt, CheckCircle2, XCircle, ShieldCheck, ShieldAlert, Clock, ArrowRight, Upload, Camera, Scale, Plus, Ban, CalendarClock, PieChart, BookOpenCheck, RefreshCw, QrCode, Lock, TrendingUp, AlertTriangle, Download, Save, History, ListChecks, BadgeIndianRupee, CreditCard, Package, Shirt, Undo2, Eye, BellRing } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { api, INR, apiUrl } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import {
  Hero, Panel, TabBar, DataTable, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls,
  EmptyState, ErrorState, useApi, Banner, LoadingSkeleton, KpiCard,
} from "../shared";
import { DocPage, DocPreview, amountInWords } from "../doc-preview";

const inr2 = (n: any) => n === null || n === undefined ? "—" : Number(n).toLocaleString(NLOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rd = (n: any) => Number(n) || 0;

/* ---------- canonical payout-state chip (PDF §6 state machine) ---------- */
const FIN_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  AUTO_APPROVED: { label: "Auto-approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  PENDING_APPROVAL: { label: "Pending Approval", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  REJECTED: { label: "Rejected", cls: "bg-red-50 text-red-600 border-red-200" },
  RETURNED: { label: "Returned", cls: "bg-orange-50 text-orange-700 border-orange-200" },
  PAID: { label: "Paid", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  RECEIPT_AWAITED: { label: "Receipt awaited", cls: "bg-violet-50 text-violet-700 border-violet-200" },
  RECEIPT_UPLOADED: { label: "Receipt uploaded", cls: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  SETTLED: { label: "Settled", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  CLOSED: { label: "Closed", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-100 text-slate-500 border-slate-200" },
};
export function FinChip({ status }: { status?: string | null }) {
  const s = FIN_STATUS[status || ""] || { label: status || "—", cls: "bg-slate-100 text-slate-600 border-slate-200" };
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold", s.cls)}>{s.label}</span>;
}

/* ================================================================
   PAYOUT ADVICE / INVOICE document (PDF §10 layout, print-ready A4)
   ================================================================ */
export function PayoutAdviceDoc({ d, qr = true }: { d: any; qr?: boolean }) {
  const e = d.request || {}, a = d.advice || {}, sc = d.school || {}, line = d.budget_line;
  return (
    <DocPage>
      {/* Header: school identity + document title */}
      <div className="flex items-start justify-between gap-6 border-b-2 border-[#172B55] pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-[#273FA8] to-[#172B55] text-[20px] font-black text-white">SO</div>
          <div>
            <div className="text-[17px] font-black tracking-tight text-[#172B55]">{sc.invoice_school_name || "Silver Oak High School"}</div>
            <div className="mt-0.5 max-w-[300px] text-[10.5px] leading-relaxed text-slate-500">{sc.official_address || "12 Silver Oak Avenue, Indiranagar, Bengaluru 560038"}</div>
            <div className="text-[10.5px] text-slate-500">{sc.official_phone} · {sc.accounts_email}</div>
            <div className="mt-0.5 text-[9.5px] font-medium text-slate-400">{sc.registration_no}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[16px] font-black uppercase tracking-[0.2em] text-[#172B55]">Payout Advice</div>
          <div className="mt-1 font-mono text-[12px] font-bold text-slate-700">{a.advice_no || e.advice_no || "—"}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Date: {(a.issued_at || e.requested_at || "").slice(0, 10)}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Request: <span className="font-semibold">{e.request_code}</span></div>
        </div>
      </div>

      {/* Body: payee / vehicle / department */}
      <div className="mt-5 grid grid-cols-2 gap-x-8 gap-y-2.5 text-[12px]">
        {[
          ["Payee", `${e.payee_name} (${e.payee_emp_code || "—"})`],
          ["Payee type / mobile", `${e.payee_type || "staff"} · ${e.payee_phone || "—"}`],
          ["Vehicle", e.vehicle_no || "—"],
          ["Payout type", e.payout_type || "Advance"],
          ["Department", `${e.cost_center} — ${e.budget_category || ""}`],
          ["Category", e.category],
          ["Payment mode", `${e.payment_mode}${e.payment_ref ? ` · Ref ${e.payment_ref}` : ""}`],
          ["Expected receipt by", e.receipt_due_at ? e.receipt_due_at.slice(0, 10) : "—"],
        ].map(([k, v]) => (
          <div key={k as string} className="flex justify-between gap-3 border-b border-slate-200/70 py-1.5">
            <span className="text-slate-500">{k}</span><span className="font-semibold text-[#172B55]">{v as string}</span>
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-xl bg-[#F4F6FB] px-4 py-3 text-[12px] text-slate-700">
        <span className="font-bold uppercase tracking-wide text-slate-500">Purpose</span>
        <span className="ml-2">{e.description}</span>
      </div>

      {/* Amount block */}
      <div className="mt-5 flex items-center justify-between rounded-xl border-2 border-[#172B55] px-5 py-4">
        <div>
          <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-slate-500">Amount payable</div>
          <div className="mt-0.5 text-[26px] font-black text-[#172B55]">{CUR()} {inr2(e.amount)}</div>
        </div>
        <div className="max-w-[300px] text-right text-[11.5px] italic text-slate-600">{amountInWords(rd(e.amount))}</div>
      </div>
      {e.litres ? (
        <div className="mt-2 text-center text-[11.5px] text-slate-500">{e.litres} L × {CUR()}{inr2(e.rate_per_litre)}/L {e.vehicle_no ? `· ${e.vehicle_no}` : ""} (tank checked at payout)</div>
      ) : null}

      {/* Control block */}
      <div className="mt-5 grid grid-cols-3 gap-3">
        {[
          ["Approval", e.auto_approved ? `Policy v${e.policy_version} — auto-approved` : (d.steps || []).filter((s: any) => s.decision === "approve").map((s: any) => `${s.approver_role}: ${s.approver_user}`).join(", ") || e.approver_role || "—"],
          ["Budget line", line ? `${line.cost_center} / ${line.category}` : `${e.cost_center} / ${e.budget_category || "—"}`],
          ["Remaining after payout", line ? `${CUR()}${inr2(line.remaining)}` : "—"],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">{k}</div>
            <div className="mt-0.5 text-[11.5px] font-semibold text-[#172B55]">{v as string}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 text-[10.5px] text-slate-400">Linked payment voucher: <span className="font-mono font-semibold">{e.voucher_no || "—"}</span> · Audit events: {(d.events || []).length} · SHA-256 {String(a.sha256 || "").slice(0, 20)}…</div>

      {/* Signature blocks + QR */}
      <div className="mt-8 flex items-end justify-between gap-6">
        <div className="grid flex-1 grid-cols-4 gap-4">
          {["Prepared by", "Verified by", "Approved by", "Received by (payee)"].map(s => (
            <div key={s} className="border-t border-slate-400 pt-1 text-center text-[10px] font-medium text-slate-500">{s}</div>
          ))}
        </div>
        {qr && a.advice_no && (
          <div className="flex flex-col items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={apiUrl(`/api/finance/v2/qr?advice=${encodeURIComponent(a.advice_no)}`)} alt="Verification QR" className="h-[76px] w-[76px]" />
            <span className="mt-1 text-[8.5px] font-semibold uppercase tracking-wide text-slate-400">Scan to verify</span>
          </div>
        )}
      </div>
      <div className="mt-4 border-t border-slate-200 pt-2 text-center text-[9.5px] text-slate-400">
        Computer-generated payout advice · verify at /verify/payout/{a.advice_no} · Page 1 of 1 · Amounts in INR
      </div>
    </DocPage>
  );
}

/* ================================================================
   PAYOUT DESK (PDF §6 / §10 / Figure 4) — search → request → pay → invoice → notify
   ================================================================ */
export function PayoutDeskView() {
  const navigate = useApp(s => s.navigate);
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/desk");
  const [q, setQ] = React.useState("");
  const [payees, setPayees] = React.useState<any[]>([]);
  const [payee, setPayee] = React.useState<any>(null);
  const [form, setForm] = React.useState<any>({ category: "Transport Fuel", amount: "", litres: "", rate: "", payout_type: "Advance", payment_mode: "Cash", reference: "", purpose: "", vehicle_no: "" });
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [result, setResult] = React.useState<any>(null);
  const [detail, setDetail] = React.useState<any>(null);
  const [preview, setPreview] = React.useState(false);
  const [handover, setHandover] = React.useState<any>(null);
  const [hAck, setHAck] = React.useState({ method: "otp", value: "" });

  React.useEffect(() => {
    if (q.trim().length < 2) { setPayees([]); return; }
    const t = setTimeout(() => api<any>(`/api/finance/v2/payees?q=${encodeURIComponent(q)}`).then(r => setPayees(r.payees)).catch(() => setPayees([])), 250);
    return () => clearTimeout(t);
  }, [q]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const desk = data || {};
  const policy = desk.policy || { threshold: 5000 };
  const cat = (desk.categories || []).find((c: any) => c.category === form.category) || {};
  const amount = Number(form.amount) || 0;
  const sameDayPrior = ((desk.recent || []) as any[]).filter(r => r.payee_name === payee?.name && r.category === form.category && String(r.requested_at || "").slice(0, 10) === new Date().toISOString().slice(0, 10) && !["Rejected", "Cancelled", "Returned"].includes(r.status)).reduce((a, r) => a + rd(r.amount), 0);
  const cumulative = amount + sameDayPrior;
  const auto = cumulative <= policy.threshold + 0.005;
  const band = auto ? null : (policy.bands || []).find((b: any) => cumulative > b.min && (b.max === null || cumulative <= b.max)) || (policy.bands || [])[(policy.bands || []).length - 1];
  const budgetLine = ((desk.budgets || []) as any[]).find(b => b.cost_center === cat.costCenter && b.category === cat.budgetCategory);
  const remainingAfter = budgetLine ? rd(budgetLine.remaining) - amount : null;

  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/finance/v2/payout", { method: "POST", body: JSON.stringify({
        payee_name: payee.name, payee_emp_code: payee.emp_code, payee_phone: payee.phone, payee_type: payee.type,
        category: form.category, vehicle_no: form.vehicle_no || (payee.vehicle?.reg_no || ""), amount,
        litres: form.litres || undefined, rate_per_litre: form.rate || undefined,
        payout_type: form.payout_type, payment_mode: form.payment_mode, reference: form.reference || undefined, purpose: form.purpose,
      }) });
      setResult(r);
      const d = await api<any>(`/api/finance/v2/payout/${r.id}`);
      setDetail(d);
      reload();
      toast({ title: `${r.request_code} — ${r.status === "AUTO_APPROVED" ? "auto-approved" : "sent for approval"}`, description: r.policy?.note });
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  const openAdvice = async (id: number) => {
    const d = await api<any>(`/api/finance/v2/payout/${id}`);
    setDetail(d); setPreview(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-lx-navy"><Fuel className="h-5 w-5 text-lx-primary" />Payout Desk</h1>
          <p className="text-[13px] text-lx-ink">Search, request, pay, invoice, notify — one counter screen · policy v{policy.version} (auto-approve ≤ {CUR()}{inr2(policy.threshold)})</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" icon={ListChecks} onClick={() => navigate("finance", "planning", { tab: "expenses" }, "Expense Approvals")}>Approvals</Button>
          <Button size="sm" variant="outline" icon={Receipt} onClick={() => navigate("finance", "planning", { tab: "receipts" }, "Receipts & Settlement")}>Receipts</Button>
        </div>
      </div>

      {/* Search: voucher no / EXP code / payee / employee ID / mobile / bus no */}
      <Panel title="Search payee or request" subtitle="Voucher no · EXP code · payee name · employee ID · mobile · bus registration">
        <SearchInput value={q} onChange={v => { setQ(v); setPayee(null); }} placeholder="e.g. Ramesh, EMP-0112, 9845012321, KA-01-AB-1234, EXP-2026-027" className="w-full" />
        {payees.length > 0 && !payee && (
          <div className="mt-3 grid gap-1.5">
            {payees.map(p => (
              <button key={`${p.type}-${p.id}`} onClick={() => { setPayee(p); setForm(f => ({ ...f, vehicle_no: p.vehicle?.reg_no || "" })); setQ(""); }}
                className={cn("flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors", p.type === "driver" ? "border-lx-primary/30 bg-lx-selected/30 hover:border-lx-primary" : "border-lx-border hover:border-lx-primary hover:bg-lx-selected/40")}>
                <span className="flex items-center gap-3">
                  <span className={cn("flex h-9 w-9 items-center justify-center rounded-full text-[12px] font-bold", p.type === "driver" ? "bg-lx-primary text-white" : "bg-slate-100 text-slate-500")}>{p.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
                  <span>
                    <span className="text-[13px] font-semibold text-lx-navy">{p.name}</span>
                    <span className="ml-2 rounded-full border border-lx-border px-1.5 py-px text-[10px] font-bold uppercase text-slate-500">{p.type}</span>
                    <span className="block text-[11.5px] text-slate-400">{p.emp_code || "—"} · {p.phone || "—"}{p.vehicle ? ` · ${p.vehicle.reg_no}` : ""}</span>
                  </span>
                </span>
                <span className="flex items-center gap-3 text-[11px] font-semibold">
                  {p.open_advances > 0 && <span className="text-violet-600">{p.open_advances} open advance{p.open_advances > 1 ? "s" : ""}</span>}
                  {p.receipts_overdue > 0 && <span className="text-red-600">{p.receipts_overdue} receipt{p.receipts_overdue > 1 ? "s" : ""} overdue</span>}
                  <span className="text-lx-primary">Select →</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {q.trim().length >= 2 && payees.length === 0 && !payee && <div className="mt-3 rounded-xl border border-lx-border bg-lx-soft/40 px-4 py-4 text-center text-[12.5px] text-slate-400">No payee matches “{q}” — check the name, employee ID, mobile or bus number.</div>}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        {/* Request form */}
        <Panel title={payee ? `New payout — ${payee.name}` : "New payout"} subtitle={payee ? undefined : "Search and select a payee to begin"}
          actions={payee ? <Button size="sm" variant="ghost" onClick={() => { setPayee(null); setResult(null); setErr(""); }}>Change payee</Button> : undefined}>
          {!payee ? (
            <EmptyState title="No payee selected" description="Search a driver, staff member or vendor by name, employee ID, mobile number or bus registration — the payee card shows open advances and overdue receipts before you pay." icon={Search} />
          ) : (
            <>
              {/* PAYEE CARD (Figure 4) */}
              <div className="mb-4 rounded-xl border border-lx-primary/25 bg-gradient-to-br from-[#EEF2FF] to-white px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-lx-primary text-[13px] font-bold text-white">{payee.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
                    <div>
                      <div className="text-[14px] font-bold text-lx-navy">{payee.name} <span className="text-[12px] font-medium text-slate-400">({payee.role})</span></div>
                      <div className="text-[11.5px] text-slate-500">{payee.emp_code || "—"} · Mobile {payee.phone || "—"}</div>
                    </div>
                  </div>
                  <div className="text-right text-[11.5px]">
                    {payee.vehicle && <div className="text-lx-navy">Assigned bus <span className="font-bold">{payee.vehicle.reg_no}</span> · tank {payee.vehicle.tank_capacity} L</div>}
                    <div className="text-slate-500">Open advances <span className={cn("font-bold", payee.open_advances > 0 ? "text-violet-600" : "text-lx-positive")}>{payee.open_advances}</span> · Receipts overdue <span className={cn("font-bold", payee.receipts_overdue > 0 ? "text-red-600" : "text-lx-positive")}>{payee.receipts_overdue}</span></div>
                  </div>
                </div>
              </div>

              {result && (
                <div className={cn("mb-4 rounded-xl border px-4 py-3", result.status === "AUTO_APPROVED" ? "border-emerald-200 bg-emerald-50/70" : "border-amber-200 bg-amber-50/70")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className={cn("text-[13px] font-bold", result.status === "AUTO_APPROVED" ? "text-emerald-800" : "text-amber-800")}>
                        {result.request_code} · {result.status === "AUTO_APPROVED" ? "Auto-approved by policy" : `Routed for approval — ${result.policy.note}`}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-slate-600">
                        {result.advice ? `Advice ${result.advice.advice_no} generated · voucher ${result.voucher_no} posted · ${result.notified?.target} notified.` : `Approvers notified with a one-tap secure link (SLA ${policy.sla_hours}h).`}
                        {result.split_bill ? ` ${result.split_bill.note}` : ""}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {result.advice && <Button size="sm" variant="primary" icon={FileText} onClick={() => setPreview(true)}>Advice preview</Button>}
                      {result.advice && <Button size="sm" variant="outline" icon={Send} onClick={async () => { const r = await api<any>(`/api/finance/v2/payout/${result.id}/send`, { method: "POST" }); toast({ title: `Sent to ${r.sent_to}`, description: "In-app + email + WhatsApp (queued, retried)" }); }}>Send to manager</Button>}
                      {result.status === "AUTO_APPROVED" && <Button size="sm" variant="outline" icon={HandCoins} onClick={() => { setHandover(result); setHAck({ method: "otp", value: "" }); }}>Record handover</Button>}
                    </div>
                  </div>
                </div>
              )}
              {err && <div className="mb-3"><Banner tone="danger">{err}</Banner></div>}

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Department" required>
                  <input readOnly className={cn(inputCls, "bg-slate-50")} value={cat.dept ? `${cat.dept} (${cat.costCenter})` : "—"} />
                </Field>
                <Field label="Category" required>
                  <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value, vehicle_no: e.target.value === "Transport Fuel" ? (payee.vehicle?.reg_no || "") : "" })}>
                    {(desk.categories || []).map((c: any) => <option key={c.category} value={c.category}>{c.category}</option>)}
                  </select>
                </Field>
                {form.category === "Transport Fuel" && (
                  <Field label="Vehicle" required hint={payee.vehicle ? `${payee.vehicle.reg_no} · tank ${payee.vehicle.tank_capacity} L` : "No bus assigned to this driver"}>
                    <input className={inputCls} value={form.vehicle_no} onChange={e => setForm({ ...form, vehicle_no: e.target.value.toUpperCase() })} placeholder="KA-01-AB-1234" />
                  </Field>
                )}
                <Field label={`Amount (${CUR()})`} required hint={amount > 0 ? amountInWords(amount) : "Paise precision, Indian grouping"}>
                  <input type="number" min={0} step="0.01" className={inputCls} value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="4,800.00" />
                </Field>
                <Field label="Litres (optional)">
                  <input type="number" min={0} className={inputCls} value={form.litres} onChange={e => setForm({ ...form, litres: e.target.value })} placeholder="48" />
                </Field>
                <Field label="Rate / litre (optional)" hint={form.litres && form.rate ? `${form.litres} × ${form.rate} = ${CUR()}${inr2(Number(form.litres) * Number(form.rate))}` : "Cross-checked against the amount ±1%"}>
                  <input type="number" min={0} step="0.01" className={inputCls} value={form.rate} onChange={e => setForm({ ...form, rate: e.target.value })} placeholder="100" />
                </Field>
                <Field label="Payout type" required>
                  <div className="flex gap-1.5">
                    {["Advance", "Reimbursement"].map(t => (
                      <button key={t} type="button" onClick={() => setForm({ ...form, payout_type: t })}
                        className={cn("flex-1 rounded-lg border px-3 py-2 text-[12.5px] font-semibold transition-colors", form.payout_type === t ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>{t}</button>
                    ))}
                  </div>
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Payment mode" required>
                    <div className="flex flex-wrap gap-1.5">
                      {(desk.modes || []).map((m: string) => (
                        <button key={m} type="button" onClick={() => setForm({ ...form, payment_mode: m })}
                          className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors", form.payment_mode === m ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>{m}</button>
                      ))}
                    </div>
                  </Field>
                </div>
                {form.payment_mode !== "Cash" && (
                  <div className="sm:col-span-2">
                    <Field label={`Reference (${form.payment_mode})`} required>
                      <input className={inputCls} value={form.reference} onChange={e => setForm({ ...form, reference: e.target.value })} placeholder="UPI / NEFT / cheque number" />
                    </Field>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <Field label="Purpose / note" required>
                    <textarea rows={2} className={inputCls} value={form.purpose} onChange={e => setForm({ ...form, purpose: e.target.value })} placeholder="e.g. Diesel fill for the morning Indiranagar route" />
                  </Field>
                </div>
              </div>

              {/* POLICY CHIP + BUDGET PREVIEW (Figure 4) */}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className={cn("rounded-xl border px-4 py-3", auto ? "border-emerald-200 bg-emerald-50/70" : "border-amber-200 bg-amber-50/70")}>
                  <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500"><ShieldCheck className="h-3.5 w-3.5" />Policy chip — policy v{policy.version}</div>
                  <div className={cn("mt-1 text-[13.5px] font-bold", auto ? "text-emerald-800" : "text-amber-800")}>
                    {amount <= 0 ? `Auto-approved at ≤ ${CUR()}${inr2(policy.threshold)}` : auto ? "Auto-approved — no higher authority" : `Needs approval: ${band?.approvers?.join(" + ")}`}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {sameDayPrior > 0
                      ? `Split-bill guard: ${CUR()}${inr2(sameDayPrior)} already paid to this payee today for ${form.category} — threshold applies on the cumulative ${CUR()}${inr2(cumulative)}.`
                      : `Above ${CUR()}${inr2(policy.threshold)}: routed to the band approver with a ${policy.sla_hours}h SLA.`}
                  </div>
                </div>
                <div className="rounded-xl border border-lx-border bg-white px-4 py-3">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500"><PieChart className="h-3.5 w-3.5" />Budget preview</div>
                  {budgetLine ? (
                    <>
                      <div className="mt-1 text-[12.5px] font-semibold text-lx-navy">{budgetLine.cost_center} / {budgetLine.category}</div>
                      <div className="mt-0.5 text-[13px] font-bold text-lx-navy">
                        {CUR()}{inr2(budgetLine.remaining)} {amount > 0 && <><ArrowRight className="inline h-3.5 w-3.5 text-slate-400" /> <span className={remainingAfter! < 0 ? "text-red-600" : "text-lx-positive"}>{CUR()}{inr2(remainingAfter)}</span></>}
                        <span className="ml-1 text-[11px] font-medium text-slate-400">remaining</span>
                      </div>
                      {remainingAfter! < 0 && <div className="mt-1 text-[11px] font-semibold text-red-600">Over budget — a recorded decision or transfer is required ({budgetLine.over_policy} policy).</div>}
                    </>
                  ) : <div className="mt-1 text-[12px] text-slate-400">No budget line mapped for {form.category}.</div>}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button variant="primary" icon={FileText} disabled={busy || !payee || amount <= 0 || !form.purpose} onClick={submit}>{busy ? "Submitting…" : "Submit & generate invoice"}</Button>
                <Button variant="outline" onClick={() => { setForm({ category: "Transport Fuel", amount: "", litres: "", rate: "", payout_type: "Advance", payment_mode: "Cash", reference: "", purpose: "", vehicle_no: payee.vehicle?.reg_no || "" }); setResult(null); setErr(""); }}>Reset form</Button>
                <span className="text-[11px] text-slate-400">Invoice / payout advice is generated only after approval (R3). Cash handover is acknowledged by OTP or signature.</span>
              </div>
            </>
          )}
        </Panel>

        {/* Right column: advice preview mini + recent payouts */}
        <div className="space-y-4">
          <Panel title="Invoice / payout advice preview" subtitle="School letterhead · amount in words · policy · budget · QR verification">
            {detail?.advice ? (
              <>
                <div className="rounded-xl border border-lx-border bg-gradient-to-br from-[#F4F6FB] to-white p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[15px] font-black text-[#172B55]">Silver Oak High School</div>
                      <div className="text-[10.5px] text-slate-500">{detail.school?.official_address}</div>
                      <div className="mt-2 font-mono text-[12px] font-bold text-lx-navy">{detail.advice.advice_no}</div>
                      <div className="text-[11px] text-slate-500">{detail.request.payee_name} · {detail.request.category}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[18px] font-black text-[#172B55]">{CUR()}{inr2(detail.request.amount)}</div>
                      <div className="max-w-[150px] text-right text-[10px] italic text-slate-500">{amountInWords(rd(detail.request.amount))}</div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
                    {[["Mode", detail.request.payment_mode], ["Policy", detail.request.auto_approved ? `Auto v${detail.request.policy_version}` : "Approved"], ["Voucher", detail.request.voucher_no || "—"]].map(([k, v]) => (
                      <div key={k as string} className="rounded-md border border-slate-200 bg-white px-2 py-1.5"><div className="font-bold uppercase text-slate-400">{k}</div><div className="font-semibold text-[#172B55]">{v as string}</div></div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="grid flex-1 grid-cols-4 gap-3">{["Prepared", "Verified", "Approved", "Received"].map(s => <div key={s} className="border-t border-slate-300 pt-0.5 text-center text-[8.5px] text-slate-400">{s}</div>)}</div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={apiUrl(`/api/finance/v2/qr?advice=${encodeURIComponent(detail.advice.advice_no)}`)} alt="Verify QR" className="h-14 w-14" />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="primary" icon={Printer} onClick={() => setPreview(true)}>Print / PDF</Button>
                  <Button size="sm" variant="outline" icon={Share2} onClick={() => { navigator.clipboard?.writeText(`${location.origin}/verify/payout/${detail.advice.advice_no}`); toast({ title: "Verification link copied", description: `/verify/payout/${detail.advice.advice_no}` }); }}>Share verify link</Button>
                </div>
              </>
            ) : (
              <EmptyState title="Nothing to preview yet" description="Submit a payout — the advice preview appears here the moment it is approved, with the print-ready A4 document, signature blocks and QR." icon={FileText} />
            )}
          </Panel>

          <Panel title="Recent payouts" subtitle={`Today: ${desk.today?.payouts || 0} payouts · ${CUR()}${inr2(desk.today?.amount || 0)}`}>
            <DataTable rows={desk.recent || []} rowKey={(r) => String(r.id)} columns={[
              { key: "request_code", label: "EXP", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.request_code}</span> },
              { key: "payee_name", label: "Payee", render: r => <span><span className="block font-medium">{r.payee_name}</span><span className="block text-[10.5px] text-slate-400">{r.category}{r.vehicle_no ? ` · ${r.vehicle_no}` : ""}</span></span> },
              { key: "amount", label: "Amount", render: r => <span className="font-semibold">{CUR()}{inr2(r.amount)}</span> },
              { key: "status", label: "Status", render: r => <FinChip status={r.status} /> },
              { key: "act", label: "", render: r => <Button size="sm" variant="ghost" onClick={() => openAdvice(r.id)}>Advice</Button> },
            ]} empty={<EmptyState title="No payouts yet" />} />
          </Panel>
        </div>
      </div>

      {/* A4 advice preview */}
      <DocPreview open={preview} onClose={() => setPreview(false)} title={`Payout Advice ${detail?.advice?.advice_no || ""}`}
        meta={detail ? [detail.request?.request_code, detail.request?.payee_name, `${CUR()}${inr2(detail.request?.amount)}`] : []}
        pages={detail ? [<PayoutAdviceDoc key="a" d={detail} />] : []}
        footerNote="The advice is generated only after approval. The QR opens the public verification page; the hash is stored on the advice record." />

      {/* Cash handover modal */}
      <Modal open={!!handover} onClose={() => setHandover(null)} title="Record cash handover" eyebrow={handover?.request_code}
        footer={<>
          <Button variant="outline" onClick={() => setHandover(null)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            try {
              const r = await api<any>(`/api/finance/v2/payout/${handover.id}/release`, { method: "POST", body: JSON.stringify({ ack_method: hAck.method, ack: hAck.value }) });
              toast({ title: "Payment released", description: `${r.status} — receipt due ${r.receipt_due_at?.slice(0, 10) || "—"}` });
              setHandover(null); setResult(null); reload();
              const d = await api<any>(`/api/finance/v2/payout/${handover.id}`); setDetail(d);
            } catch (e: any) { toast({ title: "Could not release", description: e.message, variant: "destructive" }); }
          }}>Release payment</Button>
        </>}>
        <p className="text-[12.5px] text-lx-ink">Cash payouts are released only after the payee acknowledges the handover. The acknowledgement is recorded on the request and in the audit trail.</p>
        <div className="mt-3 grid gap-3">
          <Field label="Acknowledgement" required>
            <div className="flex gap-1.5">
              {["otp", "signature"].map(m => (
                <button key={m} type="button" onClick={() => setHAck({ ...hAck, method: m })}
                  className={cn("flex-1 rounded-lg border px-3 py-2 text-[12.5px] font-semibold capitalize", hAck.method === m ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink")}>{m === "otp" ? "OTP on payee mobile" : "Signature on advice"}</button>
              ))}
            </div>
          </Field>
          {hAck.method === "otp" && <Field label="OTP code" required hint="Demo: any 4-digit code records the acknowledgement"><input className={inputCls} value={hAck.value} onChange={e => setHAck({ ...hAck, value: e.target.value })} placeholder="4-digit code" maxLength={4} /></Field>}
        </div>
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-[11.5px] text-amber-800">
          On release: budget moves commit → actual, the request moves to <b>Receipt awaited</b> (due in {policy.receipt_due_days} days), and reminders start if the receipt is late.
        </div>
      </Modal>
    </div>
  );
}

/* ================================================================
   RECEIPTS & SETTLEMENT (PDF §6 steps 8-10 / §10)
   ================================================================ */
export function ReceiptsSettlementTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/receipts");
  const [bucket, setBucket] = React.useState("awaited");
  const [drawer, setDrawer] = React.useState<any>(null);
  const [file, setFile] = React.useState<any>(null);
  const [ocr, setOcr] = React.useState<any>(null);
  const [actual, setActual] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");

  const startUpload = (row: any) => {
    setDrawer(row); setFile(null); setOcr(null); setActual(""); setErr("");
  };
  const doUpload = async () => {
    if (!file) { setErr("Choose a receipt photo or PDF first."); return; }
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/finance/v2/receipts/upload", { method: "POST", body: JSON.stringify({
        request_id: drawer.id, filename: file.name, mime: file.type, data_base64: file.data_base64,
        actual_amount: actual ? Number(actual) : undefined,
      }) });
      setOcr(r); setActual(r.actual_amount != null ? String(r.actual_amount) : "");
      toast({ title: "Receipt uploaded", description: `OCR assist ${r.ocr?.model_version ? `(${r.ocr.model_version})` : "unavailable"} · match score ${r.match?.score ?? "—"}%` });
      reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const doSettle = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/finance/v2/receipts/${ocr.id}/settle`, { method: "POST", body: JSON.stringify({ actual_amount: Number(actual) }) });
      toast({ title: `Settled — ${r.type.replace("_", " ")}`, description: r.label + (r.voucher_no ? ` · voucher ${r.voucher_no}` : "") });
      setDrawer(null); reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const d = data || {};
  const buckets = [
    { key: "awaited", label: "Receipts awaited", rows: d.awaited || [] },
    { key: "overdue", label: "Overdue", rows: d.overdue || [] },
    { key: "uploaded", label: "Uploaded — to settle", rows: d.uploaded || [] },
    { key: "settled", label: "Settled", rows: d.settled || [] },
  ];
  const rows = (buckets.find(b => b.key === bucket) || buckets[0]).rows;
  const cols = bucket === "settled" ? [
    { key: "request_code", label: "EXP", render: (r: any) => <span className="font-mono text-[11.5px] font-bold">{r.request_code}</span> },
    { key: "payee_name", label: "Payee" }, { key: "category", label: "Category" },
    { key: "amount", label: "Advance", render: (r: any) => `${CUR()}${inr2(r.amount)}` },
    { key: "actual_amount", label: "Actual", render: (r: any) => `${CUR()}${inr2(r.actual_amount)}` },
    { key: "settle_type", label: "Settlement", render: (r: any) => <span className="capitalize">{String(r.settle_type || "").replace("_", " ")}</span> },
    { key: "delta", label: "Delta", render: (r: any) => <span className={cn("font-semibold", rd(r.delta) > 0 ? "text-amber-700" : "text-lx-positive")}>{CUR()}{inr2(r.delta)}</span> },
    { key: "settle_voucher", label: "Voucher", render: (r: any) => r.settle_voucher || "—" },
    { key: "settled_at", label: "Settled", render: (r: any) => (r.settled_at || "").slice(0, 10) },
  ] : [
    { key: "request_code", label: "EXP", render: (r: any) => <span className="font-mono text-[11.5px] font-bold">{r.request_code}</span> },
    { key: "payee_name", label: "Payee", render: (r: any) => <span><span className="block font-medium">{r.payee_name}</span><span className="block text-[10.5px] text-slate-400">{r.category}{r.vehicle_no ? ` · ${r.vehicle_no}` : ""}</span></span> },
    { key: "amount", label: "Advance", render: (r: any) => `${CUR()}${inr2(r.amount)}` },
    { key: "status", label: "State", render: (r: any) => <FinChip status={r.status} /> },
    { key: "receipt_due_at", label: "Receipt due", render: (r: any) => r.receipt_due_at ? <span className="text-[11.5px]">{r.receipt_due_at.slice(0, 10)}</span> : "—" },
    { key: "act", label: "", render: (r: any) => (
      <div className="flex gap-1">
        {bucket === "awaited" || bucket === "overdue" ? <Button size="sm" variant="soft" icon={Upload} onClick={() => startUpload(r)}>Upload receipt</Button>
          : bucket === "uploaded" ? <Button size="sm" variant="primary" onClick={() => { setDrawer(r); setOcr(null); setActual(String(r.actual_amount ?? r.amount)); setFile(null); setErr(""); }}>Settle</Button> : null}
      </div>) },
  ];
  return (
    <div className="space-y-3">
      <Banner tone="info" title="Advance flow: pay → receipt awaited → upload → settle">
        OCR reads the receipt (date, station, GSTIN, litres × rate, total), checks tank capacity and duplicates, and staff confirm the fields. Settlement refunds the balance or reimburses the extra — the policy re-checks the cumulative total.
      </Banner>
      <TabBar value={bucket} onChange={setBucket} tabs={buckets.map(b => ({ key: b.key, label: b.label, count: b.rows.length }))} />
      <Panel title={buckets.find(b => b.key === bucket)?.label}>
        <DataTable rows={rows} columns={cols} empty={<EmptyState title="Nothing here" description="Requests appear here as they move through the advance lifecycle." />} />
      </Panel>

      {/* Upload / settle drawer */}
      <Modal open={!!drawer} onClose={() => setDrawer(null)} wide
        title={ocr ? "Match & settle" : "Upload receipt"} eyebrow={drawer?.request_code}
        footer={<>
          <Button variant="outline" onClick={() => setDrawer(null)}>Cancel</Button>
          {!ocr ? <Button variant="primary" icon={Upload} disabled={busy} onClick={doUpload}>{busy ? "Reading…" : "Upload & read"}</Button>
            : <Button variant="primary" icon={CheckCircle2} disabled={busy || !actual} onClick={doSettle}>{busy ? "Settling…" : "Confirm settlement"}</Button>}
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        {drawer && !ocr && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-3 text-[12px]">
                <div className="font-bold text-lx-navy">{drawer.payee_name}</div>
                <div className="text-slate-500">{drawer.category}{drawer.vehicle_no ? ` · ${drawer.vehicle_no}` : ""}</div>
                <div className="mt-1.5 text-[18px] font-black text-lx-navy">{CUR()}{inr2(drawer.amount)}</div>
                <div className="text-[11px] text-slate-400">advance released {String(drawer.released_at || "").slice(0, 10)} · due {drawer.receipt_due_at?.slice(0, 10)}</div>
              </div>
              <Field label="Receipt file (JPG / PNG / WEBP / PDF, ≤ 15 MB)" required>
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-lx-border bg-white px-3 py-2 text-[12.5px] font-semibold text-lx-navy hover:border-[#B9C8EA]">
                    <Camera className="h-4 w-4" />{file ? file.name : "Choose file…"}
                    <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={e => {
                      const f = e.target.files?.[0]; if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => setFile({ name: f.name, type: f.type, data_base64: String(reader.result).split(",")[1] });
                      reader.readAsDataURL(f);
                    }} />
                  </label>
                  {file && <span className="text-[11px] font-semibold text-lx-positive">ready</span>}
                </div>
              </Field>
            </div>
            <div className="mt-3">
              <Field label={`Actual amount (${CUR()}) — pre-filled from OCR, staff-confirmed`} hint="Leave empty to let OCR fill it from the receipt">
                <input type="number" className={inputCls} value={actual} onChange={e => setActual(e.target.value)} placeholder="e.g. 4300" />
              </Field>
            </div>
          </>
        )}
        {ocr && (
          <div className="space-y-3">
            <div className={cn("rounded-xl border px-4 py-3", (ocr.match?.score ?? 0) >= 70 ? "border-emerald-200 bg-emerald-50/60" : "border-amber-200 bg-amber-50/60")}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Match score</span>
                <span className={cn("text-[20px] font-black", (ocr.match?.score ?? 0) >= 70 ? "text-emerald-700" : "text-amber-700")}>{ocr.match?.score ?? "—"}%</span>
              </div>
              <div className="mt-2 grid gap-1">
                {(ocr.match?.checks || []).map((c: any) => (
                  <div key={c.check} className="flex items-center gap-2 text-[11.5px]">
                    {c.pass ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-red-500" />}
                    <span className={c.pass ? "text-slate-600" : "font-semibold text-red-600"}>{c.check}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["OCR date", ocr.ocr?.fields?.date], ["Station", ocr.ocr?.fields?.station], ["GSTIN", ocr.ocr?.fields?.gstin],
                ["Litres", ocr.ocr?.fields?.litres], ["Rate", ocr.ocr?.fields?.rate], ["Invoice no", ocr.ocr?.fields?.invoice_no],
              ].map(([k, v]) => (
                <div key={k as string} className="rounded-lg border border-lx-border bg-white px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-400">{k}</div>
                  <div className="text-[12.5px] font-semibold text-lx-navy">{v ?? <span className="font-normal text-slate-400">not read — enter manually</span>}</div>
                </div>
              ))}
            </div>
            {(ocr.ocr?.warnings || []).length > 0 && <Banner tone="warn">{(ocr.ocr.warnings || []).join(" · ")}</Banner>}
            <Field label={`Confirmed actual amount (${CUR()})`} required>
              <input type="number" className={inputCls} value={actual} onChange={e => setActual(e.target.value)} />
            </Field>
            {ocr.settlement_preview && (
              <div className={cn("rounded-xl border px-4 py-3 text-[12.5px] font-semibold", ocr.settlement_preview.type === "exact" ? "border-emerald-200 bg-emerald-50/60 text-emerald-800" : ocr.settlement_preview.type === "refund_due" ? "border-blue-200 bg-blue-50/60 text-blue-800" : "border-amber-200 bg-amber-50/60 text-amber-800")}>
                {ocr.settlement_preview.label}
                <div className="mt-0.5 text-[11px] font-normal text-slate-500">Advance {CUR()}{inr2(ocr.settlement_preview.advance)} · actual {CUR()}{inr2(ocr.settlement_preview.actual)} · delta {CUR()}{inr2(ocr.settlement_preview.delta)} — a voucher posts automatically on confirm.</div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ================================================================
   APPROVAL INBOX (PDF §7 / §10) — upgraded Expense Approvals tab
   ================================================================ */
export function ApprovalInboxTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/approvals");
  const [bucket, setBucket] = React.useState("waiting");
  const [decide, setDecide] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [detail, setDetail] = React.useState<any>(null);

  const act = async (decision: string) => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/finance/v2/approvals/${decide.id}/decision`, { method: "POST", body: JSON.stringify({ decision, reason }) });
      toast({ title: `${decide.request_code} — ${r.status}`, description: decision === "approve" ? `Advice ${r.advice} generated · voucher ${r.voucher_no}` : reason });
      setDecide(null); setReason(""); reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const d = data || {};
  const rows = bucket === "waiting" ? d.waiting : bucket === "mine" ? d.mine : d.all;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabBar value={bucket} onChange={setBucket} tabs={[
          { key: "waiting", label: "Waiting for me", count: d.counts?.waiting },
          { key: "mine", label: "I requested", count: d.counts?.mine },
          { key: "all", label: "All", count: d.counts?.all },
        ]} />
        <span className="text-[11.5px] text-slate-400">Requester can never approve their own request · reject / return need a reason · SLA badge on every row</span>
      </div>
      <Panel title="Approval inbox">
        <DataTable rows={rows || []} columns={[
          { key: "request_code", label: "Code", render: r => <span className="font-mono text-[11.5px] font-bold">{r.request_code}</span> },
          { key: "cost_center", label: "Department", render: r => <span><span className="block font-medium">{r.cost_center}</span><span className="block text-[10.5px] text-slate-400">{r.category}</span></span> },
          { key: "payee", label: "Payee" },
          { key: "amount", label: "Amount", render: r => <span className="font-semibold">{CUR()}{inr2(r.amount)}</span> },
          { key: "budget_remaining", label: "Budget left", render: r => r.budget_remaining == null ? "—" : <span className={cn("font-semibold", r.budget_remaining < 0 ? "text-red-600" : "")}>{CUR()}{inr2(r.budget_remaining)}</span> },
          { key: "requested_by", label: "Requested by" },
          { key: "age_hours", label: "Age / SLA", render: r => (
            <span className={cn("inline-flex items-center gap-1 text-[11.5px] font-semibold", r.sla_breach ? "text-red-600" : "text-slate-500")}>
              {r.age_hours != null ? `${r.age_hours}h` : "—"} / {r.sla_hours}h {r.sla_breach && <Clock className="h-3 w-3" />}
            </span>) },
          { key: "canonical_status", label: "Status", render: r => <FinChip status={r.canonical_status} /> },
          { key: "act", label: "", render: r => (
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" icon={Eye} onClick={async () => setDetail(await api<any>(`/api/finance/v2/payout/${r.id}`))}>Detail</Button>
              {r.canonical_status === "PENDING_APPROVAL" && (
                <Button size="sm" variant="primary" onClick={() => { setDecide(r); setReason(""); setErr(""); }}>Decide</Button>
              )}
            </div>) },
        ]} empty={<EmptyState title="Nothing waiting" description="Approved requests appear in I requested / All with their advice numbers." />} />
      </Panel>

      <Modal open={!!decide} onClose={() => setDecide(null)} title={`Decide ${decide?.request_code}`} eyebrow={`${decide?.category} · ${CUR()}${inr2(decide?.amount)} · ${decide?.payee_name || decide?.payee}`}
        footer={<>
          <Button variant="outline" onClick={() => setDecide(null)}>Cancel</Button>
          <Button variant="dangerOutline" icon={Undo2} disabled={busy || reason.trim().length < 3} onClick={() => act("return")}>Return</Button>
          <Button variant="danger" icon={XCircle} disabled={busy || reason.trim().length < 3} onClick={() => act("reject")}>Reject</Button>
          <Button variant="primary" icon={CheckCircle2} disabled={busy} onClick={() => act("approve")}>Approve</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="grid gap-2 sm:grid-cols-2 text-[12px]">
          {[["Department", decide?.cost_center], ["Category", decide?.category], ["Payee", decide?.payee_name || decide?.payee], ["Mode", decide?.payment_mode],
            ["Band", decide?.policy_note], ["Waiting on", decide?.waiting_on]].map(([k, v]) => (
            <div key={k as string} className="flex justify-between rounded-lg bg-lx-soft/50 px-3 py-1.5"><span className="text-slate-500">{k}</span><span className="font-semibold text-lx-navy">{(v as string) || "—"}</span></div>
          ))}
        </div>
        <div className="mt-3">
          <Field label="Reason" required hint="Mandatory for reject / return — recorded in the audit trail">
            <textarea rows={2} className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Route log verified — approved" />
          </Field>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">Approve → payout advice + voucher post + budget commits + requester is notified. Reject / Return → budget releases.</p>
      </Modal>

      <Modal open={!!detail} onClose={() => setDetail(null)} wide title={`${detail?.request?.request_code} — request detail`} eyebrow={detail?.advice?.advice_no}
        footer={<Button variant="outline" onClick={() => setDetail(null)}>Close</Button>}>
        {detail && (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2 text-[12px]">
              {[["Payee", `${detail.request.payee_name} (${detail.request.payee_emp_code || "—"})`], ["Vehicle", detail.request.vehicle_no || "—"],
                ["Amount", `${CUR()}${inr2(detail.request.amount)}`], ["Mode", `${detail.request.payment_mode}${detail.request.payment_ref ? ` · ${detail.request.payment_ref}` : ""}`],
                ["Status", detail.request.status], ["Advice", detail.request.advice_no || "—"],
                ["Voucher", detail.request.voucher_no || "—"], ["Handover", detail.request.handover_ack || "—"],
                ["Budget line", detail.budget_line ? `${detail.budget_line.cost_center} / ${detail.budget_line.category} — ${CUR()}${inr2(detail.budget_line.remaining)} left` : "—"],
                ["Receipt due", detail.request.receipt_due_at?.slice(0, 10) || "—"]].map(([k, v]) => (
                <div key={k as string} className="flex justify-between rounded-lg bg-lx-soft/50 px-3 py-1.5"><span className="text-slate-500">{k}</span><span className="font-semibold text-lx-navy">{v as string}</span></div>
              ))}
            </div>
            <div className="rounded-xl border border-lx-border px-4 py-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Audit mini-timeline</div>
              <div className="mt-1.5 space-y-1">
                {(detail.events || []).map((ev: any) => (
                  <div key={ev.id} className="flex items-center gap-2 text-[11.5px]">
                    <span className="w-[130px] shrink-0 text-slate-400">{String(ev.created_at || "").slice(5, 16)}</span>
                    <span className="font-semibold text-lx-navy">{ev.action}</span>
                    <span className="text-slate-500">{ev.actor}</span>
                    {ev.reason && <span className="text-slate-400">— {ev.reason}</span>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ================================================================
   REIMBURSEMENTS & REFUNDS (PDF §9)
   ================================================================ */
const REIMB_META: Record<string, { label: string; direction: string }> = {
  BUSINESS_EXPENSE: { label: "Business Expenses", direction: "School pays person" },
  INSURANCE_CLAIM: { label: "Insurance Claims", direction: "Insurer pays school" },
  GOVT_TAX: { label: "Government & Taxes", direction: "Authority pays school" },
};
export function ReimbursementsTab() {
  const [cat, setCat] = React.useState("All");
  const { data, loading, error, reload } = useApi<any>(`/api/finance/v2/reimbursements?category=${cat}`);
  const [create, setCreate] = React.useState(false);
  const [form, setForm] = React.useState<any>({ category: "BUSINESS_EXPENSE", claimant: "", counterparty: "", claim_no: "", dept: "", claimed: "", notes: "" });
  const [advance, setAdvance] = React.useState<any>(null);
  const [nextSt, setNextSt] = React.useState("");
  const [amounts, setAmounts] = React.useState({ approved: "", received: "" });
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const d = data || {};
  const rows = cat === "All" ? d.rows : (d.rows || []).filter((r: any) => r.category === cat);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabBar value={cat} onChange={setCat} tabs={[{ key: "All", label: "All" }, ...Object.entries(REIMB_META).map(([k, v]) => ({ key: k, label: v.label })), { key: "FEE", label: "Fee Refunds" }]} />
        <Button size="sm" variant="primary" icon={Plus} onClick={() => setCreate(true)}>New claim</Button>
      </div>
      {cat !== "FEE" ? (
        <Panel title="Reimbursement & refund register" subtitle={`Pending recoveries (receivables): ${d.counts?.receivable_pending ?? 0} — shown on the Cockpit so they are not forgotten`}>
          <DataTable rows={rows} columns={[
            { key: "code", label: "Code", render: r => <span className="font-mono text-[11.5px] font-bold">{r.code}</span> },
            { key: "category", label: "Category", render: r => <span className="text-[11.5px]">{REIMB_META[r.category]?.label || r.category}<span className="block text-[10px] text-slate-400">{REIMB_META[r.category]?.direction}</span></span> },
            { key: "claimant", label: "Claimant", render: r => <span><span className="block font-medium">{r.claimant}</span><span className="block text-[10.5px] text-slate-400">{r.counterparty || "—"}{r.claim_no ? ` · ${r.claim_no}` : ""}</span></span> },
            { key: "claimed", label: "Claimed", render: r => `${CUR()}${inr2(r.claimed)}` },
            { key: "approved", label: "Approved", render: r => r.approved == null ? "—" : `${CUR()}${inr2(r.approved)}` },
            { key: "received", label: "Received", render: r => r.received == null ? "—" : `${CUR()}${inr2(r.received)}` },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "filed_at", label: "Filed", render: r => (r.filed_at || "").slice(0, 10) },
            { key: "act", label: "", render: r => <Button size="sm" variant="soft" onClick={() => { setAdvance(r); setNextSt(""); setAmounts({ approved: r.approved ?? "", received: r.received ?? "" }); setErr(""); }}>Advance</Button> },
          ]} empty={<EmptyState title="No claims" description="File business-expense reimbursements, insurance claims and statutory refunds here." />} />
        </Panel>
      ) : (
        <Panel title="Fee refunds" subtitle="Requested → Approved → Paid — money returned to parents with vouchers">
          <DataTable rows={d.fee_refunds || []} columns={[
            { key: "request_code", label: "Refund", render: r => <span className="font-mono text-[11.5px] font-bold">{r.request_code || `#${r.id}`}</span> },
            { key: "claimant", label: "Student" }, { key: "invoice_no", label: "Invoice" },
            { key: "amount", label: "Amount", render: r => `${CUR()}${inr2(r.amount)}` },
            { key: "reason", label: "Reason", render: r => <span className="line-clamp-1 max-w-[220px]">{r.reason}</span> },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status === "refund_pending" ? "Pending" : r.status} /> },
            { key: "approved_by", label: "Approved by" },
            { key: "created_at", label: "Requested", render: r => (r.created_at || "").slice(0, 10) },
          ]} empty={<EmptyState title="No fee refunds" description="Fee refunds are raised from the student's Fee tab (Refunds & Adjustments)." />} />
        </Panel>
      )}

      <Modal open={create} onClose={() => setCreate(false)} title="New claim" eyebrow="Reimbursements & Refunds"
        footer={<>
          <Button variant="outline" onClick={() => setCreate(false)}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={async () => {
            setBusy(true); setErr("");
            try {
              const r = await api<any>("/api/finance/v2/reimbursements", { method: "POST", body: JSON.stringify({ ...form, claimed: Number(form.claimed) }) });
              toast({ title: `${r.code} filed`, description: `Status: ${r.status}` });
              setCreate(false); reload();
            } catch (e: any) { setErr(e.message); }
            setBusy(false);
          }}>File claim</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Category" required>
            <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
              {Object.entries(REIMB_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Claimant" required><input className={inputCls} value={form.claimant} onChange={e => setForm({ ...form, claimant: e.target.value })} placeholder="e.g. Nandini Prabhu / school name" /></Field>
          <Field label="Counterparty"><input className={inputCls} value={form.counterparty} onChange={e => setForm({ ...form, counterparty: e.target.value })} placeholder="Insurer / authority / vendor" /></Field>
          <Field label="Claim / policy no."><input className={inputCls} value={form.claim_no} onChange={e => setForm({ ...form, claim_no: e.target.value })} /></Field>
          <Field label="Department"><input className={inputCls} value={form.dept} onChange={e => setForm({ ...form, dept: e.target.value })} /></Field>
          <Field label={`Claimed amount (${CUR()})`} required><input type="number" className={inputCls} value={form.claimed} onChange={e => setForm({ ...form, claimed: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Notes"><textarea rows={2} className={inputCls} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Field></div>
        </div>
        <div className="mt-2 rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[11px] text-slate-500">
          Direction: {REIMB_META[form.category]?.direction}. Status flow: {(d.flows?.[form.category] || []).join(" → ")}.
        </div>
      </Modal>

      <Modal open={!!advance} onClose={() => setAdvance(null)} title={`Advance ${advance?.code}`} eyebrow={advance && REIMB_META[advance.category]?.label}
        footer={<>
          <Button variant="outline" onClick={() => setAdvance(null)}>Cancel</Button>
          <Button variant="primary" disabled={busy || !nextSt} onClick={async () => {
            setBusy(true); setErr("");
            try {
              await api<any>(`/api/finance/v2/reimbursements/${advance.id}/status`, { method: "POST", body: JSON.stringify({
                status: nextSt, approved: amounts.approved === "" ? undefined : Number(amounts.approved), received: amounts.received === "" ? undefined : Number(amounts.received),
              }) });
              toast({ title: `${advance.code} → ${nextSt}` }); setAdvance(null); reload();
            } catch (e: any) { setErr(e.message); }
            setBusy(false);
          }}>Update status</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Next status" required>
            <select className={inputCls} value={nextSt} onChange={e => setNextSt(e.target.value)}>
              <option value="">Select…</option>
              {((d.flows || {})[advance?.category] || []).map((s: string) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label={`Approved amount (${CUR()})`}><input type="number" className={inputCls} value={amounts.approved} onChange={e => setAmounts({ ...amounts, approved: e.target.value })} /></Field>
          <Field label={`Received amount (${CUR()})`} hint="Posting Settled / Received raises the voucher"><input type="number" className={inputCls} value={amounts.received} onChange={e => setAmounts({ ...amounts, received: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}

/* ================================================================
   APPROVAL POLICY SETTINGS (PDF §7 / §10) — versioned, snapshotted
   ================================================================ */
export function ApprovalPolicyTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/policy");
  const [form, setForm] = React.useState<any>(null);
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const [testAmount, setTestAmount] = React.useState("8000");
  React.useEffect(() => { if (data?.policy && !form) {
    const p = data.policy;
    setForm({ threshold: p.threshold, band1_max: 25000, band2_max: 100000, sla_hours: p.sla_hours, receipt_due_days: p.receipt_due_days, split_bill_window_days: p.split_bill_window_days, block_over_budget: !!p.block_over_budget, concession_cap_percent: p.concession_cap_percent });
  } }, [data, form]);
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const p = data?.policy || {};
  const ta = Number(testAmount) || 0;
  const testBand = ta <= rd(form?.threshold) ? null : (p.bands || []).find((b: any) => ta > b.min && (b.max === null || ta <= b.max));
  return (
    <div className="space-y-3">
      <Banner tone="info" title={`Approval policy v${p.version} — effective ${String(p.effective_from || "").slice(0, 10)}`}>
        Policy is data: editing creates a new version; old requests keep their snapshot. The Rs 5,000 rule is inclusive — {CUR()}5,000.00 needs no approval, {CUR()}5,000.01 does.
      </Banner>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Bands & approvers" subtitle="Higher bands are proposed defaults — confirm with the school">
          <DataTable rows={p.bands || []} columns={[
            { key: "band", label: "Band", render: r => <span className="font-bold">Band {r.band}</span> },
            { key: "label", label: "Amount range" },
            { key: "approvers", label: "Approval needed", render: r => r.approvers.length ? r.approvers.join(" + ") : <span className="font-semibold text-lx-positive">None — finance issues directly</span> },
          ]} />
          <div className="mt-3 rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[11.5px] text-slate-600">
            <b>Department heads:</b> {Object.entries(p.dept_heads || {}).map(([k, v]) => `${k} → ${v}`).join(" · ")}
          </div>
        </Panel>
        <Panel title="Edit policy (creates a new version)">
          {err && <Banner tone="danger">{err}</Banner>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Auto-approve threshold (${CUR()}, inclusive)`} required><input type="number" className={inputCls} value={form?.threshold ?? ""} onChange={e => setForm({ ...form, threshold: e.target.value })} /></Field>
            <Field label={`Band 1 max (${CUR()})`}><input type="number" className={inputCls} value={form?.band1_max ?? ""} onChange={e => setForm({ ...form, band1_max: e.target.value })} /></Field>
            <Field label={`Band 2 max (${CUR()})`}><input type="number" className={inputCls} value={form?.band2_max ?? ""} onChange={e => setForm({ ...form, band2_max: e.target.value })} /></Field>
            <Field label="SLA (hours)"><input type="number" className={inputCls} value={form?.sla_hours ?? ""} onChange={e => setForm({ ...form, sla_hours: e.target.value })} /></Field>
            <Field label="Receipt due (days)"><input type="number" className={inputCls} value={form?.receipt_due_days ?? ""} onChange={e => setForm({ ...form, receipt_due_days: e.target.value })} /></Field>
            <Field label="Split-bill window (days)"><input type="number" className={inputCls} value={form?.split_bill_window_days ?? ""} onChange={e => setForm({ ...form, split_bill_window_days: e.target.value })} /></Field>
            <Field label="Concession cap (%)"><input type="number" className={inputCls} value={form?.concession_cap_percent ?? ""} onChange={e => setForm({ ...form, concession_cap_percent: e.target.value })} /></Field>
            <Field label="Over-budget behaviour">
              <select className={inputCls} value={form?.block_over_budget ? "block" : "escalate"} onChange={e => setForm({ ...form, block_over_budget: e.target.value === "block" })}>
                <option value="escalate">Escalate (recorded decision)</option>
                <option value="block">Hard block</option>
              </select>
            </Field>
          </div>
          <div className="mt-3 flex items-end gap-2">
            <Field label={`What would happen at ${CUR()}…`} ><input type="number" className={inputCls} value={testAmount} onChange={e => setTestAmount(e.target.value)} /></Field>
            <div className={cn("flex-1 rounded-xl border px-3.5 py-2.5 text-[12px] font-semibold", ta <= rd(form?.threshold) ? "border-emerald-200 bg-emerald-50/70 text-emerald-800" : "border-amber-200 bg-amber-50/70 text-amber-800")}>
              {ta <= rd(form?.threshold) ? `Auto-approved (≤ ${CUR()}${inr2(form?.threshold)})` : `Needs ${testBand?.approvers?.join(" + ") || "approval"}`}
            </div>
          </div>
          <div className="mt-3">
            <Button variant="primary" icon={Save} disabled={busy} onClick={async () => {
              setBusy(true); setErr("");
              try {
                const r = await api<any>("/api/finance/v2/policy", { method: "POST", body: JSON.stringify(form) });
                toast({ title: `Policy v${r.version} saved`, description: r.note }); reload();
              } catch (e: any) { setErr(e.message); }
              setBusy(false);
            }}>Save new version</Button>
          </div>
        </Panel>
      </div>
      <Panel title="Version history">
        <DataTable rows={data?.history || []} columns={[
          { key: "version", label: "Version", render: r => <span className="font-bold">v{r.version}</span> },
          { key: "threshold", label: "Threshold", render: r => `${CUR()}${inr2(r.threshold)}` },
          { key: "sla_hours", label: "SLA" }, { key: "receipt_due_days", label: "Receipt due" },
          { key: "created_by", label: "By" }, { key: "effective_from", label: "Effective" },
        ]} />
      </Panel>
    </div>
  );
}

/* ================================================================
   FEE MANAGEMENT — new tabs (PDF §13): Add-on Items, Concessions,
   Instalments, Refunds & Adjustments, Day-End Close
   ================================================================ */

/* ---- Add-on Items (§13) ---- */
export function AddonItemsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/fee/addons");
  const [add, setAdd] = React.useState(false);
  const [form, setForm] = React.useState<any>({ name: "", category: "Uniform", variant: "", price: "", gst_percent: 0, grades: "", stock: "" });
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const [cancel, setCancel] = React.useState<any>(null); const [cancelReason, setCancelReason] = React.useState("");
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const d = data || {};
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Catalogue items" value={d.kpis?.items ?? "—"} icon={Package} />
        <KpiCard label="Sales today" value={d.kpis?.sales_today ?? "—"} icon={Shirt} tone="bg-cyan-50 text-cyan-700" />
        <KpiCard label="Add-on revenue today" value={INR(d.kpis?.revenue_today)} icon={IndianRupee} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Add-on revenue (all time)" value={INR(d.kpis?.revenue_total)} icon={BadgeIndianRupee} tone="bg-violet-50 text-lx-ai" />
      </div>
      <Panel title="Add-on catalogue" subtitle="Uniform, stationery, books, ID card, transport pass, trips, exam & lab fees — sizes, price, GST, stock"
        actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => setAdd(true)}>Add item</Button>}>
        <DataTable rows={d.items || []} columns={[
          { key: "sku", label: "SKU", render: r => <span className="font-mono text-[11px] font-bold">{r.sku}</span> },
          { key: "name", label: "Item", render: r => <span><span className="block font-medium">{r.name}</span><span className="block text-[10.5px] text-slate-400">{r.category}{r.variant ? ` · ${r.variant}` : ""}{r.grades ? ` · ${r.grades}` : ""}</span></span> },
          { key: "price", label: "Price", render: r => `${CUR()}${inr2(r.price)}` },
          { key: "gst_percent", label: "GST", render: r => `${r.gst_percent}%` },
          { key: "stock", label: "Stock", render: r => r.stock == null ? "—" : <span className={r.stock <= 5 ? "font-semibold text-red-600" : ""}>{r.stock}</span> },
        ]} />
      </Panel>
      <Panel title="Recent add-on sales" subtitle="Sell from the student's Fee tab — pay now or add to the fee account; reversal only by credit note">
        <DataTable rows={d.sales || []} columns={[
          { key: "sale_no", label: "Sale", render: r => <span className="font-mono text-[11px] font-bold">{r.sale_no}</span> },
          { key: "student", label: "Student", render: r => <span><span className="block font-medium">{r.student}</span><span className="block text-[10.5px] text-slate-400">{r.admission_no} · {r.grade}</span></span> },
          { key: "total", label: "Total", render: r => <span className="font-semibold">{CUR()}{inr2(r.total)}</span> },
          { key: "mode", label: "Mode", render: r => r.pay_now ? `${r.mode}${r.reference ? ` · ${r.reference}` : ""}` : <span className="text-amber-700">Added to fee account</span> },
          { key: "receipt_no", label: "Receipt", render: r => r.receipt_no || "—" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "Completed" ? "Paid" : r.status} /> },
          { key: "sold_at", label: "Sold", render: r => (r.sold_at || "").slice(0, 10) },
          { key: "act", label: "", render: r => r.status === "Completed" && !r.pay_now ? <Button size="sm" variant="ghost" onClick={() => { setCancel(r); setCancelReason(""); }}>Cancel (credit note)</Button> : null },
        ]} empty={<EmptyState title="No add-on sales yet" description="Open a student's Fee tab and use Sell Item — uniform, stationery and more." />} />
      </Panel>

      <Modal open={add} onClose={() => setAdd(false)} title="Add catalogue item" eyebrow="Add-on Items"
        footer={<>
          <Button variant="outline" onClick={() => setAdd(false)}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={async () => {
            setBusy(true); setErr("");
            try {
              await api<any>("/api/finance/v2/fee/addons", { method: "POST", body: JSON.stringify({ ...form, price: Number(form.price), gst_percent: Number(form.gst_percent), stock: form.stock === "" ? undefined : Number(form.stock) }) });
              toast({ title: "Item added to the catalogue" }); setAdd(false); reload();
            } catch (e: any) { setErr(e.message); }
            setBusy(false);
          }}>Add item</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Winter Jacket" /></Field>
          <Field label="Category" required>
            <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
              {["Uniform", "Stationery", "Books", "ID Card", "Transport Pass", "Trips", "Exam Fee", "Lab Fee", "Other"].map(c => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Variant / size"><input className={inputCls} value={form.variant} onChange={e => setForm({ ...form, variant: e.target.value })} placeholder="e.g. Size M" /></Field>
          <Field label={`Price (${CUR()})`} required><input type="number" className={inputCls} value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="GST (%)"><input type="number" className={inputCls} value={form.gst_percent} onChange={e => setForm({ ...form, gst_percent: e.target.value })} /></Field>
          <Field label="Grades"><input className={inputCls} value={form.grades} onChange={e => setForm({ ...form, grades: e.target.value })} placeholder="e.g. Grades 6-10" /></Field>
          <Field label="Stock (blank = untracked)"><input type="number" className={inputCls} value={form.stock} onChange={e => setForm({ ...form, stock: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal open={!!cancel} onClose={() => setCancel(null)} title={`Cancel ${cancel?.sale_no}`} eyebrow="Credit note — sales are never deleted"
        footer={<>
          <Button variant="outline" onClick={() => setCancel(null)}>Keep sale</Button>
          <Button variant="danger" disabled={cancelReason.trim().length < 3} onClick={async () => {
            try {
              await api<any>(`/api/finance/v2/fee/sell/${cancel.id}/cancel`, { method: "POST", body: JSON.stringify({ reason: cancelReason }) });
              toast({ title: `${cancel.sale_no} cancelled`, description: "Credit note posted · stock restored" });
              setCancel(null); reload();
            } catch (e: any) { toast({ title: "Could not cancel", description: e.message, variant: "destructive" }); }
          }}>Post credit note</Button>
        </>}>
        <Field label="Cancellation reason" required><textarea rows={2} className={inputCls} value={cancelReason} onChange={e => setCancelReason(e.target.value)} /></Field>
        <p className="mt-2 text-[11.5px] text-slate-400">The unpaid invoice is voided, a credit-note ledger entry is posted and stock is restored. Paid sales must go through Refunds & Adjustments.</p>
      </Modal>
    </div>
  );
}

/* ---- Concessions (§13 / §14) ---- */
export function ConcessionsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/fee/concessions");
  const [decide, setDecide] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const d = data || {};
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Panel title="Concession & scholarship register" subtitle={`Cap: ${d.policy?.cap ?? 50}% of the fee base per student · apply from the student's Fee tab with an impact preview`}>
          <DataTable rows={d.rows || []} columns={[
            { key: "code", label: "Code", render: r => <span className="font-mono text-[11px] font-bold">{r.code}</span> },
            { key: "student", label: "Student", render: r => <span><span className="block font-medium">{r.student}</span><span className="block text-[10.5px] text-slate-400">{r.admission_no} · {r.grade}</span></span> },
            { key: "type", label: "Type" },
            { key: "value", label: "Value", render: r => r.basis === "percent" ? `${r.value}%` : `${CUR()}${inr2(r.value)}` },
            { key: "impact", label: "Impact", render: r => { let v: any = null; try { v = JSON.parse(r.impact_json || "{}").total_discount; } catch { } return v ? `${CUR()}${inr2(v)}` : "—"; } },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "act", label: "", render: r => r.status === "Proposed" ? <Button size="sm" variant="primary" onClick={() => { setDecide(r); setReason(""); }}>Review</Button> : null },
          ]} empty={<EmptyState title="No concessions yet" description="Apply a concession from Student > Fee with a before/after preview per term." />} />
        </Panel>
        <div className="space-y-4">
          <Panel title="Five concession types" subtitle="Values configurable; approvers per policy">
            <div className="space-y-2">
              {(d.types || []).map((t: any) => (
                <div key={t.type} className="rounded-xl border border-lx-border px-3.5 py-2.5">
                  <div className="text-[12.5px] font-bold text-lx-navy">{t.type}</div>
                  <div className="text-[11px] text-slate-500">{t.approver} · review {t.review.toLowerCase()}</div>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Scholarship budgets" subtitle="Approved concessions consume the programme budget (live disbursed)">
            <DataTable rows={d.scholarships || []} columns={[
              { key: "name", label: "Programme" },
              { key: "coverage_percent", label: "Cover", render: r => `${r.coverage_percent}%` },
              { key: "disbursed", label: "Disbursed", render: r => <span className="font-semibold">{CUR()}{inr2(r.disbursed)}</span> },
              { key: "budget", label: "Budget", render: r => `${CUR()}${inr2(r.budget)}` },
            ]} />
          </Panel>
        </div>
      </div>

      <Modal open={!!decide} onClose={() => setDecide(null)} title={`Review ${decide?.code}`} eyebrow={`${decide?.type} · ${decide?.basis === "percent" ? decide?.value + "%" : CUR() + inr2(decide?.value)}`}
        footer={<>
          <Button variant="outline" onClick={() => setDecide(null)}>Cancel</Button>
          <Button variant="danger" icon={XCircle} disabled={busy || reason.trim().length < 3} onClick={async () => {
            setBusy(true);
            try { await api<any>(`/api/finance/v2/fee/concessions/${decide.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "reject", reason }) }); toast({ title: `${decide.code} rejected` }); setDecide(null); reload(); }
            catch (e: any) { toast({ title: "Could not reject", description: e.message, variant: "destructive" }); }
            setBusy(false);
          }}>Reject</Button>
          <Button variant="primary" icon={CheckCircle2} disabled={busy} onClick={async () => {
            setBusy(true);
            try { await api<any>(`/api/finance/v2/fee/concessions/${decide.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "approve", reason }) }); toast({ title: `${decide.code} approved`, description: "Invoices recomputed · credit note posted" }); setDecide(null); reload(); }
            catch (e: any) { toast({ title: "Could not approve", description: e.message, variant: "destructive" }); }
            setBusy(false);
          }}>Approve</Button>
        </>}>
        {(() => { let imp: any = null; try { imp = JSON.parse(decide?.impact_json || "{}"); } catch { }
          return imp?.terms ? (
            <div className="space-y-2">
              {imp.terms.map((t: any) => (
                <div key={t.invoice_no} className="flex items-center justify-between rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[12px]">
                  <span><b>{t.invoice_no}</b> · {t.term} · base {CUR()}{inr2(t.base)}</span>
                  <span>{CUR()}{inr2(t.before)} <ArrowRight className="inline h-3 w-3 text-slate-400" /> <b className="text-lx-positive">{CUR()}{inr2(t.after)}</b></span>
                </div>
              ))}
              <div className={cn("rounded-xl border px-3.5 py-2.5 text-[12px] font-semibold", imp.within_cap ? "border-emerald-200 bg-emerald-50/60 text-emerald-800" : "border-amber-200 bg-amber-50/60 text-amber-800")}>
                Total impact {CUR()}{inr2(imp.total_discount)} · combined {imp.combined_pct}% of a {imp.cap}% cap {imp.within_cap ? "— within cap" : "— above cap, chairman approval required"}
              </div>
            </div>
          ) : <EmptyState title="No impact preview stored" />;
        })()}
        <div className="mt-3">
          <Field label="Decision note" hint="Required to reject">{reason ? undefined : undefined}
            <textarea rows={2} className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Sibling study certificate verified" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

/* ---- Instalments (§13) ---- */
export function InstalmentsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/fee/instalments");
  const [expand, setExpand] = React.useState<any>(null);
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-3">
      <Banner tone="info" title="Instalment plans per student / invoice">
        Plans are created from the student's Fee tab (Instalments action). Each instalment marked paid posts through the single Fee Ledger with its own receipt.
      </Banner>
      <Panel title="Plans">
        <DataTable rows={data?.plans || []} columns={[
          { key: "plan_no", label: "Plan", render: r => <span className="font-mono text-[11px] font-bold">{r.plan_no}</span> },
          { key: "student", label: "Student", render: r => <span><span className="block font-medium">{r.student}</span><span className="block text-[10.5px] text-slate-400">{r.admission_no}</span></span> },
          { key: "invoice_no", label: "Invoice" },
          { key: "count", label: "Parts" },
          { key: "inv_balance", label: "Balance", render: r => `${CUR()}${inr2(r.inv_balance)}` },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "Active" ? "In Progress" : r.status} /> },
          { key: "act", label: "", render: r => <Button size="sm" variant="ghost" onClick={() => setExpand(expand?.id === r.id ? null : r)}>View parts</Button> },
        ]} empty={<EmptyState title="No instalment plans" />} />
      </Panel>
      {expand && (
        <Panel title={`${expand.plan_no} — instalments`} subtitle={`${expand.invoice_no} · late fee as per the structure`}>
          <DataTable rows={(() => { try { return JSON.parse(expand.instalments_json || "[]"); } catch { return []; } })()} rowKey={(r) => String(r.no)} columns={[
            { key: "no", label: "#" },
            { key: "due", label: "Due" },
            { key: "amount", label: "Amount", render: r => `${CUR()}${inr2(r.amount)}` },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status === "Paid" ? "Paid" : "Pending"} /> },
            { key: "receipt_no", label: "Receipt", render: r => r.receipt_no || "—" },
            { key: "act", label: "", render: r => r.status !== "Paid" ? (
              <Button size="sm" variant="soft" onClick={async () => {
                try {
                  const res = await api<any>(`/api/finance/v2/fee/instalments/${expand.id}/mark`, { method: "POST", body: JSON.stringify({ index: r.no, status: "Paid", mode: "Online" }) });
                  toast({ title: `Instalment ${r.no} paid`, description: `Receipt ${res.receipt_no}` });
                  const fresh = (await api<any>("/api/finance/v2/fee/instalments")).plans.find((p: any) => p.id === expand.id);
                  setExpand(fresh || null); reload();
                } catch (e: any) { toast({ title: "Could not mark paid", description: e.message, variant: "destructive" }); }
              }}>Mark paid</Button>
            ) : null },
          ]} />
        </Panel>
      )}
    </div>
  );
}

/* ---- Refunds & Adjustments (§13) ---- */
export function RefundsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/fee/refunds");
  const [pay, setPay] = React.useState<any>(null);
  const [payForm, setPayForm] = React.useState({ mode: "UPI", reference: "" });
  const [busy, setBusy] = React.useState(false);
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-3">
      <Banner tone="info" title="Excess payment, withdrawal, deposits — approval, mode, voucher">
        Refunds are requested from the student's Fee tab, approved by the Principal role, and paid with a payment voucher — never a silent reversal.
      </Banner>
      <Panel title="Refund requests">
        <DataTable rows={data?.refunds || []} columns={[
          { key: "request_code", label: "Refund", render: r => <span className="font-mono text-[11px] font-bold">{r.request_code || `#${r.id}`}</span> },
          { key: "student", label: "Student", render: r => <span><span className="block font-medium">{r.student}</span><span className="block text-[10.5px] text-slate-400">{r.admission_no} · {r.invoice_no}</span></span> },
          { key: "receipt_no", label: "Paid against" },
          { key: "amount", label: "Amount", render: r => <span className="font-semibold">{CUR()}{inr2(r.amount)}</span> },
          { key: "reason", label: "Reason", render: r => <span className="line-clamp-1 max-w-[220px]">{r.reason}</span> },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "refund_pending" ? "Pending" : r.status} /> },
          { key: "approved_by", label: "Approved by" },
          { key: "mode", label: "Mode" },
          { key: "act", label: "", render: r => r.status === "Approved" ? <Button size="sm" variant="primary" onClick={() => { setPay(r); setPayForm({ mode: "UPI", reference: "" }); }}>Pay refund</Button> : null },
        ]} empty={<EmptyState title="No refund requests" />} />
      </Panel>
      <Modal open={!!pay} onClose={() => setPay(null)} title={`Pay ${pay?.request_code}`} eyebrow={`${CUR()}${inr2(pay?.amount)} · ${pay?.student}`}
        footer={<>
          <Button variant="outline" onClick={() => setPay(null)}>Cancel</Button>
          <Button variant="primary" disabled={busy || (payForm.mode !== "Cash" && !payForm.reference)} onClick={async () => {
            setBusy(true);
            try {
              const r = await api<any>(`/api/finance/v2/fee/refunds/${pay.id}/pay`, { method: "POST", body: JSON.stringify(payForm) });
              toast({ title: "Refund paid", description: `Voucher ${r.voucher_no}` });
              setPay(null); reload();
            } catch (e: any) { toast({ title: "Could not pay", description: e.message, variant: "destructive" }); }
            setBusy(false);
          }}>Pay & post voucher</Button>
        </>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Mode" required>
            <select className={inputCls} value={payForm.mode} onChange={e => setPayForm({ ...payForm, mode: e.target.value })}>
              {["Cash", "UPI", "Bank transfer", "Cheque"].map(m => <option key={m}>{m}</option>)}
            </select>
          </Field>
          {payForm.mode !== "Cash" && <Field label="Reference" required><input className={inputCls} value={payForm.reference} onChange={e => setPayForm({ ...payForm, reference: e.target.value })} /></Field>}
        </div>
      </Modal>
    </div>
  );
}

/* ---- Day-End Close (§13) ---- */
export function DayEndTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/fee/day-end");
  const [counted, setCounted] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const t = data?.today || {};
  const variance = counted === "" ? null : Number(counted) - rd(t.expected_cash);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Collected today (all modes)" value={INR(t.collected)} icon={IndianRupee} />
        <KpiCard label="System cash (expected)" value={INR(t.expected_cash)} icon={Wallet} context={`${t.cash_txns ?? 0} cash receipts`} tone="bg-cyan-50 text-cyan-700" />
        <KpiCard label="Today's status" value={t.locked ? "Locked" : "Open"} icon={t.locked ? Lock : Clock} tone={t.locked ? "bg-emerald-50 text-lx-positive" : "bg-amber-50 text-lx-attention"} />
        <KpiCard label="Drawer variance" value={variance === null ? "—" : INR(variance)} icon={Scale} tone={variance !== null && Math.abs(variance) > 0.01 ? "bg-red-50 text-red-600" : "bg-emerald-50 text-lx-positive"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Close today" subtitle="Counter cash vs system — variance needs a written reason; the day locks after closing">
          {t.locked ? <Banner tone="success" title="Today is closed and locked">Reopen requires an audited reversal — the record is immutable.</Banner> : (
            <>
              {err && <Banner tone="danger">{err}</Banner>}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={`Counted cash from drawer (${CUR()})`} required>
                  <input type="number" className={inputCls} value={counted} onChange={e => setCounted(e.target.value)} placeholder={String(t.expected_cash ?? 0)} />
                </Field>
                <Field label="Variance reason" hint={variance !== null && Math.abs(variance) > 0.01 ? `Required — ${CUR()}${inr2(variance)} variance` : "Only needed when the counts differ"}>
                  <input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Change float kept for tomorrow" />
                </Field>
              </div>
              <div className="mt-3">
                <Button variant="primary" icon={Lock} disabled={busy || counted === ""} onClick={async () => {
                  setBusy(true); setErr("");
                  try {
                    const r = await api<any>("/api/finance/v2/fee/day-end", { method: "POST", body: JSON.stringify({ counted_cash: Number(counted), variance_reason: reason }) });
                    toast({ title: "Day closed & locked", description: `Expected ${CUR()}${inr2(r.expected)} · counted ${CUR()}${inr2(r.counted)} · variance ${CUR()}${inr2(r.variance)}` });
                    reload();
                  } catch (e: any) { setErr(e.message); }
                  setBusy(false);
                }}>Close & lock the day</Button>
              </div>
            </>
          )}
          <div className="mt-3 rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[11.5px] text-slate-600">
            <b>Today by mode:</b> {(t.by_mode || []).map((m: any) => `${m.mode}: ${CUR()}${inr2(m.amount)} (${m.txns ?? m.c})`).join(" · ") || "no collections yet"}
          </div>
        </Panel>
        <Panel title="Close history">
          <DataTable rows={data?.closes || []} columns={[
            { key: "close_date", label: "Date" }, { key: "counter", label: "Counter" },
            { key: "expected_cash", label: "System cash", render: r => `${CUR()}${inr2(r.expected_cash)}` },
            { key: "counted_cash", label: "Counted", render: r => `${CUR()}${inr2(r.counted_cash)}` },
            { key: "variance", label: "Variance", render: r => <span className={cn("font-semibold", Math.abs(rd(r.variance)) > 0.01 ? "text-red-600" : "text-lx-positive")}>{CUR()}{inr2(r.variance)}</span> },
            { key: "closed_by", label: "Closed by" },
            { key: "status", label: "Status", render: r => <StatusChip status="Locked" /> },
          ]} empty={<EmptyState title="No day-end closes yet" />} />
        </Panel>
      </div>
    </div>
  );
}

/* ================================================================
   REPORT CENTRE (PDF §11) — catalogue, periods, preview, exports,
   vault, schedules, Board Audit Pack
   ================================================================ */
function ReportDocPage({ run, school, page, ofPages, signature = true }: { run: any; school: any; page?: string; ofPages?: string; signature?: boolean }) {
  return (
    <DocPage>
      <div className="flex items-start justify-between border-b-2 border-[#172B55] pb-3">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#273FA8] to-[#172B55] text-[16px] font-black text-white">SO</div>
          <div>
            <div className="text-[15px] font-black text-[#172B55]">{school?.invoice_school_name || "Silver Oak High School"}</div>
            <div className="text-[10px] text-slate-500">{school?.official_address}</div>
            <div className="text-[9.5px] text-slate-400">{school?.registration_no}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[13px] font-black uppercase tracking-[0.14em] text-[#172B55]">{run.title}</div>
          <div className="mt-0.5 text-[10.5px] text-slate-500">{run.period?.label || run.period_label}</div>
          <div className="font-mono text-[10px] text-slate-500">{run.report_no} · SHA-256 {String(run.sha256 || "").slice(0, 12)}…</div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
        <span>Generated by {run.generated_by} · {String(run.generated_at || "").slice(0, 16)} (school timezone)</span>
        <span>Amounts in INR · every total reconciles with the dashboards for the same filters</span>
      </div>
      <table className="mt-3 w-full border-collapse text-left">
        <thead>
          <tr className="border-b-2 border-[#172B55]">
            {(run.columns || []).map((c: any) => <th key={c.key} className={cn("whitespace-nowrap px-2 py-1.5 text-[10px] font-bold uppercase tracking-wide text-[#172B55]", c.money && "text-right")}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {(run.rows || []).slice(0, 26).map((row: any, i: number) => (
            <tr key={i} className="border-b border-slate-200/70">
              {(run.columns || []).map((c: any) => (
                <td key={c.key} className={cn("px-2 py-1.5 text-[11px] text-slate-700", c.money && "text-right tabular-nums font-semibold")}>
                  {c.money ? (row[c.key] == null ? "—" : `${CUR()}${inr2(row[c.key])}`) : String(row[c.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(run.rows || []).length > 26 && <div className="mt-1 text-right text-[10px] italic text-slate-400">… {(run.rows || []).length - 26} more rows in the full export (CSV / print includes all)</div>}
      {run.totals && (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {Object.entries(run.totals).map(([k, v]) => (
            <div key={k} className="rounded-lg border border-slate-200 bg-[#F4F6FB] px-3 py-1.5 text-[11px]">
              <span className="font-bold uppercase tracking-wide text-slate-500">{k.replace(/_/g, " ")} </span>
              <span className="font-bold text-[#172B55]">{typeof v === "number" ? `${CUR()}${inr2(v)}` : String(v)}</span>
            </div>
          ))}
        </div>
      )}
      {run.reconcile_note && <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-1.5 text-[10.5px] text-emerald-800">Reconciliation: {run.reconcile_note}</div>}
      {signature && (
        <div className="mt-10 grid grid-cols-4 gap-4">
          {["Prepared by — Finance Officer", "Verified by — Accountant", "Approved by — Principal", "Received by — Chairman / Board"].map(s => (
            <div key={s} className="border-t border-slate-400 pt-1 text-center text-[9px] font-medium text-slate-500">{s}</div>
          ))}
        </div>
      )}
      <div className="mt-4 border-t border-slate-200 pt-1.5 text-center text-[9px] text-slate-400">
        {run.report_no} · {page || "Page 1"} of {ofPages || "1"} · filters echoed above · DRAFT watermark applies until the period is closed
      </div>
    </DocPage>
  );
}

export function ReportCentreView() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/reports");
  const [sel, setSel] = React.useState("day-book");
  const [period, setPeriod] = React.useState("this_month");
  const [custom, setCustom] = React.useState({ from: "", to: "" });
  const [run, setRun] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [preview, setPreview] = React.useState(false);
  const [pack, setPack] = React.useState<any>(null);
  const [packPreview, setPackPreview] = React.useState(false);
  const [schedule, setSchedule] = React.useState(false);
  const [schedForm, setSchedForm] = React.useState({ cadence: "Daily 6 pm", email: "accounts@silveroakhigh.edu.in" });

  const doRun = async () => {
    setBusy(true);
    try {
      const r = await api<any>("/api/finance/v2/reports/run", { method: "POST", body: JSON.stringify({ report_key: sel, period, from: custom.from || undefined, to: custom.to || undefined }) });
      setRun(r); setPreview(true);
      toast({ title: `${r.report_no} generated`, description: `${r.rows.length} rows · ${r.period.label}` });
    } catch (e: any) { toast({ title: "Report failed", description: e.message, variant: "destructive" }); }
    setBusy(false);
  };
  const buildPack = async () => {
    setBusy(true);
    try {
      const r = await api<any>("/api/finance/v2/reports/board-pack", { method: "POST", body: JSON.stringify({ period }) });
      setPack(r); setPackPreview(true);
      toast({ title: `${r.report_no} — Board Audit Pack`, description: "6 sections · index, summary, statements, registers, exceptions, audit extract" });
    } catch (e: any) { toast({ title: "Board pack failed", description: e.message, variant: "destructive" }); }
    setBusy(false);
  };
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const d = data || {};
  const catalogue = d.catalogue || [];
  const def = catalogue.find((c: any) => c.key === sel) || {};
  const school = { invoice_school_name: "Silver Oak High School", official_address: "12 Silver Oak Avenue, Indiranagar, Bengaluru 560038, Karnataka", registration_no: "Affiliation No. 1130457 · Reg. KA/EDU/2004/0417" };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-lx-navy"><BookOpenCheck className="h-5 w-5 text-lx-primary" />Report Centre</h1>
          <p className="text-[13px] text-lx-ink">Day / week / month / term / academic year / FY — PDF with logo, Excel-ready CSV, vault with hashes, Board Audit Pack</p>
        </div>
        <Button variant="primary" icon={Download} disabled={busy} onClick={buildPack}>{busy ? "Building…" : "Board Audit Pack"}</Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* Catalogue */}
        <Panel title="Report catalogue" subtitle="16 saved report definitions — identical totals to the matching dashboard card">
          <div className="grid gap-2 sm:grid-cols-2">
            {catalogue.map((c: any) => (
              <button key={c.key} onClick={() => { setSel(c.key); setRun(null); }}
                className={cn("rounded-xl border px-3.5 py-3 text-left transition-all hover:-translate-y-px hover:shadow-[0_6px_16px_rgba(23,43,85,0.10)]", sel === c.key ? "border-lx-primary bg-lx-selected/50" : "border-lx-border bg-white")}>
                <div className="text-[12.5px] font-bold text-lx-navy">{c.title}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {c.formats.map((f: string) => <span key={f} className="rounded border border-lx-border bg-white px-1.5 py-px text-[9.5px] font-bold text-slate-500">{f}</span>)}
                  <span className="rounded border border-lx-border bg-lx-soft/60 px-1.5 py-px text-[9.5px] font-medium text-slate-400">{c.periods.length} periods</span>
                </div>
              </button>
            ))}
          </div>
        </Panel>

        {/* Controls */}
        <div className="space-y-4">
          <Panel title="Run a report">
            <div className="space-y-3">
              <Field label="Report"><div className="rounded-lg border border-lx-border bg-lx-soft/40 px-3 py-2 text-[12.5px] font-semibold text-lx-navy">{def.title || "—"}</div></Field>
              <Field label="Period" required>
                <select className={inputCls} value={period} onChange={e => setPeriod(e.target.value)}>
                  {(d.periods || []).filter((p: any) => !def.periods || def.periods.includes(p.key)).map((p: any) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
              </Field>
              {period === "custom" && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label="From" required><input type="date" className={inputCls} value={custom.from} onChange={e => setCustom({ ...custom, from: e.target.value })} /></Field>
                  <Field label="To" required><input type="date" className={inputCls} value={custom.to} onChange={e => setCustom({ ...custom, to: e.target.value })} /></Field>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" icon={RefreshCw} disabled={busy} onClick={doRun}>{busy ? "Running…" : "Run & preview"}</Button>
                {run && <Button variant="outline" icon={Printer} onClick={() => setPreview(true)}>Preview PDF</Button>}
              </div>
              {run && (
                <div className="rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[11.5px]">
                  <div className="font-bold text-lx-navy">{run.report_no}</div>
                  <div className="text-slate-500">{run.rows.length} rows · {run.period.label}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <a href={apiUrl(`/api/finance/v2/reports/export?run=${run.report_no}`)} download={`${run.report_no}.csv`}
                      className="inline-flex items-center gap-1 rounded-lg border border-lx-border bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-lx-navy hover:border-[#B9C8EA]"><Download className="h-3.5 w-3.5" />Excel / CSV</a>
                    <Button size="sm" variant="outline" icon={Share2} onClick={async () => {
                      const r = await api<any>(`/api/finance/v2/reports/${run.id}/share`, { method: "POST", body: JSON.stringify({ days: 7 }) });
                      toast({ title: "Share link created", description: `Valid ${r.expires_days} days · recipients sign in with a finance role` });
                      reload();
                    }}>Share (7d)</Button>
                    <Button size="sm" variant="outline" icon={CalendarClock} onClick={() => setSchedule(true)}>Schedule</Button>
                  </div>
                </div>
              )}
            </div>
          </Panel>
          <Panel title="Vault — saved runs" subtitle="Every run keeps its filters, hash and actor">
            <DataTable rows={d.runs || []} columns={[
              { key: "report_no", label: "Report ID", render: r => <span className="font-mono text-[10.5px] font-bold">{r.report_no}</span> },
              { key: "title", label: "Report", render: r => <span><span className="block font-medium">{r.title}</span><span className="block text-[10px] text-slate-400">{r.period_label} · {r.generated_by}</span></span> },
              { key: "rows_count", label: "Rows" },
              { key: "sha256", label: "SHA-256", render: r => <span className="font-mono text-[10px] text-slate-400">{String(r.sha256 || "").slice(0, 10)}…</span> },
            ]} empty={<EmptyState title="Vault is empty" description="Run a report — it is saved here with its hash." />} />
            {(d.schedules || []).length > 0 && (
              <div className="mt-3 rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[11px] text-slate-600">
                <b>Scheduled:</b> {(d.schedules || []).map((s: any) => `${s.note} → ${s.email || "vault"}`).join(" · ")}
              </div>
            )}
          </Panel>
        </div>
      </div>

      <DocPreview open={preview && !!run} onClose={() => setPreview(false)} title={run?.title || ""} meta={run ? [run.report_no, run.period?.label, `${run.rows.length} rows`] : []}
        pages={run ? [<ReportDocPage key="r" run={run} school={school} />] : []}
        footerNote="PDF prints on school letterhead with repeating headers, right-aligned Indian-format amounts, subtotals and signature blocks. CSV opens in Excel with the same filters and totals." />

      {/* Board Audit Pack preview — 6 sections */}
      <DocPreview open={packPreview && !!pack} onClose={() => setPackPreview(false)} title={`Board Audit Pack ${pack?.report_no || ""}`} meta={pack ? [pack.period?.label, "6 sections", pack.sha256?.slice(0, 12) + "…"] : []}
        pages={pack ? [
          <DocPage key="cover">
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#273FA8] to-[#172B55] text-[22px] font-black text-white">SO</div>
              <div className="mt-4 text-[22px] font-black text-[#172B55]">Board Audit Pack</div>
              <div className="text-[13px] text-slate-500">{pack.school?.invoice_school_name || "Silver Oak High School"} · {pack.period.label}</div>
              <div className="mt-4 w-72 rounded-xl border border-lx-border bg-[#F4F6FB] px-4 py-3 text-left text-[11.5px] text-slate-600">
                <div className="font-bold text-lx-navy">Contents</div>
                {pack.sections.map((s: any, i: number) => <div key={s.key} className="flex justify-between"><span>{i + 1}. {s.title}</span><span className="text-slate-400">p.{i + 2}</span></div>)}
                <div className="mt-2 flex justify-between border-t border-lx-border pt-1.5 text-[10.5px]"><span>Prepared by {pack.sections[0] && "Finance"}</span><span className="font-mono">{pack.report_no}</span></div>
              </div>
              <div className="mt-6 flex items-center gap-2 text-[10px] text-slate-400"><QrCode className="h-3.5 w-3.5" /> Verification QR + hash on every page footer</div>
            </div>
          </DocPage>,
          <DocPage key="summary">
            <div className="text-[14px] font-black uppercase tracking-wide text-[#172B55]">2 · Executive summary</div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {[["Collections (period)", pack.sections[0].data.collections], ["Spend (period)", pack.sections[0].data.spend], ["Net position", pack.sections[0].data.net], ["Budget utilisation", pack.sections[0].data.budget_utilization], ["Receipts outstanding", pack.sections[0].data.receipts_outstanding + " advances"]].map(([k, v]) => (
                <div key={k as string} className="rounded-xl border border-lx-border bg-[#F4F6FB] px-4 py-3">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{k}</div>
                  <div className="text-[17px] font-black text-[#172B55]">{typeof v === "number" ? `${CUR()}${inr2(v)}` : String(v)}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">Top variances</div>
            <table className="mt-1 w-full text-left">
              <tbody>
                {pack.sections[0].data.top_variances.map((v: any) => (
                  <tr key={v.line} className="border-b border-slate-200/70">
                    <td className="px-2 py-1.5 text-[11.5px] font-semibold text-slate-700">{v.line}</td>
                    <td className={cn("px-2 py-1.5 text-right text-[11.5px] font-bold", v.variance < 0 ? "text-red-600" : "text-emerald-700")}>{CUR()}{inr2(v.variance)}</td>
                    <td className="px-2 py-1.5 text-right text-[11.5px] text-slate-500">{v.pct}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DocPage>,
          <DocPage key="depts">
            <div className="text-[14px] font-black uppercase tracking-wide text-[#172B55]">3 · Department statements</div>
            <table className="mt-3 w-full text-left">
              <thead><tr className="border-b-2 border-[#172B55]">{["Cost centre", "Category", "Allocated", "Committed", "Spent", "Remaining"].map(h => <th key={h} className="px-2 py-1.5 text-[10px] font-bold uppercase text-[#172B55]">{h}</th>)}</tr></thead>
              <tbody>
                {pack.sections[1].data.map((b: any) => (
                  <tr key={b.id} className="border-b border-slate-200/70">
                    <td className="px-2 py-1.5 text-[11px] font-semibold">{b.cost_center}</td>
                    <td className="px-2 py-1.5 text-[11px]">{b.category}</td>
                    <td className="px-2 py-1.5 text-right text-[11px] tabular-nums">{CUR()}{inr2(b.budgeted)}</td>
                    <td className="px-2 py-1.5 text-right text-[11px] tabular-nums">{CUR()}{inr2(b.committed)}</td>
                    <td className="px-2 py-1.5 text-right text-[11px] tabular-nums">{CUR()}{inr2(b.actual)}</td>
                    <td className={cn("px-2 py-1.5 text-right text-[11px] font-bold tabular-nums", b.remaining < 0 ? "text-red-600" : "text-emerald-700")}>{CUR()}{inr2(b.remaining)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DocPage>,
          <DocPage key="registers">
            <div className="text-[14px] font-black uppercase tracking-wide text-[#172B55]">4 · Registers</div>
            {Object.entries(pack.sections[2].data).map(([k, rows]: any) => (
              <div key={k} className="mt-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{k.replace(/_/g, " ")} <span className="font-normal text-slate-400">({rows.length} rows)</span></div>
                {rows.slice(0, 4).map((r: any, i: number) => (
                  <div key={i} className="border-b border-slate-200/60 py-1 text-[10.5px] text-slate-600">{Object.values(r).slice(0, 5).map(v => String(v ?? "—")).join(" · ")}</div>
                ))}
              </div>
            ))}
          </DocPage>,
          <DocPage key="exceptions">
            <div className="text-[14px] font-black uppercase tracking-wide text-[#172B55]">5 · Exceptions</div>
            {Object.entries(pack.sections[3].data).map(([k, rows]: any) => (
              <div key={k} className="mt-3 rounded-xl border border-lx-border px-3.5 py-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{k.replace(/_/g, " ")} <span className={cn("ml-1 rounded-full px-1.5 py-px text-[10px]", rows.length ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700")}>{rows.length}</span></div>
                {rows.slice(0, 3).map((r: any, i: number) => <div key={i} className="mt-0.5 text-[10.5px] text-slate-600">{Object.values(r).slice(0, 4).map(v => String(v ?? "—")).join(" · ")}</div>)}
              </div>
            ))}
          </DocPage>,
          <DocPage key="audit">
            <div className="text-[14px] font-black uppercase tracking-wide text-[#172B55]">6 · Audit extract & verification</div>
            <div className={cn("mt-3 rounded-xl border px-4 py-3 text-[12px] font-semibold", pack.sections[4].data.verification.ok ? "border-emerald-200 bg-emerald-50/60 text-emerald-800" : "border-red-200 bg-red-50/60 text-red-700")}>
              Hash chain: {pack.sections[4].data.verification.ok ? "VERIFIED" : `BROKEN at event #${pack.sections[4].data.verification.broken_at}`} — {pack.sections[4].data.verification.checked} events re-computed.
            </div>
            <div className="mt-3 space-y-1">
              {pack.sections[4].data.events.slice(0, 22).map((ev: any) => (
                <div key={ev.id ?? ev.created_at} className="flex gap-2 border-b border-slate-200/60 py-1 text-[10.5px]">
                  <span className="w-[110px] shrink-0 text-slate-400">{String(ev.created_at || "").slice(5, 16)}</span>
                  <span className="w-[150px] shrink-0 font-semibold text-lx-navy">{ev.action}</span>
                  <span className="w-[110px] shrink-0 text-slate-500">{ev.actor}</span>
                  <span className="truncate text-slate-400">{ev.reason || ""}</span>
                </div>
              ))}
            </div>
            <div className="mt-8 grid grid-cols-4 gap-4">
              {["Prepared by — Finance Officer", "Verified by — Accountant", "Approved by — Principal", "Received by — Chairman / Board"].map(s => <div key={s} className="border-t border-slate-400 pt-1 text-center text-[9px] font-medium text-slate-500">{s}</div>)}
            </div>
          </DocPage>,
        ] : []}
        footerNote="One click, board-ready: index, executive summary, department statements, registers, exceptions and the verified audit extract — every figure reconciles with the dashboards." />

      <Modal open={schedule} onClose={() => setSchedule(false)} title="Schedule report" eyebrow={def.title}
        footer={<>
          <Button variant="outline" onClick={() => setSchedule(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            await api<any>("/api/finance/v2/reports/schedule", { method: "POST", body: JSON.stringify({ report_key: sel, cadence: schedForm.cadence, email: schedForm.email }) });
            toast({ title: "Scheduled", description: `${def.title} — ${schedForm.cadence} → ${schedForm.email}` });
            setSchedule(false); reload();
          }}>Schedule</Button>
        </>}>
        <div className="grid gap-3">
          <Field label="Cadence" required>
            <select className={inputCls} value={schedForm.cadence} onChange={e => setSchedForm({ ...schedForm, cadence: e.target.value })}>
              {["Daily 6 pm", "Weekly Monday", "Monthly 1st", "Term-end"].map(c => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Email to"><input className={inputCls} value={schedForm.email} onChange={e => setSchedForm({ ...schedForm, email: e.target.value })} /></Field>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">Scheduled runs land in the vault with their own report ID and hash — nothing is silently overwritten.</p>
      </Modal>
    </div>
  );
}

/* ================================================================
   AUDIT TRAIL (PDF §12) — hash-chained events + tamper evidence
   ================================================================ */
export function AuditTrailView() {
  const [q, setQ] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/finance/v2/audit?q=${encodeURIComponent(q)}`);
  const [verify, setVerify] = React.useState<any>(null);
  const [expanded, setExpanded] = React.useState<number | null>(null);
  if (loading && !data) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const d = data || {};
  const v = verify || d.verification || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-lx-navy"><History className="h-5 w-5 text-lx-primary" />Audit Trail</h1>
          <p className="text-[13px] text-lx-ink">Every finance action, tamper-evident — hash = SHA-256(previous hash + event). Nightly re-verification.</p>
        </div>
        <Button variant="primary" icon={ShieldCheck} onClick={async () => { setVerify(await api<any>("/api/finance/v2/audit/verify", { method: "POST" })); reload(); }}>Verify chain now</Button>
      </div>

      <div className={cn("rounded-2xl border px-4 py-3.5", v.ok ? "border-emerald-200 bg-emerald-50/70" : "border-red-200 bg-red-50/70")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {v.ok ? <ShieldCheck className="h-6 w-6 text-emerald-600" /> : <ShieldAlert className="h-6 w-6 text-red-600" />}
            <div>
              <div className={cn("text-[14px] font-bold", v.ok ? "text-emerald-800" : "text-red-700")}>{v.ok ? "Hash chain intact" : `Chain broken at event #${v.broken_at}`}</div>
              <div className="text-[12px] text-slate-600">{v.note || "—"}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[22px] font-black text-lx-navy">{v.checked ?? 0}</div>
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">events re-computed</div>
          </div>
        </div>
      </div>

      <Panel title="Finance events" subtitle="Request created · approved · rejected · advice issued · vouchers · payments · receipts · settlements · budgets · policy · reports"
        actions={<SearchInput value={q} onChange={setQ} placeholder="Search actor, action, entity, reason…" className="w-64" />}>
        <DataTable rows={d.events || []} rowKey={(r) => String(r.id)} onRowClick={(r) => setExpanded(expanded === r.id ? null : r.id)} columns={[
          { key: "created_at", label: "Time", render: r => <span className="text-[11px] text-slate-500">{String(r.created_at || "").slice(0, 16)}</span> },
          { key: "actor", label: "Actor", render: r => <span><span className="block font-semibold">{r.actor}</span><span className="block text-[10px] text-slate-400">{r.role}</span></span> },
          { key: "action", label: "Action", render: r => <span className="rounded-md bg-lx-selected px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-lx-primary">{r.action}</span> },
          { key: "entity", label: "Entity", render: r => <span className="text-[11.5px]">{r.entity} <span className="font-mono text-slate-400">{r.entity_id}</span></span> },
          { key: "reason", label: "Reason", render: r => <span className="line-clamp-1 max-w-[240px] text-[11.5px] text-slate-500">{r.reason || "—"}</span> },
          { key: "hash", label: "Hash", render: r => <span className="font-mono text-[10px] text-slate-400">{String(r.hash || "").slice(0, 10)}…</span> },
        ]} empty={<EmptyState title="No events match" />} />
        {expanded != null && (() => {
          const ev = (d.events || []).find((x: any) => x.id === expanded);
          if (!ev) return null;
          return (
            <div className="mt-3 rounded-xl border border-lx-border bg-lx-soft/40 px-4 py-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Event #{ev.id} — before / after</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {[["Before", ev.before_json], ["After", ev.after_json]].map(([k, json]) => (
                  <div key={k as string} className="rounded-lg border border-lx-border bg-white px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400">{k}</div>
                    <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] leading-relaxed text-slate-600">{json ? JSON.stringify(JSON.parse(json), null, 1) : "—"}</pre>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </Panel>

      <Banner tone="info" title="Immutability rule">
        No financial record is deleted or overwritten. Mistakes are fixed with a reversal plus a new entry, each with a reason and approver — this is what lets the board trust the history. Vouchers reverse (never delete); sales cancel by credit note; days lock at close.
      </Banner>
    </div>
  );
}




/* ================================================================
   STUDENT FEE SECTION (PDF §14 / Figure 5) — Sell Item, Apply
   Concession with impact preview, instalments, refunds, sub-tabs
   ================================================================ */
function SellItemModal({ open, onClose, student, items, onDone }: { open: boolean; onClose: () => void; student: any; items: any[]; onDone: () => void }) {
  const [cart, setCart] = React.useState<any[]>([]);
  const [payNow, setPayNow] = React.useState(true);
  const [mode, setMode] = React.useState("Cash");
  const [reference, setReference] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [receipt, setReceipt] = React.useState<any>(null);
  const lines = items.map(it => {
    const q = cart.find(c => c.item_id === it.id)?.qty || 0;
    const gross = rd(it.price) * q, tax = gross * rd(it.gst_percent) / 100;
    return { ...it, qty: q, total: Math.round((gross + tax) * 100) / 100 };
  });
  const total = Math.round(lines.reduce((a, l) => a + l.total, 0) * 100) / 100;
  return (
    <Modal open={open} onClose={onClose} wide title="Sell Item" eyebrow={`${student?.name} · ${student?.admission_no} · ${student?.grade}-${student?.section}`}
      footer={receipt ? <Button variant="primary" onClick={onClose}>Done</Button> : <>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={IndianRupee} disabled={busy || total <= 0 || (payNow && mode !== "Cash" && !reference)} onClick={async () => {
          setBusy(true); setErr("");
          try {
            const r = await api<any>("/api/finance/v2/fee/sell", { method: "POST", body: JSON.stringify({
              student_id: student.id, pay_now: payNow, mode, reference: reference || undefined,
              lines: lines.filter(l => l.qty > 0).map(l => ({ item_id: l.id, qty: l.qty, variant: l.variant })),
            }) });
            setReceipt(r); onDone();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>{payNow ? "Sell & collect" : "Add to fee account"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      {receipt ? (
        <div className="space-y-3">
          <Banner tone="success" title={`${receipt.sale_no} — sold`}>
            Invoice {receipt.invoice_no}{receipt.receipt_no ? ` · receipt ${receipt.receipt_no}` : " — added to the fee account"}. Visible in Student Fee, Fee Management (Invoices / Add-on Items) and Reports.
          </Banner>
          <DataTable rows={receipt.lines || []} columns={[
            { key: "name", label: "Item" }, { key: "qty", label: "Qty" },
            { key: "unit_price", label: "Unit", render: (r: any) => `${CUR()}${inr2(r.unit_price)}` },
            { key: "tax", label: "GST", render: (r: any) => `${CUR()}${inr2(r.tax)}` },
            { key: "total", label: "Total", render: (r: any) => <b>{CUR()}{inr2(r.total)}</b> },
          ]} />
          <div className="text-right text-[14px] font-bold text-lx-navy">Total {CUR()}{inr2(receipt.total)}</div>
        </div>
      ) : (
        <>
          <div className="grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
            {items.map(it => {
              const inCart = cart.find(c => c.item_id === it.id);
              return (
                <div key={it.id} className={cn("rounded-xl border px-3.5 py-2.5", inCart ? "border-lx-primary bg-lx-selected/40" : "border-lx-border")}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[12.5px] font-bold text-lx-navy">{it.name}</div>
                      <div className="text-[10.5px] text-slate-400">{it.category}{it.variant ? ` · ${it.variant}` : ""} · GST {it.gst_percent}%{it.stock != null ? ` · stock ${it.stock}` : ""}</div>
                      <div className="mt-0.5 text-[13px] font-bold text-lx-primary">{CUR()}{inr2(it.price)}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button aria-label={`Remove one ${it.name}`} className="h-7 w-7 rounded-lg border border-lx-border text-[14px] font-bold text-lx-navy disabled:opacity-40" disabled={!inCart}
                        onClick={() => setCart(c => c.filter(x => x.item_id !== it.id))}>×</button>
                      {inCart && <span className="w-6 text-center text-[13px] font-bold">{inCart.qty}</span>}
                      <button aria-label={`Add one ${it.name}`} className="h-7 w-7 rounded-lg border border-lx-primary bg-lx-selected text-[14px] font-bold text-lx-primary"
                        onClick={() => setCart(c => [...c.filter(x => x.item_id !== it.id), { item_id: it.id, qty: (inCart?.qty || 0) + 1 }])}>+</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5">
            <div className="flex gap-1.5">
              {[
                { k: true, label: "Pay now" },
                { k: false, label: "Add to fee account" },
              ].map(o => (
                <button key={String(o.k)} type="button" onClick={() => setPayNow(o.k)}
                  className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold", payNow === o.k ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-lx-ink")}>{o.label}</button>
              ))}
            </div>
            <div className="text-[15px] font-black text-lx-navy">Total {CUR()}{inr2(total)}</div>
          </div>
          {payNow && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Payment mode" required>
                <select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>
                  {["Cash", "UPI", "Card", "Cheque", "Online"].map(m => <option key={m}>{m}</option>)}
                </select>
              </Field>
              {mode !== "Cash" && <Field label="Reference" required><input className={inputCls} value={reference} onChange={e => setReference(e.target.value)} placeholder={`${mode} reference`} /></Field>}
            </div>
          )}
          <p className="mt-2 text-[11px] text-slate-400">Price from catalogue; concessions never apply to add-ons unless the item is flagged eligible. Stock reduces on sale; reversal only by credit note.</p>
        </>
      )}
    </Modal>
  );
}

function ApplyConcessionModal({ open, onClose, student, onDone }: { open: boolean; onClose: () => void; student: any; onDone: () => void }) {
  const [form, setForm] = React.useState<any>({ type: "Sibling Discount", basis: "percent", value: 10, scope: "tuition", evidence: "", scholarship_id: "" });
  const [preview, setPreview] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  React.useEffect(() => { setPreview(null); }, [form.type, form.basis, form.value, form.scope, open]);
  const types = [
    { type: "Financial Hardship", approver: "Principal + committee; chairman above cap", review: "Each term" },
    { type: "Academic Merit", approver: "Principal", review: "Each academic year" },
    { type: "Sports & Extracurricular Excellence", approver: "Principal / head of sports", review: "Each academic year" },
    { type: "Sibling Discount", approver: "Auto under policy; exceptions need approval", review: "Each year, auto-renew" },
    { type: "Staff-Ward Benefit", approver: "HR + Principal", review: "While employed" },
  ];
  const scholarships = [{ id: "", name: "None (school-funded)" }, { id: 1, name: "Merit Excellence Scholarship" }, { id: 2, name: "RTE Quota Support" }, { id: 3, name: "Single Parent Support" }, { id: 4, name: "Staff Ward Concession" }];
  return (
    <Modal open={open} onClose={onClose} wide title="Apply Concession" eyebrow={`${student?.name} · ${student?.admission_no}`}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="outline" icon={TrendingUp} disabled={busy} onClick={async () => {
          setBusy(true); setErr("");
          try { setPreview(await api<any>("/api/finance/v2/fee/concessions/preview", { method: "POST", body: JSON.stringify({ student_id: student.id, ...form, value: Number(form.value) }) })); }
          catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>{preview ? "Refresh preview" : "Preview impact"}</Button>
        <Button variant="primary" icon={Send} disabled={busy || !preview} onClick={async () => {
          setBusy(true); setErr("");
          try {
            const r = await api<any>("/api/finance/v2/fee/concessions", { method: "POST", body: JSON.stringify({ student_id: student.id, ...form, value: Number(form.value), scholarship_id: form.scholarship_id || undefined }) });
            toast({ title: `${r.code} proposed`, description: "Awaiting human approval — nothing is applied yet." });
            onClose(); onDone();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>Propose for approval</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type" required>
          <select className={inputCls} value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
            {types.map(t => <option key={t.type}>{t.type}</option>)}
          </select>
        </Field>
        <Field label="Basis" required>
          <select className={inputCls} value={form.basis} onChange={e => setForm({ ...form, basis: e.target.value })}>
            <option value="percent">Percent of base</option>
            <option value="fixed">Fixed amount ({CUR()})</option>
          </select>
        </Field>
        <Field label={form.basis === "percent" ? "Value (%)" : `Value (${CUR()})`} required>
          <input type="number" className={inputCls} value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} />
        </Field>
        <Field label="Scope (fee heads)" required>
          <select className={inputCls} value={form.scope} onChange={e => setForm({ ...form, scope: e.target.value })}>
            <option value="tuition">Tuition only (default)</option>
            <option value="all_heads">All heads</option>
          </select>
        </Field>
        <Field label="Evidence" hint="Income proof / certificates / sibling study certificate">
          <input className={inputCls} value={form.evidence} onChange={e => setForm({ ...form, evidence: e.target.value })} placeholder="e.g. Sibling study certificate — Grade 3" />
        </Field>
        <Field label="Linked scholarship programme" hint="Approved concessions consume the programme budget">
          <select className={inputCls} value={form.scholarship_id} onChange={e => setForm({ ...form, scholarship_id: e.target.value })}>
            {scholarships.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="mt-2 rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[11px] text-slate-500">
        Approver: {types.find(t => t.type === form.type)?.approver} · review {types.find(t => t.type === form.type)?.review}. Siblings linked: auto-detected from the family record.
      </div>
      {preview && (
        <div className="mt-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Concession impact preview — before → after per term</div>
          {preview.terms?.map((t: any) => (
            <div key={t.invoice_no} className="flex items-center justify-between rounded-xl border border-lx-border bg-white px-3.5 py-2.5 text-[12px]">
              <span><b>{t.invoice_no}</b> · {t.term} · base {CUR()}{inr2(t.base)}</span>
              <span>{CUR()}{inr2(t.before)} <ArrowRight className="inline h-3 w-3 text-slate-400" /> <b className="text-lx-positive">{CUR()}{inr2(t.after)}</b></span>
            </div>
          ))}
          <div className={cn("rounded-xl border px-3.5 py-2.5 text-[12px] font-semibold", preview.within_cap ? "border-emerald-200 bg-emerald-50/60 text-emerald-800" : "border-amber-200 bg-amber-50/60 text-amber-800")}>
            Total impact {CUR()}{inr2(preview.total_discount)} · combined {preview.combined_pct}% of a {preview.cap}% cap — {preview.within_cap ? "within cap" : "above cap, routes to the chairman"}
            <div className="mt-0.5 text-[10.5px] font-normal text-slate-500">Mode: {preview.mode}. After approval: invoices recomputed, credit note / adjustment posted, scholarship budget reduced, Fee Management & Reports updated automatically.</div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function InstalmentModal({ open, onClose, invoices, onDone }: { open: boolean; onClose: () => void; invoices: any[]; onDone: () => void }) {
  const [invoiceId, setInvoiceId] = React.useState("");
  const [count, setCount] = React.useState(3);
  const [interval, setIntervalDays] = React.useState(30);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const unpaid = invoices.filter(i => rd(i.balance) > 0.01);
  const inv = unpaid.find(i => String(i.id) === invoiceId);
  return (
    <Modal open={open} onClose={onClose} title="Instalment plan" eyebrow="Refunds & Adjustments · Instalments"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={CalendarClock} disabled={busy || !invoiceId} onClick={async () => {
          setBusy(true); setErr("");
          try {
            const r = await api<any>("/api/finance/v2/fee/instalments", { method: "POST", body: JSON.stringify({ invoice_id: Number(invoiceId), count, interval_days: interval }) });
            toast({ title: `${r.plan_no} created`, description: `${count} instalments of ~${CUR()}${inr2(r.instalments?.[0]?.amount)}` });
            onClose(); onDone();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>Create plan</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Invoice" required>
          <select className={inputCls} value={invoiceId} onChange={e => setInvoiceId(e.target.value)}>
            <option value="">Select an unpaid invoice…</option>
            {unpaid.map(i => <option key={i.id} value={i.id}>{i.invoice_no} · {i.term} · balance {CUR()}{inr2(i.balance)}</option>)}
          </select>
        </Field>
        <Field label="Number of instalments" required>
          <select className={inputCls} value={count} onChange={e => setCount(Number(e.target.value))}>
            {[2, 3, 4, 6, 12].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </Field>
        <Field label="Interval (days)" required><input type="number" min={7} className={inputCls} value={interval} onChange={e => setIntervalDays(Number(e.target.value))} /></Field>
        {inv && <div className="flex items-end"><div className="w-full rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[12px]">Each instalment ≈ <b>{CUR()}{inr2(Math.round(rd(inv.balance) / count * 100) / 100)}</b> · first due in 3 days · late fee as per the structure</div></div>}
      </div>
    </Modal>
  );
}

function RefundModal({ open, onClose, invoices, onDone }: { open: boolean; onClose: () => void; invoices: any[]; onDone: () => void }) {
  const [invoiceId, setInvoiceId] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [kind, setKind] = React.useState("Excess payment");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const paid = invoices.filter(i => rd(i.paid_amount) > 0.01);
  const inv = paid.find(i => String(i.id) === invoiceId);
  return (
    <Modal open={open} onClose={onClose} title="Refund request" eyebrow="Refunds & Adjustments"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Send} disabled={busy || !invoiceId || !amount || reason.trim().length < 3} onClick={async () => {
          setBusy(true); setErr("");
          try {
            const r = await api<any>("/api/finance/v2/fee/refunds", { method: "POST", body: JSON.stringify({ invoice_id: Number(invoiceId), amount: Number(amount), reason, kind }) });
            toast({ title: `${r.code} requested`, description: "Awaiting Principal approval — then Pay with a voucher." });
            onClose(); onDone();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>Request refund</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Invoice (paid)" required>
          <select className={inputCls} value={invoiceId} onChange={e => { setInvoiceId(e.target.value); const i = paid.find(x => String(x.id) === e.target.value); if (i) setAmount(String(i.paid_amount)); }}>
            <option value="">Select a paid invoice…</option>
            {paid.map(i => <option key={i.id} value={i.id}>{i.invoice_no} · paid {CUR()}{inr2(i.paid_amount)}</option>)}
          </select>
        </Field>
        <Field label={`Refund amount (${CUR()})`} required hint={inv ? `Paid against this invoice: ${CUR()}${inr2(inv.paid_amount)}` : undefined}>
          <input type="number" className={inputCls} value={amount} onChange={e => setAmount(e.target.value)} />
        </Field>
        <Field label="Kind">
          <select className={inputCls} value={kind} onChange={e => setKind(e.target.value)}>
            {["Excess payment", "Withdrawal", "Caution deposit", "Cancelled add-on"].map(k => <option key={k}>{k}</option>)}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Reason" required><textarea rows={2} className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Caution deposit adjustment on withdrawal" /></Field>
        </div>
      </div>
    </Modal>
  );
}

export function StudentFeeDeskV2({ id, onBack }: { id: number; onBack?: () => void }) {
  const { data, loading, error, reload } = useApi<any>(`/api/finance/v2/fee/student/${id}`);
  const [tab, setTab] = React.useState("overview");
  const [sell, setSell] = React.useState(false);
  const [conc, setConc] = React.useState(false);
  const [inst, setInst] = React.useState(false);
  const [refund, setRefund] = React.useState(false);
  const [collect, setCollect] = React.useState<any>(null);
  const [amount, setAmount] = React.useState("");
  const [mode, setMode] = React.useState("Online");
  const [err, setErr] = React.useState(""); const [msg, setMsg] = React.useState("");
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const d = data || {};
  const s = d.student || {}, pos = d.position || {};
  return (
    <div className="space-y-4">
      {/* Student header (Figure 5) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lx-selected text-[13px] font-bold text-lx-primary">{s.name?.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
          <div>
            <h2 className="text-[16px] font-bold text-lx-navy">{s.name}</h2>
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-lx-ink">
              {s.grade}-{s.section} · {s.admission_no} · Guardian: {s.guardian || "—"}
              {(d.siblings || []).length > 0 && <span className="rounded-full border border-lx-border px-2 py-px text-[10.5px] font-semibold text-slate-500">Siblings linked: {d.siblings.map((x: any) => x.name).join(", ")}</span>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {onBack && <Button variant="outline" onClick={onBack}>Switch student</Button>}
          <Button variant="primary" icon={IndianRupee} onClick={() => { const inv = (d.invoices || []).find((i: any) => i.balance > 0.01); if (!inv) { setMsg("Nothing outstanding to collect."); return; } setCollect(inv); setAmount(String(inv.balance)); setErr(""); }}>Collect fee</Button>
          <Button variant="outline" icon={Shirt} onClick={() => setSell(true)}>Sell Item</Button>
          <Button variant="outline" icon={BadgeIndianRupee} onClick={() => setConc(true)}>Apply Concession</Button>
          <Button variant="outline" icon={BellRing} onClick={async () => { const inv = (d.invoices || []).find((i: any) => i.balance > 0.01 && i.status !== "Paid"); if (!inv) { setMsg("Nothing outstanding — no reminder needed."); return; } await api("/api/finance/fee/remind", { method: "POST", body: JSON.stringify({ invoice_id: inv.id }) }); setMsg("Overdue reminder sent (email + WhatsApp, consent-checked)."); }}>Send reminder</Button>
        </div>
      </div>
      {msg && <Banner tone="info">{msg}</Banner>}
      {err && <Banner tone="danger">{err}</Banner>}

      {/* Summary cards (Figure 5): Billed / Concession / Paid / Outstanding / Wallet */}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-5">
        <KpiCard label="Billed" value={INR(pos.billed)} icon={FileText} />
        <KpiCard label="Concession" value={INR(pos.concession)} icon={BadgeIndianRupee} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="Paid" value={INR(pos.paid)} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Outstanding" value={INR(pos.outstanding)} icon={AlertTriangle} tone={pos.outstanding > 0 ? "bg-amber-50 text-lx-attention" : "bg-emerald-50 text-lx-positive"} />
        <KpiCard label="Wallet / credit" value={INR(pos.wallet)} icon={Wallet} context="Credits from reversals" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabBar value={tab} onChange={setTab} tabs={[
          { key: "overview", label: "Overview" }, { key: "invoices", label: "Invoices", count: d.invoices?.length },
          { key: "payments", label: "Payments & Receipts" }, { key: "addons", label: "Add-on Purchases", count: d.addons?.length },
          { key: "concessions", label: "Concessions & Scholarships", count: d.concessions?.length },
          { key: "instalments", label: "Instalments", count: d.instalments?.length },
          { key: "refunds", label: "Refunds", count: d.refunds?.length },
        ]} />
        <div className="flex gap-2">
          <Button size="sm" variant="outline" icon={CalendarClock} onClick={() => setInst(true)}>Instalment plan</Button>
          <Button size="sm" variant="outline" icon={Undo2} onClick={() => setRefund(true)}>Refund request</Button>
        </div>
      </div>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Student & family">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
              {[["Class", `${s.grade} · ${s.section}`], ["Roll no", s.roll_no], ["Guardian", s.guardian], ["Phone", s.guardian_phone], ["Email", s.guardian_email], ["Siblings", (d.siblings || []).map((x: any) => `${x.name} (${x.grade})`).join(", ") || "None linked"]].map(([kk, v]) => (
                <div key={kk as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt><dd className="text-lx-navy">{(v as string) || "—"}</dd></div>
              ))}
            </dl>
          </Panel>
          <Panel title="Fee ledger (read model)" subtitle="Single writer — collect, sell, concede, refund all post here">
            <DataTable rows={(d.ledger || []).slice(0, 8)} columns={[
              { key: "posted_at", label: "Posted", render: r => <span className="text-[11px]">{String(r.posted_at || "").slice(0, 10)}</span> },
              { key: "ref_type", label: "Type", render: r => <span className="text-[11px] font-semibold uppercase text-lx-primary">{r.ref_type.replace(/_/g, " ")}</span> },
              { key: "ref_no", label: "Ref", render: r => <span className="font-mono text-[10.5px]">{r.ref_no}</span> },
              { key: "debit", label: "Debit", render: r => r.debit ? `${CUR()}${inr2(r.debit)}` : "—" },
              { key: "credit", label: "Credit", render: r => r.credit ? `${CUR()}${inr2(r.credit)}` : "—" },
            ]} empty={<EmptyState title="No ledger entries yet" />} />
          </Panel>
        </div>
      )}
      {tab === "invoices" && (
        <Panel title="Invoices" subtitle="Every invoice previews as a print-ready A4 document">
          <DataTable rows={d.invoices || []} columns={[
            { key: "invoice_no", label: "Invoice" }, { key: "term", label: "Term" },
            { key: "net_amount", label: "Net", render: r => `${CUR()}${inr2(r.net_amount)}` },
            { key: "paid_amount", label: "Paid", render: r => `${CUR()}${inr2(r.paid_amount)}` },
            { key: "balance", label: "Balance", render: r => <span className={cn("font-semibold", rd(r.balance) > 0.01 ? "text-lx-attention" : "text-lx-positive")}>{CUR()}{inr2(r.balance)}</span> },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "due_date", label: "Due", render: r => r.due_date || "—" },
            { key: "act", label: "", render: r => r.invoice_no?.startsWith("ADD-") ? <span className="text-[10.5px] font-semibold uppercase text-lx-primary">Add-on sale</span> : null },
          ]} empty={<EmptyState title="No invoices" />} />
        </Panel>
      )}
      {tab === "payments" && (
        <Panel title="Payments & receipts">
          <DataTable rows={d.payments || []} columns={[
            { key: "receipt_no", label: "Receipt" }, { key: "amount", label: "Amount", render: r => `${CUR()}${inr2(r.amount)}` },
            { key: "mode", label: "Mode" }, { key: "paid_at", label: "Date", render: r => String(r.paid_at || "").slice(0, 10) },
            { key: "invoice_no", label: "Invoice" },
          ]} empty={<EmptyState title="No payments yet" />} />
        </Panel>
      )}
      {tab === "addons" && (
        <Panel title="Add-on purchases" subtitle="Uniform, stationery and more — sold from this desk">
          {(d.addons || []).map((sale: any) => (
            <div key={sale.id} className="mb-2 rounded-xl border border-lx-border px-3.5 py-2.5 last:mb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold text-lx-navy">{sale.sale_no} · <span className="font-mono text-[11px] text-slate-500">{sale.invoice_no}</span></span>
                <span className="flex items-center gap-2 text-[12px]">
                  <b>{CUR()}{inr2(sale.total)}</b>
                  <StatusChip status={sale.status === "Completed" ? (sale.pay_now ? "Paid" : "Issued") : sale.status} />
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {(sale.lines || []).map((l: any, i: number) => (
                  <span key={i} className="rounded-full border border-lx-border bg-lx-soft/50 px-2 py-px text-[10.5px] text-slate-600">{l.name}{l.qty > 1 ? ` ×${l.qty}` : ""} · {CUR()}{inr2(l.total)}</span>
                ))}
              </div>
            </div>
          ))}
          {(d.addons || []).length === 0 && <EmptyState title="No add-on purchases" description="Use Sell Item to sell uniform, stationery, books and more — pay now or add to the fee account." />}
        </Panel>
      )}
      {tab === "concessions" && (
        <Panel title="Concessions & scholarships">
          <DataTable rows={d.concessions || []} columns={[
            { key: "code", label: "Code", render: r => <span className="font-mono text-[11px] font-bold">{r.code}</span> },
            { key: "type", label: "Type" },
            { key: "value", label: "Value", render: r => r.basis === "percent" ? `${r.value}%` : `${CUR()}${inr2(r.value)}` },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "requested_by", label: "Requested by" },
            { key: "approved_by", label: "Approved by" },
            { key: "valid_from", label: "From", render: r => (r.valid_from || "").slice(0, 10) },
          ]} empty={<EmptyState title="No concessions" description="Apply one with the impact preview — approved concessions recompute the invoices automatically." />} />
        </Panel>
      )}
      {tab === "instalments" && (
        <div className="space-y-3">
          {(d.instalments || []).map((p: any) => (
            <Panel key={p.id} title={`${p.plan_no} — ${p.invoice_no}`} subtitle={`${p.count} parts · ${p.status}`}
              actions={p.instalments?.filter((x: any) => x.status !== "Paid").map((x: any) => null)}>
              <DataTable rows={p.instalments || []} rowKey={(r: any) => String(r.no)} columns={[
                { key: "no", label: "#" }, { key: "due", label: "Due" }, { key: "amount", label: "Amount", render: r => `${CUR()}${inr2(r.amount)}` },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status === "Paid" ? "Paid" : "Pending"} /> },
                { key: "receipt_no", label: "Receipt", render: r => r.receipt_no || "—" },
                { key: "act", label: "", render: r => r.status !== "Paid" ? (
                  <Button size="sm" variant="soft" onClick={async () => {
                    try {
                      const res = await api<any>(`/api/finance/v2/fee/instalments/${p.id}/mark`, { method: "POST", body: JSON.stringify({ index: r.no, status: "Paid", mode: "Online" }) });
                      toast({ title: `Instalment ${r.no} paid`, description: `Receipt ${res.receipt_no}` });
                      reload();
                    } catch (e: any) { toast({ title: "Could not mark paid", description: e.message, variant: "destructive" }); }
                  }}>Mark paid</Button>
                ) : null },
              ]} />
            </Panel>
          ))}
          {(d.instalments || []).length === 0 && <EmptyState title="No instalment plans" description="Create a plan for any unpaid invoice — parts, due dates and late-fee rules." />}
        </div>
      )}
      {tab === "refunds" && (
        <Panel title="Refunds">
          <DataTable rows={d.refunds || []} columns={[
            { key: "request_code", label: "Refund", render: r => <span className="font-mono text-[11px] font-bold">{r.request_code || `#${r.id}`}</span> },
            { key: "amount", label: "Amount", render: r => `${CUR()}${inr2(r.amount)}` },
            { key: "reason", label: "Reason" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status === "refund_pending" ? "Pending" : r.status} /> },
            { key: "mode", label: "Mode" },
            { key: "created_at", label: "Requested", render: r => (r.created_at || "").slice(0, 10) },
          ]} empty={<EmptyState title="No refunds" />} />
        </Panel>
      )}

      <SellItemModal open={sell} onClose={() => setSell(false)} student={s} items={d.items || []} onDone={reload} />
      <ApplyConcessionModal open={conc} onClose={() => setConc(false)} student={s} onDone={reload} />
      <InstalmentModal open={inst} onClose={() => setInst(false)} invoices={d.invoices || []} onDone={reload} />
      <RefundModal open={refund} onClose={() => setRefund(false)} invoices={d.invoices || []} onDone={reload} />

      <Modal open={!!collect} onClose={() => setCollect(null)} title="Collect fee" eyebrow={collect?.invoice_no}
        footer={<><Button variant="outline" onClick={() => setCollect(null)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            setErr("");
            try {
              const r = await api<any>("/api/finance/fee/collect", { method: "POST", body: JSON.stringify({ invoice_id: collect.id, amount: Number(amount), mode }) });
              setMsg(`Payment recorded — receipt ${r.receipt_no}. Balance ${CUR()}${inr2(r.balance)}.`); setCollect(null); reload();
            } catch (e: any) { setErr(e.message); }
          }}>Record payment</Button></>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label={`Amount (${CUR()})`} required hint={`Outstanding balance: ${CUR()}${inr2(collect?.balance)}`}>
            <input type="number" className={inputCls} value={amount} onChange={e => setAmount(e.target.value)} /></Field>
          <Field label="Mode" required>
            <select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>
              {["Online", "UPI", "Bank Transfer", "Cheque", "Cash", "Card"].map(m => <option key={m}>{m}</option>)}
            </select></Field>
        </div>
        <p className="mt-3 text-[11.5px] text-slate-400">Payments post through the single Fee Ledger — the same entry powers this tab, Fee Management and Reports.</p>
      </Modal>
    </div>
  );
}
