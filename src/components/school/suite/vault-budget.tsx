"use client";
import { CUR } from "@/lib/school/locale";
// M8 Document Vault & e-Sign (Volume 2 §13) — documents with SHA-256 evidence
// chain, versions, retention and legal hold, OTP e-signing, and auditor request
// lists. Plus M9 Budget & Board Studio and M11 Master Data Manager and M10
// Portals live in their own files; this file holds Vault + Budget.
import * as React from "react";
import { FolderLock, Plus, PenTool, FileCheck2, ShieldCheck, PieChart, Lock, Printer, Merge, Flag } from "lucide-react";
import { api } from "@/lib/school/api";
import { printFromUrl } from "@/lib/school/print";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState, DataTable,
} from "./kit";

/* ============================ M8 Document Vault & e-Sign ============================ */
export function VaultModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Document Vault & e-Sign" icon={FolderLock}
      description="One secure place for school documents — versions, SHA-256 evidence chain, retention and legal hold, OTP e-signing, and auditor request lists."
      tabs={[
        { key: "overview", label: "Overview" }, { key: "documents", label: "Vault" }, { key: "sign", label: "e-Sign Requests" },
        { key: "auditor", label: "Auditor Requests" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <VaultOverview />}
      {tab === "documents" && <VaultDocuments />}
      {tab === "sign" && <SignRequests />}
      {tab === "auditor" && <AuditorRequests />}
      {tab === "reports" && <ReportsTab module="vault" />}
      {tab === "audit" && <AuditTab module="vault" />}
      {tab === "docs" && <DocsTab module="vault" />}
    </ModuleShell>
  );
}

function VaultOverview() {
  const { data, loading } = useApi<any>("/api/suite/v2/vault/overview", []);
  if (loading) return <LoadingSkeleton rows={5} />;
  const k = data?.kpis;
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Documents", value: k?.docs ?? "—", icon: <FolderLock className="h-5 w-5" /> },
        { label: "Signatures pending", value: k?.pending_sign ?? 0, tone: (k?.pending_sign || 0) > 0 ? "orange" : "green", icon: <PenTool className="h-5 w-5" /> },
        { label: "Legal hold", value: k?.legal_hold ?? 0, tone: k?.legal_hold ? "red" : "green", sub: "Cannot be purged" },
        { label: "Retention due (180d)", value: k?.retention_soon ?? 0, tone: "orange" },
      ]} />
      <Banner tone="blue" title="Evidence Chain">{data?.evidence_note}</Banner>
      {(data?.retention_soon || []).length > 0 && (
        <Panel title="Retention horizon" subtitle="Documents reaching retention end in the next 180 days">
          <DataTable dense rows={data.retention_soon} columns={[
            { key: "doc_no", label: "Doc", render: (r: any) => <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{r.doc_no}</span> },
            { key: "title", label: "Title" },
            { key: "retention_until", label: "Retention until", render: (r: any) => dmy(r.retention_until) },
          ]} />
        </Panel>
      )}
    </div>
  );
}

function VaultDocuments() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "vault/documents",
        searchPlaceholder: "Search doc no, title, category…",
        filters: [
          { key: "category", label: "categories", options: [{ value: "Statutory", label: "Statutory" }, { value: "Licences", label: "Licences" }, { value: "Insurance", label: "Insurance" }, { value: "Finance", label: "Finance" }, { value: "HR", label: "HR" }, { value: "Procurement", label: "Procurement" }, { value: "Operations", label: "Operations" }, { value: "Governance", label: "Governance" }] },
        ],
        columns: [
          { key: "doc_no", label: "Doc", render: r => <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{r.doc_no}</span> },
          { key: "title", label: "Title" },
          { key: "category", label: "Category", render: r => <Chip>{r.category}</Chip> },
          { key: "version", label: "v" },
          { key: "sha256", label: "SHA-256", render: r => <span className="font-mono text-[10.5px] text-slate-400">{String(r.sha256 || "").slice(0, 12)}…</span> },
          { key: "retention_until", label: "Retention till", render: r => dmy(r.retention_until) },
          { key: "legal_hold", label: "Hold", render: r => r.legal_hold ? <Chip status="overdue">Legal hold</Chip> : <span className="text-slate-300">—</span> },
          { key: "uploaded_by", label: "By" },
        ],
        rowTitle: r => `${r.doc_no} — ${r.title}`,
        rowChips: r => <><Chip>{r.category}</Chip>{r.legal_hold ? <Chip status="overdue">Legal hold</Chip> : null}</>,
        summaryFields: r => [
          ["Doc no", r.doc_no], ["Title", r.title], ["Category", r.category], ["Version", `v${r.version}`],
          ["SHA-256", `${String(r.sha256 || "").slice(0, 24)}…`], ["Retention till", dmy(r.retention_until)],
          ["Legal hold", r.legal_hold ? "YES" : "No"], ["Uploaded by", r.uploaded_by], ["Linked to", r.linked_entity || "—"],
        ],
        detailTabs: r => [
          {
            key: "ver", label: "Versions", content: (
              <div className="space-y-2">
                {(r.versions || []).map((v: any) => (
                  <div key={v.id} className="flex items-center justify-between gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                    <span><b className="text-lx-navy">v{v.version}</b> · {v.uploaded_by} · {String(v.uploaded_at || "").slice(0, 16)}</span>
                    <span className="font-mono text-[10.5px] text-slate-400">{String(v.sha256 || "").slice(0, 16)}…</span>
                  </div>
                ))}
                <p className="text-[11.5px] text-slate-400">New versions replace the current file but every earlier version stays — nothing is ever deleted.</p>
              </div>
            ),
          },
          {
            key: "sign", label: "Signatures", content: (
              <div className="space-y-2">
                {(r.sign_requests || []).length ? r.sign_requests.map((s: any) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                    <span className="min-w-0 truncate"><b className="text-lx-navy">SR-{String(s.id).padStart(3, "0")}</b> → {s.signer}<span className="block text-[10.5px] text-slate-400">{s.note || ""}</span></span>
                    <StatusChip status={s.status === "signed" ? "Signed" : "Pending"} />
                  </div>
                )) : <p className="text-[12px] text-slate-400">No signature requests on this document.</p>}
              </div>
            ),
          },
        ],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>File document</Button>,
      }} />
      <DocCreateModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function DocCreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = React.useState({ title: "", category: "Statutory", retention_until: "2029-03-31", notes: "" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/vault/documents", { method: "POST", body: JSON.stringify(f) });
      toastS(`Filed ${r.doc_no} — SHA-256 ${String(r.sha256).slice(0, 12)}… recorded on the evidence chain`);
      onClose(); setF({ ...f, title: "", notes: "" });
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="File document in the Vault">
      <Banner tone="blue">Filing computes a SHA-256 hash immediately — any later tampering is visible. Retention and legal hold protect the document from purge.</Banner>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Title" required className="sm:col-span-2"><input className={inputCls} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="e.g. Fire NOC 2027" /></Field>
        <Field label="Category">
          <Select value={f.category} onChange={v => setF({ ...f, category: v })} options={["Statutory", "Licences", "Insurance", "Finance", "HR", "Procurement", "Operations", "Governance"].map(c => ({ value: c, label: c }))} />
        </Field>
        <Field label="Retention until"><input type="date" className={inputCls} value={f.retention_until} onChange={e => setF({ ...f, retention_until: e.target.value })} /></Field>
        <Field label="Notes" className="sm:col-span-2"><textarea className={inputCls} rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="Optional" /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={FolderLock} loading={busy} disabled={!f.title} onClick={submit}>File document</Button>
      </div>
    </Modal>
  );
}

function SignRequests() {
  const { data: docs } = useApi<any>("/api/suite/v2/vault/documents?limit=50", []);
  const { data: list, reload } = useApi<any>("/api/suite/v2/vault/sign-requests", []);
  const [doc, setDoc] = React.useState("");
  const [signer, setSigner] = React.useState("Dr. Kavitha Menon");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [signFor, setSignFor] = React.useState<any>(null);
  const [otp, setOtp] = React.useState("");
  const req = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/vault/sign-requests", { method: "POST", body: JSON.stringify({ doc_id: Number(doc), signer, note: note || undefined }) });
      toastS(`Sign request created — demo OTP: ${r.demo_otp} (in production it goes by SMS)`);
      setSignFor({ id: r.id, doc: `${r.doc}`, signer: r.signer, otp: r.demo_otp });
      setDoc(""); setNote("");
      reload();
    } catch (e: any) { toastS(e.message || "Failed"); }
    finally { setBusy(false); }
  };
  const sign = async () => {
    try {
      const r = await api(`/api/suite/v2/vault/sign-requests/${signFor.id}/sign`, { method: "POST", body: JSON.stringify({ otp }) });
      toastS(`Signed — hash ${r.hash} recorded with time and IP`);
      setSignFor(null); setOtp(""); reload();
    } catch (e: any) { toastS(e.message || "Signature failed"); }
  };
  const rows = list?.rows || [];
  return (
    <div className="space-y-4">
      <Panel title="Request a signature" subtitle="OTP-based e-signature — every signature logs the time, IP and document hash">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Document" required className="sm:col-span-2">
            <Select value={doc} onChange={setDoc} placeholder="Select document" options={(docs?.rows || []).map((d: any) => ({ value: String(d.id), label: `${d.doc_no} — ${d.title}` }))} />
          </Field>
          <Field label="Signer" required><input className={inputCls} value={signer} onChange={e => setSigner(e.target.value)} /></Field>
          <Field label="Note" className="sm:col-span-3"><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Countersign PTA minutes Q1" /></Field>
        </div>
        <div className="mt-3 flex justify-end">
          <Button icon={PenTool} loading={busy} disabled={!doc || !signer} onClick={req}>Send sign request</Button>
        </div>
      </Panel>
      <Panel title="Signature status" subtitle="Pending and completed signature requests">
        {rows.length === 0 ? <EmptyState title="No signature requests" /> : (
          <div className="space-y-2">
            {rows.map((s: any) => (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12.5px]">
                <span className="min-w-0 truncate"><b className="text-lx-navy">SR-{String(s.id).padStart(3, "0")}</b> · {s.doc_no} — {s.doc_title} → {s.signer}{s.note ? <span className="block truncate text-[10.5px] text-slate-400">{s.note}</span> : null}</span>
                <span className="flex items-center gap-2">
                  <StatusChip status={s.status === "signed" ? "Signed" : "Pending"} />
                  {s.status === "pending" && <Button size="sm" variant="outline" icon={PenTool} onClick={() => setSignFor({ id: s.id, doc: `${s.doc_no} — ${s.doc_title}`, signer: s.signer, otp: null })}>Sign</Button>}
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <Modal open={!!signFor} onClose={() => setSignFor(null)} title="Sign with OTP">
        <div className="space-y-3">
          <p className="text-[12.5px] text-lx-ink">Signing <b>{signFor?.doc}</b> as <b>{signFor?.signer}</b>.</p>
          {signFor?.otp && <Banner tone="ai" title="Demo environment">OTP for testing: <b className="font-mono">{signFor.otp}</b> — in production this is delivered by SMS to the signer's registered mobile.</Banner>}
          {!signFor?.otp && <Banner tone="info">The OTP was sent to the signer's registered mobile when the request was created.</Banner>}
          <Field label="Enter OTP" required><input className={inputCls} value={otp} onChange={e => setOtp(e.target.value)} placeholder="6-digit code" /></Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setSignFor(null)}>Cancel</Button>
            <Button icon={FileCheck2} disabled={otp.length !== 6} onClick={sign}>Apply signature</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function AuditorRequests() {
  const { data, loading } = useApi<any>("/api/suite/v2/vault/overview", []);
  if (loading) return <LoadingSkeleton rows={3} />;
  return (
    <div className="space-y-4">
      {(data?.auditor_requests || []).map((a: any) => {
        const items = (() => { try { return JSON.parse(a.items_json || "[]"); } catch { return []; } })();
        return (
          <Panel key={a.id} title={<span className="flex items-center gap-2">{a.list_no} <Chip>{a.status}</Chip></span>}
            subtitle={`${a.auditor} · due ${dmy(a.due_date)} — evidence gathered from the Vault, never from email`}
            actions={<Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl("/api/suite/v2/vault/docs/print", "Documentation Pack — Print")}>Evidence pack cover</Button>}>
            <ul className="space-y-1.5 text-[12.5px] text-lx-ink">
              {items.map((it: string, i: number) => (
                <li key={i} className="flex items-center gap-2"><FileCheck2 className="h-3.5 w-3.5 shrink-0 text-[#4169C9]" />{it}</li>
              ))}
            </ul>
          </Panel>
        );
      })}
    </div>
  );
}

/* ============================ M9 Budget & Board Reporting Studio ============================ */
export function BudgetModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Budget & Board Studio" icon={PieChart}
      description="Plan the year and present results to the board without manual assembly — proposals with last year's actuals, scenarios, KPI scorecard and one-click Board Packs."
      tabs={[
        { key: "overview", label: "Cycle & Proposals" }, { key: "scenarios", label: "Scenarios" },
        { key: "kpis", label: "KPI Scorecard" }, { key: "packs", label: "Board Packs" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <BudgetCycle />}
      {tab === "scenarios" && <Scenarios />}
      {tab === "kpis" && <KpiScorecard />}
      {tab === "packs" && <BoardPacks />}
      {tab === "reports" && <ReportsTab module="budget" />}
      {tab === "audit" && <AuditTab module="budget" />}
      {tab === "docs" && <DocsTab module="budget" />}
    </ModuleShell>
  );
}

function BudgetCycle() {
  const { data, loading, reload } = useApi<any>("/api/suite/v2/budget/overview", []);
  const [busy, setBusy] = React.useState(false);
  if (loading) return <LoadingSkeleton rows={6} />;
  const cycle = data?.cycle;
  const publish = async () => {
    if (!window.confirm("Publish this budget cycle? Department budgets become visible in indents' budget checks and the Board Pack.")) return;
    setBusy(true);
    try { const r = await api(`/api/suite/v2/budget/cycles/${cycle.id}/publish`, { method: "POST" }); toastS(r.note || "Published"); reload(); }
    catch (e: any) { toastS(e.message || "Publish failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Panel title={cycle ? `${cycle.name} — ${cycle.status}` : "No cycle"}
        subtitle="Department proposals with last year's actuals and live ledger spend"
        actions={cycle && cycle.status !== "locked" && cycle.status !== "published" ? <Button size="sm" icon={Lock} loading={busy} onClick={publish}>Publish & lock</Button> : cycle?.status === "published" ? <Chip status="posted">Published</Chip> : null}>
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead><tr className="border-b border-[#D8E0EF] text-left text-[10.5px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-2">Department head</th><th className="px-3 py-2">Account</th>
              <th className="px-3 py-2 text-right">Last year actual</th><th className="px-3 py-2 text-right">Proposed</th>
              <th className="px-3 py-2 text-right">Ledger spend to date</th><th className="px-3 py-2 text-right">Variance</th>
            </tr></thead>
            <tbody>
              {(data?.proposals || []).map((p: any) => (
                <tr key={p.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2 font-medium text-lx-navy">{p.department}</td>
                  <td className="px-3 py-2">{p.account ? <span className="font-mono text-[11px] text-[#4169C9]">{p.code} {p.account}</span> : "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">{INR(p.last_year_actual)}</td>
                  <td className="px-3 py-2 text-right font-bold tabular-nums text-lx-navy">{INR(p.proposed)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{INR(p.actual)}</td>
                  <td className={`px-3 py-2 text-right font-semibold tabular-nums ${p.variance >= 0 ? "text-emerald-700" : "text-red-600"}`}>{INR(p.variance)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-lx-navy font-bold">
                <td className="px-3 py-2" colSpan={2}>Total</td>
                <td className="px-3 py-2 text-right tabular-nums">{INR((data?.proposals || []).reduce((s: number, p: any) => s + (p.last_year_actual || 0), 0))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{INR((data?.proposals || []).reduce((s: number, p: any) => s + (p.proposed || 0), 0))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{INR((data?.proposals || []).reduce((s: number, p: any) => s + (p.actual || 0), 0))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{INR((data?.proposals || []).reduce((s: number, p: any) => s + (p.variance || 0), 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function Scenarios() {
  const { data, loading } = useApi<any>("/api/suite/v2/budget/overview", []);
  if (loading) return <LoadingSkeleton rows={3} />;
  return (
    <div className="space-y-4">
      <ScenarioCreatePanel />
      {(data?.scenarios || []).map((s: any) => {
        const basis = (() => { try { return JSON.parse(s.basis_json || "{}"); } catch { return {}; } })();
        const proj = (() => { try { return JSON.parse(s.projection_json || "{}"); } catch { return {}; } })();
        return (
          <Panel key={s.id} title={s.name} subtitle={`What-if · by ${s.created_by}`}
            actions={<Chip status="proposal">Scenario</Chip>}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 rounded-xl border border-lx-border p-3 text-[12.5px]">
                <div className="text-[10px] font-bold uppercase text-slate-400">Assumptions</div>
                {Object.entries(basis).map(([k, v]) => (
                  <div key={k} className="flex justify-between"><span className="text-slate-500">{k.replace(/_/g, " ")}</span><b className="text-lx-navy">{String(v)}</b></div>
                ))}
              </div>
              <div className="space-y-1.5 rounded-xl border border-lx-border bg-[#F8FAFE] p-3 text-[12.5px]">
                <div className="text-[10px] font-bold uppercase text-slate-400">Projection</div>
                {Object.entries(proj).map(([k, v]) => (
                  <div key={k} className="flex justify-between"><span className="text-slate-500">{k}</span><b className="text-lx-navy">{INR(Number(v))}</b></div>
                ))}
              </div>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

function KpiScorecard() {
  const { data, loading } = useApi<any>("/api/suite/v2/budget/overview", []);
  if (loading) return <LoadingSkeleton rows={3} />;
  return (
    <Panel title="KPI scorecard" subtitle="Board KPIs with targets and direction — values refresh from live module data">
      <DataTable rows={data?.kpis || []} columns={[
        { key: "name", label: "KPI", render: (r: any) => <span className="font-medium text-lx-navy">{r.name}</span> },
        { key: "module", label: "Module", render: (r: any) => <Chip>{r.module}</Chip> },
        { key: "formula", label: "How it is computed", render: (r: any) => <span className="text-[11.5px] text-slate-500">{r.formula}</span> },
        { key: "target", label: "Target", render: (r: any) => <b className="tabular-nums text-lx-navy">{r.unit === `${CUR()}` ? INR(r.target) : `${r.target}${r.unit === "%" ? "%" : ""}`}</b> },
        { key: "direction", label: "Direction", render: (r: any) => <Chip status={r.direction === "up" ? "improving" : "watch"}>{r.direction}</Chip> },
      ]} />
    </Panel>
  );
}

function BoardPacks() {
  const { data, loading, reload } = useApi<any>("/api/suite/v2/budget/overview", []);
  const [busy, setBusy] = React.useState(false);
  const generate = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/budget/board-packs", { method: "POST", body: JSON.stringify({}) });
      toastS(`Board pack ${r.pack_no} drafted — one click to print from the Control Tower`);
      reload();
    } catch (e: any) { toastS(e.message || "Failed"); }
    finally { setBusy(false); }
  };
  if (loading) return <LoadingSkeleton rows={3} />;
  return (
    <div className="space-y-4">
      <Banner tone="ai" title="Board Pack in one click">
        Statements, KPIs, exceptions and drafted commentary — the Finance Head edits and signs before issue. Print it from the Control Tower's Board Pack button.
        <div className="mt-2"><Button size="sm" icon={PieChart} loading={busy} onClick={generate}>Generate new pack</Button></div>
      </Banner>
      {(data?.board_packs || []).map((p: any) => {
        const contents = (() => { try { return JSON.parse(p.contents_json || "[]"); } catch { return []; } })();
        return (
          <Panel key={p.id} title={<span className="flex items-center gap-2">{p.pack_no} — {p.title} <Chip>{p.status}</Chip></span>}
            subtitle={`By ${p.created_by} · ${dmy(p.pack_date)}`}
            actions={<Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl("/api/suite/v2/tower/board-pack/print", `${p.pack_no} — Print`)}>Print pack</Button>}>
            <ul className="grid gap-1.5 text-[12.5px] text-lx-ink sm:grid-cols-2">
              {contents.map((c: string, i: number) => <li key={i} className="flex items-center gap-2"><FileCheck2 className="h-3.5 w-3.5 shrink-0 text-[#4169C9]" />{c}</li>)}
            </ul>
            {p.commentary && <div className="mt-3 rounded-xl border border-purple-200 bg-purple-50/60 p-3 text-[12px] leading-relaxed text-[#4B4360]"><b>Drafted commentary (edited before issue):</b> {p.commentary}</div>}
          </Panel>
        );
      })}
    </div>
  );
}

/* §13 M9 — run a new what-if before locking the fee structure (register create,
   live projection off the ledger; assumptions stay [VERIFY] with the Finance Head) */
function ScenarioCreatePanel() {
  const [open, setOpen] = React.useState(false);
  const [f, setF] = React.useState({ name: "", fee_change_pct: "", intake_change: "", transport_hike_pct: "" });
  const [busy, setBusy] = React.useState(false);
  return (
    <>
      <div className="flex justify-end">
        <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>New scenario</Button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="New what-if scenario" eyebrow="Budget Studio">
        <Banner tone="ai" title="Run it before locking the fee structure">The projection applies the fee change to live ledger income; other assumptions stay [VERIFY] with the Finance Head.</Banner>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Scenario name" required><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Scenario C — transport +8%" /></Field>
          <Field label="Fee change (%)" hint="Negative for a rollback"><input className={inputCls} inputMode="numeric" value={f.fee_change_pct} onChange={(e) => setF({ ...f, fee_change_pct: e.target.value })} placeholder="e.g. 5" /></Field>
          <Field label="Intake change (students)"><input className={inputCls} inputMode="numeric" value={f.intake_change} onChange={(e) => setF({ ...f, intake_change: e.target.value })} placeholder="e.g. 30" /></Field>
          <Field label="Transport hike (%)"><input className={inputCls} inputMode="numeric" value={f.transport_hike_pct} onChange={(e) => setF({ ...f, transport_hike_pct: e.target.value })} placeholder="e.g. 8" /></Field>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button icon={Plus} loading={busy} disabled={!f.name} onClick={async () => {
            setBusy(true);
            try {
              const r = await api("/api/suite/v2/budget/scenarios", { method: "POST", body: JSON.stringify({ name: f.name, fee_change_pct: Number(f.fee_change_pct) || 0, intake_change: Number(f.intake_change) || 0, transport_hike_pct: Number(f.transport_hike_pct) || 0 }) });
              toastS(`Scenario saved — projected surplus ${INR(r.projection?.surplus)}. Reload to see it in the list.`);
              setOpen(false);
              setF({ name: "", fee_change_pct: "", intake_change: "", transport_hike_pct: "" });
              setTimeout(() => window.location.reload(), 900);
            } catch (e: any) { toastS(e.message || "Could not save"); }
            finally { setBusy(false); }
          }}>Save scenario</Button>
        </div>
      </Modal>
    </>
  );
}
