"use client";
// Attendance — registers list, mark attendance form (persisted), session detail + review
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardCheck, ClipboardList, ChevronLeft, ChevronRight, Save, CheckCircle2,
  XCircle, ArrowRight, Users, CalendarDays, CheckCheck, UserCheck,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, StatusPill, Avatar } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ------------------------------ Registers list ------------------------------ */
export function AttendanceView() {
  const { drill } = useApp();
  const [page, setPage] = useState(1);
  const [date, setDate] = useState("2026-10-14");
  const [status, setStatus] = useState("all");
  const limit = 15;

  const { data, isLoading } = useQuery({
    queryKey: ["att-sessions", page, date, status],
    queryFn: () => api<any>(`/attendance/sessions?page=${page}&limit=${limit}` +
      `&date=${date || ""}&status=${status === "all" ? "" : status}`),
    placeholderData: (p) => p,
  });

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Attendance"
        description="Daily class registers submitted by teachers. Every submission is stored in the database and appears instantly on the dashboard for HOD / Principal review."
        actions={
          <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 gap-1.5" onClick={() => drill(
            { module: "attendance", view: "mark" },
            { label: "Mark Attendance", route: { module: "attendance", view: "mark" } }
          )}>
            <ClipboardCheck className="h-4 w-4" /> Mark attendance
          </Button>
        }
      />

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-slate-400" />
          <Input type="date" className="rounded-xl h-10 w-[170px]" value={date} onChange={(e) => { setDate(e.target.value); setPage(1); }} />
        </div>
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="w-[160px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="SUBMITTED">Submitted (pending)</SelectItem>
            <SelectItem value="APPROVED">Approved</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex-1" />
        <TodayCounter />
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-5 space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : (
          <>
            <div className="overflow-x-auto learnx-scroll">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
                    {["Date", "Class", "Submitted by", "Present", "Absent", "Late", "Status", ""].map((h) => (
                      <th key={h} className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data?.rows?.length === 0 && (
                    <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">No registers found for this filter. Teachers submit registers from the "Mark attendance" screen.</td></tr>
                  )}
                  {data?.rows?.map((s: any) => (
                    <tr key={s.id} className="border-b border-slate-50 hover:bg-indigo-50/40 transition-colors">
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmtDate(s.session_date)}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-100 text-indigo-700 text-[11.5px] font-semibold">
                          {s.grade}-{s.section}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{s.teacher || "—"}</td>
                      <td className="px-4 py-3"><span className="text-emerald-600 font-semibold tabular-nums">{s.present}</span><span className="text-slate-400 text-[11px]">/{s.total}</span></td>
                      <td className="px-4 py-3 text-red-600 font-semibold tabular-nums">{s.absent}</td>
                      <td className="px-4 py-3 text-amber-600 font-semibold tabular-nums">{s.late}</td>
                      <td className="px-4 py-3"><StatusPill status={s.status} /></td>
                      <td className="px-4 py-3">
                        <button
                          className="text-indigo-600 hover:text-indigo-700 font-semibold text-[12.5px] inline-flex items-center gap-1"
                          onClick={() => drill(
                            { module: "attendance", view: "session", id: s.id },
                            { label: `${s.grade}-${s.section} · ${fmtDate(s.session_date)}`, route: { module: "attendance", view: "session", id: s.id } }
                          )}
                        >
                          Review <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100">
              <p className="text-[12.5px] text-slate-500">{data?.total ?? 0} registers</p>
              <div className="flex items-center gap-1.5">
                <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /> Prev</Button>
                <span className="text-[12.5px] text-slate-600 px-2 tabular-nums">Page {page} / {data?.pages || 1}</span>
                <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={!!data && page >= data.pages} onClick={() => setPage(page + 1)}>Next <ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function TodayCounter() {
  const { data } = useQuery({ queryKey: ["attendance", "today"], queryFn: () => api<any>("/attendance/today") });
  if (!data) return null;
  return (
    <div className="flex items-center gap-2 text-[12.5px] text-slate-500">
      <span className="w-2 h-2 rounded-full bg-emerald-500" />
      Today: <b className="text-slate-700">{data.counts.submitted}</b> submitted · <b className="text-amber-600">{data.counts.pendingReview}</b> awaiting review · <b className="text-slate-700">{data.counts.notSubmitted}</b> pending
    </div>
  );
}

/* ------------------------------ Mark attendance ------------------------------ */
const STATUS_OPTS = [
  { key: "PRESENT", label: "P", cls: "bg-emerald-500 text-white", active: "bg-emerald-500 text-white" },
  { key: "ABSENT", label: "A", cls: "bg-red-500 text-white", active: "bg-red-500 text-white" },
  { key: "LATE", label: "L", cls: "bg-amber-500 text-white", active: "bg-amber-500 text-white" },
  { key: "EXCUSED", label: "E", cls: "bg-blue-500 text-white", active: "bg-blue-500 text-white" },
];

export function MarkAttendance() {
  const qc = useQueryClient();
  const presetSection = useApp((s) => s.route.extra?.sectionId);
  const [sectionId, setSectionId] = useState<string>(presetSection ? String(presetSection) : "");
  const [date, setDate] = useState("2026-10-14");
  const [records, setRecords] = useState<Record<number, string>>({});
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: facets } = useQuery({ queryKey: ["students-facets"], queryFn: () => api<any>("/students/facets") });
  const { data: roster, isLoading } = useQuery({
    queryKey: ["att-roster", sectionId, date],
    queryFn: () => api<any>(`/attendance/roster?section_id=${sectionId}&date=${date}`),
    enabled: !!sectionId,
  });

  const grouped: Record<string, any[]> = {};
  for (const s of facets?.sections || []) {
    const g = (facets?.grades || []).find((x: any) => x.id === s.grade_id);
    const gName = g?.name || `Grade ${s.level}`;
    (grouped[gName] = grouped[gName] || []).push(s);
  }

  const statusFor = (s: any) => records[s.id] ?? s.attendance_status ?? null;

  const setAll = (st: string) => {
    const next: Record<number, string> = {};
    for (const s of roster?.students || []) next[s.id] = st;
    setRecords(next);
  };

  const submit = async () => {
    if (!sectionId || !roster) return;
    const payload = roster.students
      .filter((s: any) => statusFor(s))
      .map((s: any) => ({ student_id: s.id, status: statusFor(s) }));
    if (payload.length === 0) {
      toast({ title: "No attendance marked", description: "Mark at least one student.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ session_id: number; counts: any }>("/attendance/submit", {
        method: "POST",
        body: { section_id: Number(sectionId), date, records: payload, remarks },
      });
      toast({
        title: "Register submitted",
        description: `${res.counts.PRESENT} present · ${res.counts.ABSENT} absent · ${res.counts.LATE} late — visible on the dashboard for review.`,
      });
      qc.invalidateQueries({ queryKey: ["att-sessions"] });
      qc.invalidateQueries({ queryKey: ["attendance", "today"] });
      qc.invalidateQueries({ queryKey: ["att-roster"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      setRecords({});
      setRemarks("");
    } catch (e: any) {
      toast({ title: "Submit failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const counts = (roster?.students || []).reduce(
    (acc: any, s: any) => { const st = statusFor(s); if (st) acc[st] = (acc[st] || 0) + 1; return acc; },
    { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 } as Record<string, number>
  );

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Mark attendance"
        description="Select a class and date, mark each student, then submit the register. Submissions replace previous entries for the same day and are stored permanently."
      />

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <Select value={sectionId} onValueChange={(v) => { setSectionId(v); setRecords({}); }}>
          <SelectTrigger className="w-[260px] rounded-xl h-10"><SelectValue placeholder="Select class section" /></SelectTrigger>
          <SelectContent>
            {Object.entries(grouped).map(([gName, secs]) => (
              <div key={gName}>
                <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">{gName}</p>
                {secs.map((s) => <SelectItem key={s.id} value={String(s.id)}>Section {s.name}</SelectItem>)}
              </div>
            ))}
          </SelectContent>
        </Select>
        <Input type="date" className="rounded-xl h-10 w-[170px]" value={date} onChange={(e) => { setDate(e.target.value); setRecords({}); }} />
        {roster?.session && (
          <span className="text-[12.5px] text-slate-500">
            Existing register: <StatusPill status={roster.session.status} /> — editing will resubmit it
          </span>
        )}
      </div>

      {!sectionId ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 py-16 flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-500"><ClipboardList className="h-6 w-6" /></div>
          <h3 className="mt-4 text-base font-semibold text-slate-800">Pick a class to begin</h3>
          <p className="mt-2 text-sm text-slate-500 max-w-md">Choose a section and date above — the student roster loads from the database with any existing attendance.</p>
        </div>
      ) : isLoading ? (
        <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
      ) : (
        <>
          {/* quick actions */}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="rounded-xl gap-1.5 h-9" onClick={() => setAll("PRESENT")}><UserCheck className="h-4 w-4 text-emerald-600" /> Mark all present</Button>
            {(["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const).map((k) => (
              <span key={k} className="text-[12px] font-semibold text-slate-500 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                {k[0]}: <b className="tabular-nums">{counts[k]}</b>
              </span>
            ))}
            <span className="text-[12px] text-slate-400">{roster.students.length} students</span>
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-[14px] font-semibold text-slate-800">
                {roster.section.grade} · Section {roster.section.name} — {fmtDate(date)}
                <span className="ml-2 font-normal text-slate-400">Class teacher: {roster.section.class_teacher || "—"}</span>
              </h3>
            </div>
            <div className="max-h-[560px] overflow-y-auto learnx-scroll">
              {roster.students.map((s: any) => {
                const st = statusFor(s);
                return (
                  <div key={s.id} className="flex items-center gap-3 px-5 py-2.5 border-b border-slate-50 last:border-0">
                    <span className="w-8 text-slate-400 text-[12px] tabular-nums">#{s.roll_no}</span>
                    <Avatar name={s.full_name} color={s.photo_color} size={32} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[13.5px] font-semibold text-slate-800 truncate">{s.full_name}</p>
                      <p className="text-[11.5px] text-slate-400">{s.house} house</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {STATUS_OPTS.map((o) => (
                        <button
                          key={o.key}
                          onClick={() => setRecords((r) => ({ ...r, [s.id]: st === o.key && r[s.id] ? "" : o.key }))}
                          className={cn(
                            "w-9 h-9 rounded-xl text-[13px] font-bold transition-all border",
                            st === o.key
                              ? o.active + " border-transparent scale-105 shadow"
                              : "bg-white border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600"
                          )}
                          title={o.key[0] + o.key.slice(1).toLowerCase()}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="px-5 py-4 border-t border-slate-100 space-y-3">
              <Textarea rows={2} placeholder="Remarks for this register (optional) — e.g. 3 students on sports duty..." value={remarks} onChange={(e) => setRemarks(e.target.value)} className="rounded-xl" />
              <div className="flex items-center justify-between">
                <p className="text-[12px] text-slate-400 flex items-center gap-1.5"><CheckCheck className="h-3.5 w-3.5 text-emerald-500" /> {Object.values(counts).reduce((a, b) => a + b, 0)} of {roster.students.length} marked</p>
                <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 gap-1.5" onClick={submit} disabled={busy}>
                  <Save className="h-4 w-4" /> {busy ? "Submitting..." : "Submit register"}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------ Session detail ------------------------------ */
export function SessionDetail({ id }: { id: number }) {
  const qc = useQueryClient();
  const { go } = useApp();
  const { data, isLoading } = useQuery({
    queryKey: ["att-session", id],
    queryFn: () => api<any>(`/attendance/sessions/${id}`),
  });

  const review = async (action: "APPROVED" | "REJECTED") => {
    try {
      await api(`/attendance/sessions/${id}/review`, { method: "POST", body: { action } });
      toast({ title: action === "APPROVED" ? "Register approved" : "Register rejected", description: action === "APPROVED" ? "Counts are now locked into official attendance records." : "The class teacher must resubmit this register." });
      qc.invalidateQueries({ queryKey: ["att-session", id] });
      qc.invalidateQueries({ queryKey: ["att-sessions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e: any) {
      toast({ title: "Review failed", description: e.message, variant: "destructive" });
    }
  };

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-6 w-64" /><Skeleton className="h-96 rounded-2xl" /></div>;
  if (!data) return null;
  const { session: s, records } = data;

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title={`${s.grade} · Section ${s.section} — ${fmtDate(s.session_date)}`}
        description={`Submitted by ${s.teacher || "—"} at ${String(s.submitted_at).slice(11, 16)} · ${s.reviewer ? `Reviewed by ${s.reviewer}` : "Awaiting review"}`}
        actions={
          s.status === "SUBMITTED" ? (
            <>
              <Button className="rounded-xl bg-emerald-600 hover:bg-emerald-700 gap-1.5" onClick={() => review("APPROVED")}>
                <CheckCircle2 className="h-4 w-4" /> Approve
              </Button>
              <Button variant="outline" className="rounded-xl text-red-600 border-red-200 hover:bg-red-50 gap-1.5" onClick={() => review("REJECTED")}>
                <XCircle className="h-4 w-4" /> Reject
              </Button>
            </>
          ) : (
            <StatusPill status={s.status} />
          )
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total", value: s.total, cls: "text-slate-700 bg-slate-100" },
          { label: "Present", value: s.present, cls: "text-emerald-700 bg-emerald-50" },
          { label: "Absent", value: s.absent, cls: "text-red-700 bg-red-50" },
          { label: "Late", value: s.late, cls: "text-amber-700 bg-amber-50" },
        ].map((c) => (
          <div key={c.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
            <p className="text-[12px] text-slate-500 font-medium">{c.label}</p>
            <p className={cn("mt-1 inline-block px-2.5 py-0.5 rounded-lg text-xl font-bold", c.cls)}>{c.value}</p>
          </div>
        ))}
      </div>

      {s.remarks && (
        <div className="bg-amber-50 border border-amber-100 rounded-2xl px-5 py-3.5 text-[13px] text-amber-800">
          <b>Remarks:</b> {s.remarks}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
          <Users className="h-4 w-4 text-indigo-500" />
          <h3 className="text-[14px] font-semibold text-slate-800">Attendance records</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {records.map((r: any) => (
            <div key={r.id} className="flex items-center gap-3 px-5 py-2.5 border-b border-r border-slate-50">
              <span className="w-8 text-slate-400 text-[12px] tabular-nums">#{r.roll_no}</span>
              <Avatar name={r.full_name} color={r.photo_color} size={30} />
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-slate-800 truncate">{r.full_name}</p>
                <p className="text-[10.5px] text-slate-400">{r.admission_no}</p>
              </div>
              <StatusPill status={r.status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
