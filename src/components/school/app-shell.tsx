"use client";
// LearnX app shell — fixed left nav, slim header (search / clock / campus / bell / profile), pill Back button above the module header.
import * as React from "react";
import { useApp, moduleLabel } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { api } from "@/lib/school/api";
import { useSuiteFlags } from "@/components/school/suite/kit";
import { IdleTimeoutWatcher, FloatingPlus } from "@/components/school/shell/bnr-shell-upgrades";
import { ShellBackContext } from "@/components/school/shared";
import {
  LayoutGrid, UserPlus, BookOpen, MonitorPlay, GraduationCap, Users, IndianRupee, School, MessageSquare,
  Bot, BarChart3, Shield, Settings, LogOut, Bell, Clock, ChevronDown, Building2, Search, Menu, X, ArrowLeft, Loader2,
  ChevronLeft, ChevronRight, PenLine, Landmark, CalendarRange, Zap,
} from "lucide-react";

const NAV = [
  { key: "dashboard", label: "Dashboard", icon: LayoutGrid },
  { key: "admissions", label: "Admissions", icon: UserPlus },
  { key: "academics", label: "Academics", icon: BookOpen },
  { key: "lms", label: "LMS", icon: MonitorPlay },
  { key: "students", label: "Students", icon: GraduationCap },
  { key: "staff", label: "Staff", icon: Users },
  { key: "finance", label: "Finance", icon: IndianRupee },
  { key: "operations", label: "Operations", icon: School },
  { key: "communication", label: "Communication", icon: MessageSquare },
  { key: "ai", label: "AI Center", icon: Bot },
  { key: "reports", label: "Reports", icon: BarChart3 },
  { key: "administration", label: "Administration", icon: Shield },
  // Control Tower & Suite (Volume 2 §4 + §12) — ONE merged module below
  // Administration (user request): the Super Admin Control Tower plus the
  // eleven companion modules behind the Suite hub, one click from each other.
  { key: "tower", label: "Control Tower & Suite", icon: Landmark },
  // Settings is a regular module row (user request) — placed below Administration.
  { key: "settings", label: "Settings", icon: Settings },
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
  const Icon = item.icon;
  return (
    <button onClick={onClick} title={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined} aria-label={item.label}
      className={cn("lx-nav-item relative mb-[3px] flex w-full items-center rounded-[10px]",
        collapsed ? "justify-center p-1.5" : "gap-3 px-3 py-[2px]",
        active && "lx-nav-item-active")}>
      {active && <span aria-hidden className="absolute left-0 top-1/2 h-[34px] w-[4px] -translate-y-1/2 rounded-full bg-[#273FA8] shadow-[1px_0_4px_rgba(39,64,168,0.35)]" />}
      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
        active ? "lx-nav-tile-active text-[#273FA8]" : "lx-nav-tile text-[#4A5466]")}>
        <Icon className="h-[17px] w-[17px]" strokeWidth={active ? 2.1 : 1.9} />
      </span>
      {!collapsed && (
        <span className={cn("truncate text-[13px]", active ? "font-semibold text-[#273FA8]" : "font-medium text-[#4A5466]")}>
          {item.label}
        </span>
      )}
    </button>
  );
}

function Sidebar({ onLogout }: { onLogout: () => void }) {
  const { route, navigate, sidebarOpen, setSidebarOpen, sidebarCollapsed, toggleSidebarCollapsed } = useApp();
  const { flags: suiteFlags } = useSuiteFlags(); // feature flags (Volume 2 master prompt)
  const active = route.module;
  const collapsed = sidebarCollapsed;
  // Flags off = the module is absent from the UI exactly as its API 404s (§20 / V15).
  // Merged module (user request): the single row stays while the tower OR any
  // companion module is on — with the tower flag off it opens the Suite hub.
  const COMPANION_FLAGS = ["fleet", "store", "assets", "donations", "events", "wallet", "compliance", "vault", "budget", "portals", "master_data"];
  const towerOff = suiteFlags?.["control_tower"] === false;
  const nav = NAV.filter(item => {
    if (suiteFlags == null) return true;
    if (item.key === "tower")
      return suiteFlags["control_tower"] !== false || COMPANION_FLAGS.some(k => suiteFlags[k] !== false);
    return true;
  });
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
        <nav className="lx-scroll-hide flex-1 overflow-y-auto px-5 pb-3 pt-5" role="list">
          {nav.map(item => (
            <NavRow key={item.key} item={item} active={active === item.key || (item.key === "tower" && active === "suite")} collapsed={collapsed}
              onClick={() => navigate(item.key === "tower" && towerOff ? "suite" : item.key)} />
          ))}
        </nav>
        <div className={cn("shrink-0 border-t border-[#E2E7EE] p-3", collapsed ? "flex flex-col items-center gap-1" : "space-y-0")}>
          {/* Logout — bare icon + label, no icon tile (attached design) */}
          <button onClick={onLogout} title={collapsed ? "Logout" : undefined} aria-label="Logout"
            className={cn("flex w-full items-center rounded-[9px] text-[#4A5466] transition-colors hover:bg-slate-50 hover:text-[#1E293B]",
              collapsed ? "justify-center p-2" : "gap-2.5 px-2 py-2")}>
            <LogOut className="h-[15px] w-[15px] shrink-0" strokeWidth={1.9} />
            {!collapsed && <span className="text-sm font-medium">Logout</span>}
          </button>
        </div>
      </aside>
    </>
  );
}

function Header() {
  const { user, campus, setCampus, term, setTerm, board, setBoard, navigate, sidebarOpen, setSidebarOpen } = useApp();
  void campus; void setCampus; void board; void setBoard; // scope values stay in the store (APIs still read them); the header selectors were removed per user request
  void Building2; void PenLine; // icons of the removed header controls (kept imported to avoid touching the shared icon list)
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
      if (e.key === "Escape") { setSearchOpen(false); setNotifOpen(false); setProfileOpen(false); }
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
      const arr = (items as any[]) || [];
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
    <header className="sticky top-0 z-20 flex h-[58px] items-center gap-2 border-b border-lx-border bg-white/95 px-3 backdrop-blur sm:px-4" role="banner">
      <button className="rounded-lg p-2 text-lx-ink hover:bg-slate-100 lg:hidden" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
      <div className={cn("relative hidden flex-1 sm:block", "max-w-[560px]")}>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input id="lx-global-search" value={query}
          onChange={e => { setQuery(e.target.value); setSearchOpen(true); }}
          onKeyDown={onSearchKey}
          placeholder="Search anything — students, receipts, UTR, amounts, pages, “collect 2345”, “day book”…" aria-label="Universal search"
          className="h-10 w-[340px] rounded-full border border-transparent bg-lx-page pl-10 pr-10 text-[13px] text-lx-navy placeholder:text-slate-400 transition-all duration-200 hover:bg-slate-100 focus:w-[460px] focus:border-lx-primary focus:bg-white focus:outline-none" />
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
                            : row.kind === "finance" ? <IndianRupee className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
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
      <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
        {/* Date/time — plain text (attached design): "Wed, Oct 28 · 10:39 AM" */}
        <div className="hidden items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium text-[#4A5466] md:flex">
          <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden />
          {now ? `${now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : "…"}
        </div>
        <span aria-hidden className="mx-1 hidden h-6 w-px bg-lx-border md:block" />
        {/* B01 (v3): Term scope — every list, KPI and report reads it */}
        <div className="relative hidden lg:block">
          <select value={term} onChange={e => setTerm(e.target.value)} aria-label="Term scope"
            className="h-10 appearance-none rounded-xl border border-lx-border bg-white pl-8 pr-5 text-[13px] font-medium text-lx-navy shadow-sm transition-all duration-200 hover:border-[#B9C8EA] hover:bg-slate-50 focus:border-[#B9C8EA] focus:outline-none">
            {["Term 1", "Term 2", "Term 3"].map(t => <option key={t}>{t}</option>)}
          </select>
          <CalendarRange className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
        </div>
        {/* Notification utility card */}
        <div className="relative">
          <button onClick={() => { setNotifOpen(!notifOpen); setProfileOpen(false); }} aria-label={`Notifications (${notif?.unread || 0} unread)`}
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-lx-border bg-white text-lx-ink shadow-sm transition-all duration-200 hover:border-[#B9C8EA] hover:bg-slate-50 hover:shadow-[0_4px_12px_rgba(23,43,85,0.10)]">
            <Bell className="h-[18px] w-[18px]" />
            {notif && notif.unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9.5px] font-bold text-white">{notif.unread > 9 ? "9+" : notif.unread}</span>}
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
                      "transport": { module: "operations", view: "hub" },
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
        <span aria-hidden className="mx-1 hidden h-6 w-px bg-lx-border sm:block" />
        <div className="relative">
          <button onClick={() => { setProfileOpen(!profileOpen); setNotifOpen(false); }} className="flex h-10 items-center gap-2 rounded-full bg-[#F2F4F7] py-1 pl-1.5 pr-2.5 transition-all duration-200 hover:bg-[#E9ECF2]" aria-label="Profile menu">
            {/* Avatar (attached design): mauve→bronze diagonal gradient, single initial, green online dot */}
            <span className="relative flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D6370] to-[#B78844] text-[11px] font-bold text-white">
              {(user?.role || user?.name || "?").charAt(0)}
              <span aria-hidden className="absolute -bottom-px -right-px h-[7px] w-[7px] rounded-full bg-[#5EC16A] ring-[1.5px] ring-[#F2F4F7]" />
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block text-[12.5px] font-semibold text-lx-navy">{user?.role || user?.name}</span>
              <span className="block text-[10.5px] text-slate-400">{user?.role === "School Admin" ? "School Super Admin" : user?.name}</span>
            </span>
            <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
          </button>
          {profileOpen && (
            <div className="absolute right-0 top-11 z-30 w-56 overflow-hidden rounded-xl border border-lx-border bg-white shadow-xl">
              <div className="border-b border-lx-border px-4 py-3">
                <div className="text-[13px] font-semibold text-lx-navy">{user?.name}</div>
                <div className="text-[11.5px] text-slate-400">{user?.email}</div>
              </div>
              <button onClick={() => { setProfileOpen(false); useApp.getState().navigate("settings"); }} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[12.5px] text-lx-navy hover:bg-lx-selected/60"><Settings className="h-3.5 w-3.5 text-slate-400" /> Account settings</button>
              <button onClick={() => { setProfileOpen(false); useApp.getState().navigate("administration"); }} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[12.5px] text-lx-navy hover:bg-lx-selected/60"><Shield className="h-3.5 w-3.5 text-slate-400" /> Administration</button>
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
  // Merged module (user request): the Suite hub reports back to the Control Tower.
  suite: { label: "Control Tower & Suite", module: "tower" },
};
function BackButton() {
  const { crumbs, route, navigate, back } = useApp();
  // The parent = nearest preceding crumb whose label differs from the current page
  // (module hubs push the module name twice: [Dashboard, Admissions, Admissions];
  //  the dashboard home pushes [Dashboard, Dashboard] — no distinct parent → no pill).
  const last = crumbs[crumbs.length - 1];
  let idx = crumbs.length - 2;
  while (idx >= 0 && crumbs[idx].label === last.label) idx--;
  let parent = idx >= 0 ? crumbs[idx] : null;
  if (!parent && route.module === "dashboard") return null;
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
    <nav aria-label="Breadcrumb" className="mb-3.5">
      <button onClick={onBack} aria-label={`Back to ${label}`}
        className="inline-flex items-center gap-2 rounded-full border border-[#DCE1EC] bg-white py-[7px] pl-2 pr-4 shadow-[0_1px_3px_rgba(23,43,85,0.08)] transition-all hover:border-[#B9C8EA] hover:shadow-[0_3px_10px_rgba(23,43,85,0.12)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lx-primary">
        <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E7EAF4]">
          <ArrowLeft className="h-3 w-3 text-[#263FA8]" strokeWidth={2.2} />
        </span>
        <span className="text-[13.5px] font-semibold text-[#101729]">Back</span>
        <span aria-hidden className="text-[13.5px] text-[#979BA6]">·</span>
        <span className="text-[13.5px] font-medium text-[#4A5466]">{label}</span>
      </button>
    </nav>
  );
}

export function AppShell({ onLogout, children }: { onLogout: () => void; children: React.ReactNode }) {
  const route = useApp(s => s.route);
  const collapsed = useApp(s => s.sidebarCollapsed);
  return (
    <div className="min-h-screen bg-lx-page">
      <Sidebar onLogout={onLogout} />
      <div className={cn("transition-all duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-[264px]")}>
        <Header />
        {/* B03 + B05 (v3): idle-timeout watcher (60 s warning, drafts survive) + role-aware floating quick-create */}
        <IdleTimeoutWatcher />
        <FloatingPlus />
        <main className="mx-auto w-full max-w-[1200px] px-3 py-4 sm:px-5 sm:py-5" id="lx-main">
          <BackButton />
          <React.Suspense fallback={<div className="flex items-center justify-center gap-2 py-20 text-lx-ink"><Loader2 className="h-5 w-5 animate-spin text-lx-primary" />Loading {moduleLabel(route.module)}…</div>}>
            <ShellBackContext.Provider value={true}>{children}</ShellBackContext.Provider>
          </React.Suspense>
        </main>
      </div>
    </div>
  );
}
