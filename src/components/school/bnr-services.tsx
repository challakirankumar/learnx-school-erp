"use client";
import { CUR } from "@/lib/school/locale";
// BNR Services UI — SRV-01/SRV-02 (Operations › Transport & Store; Student 360 ›
// Services). The masters and assignment APIs already exist and post every charge
// through the fee engine as SERVICE-sourced assignments under the Transport /
// Uniform / Books heads; these panels surface them per the handoff §12.1 screen 20
// (routes, stops, Pickup/Drop/Both rates; items, kits, issue status) and the
// profile Services tab (assign after admission, stop transport mid-year with
// proration G08, mark uniform/books issued).
import * as React from "react";
import { Plus, Bus, ShoppingBag, Ban, CheckCircle2, Loader2 } from "lucide-react";
import { api, INR } from "@/lib/school/api";
import {
  Panel, DataTable, Button, Select, Modal, Field, inputCls, EmptyState, LoadingSkeleton,
  ErrorState, useApi, Banner,
} from "./shared";

const TRANSPORT_MODES = ["Pickup Only", "Drop Only", "Both"];
const todayIso = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => todayIso().slice(0, 7);

/* ============================ Operations › Transport (SRV-01) ============================ */

export function BnrTransportPanel({ compact = false }: { compact?: boolean }) {
  const routesQ = useApi<any>("/api/bnr/transport/routes");
  const assignsQ = useApi<any>("/api/bnr/transport/assignments");
  const [addOpen, setAddOpen] = React.useState(false);
  const [stopTarget, setStopTarget] = React.useState<any>(null);
  const [msg, setMsg] = React.useState("");
  const routes: any[] = routesQ.data?.routes || [];
  const assignments: any[] = assignsQ.data?.assignments || [];

  return (
    <Panel title="Transport — routes, stops & Pickup/Drop/Both rates" subtitle="Assignments create Transport Fee charges, prorated from the start month (SRV-01 · FEE-06 · G08)"
      actions={<div className="flex gap-1.5">
        <Button size="sm" variant="outline" onClick={() => { routesQ.reload(); assignsQ.reload(); }}>Refresh</Button>
        <Button size="sm" variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>Add route</Button>
      </div>}>
      {msg && <Banner tone="success">{msg}</Banner>}
      <div className="grid gap-3 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-lx-navy">Routes & rates ({routes.length})</div>
          {routesQ.loading ? <LoadingSkeleton rows={3} /> : routesQ.error ? <ErrorState message={routesQ.error} onRetry={routesQ.reload} /> : routes.length === 0 ? (
            <EmptyState title="No routes yet" description="Add a route with at least one stop and its Pickup / Drop / Both rates." icon={Bus} />
          ) : (
            <div className="learnx-scroll max-h-72 space-y-2 overflow-y-auto pr-1">
              {routes.map(rt => (
                <div key={rt.id} className="rounded-xl border border-lx-border bg-white p-2.5">
                  <div className="text-[12.5px] font-bold text-lx-navy">{rt.name}</div>
                  <table className="mt-1 w-full text-[11px]">
                    <thead><tr className="text-slate-400"><th className="text-left font-semibold">Stop</th><th className="text-right font-semibold">Pickup</th><th className="text-right font-semibold">Drop</th><th className="text-right font-semibold">Both</th></tr></thead>
                    <tbody>
                      {(rt.stops || []).map((s: any, i: number) => (
                        <tr key={i} className="border-t border-lx-border/50">
                          <td className="py-0.5 text-lx-ink">{s.name}</td>
                          <td className="py-0.5 text-right tabular-nums">{INR(s.pickup)}</td>
                          <td className="py-0.5 text-right tabular-nums">{INR(s.drop)}</td>
                          <td className="py-0.5 text-right tabular-nums">{INR(s.both)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-lx-navy">Student assignments ({assignments.length})</div>
          {assignsQ.loading ? <LoadingSkeleton rows={3} /> : assignments.length === 0 ? (
            <EmptyState title="No transport assignments" description="Assign transport from a student's Profile → Services tab." icon={Bus} />
          ) : (
            <div className="learnx-scroll max-h-72 overflow-y-auto pr-1">
              <DataTable rows={assignments} rowKey={(a: any) => String(a.id)} columns={[
                { key: "student", label: "Student", render: a => <span className="font-medium">{a.student}<span className="ml-1 font-mono text-[10.5px] text-slate-400">{a.admission_no}</span></span> },
                { key: "route_name", label: "Route / stop", render: a => <span className="text-[11.5px]">{a.route_name} · {a.stop}</span> },
                { key: "mode", label: "Mode" },
                { key: "start_month", label: "From", render: a => a.start_month || "—" },
                { key: "fee_amount", label: "Charge", className: "text-right", render: a => <span className="tabular-nums">{INR(a.fee_amount)}</span> },
                { key: "status", label: "Status", render: a => <StatusPill status={a.status} /> },
                { key: "actions", label: "", className: "text-right", render: a => a.status === "Assigned" ? (
                  <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={Ban} onClick={() => { setMsg(""); setStopTarget(a); }}>Stop</Button>
                ) : <span className="text-[10.5px] text-slate-400">to {a.stop_month || "—"}</span> },
              ]} />
            </div>
          )}
        </div>
      </div>
      <AddRouteModal open={addOpen} onClose={() => setAddOpen(false)} onDone={m => { setMsg(m); routesQ.reload(); }} />
      <StopTransportModal target={stopTarget} onClose={() => setStopTarget(null)}
        onDone={m => { setMsg(m); assignsQ.reload(); }} />
      {!compact && (
        <p className="mt-2 text-[11px] text-slate-400">
          Charges post under the Transport Fee head through the fee engine; a mid-year start is prorated to the remaining
          months of the academic year and a mid-year stop credits the unused months back to the student (G08).
        </p>
      )}
    </Panel>
  );
}

function StatusPill({ status }: { status: string }) {
  const tone = status === "Assigned" || status === "Issued" ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : status === "Stopped" || status === "Pending" ? "border-amber-200 bg-amber-50 text-amber-700"
    : "border-lx-border bg-lx-soft text-lx-ink";
  return <span className={`rounded-md border px-1.5 py-px text-[10.5px] font-semibold ${tone}`}>{status}</span>;
}

function AddRouteModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const [name, setName] = React.useState("");
  const [stops, setStops] = React.useState<any[]>([{ name: "", pickup: "", drop: "", both: "" }]);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setName(""); setStops([{ name: "", pickup: "", drop: "", both: "" }]); setErr(""); } }, [open]);
  const valid = name.trim() && stops.every(s => s.name.trim() && [s.pickup, s.drop, s.both].every(v => Number(v) >= 0 && v !== ""));
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      await api<any>("/api/bnr/transport/routes", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), stops: stops.map(s => ({ name: s.name.trim(), pickup: Number(s.pickup), drop: Number(s.drop), both: Number(s.both) })) }),
      });
      onDone(`Route "${name.trim()}" saved with ${stops.length} stop(s).`);
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Add transport route" eyebrow="Operations · SRV-01"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Plus} disabled={!valid || busy} onClick={submit}>{busy ? "Saving…" : "Save route"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <Field label="Route name" required>
        <input className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Route 4 — Jayanagar" />
      </Field>
      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold text-lx-navy">Stops & rates ({CUR()} per academic year)</span>
          <Button size="sm" variant="outline" icon={Plus} onClick={() => setStops(s => [...s, { name: "", pickup: "", drop: "", both: "" }])}>Add stop</Button>
        </div>
        {stops.map((s, i) => (
          <div key={i} className="grid grid-cols-[1.4fr_repeat(3,1fr)_auto] items-center gap-1.5">
            <input className={inputCls} value={s.name} onChange={e => setStops(p => p.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} placeholder="Stop name" />
            {(["pickup", "drop", "both"] as const).map(k => (
              <input key={k} type="number" min={0} className={inputCls} value={s[k]} onChange={e => setStops(p => p.map((x, j) => j === i ? { ...x, [k]: e.target.value } : x))} placeholder={k === "pickup" ? "Pickup" : k === "drop" ? "Drop" : "Both"} />
            ))}
            {stops.length > 1 && (
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setStops(p => p.filter((_, j) => j !== i))}>✕</Button>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Each stop carries three rates — Pickup Only, Drop Only and Both (FEE-06). The desk charges the rate for the mode the student is assigned.</p>
    </Modal>
  );
}

function StopTransportModal({ target, onClose, onDone }: { target: any; onClose: () => void; onDone: (m: string) => void }) {
  const [stopMonth, setStopMonth] = React.useState(thisMonth());
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (target) { setStopMonth(thisMonth()); setReason(""); setErr(""); } }, [target]);
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/bnr/transport/assignments/${target.id}/stop`, {
        method: "POST", body: JSON.stringify({ stop_month: stopMonth, reason: reason.trim() }),
      });
      onDone(`Transport stopped for ${target.student} from ${stopMonth} — charge ${INR(r.assignment.fee_amount)} (${r.months_used} month(s) used)${r.credit > 0.01 ? `, ${INR(r.credit)} credited back` : ""}.`);
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={!!target} onClose={onClose} title="Stop transport" eyebrow="G08 · mid-year stop prorates the charge"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Ban} disabled={busy || reason.trim().length < 3} onClick={submit}>{busy ? "Stopping…" : "Stop transport"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      {target && (
        <>
          <p className="text-[12.5px] text-lx-ink">Stopping transport for <b className="text-lx-navy">{target.student}</b> ({target.route_name} · {target.stop} · {target.mode}). The charge is prorated to the months used and the unused part is credited back to the student.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Stop month" required hint="The student uses transport up to and including this month">
              <input type="month" className={inputCls} value={stopMonth} onChange={e => setStopMonth(e.target.value)} />
            </Field>
            <Field label="Reason" required>
              <input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. family relocated" />
            </Field>
          </div>
        </>
      )}
    </Modal>
  );
}

/* ============================ Operations › Store (SRV-01, SRV-02) ============================ */

export function BnrStorePanel() {
  const itemsQ = useApi<any>("/api/bnr/store/items");
  const assignsQ = useApi<any>("/api/bnr/store/assignments");
  const [addOpen, setAddOpen] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const items: any[] = itemsQ.data?.items || [];
  const assignments: any[] = assignsQ.data?.assignments || [];
  const markIssued = async (a: any) => {
    setMsg("");
    try {
      await api<any>(`/api/bnr/store/assignments/${a.id}/issue`, { method: "POST", body: "{}" });
      setMsg(`"${a.item_name}" marked issued to ${a.student}.`);
      assignsQ.reload();
    } catch (e: any) { setMsg(e.message); }
  };
  return (
    <Panel title="Store — uniform & books" subtitle="Items, kits and issue tracking; assignments create Uniform / Books fee charges (SRV-01/02)"
      actions={<div className="flex gap-1.5">
        <Button size="sm" variant="outline" onClick={() => { itemsQ.reload(); assignsQ.reload(); }}>Refresh</Button>
        <Button size="sm" variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>Add item</Button>
      </div>}>
      {msg && <Banner tone="success">{msg}</Banner>}
      <div className="grid gap-3 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-lx-navy">Items ({items.length})</div>
          {itemsQ.loading ? <LoadingSkeleton rows={3} /> : items.length === 0 ? (
            <EmptyState title="No items" description="Add uniform sets and book sets with their prices." icon={ShoppingBag} />
          ) : (
            <div className="learnx-scroll max-h-72 overflow-y-auto pr-1">
              <DataTable rows={items} rowKey={(i: any) => String(i.id)} columns={[
                { key: "name", label: "Item", render: i => <span className="font-medium">{i.name}</span> },
                { key: "category", label: "Category", render: i => <StatusPill status={i.category === "UNIFORM" ? "Uniform" : "Books"} /> },
                { key: "size", label: "Size", render: i => i.size || "—" },
                { key: "price", label: "Price", className: "text-right", render: i => <span className="tabular-nums">{INR(i.price)}</span> },
              ]} />
            </div>
          )}
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-lx-navy">Assignments & issue status ({assignments.length})</div>
          {assignsQ.loading ? <LoadingSkeleton rows={3} /> : assignments.length === 0 ? (
            <EmptyState title="No store assignments" description="Assign uniform and book sets from a student's Profile → Services tab." icon={ShoppingBag} />
          ) : (
            <div className="learnx-scroll max-h-72 overflow-y-auto pr-1">
              <DataTable rows={assignments} rowKey={(a: any) => String(a.id)} columns={[
                { key: "student", label: "Student", render: a => <span className="font-medium">{a.student}<span className="ml-1 font-mono text-[10.5px] text-slate-400">{a.admission_no}</span></span> },
                { key: "item_name", label: "Item", render: a => <span className="text-[11.5px]">{a.item_name} × {a.qty}</span> },
                { key: "fee_amount", label: "Charge", className: "text-right", render: a => <span className="tabular-nums">{INR(a.fee_amount)}</span> },
                { key: "issue_status", label: "Issue", render: a => <StatusPill status={a.issue_status} /> },
                { key: "actions", label: "", className: "text-right", render: a => a.issue_status !== "Issued" ? (
                  <Button size="sm" variant="ghost" icon={CheckCircle2} onClick={() => markIssued(a)}>Mark issued</Button>
                ) : <span className="text-[10.5px] text-slate-400">{String(a.issued_at || "").slice(0, 10)}</span> },
              ]} />
            </div>
          )}
        </div>
      </div>
      <AddItemModal open={addOpen} onClose={() => setAddOpen(false)} onDone={m => { setMsg(m); itemsQ.reload(); }} />
      <p className="mt-2 text-[11px] text-slate-400">Issue tracking is Pending → Issued (date, by); the pending-issue list per class feeds the Store Keeper workspace KPIs.</p>
    </Panel>
  );
}

function AddItemModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const [form, setForm] = React.useState({ name: "", category: "UNIFORM", size: "", price: "" });
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setForm({ name: "", category: "UNIFORM", size: "", price: "" }); setErr(""); } }, [open]);
  const valid = form.name.trim() && Number(form.price) > 0;
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      await api<any>("/api/bnr/store/items", {
        method: "POST",
        body: JSON.stringify({ name: form.name.trim(), category: form.category, size: form.size.trim() || undefined, price: Number(form.price) }),
      });
      onDone(`Item "${form.name.trim()}" saved.`);
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Add store item" eyebrow="Operations · SRV-01"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Plus} disabled={!valid || busy} onClick={submit}>{busy ? "Saving…" : "Save item"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Item name" required>
            <input className={inputCls} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. School Uniform Set (Grade 6-8)" />
          </Field>
        </div>
        <Field label="Category" required>
          <Select value={form.category} onChange={v => setForm(f => ({ ...f, category: v }))} className="w-full"
            options={[{ value: "UNIFORM", label: "Uniform" }, { value: "BOOKS", label: "Books" }]} />
        </Field>
        <Field label="Size (optional)">
          <input className={inputCls} value={form.size} onChange={e => setForm(f => ({ ...f, size: e.target.value }))} placeholder="e.g. Age 11-15" />
        </Field>
        <Field label={`Price (${CUR()})`} required>
          <input type="number" min={0} step="0.01" className={inputCls} value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="e.g. 2400" />
        </Field>
      </div>
    </Modal>
  );
}

/* ============================ Student 360 › Services (SRV-01) ============================ */

export function StudentServicesSection({ id }: { id: number }) {
  const transportQ = useApi<any>(`/api/bnr/transport/assignments?student_id=${id}`);
  const storeQ = useApi<any>(`/api/bnr/store/assignments?student_id=${id}`);
  const routesQ = useApi<any>("/api/bnr/transport/routes");
  const itemsQ = useApi<any>("/api/bnr/store/items");
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [stopTarget, setStopTarget] = React.useState<any>(null);
  // transport assignment form
  const [tForm, setTForm] = React.useState({ route_id: "", stop: "", mode: "Pickup Only", start_month: thisMonth() });
  // store assignment form
  const [sForm, setSForm] = React.useState({ item_id: "", qty: "1" });
  const routes: any[] = routesQ.data?.routes || [];
  const route = routes.find(r => String(r.id) === tForm.route_id);
  const stops: any[] = route?.stops || [];
  const items: any[] = itemsQ.data?.items || [];
  const transport: any[] = transportQ.data?.assignments || [];
  const store: any[] = storeQ.data?.assignments || [];
  const hasActiveTransport = transport.some(t => t.status === "Assigned");

  const assignTransport = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await api<any>("/api/bnr/transport/assign", {
        method: "POST",
        body: JSON.stringify({ student_id: id, route_id: Number(tForm.route_id), stop: tForm.stop || stops[0]?.name, mode: tForm.mode, start_month: tForm.start_month || undefined }),
      });
      const a = r.assignment;
      setMsg(`Transport assigned — ${route?.name} · ${a.stop} · ${a.mode}${a.prorated ? ` · ${INR(a.full_rate)} prorated to ${INR(a.fee_amount)} (${a.months_charged}/${a.ay_months} months from ${a.start_month}, G08)` : ` · ${INR(a.fee_amount)}`}.`);
      transportQ.reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const assignStore = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const item = items.find(i => String(i.id) === sForm.item_id);
      const r = await api<any>("/api/bnr/store/assign", {
        method: "POST",
        body: JSON.stringify({ student_id: id, item_id: Number(sForm.item_id), qty: Number(sForm.qty) || 1 }),
      });
      setMsg(`${item?.name} assigned — ${INR(r.assignment.fee_amount)} under the ${item?.category === "UNIFORM" ? "Uniform" : "Books"} head. Issue status: Pending.`);
      storeQ.reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const markIssued = async (a: any) => {
    setBusy(true); setErr(""); setMsg("");
    try {
      await api<any>(`/api/bnr/store/assignments/${a.id}/issue`, { method: "POST", body: "{}" });
      setMsg(`"${a.item_name}" marked issued.`);
      storeQ.reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <section className="rounded-2xl border border-lx-border bg-white p-4 shadow-sm">
      <h2 className="text-[15px] font-bold text-lx-navy">Services — transport, uniform & books</h2>
      <p className="mt-0.5 text-[12px] text-lx-ink">Assign after admission; every assignment creates a charge under the matching fee head and is collected at the same fee desk (SRV-01/02).</p>
      {msg && <div className="mt-2"><Banner tone="success">{msg}</Banner></div>}
      {err && <div className="mt-2"><Banner tone="danger">{err}</Banner></div>}

      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        {/* transport */}
        <div className="rounded-xl border border-lx-border bg-lx-soft/30 p-3">
          <div className="text-[12.5px] font-bold text-lx-navy">Transport</div>
          {transport.length ? transport.map(t => (
            <div key={t.id} className="mt-2 rounded-lg border border-lx-border bg-white px-2.5 py-2 text-[11.5px]">
              <div className="font-semibold text-lx-navy">{t.route_name} · {t.stop}</div>
              <div className="text-lx-ink">{t.mode} · from {t.start_month || "AY start"} · {INR(t.fee_amount)}
                {t.status === "Stopped" ? ` · stopped ${t.stop_month || ""}` : ""}</div>
              <div className="mt-1 flex items-center gap-2">
                <StatusPill status={t.status} />
                {t.status === "Assigned" && <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={Ban} onClick={() => setStopTarget(t)}>Stop</Button>}
              </div>
            </div>
          )) : <div className="mt-1.5 text-[11.5px] text-slate-400">No transport assigned.</div>}
          {!hasActiveTransport && (
            <div className="mt-2.5 space-y-2 border-t border-lx-border pt-2.5">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Route" required>
                  <Select value={tForm.route_id} onChange={v => setTForm(f => ({ ...f, route_id: v, stop: "" }))} className="w-full"
                    placeholder="Select route…" options={routes.map(r => ({ value: String(r.id), label: r.name }))} />
                </Field>
                <Field label="Stop" required>
                  <Select value={tForm.stop} onChange={v => setTForm(f => ({ ...f, stop: v }))} className="w-full"
                    placeholder="Select stop…" options={stops.map(s => ({ value: s.name, label: `${s.name} · ${INR(tForm.mode === "Pickup Only" ? s.pickup : tForm.mode === "Drop Only" ? s.drop : s.both)}` }))} />
                </Field>
                <Field label="Mode" required>
                  <Select value={tForm.mode} onChange={v => setTForm(f => ({ ...f, mode: v }))} className="w-full"
                    options={TRANSPORT_MODES.map(m => ({ value: m, label: m }))} />
                </Field>
                <Field label="Start month" hint="Blank = full AY; a later month prorates (G08)">
                  <input type="month" className={inputCls} value={tForm.start_month} onChange={e => setTForm(f => ({ ...f, start_month: e.target.value }))} />
                </Field>
              </div>
              <Button size="sm" variant="primary" icon={busy ? Loader2 : Bus} disabled={busy || !tForm.route_id} onClick={assignTransport}>Assign transport</Button>
            </div>
          )}
        </div>

        {/* store */}
        <div className="rounded-xl border border-lx-border bg-lx-soft/30 p-3">
          <div className="text-[12.5px] font-bold text-lx-navy">Uniform & books</div>
          {store.length ? store.map(a => (
            <div key={a.id} className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-lx-border bg-white px-2.5 py-2 text-[11.5px]">
              <div>
                <div className="font-semibold text-lx-navy">{a.item_name} × {a.qty}</div>
                <div className="text-lx-ink">{INR(a.fee_amount)}{a.issued_at ? ` · issued ${String(a.issued_at).slice(0, 10)}` : ""}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusPill status={a.issue_status} />
                {a.issue_status !== "Issued" && <Button size="sm" variant="ghost" icon={CheckCircle2} disabled={busy} onClick={() => markIssued(a)}>Issue</Button>}
              </div>
            </div>
          )) : <div className="mt-1.5 text-[11.5px] text-slate-400">No uniform or book sets assigned.</div>}
          <div className="mt-2.5 space-y-2 border-t border-lx-border pt-2.5">
            <div className="grid grid-cols-[2fr_1fr] gap-2">
              <Field label="Item" required>
                <Select value={sForm.item_id} onChange={v => setSForm(f => ({ ...f, item_id: v }))} className="w-full"
                  placeholder="Select item…" options={items.map(i => ({ value: String(i.id), label: `${i.name}${i.size ? ` (${i.size})` : ""} · ${INR(i.price)}` }))} />
              </Field>
              <Field label="Qty" required>
                <input type="number" min={1} className={inputCls} value={sForm.qty} onChange={e => setSForm(f => ({ ...f, qty: e.target.value }))} />
              </Field>
            </div>
            <Button size="sm" variant="primary" icon={busy ? Loader2 : ShoppingBag} disabled={busy || !sForm.item_id} onClick={assignStore}>Assign & charge</Button>
          </div>
        </div>
      </div>

      <StopTransportModal target={stopTarget} onClose={() => setStopTarget(null)}
        onDone={m => { setMsg(m); transportQ.reload(); }} />
    </section>
  );
}
