"use client";
// LearnX login — demo accounts, self-healing aware ("Connecting to LearnX…" state).
import * as React from "react";
import { Loader2, AlertCircle } from "lucide-react";
import { api, waitForApi, ApiError } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { LearnXLogo } from "./app-shell";

const DEMO = [
  { label: "School Admin", email: "admin@silveroak.edu.in", password: "demo123", desc: "Full access — every module" },
  { label: "Principal", email: "principal@silveroak.edu.in", password: "demo123", desc: "Approvals, finance, reports" },
  { label: "Registrar", email: "registrar@silveroak.edu.in", password: "demo123", desc: "Admissions desk" },
  { label: "Accounts", email: "accounts@silveroak.edu.in", password: "demo123", desc: "Fees, payroll, gateway" },
  { label: "Teacher", email: "hod.science@silveroak.edu.in", password: "demo123", desc: "Classes, marks, LMS" },
];

export function LoginView() {
  const setUser = useApp(s => s.setUser);
  const [email, setEmail] = React.useState("admin@silveroak.edu.in");
  const [password, setPassword] = React.useState("demo123");
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const [error, setError] = React.useState("");
  const [retryAttempt, setRetryAttempt] = React.useState(0);
  const retryTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (retryTimer.current) clearTimeout(retryTimer.current); }, []);

  const doLogin = async (em: string, pw: string, attempt = 0) => {
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    setBusy(true); setError("");
    setStatus(attempt === 0 ? "Connecting to LearnX…" : `Reconnecting to LearnX… (attempt ${attempt})`);
    try {
      await waitForApi();
      setStatus("Signing in…");
      const r = await api<{ token: string; user: any }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email: em, password: pw }) });
      localStorage.setItem("learnx_token", r.token);
      setUser(r.user);
      // Volume 2 §4: the Control Tower is the default landing page for the Super
      // Admin and principal — every module, KPIs, approvals and alerts in one place.
      // Feature flag (master prompt): if control_tower is off, land on the Dashboard
      // exactly as before Volume 2 (§20 "flags off equals the current application").
      if (["School Admin", "Principal"].includes(r.user?.role)) {
        let towerOn = true;
        try {
          const f = await api<any>("/api/suite/v2/flags");
          towerOn = (f.flags || []).find((x: any) => x.key === "control_tower")?.on !== false;
        } catch { /* flags endpoint unavailable → keep the default */ }
        useApp.getState().navigate(towerOn ? "tower" : "dashboard");
      }
    } catch (e: any) {
      const msg = e instanceof ApiError && e.gateway ? e.message : (e.message || "Sign-in failed. Please try again.");
      setError(msg); setStatus("");
      // Auto-retry ONLY while the services are still warming up (gateway errors). A wrong
      // password or a definitive server problem is shown once and waits for the user.
      const warming = e instanceof ApiError && e.gateway && attempt < 5;
      setRetryAttempt(warming ? attempt + 1 : 0);
      if (warming) retryTimer.current = setTimeout(() => doLogin(em, pw, attempt + 1), 6000);
    } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-lx-page px-4 py-8">
      <div className="w-full max-w-4xl overflow-hidden rounded-3xl border border-lx-border bg-white shadow-[0_20px_60px_rgba(23,43,85,0.10)] lg:grid lg:grid-cols-[1.1fr_1fr]">
        <div className="relative hidden flex-col justify-between bg-gradient-to-br from-[#182E5C] via-[#1E3A7A] to-[#3048B8] p-8 lg:flex">
          <LearnXLogo light />
          <div>
            <h1 className="text-2xl font-bold leading-snug text-white">The complete school<br />operating system.</h1>
            <p className="mt-2 text-[13.5px] leading-relaxed text-blue-100/90">
              Admissions to alumni — academics, LMS, staff, finance, communication and AI insights for Silver Oak High School's 2,500 students and 150 staff.
            </p>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              {[["2,500+", "Students"], ["150", "Staff"], ["13", "Modules"]].map(([v, l]) => (
                <div key={l} className="rounded-xl bg-white/10 px-2 py-2.5">
                  <div className="text-lg font-bold text-white">{v}</div>
                  <div className="text-[10.5px] uppercase tracking-wide text-blue-200">{l}</div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-blue-200/70">© 2026 Silver Oak High School · LearnX ERP</p>
        </div>
        <div className="p-6 sm:p-8">
          <div className="lg:hidden"><LearnXLogo /></div>
          <h2 className="mt-4 text-xl font-bold text-lx-navy lg:mt-0">Sign in to LearnX</h2>
          <p className="text-[13px] text-lx-ink">Use a demo account or your school credentials.</p>
          <form className="mt-5 space-y-3.5" onSubmit={e => { e.preventDefault(); doLogin(email, password); }}>
            <label className="block">
              <span className="mb-1 block text-[12.5px] font-medium text-lx-navy">Email <span className="text-red-500">*</span></span>
              <input type="email" required value={email} onChange={e => setEmail(e.target.value)}
                className="h-10 w-full rounded-lg border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12.5px] font-medium text-lx-navy">Password <span className="text-red-500">*</span></span>
              <input type="password" required value={password} onChange={e => setPassword(e.target.value)}
                className="h-10 w-full rounded-lg border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none" />
            </label>
            {status && <div aria-live="polite" className="flex items-center gap-2 rounded-lg bg-lx-selected px-3 py-2 text-[12.5px] font-medium text-lx-primary"><Loader2 className="h-3.5 w-3.5 animate-spin" />{status}</div>}
            {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
              <div className="flex items-start gap-2"><AlertCircle className="mt-px h-4 w-4 shrink-0" />{error}</div>
              {retryAttempt > 0 && (
                <div className="mt-1.5 flex items-center gap-2 border-t border-red-100 pt-1.5 text-[11.5px] text-red-600">
                  <Loader2 className="h-3 w-3 animate-spin" />Retrying automatically (attempt {retryAttempt}) — services are warming up and this page will sign you in the moment they are ready.
                </div>
              )}
            </div>}
            <button type="submit" disabled={busy}
              className="h-10 w-full rounded-lg bg-lx-primary text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#2940a5] disabled:opacity-60">
              {busy ? "Please wait…" : "Sign in to LearnX"}
            </button>
          </form>
          <div className="mt-6">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Demo accounts — click to sign in</div>
            <div className="space-y-1.5">
              {DEMO.map(d => (
                <button key={d.email} disabled={busy} onClick={() => doLogin(d.email, d.password)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-lx-border bg-lx-soft px-3.5 py-2.5 text-left transition-all hover:border-[#B9C8EA] hover:bg-white disabled:opacity-50">
                  <span>
                    <span className="block text-[12.5px] font-semibold text-lx-navy">{d.label}</span>
                    <span className="block text-[11px] text-slate-400">{d.desc}</span>
                  </span>
                  <span className="text-[11px] text-lx-primary">Sign in →</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
