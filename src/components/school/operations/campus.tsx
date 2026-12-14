"use client";
// Health Tracker and Biometric/RFID/Face. (Visitor Entry and Front Desk live in gate.tsx.)
import * as React from "react";
import { HeartPulse, Thermometer, Activity, Stethoscope, Plus, Printer, Trash2, CheckCircle2, ShieldAlert, Fingerprint, ScanFace, CreditCard, Cpu, RefreshCw, Download, Wifi, WifiOff, Radio, Users, Link2, DoorOpen, LogOut, LogIn, Ban, UserCheck, CalendarClock, ConciergeBell, PhoneCall, Mail, PackageSearch, Baby, Pencil, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { ox, oxDownload, useOx, useAct, OxHeader, HBtn, KpiStrip, OxTabs, OxTable, FormModal, FieldSpec, Pill, Card, Btn, Loading, Failed, Dialog, PersonPicker, Sel, inp, dmy, dmyt, hm, usePreview, useToast, ToastHost, PreviewHost, Bars, todayISO } from "./ops-ui";
import { buildDoc } from "./ops-docs";

/* ═════════ HEALTH ═════════ */
export function HealthView() { return <ToastHost><PreviewHost><Health /></PreviewHost></ToastHost>; }
function Health() {
  const { data, loading, error, reload } = useOx<any>("/health");
  const [visit, setVisit] = React.useState(false); const [prof, setProf] = React.useState<any | null>(null);
  const [q, setQ] = React.useState(""); const [f, setF] = React.useState("");
  const { act } = useAct(reload); const preview = usePreview(); const toast = useToast();
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis;
  const rows = data.visits.filter((v: any) => (!q || `${v.name} ${v.adm} ${v.complaint}`.toLowerCase().includes(q.toLowerCase())) && (!f || (f === "follow" ? v.follow_up && !v.follow_done : f === "home" ? v.sent_home : v.visited_at?.slice(0, 10) === todayISO())));
  return (
    <div className="space-y-4">
      <OxHeader title="Health Tracker" subtitle="Sick-room visits with vitals, follow-ups, medical alerts and notes shared with parents" icon={HeartPulse}
        actions={<><HBtn icon={ShieldAlert} onClick={() => setProf({})}>Medical profile</HBtn><HBtn icon={Plus} solid onClick={() => setVisit(true)}>Record visit</HBtn></>} />
      <KpiStrip items={[
        { label: "Visits (30 days)", value: k.visits, hint: `${k.today} today`, icon: Stethoscope }, { label: "Follow-up required", value: k.follow, icon: Activity, tone: k.follow ? "amber" : "slate" },
        { label: "Sent home (30 days)", value: k.sent_home, icon: Thermometer, tone: "red" }, { label: "Medical alerts", value: k.alerts, hint: "Allergies & conditions on file", icon: ShieldAlert, tone: "violet" },
      ]} />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          <div className="flex flex-wrap gap-2"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search student or complaint…" className={cn(inp, "min-w-[220px] flex-1")} aria-label="Search visits" />
            <Sel value={f} onChange={setF} placeholder="All visits" options={[{ value: "today", label: "Today" }, { value: "follow", label: "Follow-up pending" }, { value: "home", label: "Sent home" }]} className="w-48" /></div>
          {rows.length === 0 && <div className="rounded-2xl border border-dashed p-8 text-center text-[13px] text-[#5B677E]">No visits match.</div>}
          {rows.slice(0, 30).map((v: any) => (
            <div key={v.id} className="rounded-2xl border border-[#E2E6EF] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><div className="text-[14px] font-bold text-[#0B1020]">{v.name} <span className="text-[12px] font-normal text-[#5B677E]">· {v.adm} · {v.class}</span></div>
                  <div className="text-[12.5px] text-[#172B55]">{v.complaint}</div></div>
                <div className="flex flex-wrap gap-1">{v.parent_visible ? <Pill tone="blue">Visible to parent</Pill> : <Pill tone="slate">Internal</Pill>}{v.sent_home ? <Pill tone="red">Sent home</Pill> : null}{v.follow_up ? <Pill tone={v.follow_done ? "green" : "amber"}>{v.follow_done ? "Followed up" : "Follow-up"}</Pill> : null}</div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-[11.5px]">
                {[["Temp", v.temp ? `${v.temp}°F` : null, v.temp >= 100.4], ["BP", v.bp], ["Pulse", v.pulse ? `${v.pulse} bpm` : null], ["SpO₂", v.spo2 ? `${v.spo2}%` : null]].filter(x => x[1]).map(([l, val, hot]: any) => <span key={l} className={cn("rounded-md px-2 py-0.5 font-semibold", hot ? "bg-red-50 text-red-700" : "bg-[#F3F5FB] text-[#334155]")}>{l} {val}</span>)}
                {v.profile?.allergies && <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">⚠ Allergy: {v.profile.allergies}</span>}
              </div>
              {v.action && <div className="mt-2 text-[12px] text-[#475569]"><b>Action:</b> {v.action}</div>}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF1F6] pt-2 text-[11.5px] text-[#5B677E]"><span>{dmyt(v.visited_at)} · attended by {v.nurse}</span>
                <div className="flex gap-1">{v.follow_up && !v.follow_done ? <Btn size="sm" kind="soft" icon={CheckCircle2} onClick={() => act("fd", () => ox(`/health/visit/${v.id}/done`, {}), "Follow-up done")}>Mark followed up</Btn> : null}
                  <Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Health visit — ${v.name}`, load: () => buildDoc("health", v.id) })}>Slip</Btn>
                  <Btn size="sm" kind="ghost" icon={ShieldAlert} onClick={() => setProf({ student_id: v.student_id, name: v.name })}>Profile</Btn>
                  <Btn size="sm" kind="ghost" icon={Trash2} onClick={() => confirm("Delete this visit record?") && act("dl", () => ox(`/health/visit/${v.id}`, undefined, "DELETE"), "Visit deleted")} /></div></div>
            </div>
          ))}
        </div>
        <div className="space-y-4">
          <Card title="Complaints — last 30 days"><Bars data={data.byComplaint.map((c: any) => ({ label: c.k, value: c.n, tone: c.k === "Fever" ? "bg-red-500" : c.k === "Injury" ? "bg-amber-500" : "bg-[#263FA8]" }))} unit=" visits" /></Card>
          <Card title="Medical alerts" sub="Students with allergies, conditions or medication">
            <div className="space-y-2">{data.profiles.length === 0 ? <div className="text-[12px] text-[#5B677E]">None on file.</div> : data.profiles.map((p: any) => (
              <button key={p.student_id} onClick={() => setProf({ student_id: p.student_id, name: p.name })} className="block w-full rounded-xl border border-[#EEF1F6] px-3 py-2 text-left hover:bg-[#FAFBFE]">
                <div className="text-[12.5px] font-semibold">{p.name} <span className="font-normal text-[#5B677E]">· {p.class}</span></div>
                <div className="text-[11.5px] text-[#5B677E]">{[p.blood_group && `Blood ${p.blood_group}`, p.allergies && `Allergy: ${p.allergies}`, p.conditions, p.medication].filter(Boolean).join(" · ") || p.notes}</div>
              </button>))}</div>
          </Card>
        </div>
      </div>
      <FormModal open={visit} onClose={() => setVisit(false)} eyebrow="Health" title="Record sick-room visit" initial={{ parent_visible: true, visited_at: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }} fields={[
        { k: "student_id", label: "Student", type: "student", required: true, span: 3 }, { k: "complaint", label: "Complaint / symptoms", type: "textarea", required: true },
        { k: "temp", label: "Temperature (°F)", type: "number", section: "Vitals" }, { k: "bp", label: "Blood pressure", placeholder: "110/70" }, { k: "pulse", label: "Pulse (bpm)", type: "number" }, { k: "spo2", label: "SpO₂ (%)", type: "number" },
        { k: "visited_at", label: "Date & time", type: "datetime-local" }, { k: "nurse", label: "Attended by" }, { k: "action", label: "Action taken", type: "textarea" },
        { k: "follow_up", label: "Follow-up", type: "checkbox", placeholder: "Needs follow-up" }, { k: "sent_home", label: "Sent home", type: "checkbox", placeholder: "Sent home with parent" }, { k: "parent_visible", label: "Parent", type: "checkbox", placeholder: "Visible to parent" },
      ]} note={<div className="rounded-lg bg-[#F5F7FF] px-3 py-2 text-[12px] text-[#1B2B6E]">A fever of 100.4°F or more raises an alert to call the parent. Visits marked visible are shared with the parent.</div>}
        onSubmit={async v => { const r = await ox("/health/visit", v); toast(r.alert || "Visit recorded", r.alert ? "info" : "ok"); reload(); }} />
      <ProfileModal ctx={prof} onClose={() => setProf(null)} onSaved={reload} />
    </div>
  );
}
function ProfileModal({ ctx, onClose, onSaved }: any) {
  const [sid, setSid] = React.useState<any>(null);
  React.useEffect(() => setSid(ctx?.student_id ? { id: ctx.student_id, name: ctx.name } : null), [ctx]);
  const { data } = useOx<any>(sid?.id ? `/health/profile/${sid.id}` : null);
  if (!ctx) return null;
  if (!sid) return (
    <Dialog open onClose={onClose} title="Open medical profile" eyebrow="Health">
      <div className="mb-1 text-[12px] font-semibold">Student</div><PersonPicker value={null} onChange={p => p && setSid(p)} />
      <p className="mt-2 text-[11.5px] text-[#5B677E]">Allergies, conditions and medication show as alerts on every sick-room visit.</p>
    </Dialog>
  );
  return (
    <FormModal open={!!data} onClose={onClose} eyebrow="Medical profile" title={data?.student?.name?.trim() || "Student"} initial={data?.profile} fields={[
      { k: "blood_group", label: "Blood group", type: "select", options: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] }, { k: "allergies", label: "Allergies", span: 2 },
      { k: "conditions", label: "Medical conditions", span: 2 }, { k: "medication", label: "Regular medication" }, { k: "doctor", label: "Family doctor" }, { k: "doctor_phone", label: "Doctor phone" }, { k: "notes", label: "Notes", type: "textarea" },
    ]} note={data?.visits?.length ? <div className="text-[12px] text-[#5B677E]">{data.visits.length} sick-room visits on record · last {dmy(data.visits[0].visited_at)}</div> : null}
      onSubmit={async v => { await ox(`/health/profile/${sid.id}`, v, "PUT"); onSaved(); }} />
  );
}

/* ═════════ BIOMETRIC ═════════ */
const DEV_KINDS = [{ k: "Fingerprint", icon: Fingerprint }, { k: "Face Recognition", icon: ScanFace }, { k: "RFID Smart Card", icon: CreditCard }, { k: "Multi-Modal", icon: Cpu }];
export function BiometricView() { return <ToastHost><PreviewHost><Biometric /></PreviewHost></ToastHost>; }
function Biometric() {
  const [from, setFrom] = React.useState(todayISO()); const [to, setTo] = React.useState(todayISO());
  const { data, loading, error, reload } = useOx<any>(`/biometric?from=${from}&to=${to}`);
  const [tab, setTab] = React.useState("punches"); const [dev, setDev] = React.useState<any | null>(null); const [enrol, setEnrol] = React.useState<any | null>(null);
  const [card, setCard] = React.useState(""); const [test, setTest] = React.useState<any | null>(null); const [rq, setRq] = React.useState("");
  const { act, busy } = useAct(reload);
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis;
  return (
    <div className="space-y-4">
      <OxHeader title="Biometric, RFID & Face" subtitle="Attendance terminals, punch data feeding staff attendance, enrolment roster and the raw device log" icon={Fingerprint}
        actions={<><HBtn icon={CreditCard} onClick={() => setTab("test")}>Test RFID</HBtn><HBtn icon={RefreshCw} onClick={() => act("sync", () => ox("/biometric/sync", {}), (r: any) => `Synced ${r.added} new punch(es) from ${r.devices} terminal(s)`)}>Sync data</HBtn><HBtn icon={Download} onClick={() => oxDownload(`/biometric/export?from=${from}&to=${to}`, "punches.xlsx")}>Export</HBtn><HBtn icon={Plus} solid onClick={() => setDev({ kind: "Fingerprint", connection: "Ethernet TCP/IP", port: 4370, status: "online" })}>Add device</HBtn></>} />
      <KpiStrip items={[
        { label: "Terminals", value: `${k.online}/${k.devices}`, hint: "Online now", icon: Cpu, tone: k.online < k.devices ? "amber" : "green" }, { label: "Present today", value: k.present, hint: `of ${k.staff} staff`, icon: UserCheck, tone: "green" },
        { label: "Late arrivals", value: k.late, icon: Clock, tone: k.late ? "amber" : "slate" }, { label: "Missing punches", value: k.missing, hint: "No punch-out", icon: ShieldAlert, tone: k.missing ? "red" : "slate" },
        { label: "Active enrolments", value: k.enrolled, hint: `${k.ready} fully ready`, icon: Users, tone: "violet" },
      ]} />
      <OxTabs value={tab} onChange={setTab} tabs={[{ key: "punches", label: "Punch in/out data", icon: Clock }, { key: "test", label: "Test RFID device", icon: CreditCard }, { key: "devices", label: "Configured devices", icon: Cpu, count: k.devices }, { key: "roster", label: "Biometric roster", icon: Users, count: k.enrolled }, { key: "raw", label: "Raw log stream", icon: Radio }]} />
      {tab === "punches" && (
        <Card title="Punch in / out" sub={`Late after ${data.settings.late_after}, half day after ${data.settings.half_day_after}`} actions={<div className="flex items-end gap-2"><label className="text-[11px] font-bold uppercase text-[#5B677E]">From<input type="date" value={from} onChange={e => setFrom(e.target.value)} className={cn(inp, "mt-1 w-40")} /></label><label className="text-[11px] font-bold uppercase text-[#5B677E]">To<input type="date" value={to} onChange={e => setTo(e.target.value)} className={cn(inp, "mt-1 w-40")} /></label></div>}>
          <OxTable rows={data.punches} search={(p: any) => `${p.name} ${p.code} ${p.role}`} empty="No punches in this range." cols={[
            { key: "name", label: "Person", render: p => <div><b>{p.name}</b><div className="text-[11.5px] text-[#5B677E]">{p.code} · {p.role}</div></div> }, { key: "day", label: "Date", render: p => dmy(p.day) },
            { key: "in_at", label: "Punch in", render: p => <b>{p.in_at || "—"}</b> }, { key: "out_at", label: "Punch out", render: p => p.out_at || <span className="text-red-600">Missing</span> }, { key: "duration", label: "Hours" },
            { key: "device", label: "Device", render: p => <span className="text-[12px]">{p.device}</span> }, { key: "status", label: "Status", render: p => <Pill s={p.status} /> },
          ]} />
        </Card>
      )}
      {tab === "test" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Test an RFID card" sub="Tap a card on a USB reader into the box, or leave it blank to read a sample card. Test reads are logged but never counted as attendance.">
            <div className="flex gap-2"><input value={card} onChange={e => setCard(e.target.value)} placeholder="Card number (e.g. RF100202)" className={inp} aria-label="Card number" autoFocus />
              <Btn busy={busy === "t"} icon={Radio} onClick={() => act("t", () => ox("/biometric/test-rfid", { card: card || undefined }), "Card read").then((r: any) => r && setTest(r))}>Read card</Btn></div>
            {test && <div className={cn("mt-3 rounded-xl border p-3 text-[13px]", test.matched ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900")}>
              <div className="font-bold">{test.matched ? "Card recognised" : "Unknown card"}</div><div>Card {test.card} on {test.device || "reader"}</div>{test.matched && <div>Belongs to <b>{test.matched}</b></div>}</div>}
          </Card>
          <Card title="Device health" sub="Ping a terminal to check it answers">
            <div className="space-y-2">{data.devices.map((d: any) => (
              <div key={d.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#EEF1F6] px-3 py-2"><div className="min-w-0"><div className="truncate text-[12.5px] font-semibold">{d.name}</div><div className="text-[11.5px] text-[#5B677E]">{d.ip}:{d.port} · last sync {dmyt(d.last_sync)}</div></div>
                <div className="flex items-center gap-2"><Pill s={d.status} /><Btn size="sm" kind="outline" onClick={() => act("p", () => ox(`/biometric/devices/${d.id}/ping`, {}), (r: any) => r.message)}>Ping</Btn></div></div>))}</div>
          </Card>
        </div>
      )}
      {tab === "devices" && (
        <Card title="Configured devices">
          <OxTable rows={data.devices} cols={[
            { key: "name", label: "Device", render: d => <div><b>{d.name}</b><div className="text-[11.5px] text-[#5B677E]">{d.code}{d.serial ? ` · S/N ${d.serial}` : ""}</div></div> }, { key: "kind", label: "Type" }, { key: "brand", label: "Brand" },
            { key: "ip", label: "Address", render: d => `${d.ip}:${d.port}` }, { key: "location", label: "Location" }, { key: "status", label: "Status", render: d => <span className="inline-flex items-center gap-1">{d.status === "online" ? <Wifi className="h-3.5 w-3.5 text-emerald-600" /> : <WifiOff className="h-3.5 w-3.5 text-red-600" />}<Pill s={d.status} /></span> },
            { key: "last_sync", label: "Last sync", render: d => dmyt(d.last_sync) },
            { key: "x", label: "", render: d => <div className="flex gap-1"><Btn size="sm" kind="outline" onClick={() => act("p", () => ox(`/biometric/devices/${d.id}/ping`, {}), (r: any) => r.message)}>Ping</Btn><Btn size="sm" kind="ghost" icon={Pencil} onClick={() => setDev(d)} /></div> },
          ]} />
        </Card>
      )}
      {tab === "roster" && (
        <Card title="Student & staff roster" sub={`${k.finger} fingerprints · ${k.face} faces · ${k.rfid} RFID cards · ${k.ready} fully ready`} actions={<><Btn size="sm" kind="outline" icon={Link2} onClick={() => act("al", () => ox("/biometric/autolink", {}), (r: any) => `Linked ${r.linked} staff to RFID codes`)}>Auto-link staff codes</Btn><Btn size="sm" icon={Plus} onClick={() => setEnrol({ member_type: "staff" })}>Enrol person</Btn></>}>
          <OxTable rows={data.enrol} search={(e: any) => `${e.name} ${e.code} ${e.rfid}`} cols={[
            { key: "name", label: "Person", render: e => <div><b>{e.name}</b><div className="text-[11.5px] text-[#5B677E]">{e.code} · {e.class}</div></div> }, { key: "member_type", label: "Type", render: e => <span className="capitalize">{e.member_type}</span> },
            { key: "finger", label: "Fingerprint", render: e => e.finger ? <Pill tone="green">Enrolled</Pill> : <Pill tone="slate">—</Pill> }, { key: "face", label: "Face", render: e => e.face ? <Pill tone="green">Enrolled</Pill> : <Pill tone="slate">—</Pill> },
            { key: "rfid", label: "RFID card", render: e => e.rfid || "—" },
            { key: "x", label: "", render: e => <Btn size="sm" kind="ghost" icon={Pencil} onClick={() => setEnrol({ ...e, member_id: { id: e.member_id, name: e.name, code: e.code, class: e.class } })}>Edit</Btn> },
          ]} />
        </Card>
      )}
      {tab === "raw" && (
        <Card title="Raw log stream" sub="Exactly what each terminal sent, newest first">
          <OxTable rows={data.raw.filter((x: any) => !rq || `${x.identifier} ${x.device}`.toLowerCase().includes(rq.toLowerCase()))} pageSize={20} toolbar={<input value={rq} onChange={e => setRq(e.target.value)} placeholder="Filter by identifier or device…" className={cn(inp, "w-72")} aria-label="Filter log" />} cols={[
            { key: "at", label: "Timestamp", render: x => <span className="font-mono text-[12px]">{x.at}</span> }, { key: "device", label: "Device" }, { key: "user_type", label: "User type" },
            { key: "identifier", label: "Identifier", render: x => <span className="font-mono">{x.identifier}</span> }, { key: "direction", label: "Direction", render: x => <Pill tone={x.direction === "IN" ? "green" : x.direction === "OUT" ? "blue" : "violet"}>{x.direction}</Pill> },
            { key: "processed", label: "Processed", render: x => <span className={cn("text-[12px]", x.test && "text-violet-700")}>{x.processed}</span> },
          ]} />
        </Card>
      )}
      <DeviceModal row={dev} onClose={() => setDev(null)} onDone={reload} />
      <FormModal open={!!enrol} onClose={() => setEnrol(null)} eyebrow="Biometric" title="Enrol person" size="md" initial={enrol} fields={[
        { k: "member_type", label: "Type", type: "select", options: ["staff", "student"] }, { k: "member_id", label: "Person", type: enrol?.member_type === "student" ? "student" : "staff", required: true, span: 2 },
        { k: "finger", label: "Fingerprint", type: "checkbox", placeholder: "Fingerprint captured" }, { k: "face", label: "Face", type: "checkbox", placeholder: "Face captured" }, { k: "rfid", label: "RFID card no" },
      ]} onSubmit={async v => { await ox("/biometric/enrol", v); reload(); }} />
    </div>
  );
}
function DeviceModal({ row, onClose, onDone }: any) {
  const [v, setV] = React.useState<any>({}); const toast = useToast(); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (row) setV(row); }, [row]);
  const set = (k: string, x: any) => setV((o: any) => ({ ...o, [k]: x }));
  const save = async () => { setBusy(true); try { await (v.id ? ox(`/rec/devices/${v.id}`, v, "PUT") : ox("/rec/devices", v)); toast("Device saved"); onDone(); onClose(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); } };
  return (
    <Dialog open={!!row} onClose={onClose} title={v.id ? "Edit device" : "Add attendance device"} eyebrow="Biometric" size="lg" footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={busy} onClick={save}>Save device</Btn></>}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{DEV_KINDS.map(d => (
        <button key={d.k} type="button" onClick={() => set("kind", d.k)} className={cn("flex flex-col items-center gap-1.5 rounded-xl border p-3 text-[12px] font-semibold", v.kind === d.k ? "border-[#263FA8] bg-[#F5F7FF] text-[#1B2B6E]" : "border-[#E6EAF2] text-[#475569]")}><d.icon className="h-5 w-5" />{d.k}</button>))}</div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {[["code", "Device code"], ["name", "Device name"], ["brand", "Brand"], ["ip", "IP address"], ["port", "Port"], ["serial", "Serial no"]].map(([k, l]) => (
          <label key={k} className="block"><span className="mb-1 block text-[12px] font-semibold">{l}</span><input value={v[k] ?? ""} onChange={e => set(k, e.target.value)} className={inp} /></label>))}
        <Sel label="Connection" value={v.connection || ""} onChange={x => set("connection", x)} options={["Ethernet TCP/IP", "Wi-Fi", "USB", "Cloud push (ADMS)"].map(x => ({ value: x, label: x }))} />
        <Sel label="Status" value={v.status || ""} onChange={x => set("status", x)} options={["online", "offline"].map(x => ({ value: x, label: x }))} />
      </div>
      <div className="mt-3"><div className="mb-1 text-[12px] font-semibold">Location</div><div className="flex flex-wrap gap-1.5">{["Main Gate", "Reception Desk", "Staff Room", "Hostel Gate", "Library", "Bus Bay"].map(l => <button key={l} type="button" onClick={() => set("location", l)} className={cn("rounded-full border px-3 py-1 text-[12px]", v.location === l ? "border-[#263FA8] bg-[#263FA8] text-white" : "border-[#D7DFED]")}>{l}</button>)}</div></div>
    </Dialog>
  );
}

