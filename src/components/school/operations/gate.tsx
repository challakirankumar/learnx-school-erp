"use client";
// Visitor Entry Management and Front Desk Management.
// Visitors: category-led walk-in / pre-registration wizards, QR invites scanned at the gate, host approval,
// on-campus board with overstay flags, watchlist (watch / deny), audit trail and daily reports.
// Front desk: dashboard, call & enquiry log, appointments, gate passes, complaints with SLA, lost & found,
// postal dispatch and early student pickup.
import * as React from "react";
import {
  DoorOpen, LogOut, LogIn, Ban, UserCheck, CalendarClock, ConciergeBell, PhoneCall, Mail, PackageSearch, Baby, Pencil, Printer, Plus,
  QrCode, ScanLine, ShieldAlert, ShieldCheck, ClipboardList, BarChart3, Eye, Users, Truck, Package, UserRound, Briefcase, HelpCircle,
  Camera, ChevronLeft, ChevronRight, Copy, Download, Check, X, Clock, AlertTriangle, LayoutDashboard, Ticket, MessageSquareWarning, Trash2, Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ox, useOx, useAct, OxHeader, HBtn, KpiStrip, OxTabs, OxTable, FormModal, FieldSpec, Pill, Card, Btn, Loading, Failed, Dialog, PersonPicker, Person,
  inp, dmy, dmyt, hm, usePreview, useToast, ToastHost, PreviewHost, Bars, fileToBase64,
} from "./ops-ui";
import { buildDoc, qrData } from "./ops-docs";

const CATS = [
  { key: "Parent", icon: Users, hint: "Parent or guardian" }, { key: "Vendor", icon: Truck, hint: "Supplier, contractor" }, { key: "Delivery", icon: Package, hint: "Courier, food, parcels" },
  { key: "Guest", icon: UserRound, hint: "Guest, speaker, alumni" }, { key: "Interview", icon: Briefcase, hint: "Job candidate" }, { key: "Other", icon: HelpCircle, hint: "Anything else" },
];
const PURPOSES: Record<string, string[]> = {
  Parent: ["Meet class teacher", "Meet the Principal", "Fee payment", "Admission enquiry", "Pick up child", "Drop lunch / item"],
  Vendor: ["Supply delivery", "Maintenance / repair", "Installation", "Billing meeting"],
  Delivery: ["Courier", "Food delivery", "Parcel for staff", "Books / stationery"],
  Guest: ["Guest lecture", "Alumni visit", "Official visit", "Event"],
  Interview: ["Teaching interview", "Non-teaching interview", "Demo class"],
  Other: ["Other"],
};
const nowLocal = (addH = 0) => { const d = new Date(Date.now() + addH * 3600e3 - new Date().getTimezoneOffset() * 60e3); return d.toISOString().slice(0, 16); };
const sinceHm = (d?: string | null) => { if (!d) return ""; const m = Math.max(0, Math.round((Date.now() - new Date(d.replace(" ", "T")).getTime()) / 60000)); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`; };

/* ─── small shared pieces ─── */
function TextAsk({ open, title, label, onClose, onSubmit, submit = "Save", multiline }: { open: boolean; title: string; label: string; onClose: () => void; onSubmit: (v: string) => Promise<any>; submit?: string; multiline?: boolean }) {
  const [v, setV] = React.useState(""); const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setV(""); setErr(null); } }, [open]);
  const go = async () => { if (!v.trim()) { setErr(`${label} is required.`); return; } setBusy(true); try { await onSubmit(v.trim()); onClose(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Dialog open={open} onClose={onClose} title={title} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={busy} onClick={go}>{submit}</Btn></>}>
      <label className="block text-[12px] font-semibold text-[#334155]">{label}</label>
      {multiline ? <textarea autoFocus value={v} onChange={e => setV(e.target.value)} rows={3} className={cn(inp, "mt-1 h-auto py-2")} /> : <input autoFocus value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === "Enter" && go()} className={cn(inp, "mt-1")} />}
      {err && <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">{err}</div>}
    </Dialog>
  );
}
function Avatar({ name, photo }: { name: string; photo?: string | null }) {
  if (photo) return <img src={photo} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-[#E2E6EF]" />;
  const ini = (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  return <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[13px] font-bold text-[#263FA8]">{ini}</div>;
}
const SevPill = ({ s }: { s: string }) => <Pill tone={s === "Deny" ? "red" : "amber"}>{s === "Deny" ? "DENY" : "WATCH"}</Pill>;

/* ─── QR invite ─── */
function QrInvite({ v, onClose }: { v: any | null; onClose: () => void }) {
  const [src, setSrc] = React.useState<string | null>(null); const [copied, setCopied] = React.useState(false); const preview = usePreview();
  React.useEffect(() => { setSrc(null); setCopied(false); if (v) qrData(v.token || v.pass_no, 260).then(setSrc); }, [v]);
  if (!v) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(v.token); setCopied(true); } catch { setCopied(false); } };
  const dl = () => { if (!src) return; const a = document.createElement("a"); a.href = src; a.download = `visitor-qr-${v.pass_no}.png`; a.click(); };
  return (
    <Dialog open onClose={onClose} title="Visitor QR invite" eyebrow={v.pass_no} footer={<><Btn kind="outline" icon={copied ? Check : Copy} onClick={copy}>{copied ? "Copied" : "Copy token"}</Btn><Btn kind="outline" icon={Download} onClick={dl}>Download</Btn><Btn icon={Printer} onClick={() => preview({ title: `Visitor pass ${v.pass_no}`, load: () => buildDoc("visitor", v.id) })}>Print</Btn></>}>
      <div className="flex flex-col items-center text-center">
        {src ? <img src={src} alt={`QR code for ${v.name}`} className="h-[220px] w-[220px] rounded-xl ring-1 ring-[#E2E6EF]" /> : <div className="h-[220px] w-[220px] animate-pulse rounded-xl bg-[#F3F5FB]" />}
        <div className="mt-3 text-[16px] font-bold text-[#0B1020]">{v.name}</div>
        <div className="text-[12.5px] text-[#5B677E]">{v.phone} · Host: {v.host}</div>
        <div className="text-[12.5px] text-[#5B677E]">{v.category} · {v.pass_no}{v.expected_at ? ` · Expected ${dmyt(v.expected_at)}` : ""}</div>
        <code className="mt-2 rounded-md bg-[#F3F5FB] px-2 py-1 text-[11px] text-[#334155]">{v.token}</code>
        <p className="mt-3 max-w-sm text-[12px] text-[#5B677E]">Send this QR to the visitor. Security scans it at the gate to check them in, and again on the way out.</p>
      </div>
    </Dialog>
  );
}

/* ─── camera: photo capture and QR scanning ─── */
function useCamera(active: boolean) {
  const ref = React.useRef<HTMLVideoElement>(null); const [err, setErr] = React.useState<string | null>(null); const stream = React.useRef<MediaStream | null>(null);
  React.useEffect(() => {
    if (!active) return; setErr(null);
    if (!navigator.mediaDevices?.getUserMedia) { setErr("This browser has no camera access."); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then(s => { stream.current = s; if (ref.current) { ref.current.srcObject = s; ref.current.play().catch(() => {}); } }).catch(() => setErr("Camera permission was refused or no camera was found."));
    return () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; };
  }, [active]);
  return { ref, err };
}
function PhotoStep({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [cam, setCam] = React.useState(false); const { ref, err } = useCamera(cam);
  const snap = () => { const v = ref.current; if (!v || !v.videoWidth) return; const c = document.createElement("canvas"); const w = 360, h = Math.round((v.videoHeight / v.videoWidth) * w); c.width = w; c.height = h; c.getContext("2d")!.drawImage(v, 0, 0, w, h); onChange(c.toDataURL("image/jpeg", 0.75)); setCam(false); };
  return (
    <div className="flex flex-col items-center gap-3">
      {value ? <img src={value} alt="Visitor" className="h-48 w-48 rounded-2xl object-cover ring-1 ring-[#E2E6EF]" />
        : cam ? <video ref={ref} muted playsInline className="h-56 w-full max-w-sm rounded-2xl bg-black object-cover" />
        : <div className="flex h-48 w-48 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#C9D0E8] bg-[#F7F9FD] text-[12px] text-[#5B677E]"><Camera className="mb-1 h-7 w-7 text-[#9FAAD0]" />No photo yet</div>}
      {err && <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900">{err} Upload a photo instead.</div>}
      <div className="flex flex-wrap justify-center gap-2">
        {!cam && <Btn kind="outline" icon={Camera} onClick={() => { onChange(null); setCam(true); }}>{value ? "Retake" : "Use camera"}</Btn>}
        {cam && <Btn icon={Camera} onClick={snap}>Capture</Btn>}
        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#C9D0E8] bg-white px-3.5 text-[13px] font-semibold text-[#1B2B6E] hover:bg-[#F3F5FB]">
          <Upload className="h-3.5 w-3.5" />Upload<input type="file" accept="image/*" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (f) { if (f.size > 450000) { alert("Keep the photo under 450 KB."); return; } onChange(await fileToBase64(f)); setCam(false); } }} />
        </label>
        {value && <Btn kind="ghost" icon={Trash2} onClick={() => onChange(null)}>Remove</Btn>}
      </div>
      <p className="text-[11.5px] text-[#5B677E]">The photo prints on the visitor pass. Optional — skip if the visitor declines.</p>
    </div>
  );
}
function CameraScan({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (s: string) => void }) {
  const { ref, err } = useCamera(open);
  React.useEffect(() => {
    if (!open) return; const BD = (window as any).BarcodeDetector; if (!BD) return;
    const det = new BD({ formats: ["qr_code"] }); let stop = false;
    const tick = async () => { if (stop) return; try { const v = ref.current; if (v && v.readyState >= 2) { const r = await det.detect(v); if (r?.[0]?.rawValue) { onCode(r[0].rawValue); onClose(); return; } } } catch { /* keep trying */ } setTimeout(tick, 350); };
    tick(); return () => { stop = true; };
  }, [open, onClose, onCode, ref]);
  return (
    <Dialog open={open} onClose={onClose} title="Scan visitor QR" footer={<Btn kind="outline" onClick={onClose}>Close</Btn>}>
      <video ref={ref} muted playsInline className="h-64 w-full rounded-xl bg-black object-cover" />
      <p className="mt-2 text-[12px] text-[#5B677E]">{err || "Hold the visitor's QR code inside the frame."}</p>
    </Dialog>
  );
}

/* ─── walk-in / pre-register wizard ─── */
function VisitorWizard({ mode, onClose, onDone, onFail }: { mode: "walkin" | "pre" | null; onClose: () => void; onDone: (r: any, v: any) => void; onFail?: () => void }) {
  const steps = mode === "pre" ? ["Category", "Details", "Host & purpose"] : ["Category", "Details", "Host & purpose", "Photo"];
  const [step, setStep] = React.useState(0); const [v, setV] = React.useState<any>({}); const [host, setHost] = React.useState<Person | null>(null);
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { if (mode) { setStep(0); setV({ category: "Parent", people: 1, id_type: "Aadhaar", expected_at: nowLocal(24) }); setHost(null); setErr(null); } }, [mode]);
  if (!mode) return null;
  const set = (k: string, x: any) => setV((o: any) => ({ ...o, [k]: x }));
  const check = () => {
    if (step === 1) { if (!v.name?.trim()) return "Full name is required."; if (!v.phone?.trim()) return "Phone is required."; if (mode === "pre" && !v.expected_at) return "Expected date is required."; }
    if (step === 2) { if (!host && !v.host?.trim()) return "Choose whom the visitor is meeting."; if (!v.purpose?.trim()) return "Purpose is required."; }
    return null;
  };
  const next = async () => {
    const e = check(); if (e) { setErr(e); return; } setErr(null);
    if (step < steps.length - 1) { setStep(step + 1); return; }
    setBusy(true);
    try { const body = { ...v, host: host?.name || v.host, pre_register: mode === "pre" }; const r = await ox("/visitors", body); onDone(r, body); onClose(); }
    catch (x: any) { setErr(x.message); onFail?.(); } finally { setBusy(false); }
  };
  const L = ({ t, req }: { t: string; req?: boolean }) => <label className="mb-1 block text-[12px] font-semibold text-[#334155]">{t}{req && <span className="text-red-600"> *</span>}</label>;
  return (
    <Dialog open onClose={onClose} size="lg" eyebrow={`Step ${step + 1} of ${steps.length}: ${steps[step]}`} title={mode === "pre" ? "Pre-register visitor" : "Walk-in check-in"}
      footer={<div className="flex w-full items-center justify-between"><Btn kind="outline" icon={step ? ChevronLeft : X} onClick={() => (step ? setStep(step - 1) : onClose())}>{step ? "Back" : "Cancel"}</Btn>
        <Btn busy={busy} onClick={next}>{step < steps.length - 1 ? <>Next<ChevronRight className="ml-1 h-3.5 w-3.5" /></> : mode === "pre" ? "Pre-register & create QR" : "Check in"}</Btn></div>}>
      <div className="mb-4 flex flex-wrap gap-1.5">{steps.map((s, i) => <span key={s} className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", i === step ? "bg-[#1B2B6E] text-white" : i < step ? "bg-[#EEF2FF] text-[#263FA8]" : "bg-[#F3F5FB] text-[#5B677E]")}>{s}</span>)}</div>
      {step === 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{CATS.map(c => (
        <button key={c.key} type="button" onClick={() => { set("category", c.key); set("purpose", ""); }} aria-pressed={v.category === c.key}
          className={cn("flex flex-col items-center gap-1.5 rounded-2xl border px-3 py-5 text-center transition", v.category === c.key ? "border-[#263FA8] bg-[#EEF2FF] shadow-[0_0_0_3px_rgba(38,63,168,0.12)]" : "border-[#E2E6EF] bg-white hover:border-[#C9D0E8] hover:bg-[#F7F9FD]")}>
          <c.icon className={cn("h-6 w-6", v.category === c.key ? "text-[#263FA8]" : "text-[#5B677E]")} /><span className="text-[13.5px] font-bold text-[#0B1020]">{c.key}</span><span className="text-[11px] text-[#5B677E]">{c.hint}</span>
        </button>))}</div>}
      {step === 1 && <div className="grid gap-3 sm:grid-cols-2">
        <div><L t="Full name" req /><input autoFocus value={v.name || ""} onChange={e => set("name", e.target.value)} placeholder="Visitor full name" className={inp} /></div>
        <div><L t="Phone" req /><input value={v.phone || ""} onChange={e => set("phone", e.target.value)} placeholder="+91" inputMode="tel" className={inp} /></div>
        <div><L t="Email" /><input value={v.email || ""} onChange={e => set("email", e.target.value)} type="email" className={inp} /></div>
        <div><L t="ID type" /><select value={v.id_type || ""} onChange={e => set("id_type", e.target.value)} className={inp}>{["Aadhaar", "Driving licence", "PAN", "Passport", "Voter ID", "Company ID", "None"].map(o => <option key={o}>{o}</option>)}</select></div>
        <div><L t="ID number" /><input value={v.id_no || ""} onChange={e => set("id_no", e.target.value)} placeholder="Last 4 digits are enough" className={inp} /></div>
        <div><L t="Vehicle no." /><input value={v.vehicle || ""} onChange={e => set("vehicle", e.target.value)} placeholder="Optional" className={inp} /></div>
        <div><L t="People (incl. visitor)" /><input type="number" min={1} value={v.people ?? 1} onChange={e => set("people", e.target.value)} className={inp} /></div>
        {mode === "pre" ? <div><L t="Expected date & time" req /><input type="datetime-local" value={v.expected_at || ""} onChange={e => set("expected_at", e.target.value)} className={inp} /></div>
          : <div><L t="Company / from" /><input value={v.company || ""} onChange={e => set("company", e.target.value)} className={inp} /></div>}
      </div>}
      {step === 2 && <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><L t="Host — whom to meet" req /><PersonPicker type="staff" value={host} onChange={setHost} placeholder="Search staff by name…" />
          {!host && <input value={v.host || ""} onChange={e => set("host", e.target.value)} placeholder="…or type an office (Principal, Accounts, Admissions)" className={cn(inp, "mt-2")} />}</div>
        <div className="sm:col-span-2"><L t="Purpose" req />
          <div className="mb-2 flex flex-wrap gap-1.5">{(PURPOSES[v.category] || PURPOSES.Other).map(p => <button type="button" key={p} onClick={() => set("purpose", p)} className={cn("rounded-full border px-2.5 py-1 text-[11.5px] font-medium", v.purpose === p ? "border-[#263FA8] bg-[#EEF2FF] text-[#263FA8]" : "border-[#E2E6EF] text-[#334155] hover:bg-[#F7F9FD]")}>{p}</button>)}</div>
          <input value={v.purpose || ""} onChange={e => set("purpose", e.target.value)} placeholder="Or describe the purpose" className={inp} /></div>
        <div className="sm:col-span-2"><L t="Carrying (laptop, parcel, tools…)" /><input value={v.items || ""} onChange={e => set("items", e.target.value)} className={inp} /></div>
        {mode !== "pre" && ["Guest", "Vendor", "Interview", "Other"].includes(v.category) && <div className="sm:col-span-2 rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900">{v.category} visitors wait at the gate until the host approves. The host is notified as soon as you check them in.</div>}
      </div>}
      {step === 3 && <PhotoStep value={v.photo || null} onChange={x => set("photo", x)} />}
      {err && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">{err}</div>}
    </Dialog>
  );
}

/* ═════════ VISITOR ENTRY ═════════ */
export function VisitorView() { return <ToastHost><PreviewHost><Visitors /></PreviewHost></ToastHost>; }
function Visitors() {
  const { data, loading, error, reload } = useOx<any>("/visitors");
  const [tab, setTab] = React.useState("board"); const [wiz, setWiz] = React.useState<null | "walkin" | "pre">(null);
  const [qr, setQr] = React.useState<any | null>(null); const [token, setToken] = React.useState(""); const [cam, setCam] = React.useState(false);
  const [watch, setWatch] = React.useState(false); const [f, setF] = React.useState("All");
  const { act, busy } = useAct(reload); const preview = usePreview(); const toast = useToast();
  const pass = (v: any) => preview({ title: `Visitor pass ${v.pass_no}`, load: () => buildDoc("visitor", v.id) });
  const scan = React.useCallback(async (t: string) => {
    const r = await act("scan", () => ox("/visitors/scan", { token: t.trim() }), (r: any) => `${r.name} ${r.action === "checkin" ? "checked in" : "checked out"}`);
    if (r) { setToken(""); if (r.action === "checkin") preview({ title: `Visitor pass ${r.pass_no}`, load: () => buildDoc("visitor", r.id) }); }
  }, [act, preview]);
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis, rows: any[] = data.rows, rp = data.reports;
  const inside = rows.filter(v => v.status === "Inside"), pending = rows.filter(v => v.status === "Awaiting approval"), expected = rows.filter(v => v.status === "Expected");
  const vAct = (v: any, a: string, msg: string) => act(a + v.id, () => ox(`/visitors/${v.id}/${a}`, {}), msg);
  const preTable = (
    <OxTable rows={expected} empty="No visitors pre-registered." search={(v: any) => `${v.name} ${v.phone} ${v.host}`} cols={[
      { key: "name", label: "Visitor", render: v => <div><b>{v.name}</b><div className="text-[11.5px] text-[#5B677E]">{v.phone}</div></div> },
      { key: "category", label: "Category" }, { key: "host", label: "Host" }, { key: "expected_at", label: "Expected", render: v => dmyt(v.expected_at) },
      { key: "x", label: "Actions", render: v => <div className="flex gap-1"><Btn size="sm" kind="outline" icon={QrCode} onClick={() => setQr(v)}>Show QR</Btn><Btn size="sm" kind="soft" icon={LogIn} onClick={() => vAct(v, "checkin", `${v.name} checked in`).then(r => r && pass(v))}>Check in</Btn></div> },
    ]} />
  );
  return (
    <div className="space-y-4">
      <OxHeader title="Visitor Entry Management" subtitle="Pre-registration, gate check-in, host approval & audit" icon={DoorOpen}
        actions={<><HBtn icon={LogIn} onClick={() => setWiz("walkin")}>Walk-in</HBtn><HBtn icon={Plus} solid onClick={() => setWiz("pre")}>Pre-register</HBtn></>} />
      <KpiStrip items={[
        { label: "On campus", value: k.inside, icon: UserCheck, tone: "green" }, { label: "Pending approval", value: k.pending, icon: Clock, tone: k.pending ? "amber" : "slate" },
        { label: "Checked in today", value: k.today, icon: LogIn, tone: "blue" }, { label: "Expected", value: k.expected, hint: "Pre-registered", icon: CalendarClock, tone: "violet" },
        { label: "Overstays", value: k.overstays, hint: `Over ${data.settings?.overstay_hours ?? 3}h`, icon: AlertTriangle, tone: k.overstays ? "red" : "slate" }, { label: "Watchlist", value: k.watchlist, icon: ShieldAlert, tone: "red" },
      ]} />
      <OxTabs value={tab} onChange={setTab} tabs={[
        { key: "board", label: "Gate board", icon: ScanLine }, { key: "approval", label: "Host approval", icon: UserCheck, count: pending.length }, { key: "pre", label: "Pre-registered", icon: CalendarClock, count: expected.length },
        { key: "register", label: "Visitor register", icon: ClipboardList }, { key: "audit", label: "Audit log", icon: Eye }, { key: "reports", label: "Reports", icon: BarChart3 }, { key: "watch", label: "Watchlist", icon: ShieldAlert, count: data.watchlist.length },
      ]} />

      {tab === "board" && <>
        <Card>
          <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); if (token.trim()) scan(token); }}>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#263FA8]"><QrCode className="h-5 w-5" /></div>
            <input value={token} onChange={e => setToken(e.target.value)} placeholder="Paste QR token or pass number to scan at the gate…" aria-label="QR token" className={cn(inp, "min-w-[240px] flex-1")} />
            <Btn type="submit" icon={ScanLine} busy={busy === "scan"}>Scan QR</Btn>
            {typeof window !== "undefined" && "BarcodeDetector" in window && <Btn type="button" kind="outline" icon={Camera} onClick={() => setCam(true)}>Camera</Btn>}
          </form>
          <p className="mt-2 text-[11.5px] text-[#5B677E]">A scan checks an expected visitor in, or an on-campus visitor out. Hand-held scanners that type into this box work too.</p>
        </Card>
        {pending.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-[12.5px] text-amber-900"><Clock className="h-4 w-4" /><b>{pending.length}</b> waiting for host approval<Btn size="sm" kind="outline" onClick={() => setTab("approval")}>Review</Btn></div>}
        <div>
          <div className="mb-2 text-[13px] font-bold text-[#0B1020]">On campus ({inside.length})</div>
          {inside.length === 0 ? <Card><div className="py-6 text-center text-[13px] text-[#5B677E]">Nobody is on campus right now.</div></Card> :
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{inside.map(v => (
              <div key={v.id} className={cn("rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]", v.overstay ? "border-amber-300" : "border-[#E2E6EF]")}>
                <div className="flex items-start gap-3">
                  <Avatar name={v.name} />
                  <div className="min-w-0 flex-1"><div className="truncate font-bold text-[#0B1020]">{v.name}</div><div className="text-[11.5px] text-[#5B677E]">{v.phone}</div><div className="mt-1 flex flex-wrap gap-1"><Pill tone="slate">{v.category}</Pill>{v.watch_hit ? <Pill tone="red">Watchlist</Pill> : null}</div></div>
                  {v.overstay ? <Pill tone="amber">Overstay</Pill> : null}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px]">
                  <div><div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Host</div><div className="font-semibold text-[#172B55]">{v.host}</div></div>
                  <div><div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Badge</div><div className="font-semibold text-[#172B55]">{v.pass_no}</div></div>
                  <div><div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Check-in</div><div className="font-semibold text-[#172B55]">{hm(v.in_at)} · {sinceHm(v.in_at)} ago</div></div>
                  <div><div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Purpose</div><div className="truncate font-semibold text-[#172B55]">{v.purpose}</div></div>
                </div>
                <div className="mt-3 flex gap-2 border-t border-[#EEF1F6] pt-3"><Btn size="sm" kind="outline" icon={Printer} onClick={() => pass(v)}>Print pass</Btn><Btn size="sm" icon={LogOut} busy={busy === "checkout" + v.id} onClick={() => vAct(v, "checkout", `${v.name} checked out`)}>Check out</Btn></div>
              </div>))}</div>}
        </div>
        <Card title={`Pre-registered (${expected.length})`} sub="Expected visitors — send the QR ahead, then scan it at the gate">{preTable}</Card>
      </>}

      {tab === "approval" && <Card title="Waiting for host approval" sub="Walk-ins in categories that need the host's OK before they enter"><OxTable rows={pending} empty="Nobody is waiting at the gate." cols={[
        { key: "name", label: "Visitor", render: v => <div><b>{v.name}</b><div className="text-[11.5px] text-[#5B677E]">{v.phone}</div></div> }, { key: "category", label: "Category" }, { key: "host", label: "Host" }, { key: "purpose", label: "Purpose" },
        { key: "created_at", label: "Waiting", render: v => `${sinceHm(v.created_at)}` }, { key: "status", label: "Status", render: () => <Pill tone="amber">Pending approval</Pill> },
        { key: "x", label: "Actions", render: v => <div className="flex gap-1"><Btn size="sm" icon={Check} busy={busy === "approve" + v.id} onClick={() => vAct(v, "approve", `${v.name} approved and checked in`).then(r => r && pass(v))}>Approve</Btn><Btn size="sm" kind="outline" icon={X} onClick={() => vAct(v, "reject", `${v.name} turned away`)}>Reject</Btn></div> },
      ]} /></Card>}

      {tab === "pre" && <Card title="Pre-registered visitors" actions={<Btn size="sm" icon={Plus} onClick={() => setWiz("pre")}>Pre-register</Btn>}>{preTable}</Card>}

      {tab === "register" && <Card title="Visitor register" actions={<div className="flex flex-wrap gap-1">{["All", "Inside", "Expected", "Awaiting approval", "Checked out", "Rejected"].map(x => <Btn key={x} size="sm" kind={f === x ? "primary" : "outline"} onClick={() => setF(x)}>{x}</Btn>)}</div>}>
        <OxTable rows={rows.filter(v => f === "All" || v.status === f)} search={(v: any) => `${v.name} ${v.phone} ${v.pass_no} ${v.host} ${v.purpose} ${v.category}`} cols={[
          { key: "pass_no", label: "Pass", render: v => <b>{v.pass_no}</b> }, { key: "name", label: "Visitor", render: v => <div><div className="font-semibold">{v.name} {v.blocked ? <Pill tone="red">Blocked</Pill> : null}</div><div className="text-[11.5px] text-[#5B677E]">{v.phone}{v.company ? ` · ${v.company}` : ""}</div></div> },
          { key: "category", label: "Category" }, { key: "purpose", label: "Purpose", render: v => <div>{v.purpose}<div className="text-[11.5px] text-[#5B677E]">host {v.host}</div></div> },
          { key: "in", label: "In / out", render: v => <div className="text-[12px]">{v.in_at ? dmyt(v.in_at) : v.expected_at ? `Exp. ${dmyt(v.expected_at)}` : "—"}{v.out_at ? ` → ${hm(v.out_at)}` : ""}</div> },
          { key: "status", label: "Status", render: v => <Pill s={v.status} /> },
          { key: "x", label: "", render: v => <div className="flex gap-1">
            {["Inside", "Checked out", "Expected"].includes(v.status) && <Btn size="sm" kind="ghost" icon={Printer} onClick={() => pass(v)}>Pass</Btn>}
            {v.status === "Expected" && <Btn size="sm" kind="ghost" icon={QrCode} onClick={() => setQr(v)} />}
            <Btn size="sm" kind="ghost" icon={Ban} aria-label={v.blocked ? "Unblock" : "Block"} onClick={() => vAct(v, "block", v.blocked ? "Unblocked" : "Blocked and added to the watchlist")} /></div> },
        ]} />
      </Card>}

      {tab === "audit" && <Card title="Audit log" sub="Every check-in, approval, scan, denial and watchlist change — who did it and when"><OxTable rows={data.audit} pageSize={20} search={(a: any) => `${a.name} ${a.pass_no} ${a.action} ${a.by_user}`} cols={[
        { key: "at", label: "When", render: a => dmyt(a.at) }, { key: "action", label: "Action", render: a => <span className={cn("font-semibold", /denied|watchlist|block/i.test(a.action) ? "text-red-700" : "text-[#0B1020]")}>{a.action}</span> },
        { key: "name", label: "Visitor", render: a => <div>{a.name || "—"}<div className="text-[11.5px] text-[#5B677E]">{a.pass_no}</div></div> }, { key: "by_user", label: "By" }, { key: "note", label: "Note" },
      ]} /></Card>}

      {tab === "reports" && <div className="space-y-4">
        <KpiStrip items={[{ label: "Total today", value: rp.total_today, icon: Users }, { label: "On campus", value: rp.on_campus, icon: UserCheck, tone: "green" }, { label: "Overstays", value: rp.overstays, icon: AlertTriangle, tone: rp.overstays ? "red" : "slate" }, { label: "Watchlist hits", value: rp.watch_hits, icon: ShieldAlert, tone: rp.watch_hits ? "red" : "slate" }]} />
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Check-ins by hour">{rp.by_hour.length ? <Bars data={rp.by_hour} /> : <div className="py-8 text-center text-[13px] text-[#5B677E]">No data yet</div>}</Card>
          <Card title="By category">{rp.by_category.length ? <Bars data={rp.by_category} /> : <div className="py-8 text-center text-[13px] text-[#5B677E]">No data yet</div>}</Card>
          <Card title="By status">{rp.by_status.length ? <Bars data={rp.by_status} /> : <div className="py-8 text-center text-[13px] text-[#5B677E]">No data yet</div>}</Card>
        </div>
        <Card title="Check-ins — last 7 days"><Bars data={rp.last7} /></Card>
      </div>}

      {tab === "watch" && <Card title="Watchlist" sub="Deny — refused at the gate and the principal is alerted. Watch — let in, flagged and alerted." actions={<Btn size="sm" icon={Plus} onClick={() => setWatch(true)}>Add to watchlist</Btn>}>
        <OxTable rows={data.watchlist} empty="Nobody is on the watchlist." search={(w: any) => `${w.name} ${w.phone} ${w.reason}`} cols={[
          { key: "name", label: "Name", render: w => <b>{w.name || "—"}</b> }, { key: "phone", label: "Phone" }, { key: "reason", label: "Reason" }, { key: "severity", label: "Severity", render: w => <SevPill s={w.severity} /> },
          { key: "added_by", label: "Added by", render: w => <div>{w.added_by}<div className="text-[11.5px] text-[#5B677E]">{dmy(w.created_at)}</div></div> },
          { key: "x", label: "Actions", render: w => <Btn size="sm" kind="outline" onClick={() => act("wd" + w.id, () => ox(`/visitors/watchlist/${w.id}`, undefined, "DELETE"), "Removed from the watchlist")}>Remove</Btn> },
        ]} />
      </Card>}

      <VisitorWizard mode={wiz} onClose={() => setWiz(null)} onFail={reload} onDone={(r, body) => {
        reload();
        if (r.status === "Expected") { toast(`${body.name} pre-registered — share the QR invite`); setQr({ id: r.id, pass_no: r.pass_no, token: r.token, name: body.name, phone: body.phone, host: body.host, category: body.category, expected_at: body.expected_at?.replace("T", " ") }); }
        else if (r.status === "Awaiting approval") { toast(`${body.name} is waiting for ${body.host}'s approval`); setTab("approval"); }
        else { toast(`${body.name} checked in${r.watch ? " — watchlist match, principal alerted" : ""}`, r.watch ? "info" : undefined); preview({ title: `Visitor pass ${r.pass_no}`, load: () => buildDoc("visitor", r.id) }); }
      }} />
      <QrInvite v={qr} onClose={() => setQr(null)} />
      <CameraScan open={cam} onClose={() => setCam(false)} onCode={scan} />
      <FormModal open={watch} onClose={() => setWatch(false)} size="md" eyebrow="Visitor security" title="Add to watchlist" submitLabel="Add" fields={[
        { k: "name", label: "Name", span: 2 }, { k: "phone", label: "Phone" }, { k: "severity", label: "Severity", type: "select", options: ["Watch", "Deny"], required: true }, { k: "reason", label: "Reason", type: "textarea", required: true },
      ]} initial={{ severity: "Watch" }} onSubmit={async v => { await ox("/visitors/watchlist", v); toast("Added to the watchlist"); reload(); }} />
    </div>
  );
}

/* ═════════ FRONT DESK ═════════ */
export function FrontDeskView() { return <ToastHost><PreviewHost><FrontDesk /></PreviewHost></ToastHost>; }
const LOG_TYPES = ["Walk-in", "Call", "Courier", "Request", "Complaint", "Admission enquiry", "Enquiry", "Information", "Fee", "Transport"];
const FD: Record<string, { fields: FieldSpec[]; title: string }> = {
  appts: { title: "Appointment", fields: [{ k: "name", label: "Visitor name", required: true }, { k: "phone", label: "Mobile" }, { k: "meet_with", label: "Meeting with", type: "select", options: ["Principal", "Vice Principal", "Admissions office", "Accounts", "Class teacher", "Transport Manager", "Counsellor"] }, { k: "at", label: "Date & time", type: "datetime-local", required: true }, { k: "purpose", label: "Purpose", span: 2 }, { k: "status", label: "Status", type: "select", options: ["Scheduled", "Completed", "Cancelled", "No-show"] }, { k: "notes", label: "Notes", type: "textarea" }] },
  calls: { title: "Log entry", fields: [{ k: "kind", label: "Type", type: "select", options: LOG_TYPES, required: true }, { k: "caller", label: "Contact name", required: true }, { k: "phone", label: "Phone" }, { k: "regarding", label: "Purpose", required: true, span: 3 }, { k: "notes", label: "Response / notes", type: "textarea" }, { k: "follow_up", label: "Follow up on", type: "date" }, { k: "status", label: "Status", type: "select", options: ["Open", "In progress", "Resolved", "Closed"] },
    { k: "priority", label: "Complaint priority", type: "select", options: ["High", "Normal", "Low"], hint: "Only for type Complaint — sets the SLA (24 / 48 / 72 h)" }, { k: "category", label: "Complaint category", type: "select", options: ["Academics", "Transport", "Canteen", "Facilities", "Fees", "Staff conduct", "Safety", "General"] }] },
  postal: { title: "Postal entry", fields: [{ k: "direction", label: "Direction", type: "select", required: true, options: ["Inward", "Outward"] }, { k: "party", label: "Sender / recipient", required: true, span: 2 }, { k: "subject", label: "Subject", required: true, span: 2 }, { k: "mode", label: "Type", type: "select", options: ["Courier", "Speed Post", "Registered Post", "Hand delivery", "Email print"] }, { k: "tracking", label: "Tracking no." }, { k: "for_whom", label: "For / by" }, { k: "status", label: "Status", type: "select", options: ["Received", "Delivered to recipient", "Dispatched", "In transit", "Returned"] }] },
  lost: { title: "Lost & found item", fields: [{ k: "item", label: "Description", required: true, span: 2 }, { k: "place", label: "Location found" }, { k: "found_on", label: "Found on", type: "date" }, { k: "found_by", label: "Found by" }, { k: "status", label: "Status", type: "select", options: ["Unclaimed", "Returned", "Disposed"] }, { k: "claimed_by", label: "Claimed by" }] },
};
const NEW_BTN: Record<string, string> = { dashboard: "calls", calls: "calls", appts: "appts", gate: "gate", complaints: "complaints", lost: "lost", postal: "postal", pickup: "pickup" };
function slaLeft(due?: string | null) { if (!due) return "—"; const m = Math.round((new Date(due.replace(" ", "T")).getTime() - Date.now()) / 60000); const a = Math.abs(m); const t = a < 60 ? `${a}m` : a < 1440 ? `${Math.floor(a / 60)}h` : `${Math.floor(a / 1440)}d ${Math.floor((a % 1440) / 60)}h`; return m < 0 ? `${t} overdue` : `${t} left`; }

function FrontDesk() {
  const { data, loading, error, reload } = useOx<any>("/frontdesk");
  const [tab, setTab] = React.useState("dashboard"); const [form, setForm] = React.useState<any | null>(null); const [pick, setPick] = React.useState(false);
  const [gate, setGate] = React.useState(false); const [cmp, setCmp] = React.useState(false); const [ask, setAsk] = React.useState<null | { title: string; label: string; submit: string; multiline?: boolean; run: (v: string) => Promise<any> }>(null);
  const { act } = useAct(reload); const preview = usePreview(); const toast = useToast();
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis;
  const st = (kind: string, id: number, status: string, extra: any = {}) => act("st", () => ox(`/frontdesk/${kind}/${id}/status`, { status, ...extra }), `Marked ${status.toLowerCase()}`);
  const edit = (kind: string, r: any) => <Btn size="sm" kind="ghost" icon={Pencil} aria-label="Edit" onClick={() => setForm({ kind, row: r })} />;
  const cAct = (c: any, a: string, body: any = {}, msg = "Updated") => ox(`/frontdesk/complaint/${c.id}/${a}`, body).then(() => { toast(msg); reload(); });
  const newEntry = () => { const n = NEW_BTN[tab]; if (n === "gate") setGate(true); else if (n === "complaints") setCmp(true); else if (n === "pickup") setPick(true); else setForm({ kind: n, row: n === "calls" ? { kind: "Call", status: "Open" } : n === "postal" ? { direction: "Inward", status: "Received" } : n === "lost" ? { status: "Unclaimed" } : { status: "Scheduled" } }); };
  const newLabel = { dashboard: "Log entry", calls: "Log entry", appts: "New appointment", gate: "Issue gate pass", complaints: "New complaint", lost: "Log item", postal: "Log postal item", pickup: "Early pickup pass" }[tab] || "Log entry";
  const openC = data.complaints.filter((c: any) => ["open", "in progress"].includes(c.status));
  const gpPrint = (g: any) => preview({ title: `Gate pass ${g.code}`, load: () => buildDoc("gatepass", g.id) });
  return (
    <div className="space-y-4">
      <OxHeader title="Front Desk Management" subtitle="Reception — calls, enquiries, appointments, gate passes & lost-and-found" icon={ConciergeBell}
        actions={<>{tab !== "pickup" && <HBtn icon={Baby} onClick={() => setPick(true)}>Early pickup</HBtn>}<HBtn icon={Plus} solid onClick={newEntry}>{newLabel}</HBtn></>} />
      <KpiStrip items={[
        { label: "Today's logs", value: k.logs, icon: PhoneCall }, { label: "Open items", value: k.open, icon: ClipboardList, tone: k.open ? "amber" : "slate" },
        { label: "Complaints", value: k.complaints, hint: k.breached ? `${k.breached} past SLA` : "Open", icon: MessageSquareWarning, tone: k.breached ? "red" : k.complaints ? "amber" : "slate" },
        { label: "Appointments", value: k.appts_today, hint: "Today", icon: CalendarClock, tone: "violet" }, { label: "Gate passes", value: k.gate_active, hint: "Active", icon: Ticket, tone: "blue" },
      ]} />
      <OxTabs value={tab} onChange={setTab} tabs={[
        { key: "dashboard", label: "Dashboard", icon: LayoutDashboard }, { key: "calls", label: "Call & enquiry log", icon: PhoneCall, count: data.calls.length }, { key: "appts", label: "Appointments", icon: CalendarClock, count: data.appts.length },
        { key: "gate", label: "Gate passes", icon: Ticket, count: data.gatepasses.length }, { key: "complaints", label: "Complaints", icon: MessageSquareWarning, count: openC.length }, { key: "lost", label: "Lost & found", icon: PackageSearch, count: data.lost.length },
        { key: "postal", label: "Postal dispatch", icon: Mail, count: data.postal.length }, { key: "pickup", label: "Early pickup", icon: Baby, count: data.pickups.length },
      ]} />

      {tab === "dashboard" && <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Recent logs" actions={<Btn size="sm" kind="ghost" onClick={() => setTab("calls")}>View all</Btn>}>
          {data.recent.length === 0 ? <div className="py-6 text-center text-[13px] text-[#5B677E]">Nothing logged yet.</div> :
            <ul className="divide-y divide-[#EEF1F6]">{data.recent.map((r: any, i: number) => <li key={i} className="flex items-center justify-between gap-3 py-2 text-[12.5px]"><span className="min-w-0 truncate"><b className="text-[#0B1020]">{r.who}</b> <span className="text-[#5B677E]">— {String(r.kind).toLowerCase()} · {r.text}</span></span><span className="flex shrink-0 items-center gap-2"><span className="text-[11px] text-[#94A3B8]">{dmyt(r.at)}</span><Pill s={r.status} /></span></li>)}</ul>}
        </Card>
        <Card title="Open complaints" actions={<Btn size="sm" kind="ghost" onClick={() => setTab("complaints")}>Manage</Btn>}>
          {openC.length === 0 ? <div className="py-6 text-center text-[13px] text-[#5B677E]">No open complaints</div> :
            <ul className="divide-y divide-[#EEF1F6]">{openC.map((c: any) => <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-[12.5px]"><span className="min-w-0"><b className="text-[#0B1020]">{c.name}</b> <span className="text-[#5B677E]">· {c.issue}</span><div className="text-[11px] text-[#5B677E]">{c.code} · {c.assigned || "Unassigned"}</div></span><span className={cn("shrink-0 text-[11.5px] font-semibold", c.breached ? "text-red-700" : "text-[#334155]")}>{slaLeft(c.sla_due)}</span></li>)}</ul>}
          <div className="mt-3 border-t border-[#EEF1F6] pt-2 text-[11.5px] text-[#5B677E]">Gate passes active: {k.gate_active} · Lost unclaimed: {k.lost} · Post to hand over: {k.postal}</div>
        </Card>
        <Card title="Today's appointments" className="lg:col-span-2">
          {data.appts.filter((a: any) => a.at?.slice(0, 10) === new Date().toISOString().slice(0, 10)).length === 0 ? <div className="py-4 text-center text-[13px] text-[#5B677E]">No appointments today.</div> :
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{data.appts.filter((a: any) => a.at?.slice(0, 10) === new Date().toISOString().slice(0, 10)).map((a: any) => <div key={a.id} className="rounded-xl border border-[#E2E6EF] px-3 py-2 text-[12.5px]"><div className="flex items-center justify-between"><b>{hm(a.at)} · {a.name}</b><Pill s={a.status} /></div><div className="text-[#5B677E]">with {a.meet_with} — {a.purpose}</div></div>)}</div>}
        </Card>
      </div>}

      {tab === "calls" && <Card title="Call & enquiry log"><OxTable rows={data.calls} search={(r: any) => `${r.code} ${r.caller} ${r.regarding} ${r.kind}`} cols={[
        { key: "code", label: "Code", render: r => <b>{r.code}</b> }, { key: "kind", label: "Type", render: r => String(r.kind).toLowerCase() }, { key: "caller", label: "Contact", render: r => <div><b>{r.caller}</b><div className="text-[11.5px] text-[#5B677E]">{r.phone}</div></div> },
        { key: "regarding", label: "Purpose" }, { key: "at", label: "Logged", render: r => dmyt(r.at) }, { key: "status", label: "Status", render: r => <Pill s={r.status} /> },
        { key: "x", label: "Actions", render: r => <div className="flex gap-1">{["Open", "In progress"].includes(r.status) && <Btn size="sm" kind="success" icon={Check} onClick={() => st("calls", r.id, "Resolved")}>Resolve</Btn>}{r.status === "Open" && <Btn size="sm" kind="ghost" onClick={() => st("calls", r.id, "In progress")}>Start</Btn>}{edit("calls", r)}</div> },
      ]} /></Card>}

      {tab === "appts" && <Card title="Appointments"><OxTable rows={data.appts} search={(r: any) => `${r.name} ${r.meet_with} ${r.purpose}`} cols={[
        { key: "at", label: "When", render: r => <b>{dmyt(r.at)}</b> }, { key: "name", label: "Visitor", render: r => <div>{r.name}<div className="text-[11.5px] text-[#5B677E]">{r.phone}</div></div> }, { key: "meet_with", label: "Meeting with" }, { key: "purpose", label: "Purpose" },
        { key: "status", label: "Status", render: r => <Pill s={r.status} /> }, { key: "x", label: "", render: r => <div className="flex gap-1">{r.status === "Scheduled" && <><Btn size="sm" kind="success" onClick={() => st("appts", r.id, "Completed")}>Done</Btn><Btn size="sm" kind="ghost" onClick={() => st("appts", r.id, "No-show")}>No-show</Btn></>}{edit("appts", r)}</div> },
      ]} /></Card>}

      {tab === "gate" && <Card title="Gate passes" sub="For parents or students taking items or leaving through the gate — security marks the pass used" actions={<Btn size="sm" icon={Plus} onClick={() => setGate(true)}>Issue gate pass</Btn>}>
        <OxTable rows={data.gatepasses} empty="No gate passes issued yet" search={(g: any) => `${g.code} ${g.holder} ${g.purpose}`} cols={[
          { key: "code", label: "Pass code", render: g => <b>{g.code}</b> }, { key: "holder", label: "Holder", render: g => <div><b>{g.holder}</b><div className="text-[11.5px] text-[#5B677E]">{g.holder_type}</div></div> },
          { key: "purpose", label: "Purpose / items", render: g => <div>{g.purpose}{g.items && <div className="text-[11.5px] text-[#5B677E]">{g.items}</div>}</div> }, { key: "valid_until", label: "Valid until", render: g => dmyt(g.valid_until) },
          { key: "status", label: "Status", render: g => <Pill tone={g.status === "active" ? "green" : g.status === "used" ? "slate" : "red"}>{g.status}</Pill> },
          { key: "x", label: "Actions", render: g => <div className="flex gap-1">{g.status === "active" && <Btn size="sm" kind="outline" icon={Check} onClick={() => act("gu", () => ox(`/frontdesk/gatepass/${g.id}/used`, {}), "Pass marked used")}>Mark used</Btn>}<Btn size="sm" kind="outline" icon={Printer} onClick={() => gpPrint(g)}>Print pass</Btn>{g.status === "active" && <Btn size="sm" kind="ghost" icon={X} aria-label="Cancel pass" onClick={() => act("gc", () => ox(`/frontdesk/gatepass/${g.id}/cancel`, {}), "Pass cancelled")} />}</div> },
        ]} />
      </Card>}

      {tab === "complaints" && <Card title="Complaints" sub="Each complaint carries an SLA from its priority — High 24h, Normal 48h, Low 72h" actions={<Btn size="sm" icon={Plus} onClick={() => setCmp(true)}>New complaint</Btn>}>
        <OxTable rows={data.complaints} empty="No complaints" search={(c: any) => `${c.code} ${c.name} ${c.issue} ${c.category} ${c.assigned}`} cols={[
          { key: "code", label: "Code", render: c => <b>{c.code}</b> }, { key: "name", label: "Contact", render: c => <div><b>{c.name}</b><div className="text-[11.5px] text-[#5B677E]">{c.phone}</div></div> },
          { key: "issue", label: "Issue / purpose", render: c => <div className="max-w-[280px]">{c.issue}<div className="text-[11.5px] text-[#5B677E]">{c.category} · {c.priority}</div>{c.resolution && <div className="text-[11.5px] text-emerald-700">✓ {c.resolution}</div>}</div> },
          { key: "sla_due", label: "SLA due", render: c => ["open", "in progress"].includes(c.status) ? <div className={cn("text-[12px] font-semibold", c.breached ? "text-red-700" : "text-[#334155]")}>{slaLeft(c.sla_due)}<div className="text-[11px] font-normal text-[#5B677E]">{dmyt(c.sla_due)}</div></div> : <span className="text-[12px] text-[#5B677E]">{dmyt(c.resolved_at)}</span> },
          { key: "assigned", label: "Assigned", render: c => c.assigned || <span className="text-[#94A3B8]">Unassigned</span> }, { key: "status", label: "Status", render: c => <Pill s={c.status} /> },
          { key: "x", label: "Action", render: c => <div className="flex flex-wrap gap-1">
            {["open", "in progress"].includes(c.status) && <><Btn size="sm" kind="outline" onClick={() => setAsk({ title: `Assign ${c.code}`, label: "Assign to (person or office)", submit: "Assign", run: v => cAct(c, "assign", { assigned: v }, `Assigned to ${v}`) })}>Assign</Btn>
              <Btn size="sm" kind="success" onClick={() => setAsk({ title: `Resolve ${c.code}`, label: "How was it resolved?", submit: "Resolve", multiline: true, run: v => cAct(c, "resolve", { resolution: v }, "Complaint resolved") })}>Resolve</Btn></>}
            {c.status === "resolved" && <Btn size="sm" kind="ghost" onClick={() => cAct(c, "close", {}, "Closed")}>Close</Btn>}
            {["resolved", "closed"].includes(c.status) && <Btn size="sm" kind="ghost" onClick={() => cAct(c, "reopen", {}, "Reopened")}>Reopen</Btn>}
            <Btn size="sm" kind="ghost" icon={Printer} aria-label="Print acknowledgement" onClick={() => preview({ title: `Complaint ${c.code}`, load: () => buildDoc("complaint", c.id) })} /></div> },
        ]} />
      </Card>}

      {tab === "lost" && <Card title="Lost & found" actions={<Btn size="sm" icon={Plus} onClick={() => setForm({ kind: "lost", row: { status: "Unclaimed" } })}>Log item</Btn>}><OxTable rows={data.lost} search={(r: any) => `${r.item} ${r.place}`} cols={[
        { key: "code", label: "Code", render: r => <b>LF-{String(r.id).padStart(4, "0")}</b> }, { key: "item", label: "Item", render: r => <b>{r.item}</b> }, { key: "place", label: "Location" }, { key: "found_on", label: "Found on", render: r => dmy(r.found_on) }, { key: "found_by", label: "Found by" },
        { key: "status", label: "Status", render: r => <div><Pill s={r.status} />{r.claimed_by && <div className="text-[11px] text-[#5B677E]">{r.claimed_by}</div>}</div> },
        { key: "x", label: "", render: r => <div className="flex gap-1">{r.status === "Unclaimed" && <Btn size="sm" kind="success" onClick={() => setAsk({ title: `Return "${r.item}"`, label: "Claimed by (name, class)", submit: "Return to owner", run: v => ox(`/frontdesk/lost/${r.id}/status`, { status: "Returned", claimed_by: v }).then(() => { toast("Returned to owner"); reload(); }) })}>Return to owner</Btn>}{edit("lost", r)}</div> },
      ]} /></Card>}

      {tab === "postal" && <Card title="Postal dispatch" actions={<Btn size="sm" icon={Plus} onClick={() => setForm({ kind: "postal", row: { direction: "Inward", status: "Received" } })}>Log postal item</Btn>}><OxTable rows={data.postal} search={(r: any) => `${r.ref_no} ${r.party} ${r.subject} ${r.tracking}`} cols={[
        { key: "at", label: "Date", render: r => dmy(r.at) }, { key: "ref_no", label: "Ref", render: r => <b>{r.ref_no}</b> }, { key: "mode", label: "Type" }, { key: "direction", label: "Direction", render: r => <Pill tone={r.direction === "Inward" ? "blue" : "violet"}>{r.direction === "Inward" ? "incoming" : "outgoing"}</Pill> },
        { key: "party", label: "Sender / recipient", render: r => <div>{r.party}<div className="text-[11.5px] text-[#5B677E]">{r.subject}{r.for_whom ? ` · for ${r.for_whom}` : ""}</div></div> }, { key: "tracking", label: "Tracking no." }, { key: "status", label: "Status", render: r => <Pill s={r.status} /> },
        { key: "x", label: "", render: r => <div className="flex gap-1">{r.status === "Received" && <Btn size="sm" kind="success" onClick={() => st("postal", r.id, "Delivered to recipient")}>Handed over</Btn>}{edit("postal", r)}</div> },
      ]} /></Card>}

      {tab === "pickup" && <Card title="Early pickup register" sub="Students leaving before dismissal — each has a printed pass for the gate" actions={<Btn size="sm" icon={Plus} onClick={() => setPick(true)}>Early pickup pass</Btn>}><OxTable rows={data.pickups} search={(r: any) => `${r.name} ${r.picked_by}`} cols={[
        { key: "pass_no", label: "Pass", render: r => <b>{r.pass_no}</b> }, { key: "name", label: "Student", render: r => <div>{r.name}<div className="text-[11.5px] text-[#5B677E]">{r.adm} · {r.class}</div></div> },
        { key: "picked_by", label: "Collected by", render: r => <div>{r.picked_by}<div className="text-[11.5px] text-[#5B677E]">{r.relation} · {r.phone}</div></div> }, { key: "reason", label: "Reason" }, { key: "out_at", label: "Released", render: r => dmyt(r.out_at) }, { key: "approved_by", label: "Approved by" },
        { key: "x", label: "", render: r => <Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Early pickup ${r.pass_no}`, load: () => buildDoc("pickup", r.id) })}>Pass</Btn> },
      ]} /></Card>}

      <FormModal open={!!form} onClose={() => setForm(null)} eyebrow="Front desk" title={`${form?.row?.id ? "Edit" : "New"} ${FD[form?.kind || "appts"].title.toLowerCase()}`} fields={FD[form?.kind || "appts"].fields} initial={form?.row}
        onSubmit={async v => { const r = await (form.row?.id ? ox(`/rec/${form.kind}/${form.row.id}`, v, "PUT") : ox(`/rec/${form.kind}`, v)); if (r?.complaint) toast(`Complaint ${r.complaint.code} opened with an SLA`); reload(); }} />
      <FormModal open={gate} onClose={() => setGate(false)} eyebrow="Front desk" title="Issue gate pass" submitLabel="Issue & print" initial={{ holder_type: "Parent", valid_until: nowLocal(4) }} fields={[
        { k: "holder_type", label: "Pass for", type: "select", options: ["Parent", "Student", "Staff", "Vendor", "Visitor"], required: true }, { k: "student_id", label: "Student (if a student pass)", type: "student", span: 2 },
        { k: "holder", label: "Holder name", hint: "Filled from the student if left blank", span: 2 }, { k: "valid_until", label: "Valid until", type: "datetime-local", required: true },
        { k: "purpose", label: "Purpose", required: true, span: 2 }, { k: "items", label: "Items carried" },
      ]} onSubmit={async v => { const r = await ox("/frontdesk/gatepass", v); toast(`Gate pass ${r.code} issued`); reload(); setTab("gate"); preview({ title: `Gate pass ${r.code}`, load: () => buildDoc("gatepass", r.id) }); }} />
      <FormModal open={cmp} onClose={() => setCmp(false)} eyebrow="Front desk" title="New complaint" submitLabel="Register complaint" initial={{ priority: "Normal", category: "General" }} fields={[
        { k: "name", label: "Complainant", required: true }, { k: "phone", label: "Phone" }, { k: "category", label: "Category", type: "select", options: ["Academics", "Transport", "Canteen", "Facilities", "Fees", "Staff conduct", "Safety", "General"] },
        { k: "issue", label: "Complaint", type: "textarea", required: true }, { k: "priority", label: "Priority", type: "select", options: ["High", "Normal", "Low"], hint: "SLA: High 24h · Normal 48h · Low 72h" }, { k: "assigned", label: "Assign to" },
      ]} onSubmit={async v => { const r = await ox("/frontdesk/complaint", v); toast(`Complaint ${r.code} registered`); reload(); setTab("complaints"); }} />
      <FormModal open={pick} onClose={() => setPick(false)} eyebrow="Front desk" title="Early pickup pass" submitLabel="Release & print pass" fields={[
        { k: "student_id", label: "Student", type: "student", required: true, span: 3 }, { k: "picked_by", label: "Collected by", required: true }, { k: "relation", label: "Relation", type: "select", options: ["Father", "Mother", "Guardian", "Grandparent", "Sibling (adult)", "Authorised driver"] }, { k: "phone", label: "Phone" },
        { k: "reason", label: "Reason", required: true, span: 2 }, { k: "approved_by", label: "Approved by" },
      ]} note={<div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900">Check the collector's ID against the guardian list on the student profile before releasing.</div>}
        onSubmit={async v => { const r = await ox("/frontdesk/pickup", v); toast(`${r.pass_no} issued`); reload(); preview({ title: `Early pickup ${r.pass_no}`, load: () => buildDoc("pickup", r.id) }); }} />
      {ask && <TextAsk open title={ask.title} label={ask.label} submit={ask.submit} multiline={ask.multiline} onClose={() => setAsk(null)} onSubmit={ask.run} />}
    </div>
  );
}
