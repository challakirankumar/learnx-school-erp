"use client";
import { CUR } from "@/lib/school/locale";
// Edit-in-place sections for the Student 360. Each card writes to the table its
// owning module reads (students, guardians, profile extras, infirmary health
// profile, transport allocation, canteen wallet), so a change made here shows up
// in Transport, Infirmary, Canteen, Fee Management and the parent portal.
import * as React from "react";
import { Bus, Wallet, HeartPulse, Shuffle, Home, Plus, Loader2, Trash2 } from "lucide-react";
import { api, INR } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { Panel, Button, Modal, Field, inputCls, Banner, useApi, StatusChip } from "../shared";
import { EditableCard, BLOOD, GENDER, CATEGORY } from "../edit-kit";

type Any = any;
const patch = (id: number, body: Any) => api(`/api/students/${id}/profile`, { method: "PATCH", body: JSON.stringify(body) });

export function StudentBioSections({ st, ex, canEdit, onSaved, onChangeSection, onChangeHouse }: {
  st: Any; ex: Any; canEdit: boolean; onSaved: () => void; onChangeSection: () => void; onChangeHouse: () => void;
}) {
  const id = st.id;
  return (
    <div className="space-y-4">
      <EditableCard title="Personal details" subtitle="Name, birth, identity — changes show on ID cards, report cards and certificates" canEdit={canEdit}
        values={st}
        fields={[
          { key: "first_name", label: "First name", required: true }, { key: "middle_name", label: "Middle name" }, { key: "last_name", label: "Last name", required: true },
          { key: "dob", label: "Date of birth", type: "date", required: true }, { key: "gender", label: "Gender", type: "select", options: GENDER },
          { key: "blood_group", label: "Blood group", type: "select", options: BLOOD },
          { key: "social_category", label: "Category", type: "select", options: CATEGORY }, { key: "religion", label: "Religion" },
          { key: "mother_tongue", label: "Mother tongue" }, { key: "nationality", label: "Nationality" },
          { key: "aadhaar_no", label: "Aadhaar no.", placeholder: "12 digits", render: (v) => v ? `XXXX XXXX ${String(v).slice(-4)}` : "—" },
          { key: "admission_date", label: "Enrolled on", type: "date" },
        ]}
        onSave={async (c) => { await patch(id, { student: c }); onSaved(); }} />

      <div className="grid gap-4 xl:grid-cols-2">
        <EditableCard title="Parent / guardian" subtitle="Used for SMS, WhatsApp, fee reminders and the parent login" canEdit={canEdit} columns={2}
          values={{ full_name: st.guardian, relation: st.relation, phone: st.guardian_phone, email: st.guardian_email, occupation: st.occupation }}
          savedNote="Updated for this family — Parent Accounts, reminders and the portal use the new details."
          fields={[
            { key: "full_name", label: "Name", required: true }, { key: "relation", label: "Relation", type: "select", options: ["Father", "Mother", "Guardian", "Grandparent", "Other"].map(x => ({ value: x, label: x })) },
            { key: "phone", label: "Mobile", type: "tel", required: true, render: (v) => v ? <a className="text-lx-primary underline decoration-lx-primary/30 underline-offset-2" href={`tel:${String(v).replace(/\s/g, "")}`}>{v}</a> : "—" },
            { key: "email", label: "Email", type: "email" }, { key: "occupation", label: "Occupation" },
          ]}
          onSave={async (c) => { await patch(id, { guardian: c }); onSaved(); }} />
        <EditableCard title="Address & emergency" canEdit={canEdit} columns={2}
          values={{ house_address: ex?.house_address, emergency_contact: ex?.emergency_contact, old_school: ex?.old_school, valid_till: ex?.valid_till }}
          fields={[
            { key: "house_address", label: "Home address", type: "textarea", full: true },
            { key: "emergency_contact", label: "Emergency contact", placeholder: "Name · phone" },
            { key: "old_school", label: "Previous school" },
            { key: "valid_till", label: "ID card valid till", type: "date" },
          ]}
          onSave={async (c) => { await patch(id, { extras: c }); onSaved(); }} />
      </div>

      <EditableCard title="Enrolment" subtitle="Class, section, roll number and house" canEdit={canEdit} columns={4}
        values={st}
        actions={canEdit && <>
          <Button size="sm" variant="outline" icon={Shuffle} onClick={onChangeSection}>Change section</Button>
          <Button size="sm" variant="outline" icon={Home} onClick={onChangeHouse}>Change house</Button>
        </>}
        fields={[
          { key: "grade", label: "Grade", readOnly: true }, { key: "section", label: "Section", readOnly: true, hint: "Use “Change section” — it checks seats and keeps history" },
          { key: "roll_no", label: "Roll no.", type: "number" }, { key: "admission_no", label: "Admission no.", readOnly: true },
          { key: "class_teacher", label: "Class teacher", readOnly: true }, { key: "board", label: "Board", readOnly: true },
          { key: "campus", label: "Campus", readOnly: true }, { key: "status", label: "Status", readOnly: true, render: (v) => <StatusChip status={v} /> },
        ]}
        onSave={async (c) => { await patch(id, { student: c }); onSaved(); }} />
    </div>
  );
}

/* ---------------- health ---------------- */
export function HealthEditor({ id, x, onSaved }: { id: number; x: Any; onSaved: () => void }) {
  if (!x?.health?.allowed) return null;
  const p = x.health.profile || {};
  return (
    <EditableCard title={<span className="inline-flex items-center gap-1.5"><HeartPulse className="h-4 w-4 text-rose-500" />Medical profile</span>}
      subtitle="Shared with the infirmary, trip leaders and the class teacher's alert list" columns={3}
      savedNote="The infirmary, ID card and emergency list now show the new details."
      values={{ ...p, blood_group: p.blood_group || x.health.blood_group, allergies: p.allergies || x.health.extras?.allergies }}
      fields={[
        { key: "blood_group", label: "Blood group", type: "select", options: BLOOD },
        { key: "allergies", label: "Allergies", placeholder: "e.g. Peanuts, dust" },
        { key: "conditions", label: "Conditions", placeholder: "e.g. Asthma" },
        { key: "medication", label: "Regular medication", placeholder: "e.g. Inhaler when needed" },
        { key: "doctor", label: "Family doctor" }, { key: "doctor_phone", label: "Doctor's phone", type: "tel" },
        { key: "notes", label: "Notes for staff", type: "textarea", full: true },
      ]}
      onSave={async (c) => { await api(`/api/students/${id}/health`, { method: "PUT", body: JSON.stringify(c) }); onSaved(); }} />
  );
}

/* ---------------- transport ---------------- */
export function TransportEditor({ id, x, onSaved }: { id: number; x: Any; onSaved: () => void }) {
  const [open, setOpen] = React.useState(false);
  const t = x?.transport;
  return (
    <Panel title={<span className="inline-flex items-center gap-1.5"><Bus className="h-4 w-4 text-amber-600" />School bus</span>}
      subtitle="Route, stop and timing — the Transport module, the driver's list and the fee account follow this"
      actions={<Button size="sm" variant="outline" onClick={() => setOpen(true)}>{t ? "Change route / stop" : "Add to a bus route"}</Button>}>
      {t ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[12.5px] sm:grid-cols-4">
          {[["Route", `${t.route_code} · ${t.route}`], ["Stop", t.stop || "—"], ["Pickup / drop", `${t.pickup_time || "—"} / ${t.drop_time || "—"}`], ["Bus", t.bus_no || "—"],
            ["Driver", `${t.driver_name || "—"}${t.driver_phone ? " · " + t.driver_phone : ""}`], ["Attendant", t.attendant_name || "—"], ["Direction", t.direction || "Both"], ["Transport fee", t.fee != null ? INR(t.fee) : "—"]]
            .map(([k, v]) => <div key={k}><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</dt><dd className="mt-0.5 font-medium text-lx-navy">{v}</dd></div>)}
        </dl>
      ) : <div className="text-[12.5px] text-slate-500">Not using school transport.</div>}
      {open && <TransportDialog id={id} onClose={() => setOpen(false)} onDone={onSaved} hasCurrent={!!t} />}
    </Panel>
  );
}

function TransportDialog({ id, onClose, onDone, hasCurrent }: { id: number; onClose: () => void; onDone: () => void; hasCurrent: boolean }) {
  const ctx = useApi<Any>(`/api/students/${id}/edit-context`, [id]);
  const c = ctx.data;
  const [route, setRoute] = React.useState("");
  const [stop, setStop] = React.useState("");
  const [direction, setDirection] = React.useState("Both");
  const [fee, setFee] = React.useState("");
  const [bill, setBill] = React.useState(false);
  const [inv, setInv] = React.useState("");
  const [amt, setAmt] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  React.useEffect(() => {
    if (!c) return;
    if (c.transport) { setRoute(String(c.transport.route_id)); setStop(String(c.transport.stop_id || "")); setDirection(c.transport.direction || "Both"); setFee(String(c.transport.fee ?? "")); }
    if (c.open_invoices?.[0]) setInv(String(c.open_invoices[0].id));
  }, [c]);
  const r = c?.routes?.find((x: Any) => String(x.id) === route);
  React.useEffect(() => { if (r && !fee) setFee(String(r.fee ?? "")); }, [route]); // eslint-disable-line
  const save = async (remove?: boolean) => {
    setBusy(true); setErr("");
    try {
      const out = await api<Any>(`/api/students/${id}/transport`, { method: "PUT", body: JSON.stringify(remove ? { remove: true } : { route_id: Number(route), stop_id: stop ? Number(stop) : null, direction, fee: fee === "" ? null : Number(fee), bill_invoice_id: bill ? Number(inv) : null, bill_amount: bill ? Number(amt) : null }) });
      toast({ title: remove ? "Removed from transport" : "Transport updated", description: out.warning || (out.billed ? "Route saved and the transport charge was added to the fee account." : "The driver's list and the Transport module now show this.") });
      onDone(); onClose();
    } catch (e: Any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open wide onClose={onClose} title="School bus — route & stop"
      footer={<>
        {hasCurrent && <Button variant="dangerOutline" icon={Trash2} onClick={() => save(true)} disabled={busy}>Remove from transport</Button>}
        <span className="flex-1" />
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={() => save()} disabled={busy || !route || (bill && !(Number(amt) > 0))} icon={busy ? Loader2 : undefined}>Save</Button>
      </>}>
      {!c ? <div className="py-6 text-center text-[12px] text-slate-400">Loading routes…</div> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Route" required>
              <select className={inputCls} value={route} onChange={e => { setRoute(e.target.value); setStop(""); setFee(""); }}>
                <option value="">Choose…</option>
                {c.routes.map((x: Any) => <option key={x.id} value={x.id}>{x.code} · {x.name} — {x.riders}{x.capacity ? "/" + x.capacity : ""} riders</option>)}
              </select>
            </Field>
            <Field label="Stop">
              <select className={inputCls} value={stop} onChange={e => setStop(e.target.value)} disabled={!r}>
                <option value="">Choose…</option>
                {r?.stops.map((s: Any) => <option key={s.id} value={s.id}>{s.seq}. {s.name} · pickup {s.pickup_time || "—"}</option>)}
              </select>
            </Field>
            <Field label="Direction"><select className={inputCls} value={direction} onChange={e => setDirection(e.target.value)}>{["Both", "Pickup only", "Drop only"].map(x => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Transport fee (per term)" hint={r?.fee != null ? `Route default ${INR(r.fee)}` : undefined}><input className={inputCls} type="number" value={fee} onChange={e => setFee(e.target.value)} /></Field>
          </div>
          {r && r.capacity && r.riders >= r.capacity && <div className="mt-2"><Banner tone="warn">{r.code} is full ({r.riders}/{r.capacity}). You can still save — the Transport module will flag it.</Banner></div>}
          <label className="mt-3 flex items-center gap-2 text-[12.5px] font-medium text-lx-navy"><input type="checkbox" checked={bill} onChange={e => { setBill(e.target.checked); if (!amt) setAmt(fee); }} /> Add the transport charge to the student's fee account</label>
          {bill && (
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <Field label="Invoice"><select className={inputCls} value={inv} onChange={e => setInv(e.target.value)}>{(c.open_invoices || []).map((i: Any) => <option key={i.id} value={i.id}>{i.invoice_no} · {i.term}</option>)}</select></Field>
              <Field label={`Amount (${CUR()})`}><input className={inputCls} type="number" value={amt} onChange={e => setAmt(e.target.value)} /></Field>
            </div>
          )}
          {err && <div className="mt-3"><Banner tone="danger">{err}</Banner></div>}
        </>
      )}
    </Modal>
  );
}

/* ---------------- canteen wallet ---------------- */
export function WalletControls({ id, x, onSaved }: { id: number; x: Any; onSaved: () => void }) {
  const w = x?.wallet;
  const [dlg, setDlg] = React.useState<"topup" | "limits" | null>(null);
  return (
    <Panel title={<span className="inline-flex items-center gap-1.5"><Wallet className="h-4 w-4 text-emerald-600" />Wallet controls</span>}
      subtitle="Top up, daily spend limit and blocking — the canteen counter follows these at once"
      actions={<>
        <Button size="sm" icon={Plus} onClick={() => setDlg("topup")}>Top up</Button>
        <Button size="sm" variant="outline" onClick={() => setDlg("limits")}>Limits & status</Button>
      </>}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px] sm:grid-cols-4">
        {[["Balance", w ? INR(w.balance) : "No wallet yet"], ["Daily limit", w?.daily_limit ? INR(w.daily_limit) : "No limit"], ["Low-balance alert", w ? INR(w.low_balance_alert ?? 200) : "—"], ["Status", w?.status || "—"]]
          .map(([k, v]) => <div key={k}><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</dt><dd className="mt-0.5 font-medium text-lx-navy">{v}</dd></div>)}
      </dl>
      {dlg === "topup" && <TopupDialog id={id} onClose={() => setDlg(null)} onDone={onSaved} />}
      {dlg === "limits" && <LimitsDialog id={id} w={w} onClose={() => setDlg(null)} onDone={onSaved} />}
    </Panel>
  );
}
function TopupDialog({ id, onClose, onDone }: { id: number; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = React.useState("500");
  const [mode, setMode] = React.useState("Cash");
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    try { const r = await api<Any>("/api/ox/canteen/topup", { method: "POST", body: JSON.stringify({ student_id: id, amount: Number(amount), mode }) }); toast({ title: "Wallet topped up", description: `New balance ${INR(r.balance)} · ${r.voucher}` }); onDone(); onClose(); }
    catch (e: Any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title="Top up canteen wallet" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={go} disabled={busy || !(Number(amount) > 0)}>Add {INR(Number(amount) || 0)}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Amount (${CUR()})`} required><input className={inputCls} type="number" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
        <Field label="Paid by"><select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>{["Cash", "UPI", "Card"].map(m => <option key={m}>{m}</option>)}</select></Field>
      </div>
      <div className="mt-2 flex gap-1.5">{[200, 500, 1000, 2000].map(v => <Button key={v} size="sm" variant="soft" onClick={() => setAmount(String(v))}>{INR(v)}</Button>)}</div>
      {err && <div className="mt-3"><Banner tone="danger">{err}</Banner></div>}
    </Modal>
  );
}
function LimitsDialog({ id, w, onClose, onDone }: { id: number; w: Any; onClose: () => void; onDone: () => void }) {
  const [limit, setLimit] = React.useState(String(w?.daily_limit ?? ""));
  const [allowed, setAllowed] = React.useState(w?.allowed_items || "");
  const [status, setStatus] = React.useState(w?.status === "blocked" ? "blocked" : "active");
  const [err, setErr] = React.useState("");
  const go = async () => {
    try { await api(`/api/ox/canteen/wallet/${id}`, { method: "PUT", body: JSON.stringify({ daily_limit: limit === "" ? null : Number(limit), allowed, status }) }); toast({ title: "Wallet rules saved", description: "The canteen counter applies them from the next sale." }); onDone(); onClose(); }
    catch (e: Any) { setErr(e.message); }
  };
  return (
    <Modal open onClose={onClose} title="Wallet limits & status" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={go}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Daily spend limit (${CUR()})`} hint="Leave empty for no limit"><input className={inputCls} type="number" value={limit} onChange={e => setLimit(e.target.value)} /></Field>
        <Field label="Status"><select className={inputCls} value={status} onChange={e => setStatus(e.target.value)}><option value="active">Active</option><option value="blocked">Blocked</option></select></Field>
        <div className="sm:col-span-2"><Field label="Only allow these items" hint="Comma-separated, e.g. Fruit bowl, Milk — empty means everything"><input className={inputCls} value={allowed} onChange={e => setAllowed(e.target.value)} /></Field></div>
      </div>
      {err && <div className="mt-3"><Banner tone="danger">{err}</Banner></div>}
    </Modal>
  );
}
