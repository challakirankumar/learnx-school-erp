"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// PDF design tokens + module hub primitives (§3 Reference UI / §35 UI brief)
// Palette: navy #182E55 · blue #4169C9 · light blue #EDF3FF · bg #F5F7FB ·
// border #D8E0EF · purple #7456C7 (AI) · green/orange/red statuses
import { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Breadcrumbs, PageHeader } from "@/components/school/shared";

export const T = {
  navy: "#182E55", blue: "#4169C9", lightBlue: "#EDF3FF", bg: "#F5F7FB",
  border: "#D8E0EF", purple: "#7456C7", green: "#16A34A", orange: "#EA580C", red: "#DC2626",
};

export type HubCard = {
  title: string;
  desc: string;
  icon: ReactNode;
  route: Record<string, any>;
  accent?: "blue" | "purple" | "green" | "orange" | "navy";
  meta?: string;
};

/** Four-column desktop module card grid — the PDF's module hub landing pattern */
export function ModuleCardGrid({ cards, onOpen }: { cards: HubCard[]; onOpen: (route: Record<string, any>) => void }) {
  const accents: Record<string, string> = {
    blue: "bg-[#EDF3FF] text-[#4169C9]",
    purple: "bg-purple-50 text-[#7456C7]",
    green: "bg-emerald-50 text-emerald-600",
    orange: "bg-orange-50 text-orange-500",
    navy: "bg-[#EDF3FF] text-[#182E55]",
  };
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {cards.map((c) => (
        <button
          key={c.title}
          onClick={() => onOpen(c.route)}
          className="group bg-white rounded-2xl border border-[#D8E0EF] shadow-[0_1px_2px_rgba(24,46,85,0.04)] p-5 text-left
                     hover:shadow-md hover:border-[#4169C9]/40 transition-all flex flex-col min-h-[148px]"
        >
          <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", accents[c.accent || "blue"])}>
            {c.icon}
          </div>
          <p className="mt-3 font-bold text-[14.5px] text-[#182E55] leading-snug">{c.title}</p>
          <p className="mt-1 text-[12.5px] text-slate-500 leading-relaxed flex-1">{c.desc}</p>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-400">{c.meta}</span>
            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#4169C9] group-hover:gap-2 transition-all">
              Open module <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}

/** Standard module hub page: breadcrumb + title + subtitle + actions + card grid */
export function ModuleHub({
  title, description, actions, cards, onOpen, footer,
}: {
  title: string; description: string; actions?: ReactNode; cards: HubCard[];
  onOpen: (route: Record<string, any>) => void; footer?: ReactNode;
}) {
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title={title} description={description} actions={actions} />
      <ModuleCardGrid cards={cards} onOpen={onOpen} />
      {footer}
    </div>
  );
}

/** KPI stat card per PDF "KPI cards across the top" */
export function KpiCard({
  label, value, sub, icon, tone = "blue", onClick,
}: {
  label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode;
  tone?: "blue" | "green" | "orange" | "red" | "purple" | "navy"; onClick?: () => void;
}) {
  const tones: Record<string, string> = {
    blue: "bg-[#EDF3FF] text-[#4169C9]",
    green: "bg-emerald-50 text-emerald-600",
    orange: "bg-orange-50 text-orange-500",
    red: "bg-red-50 text-red-600",
    purple: "bg-purple-50 text-[#7456C7]",
    navy: "bg-[#EDF3FF] text-[#182E55]",
  };
  const Tag: any = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick}
      className={cn("bg-white rounded-2xl border border-[#D8E0EF] p-4 flex items-start gap-3.5 text-left w-full",
        onClick && "hover:shadow-md transition-shadow")}>
      {icon && <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", tones[tone])}>{icon}</div>}
      <div className="min-w-0">
        <p className="text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide truncate">{label}</p>
        <p className="text-[22px] font-bold text-[#182E55] leading-tight mt-0.5">{value}</p>
        {sub && <p className="text-[12px] text-slate-500 mt-0.5 truncate">{sub}</p>}
      </div>
    </Tag>
  );
}

/** Tab bar (chips) per PDF "tabs/chips" */
export function TabBar({ tabs, active, onChange }: {
  tabs: { key: string; label: string; icon?: ReactNode; count?: number }[];
  active: string; onChange: (k: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {tabs.map((t) => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={cn("inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-semibold border transition-colors",
            active === t.key
              ? "bg-[#4169C9] text-white border-[#4169C9]"
              : "bg-white text-slate-600 border-[#D8E0EF] hover:border-[#4169C9]/50 hover:text-[#4169C9]")}>
          {t.icon}{t.label}
          {t.count !== undefined && (
            <span className={cn("ml-0.5 px-1.5 py-0.5 rounded-md text-[10.5px] font-bold",
              active === t.key ? "bg-white/20" : "bg-slate-100 text-slate-600")}>{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Filter bar row — keeps filters above data per PDF */
export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2.5 bg-white border border-[#D8E0EF] rounded-2xl p-3">{children}</div>;
}

/** Simple data table per PDF data pages */
export function DataTable({
  columns, rows, empty, onRow, dense,
}: {
  columns: { key: string; label: string; render?: (row: any) => ReactNode; className?: string }[];
  rows: any[]; empty?: string; onRow?: (row: any) => void; dense?: boolean;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#D8E0EF] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-[#D8E0EF] bg-[#F5F7FB]/60">
              {columns.map((c) => (
                <th key={c.key} className={cn("text-left font-semibold text-[#182E55] px-4 whitespace-nowrap", dense ? "py-2.5" : "py-3", c.className)}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-slate-400 text-[13px]">{empty || "No records"}</td></tr>
            )}
            {rows.map((r, i) => (
              // Composite key: some lists (e.g. Day Book) return one row per
              // voucher line sharing the voucher id, so the id alone can repeat.
              // Suffixing the index keeps keys unique without changing behavior.
              <tr key={r.id != null ? `${r.id}-${i}` : i} onClick={onRow ? () => onRow(r) : undefined}
                className={cn("border-b border-slate-100 last:border-0",
                  onRow && "cursor-pointer hover:bg-[#EDF3FF]/40 transition-colors")}>
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-4 text-slate-700", dense ? "py-2" : "py-2.5", c.className)}>
                    {c.render ? c.render(r) : String(r[c.key] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Pagination for server-side paginated tables */
export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between text-[12.5px] text-slate-500">
      <span>{total.toLocaleString()} records</span>
      <div className="flex items-center gap-1.5">
        <button disabled={page <= 1} onClick={() => onPage(page - 1)}
          className="px-3 py-1.5 rounded-lg border border-[#D8E0EF] bg-white disabled:opacity-40 hover:border-[#4169C9]/50">Prev</button>
        <span className="px-2 font-medium text-slate-600">Page {page} / {pages}</span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)}
          className="px-3 py-1.5 rounded-lg border border-[#D8E0EF] bg-white disabled:opacity-40 hover:border-[#4169C9]/50">Next</button>
      </div>
    </div>
  );
}

export function Money({ v }: { v: any }) {
  const n = Number(v || 0);
  return <span className="font-medium text-[#182E55]">{CUR()}{n.toLocaleString(NLOC())}</span>;
}

export function Chip({ status, children }: { status?: string; children?: ReactNode }) {
  const map: Record<string, string> = {
    active: "bg-emerald-50 text-emerald-700 border-emerald-200", approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
    posted: "bg-emerald-50 text-emerald-700 border-emerald-200", succeeded: "bg-emerald-50 text-emerald-700 border-emerald-200",
    captured: "bg-emerald-50 text-emerald-700 border-emerald-200", delivered: "bg-emerald-50 text-emerald-700 border-emerald-200",
    matched: "bg-emerald-50 text-emerald-700 border-emerald-200", completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
    enrolled: "bg-emerald-50 text-emerald-700 border-emerald-200", paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
    accepted: "bg-emerald-50 text-emerald-700 border-emerald-200", read: "bg-emerald-50 text-emerald-700 border-emerald-200",
    pending: "bg-amber-50 text-amber-700 border-amber-200", queued: "bg-amber-50 text-amber-700 border-amber-200",
    draft: "bg-slate-100 text-slate-600 border-slate-200", scheduled: "bg-slate-100 text-slate-600 border-slate-200",
    submitted: "bg-blue-50 text-blue-700 border-blue-200", sent: "bg-blue-50 text-blue-700 border-blue-200",
    issued: "bg-blue-50 text-blue-700 border-blue-200", confirmed: "bg-blue-50 text-blue-700 border-blue-200",
    running: "bg-blue-50 text-blue-700 border-blue-200", improving: "bg-emerald-50 text-emerald-700 border-emerald-200",
    failed: "bg-red-50 text-red-700 border-red-200", rejected: "bg-red-50 text-red-700 border-red-200",
    overdue: "bg-red-50 text-red-700 border-red-200", unmatched: "bg-amber-50 text-amber-700 border-amber-200",
    declined: "bg-red-50 text-red-700 border-red-200", cancelled: "bg-slate-100 text-slate-500 border-slate-200",
    open: "bg-amber-50 text-amber-700 border-amber-200", resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
    in_review: "bg-blue-50 text-blue-700 border-blue-200", escalated: "bg-red-50 text-red-700 border-red-200",
    upcoming: "bg-blue-50 text-blue-700 border-blue-200", stable: "bg-slate-100 text-slate-600 border-slate-200",
    proposal: "bg-purple-50 text-[#7456C7] border-purple-200", watch: "bg-amber-50 text-amber-700 border-amber-200",
    ok: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
  const s = String(status || "").toLowerCase();
  return (
    <span className={cn("inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap", map[s] || "bg-slate-100 text-slate-600 border-slate-200")}>
      {children || String(status || "—").replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase())}
    </span>
  );
}

/** Section card wrapper */
export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("bg-white rounded-2xl border border-[#D8E0EF] p-4 sm:p-5", className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between mb-4">
          {typeof title === "string" ? <h3 className="font-bold text-[15px] text-[#182E55]">{title}</h3> : title}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export function Bar({ pct, tone = "blue" }: { pct: number; tone?: "blue" | "green" | "orange" | "red" | "purple" }) {
  const colors: Record<string, string> = {
    blue: "bg-[#4169C9]", green: "bg-emerald-500", orange: "bg-orange-500", red: "bg-red-500", purple: "bg-[#7456C7]",
  };
  return (
    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden min-w-[70px]">
      <div className={cn("h-full rounded-full transition-all", colors[tone])} style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
    </div>
  );
}
