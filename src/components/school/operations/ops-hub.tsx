"use client";
// Operations hub — ten module cards with live counts, grouped by what the school runs every day.
import * as React from "react";
import { Bus, BedDouble, UtensilsCrossed, Library, FlaskConical, Shirt, HeartPulse, Fingerprint, DoorOpen, ConciergeBell, ArrowRight, AlertTriangle, Sparkles, type LucideIcon } from "lucide-react";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { CardSection, SectionJump } from "../shared";
import { useOx } from "./ops-ui";

type M = { key: string; title: string; desc: string; icon: LucideIcon; isNew?: boolean };
const GROUPS: { id: string; title: string; description: string; items: M[] }[] = [
  { id: "ops-move", title: "Transport & residential", description: "Buses, routes, live trips, hostel rooms, outpasses and the mess menu", items: [
    { key: "transport", title: "Transport & Buses", desc: "Routes & stops, fleet, student allocation, live trip tracking and incidents", icon: Bus },
    { key: "hostel", title: "Hostel Management", desc: "Blocks & rooms, bed allocation, outpasses with gate pass and weekly food menu", icon: BedDouble },
  ] },
  { id: "ops-services", title: "Campus services", description: "Canteen, library, labs and the uniform & book store", items: [
    { key: "canteen", title: "Canteen & POS", desc: "Menu, POS terminal, smart wallets, online pre-orders and kitchen inventory", icon: UtensilsCrossed },
    { key: "library", title: "Library Management", desc: "Catalogue, scan & issue, renewals, holds, fines and circulation reports", icon: Library },
    { key: "lab", title: "Lab & Asset Inventory", desc: "Lab equipment, consumables, bookings for practicals and breakage charges", icon: FlaskConical, isNew: true },
    { key: "store", title: "Uniform & Store", desc: "Uniform and store SKUs, bulk import, issues billed to the fee account", icon: Shirt, isNew: true },
  ] },
  { id: "ops-safety", title: "Health, safety & front office", description: "Sick room, attendance devices, visitors and the reception desk", items: [
    { key: "health", title: "Health Tracker", desc: "Sick-room visits with vitals, follow-ups, medical alerts and parent notes", icon: HeartPulse },
    { key: "biometric", title: "Biometric, RFID & Face", desc: "Attendance terminals, punches, enrolment roster and raw device log", icon: Fingerprint },
    { key: "visitor", title: "Visitor Entry", desc: "Check-in with ID, printed visitor badge, pre-registration and check-out", icon: DoorOpen },
    { key: "frontdesk", title: "Front Desk", desc: "Appointments, call log, postal inward/outward, lost & found and early pickup", icon: ConciergeBell },
  ] },
];

export function OperationsHub() {
  const { navigate } = useApp() as any;
  const { data } = useOx<any>("/hub");
  const cards = data?.cards || {};
  const open = (m: M) => navigate("operations", m.key, undefined, m.title);
  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-2xl border border-[#1B2B6E] bg-[linear-gradient(135deg,#0B1020_0%,#1B2B6E_62%,#263FA8_100%)] px-6 py-5 text-white">
        <div aria-hidden className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-white/60">Operations</div>
            <h1 className="mt-0.5 text-[22px] font-bold tracking-[-0.02em]">Run the campus from one place</h1>
            <p className="mt-1 max-w-2xl text-[13px] text-white/75">Ten connected modules over your real students, staff and fee accounts — every pass, receipt and sheet prints from here.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[["Live trips", cards.transport?.b], ["Beds", cards.hostel?.a], ["Canteen", cards.canteen?.a], ["Visitors", cards.visitor?.a]].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-white/15 bg-white/10 px-3 py-2"><div className="text-[10px] font-bold uppercase tracking-[0.1em] text-white/60">{k}</div><div className="text-[13.5px] font-bold">{v ?? "…"}</div></div>
            ))}
          </div>
        </div>
      </div>

      {data?.alerts?.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3">
          <div className="mb-1.5 flex items-center gap-2 text-[12.5px] font-bold text-amber-900"><Sparkles className="h-3.5 w-3.5" />Needs attention today</div>
          <div className="flex flex-wrap gap-1.5">
            {data.alerts.slice(0, 8).map((a: any, i: number) => (
              <button key={i} onClick={() => navigate("operations", a.module, undefined, a.module)} className={cn("inline-flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-1 text-[11.5px] font-medium hover:shadow", a.tone === "red" ? "border-red-200 text-red-700" : "border-amber-200 text-amber-800")}>
                <AlertTriangle className="h-3 w-3" />{a.text}
              </button>
            ))}
          </div>
        </div>
      )}

      <SectionJump items={GROUPS.map(g => ({ id: g.id, label: g.title }))} />
      {GROUPS.map(g => (
        <CardSection key={g.id} id={g.id} title={g.title} description={g.description}>
          {g.items.map(m => (
            <button key={m.key} onClick={() => open(m)} className="group relative flex h-full min-h-[200px] w-full flex-col items-start overflow-hidden rounded-2xl border border-[#E2E6EF] bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C9D0E6] hover:shadow-[0_10px_24px_rgba(30,42,120,0.10)]">
              <div className="flex w-full items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#EEF1F7] text-[#1E2A78] shadow-[0_1px_2px_rgba(15,23,42,0.08),0_2px_8px_rgba(15,23,42,0.07)] transition-colors group-hover:from-[#1A2C80] group-hover:to-[#0B1A5C] group-hover:text-white"><m.icon className="h-[18px] w-[18px]" strokeWidth={1.9} /></div>
                {m.isNew && <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#263FA8]">New</span>}
              </div>
              <div className="mt-3.5 text-[14px] font-bold leading-tight tracking-[-0.03em] text-[#0B1020]">{m.title}</div>
              <div className="mt-2 line-clamp-2 text-[13px] leading-[1.4] text-[#475569]">{m.desc}</div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {[cards[m.key]?.a, cards[m.key]?.b].filter(Boolean).map((t: string) => <span key={t} className="rounded-md bg-[#F3F5FB] px-1.5 py-0.5 text-[11px] font-semibold text-[#334155]">{t}</span>)}
              </div>
              <div className="mt-auto w-full pt-3"><div className="flex border-t border-[#E2E8F0] pt-[11px]"><span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#1E2A78] transition-all group-hover:gap-2">Open module<ArrowRight className="h-3 w-3" strokeWidth={2.4} /></span></div></div>
            </button>
          ))}
        </CardSection>
      ))}
    </div>
  );
}
