"use client";
// M1 Fleet & Fuel (Volume 2 §13) — vehicle register, fuel log with Fuel Guard,
// maintenance, trip sheets, cost dashboard, compliance calendar and reports.
// Fuel paid through the Payout Desk creates the Fuel Log entry automatically.
import * as React from "react";
import { Bus, Fuel, Wrench, AlertTriangle, Plus, ClipboardList, Gauge } from "lucide-react";
import { api } from "@/lib/school/api";
import {
  ModuleShell, SuiteRegister, ReportsTab, AuditTab, DocsTab, KpisRow, INR, dmy, toastS,
  Panel, Button, Modal, Field, inputCls, Select, useApi, LoadingSkeleton, Banner, Chip, StatusChip, EmptyState,
} from "./kit";

export function FleetModuleView() {
  const [tab, setTab] = React.useState("overview");
  return (
    <ModuleShell
      title="Fleet & Fuel"
      description="One register for vehicles, drivers, routes, fuel, maintenance and compliance — cost per bus and per child, with Fuel Guard on every fill."
      tabs={[
        { key: "overview", label: "Overview" }, { key: "vehicles", label: "Vehicles" }, { key: "drivers", label: "Drivers" }, { key: "routes", label: "Routes" },
        { key: "fuel", label: "Fuel Log" },
        { key: "service", label: "Maintenance" }, { key: "trips", label: "Trip Sheets" },
        { key: "reports", label: "Reports" }, { key: "audit", label: "Audit" }, { key: "docs", label: "Documentation" },
      ]}
      active={tab} onChange={setTab}>
      {tab === "overview" && <FleetOverview />}
      {tab === "vehicles" && <VehiclesRegister />}
      {tab === "drivers" && <DriversRegister />}
      {tab === "routes" && <RoutesRegister />}
      {tab === "fuel" && <FuelRegister />}
      {tab === "service" && <ServiceRegister />}
      {tab === "trips" && <TripsRegister />}
      {tab === "reports" && <ReportsTab module="fleet" />}
      {tab === "audit" && <AuditTab module="fleet" />}
      {tab === "docs" && <DocsTab module="fleet" />}
    </ModuleShell>
  );
}

function FleetOverview() {
  const { data, loading } = useApi<any>("/api/suite/v2/fleet/overview", []);
  const k = data?.kpis;
  if (loading) return <LoadingSkeleton rows={5} />;
  return (
    <div className="space-y-4">
      <KpisRow kpis={[
        { label: "Active vehicles", value: k?.vehicles ?? "—", icon: <Bus className="h-5 w-5" /> },
        { label: "Fuel spend (MTD)", value: INR(k?.fuel_mtd), tone: "orange", icon: <Fuel className="h-5 w-5" /> },
        { label: "Fuel + maintenance (FY)", value: INR((k?.fuel_ytd || 0) + (k?.maint_ytd || 0)), sub: `Fuel ${INR(k?.fuel_ytd)} · maint ${INR(k?.maint_ytd)}`, icon: <Wrench className="h-5 w-5" /> },
        { label: "Cost / child / day", value: INR(k?.cost_per_child_per_day), sub: "The committee's number", tone: "green", icon: <Gauge className="h-5 w-5" /> },
      ]} />
      <Banner tone="blue" title="Payout Desk linkage">{data?.payout_link}</Banner>
      <Panel title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" /> Fuel Guard — flagged fills</span>}
        subtitle="Fill vs tank capacity, odometer vs route distance and unusual frequency, on every entry">
        {(data?.fuel_guard || []).length === 0 ? <EmptyState title="No flagged fills" description="Every fill is within tank capacity and ahead of the previous odometer." /> : (
          <div className="space-y-2">
            {data.fuel_guard.map((g: any) => (
              <div key={g.id} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip status="watch">Review</Chip>
                  <b className="text-[12.5px] text-lx-navy">{g.vehicle}</b>
                  <span className="text-[11.5px] text-slate-500">{dmy(g.date)} · {g.litres} L of {g.tank} L tank · {INR(g.amount)}</span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-1">
                  {(g.flags || []).map((f: string, i: number) => <li key={i} className="text-[11.5px] font-medium text-amber-700">• {f}</li>)}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function VehiclesRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "fleet/vehicles",
      searchPlaceholder: "Search registration, GPS id, driver…",
      filters: [
        { key: "status", label: "statuses", options: [{ value: "active", label: "Active" }, { value: "maintenance", label: "In maintenance" }] },
        { key: "type", label: "types", options: [{ value: "Bus", label: "Bus" }, { value: "Van", label: "Van" }] },
      ],
      columns: [
        { key: "reg_no", label: "Vehicle", render: r => <span className="font-mono text-[12px] font-bold text-lx-navy">{r.reg_no}</span> },
        { key: "vehicle_type", label: "Type", render: r => <Chip>{r.vehicle_type}</Chip> },
        { key: "seats", label: "Seats" },
        { key: "fuel_type", label: "Fuel" },
        { key: "tank_capacity", label: "Tank (L)" },
        { key: "odometer", label: "Odometer (km)", render: r => Number(r.odometer || 0).toLocaleString("en-IN") },
        { key: "driver", label: "Driver", render: r => r.driver || "—" },
        { key: "route", label: "Route", render: r => r.route || "—" },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status === "active" ? "Active" : "Maintenance"} /> },
      ],
      rowTitle: r => r.reg_no,
      rowChips: r => <><Chip>{r.vehicle_type}</Chip><StatusChip status={r.status === "active" ? "Active" : "Maintenance"} /></>,
      summaryFields: r => [
        ["Registration", r.reg_no], ["Type / seats", `${r.vehicle_type} · ${r.seats}`], ["Fuel", r.fuel_type],
        ["Tank capacity", `${r.tank_capacity} L`], ["Odometer", `${Number(r.odometer || 0).toLocaleString("en-IN")} km`], ["GPS id", r.gps_id || "—"],
        ["Driver", r.driver || "—"], ["Route", r.route || "—"], ["Campus", r.campus],
      ],
      detailTabs: r => [
        {
          key: "cost", label: "Cost & activity", content: (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {[["Fuel spend", INR(r.cost?.fuel)], ["Maintenance", INR(r.cost?.maint)], ["Total cost", INR((r.cost?.fuel || 0) + (r.cost?.maint || 0))]].map(([k2, v]) => (
                  <div key={k2 as string} className="rounded-lg border border-lx-border px-3 py-2 text-center">
                    <div className="text-[10px] font-bold uppercase text-slate-400">{k2}</div>
                    <div className="text-[13px] font-bold text-lx-navy">{v}</div>
                  </div>
                ))}
              </div>
              <Panel title="Recent fuel entries">
                {(r.fuel_recent || []).length ? (
                  <table className="w-full text-[12px]">
                    <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Date</th><th>Litres</th><th className="text-right">Amount</th><th>Odometer</th><th>Voucher</th></tr></thead>
                    <tbody>{r.fuel_recent.map((f: any, i: number) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0">
                        <td className="py-1.5">{dmy(f.entry_date)}</td><td>{f.litres}</td>
                        <td className="text-right tabular-nums">{INR(f.amount)}</td><td>{Number(f.odometer || 0).toLocaleString("en-IN")}</td>
                        <td>{f.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{f.voucher_no}</span> : "—"}</td>
                      </tr>))}</tbody>
                  </table>
                ) : <p className="text-[12px] text-slate-400">No fuel entries yet.</p>}
              </Panel>
              <Panel title="Recent maintenance">
                {(r.service_recent || []).length ? (
                  <div className="space-y-1.5">{r.service_recent.map((s: any) => (
                    <div key={s.id} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                      <span className="min-w-0 truncate"><b className="text-lx-navy">{s.order_no}</b> · {s.notes}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-lx-navy">{INR(s.cost)}</span>
                    </div>))}</div>
                ) : <p className="text-[12px] text-slate-400">No service orders yet.</p>}
              </Panel>
            </div>
          ),
        },
      ],
    }} />
  );
}

function FuelRegister() {
  const [open, setOpen] = React.useState(false);
  const [vehicles, setVehicles] = React.useState<any[]>([]);
  React.useEffect(() => { api<any>("/api/suite/v2/fleet/vehicles?limit=50").then(r => setVehicles(r.rows || [])).catch(() => { }); }, []);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "fleet/fuel",
        searchPlaceholder: "Search registration or bill no…",
        filters: [{ key: "mode", label: "pay modes", options: [{ value: "direct", label: "Direct settlement" }, { value: "advance", label: "Driver advance" }] },
        { key: "source", label: "sources", options: [{ value: "manual", label: "Manual entry" }, { value: "Payout Desk", label: "Payout Desk" }] }],
        columns: [
          { key: "entry_date", label: "Date", render: r => dmy(r.entry_date) },
          { key: "vehicle", label: "Vehicle", render: r => <span className="font-mono text-[12px] font-bold text-lx-navy">{r.vehicle}</span> },
          { key: "litres", label: "Litres" },
          { key: "rate", label: "Rate", render: r => INR(r.rate) },
          { key: "amount", label: "Amount", render: r => <b className="tabular-nums text-lx-navy">{INR(r.amount)}</b> },
          { key: "odometer", label: "Odometer", render: r => Number(r.odometer || 0).toLocaleString("en-IN") },
          { key: "pay_mode", label: "Mode", render: r => <Chip>{r.pay_mode === "advance" ? "Advance" : "Direct"}</Chip> },
          { key: "source_module", label: "Source", render: r => <Chip>{r.source_module === "Payout Desk" ? "Payout Desk" : "Manual"}</Chip> },
          { key: "voucher_no", label: "Voucher", render: r => r.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.voucher_no}</span> : "—" },
          { key: "guard", label: "Guard", render: r => r.flags_json && String(r.flags_json).includes("fuel_guard") ? <Chip status="overdue">Flag</Chip> : <span className="text-slate-300">OK</span> },
        ],
        rowTitle: r => `Fuel — ${r.vehicle} · ${dmy(r.entry_date)}`,
        rowChips: r => <>{r.flags?.fuel_guard?.length ? <Chip status="overdue">Fuel Guard</Chip> : null}<Chip>{r.pay_mode === "advance" ? "Advance" : "Direct"}</Chip></>,
        summaryFields: r => [
          ["Vehicle", r.vehicle], ["Date", dmy(r.entry_date)], ["Litres", `${r.litres} L`],
          ["Rate", INR(r.rate)], ["Amount", INR(r.amount)], ["Odometer", `${Number(r.odometer || 0).toLocaleString("en-IN")} km`],
          ["Pay mode", r.pay_mode === "advance" ? "Driver advance" : "Direct"], ["Bill no", r.bill_no || "—"], ["Voucher", r.voucher_no || "—"],
        ],
        detailTabs: r => [
          {
            key: "guard", label: "Fuel Guard", content: (
              <div className="space-y-2">
                {(r.flags?.fuel_guard || []).length ? (
                  r.flags.fuel_guard.map((f: string, i: number) => <Banner key={i} tone="warn" title="Flagged">{f}</Banner>)
                ) : <Banner tone="success" title="Clean entry">Fill is within tank capacity and the odometer is ahead of the previous fill — no anomalies.</Banner>}
                <p className="text-[11.5px] text-slate-400">Fuel Guard checks fill vs tank capacity, odometer vs route distance and unusual frequency on every entry — manual or from the Payout Desk.</p>
              </div>
            ),
          },
        ],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Fuel entry</Button>,
      }} />
      <FuelCreateModal open={open} onClose={() => setOpen(false)} vehicles={vehicles} />
    </>
  );
}

function FuelCreateModal({ open, onClose, vehicles }: { open: boolean; onClose: () => void; vehicles: any[] }) {
  const [f, setF] = React.useState({ vehicle_id: "", entry_date: new Date().toISOString().slice(0, 10), litres: "", rate: "", pay_mode: "direct", bill_no: "", odometer: "" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/fleet/fuel", { method: "POST", body: JSON.stringify({ ...f, vehicle_id: Number(f.vehicle_id), litres: Number(f.litres), rate: Number(f.rate), odometer: f.odometer ? Number(f.odometer) : undefined }) });
      toastS(`Fuel entry saved${r.voucher_no ? ` — voucher ${r.voucher_no} posted` : ""}${r.fuel_guard?.length ? ` · Fuel Guard: ${r.fuel_guard.join("; ")}` : ""}`);
      onClose();
      setF({ ...f, litres: "", rate: "", bill_no: "", odometer: "" });
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New fuel entry">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vehicle" required>
          <Select value={f.vehicle_id} onChange={v => setF({ ...f, vehicle_id: v })} placeholder="Select vehicle"
            options={vehicles.map(v => ({ value: String(v.id), label: `${v.reg_no} (tank ${v.tank_capacity} L)` }))} />
        </Field>
        <Field label="Date" required><input type="date" className={inputCls} value={f.entry_date} onChange={e => setF({ ...f, entry_date: e.target.value })} /></Field>
        <Field label="Litres" required hint="Fuel Guard compares this with tank capacity"><input className={inputCls} value={f.litres} onChange={e => setF({ ...f, litres: e.target.value })} placeholder="e.g. 40" /></Field>
        <Field label="Rate (₹/L)" required><input className={inputCls} value={f.rate} onChange={e => setF({ ...f, rate: e.target.value })} placeholder="e.g. 94.60" /></Field>
        <Field label="Odometer (km)"><input className={inputCls} value={f.odometer} onChange={e => setF({ ...f, odometer: e.target.value })} placeholder="e.g. 84500" /></Field>
        <Field label="Pay mode">
          <Select value={f.pay_mode} onChange={v => setF({ ...f, pay_mode: v })} options={[
            { value: "direct", label: "Direct settlement (Dr Transport & Fuel)" },
            { value: "advance", label: "Driver advance (Dr Advances)" }]} />
        </Field>
        <Field label="Bill no"><input className={inputCls} value={f.bill_no} onChange={e => setF({ ...f, bill_no: e.target.value })} placeholder="e.g. FUEL/2688" /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={Fuel} loading={busy} disabled={!f.vehicle_id || !f.litres || !f.rate} onClick={submit}>Save & post</Button>
      </div>
    </Modal>
  );
}

function ServiceRegister() {
  const [open, setOpen] = React.useState(false);
  const [vehicles, setVehicles] = React.useState<any[]>([]);
  React.useEffect(() => { api<any>("/api/suite/v2/fleet/vehicles?limit=50").then(r => setVehicles(r.rows || [])).catch(() => { }); }, []);
  return (
    <>
      <SuiteRegister cfg={{
        entity: "fleet/service",
        searchPlaceholder: "Search order no, vehicle, notes…",
        filters: [{ key: "status", label: "statuses", options: [{ value: "completed", label: "Completed" }, { value: "open", label: "Open" }] }],
        columns: [
          { key: "order_no", label: "Order", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.order_no}</span> },
          { key: "vehicle", label: "Vehicle", render: r => <span className="font-mono text-[12px] text-lx-navy">{r.vehicle}</span> },
          { key: "kind", label: "Kind", render: r => <Chip>{r.kind}</Chip> },
          { key: "notes", label: "Work" },
          { key: "vendor", label: "Vendor", render: r => r.vendor || "—" },
          { key: "service_date", label: "Date", render: r => dmy(r.service_date) },
          { key: "cost", label: "Cost", render: r => <b className="tabular-nums text-lx-navy">{INR(r.cost)}</b> },
          { key: "voucher_no", label: "Voucher", render: r => r.voucher_no ? <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.voucher_no}</span> : "—" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "completed" ? "Completed" : "Open"} /> },
        ],
        rowTitle: r => r.order_no,
        rowChips: r => <><Chip>{r.kind}</Chip><StatusChip status={r.status === "completed" ? "Completed" : "Open"} /></>,
        summaryFields: r => [
          ["Order", r.order_no], ["Vehicle", r.vehicle], ["Kind", r.kind], ["Work", r.notes],
          ["Vendor", r.vendor || "—"], ["Date", dmy(r.service_date)], ["Odometer", r.odometer ? `${Number(r.odometer).toLocaleString("en-IN")} km` : "—"],
          ["Cost", INR(r.cost)], ["Voucher", r.voucher_no || "—"],
        ],
        create: <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Service order</Button>,
      }} />
      <ServiceCreateModal open={open} onClose={() => setOpen(false)} vehicles={vehicles} />
    </>
  );
}

function ServiceCreateModal({ open, onClose, vehicles }: { open: boolean; onClose: () => void; vehicles: any[] }) {
  const [f, setF] = React.useState({ vehicle_id: "", kind: "service", service_date: new Date().toISOString().slice(0, 10), cost: "", odometer: "", notes: "" });
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api("/api/suite/v2/fleet/service", { method: "POST", body: JSON.stringify({ ...f, vehicle_id: Number(f.vehicle_id), cost: Number(f.cost), odometer: f.odometer ? Number(f.odometer) : undefined }) });
      toastS(r.approval ? `Service order ${r.order_no} saved — approval requested (${r.approval})` : `Service order ${r.order_no} saved — voucher ${r.voucher_no} posted`);
      onClose();
    } catch (e: any) { toastS(e.message || "Could not save"); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New service order">
      <Banner tone="blue">Work above ₹20,000 goes to the universal approvals inbox first; below that the maintenance voucher posts immediately.</Banner>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Vehicle" required>
          <Select value={f.vehicle_id} onChange={v => setF({ ...f, vehicle_id: v })} placeholder="Select vehicle" options={vehicles.map(v => ({ value: String(v.id), label: v.reg_no }))} />
        </Field>
        <Field label="Kind">
          <Select value={f.kind} onChange={v => setF({ ...f, kind: v })} options={[
            { value: "service", label: "Periodic service" }, { value: "repair", label: "Repair" }, { value: "tyre", label: "Tyre" }, { value: "battery", label: "Battery" }]} />
        </Field>
        <Field label="Date" required><input type="date" className={inputCls} value={f.service_date} onChange={e => setF({ ...f, service_date: e.target.value })} /></Field>
        <Field label="Cost (₹)" required><input className={inputCls} value={f.cost} onChange={e => setF({ ...f, cost: e.target.value })} placeholder="e.g. 4850" /></Field>
        <Field label="Odometer (km)"><input className={inputCls} value={f.odometer} onChange={e => setF({ ...f, odometer: e.target.value })} /></Field>
        <Field label="Work description"><input className={inputCls} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="e.g. Oil and filter change" /></Field>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={Wrench} loading={busy} disabled={!f.vehicle_id || !f.cost} onClick={submit}>Save</Button>
      </div>
    </Modal>
  );
}

function TripsRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "fleet/trips",
      searchPlaceholder: "Trip sheets are read-only registers from daily operations",
      columns: [
        { key: "sheet_no", label: "Sheet", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.sheet_no}</span> },
        { key: "vehicle", label: "Vehicle", render: r => <span className="font-mono text-[12px] text-lx-navy">{r.vehicle}</span> },
        { key: "trip_date", label: "Date", render: r => dmy(r.trip_date) },
        { key: "trips", label: "Trips" },
        { key: "km_run", label: "Km run", render: r => Number(r.km_run || 0).toLocaleString("en-IN") },
        { key: "students_carried", label: "Students" },
        { key: "status", label: "Status", render: r => <StatusChip status="Submitted" /> },
      ],
      rowTitle: r => r.sheet_no,
      rowChips: () => <Chip>Trip sheet</Chip>,
      summaryFields: r => [
        ["Sheet", r.sheet_no], ["Vehicle", r.vehicle], ["Date", dmy(r.trip_date)],
        ["Trips", r.trips], ["Km run", `${Number(r.km_run || 0).toLocaleString("en-IN")} km`], ["Students carried", r.students_carried],
      ],
      create: undefined,
    }} />
  );
}

/* ==== §13 M1 additions: Drivers roster + Routes (party master is the single source, K7) ==== */
function DriversRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "fleet/drivers",
      searchPlaceholder: "Search driver, mobile, vehicle…",
      filters: [{ key: "status", label: "statuses", options: [{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }] }],
      columns: [
        { key: "display_name", label: "Driver", render: r => <span className="font-semibold text-lx-navy">{r.display_name}</span> },
        { key: "mobile", label: "Mobile", render: r => r.mobile || "—" },
        { key: "vehicle", label: "Vehicle", render: r => r.vehicle ? <span className="font-mono text-[12px] font-bold text-lx-navy">{r.vehicle}</span> : <Chip status="overdue">Unassigned</Chip> },
        { key: "route", label: "Route", render: r => r.route || "—" },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status === "active" ? "Active" : "Inactive"} /> },
      ],
      rowTitle: r => r.display_name,
      rowChips: r => <>{r.vehicle ? null : <Chip status="overdue">No vehicle</Chip>}<Chip>Driver</Chip></>,
      summaryFields: r => [
        ["Driver", r.display_name], ["Mobile", r.mobile || "—"], ["Email", r.email || "—"],
        ["Vehicle", r.vehicle || "—"], ["Route", r.route || "—"], ["Licence", r.profile?.licence_no || "—"],
      ],
      detailTabs: r => [
        {
          key: "activity", label: "Fuel, advances & trips", content: (
            <div className="space-y-3">
              <Panel title="Recent fuel entries (this driver's vehicle)">
                {(r.fuel_recent || []).length ? (
                  <table className="w-full text-[12px]">
                    <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Date</th><th>Vehicle</th><th>Litres</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>{r.fuel_recent.map((f: any, i: number) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0">
                        <td className="py-1.5">{dmy(f.entry_date)}</td><td className="font-mono">{f.vehicle}</td><td>{f.litres}</td>
                        <td className="text-right tabular-nums">{INR(f.amount)}</td>
                      </tr>))}</tbody>
                  </table>
                ) : <p className="text-[12px] text-slate-400">No fuel entries yet.</p>}
              </Panel>
              <Panel title="Payout Desk advances">
                {(r.advances || []).length ? (
                  <div className="space-y-1.5">{r.advances.map((a: any, i: number) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                      <span><b className="font-mono text-[11px] text-lx-navy">{a.voucher_no}</b> · {a.narration}</span>
                      <b className="tabular-nums text-lx-navy">{INR(a.amount)}</b>
                    </div>))}</div>
                ) : <p className="text-[12px] text-slate-400">No advances — the Payout Desk auto-fills this driver's vehicle and route.</p>}
              </Panel>
              <Panel title="Recent trip sheets">
                {(r.trips_recent || []).length ? (
                  <div className="space-y-1.5">{r.trips_recent.map((t: any, i: number) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                      <span><b className="font-mono text-[11px] text-lx-navy">{t.sheet_no}</b> · {dmy(t.trip_date)}</span>
                      <span>{Number(t.km_run || 0).toLocaleString("en-IN")} km · {t.students_carried} students</span>
                    </div>))}</div>
                ) : <p className="text-[12px] text-slate-400">No trip sheets yet.</p>}
              </Panel>
            </div>
          ),
        },
      ],
      create: undefined,
    }} />
  );
}

/* §13 M1 — Routes and stops with live vehicle + student counts (transport fee link) */
function RoutesRegister() {
  return (
    <SuiteRegister cfg={{
      entity: "fleet/routes",
      searchPlaceholder: "Search route code or name…",
      columns: [
        { key: "code", label: "Code", render: r => <span className="font-mono text-[11.5px] font-bold text-lx-navy">{r.code}</span> },
        { key: "name", label: "Route", render: r => <span className="font-semibold text-lx-navy">{r.name}</span> },
        { key: "stops_count", label: "Stops" },
        { key: "distance_km", label: "Distance (km)", render: r => Number(r.distance_km || 0).toFixed(1) },
        { key: "vehicles_assigned", label: "Vehicles", render: r => <b>{r.vehicles_assigned ?? 0}</b> },
        { key: "students_on_route", label: "Students", render: r => <b>{r.students_on_route ?? 0}</b> },
        { key: "optimization_status", label: "Status", render: r => <Chip>{r.optimization_status || "—"}</Chip> },
      ],
      rowTitle: r => `${r.code} — ${r.name}`,
      rowChips: r => <Chip>{r.vehicles_assigned ?? 0} vehicle{(r.vehicles_assigned ?? 0) === 1 ? "" : "s"}</Chip>,
      summaryFields: r => [
        ["Code", r.code], ["Route", r.name], ["Stops", r.stops_count], ["Distance", `${Number(r.distance_km || 0).toFixed(1)} km`],
        ["Vehicles assigned", r.vehicles_assigned ?? 0], ["Students on route", r.students_on_route ?? 0],
      ],
      detailTabs: r => [
        {
          key: "vehicles", label: "Vehicles on route", content: (
            <Panel title="Assigned vehicles">
              {(r.vehicles || []).length ? (
                <table className="w-full text-[12px]">
                  <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Vehicle</th><th>Type</th><th>Seats</th><th>Driver</th></tr></thead>
                  <tbody>{r.vehicles.map((v: any, i: number) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0">
                      <td className="py-1.5 font-mono font-bold text-lx-navy">{v.reg_no}</td><td>{v.vehicle_type}</td><td>{v.seats}</td><td>{v.driver || "—"}</td>
                    </tr>))}</tbody>
                </table>
              ) : <EmptyState title="No vehicles assigned" description="Assign a vehicle to this route from the Vehicles register — the Payout Desk then auto-fills both." />}
            </Panel>
          ),
        },
      ],
      create: undefined,
    }} />
  );
}
