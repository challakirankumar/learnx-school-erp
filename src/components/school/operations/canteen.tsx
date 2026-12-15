"use client";
import { CUR } from "@/lib/school/locale";
// Canteen & POS — menu, POS terminal with wallet checkout, wallets & top-ups, POS and online orders, ordering settings, inventory.
import * as React from "react";
import { UtensilsCrossed, ShoppingCart, Wallet, Receipt, Globe, Settings, Boxes, Plus, Minus, Pencil, Printer, ScanLine, Trash2, AlertTriangle, Leaf } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { cn } from "@/lib/utils";
import { ox, useOx, useAct, OxHeader, HBtn, KpiStrip, OxTabs, OxTable, FormModal, FieldSpec, Pill, Card, Btn, Loading, Failed, Toggle, Sel, inp, inr, inr2, dmy, dmyt, usePreview, useToast, ToastHost, PreviewHost, Bars } from "./ops-ui";
import { buildDoc } from "./ops-docs";

const CATS = ["Meals", "Snacks", "Beverages", "Desserts", "Healthy"];
const FOOD_FIELDS: FieldSpec[] = [
  { k: "photo", label: "Photo", type: "photo", span: 3 }, { k: "code", label: "Item code", required: true }, { k: "name", label: "Item name", required: true, span: 2 },
  { k: "category", label: "Category", type: "select", options: CATS }, { k: "price", label: `Price (${CUR()})`, type: "number", required: true }, { k: "stock", label: "Stock", type: "number" },
  { k: "reorder", label: "Reorder at", type: "number" }, { k: "veg", label: "Food type", type: "select", options: [{ value: 1, label: "Vegetarian" }, { value: 0, label: "Non-vegetarian" }] },
  { k: "status", label: "Status", type: "select", options: ["active", "inactive"] }, { k: "description", label: "Description", type: "textarea" },
];

export function CanteenView() { return <ToastHost><PreviewHost><Canteen /></PreviewHost></ToastHost>; }

function Canteen() {
  const { data, loading, error, reload } = useOx<any>("/canteen");
  const [tab, setTab] = React.useState("pos");
  const [form, setForm] = React.useState<any | null>(null);
  const [topup, setTopup] = React.useState<any | null>(null);
  const [limits, setLimits] = React.useState<any | null>(null);
  const { act } = useAct(reload);
  const preview = usePreview();
  const toast = useToast();
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis;
  const orderCols = (online: boolean) => [
    { key: "order_no", label: "Order", render: (r: any) => <div><b>{r.order_no}</b><div className="text-[11.5px] text-[#5B677E]">{dmyt(r.created_at)}</div></div> },
    { key: "name", label: "Student", render: (r: any) => r.name || "—" },
    ...(online ? [{ key: "kind", label: "Type", render: (r: any) => <Pill tone={r.kind === "Pre-order" ? "violet" : "blue"}>{r.kind}</Pill> }, { key: "slot", label: "Pickup slot" }, { key: "deliver_on", label: "For", render: (r: any) => dmy(r.deliver_on) }] : [{ key: "paid_by", label: "Paid by", render: (r: any) => r.paid_by === "wallet" ? "Wallet" : "Cash" }]),
    { key: "items", label: "Items", render: (r: any) => <span className="text-[12px]">{r.items.map((i: any) => `${i.name} ×${i.qty}`).join(", ")}</span> },
    { key: "total", label: "Total", render: (r: any) => <b>{inr(r.total)}</b> }, { key: "status", label: "Status", render: (r: any) => <Pill s={r.status} /> },
    { key: "a", label: "", render: (r: any) => <div className="flex gap-1">
      {r.status === "confirmed" && <Btn size="sm" kind="success" onClick={() => act("s", () => ox(`/canteen/orders/${r.id}/serve`, {}), "Order served")}>Serve</Btn>}
      {r.status !== "cancelled" && <Btn size="sm" kind="danger" onClick={() => confirm(`Cancel ${r.order_no}? Wallet payments are refunded.`) && act("c", () => ox(`/canteen/orders/${r.id}/cancel`, {}), "Order cancelled and refunded")}>Cancel</Btn>}
      <Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Receipt ${r.order_no}`, load: () => buildDoc("sale", r.id) })} /></div> },
  ];
  return (
    <div className="space-y-4">
      <OxHeader title="Canteen & POS" subtitle="Counter sales on the student smart wallet, online pre-orders from the portal and kitchen stock" icon={UtensilsCrossed}
        actions={<><HBtn icon={Wallet} onClick={() => setTopup({})}>Top up wallet</HBtn><HBtn icon={Plus} solid onClick={() => setForm({ veg: 1, status: "active", category: "Snacks", reorder: 10 })}>Add food item</HBtn></>} />
      <KpiStrip items={[
        { label: "Menu items", value: k.items, hint: `${data.food.filter((f: any) => f.status === "active").length} on sale`, icon: UtensilsCrossed },
        { label: "Sales today", value: inr(k.sales), hint: `${k.orders_today} orders`, icon: IndianRupee, tone: "green" },
        { label: "Wallet float", value: inr(k.float), hint: `${data.wallets.length} wallets`, icon: Wallet, tone: "violet" },
        { label: "Low stock", value: k.low, hint: k.online_pending ? `${k.online_pending} online orders to serve` : "Kitchen stock", icon: AlertTriangle, tone: k.low ? "amber" : "slate" },
      ]} />
      <OxTabs value={tab} onChange={setTab} tabs={[
        { key: "pos", label: "POS terminal", icon: ShoppingCart }, { key: "menu", label: "Menu", icon: UtensilsCrossed, count: data.food.length }, { key: "wallets", label: "Wallets", icon: Wallet, count: data.wallets.length },
        { key: "orders", label: "POS orders", icon: Receipt }, { key: "online", label: "Online orders", icon: Globe, count: k.online_pending }, { key: "settings", label: "Online settings", icon: Settings }, { key: "inventory", label: "Inventory", icon: Boxes },
      ]} />
      {tab === "pos" && <Pos food={data.food} onDone={reload} />}
      {tab === "menu" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data.food.map((f: any) => (
            <div key={f.id} className="overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white">
              <div className="relative flex h-28 items-center justify-center bg-gradient-to-br from-[#EEF2FF] to-[#F8FAFE]">
                {f.photo ? <img src={f.photo} alt={f.name} className="h-full w-full object-cover" /> : <UtensilsCrossed className="h-8 w-8 text-[#B9C4E4]" />}
                <span className={cn("absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded border-2 bg-white", f.veg ? "border-emerald-600" : "border-red-600")}><span className={cn("h-2 w-2 rounded-full", f.veg ? "bg-emerald-600" : "bg-red-600")} /></span>
                <span className="absolute right-2 top-2"><Pill s={f.status} /></span>
              </div>
              <div className="p-3">
                <div className="flex items-start justify-between gap-2"><div><div className="text-[13.5px] font-bold">{f.name}</div><div className="text-[11.5px] text-[#5B677E]">{f.code} · {f.category}</div></div><div className="text-[15px] font-bold text-[#1B2B6E]">{inr(f.price)}</div></div>
                <div className="mt-2 flex items-center justify-between"><span className={cn("text-[11.5px] font-semibold", f.stock <= f.reorder ? "text-amber-700" : "text-[#5B677E]")}>{f.stock} in stock</span><Btn size="sm" kind="ghost" icon={Pencil} onClick={() => setForm(f)}>Edit</Btn></div>
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === "wallets" && (
        <Card title="Student smart wallets" sub="Shared with Finance → Wallets; parents set limits and allowed categories">
          <OxTable rows={data.wallets} search={(r: any) => `${r.name} ${r.adm}`} cols={[
            { key: "name", label: "Student", render: r => <div><div className="font-semibold">{r.name}</div><div className="text-[11.5px] text-[#5B677E]">{r.adm} · {r.class}</div></div> },
            { key: "balance", label: "Balance", render: r => <b className={cn(r.balance < (r.low_balance_alert || 200) && "text-amber-700")}>{inr2(r.balance)}</b> },
            { key: "daily_limit", label: "Daily limit", render: r => r.daily_limit ? inr(r.daily_limit) : "No limit" }, { key: "spent_today", label: "Spent today", render: r => inr(r.spent_today) },
            { key: "allowed_items", label: "Allowed categories", render: r => r.allowed_items || "All" }, { key: "status", label: "Status", render: r => <Pill s={r.status} /> },
            { key: "a", label: "", render: r => <div className="flex gap-1"><Btn size="sm" kind="soft" onClick={() => setTopup({ student: { id: r.student_id, name: r.name, code: r.adm, class: r.class } })}>Top up</Btn><Btn size="sm" kind="ghost" icon={Settings} onClick={() => setLimits(r)}>Limits</Btn></div> },
          ]} />
        </Card>
      )}
      {tab === "orders" && <Card title="POS orders"><OxTable rows={data.orders.filter((o: any) => o.channel === "pos")} search={(r: any) => `${r.order_no} ${r.name}`} cols={orderCols(false)} /></Card>}
      {tab === "online" && <Card title="Online orders" sub="Placed from the student and parent portal — instant and pre-orders by pickup slot"><OxTable rows={data.orders.filter((o: any) => o.channel === "online")} search={(r: any) => `${r.order_no} ${r.name} ${r.slot}`} cols={orderCols(true)} /></Card>}
      {tab === "settings" && <OnlineSettings s={data.settings} onSaved={reload} />}
      {tab === "inventory" && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card title="Kitchen inventory" className="xl:col-span-2">
            <OxTable rows={[...data.food].sort((a: any, b: any) => a.stock - b.stock)} search={(r: any) => r.name} cols={[
              { key: "name", label: "Item", render: r => <div><b>{r.name}</b><div className="text-[11.5px] text-[#5B677E]">{r.code} · {r.category}</div></div> },
              { key: "stock", label: "Stock", render: r => <b>{r.stock}</b> }, { key: "reorder", label: "Reorder at" },
              { key: "st", label: "Status", render: r => <Pill s={r.stock <= 0 ? "Out of stock" : r.stock <= r.reorder ? "Low" : "In stock"} /> },
              { key: "a", label: "", render: r => <Btn size="sm" kind="soft" icon={Plus} onClick={() => { const n = prompt(`Add stock for ${r.name}`, "20"); if (n) act("rs", () => ox(`/canteen/restock/${r.id}`, { qty: Number(n) }), "Stock updated"); }}>Restock</Btn> },
            ]} />
          </Card>
          <Card title="Best sellers" sub="Last 30 days"><Bars data={data.top.map((t: any) => ({ label: t.name, value: t.qty }))} unit=" sold" /></Card>
        </div>
      )}
      <FormModal open={!!form} onClose={() => setForm(null)} eyebrow="Canteen" title={form?.id ? "Edit food item" : "Add food item"} fields={FOOD_FIELDS} initial={form}
        onSubmit={async v => { await (form?.id ? ox(`/rec/food/${form.id}`, v, "PUT") : ox("/rec/food", v)); reload(); }} />
      <FormModal open={!!topup} onClose={() => setTopup(null)} eyebrow="Canteen wallet" title="Top up wallet" size="md" initial={topup ? { student_id: topup.student, mode: "Cash", amount: 500 } : undefined}
        fields={[{ k: "student_id", label: "Student", type: "student", required: true, span: 3 }, { k: "amount", label: `Amount (${CUR()})`, type: "number", required: true }, { k: "mode", label: "Mode", type: "select", options: ["Cash", "UPI", "Card", "Bank transfer"] }]}
        onSubmit={async v => { const r = await ox("/canteen/topup", v); toast(`Wallet topped up — new balance ${inr2(r.balance)}`); reload(); }} submitLabel="Top up" />
      <FormModal open={!!limits} onClose={() => setLimits(null)} eyebrow={limits?.name} title="Wallet limits" size="md" initial={limits ? { daily_limit: limits.daily_limit, allowed: limits.allowed_items, status: limits.status } : undefined}
        fields={[{ k: "daily_limit", label: `Daily limit (${CUR()})`, type: "number" }, { k: "status", label: "Status", type: "select", options: ["active", "blocked"] }, { k: "allowed", label: "Allowed categories", span: 3, hint: `Comma separated, blank = all. Categories: ${CATS.join(", ")}` }]}
        onSubmit={async v => { await ox(`/canteen/wallet/${limits.student_id}`, v, "PUT"); reload(); }} />
    </div>
  );
}

function Pos({ food, onDone }: { food: any[]; onDone: () => void }) {
  const [cart, setCart] = React.useState<Record<number, number>>({});
  const [cat, setCat] = React.useState("All"); const [code, setCode] = React.useState(""); const [pay, setPay] = React.useState("wallet");
  const [last, setLast] = React.useState<any | null>(null);
  const { act, busy } = useAct(onDone);
  const preview = usePreview();
  const items = food.filter(f => f.status === "active" && (cat === "All" || f.category === cat));
  const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ ...food.find(f => f.id === Number(id)), qty }));
  const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
  const add = (id: number, d: number) => setCart(c => ({ ...c, [id]: Math.max(0, (c[id] || 0) + d) }));
  const checkout = async () => {
    const r = await act("sale", () => ox("/canteen/sale", { student_code: code, pay, items: lines.map(l => ({ id: l.id, qty: l.qty })) }), r => `Sale ${r.order_no} complete${r.balance != null ? ` · wallet balance ${inr2(r.balance)}` : ""}`);
    if (r) { setLast(r); setCart({}); setCode(""); }
  };
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card title="Counter" sub="Tap items to add them to the bill" className="xl:col-span-2" actions={<div className="flex flex-wrap gap-1">{["All", ...CATS].map(c => <Btn key={c} size="sm" kind={cat === c ? "primary" : "outline"} onClick={() => setCat(c)}>{c}</Btn>)}</div>}>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-4">
          {items.map(f => (
            <div key={f.id} className={cn("rounded-xl border p-2.5 transition", cart[f.id] ? "border-[#263FA8] bg-[#F5F7FF]" : "border-[#E6EAF2] bg-white", f.stock <= 0 && "opacity-50")}>
              <button disabled={f.stock <= 0} onClick={() => add(f.id, 1)} className="w-full text-left">
                <div className="flex items-start justify-between gap-1"><span className="text-[12.5px] font-semibold leading-tight">{f.name}</span>{f.veg ? <Leaf className="h-3 w-3 shrink-0 text-emerald-600" /> : null}</div>
                <div className="mt-1 flex items-end justify-between"><span className="text-[14px] font-bold text-[#1B2B6E]">{inr(f.price)}</span><span className="text-[10.5px] text-[#5B677E]">{f.stock} left</span></div>
              </button>
              {cart[f.id] ? <div className="mt-1.5 flex items-center justify-between rounded-lg bg-white px-1"><button aria-label="Less" onClick={() => add(f.id, -1)} className="p-1"><Minus className="h-3.5 w-3.5" /></button><b className="text-[13px]">{cart[f.id]}</b><button aria-label="More" onClick={() => add(f.id, 1)} className="p-1"><Plus className="h-3.5 w-3.5" /></button></div> : null}
            </div>
          ))}
        </div>
      </Card>
      <Card title="Checkout" sub="Scan the student ID card or type the admission number">
        <div className="relative"><ScanLine className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#263FA8]" />
          <input value={code} onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === "Enter" && lines.length && checkout()} placeholder="Student code (e.g. SOHS20261016)" className={cn(inp, "pl-9")} aria-label="Student code" /></div>
        <div className="mt-2 flex gap-1"><Btn size="sm" kind={pay === "wallet" ? "primary" : "outline"} icon={Wallet} onClick={() => setPay("wallet")}>Wallet</Btn><Btn size="sm" kind={pay === "cash" ? "primary" : "outline"} icon={IndianRupee} onClick={() => setPay("cash")}>Cash</Btn></div>
        <div className="mt-3 space-y-1.5">
          {lines.length === 0 && <div className="rounded-xl border border-dashed p-5 text-center text-[12px] text-[#5B677E]">Bill is empty.</div>}
          {lines.map(l => <div key={l.id} className="flex items-center justify-between text-[12.5px]"><span>{l.name} <span className="text-[#5B677E]">× {l.qty}</span></span><span className="flex items-center gap-2 font-semibold">{inr(l.qty * l.price)}<button aria-label={`Remove ${l.name}`} onClick={() => setCart(c => ({ ...c, [l.id]: 0 }))}><Trash2 className="h-3.5 w-3.5 text-slate-400 hover:text-red-600" /></button></span></div>)}
        </div>
        <div className="mt-3 flex items-center justify-between border-t-2 border-[#1B2B6E] pt-2 text-[15px] font-bold"><span>Total</span><span>{inr2(total)}</span></div>
        <Btn className="mt-3 w-full" busy={busy === "sale"} disabled={!lines.length || !code} onClick={checkout}>Complete sale</Btn>
        {last && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[12px] text-emerald-900">
            <div className="font-bold">{last.order_no} · {inr2(last.total)}</div><div>{last.student.name} · {last.student.class}{last.balance != null ? ` · balance ${inr2(last.balance)}` : " · cash"}</div>
            <Btn size="sm" kind="outline" icon={Printer} className="mt-2" onClick={() => preview({ title: `Receipt ${last.order_no}`, load: () => buildDoc("sale", last.id) })}>Print receipt</Btn>
          </div>
        )}
      </Card>
    </div>
  );
}

function OnlineSettings({ s, onSaved }: any) {
  const [v, setV] = React.useState<any>(s);
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const set = (k: string, x: any) => setV((o: any) => ({ ...o, [k]: x }));
  const save = async () => { setBusy(true); try { await ox("/settings/canteen", v, "PUT"); toast("Ordering settings saved"); onSaved(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); } };
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Online ordering" sub="What students and parents can do from the portal" actions={<Btn busy={busy} onClick={save}>Save settings</Btn>}>
        <div className="space-y-2">
          <Toggle on={!!v.online} onChange={x => set("online", x)} label="Enable online ordering" sub="Show the canteen menu in the student and parent portal" />
          <Toggle on={!!v.instant} onChange={x => set("instant", x)} label="Instant orders" sub="Order now, collect at the next break" />
          <Toggle on={!!v.preorder} onChange={x => set("preorder", x)} label="Pre-orders" sub="Order meals for a future day" />
          <Toggle on={!!v.parents} onChange={x => set("parents", x)} label="Parents can order" sub="Parents order on the child's wallet" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[["preorder_days", "Pre-order up to (days)"], ["cutoff_hours", "Cut-off (hours before)"], ["daily_limit", `Default daily limit (${CUR()})`]].map(([k, l]) => (
            <label key={k} className="block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">{l}</span><input type="number" value={v[k] ?? ""} onChange={e => set(k, Number(e.target.value))} className={inp} /></label>
          ))}
        </div>
        <label className="mt-3 block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Stopped dates (holidays, exams)</span><input value={v.stopped || ""} onChange={e => set("stopped", e.target.value)} placeholder="2026-12-25, 2027-01-01" className={inp} /></label>
      </Card>
      <Card title="Pickup slots" sub="Breaks when pre-ordered food is collected" actions={<Btn size="sm" kind="outline" icon={Plus} onClick={() => set("slots", [...(v.slots || []), { key: `slot_${Date.now()}`, label: "New slot", meals: "" }])}>Add slot</Btn>}>
        <div className="space-y-2">
          {(v.slots || []).map((sl: any, i: number) => (
            <div key={sl.key} className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <input value={sl.label} onChange={e => set("slots", v.slots.map((x: any, j: number) => j === i ? { ...x, label: e.target.value } : x))} className={inp} aria-label="Slot label" />
              <input value={sl.meals} onChange={e => set("slots", v.slots.map((x: any, j: number) => j === i ? { ...x, meals: e.target.value } : x))} placeholder="Meals served" className={inp} aria-label="Meals" />
              <Btn kind="ghost" icon={Trash2} onClick={() => set("slots", v.slots.filter((_: any, j: number) => j !== i))} />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
