"use client";
// Settings — personal profile, password change, preferences
import { useState } from "react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { Breadcrumbs, PageHeader, Avatar } from "@/components/school/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { KeyRound, UserRound, Bell } from "lucide-react";
import { cn } from "@/lib/utils";

export function SettingsView() {
  const { user } = useApp();
  const [pw, setPw] = useState({ current_password: "", new_password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState({ emailAlerts: true, approvalsDigest: true, weeklyReports: false });

  const changePassword = async () => {
    if (!pw.current_password || !pw.new_password) {
      toast({ title: "Missing fields", description: "Enter both current and new password.", variant: "destructive" });
      return;
    }
    if (pw.new_password !== pw.confirm) {
      toast({ title: "Passwords don't match", description: "New password and confirmation must match.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      await api("/auth/change-password", { method: "POST", body: { current_password: pw.current_password, new_password: pw.new_password } });
      toast({ title: "Password changed", description: "Use your new password the next time you sign in." });
      setPw({ current_password: "", new_password: "", confirm: "" });
    } catch (e: any) {
      toast({ title: "Change failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title="Settings" description="Your account, security and notification preferences." />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Profile */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><UserRound className="h-4 w-4 text-indigo-500" /> Profile</h3>
          <div className="mt-4 flex items-center gap-4">
            <Avatar name={user?.name || ""} color={user?.avatar_color} size={64} />
            <div>
              <p className="text-lg font-bold text-slate-900">{user?.name}</p>
              <p className="text-[13px] text-slate-500">{user?.email}</p>
              <span className="inline-block mt-1 text-[11px] font-bold px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
                {user?.role?.replace(/_/g, " ")}
              </span>
            </div>
          </div>
          <div className="mt-5 space-y-2 text-[13px] text-slate-600">
            <p className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-slate-500">Account type</span>
              <b>{user?.teacher_id ? "Staff login (linked teacher record)" : "Administration login"}</b>
            </p>
            <p className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-slate-500">Session</span>
              <b>Valid 7 days — data never lost</b>
            </p>
            <p className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-slate-500">Data storage</span>
              <b>SQLite · server-side persistence</b>
            </p>
          </div>
        </div>

        {/* Password */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
          <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><KeyRound className="h-4 w-4 text-indigo-500" /> Change password</h3>
          <div className="mt-4 space-y-3.5">
            <div>
              <Label className="text-[12px] text-slate-500">Current password</Label>
              <Input type="password" className="mt-1.5 rounded-xl h-10" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />
            </div>
            <div>
              <Label className="text-[12px] text-slate-500">New password</Label>
              <Input type="password" className="mt-1.5 rounded-xl h-10" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} placeholder="At least 6 characters" />
            </div>
            <div>
              <Label className="text-[12px] text-slate-500">Confirm new password</Label>
              <Input type="password" className="mt-1.5 rounded-xl h-10" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </div>
            <Button className="rounded-xl bg-indigo-800 hover:bg-indigo-900" disabled={busy} onClick={changePassword}>
              {busy ? "Updating..." : "Update password"}
            </Button>
          </div>
        </div>
      </div>

      {/* Notifications */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <h3 className="text-[14px] font-semibold text-slate-800 flex items-center gap-2"><Bell className="h-4 w-4 text-indigo-500" /> Notification preferences</h3>
        <div className="mt-4 space-y-3">
          {[
            ["emailAlerts", "Email alerts", "Fee reminders, approvals and marks deadlines delivered to your inbox"],
            ["approvalsDigest", "Approvals digest", "Daily summary of pending admissions, leave requests and registers"],
            ["weeklyReports", "Weekly performance report", "Class performance and attendance summary every Monday"],
          ].map(([key, title, desc]) => (
            <button
              key={key}
              onClick={() => setPrefs({ ...prefs, [key]: !prefs[key as keyof typeof prefs] })}
              className="w-full flex items-center justify-between gap-4 rounded-xl border border-slate-100 hover:border-indigo-200 p-4 text-left transition-colors"
            >
              <div>
                <p className="text-[13.5px] font-semibold text-slate-800">{title}</p>
                <p className="text-[12px] text-slate-500 mt-0.5">{desc}</p>
              </div>
              <span className={cn("w-11 h-6 rounded-full p-0.5 transition-colors shrink-0", prefs[key as keyof typeof prefs] ? "bg-indigo-600" : "bg-slate-200")}>
                <span className={cn("block w-5 h-5 rounded-full bg-white shadow transition-transform", prefs[key as keyof typeof prefs] && "translate-x-5")} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
