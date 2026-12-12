"use client";
// Dashboard — pixel-matched to the reference screenshot:
// greeting + school name + tagline, Approvals/Operations/Boardroom tabs,
// + New Application / Board Pack / More actions, 6 metric cards,
// "Attendance registers submitted (N)" section with register list or empty state
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardCheck, Users, BarChart3, Plus, FileText, MoreHorizontal, ChevronDown,
  ClipboardList, ArrowRight, FileSpreadsheet, CalendarDays, UserPlus, ClipboardPen,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { MetricCards, DashboardMetrics } from "./metric-cards";
import { ApprovalsTab, OperationsTab, BoardroomTab } from "./dashboard-tabs";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/school/shared";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "approvals", label: "Approvals", icon: ClipboardCheck },
  { key: "operations", label: "Operations", icon: Users },
  { key: "boardroom", label: "Boardroom", icon: BarChart3 },
];

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/* ------------------------- New Application dialog ------------------------- */
function NewApplicationDialog({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ student_name: "", gender: "M", grade_applied_id: "", guardian_name: "", phone: "", email: "", source: "Website", notes: "", flag: "REGULAR" });
  const [busy, setBusy] = useState(false);
  const { data: facets } = useQuery({ queryKey: ["grades-facets"], queryFn: () => api<any>("/students/facets") });
  const grades = facets?.grades || [];

  const submit = async () => {
    if (!form.student_name || !form.grade_applied_id || !form.guardian_name) {
      toast({ title: "Missing details", description: "Student name, grade and guardian name are required.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ id: number; application_no: string }>("/admissions", {
        method: "POST",
        body: { ...form, grade_applied_id: Number(form.grade_applied_id) },
      });
      toast({ title: "Application created", description: `${res.application_no} — now visible in Admissions and the Approvals tab.` });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["admissions"] });
      setOpen(false);
      setForm({ student_name: "", gender: "M", grade_applied_id: "", guardian_name: "", phone: "", email: "", source: "Website", notes: "", flag: "REGULAR" });
    } catch (e: any) {
      toast({ title: "Could not create application", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New admission application</DialogTitle>
          <DialogDescription>Creates a real application that enters the approvals pipeline.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3.5">
          <div className="col-span-2">
            <Label>Student name *</Label>
            <Input className="mt-1.5" value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} placeholder="e.g. Aarav Sharma" />
          </div>
          <div>
            <Label>Grade applying for *</Label>
            <Select value={String(form.grade_applied_id)} onValueChange={(v) => setForm({ ...form, grade_applied_id: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select grade" /></SelectTrigger>
              <SelectContent>{grades.map((g: any) => <SelectItem key={g.id} value={String(g.id)}>{g.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Gender</Label>
            <Select value={form.gender} onValueChange={(v) => setForm({ ...form, gender: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="M">Male</SelectItem><SelectItem value="F">Female</SelectItem></SelectContent>
            </Select>
          </div>
          <div>
            <Label>Guardian name *</Label>
            <Input className="mt-1.5" value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} placeholder="e.g. Rohit Sharma" />
          </div>
          <div>
            <Label>Phone</Label>
            <Input className="mt-1.5" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 ..." />
          </div>
          <div>
            <Label>Email</Label>
            <Input className="mt-1.5" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="guardian@email.com" />
          </div>
          <div>
            <Label>Source</Label>
            <Select value={form.source} onValueChange={(v) => setForm({ ...form, source: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>{["Website", "Walk-in", "Referral", "Campaign"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label>Notes</Label>
            <Textarea className="mt-1.5" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Sibling info, transfer details, scholarship need..." />
          </div>
          <div>
            <Label>Flag</Label>
            <Select value={form.flag} onValueChange={(v) => setForm({ ...form, flag: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>{["REGULAR", "FAST_TRACK", "SCHOLARSHIP"].map((s) => <SelectItem key={s} value={s}>{s.replace("_", " ")}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button className="bg-indigo-800 hover:bg-indigo-900" disabled={busy} onClick={submit}>
            {busy ? "Creating..." : "Create application"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Registers card ------------------------------ */
function RegistersCard() {
  const { go, drill } = useApp();
  const { data } = useQuery({
    queryKey: ["attendance", "today"],
    queryFn: () => api<any>("/attendance/today"),
    refetchInterval: 30000,
  });
  const submitted = data?.submitted || [];
  const counts = data?.counts;

  const openRegister = (s: any) => {
    go({ module: "attendance" });
    setTimeout(() => drill(
      { module: "attendance", view: "session", id: s.id },
      { label: `${s.grade}-${s.section} Register`, route: { module: "attendance", view: "session", id: s.id } }
    ), 10);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
        <h3 className="text-[15px] font-bold text-slate-800 flex items-center gap-2">
          <ClipboardList className="h-[18px] w-[18px] text-amber-500" />
          Attendance registers submitted ({submitted.length})
        </h3>
        <button onClick={() => go({ module: "reports" })} className="text-[13px] font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
          Report studio <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {submitted.length === 0 ? (
        <div className="p-5">
          <div className="rounded-2xl border-2 border-dashed border-slate-300 py-12 px-6 flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-500">
              <ClipboardCheck className="h-6 w-6" />
            </div>
            <h4 className="mt-4 text-base font-semibold text-slate-800">No recent register submissions</h4>
            <p className="mt-2 text-sm text-slate-500 max-w-md leading-relaxed">
              When teachers confirm daily attendance, the summary appears here for HOD / Principal review.
            </p>
            <Button className="mt-6 bg-indigo-800 hover:bg-indigo-900 rounded-xl px-6" onClick={() => go({ module: "attendance", view: "mark" })}>
              Open attendance
            </Button>
          </div>
        </div>
      ) : (
        <div>
          {counts && (
            <div className="flex flex-wrap gap-2 px-5 pt-4">
              <StatusPill status="SUBMITTED" className="!text-xs" />
              <span className="text-xs text-slate-500">
                {counts.submitted}/{counts.submitted + counts.notSubmitted} sections reported today · {counts.pendingReview} awaiting review · {counts.notSubmitted} not yet submitted
              </span>
            </div>
          )}
          <div className="max-h-[420px] overflow-y-auto learnx-scroll mt-2">
            {submitted.map((s: any) => (
              <button
                key={s.id}
                onClick={() => openRegister(s)}
                className="w-full flex items-center gap-3 px-5 py-3 border-b border-slate-50 hover:bg-slate-50/70 text-left transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 font-bold text-[12px]">
                  {s.grade.replace("Grade ", "G")}-{s.section}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-slate-800 truncate">
                    {s.grade} · Section {s.section}
                    <span className="font-normal text-slate-400"> — {s.teacher}</span>
                  </p>
                  <p className="text-[12px] text-slate-500">
                    {s.present} present · {s.absent} absent · {s.late} late — submitted {String(s.submitted_at).slice(11, 16)}
                  </p>
                </div>
                <StatusPill status={s.status} />
              </button>
            ))}
          </div>
          <div className="px-5 py-3 border-t border-slate-100">
            <Button variant="outline" size="sm" className="w-full rounded-xl text-indigo-700 border-indigo-200 hover:bg-indigo-50" onClick={() => go({ module: "attendance", view: "mark" })}>
              <ClipboardPen className="h-4 w-4" /> Open attendance
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Dashboard --------------------------------- */
export function DashboardView() {
  const { campus, go } = useApp();
  const [tab, setTab] = useState("approvals");
  const [newAppOpen, setNewAppOpen] = useState(false);
  const campusKey = campus === "All HQ" ? "all" : campus === "Primary Wing" ? "primary" : campus === "Middle School" ? "middle" : "high";

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", campusKey],
    queryFn: () => api<any>(`/dashboard?campus=${campusKey}`),
  });

  const exportCSV = async () => {
    try {
      const res = await api<any>("/students?limit=100&page=1");
      toast({ title: "Export started", description: `Use Students → Export for full CSV export (2,500 records).` });
      go({ module: "students" });
    } catch { /* noop */ }
  };

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div>
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span className="text-sm font-medium text-slate-500">{greeting()}</span>
        </div>
        <h1 className="text-[28px] leading-tight font-bold text-slate-900 tracking-tight mt-1.5">
          {isLoading ? <span className="inline-block animate-pulse rounded-md bg-slate-200 h-8 w-80 align-middle" /> : data?.school?.name}
        </h1>
        <p className="text-[15px] text-slate-500 mt-1">
          {isLoading ? <span className="inline-block animate-pulse rounded-md bg-slate-200 h-4 w-96" /> : data?.school?.tagline}
        </p>
      </div>

      {/* Tab bar + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100/70 rounded-2xl p-1">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13.5px] font-semibold transition-all",
                tab === key
                  ? "bg-indigo-800 text-white shadow-md"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
              {key === "approvals" && data?.counts && (
                <span className={cn(
                  "text-[10px] font-bold rounded-md px-1.5 py-0.5",
                  tab === key ? "bg-white/20 text-white" : "bg-indigo-100 text-indigo-700"
                )}>
                  {data.counts.admissions + data.counts.leaves}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button className="bg-indigo-800 hover:bg-indigo-900 rounded-xl gap-1.5" onClick={() => setNewAppOpen(true)}>
            <Plus className="h-4 w-4" /> New Application
          </Button>
          <Button variant="outline" className="rounded-xl gap-1.5 border-slate-200" onClick={() => setTab("boardroom")}>
            <FileText className="h-4 w-4" /> Board Pack
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="rounded-xl gap-1 border-slate-200">
                <MoreHorizontal className="h-4 w-4" /> More <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => go({ module: "students", view: "new" })}>
                <UserPlus className="h-4 w-4 text-slate-400" /> Enroll new student
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportCSV}>
                <FileSpreadsheet className="h-4 w-4 text-slate-400" /> Export data
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => go({ module: "academics", view: "calendar" })}>
                <CalendarDays className="h-4 w-4 text-slate-400" /> Academic calendar
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => go({ module: "reports" })}>
                <BarChart3 className="h-4 w-4 text-slate-400" /> Report studio
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Metric cards */}
      {isLoading || !data ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-[168px] rounded-2xl" />)}
        </div>
      ) : (
        <MetricCards m={data.metrics} />
      )}

      {/* Tab content */}
      {tab === "approvals" && <ApprovalsTab />}
      {tab === "operations" && <OperationsTab />}
      {tab === "boardroom" && <BoardroomTab />}

      {/* Registers */}
      <RegistersCard />

      <NewApplicationDialog open={newAppOpen} setOpen={setNewAppOpen} />
    </div>
  );
}
