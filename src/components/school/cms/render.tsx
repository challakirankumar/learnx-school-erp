"use client";
// CMS section renderer — the single source of truth for the 19 layout templates.
// Used by BOTH the admin Page Sections Builder live preview (with unsaved state)
// and the public website (/site/[slug]) so what admins see is what visitors get.
import * as React from "react";

export type CmsTheme = {
  primary_color?: string; secondary_color?: string; highlight_color?: string;
  font_family?: string; site_logo_url?: string; site_title?: string; show_school_name?: number | boolean;
};
export type CmsSectionData = { id?: number; template: string; title?: string; content: any; enabled?: boolean };
export type CmsCtx = {
  theme: CmsTheme;
  live: { news: { title: string; text: string; date: string; tag: string }[]; faculty: { name: string; subject: string; initials: string }[] };
  school: { name: string; address: string; phone: string; email: string; hours?: string };
  forms: Record<string, { title: string; slug: string; description: string; fields: any[] }>;
  renderForm?: (slug: string) => React.ReactNode;
};

/* ---------- template catalogue (order matters — shown as pills) ---------- */
export const TEMPLATES: { key: string; label: string; desc: string; fields: { key: string; label: string; type: "text" | "textarea" }[]; defaults: any }[] = [
  { key: "hero_classic", label: "Hero Classic", desc: "Full-width banner with eyebrow, heading, sub, CTA", fields: [{ key: "eyebrow", label: "Eyebrow", type: "text" }, { key: "heading", label: "Heading", type: "text" }, { key: "sub", label: "Sub-text", type: "textarea" }, { key: "cta_label", label: "Button label", type: "text" }, { key: "cta_href", label: "Button link (path)", type: "text" }], defaults: { eyebrow: "", heading: "Welcome to our school", sub: "", cta_label: "Learn more", cta_href: "/about" } },
  { key: "hero_split", label: "Hero Split", desc: "Text left, image panel right", fields: [{ key: "eyebrow", label: "Eyebrow", type: "text" }, { key: "heading", label: "Heading", type: "text" }, { key: "sub", label: "Sub-text", type: "textarea" }, { key: "cta_label", label: "Button label", type: "text" }, { key: "cta_href", label: "Button link", type: "text" }], defaults: { heading: "Two-column hero", sub: "", cta_label: "Get started", cta_href: "/contact" } },
  { key: "hero_creative", label: "Hero Creative", desc: "Colour-flooded creative banner with ticker", fields: [{ key: "heading", label: "Heading", type: "text" }, { key: "sub", label: "Sub-text", type: "textarea" }, { key: "ticker", label: "Ticker items (comma-separated)", type: "text" }], defaults: { heading: "A creative welcome", sub: "", ticker: "Admissions open, 2,500 students, CBSE affiliated" } },
  { key: "features_grid", label: "Features Grid", desc: "2×2 or 4-up feature cards", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "Why choose us", items: [] } },
  { key: "features_list", label: "Features List", desc: "Numbered steps / process list", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "How it works", steps: [] } },
  { key: "about_columns", label: "About Columns", desc: "2–3 value columns", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "", columns: [] } },
  { key: "about_image_left", label: "About Image Left", desc: "Story text beside an image", fields: [{ key: "heading", label: "Heading", type: "text" }, { key: "text", label: "Story text", type: "textarea" }], defaults: { heading: "Our story", text: "" } },
  { key: "stats_bar", label: "Stats Bar", desc: "Four big numbers in a row", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "", stats: [] } },
  { key: "gallery", label: "Gallery", desc: "Photo grid (captioned tiles)", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "Campus life" } },
  { key: "news_list", label: "News List", desc: "Latest announcements from the school", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "News & updates" } },
  { key: "contact_info", label: "Contact Info", desc: "Address, phone, email, hours cards", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "Reach us" } },
  { key: "testimonials", label: "Testimonials", desc: "Parent/community quotes", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "What parents say", quotes: [] } },
  { key: "faq_accordion", label: "FAQ Accordion", desc: "Expandable questions", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "Frequently asked", faqs: [] } },
  { key: "cta_banner", label: "CTA Banner", desc: "Bold call-to-action strip", fields: [{ key: "heading", label: "Heading", type: "text" }, { key: "text", label: "Text", type: "textarea" }, { key: "cta_label", label: "Button label", type: "text" }, { key: "cta_href", label: "Button link", type: "text" }], defaults: { heading: "", text: "", cta_label: "Contact us", cta_href: "/contact" } },
  { key: "pricing_plans", label: "Pricing Plans", desc: "Fee / plan cards with points", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "", plans: [] } },
  { key: "faculty_grid", label: "Faculty Grid", desc: "Teacher cards from the staff directory", fields: [{ key: "heading", label: "Section heading", type: "text" }], defaults: { heading: "Meet our teachers" } },
  { key: "admission_enquiry", label: "Admission Enquiry", desc: "Admission pitch + embedded enquiry form", fields: [{ key: "heading", label: "Heading", type: "text" }, { key: "text", label: "Text", type: "textarea" }, { key: "form_slug", label: "Form slug", type: "text" }], defaults: { heading: "Admission enquiry", text: "", form_slug: "general-admission-inquiry" } },
  { key: "link_form", label: "Link Form", desc: "Embed any custom form on the page", fields: [{ key: "heading", label: "Heading", type: "text" }, { key: "form_slug", label: "Form slug", type: "text" }], defaults: { heading: "Send us a message", form_slug: "" } },
  { key: "raw_html", label: "Raw HTML", desc: "Admin-only sandboxed HTML block", fields: [{ key: "html", label: "HTML (sandboxed)", type: "textarea" }], defaults: { html: "" } },
];
export const templateOf = (key: string) => TEMPLATES.find(t => t.key === key);
export const templateLabel = (key: string) => templateOf(key)?.label || key;

const GALLERY_CAPTIONS = ["Morning assembly", "Science labs", "Sports day", "Reading room", "Art studio", "Kindergarten", "Robotics club", "Annual day", "Basketball court", "Music room", "Field trip", "Cafeteria"];

/* ---------- renderer ---------- */
export function CmsSection({ section, ctx, nav }: { section: CmsSectionData; ctx: CmsCtx; nav?: (path: string) => void }) {
  const t = ctx.theme || {};
  const P = t.primary_color || "#3b82f6", S = t.secondary_color || "#f59e0b", H = t.highlight_color || "#e53e3e";
  const c = section.content || {};
  const go = (href: string) => { if (nav) nav(href); else if (typeof window !== "undefined") window.location.href = `/site${href.startsWith("/") ? href : "/" + href}`; };
  const wrap = (children: React.ReactNode, key?: string) => <section key={key} className="px-0">{children}</section>;
  const Head = c.heading || section.title; // heading falls back to the section label

  switch (section.template) {
    case "hero_classic": return wrap(
      <div className="relative overflow-hidden rounded-2xl p-10 text-white" style={{ background: `linear-gradient(120deg, ${P} 0%, ${P}dd 55%, ${S}bb 130%)` }}>
        {c.eyebrow && <div className="mb-3 inline-block rounded-full bg-white/20 px-3 py-1 text-[11px] font-semibold tracking-wide backdrop-blur">{c.eyebrow}</div>}
        <h1 className="max-w-2xl text-3xl font-bold leading-tight">{c.heading || section.title}</h1>
        {c.sub && <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-white/90">{c.sub}</p>}
        {c.cta_label && <button onClick={() => go(String(c.cta_href || "/"))} className="mt-6 rounded-full bg-white px-5 py-2.5 text-[13px] font-bold shadow-lg" style={{ color: P }}>{c.cta_label}</button>}
      </div>);
    case "hero_split": return wrap(<div className="grid items-stretch gap-0 overflow-hidden rounded-2xl border border-slate-200 md:grid-cols-2">
      <div className="p-9">
        {c.eyebrow && <div className="text-[11px] font-bold uppercase tracking-widest" style={{ color: S }}>{c.eyebrow}</div>}
        <h2 className="mt-2 text-2xl font-bold text-slate-900">{c.heading || section.title}</h2>
        {c.sub && <p className="mt-3 text-[13.5px] leading-relaxed text-slate-600">{c.sub}</p>}
        {c.cta_label && <button onClick={() => go(String(c.cta_href || "/"))} className="mt-6 rounded-full px-5 py-2.5 text-[13px] font-bold text-white" style={{ background: P }}>{c.cta_label}</button>}
      </div>
      <div className="min-h-[220px]" style={{ background: `linear-gradient(135deg, ${P}22, ${S}33), repeating-linear-gradient(45deg, ${P}18 0 14px, transparent 14px 28px)` }} />
    </div>);
    case "hero_creative": return wrap(<div className="overflow-hidden rounded-2xl border border-slate-200">
      <div className="p-10 text-white" style={{ background: `radial-gradient(circle at 80% -20%, ${S}cc, transparent 55%), ${P}` }}>
        <h2 className="max-w-xl text-3xl font-extrabold leading-tight">{c.heading || section.title}</h2>
        {c.sub && <p className="mt-3 max-w-lg text-[14px] text-white/90">{c.sub}</p>}
      </div>
      <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-200 bg-white px-4 py-2.5 lx-scroll">
        <span className="text-[10px] font-bold uppercase text-slate-400">Live</span>
        {String(c.ticker || "").split(",").filter(Boolean).map((item, i) => (
          <span key={i} className="rounded-full px-3 py-1 text-[11.5px] font-medium" style={{ background: i % 2 ? `${S}1a` : `${P}14`, color: i % 2 ? S : P }}>● {item.trim()}</span>))}
      </div>
    </div>);
    case "features_grid": return wrap(<div>
      {Head && <h3 className="mb-4 text-center text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="grid gap-4 sm:grid-cols-2">
        {(c.items || []).map((it: any, i: number) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg text-[15px]" style={{ background: `${P}14`, color: P }}>◆</div>
            <div className="text-[15px] font-bold text-slate-900">{it.title}</div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">{it.text}</p>
          </div>))}
      </div></div>);
    case "features_list": return wrap(<div>
      {Head && <h3 className="mb-4 text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="space-y-3">
        {(c.steps || []).map((s: any, i: number) => (
          <div key={i} className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white" style={{ background: P }}>{i + 1}</span>
            <div><div className="text-[14px] font-bold text-slate-900">{s.title}</div><p className="mt-0.5 text-[13px] text-slate-600">{s.text}</p></div>
          </div>))}
      </div></div>);
    case "about_columns": return wrap(<div>
      {Head && <h3 className="mb-4 text-center text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="grid gap-4 md:grid-cols-3">
        {(c.columns || []).map((col: any, i: number) => (
          <div key={i} className="rounded-xl border-t-4 bg-white p-5 shadow-sm" style={{ borderColor: i === 1 ? S : P }}>
            <div className="text-[14.5px] font-bold text-slate-900">{col.title}</div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">{col.text}</p>
          </div>))}
      </div></div>);
    case "about_image_left": return wrap(<div className="grid items-center gap-6 md:grid-cols-2">
      <div className="min-h-[220px] rounded-2xl" style={{ background: `linear-gradient(135deg, ${P}28, ${S}3d), repeating-linear-gradient(-45deg, ${P}14 0 18px, transparent 18px 36px)` }} />
      <div>
        <h3 className="text-2xl font-bold text-slate-900">{c.heading || section.title}</h3>
        <p className="mt-3 text-[13.5px] leading-relaxed text-slate-600">{c.text}</p>
      </div>
    </div>);
    case "stats_bar": return wrap(<div>
      {Head && <h3 className="mb-4 text-center text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(c.stats || []).map((s: any, i: number) => (
          <div key={i} className="rounded-xl p-5 text-center text-white" style={{ background: i % 2 ? S : P }}>
            <div className="text-2xl font-extrabold">{s.value}</div>
            <div className="mt-1 text-[11.5px] font-medium uppercase tracking-wide text-white/85">{s.label}</div>
          </div>))}
      </div></div>);
    case "gallery": return wrap(<div>
      {Head && <h3 className="mb-4 text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: Math.min(12, intOr(c.limit, 8)) }).map((_, i) => (
          <div key={i} className="relative aspect-[4/3] overflow-hidden rounded-xl" style={{ background: `linear-gradient(${135 + i * 25}deg, ${P}${["22", "33", "44"][i % 3]}, ${S}2d)` }}>
            <span className="absolute bottom-2 left-2 rounded-md bg-black/45 px-2 py-0.5 text-[10.5px] font-medium text-white">{GALLERY_CAPTIONS[i % GALLERY_CAPTIONS.length]}</span>
          </div>))}
      </div></div>);
    case "news_list": {
      const items = (ctx.live?.news || []).slice(0, Math.min(10, intOr(c.limit, 4)));
      return wrap(<div>
        {Head && <div className="mb-4 flex items-center justify-between"><h3 className="text-xl font-bold text-slate-900">{Head}</h3><span className="text-[11.5px] font-medium" style={{ color: P }}>From the school desk →</span></div>}
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {items.length ? items.map((n, i) => (
            <div key={i} className="flex items-start gap-4 p-4">
              <span className="mt-0.5 rounded-md px-2 py-1 text-center text-[10.5px] font-bold" style={{ background: `${P}12`, color: P }}>{n.date?.slice(5)}</span>
              <div><div className="text-[13.5px] font-semibold text-slate-900">{n.title}</div><p className="mt-0.5 text-[12.5px] text-slate-500">{n.text}</p></div>
              <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-semibold text-slate-500">{n.tag}</span>
            </div>)) : <div className="p-6 text-center text-[13px] text-slate-400">Announcements published in the Communication module appear here automatically.</div>}
        </div></div>);
    }
    case "contact_info": return wrap(<div>
      {Head && <h3 className="mb-4 text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Campus address", ctx.school?.address], ["Admissions / front desk", ctx.school?.phone], ["Official email", ctx.school?.email], ["Office hours", ctx.school?.hours || "Mon – Sat · 8:00 am – 3:30 pm"]].map(([label, value], i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[10.5px] font-bold uppercase tracking-widest text-slate-400">{label}</div>
            <div className="mt-1.5 text-[13px] font-medium leading-relaxed text-slate-800">{value || "—"}</div>
          </div>))}
      </div></div>);
    case "testimonials": return wrap(<div>
      {Head && <h3 className="mb-4 text-center text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="grid gap-4 md:grid-cols-3">
        {(c.quotes || [{ quote: "The teachers know our daughter by her strengths, not just her roll number.", by: "Parent, Grade 4" }, { quote: "Bus tracking in the app changed our mornings completely.", by: "Parent, KG 2" }, { quote: "Open classrooms each term — we actually see the learning.", by: "Parent, Grade 8" }]).slice(0, intOr(c.limit, 3)).map((q: any, i: number) => (
          <figure key={i} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-[13px] leading-relaxed text-slate-700">“{q.quote}”</div>
            <figcaption className="mt-3 text-[11.5px] font-bold" style={{ color: S }}>— {q.by}</figcaption>
          </figure>))}
      </div></div>);
    case "faq_accordion": return wrap(<div>
      {Head && <h3 className="mb-4 text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {(c.faqs || []).map((f: any, i: number) => <FaqRow key={i} q={f.q} a={f.a} />)}
      </div></div>);
    case "cta_banner": return wrap(<div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl p-7 text-white" style={{ background: `linear-gradient(100deg, ${P}, ${S})` }}>
      <div>
        <div className="text-lg font-bold">{c.heading}</div>
        {c.text && <p className="mt-1 text-[13px] text-white/90">{c.text}</p>}
      </div>
      {c.cta_label && <button onClick={() => go(String(c.cta_href || "/contact"))} className="rounded-full bg-white px-5 py-2.5 text-[13px] font-bold" style={{ color: P }}>{c.cta_label}</button>}
    </div>);
    case "pricing_plans": return wrap(<div>
      {Head && <h3 className="mb-4 text-center text-xl font-bold text-slate-900">{Head}</h3>}
      <div className="grid gap-4 md:grid-cols-3">
        {(c.plans || []).map((p: any, i: number) => (
          <div key={i} className={`rounded-2xl border bg-white p-6 ${i === 1 ? "border-2 shadow-lg" : "border-slate-200"}`} style={i === 1 ? { borderColor: P } : undefined}>
            {i === 1 && <span className="mb-2 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white" style={{ background: P }}>MOST CHOSEN</span>}
            <div className="text-[13px] font-bold uppercase tracking-wide text-slate-500">{p.name}</div>
            <div className="mt-1.5 text-2xl font-extrabold text-slate-900">{p.price} <span className="text-[11.5px] font-medium text-slate-400">{p.unit}</span></div>
            <ul className="mt-3 space-y-1.5">{(p.points || []).map((pt: string, j: number) => (
              <li key={j} className="flex items-start gap-2 text-[12.5px] text-slate-600"><span style={{ color: i === 1 ? P : S }}>✓</span>{pt}</li>))}</ul>
          </div>))}
      </div></div>);
    case "faculty_grid": {
      const people = (ctx.live?.faculty || []).slice(0, Math.min(14, intOr(c.limit, 8)));
      return wrap(<div>
        {Head && <h3 className="mb-4 text-xl font-bold text-slate-900">{Head}</h3>}
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {people.map((f, i) => (
            <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full text-[15px] font-bold text-white" style={{ background: i % 3 === 0 ? P : i % 3 === 1 ? S : H }}>{f.initials}</div>
              <div className="mt-2 text-[13px] font-bold text-slate-900">{f.name}</div>
              <div className="text-[11.5px] text-slate-500">{f.subject}</div>
            </div>))}
        </div></div>);
    }
    case "admission_enquiry": return wrap(<div className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-7 md:grid-cols-2">
      <div>
        <div className="inline-block rounded-full px-3 py-1 text-[10.5px] font-bold uppercase tracking-widest" style={{ background: `${H}14`, color: H }}>Admissions open</div>
        <h3 className="mt-3 text-2xl font-bold text-slate-900">{c.heading || "Admission enquiry"}</h3>
        <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600">{c.text || "Tell us a little about your child and our admissions desk will call you within 48 hours (school working days)."}</p>
        <div className="mt-4 space-y-1.5 text-[12.5px] text-slate-500">
          <div>📞 {ctx.school?.phone}</div><div>✉️ {ctx.school?.email}</div><div>🕘 {ctx.school?.hours || "Mon – Sat · 8:00 am – 3:30 pm"}</div>
        </div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-5">{ctx.renderForm ? ctx.renderForm(String(c.form_slug || "")) : null}</div>
    </div>);
    case "link_form": return wrap(<div className="rounded-2xl border border-slate-200 bg-white p-7">
      <h3 className="text-xl font-bold text-slate-900">{c.heading || section.title}</h3>
      <div className="mt-4">{ctx.renderForm ? ctx.renderForm(String(c.form_slug || "")) : null}</div>
    </div>);
    case "raw_html": return wrap(<div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-4">
      {c.html ? (
        <iframe title="Raw HTML (sandboxed)" sandbox="" className="h-56 w-full rounded-xl border border-slate-200" srcDoc={String(c.html)} />
      ) : <div className="py-8 text-center text-[12.5px] text-slate-400">Raw HTML block — content renders in a sandboxed frame. High-trust admins only.</div>}
    </div>);
    default: return wrap(<div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-[12.5px] text-slate-400">Unknown template: {section.template}</div>);
  }
}

function FaqRow({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="p-4">
      <button className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpen(o => !o)}>
        <span className="text-[13.5px] font-semibold text-slate-900">{q}</span>
        <span className="text-[16px] text-slate-400">{open ? "−" : "+"}</span>
      </button>
      {open && <p className="mt-2 text-[13px] leading-relaxed text-slate-600">{a}</p>}
    </div>
  );
}
const intOr = (v: any, d: number) => { const n = parseInt(String(v), 10); return Number.isFinite(n) && n > 0 ? n : d; };

/* ---------- public form renderer (used on the public site + preview) ---------- */
export function CmsForm({ form, onDone }: { form: { title: string; slug: string; description?: string; fields: any[] }; onDone?: (msg: string) => void }) {
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [done, setDone] = React.useState("");
  if (!form) return <div className="text-[12.5px] text-slate-400">Form not found.</div>;
  if (done) return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
      <div className="text-[14px] font-bold text-emerald-800">✓ {done}</div>
      <button className="mt-3 text-[12px] font-semibold text-emerald-700 underline" onClick={() => { setDone(""); setValues({}); }}>Submit another response</button>
    </div>);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setErr(""); setBusy(true);
      try {
        const res = await fetch(`/api/public/forms/${form.slug}/submit?XTransformPort=3001`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...values, _source_page: typeof window !== "undefined" ? window.location.pathname : "" }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || body?.ok === false) throw new Error(body?.error || "Submission failed — please try again.");
        setDone(body.message || "Thank you — your response has been received.");
        onDone?.(body.message || "");
      } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
    }}>
      {form.description && <p className="text-[12.5px] leading-relaxed text-slate-500">{form.description}</p>}
      {(form.fields || []).map((f: any) => (
        <label key={f.field_key} className="block">
          <span className="text-[11.5px] font-semibold text-slate-700">{f.label}{f.required ? " *" : ""}</span>
          {f.field_type === "long_text" ? (
            <textarea rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-[13px] focus:border-slate-500 focus:outline-none" placeholder={f.placeholder} value={values[f.field_key] || ""} onChange={e => setValues({ ...values, [f.field_key]: e.target.value })} />
          ) : f.field_type === "select" ? (
            <select className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-[13px] focus:border-slate-500 focus:outline-none" value={values[f.field_key] || ""} onChange={e => setValues({ ...values, [f.field_key]: e.target.value })}>
              <option value="">Choose…</option>
              {String(f.options || "").split(",").map((o: string, i: number) => <option key={i} value={o.trim()}>{o.trim()}</option>)}
            </select>
          ) : (
            <input type={f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : f.field_type === "email" ? "email" : f.field_type === "phone" ? "tel" : "text"}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-[13px] focus:border-slate-500 focus:outline-none" placeholder={f.placeholder}
              value={values[f.field_key] || ""} onChange={e => setValues({ ...values, [f.field_key]: e.target.value })} />
          )}
        </label>))}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      {err && <div className="rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">{err}</div>}
      <button type="submit" disabled={busy} className="w-full rounded-full px-5 py-2.5 text-[13px] font-bold text-white disabled:opacity-60" style={{ background: "#3b82f6" }}>
        {busy ? "Submitting…" : `Submit ${form.title}`}
      </button>
    </form>
  );
}
