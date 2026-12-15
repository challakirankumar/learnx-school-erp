"use client";
import { CUR } from "@/lib/school/locale";
// M2 Procurement & Store (Volume 2 §13) — indents with budget check and Price
// Memory, POs with authority-matrix approval, GRN accruals, vendor bills, stock
// register, issues to departments, smart reorder and reports.
import * as React from "react";
import { Package, Plus, ClipboardCheck, History, TrendingDown, Printer } from "lucide-react";
import { printFromUrl } from "@/lib/school/print";
import { api } from "@/lib/school/api";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState,
} from "./kit";

export function StoreModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Procurement & Purchase" icon={Package}
      description="Buy, receive, store, issue and pay with control — indents to three-way match, Price Memory on every line, stock that ties to the ledger."
      tabs={[
        { key: "overview", label: "Overview" }, { key: "indents", label: "Indents" }, { key: "pos", label: "Purchase Orders" },
        { key: "grns", label: "GRNs" }, { key: "bills", label: "Vendor Bills" }, { key: "items", label: "Stock Register" },
        { key: "quotes", label: "Quotes" }, { key: "stocktake", label: "Stocktake" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <StoreOverview />}
      {tab === "indents" && <IndentsRegister />}
      {tab === "pos" && <PoRegister />}
      {tab === "grns" && <GrnRegister />}
      {tab === "bills" && <BillsRegister />}
      {tab === "items" && <ItemsRegister />}
      {tab === "quotes" && <QuotesRegister />}
      {tab === "stocktake" && <StocktakeTab />}
      {tab === "reports" && <ReportsTab module="store" />}
      {tab === "audit" && <AuditTab module="store" />}
      {tab === "docs" && <DocsTab module="store" />}
    </ModuleShell>
  );
}

function StoreOverview() {
  const { data, loading } = useApi<any>("/api/suite/v2/store/overview", []);
  const k = data?.kpis;
  if (loading) return <LoadingSkeleton rows={5} />;
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Stock items", value: k?.items ?? "—", icon: <Package className="h-5 w-5" /> },
        { label: "Stock value", value: INR(k?.stock_value), tone: "green", sub: "Weighted average" },
        { label: "Below reorder", value: k?.below_reorder ?? 0, tone: (k?.below_reorder || 0) > 0 ? "orange" : "green", sub: "Smart reorder suggestions below" },
        { label: "Open POs / pending bills", value: <span>{k?.open_pos} <span className="text-slate-300">/</span> {k?.pending_bills}</span>, tone: "purple" },
      ]} />
      <Panel title={<span className="flex items-center gap-2"><TrendingDown className="h-4 w-4 text-orange-500" /> Smart reorder</span>}
        subtitle="Suggested quantities from quarterly consumption — one click to an indent">
        {(data?.reorder || []).length === 0 ? <EmptyState title="Nothing below reorder level" description="Every item is above its reorder point." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead><tr className="border-b border-[#D8E0EF] text-left text-[10.5px] uppercase tracking-wide text-slate-400">
                <th className="px-3 py-2">Item</th><th className="px-3 py-2">On hand</th><th className="px-3 py-2">Reorder at</th><th className="px-3 py-2">90-day use</th><th className="px-3 py-2 text-right">Suggested qty</th><th className="px-3 py-2 text-right">Est. value</th>
              </tr></thead>
              <tbody>
                {data.reorder.map((i: any) => (
                  <tr key={i.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2 font-medium text-lx-navy">{i.name}<span className="block text-[10.5px] text-slate-400">{i.sku} · {i.category}</span></td>
                    <td className="px-3 py-2 text-slate-600">{i.stock_qty}</td>
                    <td className="px-3 py-2 text-slate-600">{i.reorder_level}</td>
                    <td className="px-3 py-2 text-slate-600">{i.quarterly_consumption}</td>
                    <td className="px-3 py-2 text-right font-bold text-lx-navy">{i.suggested_qty}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{INR(i.suggested_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Banner tone="blue" title="Price Memory">{data?.price_memory_note}</Banner>
    </div>
  );
}

function IndentsRegister() {
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState<any[]>([]);
  React.useEffect(() => { api<any>("/api/suite/v2/store/items?limit=100").then(r => setItems(r.rows || [])).catch(() => { }); }, []);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "store/indents",
        searchPlaceholder: "Search indent no, department, requester…",
        filters: [{ key: "status", label: "statuses", options: [{ value: "draft", label: "Draft" }, { value: "approved", label: "Approved" }, { value: "ordered", label: "Ordered" }, { value: "fulfilled", label: "Fulfilled" }, { value: "cancelled", label: "Cancelled" }] }],
        columns: [
          { key: "indent_no", label: "Indent", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.indent_no}</span> },
          { key: "department", label: "Department" },
          { key: "notes", label: "Purpose" },
          { key: "budget_head", label: "Budget head", render: r => <span className="text-[11.5px] text-slate-500">{r.budget_head || "—"}</span> },
          { key: "needed_by", label: "Needed by", render: r => dmy(r.needed_by) },
          { key: "requested_by", label: "By" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ],
        rowTitle: r => r.indent_no,
        rowChips: r => <><Chip>{r.department}</Chip><StatusChip status={r.status} /></>,
        summaryFields: r => [["Indent", r.indent_no], ["Department", r.department], ["Purpose", r.notes], ["Budget head", r.budget_head], ["Needed by", dmy(r.needed_by)], ["Requested by", r.requested_by], ["Status", r.status]],
        detailTabs: r => [
          {
            key: "lines", label: "Lines & Price Memory", content: (
              <div className="space-y-2">
                {(r.lines?.lines || []).map((l: any, i: number) => (
                  <div key={i} className="rounded-xl border border-lx-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-lx-navy">{l.name}</span>
                      <span className="text-[12.5px] font-bold tabular-nums text-lx-navy">{l.qty} × {INR(l.rate)}</span>
                    </div>
                    {(l.price_memory || []).length ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide text-[#7456C7]"><History className="h-3 w-3" /> Price Memory</span>
                        {l.price_memory.map((p: any, j: number) => (
                          <span key={j} className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#7456C7]">{INR(p.rate)} · {dmy(p.date)}</span>
                        ))}
                      </div>
                    ) : <p className="mt-1 text-[11px] text-slate-400">No purchase history for this item yet.</p>}
                  </div>
                ))}
                {r.lines?.total ? <div className="rounded-lg bg-slate-50 px-3 py-2 text-right text-[12.5px] font-bold text-lx-navy">Indent total: {INR(r.lines.total)}</div> : null}
              </div>
            ),
          },
        ],
        cancel: { label: "Cancel indent", reasonHint: "e.g. Requirement withdrawn by the department" },
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>New indent</Button>,
      }} />
      <IndentCreateModal open={open} onClose={() => setOpen(false)} items={items} />
    </>
  );
}

function IndentCreateModal({ open, onClose, items }: { open: boolean; onClose: () => void; items: any[] }) {
  const [department, setDepartment] = React.useState("Academics");
  const [neededBy, setNeededBy] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [lines, setLines] = React.useState<{ item_id: string; qty: string }[]>([{ item_id: "", qty: "" }]);
  const [busy, setBusy] = React.useState(false);
  const addLine = () => setLines([...lines, { item_id: "", qty: "" }]);
  const submit = async () => {
    setBusy(true);
    try {
      const payload = {
        department, needed_by: neededBy || undefined, notes: notes || undefined,
        lines: lines.filter(l => l.item_id && Number(l.qty) > 0).map(l => {
          const it = items.find(x => String(x.id) === l.item_id);
          return { item_id: Number(l.item_id), name: it?.name, qty: Number(l.qty), rate: it?.avg_cost };
        }),
      };
      if (!payload.lines.length) throw new Error("Add at least one line with a quantity");
      const r = await api("/api/suite/v2/store/indents", { method: "POST", body: JSON.stringify(payload) });
      toastS(`Indent ${r.indent_no} raised — Price Memory captured for every line (total ${INR(r.total)})`);
      onClose(); setLines([{ item_id: "", qty: "" }]); setNotes(""); setNeededBy("");
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New indent" wide>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Department" required>
          <Select value={department} onChange={setDepartment} options={[
            { value: "Academics", label: "Academics" }, { value: "Administration", label: "Administration" }, { value: "Sports", label: "Sports" }, { value: "Transport", label: "Transport" }]} />
        </Field>
        <Field label="Needed by"><input type="date" className={inputCls} value={neededBy} onChange={e => setNeededBy(e.target.value)} /></Field>
        <Field label="Purpose / notes"><input className={inputCls} value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Term 2 lab consumables" /></Field>
      </div>
      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Lines</span>
          <Button size="sm" variant="outline" icon={Plus} onClick={addLine}>Add line</Button>
        </div>
        {lines.map((l, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Select value={l.item_id} onChange={v => setLines(lines.map((x, j) => j === i ? { ...x, item_id: v } : x))} placeholder="Select item" className="min-w-[220px] flex-1"
              options={items.map(it => ({ value: String(it.id), label: `${it.name} (on hand ${it.stock_qty})` }))} />
            <input className={`${inputCls} w-24`} placeholder="Qty" value={l.qty} onChange={e => setLines(lines.map((x, j) => j === i ? { ...x, qty: e.target.value } : x))} />
            <span className="w-24 text-right text-[12px] text-slate-500">{(() => { const it = items.find(x => String(x.id) === l.item_id); return it ? INR((it.avg_cost || 0) * (Number(l.qty) || 0)) : "—"; })()}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={ClipboardCheck} loading={busy} onClick={submit}>Raise indent</Button>
      </div>
    </Modal>
  );
}

function PoRegister() {
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState<any[]>([]);
  const [vendors, setVendors] = React.useState<any[]>([]);
  React.useEffect(() => {
    api<any>("/api/suite/v2/store/items?limit=100").then(r => setItems(r.rows || [])).catch(() => { });
    api<any>("/api/suite/v2/master-data/parties?party_type=vendor&limit=50").then(r => setVendors(r.rows || [])).catch(() => { });
  }, []);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "store/pos",
        searchPlaceholder: "Search PO no, vendor…",
        filters: [{ key: "status", label: "statuses", options: [{ value: "draft", label: "Draft (needs approval)" }, { value: "approved", label: "Approved" }, { value: "received", label: "Received" }, { value: "cancelled", label: "Cancelled" }] }],
        columns: [
          { key: "po_no", label: "PO", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.po_no}</span> },
          { key: "vendor", label: "Vendor" },
          { key: "po_date", label: "Date", render: r => dmy(r.po_date) },
          { key: "total", label: "Total", render: r => <b className="tabular-nums text-lx-navy">{INR(r.total)}</b> },
          { key: "gst", label: "GST", render: r => INR(r.gst) },
          { key: "approved_by", label: "Approved by", render: r => r.approved_by || "—" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ],
        rowTitle: r => r.po_no,
        rowChips: r => <><Chip>{r.vendor || "Vendor"}</Chip><StatusChip status={r.status} /></>,
        summaryFields: r => [["PO", r.po_no], ["Vendor", r.vendor || "—"], ["Date", dmy(r.po_date)], ["Total", INR(r.total)], ["GST", INR(r.gst)], ["Approved by", r.approved_by || "pending"], ["Status", r.status]],
        printPath: r => `/api/suite/v2/store/pos/${r.id}/print`,
        detailTabs: r => [
          {
            key: "lines", label: "Lines", content: (
              <table className="w-full text-[12px]">
                <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-2">#</th><th>Item</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
                <tbody>{(r.lines || []).map((l: any, i: number) => (
                  <tr key={i} className="border-b border-lx-border/60">
                    <td className="py-2">{i + 1}</td><td className="py-2 font-medium text-lx-navy">{l.name}</td>
                    <td className="py-2 text-right">{l.qty}</td><td className="py-2 text-right">{INR(l.rate)}</td><td className="py-2 text-right tabular-nums">{INR(l.amount)}</td>
                  </tr>))}
                  <tr className="border-t-2 border-lx-navy font-bold"><td colSpan={4} className="py-2 text-right">Total</td><td className="py-2 text-right tabular-nums">{INR((r.lines || []).reduce((s: number, l: any) => s + (l.amount || 0), 0))}</td></tr>
                </tbody></table>
            ),
          },
        ],
        cancel: { label: "Cancel PO", reasonHint: "e.g. Vendor withdrew the quote" },
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>New PO</Button>,
      }} />
      <PoCreateModal open={open} onClose={() => setOpen(false)} items={items} vendors={vendors} />
    </>
  );
}

function PoCreateModal({ open, onClose, items, vendors }: { open: boolean; onClose: () => void; items: any[]; vendors: any[] }) {
  const [vendor, setVendor] = React.useState("");
  const [lines, setLines] = React.useState<{ item_id: string; qty: string; rate: string }[]>([{ item_id: "", qty: "", rate: "" }]);
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const payload = {
        vendor_party_id: Number(vendor),
        lines: lines.filter(l => l.item_id && Number(l.qty) > 0).map(l => ({ item_id: Number(l.item_id), name: items.find(x => String(x.id) === l.item_id)?.name, qty: Number(l.qty), rate: Number(l.rate) })),
      };
      if (!payload.vendor_party_id) throw new Error("Select a vendor");
      if (!payload.lines.length) throw new Error("Add at least one line");
      const r = await api("/api/suite/v2/store/pos", { method: "POST", body: JSON.stringify(payload) });
      toastS(`PO ${r.po_no} raised (${INR(r.total)}) — approval requested from the Principal`);
      onClose(); setLines([{ item_id: "", qty: "", rate: "" }]); setVendor("");
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New purchase order" wide>
      <Banner tone="blue">Every PO goes to the universal approvals inbox — the Principal approves before it is issued to the vendor.</Banner>
      <div className="mt-3 grid gap-3">
        <Field label="Vendor" required>
          <Select value={vendor} onChange={setVendor} placeholder="Select vendor" options={vendors.map(v => ({ value: String(v.id), label: v.display_name }))} />
        </Field>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Lines</span>
            <Button size="sm" variant="outline" icon={Plus} onClick={() => setLines([...lines, { item_id: "", qty: "", rate: "" }])}>Add line</Button>
          </div>
          {lines.map((l, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Select value={l.item_id} onChange={v => { const it = items.find(x => String(x.id) === v); setLines(lines.map((x, j) => j === i ? { ...x, item_id: v, rate: String(it?.avg_cost || "") } : x)); }}
                placeholder="Select item" className="min-w-[200px] flex-1" options={items.map(it => ({ value: String(it.id), label: it.name }))} />
              <input className={`${inputCls} w-20`} placeholder="Qty" value={l.qty} onChange={e => setLines(lines.map((x, j) => j === i ? { ...x, qty: e.target.value } : x))} />
              <input className={`${inputCls} w-28`} placeholder={`Rate ${CUR()}`} value={l.rate} onChange={e => setLines(lines.map((x, j) => j === i ? { ...x, rate: e.target.value } : x))} />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={ClipboardCheck} loading={busy} onClick={submit}>Raise PO</Button>
      </div>
    </Modal>
  );
}

function GrnRegister() {
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState<any[]>([]);
  React.useEffect(() => { api<any>("/api/suite/v2/store/pos?status=approved&limit=50").then(r => setPos(r.rows || [])).catch(() => { }); }, []);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "store/grns",
        searchPlaceholder: "Search GRN no, invoice, vendor…",
        columns: [
          { key: "grn_no", label: "GRN", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.grn_no}</span> },
          { key: "po_no", label: "Against PO", render: r => r.po_no ? <span className="font-mono text-[11.5px] text-[#4169C9]">{r.po_no}</span> : "Direct" },
          { key: "vendor", label: "Vendor" },
          { key: "invoice_no", label: "Invoice" },
          { key: "grn_date", label: "Received", render: r => dmy(r.grn_date) },
          { key: "total", label: "Value", render: r => <b className="tabular-nums text-lx-navy">{INR(r.total)}</b> },
          { key: "voucher_no", label: "Accrual voucher", render: r => r.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.voucher_no}</span> : "—" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ],
        rowTitle: r => r.grn_no,
        rowChips: r => <Chip>GRN</Chip>,
        summaryFields: r => [["GRN", r.grn_no], ["Against PO", r.po_no || "Direct"], ["Vendor", r.vendor || "—"], ["Invoice", r.invoice_no || "—"], ["Received", dmy(r.grn_date)], ["Value", INR(r.total)], ["Accrual voucher", r.voucher_no || "—"], ["Received by", r.received_by]],
        detailTabs: r => [
          {
            key: "lines", label: "Received lines", content: (
              <table className="w-full text-[12px]">
                <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-2">Item</th><th className="text-right">Ordered</th><th className="text-right">Received</th><th className="text-right">Rate</th><th className="text-right">Value</th></tr></thead>
                <tbody>{(r.lines || []).map((l: any, i: number) => (
                  <tr key={i} className="border-b border-lx-border/60">
                    <td className="py-2 font-medium text-lx-navy">{l.name}</td>
                    <td className="py-2 text-right">{l.qty ?? "—"}</td>
                    <td className="py-2 text-right">{l.received ?? l.qty ?? "—"}</td>
                    <td className="py-2 text-right">{INR(l.rate)}</td>
                    <td className="py-2 text-right tabular-nums">{INR((l.received ?? l.qty ?? 0) * (l.rate || 0))}</td>
                  </tr>))}</tbody></table>
            ),
          },
        ],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Receive goods (GRN)</Button>,
      }} />
      <GrnCreateModal open={open} onClose={() => setOpen(false)} pos={pos} />
    </>
  );
}

function GrnCreateModal({ open, onClose, pos }: { open: boolean; onClose: () => void; pos: any[] }) {
  const [po, setPo] = React.useState("");
  const [invoice, setInvoice] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const selected = pos.find(p => String(p.id) === po);
  const submit = async () => {
    if (!selected) return toastS("Select an approved PO");
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/store/grns", { method: "POST", body: JSON.stringify({ po_id: selected.id, vendor_party_id: selected.vendor_party_id, invoice_no: invoice || undefined, lines: JSON.parse(selected.lines_json || "[]") }) });
      toastS(`GRN ${r.grn_no} posted — stock updated, accrual voucher ${r.voucher_no}`);
      onClose(); setPo(""); setInvoice("");
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Receive goods — GRN">
      <Banner tone="blue">Receiving posts the GRN accrual (Dr Stock, Cr Vendor Payable) and moves stock in — partial receipts supported per line after creation.</Banner>
      <div className="mt-3 grid gap-3">
        <Field label="Against approved PO" required>
          <Select value={po} onChange={setPo} placeholder="Select PO" options={pos.map(p => ({ value: String(p.id), label: `${p.po_no} — ${p.vendor || "vendor"} (${INR(p.total)})` }))} />
        </Field>
        {selected && (
          <Panel title="PO lines to receive">
            {(JSON.parse(selected.lines_json || "[]") as any[]).map((l, i) => (
              <div key={i} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-[12px] last:border-0">
                <span className="text-lx-navy">{l.name}</span>
                <span className="tabular-nums text-slate-500">{l.qty} × {INR(l.rate)}</span>
              </div>
            ))}
          </Panel>
        )}
        <Field label="Vendor invoice no"><input className={inputCls} value={invoice} onChange={e => setInvoice(e.target.value)} placeholder="e.g. INV/8821" /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={ClipboardCheck} loading={busy} disabled={!po} onClick={submit}>Post GRN</Button>
      </div>
    </Modal>
  );
}

function BillsRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "store/bills",
      searchPlaceholder: "Search bill no, vendor…",
      filters: [{ key: "status", label: "statuses", options: [{ value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "paid", label: "Paid" }] }],
      columns: [
        { key: "bill_no", label: "Bill", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.bill_no}</span> },
        { key: "vendor", label: "Vendor" },
        { key: "grn_no", label: "GRN", render: r => r.grn_no ? <span className="font-mono text-[11.5px] text-[#4169C9]">{r.grn_no}</span> : "—" },
        { key: "bill_date", label: "Date", render: r => dmy(r.bill_date) },
        { key: "amount", label: "Amount", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
        { key: "due_date", label: "Due", render: r => dmy(r.due_date) },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
      ],
      rowTitle: r => r.bill_no,
      rowChips: r => <StatusChip status={r.status} />,
      summaryFields: r => [["Bill", r.bill_no], ["Vendor", r.vendor || "—"], ["GRN", r.grn_no || "—"], ["Date", dmy(r.bill_date)], ["Amount", INR(r.amount)], ["Due", dmy(r.due_date)], ["Status", r.status]],
    }} />
  );
}

function ItemsRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "store/items",
      searchPlaceholder: "Search SKU, name, category…",
      filters: [{ key: "category", label: "categories", options: [{ value: "Uniform", label: "Uniform" }, { value: "Stationery", label: "Stationery" }, { value: "Laboratory", label: "Laboratory" }, { value: "Sports", label: "Sports" }, { value: "Housekeeping", label: "Housekeeping" }, { value: "IT", label: "IT" }] }],
      columns: [
        { key: "sku", label: "SKU", render: r => <span className="font-mono text-[11.5px] font-semibold text-[#4169C9]">{r.sku}</span> },
        { key: "name", label: "Item" },
        { key: "category", label: "Category", render: r => <Chip>{r.category}</Chip> },
        { key: "stock_qty", label: "On hand", render: r => <b className={r.stock_qty < r.reorder_level ? "text-orange-600" : "text-lx-navy"}>{r.stock_qty}</b> },
        { key: "reorder_level", label: "Reorder at" },
        { key: "avg_cost", label: "Avg cost", render: r => INR(r.avg_cost) },
        { key: "value", label: "Value", render: r => <span className="tabular-nums text-slate-600">{INR((r.stock_qty || 0) * (r.avg_cost || 0))}</span> },
      ],
      rowTitle: r => r.name,
      rowChips: r => <><Chip>{r.category}</Chip>{r.stock_qty < r.reorder_level ? <Chip status="watch">Below reorder</Chip> : null}</>,
      summaryFields: r => [["SKU", r.sku], ["Item", r.name], ["Category", r.category], ["On hand", `${r.stock_qty} ${r.unit || ""}`], ["Reorder level", r.reorder_level], ["Avg cost", INR(r.avg_cost)], ["Stock value", INR((r.stock_qty || 0) * (r.avg_cost || 0))], ["Owner dept", r.department]],
      detailTabs: r => [
        {
          key: "mem", label: "Price Memory", content: (
            <div className="space-y-2">
              <p className="text-[11.5px] text-slate-400">The last three purchase prices and vendors — shown automatically while raising an indent.</p>
              {(r.price_memory || []).length ? r.price_memory.map((p: any, i: number) => (
                <div key={i} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                  <span className="text-lx-navy">{dmy(p.date)} · {p.vendor}</span>
                  <b className="tabular-nums text-lx-navy">{INR(p.rate)}</b>
                </div>)) : <p className="text-[12px] text-slate-400">No purchase history yet.</p>}
            </div>
          ),
        },
        {
          key: "mov", label: "Movements", content: (
            <table className="w-full text-[12px]">
              <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-2">Date</th><th>Kind</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th>Dept / ref</th></tr></thead>
              <tbody>{(r.movements || []).map((m: any, i: number) => (
                <tr key={i} className="border-b border-lx-border/60">
                  <td className="py-2">{dmy(m.move_date)}</td>
                  <td className="py-2"><Chip status={m.kind === "issue" ? "pending" : "posted"}>{m.kind}</Chip></td>
                  <td className="py-2 text-right">{m.qty}</td><td className="py-2 text-right">{INR(m.rate)}</td>
                  <td className="py-2 text-slate-500">{[m.department, m.ref_no].filter(Boolean).join(" · ") || "—"}</td>
                </tr>))}</tbody></table>
          ),
        },
      ],
    }} />
  );
}

/* ==== §13 M2 additions: Quotes & comparative statement + Stocktake ==== */
/* Quotes register — every quote against an indent; the Preview Drawer shows the
   comparative view (peers ranked by amount); the comparative statement prints
   through the Document Studio with L1 marked. */
function QuotesRegister() {
  const [comparative, setComparative] = React.useState<any>(null);
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "store/quotes",
        searchPlaceholder: "Search quote no, vendor, indent…",
        filters: [{ key: "status", label: "statuses", options: [{ value: "received", label: "Received" }, { value: "shortlisted", label: "Shortlisted" }] }],
        columns: [
          { key: "quote_no", label: "Quote", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.quote_no}</span> },
          { key: "vendor", label: "Vendor", render: r => <span className="font-medium text-lx-navy">{r.vendor || "—"}</span> },
          { key: "indent_no", label: "Indent", render: r => <span className="font-mono text-[11px] text-slate-500">{r.indent_no}</span> },
          { key: "department", label: "Department" },
          { key: "quote_date", label: "Date", render: r => dmy(r.quote_date) },
          { key: "amount", label: "Amount", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b>,
          },
          { key: "gst", label: "GST", render: r => <span className="tabular-nums text-slate-500">{INR(r.gst)}</span> },
          { key: "delivery_days", label: "Delivery", render: r => r.delivery_days != null ? `${r.delivery_days} days` : "—" },
        ],
        rowTitle: r => `${r.quote_no} — ${r.vendor || "Vendor"}`,
        rowChips: r => <><Chip>{r.indent_no}</Chip>{(r.comparative || []).length >= 2 && r.amount === Math.min(...(r.comparative || []).map((c: any) => c.amount).concat(r.amount)) ? <Chip status="paid">L1 lowest</Chip> : null}</>,
        summaryFields: r => [
          ["Quote", r.quote_no], ["Vendor", r.vendor || "—"], ["Indent", r.indent_no], ["Department", r.department],
          ["Date", dmy(r.quote_date)], ["Amount", INR(r.amount)], ["GST", INR(r.gst)],
          ["Total", INR((r.amount || 0) + (r.gst || 0))], ["Delivery", r.delivery_days != null ? `${r.delivery_days} days` : "—"],
        ],
        detailTabs: r => [
          {
            key: "comparative", label: "Comparative statement", content: (
              <div className="space-y-2">
                <p className="text-[11.5px] text-slate-400">Every quote received against {r.indent_no} — the lowest is L1. Print the signed comparative statement for the purchase file.</p>
                <table className="w-full text-[12px]">
                  <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Quote</th><th>Vendor</th><th className="text-right">Amount</th><th className="text-right">Delivery</th><th>Remarks</th></tr></thead>
                  <tbody>
                    <tr className="border-b border-slate-100 bg-emerald-50/40 font-semibold">
                      <td className="py-1.5 font-mono">{r.quote_no}</td><td>{r.vendor || "—"} (this quote)</td>
                      <td className="text-right tabular-nums">{INR(r.amount)}</td><td className="text-right">{r.delivery_days ?? "—"} days</td><td>L1 candidate</td>
                    </tr>
                    {(r.comparative || []).map((c: any, i: number) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0">
                        <td className="py-1.5 font-mono">{c.quote_no}</td><td>{c.vendor || "—"}</td>
                        <td className="text-right tabular-nums">{INR(c.amount)}</td><td className="text-right">{c.delivery_days ?? "—"} days</td><td>{c.quote_no}</td>
                      </tr>))}
                  </tbody>
                </table>
              </div>
            ),
          },
        ],
        create: <Button size="sm" variant="outline" icon={ClipboardCheck} onClick={() => { api<any>("/api/suite/v2/store/quotes/comparative").then(setComparative).catch(() => { }); setOpen(true); }}>Comparative statement</Button>,
      }} />
      <Modal open={open} onClose={() => setOpen(false)} title="Comparative Statement of Quotes" eyebrow="Procurement & Store">
        {comparative ? (
          <div className="space-y-3">
            <Banner tone="blue" title={comparative.indent ? `Indent ${comparative.indent.indent_no} · ${comparative.indent.department}` : "No indent"}>
              {comparative.note}
            </Banner>
            <table className="w-full text-[12px]">
              <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Quote</th><th>Vendor</th><th className="text-right">Amount</th><th className="text-right">GST</th><th className="text-right">Total</th><th className="text-right">Delivery</th></tr></thead>
              <tbody>{(comparative.quotes || []).map((q: any, i: number) => (
                <tr key={i} className={`border-b border-slate-100 last:border-0 ${comparative.lowest_quote && q.quote_no === comparative.lowest_quote.quote_no ? "bg-emerald-50/40 font-semibold" : ""}`}>
                  <td className="py-1.5 font-mono">{q.quote_no}{comparative.lowest_quote && q.quote_no === comparative.lowest_quote.quote_no ? <span className="ml-1.5 rounded bg-emerald-100 px-1 py-px text-[10px] font-bold text-emerald-700">L1</span> : null}</td><td>{q.vendor || "—"}</td>
                  <td className="text-right tabular-nums">{INR(q.amount)}</td><td className="text-right tabular-nums">{INR(q.gst)}</td>
                  <td className="text-right tabular-nums">{INR((q.amount || 0) + (q.gst || 0))}</td><td className="text-right">{q.delivery_days ?? "—"} days</td>
                </tr>))}</tbody>
            </table>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl("/api/suite/v2/store/quotes/comparative/print", "Comparative Statement — Print")}>Print / PDF</Button>
            </div>
          </div>
        ) : <LoadingSkeleton rows={4} />}
      </Modal>
    </>
  );
}

/* Stocktake — start a count (snapshots book quantities), record counted quantities,
   close with the variance report; adjustments land as stock movements. */
function StocktakeTab() {
  const [nonce, setNonce] = React.useState(0);
  const { data, loading } = useApi<any>(`/api/suite/v2/store/stocktakes?limit=25&nonce=${nonce}`, [nonce]);
  const [openId, setOpenId] = React.useState<number | null>(null);
  const rows = data?.rows || [];
  const openTake = rows.find((t: any) => t.id === openId && t.status === "open");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#D8E0EF] bg-white p-3">
        <p className="text-[12px] text-slate-500">Book vs counted quantities — variance posts as stock movements; the signed variance sheet prints for the audit file.</p>
        <div className="ml-auto">
          <Button size="sm" icon={Plus} onClick={async () => {
            try { const r = await api("/api/suite/v2/store/stocktakes", { method: "POST", body: JSON.stringify({}) }); toastS(`Stocktake ${r.take_no || ""} started — ${r.lines || 0} items to count`); setNonce(n => n + 1); }
            catch (e: any) { toastS(e.message || "Could not start"); }
          }}>Start stocktake</Button>
        </div>
      </div>
      {loading && !data ? <LoadingSkeleton rows={4} /> : rows.length === 0 ? <EmptyState title="No stocktakes yet" description="Start a count to snapshot the stock register." /> : (
        <div className="space-y-2">
          {rows.map((t: any) => (
            <div key={t.id} className="rounded-xl border border-[#D8E0EF] bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] font-bold text-lx-navy">{t.take_no}</span>
                <Chip>{dmy(t.take_date)}</Chip>
                <StatusChip status={t.status === "open" ? "Open" : "Closed"} />
                {t.status === "closed" && t.variance_value != null ? (
                  <Chip status={Math.abs(t.variance_value) > 5000 ? "overdue" : "paid"}>Variance {INR(t.variance_value)}</Chip>
                ) : null}
                <div className="ml-auto flex gap-2">
                  {t.status === "open" ? <Button size="sm" variant="outline" onClick={() => setOpenId(t.id)}>Count</Button> : null}
                  <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl("/api/suite/v2/store/stocktakes/print", `Stocktake ${t.take_no} — Variance`)}>Variance sheet</Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {openTake ? <StocktakeCountPanel takeId={openTake.id} takeNo={openTake.take_no} onDone={() => { setOpenId(null); setNonce(n => n + 1); }} /> : null}
    </div>
  );
}

function StocktakeCountPanel({ takeId, takeNo, onDone }: { takeId: number; takeNo: string; onDone: () => void }) {
  const { data } = useApi<any>(`/api/suite/v2/store/stocktakes/${takeId}`, []);
  const [counts, setCounts] = React.useState<Record<number, string>>({});
  const [busy, setBusy] = React.useState(false);
  const lines = data?.row?.lines || [];
  const counted = lines.filter((l: any) => counts[l.item_id] != null && counts[l.item_id] !== "").length;
  const submit = async () => {
    setBusy(true);
    try {
      for (const l of lines) {
        const v = counts[l.item_id];
        if (v == null || v === "") continue;
        await api(`/api/suite/v2/store/stocktakes/${takeId}/record`, { method: "POST", body: JSON.stringify({ item_id: l.item_id, counted_qty: Number(v) }) });
      }
      const r = await api(`/api/suite/v2/store/stocktakes/${takeId}/close`, { method: "POST", body: JSON.stringify({}) });
      toastS(`Stocktake ${takeNo} closed — variance ${INR(r.variance_value || 0)}. ${r.note || ""}`);
      onDone();
    } catch (e: any) { toastS(e.message || "Could not close"); }
    finally { setBusy(false); }
  };
  return (
    <Panel title={`Count sheet — ${takeNo}`} subtitle={`${counted} of ${lines.length} items entered`}>
      <div className="max-h-96 overflow-y-auto">
        <table className="w-full text-[12px]">
          <thead className="sticky top-0 bg-white"><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">SKU</th><th>Item</th><th className="text-right">Book qty</th><th className="text-right">Counted</th><th className="text-right">Variance</th></tr></thead>
          <tbody>{lines.map((l: any) => {
            const v = counts[l.item_id];
            const variance = v != null && v !== "" ? Number(v) - l.book_qty : null;
            return (
              <tr key={l.item_id} className="border-b border-slate-100 last:border-0">
                <td className="py-1.5 font-mono">{l.sku}</td><td>{l.name}</td>
                <td className="text-right tabular-nums">{l.book_qty}</td>
                <td className="text-right">
                  <input className="h-7 w-20 rounded-md border border-lx-border px-2 text-right text-[12px]" inputMode="numeric" value={v ?? ""} placeholder={String(l.book_qty)}
                    onChange={(e) => setCounts({ ...counts, [l.item_id]: e.target.value })} aria-label={`Counted quantity for ${l.name}`} />
                </td>
                <td className={`text-right tabular-nums ${variance == null ? "text-slate-300" : variance === 0 ? "text-slate-400" : variance < 0 ? "font-semibold text-red-600" : "font-semibold text-emerald-700"}`}>
                  {variance == null ? "—" : variance > 0 ? `+${variance}` : variance}
                </td>
              </tr>);
          })}</tbody>
        </table>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>Finish later</Button>
        <Button size="sm" icon={ClipboardCheck} loading={busy} disabled={counted === 0} onClick={submit}>Record & close ({counted})</Button>
      </div>
    </Panel>
  );
}
