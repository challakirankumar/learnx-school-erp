"use client";
// Super Admin Control Tower (Volume 2 §4) — one place to see and run the whole
// school: KPI strip, module tiles with live KPIs and alert counts (drilling into
// the module with the same filters), the universal approvals inbox (decide in
// place), alerts & exceptions, audit stream with the Audit Readiness score, the
// Data Health score, Daily Brief and Board Pack (one click), Present mode and
// View-as-role. Every number comes from the same tables the modules read.
import * as React from "react";
import {
  IndianRupee, TrendingUp, TrendingDown, Wallet, GraduationCap, Users, Bell, CheckCheck,
  ShieldCheck, Database, FileText, Presentation, Eye, Printer, ChevronRight, X,
  AlertTriangle, Info, AlertCircle, BadgeCheck, Sparkles, Bus, Package, Wrench,
  PartyPopper, CalendarCheck, FolderLock, PieChart, HeartHandshake, Landmark, Boxes,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { printFromUrl } from "@/lib/school/print";
import { Chip } from "@/components/school/hub";
import {
  Panel, StatusChip, Select, inputCls, useApi, LoadingSkeleton, EmptyState, ErrorState,
} from "@/components/school/shared";
import { Breadcrumbs } from "@/components/school/shared";
import { Button, Banner, Modal, Field, KpiCard, INR, dmy, toastS, useSuiteFlags, ModuleFlagNotice } from "./kit";

const SEVERITY_ICON: Record<string, React.ReactNode> = {
  critical: <AlertCircle className="h-4 w-4 text-red-500" />,
  warn: <AlertTriangle className="h-4 w-4 text-amber-500" />,
  info: <Info className="h-4 w-4 text-blue-500" />,
};

export function ControlTowerView() {
  const { navigate } = useApp();
  const { flags } = useSuiteFlags(); // feature flag control_tower (master prompt)
  // Defer the tower fetch until the flags resolve: a switched-off Control Tower
  // then never fires its (correctly gated) 404 request — the notice renders instead.
  const towerUrl = flags == null ? null : (flags["control_tower"] === false ? null : "/api/suite/v2/tower");
  const { data, loading, error, reload } = useApi<any>(towerUrl, []);
  const [approvals, setApprovals] = React.useState<any[]>([]);
  const [deciding, setDeciding] = React.useState<number | null>(null);
  const [reasonOpen, setReasonOpen] = React.useState<{ id: number; decision: "approve" | "reject" } | null>(null);
  const [reason, setReason] = React.useState("");
  const [presentOpen, setPresentOpen] = React.useState(false);
  const [viewAsOpen, setViewAsOpen] = React.useState(false);
  const [viewAsRole, setViewAsRole] = React.useState("Cashier");
  const [explain, setExplain] = React.useState<{ metric: string; label: string } | null>(null);

  const loadApprovals = React.useCallback(() => {
    api<any>("/api/suite/v2/approvals").then(r => setApprovals(r.rows || [])).catch(() => setApprovals([]));
  }, []);
  // Only fetch approvals once the flags resolve AND the tower is on — a switched-off
  // Control Tower must not fire its (correctly gated) 404 request.
  React.useEffect(() => { if (flags && flags["control_tower"] !== false) loadApprovals(); }, [loadApprovals, flags]);

  const decide = async (id: number, decision: "approve" | "reject", why?: string) => {
    setDeciding(id);
    try {
      const r = await api(`/api/suite/v2/approvals/${id}/decide`, { method: "POST", body: JSON.stringify({ decision, reason: why }) });
      toastS(decision === "approve" ? `Approved${r.executed ? ` — ${r.executed}` : ""}` : "Rejected — the reason is on the audit trail");
      setReasonOpen(null); setReason(""); loadApprovals(); reload();
    } catch (e: any) { toastS(e.message || "Decision failed"); }
    finally { setDeciding(null); }
  };
  const doViewAs = async () => {
    try {
      await api("/api/suite/v2/view-as", { method: "POST", body: JSON.stringify({ role: viewAsRole }) });
      toastS(`Now viewing as ${viewAsRole} — every screen you open is logged (training and support).`);
      setViewAsOpen(false);
    } catch (e: any) { toastS(e.message || "Failed"); }
  };

  const k = data?.kpis;
  const tiles = data?.tiles || [];
  const pending = approvals.filter(a => a.status === "pending");
  const TILE_ICONS: Record<string, React.ReactNode> = {
    finance: <IndianRupee className="h-5 w-5" />, admissions: <GraduationCap className="h-5 w-5" />,
    payroll: <Users className="h-5 w-5" />, fleet: <Bus className="h-5 w-5" />, store: <Package className="h-5 w-5" />,
    assets: <Wrench className="h-5 w-5" />, events: <PartyPopper className="h-5 w-5" />, wallet: <Wallet className="h-5 w-5" />,
    compliance: <CalendarCheck className="h-5 w-5" />, donations: <HeartHandshake className="h-5 w-5" />,
    vault: <FolderLock className="h-5 w-5" />, budget: <PieChart className="h-5 w-5" />,
  };

  if (flags && flags["control_tower"] === false)
    return <div className="space-y-5"><Breadcrumbs /><ModuleFlagNotice label="Control Tower" /></div>;
  return (
    <div className="space-y-5">
      {/* header strip */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-3 rounded-2xl border border-[#D8E0EF] bg-white px-4 py-2.5 shadow-sm">
          <Landmark className="h-5 w-5 text-[#3048B8]" />
          <div>
            <div className="text-[14px] font-bold text-lx-navy">Super Admin Control Tower</div>
            <div className="text-[11px] text-slate-400">Campus: All HQ · Period: this month · as on {dmy(data?.as_of)}</div>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {/* Merged module (user request): the Suite hub is one click from the tower. */}
          <Button variant="outline" size="sm" icon={Boxes} onClick={() => navigate("suite")}>Suite modules</Button>
          <Button variant="outline" size="sm" icon={FileText} onClick={() => printFromUrl("/api/suite/v2/tower/daily-brief/print", "Daily Brief — Print")}>Daily Brief</Button>
          <Button variant="outline" size="sm" icon={Printer} onClick={() => printFromUrl("/api/suite/v2/tower/board-pack/print", "Board Pack — Print")}>Board Pack</Button>
          <Button variant="outline" size="sm" icon={Presentation} onClick={() => setPresentOpen(true)}>Present</Button>
          <Button variant="outline" size="sm" icon={Eye} onClick={() => setViewAsOpen(true)}>View as role</Button>
        </div>
      </div>

      {/* KPI strip */}
      {loading && !data ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <button className="text-left" onClick={() => setExplain({ metric: "money_in", label: "Money in (MTD)" })}>
              <KpiCard label="Money in (MTD)" value={INR(k?.money_in)} sub="Bank + cash receipts · explain →" tone="green" icon={<TrendingUp className="h-5 w-5" />} />
            </button>
            <button className="text-left" onClick={() => setExplain({ metric: "money_out", label: "Money out (MTD)" })}>
              <KpiCard label="Money out (MTD)" value={INR(k?.money_out)} sub="Bank + cash payments · explain →" tone="orange" icon={<TrendingDown className="h-5 w-5" />} />
            </button>
            <button className="text-left" onClick={() => setExplain({ metric: "cash_bank", label: "Cash + bank" })}>
              <KpiCard label="Cash + bank" value={INR(k?.cash_bank)} sub="Closing balances · explain →" icon={<Wallet className="h-5 w-5" />} />
            </button>
            <button className="text-left" onClick={() => setExplain({ metric: "fees_mtd", label: "Fees collected (MTD)" })}>
              <KpiCard label="Fees collected (MTD)" value={INR(k?.fees_mtd)} sub="From the payments register" tone="navy" icon={<IndianRupee className="h-5 w-5" />} />
            </button>
            <KpiCard label="Open approvals / alerts" value={<span>{k?.open_approvals ?? "—"} <span className="text-slate-300">/</span> {k?.alerts ?? "—"}</span>} sub="All modules, one inbox" tone={((k?.open_approvals) || 0) > 0 ? "purple" : "green"} icon={<CheckCheck className="h-5 w-5" />} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard label="Admissions pipeline" value={k?.admissions ?? "—"} sub="Active applications" icon={<GraduationCap className="h-5 w-5" />} />
            <KpiCard label="Payroll due" value={INR(k?.payroll_due)} sub="Draft run awaiting process" tone="navy" icon={<Users className="h-5 w-5" />} />
            <button className="text-left" onClick={() => setExplain({ metric: "audit_readiness", label: "Audit readiness" })}>
              <KpiCard label="Audit readiness" value={`${data?.audit_readiness ?? "—"}/100`} tone={(data?.audit_readiness || 0) >= 80 ? "green" : "orange"} sub="Exceptions · rec · locks · evidence →" icon={<ShieldCheck className="h-5 w-5" />} />
            </button>
            <button className="text-left" onClick={() => setExplain({ metric: "data_health", label: "Data health" })}>
              <KpiCard label="Data health" value={`${data?.data_health?.score ?? "—"}/100`} tone={(data?.data_health?.score || 0) >= 80 ? "green" : "orange"} sub="Duplicates · missing IDs · unassigned →" icon={<Database className="h-5 w-5" />} />
            </button>
          </div>

          {/* module tiles */}
          <Panel title="Modules" subtitle="Every tile opens the module with all actions your role allows — nothing is view-only by accident">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {tiles.map((t: any) => (
                <div key={t.key} className="group rounded-2xl border border-[#D8E0EF] bg-white p-4 transition-all hover:border-[#4169C9]/40 hover:shadow-md">
                  <div className="flex items-start justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EDF3FF] text-[#4169C9]">{TILE_ICONS[t.key]}</span>
                    {t.alerts > 0 && <Chip status="overdue">{t.alerts} alert{t.alerts > 1 ? "s" : ""}</Chip>}
                  </div>
                  <p className="mt-2.5 text-[13.5px] font-bold text-lx-navy">{t.name}</p>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500">{t.kpi}</p>
                  <div className="mt-3 flex items-center gap-2">
                    <button onClick={() => navigate(t.module, t.view)} className="inline-flex items-center gap-1 rounded-lg bg-[#4169C9] px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition-all group-hover:gap-2">Open <ChevronRight className="h-3.5 w-3.5" /></button>
                    {(t.module === "suite") && (
                      <button onClick={() => navigate("suite", t.view)} className="rounded-lg border border-[#D8E0EF] px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 hover:border-[#4169C9]/50 hover:text-[#4169C9]">Reports</button>
                    )}
                    {t.module === "finance" && (
                      <button onClick={() => navigate("finance", "reports")} className="rounded-lg border border-[#D8E0EF] px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 hover:border-[#4169C9]/50 hover:text-[#4169C9]">Reports</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* universal approvals inbox */}
            <Panel title={<span className="flex items-center gap-2">Approvals inbox <Chip status="pending">{pending.length} pending</Chip></span>}
              subtitle="Every module's money decisions in one place — approve in place, with reason">
              {pending.length === 0 ? <EmptyState title="Nothing waiting" description="Approvals from all modules land here with SLA colours." /> : (
                <div className="space-y-2">
                  {pending.slice(0, 6).map(a => (
                    <div key={`${a.module}-${a.id}`} className="rounded-xl border border-[#D8E0EF] p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Chip>{a.module}</Chip>
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-lx-navy">{a.title}</span>
                        {a.amount ? <span className="text-[12.5px] font-bold tabular-nums text-lx-navy">{INR(a.amount)}</span> : null}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400">by {a.requested_by || "—"} · SLA {a.sla_due ? dmy(String(a.sla_due).slice(0, 10)) : "—"}</span>
                        <span className="flex gap-1.5">
                          <Button size="sm" variant="outline" loading={deciding === a.id} onClick={() => setReasonOpen({ id: a.id, decision: "reject" })}>Reject</Button>
                          <Button size="sm" icon={CheckCheck} loading={deciding === a.id} onClick={() => setReasonOpen({ id: a.id, decision: "approve" })}>Approve</Button>
                        </span>
                      </div>
                    </div>
                  ))}
                  {pending.length > 6 && <p className="text-center text-[11.5px] text-slate-400">+{pending.length - 6} more in the Suite modules</p>}
                </div>
              )}
            </Panel>

            {/* alerts & exceptions */}
            <Panel title={<span className="flex items-center gap-2">Alerts & exceptions <Chip status="overdue">{(data?.alerts || []).length}</Chip></span>}
              subtitle="Over-budget, low stock, compliance dates, failed postings — live from the modules">
              {(data?.alerts || []).length === 0 ? <EmptyState title="All clear" description="No alerts right now." /> : (
                <div className="lx-scroll max-h-[340px] space-y-1.5 overflow-y-auto">
                  {data.alerts.map((a: any, i: number) => (
                    <button key={i} onClick={() => navigate(a.link_module || "dashboard", a.link_view)} className="flex w-full items-start gap-2.5 rounded-lg border border-[#D8E0EF] px-3 py-2 text-left transition-colors hover:border-[#4169C9]/50">
                      <span className="mt-0.5 shrink-0">{SEVERITY_ICON[a.severity] || SEVERITY_ICON.info}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-semibold text-lx-navy">{a.title}</span>
                        <span className="block truncate text-[11px] text-slate-400">{a.detail} · {a.module}</span>
                      </span>
                      <ChevronRight className="ml-auto mt-1 h-4 w-4 shrink-0 text-slate-300" />
                    </button>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          {/* audit stream */}
          <Panel title={<span className="flex items-center gap-2">Audit stream <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10.5px] font-bold text-[#3048B8]">Readiness {data?.audit_readiness}/100</span></span>}
            subtitle="Latest sensitive actions, prints, exports and reversals — hash-chained">
            {(data?.audit_stream || []).length === 0 ? <EmptyState title="No recent activity" /> : (
              <div className="grid gap-2 sm:grid-cols-2">
                {data.audit_stream.map((a: any, i: number) => (
                  <div key={i} className="flex items-start gap-2.5 rounded-lg border border-lx-border px-3 py-2">
                    <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#3048B8]" />
                    <div className="min-w-0 text-[12px]">
                      <div className="flex items-center gap-2"><b className="text-lx-navy">{String(a.action).replace(/_/g, " ")}</b><span className="text-slate-400">· {a.entity}</span></div>
                      <div className="truncate text-[11px] text-slate-400">{a.actor} — {String(a.created_at || "").slice(0, 16)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}

      {/* reason modal for approvals */}
      <Modal open={!!reasonOpen} onClose={() => setReasonOpen(null)} title={reasonOpen?.decision === "approve" ? "Approve with note" : "Reject with reason"}>
        <div className="space-y-3">
          <Banner tone={reasonOpen?.decision === "approve" ? "blue" : "amber"}>
            {reasonOpen?.decision === "approve"
              ? "Approving executes the module action (posts the voucher / approves the PO) — both are recorded on the audit trail."
              : "Rejecting records your reason; the requesting module keeps the record for correction. Nothing is deleted."}
          </Banner>
          <Field label={reasonOpen?.decision === "approve" ? "Note (optional)" : "Reason (mandatory)"}>
            <textarea className={inputCls} rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Verified against the quote and budget head" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setReasonOpen(null)}>Cancel</Button>
            <Button disabled={reasonOpen?.decision === "reject" && !reason.trim()} loading={deciding === reasonOpen?.id}
              onClick={() => reasonOpen && decide(reasonOpen.id, reasonOpen.decision, reason)}>
              {reasonOpen?.decision === "approve" ? "Approve" : "Reject"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* explain-this-number popover */}
      <Modal open={!!explain} onClose={() => setExplain(null)} title={<span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-[#7456C7]" /> Explain: {explain?.label}</span>}>
        <ExplainBody metric={explain?.metric} />
      </Modal>

      {/* present mode */}
      {presentOpen && <PresentMode data={data} onClose={() => setPresentOpen(false)} />}

      {/* view as role */}
      <Modal open={viewAsOpen} onClose={() => setViewAsOpen(false)} title="View as role">
        <div className="space-y-3">
          <Banner tone="info" title="Training and support">You keep your own permissions — the screen is presented through the role's eyes for training. Every view is logged.</Banner>
          <Field label="Role">
            <Select value={viewAsRole} onChange={setViewAsRole} options={[
              { value: "Cashier", label: "Cashier (Fee counter)" },
              { value: "Accounts", label: "Accounts" },
              { value: "HOD / Department Head", label: "HOD / Department Head" },
              { value: "Transport Manager", label: "Transport Manager" },
              { value: "Auditor", label: "Auditor (read-only)" },
              { value: "Parent Portal", label: "Parent portal user" },
            ]} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setViewAsOpen(false)}>Cancel</Button>
            <Button icon={Eye} onClick={doViewAs}>Switch view</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function ExplainBody({ metric }: { metric?: string }) {
  const { data, loading } = useApi<any>(metric ? `/api/suite/v2/explain?metric=${metric}` : null, [metric]);
  return (
    <div className="space-y-3">
      {loading ? <LoadingSkeleton rows={4} /> : (
        <>
          <p className="text-[12.5px] leading-relaxed text-lx-ink">{data?.note}</p>
          {(data?.components || []).length ? (
            <table className="w-full text-[12.5px]">
              <thead><tr className="border-b border-[#D8E0EF] text-left text-[10.5px] uppercase tracking-wide text-slate-400">
                <th className="px-2 py-2">Source</th><th className="px-2 py-2 text-right">Vouchers</th><th className="px-2 py-2 text-right">Amount</th>
              </tr></thead>
              <tbody>
                {data.components.map((c: any, i: number) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0">
                    <td className="px-2 py-2 font-medium text-lx-navy">{c.source || c.mode || c.code || c.name}</td>
                    <td className="px-2 py-2 text-right text-slate-500">{c.vouchers ?? "—"}</td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums text-lx-navy">{c.amount != null ? INR(c.amount) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-[12px] text-slate-400">No breakdown available for this metric.</p>}
          <p className="text-[11px] text-slate-400">Read-only AI assistance: describes where a figure comes from — never posts, pays, approves or deletes anything.</p>
        </>
      )}
    </div>
  );
}

function PresentMode({ data, onClose }: { data: any; onClose: () => void }) {
  const k = data?.kpis;
  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-gradient-to-br from-[#101B3D] via-[#16244E] to-[#101B3D] p-8 text-white" role="dialog" aria-modal="true" aria-label="Present mode">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src="/learnx-logo.png" alt="LearnX" height={34} className="h-[34px] w-auto" draggable={false} />
          <span className="rounded-full border border-white/20 px-3 py-1 text-[11.5px] font-semibold uppercase tracking-widest text-white/70">Board present mode</span>
        </div>
        <button onClick={onClose} aria-label="Close present mode" className="rounded-lg border border-white/20 p-2 text-white/70 hover:bg-white/10"><X className="h-5 w-5" /></button>
      </div>
      <div className="mt-10 grid flex-1 grid-cols-2 items-center gap-6 xl:grid-cols-3">
        {[
          ["Money in (MTD)", INR(k?.money_in), "text-emerald-300"],
          ["Money out (MTD)", INR(k?.money_out), "text-orange-300"],
          ["Net", INR(k?.net), (k?.net || 0) >= 0 ? "text-emerald-300" : "text-red-300"],
          ["Cash + bank", INR(k?.cash_bank), "text-sky-300"],
          ["Fees collected (MTD)", INR(k?.fees_mtd), "text-indigo-300"],
          ["Audit readiness", `${data?.audit_readiness}/100`, (data?.audit_readiness || 0) >= 80 ? "text-emerald-300" : "text-amber-300"],
        ].map(([label, value, tone]) => (
          <div key={label as string} className="rounded-3xl border border-white/10 bg-white/5 p-8 backdrop-blur">
            <div className={`text-[44px] font-extrabold leading-none tracking-tight ${tone}`}>{value}</div>
            <div className="mt-3 text-[13px] font-semibold uppercase tracking-[0.18em] text-white/60">{label}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-white/10 pt-4 text-[12px] text-white/50">
        <span>Open approvals: <b className="text-white/80">{k?.open_approvals}</b></span>
        <span>Alerts: <b className="text-white/80">{k?.alerts}</b></span>
        <span>Data health: <b className="text-white/80">{data?.data_health?.score}/100</b></span>
        <span className="ml-auto">Every figure ties to the single ledger — as on {dmy(data?.as_of)}</span>
      </div>
    </div>
  );
}
