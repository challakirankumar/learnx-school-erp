"use client";
import { CUR } from "@/lib/school/locale";
// M10 Self-service Portals (Volume 2 §13) — parents, staff and vendors see and
// do routine things themselves. OTP sign-in (demo returns the OTP), own records
// only, every view logged. One-tap claim by photo drafts a claim from a receipt.
import * as React from "react";
import { Smartphone, ShieldCheck, LogIn, Camera, Receipt, Wallet, FileText, Package } from "lucide-react";
import { api } from "@/lib/school/api";
import {
  ModuleShell, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState, DataTable,
} from "./kit";

export function PortalsModuleView() {
  const [tab, setTab] = React.useState("signin");
  return (
    <ModuleShell
      title="Self-service Portals" icon={Smartphone}
      description="Parents, staff and vendors help themselves — OTP sign-in, dues and receipts, payslips, claims by photo, POs and payment status. Own records only; every view logged."
      tabs={[
        { key: "signin", label: "Portal sign-in (demo)" }, { key: "parent", label: "Parent portal" },
        { key: "staff", label: "Staff portal" }, { key: "vendor", label: "Vendor portal" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "signin" && <PortalSignIn onSignedIn={(identity) => { setTab(identity.portal); }} />}
      {tab === "parent" && <ParentPortal />}
      {tab === "staff" && <StaffPortal />}
      {tab === "vendor" && <VendorPortal />}
      {tab === "reports" && <ReportsTab module="portals" />}
      {tab === "audit" && <AuditTab module="portals" />}
      {tab === "docs" && <DocsTab module="portals" />}
    </ModuleShell>
  );
}

function PortalSignIn({ onSignedIn }: { onSignedIn: (identity: any) => void }) {
  const [identifier, setIdentifier] = React.useState("");
  const [portal, setPortal] = React.useState("parent");
  const [otpSent, setOtpSent] = React.useState<string | null>(null);
  const [otp, setOtp] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [identity, setIdentity] = React.useState<any>(null);
  const sendOtp = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/portals/otp", { method: "POST", body: JSON.stringify({ identifier, portal }) });
      setOtpSent(r.demo_otp);
      toastS(`OTP sent (demo shows it: ${r.demo_otp})`);
    } catch (e: any) { toastS(e.message || "Could not send OTP"); }
    finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/portals/verify", { method: "POST", body: JSON.stringify({ identifier, otp }) });
      setIdentity(r.identity);
      toastS(`Signed in to the ${r.identity.portal} portal — every view is logged, own records only`);
    } catch (e: any) { toastS(e.message || "Verification failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Banner tone="ai" title="How sign-in works in production">
        The OTP goes by SMS to the registered mobile. In this demo environment the OTP is displayed so you can test the flow end-to-end. Portal users see only their own records — enforced in the API, not the screen.
      </Banner>
      <Panel title="Try the portal sign-in" subtitle="Registered identifiers from the demo data">
        <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
          <Field label="Portal">
            <Select value={portal} onChange={setPortal} options={[
              { value: "parent", label: "Parent" }, { value: "staff", label: "Staff" }, { value: "vendor", label: "Vendor" }]} />
          </Field>
          <Field label="Registered identifier" required
            hint={portal === "parent" ? "Guardian phone, guardian email or admission no — e.g. a guardian phone from the demo data" : portal === "staff" ? "Staff email — e.g. sunita@silveroak.edu.in (Accounts)" : "Vendor name or mobile — e.g. Sri Venkateswara"}>
            <input className={inputCls} value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder={portal === "parent" ? "e.g. guardian phone or email" : portal === "staff" ? "e.g. sunita@silveroak.edu.in" : "e.g. Sri Venkateswara Textiles"} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="outline" icon={Smartphone} loading={busy} disabled={!identifier.trim()} onClick={sendOtp}>Send OTP</Button>
          {otpSent && (
            <>
              <span className="flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1.5 text-[12px] font-semibold text-[#7456C7]">Demo OTP: <b className="font-mono">{otpSent}</b></span>
              <input className={`${inputCls} w-32`} value={otp} onChange={e => setOtp(e.target.value)} placeholder="Enter OTP" />
              <Button icon={LogIn} loading={busy} disabled={otp.length !== 6} onClick={verify}>Verify & sign in</Button>
            </>
          )}
        </div>
      </Panel>
      {identity && (
        <Panel title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Signed in — {identity.portal} portal</span>}>
          <div className="flex flex-wrap items-center gap-2">
            <Chip status="posted">{identity.name}</Chip>
            {identity.admission_no && <Chip>Admission {identity.admission_no}</Chip>}
            {identity.role && <Chip>{identity.role}</Chip>}
            <Button size="sm" variant="outline" onClick={() => onSignedIn(identity)}>Open the {identity.portal} view →</Button>
          </div>
        </Panel>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Parent sees"><ul className="space-y-1 text-[12.5px] text-lx-ink">{["Dues and instant receipts (PDF)", "Fee / no-dues / bonafide certificates on demand", "Wallet balance, limits and spend alerts", "Uniform & store orders", "Refund requests"].map(x => <li key={x}>• {x}</li>)}</ul></Panel>
        <Panel title="Staff sees"><ul className="space-y-1 text-[12.5px] text-lx-ink">{["Payslips (all periods)", "Claims by photo — one tap drafts the claim", "Advance and leave status", "Reimbursement tracking"].map(x => <li key={x}>• {x}</li>)}</ul></Panel>
        <Panel title="Vendor sees"><ul className="space-y-1 text-[12.5px] text-lx-ink">{["Purchase orders issued to them", "Bill upload against POs", "Payment status and ageing", "GRN history"].map(x => <li key={x}>• {x}</li>)}</ul></Panel>
      </div>
    </div>
  );
}

function ParentPortal() {
  const { data: wallets } = useApi<any>("/api/suite/v2/wallet/wallets?limit=10", []);
  const [studentId, setStudentId] = React.useState<number | null>(null);
  React.useEffect(() => { if (wallets?.rows?.length && studentId == null) setStudentId(wallets.rows[0].student_id); }, [wallets]);
  const { data, loading } = useApi<any>(studentId ? `/api/suite/v2/portals/parent/${studentId}` : null, [studentId]);
  return (
    <div className="space-y-4">
      <Panel title="Parent portal preview" subtitle="Exactly what the parent sees after OTP sign-in — own records only"
        actions={wallets?.rows?.length ? (
          <Select value={String(studentId || "")} onChange={(v: string) => setStudentId(Number(v))} className="min-w-[220px]"
            options={wallets.rows.map((w: any) => ({ value: String(w.student_id), label: w.student }))} />
        ) : null}>
        {loading ? <LoadingSkeleton rows={5} /> : data && (
          <div className="space-y-4">
            <KpisRow kpis={[
              { label: "Outstanding dues", value: INR(data.dues), tone: (data.dues || 0) > 0 ? "orange" : "green", icon: <Receipt className="h-5 w-5" /> },
              { label: "Wallet balance", value: INR(data.wallet?.balance), icon: <Wallet className="h-5 w-5" /> },
              { label: "Receipts (recent)", value: (data.payments || []).length, tone: "navy", icon: <FileText className="h-5 w-5" /> },
              { label: "Events enrolled", value: (data.events || []).length, tone: "purple" },
            ]} />
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Invoices">
                <DataTable dense rows={data.invoices || []} columns={[
                  { key: "invoice_no", label: "Invoice", render: (r: any) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.invoice_no}</span> },
                  { key: "term", label: "Term" },
                  { key: "balance", label: "Balance", render: (r: any) => <b className={r.balance > 0 ? "text-orange-600" : "text-emerald-700"}>{INR(r.balance)}</b> },
                  { key: "status", label: "Status", render: (r: any) => <StatusChip status={r.status} /> },
                ]} empty="No invoices" />
              </Panel>
              <Panel title="Receipts">
                <DataTable dense rows={data.payments || []} columns={[
                  { key: "receipt_no", label: "Receipt", render: (r: any) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.receipt_no}</span> },
                  { key: "paid_at", label: "Date", render: (r: any) => dmy(String(r.paid_at).slice(0, 10)) },
                  { key: "mode", label: "Mode", render: (r: any) => <Chip>{r.mode}</Chip> },
                  { key: "amount", label: "Amount", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
                ]} empty="No receipts yet" />
              </Panel>
            </div>
            <Banner tone="blue" title="Certificates">{data.certificates_note}</Banner>
          </div>
        )}
      </Panel>
    </div>
  );
}

function StaffPortal() {
  const { data: staffList } = useApi<any>("/api/suite/v2/portals/staff/3", []);
  const [claimOpen, setClaimOpen] = React.useState(false);
  return (
    <div className="space-y-4">
      <Panel title="Staff portal preview" subtitle="What a staff member sees after OTP sign-in — payslips, claims, leave">
        {staffList?.staff ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Chip status="posted">{staffList.staff.name}</Chip><Chip>{staffList.staff.role}</Chip><Chip>{staffList.staff.employee_id}</Chip>
          </div>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Payslips">
            <DataTable dense rows={staffList?.payslips || []} columns={[
              { key: "period", label: "Period" },
              { key: "gross", label: "Gross", render: (r: any) => INR(r.gross) },
              { key: "net", label: "Net", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.net)}</b> },
              { key: "status", label: "Status", render: (r: any) => <StatusChip status={r.status === "Locked" ? "Posted" : r.status} /> },
            ]} empty="No payslips" />
          </Panel>
          <Panel title={<span className="flex items-center gap-2"><Camera className="h-4 w-4 text-[#7456C7]" /> One-tap claim by photo</span>}
            subtitle={staffList?.claim_by_photo}
            actions={<Button size="sm" variant="outline" icon={Camera} onClick={() => setClaimOpen(true)}>Try it</Button>}>
            <div className="rounded-xl border border-dashed border-purple-300 bg-purple-50/50 p-4 text-center">
              <Receipt className="mx-auto h-8 w-8 text-[#7456C7]" />
              <p className="mt-2 text-[12px] text-slate-500">Photograph a receipt → the system reads it and drafts the claim for approval. AI assists — it never approves.</p>
            </div>
          </Panel>
        </div>
        {(staffList?.claims || []).length > 0 && (
          <Panel title="My claims" className="mt-4">
            <DataTable dense rows={staffList.claims} columns={[
              { key: "request_code", label: "Claim" },
              { key: "description", label: "Description" },
              { key: "amount", label: "Amount", render: (r: any) => INR(r.amount) },
              { key: "status", label: "Status", render: (r: any) => <StatusChip status={r.status} /> },
            ]} />
          </Panel>
        )}
      </Panel>
      <Modal open={claimOpen} onClose={() => setClaimOpen(false)} title="One-tap claim by photo">
        <Banner tone="ai" title="Demo environment">In production the staff app opens the camera; the OCR extracts merchant, date and amount, and drafts the claim. Here you can see the drafted result.</Banner>
        <div className="mt-3 space-y-2 rounded-xl border border-lx-border p-3 text-[12.5px]">
          {[["Merchant", "Nandini Auto Stand"], ["Date", dmy(new Date().toISOString().slice(0, 10))], ["Amount", INR(240)],["Category", "Local conveyance"], ["Drafted for", `Approval by Accounts (policy: up to ${CUR()}5,000 no higher approval)`]].map(([k, v]) => (
            <div key={k as string} className="flex justify-between border-b border-slate-100 pb-1.5 last:border-0"><span className="text-slate-500">{k}</span><b className="text-lx-navy">{v}</b></div>
          ))}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setClaimOpen(false)}>Discard</Button>
          <Button icon={Receipt} onClick={() => { toastS("Claim drafted — submitted to Accounts for approval"); setClaimOpen(false); }}>Submit draft claim</Button>
        </div>
      </Modal>
    </div>
  );
}

function VendorPortal() {
  const { data: overview } = useApi<any>("/api/suite/v2/store/overview", []);
  const [partyId, setPartyId] = React.useState<number | null>(null);
  const { data: vendors } = useApi<any>("/api/suite/v2/master-data/parties?party_type=vendor&limit=20", []);
  React.useEffect(() => { if (vendors?.rows?.length && partyId == null) setPartyId(vendors.rows[0].id); }, [vendors]);
  const { data, loading } = useApi<any>(partyId ? `/api/suite/v2/portals/vendor/${partyId}` : null, [partyId]);
  return (
    <div className="space-y-4">
      <Panel title="Vendor portal preview" subtitle="What the vendor sees after OTP sign-in — POs, bill uploads, payment status"
        actions={vendors?.rows?.length ? (
          <Select value={String(partyId || "")} onChange={(v: string) => setPartyId(Number(v))} className="min-w-[220px]"
            options={vendors.rows.map((v: any) => ({ value: String(v.id), label: v.display_name }))} />
        ) : null}>
        {loading ? <LoadingSkeleton rows={4} /> : data && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Purchase orders">
              <DataTable dense rows={data.pos || []} columns={[
                { key: "po_no", label: "PO", render: (r: any) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.po_no}</span> },
                { key: "po_date", label: "Date", render: (r: any) => dmy(r.po_date) },
                { key: "total", label: "Value", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.total)}</b> },
                { key: "status", label: "Status", render: (r: any) => <StatusChip status={r.status} /> },
              ]} empty="No POs" />
            </Panel>
            <Panel title="Bills & payments">
              <DataTable dense rows={data.bills || []} columns={[
                { key: "bill_no", label: "Bill", render: (r: any) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.bill_no}</span> },
                { key: "due_date", label: "Due", render: (r: any) => dmy(r.due_date) },
                { key: "amount", label: "Amount", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
                { key: "status", label: "Status", render: (r: any) => <StatusChip status={r.status} /> },
              ]} empty="No bills" />
            </Panel>
          </div>
        )}
        <Banner tone="blue" title="How it works">{data?.note}</Banner>
      </Panel>
    </div>
  );
}
