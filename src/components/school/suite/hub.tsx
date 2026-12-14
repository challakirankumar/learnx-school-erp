"use client";
// Module switches for the companion workspaces. The separate "Control Tower & Suite"
// launcher was dissolved: each workspace is a card in Administration, Finance or Operations.
import * as React from "react";
import { PowerOff, ToggleLeft, ToggleRight } from "lucide-react";
import { useApp } from "@/lib/school/store";
import { useSuiteFlags, clearSuiteFlagsCache, toastS } from "@/components/school/suite/kit";

// Where each switchable workspace now lives (the separate suite module was dissolved).
const LABELS: Record<string, string> = {
  control_tower: "Control Tower (Administration)", compliance: "Compliance Calendar (Administration)", vault: "Document Vault (Administration)",
  portals: "Self-service Portals (Administration)", master_data: "Master Data (Administration)", store: "Procurement (Finance)", budget: "Budget Studio (Finance)",
  donations: "Donations & Alumni (Finance)", events: "Event Accounts (Finance)", fleet: "Fleet & Fuel (Operations)", assets: "Assets (Operations)",
  accounting_v2: "Accounting v2 (Finance)", doc_platform: "Document Platform",
};

/** Administration ▸ Module switches — turn a workspace off per school; every change is audited. */
export function ModuleSwitchesPanel() {
  const { user } = useApp();
  const { flags } = useSuiteFlags();
  const [busy, setBusy] = React.useState<string | null>(null);
  const canToggle = ["School Admin", "Principal", "Super Admin"].includes(user?.role || "");
  const toggle = async (key: string, on: boolean) => {
    setBusy(key);
    try {
      const { api } = await import("@/lib/school/api");
      await api("/api/suite/v2/flags/" + key, { method: "POST", body: JSON.stringify({ on }) });
      clearSuiteFlagsCache();
      window.location.reload();
    } catch (e: any) { toastS(e?.message || "Could not change the switch"); setBusy(null); }
  };
  if (flags == null) return null;
  return (
    <div className="rounded-2xl border border-[#E2E6EF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-center gap-2">
        <PowerOff className="h-4 w-4 text-slate-400" aria-hidden />
        <p className="text-[14px] font-bold text-[#0B1020]">Module switches</p>
        <span className="text-[12px] text-slate-500">— switch a workspace off for this school; its cards and screens disappear and nothing is deleted</span>
      </div>
      {!canToggle && <p className="mt-2 text-[12px] text-slate-400">Read-only — only the Principal or School Admin can change these.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {Object.keys(LABELS).map(key => {
          const on = flags[key] !== false;
          return (
            <button key={key} disabled={!canToggle || busy === key} onClick={() => toggle(key, !on)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors disabled:cursor-not-allowed ${on ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-400"}`}>
              {on ? <ToggleRight className="h-4 w-4" aria-hidden /> : <ToggleLeft className="h-4 w-4" aria-hidden />}
              {LABELS[key]} · {busy === key ? "…" : on ? "On" : "Off"}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Hide a relocated workspace's card when its switch is off. */
export function useFlagOn() {
  const { flags } = useSuiteFlags();
  return (key: string) => flags == null || flags[key] !== false;
}
