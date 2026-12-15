"use client";
import { CUR, applyRegional } from "@/lib/school/locale";
// Settings — per School_ERP_Settings_CMS_Architecture_Handoff.pdf (17 Oct 2026).
// Landing (4 cards) → My Account · School Settings (General/Domain/Branding/
// Notifications/Integrations/Login & Access Policies) · User Manual & Guides.
// The CMS Website Builder lives in ../cms/cms-workspace.tsx.
import * as React from "react";
import { Settings as SettingsIcon, UserCog, School, Globe2, BookOpen, Camera, Check, Copy, KeyRound, Palette, BellRing, Plug, ShieldCheck, ChevronRight, Upload, FileText, Search as SearchIcon, CircleCheck, Clock, Loader2, AlertTriangle, RefreshCw, HelpCircle, GraduationCap, Bus, MessagesSquare, ClipboardList, Sparkles, Wrench, Send, Smartphone, Mail, ExternalLink } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { HubCards, Hero, ModuleCard, CardGrid, Panel, Button, Field, inputCls, Banner, LoadingSkeleton, ErrorState, StatusChip, useApi, EmptyState, TRANSIENT_DB_ERROR } from "../shared";

const n = useApp.getState().navigate;

/* ============ tiny local UI atoms (spec-styled) ============ */
function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-[#3048B8]" : "bg-slate-300"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}
function ToggleRow({ title, desc, checked, onChange }: { title: string; desc?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-lx-border bg-white px-4 py-3.5">
      <div className="min-w-0">
        <div className="text-[13.5px] font-semibold text-lx-navy">{title}</div>
        {desc && <div className="mt-0.5 text-[12px] leading-relaxed text-lx-ink">{desc}</div>}
      </div>
      <div className="ml-auto"><Toggle checked={checked} onChange={onChange} label={title} /></div>
    </div>
  );
}
function StickySave({ label, saving, dirty, onSave }: { label: string; saving: boolean; dirty: boolean; onSave: () => void }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-5 mt-4 flex items-center gap-3 border-t border-lx-border bg-white/95 px-5 py-3.5 backdrop-blur">
      <Button variant="primary" size="sm" disabled={saving || !dirty} onClick={onSave}>
        {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</> : label}
      </Button>
      {dirty && <span className="text-[11.5px] text-amber-700">You have unsaved changes</span>}
    </div>
  );
}
function SaveBtn({ label, saving, onClick }: { label: string; saving: boolean; onClick: () => void }) {
  return <Button variant="primary" size="sm" disabled={saving} onClick={onClick}>{saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</> : label}</Button>;
}
const SUBNAV = [
  { key: "general", label: "General", icon: School },
  { key: "domain", label: "Domain", icon: Globe2 },
  { key: "branding", label: "School Branding", icon: Palette },
  { key: "notifications", label: "Notifications", icon: BellRing },
  { key: "alert-delivery", label: "Alert Delivery", icon: Send },
  { key: "integrations", label: "Integrations", icon: Plug },
  { key: "security", label: "Login & Access Policies", icon: ShieldCheck },
];

/* ============ LANDING (SCREEN 02) ============ */
export function SettingsLanding() {
  return (
    <div className="space-y-5">
      <Hero title="Settings" subtitle="School configuration & CMS builder" icon={SettingsIcon} />
      <HubCards name="settings">
        <ModuleCard title="My Account" description="Profile photo, name, phone, sign-in email and password" icon={UserCog} onClick={() => n("settings", "account")} />
        <ModuleCard title="School Settings" description="Identity, boards, domain, branding, notifications, alert delivery, integrations and access policies" icon={School} onClick={() => n("settings", "school", { section: "general" })} />
        <ModuleCard title="CMS Website Builder" description="Themes, pages, sections, custom forms and the public school website" icon={Globe2} badge="CMS" cta="Launch Builder" onClick={() => n("settings", "cms", { tab: "theme" })} tint="bg-violet-50 text-lx-ai" />
        <ModuleCard title="User Manual & Guides" description="Step-by-step playbooks for every desk — admissions, fees, exams, transport" icon={BookOpen} onClick={() => n("settings", "guides")} />
      </HubCards>
    </div>
  );
}

/* ============ MY ACCOUNT (SCREEN 01) ============ */
export function MyAccountView() {
  const { user } = useApp();
  const q = useApi<any>("/api/settings/account");
  const [name, setName] = React.useState(""); const [phone, setPhone] = React.useState("");
  const [photo, setPhoto] = React.useState("");
  const [savingProfile, setSavingProfile] = React.useState(false);
  const [current, setCurrent] = React.useState(""); const [next, setNext] = React.useState(""); const [confirm, setConfirm] = React.useState("");
  const [savingPwd, setSavingPwd] = React.useState(false); const [pwdErr, setPwdErr] = React.useState("");
  const fileRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (q.data?.account) { setName(q.data.account.name || ""); setPhone(q.data.account.phone || ""); setPhoto(q.data.account.avatar || ""); }
  }, [q.data]);
  if (q.loading) return <LoadingSkeleton rows={6} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const acc = q.data?.account || {};
  const dirty = name !== (acc.name || "") || phone !== (acc.phone || "") || photo !== (acc.avatar || "");
  return (
    <div className="space-y-4">
      <Hero title="My Account" subtitle="Your profile, sign-in identity and password" icon={UserCog} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Profile" subtitle="Shown on your staff ID, audit trail and document approvals">
          <div className="flex items-center gap-4">
            <div className="relative">
              {photo ? <img src={photo} alt="Profile" className="h-16 w-16 rounded-full border-2 border-lx-border object-cover" />
                : <div className="flex h-16 w-16 items-center justify-center rounded-full bg-lx-selected text-[20px] font-bold text-lx-primary">{(name || "U").split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</div>}
              <button aria-label="Change photo" onClick={() => fileRef.current?.click()} className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#3048B8] text-white shadow">
                <Camera className="h-3.5 w-3.5" />
              </button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={e => {
                const f = e.target.files?.[0]; if (!f) return;
                if (f.size > 300_000) return toast({ title: "Photo too large", description: "Please choose an image under 300 KB." });
                const rd = new FileReader(); rd.onload = () => setPhoto(String(rd.result)); rd.readAsDataURL(f);
              }} />
            </div>
            <div className="text-[12.5px] leading-relaxed text-lx-ink">
              <div className="font-semibold text-lx-navy">Profile photo</div>
              PNG, JPG, WEBP or GIF · up to 300 KB.<br />
              {photo && <button className="mt-1 text-[11.5px] font-semibold text-red-600" onClick={() => setPhoto("")}>Remove photo</button>}
            </div>
          </div>
          <div className="mt-4 space-y-3">
            <Field label="Full name" required><input className={inputCls} value={name} onChange={e => setName(e.target.value)} /></Field>
            <Field label="Phone" hint="Optional — used for password recovery calls."><input className={inputCls} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 …" /></Field>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <SaveBtn label="Save profile" saving={savingProfile} onClick={async () => {
              setSavingProfile(true);
              try {
                const r = await api<any>("/api/settings/account", { method: "PUT", body: JSON.stringify({ name, phone, avatar: photo }) });
                toast({ title: "Profile saved", description: r.message }); q.reload();
              } catch (e: any) { toast({ title: "Could not save profile", description: e.message }); } finally { setSavingProfile(false); }
            }} />
            {dirty && <span className="text-[11.5px] text-amber-700">Unsaved changes</span>}
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Sign-in & role" subtitle="Managed by the school administration">
            <dl className="grid grid-cols-2 gap-4 text-[12.5px]">
              {[["Sign-in email", acc.email], ["Role", acc.role], ["Employee ID", acc.employee_id || "—"], ["Branch", acc.branch || "—"]].map(([k, v]) => (
                <div key={k as string}><dt className="text-[11px] font-semibold uppercase text-slate-400">{k}</dt><dd className="mt-0.5 font-medium text-lx-navy">{v as string}</dd></div>))}
            </dl>
            <Banner tone="info">Your sign-in email and role are read-only here. Ask a School Super Admin to change them (Administration → Users).</Banner>
          </Panel>
          <Panel title="Change password" subtitle="Minimum 6 characters — audit-logged">
            <div className="space-y-3">
              <Field label="Current password" required><input type="password" className={inputCls} value={current} onChange={e => setCurrent(e.target.value)} /></Field>
              <Field label="New password" required hint="Minimum 6 characters."><input type="password" className={inputCls} value={next} onChange={e => setNext(e.target.value)} /></Field>
              <Field label="Confirm new password" required><input type="password" className={inputCls} value={confirm} onChange={e => setConfirm(e.target.value)} /></Field>
              {pwdErr && <Banner tone="danger">{pwdErr}</Banner>}
              <SaveBtn label="Update password" saving={savingPwd} onClick={async () => {
                setPwdErr("");
                if (next !== confirm) return setPwdErr("New passwords do not match.");
                if (next.length < 6) return setPwdErr("New password must be at least 6 characters.");
                setSavingPwd(true);
                try {
                  await api("/api/auth/change-password", { method: "POST", body: JSON.stringify({ current, next }) });
                  toast({ title: "Password updated", description: "Use your new password at the next sign-in." });
                  setCurrent(""); setNext(""); setConfirm("");
                } catch (e: any) { setPwdErr(e.message); } finally { setSavingPwd(false); }
              }} />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ============ SCHOOL SETTINGS (SCREENS 03–09) ============ */
export function SchoolSettingsView({ section: initial }: { section?: string }) {
  const [section, setSection] = React.useState(initial || "general");
  React.useEffect(() => { if (initial) setSection(initial); }, [initial]);
  const overview = useApi<any>("/api/settings/school/domain");
  const s = overview.data?.domain || {};
  return (
    <div className="space-y-4">
      {/* hero band with school name + subdomain + DNS status pills */}
      <div className="rounded-2xl bg-gradient-to-r from-[#EEF2FF] to-[#F6F8FF] p-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#3048B8] text-white"><School className="h-5 w-5" /></div>
          <div>
            <h1 className="text-lg font-bold text-lx-navy">School Settings</h1>
            <p className="text-[12.5px] text-lx-ink">Identity, boards, domain, branding and policies for the whole school</p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <StatusChip status={`Tenant: ${s.tenant_subdomain || "silveroak"}.${s.domain_suffix || "learnx.school"}`} />
            <StatusChip status={s.verification_status === "verified" ? "DNS Verified" : `DNS ${s.verification_status === "failed" ? "Failed" : "Pending"}`} />
            <StatusChip status={s.enforce_ssl ? "HTTPS enforced" : "HTTPS off"} />
          </div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        {/* secondary vertical nav card */}
        <div className="h-max rounded-2xl border border-lx-border bg-white p-2">
          {SUBNAV.map(item => (
            <button key={item.key} onClick={() => setSection(item.key)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-[13px] font-medium transition-colors ${section === item.key ? "bg-[#EEF2FF] text-[#3048B8]" : "text-lx-ink hover:bg-lx-soft"}`}>
              <item.icon className="h-4 w-4" /> {item.label}
              {section === item.key && <ChevronRight className="ml-auto h-3.5 w-3.5" />}
            </button>))}
        </div>
        <div>
          {section === "general" && <GeneralSection />}
          {section === "domain" && <DomainSection />}
          {section === "branding" && <BrandingSection />}
          {section === "notifications" && <NotificationsSection />}
          {section === "alert-delivery" && <AlertDeliverySection />}
          {section === "integrations" && <IntegrationsSection />}
          {section === "security" && <SecuritySection />}
        </div>
      </div>
    </div>
  );
}

/* ---- General (SCREENS 03 + 04) ---- */
function GeneralSection() {
  const q = useApi<any>("/api/settings/school/general");
  const [f, setF] = React.useState<any>(null); const [boards, setBoards] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false); const [err, setErr] = React.useState("");
  React.useEffect(() => {
    if (q.data) {
      setF(q.data.settings); setBoards((q.data.boards || []).filter((b: any) => b.is_active).map((b: any) => b.board_code));
    }
  }, [q.data]);
  if (q.loading) return <LoadingSkeleton rows={8} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!f) return null;
  const meta = q.data.meta;
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const toggleBoard = (code: string) => setBoards(bs => bs.includes(code) ? bs.filter(x => x !== code) : [...bs, code]);
  const save = async () => {
    setErr(""); setSaving(true);
    try {
      const r = await api<any>("/api/settings/school/general", { method: "PUT", body: JSON.stringify({ ...f, boards }) });
      applyRegional({ currency: f.currency, timezone: f.timezone, language: f.language });
      toast({ title: "General settings saved", description: `${r.message} Currency ${f.currency}, timezone ${String(f.timezone || "").split(" ")[0]} and ${f.language} interface are now applied across the app.` }); q.reload();
    } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  };
  return (
    <Panel title="School Information & Regional Profile" subtitle="Identity and campus details used across portals, receipts and staff dashboards">
      <div className="space-y-5">
        {err && <Banner tone="danger">{err}</Banner>}
        <div>
          <div className="mb-2.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-slate-400"><School className="h-3.5 w-3.5" /> Identity & contact</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="School name" required><input className={inputCls} value={f.school_name || ""} onChange={e => set("school_name", e.target.value)} /></Field>
            <Field label="Principal / Head of School"><input className={inputCls} value={f.principal_name || ""} onChange={e => set("principal_name", e.target.value)} /></Field>
            <Field label="Official phone number"><input className={inputCls} value={f.official_phone || ""} onChange={e => set("official_phone", e.target.value)} /></Field>
            <Field label="Official email" required><input type="email" className={inputCls} value={f.official_email || ""} onChange={e => set("official_email", e.target.value)} /></Field>
          </div>
        </div>
        <div>
          <div className="mb-2.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-slate-400"><Globe2 className="h-3.5 w-3.5" /> Campus address</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Campus address" ><input className={inputCls} value={f.campus_address || ""} onChange={e => set("campus_address", e.target.value)} /></Field>
            <Field label="City"><input className={inputCls} value={f.city || ""} onChange={e => set("city", e.target.value)} /></Field>
            <Field label="State"><input className={inputCls} value={f.state || ""} onChange={e => set("state", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pincode / postal code"><input className={inputCls} value={f.pincode || ""} onChange={e => set("pincode", e.target.value)} /></Field>
              <Field label="Established"><input type="number" className={inputCls} value={f.established_year || ""} onChange={e => set("established_year", e.target.value)} /></Field>
            </div>
            <Field label="Country"><input className={inputCls} value={f.country || ""} onChange={e => set("country", e.target.value)} /></Field>
          </div>
        </div>
        <div>
          <div className="mb-2.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-slate-400"><GraduationCap className="h-3.5 w-3.5" /> Boards & affiliation</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Primary board" required hint="Must be one of the active boards below.">
              <select className={inputCls} value={f.primary_board || "CBSE"} onChange={e => set("primary_board", e.target.value)}>
                {meta.board_options.map((b: string) => <option key={b} value={b}>{b}</option>)}
              </select>
            </Field>
            <Field label="Board affiliation / school registration number"><input className={inputCls} value={f.board_registration || ""} onChange={e => set("board_registration", e.target.value)} placeholder="e.g. 1130457" /></Field>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {meta.board_options.map((code: string) => {
              const on = boards.includes(code);
              return (
                <button key={code} type="button" onClick={() => toggleBoard(code)} aria-pressed={on}
                  className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${on ? "border-[#3048B8] bg-[#EEF2FF] text-[#3048B8]" : "border-lx-border bg-white text-lx-ink hover:border-slate-300"}`}>
                  {on ? <Check className="h-3.5 w-3.5" /> : <span className="h-3.5 w-3.5 rounded-full border border-slate-300" />} {code}
                </button>);
            })}
          </div>
          <div className="mt-1.5 text-[11.5px] text-lx-ink">Active boards: {boards.join(", ") || "none — at least one required"}</div>
        </div>
        <div>
          <div className="mb-2.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-slate-400"><Globe2 className="h-3.5 w-3.5" /> Regional defaults</div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="System currency"><select className={inputCls} value={f.currency || ""} onChange={e => set("currency", e.target.value)}>{meta.currencies.map((x: string) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Institution timezone"><select className={inputCls} value={f.timezone || ""} onChange={e => set("timezone", e.target.value)}>{meta.timezones.map((x: string) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Default interface language"><select className={inputCls} value={f.language || ""} onChange={e => set("language", e.target.value)}>{meta.languages.map((x: string) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Academic year cycle (start month)"><select className={inputCls} value={f.academic_year_start || ""} onChange={e => set("academic_year_start", e.target.value)}>{meta.months.map((x: string) => <option key={x}>{x}</option>)}</select></Field>
          </div>
        </div>
      </div>
      <StickySave label="Save General Settings" saving={saving} dirty onSave={save} />
      <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">These values flow into parent and staff portals, fee receipts, report cards, ID cards and staff dashboards automatically. Currency, timezone and interface language apply to every screen as soon as you save.</p>
    </Panel>
  );
}

/* ---- Domain (SCREEN 05) ---- */
function DomainSection() {
  const q = useApi<any>("/api/settings/school/domain");
  const [f, setF] = React.useState<any>(null); const [saving, setSaving] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false); const [err, setErr] = React.useState("");
  const [copied, setCopied] = React.useState("");
  React.useEffect(() => { if (q.data?.domain) setF(q.data.domain); }, [q.data]);
  if (q.loading) return <LoadingSkeleton rows={6} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!f) return null;
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const copy = async (text: string, tag: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(tag); setTimeout(() => setCopied(""), 1800); }
    catch { toast({ title: "Copy not available", description: `Select manually: ${text}` }); }
  };
  const status = f.verification_status;
  return (
    <Panel title="Domain & White-Label Setup" subtitle="Serve portals and the public website from your own domain">
      <div className="space-y-5">
        {err && <Banner tone="danger">{err}</Banner>}
        {/* verification status */}
        <div className={`flex flex-wrap items-center gap-3 rounded-xl border p-4 ${status === "verified" ? "border-emerald-200 bg-emerald-50" : status === "failed" ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
          {status === "verified" ? <CircleCheck className="h-5 w-5 text-emerald-600" /> : status === "failed" ? <AlertTriangle className="h-5 w-5 text-red-500" /> : <Clock className="h-5 w-5 text-amber-500" />}
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold capitalize">{status === "not_configured" ? "Not configured" : `Verification ${status}`}</div>
            <div className="text-[12px] leading-relaxed">{f.verification_note || "Add your custom domain below and place the DNS record — verification is asynchronous and always honest."}</div>
          </div>
          {f.custom_domain && <Button size="sm" variant="outline" icon={RefreshCw} disabled={verifying} onClick={async () => {
            setVerifying(true);
            try {
              const r = await api<any>("/api/settings/school/domain/verify", { method: "POST" });
              toast({ title: `Domain check: ${r.status}`, description: r.note });
              q.reload();
            } catch (e: any) { toast({ title: "Verification failed", description: e.message }); } finally { setVerifying(false); }
          }}>{verifying ? "Checking DNS…" : "Verify Domain"}</Button>}
        </div>
        {/* DNS card */}
        <div>
          <div className="mb-2 text-[12px] font-bold uppercase tracking-wide text-slate-400">DNS configuration</div>
          <div className="overflow-hidden rounded-xl border border-lx-border">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-lx-soft text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-2.5">Type</th><th className="px-4 py-2.5">Host name</th><th className="px-4 py-2.5">Points to</th><th className="px-4 py-2.5 text-right">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-lx-border bg-white">
                {(q.data?.dns_records || []).map((rec: any, i: number) => (
                  <tr key={i}>
                    <td className="px-4 py-2.5 font-semibold text-lx-navy">{rec.type}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px] text-lx-ink">{rec.host}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px] text-lx-ink">{rec.points_to}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button size="sm" variant="ghost" icon={copied === `${i}` ? Check : Copy} onClick={() => copy(rec.points_to, String(i))}>{copied === `${i}` ? "Copied" : "Copy"}</Button>
                    </td>
                  </tr>))}
              </tbody>
            </table>
          </div>
        </div>
        {/* School URLs */}
        <div>
          <div className="mb-2 text-[12px] font-bold uppercase tracking-wide text-slate-400">School URLs</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Official custom domain" hint="e.g. www.silveroakhigh.edu.in — verify after your registrar confirms the CNAME.">
              <input className={inputCls} value={f.custom_domain || ""} onChange={e => set("custom_domain", e.target.value)} placeholder="www.yourschool.edu.in" />
            </Field>
            <Field label="LearnX dedicated subdomain" hint="Always available as your fallback portal.">
              <div className="flex items-center gap-2">
                <input className={inputCls + " flex-1"} value={f.tenant_subdomain || ""} onChange={e => set("tenant_subdomain", e.target.value)} />
                <span className="whitespace-nowrap rounded-lg bg-lx-soft px-3 py-2 text-[12.5px] font-semibold text-lx-ink">.{f.domain_suffix || "learnx.school"}</span>
              </div>
            </Field>
            <Field label="Fallback portal URL"><input className={inputCls} value={f.fallback_url || ""} onChange={e => set("fallback_url", e.target.value)} placeholder="https://…" /></Field>
            <div className="flex items-end pb-1">
              <ToggleRow title="Enforce SSL / HTTPS" desc="Redirect all http:// traffic to https:// and require TLS for portals." checked={!!f.enforce_ssl} onChange={v => set("enforce_ssl", v)} />
            </div>
          </div>
        </div>
      </div>
      <StickySave label="Save Domain Settings" saving={saving} dirty onSave={async () => {
        setErr(""); setSaving(true);
        try {
          const r = await api<any>("/api/settings/school/domain", { method: "PUT", body: JSON.stringify(f) });
          toast({ title: "Domain settings saved", description: r.message }); q.reload();
        } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
      }} />
      <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">DNS changes propagate globally in 24–48 hours. The LearnX subdomain keeps serving until your custom domain verifies — nothing goes dark.</p>
    </Panel>
  );
}

/* ---- Branding (SCREEN 06) ---- */
function BrandingSection() {
  const q = useApi<any>("/api/settings/school/branding");
  const [f, setF] = React.useState<any>(null); const [saving, setSaving] = React.useState(false); const [err, setErr] = React.useState("");
  const [preview, setPreview] = React.useState(false);
  const logoRef = React.useRef<HTMLInputElement>(null); const sigRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { if (q.data?.branding) setF(q.data.branding); }, [q.data]);
  if (q.loading) return <LoadingSkeleton rows={6} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!f) return null;
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const pick = (k: string, ref: React.RefObject<HTMLInputElement | null>) => ref.current?.click();
  const readFile = (k: string, file: File) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return toast({ title: "Unsupported format", description: "Please choose a PNG, JPG or WEBP image." });
    if (file.size > 400_000) return toast({ title: "Image too large", description: "Please use an image under 400 KB." });
    const rd = new FileReader(); rd.onload = () => set(k, rd.result); rd.readAsDataURL(file);
  };
  return (
    <Panel title="School Branding" subtitle="Identity printed on invoices, receipts and official documents">
      <div className="space-y-5">
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="School name (printed on invoices)" required><input className={inputCls} value={f.invoice_school_name || ""} onChange={e => set("invoice_school_name", e.target.value)} /></Field>
          <Field label="Registration / affiliation #"><input className={inputCls} value={f.registration_no || ""} onChange={e => set("registration_no", e.target.value)} /></Field>
          <Field label="Official address"><input className={inputCls} value={f.official_address || ""} onChange={e => set("official_address", e.target.value)} /></Field>
          <Field label="Official phone"><input className={inputCls} value={f.official_phone || ""} onChange={e => set("official_phone", e.target.value)} /></Field>
          <Field label="Accounts / billing email"><input type="email" className={inputCls} value={f.accounts_email || ""} onChange={e => set("accounts_email", e.target.value)} /></Field>
          <Field label="Public website"><input className={inputCls} value={f.public_website || ""} onChange={e => set("public_website", e.target.value)} placeholder="https://…" /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["logo_url", "School logo", logoRef], ["signature_url", "Digital signature image", sigRef]] as const).map(([k, label, ref]) => (
            <div key={k} className="rounded-xl border border-dashed border-lx-border bg-lx-soft/40 p-4">
              <div className="text-[12px] font-bold text-lx-navy">{label}</div>
              <div className="mt-1 text-[11.5px] text-lx-ink">PNG, JPG or WEBP · up to 400 KB</div>
              <div className="mt-3 flex items-center gap-3">
                {f[k] ? <img src={f[k]} alt={label} className="h-14 rounded-lg border border-lx-border bg-white p-1.5 object-contain" /> : <div className="flex h-14 w-20 items-center justify-center rounded-lg border border-lx-border bg-white text-[10.5px] text-slate-400">No image</div>}
                <input ref={ref as any} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) readFile(k, file); }} />
                <Button size="sm" variant="outline" icon={Upload} onClick={() => pick(k, ref as any)}>Upload</Button>
                {f[k] && <button className="text-[11.5px] font-semibold text-red-600" onClick={() => set(k, "")}>Remove</button>}
              </div>
            </div>))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Signatory name" required><input className={inputCls} value={f.signer_name || ""} onChange={e => set("signer_name", e.target.value)} /></Field>
          <Field label="Signatory designation" required><input className={inputCls} value={f.signer_designation || ""} onChange={e => set("signer_designation", e.target.value)} placeholder="Principal" /></Field>
          <Field label="Receipt footer note"><input className={inputCls} value={f.receipt_footer || ""} onChange={e => set("receipt_footer", e.target.value)} /></Field>
        </div>
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" icon={FileText} onClick={() => setPreview(true)}>Preview invoice template</Button>
          <SaveBtn label="Save School Branding" saving={saving} onClick={async () => {
            setErr(""); setSaving(true);
            try { const r = await api<any>("/api/settings/school/branding", { method: "PUT", body: JSON.stringify(f) }); toast({ title: "Branding saved", description: r.message }); q.reload(); }
            catch (e: any) { setErr(e.message); } finally { setSaving(false); }
          }} />
        </div>
      </div>
      {preview && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-800/70 p-6" role="dialog" aria-modal="true" onClick={() => setPreview(false)}>
          <div className="max-h-[85vh] w-[560px] overflow-auto rounded-2xl bg-white p-8 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-lx-border pb-4">
              {f.logo_url ? <img src={f.logo_url} alt="logo" className="h-12 object-contain" /> : <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-lx-selected font-bold text-lx-primary">SOHS</div>}
              <div>
                <div className="text-[15px] font-bold text-lx-navy">{f.invoice_school_name}</div>
                <div className="text-[10.5px] text-slate-500">{f.registration_no}</div>
              </div>
              <div className="ml-auto text-right text-[10.5px] text-slate-500">{f.official_address}<br />{f.official_phone} · {f.accounts_email}</div>
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-widest text-slate-400">Fee receipt — sample</div>
            <div className="mt-2 space-y-1.5 text-[12px] text-lx-navy">
              <div className="flex justify-between border-b border-dashed border-lx-border pb-1.5"><span>Receipt</span><b>RCPT-07492-58599</b></div>
              <div className="flex justify-between border-b border-dashed border-lx-border pb-1.5"><span>Student</span><b>Ananya Joshi · Grade 7 A</b></div>
              <div className="flex justify-between border-b border-dashed border-lx-border pb-1.5"><span>Term fee (Q2 2026-27)</span><b>{CUR()} 41,000.00</b></div>
              <div className="flex justify-between text-[14px] font-bold"><span>Paid</span><span>{CUR()} 41,000.00</span></div>
            </div>
            <div className="mt-8 flex items-end justify-between">
              <div className="text-[10.5px] leading-relaxed text-slate-400">{f.receipt_footer}</div>
              <div className="text-center">
                {f.signature_url ? <img src={f.signature_url} alt="signature" className="h-10 object-contain" /> : <div className="h-10" />}
                <div className="mt-1 border-t border-lx-navy pt-1 text-[11px] font-semibold text-lx-navy">{f.signer_name}</div>
                <div className="text-[10px] text-slate-500">{f.signer_designation}</div>
              </div>
            </div>
            <div className="mt-4 text-center text-[10px] text-slate-300">Preview uses your draft branding — click outside to close.</div>
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ---- Notifications (SCREEN 07) ---- */
function NotificationsSection() {
  const q = useApi<any>("/api/settings/school/notifications");
  const [channels, setChannels] = React.useState<any[]>([]); const [events, setEvents] = React.useState<any[]>([]);
  const [saving, setSaving] = React.useState(false); const [err, setErr] = React.useState("");
  React.useEffect(() => {
    if (q.data) { setChannels(q.data.channels || []); setEvents(q.data.events || []); }
  }, [q.data]);
  if (q.loading) return <LoadingSkeleton rows={6} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  return (
    <Panel title="Notifications & Event Triggers" subtitle="Choose what families and staff are notified about, and on which channels">
      <div className="space-y-5">
        {err && <Banner tone="danger">{err}</Banner>}
        <Banner tone="info">{q.data?.note}</Banner>
        <div>
          <div className="mb-2.5 text-[12px] font-bold uppercase tracking-wide text-slate-400">Delivery channels</div>
          <div className="grid gap-2.5">
            {channels.map((c, i) => <ToggleRow key={c.key} title={c.label} desc={c.desc} checked={c.enabled}
              onChange={v => setChannels(channels.map((x, j) => j === i ? { ...x, enabled: v } : x))} />)}
          </div>
        </div>
        <div>
          <div className="mb-2.5 text-[12px] font-bold uppercase tracking-wide text-slate-400">Event triggers</div>
          <div className="grid gap-2.5">
            {events.map((e, i) => <ToggleRow key={e.key} title={e.label} desc={e.desc} checked={e.enabled}
              onChange={v => setEvents(events.map((x, j) => j === i ? { ...x, enabled: v } : x))} />)}
          </div>
        </div>
      </div>
      <StickySave label="Save Notification Settings" saving={saving} dirty onSave={async () => {
        setErr(""); setSaving(true);
        try {
          const payload: any = {};
          for (const c of channels) payload[c.key] = c.enabled;
          for (const e of events) payload[e.key] = e.enabled;
          const r = await api<any>("/api/settings/school/notifications", { method: "PUT", body: JSON.stringify(payload) });
          toast({ title: "Notification settings saved", description: r.message }); q.reload();
        } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
      }} />
    </Panel>
  );
}

/* ---- Alert Delivery: SMS gateway + Email gateway + Clerk authentication (parent alert links) ---- */
function GatewayPanel({ channel, gw, onSaved }: { channel: "sms" | "email"; gw: any; onSaved: () => void }) {
  const isSms = channel === "sms";
  const [provider, setProvider] = React.useState(gw.provider === "none" ? (gw.catalog?.[0]?.id || "none") : gw.provider);
  const [enabled, setEnabled] = React.useState(!!gw.enabled);
  const [fromLabel, setFromLabel] = React.useState(gw.from_label || "");
  const [config, setConfig] = React.useState<any>({ ...gw.config });
  const [secrets, setSecrets] = React.useState<any>({});
  const [saving, setSaving] = React.useState(false);
  const [testTo, setTestTo] = React.useState("");
  const [testing, setTesting] = React.useState(false);
  React.useEffect(() => {
    setProvider(gw.provider === "none" ? (gw.catalog?.[0]?.id || "none") : gw.provider);
    setEnabled(!!gw.enabled); setFromLabel(gw.from_label || ""); setConfig({ ...gw.config }); setSecrets({});
  }, [gw]);
  // fields follow the selected provider (catalog carries every provider's schema)
  const fields = (gw.catalog || []).find((p: any) => p.id === provider)?.fields || [];
  const catLabel = (gw.catalog || []).find((p: any) => p.id === provider)?.label || provider;
  const cfg = (k: string, v: any) => setConfig((c: any) => ({ ...c, [k]: v }));
  const sec = (k: string, v: any) => setSecrets((s: any) => ({ ...s, [k]: v }));
  return (
    <Panel title={<span className="inline-flex items-center gap-2">{isSms ? <Smartphone className="h-4 w-4 text-lx-primary" /> : <Mail className="h-4 w-4 text-lx-primary" />}{isSms ? "SMS gateway" : "Email gateway"}</span>}
      subtitle={`${catLabel} · status: ${gw.status}${gw.last_test_at ? ` · last test ${String(gw.last_test_at).slice(0, 16)}` : " · not tested yet"}`}
      actions={<Toggle checked={enabled} onChange={setEnabled} label={`${isSms ? "SMS" : "Email"} gateway enabled`} />}>
      {!gw.channel_toggle && <Banner tone="danger">The {isSms ? "SMS" : "Email"} channel is switched OFF in Notifications — configure it here, then re-enable it there to resume deliveries.</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Provider">
          <select className={inputCls} value={provider} onChange={e => { setProvider(e.target.value); setConfig({}); setSecrets({}); }}>
            {(gw.catalog || []).map((p: any) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </Field>
        <Field label={isSms ? "Sender ID / from label" : "From label"} hint={isSms ? "6-character DLT sender ID, e.g. SOHSCH" : "e.g. Silver Oak High School <office@silveroakhigh.edu.in>"}>
          <input className={inputCls} value={fromLabel} onChange={e => setFromLabel(e.target.value)} />
        </Field>
        {fields.map((f: any) => (
          <Field key={f.key} label={f.label} hint={f.secret ? "Write-only — AES-256-GCM encrypted at rest; shows masked once saved." : undefined}>
            {f.type === "number" ? (
              <input type="number" className={inputCls} value={config[f.key] ?? ""} onChange={e => cfg(f.key, e.target.value)} />
            ) : f.secret ? (
              <input type="password" autoComplete="new-password" className={inputCls} value={secrets[f.key] ?? ""} onChange={e => sec(f.key, e.target.value)}
                placeholder={gw.secrets_masked?.[f.key] || "enter secret"} />
            ) : (
              <input className={inputCls} value={config[f.key] ?? ""} onChange={e => cfg(f.key, e.target.value)} />
            )}
          </Field>))}
      </div>
      {gw.last_test_result && (
        <Banner tone={gw.status === "connected" ? "success" : gw.status === "failed" ? "danger" : "info"} title={gw.status === "connected" ? "Gateway healthy" : "Last test result"}>{gw.last_test_result}</Banner>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <SaveBtn label={`Save ${isSms ? "SMS" : "email"} gateway`} saving={saving} onClick={async () => {
          setSaving(true);
          try {
            const cleanSecrets: any = {};
            for (const [k, v] of Object.entries(secrets)) if (String(v || "").trim() && !String(v).startsWith("•")) cleanSecrets[k] = String(v).trim();
            const r = await api<any>(`/api/alert-gateway/${channel}`, { method: "PUT", body: JSON.stringify({ provider, enabled, from_label: fromLabel, config, secrets: cleanSecrets }) });
            toast({ title: `${isSms ? "SMS" : "Email"} gateway saved`, description: r.message }); onSaved();
          } catch (e: any) { toast({ title: "Could not save gateway", description: e.message }); } finally { setSaving(false); }
        }} />
        <input className={`${inputCls} !w-56`} value={testTo} onChange={e => setTestTo(e.target.value)}
          placeholder={isSms ? "Test phone (+91…)" : "test@parent.email"} />
        <Button size="sm" variant="outline" icon={testing ? Loader2 : Send} disabled={!enabled || provider === "none" || testing || !testTo.trim()} onClick={async () => {
          setTesting(true);
          try { const r = await api<any>(`/api/alert-gateway/${channel}/test`, { method: "POST", body: JSON.stringify({ to: testTo.trim() }) }); toast({ title: `Test ${r.status}`, description: r.result }); onSaved(); }
          catch (e: any) { toast({ title: "Test failed", description: e.message }); } finally { setTesting(false); }
        }}>{testing ? "Sending…" : "Send test"}</Button>
        {provider === "webhook" && <span className="text-[11px] text-slate-400">Local pipeline sink for verification: <code className="rounded bg-lx-soft px-1.5 py-0.5">http://127.0.0.1:3001/api/alert-gateway/sink</code></span>}
      </div>
    </Panel>
  );
}

function AlertDeliverySection() {
  const q = useApi<any>("/api/alert-gateway");
  const [retrying, setRetrying] = React.useState(0);
  if (q.loading) return <LoadingSkeleton rows={8} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data || {};
  const clerk = d.clerk || { configured: false, note: "" };
  return (
    <div className="space-y-4">
      <Panel title="Alert Delivery — SMS & Email gateways" subtitle="Parent absence alerts (and staff submission notices) are delivered in-app AND over these channels">
        <div className="grid gap-3 sm:grid-cols-3">
          {[["Delivered", d.stats?.sent ?? 0, "text-emerald-600"], ["Failed", d.stats?.failed ?? 0, "text-red-600"], ["Pending gateway", d.stats?.pending ?? 0, "text-amber-600"]].map(([l, v, tone]) => (
            <div key={l as string} className="rounded-xl border border-lx-border bg-white px-4 py-3">
              <div className={`text-[22px] font-extrabold tabular-nums ${tone}`}>{v as number}</div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{l as string}</div>
            </div>))}
        </div>
        <Banner tone="info">{d.note}</Banner>
      </Panel>
      {d.sms && <GatewayPanel channel="sms" gw={d.sms} onSaved={q.reload} />}
      {d.email && <GatewayPanel channel="email" gw={d.email} onSaved={q.reload} />}

      <Panel title={<span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-lx-primary" /> Parent link authentication — Clerk</span>}
        subtitle="Alert links delivered by SMS/email open a secure parent view, verified by clerk.com">
        <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${clerk.configured ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
          {clerk.configured ? <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />}
          <div className="text-[12.5px] leading-relaxed text-lx-ink">
            <div className="font-bold text-lx-navy">{clerk.configured ? `Active — ${clerk.instance}${clerk.publishable_preview ? ` (${clerk.publishable_preview})` : ""}` : "Not configured yet — links use their unique 48-character secure code"}</div>
            <div className="mt-0.5">{clerk.note}</div>
            <a href="https://clerk.com/" target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-semibold text-lx-primary hover:underline">clerk.com <ExternalLink className="h-3 w-3" /></a>
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[
            ["1 · Create the Clerk app", "Sign up at clerk.com, create an application and enable Phone code / Magic link sign-in — the flows parents use."],
            ["2 · Add the keys to .env", "Copy NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY (pk_…) and CLERK_SECRET_KEY (sk_…) into the school server's .env file."],
            ["3 · Restart services", "Every /alerts/<token> link then requires a verified parent sign-in; the API matches the session to the guardian on record before releasing the record."],
          ].map(([t, s]) => (
            <div key={t} className="rounded-xl border border-lx-border bg-white p-4">
              <div className="text-[12.5px] font-bold text-lx-navy">{t}</div>
              <div className="mt-1 text-[11.5px] leading-relaxed text-lx-ink">{s}</div>
            </div>))}
        </div>
      </Panel>

      <Panel title="Delivery log" subtitle="Every outbound attempt with its honest outcome — retry failed or pending sends with the current gateway configuration">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-lx-border text-[10.5px] uppercase tracking-wide text-slate-400">
                {["Time", "Kind", "Channel", "Recipient", "Status", "Provider", "Detail", ""].map(h => <th key={h} className="px-2 py-2 font-bold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {(d.deliveries || []).map((row: any) => (
                <tr key={row.id} className="border-b border-lx-border/60 last:border-0">
                  <td className="whitespace-nowrap px-2 py-2 text-slate-500">{String(row.created_at || "").slice(0, 16)}</td>
                  <td className="px-2 py-2">
                    <span className="font-semibold text-lx-navy">{row.kind === "parent_absence" ? "Parent absence" : row.kind === "staff_submission" ? "Staff notice" : row.kind === "gateway_test" ? "Gateway test" : row.kind}</span>
                    {row.context && <div className="text-[10.5px] text-slate-400">{row.context}</div>}
                  </td>
                  <td className="px-2 py-2 uppercase text-slate-500">{row.channel}</td>
                  <td className="px-2 py-2 text-slate-500">{row.target}{row.recipient_name ? <div className="text-[10.5px] text-slate-400">{row.recipient_name}</div> : null}</td>
                  <td className="px-2 py-2"><StatusChip status={row.status === "sent" ? "Sent" : row.status === "failed" ? "Failed" : "Pending"} /></td>
                  <td className="px-2 py-2 text-slate-500">{row.provider}</td>
                  <td className="max-w-[220px] px-2 py-2">
                    {row.error ? <span className="text-red-600">{row.error}</span> : row.provider_ref ? <span className="text-slate-400">ref {row.provider_ref}</span> : <span className="text-slate-300">—</span>}
                  </td>
                  <td className="px-2 py-2 text-right">
                    {row.status !== "sent" && (
                      <Button size="sm" variant="outline" icon={retrying === row.id ? Loader2 : RefreshCw} disabled={retrying === row.id} onClick={async () => {
                        setRetrying(row.id);
                        try { const r = await api<any>(`/api/alert-gateway/retry/${row.id}`, { method: "POST" }); toast({ title: `Retry — ${r.status}`, description: r.message }); q.reload(); }
                        catch (e: any) { toast({ title: "Retry failed", description: e.message }); } finally { setRetrying(0); }
                      }}>{retrying === row.id ? "Retrying…" : "Retry"}</Button>)}
                  </td>
                </tr>))}
              {!(d.deliveries || []).length && <tr><td colSpan={8} className="px-2 py-8 text-center text-[12px] text-slate-400">No outbound deliveries yet — submit a class register with an absentee, or send a gateway test above.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

/* ---- Integrations (SCREEN 08) ---- */
function IntegrationsSection() {
  const q = useApi<any>("/api/settings/school/integrations");
  const [items, setItems] = React.useState<any[]>([]); const [savingKey, setSavingKey] = React.useState("");
  const [testingKey, setTestingKey] = React.useState(""); const [err, setErr] = React.useState("");
  React.useEffect(() => { if (q.data?.integrations) setItems(q.data.integrations); }, [q.data]);
  if (q.loading) return <LoadingSkeleton rows={8} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const upd = (key: string, patch: any) => setItems(items.map(x => x.provider === key ? { ...x, ...patch } : x));
  const updCfg = (key: string, field: string, value: any) => setItems(items.map(x => x.provider === key ? { ...x, config: { ...x.config, [field]: value } } : x));
  return (
    <div className="space-y-4">
      <Panel title="Communication & Payment Integrations" subtitle="Credentials are encrypted at rest and write-only — the API never returns them.">
        <Banner tone="info">{q.data?.note}</Banner>
      </Panel>
      {items.map(item => (
        <Panel key={item.provider} title={item.label} subtitle={`Status: ${item.status}${item.last_test_at ? ` · last tested ${item.last_test_at}` : " · not tested yet"}`}
          actions={<Toggle checked={item.enabled} onChange={v => upd(item.provider, { enabled: v })} label={`${item.label} enabled`} />}>
          {err === item.provider && <Banner tone="danger">{err !== item.provider ? "" : ""}</Banner>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {item.fields.map((field: any) => (
              <Field key={field.key} label={field.label} hint={field.type === "secret" ? "Write-only — shows masked once saved." : undefined}>
                {field.type === "toggle" ? (
                  <div className="pt-1.5"><Toggle checked={!!item.config[field.key]} onChange={v => updCfg(item.provider, field.key, v)} label={field.label} /></div>
                ) : field.type === "number" ? (
                  <input type="number" className={inputCls} value={item.config[field.key] ?? ""} onChange={e => updCfg(item.provider, field.key, e.target.value)} />
                ) : field.type === "secret" ? (
                  <input type="password" autoComplete="new-password" className={inputCls} value={item.config[field.key] || ""} onChange={e => updCfg(item.provider, field.key, e.target.value)} placeholder="••••••••" />
                ) : (
                  <input className={inputCls} value={item.config[field.key] ?? ""} onChange={e => updCfg(item.provider, field.key, e.target.value)} />
                )}
              </Field>))}
          </div>
          {item.last_test_result && (
            <Banner tone={item.status === "connected" ? "success" : item.status === "failed" ? "danger" : "info"} title={item.status === "connected" ? "Connection healthy" : "Connection problem"}>
              {item.last_test_result}
            </Banner>
          )}
          <div className="mt-4 flex items-center gap-3">
            <SaveBtn label={`Save ${item.label.split("(")[0].trim()}`} saving={savingKey === item.provider} onClick={async () => {
              setSavingKey(item.provider); setErr("");
              try {
                const body: any = { enabled: item.enabled };
                for (const field of item.fields) body[field.key] = item.config[field.key];
                const r = await api<any>(`/api/settings/school/integrations/${item.provider}`, { method: "PUT", body: JSON.stringify(body) });
                toast({ title: "Integration saved", description: r.message }); q.reload();
              } catch (e: any) { toast({ title: "Could not save", description: e.message }); } finally { setSavingKey(""); }
            }} />
            <Button size="sm" variant="outline" icon={testingKey === item.provider ? Loader2 : RefreshCw} disabled={!item.enabled || testingKey === item.provider} onClick={async () => {
              setTestingKey(item.provider);
              try { const r = await api<any>(`/api/settings/school/integrations/${item.provider}/test`, { method: "POST" }); toast({ title: `Test ${r.status}`, description: r.result }); q.reload(); }
              catch (e: any) { toast({ title: "Test failed", description: e.message }); } finally { setTestingKey(""); }
            }}>{testingKey === item.provider ? "Testing…" : item.test_label}</Button>
          </div>
        </Panel>))}
    </div>
  );
}

/* ---- Security (SCREEN 09) ---- */
function SecuritySection() {
  const q = useApi<any>("/api/settings/school/security");
  const [f, setF] = React.useState<any>(null); const [saving, setSaving] = React.useState(false); const [err, setErr] = React.useState("");
  React.useEffect(() => { if (q.data?.policies) setF(q.data.policies); }, [q.data]);
  if (q.loading) return <LoadingSkeleton rows={5} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!f) return null;
  return (
    <>
    {/* B03 (v3): idle timeout per role — 60 s warning, drafts never lost, audited on change */}
    <SessionTimeoutPanel />
    <Panel title="Login & Access Policies" subtitle="Session controls and platform security posture">
      <div className="space-y-5">
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Max concurrent sessions per user" hint="Applies from each user's next sign-in.">
            <select className={inputCls} value={f.max_concurrent_sessions} onChange={e => setF({ ...f, max_concurrent_sessions: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map(x => <option key={x} value={x}>{x} session{x > 1 ? "s" : ""}</option>)}
            </select>
          </Field>
          <Field label="Admin IP whitelist (optional)" hint="IPv4 or CIDR, comma-separated. Empty = all networks allowed.">
            <input className={inputCls} value={f.admin_ip_whitelist || ""} onChange={e => setF({ ...f, admin_ip_whitelist: e.target.value })} placeholder="10.0.0.5, 10.0.0.0/24" />
          </Field>
        </div>
        <div>
          <div className="mb-2.5 text-[12px] font-bold uppercase tracking-wide text-slate-400">Platform security</div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(q.data?.status || []).map((s: any) => (
              <div key={s.key} className="flex items-start gap-3 rounded-xl border border-lx-border bg-white p-4">
                <CircleCheck className="mt-0.5 h-5 w-5 text-emerald-500" />
                <div>
                  <div className="text-[13px] font-semibold text-lx-navy">{s.label}</div>
                  <div className="mt-0.5 text-[11.5px] leading-relaxed text-lx-ink">{s.detail}</div>
                </div>
                <span className="ml-auto rounded-full bg-emerald-50 px-2.5 py-1 text-[10.5px] font-bold text-emerald-700">{s.state}</span>
              </div>))}
          </div>
        </div>
        <Banner tone="info">{q.data?.note}</Banner>
      </div>
      <StickySave label="Save Login Policies" saving={saving} dirty onSave={async () => {
        setErr(""); setSaving(true);
        try { const r = await api<any>("/api/settings/school/security", { method: "PUT", body: JSON.stringify(f) }); toast({ title: "Login policies saved", description: r.message }); q.reload(); }
        catch (e: any) { setErr(e.message); } finally { setSaving(false); }
      }} />
    </Panel>
    </>
  );
}

/* ============ USER MANUAL & GUIDES ============ */
const GUIDES = [
  { icon: ClipboardList, title: "Admissions desk", steps: ["Capture enquiries via the 7-step wizard, family form links or the AI paper scanner", "Advance stages on the Pipeline board — every change notifies the guardian with the next step", "Watch seat capacity in Admission Settings before confirming enrolment at Fee Payment"] },
  { icon: IndianRupee, title: "Fees & finance", steps: ["Run a defaulter scan, then collect from the desk — receipts are idempotent and audit-logged", "Approve concessions via Proposals (maker-checker) before collecting the balance", "Board Pack gives the trustee view: collection, outstanding and attendance in one page"] },
  { icon: GraduationCap, title: "Academics & exams", steps: ["Enter marks per section; published marks flow to report cards and analytics instantly", "Generate report cards by academic year × grade and share or print the whole set", "Lesson plans follow the 5E structure; Smart Timetable keeps the week clash-free"] },
  { icon: Bus, title: "Transport", steps: ["Maintain routes, stops and trips under Operations", "Parents see live GPS in the app; proximity alerts fire 10 minutes before each stop", "Route Optimizer suggests savings — preview first, then persist"] },
  { icon: MessagesSquare, title: "Communication", steps: ["Create templates with tokens, preview with sample values, then run consent-aware campaigns", "Book PTMs with deterministic slots; check parents in at the door with QR", "Generate an AI PTM Brief before every meeting — facts carry sources"] },
  { icon: Sparkles, title: "AI Center", steps: ["Academic Studio runs lesson PPTs and proctoring jobs asynchronously", "Forecast attendance and performance before parent conversations", "Every AI output is labelled and needs human confirmation before it is acted on"] },
];
export function GuidesView() {
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState<string | null>(GUIDES[0].title);
  const filtered = GUIDES.filter(g => !q || g.title.toLowerCase().includes(q.toLowerCase()) || g.steps.join(" ").toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-4">
      <Hero title="User Manual & Guides" subtitle="Two-minute playbooks for every desk in the school" icon={BookOpen} />
      <div className="relative max-w-md">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input className={inputCls + " pl-9"} placeholder="Search the guides…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search guides" />
      </div>
      <div className="grid gap-3">
        {filtered.map(g => (
          <div key={g.title} className="rounded-2xl border border-lx-border bg-white">
            <button className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setOpen(open === g.title ? null : g.title)}>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-lx-selected text-lx-primary"><g.icon className="h-4.5 w-4.5" /></div>
              <div className="text-[14px] font-semibold text-lx-navy">{g.title}</div>
              <ChevronRight className={`ml-auto h-4 w-4 text-slate-400 transition-transform ${open === g.title ? "rotate-90" : ""}`} />
            </button>
            {open === g.title && (
              <div className="space-y-2.5 border-t border-lx-border px-4 py-4">
                {g.steps.map((s, i) => (
                  <div key={i} className="flex items-start gap-3 text-[12.5px] leading-relaxed text-lx-ink">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lx-selected text-[10.5px] font-bold text-lx-primary">{i + 1}</span>
                    {s}
                  </div>))}
              </div>)}
          </div>))}
        {!filtered.length && <EmptyState icon={SearchIcon} title="No guides match" description="Try a shorter search term — e.g. fees, exams, bus." />}
      </div>
      <Banner tone="info" title="Need more help?">
        Every destructive action asks for confirmation and is audit-logged under Administration → Audit Trail. For anything else, the User Manual grows with each module.
      </Banner>
    </div>
  );
}


/* ================= B03 (BNR v3) — Session idle timeout per role ================= */
function SessionTimeoutPanel() {
  const q = useApi<any>("/api/bnr/security/timeout");
  const [cfg, setCfg] = React.useState<any>(null);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (q.data?.config) setCfg(q.data.config); }, [q.data]);
  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await api<any>("/api/bnr/security/timeout", { method: "PUT", body: JSON.stringify({ config: cfg }) });
      setMsg(`Saved — idle users are warned 60 s before logout. ${r.note || ""}`);
      q.reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  if (q.loading) return <Panel title="Session timeout"><LoadingSkeleton rows={3} /></Panel>;
  if (q.error || !cfg) return null;
  const roles = ["default", "Cashier", "Teacher", "Accounts"];
  return (
    <Panel title="Session timeout (idle logout)" subtitle="B03 · per role — cashier stricter; 60 s warning before logout; fee-desk drafts are never lost"
      actions={<Button size="sm" variant="primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</Button>}>
      {msg && <Banner tone="success">{msg}</Banner>}
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid gap-3 sm:grid-cols-4">
        {roles.map(role => (
          <Field key={role} label={role === "default" ? "Everyone (default)" : role} hint="minutes of inactivity">
            <select className={inputCls} value={cfg[role] ?? cfg.default} onChange={e => setCfg({ ...cfg, [role]: Number(e.target.value) })}>
              {[5, 10, 20, 30, 60, 120].map(m => <option key={m} value={m}>{m} min</option>)}
            </select>
          </Field>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] text-slate-400">Changes are audited. Your current session: {q.data?.mine ?? cfg.default} min.</p>
    </Panel>
  );
}
