"use client";
// Communication — PDF §17-18: Message Templates (categories/channels/placeholders),
// Broadcast Campaigns (launch with consent/DND + audience preview), Delivery Logs,
// Analytics, Consent & DND registry, Announcements, Notifications & Alerts, PTM hub
// (Scheduled PTM / Time Slots & Bookings / Meeting Console & Notes / Live Door QR Queue /
// Mandatory Evaluations / Impact & Satisfaction Analysis), AI PTM Brief, Unified School
// Calendar, Events & Functions, Extracurricular Activities.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileText, Megaphone, ScrollText, BarChart3, ShieldCheck, Bell, Users2, CalendarDays,
  PartyPopper, Trophy, Zap, Search, Plus, Send, Play, XCircle, QrCode, Brain,
} from "lucide-react";
import { api, fmtDate, fmtDateTime } from "@/lib/school/api";
import { Breadcrumbs, PageHeader } from "@/components/school/shared";
import { KpiCard, TabBar, DataTable, Panel, Chip, Bar, FilterBar, Money } from "@/components/school/hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export function CommunicationDeepView() {
  const [area, setArea] = useState("hub");
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      {area === "hub" && <CommsHub onOpen={setArea} />}
      {area === "center" && <CommunicationCenter />}
      {area === "ptm" && <PtmHub />}
      {area === "calendar" && <UnifiedCalendar />}
      {area === "events" && <EventsArea />}
      {area === "activities" && <ActivitiesArea />}
    </div>
  );
}

function CommsHub({ onOpen }: { onOpen: (a: string) => void }) {
  const analytics = useQuery({ queryKey: ["comms-analytics"], queryFn: () => api<any>("/comms/analytics") });
  const cards = [
    { title: "Communication Center", desc: "Templates, broadcast campaigns, delivery logs, analytics and consent/DND.", icon: <Megaphone className="h-[18px] w-[18px]" />, route: "center", meta: "Templates & campaigns" },
    { title: "PTM Management", desc: "Scheduled PTMs, slots & bookings, meeting console, door QR queue, evaluations.", icon: <Users2 className="h-[18px] w-[18px]" />, route: "ptm", meta: "Next-Gen PTM hub" },
    { title: "Unified School Calendar", desc: "Unified view of holidays, PTMs, exams and events with conflict checks.", icon: <CalendarDays className="h-[18px] w-[18px]" />, route: "calendar", meta: "Unified view" },
    { title: "Events & Functions", desc: "Event setup, registrations, duty roster and check-ins.", icon: <PartyPopper className="h-[18px] w-[18px]" />, route: "events", meta: "Events" },
    { title: "Extracurricular Activities", desc: "Activity catalog, enrollment, attendance and awards.", icon: <Trophy className="h-[18px] w-[18px]" />, route: "activities", meta: "Activities" },
    { title: "Announcements & Alerts", desc: "School announcements board and notification/alert feeds.", icon: <Bell className="h-[18px] w-[18px]" />, route: "center", meta: "Announcements" },
  ];
  const t = analytics.data?.totals || {};
  return (
    <>
      <PageHeader title="Communication" description="Templates, campaigns, PTM, calendar, events and activities — with consent-aware delivery." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Messages sent" value={t.sent ?? "—"} icon={<Send className="h-5 w-5" />} />
        <KpiCard label="Delivered" value={t.delivered ?? "—"} tone="green" sub={t.sent ? `${Math.round((t.delivered / t.sent) * 100)}% rate` : ""} icon={<BarChart3 className="h-5 w-5" />} />
        <KpiCard label="Failed" value={t.failed ?? "—"} tone="red" icon={<XCircle className="h-5 w-5" />} />
        <KpiCard label="DND contacts" value={analytics.data?.consent?.dnd ?? "—"} tone="orange" sub={`of ${analytics.data?.consent?.total ?? 0} registered`} icon={<ShieldCheck className="h-5 w-5" />} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <button key={c.title} onClick={() => onOpen(c.route)}
            className="group bg-white rounded-2xl border border-[#D8E0EF] p-5 text-left hover:shadow-md hover:border-[#4169C9]/40 transition-all flex flex-col min-h-[148px]">
            <div className="w-9 h-9 rounded-xl bg-[#EDF3FF] text-[#4169C9] flex items-center justify-center">{c.icon}</div>
            <p className="mt-3 font-bold text-[14.5px] text-[#182E55]">{c.title}</p>
            <p className="mt-1 text-[12.5px] text-slate-500 leading-relaxed flex-1">{c.desc}</p>
            <span className="mt-3 text-[11px] font-medium text-slate-400">{c.meta}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/* ================= Communication Center ================= */
function CommunicationCenter() {
  const [tab, setTab] = useState("templates");
  return (
    <>
      <PageHeader title="Communication Center" description="Message templates, broadcast campaigns, delivery logs, analytics and the consent/DND registry." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "templates", label: "Message Templates" }, { key: "campaigns", label: "Broadcast Campaigns" },
        { key: "logs", label: "Delivery Logs" }, { key: "analytics", label: "Analytics" },
        { key: "consent", label: "Consent & DND" }, { key: "announcements", label: "Announcements" },
      ]} />
      {tab === "templates" && <Templates />}
      {tab === "campaigns" && <Campaigns />}
      {tab === "logs" && <DeliveryLogs />}
      {tab === "analytics" && <Analytics />}
      {tab === "consent" && <Consent />}
      {tab === "announcements" && <Announcements />}
    </>
  );
}

const CHANNELS = ["WhatsApp", "Email", "App", "SMS"];
function Templates() {
  const [category, setCategory] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["comms-templates", category], queryFn: () => api<any>(`/comms/templates${category ? `?category=${encodeURIComponent(category)}` : ""}`) });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <FilterBar>
        {(data?.categories || []).map((c: string) => (
          <button key={c} onClick={() => setCategory(category === c ? "" : c)}
            className={cn("px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors",
              category === c ? "bg-[#4169C9] text-white border-[#4169C9]" : "bg-white border-[#D8E0EF] text-slate-600")}>{c}</button>
        ))}
        <Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl ml-auto"><Plus className="h-4 w-4 mr-1.5" />New template</Button>
      </FilterBar>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(data?.rows || []).map((t: any) => (
          <Panel key={t.id}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-[14px] text-[#182E55]">{t.name}</p>
                <p className="text-[11.5px] text-slate-400 mt-0.5">{t.code} · {t.audience}</p>
              </div>
              <div className="flex gap-1.5">
                <Chip>{t.channel}</Chip>
                <Chip status={t.status === "approved" ? "ok" : "draft"}>{t.status}</Chip>
              </div>
            </div>
            <div className="mt-3 bg-[#F5F7FB] rounded-xl p-3">
              <p className="text-[12px] font-semibold text-[#182E55]">{t.title}</p>
              <p className="text-[12px] text-slate-600 mt-1 line-clamp-3 leading-relaxed">{t.body}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(Array.isArray(JSON.parse(t.placeholders_json || "[]")) ? JSON.parse(t.placeholders_json) : []).slice(0, 4).map((p: string) => (
                <span key={p} className="text-[10.5px] font-mono bg-[#EDF3FF] text-[#4169C9] px-1.5 py-0.5 rounded">{`{${p}}`}</span>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="outline" className="h-7 rounded-lg border-[#D8E0EF] text-[12px]">Preview</Button>
              <Button size="sm" variant="outline" className="h-7 rounded-lg border-[#D8E0EF] text-[12px]">Edit</Button>
              <Button size="sm" className="h-7 rounded-lg bg-[#4169C9] hover:bg-[#3557b0] text-[12px]"><Send className="h-3 w-3 mr-1" />Use in Campaign</Button>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

function Campaigns() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [launching, setLaunching] = useState<any>(null);
  const { data, isLoading } = useQuery({ queryKey: ["comms-campaigns", status], queryFn: () => api<any>(`/comms/campaigns${status ? `?status=${status}` : ""}`) });
  const launch = async (c: any) => {
    try {
      const r = await api<any>(`/comms/campaigns/${c.id}/launch`, { method: "POST" });
      toast({ title: "Campaign launched", description: `${r.summary.sent} recipients · ${r.summary.dnd_blocked} blocked by DND · ${r.summary.delivered} delivered (sample logged).` });
      setLaunching(null); qc.invalidateQueries({ queryKey: ["comms-campaigns"] }); qc.invalidateQueries({ queryKey: ["comms-analytics"] });
    } catch (e: any) { toast({ title: "Launch failed", description: e.message, variant: "destructive" }); }
  };
  const cancel = async (id: number) => {
    await api(`/comms/campaigns/${id}/cancel`, { method: "POST" });
    toast({ title: "Campaign cancelled" });
    qc.invalidateQueries({ queryKey: ["comms-campaigns"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <TabBar active={status} onChange={setStatus} tabs={[{ key: "", label: "All" }, { key: "sent", label: "Sent" }, { key: "scheduled", label: "Scheduled" }, { key: "draft", label: "Drafts" }, { key: "cancelled", label: "Cancelled" }]} />
      {launching && <LaunchPreview campaign={launching} onLaunch={() => launch(launching)} onClose={() => setLaunching(null)} />}
      <DataTable rows={data?.rows || []} columns={[
        { key: "name", label: "Campaign", render: (r) => (<div><p className="font-semibold text-[#182E55]">{r.name}</p><p className="text-[11px] text-slate-400">{r.template_name}</p></div>) },
        { key: "category", label: "Category", render: (r) => <Chip>{r.category}</Chip> },
        { key: "channels", label: "Channels", render: (r) => <span className="text-[12px]">{JSON.parse(r.channels_json || "[]").join(", ")}</span> },
        { key: "audience", label: "Audience", render: (r) => { const a = JSON.parse(r.audience_json || "{}"); return <span className="text-[12px] text-slate-600">{a.type === "grade" ? a.value : a.type === "section" ? a.value : (a.value || a.type)}</span>; } },
        { key: "recipient_count", label: "Recipients", render: (r) => <span className="font-semibold">{r.recipient_count}</span> },
        { key: "delivery", label: "Delivery", render: (r) => {
          const s = JSON.parse(r.delivery_summary_json || "null");
          return s ? <span className="text-[12px] text-emerald-600 font-medium">{s.delivered} delivered · {s.failed} failed</span> : "—";
        } },
        { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
        { key: "act", label: "Action", render: (r) => ["draft", "scheduled"].includes(r.status) ? (
          <div className="flex gap-1.5">
            <button onClick={() => setLaunching(r)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF3FF] text-[#4169C9] text-[11.5px] font-semibold hover:bg-[#4169C9] hover:text-white"><Play className="h-3 w-3" />Launch</button>
            <button onClick={() => cancel(r.id)} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11.5px] font-semibold">Cancel</button>
          </div>
        ) : "—" },
      ]} />
    </div>
  );
}

function LaunchPreview({ campaign, onLaunch, onClose }: { campaign: any; onLaunch: () => void; onClose: () => void }) {
  return (
    <Panel title={`Launch preview — ${campaign.name}`} actions={<button onClick={onClose} className="text-slate-400 hover:text-slate-600"><XCircle className="h-4 w-4" /></button>}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <KpiCard label="Audience (snapshot)" value={campaign.recipient_count} />
        <KpiCard label="Channels" value={JSON.parse(campaign.channels_json || "[]").join(" + ")} tone="purple" />
        <KpiCard label="Template" value={campaign.template_name} tone="blue" />
        <KpiCard label="Consent check" value="At send time" tone="green" sub="DND overrides audience" />
      </div>
      <p className="text-[12.5px] text-slate-500 leading-relaxed mb-4">
        Launching snapshots the intended recipients and template version, checks consent/DND per contact,
        queues one message per channel and records provider message IDs and delivery status. Duplicate suppression applies.
      </p>
      <Button onClick={onLaunch} className="rounded-xl bg-[#4169C9] hover:bg-[#3557b0]"><Send className="h-4 w-4 mr-1.5" />Confirm launch</Button>
    </Panel>
  );
}

function DeliveryLogs() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["comms-logs", page, status], queryFn: () => api<any>(`/comms/delivery-logs?page=${page}&limit=20${status ? `&status=${status}` : ""}`), placeholderData: (p: any) => p });
  return (
    <div className="space-y-4">
      <TabBar active={status} onChange={(s) => { setStatus(s); setPage(1); }} tabs={[{ key: "", label: "All" }, { key: "delivered", label: "Delivered" }, { key: "failed", label: "Failed" }, { key: "read", label: "Read" }]} />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <DataTable dense rows={data?.rows || []} columns={[
          { key: "campaign_name", label: "Campaign" },
          { key: "recipient", label: "Recipient", render: (r) => <span className="font-mono text-[11.5px]">{r.recipient}</span> },
          { key: "channel", label: "Channel", render: (r) => <Chip>{r.channel}</Chip> },
          { key: "provider_msg_id", label: "Provider ID", render: (r) => <span className="font-mono text-[11px] text-slate-400">{r.provider_msg_id}</span> },
          { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
          { key: "error", label: "Error", render: (r) => r.error || "—" },
          { key: "sent_at", label: "Sent", render: (r) => fmtDateTime(r.sent_at) },
          { key: "delivered_at", label: "Delivered", render: (r) => r.delivered_at ? fmtDateTime(r.delivered_at) : "—" },
        ]} />
      )}
    </div>
  );
}

function Analytics() {
  const { data, isLoading } = useQuery({ queryKey: ["comms-analytics"], queryFn: () => api<any>("/comms/analytics") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const t = data?.totals || {};
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Sent" value={t.sent ?? "—"} icon={<Send className="h-5 w-5" />} />
        <KpiCard label="Delivered" value={t.delivered ?? "—"} tone="green" icon={<BarChart3 className="h-5 w-5" />} />
        <KpiCard label="Read" value={t.read ?? "—"} tone="blue" />
        <KpiCard label="Failed" value={t.failed ?? "—"} tone="red" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="By category">
          <div className="space-y-2.5">
            {(data?.byCategory || []).map((c: any) => (
              <div key={c.category} className="flex items-center gap-3">
                <span className="w-36 text-[12.5px] text-slate-600 truncate">{c.category}</span>
                <div className="flex-1"><Bar pct={(c.n / Math.max(1, data.byCategory[0].n)) * 100} /></div>
                <span className="text-[12px] font-semibold text-[#182E55] w-8 text-right">{c.n}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="By channel">
          <div className="space-y-2.5">
            {(data?.byChannel || []).map((c: any) => (
              <div key={c.channel} className="flex items-center gap-3">
                <span className="w-24 text-[12.5px] text-slate-600">{c.channel}</span>
                <div className="flex-1"><Bar pct={(c.n / Math.max(1, data.byChannel[0].n)) * 100} tone="purple" /></div>
                <span className="text-[12px] font-semibold text-[#182E55] w-8 text-right">{c.n}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Consent() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["comms-consent", search, filter], queryFn: () => api<any>(`/comms/consent?search=${encodeURIComponent(search)}${filter ? `&filter=${filter}` : ""}`) });
  const toggle = async (id: number, field: string) => {
    await api(`/comms/consent/${id}/toggle`, { method: "POST", body: { field } });
    qc.invalidateQueries({ queryKey: ["comms-consent"] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const s = data?.summary || {};
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Registry contacts" value={s.total ?? "—"} icon={<ShieldCheck className="h-5 w-5" />} />
        <KpiCard label="WhatsApp consent" value={s.wa ?? "—"} tone="green" />
        <KpiCard label="Email consent" value={s.em ?? "—"} tone="blue" />
        <KpiCard label="SMS consent" value={s.sms ?? "—"} tone="purple" />
        <KpiCard label="DND (all channels)" value={s.dnd ?? "—"} tone="red" />
      </div>
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search contacts…" className="pl-9 h-9 rounded-xl" />
        </div>
        <TabBar active={filter} onChange={setFilter} tabs={[{ key: "", label: "All" }, { key: "dnd", label: "DND" }, { key: "no-whatsapp", label: "No WhatsApp" }]} />
      </FilterBar>
      <DataTable dense rows={data?.rows || []} columns={[
        { key: "name", label: "Contact", render: (r) => <span className="font-semibold text-[#182E55]">{r.name}</span> },
        { key: "phone", label: "Phone", render: (r) => <span className="font-mono text-[11.5px]">{r.phone || "—"}</span> },
        { key: "wa", label: "WhatsApp", render: (r) => <button onClick={() => toggle(r.id, "whatsapp_consent")} className={cn("px-2 py-0.5 rounded-md text-[11px] font-semibold", r.whatsapp_consent ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400")}>{r.whatsapp_consent ? "Consented" : "Off"}</button> },
        { key: "email", label: "Email", render: (r) => <button onClick={() => toggle(r.id, "email_consent")} className={cn("px-2 py-0.5 rounded-md text-[11px] font-semibold", r.email_consent ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400")}>{r.email_consent ? "Consented" : "Off"}</button> },
        { key: "sms", label: "SMS", render: (r) => <button onClick={() => toggle(r.id, "sms_consent")} className={cn("px-2 py-0.5 rounded-md text-[11px] font-semibold", r.sms_consent ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400")}>{r.sms_consent ? "Consented" : "Off"}</button> },
        { key: "dnd", label: "DND", render: (r) => <button onClick={() => toggle(r.id, "dnd")} className={cn("px-2 py-0.5 rounded-md text-[11px] font-semibold", r.dnd ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-400")}>{r.dnd ? "DND ON" : "Off"}</button> },
        { key: "updated_at", label: "Updated", render: (r) => fmtDate(r.updated_at?.slice(0, 10)) },
      ]} />
    </div>
  );
}

function Announcements() {
  const { data, isLoading } = useQuery({ queryKey: ["announcements"], queryFn: () => api<any>("/announcements") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {(data?.rows || data || []).slice(0, 8).map((a: any) => (
        <Panel key={a.id}>
          <div className="flex items-start justify-between gap-2">
            <div><p className="font-bold text-[14px] text-[#182E55]">{a.title}</p>
              <p className="text-[11.5px] text-slate-400 mt-0.5">{a.audience} · by {a.posted_by}</p></div>
            <div className="flex gap-1.5"><Chip status={a.priority === "URGENT" ? "failed" : "submitted"}>{a.priority}</Chip><Chip status={a.status === "PUBLISHED" ? "ok" : "draft"}>{a.status}</Chip></div>
          </div>
          <p className="text-[12.5px] text-slate-600 mt-2 leading-relaxed line-clamp-3">{a.body}</p>
          <p className="text-[11px] text-slate-400 mt-2">{fmtDateTime(a.posted_at)}</p>
        </Panel>
      ))}
    </div>
  );
}

/* ================= PTM Hub ================= */
function PtmHub() {
  const [tab, setTab] = useState("scheduled");
  const [ptm, setPtm] = useState<any>(null);
  const overview = useQuery({ queryKey: ["ptm-overview"], queryFn: () => api<any>("/ptm/overview") });
  if (ptm) return <PtmDetail ptm={ptm} onBack={() => setPtm(null)} />;
  const items = overview.data?.upcoming || [];
  const sat = (overview.data?.satisfaction || []).reduce((m: any, s: any) => ({ ...m, [s.ptm_id]: s }), {});
  return (
    <>
      <PageHeader title="PTM Management" description="Next-Gen Parent–Teacher Meeting hub — scheduling, bookings, console, queue and evaluations." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "scheduled", label: "Scheduled PTM" }, { key: "slots", label: "Time Slots & Bookings" },
        { key: "console", label: "Meeting Console & Notes" }, { key: "queue", label: "Live Door QR Queue" },
        { key: "evaluations", label: "Mandatory Evaluations" }, { key: "impact", label: "Impact & Satisfaction" },
      ]} />
      {tab === "scheduled" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((p: any) => (
            <Panel key={p.id}>
              <div className="flex items-start justify-between">
                <div><p className="font-bold text-[14px] text-[#182E55]">{p.title}</p>
                  <p className="text-[12px] text-slate-500 mt-0.5">{fmtDate(p.ptm_date)} · {p.start_time}–{p.end_time} · {p.venue}</p></div>
                <Chip status={p.status}>{p.status}</Chip>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10.5px] text-slate-400">Grades</p><p className="font-bold text-[13px] text-[#182E55]">{p.grades.length}</p></div>
                <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10.5px] text-slate-400">Slots</p><p className="font-bold text-[13px] text-[#182E55]">{p.slots}</p></div>
                <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10.5px] text-slate-400">Booked</p><p className="font-bold text-[13px] text-emerald-600">{p.booked}</p></div>
                <div className="bg-[#F5F7FB] rounded-xl py-2"><p className="text-[10.5px] text-slate-400">Rating</p><p className="font-bold text-[13px] text-amber-600">{sat[p.id]?.avg_rating ? `★ ${Number(sat[p.id].avg_rating).toFixed(1)}` : "—"}</p></div>
              </div>
              <Button onClick={() => setPtm(p)} variant="outline" className="mt-3 w-full rounded-xl border-[#D8E0EF]">Open PTM detail</Button>
            </Panel>
          ))}
        </div>
      )}
      {tab === "slots" && <PtmSlots ptm={items[0]} />}
      {tab === "console" && <PtmConsole ptm={items.find((p: any) => p.status === "completed") || items[0]} />}
      {tab === "queue" && <PtmQueue ptm={items[0]} />}
      {tab === "evaluations" && <PtmEvaluations ptms={items} />}
      {tab === "impact" && <PtmImpact ptms={items} satisfaction={overview.data?.satisfaction || []} />}
    </>
  );
}

function PtmDetail({ ptm, onBack }: { ptm: any; onBack: () => void }) {
  return (
    <div className="space-y-4">
      <PageHeader title={ptm.title} description={`${fmtDate(ptm.ptm_date)} · ${ptm.start_time}–${ptm.end_time} · ${ptm.venue}`}
        actions={<Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={onBack}>Back to PTM hub</Button>} />
      <TabBar active="slots" onChange={() => {}} tabs={[{ key: "slots", label: "Time Slots & Bookings" }, { key: "notes", label: "Meeting Console & Notes" }]} />
      <PtmSlots ptm={ptm} />
    </div>
  );
}

function PtmSlots({ ptm }: { ptm: any }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<any>(null);
  const { data, isLoading } = useQuery({ queryKey: ["ptm-slots", ptm?.id], queryFn: () => api<any>(`/ptm/${ptm.id}/slots`), enabled: !!ptm });
  const { data: students } = useQuery({ queryKey: ["students-mini"], queryFn: () => api<any>("/students?page=1&limit=5&q=aadhya") });
  if (!ptm) return <Panel>No PTM scheduled.</Panel>;
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const rows = data?.rows || [];
  return (
    <div className="space-y-4">
      <Panel title={`Slots — ${ptm.title} (${rows.length} slots, ${rows.filter((r: any) => r.booked).length} booked)`}>
        <DataTable dense rows={rows.slice(0, 60)} columns={[
          { key: "slot_start", label: "Slot", render: (r) => `${r.slot_start}–${r.slot_end}` },
          { key: "teacher", label: "Teacher", render: (r) => (<div><p className="font-medium text-[#182E55]">{r.teacher}</p><p className="text-[10.5px] text-slate-400">{r.department}</p></div>) },
          { key: "student", label: "Booked for", render: (r) => r.student ? `${r.student} (${r.grade} ${r.section})` : <span className="text-slate-400">Available</span> },
          { key: "qr_code", label: "Door QR", render: (r) => r.qr_code ? <span className="font-mono text-[10.5px] text-[#4169C9] flex items-center gap-1"><QrCode className="h-3.5 w-3.5" />{r.qr_code}</span> : "—" },
          { key: "booking_status", label: "Status", render: (r) => <Chip status={r.booking_status || "available"}>{r.booking_status || "available"}</Chip> },
          { key: "act", label: "Action", render: (r) => !r.booked ? (
            <button onClick={() => setOpen(r)} className="px-2.5 py-1 rounded-lg bg-[#EDF3FF] text-[#4169C9] text-[11.5px] font-semibold hover:bg-[#4169C9] hover:text-white">Book slot</button>
          ) : "—" },
        ]} />
      </Panel>
      {open && <BookSlotDialog slot={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); qc.invalidateQueries({ queryKey: ["ptm-slots", ptm.id] }); }} />}
    </div>
  );
}

function BookSlotDialog({ slot, onClose, onDone }: { slot: any; onClose: () => void; onDone: () => void }) {
  const [studentId, setStudentId] = useState("");
  const [q, setQ] = useState("");
  const { data } = useQuery({ queryKey: ["slot-students", q], queryFn: () => api<any>(`/students?page=1&limit=6${q ? `&q=${encodeURIComponent(q)}` : ""}`) });
  const book = async () => {
    try {
      const r = await api<any>("/ptm/slots/" + slot.id + "/book", { method: "POST", body: { student_id: +studentId } });
      toast({ title: "Slot booked", description: `Door QR ${r.qr_code} issued to the parent.` });
      onDone();
    } catch (e: any) { toast({ title: "Booking failed", description: e.message, variant: "destructive" }); }
  };
  return (
    <Panel title={`Book slot ${slot.slot_start}–${slot.slot_end} with ${slot.teacher}`} actions={<button onClick={onClose} className="text-slate-400 hover:text-slate-600"><XCircle className="h-4 w-4" /></button>}>
      <div className="relative mb-3">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student…" className="pl-9 h-9 rounded-xl" />
      </div>
      <div className="space-y-1.5 mb-4">
        {(data?.rows || []).map((s: any) => (
          <button key={s.id} onClick={() => setStudentId(s.id)}
            className={cn("w-full flex items-center justify-between rounded-xl border px-3.5 py-2 text-left transition-colors",
              studentId === s.id ? "border-[#4169C9] bg-[#EDF3FF]" : "border-[#D8E0EF] hover:border-[#4169C9]/50")}>
            <span className="text-[13px] font-medium text-[#182E55]">{s.full_name}</span>
            <span className="text-[11.5px] text-slate-400">{s.admission_no}</span>
          </button>
        ))}
      </div>
      <Button disabled={!studentId} onClick={book} className="rounded-xl bg-[#4169C9] hover:bg-[#3557b0]">Confirm booking & issue QR</Button>
    </Panel>
  );
}

function PtmConsole({ ptm }: { ptm: any }) {
  const { data, isLoading } = useQuery({ queryKey: ["ptm-notes", ptm?.id], queryFn: () => api<any>(`/ptm/${ptm.id}/notes`), enabled: !!ptm });
  if (!ptm) return <Panel>No completed PTM.</Panel>;
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <PageHeader title="Meeting Console & Notes" description={`${ptm.title} — AI brief + teacher notes kept distinct. Human-authored notes are the record.`} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(data?.rows || []).slice(0, 10).map((n: any) => (
          <Panel key={n.id}>
            <div className="flex items-center justify-between">
              <p className="font-bold text-[14px] text-[#182E55]">{n.student}</p>
              <Chip status="recorded">{n.status}</Chip>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Meeting with {n.teacher || "teacher"} · {fmtDate(n.recorded_at?.slice(0, 10))}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="bg-purple-50/60 border border-purple-100 rounded-xl p-3">
                <p className="text-[11px] font-bold text-[#7456C7] flex items-center gap-1"><Brain className="h-3 w-3" /> AI BRIEF (DRAFT)</p>
                <div className="mt-1.5 space-y-0.5 text-[11.5px] text-slate-600">
                  <p>Attendance: {n.ai_brief?.attendance_pct ?? "—"}%</p>
                  <p>Academics: {n.ai_brief?.academics}</p>
                  <p>Behaviour: {n.ai_brief?.behaviour}</p>
                  <p>Fee: {n.ai_brief?.fee_status}</p>
                </div>
              </div>
              <div className="bg-[#F5F7FB] rounded-xl p-3">
                <p className="text-[11px] font-bold text-[#182E55]">TEACHER NOTES (RECORD)</p>
                <p className="mt-1.5 text-[11.5px] text-slate-600 leading-relaxed">{n.teacher_notes}</p>
                <p className="mt-2 text-[11.5px] font-medium text-[#4169C9]">Agreed: {n.agreed_actions}</p>
              </div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

function PtmQueue({ ptm }: { ptm: any }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["ptm-queue", ptm?.id], queryFn: () => api<any>(`/ptm/${ptm.id}/queue`), enabled: !!ptm, refetchInterval: 15000 });
  if (!ptm) return <Panel>No PTM scheduled.</Panel>;
  const checkin = async (id: number) => {
    await api(`/ptm/bookings/${id}/checkin`, { method: "POST" });
    toast({ title: "Checked in at the door", description: "Parent scanned QR — teacher notified." });
    qc.invalidateQueries({ queryKey: ["ptm-queue", ptm.id] });
  };
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <Panel title={`Live door QR queue — ${ptm.title}`} actions={<span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-600"><span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />Live · auto-refresh</span>}>
      <DataTable dense rows={data?.rows || []} columns={[
        { key: "slot_start", label: "Slot", render: (r) => `${r.slot_start}–${r.slot_end}` },
        { key: "student", label: "Student", render: (r) => <span className="font-medium text-[#182E55]">{r.student || "—"}</span> },
        { key: "teacher", label: "Teacher" },
        { key: "qr_code", label: "QR", render: (r) => <span className="font-mono text-[10.5px] text-[#4169C9]">{r.qr_code}</span> },
        { key: "status", label: "Status", render: (r) => <Chip status={r.status === "completed" ? "matched" : "confirmed"}>{r.status === "completed" ? "checked-in" : r.status}</Chip> },
        { key: "act", label: "Action", render: (r) => r.status !== "completed" ? (
          <button onClick={() => checkin(r.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF3FF] text-[#4169C9] text-[11.5px] font-semibold hover:bg-[#4169C9] hover:text-white"><QrCode className="h-3 w-3" />Simulate door scan</button>
        ) : "—" },
      ]} empty="No bookings in queue" />
    </Panel>
  );
}

function PtmEvaluations({ ptms }: { ptms: any[] }) {
  const [ptmId, setPtmId] = useState(ptms[0]?.id);
  const { data, isLoading } = useQuery({ queryKey: ["ptm-evals", ptmId], queryFn: () => api<any>(`/ptm/${ptmId}/evaluations`), enabled: !!ptmId });
  return (
    <div className="space-y-4">
      <TabBar active={String(ptmId)} onChange={(k) => setPtmId(+k)} tabs={ptms.map((p) => ({ key: String(p.id), label: p.title }))} />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <KpiCard label="Responses" value={data?.avg?.responses ?? 0} />
            <KpiCard label="Average rating" value={data?.avg?.avg_rating ? `★ ${Number(data.avg.avg_rating).toFixed(2)}` : "—"} tone="green" />
            <KpiCard label="Mandatory" value="Required per PTM" tone="purple" />
          </div>
          <DataTable rows={data?.rows || []} columns={[
            { key: "parent_name", label: "Parent" },
            { key: "rating", label: "Rating", render: (r) => <span className="text-amber-600 font-bold">★ {r.rating}</span> },
            { key: "feedback", label: "Feedback" },
            { key: "submitted_at", label: "Submitted", render: (r) => fmtDateTime(r.submitted_at) },
          ]} empty="No evaluations yet" />
        </>
      )}
    </div>
  );
}

function PtmImpact({ ptms, satisfaction }: { ptms: any[]; satisfaction: any[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {ptms.map((p) => {
        const s = satisfaction.find((x: any) => x.ptm_id === p.id);
        return (
          <Panel key={p.id}>
            <p className="font-bold text-[14px] text-[#182E55]">{p.title}</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="bg-[#F5F7FB] rounded-xl py-2.5"><p className="text-[10.5px] text-slate-400">Avg rating</p><p className="text-lg font-bold text-amber-600">{s?.avg_rating ? Number(s.avg_rating).toFixed(2) : "—"}</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2.5"><p className="text-[10.5px] text-slate-400">Responses</p><p className="text-lg font-bold text-[#182E55]">{s?.responses ?? 0}</p></div>
              <div className="bg-[#F5F7FB] rounded-xl py-2.5"><p className="text-[10.5px] text-slate-400">Bookings</p><p className="text-lg font-bold text-[#4169C9]">{p.booked}</p></div>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

/* ================= Unified Calendar ================= */
function UnifiedCalendar() {
  const { data, isLoading } = useQuery({ queryKey: ["calendar-unified"], queryFn: () => api<any>("/calendar/unified") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const groups = [
    { label: "School calendar & holidays", rows: data?.school || [], tone: "blue" as const },
    { label: "PTMs", rows: data?.ptms || [], tone: "purple" as const },
    { label: "Events", rows: data?.events || [], tone: "orange" as const },
    { label: "Examinations", rows: data?.exams || [], tone: "green" as const },
  ];
  return (
    <>
      <PageHeader title="Unified School Calendar" description="One calendar source — holidays, PTMs, events and exams, with conflict detection." />
      {data?.conflicts?.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
          <Zap className="h-4.5 w-4.5 text-amber-500 mt-0.5" />
          <div className="text-[13px] text-amber-800">
            <p className="font-semibold">Scheduling conflicts detected</p>
            {data.conflicts.slice(0, 3).map((c: any) => <p key={c.title}>· {c.title} overlaps with {c.conflicts_with} on {fmtDate(c.event_date)}</p>)}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {groups.map((g) => (
          <Panel key={g.label} title={g.label}>
            <div className="space-y-2">
              {g.rows.slice(0, 10).map((r: any, i: number) => (
                <div key={i} className="flex items-center justify-between bg-[#F5F7FB] rounded-xl px-3.5 py-2.5">
                  <div><p className="text-[13px] font-medium text-[#182E55]">{r.title}</p>
                    <p className="text-[11px] text-slate-400">{fmtDate(r.event_date)}{r.end_date && r.end_date !== r.event_date ? ` → ${fmtDate(r.end_date)}` : ""}</p></div>
                  <Chip>{r.type}</Chip>
                </div>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </>
  );
}

/* ================= Events & Functions ================= */
function EventsArea() {
  const [open, setOpen] = useState<any>(null);
  const { data, isLoading } = useQuery({ queryKey: ["events"], queryFn: () => api<any>("/events") });
  const detail = useQuery({ queryKey: ["event", open?.id], queryFn: () => api<any>(`/events/${open.id}`), enabled: !!open });
  if (open) {
    return (
      <>
        <PageHeader title={detail.data?.event?.title || open.title} description={`${fmtDate(open.event_date)} · ${open.venue} · ${open.category}`}
          actions={<Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setOpen(null)}>Back to events</Button>} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard label="Capacity" value={open.capacity || "∞"} />
          <KpiCard label="Registrations" value={detail.data?.registrations?.length ?? 0} tone="green" />
          <KpiCard label="Registration fee" value={open.registration_fee ? <Money v={open.registration_fee} /> : "Free"} tone="orange" />
          <KpiCard label="Status" value={open.status} tone="purple" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Panel title="Duty roster">
            <div className="space-y-2">
              {(detail.data?.event?.duty_roster || []).map((r: any, i: number) => (
                <div key={i} className="bg-[#F5F7FB] rounded-xl px-3.5 py-2.5">
                  <p className="text-[12px] font-bold text-[#4169C9]">{r.role}</p><p className="text-[12.5px] text-slate-600">{r.staff}</p>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Registrations" className="lg:col-span-2">
            <DataTable dense rows={detail.data?.registrations || []} columns={[
              { key: "registrant", label: "Name" }, { key: "registrant_type", label: "Type", render: (r) => <Chip>{r.registrant_type}</Chip> },
              { key: "count", label: "Guests" }, { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
              { key: "registered_at", label: "Registered", render: (r) => fmtDate(r.registered_at?.slice(0, 10)) },
            ]} empty="No registrations yet" />
          </Panel>
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Events & Functions" description="Event setup, registration, duty roster and check-ins." />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {(data?.rows || []).map((e: any) => (
            <button key={e.id} onClick={() => setOpen(e)} className="bg-white rounded-2xl border border-[#D8E0EF] p-5 text-left hover:shadow-md hover:border-[#4169C9]/40 transition-all">
              <div className="flex items-center justify-between"><Chip>{e.category}</Chip><Chip status="upcoming">{e.status}</Chip></div>
              <p className="mt-2.5 font-bold text-[14.5px] text-[#182E55]">{e.title}</p>
              <p className="text-[12px] text-slate-500 mt-1">{fmtDate(e.event_date)} · {e.venue}</p>
              <p className="text-[12px] text-slate-400 mt-1">{e.registrations} registrations · capacity {e.capacity}</p>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/* ================= Extracurricular Activities ================= */
function ActivitiesArea() {
  const [open, setOpen] = useState<any>(null);
  const { data, isLoading } = useQuery({ queryKey: ["activities"], queryFn: () => api<any>("/activities") });
  const detail = useQuery({ queryKey: ["activity", open?.id], queryFn: () => api<any>(`/activities/${open.id}`), enabled: !!open });
  if (open) {
    return (
      <>
        <PageHeader title={open.name} description={`${open.category} · Coach ${open.coach} · ${open.schedule}`}
          actions={<Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setOpen(null)}>Back to catalog</Button>} />
        <div className="grid grid-cols-3 gap-3">
          <KpiCard label="Enrolled" value={detail.data?.enrollments?.length ?? 0} />
          <KpiCard label="Capacity" value={open.capacity} tone="orange" />
          <KpiCard label="Venue" value={open.venue} tone="purple" />
        </div>
        <Panel title="Enrollment & attendance">
          <DataTable dense rows={detail.data?.enrollments || []} columns={[
            { key: "student", label: "Student", render: (r) => <span className="font-medium text-[#182E55]">{r.student}</span> },
            { key: "grade", label: "Class", render: (r) => `${r.grade} ${r.section}` },
            { key: "attendance_pct", label: "Attendance", render: (r) => <div className="flex items-center gap-2"><Bar pct={r.attendance_pct * 100} tone="green" /><span className="text-[12px] font-semibold">{Math.round(r.attendance_pct * 100)}%</span></div> },
            { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
          ]} empty="No enrollments" />
        </Panel>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Extracurricular Activities" description="Activity catalog with coaches, venues, capacity and enrollment." />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {(data?.rows || []).map((a: any) => (
            <button key={a.id} onClick={() => setOpen(a)} className="bg-white rounded-2xl border border-[#D8E0EF] p-5 text-left hover:shadow-md hover:border-[#4169C9]/40 transition-all">
              <Chip>{a.category}</Chip>
              <p className="mt-2.5 font-bold text-[14.5px] text-[#182E55]">{a.name}</p>
              <p className="text-[12px] text-slate-500 mt-1">{a.schedule}</p>
              <p className="text-[12px] text-slate-400 mt-1">{a.enrolled}/{a.capacity} enrolled · {a.coach}</p>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
