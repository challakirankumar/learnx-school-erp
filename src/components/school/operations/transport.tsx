"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Transport & Buses — routes & stops, fleet, allocation, live trips, incidents, fee rates and the route advisor.
import * as React from "react";
import { Bus, Route as RouteIcon, Users, AlertTriangle, MapPin, Plus, Pencil, Trash2, Printer, Navigation, Radio, CheckCircle2, Send, Gauge, Satellite, IdCard, Wallet, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { BnrTransportPanel } from "../bnr-services";
import { RouteAdvisor } from "../views/modules-extra";
import { ox, useOx, useAct, OxHeader, HBtn, KpiStrip, OxTabs, OxTable, FormModal, FieldSpec, Pill, Card, Btn, Loading, Failed, Bars, PersonPicker, Person, Dialog, inr, dmy, dmyt, hm, usePreview, ToastHost, PreviewHost, Sel, Progress } from "./ops-ui";
import { buildDoc, transportPass } from "./ops-docs";

const ROUTE_FIELDS = (vehicles: any[]): FieldSpec[] => [
  { k: "code", label: "Route code", required: true, placeholder: "R13", section: "Route" }, { k: "name", label: "Route name", required: true, span: 2, placeholder: "Hebbal Route" },
  { k: "start_point", label: "Start point" }, { k: "destination", label: "Destination" }, { k: "direction", label: "Trip direction", type: "select", options: ["Pickup", "Drop", "Both"] },
  { k: "vehicle_id", label: "Assign registered vehicle", type: "select", options: vehicles.map(v => ({ value: v.id, label: `${v.code} · ${v.reg} (${v.capacity} seats)` })), section: "Vehicle & crew" },
  { k: "bus_no", label: "Bus number" }, { k: "distance_km", label: "Distance (km)", type: "number" },
  { k: "driver_name", label: "Driver name" }, { k: "driver_phone", label: "Driver phone" }, { k: "attendant_name", label: "Attendant name" },
  { k: "attendant_phone", label: "Attendant phone" }, { k: "start_time", label: "Start time", type: "time", section: "Timing & fee" }, { k: "end_time", label: "Expected arrival", type: "time" },
  { k: "fee", label: `Monthly fee (${CUR()})`, type: "number" }, { k: "status", label: "Status", type: "select", options: ["active", "inactive"] }, { k: "notes", label: "Notes", type: "textarea" },
];
const STOP_FIELDS: FieldSpec[] = [
  { k: "name", label: "Stop name", required: true, span: 2 }, { k: "code", label: "Stop code" }, { k: "seq", label: "Sequence", type: "number" },
  { k: "landmark", label: "Landmark / address", span: 2 }, { k: "pickup_time", label: "Morning pickup", type: "time" }, { k: "drop_time", label: "Evening drop", type: "time" },
  { k: "lat", label: "Latitude", type: "number" }, { k: "lng", label: "Longitude", type: "number" },
];
const VEHICLE_FIELDS: FieldSpec[] = [
  { k: "code", label: "Bus code", required: true, placeholder: "BUS-09" }, { k: "reg", label: "Registration no", required: true }, { k: "kind", label: "Type", type: "select", options: ["Bus", "Mini bus", "Van", "Car"] },
  { k: "capacity", label: "Seats", type: "number" }, { k: "gps", label: "GPS device ID" }, { k: "status", label: "Status", type: "select", options: ["active", "maintenance", "retired"] },
  { k: "driver_name", label: "Regular driver" }, { k: "driver_phone", label: "Driver phone" }, { k: "fitness_exp", label: "Fitness valid till", type: "date", section: "Documents" },
  { k: "insurance_exp", label: "Insurance valid till", type: "date" }, { k: "permit_exp", label: "Permit valid till", type: "date" }, { k: "puc_exp", label: "PUC valid till", type: "date" },
];
const INCIDENT_FIELDS: FieldSpec[] = [
  { k: "kind", label: "Type", type: "select", required: true, options: ["Delay", "Breakdown", "Accident", "Behaviour", "Route deviation", "Other"] }, { k: "ref", label: "Bus / route" },
  { k: "severity", label: "Severity", type: "select", options: ["low", "medium", "high", "critical"] }, { k: "description", label: "What happened", type: "textarea", required: true },
  { k: "status", label: "Status", type: "select", options: ["open", "investigating", "resolved"] }, { k: "action", label: "Action taken", span: 2 },
];

export function TransportView() { return <ToastHost><PreviewHost><Transport /></PreviewHost></ToastHost>; }

function Transport() {
  const { data, loading, error, reload } = useOx<any>("/transport");
  const [tab, setTab] = React.useState("routes");
  const [form, setForm] = React.useState<{ kind: string; row?: any } | null>(null);
  const [sel, setSel] = React.useState<number | null>(null);
  const [alloc, setAlloc] = React.useState(false);
  const { act } = useAct(reload);
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis;
  const fields = form?.kind === "routes" ? ROUTE_FIELDS(data.vehicles) : form?.kind === "vehicles" ? VEHICLE_FIELDS : form?.kind === "stops" ? STOP_FIELDS : INCIDENT_FIELDS;
  const save = (v: any) => form!.row?.id ? ox(`/rec/${form!.kind}/${form!.row.id}`, v, "PUT") : ox(`/rec/${form!.kind}`, { ...(form!.row || {}), ...v });
  return (
    <div className="space-y-4">
      <OxHeader title="Transport & Bus Tracking" subtitle="Routes, stops, fleet, student allocation and live trips — connected to student profiles and fees" icon={Bus}
        actions={<><HBtn icon={Users} onClick={() => setAlloc(true)}>Allocate student</HBtn><HBtn icon={Bus} onClick={() => setForm({ kind: "vehicles" })}>Add vehicle</HBtn><HBtn icon={Plus} solid onClick={() => setForm({ kind: "routes", row: { direction: "Both", status: "active", start_point: data.settings?.school_name } })}>New route</HBtn></>} />
      <KpiStrip items={[
        { label: "Active routes", value: k.routes, hint: `${k.trips_today} trips today`, icon: RouteIcon },
        { label: "Vehicles", value: k.vehicles, hint: `${k.seats} seats in service`, icon: Bus, tone: "violet" },
        { label: "Allocated students", value: k.students.toLocaleString(NLOC()), hint: `${k.seat_pct}% seat utilisation`, icon: Users, tone: "green" },
        { label: "Open incidents", value: k.incidents, hint: data.compliance.length ? `${data.compliance.length} document alerts` : "Documents in order", icon: AlertTriangle, tone: k.incidents ? "amber" : "slate" },
      ]} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Transport analytics" sub="Live picture of the fleet" className="xl:col-span-2">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[["Seat utilisation", `${k.seat_pct}%`, Gauge], ["GPS coverage", `${k.gps}%`, Satellite], ["Live trips", k.live, Radio], ["Health score", `${Math.round(k.health)}/100`, CheckCircle2], ["Busiest route", k.busiest, RouteIcon]].map(([l, v, I]: any) => (
              <div key={l} className="rounded-xl border border-[#E6EAF2] bg-[#FAFBFE] px-3 py-2.5"><div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#5B677E]"><I className="h-3 w-3" />{l}</div><div className="mt-0.5 truncate text-[15px] font-bold text-[#0B1020]" title={String(v)}>{v}</div></div>
            ))}
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#DDE4FB] bg-[#F5F7FF] px-3 py-2 text-[12.5px] text-[#1B2B6E]"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" /><div>{data.advice.join(" ")}</div></div>
          <div className="mt-3">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-[#5B677E]">Seat utilisation by route</div>
            <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
              {data.util.filter((u: any) => u.capacity).slice(0, 12).map((u: any) => (
                <div key={u.code}><div className="flex justify-between text-[11.5px]"><span className="font-medium text-[#172B55]">{u.code} · {u.name}</span><span className={cn("font-semibold", u.pct > 100 ? "text-red-600" : "text-[#0B1020]")}>{u.students}/{u.capacity}</span></div>
                  <Progress pct={u.pct} tone={u.pct > 100 ? "amber" : u.pct > 60 ? "green" : "blue"} /></div>
              ))}
            </div>
          </div>
        </Card>
        <Card title="Vehicle documents" sub="Fitness, insurance, permit and PUC due within 30 days">
          {data.compliance.length === 0 ? <div className="py-6 text-center text-[12.5px] text-[#5B677E]">All vehicle documents are valid for the next 30 days.</div> : (
            <div className="space-y-2">{data.compliance.map((c: any, i: number) => (
              <div key={i} className="flex items-center justify-between gap-2 rounded-xl border border-[#EEF1F6] px-3 py-2">
                <div className="min-w-0"><div className="text-[12.5px] font-semibold text-[#0B1020]">{c.vehicle} · {c.doc}</div><div className="text-[11.5px] text-[#5B677E]">{c.reg} · {dmy(c.date)}</div></div>
                <Pill tone={c.days < 0 ? "red" : c.days <= 15 ? "amber" : "blue"}>{c.days < 0 ? `Expired ${-c.days}d ago` : `${c.days} days left`}</Pill>
              </div>))}</div>
          )}
        </Card>
      </div>
      <OxTabs value={tab} onChange={setTab} tabs={[
        { key: "routes", label: "Routes & stops", icon: RouteIcon, count: data.routes.length }, { key: "vehicles", label: "Vehicles", icon: Bus, count: data.vehicles.length },
        { key: "alloc", label: "Student allocation", icon: Users }, { key: "live", label: "Live tracking", icon: Navigation, count: k.live },
        { key: "incidents", label: "Incidents", icon: AlertTriangle, count: k.incidents }, { key: "fees", label: "Fee rates & advisor", icon: Wallet },
      ]} />
      {tab === "routes" && <Routes data={data} sel={sel} setSel={setSel} onEdit={(row: any) => setForm({ kind: "routes", row })} onStop={(row: any) => setForm({ kind: "stops", row })} act={act} />}
      {tab === "vehicles" && (
        <Card title="Fleet register" sub="Every bus with its GPS device, crew and document validity">
          <OxTable rows={data.vehicles} search={(r: any) => `${r.code} ${r.reg} ${r.driver_name}`} cols={[
            { key: "code", label: "Bus", render: r => <div><div className="font-semibold">{r.code}</div><div className="text-[11.5px] text-[#5B677E]">{r.reg} · {r.kind}</div></div> },
            { key: "capacity", label: "Seats" }, { key: "gps", label: "GPS device" }, { key: "routes", label: "Routes", render: r => r.routes || "—" },
            { key: "driver", label: "Driver", render: r => <div>{r.driver_name || "—"}<div className="text-[11.5px] text-[#5B677E]">{r.driver_phone}</div></div> },
            { key: "loc", label: "Last location", render: r => r.lat ? <a className="text-[#263FA8] hover:underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=15/${r.lat}/${r.lng}`}>{Number(r.lat).toFixed(4)}, {Number(r.lng).toFixed(4)}</a> : "—" },
            { key: "status", label: "Status", render: r => <Pill s={r.status} /> },
            { key: "a", label: "", render: r => <div className="flex gap-1"><Btn size="sm" kind="ghost" icon={Pencil} onClick={() => setForm({ kind: "vehicles", row: r })}>Edit</Btn></div> },
          ]} />
        </Card>
      )}
      {tab === "alloc" && <Allocations routes={data.routes} onAdd={() => setAlloc(true)} />}
      {tab === "live" && <Live data={data} reload={reload} />}
      {tab === "incidents" && (
        <Card title="Transport incidents" actions={<Btn size="sm" icon={Plus} onClick={() => setForm({ kind: "incidents", row: { module: "transport", severity: "low", status: "open" } })}>Report incident</Btn>}>
          <OxTable rows={data.incidents} search={(r: any) => `${r.kind} ${r.description} ${r.ref}`} empty="No incidents reported." cols={[
            { key: "created_at", label: "Reported", render: r => dmyt(r.created_at) }, { key: "kind", label: "Type", render: r => <b>{r.kind}</b> },
            { key: "description", label: "Description", className: "max-w-[340px]" }, { key: "ref", label: "Bus / route" }, { key: "reporter", label: "Reporter" },
            { key: "severity", label: "Severity", render: r => <Pill s={r.severity} /> }, { key: "status", label: "Status", render: r => <Pill s={r.status} /> },
            { key: "a", label: "", render: r => <div className="flex gap-1">{r.status !== "resolved" && <Btn size="sm" kind="soft" onClick={() => act("res", () => ox(`/rec/incidents/${r.id}`, { status: "resolved" }, "PUT"), "Incident resolved")}>Resolve</Btn>}<Btn size="sm" kind="ghost" icon={Pencil} onClick={() => setForm({ kind: "incidents", row: r })}>Edit</Btn></div> },
          ]} />
        </Card>
      )}
      {tab === "fees" && <div className="space-y-4"><BnrTransportPanel /><RouteAdvisor /></div>}
      <FormModal open={!!form} onClose={() => setForm(null)} title={form?.row?.id ? `Edit ${form.kind.replace(/s$/, "")}` : form?.kind === "routes" ? "Create route" : form?.kind === "stops" ? "Add intermediate stop" : form?.kind === "vehicles" ? "Add vehicle" : "Report incident"}
        eyebrow="Transport" fields={fields} initial={form?.row} onSubmit={async v => { await save(v); reload(); }} />
      <AllocateModal open={alloc} onClose={() => setAlloc(false)} routes={data.routes} onDone={reload} />
    </div>
  );
}

function Routes({ data, sel, setSel, onEdit, onStop, act }: any) {
  const preview = usePreview();
  const { data: det, reload } = useOx<any>(sel ? `/transport/route/${sel}` : null, [data]);
  return (
    <div className="space-y-4">
      <Card title="Routes" sub="Click a route to see its stops and students">
        <OxTable rows={data.routes} onRow={(r: any) => setSel(r.id)} search={(r: any) => `${r.code} ${r.name} ${r.driver_name} ${r.destination}`} cols={[
          { key: "code", label: "Route", render: r => <div className={cn(sel === r.id && "text-[#263FA8]")}><div className="font-semibold">{r.code}</div><div className="text-[11.5px] text-[#5B677E]">{r.name}</div></div> },
          { key: "path", label: "Path", render: r => <span className="text-[12px]">{r.start_point || "—"} → {r.destination || "—"}</span> },
          { key: "v", label: "Vehicle", render: r => r.v_code ? <div>{r.v_code}<div className="text-[11.5px] text-[#5B677E]">{r.v_reg}</div></div> : "—" },
          { key: "d", label: "Driver", render: r => <div>{r.driver_name || "—"}<div className="text-[11.5px] text-[#5B677E]">{r.driver_phone}</div></div> },
          { key: "t", label: "Timing", render: r => `${r.start_time || "—"}–${r.end_time || "—"}` }, { key: "stops", label: "Stops" },
          { key: "students", label: "Students", render: r => <span className={cn("font-semibold", r.v_cap && r.students > r.v_cap && "text-red-600")}>{r.students}{r.v_cap ? <span className="font-normal text-[#5B677E]">/{r.v_cap}</span> : null}</span> },
          { key: "fee", label: "Fare / month", render: r => inr(r.fee) },
          { key: "a", label: "", render: r => <div className="flex gap-1" onClick={e => e.stopPropagation()}>
            <Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Route sheet ${r.code}`, load: () => buildDoc("route", r.id) })}>Sheet</Btn>
            <Btn size="sm" kind="ghost" icon={Pencil} onClick={() => onEdit(r)}>Edit</Btn>
            <Btn size="sm" kind="ghost" icon={Trash2} onClick={() => confirm(`Delete route ${r.code}?`) && act("del", () => ox(`/rec/routes/${r.id}`, undefined, "DELETE"), "Route deleted")} /></div> },
        ]} />
      </Card>
      {sel && det && (
        <div className="grid gap-4 xl:grid-cols-5">
          <Card className="xl:col-span-3" eyebrow={det.route.code} title={`${det.route.name} — stops`} actions={<><Btn size="sm" kind="outline" icon={Pencil} onClick={() => onEdit(det.route)}>Edit route info</Btn><Btn size="sm" icon={Plus} onClick={() => onStop({ route_id: det.route.id, seq: det.stops.length + 1 })}>Add stop</Btn></>}>
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-[#F5F7FF] px-3 py-2 text-[12.5px] font-semibold text-[#1B2B6E]"><MapPin className="h-3.5 w-3.5" />{det.route.start_point} <span className="text-[#5B677E]">→ {det.stops.length} stops →</span> {det.route.destination}</div>
            <ol className="relative space-y-0 border-l-2 border-dashed border-[#C9D4F0] pl-5">
              {det.stops.map((s: any) => (
                <li key={s.id} className="relative pb-3">
                  <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#263FA8] bg-white text-[8px] font-bold text-[#263FA8]">{s.seq}</span>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><div className="text-[13px] font-semibold text-[#0B1020]">{s.name} {s.code && <span className="text-[11px] font-normal text-[#5B677E]">· {s.code}</span>}</div>
                      <div className="text-[11.5px] text-[#5B677E]">Pickup {s.pickup_time || "—"} · Drop {s.drop_time || "—"} · {s.students} students{s.landmark ? ` · ${s.landmark}` : ""}</div></div>
                    <div className="flex gap-1"><Btn size="sm" kind="ghost" icon={Pencil} onClick={() => onStop(s)} /><Btn size="sm" kind="ghost" icon={Trash2} onClick={() => confirm(`Remove stop ${s.name}?`) && act("ds", () => ox(`/rec/stops/${s.id}`, undefined, "DELETE"), "Stop removed").then(reload)} /></div>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          <Card className="xl:col-span-2" title="Students on this route" sub={`${det.students.length} riders`}>
            <div className="lx-scroll max-h-[420px] space-y-1.5 overflow-y-auto">
              {det.students.map((s: any) => (
                <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#EEF1F6] px-3 py-1.5">
                  <div className="min-w-0"><div className="truncate text-[12.5px] font-semibold">{s.name}</div><div className="truncate text-[11px] text-[#5B677E]">{s.class} · {s.stop_name || "No stop"}</div></div>
                  <Btn size="sm" kind="ghost" icon={IdCard} onClick={() => preview({ title: `Bus pass — ${s.name}`, load: async () => { const { head } = await ox(`/doc/route/${det.route.id}`); return transportPass(head, det.route, s, det.stops.find((x: any) => x.id === s.stop_id)); } })}>Pass</Btn>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function Allocations({ routes, onAdd }: any) {
  const { data, reload } = useOx<any>("/transport/allocations");
  const [route, setRoute] = React.useState("");
  const { act } = useAct(reload);
  const rows = (data?.rows || []).filter((r: any) => !route || String(r.route_id) === route);
  return (
    <Card title="Student allocation" sub="Who rides which route, from which stop" actions={<Btn size="sm" icon={Plus} onClick={onAdd}>Allocate student</Btn>}>
      <OxTable rows={rows} search={(r: any) => `${r.name} ${r.adm} ${r.class}`} toolbar={<Sel value={route} onChange={setRoute} placeholder="All routes" options={routes.map((r: any) => ({ value: r.id, label: `${r.code} · ${r.name}` }))} className="w-60" />} cols={[
        { key: "name", label: "Student", render: r => <div><div className="font-semibold">{r.name}</div><div className="text-[11.5px] text-[#5B677E]">{r.adm} · {r.class}</div></div> },
        { key: "route", label: "Route", render: r => `${r.route_code} · ${r.route_name}` }, { key: "stop_name", label: "Stop" }, { key: "direction", label: "Direction" },
        { key: "fee", label: "Fee / month", render: r => inr(r.fee) }, { key: "from_date", label: "From", render: r => dmy(r.from_date) },
        { key: "a", label: "", render: r => <Btn size="sm" kind="danger" onClick={() => confirm(`Cancel transport for ${r.name}?`) && act("c", () => ox(`/transport/allocations/${r.id}/cancel`, {}), "Allocation cancelled")}>Cancel</Btn> },
      ]} />
    </Card>
  );
}

function AllocateModal({ open, onClose, routes, onDone }: any) {
  const [s, setS] = React.useState<Person | null>(null); const [route, setRoute] = React.useState(""); const [stop, setStop] = React.useState(""); const [dir, setDir] = React.useState("Both"); const [fee, setFee] = React.useState("");
  const { data } = useOx<any>(route ? `/transport/route/${route}` : null);
  const { act, busy } = useAct(() => { onDone(); onClose(); });
  React.useEffect(() => { if (open) { setS(null); setRoute(""); setStop(""); setFee(""); } }, [open]);
  React.useEffect(() => { if (data?.route) setFee(String(data.route.fee || "")); }, [data]);
  return (
    <Dialog open={open} onClose={onClose} title="Allocate student to a route" eyebrow="Transport" footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={!!busy} disabled={!s || !route} onClick={() => act("a", () => ox("/transport/allocate", { student_id: s!.id, route_id: Number(route), stop_id: stop ? Number(stop) : null, direction: dir, fee: Number(fee) || null }), `${s!.name} allocated`)}>Allocate</Btn></>}>
      <div className="space-y-3">
        <div><div className="mb-1 text-[12px] font-semibold">Student *</div><PersonPicker value={s} onChange={setS} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Sel label="Route" value={route} onChange={setRoute} placeholder="Choose route" options={routes.map((r: any) => ({ value: r.id, label: `${r.code} · ${r.name} (${r.students}/${r.v_cap || "—"})` }))} />
          <Sel label="Stop" value={stop} onChange={setStop} placeholder={route ? "Choose stop" : "Pick a route first"} options={(data?.stops || []).map((x: any) => ({ value: x.id, label: `${x.seq}. ${x.name} · ${x.pickup_time || ""}` }))} />
          <Sel label="Direction" value={dir} onChange={setDir} options={["Both", "Pickup", "Drop"].map(x => ({ value: x, label: x }))} />
          <label className="block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Fee / month ({CUR()})</span><input type="number" value={fee} onChange={e => setFee(e.target.value)} className="h-9 w-full rounded-lg border border-[#D7DFED] px-3 text-[13px]" /></label>
        </div>
        <p className="text-[11.5px] text-[#5B677E]">If the student already rides another route, that allocation is closed and this one starts today.</p>
      </div>
    </Dialog>
  );
}

function Live({ data, reload }: any) {
  const live = data.trips.filter((t: any) => t.status === "en route");
  const [sel, setSel] = React.useState<number | null>(live[0]?.id ?? null);
  const [route, setRoute] = React.useState("");
  const { data: t, reload: rt } = useOx<any>(sel ? `/transport/trips/${sel}` : null);
  const both = () => { rt(); reload(); };
  const { act, busy } = useAct(both);
  const [rider, setRider] = React.useState("");
  return (
    <div className="space-y-4">
      <Card title="Active fleet" sub="Trips running now and earlier today" actions={<div className="flex items-end gap-2"><Sel value={route} onChange={setRoute} placeholder="Choose a route to start" options={data.routes.map((r: any) => ({ value: r.id, label: `${r.code} · ${r.name}` }))} className="w-64" /><Btn icon={Navigation} disabled={!route} busy={busy === "start"} onClick={() => act("start", () => ox("/transport/trips", { route_id: Number(route), kind: new Date().getHours() < 12 ? "Morning pickup" : "Afternoon drop" }), "Trip started").then(r => r && setSel(r.id))}>Start trip</Btn></div>}>
        <OxTable rows={data.trips} onRow={(r: any) => setSel(r.id)} empty="No trips today. Start one above." cols={[
          { key: "code", label: "Route", render: r => <div className={cn(sel === r.id && "text-[#263FA8]")}><b>{r.code}</b><div className="text-[11.5px] text-[#5B677E]">{r.name}</div></div> },
          { key: "bus", label: "Bus & driver", render: r => <div>{r.bus || "—"}<div className="text-[11.5px] text-[#5B677E]">{r.driver_name}</div></div> },
          { key: "kind", label: "Trip" }, { key: "started_at", label: "Started", render: r => hm(r.started_at) },
          { key: "boarded", label: "Boarded", render: r => `${r.boarded}${r.dropped ? ` · ${r.dropped} dropped` : ""}` }, { key: "status", label: "Status", render: r => <Pill s={r.status} /> },
        ]} />
      </Card>
      {t && (
        <div className="grid gap-4 xl:grid-cols-5">
          <Card className="xl:col-span-3" eyebrow={`${t.trip.code} · ${t.trip.bus || ""}`} title={t.trip.name} sub={`${t.trip.kind} · driver ${t.trip.driver_name || "—"} ${t.trip.driver_phone || ""}`}
            actions={t.trip.status === "en route" ? <><Btn size="sm" kind="outline" icon={Navigation} busy={busy === "next"} onClick={() => act("next", () => ox(`/transport/trips/${t.trip.id}/next`, {}), "Bus moved to the next stop")}>Next stop</Btn>
              <Btn size="sm" kind="outline" icon={Send} onClick={() => { const m = prompt("Alert to send", "The bus is running about 10 minutes late."); if (m) act("al", () => ox(`/transport/trips/${t.trip.id}/alert`, { message: m }), "Alert sent to parents and admin"); }}>Send alert</Btn>
              <Btn size="sm" kind="success" icon={CheckCircle2} onClick={() => act("done", () => ox(`/transport/trips/${t.trip.id}/complete`, {}), "Trip completed")}>Complete trip</Btn></> : <Pill s={t.trip.status} />}>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-[#E6EAF2] bg-[#FAFBFE] px-3 py-2"><div className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#5B677E]">Current stop</div><div className="text-[14px] font-bold">{t.current}</div></div>
              <div className="rounded-xl border border-[#DDE4FB] bg-[#F5F7FF] px-3 py-2"><div className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#263FA8]">Next stop</div><div className="text-[14px] font-bold text-[#1B2B6E]">{t.next}</div></div>
            </div>
            <div className="mt-3 flex gap-1 overflow-x-auto pb-1">{t.stops.map((s: any) => <span key={s.id} title={s.name} className={cn("h-1.5 min-w-[18px] flex-1 rounded-full", s.seq <= t.trip.stop_seq ? "bg-[#263FA8]" : "bg-[#E3E8F3]")} />)}</div>
            {t.trip.lat ? (
              <div className="mt-3 overflow-hidden rounded-xl border border-[#E6EAF2]">
                <iframe title="Bus location" className="h-[260px] w-full" loading="lazy" src={`https://www.openstreetmap.org/export/embed.html?bbox=${t.trip.lng - 0.02}%2C${t.trip.lat - 0.012}%2C${t.trip.lng + 0.02}%2C${t.trip.lat + 0.012}&layer=mapnik&marker=${t.trip.lat}%2C${t.trip.lng}`} />
                <div className="flex justify-between bg-[#F7F9FD] px-3 py-1.5 text-[11px] text-[#5B677E]"><span>GPS {Number(t.trip.lat).toFixed(5)}, {Number(t.trip.lng).toFixed(5)}</span><span>Updated {dmyt(t.trip.last_seen)}</span></div>
              </div>
            ) : <div className="mt-3 rounded-xl border border-dashed p-6 text-center text-[12px] text-[#5B677E]">No GPS position yet.</div>}
          </Card>
          <div className="space-y-4 xl:col-span-2">
            {t.trip.status === "en route" && (
              <Card title="Passenger boarding" sub="Parents get a notification for each scan">
                <div className="flex gap-2"><Sel value={rider} onChange={setRider} placeholder="Choose student" options={t.riders.map((r: any) => ({ value: r.id, label: `${r.name} · ${r.stop || "—"} (${r.state})` }))} className="flex-1" />
                  <Btn size="sm" disabled={!rider} onClick={() => act("b", () => ox(`/transport/trips/${t.trip.id}/board`, { student_id: Number(rider) }), "Boarded")}>Board</Btn>
                  <Btn size="sm" kind="outline" disabled={!rider} onClick={() => act("d", () => ox(`/transport/trips/${t.trip.id}/drop`, { student_id: Number(rider) }), "Dropped")}>Drop</Btn></div>
                <div className="mt-2 text-[11.5px] text-[#5B677E]">{t.riders.filter((r: any) => r.state === "boarded").length} on board · {t.riders.filter((r: any) => r.state === "waiting").length} waiting · {t.riders.filter((r: any) => r.state === "dropped").length} dropped</div>
              </Card>
            )}
            <Card title="Live feed" sub="Milestones and parent notifications">
              <div className="lx-scroll max-h-[300px] space-y-2 overflow-y-auto">
                {t.events.map((e: any) => (
                  <div key={e.id} className="flex gap-2.5"><span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", e.kind === "alert" ? "bg-red-500" : e.kind === "boarded" ? "bg-emerald-500" : e.kind === "dropped" ? "bg-violet-500" : "bg-[#263FA8]")} />
                    <div className="min-w-0"><div className="text-[12.5px] text-[#0B1020]">{e.note || `${e.student} ${e.kind}${e.stop ? ` at ${e.stop}` : ""}`}</div><div className="text-[11px] text-[#5B677E]">{hm(e.at)} · {e.kind}</div></div></div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
