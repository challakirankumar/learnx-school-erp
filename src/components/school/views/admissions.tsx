"use client";
// Admissions — LearnX Admission Management (PDF handoff v1.0 · 16 Oct 2026).
// Screens 1-8: dashboard (quick pills, 4 KPIs, funnel + AI yield, follow-up queue),
// New Application chooser (01/02/03), Send form to family (channels + QR),
// AI paper scanner, Applications table, Pipeline Kanban, All Applicants + Enrol.
import * as React from "react";
import { BarChart3 as BarChart3Ico, UserPlus, Sparkles, CalendarHeart, SlidersHorizontal, RefreshCw, Eye, Ban, ArrowLeft, ArrowRight, FileText, Send, ScanLine, X, Plus, Users, AlertTriangle, Phone, HeartPulse, GraduationCap, MessageCircle, Mail, MessageSquare, Copy, Share2, Printer, Download, QrCode, Loader2, CheckCircle2, Clock, ChevronRight, Inbox, Upload, Brain, CalendarCheck2, Kanban, ClipboardCheck } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { api, ApiError, apiUrl } from "@/lib/school/api";
import {
  Hero, ModuleCard, CardGrid, HubCards, KpiCard, Panel, TabBar, DataTable, Pager, StatusChip, Button,
  Select, SearchInput, Modal, Field, inputCls, EmptyState, InlineLoader, ErrorState, useApi,
  Banner, BarChart, LoadingSkeleton,
} from "../shared";
import { BnrAdmitDialog, BnrEnquiriesTab } from "../bnr-admissions";

// Internal enum keys stay stable; display labels mirror the recording (PDF §22).
export const STAGES = ["Enquiry", "Application", "Document", "Interview", "Offer", "Fee", "Enrolment"];
const STAGE_LABELS: Record<string, string> = {
  Enquiry: "Enquiry", Application: "Application", Document: "Document Verify",
  Interview: "Interview / Test", Offer: "Offer", Fee: "Fee Payment", Enrolment: "Enrollment",
};
const STAGE_COLORS: Record<string, string> = {
  Enquiry: "#64748B", Application: "#4169C9", Document: "#0891B2", Interview: "#21BDA6",
  Offer: "#E9A04B", Fee: "#F97316", Enrolment: "#25B978",
};
const nextStage = (s: string) => STAGES[STAGES.indexOf(s) + 1];

const CHANNELS = [
  { key: "WhatsApp", icon: MessageCircle, field: "Parent Mobile Number", ph: "+91 98765 43210" },
  { key: "SMS", icon: MessageSquare, field: "Parent Mobile Number", ph: "+91 98765 43210" },
  { key: "Email", icon: Mail, field: "Parent Email Address", ph: "family@example.com" },
] as const;

/* ================= SCREEN 1 — ADMISSION MANAGEMENT DASHBOARD ================= */
/* Admissions hub — the four module cards of the original platform */
export function AdmissionsHub() {
  const n = useApp(s => s.navigate);
  return (
    <div className="space-y-5">
      <Hero title="Admissions" subtitle="Enquiry to enrollment pipeline" icon={UserPlus} />
      <HubCards name="admissions">
        <ModuleCard title="Admission Management" description="Enquiries, applications, follow-ups and the stage pipeline" icon={UserPlus} cta="New enquiry" onClick={() => n("admissions", "pipeline", undefined, "Admission Management")} />
        <ModuleCard title="KG Admission" description="AI-assisted kindergarten assessments" icon={Brain} badge="AI" onClick={() => n("admissions", "kg", undefined, "KG Admission")} />
        <ModuleCard title="KG Campus Visits" description="Schedule and manage campus tours" icon={CalendarCheck2} onClick={() => n("admissions", "visits", undefined, "KG Campus Visits")} />
        <ModuleCard title="Admission Settings" description="Pipeline stages, registration fees and quotas" icon={SlidersHorizontal} onClick={() => n("admissions", "settings", undefined, "Admission Settings")} />
      </HubCards>
    </div>
  );
}

/* Admission Management header + one organised navigation row shared by every admissions desk screen:
 * lists (enquiries, applications, applicants) switch in place; pipeline, fee and enrolment are their own desks. */
const ADM_NAV: { key: string; label: string; icon: any; route?: [string, string, string] }[] = [
  { key: "overview", label: "Overview", icon: BarChart3Ico },
  { key: "enquiries", label: "Enquiries", icon: Phone },
  { key: "applications", label: "Applications", icon: FileText },
  { key: "applicants", label: "All Applicants", icon: Users },
  { key: "board", label: "Admission Pipeline", icon: Kanban, route: ["admissions", "board", "Admission Pipeline"] },
  { key: "fee", label: "Admission Fee", icon: QrCode, route: ["admissions", "fee", "Admission Fee"] },
  { key: "enrolment", label: "Enrolment & Allotment", icon: GraduationCap, route: ["admissions", "enrolment", "Enrolment & Allotment"] },
];
export function AdmissionsHeader({ title = "Admission Management", subtitle = "Enquiry to enrolment — every applicant, every stage, in one place.", actions, more, stats }:
  { title?: string; subtitle?: string; actions?: React.ReactNode; more?: { label: string; icon: any; onClick: () => void }[]; stats?: { label: string; value: React.ReactNode }[] }) {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { if (!open) return; const h = () => setOpen(false); window.addEventListener("click", h); return () => window.removeEventListener("click", h); }, [open]);
  return (
    <section className="relative overflow-visible rounded-[24px] text-white shadow-[0_20px_44px_-22px_rgba(14,26,63,0.6)]"
      style={{ background: "radial-gradient(90% 130% at 100% 0%, rgba(58,86,196,0.5) 0%, transparent 60%), linear-gradient(120deg, #0B1636 0%, #13235A 58%, #1B2F7A 100%)" }}>
      <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-[linear-gradient(90deg,transparent,#C8A24A,transparent)]" />
      <div className="relative flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-7">
        <div className="min-w-0">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#E3C47A]">Admissions</div>
          <h1 className="mt-1 text-[24px] font-bold leading-tight tracking-[-0.025em]">{title}</h1>
          <p className="mt-0.5 max-w-2xl text-[13.5px] text-white/70">{subtitle}</p>
        </div>
        {(actions || more?.length) && (
          <div className="flex flex-wrap items-center gap-2">
            {more && more.length > 0 && (
              <div className="relative">
                <button onClick={(e) => { e.stopPropagation(); setOpen(o => !o); }} aria-haspopup="menu" aria-expanded={open}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.07] px-3.5 text-[13px] font-semibold text-white/90 transition-colors hover:bg-white/[0.14]">
                  <SlidersHorizontal className="h-4 w-4" />Desk tools<ChevronRight className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
                </button>
                {open && (
                  <div role="menu" className="absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-xl border border-[#E4E8F1] bg-white p-1 text-[#0B1020] shadow-[0_18px_40px_-16px_rgba(14,26,63,0.45)]">
                    {more.map(m => (
                      <button key={m.label} role="menuitem" onClick={() => { setOpen(false); m.onClick(); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-semibold hover:bg-[#F3F6FC]">
                        <m.icon className="h-4 w-4 text-[#1B2B6E]" />{m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {actions}
          </div>
        )}
      </div>
      {stats && stats.length > 0 && (
        <div className="relative grid grid-cols-2 gap-px overflow-hidden rounded-b-[24px] border-t border-white/10 bg-white/10 sm:grid-cols-4">
          {stats.map(st => (
            <div key={st.label} className="bg-[#0F1C49]/70 px-6 py-3.5 sm:px-7">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-white/55">{st.label}</div>
              <div className="mt-0.5 text-[22px] font-bold tabular-nums tracking-[-0.02em]">{st.value}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
const heroPrimary = "inline-flex h-10 items-center gap-1.5 rounded-xl bg-[linear-gradient(180deg,#D9B65E,#C29A3F)] px-4 text-[13px] font-bold text-[#1A1405] shadow-[0_8px_18px_-8px_rgba(200,162,74,0.7)] transition-transform hover:-translate-y-px";
const heroGhost = "inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.07] px-3.5 text-[13px] font-semibold text-white/90 transition-colors hover:bg-white/[0.14]";
export function AdmissionsNav({ active, onTab, readyToEnrol }: { active: string; onTab?: (t: string) => void; readyToEnrol?: number }) {
  const navigate = useApp(s => s.navigate);
  const ov = useApi<any>(readyToEnrol === undefined ? "/api/admissions/overview" : null);
  const ready = readyToEnrol ?? ov.data?.kpis?.readyToEnrol;
  return (
    <nav aria-label="Admissions sections" className="lx-scroll -mx-1 overflow-x-auto px-1">
      <div className="inline-flex min-w-max items-center gap-1 rounded-2xl border border-lx-border bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        {ADM_NAV.map((t, i) => {
          const on = t.key === active;
          return (
            <React.Fragment key={t.key}>
              {i === 4 && <span className="mx-1 h-6 w-px bg-lx-border" aria-hidden />}
              <button aria-current={on ? "page" : undefined}
                onClick={() => t.route ? navigate(t.route[0], t.route[1], undefined, t.route[2]) : onTab ? onTab(t.key) : navigate("admissions", "pipeline", { tab: t.key }, "Admission Management")}
                className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-[13px] font-semibold transition-colors ${on ? "bg-[#1B2B6E] text-white shadow-sm" : "text-[#3D4A6B] hover:bg-[#EEF2FF]"}`}>
                <t.icon className="h-4 w-4" />{t.label}
                {t.key === "enrolment" && !!ready && <span className={`rounded-full px-1.5 text-[11px] font-bold ${on ? "bg-white/20" : "bg-emerald-100 text-emerald-700"}`}>{ready}</span>}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    </nav>
  );
}

export function AdmissionsPipeline() {
  const navigate = useApp(s => s.navigate);
  const routeParams = useApp(s => s.route.params);
  const ovQ = useApi<any>("/api/admissions/overview");
  const yieldQ = useApi<any>("/api/ai/yield-scores");
  const fuQ = useApi<any>("/api/admissions/followups");
  const [tab, setTab] = React.useState<string>(routeParams?.tab || "overview");
  React.useEffect(() => { if (routeParams?.tab) setTab(routeParams.tab); }, [routeParams?.tab]);
  const [notice, setNotice] = React.useState<{ tone: "info" | "success" | "danger" | "ai"; text: string } | null>(null);
  const [newAppOpen, setNewAppOpen] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [scanOpen, setScanOpen] = React.useState(false);
  const [enqOpen, setEnqOpen] = React.useState(false); // BNR New Enquiry modal (enquiries tab)
  // ADM-02: the KG Campus Visits card opens the Enquiries tab pre-filtered to KG —
  // one list, never a second one.
  const [enqPreset, setEnqPreset] = React.useState<{ grade: string; n: number } | null>(null);
  React.useEffect(() => {
    const g = routeParams?.enquiries_grade;
    if (g) { setTab("enquiries"); setEnqPreset({ grade: String(g), n: Date.now() }); }
  }, [routeParams?.enquiries_grade]); // eslint-disable-line react-hooks/exhaustive-deps

  const runFollowups = async () => {
    setNotice(null);
    try {
      const r = await api<any>("/api/admissions/followups/run", { method: "POST" });
      setNotice({ tone: "info", text: r.message });
      fuQ.reload();
    } catch (e: any) { setNotice({ tone: "danger", text: e.message }); }
  };

  if (ovQ.loading) return <LoadingSkeleton rows={5} />;
  if (ovQ.error) return <ErrorState message={ovQ.error} onRetry={ovQ.reload} />;
  const k = ovQ.data?.kpis || {};

  return (
    <div className="space-y-4">
      <AdmissionsHeader
        stats={tab === "overview" ? [
          { label: "Active applicants", value: k.activePipeline ?? "—" },
          { label: "Enrolled this year", value: k.enrolled ?? "—" },
          { label: "Conversion", value: `${k.conversionRate ?? 0}%` },
          { label: "Ready to enrol", value: k.readyToEnrol ?? 0 },
        ] : undefined}
        more={[
          { label: "Run follow-ups", icon: RefreshCw, onClick: runFollowups },
          { label: "Manual admission entry", icon: FileText, onClick: () => navigate("admissions", "manual", undefined, "Manual Admission Entry") },
          { label: "Admission settings", icon: SlidersHorizontal, onClick: () => navigate("admissions", "settings", undefined, "Admission Settings") },
        ]}
        actions={<>
          <button className={heroGhost} onClick={() => { setTab("enquiries"); setEnqOpen(true); }}><Phone className="h-4 w-4" />New enquiry</button>
          <button className={heroPrimary} onClick={() => setNewAppOpen(true)}><Plus className="h-4 w-4" />New application</button>
        </>} />
      <AdmissionsNav active={tab} onTab={setTab} readyToEnrol={k.readyToEnrol} />

      {notice && <Banner tone={notice.tone === "ai" ? "ai" : notice.tone}>{notice.text}</Banner>}

      {tab === "overview" && <AdmissionsOverview data={ovQ.data} yieldQ={yieldQ} fuQ={fuQ} setTab={setTab}
        onNudged={(msg, bad) => setNotice({ tone: bad ? "danger" : "success", text: msg })} />}

      {tab !== "overview" && <AdmissionTabs tab={tab} setTab={setTab} onNotice={setNotice} enqOpen={enqOpen} setEnqOpen={setEnqOpen} enqPreset={enqPreset} />}

      <NewApplicationModal
        open={newAppOpen}
        onClose={() => setNewAppOpen(false)}
        onManual={() => { setNewAppOpen(false); navigate("admissions", "manual", undefined, "Manual Admission Entry"); }}
        onSend={() => { setNewAppOpen(false); setSendOpen(true); }}
        onScan={() => { setNewAppOpen(false); setScanOpen(true); }}
      />
      <SendFormModal open={sendOpen} onClose={() => setSendOpen(false)} />
      <PaperScannerModal open={scanOpen} onClose={() => setScanOpen(false)} />
    </div>
  );
}

const card = "rounded-[20px] border border-[#E4E8F1] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
function CardHead({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#F0F2F7] px-5 py-4">
      <div className="min-w-0"><h2 className="text-[15px] font-bold tracking-[-0.01em] text-[#0B1020]">{title}</h2>{subtitle && <p className="mt-0.5 text-[12.5px] text-[#6B7790]">{subtitle}</p>}</div>
      {right}
    </div>
  );
}
const linkBtn = "inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E4E8F1] px-2.5 py-1.5 text-[12px] font-semibold text-[#1B2B6E] transition-colors hover:border-[#1B2B6E] hover:bg-[#F5F7FC]";

/* Overview — what needs the desk now, the funnel with stage-to-stage conversion, demand, sources, follow-ups. */
function AdmissionsOverview({ data, yieldQ, fuQ, setTab, onNudged }: { data: any; yieldQ: any; fuQ: any; setTab: (t: string) => void; onNudged: (msg: string, bad?: boolean) => void }) {
  const navigate = useApp(s => s.navigate);
  const at = data?.attention || {};
  const funnel: any[] = (data?.funnel || []).filter((f: any) => f.stage !== "Rejected");
  const max = Math.max(1, ...funnel.map(f => f.count));
  const byGrade: any[] = data?.byGrade || [];
  const sources: any[] = data?.sources || [];
  const srcMax = Math.max(1, ...sources.map(x => x.count));
  const attention = [
    { label: "New enquiries", hint: "Call back and book a visit", n: at.newEnquiries, icon: Phone, tone: "#2B47B8", go: () => setTab("enquiries") },
    { label: "Documents to verify", hint: "Check and move on", n: at.documentsToVerify, icon: ClipboardCheck, tone: "#0891B2", go: () => navigate("admissions", "board", undefined, "Admission Pipeline") },
    { label: "Interviews to score", hint: "Record the result", n: at.interviewsUnscored, icon: CalendarCheck2, tone: "#0F9F8A", go: () => navigate("admissions", "board", undefined, "Admission Pipeline") },
    { label: "Offers awaiting fee", hint: "Collect fee to enable Next", n: at.offersUnpaid, icon: IndianRupee, tone: "#D9822B", go: () => navigate("admissions", "board", undefined, "Admission Pipeline") },
    { label: "Idle 14+ days", hint: "Nudge these families", n: at.idle14, icon: Clock, tone: "#C2410C", go: () => setTab("applications") },
  ];
  return (
    <div className="space-y-4">
      {/* Needs attention */}
      <section className={card}>
        <CardHead title="Needs attention today" subtitle="Each tile opens the right list or board" />
        <div className="grid gap-px overflow-hidden rounded-b-[20px] bg-[#F0F2F7] sm:grid-cols-2 xl:grid-cols-5">
          {attention.map(a => (
            <button key={a.label} onClick={a.go} className="group flex items-start gap-3 bg-white px-5 py-4 text-left transition-colors hover:bg-[#F8FAFE]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: a.tone + "14", color: a.tone }}><a.icon className="h-[18px] w-[18px]" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[22px] font-bold leading-none tabular-nums text-[#0B1020]">{a.n ?? 0}</span>
                <span className="mt-1 block text-[13px] font-semibold leading-snug text-[#0B1020]">{a.label}</span>
                <span className="block text-[11.5px] leading-snug text-[#8090AE]">{a.hint}</span>
              </span>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#C3CCE0] transition-colors group-hover:text-[#1B2B6E]" />
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        {/* Funnel */}
        <section className={card}>
          <CardHead title="Admission funnel" subtitle="Applicants at each stage, and how many carry on to the next"
            right={<button className={linkBtn} onClick={() => navigate("admissions", "board", undefined, "Admission Pipeline")}>Open pipeline<ChevronRight className="h-3.5 w-3.5" /></button>} />
          <ol className="space-y-2.5 px-5 py-4">
            {funnel.map((f, i) => {
              const color = STAGE_COLORS[f.stage] || "#64748B";
              const next = funnel[i + 1];
              const later = funnel.slice(i + 1).reduce((a, x) => a + x.count, 0);
              const conv = i < funnel.length - 1 && f.count + later > 0 ? Math.round((later / (f.count + later)) * 100) : null;
              return (
                <li key={f.stage} className="grid grid-cols-[130px_minmax(0,1fr)_64px] items-center gap-3">
                  <span className="flex items-center gap-2 text-[12.5px] font-semibold text-[#334155]"><span className="h-2 w-2 rounded-full" style={{ background: color }} />{STAGE_LABELS[f.stage] || f.stage}</span>
                  <span className="relative h-7 overflow-hidden rounded-lg bg-[#F3F5FA]">
                    <span className="absolute inset-y-0 left-0 rounded-lg transition-all" style={{ width: `${Math.max(4, (f.count / max) * 100)}%`, background: `linear-gradient(90deg, ${color}, ${color}CC)` }} />
                    {f.count / max >= 0.12
                      ? <span className="absolute inset-y-0 left-2.5 flex items-center text-[12px] font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)]">{f.count}</span>
                      : <span className="absolute inset-y-0 flex items-center text-[12px] font-bold text-[#334155]" style={{ left: `calc(${Math.max(4, (f.count / max) * 100)}% + 8px)` }}>{f.count}</span>}
                  </span>
                  <span className="text-right text-[11.5px] font-semibold tabular-nums text-[#6B7790]" title={next ? `Share that moved past ${STAGE_LABELS[f.stage]}` : undefined}>{conv == null ? "" : `${conv}% on`}</span>
                </li>
              );
            })}
          </ol>
          <div className="mx-5 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F7F9FD] px-4 py-3 text-[12.5px] text-[#475569]">
            <span>Enquiry to enrolment: <b className="text-[#0B1020]">{data?.kpis?.conversionRate ?? 0}%</b> of all applicants have enrolled</span>
            <span><b className="text-[#0B1020]">{data?.kpis?.stale7d ?? 0}</b> have not moved in 7+ days</span>
          </div>
        </section>

        {/* Demand by grade */}
        <section className={card}>
          <CardHead title="Demand by grade" subtitle="Applicants per grade — enrolled vs still in progress" />
          <ul className="space-y-2.5 px-5 py-4">
            {byGrade.map(g => (
              <li key={g.grade}>
                <div className="flex items-baseline justify-between text-[12.5px]"><span className="font-semibold text-[#0B1020]">{g.grade}</span><span className="tabular-nums text-[#6B7790]"><b className="text-[#0B1020]">{g.total}</b> · {g.enrolled} enrolled</span></div>
                <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-[#F0F2F7]">
                  <span className="h-full bg-[#25B978]" style={{ width: `${(g.enrolled / Math.max(1, byGrade[0]?.total)) * 100}%` }} />
                  <span className="h-full bg-[#4169C9]/70" style={{ width: `${(g.active / Math.max(1, byGrade[0]?.total)) * 100}%` }} />
                </div>
              </li>
            ))}
            <li className="flex items-center gap-4 pt-1 text-[11.5px] text-[#6B7790]"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#25B978]" />Enrolled</span><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#4169C9]/70" />In progress</span></li>
          </ul>
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <FollowUpQueue fu={fuQ} onNudged={onNudged} />
        <div className="space-y-4">
          <section className={card}>
            <CardHead title="Where families come from" subtitle="Applicants by source, and how many enrolled" />
            <ul className="space-y-2.5 px-5 py-4">
              {sources.map(x => (
                <li key={x.source} className="grid grid-cols-[110px_minmax(0,1fr)_72px] items-center gap-3 text-[12.5px]">
                  <span className="truncate font-semibold text-[#334155]">{x.source}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-[#F0F2F7]"><span className="block h-full rounded-full bg-[linear-gradient(90deg,#1B2B6E,#C8A24A)]" style={{ width: `${(x.count / srcMax) * 100}%` }} /></span>
                  <span className="text-right tabular-nums text-[#6B7790]"><b className="text-[#0B1020]">{x.count}</b> · {x.count ? Math.round((x.enrolled / x.count) * 100) : 0}%</span>
                </li>
              ))}
            </ul>
          </section>
          {yieldQ.data?.available && (
            <section className={card}>
              <CardHead title="Most likely to enrol" subtitle="AI conversion likelihood — guidance only" />
              <ul className="divide-y divide-[#F2F4F8] px-5 py-2">
                {yieldQ.data.scores.slice(0, 4).map((x: any) => (
                  <li key={x.application_no} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold text-[#0B1020]">{x.student}</span><span className="block text-[11.5px] text-[#8090AE]">{x.grade} · {STAGE_LABELS[x.stage] || x.stage}</span></span>
                    <span className="text-[13px] font-bold tabular-nums text-[#6D4AE0]">{x.yield_score}%</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/* Follow-up queue — who to nudge, how long they have waited, one-click nudge (delivery is logged). */
function FollowUpQueue({ fu, onNudged }: { fu: { data: any; loading: boolean; error: string | null; reload: () => void }; onNudged: (msg: string, bad?: boolean) => void }) {
  const [busy, setBusy] = React.useState<number | null>(null);
  const [all, setAll] = React.useState(false);
  const navigate = useApp(s => s.navigate);
  const allRows: any[] = fu.data?.followups || [];
  const rows = all ? allRows : allRows.slice(0, 8);
  const nudge = async (f: any) => {
    setBusy(f.id);
    try {
      const r = await api<any>(`/api/admissions/followups/${f.id}/nudge`, { method: "POST", body: JSON.stringify({ channel: "WhatsApp" }) });
      onNudged(r.message);
      fu.reload();
    } catch (e: any) { onNudged(e.message, true); } finally { setBusy(null); }
  };
  return (
    <section className={card}>
      <CardHead title="Follow-up queue" subtitle={`${allRows.length} families to contact · nudges go by WhatsApp and are logged`}
        right={allRows.length > 8 ? <button className={linkBtn} onClick={() => setAll(v => !v)}>{all ? "Show fewer" : `Show all ${allRows.length}`}</button> : undefined} />
      {fu.loading ? <div className="p-5"><InlineLoader /></div> : fu.error ? <div className="p-5"><ErrorState message={fu.error} onRetry={fu.reload} /></div> : rows.length === 0 ? (
        <div className="p-5"><EmptyState title="No follow-ups pending" description="New touchpoints appear here when an applicant stops moving." icon={Phone} /></div>
      ) : (
        <ul className="divide-y divide-[#F2F4F8] px-2 py-1.5">
          {rows.map((f: any) => {
            const d = Number(f.stale_days || 0);
            return (
              <li key={f.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-[#F8FAFE]">
                <button className="min-w-0 flex-1 text-left" onClick={() => navigate("admissions", "application", { id: f.admission_id }, f.student_name)}>
                  <span className="flex items-center gap-2"><span className="truncate text-[13.5px] font-semibold text-[#0B1020]">{f.student_name}</span>
                    <span className="shrink-0 rounded-full px-1.5 py-px text-[10.5px] font-bold" style={{ background: (STAGE_COLORS[f.stage] || "#64748B") + "1A", color: STAGE_COLORS[f.stage] || "#64748B" }}>{STAGE_LABELS[f.stage] || f.stage}</span></span>
                  <span className="block truncate text-[12px] text-[#6B7790]">{f.note || "Touchpoint"} · {f.application_no}{f.grade_name ? ` · ${f.grade_name}` : ""}</span>
                </button>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ring-1 ${d >= 30 ? "bg-rose-50 text-rose-700 ring-rose-200" : d >= 7 ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-slate-50 text-slate-600 ring-slate-200"}`}>{d === 0 ? "Today" : `Waiting ${d}d`}</span>
                <button disabled={busy === f.id} onClick={() => nudge(f)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#EEF2FF] px-2.5 py-1.5 text-[12px] font-bold text-[#2B47B8] transition-colors hover:bg-[#1B2B6E] hover:text-white disabled:opacity-50">
                  <Send className="h-3.5 w-3.5" />{busy === f.id ? "Sending…" : "Nudge"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* Segmented control + right-aligned search (PDF §10-13) + tab content */
function AdmissionTabs({ tab, setTab, onNotice, enqOpen, setEnqOpen, enqPreset }: { tab: string; setTab: (t: string) => void; onNotice: (n: any) => void; enqOpen: boolean; setEnqOpen: (v: boolean) => void; enqPreset?: { grade: string; n: number } | null }) {
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const isBoard = tab === "pipeline";
  const isEnq = tab === "enquiries";
  const listQ = useApi<any>(
    isBoard || isEnq ? null : `/api/admissions/applications?view=${tab === "applicants" ? "applicants" : "applications"}&search=${encodeURIComponent(search)}&page=${page}&limit=15`,
    [tab, search, page],
  );
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-[15px] font-bold text-lx-navy">{tab === "enquiries" ? "Enquiries" : tab === "applications" ? "Applications" : "All applicants"}</h2>
          <p className="text-[12.5px] text-slate-500">{tab === "enquiries" ? "Walk-ins, calls and web leads — convert one to an application." : tab === "applications" ? "Applications in progress, newest first." : "Everyone who has applied, at every stage."}</p></div>
        {tab !== "enquiries" && (
          <SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="Search name, phone, application no…" className="w-64" />
        )}
      </div>
      <div className="mt-3">
        {tab === "enquiries" ? (
            <BnrEnquiriesTab
              search={search}
              onSearch={v => { setSearch(v); setPage(1); }}
              newOpen={enqOpen}
              onNewOpen={setEnqOpen}
              onNotice={onNotice}
              initialGradeId={enqPreset?.grade}
              presetNonce={enqPreset?.n}
            />
          )
          : listQ.loading ? <LoadingSkeleton rows={5} /> : listQ.error ? <ErrorState message={listQ.error} onRetry={listQ.reload} /> : (
          <>
            {tab === "applications"
              ? <ApplicationsTable rows={listQ.data?.applications || []} onChanged={listQ.reload} onNotify={onNotice} />
              : <AllApplicantsTable rows={listQ.data?.applications || []} onChanged={listQ.reload} onNotify={onNotice} />}
            <div className="mt-3">
              <Pager page={page} total={listQ.data?.total || 0} limit={15} onPage={setPage} unit="applications" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- helper: advance a stage (server-validated) + guardian alert toast ---------- */
async function advanceStage(row: any): Promise<{ ok: true; next: string; alert: any } | { ok: false; error: string }> {
  const next = nextStage(row.stage);
  if (!next) return { ok: false, error: "Already at the final stage" };
  try {
    const r = await api<any>(`/api/admissions/applications/${row.id}/stage`, { method: "POST", body: JSON.stringify({ stage: next }) });
    return { ok: true, next, alert: r?.guardian_alert };
  } catch (e: any) { return { ok: false, error: e.message }; }
}
function guardianToast(row: any, next: string, alert: any): string {
  return alert
    ? `${row.student_name} approved to "${next}". Guardian alert sent to ${row.guardian_name || "the parent"}${alert.channels?.length ? " via " + alert.channels.join(" + ") : ""}. Next: ${(alert.message?.split("NEXT STEP")[1] || "").split("\n").filter((x: string) => x.trim())[0]?.slice(0, 160) || "see notification for details"}.`
    : `${row.student_name} approved to "${next}".`;
}

/* ---------- SCREEN 5 — Applications table ---------- */
function ApplicationsTable({ rows, onChanged, onNotify }: { rows: any[]; onChanged: () => void; onNotify: (n: any) => void }) {
  const navigate = useApp(s => s.navigate);
  const [reject, setReject] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");

  const doApprove = async (row: any) => {
    if (row.stage === "Fee") { navigate("admissions", "enrolment", { id: row.id }, "Enrolment & Allotment"); return; }
    const r = await advanceStage(row);
    if (!r.ok) { onNotify({ tone: "danger", text: r.error }); return; }
    onNotify({ tone: "success", text: guardianToast(row, r.next, r.alert) });
    onChanged();
  };
  const doReject = async () => {
    setErr("");
    try {
      await api(`/api/admissions/applications/${reject.id}/reject`, { method: "POST", body: JSON.stringify({ reason }) });
      setReject(null); setReason(""); onChanged();
    } catch (e: any) { setErr(e.message); }
  };
  const docCount = (r: any) => {
    try { const d = JSON.parse(r.documents_json || "{}"); const vals = Object.values(d); return vals.filter(Boolean).length + "/" + (vals.length || 4); }
    catch { return "0/4"; }
  };
  const hasMedical = (r: any) => { try { const m = JSON.parse(r.medical_json || "{}"); return !!(m.allergies || m.conditions || m.medications); } catch { return false; } };
  const hasDocs = (r: any) => docCount(r) !== "0/4";

  return (
    <>
      <DataTable
        rows={rows}
        rowKey={r => r.id}
        onRowClick={r => navigate("admissions", "application", { id: r.id }, r.student_name)}
        columns={[
          { key: "application_no", label: "Application ID", render: r => (
            <div>
              <div className="font-semibold text-lx-navy">{r.application_no}</div>
              <div className="text-[11px] text-slate-400">{r.created_at?.slice(0, 10)}</div>
            </div>) },
          { key: "student_name", label: "Student", render: r => (
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-lx-selected text-[10px] font-bold text-lx-primary">
                {r.student_name?.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}
              </span>
              <div><span className="font-medium">{r.student_name}</span><div className="text-[11px] text-slate-400">{r.gender || "—"} · {r.source}</div></div>
            </div>) },
          { key: "grade_name", label: "Grade", render: r => r.grade_name || <span className="text-slate-400" title="Not provided">—</span> },
          { key: "guardian_name", label: "Parent / Contact", render: r => (
            <div><div>{r.guardian_name || <span className="text-slate-400">Not provided</span>}</div><div className="text-[11px] text-slate-400">{r.guardian_phone || "—"}</div></div>) },
          { key: "applied", label: "Date", render: r => r.created_at?.slice(0, 10) || "—" },
          { key: "documents_json", label: "Documents", render: r => (
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${hasDocs(r) ? "bg-cyan-50 text-cyan-700" : "bg-slate-100 text-slate-400"}`} title={hasDocs(r) ? "Collected at intake" : "Not provided yet"}>
              {hasDocs(r) ? docCount(r) : "Not provided"}
            </span>) },
          { key: "stage", label: "Status", render: r => (
            <div className="flex flex-wrap gap-1.5">
              <StatusChip status={r.stage === "Enrolment" ? "Enrolled" : r.stage} />
              <StatusChip status={r.fee_status === "Paid" ? "Paid" : "Pending"} />
            </div>) },
          { key: "actions", label: "Actions", className: "text-right", render: r => (
            <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
              <button aria-label={`View ${r.student_name}`} title="View application" onClick={() => navigate("admissions", "application", { id: r.id }, r.student_name)}
                className="rounded-md border border-lx-border bg-white p-1.5 text-lx-primary hover:bg-lx-selected"><Eye className="h-3.5 w-3.5" /></button>
              {r.stage !== "Enrolment" && r.stage !== "Rejected" && nextStage(r.stage) && (
                <Button size="sm" variant="soft" onClick={() => doApprove(r)} title={`Server-validated move to ${nextStage(r.stage)}`}>Approve</Button>
              )}
              {r.stage !== "Rejected" && r.stage !== "Enrolment" && (
                <button aria-label={`Reject ${r.student_name}`} title="Reject (reason required)" onClick={() => { setReject(r); setErr(""); }}
                  className="rounded-md border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"><Ban className="h-3.5 w-3.5" /></button>
              )}
              {hasDocs(r) && (
                <button aria-label={`Documents ${r.student_name}`} title="Documents collected — open detail" onClick={() => navigate("admissions", "application", { id: r.id }, r.student_name)}
                  className="rounded-md border border-lx-border bg-white p-1.5 text-cyan-700 hover:bg-cyan-50"><FileText className="h-3.5 w-3.5" /></button>
              )}
              {hasMedical(r) && (
                <button aria-label={`Health ${r.student_name}`} title="Medical notes on file — open detail" onClick={() => navigate("admissions", "application", { id: r.id }, r.student_name)}
                  className="rounded-md border border-lx-border bg-white p-1.5 text-emerald-700 hover:bg-emerald-50"><HeartPulse className="h-3.5 w-3.5" /></button>
              )}
              {r.stage === "Enrolment" && <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-lx-positive">Enrolled</span>}
            </div>) },
        ]}
        empty={<EmptyState title="No applications match your filters" description="Try clearing the search or switching tabs." />}
      />
      <Modal open={!!reject} onClose={() => setReject(null)} title="Reject application" eyebrow="Destructive action"
        footer={<>
          <Button variant="outline" onClick={() => setReject(null)}>Cancel</Button>
          <Button variant="danger" onClick={doReject} disabled={reason.trim().length < 5}>Reject application</Button>
        </>}>
        <p className="text-[13px] text-lx-ink">Rejecting <b className="text-lx-navy">{reject?.student_name}</b> ({reject?.application_no}). This action is audit-logged with your name and requires a reason.</p>
        <div className="mt-3">
          <Field label="Rejection reason" required error={err} hint="Minimum 5 characters — recorded in the audit trail.">
            <textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} className={inputCls} placeholder="e.g. Capacity full for the applied grade…" />
          </Field>
        </div>
      </Modal>
    </>
  );
}

/* ---------- SCREEN 6-7 — Pipeline board (own page, opened from the "Pipeline" button) ----------
   What the old tab lacked: filters, days-in-stage, fee + score signals, a Rejected lane,
   stage-aware actions (record the interview score, collect the fee, allot a section)
   and where each enrolled child was placed. */
const STAGE_HINT: Record<string, string> = {
  Enquiry: "Convert to an application", Application: "Verify documents next", Document: "Schedule interview / test",
  Interview: "Record score, then offer", Offer: "Collect the fee, or mark the offer accepted", Fee: "Fee paid → Next opens Enrolment", Enrolment: "Placed in a section",
};
export function AdmissionsBoardView() {
  const navigate = useApp(s => s.navigate);
  const [grade, setGrade] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [showRejected, setShowRejected] = React.useState(false);
  const [notice, setNotice] = React.useState<{ tone: "info" | "success" | "danger"; text: string } | null>(null);
  const [score, setScore] = React.useState<any>(null);
  const q = useApi<any>(`/api/admissions/applications?view=applicants&limit=500${grade ? `&grade_id=${grade}` : ""}`, [grade]);
  const gradesQ = useApi<any>("/api/students/facets");
  const [busy, setBusy] = React.useState<number | null>(null);
  const advance = async (row: any) => {
    setBusy(row.id);
    const r = await advanceStage(row);
    setBusy(null);
    if (!r.ok) { setNotice({ tone: "danger", text: `Could not advance ${row.student_name}: ${r.error}` }); return; }
    setNotice({ tone: "success", text: guardianToast(row, r.next, r.alert) });
    q.reload();
  };
  const [collect, setCollect] = React.useState<any>(null);
  const act = (a: any) => {
    if (a.stage === "Interview" && a.interview_score == null) { setScore(a); return; }
    if (a.stage === "Fee" || (a.stage === "Offer" && a.fee_status === "Paid")) {
      if (a.fee_status === "Paid") navigate("admissions", "enrolment", { id: a.id }, "Enrolment & Allotment");
      else setCollect(a);
      return;
    }
    advance(a);
  };
  const all: any[] = (q.data?.applications || []).filter((a: any) => !search || `${a.student_name} ${a.application_no} ${a.guardian_phone || ""} ${a.guardian_name || ""}`.toLowerCase().includes(search.toLowerCase()));
  const rows = all.filter(a => a.stage !== "Rejected");
  const lanes = showRejected ? [...STAGES, "Rejected"] : STAGES;
  const total = rows.length || 1;
  const grades = (gradesQ.data?.grades || []) as any[];
  return (
    <div className="space-y-4">
      <AdmissionsHeader title="Admission Pipeline" subtitle="Move each applicant forward. Once the admission fee is paid, Next opens Enrolment & Allotment for that child." />
      <AdmissionsNav active="board" />
      {/* stage funnel strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {STAGES.map(st => {
          const c = rows.filter(a => a.stage === st);
          const avg = c.length ? Math.round(c.reduce((t, a) => t + (a.days_in_stage || 0), 0) / c.length) : 0;
          return (
            <div key={st} className="rounded-xl border border-lx-border bg-white px-3 py-2" style={{ borderTop: `3px solid ${STAGE_COLORS[st]}` }}>
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{STAGE_LABELS[st]}</div>
              <div className="flex items-baseline gap-1.5"><span className="text-[20px] font-bold text-lx-navy">{c.length}</span><span className="text-[10.5px] text-slate-400">{Math.round((c.length / total) * 100)}%</span></div>
              <div className="text-[10.5px] text-slate-500">{c.length ? `avg ${avg}d in stage` : "—"}</div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, phone, application no…" className="w-64" />
        <Select value={grade} onChange={setGrade} placeholder="All grades" options={grades.map((g: any) => ({ value: String(g.id), label: g.name }))} />
        <label className="flex items-center gap-1.5 text-[12px] text-lx-navy"><input type="checkbox" checked={showRejected} onChange={e => setShowRejected(e.target.checked)} /> Show rejected</label>
        <span className="ml-auto text-[11.5px] text-slate-500">{rows.length} active applicants</span>
      </div>
      {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
      {q.loading && !q.data ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
        <div className="lx-scroll overflow-x-auto pb-2" role="region" aria-label="Admission pipeline board">
          <div className="flex min-w-max gap-3.5">
            {lanes.map(stage => {
              const cards = (stage === "Rejected" ? all : rows).filter(a => a.stage === stage);
              const color = STAGE_COLORS[stage] || "#DC2626";
              return (
                <section key={stage} className="w-[284px] shrink-0 rounded-2xl border border-lx-border bg-white/70" style={{ borderTop: `3px solid ${color}` }} aria-label={`${STAGE_LABELS[stage] || stage} column`}>
                  <header className="px-3 pt-2.5 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                      <h3 className="text-[12px] font-bold uppercase tracking-wide text-lx-navy">{STAGE_LABELS[stage] || stage}</h3>
                      <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">{cards.length}</span>
                    </div>
                    {STAGE_HINT[stage] && <p className="mt-0.5 text-[10.5px] text-slate-400">{STAGE_HINT[stage]}</p>}
                  </header>
                  <div className="max-h-[620px] space-y-2 overflow-y-auto px-2.5 pb-3 lx-scroll">
                    {cards.length === 0 && <p className="rounded-xl border border-dashed border-lx-border px-3 py-4 text-center text-[11.5px] text-slate-400">No applicants here</p>}
                    {cards.slice(0, 40).map(a => {
                      const stale = (a.days_in_stage || 0) >= 7 && stage !== "Enrolment" && stage !== "Rejected";
                      return (
                        <article key={a.id} className="rounded-xl border border-lx-border bg-white p-2.5 shadow-sm">
                          <button className="block w-full text-left" onClick={() => navigate("admissions", "application", { id: a.id }, a.student_name)}>
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[12.5px] font-semibold text-lx-navy">{a.student_name || "Unnamed"}</span>
                              {a.ai_yield_score != null && <span className="ml-auto shrink-0 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-lx-ai" title="AI conversion likelihood">{Math.round(a.ai_yield_score * 100)}%</span>}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-400">{a.application_no} · {a.grade_name || "Grade —"}</div>
                          </button>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${stale ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500"}`}>{a.days_in_stage ?? 0}d in stage</span>
                            {(stage === "Fee" || stage === "Offer") && <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${a.fee_status === "Paid" ? "bg-emerald-50 text-emerald-700" : "bg-orange-50 text-orange-700"}`}>{a.fee_status === "Paid" ? <><CheckCircle2 className="h-3 w-3" />Fee paid</> : "Fee due"}</span>}
                            {a.interview_score != null && <span className="rounded-full bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700">Interview {a.interview_score}</span>}
                            {stage === "Enrolment" && a.section_name && <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">Sec {a.section_name}{a.house_name ? ` · ${a.house_name}` : ""}</span>}
                          </div>
                          <div className="mt-2 flex items-center justify-end gap-1.5">
                            {stage === "Enrolment" ? (a.student_id
                              ? <button onClick={() => navigate("students", "profile", { id: a.student_id }, a.student_name)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold text-lx-positive"><CheckCircle2 className="h-3 w-3" /> Open profile</button>
                              : <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold text-lx-positive"><CheckCircle2 className="h-3 w-3" /> Enrolled</span>)
                            : stage === "Rejected" ? <span className="text-[11px] font-semibold text-red-600">Rejected</span>
                            : stage === "Fee" || stage === "Offer" ? (
                              <>
                                {a.fee_status !== "Paid" && <button onClick={() => setCollect(a)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-700 transition-colors hover:bg-orange-100">Collect fee <IndianRupee className="h-3 w-3" /></button>}
                                {stage === "Offer" && a.fee_status !== "Paid"
                                  ? <button onClick={() => act(a)} disabled={busy === a.id} className="inline-flex items-center gap-1 rounded-lg bg-lx-selected px-2.5 py-1 text-[11px] font-bold text-lx-primary transition-colors hover:bg-lx-primary hover:text-white disabled:opacity-50">{busy === a.id ? "Moving…" : <>Offer accepted <ChevronRight className="h-3 w-3" /></>}</button>
                                  : <button onClick={() => act(a)} disabled={a.fee_status !== "Paid"} title={a.fee_status !== "Paid" ? "Enabled once the admission fee is paid" : "Open Enrolment & Allotment for this applicant"}
                                      className="inline-flex items-center gap-1 rounded-lg bg-[#1B2B6E] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-[#263FA8] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400">Next <ChevronRight className="h-3 w-3" /></button>}
                              </>
                            ) : (
                              <button onClick={() => act(a)} disabled={busy === a.id}
                                className="inline-flex items-center gap-1 rounded-lg bg-lx-selected px-2.5 py-1 text-[11px] font-bold text-lx-primary transition-colors hover:bg-lx-primary hover:text-white disabled:opacity-50">
                                {busy === a.id ? "Moving…" : stage === "Interview" && a.interview_score == null ? <>Record score <ClipboardCheck className="h-3 w-3" /></> : <>Next <ChevronRight className="h-3 w-3" /></>}
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                    {cards.length > 40 && <p className="px-1 text-[11px] text-slate-400">+ {cards.length - 40} more — narrow with search or grade</p>}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
      {collect && <CollectFeeModal app={collect} onClose={() => setCollect(null)} onPaid={(msg) => { setCollect(null); setNotice({ tone: "success", text: msg }); q.reload(); }} />}
      {score && <InterviewScoreModal app={score} onClose={() => setScore(null)} onSaved={async (adv) => { const a = score; setScore(null); if (adv) await advance({ ...a, interview_score: 1 }); else q.reload(); }} />}
    </div>
  );
}

/* Record the admission fee for one applicant without leaving the pipeline. */
function CollectFeeModal({ app, onClose, onPaid }: { app: any; onClose: () => void; onPaid: (msg: string) => void }) {
  const [f, setF] = React.useState<any>({ amount: "15000", mode: "UPI", reference: "" });
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setErr(""); setBusy(true);
    try { const r = await api<any>(`/api/admissions/applications/${app.id}/fee-paid`, { method: "POST", body: JSON.stringify({ ...f, amount: Number(f.amount) }) });
      onPaid(`Admission fee recorded for ${app.student_name} (receipt ${r.voucher_no}). Click Next on the card to enrol and allot a section.`); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Collect admission fee — ${app.student_name}`} eyebrow={`${app.application_no} · ${app.grade_name || ""}`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={busy || !(Number(f.amount) > 0) || (f.mode !== "Cash" && !f.reference.trim())}>{busy ? "Saving…" : "Mark as paid"}</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Amount received" required><input type="number" min={1} className={inputCls} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Payment mode" required><select className={inputCls} value={f.mode} onChange={e => setF({ ...f, mode: e.target.value })}>{["Cash", "UPI", "Card", "Bank Transfer", "Cheque"].map(m => <option key={m}>{m}</option>)}</select></Field>
        <div className="sm:col-span-2"><Field label={f.mode === "Cash" ? "Receipt note (optional)" : `${f.mode} reference`} required={f.mode !== "Cash"}><input className={inputCls} value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} placeholder={f.mode === "Cash" ? "e.g. counter receipt no." : "Transaction / cheque number"} /></Field></div>
      </div>
      <p className="mt-3 text-[12px] text-slate-500">A receipt is posted to the accounts and the applicant shows <b>Fee paid</b>. The card&apos;s <b>Next</b> button then opens Enrolment &amp; Allotment.</p>
    </Modal>
  );
}

function InterviewScoreModal({ app, onClose, onSaved }: { app: any; onClose: () => void; onSaved: (advance: boolean) => void }) {
  const [f, setF] = React.useState<any>({ interview_score: "", interviewer: "", interview_notes: "", prev_percent: app.prev_percent ?? "" });
  const [err, setErr] = React.useState("");
  const save = async (adv: boolean) => {
    setErr("");
    try { await api(`/api/admissions/enrolment/${app.id}/assessment`, { method: "PUT", body: JSON.stringify(f) }); onSaved(adv); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open onClose={onClose} title={`Interview result — ${app.student_name}`} eyebrow="Used later for section allotment"
      footer={<><Button variant="outline" onClick={() => save(false)}>Save only</Button><Button onClick={() => save(true)} disabled={f.interview_score === ""}>Save &amp; move to Offer</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Interview score (0–100)" required><input type="number" min={0} max={100} className={inputCls} value={f.interview_score} onChange={e => setF({ ...f, interview_score: e.target.value })} /></Field>
        <Field label="Previous grade %"><input type="number" min={0} max={100} className={inputCls} value={f.prev_percent} onChange={e => setF({ ...f, prev_percent: e.target.value })} /></Field>
        <Field label="Interviewer"><input className={inputCls} value={f.interviewer} onChange={e => setF({ ...f, interviewer: e.target.value })} /></Field>
        <Field label="Notes"><input className={inputCls} value={f.interview_notes} onChange={e => setF({ ...f, interview_notes: e.target.value })} placeholder="Strengths, concerns" /></Field>
      </div>
    </Modal>
  );
}

/* ---------- SCREEN 8 — All Applicants (Enrol Student) ---------- */
function AllApplicantsTable({ rows }: { rows: any[]; onChanged: () => void; onNotify: (n: any) => void }) {
  const navigate = useApp(s => s.navigate);
  const busy = null as number | null;
  // Enrolment now goes through the allotment desk: section + house by the school's criteria.
  const enrol = (row: any) => navigate("admissions", "enrolment", { id: row.id }, "Enrolment & Allotment");
  return (
    <DataTable
      rows={rows}
      rowKey={r => r.id}
      columns={[
        { key: "student_name", label: "Applicant", render: r => (
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-lx-selected text-[10px] font-bold text-lx-primary">
              {r.student_name?.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}
            </span>
            <div><span className="font-medium">{r.student_name}</span><div className="text-[11px] text-slate-400">{r.application_no}</div></div>
          </div>) },
        { key: "grade_name", label: "Grade", render: r => r.grade_name || <span className="text-slate-400">—</span> },
        { key: "guardian_name", label: "Guardian", render: r => (
          <div><div>{r.guardian_name || <span className="text-slate-400">Not provided</span>}</div><div className="text-[11px] text-slate-400">{r.guardian_phone || "—"}</div></div>) },
        { key: "stage", label: "Stage", render: r => <StatusChip status={r.stage === "Enrolment" ? "Enrolled" : r.stage} /> },
        { key: "fee_status", label: "Status", render: r => <StatusChip status={r.fee_status === "Paid" ? "Paid" : "Pending"} /> },
        { key: "yield", label: "Yield", render: r => r.ai_yield_score != null
          ? <span className="font-semibold text-lx-ai">{Math.round(r.ai_yield_score * 100)}%</span>
          : <span className="text-slate-400">—</span> },
        { key: "actions", label: "Action", className: "text-right", render: r => {
          if (r.stage === "Enrolment") return <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-bold text-lx-positive"><CheckCircle2 className="h-3.5 w-3.5" /> Enrolled</span>;
          if (r.stage === "Rejected") return <span className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11.5px] font-bold text-red-600">Rejected</span>;
          const eligible = r.stage === "Fee";
          return (
            <button onClick={() => eligible && enrol(r)} disabled={!eligible || busy === r.id}
              title={eligible ? "Open the allotment desk — choose section and house, then enrol" : `Blocked: enrollment requires the Fee Payment stage (currently at ${STAGE_LABELS[r.stage] || r.stage})`}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-bold transition-colors ${eligible
                ? "bg-lx-primary text-white hover:bg-lx-primary/90"
                : "cursor-not-allowed bg-slate-100 text-slate-400"}`}>
              <GraduationCap className="h-3.5 w-3.5" />{busy === r.id ? "Enrolling…" : "Enrol Student"}
            </button>
          );
        } },
      ]}
      empty={<EmptyState title="No applicants yet" description="Applications appear here as enquiries convert." />}
    />
  );
}

/* ---------- SCREEN 2 — New Application capture chooser (01 / 02 / 03) ---------- */
function NewApplicationModal({ open, onClose, onManual, onSend, onScan }: { open: boolean; onClose: () => void; onManual: () => void; onSend: () => void; onScan: () => void }) {
  const cards = [
    { n: "01", icon: FileText, title: "Enter manually (Full 7 Steps)", body: "Staff-side wizard for walk-ins and phone enquiries — student, family, address, school history, medical, fees and documents.", cta: "Open Full Page", go: onManual },
    { n: "02", icon: Send, title: "Send the form", body: "Share a secure application link with the family via WhatsApp, SMS or email — with a walk-in scannable QR. Delivery status is logged.", cta: "Continue", go: onSend },
    { n: "03", icon: ScanLine, title: "Scan a paper form", body: "Upload or photograph a completed paper form — AI extracts the candidate fields for review before anything is saved.", cta: "Continue", go: onScan },
  ];
  return (
    <Modal open={open} onClose={onClose} title="New Application" eyebrow="ADMISSIONS DESK" wide
      footer={<Button variant="outline" onClick={onClose}>Cancel</Button>}>
      <p className="text-[13px] text-lx-ink">Choose how you&apos;d like to capture this admission application — enter the details yourself, send the form to the family, or scan a walk-in paper form.</p>
      <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">How do you want to capture the details?</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {cards.map(c => (
          <button key={c.n} onClick={c.go} className="flex flex-col gap-2 rounded-2xl border border-lx-border bg-lx-soft/50 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-lx-primary hover:bg-white hover:shadow-md">
            <span className="flex items-center gap-2">
              <span className="text-[11px] font-black tracking-widest text-slate-400">{c.n}</span>
              <c.icon className="h-5 w-5 text-lx-primary" />
            </span>
            <span className="text-[13.5px] font-semibold text-lx-navy">{c.title}</span>
            <span className="text-[12px] leading-snug text-lx-ink">{c.body}</span>
            <span className="mt-auto pt-2 text-[12.5px] font-semibold text-lx-primary">{c.cta} →</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

/* ---------- SCREEN 3 — Send Admission Form to Family (two-panel + QR) ---------- */
function SendFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [channel, setChannel] = React.useState<string>("WhatsApp");
  const [parentName, setParentName] = React.useState("");
  const [destination, setDestination] = React.useState("");
  const [inv, setInv] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [sent, setSent] = React.useState<any>(null);
  const [copied, setCopied] = React.useState("");
  const active = CHANNELS.find(c => c.key === channel) || CHANNELS[0];
  const destValid = channel === "Email"
    ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)
    : /^[+]?[0-9][0-9\s-]{8,14}$/.test(destination);

  // create the secure link (draft enquiry) the first time the panel opens
  React.useEffect(() => {
    if (open && !inv && !loading) {
      setLoading(true); setErr("");
      api<any>("/api/admissions/invitations", {
        method: "POST",
        body: JSON.stringify({ channel, parent_name: parentName, destination, origin: window.location.origin }),
      }).then(r => { setInv(r); setLoading(false); })
        .catch(e => { setErr(e.message); setLoading(false); });
    }
    if (!open) { setInv(null); setSent(null); setErr(""); setCopied(""); setDestination(""); setParentName(""); setChannel("WhatsApp"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const send = async () => {
    setErr("");
    try {
      const r = await api<any>(`/api/admissions/invitations/${inv.token}/send`, {
        method: "POST", body: JSON.stringify({ channel, parent_name: parentName, destination }),
      });
      setSent(r);
    } catch (e: any) { setErr(e.message); }
  };
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 1800); } catch { setErr("Copy failed — select the text manually."); }
  };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: "Silver Oak High School — Admission Form", text: "Please complete the admission form for your child via this secure link:", url: inv.link }); return; } catch { /* cancelled */ } }
    copy(inv.link, "link");
  };
  const print = () => {
    const w = window.open("", "_blank", "width=420,height=560");
    if (!w) return;
    w.document.write(`<html><head><title>Admission QR — Silver Oak High School</title><style>@page{size:A4;margin:0}html,body{margin:0;padding:0}body{display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff;font-family:Inter,Arial,sans-serif;color:#172B55}.card{display:flex;flex-direction:column;align-items:center;gap:14px;padding:48px;border:2px solid #172B55;border-radius:18px;background:#fff}.nm{font-size:21px;font-weight:800;letter-spacing:.03em}.af{font-size:9.5px;font-weight:600;text-transform:uppercase;letter-spacing:.14em;color:#5B6B8C}.ct{font-size:10px;color:#5B6B8C}.tt{font-size:13px;font-weight:700}</style></head><body><div class="card"><div style="display:flex;align-items:center;gap:12px"><img src="/learnx-x.png" style="width:40px;height:40px" alt=""/><div><div class="nm">Silver Oak High School</div><div class="af">Affiliation No. 830123 · SOHS</div><div class="ct">18 Hesaraghatta Road, Bengaluru · +91 80 2234 5678</div></div></div><img src="${inv ? apiUrl(`/api/admissions/qr?token=${inv.token}`) : ""}" alt="Admission form QR" style="width:340px;height:340px" onload="setTimeout(()=>window.print(),400)"/><div class="tt">Admission Form — scan to open</div><div class="ct">Show this QR at the school office or scan with any phone camera</div></div></body></html>`);
    w.document.close();
  };
  const qrUrl = inv ? apiUrl(`/api/admissions/qr?token=${inv.token}`) : "";

  return (
    <Modal open={open} onClose={onClose} title="Send Admission Form to Family" eyebrow="ADMISSIONS DESK" wide
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {loading && <InlineLoader label="Creating a secure form link" />}
      {err && !loading && <Banner tone="danger">{err}</Banner>}
      {inv && (
        <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
          {/* Left — channel, family, direct link */}
          <div className="space-y-3.5">
            <div>
              <p className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-slate-500">Delivery Channel</p>
              <div className="flex gap-2" role="radiogroup" aria-label="Delivery channel">
                {CHANNELS.map(c => (
                  <button key={c.key} role="radio" aria-checked={channel === c.key} onClick={() => { setChannel(c.key); setSent(null); setErr(""); }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${channel === c.key
                      ? "border-lx-primary bg-lx-primary text-white shadow-sm"
                      : "border-lx-border bg-white text-lx-navy hover:bg-lx-selected/60"}`}>
                    <c.icon className="h-4 w-4" />{c.key}
                  </button>
                ))}
              </div>
            </div>
            <Field label="Parent name (optional)">
              <input className={inputCls} value={parentName} onChange={e => setParentName(e.target.value)} placeholder="e.g. Rahul Mehta" />
            </Field>
            <Field label={active.field} required error={destination && !destValid ? (channel === "Email" ? "Enter a valid email address" : "Enter a valid mobile number") : ""}>
              <input className={inputCls} value={destination} onChange={e => setDestination(e.target.value)} placeholder={active.ph} inputMode={channel === "Email" ? "email" : "tel"} />
            </Field>
            <div>
              <p className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-slate-500">Direct Online Admission Link</p>
              <div className="flex items-center gap-2">
                <input readOnly value={inv.link} className="h-9 flex-1 rounded-lg border border-lx-border bg-lx-soft px-3 py-2 font-mono text-[11.5px] text-lx-navy" onFocus={e => e.target.select()} />
                <Button variant="outline" size="sm" icon={copied === "link" ? CheckCircle2 : Copy} onClick={() => copy(inv.link, "link")}>{copied === "link" ? "Copied" : "Copy"}</Button>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Same public form URL as the QR — expires in 7 days, bound to this family only.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" icon={Send} disabled={!destValid} onClick={send}>Send Form Link Now</Button>
              {sent && <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-lx-positive"><CheckCircle2 className="h-3.5 w-3.5" /> Sent via {sent.channel} · ref {sent.provider_ref}</span>}
              {!sent && destValid && <span className="text-[11.5px] text-slate-400">Delivery status is logged — never assumed.</span>}
            </div>
            <p className="text-[11px] text-slate-400">Draft enquiry {inv.application_no} created at the Enquiry stage — it moves to Application when the family submits the form.</p>
          </div>
          {/* Right — walk-in QR */}
          <div className="rounded-2xl border border-lx-border bg-lx-soft/40 p-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-sm"><QrCode className="h-7 w-7 text-lx-primary" /></div>
            <h3 className="mt-2.5 text-[14px] font-bold text-lx-navy">Walk-in Scannable QR Code</h3>
            <p className="mx-auto mt-1 max-w-[280px] text-[11.5px] leading-snug text-lx-ink">
              Families scan this with any phone camera at the desk — it opens the same secure form as the link. The QR encodes the public URL only; no applicant data is inside the code.
            </p>
            <div className="mx-auto mt-3 w-fit rounded-xl border border-lx-border bg-white p-3 shadow-sm">
              {qrUrl && <img src={qrUrl} alt="Admission form QR code" width={224} height={224} className="h-56 w-56" />}
            </div>
            <div className="mt-3.5 flex flex-wrap justify-center gap-2">
              <Button variant="outline" size="sm" icon={Share2} onClick={share}>Share QR</Button>
              <a href={qrUrl} download="silver-oak-admission-qr.png" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-lx-border bg-white px-3 text-[12px] font-semibold text-lx-navy hover:bg-lx-selected/60"><Download className="h-3.5 w-3.5" />Download</a>
              <Button variant="outline" size="sm" icon={Printer} onClick={print}>Print</Button>
            </div>
            {copied === "link" && <p className="mt-2 text-[11px] font-semibold text-lx-positive">Link copied to clipboard</p>}
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------- SCREEN 4 — AI Walk-in Paper Form Scanner ---------- */
function PaperScannerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useApp(s => s.navigate);
  const [phase, setPhase] = React.useState<"idle" | "uploading" | "uploaded" | "extracting" | "extracted" | "failed">("idle");
  const [file, setFile] = React.useState<any>(null);
  const [job, setJob] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const pollRef = React.useRef<any>(null);

  const reset = () => { setPhase("idle"); setFile(null); setJob(null); setErr(""); if (pollRef.current) clearInterval(pollRef.current); };
  React.useEffect(() => { if (!open) reset(); return () => { if (pollRef.current) clearInterval(pollRef.current); }; }, [open]);

  const validate = (f: File): string | null => {
    const okExt = ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"].includes(f.type) || /\.(jpe?g|png|webp|pdf)$/i.test(f.name);
    if (!okExt) return `"${f.name}" is not a supported type — paper-form scans accept JPG, PNG, WEBP and PDF only`;
    if (f.size > 15 * 1024 * 1024) return `"${f.name}" is ${(f.size / 1048576).toFixed(1)} MB — the limit for paper-form scans is 15 MB`;
    return null;
  };

  const handleFile = (f?: File | null) => {
    if (!f) return;
    setErr("");
    const v = validate(f);
    if (v) { setErr(v); return; }
    setPhase("uploading");
    const reader = new FileReader();
    reader.onload = () => {
      api<any>("/api/admissions/documents/scan", {
        method: "POST",
        body: JSON.stringify({ filename: f.name, mime: f.type || "application/pdf", size: f.size, data_base64: String(reader.result).split(",")[1] || "" }),
      }).then(r => { setFile(f); setJob(r); setPhase("uploaded"); })
        .catch(e => { setErr(e.message); setPhase("idle"); });
    };
    reader.onerror = () => { setErr("Could not read the file — try again"); setPhase("idle"); };
    reader.readAsDataURL(f);
  };

  const runScan = () => {
    setErr("");
    api<any>(`/api/admissions/jobs/${job.jobId}/run`, { method: "POST" }).then(() => {
      setPhase("extracting");
      let tries = 0;
      pollRef.current = setInterval(async () => {
        tries += 1;
        try {
          const j = await api<any>(`/api/admissions/jobs/${job.jobId}`);
          if (j.job.status === "Extracted") { clearInterval(pollRef.current); setJob({ ...j.job, jobId: j.job.id }); setPhase("extracted"); }
          else if (j.job.status === "Failed") { clearInterval(pollRef.current); setErr(j.job.error || "Extraction failed"); setPhase("failed"); }
          else if (tries > 40) { clearInterval(pollRef.current); setErr("Extraction is taking too long — try again in a moment"); setPhase("failed"); }
        } catch (e: any) { /* keep polling */ }
      }, 1500);
    }).catch(e => { setErr(e.message); setPhase("uploaded"); });
  };

  const ex = job?.extracted;
  const extractedEntries = ex ? Object.entries(ex.fields || {}) : [];
  const FIELD_LABELS: Record<string, string> = {
    student_name: "Student name", dob: "Date of birth", gender: "Gender", grade: "Grade applying for",
    guardian_name: "Parent / guardian", phone: "Mobile", email: "Email", address: "Address",
  };

  return (
    <Modal open={open} onClose={onClose} title="AI Walk-in Paper Form Scanner" eyebrow="ADMISSIONS DESK" wide
      footer={
        phase === "extracted" ? (
          <div className="flex w-full items-center justify-between gap-2">
            <Button variant="outline" icon={ScanLine} onClick={reset}>Scan another form</Button>
            <Button variant="primary" icon={ArrowRight} onClick={() => { onClose(); navigate("admissions", "manual", { jobId: job.jobId }, "Review scanned form"); }}>
              Open Review Form
            </Button>
          </div>
        ) : phase === "failed" ? (
          <div className="flex w-full items-center justify-between gap-2">
            <Button variant="outline" onClick={reset}>Scan another form</Button>
            <div className="flex gap-2">
              <Button variant="outline" icon={RefreshCw} onClick={() => { setPhase("uploaded"); setErr(""); }}>Try again</Button>
              <Button variant="primary" icon={ArrowRight} onClick={() => { onClose(); navigate("admissions", "manual", undefined, "Manual Admission Entry"); }}>Open blank form</Button>
            </div>
          </div>
        ) : <Button variant="outline" onClick={onClose}>Cancel</Button>
      }>
      <div className="rounded-xl border border-violet-200 bg-violet-50/70 px-4 py-3 text-[12.5px] leading-snug text-lx-navy">
        <b>How it works —</b> upload a photo or scan of a paper admission form. AI reads the printed fields, shows each extracted value with a confidence score, and nothing is saved until a staff member confirms the review form.
      </div>
      {err && <div className="mt-3"><Banner tone={phase === "failed" ? "warn" : "danger"}>{err}</Banner></div>}

      {phase === "idle" && (
        <label className="mt-4 flex min-h-[220px] cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50/30 px-6 py-8 text-center transition-colors hover:border-violet-400 hover:bg-violet-50/60"
          onDragOver={e => { e.preventDefault(); }} onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}>
          <Upload className="h-8 w-8 text-lx-ai" />
          <span className="text-[13.5px] font-semibold text-lx-navy">Click to Upload or Drag &amp; Drop Paper Form Image / PDF</span>
          <span className="text-[11.5px] text-slate-500">Accepted formats: JPG, PNG, WEBP, PDF · maximum size 15 MB</span>
          <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={e => handleFile(e.target.files?.[0])} />
        </label>
      )}

      {(phase === "uploading" || phase === "uploaded" || phase === "extracting") && file && (
        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-3 rounded-xl border border-lx-border bg-lx-soft/50 px-4 py-3">
            <FileText className="h-5 w-5 text-lx-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-lx-navy">{file.name}</p>
              <p className="text-[11.5px] text-slate-400">{(file.size / 1024).toFixed(0)} KB · {job?.job_no || "uploading…"} · stored privately</p>
            </div>
            {phase === "uploading" && <Loader2 className="h-4 w-4 animate-spin text-lx-primary" />}
            {phase === "uploaded" && <CheckCircle2 className="h-4 w-4 text-lx-positive" />}
            {phase === "extracting" && <Loader2 className="h-4 w-4 animate-spin text-lx-ai" />}
          </div>
          {phase === "extracting" && (
            <div className="flex items-center gap-2.5 rounded-xl border border-violet-200 bg-violet-50/60 px-4 py-3 text-[12.5px] text-lx-navy">
              <Loader2 className="h-4 w-4 animate-spin text-lx-ai" /> Running AI extraction — reading the printed fields…
            </div>
          )}
          <button onClick={phase === "uploaded" ? runScan : undefined} disabled={phase !== "uploaded"}
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-[13.5px] font-bold transition-colors ${phase === "uploaded"
              ? "bg-lx-ai text-white hover:bg-lx-ai/90"
              : "cursor-wait bg-slate-100 text-slate-400"}`}>
            {phase === "uploaded" ? <><ScanLine className="h-4 w-4" />Run AI Scan &amp; Open Form</> : <><Clock className="h-4 w-4" />Waiting for the scan…</>}
          </button>
        </div>
      )}

      {phase === "extracted" && ex && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11.5px] font-bold text-lx-positive">Extracted · {ex.modelVersion}</span>
            <span className="text-[11.5px] text-slate-400">{extractedEntries.filter(([, v]) => v).length} of {extractedEntries.length} fields read · review before saving</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {extractedEntries.map(([key, val]: any) => {
              const conf = ex.confidence?.[key] ?? 0;
              const low = val && conf < 80;
              return (
                <div key={key} className={`rounded-xl border px-3.5 py-2.5 ${low ? "border-amber-300 bg-amber-50/70" : "border-lx-border bg-white"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{FIELD_LABELS[key] || key}</span>
                    <span className={`text-[11px] font-bold ${conf >= 80 ? "text-lx-positive" : conf > 0 ? "text-lx-attention" : "text-slate-400"}`}>{val ? `${conf}%` : "not readable"}</span>
                  </div>
                  <div className={`mt-1 text-[13px] font-semibold ${val ? "text-lx-navy" : "text-slate-400"}`}>{val || "—"}</div>
                  {val && (
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${low ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${conf}%` }} />
                    </div>
                  )}
                  {low && <p className="mt-1 text-[10.5px] font-semibold text-lx-attention">Low confidence — verify on the review form</p>}
                </div>
              );
            })}
          </div>
          {(ex.warnings || []).length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-[12px] text-lx-attention">
              {(ex.warnings || []).map((w: string, i: number) => <p key={i}>⚠ {w}</p>)}
            </div>
          )}
          <p className="text-[11.5px] text-slate-400">Nothing is saved yet — “Open Review Form” prefills the 7-step entry with these values; highlighted fields were extracted with lower confidence and need human confirmation.</p>
        </div>
      )}

      {phase === "failed" && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-[12.5px] text-lx-navy">
          Extraction is unavailable right now — you can retry the scan, or continue with a blank form and type the details in. The upload is kept privately and nothing was saved to the pipeline.
        </div>
      )}
    </Modal>
  );
}

/* ---------- APPLICATION DETAIL — Details / Documents / Decision (PDF §3) ---------- */
export function ApplicationDetail({ id }: { id: number }) {
  const navigate = useApp(s => s.navigate);
  const { data, loading, error, reload } = useApi<any>(`/api/admissions/applications/${id}`);
  const [reject, setReject] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [guardianMsg, setGuardianMsg] = React.useState<string | null>(null);
  const [admitOpen, setAdmitOpen] = React.useState(false);
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const a = data?.application || {};
  const docs = (() => { try { return JSON.parse(a.documents_json || "{}"); } catch { return {}; } })();
  const medical = (() => { try { return JSON.parse(a.medical_json || "{}"); } catch { return {}; } })();
  const docRows = [["birth_certificate", "Birth Certificate"], ["aadhaar", "Aadhaar / ID copy"], ["transfer_certificate_doc", "Transfer Certificate"], ["photos", "Passport photographs"]] as const;

  const advance = async () => {
    const next = nextStage(a.stage);
    if (!next) return;
    const r = await api<any>(`/api/admissions/applications/${a.id}/stage`, { method: "POST", body: JSON.stringify({ stage: next }) });
    setGuardianMsg(r?.guardian_alert?.message || null);
    reload();
  };
  const doReject = async () => {
    try {
      const r = await api<any>(`/api/admissions/applications/${a.id}/reject`, { method: "POST", body: JSON.stringify({ reason }) });
      setGuardianMsg(r?.guardian_alert?.message || null);
      setReject(false); setReason(""); reload();
    } catch { /* reload shows state */ }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lx-selected text-[13px] font-bold text-lx-primary">{a.student_name?.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
          <div>
            <h1 className="text-xl font-bold text-lx-navy">{a.student_name}</h1>
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-lx-ink">{a.application_no} · {a.grade_name} · <StatusChip status={a.stage === "Enrolment" ? "Enrolled" : a.stage} /> <StatusChip status={a.fee_status === "Paid" ? "Paid" : "Pending"} /></div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" icon={ArrowLeft} onClick={() => navigate("admissions", "pipeline")}>Back to Applications</Button>
          {a.stage !== "Enrolment" && a.stage !== "Rejected" && (
            <Button variant="primary" size="sm" icon={GraduationCap} onClick={() => setAdmitOpen(true)} title="BNR Admit — section, identifiers, fee structure">Admit</Button>
          )}
          {a.stage !== "Enrolment" && a.stage !== "Rejected" && nextStage(a.stage) && <Button variant="primary" size="sm" onClick={advance}>Approve → {STAGE_LABELS[nextStage(a.stage)]}</Button>}
          {a.stage !== "Rejected" && a.stage !== "Enrolment" && <Button variant="dangerOutline" size="sm" icon={Ban} onClick={() => setReject(true)}>Reject</Button>}
        </div>
      </div>

      {guardianMsg && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center gap-2">
            <Send className="h-4 w-4 text-emerald-600" />
            <p className="text-[13px] font-bold text-emerald-800">Guardian alert delivered — exact message sent to {a.guardian_name || "the parent/guardian"}:</p>
            <button className="ml-auto text-[11.5px] font-semibold text-emerald-700 hover:underline" onClick={() => setGuardianMsg(null)}>Dismiss</button>
          </div>
          <pre className="learnx-scroll mt-2.5 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-emerald-100 bg-white px-4 py-3 font-sans text-[12.5px] leading-relaxed text-slate-700">{guardianMsg}</pre>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Applicant &amp; family">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
            {[["Date of birth", a.dob], ["Gender", a.gender], ["Guardian", a.guardian_name], ["Phone", a.guardian_phone], ["Email", a.guardian_email], ["Source", a.source], ["Applied", a.created_at?.slice(0, 10)], ["Stale", a.stale_days ? `${a.stale_days} days` : "fresh"]].map(([k, v]) => (
              <div key={k as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{k}</dt><dd className="text-lx-navy">{(v as string) || "—"}</dd></div>
            ))}
          </dl>
        </Panel>
        <Panel title="Stage history" subtitle="Full audit of transitions">
          <ol className="relative space-y-3 pl-4">
            {(data?.history || []).map((h: any) => (
              <li key={h.id} className="relative">
                <span className="absolute -left-4 top-1 h-2 w-2 rounded-full bg-lx-primary" />
                <div className="text-[12.5px] font-semibold text-lx-navy">{h.from_stage || "—"} → {h.to_stage}</div>
                <div className="text-[11px] text-slate-400">{h.actor || "Admissions desk"} · {h.changed_at?.slice(0, 16)} {h.note ? `· ${h.note}` : ""}</div>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Documents" subtitle="Collected at the desk">
          <div className="space-y-2">
            {docRows.map(([k, label]) => (
              <div key={k} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12.5px]">
                <span className="text-lx-navy">{label}</span>
                <StatusChip status={docs[k] ? "verified" : "pending"} />
              </div>
            ))}
            <p className="pt-1 text-[11px] text-slate-400">Incomplete items are shown as pending — never treated as received.</p>
          </div>
        </Panel>
        <Panel title="Health notes" subtitle="Restricted — nurse &amp; authorised staff">
          <div className="space-y-2 text-[12.5px]">
            {[["Allergies", medical.allergies], ["Conditions", medical.conditions], ["Medications", medical.medications]].map(([k, v]) => (
              <div key={k as string} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2">
                <span className="text-slate-500">{k}</span><span className="font-medium text-lx-navy">{(v as string) || "—"}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Decision" subtitle="Server-validated, audit-logged">
          {a.stage === "Rejected" ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-700">
              <b>Rejected.</b> The reason is recorded in the audit trail and the guardian was notified.
            </div>
          ) : a.stage === "Enrolment" ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[12.5px] text-lx-positive">
              <b>Enrolled.</b> A student record exists and is linked to this application — enrolment is idempotent on retry.
            </div>
          ) : (
            <div className="space-y-3 text-[12.5px] text-lx-ink">
              <p>Current stage: <b className="text-lx-navy">{STAGE_LABELS[a.stage] || a.stage}</b>. The next server-validated transition is <b className="text-lx-navy">{STAGE_LABELS[nextStage(a.stage)] || "—"}</b>.</p>
              <p className="text-slate-400">Approving records the decision, notifies the guardian with the structured update, and appends to the immutable stage history.</p>
              {nextStage(a.stage) && <Button variant="primary" size="sm" onClick={advance}>Approve → {STAGE_LABELS[nextStage(a.stage)]}</Button>}
            </div>
          )}
        </Panel>
      </div>

      <Modal open={reject} onClose={() => setReject(false)} title="Reject application" eyebrow="Destructive action"
        footer={<><Button variant="outline" onClick={() => setReject(false)}>Cancel</Button>
          <Button variant="danger" disabled={reason.trim().length < 5} onClick={doReject}>Reject application</Button></>}>
        <Field label="Rejection reason" required hint="Audit-logged with your name; the guardian receives the structured notice."><textarea rows={3} className={inputCls} value={reason} onChange={e => setReason(e.target.value)} /></Field>
      </Modal>

      <BnrAdmitDialog open={admitOpen} onClose={() => setAdmitOpen(false)} application={a} onAdmitted={reload} />
    </div>
  );
}

/* ---------- SEAT FORECAST (wow) — kept from the previous build, reachable from KG hub ---------- */
function SeatForecastPanel() {
  const { data, loading, error, reload } = useApi<any>("/api/admissions/seat-forecast");
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const rows = data?.rows || [], mom = data?.momentum || {};
  const conv = data?.conversion || {};
  const verdictTone = (v: string) => v.startsWith("Full") ? "bg-red-50 text-red-600" : v === "Healthy" ? "bg-emerald-50 text-lx-positive" : v === "Needs push" ? "bg-amber-50 text-lx-attention" : "bg-red-50 text-red-600";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <KpiCard label="Momentum (30d)" value={mom.last30 ?? "—"} icon={UserPlus} context={`prior 30d: ${mom.prior30 ?? 0} new enquiries`} />
        <KpiCard label="Grades at Risk" value={rows.filter((r: any) => r.verdict === "Critical" || r.verdict === "Needs push").length} icon={AlertTriangle} tone="bg-amber-50 text-lx-attention" context="projected fill < 75%" />
        <KpiCard label="Oversubscribed" value={rows.filter((r: any) => r.projected_fill > 100).length} icon={Users} tone="bg-red-50 text-red-600" context="waitlist candidates" />
        <KpiCard label="Weighted Pipeline" value={rows.reduce((t: number, r: any) => t + (r.weighted_pipeline || 0), 0)} icon={Sparkles} tone="bg-violet-50 text-lx-ai" context="own-history conversion applied" />
      </div>
      <DataTable rows={rows} columns={[
        { key: "grade", label: "Grade", render: r => <span className="font-semibold">{r.grade}</span> },
        { key: "seats", label: "Seats", render: r => <span>{r.seats} <span className="text-slate-400">({r.sections}×40)</span></span> },
        { key: "enrolled", label: "Enrolled" },
        { key: "fill", label: "Fill %", render: r => <div className="flex items-center gap-2"><div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${r.fill > 100 ? "bg-red-500" : r.fill >= 75 ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${Math.min(100, r.fill)}%` }} /></div><span className="text-[12px] font-medium">{r.fill}%</span></div> },
        { key: "pipeline", label: "Live Pipeline" },
        { key: "weighted_pipeline", label: "Weighted", render: r => <span className="font-medium text-lx-ai">{r.weighted_pipeline}</span> },
        { key: "projected_fill", label: "Projected", render: r => <span className={`font-semibold ${r.projected_fill > 100 ? "text-red-600" : r.projected_fill >= 75 ? "text-lx-positive" : "text-lx-attention"}`}>{r.projected_fill}%</span> },
        { key: "verdict", label: "Verdict", render: r => <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${verdictTone(r.verdict)}`}>{r.verdict}</span> },
      ]} />
      <Banner tone="ai" title="How the weighting works">
        Each stage's contribution is the school's OWN historical stage→enrolment conversion, measured from {Object.entries(conv).length} tracked stages (e.g. Interview→Enrolment {Math.round((conv.Interview || 0) * 100)}%). {data?.note}
      </Banner>
    </div>
  );
}

export function AdmissionForecastView() {
  return (
    <div className="space-y-4">
      <Hero title="Seat Forecast" subtitle="Weighted pipeline projections from the school's own conversion history" icon={Sparkles} />
      <SeatForecastPanel />
    </div>
  );
}

/* ---------- KG VISITS (unchanged from previous build) ---------- */
export function KgVisitsView() {
  const { data, loading, error, reload } = useApi<any>("/api/admissions/kg-visits");
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<any>({ family_name: "", phone: "", visit_date: "", slot: "09:30", visitors: 2 });
  const [err, setErr] = React.useState("");
  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <Hero title="KG Campus Visits" subtitle="Schedule and manage kindergarten campus tours" icon={CalendarHeart}
        action={<Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>Schedule visit</Button>} />
      <Panel title="Visit schedule">
        <DataTable rows={data?.visits || []} columns={[
          { key: "family_name", label: "Family" },
          { key: "phone", label: "Phone" },
          { key: "visit_date", label: "Date" },
          { key: "slot", label: "Slot" },
          { key: "visitors", label: "Visitors" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          { key: "actions", label: "Actions", className: "text-right", render: r => (
            <div className="flex justify-end gap-1.5">
              {r.status === "Scheduled" && <>
                <Button size="sm" variant="soft" onClick={async () => { await api(`/api/admissions/kg-visits/${r.id}/status`, { method: "POST", body: JSON.stringify({ status: "Completed" }) }); reload(); }}>Mark completed</Button>
                <Button size="sm" variant="dangerOutline" onClick={async () => { await api(`/api/admissions/kg-visits/${r.id}/status`, { method: "POST", body: JSON.stringify({ status: "No-show" }) }); reload(); }}>No-show</Button>
              </>}
            </div>) },
        ]} empty={<EmptyState title="No campus visits scheduled" description="Schedule a kindergarten tour for prospective families." icon={CalendarHeart} />} />
      </Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Schedule KG campus visit"
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => { setErr(""); try { await api("/api/admissions/kg-visits", { method: "POST", body: JSON.stringify(form) }); setOpen(false); reload(); } catch (e: any) { setErr(e.message); } }}>Schedule</Button></>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Family Name" required><input className={inputCls} value={form.family_name} onChange={e => setForm({ ...form, family_name: e.target.value })} /></Field>
          <Field label="Phone" required><input className={inputCls} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+91…" /></Field>
          <Field label="Visit Date" required><input type="date" className={inputCls} value={form.visit_date} onChange={e => setForm({ ...form, visit_date: e.target.value })} /></Field>
          <Field label="Slot"><select className={inputCls} value={form.slot} onChange={e => setForm({ ...form, slot: e.target.value })}><option>09:30</option><option>11:00</option><option>14:00</option></select></Field>
          <Field label="Visitors"><input type="number" min={1} max={6} className={inputCls} value={form.visitors} onChange={e => setForm({ ...form, visitors: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}

/* ---------- KG ADMISSION hub (shortcut destination; adds Seat Forecast card) ---------- */
export function KgAdmissionView() {
  return (
    <div className="space-y-4">
      <Hero title="KG Admission" subtitle="AI-assisted kindergarten assessments" icon={Sparkles} />
      <Banner tone="ai" title="AI-assisted workflow">
        The KG admission assessment uses the AG-YLD yield scorer to prioritise follow-ups and structure readiness notes.
        The AI pill marks assistance available — it does not imply automatic approval and never replaces staff review.
      </Banner>
      <CardGrid>
        <ModuleCard title="Assessment queue" description="Readiness observations for scheduled KG assessments" icon={Sparkles} badge="AI" onClick={() => useApp.getState().navigate("admissions", "visits")} tint="bg-violet-50 text-lx-ai" />
        <ModuleCard title="Campus visits" description="Tours booked by KG families" icon={CalendarHeart} onClick={() => useApp.getState().navigate("admissions", "pipeline", { enquiries_grade: "kg" }, "Admission Pipeline")} />
        <ModuleCard title="Admission pipeline" description="KG applications in the enrolment funnel" icon={UserPlus} onClick={() => useApp.getState().navigate("admissions", "pipeline")} />
        <ModuleCard title="Seat Forecast" description="Weighted pipeline projections per grade" icon={AlertTriangle} badge="SMART" onClick={() => useApp.getState().navigate("admissions", "forecast")} tint="bg-amber-50 text-lx-attention" />
      </CardGrid>
    </div>
  );
}
