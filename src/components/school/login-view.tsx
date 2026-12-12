"use client";
// Login screen — school branding + demo credentials
import { useState } from "react";
import { useRouter } from "next/navigation";
import { GraduationCap, Lock, Mail, Loader2, ShieldCheck, AlertCircle } from "lucide-react";
import { LearnXLogo } from "@/components/school/learnx-logo";
import { useApp } from "@/lib/school/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEMO = [
  { role: "School Super Admin", email: "admin@silveroak.edu.in", password: "admin123" },
  { role: "Principal", email: "principal@silveroak.edu.in", password: "principal123" },
  { role: "Registrar (Transcripts)", email: "registrar@silveroak.edu.in", password: "registrar123" },
  { role: "HOD — Science", email: "hod.science@silveroak.edu.in", password: "hod123" },
  { role: "Teacher", email: "rudra.goel@silveroak.edu.in", password: "teacher123" },
  { role: "Accounts Officer", email: "accounts@silveroak.edu.in", password: "accounts123" },
];

export function LoginView() {
  const { login } = useApp();
  const [email, setEmail] = useState("admin@silveroak.edu.in");
  const [password, setPassword] = useState("admin123");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null); // "Connecting…" progress line
  const [error, setError] = useState<string | null>(null);

  const submit = async (e?: React.FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    setStatus("Connecting to LearnX…");
    try {
      await login(creds?.email ?? email, creds?.password ?? password);
    } catch (err: any) {
      const msg =
        err?.status === 0 || err?.gateway
          ? "LearnX services are starting up — please try again in a moment."
          : err.message || "Login failed";
      setError(msg);
    } finally {
      setBusy(false);
      setStatus(null);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left brand panel */}
      <div className="hidden lg:flex w-[46%] bg-gradient-to-br from-indigo-900 via-indigo-800 to-violet-900 text-white flex-col justify-between p-12 relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-white/5" />
        <div className="absolute top-40 -left-24 w-72 h-72 rounded-full bg-orange-500/10" />
        <div className="absolute bottom-0 right-0 w-80 h-80 rounded-full bg-violet-500/10" />
        <div className="relative">
          <div className="inline-flex items-center rounded-2xl bg-white px-4 py-2.5 shadow-lg">
            <LearnXLogo size={34} />
          </div>
        </div>
        <div className="relative">
          <h1 className="text-4xl font-bold leading-tight tracking-tight">
            Silver Oak High School
          </h1>
          <p className="mt-4 text-indigo-200 text-[15px] leading-relaxed max-w-md">
            One platform for admissions, academics, attendance, mark entry, finance and board
            reporting — built for 2,500 students and 150 staff members.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-4">
            {[
              ["2,500", "Students"],
              ["150", "Teachers"],
              ["58", "Sections"],
            ].map(([v, l]) => (
              <div key={l} className="rounded-2xl bg-white/10 backdrop-blur px-4 py-3">
                <p className="text-2xl font-bold">{v}</p>
                <p className="text-xs text-indigo-200 mt-0.5">{l}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-indigo-300 flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" /> CBSE affiliated · Bengaluru · AY 2026-27
        </p>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center justify-center mb-8">
            <LearnXLogo size={36} />
          </div>
          <h2 className="text-2xl font-bold text-slate-900">Welcome back</h2>
          <p className="text-sm text-slate-500 mt-1.5">Sign in to the LearnX school platform.</p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <div>
              <label className="text-[13px] font-medium text-slate-700">Email</label>
              <div className="relative mt-1.5">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@silveroak.edu.in"
                  className="pl-10 h-11 rounded-xl"
                  required
                />
              </div>
            </div>
            <div>
              <label className="text-[13px] font-medium text-slate-700">Password</label>
              <div className="relative mt-1.5">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="pl-10 h-11 rounded-xl"
                  required
                />
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 text-red-700 text-[13px] px-3.5 py-2.5" role="alert">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}
            {status && !error && (
              <div className="flex items-center gap-2 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-800 text-[13px] px-3.5 py-2.5" aria-live="polite">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> {status}
              </div>
            )}

            <Button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-xl bg-indigo-800 hover:bg-indigo-900 text-white font-semibold"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <GraduationCap className="h-4 w-4" />}
              {busy ? status || "Signing in…" : "Sign in to LearnX"}
            </Button>
          </form>

          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Demo accounts — click to sign in</p>
            <div className="mt-3 space-y-2">
              {DEMO.map((d) => (
                <button
                  key={d.email}
                  onClick={() => {
                    setEmail(d.email);
                    setPassword(d.password);
                    submit(undefined, d);
                  }}
                  disabled={busy}
                  className="w-full flex items-center justify-between rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 px-3.5 py-2.5 text-left transition-colors"
                >
                  <span>
                    <span className="block text-[13px] font-semibold text-slate-800">{d.role}</span>
                    <span className="block text-[11px] text-slate-500">{d.email}</span>
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">{d.password}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
