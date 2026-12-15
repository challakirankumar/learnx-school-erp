"use client";
import { NLOC } from "@/lib/school/locale";
// Operations — bus fleet, live trips (status updates), transport overview
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bus, MapPin, Users, Phone, CarFront, ClipboardList, ArrowRight } from "lucide-react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, StatusPill } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export function OperationsView() {
  const qc = useQueryClient();
  const { go, drill } = useApp();
  const { data, isLoading } = useQuery({ queryKey: ["bus"], queryFn: () => api<any>("/operations/bus"), refetchInterval: 30000 });

  const setTrip = async (trip: any, status: string) => {
    try {
      await api(`/operations/bus/trips/${trip.id}`, { method: "PATCH", body: { status } });
      toast({ title: "Trip updated", description: `${trip.route_name} (${trip.shift}) → ${status.replace("_", " ")}` });
      qc.invalidateQueries({ queryKey: ["bus"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e: any) {
      toast({ title: "Update failed", description: e.message, variant: "destructive" });
    }
  };

  if (isLoading || !data) {
    return <div className="space-y-4"><Skeleton className="h-6 w-64" /><div className="grid grid-cols-3 gap-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div><Skeleton className="h-96 rounded-2xl" /></div>;
  }

  const afternoon = data.trips.filter((t: any) => t.shift === "AFTERNOON");
  const live = afternoon.filter((t: any) => ["IN_TRANSIT", "ON_TIME", "DELAYED"].includes(t.status));

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Operations"
        description={`${data.transportStudents} students use school transport across ${data.routes.length} routes. Update trip status in real time — the dashboard live-trip card reflects changes instantly.`}
        actions={
          <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 gap-1.5" onClick={() => go({ module: "attendance", view: "mark" })}>
            <ClipboardList className="h-4 w-4" /> Attendance registers
          </Button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Routes", value: String(data.routes.length), icon: MapPin, cls: "text-indigo-600 bg-indigo-50" },
          { label: "Live afternoon trips", value: String(live.length), icon: Bus, cls: "text-rose-600 bg-rose-50" },
          { label: "Transport students", value: data.transportStudents.toLocaleString(NLOC()), icon: Users, cls: "text-emerald-600 bg-emerald-50" },
          { label: "Fleet capacity", value: data.routes.reduce((a: number, r: any) => a + r.capacity, 0).toLocaleString(NLOC()), icon: CarFront, cls: "text-orange-600 bg-orange-50" },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex items-center gap-3">
            <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", s.cls)}><s.icon className="h-5 w-5" /></div>
            <div>
              <p className="text-[12px] text-slate-500 font-medium">{s.label}</p>
              <p className="text-xl font-bold text-slate-900">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Trips today */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
          <Bus className="h-4 w-4 text-rose-500" />
          <h3 className="text-[14px] font-semibold text-slate-800">Afternoon trips — today</h3>
          <span className="text-[12px] text-slate-400 ml-auto">departure 15:20 · status changes sync to the dashboard</span>
        </div>
        {afternoon.map((t: any) => (
          <div key={t.id} className="px-5 py-3.5 border-b border-slate-50 last:border-0 flex flex-wrap items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"><Bus className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-bold text-slate-800 truncate">{t.route_name} <span className="font-normal text-slate-400">· {t.vehicle_no}</span></p>
              <p className="text-[12px] text-slate-500 flex items-center gap-3 flex-wrap">
                <span>Driver {t.driver}</span>
                <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> {t.driver_phone}</span>
                <span>{t.students_onboard} students</span>
                <span>ETA {t.eta}</span>
              </p>
            </div>
            <StatusPill status={t.status} />
            <div className="flex items-center gap-1">
              {["IN_TRANSIT", "ON_TIME", "DELAYED", "COMPLETED"].map((s) => (
                <button
                  key={s}
                  onClick={() => setTrip(t, s)}
                  className={cn(
                    "text-[10.5px] font-semibold px-2 py-1 rounded-lg border transition-colors",
                    t.status === s ? "bg-slate-800 text-white border-slate-800" : "bg-white border-slate-200 text-slate-500 hover:border-slate-400"
                  )}
                >
                  {s.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Routes */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.routes.map((r: any) => (
          <div key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <div className="flex items-center justify-between">
              <p className="text-[14px] font-bold text-slate-800">{r.name}</p>
              <span className="text-[10.5px] font-semibold text-slate-500 bg-slate-100 rounded-md px-2 py-0.5">{r.wing.toUpperCase()} WING</span>
            </div>
            <p className="text-[12px] text-slate-500 mt-1 flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-slate-400" /> {r.stops}</p>
            <div className="mt-3 flex items-center justify-between text-[12px] text-slate-500">
              <span>{r.driver} · {r.vehicle_no}</span>
              <span className="font-semibold text-slate-700">{r.students_assigned} students</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
