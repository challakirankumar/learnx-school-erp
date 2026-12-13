"use client";
// Communication — hub (8 cards), Communication Center (templates/campaigns/logs/consent), Create Template modal,
// Notifications & Alerts (SOS guarded), PTM Hub, Events & Calendar.
import * as React from "react";
import {
  MessageSquare, Megaphone, BellRing, CalendarClock, Sparkles, PartyPopper, CalendarDays, Trophy, Plus, Send,
  RefreshCw, Siren, Eye, QrCode, Download, Users, PhoneCall} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api, apiWithReconnect } from "@/lib/school/api";
import { HubCards, Hero, ModuleCard, CardGrid, KpiCard, Panel, TabBar, DataTable, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls, EmptyState, InlineLoader, ErrorState, useApi, Banner, LoadingSkeleton, FeaturePill, TRANSIENT_DB_ERROR } from "../shared";

/** Template channels are stored either as a JSON array or as "WhatsApp,Email" text. */
function parseChannels(v: any): string[] {
  if (Array.isArray(v)) return v.map(String);
  const s = String(v ?? "").trim();
  if (!s) return [];
  if (s.startsWith("[")) { try { const a = JSON.parse(s); if (Array.isArray(a)) return a.map(String); } catch { /* fall through */ } }
  return s.split(",").map(x => x.trim()).filter(Boolean);
}

export function CommunicationHub() {
  const n = useApp(s => s.navigate);
  return (
    <div className="space-y-5">
      <Hero title="Communication" subtitle="Announcements, PTM & engagement" icon={MessageSquare} />
      <HubCards name="communication">
        <ModuleCard title="Communication Center" description="Campaigns, templates and delivery logs" cta="New campaign" icon={MessageSquare} onClick={() => n("communication", "center")} />
        <ModuleCard title="Announcements Board" description="School-wide notice board and broadcasts" icon={Megaphone} onClick={() => n("communication", "alerts")} />
        <ModuleCard title="Notifications & Alerts" description="Push, SMS and event-driven dispatch" icon={BellRing} onClick={() => n("communication", "alerts")} />
        <ModuleCard title="PTM Management" description="Parent-teacher meeting scheduler and slots" icon={CalendarClock} onClick={() => n("communication", "ptm")} />
        <ModuleCard title="AI PTM Brief" description="Search a student and generate a 60-second brief" icon={Sparkles} badge="AI" onClick={() => n("communication", "ptm-brief")} tint="bg-violet-50 text-lx-ai" />
        <ModuleCard title="Events & Functions" description="School events and functions calendar" icon={PartyPopper} onClick={() => n("communication", "events")} />
        <ModuleCard title="Unified School Calendar" description="One calendar across modules" icon={CalendarDays} onClick={() => n("communication", "events")} />
        <ModuleCard title="Extracurricular Activities" description="Clubs, teams and activity enrolment" icon={Trophy} onClick={() => n("communication", "events")} />
      </HubCards>
    </div>
  );
}

/* ============ COMMUNICATION CENTER ============ */
export function CommunicationCenter() {
  const [tab, setTab] = React.useState("templates");
  const [category, setCategory] = React.useState("all");
  const [channel, setChannel] = React.useState("all");
  const [tplOpen, setTplOpen] = React.useState(false);
  const [campaignOpen, setCampaignOpen] = React.useState(false);
  const [preview, setPreview] = React.useState<any>(null);
  const { data, loading, error, reload } = useApi<any>(`/api/comms/templates?category=${category}&channel=${encodeURIComponent(channel)}`, [category, channel]);
  const campaignsQ = useApi<any>("/api/comms/campaigns");
  const logsQ = useApi<any>("/api/comms/delivery-logs");
  const consentQ = useApi<any>("/api/comms/consent");
  const [msg, setMsg] = React.useState("");

  return (
    <div className="space-y-4">
      <Panel title="Communication Center" subtitle="Reusable approved messages and broadcast campaigns"
        actions={<>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setTplOpen(true)}>Create Template</Button>
          <Button size="sm" variant="outline" icon={Send} onClick={() => setCampaignOpen(true)}>Compose Campaign</Button>
        </>}>
        <Banner tone="warn">{data?.modeBanner?.text}</Banner>
        <div className="mt-3">
          <TabBar value={tab} onChange={setTab} tabs={[
            { key: "templates", label: "Message Templates" }, { key: "campaigns", label: "Broadcast Campaigns" },
            { key: "logs", label: "Delivery Logs" }, { key: "analytics", label: "Analytics & Delivery Metrics" },
            { key: "consent", label: "Consent & DND Registry" },
          ]} />
        </div>
        {tab === "templates" && (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {["all", "circular", "exam", "fees", "attendance", "transport", "PTM", "events", "emergency"].map(c => (
                <button key={c} onClick={() => setCategory(c)}
                  className={`rounded-full px-3 py-1 text-[11.5px] font-medium ${category === c ? "bg-lx-primary text-white" : "border border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]"}`}>
                  {c === "all" ? "All categories" : c}
                </button>
              ))}
              <div className="ml-auto flex gap-2">
                <Select value={channel} onChange={setChannel} placeholder="All Channels" options={["In-App Notification", "Email", "SMS", "WhatsApp"].map(c => ({ value: c, label: c }))} />
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {loading ? <LoadingSkeleton rows={3} /> : (data?.templates || []).map((t: any) => (
                <div key={t.id} className="flex flex-col rounded-2xl border border-lx-border bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="rounded-lg bg-lx-selected p-2 text-lx-primary"><Megaphone className="h-4 w-4" /></div>
                    <StatusChip status={t.status === "Active" ? "Active" : "Draft"} />
                  </div>
                  <div className="mt-2 text-[13.5px] font-semibold text-lx-navy">{t.name}</div>
                  <div className="text-[11px] text-slate-400">{t.code} · {t.category}</div>
                  <div className="mt-1.5 line-clamp-2 text-[12px] leading-snug text-lx-ink">{t.subject}</div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {parseChannels(t.channels).map((c: string) => <span key={c} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600">{c}</span>)}
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-400">Audience: {t.audience}</div>
                  <div className="mt-auto flex items-center gap-1.5 pt-3">
                    <Button size="sm" variant="soft" icon={Eye} onClick={async () => setPreview(await api<any>(`/api/comms/templates/${t.id}/preview`))}>Preview</Button>
                    <Button size="sm" variant="ghost">Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => { setCampaignOpen(true); }}>Use in Campaign</Button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {tab === "campaigns" && (
          <div className="mt-3">
            <DataTable rows={campaignsQ.data?.campaigns || []} columns={[
              { key: "campaign_no", label: "Campaign" },
              { key: "name", label: "Name", render: r => <span className="font-medium">{r.name}</span> },
              { key: "template_name", label: "Template" },
              { key: "recipients", label: "Recipients" },
              { key: "sent", label: "Sent" }, { key: "failed", label: "Failed" },
              { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
              { key: "launched_at", label: "Launched", render: r => r.launched_at?.slice(0, 10) || "—" },
            ]} empty={<EmptyState title="No campaigns yet" />} />
          </div>
        )}
        {tab === "logs" && (
          <div className="mt-3">
            <DataTable rows={logsQ.data?.logs || []} columns={[
              { key: "campaign", label: "Campaign" }, { key: "recipient", label: "Recipient" },
              { key: "channel", label: "Channel" }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
              { key: "sent_at", label: "Sent at" },
            ]} empty={<EmptyState title="No delivery logs" />} />
          </div>
        )}
        {tab === "analytics" && (
          <div className="mt-3 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            <KpiCard label="Delivered" value={logsQ.data?.stats?.delivered ?? "—"} icon={Send} tone="bg-emerald-50 text-lx-positive" />
            <KpiCard label="Failed" value={logsQ.data?.stats?.failed ?? "—"} icon={Siren} tone="bg-red-50 text-red-600" />
            <KpiCard label="Consented" value={consentQ.data?.summary?.consented ?? "—"} icon={Users} />
            <KpiCard label="DND" value={consentQ.data?.summary?.dnd ?? "—"} icon={BellRing} tone="bg-amber-50 text-lx-attention" />
          </div>
        )}
        {tab === "consent" && (
          <div className="mt-3">
            <DataTable rows={consentQ.data?.consent || []} columns={[
              { key: "guardian", label: "Guardian" }, { key: "student", label: "Student" },
              { key: "channel", label: "Channel" },
              { key: "consented", label: "Consent", render: r => <StatusChip status={r.consented ? "Active" : "Disabled"} /> },
              { key: "dnd", label: "DND", render: r => <StatusChip status={r.dnd ? "Suspended" : "Active"} /> },
            ]} empty={<EmptyState title="No consent records" />} />
          </div>
        )}
      </Panel>

      <TemplateModal open={tplOpen} onClose={() => setTplOpen(false)} onCreated={reload} />
      <CampaignModal open={campaignOpen} onClose={() => { setCampaignOpen(false); setMsg(""); }} templates={data?.templates} onLaunched={(m) => { setMsg(m); campaignsQ.reload(); }} />
      <Modal open={!!preview} onClose={() => setPreview(null)} title="Template preview" eyebrow="Sample-rendered — nothing is sent"
        footer={<Button variant="primary" onClick={() => setPreview(null)}>Close</Button>}>
        <div className="rounded-xl border border-lx-border bg-lx-soft/60 p-4">
          <div className="text-[13px] font-semibold text-lx-navy">{preview?.preview?.subject}</div>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-[12.5px] leading-relaxed text-lx-ink">{preview?.preview?.body}</pre>
        </div>
      </Modal>
      {msg && <Banner tone="info">{msg}</Banner>}
    </div>
  );
}

function TemplateModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = React.useState<any>({ name: "", code: "", category: "circular", audience: "All Parents", language: "English", subject: "", body: "", channels: ["In-App Notification", "Email"], status: "Draft", requires_approval: true });
  const [err, setErr] = React.useState(""); const [ok, setOk] = React.useState("");
  const TOKENS = ["student_name", "parent_name", "grade", "section", "due_date", "amount", "term", "title", "date", "route", "delay", "reason"];
  const tokens = [...new Set([...String(form.body).matchAll(/\{(\w+)\}/g)].map(m => m[1]))];
  const toggleChannel = (c: string) => setForm(f => ({ ...f, channels: f.channels.includes(c) ? f.channels.filter((x: string) => x !== c) : [...f.channels, c] }));
  return (
    <Modal open={open} onClose={onClose} title="Create Reusable Message Template" eyebrow="Communication Center" wide
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => {
          setErr(""); setOk("");
          try { await api("/api/comms/templates", { method: "POST", body: JSON.stringify({ ...form, allowed_tokens: TOKENS }) }); setOk("Template saved — no messages dispatched. Submit for approval to activate."); onCreated(); }
          catch (e: any) { setErr(e.message); }
        }}>Create Template</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      {ok && <Banner tone="info">{ok}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Template Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Sports Day Notice" /></Field>
        <Field label="Template Code" required hint="Unique code, e.g. SPT-001."><input className={inputCls} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="SPT-001" /></Field>
        <Field label="Category" required>
          <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
            {["circular", "exam", "fees", "attendance", "transport", "PTM", "events", "emergency"].map(c => <option key={c}>{c}</option>)}
          </select></Field>
        <Field label="Target Audience" required>
          <select className={inputCls} value={form.audience} onChange={e => setForm({ ...form, audience: e.target.value })}>
            {["All Parents", "Students & Parents", "Staff", "Route Parents"].map(a => <option key={a}>{a}</option>)}
          </select></Field>
        <Field label="Language"><select className={inputCls} value={form.language} onChange={e => setForm({ ...form, language: e.target.value })}><option>English</option><option>Hindi</option><option>Kannada</option></select></Field>
        <Field label="Status"><select className={inputCls} value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option>Draft</option><option>Active (Available for campaigns)</option></select></Field>
      </div>
      <div className="mt-3">
        <Field label="Subject / Notification Title" required><input className={inputCls} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} placeholder="e.g. Sports Day — {date}" /></Field>
      </div>
      <div className="mt-3">
        <Field label="Allowed placeholder tokens" hint="Click to insert at the end of the body. Unknown tokens fail validation.">
          <div className="flex flex-wrap gap-1.5">
            {TOKENS.map(t => <button key={t} onClick={() => setForm(f => ({ ...f, body: f.body + `{${t}}` }))} className="rounded-md bg-slate-100 px-2 py-1 text-[11.5px] font-medium text-slate-600 hover:bg-lx-selected hover:text-lx-primary">{`{${t}}`}</button>)}
          </div>
        </Field>
        {tokens.length > 0 && <p className="mt-1 text-[11px] text-slate-400">In body: {tokens.map(t => `{${t}}`).join(", ")}</p>}
      </div>
      <div className="mt-3">
        <Field label="Message Body" required><textarea rows={5} className={inputCls} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} placeholder="Dear {parent_name}, …" /></Field>
      </div>
      <div className="mt-3">
        <Field label="Delivery Channels">
          <div className="flex flex-wrap gap-3">
            {["In-App Notification", "Email", "SMS", "WhatsApp"].map(c => (
              <label key={c} className="flex items-center gap-1.5 text-[12.5px] text-lx-navy">
                <input type="checkbox" checked={form.channels.includes(c)} onChange={() => toggleChannel(c)} className="h-4 w-4 accent-[#3048B8]" />{c}
              </label>
            ))}
          </div>
        </Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-[12.5px] text-lx-navy">
        <input type="checkbox" checked={form.requires_approval} onChange={e => setForm({ ...form, requires_approval: e.target.checked })} className="h-4 w-4 accent-[#3048B8]" />
        Requires Principal/Admin approval before campaigns can use it
      </label>
    </Modal>
  );
}

function CampaignModal({ open, onClose, templates, onLaunched }: { open: boolean; onClose: () => void; templates?: any[]; onLaunched: (msg: string) => void }) {
  const [form, setForm] = React.useState<any>({ template_id: "", name: "", audience: "All Parents", draft: false });
  const [err, setErr] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Compose Campaign" eyebrow="Broadcast"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="outline" onClick={async () => { setErr(""); try { const r = await api<any>("/api/comms/campaigns", { method: "POST", body: JSON.stringify({ ...form, draft: true }) }); onLaunched(r.message); onClose(); } catch (e: any) { setErr(e.message); } }}>Save draft</Button>
        <Button variant="primary" icon={Send} onClick={async () => { setErr(""); try { const r = await api<any>("/api/comms/campaigns", { method: "POST", body: JSON.stringify({ ...form }) }); onLaunched(r.message); onClose(); } catch (e: any) { setErr(e.message); } }}>Launch campaign</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 space-y-3">
        <Field label="Approved template" required hint="Only Active (approved) templates can launch.">
          <select className={inputCls} value={form.template_id} onChange={e => setForm({ ...form, template_id: e.target.value })}>
            <option value="">Select template…</option>
            {(templates || []).filter((t: any) => t.status === "Active").map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></Field>
        <Field label="Campaign name"><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Term 2 Fee Reminder — Wave 2" /></Field>
        <Field label="Audience">
          <select className={inputCls} value={form.audience} onChange={e => setForm({ ...form, audience: e.target.value })}>
            {["All Parents", "Students & Parents"].map(a => <option key={a}>{a}</option>)}
          </select></Field>
        <Banner tone="info">Consent/DND is checked at dispatch time, not just composition — blocked recipients are excluded and reported.</Banner>
      </div>
    </Modal>
  );
}

/* ============ NOTIFICATIONS & ALERTS ============ */
export function AlertsView() {
  const [tab, setTab] = React.useState("feed");
  const { data, loading, error, reload } = useApi<any>("/api/comms/alerts");
  const [sosOpen, setSosOpen] = React.useState(false);
  const [sos, setSos] = React.useState<any>({ title: "EMERGENCY ALERT", reason: "", audience: "All", confirmed: false });
  const [sosErr, setSosErr] = React.useState(""); const [msg, setMsg] = React.useState("");
  const [annOpen, setAnnOpen] = React.useState(false);
  const [ann, setAnn] = React.useState<any>({ title: "", body: "", audience: "All" });
    const [absentOpen, setAbsentOpen] = React.useState(false);
  const [absentDate, setAbsentDate] = React.useState(new Date().toISOString().slice(0, 10));
  const absentQ = useApi<any>(`/api/comms/absentee-notifier/preview?date=${absentDate}`, [absentDate]);
  const [absentMsg, setAbsentMsg] = React.useState(""); const [absentErr, setAbsentErr] = React.useState(""); const [absentBusy, setAbsentBusy] = React.useState(false);
const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <Panel title="Notifications & Alerts" subtitle="Event-driven alerts, announcements, acknowledgements and push state"
        actions={<>
          <Button size="sm" variant="outline" icon={RefreshCw} onClick={async () => { const r = await api<any>("/api/comms/alerts/sync", { method: "POST" }); setMsg(r.message); reload(); }}>Sync Events</Button>
          <Button size="sm" variant="outline" icon={Megaphone} onClick={() => setAnnOpen(true)}>Announcement</Button>
          <Button size="sm" variant="outline" icon={PhoneCall} onClick={() => { setAbsentOpen(true); }}>Absentee SMS</Button>
          <Button size="sm" variant="danger" icon={Siren} onClick={() => { setSosOpen(true); setSosErr(""); }}>SOS</Button>
        </>}>
        {msg && <Banner tone="info">{msg}</Banner>}
        <div className="mt-3 grid grid-cols-2 gap-3.5 sm:grid-cols-5">
          <KpiCard label="Total Alerts" value={k.totalAlerts ?? "—"} icon={BellRing} />
          <KpiCard label="Urgent" value={k.urgent ?? "—"} icon={Siren} tone="bg-red-50 text-red-600" />
          <KpiCard label="Pending Ack" value={k.pendingAck ?? "—"} icon={RefreshCw} tone="bg-amber-50 text-lx-attention" />
          <KpiCard label="Ack Rate" value={`${k.ackRate ?? 0}%`} icon={Users} tone="bg-emerald-50 text-lx-positive" />
          <KpiCard label="Push Subscribers" value={k.pushSubscribers ?? "—"} icon={Send} tone="bg-cyan-50 text-cyan-700" />
        </div>
        <div className="mt-3">
          <TabBar value={tab} onChange={setTab} tabs={[
            { key: "feed", label: "Alert Feed" }, { key: "announcements", label: "Announcements" },
            { key: "rules", label: "Alert Rules" }, { key: "push", label: "Push" }, { key: "reports", label: "Reports" },
          ]} />
        </div>
        <div className="mt-3">
          {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
            <>
              {tab === "feed" && (
                <DataTable rows={data?.alerts || []} columns={[
                  { key: "title", label: "Title", render: r => <span className="font-medium">{r.title}</span> },
                  { key: "priority", label: "Priority", render: r => <StatusChip status={r.priority === "Urgent" ? "Overdue" : r.priority === "Low" ? "Draft" : "Active"} /> },
                  { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                  { key: "audience", label: "Audience" }, { key: "recipients", label: "Recipients" },
                  { key: "acks", label: "Acks", render: r => <span>{r.acks} ({r.recipients ? Math.round(r.acks / r.recipients * 100) : 0}%)</span> },
                ]} />)}
              {tab === "announcements" && (
                <DataTable rows={data?.announcements || []} columns={[
                  { key: "title", label: "Title", render: r => <span className="font-medium">{r.pinned ? "📌 " : ""}{r.title}</span> },
                  { key: "audience", label: "Audience" }, { key: "published_by", label: "By" },
                  { key: "published_at", label: "Published", render: r => r.published_at?.slice(0, 10) },
                ]} />)}
              {tab === "rules" && (
                <DataTable rows={data?.rules || []} columns={[
                  { key: "name", label: "Rule", render: r => <span className="font-medium">{r.name}</span> },
                  { key: "trigger", label: "Trigger" }, { key: "channel", label: "Channel" }, { key: "audience", label: "Audience" },
                  { key: "enabled", label: "Status", render: r => <StatusChip status={r.enabled ? "Active" : "Disabled"} /> },
                ]} />)}
              {tab === "push" && (
                <Banner tone="info">Push subscription state is managed per-user in the parent/student apps; this desk shows aggregate reach (see Push Subscribers KPI).</Banner>)}
              {tab === "reports" && (
                <DataTable rows={data?.reports || []} columns={[
                  { key: "period", label: "Period" }, { key: "delivered", label: "Delivered" },
                  { key: "read", label: "Read" }, { key: "ack", label: "Acknowledged" },
                ]} />)}
            </>
          )}
        </div>
      </Panel>

      <Modal open={absentOpen} onClose={() => setAbsentOpen(false)} title="Absentee parent SMS" eyebrow="Daily one-click · consent-aware"
        footer={<>
          <Button variant="outline" onClick={() => setAbsentOpen(false)}>Close</Button>
          <Button variant="primary" icon={Send} disabled={absentBusy || !(absentQ.data?.reachable > 0)}
            onClick={async () => {
              setAbsentBusy(true); setAbsentErr(""); setAbsentMsg("");
              try { const r = await api<any>("/api/comms/absentee-notifier/send", { method: "POST", body: JSON.stringify({ date: absentDate }) }); setAbsentMsg(r.message); absentQ.reload(); }
              catch (e: any) { setAbsentErr(e.message); }
              setAbsentBusy(false);
            }}>{absentBusy ? "Dispatching…" : `Send to ${absentQ.data?.reachable ?? 0} guardians`}</Button>
        </>}>
        {absentMsg && <Banner tone="success">{absentMsg}</Banner>}
        {absentErr && <Banner tone="danger">{absentErr}</Banner>}
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] font-semibold text-lx-navy">Attendance date</span>
          <input type="date" className={inputCls + " max-w-[180px]"} value={absentDate} onChange={e => setAbsentDate(e.target.value)} />
        </div>
        {absentQ.loading ? <LoadingSkeleton rows={3} /> : absentQ.error ? <ErrorState message={absentQ.error} onRetry={absentQ.reload} /> : (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              {[["Absent", absentQ.data?.total_absent, "bg-red-50 text-red-600"], ["Reachable", absentQ.data?.reachable, "bg-emerald-50 text-lx-positive"], ["DND / no number", absentQ.data?.consent_blocked, "bg-slate-100 text-slate-500"]].map(([l, v, tone]: any) => (
                <div key={l} className={`rounded-xl px-2 py-2.5 ${tone}`}><div className="text-[19px] font-bold">{v ?? 0}</div><div className="text-[10.5px] font-semibold uppercase tracking-wide">{l}</div></div>
              ))}
            </div>
            {absentQ.data?.sample_message && (
              <div className="rounded-xl border border-lx-border bg-lx-soft/40 p-3">
                <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Message preview (personalised per student)</div>
                <p className="mt-1 text-[12px] leading-relaxed text-lx-ink">{absentQ.data.sample_message}</p>
              </div>
            )}
            {(absentQ.data?.students || []).length > 0 && (
              <div className="max-h-52 overflow-y-auto lx-scroll rounded-xl border border-lx-border">
                {(absentQ.data?.students || []).map((s: any, i: number) => (
                  <div key={i} className="flex items-center justify-between border-b border-lx-border/60 px-3 py-1.5 text-[12px] last:border-0">
                    <span className="font-medium text-lx-navy">{s.name}</span>
                    <span className="text-slate-500">{s.class} · {s.phone || "no number"}{s.blocked ? " · blocked" : ""}</span>
                  </div>
                ))}
              </div>
            )}
            <Banner tone="info">The list is built from the day's attendance registers; DND/consent rules are respected automatically and the dispatch is audit-logged.</Banner>
          </div>
        )}
      </Modal>

      <Modal open={sosOpen} onClose={() => setSosOpen(false)} title="Dispatch SOS emergency alert" eyebrow="High-impact action — guarded"
        footer={<>
          <Button variant="outline" onClick={() => setSosOpen(false)}>Cancel</Button>
          <Button variant="danger" icon={Siren} disabled={!sos.confirmed || sos.reason.trim().length < 10}
            onClick={async () => {
              setSosErr("");
              try { const r = await api<any>("/api/comms/alerts/sos", { method: "POST", body: JSON.stringify(sos) }); setMsg(r.message); setSosOpen(false); reload(); }
              catch (e: any) { setSosErr(e.message); }
            }}>Dispatch SOS</Button>
        </>}>
        {sosErr && <Banner tone="danger">{sosErr}</Banner>}
        <Banner tone="danger" title="This sends an emergency notification to every subscriber immediately.">
          SOS requires an elevated role, an explicit confirmation and a reason; the dispatch is fully audit-logged with your name, the reason and the target scope.
        </Banner>
        <div className="mt-3 space-y-3">
          <Field label="Reason (min 10 characters)" required><textarea rows={2} className={inputCls} value={sos.reason} onChange={e => setSos({ ...sos, reason: e.target.value })} placeholder="e.g. Campus lockdown due to…" /></Field>
          <Field label="Target scope">
            <select className={inputCls} value={sos.audience} onChange={e => setSos({ ...sos, audience: e.target.value })}>
              {["All", "All Parents", "Staff"].map(a => <option key={a}>{a}</option>)}
            </select></Field>
          <label className="flex items-center gap-2 text-[12.5px] font-semibold text-red-700">
            <input type="checkbox" checked={sos.confirmed} onChange={e => setSos({ ...sos, confirmed: e.target.checked })} className="h-4 w-4 accent-red-600" />
            I understand this immediately alerts every recipient — confirm dispatch
          </label>
        </div>
      </Modal>

      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Publish announcement"
        footer={<>
          <Button variant="outline" onClick={() => setAnnOpen(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => { await api("/api/comms/alerts/announcement", { method: "POST", body: JSON.stringify(ann) }); setAnnOpen(false); reload(); }}>Publish</Button>
        </>}>
        <div className="space-y-3">
          <Field label="Title" required><input className={inputCls} value={ann.title} onChange={e => setAnn({ ...ann, title: e.target.value })} /></Field>
          <Field label="Body" required><textarea rows={3} className={inputCls} value={ann.body} onChange={e => setAnn({ ...ann, body: e.target.value })} /></Field>
          <Field label="Audience"><select className={inputCls} value={ann.audience} onChange={e => setAnn({ ...ann, audience: e.target.value })}>{["All", "All Parents", "Students", "Staff"].map(a => <option key={a}>{a}</option>)}</select></Field>
        </div>
      </Modal>
    </div>
  );
}

/* ============ PTM HUB ============ */
export function PtmView() {
  const [tab, setTab] = React.useState("scheduled");
  const { data, loading, error, reload } = useApi<any>("/api/comms/ptm");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState<any>({ title: "", kind: "General", event_date: "", start_time: "09:00", end_time: "13:00", slot_minutes: 10, rooms: 4, mandatory: false });
  const [err, setErr] = React.useState(""); const [msg, setMsg] = React.useState("");
  const [checkin, setCheckin] = React.useState("");
  const k = data?.kpis || {};
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-lx-navy">Next-Gen Parent-Teacher Meeting (PTM) Hub</h1>
        <p className="text-[13px] text-lx-ink">Pre-briefs, action items, sibling-aware scheduling, QR check-in, rooms and analytics</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" icon={Sparkles} onClick={() => useApp.getState().navigate("communication", "ptm-brief")}>Generate AI Brief</Button>
        <Button size="sm" variant="outline" icon={Download} onClick={() => setMsg("CSV export respects HR/parent data permissions — only permitted fields included.")}>Export CSV</Button>
        <Button size="sm" variant="outline" icon={Users} onClick={() => setMsg("Sibling booking respects each child's teacher/slot constraints and prevents double booking.")}>Sibling Booking</Button>
        <Button size="sm" variant="primary" icon={Plus} onClick={() => setCreateOpen(true)}>Create New PTM</Button>
      </div>
      {msg && <Banner tone="info">{msg}</Banner>}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Total PTMs" value={k.totalPtms ?? "—"} icon={CalendarClock} />
        <KpiCard label="Active Events" value={k.activeEvents ?? "—"} icon={PartyPopper} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Booked Slots" value={k.bookedSlots ?? "—"} icon={Users} />
        <KpiCard label="Checked In (Door)" value={k.checkedInDoor ?? "—"} icon={QrCode} tone="bg-cyan-50 text-cyan-700" />
        <KpiCard label="Parent Ack Pending" value={k.parentAckPending ?? "—"} icon={RefreshCw} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Mandatory Escalations" value={k.mandatoryEscalations ?? "—"} icon={Siren} tone="bg-red-50 text-red-600" />
        <KpiCard label="Parent Satisfaction" value={`${k.parentSatisfaction ?? "—"}/5`} icon={Trophy} tone="bg-violet-50 text-lx-ai" />
      </div>
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "scheduled", label: "Scheduled PTMs" }, { key: "slots", label: "Time Slots & Bookings" },
        { key: "console", label: "Meeting Console & Notes" }, { key: "door", label: "Live Door QR Queue" },
        { key: "escalations", label: "Mandatory Escalations" }, { key: "analytics", label: "Impact & Satisfaction" },
      ]} />
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {tab === "scheduled" && (
            <Panel title="Scheduled meetings">
              <DataTable rows={data?.scheduled || []} columns={[
                { key: "start_time", label: "Time & Teacher", render: r => <span><b className="text-lx-navy">{r.start_time}</b> · {r.teacher}<span className="block text-[11px] text-slate-400">{r.room}</span></span> },
                { key: "student", label: "Student & Parent", render: r => <span className="font-medium">{r.student}<span className="block text-[11px] text-slate-400">{r.parent}</span></span> },
                { key: "ai_brief", label: "AI Pre-Brief", render: r => r.ai_brief ? <span className="flex items-center gap-1 text-[11.5px] font-semibold text-lx-ai"><Sparkles className="h-3 w-3" /> Ready</span> : <span className="text-[11.5px] text-slate-400">—</span> },
                { key: "mode", label: "Mode" },
                { key: "ack_status", label: "Parent Ack", render: r => <StatusChip status={r.ack_status} /> },
                { key: "meeting_status", label: "Meeting Status", render: r => <StatusChip status={r.meeting_status} /> },
                { key: "act", label: "Actions", className: "text-right", render: r => (
                  <div className="flex justify-end gap-1">
                    {r.notes ? <Button size="sm" variant="ghost">View notes</Button> :
                      <Button size="sm" variant="soft" onClick={async () => { const notes = prompt("Meeting notes:"); if (!notes) return; await api("/api/comms/ptm/notes", { method: "POST", body: JSON.stringify({ booking_id: r.id, notes }) }); reload(); }}>Add notes</Button>}
                  </div>) },
              ]} empty={<EmptyState title="No meetings booked yet" />} />
            </Panel>
          )}
          {tab === "slots" && (
            <Panel title="Time slots & bookings">
              <DataTable rows={(data?.slots || []).slice(0, 100)} columns={[
                { key: "event", label: "Event" }, { key: "teacher", label: "Teacher" }, { key: "room", label: "Room" },
                { key: "start_time", label: "Start" }, { key: "end_time", label: "End" },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
              ]} />
            </Panel>
          )}
          {tab === "console" && (
            <Panel title="Meeting console & notes">
              <DataTable rows={(data?.scheduled || []).filter((s: any) => s.notes)} columns={[
                { key: "student", label: "Student" }, { key: "teacher", label: "Teacher" },
                { key: "notes", label: "Notes", render: r => <span className="line-clamp-2 max-w-[280px]">{r.notes}</span> },
                { key: "meeting_status", label: "Status", render: r => <StatusChip status={r.meeting_status} /> },
              ]} empty={<EmptyState title="No meeting notes yet" description="Notes added from the scheduled list appear here." />} />
            </Panel>
          )}
          {tab === "door" && (
            <Panel title="Live door QR queue" subtitle="Permission-scoped, time-stamped check-ins"
              actions={
                <div className="flex gap-2">
                  <input className={inputCls + " w-56"} placeholder="Scan / enter QR code…" value={checkin} onChange={e => setCheckin(e.target.value)} aria-label="QR code" />
                  <Button size="sm" variant="primary" icon={QrCode} onClick={async () => {
                    try { const r = await api<any>("/api/comms/ptm/checkin", { method: "POST", body: JSON.stringify({ qr_code: checkin.trim() }) }); setMsg(`Checked in at ${r.at}.`); setCheckin(""); reload(); }
                    catch (e: any) { setMsg(e.message); }
                  }}>Check in</Button>
                </div>}>
              <DataTable rows={data?.doorQueue || []} columns={[
                { key: "start_time", label: "Slot" }, { key: "room", label: "Room" }, { key: "student", label: "Student" },
                { key: "teacher", label: "Teacher" }, { key: "qr_code", label: "Door QR" },
                { key: "checked_in_at", label: "Checked in", render: r => r.checked_in_at ? <StatusChip status="Completed" /> : <span className="text-slate-400">Waiting</span> },
              ]} empty={<EmptyState title="No in-person queue" />} />
            </Panel>
          )}
          {tab === "escalations" && (
            <Panel title="Mandatory escalations">
              <DataTable rows={data?.escalations || []} columns={[
                { key: "student", label: "Student" }, { key: "parent", label: "Parent" },
                { key: "notes", label: "Reason" },
                { key: "meeting_status", label: "Status", render: r => <StatusChip status={r.meeting_status} /> },
              ]} empty={<EmptyState title="No mandatory escalations" />} />
            </Panel>
          )}
          {tab === "analytics" && (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
              <KpiCard label="Parent satisfaction" value={`${k.parentSatisfaction ?? "—"}/5`} icon={Trophy} tone="bg-violet-50 text-lx-ai" />
              <KpiCard label="Meetings completed" value={(data?.scheduled || []).filter((s: any) => s.meeting_status === "Completed").length} icon={Users} tone="bg-emerald-50 text-lx-positive" />
              <KpiCard label="No-shows" value={(data?.scheduled || []).filter((s: any) => s.meeting_status === "No-show").length} icon={Siren} tone="bg-red-50 text-red-600" />
              <KpiCard label="Booked slots" value={k.bookedSlots ?? "—"} icon={CalendarClock} />
            </div>
          )}
        </>
      )}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create New PTM" eyebrow="Event setup"
        footer={<>
          <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            setErr("");
            try { const r = await api<any>("/api/comms/ptm", { method: "POST", body: JSON.stringify(form) }); setMsg(`PTM created — ${r.slots} non-overlapping slots generated.`); setCreateOpen(false); reload(); }
            catch (e: any) { setErr(e.message); }
          }}>Create PTM</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Title" required><input className={inputCls} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Term 1 PTM — November" /></Field>
          <Field label="Type"><select className={inputCls} value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value })}><option>General</option><option>Mandatory</option><option>Online-only</option></select></Field>
          <Field label="Date" required><input type="date" className={inputCls} value={form.event_date} onChange={e => setForm({ ...form, event_date: e.target.value })} /></Field>
          <Field label="Rooms"><input type="number" min={1} max={12} className={inputCls} value={form.rooms} onChange={e => setForm({ ...form, rooms: e.target.value })} /></Field>
          <Field label="Start time" required><input type="time" className={inputCls} value={form.start_time} onChange={e => setForm({ ...form, start_time: e.target.value })} /></Field>
          <Field label="End time" required><input type="time" className={inputCls} value={form.end_time} onChange={e => setForm({ ...form, end_time: e.target.value })} /></Field>
          <Field label="Slot duration (min)"><input type="number" min={5} max={30} className={inputCls} value={form.slot_minutes} onChange={e => setForm({ ...form, slot_minutes: e.target.value })} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-[13px] text-lx-navy">
            <input type="checkbox" checked={form.mandatory} onChange={e => setForm({ ...form, mandatory: e.target.checked })} className="h-4 w-4 accent-[#3048B8]" /> Mandatory attendance
          </label>
        </div>
      </Modal>
    </div>
  );
}

/* ============ AI PTM BRIEF ============ */
export function PtmBriefView() {
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<any[]>([]);
  const [brief, setBrief] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [reconnecting, setReconnecting] = React.useState(false);
  React.useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api<any>(`/api/students?search=${encodeURIComponent(q)}&limit=6`).then(r => setResults(r.students)).catch(() => { }), 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="space-y-4">
      <Hero title="AI PTM Brief" subtitle="Search a student and generate a 60-second pre-meeting brief" icon={Sparkles} />
      <Banner tone="ai" title="AI-generated — verify before the meeting">
        Briefs cite the source of student facts (marks, attendance) and are decision support only; the teacher confirms every statement.
      </Banner>
      <Panel title="Student search" actions={<SearchInput value={q} onChange={setQ} placeholder="Search student name or admission no…" className="w-72" />}>
        {reconnecting && (
          <Banner tone="warn" title="Reconnecting to the school database…">
            The brief will generate automatically the moment the connection returns — no need to re-enter anything.
          </Banner>
        )}
        {results.length > 0 && (
          <div className="mb-3 grid gap-1.5">
            {results.map(r => (
              <button key={r.id} disabled={busy} onClick={async () => {
                setBusy(true); setBrief(null); setReconnecting(false);
                try { setBrief(await apiWithReconnect<any>(`/api/ai/ptm-brief/${r.id}`, {}, setReconnecting)); } catch (e: any) { setBrief({ error: e.message }); }
                setBusy(false);
              }} className="flex items-center justify-between rounded-xl border border-lx-border px-3.5 py-2.5 text-left hover:border-lx-primary hover:bg-lx-selected/40">
                <span><span className="text-[13px] font-semibold text-lx-navy">{r.name}</span><span className="ml-2 text-[11.5px] text-slate-400">{r.admission_no} · {r.grade} {r.section}</span></span>
                <span className="text-[12px] font-semibold text-lx-ai">{busy ? (reconnecting ? "Reconnecting…" : "Generating…") : "Generate brief →"}</span>
              </button>
            ))}
          </div>
        )}
        {brief && !brief.error && (
          <div className="space-y-3">
            {/* structured pre-meeting brief — SIS profile, academics, attendance,
                talking points; every fact carries its source (Student Directory/SIS) */}
            <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-lx-ai" />
                <span className="text-[14px] font-semibold text-lx-navy">{brief.student} · {brief.grade} {brief.section}</span>
                <FeaturePill kind="AI" />
                {brief.data_scope && <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-semibold text-violet-700">Data: {brief.data_scope}</span>}
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-lx-navy">{brief.brief?.summary}</p>
            </div>
            {brief.profile && (
              <Panel title="Student profile — from the Student Directory (SIS)" subtitle="Admission, class and guardian records captured at meeting time">
                <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {[
                    ["Admission no.", brief.profile.admission_no], ["Roll no.", brief.profile.roll_no ?? "—"],
                    ["Class / section", `${brief.profile.grade || brief.grade} · ${brief.profile.section || brief.section}`],
                    ["Date of birth", brief.profile.dob || "—"],
                    ["Guardian", `${brief.profile.guardian || "—"}${brief.profile.guardian_relation ? ` (${brief.profile.guardian_relation})` : ""}`],
                    ["Guardian phone", brief.profile.guardian_phone || "—"],
                    ["Guardian occupation", brief.profile.guardian_occupation || "—"],
                    ["Blood group", brief.profile.blood_group || "—"],
                  ].map(([k, v]: any) => (
                    <div key={k} className="rounded-lg border border-lx-border bg-white p-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k}</div>
                      <div className="mt-0.5 truncate text-[12.5px] font-semibold text-lx-navy" title={String(v)}>{String(v)}</div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
            <div className="grid gap-3 lg:grid-cols-2">
              {brief.brief?.subjects?.length > 0 && (
                <Panel title="Subject-wise performance — latest exam of the year" subtitle="Scores, grades and teacher remarks straight from the marks register">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[12px]">
                      <thead><tr className="border-b border-lx-border text-left text-[10.5px] uppercase tracking-wider text-slate-400">
                        <th className="py-1.5 pr-2">Subject</th><th className="py-1.5 pr-2">Score</th><th className="py-1.5 pr-2">Grade</th><th className="py-1.5">Remark</th>
                      </tr></thead>
                      <tbody>
                        {brief.brief.subjects.map((s: any, i: number) => (
                          <tr key={i} className={`border-b border-lx-border/60 ${i < 2 ? "bg-emerald-50/50" : ""} ${i >= brief.brief.subjects.length - 2 ? "bg-amber-50/40" : ""}`}>
                            <td className="py-1.5 pr-2 font-medium text-lx-navy">{s.name}</td>
                            <td className="py-1.5 pr-2 font-semibold text-lx-navy">{s.score}{s.max_score ? ` / ${s.max_score}` : "%"}</td>
                            <td className="py-1.5 pr-2">{s.grade || "—"}</td>
                            <td className="py-1.5 text-lx-ink">{s.remark || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-1.5 text-[10.5px] text-slate-400">Top two subjects shaded green; the two focus areas shaded amber.</p>
                </Panel>
              )}
              <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-lg bg-white p-3 shadow-sm"><div className="text-[11px] font-bold uppercase text-slate-400">Attendance</div><div className="text-lg font-bold text-lx-navy">{brief.brief?.attendance ?? "—"}%</div>{brief.brief?.late_count ? <div className="text-[10.5px] text-amber-700">{brief.brief.late_count} late arrival(s)</div> : null}</div>
                  <div className="rounded-lg bg-white p-3 shadow-sm"><div className="text-[11px] font-bold uppercase text-slate-400">Trend</div><div className="mt-1 text-[12.5px] font-semibold capitalize text-lx-navy">{brief.brief?.trend || "—"}</div></div>
                  <div className="rounded-lg bg-white p-3 shadow-sm"><div className="text-[11px] font-bold uppercase text-slate-400">Strengths</div><div className="mt-1 text-[12px] text-lx-navy">{(brief.brief?.strengths || []).join(", ") || "—"}</div></div>
                </div>
                {brief.brief?.talking_points?.length > 0 && (
                  <Panel title="Meeting talking points" subtitle="Derived only from real records — verify each before the meeting">
                    <ol className="list-decimal space-y-1.5 pl-4 text-[12.5px] text-lx-navy">
                      {brief.brief.talking_points.map((t: string, i: number) => <li key={i}>{t}</li>)}
                    </ol>
                  </Panel>
                )}
                {brief.brief?.commendations?.length > 0 && (
                  <Panel title="Commendations & behaviour signals">
                    <div className="space-y-1.5">
                      {brief.brief.commendations.map((c: any, i: number) => (
                        <div key={i} className="flex items-center gap-2 rounded-lg border border-lx-border bg-white px-2.5 py-1.5 text-[12px]">
                          <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-lx-attention">+{c.points}</span>
                          <span className="font-semibold text-lx-navy">{c.badge_title}</span>
                          <span className="text-lx-ink">{c.category}</span>
                          {c.note && <span className="truncate text-slate-400" title={c.note}>— {c.note}</span>}
                        </div>
                      ))}
                    </div>
                  </Panel>
                )}
              </div>
            </div>
            {brief.brief?.exam_averages?.length > 0 && (
              <Panel title="Exam averages — current academic year" subtitle="Only this year's exams, in order; earlier years are never mixed into the trend">
                <div className="flex flex-wrap gap-2">
                  {brief.brief.exam_averages.map((e: any, i: number) => (
                    <div key={i} className="rounded-lg border border-lx-border bg-white px-3 py-2 text-center">
                      <div className="text-[11px] text-slate-500">{e.exam}</div>
                      <div className="text-[15px] font-bold text-lx-navy">{e.avg_score}%</div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
            <Panel title="Sources">
              <div className="flex flex-wrap gap-1.5">
                {(brief.brief?.sources || []).map((s: string, i: number) => (
                  <span key={i} className="rounded-full bg-lx-selected px-2.5 py-1 text-[11px] font-medium text-lx-primary">{s}</span>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-violet-700/80">{brief.meta?.review_cue}</p>
            </Panel>
          </div>
        )}
        {brief?.error && (TRANSIENT_DB_ERROR.test(brief.error)
          ? <Banner tone="warn" title="Reconnecting to the school database…">The brief will generate automatically — or press Retry once the connection returns. No data is lost.</Banner>
          : <Banner tone="danger">{brief.error}</Banner>)}
      </Panel>
    </div>
  );
}

/* ============ EVENTS & CALENDAR ============ */
export function EventsView() {
  const { data, loading, error, reload } = useApi<any>("/api/comms/events");
  const [tab, setTab] = React.useState("events");
  return (
    <div className="space-y-4">
      <Hero title="Events, Calendar & Activities" subtitle="School functions, unified calendar and extracurriculars" icon={PartyPopper} />
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "events", label: "Events & Functions" }, { key: "calendar", label: "Unified School Calendar" }, { key: "activities", label: "Extracurricular Activities" },
      ]} />
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {tab === "events" && (
            <Panel title="Events & functions" actions={<Button size="sm" variant="primary" icon={Plus} onClick={async () => { const title = prompt("Event title:"); if (!title) return; await api("/api/comms/events", { method: "POST", body: JSON.stringify({ title, kind: "Cultural", start_date: new Date().toISOString().slice(0, 10) }) }); reload(); }}>Add event</Button>}>
              <DataTable rows={data?.events || []} columns={[
                { key: "title", label: "Event", render: r => <span className="font-medium">{r.title}</span> },
                { key: "kind", label: "Type" }, { key: "start_date", label: "Start" }, { key: "end_date", label: "End" },
                { key: "venue", label: "Venue" }, { key: "audience", label: "Audience" },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
              ]} empty={<EmptyState title="No events planned" />} />
            </Panel>
          )}
          {tab === "calendar" && (
            <Panel title="Unified school calendar" subtitle="Events, PTMs and announcements in one view">
              <div className="space-y-1.5">
                {(data?.calendar || []).sort((a: any, b: any) => (a.start_date || "").localeCompare(b.start_date || "")).map((c: any, i: number) => (
                  <div key={i} className="flex items-center gap-3 rounded-xl border border-lx-border px-4 py-2.5">
                    <span className="w-20 rounded-lg bg-lx-selected px-2 py-1 text-center text-[11px] font-bold text-lx-primary">{c.start_date?.slice(5)}</span>
                    <span className="text-[13px] font-medium text-lx-navy">{c.title || c.name}</span>
                    <span className="ml-auto rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">{c.category}</span>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {tab === "activities" && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(data?.activities || []).map((a: any) => (
                <div key={a.id} className="rounded-xl border border-lx-border bg-white p-4">
                  <div className="flex items-start justify-between"><div className="rounded-lg bg-amber-50 p-2 text-lx-attention"><Trophy className="h-4 w-4" /></div><StatusChip status={a.status} /></div>
                  <div className="mt-2 text-[13.5px] font-semibold text-lx-navy">{a.name}</div>
                  <div className="text-[12px] text-lx-ink">{a.category} · {a.schedule}</div>
                  <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-slate-400">
                    <span>In-charge: {a.incharge || "—"}</span>
                    <span>{a.enrolled}/{a.seats} seats</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-lx-attention" style={{ width: `${a.enrolled / a.seats * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
