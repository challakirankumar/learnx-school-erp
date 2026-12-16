"use client";
// Finance workspace bar — shown on every finance screen, so any finance tool is one
// click away and the user always sees where they are. Includes a document-number
// finder that opens the A4 preview straight from the bar.
import * as React from "react";
import { Home, HandCoins, Inbox, Wallet, Users, Landmark, BookOpenCheck, FileText, BarChart3, MoreHorizontal, ChevronDown, Search, Loader2 } from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api, INR } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import { useFlagOn } from "@/components/school/suite/hub";
import { FinDocViewer } from "./doc-centre";

type Link = { view: string; label: string; flag?: string; params?: Record<string, any> };
type Item = { key: string; label: string; icon: any; view?: string; menu?: Link[] };
const ITEMS: Item[] = [
  { key: "home", label: "Home", icon: Home, view: "hub" },
  { key: "fees", label: "Fees", icon: HandCoins, menu: [
    { view: "fee", label: "Fee Management" }, { view: "gateway", label: "Online Payments" },
    { view: "scholarships", label: "Scholarships & Grants" }, { view: "donations", label: "Donations & Alumni", flag: "donations" },
  ] },
  { key: "approvals", label: "Approvals", icon: Inbox, view: "approvals" },
  { key: "spend", label: "Payments", icon: Wallet, menu: [
    { view: "payout", label: "Payout Desk" }, { view: "bnr-expenses", label: "Expenses & Payments" },
    { view: "procurement", label: "Procurement & Purchase", flag: "store" }, { view: "events", label: "Event & Project Accounts", flag: "events" },
  ] },
  { key: "payroll", label: "Payroll", icon: Users, view: "payroll" },
  { key: "bank", label: "Bank & Cash", icon: Landmark, view: "bnr-bank" },
  { key: "accounting", label: "Accounting", icon: BookOpenCheck, view: "accounting" },
  { key: "documents", label: "Documents", icon: FileText, view: "documents" },
  { key: "reports", label: "Reports", icon: BarChart3, menu: [
    { view: "command-center", label: "Money Command Center" }, { view: "reports", label: "Report Centre" },
    { view: "planning", label: "Budgets, Vendors & Funds" }, { view: "budget", label: "Budget & Board Studio", flag: "budget" },
    { view: "audit", label: "Audit Trail" },
  ] },
];
const CRUMB: Record<string, string> = {
  hub: "Finance", "bnr-bank": "Bank & Cash", "bnr-expenses": "Expenses & Payments", gateway: "Online Payments", documents: "Document Centre",
  approvals: "Approvals", planning: "Budgets, Vendors & Funds", procurement: "Procurement & Purchase", budget: "Budget & Board Studio",
  donations: "Donations & Alumni", events: "Event & Project Accounts", audit: "Audit Trail",
};

export function FinanceNav() {
  const route = useApp((s) => s.route);
  const navigate = useApp((s) => s.navigate);
  const on = useFlagOn();
  const view = route.view || "hub";
  const [menu, setMenu] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<number | null>(null);
  const bar = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    let live = true;
    api<any>("/api/finance/approvals?count=1").then((r) => live && setPending(r.total)).catch(() => {});
    return () => { live = false; };
  }, [view]);
  React.useEffect(() => {
    const close = (e: MouseEvent) => { if (bar.current && !bar.current.contains(e.target as Node)) setMenu(null); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const go = (v: string, params?: Record<string, any>) => { setMenu(null); navigate("finance", v, params, CRUMB[v]); };
  const isActive = (it: Item) => (it.view ? it.view === view : !!it.menu?.some((m) => m.view === view));

  return (
    <div ref={bar} className="mb-4 flex flex-wrap items-center gap-1 rounded-2xl border border-[#E2E6EF] bg-white p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" role="navigation" aria-label="Finance">
      {ITEMS.map((it) => {
        const links = it.menu?.filter((m) => !m.flag || on(m.flag));
        const active = isActive(it);
        const cls = cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-[12.5px] font-semibold transition-colors",
          active ? "bg-lx-primary text-white shadow-sm" : "text-lx-navy hover:bg-lx-soft");
        if (!links) return (
          <button key={it.key} className={cls} onClick={() => go(it.view!)} aria-current={active ? "page" : undefined}>
            <it.icon className="h-4 w-4" />{it.label}
            {it.key === "approvals" && pending ? <span className={cn("rounded-full px-1.5 text-[10.5px] font-bold", active ? "bg-white text-lx-primary" : "bg-red-500 text-white")}>{pending}</span> : null}
          </button>
        );
        return (
          <div key={it.key} className="relative">
            <button className={cls} onClick={() => setMenu(menu === it.key ? null : it.key)} aria-expanded={menu === it.key} aria-haspopup="menu">
              <it.icon className="h-4 w-4" />{active ? links.find((m) => m.view === view)?.label || it.label : it.label}<ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </button>
            {menu === it.key && (
              <div role="menu" className="absolute left-0 top-full z-40 mt-1 min-w-[220px] rounded-xl border border-[#E2E6EF] bg-white p-1 shadow-[0_12px_32px_rgba(15,23,42,0.14)]">
                {links.map((m) => (
                  <button key={m.view} role="menuitem" onClick={() => go(m.view, m.params)}
                    className={cn("block w-full rounded-lg px-3 py-2 text-left text-[13px]", m.view === view ? "bg-lx-selected font-semibold text-lx-primary" : "text-lx-navy hover:bg-lx-soft")}>{m.label}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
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
