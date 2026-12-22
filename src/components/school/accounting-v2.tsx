"use client";
import { CUR, NLOC, DLOC, moneyShort } from "@/lib/school/locale";
// Accounting Management v2 — per LearnX_Accounting_Management_Handoff.pdf.
// Replaces the five legacy tabs with: Dashboard, Vouchers, Day Book, Trial Balance,
// Chart of Accounts, Bank Reconciliation, Scholarships, Parties, Exceptions, Settings.
// Every row of every list opens a Preview Drawer (who created it, when, from which
// module) with Print / PDF / Share — printing renders ONLY the branded document
// (school letterhead, QR verify), never the whole page or dashboard.
import * as React from "react";
import {
  BookOpen, Plus, Search, Printer, Eye, Share2, ArrowLeft, ArrowRight, X, FileText,
  Landmark, Scale, Wallet, Users, AlertTriangle, Settings2, CalendarDays, RefreshCw,
  Ban, Copy, Link2, Upload, CheckCircle2, ChevronRight, GraduationCap, Database, BadgeCheck, Play, ArrowDownLeft, ArrowUpRight,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { Breadcrumbs, PageHeader, KpiCard as StatCard, EmbeddedContext } from "@/components/school/shared";
import { Chip, Bar, FilterBar, Money, Pager, KpiCard, DataTable, TabBar } from "@/components/school/hub";
import {
  Panel, StatusChip, Button, Select, SearchInput, Modal, Field,
  inputCls, EmptyState, ErrorState, useApi, LoadingSkeleton, Hero,
} from "./shared";
import { printFromUrl } from "@/lib/school/print";
// Volume 2 additions (statements, cheques & petty cash, period close).
import { StatementsTab, ChequesTab, CloseTab } from "./suite/accounting-close";
import { useSuiteFlags, DocsTab } from "./suite/kit";

const INR = (n: any) => n === null || n === undefined ? "—" : (Number(n) < 0 ? "−" : "") + CUR() + Math.abs(Number(n)).toLocaleString(NLOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const V_TYPES = ["Receipt", "Payment", "Journal", "Contra"];
const SOURCES = ["manual", "Fee Management", "Payout Desk", "Purchase", "Scholarships", "Bank Reconciliation", "legacy"];

/* ============================ Preview Drawer (PDF §7 — all tabs, one pattern) ============================ */
function DrawerTabs({ tabs, active, onChange }: { tabs: { key: string; label: string }[]; active: string; onChange: (k: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-lx-border px-1">
      {tabs.map((t) => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={`-mb-px border-b-2 px-3 py-2 text-[12px] font-semibold transition-colors ${active === t.key ? "border-lx-primary text-lx-navy" : "border-transparent text-slate-400 hover:text-lx-navy"}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
export function PreviewDrawer({ open, onClose, title, chips, provenance, tabs, onPrev, onNext, actions }:
  {
    open: boolean; onClose: () => void; title: React.ReactNode; chips?: React.ReactNode;
    provenance?: React.ReactNode; tabs: { key: string; label: string; content: React.ReactNode }[];
    onPrev?: () => void; onNext?: () => void; actions?: React.ReactNode;
  }) {
  const [tab, setTab] = React.useState(tabs[0]?.key);
  React.useEffect(() => { if (open) setTab(tabs[0]?.key); }, [open, title]);
  React.useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, onClose]);
  if (!open) return null;
  const cur = tabs.find((t) => t.key === tab) || tabs[0];
  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-slate-900/40" role="dialog" aria-modal="true">
      <div className="absolute inset-0" onClick={onClose} aria-hidden />
      <div className="relative flex h-full w-full max-w-[720px] flex-col bg-white shadow-2xl">
        <div className="flex items-start gap-3 border-b border-lx-border px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-bold text-lx-navy">{title}</span>
              {chips}
            </div>
            {provenance && <div className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">{provenance}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {actions}
            <div className="flex overflow-hidden rounded-lg border border-lx-border">
              <button aria-label="Previous row" disabled={!onPrev} onClick={onPrev}
                className="flex h-8 w-8 items-center justify-center text-slate-400 hover:bg-slate-50 hover:text-lx-navy disabled:opacity-30"><ArrowLeft className="h-4 w-4" /></button>
              <button aria-label="Next row" disabled={!onNext} onClick={onNext}
                className="flex h-8 w-8 items-center justify-center border-l border-lx-border text-slate-400 hover:bg-slate-50 hover:text-lx-navy disabled:opacity-30"><ArrowRight className="h-4 w-4" /></button>
            </div>
            <button aria-label="Close" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg border border-lx-border text-slate-400 hover:border-[#B9C8EA] hover:text-lx-navy"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <DrawerTabs tabs={tabs} active={tab} onChange={setTab} />
        <div className="lx-scroll flex-1 overflow-y-auto px-5 py-4">{cur?.content}</div>
      </div>
    </div>
  );
}

/* ============================ Voucher Preview Drawer (PDF §7) ============================ */
function VoucherDrawer({ id, onClose, onPrev, onNext, onMutated }:
  { id: number | null; onClose: () => void; onPrev?: () => void; onNext?: () => void; onMutated?: () => void }) {
  const { data, loading, error, reload } = useApi<any>(id ? `/api/accounting/v2/vouchers/${id}` : null, [id]);
  const [copyOpen, setCopyOpen] = React.useState(false);
  const [revOpen, setRevOpen] = React.useState(false);
  const [revReason, setRevReason] = React.useState("");
  const v = data?.voucher;
  const doPrint = (copy: "Original" | "Duplicate") => {
    if (!v) return;
    setCopyOpen(false);
    printFromUrl(`/api/accounting/v2/vouchers/${v.id}/print?copy=${copy === "Duplicate" ? "duplicate" : "original"}`, `${v.voucher_no} — Voucher`);
  };
  const doShare = async () => {
    if (!v?.verify_token) return;
    const url = `${window.location.origin}/verify/voucher/${v.verify_token}`;
    try { await navigator.clipboard.writeText(url); toast3("Verification link copied — anyone can open it to confirm this voucher."); }
    catch { toast3(url); }
  };
  const doReverse = async () => {
    if (!revReason.trim()) return;
    try {
      const r = await api(`/api/accounting/v2/vouchers/${id}/reverse`, { method: "POST", body: JSON.stringify({ reason: revReason }) });
      toast3(`Reversed — ${r.reversal_no || "reversal voucher created"}`);
      setRevOpen(false); setRevReason(""); reload(); onMutated?.();
    } catch (e: any) { toast3(e.message || "Reverse failed"); }
  };
  if (!id) return null;
  return (
    <>
      <PreviewDrawer open={!!id} onClose={onClose} onPrev={onPrev} onNext={onNext}
        title={v?.voucher_no ?? "…"}
        chips={v && <><Chip>{v.kind}</Chip><StatusChip status={v.status} />{v.source_module && <Chip>{v.source_module === "legacy" ? "Legacy" : v.source_module}</Chip>}</>}
        provenance={v && <>
          CREATED by <b className="text-lx-navy">{v.prepared_by || "—"}</b> on {v.date} &nbsp;·&nbsp;
          SOURCE {v.source_module === "legacy" ? "Legacy — origin not recorded" : v.source_module === "manual" ? "Manual entry" : `${v.source_module}${v.source_id ? ` · ${v.source_id}` : ""}`}
          {v.posted_by && <> &nbsp;·&nbsp; POSTED by {v.posted_by}</>}
        </>}
        actions={v && <>
          <Button size="sm" variant="outline" icon={Printer} onClick={() => setCopyOpen(true)}>Print</Button>
          <Button size="sm" variant="outline" icon={Share2} onClick={doShare}>Share</Button>
          {v.status === "posted" && <Button size="sm" variant="ghost" icon={Ban} onClick={() => setRevOpen(true)}>Reverse</Button>}
        </>}
        tabs={[
          { key: "sum", label: "Summary", content: loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} /> : v && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[["Voucher no", v.voucher_no], ["Type", v.kind], ["Date", v.date], ["Amount", INR(v.amount)],
                  ["Mode", v.mode || "—"], ["Reference", v.bank_ref || "—"], ["Campus", v.campus || "HQ"], ["Party", data.party_name || "—"], ["Status", v.status]].map(([k, x]) => (
                  <div key={k as string} className="rounded-lg border border-lx-border px-3 py-1.5">
                    <div className="text-[10px] font-bold uppercase text-slate-400">{k}</div>
                    <div className="truncate text-[12.5px] font-semibold text-lx-navy">{x as any}</div>
                  </div>
                ))}
              </div>
              <Panel title="Narration"><p className="text-[12.5px] text-lx-ink">{v.narration}</p></Panel>
              {data.reversal && <Banner tone="amber">Reversal of {data.reversal.voucher_no} ({data.reversal.date})</Banner>}
              {data.reversedBy && <Banner tone="red">Reversed by {data.reversedBy.voucher_no} — {data.reversedBy.narration}</Banner>}
            </div>
          ) },
          { key: "lines", label: "Lines", content: v && (
            <div className="space-y-2">
              <table className="w-full text-[12px]">
                <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="py-2">Account</th><th className="py-2">Party</th><th className="py-2 text-right">Debit</th><th className="py-2 text-right">Credit</th><th className="py-2">Dimensions</th></tr></thead>
                <tbody>
                  {data?.lines?.map((l: any, i: number) => (
                    <tr key={i} className="border-b border-lx-border/60">
                      <td className="py-2"><span className="font-mono text-[11px] font-semibold text-[#4169C9]">{l.account_code}</span> <span className="font-medium text-lx-navy">{l.account_name}</span></td>
                      <td className="py-2 text-slate-500">{l.party_id ? "linked" : "—"}</td>
                      <td className="py-2 text-right tabular-nums">{l.debit ? INR(l.debit) : ""}</td>
                      <td className="py-2 text-right tabular-nums">{l.credit ? INR(l.credit) : ""}</td>
                      <td className="py-2 text-slate-500">{[l.department, l.vehicle].filter(Boolean).join(" · ") || "—"}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-lx-navy font-bold">
                    <td className="py-2" colSpan={2}>Total</td>
                    <td className="py-2 text-right tabular-nums">{INR(data?.totalDebit)}</td>
                    <td className="py-2 text-right tabular-nums">{INR(data?.totalCredit)}</td><td />
                  </tr>
                </tbody>
              </table>
              <div className={`rounded-lg px-3 py-1.5 text-[11.5px] font-bold ${data?.balanced ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                {data?.balanced ? "Total Dr = Total Cr — balanced" : `OUT OF BALANCE by ${INR(Math.abs((data?.totalDebit || 0) - (data?.totalCredit || 0)))}`}
              </div>
            </div>
          ) },
          { key: "src", label: "Source", content: v && (
            <div className="space-y-2 text-[12.5px]">
              <div className="rounded-xl border border-lx-border p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Source</div>
                {v.source_module === "legacy"
                  ? <p className="mt-1 text-slate-500">Legacy voucher — origin not recorded (created before provenance tracking). Never guessed.</p>
                  : v.source_module === "manual"
                    ? <p className="mt-1 text-slate-500">Manual entry — typed in Accounting by <b className="text-lx-navy">{v.prepared_by}</b>.</p>
                    : <p className="mt-1 text-slate-500">Posted automatically from <b className="text-lx-navy">{v.source_module}</b>{v.source_id ? <> · record <span className="font-mono">{v.source_id}</span></> : null}.</p>}
              </div>
              <div className="rounded-xl border border-lx-border p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Approvals</div>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {[["Prepared", v.prepared_by, v.date], ["Approved", v.approved_by, v.date], ["Posted", v.posted_by, v.posted_at?.slice(0, 10) || v.date], ["Verified", "Accounts", "—"]].map(([k, who, when], i) => (
                    <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                      {who ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <div className="h-3.5 w-3.5 rounded-full border border-dashed border-slate-300" />}
                      <div><div className="text-[10px] uppercase text-slate-400">{k}</div><div className="text-[11.5px] font-semibold text-lx-navy">{who || "Pending"} {when && <span className="font-normal text-slate-400">· {when}</span>}</div></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) },
          { key: "att", label: "Attachments", content: (
            <div className="space-y-2">
              {data?.attachments?.length ? data.attachments.map((a: any) => (
                <div key={a.id} className="flex items-center gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                  <FileText className="h-4 w-4 text-slate-400" /><span className="font-medium text-lx-navy">{a.filename}</span>
                  <span className="ml-auto text-slate-400">{a.uploaded_by} · {a.uploaded_at?.slice(0, 10)}</span>
                </div>
              )) : <EmptyState title="No attachments" description="Bills, receipts and approvals attached to this voucher appear here." />}
            </div>
          ) },
          { key: "audit", label: "Audit", content: (
            <div className="space-y-2">
              {(data?.audit?.length ? data.audit : [{ actor: v?.prepared_by, action: "Created", created_at: v?.date }]).map((a: any, i: number) => (
                <div key={i} className="flex items-start gap-2.5 rounded-lg border border-lx-border px-3 py-2">
                  <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#3048B8]" />
                  <div className="text-[12px]"><b className="text-lx-navy">{a.action}</b> by {a.actor}{a.role ? ` (${a.role})` : ""}
                    {a.detail ? <span className="block text-[11px] text-slate-400">{a.detail}</span> : null}
                    <span className="block text-[10.5px] text-slate-400">{a.created_at?.slice(0, 16)}</span></div>
                </div>
              ))}
              {v?.print_count > 0 && <p className="text-[11px] text-slate-400">Printed {v.print_count} time{v.print_count > 1 ? "s" : ""} — every print is logged.</p>}
            </div>
          ) },
        ]} />
      <Modal open={copyOpen} onClose={() => setCopyOpen(false)} title="Print voucher">
        <div className="space-y-3">
          <p className="text-[12.5px] text-slate-500">The print output is the branded voucher document only — school letterhead, amount in words, signature blocks, QR verification. Nothing else from the screen prints.</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => doPrint("Original")} className="rounded-xl border-2 border-lx-border px-3 py-2.5 text-left hover:border-lx-primary">
              <div className="text-[12.5px] font-bold text-lx-navy">Original copy</div><div className="text-[11px] text-slate-400">Standard print</div></button>
            <button onClick={() => doPrint("Duplicate")} className="rounded-xl border-2 border-lx-border px-3 py-2.5 text-left hover:border-lx-primary">
              <div className="text-[12.5px] font-bold text-lx-navy">Duplicate copy</div><div className="text-[11px] text-slate-400">Watermarked, logged</div></button>
          </div>
        </div>
      </Modal>
      <Modal open={revOpen} onClose={() => setRevOpen(false)} title="Reverse voucher">
        <div className="space-y-3">
          <Banner tone="amber">Posted vouchers are immutable. The fix is a linked reversal voucher — the original is never edited.</Banner>
          <Field label="Reason (mandatory)"><textarea className={inputCls} rows={3} value={revReason} onChange={(e) => setRevReason(e.target.value)} placeholder="e.g. Wrong account head — re-entering against 5200" /></Field>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setRevOpen(false)}>Cancel</Button><Button icon={Ban} disabled={!revReason.trim()} onClick={doReverse}>Create reversal</Button></div>
        </div>
      </Modal>
    </>
  );
}
function toast3(msg: string) { try { const { toast } = require("@/hooks/use-toast"); toast({ title: msg }); } catch { console.log(msg); } }
function Banner({ tone = "blue", children }: { tone?: "blue" | "amber" | "red" | "green"; children: React.ReactNode }) {
  const map = { blue: "bg-[#EEF2FF] text-[#3048B8] border-[#B9C8EA]", amber: "bg-amber-50 text-amber-800 border-amber-200", red: "bg-red-50 text-red-700 border-red-200", green: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  return <div className={`rounded-xl border px-3.5 py-2.5 text-[12px] font-medium ${map[tone]}`}>{children}</div>;
}

/* ============================ Party picker (search ANY type, PDF §9 step 2) ============================ */
function PartyPicker({ onPick }: { onPick: (p: any) => void }) {
  const [q, setQ] = React.useState("");
  const [sel, setSel] = React.useState<any>(null);
  const ctx = useApi<any>(sel ? `/api/accounting/v2/payees/${sel.id}/context` : null, [sel?.id]);
  React.useEffect(() => { if (sel && ctx.data) onPick({ ...sel, context: ctx.data }); }, [sel, ctx.data]);
  const { data } = useApi<any>(q.length >= 2 ? `/api/accounting/v2/payees/search?q=${encodeURIComponent(q)}` : null, [q]);
  const results = data?.results || [];
  return (
    <div className="space-y-2">
      <SearchInput value={q} onChange={setQ} placeholder="Search parent, student, teacher, staff, driver, vendor — name, mobile, GSTIN…" />
      {q.length >= 2 && results.length > 0 && !sel && (
        <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-lx-border p-1.5">
          {results.map((p: any) => (
            <button key={p.id} onClick={() => setSel(p)} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-[#F4F7FD]">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EEF2FF] text-[11px] font-bold text-[#3048B8]">{p.name.split(/\s+/).map((w: string) => w[0]).join("").slice(0, 2)}</div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-semibold text-lx-navy">{p.name}</div>
                <div className="text-[11px] text-slate-400">{p.type}{p.department ? ` · ${p.department}` : ""}{p.employee_no ? ` · ${p.employee_no}` : ""}{p.mobile_masked ? ` · ${p.mobile_masked}` : ""}</div>
              </div>
              <Chip>{p.match}</Chip>
            </button>
          ))}
        </div>
      )}
      {sel && (
        <div className="rounded-xl border border-lx-border bg-[#F8FAFE] p-3">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EEF2FF] text-[12px] font-bold text-[#3048B8]">{sel.name.split(/\s+/).map((w: string) => w[0]).join("").slice(0, 2)}</div>
            <div className="flex-1"><div className="text-[13px] font-bold text-lx-navy">{sel.name}</div>
              <div className="text-[11px] text-slate-400">{sel.type}{sel.department ? ` · ${sel.department}` : ""}</div></div>
            <Chip>{sel.type}</Chip>
            <button onClick={() => { setSel(null); }} className="text-[11px] font-semibold text-[#3048B8] hover:underline">change</button>
          </div>
          {ctx.loading ? <div className="mt-2 text-[11.5px] text-slate-400">Loading context…</div>
            : ctx.data && <div className="mt-2 space-y-1.5">
              {Object.entries(ctx.data.profile || {}).slice(0, 5).map(([k, v]) => (
                <div key={k} className="flex gap-2 text-[11.5px]"><span className="w-28 shrink-0 capitalize text-slate-400">{k.replace(/_/g, " ")}</span><span className="font-medium text-lx-navy">{String(v as any)}</span></div>
              ))}
              {ctx.data.warnings?.map((w: string, i: number) => <div key={i} className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">⚠ {w}</div>)}
              {ctx.data.budget && <div className="text-[11px] text-slate-400">Budget {ctx.data.budget.line} — remaining {INR(ctx.data.budget.remaining)}</div>}
            </div>}
        </div>
      )}
    </div>
  );
}

/* ============================ Voucher Create wizard (PDF §9) ============================ */
function VoucherWizard({ open, onClose, onPosted }: { open: boolean; onClose: () => void; onPosted: () => void }) {
  const [step, setStep] = React.useState(1);
  const [kind, setKind] = React.useState("Payment");
  const [party, setParty] = React.useState<any>(null);
  const [date, setDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [narration, setNarration] = React.useState("");
  const [mode, setMode] = React.useState("Cash");
  const [bankRef, setBankRef] = React.useState("");
  const [lines, setLines] = React.useState<any[]>([{ account_id: "", debit: "", credit: "", memo: "" }, { account_id: "", debit: "", credit: "", memo: "" }]);
  const accounts = useApi<any>(open ? "/api/accounting/v2/accounts" : null, [open]);
  const accList = accounts.data?.rows || [];
  const totalDr = lines.reduce((s, l) => s + (+l.debit || 0), 0);
  const totalCr = lines.reduce((s, l) => s + (+l.credit || 0), 0);
  const balanced = Math.abs(totalDr - totalCr) < 0.005 && totalDr > 0;
  const reset = () => { setStep(1); setParty(null); setNarration(""); setMode("Cash"); setBankRef(""); setLines([{ account_id: "", debit: "", credit: "", memo: "" }, { account_id: "", debit: "", credit: "", memo: "" }]); };
  const submit = async (action: "post") => {
    try {
      const body = JSON.stringify({ kind, date, narration, party_id: kind === "Contra" ? null : party?.id || null, mode, bank_ref: bankRef || null,
        lines: lines.filter((l) => l.account_id && (+l.debit || +l.credit)).map((l) => ({ account_id: +l.account_id, debit: +l.debit || 0, credit: +l.credit || 0, memo: l.memo || null })) });
      const r = await api(`/api/accounting/v2/vouchers`, { method: "POST", body });
      toast3(`${r.voucher_no} posted${r.amount ? ` — ${INR(r.amount)}` : ""}`);
      reset(); onClose(); onPosted();
    } catch (e: any) { toast3(e.message || "Could not post the voucher"); }
  };
  const steps = ["Type", "Party", "Lines", "Mode", "Preview journal"];
  return (
    <Modal open={open} onClose={() => { reset(); onClose(); }} title="New Voucher" wide>
      <div className="mb-4 flex items-center gap-1.5">
        {steps.map((s, i) => (
          <React.Fragment key={s}>
            <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${step === i + 1 ? "bg-lx-navy text-white" : step > i + 1 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400"}`}>
              {i + 1}. {s}
            </div>
            {i < steps.length - 1 && <ChevronRight className="h-3 w-3 text-slate-300" />}
          </React.Fragment>
        ))}
      </div>
      {step === 1 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {V_TYPES.map((t) => (
            <button key={t} onClick={() => setKind(t)} className={`rounded-xl border-2 px-3 py-3 text-left ${kind === t ? "border-lx-primary bg-[#EEF2FF]" : "border-lx-border hover:border-[#B9C8EA]"}`}>
              <div className="text-[13px] font-bold text-lx-navy">{t}</div>
              <div className="mt-0.5 text-[10.5px] leading-tight text-slate-400">{t === "Receipt" ? "Money received — fees, donations, refunds" : t === "Payment" ? "Money paid — salaries, vendor, fuel, refunds" : t === "Journal" ? "Non-cash entries — accruals, corrections" : "Cash ↔ bank transfers"}</div>
            </button>
          ))}
        </div>
      )}
      {step === 2 && (kind === "Contra" || kind === "Journal" ? (
        <div className="space-y-3"><Banner>{kind} vouchers do not carry a party — continue to the lines.</Banner></div>
      ) : (
        <PartyPicker onPick={(p) => setParty(p)} />
      ))}
      {step === 3 && (
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-12 items-center gap-1.5">
              <select className={`${inputCls} col-span-5`} value={l.account_id} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, account_id: e.target.value } : x))}>
                <option value="">Select account…</option>
                {accList.filter((a: any) => a.code !== "1000" && a.code !== "2000" && a.code !== "3000" && a.code !== "4000" && a.code !== "5000").map((a: any) => (
                  <option key={a.id} value={a.id}>{a.code} · {a.name} ({a.type})</option>
                ))}
              </select>
              <input className={`${inputCls} col-span-2 text-right`} placeholder="Dr" type="number" value={l.debit} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, debit: e.target.value, credit: e.target.value ? "" : x.credit } : x))} />
              <input className={`${inputCls} col-span-2 text-right`} placeholder="Cr" type="number" value={l.credit} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, credit: e.target.value, debit: e.target.value ? "" : x.debit } : x))} />
              <input className={`${inputCls} col-span-2`} placeholder="Memo" value={l.memo} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, memo: e.target.value } : x))} />
              <button aria-label="Remove line" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="col-span-1 flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-red-50 hover:text-red-500"><X className="h-4 w-4" /></button>
            </div>
          ))}
          <Button size="sm" variant="outline" icon={Plus} onClick={() => setLines([...lines, { account_id: "", debit: "", credit: "", memo: "" }])}>Add line</Button>
          <div className={`rounded-lg px-3 py-2 text-[12px] font-bold ${balanced ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
            Dr {INR(totalDr)} = Cr {INR(totalCr)} {balanced ? "— balanced" : "— must balance before posting"}
          </div>
        </div>
      )}
      {step === 4 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Mode"><Select value={mode} onChange={setMode} options={["Cash", "Bank", "UPI", "Cheque", "Card", "Other"].map((x) => ({ value: x, label: x }))} /></Field>
          <Field label={mode === "Cash" ? "Handover acknowledgement" : "Reference (mandatory)"}>
            <input className={inputCls} value={bankRef} onChange={(e) => setBankRef(e.target.value)} placeholder={mode === "Cash" ? "otp / signature" : "UTR / cheque no / ref"} />
          </Field>
          <Field label="Date"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Narration"><input className={inputCls} value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="What this voucher is for" /></Field>
        </div>
      )}
      {step === 5 && (
        <div className="space-y-3">
          <Banner tone={balanced ? "green" : "red"}>{balanced ? `Balanced — Dr = Cr = ${INR(totalDr)}. Posting is immutable; corrections happen by reversal.` : "Not balanced — go back to the lines."}</Banner>
          <table className="w-full text-[12px]">
            <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Account</th><th className="py-1.5 text-right">Debit</th><th className="py-1.5 text-right">Credit</th></tr></thead>
            <tbody>{lines.filter((l) => l.account_id).map((l, i) => {
              const a = accList.find((x: any) => String(x.id) === String(l.account_id));
              return <tr key={i} className="border-b border-lx-border/60"><td className="py-1.5 font-medium text-lx-navy">{a?.code} · {a?.name}</td><td className="py-1.5 text-right tabular-nums">{l.debit ? INR(l.debit) : ""}</td><td className="py-1.5 text-right tabular-nums">{l.credit ? INR(l.credit) : ""}</td></tr>;
            })}</tbody>
          </table>
          <div className="rounded-xl border border-lx-border p-3 text-[12px] text-slate-500">
            {kind} · {date} · {mode}{bankRef ? ` (ref ${bankRef})` : ""} {party ? `· party ${party.name}` : ""} {narration ? `· "${narration}"` : ""}
          </div>
        </div>
      )}
      <div className="mt-5 flex items-center justify-between">
        <Button variant="ghost" onClick={() => (step > 1 ? setStep(step - 1) : null)}>Back</Button>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => { reset(); onClose(); }}>Cancel</Button>
          {step < 5 ? <Button disabled={step === 3 && !balanced} onClick={() => setStep(step + 1)}>Continue</Button> : <Button disabled={!balanced} icon={CheckCircle2} onClick={() => submit("post")}>Post voucher</Button>}
        </div>
      </div>
    </Modal>
  );
}

/* ============================ Vouchers tab (PDF §8) ============================ */
function VouchersTab() {
  const [q, setQ] = React.useState(""); const [type, setType] = React.useState(""); const [status, setStatus] = React.useState("");
  const [source, setSource] = React.useState(""); const [partyType, setPartyType] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [wizard, setWizard] = React.useState(false);
  const [detail, setDetail] = React.useState<number | null>(null);
  const [tick, setTick] = React.useState(0);
  const query = useApi<any>(`/api/accounting/v2/vouchers?q=${encodeURIComponent(q)}&type=${type}&status=${status}&source=${source}&party_type=${partyType}&page=${page}&limit=12`, [q, type, status, source, partyType, page, tick]);
  const d = query.data;
  const refetch = () => setTick(t => t + 1);
  const rows = d?.rows || [];
  const openRow = (i: number) => setDetail(rows[i]?.id ?? null);
  return (
    <div className="space-y-4">
      <FilterBar>
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search voucher no, party, narration, reference…" />
        <Select value={type} onChange={(v) => { setType(v); setPage(1); }} options={[{ value: "", label: "All types" }, ...V_TYPES.map((t) => ({ value: t, label: t }))]} />
        <Select value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "All statuses" }, { value: "posted", label: "posted" }, { value: "reversed", label: "reversed" }]} />
        <Select value={source} onChange={(v) => { setSource(v); setPage(1); }} options={[{ value: "", label: "All sources" }, ...SOURCES.map((t) => ({ value: t, label: t === "legacy" ? "Legacy" : t }))]} />
        <Select value={partyType} onChange={(v) => { setPartyType(v); setPage(1); }} options={[{ value: "", label: "Any party type" }, ...["guardian", "student", "staff", "driver", "vendor", "other"].map((t) => ({ value: t, label: t }))]} />
        <div className="ml-auto"><Button icon={Plus} onClick={() => setWizard(true)}>New Voucher</Button></div>
      </FilterBar>
      {d?.byType?.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {d.byType.map((t: any) => (
            <div key={t.kind} className="rounded-xl border border-lx-border bg-white px-3.5 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{t.kind}</div>
              <div className="text-[13px] font-bold text-lx-navy">{t.n} · {INR(t.amt)}</div>
            </div>
          ))}
          <div className="ml-auto text-[11.5px] text-slate-400">{d.total} vouchers · showing {rows.length}</div>
        </div>
      )}
      <DataTable rows={rows} columns={[
        { key: "voucher_no", label: "Voucher", render: (r) => <span className="font-mono text-[11.5px] font-bold text-[#4169C9]">{r.voucher_no}</span> },
        { key: "kind", label: "Type", render: (r) => <Chip>{r.kind}</Chip> },
        { key: "date", label: "Date" },
        { key: "party_name", label: "Party", render: (r) => <span className="font-medium text-lx-navy">{r.party_name || "—"}{r.party_type ? <span className="ml-1.5 text-[10px] text-slate-400">{r.party_type}</span> : null}</span> },
        { key: "amount", label: "Amount", render: (r) => <b>{INR(r.amount)}</b> },
        { key: "mode", label: "Mode", render: (r) => r.mode || "—" },
        { key: "source_module", label: "Source", render: (r) => <span className="text-[11.5px] text-slate-500">{r.source_module === "legacy" ? <span className="rounded bg-slate-100 px-1.5 py-px text-[10px] font-bold text-slate-400">legacy</span> : r.source_module}</span> },
        { key: "prepared_by", label: "Created by", render: (r) => <span className="text-[11.5px] text-slate-500">{r.prepared_by || "—"}</span> },
        { key: "status", label: "Status", render: (r) => <StatusChip status={r.status} /> },
        { key: "act", label: "", className: "text-right", render: (r) => (
          <span className="inline-flex items-center gap-1">
            <button aria-label="Preview" onClick={() => setDetail(r.id)} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#EEF2FF] hover:text-[#3048B8]"><Eye className="h-4 w-4" /></button>
            <button aria-label="Print voucher" onClick={() => printFromUrl(`/api/accounting/v2/vouchers/${r.id}/print`, `${r.voucher_no} — Voucher`)} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#EEF2FF] hover:text-[#3048B8]"><Printer className="h-4 w-4" /></button>
          </span>
        ) },
      ]} onRow={(r) => setDetail(r.id)} />
      <Pager page={page} pages={d?.pages || 1} total={d?.total || 0} onPage={setPage} />
      <VoucherWizard open={wizard} onClose={() => setWizard(false)} onPosted={refetch} />
      <VoucherDrawer id={detail} onClose={() => setDetail(null)}
        onPrev={detail !== null && rows.some((r: any) => r.id === detail) && rows.findIndex((r: any) => r.id === detail) > 0 ? () => setDetail(rows[rows.findIndex((r: any) => r.id === detail) - 1].id) : undefined}
        onNext={detail !== null && rows.some((r: any) => r.id === detail) && rows.findIndex((r: any) => r.id === detail) < rows.length - 1 ? () => setDetail(rows[rows.findIndex((r: any) => r.id === detail) + 1].id) : undefined}
        onMutated={refetch} />
    </div>
  );
}

/* ============================ Day Book / Ledgers tab ============================ */
function DayBookTab() {
  const [from, setFrom] = React.useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const [to, setTo] = React.useState(new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/accounting/v2/daybook?from=${from}&to=${to}${accountId ? `&account_id=${accountId}` : ""}`, [from, to, accountId]);
  const [detail, setDetail] = React.useState<number | null>(null);
  const rows = data?.rows || [];
  return (
    <div className="space-y-4">
      <FilterBar>
        <input type="date" className={`${inputCls} w-36`} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input type="date" className={`${inputCls} w-36`} value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        <Select value={accountId} onChange={setAccountId} options={[{ value: "", label: "All accounts (Day Book)" }, ...(data?.accounts || []).map((a: any) => ({ value: String(a.id), label: `${a.code} · ${a.name}` }))]} />
        <Button variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/accounting/v2/daybook/print?from=${from}&to=${to}${accountId ? `&account_id=${accountId}` : ""}`, "Day Book — Silver Oak High School")}>Print {accountId ? "ledger" : "Day Book"}</Button>
      </FilterBar>
      <div className="grid grid-cols-3 gap-3">
        <KpiCard label="Entries" value={rows.length} icon={<BookOpen className="h-5 w-5" />} />
        <KpiCard label="Total debit" value={INR(data?.totals?.debit)} icon={<Landmark className="h-5 w-5" />} tone="green" />
        <KpiCard label="Total credit" value={INR(data?.totals?.credit)} icon={<Wallet className="h-5 w-5" />} tone="orange" />
      </div>
      <DataTable rows={rows} columns={[
        { key: "date", label: "Date" },
        { key: "voucher_no", label: "Voucher", render: (r) => <span className="font-mono text-[11.5px] font-bold text-[#4169C9]">{r.voucher_no}</span> },
        { key: "kind", label: "Type", render: (r) => <Chip>{r.kind}</Chip> },
        { key: "account_name", label: "Account", render: (r) => <span><span className="font-mono text-[11px] text-slate-400">{r.account_code}</span> <span className="font-medium text-lx-navy">{r.account_name}</span></span> },
        { key: "party_name", label: "Party", render: (r) => r.party_name || "—" },
        { key: "narration", label: "Narration", render: (r) => <span className="text-[11.5px] text-slate-500">{r.narration}</span> },
        { key: "debit", label: "Debit", render: (r) => r.debit ? <b className="tabular-nums">{INR(r.debit)}</b> : <span className="text-slate-300">—</span> },
        { key: "credit", label: "Credit", render: (r) => r.credit ? <b className="tabular-nums">{INR(r.credit)}</b> : <span className="text-slate-300">—</span> },
      ]} onRow={(r) => setDetail(r.id)} />
      <VoucherDrawer id={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

/* ============================ Trial Balance tab (PDF §11) ============================ */
function TrialBalanceTab() {
  const [asOf, setAsOf] = React.useState(new Date().toISOString().slice(0, 10));
  const [from, setFrom] = React.useState("");
  const [incZero, setIncZero] = React.useState(false);
  const { data, loading, error, reload } = useApi<any>(`/api/accounting/v2/trial-balance?as_of=${asOf}${from ? `&from=${from}` : ""}&include_zero=${incZero ? 1 : 0}`, [asOf, from, incZero]);
  const [drill, setDrill] = React.useState<number | null>(null); // account ledger drill
  const ledger = useApi<any>(drill ? `/api/accounting/v2/ledger?account_id=${drill}` : null, [drill]);
  const [vDetail, setVDetail] = React.useState<number | null>(null);
  const SECTIONS: Record<string, string> = { Asset: "Assets", Liability: "Liabilities", Equity: "Funds & Equity", Income: "Income", Expense: "Expenses" };
  const rows = data?.rows || [];
  const fmt = (n: any) => n ? Number(n).toLocaleString(NLOC(), { minimumFractionDigits: 2 }) : "";
  return (
    <div className="space-y-4">
      <FilterBar>
        <Field label=""><input type="date" className={`${inputCls} w-36`} value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="As of date" /></Field>
        <Field label=""><input type="date" className={`${inputCls} w-36`} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Period from (optional)" /></Field>
        <label className="flex items-center gap-1.5 text-[12px] font-medium text-slate-500"><input type="checkbox" checked={incZero} onChange={(e) => setIncZero(e.target.checked)} /> include zero balances</label>
        <div className={`rounded-full px-3 py-1 text-[11.5px] font-bold ${data?.balanced ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
          {data?.balanced ? "Balanced — Dr = Cr" : `Out of balance by ${INR(data?.outOfBalanceBy)}`}
        </div>
        <Button variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/accounting/v2/trial-balance/print?as_of=${asOf}${from ? `&from=${from}` : ""}&include_zero=${incZero ? 1 : 0}`, "Trial Balance — Silver Oak High School")}>Print</Button>
      </FilterBar>
      {loading ? <LoadingSkeleton rows={8} /> : error ? <ErrorState message={error} /> : (
        <div className="space-y-4">
          {Object.entries(SECTIONS).map(([type, label]) => {
            const sec = rows.filter((r: any) => r.type === type);
            if (!sec.length) return null;
            const T = sec.reduce((a: any, x: any) => ({ od: a.od + x.opening_debit, oc: a.oc + x.opening_credit, pd: a.pd + x.period_debit, pc: a.pc + x.period_credit, cd: a.cd + x.closing_debit, cc: a.cc + x.closing_credit }), { od: 0, oc: 0, pd: 0, pc: 0, cd: 0, cc: 0 });
            return (
              <Panel key={type} title={label} subtitle={`${sec.length} accounts`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-[12px]">
                    <thead><tr className="border-b-2 border-lx-navy text-[10px] uppercase tracking-wide text-slate-400">
                      <th className="py-2 text-left">Code</th><th className="py-2 text-left">Account</th>
                      <th className="py-2 text-right">Opening Dr</th><th className="py-2 text-right">Opening Cr</th>
                      <th className="py-2 text-right">Period Dr</th><th className="py-2 text-right">Period Cr</th>
                      <th className="py-2 text-right">Closing Dr</th><th className="py-2 text-right">Closing Cr</th></tr></thead>
                    <tbody>
                      {sec.map((r: any) => (
                        <tr key={r.id} onClick={() => setDrill(r.id)} className="cursor-pointer border-b border-lx-border/60 hover:bg-[#F4F7FD]">
                          <td className="py-2 font-mono text-[11px] font-semibold text-[#4169C9]">{r.code}</td>
                          <td className="py-2 font-medium text-lx-navy">{r.name} <span className="ml-1 text-[10px] text-slate-300">↗ ledger</span></td>
                          {[r.opening_debit, r.opening_credit, r.period_debit, r.period_credit, r.closing_debit, r.closing_credit].map((v, i) => (
                            <td key={i} className="py-2 text-right tabular-nums">{fmt(v)}</td>
                          ))}
                        </tr>
                      ))}
                      <tr className="border-t-2 border-lx-navy font-bold">
                        <td className="py-2" colSpan={2}>Total — {label}</td>
                        {[T.od, T.oc, T.pd, T.pc, T.cd, T.cc].map((v, i) => <td key={i} className="py-2 text-right tabular-nums">{fmt(v)}</td>)}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Panel>
            );
          })}
          <div className="flex items-center justify-between rounded-2xl border-2 border-lx-navy bg-[#F4F7FD] px-4 py-3">
            <span className="text-[13px] font-bold text-lx-navy">GRAND TOTAL</span>
            <div className="flex gap-6 text-[12.5px] font-bold tabular-nums text-lx-navy">
              <span>Closing Dr {fmt(data?.totals?.closing_debit)}</span>
              <span>Closing Cr {fmt(data?.totals?.closing_credit)}</span>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">Time machine: an as-of date in the past reproduces the figures exactly as they were (append-only ledger). Click any account to drill into the ledger; click a ledger row to open the voucher.</p>
        </div>
      )}
      <Modal open={drill !== null} onClose={() => setDrill(null)} title={ledger.data ? `${ledger.data.account.code} · ${ledger.data.account.name} — Ledger` : "Ledger"} wide>
        {ledger.loading ? <LoadingSkeleton rows={5} /> : ledger.data && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <Chip>{ledger.data.account.type}</Chip>
              {ledger.data.account.is_bank ? <Chip>Bank</Chip> : null}
              {ledger.data.account.is_cash ? <Chip>Cash</Chip> : null}
              {ledger.data.account.is_control ? <Chip>Control (sub-ledger)</Chip> : null}
              <span className="ml-auto text-slate-400">Opening <b className="text-lx-navy">{INR(ledger.data.opening)}</b> → Closing <b className="text-lx-navy">{INR(ledger.data.closing)}</b></span>
            </div>
            <table className="w-full text-[12px]">
              <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Date</th><th>Voucher</th><th>Party</th><th>Narration</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
              <tbody>{(ledger.data.rows || []).map((x: any, i: number) => (
                <tr key={i} onClick={() => setVDetail(x.id)} className="cursor-pointer border-b border-lx-border/60 hover:bg-[#F4F7FD]">
                  <td className="py-1.5">{x.date}</td><td className="font-mono text-[11px] font-bold text-[#4169C9]">{x.voucher_no}</td>
                  <td>{x.party_name || "—"}</td><td className="max-w-[220px] truncate text-slate-500">{x.narration}</td>
                  <td className="text-right tabular-nums">{x.debit ? INR(x.debit) : ""}</td><td className="text-right tabular-nums">{x.credit ? INR(x.credit) : ""}</td>
                  <td className="text-right font-semibold tabular-nums">{x.balance >= 0 ? INR(x.balance) + " Dr" : INR(-x.balance) + " Cr"}</td>
                </tr>
              ))}</tbody>
            </table>
            <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/accounting/v2/accounts/${ledger.data.account.id}/print`, `${ledger.data.account.code} — Account Statement`)}>Print Account Information & Ledger</Button>
          </div>
        )}
      </Modal>
      <VoucherDrawer id={vDetail} onClose={() => setVDetail(null)} />
    </div>
  );
}

/* ============================ Chart of Accounts tab (PDF §5) ============================ */
function CoATab() {
  const [q, setQ] = React.useState(""); const [type, setType] = React.useState("");
  const [addOpen, setAddOpen] = React.useState(false);
  const { data, loading, error, reload } = useApi<any>("/api/accounting/v2/accounts", []);
  const [acct, setAcct] = React.useState<number | null>(null);
  const detail = useApi<any>(acct ? `/api/accounting/v2/accounts/${acct}` : null, [acct]);
  const rows = (data?.rows || []).filter((r: any) => (!type || r.type === type) && (!q || `${r.code} ${r.name}`.toLowerCase().includes(q.toLowerCase())));
  const [code, setCode] = React.useState(""); const [name, setName] = React.useState(""); const [newType, setNewType] = React.useState("Expense"); const [budgetCat, setBudgetCat] = React.useState("");
  const add = async () => {
    try { await api("/api/accounting/v2/accounts", { method: "POST", body: JSON.stringify({ code, name, type: newType, budget_category: budgetCat }) }); toast3(`${code} ${name} added`); setAddOpen(false); setCode(""); setName(""); setBudgetCat(""); reload(); }
    catch (e: any) { toast3(e.message || "Could not add the account"); }
  };
  return (
    <div className="space-y-4">
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search code or name…" />
        <Select value={type} onChange={setType} options={[{ value: "", label: "All types" }, ...["Asset", "Liability", "Equity", "Income", "Expense"].map((t) => ({ value: t, label: t }))]} />
        <div className="ml-auto"><Button icon={Plus} onClick={() => setAddOpen(true)}>Add Account</Button></div>
      </FilterBar>
      <DataTable rows={rows} columns={[
        { key: "code", label: "Code", render: (r) => <span className="font-mono text-[11.5px] font-bold text-[#4169C9]">{r.code}</span> },
        { key: "name", label: "Account", render: (r) => <span className="font-medium text-lx-navy">{r.name}</span> },
        { key: "type", label: "Type", render: (r) => <Chip>{r.type}</Chip> },
        { key: "flags", label: "Nature", render: (r) => <span className="flex gap-1">{r.is_bank ? <Chip>Bank</Chip> : null}{r.is_cash ? <Chip>Cash</Chip> : null}{r.is_control ? <Chip>Control</Chip> : null}{r.party_required ? <Chip>Party req.</Chip> : null}</span> },
        { key: "budget_category", label: "Budget category", render: (r) => r.budget_category || "—" },
        { key: "balance", label: "Balance", render: (r) => <b className="tabular-nums">{r.balance >= 0 ? INR(r.balance) + " Dr" : INR(-r.balance) + " Cr"}</b> },
        { key: "status", label: "Status", render: (r) => <StatusChip status={r.locked ? "Inactive" : "Active"} /> },
        { key: "act", label: "", className: "text-right", render: (r) => (
          <span className="inline-flex items-center gap-1">
            <button aria-label="Preview account" onClick={() => setAcct(r.id)} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#EEF2FF] hover:text-[#3048B8]"><Eye className="h-4 w-4" /></button>
            <button aria-label="Print account statement" onClick={() => printFromUrl(`/api/accounting/v2/accounts/${r.id}/print`, `${r.code} — Account Statement`)} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#EEF2FF] hover:text-[#3048B8]"><Printer className="h-4 w-4" /></button>
          </span>
        ) },
      ]} onRow={(r) => setAcct(r.id)} />
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Account">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Code" required><input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. 5810" /></Field>
            <Field label="Type" required><Select value={newType} onChange={setNewType} options={["Asset", "Liability", "Equity", "Income", "Expense"].map((t) => ({ value: t, label: t }))} /></Field>
          </div>
          <Field label="Name" required><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sports Equipment Maintenance" /></Field>
          <Field label="Budget category (optional)"><input className={inputCls} value={budgetCat} onChange={(e) => setBudgetCat(e.target.value)} placeholder="e.g. Co-curricular" /></Field>
          <Banner>Accounts are never deleted. The type locks after the first posting; deactivation is blocked while the balance is non-zero.</Banner>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button><Button disabled={!code || !name} onClick={add}>Add account</Button></div>
        </div>
      </Modal>
      <Modal open={acct !== null} onClose={() => setAcct(null)} title={detail.data ? `${detail.data.account.code} · ${detail.data.account.name}` : "Account"} wide>
        {detail.loading ? <LoadingSkeleton rows={5} /> : detail.data && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Chip>{detail.data.account.type}</Chip>
              {detail.data.account.is_bank ? <Chip>Bank</Chip> : null}{detail.data.account.is_cash ? <Chip>Cash</Chip> : null}
              {detail.data.account.is_control ? <Chip>Control account — postings arrive from the sub-ledger</Chip> : null}
              {detail.data.account.party_required ? <Chip>Party required</Chip> : null}
              <StatusChip status={detail.data.account.locked ? "Inactive" : "Active"} />
              <div className="ml-auto"><Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/accounting/v2/accounts/${detail.data.account.id}/print`, `${detail.data.account.code} — Account Statement`)}>Print Account Information</Button></div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <KpiCard label="Opening (FY)" value={INR(detail.data.balances.opening)} />
              <KpiCard label="Period debit" value={INR(detail.data.balances.debit)} tone="green" />
              <KpiCard label="Period credit" value={INR(detail.data.balances.credit)} tone="orange" />
              <KpiCard label="Closing" value={(detail.data.balances.closing >= 0 ? "Dr " : "Cr ") + INR(Math.abs(detail.data.balances.closing))} />
            </div>
            <Panel title="Ledger preview — latest postings" subtitle={`${detail.data.vouchersUsing} vouchers use this account`}>
              <table className="w-full text-[12px]">
                <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Date</th><th>Voucher</th><th>Party</th><th>Narration</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th>Source</th></tr></thead>
                <tbody>{(detail.data.ledger || []).map((x: any, i: number) => (
                  <tr key={i} className="border-b border-lx-border/60"><td className="py-1.5">{x.date}</td><td className="font-mono text-[11px] font-bold text-[#4169C9]">{x.voucher_no}</td>
                    <td>{x.party_name || "—"}</td><td className="max-w-[200px] truncate text-slate-500">{x.narration}</td>
                    <td className="text-right tabular-nums">{x.debit ? INR(x.debit) : ""}</td><td className="text-right tabular-nums">{x.credit ? INR(x.credit) : ""}</td><td className="text-slate-400">{x.source_module}</td></tr>
                ))}</tbody>
              </table>
            </Panel>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ============================ Bank Reconciliation tab (PDF §15) ============================ */
function BankReconTab() {
  const [bankId, setBankId] = React.useState("");
  const [from, setFrom] = React.useState("2026-10-01");
  const [to, setTo] = React.useState(new Date().toISOString().slice(0, 10));
  const banks = useApi<any>("/api/accounting/v2/bank/accounts", []);
  const { data, loading, error, reload } = useApi<any>(`/api/accounting/v2/bank/statement?${bankId ? `bank_account_id=${bankId}&` : ""}from=${from}&to=${to}`, [bankId, from, to]);
  const [importOpen, setImportOpen] = React.useState(false);
  const [csv, setCsv] = React.useState("");
  const [matchLine, setMatchLine] = React.useState<any>(null);
  const [vcLine, setVcLine] = React.useState<any>(null); // create-voucher-from-line
  const [vcAcc, setVcAcc] = React.useState("");
  const accounts = useApi<any>(vcLine ? "/api/accounting/v2/accounts" : null, [!!vcLine]);
  const s = data?.summary;
  const doImport = async () => {
    try { const r = await api("/api/accounting/v2/bank/import", { method: "POST", body: JSON.stringify({ bank_account_id: bankId || undefined, csv }) }); toast3(`${r.imported} statement lines imported (hash ${r.file_hash?.slice(0, 8)}…)`); setImportOpen(false); setCsv(""); reload(); }
    catch (e: any) { toast3(e.message || "Import failed"); }
  };
  const doAuto = async () => {
    try { const r = await api("/api/accounting/v2/bank/auto-match", { method: "POST", body: JSON.stringify({ bank_account_id: bankId || undefined }) }); toast3(`Auto-matched ${r.auto_matched} lines above 80% confidence${r.suggestions?.length ? ` · ${r.suggestions.length} suggestions need you` : ""}`); reload(); }
    catch (e: any) { toast3(e.message || "Auto-match failed"); }
  };
  const doMatch = async (voucherId: number) => {
    try { const r = await api("/api/accounting/v2/bank/match", { method: "POST", body: JSON.stringify({ bank_line_id: matchLine.id, voucher_id: voucherId }) }); toast3(`Matched at ${Math.round(r.confidence)}% confidence`); setMatchLine(null); reload(); }
    catch (e: any) { toast3(e.message || "Match failed"); }
  };
  const doCreateVoucher = async () => {
    try { const r = await api("/api/accounting/v2/bank/create-voucher", { method: "POST", body: JSON.stringify({ bank_line_id: vcLine.id, account_id: vcAcc || undefined }) }); toast3(`${r.voucher_no} created and matched to the bank line`); setVcLine(null); setVcAcc(""); reload(); }
    catch (e: any) { toast3(e.message || "Could not create the voucher"); }
  };
  return (
    <div className="space-y-4">
      <FilterBar>
        <Select value={bankId} onChange={setBankId} options={[{ value: "", label: (banks.data?.rows?.[0]?.bank_name || "Bank") + " (default)" }, ...(banks.data?.rows || []).map((b: any) => ({ value: String(b.id), label: `${b.bank_name} · ${b.account_no_masked}` }))]} />
        <input type="date" className={`${inputCls} w-36`} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Period from" />
        <input type="date" className={`${inputCls} w-36`} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Period to" />
        <Button variant="outline" icon={Upload} onClick={() => setImportOpen(true)}>Import statement</Button>
        <Button variant="outline" icon={RefreshCw} onClick={doAuto}>Auto-match</Button>
        <Button variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/accounting/v2/bank/brs/print?${bankId ? `bank_account_id=${bankId}&` : ""}from=${from}&to=${to}`, "Bank Reconciliation Statement")}>Print BRS</Button>
      </FilterBar>
      {s && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <KpiCard label="Statement balance" value={INR(s.statement_balance)} icon={<Landmark className="h-5 w-5" />} />
          <KpiCard label="Book balance" value={INR(s.book_balance)} icon={<BookOpen className="h-5 w-5" />} />
          <KpiCard label="Difference" value={INR(s.difference)} tone={Math.abs(s.difference) < 0.01 ? "green" : "red"} icon={<Scale className="h-5 w-5" />} />
          <KpiCard label="Matched" value={`${s.matched}/${s.bank_lines}`} icon={<CheckCircle2 className="h-5 w-5" />} tone="green" />
          <KpiCard label="Unmatched" value={s.unmatched} tone={s.unmatched ? "orange" : "green"} icon={<AlertTriangle className="h-5 w-5" />} />
        </div>
      )}
      {s && Math.abs(s.difference) > 0.01 && (
        <Banner tone="amber">Difference {INR(s.difference)} — explained by unmatched items totalling {INR(s.difference_explained_by_unmatched)}. Match or voucher every line to close the period at nil.</Banner>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Bank statement lines" subtitle="Imported from the bank — click an unmatched line to match or voucher it">
          <div className="max-h-[430px] space-y-1.5 overflow-y-auto">
            {loading ? <LoadingSkeleton rows={4} /> : (data?.bank_lines || []).map((l: any) => (
              <div key={l.id} onClick={() => l.status === "unmatched" && setMatchLine(l)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 ${l.status === "matched" ? "border-emerald-200 bg-emerald-50/50" : "border-lx-border hover:border-[#B9C8EA]"}`}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-semibold text-lx-navy">{l.narration}</div>
                  <div className="text-[10.5px] text-slate-400">{l.line_date} · {l.reference || "no ref"} · {l.direction}</div>
                </div>
                <div className={`text-[12.5px] font-bold tabular-nums ${l.direction === "credit" ? "text-lx-positive" : "text-red-600"}`}>{l.direction === "credit" ? "+" : "−"}{INR(l.amount)}</div>
                {l.status === "matched"
                  ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">{l.matched_vouchers || "matched"}</span>
                  : <button onClick={(e) => { e.stopPropagation(); setVcLine(l); }} className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#3048B8] hover:bg-[#DDE6FB]">create voucher</button>}
              </div>
            ))}
            {!(data?.bank_lines || []).length && !loading && <EmptyState title="No statement lines" description="Import the bank statement CSV to start reconciling." />}
          </div>
        </Panel>
        <Panel title="Book entries — vouchers on this account" subtitle="Posted vouchers hitting the bank account">
          <div className="max-h-[430px] space-y-1.5 overflow-y-auto">
            {(data?.book_entries || []).map((v: any) => (
              <div key={v.id} className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 ${v.match_count ? "border-emerald-200 bg-emerald-50/50" : "border-lx-border"}`}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-semibold text-lx-navy">{v.narration}</div>
                  <div className="text-[10.5px] text-slate-400">{v.date} · <span className="font-mono font-bold text-[#4169C9]">{v.voucher_no}</span> · {v.kind}{v.bank_ref ? ` · ref ${v.bank_ref}` : ""}</div>
                </div>
                <div className="text-[12.5px] font-bold tabular-nums text-lx-navy">{INR(v.amount)}</div>
                {v.match_count ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">reconciled</span> : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">outstanding</span>}
              </div>
            ))}
            {!(data?.book_entries || []).length && <EmptyState title="No book entries" description="Posted vouchers on this bank account appear here." />}
          </div>
        </Panel>
      </div>
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import bank statement" wide>
        <div className="space-y-3">
          <Banner>Paste the statement as CSV: <span className="font-mono">date,narration,reference,amount,direction,balance</span> — direction is credit or debit. Duplicate statements are blocked by content hash.</Banner>
          <textarea className={`${inputCls} font-mono text-[11.5px]`} rows={8} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={"2026-11-02,NEFT credit — fees,NEFT-9911,84000,credit,1759386\n2026-11-03,Bank charges,CHG-11,590,debit,1758796"} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setImportOpen(false)}>Cancel</Button><Button icon={Upload} disabled={!csv.trim()} onClick={doImport}>Import</Button></div>
        </div>
      </Modal>
      <Modal open={!!matchLine} onClose={() => setMatchLine(null)} title={`Match bank line — ${matchLine?.narration || ""}`} wide>
        <div className="space-y-2">
          <div className="rounded-xl border border-lx-border bg-[#F8FAFE] px-3 py-2 text-[12px]">
            <b className="text-lx-navy">{matchLine?.direction === "credit" ? "+" : "−"}{INR(matchLine?.amount)}</b> on {matchLine?.line_date} · ref {matchLine?.reference || "—"}
          </div>
          <p className="text-[11.5px] text-slate-400">Pick the book entry (voucher) this bank line corresponds to. One bank line can also be voucher-created instead (close and use “create voucher”).</p>
          {(data?.book_entries || []).filter((v: any) => !v.match_count).map((v: any) => (
            <button key={v.id} onClick={() => doMatch(v.id)} className="flex w-full items-center gap-2.5 rounded-xl border border-lx-border px-3 py-2 text-left hover:border-lx-primary hover:bg-[#F4F7FD]">
              <div className="min-w-0 flex-1"><div className="truncate text-[12px] font-semibold text-lx-navy">{v.narration}</div>
                <div className="text-[10.5px] text-slate-400">{v.date} · <span className="font-mono">{v.voucher_no}</span></div></div>
              <b className="tabular-nums">{INR(v.amount)}</b>
            </button>
          ))}
        </div>
      </Modal>
      <Modal open={!!vcLine} onClose={() => setVcLine(null)} title="Create voucher from bank line">
        <div className="space-y-3">
          <div className="rounded-xl border border-lx-border bg-[#F8FAFE] px-3 py-2 text-[12px]">
            <b className="text-lx-navy">{vcLine?.direction === "credit" ? "Credit (money in)" : "Debit (money out)"} {INR(vcLine?.amount)}</b> — {vcLine?.narration} · {vcLine?.line_date}
          </div>
          <Field label="Account head">
            <Select value={vcAcc} onChange={setVcAcc} options={[
              { value: "", label: vcLine?.direction === "debit" ? "5700 · Events (bank charges default)" : "4300 · Other Income (interest/unknown default)" },
              ...(accounts.data?.rows || []).filter((a: any) => !["1000", "2000", "3000", "4000", "5000"].includes(a.code)).map((a: any) => ({ value: String(a.id), label: `${a.code} · ${a.name}` }))]} />
          </Field>
          <Banner>Creates a balanced voucher (Bank ↔ chosen account) tagged to this bank line, then marks the line reconciled.</Banner>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setVcLine(null)}>Cancel</Button><Button icon={CheckCircle2} onClick={doCreateVoucher}>Create &amp; match</Button></div>
        </div>
      </Modal>
    </div>
  );
}

/* ============================ Scholarships tab (PDF §16A) ============================ */
function ScholarshipsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/accounting/v2/scholarships", []);
  const [awardOpen, setAwardOpen] = React.useState(false);
  const [stuQ, setStuQ] = React.useState(""); const [progId, setProgId] = React.useState(""); const [value, setValue] = React.useState(""); const [evidence, setEvidence] = React.useState(""); const [override, setOverride] = React.useState("");
  const students = useApi<any>(awardOpen && stuQ.length >= 2 ? `/api/students?q=${encodeURIComponent(stuQ)}&limit=8` : null, [stuQ, awardOpen]);
  const stuRows = (students.data?.students || students.data?.rows || []);
  const [stu, setStu] = React.useState<any>(null);
  const award = async () => {
    try {
      const r = await api("/api/accounting/v2/scholarships/award", { method: "POST", body: JSON.stringify({ programme_id: +progId, student_id: stu.id, value: +value, evidence, override_reason: override || undefined }) });
      toast3(`${r.award_no} awarded — voucher ${r.voucher_no} posted (Dr Scholarships & Concessions, Cr Fee Receivable)`);
      setAwardOpen(false); setStu(null); setStuQ(""); setValue(""); setEvidence(""); setOverride(""); reload();
    } catch (e: any) { toast3(e.message || "Award failed"); }
  };
  return (
    <div className="space-y-4">
      <FilterBar>
        <span className="text-[12px] text-slate-400">Disbursed values are derived from posted vouchers — never typed.</span>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" icon={Printer} onClick={() => printFromUrl("/api/accounting/v2/scholarships/register/print", "Scholarship Award Register")}>Print register</Button>
          <Button icon={GraduationCap} onClick={() => setAwardOpen(true)}>Award wizard</Button>
        </div>
      </FilterBar>
      <div className="grid gap-3 sm:grid-cols-2">
        {(data?.programmes || []).map((p: any) => (
          <Panel key={p.id} title={<span className="flex items-center gap-2">{p.program} <Chip>{p.kind}</Chip></span>} subtitle={`${p.coverage}% coverage · ${p.applications} award${p.applications === 1 ? "" : "s"}`}>
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2 text-center">
                {[["Budget", INR(p.budget)], ["Disbursed", INR(p.disbursed)], ["Remaining", INR(p.remaining)]].map(([k, v], i) => (
                  <div key={k as string} className={`rounded-xl border px-2 py-2 ${i === 2 && p.remaining < 0 ? "border-red-200 bg-red-50" : "border-lx-border"}`}>
                    <div className="text-[9.5px] font-bold uppercase text-slate-400">{k}</div>
                    <div className="text-[12.5px] font-bold text-lx-navy">{v as any}</div>
                  </div>
                ))}
              </div>
              <div><div className="mb-1 flex justify-between text-[10.5px] font-semibold text-slate-400"><span>Utilisation</span><span>{p.utilisation}%</span></div>
                <Bar pct={Math.min(100, p.utilisation)} tone={p.utilisation > 90 ? "red" : p.utilisation > 70 ? "orange" : "green"} /></div>
            </div>
          </Panel>
        ))}
      </div>
      <Panel title="Award register" subtitle="Every award with its voucher and approver — click the letter icon to print the award letter">
        <DataTable rows={data?.awards || []} columns={[
          { key: "award_no", label: "Award", render: (r) => <span className="font-mono text-[11.5px] font-bold text-[#4169C9]">{r.award_no}</span> },
          { key: "student", label: "Student", render: (r) => <span className="font-medium text-lx-navy">{r.student} <span className="text-[10px] text-slate-400">{r.admission_no}</span></span> },
          { key: "programme", label: "Programme" },
          { key: "value", label: "Value", render: (r) => <b>{INR(r.value)}</b> },
          { key: "voucher_no", label: "Voucher", render: (r) => r.voucher_no ? <span className="font-mono text-[11px] text-[#4169C9]">{r.voucher_no}</span> : "—" },
          { key: "approver", label: "Approved by" },
          { key: "act", label: "", className: "text-right", render: (r) => (
            <button aria-label="Print award letter" onClick={() => printFromUrl(`/api/accounting/v2/scholarships/award/${r.id}/letter/print`, `${r.award_no} — Award Letter`)} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#EEF2FF] hover:text-[#3048B8]"><Printer className="h-4 w-4" /></button>
          ) },
        ]} />
      </Panel>
      <Modal open={awardOpen} onClose={() => setAwardOpen(false)} title="Award scholarship" wide>
        <div className="space-y-3">
          <Field label="Student" required>
            {stu ? <div className="flex items-center gap-2 rounded-xl border border-lx-border bg-[#F8FAFE] px-3 py-2">
              <div className="flex-1 text-[12.5px] font-semibold text-lx-navy">{stu.first_name} {stu.last_name} <span className="text-[10.5px] text-slate-400">{stu.admission_no}</span></div>
              <button onClick={() => { setStu(null); }} className="text-[11px] font-semibold text-[#3048B8]">change</button>
            </div> : <SearchInput value={stuQ} onChange={setStuQ} placeholder="Search student by name / admission no…" />}
            {!stu && stuRows.length > 0 && (
              <div className="mt-1.5 max-h-44 space-y-1 overflow-y-auto rounded-xl border border-lx-border p-1.5">
                {stuRows.map((s: any) => (
                  <button key={s.id} onClick={() => setStu(s)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[#F4F7FD]">
                    <span className="text-[12.5px] font-semibold text-lx-navy">{s.first_name} {s.last_name}</span>
                    <span className="ml-auto text-[11px] text-slate-400">{s.admission_no}</span>
                  </button>
                ))}
              </div>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Programme" required>
              <Select value={progId} onChange={setProgId} options={[{ value: "", label: "Select…" }, ...(data?.programmes || []).map((p: any) => ({ value: String(p.id), label: `${p.program} (remaining ${INR(p.remaining)})` }))]} />
            </Field>
            <Field label={`Value (${CUR()})`} required><input type="number" className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
          </div>
          <Field label="Evidence / note"><input className={inputCls} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="e.g. Rank 3 in Grade 9 · means test done" /></Field>
          <Field label="Override reason (only if over budget)"><input className={inputCls} value={override} onChange={(e) => setOverride(e.target.value)} placeholder="Leave empty unless exceeding the programme budget" /></Field>
          <Banner>On award: Dr 5800 Scholarships &amp; Concessions, Cr 1300 Fee Receivable — one balanced voucher, idempotent, shown on the student's fee ledger.</Banner>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setAwardOpen(false)}>Cancel</Button><Button disabled={!stu || !progId || !value} icon={CheckCircle2} onClick={award}>Approve &amp; post</Button></div>
        </div>
      </Modal>
    </div>
  );
}

/* ============================ Parties tab + Party 360 (PDF §12) ============================ */
function PartiesTab() {
  const [q, setQ] = React.useState(""); const [type, setType] = React.useState(""); const [page, setPage] = React.useState(1);
  const [party, setParty] = React.useState<number | null>(null);
  const { data, loading: isLoading } = useApi<any>(`/api/accounting/v2/parties?q=${encodeURIComponent(q)}&type=${type}&page=${page}&limit=12`, [q, type, page]);
  const rows = data?.rows || [];
  return (
    <div className="space-y-4">
      <FilterBar>
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search any party — parent, student, teacher, staff, driver, vendor, walk-in…" />
        <Select value={type} onChange={(v) => { setType(v); setPage(1); }} options={[{ value: "", label: "All types" }, ...["guardian", "student", "staff", "driver", "vendor", "other"].map((t) => ({ value: t, label: t }))]} />
      </FilterBar>
      <DataTable rows={rows} columns={[
        { key: "display_name", label: "Party", render: (r) => <span className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EEF2FF] text-[10px] font-bold text-[#3048B8]">{r.display_name.split(/\s+/).map((w: string) => w[0]).join("").slice(0, 2)}</span><span className="font-semibold text-lx-navy">{r.display_name}</span></span> },
        { key: "party_type", label: "Type", render: (r) => <Chip>{r.party_type}</Chip> },
        { key: "mobile", label: "Mobile", render: (r) => r.mobile ? <span className="font-mono text-[11.5px]">{r.mobile.slice(0, 3)}xxxxxx{r.mobile.slice(-2)}</span> : "—" },
        { key: "links", label: "Linked records", render: (r) => r.links || 0 },
        { key: "vouchers", label: "Vouchers" },
        { key: "ledger_balance", label: "Ledger balance", render: (r) => <b className="tabular-nums">{r.ledger_balance >= 0 ? INR(r.ledger_balance) + " Dr" : INR(-r.ledger_balance) + " Cr"}</b> },
        { key: "act", label: "", className: "text-right", render: (r) => (
          <span className="inline-flex items-center gap-1">
            <button aria-label="Open Party 360" onClick={() => setParty(r.id)} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#EEF2FF] hover:text-[#3048B8]"><Eye className="h-4 w-4" /></button>
            <button aria-label="Print statement" onClick={() => printFromUrl(`/api/accounting/v2/parties/${r.id}/statement/print`, `${r.display_name} — Account Statement`)} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#EEF2FF] hover:text-[#3048B8]"><Printer className="h-4 w-4" /></button>
          </span>
        ) },
      ]} onRow={(r) => setParty(r.id)} />
      <Pager page={page} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
      <Party360 id={party} onClose={() => setParty(null)} />
    </div>
  );
}

function Party360({ id, onClose }: { id: number | null; onClose: () => void }) {
  const { data, loading, error, reload } = useApi<any>(id ? `/api/accounting/v2/parties/${id}` : null, [id]);
  const stmt = useApi<any>(id ? `/api/accounting/v2/parties/${id}/statement` : null, [id]);
  const p = data?.party;
  return (
    <PreviewDrawer open={id !== null} onClose={onClose}
      title={p?.display_name ?? "…"} chips={p && <><Chip>{p.party_type}</Chip><StatusChip status={p.status} /></>}
      provenance={p && <>One master record — roles are links (a teacher who is also a parent is one party). Data as of {new Date().toLocaleDateString(DLOC())}.</>}
      actions={p && <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/accounting/v2/parties/${p.id}/statement/print`, `${p.display_name} — Account Statement`)}>Statement</Button>}
      tabs={[
        { key: "id", label: "Identity & Links", content: loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} /> : p && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {[["Display name", p.display_name], ["Type", p.party_type], ["Mobile (masked)", p.mobile ? p.mobile.slice(0, 3) + "xxxxxx" + p.mobile.slice(-2) : "—"], ["Email", p.email || "—"]].map(([k, v]) => (
                <div key={k as string} className="rounded-lg border border-lx-border px-3 py-1.5"><div className="text-[10px] font-bold uppercase text-slate-400">{k}</div><div className="text-[12.5px] font-semibold text-lx-navy">{v as any}</div></div>
              ))}
            </div>
            <Panel title="Linked records (source modules)">
              <div className="space-y-1.5">
                {(data?.links || []).map((l: any) => (
                  <div key={l.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12px]">
                    <Link2 className="h-3.5 w-3.5 text-slate-400" /><span className="font-semibold text-lx-navy">{l.label}</span><span className="ml-auto text-slate-400">{l.source_module}</span>
                  </div>
                ))}
                {!(data?.links || []).length && <p className="text-[12px] text-slate-400">No linked records.</p>}
              </div>
            </Panel>
          </div>
        ) },
        { key: "pos", label: "Account position", content: p && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <KpiCard label="Vouchers" value={data?.position?.voucherCount ?? 0} />
              <KpiCard label="Debit" value={INR(data?.position?.debit)} tone="green" />
              <KpiCard label="Credit" value={INR(data?.position?.credit)} tone="orange" />
              <KpiCard label="Balance" value={(data?.position?.balance >= 0 ? "Dr " : "Cr ") + INR(Math.abs(data?.position?.balance || 0))} />
            </div>
            <Panel title="Open items" subtitle="Outstanding invoices (parents/students) or open POs (vendors)">
              <div className="space-y-1.5">
                {(data?.openItems || []).map((x: any, i: number) => (
                  <div key={i} className="flex items-center gap-2 rounded-lg border border-lx-border px-3 py-1.5 text-[12px]">
                    <span className="font-mono font-bold text-[#4169C9]">{x.invoice_no}</span><span className="text-slate-500">{x.student || ""}</span>
                    <b className="ml-auto">{INR(x.balance)}</b><span className="text-[10.5px] text-slate-400">due {x.due_date}</span>
                  </div>
                ))}
                {!(data?.openItems || []).length && <p className="text-[12px] text-slate-400">Nothing outstanding.</p>}
              </div>
            </Panel>
          </div>
        ) },
        { key: "stmt", label: "Statement", content: (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px] text-slate-500">
              <span>Opening <b className="text-lx-navy">{INR(stmt.data?.opening)}</b> → Closing <b className="text-lx-navy">{INR(stmt.data?.closing)}</b></span>
            </div>
            <table className="w-full text-[12px]">
              <thead><tr className="border-b border-lx-border text-left text-[10px] uppercase text-slate-400"><th className="py-1.5">Date</th><th>Voucher</th><th>Narration</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
              <tbody>{(stmt.data?.rows || []).map((x: any, i: number) => (
                <tr key={i} className="border-b border-lx-border/60"><td className="py-1.5">{x.date}</td><td className="font-mono text-[11px] font-bold text-[#4169C9]">{x.voucher_no}</td>
                  <td className="max-w-[180px] truncate text-slate-500">{x.narration}</td>
                  <td className="text-right tabular-nums">{x.debit ? INR(x.debit) : ""}</td><td className="text-right tabular-nums">{x.credit ? INR(x.credit) : ""}</td>
                  <td className="text-right font-semibold tabular-nums">{x.balance >= 0 ? INR(x.balance) + " Dr" : INR(-x.balance) + " Cr"}</td></tr>
              ))}</tbody>
            </table>
            {!(stmt.data?.rows || []).length && <EmptyState title="No entries" description="Voucher lines tagged to this party appear here." />}
          </div>
        ) },
      ]} />
  );
}

/* ============================ Exceptions + Settings + Dashboard ============================ */
function ExceptionsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/accounting/v2/posting-exceptions", []);
  const retry = async (id: number) => {
    try { const r = await api(`/api/accounting/v2/posting-exceptions/${id}/retry`, { method: "POST" }); toast3(r.already_posted ? "Already posted — resolved" : `Posted ${r.voucher_no}`); reload(); }
    catch (e: any) { toast3(e.message || "Retry failed"); reload(); }
  };
  return (
    <div className="space-y-4">
      <Banner tone={(data?.open || 0) > 0 ? "amber" : "green"}>
        {(data?.open || 0) === 0 ? "No open posting exceptions — every module event has posted." : `${data.open} event(s) could not post. Fix the cause, then retry — nothing is ever lost or half-posted.`}
      </Banner>
      <DataTable rows={data?.rows || []} columns={[
        { key: "id", label: "#", render: (r) => <span className="font-mono text-[11px] text-slate-400">#{r.id}</span> },
        { key: "source_module", label: "Module", render: (r) => <Chip>{r.source_module}</Chip> },
        { key: "source_ref", label: "Event" },
        { key: "reason", label: "Reason", render: (r) => <span className="text-[12px] font-medium text-red-600">{r.reason}</span> },
        { key: "attempts", label: "Attempts" },
        { key: "status", label: "Status", render: (r) => <StatusChip status={r.status === "open" ? "Pending" : "Resolved"} /> },
        { key: "act", label: "", className: "text-right", render: (r) => r.status === "open" && <Button size="sm" variant="outline" icon={RefreshCw} onClick={() => retry(r.id)}>Retry</Button> },
      ]} />
    </div>
  );
}

function SettingsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/accounting/v2/settings", []);
  const lock = async (id: number, action: "lock" | "reopen") => {
    const reason = action === "reopen" ? window.prompt("Reopen reason (audited, needs Principal):") : null;
    if (action === "reopen" && !reason) return;
    try { await api(`/api/accounting/v2/periods/${id}/${action}`, { method: "POST", body: JSON.stringify({ reason: reason || undefined }) }); toast3(action === "lock" ? "Period locked — back-dated posting now rejected" : "Period reopened"); reload(); }
    catch (e: any) { toast3(e.message || "Failed"); }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Voucher series" subtitle="Gapless numbering per type and financial year">
          <DataTable rows={data?.series || []} columns={[
            { key: "code", label: "Series" }, { key: "voucher_type", label: "Type", render: (r) => <Chip>{r.voucher_type}</Chip> },
            { key: "prefix", label: "Prefix", render: (r) => <span className="font-mono text-[11.5px]">{r.prefix}-####</span> },
            { key: "fy", label: "FY" }, { key: "next_number", label: "Next no." },
          ]} />
        </Panel>
        <Panel title="Posting rules" subtitle="Versioned data, not code — how every module event becomes a balanced voucher">
          <DataTable rows={data?.rules || []} columns={[
            { key: "event_type", label: "Event", render: (r) => <span className="font-mono text-[11px] font-semibold text-[#4169C9]">{r.event_type}</span> },
            { key: "description", label: "Maps to" },
            { key: "version", label: "v" }, { key: "active", label: "Active", render: (r) => <StatusChip status={r.active ? "Active" : "Off"} /> },
          ]} />
        </Panel>
      </div>
      <Panel title="Periods & close" subtitle="Posting into a locked period is rejected; reopening needs the Principal + a reason">
        <DataTable rows={data?.periods || []} columns={[
          { key: "name", label: "Period" }, { key: "start_date", label: "From" }, { key: "end_date", label: "To" },
          { key: "status", label: "Status", render: (r) => <StatusChip status={r.status === "locked" ? "Locked" : "Open"} /> },
          { key: "locked_by", label: "By", render: (r) => r.locked_by ? `${r.locked_by} · ${r.locked_at?.slice(0, 10)}` : "—" },
          { key: "act", label: "", className: "text-right", render: (r) => r.status !== "locked"
            ? <Button size="sm" variant="outline" icon={CalendarDays} onClick={() => lock(r.id, "lock")}>Lock</Button>
            : <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => lock(r.id, "reopen")}>Reopen</Button> },
        ]} />
      </Panel>
      <Panel title="School letterhead" subtitle="Used on every printed document — logo, name, affiliation and contacts are placed on each page">
        <div className="grid gap-2 text-[12.5px] sm:grid-cols-2">
          {[["School", data?.school?.name], ["Code", data?.school?.code], ["Affiliation", data?.school?.affiliation], ["Address", data?.school?.address], ["Phone", data?.school?.phone], ["Email", data?.school?.email]].map(([k, v]) => (
            <div key={k as string} className="rounded-lg border border-lx-border px-3 py-1.5"><div className="text-[10px] font-bold uppercase text-slate-400">{k}</div><div className="font-semibold text-lx-navy">{(v as any) || "—"}</div></div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

const shortAmt = (n: number) => moneyShort(n);
/* Source modules in plain words (the books store internal keys). */
const SOURCE_LABEL: Record<string, string> = {
  bnr_expenses: "Expenses & payments", bnr_receipts: "Fee counter receipts", legacy: "Earlier entries", bnr_transfer: "Fund transfers",
  bnr_payroll: "Payroll", bnr_refunds: "Fee refunds", bnr_cheques: "Cheques", bnr_opening: "Opening balances", migration: "Data migration",
  manual: "Manual journals", Wallet: "Student wallet", Store: "Store & procurement", Fleet: "Transport fleet", Assets: "Fixed assets",
};
const sourceLabel = (m: string) => SOURCE_LABEL[m] || String(m || "—").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
function AccInsights({ go }: { go: (t: string) => void }) {
  const { data: d, loading, error, reload } = useApi<any>("/api/accounting/v2/insights", []);
  if (loading && !d) return <LoadingSkeleton rows={5} />;
  if (error && !d) return <ErrorState message={error} onRetry={reload} />;
  if (!d) return null;
  const max = Math.max(1, ...d.trend.map((t: any) => Math.max(t.income, t.expense)));
  const tiles: [string, number, string, string][] = [
    ["Cash & bank", d.cash_total, "border-emerald-200 bg-emerald-50/60", "recon"],
    ["Receivables", d.receivables_total, "border-amber-200 bg-amber-50/60", "statements"],
    ["Payables", d.payables_total, "border-red-200 bg-red-50/60", "parties"],
    [`Surplus since ${d.ytd.from.slice(0, 4)}-04`, d.ytd.surplus, d.ytd.surplus >= 0 ? "border-cyan-200 bg-cyan-50/60" : "border-red-200 bg-red-50/60", "statements"],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 items-stretch gap-3 xl:grid-cols-4">
        {tiles.map(([k, v, , t], i) => (
          <button key={k} onClick={() => go(t)} className="h-full text-left">
            <StatCard label={k} value={shortAmt(v)} icon={[Landmark, ArrowDownLeft, ArrowUpRight, Scale][i]}
              tone={["text-emerald-700 bg-emerald-50", "text-amber-700 bg-amber-50", "text-red-700 bg-red-50", v >= 0 ? "text-cyan-700 bg-cyan-50" : "text-red-700 bg-red-50"][i]}
              context={k === "Cash & bank" ? (d.today ? `Today in ${INR(d.today.inflow || 0)} · out ${INR(d.today.outflow || 0)}` : "All cash and bank accounts")
                : k === "Receivables" ? "Owed to the school" : k === "Payables" ? "Owed by the school"
                : `Income ${shortAmt(d.ytd.income)} · Expense ${shortAmt(d.ytd.expense)}`} />
          </button>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Panel title="Income vs expense — 12 months" subtitle="From posted vouchers">
          <div className="flex h-44 items-end gap-2 overflow-x-auto lx-scroll pt-2" role="img" aria-label="Income and expense by month">
            {d.trend.map((t: any) => (
              <div key={t.month} className="flex min-w-[34px] flex-1 flex-col items-center gap-1">
                <div className="flex h-36 w-full items-end justify-center gap-0.5">
                  <div title={`Income ${INR(t.income)}`} className="w-1/2 max-w-[14px] rounded-t bg-emerald-500" style={{ height: `${(Math.max(0, t.income) / max) * 100}%` }} />
                  <div title={`Expense ${INR(t.expense)}`} className="w-1/2 max-w-[14px] rounded-t bg-rose-400" style={{ height: `${(Math.max(0, t.expense) / max) * 100}%` }} />
                </div>
                <span className="text-[10px] text-slate-400">{new Date(t.month + "-01").toLocaleDateString(DLOC(), { month: "short" })}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-4 text-[11px] text-slate-500"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-500" />Income</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-400" />Expense</span></div>
        </Panel>
        <Panel title="Cash & bank balances">
          <ul className="space-y-1.5 text-[12.5px]">{d.cash.map((a: any) => <li key={a.code} className="flex justify-between gap-2"><span className="text-lx-navy">{a.name} <span className="text-slate-400">{a.code}</span></span><b className="tabular-nums">{INR(a.balance)}</b></li>)}</ul>
          <div className="mt-3 border-t border-lx-border pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Owed to the school</div>
          <ul className="mt-1 space-y-1 text-[12.5px]">{d.receivables.map((a: any) => <li key={a.code} className="flex justify-between gap-2"><span className="text-lx-navy">{a.name}</span><b className="tabular-nums">{INR(a.balance)}</b></li>)}</ul>
          {d.payables.length > 0 && <><div className="mt-3 border-t border-lx-border pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Owed by the school</div>
            <ul className="mt-1 space-y-1 text-[12.5px]">{d.payables.slice(0, 6).map((a: any) => <li key={a.code} className="flex justify-between gap-2"><span className="text-lx-navy">{a.name}</span><b className="tabular-nums">{INR(a.balance)}</b></li>)}</ul></>}
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        {[["Top income heads (this FY)", d.income_heads, "bg-emerald-500"], ["Top expense heads (this FY)", d.expense_heads, "bg-rose-400"]].map(([title, rows, bar]: any) => {
          const m = Math.max(1, ...rows.map((r: any) => r.amount));
          return (
            <Panel key={title} title={title}>
              <ul className="space-y-2">{rows.map((r: any) => (
                <li key={r.code} className="text-[12px]"><div className="flex justify-between"><span className="text-lx-navy">{r.name}</span><b className="tabular-nums">{shortAmt(r.amount)}</b></div>
                  <div className="mt-0.5 h-1.5 rounded-full bg-slate-100"><div className={`h-1.5 rounded-full ${bar}`} style={{ width: `${(r.amount / m) * 100}%` }} /></div></li>))}</ul>
              {!rows.length && <p className="text-[12px] text-slate-400">Nothing posted this year yet.</p>}
            </Panel>
          );
        })}
        <Panel title="Posted by module" subtitle="Every module writes to these books">
          <ul className="space-y-1.5 text-[12px]">{d.modules.map((m: any) => <li key={m.module} className="flex justify-between gap-2"><span className="text-lx-navy">{sourceLabel(m.module)}</span><span className="tabular-nums text-slate-500">{m.vouchers} · <b className="text-lx-navy">{shortAmt(m.amount)}</b></span></li>)}</ul>
        </Panel>
      </div>
      <Panel title="Latest vouchers" actions={<Button size="sm" variant="ghost" onClick={() => go("vouchers")}>All vouchers →</Button>}>
        <ul className="divide-y divide-lx-border text-[12.5px]">{d.recent.map((v: any) => (
          <li key={v.id} className="flex flex-wrap items-center gap-2 py-1.5"><b className="w-36 text-lx-navy">{v.voucher_no}</b><span className="w-20 text-slate-500">{v.date}</span><span className="rounded bg-slate-100 px-1.5 text-[10.5px] font-semibold text-slate-600">{v.kind}</span><span className="min-w-0 flex-1 truncate text-slate-600">{v.narration}</span><span className="text-[11px] text-slate-400">{sourceLabel(v.source_module)}</span><b className="tabular-nums">{INR(v.amount)}</b></li>))}</ul>
      </Panel>
    </div>
  );
}

function AccDashboardV2({ go }: { go: (t: string) => void }) {
  const { data, loading } = useApi<any>("/api/accounting/v2/overview", []);
  const k = data?.kpis;
  return (
    <div className="space-y-4">
      <AccInsights go={go} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Posted vouchers" value={k?.postedVouchers ?? "—"} sub={<Money v={k?.postedAmount} />} icon={<BookOpen className="h-5 w-5" />} />
        <KpiCard label="Books" value={k?.balanced ? "Balanced" : "Out of balance"} tone={k?.balanced ? "green" : "red"} icon={<Scale className="h-5 w-5" />} sub={<span className="text-[11px]">Dr {INR(k?.totalDebit)} = Cr {INR(k?.totalCredit)}</span>} />
        <KpiCard label="Posting exceptions" value={k?.exceptions ?? 0} tone={k?.exceptions ? "orange" : "green"} icon={<AlertTriangle className="h-5 w-5" />} />
        <KpiCard label="Parties" value={k?.parties ?? "—"} icon={<Users className="h-5 w-5" />} sub={<span className="text-[11px]">{k?.unmatchedBankLines} unmatched bank lines</span>} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Current period" subtitle="Period lock protects the books from back-dating">
          {k?.currentPeriod ? <div className="flex items-center gap-3 rounded-xl border border-lx-border bg-[#F8FAFE] px-4 py-3">
            <CalendarDays className="h-5 w-5 text-[#3048B8]" />
            <div><div className="text-[13px] font-bold text-lx-navy">{k.currentPeriod.name}</div><div className="text-[11.5px] text-slate-400">Status: {k.currentPeriod.status}</div></div>
          </div> : <p className="text-[12px] text-slate-400">No period configured.</p>}
        </Panel>
        <Panel title="Every number drills to the ledger" subtitle="Vouchers → ledger → trial balance all read one set of books">
          <ul className="space-y-1.5 text-[12.5px] text-lx-ink">
            {["Preview + Print on every row of every tab", "Vouchers for any party — parent, student, teacher, staff, driver, vendor, walk-in", "Module events post automatically (Fee, Payout, Scholarship, Bank)", "Posted vouchers are immutable — corrections are linked reversals"].map((x) => (
              <li key={x} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lx-positive" />{x}</li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

/* ============================ Accounting Management (v2 area) ============================ */
export function AccountingAreaV2({ initialTab }: { initialTab?: string } = {}) {
  const [tab, setTab] = React.useState(initialTab || "dashboard");
  // Inside a Finance section each accounting area is a section tab, so only that area's own tabs show here.
  const embedded = React.useContext(EmbeddedContext);
  // Feature flag accounting_v2 (master prompt): off = the three Volume 2 tabs
  // (Statements, Cheques & Cash, Period & Close) disappear and their API 404s —
  // the ten pre-Volume 2 tabs are untouched (V15 flags-off zero regression).
  const { flags } = useSuiteFlags();
  const v2On = flags == null || flags["accounting_v2"] !== false;
  const tabs = [
    { key: "dashboard", label: "Dashboard" }, { key: "vouchers", label: "Vouchers" }, { key: "daybook", label: "Day Book" },
    { key: "trial", label: "Trial Balance" },
    ...(v2On ? [{ key: "statements", label: "Statements" }] : []),
    { key: "coa", label: "Chart of Accounts" },
    { key: "recon", label: "Bank Reconciliation" },
    ...(v2On ? [{ key: "cheques", label: "Cheques & Cash" }] : []),
    { key: "sch", label: "Scholarships" },
    ...(v2On ? [{ key: "close", label: "Period & Close" }] : []),
    { key: "parties", label: "Parties" },
    ...(v2On ? [{ key: "tax", label: "Tax Registers" }, { key: "recurring", label: "Recurring" }, { key: "migration", label: "Migration" }] : []),
    { key: "exc", label: "Exceptions" }, { key: "set", label: "Settings" },
    ...(v2On ? [{ key: "docs", label: "Documentation" }] : []),
  ];
  const activeTab = tabs.some(t => t.key === tab) ? tab : "dashboard";
  const groups: [string, string[]][] = [
    ["Overview", ["dashboard"]], ["Books", ["vouchers", "daybook", "recurring"]], ["Reports", ["trial", "statements", "tax"]],
    ["Bank & cash", ["recon", "cheques"]], ["Masters", ["coa", "parties", "sch"]], ["Close & control", ["close", "exc", "migration", "set", "docs"]],
  ];
  const groupOf = (t: string) => groups.find(g => g[1].includes(t))?.[0] || "Overview";
  const activeGroup = groupOf(activeTab);
  const groupTabs = tabs.filter(t => (groups.find(g => g[0] === activeGroup)?.[1] || []).includes(t.key));
  return (
    <div className="space-y-4">
      <Hero title="Accounting Management" icon={BookOpen} subtitle="One connected ledger — fee, payroll, payouts and every module post here. Vouchers, statements, bank reconciliation and period close."
        action={embedded ? undefined : <div className="flex gap-2"><Button size="sm" variant="outline" icon={Scale} onClick={() => setTab("trial")}>Trial balance</Button><Button size="sm" icon={Plus} onClick={() => setTab("vouchers")}>Vouchers</Button></div>} />
      {!embedded && <div className="flex flex-wrap gap-1 rounded-2xl border border-[#E2E6EF] bg-white p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" role="tablist" aria-label="Accounting sections">
        {groups.filter(g => g[1].some(k => tabs.some(t => t.key === k))).map(([g, keys]) => (
          <button key={g} role="tab" aria-selected={activeGroup === g} onClick={() => setTab(keys.find(k => tabs.some(t => t.key === k)) || "dashboard")}
            className={`rounded-xl px-4 py-2 text-[13px] font-semibold transition-colors ${activeGroup === g ? "bg-lx-primary text-white shadow-[0_2px_6px_rgba(38,63,168,0.28)]" : "text-[#475569] hover:bg-[#F1F4FA] hover:text-lx-navy"}`}>{g}</button>
        ))}
      </div>}
      {groupTabs.length > 1 && <TabBar active={activeTab} onChange={setTab} tabs={groupTabs} />}
      {activeTab === "dashboard" && <AccDashboardV2 go={setTab} />}
      {activeTab === "vouchers" && <VouchersTab />}
      {activeTab === "daybook" && <DayBookTab />}
      {activeTab === "trial" && <TrialBalanceTab />}
      {activeTab === "statements" && v2On && <StatementsTab />}
      {activeTab === "coa" && <CoATab />}
      {activeTab === "recon" && <BankReconTab />}
      {activeTab === "cheques" && v2On && <ChequesTab />}
      {activeTab === "sch" && <ScholarshipsTab />}
      {activeTab === "close" && v2On && <CloseTab />}
      {activeTab === "tax" && v2On && <TaxRegistersTab />}
      {activeTab === "recurring" && v2On && <RecurringTab />}
      {activeTab === "migration" && v2On && <MigrationTab />}
      {activeTab === "docs" && v2On && <DocsTab module="accounting" />}
      {activeTab === "parties" && <PartiesTab />}
      {activeTab === "exc" && <ExceptionsTab />}
      {activeTab === "set" && <SettingsTab />}
    </div>
  );
}

/* ============================ §6/§9 additions: Tax Registers, Recurring,
   Migration, Documentation — gated on accounting_v2 (V15) ============================ */
const dmy2 = (iso: any) => { const d = String(iso || ""); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : (d ? d.slice(0, 10) : "—"); };

/* GST input / output / TDS registers — read from the same ledger and bills as every
   module report; statutory treatment stays a CA decision (§9 [VERIFY]). */
function TaxRegistersTab() {
  const [kind, setKind] = React.useState("gst-input");
  const { data, loading, error } = useApi<any>(`/api/accounting/v2/tax-register?type=${kind}`, [kind]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#D8E0EF] bg-white p-3">
        <Select value={kind} onChange={setKind} className="w-56" options={[
          { value: "gst-input", label: "GST Input Register" },
          { value: "gst-output", label: "GST Output Register" },
          { value: "tds", label: "TDS Register" }]} />
        {data?.summary ? (
          <div className="flex flex-wrap items-center gap-3 text-[12px]">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1">Input <b className="tabular-nums">{INR(data.summary.gst_input)}</b></span>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1">Output <b className="tabular-nums">{INR(data.summary.gst_output)}</b></span>
            <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-amber-800">Net payable <b className="tabular-nums">{INR(data.summary.net_payable)}</b></span>
          </div>
        ) : null}
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" icon={Printer} onClick={() => printFromUrl(`/api/accounting/v2/tax-register/print?type=${kind}`, `${data?.title || "Tax Register"} — Print`)}>Print / PDF</Button>
        </div>
      </div>
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} /> : data ? (
        <>
          <Panel title={data.title} subtitle={data.subtitle}>
            {(data.rows || []).length === 0 ? (
              <EmptyState title="No entries" description={data.note} />
            ) : (
              <DataTable rows={data.rows} columns={[
                ...(data.columns || []).map((c: string, i: number) => ({
                  key: String(i), label: c, className: i > 0 ? "text-right" : "",
                  render: (r: any[]) => <span className={i > 0 ? "tabular-nums" : ""}>{String(r[i] ?? "—")}</span>,
                })),
              ]} />
            )}
          </Panel>
          <p className="text-[11.5px] text-slate-400">{data.note}</p>
        </>
      ) : null}
    </div>
  );
}

/* §9 Recurring vouchers — schedules with run / pause; ≤ ₹5,000 posts immediately,
   above the band auto-drafts to the approvals inbox. */
function RecurringTab() {
  const [nonce, setNonce] = React.useState(0);
  const { data, loading, error } = useApi<any>(`/api/accounting/v2/recurring?nonce=${nonce}`, [nonce]);
  const [open, setOpen] = React.useState(false);
  const [accounts, setAccounts] = React.useState<any[]>([]);
  const [f, setF] = React.useState({ name: "", amount: "", debit_account_id: "", credit_account_id: "", next_due: new Date().toISOString().slice(0, 10), narration: "" });
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { api<any>("/api/accounting/v2/accounts?limit=100").then((r) => setAccounts(r.rows || r.accounts || [])).catch(() => { }); }, []);
  const rows = data?.rows || [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#D8E0EF] bg-white p-3">
        <p className="text-[12px] text-slate-500">{data?.policy_note || `Runs up to ${CUR()}5,000.00 post immediately; above that the run auto-drafts an approval.`}</p>
        <div className="ml-auto"><Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Schedule</Button></div>
      </div>
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} /> : rows.length === 0 ? <EmptyState title="No recurring schedules" description="Add rent, electricity, internet and subscriptions once — they draft themselves every cycle." /> : (
        <div className="space-y-2">
          {rows.map((rc: any) => (
            <div key={rc.id} className="rounded-xl border border-[#D8E0EF] bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[13px] text-lx-navy">{rc.name}</b>
                <Chip>{rc.schedule}</Chip>
                <StatusChip status={rc.status === "active" ? "Active" : "Paused"} />
                <span className="text-[12px] text-slate-500">{rc.dr_code} {rc.dr_name} → {rc.cr_code} {rc.cr_name}</span>
                <b className="ml-auto tabular-nums text-lx-navy">{INR(rc.amount)}</b>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" icon={Play} onClick={async () => {
                    try {
                      const r = await api(`/api/accounting/v2/recurring/${rc.id}/run`, { method: "POST", body: "{}" });
                      toast3(r.posted ? `Voucher ${r.voucher_no} posted` : `Drafted for approval — decide it from the Control Tower inbox`);
                      setNonce(n => n + 1);
                    } catch (e: any) { toast3(e.message || "Could not run"); }
                  }}>Run cycle</Button>
                  <Button size="sm" variant="ghost" onClick={async () => {
                    try { const r = await api(`/api/accounting/v2/recurring/${rc.id}/pause`, { method: "POST", body: "{}" }); toast3(`Schedule ${r.status}`); setNonce(n => n + 1); }
                    catch (e: any) { toast3(e.message || "Could not update"); }
                  }}>{rc.status === "active" ? "Pause" : "Resume"}</Button>
                </div>
              </div>
              <div className="mt-1 flex flex-wrap gap-4 text-[11.5px] text-slate-400">
                <span>Next due {dmy2(rc.next_due)}</span>
                {rc.last_run ? <span>Last run {dmy2(rc.last_run)} {rc.last_voucher_no ? `· ${rc.last_voucher_no}` : ""}</span> : <span>Never run</span>}
                <span>{rc.narration}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New recurring schedule" eyebrow="§9 Recurring vouchers">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Electricity — BESCOM monthly" /></Field>
          <Field label={`Amount (${CUR()})`} required hint={`≤ ${CUR()}5,000 posts immediately; above auto-drafts for approval`}><input className={inputCls} inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="e.g. 68000" /></Field>
          <Field label="Debit account" required>
            <Select value={f.debit_account_id} onChange={(v) => setF({ ...f, debit_account_id: v })} placeholder="Expense account"
              options={accounts.map((a: any) => ({ value: String(a.id), label: `${a.code} · ${a.name}` }))} />
          </Field>
          <Field label="Credit account" required>
            <Select value={f.credit_account_id} onChange={(v) => setF({ ...f, credit_account_id: v })} placeholder="Bank / cash"
              options={accounts.map((a: any) => ({ value: String(a.id), label: `${a.code} · ${a.name}` }))} />
          </Field>
          <Field label="Next due"><input type="date" className={inputCls} value={f.next_due} onChange={(e) => setF({ ...f, next_due: e.target.value })} /></Field>
          <Field label="Narration"><input className={inputCls} value={f.narration} onChange={(e) => setF({ ...f, narration: e.target.value })} placeholder="Printed on every voucher of this schedule" /></Field>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button icon={Plus} disabled={busy || !f.name || !f.amount || !f.debit_account_id || !f.credit_account_id} onClick={async () => {
            setBusy(true);
            try {
              await api("/api/accounting/v2/recurring", { method: "POST", body: JSON.stringify({ name: f.name, amount: Number(f.amount), debit_account_id: Number(f.debit_account_id), credit_account_id: Number(f.credit_account_id), next_due: f.next_due, narration: f.narration || undefined }) });
              toast3("Schedule saved — run a cycle any time, or let the calendar remind you");
              setOpen(false); setNonce(n => n + 1);
              setF({ ...f, name: "", amount: "", narration: "" });
            } catch (e: any) { toast3(e.message || "Could not save"); }
            finally { setBusy(false); }
          }}>Save schedule</Button>
        </div>
      </Modal>
    </div>
  );
}

/* §9 Migration wizard — paste the Tally-style CSV, dry-run with a validation report,
   commit posts one Opening Balance voucher, rollback reverses and deactivates. */
function MigrationTab() {
  const [csv, setCsv] = React.useState("code,name,type,parent_code,opening_debit,opening_credit\n2150,Professional Fees Payable,Liability,2000,0,25000\n5450,Examination Fees,Expense,5000,25000,0");
  const [report, setReport] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [rollbackNo, setRollbackNo] = React.useState("");
  const run = async (action: "dry-run" | "commit" | "rollback", body?: any) => {
    setBusy(true);
    try {
      const r = await api(`/api/accounting/v2/migration/${action}`, { method: "POST", body: JSON.stringify(body || { csv }) });
      setReport({ action, ...r });
      toast3(action === "dry-run" ? "Dry run complete — review the report" : action === "commit" ? `Committed — opening voucher ${r.voucher_no || ""}` : `Rolled back — reversing voucher ${r.reversing_voucher || ""}`);
    } catch (e: any) { toast3(e.message || "Migration step failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="1 · Paste the opening balances CSV" subtitle="Columns: code, name, type, parent_code, opening_debit, opening_credit">
          <textarea className="h-56 w-full rounded-lg border border-lx-border bg-white p-3 font-mono text-[11.5px] text-lx-navy" value={csv} onChange={(e) => setCsv(e.target.value)} aria-label="Opening balances CSV" />
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => window.open("/api/accounting/v2/migration/template", "_blank")}>Download template</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run("dry-run")}>Dry run</Button>
            <Button size="sm" icon={Database} disabled={busy} onClick={() => run("commit")}>Commit</Button>
          </div>
        </Panel>
        <Panel title="2 · Validation report" subtitle="Dry run writes nothing — fix every error before committing">
          {report ? (
            <div className="space-y-2">
              {report.action === "rollback" ? (
                <Banner tone="amber"><b>Rollback complete.</b> Voucher {report.original} reversed by {report.reversing_voucher}. Imported accounts are deactivated, never deleted.</Banner>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    {[["Rows read", report.rows_read], ["Rows valid", report.rows_valid], ["Balanced", report.totals?.balanced ? "Yes" : "No"]].map(([k2, v]) => (
                      <div key={k2 as string} className="rounded-lg border border-lx-border px-3 py-2 text-center">
                        <div className="text-[10px] font-bold uppercase text-slate-400">{k2}</div>
                        <div className="text-[13px] font-bold text-lx-navy">{String(v)}</div>
                      </div>
                    ))}
                  </div>
                  {(report.errors || []).length ? (
                    <Panel title={`${report.errors.length} error(s)`}>
                      <ul className="space-y-1">{report.errors.map((e: string, i: number) => <li key={i} className="text-[12px] font-medium text-red-600">• {e}</li>)}</ul>
                    </Panel>
                  ) : <Banner tone="green"><b>No errors — ready to commit.</b> Dr {INR(report.totals?.debit)} = Cr {INR(report.totals?.credit)}.</Banner>}
                  {(report.warnings || []).length ? (
                    <ul className="space-y-0.5">{report.warnings.map((w: string, i: number) => <li key={i} className="text-[11.5px] text-amber-600">⚠ {w}</li>)}</ul>
                  ) : null}
                  {report.action === "commit" ? (
                    <Banner tone="green"><b>Committed — voucher {report.voucher_no}.</b> {report.accounts_created} accounts imported with provenance in the description. {report.rollback_hint}</Banner>
                  ) : null}
                </>
              )}
            </div>
          ) : <EmptyState title="No report yet" description="Run a dry run — the wizard validates codes, parents, duplicates and Dr = Cr before anything is written." />}
          <div className="mt-3 flex items-end gap-2 border-t border-lx-border pt-3">
            <Field label="Rollback a migration voucher">
              <input className={inputCls} value={rollbackNo} onChange={(e) => setRollbackNo(e.target.value)} placeholder="e.g. JV-2026-0123" />
            </Field>
            <Button size="sm" variant="outline" disabled={!rollbackNo || busy} onClick={() => run("rollback", { voucher_no: rollbackNo })}>Rollback</Button>
          </div>
        </Panel>
      </div>
      <p className="text-[11.5px] text-slate-400">The wizard is additive: commit creates the accounts and one balanced Opening Balance voucher (§7B step 10); rollback reverses the voucher and deactivates the imported accounts — nothing is ever deleted (R1/K3).</p>
    </div>
  );
}
