"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// LearnX Finance & School Operations Suite — shared module kit (Volume 2 §5,
// Module Standard Kit). Every companion module builds on these primitives so
// K1-K9 hold everywhere: register lists with search/filters/paging, one Preview
// Drawer with provenance + Print/PDF/Share on every row, create/cancel flows,
// the Reports tab, the Audit tab and the generated Documentation Pack.
import * as React from "react";
import {
  Search, Printer, Share2, Ban, FileText, CheckCircle2, BadgeCheck, ChevronRight,
  ShieldCheck, ClipboardList, Loader2, PowerOff, Boxes,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { printFromUrl } from "@/lib/school/print";
import { PreviewDrawer } from "@/components/school/accounting-v2";
import { Chip as HubChip, DataTable as HubDataTable, TabBar as HubTabBar, KpiCard as HubKpiCard } from "@/components/school/hub";
import {
  Panel, StatusChip, Select, SearchInput, inputCls, EmptyState, ErrorState, useApi, LoadingSkeleton,
  Button as BaseButton, Banner as BaseBanner, Field as BaseField, Modal as BaseModal, Pager as BasePager,
  PageHeader, Hero,
} from "@/components/school/shared";

/* ---- kit wrappers over the shared primitives (same look, suite needs) ----
   Button: `loading` state (spinner + disabled). Banner: "blue"/"amber" map to
   the shell's info/warn tones. Field: `className` for grid spans. Modal:
   ReactNode titles. DataTable/Pager/TabBar/KpiCard come from the hub kit
   (dense tables, hub pager). No existing file is modified. */
export function Button({ loading, disabled, children, ...props }: any) {
  return (
    <BaseButton {...props} disabled={disabled || loading}>
      {loading ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />{children}</span> : children}
    </BaseButton>
  );
}
export function Banner({ tone, ...props }: any) {
  const mapped = tone === "blue" ? "info" : tone === "amber" ? "warn" : tone;
  return <BaseBanner {...props} tone={mapped} />;
}
export function Field({ className, ...props }: any) {
  const inner = <BaseField {...props} />;
  return className ? <div className={className}>{inner}</div> : inner;
}
export function Modal({ title, ...props }: any) {
  return <BaseModal {...props} title={title} />;
}
export const DataTable: typeof HubDataTable = HubDataTable;
export const Pager: typeof BasePager = BasePager;
export const TabBar: typeof HubTabBar = HubTabBar;
export const KpiCard: typeof HubKpiCard = HubKpiCard;
export const Chip: typeof HubChip = HubChip;
export { Panel, StatusChip, Select, SearchInput, inputCls, EmptyState, ErrorState, useApi, LoadingSkeleton, PageHeader };

export const INR = (n: any) => n === null || n === undefined ? "—" : (Number(n) < 0 ? "−" : "") + CUR() + Math.abs(Number(n)).toLocaleString(NLOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dmy = (iso: any) => { const d = String(iso || ""); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : (d || "—"); };
export function toastS(msg: string) { try { const { toast } = require("@/hooks/use-toast"); toast({ title: msg }); } catch { console.log(msg); } }

/* ---- Feature flags (Volume 2 master prompt: one per module, default ON) ----
   Cached fetch of /api/suite/v2/flags; the sidebar, Suite hub, Control Tower and
   the accounting tabs all read this so a flag off = the module disappears from
   the UI exactly as its API 404s (§20 "flags off equals the current application"). */
let FLAGS_CACHE: { at: number; map: Record<string, boolean> } | null = null;
export function useSuiteFlags() {
  const [map, setMap] = React.useState<Record<string, boolean> | null>(FLAGS_CACHE ? FLAGS_CACHE.map : null);
  React.useEffect(() => {
    let alive = true;
    if (FLAGS_CACHE && Date.now() - FLAGS_CACHE.at < 15_000) return;
    api<any>("/api/suite/v2/flags")
      .then((d: any) => {
        const m: Record<string, boolean> = {};
        for (const f of d.flags || []) m[f.key] = !!f.on;
        FLAGS_CACHE = { at: Date.now(), map: m };
        if (alive) setMap(m);
      })
      .catch(() => { /* flags endpoint unreachable → keep defaults (all on) */ });
    return () => { alive = false; };
  }, []);
  return { flags: map, ready: map != null };
}
export function clearSuiteFlagsCache() { FLAGS_CACHE = null; }
/* Deep-link guard: a switched-off module shows a clear notice instead of API errors. */
export function ModuleFlagNotice({ label }: { label: string }) {
  return (
    <Panel>
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
        <PowerOff className="h-8 w-8 text-slate-400" aria-hidden />
        <p className="text-[15px] font-bold text-[#182E55]">{label} is switched off</p>
        <p className="max-w-md text-[12.5px] leading-relaxed text-slate-500">
          The module is disabled by feature flag (switch it back on from <b>Administration ▸ Module switches</b>).
          With flags off the application behaves exactly as before Volume 2 — nothing is lost.
        </p>
      </div>
    </Panel>
  );
}

/* ============================ Module shell (standard tabs) ============================ */
export function ModuleShell({ title, description, actions, tabs, active, onChange, children, icon }:
  {
    title: string; description?: string; actions?: React.ReactNode; icon?: any;
    tabs: { key: string; label: string; count?: number }[]; active: string; onChange: (k: string) => void;
    children: React.ReactNode;
  }) {
  return (
    <div className="space-y-4">
      {/* Same light banner as every other module page. */}
      <Hero title={title} subtitle={description} icon={icon || Boxes} action={actions ? <div className="relative z-[1] flex flex-wrap gap-2">{actions}</div> : undefined} />
      <TabBar tabs={tabs} active={active} onChange={onChange} />
      {children}
    </div>
  );
}

/* ============================ Register list (K1) + preview wiring (K2) ============================ */
export type RegisterColumn = { key: string; label: string; render?: (row: any) => React.ReactNode; className?: string };
export type RegisterConfig = {
  entity: string;                       // e.g. "fleet/vehicles"
  columns: RegisterColumn[];
  searchPlaceholder?: string;
  filters?: { key: string; label: string; options: { value: string; label: string }[] }[];
  empty?: string;
  printPath?: (row: any) => string | null;   // per-record branded print, if the module has one
  shareToken?: (row: any) => string | null;  // verify token for public share links
  rowTitle?: (row: any) => string;
  rowChips?: (row: any) => React.ReactNode;
  summaryFields?: (row: any) => [string, any][];
  detailTabs?: (row: any) => { key: string; label: string; content: React.ReactNode }[];
  create?: React.ReactNode;             // the module renders its own create modal trigger
  extraActions?: (row: any, reload: () => void) => React.ReactNode;
  cancel?: { label: string; reasonHint?: string };  // cancel-with-reason (K3)
};

export function useSuiteList(entity: string) {
  const [q, setQ] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [filterVals, setFilterVals] = React.useState<Record<string, string>>({});
  const [nonce, setNonce] = React.useState(0);
  const qs = new URLSearchParams();
  if (q.trim()) qs.set("q", q.trim());
  qs.set("page", String(page));
  qs.set("limit", "25");
  for (const [k, v] of Object.entries(filterVals)) if (v && v !== "all") qs.set(k, v);
  const { data, loading, error } = useApi<any>(`/api/suite/v2/${entity}?${qs.toString()}`, [q, page, filterVals, nonce]);
  const reload = React.useCallback(() => setNonce(n => n + 1), []);
  return { data, loading, error, q, setQ, page, setPage, filterVals, setFilterVals, reload };
}

export function SuiteRegister({ cfg }: { cfg: RegisterConfig }) {
  const list = useSuiteList(cfg.entity);
  const [previewId, setPreviewId] = React.useState<number | null>(null);
  const rows = list.data?.rows || [];
  const idx = previewId != null ? rows.findIndex((r: any) => r.id === previewId) : -1;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#D8E0EF] bg-white p-3">
        <SearchInput value={list.q} onChange={list.setQ} placeholder={cfg.searchPlaceholder || "Search…"} className="w-64" />
        {(cfg.filters || []).map(f => (
          <Select key={f.key} value={list.filterVals[f.key] || "all"} onChange={(v: string) => list.setFilterVals({ ...list.filterVals, [f.key]: v })}
            options={[{ value: "all", label: `All ${f.label.toLowerCase()}` }, ...f.options]} />
        ))}
        <div className="ml-auto flex items-center gap-2">
          {list.data && <span className="text-[12px] text-slate-400">{Number(list.data.total).toLocaleString()} records</span>}
          {cfg.create}
        </div>
      </div>
      {list.loading && !list.data ? <LoadingSkeleton rows={5} /> : list.error ? <ErrorState message={list.error} /> : (
        <DataTable
          rows={rows}
          columns={[
            ...cfg.columns,
            {
              key: "__act", label: "", className: "text-right whitespace-nowrap",
              render: (r: any) => (
                <span className="inline-flex items-center gap-1.5">
                  {cfg.extraActions?.(r, list.reload)}
                  {cfg.printPath?.(r) && (
                    <button title="Print / PDF" aria-label="Print document" onClick={(e) => { e.stopPropagation(); printFromUrl(cfg.printPath!(r) || "", `${cfg.rowTitle?.(r) || "Document"} — Print`); }}
                      className="rounded-lg border border-lx-border p-1.5 text-slate-400 transition-colors hover:border-[#B9C8EA] hover:text-lx-navy"><Printer className="h-3.5 w-3.5" /></button>
                  )}
                  <button title="Preview" aria-label="Open preview" onClick={(e) => { e.stopPropagation(); setPreviewId(r.id); }}
                    className="rounded-lg border border-lx-border p-1.5 text-slate-400 transition-colors hover:border-[#B9C8EA] hover:text-lx-navy"><Search className="h-3.5 w-3.5" /></button>
                </span>
              ),
            },
          ]}
          empty={cfg.empty}
          onRow={(r: any) => setPreviewId(r.id)}
        />
      )}
      {list.data?.pages > 1 && (
        <Pager page={list.data.page} total={list.data.total} limit={25} onPage={list.setPage} />
      )}
      <SuitePreview
        cfg={cfg}
        id={previewId}
        onClose={() => setPreviewId(null)}
        onPrev={idx > 0 ? () => setPreviewId(rows[idx - 1].id) : undefined}
        onNext={idx >= 0 && idx < rows.length - 1 ? () => setPreviewId(rows[idx + 1].id) : undefined}
        onMutated={list.reload}
      />
    </div>
  );
}

/* ============================ Preview Drawer (K2) — provenance, print, share ============================ */
export function SuitePreview({ cfg, id, onClose, onPrev, onNext, onMutated }:
  { cfg: RegisterConfig; id: number | null; onClose: () => void; onPrev?: () => void; onNext?: () => void; onMutated?: () => void }) {
  const { data, loading, error, reload } = useApi<any>(id != null ? `/api/suite/v2/${cfg.entity}/${id}` : null, [id]);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const row = data?.row;
  const doShare = async () => {
    const token = cfg.shareToken?.(row);
    if (!token) return toastS("This record has no public verification link.");
    const url = `${window.location.origin}/verify/doc/${token}`;
    try { await navigator.clipboard.writeText(url); toastS("Verification link copied — anyone can open it to confirm this document."); }
    catch { toastS(url); }
  };
  const doCancel = async () => {
    if (!reason.trim()) return;
    try {
      await api(`/api/suite/v2/${cfg.entity}/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
      toastS("Cancelled — the reason is on the audit trail (nothing is deleted).");
      setCancelOpen(false); setReason(""); reload(); onMutated?.();
    } catch (e: any) { toastS(e.message || "Cancel failed"); }
  };
  if (id == null) return null;
  const fields = row && cfg.summaryFields ? cfg.summaryFields(row) : null;
  return (
    <>
      <PreviewDrawer open={id != null} onClose={onClose} onPrev={onPrev} onNext={onNext}
        title={row ? (cfg.rowTitle?.(row) || `#${row.id}`) : "…"}
        chips={row && cfg.rowChips?.(row)}
        provenance={row && data?.provenance && (
          <>
            CREATED by <b className="text-lx-navy">{data.provenance.created_by || "System"}</b>
            {data.provenance.created_at ? <> on {dmy(String(data.provenance.created_at).slice(0, 10))}</> : null}
            {" "}· SOURCE {data.provenance.source_module || "Module"}
            {row.voucher_no && <> · LEDGER <b className="text-lx-navy">{row.voucher_no}</b></>}
          </>
        )}
        actions={row && <>
          {cfg.printPath?.(row) && <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl(cfg.printPath!(row) || "", `${cfg.rowTitle?.(row) || "Document"} — Print`)}>Print</Button>}
          <Button size="sm" variant="outline" icon={Share2} onClick={doShare}>Share</Button>
          {cfg.cancel && row.status && !["cancelled", "disposed", "closed"].includes(String(row.status)) &&
            <Button size="sm" variant="ghost" icon={Ban} onClick={() => setCancelOpen(true)}>{cfg.cancel.label}</Button>}
        </>}
        tabs={[
          {
            key: "sum", label: "Summary", content: loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} /> : row && (
              <div className="space-y-3">
                {fields && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {fields.map(([k, v]) => (
                      <div key={k} className="rounded-lg border border-lx-border px-3 py-1.5">
                        <div className="text-[10px] font-bold uppercase text-slate-400">{k}</div>
                        <div className="truncate text-[12.5px] font-semibold text-lx-navy">{v ?? "—"}</div>
                      </div>
                    ))}
                  </div>
                )}
                <Banner tone="blue">Nothing in this module is ever deleted — corrections are cancellations with a reason, on the hash-chained audit trail.</Banner>
              </div>
            ),
          },
          ...(row && cfg.detailTabs ? cfg.detailTabs(row) : []),
          {
            key: "src", label: "Source & approvals", content: row && (
              <div className="space-y-2 text-[12.5px]">
                <div className="rounded-xl border border-lx-border p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Provenance</div>
                  <p className="mt-1 text-slate-500">
                    {data?.provenance?.source_module === "Module"
                      ? "Created in this module." : `Source: ${data?.provenance?.source_module || "—"}`}
                    {row.created_by ? <> · by <b className="text-lx-navy">{row.created_by}</b></> : null}
                  </p>
                </div>
                <div className="rounded-xl border border-lx-border p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Approvals</div>
                  {(data?.approvals || []).length ? data.approvals.map((a: any, i: number) => (
                    <div key={i} className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <span className="min-w-0 truncate text-[12px] font-medium text-lx-navy">{a.title}</span>
                      <StatusChip status={a.status === "pending" ? "Pending" : a.status} />
                    </div>
                  )) : <p className="mt-1 text-slate-400">No approval task — this record was within policy limits when created.</p>}
                </div>
              </div>
            ),
          },
          {
            key: "audit", label: "Audit", content: (
              <div className="space-y-2">
                {(data?.audit || []).length ? data.audit.map((a: any, i: number) => (
                  <div key={i} className="flex items-start gap-2.5 rounded-lg border border-lx-border px-3 py-2">
                    <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#3048B8]" />
                    <div className="text-[12px]"><b className="text-lx-navy">{a.action}</b> by {a.actor}{a.role ? ` (${a.role})` : ""}
                      {a.detail ? <span className="block text-[11px] text-slate-400">{a.detail}</span> : null}
                      <span className="block text-[10.5px] text-slate-400">{String(a.created_at || "").slice(0, 16)}</span></div>
                  </div>
                )) : <EmptyState title="No audit entries yet" description="Every create, print and decision on this record lands here, hash-chained." />}
              </div>
            ),
          },
        ]} />
      {cfg.cancel && (
        <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title={cfg.cancel.label}>
          <div className="space-y-3">
            <Banner tone="amber">Financial and compliance records are never deleted. Cancelling records the reason on the audit trail.</Banner>
            <Field label="Reason (mandatory)">
              <textarea className={inputCls} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={cfg.cancel?.reasonHint || "e.g. Entered in error — re-raising correctly"} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCancelOpen(false)}>Keep record</Button>
              <Button icon={Ban} disabled={!reason.trim()} onClick={doCancel}>Cancel with reason</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ============================ Reports tab (K5) ============================ */
export function ReportsTab({ module }: { module: string }) {
  const { data: list } = useApi<any>(`/api/suite/v2/${module}/reports`, []);
  const [key, setKey] = React.useState<string | null>(null);
  const { data: rep, loading, error } = useApi<any>(key ? `/api/suite/v2/${module}/reports/${key}` : null, [key]);
  const reports = list?.reports || [];
  React.useEffect(() => { if (!key && reports.length) setKey(reports[0].key); }, [list]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {reports.map((r: any) => (
          <button key={r.key} onClick={() => setKey(r.key)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${key === r.key ? "border-[#4169C9] bg-[#4169C9] text-white" : "border-[#D8E0EF] bg-white text-slate-600 hover:border-[#4169C9]/50 hover:text-[#4169C9]"}`}>
            <ClipboardList className="h-3.5 w-3.5" />{r.title}
          </button>
        ))}
      </div>
      {key && (
        <Panel
          title={rep?.title || "Report"}
          subtitle={rep?.subtitle}
          actions={<Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/suite/v2/${module}/reports/${key}/print`, `${rep?.title || "Report"} — Print`)}>Print / PDF</Button>}>
          {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#D8E0EF] text-left text-[10.5px] uppercase tracking-wide text-slate-400">
                    {(rep?.columns || []).map((c: string, i: number) => <th key={c} className={`px-3 py-2 ${i > 0 ? "text-right" : ""}`}>{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {(rep?.rows || []).map((row: any[], i: number) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0">
                      {row.map((cell, j) => <td key={j} className={`px-3 py-2 ${j > 0 ? "text-right tabular-nums text-slate-600" : "font-medium text-lx-navy"}`}>{String(cell ?? "—")}</td>)}
                    </tr>
                  ))}
                  {rep?.totals && (
                    <tr className="border-t-2 border-lx-navy font-bold">
                      {rep.totals.map((cell: any, j: number) => <td key={j} className={`px-3 py-2 ${j > 0 ? "text-right tabular-nums" : ""} text-lx-navy`}>{String(cell ?? "")}</td>)}
                    </tr>
                  )}
                  {(!rep?.rows || !rep.rows.length) && !rep?.totals && (
                    <tr><td colSpan={(rep?.columns || []).length} className="px-3 py-8 text-center text-slate-400">No data for this report yet</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-[11px] text-slate-400">Generated {rep?.generated_at ? String(rep.generated_at).slice(0, 16) : "—"} · totals reconcile with the module screen — both read the same tables.</p>
        </Panel>
      )}
    </div>
  );
}

/* ============================ Audit tab (K6) ============================ */
export function AuditTab({ module }: { module: string }) {
  const { data, loading, error } = useApi<any>(`/api/suite/v2/${module}/audit`, []);
  const rows = data?.rows || [];
  return (
    <Panel title="Audit stream" subtitle="Hash-chained — every action in this module, newest first">
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} /> : rows.length ? (
        <div className="space-y-2">
          {rows.map((a: any, i: number) => (
            <div key={i} className="flex items-start gap-2.5 rounded-lg border border-lx-border px-3 py-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#3048B8]" />
              <div className="min-w-0 flex-1 text-[12px]">
                <div className="flex flex-wrap items-center gap-x-2">
                  <b className="text-lx-navy">{String(a.action).replace(/_/g, " ")}</b>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500">{a.actor}{a.role ? ` (${a.role})` : ""}</span>
                  <span className="ml-auto shrink-0 text-[10.5px] text-slate-400">{String(a.created_at || "").slice(0, 16)}</span>
                </div>
                {a.detail ? <span className="block truncate text-[11px] text-slate-400">{a.detail}</span> : null}
              </div>
            </div>
          ))}
        </div>
      ) : <EmptyState title="No audit entries yet" description="Creates, prints, approvals and decisions in this module appear here automatically." />}
    </Panel>
  );
}

/* ============================ Documentation Pack tab (K9 / G4) ============================ */
export function DocsTab({ module }: { module: string }) {
  const { data, loading, error } = useApi<any>(`/api/suite/v2/${module}/docs`, []);
  const d = data;
  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Living documentation">
        This pack is generated from live configuration — when settings change, the pack regenerates, so documentation never goes stale.
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/suite/v2/${module}/docs/print`, `${d?.name || "Module"} — Documentation Pack`)}>Print pack (PDF)</Button>
          <span className="self-center text-[11px] text-slate-400">{d?.version}</span>
        </div>
      </Banner>
      {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Purpose and scope"><p className="text-[12.5px] leading-relaxed text-lx-ink">{d?.purpose}</p></Panel>
          <Panel title="Process flow">
            <ol className="space-y-1.5 text-[12.5px] text-lx-ink">
              {(d?.process || []).map((s: string, i: number) => (
                <li key={i} className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[10.5px] font-bold text-[#3048B8]">{i + 1}</span>{s}</li>
              ))}
            </ol>
          </Panel>
          <Panel title="Roles and responsibilities">
            <DataTable dense rows={d?.roles || []} columns={[{ key: "0", label: "Role", render: (r: any) => <b className="text-lx-navy">{r[0]}</b> }, { key: "1", label: "Responsibility" }]} />
          </Panel>
          <Panel title="Accounting events (posting engine)">
            <ul className="space-y-1 text-[12.5px] text-lx-ink">
              {(d?.events || []).map((e: string, i: number) => <li key={i} className="flex items-start gap-2"><ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4169C9]" />{e}</li>)}
            </ul>
          </Panel>
          <Panel title="Field dictionary (key fields)">
            <DataTable dense rows={d?.fields || []} columns={[
              { key: "0", label: "Field", render: (r: any) => <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{r[0]}</span> },
              { key: "1", label: "Type" }, { key: "2", label: "Required", render: (r: any) => r[2] === "yes" ? "Yes" : "No" }, { key: "3", label: "Owner" },
            ]} />
          </Panel>
          <Panel title="Reports in this module">
            <ul className="space-y-1 text-[12.5px] text-lx-ink">
              {(d?.reports || []).map((e: string, i: number) => <li key={i} className="flex items-start gap-2"><FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4169C9]" />{e}</li>)}
            </ul>
          </Panel>
          <Panel title="SOP steps" className="lg:col-span-2">
            <ol className="grid gap-1.5 text-[12.5px] text-lx-ink sm:grid-cols-2">
              {(d?.sop || []).map((s: string, i: number) => (
                <li key={i} className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[10.5px] font-bold text-[#3048B8]">{i + 1}</span>{s}</li>
              ))}
            </ol>
          </Panel>
          <Panel title="Module Standard Kit" className="lg:col-span-2">
            <div className="grid gap-1.5 sm:grid-cols-2">
              {(d?.standard_kit || []).map((k: any) => (
                <div key={k[0]} className="flex items-start gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lx-positive" />
                  <span><b className="text-lx-navy">{k[0]}</b> — {k[1]}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}

/* ============================ small shared pieces ============================ */
export function KpisRow({ kpis }: { kpis: { label: string; value: React.ReactNode; sub?: string; tone?: "blue" | "green" | "orange" | "red" | "purple" | "navy"; icon?: React.ReactNode }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {kpis.map((k) => <KpiCard key={k.label} label={k.label} value={k.value} sub={k.sub} tone={k.tone} icon={k.icon} />)}
    </div>
  );
}
export function LinkedNo({ no }: { no: any }) {
  return no ? <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{no}</span> : <span className="text-slate-400">—</span>;
}
