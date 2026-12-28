"use client";
// Public school website shown before sign-in — Home, About Us, Admissions, Contact, Gallery,
// News & Updates, Portal Login and parent registration — laid out like the original platform.
// School details, news and the enquiry form come from Settings → CMS (/api/public/site/home).
import * as React from "react";
import {
  LogIn, ChevronRight, ArrowRight, Eye, EyeOff, ShieldCheck, MapPin, Phone, Mail, CalendarDays,
  Smartphone, ArrowUp, Sparkles, Menu, X, Loader2, AlertCircle, CheckCircle2, GraduationCap,
  Users, Award, BookOpen, Quote, ExternalLink,
} from "lucide-react";
import { api, waitForApi, ApiError } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";

export const DEMO = [
  { label: "School Admin", email: "admin@silveroak.edu.in", password: "demo123", desc: "Full access — every module" },
  { label: "Principal", email: "principal@silveroak.edu.in", password: "demo123", desc: "Approvals, finance, reports" },
  { label: "Registrar", email: "registrar@silveroak.edu.in", password: "demo123", desc: "Admissions desk" },
  { label: "Accounts", email: "accounts@silveroak.edu.in", password: "demo123", desc: "Fees, payroll, gateway" },
  { label: "Teacher", email: "kabir.shah73@silveroak.edu.in", password: "demo123", desc: "Grade 7 A class teacher · Social Studies" },
  { label: "Counsellor", email: "counsellor@silveroak.edu.in", password: "demo123", desc: "Counsellor Studio · caseload and career guidance" },
  { label: "Student · Grade 10", email: "sohs20263272@student.silveroak.edu.in", password: "demo123", desc: "Rohan Joshi · Grade 10 A · CBSE" },
  { label: "Student · Grade 8", email: "sohs20262751@student.silveroak.edu.in", password: "demo123", desc: "Rhea Kothari · Grade 8 A · CBSE" },
];

type Page = "home" | "about" | "admissions" | "contact" | "gallery" | "news" | "login" | "register";
const PATHS: Record<Page, string> = { home: "/home", about: "/about", admissions: "/admissions", contact: "/contact", gallery: "/gallery", news: "/news", login: "/login", register: "/register" };
const NAV: [Page, string][] = [["home", "Home"], ["about", "About Us"], ["admissions", "Admissions"], ["contact", "Contact"], ["gallery", "Gallery"], ["news", "News & Updates"]];
// The site's root address opens the Portal Login page; the school Home page lives at /home.
const pageFromPath = (p: string): Page => (Object.entries(PATHS).find(([, v]) => v === (p.replace(/\/+$/, "") || "/"))?.[0] as Page) || "login";

const W = "mx-auto w-full max-w-[1200px] px-5 sm:px-6";
const H = "font-[family-name:var(--font-outfit)] tracking-[-0.02em]";
const NAVY = "#14235F";

type Site = { name: string; about: string; address: string; phone: string; email: string; hours: string; news: { title: string; text: string; date: string; tag: string }[]; form: any | null };
const FALLBACK: Site = {
  name: "Silver Oak High School",
  about: "To empower students with knowledge, critical thinking skills, and moral values to navigate and succeed in a dynamic global community.",
  address: "12 Silver Oak Avenue, Indiranagar, Bengaluru, Karnataka, 560038", phone: "+91 80 4123 5600", email: "office@silveroakhigh.edu.in", hours: "",
  news: [], form: null,
};
const SiteCtx = React.createContext<{ site: Site; go: (p: Page, hash?: string) => void }>({ site: FALLBACK, go: () => { } });
const useSite = () => React.useContext(SiteCtx);

export function PublicSite({ initial }: { initial?: Page }) {
  const [page, setPage] = React.useState<Page>(() => initial || (typeof window !== "undefined" ? pageFromPath(window.location.pathname) : "home"));
  const [site, setSite] = React.useState<Site>(FALLBACK);

  React.useEffect(() => {
    if (window.location.pathname === "/") window.history.replaceState({}, "", "/login");
  }, []);
  React.useEffect(() => {
    const onPop = () => setPage(pageFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  React.useEffect(() => {
    let live = true;
    fetch("/api/public/site/home").then((r) => r.json()).then((b) => {
      if (!live || !b?.ok) return;
      setSite({
        name: b.school?.name || FALLBACK.name,
        about: FALLBACK.about,
        address: b.footer?.address || b.school?.address || FALLBACK.address,
        phone: b.footer?.phone || b.school?.phone || FALLBACK.phone,
        email: b.footer?.email || b.school?.email || FALLBACK.email,
        hours: b.footer?.hours || b.school?.hours || "",
        news: Array.isArray(b.live?.news) ? b.live.news : [],
        form: b.forms?.["general-admission-inquiry"] || Object.values(b.forms || {})[0] || null,
      });
    }).catch(() => { });
    return () => { live = false; };
  }, []);
  React.useEffect(() => {
    const t: Record<Page, string> = { home: "Home", about: "About Us", admissions: "Admissions", contact: "Contact", gallery: "Gallery", news: "News & Updates", login: "Portal Login", register: "Register as parent" };
    document.title = `${t[page]} — ${site.name}`;
  }, [page, site.name]);

  const go = React.useCallback((p: Page, hash?: string) => {
    if (window.location.pathname !== PATHS[p]) window.history.pushState({}, "", PATHS[p]);
    setPage(p);
    requestAnimationFrame(() => {
      const el = hash ? document.getElementById(hash) : null;
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); else window.scrollTo({ top: 0 });
    });
  }, []);

  return (
    <SiteCtx.Provider value={{ site, go }}><SignInProvider>
      <div className="min-h-screen bg-white text-[#0F172A]">
        <SiteHeader page={page} />
        <main className="pt-[62px]">
          {page === "home" && <HomePage />}
          {page === "about" && <AboutPage />}
          {page === "admissions" && <AdmissionsPage />}
          {page === "contact" && <ContactPage />}
          {page === "gallery" && <GalleryPage />}
          {page === "news" && <NewsPage />}
          {page === "login" && <AuthPage mode="login" />}
          {page === "register" && <AuthPage mode="register" />}
        </main>
        <SiteFooter />
      </div>
    </SignInProvider></SiteCtx.Provider>
  );
}

/* ───────────────────────── header & footer ───────────────────────── */

function SiteHeader({ page }: { page: Page }) {
  const { site, go } = useSite();
  const [open, setOpen] = React.useState(false);
  const nav = (p: Page) => { setOpen(false); go(p); };
  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-slate-200/70 bg-white/95 shadow-[0_2px_14px_rgba(15,23,42,0.06)] backdrop-blur">
      <div className={`${W} flex h-[62px] items-center justify-between gap-4`}>
        <button onClick={() => nav("home")} className="flex shrink-0 items-center gap-3 whitespace-nowrap text-left">
          <span className="grid h-[38px] w-[38px] place-items-center rounded-[10px] text-[17px] font-bold text-white" style={{ background: "#16224A" }}>{site.name.charAt(0)}</span>
          <span className="leading-tight">
            <span className="block text-[17px] font-semibold text-[#0F172A]">{site.name}</span>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Official Campus</span>
          </span>
        </button>
        <nav className="hidden items-center gap-1 xl:flex">
          {NAV.map(([k, l]) => (
            <button key={k} onClick={() => nav(k)}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-[15px] transition-colors ${page === k ? "bg-[#E9EEFB] font-medium text-[#1E3A8A]" : "text-slate-600 hover:bg-[#F1F4FB] hover:text-[#1E3A8A]"}`}>{l}</button>
          ))}
        </nav>
        <div className="hidden shrink-0 items-center gap-2 whitespace-nowrap sm:flex">
          <button onClick={() => nav("admissions")} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-[14.5px] font-semibold text-[#0F172A] transition hover:border-[#1E3A8A] hover:text-[#1E3A8A]">Apply Now</button>
          <button onClick={() => nav("login")} className="flex h-10 items-center gap-2 rounded-lg px-4 text-[14.5px] font-semibold text-white shadow-[0_6px_16px_rgba(15,28,68,0.28)] transition hover:brightness-110" style={{ background: "#121D45" }}>
            <LogIn className="h-4 w-4" />Portal Login
          </button>
        </div>
        <button aria-label="Open menu" onClick={() => setOpen(!open)} className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 xl:hidden">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="border-t border-slate-100 bg-white px-5 pb-4 xl:hidden">
          {NAV.map(([k, l]) => (
            <button key={k} onClick={() => nav(k)} className={`block w-full rounded-lg px-3 py-2.5 text-left text-[15px] ${page === k ? "bg-[#E9EEFB] font-medium text-[#1E3A8A]" : "text-slate-700"}`}>{l}</button>
          ))}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button onClick={() => nav("admissions")} className="h-10 rounded-lg border border-slate-300 text-[14px] font-semibold">Apply Now</button>
            <button onClick={() => nav("login")} className="flex h-10 items-center justify-center gap-2 rounded-lg text-[14px] font-semibold text-white" style={{ background: "#121D45" }}><LogIn className="h-4 w-4" />Portal Login</button>
          </div>
        </div>
      )}
    </header>
  );
}

function FootHead({ children, icon }: { children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <div className={`${H} flex items-center gap-2 text-[16px] font-semibold uppercase tracking-[0.06em] text-white`}>{icon}{children}</div>
      <div className="mt-1.5 h-[2px] w-6 rounded bg-[#3B5BDB]" />
    </div>
  );
}

function SiteFooter() {
  const { site, go } = useSite();
  const links: [Page, string][] = [["home", "Home"], ["about", "About Us"], ["admissions", "Admissions"], ["contact", "Contact"], ["gallery", "Gallery"], ["news", "News & Updates"], ["login", "Student & Parent Portal"]];
  const legal = ["Privacy Policy", "Disclaimer", "Fee & Refund Policy", "Terms & Conditions"];
  return (
    <footer className="bg-[#070B17] text-slate-400">
      <div className={`${W} grid gap-10 py-16 sm:grid-cols-2 lg:grid-cols-[1.5fr_0.9fr_1.15fr_0.9fr]`}>
        <div>
          <div className={`${H} text-[22px] font-bold text-white`}>{site.name}</div>
          <p className="mt-4 max-w-[330px] text-[15px] leading-[1.6] text-slate-400">{site.about}</p>
          <div className="mt-7 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-slate-300"><Smartphone className="h-4 w-4 text-[#4C6EF5]" />Download mobile app</div>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <StoreBadge kind="play" /><StoreBadge kind="apple" />
          </div>
        </div>
        <div>
          <FootHead>Quick Links</FootHead>
          <ul className="space-y-[14px] text-[15px]">
            {links.map(([k, l]) => <li key={l}><button onClick={() => go(k)} className="transition-colors hover:text-white">{l}</button></li>)}
          </ul>
        </div>
        <div>
          <FootHead>Campus &amp; Inquiries</FootHead>
          <ul className="space-y-4 text-[15px]">
            <li className="flex gap-3"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#4C6EF5]" /><span className="text-slate-300">{site.address}</span></li>
            <li className="flex gap-3"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#4C6EF5]" /><a href={`tel:${site.phone.replace(/\s/g, "")}`} className="text-slate-300 hover:text-white">{site.phone}</a></li>
            <li className="flex gap-3"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#4C6EF5]" /><a href={`mailto:${site.email}`} className="break-all text-slate-300 hover:text-white">{site.email}</a></li>
          </ul>
        </div>
        <div>
          <FootHead icon={<ShieldCheck className="h-4 w-4 text-[#4C6EF5]" />}>Legal &amp; Policies</FootHead>
          <p className="text-[14px] leading-relaxed text-slate-500">Official institutional policies, admissions terms, and student safety disclosures.</p>
          <ul className="mt-4 space-y-[14px] text-[15px]">{legal.map((l) => <li key={l}><span className="cursor-default hover:text-white">{l}</span></li>)}</ul>
        </div>
      </div>
      <div className="border-t border-white/5">
        <div className={`${W} flex flex-col items-center justify-between gap-3 py-5 text-[14px] sm:flex-row`}>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <span>© {new Date().getFullYear()} {site.name}. All rights reserved.</span>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[12.5px]">Powered by <b className="font-semibold text-white">LearnX Education</b></span>
          </div>
          <div className="flex items-center gap-4">
            {legal.slice(0, 3).map((l) => <span key={l} className="text-[13.5px] text-slate-500">{l}</span>)}
            <button aria-label="Back to top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="grid h-9 w-9 place-items-center rounded-full border border-white/15 text-slate-300 hover:bg-white/10"><ArrowUp className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </footer>
  );
}

function StoreBadge({ kind }: { kind: "play" | "apple" }) {
  return (
    <span className="flex h-[44px] items-center gap-2.5 rounded-lg border border-white/15 bg-black px-3.5 text-white">
      {kind === "play" ? (
        <svg viewBox="0 0 24 24" className="h-5 w-5"><path fill="#34A853" d="M3.6 2.2 13.4 12l-9.8 9.8c-.4-.2-.6-.6-.6-1.1V3.3c0-.5.2-.9.6-1.1Z" /><path fill="#FBBC04" d="m16.6 15.2-3.2-3.2 3.2-3.2 3.7 2.1c1 .6 1 1.6 0 2.2l-3.7 2.1Z" /><path fill="#EA4335" d="M16.6 15.2 13.4 12l-9.8 9.8c.4.2.9.2 1.4-.1l11.6-6.5Z" /><path fill="#4285F4" d="M16.6 8.8 5 2.3c-.5-.3-1-.3-1.4-.1L13.4 12l3.2-3.2Z" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" className="h-5 w-5 fill-white"><path d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.2 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.5-3.9ZM14 5.4c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4Z" /></svg>
      )}
      <span className="leading-none">
        <span className="block text-[9.5px] font-medium uppercase tracking-wide text-slate-300">{kind === "play" ? "Get it on" : "Download on the"}</span>
        <span className="mt-0.5 block text-[15px] font-semibold">{kind === "play" ? "Google Play" : "App Store"}</span>
      </span>
    </span>
  );
}

/* ───────────────────────── pages ───────────────────────── */

function Pill({ children, tone = "gold" }: { children: React.ReactNode; tone?: "gold" | "blue" }) {
  return tone === "gold"
    ? <span className="inline-flex items-center gap-2 rounded-full border border-[#E8A33D]/45 bg-[#E8A33D]/10 px-4 py-1.5 text-[13px] font-semibold uppercase tracking-[0.14em] text-[#F2B347]">{children}</span>
    : <span className="inline-flex items-center gap-2 rounded-full bg-[#E9EEFB] px-4 py-1.5 text-[13px] font-bold uppercase tracking-[0.12em] text-[#1E3A8A]">{children}</span>;
}

function HomePage() {
  const { site, go } = useSite();
  const why = [
    { icon: GraduationCap, t: "Academic Excellence", d: "A rigorous CBSE curriculum, small class sizes and teachers who know every child by name." },
    { icon: Users, t: "Holistic Development", d: "Sport, arts, clubs and service programmes that build confidence, character and leadership." },
    { icon: BookOpen, t: "Modern Learning", d: "Smart classrooms, labs and a digital campus — homework, results and timetables online." },
    { icon: Award, t: "Care & Guidance", d: "Counselling, career guidance and a safe, caring environment for every learner." },
  ];
  return (
    <>
      <section className="relative overflow-hidden">
        <img src="/site/library.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(30,58,138,0.82),rgba(11,20,48,0.94))]" />
        <div className={`${W} relative flex min-h-[498px] flex-col items-center justify-center py-20 text-center`}>
          <Pill>Excellence in Education &amp; Character Building</Pill>
          <h1 className={`${H} mt-6 text-[36px] font-bold leading-tight text-white drop-shadow sm:text-[52px]`}>Welcome to {site.name}</h1>
          <p className="mt-5 max-w-[580px] text-[17px] leading-[1.85] text-slate-200/90 sm:text-[18px]">We provide a stimulating and caring environment where students are inspired to achieve their full potential, develop leadership, and contribute to society.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3.5">
            <button onClick={() => go("admissions")} className="flex h-[52px] items-center gap-2 rounded-xl border border-[#3B5BDB]/50 bg-[#1E3A8A] px-7 text-[16px] font-semibold text-white shadow-lg transition hover:bg-[#2346A8]">Apply Now <ChevronRight className="h-4 w-4" /></button>
            <button onClick={() => go("login")} className="h-[52px] rounded-xl border border-white/25 bg-white/10 px-6 text-[16px] font-semibold text-white backdrop-blur transition hover:bg-white/20">Portal Login</button>
          </div>
        </div>
      </section>

      <section className="py-24">
        <div className={W}>
          <h2 className={`${H} text-center text-[34px] font-bold text-[#0F172A] sm:text-[42px]`}>Why Choose Us?</h2>
          <p className="mx-auto mt-3 max-w-[620px] text-center text-[17px] text-slate-500">A school where curiosity is encouraged, effort is celebrated and every student is prepared for the world ahead.</p>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {why.map((w) => (
              <div key={w.t} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.05)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_32px_rgba(15,23,42,0.08)]">
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-[#E9EEFB] text-[#1E3A8A]"><w.icon className="h-6 w-6" /></span>
                <div className={`${H} mt-5 text-[19px] font-semibold text-[#0F172A]`}>{w.t}</div>
                <p className="mt-2 text-[14.5px] leading-relaxed text-slate-500">{w.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#F3F6FB] py-20">
        <div className={`${W} grid items-center gap-10 lg:grid-cols-2`}>
          <img src="/site/classroom.jpg" alt="Students in a classroom" className="h-[340px] w-full rounded-2xl object-cover shadow-[0_18px_40px_rgba(15,23,42,0.15)]" />
          <div>
            <div className="text-[13px] font-bold uppercase tracking-[0.14em] text-[#E58F1E]">Admissions open for 2026-27</div>
            <h2 className={`${H} mt-3 text-[32px] font-bold leading-tight text-[#0F172A] sm:text-[40px]`}>Begin your child's journey with us</h2>
            <p className="mt-4 text-[17px] leading-[1.75] text-slate-600">Enrolment is open for all grades. Send an online enquiry and our admissions team will guide you through every step.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button onClick={() => go("admissions", "enquiry")} className="h-12 rounded-xl px-6 text-[15.5px] font-semibold text-white shadow-[0_8px_20px_rgba(20,35,95,0.25)]" style={{ background: NAVY }}>Enquire Online</button>
              <button onClick={() => go("about")} className="h-12 rounded-xl border border-slate-300 bg-white px-6 text-[15.5px] font-semibold text-[#0F172A]">About the school</button>
            </div>
          </div>
        </div>
      </section>

      {site.news.length > 0 && (
        <section className="py-20">
          <div className={W}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className={`${H} text-[32px] font-bold text-[#0F172A] sm:text-[38px]`}>Latest News</h2>
                <p className="mt-2 text-[16px] text-slate-500">Stay updated on academic timetables, achievements, and notices</p>
              </div>
              <button onClick={() => go("news")} className="flex items-center gap-1.5 text-[15px] font-semibold text-[#1E3A8A]">All news <ArrowRight className="h-4 w-4" /></button>
            </div>
            <div className="mt-8 grid gap-6 md:grid-cols-3">{site.news.slice(0, 3).map((n, i) => <NewsCard key={i} n={n} i={i} compact />)}</div>
          </div>
        </section>
      )}
    </>
  );
}

function AboutPage() {
  const { site } = useSite();
  return (
    <>
      <section className="py-16">
        <div className={`${W} grid items-center gap-12 lg:grid-cols-2`}>
          <img src="/site/classroom.jpg" alt="About" className="h-[300px] w-full rounded-[18px] object-cover shadow-[0_18px_44px_rgba(15,23,42,0.12)] sm:h-[420px]" />
          <div>
            <h1 className={`${H} text-[36px] font-bold leading-tight text-[#0F172A] sm:text-[42px]`}>Legacy &amp; Future Vision</h1>
            <p className="mt-6 text-[17.5px] leading-[1.65] text-slate-600">{site.name} is a premier educational institution committed to academic excellence and character development. Our mission is to educate tomorrow's leaders using a modern student-centered approach.</p>
            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              {[["Our Mission", "To empower students with logic, moral core values, and creative resilience in a dynamic world."], ["Our Vision", "To be a globally recognized center of learning, fostering compassionate citizenship."]].map(([t, d]) => (
                <div key={t} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className={`${H} text-[17px] font-semibold text-[#0F172A]`}>{t}</div>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-slate-500">{d}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="relative overflow-hidden bg-[radial-gradient(ellipse_at_top,#1E3A8A,#0B1430)] py-24 text-center">
        <div className={W}>
          <Pill>Welcome to Academy</Pill>
          <h2 className={`${H} mx-auto mt-6 max-w-[780px] text-[30px] font-bold leading-tight text-white sm:text-[40px]`}>Where every child is known, and every child is challenged</h2>
          <div className="mx-auto mt-8 max-w-[720px] rounded-2xl border border-white/10 bg-white/5 p-7 text-left backdrop-blur">
            <Quote className="h-7 w-7 text-[#F2B347]" />
            <p className="mt-3 text-[16.5px] leading-[1.8] text-slate-200">At {site.name} we believe education is about more than marks. We want our students to think clearly, act kindly and lead with courage. Our teachers, parents and students work together as one community so that every learner leaves us ready for the world.</p>
            <div className="mt-5 text-[14.5px] font-semibold text-white">The Principal</div>
            <div className="text-[13px] text-slate-400">{site.name}</div>
          </div>
          <div className="mx-auto mt-12 grid max-w-[900px] grid-cols-2 gap-4 sm:grid-cols-4">
            {[["2004", "Established"], ["2,500+", "Students"], ["150+", "Teachers & staff"], ["CBSE", "Affiliated board"]].map(([v, l]) => (
              <div key={l} className="rounded-xl border border-white/10 bg-white/5 px-3 py-5">
                <div className={`${H} text-[28px] font-bold text-white`}>{v}</div>
                <div className="mt-1 text-[12.5px] uppercase tracking-wider text-slate-400">{l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function AdmissionsPage() {
  const { go } = useSite();
  return (
    <>
      <section className="bg-[#F1F4F9] py-16">
        <div className={`${W} grid items-center gap-12 lg:grid-cols-2`}>
          <div>
            <div className="text-[14px] font-bold uppercase tracking-[0.12em] text-[#E58F1E]">Join a community of curious learners and builders.</div>
            <h1 className={`${H} mt-3 text-[36px] font-bold leading-tight text-[#0F172A] sm:text-[42px] xl:whitespace-nowrap`}>Admissions Open for 2026-27</h1>
            <p className="mt-6 max-w-[520px] text-[17.5px] leading-[1.65] text-slate-600">Enrollment is open for all grades from Preschool to High School. Follow our simple, structured process to join our next academic cohort.</p>
            <button onClick={() => go("admissions", "enquiry")} className="mt-8 h-[50px] rounded-lg px-7 text-[16px] font-semibold text-white shadow-[0_8px_20px_rgba(20,35,95,0.28)]" style={{ background: "#1B2A72" }}>Enquire Online</button>
          </div>
          <img src="/site/library.jpg" alt="Library" className="h-[300px] w-full rounded-2xl object-cover shadow-[0_18px_40px_rgba(15,23,42,0.18)] sm:h-[400px]" />
        </div>
      </section>
      <section id="enquiry" className="scroll-mt-20 py-20">
        <div className={W}>
          <div className="text-center"><Pill tone="blue"><Sparkles className="h-4 w-4" />Admissions open 2026-27</Pill></div>
          <h2 className={`${H} mt-5 text-center text-[34px] font-bold text-[#0F172A] sm:text-[40px]`}>Online Admission Enquiry</h2>
          <p className="mx-auto mt-3 max-w-[600px] text-center text-[16.5px] text-slate-500">Share a few details and our admissions office will contact you within 48 hours (school working days).</p>
          <div className="mx-auto mt-10 grid max-w-[1000px] gap-6 lg:grid-cols-[1fr_1.5fr]">
            <div className="rounded-2xl p-7 text-white" style={{ background: "linear-gradient(160deg,#14235F,#1E3A8A)" }}>
              <div className={`${H} text-[20px] font-semibold`}>How admission works</div>
              <ol className="mt-5 space-y-4">
                {[["Enquire online", "Send this form — it reaches the admissions desk instantly."], ["Campus visit & interaction", "Meet our team, tour the campus and ask your questions."], ["Application & documents", "Complete the application and share the required documents."], ["Confirmation", "Pay the admission fee and receive your child's admission number."]].map(([t, d], i) => (
                  <li key={t} className="flex gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/15 text-[13px] font-bold">{i + 1}</span>
                    <span><span className="block text-[15px] font-semibold">{t}</span><span className="block text-[13.5px] text-blue-100/80">{d}</span></span>
                  </li>
                ))}
              </ol>
            </div>
            <EnquiryForm />
          </div>
        </div>
      </section>
    </>
  );
}

const inputCls = "h-11 w-full rounded-xl border border-slate-200 bg-[#F5F8FE] px-3.5 text-[14.5px] text-[#0F172A] outline-none transition focus:border-[#3B5BDB] focus:bg-white focus:ring-2 focus:ring-[#3B5BDB]/15";

function EnquiryForm() {
  const { site } = useSite();
  const form = site.form;
  const [vals, setVals] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  if (!form) return <div className="grid place-items-center rounded-2xl border border-slate-200 p-10 text-[14px] text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const r = await fetch(`/api/public/forms/${form.slug}/submit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...vals, _source_page: "admissions" }) });
      const b = await r.json();
      if (b?.ok) { setMsg({ ok: true, text: `${b.message} Reference: ${b.reference}.` }); setVals({}); } else setMsg({ ok: false, text: b?.error || "Could not send — please try again." });
    } catch { setMsg({ ok: false, text: "Could not reach the school — please check your connection." }); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-7 shadow-[0_12px_32px_rgba(15,23,42,0.06)]">
      <div className="grid gap-4 sm:grid-cols-2">
        {form.fields.map((f: any) => {
          const set = (v: string) => setVals((s) => ({ ...s, [f.field_key]: v }));
          const wide = f.field_type === "long_text";
          return (
            <label key={f.field_key} className={wide ? "sm:col-span-2" : ""}>
              <span className="mb-1.5 block text-[13.5px] font-semibold text-[#0F172A]">{f.label}{f.required ? <span className="text-red-500"> *</span> : null}</span>
              {f.field_type === "select" ? (
                <select required={!!f.required} value={vals[f.field_key] || ""} onChange={(e) => set(e.target.value)} className={inputCls}>
                  <option value="">Select…</option>
                  {String(f.options || "").split(",").map((o: string) => o.trim()).filter(Boolean).map((o: string) => <option key={o}>{o}</option>)}
                </select>
              ) : f.field_type === "long_text" ? (
                <textarea rows={3} required={!!f.required} placeholder={f.placeholder || ""} value={vals[f.field_key] || ""} onChange={(e) => set(e.target.value)} className={`${inputCls} h-auto py-2.5`} />
              ) : (
                <input required={!!f.required} placeholder={f.placeholder || ""} value={vals[f.field_key] || ""} onChange={(e) => set(e.target.value)}
                  type={f.field_type === "email" ? "email" : f.field_type === "date" ? "date" : f.field_type === "phone" ? "tel" : "text"} className={inputCls} />
              )}
            </label>
          );
        })}
      </div>
      <input tabIndex={-1} autoComplete="off" name="website" className="hidden" aria-hidden />
      {msg && <div role="status" className={`mt-4 flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-[13.5px] ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}{msg.text}</div>}
      <button disabled={busy} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[15.5px] font-semibold text-white shadow-[0_8px_20px_rgba(20,35,95,0.25)] disabled:opacity-60" style={{ background: "#1B2A72" }}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Submit Enquiry <ArrowRight className="h-4 w-4" />
      </button>
    </form>
  );
}

function ContactPage() {
  const { site } = useSite();
  const rows = [
    { icon: MapPin, t: "Office Address", v: site.address, href: `https://maps.google.com/?q=${encodeURIComponent(site.address)}` },
    { icon: Phone, t: "Phone Contacts", v: site.phone, href: `tel:${site.phone.replace(/\s/g, "")}` },
    { icon: Mail, t: "Email Enquiries", v: site.email, href: `mailto:${site.email}` },
  ];
  return (
    <>
      <section className="py-16">
        <div className={`${W} grid items-center gap-12 lg:grid-cols-2`}>
          <div>
            <h1 className={`${H} text-[36px] font-bold text-[#0F172A] sm:text-[38px]`}>Reach Us Today</h1>
            <ul className="mt-8 space-y-6">
              {rows.map((r) => (
                <li key={r.t} className="flex items-center gap-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white" style={{ background: "#1B2A72" }}><r.icon className="h-[18px] w-[18px]" /></span>
                  <span>
                    <span className={`${H} block text-[16px] font-semibold text-[#0F172A]`}>{r.t}</span>
                    <a href={r.href} target={r.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="text-[15px] text-slate-600 hover:text-[#1E3A8A]">{r.v}</a>
                  </span>
                </li>
              ))}
              {site.hours && <li className="pl-14 text-[14px] text-slate-500">{site.hours}</li>}
            </ul>
          </div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 shadow-[0_14px_36px_rgba(15,23,42,0.10)]">
            <iframe title="School location map" className="h-[360px] w-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade"
              src={`https://maps.google.com/maps?q=${encodeURIComponent(site.address)}&z=15&output=embed`} />
            <a href={`https://maps.google.com/?q=${encodeURIComponent(site.address)}`} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 border-t border-slate-100 bg-white py-2.5 text-[13.5px] font-semibold text-[#1E3A8A]"><ExternalLink className="h-3.5 w-3.5" />Open in Maps</a>
          </div>
        </div>
      </section>
      <div className="h-14 bg-[#F1F4F9]" />
    </>
  );
}

const GALLERY = [
  { img: "/site/news-library.jpg", cat: "Campus", title: "Main Campus Building" },
  { img: "/site/library.jpg", cat: "Classroom", title: "Science Laboratory" },
  { img: "/site/classroom.jpg", cat: "Events", title: "Annual Exhibition" },
  { img: "/site/auditorium.jpg", cat: "Campus", title: "Library and Study Area" },
  { img: "/site/sports.jpg", cat: "Events", title: "Annual Sports Day" },
];

function GalleryPage() {
  const [cat, setCat] = React.useState("All");
  const items = GALLERY.filter((g) => cat === "All" || g.cat === cat);
  return (
    <section className="py-16">
      <div className={W}>
        <h1 className={`${H} text-center text-[36px] font-bold text-[#0F172A] sm:text-[38px]`}>Campus Gallery</h1>
        <p className="mt-4 text-center text-[17px] text-slate-500">Take a visual walkthrough of our academy facilities and infrastructure</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          {["All", "Campus", "Classroom", "Events"].map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`h-[32px] rounded-full border px-5 text-[13.5px] font-medium transition ${cat === c ? "border-[#1B2A72] bg-[#1B2A72] text-white" : "border-slate-300 bg-white text-slate-700 hover:border-[#1B2A72]"}`}>{c}</button>
          ))}
        </div>
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((g) => (
            <div key={g.title} className="overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:shadow-[0_12px_30px_rgba(15,23,42,0.08)]">
              <img src={g.img} alt={g.title} className="h-[200px] w-full object-cover" />
              <div className="px-4 pb-5 pt-6">
                <div className="text-[12.5px] font-bold uppercase tracking-[0.04em] text-[#E58F1E]">{g.cat}</div>
                <div className="mt-2 text-[15.5px] font-medium text-[#1E293B]">{g.title}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const NEWS_IMG = ["/site/sports.jpg", "/site/news-library.jpg", "/site/auditorium.jpg", "/site/classroom.jpg", "/site/library.jpg"];
const ddmmyyyy = (d: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ""); return m ? `${m[3]}/${m[2]}/${m[1]}` : d; };
const newsImg = (n: { title: string }, i: number) => /sport|athlet|race|match/i.test(n.title) ? "/site/sports.jpg" : /annual day|exhibit|fest|concert|assembly/i.test(n.title) ? "/site/auditorium.jpg" : /library|book|read/i.test(n.title) ? "/site/news-library.jpg" : /parent|teacher|class|exam/i.test(n.title) ? "/site/classroom.jpg" : NEWS_IMG[i % NEWS_IMG.length];

function NewsCard({ n, i, compact }: { n: { title: string; text: string; date: string; tag: string }; i: number; compact?: boolean }) {
  const text = String(n.text || "");
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:shadow-[0_14px_32px_rgba(15,23,42,0.08)]">
      <img src={newsImg(n, i)} alt="" className={`${compact ? "h-[170px]" : "h-[180px]"} w-full object-cover`} />
      <div className="px-6 pb-7 pt-6">
        <div className="flex items-center gap-4 text-[13.5px]">
          <span className="font-semibold text-[#0F172A]">{n.tag === "All" || !n.tag ? "General" : n.tag}</span>
          <span className="flex items-center gap-1.5 text-slate-500"><CalendarDays className="h-3.5 w-3.5" />{ddmmyyyy(n.date)}</span>
        </div>
        <h3 className={`${H} mt-4 text-[19px] font-semibold leading-snug text-[#0F172A]`}>{n.title}</h3>
        <p className="mt-2.5 text-[15.5px] leading-[1.55] text-slate-600">{text.length > 110 ? `${text.slice(0, 108)}…` : text}</p>
      </div>
    </article>
  );
}

function NewsPage() {
  const { site } = useSite();
  return (
    <section className="py-16">
      <div className={W}>
        <h1 className={`${H} text-center text-[36px] font-bold text-[#0F172A] sm:text-[38px]`}>News &amp; Announcements</h1>
        <p className="mt-4 text-center text-[17px] text-slate-500">Stay updated on academic timetables, achievements, and notices</p>
        {site.news.length === 0
          ? <div className="mt-12 rounded-2xl border border-dashed border-slate-300 p-12 text-center text-[15px] text-slate-500">No announcements yet — please check back soon.</div>
          : <div className="mt-10 grid gap-7 md:grid-cols-2">{site.news.map((n, i) => <NewsCard key={i} n={n} i={i} />)}</div>}
      </div>
    </section>
  );
}

/* ───────────────────────── portal login & parent registration ───────────────────────── */

function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { site } = useSite();
  return (
    <section className="relative overflow-hidden bg-[linear-gradient(135deg,#EEF2F9_0%,#F6F8FC_45%,#E9EEF8_100%)] py-10 md:py-20">
      <div className="pointer-events-none absolute -left-40 top-10 h-[420px] w-[420px] rounded-full bg-white/60 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 bottom-0 h-[360px] w-[360px] rounded-full bg-[#DDE5F6]/70 blur-3xl" />
      <div className="relative mx-auto w-full max-w-[918px] px-5">
        <div className="overflow-hidden rounded-[22px] border border-white bg-white shadow-[0_24px_60px_rgba(20,35,95,0.14)] md:grid md:grid-cols-[minmax(0,449fr)_minmax(0,429fr)]">
          <div className="relative flex flex-col justify-between bg-[radial-gradient(ellipse_at_top_left,#16255E,#14235F_45%,#1B2F7A)] p-6 md:p-9">
            <div>
              <span className="inline-flex items-center rounded-[10px] bg-white px-3 py-2 shadow-sm">
                <img src="/learnx-logo.png" alt="LearnX" className="h-[38px] w-auto" draggable={false} />
              </span>
              <div className="mt-5"><span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[13px] font-medium text-blue-50"><ShieldCheck className="h-3.5 w-3.5" />Unified Campus Portal</span></div>
              <h1 className={`${H} mt-4 text-[24px] font-bold leading-tight text-white md:text-[30px]`}>{site.name}</h1>
              <p className="mt-3 hidden text-[15px] leading-[1.55] text-blue-100/85 md:block">One secure sign-in for parents, students, teachers, and administrators — manage attendance, fees, academics, and reports in one place.</p>
            </div>
            {mode === "login" && <DemoAccounts />}
          </div>
          <div className="flex flex-col justify-center p-8 md:p-9"><div>{mode === "login" ? <LoginForm /> : <RegisterForm />}</div></div>
        </div>
      </div>
    </section>
  );
}

// Shared sign-in flow: waits for the API to warm up and retries only on gateway errors.
function useSignIn() {
  const setUser = useApp((s) => s.setUser);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const [error, setError] = React.useState("");
  const [retryAttempt, setRetryAttempt] = React.useState(0);
  const retryTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (retryTimer.current) clearTimeout(retryTimer.current); }, []);
  const signIn = async (em: string, pw: string, attempt = 0): Promise<void> => {
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    setBusy(true); setError("");
    setStatus(attempt === 0 ? "Connecting to LearnX…" : `Reconnecting to LearnX… (attempt ${attempt})`);
    try {
      await waitForApi();
      setStatus("Signing in…");
      const r = await api<{ token: string; user: any }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email: em.trim(), password: pw }) });
      localStorage.setItem("learnx_token", r.token);
      if (window.location.pathname !== "/") window.history.replaceState({}, "", "/");
      setUser(r.user);
      useApp.getState().navigate("dashboard");
    } catch (e: any) {
      const msg = e instanceof ApiError && e.gateway ? e.message : (e.message || "Sign-in failed. Please try again.");
      setError(msg); setStatus("");
      const warming = e instanceof ApiError && e.gateway && attempt < 5;
      setRetryAttempt(warming ? attempt + 1 : 0);
      if (warming) retryTimer.current = setTimeout(() => signIn(em, pw, attempt + 1), 6000);
    } finally { setBusy(false); }
  };
  // The sign-in form's fields live here so a demo button can fill them in.
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [picked, setPicked] = React.useState("");
  return { busy, status, error, retryAttempt, signIn, email, setEmail, password, setPassword, picked, setPicked };
}

const SignInCtx = React.createContext<ReturnType<typeof useSignIn> | null>(null);

function Notice({ status, error, retryAttempt }: { status: string; error: string; retryAttempt: number }) {
  return (
    <>
      {status && <div aria-live="polite" className="flex items-center gap-2 rounded-xl bg-[#E9EEFB] px-3.5 py-2.5 text-[13px] font-medium text-[#1E3A8A]"><Loader2 className="h-3.5 w-3.5 animate-spin" />{status}</div>}
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
        <div className="flex items-start gap-2"><AlertCircle className="mt-px h-4 w-4 shrink-0" />{error}</div>
        {retryAttempt > 0 && <div className="mt-1.5 flex items-center gap-2 border-t border-red-100 pt-1.5 text-[12px] text-red-600"><Loader2 className="h-3 w-3 animate-spin" />Retrying automatically (attempt {retryAttempt}) — services are warming up.</div>}
      </div>}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-[14px] font-semibold text-[#0F172A]">{label}</span>{children}</label>;
}
const authInput = "h-[46px] w-full rounded-xl border border-[#D6E2FB] bg-[#E8F0FE] px-4 text-[15px] text-[#0F172A] outline-none transition focus:border-[#3B5BDB] focus:ring-2 focus:ring-[#3B5BDB]/15";
const authBtn = "flex h-[46px] w-full items-center justify-center gap-2 rounded-xl text-[15.5px] font-semibold text-white shadow-[0_10px_22px_rgba(20,35,95,0.28)] transition hover:brightness-110 disabled:opacity-60";

function LoginForm() {
  const { go } = useSite();
  const s = React.useContext(SignInCtx)!;
  const { email, setEmail, password, setPassword, picked, setPicked } = s;
  const [show, setShow] = React.useState(false);
  const visible = show || (!!picked && picked === email); // a picked demo account shows its password
  const [forgot, setForgot] = React.useState(false);
  if (forgot) return <ForgotPanel onBack={() => setForgot(false)} />;
  return (
    <>
      <h2 className={`${H} text-[25px] font-bold text-[#1A2B6B]`}>Welcome back</h2>
      <p className="mt-1 text-[15px] text-slate-500">Sign in with your school email or student code</p>
      <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); s.signIn(email, password); }}>
        <Field label="Email or Student Code">
          <input value={email} onChange={(e) => { setEmail(e.target.value); setPicked(""); }} required autoComplete="username" placeholder="you@school.edu.in" className={authInput} />
        </Field>
        <Field label="Password">
          <span className="relative block">
            <input type={visible ? "text" : "password"} value={password} onChange={(e) => { setPassword(e.target.value); setPicked(""); }} required autoComplete="current-password" placeholder="Your password" className={`${authInput} pr-11`} />
            <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => { if (visible) { setShow(false); setPicked(""); } else setShow(true); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">{visible ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}</button>
          </span>
        </Field>
        <Notice status={s.status} error={s.error} retryAttempt={s.retryAttempt} />
        <button type="submit" disabled={s.busy} className={`${authBtn} !mt-5`} style={{ background: "#1A2A75" }}>{s.busy ? "Please wait…" : <>Sign In <ArrowRight className="h-4 w-4" /></>}</button>
      </form>
      <div className="mt-6 flex items-center justify-center gap-3 border-t border-slate-100 pt-4 text-[14.5px] font-semibold text-[#1A2B6B]">
        <button onClick={() => setForgot(true)} className="hover:underline">Forgot password</button>
        <span className="text-slate-300">·</span>
        <button onClick={() => go("register")} className="hover:underline">Register as parent</button>
      </div>
    </>
  );
}

function ForgotPanel({ onBack }: { onBack: () => void }) {
  const { site } = useSite();
  return (
    <>
      <h2 className={`${H} text-[25px] font-bold text-[#1A2B6B]`}>Reset your password</h2>
      <p className="mt-1 text-[15px] text-slate-500">For your security, passwords are reset by the school.</p>
      <ul className="mt-6 space-y-3 text-[14.5px] text-slate-600">
        <li className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#E9EEFB] text-[12px] font-bold text-[#1E3A8A]">1</span>Contact the school office or your class teacher with your registered email or student code.</li>
        <li className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#E9EEFB] text-[12px] font-bold text-[#1E3A8A]">2</span>The office verifies your identity and issues a new temporary password.</li>
        <li className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#E9EEFB] text-[12px] font-bold text-[#1E3A8A]">3</span>Sign in and change it from My Profile.</li>
      </ul>
      <div className="mt-5 space-y-1.5 rounded-xl bg-[#F5F8FE] p-4 text-[14px] text-slate-700">
        <div className="flex items-center gap-2"><Phone className="h-4 w-4 text-[#1E3A8A]" />{site.phone}</div>
        <div className="flex items-center gap-2"><Mail className="h-4 w-4 text-[#1E3A8A]" />{site.email}</div>
      </div>
      <button onClick={onBack} className={`${authBtn} mt-6`} style={{ background: "#1A2A75" }}>Back to sign in</button>
    </>
  );
}

function L({ t, children }: { t: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-[#0F172A]">{t}</span>{children}</label>;
}

function RegisterForm() {
  const { go } = useSite();
  const [v, setV] = React.useState({ name: "", phone: "", email: "", admission_no: "", dob: "", password: "", confirm: "" });
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    if (v.password !== v.confirm) { setMsg({ ok: false, text: "The two passwords do not match." }); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/public/parent-register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(v) });
      const b = await r.json();
      setMsg(b?.ok ? { ok: true, text: b.message } : { ok: false, text: b?.error || "Registration failed — please try again." });
    } catch { setMsg({ ok: false, text: "Could not reach the school — please check your connection." }); } finally { setBusy(false); }
  };
  if (msg?.ok) return (
    <div className="flex h-full flex-col justify-center">
      <CheckCircle2 className="h-10 w-10 text-emerald-600" />
      <h2 className={`${H} mt-4 text-[25px] font-bold text-[#1A2B6B]`}>Account created</h2>
      <p className="mt-2 text-[15px] text-slate-600">{msg.text}</p>
      <button onClick={() => go("login")} className={`${authBtn} mt-6`} style={{ background: "#1A2A75" }}>Go to sign in <ArrowRight className="h-4 w-4" /></button>
    </div>
  );
  const sm = "h-[42px] w-full rounded-xl border border-[#D6E2FB] bg-[#F3F7FE] px-3.5 text-[14.5px] text-[#0F172A] outline-none focus:border-[#3B5BDB] focus:ring-2 focus:ring-[#3B5BDB]/15";
  return (
    <>
      <h2 className={`${H} text-[25px] font-bold text-[#1A2B6B]`}>Register as parent</h2>
      <p className="mt-1 text-[14.5px] text-slate-500">Use the email you gave the school at admission.</p>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <L t="Your full name"><input required value={v.name} onChange={set("name")} className={sm} /></L>
        <div className="grid gap-3 sm:grid-cols-2">
          <L t="Email address"><input required type="email" value={v.email} onChange={set("email")} className={sm} /></L>
          <L t="Mobile number"><input type="tel" value={v.phone} onChange={set("phone")} className={sm} /></L>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <L t="Child's admission no."><input required placeholder="As on the ID card" value={v.admission_no} onChange={set("admission_no")} className={sm} /></L>
          <L t="Child's date of birth"><input required type="date" value={v.dob} onChange={set("dob")} className={sm} /></L>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <L t="Password"><input required type="password" minLength={8} value={v.password} onChange={set("password")} className={sm} /></L>
          <L t="Confirm password"><input required type="password" minLength={8} value={v.confirm} onChange={set("confirm")} className={sm} /></L>
        </div>
        {msg && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700"><AlertCircle className="mt-px h-4 w-4 shrink-0" />{msg.text}</div>}
        <button disabled={busy} className={`${authBtn} !mt-4`} style={{ background: "#1A2A75" }}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Create account <ArrowRight className="h-4 w-4" /></button>
      </form>
      <div className="mt-5 border-t border-slate-100 pt-4 text-center text-[14px] text-slate-500">Already registered? <button onClick={() => go("login")} className="font-semibold text-[#1A2B6B] hover:underline">Sign in</button></div>
    </>
  );
}

// Demo accounts sit in the card's navy panel: one plain button per role. A click fills the
// email and password boxes on the right; the visitor then presses Sign In.
function DemoAccounts() {
  const s = React.useContext(SignInCtx)!;
  const pick = (d: (typeof DEMO)[number]) => {
    s.setEmail(d.email); s.setPassword(d.password); s.setPicked(d.email);
    requestAnimationFrame(() => (document.querySelector('button[type="submit"]') as HTMLButtonElement | null)?.focus());
  };
  return (
    <div className="mt-7">
      <div className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-blue-100/80">Demo accounts — click to sign in</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {DEMO.map((d) => {
          const on = s.picked === d.email;
          return (
            <button key={d.email} type="button" disabled={s.busy} onClick={() => pick(d)} aria-pressed={on} data-demo={d.label}
              className={`rounded-lg border px-3 py-2.5 text-left text-[13px] font-semibold transition disabled:opacity-50 ${on ? "border-white bg-white text-[#14235F] shadow-md" : "border-white/20 bg-white/[0.08] text-white hover:border-white/40 hover:bg-white/[0.15]"}`}>
              {d.label.replace(" · ", " ")}
            </button>
          );
        })}
      </div>
      <div className="mt-3 text-[12px] text-blue-100/70">Pick a role — its email and password appear in the form. Then press Sign In.</div>
    </div>
  );
}

// The sign-in state lives above both the card and the demo list so either can sign in.
export function SignInProvider({ children }: { children: React.ReactNode }) {
  const s = useSignIn();
  return <SignInCtx.Provider value={s}>{children}</SignInCtx.Provider>;
}
