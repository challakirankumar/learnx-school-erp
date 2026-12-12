"use client";
// Shared chips & bars for the new academic modules (coverage status, trend arrows, heat colors)
import { cn } from "@/lib/utils";

const COVERAGE_STYLE: Record<string, string> = {
  Completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "In Progress": "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Not Started": "bg-slate-100 text-slate-500 border-slate-200",
  Delayed: "bg-red-50 text-red-700 border-red-200",
  "At Risk": "bg-orange-50 text-orange-700 border-orange-200",
  Deferred: "bg-amber-50 text-amber-700 border-amber-200",
};

export function CoverageChip({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-semibold tracking-wide whitespace-nowrap",
      COVERAGE_STYLE[status] || "bg-slate-100 text-slate-600 border-slate-200", className)}>
      {status}
    </span>
  );
}

export function StatusChip({ status, className }: { status?: string | null; className?: string }) {
  const map: Record<string, string> = {
    Draft: "bg-slate-100 text-slate-600 border-slate-200",
    Submitted: "bg-amber-50 text-amber-700 border-amber-200",
    Approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Locked: "bg-slate-800 text-white border-slate-800",
    "Pending Approval": "bg-amber-50 text-amber-700 border-amber-200",
    Issued: "bg-emerald-600 text-white border-emerald-600",
    Attested: "bg-teal-600 text-white border-teal-600",
    Revoked: "bg-red-50 text-red-700 border-red-200",
    Outdated: "bg-orange-50 text-orange-700 border-orange-200",
    Published: "bg-emerald-50 text-emerald-700 border-emerald-200",
    DRAFT: "bg-slate-100 text-slate-600 border-slate-200",
    SUBMITTED: "bg-amber-50 text-amber-700 border-amber-200",
    REVIEWED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    PENDING: "bg-amber-50 text-amber-700 border-amber-200",
    APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    REJECTED: "bg-red-50 text-red-700 border-red-200",
    SKIPPED: "bg-slate-100 text-slate-400 border-slate-200",
    PUBLISHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    FINALIZED: "bg-emerald-600 text-white border-emerald-600",
    Initiated: "bg-indigo-50 text-indigo-700 border-indigo-200",
    Completed2: "bg-emerald-50 text-emerald-700 border-emerald-200",
    TEACHER_APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Improved: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Stable: "bg-slate-100 text-slate-600 border-slate-200",
    Lacking: "bg-red-50 text-red-700 border-red-200",
    "Needs Attention": "bg-orange-50 text-orange-700 border-orange-200",
    "Transition Year": "bg-amber-50 text-amber-700 border-amber-200",
  };
  const s = String(status ?? "");
  return (
    <span className={cn("inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-semibold tracking-wide whitespace-nowrap",
      map[s] || "bg-slate-100 text-slate-600 border-slate-200", className)}>
      {s ? s.replace(/_/g, " ") : "—"}
    </span>
  );
}

export function TrendArrow({ classification }: { classification: string }) {
  const map: Record<string, { icon: string; cls: string }> = {
    Improved: { icon: "▲", cls: "text-emerald-600" },
    Stable: { icon: "▶", cls: "text-slate-400" },
    Lacking: { icon: "▼", cls: "text-red-500" },
    "Needs Attention": { icon: "▼▼", cls: "text-orange-500" },
    "Transition Year": { icon: "≈", cls: "text-amber-500" },
  };
  const e = map[classification] || { icon: "·", cls: "text-slate-400" };
  return <span className={cn("font-bold text-[11px]", e.cls)}>{e.icon}</span>;
}

export function heatCls(pct: number | null | undefined) {
  if (pct == null) return "bg-slate-100 text-slate-400";
  if (pct >= 80) return "bg-emerald-100 text-emerald-800";
  if (pct >= 65) return "bg-lime-100 text-lime-800";
  if (pct >= 50) return "bg-amber-100 text-amber-800";
  if (pct >= 35) return "bg-orange-100 text-orange-800";
  return "bg-red-100 text-red-800";
}

export function PctBar({ pct, className }: { pct: number; className?: string }) {
  return (
    <div className={cn("h-2 rounded-full bg-slate-100 overflow-hidden", className)}>
      <div
        className={cn("h-full rounded-full",
          pct >= 80 ? "bg-emerald-500" : pct >= 60 ? "bg-lime-500" : pct >= 40 ? "bg-amber-400" : "bg-red-400")}
        style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
      />
    </div>
  );
}

export function daysLabel(days: number) {
  if (days === 0) return "on pace";
  return days > 0 ? `${days}d ahead` : `${Math.abs(days)}d behind`;
}
