"use client";
// Class Attendance — daily student registers (grade → section) and staff registers
// (department / subject / role). Mark → save the live register → submit to HOD /
// Principal (students — absentees get automatic parent alerts, previewable) or to
// the HR team (staff — feeds LOP / payroll). AI Attendance Intelligence: pattern
// radar, attendance weather, streaks, risk bands against the CBSE 75% line.
import * as React from "react";
import { CalendarCheck, ClipboardCheck, Users, UserCog, ArrowRight } from "lucide-react";
import { useApp } from "@/lib/school/store";
import { Hero, TabBar, Banner } from "../shared";
import { StudentRegister } from "./class-attendance-students";
import { StaffRegister } from "./class-attendance-staff";

export const TODAY = () => new Date().toISOString().slice(0, 10);

/* ---------------- shared mark vocabulary ---------------- */
export const MARKS = [
  { key: "present", label: "Present", short: "P", cls: "bg-emerald-600 border-emerald-600 text-white" },
  { key: "absent", label: "Absent", short: "A", cls: "bg-red-600 border-red-600 text-white" },
  { key: "half_day", label: "Half day", short: "HD", cls: "bg-slate-500 border-slate-500 text-white" },
  { key: "late", label: "Late", short: "L", cls: "bg-amber-500 border-amber-500 text-white" },
  { key: "leave", label: "Leave", short: "LV", cls: "bg-violet-600 border-violet-600 text-white" },
] as const;
export type MarkKey = (typeof MARKS)[number]["key"];
/** Stored forms the backend normalises (normKey) — students use "Half-day", staff "Half Day". */
export const STUDENT_LABEL: Record<string, string> = { present: "Present", absent: "Absent", half_day: "Half-day", late: "Late", leave: "Leave" };
export const STAFF_LABEL: Record<string, string> = { present: "Present", absent: "Absent", half_day: "Half Day", late: "Late", leave: "Leave" };
export const MARK_TONE: Record<string, string> = {
  present: "bg-emerald-50 text-emerald-700 border-emerald-200",
  absent: "bg-red-50 text-red-700 border-red-200",
  half_day: "bg-slate-100 text-slate-700 border-slate-300",
  late: "bg-amber-50 text-amber-700 border-amber-200",
  leave: "bg-violet-50 text-violet-700 border-violet-200",
  not_marked: "bg-slate-50 text-slate-400 border-slate-200",
};
export const RISK_TONE: Record<string, string> = {
  on_track: "bg-emerald-100 text-emerald-700 border-emerald-200",
  good: "bg-lime-100 text-lime-700 border-lime-200",
  watch: "bg-amber-100 text-amber-700 border-amber-200",
  at_risk: "bg-orange-100 text-orange-700 border-orange-200",
  critical: "bg-red-100 text-red-700 border-red-200",
  new: "bg-slate-100 text-slate-600 border-slate-200",
};
export const WEATHER_TONE: Record<string, string> = {
  emerald: "bg-emerald-50 border-emerald-200 text-emerald-700",
  lime: "bg-lime-50 border-lime-200 text-lime-700",
  amber: "bg-amber-50 border-amber-200 text-amber-800",
  orange: "bg-orange-50 border-orange-200 text-orange-700",
  red: "bg-red-50 border-red-200 text-red-700",
  slate: "bg-slate-50 border-slate-200 text-slate-500",
};

/* Small status button row used by both registers. */
export function MarkButtons({ value, onChange, disabled }: { value: string | null; onChange: (k: MarkKey | null) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-1">
      {MARKS.map((m) => (
        <button
          key={m.key}
          type="button"
          disabled={disabled}
          title={m.label}
          onClick={() => onChange(value === m.key ? null : m.key)}
          className={`h-8 min-w-[34px] rounded-lg border px-1.5 text-[11.5px] font-bold transition-all disabled:opacity-50 ${
            value === m.key ? `${m.cls} scale-105 shadow-sm` : "border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600"
          }`}
        >
          {m.short}
        </button>
      ))}
    </div>
  );
}

export function MarkChip({ k, label }: { k: string; label?: string }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${MARK_TONE[k] || MARK_TONE.not_marked}`}>{label || (k === "not_marked" ? "Not marked" : MARKS.find((m) => m.key === k)?.label)}</span>;
}

/* Client-side CSV download (used by register + download-centre reports). */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: any) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* School letterhead shared by every printable register/report. */
export function ReportLetterhead({ school, right }: { school: any; right?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b-2 border-[#172B55] pb-3">
      <div>
        <div className="text-[19px] font-black leading-tight text-[#172B55]">{school?.school_name || "Silver Oak High School"}</div>
        <div className="mt-0.5 text-[10.5px] text-slate-600">
          {[school?.campus_address, school?.city].filter(Boolean).join(", ")} · {school?.primary_board ? `${school.primary_board} affiliated` : ""}
        </div>
        <div className="text-[10.5px] text-slate-500">{school?.official_phone} · {school?.official_email}</div>
      </div>
      {right && <div className="shrink-0 text-right text-[10.5px] text-slate-600">{right}</div>}
    </div>
  );
}

export function SignatureRow({ left = "Class Teacher", mid = "HOD / Principal", right = "Principal" }: { left?: string; mid?: string; right?: string }) {
  return (
    <div className="mt-10 flex items-end justify-between gap-6 text-[11px] text-slate-500">
      <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">{left}</div>
      <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">{mid}</div>
      <div className="w-24 text-center text-[10px] italic text-slate-400">school seal</div>
      <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">{right}</div>
    </div>
  );
}

/* Real outbound delivery status — one chip per channel (SMS / Email), straight from
   the alert gateways. sent=emerald, failed=red, pending/queued=amber. */
export function DeliveryChips({ deliveries, compact }: { deliveries?: any[]; compact?: boolean }) {
  if (!deliveries || !deliveries.length)
    return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700" title="Outbound dispatch in progress — reopen the report to refresh">SMS/EMAIL · SENDING…</span>;
  const tone = (s: string) => s === "sent" ? "bg-emerald-50 text-emerald-700" : s === "failed" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700";
  const label = (d: any) => `${d.channel.toUpperCase()} · ${d.status === "sent" ? "SENT" : d.status === "failed" ? "FAILED" : "PENDING GATEWAY"}`;
  const title = (d: any) => `${d.provider || "—"}${d.provider_ref ? ` · ref ${d.provider_ref}` : ""}${d.error ? ` · ${d.error}` : ""}${d.sent_at ? ` · ${String(d.sent_at).replace("T", " ").slice(0, 16)}` : ""}`;
  if (compact) {
    const best = deliveries.find((d) => d.status === "sent");
    return <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${tone(best ? "sent" : deliveries[0]?.status)}`} title={deliveries.map(title).join("  |  ")}>{best ? "EMAIL ✓ SENT" : (deliveries[0]?.status || "").toUpperCase()}</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {deliveries.map((d: any, i: number) => (
        <span key={i} className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${tone(d.status)}`} title={title(d)}>{label(d)}</span>
      ))}
    </span>
  );
}

/* ================= module shell ================= */
export function ClassAttendanceView({ prefill }: { prefill?: any } = {}) {
  const n = useApp((s) => s.navigate);
  const [tab, setTab] = React.useState<string>(prefill?.tab === "staff" ? "staff" : "students");
  return (
    <div className="space-y-4">
      <Hero
        title="Class Attendance"
        subtitle="Daily live registers — students by class, staff by department / subject / role · reports, parent alerts & HR submissions"
        icon={CalendarCheck}
        action={
          <button onClick={() => n("reports", "attendance")} className="inline-flex items-center gap-1.5 rounded-xl border border-lx-border bg-white px-3.5 py-2 text-[12.5px] font-semibold text-lx-primary shadow-sm hover:border-[#B9C8EA]">
            <ClipboardCheck className="h-4 w-4" /> Attendance Management <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      />
      <Banner tone="ai" title="AI Attendance Intelligence">
        Every register surfaces the class attendance weather, per-student risk bands against the CBSE 75% eligibility line, streak leaders and the
        AI Pattern Radar (weekday absence clustering, slipping/improving trajectories, consecutive-absence runs) — insights other ERPs don't give at mark time.
      </Banner>
      <TabBar
        tabs={[
          { key: "students", label: "Class register (students)" },
          { key: "staff", label: "Staff register (HR)" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "students" ? <StudentRegister prefill={prefill} /> : <StaffRegister prefill={prefill} />}
    </div>
  );
}
