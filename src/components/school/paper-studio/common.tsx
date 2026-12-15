"use client";
import React from "react";
import { Check } from "lucide-react";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";

/** Paper Studio API: every endpoint answers { ok, data }. */
export async function ps<T = any>(path: string, method: "GET" | "POST" | "PUT" | "DELETE" = "GET", body?: any): Promise<T> {
  const r = await api<any>("/api/ps" + path, method === "GET" ? {} : { method, body: JSON.stringify(body ?? {}) });
  return r?.data as T;
}

export const KIND_LABEL: Record<string, string> = { paper: "Question paper", quiz: "Quiz", homework: "Homework" };
export const STATUS_TONE: Record<string, string> = {
  Draft: "bg-slate-100 text-slate-700 border-slate-200",
  Submitted: "bg-amber-50 text-amber-800 border-amber-200",
  Returned: "bg-rose-50 text-rose-700 border-rose-200",
  Approved: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Final: "bg-[#1E2A78] text-white border-[#1E2A78]",
};
export const DIFF_TONE: Record<string, string> = { easy: "bg-emerald-50 text-emerald-700", medium: "bg-amber-50 text-amber-700", hard: "bg-rose-50 text-rose-700" };
export const RICH_TONE: Record<string, string> = { rich: "bg-emerald-50 text-emerald-700 border-emerald-200", good: "bg-sky-50 text-sky-700 border-sky-200", basic: "bg-slate-50 text-slate-600 border-slate-200" };
export const RICH_LABEL: Record<string, string> = { rich: "Rich question pool", good: "Good pool", basic: "Basic — review questions" };

export function StatusPill({ status }: { status: string }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2 py-[2px] text-[11px] font-bold uppercase tracking-wide", STATUS_TONE[status] || STATUS_TONE.Draft)}>{status}</span>;
}

export function Chip({ active, onClick, children, className, title, disabled }: { active?: boolean; onClick?: () => void; children: React.ReactNode; className?: string; title?: string; disabled?: boolean }) {
  return (
    <button type="button" title={title} disabled={disabled} onClick={onClick} aria-pressed={!!active}
      className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-all disabled:opacity-40",
        active ? "border-[#1E2A78] bg-[#1E2A78] text-white shadow-[0_4px_12px_rgba(30,42,120,.25)]" : "border-lx-border bg-white text-lx-navy hover:border-[#9AA6CF] hover:bg-[#F5F7FD]", className)}>
      {active && <Check className="h-3.5 w-3.5" />}{children}
    </button>
  );
}

/** Segmented control. */
export function Segmented<T extends string>({ value, onChange, options, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; hint?: string }[]; size?: "sm" | "md" }) {
  return (
    <div className="inline-flex rounded-xl border border-lx-border bg-[#F4F6FB] p-0.5" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} title={o.hint} onClick={() => onChange(o.value)}
          className={cn("rounded-[10px] font-semibold transition-all", size === "sm" ? "px-2.5 py-1 text-[11.5px]" : "px-3.5 py-1.5 text-[12.5px]",
            value === o.value ? "bg-white text-[#1E2A78] shadow-[0_1px_4px_rgba(15,23,42,.14)]" : "text-slate-500 hover:text-lx-navy")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Curriculum → Blueprint → Preview & edit. */
export function Stepper({ step, onStep, canGo }: { step: number; onStep?: (n: number) => void; canGo?: (n: number) => boolean }) {
  const steps = [
    { t: "Curriculum", d: "Board, grade, subject, chapters" },
    { t: "Blueprint", d: "Pattern, marks, difficulty, sets" },
    { t: "Preview & edit", d: "Edit, diagrams, answer key, print" },
  ];
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="Steps">
      {steps.map((s, i) => {
        const n = i + 1, done = step > n, cur = step === n, ok = !canGo || canGo(n);
        return (
          <li key={s.t} className="flex items-center gap-2">
            <button type="button" disabled={!onStep || !ok} onClick={() => onStep?.(n)} aria-current={cur ? "step" : undefined}
              className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all disabled:cursor-default",
                cur ? "border-[#1E2A78] bg-white shadow-[0_6px_18px_rgba(30,42,120,.14)]" : done ? "border-emerald-200 bg-emerald-50/60" : "border-lx-border bg-white/70")}>
              <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold",
                cur ? "bg-[#1E2A78] text-white" : done ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500")}>{done ? <Check className="h-4 w-4" /> : n}</span>
              <span>
                <span className={cn("block text-[12.5px] font-bold", cur ? "text-[#0B1020]" : "text-slate-600")}>{s.t}</span>
                <span className="hidden text-[11px] text-slate-500 md:block">{s.d}</span>
              </span>
            </button>
            {i < steps.length - 1 && <span className={cn("hidden h-px w-8 sm:block", done ? "bg-emerald-300" : "bg-slate-200")} />}
          </li>
        );
      })}
    </ol>
  );
}

export function Num({ value, onChange, min = 0, max = 99, className, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; className?: string; label?: string }) {
  return (
    <input type="number" aria-label={label} value={Number.isFinite(value) ? value : 0} min={min} max={max}
      onChange={(e) => onChange(Math.max(min, Math.min(max, Math.round(+e.target.value || 0))))}
      className={cn("h-8 w-14 rounded-lg border border-lx-border bg-white px-2 text-center text-[12.5px] text-lx-navy focus:border-lx-primary focus:outline-none", className)} />
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (b: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-[#1E2A78]" : "bg-slate-300")}>
        <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </button>
      <span><span className="block text-[12.5px] font-medium text-lx-navy">{label}</span>{hint && <span className="block text-[11.5px] text-slate-500">{hint}</span>}</span>
    </label>
  );
}

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
export const fmtDate = (s?: string) => (s ? new Date(s.replace(" ", "T") + (s.includes("Z") || s.length <= 10 ? "" : "Z")).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: s.length > 10 ? "2-digit" : undefined, minute: s.length > 10 ? "2-digit" : undefined }) : "");

/** Image file → data URL, scaled down so papers stay light. */
export function fileToDataUrl(file: File, max = 1100): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) return reject(new Error("Choose an image file (PNG, JPG, SVG or GIF)."));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error("Could not read the file."));
    fr.onload = () => {
      const src = String(fr.result);
      if (file.type === "image/svg+xml") return resolve(src);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const g = c.getContext("2d")!;
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.88));
      };
      img.onerror = () => reject(new Error("This image could not be opened."));
      img.src = src;
    };
    fr.readAsDataURL(file);
  });
}
