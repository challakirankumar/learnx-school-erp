"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Document preview & print system (user request): one shared overlay that shows any
// generated document — report card, score card, invoice, transcript, board pack,
// attendance report, question paper — as a true A4 preview with zoom controls, and
// prints ONLY that document. The print output (paper or Save-as-PDF) contains the
// document alone: the overlay is portaled to <body> as .lx-doc-print-root and the
// @media print rules in globals.css hide every other app element.
import * as React from "react";
import { createPortal } from "react-dom";
import { X, Printer, ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";

/* ===================== School letterhead (print standard) =====================
   Rich, class-standard header for EVERY printed document: logo + school name
   placed correctly, affiliation line, contact strip, ruled divider. Used by all
   DocPage documents (vouchers, statements, registers, reports).
   Values mirror the live school settings (Settings ▸ School) — the demo identity:
   CBSE · Affiliation No. 1130457, 12 Silver Oak Avenue, Indiranagar, Bengaluru. */
export const SCHOOL_LETTERHEAD = {
  name: "Silver Oak High School",
  board: "CBSE",
  affiliation: "CBSE · Affiliation No. 1130457",
  address: "12 Silver Oak Avenue, Indiranagar, Bengaluru, Karnataka 560038",
  phone: "+91 80 4123 5600",
  email: "office@silveroakhigh.edu.in",
  principal: "Dr. Anjali Menon",
};

export function DocLetterhead({ compact = false, docTitle, docMeta }:
  { compact?: boolean; docTitle?: string; docMeta?: string[] }) {
  return (
    <div className="lx-letterhead">
      <div className={cn("flex items-center gap-4", compact ? "pb-2.5" : "pb-3")}>
        <img src="/learnx-x.png" alt="" width={compact ? 44 : 54} height={compact ? 44 : 54}
          className={cn("select-none", compact ? "h-11 w-11" : "h-[54px] w-[54px]")} draggable={false} />
        <div className="min-w-0 flex-1">
          <div className={cn("font-bold leading-tight text-[#172B55]", compact ? "text-[17px] tracking-[0.02em]" : "text-[21px] tracking-[0.03em]")}>
            {SCHOOL_LETTERHEAD.name}
          </div>
          <div className="mt-0.5 text-[9.5px] font-medium uppercase tracking-[0.14em] text-[#5B6B8C]">
            {SCHOOL_LETTERHEAD.affiliation}
          </div>
          <div className="mt-1 text-[10px] leading-snug text-[#5B6B8C]">
            {SCHOOL_LETTERHEAD.address} &nbsp;·&nbsp; {SCHOOL_LETTERHEAD.phone} &nbsp;·&nbsp; {SCHOOL_LETTERHEAD.email}
          </div>
        </div>
        {docTitle && (
          <div className="shrink-0 text-right">
            <div className="rounded-md border border-[#3048B8]/25 bg-[#EEF2FF] px-3 py-1.5 text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#3048B8]">
              {docTitle}
            </div>
            {docMeta?.length ? (
              <div className="mt-1 space-y-0.5 text-right text-[9.5px] text-[#5B6B8C]">
                {docMeta.map((m, i) => <div key={i}>{m}</div>)}
              </div>
            ) : null}
          </div>
        )}
      </div>
      <div className="border-t-2 border-[#172B55]" />
      <div className="mt-px border-t border-[#B9C8EA]" />
    </div>
  );
}

/* Standard document footer: e-document clause (like the reference invoice design —
   "computer-generated, no physical seal required"), page marker, brand. */
export function DocFooter({ note }: { note?: string }) {
  return (
    <div className="mt-auto pt-3">
      <div className="border-t border-[#B9C8EA]" />
      <div className="flex items-end justify-between pt-1.5 text-[8.5px] text-[#5B6B8C]">
        <span>{note ?? `This is a computer-generated document of ${SCHOOL_LETTERHEAD.name} and does not require a physical signature or seal to be valid.`}</span>
        <span className="tabular-nums">Page · LearnX ERP</span>
      </div>
    </div>
  );
}

/* Signature area (print standard, user request — reference invoice design):
   four signatory slots with ruled lines and role subtitles, ready for the stamp. */
export function DocSignatures({ slots, note }: { slots?: { label: string; sub?: string }[]; note?: string }) {
  const list = slots?.length ? slots : [
    { label: "Prepared by", sub: "Finance Officer" },
    { label: "Verified by", sub: "Accountant" },
    { label: "Approved by", sub: "Principal" },
    { label: "Received by", sub: "Chairman / Board" },
  ];
  return (
    <div className="mt-8">
      <div className="grid grid-cols-2 gap-x-10 gap-y-5 sm:grid-cols-4">
        {list.map((s, i) => (
          <div key={i} className="text-center">
            <div className="h-10" aria-hidden />
            <div className="border-t border-[#93A3C4] pt-1.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#172B55]">{s.label}</div>
              {s.sub ? <div className="text-[9px] text-[#5B6B8C]">{s.sub}</div> : null}
            </div>
          </div>
        ))}
      </div>
      {note ? <div className="mt-2.5 text-center text-[9px] text-[#5B6B8C]">{note}</div> : null}
    </div>
  );
}

/* PrintDocs — hidden print portal. Renders A4 pages that are INVISIBLE on screen
   but become the ONLY printed content (body.lx-doc-printing + .lx-doc-print-only).
   Use for "Print" buttons on dashboard screens: the print output is the structured
   document with the school letterhead — never the whole page or dashboard. */
export function PrintDocs({ pages }: { pages: React.ReactNode[] }) {
  return createPortal(
    <div className="lx-doc-print-root lx-doc-print-only" aria-hidden>
      {pages.map((p, i) => (
        <div key={i} className={cn("lx-doc-page bg-white", i > 0 && "lx-doc-break")}>
          <div className="flex min-h-[1123px] flex-col px-10 py-8">{p}</div>
        </div>
      ))}
    </div>,
    document.body,
  );
}

/* Imperative helper: print already-rendered PrintDocs pages (adds the
   lx-doc-printing body class, prints, cleans up). */
export function printActiveDocs() {
  const body = document.body;
  body.classList.add("lx-doc-printing");
  const cleanup = () => body.classList.remove("lx-doc-printing");
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
  window.setTimeout(cleanup, 4000);
}

/* One A4 page (794×1123 px @96dpi). mb-6 spaces pages on screen; the print CSS
   strips it. Padding lives on an inner element — @page margin is 0 (no browser
   header/footer), so this inner padding IS the paper margin. */
export function DocPage({ children, className, pad = true }: { children?: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <div className={cn("lx-doc-page mb-6 shadow-[0_10px_30px_rgba(23,43,85,0.16)] ring-1 ring-black/5 last:mb-0", className)}>
      <div className={cn(pad && "px-10 py-9")}>{children}</div>
    </div>
  );
}

/* Render an HTML string (e.g. the AI Studio paper layout) as one A4 page. */
export function DocHtml({ html, className }: { html: string; className?: string }) {
  return <div className={cn("lx-doc-page mb-6 shadow-[0_10px_30px_rgba(23,43,85,0.16)] ring-1 ring-black/5 last:mb-0", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}

/* Small utilities used by documents */
export function DocKV({ k, v, className }: { k: string; v: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex justify-between gap-3 border-b border-slate-200/70 py-1 text-[12px] last:border-0", className)}>
      <span className="text-slate-500">{k}</span><span className="font-medium text-[#172B55]">{v}</span>
    </div>
  );
}
export function inr(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  return CUR() + n.toLocaleString(NLOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function twoDigits(n: number): string { return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? " " + ONES[n % 10] : ""}`; }
function toWords(n: number): string {
  if (n <= 0) return "Zero";
  const parts: string[] = [];
  const push = (s: string) => { if (s) parts.push(s); };
  if (n >= 10000000) { push(twoDigits(Math.floor(n / 10000000)) + " Crore"); n %= 10000000; }
  if (n >= 100000) { push(twoDigits(Math.floor(n / 100000)) + " Lakh"); n %= 100000; }
  if (n >= 1000) { push(twoDigits(Math.floor(n / 1000)) + " Thousand"); n %= 1000; }
  if (n >= 100) { push(ONES[Math.floor(n / 100)] + " Hundred"); n %= 100; }
  if (n) push(twoDigits(n));
  return parts.join(" ");
}
export function amountInWords(n: number | null | undefined, currency = "Rupees") {
  if (n === null || n === undefined) return "—";
  const whole = Math.floor(n);
  const paise = Math.round((n - whole) * 100);
  return `${currency} ${toWords(whole)}${paise ? ` and ${toWords(paise)} Paise` : ""} Only`;
}
/* Marks/totals in words (state-board register style). */
export function numberInWords(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  return `${toWords(Math.floor(n))}${Math.round(n) !== n ? ` point ${toWords(Math.round((n % 1) * 100))}` : ""}`;
}

/* The overlay. pages: one ReactNode per A4 page (usually <DocPage>).
   meta: small chips rendered next to the title (template, exam, class…). */
export function DocPreview({ open, onClose, title, meta, pages, footerNote }:
  { open: boolean; onClose: () => void; title: string; meta?: string[]; pages: React.ReactNode[]; footerNote?: string }) {
  const [zoom, setZoom] = React.useState<number | "fit">("fit");
  const [fit, setFit] = React.useState(1);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => { if (open) { setZoom("fit"); } }, [open, title]);

  React.useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setFit(Math.max(0.3, Math.min(1, (el.clientWidth - 56) / 794)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, title]);

  React.useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", esc); };
  }, [open, onClose]);

  const doPrint = React.useCallback(() => {
    const body = document.body;
    body.classList.add("lx-doc-printing");
    const cleanup = () => body.classList.remove("lx-doc-printing");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
    // Fallback for engines that never fire afterprint.
    window.setTimeout(cleanup, 4000);
  }, []);

  if (!open) return null;
  const z = zoom === "fit" ? fit : zoom;
  const shown = Math.round(z * 100);
  return createPortal(
    <div className="lx-doc-print-root fixed inset-0 z-[90] bg-slate-800/70" role="dialog" aria-modal="true" aria-label={`Preview: ${title}`}>
      <div className="lx-doc-noprint absolute inset-0" onClick={onClose} aria-hidden />
      <div ref={scrollRef} className="lx-doc-scroll absolute inset-0 overflow-y-auto">
        <div className="lx-doc-noprint sticky top-0 z-10 border-b border-slate-200/80 bg-white/95 px-3 py-2.5 backdrop-blur sm:px-5">
          <div className="mx-auto flex max-w-[1040px] flex-wrap items-center gap-x-3 gap-y-2">
            <button onClick={onClose} aria-label="Close preview"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-[#B9C8EA] hover:text-[#172B55]">
              <X className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-bold text-[#101729]">{title}</div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {(meta || []).map((m, i) => <span key={i} className="rounded-full border border-slate-200 bg-slate-50 px-2 py-px text-[10.5px] font-medium text-slate-500">{m}</span>)}
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-px text-[10.5px] font-medium text-slate-500">{pages.length} page{pages.length > 1 ? "s" : ""} · A4</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                <button aria-label="Zoom out" onClick={() => setZoom(Math.max(0.3, Math.round((z - 0.1) * 10) / 10))} disabled={z <= 0.3}
                  className="flex h-8 w-8 items-center justify-center rounded-l-lg text-slate-500 transition-colors hover:bg-slate-50 hover:text-[#172B55] disabled:opacity-40"><ZoomOut className="h-4 w-4" /></button>
                <span className="w-11 select-none text-center text-[11.5px] font-semibold tabular-nums text-slate-600">{shown}%</span>
                <button aria-label="Zoom in" onClick={() => setZoom(Math.min(2, Math.round((z + 0.1) * 10) / 10))} disabled={z >= 2}
                  className="flex h-8 w-8 items-center justify-center rounded-r-lg text-slate-500 transition-colors hover:bg-slate-50 hover:text-[#172B55] disabled:opacity-40"><ZoomIn className="h-4 w-4" /></button>
              </div>
              <button aria-label="Fit to screen" onClick={() => setZoom("fit")}
                className={cn("flex h-8 w-8 items-center justify-center rounded-lg border transition-colors",
                  zoom === "fit" ? "border-[#3048B8] bg-[#EEF2FF] text-[#3048B8]" : "border-slate-200 bg-white text-slate-500 hover:border-[#B9C8EA] hover:text-[#172B55]")}>
                <Maximize2 className="h-4 w-4" />
              </button>
              <button onClick={doPrint}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#3048B8] px-4 text-[13px] font-semibold text-white shadow-[0_6px_16px_rgba(48,72,184,0.30)] transition-all hover:-translate-y-px hover:bg-[#2940a5]">
                <Printer className="h-4 w-4" />Print / Save as PDF
              </button>
            </div>
          </div>
        </div>
        <div className="lx-doc-zoom mx-auto w-fit origin-top pb-10 pt-7" style={{ transform: `scale(${z})` }}>
          {pages.map((p, i) => <React.Fragment key={i}>{p}</React.Fragment>)}
          {footerNote && <div className="lx-doc-noprint mx-auto mt-1 max-w-[794px] px-2 text-center text-[11.5px] leading-relaxed text-slate-500">{footerNote}</div>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
