"use client";
import { CUR } from "@/lib/school/locale";
// M4 Donations & Alumni (Volume 2 §13) — donor 360 (parties), campaigns,
// restricted funds with utilisation certificates, pledges with reminders,
// alumni directory and the auto-drafted Impact Report (human-edited before sending).
import * as React from "react";
import { HeartHandshake, Plus, Sparkles, Printer, FileCheck2 } from "lucide-react";
import { api } from "@/lib/school/api";
import { printFromUrl } from "@/lib/school/print";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState,
} from "./kit";

export function DonationsModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Donations & Alumni" icon={HeartHandshake}
      description="Donors, pledges, campaigns and restricted funds with proper receipts, utilisation certificates and auto-drafted Impact Reports."
      tabs={[
        { key: "overview", label: "Overview" }, { key: "entries", label: "Donations" }, { key: "utilisations", label: "Fund Utilisation" },
        { key: "pledges", label: "Pledges" }, { key: "campaigns", label: "Campaigns" }, { key: "alumni", label: "Alumni" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <DonationsOverview />}
      {tab === "entries" && <EntriesRegister />}
      {tab === "utilisations" && <UtilisationsRegister />}
      {tab === "pledges" && <PledgesRegister />}
      {tab === "campaigns" && <CampaignsTab />}
      {tab === "alumni" && <AlumniRegister />}
      {tab === "reports" && <ReportsTab module="donations" />}
      {tab === "audit" && <AuditTab module="donations" />}
      {tab === "docs" && <DocsTab module="donations" />}
    </ModuleShell>
  );
}

function DonationsOverview() {
  const { data, loading } = useApi<any>("/api/suite/v2/donations/overview", []);
  const k = data?.kpis;
  if (loading) return <LoadingSkeleton rows={5} />;
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Total received (FY)", value: INR(k?.total), tone: "green", icon: <HeartHandshake className="h-5 w-5" /> },
        { label: "Donors", value: k?.donors ?? "—", sub: "Distinct donors" },
        { label: "Restricted funds", value: INR(k?.restricted), tone: "purple", sub: "Held in 3200 until utilised" },
        { label: "Open pledges", value: INR(k?.pledges_open), tone: "orange", sub: "With reminder schedule" },
      ]} />
      <Panel title="Funds" subtitle="Received vs utilised vs available — restricted funds release only through approval">
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead><tr className="border-b border-[#D8E0EF] text-left text-[10.5px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-2">Fund</th><th className="px-3 py-2">Type</th><th className="px-3 py-2 text-right">Received</th><th className="px-3 py-2 text-right">Utilised</th><th className="px-3 py-2 text-right">Available</th>
            </tr></thead>
            <tbody>
              {(data?.funds || []).map((f: any) => (
                <tr key={f.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2 font-medium text-lx-navy">{f.name}</td>
                  <td className="px-3 py-2">{f.restricted ? <Chip status="proposal">Restricted</Chip> : <Chip>Unrestricted</Chip>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{INR(f.received)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{INR(f.utilised)}</td>
                  <td className="px-3 py-2 text-right font-bold tabular-nums text-lx-navy">{INR(f.available)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function EntriesRegister() {
  const [open, setOpen] = React.useState(false);
  const [impact, setImpact] = React.useState<any>(null);
  const [donors, setDonors] = React.useState<any[]>([]);
  const [funds, setFunds] = React.useState<any[]>([]);
  React.useEffect(() => {
    api<any>("/api/suite/v2/master-data/parties?party_type=donor&limit=50").then(r => setDonors(r.rows || [])).catch(() => { });
    api<any>("/api/suite/v2/donations/overview").then(r => setFunds(r.funds || [])).catch(() => { });
  }, []);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "donations/entries",
        searchPlaceholder: "Search receipt no, donor, purpose…",
        columns: [
          { key: "receipt_no", label: "Receipt", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.receipt_no}</span> },
          { key: "donate_date", label: "Date", render: r => dmy(r.donate_date) },
          { key: "donor", label: "Donor", render: r => r.anonymous ? <span className="text-slate-400">Anonymous</span> : r.donor },
          { key: "campaign", label: "Campaign", render: r => r.campaign || "—" },
          { key: "fund", label: "Fund", render: r => r.fund || "—" },
          { key: "mode", label: "Mode", render: r => <Chip>{r.mode}</Chip> },
          { key: "amount", label: "Amount", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
          { key: "voucher_no", label: "Voucher", render: r => r.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.voucher_no}</span> : "—" },
        ],
        rowTitle: r => r.receipt_no,
        rowChips: r => <><Chip>{r.mode}</Chip>{r.fund ? <Chip status="proposal">{r.fund}</Chip> : null}</>,
        summaryFields: r => [
          ["Receipt", r.receipt_no], ["Date", dmy(r.donate_date)], ["Donor", r.anonymous ? "Anonymous" : (r.donor || "—")],
          ["Campaign", r.campaign || "—"], ["Fund", r.fund || "—"], ["Mode", r.mode], ["Amount", INR(r.amount)], ["Voucher", r.voucher_no || "—"], ["Purpose", r.purpose || "—"],
        ],
        printPath: r => `/api/suite/v2/donations/entries/${r.id}/print`,
        shareToken: r => r.verify_token || null,
        detailTabs: r => [
          {
            key: "verify", label: "Verification", content: (
              <div className="space-y-2">
                <Banner tone="success" title="Public verification">This receipt carries a QR — anyone can scan it (or use the Share link) to confirm it exists, its amount and status. No personal details beyond initials are exposed.</Banner>
                <div className="rounded-lg border border-lx-border px-3 py-2 text-[11.5px] text-slate-500">Verify token: <span className="font-mono font-semibold text-lx-navy">{r.verify_token || "—"}</span></div>
              </div>
            ),
          },
          {
            key: "impact", label: "Impact Report", content: (
              <div className="space-y-2">
                <p className="text-[12px] text-slate-500">The Impact Report is drafted automatically from this donor's giving and fund utilisation — the Development Office edits before sending.</p>
                <div className="flex gap-2">
                  {r.donor_party_id && <Button size="sm" variant="outline" icon={Sparkles} onClick={() => setImpact(r.donor_party_id)}>Draft impact letter</Button>}
                  {r.donor_party_id && <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/suite/v2/donations/donors/${r.donor_party_id}/impact/print`, "Impact Report — Print")}>Print Impact Report</Button>}
                </div>
              </div>
            ),
          },
        ],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Record donation</Button>,
      }} />
      <DonationCreateModal open={open} onClose={() => setOpen(false)} donors={donors} funds={funds} />
      <ImpactModal partyId={impact} onClose={() => setImpact(null)} />
    </>
  );
}

function ImpactModal({ partyId, onClose }: { partyId: number | null; onClose: () => void }) {
  const { data, loading } = useApi<any>(partyId ? `/api/suite/v2/donations/donors/${partyId}/impact` : null, [partyId]);
  return (
    <Modal open={partyId != null} onClose={onClose} title={<span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-[#7456C7]" /> Impact Report — auto-drafted</span>} wide>
      {loading ? <LoadingSkeleton rows={6} /> : data && (
        <div className="space-y-3">
          <Banner tone="ai" title="AI assists, humans decide">{data.note}</Banner>
          <pre className="whitespace-pre-wrap rounded-xl border border-lx-border bg-[#F8FAFE] p-4 font-sans text-[12.5px] leading-relaxed text-lx-ink">{data.draft_letter}</pre>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Close</Button>
            <Button variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/suite/v2/donations/donors/${partyId}/impact/print`, "Impact Report — Print")}>Print PDF</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function DonationCreateModal({ open, onClose, donors, funds }: { open: boolean; onClose: () => void; donors: any[]; funds: any[] }) {
  const [f, setF] = React.useState({ donor_party_id: "", fund_id: "", donate_date: new Date().toISOString().slice(0, 10), amount: "", mode: "Bank", purpose: "", anonymous: false });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/donations/entries", { method: "POST", body: JSON.stringify({ ...f, donor_party_id: Number(f.donor_party_id), fund_id: f.fund_id ? Number(f.fund_id) : undefined, amount: Number(f.amount) }) });
      toastS(`Receipt ${r.receipt_no} issued${r.voucher_no ? ` — voucher ${r.voucher_no} posted` : ""} · QR verification attached`);
      onClose(); setF({ ...f, amount: "", purpose: "" });
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Record donation">
      <Banner tone="blue">Restricted funds are held in 3200 (Restricted & Endowment Funds) and released only through the utilisation approval flow.</Banner>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Donor" required>
          <Select value={f.donor_party_id} onChange={v => setF({ ...f, donor_party_id: v })} placeholder="Select donor" options={donors.map(d => ({ value: String(d.id), label: d.display_name }))} />
        </Field>
        <Field label="Fund" required>
          <Select value={f.fund_id} onChange={v => setF({ ...f, fund_id: v })} placeholder="Select fund"
            options={funds.map((x: any) => ({ value: String(x.id), label: `${x.name}${x.restricted ? " (restricted)" : ""}` }))} />
        </Field>
        <Field label="Date" required><input type="date" className={inputCls} value={f.donate_date} onChange={e => setF({ ...f, donate_date: e.target.value })} /></Field>
        <Field label={`Amount (${CUR()})`} required><input className={inputCls} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} placeholder="e.g. 100000" /></Field>
        <Field label="Mode">
          <Select value={f.mode} onChange={v => setF({ ...f, mode: v })} options={[{ value: "Bank", label: "Bank transfer" }, { value: "UPI", label: "UPI" }, { value: "Cheque", label: "Cheque" }, { value: "Cash", label: "Cash" }]} />
        </Field>
        <Field label="Purpose"><input className={inputCls} value={f.purpose} onChange={e => setF({ ...f, purpose: e.target.value })} placeholder="e.g. Lab equipment" /></Field>
      </div>
      <label className="mt-2 flex items-center gap-2 text-[12.5px] text-lx-ink">
        <input type="checkbox" checked={f.anonymous} onChange={e => setF({ ...f, anonymous: e.target.checked })} className="h-4 w-4 rounded border-lx-border" />
        Keep the donor anonymous on public materials
      </label>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={HeartHandshake} loading={busy} disabled={!f.donor_party_id || !f.fund_id || !f.amount} onClick={submit}>Issue receipt & post</Button>
      </div>
    </Modal>
  );
}

function UtilisationsRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "donations/utilisations",
      searchPlaceholder: "Search utilisation no, purpose…",
      columns: [
        { key: "util_no", label: "Utilisation", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.util_no}</span> },
        { key: "fund", label: "Fund" },
        { key: "util_date", label: "Date", render: r => dmy(r.util_date) },
        { key: "purpose", label: "Purpose" },
        { key: "payee", label: "Payee" },
        { key: "amount", label: "Amount", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
        { key: "voucher_no", label: "Voucher", render: r => r.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.voucher_no}</span> : <span className="text-[11.5px] text-amber-600">awaiting approval</span> },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
      ],
      rowTitle: r => r.util_no,
      rowChips: r => <><Chip>{r.fund}</Chip><StatusChip status={r.status} /></>,
      summaryFields: r => [["Utilisation", r.util_no], ["Fund", r.fund], ["Date", dmy(r.util_date)], ["Purpose", r.purpose], ["Payee", r.payee], ["Amount", INR(r.amount)], ["Voucher", r.voucher_no || "pending approval"], ["Status", r.status]],
      printPath: r => `/api/suite/v2/donations/utilisations/${r.id}/print`,
    }} />
  );
}

function PledgesRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "donations/pledges",
      searchPlaceholder: "Search donor…",
      filters: [{ key: "status", label: "statuses", options: [{ value: "open", label: "Open" }, { value: "part_paid", label: "Part paid" }] }],
      columns: [
        { key: "donor", label: "Donor" },
        { key: "campaign", label: "Campaign", render: r => r.campaign || "—" },
        { key: "amount", label: "Pledged", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
        { key: "due_date", label: "Due", render: r => dmy(r.due_date) },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status === "part_paid" ? "Pending" : "Open"} /> },
      ],
      rowTitle: r => `Pledge — ${r.donor}`,
      rowChips: r => <StatusChip status={r.status === "part_paid" ? "Pending" : "Open"} />,
      summaryFields: r => [["Donor", r.donor], ["Campaign", r.campaign || "—"], ["Pledged", INR(r.amount)], ["Due", dmy(r.due_date)], ["Status", r.status.replace("_", " ")]],
    }} />
  );
}

function AlumniRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "donations/alumni",
      searchPlaceholder: "Search name, batch, profession…",
      columns: [
        { key: "name", label: "Alumnus" },
        { key: "batch", label: "Batch" },
        { key: "profession", label: "Profession" },
        { key: "email", label: "Email", render: r => <span className="text-[11.5px] text-slate-500">{r.email}</span> },
        { key: "contribution", label: "Contribution", render: r => <b className="tabular-nums text-lx-navy">{INR(r.contribution)}</b> },
        { key: "mentor", label: "Mentor", render: r => r.mentor ? <Chip status="posted">Mentor</Chip> : <span className="text-slate-300">—</span> },
      ],
      rowTitle: r => r.name,
      rowChips: r => <><Chip>Batch {r.batch}</Chip>{r.mentor ? <Chip status="posted">Mentor</Chip> : null}</>,
      summaryFields: r => [["Name", r.name], ["Batch", r.batch], ["Profession", r.profession], ["Email", r.email], ["Phone", r.phone], ["Contribution", INR(r.contribution)], ["Mentor", r.mentor ? "Yes" : "No"]],
    }} />
  );
}

/* ==== §13 M4 addition: Campaigns register (fundraising drives with live raised vs goal) ==== */
function CampaignsTab() {
  const [open, setOpen] = React.useState(false);
  const [f, setF] = React.useState({ name: "", kind: "annual", goal: "", start_date: new Date().toISOString().slice(0, 10), end_date: "" });
  const [busy, setBusy] = React.useState(false);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "donations/campaigns",
        searchPlaceholder: "Search campaign…",
        filters: [{ key: "status", label: "statuses", options: [{ value: "active", label: "Active" }, { value: "closed", label: "Closed" }] }],
        columns: [
          { key: "name", label: "Campaign", render: r => <span className="font-semibold text-lx-navy">{r.name}</span> },
          { key: "kind", label: "Kind", render: r => <Chip>{r.kind}</Chip> },
          { key: "start_date", label: "Starts", render: r => dmy(r.start_date) },
          { key: "end_date", label: "Ends", render: r => r.end_date ? dmy(r.end_date) : "—" },
          { key: "goal", label: "Goal", render: r => <span className="tabular-nums">{INR(r.goal)}</span> },
          { key: "raised", label: "Raised", render: r => <b className="tabular-nums text-lx-navy">{INR(r.raised)}</b> },
          { key: "achieved", label: "Achieved", render: r => r.goal ? <span className={`font-semibold ${r.raised >= r.goal ? "text-emerald-700" : "text-amber-600"}`}>{Math.round((r.raised / r.goal) * 100)}%</span> : "—" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "active" ? "Active" : "Closed"} /> },
        ],
        rowTitle: r => r.name,
        rowChips: r => <><Chip>{r.kind}</Chip>{r.goal && r.raised >= r.goal ? <Chip status="paid">Goal met</Chip> : null}</>,
        summaryFields: r => [
          ["Campaign", r.name], ["Kind", r.kind], ["Window", `${dmy(r.start_date)} → ${r.end_date ? dmy(r.end_date) : "open"}`],
          ["Goal", INR(r.goal)], ["Raised", INR(r.raised)], ["Achieved", r.goal ? `${Math.round((r.raised / r.goal) * 100)}%` : "—"],
          ["Pledges open", r.pledges_open ?? 0], ["Pledged amount", INR(r.pledged || 0)],
        ],
        detailTabs: r => [
          {
            key: "entries", label: "Recent donations", content: (
              <Panel title="Donations tagged to this campaign">
                {(r.entries || []).length ? (
                  <table className="w-full text-[12px]">
                    <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Receipt</th><th>Date</th><th>Donor</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>{r.entries.map((e: any, i: number) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0">
                        <td className="py-1.5 font-mono">{e.receipt_no}</td><td>{dmy(e.donate_date)}</td>
                        <td>{e.anonymous ? <span className="italic text-slate-400">Anonymous</span> : (e.donor || "—")}</td>
                        <td className="text-right tabular-nums">{INR(e.amount)}</td>
                      </tr>))}</tbody>
                  </table>
                ) : <p className="text-[12px] text-slate-400">No donations recorded against this campaign yet.</p>}
              </Panel>
            ),
          },
        ],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Campaign</Button>,
      }} />
      <Modal open={open} onClose={() => setOpen(false)} title="New fundraising campaign">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Campaign name" required><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Annual Giving Day 2026" /></Field>
          <Field label="Kind">
            <Select value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={[
              { value: "annual", label: "Annual giving" }, { value: "capital", label: "Capital campaign" },
              { value: "endowment", label: "Endowment" }, { value: "event", label: "Event-linked" }]} />
          </Field>
          <Field label={`Goal (${CUR()})`} required hint="Raised vs goal shows live on every list row"><input className={inputCls} inputMode="numeric" value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} placeholder="e.g. 1500000" /></Field>
          <Field label="Start date"><input type="date" className={inputCls} value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
          <Field label="End date (optional)"><input type="date" className={inputCls} value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></Field>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCloseNoop}>Cancel</Button>
          <Button icon={Plus} loading={busy} disabled={!f.name || !f.goal} onClick={async () => {
            setBusy(true);
            try {
              await api("/api/suite/v2/donations/campaigns", { method: "POST", body: JSON.stringify({ name: f.name, kind: f.kind, goal: Number(f.goal), start_date: f.start_date, end_date: f.end_date || undefined }) });
              toastS("Campaign created — donations can now be tagged to it");
              setOpen(false);
              setF({ ...f, name: "", goal: "" });
            } catch (e: any) { toastS(e.message || "Could not save"); }
            finally { setBusy(false); }
          }}>Create campaign</Button>
        </div>
      </Modal>
    </>
  );
}
function onCloseNoop() { }
