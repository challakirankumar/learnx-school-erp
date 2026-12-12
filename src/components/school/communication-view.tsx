"use client";
// Communication — announcements feed + compose (persisted, feeds bell notifications)
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Send, Archive, Users, GraduationCap, UserRound, Globe } from "lucide-react";
import { api, fmtDateTime } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, StatusPill, EmptyState } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const AUDIENCE_ICON: Record<string, any> = { ALL: Globe, TEACHERS: Users, PARENTS: UserRound, STUDENTS: GraduationCap };

export function CommunicationView() {
  const qc = useQueryClient();
  const { user } = useApp();
  const [audience, setAudience] = useState("ALL");
  const startCompose = useApp((s) => s.route.view === "compose");
  const [composing, setComposing] = useState(startCompose);
  const [form, setForm] = useState({ title: "", body: "", audience: "ALL", priority: "NORMAL" });
  const [busy, setBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["announcements", audience],
    queryFn: () => api<any>(`/announcements?audience=${audience}`),
  });

  const post = async () => {
    if (!form.title || !form.body) {
      toast({ title: "Missing details", description: "Title and message are required.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      await api("/announcements", { method: "POST", body: form });
      toast({ title: "Announcement posted", description: `Delivered to ${form.audience === "ALL" ? "everyone" : form.audience.toLowerCase()} — it also appears in bell notifications.` });
      setForm({ title: "", body: "", audience: "ALL", priority: "NORMAL" });
      setComposing(false);
      qc.invalidateQueries({ queryKey: ["announcements"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    } catch (e: any) {
      toast({ title: "Post failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const archive = async (id: number, title: string) => {
    try {
      await api(`/announcements/${id}`, { method: "DELETE" });
      toast({ title: "Archived", description: `“${title}” was archived.` });
      qc.invalidateQueries({ queryKey: ["announcements"] });
    } catch (e: any) {
      toast({ title: "Archive failed", description: e.message, variant: "destructive" });
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Communication"
        description="School-wide announcements. New posts are stored in the database and surface in the bell menu for matching audiences."
        actions={
          <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 gap-1.5" onClick={() => setComposing(!composing)}>
            <Megaphone className="h-4 w-4" /> {composing ? "Close composer" : "New announcement"}
          </Button>
        }
      />

      {composing && (
        <div className="bg-white rounded-2xl border border-indigo-100 shadow-sm p-5 animate-fade-up">
          <h3 className="text-[14px] font-semibold text-slate-800">Compose announcement</h3>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <Label>Title</Label>
              <Input className="mt-1.5" placeholder="e.g. Term 2 PTM rescheduled" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <Label>Audience</Label>
              <Select value={form.audience} onValueChange={(v) => setForm({ ...form, audience: v })}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>{["ALL", "TEACHERS", "PARENTS", "STUDENTS"].map((a) => <SelectItem key={a} value={a}>{a === "ALL" ? "Everyone" : a[0] + a.slice(1).toLowerCase()}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-3">
              <Label>Message</Label>
              <Textarea className="mt-1.5" rows={3} placeholder="Write the announcement..." value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </div>
            <div>
              <Label>Priority</Label>
              <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>{["NORMAL", "HIGH", "URGENT"].map((p) => <SelectItem key={p} value={p}>{p[0] + p.slice(1).toLowerCase()}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2 flex items-end justify-end">
              <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 gap-1.5" onClick={post} disabled={busy}>
                <Send className="h-4 w-4" /> {busy ? "Posting..." : "Post announcement"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Audience filter */}
      <div className="flex items-center gap-1.5 bg-white rounded-2xl border border-slate-100 shadow-sm p-1.5 w-fit">
        {[["ALL", "Everyone"], ["TEACHERS", "Teachers"], ["PARENTS", "Parents"], ["STUDENTS", "Students"]].map(([k, label]) => (
          <button
            key={k}
            onClick={() => setAudience(k)}
            className={cn(
              "px-4 py-2 rounded-xl text-[13px] font-semibold transition-all",
              audience === k ? "bg-indigo-800 text-white shadow" : "text-slate-600 hover:bg-slate-50"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      ) : (data?.announcements || []).length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-6 w-6" />}
          title="No announcements for this audience"
          description="Post a new announcement and it will appear here and in everyone's notification bell."
          action={<Button className="bg-indigo-800 hover:bg-indigo-900 rounded-xl" onClick={() => setComposing(true)}>New announcement</Button>}
        />
      ) : (
        <div className="space-y-3">
          {data.announcements.map((a: any) => {
            const Icon = AUDIENCE_ICON[a.audience] || Globe;
            return (
              <div key={a.id} className={cn(
                "bg-white rounded-2xl border shadow-sm p-5",
                a.priority === "URGENT" ? "border-red-200" : a.priority === "HIGH" ? "border-orange-200" : "border-slate-100"
              )}>
                <div className="flex items-start gap-3.5">
                  <div className={cn(
                    "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                    a.priority === "URGENT" ? "bg-red-50 text-red-600" : a.priority === "HIGH" ? "bg-orange-50 text-orange-600" : "bg-indigo-50 text-indigo-600"
                  )}>
                    <Megaphone className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-[15px] font-bold text-slate-800">{a.title}</h3>
                      <StatusPill status={a.priority} />
                      <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1"><Icon className="h-3 w-3" /> {a.audience === "ALL" ? "Everyone" : a.audience}</span>
                    </div>
                    <p className="text-[13.5px] text-slate-600 mt-1.5 leading-relaxed">{a.body}</p>
                    <p className="text-[11.5px] text-slate-400 mt-2">Posted by {a.posted_by_name || "School Admin"} · {fmtDateTime(a.posted_at)}</p>
                  </div>
                  {(user?.role === "SUPER_ADMIN" || user?.role === "PRINCIPAL") && (
                    <Button size="sm" variant="ghost" className="h-8 text-xs text-slate-400 hover:text-red-600 rounded-lg gap-1" onClick={() => archive(a.id, a.title)}>
                      <Archive className="h-3.5 w-3.5" /> Archive
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
