"use client";
// Finance workspace bar — shown on every finance screen: Home and the eight sections, so the
// user always sees which section they are in and can reach any section dashboard in one click. Includes a document-number
// finder that opens the A4 preview straight from the bar.
import * as React from "react";
import { Home, FileText, Search, Loader2 } from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api, INR } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import { FIN_SECTIONS, openSection, sectionOfView } from "./finance-sections";
import { FinDocViewer } from "./doc-centre";

// Home + the eight sections. Each tab opens that section's dashboard; while you work inside one of
// its workspaces (Payout Desk, Fee Management …) the section's tab stays highlighted.
export function FinanceNav() {
  const route = useApp((s) => s.route);
  const navigate = useApp((s) => s.navigate);
  const view = route.view || "hub";
  const active = view === "hub" ? "home" : sectionOfView(view, route.params);
  const [pending, setPending] = React.useState<number | null>(null);
  React.useEffect(() => {
    let live = true;
    api<any>("/api/finance/approvals?count=1").then((r) => live && setPending(r.total)).catch(() => {});
    return () => { live = false; };
  }, [view]);
  const cls = (on: boolean) => cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[12.5px] font-semibold transition-colors",
    on ? "bg-lx-primary text-white shadow-sm" : "text-lx-navy hover:bg-lx-soft");
  return (
    <div className="mb-4 flex flex-wrap items-center gap-1 rounded-2xl border border-[#E2E6EF] bg-white p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" role="navigation" aria-label="Finance">
      <button className={cls(active === "home")} onClick={() => navigate("finance", "hub", undefined, "Finance")} aria-current={active === "home" ? "page" : undefined}>
        <Home className="h-4 w-4" />Home
      </button>
      <span aria-hidden className="mx-0.5 h-5 w-px bg-[#E2E6EF]" />
      {FIN_SECTIONS.map((s) => (
        <button key={s.key} className={cls(active === s.key)} onClick={() => openSection(navigate, s.key)} aria-current={active === s.key ? "page" : undefined}>
          <s.icon className="h-4 w-4" />{s.title}
          {s.key === "approvals" && pending ? <span className={cn("rounded-full px-1.5 text-[10.5px] font-bold", active === s.key ? "bg-white text-lx-primary" : "bg-red-500 text-white")}>{pending}</span> : null}
        </button>
      ))}
      <DocFinder />
    </div>
  );
}

/* Type a receipt / voucher / invoice number or a name → pick → A4 preview. */
function DocFinder() {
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
    <div className="relative ml-auto">
      {busy ? <Loader2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#64748B]" />
        : <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />}
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }}
        placeholder="Find a document no.…" aria-label="Find a finance document"
        title="Find a document by number"
        className={cn("h-[34px] rounded-xl border border-[#DBE1EC] bg-[#F7F9FC] pl-9 pr-3 text-[12.5px] transition-[width] duration-200 placeholder:text-transparent focus:w-[240px] focus:border-[#9AA6CF] focus:bg-white focus:outline-none focus:placeholder:text-[#94A3B8]",
          q ? "w-[240px]" : "w-[38px] cursor-pointer 2xl:w-[240px] 2xl:cursor-text 2xl:placeholder:text-[#94A3B8]")} />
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
