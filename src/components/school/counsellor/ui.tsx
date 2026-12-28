"use client";
// AI Smart Counsellor — small visual pieces shared by the student view and Counsellor Studio.
import * as React from "react";
import { ChevronLeft } from "lucide-react";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";

export const post = <T = any,>(path: string, body: any) => api<T>(path, { method: "POST", body: JSON.stringify(body || {}) });

export const RIASEC_META: Record<string, { name: string; nick: string; color: string }> = {
  R: { name: "Realistic", nick: "The Doer", color: "#E07B39" },
  I: { name: "Investigative", nick: "The Thinker", color: "#3B6FD8" },
  A: { name: "Artistic", nick: "The Creator", color: "#B04FC7" },
  S: { name: "Social", nick: "The Helper", color: "#1F9D74" },
  E: { name: "Enterprising", nick: "The Persuader", color: "#D94B5E" },
  C: { name: "Conventional", nick: "The Organizer", color: "#5B6B8C" },
};
export const ORDER = ["R", "I", "A", "S", "E", "C"];

/** Hexagon radar for the six RIASEC scores (0–100). */
export function Radar({ scores, size = 220, compare }: { scores: Record<string, number>; size?: number; compare?: Record<string, number> | null }) {
  const c = size / 2, R = size / 2 - 28;
  const pt = (i: number, v: number) => {
    const a = (Math.PI / 180) * (-90 + i * 60);
    return [c + Math.cos(a) * R * (v / 100), c + Math.sin(a) * R * (v / 100)];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).map((n) => n.toFixed(1)).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="Interest profile" className="max-w-full">
      {[25, 50, 75, 100].map((g) => <polygon key={g} points={poly(ORDER.map(() => g))} fill={g === 100 ? "#F6F7FB" : "none"} stroke="#E2E6EF" strokeWidth={1} />)}
      {ORDER.map((_, i) => { const [x, y] = pt(i, 100); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="#E2E6EF" strokeWidth={1} />; })}
      {compare && <polygon points={poly(ORDER.map((k) => compare[k] || 0))} fill="rgba(148,163,184,0.12)" stroke="#94A3B8" strokeDasharray="4 3" strokeWidth={1.4} />}
      <polygon points={poly(ORDER.map((k) => scores[k] || 0))} fill="rgba(38,63,168,0.16)" stroke="#263FA8" strokeWidth={2} strokeLinejoin="round" />
      {ORDER.map((k, i) => { const [x, y] = pt(i, scores[k] || 0); return <circle key={k} cx={x} cy={y} r={3.4} fill="#fff" stroke={RIASEC_META[k].color} strokeWidth={2} />; })}
      {ORDER.map((k, i) => {
        const [x, y] = pt(i, 122);
        return (
          <g key={k}>
            <text x={x} y={y - 2} textAnchor="middle" fontSize={12} fontWeight={800} fill={RIASEC_META[k].color}>{k}</text>
            <text x={x} y={y + 11} textAnchor="middle" fontSize={9.5} fill="#64748B">{scores[k] ?? 0}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Horizontal score bar with label and value. */
export function ScoreBar({ label, value, color = "#263FA8", suffix = "", hint, max = 100 }: { label: React.ReactNode; value: number | null | undefined; color?: string; suffix?: string; hint?: React.ReactNode; max?: number }) {
  const v = value ?? 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[12.5px] font-semibold text-[#0B1020]">{label}</span>
        <span className="shrink-0 text-[12px] font-bold tabular-nums text-[#334155]">{value == null ? "—" : `${value}${suffix}`}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#EEF1F7]"><div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(2, Math.min(100, (v / max) * 100))}%`, background: color }} /></div>
      {hint && <div className="mt-0.5 text-[11.5px] text-[#64748B]">{hint}</div>}
    </div>
  );
}

/** Holland code letter tiles. */
export function CodeTiles({ code, size = "md" }: { code?: string | null; size?: "sm" | "md" | "lg" }) {
  if (!code) return null;
  const dim = size === "lg" ? "h-14 w-14 text-[26px] rounded-2xl" : size === "sm" ? "h-6 w-6 text-[12px] rounded-md" : "h-10 w-10 text-[19px] rounded-xl";
  return (
    <span className="inline-flex gap-1.5">
      {code.split("").map((l, i) => (
        <span key={i} title={RIASEC_META[l]?.name} className={cn("inline-flex items-center justify-center font-extrabold text-white shadow-sm", dim)} style={{ background: RIASEC_META[l]?.color, opacity: 1 - i * 0.12 }}>{l}</span>
      ))}
    </span>
  );
}

/** Fit ring (0–100). */
export function Ring({ value, size = 54, stroke = 6, color = "#263FA8", label }: { value: number; size?: number; stroke?: number; color?: string; label?: string }) {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90"><circle cx={size / 2} cy={size / 2} r={r} stroke="#EEF1F7" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${(C * Math.max(0, Math.min(100, value))) / 100} ${C}`} /></svg>
      <span className="absolute text-center leading-none"><span className="block text-[13px] font-extrabold tabular-nums text-[#0B1020]">{value}{label === undefined ? "%" : ""}</span>{label && <span className="block text-[9px] text-[#64748B]">{label}</span>}</span>
    </span>
  );
}

export function Pill({ children, tone = "slate", className }: { children: React.ReactNode; tone?: "slate" | "blue" | "green" | "amber" | "red" | "violet"; className?: string }) {
  const t = { slate: "bg-[#F1F4F9] text-[#475569] border-[#E2E8F0]", blue: "bg-[#EEF2FF] text-[#263FA8] border-[#D9E0FB]", green: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber: "bg-amber-50 text-amber-800 border-amber-200", red: "bg-rose-50 text-rose-700 border-rose-200", violet: "bg-violet-50 text-violet-700 border-violet-200" }[tone];
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[2px] text-[11px] font-semibold", t, className)}>{children}</span>;
}

export const TIER_TONE: Record<string, "red" | "amber" | "green"> = { Attention: "red", Watch: "amber", Steady: "green" };

export function SubHead({ title, desc, right }: { title: string; desc?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div className="flex items-start gap-2.5">
        <span aria-hidden className="mt-[3px] h-[18px] w-[4px] shrink-0 rounded-full bg-lx-primary" />
        <div><h2 className="text-[15px] font-bold leading-tight tracking-[-0.01em] text-lx-navy">{title}</h2>{desc && <p className="mt-0.5 text-[12.5px] text-[#667388]">{desc}</p>}</div>
      </div>
      {right}
    </div>
  );
}

export function BackTo({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label={`Back to ${label}`}
      className="inline-flex items-center gap-2 rounded-full border border-[#DCE1EC] bg-white py-[6px] pl-2 pr-3.5 text-[12.5px] font-semibold text-[#1E2A78] shadow-[0_1px_3px_rgba(23,43,85,0.08)] transition-all hover:border-[#B9C8EA] hover:shadow-[0_3px_10px_rgba(23,43,85,0.12)]">
      <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E7EAF4]"><ChevronLeft className="h-3 w-3" strokeWidth={2.4} /></span>{label}
    </button>
  );
}

/** Light markdown for counsellor replies: **bold**, *italic*, bullet / numbered lists, simple tables. */
export function Md({ text }: { text: string }) {
  const lines = String(text || "").split("\n");
  const out: React.ReactNode[] = [];
  const inline = (s: string, k: number) => {
    const parts = s.split(/(\*\*[^*]+\*\*|_[^_]+_|\*[^*]+\*)/g).filter(Boolean);
    return <React.Fragment key={k}>{parts.map((p, i) => p.startsWith("**") ? <b key={i} className="font-semibold text-[#0B1020]">{p.slice(2, -2)}</b> : /^(_|\*)/.test(p) && p.length > 2 ? <i key={i} className="text-[#64748B]">{p.slice(1, -1)}</i> : <React.Fragment key={i}>{p}</React.Fragment>)}</React.Fragment>;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\|/.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\|/.test(lines[i])) { if (!/^\|\s*-/.test(lines[i])) rows.push(lines[i].split("|").slice(1, -1).map((x) => x.trim())); i++; }
      i--;
      out.push(<div key={`t${i}`} className="my-1.5 overflow-x-auto rounded-lg border border-[#E2E6EF]"><table className="w-full text-[12px]"><tbody>{rows.map((r, ri) => <tr key={ri} className={ri === 0 ? "bg-[#F6F7FB] font-semibold" : "border-t border-[#EEF1F7]"}>{r.map((c, ci) => <td key={ci} className={cn("px-2.5 py-1.5 align-top", ci === 0 && "font-semibold text-[#334155]")}>{inline(c, ci)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    const bullet = /^\s*-\s+(.*)/.exec(l), num = /^\s*(\d+)\.\s+(.*)/.exec(l);
    if (bullet) out.push(<div key={i} className="flex gap-2 pl-1"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#263FA8]/60" /><span>{inline(bullet[1], i)}</span></div>);
    else if (num) out.push(<div key={i} className="flex gap-2 pl-0.5"><span className="w-4 shrink-0 text-right font-bold text-[#263FA8]">{num[1]}.</span><span>{inline(num[2], i)}</span></div>);
    else if (!l.trim()) out.push(<div key={i} className="h-1.5" />);
    else out.push(<p key={i}>{inline(l, i)}</p>);
  }
  return <div className="space-y-1 text-[13px] leading-relaxed text-[#334155]">{out}</div>;
}

/** CSV download from rows. */
export function downloadCsv(name: string, columns: string[], rows: Record<string, any>[]) {
  const esc = (v: any) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [columns.map(esc).join(","), ...rows.map((r) => columns.map((c) => esc(r[c])).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens a clean, print-ready sheet in a new window. */
export function printSheet(title: string, subtitle: string, bodyHtml: string, school = "Silver Oak International School") {
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) return;
  const when = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  w.document.write(`<!doctype html><html><head><title>${title}</title><style>
    body{font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#0B1020;margin:32px;font-size:12.5px;line-height:1.5}
    .eyebrow{font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:#263FA8;font-weight:700}
    h1{font-size:22px;margin:4px 0 2px;letter-spacing:-.02em} .sub{color:#475569;margin:0 0 14px}
    h2{font-size:14px;margin:18px 0 6px;border-bottom:1px solid #E2E6EF;padding-bottom:4px}
    table{border-collapse:collapse;width:100%;margin:6px 0} th,td{border:1px solid #E2E6EF;padding:5px 7px;text-align:left;vertical-align:top} th{background:#F6F7FB;font-size:11.5px}
    .bar{height:7px;background:#EEF1F7;border-radius:9px;overflow:hidden}.bar i{display:block;height:100%;background:#263FA8;border-radius:9px}
    .muted{color:#64748B}.foot{margin-top:26px;border-top:1px solid #E2E6EF;padding-top:8px;color:#64748B;font-size:11px;display:flex;justify-content:space-between}
    .chip{display:inline-block;border:1px solid #D9E0FB;background:#EEF2FF;color:#263FA8;border-radius:99px;padding:1px 8px;margin:1px 2px;font-size:11px;font-weight:600}
    @media print{body{margin:14mm}.noprint{display:none}}
  </style></head><body>
  <div class="noprint" style="margin-bottom:14px"><button onclick="window.print()" style="background:#263FA8;color:#fff;border:0;border-radius:8px;padding:7px 14px;font-weight:600;cursor:pointer">Print / Save as PDF</button></div>
  <div class="eyebrow">${school} · AI Smart Counsellor</div><h1>${title}</h1><p class="sub">${subtitle}</p>${bodyHtml}
  <div class="foot"><span>Confidential — for the student, family and authorised school staff.</span><span>Generated ${when}</span></div></body></html>`);
  w.document.close();
}
export const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
