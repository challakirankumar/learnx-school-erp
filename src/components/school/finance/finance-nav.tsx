"use client";
// Finance document finder — type a receipt, voucher or invoice number (or a name) and open the
// A4 preview straight away. Sits on the Finance home next to the section cards.
import * as React from "react";
import { FileText, Search, Loader2 } from "lucide-react";
import { api, INR } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import { FinDocViewer } from "./doc-centre";

/* Type a receipt / voucher / invoice number or a name → pick → A4 preview. */
export function DocFinder({ wide = false }: { wide?: boolean }) {
  const [q, setQ] = React.useState("");
  const [rows, setRows] = React.useState<any[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState<any>(null);
  React.useEffect(() => {
    const term = q.trim();
    if (term.length < 3) { setRows(null); return; }
    setBusy(true);
    const t = setTimeout(() => {
      api<any>(`/api/finance/docs?q=${encodeURIComponent(term)}&limit=10`).then((r) => setRows(r.rows || [])).catch(() => setRows([])).finally(() => setBusy(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="relative">
      {busy ? <Loader2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#64748B]" />
        : <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />}
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }}
        placeholder="Find a document no.…" aria-label="Find a finance document"
        title="Find a document by number"
        className={cn("h-[34px] rounded-xl border border-[#DBE1EC] bg-[#F7F9FC] pl-9 pr-3 text-[12.5px] transition-[width] duration-200 placeholder:text-transparent focus:w-[240px] focus:border-[#9AA6CF] focus:bg-white focus:outline-none focus:placeholder:text-[#94A3B8]",
          q || wide ? "w-[240px] placeholder:text-[#94A3B8] sm:w-[260px]" : "w-[38px] cursor-pointer 2xl:w-[240px] 2xl:cursor-text 2xl:placeholder:text-[#94A3B8]")} />
      {rows && (
        <div className="absolute right-0 top-full z-40 mt-1 max-h-[360px] w-[380px] max-w-[90vw] overflow-auto rounded-xl border border-[#E2E6EF] bg-white p-1 shadow-[0_12px_32px_rgba(15,23,42,0.14)]">
          {rows.length === 0 ? <div className="px-3 py-3 text-[12.5px] text-[#64748B]">No document matches “{q}”.</div> : rows.map((r) => (
            <button key={`${r.type}-${r.id}`} onClick={() => { setOpen(r); setRows(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-lx-soft">
              <FileText className="h-4 w-4 shrink-0 text-lx-primary" />
              <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-lx-navy">{r.no}</span>
                <span className="block truncate text-[11.5px] text-[#64748B]">{r.type_label} · {r.party || "—"} · {r.date}</span></span>
              <span className="text-[12px] font-semibold tabular-nums">{INR(r.amount)}</span>
            </button>
          ))}
        </div>
      )}
      {open && <FinDocViewer docs={[{ type: open.type, id: open.id, label: open.no }]} onClose={() => setOpen(null)} />}
    </div>
  );
}
