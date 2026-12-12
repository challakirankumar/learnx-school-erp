"use client";
// Public school website page — /site/[slug].
// Renders the published CMS page (theme + sections + footer) exactly as configured
// in Settings → CMS Website Builder. No admin chrome; no auth required.
import * as React from "react";
import { useParams } from "next/navigation";
import { Loader2, AlertTriangle, Wrench, MapPin, Phone, Mail, Clock } from "lucide-react";
import { CmsSection, CmsForm, type CmsCtx, type CmsTheme } from "@/components/school/cms/render";

export default function PublicSitePage() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug || "home");
  const [data, setData] = React.useState<any>(null);
  const [state, setState] = React.useState<"loading" | "error" | "ready" | "offline" | "missing">("loading");
  const [err, setErr] = React.useState("");

  React.useEffect(() => {
    let live = true;
    fetch(`/api/public/site/${slug}?XTransformPort=3001`)
      .then(r => r.json().then(body => ({ ok: r.ok, status: r.status, body })))
      .then(({ ok, status, body }) => {
        if (!live) return;
        if (ok && body?.ok) { setData(body); setState("ready"); }
        else if (status === 503) { setState("offline"); setErr(body?.error || ""); }
        else if (status === 404) { setState("missing"); }
        else { setState("error"); setErr(body?.error || `Request failed (${status})`); }
      })
      .catch(() => { if (live) { setState("error"); setErr("Cannot reach the school website — please check your connection."); } });
    return () => { live = false; };
  }, [slug]);

  if (state === "loading") return <Shell><div className="flex min-h-[60vh] items-center justify-center gap-2 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading {slug === "home" ? "the school website" : `/${slug}`}…</div></Shell>;
  if (state === "offline") return <Shell><div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
    <Wrench className="h-10 w-10 text-amber-400" />
    <div className="text-xl font-bold text-slate-800">We’ll be right back</div>
    <p className="max-w-md text-[14px] leading-relaxed text-slate-500">{err || "The school website is temporarily offline for maintenance — please check back shortly."}</p>
  </div></Shell>;
  if (state === "missing") return <Shell><div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
    <AlertTriangle className="h-10 w-10 text-slate-300" />
    <div className="text-xl font-bold text-slate-800">Page not found</div>
    <p className="text-[14px] text-slate-500">The page you are looking for was moved or unpublished. <a href="/site/home" className="font-semibold text-blue-600 underline">Go to the homepage →</a></p>
  </div></Shell>;
  if (state === "error") return <Shell><div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
    <AlertTriangle className="h-10 w-10 text-red-300" />
    <div className="text-xl font-bold text-slate-800">Something went wrong</div>
    <p className="max-w-md text-[13.5px] text-slate-500">{err}</p>
    <a href="/site/home" className="rounded-full bg-blue-600 px-5 py-2.5 text-[13px] font-bold text-white">Go to the homepage</a>
  </div></Shell>;

  const theme = (data.theme || {}) as CmsTheme;
  const P = theme.primary_color || "#3b82f6";
  const font = String(theme.font_family || "Outfit (Clean Geometry)").split(" (")[0];
  const footer = data.footer || {};
  const ctx: CmsCtx = {
    theme,
    live: data.live || { news: [], faculty: [] },
    school: data.school || {},
    forms: data.forms || {},
    renderForm: (slug2: string) => {
      const form = (data.forms || {})[slug2];
      if (!form) return <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-[12.5px] text-slate-400">This form is currently closed.</div>;
      return <CmsForm form={form} />;
    },
  };
  const navPages: { title: string; slug: string }[] = [
    { title: "Home", slug: "home" }, { title: "About Us", slug: "about" }, { title: "Admissions", slug: "admissions" },
    { title: "Gallery", slug: "gallery" }, { title: "News & Updates", slug: "news" }, { title: "Contact", slug: "contact" },
  ];
  return (
    <Shell font={font}>
      {/* header */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3.5">
          {theme.site_logo_url
            ? <img src={theme.site_logo_url} alt={data.school?.name} className="h-10 object-contain" />
            : <span className="flex h-10 w-10 items-center justify-center rounded-xl text-[15px] font-black text-white" style={{ background: P }}>{String(theme.site_title || data.school?.name || "S").slice(0, 2).toUpperCase()}</span>}
          {theme.show_school_name !== 0 && <span className="text-[16px] font-extrabold tracking-tight text-slate-900">{theme.site_title || data.school?.name}</span>}
          <nav className="ml-auto hidden items-center gap-1 md:flex">
            {navPages.map(p => (
              <a key={p.slug} href={`/site/${p.slug}`} className={`rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors ${p.slug === data.page?.slug ? "text-white" : "text-slate-600 hover:bg-slate-100"}`} style={p.slug === data.page?.slug ? { background: P } : undefined}>{p.title}</a>))}
          </nav>
          <a href="/site/admissions" className="ml-auto rounded-full px-4 py-2 text-[12.5px] font-bold text-white md:ml-0" style={{ background: P }}>Enquire now</a>
        </div>
      </header>
      {/* sections */}
      <main className="mx-auto max-w-6xl space-y-10 px-5 py-10">
        {data.sections?.map((s: any, i: number) => <CmsSection key={i} section={s} ctx={ctx} />)}
      </main>
      {/* footer */}
      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 md:grid-cols-4">
          <div>
            <div className="text-[15px] font-extrabold text-slate-900">{theme.site_title || data.school?.name}</div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-slate-500">{footer.about}</p>
            <div className="mt-3 flex gap-2">
              {footer.social && Object.entries(footer.social).filter(([, v]) => v).map(([k, v]) => (
                <a key={k} href={String(v)} target="_blank" rel="noreferrer" className="rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-500 shadow-sm hover:text-slate-800">{k === "twitter" ? "X" : k === "youtube" ? "YouTube" : k === "linkedin" ? "LinkedIn" : "WhatsApp"}</a>))}
            </div>
          </div>
          <div>
            <div className="mb-2.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">Contact</div>
            <div className="space-y-2 text-[12.5px] text-slate-600">
              <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />{footer.address}</div>
              <div className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-slate-400" />{footer.phone}</div>
              <div className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-slate-400" />{footer.email}</div>
              <div className="flex items-start gap-2"><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />{footer.hours}</div>
            </div>
          </div>
          <div>
            <div className="mb-2.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">Quick links</div>
            <div className="space-y-1.5">
              {(footer.legal || []).map((l: any, i: number) => (
                <a key={i} href={l.external ? l.path : `/site${l.path?.startsWith("/") ? l.path : "/" + (l.path || "")}`} target={l.external ? "_blank" : undefined} rel={l.external ? "noreferrer" : undefined} className="block text-[12.5px] text-slate-600 hover:text-slate-900">{l.label}</a>))}
              <a href="/site/admissions" className="block text-[12.5px] text-slate-600 hover:text-slate-900">Admissions</a>
              <a href="/site/faculty" className="block text-[12.5px] text-slate-600 hover:text-slate-900">Faculty</a>
              <a href="/site/transport" className="block text-[12.5px] text-slate-600 hover:text-slate-900">Transport</a>
            </div>
          </div>
          {footer.badges?.visible !== 0 && (
            <div>
              <div className="text-[14px] font-extrabold text-slate-900">{footer.badges?.title}</div>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{footer.badges?.subtitle}</p>
              <div className="mt-3 space-y-2">
                {footer.badges?.play && <a href={footer.badges.play} target="_blank" rel="noreferrer" className="block rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[11.5px] font-bold text-slate-700 hover:border-slate-400">▶ Get it on Google Play</a>}
                {footer.badges?.app && <a href={footer.badges.app} target="_blank" rel="noreferrer" className="block rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[11.5px] font-bold text-slate-700 hover:border-slate-400"> Download on the App Store</a>}
              </div>
            </div>)}
        </div>
        <div className="border-t border-slate-200">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-5 py-4 text-[11.5px] text-slate-400">
            <span>{footer.copyright}</span>
            {footer.watermark ? <span className="ml-auto">Powered by LearnX</span> : null}
          </div>
        </div>
      </footer>
    </Shell>);
}

function Shell({ children, font }: { children: React.ReactNode; font?: string }) {
  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased" style={font ? { fontFamily: `${font}, ui-sans-serif, system-ui, sans-serif` } : undefined}>
      {children}
    </div>);
}
