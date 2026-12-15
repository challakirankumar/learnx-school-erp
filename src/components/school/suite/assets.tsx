"use client";
import { CUR } from "@/lib/school/locale";
// M3 Assets & Maintenance (Volume 2 §13) — asset register with QR tags,
// depreciation runs (draft → post through the posting engine), Scan-to-Report
// tickets, disposal with approval, and reports. Wow: Scan to Report.
import * as React from "react";
import { Wrench, Plus, QrCode, Play, Calculator, Trash2, ScanLine, Printer, ClipboardCheck } from "lucide-react";
import { printFromUrl } from "@/lib/school/print";
import { api } from "@/lib/school/api";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState, DataTable,
} from "./kit";

export function AssetsModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Assets & Maintenance" icon={Wrench}
      description="Know what the school owns, where it is, what it costs to keep — and fix issues fast with Scan-to-Report QR tickets."
      tabs={[
        { key: "overview", label: "Overview" }, { key: "register", label: "Asset Register" }, { key: "depreciation", label: "Depreciation" },
        { key: "tickets", label: "Service Tickets" }, { key: "verification", label: "Verification" }, { key: "scan", label: "Scan to Report" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <AssetsOverview />}
      {tab === "register" && <AssetRegisterTab />}
      {tab === "depreciation" && <DepreciationTab />}
      {tab === "tickets" && <TicketsRegister />}
      {tab === "verification" && <VerificationTab />}
      {tab === "scan" && <ScanToReport />}
      {tab === "reports" && <ReportsTab module="assets" />}
      {tab === "audit" && <AuditTab module="assets" />}
      {tab === "docs" && <DocsTab module="assets" />}
    </ModuleShell>
  );
}

function AssetsOverview() {
  const { data, loading } = useApi<any>("/api/suite/v2/assets/overview", []);
  const k = data?.kpis;
  if (loading) return <LoadingSkeleton rows={5} />;
  const last = data?.last_depreciation;
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Active assets", value: k?.active_assets ?? "—", icon: <Wrench className="h-5 w-5" /> },
        { label: "Gross block", value: INR(k?.gross_block), tone: "navy", sub: "Capitalised cost of active assets" },
        { label: "Open tickets", value: k?.open_tickets ?? 0, tone: (k?.open_tickets || 0) > 0 ? "orange" : "green" },
        { label: "Overdue SLA", value: k?.overdue_sla ?? 0, tone: (k?.overdue_sla || 0) > 0 ? "red" : "green", sub: "Beyond the 2-day SLA" },
      ]} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Last depreciation run" subtitle="One journal for the whole register, from category rules">
          {last ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div><b className="text-lx-navy">{last.run_no}</b><span className="ml-2 text-[11.5px] text-slate-400">period {last.period} · by {last.run_by}</span></div>
                <StatusChip status={last.status === "posted" ? "Posted" : "Draft"} />
              </div>
              <div className="rounded-xl border border-lx-border bg-[#F8FAFE] px-4 py-3 text-center">
                <div className="text-[10px] font-bold uppercase text-slate-400">Monthly depreciation posted</div>
                <div className="text-[22px] font-bold text-lx-navy">{INR(last.total)}</div>
                <div className="text-[11px] text-slate-400">{(last.lines || []).length} assets · voucher {last.voucher_no || "—"}</div>
              </div>
            </div>
          ) : <EmptyState title="No depreciation run yet" description="Run depreciation from the Depreciation tab — draft, review, then post." />}
        </Panel>
        <Panel title={<span className="flex items-center gap-2"><ScanLine className="h-4 w-4 text-[#7456C7]" /> Scan to Report</span>} subtitle="Staff scan an asset's QR — the ticket opens with asset and location prefilled">
          <p className="text-[12.5px] leading-relaxed text-lx-ink">{data?.scan_note}</p>
          <p className="mt-2 text-[11.5px] text-slate-400">Try it: open the Scan to Report tab and use any asset's QR token (shown in the register preview).</p>
        </Panel>
      </div>
    </div>
  );
}

function AssetRegisterTab() {
  const [open, setOpen] = React.useState(false);
  const { data: catData } = useApi<any>("/api/suite/v2/assets/categories", []);
  void catData;
  const [nonce, setNonce] = React.useState(0);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "assets/register",
        searchPlaceholder: "Search tag, name, custodian, location…",
        filters: [{ key: "status", label: "statuses", options: [{ value: "active", label: "Active" }, { value: "disposed", label: "Disposed" }] }],
        columns: [
          { key: "tag_no", label: "Tag", render: r => <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{r.tag_no}</span> },
          { key: "name", label: "Asset" },
          { key: "category", label: "Category", render: r => <Chip>{r.category}</Chip> },
          { key: "purchased_on", label: "Purchased", render: r => dmy(r.purchased_on) },
          { key: "cost", label: "Cost", render: r => <b className="tabular-nums text-lx-navy">{INR(r.cost)}</b> },
          { key: "custodian", label: "Custodian" },
          { key: "location", label: "Location" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "active" ? "Active" : "Disposed"} /> },
        ],
        rowTitle: r => `${r.tag_no} — ${r.name}`,
        rowChips: r => <><Chip>{r.category}</Chip><StatusChip status={r.status === "active" ? "Active" : "Disposed"} /></>,
        summaryFields: r => [
          ["Tag", r.tag_no], ["Asset", r.name], ["Category", r.category], ["Purchased", dmy(r.purchased_on)],
          ["Cost", INR(r.cost)], ["Monthly depn", r.monthly_depreciation ? INR(r.monthly_depreciation) : "—"],
          ["Custodian", r.custodian], ["Location", r.location], ["Warranty till", dmy(r.warranty_end)],
        ],
        detailTabs: r => [
          {
            key: "qr", label: "QR & tickets", content: (
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-xl border border-lx-border p-3">
                  <QrCode className="h-10 w-10 text-[#3048B8]" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Asset QR token</div>
                    <div className="font-mono text-[12px] font-semibold text-lx-navy">{r.qr_token}</div>
                    <div className="text-[11px] text-slate-400">Scanning opens this asset with a Raise-ticket button — location prefilled.</div>
                  </div>
                </div>
                <Panel title="Service tickets">
                  {(r.tickets || []).length ? (
                    <div className="space-y-1.5">{r.tickets.map((t: any) => (
                      <div key={t.id} className="flex items-center justify-between gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                        <span className="min-w-0 truncate"><b className="text-lx-navy">{t.ticket_no}</b> · {t.issue}</span>
                        <StatusChip status={t.status === "resolved" ? "Resolved" : t.status === "open" ? "Open" : "Assigned"} />
                      </div>))}</div>
                  ) : <p className="text-[12px] text-slate-400">No tickets for this asset.</p>}
                </Panel>
              </div>
            ),
          },
        ],
        extraActions: (r, reload) => r.status === "active" ? (
          <button title="Request disposal (needs approval)" aria-label="Request disposal"
            onClick={async (e) => {
              e.stopPropagation();
              if (!window.confirm(`Request disposal of ${r.tag_no} — ${r.name}? This goes to the approvals inbox.`)) return;
              try { const out = await api(`/api/suite/v2/assets/${r.id}/dispose`, { method: "POST" }); toastS(out.note || "Disposal requested"); reload(); }
              catch (err: any) { toastS(err.message || "Failed"); }
            }}
            className="rounded-lg border border-lx-border p-1.5 text-slate-400 transition-colors hover:border-red-300 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
        ) : null,
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Add asset</Button>,
      }} />
      <AssetCreateModal open={open} onClose={() => setOpen(false)} onDone={() => setNonce(n => n + 1)} />
    </>
  );
}

function AssetCreateModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { data: catData } = useApi<any>(open ? "/api/suite/v2/assets/categories" : null, [open]);
  const cats = catData?.rows || [];
  const [f, setF] = React.useState({ name: "", category_id: "", purchased_on: new Date().toISOString().slice(0, 10), cost: "", custodian: "", location: "", warranty_end: "" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/assets/register", {
        method: "POST", body: JSON.stringify({
          name: f.name, category_id: Number(f.category_id), cost: Number(f.cost),
          purchased_on: f.purchased_on, custodian: f.custodian || undefined, location: f.location || undefined, warranty_end: f.warranty_end || undefined,
        }),
      });
      toastS(`Asset ${r.tag_no} capitalised${r.voucher_no ? ` — voucher ${r.voucher_no}` : ""}`);
      onClose(); onDone();
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add asset">
      <Banner tone="blue">Assets above the capitalisation threshold ({CUR()}5,000) are capitalised to Fixed Assets with a QR tag; the posting engine creates the ledger entry.</Banner>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Asset name" required><input className={inputCls} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="e.g. Physics lab apparatus set" /></Field>
        <Field label="Category" required>
          <Select value={f.category_id} onChange={v => setF({ ...f, category_id: v })} placeholder="Select category"
            options={cats.map((c: any) => ({ value: String(c.id), label: `${c.name} (${c.life_years} yrs)` }))} />
        </Field>
        <Field label="Purchased on" required><input type="date" className={inputCls} value={f.purchased_on} onChange={e => setF({ ...f, purchased_on: e.target.value })} /></Field>
        <Field label={`Cost (${CUR()})`} required><input className={inputCls} value={f.cost} onChange={e => setF({ ...f, cost: e.target.value })} placeholder="e.g. 386000" /></Field>
        <Field label="Custodian"><input className={inputCls} value={f.custodian} onChange={e => setF({ ...f, custodian: e.target.value })} placeholder="e.g. Science Dept" /></Field>
        <Field label="Location"><input className={inputCls} value={f.location} onChange={e => setF({ ...f, location: e.target.value })} placeholder="e.g. Physics Lab" /></Field>
        <Field label="Warranty till"><input type="date" className={inputCls} value={f.warranty_end} onChange={e => setF({ ...f, warranty_end: e.target.value })} /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={Plus} loading={busy} disabled={!f.name || !f.category_id || !f.cost} onClick={submit}>Capitalise asset</Button>
      </div>
    </Modal>
  );
}

function DepreciationTab() {
  const { data, loading, reload } = useApi<any>("/api/suite/v2/assets/depreciation/draft", []);
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/assets/depreciation/run", { method: "POST", body: JSON.stringify({}) });
      toastS(`Depreciation ${r.run_no} ${r.status} — ${INR(r.total)}${r.voucher_no ? ` · voucher ${r.voucher_no}` : ""}`);
      reload();
    } catch (e: any) { toastS(e.message || "Run failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Panel title="Depreciation draft" subtitle="Straight-line by category, from the live register"
        actions={<Button size="sm" icon={Play} loading={busy} onClick={run}>Run & post depreciation</Button>}>
        {loading ? <LoadingSkeleton rows={6} /> : (
          <DataTable dense rows={data?.lines || []} columns={[
            { key: "tag_no", label: "Tag", render: (r: any) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.tag_no}</span> },
            { key: "name", label: "Asset" },
            { key: "category", label: "Category", render: (r: any) => <Chip>{r.category}</Chip> },
            { key: "monthly", label: "Monthly depn", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.monthly)}</b> },
          ]} />)}
        <div className="mt-3 flex items-center justify-between rounded-xl bg-[#F8FAFE] px-4 py-3">
          <span className="text-[12.5px] font-semibold text-slate-600">Total monthly depreciation — {(data?.lines || []).length} assets</span>
          <span className="text-[20px] font-bold text-lx-navy">{INR(data?.total)}</span>
        </div>
      </Panel>
      <Banner tone="blue" title="One journal, always balanced">Posting creates a single journal (Dr Depreciation, Cr Accumulated Depreciation) through the posting engine — idempotent per run, visible in the Accounting ledger.</Banner>
    </div>
  );
}

function TicketsRegister() {
  const [open, setOpen] = React.useState(false);
  const [assets, setAssets] = React.useState<any[]>([]);
  React.useEffect(() => { api<any>("/api/suite/v2/assets/register?limit=100").then(r => setAssets(r.rows || [])).catch(() => { }); }, []);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "assets/tickets",
        searchPlaceholder: "Search ticket, asset, issue, raiser…",
        filters: [
          { key: "status", label: "statuses", options: [{ value: "open", label: "Open" }, { value: "assigned", label: "Assigned" }, { value: "resolved", label: "Resolved" }] },
          { key: "priority", label: "priorities", options: [{ value: "high", label: "High" }, { value: "normal", label: "Normal" }, { value: "low", label: "Low" }] },
        ],
        columns: [
          { key: "ticket_no", label: "Ticket", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.ticket_no}</span> },
          { key: "asset", label: "Asset" },
          { key: "issue", label: "Issue" },
          { key: "raised_by", label: "Raised by" },
          { key: "priority", label: "Priority", render: r => <Chip status={r.priority === "high" ? "overdue" : r.priority === "low" ? "stable" : "watch"}>{r.priority}</Chip> },
          { key: "sla_due", label: "SLA due", render: r => r.sla_due ? dmy(String(r.sla_due).slice(0, 10)) : "—" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "resolved" ? "Resolved" : r.status === "open" ? "Open" : "Assigned"} /> },
        ],
        rowTitle: r => r.ticket_no,
        rowChips: r => <><Chip status={r.priority === "high" ? "overdue" : "watch"}>{r.priority}</Chip><StatusChip status={r.status === "resolved" ? "Resolved" : r.status === "open" ? "Open" : "Assigned"} /></>,
        summaryFields: r => [["Ticket", r.ticket_no], ["Asset", r.asset], ["Location", r.asset_location || "—"], ["Issue", r.issue], ["Raised by", r.raised_by], ["Priority", r.priority], ["Assigned to", r.assigned_to || "—"], ["Cost", r.cost ? INR(r.cost) : "—"], ["Status", r.status]],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Raise ticket</Button>,
      }} />
      <TicketCreateModal open={open} onClose={() => setOpen(false)} assets={assets} />
    </>
  );
}

function TicketCreateModal({ open, onClose, assets }: { open: boolean; onClose: () => void; assets: any[] }) {
  const [f, setF] = React.useState({ asset_id: "", issue: "", priority: "normal", raised_by: "" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/assets/tickets", { method: "POST", body: JSON.stringify({ ...f, asset_id: Number(f.asset_id) }) });
      toastS(`Ticket ${r.ticket_no} raised${r.scan_prefill ? " — " + r.scan_prefill : ""}`);
      onClose(); setF({ asset_id: "", issue: "", priority: "normal", raised_by: "" });
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Raise service ticket">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Asset" required>
          <Select value={f.asset_id} onChange={v => setF({ ...f, asset_id: v })} placeholder="Select asset"
            options={assets.map(a => ({ value: String(a.id), label: `${a.tag_no} — ${a.name}` }))} />
        </Field>
        <Field label="Priority">
          <Select value={f.priority} onChange={v => setF({ ...f, priority: v })} options={[
            { value: "high", label: "High" }, { value: "normal", label: "Normal" }, { value: "low", label: "Low" }]} />
        </Field>
        <Field label="Issue" required className="sm:col-span-2"><input className={inputCls} value={f.issue} onChange={e => setF({ ...f, issue: e.target.value })} placeholder="e.g. Projector HDMI port loose" /></Field>
        <Field label="Raised by"><input className={inputCls} value={f.raised_by} onChange={e => setF({ ...f, raised_by: e.target.value })} placeholder="Your name" /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={Wrench} loading={busy} disabled={!f.asset_id || !f.issue} onClick={submit}>Raise ticket</Button>
      </div>
    </Modal>
  );
}

function ScanToReport() {
  const [token, setToken] = React.useState("");
  const [result, setResult] = React.useState<any>(null);
  const [error, setError] = React.useState("");
  const [issue, setIssue] = React.useState("");
  const lookup = async (t: string) => {
    setError(""); setResult(null);
    if (!t.trim()) return;
    try { const r = await api(`/api/suite/v2/assets/scan/${t.trim()}`); setResult(r.asset); }
    catch (e: any) { setError(e.message || "Unknown QR"); }
  };
  const raise = async () => {
    try {
      const r = await api("/api/suite/v2/assets/tickets", { method: "POST", body: JSON.stringify({ asset_id: result.id, issue, priority: "normal", raised_by: "Scan to Report" }) });
      toastS(`Ticket ${r.ticket_no} raised — asset and location were prefilled from the QR.`);
      setIssue(""); setResult(null);
    } catch (e: any) { toastS(e.message || "Failed"); }
  };
  const { data: sample } = useApi<any>("/api/suite/v2/assets/register?limit=3", []);
  return (
    <div className="space-y-4">
      <Panel title={<span className="flex items-center gap-2"><ScanLine className="h-4 w-4 text-[#7456C7]" /> Scan to Report</span>}
        subtitle="Scan the asset QR (or paste its token) — the ticket opens with the asset and location prefilled">
        <div className="flex max-w-xl gap-2">
          <input className={inputCls} value={token} onChange={e => setToken(e.target.value)} placeholder="Paste a QR token, e.g. 3f9c2a7b…" onKeyDown={e => { if (e.key === "Enter") lookup(token); }} />
          <Button icon={QrCode} onClick={() => lookup(token)}>Look up</Button>
        </div>
        {sample?.rows?.[0] && <p className="mt-2 text-[11.5px] text-slate-400">Demo token for {sample.rows[0].name}: <button className="font-mono font-semibold text-[#4169C9] hover:underline" onClick={() => { setToken(sample.rows[0].qr_token); lookup(sample.rows[0].qr_token); }}>{sample.rows[0].qr_token}</button></p>}
        {error && <Banner tone="warn" title="Not found">{error}</Banner>}
        {result && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-[#D8E0EF] bg-[#F8FAFE] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{result.tag_no}</span>
                <b className="text-[13.5px] text-lx-navy">{result.name}</b>
                <Chip>{result.category_id ? "Category " + result.category_id : ""}</Chip>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-2 text-[12px] text-slate-500 sm:grid-cols-4">
                <span>📍 {result.location || "—"}</span><span>👤 {result.custodian || "—"}</span>
                <span>💼 {INR(result.cost)}</span><span>🛡️ warranty till {dmy(result.warranty_end)}</span>
              </div>
            </div>
            <Field label="What is the issue?" required>
              <input className={inputCls} value={issue} onChange={e => setIssue(e.target.value)} placeholder="e.g. Door hinge squeaking loudly" />
            </Field>
            <Button icon={Wrench} disabled={!issue.trim()} onClick={raise}>Raise ticket with this asset</Button>
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ==== §13 M3 / V09 addition: Physical verification drive ====
   Snapshot the register → sight each asset (found / not found / moved) → close with
   the variance. Missing assets go to the approvals inbox for review — the register
   itself is never edited to match a count, and nothing is deleted. */
function VerificationTab() {
  const [nonce, setNonce] = React.useState(0);
  const { data, loading } = useApi<any>(`/api/suite/v2/assets/verification?limit=25&nonce=${nonce}`, [nonce]);
  const [openId, setOpenId] = React.useState<number | null>(null);
  const rows = data?.rows || [];
  const openDrive = rows.find((d: any) => d.id === openId && d.status === "open");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#D8E0EF] bg-white p-3">
        <p className="text-[12px] text-slate-500">Annual or event-driven physical verification — sight each asset against the register, close with the variance, print the signed report for the audit file.</p>
        <div className="ml-auto">
          <Button size="sm" icon={Plus} onClick={async () => {
            try { const r = await api("/api/suite/v2/assets/verification", { method: "POST", body: JSON.stringify({}) }); toastS(`Drive ${r.drive_no || ""} started — ${r.lines || 0} assets to sight`); setNonce(n => n + 1); }
            catch (e: any) { toastS(e.message || "Could not start"); }
          }}>Start verification drive</Button>
        </div>
      </div>
      {loading && !data ? <LoadingSkeleton rows={4} /> : rows.length === 0 ? <EmptyState title="No verification drives yet" description="Start a drive to snapshot the asset register for counting." /> : (
        <div className="space-y-2">
          {rows.map((d: any) => (
            <div key={d.id} className="rounded-xl border border-[#D8E0EF] bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] font-bold text-lx-navy">{d.drive_no}</span>
                <Chip>{dmy(d.drive_date)}</Chip>
                <Chip>{d.scope}</Chip>
                <StatusChip status={d.status === "open" ? "Open" : "Closed"} />
                {d.status === "closed" ? <Chip status={d.missing_count > 0 ? "overdue" : "paid"}>{d.found_count} found · {d.missing_count} missing · {d.moved_count} moved</Chip> : null}
                <div className="ml-auto flex gap-2">
                  {d.status === "open" ? <Button size="sm" variant="outline" onClick={() => setOpenId(d.id)}>Sight assets</Button> : null}
                  <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl("/api/suite/v2/assets/verification/print", `Verification ${d.drive_no} — Report`)}>Report</Button>
                </div>
              </div>
              {d.notes ? <p className="mt-1.5 text-[11.5px] text-slate-500">{d.notes}</p> : null}
            </div>
          ))}
        </div>
      )}
      {openDrive ? <VerificationSightPanel driveId={openDrive.id} driveNo={openDrive.drive_no} onDone={() => { setOpenId(null); setNonce(n => n + 1); }} /> : null}
    </div>
  );
}

function VerificationSightPanel({ driveId, driveNo, onDone }: { driveId: number; driveNo: string; onDone: () => void }) {
  const { data } = useApi<any>(`/api/suite/v2/assets/verification/${driveId}`, []);
  const [sightings, setSightings] = React.useState<Record<number, "found" | "missing">>({});
  const [moves, setMoves] = React.useState<Record<number, string>>({});
  const [busy, setBusy] = React.useState(false);
  const lines = data?.row?.lines || [];
  const entered = lines.filter((l: any) => sightings[l.asset_id] != null).length;
  const submit = async () => {
    setBusy(true);
    try {
      for (const l of lines) {
        const s = sightings[l.asset_id];
        if (!s) continue;
        await api(`/api/suite/v2/assets/verification/${driveId}/record`, {
          method: "POST",
          body: JSON.stringify({ asset_id: l.asset_id, found: s === "found", seen_location: s === "found" ? (moves[l.asset_id] || undefined) : undefined }),
        });
      }
      const r = await api(`/api/suite/v2/assets/verification/${driveId}/close`, { method: "POST", body: JSON.stringify({}) });
      toastS(`Drive ${driveNo} closed — ${r.found} verified, ${r.missing} missing. ${r.note || ""}`);
      onDone();
    } catch (e: any) { toastS(e.message || "Could not close"); }
    finally { setBusy(false); }
  };
  return (
    <Panel title={`Sighting sheet — ${driveNo}`} subtitle={`${entered} of ${lines.length} assets sighted`}>
      <div className="max-h-96 overflow-y-auto">
        <table className="w-full text-[12px]">
          <thead className="sticky top-0 bg-white"><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Tag</th><th>Asset</th><th>Expected at</th><th>Sighted</th><th>Seen at (if moved)</th></tr></thead>
          <tbody>{lines.map((l: any) => {
            const s = sightings[l.asset_id];
            return (
              <tr key={l.asset_id} className="border-b border-slate-100 last:border-0">
                <td className="py-1.5 font-mono">{l.tag_no}</td><td className="font-medium text-lx-navy">{l.name}</td><td>{l.expected_location || "—"}</td>
                <td>
                  <div className="flex justify-end gap-1">
                    <button type="button" aria-label={`Mark ${l.name} found`} onClick={() => setSightings({ ...sightings, [l.asset_id]: "found" })}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${s === "found" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-lx-border bg-white text-slate-500 hover:bg-slate-50"}`}>Found</button>
                    <button type="button" aria-label={`Mark ${l.name} missing`} onClick={() => setSightings({ ...sightings, [l.asset_id]: "missing" })}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${s === "missing" ? "border-red-300 bg-red-50 text-red-700" : "border-lx-border bg-white text-slate-500 hover:bg-slate-50"}`}>Missing</button>
                  </div>
                </td>
                <td>
                  {s === "found" ? (
                    <input className="h-7 w-44 rounded-md border border-lx-border px-2 text-[12px]" value={moves[l.asset_id] || ""} placeholder={l.expected_location || "Location"}
                      onChange={(e) => setMoves({ ...moves, [l.asset_id]: e.target.value })} aria-label={`Seen location for ${l.name}`} />
                  ) : <span className="text-slate-300">—</span>}
                </td>
              </tr>);
          })}</tbody>
        </table>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>Finish later</Button>
        <Button size="sm" icon={ClipboardCheck} loading={busy} disabled={entered === 0} onClick={submit}>Record & close ({entered})</Button>
      </div>
    </Panel>
  );
}
