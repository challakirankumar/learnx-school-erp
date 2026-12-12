"use client";
// B25 (BNR v3 §11.5) — Finance Setup Health: 10 configuration checks, each with a
// status and a deep Fix link. Posting is blocked ONLY on critical failures
// (handled by the posting engine); "Fix now" on the base-currency check is
// one click. Runs live on every read.
import * as React from "react";
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw, ShieldCheck, Wand2 } from "lucide-react";
import { api, INR } from "@/lib/school/api";
import { Panel, Button, LoadingSkeleton, ErrorState, useApi, Banner } from "./shared";
import { useApp } from "@/lib/school/store";

type Check = { key: string; title: string; status: "ready" | "warning" | "critical"; detail: string; fix: { label: string; module: string; view?: string } };

export function BnrSetupHealthPanel() {
  const navigate = useApp(s => s.navigate);
  const q = useApi<any>("/api/bnr/finance-health");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");
  const s = q.data?.summary;
  const checks: Check[] = q.data?.checks || [];
  const critical = checks.filter(c => c.status === "critical");

  const fixCritical = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await api<any>("/api/bnr/finance-health/fix", { method: "POST", body: JSON.stringify({ key: "currency", value: "INR" }) });
      setMsg(`Base currency set to INR — posting is open again. ${r.summary.ready}/${r.summary.total} checks ready.`);
      q.reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  if (q.loading) return <Panel title="Finance Setup Health"><LoadingSkeleton rows={4} /></Panel>;
  if (q.error) return <Panel title="Finance Setup Health"><ErrorState message={q.error} onRetry={q.reload} /></Panel>;
  if (!checks.length) return null;

  const tone = (st: string) => st === "ready" ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : st === "warning" ? "border-amber-200 bg-amber-50 text-amber-700"
    : "border-red-200 bg-red-50 text-red-700";
  const Icon = (st: string) => st === "ready" ? CheckCircle2 : st === "warning" ? AlertTriangle : XCircle;

  return (
    <Panel title="Finance Setup Health" subtitle={`B25 · ${s.total} checks · ${s.ready} ready${s.warning ? ` · ${s.warning} warning` : ""}${s.critical ? ` · ${s.critical} critical` : ""} · posting ${s.posting_open ? "open" : "BLOCKED"}`}
      actions={<div className="flex gap-1.5">
        {critical.length > 0 && <Button size="sm" variant="primary" icon={Wand2} disabled={busy} onClick={fixCritical}>Fix critical ({critical.length})</Button>}
        <Button size="sm" variant="outline" icon={RefreshCw} onClick={q.reload}>Re-run checks</Button>
      </div>}>
      {msg && <Banner tone="success">{msg}</Banner>}
      {err && <Banner tone="danger">{err}</Banner>}
      {!s.posting_open && (
        <Banner tone="danger" title="Posting is blocked">
          A critical configuration failure is blocking every money write. Fix it below — warnings never block.
        </Banner>
      )}
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {checks.map(c => {
          const I = Icon(c.status);
          return (
            <div key={c.key} className="rounded-xl border border-lx-border bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{c.title}</span>
                <span className={`flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-px text-[10.5px] font-semibold ${tone(c.status)}`}>
                  <I className="h-3 w-3" />{c.status === "ready" ? "Ready" : c.status === "warning" ? "Warning" : "Critical"}
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-snug text-lx-ink">{c.detail}</p>
              <button onClick={() => navigate(c.fix.module, c.fix.view)}
                className="mt-1.5 text-[11.5px] font-semibold text-lx-primary hover:underline">
                {c.fix.label} →
              </button>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">
        Runs live on every read (first login, after master changes, nightly are the same check). Each tile deep-links to the screen that fixes it.
        Only critical failures block posting; warnings can be hidden and reviewed later.
      </p>
    </Panel>
  );
}

/* B07 (v3 P3) — Financial Cashflow Matrix: term-wise Collection vs Outstanding
   computed from the fee sub-ledger (assignments, receipts), drawn on the Finance home. */
export function BnrCashflowMatrixPanel() {
  const q = useApi<any>("/api/bnr/finance/cashflow-matrix");
  if (q.loading) return <Panel title="Financial Cashflow Matrix"><LoadingSkeleton rows={4} /></Panel>;
  if (q.error || !q.data?.terms?.length) return null;
  const terms = q.data.terms;
  const max = Math.max(...terms.flatMap((t: any) => [t.collection, t.outstanding]), 1);
  const bar = (v: number, cls: string) => (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${cls}`} style={{ width: `${Math.max(3, (v / max) * 100)}%` }} /></div>
  );
  return (
    <Panel title="Financial Cashflow Matrix" subtitle="B07 · term-wise collection vs outstanding, from the fee sub-ledger"
      actions={<span className="text-[11px] font-semibold text-slate-500">AY {q.data.academic_year}</span>}>
      <div className="space-y-3">
        {terms.map((t: any) => (
          <div key={t.term}>
            <div className="flex items-baseline justify-between text-[12px]">
              <span className="font-bold text-lx-navy">{t.term}</span>
              <span className="text-lx-ink">Collected <b className="text-emerald-700">{INR(t.collection)}</b> · Outstanding <b className="text-red-600">{INR(t.outstanding)}</b> · {t.rate}% collected</span>
            </div>
            <div className="mt-1 space-y-1">
              {bar(t.collection, "bg-emerald-500")}
              {bar(t.outstanding, "bg-red-400")}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Collection = receipts net of reversals in the term&apos;s months; outstanding = assigned − discount − collected as of today.</p>
    </Panel>
  );
}

/* B06 (v3 P3) — Admission Growth Analysis: monthly admissions trend for the
   Student Dashboard, filtered by AY, with Download Report (CSV). */
export function BnrAdmissionGrowthPanel({ academicYearId }: { academicYearId?: number }) {
  const path = `/api/bnr/students/admissions-growth${academicYearId ? `?academic_year_id=${academicYearId}` : ""}`;
  const q = useApi<any>(path);
  if (q.loading) return null;
  if (q.error || !q.data?.months?.length) return null;
  const months = q.data.months;
  const max = Math.max(...months.map((m: any) => m.count), 1);
  const download = () => {
    const rows = [["Month", "New admissions"], ...months.map((m: any) => [m.month, m.count])];
    const csv = rows.map(r => r.map(v => `"${v}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `admission-growth-${q.data.academic_year}.csv`; a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Panel title="Admission Growth Analysis" subtitle={`B06 · monthly new admissions · AY ${q.data.academic_year}`}
      actions={<Button size="sm" variant="outline" icon={ShieldCheck} onClick={download}>Download Report</Button>}>
      <div className="flex h-36 items-end gap-1.5">
        {months.map((m: any) => (
          <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${m.month}: ${m.count}`}>
            <span className="text-[10.5px] font-semibold text-lx-navy">{m.count || ""}</span>
            <div className="w-full rounded-t-md bg-lx-primary/80" style={{ height: `${Math.max(2, (m.count / max) * 100)}%`, minHeight: m.count ? 4 : 2 }} />
            <span className="text-[9.5px] text-slate-400">{m.month.slice(5)}</span>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-slate-400">Total {months.reduce((a: number, m: any) => a + m.count, 0)} new admissions across {months.length} months.</p>
    </Panel>
  );
}
