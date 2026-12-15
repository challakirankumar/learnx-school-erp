"use client";
import { NLOC } from "@/lib/school/locale";
// Administration — users, school settings (editable), DB stats, activity log
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Shield, Database, Activity, Save, Users as UsersIcon, Building2, KeyRound, ScrollText,
} from "lucide-react";
import { api, fmtDateTime } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, Avatar, StatusPill } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";

export function AdminView() {
  const { user } = useApp();
  const qc = useQueryClient();
  const { data: stats } = useQuery({ queryKey: ["admin-stats"], queryFn: () => api<any>("/admin/stats") });
  const { data: users } = useQuery({ queryKey: ["admin-users"], queryFn: () => api<any>("/admin/users") });
  const { data: activity, isLoading: actLoading } = useQuery({
    queryKey: ["admin-activity"],
    queryFn: () => api<any>("/admin/activity?limit=30"),
    refetchInterval: 15000,
  });
  const { data: settings, isLoading: setLoading } = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<any>("/admin/settings") });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);

  const current = form ?? settings?.settings ?? {};
  const set = (k: string, v: string) => setForm({ ...current, [k]: v });

  const saveSettings = async () => {
    if (!form) return;
    setBusy(true);
    try {
      await api("/admin/settings", { method: "PATCH", body: form });
      toast({ title: "Settings saved", description: "School settings updated across the platform (header, reports, documents)." });
      setForm(null);
      qc.invalidateQueries({ queryKey: ["admin-settings"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Administration"
        description="Platform users, school profile settings, database statistics and a live audit trail of every action taken in LearnX."
      />

      {/* DB stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {stats ? Object.entries(stats.stats).map(([k, v]) => (
          <div key={k} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3.5">
            <p className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">{k.replace(/_/g, " ")}</p>
            <p className="text-lg font-bold text-slate-800 mt-0.5 tabular-nums">{Number(v).toLocaleString(NLOC())}</p>
          </div>
        )) : Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-[76px] rounded-2xl" />)}
      </div>

      <Tabs defaultValue="settings" className="space-y-4">
        <TabsList className="bg-white border border-slate-200 rounded-xl p-1 h-auto">
          <TabsTrigger value="settings" className="rounded-lg px-4 py-2 text-[13px] data-[state=active]:bg-indigo-800 data-[state=active]:text-white gap-1.5">
            <Building2 className="h-4 w-4" /> School settings
          </TabsTrigger>
          <TabsTrigger value="users" className="rounded-lg px-4 py-2 text-[13px] data-[state=active]:bg-indigo-800 data-[state=active]:text-white gap-1.5">
            <UsersIcon className="h-4 w-4" /> Users
          </TabsTrigger>
          <TabsTrigger value="activity" className="rounded-lg px-4 py-2 text-[13px] data-[state=active]:bg-indigo-800 data-[state=active]:text-white gap-1.5">
            <Activity className="h-4 w-4" /> Activity log
          </TabsTrigger>
        </TabsList>

        {/* Settings */}
        <TabsContent value="settings">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><Building2 className="h-4 w-4 text-indigo-500" /> School profile</h3>
              <div className="flex gap-2">
                {form && <Button variant="outline" className="rounded-xl h-9" onClick={() => setForm(null)}>Reset</Button>}
                <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900 h-9 gap-1.5" disabled={!form || busy} onClick={saveSettings}>
                  <Save className="h-4 w-4" /> {busy ? "Saving..." : "Save changes"}
                </Button>
              </div>
            </div>
            {setLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  ["school_name", "School name"],
                  ["school_tagline", "Dashboard tagline"],
                  ["principal_name", "Principal"],
                  ["affiliation", "Affiliation"],
                  ["academic_year", "Academic year"],
                  ["grade_scale", "Grade scale"],
                  ["session_start", "Session starts"],
                  ["session_end", "Session ends"],
                  ["school_phone", "Phone"],
                  ["school_email", "Email"],
                  ["school_address", "Address"],
                ].map(([k, label]) => (
                  <div key={k} className={k === "school_address" || k === "school_tagline" ? "md:col-span-2" : ""}>
                    <Label className="text-[12px] text-slate-500">{label}</Label>
                    <Input className="mt-1.5 rounded-xl h-10" value={current[k] ?? ""} onChange={(e) => set(k, e.target.value)} disabled={user?.role !== "SUPER_ADMIN"} />
                  </div>
                ))}
              </div>
            )}
            {user?.role !== "SUPER_ADMIN" && (
              <p className="text-[12px] text-slate-400 mt-4">Only the School Super Admin can edit school settings.</p>
            )}
          </div>
        </TabsContent>

        {/* Users */}
        <TabsContent value="users">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><KeyRound className="h-4 w-4 text-indigo-500" /> Platform accounts</h3>
            </div>
            {(users?.users || []).map((u: any) => (
              <div key={u.id} className="flex items-center gap-3 px-5 py-3 border-b border-slate-50 last:border-0">
                <Avatar name={u.name} color={u.avatar_color} size={36} />
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-semibold text-slate-800">{u.name}</p>
                  <p className="text-[12px] text-slate-500">{u.email} {u.teacher_name ? `· linked to ${u.teacher_name} (${u.designation})` : ""}</p>
                </div>
                <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {u.role.replace(/_/g, " ")}
                </span>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* Activity */}
        <TabsContent value="activity">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
              <ScrollText className="h-4 w-4 text-indigo-500" />
              <h3 className="text-[14px] font-semibold text-slate-800">Audit trail — live</h3>
              <span className="ml-auto flex items-center gap-1.5 text-[11px] text-emerald-600 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> auto-refreshing
              </span>
            </div>
            {actLoading ? (
              <div className="p-5 space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-6" />)}</div>
            ) : (
              <div className="max-h-[520px] overflow-y-auto learnx-scroll">
                {(activity?.rows || []).map((a: any) => (
                  <div key={a.id} className="flex items-start gap-3 px-5 py-2.5 border-b border-slate-50 last:border-0">
                    <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] text-slate-800">
                        <b>{a.user_name}</b> <span className="text-slate-500">{a.action}</span>
                        {a.details ? <span className="text-slate-400"> — {a.details}</span> : null}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">{fmtDateTime(a.created_at)} · {a.module}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
