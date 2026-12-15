"use client";
import { CUR } from "@/lib/school/locale";
// Finance — overview KPIs, collection trend, invoices with payment recording
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TrendingUp, AlertTriangle, Wallet, CreditCard, Search, ChevronLeft, ChevronRight, Receipt, ArrowRight, Banknote } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { api, inr, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, StatusPill } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export function FinanceView() {
  const qc = useQueryClient();
  const { drill } = useApp();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const [term, setTerm] = useState("all");
  const [search, setSearch] = useState("");
  const [payFor, setPayFor] = useState<any>(null);
  const limit = 15;

  const { data: ov, isLoading: ovLoading } = useQuery({ queryKey: ["finance-overview"], queryFn: () => api<any>("/finance/overview") });
  const { data, isLoading } = useQuery({
    queryKey: ["invoices", page, status, term, search],
    queryFn: () => api<any>(`/finance/invoices?page=${page}&limit=${limit}` +
      `&status=${status === "all" ? "" : status}&term=${term === "all" ? "" : encodeURIComponent(term)}` +
      (search ? `&q=${encodeURIComponent(search)}` : "")),
    placeholderData: (p) => p,
  });

  const recordPayment = async (amount: number, method: string) => {
    try {
      const res = await api<any>("/finance/payments", { method: "POST", body: { invoice_id: payFor.id, amount, method } });
      toast({ title: "Payment recorded", description: `${inr(res.paid)} received — receipt generated. ${res.balance > 0 ? `Balance: ${inr(res.balance)}` : "Invoice fully paid."}` });
      setPayFor(null);
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["finance-overview"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e: any) {
      toast({ title: "Payment failed", description: e.message, variant: "destructive" });
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Finance"
        description="Term fee billing, collections and outstanding follow-up for AY 2026-27. Recording a payment updates the invoice, student fee status and dashboards instantly."
      />

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {ovLoading || !ov ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[110px] rounded-2xl" />)
        ) : (
          <>
            <KpiCard icon={<IndianRupee className="h-5 w-5" />} bg="bg-emerald-50" color="text-emerald-600" label="Collected this month" value={inr(ov.collectedMtd, { compact: true })} sub={inr(ov.collectedMtd)} />
            <KpiCard icon={<Wallet className="h-5 w-5" />} bg="bg-indigo-50" color="text-indigo-600" label="Collected (AY total)" value={inr(ov.collectedYtd, { compact: true })} sub={`of ${inr(ov.billed, { compact: true })} billed`} />
            <KpiCard icon={<AlertTriangle className="h-5 w-5" />} bg="bg-red-50" color="text-red-600" label="Outstanding" value={inr(ov.outstanding, { compact: true })} sub={`${ov.overdue.n} invoices overdue (${inr(ov.overdue.amt, { compact: true })})`} />
            <KpiCard icon={<TrendingUp className="h-5 w-5" />} bg="bg-orange-50" color="text-orange-600" label="Collection rate" value={`${Math.round((ov.paid / ov.billed) * 100)}%`} sub={`${inr(ov.paid, { compact: true })} realised`} />
          </>
        )}
      </div>

      {/* Monthly chart + method split */}
      {ov && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 lg:col-span-2">
            <h3 className="text-[14px] font-semibold text-slate-800">Monthly collection vs billing</h3>
            <div className="mt-4 flex items-end gap-3 h-40">
              {ov.monthly.map((m: any) => {
                const max = Math.max(...ov.monthly.map((x: any) => Math.max(x.billed || 0, x.collected || 0)), 1);
                return (
                  <div key={m.m} className="flex-1 flex flex-col items-center gap-1.5 group h-full min-w-0">
                    <div className="flex-1 w-full flex items-end justify-center gap-1">
                      <div className="w-1/3 max-w-[34px] rounded-t-md bg-slate-200 group-hover:bg-slate-300 transition-colors relative" style={{ height: `${Math.max(4, ((m.billed || 0) / max) * 100)}%` }}>
                        <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] font-bold text-slate-500 opacity-0 group-hover:opacity-100 whitespace-nowrap">{inr(m.billed, { compact: true })}</span>
                      </div>
                      <div className="w-1/3 max-w-[34px] rounded-t-md bg-emerald-500/80 group-hover:bg-emerald-600 transition-colors relative" style={{ height: `${Math.max(4, (m.collected / max) * 100)}%` }}>
                        <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] font-bold text-emerald-600 opacity-0 group-hover:opacity-100 whitespace-nowrap">{inr(m.collected, { compact: true })}</span>
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium">{m.m.slice(5)}/{m.m.slice(2, 4)}</span>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-4 mt-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-slate-200" /> Billed</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Collected</span>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <h3 className="text-[14px] font-semibold text-slate-800">Payments by method</h3>
            <div className="mt-4 space-y-3">
              {ov.byMethod.map((m: any) => {
                const max = Math.max(...ov.byMethod.map((x: any) => x.total));
                return (
                  <div key={m.method}>
                    <div className="flex justify-between text-[12px] mb-1">
                      <span className="font-medium text-slate-600 flex items-center gap-1.5">
                        {m.method === "UPI" ? <Banknote className="h-3.5 w-3.5 text-slate-400" /> : <CreditCard className="h-3.5 w-3.5 text-slate-400" />} {m.method}
                      </span>
                      <span className="font-bold text-slate-700">{inr(m.total, { compact: true })} <span className="font-normal text-slate-400">({m.n})</span></span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-500/70" style={{ width: `${(m.total / max) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5">
              {ov.termSplit.map((t: any) => (
                <div key={t.term} className="flex justify-between text-[12px]">
                  <span className="text-slate-500">{t.term}</span>
                  <span className="font-semibold text-slate-700">{inr(t.collected, { compact: true })} / {inr(t.billed, { compact: true })}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Invoices */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <form className="relative flex-1 min-w-[220px]" onSubmit={(e) => { e.preventDefault(); setPage(1); }}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input className="pl-9 rounded-xl bg-slate-50 border-0 h-10" placeholder="Search invoice no, student name or admission no..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="w-[150px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>{["all", "PENDING", "PARTIAL", "PAID", "OVERDUE"].map((s) => <SelectItem key={s} value={s}>{s === "all" ? "All statuses" : s[0] + s.slice(1).toLowerCase()}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={term} onValueChange={(v) => { setTerm(v); setPage(1); }}>
          <SelectTrigger className="w-[140px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>{["all", "Term 1", "Term 2"].map((s) => <SelectItem key={s} value={s}>{s === "all" ? "All terms" : s}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto learnx-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
                {["Invoice", "Student", "Class", "Term", "Amount", "Paid", "Balance", "Due date", "Status", ""].map((h) => (
                  <th key={h} className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading && Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}><td colSpan={10} className="px-4 py-3"><Skeleton className="h-6 w-full" /></td></tr>
              ))}
              {data?.rows?.map((inv: any) => (
                <tr key={inv.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
                  <td className="px-4 py-3 font-mono text-[12px] text-slate-600">{inv.invoice_no}</td>
                  <td className="px-4 py-3">
                    <button className="font-semibold text-slate-800 hover:text-indigo-700" onClick={() => drill(
                      { module: "students", view: "profile", studentId: inv.student_id },
                      { label: inv.full_name, route: { module: "students", view: "profile", studentId: inv.student_id } }
                    )}>
                      {inv.full_name}
                    </button>
                    <p className="text-[11px] text-slate-400">{inv.admission_no}</p>
                  </td>
                  <td className="px-4 py-3"><span className="text-[11.5px] font-semibold text-indigo-700 bg-indigo-50 rounded-md px-2 py-0.5">{inv.grade}-{inv.section}</span></td>
                  <td className="px-4 py-3 text-slate-600">{inv.term}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800 tabular-nums">{inr(inv.amount)}</td>
                  <td className="px-4 py-3 text-emerald-700 tabular-nums">{inr(inv.paid_amount)}</td>
                  <td className={cn("px-4 py-3 tabular-nums font-semibold", inv.balance > 0 ? "text-red-600" : "text-slate-400")}>{inr(inv.balance)}</td>
                  <td className="px-4 py-3 text-slate-500 text-[12.5px]">{fmtDate(inv.due_date)}</td>
                  <td className="px-4 py-3"><StatusPill status={inv.status} /></td>
                  <td className="px-4 py-3">
                    {inv.balance > 0 && (
                      <Button size="sm" className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs gap-1" onClick={() => setPayFor(inv)}>
                        <Receipt className="h-3.5 w-3.5" /> Record payment
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100">
          <p className="text-[12.5px] text-slate-500">{data?.total ?? 0} invoices</p>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /> Prev</Button>
            <span className="text-[12.5px] text-slate-600 px-2 tabular-nums">Page {page} / {data?.pages || 1}</span>
            <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={!!data && page >= data.pages} onClick={() => setPage(page + 1)}>Next <ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </div>

      {payFor && <PaymentDialog invoice={payFor} onClose={() => setPayFor(null)} onPay={recordPayment} />}
    </div>
  );
}

function KpiCard({ icon, bg, color, label, value, sub }: any) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
      <div className="flex items-center gap-3">
        <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", bg, color)}>{icon}</div>
        <div>
          <p className="text-[12px] text-slate-500 font-medium">{label}</p>
          <p className="text-xl font-bold text-slate-900">{value}</p>
        </div>
      </div>
      {sub && <p className="text-[11.5px] text-slate-400 mt-2.5">{sub}</p>}
    </div>
  );
}

function PaymentDialog({ invoice, onClose, onPay }: { invoice: any; onClose: () => void; onPay: (amount: number, method: string) => void }) {
  const [amount, setAmount] = useState(String(invoice.balance));
  const [method, setMethod] = useState("UPI");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>
            {invoice.invoice_no} · {invoice.full_name} ({invoice.grade}-{invoice.section}) · balance {inr(invoice.balance)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3.5">
          <div>
            <Label>Amount ({CUR()})</Label>
            <Input className="mt-1.5 h-11 rounded-xl text-lg font-bold tabular-nums" type="number" min={1} max={invoice.balance} value={amount} onChange={(e) => setAmount(e.target.value)} />
            <p className="text-[11.5px] text-slate-400 mt-1">Outstanding balance: {inr(invoice.balance)}. Partial payments mark the invoice PARTIAL.</p>
          </div>
          <div>
            <Label>Method</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger className="mt-1.5 h-11 rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>{["UPI", "Cash", "Card", "NEFT"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            className="bg-emerald-600 hover:bg-emerald-700 gap-1.5"
            disabled={busy || !amount}
            onClick={async () => { setBusy(true); await onPay(parseFloat(amount), method); setBusy(false); }}
          >
            <Receipt className="h-4 w-4" /> {busy ? "Recording..." : "Record payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
