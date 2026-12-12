"use client";
// Finance & School Operations Suite hub (Volume 2 §12) — the launcher for the
// eleven companion modules M1-M11. Each card opens a full module workspace with
// every permitted action and every report (nothing view-only by accident).
import * as React from "react";
import {
  Bus, Package, Wrench, HeartHandshake, PartyPopper, Wallet, CalendarCheck, FolderLock,
  PieChart, Smartphone, Database, ArrowRight, PowerOff, ToggleLeft, ToggleRight,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader } from "@/components/school/shared";
import { Chip } from "@/components/school/hub";
import { useSuiteFlags, clearSuiteFlagsCache, toastS } from "@/components/school/suite/kit";

// Feature-flag key per module card (Volume 2 master prompt: one flag per module).
const MODULE_FLAG: Record<string, string> = {
  fleet: "fleet", store: "store", assets: "assets", portals: "portals", donations: "donations",
  events: "events", wallet: "wallet", compliance: "compliance", vault: "vault", budget: "budget",
  "master-data": "master_data",
};

const MODULES = [
  { key: "fleet", name: "Fleet & Fuel", icon: Bus, wave: "Wave 2", desc: "Vehicles, drivers, routes, fuel log (auto from Payout Desk), maintenance, trip sheets, cost per child per day, Fuel Guard.", accent: "bg-[#EDF3FF] text-[#4169C9]" },
  { key: "store", name: "Procurement & Store", icon: Package, wave: "Wave 2", desc: "Indents with budget check and Price Memory, POs, GRN accruals, three-way match, stock valuation, smart reorder.", accent: "bg-emerald-50 text-emerald-600" },
  { key: "assets", name: "Assets & Maintenance", icon: Wrench, wave: "Wave 2", desc: "Asset register with QR tags, depreciation runs, Scan-to-Report tickets, disposals with approval, verification drives.", accent: "bg-orange-50 text-orange-500" },
  { key: "portals", name: "Self-service Portals", icon: Smartphone, wave: "Wave 2", desc: "Parents, staff and vendors see and do routine things themselves — OTP sign-in, dues, payslips, POs, claims by photo.", accent: "bg-sky-50 text-sky-600" },
  { key: "donations", name: "Donations & Alumni", icon: HeartHandshake, wave: "Wave 3", desc: "Donor 360, campaigns, restricted funds with utilisation certificates, pledges, alumni, auto-drafted Impact Reports.", accent: "bg-rose-50 text-rose-500" },
  { key: "events", name: "Events & Projects", icon: PartyPopper, wave: "Wave 3", desc: "Event budgets, participant fees and consent, expenses with approvals, one-click Event P&L and settlements.", accent: "bg-purple-50 text-[#7456C7]" },
  { key: "wallet", name: "Campus Wallet & Hostel", icon: Wallet, wave: "Wave 3", desc: "Cashless campus: student wallets with Parent Control, canteen POS, hostel rooms and mess billing, nightly reconciliation.", accent: "bg-teal-50 text-teal-600" },
  { key: "compliance", name: "Compliance & Insurance", icon: CalendarCheck, wave: "Wave 3", desc: "Never-miss calendar with escalation ladder, licences, insurance policies and claims, inspections with evidence.", accent: "bg-amber-50 text-amber-600" },
  { key: "vault", name: "Document Vault & e-Sign", icon: FolderLock, wave: "Wave 1", desc: "One secure place for school documents: versions, SHA-256 evidence chain, retention and legal hold, OTP e-signing.", accent: "bg-slate-100 text-slate-600" },
  { key: "budget", name: "Budget & Board Studio", icon: PieChart, wave: "Wave 3", desc: "Budget cycles with department proposals and actuals, what-if scenarios, KPI scorecard, one-click Board Packs.", accent: "bg-indigo-50 text-indigo-600" },
  { key: "master-data", name: "Master Data Manager", icon: Database, wave: "Wave 1", desc: "One trusted party master for the whole ERP: duplicate detection and merge, field ownership, change requests, Data Health.", accent: "bg-[#EDF3FF] text-[#182E55]" },
];

export function SuiteHubView() {
  const { navigate, user } = useApp();
  const { flags } = useSuiteFlags();
  const [busy, setBusy] = React.useState<string | null>(null);
  const canToggle = ["School Admin", "Principal"].includes(user?.role || "");
  const visible = MODULES.filter(m => flags == null || flags[MODULE_FLAG[m.key]] !== false);
  const toggle = async (key: string, on: boolean) => {
    setBusy(key);
    try {
      const { api } = await import("@/lib/school/api");
      await api("/api/suite/v2/flags/" + key, { method: "POST", body: JSON.stringify({ on }) });
      clearSuiteFlagsCache();
      window.location.reload(); // simplest correct refresh: sidebar + hub + tower all re-read flags
    } catch (e: any) {
      toastS(e?.message || "Could not change the flag");
      setBusy(null);
    }
  };
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Finance & Operations Suite"
        description="Eleven companion modules on one platform — every record previews with provenance, prints as a branded document, posts to the single ledger through the posting engine, and ships a generated Documentation Pack." />
      {visible.length === 0 && (
        <div className="rounded-2xl border border-[#D8E0EF] bg-white p-8 text-center text-[13px] text-slate-500">
          All companion modules are switched off by feature flag — the application behaves exactly as before Volume 2.
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map(m => {
          const Icon = m.icon;
          return (
            <button key={m.key} onClick={() => navigate("suite", m.key, undefined, m.name)}
              className="group flex min-h-[168px] flex-col rounded-2xl border border-[#D8E0EF] bg-white p-5 text-left shadow-[0_1px_2px_rgba(24,46,85,0.04)] transition-all hover:border-[#4169C9]/40 hover:shadow-md">
              <div className="flex items-start justify-between">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${m.accent}`}><Icon className="h-5 w-5" /></span>
                <Chip>{m.wave}</Chip>
              </div>
              <p className="mt-3 text-[14.5px] font-bold text-[#182E55]">{m.name}</p>
              <p className="mt-1 flex-1 text-[12.5px] leading-relaxed text-slate-500">{m.desc}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-[12px] font-semibold text-[#4169C9] transition-all group-hover:gap-2">
                Open module <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          );
        })}
      </div>
      {/* Module flags (master prompt): Super Admin / Principal can switch each module
          off per school; every change is audited (FLAG_TOGGLE) and flags-off means the
          module's routes 404 and its UI disappears — zero regression (§20 / V15). */}
      {flags != null && (
        <div className="rounded-2xl border border-[#D8E0EF] bg-white p-5">
          <div className="flex items-center gap-2">
            <PowerOff className="h-4 w-4 text-slate-400" aria-hidden />
            <p className="text-[14px] font-bold text-[#182E55]">Module flags</p>
            <span className="text-[12px] text-slate-500">— rollout safety: switch a module off and the app behaves exactly as before Volume 2</span>
          </div>
          {!canToggle && <p className="mt-2 text-[12px] text-slate-400">Read-only — only the Super Admin or Principal can change flags.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {(Object.keys(MODULE_FLAG).map(k => MODULE_FLAG[k]).concat(["control_tower", "accounting_v2", "doc_platform"])).map(key => {
              const on = flags[key] !== false;
              const label = key === "control_tower" ? "Control Tower" : key === "accounting_v2" ? "Accounting v2" : key === "doc_platform" ? "Document Platform" : (MODULES.find(m => MODULE_FLAG[m.key] === key)?.name || key);
              return (
                <button key={key} disabled={!canToggle || busy === key}
                  onClick={() => toggle(key, !on)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors disabled:cursor-not-allowed ${on ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-400"}`}>
                  {on ? <ToggleRight className="h-4 w-4" aria-hidden /> : <ToggleLeft className="h-4 w-4" aria-hidden />}
                  {label} · {busy === key ? "…" : on ? "On" : "Off"}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
