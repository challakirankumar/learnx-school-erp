"use client";
import { NLOC } from "@/lib/school/locale";
// LearnX shared UI kit — spec v2 design contract: hero, module cards, KPI cards, pills, tables, modals, states.
import * as React from "react";
import { createPortal } from "react-dom";
import { LucideIcon, LayoutGrid, UserPlus, BookOpen, MonitorPlay, GraduationCap, Users, Wallet, School, MessageSquare, Bot, BarChart3, Shield, Settings, Sparkles, ChevronRight, ChevronLeft, X, Search, Loader2, AlertCircle, Inbox, ArrowRight, Printer, FileDown, ZoomIn, ZoomOut, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useApp } from "@/lib/school/store";

/* ---------- Status colors (text+icon always, per spec) ---------- */
const STATUS_STYLE: Record<string, { cls: string }> = {
  Active: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Approved: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Completed: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Succeeded: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Paid: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Delivered: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Published: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Reviewed: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Sent: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Scheduled: { cls: "bg-blue-50 text-blue-700 border-blue-200" },
  Issued: { cls: "bg-blue-50 text-blue-700 border-blue-200" },
  Submitted: { cls: "bg-blue-50 text-blue-700 border-blue-200" },
  Queued: { cls: "bg-blue-50 text-blue-700 border-blue-200" },
  "In Progress": { cls: "bg-blue-50 text-blue-700 border-blue-200" },
  "In Review": { cls: "bg-blue-50 text-blue-700 border-blue-200" },
  Booked: { cls: "bg-blue-50 text-blue-700 border-blue-200" },
  Open: { cls: "bg-blue-50 text-blue-700 border-blue-200" },
  Pending: { cls: "bg-amber-50 text-amber-700 border-amber-200" },
  "Pending Approval": { cls: "bg-amber-50 text-amber-700 border-amber-200" },
  Draft: { cls: "bg-slate-100 text-slate-600 border-slate-200" },
  Partial: { cls: "bg-amber-50 text-amber-700 border-amber-200" },
  Overdue: { cls: "bg-red-50 text-red-700 border-red-200" },
  Rejected: { cls: "bg-red-50 text-red-700 border-red-200" },
  Enrolled: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Declined: { cls: "bg-red-50 text-red-700 border-red-200" },
  Failed: { cls: "bg-red-50 text-red-700 border-red-200" },
  Suspended: { cls: "bg-red-50 text-red-700 border-red-200" },
  "No-show": { cls: "bg-red-50 text-red-700 border-red-200" },
  Locked: { cls: "bg-violet-50 text-violet-700 border-violet-200" },
  Disabled: { cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

export function StatusChip({ status, className }: { status?: string | null; className?: string }) {
  if (!status) return <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium bg-slate-50 text-slate-500 border-slate-200", className)}>{status ?? "—"}</span>;
  const s = STATUS_STYLE[status] || { cls: "bg-slate-50 text-slate-600 border-slate-200" };
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", s.cls, className)}><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />{status}</span>;
}

/* ---------- Feature pills: AI (purple, sparkle), NEW (green), SMART (sky), LIVE (red) ---------- */
export function FeaturePill({ kind }: { kind: string }) {
  const map: Record<string, string> = {
    AI: "bg-[#F3E8FF] text-[#7E22CE] border-[#E9D5FF]",
    NEW: "bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]",
    SMART: "bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]",
    CMS: "bg-indigo-50 text-indigo-700 border-indigo-200",
    LIVE: "bg-[#FEE2E2] text-[#DC2626] border-[#FECACA]",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[3px] text-[11px] font-bold uppercase leading-none tracking-wide", map[kind] || "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]")}>
      {kind === "AI" && <Sparkles className="h-3 w-3" strokeWidth={2.2} />}
      {kind === "LIVE" && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}
      {kind}
    </span>
  );
}

/* ---------- Hero (module header) — original platform design ----------
   Lavender gradient banner with a soft diagonal sheen · navy icon tile inside a
   pale halo · bold near-black title + slate subtitle · large outline icon at right. */
/** True when a screen is shown inside another page (a Finance section tab): its Hero gives way to the page's own header. */
export const EmbeddedContext = React.createContext(false);
/** Where an embedded screen's header buttons go (the host page's tab row). */
export const EmbedActionSlot = React.createContext<HTMLElement | null>(null);
/* ---------- Tidy actions ----------
   A header keeps at most two visible buttons (the main one first). Any further plain buttons
   move into one "More" menu, so a page never opens with a row of competing actions.
   Only kit <Button>s with an onClick are moved; selects, pickers and links stay where they are. */
function flattenActions(node: React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  React.Children.forEach(node, (ch) => {
    if (!React.isValidElement(ch)) { if (ch != null && ch !== false && ch !== "") out.push(ch); return; }
    const el = ch as React.ReactElement<any>;
    if (el.type === React.Fragment) { out.push(...flattenActions(el.props.children)); return; }
    const keys = Object.keys(el.props || {}).filter((k) => k !== "children");
    if (el.type === "div" && keys.every((k) => k === "className") && /\bflex\b/.test(el.props.className || "")) { out.push(...flattenActions(el.props.children)); return; }
    out.push(el);
  });
  return out;
}
export type MenuItem = { label: React.ReactNode; icon?: LucideIcon; onClick: () => void; disabled?: boolean; danger?: boolean; hint?: string };
export function ActionMenu({ items, label = "More", size = "md", align = "right", iconOnly = false, ariaLabel }:
  { items: MenuItem[]; label?: string; size?: "sm" | "md"; align?: "left" | "right"; iconOnly?: boolean; ariaLabel?: string }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!items.length) return null;
  return (
    <div ref={ref} className="relative inline-flex">
      {iconOnly
        ? <button type="button" aria-label={ariaLabel || label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-lx-selected hover:text-lx-primary"><MoreHorizontal className="h-4 w-4" /></button>
        : <Button type="button" size={size} variant="outline" icon={MoreHorizontal} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>{label}</Button>}
      {open && (
        <div role="menu" className={cn("absolute top-full z-40 mt-1.5 min-w-[200px] overflow-hidden rounded-xl border border-lx-border bg-white py-1 shadow-[0_12px_32px_rgba(15,23,42,0.14)]", align === "right" ? "right-0" : "left-0")}>
          {items.map((it, i) => { const I = it.icon; return (
            <button key={i} role="menuitem" type="button" disabled={it.disabled} title={it.hint}
              onClick={(e) => { e.stopPropagation(); setOpen(false); it.onClick(); }}
              className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45",
                it.danger ? "text-red-600 hover:bg-red-50" : "text-lx-navy hover:bg-lx-soft")}>
              {I ? <I className="h-4 w-4 shrink-0 opacity-80" /> : <span className="w-4" />}<span className="min-w-0 flex-1 truncate">{it.label}</span>
            </button>); })}
        </div>
      )}
    </div>
  );
}
/** One clear action per table row, with the rest behind "⋯". */
export function RowActions({ primary, items }: { primary?: React.ReactNode; items: (MenuItem | false | null | undefined)[] }) {
  const list = items.filter(Boolean) as MenuItem[];
  return <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>{primary}{list.length > 0 && <ActionMenu items={list} iconOnly ariaLabel="More actions" />}</div>;
}
export function TidyActions({ children, max = 2 }: { children: React.ReactNode; max?: number }) {
  const items = flattenActions(children);
  const isBtn = (n: React.ReactNode): n is React.ReactElement<any> => React.isValidElement(n) && n.type === Button && typeof (n.props as any).onClick === "function";
  const btns = items.filter(isBtn);
  if (btns.length <= max) return <>{children}</>;
  // keep the main (primary) button and the first other one; the rest go in the menu
  const primary = btns.filter((b) => !b.props.variant || b.props.variant === "primary").slice(-1)[0];
  const keep = new Set<React.ReactElement>(); if (primary) keep.add(primary);
  for (const b of btns) { if (keep.size >= max) break; keep.add(b); }
  const menu: MenuItem[] = btns.filter((b) => !keep.has(b)).map((b) => ({ label: b.props.children, icon: b.props.icon, onClick: () => b.props.onClick({ stopPropagation() {}, preventDefault() {} }), disabled: b.props.disabled, danger: /danger/i.test(b.props.variant || ""), hint: b.props.title }));
  const others = items.filter((n) => !isBtn(n));
  const shown = btns.filter((b) => keep.has(b)).sort((a, b) => (a === primary ? 1 : 0) - (b === primary ? 1 : 0));
  return <>{others.map((n, i) => <React.Fragment key={`o${i}`}>{n}</React.Fragment>)}<ActionMenu items={menu} />{shown.map((b, i) => <React.Fragment key={`b${i}`}>{b}</React.Fragment>)}</>;
}

export function Hero({ title, subtitle, icon: Icon, action, children, flush = false }: { title: React.ReactNode; subtitle?: React.ReactNode; icon?: LucideIcon; action?: React.ReactNode; children?: React.ReactNode; flush?: boolean }) {
  const embedded = React.useContext(EmbeddedContext);
  const slot = React.useContext(EmbedActionSlot);
  action = action ? <TidyActions>{action}</TidyActions> : action;
  if (embedded) {
    // The host page already names the screen (its header + the open tab); only the buttons move up into its tab row.
    const acts = action ? (slot ? createPortal(<div className="flex flex-wrap items-center justify-end gap-2">{action}</div>, slot)
      : <div className="flex flex-wrap items-center justify-end gap-2">{action}</div>) : null;
    return <>{acts}{children ? <div>{children}</div> : null}</>;
  }
  return (
    <div className={cn("relative overflow-hidden", flush ? "" : "rounded-[18px] border border-[#C3CBE3] shadow-[0_2px_10px_rgba(30,42,120,0.06)]", "bg-[linear-gradient(100deg,#DCE1EF_0%,#E1E5F1_48%,#EEF0F7_64%,#F2F3F8_68%,#E5E8F2_78%,#DCE1EF_100%)] px-4 py-3.5 sm:px-4")}>
      {Icon ? <Icon aria-hidden className={cn("pointer-events-none absolute right-4 top-0 hidden h-[118px] w-[118px] text-[#9FAAD0]/55", action ? "2xl:block 2xl:right-[-12px] 2xl:opacity-40" : "sm:block")} strokeWidth={1.4} /> : null}
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-[420px] items-center gap-3">
          {Icon && (
            <div className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[18px] bg-white/45 shadow-[0_1px_4px_rgba(30,42,120,0.12)] ring-1 ring-[#C9D0E8]">
              <div className="flex h-[46px] w-[46px] items-center justify-center rounded-[14px] bg-gradient-to-br from-[#1A2C80] to-[#0B1A5C] text-white shadow-[0_4px_10px_rgba(11,26,92,0.35)]">
                <Icon className="h-[22px] w-[22px]" strokeWidth={2} />
              </div>
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-bold leading-[1.15] tracking-[-0.035em] text-[#0B1020]">{title}</h1>
            {subtitle && <p className="mt-1 text-[13px] leading-[1.3] text-[#475569]">{subtitle}</p>}
          </div>
        </div>
        {action ? <div className="relative flex shrink-0 flex-wrap items-center justify-end gap-2">{action}</div> : null}
      </div>
      {children ? <div className="relative mt-2.5">{children}</div> : null}
    </div>
  );
}

/* ---------- Underline tabs (in a white bar) ----------
   One line of light tabs with a navy underline on the open one; scrolls sideways on phones. */
export function UnderlineTabs({ tabs, value, onChange, label = "Sections", right }:
  { tabs: { key: string; label: string; count?: number }[]; value: string; onChange: (k: string) => void; label?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border border-[#E2E6EF] bg-white px-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:px-3">
      <nav aria-label={label} className="-mb-px min-w-0 max-w-full overflow-x-auto [scrollbar-width:none]">
        <div role="tablist" className="flex min-w-max">
          {tabs.map(t => {
            const on = t.key === value;
            return (
              <button key={t.key} role="tab" aria-selected={on} onClick={() => onChange(t.key)}
                className={cn("relative inline-flex h-11 items-center gap-1.5 whitespace-nowrap px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1E2A78]/40",
                  on ? "text-[#1E2A78]" : "text-[#64748B] hover:text-[#0B1020]")}>
                {t.label}
                {t.count ? <span className={cn("rounded-full px-1.5 text-[10.5px] font-bold", on ? "bg-[#1E2A78] text-white" : "bg-[#EEF1F8] text-[#1E2A78]")}>{t.count}</span> : null}
                <span aria-hidden className={cn("absolute inset-x-2.5 bottom-0 h-[2.5px] rounded-t-full", on ? "bg-[#1E2A78]" : "bg-transparent")} />
              </button>
            );
          })}
        </div>
      </nav>
      {right ? <div className="flex shrink-0 items-center gap-2 py-1.5">{right}</div> : null}
    </div>
  );
}

/* ---------- Module card — original platform design ----------
   Icon tile (top-left) + optional pill (top-right) → bold title → description →
   hairline divider → bold navy action link with an arrow. */
export function ModuleCard({ title, description, icon: Icon, badge, cta = "Open module", onClick, tint }:
  { title: string; description: string; icon: LucideIcon; badge?: string; cta?: string; onClick?: () => void; tint?: string }) {
  void tint; // the original platform uses one neutral icon tile for every card
  const label = (cta || "Open module").replace(/\s*[→›>]+\s*$/, "");
  return (
    <button onClick={onClick} className="group relative flex h-full min-h-[200px] w-full flex-col items-start overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C9D0E6] hover:shadow-[0_10px_24px_rgba(30,42,120,0.10)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E2A78]">
      <div className="flex w-full items-start justify-between">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#EEF1F7] text-[#1E2A78] shadow-[0_1px_2px_rgba(15,23,42,0.08),0_2px_8px_rgba(15,23,42,0.07)] transition-colors duration-200 group-hover:from-[#1A2C80] group-hover:to-[#0B1A5C] group-hover:text-white"><Icon className="h-[18px] w-[18px]" strokeWidth={1.9} /></div>
        {badge && <FeaturePill kind={badge} />}
      </div>
      <div className="mt-3.5 text-[14px] font-bold leading-tight tracking-[-0.03em] text-[#0B1020]">{title}</div>
      <div className="mt-3 line-clamp-2 text-[13px] leading-[1.4] tracking-[-0.01em] text-[#475569]">{description}</div>
      <div className="mt-auto w-full pt-3">
        <div className="flex border-t border-[#E2E8F0] pt-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold leading-4 text-[#1E2A78] transition-all group-hover:gap-2">{label}<ArrowRight className="h-3 w-3" strokeWidth={2.4} /></span>
        </div>
      </div>
    </button>
  );
}

/* ---------- Card grid (4-col desktop per spec) ---------- */
export function CardGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
}

/* ---------- Hub card grid with "Filter <module> modules" (original platform) ----------
   Hubs with more than four cards get the filter input above the flat 4-column grid. */
export function HubCards({ name, children }: { name: string; children: React.ReactNode }) {
  const [q, setQ] = React.useState("");
  const items = React.Children.toArray(children).filter(React.isValidElement) as React.ReactElement<any>[];
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? items.filter(el => `${el.props?.title ?? ""} ${el.props?.description ?? ""} ${el.props?.badge ?? ""}`.toLowerCase().includes(needle))
    : items;
  return (
    <>
      {items.length > 4 && (
        <SearchInput value={q} onChange={setQ} placeholder={`Filter ${name} modules`} className="w-full max-w-[300px]" />
      )}
      <CardGrid>{shown}</CardGrid>
      {needle && shown.length === 0 && (
        <p className="rounded-2xl border border-dashed border-[#DBE1EC] bg-white px-4 py-8 text-center text-[14px] text-[#64748B]">No modules match “{q.trim()}”.</p>
      )}
    </>
  );
}

/* ---------- Titled group of module cards (hub pages) ----------
   Accent bar + title + one-line description + count, then an aligned grid. `cols` sets the
   desktop column count so every row of a group is complete (no ragged last row). */
const SECTION_COLS: Record<2 | 3 | 4, string> = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
};
export function CardSection({ id, title, description, cols = 4, accent = "bg-lx-primary", children }:
  { id?: string; title: string; description?: string; cols?: 2 | 3 | 4; accent?: string; children: React.ReactNode }) {
  const count = React.Children.toArray(children).filter(Boolean).length;
  return (
    <section id={id} className="scroll-mt-20" aria-labelledby={id ? `${id}-title` : undefined}>
      <div className="mb-2.5 flex items-end justify-between gap-3 px-0.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <span aria-hidden className={cn("mt-[3px] h-[18px] w-[4px] shrink-0 rounded-full", accent)} />
          <div className="min-w-0">
            <h2 id={id ? `${id}-title` : undefined} className="text-[15px] font-bold leading-tight tracking-[-0.01em] text-lx-navy">{title}</h2>
            {description && <p className="mt-0.5 text-[12.5px] leading-snug text-[#667388]">{description}</p>}
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-lx-border bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#667388]">{count} {count === 1 ? "module" : "modules"}</span>
      </div>
      <div className={cn("grid grid-cols-1 gap-3.5", SECTION_COLS[cols])}>{children}</div>
    </section>
  );
}

/* ---------- Jump chips for long hub pages ---------- */
export function SectionJump({ items }: { items: { id: string; label: string }[] }) {
  return (
    <nav aria-label="Sections" className="flex flex-wrap gap-2">
      {items.map(it => (
        <button key={it.id} type="button"
          onClick={() => document.getElementById(it.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="rounded-full border border-lx-border bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#4A5466] shadow-[0_1px_2px_rgba(23,43,85,0.04)] transition-all hover:border-[#B9C8EA] hover:bg-lx-selected/60 hover:text-lx-primary">
          {it.label}
        </button>
      ))}
    </nav>
  );
}

/* ---------- KPI card — hover: icon chip inverts to solid blue with a white icon ---------- */
export function KpiCard({ label, value, context, icon: Icon, tone = "text-[#1E2A78] bg-[#EEF1F8]" }:
  { label: string; value: React.ReactNode; context?: React.ReactNode; icon?: LucideIcon; tone?: string }) {
  return (
    <div className="flex h-full min-w-0 flex-col rounded-2xl border border-[#E2E6EF] bg-white px-3.5 pb-3 pt-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow duration-200 hover:shadow-[0_8px_20px_rgba(15,23,42,0.07)]">
      <div className="flex items-start justify-between gap-2">
        <span title={label} className="min-w-0 truncate whitespace-nowrap pt-1.5 text-[11px] font-bold uppercase leading-none tracking-[0.06em] text-[#475569]">{label}</span>
        {Icon && <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", tone)}><Icon className="h-4 w-4" strokeWidth={2} /></span>}
      </div>
      <div className="mt-0.5 truncate text-[20px] font-bold leading-[1.3] tracking-[-0.01em] text-[#0B1020] tabular-nums">{value}</div>
      {context && <div className="mt-px text-[12.5px] leading-[1.35] text-[#475569]">{context}</div>}
    </div>
  );
}

/* ---------- Panel (white section container) — hover: border + shadow lift ("boxes") ---------- */
export function Panel({ title, actions, children, className, subtitle }:
  { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; subtitle?: string }) {
  return (
    <section className={cn("rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3.5">
          <div>
            {title && <h2 className="text-[14px] font-bold tracking-[-0.03em] text-[#0B1020]">{title}</h2>}
            {subtitle && <p className="mt-1 text-[12px] text-[#475569]">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2"><TidyActions max={3}>{actions}</TidyActions></div>}
        </header>
      )}
      <div className={cn("p-4", (title || actions) && "pt-3")}>{children}</div>
    </section>
  );
}

/* ---------- Segmented tabs — one white track, active tab in brand blue, counts as badges.
   Never wraps onto a second line: a long set scrolls sideways. ---------- */
export function TabBar({ tabs, value, onChange }:
  { tabs: { key: string; label: string; count?: number }[]; value: string; onChange: (key: string) => void }) {
  return (
    <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
      <div className="inline-flex items-center gap-0.5 rounded-xl border border-[#E2E6EF] bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" role="tablist">
        {tabs.map(t => {
          const on = value === t.key;
          return (
            <button key={t.key} role="tab" aria-selected={on} onClick={() => onChange(t.key)}
              className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors duration-150",
                on ? "bg-lx-primary text-white shadow-[0_2px_6px_rgba(38,63,168,0.28)]" : "text-[#475569] hover:bg-[#F1F4FA] hover:text-lx-navy")}>
              {t.label}
              {t.count !== undefined && <span className={cn("min-w-[18px] rounded-full px-1.5 text-center text-[10.5px] font-bold leading-[16px]", on ? "bg-white/20 text-white" : "bg-[#EEF1F8] text-[#475569]")}>{t.count}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Buttons ---------- */
export function Button({ variant = "primary", size = "md", icon: Icon, children, className, ...props }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger" | "dangerOutline" | "soft"; size?: "sm" | "md"; icon?: LucideIcon }) {
  const variants = {
    primary: "bg-lx-primary text-white hover:bg-[#2940a5] shadow-sm hover:shadow-[0_6px_16px_rgba(48,72,184,0.30)] hover:-translate-y-px",
    outline: "border border-lx-border bg-white text-lx-navy hover:border-[#B9C8EA] hover:bg-lx-soft hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(23,43,85,0.10)]",
    ghost: "text-lx-primary hover:bg-lx-selected",
    danger: "bg-red-600 text-white hover:bg-red-700 shadow-sm",
    dangerOutline: "border border-red-300 bg-white text-red-600 hover:bg-red-50",
    soft: "bg-lx-selected text-lx-primary hover:bg-[#E2E8FC] hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(48,72,184,0.16)]",
  };
  return (
    <button {...props} className={cn("inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-lx-primary disabled:cursor-not-allowed disabled:opacity-50",
      size === "sm" ? "px-2.5 py-1.5 text-[12px]" : "px-3.5 py-2 text-[13px]", variants[variant], className)}>
      {Icon && <Icon className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />}
      {children}
    </button>
  );
}

/* ---------- Filter bar ---------- */
export function FilterBar({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

export function Select({ value, onChange, options, placeholder, className }:
  { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholder?: string; className?: string }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} aria-label={placeholder}
      className={cn("h-9 rounded-lg border border-lx-border bg-white px-2.5 text-[12.5px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none", className)}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search…", className }:
  { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className="h-[34px] w-full rounded-xl border border-[#DBE1EC] bg-white pl-[38px] pr-3 text-[13px] text-[#0F172A] placeholder:text-[#64748B] focus:border-[#9AA6CF] focus:outline-none focus:ring-2 focus:ring-[#E3E7F6]" />
    </div>
  );
}

/* ---------- Data table ---------- */
export function DataTable<T extends Record<string, any>>({ columns, rows: allRows, empty, onRowClick, rowKey, pageSize = 25, unit = "rows", preview }:
  { columns: { key: string; label: string; render?: (row: T) => React.ReactNode; className?: string }[]; rows: T[]; empty?: React.ReactNode; onRowClick?: (row: T) => void; rowKey?: (row: T, i: number) => string | number; pageSize?: number; unit?: string; preview?: number }) {
  // Long lists are shown a page at a time (a server-paged list of up to 60 rows is left whole).
  // preview: an overview shows only the first few rows, with "Show all" to open the rest
  const [expanded, setExpanded] = React.useState(false);
  const clipped = !!preview && !expanded && allRows.length > preview + 2;
  const paged = !clipped && allRows.length > 60 && pageSize > 0;
  const [page, setPage] = React.useState(1);
  const pages = paged ? Math.ceil(allRows.length / pageSize) : 1;
  React.useEffect(() => { if (page > pages) setPage(1); }, [pages, page]);
  const rows = clipped ? allRows.slice(0, preview) : paged ? allRows.slice((page - 1) * pageSize, page * pageSize) : allRows;
  return (
    <div>
    <div className="overflow-x-auto lx-scroll">
      <table className="w-full min-w-[640px] border-collapse text-left">
        <thead>
          <tr className="border-b border-lx-border bg-[#F8FAFC]">
            {columns.map(c => <th key={c.key} className={cn("whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 first:rounded-l-lg last:rounded-r-lg", c.className)}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-[13px] text-lx-ink">{empty || <EmptyState title="No records" />}</td></tr>
          )}
          {rows.map((row, i) => (
            <tr key={rowKey ? rowKey(row, i) : i} onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn("border-b border-lx-border/50 transition-colors last:border-0 hover:bg-[#F8FAFD]", onRowClick && "cursor-pointer hover:bg-lx-soft")}>
              {columns.map(c => <td key={c.key} className={cn("px-3 py-2.5 text-[12.5px] text-lx-navy align-middle", c.className)}>{c.render ? c.render(row) : String(row[c.key] ?? "—")}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {paged && <div className="mt-2"><Pager page={page} total={allRows.length} limit={pageSize} onPage={setPage} unit={unit} /></div>}
    {clipped && <button type="button" onClick={() => setExpanded(true)} className="mt-2 w-full rounded-lg py-2 text-center text-[12.5px] font-semibold text-lx-primary hover:bg-lx-soft">Show all {allRows.length.toLocaleString(NLOC())} {unit}</button>}
    {!!preview && expanded && allRows.length > preview + 2 && <button type="button" onClick={() => { setExpanded(false); setPage(1); }} className="mt-1 w-full rounded-lg py-1.5 text-center text-[12px] font-semibold text-slate-500 hover:bg-lx-soft">Show fewer</button>}
    </div>
  );
}

/* ---------- Pager ---------- */
export function Pager({ page, total, limit, onPage, unit = "records" }:
  { page: number; total: number; limit: number; onPage: (p: number) => void; unit?: string }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  const window = [Math.max(1, page - 1), page, Math.min(pages, page + 1)].filter((v, i, a) => a.indexOf(v) === i);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-lx-border/70 px-1 pt-3 text-[12.5px] text-lx-ink">
      <span>Showing {from} to {to} of {total.toLocaleString(NLOC())} {unit}</span>
      <div className="flex items-center gap-1">
        <button aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-md border border-lx-border bg-white px-2 py-1 text-[12px] disabled:opacity-40 hover:border-[#B9C8EA]"><ChevronLeft className="h-3.5 w-3.5" /></button>
        {window[0] > 1 && <span className="px-1">…</span>}
        {window.map(p => (
          <button key={p} onClick={() => onPage(p)} aria-current={p === page ? "page" : undefined}
            className={cn("min-w-[28px] rounded-md border px-2 py-1 text-[12px] font-medium",
              p === page ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-lx-navy hover:border-[#B9C8EA]")}>{p}</button>
        ))}
        {window[window.length - 1] < pages && <span className="px-1">…</span>}
        <button aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded-md border border-lx-border bg-white px-2 py-1 text-[12px] disabled:opacity-40 hover:border-[#B9C8EA]"><ChevronRight className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
}

/* ---------- Modal ---------- */
export function Modal({ open, onClose, title, eyebrow, children, footer, wide }:
  { open: boolean; onClose: () => void; title: string; eyebrow?: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  React.useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-lx-navy/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn("relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl", wide ? "max-w-3xl" : "max-w-lg")}>
        <header className="flex items-start justify-between gap-3 border-b border-lx-border px-5 py-3.5">
          <div>
            {eyebrow && <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-lx-primary">{eyebrow}</div>}
            <h2 className="text-[15px] font-semibold text-lx-navy">{title}</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-lx-navy"><X className="h-4 w-4" /></button>
        </header>
        <div className="lx-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex items-center justify-end gap-2 border-t border-lx-border bg-lx-soft px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

/* ---------- Form primitives ---------- */
export function Field({ label, required, hint, error, children }:
  { label: string; required?: boolean; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-1 text-[12.5px] font-medium text-lx-navy">
        {label}{required && <span className="text-red-500" aria-hidden>*</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-0.5 block text-[11.5px] text-slate-400">{hint}</span>}
      {error && <span className="mt-0.5 flex items-center gap-1 text-[11.5px] font-medium text-red-600"><AlertCircle className="h-3 w-3" />{error}</span>}
    </label>
  );
}

export const inputCls = "h-9 w-full rounded-lg border border-lx-border bg-white px-3 text-[13px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none";

/* ---------- States ---------- */
export function LoadingSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-2.5", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />)}
    </div>
  );
}

export function EmptyState({ title, description, action, icon: Icon = Inbox }:
  { title: string; description?: React.ReactNode; action?: React.ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-lx-border bg-lx-soft/60 px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-lx-selected text-lx-primary"><Icon className="h-5 w-5" /></div>
      <div className="text-[14px] font-semibold text-lx-navy">{title}</div>
      {description && <div className="max-w-md text-[12.5px] leading-relaxed text-lx-ink">{description}</div>}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}

/* Transient school-database conditions (restore windows, brief locks): these
   self-heal on the server, so the UI auto-retries quietly instead of alarming
   users with a hard error screen. */
export const TRANSIENT_DB_ERROR = /school database|database (is )?not available|unable to open database|disk I\/O error|database is locked/i;

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const transient = TRANSIENT_DB_ERROR.test(message || "");
  if (transient) {
    return (
      <div role="status" className="flex flex-col items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-6 py-8 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
        <div className="text-[13.5px] font-semibold text-amber-800">Reconnecting to the school database…</div>
        <div className="max-w-md text-[12.5px] leading-relaxed text-amber-700">The database is temporarily unavailable (for example during a scheduled restore). The service reconnects automatically — no data is lost and nothing needs to be re-entered. This screen will refresh itself the moment the connection returns.</div>
        {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Retry now</Button>}
      </div>
    );
  }
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/60 px-6 py-8 text-center">
      <AlertCircle className="h-6 w-6 text-red-500" />
      <div className="text-[13.5px] font-semibold text-red-700">Something went wrong</div>
      <div className="max-w-md text-[12.5px] text-red-600">{message}</div>
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function InlineLoader({ label = "Loading" }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-8 text-[13px] text-lx-ink" role="status"><Loader2 className="h-4 w-4 animate-spin text-lx-primary" />{label}…</div>;
}

/* ---------- Banner ---------- */
export function Banner({ tone = "info", title, children }: { tone?: "info" | "warn" | "danger" | "ai" | "success"; title?: string; children: React.ReactNode }) {
  const tones = {
    info: "border-blue-200 bg-blue-50 text-blue-900",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    danger: "border-red-200 bg-red-50 text-red-800",
    ai: "border-violet-200 bg-violet-50 text-violet-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  };
  return (
    <div className={cn("rounded-xl border px-4 py-3 text-[12.5px] leading-relaxed", tones[tone])}>
      {title && <div className="font-semibold">{title}</div>}
      {children}
    </div>
  );
}

/* ---------- Simple bar chart (recharts-free, dependency-light) ---------- */
export function BarChart({ data, height = 160, unit = "" }: { data: { label: string; value: number; tone?: string }[]; height?: number; unit?: string }) {
  const max = Math.max(1, ...data.map(d => d.value));
  return (
    <div className="flex items-end gap-1.5 overflow-x-auto lx-scroll px-1 pt-2" style={{ height }} role="img" aria-label="Bar chart">
      {data.map((d, i) => (
        <div key={i} className="group flex min-w-[34px] flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${d.value}${unit}`}>
          <span className="text-[10.5px] font-semibold text-lx-navy opacity-0 transition-opacity group-hover:opacity-100">{d.value}{unit}</span>
          {/* tone may be a Tailwind class ("bg-…") or a CSS colour/gradient — a class used as a CSS value rendered invisible bars */}
          <div className={cn("w-full rounded-t-md transition-all", d.tone?.startsWith("bg-") && d.tone)} style={{ height: `${Math.max(3, (d.value / max) * (height - 44))}px`, ...(d.tone?.startsWith("bg-") ? {} : { background: d.tone || "linear-gradient(180deg,#5B74D6 0%,#3048B8 100%)" }) }} />
          <span className="line-clamp-1 max-w-[54px] text-center text-[9.5px] leading-tight text-slate-500">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export function LineChart({ data, height = 150, unit = "%" }: { data: { label: string; value: number }[]; height?: number; unit?: string }) {
  const W = 600, H = height, P = 8;
  if (data.length < 2) return <div className="py-6 text-center text-[12px] text-slate-400">Not enough data</div>;
  const vals = data.map(d => d.value);
  const min = Math.min(...vals) - 2, max = Math.max(...vals) + 2;
  const pts = data.map((d, i) => [P + (i / (data.length - 1)) * (W - 2 * P), H - P - ((d.value - min) / (max - min || 1)) * (H - 2 * P)] as const);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${path} L${pts[pts.length - 1][0]},${H - P} L${pts[0][0]},${H - P} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} role="img" aria-label="Trend chart" preserveAspectRatio="none">
      <defs><linearGradient id="lxline" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3048B8" stopOpacity="0.22" /><stop offset="100%" stopColor="#3048B8" stopOpacity="0" /></linearGradient></defs>
      <path d={area} fill="url(#lxline)" />
      <path d={path} fill="none" stroke="#3048B8" strokeWidth="2" strokeLinecap="round" />
      {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="2.4" fill="#fff" stroke="#3048B8" strokeWidth="1.6" />)}
    </svg>
  );
}

/* ---------- data hook ---------- */
/* Auto-reconnect for transient school-database outages: while the backend reports
   a self-healing DB condition, the hook keeps the loading state and silently retries
   every 5s (up to 15 minutes — longer than any observed restore window) so users see
   a loading skeleton — never an error — and the screen fills itself in the moment
   the database returns. Non-DB errors behave exactly as before. */
const DB_RECONNECT_MAX_ATTEMPTS = 180;
const DB_RECONNECT_INTERVAL_MS = 5000;

export function useApi<T = any>(path: string | null, deps: any[] = []) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [tick, setTick] = React.useState(0);
  const [reconnecting, setReconnecting] = React.useState(false);
  const attemptsRef = React.useRef(0);
  React.useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    attemptsRef.current = 0;
    setReconnecting(false);
    if (!path) { setLoading(false); return; }
    setLoading(true); setError(null);
    const run = () => {
      import("@/lib/school/api").then(({ api }) => api<T>(path))
        .then(d => { if (live) { setData(d); setLoading(false); setReconnecting(false); } })
        .catch(e => {
          if (!live) return;
          const msg = e.message || "Failed to load";
          if (TRANSIENT_DB_ERROR.test(msg) && attemptsRef.current < DB_RECONNECT_MAX_ATTEMPTS) {
            attemptsRef.current += 1;
            setReconnecting(true); // stay in loading state; retry quietly
            timer = setTimeout(run, DB_RECONNECT_INTERVAL_MS);
          } else {
            setError(msg); setLoading(false); setReconnecting(false);
          }
        });
    };
    run();
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [path, tick, ...deps]);
  return {
    data, error, loading, reconnecting,
    reload: () => setTick(t => t + 1),
  };
}

export function GoTo({ label = "Go to" }: { label?: string }) {
  return <span className="inline-flex items-center gap-1 text-[12px] text-lx-primary">{label}<ArrowRight className="h-3 w-3" /></span>;
}

/* ---------- Page header + breadcrumbs (used by the deep module views) ----------
   NOTE: these were referenced by the deep views (finance-deep, lms-view, settings,
   academics, students...) but missing from this file — the dev server's stale
   module cache masked it, and PRODUCTION builds would crash on the undefined
   imports. Restored here with the shell's exact visual language. */
/** True inside the app shell, which already renders the single "Back · <parent>" pill. */
export const ShellBackContext = React.createContext(false);

/** The standard "Back · <parent>" pill. */
export function BackPill({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <nav aria-label="Breadcrumb">
      <button onClick={onClick} aria-label={`Back to ${label}`}
        className="inline-flex items-center gap-2 rounded-full border border-[#DCE1EC] bg-white py-[7px] pl-2 pr-4 shadow-[0_1px_3px_rgba(23,43,85,0.08)] transition-all hover:border-[#B9C8EA] hover:shadow-[0_3px_10px_rgba(23,43,85,0.12)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lx-primary">
        <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E7EAF4]">
          <ChevronLeft className="h-3 w-3 text-[#263FA8]" strokeWidth={2.2} />
        </span>
        <span className="text-[13px] font-bold text-[#0B1020]">Back</span>
        <span aria-hidden className="text-[13px] text-[#979BA6]">·</span>
        <span className="text-[13px] font-medium text-[#334155]">{label}</span>
      </button>
    </nav>
  );
}

export function Breadcrumbs(_props: { extra?: unknown } = {}) {
  const shellDrawsBack = React.useContext(ShellBackContext);
  const crumbs = useApp((s: any) => s.crumbs);
  const route = useApp((s: any) => s.route);
  const navigate = useApp((s: any) => s.navigate);
  const back = useApp((s: any) => s.back);
  const last = crumbs[crumbs.length - 1];
  let idx = crumbs.length - 2;
  while (idx >= 0 && crumbs[idx]?.label === last?.label) idx--;
  let parent: any = idx >= 0 ? crumbs[idx] : null;
  if (!parent && route.module !== "dashboard") parent = null;
  const label = parent?.label || "Dashboard";
  const onBack = () => { if (parent) navigate(parent.module || "dashboard", parent.view, parent.params); else back(); };
  // One Back button per page: the shell's pill wins; this copy is for screens rendered outside it.
  if (shellDrawsBack) return null;
  return (
    <nav aria-label="Breadcrumb" className="mb-3.5">
      <button onClick={onBack} aria-label={parent ? `Back to ${label}` : "Back to Dashboard"}
        className="inline-flex items-center gap-2 rounded-full border border-[#DCE1EC] bg-white py-[7px] pl-2 pr-4 shadow-[0_1px_3px_rgba(23,43,85,0.08)] transition-all hover:border-[#B9C8EA] hover:shadow-[0_3px_10px_rgba(23,43,85,0.12)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lx-primary">
        <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E7EAF4]">
          <ChevronLeft className="h-3 w-3 text-[#263FA8]" strokeWidth={2.2} />
        </span>
        <span className="text-[13.5px] font-semibold text-[#101729]">Back</span>
        <span aria-hidden className="text-[13.5px] text-[#979BA6]">·</span>
        <span className="text-[13.5px] font-medium text-[#4A5466]">{label}</span>
      </button>
    </nav>
  );
}

/* Every page header uses the one standard Hero design; the icon follows the module the page lives in. */
const MODULE_ICON: Record<string, LucideIcon> = {
  dashboard: LayoutGrid, admissions: UserPlus, academics: BookOpen, lms: MonitorPlay, students: GraduationCap, staff: Users,
  finance: Wallet, operations: School, communication: MessageSquare, ai: Bot, reports: BarChart3, administration: Shield, settings: Settings,
};
export function PageHeader({ title, description, actions, icon }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; icon?: LucideIcon }) {
  const mod = useApp((s: any) => s.route?.module) as string | undefined;
  return <Hero title={title} subtitle={description} icon={icon || (mod && MODULE_ICON[mod]) || LayoutGrid} action={actions} />;
}
