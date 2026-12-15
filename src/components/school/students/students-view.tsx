"use client";
import { NLOC, DLOC } from "@/lib/school/locale";
// Students — paginated list (2,500 students, server-side) + filters + new student dialog
import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search, ChevronLeft, ChevronRight, Download, UserPlus, GraduationCap, Filter,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, Avatar, StatusPill } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";

export function StudentsView() {
  const { route, drill } = useApp();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [grade, setGrade] = useState("all");
  const [section, setSection] = useState("all");
  const [status, setStatus] = useState("ACTIVE");
  const [newOpen, setNewOpen] = useState(route.view === "new");
  const limit = 20;

  const { data: facets } = useQuery({ queryKey: ["students-facets"], queryFn: () => api<any>("/students/facets") });
  const { data, isLoading } = useQuery({
    queryKey: ["students", page, search, grade, section, status],
    queryFn: () => api<any>(
      `/students?page=${page}&limit=${limit}&status=${status === "all" ? "" : status}` +
      `&grade=${grade === "all" ? "" : grade}&section=${section === "all" ? "" : section}` +
      (search ? `&q=${encodeURIComponent(search)}` : "")
    ),
    placeholderData: (prev) => prev,
  });

  const sectionsForGrade = useMemo(
    () => (facets?.sections || []).filter((s: any) => String(s.grade_id) === String(grade === "all" ? "" : grade) || grade === "all"),
    [facets, grade]
  );

  const openProfile = (s: any) => {
    drill(
      { module: "students", view: "profile", studentId: s.id },
      { label: s.full_name, route: { module: "students", view: "profile", studentId: s.id } }
    );
  };

  const exportCSV = () => {
    if (!data?.rows) return;
    const header = ["Admission No", "Roll", "Name", "Gender", "Grade", "Section", "Class Teacher", "Guardian", "Phone", "House", "Status"];
    const lines = data.rows.map((r: any) =>
      [r.admission_no, r.roll_no, r.full_name, r.gender, r.grade, r.section, r.class_teacher || "", r.guardian_name, r.guardian_phone, r.house, r.status]
        .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `students-page${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Exported", description: `Downloaded ${data.rows.length} students (current page & filters).` });
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Students"
        description={`${data?.total?.toLocaleString(NLOC()) || "…"} enrolled students across 12 grades and 58 sections. Click any student to see their class, attendance, marks and fees.`}
        actions={
          <>
            <Button variant="outline" className="rounded-xl gap-1.5" onClick={exportCSV}>
              <Download className="h-4 w-4" /> Export
            </Button>
            <Button className="bg-indigo-800 hover:bg-indigo-900 rounded-xl gap-1.5" onClick={() => setNewOpen(true)}>
              <UserPlus className="h-4 w-4" /> Enroll student
            </Button>
          </>
        }
      />

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <form
          className="relative flex-1 min-w-[220px]"
          onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(searchInput); }}
        >
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            className="pl-9 rounded-xl bg-slate-50 border-0 h-10"
            placeholder="Search by name, admission no or guardian..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </form>
        <Select value={grade} onValueChange={(v) => { setGrade(v); setSection("all"); setPage(1); }}>
          <SelectTrigger className="w-[130px] rounded-xl h-10"><Filter className="h-3.5 w-3.5 text-slate-400 mr-1" /><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All grades</SelectItem>
            {(facets?.grades || []).map((g: any) => <SelectItem key={g.id} value={String(g.level)}>{g.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={section} onValueChange={(v) => { setSection(v); setPage(1); }} disabled={grade === "all"}>
          <SelectTrigger className="w-[130px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All sections</SelectItem>
            {sectionsForGrade.map((s: any) => <SelectItem key={s.id} value={String(s.id)}>Section {s.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="w-[120px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="INACTIVE">Inactive</SelectItem>
            <SelectItem value="all">All statuses</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto learnx-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">Roll</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">Student</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">Admission No</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">Class / Section</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Class Teacher</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Guardian</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">House</th>
                <th className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">Status</th>
              </tr>
            </thead>
            <tbody>
              {isLoading &&
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="border-b border-slate-50">
                    <td colSpan={8} className="px-4 py-3"><Skeleton className="h-6 w-full" /></td>
                  </tr>
                ))}
              {data?.rows?.map((s: any) => (
                <tr
                  key={s.id}
                  onClick={() => openProfile(s)}
                  className="border-b border-slate-50 hover:bg-indigo-50/40 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-slate-400 tabular-nums">{s.roll_no}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={s.full_name} color={s.photo_color} size={30} />
                      <div>
                        <p className="font-semibold text-slate-800 leading-tight">{s.full_name}</p>
                        <p className="text-[11.5px] text-slate-400">{s.gender === "M" ? "Male" : "Female"} · {fmtDOB(s.dob)}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 font-mono text-[12px]">{s.admission_no}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-100 text-indigo-700 text-[11.5px] font-semibold">
                      {s.grade} · {s.section}
                    </span>
                    {s.stream && <span className="ml-1.5 text-[10.5px] text-slate-400">{s.stream}</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-600 hidden md:table-cell">{s.class_teacher || "—"}</td>
                  <td className="px-4 py-3 hidden lg:table-cell">
                    <p className="text-slate-700">{s.guardian_name} <span className="text-slate-400">({s.guardian_relation})</span></p>
                    <p className="text-[11.5px] text-slate-400">{s.guardian_phone}</p>
                  </td>
                  <td className="px-4 py-3"><span className="text-[11.5px] font-semibold text-slate-500">{s.house}</span></td>
                  <td className="px-4 py-3"><StatusPill status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100">
          <p className="text-[12.5px] text-slate-500">
            Showing {data ? (page - 1) * limit + 1 : 0}–{data ? Math.min(page * limit, data.total) : 0} of {data?.total?.toLocaleString(NLOC()) || "…"} students
          </p>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft className="h-4 w-4" /> Prev
            </Button>
            <span className="text-[12.5px] text-slate-600 px-2 tabular-nums">Page {page} / {data?.pages || 1}</span>
            <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={!!data && page >= data.pages} onClick={() => setPage(page + 1)}>
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <NewStudentDialog open={newOpen} setOpen={setNewOpen} onCreated={() => qc.invalidateQueries({ queryKey: ["students"] })} />
    </div>
  );
}

function fmtDOB(d?: string) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(DLOC(), { day: "numeric", month: "short", year: "numeric" });
}

/* ------------------------------ New student dialog ------------------------------ */
export function NewStudentDialog({ open, setOpen, onCreated }: { open: boolean; setOpen: (o: boolean) => void; onCreated?: () => void }) {
  const [form, setForm] = useState({ first_name: "", last_name: "", gender: "M", dob: "", section_id: "", guardian_name: "", guardian_phone: "", guardian_email: "", address: "", blood_group: "", house: "Agni", transport: false });
  const [busy, setBusy] = useState(false);
  const { data: facets } = useQuery({ queryKey: ["students-facets"], queryFn: () => api<any>("/students/facets") });

  const submit = async () => {
    if (!form.first_name || !form.section_id) {
      toast({ title: "Missing details", description: "First name and class section are required.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ id: number; admission_no: string }>("/students", {
        method: "POST",
        body: { ...form, section_id: Number(form.section_id), transport: form.transport ? 1 : 0 },
      });
      toast({ title: "Student enrolled", description: `${form.first_name} was enrolled with admission no ${res.admission_no}.` });
      onCreated?.();
      setOpen(false);
      setForm({ first_name: "", last_name: "", gender: "M", dob: "", section_id: "", guardian_name: "", guardian_phone: "", guardian_email: "", address: "", blood_group: "", house: "Agni", transport: false });
    } catch (e: any) {
      toast({ title: "Could not enroll", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const grouped: Record<string, any[]> = {};
  for (const s of facets?.sections || []) {
    const gName = (facets?.grades || []).find((g: any) => g.id === s.grade_id)?.name || `Grade ${s.level}`;
    (grouped[gName] = grouped[gName] || []).push(s);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto learnx-scroll">
        <DialogHeader>
          <DialogTitle>Enroll new student</DialogTitle>
          <DialogDescription>Creates a student record assigned to a class section. Roll number is assigned automatically.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3.5">
          <div><Label>First name *</Label><Input className="mt-1.5" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></div>
          <div><Label>Last name</Label><Input className="mt-1.5" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></div>
          <div>
            <Label>Gender</Label>
            <Select value={form.gender} onValueChange={(v) => setForm({ ...form, gender: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="M">Male</SelectItem><SelectItem value="F">Female</SelectItem></SelectContent>
            </Select>
          </div>
          <div><Label>Date of birth</Label><Input type="date" className="mt-1.5" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} /></div>
          <div className="col-span-2">
            <Label>Assign to class section *</Label>
            <Select value={form.section_id} onValueChange={(v) => setForm({ ...form, section_id: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select grade & section" /></SelectTrigger>
              <SelectContent>
                {Object.entries(grouped).map(([gName, secs]) => (
                  <div key={gName}>
                    <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">{gName}</p>
                    {secs.map((s) => (
                      <SelectItem key={s.id} value={String(s.id)}>Section {s.name}</SelectItem>
                    ))}
                  </div>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div><Label>Guardian name</Label><Input className="mt-1.5" value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} /></div>
          <div><Label>Guardian phone</Label><Input className="mt-1.5" value={form.guardian_phone} onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })} /></div>
          <div><Label>Guardian email</Label><Input className="mt-1.5" value={form.guardian_email} onChange={(e) => setForm({ ...form, guardian_email: e.target.value })} /></div>
          <div>
            <Label>Blood group</Label>
            <Select value={form.blood_group} onValueChange={(v) => setForm({ ...form, blood_group: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>{["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="col-span-2"><Label>Address</Label><Input className="mt-1.5" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="House no, locality" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button className="bg-indigo-800 hover:bg-indigo-900" disabled={busy} onClick={submit}>
            <GraduationCap className="h-4 w-4" /> {busy ? "Enrolling..." : "Enroll student"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
