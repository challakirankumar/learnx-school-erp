"use client";
// M11 Master Data Manager (Volume 2 §13) — one trusted party master for the
// whole ERP: duplicate detection and merge (never delete), field ownership,
// change requests from portals, data quality rules and the Data Health Score.
import * as React from "react";
import { Database, Merge, GitPullRequestArrow, ShieldCheck } from "lucide-react";
import { api } from "@/lib/school/api";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState, DataTable,
} from "./kit";

export function MasterDataModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Master Data Manager" icon={Database}
      description="One trusted set of people, vendors and codes for the whole ERP — duplicate detection and merge, field ownership, change requests, and the Data Health Score."
      tabs={[
        { key: "overview", label: "Data Health" }, { key: "parties", label: "Party Master" },
        { key: "duplicates", label: "Duplicates" }, { key: "changes", label: "Change Requests" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <DataHealth />}
      {tab === "parties" && <PartiesRegister />}
      {tab === "duplicates" && <DuplicatesTab />}
      {tab === "changes" && <ChangeRequestsTab />}
      {tab === "reports" && <ReportsTab module="master-data" />}
      {tab === "audit" && <AuditTab module="master-data" />}
      {tab === "docs" && <DocsTab module="master-data" />}
    </ModuleShell>
  );
}

function DataHealth() {
  const { data, loading, reload } = useApi<any>("/api/suite/v2/master-data/overview", []);
  if (loading) return <LoadingSkeleton rows={5} />;
  const h = data?.data_health;
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Data health score", value: `${h?.score ?? "—"}/100`, tone: (h?.score || 0) >= 80 ? "green" : "orange", icon: <Database className="h-5 w-5" />, sub: "Feeds the Control Tower tile" },
        { label: "Open duplicates", value: h?.open_duplicates ?? 0, tone: (h?.open_duplicates || 0) > 0 ? "orange" : "green" },
        { label: "Data quality issues", value: h?.open_issues ?? 0, tone: "orange" },
        { label: "Parties missing mobile", value: h?.parties_missing_mobile ?? 0, tone: "navy" },
      ]} />
      <Panel title="Party master by type" subtitle="The only place a person or organisation is defined — roles are links, not copies">
        <div className="flex flex-wrap gap-2">
          {(data?.parties_by_type || []).map((t: any) => (
            <span key={t.party_type} className="inline-flex items-center gap-2 rounded-full border border-lx-border bg-white px-3.5 py-1.5 text-[12.5px]">
              <Chip>{t.party_type}</Chip><b className="text-lx-navy">{t.c}</b>
            </span>
          ))}
        </div>
      </Panel>
      <Panel title="Open data quality issues" subtitle="Detected from live rules — clear them at the source module">
        {(data?.quality_issues || []).length === 0 ? <EmptyState title="No open issues" /> : (
          <DataTable dense rows={data.quality_issues} columns={[
            { key: "rule", label: "Rule", render: (r: any) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.rule}</span> },
            { key: "severity", label: "Severity", render: (r: any) => <Chip status={r.severity === "high" ? "overdue" : "watch"}>{r.severity}</Chip> },
            { key: "detail", label: "Detail" },
            { key: "status", label: "Status", render: (r: any) => <StatusChip status="Open" /> },
          ]} />
        )}
      </Panel>
      <Banner tone="blue" title="Merge discipline">{data?.merge_note}</Banner>
      <div className="flex justify-end"><Button size="sm" variant="outline" onClick={reload}>Re-scan</Button></div>
    </div>
  );
}

function PartiesRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "master-data/parties",
      searchPlaceholder: "Search name, mobile, GSTIN…",
      filters: [{ key: "party_type", label: "types", options: [
        { value: "student", label: "Students" }, { value: "guardian", label: "Guardians" }, { value: "vendor", label: "Vendors" },
        { value: "driver", label: "Drivers" }, { value: "donor", label: "Donors" }, { value: "other", label: "Other" }] }],
      columns: [
        { key: "display_name", label: "Party" },
        { key: "party_type", label: "Type", render: r => <Chip>{r.party_type}</Chip> },
        { key: "mobile", label: "Mobile", render: r => r.mobile || <span className="text-orange-500">missing</span> },
        { key: "email", label: "Email", render: r => <span className="text-[11.5px] text-slate-500">{r.email || "—"}</span> },
        { key: "gstin", label: "GSTIN", render: r => r.gstin ? <span className="font-mono text-[11px]">{r.gstin}</span> : "—" },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status === "merged" ? "Merged away" : r.status === "active" ? "Active" : r.status} /> },
      ],
      rowTitle: r => r.display_name,
      rowChips: r => <><Chip>{r.party_type}</Chip><StatusChip status={r.status === "merged" ? "Merged away" : r.status === "active" ? "Active" : r.status} /></>,
      summaryFields: r => [
        ["Name", r.display_name], ["Type", r.party_type], ["Mobile", r.mobile || "—"], ["Email", r.email || "—"],
        ["GSTIN", r.gstin || "—"], ["PAN", r.profile?.pan || "—"], ["Address", r.address || "—"], ["Status", r.status],
      ],
      detailTabs: r => [
        {
          key: "links", label: "Roles & links", content: (
            <div className="space-y-2">
              {(r.links || []).length ? r.links.map((l: any) => (
                <div key={l.id} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                  <span><Chip>{l.link_type}</Chip> <span className="ml-2 text-lx-ink">{l.label || "—"}</span></span>
                  <span className="text-[10.5px] text-slate-400">{l.source_module}</span>
                </div>
              )) : <p className="text-[12px] text-slate-400">No role links — this party is a plain master record.</p>}
              <p className="text-[11.5px] text-slate-400">Roles (parent, teacher, driver, donor) are links on one party — never duplicate master rows.</p>
            </div>
          ),
        },
        {
          key: "vch", label: "Ledger activity", content: (
            <div className="space-y-2">
              {(r.vouchers || []).length ? (
                <table className="w-full text-[12px]">
                  <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Voucher</th><th>Date</th><th>Kind</th><th className="text-right">Amount</th></tr></thead>
                  <tbody>{r.vouchers.map((v: any) => (
                    <tr key={v.id} className="border-b border-slate-100 last:border-0">
                      <td className="py-1.5 font-mono text-[11px] font-semibold text-[#4169C9]">{v.voucher_no}</td>
                      <td>{dmy(v.date)}</td><td><Chip>{v.kind}</Chip></td>
                      <td className="text-right font-semibold tabular-nums text-lx-navy">{INR(v.amount)}</td>
                    </tr>))}</tbody>
                </table>
              ) : <p className="text-[12px] text-slate-400">No vouchers yet for this party.</p>}
            </div>
          ),
        },
      ],
    }} />
  );
}

function DuplicatesTab() {
  const { data, loading, reload } = useApi<any>("/api/suite/v2/master-data/overview", []);
  const [busy, setBusy] = React.useState<number | null>(null);
  const decide = async (id: number, action: "merge" | "ignore") => {
    if (action === "merge" && !window.confirm("Merge these parties? The older party survives; every link and voucher re-points to it. Nothing is deleted.")) return;
    setBusy(id);
    try {
      const r = await api(`/api/suite/v2/master-data/duplicates/${id}/decide`, { method: "POST", body: JSON.stringify({ action }) });
      toastS(action === "merge" ? `Merged — kept ${r.merged.kept}; ${r.merged.merged_away} is now marked merged-away` : "Candidate ignored");
      reload();
    } catch (e: any) { toastS(e.message || "Failed"); }
    finally { setBusy(null); }
  };
  if (loading) return <LoadingSkeleton rows={4} />;
  const dups = (data?.duplicates || []).filter((d: any) => d.status === "open");
  return (
    <div className="space-y-4">
      <Banner tone="warn" title="Merge keeps financial history intact">{data?.merge_note}</Banner>
      {dups.length === 0 ? <Panel title="Duplicate candidates"><EmptyState title="No open duplicates" description="Detection runs on name similarity, mobile and address patterns." /></Panel> : (
        <div className="space-y-3">
          {dups.map((d: any) => (
            <Panel key={d.id} title={<span className="flex items-center gap-2"><Merge className="h-4 w-4 text-[#4169C9]" /> {d.name_a} ↔ {d.name_b} <Chip status="watch">{Math.round(d.score)}% match</Chip></span>}
              subtitle={`Reason: ${d.reason || "pattern match"}`}
              actions={
                <span className="flex gap-2">
                  <Button size="sm" variant="outline" loading={busy === d.id} onClick={() => decide(d.id, "ignore")}>Not a duplicate</Button>
                  <Button size="sm" icon={Merge} loading={busy === d.id} onClick={() => decide(d.id, "merge")}>Merge</Button>
                </span>
              }>
              <p className="text-[12px] text-slate-500">Merging keeps the older party (<b className="text-lx-navy">{d.name_a}</b>) and re-points party links, vouchers, donations, POs, GRNs and bills from <b className="text-lx-navy">{d.name_b}</b>. The merged-away party stays in the register with status "merged" — nothing is deleted.</p>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

function ChangeRequestsTab() {
  const { data, loading, reload } = useApi<any>("/api/suite/v2/master-data/overview", []);
  const [busy, setBusy] = React.useState<number | null>(null);
  const decide = async (id: number, action: "apply" | "reject") => {
    setBusy(id);
    try {
      await api(`/api/suite/v2/master-data/change-requests/${id}/decide`, { method: "POST", body: JSON.stringify({ action }) });
      toastS(action === "apply" ? "Change applied to the party master" : "Change request rejected (recorded)");
      reload();
    } catch (e: any) { toastS(e.message || "Failed"); }
    finally { setBusy(null); }
  };
  if (loading) return <LoadingSkeleton rows={4} />;
  const rows = data?.change_requests || [];
  return (
    <Panel title="Change requests" subtitle="Raised from portals ('Report incorrect details') or bulk updates — decided here, with history">
      {rows.length === 0 ? <EmptyState title="No change requests" /> : (
        <DataTable rows={rows} columns={[
          { key: "party_name", label: "Party" },
          { key: "field", label: "Field", render: (r: any) => <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{r.field}</span> },
          { key: "old_value", label: "Current", render: (r: any) => <span className="text-slate-500">{r.old_value || "—"}</span> },
          { key: "new_value", label: "Requested", render: (r: any) => <b className="text-lx-navy">{r.new_value}</b> },
          { key: "requested_by", label: "By" },
          { key: "source", label: "Source", render: (r: any) => <span className="text-[11.5px] text-slate-500">{r.source}</span> },
          { key: "status", label: "Status", render: (r: any) => <StatusChip status={r.status} /> },
          {
            key: "act", label: "", className: "text-right", render: (r: any) => r.status === "pending" ? (
              <span className="flex justify-end gap-1.5">
                <Button size="sm" variant="outline" loading={busy === r.id} onClick={() => decide(r.id, "reject")}>Reject</Button>
                <Button size="sm" icon={GitPullRequestArrow} loading={busy === r.id} onClick={() => decide(r.id, "apply")}>Apply</Button>
              </span>
            ) : null,
          },
        ]} />
      )}
    </Panel>
  );
}
