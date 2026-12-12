"use client";
// School Website & CMS Builder — Settings_CMS handoff PDF screens 10–15.
// One header (View Live Website + Save Changes) + six tabs:
// Theme & Branding · Footer & Legal · Manage Pages (N) · Page Sections Builder ·
// Custom Form Builder (N) · Form Submissions.
import * as React from "react";
import {
  Globe2, ExternalLink, Save, Palette, Link2, LayoutList, Blocks, ClipboardList,
  Inbox, Plus, Trash2, ChevronUp, ChevronDown, Pencil, Eye, EyeOff, Settings2,
  Loader2, ArrowLeft, Copy, Check, Search, Upload, GripVertical,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { Panel, Button, Field, inputCls, Banner, LoadingSkeleton, ErrorState, StatusChip, useApi, EmptyState, Modal } from "../shared";
import { CmsSection, CmsForm, TEMPLATES, templateLabel, templateOf, type CmsSectionData, type CmsCtx, type CmsTheme } from "./render";

const n = useApp.getState().navigate;
const PRESETS = [
  { name: "LearnX Blue", primary: "#3b82f6", secondary: "#f59e0b", highlight: "#e53e3e" },
  { name: "Forest", primary: "#2f855a", secondary: "#d69e2e", highlight: "#c53030" },
  { name: "Royal Indigo", primary: "#5a67d8", secondary: "#ed8936", highlight: "#e53e3e" },
  { name: "Sunset", primary: "#dd6b20", secondary: "#3182ce", highlight: "#805ad5" },
  { name: "Graphite", primary: "#2d3748", secondary: "#38b2ac", highlight: "#ed8936" },
];

export function CmsWorkspace({ tab: initialTab, pageId: initialPageId, formId: initialFormId }: { tab?: string; pageId?: number; formId?: number }) {
  const ov = useApi<any>("/api/cms/overview");
  const [tab, setTab] = React.useState(initialTab || "theme");
  React.useEffect(() => { if (initialTab) setTab(initialTab); }, [initialTab]);
  const counts = ov.data?.counts || {};
  const TABS = [
    { key: "theme", label: "Theme & Branding", icon: Palette },
    { key: "footer", label: "Footer & Legal", icon: Link2 },
    { key: "pages", label: `Manage Pages${counts.pages ? ` (${counts.pages})` : ""}`, icon: LayoutList },
    { key: "sections", label: "Page Sections Builder", icon: Blocks },
    { key: "forms", label: `Custom Form Builder${counts.forms ? ` (${counts.forms})` : ""}`, icon: ClipboardList },
    { key: "submissions", label: "Form Submissions", icon: Inbox },
  ];
  return (
    <div className="space-y-4">
      {/* header card */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-lx-border bg-white p-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#3048B8] text-white"><Globe2 className="h-5 w-5" /></div>
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-lx-navy">School Website & CMS Builder</h1>
          <p className="text-[12.5px] text-lx-ink">Themes, pages, sections and forms for the public school website — changes preview live before you publish.</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="outline" icon={ExternalLink} onClick={() => window.open("/site/home", "_blank")}>View Live Website</Button>
          {(tab === "theme" || tab === "footer") && <SaveChangesButton tab={tab} />}
        </div>
      </div>
      {/* tab strip */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-lx-border bg-white p-1.5">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} aria-selected={tab === t.key}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${tab === t.key ? "bg-[#3048B8] text-white shadow-sm" : "text-lx-ink hover:bg-lx-soft"}`}>
            <t.icon className="h-3.5 w-3.5" /> {t.label}
          </button>))}
      </div>
      {ov.loading ? <LoadingSkeleton rows={6} /> : ov.error ? <ErrorState message={ov.error} onRetry={ov.reload} /> : (
        <>
          {tab === "theme" && <ThemeTab />}
          {tab === "footer" && <FooterTab />}
          {tab === "pages" && <PagesTab onOpenSections={(id) => { setTab("sections"); }} initialPageId={initialPageId} />}
          {tab === "sections" && <SectionsTab key={initialPageId || "none"} initialPageId={initialPageId} onBack={() => setTab("pages")} onOpenPage={(id) => setTab("sections")} />}
          {tab === "forms" && <FormsTab initialFormId={initialFormId} onOpenSubmissions={() => setTab("submissions")} />}
          {tab === "submissions" && <SubmissionsTab initialFormId={initialFormId} />}
        </>)}
    </div>
  );
}

/* The header Save Changes button saves the visible context (theme or footer). */
function SaveChangesButton({ tab }: { tab: string }) {
  const [saving, setSaving] = React.useState(false);
  return (
    <Button size="sm" variant="primary" icon={saving ? Loader2 : Save} disabled={saving}
      onClick={() => { const btn = document.getElementById(`cms-save-${tab}`); btn?.click(); }}>
      {saving ? "Saving…" : "Save Changes"}
    </Button>
  );
}

/* ============ TAB 1 — THEME & BRANDING (SCREEN 10) ============ */
function ThemeTab() {
  const q = useApi<any>("/api/cms/theme");
  const [f, setF] = React.useState<any>(null); const [saving, setSaving] = React.useState(false); const [err, setErr] = React.useState("");
  const logoRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { if (q.data?.theme) setF(q.data.theme); }, [q.data]);
  if (q.loading || !f) return q.loading ? <LoadingSkeleton rows={6} /> : null;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const colors: [string, string, string][] = [["primary_color", "Primary brand color", "Buttons, links, hero backgrounds"], ["secondary_color", "Secondary color", "Accents, highlights, stats"], ["highlight_color", "Highlight color", "Badges, alerts, urgent CTAs"]];
  const d = q.data.domain || {};
  return (
    <div className="space-y-4">
      {/* domain summary card */}
      <Panel title="Custom Domain & SSL" actions={<Button size="sm" variant="outline" onClick={() => n("settings", "school", { section: "domain" })}>Open Domain Settings</Button>}>
        <div className="flex flex-wrap items-center gap-2.5 text-[12.5px]">
          <StatusChip status={d.custom_domain || "No custom domain yet"} />
          <StatusChip status={`DNS ${d.verification_status === "verified" ? "Verified" : d.verification_status === "failed" ? "Failed" : "Pending"}`} />
          <StatusChip status={d.enforce_ssl ? "SSL enforced" : "SSL off"} />
        </div>
        <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">Domain management (DNS records, verification, TLS) lives in School Settings → Domain — this page only styles the site.</p>
      </Panel>
      <Panel title="Theme Palettes & Accent Colors" subtitle="The public website theme — the admin console keeps its own indigo chrome">
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="space-y-4">
          <div className="grid gap-3">
            {colors.map(([key, label, hint]) => (
              <div key={key} className="flex flex-wrap items-center gap-3">
                <span className="h-10 w-10 shrink-0 rounded-xl border border-lx-border shadow-inner" style={{ background: f[key] }} />
                <div className="min-w-[180px]">
                  <div className="text-[12.5px] font-semibold text-lx-navy">{label}</div>
                  <div className="text-[11px] text-slate-400">{hint}</div>
                </div>
                <input className={inputCls + " w-32 font-mono uppercase"} value={f[key]} onChange={e => set(key, e.target.value)} aria-label={label} />
                <input type="color" className="h-9 w-12 cursor-pointer rounded-lg border border-lx-border bg-white p-1" value={/^#[0-9a-fA-F]{6}$/.test(f[key]) ? f[key] : "#3b82f6"} onChange={e => set(key, e.target.value)} aria-label={`${label} picker`} />
              </div>))}
          </div>
          <div>
            <div className="mb-2 text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Quick palettes</div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map(p => (
                <button key={p.name} className="flex items-center gap-2 rounded-full border border-lx-border bg-white px-3 py-1.5 text-[11.5px] font-semibold text-lx-ink hover:border-[#3048B8]"
                  onClick={() => setF({ ...f, primary_color: p.primary, secondary_color: p.secondary, highlight_color: p.highlight })}>
                  <span className="flex -space-x-1"><span className="h-4 w-4 rounded-full border border-white" style={{ background: p.primary }} /><span className="h-4 w-4 rounded-full border border-white" style={{ background: p.secondary }} /><span className="h-4 w-4 rounded-full border border-white" style={{ background: p.highlight }} /></span>
                  {p.name}
                </button>))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Base typography font" hint="Applies to the public website only.">
              <select className={inputCls} value={f.font_family} onChange={e => set("font_family", e.target.value)}>
                {(q.data.fonts || []).map((x: string) => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="Site title" hint="Shown in the browser tab and header when the logo is hidden.">
              <input className={inputCls} value={f.site_title || ""} onChange={e => set("site_title", e.target.value)} />
            </Field>
          </div>
        </div>
      </Panel>
      <Panel title="Logo, Branding & Visibility">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-dashed border-lx-border bg-lx-soft/40 p-4">
            <div className="text-[12px] font-bold text-lx-navy">Website logo</div>
            <div className="mt-1 text-[11.5px] text-lx-ink">PNG, JPG, WEBP or SVG · up to 300 KB</div>
            <div className="mt-3 flex items-center gap-3">
              {f.site_logo_url ? <img src={f.site_logo_url} alt="Site logo" className="h-12 rounded-lg border border-lx-border bg-white p-1.5 object-contain" /> : <div className="flex h-12 w-20 items-center justify-center rounded-lg border border-lx-border bg-white text-[10.5px] text-slate-400">No logo</div>}
              <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={e => {
                const file = e.target.files?.[0]; if (!file) return;
                if (file.size > 300_000) return toast({ title: "Logo too large", description: "Please choose an image under 300 KB." });
                const rd = new FileReader(); rd.onload = () => set("site_logo_url", rd.result); rd.readAsDataURL(file);
              }} />
              <Button size="sm" variant="outline" icon={Upload} onClick={() => logoRef.current?.click()}>Upload</Button>
              {f.site_logo_url && <button className="text-[11.5px] font-semibold text-red-600" onClick={() => set("site_logo_url", "")}>Remove</button>}
            </div>
          </div>
          <div className="space-y-2.5">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-lx-border bg-white px-4 py-3">
              <span className="text-[12.5px] font-semibold text-lx-navy">Show school name in the header</span>
              <input type="checkbox" className="h-4 w-4 accent-[#3048B8]" checked={!!f.show_school_name} onChange={e => set("show_school_name", e.target.checked ? 1 : 0)} />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-lx-border bg-white px-4 py-3">
              <div><span className="text-[12.5px] font-semibold text-lx-navy">Website online</span>
                <div className="text-[11px] text-slate-400">Off = visitors see a maintenance page</div></div>
              <input type="checkbox" className="h-4 w-4 accent-[#3048B8]" checked={!!f.site_online} onChange={e => set("site_online", e.target.checked ? 1 : 0)} />
            </label>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button id="cms-save-theme" className="hidden" />
          <Button size="sm" variant="primary" icon={Save} disabled={saving} onClick={async () => {
            setErr(""); setSaving(true);
            try { const r = await api<any>("/api/cms/theme", { method: "PUT", body: JSON.stringify(f) }); toast({ title: "Theme saved", description: r.message }); q.reload(); }
            catch (e: any) { setErr(e.message); } finally { setSaving(false); }
          }}>{saving ? "Saving…" : "Save Changes"}</Button>
        </div>
      </Panel>
    </div>
  );
}

/* ============ TAB 2 — FOOTER & LEGAL (SCREEN 11) ============ */
function FooterTab() {
  const q = useApi<any>("/api/cms/footer");
  const [f, setF] = React.useState<any>(null); const [saving, setSaving] = React.useState(false); const [err, setErr] = React.useState("");
  React.useEffect(() => {
    if (q.data?.footer) {
      const d = q.data.footer;
      setF({ ...d, social: d.social || {}, badges: d.badges || {}, legal: d.legal || [] });
    }
  }, [q.data]);
  if (q.loading) return <LoadingSkeleton rows={6} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!f) return null;
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const setLegal = (i: number, patch: any) => set("legal", f.legal.map((l: any, j: number) => j === i ? { ...l, ...patch } : l));
  return (
    <div className="space-y-4">
      {err && <Banner tone="danger">{err}</Banner>}
      <Panel title="Legal Links" subtitle="Shown in the public website footer">
        <div className="space-y-2">
          {f.legal.map((l: any, i: number) => (
            <div key={i} className="grid items-center gap-2 rounded-xl border border-lx-border bg-white p-3 sm:grid-cols-[1fr_1.4fr_auto_auto]">
              <input className={inputCls} value={l.label} onChange={e => setLegal(i, { label: e.target.value })} placeholder="Label" aria-label="Link label" />
              <input className={inputCls} value={l.path} onChange={e => setLegal(i, { path: e.target.value })} placeholder="/privacy-policy or https://…" aria-label="Link path" />
              <label className="flex items-center gap-1.5 text-[11.5px] font-medium text-lx-ink">
                <input type="checkbox" className="h-3.5 w-3.5 accent-[#3048B8]" checked={!!l.external} onChange={e => setLegal(i, { external: e.target.checked })} /> External
              </label>
              <button aria-label="Delete link" className="justify-self-end rounded-lg p-2 text-red-500 hover:bg-red-50" onClick={() => set("legal", f.legal.filter((_: any, j: number) => j !== i))}><Trash2 className="h-4 w-4" /></button>
            </div>))}
          <Button size="sm" variant="outline" icon={Plus} onClick={() => set("legal", [...f.legal, { label: "", path: "", external: 0 }])}>Add Link</Button>
        </div>
      </Panel>
      <Panel title="Footer Details">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="About / mission statement"><textarea rows={3} className={inputCls} value={f.about || ""} onChange={e => set("about", e.target.value)} /></Field>
          <div className="grid gap-3">
            <Field label="Campus address"><textarea rows={3} className={inputCls} value={f.address || ""} onChange={e => set("address", e.target.value)} /></Field>
          </div>
          <Field label="Admissions / front desk phone"><input className={inputCls} value={f.phone || ""} onChange={e => set("phone", e.target.value)} /></Field>
          <Field label="Official contact email"><input className={inputCls} value={f.email || ""} onChange={e => set("email", e.target.value)} /></Field>
          <Field label="Campus office hours"><input className={inputCls} value={f.hours || ""} onChange={e => set("hours", e.target.value)} /></Field>
          <Field label="Custom copyright notice"><input className={inputCls} value={f.copyright || ""} onChange={e => set("copyright", e.target.value)} /></Field>
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-lx-border bg-white px-4 py-3">
          <span className="text-[12.5px] font-semibold text-lx-navy">Display “Powered by LearnX” watermark</span>
          <input type="checkbox" className="h-4 w-4 accent-[#3048B8]" checked={!!f.watermark} onChange={e => set("watermark", e.target.checked ? 1 : 0)} />
        </label>
      </Panel>
      <Panel title="Social Channels & App Badges" subtitle="Shown beside the footer on the public website">
        <div className="grid gap-3 sm:grid-cols-4">
          {[["twitter", "X / Twitter"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"], ["whatsapp", "WhatsApp"]].map(([k, label]) => (
            <Field key={k} label={label}><input className={inputCls} value={f.social[k] || ""} onChange={e => set("social", { ...f.social, [k]: e.target.value })} placeholder="https://…" /></Field>))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Google Play app link"><input className={inputCls} value={f.badges.play || ""} onChange={e => set("badges", { ...f.badges, play: e.target.value })} placeholder="https://play.google.com/…" /></Field>
          <Field label="Apple App Store link"><input className={inputCls} value={f.badges.app || ""} onChange={e => set("badges", { ...f.badges, app: e.target.value })} placeholder="https://apps.apple.com/…" /></Field>
          <Field label="Badge section title"><input className={inputCls} value={f.badges.title || ""} onChange={e => set("badges", { ...f.badges, title: e.target.value })} /></Field>
          <Field label="Badge section subtitle"><input className={inputCls} value={f.badges.subtitle || ""} onChange={e => set("badges", { ...f.badges, subtitle: e.target.value })} /></Field>
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-lx-border bg-white px-4 py-3">
          <span className="text-[12.5px] font-semibold text-lx-navy">Show app badges on the website</span>
          <input type="checkbox" className="h-4 w-4 accent-[#3048B8]" checked={!!f.badges.visible} onChange={e => set("badges", { ...f.badges, visible: e.target.checked ? 1 : 0 })} />
        </label>
      </Panel>
      <div className="flex items-center gap-3">
        <button id="cms-save-footer" className="hidden" />
        <Button size="sm" variant="primary" icon={Save} disabled={saving} onClick={async () => {
          setErr(""); setSaving(true);
          try { const r = await api<any>("/api/cms/footer", { method: "PUT", body: JSON.stringify(f) }); toast({ title: "Footer saved", description: r.message }); q.reload(); }
          catch (e: any) { setErr(e.message); } finally { setSaving(false); }
        }}>{saving ? "Saving…" : "Save Footer & Social Media Settings"}</Button>
      </div>
    </div>
  );
}

/* ============ TAB 3 — MANAGE PAGES (SCREEN 12) ============ */
function PagesTab({ onOpenSections, initialPageId }: { onOpenSections: (id: number) => void; initialPageId?: number }) {
  const q = useApi<any>("/api/cms/pages");
  const [addOpen, setAddOpen] = React.useState(false);
  const [form, setForm] = React.useState<any>({ title: "", slug: "", seo_title: "", seo_description: "" });
  const [saving, setSaving] = React.useState(false); const [err, setErr] = React.useState("");
  const [confirming, setConfirming] = React.useState<any>(null);
  const [search, setSearch] = React.useState("");
  if (q.loading) return <LoadingSkeleton rows={6} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const pages = (q.data?.pages || []).filter((p: any) => !search || p.title.toLowerCase().includes(search.toLowerCase()) || p.slug.includes(search.toLowerCase()));
  const act = async (id: number, body: any, msg?: string) => {
    try { const r = await api<any>(`/api/cms/pages/${id}`, { method: "PATCH", body: JSON.stringify(body) }); toast({ title: msg || "Saved", description: r.message }); q.reload(); }
    catch (e: any) { toast({ title: "Action failed", description: e.message }); }
  };
  return (
    <Panel title="Manage All Pages" subtitle="System and custom pages of the public website"
      actions={<div className="flex items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input className={inputCls + " w-44 pl-8"} placeholder="Search pages…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search pages" />
        </div>
        <Button size="sm" variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>Add New Page</Button>
      </div>}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[12.5px]">
          <thead className="border-b border-lx-border text-[11px] font-bold uppercase tracking-wide text-slate-400">
            <tr><th className="px-3 py-2.5">Page title</th><th className="px-3 py-2.5">Slug URL path</th><th className="px-3 py-2.5">Type</th><th className="px-3 py-2.5">Visibility status</th><th className="px-3 py-2.5 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-lx-border">
            {pages.map((p: any) => (
              <tr key={p.id} className="transition-colors hover:bg-lx-soft/60">
                <td className="px-3 py-3 font-semibold text-lx-navy">{p.title}<span className="ml-2 text-[11px] font-normal text-slate-400">{p.section_count} blocks</span></td>
                <td className="px-3 py-3 font-mono text-[12px] text-lx-ink">/{p.slug}</td>
                <td className="px-3 py-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-600">{p.type}</span></td>
                <td className="px-3 py-3">
                  {p.visibility === "Published"
                    ? <span className="flex items-center gap-1.5 text-[12px] font-semibold text-emerald-600"><span className="h-2 w-2 rounded-full bg-emerald-500" />Published</span>
                    : <span className="flex items-center gap-1.5 text-[12px] font-semibold text-amber-600"><span className="h-2 w-2 rounded-full bg-amber-400" />Draft</span>}
                </td>
                <td className="px-3 py-3">
                  <div className="flex justify-end gap-1.5">
                    {p.visibility === "Published"
                      ? <Button size="sm" variant="ghost" className="!text-amber-600" onClick={() => setConfirming({ page: p, action: "unpublish" })}>Unpublish</Button>
                      : <Button size="sm" variant="ghost" className="!text-emerald-600" onClick={() => act(p.id, { visibility: "Published" }, "Page published")}>Publish</Button>}
                    <Button size="sm" variant="ghost" onClick={() => setConfirming({ page: p, action: "edit" })}>Edit Info</Button>
                    <Button size="sm" variant="outline" icon={Blocks} onClick={() => onOpenSections(p.id)}>Layout Blocks</Button>
                  </div>
                </td>
              </tr>))}
          </tbody>
        </table>
      </div>
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add New Page" eyebrow="Public website"
        footer={<>
          <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
          <Button variant="primary" disabled={saving || !form.title} onClick={async () => {
            setErr(""); setSaving(true);
            try {
              const r = await api<any>("/api/cms/pages", { method: "POST", body: JSON.stringify(form) });
              toast({ title: "Page created", description: r.message });
              setAddOpen(false); setForm({ title: "", slug: "", seo_title: "", seo_description: "" }); q.reload();
            } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
          }}>Create page</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Page title" required><input className={inputCls} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Alumni" /></Field>
          <Field label="Slug" hint="Leave empty to auto-generate from the title."><input className={inputCls} value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} placeholder="alumni" /></Field>
          <Field label="SEO title"><input className={inputCls} value={form.seo_title} onChange={e => setForm({ ...form, seo_title: e.target.value })} /></Field>
          <Field label="SEO description"><input className={inputCls} value={form.seo_description} onChange={e => setForm({ ...form, seo_description: e.target.value })} /></Field>
        </div>
      </Modal>
      {confirming?.action === "unpublish" && (
        <Modal open onClose={() => setConfirming(null)} title="Unpublish page?" eyebrow="Confirmation"
          footer={<>
            <Button variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button variant="primary" onClick={async () => { await act(confirming.page.id, { visibility: "Draft" }, "Page unpublished"); setConfirming(null); }}>Unpublish</Button>
          </>}>
          <Banner tone="warn" title={`Take "${confirming.page.title}" offline?`}>
            Visitors will get a “page not found” until you publish again. Layout blocks and SEO settings are preserved.
          </Banner>
        </Modal>)}
      {confirming?.action === "edit" && <EditPageModal page={confirming.page} onClose={() => setConfirming(null)} onSaved={() => { setConfirming(null); q.reload(); }} />}
    </Panel>
  );
}
function EditPageModal({ page, onClose, onSaved }: { page: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = React.useState({ title: page.title, slug: page.slug, seo_title: page.seo_title || "", seo_description: page.seo_description || "" });
  const [saving, setSaving] = React.useState(false); const [err, setErr] = React.useState("");
  return (
    <Modal open onClose={onClose} title="Edit page info" eyebrow={page.type}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={saving} onClick={async () => {
          setErr(""); setSaving(true);
          try { const r = await api<any>(`/api/cms/pages/${page.id}`, { method: "PATCH", body: JSON.stringify(f) }); toast({ title: "Page info saved", description: r.message }); onSaved(); }
          catch (e: any) { setErr(e.message); } finally { setSaving(false); }
        }}>Save page info</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Page title" required><input className={inputCls} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Slug URL path"><input className={inputCls} value={f.slug} onChange={e => setF({ ...f, slug: e.target.value })} /></Field>
        <Field label="SEO title"><input className={inputCls} value={f.seo_title} onChange={e => setF({ ...f, seo_title: e.target.value })} /></Field>
        <Field label="SEO description"><textarea rows={2} className={inputCls} value={f.seo_description} onChange={e => setF({ ...f, seo_description: e.target.value })} /></Field>
      </div>
    </Modal>);
}

/* ============ TAB 4 — PAGE SECTIONS BUILDER (SCREEN 13) ============ */
function SectionsTab({ initialPageId, onBack, onOpenPage }: { initialPageId?: number; onBack: () => void; onOpenPage: (id: number) => void }) {
  const pagesQ = useApi<any>("/api/cms/pages");
  const [pageId, setPageId] = React.useState<number | null>(initialPageId ?? null);
  const [stack, setStack] = React.useState<CmsSectionData[]>([]);
  const [selected, setSelected] = React.useState<number | null>(null);
  const [loadingPage, setLoadingPage] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(true);
  const [liveData, setLiveData] = React.useState<any>(null);
  const [status, setStatus] = React.useState("Published");
  const [dirty, setDirty] = React.useState(false);
  const page = (pagesQ.data?.pages || []).find((p: any) => p.id === pageId);

  const loadPage = React.useCallback(async (id: number) => {
    setLoadingPage(true); setSelected(null); setDirty(false);
    try {
      const r = await api<any>(`/api/cms/pages/${id}/sections`);
      setStack(r.sections || []); setStatus(r.page?.visibility || "Published");
      // live data for the preview (news, faculty, forms) — same source as the public site
      try { const live = await api<any>(`/api/public/site/${r.page.slug}`); if (live.ok) setLiveData(live); } catch { }
    } catch (e: any) { toast({ title: "Could not load page", description: e.message }); }
    finally { setLoadingPage(false); }
  }, []);
  React.useEffect(() => {
    const first = initialPageId ?? (pagesQ.data?.pages || [])[0]?.id;
    if (first && pageId == null) { setPageId(first); loadPage(first); }
  }, [pagesQ.data]);
  React.useEffect(() => { if (pageId != null && pagesQ.data && !page) setPageId((pagesQ.data?.pages || [])[0]?.id ?? null); }, [pagesQ.data]);

  if (pagesQ.loading) return <LoadingSkeleton rows={7} />;
  if (pagesQ.error) return <ErrorState message={pagesQ.error} onRetry={pagesQ.reload} />;
  if (!page) return <EmptyState title="No pages yet" description="Create a page under Manage Pages first, then add layout blocks here." />;

  const mutate = (fn: (s: CmsSectionData[]) => CmsSectionData[]) => { setStack(fn(stack)); setDirty(true); };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= stack.length) return;
    const copy = [...stack]; [copy[i], copy[j]] = [copy[j], copy[i]]; mutate(() => copy);
  };
  const addSection = (templateKey: string) => {
    const t = templateOf(templateKey)!;
    const fresh: CmsSectionData = { template: templateKey, title: t.label, content: JSON.parse(JSON.stringify(t.defaults)), enabled: true };
    mutate(s => [...s, fresh]);
    setSelected(stack.length); // select the new one after state settles
    setTimeout(() => setSelected(stack.length), 0);
  };
  const save = async () => {
    setSaving(true);
    try {
      const r = await api<any>(`/api/cms/pages/${pageId}/sections`, { method: "PUT", body: JSON.stringify({ sections: stack.map(s => ({ template: s.template, title: s.title, content: s.content, enabled: s.enabled !== false })) }) });
      toast({ title: "Layout saved", description: r.message }); setDirty(false);
      const live = await api<any>(`/api/public/site/${page.slug}`); if (live.ok) setLiveData(live);
      pagesQ.reload();
    } catch (e: any) { toast({ title: "Could not save layout", description: e.message }); } finally { setSaving(false); }
  };
  const ctx: CmsCtx = {
    theme: (liveData?.theme as CmsTheme) || { primary_color: "#3b82f6", secondary_color: "#f59e0b", highlight_color: "#e53e3e" },
    live: liveData?.live || { news: [], faculty: [] },
    school: liveData?.school || { name: "Silver Oak High School", address: "", phone: "", email: "" },
    forms: liveData?.forms || {},
    renderForm: (slug) => {
      const form = (liveData?.forms || {})[slug];
      if (!form) return <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-[11.5px] text-slate-400">Form “{slug}” — publish the page with this block to preview the live form.</div>;
      return <CmsForm form={form} />;
    },
  };
  return (
    <div className="space-y-3">
      {/* top line */}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button size="sm" variant="outline" icon={ArrowLeft} onClick={onBack}>Back to Pages</Button>
        <select className={inputCls + " w-56"} value={pageId ?? ""} onChange={e => { const id = Number(e.target.value); setPageId(id); loadPage(id); }} aria-label="Select page">
          {(pagesQ.data?.pages || []).map((p: any) => <option key={p.id} value={p.id}>{p.title} — /{p.slug}</option>)}
        </select>
        <span className="font-mono text-[11.5px] text-slate-400">/{page.slug}</span>
        <Button size="sm" variant="ghost" icon={Settings2} onClick={() => n("settings", "cms", { tab: "pages" })}>Page info</Button>
        <div className="ml-auto flex items-center gap-2.5">
          <Button size="sm" variant="ghost" icon={showPreview ? Eye : EyeOff} onClick={() => setShowPreview(p => !p)}>{showPreview ? "Hide Live Preview" : "Show Live Preview"}</Button>
          <select className={inputCls + " w-36"} value={status} aria-label="Page status"
            onChange={async e => { const v = e.target.value; setStatus(v); try { const r = await api<any>(`/api/cms/pages/${pageId}`, { method: "PATCH", body: JSON.stringify({ visibility: v }) }); toast({ description: r.message }); pagesQ.reload(); } catch (e2: any) { toast({ title: "Could not change status", description: e2.message }); } }}>
            <option>Published</option><option>Draft</option>
          </select>
          <Button size="sm" variant="primary" icon={Save} disabled={saving || !dirty} onClick={save}>{saving ? "Saving…" : dirty ? "Save Layout" : "Saved"}</Button>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(340px,460px)_1fr]">
        {/* left: stack + palette + content editor */}
        <div className="space-y-3">
          <Panel title={`Section stack — ${stack.length} block${stack.length === 1 ? "" : "s"}`} subtitle={dirty ? "Unsaved changes — the preview shows your working state" : "Saved state"}
            actions={dirty ? <span className="text-[11px] font-semibold text-amber-700">Unsaved</span> : <span className="text-[11px] font-semibold text-emerald-600">Saved</span>}>
            {loadingPage ? <InlineLoad /> : !stack.length ? <EmptyState title="No sections yet" description="Add your first block from the template palette below." /> : (
              <div className="space-y-1.5">
                {stack.map((s, i) => {
                  const t = templateOf(s.template);
                  const open = selected === i;
                  return (
                    <div key={i} className={`rounded-xl border bg-white transition-colors ${open ? "border-[#3048B8] shadow-sm" : "border-lx-border"}`}>
                      <div className="flex items-center gap-2 p-2.5">
                        <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-300" aria-hidden />
                        <button className="min-w-0 flex-1 text-left" onClick={() => setSelected(open ? null : i)}>
                          <div className="truncate text-[12.5px] font-semibold text-lx-navy">{s.title || t?.label || s.template}</div>
                          <div className="font-mono text-[10.5px] text-slate-400">{t?.key || s.template}</div>
                        </button>
                        <div className="flex items-center gap-0.5">
                          <button aria-label={`Move ${s.title} up`} disabled={i === 0} className="rounded-md p-1.5 text-slate-400 hover:bg-lx-soft hover:text-lx-navy disabled:opacity-30" onClick={() => move(i, -1)}><ChevronUp className="h-3.5 w-3.5" /></button>
                          <button aria-label={`Move ${s.title} down`} disabled={i === stack.length - 1} className="rounded-md p-1.5 text-slate-400 hover:bg-lx-soft hover:text-lx-navy disabled:opacity-30" onClick={() => move(i, 1)}><ChevronDown className="h-3.5 w-3.5" /></button>
                          <button aria-label={`Delete ${s.title}`} className="rounded-md p-1.5 text-red-400 hover:bg-red-50" onClick={() => { if (confirm(`Delete section “${s.title || s.template}”?`)) { mutate(list => list.filter((_, j) => j !== i)); setSelected(null); } }}><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                      {open && <SectionEditor section={s} onChange={(patch) => mutate(list => list.map((x, j) => j === i ? { ...x, ...patch } : x))} />}
                    </div>);
                })}
              </div>)}
          </Panel>
          <Panel title="Add Layout Section" subtitle="Pick a template — it lands at the bottom of the stack">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {TEMPLATES.map(t => (
                <button key={t.key} title={t.desc} onClick={() => addSection(t.key)}
                  className="rounded-full border border-lx-border bg-white px-3 py-1.5 text-[11px] font-semibold text-lx-ink transition-colors hover:border-[#3048B8] hover:bg-[#EEF2FF] hover:text-[#3048B8]">
                  {t.label}
                </button>))}
            </div>
          </Panel>
        </div>
        {/* right: browser-frame preview */}
        {showPreview && (
          <div className="h-max overflow-hidden rounded-2xl border border-lx-border bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-lx-border bg-lx-soft px-4 py-2.5">
              <span className="flex gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /></span>
              <span className="mx-auto flex max-w-[60%] items-center gap-1.5 truncate rounded-full bg-white px-3.5 py-1 font-mono text-[11px] text-slate-500">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />silveroakhigh.edu.in/{page.slug}
              </span>
              <span className="text-[10px] font-medium text-slate-400">{dirty ? "previewing draft" : "live"}</span>
            </div>
            <div className="max-h-[70vh] space-y-7 overflow-y-auto bg-[#F6F8FC] p-5 lx-scroll" style={{ fontFamily: (liveData?.theme?.font_family || "Outfit").split(" (")[0] }}>
              {stack.filter(s => s.enabled !== false).map((s, i) => <CmsSection key={i} section={s} ctx={ctx} />)}
              {!stack.length && <EmptyState title="Nothing to preview yet" description="Add sections on the left — this preview stays in sync with your unsaved changes." />}
            </div>
          </div>)}
      </div>
    </div>
  );
}
function InlineLoad() { return <div className="py-6 text-center text-[12.5px] text-lx-ink"><Loader2 className="mr-2 inline h-4 w-4 animate-spin text-lx-primary" />Loading page…</div>; }

/* inline content editor for the selected section */
function SectionEditor({ section, onChange }: { section: CmsSectionData; onChange: (patch: any) => void }) {
  const t = templateOf(section.template);
  if (!t) return <div className="border-t border-lx-border px-3 py-2 text-[11.5px] text-slate-400">No editor for this template.</div>;
  const c = section.content || {};
  const setC = (k: string, v: any) => onChange({ content: { ...c, [k]: v } });
  return (
    <div className="space-y-2.5 border-t border-lx-border bg-lx-soft/40 p-3">
      <Field label="Section label"><input className={inputCls} value={section.title || ""} onChange={e => onChange({ title: e.target.value })} /></Field>
      {t.fields.map(f => (
        <Field key={f.key} label={f.label}>
          {f.type === "textarea"
            ? <textarea rows={3} className={inputCls} value={c[f.key] ?? ""} onChange={e => setC(f.key, e.target.value)} />
            : <input className={inputCls} value={c[f.key] ?? ""} onChange={e => setC(f.key, e.target.value)} />}
        </Field>))}
      <div className="text-[10.5px] leading-relaxed text-slate-400">Lists (features, plans, FAQs, columns) come from the template defaults — edit the page seed content in the DB or duplicate and adjust. Text fields above update the live preview instantly.</div>
    </div>);
}

/* ============ TAB 5 — CUSTOM FORM BUILDER (SCREEN 14) ============ */
const FIELD_PILLS: [string, string][] = [["short_text", "Short Text"], ["long_text", "Long Text (Area)"], ["number", "Number"], ["email", "Email Address"], ["phone", "Phone Number"], ["select", "Select Dropdown"], ["date", "Date Input"]];
function FormsTab({ initialFormId, onOpenSubmissions }: { initialFormId?: number; onOpenSubmissions: () => void }) {
  const q = useApi<any>("/api/cms/forms");
  const [selId, setSelId] = React.useState<number | null>(initialFormId ?? null);
  const [fields, setFields] = React.useState<any[]>([]);
  const [meta, setMeta] = React.useState<any>(null);
  const [loadingForm, setLoadingForm] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newForm, setNewForm] = React.useState<any>({ title: "", slug: "", description: "" });
  const [dirty, setDirty] = React.useState(false);
  const forms = q.data?.forms || [];
  const sel = forms.find((f: any) => f.id === selId) || null;
  React.useEffect(() => { if (!selId && forms.length) setSelId(initialFormId ?? forms[0].id); }, [q.data]);
  const loadForm = async (id: number) => {
    setLoadingForm(true); setDirty(false);
    try {
      const r = await api<any>(`/api/cms/forms/${id}/fields`);
      setMeta(r.form || null); setFields(r.fields || []);
    } catch (e: any) { toast({ title: "Could not load form", description: e.message }); }
    finally { setLoadingForm(false); }
  };
  React.useEffect(() => { if (selId != null) loadForm(selId); }, [selId]);
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className="space-y-3">
        <Panel title="Existing forms" subtitle={`${forms.length} form${forms.length === 1 ? "" : "s"}`}>
          <div className="space-y-1.5">
            {forms.map((f: any) => (
              <button key={f.id} onClick={() => setSelId(f.id)}
                className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left ${selId === f.id ? "border-[#3048B8] bg-[#EEF2FF]" : "border-lx-border bg-white hover:border-slate-300"}`}>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-lx-navy">{f.title}</div>
                  <div className="font-mono text-[10.5px] text-slate-400">/{f.slug}</div>
                </div>
                <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[10.5px] font-bold">
                  <StatusChip status={f.status === "Active" ? "Active" : "Inactive"} />
                  {f.submission_count > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{f.submission_count}</span>}
                </span>
              </button>))}
          </div>
        </Panel>
        <Panel title="Create New Form">
          <div className="space-y-2.5">
            <Field label="Form title" required><input className={inputCls} value={newForm.title} onChange={e => setNewForm({ ...newForm, title: e.target.value })} placeholder="e.g. Alumni Network" /></Field>
            <Field label="Form slug" hint="Empty = auto from title."><input className={inputCls} value={newForm.slug} onChange={e => setNewForm({ ...newForm, slug: e.target.value })} placeholder="alumni-network" /></Field>
            <Field label="Short description"><input className={inputCls} value={newForm.description} onChange={e => setNewForm({ ...newForm, description: e.target.value })} /></Field>
            <Button size="sm" variant="primary" icon={Plus} disabled={!newForm.title} onClick={async () => {
              try {
                const r = await api<any>("/api/cms/forms", { method: "POST", body: JSON.stringify(newForm) });
                toast({ title: "Form created", description: r.message });
                setNewForm({ title: "", slug: "", description: "" }); q.reload(); setSelId(r.form.id);
              } catch (e: any) { toast({ title: "Could not create form", description: e.message }); }
            }}>Create Form</Button>
          </div>
        </Panel>
      </div>
      {/* selected form editor */}
      <Panel title={sel ? `Edit — ${sel.title}` : "No form selected"} subtitle={sel ? `/${sel.slug} · ${sel.submission_count} submission${sel.submission_count === 1 ? "" : "s"}` : ""}
        actions={sel && <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" icon={Inbox} onClick={() => { useApp.getState().navigate("settings", "cms", { tab: "submissions", formId: sel.id }); onOpenSubmissions(); }}>View submissions</Button>
        </div>}>
        {!sel ? <EmptyState title="Pick or create a form" /> : loadingForm ? <InlineLoad /> : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Form title"><input className={inputCls} value={meta?.title ?? sel.title} onChange={e => setMeta({ ...(meta || {}), title: e.target.value })} /></Field>
              <Field label="Status" hint="Inactive forms show a friendly closed message publicly.">
                <select className={inputCls} value={meta?.status ?? sel.status} onChange={e => setMeta({ ...(meta || {}), status: e.target.value })}>
                  <option>Active</option><option>Inactive</option>
                </select>
              </Field>
              <Field label="Form description" ><input className={inputCls} value={meta?.description ?? ""} onChange={e => setMeta({ ...(meta || {}), description: e.target.value })} /></Field>
              <div className="flex items-end gap-2 pb-1">
                <Button size="sm" variant="outline" disabled={saving} onClick={async () => {
                  setSaving(true);
                  try { const r = await api<any>(`/api/cms/forms/${sel.id}`, { method: "PATCH", body: JSON.stringify(meta || {}) }); toast({ title: "Form saved", description: r.message }); q.reload(); }
                  catch (e: any) { toast({ title: "Could not save", description: e.message }); } finally { setSaving(false); }
                }}>Save form info</Button>
                <Button size="sm" variant="ghost" className="!text-red-600" icon={Trash2} onClick={async () => {
                  if (!confirm(`Delete form "${sel.title}"? This cannot be undone.`)) return;
                  try { const r = await api<any>(`/api/cms/forms/${sel.id}`, { method: "DELETE" }); toast({ title: "Form deleted", description: r.message }); q.reload(); setSelId(null); }
                  catch (e: any) { toast({ title: "Delete blocked", description: e.message }); }
                }}>Delete</Button>
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="text-[12px] font-bold uppercase tracking-wide text-slate-400">Form questions & inputs</div>
                <Button size="sm" variant="primary" icon={Save} disabled={saving || !dirty} onClick={async () => {
                  setSaving(true);
                  try { const r = await api<any>(`/api/cms/forms/${sel.id}/fields`, { method: "PUT", body: JSON.stringify({ fields }) }); toast({ title: "Schema saved", description: r.message }); setDirty(false); q.reload(); }
                  catch (e: any) { toast({ title: "Could not save schema", description: e.message }); } finally { setSaving(false); }
                }}>{dirty ? "Save schema" : "Schema saved"}</Button>
              </div>
              {!fields.length ? (
                <EmptyState title="No questions yet" description="Add the first input using the field-type buttons below — visitors answer exactly what you define here." />
              ) : (
                <div className="space-y-1.5">
                  {fields.map((f, i) => (
                    <div key={i} className="grid items-end gap-2 rounded-xl border border-lx-border bg-white p-3 sm:grid-cols-[auto_1.2fr_0.9fr_1fr_auto_auto]">
                      <div className="flex items-center gap-1">
                        <button aria-label="Move up" disabled={i === 0} className="rounded p-1 text-slate-400 hover:bg-lx-soft disabled:opacity-30" onClick={() => { const c = [...fields]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; setFields(c); setDirty(true); }}><ChevronUp className="h-3.5 w-3.5" /></button>
                        <button aria-label="Move down" disabled={i === fields.length - 1} className="rounded p-1 text-slate-400 hover:bg-lx-soft disabled:opacity-30" onClick={() => { const c = [...fields]; [c[i], c[i + 1]] = [c[i + 1], c[i]]; setFields(c); setDirty(true); }}><ChevronDown className="h-3.5 w-3.5" /></button>
                      </div>
                      <Field label="Label"><input className={inputCls} value={f.label} onChange={e => { const c = [...fields]; c[i] = { ...f, label: e.target.value }; setFields(c); setDirty(true); }} /></Field>
                      <Field label="Type"><span className="rounded-lg bg-lx-soft px-3 py-2 text-[12px] font-semibold text-lx-ink">{FIELD_PILLS.find(([k]) => k === f.field_type)?.[1] || f.field_type}</span></Field>
                      <Field label="Placeholder / options" hint={f.field_type === "select" ? "Comma-separated options." : undefined}>
                        <input className={inputCls} value={f.field_type === "select" ? (f.options || "") : (f.placeholder || "")}
                          onChange={e => { const c = [...fields]; c[i] = { ...f, [f.field_type === "select" ? "options" : "placeholder"]: e.target.value }; setFields(c); setDirty(true); }} />
                      </Field>
                      <label className="flex items-center gap-1.5 pb-2.5 text-[11px] font-semibold text-lx-ink">
                        <input type="checkbox" className="h-3.5 w-3.5 accent-[#3048B8]" checked={!!f.required} onChange={e => { const c = [...fields]; c[i] = { ...f, required: e.target.checked }; setFields(c); setDirty(true); }} /> Req.
                      </label>
                      <button aria-label="Delete question" className="justify-self-center rounded-lg p-2 pb-3 text-red-400 hover:bg-red-50" onClick={() => { setFields(fields.filter((_, j) => j !== i)); setDirty(true); }}><Trash2 className="h-4 w-4" /></button>
                    </div>))}
                </div>)}
              <div className="mt-3">
                <div className="mb-2 text-[11px] font-semibold text-slate-500">Add Field Input</div>
                <div className="flex flex-wrap gap-1.5">
                  {FIELD_PILLS.map(([k, label]) => (
                    <button key={k} onClick={() => { setFields([...fields, { field_key: "", field_type: k, label: label, required: false, placeholder: "", options: "" }]); setDirty(true); }}
                      className="rounded-full border border-lx-border bg-white px-3 py-1.5 text-[11.5px] font-semibold text-lx-ink hover:border-[#3048B8] hover:bg-[#EEF2FF] hover:text-[#3048B8]">{label}</button>))}
                </div>
              </div>
            </div>
          </div>)}
      </Panel>
    </div>
  );
}

/* ============ TAB 6 — FORM SUBMISSIONS (SCREEN 15) ============ */
function SubmissionsTab({ initialFormId }: { initialFormId?: number }) {
  const q = useApi<any>("/api/cms/forms");
  const forms = q.data?.forms || [];
  const [selId, setSelId] = React.useState<number>(initialFormId ?? 0);
  const [data, setData] = React.useState<any>(null); const [loading, setLoading] = React.useState(false);
  const [detail, setDetail] = React.useState<any>(null);
  React.useEffect(() => { if (!selId && forms.length) setSelId(initialFormId ?? forms[0].id); }, [q.data]);
  React.useEffect(() => {
    if (!selId) return;
    let live = true; setLoading(true);
    api<any>(`/api/cms/forms/${selId}/submissions?limit=20`).then(r => { if (live) setData(r); }).catch(() => { if (live) setData(null); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [selId]);
  const sel = forms.find((f: any) => f.id === selId);
  return (
    <Panel title="Submitted Responses Log" subtitle="Public form responses — school-scoped, export-controlled"
      actions={
        <select className={inputCls + " w-64"} value={selId} onChange={e => setSelId(Number(e.target.value))} aria-label="Select form">
          {forms.map((f: any) => <option key={f.id} value={f.id}>{f.title}</option>)}
        </select>}>
      {q.loading || loading ? <InlineLoad /> : !data ? <ErrorState message="Could not load submissions" onRetry={() => setSelId(selId)} /> : !data.submissions?.length ? (
        <div className="flex min-h-[280px] items-center justify-center rounded-2xl border-2 border-dashed border-lx-border">
          <div className="text-center">
            <Inbox className="mx-auto h-8 w-8 text-slate-300" />
            <div className="mt-2 text-[13.5px] font-semibold text-lx-navy">No submission records found for this form.</div>
            <div className="mt-1 max-w-sm text-[12px] text-lx-ink">Responses appear here the moment a visitor submits {sel ? `the ${sel.title} form` : "this form"} on your website.</div>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <StatusChip status={`${data.total} submission${data.total === 1 ? "" : "s"}`} />
            <span className="text-[11.5px] text-slate-400">{data.privacy_note}</span>
          </div>
          <div className="space-y-1.5">
            {data.submissions.map((s: any) => (
              <button key={s.id} onClick={() => setDetail(s)} className="flex w-full items-center gap-3 rounded-xl border border-lx-border bg-white px-4 py-3 text-left hover:border-[#3048B8]">
                <span className="rounded-md bg-lx-soft px-2 py-1 font-mono text-[10.5px] text-lx-ink">{String(s.submitted_at || "").slice(0, 16).replace("T", " ")}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-lx-navy">
                  {Object.entries(s.answers).filter(([, v]) => v).slice(0, 3).map(([k, v]) => `${k.replace(/_/g, " ")}: ${String(v).slice(0, 40)}`).join(" · ")}
                </span>
                <StatusChip status={s.status} />
                {s.source_page && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-500">{s.source_page}</span>}
              </button>))}
          </div>
        </>)}
      {detail && (
        <Modal open onClose={() => setDetail(null)} title={`Submission #${detail.id}`} eyebrow={`${sel?.title} · ${String(detail.submitted_at || "").slice(0, 16).replace("T", " ")}`}
          footer={<>
            <Button variant="outline" onClick={() => setDetail(null)}>Close</Button>
            <Button variant="primary" onClick={async () => {
              try { await api<any>(`/api/cms/forms/${selId}/submissions/${detail.id}`, { method: "PATCH", body: JSON.stringify({ status: "Reviewed" }) }); toast({ title: "Marked Reviewed" }); setDetail({ ...detail, status: "Reviewed" }); }
              catch (e: any) { toast({ title: "Could not update", description: e.message }); }
            }}>Mark Reviewed</Button>
          </>}>
          <div className="mt-2 space-y-2">
            {Object.entries(detail.answers || {}).map(([k, v]) => (
              <div key={k} className="rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5">
                <div className="text-[10.5px] font-bold uppercase tracking-widest text-slate-400">{k.replace(/_/g, " ")}</div>
                <div className="mt-0.5 text-[13px] text-lx-navy">{String(v) || <span className="text-slate-400">—</span>}</div>
              </div>))}
          </div>
        </Modal>)}
    </Panel>
  );
}

