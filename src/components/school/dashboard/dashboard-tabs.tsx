"use client";
// Dashboard tab panels — Approvals / Operations / Boardroom
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, UserPlus, CalendarClock, Bus, BookOpenCheck, ArrowRight, CheckCircle2, XCircle, Users, GraduationCap, TrendingUp, FileText, CheckCheck } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { api, inr, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { StatusPill, Avatar, EmptyState } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-50 last:border-0 hover:bg-slate-50/60 transition-colors">{children}</div>;
}

/* ------------------------------- APPROVALS ------------------------------- */
export function ApprovalsTab() {
  const qc = useQueryClient();
  const { drill, go } = useApp();
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", "approvals"],
    queryFn: () => api<any>("/dashboard/approvals"),
  });

  const act = async (id: number, status: string, enroll = false, name = "") => {
    try {
      const res = await api<any>(`/admissions/${id}/status`, { method: "PATCH", body: { status, enroll } });
      toast({
        title: `Application ${status.toLowerCase()}`,
        description: res.enrolled_student
          ? `${name} enrolled to ${res.enrolled_student.section_label} (${res.enrolled_student.admission_no})`
          : `${name} moved to ${status}.`,
      });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["admissions"] });
    } catch (e: any) {
      toast({ title: "Action failed", description: e.message, variant: "destructive" });
    }
  };

  const reviewLeave = async (id: number, action: "APPROVED" | "REJECTED", teacher: string) => {
    try {
      await api(`/staff/leave/${id}`, { method: "PATCH", body: { status: action } }).catch(() => {});
      toast({ title: `Leave ${action.toLowerCase()}`, description: `${teacher}'s leave request was ${action.toLowerCase()}.` });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch {
      toast({ title: "Action failed", variant: "destructive" });
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
      </div>
    );
  }

  const admissions = data?.admissions || [];
  const leaves = data?.leaves || [];
  const registers = data?.pendingRegisters || [];

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Pending admission applications */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-indigo-500" /> Admission applications awaiting action
            <span className="text-[11px] font-bold text-indigo-600 bg-indigo-50 rounded-md px-1.5 py-0.5">{admissions.length}</span>
          </h3>
          <Button variant="ghost" size="sm" className="text-indigo-600 hover:text-indigo-700 h-8 gap-1" onClick={() => go({ module: "admissions" })}>
            Open Admissions <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="max-h-[340px] overflow-y-auto learnx-scroll">
          {admissions.length === 0 && <p className="py-10 text-center text-sm text-slate-400">No applications pending. All caught up!</p>}
          {admissions.slice(0, 10).map((a: any) => (
            <Row key={a.id}>
              <Avatar name={a.student_name} color={a.flag === "FAST_TRACK" ? "#f97316" : a.flag === "SCHOLARSHIP" ? "#8b5cf6" : "#6366f1"} size={34} />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800 truncate">
                  {a.student_name}
                  {a.flag !== "REGULAR" && (
                    <span className={`ml-2 text-[10px] font-bold uppercase tracking-wide ${a.flag === "FAST_TRACK" ? "text-orange-600" : "text-violet-600"}`}>
                      {(a.flag || "NEW").replace(/_/g, " ")}
                    </span>
                  )}
                </p>
                <p className="text-[12px] text-slate-500 truncate">
                  {a.grade_name} · {a.application_no} · Guardian: {a.guardian_name} · Applied {fmtDate(a.applied_at)}
                </p>
              </div>
              <StatusPill status={a.status} className="hidden sm:inline-flex" />
              <div className="flex items-center gap-1.5">
                {a.status === "NEW" && (
                  <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => act(a.id, "REVIEW", false, a.student_name)}>
                    Review
                  </Button>
                )}
                {a.status === "REVIEW" && (
                  <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => act(a.id, "INTERVIEW", false, a.student_name)}>
                    Interview
                  </Button>
                )}
                {a.status === "INTERVIEW" && (
                  <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => act(a.id, "OFFERED", false, a.student_name)}>
                    Offer
                  </Button>
                )}
                {a.status === "OFFERED" && (
                  <>
                    <Button size="sm" className="h-8 text-xs bg-indigo-800 hover:bg-indigo-900" onClick={() => act(a.id, "ACCEPTED", true, a.student_name)}>
                      Accept & Enroll
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 text-xs text-red-600 hover:text-red-700" onClick={() => act(a.id, "REJECTED", false, a.student_name)}>
                      Decline
                    </Button>
                  </>
                )}
                {(a.status === "NEW" || a.status === "REVIEW") && (
                  <Button size="sm" variant="ghost" className="h-8 text-xs text-red-600 hover:text-red-700" onClick={() => act(a.id, "REJECTED", false, a.student_name)}>
                    Reject
                  </Button>
                )}
              </div>
            </Row>
          ))}
        </div>
      </div>

      {/* Leave requests */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-amber-500" /> Staff leave requests
            <span className="text-[11px] font-bold text-amber-600 bg-amber-50 rounded-md px-1.5 py-0.5">{leaves.length}</span>
          </h3>
        </div>
        {leaves.length === 0 && <p className="py-8 text-center text-sm text-slate-400">No pending leave requests.</p>}
        {leaves.slice(0, 5).map((l: any) => (
          <Row key={l.id}>
            <Avatar name={l.teacher} color="#f59e0b" size={34} />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold text-slate-800 truncate">{l.teacher} <span className="font-normal text-slate-500">· {l.designation}, {l.department}</span></p>
              <p className="text-[12px] text-slate-500 truncate">{l.leave_type} · {fmtDate(l.from_date)} → {fmtDate(l.to_date)} · {l.reason}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="sm" className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700" onClick={() => reviewLeave(l.id, "APPROVED", l.teacher)}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
              </Button>
              <Button size="sm" variant="outline" className="h-8 text-xs text-red-600 border-red-200 hover:bg-red-50" onClick={() => reviewLeave(l.id, "REJECTED", l.teacher)}>
                <XCircle className="h-3.5 w-3.5" /> Reject
              </Button>
            </div>
          </Row>
        ))}
      </div>

      {/* Attendance registers pending review */}
      {registers.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100">
            <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-indigo-500" /> Attendance registers pending review
              <span className="text-[11px] font-bold text-indigo-600 bg-indigo-50 rounded-md px-1.5 py-0.5">{registers.length}</span>
            </h3>
          </div>
          {registers.slice(0, 5).map((s: any) => (
            <Row key={s.id}>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800">{s.grade}-{s.section} <span className="font-normal text-slate-500">· {fmtDate(s.session_date)} · {s.teacher}</span></p>
                <p className="text-[12px] text-slate-500">{s.present} present · {s.absent} absent · {s.late} late of {s.total}</p>
              </div>
              <Button size="sm" variant="outline" className="h-8 text-xs"
                onClick={() => {
                  go({ module: "attendance" });
                  setTimeout(() => drill(
                    { module: "attendance", view: "session", id: s.id },
                    { label: `${s.grade}-${s.section} Register`, route: { module: "attendance", view: "session", id: s.id } }
                  ), 10);
                }}>
                Review <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Row>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------- OPERATIONS ------------------------------- */
export function OperationsTab() {
  const { go } = useApp();
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", "operations"],
    queryFn: () => api<any>("/dashboard/operations"),
  });
  if (isLoading) return <div className="space-y-3">{[1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}</div>;
  if (!data) return null;

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: "Registers submitted today", value: `${data.registersSubmitted} / 58`, icon: ClipboardCheck, color: "text-indigo-600 bg-indigo-50" },
          { label: "Sections pending register", value: String(data.registersPending), icon: Users, color: "text-amber-600 bg-amber-50" },
          { label: "UT-2 marks pending entry", value: `${data.markEntryPending} classes`, icon: BookOpenCheck, color: "text-rose-600 bg-rose-50" },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex items-center gap-4">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${s.color}`}><s.icon className="h-5 w-5" /></div>
            <div>
              <p className="text-[12.5px] text-slate-500 font-medium">{s.label}</p>
              <p className="text-xl font-bold text-slate-900 mt-0.5">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Bus trips */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2">
            <Bus className="h-4 w-4 text-rose-500" /> Afternoon bus trips — today
          </h3>
          <Button variant="ghost" size="sm" className="text-indigo-600 h-8 gap-1" onClick={() => go({ module: "operations" })}>
            All operations <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
        {data.trips.filter((t: any) => t.shift === "AFTERNOON").map((t: any) => (
          <Row key={t.id}>
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"><Bus className="h-4.5 w-4.5 h-[18px] w-[18px]" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold text-slate-800 truncate">{t.route_name} <span className="font-normal text-slate-400">· {t.vehicle_no}</span></p>
              <p className="text-[12px] text-slate-500">Driver {t.driver} · {t.students_onboard} students · dep {t.departure} · ETA {t.eta}</p>
            </div>
            <StatusPill status={t.status} />
          </Row>
        ))}
      </div>

      {/* Upcoming exams + LMS assignments due */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100">
            <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><FileText className="h-4 w-4 text-indigo-500" /> Exam calendar</h3>
          </div>
          {data.upcomingExams.map((e: any) => (
            <Row key={e.id}>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800">{e.name} <span className="font-normal text-slate-400">· {e.term}</span></p>
                <p className="text-[12px] text-slate-500">{fmtDate(e.start_date)} → {fmtDate(e.end_date)}</p>
              </div>
              <StatusPill status={e.status} />
            </Row>
          ))}
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100">
            <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><BookOpenCheck className="h-4 w-4 text-emerald-500" /> Assignments due soon</h3>
          </div>
          {data.lmsDue.length === 0 && <p className="py-8 text-center text-sm text-slate-400">No assignments due.</p>}
          {data.lmsDue.map((l: any, i: number) => (
            <Row key={i}>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-slate-800 truncate">{l.title}</p>
                <p className="text-[12px] text-slate-500">{l.grade}-{l.section} · {l.subject} · due {fmtDate(l.due_date)}</p>
              </div>
            </Row>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- BOARDROOM ------------------------------- */
export function BoardroomTab() {
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", "boardroom"],
    queryFn: () => api<any>("/dashboard/boardroom"),
  });
  if (isLoading) return <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>;
  if (!data) return null;

  const maxEnroll = Math.max(...data.enrollmentByGrade.map((g: any) => g.students), 1);
  const months = data.finance.map((f: any) => f.m);
  const maxFin = Math.max(...data.finance.map((f: any) => f.collected), 1);

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Enrollment by grade */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><GraduationCap className="h-4 w-4 text-indigo-500" /> Enrollment by grade</h3>
          <div className="mt-4 flex items-end gap-1.5 h-36">
            {data.enrollmentByGrade.map((g: any) => (
              <div key={g.grade} className="flex-1 flex flex-col items-center gap-1 h-full group min-w-0">
                <span className="text-[9.5px] font-semibold text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity">{g.students}</span>
                <div className="flex-1 w-full flex items-end">
                  <div
                    className="w-full rounded-t-md bg-indigo-500/80 group-hover:bg-indigo-600 transition-colors"
                    style={{ height: `${Math.max(4, (g.students / maxEnroll) * 100)}%` }}
                  />
                </div>
                <span className="text-[9.5px] text-slate-400 font-medium">{g.grade.replace("Grade ", "G")}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Fee collection trend */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><IndianRupee className="h-4 w-4 text-emerald-500" /> Fee collection by month</h3>
          <div className="mt-4 flex items-end gap-3 h-36">
            {data.finance.map((f: any) => (
              <div key={f.m} className="flex-1 flex flex-col items-center gap-1 h-full group min-w-0">
                <span className="text-[10px] font-semibold text-slate-600">{inr(f.collected, { compact: true })}</span>
                <div className="flex-1 w-full flex items-end">
                  <div className="w-full max-w-[64px] mx-auto rounded-t-md bg-emerald-500/80 group-hover:bg-emerald-600 transition-colors" style={{ height: `${Math.max(4, (f.collected / maxFin) * 100)}%` }} />
                </div>
                <span className="text-[10px] text-slate-400 font-medium">{f.m.slice(5)}/{f.m.slice(2, 4)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Attendance by grade */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><CheckCheck className="h-4 w-4 text-emerald-500" /> Attendance (30d)</h3>
          <div className="mt-3 space-y-2">
            {data.attendanceByGrade.map((g: any) => (
              <div key={g.grade} className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 w-8 shrink-0">{g.grade.replace("Grade ", "G")}</span>
                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className={`h-full rounded-full ${g.pct >= 90 ? "bg-emerald-500" : g.pct >= 85 ? "bg-amber-400" : "bg-red-400"}`} style={{ width: `${g.pct}%` }} />
                </div>
                <span className="text-[11px] font-semibold text-slate-600 w-9 text-right tabular-nums">{g.pct}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Mid-term performance by grade */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><TrendingUp className="h-4 w-4 text-indigo-500" /> Mid-term avg by grade</h3>
          <div className="mt-3 space-y-2">
            {data.perfByGrade.filter((g: any) => g.avg_pct).map((g: any) => (
              <div key={g.grade} className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 w-8 shrink-0">{g.grade.replace("Grade ", "G")}</span>
                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-indigo-500" style={{ width: `${g.avg_pct}%` }} />
                </div>
                <span className="text-[11px] font-semibold text-slate-600 w-9 text-right tabular-nums">{g.avg_pct}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Admissions pipeline */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><UserPlus className="h-4 w-4 text-violet-500" /> Admissions pipeline</h3>
          <div className="mt-3 space-y-2">
            {data.pipelineByStage.sort((a: any, b: any) => b.n - a.n).map((s: any) => (
              <div key={s.status} className="flex items-center justify-between text-[12.5px]">
                <StatusPill status={s.status} />
                <span className="font-bold text-slate-700 tabular-nums">{s.n}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Outstanding by grade */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100">
          <h3 className="text-[14px] font-semibold text-slate-800">Outstanding fees by grade</h3>
        </div>
        <div className="p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {data.outstandingByGrade.map((g: any) => (
            <div key={g.grade} className="rounded-xl bg-red-50/60 border border-red-100 px-3 py-2.5">
              <p className="text-[11px] font-semibold text-red-500">{g.grade}</p>
              <p className="text-[15px] font-bold text-red-700 mt-0.5">{inr(g.outstanding, { compact: true })}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
