"use client";
import { CUR } from "@/lib/school/locale";
// Hostel & residential — blocks and rooms, bed allocation, outpass with gate pass, weekly food menu, incidents.
import * as React from "react";
import { BedDouble, Building2, Users, DoorOpen, UtensilsCrossed, AlertTriangle, Plus, Pencil, Printer, LogOut, LogIn, Check, X, Copy, Send, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { ox, useOx, useAct, OxHeader, HBtn, KpiStrip, OxTabs, OxTable, FormModal, FieldSpec, Pill, Card, Btn, Loading, Failed, Dialog, PersonPicker, Person, Sel, Progress, dmy, dmyt, inr, usePreview, ToastHost, PreviewHost } from "./ops-ui";
import { buildDoc } from "./ops-docs";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MEALS = ["Breakfast", "Lunch", "Evening Snack", "Dinner"];
const BLOCK_FIELDS: FieldSpec[] = [
  { k: "code", label: "Block code", required: true }, { k: "name", label: "Block name", required: true, span: 2 }, { k: "kind", label: "Residents", type: "select", options: ["Boys", "Girls", "Mixed", "Staff"] },
  { k: "floors", label: "Floors", type: "number" }, { k: "warden", label: "Warden" }, { k: "warden_phone", label: "Warden phone" },
];
const ROOM_FIELDS: FieldSpec[] = [
  { k: "room_no", label: "Room no", required: true }, { k: "floor", label: "Floor" }, { k: "kind", label: "Room type", type: "select", options: ["Dorm", "Double", "Single", "Suite"] },
  { k: "beds", label: "Bed capacity", type: "number", required: true }, { k: "status", label: "Status", type: "select", options: ["active", "maintenance"] },
];
const OUTPASS_FIELDS: FieldSpec[] = [
  { k: "student_id", label: "Resident", type: "student", required: true, span: 2 }, { k: "kind", label: "Type", type: "select", required: true, options: ["Home Visit", "Medical", "Outing", "Emergency", "Event"] },
  { k: "destination", label: "Destination", required: true, span: 2 }, { k: "leave_at", label: "Leaving at", type: "datetime-local", required: true }, { k: "return_at", label: "Expected return", type: "datetime-local", required: true },
  { k: "reason", label: "Reason", type: "textarea", required: true }, { k: "escort", label: "Accompanied by", section: "Escort" }, { k: "relation", label: "Relation" }, { k: "escort_phone", label: "Escort phone" },
];
const INC_FIELDS: FieldSpec[] = [
  { k: "kind", label: "Type", type: "select", required: true, options: ["Maintenance", "Discipline", "Medical", "Security", "Housekeeping", "Other"] }, { k: "ref", label: "Block & room" },
  { k: "severity", label: "Severity", type: "select", options: ["low", "medium", "high", "critical"] }, { k: "description", label: "Description", type: "textarea", required: true },
  { k: "status", label: "Status", type: "select", options: ["open", "investigating", "resolved"] }, { k: "action", label: "Action taken", span: 2 },
];
const mondayOf = (d: Date) => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const shift = (w: string, n: number) => { const x = new Date(w + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export function HostelView() { return <ToastHost><PreviewHost><Hostel /></PreviewHost></ToastHost>; }

function Hostel() {
  const [week, setWeek] = React.useState(mondayOf(new Date()));
  const { data, loading, error, reload } = useOx<any>(`/hostel?week=${week}`);
  const [tab, setTab] = React.useState("blocks");
  const [form, setForm] = React.useState<{ kind: string; row?: any } | null>(null);
  const [allocFor, setAllocFor] = React.useState<any | null>(null);
  const [outpass, setOutpass] = React.useState(false);
  const [block, setBlock] = React.useState<number | null>(null);
  const { act } = useAct(reload);
  const preview = usePreview();
  React.useEffect(() => { if (!block && data?.blocks?.[0]) setBlock(data.blocks[0].id); }, [data, block]);
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis;
  const fields = form?.kind === "blocks" ? BLOCK_FIELDS : form?.kind === "rooms" ? ROOM_FIELDS : INC_FIELDS;
  const action = tab === "outpass" ? <HBtn icon={DoorOpen} solid onClick={() => setOutpass(true)}>Raise outpass</HBtn>
    : tab === "menu" ? <><HBtn icon={Copy} onClick={() => act("cp", () => ox("/hostel/menu/copy", { week }), r => `Copied ${r.copied} meals from last week`)}>Copy previous week</HBtn><HBtn icon={Send} solid onClick={() => act("pub", () => ox("/hostel/menu/publish", { week }), "Menu published to students and parents")}>Publish menu</HBtn></>
    : <><HBtn icon={Users} onClick={() => setAllocFor({})}>Allocate student</HBtn><HBtn icon={Plus} solid onClick={() => setForm({ kind: "blocks", row: { kind: "Boys", floors: 2 } })}>Add hostel block</HBtn></>;
  return (
    <div className="space-y-4">
      <OxHeader title="Hostel & Residential" subtitle="Blocks, rooms and beds, outpasses with printed gate passes and the weekly mess menu" icon={BedDouble} actions={action} />
      <KpiStrip items={[
        { label: "Hostel blocks", value: k.blocks, hint: `${data.blocks.reduce((a: number, b: any) => a + b.rooms, 0)} rooms`, icon: Building2 },
        { label: "Bed occupancy", value: `${k.occupied}/${k.beds}`, hint: `${k.pct}% occupied`, icon: BedDouble, tone: "green" },
        { label: "Awaiting allocation", value: k.waiting, hint: "Requests on the waitlist", icon: Users, tone: k.waiting ? "amber" : "slate" },
        { label: "Outpasses", value: k.outpasses, hint: `${k.out_now} students out now`, icon: DoorOpen, tone: "violet" },
      ]} />
      <OxTabs value={tab} onChange={setTab} tabs={[
        { key: "blocks", label: "Occupancy & blocks", icon: Building2 }, { key: "alloc", label: "Room allocation", icon: Users, count: data.active.length },
        { key: "outpass", label: "Outpass & gate pass", icon: DoorOpen, count: k.outpasses }, { key: "menu", label: "Food menu", icon: UtensilsCrossed }, { key: "incidents", label: "Incidents", icon: AlertTriangle, count: data.incidents.filter((i: any) => i.status !== "resolved").length },
      ]} />
      {tab === "blocks" && (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            {data.blocks.map((b: any) => { const pct = b.beds ? Math.round((b.occupied / b.beds) * 100) : 0; return (
              <button key={b.id} onClick={() => setBlock(b.id)} className={cn("rounded-2xl border bg-white p-4 text-left transition hover:shadow-[0_8px_20px_rgba(15,23,42,0.07)]", block === b.id ? "border-[#263FA8] ring-2 ring-[#E0E7FF]" : "border-[#E2E6EF]")}>
                <div className="flex items-start justify-between"><div><div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#263FA8]">{b.code} · {b.kind}</div><div className="text-[14.5px] font-bold text-[#0B1020]">{b.name}</div></div><Pill tone={pct > 90 ? "red" : pct > 60 ? "green" : "blue"}>{pct}%</Pill></div>
                <div className="mt-2 text-[12px] text-[#5B677E]">Warden {b.warden || "—"} · {b.warden_phone || ""}</div>
                <div className="mt-3 flex justify-between text-[12px]"><span>{b.rooms} rooms</span><b>{b.occupied}/{b.beds} beds</b></div>
                <Progress pct={pct} tone={pct > 90 ? "amber" : "green"} className="mt-1" />
              </button>); })}
          </div>
          {block && <Rooms blockId={block} block={data.blocks.find((b: any) => b.id === block)} onAdd={() => setForm({ kind: "rooms", row: { block_id: block, beds: 4, kind: "Dorm", status: "active" } })} onEditRoom={(r: any) => setForm({ kind: "rooms", row: r })} onEditBlock={(b: any) => setForm({ kind: "blocks", row: b })} onAllocate={(room: any) => setAllocFor({ room })} parentData={data} />}
          {!block && <div className="rounded-2xl border border-dashed border-[#CBD5E1] p-6 text-center text-[12.5px] text-[#5B677E]">Choose a block to see its rooms, residents and vacant beds.</div>}
        </>
      )}
      {tab === "alloc" && <Allocation data={data} act={act} onAllocate={(s: any) => setAllocFor({ student: s })} />}
      {tab === "outpass" && (
        <Card title="Outpasses" sub="Approve, record exit and return, and print the official gate pass">
          <OxTable rows={data.outpasses} search={(r: any) => `${r.pass_no} ${r.name} ${r.destination} ${r.status} ${r.kind}`} cols={[
            { key: "pass_no", label: "Gate pass", render: r => <b>{r.pass_no}</b> },
            { key: "name", label: "Student", render: r => <div><div className="font-semibold">{r.name}</div><div className="text-[11.5px] text-[#5B677E]">{r.room}</div></div> },
            { key: "kind", label: "Type" }, { key: "t", label: "Leaving / return", render: r => <div className="text-[12px]">{dmyt(r.leave_at)}<div className={cn("text-[11.5px]", r.late ? "font-semibold text-red-600" : "text-[#5B677E]")}>→ {dmyt(r.return_at)}{r.late ? " · LATE" : ""}</div></div> },
            { key: "destination", label: "Destination & reason", render: r => <div className="max-w-[220px]"><div>{r.destination}</div><div className="truncate text-[11.5px] text-[#5B677E]">{r.reason}</div></div> },
            { key: "escort", label: "Accompanied by", render: r => r.escort ? <div>{r.escort}<div className="text-[11.5px] text-[#5B677E]">{r.relation} · {r.escort_phone}</div></div> : "—" },
            { key: "status", label: "Status", render: r => <Pill s={r.status} /> },
            { key: "a", label: "", render: r => <div className="flex flex-wrap gap-1">
              {r.status === "Pending" && <><Btn size="sm" kind="success" icon={Check} onClick={() => act("ap", () => ox(`/hostel/outpass/${r.id}/approve`, {}), "Outpass approved")}>Approve</Btn><Btn size="sm" kind="danger" icon={X} onClick={() => act("rj", () => ox(`/hostel/outpass/${r.id}/reject`, {}), "Outpass rejected")} /></>}
              {r.status === "Approved" && <Btn size="sm" kind="soft" icon={LogOut} onClick={() => act("ex", () => ox(`/hostel/outpass/${r.id}/exit`, {}), "Exit recorded")}>Record exit</Btn>}
              {r.status === "Out" && <Btn size="sm" kind="soft" icon={LogIn} onClick={() => act("rt", () => ox(`/hostel/outpass/${r.id}/return`, {}), "Return recorded")}>Record return</Btn>}
              <Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Gate pass ${r.pass_no}`, load: () => buildDoc("outpass", r.id) })}>Gate pass</Btn></div> },
          ]} />
        </Card>
      )}
      {tab === "menu" && <Menu data={data} week={week} setWeek={setWeek} reload={reload} />}
      {tab === "incidents" && (
        <Card title="Hostel incidents" actions={<Btn size="sm" icon={Plus} onClick={() => setForm({ kind: "incidents", row: { module: "hostel", severity: "low", status: "open" } })}>Report incident</Btn>}>
          <OxTable rows={data.incidents} empty="No incidents reported." cols={[
            { key: "created_at", label: "Reported", render: r => dmyt(r.created_at) }, { key: "kind", label: "Type", render: r => <b>{r.kind}</b> }, { key: "description", label: "Description" },
            { key: "ref", label: "Block & room" }, { key: "severity", label: "Severity", render: r => <Pill s={r.severity} /> }, { key: "status", label: "Status", render: r => <Pill s={r.status} /> },
            { key: "a", label: "", render: r => <div className="flex gap-1">{r.status !== "resolved" && <Btn size="sm" kind="soft" onClick={() => act("res", () => ox(`/rec/incidents/${r.id}`, { status: "resolved" }, "PUT"), "Resolved")}>Resolve</Btn>}<Btn size="sm" kind="ghost" icon={Pencil} onClick={() => setForm({ kind: "incidents", row: r })} /></div> },
          ]} />
        </Card>
      )}
      <FormModal open={!!form} onClose={() => setForm(null)} eyebrow="Hostel" title={form?.row?.id ? `Edit ${form.kind.replace(/s$/, "")}` : form?.kind === "blocks" ? "Add hostel block" : form?.kind === "rooms" ? "Add room" : "Report incident"} fields={fields} initial={form?.row}
        onSubmit={async v => { await (form!.row?.id ? ox(`/rec/${form!.kind}/${form!.row.id}`, v, "PUT") : ox(`/rec/${form!.kind}`, { ...(form!.row || {}), ...v })); reload(); }} />
      <FormModal open={outpass} onClose={() => setOutpass(false)} eyebrow="Hostel" title="Raise outpass" fields={OUTPASS_FIELDS} onSubmit={async v => { await ox("/hostel/outpass", v); reload(); }} submitLabel="Raise outpass"
        note={<div className="rounded-lg bg-[#F5F7FF] px-3 py-2 text-[12px] text-[#1B2B6E]">Passes raised by the principal or admin are approved at once; others wait for approval.</div>} />
      <AllocateModal open={!!allocFor} ctx={allocFor} blocks={data.blocks} waiting={data.waiting} onClose={() => setAllocFor(null)} onDone={reload} />
    </div>
  );
}

function Rooms({ blockId, block, onAdd, onEditRoom, onEditBlock, onAllocate, parentData }: any) {
  const { data } = useOx<any>(`/hostel/rooms/${blockId}`, [parentData]);
  return (
    <Card eyebrow={block?.code} title={`Rooms of ${block?.name}`} actions={<><Btn size="sm" kind="outline" icon={Pencil} onClick={() => onEditBlock(block)}>Edit block</Btn><Btn size="sm" icon={Plus} onClick={onAdd}>Add room</Btn></>}>
      {!data ? <Loading rows={4} /> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.rooms.map((r: any) => (
            <div key={r.id} className="rounded-xl border border-[#E6EAF2] p-3">
              <div className="flex items-start justify-between"><div><div className="text-[13.5px] font-bold">{r.room_no}</div><div className="text-[11.5px] text-[#5B677E]">{r.floor} · {r.kind} · {r.beds} beds</div></div>
                <Pill tone={r.free ? "green" : "slate"}>{r.free ? `${r.free} vacant` : "Full"}</Pill></div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Array.from({ length: r.beds }).map((_, i) => { const res = r.residents.find((x: any) => x.bed === `Bed ${i + 1}`) || (i >= r.residents.length ? null : r.residents[i]); return (
                  <span key={i} title={res?.name || "Vacant"} className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold", res ? "bg-[#EEF2FF] text-[#1B2B6E]" : "border border-dashed border-emerald-300 text-emerald-700")}><BedDouble className="h-3 w-3" />{res ? res.name.split(" ")[0] : "Free"}</span>); })}
              </div>
              <div className="mt-2.5 flex gap-1">{r.free > 0 && <Btn size="sm" kind="soft" onClick={() => onAllocate(r)}>Allocate</Btn>}<Btn size="sm" kind="ghost" icon={Pencil} onClick={() => onEditRoom(r)}>Edit</Btn></div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Allocation({ data, act, onAllocate }: any) {
  const [sub, setSub] = React.useState("active"); const [gender, setGender] = React.useState(""); const [blk, setBlk] = React.useState("");
  const g = (x: any) => !gender || (gender === "M" ? /^m/i.test(x.gender || "") : /^f/i.test(x.gender || ""));
  return (
    <Card title="Room allocation" actions={<div className="flex gap-1"><Btn size="sm" kind={sub === "waiting" ? "primary" : "outline"} onClick={() => setSub("waiting")}>Awaiting ({data.waiting.length})</Btn><Btn size="sm" kind={sub === "active" ? "primary" : "outline"} onClick={() => setSub("active")}>Active allocations ({data.active.length})</Btn></div>}>
      {sub === "waiting" ? (
        <OxTable rows={data.waiting.filter(g)} search={(r: any) => `${r.name} ${r.adm}`} empty="Nobody is waiting for a bed." toolbar={<Sel value={gender} onChange={setGender} placeholder="All genders" options={[{ value: "M", label: "Boys" }, { value: "F", label: "Girls" }]} className="w-40" />} cols={[
          { key: "name", label: "Student", render: r => <b>{r.name}</b> }, { key: "adm", label: "Admission no" }, { key: "gender", label: "Gender" }, { key: "class", label: "Class" },
          { key: "created_at", label: "Requested", render: r => dmy(r.created_at) }, { key: "note", label: "Note" },
          { key: "a", label: "", render: r => <Btn size="sm" onClick={() => onAllocate({ id: r.student_id, name: r.name, code: r.adm, class: r.class })}>Allocate room</Btn> },
        ]} />
      ) : (
        <OxTable rows={data.active.filter(g).filter((r: any) => !blk || r.block === blk)} search={(r: any) => `${r.name} ${r.adm} ${r.room_no}`}
          toolbar={<><Sel value={gender} onChange={setGender} placeholder="All genders" options={[{ value: "M", label: "Boys" }, { value: "F", label: "Girls" }]} className="w-40" /><Sel value={blk} onChange={setBlk} placeholder="All blocks" options={data.blocks.map((b: any) => ({ value: b.name, label: b.name }))} className="w-56" /></>} cols={[
          { key: "name", label: "Student", render: r => <div><div className="font-semibold">{r.name}</div><div className="text-[11.5px] text-[#5B677E]">{r.adm}</div></div> }, { key: "gender", label: "Gender" }, { key: "class", label: "Class" },
          { key: "block", label: "Block", render: r => <div>{r.block}<div className="text-[11.5px] text-[#5B677E]">Warden {r.warden}</div></div> },
          { key: "room", label: "Room & bed", render: r => <div>{r.room_no} · {r.bed}<div className="text-[11.5px] text-[#5B677E]">{r.floor}</div></div> },
          { key: "fee", label: "Fee / month", render: r => inr(r.fee) }, { key: "check_in", label: "Check-in", render: r => dmy(r.check_in) },
          { key: "a", label: "", render: r => <Btn size="sm" kind="danger" onClick={() => confirm(`Vacate ${r.name}'s bed?`) && act("v", () => ox(`/hostel/vacate/${r.id}`, {}), "Bed vacated")}>Vacate</Btn> },
        ]} />
      )}
    </Card>
  );
}

function AllocateModal({ open, ctx, blocks, waiting, onClose, onDone }: any) {
  const [s, setS] = React.useState<Person | null>(null); const [blk, setBlk] = React.useState(""); const [room, setRoom] = React.useState(""); const [bed, setBed] = React.useState(""); const [fee, setFee] = React.useState("8500"); const [notes, setNotes] = React.useState("");
  const { data } = useOx<any>(blk ? `/hostel/rooms/${blk}` : null);
  const { act, busy } = useAct(() => { onDone(); onClose(); });
  React.useEffect(() => { if (!open) return; setS(ctx?.student || null); setBlk(ctx?.room ? String(ctx.room.block_id) : ""); setRoom(ctx?.room ? String(ctx.room.id) : ""); setBed(""); setNotes(""); }, [open, ctx]);
  const rm = data?.rooms.find((r: any) => String(r.id) === room);
  const freeBeds = rm ? Array.from({ length: rm.beds }, (_, i) => `Bed ${i + 1}`).filter(b => !rm.residents.some((x: any) => x.bed === b)) : [];
  return (
    <Dialog open={open} onClose={onClose} title="Allocate room" eyebrow="Hostel" footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={!!busy} disabled={!s || !room} onClick={() => act("a", () => ox("/hostel/allocate", { student_id: s!.id, room_id: Number(room), bed, fee: Number(fee), notes }), r => `${s!.name} allocated ${r.bed}`)}>Allocate</Btn></>}>
      <div className="space-y-3">
        <div><div className="mb-1 text-[12px] font-semibold">Student *</div><PersonPicker value={s} onChange={setS} />
          {!s && waiting.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{waiting.slice(0, 6).map((w: any) => <button key={w.id} onClick={() => setS({ id: w.student_id, name: w.name, code: w.adm, class: w.class })} className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100">{w.name} · waiting</button>)}</div>}</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Sel label="Block" value={blk} onChange={v => { setBlk(v); setRoom(""); }} placeholder="Choose block" options={blocks.map((b: any) => ({ value: b.id, label: `${b.name} (${b.beds - b.occupied} free)` }))} />
          <Sel label="Room" value={room} onChange={setRoom} placeholder="Choose room" options={(data?.rooms || []).filter((r: any) => r.free > 0 || String(r.id) === room).map((r: any) => ({ value: r.id, label: `${r.room_no} · ${r.free} free` }))} />
          <Sel label="Bed" value={bed} onChange={setBed} placeholder="First free bed" options={freeBeds.map(b => ({ value: b, label: b }))} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Monthly fee ({CUR()})</span><input type="number" value={fee} onChange={e => setFee(e.target.value)} className="h-9 w-full rounded-lg border border-[#D7DFED] px-3 text-[13px]" /></label>
          <label className="block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Notes</span><input value={notes} onChange={e => setNotes(e.target.value)} className="h-9 w-full rounded-lg border border-[#D7DFED] px-3 text-[13px]" /></label>
        </div>
      </div>
    </Dialog>
  );
}

function Menu({ data, week, setWeek, reload }: any) {
  const [edit, setEdit] = React.useState<any | null>(null);
  const preview = usePreview();
  const cell = (d: string, m: string) => data.meals.find((x: any) => x.day === d && x.meal === m);
  return (
    <Card title={<span className="flex items-center gap-2">Weekly food menu <Pill s={data.week_status} /></span>} sub="Click any cell to add or change a meal"
      actions={<div className="flex items-center gap-1"><Btn size="sm" kind="outline" icon={ChevronLeft} onClick={() => setWeek(shift(week, -7))} /><span className="px-2 text-[12.5px] font-semibold">Week of {dmy(week)}</span><Btn size="sm" kind="outline" icon={ChevronRight} onClick={() => setWeek(shift(week, 7))} /><Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Menu — week of ${dmy(week)}`, load: () => buildDoc("menu", week) })}>Print</Btn></div>}>
      <div className="lx-scroll overflow-x-auto">
        <table className="w-full min-w-[900px] border-separate border-spacing-1.5">
          <thead><tr><th className="w-28" />{DAYS.map(d => <th key={d} className="rounded-lg bg-[#1B2B6E] py-1.5 text-[11.5px] font-bold text-white">{d}</th>)}</tr></thead>
          <tbody>{MEALS.map(m => (
            <tr key={m}><th className="text-left text-[11.5px] font-bold uppercase tracking-[0.05em] text-[#5B677E]">{m}</th>
              {DAYS.map(d => { const c = cell(d, m); return (
                <td key={d} onClick={() => setEdit({ day: d, meal: m, items: c?.items || "", diet: c?.diet || "", allergy: c?.allergy || "", notes: c?.notes || "" })}
                  className={cn("cursor-pointer rounded-lg border p-2 align-top text-[11.5px] leading-snug transition hover:border-[#263FA8] hover:shadow-sm", c ? "border-[#E6EAF2] bg-white" : "border-dashed border-[#CBD5E1] text-center text-slate-400")}>
                  {c ? <><div className="text-[#0B1020]">{c.items}</div>{c.diet && <div className="mt-1 text-[10px] font-semibold text-emerald-700">{c.diet}</div>}{c.allergy && <div className="text-[10px] font-semibold text-red-600">⚠ {c.allergy}</div>}</> : "+ Add"}
                </td>); })}
            </tr>))}</tbody>
        </table>
      </div>
      <FormModal open={!!edit} onClose={() => setEdit(null)} eyebrow={`${edit?.day} · ${edit?.meal}`} title="Meal" size="md" initial={edit || undefined} fields={[
        { k: "day", label: "Day", type: "select", options: DAYS }, { k: "meal", label: "Meal", type: "select", options: MEALS }, { k: "diet", label: "Dietary category", type: "select", options: ["Pure Vegetarian", "Egg / Veg option", "Non-vegetarian", "Jain"] },
        { k: "items", label: "Food items", type: "textarea", required: true }, { k: "allergy", label: "Allergy tag", placeholder: "Nuts, gluten…" }, { k: "notes", label: "Chef notes", span: 2 },
      ]} onSubmit={async v => { await ox("/hostel/menu/save", { ...v, week }); reload(); }} />
    </Card>
  );
}
