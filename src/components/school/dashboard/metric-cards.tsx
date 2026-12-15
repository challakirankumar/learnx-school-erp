"use client";
import { NLOC } from "@/lib/school/locale";
// Six metric cards — exact layout from the reference screenshot:
// icon chip (40px rounded-xl), label, trend badge, big value, subtext, sparkline
import { GraduationCap, CheckCheck, Bus, UserPlus, TrendingUp } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { Sparkline } from "@/components/school/sparkline";
import { inr } from "@/lib/school/api";
import { cn } from "@/lib/utils";

export type DashboardMetrics = {
  enrolled: { value: number; trend: number[] };
  attendance30d: { value: number; status: string; trend: number[] };
  collectedMtd: { value: number; deltaPct: number | null; trend: number[] };
  outstanding: { value: number; invoicesOverdue: number; trend: number[] };
  liveBusTrips: { value: number; onTime: boolean; trips: any[] };
  activePipeline: { value: number; trend: number[] };
};

function Card({
  icon,
  iconBg,
  iconColor,
  label,
  badge,
  badgeCls,
  value,
  sub,
  spark,
  sparkColor,
}: {
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  label: string;
  badge?: React.ReactNode;
  badgeCls?: string;
  value: string;
  sub?: string;
  spark?: number[];
  sparkColor?: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex flex-col min-w-0 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", iconBg)}>
          <span className={iconColor}>{icon}</span>
        </div>
        {badge && <span className={cn("text-[11px] font-semibold px-1.5 py-0.5 rounded-md leading-tight", badgeCls)}>{badge}</span>}
      </div>
      <p className="text-[12.5px] font-medium text-slate-500 mt-3 leading-tight">{label}</p>
      <p className="text-[27px] leading-none font-bold text-slate-900 mt-1.5 tracking-tight tabular-nums truncate">{value}</p>
      {sub && <p className="text-[11.5px] text-slate-400 mt-1.5 leading-tight truncate">{sub}</p>}
      {spark && spark.length > 1 && (
        <div className="mt-auto pt-3 -mb-1">
          <Sparkline data={spark} color={sparkColor} width={150} height={34} />
        </div>
      )}
    </div>
  );
}

export function MetricCards({ m }: { m: DashboardMetrics }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
      <Card
        icon={<GraduationCap className="h-5 w-5" />}
        iconBg="bg-indigo-50"
        iconColor="text-indigo-600"
        label="Enrolled Students"
        value={m.enrolled.value.toLocaleString(NLOC())}
        spark={m.enrolled.trend}
        sparkColor="#4f46e5"
      />
      <Card
        icon={<CheckCheck className="h-5 w-5" />}
        iconBg="bg-emerald-50"
        iconColor="text-emerald-600"
        label="Attendance (30d)"
        badge={m.attendance30d.status}
        badgeCls={cn(
          m.attendance30d.status === "Healthy"
            ? "text-emerald-600"
            : m.attendance30d.status === "Watch"
            ? "text-amber-600"
            : "text-red-600"
        )}
        value={`${m.attendance30d.value}%`}
        spark={m.attendance30d.trend}
        sparkColor="#10b981"
      />
      <Card
        icon={<IndianRupee className="h-5 w-5" />}
        iconBg="bg-orange-50"
        iconColor="text-orange-600"
        label="Collected (MTD)"
        badge={m.collectedMtd.deltaPct != null ? `${m.collectedMtd.deltaPct > 0 ? "+" : ""}${m.collectedMtd.deltaPct}%` : undefined}
        badgeCls="text-orange-600 bg-orange-50"
        value={inr(m.collectedMtd.value)}
        spark={m.collectedMtd.trend}
        sparkColor="#f97316"
      />
      <Card
        icon={<IndianRupee className="h-5 w-5" />}
        iconBg="bg-red-50"
        iconColor="text-red-600"
        label="Outstanding Fees"
        value={inr(m.outstanding.value)}
        sub={`${m.outstanding.invoicesOverdue} invoices overdue`}
        spark={m.outstanding.trend}
        sparkColor="#ef4444"
      />
      <Card
        icon={<Bus className="h-5 w-5" />}
        iconBg="bg-rose-50"
        iconColor="text-rose-600"
        label="Live Bus Trips"
        badge={m.liveBusTrips.value > 0 ? (m.liveBusTrips.onTime ? "On Time" : "Delayed") : "—"}
        badgeCls={m.liveBusTrips.onTime ? "text-red-600 bg-red-50" : "text-amber-700 bg-amber-50"}
        value={String(m.liveBusTrips.value)}
        sub={m.liveBusTrips.trips?.length ? m.liveBusTrips.trips[0].route_name : "No active trips"}
      />
      <Card
        icon={<UserPlus className="h-5 w-5" />}
        iconBg="bg-violet-50"
        iconColor="text-violet-600"
        label="Active Pipeline"
        value={m.activePipeline.value.toLocaleString(NLOC())}
        sub="Admissions in progress"
        spark={m.activePipeline.trend}
        sparkColor="#8b5cf6"
      />
    </div>
  );
}
