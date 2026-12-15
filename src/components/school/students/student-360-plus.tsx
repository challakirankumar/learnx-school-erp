"use client";
import { CUR, NLOC, DLOC } from "@/lib/school/locale";
// Student 360+ — everything about one student, organised in tabs:
// Pulse & early warnings, a day in the life, section / house moves, payment
// history with invoice & receipt previews, report cards with preview, a clean
// weekly timetable, extra tuitions, canteen wallet and canteen / store
// purchases, health and infirmary visits, transport (route, stop, driver),
// hostel and library.
import * as React from "react";
import { Activity, AlertTriangle, ArrowRight, BedDouble, BookOpen, Bus, CalendarClock, CheckCircle2, Coffee, Eye, HeartPulse, Home, Info, Library, Plus, Printer, Receipt, Save, ShoppingBag, Sparkles, Trash2, Users, Wallet, XCircle, Clock, GraduationCap, Shuffle, Pencil, Phone } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { Panel, Button, Modal, Field, inputCls, EmptyState, KpiCard, StatusChip, Banner, useApi, LoadingSkeleton } from "../shared";
import { DocPreview, DocPage, DocLetterhead, DocSignatures, amountInWords } from "../doc-preview";
import { api, INR } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";

type Any = Record<string, any>;
const fmtD = (d?: string | null) => (d ? new Date(d.replace(" ", "T")).toLocaleDateString(DLOC(), { day: "numeric", month: "short", year: "numeric" }) : "—");
const fmtDT = (d?: string | null) => (d ? new Date(d.replace(" ", "T")).toLocaleString(NLOC(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

/* ================= Pulse + early warnings ================= */
export function PulsePanel({ p }: { p: Any }) {
  const s = p?.score;
  const tone = s == null ? "#94A3B8" : s >= 80 ? "#18A957" : s >= 60 ? "#3048B8" : s >= 45 ? "#D78D2E" : "#D65E6A";
  const R = 42, C = 2 * Math.PI * R, off = C - ((s ?? 0) / 100) * C;
  const FlagIcon = { danger: XCircle, warn: AlertTriangle, info: Info } as Any;
  return (
    <Panel title="Student Pulse" subtitle="Attendance, academics, behaviour, wellbeing and fees in one index — with what needs attention">
      <div className="grid gap-4 md:grid-cols-[180px_1fr_1.2fr]">
        <div className="flex flex-col items-center justify-center">
          <svg viewBox="0 0 100 100" className="h-[120px] w-[120px]" role="img" aria-label={`Pulse ${s ?? "not available"}`}>
            <circle cx="50" cy="50" r={R} stroke="#E8ECF5" strokeWidth="9" fill="none" />
            <circle cx="50" cy="50" r={R} stroke={tone} strokeWidth="9" fill="none" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={off} transform="rotate(-90 50 50)" />
            <text x="50" y="49" textAnchor="middle" className="fill-[#172B55]" style={{ fontSize: 24, fontWeight: 700 }}>{s ?? "—"}</text>
            <text x="50" y="64" textAnchor="middle" className="fill-slate-400" style={{ fontSize: 8.5 }}>out of 100</text>
          </svg>
          <div className="mt-1 text-[11.5px] font-semibold" style={{ color: tone }}>{s == null ? "Not enough data" : s >= 80 ? "Thriving" : s >= 60 ? "On track" : s >= 45 ? "Watch" : "Needs support"}</div>
        </div>
        <div className="space-y-2">
          {(p?.parts || []).map((x: Any) => (
            <div key={x.k}>
              <div className="flex justify-between text-[11.5px]"><span className="font-semibold text-lx-navy">{x.k}</span><span className="text-slate-500">{Math.round(x.v)} · weight {x.w}</span></div>
              <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${Math.max(3, Math.min(100, x.v))}%`, background: x.v >= 75 ? "#18A957" : x.v >= 55 ? "#3048B8" : "#D78D2E" }} /></div>
            </div>
          ))}
          {p?.trend != null && <div className="pt-1 text-[11.5px] text-slate-500">Last exam vs previous: <b className={p.trend >= 0 ? "text-emerald-700" : "text-red-600"}>{p.trend >= 0 ? "+" : ""}{p.trend} pts</b></div>}
        </div>
        <div>
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Early-warning signals</div>
          {p?.flags?.length ? (
            <ul className="space-y-1.5">
              {p.flags.map((f: Any, i: number) => { const I = FlagIcon[f.tone] || Info; return (
                <li key={i} className={cn("flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[12px]", f.tone === "danger" ? "border-red-200 bg-red-50" : f.tone === "warn" ? "border-amber-200 bg-amber-50" : "border-blue-200 bg-blue-50")}>
                  <I className={cn("mt-0.5 h-4 w-4 shrink-0", f.tone === "danger" ? "text-red-600" : f.tone === "warn" ? "text-amber-600" : "text-blue-600")} />
                  <span><b className="text-lx-navy">{f.title}</b><span className="block text-[11px] text-lx-ink">{f.hint}</span></span>
                </li>); })}
            </ul>
          ) : <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800"><CheckCircle2 className="h-4 w-4" /> No warning signs right now.</div>}
        </div>
      </div>
    </Panel>
  );
}

/* ================= A day in the life ================= */
const DAY_ICON: Record<string, any> = { bus: Bus, class: BookOpen, canteen: Coffee, tuition: GraduationCap, activity: Sparkles };
export function DayInLife({ x }: { x: Any }) {
  const items: Any[] = x?.day || [];
  return (
    <Panel title={`A day in the life · ${x?.timetable?.today || "today"}`} subtitle="Bus, classes, canteen, tuitions and activities in time order">
      {items.length ? (
        <ol className="relative ml-2 border-l-2 border-dashed border-[#C8D2EA] pl-4">
          {items.map((it, i) => { const I = DAY_ICON[it.kind] || Clock; return (
            <li key={i} className="relative mb-2.5 last:mb-0">
              <span className="absolute -left-[27px] flex h-5 w-5 items-center justify-center rounded-full bg-white ring-2 ring-[#C8D2EA]"><I className="h-3 w-3 text-lx-primary" /></span>
              <div className="flex items-baseline gap-2"><span className="w-12 shrink-0 text-[11.5px] font-bold tabular-nums text-lx-primary">{it.time || "—"}</span><span className="text-[12.5px] font-semibold text-lx-navy">{it.title}</span></div>
              {it.detail && <div className="ml-14 text-[11px] text-slate-500">{it.detail}</div>}
            </li>); })}
        </ol>
      ) : <EmptyState title="No schedule for today" icon={CalendarClock} />}
    </Panel>
  );
}

/* ================= Placement (section + house) ================= */
export function PlacementPanel({ st, x, onChangeSection, onChangeHouse }: { st: Any; x: Any; onChangeSection: () => void; onChangeHouse: () => void }) {
  const hist: Any[] = x?.placement_history || [];
  const label = x?.group_label || "House";
  return (
    <Panel title="Class placement" subtitle={`Section and ${label.toLowerCase()} — every move is recorded`}
      actions={<div className="flex gap-1.5"><Button size="sm" variant="outline" icon={Shuffle} onClick={onChangeSection}>Change section</Button><Button size="sm" variant="outline" icon={Home} onClick={onChangeHouse}>Change {label.toLowerCase()}</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2"><div className="text-[10.5px] font-semibold uppercase text-slate-400">Grade & section</div><div className="text-[16px] font-bold text-lx-navy">{st.grade} · {st.section}</div><div className="text-[11px] text-slate-500">Roll {st.roll_no ?? "—"} · class teacher {st.class_teacher || "—"}</div></div>
        <div className="rounded-xl border px-3 py-2" style={{ borderColor: (st.house_color || "#CBD5E1") + "88", background: (st.house_color || "#CBD5E1") + "14" }}>
          <div className="text-[10.5px] font-semibold uppercase text-slate-400">{label}</div>
          <div className="flex items-center gap-2 text-[16px] font-bold text-lx-navy"><span className="h-3 w-3 rounded-full" style={{ background: st.house_color || "#CBD5E1" }} />{st.house || "Not assigned"}</div>
        </div>
        <div className="rounded-xl border border-lx-border px-3 py-2"><div className="text-[10.5px] font-semibold uppercase text-slate-400">Siblings in school</div>
          <div className="text-[12px] text-lx-navy">{x?.siblings?.length ? x.siblings.map((s: Any) => `${s.name} (${s.grade} ${s.section})`).join(", ") : "None linked"}</div></div>
      </div>
      {hist.length > 0 && (
        <ul className="mt-3 space-y-1">
          {hist.map((h: Any) => (
            <li key={h.id} className="flex flex-wrap items-center gap-2 text-[11.5px] text-lx-ink">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500">{h.kind}</span>
              <span>{h.from_label}</span><ArrowRight className="h-3 w-3 text-slate-400" /><b className="text-lx-navy">{h.to_label}</b>
              <span className="text-slate-400">· {h.reason} · {h.by_name} · {fmtD(h.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function ChangeSectionDialog({ open, onClose, id, name, onDone }: { open: boolean; onClose: () => void; id: number; name: string; onDone: () => void }) {
  const q = useApi<Any>(open ? `/api/students/${id}/placement` : null, [open, id]);
  const [to, setTo] = React.useState<number | null>(null);
  const [reason, setReason] = React.useState("");
  const [roll, setRoll] = React.useState("next");
  const [over, setOver] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setTo(null); setReason(""); setErr(""); setOver(false); } }, [open]);
  const d = q.data;
  const target = d?.sections?.find((s: Any) => s.id === to);
  const full = target && target.capacity != null && target.strength >= target.capacity;
  const save = async () => {
    setErr(""); setBusy(true);
    try { await api(`/api/students/${id}/section`, { method: "POST", body: JSON.stringify({ section_id: to, reason, roll, allow_over_capacity: over }) }); onDone(); onClose(); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title={`Change section — ${name}`} eyebrow={d ? `${d.student.grade} · student avg ${d.student.percent ?? "—"}%` : "Placement"} wide
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Shuffle} onClick={save} disabled={busy || !to || reason.trim().length < 5 || (full && !over)}>{busy ? "Moving…" : `Move to Section ${target?.name || "…"}`}</Button></>}>
      {!d ? <LoadingSkeleton rows={3} /> : (
        <>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {d.sections.map((s: Any) => {
              const cur = s.id === d.student.section_id, sFull = s.capacity != null && s.strength >= s.capacity;
              return (
                <button key={s.id} type="button" disabled={cur} onClick={() => setTo(s.id)} aria-pressed={to === s.id} aria-label={`Section ${s.name}`}
                  className={cn("rounded-xl border p-3 text-left", cur ? "border-dashed border-slate-300 bg-slate-50" : to === s.id ? "border-lx-primary bg-lx-selected/50 ring-2 ring-lx-primary/25" : "border-lx-border bg-white hover:border-[#B9C8EA]")}>
                  <div className="flex items-baseline justify-between"><span className="text-[15px] font-bold text-lx-navy">Section {s.name}</span>{cur ? <span className="text-[10.5px] font-bold text-slate-500">Current</span> : sFull ? <span className="text-[10.5px] font-bold text-red-600">Full</span> : null}</div>
                  {s.label && <div className="text-[11px] text-lx-ink">{s.label}</div>}
                  <div className="mt-1 text-[11px] text-slate-500">{s.strength}{s.capacity ? `/${s.capacity}` : ""} students · {s.boys}B / {s.girls}G{s.avg_percent != null ? ` · avg ${s.avg_percent}%` : ""}</div>
                  <div className="text-[10.5px] text-slate-400">Class teacher {s.class_teacher || "—"}</div>
                </button>
              );
            })}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Reason for the change" required hint="Kept on the student's record and timeline."><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Second-language change, parent request, academic support" /></Field>
            <Field label="Roll number"><select className={inputCls} value={roll} onChange={e => setRoll(e.target.value)}><option value="next">Next roll number in the new section</option><option value="keep">Keep current roll number</option></select></Field>
          </div>
          {full && <label className="mt-2 flex items-center gap-2 text-[12px] text-amber-800"><input type="checkbox" checked={over} onChange={e => setOver(e.target.checked)} /> Section {target.name} is full — place anyway (over capacity)</label>}
          {err && <div className="mt-2"><Banner tone="danger">{err}</Banner></div>}
        </>
      )}
    </Modal>
  );
}

export function ChangeHouseDialog({ open, onClose, id, name, onDone }: { open: boolean; onClose: () => void; id: number; name: string; onDone: () => void }) {
  const q = useApi<Any>(open ? `/api/students/${id}/placement` : null, [open, id]);
  const [to, setTo] = React.useState<number | null>(null);
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  const [manage, setManage] = React.useState(false);
  React.useEffect(() => { if (open) { setTo(null); setReason(""); setErr(""); } }, [open]);
  const d = q.data, label = d?.label || "House";
  const save = async () => {
    setErr("");
    try { await api(`/api/students/${id}/house`, { method: "POST", body: JSON.stringify({ house_id: to, reason }) }); onDone(); onClose(); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <>
      <Modal open={open && !manage} onClose={onClose} title={`Change ${label.toLowerCase()} — ${name}`} eyebrow={`${label}s are named by your school`}
        footer={<><Button variant="ghost" icon={Pencil} onClick={() => setManage(true)}>Manage {label.toLowerCase()}s</Button><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Home} onClick={save} disabled={!to}>Save</Button></>}>
        {!d ? <LoadingSkeleton rows={2} /> : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {d.houses.map((h: Any) => {
                const cur = h.id === d.student.house_id;
                return (
                  <button key={h.id} type="button" disabled={cur} onClick={() => setTo(h.id)} aria-pressed={to === h.id} aria-label={h.name}
                    className={cn("flex items-center gap-3 rounded-xl border p-3 text-left", to === h.id ? "ring-2" : "", cur ? "opacity-60" : "")}
                    style={{ borderColor: h.color + "77", background: h.color + (to === h.id ? "26" : "10") }}>
                    <span className="h-8 w-8 shrink-0 rounded-full" style={{ background: h.color }} />
                    <span><b className="block text-[13.5px] text-lx-navy">{h.name}{cur ? " (current)" : ""}</b><span className="text-[11px] text-slate-500">{h.students} students · {h.in_grade} in this grade{h.motto ? ` · “${h.motto}”` : ""}</span></span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3"><Field label="Reason (optional)"><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Same house as sibling" /></Field></div>
            {err && <div className="mt-2"><Banner tone="danger">{err}</Banner></div>}
          </>
        )}
      </Modal>
      <ManageHousesDialog open={open && manage} onClose={() => { setManage(false); q.reload(); }} />
    </>
  );
}

export function ManageHousesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const q = useApi<Any>(open ? "/api/houses" : null, [open]);
  const [nu, setNu] = React.useState({ name: "", color: "#18A957", motto: "" });
  const [label, setLabel] = React.useState("");
  const [err, setErr] = React.useState("");
  React.useEffect(() => { if (q.data) setLabel(q.data.label); }, [q.data]);
  const call = async (fn: () => Promise<any>) => { setErr(""); try { await fn(); q.reload(); } catch (e: any) { setErr(e.message); } };
  return (
    <Modal open={open} onClose={onClose} title="Houses & groups" eyebrow="Your school's own names and colours" wide footer={<Button onClick={onClose}>Done</Button>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-1 flex flex-wrap items-end gap-2">
        <Field label="What does your school call them?"><input className={inputCls} value={label} onChange={e => setLabel(e.target.value)} placeholder="House" /></Field>
        <Button size="sm" variant="outline" onClick={() => call(() => api("/api/houses/label", { method: "PUT", body: JSON.stringify({ label }) }))}>Save name</Button>
      </div>
      <div className="mt-3 space-y-2">
        {(q.data?.houses || []).map((h: Any) => <HouseRow key={h.id} h={h} onSaved={() => q.reload()} onError={setErr} />)}
      </div>
      <div className="mt-4 rounded-xl border border-dashed border-lx-border p-3">
        <div className="mb-2 text-[12px] font-bold text-lx-navy">Add a {label?.toLowerCase() || "house"}</div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Name"><input className={inputCls} value={nu.name} onChange={e => setNu({ ...nu, name: e.target.value })} placeholder="e.g. Green House" /></Field>
          <Field label="Colour"><input type="color" className="h-9 w-14 rounded border border-lx-border" value={nu.color} onChange={e => setNu({ ...nu, color: e.target.value })} /></Field>
          <Field label="Motto"><input className={inputCls} value={nu.motto} onChange={e => setNu({ ...nu, motto: e.target.value })} /></Field>
          <Button size="sm" icon={Plus} disabled={!nu.name.trim()} onClick={() => call(async () => { await api("/api/houses", { method: "POST", body: JSON.stringify(nu) }); setNu({ name: "", color: "#3048B8", motto: "" }); })}>Add</Button>
        </div>
      </div>
    </Modal>
  );
}
function HouseRow({ h, onSaved, onError }: { h: Any; onSaved: () => void; onError: (e: string) => void }) {
  const [f, setF] = React.useState({ name: h.name, color: h.color, motto: h.motto || "", captain: h.captain || "" });
  const act = async (fn: () => Promise<any>) => { try { await fn(); onSaved(); } catch (e: any) { onError(e.message); } };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-lx-border px-3 py-2">
      <input type="color" aria-label={`${h.name} colour`} className="h-8 w-10 rounded border border-lx-border" value={f.color} onChange={e => setF({ ...f, color: e.target.value })} />
      <input aria-label={`${h.name} name`} className="h-8 w-36 rounded-md border border-lx-border px-2 text-[12.5px] font-semibold" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
      <input aria-label={`${h.name} motto`} className="h-8 w-44 rounded-md border border-lx-border px-2 text-[12px]" value={f.motto} onChange={e => setF({ ...f, motto: e.target.value })} placeholder="Motto" />
      <input aria-label={`${h.name} captain`} className="h-8 w-36 rounded-md border border-lx-border px-2 text-[12px]" value={f.captain} onChange={e => setF({ ...f, captain: e.target.value })} placeholder="Captain" />
      <span className="text-[11px] text-slate-500">{h.students} students · {h.points} pts</span>
      <div className="ml-auto flex gap-1">
        <Button size="sm" variant="soft" icon={Save} onClick={() => act(() => api(`/api/houses/${h.id}`, { method: "PUT", body: JSON.stringify(f) }))}>Save</Button>
        <Button size="sm" variant="dangerOutline" icon={Trash2} onClick={() => act(() => api(`/api/houses/${h.id}`, { method: "DELETE" }))} aria-label={`Archive ${h.name}`}>Archive</Button>
      </div>
    </div>
  );
}

/* ================= Fees & payments with invoice preview ================= */
export function FeesPanel({ x, st }: { x: Any; st: Any }) {
  const [inv, setInv] = React.useState<Any | null>(null);
  const [rcpt, setRcpt] = React.useState<Any | null>(null);
  const f = x?.fees || {};
  const t = f.totals || { billed: 0, paid: 0, due: 0 };
  const pct = t.billed ? Math.round((t.paid / t.billed) * 100) : 0;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <KpiCard label="Billed" value={INR(t.billed)} icon={Receipt} />
        <KpiCard label="Paid" value={INR(t.paid)} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" context={`${pct}% of the year`} />
        <KpiCard label="Outstanding" value={INR(t.due)} icon={IndianRupee} tone="bg-amber-50 text-lx-attention" context={f.overdue ? `${f.overdue} overdue invoice(s)` : "Nothing overdue"} />
        <KpiCard label="Wallet balance" value={x?.wallet ? INR(x.wallet.balance) : "—"} icon={Wallet} tone="bg-violet-50 text-lx-ai" context="Canteen & store" />
      </div>
      <Panel title="Invoices" subtitle="Tap an invoice to preview or print it">
        {f.invoices?.length ? (
          <div className="overflow-x-auto lx-scroll"><table className="w-full min-w-[680px] text-[12.5px]">
            <thead><tr className="border-b border-lx-border text-left text-[10.5px] uppercase tracking-wide text-slate-400"><th className="py-2">Invoice</th><th>Term</th><th>Issued</th><th>Due</th><th className="text-right">Amount</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Status</th><th /></tr></thead>
            <tbody>{f.invoices.map((i: Any) => (
              <tr key={i.id} className="border-b border-lx-border/60">
                <td className="py-2 font-semibold text-lx-navy">{i.invoice_no}</td><td>{i.term || "—"}</td><td>{fmtD(i.issue_date)}</td><td>{fmtD(i.due_date)}</td>
                <td className="text-right tabular-nums">{INR(i.net_amount)}</td><td className="text-right tabular-nums text-emerald-700">{INR(i.paid_amount)}</td>
                <td className={cn("text-right tabular-nums font-semibold", i.balance > 0 ? "text-amber-700" : "text-slate-400")}>{INR(i.balance)}</td>
                <td><StatusChip status={i.status} /></td>
                <td className="text-right"><Button size="sm" variant="ghost" icon={Eye} onClick={() => setInv(i)}>Preview</Button></td>
              </tr>))}</tbody>
          </table></div>
        ) : <EmptyState title="No invoices yet" icon={Receipt} />}
      </Panel>
      <Panel title="Payment history" subtitle="Every receipt, mode and reference">
        {f.payments?.length ? (
          <div className="space-y-2">
            {f.payments.map((p: Any) => (
              <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-lx-border px-3 py-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50"><IndianRupee className="h-4 w-4 text-emerald-600" /></span>
                <div className="min-w-0 flex-1"><div className="text-[12.5px] font-semibold text-lx-navy">{INR(p.amount)} · {p.mode}</div>
                  <div className="text-[11px] text-slate-500">{p.receipt_no} · against {p.invoice_no || "—"} · {fmtDT(p.paid_at)}{p.collected_by_name ? ` · by ${p.collected_by_name}` : ""}{p.gateway_txn_id ? ` · ref ${p.gateway_txn_id}` : ""}</div></div>
                <StatusChip status={p.status} />
                <Button size="sm" variant="ghost" icon={Printer} onClick={() => setRcpt(p)}>Receipt</Button>
              </div>
            ))}
          </div>
        ) : <EmptyState title="No payments recorded" icon={IndianRupee} />}
      </Panel>
      {inv && <DocPreview open onClose={() => setInv(null)} title={`Invoice ${inv.invoice_no}`} meta={[inv.term || "", inv.status]} pages={[
        <DocPage key="i">
          <DocLetterhead docTitle="Fee Invoice" docMeta={[inv.invoice_no, `Issued ${fmtD(inv.issue_date)}`]} />
          <div className="mt-5 grid grid-cols-2 gap-4 text-[12px] text-[#172B55]">
            <div><div className="text-[10px] font-bold uppercase text-slate-400">Billed to</div><b>{st.guardian || "Parent"}</b><div>for {st.name} · {st.admission_no}</div><div>{st.grade} · Section {st.section}</div></div>
            <div className="text-right"><div className="text-[10px] font-bold uppercase text-slate-400">Due date</div><b>{fmtD(inv.due_date)}</b><div>{inv.structure || ""}</div></div>
          </div>
          <table className="mt-5 w-full border-collapse text-[12px]">
            <thead><tr className="bg-[#EEF1F8] text-left"><th className="border border-slate-200 px-2 py-1.5">Fee head</th><th className="border border-slate-200 px-2 py-1.5 text-right">Amount</th></tr></thead>
            <tbody>
              {(inv.lines?.length ? inv.lines : [{ head: `${inv.term || "Term"} fees`, amount: inv.net_amount }]).map((l: Any, i: number) => (
                <tr key={i}><td className="border border-slate-200 px-2 py-1.5">{l.head}</td><td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{INR(l.amount)}</td></tr>))}
              <tr className="font-bold"><td className="border border-slate-200 px-2 py-1.5 text-right">Net payable</td><td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{INR(inv.net_amount)}</td></tr>
              <tr><td className="border border-slate-200 px-2 py-1.5 text-right">Paid</td><td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{INR(inv.paid_amount)}</td></tr>
              <tr className="font-bold"><td className="border border-slate-200 px-2 py-1.5 text-right">Balance due</td><td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{INR(inv.balance)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-[11px] italic text-slate-500">{amountInWords(inv.net_amount)} only</p>
          {inv.payments?.length > 0 && <div className="mt-4 text-[11.5px]"><b>Payments received:</b> {inv.payments.map((p: Any) => `${p.receipt_no} · ${INR(p.amount)} · ${p.mode} · ${fmtD(p.paid_at)}`).join("; ")}</div>}
          <div className="mt-10"><DocSignatures slots={[{ label: "Accounts Office" }, { label: "Authorised signatory" }]} /></div>
        </DocPage>]} />}
      {rcpt && <DocPreview open onClose={() => setRcpt(null)} title={`Receipt ${rcpt.receipt_no}`} meta={[rcpt.mode]} pages={[
        <DocPage key="r">
          <DocLetterhead docTitle="Fee Receipt" docMeta={[rcpt.receipt_no, fmtD(rcpt.paid_at)]} />
          <div className="mt-6 space-y-2 text-[12.5px] text-[#172B55]">
            <p>Received with thanks from <b>{st.guardian || "Parent"}</b> the sum of <b>{INR(rcpt.amount)}</b> ({amountInWords(rcpt.amount)} only) towards the fees of <b>{st.name}</b> ({st.admission_no}, {st.grade} · {st.section}).</p>
            <p>Invoice {rcpt.invoice_no || "—"} · Mode {rcpt.mode}{rcpt.gateway_txn_id ? ` · Reference ${rcpt.gateway_txn_id}` : ""} · Status {rcpt.status}</p>
          </div>
          <div className="mt-12"><DocSignatures slots={[{ label: "Cashier" }, { label: "Accounts Office" }]} /></div>
        </DocPage>]} />}
    </div>
  );
}

/* ================= Report cards ================= */
export function ReportCardsPanel({ x, st }: { x: Any; st: Any }) {
  const [rc, setRc] = React.useState<Any | null>(null);
  const cards: Any[] = x?.report_cards || [];
  return (
    <Panel title="Report cards" subtitle="Preview and print each published report card">
      {cards.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {cards.map(c => (
            <div key={c.id} className="rounded-xl border border-lx-border p-3">
              <div className="flex items-start justify-between gap-2">
                <div><div className="text-[13px] font-bold text-lx-navy">{c.exam || c.term}</div><div className="text-[11px] text-slate-400">{c.term} · {fmtD(c.exam_date)}</div></div>
                <div className="text-right"><div className="text-[20px] font-bold text-lx-navy">{c.percent ?? "—"}%</div><div className="text-[11px] text-slate-500">Grade {c.grade || "—"}{c.rank ? ` · rank ${c.rank}/${c.class_size || "—"}` : ""}</div></div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">{c.subjects.slice(0, 8).map((s: Any) => <span key={s.subject} className="rounded-md bg-slate-50 px-1.5 py-0.5 text-[10.5px] text-lx-ink">{s.subject} <b>{Math.round((s.score / s.max_score) * 100)}</b></span>)}</div>
              <div className="mt-2 flex justify-end"><Button size="sm" variant="outline" icon={Eye} onClick={() => setRc(c)}>Preview report card</Button></div>
            </div>
          ))}
        </div>
      ) : <EmptyState title="No report cards yet" description="They appear once results are published." icon={BookOpen} />}
      {rc && <DocPreview open onClose={() => setRc(null)} title={`Report card · ${rc.exam || rc.term}`} meta={[st.grade, st.section]} pages={[
        <DocPage key="rc">
          <DocLetterhead docTitle="Report Card" docMeta={[rc.exam || rc.term, "2026-27"]} />
          <div className="mt-4 grid grid-cols-3 gap-2 text-[12px] text-[#172B55]">
            <div><span className="text-slate-400">Student</span><div className="font-bold">{st.name}</div></div>
            <div><span className="text-slate-400">Class</span><div className="font-bold">{st.grade} · {st.section} · Roll {st.roll_no ?? "—"}</div></div>
            <div><span className="text-slate-400">Admission no.</span><div className="font-bold">{st.admission_no}</div></div>
          </div>
          <table className="mt-4 w-full border-collapse text-[12px]">
            <thead><tr className="bg-[#EEF1F8] text-left"><th className="border border-slate-200 px-2 py-1.5">Subject</th><th className="border border-slate-200 px-2 py-1.5 text-right">Marks</th><th className="border border-slate-200 px-2 py-1.5 text-right">Max</th><th className="border border-slate-200 px-2 py-1.5 text-right">%</th><th className="border border-slate-200 px-2 py-1.5">Grade</th></tr></thead>
            <tbody>{rc.subjects.map((s: Any) => (
              <tr key={s.subject}><td className="border border-slate-200 px-2 py-1.5">{s.subject}</td><td className="border border-slate-200 px-2 py-1.5 text-right">{s.score}</td><td className="border border-slate-200 px-2 py-1.5 text-right">{s.max_score}</td><td className="border border-slate-200 px-2 py-1.5 text-right">{Math.round((s.score / s.max_score) * 100)}</td><td className="border border-slate-200 px-2 py-1.5">{s.grade || "—"}</td></tr>))}
              <tr className="font-bold"><td className="border border-slate-200 px-2 py-1.5">Overall</td><td className="border border-slate-200 px-2 py-1.5 text-right">{rc.total ?? "—"}</td><td className="border border-slate-200 px-2 py-1.5" /><td className="border border-slate-200 px-2 py-1.5 text-right">{rc.percent ?? "—"}</td><td className="border border-slate-200 px-2 py-1.5">{rc.grade || "—"}</td></tr>
            </tbody>
          </table>
          {rc.rank && <p className="mt-2 text-[12px]">Class rank <b>{rc.rank}</b> of {rc.class_size || "—"}</p>}
          <div className="mt-12"><DocSignatures slots={[{ label: "Class Teacher" }, { label: "Principal" }, { label: "Parent" }]} /></div>
        </DocPage>]} />}
    </Panel>
  );
}

/* ================= Timetable (aligned grid) + tuitions ================= */
const SUBJECT_TONES = ["#EEF2FF", "#ECFDF5", "#FEF3C7", "#FCE7F3", "#E0F2FE", "#F3E8FF", "#FFEDD5", "#F1F5F9"];
export function TimetableGrid({ x }: { x: Any }) {
  const tt = x?.timetable;
  if (!tt?.slots?.length) return <Panel title="Weekly timetable"><EmptyState title="No timetable published for this section" icon={CalendarClock} /></Panel>;
  const subjects = [...new Set(tt.slots.map((s: Any) => s.subject))] as string[];
  const tone = (sub: string) => SUBJECT_TONES[subjects.indexOf(sub) % SUBJECT_TONES.length];
  const cell = (d: string, p: number) => tt.slots.find((s: Any) => s.day === d && s.period === p);
  return (
    <Panel title="Weekly timetable" subtitle={`Section timetable · today is ${tt.today}`}>
      <div className="overflow-x-auto lx-scroll">
        <table className="w-full min-w-[760px] table-fixed border-separate border-spacing-1 text-[11.5px]">
          <thead><tr>
            <th className="w-[92px] rounded-lg bg-[#1B2B6E] px-2 py-2 text-left text-[11px] font-semibold text-white">Period</th>
            {tt.days.map((d: string) => <th key={d} className={cn("rounded-lg px-2 py-2 text-[11.5px] font-semibold", d === tt.today ? "bg-lx-primary text-white" : "bg-[#EEF1F8] text-lx-navy")}>{d}</th>)}
          </tr></thead>
          <tbody>{tt.periods.map((p: Any) => (
            <tr key={p.period}>
              <td className="rounded-lg bg-[#F5F7FC] px-2 py-1.5 align-middle"><div className="text-[12px] font-bold text-lx-navy">P{p.period}</div><div className="text-[10px] tabular-nums text-slate-500">{p.start}–{p.end}</div></td>
              {tt.days.map((d: string) => { const s = cell(d, p.period); return (
                <td key={d} className={cn("h-[52px] rounded-lg px-2 py-1.5 align-top", d === tt.today && "ring-1 ring-lx-primary/30")} style={{ background: s ? tone(s.subject) : "#FAFBFD" }}>
                  {s ? <><div className="truncate font-bold text-lx-navy">{s.subject}</div><div className="truncate text-[10px] text-slate-500">{s.teacher || ""}</div></> : <span className="text-slate-300">—</span>}
                </td>); })}
            </tr>))}</tbody>
        </table>
      </div>
    </Panel>
  );
}

export function TuitionsPanel({ x, id, onChanged }: { x: Any; id: number; onChanged: () => void }) {
  const [open, setOpen] = React.useState<Any | null>(null);
  const list: Any[] = x?.tuitions || [];
  const stop = async (t: Any) => { await api(`/api/students/tuitions/${t.id}`, { method: "PUT", body: JSON.stringify({ status: t.status === "Active" ? "Stopped" : "Active" }) }); onChanged(); };
  return (
    <Panel title="Extra tuitions & coaching" subtitle="In-school and external — schedule, tutor, fee and goal" actions={<Button size="sm" icon={Plus} onClick={() => setOpen({})}>Add tuition</Button>}>
      {list.length ? (
        <div className="grid gap-2.5 md:grid-cols-2">
          {list.map(t => (
            <div key={t.id} className={cn("rounded-xl border p-3", t.status === "Active" ? "border-lx-border bg-white" : "border-dashed border-slate-300 bg-slate-50 opacity-75")}>
              <div className="flex items-start justify-between gap-2">
                <div><div className="text-[13px] font-bold text-lx-navy">{t.subject}</div><div className="text-[11px] text-slate-500">{t.tutor || "—"} · {t.provider}{t.mode ? ` · ${t.mode}` : ""}</div></div>
                <StatusChip status={t.status} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11.5px] text-lx-ink">
                <span><Clock className="mr-1 inline h-3 w-3" />{t.days || "—"} {t.start_time ? `${t.start_time}–${t.end_time || ""}` : ""}</span>
                {t.venue && <span>{t.venue}</span>}<span>{INR(t.fee)} / {String(t.fee_cycle || "month").toLowerCase()}</span>
              </div>
              {t.goal && <div className="mt-1 text-[11px] text-violet-700">Goal: {t.goal}</div>}
              <div className="mt-2 flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setOpen(t)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => stop(t)}>{t.status === "Active" ? "Stop" : "Resume"}</Button></div>
            </div>
          ))}
        </div>
      ) : <EmptyState title="No extra tuitions" description="Record in-school remedial classes or outside coaching so teachers see the full picture." icon={GraduationCap} />}
      {open && <TuitionDialog id={id} t={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); onChanged(); }} />}
    </Panel>
  );
}
function TuitionDialog({ id, t, onClose, onDone }: { id: number; t: Any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = React.useState<Any>({ subject: "", tutor: "", provider: "In-school", mode: "Offline", days: "", start_time: "", end_time: "", venue: "", fee: "", fee_cycle: "Monthly", goal: "", ...t });
  const [err, setErr] = React.useState("");
  const save = async () => {
    setErr("");
    try { await api(t.id ? `/api/students/tuitions/${t.id}` : `/api/students/${id}/tuitions`, { method: t.id ? "PUT" : "POST", body: JSON.stringify(f) }); onDone(); }
    catch (e: any) { setErr(e.message); }
  };
  const I = (k: string, l: string, ph = "", type = "text") => <Field label={l}><input type={type} className={inputCls} value={f[k] ?? ""} onChange={e => setF({ ...f, [k]: e.target.value })} placeholder={ph} /></Field>;
  return (
    <Modal open onClose={onClose} title={t.id ? "Edit tuition" : "Add extra tuition"} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Save} onClick={save} disabled={!String(f.subject).trim()}>Save</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {I("subject", "Subject *", "e.g. Mathematics")}{I("tutor", "Tutor / institute")}
        <Field label="Provider"><select className={inputCls} value={f.provider} onChange={e => setF({ ...f, provider: e.target.value })}><option>In-school</option><option>External</option></select></Field>
        <Field label="Mode"><select className={inputCls} value={f.mode} onChange={e => setF({ ...f, mode: e.target.value })}><option>Offline</option><option>Online</option><option>Hybrid</option></select></Field>
        {I("days", "Days", "Mon,Wed")}{I("venue", "Venue")}{I("start_time", "Starts", "", "time")}{I("end_time", "Ends", "", "time")}
        {I("fee", `Fee (${CUR()})`, "", "number")}
        <Field label="Fee cycle"><select className={inputCls} value={f.fee_cycle} onChange={e => setF({ ...f, fee_cycle: e.target.value })}><option>Monthly</option><option>Term</option><option>Annual</option><option>Per session</option></select></Field>
        <div className="sm:col-span-2">{I("goal", "Goal", "e.g. Board-exam confidence")}</div>
      </div>
    </Modal>
  );
}

/* ================= Wallet, canteen & store ================= */
export function WalletPanel({ x }: { x: Any }) {
  const [tab, setTab] = React.useState("canteen");
  const w = x?.wallet, sp = x?.spend || {};
  const lowAt = w?.low_balance_alert ?? 200;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[1.1fr_1fr_1fr]">
        <div className="rounded-2xl bg-gradient-to-br from-[#1B2B6E] via-[#263FA8] to-[#3B5BDB] p-4 text-white shadow-[0_10px_30px_rgba(27,43,110,0.25)]">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-white/70"><span>Canteen wallet</span><Wallet className="h-4 w-4" /></div>
          <div className="mt-2 text-[30px] font-bold leading-none">{w ? INR(w.balance) : "No wallet"}</div>
          {w && <div className="mt-2 flex flex-wrap gap-x-4 text-[11px] text-white/80"><span>Daily limit {w.daily_limit ? INR(w.daily_limit) : "none"}</span><span>Alert below {INR(lowAt)}</span><span className="capitalize">{w.status}</span></div>}
          {w?.allowed_items && <div className="mt-2 truncate text-[10.5px] text-white/70">Allowed: {w.allowed_items}</div>}
          {w && w.balance < lowAt && <div className="mt-2 rounded-md bg-amber-400/25 px-2 py-1 text-[11px] font-semibold text-amber-100">Low balance — parent will be reminded to top up</div>}
        </div>
        <KpiCard label="Canteen spend" value={INR(sp.canteen || 0)} icon={Coffee} tone="bg-amber-50 text-lx-attention" context={`${x?.canteen?.length || 0} orders on record`} />
        <KpiCard label="Store & stationery" value={INR(sp.store || 0)} icon={ShoppingBag} tone="bg-cyan-50 text-cyan-700" context={`${x?.store?.length || 0} purchases`} />
      </div>
      {sp.top_items?.length > 0 && (
        <Panel title="Favourite items" subtitle="What this student buys most at the canteen">
          <div className="flex flex-wrap gap-2">{sp.top_items.map((t: Any) => <span key={t.name} className="rounded-full border border-lx-border bg-white px-3 py-1 text-[12px] text-lx-navy">{t.name} <b className="text-lx-primary">×{t.qty}</b> <span className="text-slate-400">{INR(t.amount)}</span></span>)}</div>
        </Panel>
      )}
      <Panel title="History">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {[["canteen", `Canteen (${x?.canteen?.length || 0})`], ["store", `Store & stationery (${x?.store?.length || 0})`], ["wallet", `Wallet ledger (${x?.wallet_txns?.length || 0})`]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={cn("rounded-lg px-3 py-1.5 text-[12px] font-semibold", tab === k ? "bg-lx-primary text-white" : "bg-[#EEF1F8] text-lx-navy")}>{l}</button>
          ))}
        </div>
        {tab === "canteen" && (x?.canteen?.length ? (
          <div className="space-y-1.5">{x.canteen.map((o: Any) => (
            <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
              <Coffee className="h-4 w-4 text-amber-600" /><b className="text-lx-navy">{o.order_no || `#${o.id}`}</b>
              <span className="min-w-0 flex-1 truncate text-lx-ink">{o.items.map((i: Any) => `${i.name} ×${i.qty || 1}`).join(", ")}</span>
              <span className="text-slate-500">{fmtDT(o.created_at)} · {o.paid_by}</span><b className="tabular-nums text-lx-navy">{INR(o.total)}</b>
            </div>))}</div>
        ) : <EmptyState title="No canteen orders" icon={Coffee} />)}
        {tab === "store" && (x?.store?.length ? (
          <div className="space-y-1.5">{x.store.map((o: Any) => (
            <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
              <ShoppingBag className="h-4 w-4 text-cyan-700" /><b className="text-lx-navy">{o.issue_no || `#${o.id}`}</b>
              <span className="min-w-0 flex-1 truncate text-lx-ink">{o.lines.map((i: Any) => `${i.name} ×${i.qty || 1}`).join(", ")}</span>
              <span className="text-slate-500">{fmtD(o.created_at)} · {o.billing}</span><b className="tabular-nums text-lx-navy">{INR(o.total)}</b>
            </div>))}</div>
        ) : <EmptyState title="No store or stationery purchases" icon={ShoppingBag} />)}
        {tab === "wallet" && (x?.wallet_txns?.length ? (
          <table className="w-full text-[12px]"><thead><tr className="border-b border-lx-border text-left text-[10.5px] uppercase text-slate-400"><th className="py-1.5">Date</th><th>Type</th><th>Item / note</th><th className="text-right">Amount</th><th className="text-right">Balance</th></tr></thead>
            <tbody>{x.wallet_txns.map((t: Any) => (
              <tr key={t.id} className="border-b border-lx-border/60"><td className="py-1.5">{fmtD(t.txn_date)}</td><td>{t.kind}</td><td className="text-lx-ink">{t.pos_item || t.note || t.voucher_no || "—"}</td>
                <td className={cn("text-right tabular-nums font-semibold", /top|credit|load/i.test(t.kind) ? "text-emerald-700" : "text-lx-navy")}>{INR(t.amount)}</td><td className="text-right tabular-nums text-slate-500">{INR(t.balance_after)}</td></tr>))}</tbody></table>
        ) : <EmptyState title="No wallet transactions" icon={Wallet} />)}
      </Panel>
    </div>
  );
}

/* ================= Health ================= */
export function HealthPanel({ x }: { x: Any }) {
  const h = x?.health;
  if (!h?.allowed) return <Panel title="Health"><EmptyState title="Health records are restricted" description="Office, nurse and co-ordinator roles can see them." icon={HeartPulse} /></Panel>;
  const p = h.profile || {};
  return (
    <div className="space-y-4">
      <Panel title="Health profile" subtitle="Factual records from the infirmary — never a diagnosis">
        <dl className="grid grid-cols-2 gap-3 text-[12.5px] sm:grid-cols-4">
          {[["Blood group", p.blood_group || h.blood_group], ["Allergies", p.allergies || h.extras?.allergies || "None recorded"], ["Conditions", p.conditions || "None recorded"], ["Medication", p.medication || "None"],
            ["Family doctor", p.doctor], ["Doctor phone", p.doctor_phone], ["Emergency contact", h.extras?.emergency_contact], ["Notes", p.notes]].map(([k, v]) => (
            <div key={k as string}><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</dt><dd className={cn("mt-0.5 font-medium", (k === "Allergies" && v && v !== "None recorded") ? "text-red-600" : "text-lx-navy")}>{(v as string) || "—"}</dd></div>
          ))}
        </dl>
      </Panel>
      <Panel title="Infirmary visits" subtitle={`${h.visits.length} visit(s) on record`}>
        {h.visits.length ? (
          <div className="space-y-1.5">{h.visits.map((v: Any) => (
            <div key={v.id} className="rounded-lg border border-lx-border px-3 py-2 text-[12px]">
              <div className="flex flex-wrap items-center gap-2"><HeartPulse className="h-4 w-4 text-rose-500" /><b className="text-lx-navy">{v.complaint}</b><span className="text-slate-500">{fmtDT(v.visited_at)} · {v.nurse || "Nurse"}</span>
                {v.sent_home ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">Sent home</span> : null}
                {v.follow_up ? <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", v.follow_done ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700")}>{v.follow_done ? "Follow-up done" : "Follow-up due"}</span> : null}</div>
              <div className="mt-0.5 text-[11.5px] text-lx-ink">{[v.temp && `Temp ${v.temp}°F`, v.bp && `BP ${v.bp}`, v.pulse && `Pulse ${v.pulse}`, v.spo2 && `SpO₂ ${v.spo2}%`].filter(Boolean).join(" · ")}{v.action ? ` — ${v.action}` : ""}</div>
            </div>))}</div>
        ) : <EmptyState title="No infirmary visits" icon={HeartPulse} />}
      </Panel>
    </div>
  );
}

/* ================= Transport, hostel, library ================= */
export function ServicesPanel({ x }: { x: Any }) {
  const t = x?.transport, h = x?.hostel, lib: Any[] = x?.library || [];
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Transport" subtitle="Route, stop, bus crew">
        {t ? (
          <div className="space-y-2 text-[12.5px]">
            <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50"><Bus className="h-5 w-5 text-amber-600" /></span>
              <div><div className="font-bold text-lx-navy">{t.route_code} · {t.route}</div><div className="text-[11.5px] text-slate-500">{t.bus_no} · {t.direction}{t.fee ? ` · ${INR(t.fee)}` : ""}</div></div></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-lx-soft/60 px-2.5 py-1.5"><div className="text-[10.5px] uppercase text-slate-400">Stop</div><b className="text-lx-navy">{t.stop || "—"}</b><div className="text-[11px] text-slate-500">{t.landmark || ""}</div></div>
              <div className="rounded-lg bg-lx-soft/60 px-2.5 py-1.5"><div className="text-[10.5px] uppercase text-slate-400">Pickup / drop</div><b className="text-lx-navy">{t.pickup_time || "—"} / {t.drop_time || "—"}</b></div>
              <div className="rounded-lg bg-lx-soft/60 px-2.5 py-1.5"><div className="text-[10.5px] uppercase text-slate-400">Driver</div><b className="text-lx-navy">{t.driver_name || "—"}</b>{t.driver_phone && <a className="block text-[11px] text-lx-primary" href={`tel:${t.driver_phone.replace(/\s/g, "")}`}><Phone className="mr-1 inline h-3 w-3" />{t.driver_phone}</a>}</div>
              <div className="rounded-lg bg-lx-soft/60 px-2.5 py-1.5"><div className="text-[10.5px] uppercase text-slate-400">Attendant</div><b className="text-lx-navy">{t.attendant_name || "—"}</b><div className="text-[11px] text-slate-500">{t.attendant_phone || ""}</div></div>
            </div>
          </div>
        ) : <EmptyState title="Not using school transport" icon={Bus} />}
      </Panel>
      <Panel title="Hostel" subtitle="Residence">
        {h ? <div className="flex items-center gap-3 text-[12.5px]"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50"><BedDouble className="h-5 w-5 text-violet-600" /></span>
          <div><b className="text-lx-navy">{h.block} · Room {h.room_no} · Bed {h.bed}</b><div className="text-[11.5px] text-slate-500">Floor {h.floor || "—"} · since {fmtD(h.check_in)}{h.fee ? ` · ${INR(h.fee)}` : ""}</div></div></div>
          : <EmptyState title="Day scholar — no hostel" icon={BedDouble} />}
      </Panel>
      <Panel title="Library" subtitle="Books borrowed" className="lg:col-span-2">
        {lib.length ? <div className="grid gap-1.5 md:grid-cols-2">{lib.map((l: Any) => {
          const late = !l.returned_at && l.due_at && l.due_at < today;
          return (
            <div key={l.id} className="flex items-center gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
              <Library className="h-4 w-4 text-lx-primary" /><div className="min-w-0 flex-1"><div className="truncate font-semibold text-lx-navy">{l.title}</div><div className="text-[11px] text-slate-500">{l.author || ""} · issued {fmtD(l.issued_at)}</div></div>
              {l.returned_at ? <span className="text-[11px] text-emerald-700">Returned</span> : <span className={cn("text-[11px] font-semibold", late ? "text-red-600" : "text-amber-700")}>{late ? "Overdue" : "Due"} {fmtD(l.due_at)}</span>}
            </div>); })}</div>
          : <EmptyState title="No books borrowed" icon={Library} />}
      </Panel>
    </div>
  );
}

/* ================= Activities summary for timetable tab ================= */
export function ActivitiesStrip({ x }: { x: Any }) {
  const a: Any[] = x?.activities || [];
  if (!a.length) return null;
  return (
    <Panel title="Clubs & activities" subtitle="Enrolled extracurriculars">
      <div className="flex flex-wrap gap-2">{a.map((e, i) => <span key={i} className="rounded-xl border border-lx-border bg-white px-3 py-1.5 text-[12px]"><b className="text-lx-navy">{e.name}</b> <span className="text-slate-500">· {e.days || ""} {e.start_time || ""} · {e.status}</span></span>)}</div>
    </Panel>
  );
}


