"use client";
import { CUR } from "@/lib/school/locale";
// Lab & Asset Inventory and Uniform & Store — stock, bookings, breakage charges, student issues billed to the fee account, bulk import.
import * as React from "react";
import { FlaskConical, Boxes, CalendarClock, AlertTriangle, Plus, Pencil, Printer, Undo2, Shirt, Package, Upload, Download, Receipt, Trash2, CheckCircle2, Store } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { cn } from "@/lib/utils";
import { BnrStorePanel } from "../bnr-services";
import { ox, oxDownload, useOx, useAct, OxHeader, HBtn, KpiStrip, OxTabs, OxTable, FormModal, FieldSpec, Pill, Card, Btn, Loading, Failed, Dialog, PersonPicker, Person, Sel, inp, inr, inr2, dmy, dmyt, usePreview, useToast, ToastHost, PreviewHost, Bars, Progress, fileToBase64 } from "./ops-ui";
import { buildDoc } from "./ops-docs";

/* ═════════ LAB ═════════ */
const ASSET_FIELDS: FieldSpec[] = [
  { k: "code", label: "Asset code", required: true }, { k: "name", label: "Name", required: true, span: 2 }, { k: "kind", label: "Kind", type: "select", options: ["equipment", "glassware", "consumable", "chemical", "furniture", "IT"] },
  { k: "lab", label: "Lab", type: "select", options: ["Physics Lab", "Chemistry Lab", "Biology Lab", "Computer Lab", "STEM Lab", "Maths Lab"] }, { k: "location", label: "Location" },
  { k: "qty", label: "Total quantity", type: "number" }, { k: "available", label: "Available now", type: "number" }, { k: "min_qty", label: "Reorder at", type: "number" },
  { k: "cond", label: "Condition", type: "select", options: ["good", "fair", "poor"] }, { k: "cost", label: `Unit cost (${CUR()})`, type: "number" },
];
export function LabView() { return <ToastHost><PreviewHost><Lab /></PreviewHost></ToastHost>; }
function Lab() {
  const { data, loading, error, reload } = useOx<any>("/lab");
  const [tab, setTab] = React.useState("overview"); const [form, setForm] = React.useState<any | null>(null); const [book, setBook] = React.useState<any | null>(null); const [brk, setBrk] = React.useState<any | null>(null);
  const [lab, setLab] = React.useState("");
  const { act } = useAct(reload); const preview = usePreview();
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis;
  const assetOpts = data.assets.map((a: any) => ({ value: a.id, label: `${a.code} · ${a.name} (${a.available} available)` }));
  return (
    <div className="space-y-4">
      <OxHeader title="Lab & Asset Inventory" subtitle="Lab equipment and consumables, bookings for practicals and breakage charges to the fee account" icon={FlaskConical}
        actions={<><HBtn icon={AlertTriangle} onClick={() => setBrk({ severity: "minor", qty: 1 })}>Log breakage</HBtn><HBtn icon={CalendarClock} onClick={() => setBook({ qty: 1 })}>Book / issue</HBtn><HBtn icon={Plus} solid onClick={() => setForm({ kind: "equipment", cond: "good", qty: 1, available: 1 })}>Add asset</HBtn></>} />
      <KpiStrip items={[
        { label: "Assets", value: k.assets, hint: `Worth ${inr(k.value)}`, icon: Boxes }, { label: "Low stock", value: k.low, hint: "At or below reorder level", icon: AlertTriangle, tone: k.low ? "amber" : "slate" },
        { label: "Active bookings", value: k.bookings, icon: CalendarClock, tone: "blue" }, { label: "Open breakages", value: k.breakages, icon: IndianRupee, tone: k.breakages ? "red" : "slate" },
      ]} />
      <OxTabs value={tab} onChange={setTab} tabs={[{ key: "overview", label: "Overview" }, { key: "assets", label: "Assets", count: k.assets }, { key: "bookings", label: "Bookings", count: k.bookings }, { key: "breakages", label: "Breakages", count: k.breakages }]} />
      {tab === "overview" && (
        <div className="grid gap-4 xl:grid-cols-3">
          {data.labs.map((l: any) => (
            <Card key={l.lab} title={l.lab} sub={`${l.items} item types · ${inr(l.value)}`}>
              <div className="flex justify-between text-[12px]"><span>Available</span><b>{l.available}/{l.units}</b></div><Progress pct={(l.available / Math.max(1, l.units)) * 100} tone="green" className="mt-1" />
              <div className="mt-3 space-y-1">{data.assets.filter((a: any) => a.lab === l.lab).slice(0, 4).map((a: any) => <div key={a.id} className="flex justify-between text-[12px]"><span className="truncate">{a.name}</span><span className={cn("font-semibold", a.available <= a.min_qty && "text-amber-700")}>{a.available}/{a.qty}</span></div>)}</div>
            </Card>
          ))}
        </div>
      )}
      {tab === "assets" && (
        <Card title="Assets register">
          <OxTable rows={data.assets.filter((a: any) => !lab || a.lab === lab)} search={(a: any) => `${a.code} ${a.name} ${a.lab}`} toolbar={<Sel value={lab} onChange={setLab} placeholder="All labs" options={data.labs.map((l: any) => ({ value: l.lab, label: l.lab }))} className="w-48" />} cols={[
            { key: "name", label: "Asset", render: a => <div><b>{a.name}</b><div className="text-[11.5px] text-[#5B677E]">{a.code} · {a.kind}</div></div> }, { key: "lab", label: "Lab" }, { key: "location", label: "Location" },
            { key: "qty", label: "Available", render: a => <span className={cn("font-semibold", a.available <= a.min_qty && "text-amber-700")}>{a.available}/{a.qty}</span> }, { key: "cond", label: "Condition", render: a => <Pill s={a.cond} /> },
            { key: "cost", label: "Unit cost", render: a => inr(a.cost) },
            { key: "x", label: "", render: a => <div className="flex gap-1"><Btn size="sm" kind="soft" onClick={() => setBook({ asset_id: a.id, qty: 1 })}>Book</Btn><Btn size="sm" kind="ghost" icon={Plus} onClick={() => { const n = prompt(`Add stock for ${a.name}`, "5"); if (n) act("rs", () => ox(`/lab/restock/${a.id}`, { qty: Number(n) }), "Stock added"); }} /><Btn size="sm" kind="ghost" icon={Pencil} onClick={() => setForm(a)} /></div> },
          ]} />
        </Card>
      )}
      {tab === "bookings" && (
        <Card title="Bookings & issues" sub="Equipment reserved for a class practical; return puts it back in stock">
          <OxTable rows={data.bookings} search={(b: any) => `${b.asset} ${b.booked_for} ${b.class_name}`} cols={[
            { key: "asset", label: "Item", render: b => <div><b>{b.asset}</b><div className="text-[11.5px] text-[#5B677E]">{b.code} · {b.lab}</div></div> }, { key: "qty", label: "Qty" },
            { key: "booked_for", label: "Teacher" }, { key: "class_name", label: "Class" }, { key: "purpose", label: "Purpose" }, { key: "slot", label: "Slot", render: b => `${dmyt(b.from_at)} – ${b.to_at?.slice(11, 16)}` },
            { key: "status", label: "Status", render: b => <Pill s={b.status} /> },
            { key: "x", label: "", render: b => b.status === "Booked" ? <Btn size="sm" kind="success" icon={Undo2} onClick={() => act("rt", () => ox(`/lab/bookings/${b.id}/return`, {}), "Returned to stock")}>Return</Btn> : null },
          ]} />
        </Card>
      )}
      {tab === "breakages" && (
        <Card title="Breakages" sub="Charge to the student's fee account or waive">
          <OxTable rows={data.breakages} empty="No breakages logged." cols={[
            { key: "created_at", label: "Logged", render: b => dmy(b.created_at) }, { key: "asset", label: "Item", render: b => <div><b>{b.asset}</b><div className="text-[11.5px] text-[#5B677E]">{b.lab}</div></div> }, { key: "qty", label: "Qty" },
            { key: "student", label: "Student", render: b => b.student ? <div>{b.student}<div className="text-[11.5px] text-[#5B677E]">{b.adm}</div></div> : "—" }, { key: "description", label: "What happened" },
            { key: "severity", label: "Severity", render: b => <Pill s={b.severity} tone={b.severity === "major" ? "red" : "amber"} /> }, { key: "charge", label: "Charge", render: b => inr(b.charge) },
            { key: "status", label: "Status", render: b => <div><Pill s={b.status} />{b.fee_ref && <div className="text-[11px] text-[#5B677E]">{b.fee_ref}</div>}</div> },
            { key: "x", label: "", render: b => <div className="flex gap-1">{b.status === "open" && <><Btn size="sm" kind="soft" onClick={() => act("ch", () => ox(`/lab/breakage/${b.id}/charge`, {}), (r: any) => `Billed to fees · ${r.fee_ref}`)}>Charge to fees</Btn><Btn size="sm" kind="ghost" onClick={() => act("wv", () => ox(`/lab/breakage/${b.id}/waive`, {}), "Waived")}>Waive</Btn></>}
              <Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: "Breakage charge slip", load: () => buildDoc("breakage", b.id) })} /></div> },
          ]} />
        </Card>
      )}
      <FormModal open={!!form} onClose={() => setForm(null)} eyebrow="Lab" title={form?.id ? "Edit asset" : "Add asset"} fields={ASSET_FIELDS} initial={form} onSubmit={async v => { await (form?.id ? ox(`/rec/lab_assets/${form.id}`, v, "PUT") : ox("/rec/lab_assets", v)); reload(); }} />
      <FormModal open={!!book} onClose={() => setBook(null)} eyebrow="Lab" title="Book / issue equipment" initial={book} fields={[
        { k: "asset_id", label: "Item", type: "select", required: true, span: 2, options: assetOpts }, { k: "qty", label: "Quantity", type: "number", required: true },
        { k: "booked_for", label: "Teacher" }, { k: "class_name", label: "Class" }, { k: "purpose", label: "Purpose / practical" },
        { k: "from_at", label: "From", type: "datetime-local", required: true }, { k: "to_at", label: "To", type: "datetime-local", required: true },
      ]} onSubmit={async v => { await ox("/lab/book", v); reload(); }} submitLabel="Book" />
      <FormModal open={!!brk} onClose={() => setBrk(null)} eyebrow="Lab" title="Log breakage" initial={brk} fields={[
        { k: "asset_id", label: "Item", type: "select", required: true, span: 2, options: assetOpts }, { k: "qty", label: "Quantity", type: "number" }, { k: "severity", label: "Severity", type: "select", options: ["minor", "major"] },
        { k: "charge", label: `Charge (${CUR()})`, type: "number" }, { k: "student_id", label: "Responsible student", type: "student" }, { k: "description", label: "What happened", type: "textarea" },
      ]} onSubmit={async v => { await ox("/lab/breakage", v); reload(); }} submitLabel="Log breakage" />
    </div>
  );
}

/* ═════════ UNIFORM & STORE ═════════ */
const UNI_FIELDS: FieldSpec[] = [
  { k: "sku", label: "SKU code", required: true }, { k: "name", label: "Item name", required: true, span: 2 }, { k: "category", label: "Category", type: "select", options: ["Shirt", "Trousers", "Skirt", "Blazer", "Sportswear", "Shoes", "Socks", "Accessories"] },
  { k: "gender", label: "Gender", type: "select", options: ["Unisex", "Boys", "Girls"] }, { k: "grade", label: "Grades" }, { k: "size", label: "Size" }, { k: "color", label: "Colour" },
  { k: "qty", label: "Quantity", type: "number", section: "Stock & price" }, { k: "min_qty", label: "Reorder at", type: "number" }, { k: "purchase", label: `Purchase price (${CUR()})`, type: "number" }, { k: "selling", label: `Selling price (${CUR()})`, type: "number" },
  { k: "supplier", label: "Supplier" }, { k: "location", label: "Store location" },
];
const STORE_FIELDS: FieldSpec[] = [
  { k: "sku", label: "SKU code", required: true }, { k: "name", label: "Item name", required: true, span: 2 }, { k: "category", label: "Category", type: "select", options: ["Books", "Stationery", "Bags", "Sports", "Lab", "Art", "Other"] },
  { k: "subcategory", label: "Sub-category" }, { k: "unit", label: "Unit", type: "select", options: ["Pcs", "Pack", "Set", "Box", "Kg"] }, { k: "batch", label: "Batch / lot" }, { k: "expiry", label: "Expiry", type: "date" },
  { k: "qty", label: "Quantity", type: "number", section: "Stock & price" }, { k: "min_qty", label: "Reorder at", type: "number" }, { k: "purchase", label: `Purchase price (${CUR()})`, type: "number" }, { k: "selling", label: `Selling price (${CUR()})`, type: "number" },
  { k: "supplier", label: "Supplier" }, { k: "location", label: "Store location" },
];
export function StoreView() { return <ToastHost><PreviewHost><StoreMod /></PreviewHost></ToastHost>; }
function StoreMod() {
  const { data, loading, error, reload } = useOx<any>("/store");
  const [tab, setTab] = React.useState("overview"); const [form, setForm] = React.useState<any | null>(null); const [issue, setIssue] = React.useState(false); const [imp, setImp] = React.useState<"uniform" | "store" | null>(null);
  const { act } = useAct(reload); const preview = usePreview();
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis;
  const itemCols = [
    { key: "name", label: "Item", render: (i: any) => <div><b>{i.name}</b><div className="text-[11.5px] text-[#5B677E]">{i.sku}</div></div> },
    { key: "category", label: "Category", render: (i: any) => <div>{i.category}<div className="text-[11.5px] text-[#5B677E]">{i.kind === "uniform" ? [i.gender, i.grade, i.size && `Size ${i.size}`, i.color].filter(Boolean).join(" · ") : [i.subcategory, i.batch && `Batch ${i.batch}`, i.expiry && `Exp ${dmy(i.expiry)}`].filter(Boolean).join(" · ")}</div></div> },
    { key: "qty", label: "Stock", render: (i: any) => <span className={cn("font-semibold", i.qty <= i.min_qty && "text-amber-700", i.qty <= 0 && "text-red-600")}>{i.qty} <span className="font-normal text-[#5B677E]">/ min {i.min_qty}</span></span> },
    { key: "price", label: "Buy / sell", render: (i: any) => `${inr(i.purchase)} / ${inr(i.selling)}` }, { key: "supplier", label: "Supplier" },
    { key: "st", label: "Status", render: (i: any) => <Pill s={i.qty <= 0 ? "Out of stock" : i.qty <= i.min_qty ? "Low" : "In stock"} /> },
    { key: "x", label: "", render: (i: any) => <div className="flex gap-1"><Btn size="sm" kind="soft" icon={Plus} onClick={() => { const n = prompt(`Receive stock for ${i.name}`, "20"); if (n) act("rs", () => ox(`/store/restock/${i.id}`, { qty: Number(n) }), "Stock received"); }}>Receive</Btn><Btn size="sm" kind="ghost" icon={Pencil} onClick={() => setForm(i)} /></div> },
  ];
  return (
    <div className="space-y-4">
      <OxHeader title="Uniform & Store" subtitle="Uniform and store stock, issues to students billed straight to the fee account" icon={Shirt}
        actions={<><HBtn icon={Upload} onClick={() => setImp("uniform")}>Bulk import uniforms</HBtn><HBtn icon={Upload} onClick={() => setImp("store")}>Bulk import store</HBtn><HBtn icon={Plus} onClick={() => setForm({ kind: "store", unit: "Pcs", min_qty: 5 })}>Add SKU</HBtn><HBtn icon={Receipt} solid onClick={() => setIssue(true)}>Issue to student</HBtn></>} />
      <KpiStrip items={[
        { label: "Total SKUs", value: k.skus, hint: `Stock value ${inr(k.stock_value)}`, icon: Package }, { label: "Uniform SKUs", value: k.uniform, icon: Shirt, tone: "violet" }, { label: "Store SKUs", value: k.store, icon: Store, tone: "blue" },
        { label: "Low stock alerts", value: k.low, icon: AlertTriangle, tone: k.low ? "amber" : "slate" }, { label: "Billed to fees", value: inr(k.billed), hint: k.awaiting ? `${k.awaiting} awaiting receipt` : "All received", icon: IndianRupee, tone: "green" },
      ]} />
      <OxTabs value={tab} onChange={setTab} tabs={[{ key: "overview", label: "Overview" }, { key: "uniform", label: "Uniform inventory", count: k.uniform }, { key: "store", label: "General store", count: k.store }, { key: "all", label: "All items", count: k.skus }, { key: "issues", label: "Student issues & billing", count: data.issues.length }, { key: "kits", label: "Kits & fee billing" }]} />
      {tab === "overview" && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card title="Bulk import" sub="Download the template, fill it in Excel, upload it back">
            <div className="space-y-2">{(["uniform", "store"] as const).map(kind => (
              <div key={kind} className="flex items-center justify-between rounded-xl border border-[#E6EAF2] px-3 py-2.5"><div className="text-[12.5px] font-semibold capitalize">{kind} SKUs</div>
                <div className="flex gap-1"><Btn size="sm" kind="ghost" icon={Download} onClick={() => oxDownload(`/store/template/${kind}`, `${kind}-template.xlsx`)}>Template</Btn><Btn size="sm" kind="soft" icon={Upload} onClick={() => setImp(kind)}>Upload</Btn></div></div>))}</div>
          </Card>
          <Card title="Recent issues">
            <div className="space-y-1.5">{data.issues.slice(0, 6).map((i: any) => <div key={i.id} className="flex items-center justify-between gap-2 text-[12px]"><div className="min-w-0"><div className="truncate font-semibold">{i.name}</div><div className="text-[11px] text-[#5B677E]">{i.issue_no} · {i.billing}</div></div><b>{inr(i.total)}</b></div>)}</div>
          </Card>
          <Card title="Low stock watchlist">
            <div className="space-y-1.5">{data.items.filter((i: any) => i.qty <= i.min_qty).map((i: any) => <div key={i.id} className="flex items-center justify-between text-[12px]"><span className="truncate">{i.name}</span><Pill s={i.qty <= 0 ? "Out of stock" : "Low"}>{i.qty} left</Pill></div>)}</div>
          </Card>
        </div>
      )}
      {(tab === "uniform" || tab === "store" || tab === "all") && (
        <Card title={tab === "uniform" ? "Uniform inventory" : tab === "store" ? "General store" : "All items"} actions={tab !== "all" && <Btn size="sm" icon={Plus} onClick={() => setForm({ kind: tab, unit: "Pcs", min_qty: tab === "uniform" ? 10 : 5, gender: "Unisex" })}>Add {tab === "uniform" ? "uniform" : "store"} SKU</Btn>}>
          <OxTable rows={data.items.filter((i: any) => tab === "all" || i.kind === tab)} search={(i: any) => `${i.sku} ${i.name} ${i.category} ${i.size}`} cols={itemCols} />
        </Card>
      )}
      {tab === "issues" && (
        <Card title="Student issues & billing" sub="Fee-invoice issues appear on the student's fee account in Finance">
          <OxTable rows={data.issues} search={(i: any) => `${i.issue_no} ${i.name} ${i.adm}`} cols={[
            { key: "issue_no", label: "Issue", render: i => <div><b>{i.issue_no}</b><div className="text-[11.5px] text-[#5B677E]">{dmy(i.created_at)}</div></div> },
            { key: "name", label: "Student", render: i => <div>{i.name}<div className="text-[11.5px] text-[#5B677E]">{i.adm} · {i.class}</div></div> },
            { key: "lines", label: "Items", render: i => <span className="text-[12px]">{i.lines.map((l: any) => `${l.name} ×${l.qty}`).join(", ")}</span> },
            { key: "total", label: "Total", render: i => <b>{inr(i.total)}</b> }, { key: "billing", label: "Billing", render: i => <div>{i.billing}{i.fee_ref && <div className="text-[11px] text-[#5B677E]">{i.fee_ref}</div>}</div> },
            { key: "receipt", label: "Receipt", render: i => <Pill s={i.receipt} /> },
            { key: "x", label: "", render: i => <div className="flex gap-1">{i.receipt === "Awaiting" && <Btn size="sm" kind="success" icon={CheckCircle2} onClick={() => act("cf", () => ox(`/store/issues/${i.id}/confirm`, {}), "Receipt confirmed")}>Confirm</Btn>}<Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Issue ${i.issue_no}`, load: () => buildDoc("issue", i.id) })} /></div> },
          ]} />
        </Card>
      )}
      {tab === "kits" && <BnrStorePanel />}
      <FormModal open={!!form} onClose={() => setForm(null)} eyebrow={form?.kind === "uniform" ? "Uniform SKU" : "Store SKU"} title={form?.id ? "Edit SKU" : "Add SKU"} size="xl" initial={form}
        fields={[{ k: "kind", label: "Type", type: "select", options: ["uniform", "store"] }, ...(form?.kind === "uniform" ? UNI_FIELDS : STORE_FIELDS)]}
        onSubmit={async v => { await (form?.id ? ox(`/rec/items/${form.id}`, v, "PUT") : ox("/rec/items", v)); reload(); }} />
      <IssueModal open={issue} items={data.items} onClose={() => setIssue(false)} onDone={reload} />
      <ImportModal kind={imp} onClose={() => setImp(null)} onDone={reload} />
    </div>
  );
}

function IssueModal({ open, items, onClose, onDone }: any) {
  const [s, setS] = React.useState<Person | null>(null); const [lines, setLines] = React.useState<{ id: string; qty: number; price: string }[]>([]);
  const [billing, setBilling] = React.useState("Fee invoice"); const [received, setReceived] = React.useState(true); const [notes, setNotes] = React.useState("");
  const preview = usePreview();
  const { act, busy } = useAct(() => { onDone(); onClose(); });
  React.useEffect(() => { if (open) { setS(null); setLines([{ id: "", qty: 1, price: "" }]); setBilling("Fee invoice"); setReceived(true); setNotes(""); } }, [open]);
  const total = billing === "Complimentary" ? 0 : lines.reduce((a, l) => a + l.qty * (Number(l.price) || items.find((i: any) => String(i.id) === l.id)?.selling || 0), 0);
  const upd = (i: number, p: any) => setLines(ls => ls.map((l, j) => j === i ? { ...l, ...p } : l));
  const submit = () => act("is", () => ox("/store/issue", { student_id: s!.id, billing, received, notes, lines: lines.filter(l => l.id).map(l => ({ id: Number(l.id), qty: l.qty, price: l.price ? Number(l.price) : undefined })) }),
    (r: any) => `${r.issue_no} issued${r.fee_ref ? ` · added to fees as ${r.fee_ref}` : ""}`).then((r: any) => r && preview({ title: `Issue ${r.issue_no}`, load: () => buildDoc("issue", r.id) }));
  return (
    <Dialog open={open} onClose={onClose} title="Issue & bill to student" eyebrow="Uniform & store" size="lg" footer={<><span className="mr-auto text-[13px] font-bold">Total {inr2(total)}</span><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={!!busy} disabled={!s || !lines.some(l => l.id)} onClick={submit}>Issue & print</Btn></>}>
      <div className="space-y-3">
        <div><div className="mb-1 text-[12px] font-semibold">Student *</div><PersonPicker value={s} onChange={setS} /></div>
        <div className="space-y-2">
          {lines.map((l, i) => { const it = items.find((x: any) => String(x.id) === l.id); return (
            <div key={i} className="grid grid-cols-[1fr_80px_110px_auto] items-end gap-2">
              <Sel label={i === 0 ? "Item" : undefined} value={l.id} onChange={v => upd(i, { id: v, price: "" })} placeholder="Choose SKU" options={items.map((x: any) => ({ value: x.id, label: `${x.sku} · ${x.name}${x.size ? ` (${x.size})` : ""} — ${x.qty} in stock` }))} />
              <label>{i === 0 && <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Qty</span>}<input type="number" min={1} value={l.qty} onChange={e => upd(i, { qty: Math.max(1, Number(e.target.value)) })} className={inp} aria-label="Quantity" /></label>
              <label>{i === 0 && <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Unit price</span>}<input type="number" value={l.price} placeholder={it ? String(it.selling) : `${CUR()}`} onChange={e => upd(i, { price: e.target.value })} className={inp} aria-label="Unit price" /></label>
              <Btn kind="ghost" icon={Trash2} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} disabled={lines.length === 1} />
            </div>); })}
          <Btn size="sm" kind="soft" icon={Plus} onClick={() => setLines(ls => [...ls, { id: "", qty: 1, price: "" }])}>Add another item</Btn>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Sel label="Billing mode" value={billing} onChange={setBilling} options={["Fee invoice", "Cash", "Complimentary"].map(x => ({ value: x, label: x }))} />
          <label className="block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Notes</span><input value={notes} onChange={e => setNotes(e.target.value)} className={inp} /></label>
        </div>
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={received} onChange={e => setReceived(e.target.checked)} className="h-4 w-4 accent-[#263FA8]" />Items handed over now (uncheck if the parent will collect later)</label>
        {billing === "Fee invoice" && <div className="rounded-lg bg-[#F5F7FF] px-3 py-2 text-[12px] text-[#1B2B6E]">The amount is posted to the student's fee account as an add-on sale and shows up in Finance.</div>}
      </div>
    </Dialog>
  );
}

function ImportModal({ kind, onClose, onDone }: any) {
  const [file, setFile] = React.useState<File | null>(null); const [res, setRes] = React.useState<any | null>(null); const [busy, setBusy] = React.useState(false);
  const toast = useToast();
  React.useEffect(() => { setFile(null); setRes(null); }, [kind]);
  const run = async () => { if (!file) return; setBusy(true); try { const r = await ox(`/store/import/${kind}`, { file: await fileToBase64(file) }); setRes(r); toast(`${r.added} added · ${r.updated} updated`); onDone(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); } };
  return (
    <Dialog open={!!kind} onClose={onClose} title={`Bulk import ${kind} SKUs`} eyebrow="Uniform & store" footer={<><Btn kind="outline" icon={Download} onClick={() => oxDownload(`/store/template/${kind}`, `${kind}-template.xlsx`)}>Download template</Btn><Btn busy={busy} disabled={!file} icon={Upload} onClick={run}>Import</Btn></>}>
      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#C9D4F0] bg-[#F8FAFE] px-4 py-8 text-center hover:border-[#263FA8]">
        <Upload className="h-6 w-6 text-[#263FA8]" /><span className="text-[13px] font-semibold">{file ? file.name : "Choose an Excel (.xlsx) or CSV file"}</span><span className="text-[11.5px] text-[#5B677E]">Existing SKUs are updated; new SKUs are added.</span>
        <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => setFile(e.target.files?.[0] || null)} />
      </label>
      {res && <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[12.5px] text-emerald-900"><b>{res.added}</b> added · <b>{res.updated}</b> updated{res.errors?.length ? <ul className="mt-1 list-disc pl-5 text-amber-800">{res.errors.map((e: string) => <li key={e}>{e}</li>)}</ul> : null}</div>}
    </Dialog>
  );
}
