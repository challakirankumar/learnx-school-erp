"use client";
// Finance Document Centre — every finance document the school issues in one register,
// with an A4 preview, Print / Save as PDF and Download for each.
import * as React from "react";
import { createPortal } from "react-dom";
import { Eye, Printer, Download, X, ZoomIn, ZoomOut, Maximize2, FileText, Receipt, Wallet, BookOpenCheck, Users, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { api, INR } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { Hero, Panel, Button, SearchInput, StatusChip, Pager, EmptyState, ErrorState, LoadingSkeleton, useApi, inputCls } from "../shared";

export type FinDocType =
  | "fee_receipt" | "fee_invoice" | "fee_payment" | "donation_receipt" | "refund"
  | "expense_voucher" | "payout_advice" | "purchase_order" | "payslip" | "voucher" | "day_sheet";
export type FinDocRef = { type: FinDocType | string; id?: number | string; no?: string; label?: string };

const A4_W = 794; // CSS px at 96 dpi

/* ------------------------------------------------------------------ viewer */
export function FinDocViewer({ docs, index = 0, onClose }: { docs: FinDocRef[]; index?: number; onClose: () => void }) {
  const [i, setI] = React.useState(index);
  const [state, setState] = React.useState<{ loading: boolean; error?: string; html?: string; title?: string; no?: string }>({ loading: true });
  const [zoom, setZoom] = React.useState<number | "fit">("fit");
  const [fit, setFit] = React.useState(1);
  const [height, setHeight] = React.useState(1123);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const wrap = React.useRef<HTMLDivElement>(null);
  const cur = docs[i];

  React.useEffect(() => {
    let live = true;
    setState({ loading: true });
    const url = cur.no ? `/api/finance/docs/${cur.type}/0/html?format=json&no=${encodeURIComponent(cur.no)}` : `/api/finance/docs/${cur.type}/${cur.id}/html?format=json`;
    api<any>(url)
      .then((r) => live && setState({ loading: false, html: r.html, title: r.title, no: r.no }))
      .catch((e) => live && setState({ loading: false, error: e?.message || "Could not load the document" }));
    return () => { live = false; };
  }, [cur.type, cur.id, cur.no]);

  React.useEffect(() => {
    const measure = () => { const w = wrap.current?.clientWidth || A4_W; setFit(Math.min(1.25, Math.max(0.35, (w - 32) / A4_W))); };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  React.useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && i < docs.length - 1) setI(i + 1);
      if (e.key === "ArrowLeft" && i > 0) setI(i - 1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [i, docs.length, onClose]);

  const scale = zoom === "fit" ? fit : zoom;
  const fileName = `${String(state.no || cur.label || "document").replace(/[^\w.-]+/g, "_")}.html`;
  const print = () => { const w = frame.current?.contentWindow; if (w) { w.focus(); w.print(); } };
  const download = () => {
    if (!state.html) return;
    const url = URL.createObjectURL(new Blob([state.html], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast({ title: "Downloaded", description: `${fileName} — open it in any browser to print or save as PDF.` });
  };
  const openTab = () => {
    if (!state.html) return;
    const w = window.open("", "_blank");
    if (w) { w.document.open(); w.document.write(state.html); w.document.close(); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#0f172a]/70 backdrop-blur-[2px]" role="dialog" aria-modal aria-label="Document preview">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#111a33] px-3 py-2 text-white">
        <FileText className="h-4 w-4 opacity-80" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-semibold">{state.title || "Document"}{state.no ? <span className="ml-2 font-normal opacity-75">{state.no}</span> : null}</div>
          {docs.length > 1 && <div className="text-[11px] opacity-60">{i + 1} of {docs.length} · use ← → to move</div>}
        </div>
        {docs.length > 1 && <>
          <IconBtn label="Previous document" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}><ChevronLeft className="h-4 w-4" /></IconBtn>
          <IconBtn label="Next document" onClick={() => setI(Math.min(docs.length - 1, i + 1))} disabled={i === docs.length - 1}><ChevronRight className="h-4 w-4" /></IconBtn>
          <span className="mx-1 h-5 w-px bg-white/15" />
        </>}
        <IconBtn label="Zoom out" onClick={() => setZoom(Math.max(0.4, +(scale - 0.1).toFixed(2)))}><ZoomOut className="h-4 w-4" /></IconBtn>
        <span className="w-12 text-center text-[12px] tabular-nums opacity-80">{Math.round(scale * 100)}%</span>
        <IconBtn label="Zoom in" onClick={() => setZoom(Math.min(2, +(scale + 0.1).toFixed(2)))}><ZoomIn className="h-4 w-4" /></IconBtn>
        <IconBtn label="Fit to width" onClick={() => setZoom("fit")}><Maximize2 className="h-4 w-4" /></IconBtn>
        <span className="mx-1 h-5 w-px bg-white/15" />
        <button onClick={openTab} disabled={!state.html} className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium hover:bg-white/10 disabled:opacity-40 sm:inline-flex"><ExternalLink className="h-4 w-4" />New tab</button>
        <button onClick={download} disabled={!state.html} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium hover:bg-white/10 disabled:opacity-40"><Download className="h-4 w-4" />Download</button>
        <button onClick={print} disabled={!state.html} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#111a33] hover:bg-white/90 disabled:opacity-40"><Printer className="h-4 w-4" />Print / Save as PDF</button>
        <IconBtn label="Close preview" onClick={onClose}><X className="h-5 w-5" /></IconBtn>
      </div>
      <div ref={wrap} className="flex-1 overflow-auto p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        {state.loading && <div className="mx-auto mt-24 w-fit rounded-xl bg-white px-5 py-3 text-[13px] text-lx-navy shadow">Preparing document…</div>}
        {state.error && <div className="mx-auto mt-24 max-w-md"><ErrorState message={state.error} /></div>}
        {state.html && (
          <div className="mx-auto" style={{ width: A4_W * scale, height: height * scale }}>
            <iframe ref={frame} title={state.title || "Document"} srcDoc={state.html}
              onLoad={() => { const d = frame.current?.contentDocument; if (d) setHeight(Math.max(1123, d.documentElement.scrollHeight)); }}
              style={{ width: A4_W, height, transform: `scale(${scale})`, transformOrigin: "top left", border: 0 }}
              className="rounded-sm bg-white shadow-[0_10px_40px_rgba(0,0,0,0.35)]" />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return <button aria-label={label} title={label} onClick={onClick} disabled={disabled} className="rounded-lg p-1.5 hover:bg-white/10 disabled:opacity-30">{children}</button>;
}

/** Drop-in "Preview" button for any table row: opens the A4 viewer for one document.
 *  Give an id, or a printed number (no) — type "auto" finds the document behind a number. */
export function PreviewDocButton({ type, id, no, label = "Preview", compact, className }: { type: FinDocType | "auto" | string; id?: number | string; no?: string; label?: string; compact?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={(e) => { e.stopPropagation(); setOpen(true); }} title="Preview, print or download"
        className={cn("inline-flex items-center gap-1 rounded-lg border border-lx-border bg-white px-2 py-1 text-[11.5px] font-semibold text-lx-primary hover:bg-lx-soft", className)}>
        <Eye className="h-3.5 w-3.5" />{compact ? null : label}
      </button>
      {open && <FinDocViewer docs={[{ type, id, no }]} onClose={() => setOpen(false)} />}
    </>
  );
}

/* ------------------------------------------------------------------ register */
const GROUP_ICON: Record<string, any> = { "Collect money": Receipt, "Spend money": Wallet, "Payroll": Users, "Books & bank": BookOpenCheck };
const SHORT: Record<string, string> = {
  fee_receipt: "Fee receipts", fee_invoice: "Fee invoices / bills", fee_payment: "Term-fee payment receipts", donation_receipt: "Donation receipts",
  refund: "Refund vouchers", expense_voucher: "Payment vouchers", payout_advice: "Payout advices", purchase_order: "Purchase orders",
  payslip: "Payslips", voucher: "Accounting vouchers", day_sheet: "Day sheets",
};

export function DocumentCentreView({ initialType }: { initialType?: string }) {
  const [type, setType] = React.useState(initialType || "");
  const [q, setQ] = React.useState("");
  const [dq, setDq] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [view, setView] = React.useState<number | null>(null);
  React.useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const qs = new URLSearchParams({ ...(type ? { type } : {}), ...(dq ? { q: dq } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}), page: String(page), limit: "25" }).toString();
  const reg = useApi<any>(`/api/finance/docs?${qs}`, [qs]);
  const rows: any[] = reg.data?.rows || [];
  const counts: any[] = reg.data?.counts || [];
  const groups = Array.from(new Set(counts.map((c) => c.group)));
  const pick = (t: string) => { setType(t); setPage(1); };

  return (
    <div className="space-y-4">
      <Hero title="Document Centre" icon={FileText}
        subtitle="Every receipt, bill, invoice, voucher, payout advice, payslip, purchase order and day sheet — preview, print, save as PDF or download" />
      <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Panel title="Document types" className="h-fit">
          <div className="space-y-3 px-3 pb-3">
            <button onClick={() => pick("")} className={cn("flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-semibold", !type ? "bg-lx-primary text-white" : "text-lx-navy hover:bg-lx-soft")}>
              All documents <span className="tabular-nums opacity-80">{counts.reduce((a, c) => a + c.count, 0).toLocaleString("en-IN")}</span>
            </button>
            {groups.map((g) => {
              const Ico = GROUP_ICON[g] || FileText;
              return (
                <div key={g}>
                  <div className="mb-1 flex items-center gap-1.5 px-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#64748B]"><Ico className="h-3.5 w-3.5" />{g}</div>
                  {counts.filter((c) => c.group === g).map((c) => (
                    <button key={c.key} onClick={() => pick(c.key)}
                      className={cn("flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px]", type === c.key ? "bg-lx-selected font-semibold text-lx-primary" : "text-lx-navy hover:bg-lx-soft")}>
                      <span className="truncate">{SHORT[c.key] || c.label}</span><span className="ml-2 tabular-nums text-[#64748B]">{c.count.toLocaleString("en-IN")}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title={type ? SHORT[type] || "Documents" : "All documents"} subtitle="Newest first. Click a row or Preview to open the printable A4 document.">
          <div className="flex flex-wrap items-end gap-2 px-4 pb-3">
            <SearchInput value={q} onChange={setQ} placeholder="Search number or name…" className="min-w-[220px] flex-1" />
            <label className="text-[11px] font-semibold text-[#64748B]">From<input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={cn(inputCls, "mt-0.5 h-[34px] w-[150px]")} /></label>
            <label className="text-[11px] font-semibold text-[#64748B]">To<input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={cn(inputCls, "mt-0.5 h-[34px] w-[150px]")} /></label>
            {(q || from || to) && <Button size="sm" variant="ghost" onClick={() => { setQ(""); setFrom(""); setTo(""); setPage(1); }}>Clear</Button>}
          </div>
          {reg.error && !reg.data ? <div className="px-4 pb-4"><ErrorState message={reg.error} onRetry={reg.reload} /></div>
            : !reg.data ? <div className="px-4 pb-4"><LoadingSkeleton rows={8} /></div>
            : rows.length === 0 ? <div className="px-4 pb-4"><EmptyState title="No documents match" description="Try another type, a wider date range, or clear the search." /></div>
            : <>
              <div className="overflow-x-auto lx-scroll">
                <table className="w-full min-w-[680px] table-fixed text-left text-[12.5px]">
                  <thead><tr className="border-y border-lx-border bg-[#F7F9FC] text-[11px] uppercase tracking-[0.05em] text-[#64748B]">
                    <th className="w-[96px] px-4 py-2 font-semibold">Date</th><th className="w-[136px] px-2 py-2 font-semibold">Document</th><th className="w-[170px] px-2 py-2 font-semibold">Number</th>
                    <th className="px-2 py-2 font-semibold">Party</th><th className="w-[110px] px-2 py-2 text-right font-semibold">Amount</th><th className="w-[124px] px-2 py-2 font-semibold">Status</th><th className="w-[96px] px-3 py-2" />
                  </tr></thead>
                  <tbody>
                    {rows.map((r, k) => (
                      <tr key={`${r.type}-${r.id}`} onClick={() => setView(k)} className="cursor-pointer border-b border-[#EEF1F6] hover:bg-[#F7F9FC]">
                        <td className="whitespace-nowrap px-4 py-2 tabular-nums text-[#475569]">{r.date || "—"}</td>
                        <td className="truncate px-2 py-2 text-[#475569]">{SHORT[r.type] ? SHORT[r.type].replace(/s$/, "").replace(/ies$/, "y") : r.type_label}</td>
                        <td className="truncate px-2 py-2 font-semibold text-lx-navy" title={r.no || ""}>{r.no || "—"}</td>
                        <td className="truncate px-2 py-2 text-lx-navy" title={r.party || ""}>{r.party || "—"}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums">{INR(r.amount)}</td>
                        <td className="px-2 py-2"><StatusChip status={r.status ? String(r.status).replace(/^\w/, (c: string) => c.toUpperCase()) : "—"} /></td>
                        <td className="px-3 py-2 text-right"><button onClick={(e) => { e.stopPropagation(); setView(k); }} className="inline-flex items-center gap-1 rounded-lg border border-lx-border bg-white px-2 py-1 text-[11.5px] font-semibold text-lx-primary hover:bg-lx-soft"><Eye className="h-3.5 w-3.5" />Preview</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3"><Pager page={page} total={reg.data.total} limit={reg.data.limit} onPage={setPage} unit="documents" /></div>
            </>}
        </Panel>
      </div>
      {view != null && rows.length > 0 && <FinDocViewer docs={rows.map((r) => ({ type: r.type, id: r.id, label: r.no }))} index={view} onClose={() => setView(null)} />}
    </div>
  );
}
