"use client";
import { CUR } from "@/lib/school/locale";
// Admission Fee (user spec, 01 Nov 2026) — generate a UPI QR with the amount
// baked in, share it through WhatsApp / SMS / Email, record the credit when it
// lands in the school's linked account (invoice auto-generated), then send the
// admission form to the parent through any channel — they fill it online, the
// application enters the pipeline and the team enrols the student into the grade.
import * as React from "react";
import { QrCode, Plus, Send, CheckCircle2, FileText, Printer, ClipboardList, AlertTriangle, Wallet, UserPlus, ExternalLink, Loader2, MessageCircle, Mail, Smartphone, ShieldCheck, RefreshCw } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { AdmissionsNav } from "./admissions";
import { cn } from "@/lib/utils";
import { api, INR, fmt } from "@/lib/school/api";
import {
  Panel, DataTable, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls, EmptyState,
  ErrorState, useApi, Banner, LoadingSkeleton, KpiCard,
} from "../shared";
import { DocPage, DocPreview, DocLetterhead, DocFooter, amountInWords } from "../doc-preview";

const CHANNELS = [
  { key: "WhatsApp", icon: MessageCircle }, { key: "SMS", icon: Smartphone }, { key: "Email", icon: Mail },
];

/* status flow chip: Generated → Sent → Invoice Issued → Form Sent → Form Received → Enrolled */
function FeeStageChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    Generated: "Submitted", Sent: "Issued", Credited: "Approved", "Invoice Issued": "Approved",
    "Form Sent": "Approved", "Form Received": "Approved", Enrolled: "Paid",
  };
  return <StatusChip status={map[status] || status} />;
}
function stageIndex(status: string) {
  return ["Generated", "Sent", "Invoice Issued", "Form Sent", "Form Received", "Enrolled"].indexOf(status);
}
function StageFlow({ status }: { status: string }) {
  const idx = stageIndex(status);
  const steps = ["QR generated", "Shared", "Fee credited · invoice", "Form sent", "Form received", "Enrolled"];
  return (
    <div className="flex flex-wrap items-center gap-1">
      {steps.map((s, i) => (
        <React.Fragment key={s}>
          <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
            i < idx ? "bg-emerald-50 text-lx-positive" : i === idx ? "bg-lx-selected text-lx-primary" : "bg-slate-100 text-slate-400")}>
            {i < idx ? "✓ " : ""}{s}
          </span>
          {i < steps.length - 1 && <span className="text-slate-300">→</span>}
        </React.Fragment>
      ))}
    </div>
  );
}

/* ---------- A4 invoice document ---------- */
function AdmissionFeeInvoiceDoc({ inv }: { inv: any }) {
  return (
    <DocPage>
      {/* Class-standard shared letterhead (user request — reference invoice
         design, then better): logo, school name, affiliation, contact strip and
         ruled divider; the navy header band is retired. */}
      <DocLetterhead docTitle="Admission Fee Invoice" docMeta={[
        inv.invoice_no,
        `Issued ${inv.issued_at?.slice(0, 16)}`,
      ]} />
      <div className="mt-4 grid grid-cols-2 gap-6 text-[12px]">
        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Applicant</div>
          <div className="text-[15px] font-bold text-[#172B55]">{inv.applicant}</div>
          <div className="mt-1 space-y-0.5 text-slate-600">
            <div>Grade applied: <b>{inv.grade}</b></div>
            <div>Parent / Guardian: <b>{inv.parent}</b></div>
            <div>{inv.phone}{inv.email ? ` · ${inv.email}` : ""}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Payment received</div>
          <div className="space-y-0.5 text-slate-600">
            <div>Reference: <b className="text-[#172B55]">{inv.request_no}</b></div>
            <div>Mode: <b className="text-[#172B55]">{inv.mode}</b></div>
            <div>Statement ref: <b className="text-[#172B55]">{inv.reference}</b></div>
            <div>Credited: <b className="text-[#172B55]">{inv.paid_at?.slice(0, 16)}</b></div>
          </div>
        </div>
      </div>
      <table className="mt-5 w-full border-collapse text-[12.5px]">
        <thead><tr className="bg-[#F1F4F9] text-[10.5px] uppercase tracking-wide text-slate-600">
          <th className="border border-slate-200 px-3 py-2 text-left">#</th>
          <th className="border border-slate-200 px-3 py-2 text-left">Particulars</th>
          <th className="border border-slate-200 px-3 py-2 text-right">Amount</th>
        </tr></thead>
        <tbody>
          <tr>
            <td className="border border-slate-200 px-3 py-2">1</td>
            <td className="border border-slate-200 px-3 py-2">Admission fee — {inv.purpose || `Application ${inv.request_no}`}</td>
            <td className="border border-slate-200 px-3 py-2 text-right">{INR(inv.amount)}</td>
          </tr>
          <tr className="font-bold">
            <td className="border border-slate-200 px-3 py-2" colSpan={2}>Total received</td>
            <td className="border border-slate-200 px-3 py-2 text-right">{INR(inv.amount)}</td>
          </tr>
        </tbody>
      </table>
      <div className="mt-2 text-right text-[11px] italic text-slate-500">{amountInWords(inv.amount)} only</div>
      <div className="mt-4 rounded-lg border border-slate-200 px-3.5 py-2.5 text-[11.5px] text-slate-600">
        <b>Receipt:</b> credited to the school's linked account ({inv.mode}) and posted to <b>Admission Fee Income</b>.
        This invoice is generated only after the credit is recorded against the bank / UPI / gateway statement reference.
      </div>
      <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-200 pt-4 text-center text-[10.5px] text-slate-500">
        {inv.signatures?.map((s: string) => (
          <div key={s}><div className="mx-auto mb-6 w-full border-b border-slate-300" /><div className="font-semibold">{s}</div></div>
        ))}
      </div>
      <DocFooter />
    </DocPage>
  );
}

/* ---------- main view ---------- */
export function AdmissionFeeView() {
  const navigate = useApp(s => s.navigate);
  const [q, setQ] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/admissions/fee?q=${encodeURIComponent(q)}`, [q]);
  const [gen, setGen] = React.useState(false);
  const [form, setForm] = React.useState<any>({ applicant_name: "", grade_id: "", parent_name: "", phone: "", email: "", amount: "", purpose: "" });
  const [genResult, setGenResult] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [detail, setDetail] = React.useState<number | null>(null);
  const [send, setSend] = React.useState<any>(null);
  const [sendForm, setSendForm] = React.useState<any>(null);
  const [credit, setCredit] = React.useState<any>(null);
  const [invoice, setInvoice] = React.useState<any>(null);
  const [msg, setMsg] = React.useState("");
  const k = data?.kpis || {};

  const generate = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<any>("/api/admissions/fee", { method: "POST", body: JSON.stringify({ ...form, grade_id: Number(form.grade_id), amount: Number(form.amount) }) });
      setGenResult(r); reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const doSend = async (channel: string, destination: string) => {
    setErr(""); setBusy(true);
    try {
      const r = await api(`/api/admissions/fee/${send.id}/send`, { method: "POST", body: JSON.stringify({ channel, destination }) });
      setMsg(r.note); setSend(null); reload(); if (detail) setDetail(send.id);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <AdmissionsNav active="fee" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-lx-navy">Admission Fee</h1>
          <p className="text-[13px] text-lx-ink">Generate a QR with the amount → share via WhatsApp / SMS / Email → credit lands in the school account → invoice → admission form → enrolment.</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" icon={RefreshCw} onClick={reload}>Refresh</Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => { setGen(true); setGenResult(null); setErr(""); }}>Generate QR</Button>
        </div>
      </div>
      {msg && <Banner tone="success">{msg}</Banner>}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-6">
        <KpiCard label="QRs generated" value={k.generated ?? 0} icon={QrCode} />
        <KpiCard label="Shared" value={k.sent ?? 0} icon={Send} tone="bg-cyan-50 text-cyan-700" />
        <KpiCard label="Credited · invoiced" value={k.credited ?? 0} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Amount collected" value={INR(k.amountCollected)} icon={IndianRupee} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Awaiting payment" value={INR(k.amountPending)} icon={Wallet} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Forms sent / received" value={`${k.formsSent ?? 0} / ${k.formReceived ?? 0}`} icon={ClipboardList} tone="bg-violet-50 text-lx-ai" />
      </div>
      <Panel title="Admission fee requests" subtitle={`UPI VPA ${data?.upi_vpa || "—"} · the QR carries the exact amount and reference`}
        actions={<SearchInput value={q} onChange={setQ} placeholder="Request / applicant / invoice…" className="w-64" />}>
        {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.requests || []} onRowClick={r => setDetail(r.id)} columns={[
            { key: "request_no", label: "Request" },
            { key: "applicant_name", label: "Applicant", render: r => <span className="font-medium">{r.applicant_name}<span className="block text-[11px] text-slate-400">Grade {r.grade || "—"}</span></span> },
            { key: "parent_name", label: "Parent", render: r => <span>{r.parent_name}<span className="block text-[11px] text-slate-400">{r.phone}</span></span> },
            { key: "amount", label: "Amount", render: r => <b>{INR(r.amount)}</b> },
            { key: "status", label: "Stage", render: r => <span className="flex items-center gap-1.5"><FeeStageChip status={r.status} /><span className="text-[11px] text-slate-400">{r.status}</span></span> },
            { key: "invoice_no", label: "Invoice", render: r => r.invoice_no || "—" },
            { key: "act", label: "", className: "text-right", render: r => (
              <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
                {r.status === "Generated" && <Button size="sm" variant="primary" icon={Send} onClick={() => setSend(r)}>Share QR</Button>}
                {r.status === "Sent" && <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => setCredit(r)}>Record credit</Button>}
                {r.invoice_no && <Button size="sm" variant="outline" icon={FileText} onClick={async () => {
                  const inv = await api<any>(`/api/admissions/fee/${r.id}/invoice`); setInvoice(inv.invoice);
                }}>Invoice</Button>}
                {r.status === "Invoice Issued" && <Button size="sm" variant="primary" icon={ClipboardList} onClick={() => setSendForm(r)}>Send form</Button>}
                {r.application_id && <Button size="sm" variant="ghost" icon={ExternalLink} onClick={() => navigate("admissions", "application", { id: r.application_id }, r.applicant_name)}>Application</Button>}
              </div>) },
          ]} empty={<EmptyState title="No admission fee requests" description="Generate a QR with the amount and share it with any parent through WhatsApp, SMS or email." icon={QrCode} />} />
        )}
      </Panel>

      {/* ---- generate modal ---- */}
      <Modal open={gen} onClose={() => { setGen(false); setGenResult(null); }} title="Generate admission fee QR" eyebrow="UPI · amount baked in" wide
        footer={genResult ? <Button variant="primary" onClick={() => { setGen(false); setGenResult(null); setForm({ applicant_name: "", grade_id: "", parent_name: "", phone: "", email: "", amount: "", purpose: "" }); }}>Done</Button> : <>
          <Button variant="outline" onClick={() => setGen(false)}>Cancel</Button>
          <Button variant="primary" icon={busy ? Loader2 : QrCode} disabled={busy} onClick={generate}>Generate QR</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        {genResult ? (
          <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
            <div className="flex flex-col items-center gap-2">
              <div className="rounded-2xl border-8 border-[#172B55] bg-white p-2">
                <img src={`/api/admissions/fee/qr?token=${genResult.qr_token}`} alt="Admission fee UPI QR" className="h-44 w-44" />
              </div>
              <div className="text-center text-[11px] text-slate-400">Scan with any UPI app —<br />amount and reference are pre-filled</div>
            </div>
            <div className="space-y-2.5">
              <Banner tone="success">{genResult.note}</Banner>
              <div className="rounded-xl border border-lx-border px-3.5 py-2.5 text-[12.5px]">
                <div className="flex justify-between"><span className="text-slate-500">Amount</span><b className="text-[15px] text-lx-navy">{INR(genResult.amount)}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">UPI VPA</span><b className="text-lx-navy">{genResult.upi_vpa}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">Reference</span><b className="text-lx-navy">{genResult.request_no}</b></div>
                <div className="mt-1 break-all rounded-lg bg-lx-soft/60 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-500">{genResult.qr_payload}</div>
              </div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Send to the parent</div>
              <SendChannels initialPhone={form.phone} initialEmail={form.email} busy={busy} onSend={(ch, dest) => doSendFor(genResult.id, ch, dest, setErr, setMsg)} />
              <p className="text-[11px] text-slate-400">When the credit appears in the linked bank / UPI / gateway statement, record it here — the invoice generates automatically and unlocks the admission form step.</p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Applicant name" required><input className={inputCls} value={form.applicant_name} onChange={e => setForm({ ...form, applicant_name: e.target.value })} placeholder="Kabir Sharma" /></Field>
            <Field label="Grade applying for" required>
              <select className={inputCls} value={form.grade_id} onChange={e => setForm({ ...form, grade_id: e.target.value })}>
                <option value="">Select…</option>
                {(data?.grades || []).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select></Field>
            <Field label="Parent / guardian" required><input className={inputCls} value={form.parent_name} onChange={e => setForm({ ...form, parent_name: e.target.value })} /></Field>
            <Field label="Mobile" required><input className={inputCls} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+91 98450 11223" /></Field>
            <Field label="Email (optional)"><input className={inputCls} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label={`Amount (${CUR()})`} required><input type="number" className={inputCls} value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="15000" /></Field>
            <div className="sm:col-span-2"><Field label="Note on the QR (optional)"><input className={inputCls} value={form.purpose} onChange={e => setForm({ ...form, purpose: e.target.value })} placeholder="Admission fee 2026-27" /></Field></div>
          </div>
        )}
      </Modal>

      {/* ---- send QR modal ---- */}
      <Modal open={!!send} onClose={() => setSend(null)} title={`Share QR — ${send?.request_no}`} eyebrow={`${send?.applicant_name} · ${INR(send?.amount)}`}
        footer={<Button variant="outline" onClick={() => setSend(null)}>Cancel</Button>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <p className="mb-3 text-[12.5px] text-lx-ink">Choose the channel — the message carries the amount, the UPI VPA and the QR.</p>
        <SendChannels initialPhone={send?.phone} initialEmail={send?.email} busy={busy} onSend={(ch, dest) => doSend(ch, dest)} />
      </Modal>

      {/* ---- record credit modal ---- */}
      <CreditModal row={credit} onClose={() => setCredit(null)} onDone={(m) => { setMsg(m); reload(); }} />

      {/* ---- send admission form modal ---- */}
      <Modal open={!!sendForm} onClose={() => setSendForm(null)} title={`Send admission form — ${sendForm?.request_no}`} eyebrow={`${sendForm?.applicant_name} · fee credited`}
        footer={<Button variant="outline" onClick={() => setSendForm(null)}>Cancel</Button>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <p className="mb-3 text-[12.5px] text-lx-ink">The parent receives a secure form link — they fill it online and the application enters the pipeline at the Application stage automatically.</p>
        <SendChannels initialPhone={sendForm?.phone} initialEmail={sendForm?.email} busy={busy} onSend={async (ch, dest) => {
          setErr(""); setBusy(true);
          try {
            const r = await api(`/api/admissions/fee/${sendForm.id}/send-form`, { method: "POST", body: JSON.stringify({ channel: ch, destination: dest, origin: window.location.origin }) });
            setMsg(r.note); setSendForm(null); reload();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }} />
      </Modal>

      {/* ---- detail drawer ---- */}
      <AdmissionFeeDetail id={detail} onClose={() => setDetail(null)} onChanged={reload}
        onSend={setSend} onCredit={setCredit} onSendForm={setSendForm} onInvoice={async (r) => { const inv = await api<any>(`/api/admissions/fee/${r.id}/invoice`); setInvoice(inv.invoice); }} />

      {/* ---- invoice preview ---- */}
      <DocPreview open={!!invoice} onClose={() => setInvoice(null)} title="Admission Fee Invoice"
        meta={invoice ? [invoice.invoice_no, `${INR(invoice.amount)} · ${invoice.mode}`] : []}
        footerNote="Generated automatically when the credit is recorded; posted to Admission Fee Income."
        pages={invoice ? [<AdmissionFeeInvoiceDoc key="i" inv={invoice} />] : []} />
    </div>
  );
}

async function doSendFor(id: number, channel: string, destination: string, setErr: (s: string) => void, setMsg: (s: string) => void) {
  try {
    const r = await api<any>(`/api/admissions/fee/${id}/send`, { method: "POST", body: JSON.stringify({ channel, destination }) });
    setMsg(r.note);
  } catch (e: any) { setErr(e.message); }
}

/* channel chooser with destination input (WhatsApp / SMS / Email) */
function SendChannels({ initialPhone, initialEmail, busy, onSend }: { initialPhone?: string; initialEmail?: string; busy?: boolean; onSend: (channel: string, destination: string) => void }) {
  const [channel, setChannel] = React.useState("WhatsApp");
  const [dest, setDest] = React.useState(initialPhone || "");
  React.useEffect(() => { setDest(channel === "Email" ? (initialEmail || "") : (initialPhone || "")); }, [channel, initialPhone, initialEmail]);
  return (
    <div className="space-y-2.5">
      <div className="flex gap-2">
        {CHANNELS.map(c => (
          <button key={c.key} onClick={() => setChannel(c.key)}
            className={cn("flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold transition-colors",
              channel === c.key ? "border-lx-primary bg-lx-selected/60 text-lx-primary" : "border-lx-border text-lx-ink hover:border-lx-primary")}>
            <c.icon className="h-4 w-4" /> {c.key}
          </button>
        ))}
      </div>
      <Field label={channel === "Email" ? "Email address" : "Mobile number"} required>
        <input className={inputCls} value={dest} onChange={e => setDest(e.target.value)}
          placeholder={channel === "Email" ? "parent@example.com" : "+91 98450 11223"} /></Field>
      <Button variant="primary" size="sm" icon={busy ? Loader2 : Send} disabled={busy || !dest} onClick={() => onSend(channel, dest)}>
        Send via {channel}
      </Button>
      <p className="text-[10.5px] text-slate-400">Delivery is logged with a provider reference; consent/DND is respected by the communication module at dispatch.</p>
    </div>
  );
}

/* record credit modal */
function CreditModal({ row, onClose, onDone }: { row: any; onClose: () => void; onDone: (msg: string) => void }) {
  const [mode, setMode] = React.useState("UPI");
  const [reference, setReference] = React.useState("");
  const [received, setReceived] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { setReceived(String(row?.amount ?? "")); setErr(""); }, [row]);
  if (!row) return null;
  return (
    <Modal open={!!row} onClose={onClose} title={`Record credit — ${row.request_no}`} eyebrow={`${row.applicant_name} · expected ${INR(row.amount)}`}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={busy ? Loader2 : CheckCircle2} disabled={busy || !reference}
          onClick={async () => {
            setErr(""); setBusy(true);
            try {
              const r = await api<any>(`/api/admissions/fee/${row.id}/credit`, { method: "POST", body: JSON.stringify({ mode, reference, received_amount: Number(received) }) });
              onDone(r.note); onClose();
            } catch (e: any) { setErr(e.message); }
            setBusy(false);
          }}>Record credit & generate invoice</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <Banner tone="info">Record the credit only when it appears in the school's linked bank / UPI / gateway statement. The invoice, the accounting entry (Admission Fee Income) and the registrar's notification happen automatically.</Banner>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Credited through" required>
          <select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>
            {["UPI", "Bank Transfer", "Payment Gateway", "Cash", "Cheque"].map(m => <option key={m}>{m}</option>)}
          </select></Field>
        <Field label="Statement reference" required><input className={inputCls} value={reference} onChange={e => setReference(e.target.value)} placeholder="UPI-CR-77121 / NEFT ref" /></Field>
        <Field label={`Amount credited (${CUR()})`} required hint={`Requested ${INR(row.amount)}`}>
          <input type="number" className={inputCls} value={received} onChange={e => setReceived(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

/* detail drawer: timeline + linked pipeline */
function AdmissionFeeDetail({ id, onClose, onChanged, onSend, onCredit, onSendForm, onInvoice }: {
  id: number | null; onClose: () => void; onChanged: () => void;
  onSend: (r: any) => void; onCredit: (r: any) => void; onSendForm: (r: any) => void; onInvoice: (r: any) => void;
}) {
  const { data, loading, error, reload } = useApi<any>(id ? `/api/admissions/fee/${id}/detail` : null, [id]);
  const navigate = useApp(s => s.navigate);
  const r = data?.request;
  return (
    <Modal open={id !== null} onClose={onClose} title={r ? `${r.request_no} · ${r.applicant_name}` : "Request"} eyebrow="Admission fee" wide
      footer={<>
        {r?.status === "Generated" && <Button variant="primary" size="sm" icon={Send} onClick={() => { onSend(r); onClose(); }}>Share QR</Button>}
        {r?.status === "Sent" && <Button variant="primary" size="sm" icon={CheckCircle2} onClick={() => { onCredit(r); onClose(); }}>Record credit</Button>}
        {r?.invoice_no && <Button variant="outline" size="sm" icon={FileText} onClick={() => onInvoice(r)}>Invoice</Button>}
        {r?.status === "Invoice Issued" && <Button variant="primary" size="sm" icon={ClipboardList} onClick={() => { onSendForm(r); onClose(); }}>Send admission form</Button>}
        <Button variant="outline" onClick={onClose}>Close</Button>
      </>}>
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : r && (
        <div className="space-y-3">
          <StageFlow status={r.status} />
          <div className="grid gap-2 sm:grid-cols-2">
            {[["Applicant", `${r.applicant_name} · Grade ${r.grade || "—"}`], ["Parent", `${r.parent_name} · ${r.phone}`],
            ["Amount", INR(r.amount)], ["UPI VPA", r.upi_vpa], ["Invoice", r.invoice_no || "— (generated on credit)"],
            ["Credited", r.paid_at ? `${r.paid_mode} · ${r.paid_ref} · ${String(r.paid_at).slice(0, 16)}` : "—"]].map(([k2, v], i) => (
              <div key={i} className="rounded-lg border border-lx-border px-3 py-2">
                <div className="text-[10px] font-bold uppercase text-slate-400">{k2}</div>
                <div className="text-[12.5px] font-medium text-lx-navy">{v}</div>
              </div>
            ))}
          </div>
          {data?.application && (
            <div className="rounded-xl border border-lx-border px-3.5 py-2.5">
              <div className="flex items-center justify-between">
                <div className="text-[12.5px]"><b>{data.application.application_no}</b> · pipeline stage <b>{data.application.stage}</b> · fee {data.application.fee_status}</div>
                <Button size="sm" variant="soft" icon={ExternalLink} onClick={() => { onClose(); navigate("admissions", "application", { id: data.application.id }, r.applicant_name); }}>Open application</Button>
              </div>
              {(data.stage_history || []).length > 0 && (
                <div className="mt-2 space-y-1">
                  {data.stage_history.map((h: any, i: number) => (
                    <div key={i} className="flex items-center gap-2 text-[11.5px] text-slate-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-lx-primary" />{h.from_stage} → <b className="text-lx-navy">{h.to_stage}</b> · {h.note} · {h.changed_at?.slice(0, 16)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <Panel title="Timeline">
            <div className="space-y-1.5">
              {(data?.events || []).map((ev: any, i: number) => (
                <div key={i} className="flex items-center gap-2.5 rounded-lg border border-lx-border px-3 py-1.5 text-[12px]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-lx-positive" />
                  <span className="font-semibold text-lx-navy">{ev.event}</span>
                  <span className="truncate text-slate-400">{ev.actor}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-slate-400">{String(ev.created_at || "").slice(0, 16)}</span>
                </div>
              ))}
              {(!data?.events || data.events.length === 0) && <EmptyState title="No events" />}
            </div>
          </Panel>
          <div className="flex justify-center rounded-xl border border-lx-border bg-lx-soft/40 p-4">
            <div className="text-center">
              <div className="rounded-2xl border-8 border-[#172B55] bg-white p-2" style={{ width: "fit-content", margin: "0 auto" }}>
                <img src={`/api/admissions/fee/qr?token=${r.qr_token}`} alt="UPI QR" className="h-36 w-36" />
              </div>
              <div className="mt-2 text-[11px] text-slate-400">{INR(r.amount)} to {r.upi_vpa} · ref {r.request_no}</div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
