"use client";
import { CUR } from "@/lib/school/locale";
// M6 Campus Wallet, Canteen & Hostel (Volume 2 §13) — student wallets with the
// Parent Control Wallet (daily limits + allowed categories enforced at POS),
// top-ups, POS sales, hostel rooms and mess billing, refunds via approval, and
// the nightly wallet-liability reconciliation.
import * as React from "react";
import { Wallet, Plus, ShieldCheck, Utensils, BedDouble, Printer, RefreshCw } from "lucide-react";
import { api } from "@/lib/school/api";
import { printFromUrl } from "@/lib/school/print";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState, DataTable,
} from "./kit";

export function WalletModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Campus Wallet, Canteen & Hostel"
      description="Cashless campus — parent top-ups, canteen POS with Parent Control limits, hostel and mess billing, and wallet liability that reconciles to GL 2400 nightly."
      tabs={[
        { key: "overview", label: "Overview" }, { key: "wallets", label: "Wallets" }, { key: "pos", label: "POS Counter" },
        { key: "hostel", label: "Hostel & Mess" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <WalletOverview />}
      {tab === "wallets" && <WalletsRegister />}
      {tab === "pos" && <PosCounter />}
      {tab === "hostel" && <HostelTab />}
      {tab === "reports" && <ReportsTab module="wallet" />}
      {tab === "audit" && <AuditTab module="wallet" />}
      {tab === "docs" && <DocsTab module="wallet" />}
    </ModuleShell>
  );
}

function WalletOverview() {
  const { data, loading, reload } = useApi<any>("/api/suite/v2/wallet/overview", []);
  const k = data?.kpis;
  const billRun = async () => {
    if (!window.confirm("Run monthly hostel & mess billing? Each boarder's wallet is billed the plan fee and a voucher posts.")) return;
    try { const r = await api("/api/suite/v2/wallet/hostel-bill", { method: "POST", body: JSON.stringify({}) }); toastS(`Billed ${r.billed} boarder(s) for ${r.month}`); reload(); }
    catch (e: any) { toastS(e.message || "Billing failed"); }
  };
  if (loading) return <LoadingSkeleton rows={5} />;
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Wallet liability", value: INR(k?.liability), icon: <Wallet className="h-5 w-5" />, sub: "Sum of all wallet balances" },
        { label: "GL 2400 balance", value: k?.gl_2400 != null ? INR(k.gl_2400) : "—", tone: "navy", sub: "From the single ledger" },
        { label: "Reconciliation", value: k?.reconciled ? "RECONCILED" : "Check", tone: k?.reconciled ? "green" : "orange", icon: <ShieldCheck className="h-5 w-5" /> },
        { label: "Top-ups / spend", value: <span>{INR(k?.topups)} <span className="text-slate-300">/</span> {INR(k?.spend)}</span>, tone: "purple" },
      ]} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={<span className="flex items-center gap-2"><Utensils className="h-4 w-4 text-[#4169C9]" /> Canteen & store menu</span>} subtitle="Allowed categories are enforced per wallet by the Parent Control Wallet">
          <DataTable dense rows={data?.pos_items || []} columns={[
            { key: "name", label: "Item", render: (r: any) => <span className="font-medium text-lx-navy">{r.name}</span> },
            { key: "category", label: "Category", render: (r: any) => <Chip>{r.category}</Chip> },
            { key: "price", label: "Price", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.price)}</b> },
            { key: "allowed_default", label: "Default", render: (r: any) => r.allowed_default ? <span className="text-emerald-600">Allowed</span> : <span className="text-slate-400">Restricted</span> },
          ]} />
        </Panel>
        <Panel title={<span className="flex items-center gap-2"><BedDouble className="h-4 w-4 text-[#4169C9]" /> Hostel rooms</span>}
          subtitle={`${(data?.rooms || []).reduce((s: number, r: any) => s + (r.allocated || r.occupied || 0), 0)} boarders · mess present today: ${data?.mess_attendance_today ?? 0}`}
          actions={<Button size="sm" variant="outline" icon={RefreshCw} onClick={billRun}>Run monthly billing</Button>}>
          <DataTable dense rows={data?.rooms || []} columns={[
            { key: "room_no", label: "Room", render: (r: any) => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.room_no}</span> },
            { key: "block", label: "Block" },
            { key: "capacity", label: "Capacity" },
            { key: "occupied", label: "Boarders", render: (r: any) => `${r.allocated ?? r.occupied} / ${r.capacity}` },
          ]} />
        </Panel>
      </div>
      {(data?.low_balance || []).length > 0 && (
        <Banner tone="warn" title="Low wallet alerts sent">
          {(data?.low_balance || []).map((w: any) => `${w.name} (${CUR()}${Number(w.balance).toFixed(0)})`).join(" · ")} — parents notified instantly.
        </Banner>
      )}
    </div>
  );
}

function WalletsRegister() {
  const [topup, setTopup] = React.useState<any>(null);
  const [controls, setControls] = React.useState<any>(null);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "wallet/wallets",
        searchPlaceholder: "Search student…",
        columns: [
          { key: "student", label: "Student" },
          { key: "grade", label: "Grade" },
          { key: "balance", label: "Balance", render: r => <b className={`tabular-nums ${r.balance < r.low_balance_alert ? "text-orange-600" : "text-lx-navy"}`}>{INR(r.balance)}</b> },
          { key: "daily_limit", label: "Daily limit", render: r => r.daily_limit ? INR(r.daily_limit) : <span className="text-slate-400">No limit</span> },
          { key: "allowed_items", label: "Allowed", render: r => r.allowed_items ? <span className="text-[11px] font-medium text-[#7456C7]">{r.allowed_items}</span> : <span className="text-slate-400">All</span> },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "active" ? "Active" : "Closed"} /> },
        ],
        rowTitle: r => `Wallet — ${r.student}`,
        rowChips: r => <>{r.daily_limit ? <Chip status="proposal">Parent Control</Chip> : null}<StatusChip status={r.status === "active" ? "Active" : "Closed"} /></>,
        summaryFields: r => [
          ["Student", r.student], ["Grade", r.grade], ["Balance", INR(r.balance)],
          ["Daily limit", r.daily_limit ? INR(r.daily_limit) : "No limit"], ["Allowed categories", r.allowed_items || "All"],
          ["Low balance alert", INR(r.low_balance_alert)], ["Parent mobile", r.parent_mobile || "—"], ["Status", r.status],
        ],
        printPath: r => `/api/suite/v2/wallet/${r.id}/statement/print`,
        detailTabs: r => [
          {
            key: "txn", label: "Transactions", content: (
              <table className="w-full text-[12px]">
                <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-2">Date</th><th>Kind</th><th>Detail</th><th className="text-right">Amount</th><th className="text-right">Balance</th><th>Voucher</th></tr></thead>
                <tbody>{(r.wallet_txns || []).map((t: any, i: number) => (
                  <tr key={i} className="border-b border-lx-border/60">
                    <td className="py-2">{dmy(t.txn_date)}</td>
                    <td className="py-2"><Chip status={t.kind === "topup" ? "posted" : t.kind === "refund" ? "watch" : "pending"}>{t.kind.replace("_", " ")}</Chip></td>
                    <td className="py-2">{t.pos_item || t.note || t.mode || "—"}</td>
                    <td className="py-2 text-right tabular-nums">{t.kind === "topup" ? "+" : "−"}{INR(t.amount)}</td>
                    <td className="py-2 text-right tabular-nums">{INR(t.balance_after)}</td>
                    <td className="py-2">{t.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{t.voucher_no}</span> : "—"}</td>
                  </tr>))}</tbody></table>
            ),
          },
        ],
        extraActions: (r) => (
          <>
            <button title="Top up wallet" aria-label="Top up wallet" onClick={(e) => { e.stopPropagation(); setTopup(r); }}
              className="rounded-lg border border-lx-border p-1.5 text-slate-400 transition-colors hover:border-[#B9C8EA] hover:text-lx-navy"><Plus className="h-3.5 w-3.5" /></button>
            <button title="Parent controls" aria-label="Parent controls" onClick={(e) => { e.stopPropagation(); setControls(r); }}
              className="rounded-lg border border-lx-border p-1.5 text-slate-400 transition-colors hover:border-[#B9C8EA] hover:text-lx-navy"><ShieldCheck className="h-3.5 w-3.5" /></button>
            <button title="Print wallet statement" aria-label="Print wallet statement" onClick={(e) => { e.stopPropagation(); printFromUrl(`/api/suite/v2/wallet/${r.id}/statement/print`, `${r.student} — Wallet Statement`); }}
              className="rounded-lg border border-lx-border p-1.5 text-slate-400 transition-colors hover:border-[#B9C8EA] hover:text-lx-navy"><Printer className="h-3.5 w-3.5" /></button>
            <button title="Refund on exit (needs approval)" aria-label="Request refund" onClick={async (e) => {
              e.stopPropagation();
              if (!window.confirm(`Request refund of ${INR(r.balance)} on exit? This goes to the approvals inbox.`)) return;
              try { const out = await api(`/api/suite/v2/wallet/${r.id}/refund`, { method: "POST" }); toastS(out.note || "Refund requested"); }
              catch (err: any) { toastS(err.message || "Failed"); }
            }}
              className="rounded-lg border border-lx-border p-1.5 text-slate-400 transition-colors hover:border-red-300 hover:text-red-500"><RefreshCw className="h-3.5 w-3.5" /></button>
          </>
        ),
      }} />
      <TopupModal wallet={topup} onClose={() => setTopup(null)} />
      <ControlsModal wallet={controls} onClose={() => setControls(null)} />
    </>
  );
}

function TopupModal({ wallet, onClose }: { wallet: any; onClose: () => void }) {
  const [amount, setAmount] = React.useState("500");
  const [mode, setMode] = React.useState("UPI");
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/wallet/topup", { method: "POST", body: JSON.stringify({ student_id: wallet.student_id, amount: Number(amount), mode }) });
      toastS(`Top-up posted — new balance ${INR(r.balance_after)}${r.voucher_no ? ` · voucher ${r.voucher_no}` : ""}`);
      onClose();
    } catch (e: any) { toastS(e.message || "Top-up failed"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={!!wallet} onClose={onClose} title={`Top up — ${wallet?.student}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Amount (${CUR()})`} required><input className={inputCls} value={amount} onChange={e => setAmount(e.target.value)} /></Field>
        <Field label="Mode">
          <Select value={mode} onChange={setMode} options={[{ value: "UPI", label: "UPI (parent)" }, { value: "Bank", label: "Bank transfer" }, { value: "Cash", label: "Cash at office" }]} />
        </Field>
      </div>
      <Banner tone="blue">Top-ups recognise the wallet liability (Dr Bank, Cr 2400 Student Deposits & Wallet) — the money is owed to parents until spent.</Banner>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={Wallet} loading={busy} onClick={submit}>Post top-up</Button>
      </div>
    </Modal>
  );
}

function ControlsModal({ wallet, onClose }: { wallet: any; onClose: () => void }) {
  const [limit, setLimit] = React.useState(wallet?.daily_limit ? String(wallet.daily_limit) : "");
  const [allowed, setAllowed] = React.useState(wallet?.allowed_items || "");
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api(`/api/suite/v2/wallet/${wallet.id}/controls`, {
        method: "POST", body: JSON.stringify({ daily_limit: limit ? Number(limit) : null, allowed_items: allowed || null }),
      });
      toastS(r.note || "Controls updated");
      onClose();
    } catch (e: any) { toastS(e.message || "Failed"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={!!wallet} onClose={onClose} title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#7456C7]" /> Parent Control Wallet — {wallet?.student}</span>}>
      <Banner tone="ai" title="Parents set the rules">Daily spend limits and allowed categories are enforced at the POS — disallowed sales are rejected with a clear message, and parents get instant alerts.</Banner>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={`Daily spend limit (${CUR()})`}><input className={inputCls} value={limit} onChange={e => setLimit(e.target.value)} placeholder="e.g. 300 (blank = no limit)" /></Field>
        <Field label="Allowed categories" hint="Comma-separated from: Snacks, Meals, Healthy, Beverages, Store">
          <input className={inputCls} value={allowed} onChange={e => setAllowed(e.target.value)} placeholder="e.g. Snacks,Healthy,Beverages" />
        </Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={ShieldCheck} loading={busy} onClick={submit}>Save controls</Button>
      </div>
    </Modal>
  );
}

function PosCounter() {
  const { data, loading } = useApi<any>("/api/suite/v2/wallet/overview", []);
  const { data: walletsData } = useApi<any>("/api/suite/v2/wallet/wallets?limit=100", []);
  const [studentId, setStudentId] = React.useState("");
  const [itemId, setItemId] = React.useState("");
  const [qty, setQty] = React.useState("1");
  const [busy, setBusy] = React.useState(false);
  const [last, setLast] = React.useState<any>(null);
  const wallets = walletsData?.rows || [];
  const selected = wallets.find((w: any) => String(w.id) === studentId);
  const item = (data?.pos_items || []).find((x: any) => String(x.id) === itemId);
  const sale = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/wallet/pos-sale", { method: "POST", body: JSON.stringify({ student_id: selected.student_id, item_id: Number(itemId), qty: Number(qty || 1) }) });
      setLast(r); toastS(`Sale posted ${INR(r.amount)} — balance ${INR(r.balance_after)}${r.voucher_no ? ` · ${r.voucher_no}` : ""}`);
    } catch (e: any) { toastS(e.message || "Sale rejected"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Panel title="Canteen / store POS" subtitle="Wallet sale with Parent Control enforcement — limits and allowed categories checked before the sale">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Student wallet" className="sm:col-span-2">
            <Select value={studentId} onChange={setStudentId} placeholder="Select student"
              options={wallets.map((w: any) => ({ value: String(w.id), label: `${w.student} — ${INR(w.balance)}${w.daily_limit ? ` (limit ${INR(w.daily_limit)})` : ""}` }))} />
          </Field>
          <Field label="Item">
            <Select value={itemId} onChange={setItemId} placeholder="Select item"
              options={(data?.pos_items || []).map((i: any) => ({ value: String(i.id), label: `${i.name} — ${INR(i.price)}` }))} />
          </Field>
          <Field label="Qty"><input className={inputCls} value={qty} onChange={e => setQty(e.target.value)} /></Field>
        </div>
        {selected && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-[#F8FAFE] px-3 py-2 text-[12px]">
            <b className="text-lx-navy">{selected.student}</b>
            <span className="text-slate-500">balance {INR(selected.balance)}</span>
            {selected.daily_limit ? <Chip status="proposal">Daily limit {INR(selected.daily_limit)}</Chip> : null}
            {selected.allowed_items ? <Chip status="proposal">Allowed: {selected.allowed_items}</Chip> : <Chip>All categories</Chip>}
            {item && <span className="ml-auto font-semibold text-lx-navy">Sale: {qty} × {INR(item.price)} = {INR(Number(item.price) * Number(qty || 1))}</span>}
          </div>
        )}
        <div className="mt-3 flex justify-end">
          <Button icon={Utensils} loading={busy} disabled={!studentId || !itemId} onClick={sale}>Post sale</Button>
        </div>
        {last && <Banner tone="success" title="Sale posted">Amount {INR(last.amount)} · new balance {INR(last.balance_after)}{last.voucher_no ? ` · voucher ${last.voucher_no}` : ""}{last.low_balance ? " · low-balance alert sent to the parent" : ""}</Banner>}
      </Panel>
    </div>
  );
}

function HostelTab() {
  const { data, loading } = useApi<any>("/api/suite/v2/wallet/overview", []);
  return (
    <div className="space-y-4">
      <Panel title="Hostel rooms" subtitle="Block-wise occupancy from live allocations">
        <DataTable rows={data?.rooms || []} columns={[
          { key: "room_no", label: "Room", render: (r: any) => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.room_no}</span> },
          { key: "block", label: "Block" },
          { key: "capacity", label: "Capacity" },
          { key: "boarders", label: "Boarders", render: (r: any) => `${r.allocated ?? r.occupied} / ${r.capacity}` },
          { key: "status", label: "Status", render: (r: any) => <StatusChip status={r.status === "active" ? "Active" : r.status} /> },
        ]} />
      </Panel>
      <Panel title="Mess plans" subtitle="Monthly billing posts to each boarder's wallet on the 5th">
        <DataTable rows={data?.mess_plans || []} columns={[
          { key: "name", label: "Plan", render: (r: any) => <span className="font-medium text-lx-navy">{r.name}</span> },
          { key: "monthly_fee", label: "Monthly fee", render: (r: any) => <b className="tabular-nums text-lx-navy">{INR(r.monthly_fee)}</b> },
          { key: "active", label: "Status", render: (r: any) => <StatusChip status={r.active ? "Active" : "Inactive"} /> },
        ]} />
        <p className="mt-2 text-[11.5px] text-slate-400">Mess present today: <b className="text-lx-navy">{data?.mess_attendance_today ?? 0}</b> meals.</p>
      </Panel>
    </div>
  );
}
