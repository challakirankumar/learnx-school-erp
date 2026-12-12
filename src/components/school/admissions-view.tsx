"use client";
// Admissions — pipeline board with status transitions + new application
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus, Search, ArrowRight, CheckCircle2, XCircle, GraduationCap, Phone, Mail,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, StatusPill, Avatar } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const STAGES = ["NEW", "REVIEW", "INTERVIEW", "OFFERED", "ACCEPTED", "WAITLISTED", "REJECTED"];

export function AdmissionsView() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const limit = 15;

  const { data, isLoading } = useQuery({
    queryKey: ["admissions", page, status, search],
    queryFn: () => api<any>(`/admissions?page=${page}&limit=${limit}` +
      `&status=${status === "all" ? "" : status}` + (search ? `&q=${encodeURIComponent(search)}` : "")),
    placeholderData: (p) => p,
  });

  const act = async (a: any, next: string, enroll = false) => {
    try {
      const res = await api<any>(`/admissions/${a.id}/status`, { method: "PATCH", body: { status: next, enroll } });
      toast({
        title: `Moved to ${next}`,
        description: res.enrolled_student
          ? `${a.student_name} enrolled to ${res.enrolled_student.section_label} (${res.enrolled_student.admission_no}) — Term 2 invoice issued automatically.`
          : `${a.student_name} · ${a.application_no}`,
      });
      qc.invalidateQueries({ queryKey: ["admissions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["students"] });
    } catch (e: any) {
      toast({ title: "Action failed", description: e.message, variant: "destructive" });
    }
  };

  const byStatus = data?.byStatus || [];
  const total = byStatus.reduce((a: number, s: any) => a + s.n, 0);

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Admissions"
        description={`${total} applications for AY 2026-27. Accepting an OFFERED application can enroll the student into a class section automatically — with fees invoiced.`}
      />

      {/* Pipeline stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {STAGES.map((st) => {
          const n = byStatus.find((s: any) => s.status === st)?.n || 0;
          return (
            <button
              key={st}
              onClick={() => { setStatus(st); setPage(1); }}
              className={cn(
                "rounded-2xl border p-3.5 text-left transition-all hover:shadow-sm",
                status === st ? "bg-indigo-50 border-indigo-200" : "bg-white border-slate-100"
              )}
            >
              <StatusPill status={st} />
              <p className="text-xl font-bold text-slate-900 mt-2 tabular-nums">{n}</p>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <form className="relative flex-1 min-w-[220px]" onSubmit={(e) => { e.preventDefault(); setPage(1); }}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input className="pl-9 rounded-xl bg-slate-50 border-0 h-10" placeholder="Search applicant, guardian, application no or phone..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="w-[170px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All stages</SelectItem>
            {STAGES.map((s) => <SelectItem key={s} value={s}>{s[0] + s.slice(1).toLowerCase()}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {isLoading && Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="px-5 py-4 border-b border-slate-50"><Skeleton className="h-8 w-full" /></div>
        ))}
        {data?.rows?.length === 0 && <p className="py-12 text-center text-sm text-slate-400">No applications in this stage.</p>}
        {data?.rows?.map((a: any) => (
          <div key={a.id} className="px-5 py-4 border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={a.student_name} color={a.flag === "FAST_TRACK" ? "#f97316" : a.flag === "SCHOLARSHIP" ? "#8b5cf6" : "#6366f1"} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-[14px] font-bold text-slate-800">{a.student_name}</p>
                  <StatusPill status={a.status} />
                  {a.flag !== "REGULAR" && (
                    <span className={cn("text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded", a.flag === "FAST_TRACK" ? "text-orange-700 bg-orange-50" : "text-violet-700 bg-violet-50")}>
                      {a.flag.replace("_", " ")}
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  {a.application_no} · applied for <b>{a.grade_name}</b> · {a.source} · applied {fmtDate(a.applied_at)}
                </p>
                <p className="text-[12px] text-slate-400 mt-0.5 flex flex-wrap gap-x-4">
                  <span>Guardian: {a.guardian_name}</span>
                  <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> {a.phone}</span>
                  {a.email && <span className="flex items-center gap-1"><Mail className="h-3 w-3" /> {a.email}</span>}
                </p>
                {a.notes && <p className="text-[12px] text-slate-500 mt-1 italic">“{a.notes}”</p>}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {a.status === "NEW" && <Button size="sm" variant="outline" className="h-8 text-xs rounded-lg" onClick={() => act(a, "REVIEW")}>Start review <ArrowRight className="h-3.5 w-3.5" /></Button>}
                {a.status === "REVIEW" && <Button size="sm" variant="outline" className="h-8 text-xs rounded-lg" onClick={() => act(a, "INTERVIEW")}>Schedule interview</Button>}
                {a.status === "INTERVIEW" && <Button size="sm" variant="outline" className="h-8 text-xs rounded-lg" onClick={() => act(a, "OFFERED")}>Make offer</Button>}
                {a.status === "OFFERED" && (
                  <>
                    <Button size="sm" className="h-8 text-xs rounded-lg bg-indigo-800 hover:bg-indigo-900 gap-1" onClick={() => act(a, "ACCEPTED", true)}>
                      <GraduationCap className="h-3.5 w-3.5" /> Accept & enroll
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 text-xs rounded-lg" onClick={() => act(a, "WAITLISTED")}>Waitlist</Button>
                  </>
                )}
                {(a.status === "NEW" || a.status === "REVIEW" || a.status === "INTERVIEW") && (
                  <Button size="sm" variant="ghost" className="h-8 text-xs text-red-600 hover:text-red-700 rounded-lg" onClick={() => act(a, "REJECTED")}>
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </Button>
                )}
              </div>
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100">
          <p className="text-[12.5px] text-slate-500">{data?.total ?? 0} applications</p>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button>
            <span className="text-[12.5px] text-slate-600 px-2 tabular-nums">Page {page} / {data?.pages || 1}</span>
            <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={!!data && page >= data.pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
