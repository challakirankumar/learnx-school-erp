"use client";
import { CUR, DLOC } from "@/lib/school/locale";
// Finance v2 — the write side of Financial Management + Fee Management
// (LearnX Finance & Fee Handoff v3.0, §10-14, §20): Money Command Center,
// Payout Desk with live Policy Chip + Budget Preview, Approval Inbox,
// Receipts & Settlement with VLM OCR assist, Reimbursements register,
// Report Centre (CSV/XLSX/print + Board Audit Pack), tamper-evident Audit
// Trail, add-on catalogue + Sell Item, concession engine, instalments,
// refunds, day-end close and the single-ledger Student Fee read model.
import * as React from "react";
import { Search, Plus, FileText, Printer, Download, ShieldCheck, AlertTriangle, CheckCircle2, Wallet, Landmark, Banknote, Receipt, Send, XCircle, Undo2, Scale, Package, Tag, CalendarClock, Split, BarChart3, Lock, ChevronRight, Loader2, BadgeIndianRupee, ClipboardList, Columns3, Users } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { ScanButton } from "@/components/school/scan";
import { api, INR, fmt } from "@/lib/school/api";
import {
  Panel, TabBar, DataTable, Pager, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls, EmptyState,
  ErrorState, useApi, Banner, LoadingSkeleton, KpiCard, Hero,
} from "../shared";
import { DocPage, DocPreview, amountInWords, DocLetterhead, DocFooter, DocSignatures, PrintDocs, printActiveDocs, SCHOOL_LETTERHEAD } from "../doc-preview";
// Extracurricular Activities (Task 65): money taken in any channel for the
// activities — lands in the Other Activities Income register (Report Centre).
import { EcaIncomePanel } from "../eca";

const DEPARTMENTS = ["Operations", "Administration", "Academics", "Technology", "Sports & Arts", "Finance"];
const EXPENSE_CATEGORIES = ["Transport Fuel", "Stationery", "Lab Equipment", "Event Management", "IT Purchase", "Furniture", "Maintenance", "Sports Equipment", "Other"];
const PAY_MODES = ["Cash", "UPI", "Bank Transfer", "Cheque", "Fuel Card", "Other"];

/* ---------- shared bits ---------- */
function StateChip({ state }: { state?: string | null }) {
  const map: Record<string, string> = {
    AUTO_APPROVED: "Approved", PENDING_APPROVAL: "Pending Approval", APPROVED: "Approved", REJECTED: "Rejected",
    RETURNED: "Returned", PAID: "Paid", RECEIPT_AWAITED: "Pending", RECEIPT_UPLOADED: "Submitted",
    SETTLED: "Paid", CLOSED: "Paid", CANCELLED: "Cancelled", Submitted: "Pending Approval", "Pending Approval": "Pending Approval",
  };
  return <StatusChip status={map[state || ""] || state || "—"} />;
}
function BudgetStatusChip({ status }: { status: string }) {
  const tone = status === "Over" ? "bg-red-50 text-red-600" : status === "Critical" ? "bg-orange-50 text-orange-600" : status === "Watch" ? "bg-amber-50 text-lx-attention" : "bg-emerald-50 text-lx-positive";
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold", tone)}>{status}</span>;
}
async function downloadFile(path: string, filename: string) {
  const { apiUrl } = await import("@/lib/school/api");
  const token = localStorage.getItem("learnx_token") || "";
  const resp = await fetch(apiUrl(path), { headers: { Authorization: `Bearer ${token}` } });
  if (!resp.ok) throw new Error(`Export failed (${resp.status})`);
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
const origin = () => typeof window !== "undefined" ? window.location.origin : "https://silveroakhigh.edu.in";

/* ============================ PAYOUT ADVICE DOCUMENT (§10 PDF layout) ============================ */
export function PayoutAdviceDoc({ doc, verifyUrl }: { doc: any; verifyUrl?: string }) {
  const sc = doc.school || {};
  return (
    <DocPage>
      <div className="flex items-center justify-between rounded-lg bg-[#172B55] px-5 py-3 text-white">
        <div>
          <div className="text-[16px] font-bold leading-tight">{sc.name}</div>
          <div className="text-[10.5px] text-white/70">{sc.address}{sc.phone ? ` · ${sc.phone}` : ""}</div>
          <div className="text-[10.5px] text-white/70">{sc.email}{sc.affiliation ? ` · Affiliation ${sc.affiliation}` : ""}</div>
        </div>
        <div className="text-right">
          <div className="text-[15px] font-bold tracking-[0.18em]">PAYOUT ADVICE</div>
          <div className="mt-0.5 font-mono text-[11px] text-white/80">{doc.advice_no}</div>
          <div className="text-[10.5px] text-white/70">{doc.issued_at}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-6 text-[12px]">
        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Payee</div>
          <div className="text-[15px] font-bold text-[#172B55]">{doc.payee?.name}</div>
          <div className="mt-1 space-y-0.5 text-slate-600">
            {doc.payee?.id && <div>Employee ID {doc.payee.id} · {doc.payee.type}</div>}
            {doc.vehicle && <div>Vehicle: <b>{doc.vehicle}</b></div>}
            <div>Request: <b>{doc.request_code}</b></div>
          </div>
        </div>
        <div className="text-right">
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Payout</div>
          <div className="space-y-0.5 text-slate-600">
            <div>Department: <b className="text-[#172B55]">{doc.department}</b></div>
            <div>Category: <b className="text-[#172B55]">{doc.category}</b></div>
            <div>Type: <b className="text-[#172B55]">{doc.payout_type}</b></div>
            <div>Mode: <b className="text-[#172B55]">{doc.mode}</b></div>
          </div>
        </div>
      </div>
      <div className="mt-4 rounded-lg bg-[#F1F4F9] px-4 py-3">
        <div className="flex items-end justify-between">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Amount payable</div>
          <div className="text-[26px] font-bold text-[#172B55]">{INR(doc.amount)}</div>
        </div>
        <div className="text-right text-[11px] italic text-slate-500">{amountInWords(doc.amount)} only</div>
      </div>
      <div className="mt-3 text-[12px] text-slate-700"><b>Purpose:</b> {doc.purpose}</div>
      <div className="mt-3 grid grid-cols-2 gap-3 text-[11.5px]">
        <div className="rounded-lg border border-slate-200 px-3 py-2">
          <div className="text-[10px] font-bold uppercase text-slate-400">Approval</div>
          <div className="text-slate-700">{doc.policy ? `${doc.policy.label}${doc.policy.version ? ` · policy v${doc.policy.version}` : ""}` : "—"}</div>
        </div>
        <div className="rounded-lg border border-slate-200 px-3 py-2">
          <div className="text-[10px] font-bold uppercase text-slate-400">Budget line · remaining after payout</div>
          <div className="text-slate-700">{doc.budget ? `${doc.budget.line} · ${INR(doc.budget.remaining)}` : "No budget line mapped"}</div>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-4 gap-3 border-t border-slate-200 pt-4 text-center text-[10.5px] text-slate-500">
        {doc.signatures?.map((s: string) => (
          <div key={s}><div className="mx-auto mb-6 w-full border-b border-slate-300" /><div className="font-semibold">{s}</div></div>
        ))}
      </div>
      {verifyUrl && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
          <div className="text-[10px] text-slate-500">Verify this document: scan the QR or open {verifyUrl.replace(/^https?:\/\//, "")}</div>
          <img src={`/api/finance/v2/qr?text=${encodeURIComponent(verifyUrl)}`} alt="Verification QR" className="h-14 w-14" />
        </div>
      )}
    </DocPage>
  );
}
function AdvicePreview({ doc, open, onClose }: { doc: any; open: boolean; onClose: () => void }) {
  const verifyUrl = `${origin()}/api/finance/v2/payout-advices/${doc?.advice_no}/verify`;
  return (
    <DocPreview open={open} onClose={onClose} title="Payout Advice / Invoice"
      meta={[doc?.advice_no, `${INR(doc?.amount)} · ${doc?.mode}`]}
      footerNote="Printed from the Payout Desk after policy approval. The QR opens the public integrity proof."
      pages={[<PayoutAdviceDoc key="a" doc={doc} verifyUrl={verifyUrl} />]} />
  );
}

/* ============================ PAYOUT DESK (§10) ============================ */
/* Payout Desk shell: KPIs + the whole expense lifecycle in one place
   (raise → approve → pay → collect bills/receipts → settle), plus a searchable register. */
const PAYOUT_TABS = [
  { key: "new", label: "New payout" }, { key: "approvals", label: "Approvals" }, { key: "receipts", label: "Bills & settlement" },
  { key: "reimb", label: "Staff reimbursements" }, { key: "register", label: "Payout register" }, { key: "income", label: "Activity income" },
];
export function PayoutDeskView() {
  const [tab, setTab] = React.useState("new");
  const all = useApi<any>("/api/finance/v2/expense-requests?limit=200", [tab]);
  const rows: any[] = all.data?.requests || [];
  const month = new Date().toISOString().slice(0, 7);
  const sum = (xs: any[]) => xs.reduce((t, x) => t + (Number(x.amount) || 0), 0);
  const pending = rows.filter(r => r.state === "PENDING_APPROVAL" || r.state === "RETURNED");
  const toPay = rows.filter(r => r.state === "APPROVED" || r.state === "AUTO_APPROVED");
  const awaited = rows.filter(r => r.state === "PAID" || r.state === "RECEIPT_AWAITED" || r.state === "Paid");
  const paidMonth = rows.filter(r => ["PAID", "Paid", "SETTLED", "RECEIPT_AWAITED", "RECEIPT_UPLOADED"].includes(r.state) && String(r.paid_at || r.requested_at || "").startsWith(month));
  const overdueSla = pending.filter(r => r.age_days != null && r.age_days * 24 > (r.sla_hours || 24));
  return (
    <div className="space-y-4">
      <Hero title="Payout Desk" icon={Banknote} subtitle="Search payee → request → approve → pay → collect bills → settle. One screen for every department's spending."
        action={<Button size="sm" variant="primary" icon={Plus} onClick={() => setTab("new")}>New payout</Button>} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <KpiCard label="Waiting for approval" icon={ClipboardList} tone="bg-amber-50 text-lx-attention" value={pending.length} context={<span>{INR(sum(pending))}{overdueSla.length ? <b className="ml-1 text-red-600">· {overdueSla.length} past SLA</b> : null}</span>} />
        <KpiCard label="Approved, not paid" icon={Wallet} value={toPay.length} context={INR(sum(toPay))} />
        <KpiCard label="Bills / receipts awaited" icon={Receipt} tone="bg-red-50 text-red-600" value={awaited.length} context={`${INR(sum(awaited))} advances to settle`} />
        <KpiCard label="Paid this month" icon={IndianRupee} tone="bg-emerald-50 text-lx-positive" value={INR(sum(paidMonth))} context={`${paidMonth.length} payouts`} />
        <KpiCard label="Auto-approve limit" icon={ShieldCheck} tone="bg-violet-50 text-lx-ai" value={all.data ? INR(all.data.threshold) : "—"} context="Above this needs an approver" />
      </div>
      <TabBar value={tab} onChange={setTab} tabs={PAYOUT_TABS.map(t => ({ ...t, count: t.key === "approvals" ? pending.length : t.key === "receipts" ? awaited.length : undefined }))} />
      {tab === "new" && <PayoutNewRequest onChanged={all.reload} />}
      {tab === "approvals" && <ApprovalInboxTab />}
      {tab === "receipts" && <ReceiptsSettlementTab />}
      {tab === "reimb" && <ReimbursementsTab />}
      {tab === "register" && <PayoutRegister rows={rows} loading={all.loading && !all.data} onChanged={all.reload} />}
      {tab === "income" && <EcaIncomePanel />}
    </div>
  );
}

function PayoutRegister({ rows, loading, onChanged }: { rows: any[]; loading: boolean; onChanged: () => void }) {
  const [q, setQ] = React.useState(""); const [st, setSt] = React.useState(""); const [dept, setDept] = React.useState("");
  const [open, setOpen] = React.useState<number | null>(null);
  const states = [...new Set(rows.map(r => r.state))].sort();
  const depts = [...new Set(rows.map(r => r.cost_center).filter(Boolean))].sort();
  const list = rows.filter(r => (!st || r.state === st) && (!dept || r.cost_center === dept) && (!q || `${r.request_code} ${r.payee_name} ${r.description || ""} ${r.category}`.toLowerCase().includes(q.toLowerCase())));
  const csv = () => {
    const cols = ["request_code", "requested_at", "payee_name", "payee_type", "cost_center", "category", "amount", "payment_mode", "state", "advice_no"];
    const esc = (v: any) => v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const blob = new Blob(["\ufeff" + [cols.join(","), ...list.map(r => cols.map(c => esc(r[c])).join(","))].join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "payout-register.csv"; a.click();
  };
  return (
    <Panel title="Payout register" subtitle={`${list.length} of ${rows.length} requests · ${INR(list.reduce((t, r) => t + (Number(r.amount) || 0), 0))}`}
      actions={<div className="flex flex-wrap gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Code, payee, purpose…" className="w-52" />
        <Select value={st} onChange={setSt} placeholder="All states" options={states.map(x => ({ value: x, label: x.replace(/_/g, " ").toLowerCase() }))} />
        <Select value={dept} onChange={setDept} placeholder="All departments" options={depts.map(x => ({ value: x, label: x }))} />
        <Button size="sm" variant="outline" icon={Download} disabled={!list.length} onClick={csv}>CSV</Button>
      </div>}>
      {loading ? <LoadingSkeleton rows={6} /> : <DataTable rows={list} rowKey={r => r.id} onRowClick={r => setOpen(r.id)} columns={[
        { key: "request_code", label: "Code", render: r => <span><b className="text-lx-navy">{r.request_code}</b><span className="block text-[11px] text-slate-400">{r.requested_at?.slice(0, 10)}</span></span> },
        { key: "payee_name", label: "Payee", render: r => <span className="font-medium">{r.payee_name || "—"}<span className="block text-[11px] text-slate-400">{r.payee_type}</span></span> },
        { key: "cost_center", label: "Department", render: r => <span>{r.cost_center}<span className="block text-[11px] text-slate-400">{r.category}</span></span> },
        { key: "amount", label: "Amount", render: r => <b className="tabular-nums">{INR(r.amount)}</b> },
        { key: "payment_mode", label: "Mode", render: r => r.payment_mode || "—" },
        { key: "state", label: "State", render: r => <span><StateChip state={r.state} />{r.age_days != null && r.state === "PENDING_APPROVAL" ? <span className="block text-[10.5px] text-slate-400">{r.age_days}d waiting</span> : null}</span> },
      ]} empty={<EmptyState title="No payouts match" />} />}
      <RequestDetailDrawer id={open} onClose={() => setOpen(null)} onChanged={onChanged} />
    </Panel>
  );
}

function PayoutNewRequest({ onChanged }: { onChanged: () => void }) {
  const [q, setQ] = React.useState("");
  const [payees, setPayees] = React.useState<any[]>([]);
  const [payee, setPayee] = React.useState<any>(null);
  const [form, setForm] = React.useState<any>({ cost_center: "Operations", category: "Transport Fuel", vehicle_no: "", amount: "", litres: "", rate: "", payout_type: "Advance", payment_mode: "Cash", payment_ref: "", purpose: "" });
  const [preview, setPreview] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<any>(null);
  const [adviceDoc, setAdviceDoc] = React.useState<any>(null);
  const { data: recent, reload: reloadRecent } = useApi<any>("/api/finance/v2/expense-requests?limit=8");

  const [payeeCtx, setPayeeCtx] = React.useState<any>(null);
  React.useEffect(() => {
    if (q.trim().length < 2) { setPayees([]); return; }
    const t = setTimeout(() => api<any>(`/api/accounting/v2/payees/search?q=${encodeURIComponent(q)}`).then(r => setPayees(r.results || [])).catch(() => setPayees([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  /* SMART PAYEE IDENTIFICATION (handoff §16-17): on selection, pull the payee context
     (department profile, vehicle/route/stops for drivers, open advances, budget,
     warnings) and auto-fill the request form from it. */
  const pickPayee = (p: any) => {
    setPayee(p); setResult(null); setPayeeCtx(null);
    api<any>(`/api/accounting/v2/payees/${p.id}/context`).then(ctx => {
      setPayeeCtx(ctx);
      setForm((f: any) => ({
        ...f,
        vehicle_no: ctx.profile?.vehicle || f.vehicle_no,
        category: ctx.defaults?.category && EXPENSE_CATEGORIES.includes(ctx.defaults.category) ? ctx.defaults.category
          : ctx.defaults?.category === "Fuel" ? "Transport Fuel" : f.category,
        payout_type: ctx.defaults?.payout_type === "Refund" ? "Reimbursement" : (ctx.defaults?.payout_type as any) || f.payout_type,
        payment_mode: ctx.defaults?.mode === "NEFT" ? "Bank Transfer" : (ctx.defaults?.mode as any) || f.payment_mode,
      }));
    }).catch(() => { });
  };
  const amt = Number(form.amount) || 0;
  React.useEffect(() => {
    if (!(amt > 0)) { setPreview(null); return; }
    const t = setTimeout(() => {
      api<any>(`/api/finance/v2/policy/preview?amount=${amt}&payee=${encodeURIComponent(payee?.name || "")}&category=${encodeURIComponent(form.category)}&cost_center=${encodeURIComponent(form.cost_center)}`)
        .then(setPreview).catch(() => setPreview(null));
    }, 300);
    return () => clearTimeout(t);
  }, [amt, form.category, form.cost_center, payee?.name]);

  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<any>("/api/finance/v2/expense-requests", {
        method: "POST",
        body: JSON.stringify({
          ...form, amount: amt, purpose: form.purpose,
          payee_type: payee?.type || "other", payee_id: payee?.id, payee_name: payee?.name || form.payee_name,
          litres: form.litres ? Number(form.litres) : null, rate: form.rate ? Number(form.rate) : null,
        }),
      });
      setResult(r); if (r.advice?.doc) setAdviceDoc(r.advice.doc);
      reloadRecent(); onChanged();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const release = async (id: number) => {
    setErr(""); setBusy(true);
    try {
      const r = await api<any>(`/api/finance/v2/expense-requests/${id}/payout`, { method: "POST", body: JSON.stringify({ payment_mode: form.payment_mode, payment_ref: form.payment_ref, handover_ack: "signature" }) });
      setResult((x: any) => ({ ...x, released: r })); reloadRecent();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <div className="space-y-4">
          <Panel title="Search payee" subtitle="Staff, drivers, vendors — by name, employee ID, mobile or bus number"
            actions={<SearchInput value={q} onChange={v => { setQ(v); setPayee(null); setResult(null); }} placeholder="Search payees…" className="w-64" />}>
            {payees.length > 0 && !payee && (
              <div className="mb-3 grid gap-1.5">
                {payees.map(p => (
                  <button key={`${p.type}${p.id}`} onClick={() => pickPayee(p)}
                    className="flex items-center justify-between rounded-xl border border-lx-border px-3.5 py-2.5 text-left hover:border-lx-primary hover:bg-lx-selected/40">
                    <span className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EEF2FF] text-[11px] font-bold text-[#3048B8]">{p.name.split(/\s+/).map((w: string) => w[0]).join("").slice(0, 2)}</span>
                      <span><span className="text-[13px] font-semibold text-lx-navy">{p.name}</span>
                        <span className="ml-2 text-[11.5px] text-slate-400">{p.type}{p.designation ? ` · ${p.designation}` : ""}{p.employee_no ? ` · ${p.employee_no}` : ""}{p.department ? ` · ${p.department}` : ""}</span></span>
                    </span>
                    <span className="flex items-center gap-1.5"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">{p.match}</span>
                      {p.mobile_masked && <span className="text-[11px] text-slate-400">{p.mobile_masked}</span>}</span>
                  </button>
                ))}
              </div>
            )}
            {payee && (
              <div className="rounded-xl border border-lx-border bg-lx-soft/40 px-4 py-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[14.5px] font-bold text-lx-navy">{payee.name}</span>
                      <span className="rounded-full border border-[#B9C8EA] bg-white px-2 py-px text-[10px] font-bold uppercase tracking-wide text-[#3048B8]">{payee.type}</span>
                      {payeeCtx?.department?.name && <span className="rounded-full bg-[#EEF2FF] px-2 py-px text-[10px] font-bold text-[#3048B8]">{payeeCtx.department.name}</span>}
                    </div>
                    <div className="text-[12px] text-lx-ink">{payee.designation || payee.type}{payee.employee_no ? ` · ${payee.employee_no}` : ""}{payee.mobile_masked ? ` · ${payee.mobile_masked}` : ""}</div>
                    <div className="mt-1 text-[11.5px] text-slate-500">
                      IDENTIFIED from the {payeeCtx?.department?.name || "unified"} index
                      {payeeCtx?.finance ? ` · open advances ${INR(payeeCtx.finance.open_advances)} · receipts overdue ${payeeCtx.finance.receipts_overdue}` : ""}
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => { setPayee(null); setPayeeCtx(null); }}>Change</Button>
                </div>
                {payeeCtx?.profile && Object.keys(payeeCtx.profile).length > 0 && (
                  <div className="mt-2.5 grid gap-1.5 rounded-xl bg-white p-3 sm:grid-cols-2">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400 sm:col-span-2">Department profile — auto-filled</div>
                    {Object.entries(payeeCtx.profile).slice(0, 12).map(([k, v]) => (
                      <div key={k} className="flex gap-2 text-[11.5px]"><span className="w-32 shrink-0 capitalize text-slate-400">{k.replace(/_/g, " ")}</span><span className="font-semibold text-lx-navy">{String(v as any)}</span></div>
                    ))}
                  </div>
                )}
                {payeeCtx?.warnings?.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {payeeCtx.warnings.map((w: string, i: number) => (
                      <div key={i} className="rounded-lg bg-amber-50 px-3 py-1.5 text-[11.5px] font-medium text-amber-800">⚠ {w}</div>
                    ))}
                  </div>
                )}
                {payeeCtx?.budget && (
                  <div className="mt-2 rounded-lg bg-white px-3 py-1.5 text-[11.5px] text-slate-500">
                    Budget {payeeCtx.budget.line} — remaining <b className="text-lx-navy">{INR(payeeCtx.budget.remaining)}</b>
                  </div>
                )}
                {payeeCtx?.finance?.last_payouts?.length > 0 && (
                  <div className="mt-1.5 rounded-lg bg-white px-3 py-1.5 text-[11.5px] text-slate-500">
                    Last payouts: {payeeCtx.finance.last_payouts.slice(0, 3).map((p: any) => `${p.date?.slice(0, 10)} ${INR(p.amount)}`).join(" · ")}
                  </div>
                )}
              </div>
            )}
            {!payee && payees.length === 0 && q.trim().length >= 2 && <div className="py-4 text-center text-[12.5px] text-slate-400">No payee matches “{q}”.</div>}
            {!payee && q.trim().length < 2 && <EmptyState title="Search to start a payout" description="Pick a payee to auto-fill their card, or type a new one below. The policy chip reacts live as you type the amount." icon={Search} />}
          </Panel>

          <Panel title="Expense request" subtitle="Fuel requires the vehicle; non-cash modes require a reference">
            {err && <Banner tone="danger">{err}</Banner>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Department" required>
                <select className={inputCls} value={form.cost_center} onChange={e => setForm({ ...form, cost_center: e.target.value })}>
                  {DEPARTMENTS.map(d => <option key={d}>{d}</option>)}
                </select></Field>
              <Field label="Category" required>
                <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                  {EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select></Field>
              <Field label="Payee" required hint={payee ? "From the card above" : "Type the payee name"}>
                <input className={inputCls} value={payee?.name || ""} onChange={() => { }} placeholder="Search a payee first…" readOnly={!!payee}
                  disabled={false} /></Field>
              <Field label="Vehicle" required={/fuel/i.test(form.category)} hint={/fuel/i.test(form.category) ? "Registration number" : "Fuel payouts only"}>
                <input className={inputCls} value={form.vehicle_no} onChange={e => setForm({ ...form, vehicle_no: e.target.value })} placeholder="KA-01-AB-1234" /></Field>
              <Field label={`Amount (${CUR()})`} required hint={preview?.policy?.split_bill_triggered ? `Split-bill guard: ${CUR()}${fmt(preview.policy.split_bill_total)} same payee + category today` : undefined}>
                <input type="number" min={1} className={inputCls} value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="4800" /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Litres (opt.)"><input type="number" className={inputCls} value={form.litres} onChange={e => setForm({ ...form, litres: e.target.value })} placeholder="48" /></Field>
                <Field label={`Rate ${CUR()}/L (opt.)`}><input type="number" className={inputCls} value={form.rate} onChange={e => setForm({ ...form, rate: e.target.value })} placeholder="100" /></Field>
              </div>
              <Field label="Payout type" required>
                <select className={inputCls} value={form.payout_type} onChange={e => setForm({ ...form, payout_type: e.target.value })}>
                  <option>Advance</option><option>Reimbursement</option>
                </select></Field>
              <Field label="Payment mode" required>
                <select className={inputCls} value={form.payment_mode} onChange={e => setForm({ ...form, payment_mode: e.target.value })}>
                  {PAY_MODES.map(m => <option key={m}>{m}</option>)}
                </select></Field>
              {form.payment_mode !== "Cash" && (
                <div className="sm:col-span-2"><Field label={`Reference (${form.payment_mode})`} required>
                  <input className={inputCls} value={form.payment_ref} onChange={e => setForm({ ...form, payment_ref: e.target.value })} placeholder="UTR / cheque no / txn id" /></Field></div>
              )}
              <div className="sm:col-span-2"><Field label="Purpose / note" required>
                <textarea rows={2} className={inputCls} value={form.purpose} onChange={e => setForm({ ...form, purpose: e.target.value })} placeholder="Diesel advance for morning route…" /></Field></div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="primary" icon={busy ? Loader2 : FileText} disabled={busy || !(amt > 0) || !payee || form.purpose.trim().length < 5} onClick={submit}>
                {busy ? "Submitting…" : "Submit & Generate Invoice"}
              </Button>
              <Button variant="outline" onClick={() => { setForm({ ...form, amount: "", litres: "", rate: "", purpose: "", payment_ref: "" }); setPreview(null); setResult(null); }}>Clear</Button>
              <span className="text-[11.5px] text-slate-400">Submitted once only — nothing is paid or posted until the approval rule is met.</span>
            </div>
          </Panel>

          {result && (
            <Panel title={result.state === "AUTO_APPROVED" ? "Auto-approved by policy" : "Sent for approval"}
              subtitle={`${result.request?.request_code} · ${INR(result.request?.amount)}`}>
              {result.state === "AUTO_APPROVED" ? (
                <>
                  <Banner tone="success">No higher approval needed (≤ {CUR()}5,000.00 rule, policy v{result.policy?.version}). The payout advice is ready — the department owner (Transport Manager for fuel) was notified automatically. Release the payment when the payee is at the counter.</Banner>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="primary" icon={Banknote} disabled={!!result.released} onClick={() => release(result.request.id)}>
                      {result.released ? "Payment released" : `Release payment (${form.payment_mode})`}</Button>
                    {result.advice?.doc && <Button size="sm" variant="outline" icon={Printer} onClick={() => setAdviceDoc(result.advice.doc)}>Print advice</Button>}
                  </div>
                  {result.released && <Banner tone="info">{result.released.note}</Banner>}
                </>
              ) : (
                <Banner tone="warn">
                  {result.policy?.label} — {result.policy?.approvers?.join(" / ")}. The advice is generated only after approval (track it in Expense Approvals); the approver is notified automatically.
                  {result.policy?.split_bill_triggered ? ` Split-bill guard applied: ${CUR()}${fmt(result.policy.split_bill_total)} cumulative today.` : ""}
                </Banner>
              )}
            </Panel>
          )}
        </div>

        <div className="space-y-4">
          <Panel title="Approval rule check" subtitle="Updates as you type the amount — shows who must approve and the budget left">
            {preview?.policy ? (
              <div className={cn("rounded-xl px-4 py-3", preview.policy.state === "AUTO_APPROVED" ? "border border-emerald-200 bg-emerald-50/70" : "border border-amber-200 bg-amber-50/70")}>
                <div className={cn("text-[11px] font-bold uppercase tracking-wide", preview.policy.state === "AUTO_APPROVED" ? "text-lx-positive" : "text-lx-attention")}>
                  {preview.policy.state === "AUTO_APPROVED" ? `Auto-approved (≤ ${CUR()}${fmt(preview.policy.threshold)})` : `Needs approval — ${preview.policy.label}`}
                </div>
                {preview.policy.state !== "AUTO_APPROVED" && <div className="mt-0.5 text-[12px] text-lx-ink">Approvers: {preview.policy.approvers?.join(", ")}</div>}
                {preview.policy.split_bill_triggered && <div className="mt-1 text-[11.5px] text-red-600">Split-bill guard: {CUR()}{fmt(preview.policy.split_bill_total)} cumulative for this payee + category today.</div>}
              </div>
            ) : (
              <div className="rounded-xl border-2 border-dashed border-lx-border bg-lx-soft/40 px-4 py-5 text-center text-[12px] text-slate-400">
                Type an amount to see the policy decision and budget impact.
              </div>
            )}
            {preview?.budget && (
              <div className="mt-2 rounded-xl border border-lx-border px-4 py-3">
                <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Budget preview</div>
                <div className="mt-1 text-[13px] font-semibold text-lx-navy">{preview.budget.line}</div>
                <div className="mt-1 flex items-center justify-between text-[12.5px]">
                  <span className="text-slate-500">Remaining now</span><span className="font-bold text-lx-navy">{INR(preview.budget.remaining)}</span>
                </div>
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-slate-500">After this payout</span>
                  <span className={cn("font-bold", preview.budget.remaining_after < 0 ? "text-red-600" : "text-lx-navy")}>{INR(preview.budget.remaining_after)}</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">Burn {preview.budget.burn_pct}% · <BudgetStatusChip status={preview.budget.status} /></div>
              </div>
            )}
          </Panel>
          <Panel title="Recent payouts">
            <DataTable rows={recent?.requests?.slice(0, 8) || []} columns={[
              { key: "request_code", label: "Code" },
              { key: "payee_name", label: "Payee", render: r => <span className="font-medium">{r.payee_name || "—"}</span> },
              { key: "amount", label: "Amount", render: r => INR(r.amount) },
              { key: "state", label: "State", render: r => <StateChip state={r.status} /> },
            ]} empty={<EmptyState title="No payouts yet" />} />
          </Panel>
        </div>
      </div>
      {/* Extracurricular activity income (user request): finance staff take money
          in any channel for the activities; it reflects when the Other Activities
          Income report is run in the Report Centre. */}
      <AdvicePreview doc={adviceDoc} open={!!adviceDoc} onClose={() => setAdviceDoc(null)} />
    </div>
  );
}

/* ============================ REQUEST DETAIL DRAWER (shared) ============================ */
export function RequestDetailDrawer({ id, onClose, onChanged }: { id: number | null; onClose: () => void; onChanged?: () => void }) {
  const { data, loading, error, reload } = useApi<any>(id ? `/api/finance/v2/expenses/${id}/detail` : null, [id]);
  const [decide, setDecide] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const run_ = async (fn: () => Promise<any>) => { setBusy(true); try { const r = await fn(); setMsg(r.note || r.message || "Done"); reload(); onChanged?.(); } catch (e: any) { setMsg(e.message); } setBusy(false); };
  const e = data?.request;
  return (
    <Modal open={id !== null} onClose={onClose} title={e ? `${e.request_code} · ${INR(e.amount)}` : "Request"} eyebrow="Expense request" wide
      footer={<><Button variant="outline" onClick={onClose}>Close</Button></>}>
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : e && (
        <div className="space-y-3">
          {msg && <Banner tone="info">{msg}</Banner>}
          <div className="grid gap-2 sm:grid-cols-2">
            {[["Payee", `${e.payee_name} (${e.payee_type})`], ["Department / category", `${e.cost_center} · ${e.category}`],
            ["Vehicle", e.vehicle_no || "—"], ["Payout type", e.payout_type], ["Mode", e.payment_mode || "—"], ["State", ""],
            ["Requested by", `${e.requested_by} · ${e.requested_at?.slice(0, 16)}`], ["Advice", e.advice_no || "—"]].map(([k, v], i) => (
              <div key={i} className="rounded-lg border border-lx-border px-3 py-2">
                <div className="text-[10px] font-bold uppercase text-slate-400">{k}</div>
                <div className="text-[12.5px] font-medium text-lx-navy">{k === "State" ? <StateChip state={e.status} /> : (v as string) || "—"}</div>
              </div>
            ))}
          </div>
          {e.description && <div className="rounded-lg bg-lx-soft/50 px-3 py-2 text-[12.5px] text-lx-ink"><b>Purpose:</b> {e.description}</div>}
          {data.budget && (
            <div className="rounded-xl border border-lx-border px-3.5 py-2.5 text-[12px]">
              <b>Budget — {data.budget.cost_center} / {data.budget.category}:</b> allocated {INR(data.budget.allocated)} · committed {INR(data.budget.committed)} · spent {INR(data.budget.spent)} · remaining <b className={data.budget.remaining < 0 ? "text-red-600" : "text-lx-positive"}>{INR(data.budget.remaining)}</b> · burn {data.budget.burn_pct}% <BudgetStatusChip status={data.budget.status} />
            </div>
          )}
          {(data.steps || []).length > 0 && (
            <Panel title="Approval steps">
              <DataTable rows={data.steps} columns={[
                { key: "tier", label: "Tier" }, { key: "approver_role", label: "Role" }, { key: "approver_name", label: "Approver" },
                { key: "decision", label: "Decision", render: r => <StatusChip status={r.decision === "approve" ? "Approved" : r.decision} /> },
                { key: "reason", label: "Reason" }, { key: "decided_at", label: "At", render: r => r.decided_at?.slice(0, 16) },
              ]} empty={<EmptyState title="No steps yet" />} />
            </Panel>
          )}
          {(data.receipts || []).length > 0 && (
            <Panel title="Receipts">
              <DataTable rows={data.receipts} columns={[
                { key: "filename", label: "File" }, { key: "uploaded_at", label: "Uploaded", render: r => r.uploaded_at?.slice(0, 16) },
                { key: "actual_amount", label: "Actual", render: r => INR(r.actual_amount) },
                { key: "sha256", label: "SHA-256", render: r => <span className="font-mono text-[10.5px]">{r.sha256?.slice(0, 16)}…</span> },
              ]} />
            </Panel>
          )}
          {data.settlement && (
            <Banner tone="success">Settled {data.settlement.kind === "exact" ? "exactly" : data.settlement.kind === "refund_due" ? `— ${CUR()}${fmt(Math.abs(data.settlement.delta))} returned by payee` : `— extra ${CUR()}${fmt(data.settlement.delta)} reimbursed`} · voucher {data.settlement.voucher_no || "—"}</Banner>
          )}
          <Panel title="Audit timeline">
            <div className="space-y-1.5">
              {(data.events || []).map((ev: any, i: number) => (
                <div key={i} className="flex items-center gap-2.5 rounded-lg border border-lx-border px-3 py-1.5 text-[12px]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-lx-positive" />
                  <span className="font-semibold text-lx-navy">{ev.action}</span>
                  <span className="text-slate-400">{ev.actor}</span>
                  <span className="ml-auto text-[11px] text-slate-400">{ev.created_at?.slice(0, 16)}</span>
                </div>
              ))}
              {(!data.events || data.events.length === 0) && <EmptyState title="No events" />}
            </div>
          </Panel>
          <div className="flex flex-wrap gap-2">
            {e.status === "PENDING_APPROVAL" && (
              <Button size="sm" variant="primary" icon={busy ? Loader2 : CheckCircle2} disabled={busy} onClick={() => setDecide({ decision: "approve" })}>Approve</Button>
            )}
            {e.status === "PENDING_APPROVAL" && (
              <>
                <Button size="sm" variant="dangerOutline" icon={XCircle} disabled={busy} onClick={() => setDecide({ decision: "reject" })}>Reject</Button>
                <Button size="sm" variant="outline" icon={Undo2} disabled={busy} onClick={() => setDecide({ decision: "return" })}>Return</Button>
              </>
            )}
            {["AUTO_APPROVED", "APPROVED"].includes(e.status) && (
              <Button size="sm" variant="primary" icon={Banknote} disabled={busy}
                onClick={() => run_(() => api(`/api/finance/v2/expense-requests/${e.id}/payout`, { method: "POST", body: JSON.stringify({ payment_mode: e.payment_mode || "Cash", payment_ref: e.payment_ref }) }))}>
                Release payment</Button>
            )}
            {["RECEIPT_AWAITED", "RECEIPT_UPLOADED"].includes(e.status) && (
              <Button size="sm" variant="outline" icon={Receipt} disabled={busy}
                onClick={() => run_(() => api(`/api/finance/v2/expense-requests/${e.id}/settle`, { method: "POST", body: JSON.stringify({ actual_amount: data.receipts?.[data.receipts.length - 1]?.actual_amount ?? e.amount }) }))}>
                Settle with latest receipt</Button>
            )}
            {data.advice?.doc && <Button size="sm" variant="outline" icon={Printer} onClick={() => window.open(`/api/finance/v2/payout-advices/${data.advice.advice_no}/verify`, "_blank")}>Verify advice</Button>}
          </div>
          <Modal open={!!decide} onClose={() => setDecide(null)} title={`${decide?.decision === "approve" ? "Approve" : decide?.decision === "reject" ? "Reject" : "Return"} ${e.request_code}`}
            footer={<>
              <Button variant="outline" onClick={() => setDecide(null)}>Cancel</Button>
              <Button variant="primary" disabled={busy || (decide?.decision !== "approve" && reason.trim().length < 3)}
                onClick={() => run_(async () => {
                  const r = await api(`/api/finance/v2/expense-requests/${e.id}/decision`, { method: "POST", body: JSON.stringify({ decision: decide.decision, reason }) });
                  setDecide(null); setReason(""); return r;
                })}>Confirm</Button></>}>
            {decide?.decision !== "approve" && <Field label="Reason (mandatory)" required>
              <textarea rows={2} className={inputCls} value={reason} onChange={ev => setReason(ev.target.value)} /></Field>}
            {decide?.decision === "approve" && <Banner tone="info">Approval commits {INR(e.amount)} on the budget line, generates the payout advice and posts the payment voucher. The requester can never approve their own request.</Banner>}
          </Modal>
        </div>
      )}
    </Modal>
  );
}

/* ============================ APPROVAL INBOX (§10) ============================ */
export function ApprovalInboxTab() {
  const [scope, setScope] = React.useState("waiting");
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState<number | null>(null);
  const { data, loading, error, reload } = useApi<any>(`/api/finance/v2/expense-requests?scope=${scope}&q=${encodeURIComponent(q)}`, [scope, q]);
  const [decide, setDecide] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const doDecision = async (row: any, decision: string) => {
    setBusy(true);
    try {
      const r = await api(`/api/finance/v2/expense-requests/${row.id}/decision`, { method: "POST", body: JSON.stringify({ decision, reason }) });
      setMsg(r.note || `${row.request_code} ${decision}d.`); setDecide(null); setReason(""); reload();
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      {msg && <Banner tone="info">{msg}</Banner>}
      <Panel title="Approval Inbox" subtitle={`Threshold ${CUR()}${fmt(data?.threshold ?? 5000)} · requester can never approve their own request · SLA applies`}
        actions={<>
          <SearchInput value={q} onChange={setQ} placeholder="Code / payee…" className="w-52" />
          <Select value={scope} onChange={setScope} options={[{ value: "waiting", label: "Waiting for decision" }, { value: "mine", label: "I requested" }, { value: "all", label: "All" }]} />
        </>}>
        {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.requests || []} onRowClick={r => setOpen(r.id)} columns={[
            { key: "request_code", label: "Code" },
            { key: "cost_center", label: "Dept", render: r => <span>{r.cost_center}<span className="block text-[11px] text-slate-400">{r.category}</span></span> },
            { key: "payee_name", label: "Payee" },
            { key: "amount", label: "Amount", render: r => <b>{INR(r.amount)}</b> },
            { key: "budget", label: "Budget left", render: r => r.budget ? <span className={r.budget.remaining < 0 ? "font-semibold text-red-600" : ""}>{INR(r.budget.remaining)}</span> : "—" },
            { key: "requested_by", label: "By" },
            { key: "age_days", label: "Age", render: r => r.age_days === null ? "—" : `${r.age_days}d` },
            { key: "state", label: "State", render: r => <span className="flex items-center gap-1.5"><StateChip state={r.state} />{r.legacy && <span className="rounded bg-slate-100 px-1.5 py-px text-[10px] font-bold text-slate-400">legacy</span>}</span> },
            { key: "act", label: "", className: "text-right", render: r => (
              <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
                {r.state === "PENDING_APPROVAL" && r.can_decide && (
                  <>
                    <Button size="sm" variant="primary" onClick={() => setDecide({ row: r, decision: "approve" })}>Approve</Button>
                    <Button size="sm" variant="dangerOutline" onClick={() => setDecide({ row: r, decision: "reject" })}>Reject</Button>
                    <Button size="sm" variant="outline" onClick={() => setDecide({ row: r, decision: "return" })}>Return</Button>
                  </>
                )}
                {r.state === "PENDING_APPROVAL" && !r.can_decide && <span className="text-[11px] text-slate-400">Waiting for {r.approvers?.join(" / ") || "approver"}</span>}
                {r.auto_eligible && r.state === "PENDING_APPROVAL" && <span className="rounded bg-emerald-50 px-1.5 py-px text-[10px] font-bold text-lx-positive">≤ threshold</span>}
                <Button size="sm" variant="ghost" onClick={() => setOpen(r.id)}>Detail</Button>
              </div>) },
          ]} empty={<EmptyState title="Nothing waiting" description={`Requests at or below ${CUR()}5,000 auto-approve by policy and never appear here.`} />} />
        )}
      </Panel>
      <RequestDetailDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />
      <Modal open={!!decide} onClose={() => setDecide(null)} title={`${decide?.decision === "approve" ? "Approve" : decide?.decision === "reject" ? "Reject" : "Return"} ${decide?.row?.request_code}`}
        footer={<>
          <Button variant="outline" onClick={() => setDecide(null)}>Cancel</Button>
          <Button variant="primary" disabled={busy || (decide?.decision !== "approve" && reason.trim().length < 3)} onClick={() => doDecision(decide.row, decide.decision)}>Confirm</Button>
        </>}>
        {decide?.decision !== "approve" && <Field label="Reason (mandatory)" required>
          <textarea rows={2} className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder={decide?.decision === "reject" ? "Why is this rejected?" : "What should the requester correct?"} /></Field>}
        {decide?.decision === "approve" && (
          <Banner tone="info">{INR(decide?.row?.amount)} will be committed on {decide?.row?.budget?.line || "the budget line"}, the payout advice generated and the payment voucher posted.{decide?.row?.auto_eligible ? " This amount is at/below the threshold — it will be recorded as approved by policy." : ""}</Banner>
        )}
      </Modal>
    </div>
  );
}

/* ============================ RECEIPTS & SETTLEMENT (§10) ============================ */
export function ReceiptsSettlementTab() {
  const [list, setList] = React.useState("awaited");
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/expense-requests?scope=all");
  const [upload, setUpload] = React.useState<any>(null);
  const [file, setFile] = React.useState<any>(null);
  const [ocr, setOcr] = React.useState<any>(null);
  const [actual, setActual] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const withOverdue = (data?.requests || []).map((r: any) => ({ ...r, overdue: r.status === "RECEIPT_AWAITED" && r.receipt_due && r.receipt_due < new Date().toISOString().slice(0, 10) }));
  const rowsFinal = list === "awaited" ? withOverdue.filter(r => r.status === "RECEIPT_AWAITED" && !r.overdue)
    : list === "overdue" ? withOverdue.filter(r => r.status === "RECEIPT_AWAITED" && r.overdue)
    : list === "uploaded" ? withOverdue.filter(r => r.status === "RECEIPT_UPLOADED")
    : withOverdue.filter(r => ["SETTLED", "CLOSED"].includes(r.status));
  const doUpload = async () => {
    setBusy(true); setMsg("");
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result).split(",")[1]);
        fr.onerror = reject;
        fr.readAsDataURL(file);
      });
      const up = await api<any>(`/api/finance/v2/expense-requests/${upload.id}/receipts`, { method: "POST", body: JSON.stringify({ filename: file.name, data_base64: b64 }) });
      setMsg(`Receipt stored (sha256 ${up.sha256?.slice(0, 12)}…). ${up.note}`);
      let o: any = null;
      try { const r = await api<any>(`/api/finance/v2/receipts/${up.receipt_id}/ocr`, { method: "POST", body: JSON.stringify({}) }); o = r.ocr; setOcr(r.ocr); if (o && o.fields?.total) setActual(String(o.fields.total)); }
      catch (e: any) { setMsg(up.note + " Reader unavailable — enter the amount manually."); }
      reload();
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const doSettle = async (kind: string) => {
    setBusy(true);
    try {
      const r = await api<any>(`/api/finance/v2/expense-requests/${upload.id}/settle`, { method: "POST", body: JSON.stringify({ actual_amount: Number(actual) }) });
      setMsg(r.note); setUpload(null); setOcr(null); setFile(null); setActual(""); reload();
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const delta = upload && actual !== "" ? Number(actual) - upload.amount : 0;
  return (
    <div className="space-y-3">
      {msg && <Banner tone="info">{msg}</Banner>}
      <Panel title="Receipts & Settlement" subtitle="Advances release money first and expect a receipt; duplicates are blocked by file hash"
        actions={<Select value={list} onChange={setList} options={[
          { value: "awaited", label: "Receipts awaited" }, { value: "overdue", label: "Overdue" },
          { value: "uploaded", label: "Uploaded (to settle)" }, { value: "settled", label: "Settled" }]} />}>
        {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={rowsFinal} columns={[
            { key: "request_code", label: "Code" }, { key: "payee_name", label: "Payee" },
            { key: "amount", label: "Advance", render: r => INR(r.amount) },
            { key: "payout_type", label: "Type" },
            { key: "paid_at", label: "Paid", render: r => r.paid_at?.slice(0, 10) },
            { key: "receipt_due", label: "Due", render: r => r.receipt_due ? <span className={r.overdue ? "font-bold text-red-600" : ""}>{r.receipt_due}</span> : "—" },
            { key: "state", label: "State", render: r => <StateChip state={r.state} /> },
            { key: "act", label: "", className: "text-right", render: r => (
              <Button size="sm" variant="soft" onClick={() => { setUpload(r); setActual(String(r.amount)); setOcr(null); setFile(null); }}>
                {r.status === "RECEIPT_UPLOADED" ? "Settle" : "Upload receipt"}</Button>) },
          ]} empty={<EmptyState title="Nothing here" description="Advances appear here after the payment is released." />} />
        )}
      </Panel>
      <Modal open={!!upload} onClose={() => setUpload(null)} title={`Receipt — ${upload?.request_code}`} eyebrow={`${upload?.payee_name} · advance ${INR(upload?.amount)}`} wide
        footer={<>
          <Button variant="outline" onClick={() => setUpload(null)}>Cancel</Button>
          {file && <Button variant="primary" icon={busy ? Loader2 : Receipt} disabled={busy} onClick={doUpload}>Upload & read</Button>}
          {actual !== "" && <Button variant="primary" icon={CheckCircle2} disabled={busy} onClick={() => doSettle(delta === 0 ? "exact" : delta < 0 ? "refund_due" : "extra_due")}>Confirm settlement</Button>}
        </>}>
        <div className="space-y-3">
          <Field label="Receipt photo or PDF (≤ 15 MB)" required hint="Duplicate files are rejected by hash">
            <div className="flex flex-wrap items-center gap-2"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="text-[12.5px]"
              onChange={e => { setFile(e.target.files?.[0] || null); setOcr(null); }} />
              <ScanButton output="image" label="Scan receipt" name="receipt" title="Scan the receipt" onFiles={fl => { setFile(fl[0] || null); setOcr(null); }} />
              {file && <span className="text-[11.5px] text-slate-500">{file.name}</span>}</div></Field>
          {ocr && (
            <div className="rounded-xl border border-lx-border px-3.5 py-3">
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Receipt reader — {ocr.model_version}</div>
              <div className="mt-1 grid grid-cols-3 gap-2 text-[12px]">
                {Object.entries(ocr.fields || {}).map(([k, v]: any) => (
                  <div key={k} className="rounded-lg bg-lx-soft/50 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase text-slate-400">{k} · {Math.round(ocr.confidence?.[k] ?? 0)}%</div>
                    <div className="font-semibold text-lx-navy">{v ?? "—"}</div>
                  </div>
                ))}
              </div>
              {(ocr.checks || []).map((c: any, i: number) => (
                <div key={i} className={cn("mt-1 flex items-center gap-1.5 text-[11.5px]", c.ok ? "text-lx-positive" : "text-red-600")}>
                  {c.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}{c.check}: {c.detail}
                </div>
              ))}
              <div className="mt-1 text-[11px] text-slate-400">Match score {ocr.match_score ?? "—"}% — confirm the fields before settling.</div>
            </div>
          )}
          <Field label={`Actual amount (${CUR()})`} required hint="From the receipt">
            <input type="number" className={inputCls} value={actual} onChange={e => setActual(e.target.value)} /></Field>
          {actual !== "" && (
            <div className={cn("rounded-xl px-3.5 py-2.5 text-[12.5px]", Math.abs(delta) < 0.01 ? "border border-emerald-200 bg-emerald-50/70" : delta < 0 ? "border border-amber-200 bg-amber-50/70" : "border border-sky-200 bg-sky-50/70")}>
              {Math.abs(delta) < 0.01 ? "Exact match — the advance is fully accounted." :
                delta < 0 ? `${CUR()}${fmt(-delta)} to be returned by the payee (a receipt voucher will be posted).` :
                  `Extra ${CUR()}${fmt(delta)} to be reimbursed (policy-checked on the cumulative total).`}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

/* ============================ REIMBURSEMENTS (§9) ============================ */
export function ReimbursementsTab() {
  const [cat, setCat] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/finance/v2/reimbursements?category=${cat}`, [cat]);
  const [create, setCreate] = React.useState(false);
  const [form, setForm] = React.useState<any>({ category: "Business Expenses", claimant: "", counterparty: "", claim_no: "", department: "Operations", claimed: "", notes: "" });
  const [decide, setDecide] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const k = data?.kpis || {};
  return (
    <div className="space-y-3">
      {msg && <Banner tone="info">{msg}</Banner>}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Claims registered" value={k.claimed ? `${fmt(k.claimed, 0)}` : "0"} icon={ClipboardList} />
        <KpiCard label="Approved value" value={INR(k.approved)} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Settled value" value={INR(k.settled)} icon={Wallet} tone="bg-cyan-50 text-cyan-700" />
        <KpiCard label="Pending" value={k.pending ?? 0} icon={AlertTriangle} tone="bg-amber-50 text-lx-attention" />
      </div>
      <Panel title="Reimbursements & Refunds" subtitle="Business expenses (school pays staff) · insurance & government (school recovers) · fee refunds"
        actions={<>
          <Select value={cat} onChange={setCat} placeholder="All categories" options={[
            { value: "", label: "All" }, { value: "Business Expenses", label: "Business Expenses" }, { value: "Insurance Claims", label: "Insurance Claims" },
            { value: "Government & Taxes", label: "Government & Taxes" }, { value: "Fee Refunds", label: "Fee Refunds" }]} />
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setCreate(true)}>New claim</Button>
          <Button size="sm" variant="outline" icon={Download} onClick={() => downloadFile("/api/finance/v2/reports/run?key=reimbursement_register&period=financial_year&format=csv", "reimbursement_register.csv")}>Export</Button>
        </>}>
        {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.reimbursements || []} columns={[
            { key: "code", label: "Code" },
            { key: "category", label: "Category", render: r => <span>{r.category}<span className="block text-[11px] text-slate-400">{r.direction}</span></span> },
            { key: "claimant", label: "Claimant", render: r => <span className="font-medium">{r.claimant}<span className="block text-[11px] text-slate-400">{r.counterparty || ""}</span></span> },
            { key: "claimed", label: "Claimed", render: r => INR(r.claimed) },
            { key: "approved", label: "Approved", render: r => r.approved == null ? "—" : INR(r.approved) },
            { key: "settled", label: "Settled", render: r => INR(r.settled) },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "voucher_no", label: "Voucher", render: r => r.voucher_no || "—" },
            { key: "act", label: "", className: "text-right", render: r => (
              <div className="flex justify-end gap-1">
                {["Claimed", "Filed", "Requested", "Docs requested", "Under review", "Processing"].includes(r.status) && (
                  <Button size="sm" variant="soft" onClick={() => setDecide({ row: r, kind: "decision" })}>Decide</Button>)}
                {r.status === "Approved" && <Button size="sm" variant="primary" onClick={() => setDecide({ row: r, kind: "settle" })}>Settle</Button>}
              </div>) },
          ]} empty={<EmptyState title="No claims yet" description="Register a business expense, insurance claim or tax refund — one history for all money paid back." />} />
        )}
      </Panel>
      <Modal open={create} onClose={() => setCreate(false)} title="New reimbursement / claim"
        footer={<>
          <Button variant="outline" onClick={() => setCreate(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            setErr("");
            try {
              const r = await api("/api/finance/v2/reimbursements", { method: "POST", body: JSON.stringify({ ...form, claimed: Number(form.claimed) }) });
              setMsg(`${r.code} registered (${r.direction}).`); setCreate(false); setForm({ category: "Business Expenses", claimant: "", counterparty: "", claim_no: "", department: "Operations", claimed: "", notes: "" }); reload();
            } catch (e: any) { setErr(e.message); }
          }}>Register claim</Button></>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Category" required>
            <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
              {["Business Expenses", "Insurance Claims", "Government & Taxes", "Fee Refunds"].map(c => <option key={c}>{c}</option>)}
            </select></Field>
          <Field label="Claimant" required><input className={inputCls} value={form.claimant} onChange={e => setForm({ ...form, claimant: e.target.value })} placeholder="Staff name / School" /></Field>
          <Field label="Counterparty" hint="Insurer / authority / vendor"><input className={inputCls} value={form.counterparty} onChange={e => setForm({ ...form, counterparty: e.target.value })} /></Field>
          <Field label="Claim / policy no."><input className={inputCls} value={form.claim_no} onChange={e => setForm({ ...form, claim_no: e.target.value })} /></Field>
          <Field label={`Claimed (${CUR()})`} required><input type="number" className={inputCls} value={form.claimed} onChange={e => setForm({ ...form, claimed: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Notes"><textarea rows={2} className={inputCls} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Field></div>
        </div>
      </Modal>
      <Modal open={!!decide} onClose={() => setDecide(null)} title={decide?.kind === "settle" ? `Settle ${decide?.row?.code}` : `Decide ${decide?.row?.code}`}
        footer={<>
          <Button variant="outline" onClick={() => setDecide(null)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            try {
              const r = decide.kind === "settle"
                ? await api(`/api/finance/v2/reimbursements/${decide.row.id}/settle`, { method: "POST", body: JSON.stringify({ mode: "Bank Transfer" }) })
                : await api(`/api/finance/v2/reimbursements/${decide.row.id}/decision`, { method: "POST", body: JSON.stringify({ approved: Number(decide.approved ?? decide.row.claimed), reason: decide.reason || "Reviewed" }) });
              setMsg(r.note || `${decide.row.code} updated.`); setDecide(null); reload();
            } catch (e: any) { setMsg(e.message); setDecide(null); }
          }}>Confirm</Button></>}>
        {decide?.kind === "settle" ? (
          <Banner tone="info">Settling {INR(decide?.row?.approved ?? decide?.row?.claimed)} by bank transfer — a voucher is posted and the claim closes.</Banner>
        ) : (
          <div className="grid gap-3">
            <Field label={`Approved amount (${CUR()})`} required hint={`Claimed: ${INR(decide?.row?.claimed)}`}>
              <input type="number" className={inputCls} value={decide?.approved ?? decide?.row?.claimed ?? ""} onChange={e => setDecide({ ...decide, approved: e.target.value })} /></Field>
            <Field label="Decision note" required><textarea rows={2} className={inputCls} value={decide?.reason || ""} onChange={e => setDecide({ ...decide, reason: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ============================ COCKPIT v2 helpers (used by FinancialPlanning) ============================ */
export function TodayStrip({ today }: { today: any }) {
  const cards = [
    { label: "Collected today", value: INR(today?.collected), icon: IndianRupee, tone: "bg-emerald-50 text-lx-positive" },
    { label: "Spent today", value: INR(today?.spent), icon: Banknote, tone: "bg-red-50 text-red-600" },
    { label: "Pending approvals", value: today?.pendingApprovals ?? 0, icon: AlertTriangle, tone: "bg-amber-50 text-lx-attention" },
    { label: "Receipts awaited", value: today?.receiptsAwaited ?? 0, icon: Receipt, tone: "bg-cyan-50 text-cyan-700" },
    { label: "Over-budget lines", value: today?.overBudgetLines ?? 0, icon: AlertTriangle, tone: "bg-violet-50 text-lx-ai" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
      {cards.map(c => <KpiCard key={c.label} label={c.label} value={c.value} icon={c.icon} tone={c.tone} />)}
    </div>
  );
}
export function BudgetTableV2({ budgets, onLedger }: { budgets: any[]; onLedger?: (id: number) => void }) {
  return (
    <DataTable rows={budgets || []} onRowClick={onLedger ? (r => onLedger(r.id)) : undefined} columns={[
      { key: "cost_center", label: "Cost Centre" },
      { key: "category", label: "Category" },
      { key: "allocated", label: "Allocated", render: r => INR(r.allocated ?? r.budgeted) },
      { key: "committed", label: "Committed", render: r => INR(r.committed) },
      { key: "spent", label: "Spent", render: r => INR(r.spent ?? r.actual) },
      { key: "remaining", label: "Remaining", render: r => <b className={r.remaining < 0 ? "text-red-600" : "text-lx-positive"}>{INR(r.remaining)}</b> },
      { key: "burn_pct", label: "Burn %", render: r => (
        <span className="flex items-center gap-2"><span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${r.burn_pct > 100 ? "bg-red-500" : r.burn_pct >= 90 ? "bg-orange-400" : "bg-lx-primary"}`} style={{ width: `${Math.min(100, r.burn_pct)}%` }} /></span>{fmt(r.burn_pct)}%</span>) },
      { key: "status", label: "Status", render: r => <BudgetStatusChip status={r.status} /> },
      { key: "act", label: "", render: r => onLedger ? <Button size="sm" variant="ghost" onClick={() => onLedger(r.id)}>Ledger</Button> : null },
    ]} empty={<EmptyState title="No budget lines" />} />
  );
}
export function BudgetLedgerDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const { data, loading, error, reload } = useApi<any>(id ? `/api/finance/v2/budgets/${id}/ledger` : null, [id]);
  return (
    <Modal open={id !== null} onClose={onClose} title={data ? `${data.budget.cost_center} / ${data.budget.category}` : "Budget ledger"}
      eyebrow="Department ledger" wide footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : data && (
        <div className="space-y-3">
          <div className="rounded-xl border border-lx-border px-3.5 py-2.5 text-[12px]">
            Allocated {INR(data.budget.allocated)} · committed {INR(data.budget.committed)} · spent {INR(data.budget.spent)} · remaining <b>{INR(data.budget.remaining)}</b> · {data.budget.burn_pct}% <BudgetStatusChip status={data.budget.status} />
          </div>
          <Panel title="Movements (append-only)">
            <DataTable rows={data.movements || []} columns={[
              { key: "created_at", label: "At", render: r => r.created_at?.slice(0, 16) },
              { key: "type", label: "Type" }, { key: "amount", label: "Amount", render: r => <b className={r.amount < 0 ? "text-red-600" : "text-lx-positive"}>{INR(r.amount)}</b> },
              { key: "ref", label: "Reference" }, { key: "actor", label: "Actor" },
            ]} empty={<EmptyState title="No movements yet" />} />
          </Panel>
          <Panel title="Vouchers touching this category">
            <DataTable rows={data.vouchers || []} columns={[
              { key: "voucher_no", label: "Voucher" }, { key: "date", label: "Date" },
              { key: "amount", label: "Amount", render: r => INR(r.amount) }, { key: "narration", label: "Narration" },
            ]} empty={<EmptyState title="No vouchers" />} />
          </Panel>
        </div>
      )}
    </Modal>
  );
}

/* ============================ MONEY COMMAND CENTER (§20) ============================ */
export function CommandCenter() {
  const [period, setPeriod] = React.useState("this_month");
  const { data, loading, error, reload } = useApi<any>(`/api/finance/v2/overview?period=${period}`, [period]);
  const c = data?.command;
  return (
    <div className="space-y-4">
      <Hero title="Money Command Center" icon={BarChart3}
        subtitle="Where money comes from and where it goes — every number drills to the ledger, the voucher and the document"
        action={<div className="flex items-center gap-2">
          <Select value={period} onChange={setPeriod} options={[
            { value: "today", label: "Today" }, { value: "this_week", label: "This week" }, { value: "this_month", label: "This month" },
            { value: "this_quarter", label: "This quarter" }, { value: "term1", label: "Term 1" }, { value: "term2", label: "Term 2" },
            { value: "academic_year", label: "Academic year" }, { value: "financial_year", label: "Financial year" }]} />
          <Button size="sm" variant="outline" icon={Printer} onClick={printActiveDocs}>Print</Button>
        </div>} />
      {/* Print output = a branded Money Command Center document only (never the whole page). */}
      <PrintDocs pages={loading || !c ? [] : [
        <>
          <DocLetterhead docTitle="Money Command Center" docMeta={[`Period: ${period.replace(/_/g, " ")}`, `Generated ${new Date().toLocaleDateString(DLOC())}`]} />
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[["Money In", c.moneyIn, "text-emerald-700"], ["Money Out", c.moneyOut, "text-red-700"], ["Net", c.net, c.net < 0 ? "text-red-700" : "text-emerald-700"],
              ["Cash + Bank", c.cashBank, ""], ["Fees due to us", c.receivable, ""], ["We owe (payables)", c.payable, ""]].map(([k, v, cls]) => (
              <div key={k as string} className="rounded-xl border border-[#DCE4F2] px-3 py-2">
                <div className="text-[9.5px] font-bold uppercase tracking-wide text-[#5B6B8C]">{k as any}</div>
                <div className={`text-[14px] font-bold ${cls as any}`}>{typeof v === "number" ? INR(v as number) : (v as any)}</div>
              </div>
            ))}
          </div>
          {(c.inOut || c.map || []).length > 0 && (
            <table className="mt-4 w-full text-[11px]">
              <thead><tr className="bg-[#172B55] text-left text-white"><th className="px-2.5 py-1.5">Flow</th><th className="px-2.5 py-1.5 text-right">Amount</th></tr></thead>
              <tbody>{(c.inOut || c.map || []).map((b: any, i: number) => (
                <tr key={i} className="border-b border-[#DCE4F2]"><td className="px-2.5 py-1.5">{b.label || b.name}</td><td className="px-2.5 py-1.5 text-right tabular-nums">{INR(b.value ?? b.amount)}</td></tr>
              ))}</tbody>
            </table>
          )}
          <div className="mt-5 text-[10.5px] text-[#5B6B8C]">Every figure on this document derives from the hash-chained finance ledger. Verification: Reports → Audit Trail.</div>
          <DocFooter note="Money Command Center — LearnX Finance v2" />
        </>,
      ]} />
      {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : c && (
        <>
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-3 2xl:grid-cols-6">
            <KpiCard label="Money In" value={INR(c.moneyIn)} icon={IndianRupee} tone="bg-emerald-50 text-lx-positive" />
            <KpiCard label="Money Out" value={INR(c.moneyOut)} icon={Banknote} tone="bg-red-50 text-red-600" />
            <KpiCard label="Net" value={<span className={c.net < 0 ? "text-red-600" : ""}>{INR(c.net)}</span>} icon={Scale} />
            <KpiCard label="Cash + Bank" value={INR(c.cashBank)} icon={Landmark} tone="bg-cyan-50 text-cyan-700" />
            <KpiCard label="Fees due to us" value={INR(c.receivable)} icon={Wallet} tone="bg-amber-50 text-amber-700" context="Unpaid fee invoices" />
            <KpiCard label="We owe (payables)" value={INR(c.payable)} icon={Scale} tone="bg-red-50 text-red-600" context="All liability accounts — as in Accounting" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Money Map — where it comes from, where it goes" subtitle="Click a band to open the ledger behind it">
              <div className="space-y-2.5">
                {c.moneyMap.in.map((m: any) => (
                  <div key={m.label} className="flex items-center gap-3 text-[12.5px]">
                    <span className="w-40 shrink-0 text-lx-ink">{m.label}</span>
                    <div className="h-5 flex-1 rounded-md bg-emerald-100" style={{ maxWidth: `${Math.min(100, (m.value / Math.max(1, ...c.moneyMap.in.map((x: any) => x.value))) * 100)}%` }} />
                    <span className="w-24 shrink-0 text-right font-semibold text-lx-positive">{INR(m.value)}</span>
                  </div>
                ))}
                <div className="my-2 border-t border-dashed border-lx-border" />
                {c.moneyMap.out.map((m: any) => (
                  <div key={m.label} className="flex items-center gap-3 text-[12.5px]">
                    <span className="w-40 shrink-0 text-lx-ink">{m.label}</span>
                    <div className="h-5 flex-1 rounded-md bg-red-100" style={{ maxWidth: `${Math.min(100, (m.value / Math.max(1, ...c.moneyMap.out.map((x: any) => x.value))) * 100)}%` }} />
                    <span className="w-24 shrink-0 text-right font-semibold text-red-600">{INR(m.value)}</span>
                  </div>
                ))}
              </div>
            </Panel>
            <div className="space-y-4">
              <Panel title="Budget health" subtitle="Departments on track / watch / critical / over">
                <div className="space-y-1.5">
                  {(data.budgets || []).map((b: any) => (
                    <div key={b.id} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-1.5 text-[12.5px]">
                      <span className="text-lx-ink">{b.cost_center} <span className="text-slate-400">· {b.category}</span></span>
                      <span className="flex items-center gap-2"><span className={b.remaining < 0 ? "font-semibold text-red-600" : "text-lx-ink"}>{INR(b.remaining)}</span><BudgetStatusChip status={b.status} /></span>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Needs your decision">
                <div className="grid grid-cols-2 gap-2 text-[12.5px]">
                  {[["Approvals waiting", c.decisions.approvalsWaiting], ["Over-budget lines", c.decisions.overBudget],
                  ["Concessions pending", c.decisions.concessionsPending], ["Refunds pending", c.decisions.refundsPending]].map(([l, v]) => (
                    <div key={l as string} className="rounded-lg border border-lx-border px-3 py-2">
                      <div className="text-[10px] font-bold uppercase text-slate-400">{l}</div>
                      <div className="text-[16px] font-bold text-lx-navy">{String(v)}</div>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Collection" subtitle={`Billed ${INR(c.collection.billed)} · collected ${INR(c.collection.collected)}`}>
              <div className="space-y-1.5 text-[12.5px]">
                {Object.entries(c.collection.ageing).map(([b, v]: any) => (
                  <div key={b} className="flex items-center justify-between rounded-lg bg-lx-soft/50 px-3 py-1.5">
                    <span className="text-lx-ink">Defaulters ageing {b}</span><b className="text-lx-attention">{INR(v)}</b>
                  </div>
                ))}
                <div className="flex items-center justify-between px-3 py-1.5"><span className="text-lx-ink">Total overdue</span><b className="text-red-600">{INR(c.collection.defaultersTotal)}</b></div>
              </div>
            </Panel>
            <Panel title="Spend — top payouts">
              {c.spend.topPayouts.length === 0 ? <EmptyState title="No payouts yet" /> : (
                <div className="divide-y divide-[#EEF1F6]">
                  {c.spend.topPayouts.slice(0, 6).map((r: any) => (
                    <div key={r.request_code} className="flex items-center gap-3 py-2 text-[12.5px]">
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium text-lx-navy" title={r.payee_name}>{r.payee_name}</span>
                        <span className="block text-[11px] text-[#64748B]">{r.request_code} · {r.category}</span></span>
                      <span className="whitespace-nowrap font-semibold tabular-nums">{INR(r.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="Cash-flow forecast (next 90 days)">
              <div className="space-y-2 text-[12.5px]">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-lx-positive">Expected collections</div>
                  <div className="text-[16px] font-bold text-lx-navy">{INR(c.forecast.expectedCollections)}</div>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/60 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-red-600">Committed payments</div>
                  <div className="text-[16px] font-bold text-lx-navy">{INR(c.forecast.committedPayments)}</div>
                </div>
                <div className="text-[11px] text-slate-400">Invoices due within 90 days vs approved + pending expense requests.</div>
              </div>
            </Panel>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Alerts & anomalies" subtitle="Advisory — hard rules are enforced at submission">
              <div className="space-y-1.5 text-[12px]">
                {c.alerts.splitBills.map((s: any, i: number) => (
                  <div key={i} className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-1.5 text-lx-attention"><Split className="h-3.5 w-3.5" />{s.payee_name} · {s.category}: {s.n} same-day requests ({CUR()}{fmt(s.total)})</div>
                ))}
                {c.alerts.missingReceipts.map((s: any, i: number) => (
                  <div key={i} className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-1.5 text-red-600"><Receipt className="h-3.5 w-3.5" />{s.request_code} — receipt overdue ({INR(s.amount)})</div>
                ))}
                {c.alerts.weekendPayouts.slice(0, 3).map((s: any, i: number) => (
                  <div key={i} className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-1.5 text-lx-ai"><CalendarClock className="h-3.5 w-3.5" />{s.request_code} paid on a weekend ({INR(s.amount)})</div>
                ))}
                {c.alerts.splitBills.length + c.alerts.missingReceipts.length + c.alerts.weekendPayouts.length === 0 && <EmptyState title="No anomalies detected" />}
              </div>
            </Panel>
            <Panel title="Audit readiness" subtitle="Open exceptions, receipts pending, unreconciled bank items">
              <div className="flex items-center gap-4">
                <div className={cn("flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-full border-8",
                  c.auditReadiness.score >= 80 ? "border-emerald-200 text-lx-positive" : c.auditReadiness.score >= 50 ? "border-amber-200 text-lx-attention" : "border-red-200 text-red-600")}>
                  <span className="text-[24px] font-bold leading-none">{c.auditReadiness.score}</span><span className="text-[10px] font-semibold uppercase">score</span>
                </div>
                <div className="grid flex-1 grid-cols-2 gap-2 text-[12px]">
                  {[["Receipts pending", c.auditReadiness.receiptsPending], ["Over-budget lines", c.auditReadiness.overBudget],
                  ["Unreconciled bank", c.auditReadiness.unreconciledBank], ["Hash chain", c.auditReadiness.chainVerified ? "Verified" : "BROKEN"]].map(([l, v]) => (
                    <div key={l as string} className="rounded-lg border border-lx-border px-2.5 py-1.5">
                      <div className="text-[10px] font-bold uppercase text-slate-400">{l}</div>
                      <div className="font-bold text-lx-navy">{String(v)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

/* ============================ REPORT CENTRE (§11) ============================ */
/* Money-aware number formatting (Report Centre fix, user request): counts, days
   and quantities must never render with a ₹ — only genuine money columns do.
   (Before: the totals band showed “₹2” for a count of 2 sales.) */
const MONEY_KEYS = new Set(["amount", "net", "gross", "tax", "balance", "value", "dr", "cr", "paid", "remaining", "allocated", "spent", "committed", "variance", "po_value", "claimed", "approved", "settled", "system_cash", "counted_cash", "relief"]);
function numFmt(key: string, v: any): string {
  if (typeof v !== "number") return String(v ?? "—");
  return MONEY_KEYS.has(key) ? INR(v) : fmt(v);
}

/* Class-standard printed report (user request — built from the reference invoice
   design, then better): school letterhead with affiliation + contact strip, a
   structured two-card info block (report identity / run identity), the money band,
   amount in words, the full-column table with right-aligned numerics and a ruled
   totals row, the per-activity summary when the report provides one, four signature
   slots with the school-seal note and the e-document clause on every page. Rows
   are chunked across A4 pages with continuation headers — the printed PDF is
   exactly structured and aligned. */
function reportDocPages(d: any, def: any): React.ReactNode[] {
  const cols: string[] = d.columns || [];
  const rows: any[] = d.rows || [];
  const totals: Record<string, any> = d.totals || {};
  const moneyOrNum = (c: string) => MONEY_KEYS.has(c) || rows.some(r => typeof r[c] === "number");
  const title = def?.title || d.report?.title || "Finance Report";
  const periodLabel = `${String(d.period || "").replace(/_/g, " ")} · ${d.period_from} to ${d.period_to}`;
  const grand = ["amount", "net", "balance", "po_value", "dr"].map(k => totals[k]).find(v => typeof v === "number");
  /* Height-aware row chunking (Task 65 fix). Task 64's fixed 24/30 rows-per-page
     was tuned on a 4-row register; the register is now LIVE (ECA collection desk
     + Payout Desk entries) and long particulars wrap across several lines, which
     overflowed the 1123px A4 page. Estimate each row's wrapped height from the
     real column widths and fill every page to a budget that keeps it exactly
     one A4 — continuation pages included, the activity-wise summary reserved. */
  const TABLE_W = 714; // A4 794px minus DocPage px-10 (2 × 40)
  const colW = cols.length ? Math.max(44, (TABLE_W - 16 * cols.length) / cols.length) : TABLE_W;
  const cpl = Math.max(6, Math.floor(colW / 5.9)); // ≈ glyphs per line at 10px
  const wrapLines = (txt: any) => {
    let lines = 1, used = 0;
    for (const w of String(txt ?? "").split(/\s+/).filter(Boolean)) {
      const segs = Math.ceil(w.length / cpl);
      if (segs > 1) { lines += segs - 1 + (used ? 1 : 0); used = w.length % cpl || cpl; continue; }
      const add = used ? w.length + 1 : w.length;
      if (used + add > cpl) { lines++; used = w.length; } else used += add;
    }
    return Math.max(1, lines);
  };
  const rowH = (row: any) => Math.max(1, ...cols.map(c => wrapLines(row[c]))) * 13 + 10;
  // furniture budgets against the 1123px DocPage (calibrated: letterhead + twin
  // cards + money band + words + note ≈ 720 on page 1; continuation header +
  // thead + last-page tfoot/signatures/footer ≈ 360 on later pages)
  const PAGE1_FIXED = 400, CONT_FIXED = 745;
  const byN = d.by_activity?.length || 0;
  const summaryH = byN ? 56 + 23 * byN + 16 : 0;
  const greedy = (src: any[], firstBudget: number, contBudget: number): any[][] => {
    const out: any[][] = [];
    let i = 0, first = true;
    while (i < src.length) {
      const b = first ? firstBudget : contBudget;
      let h = 0, start = i;
      while (i < src.length && h + rowH(src[i]) <= b) { h += rowH(src[i]); i++; }
      if (i === start) { out.push([src[i]]); i++; } // a single row taller than the budget gets its own page
      else out.push(src.slice(start, i));
      first = false;
    }
    return out;
  };
  const takeSuffix = (chunk: any[], budget: number) => {
    let h = 0, n = 0;
    for (let k = chunk.length - 1; k >= 0; k--) {
      const rh = rowH(chunk[k]);
      if (h + rh > budget) break;
      h += rh; n++;
    }
    return n;
  };
  let chunks: any[][] = greedy(rows, PAGE1_FIXED, CONT_FIXED);
  if (!chunks.length) chunks = [[]];
  if (byN) {
    // the activity-wise summary renders on the final page after the table —
    // reserve its height there by moving the table's tail rows to earlier pages
    const last = chunks[chunks.length - 1];
    const cap = Math.max(60, CONT_FIXED - summaryH);
    const nFit = takeSuffix(last, cap);
    const tail = nFit ? last.slice(last.length - nFit) : [];
    const rest = nFit ? last.slice(0, last.length - nFit) : last;
    chunks = [...chunks.slice(0, -1), ...greedy(rest, CONT_FIXED, CONT_FIXED), tail.length ? tail : []];
  }
  return chunks.map((chunk, pi) => {
    const last = pi === chunks.length - 1;
    return (<React.Fragment key={pi}>
      {pi === 0 ? (<>
        <DocLetterhead docTitle={title} docMeta={[
          `${def?.group || d.report?.group || "Finance"}`,
          periodLabel,
          `Run RPT-${d.run?.run_id} · SHA-256 ${String(d.run?.sha256 || "").slice(0, 16)}…`,
          `Generated ${d.generated_at || ""} by ${d.actor || ""}`,
        ]} />
        {/* Structured info cards — the reference invoice's twin blocks, report edition. */}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-[#DCE4F2] bg-[#F8FAFD] px-4 py-2.5">
            <div className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#5B6B8C]">Report</div>
            <div className="mt-1 text-[13px] font-bold text-[#172B55]">{title}</div>
            <div className="text-[10px] leading-snug text-[#5B6B8C]">{def?.description || d.report?.description}</div>
            <div className="mt-1 text-[10px] text-[#5B6B8C]">Campus: {d.filters?.campus || "All HQ"} · Amounts in INR</div>
          </div>
          <div className="rounded-lg border border-[#DCE4F2] bg-[#F8FAFD] px-4 py-2.5 text-right">
            <div className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#5B6B8C]">Run identity</div>
            <div className="mt-1 space-y-0.5 text-[10.5px] text-[#172B55]">
              <div>Report ID <b>RPT-{d.run?.run_id}</b></div>
              <div>Period <b>{periodLabel}</b></div>
              <div>Generated by <b>{d.actor || "—"}</b> at {d.generated_at || "—"}</div>
              <div className="font-mono text-[9px] text-[#5B6B8C]">SHA-256 {String(d.run?.sha256 || "").slice(0, 32)}…</div>
            </div>
          </div>
        </div>
        {Object.keys(totals).length > 0 && (
          <div className="mt-2.5 grid grid-cols-3 gap-2.5">
            {Object.entries(totals).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-[#DCE4F2] bg-white px-3 py-1.5 text-right">
                <div className="text-[9px] font-bold uppercase tracking-wide text-[#5B6B8C]">{k.replace(/_/g, " ")}</div>
                <div className="text-[13px] font-bold tabular-nums text-[#172B55]">{numFmt(k, v)}</div>
              </div>
            ))}
          </div>
        )}
        {typeof grand === "number" && (
          <div className="mt-1.5 rounded-md border-l-[3px] border-[#3048B8] bg-[#F4F7FD] px-3 py-1 text-[10.5px] italic text-[#172B55]">
            Amount in words: {amountInWords(grand)}
          </div>
        )}
        {d.note && <div className="mt-1.5 text-[10px] leading-snug text-[#5B6B8C]">{d.note}</div>}
      </>) : (
        <div className="flex items-baseline justify-between border-b border-[#DCE4F2] pb-2">
          <div className="text-[12px] font-bold text-[#172B55]">{SCHOOL_LETTERHEAD.name} — {title}</div>
          <div className="text-[9.5px] uppercase tracking-wide text-[#5B6B8C]">continued · page {pi + 1} of {chunks.length}</div>
        </div>
      )}
      {/* Full-column table — right-aligned numerics, ruled grand-total row. */}
      <table className="mt-2.5 w-full border-collapse text-[10px]">
        <thead><tr className="bg-[#172B55] text-white">
          {cols.map(c => (
            <th key={c} className={`px-2 py-1 text-[9px] font-bold uppercase tracking-[0.06em] ${moneyOrNum(c) ? "text-right" : "text-left"}`}>{c.replace(/_/g, " ")}</th>
          ))}
        </tr></thead>
        <tbody>
          {chunk.map((row, i) => (
            <tr key={i} className={i % 2 ? "bg-[#F8FAFD]" : "bg-white"}>
              {cols.map(c => (
                <td key={c} className={`border-b border-[#DCE4F2] px-2 py-1 ${moneyOrNum(c) ? "text-right tabular-nums" : "text-left"}`}>
                  {typeof row[c] === "number" ? numFmt(c, row[c]) : (row[c] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {last && cols.some(c => totals[c] != null) && (
          <tfoot><tr className="bg-[#F4F7FD]">
            {cols.map(c => (
              <td key={c} className="border-t-2 border-[#172B55] px-2 py-1.5 text-[10px] font-bold text-[#172B55] text-right">
                {c === cols[0] && totals[c] == null ? "Total" : (totals[c] != null ? numFmt(c, totals[c]) : "")}
              </td>
            ))}
          </tr></tfoot>
        )}
      </table>
      {/* Per-activity summary when the report provides one (Other Activities Income). */}
      {last && d.by_activity?.length ? (<>
        <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.1em] text-[#172B55]">Activity-wise summary</div>
        <table className="mt-1 w-full border-collapse text-[10px]">
          <thead><tr className="bg-[#F1F4F9] uppercase text-[8.5px] text-slate-600">
            <th className="px-2 py-1 text-left">Activity</th><th className="px-2 py-1 text-left">Category</th>
            <th className="px-2 py-1 text-right">Entries</th><th className="px-2 py-1 text-right">Students</th><th className="px-2 py-1 text-right">Amount</th>
          </tr></thead>
          <tbody>
            {d.by_activity.map((a: any, i: number) => (
              <tr key={i} className="border-b border-[#DCE4F2]">
                <td className="px-2 py-1 font-medium text-[#172B55]">{a.activity}</td>
                <td className="px-2 py-1">{a.category}</td>
                <td className="px-2 py-1 text-right tabular-nums">{a.entries}</td>
                <td className="px-2 py-1 text-right tabular-nums">{a.students}</td>
                <td className="px-2 py-1 text-right font-bold tabular-nums text-[#172B55]">{INR(a.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>) : null}
      {last ? (<>
        <DocSignatures note="Sign and stamp across the line — the school seal overlaps the signature area." />
        <DocFooter note={d.note ? `${d.note} This is a computer-generated document of ${SCHOOL_LETTERHEAD.name} and does not require a physical signature or seal to be valid.` : undefined} />
      </>) : <DocFooter note="Continued on the next page…" />}
    </React.Fragment>);
  });
}

/* Window.print fallback path (hidden print:block): the same class-standard pages. */
function ReportDoc({ data }: { data: any }) {
  return <>{reportDocPages(data, null).map((p, i) => <DocPage key={i}>{p}</DocPage>)}</>;
}
/* Report catalogue — grouped by area, filter by group or search, internal spec codes hidden. */
const cleanReportText = (t: string) => String(t || "").replace(/\s*\((?:REP|FBR|SRV|UCR)[^)]*\)/g, "").replace(/\s+/g, " ").trim();
const reportGroupLabel = (g: string) => g === "Finance & Fee Reports" ? "Day sheet & registers" : g;
function ReportCatalogue({ catalogue, value, onPick }: { catalogue: any[]; value: string; onPick: (k: string) => void }) {
  const [group, setGroup] = React.useState("all");
  const [q, setQ] = React.useState("");
  const groups = Array.from(new Set(catalogue.map((c) => reportGroupLabel(c.group))));
  const term = q.trim().toLowerCase();
  const list = catalogue.filter((c) => (group === "all" || reportGroupLabel(c.group) === group)
    && (!term || `${c.title} ${c.description}`.toLowerCase().includes(term)));
  const byGroup = groups.map((g) => ({ g, rows: list.filter((c) => reportGroupLabel(c.group) === g) })).filter((x) => x.rows.length);
  return (
    <Panel title="Reports" subtitle={`${catalogue.length} ready-made reports`} className="lg:sticky lg:top-4 lg:self-start">
      <div className="space-y-2.5">
        <SearchInput value={q} onChange={setQ} placeholder="Search reports…" />
        <div className="flex flex-wrap gap-1.5">
          {["all", ...groups].map((g) => (
            <button key={g} onClick={() => setGroup(g)}
              className={cn("rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
                group === g ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-[#475569] hover:border-[#B9C8EA]")}>
              {g === "all" ? "All" : g}
            </button>
          ))}
        </div>
        <div className="max-h-[calc(100vh-300px)] min-h-[260px] space-y-3 overflow-y-auto pr-1 lx-scroll">
          {byGroup.map(({ g, rows }) => (
            <div key={g}>
              <div className="sticky top-0 z-[1] bg-white pb-1 text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#64748B]">{g} <span className="text-[#94A3B8]">· {rows.length}</span></div>
              <div className="space-y-1">
                {rows.map((c) => (
                  <button key={c.key} onClick={() => onPick(c.key)} title={cleanReportText(c.description)}
                    className={cn("group flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors",
                      value === c.key ? "border-lx-primary bg-lx-selected/60" : "border-transparent hover:border-lx-border hover:bg-[#F7F9FC]")}>
                    <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", value === c.key ? "bg-lx-primary text-white" : "bg-[#EEF1F8] text-[#1E2A78]")}><FileText className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold text-lx-navy">{cleanReportText(c.title)}</span>
                      <span className="block truncate text-[11px] text-[#64748B]">{cleanReportText(c.description)}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-lx-primary" />
                  </button>
                ))}
              </div>
            </div>
          ))}
          {byGroup.length === 0 && <div className="rounded-xl border border-dashed border-lx-border p-5 text-center text-[12.5px] text-[#64748B]">No report matches “{q}”.</div>}
        </div>
      </div>
    </Panel>
  );
}

export function ReportCentreView() {
  const navigate = useApp(s => s.navigate);
  const { data: cat } = useApi<any>("/api/finance/v2/reports");
  const [key, setKey] = React.useState("");
  const [period, setPeriod] = React.useState("this_month");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [result, setResult] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [pack, setPack] = React.useState<any>(null);
  const [packOpen, setPackOpen] = React.useState(false);
  // UCR-02 — column chooser on the report grid; exports always carry every column
  const [hiddenCols, setHiddenCols] = React.useState<string[]>([]);
  const [colsOpen, setColsOpen] = React.useState(false);
  React.useEffect(() => { setHiddenCols([]); setColsOpen(false); }, [result]);
  const shownCols = (result?.columns || []).filter((c: string) => !hiddenCols.includes(c));
  const catalogue = cat?.catalogue || [];
  const def = catalogue.find((c: any) => c.key === key);
  /* Export links carry the custom range too (Report Centre fix): before, a custom
     run exported "custom" without from/to and the file silently covered 2000→today. */
  const exportQ = () => {
    const q = new URLSearchParams({ key, period });
    if (period === "custom") { if (from) q.set("from", from); if (to) q.set("to", to); }
    return q.toString();
  };
  const run = async () => {
    setBusy(true); setErr(""); setResult(null);
    try { setResult(await api<any>("/api/finance/v2/reports/run", { method: "POST", body: JSON.stringify({ key, period, from, to }) })); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <Hero title="Report Centre" icon={ClipboardList}
        subtitle="Daily to financial-year reports that match the dashboards — view on screen, print or save as PDF, or export to Excel and CSV"
        action={<div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={FileText} onClick={() => navigate("finance", "documents", undefined, "Document Centre")}>Document Centre</Button>
          <Button size="sm" variant="outline" icon={ShieldCheck} onClick={() => navigate("finance", "audit")}>Audit Trail</Button>
        </div>} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <ReportCatalogue catalogue={catalogue} value={key} onPick={(k) => { setKey(k); setResult(null); }} />
        <div className="space-y-4">
          <Panel title={def ? cleanReportText(def.title) : "Choose a report"} subtitle={def ? `${reportGroupLabel(def.group)} · ${cleanReportText(def.description)}` : "Pick a report on the left, choose the period and press Run report"}
            actions={def ? <Button size="sm" variant="primary" icon={busy ? Loader2 : BarChart3} disabled={busy} onClick={run}>Run report</Button> : undefined}>
            {err && <Banner tone="danger">{err}</Banner>}
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Period" required>
                <select className={inputCls} value={period} onChange={e => setPeriod(e.target.value)}>
                  {(cat?.periods || []).map((p: any) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select></Field>
              {period === "custom" && (
                <>
                  <Field label="From" required><input type="date" className={inputCls} value={from} onChange={e => setFrom(e.target.value)} /></Field>
                  <Field label="To" required><input type="date" className={inputCls} value={to} onChange={e => setTo(e.target.value)} /></Field>
                </>
              )}
            </div>
            {result && (
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" icon={Download} onClick={() => downloadFile(`/api/finance/v2/reports/run?${exportQ()}&format=csv`, `${key}.csv`)}>CSV</Button>
                  <Button size="sm" variant="outline" icon={Download} onClick={() => downloadFile(`/api/finance/v2/reports/run?${exportQ()}&format=xlsx`, `${key}.xlsx`)}>Excel</Button>
                  <Button size="sm" variant="outline" icon={Printer} onClick={printActiveDocs}>Print / PDF</Button>
                  <div className="relative">
                    <Button size="sm" variant="outline" icon={Columns3} onClick={() => setColsOpen(o => !o)}>
                      Columns{hiddenCols.length ? ` (${result.columns.length - shownCols.length} hidden)` : ""}
                    </Button>
                    {colsOpen && (
                      <div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border border-lx-border bg-white p-2 shadow-lg">
                        <div className="px-1 pb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Show columns</div>
                        {(result.columns || []).map((c: string) => (
                          <label key={c} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-[12px] text-lx-ink hover:bg-lx-soft">
                            <input type="checkbox" checked={!hiddenCols.includes(c)} onChange={() => setHiddenCols(h => h.includes(c) ? h.filter(x => x !== c) : [...h, c])} className="h-3.5 w-3.5 accent-[#3048B8]" />
                            {c.replace(/_/g, " ")}
                          </label>
                        ))}
                        <div className="mt-1 border-t border-lx-border px-1 pt-1 text-[10.5px] text-slate-400">Exports and PDF always carry every column.</div>
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400" title={`Integrity fingerprint ${result.run?.sha256 || ""}`}>Run RPT-{result.run?.run_id} · generated {result.generated_at}</span>
                </div>
                {result.note && <div className="text-[11.5px] italic text-lx-attention">{result.note}</div>}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {Object.entries(result.totals || {}).map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-lx-border px-3 py-1.5">
                      <div className="text-[10px] font-bold uppercase text-slate-400">{k.replace(/_/g, " ")}</div>
                      <div className="text-[13px] font-bold text-lx-navy">{typeof v === "number" ? numFmt(k, v) : String(v)}</div>
                    </div>
                  ))}
                </div>
                {/* REP-02/03 breakdown cards — bank-wise, head-wise, student-wise, user-wise… */}
                {Array.isArray(result.breakdowns) && result.breakdowns.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {result.breakdowns.map((bd: any) => (
                      <div key={bd.title} className="rounded-xl border border-lx-border bg-lx-soft/30 p-2.5">
                        <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{bd.title}</div>
                        <div className="mt-1.5 space-y-1">
                          {bd.rows.slice(0, 6).map((row: any) => (
                            <div key={row.name} className="flex items-baseline justify-between gap-2 text-[11.5px]">
                              <span className="min-w-0 truncate text-lx-ink" title={row.name}>{row.name}</span>
                              <span className="shrink-0 font-semibold tabular-nums text-lx-navy">{numFmt("amount", row.amount)}</span>
                            </div>
                          ))}
                          {bd.rows.length === 0 && <div className="text-[11.5px] text-slate-400">Nothing in this period.</div>}
                          {bd.rows.length > 6 && <div className="text-[10.5px] text-slate-400">+{bd.rows.length - 6} more — see the detail table and exports.</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {/* Print output = class-standard report document (user request, reference
                    invoice design): letterhead, info cards, money band, amount in words,
                    full-column table, totals row, signatures and the e-document clause. */}
                <PrintDocs pages={reportDocPages(result, def)} />
                <div className="overflow-x-auto rounded-xl border border-lx-border">
                  <table className="w-full text-[11.5px]">
                    <thead><tr className="bg-lx-soft/70 uppercase text-slate-500">
                      {shownCols.map((c: string) => <th key={c} className="px-2.5 py-2 text-left font-bold">{c.replace(/_/g, " ")}</th>)}
                    </tr></thead>
                    <tbody>
                      {result.rows.slice(0, 25).map((row: any, i: number) => (
                        <tr key={i} className="border-t border-lx-border/60">
                          {shownCols.map((c: string) => <td key={c} className="px-2.5 py-1.5">{typeof row[c] === "number" ? numFmt(c, row[c]) : (row[c] ?? "—")}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {hiddenCols.length > 0 && <div className="text-[11px] text-slate-400">{hiddenCols.length} column(s) hidden on screen — CSV / Excel / PDF exports carry every column.</div>}
                {result.rows.length > 25 && <div className="text-[11px] text-slate-400">Showing 25 of {result.rows.length} rows on screen — the print/PDF carries every row across pages; export for data.</div>}
              </div>
            )}
          </Panel>
          <Panel title="Board Audit Pack" subtitle="One click: index, statements, registers, exceptions, audit extract"
            actions={<Button size="sm" variant="primary" icon={ShieldCheck} onClick={async () => {
              setBusy(true);
              try { setPack(await api<any>("/api/finance/v2/reports/board-pack", { method: "POST", body: JSON.stringify({ period }) })); }
              catch (e: any) { setErr(e.message); }
              setBusy(false);
            }}>Build pack</Button>}>
            {pack ? (
              <div className="space-y-2">
                <Banner tone="success">Pack built for {pack.from} to {pack.to} — {pack.sections.length} sections. Preview, print or share; the pack is vaulted with SHA-256 {pack.run?.sha256?.slice(0, 16)}…</Banner>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" icon={Printer} onClick={() => setPackOpen(true)}>Preview & print</Button>
                </div>
              </div>
            ) : <EmptyState title="No pack yet" description="Build the monthly or term pack for the board — every section reconciles to the same ledger." icon={ShieldCheck} />}
          </Panel>
        </div>
      </div>
      <DocPreview open={packOpen} onClose={() => setPackOpen(false)} title="Board Audit Pack" meta={[pack ? `${pack.from} → ${pack.to}` : "", "6 sections"]}
        footerNote="Signature blocks and the integrity QR appear on the printed pack."
        pages={pack ? [(
          <DocPage key="cover">
            <div className="rounded-lg bg-[#172B55] px-5 py-3 text-white">
              <div className="text-[18px] font-bold">{pack.school?.name} — Board Audit Pack</div>
              <div className="text-[11px] text-white/70">Session {pack.school?.session} · {pack.from} to {pack.to} · prepared by {pack.generated_by}</div>
            </div>
            <div className="mt-4 space-y-1.5 text-[12.5px] text-lx-ink">
              {pack.sections.map((s: any) => <div key={s.no} className="flex items-center justify-between rounded-lg border border-lx-border px-3.5 py-2"><b>Section {s.no} — {s.title}</b><span className="text-slate-400">{s.rows ? s.rows.length + (s.table ? " rows + table" : " rows") : "table"}</span></div>)}
            </div>
            <div className="mt-6 grid grid-cols-4 gap-3 border-t border-slate-200 pt-4 text-center text-[10px] text-slate-500">
              {["Prepared by Finance Officer", "Verified by Accountant", "Approved by Principal", "Received by Chairman / Board"].map(s => (
                <div key={s}><div className="mx-auto mb-6 w-full border-b border-slate-300" /><div className="font-semibold">{s}</div></div>
              ))}
            </div>
          </DocPage>
        ), (
          <DocPage key="detail">
            <div className="space-y-4">
              {pack.sections.map((s: any) => (
                <div key={s.no}>
                  <div className="mb-1.5 text-[13px] font-bold text-[#172B55]">{s.no}. {s.title}</div>
                  {s.rows && <div className="space-y-1">{s.rows.map((r: any, i: number) => (
                    <div key={i} className="flex items-center justify-between border-b border-slate-100 px-2 py-1 text-[11.5px]">
                      <span className="text-slate-600">{r[0]}</span><b className="text-[#172B55]">{r[1]}</b>
                    </div>))}</div>}
                  {s.table && (
                    <table className="w-full border-collapse text-[10.5px]">
                      <thead><tr className="bg-[#F1F4F9] uppercase text-slate-600">
                        {s.table.columns.map((c: string) => <th key={c} className="border border-slate-200 px-2 py-1 text-left">{c.replace(/_/g, " ")}</th>)}
                      </tr></thead>
                      <tbody>{s.table.rows.map((row: any, i: number) => (
                        <tr key={i} className="odd:bg-white even:bg-slate-50/60">
                          {s.table.columns.map((c: string) => <td key={c} className="border border-slate-200 px-2 py-0.5">{typeof row[c] === "number" ? INR(row[c]) : (row[c] ?? "—")}</td>)}
                        </tr>))}</tbody>
                    </table>
                  )}
                </div>
              ))}
            </div>
          </DocPage>
        )] : []} />
      {result && <div className="hidden print:block"><ReportDoc data={result} /></div>}
    </div>
  );
}

/* ============================ AUDIT TRAIL (§12) ============================ */
/* Audit Trail — plain-language actions and details; the hash chain stays as proof. */
const ENTITY_LABEL: Record<string, string> = {
  accounting_v2: "Accounting", suite_flag: "Feature switch", suite_approval: "Approval", voucher_recurring: "Recurring voucher",
  expense_requests: "Payout request", audit_events: "Audit trail", bnr_receipts: "Fee receipt", bnr_expenses: "Payment voucher",
  payroll_runs: "Payroll run", fee_proposals: "Fee proposal", concessions: "Concession", fee_refunds: "Fee refund", vouchers: "Voucher",
};
const humanize = (s: string) => String(s || "").replace(/[_-]+/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const auditAction = (a: string) => humanize(a).replace(/\bE sign\b/i, "E-sign").replace(/\bPos\b/i, "POS");
const auditEntity = (e: string) => ENTITY_LABEL[e] || humanize(e);
function auditDetail(raw: string | null): string {
  if (!raw) return "—";
  try {
    const o = JSON.parse(raw);
    if (o && typeof o === "object") {
      return Object.entries(o).filter(([, v]) => v !== null && v !== "" && typeof v !== "object")
        .slice(0, 4).map(([k, v]) => `${humanize(k)}: ${typeof v === "boolean" ? (v ? "yes" : "no") : v}`).join(" · ") || "—";
    }
  } catch { /* plain text */ }
  return String(raw);
}
const auditTone = (a: string) => /REJECT|ROLLBACK|CANCEL|REVERS|DELETE|BROKEN/.test(a) ? "bg-red-50 text-red-700 border-red-200"
  : /APPROVE|AWARD|CLEAR|SETTLE|CLOSED|COMMIT|VERIFIED/.test(a) ? "bg-emerald-50 text-emerald-700 border-emerald-200"
  : "bg-[#EEF1F8] text-[#1E2A78] border-[#DCE1F0]";

export function AuditTrailView() {
  const [q, setQ] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/finance/v2/audit-events?q=${encodeURIComponent(q)}`, [q]);
  const [verify, setVerify] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const chain = verify || data?.chain;
  const events: any[] = data?.events || [];
  const actors = new Set(events.map((e) => e.actor)).size;
  const [page, setPage] = React.useState(1);
  React.useEffect(() => setPage(1), [q]);
  const PAGE = 25;
  const pageRows = events.slice((page - 1) * PAGE, page * PAGE);
  return (
    <div className="space-y-4">
      <Hero title="Audit Trail" icon={ShieldCheck}
        subtitle="Every finance action — who did what, when and why. Each entry is sealed to the one before it, so nothing can be changed quietly."
        action={<Button size="sm" variant="outline" icon={busy ? Loader2 : ShieldCheck} disabled={busy}
          onClick={async () => { setBusy(true); try { setVerify(await api("/api/finance/v2/audit-verify")); } finally { setBusy(false); } }}>Run tamper check</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Tamper check" value={chain ? (chain.verified ? "Passed" : "Failed") : "—"} icon={ShieldCheck}
          tone={chain?.verified === false ? "text-red-700 bg-red-50" : "text-emerald-700 bg-emerald-50"}
          context={chain ? (chain.verified ? `${chain.events} sealed entries, none altered` : `Break found at entry #${chain.broken?.[0]?.id}`) : "Checking…"} />
        <KpiCard label="Entries shown" value={events.length} icon={ClipboardList} context={q ? `Matching “${q}”` : "Newest 200"} />
        <KpiCard label="People" value={actors} icon={Users} context="Distinct users in this list" />
        <KpiCard label="With a reason" value={events.filter((e) => e.reason).length} icon={FileText} context="Rejections, cancellations, overrides" />
      </div>
      {chain && chain.verified === false && <Banner tone="danger" title="The audit chain is broken">Entry #{chain.broken?.[0]?.id} does not match the one before it. Investigate before closing the period.</Banner>}
      <Panel title="Activity" subtitle="Newest first — entries can never be edited or deleted"
        actions={<SearchInput value={q} onChange={setQ} placeholder="Person, action or detail…" className="w-64" />}>
        {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <>
          <DataTable rows={pageRows} rowKey={(r) => r.id} columns={[
            { key: "created_at", label: "When", render: r => r.created_at
              ? <span className="whitespace-nowrap tabular-nums"><span className="block font-medium">{String(r.created_at).replace("T", " ").slice(0, 10)}</span><span className="block text-[11px] text-slate-400">{String(r.created_at).replace("T", " ").slice(11, 16)}</span></span>
              : <span className="text-[11.5px] text-slate-400" title="Recorded before time-stamping was added to this action">not recorded</span> },
            { key: "actor", label: "Who", render: r => <span className="whitespace-nowrap font-medium">{r.actor}<span className="block text-[11px] font-normal text-slate-400">{r.role || ""}</span></span> },
            { key: "action", label: "Action", render: r => <span className={cn("inline-flex whitespace-nowrap rounded-md border px-2 py-0.5 text-[11.5px] font-semibold", auditTone(r.action))}>{auditAction(r.action)}</span> },
            { key: "entity", label: "On", render: r => <span className="whitespace-nowrap">{auditEntity(r.entity)}{r.entity_id && r.entity_id !== "0" ? <span className="text-slate-400"> #{r.entity_id}</span> : null}</span> },
            { key: "detail", label: "Detail", render: r => <span className="line-clamp-2 max-w-[360px] text-[12px] text-slate-600" title={auditDetail(r.detail)}>{auditDetail(r.detail)}</span> },
            { key: "reason", label: "Reason", render: r => r.reason ? <span className="text-[12px] italic text-lx-attention">{r.reason}</span> : <span className="text-slate-300">—</span> },
            { key: "hash_prefix", label: "Seal", render: r => <span className="font-mono text-[10.5px] text-slate-400" title={`Entry #${r.id} · seal ${r.hash_prefix}…`}>{r.hash_prefix?.slice(0, 8)}</span> },
          ]} empty={<EmptyState title="No entries match" description="Try a person's name, an action such as approve, or a document number." />} />
          {events.length > PAGE && <div className="mt-3"><Pager page={page} total={events.length} limit={PAGE} onPage={setPage} unit="entries" /></div>}
          </>
        )}
      </Panel>
    </div>
  );
}

/* ============================ FEE: ADD-ON ITEMS (§13) ============================ */
export function AddOnItemsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/fee-items");
  const { data: sales } = useApi<any>("/api/finance/v2/fee-sales");
  const [create, setCreate] = React.useState(false);
  const [form, setForm] = React.useState<any>({ name: "", category: "Uniform", sku: "", variant_label: "", variant: "", price: "", gst_percent: "0", stock: "" });
  const [err, setErr] = React.useState("");
  return (
    <div className="space-y-3">
      <Banner tone="info">{data?.seeded_note}</Banner>
      <Panel title="Add-on catalogue" subtitle="Uniform, stationery, books, ID card, transport pass, trips, exam & lab fees"
        actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => setCreate(true)}>Add item</Button>}>
        {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.items || []} columns={[
            { key: "sku", label: "SKU", render: r => <span className="font-mono text-[11px]">{r.sku}</span> },
            { key: "name", label: "Item", render: r => <span className="font-medium">{r.name}{r.variant ? ` (${r.variant_label || "Size"} ${r.variant})` : ""}</span> },
            { key: "category", label: "Category" },
            { key: "price", label: "Price", render: r => INR(r.price) },
            { key: "gst_percent", label: "GST", render: r => `${fmt(r.gst_percent, 0)}%` },
            { key: "stock", label: "Stock", render: r => r.stock === null ? "—" : r.stock },
            { key: "active", label: "Status", render: r => <StatusChip status={r.active ? "Active" : "Inactive"} /> },
            { key: "act", label: "", className: "text-right", render: r => (
              <Button size="sm" variant="ghost" onClick={async () => { await api(`/api/finance/v2/fee-items/${r.id}`, { method: "PATCH", body: JSON.stringify({ active: !r.active }) }); reload(); }}>
                {r.active ? "Disable" : "Enable"}</Button>) },
          ]} empty={<EmptyState title="No catalogue items" />} />
        )}
      </Panel>
      <Panel title="Recent store sales" subtitle={`${sales?.totals?.sales ?? 0} sales · ${INR(sales?.totals?.net)}`}>
        <DataTable rows={sales?.sales?.slice(0, 10) || []} columns={[
          { key: "sale_no", label: "Sale" }, { key: "student", label: "Student" },
          { key: "items", label: "Items", render: r => r.items.map((i: any) => `${i.qty}× ${i.name}${i.variant ? ` (${i.variant})` : ""}`).join(", ") },
          { key: "net", label: "Net (incl. GST)", render: r => INR(r.net) },
          { key: "mode", label: "Mode" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.pay_now ? "Paid" : "On account"} /> },
        ]} empty={<EmptyState title="No sales yet" description="Sell items from a student's Fee tab — the invoice lands here and in Reports." />} />
      </Panel>
      <Modal open={create} onClose={() => setCreate(false)} title="Add catalogue item"
        footer={<>
          <Button variant="outline" onClick={() => setCreate(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            setErr("");
            try {
              await api("/api/finance/v2/fee-items", { method: "POST", body: JSON.stringify({ ...form, price: Number(form.price), gst_percent: Number(form.gst_percent || 0) }) });
              setCreate(false); setForm({ name: "", category: "Uniform", sku: "", variant_label: "", variant: "", price: "", gst_percent: "0", stock: "" }); reload();
            } catch (e: any) { setErr(e.message); }
          }}>Add item</Button></>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Category" required>
            <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
              {["Uniform", "Stationery", "Books", "Other"].map(c => <option key={c}>{c}</option>)}
            </select></Field>
          <Field label={`Price (${CUR()})`} required><input type="number" className={inputCls} value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="GST %"><input type="number" className={inputCls} value={form.gst_percent} onChange={e => setForm({ ...form, gst_percent: e.target.value })} /></Field>
          <Field label="Variant label" hint="e.g. Size"><input className={inputCls} value={form.variant_label} onChange={e => setForm({ ...form, variant_label: e.target.value })} /></Field>
          <Field label="Variant" hint="e.g. M"><input className={inputCls} value={form.variant} onChange={e => setForm({ ...form, variant: e.target.value })} /></Field>
          <Field label="Stock" hint="Blank = not tracked"><input type="number" className={inputCls} value={form.stock} onChange={e => setForm({ ...form, stock: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}

/* ============================ FEE: CONCESSIONS (§13-14) ============================ */
export function ConcessionsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/concessions");
  const navigate = useApp(s => s.navigate);
  return (
    <div className="space-y-3">
      <Banner tone="info">Five concession types — Financial Hardship, Academic Merit, Sports & Extracurricular, Sibling, Staff-Ward. Cap {fmt(data?.cap_pct ?? 50, 0)}% total; above the cap only the School Admin can approve.</Banner>
      <Panel title="Concessions & scholarships register" subtitle="Propose from the student record with an impact preview; approval recomputes invoices and consumes the programme budget"
        actions={<Button size="sm" variant="outline" icon={Search} onClick={() => navigate("finance", "collect-student", undefined, "Student fee desk")}>Open a student fee desk</Button>}>
        {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.concessions || []} columns={[
            { key: "code", label: "Code" },
            { key: "student", label: "Student", render: r => <span className="font-medium">{r.student}<span className="block text-[11px] text-slate-400">{r.grade}</span></span> },
            { key: "kind", label: "Type" },
            { key: "value", label: "Value", render: r => `${r.basis === "percent" ? fmt(r.value, 0) + "%" : INR(r.value)} · ${r.scope}` },
            { key: "proposed_by", label: "Proposed" },
            { key: "approved_by", label: "Approved", render: r => r.approved_by || "—" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "act", label: "", className: "text-right", render: r => r.status === "Proposed" ? (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="primary" onClick={async () => { try { await api(`/api/finance/v2/concessions/${r.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "approve" }) }); reload(); } catch (e: any) { alert(e.message); } }}>Approve</Button>
                <Button size="sm" variant="dangerOutline" onClick={async () => { const reason = prompt("Reason for declining:"); if (!reason) return; try { await api(`/api/finance/v2/concessions/${r.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "decline", reason }) }); reload(); } catch (e: any) { alert(e.message); } }}>Decline</Button>
              </div>) : null },
          ]} empty={<EmptyState title="No concessions yet" description="Open a student's fee desk and use Apply Concession — the preview shows before/after per term." />} />
        )}
      </Panel>
    </div>
  );
}

/* ============================ FEE: INSTALMENTS / REFUNDS / DAY-END ============================ */
export function InstalmentsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/instalments");
  return (
    <Panel title="Instalment plans" subtitle="Plans must total the student's outstanding; due dates drive reminders and late fee">
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <DataTable rows={data?.plans || []} columns={[
          { key: "student", label: "Student", render: r => <span className="font-medium">{r.student}<span className="block text-[11px] text-slate-400">{r.grade}</span></span> },
          { key: "term", label: "Term" },
          { key: "instalments", label: "Plan", render: r => r.instalments.map((i: any) => `${i.due_date} · ${INR(i.amount)}`).join("  →  ") },
          { key: "total", label: "Total", render: r => INR(r.total) },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ]} empty={<EmptyState title="No plans yet" description="Create plans from the student fee desk (Instalments sub-tab)." />} />
      )}
    </Panel>
  );
}
export function RefundsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/fee-refunds");
  return (
    <Panel title="Refunds & adjustments" subtitle="Excess fee, withdrawal, caution deposit — approval posts the refund voucher">
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <DataTable rows={data?.refunds || []} columns={[
          { key: "refund_no", label: "Refund" }, { key: "student", label: "Student" },
          { key: "amount", label: "Amount", render: r => INR(r.amount) },
          { key: "reason", label: "Reason" }, { key: "mode", label: "Mode" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          { key: "voucher", label: "Voucher", render: r => r.decided_by ? `${r.decided_by}` : "—" },
          { key: "act", label: "", className: "text-right", render: r => r.status === "Requested" ? (
            <div className="flex justify-end gap-1">
              <Button size="sm" variant="primary" onClick={async () => { try { await api(`/api/finance/v2/fee-refunds/${r.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "approve" }) }); reload(); } catch (e: any) { alert(e.message); } }}>Approve</Button>
              <Button size="sm" variant="dangerOutline" onClick={async () => { const reason = prompt("Reason:"); if (!reason) return; await api(`/api/finance/v2/fee-refunds/${r.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "decline", reason }) }); reload(); }}>Decline</Button>
            </div>) : null },
        ]} empty={<EmptyState title="No refunds" description="Request refunds from the student fee desk (Refunds sub-tab)." />} />
      )}
    </Panel>
  );
}
export function DayEndCloseTab() {
  const { data, loading, error, reload } = useApi<any>("/api/finance/v2/day-end");
  const [counted, setCounted] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");
  const closed = !!data?.today_close;
  return (
    <div className="space-y-3">
      {msg && <Banner tone="success">{msg}</Banner>}
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`Day-end close — ${data?.date || ""}`} subtitle="Counter cash vs system; the day locks after closing">
          {loading ? <LoadingSkeleton rows={3} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(data?.byMode || []).map((m: any) => (
                  <div key={m.mode} className="rounded-lg border border-lx-border px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400">{m.mode} · {m.receipts} receipts</div>
                    <div className="text-[14px] font-bold text-lx-navy">{INR(m.amount)}</div>
                  </div>
                ))}
                {(!data?.byMode || data.byMode.length === 0) && <div className="col-span-2 text-[12.5px] text-slate-400">No collections today yet.</div>}
              </div>
              {closed ? (
                <Banner tone="info">Closed by {data.today_close.closed_by} at {data.today_close.closed_at?.slice(0, 16)} — system cash {INR(data.today_close.system_cash)}, counted {INR(data.today_close.counted_cash)}, variance {INR(data.today_close.variance)}{data.today_close.variance_reason ? ` (${data.today_close.variance_reason})` : ""}. Reopening needs an audited reversal.</Banner>
              ) : (
                <>
                  <Field label={`Counted cash (${CUR()})`} required hint={`System cash today: ${INR(data?.system_cash)}`}>
                    <input type="number" className={inputCls} value={counted} onChange={e => setCounted(e.target.value)} /></Field>
                  {counted !== "" && Math.abs(Number(counted) - (data?.system_cash || 0)) > 0.01 && (
                    <Field label="Variance reason" required hint={`Variance ${INR(Number(counted) - (data?.system_cash || 0))}`}>
                      <input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} /></Field>
                  )}
                  <Button variant="primary" icon={Lock} disabled={counted === ""}
                    onClick={async () => {
                      setErr(""); setMsg("");
                      try { const r = await api("/api/finance/v2/day-end", { method: "POST", body: JSON.stringify({ counted_cash: Number(counted), variance_reason: reason }) }); setMsg(r.note); reload(); }
                      catch (e: any) { setErr(e.message); }
                    }}>Close & lock the day</Button>
                </>
              )}
            </div>
          )}
        </Panel>
        <Panel title="Close history">
          <DataTable rows={data?.closes || []} columns={[
            { key: "close_date", label: "Date" },
            { key: "system_cash", label: "System", render: r => INR(r.system_cash) },
            { key: "counted_cash", label: "Counted", render: r => INR(r.counted_cash) },
            { key: "variance", label: "Variance", render: r => <span className={Math.abs(r.variance) > 0.01 ? "font-bold text-lx-attention" : ""}>{INR(r.variance)}</span> },
            { key: "closed_by", label: "By" },
          ]} empty={<EmptyState title="No closes yet" />} />
        </Panel>
      </div>
    </div>
  );
}

/* ============================ STUDENT FEE: Sell Item + Apply Concession (§14) ============================ */
export function SellItemModal({ studentId, open, onClose, onDone }: { studentId: number; open: boolean; onClose: () => void; onDone: () => void }) {
  const { data, loading } = useApi<any>(open ? "/api/finance/v2/fee-items" : null, [open]);
  const [cart, setCart] = React.useState<Record<string, number>>({});
  const [mode, setMode] = React.useState("UPI");
  const [ref, setRef] = React.useState("");
  const [payNow, setPayNow] = React.useState(true);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<any>(null);
  const items = (data?.items || []).filter((i: any) => i.active);
  let gross = 0, tax = 0;
  for (const it of items) {
    const qty = cart[String(it.id)] || 0;
    if (qty > 0) { const g = it.price * qty; gross += g; tax += g * (it.gst_percent || 0) / 100; }
  }
  const net = Math.round((gross + tax) * 100) / 100;
  return (
    <Modal open={open} onClose={() => { setCart({}); setDone(null); onClose(); }} title="Sell item" eyebrow="Add-on store" wide
      footer={done ? <Button variant="primary" onClick={() => { setCart({}); setDone(null); onDone(); onClose(); }}>Done</Button> : <>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={busy ? Loader2 : BadgeIndianRupee} disabled={busy || Object.values(cart).every(q => !q) || (payNow && mode !== "Cash" && !ref)}
          onClick={async () => {
            setErr(""); setBusy(true);
            try {
              const r = await api<any>("/api/finance/v2/fee-sales", { method: "POST", body: JSON.stringify({
                student_id: studentId, items: Object.entries(cart).filter(([, q]) => (q as number) > 0).map(([id, qty]) => ({ item_id: Number(id), qty })),
                pay_now: payNow, mode, reference: ref,
              }) });
              setDone(r);
            } catch (e: any) { setErr(e.message); }
            setBusy(false);
          }}>Complete sale</Button></>}>
      {done ? (
        <Banner tone="success">{done.note} — lines: {done.lines.map((l: any) => `${l.qty}× ${l.name}${l.variant ? ` (${l.variant})` : ""}`).join(", ")} · net {INR(done.net)}</Banner>
      ) : (
        <div className="space-y-3">
          {err && <Banner tone="danger">{err}</Banner>}
          {loading ? <LoadingSkeleton rows={4} /> : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {items.map((it: any) => (
                <div key={it.id} className="flex items-center justify-between rounded-xl border border-lx-border px-3.5 py-2">
                  <span><span className="text-[13px] font-semibold text-lx-navy">{it.name}{it.variant ? ` · ${it.variant}` : ""}</span>
                    <span className="ml-2 text-[11.5px] text-slate-400">{INR(it.price)}{it.gst_percent ? ` + ${fmt(it.gst_percent, 0)}% GST` : ""}{it.stock !== null ? ` · stock ${it.stock}` : ""}</span></span>
                  <span className="flex items-center gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setCart(c => ({ ...c, [String(it.id)]: Math.max(0, (c[String(it.id)] || 0) - 1) }))}>−</Button>
                    <b className="w-6 text-center text-[13px]">{cart[String(it.id)] || 0}</b>
                    <Button size="sm" variant="ghost" onClick={() => setCart(c => ({ ...c, [String(it.id)]: (c[String(it.id)] || 0) + 1 }))}>+</Button>
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-[12.5px] text-lx-ink">
              <input type="radio" checked={payNow} onChange={() => setPayNow(true)} /> Pay now</label>
            <label className="flex items-center gap-1.5 text-[12.5px] text-lx-ink">
              <input type="radio" checked={!payNow} onChange={() => setPayNow(false)} /> Add to student's fee account</label>
          </div>
          {payNow && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Mode" required>
                <select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>
                  {["Cash", "UPI", "Card", "Cheque", "Online"].map(m => <option key={m}>{m}</option>)}
                </select></Field>
              {mode !== "Cash" && <Field label="Reference" required><input className={inputCls} value={ref} onChange={e => setRef(e.target.value)} /></Field>}
            </div>
          )}
          <div className="rounded-xl bg-lx-soft/60 px-3.5 py-2.5 text-[12.5px]">
            <div className="flex justify-between"><span className="text-slate-500">Gross</span><b>{INR(gross)}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">GST</span><b>{INR(tax)}</b></div>
            <div className="flex justify-between border-t border-lx-border pt-1"><span className="font-semibold text-lx-navy">Net {payNow ? "payable" : "to account"}</span><b className="text-[14px] text-lx-navy">{INR(net)}</b></div>
          </div>
          <p className="text-[11px] text-slate-400">Concessions never apply to add-ons unless the item is flagged eligible. Reversal is by credit note — never a delete.</p>
        </div>
      )}
    </Modal>
  );
}
export function ApplyConcessionModal({ studentId, open, onClose, onDone }: { studentId: number; open: boolean; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = React.useState("Sibling Discount");
  const [basis, setBasis] = React.useState("percent");
  const [value, setValue] = React.useState("10");
  const [evidence, setEvidence] = React.useState("");
  const [preview, setPreview] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const kinds = ["Financial Hardship", "Academic Merit", "Sports & Extracurricular Excellence", "Sibling Discount", "Staff-Ward Benefit"];
  React.useEffect(() => {
    if (!open || !(Number(value) > 0)) { setPreview(null); return; }
    const t = setTimeout(() => {
      api<any>("/api/finance/v2/concessions/preview", { method: "POST", body: JSON.stringify({ student_id: studentId, kind, basis, value: Number(value) }) })
        .then(setPreview).catch(e => setErr(e.message));
    }, 300);
    return () => clearTimeout(t);
  }, [open, kind, basis, value, studentId]);
  return (
    <Modal open={open} onClose={onClose} title="Apply concession" eyebrow="Impact preview before anything changes" wide
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={busy ? Loader2 : Tag} disabled={busy || !(Number(value) > 0) || evidence.trim().length < 3}
          onClick={async () => {
            setErr(""); setBusy(true);
            try {
              await api("/api/finance/v2/concessions", { method: "POST", body: JSON.stringify({ student_id: studentId, kind, basis, value: Number(value), evidence, preview }) });
              onDone(); onClose();
            } catch (e: any) { setErr(e.message); }
            setBusy(false);
          }}>Propose for approval</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        <Field label="Type" required>
          <select className={inputCls} value={kind} onChange={e => setKind(e.target.value)}>{kinds.map(k => <option key={k}>{k}</option>)}</select></Field>
        <Field label="Basis" required>
          <select className={inputCls} value={basis} onChange={e => setBasis(e.target.value)}><option value="percent">Percent</option><option value="fixed">Fixed {CUR()}</option></select></Field>
        <Field label={basis === "percent" ? "Percent" : `Amount (${CUR()})`} required>
          <input type="number" className={inputCls} value={value} onChange={e => setValue(e.target.value)} /></Field>
      </div>
      <div className="mt-2"><Field label="Evidence / basis note" required hint="Income proof, certificates, family link, HR record…">
        <textarea rows={2} className={inputCls} value={evidence} onChange={e => setEvidence(e.target.value)} /></Field></div>
      {preview && (
        <div className="mt-3 rounded-xl border border-lx-border px-3.5 py-3">
          <div className="text-[10.5px] font-bold uppercase text-slate-400">Impact preview — {preview.student?.name} ({preview.student?.grade})</div>
          <table className="mt-1.5 w-full text-[12px]">
            <thead><tr className="text-left text-[10.5px] uppercase text-slate-400"><th>Invoice</th><th>Term</th><th className="text-right">Before</th><th className="text-right">Discount</th><th className="text-right">After</th></tr></thead>
            <tbody>
              {preview.terms.map((t: any, i: number) => (
                <tr key={i} className="border-t border-lx-border/50">
                  <td>{t.invoice_no}</td><td>{t.term}</td>
                  <td className="text-right">{INR(t.before)}</td><td className="text-right text-lx-attention">−{INR(t.discount)}</td><td className="text-right font-bold text-lx-navy">{INR(t.after)}</td>
                </tr>
              ))}
              {preview.terms.length === 0 && <tr><td colSpan={5} className="py-2 text-center text-slate-400">No unpaid invoices — the concession will apply to future invoices.</td></tr>}
            </tbody>
          </table>
          <div className={cn("mt-2 rounded-lg px-3 py-2 text-[11.5px]", preview.above_cap ? "bg-red-50 text-red-600" : "bg-emerald-50 text-lx-positive")}>
            Total {INR(preview.total_before)} → {INR(preview.total_after)} ({fmt(preview.pct_of_outstanding)}% of outstanding). {preview.note}
          </div>
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">Nothing changes until a human approves — approval recomputes invoices, posts the credit adjustment and reduces the scholarship programme budget.</p>
    </Modal>
  );
}

/* ============================ STUDENT FEE v2 read model (§14) ============================ */
export function StudentFeeV2Panels({ studentId }: { studentId: number }) {
  const [tab, setTab] = React.useState("overview");
  const { data, loading, error, reload } = useApi<any>(`/api/finance/v2/fee-desk/${studentId}`, [studentId]);
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const pos = data?.position || {};
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <KpiCard label="Billed" value={INR(pos.billed)} icon={FileText} />
        <KpiCard label="Concession" value={INR(pos.concession)} icon={Tag} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="Paid" value={INR(pos.received)} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Outstanding" value={INR(pos.outstanding)} icon={AlertTriangle} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Add-on credit" value={INR(pos.wallet)} icon={Package} tone="bg-cyan-50 text-cyan-700" />
      </div>
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "overview", label: "Fee Ledger" }, { key: "addons", label: "Add-on Purchases" },
        { key: "concessions", label: "Concessions & Scholarships" }, { key: "instalments", label: "Instalments" }, { key: "refunds", label: "Refunds" },
      ]} />
      {tab === "overview" && (
        <Panel title="Fee ledger" subtitle="Single writer — invoices, payments, add-ons, concessions and refunds in one journal">
          <DataTable rows={[
            ...(data?.invoices || []).map((i: any) => ({ ref: i.invoice_no, type: "Invoice", debit: i.net_amount, credit: i.paid_amount, memo: `${i.term} · ${i.status}`, at: i.issue_date })),
            ...(data?.ledger || []).map((l: any) => ({ ref: l.ref_no, type: l.ref_type.replace(/_/g, " "), debit: l.debit, credit: l.credit, memo: l.memo, at: l.posted_at?.slice(0, 10) })),
          ]} columns={[
            { key: "ref", label: "Reference" }, { key: "type", label: "Type" },
            { key: "debit", label: "Debit (charged)", render: r => r.debit ? INR(r.debit) : "—" },
            { key: "credit", label: "Credit (paid/adjusted)", render: r => r.credit ? INR(r.credit) : "—" },
            { key: "memo", label: "Memo" }, { key: "at", label: "Date" },
          ]} empty={<EmptyState title="Ledger is empty" />} />
        </Panel>
      )}
      {tab === "addons" && (
        <Panel title="Add-on purchases">
          <DataTable rows={data?.addon_sales || []} columns={[
            { key: "sale_no", label: "Sale" },
            { key: "items", label: "Items", render: r => (r.items || []).map((i: any) => `${i.qty}× ${i.name}${i.variant ? ` (${i.variant})` : ""}`).join(", ") },
            { key: "gross", label: "Gross", render: r => INR(r.gross) },
            { key: "tax", label: "GST", render: r => INR(r.tax) },
            { key: "net", label: "Net", render: r => INR(r.net) },
            { key: "receipt_no", label: "Receipt", render: r => r.receipt_no || "On account" },
            { key: "created_at", label: "At", render: r => r.created_at?.slice(0, 10) },
          ]} empty={<EmptyState title="No add-on purchases" />} />
        </Panel>
      )}
      {tab === "concessions" && (
        <Panel title="Concessions & scholarships">
          <DataTable rows={data?.concessions || []} columns={[
            { key: "code", label: "Code" }, { key: "kind", label: "Type" },
            { key: "value", label: "Value", render: r => r.basis === "percent" ? `${fmt(r.value, 0)}%` : INR(r.value) },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "proposed_by", label: "Proposed" }, { key: "approved_by", label: "Approved" },
          ]} empty={<EmptyState title="No concessions" />} />
        </Panel>
      )}
      {tab === "instalments" && (
        <Panel title="Instalment plans">
          <DataTable rows={data?.instalments || []} columns={[
            { key: "term", label: "Term" },
            { key: "instalments", label: "Schedule", render: r => r.instalments.map((i: any) => `${i.due_date} · ${INR(i.amount)}`).join("  →  ") },
            { key: "total", label: "Total", render: r => INR(r.total) },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          ]} empty={<EmptyState title="No plans" />} />
        </Panel>
      )}
      {tab === "refunds" && (
        <Panel title="Refunds">
          <DataTable rows={data?.refunds || []} columns={[
            { key: "refund_no", label: "Refund" }, { key: "amount", label: "Amount", render: r => INR(r.amount) },
            { key: "reason", label: "Reason" }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          ]} empty={<EmptyState title="No refunds" />} />
        </Panel>
      )}
    </div>
  );
}

/* ============================ ACCOUNTING modals (New Voucher / Reverse / Add Account) ============================ */
export function NewVoucherModal({ open, onClose, onDone, accounts }: { open: boolean; onClose: () => void; onDone: () => void; accounts: any[] }) {
  const [kind, setKind] = React.useState("Journal");
  const [narration, setNarration] = React.useState("");
  const [lines, setLines] = React.useState<any[]>([{ account_id: "", debit: "", credit: "" }, { account_id: "", debit: "", credit: "" }]);
  const [err, setErr] = React.useState("");
  const dr = lines.reduce((a, l) => a + (Number(l.debit) || 0), 0);
  const cr = lines.reduce((a, l) => a + (Number(l.credit) || 0), 0);
  return (
    <Modal open={open} onClose={onClose} title="New voucher" eyebrow="Balanced double entry" wide
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={Math.abs(dr - cr) > 0.01 || narration.trim().length < 3}
          onClick={async () => {
            setErr("");
            try { await api("/api/finance/v2/vouchers", { method: "POST", body: JSON.stringify({ kind, narration, lines }) }); onDone(); onClose(); }
            catch (e: any) { setErr(e.message); }
          }}>Post voucher</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Kind" required>
          <select className={inputCls} value={kind} onChange={e => setKind(e.target.value)}>
            {["Receipt", "Payment", "Contra", "Journal"].map(k => <option key={k}>{k}</option>)}
          </select></Field>
        <Field label="Narration" required><input className={inputCls} value={narration} onChange={e => setNarration(e.target.value)} /></Field>
      </div>
      <div className="mt-3 space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[2fr_1fr_1fr_auto] items-center gap-2">
            <select className={inputCls} value={l.account_id} onChange={e => setLines(ls => ls.map((x, j) => j === i ? { ...x, account_id: e.target.value } : x))}>
              <option value="">Select account…</option>
              {(accounts || []).map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
            </select>
            <input type="number" placeholder="Debit" className={inputCls} value={l.debit} onChange={e => setLines(ls => ls.map((x, j) => j === i ? { ...x, debit: e.target.value } : x))} />
            <input type="number" placeholder="Credit" className={inputCls} value={l.credit} onChange={e => setLines(ls => ls.map((x, j) => j === i ? { ...x, credit: e.target.value } : x))} />
            {lines.length > 2 && <Button size="sm" variant="ghost" onClick={() => setLines(ls => ls.filter((_, j) => j !== i))}>×</Button>}
          </div>
        ))}
        <Button size="sm" variant="outline" icon={Plus} onClick={() => setLines(ls => [...ls, { account_id: "", debit: "", credit: "" }])}>Add line</Button>
      </div>
      <div className={cn("mt-2 rounded-lg px-3.5 py-2 text-[12.5px] font-semibold", Math.abs(dr - cr) <= 0.01 ? "bg-emerald-50 text-lx-positive" : "bg-red-50 text-red-600")}>
        Debit {INR(dr)} · Credit {INR(cr)} {Math.abs(dr - cr) <= 0.01 ? "· balanced" : `· unbalanced by ${INR(Math.abs(dr - cr))}`}
      </div>
    </Modal>
  );
}
export function ReverseVoucherModal({ open, onClose, onDone, voucher }: { open: boolean; onClose: () => void; onDone: () => void; voucher: any }) {
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Reverse voucher" eyebrow={voucher?.voucher_no}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={reason.trim().length < 3}
          onClick={async () => {
            setErr("");
            try { await api(`/api/finance/v2/vouchers/${voucher.id}/reverse`, { method: "POST", body: JSON.stringify({ reason }) }); onDone(); onClose(); setReason(""); }
            catch (e: any) { setErr(e.message); }
          }}>Post reversal</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <Banner tone="warn">Financial records are never deleted. A reversal journal is posted with swapped debits/credits and the original stays visible with a Reversed flag.</Banner>
      <div className="mt-2"><Field label="Reversal reason (mandatory)" required>
        <textarea rows={2} className={inputCls} value={reason} onChange={e => setReason(e.target.value)} /></Field></div>
    </Modal>
  );
}
export function AddAccountModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = React.useState<any>({ code: "", name: "", type: "Expense" });
  const [err, setErr] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Add account" eyebrow="Chart of accounts"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => {
          setErr("");
          try { await api("/api/finance/v2/accounts", { method: "POST", body: JSON.stringify(form) }); onDone(); onClose(); setForm({ code: "", name: "", type: "Expense" }); }
          catch (e: any) { setErr(e.message); }
        }}>Add account</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Code" required><input className={inputCls} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="5800" /></Field>
        <Field label="Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Repairs & Maintenance" /></Field>
        <Field label="Type" required>
          <select className={inputCls} value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
            {["Asset", "Liability", "Equity", "Income", "Expense"].map(t => <option key={t}>{t}</option>)}
          </select></Field>
      </div>
    </Modal>
  );
}

/* ============================ PLANNING header modals (Budget Line / Transfer / Vendor / PO) ============================ */
export function BudgetLineModal({ open, onClose, onDone, costCenters }: { open: boolean; onClose: () => void; onDone: () => void; costCenters: string[] }) {
  const [form, setForm] = React.useState<any>({ cost_center: "", category: "", allocated: "", owner: "" });
  const [err, setErr] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="New budget line" eyebrow="FY 2026-27"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => {
          setErr("");
          try { await api("/api/finance/v2/budgets", { method: "POST", body: JSON.stringify({ ...form, allocated: Number(form.allocated) }) }); onDone(); onClose(); }
          catch (e: any) { setErr(e.message); }
        }}>Create line</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Cost centre" required>
          <select className={inputCls} value={form.cost_center} onChange={e => setForm({ ...form, cost_center: e.target.value })}>
            <option value="">Select…</option>{(costCenters || []).map(c => <option key={c}>{c}</option>)}
          </select></Field>
        <Field label="Category" required><input className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} placeholder="e.g. Library" /></Field>
        <Field label={`Allocated (${CUR()})`} required><input type="number" className={inputCls} value={form.allocated} onChange={e => setForm({ ...form, allocated: e.target.value })} /></Field>
        <Field label="Owner"><input className={inputCls} value={form.owner} onChange={e => setForm({ ...form, owner: e.target.value })} placeholder="Department head" /></Field>
      </div>
    </Modal>
  );
}
export function BudgetTransferModal({ open, onClose, onDone, budgets }: { open: boolean; onClose: () => void; onDone: (msg?: string) => void; budgets: any[] }) {
  const [form, setForm] = React.useState<any>({ from_budget_id: "", to_budget_id: "", amount: "", reason: "" });
  const [err, setErr] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Budget transfer" eyebrow="Paired movements — history is never edited"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => {
          setErr("");
          try { const r = await api("/api/finance/v2/budget-transfers", { method: "POST", body: JSON.stringify({ ...form, from_budget_id: Number(form.from_budget_id), to_budget_id: Number(form.to_budget_id), amount: Number(form.amount) }) }); onDone(r.note); onClose(); }
          catch (e: any) { setErr(e.message); }
        }}>Transfer</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="From line" required>
          <select className={inputCls} value={form.from_budget_id} onChange={e => setForm({ ...form, from_budget_id: e.target.value })}>
            <option value="">Select…</option>
            {(budgets || []).map(b => <option key={b.id} value={b.id}>{b.cost_center} / {b.category} · {INR(b.remaining)} left</option>)}
          </select></Field>
        <Field label="To line" required>
          <select className={inputCls} value={form.to_budget_id} onChange={e => setForm({ ...form, to_budget_id: e.target.value })}>
            <option value="">Select…</option>
            {(budgets || []).map(b => <option key={b.id} value={b.id}>{b.cost_center} / {b.category}</option>)}
          </select></Field>
        <Field label={`Amount (${CUR()})`} required><input type="number" className={inputCls} value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Reason" required><input className={inputCls} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></Field></div>
      </div>
    </Modal>
  );
}
export function VendorModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = React.useState<any>({ name: "", legal_name: "", category: "", contact: "", phone: "", email: "", gstin: "", pan: "", bank_account: "" });
  const [err, setErr] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Create vendor" eyebrow="Vendor master" wide
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => {
          setErr("");
          try { await api("/api/finance/vendors", { method: "POST", body: JSON.stringify(form) }); onDone(); onClose(); setForm({ name: "", legal_name: "", category: "", contact: "", phone: "", email: "", gstin: "", pan: "", bank_account: "" }); }
          catch (e: any) { setErr(e.message); }
        }}>Create vendor</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Legal name" required><input className={inputCls} value={form.legal_name} onChange={e => setForm({ ...form, legal_name: e.target.value })} /></Field>
        <Field label="Display name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Category" required><input className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} placeholder="Transport / Stationery…" /></Field>
        <Field label="Contact person"><input className={inputCls} value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></Field>
        <Field label="Phone"><input className={inputCls} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="Email"><input className={inputCls} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="GSTIN" hint="Duplicate-checked"><input className={inputCls} value={form.gstin} onChange={e => setForm({ ...form, gstin: e.target.value })} /></Field>
        <Field label="Bank account" hint="Masked for non-finance roles"><input className={inputCls} value={form.bank_account} onChange={e => setForm({ ...form, bank_account: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
export function IssuePOModal({ open, onClose, onDone, vendors }: { open: boolean; onClose: () => void; onDone: () => void; vendors: any[] }) {
  const [form, setForm] = React.useState<any>({ vendor_id: "", amount: "", items: "" });
  const [err, setErr] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Issue purchase order"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => {
          setErr("");
          try { await api("/api/finance/pos", { method: "POST", body: JSON.stringify({ vendor_id: Number(form.vendor_id), amount: Number(form.amount), items: form.items ? form.items.split("\n").filter(Boolean) : [] }) }); onDone(); onClose(); setForm({ vendor_id: "", amount: "", items: "" }); }
          catch (e: any) { setErr(e.message); }
        }}>Issue PO</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3">
        <Field label="Vendor" required>
          <select className={inputCls} value={form.vendor_id} onChange={e => setForm({ ...form, vendor_id: e.target.value })}>
            <option value="">Select…</option>{(vendors || []).map(v => <option key={v.id} value={v.id}>{v.name} · {v.category}</option>)}
          </select></Field>
        <Field label={`Amount (${CUR()})`} required><input type="number" className={inputCls} value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></Field>
        <Field label="Items" hint="One per line"><textarea rows={3} className={inputCls} value={form.items} onChange={e => setForm({ ...form, items: e.target.value })} /></Field>
      </div>
      <p className="mt-2 text-[11.5px] text-slate-400">PO status, invoice and payment statuses are kept separate by design — a PO is never marked paid by itself.</p>
    </Modal>
  );
}
