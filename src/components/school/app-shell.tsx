"use client";
// LearnX app shell — fixed left nav, slim header (search / clock / campus / bell / profile), pill Back button above the module header.
import * as React from "react";
import { useApp, moduleLabel } from "@/lib/school/store";
import { canModule, canView } from "@/lib/school/roles";
import { cn } from "@/lib/utils";
import { Zeno, useZeno } from "@/components/school/zeno/zeno";
import { api } from "@/lib/school/api";
import { applyRegional, useRegional, t as tr, DLOC, TZ, CUR_CODE } from "@/lib/school/locale";
import { IdleTimeoutWatcher } from "@/components/school/shell/bnr-shell-upgrades";
import { ShellBackContext } from "@/components/school/shared";
import { LayoutGrid, UserPlus, BookOpen, MonitorPlay, GraduationCap, Users, School, MessageSquare, Bot, BarChart3, Shield, Settings, LogOut, Bell, ChevronDown, Building2, Search, Menu, X, ArrowLeft, Loader2, ChevronLeft, ChevronRight, Landmark, Zap, NotebookPen, Check, ClipboardCheck, UserRound, LifeBuoy, HelpCircle, CalendarDays, CalendarCheck, Award, Wallet, Library, Bus, Trophy } from "lucide-react";
import { CurrencyIcon } from "@/components/school/currency-icon";

const NAV = [
  { key: "dashboard", label: "Dashboard", icon: LayoutGrid },
  { key: "admissions", label: "Admissions", icon: UserPlus },
  { key: "academics", label: "Academics", icon: BookOpen },
  // Student portal (student accounts only — roles.ts decides who sees them)
  { key: "mytimetable", label: "My Timetable", icon: CalendarDays },
  { key: "myhomework", label: "Homework", icon: NotebookPen },
  { key: "myattendance", label: "Attendance", icon: CalendarCheck },
  { key: "myresults", label: "Exams & Results", icon: Award },
  { key: "lms", label: "LMS", icon: MonitorPlay },
  { key: "students", label: "Students", icon: GraduationCap },
  { key: "staff", label: "Staff", icon: Users },
  { key: "finance", label: "Finance", icon: CurrencyIcon },
  { key: "operations", label: "Operations", icon: School },
  { key: "myfees", label: "Fees", icon: Wallet },
  { key: "mylibrary", label: "Library", icon: Library },
  { key: "mytransport", label: "Transport", icon: Bus },
  { key: "myactivities", label: "Clubs & Events", icon: Trophy },
  { key: "communication", label: "Communication", icon: MessageSquare },
  { key: "ai", label: "AI Center", icon: Bot },
  { key: "reports", label: "Reports", icon: BarChart3 },
  { key: "administration", label: "Administration", icon: Shield },
  // The former "Control Tower & Suite" row is gone: its workspaces now live inside
  // Administration, Finance and Operations (see SUITE_HOME in lib/school/store).
  // Settings is a regular module row (user request) — placed below Administration.
  { key: "settings", label: "Settings", icon: Settings },
  { key: "myprofile", label: "My Profile", icon: UserRound },
];

export function LearnXLogo({ light = false, height = 30 }: { light?: boolean; height?: number }) {
  // The exact supplied brand asset ("learn x fnl.png") is used verbatim — never
  // redrawn — so the application always matches the approved logo 1:1.
  const img = (
    <img src="/learnx-logo.png" alt="LearnX" width={Math.round(height * (960 / 241))} height={height}
      className="w-auto select-none" style={{ height }} draggable={false} />
  );
  if (light) {
    // Dark surfaces (login panel): keep the untouched logo readable on a white chip.
    return <span className="inline-flex items-center rounded-full bg-white px-3.5 py-2 shadow-sm">{img}</span>;
  }
  return img;
}

/* Nav row — attached sidebar design (Screenshot 2026-10-28 10.39 = user's attached dashboard screenshot),
   pixel-measured @2x on 2026-11-01: row pill 50px (py-[2px] + 44px h-11 tile + 2px item border),
   row pitch 53px (50px pill + 3px gap), 17px icon in 46px glass tile, 15px medium label #4A5466;
   active = flat periwinkle #E8EAF6 fill, 4×30px deep-blue #273FA8 accent bar (inset 8px),
   glass tile, deep-blue icon/text semibold. Hover = frosted glass pill (globals.css). */
function NavRow({ item, active, collapsed, onClick }: { item: { key: string; label: string; icon: any }; active: boolean; collapsed: boolean; onClick: () => void }) {
  const Icon = item.icon; const label = tr(item.label);
  return (
    <button onClick={onClick} title={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined} aria-label={label}
      className={cn("lx-nav-item relative mb-1 flex w-full items-center rounded-xl",
        collapsed ? "justify-center p-2" : "gap-3 px-3 py-2",
        active && "lx-nav-item-active")}>
      {active && <span aria-hidden className="absolute -left-px top-1/2 h-[36px] w-[3px] -translate-y-1/2 rounded-r-full bg-[#1B2F8A]" />}
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]",
        active ? "lx-nav-tile-active text-[#1E2A78]" : "lx-nav-tile text-[#334155]")}>
        <Icon className="h-4 w-4" strokeWidth={active ? 2.1 : 1.8} />
      </span>
      {!collapsed && (
        <span className={cn("lx-nav-label truncate text-[13.5px]", active ? "font-semibold text-[#1E2A78]" : "font-medium text-[#3A4651]")}>
          {label}
        </span>
      )}
    </button>
  );
}

function Sidebar({ onLogout }: { onLogout: () => void }) {
  const { route, navigate, sidebarOpen, setSidebarOpen, sidebarCollapsed, toggleSidebarCollapsed, user } = useApp();
  const active = route.module;
  const collapsed = sidebarCollapsed;
  const nav = NAV.filter(i => canModule(user?.role, i.key)); useRegional(s => s.version);
  return (
    <>
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-lx-navy/40 backdrop-blur-[1px] lg:hidden" onClick={() => setSidebarOpen(false)} aria-hidden />}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#E2E7EE] bg-white transition-all duration-200 lg:translate-x-0",
        collapsed ? "w-[76px]" : "w-[264px]",
        sidebarOpen ? "translate-x-0" : "-translate-x-full")} aria-label="Main navigation">
        <div className={cn("flex h-[60px] shrink-0 items-center border-b border-[#E2E7EE]", collapsed ? "flex-col justify-center gap-1 px-2 py-2" : "justify-between px-4")}>
          {collapsed ? (
            // Collapsed rail: the X mark from the logo, exactly as supplied.
            <img src="/learnx-x.png" alt="LearnX" width={30} height={30} className="h-[30px] w-[30px] select-none" draggable={false} />
          ) : (
            <LearnXLogo height={30} />
          )}
          <div className={cn("flex items-center", collapsed && "justify-center")}>
            {!collapsed && <button className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-lx-navy lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X className="h-4 w-4" /></button>}
            {/* Collapse toggle — bare chevron at the sidebar top, as in the attached design */}
            <button onClick={toggleSidebarCollapsed} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-lx-navy lg:block">
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {/* Nav scroll area: no visible scrollbar (user request — the messy bar is gone);
            the list still scrolls when the viewport is short. */}
        <nav className="lx-scroll-hide flex-1 overflow-y-auto px-[18px] pb-3 pt-6" role="list">
          {nav.map(item => (
            <NavRow key={item.key} item={item} active={active === item.key} collapsed={collapsed}
              onClick={() => navigate(item.key)} />
          ))}
        </nav>
        <div className={cn("shrink-0 border-t border-[#E2E7EE] p-3", collapsed ? "flex flex-col items-center gap-1" : "space-y-0")}>
          {/* Logout — bare icon + label, no icon tile (attached design) */}
          <button onClick={onLogout} title={collapsed ? "Logout" : undefined} aria-label="Logout"
            className={cn("flex w-full items-center rounded-[9px] text-[#4A5466] transition-colors hover:bg-slate-50 hover:text-[#1E293B]",
              collapsed ? "justify-center p-2" : "gap-2.5 px-2 py-2")}>
            <LogOut className="h-[17px] w-[17px] shrink-0" strokeWidth={1.9} />
            {!collapsed && <span className="text-[13.5px] font-medium">{tr("Logout")}</span>}
          </button>
        </div>
      </aside>
    </>
  );
}

const CAMPUSES = ["All HQ", "Main Campus", "Primary Wing", "Senior Wing"];
const QUICK_ACTIONS: { label: string; icon: any; module: string; view?: string; params?: any }[] = [
  { label: "New enquiry", icon: UserPlus, module: "admissions", view: "pipeline", params: { tab: "enquiries" } },
  { label: "Add student", icon: GraduationCap, module: "students", view: "directory" },
  { label: "Collect fee", icon: CurrencyIcon, module: "finance", view: "fee", params: { tab: "collect" } },
  { label: "Mark attendance", icon: ClipboardCheck, module: "academics", view: "class-attendance" },
  { label: "Post announcement", icon: MessageSquare, module: "communication" },
  { label: "New lesson plan", icon: BookOpen, module: "academics", view: "lesson-plan" },
];
function roleSubtitle(user: any) {
  if (!user) return "";
  if (user.role === "School Admin") return "School Super Admin";
  return user.name && user.name !== user.role ? user.name : "Silver Oak High School";
}
function Avatar({ user, size }: { user: any; size: number }) {
  return (
    <span className="relative flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5B5470] via-[#7A6560] to-[#C9822E] font-semibold text-white" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
      {(user?.role || user?.name || "?").charAt(0)}
      <span aria-hidden className="absolute bottom-0 right-0 h-[9px] w-[9px] rounded-full bg-[#22C55E] ring-2 ring-white" />
    </span>
  );
}

function Header({ onLogout }: { onLogout?: () => void }) {
  const { user, campus, setCampus, navigate, sidebarOpen, setSidebarOpen } = useApp();
  useRegional(s => s.version);
  const [campusOpen, setCampusOpen] = React.useState(false);
  const [quickOpen, setQuickOpen] = React.useState(false);
  const [now, setNow] = React.useState<Date | null>(null);
  const [notif, setNotif] = React.useState<{ notifications: any[]; unread: number } | null>(null);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [uni, setUni] = React.useState<any>(null);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [typeFilter, setTypeFilter] = React.useState("All"); // B02: type pills (All / Students / Finance / Academics / Pages / Actions)
  const [activeIdx, setActiveIdx] = React.useState(-1);
  const [recent, setRecent] = React.useState<string[]>([]);

  React.useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  React.useEffect(() => {
    api<{ notifications: any[]; unread: number }>("/api/notifications").then(setNotif).catch(() => {});
  }, []);
  const refreshNotif = () => {
    api<{ notifications: any[]; unread: number }>("/api/notifications").then(setNotif).catch(() => {});
  };
  React.useEffect(() => {
    try { setRecent(JSON.parse(localStorage.getItem("lx_recent_searches") || "[]").slice(0, 6)); } catch { }
  }, []);
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); document.getElementById("lx-global-search")?.focus(); setSearchOpen(true); }
      if (e.key === "Escape") { setSearchOpen(false); setNotifOpen(false); setProfileOpen(false); setCampusOpen(false); setQuickOpen(false); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  React.useEffect(() => {
    if (query.trim().length < 2) { setUni(null); return; }
    // B02: one permission-trimmed query — records, pages and actions (W12 quick
    // collect is the "collect <adm no>" action the backend resolves server-side).
    const t = setTimeout(() =>
      api<any>(`/api/v1/search?q=${encodeURIComponent(query.trim())}`).then(r => { setUni(r); setActiveIdx(-1); }).catch(() => setUni(null)), 220);
    return () => clearTimeout(t);
  }, [query]);

  /* B02 — grouped, keyboard-first results with type pills */
  const PILL_DEFS = ["All", "People", "Finance", "Academics", "Pages", "Actions"];
  const GROUP_LABEL: Record<string, string> = { people: "People", finance: "Finance", academics: "Academics", operations: "Operations", pages: "Pages", actions: "Actions" };
  const visibleGroups = React.useMemo(() => {
    const gs: { key: string; label: string; items: any[] }[] = [];
    for (const [key, items] of Object.entries(uni?.groups || {})) {
      const arr = ((items as any[]) || []).filter((it: any) => !it?.nav?.module || canView(user?.role, it.nav.module, it.nav.view));
      if (!arr.length) continue;
      if (typeFilter !== "All" && GROUP_LABEL[key] !== typeFilter) continue;
      gs.push({ key, label: GROUP_LABEL[key] || key, items: arr });
    }
    return gs;
  }, [uni, typeFilter]);
  const flatRows = React.useMemo(() => visibleGroups.flatMap(g => g.items.map(i => ({ ...i, group: g.label }))), [visibleGroups]);
  const saveRecent = (q: string) => {
    const next = [q, ...recent.filter(x => x !== q)].slice(0, 6);
    setRecent(next);
    try { localStorage.setItem("lx_recent_searches", JSON.stringify(next)); } catch { }
  };
  const openRow = (row: any) => {
    setSearchOpen(false);
    saveRecent(query.trim());
    setQuery("");
    const nav = row.nav || {};
    navigate(nav.module || "dashboard", nav.view || undefined, nav.params, row.title);
  };
  const quickCollectRow = (row: any) => {
    setSearchOpen(false); setQuery("");
    navigate("finance", "fee", { tab: "collect", holder_type: "student", holder_id: row.id }, `Collect fee — ${row.title}`);
  };
  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab" && searchOpen) { e.preventDefault(); setTypeFilter(p => PILL_DEFS[(PILL_DEFS.indexOf(p) + 1) % PILL_DEFS.length]); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx(i => Math.min(flatRows.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIdx(i => Math.max(0, i - 1)); }
    else if (e.key === "Enter" && activeIdx >= 0 && flatRows[activeIdx]) { e.preventDefault(); openRow(flatRows[activeIdx]); }
  };
  const questionMode = query.trim().startsWith("?");
  const greeting = now ? (now.getHours() < 12 ? "Good morning" : now.getHours() < 17 ? "Good afternoon" : "Good evening") : "";
  void greeting; // kept for future header use; the greeting lives on the dashboard hero (attached design)

  return (
    <header className="sticky top-0 z-20 flex h-[58px] items-center gap-2 border-b border-[#E2E7EE] bg-white px-3 sm:px-4" role="banner">
      <button className="rounded-lg p-2 text-lx-ink hover:bg-slate-100 lg:hidden" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
      <div className="relative hidden w-[360px] sm:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
        <input id="lx-global-search" value={query}
          onChange={e => { setQuery(e.target.value); setSearchOpen(true); }}
          onFocus={() => setSearchOpen(true)}
          onKeyDown={onSearchKey}
          placeholder="Search students, staff, modules..." aria-label="Universal search"
          className="h-8 w-full rounded-xl border border-[#DFE3EE] bg-white pl-9 pr-12 text-[13px] text-[#0F172A] placeholder:text-[#64748B] transition-colors hover:border-[#C9D0E2] focus:border-[#9AA6CF] focus:outline-none focus:ring-2 focus:ring-[#E3E7F6]" />
        <kbd aria-hidden className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-md border border-[#DFE3EE] bg-[#F1F3F8] px-1.5 py-px font-sans text-[10.5px] font-bold text-[#475569]">⌘K</kbd>
        {searchOpen && query.trim().length < 2 && recent.length > 0 && (
          <div className="absolute left-0 top-11 z-30 w-[380px] overflow-hidden rounded-xl border border-lx-border bg-white shadow-xl">
            <div className="border-b border-lx-border/60 bg-lx-soft/60 px-4 py-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Recent searches</div>
            {recent.map(q => (
              <button key={q} onClick={() => { setQuery(q); }} className="flex w-full items-center gap-2 px-4 py-2 text-left text-[13px] text-lx-navy hover:bg-lx-selected/60">
                <Search className="h-3.5 w-3.5 text-slate-300" />{q}
              </button>
            ))}
          </div>
        )}
        {searchOpen && questionMode && (
          <div className="absolute left-0 top-11 z-30 w-[460px] overflow-hidden rounded-xl border border-lx-border bg-white shadow-xl">
            <div className="border-b border-lx-border/60 bg-[#F6F6FE] px-4 py-1.5 text-[10.5px] font-bold uppercase tracking-wide text-lx-primary">Question mode — Ask the Ledger (R3)</div>
            <button onClick={() => { setSearchOpen(false); saveRecent(query.trim()); const qq = query.trim().slice(1).trim(); setQuery(""); navigate("finance", "fee", { tab: "ai", q: qq }, "Ask the Ledger"); }}
              className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px] text-lx-navy hover:bg-lx-selected/60">
              <Bot className="h-4 w-4 text-lx-primary" />Ask: “{query.trim().slice(1).trim() || "your finance question"}” — grounded in the report APIs, permission-checked
            </button>
          </div>
        )}
        {searchOpen && !questionMode && query.trim().length >= 2 && uni && (
          <div className="absolute left-0 top-11 z-30 w-[460px] overflow-hidden rounded-xl border border-lx-border bg-white shadow-xl">
            <div className="flex items-center gap-1 border-b border-lx-border/60 bg-lx-soft/60 px-2 py-1.5">
              {PILL_DEFS.map(p => (
                <button key={p} onClick={() => setTypeFilter(p)}
                  className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                    typeFilter === p ? "bg-lx-selected text-lx-primary" : "text-slate-500 hover:bg-slate-100")}>{p}</button>
              ))}
              <span className="ml-auto pr-1.5 text-[10px] text-slate-400">{uni.total} result{uni.total === 1 ? "" : "s"} · {uni.ms} ms{uni.note ? "" : ""}</span>
            </div>
            <div className="learnx-scroll max-h-[380px] overflow-y-auto">
              {visibleGroups.map(g => (
                <div key={g.key}>
                  <div className="border-b border-lx-border/60 bg-lx-soft/40 px-4 py-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">{g.label} ({g.items.length})</div>
                  {g.items.map((row, i) => {
                    const idx = flatRows.indexOf(row);
                    return (
                      <div key={`${g.key}-${row.type}-${row.id}-${i}`}
                        className={cn("flex cursor-pointer items-center justify-between gap-2 px-4 py-2", activeIdx === idx ? "bg-lx-selected/70" : "hover:bg-lx-selected/50")}
                        onClick={() => openRow(row)}
                        onMouseEnter={() => setActiveIdx(idx)}>
                        <span className="flex min-w-0 items-center gap-2">
                          {row.type === "student" ? <Users className="h-3.5 w-3.5 shrink-0 text-lx-primary" />
                            : row.kind === "finance" ? <CurrencyIcon className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            : row.kind === "actions" ? <Zap className="h-3.5 w-3.5 shrink-0 text-lx-primary" />
                            : row.kind === "pages" ? <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            : <BookOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-medium text-lx-navy">{row.title}
                              {row.status && <span className={cn("ml-1.5 rounded border px-1 py-px text-[9.5px] font-semibold",
                                row.status === "Cancelled" ? "border-red-200 bg-red-50 text-red-600" : row.status.startsWith("Revised") ? "border-amber-200 bg-amber-50 text-amber-700" : "border-emerald-200 bg-emerald-50 text-emerald-700")}>{row.status}</span>}
                            </span>
                            <span className="block truncate text-[11px] text-slate-400">{row.subtitle}</span>
                          </span>
                        </span>
                        {row.type === "student" && (
                          <button onClick={e => { e.stopPropagation(); quickCollectRow(row); }}
                            className="shrink-0 rounded-md border border-lx-primary/30 bg-lx-selected/60 px-1.5 py-0.5 text-[10.5px] font-bold uppercase text-lx-primary hover:bg-lx-selected">Collect ↵</button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
              {uni.total === 0 && (
                <div className="px-4 py-4 text-center">
                  <p className="text-[12.5px] text-slate-400">No matches for “{query.trim()}”{uni.detected?.utr ? " — 12-digit numbers are matched as UTRs, never as Aadhaar" : ""}.</p>
                  {uni.suggestions?.length > 0 && (
                    <p className="mt-1.5 text-[11.5px] text-slate-400">Try: {uni.suggestions.map((sg: string) => (
                      <button key={sg} className="mx-0.5 rounded-md bg-lx-soft px-1.5 py-0.5 font-semibold text-lx-primary hover:bg-lx-selected" onClick={() => setQuery(sg)}>{sg}</button>
                    ))}</p>
                  )}
                </div>
              )}
            </div>
            <div className="border-t border-lx-border/60 bg-lx-soft/40 px-4 py-1 text-[10px] text-slate-400">↑↓ navigate · ↵ open · Tab filter · ⌘K search · “?” asks the Ledger</div>
          </div>
        )}
        {searchOpen && !questionMode && query.trim().length >= 2 && !uni && (
          <div className="absolute left-0 top-11 z-30 w-[380px] rounded-xl border border-lx-border bg-white px-4 py-5 text-center text-[12.5px] text-slate-400 shadow-xl">Searching…</div>
        )}
      </div>
      <div className="ml-auto flex items-center gap-[7px]">
        {/* Date · time — bold date, muted time (original platform header) */}
        <div className="mr-1.5 hidden items-center gap-2.5 whitespace-nowrap text-[12.5px] md:flex">
          <span className="font-bold text-[#0F172A]">{now ? now.toLocaleDateString(DLOC(), { weekday: "short", month: "short", day: "numeric", timeZone: TZ() }) : "…"}</span>
          <span aria-hidden className="text-[#94A3B8]">·</span>
          <span className="font-medium text-[#475569]">{now ? now.toLocaleTimeString(DLOC(), { hour: "numeric", minute: "2-digit", timeZone: TZ() }) : ""}</span>
        </div>
        {/* Campus scope — "All HQ" */}
        <div className="relative hidden lg:block">
          <button onClick={() => { setCampusOpen(!campusOpen); setNotifOpen(false); setProfileOpen(false); setQuickOpen(false); }} aria-label="Campus scope" aria-expanded={campusOpen}
            className="flex h-[33px] w-[118px] items-center gap-[7px] rounded-xl border border-[#DFE3EE] bg-white pl-[6px] pr-2 text-[12px] font-bold text-[#0F172A] transition-colors hover:border-[#C9D0E2] hover:bg-[#F8F9FC]">
            <Building2 className="h-[15px] w-[15px] shrink-0 text-[#1E2A78]" strokeWidth={2} />
            <span className="truncate">{campus || "All HQ"}</span>
          </button>
          {campusOpen && (
            <div className="absolute right-0 top-10 z-30 w-52 overflow-hidden rounded-xl border border-lx-border bg-white py-1 shadow-xl">
              <div className="px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Campus</div>
              {CAMPUSES.map(c => (
                <button key={c} onClick={() => { setCampus(c); setCampusOpen(false); }}
                  className={cn("flex w-full items-center justify-between px-3.5 py-2 text-left text-[13.5px] hover:bg-[#F3F5FB]", (campus || "All HQ") === c ? "font-semibold text-[#1E2A78]" : "text-[#334155]")}>
                  {c}{(campus || "All HQ") === c && <Check className="h-4 w-4 text-[#1E2A78]" />}
                </button>
              ))}
            </div>
          )}
        </div>
        {/* Quick actions — notebook pen */}
        <div className="relative">
          <button onClick={() => { setQuickOpen(!quickOpen); setNotifOpen(false); setProfileOpen(false); setCampusOpen(false); }} aria-label="Quick actions" aria-expanded={quickOpen}
            className="flex h-[31px] w-[31px] items-center justify-center rounded-lg border border-[#A9B4DA] bg-gradient-to-b from-[#E4E9F7] to-[#D3DAF0] text-[#1E2A78] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] transition-colors hover:to-[#C9D2EE]">
            <NotebookPen className="h-[17px] w-[17px]" strokeWidth={1.9} />
          </button>
          {quickOpen && (
            <div className="absolute right-0 top-10 z-30 w-60 overflow-hidden rounded-xl border border-lx-border bg-white py-1 shadow-xl">
              <div className="px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">{tr("Quick actions")}</div>
              {QUICK_ACTIONS.filter(q => canView(user?.role, q.module, q.view)).map(q => (
                <button key={q.label} onClick={() => { setQuickOpen(false); navigate(q.module, q.view, q.params, q.label); }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13.5px] font-medium text-[#334155] hover:bg-[#F3F5FB]">
                  <q.icon className="h-4 w-4 text-[#64748B]" />{tr(q.label)}
                </button>
              ))}
            </div>
          )}
        </div>
        {/* Notification utility card */}
        <div className="relative">
          <button onClick={() => { setNotifOpen(!notifOpen); setProfileOpen(false); setCampusOpen(false); setQuickOpen(false); }} aria-label={`Notifications (${notif?.unread || 0} unread)`}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFE3EE] bg-gradient-to-b from-white to-[#F3F5F9] text-[#334155] shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-colors hover:border-[#C9D0E2]">
            <Bell className="h-[17px] w-[17px]" strokeWidth={1.9} />
            {notif && notif.unread > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9.5px] font-bold text-white ring-2 ring-white">{notif.unread > 9 ? "9+" : notif.unread}</span>}
          </button>
          {notifOpen && (
            <div className="absolute right-0 top-11 z-30 w-80 overflow-hidden rounded-xl border border-lx-border bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-lx-border px-4 py-2.5">
                <span className="text-[13px] font-semibold text-lx-navy">Notifications</span>
                {notif && notif.unread > 0 && (
                  <button onClick={async () => {
                    await Promise.allSettled(notif.notifications.filter((n: any) => !n.read).map((n: any) => api(`/api/notifications/${n.id}/read`, { method: "POST" }).catch(() => {})));
                    refreshNotif();
                  }} className="text-[11px] font-semibold text-lx-primary hover:underline">Mark all read</button>
                )}
              </div>
              <div className="lx-scroll max-h-80 overflow-y-auto">
                {(notif?.notifications || []).map(n => {
                  let payload: any = null;
                  try { payload = n.payload_json ? JSON.parse(n.payload_json) : null; } catch { }
                  // Deep-link target: explicit payload wins; otherwise derive a sensible
                  // destination from the notification kind so EVERY row is clickable.
                  const target = payload && payload.module
                    ? payload
                    : ({
                      "lesson-plan": { module: "academics", view: "lesson-plan" },
                      "events": { module: "communication", view: "events" },
                      "communication": { module: "communication", view: "ptm" },
                      "ptm": { module: "communication", view: "ptm" },
                      "academics": { module: "academics", view: "results" },
                      "finance": { module: "finance", view: "fee" },
                      "payroll": { module: "finance", view: "payroll" },
                      "students": { module: "students", view: "directory" },
                      "admissions": { module: "admissions", view: "pipeline" },
                      "attendance": { module: "reports", view: "attendance" },
                      "transport": { module: "operations", view: "transport" },
                      "hostel": { module: "operations", view: "hostel" },
                      "health": { module: "operations", view: "health" },
                      "hr": { module: "staff", view: "hrms" },
                    } as Record<string, any>)[n.kind] || { module: "dashboard" };
                  const openNotif = () => {
                    setNotifOpen(false);
                    useApp.getState().navigate(target.module, target.view, target.params, n.title.length > 30 ? n.title.slice(0, 30) + "…" : n.title);
                    if (!n.read) {
                      api(`/api/notifications/${n.id}/read`, { method: "POST" })
                        .then(() => refreshNotif())
                        .catch(() => refreshNotif());
                    }
                  };
                  return (
                    <button key={n.id} onClick={openNotif}
                      className={cn("block w-full border-b border-lx-border/50 px-4 py-2.5 text-left last:border-0 transition-colors hover:bg-lx-selected/50", !n.read && "bg-lx-selected/25")}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[12.5px] font-semibold text-lx-navy">{n.title}</span>
                        <span className="flex shrink-0 items-center gap-2">
                          {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-lx-primary" />}
                          <span className="text-[10.5px] font-semibold uppercase text-lx-primary">Open →</span>
                        </span>
                      </div>
                      <div className="text-[11.5px] text-lx-ink">{n.body}</div>
                    </button>
                  );
                })}
                {(!notif || notif.notifications.length === 0) && <div className="px-4 py-6 text-center text-[12px] text-slate-400">You're all caught up</div>}
              </div>
            </div>
          )}
        </div>
        <div className="relative">
          <button onClick={() => { setProfileOpen(!profileOpen); setNotifOpen(false); setCampusOpen(false); setQuickOpen(false); }} aria-expanded={profileOpen}
            className="ml-0.5 flex h-[41px] items-center gap-2.5 rounded-full border border-[#DFE3EE] bg-white py-1 pl-1 pr-2.5 transition-colors hover:border-[#C9D0E2] hover:bg-[#F8F9FC]" aria-label="Profile menu">
            <Avatar user={user} size={32} />
            <span className="hidden whitespace-nowrap text-left leading-[1.15] sm:block">
              <span className="block text-[13px] font-bold text-[#0F172A]">{user?.role || user?.name}</span>
              <span className="block text-[11px] font-semibold text-[#64748B]">{roleSubtitle(user)}</span>
            </span>
            <ChevronDown className={cn("-ml-0.5 hidden h-4 w-4 text-[#64748B] transition-transform sm:block", profileOpen && "rotate-180")} />
          </button>
          {profileOpen && (
            <div className="absolute right-0 top-[46px] z-30 w-[266px] overflow-hidden rounded-xl border border-lx-border bg-white shadow-xl">
              <div className="flex items-center gap-3 border-b border-lx-border px-3 py-3">
                <Avatar user={user} size={36} />
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-[14px] font-bold text-[#0F172A]">{user?.role || user?.name}</div>
                  <div className="truncate text-[13px] text-[#475569]">{user?.email}</div>
                  <div className="truncate text-[12px] font-semibold text-[#475569]">{roleSubtitle(user)}</div>
                </div>
              </div>
              <div className="py-1">
                <button onClick={() => { setProfileOpen(false); navigate("settings"); }} className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-[14px] font-semibold text-[#1E293B] hover:bg-[#F3F5FB]"><UserRound className="h-4 w-4 text-[#475569]" /> Account &amp; settings</button>
                <button onClick={() => { setProfileOpen(false); navigate("administration", "support", undefined, "Support — Ticketing System"); }} className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-[14px] font-semibold text-[#1E293B] hover:bg-[#F3F5FB]"><LifeBuoy className="h-4 w-4 text-[#475569]" /> Support tickets</button>
                <button onClick={() => { setProfileOpen(false); navigate("settings", "guides", undefined, "User Manual & Guides"); }} className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-[14px] font-semibold text-[#1E293B] hover:bg-[#F3F5FB]"><HelpCircle className="h-4 w-4 text-[#475569]" /> Help / user manual</button>
              </div>
              <div className="border-t border-lx-border py-1">
                <button onClick={() => { setProfileOpen(false); onLogout?.(); }} className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-[14px] font-semibold text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" /> Sign out</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/* Back pill — white capsule button above the module header (attached design):
   lavender chip with deep-blue arrow + bold "Back" + dot + parent label.
   LMS reports to Academics, exactly as in the attached reference. */
const DEFAULT_PARENTS: Record<string, { label: string; module: string }> = {
  lms: { label: "Academics", module: "academics" },
};
function BackButton({ compact = false }: { compact?: boolean }) {
  const { crumbs, route, navigate, back } = useApp();
  // The parent = nearest preceding crumb whose label differs from the current page
  // (module hubs push the module name twice: [Dashboard, Admissions, Admissions];
  //  the dashboard home pushes [Dashboard, Dashboard] — no distinct parent → no pill).
  const last = crumbs[crumbs.length - 1];
  let idx = crumbs.length - 2;
  while (idx >= 0 && crumbs[idx].label === last.label) idx--;
  let parent = idx >= 0 ? crumbs[idx] : null;
  if (!parent && route.module === "dashboard") return null;
  // Finance sections draw their own pill (workspace → section Overview → Finance home).
  if (route.module === "finance" && route.view && route.view !== "hub") return null;
  // Opened directly (reload, deep link): a sub-page goes back to its module hub, not to the Dashboard.
  if (!parent && route.view && route.view !== "hub") parent = { label: moduleLabel(route.module), module: route.module, view: "hub" } as any;
  // Attached design: LMS sits under Academics — its pill reads "Back · Academics".
  if (parent?.module === "dashboard" && DEFAULT_PARENTS[route.module]) {
    const def = DEFAULT_PARENTS[route.module];
    parent = { label: def.label, module: def.module };
  }
  const label = parent?.label || "Dashboard";
  const onBack = () => {
    if (parent) navigate(parent.module || "dashboard", parent.view, parent.params);
    else back();
  };
  return (
    <nav aria-label="Breadcrumb" className={compact ? "mb-2" : "mb-3.5"}>
      <button onClick={onBack} aria-label={`Back to ${label}`}
        className="inline-flex items-center gap-2 rounded-full border border-[#DCE1EC] bg-white py-[7px] pl-2 pr-4 shadow-[0_1px_3px_rgba(23,43,85,0.08)] transition-all hover:border-[#B9C8EA] hover:shadow-[0_3px_10px_rgba(23,43,85,0.12)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lx-primary">
        <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E7EAF4]">
          <ArrowLeft className="h-3 w-3 text-[#263FA8]" strokeWidth={2.2} />
        </span>
        <span className="text-[13px] font-bold text-[#0B1020]">Back</span>
        <span aria-hidden className="text-[13px] text-[#979BA6]">·</span>
        <span className="text-[13px] font-medium text-[#334155]">{label}</span>
      </button>
    </nav>
  );
}

export function AppShell({ onLogout, children }: { onLogout: () => void; children: React.ReactNode }) {
  const route = useApp(s => s.route);
  const collapsed = useApp(s => s.sidebarCollapsed);
  const wide = route.module === "ai" && route.view === "command-centre-e13";
  const regionalVersion = useRegional(s => s.version);
  const zenoOpen = useZeno(s => s.open);
  // School regional defaults (currency, timezone, language) — loaded once after sign-in; Settings re-applies on save.
  React.useEffect(() => { api<any>("/api/settings/regional").then(r => applyRegional(r.regional)).catch(() => {}); }, []);
  return (
    <div className="min-h-screen bg-lx-page">
      <Sidebar onLogout={onLogout} />
      {/* ZENO docks on the right and narrows the page (lg+); on phones it covers the screen */}
      <div className={cn("transition-all duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-[264px]", zenoOpen && "sm:pr-[420px]")}>
        <Header onLogout={onLogout} />
        {/* B03 + B05 (v3): idle-timeout watcher (60 s warning, drafts survive) + role-aware floating quick-create */}
        <IdleTimeoutWatcher />
        {/* The AI Command Centre takes the full width and height below the header. */}
        <main className={cn("mx-auto w-full", wide ? "px-3 pb-3 pt-2.5 sm:px-5" : "max-w-[1240px] px-3 py-4 sm:px-6 sm:py-[22px]")} id="lx-main">
          <BackButton compact={wide} />
          <React.Suspense fallback={<div className="flex items-center justify-center gap-2 py-20 text-lx-ink"><Loader2 className="h-5 w-5 animate-spin text-lx-primary" />Loading {moduleLabel(route.module)}…</div>}>
            <ShellBackContext.Provider value={true}><React.Fragment key={regionalVersion}>{children}</React.Fragment></ShellBackContext.Provider>
          </React.Suspense>
        </main>
      </div>
      <Zeno />
    </div>
  );
}
