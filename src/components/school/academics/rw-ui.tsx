"use client";
// Results workspace — shared pieces (data hook, downloads, cards, status pills, pickers).
import * as React from "react";
import { Loader2, CheckCircle2, Circle, AlertTriangle } from "lucide-react";
import { api, apiUrl } from "@/lib/school/api";
import { cn } from "@/lib/utils";

export type Meta = any;
export const rw = <T = any,>(path: string, body?: any, method?: string) =>
  api<T>(`/api/rw${path}`, body === undefined && !method ? {} : { method: method || "POST", body: body === undefined ? undefined : JSON.stringify(body) });

/** Load a /api/rw path; `reload()` refetches. Keeps the previous data while refetching. */
export function useRw<T = any>(path: string | null, deps: any[] = []) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(!!path);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!path) { setLoading(false); setData(null); return; }
    let live = true; setLoading(true); setError(null);
    rw<T>(path).then(d => { if (live) { setData(d); setLoading(false); } }).catch(e => { if (live) { setError(e.message); setLoading(false); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, ...deps]);
  return { data, error, loading, reload: () => setTick(t => t + 1), setData };
}

async function authedFetch(path: string) {
  const token = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
  const res = await fetch(apiUrl(`/api/rw${path}`), { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) { let msg = `Download failed (${res.status})`; try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* binary */ } throw new Error(msg); }
  return res;
}
export async function rwDownload(path: string, fallback = "download") {
  const res = await authedFetch(path); const blob = await res.blob();
  const cd = res.headers.get("content-disposition") || ""; const name = /filename="?([^";]+)"?/.exec(cd)?.[1] || fallback;
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export async function rwBlobUrl(path: string) { const res = await authedFetch(path); return URL.createObjectURL(await res.blob()); }
export const fileToBase64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });

/* ---------- toast ---------- */
type Toast = { id: number; tone: "ok" | "err" | "info"; text: string };
const ToastCtx = React.createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => React.useContext(ToastCtx);
export function ToastHost({ children }: { children: React.ReactNode }) {
  const [list, setList] = React.useState<Toast[]>([]);
  const push = React.useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random(); setList(l => [...l, { id, tone, text }]);
    setTimeout(() => setList(l => l.filter(t => t.id !== id)), tone === "err" ? 7000 : 3800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-5 top-20 z-[70] flex w-[360px] max-w-[90vw] flex-col gap-2">
        {list.map(t => (
          <div key={t.id} role="status" className={cn("pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-white px-3.5 py-2.5 text-[13px] shadow-[0_12px_30px_rgba(15,23,42,0.14)]",
            t.tone === "err" ? "border-red-200 text-red-800" : t.tone === "info" ? "border-lx-border text-lx-navy" : "border-emerald-200 text-emerald-900")}>
            {t.tone === "err" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" /> : <CheckCircle2 className={cn("mt-0.5 h-4 w-4 shrink-0", t.tone === "info" ? "text-lx-primary" : "text-emerald-500")} />}
            <span className="leading-snug">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- building blocks ---------- */
export function Card({ title, sub, eyebrow, actions, children, className, pad = true }:
  { title?: React.ReactNode; sub?: React.ReactNode; eyebrow?: string; actions?: React.ReactNode; children?: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cn("rounded-2xl border border-[#E2E6EF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]", className)}>
      {(title || actions || eyebrow) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-4 pt-3.5">
          <div className="min-w-0">
            {eyebrow && <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-lx-primary">{eyebrow}</div>}
            {title && <h3 className="text-[14.5px] font-bold tracking-[-0.01em] text-[#0B1020]">{title}</h3>}
            {sub && <p className="mt-0.5 text-[12.5px] leading-snug text-[#5B677E]">{sub}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children != null && <div className={cn(pad ? "px-4 pb-4 pt-3" : "")}>{children}</div>}
    </section>
  );
}
export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "ok" | "warn" | "bad" }) {
  return (
    <div className="min-w-0 rounded-xl border border-[#E6EAF2] bg-[#FAFBFE] px-3.5 py-2.5">
      <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">{label}</div>
      <div className={cn("mt-0.5 text-[20px] font-bold leading-tight tracking-[-0.02em]", tone === "ok" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : tone === "bad" ? "text-red-700" : "text-[#0B1020]")}>{value}</div>
      {hint && <div className="mt-0.5 truncate text-[11.5px] text-[#5B677E]">{hint}</div>}
    </div>
  );
}
const PILL: Record<string, string> = {
  Draft: "bg-slate-100 text-slate-700 border-slate-200", Submitted: "bg-blue-50 text-blue-800 border-blue-200", Returned: "bg-amber-50 text-amber-800 border-amber-200",
  Approved: "bg-emerald-50 text-emerald-800 border-emerald-200", Published: "bg-emerald-50 text-emerald-800 border-emerald-200", Scheduled: "bg-violet-50 text-violet-800 border-violet-200",
  Stale: "bg-amber-50 text-amber-800 border-amber-200", Current: "bg-emerald-50 text-emerald-800 border-emerald-200", "Not calculated": "bg-slate-100 text-slate-600 border-slate-200",
  Eligible: "bg-emerald-50 text-emerald-800 border-emerald-200", Blocked: "bg-slate-100 text-slate-600 border-slate-200", Failed: "bg-red-50 text-red-700 border-red-200", Held: "bg-amber-50 text-amber-800 border-amber-200",
};
export function Pill({ s, children }: { s: string; children?: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[2px] text-[11px] font-semibold", PILL[s] || "bg-slate-50 text-slate-600 border-slate-200")}>
    <span className={cn("h-1.5 w-1.5 rounded-full", s === "Approved" || s === "Published" || s === "Current" || s === "Eligible" ? "bg-emerald-500" : s === "Submitted" ? "bg-blue-500" : s === "Returned" || s === "Stale" || s === "Held" ? "bg-amber-500" : s === "Scheduled" ? "bg-violet-500" : s === "Failed" ? "bg-red-500" : "bg-slate-400")} />
    {children ?? s}</span>;
}
export function Btn({ kind = "primary", size = "md", busy, icon: Icon, children, className, ...p }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "outline" | "ghost" | "danger" | "soft" | "success"; size?: "sm" | "md"; busy?: boolean; icon?: any }) {
  const k = {
    primary: "bg-[#1B2B6E] text-white hover:bg-[#263FA8] shadow-sm",
    outline: "border border-[#D7DFED] bg-white text-[#172B55] hover:border-[#B9C8EA] hover:bg-[#F8FAFE]",
    ghost: "text-[#2F57E4] hover:bg-[#EEF2FF]",
    danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
    soft: "bg-[#EEF2FF] text-[#263FA8] hover:bg-[#E0E7FF]",
    success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm",
  }[kind];
  return (
    <button {...p} disabled={p.disabled || busy}
      className={cn("inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-8 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]", k, className)}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : Icon ? <Icon className="h-3.5 w-3.5" strokeWidth={2.2} /> : null}{children}
    </button>
  );
}
export function Sel({ label, value, onChange, options, className, placeholder }:
  { label?: string; value: string | number | ""; onChange: (v: string) => void; options: { value: string | number; label: string }[]; className?: string; placeholder?: string }) {
  return (
    <label className={cn("block min-w-0", className)}>
      {label && <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">{label}</span>}
      <select value={String(value ?? "")} onChange={e => onChange(e.target.value)} aria-label={label || placeholder}
        className="h-9 w-full rounded-lg border border-[#D7DFED] bg-white px-2.5 text-[13px] text-[#172B55] shadow-sm focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]">
        {placeholder && <option value="">{placeholder}</option>}
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
export const inp = "h-9 w-full rounded-lg border border-[#D7DFED] bg-white px-3 text-[13px] text-[#172B55] shadow-sm placeholder:text-slate-400 focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]";
export function Toggle({ on, onChange, label, sub, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-[#E6EAF2] bg-[#FAFBFE] px-3.5 py-3", disabled && "opacity-60")}>
      <span className="min-w-0"><span className="block text-[13px] font-semibold text-[#172B55]">{label}</span>{sub && <span className="mt-0.5 block text-[12px] text-[#5B677E]">{sub}</span>}</span>
      <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}
        className={cn("relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-[#263FA8]" : "bg-slate-300")}>
        <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", on ? "left-[18px]" : "left-0.5")} />
      </button>
    </label>
  );
}
export function Progress({ pct, tone = "blue", className }: { pct: number; tone?: "blue" | "green" | "amber"; className?: string }) {
  return <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-[#E9EDF5]", className)}><div className={cn("h-full rounded-full transition-all", tone === "green" ? "bg-emerald-500" : tone === "amber" ? "bg-amber-500" : "bg-[#2F57E4]")} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}
export function Check({ ok, label }: { ok: boolean; label: string }) {
  return <span className={cn("inline-flex items-center gap-1 text-[11.5px] font-medium", ok ? "text-emerald-700" : "text-amber-700")}>{ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}{label}</span>;
}
export const initials = (n: string) => String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join("");
export function Avatar({ name }: { name: string }) {
  const h = [...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0);
  const tones = ["bg-[#EEF2FF] text-[#263FA8]", "bg-emerald-50 text-emerald-700", "bg-amber-50 text-amber-700", "bg-violet-50 text-violet-700", "bg-sky-50 text-sky-700", "bg-rose-50 text-rose-700"];
  return <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", tones[h % tones.length])}>{initials(name)}</span>;
}
export const fmtDate = (d?: string | null) => { if (!d) return "—"; const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(d); if (!m) return d; const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]; return `${+m[3]} ${M[+m[2] - 1]} ${m[1]}${m[4] ? `, ${m[4]}:${m[5]}` : ""}`; };
export const kb = (n: number) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
