"use client";
// LMS — class content library (lessons, assignments, notes, videos) + publish
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Monitor, BookOpen, FileText, Video, StickyNote, ClipboardList, Plus, ArrowRight,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, EmptyState } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const TYPE_META: Record<string, { icon: any; cls: string; label: string }> = {
  LESSON: { icon: BookOpen, cls: "bg-indigo-50 text-indigo-600 border-indigo-100", label: "Lesson" },
  ASSIGNMENT: { icon: ClipboardList, cls: "bg-orange-50 text-orange-600 border-orange-100", label: "Assignment" },
  NOTES: { icon: StickyNote, cls: "bg-emerald-50 text-emerald-600 border-emerald-100", label: "Notes" },
  VIDEO: { icon: Video, cls: "bg-rose-50 text-rose-600 border-rose-100", label: "Video" },
};

export function LmsView() {
  const qc = useQueryClient();
  const { drill } = useApp();
  const [type, setType] = useState("all");
  const [sectionFilter, setSectionFilter] = useState("all");
  const [publishOpen, setPublishOpen] = useState(false);

  const { data: sectionsData } = useQuery({ queryKey: ["lms-sections"], queryFn: () => api<any>("/lms/sections") });
  const { data, isLoading } = useQuery({
    queryKey: ["lms-content", type, sectionFilter],
    queryFn: () => api<any>(`/lms/content?type=${type === "all" ? "" : type}&section_id=${sectionFilter === "all" ? "" : sectionFilter}`),
  });

  const grouped: Record<string, any[]> = {};
  for (const s of sectionsData?.sections || []) {
    (grouped[s.grade] = grouped[s.grade] || []).push(s);
  }

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="LMS"
        description="Digital classroom content — lessons, assignments, notes and recorded sessions published by subject teachers. Assignments carry due dates."
        actions={
          <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 gap-1.5" onClick={() => setPublishOpen(true)}>
            <Plus className="h-4 w-4" /> Publish content
          </Button>
        }
      />

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <Select value={type} onValueChange={setType}>
          <SelectTrigger className="w-[170px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All content types</SelectItem>
            {Object.entries(TYPE_META).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}s</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={sectionFilter} onValueChange={setSectionFilter}>
          <SelectTrigger className="w-[200px] rounded-xl h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All classes</SelectItem>
            {Object.entries(grouped).map(([g, secs]) => (
              <div key={g}>
                <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">{g}</p>
                {secs.map((s) => <SelectItem key={s.id} value={String(s.id)}>Section {s.name}</SelectItem>)}
              </div>
            ))}
          </SelectContent>
        </Select>
        <span className="text-[12.5px] text-slate-400 ml-auto">{data?.content?.length || 0} items</span>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
      ) : (data?.content || []).length === 0 ? (
        <EmptyState
          icon={<Monitor className="h-6 w-6" />}
          title="No content published yet"
          description="Publish a lesson, assignment, notes or recorded session for any class — it becomes instantly available to that class."
          action={<Button className="bg-indigo-800 hover:bg-indigo-900 rounded-xl" onClick={() => setPublishOpen(true)}>Publish content</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.content.map((c: any) => {
            const meta = TYPE_META[c.type] || TYPE_META.LESSON;
            return (
              <div key={c.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 hover:shadow-md transition-shadow flex flex-col">
                <div className="flex items-center justify-between">
                  <span className={cn("inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-1 rounded-lg border", meta.cls)}>
                    <meta.icon className="h-3.5 w-3.5" /> {meta.label}
                  </span>
                  {c.due_date && (
                    <span className="text-[10.5px] font-semibold text-orange-600 bg-orange-50 border border-orange-100 rounded-lg px-2 py-1">
                      Due {fmtDate(c.due_date)}
                    </span>
                  )}
                </div>
                <h3 className="text-[14.5px] font-bold text-slate-800 mt-3 leading-snug">{c.title}</h3>
                <p className="text-[12.5px] text-slate-500 mt-1.5 leading-relaxed line-clamp-3">{c.body}</p>
                <div className="mt-auto pt-4 flex items-center justify-between">
                  <button
                    className="text-[11.5px] font-bold text-indigo-700 bg-indigo-50 rounded-lg px-2 py-1 hover:bg-indigo-100 transition-colors"
                    onClick={() => drill(
                      { module: "academics", view: "section", sectionId: c.section_id },
                      { label: `${c.grade}-${c.section}`, route: { module: "academics", view: "section", sectionId: c.section_id } }
                    )}
                  >
                    {c.grade}-{c.section} <ArrowRight className="inline h-3 w-3" />
                  </button>
                  <span className="text-[11px] text-slate-400">{c.subject} · {c.created_by_name || "Staff"}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PublishDialog open={publishOpen} setOpen={setPublishOpen} onDone={() => qc.invalidateQueries({ queryKey: ["lms-content"] })} />
    </div>
  );
}

function PublishDialog({ open, setOpen, onDone }: { open: boolean; setOpen: (o: boolean) => void; onDone: () => void }) {
  const [form, setForm] = useState({ section_id: "", subject_id: "", title: "", type: "LESSON", body: "", due_date: "" });
  const [busy, setBusy] = useState(false);
  const { data: sectionsData } = useQuery({ queryKey: ["lms-sections"], queryFn: () => api<any>("/lms/sections") });
  const { data: subjectsData } = useQuery({ queryKey: ["subjects"], queryFn: () => api<any>("/academics/subjects") });

  const grouped: Record<string, any[]> = {};
  for (const s of sectionsData?.sections || []) {
    (grouped[s.grade] = grouped[s.grade] || []).push(s);
  }

  const submit = async () => {
    if (!form.section_id || !form.subject_id || !form.title) {
      toast({ title: "Missing details", description: "Class, subject and title are required.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      await api("/lms/content", {
        method: "POST",
        body: { ...form, section_id: Number(form.section_id), subject_id: Number(form.subject_id), due_date: form.due_date || null },
      });
      toast({ title: "Content published", description: `“${form.title}” is now live for the selected class.` });
      onDone();
      setOpen(false);
      setForm({ section_id: "", subject_id: "", title: "", type: "LESSON", body: "", due_date: "" });
    } catch (e: any) {
      toast({ title: "Publish failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Publish class content</DialogTitle>
          <DialogDescription>Appears instantly in the class LMS feed for students and teachers.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3.5">
          <div className="col-span-2">
            <Label>Class section *</Label>
            <Select value={form.section_id} onValueChange={(v) => setForm({ ...form, section_id: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select class" /></SelectTrigger>
              <SelectContent>
                {Object.entries(grouped).map(([g, secs]) => (
                  <div key={g}>
                    <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">{g}</p>
                    {secs.map((s) => <SelectItem key={s.id} value={String(s.id)}>Section {s.name}</SelectItem>)}
                  </div>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Subject *</Label>
            <Select value={form.subject_id} onValueChange={(v) => setForm({ ...form, subject_id: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                {(subjectsData?.subjects || []).map((s: any) => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Type</Label>
            <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(TYPE_META).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label>Title *</Label>
            <Input className="mt-1.5" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Fractions — Practice Worksheet" />
          </div>
          <div className="col-span-2">
            <Label>Content</Label>
            <Textarea className="mt-1.5" rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Instructions, summary or link..." />
          </div>
          {form.type === "ASSIGNMENT" && (
            <div className="col-span-2">
              <Label>Due date</Label>
              <Input type="date" className="mt-1.5" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button className="bg-indigo-800 hover:bg-indigo-900 gap-1.5" disabled={busy} onClick={submit}>
            <FileText className="h-4 w-4" /> {busy ? "Publishing..." : "Publish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
