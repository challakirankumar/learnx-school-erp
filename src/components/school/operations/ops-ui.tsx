"use client";
// Operations suite — shared kit: API helpers, module header, KPI strip, spec-driven form modal,
// person picker, searchable record table, status pills and the print-preview window.
import * as React from "react";
import { Printer, X, Search, Loader2, Download, type LucideIcon } from "lucide-react";
import { api, apiUrl } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import { Btn, inp, useToast } from "../academics/rw-ui";

export { Btn, inp, useToast, Card, Stat, Sel, Toggle, Progress, ToastHost, fileToBase64 } from "../academics/rw-ui";

/* ───── API ───── */
export const ox = <T = any,>(path: string, body?: any, method?: string) =>
  api<T>(`/api/ox${path}`, body === undefined && !method ? {} : { method: method || "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export function useOx<T = any>(path: string | null, deps: any[] = []) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(!!path);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!path) { setLoading(false); return; }
    let live = true; setLoading(true); setError(null);
    ox<T>(path).then(d => { if (live) { setData(d); setLoading(false); } }).catch(e => { if (live) { setError(e.message); setLoading(false); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, ...deps]);
  return { data, error, loading, reload: () => setTick(t => t + 1) };
}

/** Run an action with a toast for the result; returns the response or null on error. */
export function useAct(after?: () => void) {
  const toast = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const act = React.useCallback(async (key: string, fn: () => Promise<any>, ok?: string | ((r: any) => string)) => {
    setBusy(key);
    try { const r = await fn(); if (ok) toast(typeof ok === "function" ? ok(r) : ok); if (r?.warning) toast(r.warning, "info"); after?.(); return r; }
    catch (e: any) { toast(e.message || "Something went wrong", "err"); return null; }
    finally { setBusy(null); }
  }, [after, toast]);
  return { act, busy };
}

export async function oxDownload(path: string, fallback = "download") {
  const token = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
  const res = await fetch(apiUrl(`/api/ox${path}`), { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob(); const cd = res.headers.get("content-disposition") || "";
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = /filename="?([^";]+)"?/.exec(cd)?.[1] || fallback; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ───── formatting ───── */
export const inr = (n: any) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
export const inr2 = (n: any) => `₹${(Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dmy = (d?: string | null) => { if (!d) return "—"; const x = new Date(d.length <= 10 ? d + "T00:00:00" : d.replace(" ", "T")); return isNaN(+x) ? d : x.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); };
export const dmyt = (d?: string | null) => { if (!d) return "—"; const x = new Date(d.replace(" ", "T")); return isNaN(+x) ? d : x.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }); };
export const hm = (d?: string | null) => (d ? (d.length > 10 ? d.slice(11, 16) : d.slice(0, 5)) : "—");
export const todayISO = () => new Date().toISOString().slice(0, 10);

/* ───── status pill ───── */
const TONE: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-800 border-emerald-200", blue: "bg-blue-50 text-blue-800 border-blue-200", amber: "bg-amber-50 text-amber-800 border-amber-200",
  red: "bg-red-50 text-red-700 border-red-200", slate: "bg-slate-100 text-slate-600 border-slate-200", violet: "bg-violet-50 text-violet-800 border-violet-200",
};
const DOT: Record<string, string> = { green: "bg-emerald-500", blue: "bg-blue-500", amber: "bg-amber-500", red: "bg-red-500", slate: "bg-slate-400", violet: "bg-violet-500" };
const AUTO: [RegExp, string][] = [
  [/^(active|online|approved|published|returned|received|served|present|resolved|completed|checked out|released|delivered|fulfilled|good|charged|closed|dispatched|in stock|available)/i, "green"],
  [/^(en route|booked|issued|confirmed|scheduled|inside|open|out|expected|in use)/i, "blue"],
  [/^(pending|draft|late|awaiting|waiting|low|half day|fair|medium|missing|unclaimed|due soon|maintenance)/i, "amber"],
  [/^(overdue|rejected|cancelled|offline|expired|blocked|absent|high|critical|out of stock|lost|damaged|poor|waived)/i, "red"],
];
export function Pill({ s, tone, children }: { s?: string | null; tone?: string; children?: React.ReactNode }) {
  const t = tone || AUTO.find(([re]) => re.test(String(s || "")))?.[1] || "slate";
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[2px] text-[11px] font-semibold", TONE[t])}>
    <span className={cn("h-1.5 w-1.5 rounded-full", DOT[t])} />{children ?? (s ? s.charAt(0).toUpperCase() + s.slice(1) : "—")}</span>;
}

/* ───── module header ───── */
export function OxHeader({ title, subtitle, icon: Icon, actions, chips }: { title: string; subtitle: string; icon: LucideIcon; actions?: React.ReactNode; chips?: string[] }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#1B2B6E] bg-[linear-gradient(135deg,#0B1020_0%,#1B2B6E_60%,#263FA8_100%)] px-5 py-4 text-white shadow-[0_10px_30px_rgba(11,16,32,0.18)]">
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/5" />
      <div aria-hidden className="pointer-events-none absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-[#5B7BFF]/10" />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#1B2B6E] shadow"><Icon className="h-5 w-5" strokeWidth={2} /></div>
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-white/60">Operations</div>
            <h1 className="text-[19px] font-bold leading-tight tracking-[-0.02em]">{title}</h1>
            <p className="mt-0.5 text-[12.5px] text-white/75">{subtitle}</p>
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {chips && chips.length > 0 && <div className="relative mt-3 flex flex-wrap gap-1.5">{chips.map(c => <span key={c} className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/85">{c}</span>)}</div>}
    </div>
  );
}
/** White-on-navy header button. */
export function HBtn({ icon: Icon, children, onClick, solid }: { icon?: LucideIcon; children: React.ReactNode; onClick?: () => void; solid?: boolean }) {
  return <button onClick={onClick} className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold transition", solid ? "bg-white text-[#1B2B6E] shadow hover:bg-[#EEF2FF]" : "border border-white/25 bg-white/10 text-white hover:bg-white/20")}>{Icon && <Icon className="h-3.5 w-3.5" strokeWidth={2.3} />}{children}</button>;
}

/* ───── KPI strip ───── */
export type Kpi = { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: LucideIcon; tone?: "blue" | "green" | "amber" | "red" | "violet" | "slate" };
const KT: Record<string, string> = { blue: "bg-[#EEF2FF] text-[#263FA8]", green: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-700", red: "bg-red-50 text-red-600", violet: "bg-violet-50 text-violet-700", slate: "bg-slate-100 text-slate-600" };
export function KpiStrip({ items }: { items: Kpi[] }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-3", items.length >= 6 ? "xl:grid-cols-6" : items.length === 5 ? "xl:grid-cols-5" : "xl:grid-cols-4")}>
      {items.map(k => (
        <div key={k.label} className="rounded-2xl border border-[#E2E6EF] bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:shadow-[0_8px_20px_rgba(15,23,42,0.07)]">
          <div className="flex items-start justify-between gap-2">
            <span className="pt-1 text-[10.5px] font-bold uppercase leading-tight tracking-[0.07em] text-[#5B677E]">{k.label}</span>
            {k.icon && <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", KT[k.tone || "blue"])}><k.icon className="h-[15px] w-[15px]" strokeWidth={2.1} /></span>}
          </div>
          <div className="mt-0.5 text-[21px] font-bold leading-tight tracking-[-0.02em] text-[#0B1020]">{k.value}</div>
          {k.hint && <div className="mt-0.5 truncate text-[11.5px] text-[#5B677E]">{k.hint}</div>}
        </div>
      ))}
    </div>
  );
}

/* ───── tabs ───── */
export function OxTabs({ tabs, value, onChange }: { tabs: { key: string; label: string; icon?: LucideIcon; count?: number }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="lx-scroll -mx-1 flex gap-1 overflow-x-auto rounded-2xl border border-[#E2E6EF] bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" role="tablist">
      {tabs.map(t => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-[12.5px] font-semibold transition",
            value === t.key ? "bg-[#1B2B6E] text-white shadow-sm" : "text-[#475569] hover:bg-[#F3F5FB] hover:text-[#0B1020]")}>
          {t.icon && <t.icon className="h-3.5 w-3.5" strokeWidth={2.2} />}{t.label}
          {t.count != null && <span className={cn("rounded-full px-1.5 text-[10.5px]", value === t.key ? "bg-white/20" : "bg-[#EEF1F8] text-[#475569]")}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ───── table with search ───── */
export type Col<T> = { key: string; label: string; render?: (r: T) => React.ReactNode; className?: string };
export function OxTable<T extends Record<string, any>>({ rows, cols, search, empty = "Nothing here yet.", toolbar, pageSize = 12, rowKey, onRow }:
  { rows: T[]; cols: Col<T>[]; search?: (r: T) => string; empty?: string; toolbar?: React.ReactNode; pageSize?: number; rowKey?: (r: T) => any; onRow?: (r: T) => void }) {
  const [q, setQ] = React.useState(""); const [page, setPage] = React.useState(1);
  const list = React.useMemo(() => (q && search ? rows.filter(r => search(r).toLowerCase().includes(q.toLowerCase())) : rows), [rows, q, search]);
  const pages = Math.max(1, Math.ceil(list.length / pageSize)); const p = Math.min(page, pages);
  const view = list.slice((p - 1) * pageSize, p * pageSize);
  return (
    <div>
      {(search || toolbar) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {search && <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="Search…" aria-label="Search" className={cn(inp, "pl-8")} /></div>}
          {toolbar}
        </div>
      )}
      <div className="lx-scroll overflow-x-auto rounded-xl border border-[#E6EAF2]">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead><tr className="bg-[#F7F9FD]">{cols.map(c => <th key={c.key} className={cn("whitespace-nowrap px-3 py-2.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#5B677E]", c.className)}>{c.label}</th>)}</tr></thead>
          <tbody>
            {view.length === 0 && <tr><td colSpan={cols.length} className="px-3 py-10 text-center text-[13px] text-[#5B677E]">{q ? "No match for your search." : empty}</td></tr>}
            {view.map((r, i) => (
              <tr key={rowKey ? rowKey(r) : r.id ?? i} onClick={onRow ? () => onRow(r) : undefined} className={cn("border-t border-[#EEF1F6] transition hover:bg-[#FAFBFE]", onRow && "cursor-pointer")}>
                {cols.map(c => <td key={c.key} className={cn("px-3 py-2.5 align-middle text-[12.5px] text-[#172B55]", c.className)}>{c.render ? c.render(r) : (r[c.key] ?? "—")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length > pageSize && (
        <div className="mt-2.5 flex items-center justify-between text-[12px] text-[#5B677E]">
          <span>{(p - 1) * pageSize + 1}–{Math.min(p * pageSize, list.length)} of {list.length}</span>
          <div className="flex gap-1"><Btn size="sm" kind="outline" disabled={p <= 1} onClick={() => setPage(p - 1)}>Previous</Btn><Btn size="sm" kind="outline" disabled={p >= pages} onClick={() => setPage(p + 1)}>Next</Btn></div>
        </div>
      )}
    </div>
  );
}

/* ───── dialog ───── */
export function Dialog({ open, onClose, title, eyebrow, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: string; eyebrow?: string; children: React.ReactNode; footer?: React.ReactNode; size?: "md" | "lg" | "xl" }) {
  React.useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[#0B1020]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn("relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl", size === "xl" ? "max-w-5xl" : size === "lg" ? "max-w-3xl" : "max-w-xl")}>
        <header className="flex items-start justify-between gap-3 border-b border-[#E6EAF2] px-5 py-3.5">
          <div>{eyebrow && <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#263FA8]">{eyebrow}</div>}<h2 className="text-[15.5px] font-bold text-[#0B1020]">{title}</h2></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0B1020]"><X className="h-4 w-4" /></button>
        </header>
        <div className="lx-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E6EAF2] bg-[#F8FAFD] px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

/* ───── person picker ───── */
export type Person = { id: number; name: string; code?: string; class?: string; type?: string; gender?: string };
export function PersonPicker({ type = "student", scope, value, onChange, placeholder }: { type?: "student" | "staff"; scope?: string; value: Person | null; onChange: (p: Person | null) => void; placeholder?: string }) {
  const [q, setQ] = React.useState(""); const [rows, setRows] = React.useState<Person[]>([]); const [open, setOpen] = React.useState(false); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return; let live = true; setBusy(true);
    const t = setTimeout(() => ox(`/people?type=${type}&q=${encodeURIComponent(q)}${scope ? `&scope=${scope}` : ""}`).then(r => { if (live) { setRows(r.rows); setBusy(false); } }).catch(() => live && setBusy(false)), 220);
    return () => { live = false; clearTimeout(t); };
  }, [q, open, type, scope]);
  if (value) return (
    <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-[#C9D4F0] bg-[#F5F7FE] px-3 text-[13px]">
      <span className="min-w-0 truncate"><b className="text-[#0B1020]">{value.name}</b> <span className="text-[#5B677E]">· {value.code}{value.class ? ` · ${value.class}` : ""}</span></span>
      <button type="button" onClick={() => onChange(null)} className="text-[12px] font-semibold text-[#263FA8] hover:underline">Change</button>
    </div>
  );
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input value={q} onChange={e => setQ(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 180)}
        placeholder={placeholder || (type === "staff" ? "Search staff by name or ID…" : "Search student by name or admission no…")} className={cn(inp, "pl-8")} aria-label={placeholder || "Search person"} />
      {open && (
        <div className="lx-scroll absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-[#E2E6EF] bg-white py-1 shadow-xl">
          {busy && <div className="flex items-center gap-2 px-3 py-2 text-[12px] text-[#5B677E]"><Loader2 className="h-3 w-3 animate-spin" />Searching…</div>}
          {!busy && rows.length === 0 && <div className="px-3 py-2 text-[12px] text-[#5B677E]">No match.</div>}
          {!busy && rows.map(r => (
            <button type="button" key={r.id} onMouseDown={() => { onChange(r); setQ(""); }} className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-[#F3F5FB]">
              <span className="truncate font-semibold text-[#0B1020]">{r.name}</span><span className="shrink-0 text-[11.5px] text-[#5B677E]">{r.code} · {r.class}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───── spec-driven form ───── */
export type FieldSpec = {
  k: string; label: string; type?: "text" | "number" | "date" | "time" | "datetime-local" | "select" | "textarea" | "checkbox" | "student" | "staff" | "photo";
  options?: (string | { value: string | number; label: string })[]; required?: boolean; span?: 1 | 2 | 3; placeholder?: string; hint?: string; section?: string;
};
export function FormModal({ open, onClose, title, eyebrow, fields, initial, onSubmit, submitLabel = "Save", size = "lg", note }:
  { open: boolean; onClose: () => void; title: string; eyebrow?: string; fields: FieldSpec[]; initial?: Record<string, any>; onSubmit: (v: Record<string, any>) => Promise<any>; submitLabel?: string; size?: "md" | "lg" | "xl"; note?: React.ReactNode }) {
  const [v, setV] = React.useState<Record<string, any>>({}); const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setV({ ...(initial || {}) }); setErr(null); } }, [open, initial]);
  const set = (k: string, x: any) => setV(o => ({ ...o, [k]: x }));
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const miss = fields.find(f => f.required && (v[f.k] == null || v[f.k] === ""));
    if (miss) { setErr(`${miss.label} is required.`); return; }
    setBusy(true); setErr(null);
    try { const payload = { ...v }; for (const f of fields) if ((f.type === "student" || f.type === "staff") && payload[f.k] && typeof payload[f.k] === "object") payload[f.k] = payload[f.k].id; await onSubmit(payload); onClose(); }
    catch (e: any) { setErr(e.message || "Could not save"); } finally { setBusy(false); }
  };
  let lastSection: string | undefined;
  return (
    <Dialog open={open} onClose={onClose} title={title} eyebrow={eyebrow} size={size}
      footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={busy} onClick={() => submit()}>{submitLabel}</Btn></>}>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {note && <div className="sm:col-span-3">{note}</div>}
        {fields.map(f => {
          const head = f.section && f.section !== lastSection ? (lastSection = f.section) : null;
          const val = v[f.k] ?? "";
          const control = f.type === "select" ? (
            <select value={String(val)} onChange={e => set(f.k, e.target.value)} className={inp} aria-label={f.label}>
              <option value="">Select…</option>
              {(f.options || []).map(o => typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : f.type === "textarea" ? (
            <textarea value={val} onChange={e => set(f.k, e.target.value)} rows={3} placeholder={f.placeholder} aria-label={f.label} className={cn(inp, "h-auto py-2")} />
          ) : f.type === "checkbox" ? (
            <label className="flex h-9 items-center gap-2 text-[13px] text-[#172B55]"><input type="checkbox" checked={!!val} onChange={e => set(f.k, e.target.checked)} className="h-4 w-4 accent-[#263FA8]" />{f.placeholder || "Yes"}</label>
          ) : f.type === "student" || f.type === "staff" ? (
            <PersonPicker type={f.type} value={typeof val === "object" && val ? val : null} onChange={p => set(f.k, p)} />
          ) : f.type === "photo" ? (
            <div className="flex items-center gap-3">
              {val ? <img src={val} alt="" className="h-14 w-14 rounded-lg border object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-dashed text-[10px] text-slate-400">No photo</div>}
              <input type="file" accept="image/*" aria-label={f.label} onChange={async e => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 300_000) { setErr("Photo must be under 300 KB."); return; } const r = new FileReader(); r.onload = () => set(f.k, String(r.result)); r.readAsDataURL(file); }} className="text-[12px]" />
            </div>
          ) : (
            <input type={f.type || "text"} value={val} onChange={e => set(f.k, e.target.value)} placeholder={f.placeholder} aria-label={f.label} className={inp} step={f.type === "number" ? "any" : undefined} />
          );
          return (
            <React.Fragment key={f.k}>
              {head && <div className="mt-1 border-b border-[#EEF1F6] pb-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#263FA8] sm:col-span-3">{head}</div>}
              <label className={cn("block", f.span === 3 || f.type === "textarea" ? "sm:col-span-3" : f.span === 2 ? "sm:col-span-2" : "")}>
                <span className="mb-1 block text-[12px] font-semibold text-[#172B55]">{f.label}{f.required && <span className="text-red-500"> *</span>}</span>
                {control}
                {f.hint && <span className="mt-0.5 block text-[11px] text-slate-400">{f.hint}</span>}
              </label>
            </React.Fragment>
          );
        })}
        {err && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] font-medium text-red-700 sm:col-span-3">{err}</div>}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/* ───── empty/loading ───── */
export function Loading({ rows = 6 }: { rows?: number }) {
  return <div className="space-y-2">{Array.from({ length: rows }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-[#EEF1F7]" />)}</div>;
}
export function Failed({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-6 text-center text-[13px] text-red-700">{message}{onRetry && <div className="mt-2"><Btn size="sm" kind="outline" onClick={onRetry}>Try again</Btn></div>}</div>;
}

/* ───── insight bar ───── */
export function Bars({ data, unit = "", max }: { data: { label: string; value: number; tone?: string }[]; unit?: string; max?: number }) {
  const m = max ?? Math.max(1, ...data.map(d => d.value));
  return (
    <div className="space-y-2">
      {data.map(d => (
        <div key={d.label}>
          <div className="mb-0.5 flex justify-between gap-2 text-[12px]"><span className="truncate font-medium text-[#172B55]">{d.label}</span><span className="shrink-0 font-semibold text-[#0B1020]">{d.value.toLocaleString("en-IN")}{unit}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-[#EEF1F7]"><div className={cn("h-full rounded-full", d.tone || "bg-[#2F57E4]")} style={{ width: `${Math.min(100, (d.value / m) * 100)}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

/* ═════════ PRINT PREVIEW ═════════ */
type Head = { school: string; address?: string; phone?: string | null; email?: string | null; principal?: string | null };
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
export const E = esc;
const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0B1020;background:#EEF1F7}
.page{background:#fff;margin:18px auto;padding:28px 32px;max-width:780px;border-radius:10px;box-shadow:0 8px 30px rgba(11,16,32,.10)}
.page.a5{max-width:560px}.page.card{max-width:380px;padding:0;overflow:hidden}
.hd{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:3px solid #1B2B6E;padding-bottom:12px;margin-bottom:16px}
.logo{width:46px;height:46px;border-radius:12px;background:linear-gradient(135deg,#0B1020,#263FA8);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px}
.sch{font-size:17px;font-weight:800;letter-spacing:-.02em}.addr{font-size:11px;color:#5B677E;margin-top:2px}
.doc{text-align:right}.doc .t{font-size:11px;font-weight:800;letter-spacing:.14em;color:#263FA8;text-transform:uppercase}.doc .n{font-size:15px;font-weight:800;margin-top:2px}.doc .d{font-size:11px;color:#5B677E}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 18px;margin:10px 0 14px}.grid.three{grid-template-columns:1fr 1fr 1fr}
.k{font-size:9.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#5B677E}.v{font-size:13px;font-weight:600;margin-top:1px}
table{width:100%;border-collapse:collapse;margin:8px 0;font-size:12px}th{background:#F3F5FB;text-align:left;font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:#5B677E;padding:7px 8px}td{padding:7px 8px;border-bottom:1px solid #EEF1F6}
.r{text-align:right}.tot td{font-weight:800;font-size:13px;border-top:2px solid #1B2B6E;border-bottom:0}
.box{border:1px solid #E2E6EF;border-radius:10px;padding:10px 12px;margin:10px 0;background:#FAFBFE;font-size:12px}
.stamp{display:inline-block;border:2px solid currentColor;border-radius:8px;padding:3px 10px;font-weight:800;letter-spacing:.12em;font-size:12px;transform:rotate(-4deg)}
.ok{color:#047857}.warn{color:#B45309}.bad{color:#B91C1C}
.sig{display:flex;justify-content:space-between;gap:24px;margin-top:42px}.sig div{flex:1;border-top:1px solid #94A3B8;padding-top:5px;font-size:10.5px;color:#5B677E;text-align:center}
.foot{margin-top:16px;font-size:10px;color:#94A3B8;text-align:center}
.cut{border-top:1px dashed #94A3B8;margin:22px 0 14px;position:relative}.cut span{position:absolute;top:-8px;left:50%;transform:translateX(-50%);background:#fff;padding:0 8px;font-size:9.5px;color:#94A3B8;letter-spacing:.1em}
.badge-top{background:linear-gradient(135deg,#0B1020,#1B2B6E 60%,#263FA8);color:#fff;padding:18px 20px}
.badge-body{padding:16px 20px}.big{font-size:22px;font-weight:800;letter-spacing:-.02em}
.menu td,.menu th{border:1px solid #E2E6EF;vertical-align:top}.menu td{font-size:11px}
@media print{body{background:#fff}.page{box-shadow:none;margin:0 auto;border-radius:0}}`;
export function docHtml(head: Head, title: string, no: string, date: string, body: string, opts: { size?: "a4" | "a5" | "card"; raw?: boolean } = {}) {
  const ini = esc(head.school.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join(""));
  const header = `<div class="hd"><div style="display:flex;gap:12px;align-items:center"><div class="logo">${ini}</div><div><div class="sch">${esc(head.school)}</div><div class="addr">${esc(head.address || "")}${head.phone ? ` · ${esc(head.phone)}` : ""}</div></div></div><div class="doc"><div class="t">${esc(title)}</div><div class="n">${esc(no)}</div><div class="d">${esc(date)}</div></div></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} ${esc(no)}</title><style>${CSS}</style></head><body><div class="page ${opts.size || "a4"}">${opts.raw ? body : header + body}</div></body></html>`;
}
export const kv = (pairs: [string, any][], three = false) => `<div class="grid${three ? " three" : ""}">${pairs.map(([k, v]) => `<div><div class="k">${esc(k)}</div><div class="v">${esc(v ?? "—") || "—"}</div></div>`).join("")}</div>`;

const PreviewCtx = React.createContext<(p: { title: string; load: () => Promise<string> }) => void>(() => {});
export const usePreview = () => React.useContext(PreviewCtx);
export function PreviewHost({ children }: { children: React.ReactNode }) {
  const [p, setP] = React.useState<{ title: string; load: () => Promise<string> } | null>(null);
  const [html, setHtml] = React.useState<string | null>(null); const [err, setErr] = React.useState<string | null>(null);
  const ref = React.useRef<HTMLIFrameElement>(null);
  React.useEffect(() => { if (!p) return; setHtml(null); setErr(null); p.load().then(setHtml).catch(e => setErr(e.message)); }, [p]);
  const download = () => { if (!html) return; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([html], { type: "text/html" })); a.download = `${(p?.title || "document").replace(/[^\w-]+/g, "-")}.html`; a.click(); };
  return (
    <PreviewCtx.Provider value={setP}>
      {children}
      {p && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-[#0B1020]/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`Preview ${p.title}`}>
          <div className="flex items-center justify-between gap-3 bg-[#0B1020] px-5 py-3 text-white">
            <div><div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-white/55">Print preview</div><div className="text-[14.5px] font-bold">{p.title}</div></div>
            <div className="flex gap-2">
              <HBtn icon={Download} onClick={download}>Download</HBtn>
              <HBtn icon={Printer} solid onClick={() => ref.current?.contentWindow?.print()}>Print</HBtn>
              <button onClick={() => setP(null)} aria-label="Close preview" className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"><X className="h-4 w-4" /></button>
            </div>
          </div>
          <div className="flex-1 overflow-hidden">
            {err ? <div className="m-8 rounded-xl bg-white p-6 text-center text-red-700">{err}</div> : !html ? <div className="flex h-full items-center justify-center text-white/80"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Preparing document…</div>
              : <iframe ref={ref} title={p.title} srcDoc={html} className="h-full w-full border-0 bg-[#EEF1F7]" />}
          </div>
        </div>
      )}
    </PreviewCtx.Provider>
  );
}
