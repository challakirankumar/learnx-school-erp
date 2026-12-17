"use client";
import { CUR, DLOC } from "@/lib/school/locale";
// BNR Fee Management / Receipts / Finance UI (BNR handoff Edition 1.0 — FEE, RCP, FIN, REP).
// Collect desk (FEE-02/03/06) with server-verified preview → confirm, 2-up A4 receipt
// print (RCP-02/03/05), receipts register with versioned revise / cancel-with-reason /
// history (RCP-01/04), fee assignment dry-run → commit (FEE-01), fee heads & discounts
// masters (FEE-04/05), bank & cash with ledgers / contra transfers / day sheet close
// (FIN-01..03, REP-04..06) and expenses & vendor payments with revision trail
// (FIN-04..09). Every money movement shown here is posted through the shared engine —
// balances are read from the API, never typed or hardcoded.
import * as React from "react";
import { Search, Plus, Printer, Eye, Pencil, XCircle, History, Landmark, Wallet, ArrowLeftRight, Sparkles, Lock, LockOpen, CheckCircle2, ChevronLeft, ChevronRight, FileDown, Banknote, ReceiptIndianRupee, Users, Trash2, BookOpen, Send } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { cn } from "@/lib/utils";
import { api, INR } from "@/lib/school/api";
import { printFromUrl, downloadFromUrl } from "@/lib/school/print";
import {
  Panel, DataTable, Pager, StatusChip, Button, Select, SearchInput, Modal, Field,
  inputCls, EmptyState, LoadingSkeleton, ErrorState, useApi, Banner, KpiCard, Hero,
} from "./shared";
import { PreviewDocButton } from "./finance/doc-centre";
import {
  DocPage, DocLetterhead, DocPreview, printActiveDocs, amountInWords, SCHOOL_LETTERHEAD,
} from "./doc-preview";
import { EcaCollectModal } from "./eca"; // Task 65: the ECA desk button must survive the BNR desk
import { MoneyText } from "./shell/bnr-shell-upgrades"; // B04 (v3): privacy mode on desk totals

/* ============================ types (live API contract) ============================ */

export interface BnrHolder {
  type: string; id: number; name: string; code: string; class: string;
  guardian?: string | null; phone?: string | null; status?: string | null;
}
interface BnrHeadBalance {
  fee_head_id: number; head: string; code: string; assigned: number; discount: number;
  paid: number; balance: number; overdue: number; due_date: string | null; assignment_ids: number[];
}
export interface BnrReceiptLine { fee_head_id: number; head?: string | null; amount: number }
export interface BnrReceiptPayment {
  mode: string; amount: number; bank_account_id?: number | null; utr?: string | null;
  cheque_no?: string | null; cheque_bank?: string | null; cheque_date?: string | null;
  online_ref?: string | null; voucher_no?: string | null;
}
export interface BnrReceiptDetail {
  id: number; receipt_no: string; revision: number; receipt_date: string; total: number;
  discount_amount: number; remarks?: string | null; status: string; collected_by_name?: string | null;
  printed_count?: number; verify_token?: string;
  holder_type?: string; holder_id?: number;
  holder?: BnrHolder | null;
  lines: BnrReceiptLine[]; payments: BnrReceiptPayment[];
  revisions?: { revision: number; reason: string; user_name: string; at: string; snapshot_json?: string }[];
}
export interface BnrReceiptPrintData {
  receipt: BnrReceiptDetail;
  copies?: string[];
  duplicate?: boolean;
  amount_in_words?: string;
  school?: { name?: string; affiliation?: string; address?: string; phone?: string; email?: string; principal?: string } | null;
  academic_year?: string;
  verify_url?: string;
}
interface BnrReceiptRow {
  id: number; receipt_no: string; revision: number; receipt_date: string; total: number;
  status: string; modes?: string | null; utrs?: string | null; collected_by_name?: string | null;
  holder?: BnrHolder | null; lines?: BnrReceiptLine[]; cheques_pending?: number; sent_at?: string | null;
}
interface PayRow {
  mode: string; amount: string; utr: string; bank_account_id: string;
  cheque_no: string; cheque_bank: string; cheque_date: string; online_ref: string;
}
interface BnrBankAccount { id: number; bank_name: string; account_no_masked: string; code?: string }
interface BnrRecentHolder { type: string; id: number; name: string; code: string; klass: string; pending: number }

const PAY_MODES = ["Cash", "UPI", "Cheque", "Online Transfer"];
const FEE_HEAD_TYPES = ["Recurring", "One-time", "Application", "Service"];
const RECENT_KEY = "bnr_desk_recent";

/* ============================ small helpers ============================ */

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
const cap = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "—");
const shortDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(DLOC(), { day: "numeric", month: "short" });
};
const initialsOf = (name?: string | null) => (name || "?").split(/\s+/).map(x => x[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
function loadRecent(): BnrRecentHolder[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.slice(0, 5) : [];
  } catch { return []; }
}
function saveRecentList(list: BnrRecentHolder[]) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5))); } catch { /* private mode */ }
}
/** Client-side CSV export (same pattern as the accounting views). */
function exportCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const emptyPayRow = (mode = "Cash"): PayRow =>
  ({ mode, amount: "", utr: "", bank_account_id: "", cheque_no: "", cheque_bank: "", cheque_date: "", online_ref: "" });
function payRowToApi(p: PayRow) {
  const bankId = p.bank_account_id ? Number(p.bank_account_id) : undefined;
  return {
    mode: p.mode,
    amount: Number(p.amount || 0),
    ...(p.mode === "UPI" ? { utr: p.utr.trim(), bank_account_id: bankId } : {}),
    ...(p.mode === "Cheque" ? { cheque_no: p.cheque_no.trim(), cheque_bank: p.cheque_bank.trim(), cheque_date: p.cheque_date } : {}),
    ...(p.mode === "Online Transfer" ? { online_ref: p.online_ref.trim(), bank_account_id: bankId } : {}),
  };
}
function receiptModeLine(payments: BnrReceiptPayment[]): string {
  if (!payments?.length) return "—";
  const parts = payments.map(p => `${p.mode} ${INR(p.amount)}`);
  const refs = payments.map(p =>
    p.utr ? `UTR: ${p.utr}`
      : p.cheque_no ? `Cheque: ${p.cheque_no}${p.cheque_bank ? ` · ${p.cheque_bank}` : ""}`
        : p.online_ref ? `Ref: ${p.online_ref}` : null).filter(Boolean);
  return parts.join(" + ") + (refs.length ? ` · ${refs.join(" · ")}` : "");
}
const money = (n: unknown) => INR(typeof n === "number" ? n : Number(n || 0));

/* ============================ payment split editor (desk + revise) ============================ */

function PaymentRowsEditor({ rows, setRows, modes, bankAccounts }:
  { rows: PayRow[]; setRows: React.Dispatch<React.SetStateAction<PayRow[]>>; modes: string[]; bankAccounts: BnrBankAccount[] }) {
  const upd = (i: number, patch: Partial<PayRow>) => setRows(prev => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const bankOpts = bankAccounts.map(b => ({ value: String(b.id), label: `${b.bank_name} ${b.account_no_masked}` }));
  return (
    <div className="space-y-2">
      {rows.map((p, i) => (
        <div key={i} className="space-y-2 rounded-xl border border-lx-border bg-lx-soft/40 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={p.mode} onChange={v => upd(i, { mode: v })} options={modes.map(m => ({ value: m, label: m }))} className="w-[140px]" />
            <input type="number" min={0} step="0.01" value={p.amount} onChange={e => upd(i, { amount: e.target.value })}
              placeholder="Amount" aria-label={`Payment part ${i + 1} amount`} className={cn(inputCls, "w-28")} />
            <span className="ml-auto font-mono text-[10.5px] text-slate-400">#{i + 1}</span>
            {rows.length > 1 && (
              <Button variant="ghost" size="sm" icon={Trash2} aria-label={`Remove payment part ${i + 1}`}
                onClick={() => setRows(prev => prev.filter((_, j) => j !== i))}>Remove</Button>
            )}
          </div>
          {p.mode === "UPI" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="UTR (12 digits)" required hint="Unique per UPI payment (RCP-04)"
                error={p.utr && !/^\d{12}$/.test(p.utr) ? "Exactly 12 digits required" : undefined}>
                <input className={inputCls} value={p.utr} onChange={e => upd(i, { utr: e.target.value })} placeholder="e.g. 412345678901" inputMode="numeric" />
              </Field>
              <Field label="Settlement bank account" required>
                <Select value={p.bank_account_id} onChange={v => upd(i, { bank_account_id: v })} placeholder="Select account…" options={bankOpts} className="w-full" />
              </Field>
            </div>
          )}
          {p.mode === "Cheque" && (
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Cheque number (6 digits)" required error={p.cheque_no && !/^\d{6}$/.test(p.cheque_no) ? "Exactly 6 digits required" : undefined}>
                <input className={inputCls} value={p.cheque_no} onChange={e => upd(i, { cheque_no: e.target.value })} placeholder="e.g. 445122" inputMode="numeric" />
              </Field>
              <Field label="Bank name" required>
                <input className={inputCls} value={p.cheque_bank} onChange={e => upd(i, { cheque_bank: e.target.value })} placeholder="e.g. HDFC Bank" />
              </Field>
              <Field label="Cheque date" required>
                <input type="date" className={inputCls} value={p.cheque_date} onChange={e => upd(i, { cheque_date: e.target.value })} />
              </Field>
            </div>
          )}
          {p.mode === "Online Transfer" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Reference number" required hint="NEFT/RTGS/IMPS reference (FIN-06)">
                <input className={inputCls} value={p.online_ref} onChange={e => upd(i, { online_ref: e.target.value })} placeholder="e.g. NEFT-88771" />
              </Field>
              <Field label="Bank account" required>
                <Select value={p.bank_account_id} onChange={v => upd(i, { bank_account_id: v })} placeholder="Select account…" options={bankOpts} className="w-full" />
              </Field>
            </div>
          )}
        </div>
      ))}
      <Button variant="soft" size="sm" icon={Plus} onClick={() => setRows(prev => [...prev, emptyPayRow(modes[0])])}>+ Add payment part</Button>
    </div>
  );
}

/* ============================ 2-up receipt document (RCP-03, RCP-05) ============================ */

function ReceiptQr({ url, preview }: { url?: string; preview?: boolean }) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => { setFailed(false); }, [url]);
  if (preview || !url) {
    return (
      <div className="flex h-[62px] w-[62px] shrink-0 flex-col items-center justify-center rounded-md border border-dashed border-[#93A3C4] bg-[#F8FAFD] px-1 text-center text-[8px] font-medium leading-tight text-[#5B6B8C]" aria-hidden={preview}>
        {preview ? "QR on print" : "Scan to verify"}
      </div>
    );
  }
  if (failed) {
    return (
      <div className="flex h-[62px] w-[62px] shrink-0 flex-col items-center justify-center rounded-md border border-[#DCE4F2] bg-[#F8FAFD] px-1 text-center text-[7.5px] font-medium leading-tight text-[#5B6B8C]">
        Verify code
        <span className="font-mono text-[7px] text-[#172B55]">{url.split("/").pop()}</span>
      </div>
    );
  }
  return (
    <img src={`/api/finance/v2/qr?text=${encodeURIComponent(url)}`} alt="Receipt verification QR code"
      className="h-[62px] w-[62px] shrink-0 rounded-md border border-[#DCE4F2]" onError={() => setFailed(true)} />
  );
}

function ReceiptBlock({ copy, data, preview }: { copy: string; data: BnrReceiptPrintData; preview: boolean }) {
  const rc = data.receipt;
  const discount = rc.discount_amount || 0;
  const words = data.amount_in_words || amountInWords(rc.total);
  const holder = rc.holder || { name: "—", code: "—", class: "" } as BnrHolder;
  const cancelled = rc.status === "cancelled";
  return (
    <section className="relative flex h-[532px] flex-col overflow-hidden" aria-label={copy}>
      {(data.duplicate || cancelled) && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center" aria-hidden>
          <span className={cn("rotate-[-18deg] rounded-lg border-4 px-5 py-1 text-[24px] font-black tracking-[0.28em]",
            cancelled ? "border-red-600/60 text-red-600/50" : "border-red-500/60 text-red-500/50")}>
            {cancelled ? "CANCELLED" : "DUPLICATE"}
          </span>
        </div>
      )}
      <DocLetterhead compact docTitle={copy} />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[9.5px] text-[#5B6B8C]">
        <div>
          Receipt No.{" "}
          <b className={cn("font-mono text-[11px] text-[#172B55]", preview && "font-sans text-[9.5px]")}>
            {preview ? "— (allocated on confirm)" : rc.receipt_no}
          </b>
          {!preview && rc.revision > 1 && (
            <span className="ml-1 rounded border border-amber-300 bg-amber-50 px-1 text-[8.5px] font-bold text-amber-700">R{rc.revision}</span>
          )}
        </div>
        <div>Date: <b className="text-[#172B55]">{rc.receipt_date}</b></div>
        <div>A.Y.: <b className="text-[#172B55]">{data.academic_year || "—"}</b></div>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 rounded-md border border-[#DCE4F2] bg-[#F8FAFD] px-2.5 py-1.5">
        <div className="min-w-0 text-[11px]">
          <span className="font-bold text-[#172B55]">{holder.name}</span>
          <span className="ml-2 text-[10px] text-[#5B6B8C]">{holder.code}{holder.class ? ` · ${holder.class}` : ""}</span>
        </div>
        <div className="text-[9.5px] text-[#5B6B8C]">Guardian: {holder.guardian || "—"}</div>
      </div>
      <table className="mt-1.5 w-full border-collapse text-[10px]">
        <thead>
          <tr className="bg-[#F1F4F9] text-[8.5px] uppercase tracking-wide text-slate-600">
            <th className="border border-slate-200 px-2 py-[3px] text-left">Fee head</th>
            <th className="border border-slate-200 px-2 py-[3px] text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {(rc.lines || []).map((l, i) => (
            <tr key={i} className="odd:bg-white even:bg-slate-50/60">
              <td className="border border-slate-200 px-2 py-[2.5px] text-[#172B55]">{l.head || `Head #${l.fee_head_id}`}</td>
              <td className="border border-slate-200 px-2 py-[2.5px] text-right tabular-nums text-[#172B55]">{INR(l.amount)}</td>
            </tr>
          ))}
          {discount > 0 && (
            <tr>
              <td className="border border-slate-200 px-2 py-[2.5px] text-slate-500">Less: discount</td>
              <td className="border border-slate-200 px-2 py-[2.5px] text-right tabular-nums text-slate-500">− {INR(discount)}</td>
            </tr>
          )}
          <tr className="bg-[#F1F4F9] font-bold text-[#172B55]">
            <td className="border border-slate-200 px-2 py-[3px]">Total received</td>
            <td className="border border-slate-200 px-2 py-[3px] text-right tabular-nums">{INR(rc.total)}</td>
          </tr>
        </tbody>
      </table>
      <div className="mt-1.5 flex flex-1 items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="border-l-[3px] border-[#3048B8] bg-[#F8FAFE] px-2 py-1 text-[9px] italic leading-snug text-[#172B55]">{words}</div>
          <div className="text-[9.5px] font-medium text-[#172B55]">Mode: {receiptModeLine(rc.payments || [])}</div>
          {rc.remarks ? <div className="text-[9px] text-[#5B6B8C]">Remarks: {rc.remarks}</div> : null}
          <div className="text-[9px] text-[#5B6B8C]">Collected by: {rc.collected_by_name || "—"}</div>
          <div className="text-[8px] leading-tight text-[#5B6B8C]">
            Computer-generated receipt of {data.school?.name || SCHOOL_LETTERHEAD.name} — scan the QR or verify at {data.verify_url || "the school office"}.
          </div>
        </div>
        <ReceiptQr url={typeof window !== "undefined" && data.verify_url ? window.location.origin + data.verify_url : undefined} preview={preview} />
      </div>
    </section>
  );
}

/** One A4 sheet, two stacked receipt copies separated by a dashed cut line with a ✂ marker. */
export function Receipt2Up({ data, preview = false }: { data: BnrReceiptPrintData; preview?: boolean }) {
  const copies = data.copies?.length ? data.copies : ["STUDENT COPY", "UPI / OFFICE COPY"];
  return (
    <DocPage pad={false}>
      <div className="px-9 py-6">
        <ReceiptBlock copy={copies[0]} data={data} preview={preview} />
        <div className="relative my-1 border-t-2 border-dashed border-[#93A3C4]" aria-hidden>
          <span className="absolute -top-[9px] left-6 bg-white px-1 text-[13px] leading-none text-[#5B6B8C] select-none">✂</span>
        </div>
        <ReceiptBlock copy={copies[1] || copies[0]} data={data} preview={preview} />
      </div>
    </DocPage>
  );
}

/* ============================ receipt detail / history / revise / cancel modals ============================ */

function ReceiptViewModal({ id, open, onClose }: { id: number; open: boolean; onClose: () => void }) {
  const { data, loading, error, reload } = useApi<any>(open ? `/api/bnr/receipts/${id}` : null, [id, open]);
  const rc: BnrReceiptDetail | undefined = data?.receipt;
  return (
    <Modal open={open} onClose={onClose} wide eyebrow="BNR receipt" title={rc ? `Receipt ${rc.receipt_no}` : "Receipt"}>
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : rc ? (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              ["Holder", `${rc.holder?.name || "—"} (${rc.holder?.code || "—"})`],
              ["Class", rc.holder?.class || "—"],
              ["Date", rc.receipt_date],
              ["Status", cap(rc.status)],
              ["Revision", `R${rc.revision}`],
              ["Collected by", rc.collected_by_name || "—"],
              ["Printed", `${rc.printed_count ?? 0} time(s)`],
              ["Discount", rc.discount_amount ? INR(rc.discount_amount) : "—"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-lx-border bg-lx-soft/40 px-3 py-1.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">{k}</div>
                <div className="text-[13px] font-medium text-lx-navy">{v}</div>
              </div>
            ))}
          </div>
          <div>
            <div className="mb-1 text-[12px] font-semibold text-lx-navy">Fee heads</div>
            <DataTable rows={rc.lines || []} columns={[
              { key: "head", label: "Fee head", render: r => r.head || `Head #${r.fee_head_id}` },
              { key: "amount", label: "Amount", className: "text-right", render: r => INR(r.amount) },
            ]} empty={<EmptyState title="No lines" />} />
          </div>
          <div>
            <div className="mb-1 text-[12px] font-semibold text-lx-navy">Payments</div>
            <DataTable rows={rc.payments || []} columns={[
              { key: "mode", label: "Mode" },
              { key: "amount", label: "Amount", className: "text-right", render: r => INR(r.amount) },
              { key: "ref", label: "Reference", render: r => r.utr || r.cheque_no || r.online_ref || "—" },
              { key: "voucher_no", label: "Engine voucher", render: r => <span className="font-mono text-[11px]">{r.voucher_no || "—"}</span> },
            ]} empty={<EmptyState title="No payments" />} />
          </div>
          {(rc.revisions || []).length > 0 && (
            <div>
              <div className="mb-1 text-[12px] font-semibold text-lx-navy">Revision timeline</div>
              <ol className="space-y-1.5">
                {(rc.revisions || []).map((rv, i) => (
                  <li key={i} className="rounded-lg border border-lx-border bg-white px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="rounded border border-lx-border bg-lx-soft px-1.5 font-mono text-[10.5px] font-bold text-lx-primary">R{rv.revision}</span>
                      <span className="font-medium text-lx-navy">{rv.reason}</span>
                      <span className="ml-auto text-[11px] text-slate-400">{rv.user_name} · {rv.at}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      ) : <EmptyState title="No data" />}
    </Modal>
  );
}

function ReceiptHistoryModal({ id, open, onClose }: { id: number; open: boolean; onClose: () => void }) {
  const { data, loading, error, reload } = useApi<any>(open ? `/api/bnr/receipts/${id}/history` : null, [id, open]);
  return (
    <Modal open={open} onClose={onClose} eyebrow="Audit trail" title={data ? `History — ${data.receipt_no}` : "Receipt history"}
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {loading ? <LoadingSkeleton rows={3} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <ol className="space-y-2">
          {(data?.timeline || []).map((t: any, i: number) => (
            <li key={i} className="rounded-xl border border-lx-border bg-white px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-lx-border bg-lx-soft px-1.5 font-mono text-[10.5px] font-bold text-lx-primary">R{t.revision}</span>
                <span className="text-[12.5px] font-medium text-lx-navy">{t.reason}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-[11.5px] text-lx-ink">
                <span>by {t.user}</span><span>{t.at}</span>
                {typeof t.snapshot?.total === "number" && <span>Total {INR(t.snapshot.total)}</span>}
              </div>
            </li>
          ))}
          {!loading && (data?.timeline || []).length === 0 && <EmptyState title="No revisions recorded" />}
        </ol>
      )}
    </Modal>
  );
}

/* G22 + §12.4 — send the receipt to the parent: preview (M9 template) → Consent
   Vault check → send once. The parent sees the public verify link. */
function ReceiptSendModal({ id, open, onClose, onDone }: { id: number; open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [preview, setPreview] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setPreview(null); setErr(""); } }, [open, id]);
  const doPreview = async () => {
    setBusy(true); setErr("");
    try { setPreview(await api<any>(`/api/bnr/receipts/${id}/send-preview`, { method: "POST", body: "{}" })); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const doSend = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/bnr/receipts/${id}/send`, { method: "POST", body: "{}" });
      onDone(`Receipt sent to the parent on ${r.channels}.`);
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const consent = preview?.consent;
  return (
    <Modal open={open} onClose={onClose} title="Send receipt to parent" eyebrow="G22 · WhatsApp / SMS / email — preview & consent first"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        {!preview
          ? <Button variant="primary" icon={Eye} disabled={busy} onClick={doPreview}>{busy ? "…" : "Preview message"}</Button>
          : <Button variant="primary" icon={Send} disabled={busy || consent?.status === "dnd"} onClick={doSend}>{busy ? "Sending…" : "Send to parent"}</Button>}
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      {!preview ? (
        <p className="text-[12.5px] text-lx-ink">The message renders from the school's receipt template, checks the Consent Vault for the guardian's channel preferences, and is sent exactly once per receipt.</p>
      ) : (
        <div className="space-y-2.5">
          <div className="rounded-xl border border-lx-border bg-white p-3">
            <div className="text-[12px] font-bold text-lx-navy">{preview.message.subject}</div>
            <p className="mt-1 whitespace-pre-wrap text-[12px] text-lx-ink">{preview.message.body}</p>
          </div>
          {consent && (
            <div className="rounded-xl border border-lx-border bg-lx-soft/40 p-3 text-[11.5px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-lx-navy">Consent Vault</span>
                {Object.entries(consent.channels).map(([ch, ok]) => (
                  <span key={ch} className={cn("rounded-md border px-1.5 py-px text-[10.5px] font-semibold", ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-600")}>
                    {ch} {ok ? "✓" : "✕"}
                  </span>
                ))}
              </div>
              {preview.note && <p className="mt-1.5 text-slate-500">{preview.note}</p>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function ReceiptCancelModal({ row, open, onClose, onDone }: { row: BnrReceiptRow | null; open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setReason(""); setErr(""); } }, [open]);
  const submit = async () => {
    if (!row) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/bnr/receipts/${row.id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
      onDone(`Receipt ${r.receipt.receipt_no} cancelled — the posted vouchers were reversed (number retained).`);
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const invalid = reason.trim().length < 5;
  return (
    <Modal open={open} onClose={onClose} eyebrow="Cancel with reason" title={row ? `Cancel receipt ${row.receipt_no}` : "Cancel receipt"}
      footer={<>
        <Button variant="outline" onClick={onClose}>Keep receipt</Button>
        <Button variant="danger" icon={XCircle} disabled={invalid || busy} onClick={submit}>{busy ? "Cancelling…" : "Cancel receipt"}</Button>
      </>}>
      {err && <Banner tone="danger" title="Could not cancel">{err}</Banner>}
      <Banner tone="warn" title="Exact reversal — the receipt number is retained">
        Cancelling reverses every posted voucher of the current revision and marks the receipt cancelled. This cannot be undone (issue a fresh receipt instead).
      </Banner>
      <div className="mt-3">
        <Field label="Cancellation reason" required hint="Minimum 5 characters — recorded on the audit timeline." error={reason && invalid ? "At least 5 characters" : undefined}>
          <textarea className={cn(inputCls, "min-h-[72px] py-2")} value={reason} onChange={e => setReason(e.target.value)}
            placeholder="e.g. Duplicate bill — cancelled" />
        </Field>
      </div>
    </Modal>
  );
}

/** Versioned edit (RCP-01): current revision on the left, edit form on the right, amber diff on changed amounts. */
function ReceiptReviseModal({ id, open, onClose, onDone }: { id: number; open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const detail = useApi<any>(open ? `/api/bnr/receipts/${id}` : null, [id, open]);
  const rc: BnrReceiptDetail | undefined = detail.data?.receipt;
  const summary = useApi<any>(rc && open ? `/api/bnr/desk/summary?holder_type=${rc.holder_type}&holder_id=${rc.holder_id}` : null, [open, rc?.id]);
  const bankAccounts: BnrBankAccount[] = summary.data?.bank_accounts || detail.data?.bank_accounts || [];
  const [amounts, setAmounts] = React.useState<Record<number, string>>({});
  const [payRows, setPayRows] = React.useState<PayRow[]>([]);
  const [discountAmount, setDiscountAmount] = React.useState("");
  const [discountRemarks, setDiscountRemarks] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!rc) return;
    setAmounts(Object.fromEntries((rc.lines || []).map(l => [l.fee_head_id, String(l.amount)])));
    setPayRows((rc.payments || []).map(p => ({
      mode: p.mode, amount: String(p.amount), utr: p.utr || "",
      bank_account_id: p.bank_account_id ? String(p.bank_account_id) : "",
      cheque_no: p.cheque_no || "", cheque_bank: p.cheque_bank || "", cheque_date: p.cheque_date || "", online_ref: p.online_ref || "",
    })));
    setDiscountAmount(rc.discount_amount ? String(rc.discount_amount) : "");
    setDiscountRemarks(""); setRemarks(rc.remarks || ""); setReason(""); setErr("");
  }, [rc?.id, open]);

  // Editable heads = live desk balances (any head still owed, or already on this
  // receipt) UNION the receipt's own lines — a line whose assignment was since
  // removed must never be silently dropped from a revision.
  const heads: BnrHeadBalance[] = summary.data?.heads || [];
  const orphanLineHeads: BnrHeadBalance[] = (rc?.lines || [])
    .filter(l => !heads.some(h => h.fee_head_id === l.fee_head_id))
    .map(l => ({
      fee_head_id: l.fee_head_id, head: l.head || `Head #${l.fee_head_id}`, code: "",
      assigned: l.amount, discount: 0, paid: 0, balance: l.amount, overdue: 0,
      due_date: null, assignment_ids: [],
    }));
  const editableHeads = [
    ...heads.filter(h => h.balance > 0.009 || amounts[h.fee_head_id] !== undefined),
    ...orphanLineHeads,
  ];
  const lineTotal = editableHeads.reduce((s, h) => s + (Number(amounts[h.fee_head_id] || 0) || 0), 0);
  const dAmt = Number(discountAmount || 0) || 0;
  const payable = Math.round((lineTotal - dAmt) * 100) / 100;
  const paySum = Math.round(payRows.reduce((s, p) => s + (Number(p.amount || 0) || 0), 0) * 100) / 100;

  const save = async () => {
    if (!rc) return;
    setBusy(true); setErr("");
    try {
      const lines = editableHeads.filter(h => (Number(amounts[h.fee_head_id] || 0) || 0) > 0)
        .map(h => ({ fee_head_id: h.fee_head_id, amount: Number(amounts[h.fee_head_id]) }));
      await api<any>(`/api/bnr/receipts/${rc.id}/revise`, {
        method: "POST",
        body: JSON.stringify({
          reason, lines, remarks,
          payments: payRows.filter(p => (Number(p.amount || 0) || 0) > 0).map(payRowToApi),
          discount: dAmt > 0 ? { amount: dAmt, remarks: discountRemarks } : undefined,
        }),
      });
      onDone(`Receipt ${rc.receipt_no} revised to R${(rc.revision || 1) + 1} — old vouchers reversed, new ones posted.`);
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const reasonInvalid = reason.trim().length < 5;
  const canSave = !reasonInvalid && lineTotal > 0 && payRows.some(p => (Number(p.amount || 0) || 0) > 0) && Math.abs(paySum - payable) < 0.01;

  return (
    <Modal open={open} onClose={onClose} wide eyebrow="Versioned edit"
      title={rc ? `Revise receipt ${rc.receipt_no} — R${rc.revision} → R${rc.revision + 1}` : "Revise receipt"}
      footer={<>
        <Button variant="outline" onClick={onClose}>Discard changes</Button>
        <Button variant="primary" icon={Pencil} disabled={!canSave || busy} onClick={save}>{busy ? "Posting revision…" : "Save revision R" + ((rc?.revision || 1) + 1)}</Button>
      </>}>
      {detail.loading ? <LoadingSkeleton rows={6} /> : detail.error ? <ErrorState message={detail.error} onRetry={detail.reload} /> : rc ? (
        <div className="space-y-3">
          {err && <Banner tone="danger" title="Revision rejected">{err}</Banner>}
          {summary.loading ? <LoadingSkeleton rows={2} /> : (
            <div className="grid gap-3 lg:grid-cols-2">
              {/* left: current revision, read-only */}
              <div className="space-y-2 rounded-xl border border-lx-border bg-lx-soft/40 p-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Current revision R{rc.revision}</div>
                <div className="text-[12.5px] font-semibold text-lx-navy">{rc.holder?.name} <span className="font-mono text-[11px] font-normal text-slate-400">{rc.holder?.code}</span></div>
                <table className="w-full text-[12px]">
                  <tbody>
                    {(rc.lines || []).map((l, i) => (
                      <tr key={i} className="border-b border-lx-border/60">
                        <td className="py-1 text-lx-navy">{l.head || `Head #${l.fee_head_id}`}</td>
                        <td className="py-1 text-right tabular-nums text-lx-navy">{INR(l.amount)}</td>
                      </tr>
                    ))}
                    {(rc.discount_amount || 0) > 0 && (
                      <tr className="border-b border-lx-border/60 text-slate-500">
                        <td className="py-1">Less: discount</td><td className="py-1 text-right tabular-nums">− {INR(rc.discount_amount)}</td>
                      </tr>
                    )}
                    <tr className="font-bold text-lx-navy"><td className="py-1">Total</td><td className="py-1 text-right tabular-nums">{INR(rc.total)}</td></tr>
                  </tbody>
                </table>
                <div className="space-y-0.5 border-t border-lx-border pt-2 text-[11.5px] text-lx-ink">
                  {(rc.payments || []).map((p, i) => (
                    <div key={i} className="flex justify-between gap-2">
                      <span>{p.mode}{p.utr ? ` · ${p.utr}` : p.cheque_no ? ` · ${p.cheque_no}` : p.online_ref ? ` · ${p.online_ref}` : ""}</span>
                      <span className="tabular-nums">{INR(p.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
              {/* right: edit form */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">New revision R{(rc.revision || 1) + 1}</div>
                {editableHeads.map(h => {
                  const orig = (rc.lines || []).find(l => l.fee_head_id === h.fee_head_id)?.amount || 0;
                  const val = amounts[h.fee_head_id] ?? "";
                  const changed = (Number(val || 0) || 0) !== orig;
                  return (
                    <div key={h.fee_head_id} className={cn("flex items-center gap-2 rounded-lg border px-2.5 py-1.5", changed ? "border-amber-300 bg-amber-50" : "border-lx-border bg-white")}>
                      <label className="min-w-0 flex-1 text-[12.5px] text-lx-navy">
                        {h.head}
                        <span className="ml-1.5 text-[10.5px] text-slate-400">bal {INR(h.balance)}</span>
                      </label>
                      <input type="number" min={0} step="0.01" value={val} aria-label={`Amount for ${h.head}`}
                        onChange={e => {
                          const v = e.target.value;
                          const n = Number(v);
                          setAmounts(prev => ({ ...prev, [h.fee_head_id]: v === "" || !Number.isFinite(n) ? v : String(Math.max(0, Math.min(Math.max(h.balance, orig), n))) }));
                        }}
                        className={cn(inputCls, "w-28")} />
                    </div>
                  );
                })}
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Discount amount" hint="0 = none">
                    <input type="number" min={0} step="0.01" value={discountAmount} onChange={e => setDiscountAmount(e.target.value)} className={inputCls} />
                  </Field>
                  <Field label="Discount remarks" required={dAmt > 0} hint="mandatory per FEE-04" error={dAmt > 0 && !discountRemarks.trim() ? "Required when discount > 0" : undefined}>
                    <input className={inputCls} value={discountRemarks} onChange={e => setDiscountRemarks(e.target.value)} placeholder="e.g. Sibling 5% approved" />
                  </Field>
                </div>
                <div>
                  <div className="mb-1 text-[12.5px] font-medium text-lx-navy">Payment split</div>
                  <PaymentRowsEditor rows={payRows} setRows={setPayRows} modes={summary.data?.modes || PAY_MODES} bankAccounts={bankAccounts} />
                </div>
                <Field label="Receipt remarks">
                  <input className={inputCls} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Optional note printed on the receipt" />
                </Field>
                <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2 text-[12.5px]">
                  <div className="flex justify-between text-lx-ink"><span>Heads total</span><span className="tabular-nums">{INR(lineTotal)}</span></div>
                  <div className="flex justify-between text-lx-ink"><span>Discount</span><span className="tabular-nums">− {INR(dAmt)}</span></div>
                  <div className="flex justify-between font-bold text-lx-navy"><span>Payable</span><span className="tabular-nums">{INR(payable)}</span></div>
                  <div className={cn("flex justify-between", Math.abs(paySum - payable) < 0.01 ? "text-emerald-700" : "font-semibold text-red-600")}>
                    <span>Payments entered</span><span className="tabular-nums">{INR(paySum)}</span>
                  </div>
                </div>
                <Field label="Revision reason" required hint="Minimum 5 characters — stored on the audit timeline." error={reason && reasonInvalid ? "At least 5 characters" : undefined}>
                  <textarea className={cn(inputCls, "min-h-[60px] py-2")} value={reason} onChange={e => setReason(e.target.value)}
                    placeholder="e.g. Cash part not received — parent paid by UPI instead" />
                </Field>
              </div>
            </div>
          )}
        </div>
      ) : <EmptyState title="Receipt not found" />}
    </Modal>
  );
}

/* ============================ per-row actions (register + desk transactions) ============================ */

/* G06 — cheque lifecycle: Received → Deposited → Cleared, or Bounced (which
   auto-cancels the receipt and can raise a bounce charge under Late Fine). */
function ChequeLifecycleModal({ row, open, onClose, onDone }: { row: BnrReceiptRow; open: boolean; onClose: () => void; onDone: (msg?: string) => void }) {
  const q = useApi<any>(open ? `/api/bnr/receipts/${row.id}` : null, [open]);
  const [bounceFor, setBounceFor] = React.useState<any>(null);
  const [reason, setReason] = React.useState("");
  const [charge, setCharge] = React.useState("");
  const [err, setErr] = React.useState("");
  const pays: any[] = (q.data?.receipt?.payments || []).filter((p: any) => p.mode === "Cheque");
  const act = async (p: any, verb: string, body?: any) => {
    setErr("");
    try { const r = await api<any>(`/api/bnr/receipts/payments/${p.id}/${verb}`, { method: "POST", body: JSON.stringify(body || {}) }); onDone(r.receipt ? `Cheque ${p.cheque_no} ${verb === "bounce" ? "bounced — receipt cancelled" : verb + " ✓"}` : `Cheque ${p.cheque_no} ${verb} ✓`); q.reload(); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open={open} onClose={onClose} title={`Cheque lifecycle — ${row.receipt_no}`} eyebrow="G06 · Received → Deposited → Cleared / Bounced"
      footer={<Button variant="outline" size="sm" onClick={onClose}>Close</Button>}>
      {q.loading ? <LoadingSkeleton rows={2} /> : err ? <Banner tone="danger">{err}</Banner> : !pays.length ? (
        <p className="text-[13px] text-lx-ink">No cheque payments on this receipt.</p>
      ) : (
        <div className="space-y-2">
          {pays.map((p: any) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lx-border px-3 py-2">
              <div>
                <div className="text-[13px] font-semibold text-lx-navy">Cheque {p.cheque_no} · {p.cheque_bank}</div>
                <div className="text-[11.5px] text-slate-400">{INR(p.amount)} · dated {p.cheque_date} · status <b className="capitalize">{p.cheque_status || "received"}</b></div>
              </div>
              <div className="flex gap-1.5">
                {(p.cheque_status || "received") === "received" && <Button size="sm" variant="soft" onClick={() => act(p, "deposit")}>Deposit</Button>}
                {(p.cheque_status || "received") === "deposited" && <Button size="sm" variant="soft" onClick={() => act(p, "clear")}>Cleared</Button>}
                {["received", "deposited"].includes(p.cheque_status || "received") && (
                  <Button size="sm" variant="outline" className="text-red-600 hover:bg-red-50" onClick={() => { setBounceFor(p); setReason(""); setCharge(""); }}>Bounce…</Button>
                )}
              </div>
            </div>
          ))}
          <p className="text-[11px] text-slate-400">A bounce reverses the whole collection (auto-cancel) and can add a bounce charge under the Late Fine head. Cheques without a deposit account sit in Cheques in Hand until cleared (W8).</p>
        </div>
      )}
      <Modal open={!!bounceFor} onClose={() => setBounceFor(null)} title="Record cheque bounce" eyebrow="Destructive — reverses the collection"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setBounceFor(null)}>Cancel</Button>
          <Button variant="danger" size="sm" disabled={reason.trim().length < 5} onClick={async () => {
            setErr("");
            try { await act(bounceFor, "bounce", { reason, bounce_charge: charge ? Number(charge) : 0 }); setBounceFor(null); }
            catch (e: any) { setErr(e.message); }
          }}>Bounce & reverse</Button>
        </>}>
        <p className="text-[13px] text-lx-ink">Cheque <b>{bounceFor?.cheque_no}</b> ({bounceFor ? INR(bounceFor.amount) : ""}) is returned by the bank. The receipt is cancelled with an exact reversal.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Bounce reason" required><textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} className={inputCls} placeholder="e.g. insufficient funds — returned by bank" /></Field>
          <Field label={`Bounce charge (${CUR()}, optional)`} hint="Posted under the Late Fine head."><input type="number" min="0" value={charge} onChange={e => setCharge(e.target.value)} className={inputCls} placeholder="100" /></Field>
        </div>
      </Modal>
    </Modal>
  );
}

export function ReceiptRowActions({ row, onDone }: { row: BnrReceiptRow; onDone: (msg?: string) => void }) {
  const [viewOpen, setViewOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [chequeOpen, setChequeOpen] = React.useState(false);
  const [histOpen, setHistOpen] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [printDoc, setPrintDoc] = React.useState<BnrReceiptPrintData | null>(null);
  const [autoPrint, setAutoPrint] = React.useState(false);
  const [printBusy, setPrintBusy] = React.useState(false);
  const [printErr, setPrintErr] = React.useState("");

  React.useEffect(() => {
    if (printDoc && autoPrint) {
      setAutoPrint(false);
      const t = setTimeout(() => printActiveDocs(), 120);
      return () => clearTimeout(t);
    }
  }, [printDoc, autoPrint]);

  const doPrint = async () => {
    setPrintBusy(true); setPrintErr("");
    try {
      // ONE fetch per print click — the endpoint increments printed_count (RCP-02).
      const p = await api<BnrReceiptPrintData>(`/api/bnr/receipts/${row.id}/print`);
      setPrintDoc(p); setAutoPrint(true);
    } catch (e: any) { setPrintErr(e.message); }
    setPrintBusy(false);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-1">
        <Button size="sm" variant="ghost" icon={Eye} onClick={() => setViewOpen(true)}>View</Button>
        <Button size="sm" variant="ghost" icon={Printer} disabled={printBusy} onClick={doPrint}>{printBusy ? "…" : "Print"}</Button>
        {row.status !== "cancelled" && (
          <Button size="sm" variant="ghost" icon={Send} onClick={() => setSendOpen(true)}>{row.sent_at ? "Sent" : "Send"}</Button>
        )}
        {row.status !== "cancelled" && (
          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>
        )}
        {row.status !== "cancelled" && !!row.cheques_pending && (
          <Button size="sm" variant="ghost" onClick={() => setChequeOpen(true)}>Cheque</Button>
        )}
        {row.status !== "cancelled" && (
          <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={XCircle} onClick={() => setCancelOpen(true)}>Cancel</Button>
        )}
        <Button size="sm" variant="ghost" icon={History} onClick={() => setHistOpen(true)}>History</Button>
      </div>
      {printErr && <Banner tone="danger">{printErr}</Banner>}
      <ReceiptViewModal id={row.id} open={viewOpen} onClose={() => setViewOpen(false)} />
      <ReceiptReviseModal id={row.id} open={editOpen} onClose={() => setEditOpen(false)} onDone={m => onDone(m)} />
      <ReceiptCancelModal row={row} open={cancelOpen} onClose={() => setCancelOpen(false)} onDone={m => onDone(m)} />
      <ChequeLifecycleModal row={row} open={chequeOpen} onClose={() => setChequeOpen(false)} onDone={m => onDone(m)} />
      <ReceiptHistoryModal id={row.id} open={histOpen} onClose={() => setHistOpen(false)} />
      <ReceiptSendModal id={row.id} open={sendOpen} onClose={() => setSendOpen(false)} onDone={m => onDone(m)} />
      <DocPreview open={!!printDoc} onClose={() => setPrintDoc(null)}
        title={printDoc ? `Receipt ${printDoc.receipt.receipt_no} — 2-up print` : ""}
        meta={printDoc ? [printDoc.receipt.holder?.name || "", printDoc.receipt.holder?.class || "", INR(printDoc.receipt.total), `R${printDoc.receipt.revision}`] : []}
        pages={printDoc ? [<Receipt2Up key={printDoc.receipt.id} data={printDoc} />] : []}
        footerNote="One A4 sheet, two copies — Student Copy + UPI / Office Copy — separated by a cut line. Reprints carry the DUPLICATE mark." />
    </>
  );
}

/* ============================ receipts register (tab "receipts") ============================ */

export function BnrReceiptsTab() {
  const [page, setPage] = React.useState(1);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [mode, setMode] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [user, setUser] = React.useState("");
  const [q, setQ] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const dUser = useDebounced(user);
  const dQ = useDebounced(q);
  const qs = [
    `page=${page}`, "limit=15",
    from && `from=${from}`, to && `to=${to}`,
    mode && `mode=${encodeURIComponent(mode)}`, status && `status=${encodeURIComponent(status)}`,
    dUser && `user=${encodeURIComponent(dUser)}`, dQ && `q=${encodeURIComponent(dQ)}`,
  ].filter(Boolean).join("&");
  const { data, loading, error, reload } = useApi<any>(`/api/bnr/receipts?${qs}`, [qs]);
  const rows: BnrReceiptRow[] = data?.receipts || [];
  return (
    <Panel title="Receipts register" subtitle="Gapless BNR series · versioned edits keep the number · cancel-with-reason"
      actions={<>
        <input type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(1); }} aria-label="From date" className={cn(inputCls, "w-[140px]")} />
        <input type="date" value={to} onChange={e => { setTo(e.target.value); setPage(1); }} aria-label="To date" className={cn(inputCls, "w-[140px]")} />
        <Select value={mode} onChange={v => { setMode(v); setPage(1); }} placeholder="All modes"
          options={(data?.modes || PAY_MODES).map((m: string) => ({ value: m, label: m }))} />
        <Select value={status} onChange={v => { setStatus(v); setPage(1); }} placeholder="All statuses"
          options={["issued", "revised", "cancelled"].map(s => ({ value: s, label: cap(s) }))} />
        <SearchInput value={user} onChange={v => { setUser(v); setPage(1); }} placeholder="Collected by…" className="w-40" />
        <SearchInput value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Receipt no, student…" className="w-48" />
      </>}>
      {msg && <div className="mb-3"><Banner tone="success">{msg}</Banner></div>}
      {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          <DataTable rows={rows} rowKey={r => r.id} columns={[
            {
              key: "receipt_no", label: "Receipt", render: r => (
                <span className="whitespace-nowrap">
                  <span className="font-mono text-[11.5px] text-lx-navy">{r.receipt_no}</span>
                  {r.revision > 1 && <span className="ml-1 rounded border border-amber-300 bg-amber-50 px-1 text-[9.5px] font-bold text-amber-700">R{r.revision}</span>}
                </span>
              ),
            },
            { key: "receipt_date", label: "Date" },
            {
              key: "holder", label: "Student", render: r => (
                <span className="font-medium">{r.holder?.name || "—"}
                  <span className="block font-mono text-[10.5px] font-normal text-slate-400">{r.holder?.code || "—"}</span>
                </span>
              ),
            },
            { key: "class", label: "Class", render: r => r.holder?.class || "—" },
            { key: "total", label: "Amount", className: "text-right", render: r => <span className="font-semibold tabular-nums">{INR(r.total)}</span> },
            { key: "modes", label: "Mode(s)", render: r => r.modes || "—" },
            { key: "utrs", label: "UTR", render: r => r.utrs ? <span className="font-mono text-[11px]">{r.utrs}</span> : "—" },
            { key: "collected_by_name", label: "Collected by", render: r => r.collected_by_name || "—" },
            { key: "status", label: "Status", render: r => <StatusChip status={cap(r.status)} /> },
            { key: "act", label: "Actions", className: "text-right", render: r => <ReceiptRowActions row={r} onDone={m => { if (m) setMsg(m); reload(); }} /> },
          ]} empty={<EmptyState title="No receipts match" description="Receipts appear here the moment fees are collected at the desk." icon={ReceiptIndianRupee} />} />
          <div className="mt-3"><Pager page={page} total={data?.total || 0} limit={data?.limit || 15} onPage={setPage} unit="receipts" /></div>
        </>
      )}
    </Panel>
  );
}

/* ============================ collect fee desk (tab "collect") ============================ */

/* G05/A24 — refund voucher: money back to the payer through the posting engine */
function RefundModal({ holder, open, onClose, onDone }: { holder: { type: string; id: number; name?: string } | null; open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [amount, setAmount] = React.useState("");
  const [mode, setMode] = React.useState("Cash");
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/refunds", { method: "POST", body: JSON.stringify({
        holder_type: holder?.type, holder_id: holder?.id, amount: Number(amount), mode, reason: reason.trim(),
      }) });
      onDone(`Refund ${r.refund.refund_no} posted — ${INR(r.refund.amount)} returned to ${holder?.name}. The fee balance reflects it immediately.`);
      setAmount(""); setReason("");
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Refund" eyebrow="G05 · voucher through the posting engine"
      footer={<>
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        <Button variant="primary" size="sm" disabled={busy || !(Number(amount) > 0) || reason.trim().length < 5} onClick={go}>Post refund</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <p className="text-[13px] text-lx-ink">Refund to <b>{holder?.name}</b>. Cannot exceed what was collected; the head with the largest collection is refunded first.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={`Amount (${CUR()})`} required><input type="number" min="1" value={amount} onChange={e => setAmount(e.target.value)} className={inputCls} placeholder="500" /></Field>
        <Field label="Mode" required>
          <select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>
            {PAY_MODES.map(m => <option key={m}>{m}</option>)}
          </select>
        </Field>
      </div>
      <div className="mt-3"><Field label="Reason" required hint="Minimum 5 characters — printed on the refund voucher.">
        <textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} className={inputCls} placeholder="e.g. application fee refund on withdrawal" />
      </Field></div>
    </Modal>
  );
}

/* W7 — family desk: one payment across the guardian's children, one receipt per child */
function FamilyDeskModal({ holder, open, onClose, onDone }: { holder: { type: string; id: number; name?: string } | null; open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [amounts, setAmounts] = React.useState<Record<number, string>>({});
  const [mode, setMode] = React.useState("Cash");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  /* siblings = students sharing this holder's guardian */
  const q = useApi<any>(holder ? `/api/bnr/desk/search?q=${encodeURIComponent(holder.name || "")}` : null, [holder?.name]);
  const siblings: any[] = (q.data?.results || []).filter((r: any) => r.type === "student" && r.id !== holder?.id).slice(0, 4);
  const chosen = [holder && { holder_type: holder.type, holder_id: holder.id, name: holder.name, amount: amounts[-1] || "" },
    ...siblings.map((s: any) => ({ holder_type: "student", holder_id: s.id, name: s.name, amount: amounts[s.id] || "" }))];
  const total = chosen.filter((c: any) => c && Number(c.amount) > 0).reduce((s: number, c: any) => s + Number(c.amount), 0);
  const go = async () => {
    const children = chosen.filter((c: any) => c && Number(c.amount) > 0).map((c: any) => ({ holder_type: c.holder_type, holder_id: c.holder_id, amount: Number(c.amount) }));
    if (children.length < 2) { setErr("Enter amounts for at least two children."); return; }
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/receipts/family", { method: "POST", body: JSON.stringify({
        children, payments: [{ mode, amount: total }], remarks: "Family desk — one payment, one receipt per child",
      }) });
      onDone(`Family collection posted — ${r.receipts.length} receipts (${r.receipts.map((x: any) => x.receipt_no).join(", ")}) for ${INR(r.total)}.`);
      setAmounts({});
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Family desk" eyebrow="W7 · one payment, one receipt per child"
      footer={<>
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        <Button variant="primary" size="sm" disabled={busy || total <= 0} onClick={go}>Collect {INR(total)}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="space-y-2">
        {chosen.filter(Boolean).map((c: any) => (
          <div key={c.holder_id} className="flex items-center justify-between gap-3 rounded-xl border border-lx-border px-3 py-2">
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold text-lx-navy">{c.name}</div>
              <div className="text-[11px] text-slate-400">{c.holder_type === "student" ? "Student" : "Applicant"}</div>
            </div>
            <input type="number" min="0" placeholder={`${CUR()} amount`} className={cn(inputCls, "w-28")}
              value={c.amount} onChange={e => setAmounts({ ...amounts, [c.holder_id === holder?.id ? -1 : c.holder_id]: e.target.value })} />
          </div>
        ))}
        <Field label="Payment mode">
          <select className={inputCls} value={mode} onChange={e => setMode(e.target.value)}>
            {PAY_MODES.map(m => <option key={m}>{m}</option>)}
          </select>
        </Field>
        <p className="text-[11px] text-slate-400">Amounts allocate oldest-due-first per child. UPI/cheque details are added on the confirmation step if needed.</p>
      </div>
    </Modal>
  );
}

/* W13 — payment links (application fee & dues): create → preview → send; settle issues one receipt (G16 rules) */
export function BnrPaymentLinkModal({ holder, open, onClose, onDone }: { holder: { type: string; id: number; name?: string } | null; open: boolean; onClose: () => void; onDone?: (msg?: string) => void }) {
  const [amount, setAmount] = React.useState("");
  const [days, setDays] = React.useState("7");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [created, setCreated] = React.useState<any>(null); // { link, url, preview }
  const [msg, setMsg] = React.useState<any>(null); // rendered preview message after preview/send
  const [sentInfo, setSentInfo] = React.useState("");
  const q = useApi<any>(open && holder ? `/api/bnr/payment-links?holder_type=${holder.type}&holder_id=${holder.id}` : null, [open, holder?.type, holder?.id, sentInfo]);
  const links: any[] = q.data?.links || [];
  const due = q.data?.due?.outstanding || 0;
  const purpose = q.data?.purpose || "dues";

  React.useEffect(() => {
    if (open) { setAmount(""); setDays("7"); setErr(""); setCreated(null); setMsg(null); setSentInfo(""); }
  }, [open, holder?.type, holder?.id]);

  const create = async () => {
    setBusy(true); setErr(""); setMsg(null); setSentInfo("");
    try {
      const r = await api<any>("/api/bnr/payment-links", { method: "POST", body: JSON.stringify({
        holder_type: holder?.type, holder_id: holder?.id, amount: amount ? Number(amount) : undefined, expires_days: Number(days) || 7,
      }) });
      setCreated(r); setMsg(r.preview);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const preview = async () => {
    setBusy(true); setErr("");
    try { const r = await api<any>(`/api/bnr/payment-links/${created.link.id}/preview`, { method: "POST", body: "{}" }); setMsg(r.message); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const send = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/bnr/payment-links/${created.link.id}/send`, { method: "POST", body: "{}" });
      setSentInfo(`Sent via ${r.link.sent_channels} — the parent can now pay online. Settle the link when the payment arrives; settlement issues exactly one receipt.`);
      setMsg(r.message);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const act = async (id: number, action: string) => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/bnr/payment-links/${id}/${action}`, { method: "POST", body: "{}" });
      if (action === "settle" && r.receipt) setSentInfo(`Link settled — receipt ${r.receipt.receipt_no} issued for ${INR(r.receipt.total)}.`);
      else if (action === "settle") setSentInfo("Settled.");
      else setSentInfo("Link expired — it can no longer be paid.");
      q.reload();
      onDone?.();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <Modal open={open} onClose={onClose} title="Payment link" eyebrow={`W13 · ${purpose === "application_fee" ? "application fee" : "dues"} — preview before send`}
      footer={<>
        <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
        {!created
          ? <Button variant="primary" size="sm" disabled={busy || due <= 0} onClick={create}>{busy ? "Working…" : "Create link & preview"}</Button>
          : !created.link.sent_at
            ? <Button variant="primary" size="sm" disabled={busy || !msg} onClick={send}>Send to parent</Button>
            : <Button variant="primary" size="sm" disabled={busy} onClick={() => act(created.link.id, "settle")}>Mark paid (demo settle)</Button>}
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      {sentInfo && <Banner tone="success">{sentInfo}</Banner>}
      {!created ? (
        <div className="space-y-3">
          <p className="text-[13px] text-lx-ink">Online payment link for <b>{holder?.name}</b>{purpose === "application_fee" ? " (application fee)" : ""}. Outstanding: <b>{INR(due)}</b>.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Amount (${CUR()})`} hint={`Defaults to the full ${INR(due)} due.`}>
              <input type="number" min="1" max={due} value={amount} onChange={e => setAmount(e.target.value)} className={inputCls} placeholder={String(due)} />
            </Field>
            <Field label="Expires in (days)" hint="1–90 days, default 7.">
              <input type="number" min="1" max="90" value={days} onChange={e => setDays(e.target.value)} className={inputCls} />
            </Field>
          </div>
          {due <= 0 && <Banner tone="warn">Nothing is outstanding — a link can only be created against dues.</Banner>}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-lx-border bg-lx-soft/40 px-3 py-2 text-[12px]">
            <div className="font-bold text-lx-navy">{INR(created.link.amount)} · expires {created.link.expires_at}</div>
            <a href={created.url} target="_blank" rel="noreferrer" className="break-all font-mono text-[11px] text-lx-primary underline">{created.url}</a>
          </div>
          <div className="rounded-xl border border-lx-border p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Message preview ({msg ? msg.channels : "template"})</div>
              <Button size="sm" variant="ghost" disabled={busy} onClick={preview}>Re-render</Button>
            </div>
            {msg ? (
              <>
                <div className="mt-1 text-[13px] font-semibold text-lx-navy">{msg.subject}</div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-lx-ink">{msg.body}</p>
              </>
            ) : <p className="mt-1 text-[12px] text-slate-400">Rendering…</p>}
          </div>
          {!created.link.sent_at && <p className="text-[11.5px] text-slate-400">The message renders from the seeded M9 template — sending is blocked until you have previewed it.</p>}
        </div>
      )}
      {links.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Link history</div>
          <DataTable rows={links} rowKey={l => l.id} columns={[
            { key: "amount", label: "Amount", render: l => <span className="font-semibold tabular-nums">{INR(l.amount)}</span> },
            { key: "status", label: "Status", render: l => <StatusChip status={l.status === "paid" ? "Approved" : l.status === "expired" ? "Cancelled" : "Pending"} /> },
            { key: "expires_at", label: "Expires" },
            { key: "sent_at", label: "Sent", render: l => <span className="text-[11.5px]">{l.sent_at ? String(l.sent_at).slice(0, 10) : "—"}</span> },
            { key: "receipt_no", label: "Receipt", render: l => l.receipt_no ? <span className="font-mono text-[11px] font-semibold text-lx-primary">{l.receipt_no}</span> : "—" },
            { key: "actions", label: "", className: "text-right", render: l => l.status === "active" ? (
              <span className="inline-flex gap-1">
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(l.id, "settle")}>Settle</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(l.id, "expire")}>Expire</Button>
              </span>
            ) : null },
          ]} empty={<EmptyState title="No links yet" />} />
        </div>
      )}
    </Modal>
  );
}

/* G01/W14 — go-live migration: students + opening dues per head (template, dry-run, commit) */
function MigrationModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [csv, setCsv] = React.useState("");
  const [goLive, setGoLive] = React.useState(todayIso());
  const [rep, setRep] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const run = async (commit: boolean) => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/bnr/migration/${commit ? "commit" : "dry-run"}`, { method: "POST", body: JSON.stringify({ csv_text: csv, go_live_date: goLive }) });
      if (commit) { onDone(`Go-live import complete — ${r.created_students} student(s) created, ${r.created_assignments} opening-dues assignment(s) (${INR(r.grand_total)})${r.skipped_assignments ? `, ${r.skipped_assignments} skipped (already imported)` : ""}.`); setRep(null); setCsv(""); }
      else setRep(r.report);
    } catch (e: any) { setErr(e.message); setRep(null); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Go-live import" eyebrow="G01 · students + opening dues per head, with a validation report"
      footer={<>
        <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
        <Button size="sm" variant="outline" disabled={busy || !csv.trim()} onClick={() => downloadFromUrl("/bnr/migration/template", 3001, "bnr_golive_import_template.csv")}>Template</Button>
        <Button size="sm" variant="outline" disabled={busy || !csv.trim()} onClick={() => run(false)}>Dry run</Button>
        <Button variant="primary" size="sm" disabled={busy || !csv.trim() || !rep?.valid} onClick={() => run(true)}>Import</Button>
      </>}>
      {err && <Banner tone="danger" title="Import blocked">{err}</Banner>}
      <p className="text-[13px] text-lx-ink">Paste the CSV (one row per student × fee head — repeated admission numbers merge into one student). Nothing is written until you import, and only after a clean dry run.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_170px]">
        <textarea rows={6} value={csv} onChange={e => { setCsv(e.target.value); setRep(null); }} className={inputCls + " font-mono text-[11.5px]"}
          placeholder={"admission_no,student_name,grade,section,guardian_phone,fee_head_code,amount,due_date\nSOHS-001,Aarav Menon,Grade 5,B,+91 98450 11111,TUI,36000,2026-06-01"} />
        <Field label="Go-live date" hint="Default due date for imported dues.">
          <input type="date" value={goLive} onChange={e => setGoLive(e.target.value)} className={inputCls} />
        </Field>
      </div>
      {rep && (
        <div className="mt-3 space-y-2 rounded-xl border border-lx-border bg-lx-soft/30 p-3">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <StatusChip status={rep.valid ? "Approved" : "Cancelled"} />
            <span className="font-bold text-lx-navy">{rep.rows} rows · {rep.students} student(s) · {INR(rep.grand_total)}</span>
            <span className="text-slate-400">{rep.students_matched} matched · {rep.students_to_create.length} to create</span>
          </div>
          {(rep.errors || []).length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50/70 p-2 text-[12px] text-red-700">
              {(rep.errors as string[]).map((e, i) => <div key={i}>• {e}</div>)}
            </div>
          )}
          {(rep.warnings || []).length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-[12px] text-amber-800">
              {(rep.warnings as string[]).slice(0, 6).map((w, i) => <div key={i}>• {w}</div>)}
            </div>
          )}
          {Object.keys(rep.by_head || {}).length > 0 && (
            <div className="text-[12px] text-lx-ink">
              <b>By head:</b> {Object.entries(rep.by_head).map(([code, amt]) => `${code} ${INR(amt as number)}`).join(" · ")}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/* W11 — accountant exports: Tally-compatible XML vouchers + Excel day book (auditor) */
function AccountantExportsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [err, setErr] = React.useState("");
  const qs = `${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`;
  const q = useApi<any>(open ? `/api/bnr/accountant/preview?${qs.slice(1)}` : null, [open, from, to]);
  const p = q.data;
  const dl = async (kind: "tally.xml" | "daybook.xlsx") => {
    try { await downloadFromUrl(`/bnr/accountant/${kind}${qs.replace("&", "?")}`, 3001); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Accountant exports" eyebrow="W11 · Tally XML vouchers + Excel day book for the auditor"
      footer={<>
        <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
        <Button size="sm" variant="outline" icon={FileDown} disabled={!p} onClick={() => dl("tally.xml")}>Tally XML</Button>
        <Button variant="primary" size="sm" icon={FileDown} disabled={!p} onClick={() => dl("daybook.xlsx")}>Day book (Excel)</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <p className="text-[13px] text-lx-ink">Both exports are derived from the one voucher ledger — the export can never disagree with the books (A16). Defaults to the current academic year.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="From"><input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputCls} /></Field>
        <Field label="To"><input type="date" value={to} onChange={e => setTo(e.target.value)} className={inputCls} /></Field>
      </div>
      {p ? (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Vouchers</div>
            <div className="text-[17px] font-bold text-lx-navy">{p.vouchers}</div>
          </div>
          <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Voucher lines</div>
            <div className="text-[17px] font-bold text-lx-navy">{p.voucher_lines}</div>
          </div>
          <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Total Dr = Cr</div>
            <div className="text-[17px] font-bold tabular-nums text-lx-navy">{INR(p.total_debit)}</div>
          </div>
          <div className={cn("rounded-xl border px-3 py-2", p.balanced ? "border-emerald-200 bg-emerald-50/60" : "border-red-200 bg-red-50/60")}>
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Balanced</div>
            <div className={cn("text-[17px] font-bold", p.balanced ? "text-lx-positive" : "text-red-600")}>{p.balanced ? "Yes" : "NO"}</div>
          </div>
        </div>
      ) : <div className="mt-3"><LoadingSkeleton /></div>}
      {p && <p className="mt-2 text-[11.5px] text-slate-400">{Object.entries(p.kinds || {}).map(([k, n]) => `${k}: ${n}`).join(" · ")} — {p.receipts} BNR receipts, {p.expenses} payment vouchers in range.</p>}
    </Modal>
  );
}

export function BnrCollectDesk({ routeHolder }: { routeHolder?: { type: string; id: number } }) {
  const facets = useApi<any>("/api/students/facets");
  const [gradeId, setGradeId] = React.useState("");
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<{ students: any[]; applicants: any[] } | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [sel, setSel] = React.useState<{ type: string; id: number } | null>(null);
  const [recent, setRecent] = React.useState<BnrRecentHolder[]>([]);
  // B03 (v3): a fee-desk draft survives idle logout / refresh — restore once on mount
  const draftRestored = React.useRef(false);
  React.useEffect(() => {
    if (draftRestored.current) return;
    draftRestored.current = true;
    try {
      const draft = JSON.parse(localStorage.getItem("bnr_desk_draft") || "null");
      if (draft?.sel && !sel) setSel(draft.sel);
      if (draft?.payRows?.length) setPayRows(draft.payRows);
      if (draft?.remarks) setRemarks(draft.remarks);
    } catch { }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [txOpen, setTxOpen] = React.useState(false);
  const [ecaOpen, setEcaOpen] = React.useState(false);

  // payment state
  const [receiptDate, setReceiptDate] = React.useState(todayIso());
  const [payChecks, setPayChecks] = React.useState<Record<number, boolean>>({});
  const [payLines, setPayLines] = React.useState<Record<number, string>>({});
  const [payRows, setPayRows] = React.useState<PayRow[]>([emptyPayRow()]);
  const [discountId, setDiscountId] = React.useState("");
  const [discountAmount, setDiscountAmount] = React.useState("");
  const [discountRemarks, setDiscountRemarks] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [preview, setPreview] = React.useState<any>(null);
  const [previewErr, setPreviewErr] = React.useState("");
  const [confirmMsg, setConfirmMsg] = React.useState("");
  const [allowAdvance, setAllowAdvance] = React.useState(false);
  const [manualBook, setManualBook] = React.useState(false);
  const [manualNo, setManualNo] = React.useState("");
  const [manualPage, setManualPage] = React.useState("");
  const [refundOpen, setRefundOpen] = React.useState(false);
  // B03: keep the draft current (written on every change, cleared on confirm)
  React.useEffect(() => {
    try { localStorage.setItem("bnr_desk_draft", JSON.stringify({ sel, payRows, remarks })); } catch { }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, payRows, remarks]);
  const [familyOpen, setFamilyOpen] = React.useState(false);
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [printDoc, setPrintDoc] = React.useState<{ data: BnrReceiptPrintData; previewMode: boolean } | null>(null);

  const searchWrapRef = React.useRef<HTMLDivElement | null>(null);
  const rememberedRef = React.useRef<string>("");

  React.useEffect(() => { setRecent(loadRecent()); }, []);
  // "/" focuses the search box (keyboard-first) unless already typing in a field.
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.key === "/" && !(el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable))) {
        e.preventDefault();
        searchWrapRef.current?.querySelector("input")?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const summaryPath = sel ? `/api/bnr/desk/summary?holder_type=${sel.type}&holder_id=${sel.id}` : null;
  const summary = useApi<any>(summaryPath, [sel?.type, sel?.id]);
  const discounts = useApi<any>("/api/bnr/discounts");

  // debounced search (q ≥ 2 chars, FEE-06)
  React.useEffect(() => {
    if (q.trim().length < 2) { setResults(null); setSearching(false); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const r = await api<any>(`/api/bnr/desk/search?q=${encodeURIComponent(q.trim())}${gradeId ? `&grade_id=${gradeId}` : ""}`);
        setResults({ students: r.students || [], applicants: r.applicants || [] });
      } catch { setResults({ students: [], applicants: [] }); }
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [q, gradeId]);

  const resetPayState = React.useCallback(() => {
    setPayChecks({}); setPayLines({}); setPayRows([emptyPayRow()]);
    setDiscountId(""); setDiscountAmount(""); setDiscountRemarks("");
    setRemarks(""); setPreview(null); setPreviewErr(""); setConfirmMsg("");
    setReceiptDate(todayIso());
  }, []);

  const select = React.useCallback((type: string, id: number) => {
    setSel(prev => (prev?.type === type && prev?.id === id ? prev : { type, id }));
    resetPayState();
  }, [resetPayState]);

  // deep-link holder (navigate("finance","fee",{tab:"collect",holder_type,holder_id}))
  React.useEffect(() => {
    if (routeHolder?.type && routeHolder?.id) select(routeHolder.type, routeHolder.id);
  }, [routeHolder?.type, routeHolder?.id, select]);

  // remember the last 5 selections (localStorage) — covers search clicks AND deep links.
  React.useEffect(() => {
    if (!sel || !summary.data?.holder) return;
    const key = `${sel.type}:${sel.id}`;
    if (rememberedRef.current === key) return;
    rememberedRef.current = key;
    setRecent(prev => {
      const h = summary.data.holder;
      const item: BnrRecentHolder = { type: sel.type, id: sel.id, name: h.name, code: h.code, klass: h.class, pending: summary.data.totals?.outstanding || 0 };
      const next = [item, ...prev.filter(x => !(x.type === item.type && x.id === item.id))].slice(0, 5);
      saveRecentList(next);
      return next;
    });
  }, [sel, summary.data]);

  // any edit invalidates the server preview (confirm stays locked until re-previewed)
  React.useEffect(() => { setPreview(null); }, [payLines, payChecks, payRows, discountId, discountAmount, discountRemarks, receiptDate, remarks]);

  const heads: BnrHeadBalance[] = summary.data?.heads || [];
  const totals = summary.data?.totals || { assigned: 0, discount: 0, paid: 0, outstanding: 0, overdue: 0 };
  const bankAccounts: BnrBankAccount[] = summary.data?.bank_accounts || [];
  const lineTotal = Math.round(heads.reduce((s, h) => s + (Number(payLines[h.fee_head_id] || 0) || 0), 0) * 100) / 100;
  const dAmt = Number(discountAmount || 0) || 0;
  const payable = Math.round((lineTotal - dAmt) * 100) / 100;
  const paySum = Math.round(payRows.reduce((s, p) => s + (Number(p.amount || 0) || 0), 0) * 100) / 100;
  const selectedMaster = (discounts.data?.discounts || []).find((d: any) => String(d.id) === discountId);

  // percent masters recompute as the selected heads change (server recomputes too)
  React.useEffect(() => {
    if (selectedMaster?.kind === "percent") setDiscountAmount(String(Math.round(lineTotal * Number(selectedMaster.value)) / 100));
  }, [discountId, lineTotal, selectedMaster?.kind, selectedMaster?.value]);

  const onDiscountChange = (v: string) => {
    setDiscountId(v);
    if (!v) { setDiscountAmount(""); return; }
    if (v === "adhoc") { setDiscountAmount(""); return; }
    const d = (discounts.data?.discounts || []).find((x: any) => String(x.id) === v);
    if (d) setDiscountAmount(d.kind === "percent" ? String(Math.round(lineTotal * Number(d.value)) / 100) : String(d.value));
  };
  const toggleHead = (h: BnrHeadBalance, on: boolean) => {
    setPayChecks(prev => ({ ...prev, [h.fee_head_id]: on }));
    setPayLines(prev => ({ ...prev, [h.fee_head_id]: on ? String(h.balance) : "" }));
  };
  const setHeadAmount = (h: BnrHeadBalance, v: string) => {
    let next = v;
    if (v !== "") {
      const n = Number(v);
      if (!Number.isFinite(n)) return;
      next = String(Math.max(0, Math.min(h.balance, n)));
    }
    setPayLines(prev => ({ ...prev, [h.fee_head_id]: next }));
  };

  const buildBody = () => ({
    holder_type: sel?.type,
    holder_id: sel?.id,
    receipt_date: receiptDate || undefined,
    lines: heads.filter(h => (Number(payLines[h.fee_head_id] || 0) || 0) > 0)
      .map(h => ({ fee_head_id: h.fee_head_id, amount: Number(payLines[h.fee_head_id]) })),
    payments: payRows.filter(p => (Number(p.amount || 0) || 0) > 0).map(payRowToApi),
    discount: dAmt > 0 ? {
      ...(discountId && discountId !== "adhoc" ? { discount_id: Number(discountId) } : {}),
      amount: dAmt, remarks: discountRemarks.trim(),
    } : undefined,
    remarks: remarks.trim() || undefined,
    allow_advance: allowAdvance || undefined,
    ...(manualBook ? { manual_book_no: manualNo.trim(), manual_page_no: manualPage.trim() } : {}),
  });

  const doPreview = async () => {
    if (!sel) return;
    setBusy(true); setPreviewErr(""); setPreview(null);
    try {
      const r = await api<any>("/api/bnr/receipts/preview", { method: "POST", body: JSON.stringify(buildBody()) });
      setPreview(r.preview);
      setPrintDoc({
        previewMode: true,
        data: {
          receipt: {
            id: 0, receipt_no: "", revision: 1, receipt_date: r.preview.date, total: r.preview.payable,
            discount_amount: r.preview.discount?.amount || 0, remarks: remarks.trim() || null, status: "preview",
            collected_by_name: undefined, holder: r.preview.holder, lines: r.preview.lines, payments: r.preview.payments,
          },
          amount_in_words: r.preview.amount_in_words,
        },
      });
    } catch (e: any) { setPreviewErr(e.message); }
    setBusy(false);
  };

  const doConfirm = async () => {
    if (!sel || !preview) return;
    setBusy(true); setPreviewErr("");
    try {
      const key = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID() : `bnr-desk-${Date.now()}-${Math.random()}`;
      const r = await api<any>(manualBook ? "/api/bnr/receipts/manual" : "/api/bnr/receipts", {
        method: "POST",
        headers: manualBook ? undefined : { "Idempotency-Key": key },
        body: JSON.stringify(buildBody()),
      });
      // this click IS the print event — fetch the print contract once (increments printed_count)
      const printed = await api<BnrReceiptPrintData>(`/api/bnr/receipts/${r.receipt.id}/print`).catch(() => null);
      setPrintDoc({
        previewMode: false,
        data: printed || {
          receipt: r.receipt,
          duplicate: (r.receipt.printed_count || 0) > 0,
          amount_in_words: amountInWords(r.receipt.total),
          verify_url: `/verify/receipt/${r.receipt.verify_token}`,
        },
      });
      setConfirmMsg(`Receipt ${r.receipt.receipt_no} issued${r.receipt.revision > 1 ? ` (R${r.receipt.revision})` : ""} — ${INR(r.receipt.total)} collected. The 2-up print sheet is open.`);
      resetPayState();
      summary.reload();
    } catch (e: any) { setPreviewErr(e.message); }
    setBusy(false);
  };

  // R1 interaction rules: Alt+P previews, Ctrl/Cmd+Enter confirms — keyboard-only
  // collection in under 30 seconds ("/" already focuses the student search).
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "p" || e.key === "P")) { e.preventDefault(); if (sel && !busy) doPreview(); }
      else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); if (sel && preview && !busy) doConfirm(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const holder = summary.data?.holder;
  const legacy = summary.data?.legacy_invoices;
  const canPreview = !!sel && lineTotal > 0 && payRows.some(p => (Number(p.amount || 0) || 0) > 0);
  const splitMismatch = Math.abs(paySum - payable) >= 0.01;

  const resultBtn = (r: any, i: number) => (
    <button key={i} onClick={() => select(r.holder_type, r.id)}
      className="flex w-full items-center justify-between gap-2 rounded-xl border border-lx-border bg-white px-3 py-2 text-left transition-all hover:border-[#B9C8EA] hover:bg-lx-soft">
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold text-lx-navy">{r.name}</span>
        <span className="block truncate text-[11px] text-slate-400">
          {r.admission_no || r.application_no} · {r.grade}{r.section ? `-${r.section}` : ""}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={cn("block text-[12px] font-semibold tabular-nums", r.pending > 0 ? "text-red-600" : "text-slate-400")}>{INR(r.pending)}</span>
        <span className="block text-[10px] text-slate-400">pending</span>
      </span>
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold text-lx-navy">Collection desk — BNR fee ledger</h2>
          <p className="text-[12.5px] text-lx-ink">Search a student or applicant, verify against the assigned heads, preview server-checked, then confirm &amp; print.</p>
        </div>
        <span className="hidden items-center gap-1.5 rounded-full border border-lx-border bg-white px-2.5 py-1 text-[11px] text-slate-400 sm:inline-flex">
          <Search className="h-3 w-3" /> Press <kbd className="rounded border border-lx-border bg-lx-soft px-1 font-mono">/</kbd> to search
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        {/* LEFT — find student */}
        <Panel title="Find student" subtitle="Name · admission no · application no · phone" className="lg:col-span-3">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={gradeId} onChange={setGradeId} placeholder="All classes"
                options={(facets.data?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
              <div ref={searchWrapRef} className="min-w-[180px] flex-1">
                <SearchInput value={q} onChange={setQ} placeholder="Search students & applicants… (min 2 chars)" />
              </div>
            </div>
            {searching && <div className="text-[12px] text-slate-400">Searching…</div>}
            {results && !searching && (
              <div className="max-h-96 space-y-1.5 overflow-y-auto lx-scroll pr-1">
                {results.students.length === 0 && results.applicants.length === 0 && (
                  <EmptyState title="No matches" description="Try a name, admission number, application number or guardian phone." icon={Search} />
                )}
                {results.students.length > 0 && <div className="px-0.5 pt-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Students</div>}
                {results.students.map(resultBtn)}
                {results.applicants.length > 0 && (
                  <div className="px-0.5 pt-2 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Applicants</div>
                )}
                {results.applicants.map((a: any, i: number) => (
                  <div key={a.id} className="space-y-1">
                    {resultBtn(a, i + 100)}
                    <div className="pl-3 text-[10.5px] text-slate-400">
                      <span className="rounded border border-violet-200 bg-violet-50 px-1 py-px font-bold text-violet-700">APP</span>
                      <span className="ml-1.5">{a.stage}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!results && (
              <div>
                <div className="mb-1.5 flex items-center justify-between px-0.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Recent</span>
                  {recent.length > 0 && (
                    <button className="text-[11px] text-lx-primary hover:underline" onClick={() => { setRecent([]); saveRecentList([]); }}>Clear</button>
                  )}
                </div>
                {recent.length === 0 ? (
                  <EmptyState title="No recent selections" description="Students you open at the desk appear here for one-click access." icon={History} />
                ) : (
                  <div className="space-y-1.5">
                    {recent.map(r => (
                      <button key={`${r.type}:${r.id}`} onClick={() => select(r.type, r.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-lx-border bg-lx-soft/40 px-3 py-2 text-left transition-all hover:border-[#B9C8EA] hover:bg-lx-soft">
                        <span className="min-w-0">
                          <span className="block truncate text-[12.5px] font-semibold text-lx-navy">{r.name}</span>
                          <span className="block truncate font-mono text-[10.5px] text-slate-400">{r.code} · {r.klass}</span>
                        </span>
                        <span className={cn("shrink-0 text-[11.5px] font-semibold tabular-nums", r.pending > 0 ? "text-red-600" : "text-slate-400")}>{INR(r.pending)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </Panel>

        {/* CENTER — profile + assigned fees */}
        <div className="space-y-3.5 lg:col-span-6">
          {!sel ? (
            <Panel title="Student fee position">
              <EmptyState title="Select a student" description="Pick a student or applicant on the left — their assigned heads, balances and receipts load here." icon={Users} />
            </Panel>
          ) : summary.loading ? (
            <Panel title="Student fee position"><LoadingSkeleton rows={5} /></Panel>
          ) : summary.error ? (
            <Panel title="Student fee position"><ErrorState message={summary.error} onRetry={summary.reload} /></Panel>
          ) : holder ? (
            <>
              <div className="rounded-2xl border border-lx-border bg-white p-4 shadow-[0_1px_2px_rgba(23,43,85,0.04)]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lx-selected text-[13px] font-bold text-lx-primary">{initialsOf(holder.name)}</span>
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-bold leading-tight text-lx-navy">{holder.name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-lx-border bg-lx-soft px-1.5 py-px font-mono text-[10.5px] text-lx-navy">{holder.code}</span>
                        <span className="text-[11.5px] text-lx-ink">{holder.class || "—"}</span>
                        <StatusChip status={holder.status?.startsWith("Applicant") ? "Pending" : holder.status || undefined} />
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {sel?.type === "student" && (
                      <Button size="sm" variant="outline" icon={Sparkles} onClick={() => setEcaOpen(true)}>Extracurricular Activities</Button>
                    )}
                    <Button size="sm" variant="outline" icon={History} onClick={() => setTxOpen(true)}>Transactions</Button>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-[12px] text-lx-ink">
                  <div>Guardian: <b className="text-lx-navy">{holder.guardian || "—"}</b></div>
                  <div>Phone: <b className="text-lx-navy">{holder.phone || "—"}</b></div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Pending</div>
                    <div className="text-[19px] font-bold tabular-nums text-lx-navy"><MoneyText screen="fee desk">{INR(totals.outstanding)}</MoneyText></div>
                  </div>
                  <div className={cn("rounded-xl border px-3 py-2", totals.overdue > 0 ? "border-red-200 bg-red-50/60" : "border-lx-border bg-lx-soft/50")}>
                    <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Overdue</div>
                    <div className={cn("text-[19px] font-bold tabular-nums", totals.overdue > 0 ? "text-red-600" : "text-lx-navy")}><MoneyText screen="fee desk">{INR(totals.overdue)}</MoneyText></div>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setRefundOpen(true)}>Refund (G05)</Button>
                  <Button size="sm" variant="outline" onClick={() => setFamilyOpen(true)}>Family desk (W7)</Button>
                  <Button size="sm" variant="outline" onClick={() => setLinkOpen(true)}>Payment link (W13)</Button>
                </div>
              </div>

            </>
          ) : (
            <Panel title="Student fee position"><ErrorState message="Holder not found — it may have been removed." onRetry={summary.reload} /></Panel>
          )}
        </div>

        {/* RIGHT — payment */}
        <Panel title="Payment" subtitle="Split across modes · server-verified before posting" className="lg:col-span-3">
          {!sel ? (
            <EmptyState title="No student selected" description="The payment panel activates once a holder is selected." icon={IndianRupee} />
          ) : (
            <div className="space-y-3">
              {confirmMsg && <Banner tone="success">{confirmMsg}</Banner>}
              {previewErr && (
                <Banner tone="danger" title="Cannot issue this receipt">
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {previewErr.split(" · ").map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </Banner>
              )}
              <Field label="Receipt date" hint="Posting is blocked on locked days (DAY_LOCKED).">
                <input type="date" className={inputCls} value={receiptDate} onChange={e => setReceiptDate(e.target.value)} />
              </Field>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-lx-border bg-lx-soft/30 px-3 py-2 text-[12px]">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={allowAdvance} onChange={e => setAllowAdvance(e.target.checked)} className="h-3.5 w-3.5 accent-[#3048B8]" />
                  <span className="text-lx-ink">Allow advance (G04) — excess held as credit against next dues</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={manualBook} onChange={e => setManualBook(e.target.checked)} className="h-3.5 w-3.5 accent-[#3048B8]" />
                  <span className="text-lx-ink">Manual receipt book (G11) — outage entry</span>
                </label>
                {manualBook && (
                  <span className="flex items-center gap-1.5">
                    <input className={cn(inputCls, "w-24 py-1 text-[12px]")} placeholder="Book no." value={manualNo} onChange={e => setManualNo(e.target.value)} />
                    <input className={cn(inputCls, "w-20 py-1 text-[12px]")} placeholder="Page" value={manualPage} onChange={e => setManualPage(e.target.value)} />
                  </span>
                )}
              </div>
              <div className="space-y-2 rounded-xl border border-lx-border bg-lx-soft/30 p-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Discount (FEE-04)</div>
                <Select value={discountId} onChange={onDiscountChange} className="w-full"
                  options={[
                    { value: "", label: "No discount" },
                    ...(discounts.data?.discounts || []).filter((d: any) => d.active).map((d: any) => ({
                      value: String(d.id),
                      label: `${d.name} (${d.kind === "percent" ? `${d.value}%` : INR(d.value)})`,
                    })),
                    { value: "adhoc", label: "Ad-hoc / manual" },
                  ]} />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Amount" error={dAmt > (totals.outstanding || 0) + 0.01 ? "Exceeds outstanding balance" : undefined}>
                    <input type="number" min={0} step="0.01" value={discountAmount} onChange={e => setDiscountAmount(e.target.value)}
                      readOnly={selectedMaster?.kind === "percent"} placeholder="0"
                      className={cn(inputCls, selectedMaster?.kind === "percent" && "bg-slate-50 text-slate-500")} />
                  </Field>
                  <Field label="Remarks" required={dAmt > 0} hint="mandatory per FEE-04"
                    error={dAmt > 0 && !discountRemarks.trim() ? "Required when discount > 0" : undefined}>
                    <input className={inputCls} value={discountRemarks} onChange={e => setDiscountRemarks(e.target.value)} placeholder="e.g. Sibling 5% — approved by Principal" />
                  </Field>
          

      </div>
                {selectedMaster?.kind === "percent" && (
                  <div className="text-[11px] text-slate-400">Computed from the master ({selectedMaster.value}% of the selected heads) — the server re-derives it on confirm.</div>
                )}
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Payment split</div>
                <PaymentRowsEditor rows={payRows} setRows={setPayRows} modes={summary.data?.modes || PAY_MODES} bankAccounts={bankAccounts} />
              </div>
              <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2 text-[12.5px]">
                <div className="flex justify-between text-lx-ink"><span>Heads total</span><span className="tabular-nums">{INR(lineTotal)}</span></div>
                <div className="flex justify-between text-lx-ink"><span>Discount</span><span className="tabular-nums">− {INR(dAmt)}</span></div>
                <div className="flex justify-between border-t border-lx-border/70 pt-1 font-bold text-lx-navy"><span>Payable</span><span className="tabular-nums">{INR(payable)}</span></div>
                <div className="flex justify-between text-lx-ink"><span>Balance after</span><span className="tabular-nums">{preview ? INR(preview.balance_after) : "—"}</span></div>
                {splitMismatch && lineTotal > 0 && (
                  <div className={cn("mt-1 flex justify-between font-semibold", "text-red-600")}>
                    <span>Payments entered</span><span className="tabular-nums">{INR(paySum)}</span>
                  </div>
                )}
                {splitMismatch && lineTotal > 0 && <div className="mt-0.5 text-[11px] text-red-600">The payment split must equal the payable.</div>}
              </div>
              <Field label="Receipt remarks">
                <input className={inputCls} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Optional note printed on the receipt" />
              </Field>
              <div className="flex flex-col gap-2">
                <Button variant="outline" icon={Eye} disabled={!canPreview || busy} onClick={doPreview}>
                  {busy && !preview ? "Checking…" : "Preview receipt"}
                </Button>
                <Button variant="primary" icon={Printer} disabled={!preview || busy || splitMismatch} onClick={doConfirm}>
                  {busy && preview ? "Posting…" : "Confirm & Print"}
                </Button>
                {!preview && canPreview && !previewErr && <p className="text-center text-[11px] text-slate-400">Run a preview first — the server validates balances, UTRs and the split before confirming.</p>}
              </div>
            </div>
          )}
        </Panel>
      </div>

      {/* FULL-WIDTH — assigned fees by head (all columns visible at any width) */}
      {holder && (
        <>
        <Panel title="Assigned fees" className="mt-0" subtitle="Check a head to pay — the amount defaults to its balance and is clamped to it">
                {heads.length === 0 ? (
                  <EmptyState title="No fee assigned" description="Nothing assigned for this academic year yet — use the Fee Assignment tab (structures) first." icon={BookOpen} />
                ) : (
                  <div className="overflow-x-auto lx-scroll">
                  <DataTable rows={heads} rowKey={h => h.fee_head_id} columns={[
                    {
                      key: "chk", label: "", render: h => (
                        <input type="checkbox" className="h-4 w-4 accent-[#3048B8]" aria-label={`Select ${h.head}`}
                          disabled={h.balance <= 0.009}
                          checked={!!payChecks[h.fee_head_id]}
                          onChange={e => toggleHead(h, e.target.checked)} />
                      ),
                    },
                    {
                      key: "head", label: "Fee head", render: h => (
                        <span className="font-medium">{h.head}
                          <span className="block font-mono text-[10px] text-slate-400">{h.code}</span>
                          {h.discount > 0 && <span className="mt-0.5 block text-[10px] font-semibold text-emerald-700">disc − {money(h.discount)}</span>}
                        </span>
                      ),
                    },
                    { key: "assigned", label: "Assigned", className: "text-right whitespace-nowrap", render: h => money(h.assigned) },
                    { key: "paid", label: "Paid", className: "text-right whitespace-nowrap", render: h => money(h.paid) },
                    {
                      key: "balance", label: "Balance", className: "text-right whitespace-nowrap", render: h => (
                        <span className={cn("font-semibold tabular-nums", h.balance > 0 ? (h.overdue > 0 ? "text-red-600" : "text-lx-navy") : "text-slate-400")}>{money(h.balance)}</span>
                      ),
                    },
                    { key: "due_date", label: "Due", className: "whitespace-nowrap", render: h => shortDate(h.due_date) },
                    {
                      key: "pay", label: "Pay now", className: "text-right", render: h => (
                        <input type="number" min={0} max={h.balance} step="0.01" disabled={!payChecks[h.fee_head_id] || h.balance <= 0.009}
                          value={payLines[h.fee_head_id] ?? ""} onChange={e => setHeadAmount(h, e.target.value)}
                          aria-label={`Pay now amount for ${h.head}`} placeholder="0"
                          className={cn(inputCls, "h-8 w-28 px-2 text-right disabled:bg-slate-50 disabled:text-slate-400")} />
                      ),
                    },
                  ]} />
                  </div>
                )}
                {legacy && Number(legacy.outstanding) > 0 && (
                  <div className="mt-3 rounded-xl border border-dashed border-lx-border bg-slate-50 px-3.5 py-2.5 text-[12px] text-lx-ink">
                    <div className="font-semibold text-lx-navy">Legacy invoices (Finance v1)</div>
                    <div className="mt-0.5">Billed {INR(legacy.billed)} · Outstanding <b className="text-red-600">{INR(legacy.outstanding)}</b> · {legacy.open_invoices} open invoice(s)</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">These predate the BNR fee ledger — collect them via the existing Invoices tab.</div>
                  </div>
                )}
              </Panel>
        </>
      )}

      {/* Task 65: ECA collect modal — activity fees never touch this desk's fee ledger */}
      {sel?.type === "student" && (
        <EcaCollectModal studentId={sel.id} open={ecaOpen} onClose={() => setEcaOpen(false)} onDone={() => summary.reload()} />
      )}

      {/* transactions modal — receipts for this holder */}
      <Modal open={txOpen} onClose={() => setTxOpen(false)} wide eyebrow="BNR fee ledger"
        title={holder ? `Transactions — ${holder.name}` : "Transactions"}
        footer={<Button variant="outline" onClick={() => setTxOpen(false)}>Close</Button>}>
        {summary.loading ? <LoadingSkeleton rows={4} /> : (
          <DataTable rows={(summary.data?.receipts || []) as BnrReceiptRow[]} rowKey={r => r.id} columns={[
            {
              key: "receipt_no", label: "Receipt", render: r => (
                <span className="whitespace-nowrap">
                  <span className="font-mono text-[11.5px] text-lx-navy">{r.receipt_no}</span>
                  {r.revision > 1 && <span className="ml-1 rounded border border-amber-300 bg-amber-50 px-1 text-[9.5px] font-bold text-amber-700">R{r.revision}</span>}
                  <span className="block text-[10.5px] text-slate-400">{r.receipt_date}</span>
                </span>
              ),
            },
            {
              key: "lines", label: "Heads", render: r => (
                <span className="text-[11.5px] text-lx-ink">
                  {(r.lines || []).map((l: any) => `${l.head} ${INR(l.amount)}`).join(" · ") || "—"}
                </span>
              ),
            },
            { key: "total", label: "Total", className: "text-right", render: r => <span className="font-semibold tabular-nums">{INR(r.total)}</span> },
            { key: "modes", label: "Mode(s)", render: r => r.modes || "—" },
            { key: "status", label: "Status", render: r => <StatusChip status={cap(r.status)} /> },
            { key: "act", label: "Actions", className: "text-right", render: r => <ReceiptRowActions row={r} onDone={() => summary.reload()} /> },
          ]} empty={<EmptyState title="No receipts yet" description="Confirmed collections for this holder appear here." icon={ReceiptIndianRupee} />} />
        )}
      </Modal>

      {/* 2-up print preview (pre-confirm preview and confirmed receipt) */}
      <DocPreview open={!!printDoc} onClose={() => setPrintDoc(null)}
        title={printDoc?.previewMode
          ? `Receipt preview — ${printDoc.data.receipt.holder?.name || ""}`
          : `Receipt ${printDoc?.data.receipt.receipt_no || ""} — 2-up print`}
        meta={printDoc ? [
          printDoc.data.receipt.holder?.class || "",
          INR(printDoc.data.receipt.total),
          printDoc.data.receipt.revision > 1 ? `R${printDoc.data.receipt.revision}` : "",
        ].filter(Boolean) : []}
        pages={printDoc ? [<Receipt2Up key="rc" data={printDoc.data} preview={printDoc.previewMode} />] : []}
        footerNote={printDoc?.previewMode
          ? "Pre-confirm preview — the receipt number is allocated only when you Confirm & Print."
          : "One A4 sheet, two copies — Student Copy + UPI / Office Copy — separated by a cut line."} />
      <RefundModal holder={holder || sel || null} open={refundOpen} onClose={() => setRefundOpen(false)} onDone={m => { setConfirmMsg(m); summary.reload(); }} />
      <FamilyDeskModal holder={holder || sel || null} open={familyOpen} onClose={() => setFamilyOpen(false)} onDone={m => { setConfirmMsg(m); summary.reload(); }} />
      <BnrPaymentLinkModal holder={holder || sel || null} open={linkOpen} onClose={() => setLinkOpen(false)} onDone={() => summary.reload()} />
    </div>
  );
}

/* ============================ fee assignment (tab "assignment", FEE-01) ============================ */

export function BnrFeeAssignmentTab() {
  const facets = useApi<any>("/api/students/facets");
  const [gradeId, setGradeId] = React.useState("");
  const [sectionId, setSectionId] = React.useState("");
  const [prev, setPrev] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [fineOpen, setFineOpen] = React.useState(false);
  const [migOpen, setMigOpen] = React.useState(false);
  const [finePerDay, setFinePerDay] = React.useState("5");
  const [fineCap, setFineCap] = React.useState("25");
  const [finePrev, setFinePrev] = React.useState<any>(null);
  const [cfPrev, setCfPrev] = React.useState<any>(null);
  /* G03 — late fine by policy: preview first, then apply (waiver via the desk discount flow) */
  const previewFine = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/fees/apply-late-fine", { method: "POST",
        body: JSON.stringify({ per_day: Number(finePerDay), cap: Number(fineCap), dry_run: true, ...(gradeId ? { grade_id: Number(gradeId) } : {}) }) });
      setFinePrev(r);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const applyFine = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/fees/apply-late-fine", { method: "POST",
        body: JSON.stringify({ per_day: Number(finePerDay), cap: Number(fineCap), ...(gradeId ? { grade_id: Number(gradeId) } : {}) }) });
      setMsg(`Late fine applied — ${r.fines_created} charge(s) under the Late Fine head, ${INR(r.total)} total (G03).`);
      setFineOpen(false); setFinePrev(null);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  /* G02/A20 — previous-year dues carry forward into the Arrears head (dry-run first) */
  const previewCarryForward = async () => {
    setBusy(true); setErr(""); setCfPrev(null);
    try { setCfPrev(await api<any>("/api/bnr/fees/carry-forward", { method: "POST", body: JSON.stringify({ dry_run: true }) })); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const applyCarryForward = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/fees/carry-forward", { method: "POST", body: JSON.stringify({}) });
      setMsg(`Carry-forward complete — ${r.students} students moved to the Arrears head for ${r.to_ay}, ${INR(r.total_outstanding)} total (A20).`);
      setCfPrev(null);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const [msg, setMsg] = React.useState("");
  const sections = (facets.data?.sections || []).filter((s: any) => !gradeId || String(s.grade_id) === gradeId);
  const gradeName = (facets.data?.grades || []).find((g: any) => String(g.id) === gradeId)?.name;

  const doPreview = async () => {
    setBusy(true); setErr(""); setMsg(""); setPrev(null);
    try {
      const r = await api<any>("/api/bnr/fee-assignment/preview", {
        method: "POST",
        body: JSON.stringify({ grade_id: Number(gradeId), ...(sectionId ? { section_id: Number(sectionId) } : {}) }),
      });
      setPrev(r);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const doCommit = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/fee-assignment/commit", {
        method: "POST",
        body: JSON.stringify({ grade_id: Number(gradeId), ...(sectionId ? { section_id: Number(sectionId) } : {}) }),
      });
      setMsg(`Fee assigned to ${r.students} student(s) — ${r.created} new assignment(s) created, ${r.skipped} skipped (already assigned).`);
      setPrev(null);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <Panel title="Fee assignment" subtitle="Dry-run the active structures for a class, then commit — existing assignments are never duplicated"
      actions={<>
        {/* G01/W14 go-live import · G02/G03 fee policies (P3) — preview-first, always */}
        <Button size="sm" variant="outline" onClick={() => setMigOpen(true)}>Go-live import…</Button>
        <Button size="sm" variant="outline" onClick={() => setFineOpen(true)}>Late fine…</Button>
        <Button size="sm" variant="outline" onClick={previewCarryForward}>Carry forward…</Button>

        <Select value={gradeId} onChange={v => { setGradeId(v); setSectionId(""); setPrev(null); }} placeholder="Select grade…"
          options={(facets.data?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
        <Select value={sectionId} onChange={v => { setSectionId(v); setPrev(null); }} placeholder="All sections"
          options={sections.map((s: any) => ({ value: String(s.id), label: `${gradeName || ""} — Section ${s.name}` }))} />
        <Button variant="primary" size="sm" icon={Eye} disabled={!gradeId || busy} onClick={doPreview}>{busy && !prev ? "Running…" : "Preview"}</Button>
      </>}>
      <div className="space-y-3">
        {err && <Banner tone="danger" title="Assignment blocked">{err}</Banner>}
        {msg && <Banner tone="success" title="Committed">{msg}</Banner>}
        {!prev && !err && !msg && (
          <EmptyState title="Pick a grade to dry-run" description="The preview lists the heads from the grade's active fee structure(s), the per-student total and the grand total for the class — nothing is posted until you assign." icon={Users} />
        )}
        {prev && (
          <>
            <Banner tone="info" title={`Dry run — ${prev.count} active student(s) in ${gradeName || "grade"}${sectionId ? ` · Section ${sections.find((s: any) => String(s.id) === sectionId)?.name || ""}` : " · all sections"}`}>
              Each student would receive the heads below (academic-year assignments with the structure's due dates). Already-assigned heads are skipped on commit.
            </Banner>
            <DataTable rows={prev.heads || []} columns={[
              { key: "head", label: "Fee head", render: h => <span className="font-medium">{h.head}</span> },
              { key: "amount", label: "Amount / student", className: "text-right", render: h => INR(h.amount) },
            ]} empty={<EmptyState title="No heads in the structure" />} />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Per student</div>
                <div className="text-[17px] font-bold tabular-nums text-lx-navy">{INR(prev.per_student)}</div>
              </div>
              <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Students affected</div>
                <div className="text-[17px] font-bold text-lx-navy">{prev.count}</div>
              </div>
              <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Grand total (dry run)</div>
                <div className="text-[17px] font-bold tabular-nums text-lx-navy">{INR(prev.total)}</div>
              </div>
            </div>
            <div className="flex justify-end">
              <Button variant="primary" icon={CheckCircle2} disabled={busy || !prev.count} onClick={doCommit}>
                {busy ? "Assigning…" : `Assign to ${prev.count} student${prev.count === 1 ? "" : "s"}`}
              </Button>
            </div>
          </>
        )}
      </div>
      <Modal open={fineOpen} onClose={() => { setFineOpen(false); setFinePrev(null); }} title="Late fine by policy" eyebrow="G03 · preview first — waiver via the desk discount flow"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => { setFineOpen(false); setFinePrev(null); }}>Close</Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={previewFine}>Preview</Button>
          <Button variant="primary" size="sm" disabled={busy || !finePrev || (finePrev.fines || []).length === 0} onClick={applyFine}>Apply {finePrev ? `(${(finePrev.fines || []).length})` : ""}</Button>
        </>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`Fine per day (${CUR()})`} required><input type="number" min="1" value={finePerDay} onChange={e => setFinePerDay(e.target.value)} className={inputCls} /></Field>
          <Field label={`Cap per head (${CUR()})`}><input type="number" min="0" value={fineCap} onChange={e => setFineCap(e.target.value)} className={inputCls} /></Field>
        </div>
        {finePrev && (
          <div className="mt-3 rounded-xl border border-lx-border bg-lx-soft/40 px-3 py-2 text-[12.5px]">
            <b className="text-lx-navy">{finePrev.students} students</b> would be fined <b className="text-lx-navy">{INR(finePrev.total)}</b> under the Late Fine head{gradeId ? ` (${gradeName})` : " (all grades)"}.
            {(finePrev.fines || []).slice(0, 5).map((f: any, idx: number) => (
              <div key={idx} className="text-[11.5px] text-slate-500">{f.student} — {f.head}: {INR(f.fine)} ({f.days} days)</div>
            ))}
          </div>
        )}
      </Modal>
      <Modal open={!!cfPrev} onClose={() => setCfPrev(null)} title="Carry forward previous-year dues" eyebrow="G02/A20 · unpaid dues move to the Arrears head at rollover"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setCfPrev(null)}>Close</Button>
          <Button variant="primary" size="sm" disabled={busy || !cfPrev?.students} onClick={applyCarryForward}>Move {cfPrev?.students || 0} students</Button>
        </>}>
        {cfPrev && (
          <div className="space-y-2 text-[12.5px]">
            <div className="rounded-xl border border-lx-border bg-lx-soft/40 px-3 py-2">
              <div className="text-lx-ink">AY <b>{cfPrev.from_ay}</b> → <b>{cfPrev.to_ay}</b></div>
              <div className="mt-1 text-lx-navy"><b>{cfPrev.students}</b> students with <b>{INR(cfPrev.total_outstanding)}</b> outstanding would move to the Arrears head.</div>
              {Object.entries(cfPrev.by_grade || {}).slice(0, 6).map(([g, v]: any) => (
                <div key={g} className="text-[11.5px] text-slate-500">{g}: {v.students} students · {INR(v.outstanding)}</div>
              ))}
            </div>
            <p className="text-[11.5px] text-slate-400">Old-year assignments close as carried-forward; the Arrears head opens with the same outstanding, so balances never change.</p>
          </div>
        )}
      </Modal>
      <MigrationModal open={migOpen} onClose={() => setMigOpen(false)} onDone={m => { setMsg(m); setErr(""); }} />
    </Panel>
  );
}

/* ============================ fee heads master (FEE-05, structures sub-tab) ============================ */

export function BnrFeeHeadsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/bnr/fee-heads");
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", code: "", type: "Recurring" });
  const [err, setErr] = React.useState("");
  const [rowErr, setRowErr] = React.useState<{ id: number; msg: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const create = async () => {
    setBusy(true); setErr("");
    try {
      await api<any>("/api/bnr/fee-heads", { method: "POST", body: JSON.stringify(form) });
      setOpen(false); setForm({ name: "", code: "", type: "Recurring" }); reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const toggle = async (h: any) => {
    setRowErr(null);
    try {
      await api<any>(`/api/bnr/fee-heads/${h.id}`, { method: "PATCH", body: JSON.stringify({ active: h.active ? 0 : 1 }) });
      reload();
    } catch (e: any) { setRowErr({ id: h.id, msg: e.message }); }
  };

  return (
    <Panel title="Fee heads" subtitle="The single master used by structures, assignments and receipts"
      actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => { setErr(""); setOpen(true); }}>New fee head</Button>}>
      {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {rowErr && <Banner tone="danger" title="Cannot change this head">{rowErr.msg}</Banner>}
          <DataTable rows={data?.heads || []} rowKey={h => h.id} columns={[
            { key: "code", label: "Code", render: h => <span className="font-mono text-[11.5px]">{h.code}</span> },
            { key: "name", label: "Name", render: h => <span className="font-medium">{h.name}</span> },
            { key: "type", label: "Type", render: h => <span className="rounded-md border border-lx-border bg-lx-soft px-1.5 py-px text-[10.5px] font-medium text-lx-ink">{h.type || "—"}</span> },
            { key: "postings", label: "Active postings", className: "text-right", render: h => <span className="tabular-nums">{h.postings ?? 0}</span> },
            { key: "is_refundable", label: "Refundable", render: h => h.is_refundable ? "Yes" : "No" },
            {
              key: "active", label: "Status", render: h => (
                <Button size="sm" variant={h.active ? "soft" : "outline"} icon={h.active ? LockOpen : Lock}
                  onClick={() => toggle(h)} title={h.active ? "Deactivate" : "Activate"}>
                  {h.active ? "Active" : "Inactive"}
                </Button>
              ),
            },
          ]} empty={<EmptyState title="No fee heads" />} />
        </>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New fee head" eyebrow="Master · FEE-05"
        footer={<>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" disabled={!form.name.trim() || !form.code.trim() || busy} onClick={create}>{busy ? "Saving…" : "Create head"}</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Transport Fee" /></Field>
          <Field label="Code" required hint="Short unique code, e.g. TRN"><input className={cn(inputCls, "font-mono uppercase")} value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. TRN" /></Field>
          <Field label="Type" required>
            <Select value={form.type} onChange={v => setForm({ ...form, type: v })} className="w-full" options={FEE_HEAD_TYPES.map(t => ({ value: t, label: t }))} />
          </Field>
        </div>
        <p className="mt-3 text-[11.5px] text-slate-400">Heads with active postings cannot be deactivated — settle or cancel the assignments first (FEE-05).</p>
      </Modal>
    </Panel>
  );
}

/* ============================ discounts master (FEE-04, structures sub-tab) ============================ */

export function BnrDiscountsTab() {
  const { data, loading, error, reload } = useApi<any>("/api/bnr/discounts");
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", kind: "percent", value: "", max_without_approval: "" });
  const [err, setErr] = React.useState("");
  const [rowErr, setRowErr] = React.useState<{ id: number; msg: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const create = async () => {
    setBusy(true); setErr("");
    try {
      await api<any>("/api/bnr/discounts", {
        method: "POST",
        body: JSON.stringify({
          name: form.name, kind: form.kind, value: Number(form.value),
          ...(form.max_without_approval ? { max_without_approval: Number(form.max_without_approval) } : {}),
        }),
      });
      setOpen(false); setForm({ name: "", kind: "percent", value: "", max_without_approval: "" }); reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const toggle = async (d: any) => {
    setRowErr(null);
    try {
      await api<any>(`/api/bnr/discounts/${d.id}`, { method: "PATCH", body: JSON.stringify({ active: d.active ? 0 : 1 }) });
      reload();
    } catch (e: any) { setRowErr({ id: d.id, msg: e.message }); }
  };

  return (
    <Panel title="Discounts" subtitle="Masters usable at the desk — remarks are mandatory on every grant (FEE-04)"
      actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => { setErr(""); setOpen(true); }}>New discount</Button>}>
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {rowErr && <Banner tone="danger" title="Cannot change this discount">{rowErr.msg}</Banner>}
          <DataTable rows={data?.discounts || []} rowKey={d => d.id} columns={[
            { key: "name", label: "Name", render: d => <span className="font-medium">{d.name}</span> },
            { key: "kind", label: "Kind", render: d => <span className="rounded-md border border-lx-border bg-lx-soft px-1.5 py-px text-[10.5px] font-medium text-lx-ink">{d.kind}</span> },
            { key: "value", label: "Value", className: "text-right", render: d => d.kind === "percent" ? `${d.value}%` : INR(d.value) },
            { key: "max_without_approval", label: "Approval-free limit", className: "text-right", render: d => INR(d.max_without_approval) },
            {
              key: "active", label: "Status", render: d => (
                <Button size="sm" variant={d.active ? "soft" : "outline"} icon={d.active ? LockOpen : Lock} onClick={() => toggle(d)}>
                  {d.active ? "Active" : "Inactive"}
                </Button>
              ),
            },
          ]} empty={<EmptyState title="No discounts" description="Create masters like Sibling 5% or a flat merit scholarship — they appear at the collection desk." />} />
        </>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New discount" eyebrow="Master · FEE-04"
        footer={<>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" disabled={!form.name.trim() || !(Number(form.value) > 0) || busy} onClick={create}>{busy ? "Saving…" : "Create discount"}</Button>
        </>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Sibling 5%" /></Field>
          <Field label="Kind" required>
            <Select value={form.kind} onChange={v => setForm({ ...form, kind: v })} className="w-full"
              options={[{ value: "percent", label: "Percent (%)" }, { value: "flat", label: `Flat (${CUR()})` }]} />
          </Field>
          <Field label="Value" required hint={form.kind === "percent" ? "Percent of the selected heads" : "Flat rupee amount"}>
            <input type="number" min={0} step="0.01" className={inputCls} value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} placeholder={form.kind === "percent" ? "e.g. 5" : "e.g. 2000"} />
          </Field>
          <Field label="Approval-free limit" hint={`Grants above this need approval (default ${CUR()}5,000)`}>
            <input type="number" min={0} step="0.01" className={inputCls} value={form.max_without_approval} onChange={e => setForm({ ...form, max_without_approval: e.target.value })} placeholder="5000" />
          </Field>
        </div>
      </Modal>
    </Panel>
  );
}

/* ============================ bank & cash (route finance:bnr-bank, FIN-01..03 + REP-04..06) ============================ */

function AccountLedgerModal({ accId, accLabel, open, onClose }: { accId: string; accLabel: string; open: boolean; onClose: () => void }) {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const qs = [from && `from=${from}`, to && `to=${to}`].filter(Boolean).join("&");
  const { data, loading, error, reload } = useApi<any>(open ? `/api/bnr/finance/accounts/${accId}/ledger${qs ? "?" + qs : ""}` : null, [open, accId, qs]);
  const ledger: any[] = data?.ledger || [];
  const exportCsvRows = () => {
    exportCsv(`${accLabel.replace(/[^\w-]+/g, "-").toLowerCase()}-ledger${from ? "-" + from : ""}${to ? "-to-" + to : ""}.csv`, [
      ["Voucher", "Kind", "Date", "Narration", "Mode", "Debit", "Credit", "Balance", "Status", "Posted by"],
      ...ledger.map(x => [x.voucher_no, x.kind, x.date, x.narration, x.mode || "", x.debit, x.credit, x.balance, x.status, x.posted_by]),
    ]);
  };
  return (
    <Modal open={open} onClose={onClose} wide eyebrow="Account ledger" title={`${accLabel} — running balance`}
      footer={<>
        <Button variant="outline" size="sm" icon={FileDown} disabled={!ledger.length} onClick={exportCsvRows}>Export CSV</Button>
        <Button variant="outline" onClick={onClose}>Close</Button>
      </>}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label="From date" className={cn(inputCls, "w-[140px]")} />
        <input type="date" value={to} onChange={e => setTo(e.target.value)} aria-label="To date" className={cn(inputCls, "w-[140px]")} />
        {(from || to) && <Button variant="ghost" size="sm" onClick={() => { setFrom(""); setTo(""); }}>Clear</Button>}
        <span className="ml-auto text-[12.5px] text-lx-ink">
          Opening <b className="text-lx-navy">{money(data?.opening)}</b> · Closing <b className="text-lx-navy">{money(data?.closing)}</b>
        </span>
      </div>
      {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <DataTable rows={ledger} rowKey={(r, i) => `${r.voucher_no}-${i}`} columns={[
          { key: "voucher_no", label: "Voucher", render: r => <span className="font-mono text-[11px]">{r.voucher_no}</span> },
          { key: "kind", label: "Kind", render: r => <span className="rounded-md border border-lx-border bg-lx-soft px-1.5 py-px text-[10.5px] font-medium text-lx-ink">{r.kind}</span> },
          { key: "date", label: "Date" },
          { key: "narration", label: "Narration", render: r => <span className="text-[11.5px]">{r.narration}</span> },
          { key: "debit", label: "In", className: "text-right", render: r => r.debit > 0 ? <span className="tabular-nums text-emerald-700">{INR(r.debit)}</span> : "—" },
          { key: "credit", label: "Out", className: "text-right", render: r => r.credit > 0 ? <span className="tabular-nums text-red-600">{INR(r.credit)}</span> : "—" },
          { key: "balance", label: "Balance", className: "text-right", render: r => <span className="font-semibold tabular-nums">{INR(r.balance)}</span> },
          { key: "posted_by", label: "Posted by", render: r => r.posted_by || "—" },
          { key: "doc", label: "", className: "text-right", render: r => <PreviewDocButton type="voucher" no={r.voucher_no} compact /> },
        ]} empty={<EmptyState title="No entries in this period" />} />
      )}
    </Modal>
  );
}

function AddBankAccountModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [form, setForm] = React.useState({ name: "", bank: "", number_masked: "", ifsc: "", branch: "", opening_balance: "", opening_date: todayIso() });
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setErr(""); } }, [open]);
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/finance/accounts", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          ...(form.opening_balance !== "" ? { opening_balance: Number(form.opening_balance) } : {}),
        }),
      });
      onDone(`Bank account added — ${r.account.bank} ${r.account.name} (${r.account.masked}).`);
      setForm({ name: "", bank: "", number_masked: "", ifsc: "", branch: "", opening_balance: "", opening_date: todayIso() });
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const valid = form.name.trim() && form.bank.trim() && form.number_masked.trim();
  return (
    <Modal open={open} onClose={onClose} title="Add bank account" eyebrow="Bank & cash · FIN-02"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!valid || busy} onClick={submit}>{busy ? "Creating…" : "Add account"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Account name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Operations A/c" /></Field>
        <Field label="Bank" required><input className={inputCls} value={form.bank} onChange={e => setForm({ ...form, bank: e.target.value })} placeholder="e.g. ICICI Bank" /></Field>
        <Field label="Masked number" required hint="Store only the masked form, e.g. XXXXXX1234">
          <input className={cn(inputCls, "font-mono")} value={form.number_masked} onChange={e => setForm({ ...form, number_masked: e.target.value })} placeholder="XXXXXX1234" />
        </Field>
        <Field label="IFSC"><input className={cn(inputCls, "font-mono uppercase")} value={form.ifsc} onChange={e => setForm({ ...form, ifsc: e.target.value.toUpperCase() })} placeholder="ICIC0001234" /></Field>
        <Field label="Branch"><input className={inputCls} value={form.branch} onChange={e => setForm({ ...form, branch: e.target.value })} placeholder="e.g. MG Road" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Opening balance" hint="0 if none"><input type="number" min={0} step="0.01" className={inputCls} value={form.opening_balance} onChange={e => setForm({ ...form, opening_balance: e.target.value })} placeholder="0" /></Field>
          <Field label="Opening date"><input type="date" className={inputCls} value={form.opening_date} onChange={e => setForm({ ...form, opening_date: e.target.value })} /></Field>
        </div>
      </div>
      <p className="mt-3 text-[11.5px] text-slate-400">A ledger account is created automatically and any opening balance is posted through the engine as a balanced journal.</p>
    </Modal>
  );
}

function FundTransferModal({ open, onClose, onDone, balances }: { open: boolean; onClose: () => void; onDone: (msg: string) => void; balances: any }) {
  const [from, setFrom] = React.useState("cash");
  const [to, setTo] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(todayIso());
  const [reference, setReference] = React.useState("");
  const [slipNo, setSlipNo] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const opts = [
    { value: "cash", label: "Cash in Hand" },
    ...(balances?.banks || []).map((b: any) => ({ value: String(b.id), label: `${b.name} ${b.masked}` })),
  ];
  // G14: a cash deposit to bank carries the deposit slip number (Day Sheet ↔ bank statement)
  const isCashDeposit = from === "cash" && !!to && to !== "cash";
  React.useEffect(() => {
    if (open) { setErr(""); setFrom("cash"); setTo(opts[1]?.value || ""); setAmount(""); setDate(todayIso()); setReference(""); setSlipNo(""); }
  }, [open]);
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/finance/transfers", {
        method: "POST",
        body: JSON.stringify({ from, to, amount: Number(amount), date, reference: reference || undefined, slip_no: slipNo || undefined }),
      });
      onDone(`Transfer posted — ${r.transfer.voucher_no} · ${r.transfer.from} → ${r.transfer.to} · ${INR(r.transfer.amount)}${r.transfer.slip_no ? ` · slip ${r.transfer.slip_no}` : ""}.`);
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Fund transfer" eyebrow="Contra · FIN-03"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={ArrowLeftRight} disabled={!to || !(Number(amount) > 0) || from === to || busy || (isCashDeposit && !slipNo.trim())} onClick={submit}>{busy ? "Posting…" : "Post transfer"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="From" required>
          <Select value={from} onChange={setFrom} className="w-full" options={opts} />
        </Field>
        <Field label="To" required>
          <Select value={to} onChange={setTo} className="w-full" options={opts} placeholder="Select account…" />
        </Field>
        <Field label="Amount" required><input type="number" min={0} step="0.01" className={inputCls} value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 20000" /></Field>
        <Field label="Date"><input type="date" className={inputCls} value={date} onChange={e => setDate(e.target.value)} /></Field>
        {isCashDeposit && (
          <div className="sm:col-span-2">
            <Field label="Deposit slip no." required hint="G14 — the slip number ties the contra to the bank statement">
              <input className={cn(inputCls, "font-mono")} value={slipNo} onChange={e => setSlipNo(e.target.value)} placeholder="e.g. SLIP-7781" />
            </Field>
          </div>
        )}
        <div className="sm:col-span-2">
          <Field label="Reference" hint="Optional narration, e.g. Cash deposit — Nov collection sweep">
            <input className={inputCls} value={reference} onChange={e => setReference(e.target.value)} placeholder="e.g. Cash deposit — Nov collection sweep" />
          </Field>
        </div>
      </div>
      <p className="mt-3 text-[11.5px] text-slate-400">Posts a contra voucher — money moves between cash and bank; no income or expense is recognised.</p>
    </Modal>
  );
}

function DaySheetPanel() {
  const [day, setDay] = React.useState(todayIso());
  const sheet = useApi<any>(`/api/bnr/finance/day-sheet?date=${day}`, [day]);
  const [denom, setDenom] = React.useState<Record<string, string>>({});
  const [counted, setCounted] = React.useState("");
  const [varianceReason, setVarianceReason] = React.useState("");
  const [closeErr, setCloseErr] = React.useState("");
  const [closeMsg, setCloseMsg] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [reopenOpen, setReopenOpen] = React.useState(false);
  const [reopenReason, setReopenReason] = React.useState("");
  const [reopenErr, setReopenErr] = React.useState("");
  // W3 — Day Sheet summary to the Principal/Owner after Close & Lock (preview → send, once)
  const [summary, setSummary] = React.useState<{ message: any; note?: string; close: any } | null>(null);
  const [summaryErr, setSummaryErr] = React.useState("");
  const summaryPreview = async () => {
    setSummaryErr(""); setSummary(null);
    try { setSummary(await api<any>(`/api/bnr/finance/day-close/${day}/summary-preview`, { method: "POST", body: "{}" })); }
    catch (e: any) { setSummaryErr(e.message); }
  };
  const summarySend = async () => {
    setBusy(true); setSummaryErr("");
    try {
      const r = await api<any>(`/api/bnr/finance/day-close/${day}/summary-send`, { method: "POST", body: "{}" });
      setCloseMsg(`Day Sheet summary sent to ${r.recipients.join(", ")} via ${r.message.channels}.`);
      setSummary(null); sheet.reload();
    } catch (e: any) { setSummaryErr(e.message); }
    setBusy(false);
  };

  const cash = sheet.data?.cash;
  const close = sheet.data?.close;
  const isClosed = close?.status === "closed";
  const denomKeys = ["500", "200", "100", "50", "20", "10", "coins"];
  const denomTotal = denomKeys.reduce((s, k) => s + (Number(denom[k] || 0) || 0) * (k === "coins" ? 1 : Number(k)), 0);
  const countedNum = counted === "" ? null : Number(counted);
  const variance = countedNum !== null && cash ? Math.round((countedNum - cash.closing) * 100) / 100 : null;

  const doClose = async () => {
    setBusy(true); setCloseErr(""); setCloseMsg("");
    try {
      const r = await api<any>("/api/bnr/finance/day-close", {
        method: "POST",
        body: JSON.stringify({
          date: day,
          counted_cash: countedNum ?? 0,
          denominations: Object.fromEntries(denomKeys.filter(k => denom[k] !== "").map(k => [k, Number(denom[k])])),
          ...(varianceReason.trim() ? { variance_reason: varianceReason.trim() } : {}),
        }),
      });
      setCloseMsg(`Day ${r.close.close_date} closed & locked by ${r.close.closed_by} — counted ${INR(r.close.counted_cash)}, variance ${INR(r.close.variance)}.`);
      sheet.reload();
    } catch (e: any) { setCloseErr(e.message); }
    setBusy(false);
  };
  const doReopen = async () => {
    setBusy(true); setReopenErr("");
    try {
      await api<any>(`/api/bnr/finance/day-close/${day}/reopen`, { method: "POST", body: JSON.stringify({ reason: reopenReason }) });
      setReopenOpen(false); setReopenReason(""); setCloseMsg("");
      sheet.reload();
    } catch (e: any) { setReopenErr(e.message); }
    setBusy(false);
  };

  return (
    <Panel title="Day sheet" subtitle="Computed over the voucher ledger — cash, bank and contra always agree with the books (REP-04..06)"
      actions={<div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="outline" icon={ChevronLeft} aria-label="Previous day" onClick={() => setDay(shiftDate(day, -1))} />
        <input type="date" value={day} onChange={e => setDay(e.target.value)} aria-label="Day sheet date" className={cn(inputCls, "w-[145px]")} />
        <Button size="sm" variant="outline" icon={ChevronRight} aria-label="Next day" onClick={() => setDay(shiftDate(day, 1))} />
        {day !== todayIso() && <Button size="sm" variant="ghost" onClick={() => setDay(todayIso())}>Today</Button>}
        {close && <PreviewDocButton type="day_sheet" no={`DAY/${close.close_date}`} label="Day sheet" />}
      </div>}>
      {sheet.loading ? <LoadingSkeleton rows={6} /> : sheet.error ? <ErrorState message={sheet.error} onRetry={sheet.reload} /> : sheet.data ? (
        <div className="space-y-4">
          {closeMsg && <Banner tone="success">{closeMsg}</Banner>}
          {isClosed && (
            <Banner tone="warn" title={`Day locked by ${close.closed_by} at ${close.closed_at}`}>
              Counted {INR(close.counted_cash)} · System {INR(close.system_cash)} · Variance{" "}
              <b className={Math.abs(close.variance) > 0.01 ? "text-red-700" : ""}>{INR(close.variance)}</b>
              {close.variance_reason ? ` — ${close.variance_reason}` : ""}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="dangerOutline" icon={LockOpen} onClick={() => { setReopenErr(""); setReopenOpen(true); }}>Reopen day</Button>
                <span className="text-[11px]">School Admin / Principal only</span>
                <Button size="sm" variant="outline" icon={Send} disabled={busy || !!close.summary_sent_at}
                  onClick={summaryPreview}>{close.summary_sent_at ? `Summary sent ${String(close.summary_sent_at).slice(0, 10)}` : "Send Day Sheet to Principal"}</Button>
              </div>
            </Banner>
          )}
          {summaryErr && <Banner tone="danger" title="Could not send the Day Sheet summary">{summaryErr}</Banner>}
          {summary && (
            <Banner tone="info" title={`Preview — ${summary.message.subject}`}>
              <p className="whitespace-pre-wrap text-[12px] text-lx-ink">{summary.message.body}</p>
              {summary.note && <p className="mt-1 text-[11px] text-slate-400">{summary.note}</p>}
              <div className="mt-2 flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setSummary(null)}>Edit day instead</Button>
                <Button size="sm" variant="primary" icon={Send} disabled={busy} onClick={summarySend}>{busy ? "Sending…" : "Send to Principal / Owner"}</Button>
              </div>
            </Banner>
          )}
          {close?.status === "reopened" && (
            <Banner tone="info" title={`Reopened by ${close.reopened_by || "admin"}`}>
              {close.reopen_reason || "Reopened for corrections."} Recount the drawer and close the day again when ready.
            </Banner>
          )}
          {closeErr && <Banner tone="danger" title="Could not close the day">{closeErr}</Banner>}

          {/* cash + banks */}
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border border-lx-border bg-lx-soft/40 p-3">
              <div className="mb-1.5 flex items-center gap-2 text-[12.5px] font-bold text-lx-navy"><Banknote className="h-4 w-4 text-lx-primary" /> Cash in Hand</div>
              <table className="w-full text-[12px]">
                <tbody>
                  {[
                    ["Opening", cash?.opening, ""],
                    ["+ Cash collections", cash?.collections, "text-emerald-700"],
                    ["+ Withdrawals from bank", cash?.withdrawals_in, "text-emerald-700"],
                    ["− Cash expenses", cash?.expenses, "text-red-600"],
                    ["− Deposited to bank", cash?.deposited_out, "text-red-600"],
                  ].map(([label, val, cls]) => (
                    <tr key={label as string} className="border-b border-lx-border/50">
                      <td className="py-1 text-lx-ink">{label as string}</td>
                      <td className={cn("py-1 text-right tabular-nums", cls as string)}>{money(val as number)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold text-lx-navy">
                    <td className="py-1.5">= Closing cash (system)</td>
                    <td className="py-1.5 text-right tabular-nums">{money(cash?.closing)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="space-y-2">
              {(sheet.data.banks || []).map((b: any, i: number) => (
                <div key={i} className="rounded-xl border border-lx-border bg-white p-3">
                  <div className="flex items-center justify-between text-[12.5px] font-bold text-lx-navy">
                    <span className="flex items-center gap-2"><Landmark className="h-4 w-4 text-lx-primary" /> {b.name}</span>
                    <span className="font-mono text-[11px] font-normal text-slate-400">{b.masked}</span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-4 gap-2 text-center text-[11px]">
                    <div><div className="text-slate-400">Opening</div><div className="font-semibold tabular-nums text-lx-navy">{INR(b.opening)}</div></div>
                    <div><div className="text-slate-400">Credits</div><div className="font-semibold tabular-nums text-emerald-700">{INR(b.credits)}</div></div>
                    <div><div className="text-slate-400">Debits</div><div className="font-semibold tabular-nums text-red-600">{INR(b.debits)}</div></div>
                    <div><div className="text-slate-400">Closing</div><div className="font-semibold tabular-nums text-lx-navy">{INR(b.closing)}</div></div>
                  </div>
                </div>
              ))}
              <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3 py-2 text-[12px] text-lx-ink">
                <div className="flex justify-between"><span>Total collection today</span><b className="tabular-nums text-lx-navy">{money(sheet.data.overall?.total_collection)}</b></div>
                <div className="flex justify-between"><span>Total expenses today</span><b className="tabular-nums text-lx-navy">{money(sheet.data.overall?.total_expenses)}</b></div>
                <div className="flex justify-between"><span>Contra (fund transfers)</span><b className="tabular-nums text-lx-navy">{money(sheet.data.overall?.contra)}</b></div>
                <div className="mt-1 text-[10.5px] text-slate-400">Contra entries move money between cash and bank — excluded from income/expense.</div>
              </div>
            </div>
          </div>

          {/* transactions */}
          <div>
            <div className="mb-1 text-[12px] font-semibold text-lx-navy">Transactions — {sheet.data.transactions?.length || 0} voucher(s)</div>
            <DataTable rows={sheet.data.transactions || []} rowKey={(t, i) => `${t.voucher_no}-${i}`} columns={[
              { key: "time", label: "Time" },
              { key: "voucher_no", label: "Doc", render: t => <span className="font-mono text-[11px]">{t.voucher_no}</span> },
              { key: "narration", label: "Detail", render: t => <span className="text-[11.5px]">{t.narration}</span> },
              { key: "kind", label: "Kind", render: t => <span className="rounded-md border border-lx-border bg-lx-soft px-1.5 py-px text-[10.5px] font-medium text-lx-ink">{t.kind}</span> },
              { key: "accounts", label: "Account(s)", render: t => <span className="text-[11px]">{t.accounts || "—"}</span> },
              { key: "in", label: "In", className: "text-right", render: t => t.in > 0 ? <span className="tabular-nums text-emerald-700">{INR(t.in)}</span> : "—" },
              { key: "out", label: "Out", className: "text-right", render: t => t.out > 0 ? <span className="tabular-nums text-red-600">{INR(t.out)}</span> : "—" },
              { key: "posted_by", label: "User", render: t => t.posted_by || "—" },
              { key: "status", label: "Status", render: t => <StatusChip status={t.status === "reversed" ? "Rejected" : t.status === "posted" ? "Active" : cap(t.status)} /> },
              { key: "doc", label: "", className: "text-right", render: t => <PreviewDocButton type="auto" no={t.voucher_no} compact /> },
            ]} empty={<EmptyState title="No transactions on this day" />} />
          </div>

          {/* cash tally + close */}
          <div className="rounded-xl border border-lx-border bg-white p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[12.5px] font-bold text-lx-navy">Cash tally &amp; day close</div>
              {isClosed ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11.5px] font-semibold text-amber-800"><Lock className="h-3.5 w-3.5" /> Day locked</span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-700"><LockOpen className="h-3.5 w-3.5" /> Open for posting</span>
              )}
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Denominations</div>
                <div className="grid grid-cols-4 gap-2">
                  {denomKeys.map(k => (
                    <label key={k} className="block">
                      <span className="mb-0.5 block text-[11px] font-medium text-lx-navy">{k === "coins" ? `Coins (${CUR()}1)` : `${CUR()}${k}`}</span>
                      <input type="number" min={0} value={denom[k] ?? ""} disabled={isClosed} aria-label={`Count of ${CUR()}${k} notes`}
                        onChange={e => setDenom(prev => ({ ...prev, [k]: e.target.value }))}
                        className={cn(inputCls, "px-2 text-right disabled:bg-slate-50")} placeholder="0" />
                    </label>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between rounded-lg border border-lx-border bg-lx-soft/50 px-3 py-1.5 text-[12.5px]">
                  <span className="text-lx-ink">Denomination total</span>
                  <b className="tabular-nums text-lx-navy">{INR(denomTotal)}</b>
                </div>
                <Button variant="ghost" size="sm" className="mt-1" disabled={isClosed || denomTotal <= 0}
                  onClick={() => setCounted(String(denomTotal))}>Use denomination total as counted cash</Button>
              </div>
              <div className="space-y-2.5">
                <Field label="Counted cash" required hint={`System closing: ${money(cash?.closing)}`}>
                  <input type="number" min={0} step="0.01" value={counted} disabled={isClosed} onChange={e => setCounted(e.target.value)}
                    className={inputCls} placeholder="Count the drawer…" />
                </Field>
                <div className="flex items-center justify-between rounded-lg border border-lx-border bg-lx-soft/50 px-3 py-1.5 text-[12.5px]">
                  <span className="text-lx-ink">Variance</span>
                  {variance === null ? <span className="text-slate-400">—</span> : (
                    <b className={cn("tabular-nums", Math.abs(variance) > 0.01 ? "text-red-600" : "text-emerald-700")}>{INR(variance)}</b>
                  )}
                </div>
                <Field label="Variance reason" required={variance !== null && Math.abs(variance) > 0.01} hint="Required when counted cash differs from system cash">
                  <input className={inputCls} value={varianceReason} disabled={isClosed} onChange={e => setVarianceReason(e.target.value)}
                    placeholder="e.g. Change shortage at the counter" />
                </Field>
                {!isClosed ? (
                  <Button variant="danger" className="w-full" icon={Lock} disabled={busy || countedNum === null || countedNum < 0 || (variance !== null && Math.abs(variance) > 0.01 && !varianceReason.trim())} onClick={doClose}>
                    {busy ? "Closing…" : "Close & Lock Day"}
                  </Button>
                ) : (
                  <p className="text-[11.5px] text-slate-400">The day is locked — posting is blocked for this date. An admin can reopen it above.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : <EmptyState title="No sheet" />}
      <Modal open={reopenOpen} onClose={() => setReopenOpen(false)} eyebrow="Admin only" title={`Reopen ${day}`}
        footer={<>
          <Button variant="outline" onClick={() => setReopenOpen(false)}>Keep locked</Button>
          <Button variant="danger" icon={LockOpen} disabled={reopenReason.trim().length < 3 || busy} onClick={doReopen}>{busy ? "Reopening…" : "Reopen day"}</Button>
        </>}>
        {reopenErr && <Banner tone="danger" title="Reopen rejected">{reopenErr}</Banner>}
        <Banner tone="warn" title="Reopening re-enables posting for this date">
          Every voucher posted after reopening must be accounted for when the day is closed again. Requires the School Admin or Principal role.
        </Banner>
        <div className="mt-3">
          <Field label="Reopen reason" required>
            <input className={inputCls} value={reopenReason} onChange={e => setReopenReason(e.target.value)} placeholder="e.g. Counter reopened for the evening shift" />
          </Field>
        </div>
      </Modal>
    </Panel>
  );
}

export function BnrBankCashView() {
  const bal = useApi<any>("/api/bnr/finance/balances");
  const [ledger, setLedger] = React.useState<{ id: string; label: string } | null>(null);
  const [accOpen, setAccOpen] = React.useState(false);
  const [trfOpen, setTrfOpen] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const banks: any[] = bal.data?.banks || [];
  const accountRows = [
    { id: "cash", name: "Cash in Hand", bank: "Cash", masked: "—", balance: bal.data?.cash, kind: "cash" },
    ...banks.map(b => ({ id: String(b.id), name: b.name, bank: b.name, masked: b.masked, balance: b.balance, kind: "bank" })),
  ];
  return (
    <div className="space-y-4">
      <Hero title="Bank & Cash" icon={Landmark}
        subtitle="Balances, running-balance ledgers, contra fund transfers and the day sheet with close & lock"
        action={<div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={Plus} onClick={() => setAccOpen(true)}>Add bank account</Button>
          <Button size="sm" variant="primary" icon={ArrowLeftRight} onClick={() => setTrfOpen(true)}>Fund transfer</Button>
        </div>} />
      {msg && <Banner tone="success">{msg}</Banner>}
      {bal.loading ? <LoadingSkeleton rows={3} /> : bal.error ? <ErrorState message={bal.error} onRetry={bal.reload} /> : (
        <>
          <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
            <KpiCard label="Cash in hand" value={money(bal.data?.cash)} icon={Banknote} />
            <KpiCard label="Bank total" value={money(bal.data?.bank_total)} icon={Landmark} context={`${banks.length} account(s)`} />
            {banks.slice(0, 2).map((b: any) => (
              <KpiCard key={b.id} label={b.name} value={money(b.balance)} icon={Landmark} context={b.masked} />
            ))}
          </div>
          {banks.length > 2 && (
            <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
              {banks.slice(2).map((b: any) => <KpiCard key={b.id} label={b.name} value={money(b.balance)} icon={Landmark} context={b.masked} />)}
            </div>
          )}
          <Panel title="Accounts" subtitle="Balances derived from posted vouchers — open a ledger to see every movement">
            <DataTable rows={accountRows} rowKey={r => r.id} columns={[
              { key: "name", label: "Account", render: r => <span className="font-medium">{r.name}</span> },
              { key: "bank", label: "Bank" },
              { key: "masked", label: "Number", render: r => <span className="font-mono text-[11.5px]">{r.masked}</span> },
              { key: "balance", label: "Balance", className: "text-right", render: r => <span className="font-semibold tabular-nums">{money(r.balance)}</span> },
              {
                key: "act", label: "", className: "text-right", render: r => (
                  <Button size="sm" variant="outline" icon={BookOpen} onClick={() => setLedger({ id: r.id, label: r.name })}>Ledger</Button>
                ),
              },
            ]} empty={<EmptyState title="No accounts" />} />
            <p className="mt-2 text-[11.5px] text-slate-400">Total cash + bank: <b className="text-lx-navy">{money(bal.data?.total)}</b> · bank totals: <b className="text-lx-navy">{money(bal.data?.bank_total)}</b></p>
          </Panel>
        </>
      )}
      <DaySheetPanel />
      <AccountLedgerModal accId={ledger?.id || ""} accLabel={ledger?.label || ""} open={!!ledger} onClose={() => setLedger(null)} />
      <AddBankAccountModal open={accOpen} onClose={() => setAccOpen(false)} onDone={m => { setMsg(m); bal.reload(); }} />
      <FundTransferModal open={trfOpen} onClose={() => setTrfOpen(false)} onDone={m => { setMsg(m); bal.reload(); }} balances={bal.data} />
    </div>
  );
}

/* ============================ expenses & payments (route finance:bnr-expenses, FIN-04..09) ============================ */

function BnrExpenseFormModal({ open, onClose, onDone, heads, bankAccounts, vendors, editing }:
  {
    open: boolean; onClose: () => void; onDone: (msg: string) => void;
    heads: any[]; bankAccounts: BnrBankAccount[]; vendors: { id: number; name: string }[]; editing?: any;
  }) {
  const blank = { expense_date: todayIso(), party_name: "", vendor_id: "", amount: "", mode: "Cash", bank_account_id: "", reference_no: "", narration: "", approved_by_text: "", head_id: "", reason: "" };
  const [form, setForm] = React.useState<any>(blank);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setErr("");
    setForm(editing ? {
      expense_date: editing.expense_date, party_name: editing.party_name || "",
      vendor_id: editing.vendor_id ? String(editing.vendor_id) : "", amount: String(editing.amount),
      mode: editing.mode, bank_account_id: editing.bank_account_id ? String(editing.bank_account_id) : "",
      reference_no: editing.reference_no || "", narration: editing.narration || "",
      approved_by_text: editing.approved_by_text || "", head_id: String(editing.head_id), reason: "",
    } : blank);
  }, [open, editing]);
  const nonCash = form.mode !== "Cash";
  const set = (patch: Partial<typeof blank>) => setForm((f: any) => ({ ...f, ...patch }));
  const valid = form.party_name.trim() && Number(form.amount) > 0 && form.mode && form.head_id && form.approved_by_text.trim()
    && (!nonCash || (form.bank_account_id && form.reference_no.trim()))
    && (!editing || form.reason.trim().length >= 5);
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const body = {
        expense_date: form.expense_date, party_name: form.party_name,
        vendor_id: form.vendor_id ? Number(form.vendor_id) : undefined,
        amount: Number(form.amount), mode: form.mode, head_id: Number(form.head_id),
        bank_account_id: nonCash && form.bank_account_id ? Number(form.bank_account_id) : undefined,
        reference_no: form.reference_no || undefined, narration: form.narration || undefined,
        approved_by_text: form.approved_by_text,
      };
      if (editing) {
        const r = await api<any>(`/api/bnr/expenses/${editing.id}/revise`, { method: "POST", body: JSON.stringify({ ...body, reason: form.reason }) });
        onDone(`Voucher ${r.expense.voucher_no} revised to R${r.expense.revision} — old posting reversed, new one posted.`);
      } else {
        const r = await api<any>("/api/bnr/expenses", { method: "POST", body: JSON.stringify(body) });
        onDone(`Payment voucher ${r.expense.voucher_no} posted — ${INR(r.expense.amount)} to ${r.expense.party_name}.`);
      }
      onClose();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} wide eyebrow={editing ? "Revise voucher" : "New payment"} title={editing ? `Revise ${editing.voucher_no} — R${editing.revision} → R${editing.revision + 1}` : "New payment voucher"}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!valid || busy} onClick={submit}>{busy ? "Posting…" : editing ? `Save revision R${editing.revision + 1}` : "Post voucher"}</Button>
      </>}>
      {err && <Banner tone="danger" title="Could not post">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {editing && (
          <div className="sm:col-span-2">
            <Field label="Revision reason" required hint="Minimum 5 characters — recorded on the audit trail."
              error={form.reason && form.reason.trim().length < 5 ? "At least 5 characters" : undefined}>
              <input className={inputCls} value={form.reason} onChange={e => set({ reason: e.target.value })} placeholder="e.g. Amount corrected per invoice" />
            </Field>
          </div>
        )}
        <Field label="Date" required><input type="date" className={inputCls} value={form.expense_date} onChange={e => set({ expense_date: e.target.value })} /></Field>
        <Field label="Expense head" required>
          <Select value={form.head_id} onChange={v => set({ head_id: v })} className="w-full" placeholder="Select head…"
            options={heads.map(h => ({ value: String(h.id), label: `${h.name} (${h.code})` }))} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Party / vendor" required>
            <input className={inputCls} value={form.party_name} onChange={e => set({ party_name: e.target.value })} placeholder="e.g. KEB Electricity" />
          </Field>
          <Field label="Pick a vendor" hint="Fills the party name">
            <Select value={form.vendor_id} onChange={v => {
              const vend = vendors.find(x => String(x.id) === v);
              set({ vendor_id: v, ...(vend ? { party_name: vend.name } : {}) });
            }} className="w-full" placeholder="Optional…"
              options={vendors.map(v => ({ value: String(v.id), label: v.name }))} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Amount" required error={form.amount && !(Number(form.amount) > 0) ? "Must be greater than zero" : undefined}>
            <input type="number" min={0} step="0.01" className={inputCls} value={form.amount} onChange={e => set({ amount: e.target.value })} placeholder="e.g. 2000" />
          </Field>
          <Field label="Mode" required>
            <Select value={form.mode} onChange={v => set({ mode: v })} className="w-full" options={PAY_MODES.map(m => ({ value: m, label: m }))} />
          </Field>
        </div>
        {nonCash && (
          <>
            <Field label="Bank account" required>
              <Select value={form.bank_account_id} onChange={v => set({ bank_account_id: v })} className="w-full" placeholder="Select account…"
                options={bankAccounts.map(b => ({ value: String(b.id), label: `${b.bank_name} ${b.account_no_masked}` }))} />
            </Field>
            <Field label="Reference number" required hint="Cheque no. / UTR / txn id (FIN-06)">
              <input className={inputCls} value={form.reference_no} onChange={e => set({ reference_no: e.target.value })} placeholder="e.g. NEFT-88771" />
            </Field>
          </>
        )}
        <Field label="Approved by" required hint="Recorded on the voucher (FIN-05)">
          <input className={inputCls} value={form.approved_by_text} onChange={e => set({ approved_by_text: e.target.value })} placeholder="e.g. Principal" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Narration">
            <textarea className={cn(inputCls, "min-h-[60px] py-2")} value={form.narration} onChange={e => set({ narration: e.target.value })} placeholder="e.g. November electricity bill" />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function ExpenseHeadsModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { data, loading, error, reload } = useApi<any>(open ? "/api/bnr/expense-heads" : null, [open]);
  const [name, setName] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const create = async () => {
    setBusy(true); setErr("");
    try {
      await api<any>("/api/bnr/expense-heads", { method: "POST", body: JSON.stringify({ name }) });
      setName(""); reload(); onDone();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Expense heads" eyebrow="Chart of accounts · expense"
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 flex items-end gap-2">
        <div className="flex-1">
          <Field label="New head name" required hint="Code is auto-allocated (e.g. 6000) when omitted">
            <input className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Housekeeping" />
          </Field>
        </div>
        <Button variant="primary" icon={Plus} disabled={!name.trim() || busy} onClick={create}>{busy ? "Adding…" : "Add"}</Button>
      </div>
      <div className="mt-3">
        {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <div className="max-h-72 space-y-1 overflow-y-auto lx-scroll pr-1">
            {(data?.heads || []).map((h: any) => (
              <div key={h.id} className="flex items-center justify-between rounded-lg border border-lx-border bg-white px-3 py-1.5">
                <span className="text-[12.5px] font-medium text-lx-navy">{h.name}</span>
                <span className="font-mono text-[11px] text-slate-400">{h.code}</span>
              </div>
            ))}
            {!loading && (data?.heads || []).length === 0 && <EmptyState title="No expense heads" />}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function BnrExpensesView() {
  const [page, setPage] = React.useState(1);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [headId, setHeadId] = React.useState("");
  const [mode, setMode] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [q, setQ] = React.useState("");
  const dQ = useDebounced(q);
  const [msg, setMsg] = React.useState("");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<any>(null);
  const [headsOpen, setHeadsOpen] = React.useState(false);
  const [exportsOpen, setExportsOpen] = React.useState(false);
  const [cancelRow, setCancelRow] = React.useState<any>(null);
  const [cancelReason, setCancelReason] = React.useState("");
  const [cancelErr, setCancelErr] = React.useState("");
  const [cancelBusy, setCancelBusy] = React.useState(false);

  const qs = [
    `page=${page}`, "limit=15",
    from && `from=${from}`, to && `to=${to}`,
    headId && `head_id=${headId}`, mode && `mode=${encodeURIComponent(mode)}`,
    status && `status=${encodeURIComponent(status)}`, dQ && `q=${encodeURIComponent(dQ)}`,
  ].filter(Boolean).join("&");
  const { data, loading, error, reload } = useApi<any>(`/api/bnr/expenses?${qs}`, [qs]);
  const expenses: any[] = data?.expenses || [];
  const heads: any[] = data?.heads || [];
  const bankAccounts: BnrBankAccount[] = data?.bank_accounts || [];
  const vendors: { id: number; name: string }[] = data?.vendors || [];

  const doCancelExpense = async () => {
    if (!cancelRow) return;
    setCancelBusy(true); setCancelErr("");
    try {
      const r = await api<any>(`/api/bnr/expenses/${cancelRow.id}/cancel`, { method: "POST", body: JSON.stringify({ reason: cancelReason }) });
      setMsg(`Voucher ${r.expense.voucher_no} cancelled — the posted payment was reversed.`);
      setCancelRow(null); setCancelReason("");
      reload();
    } catch (e: any) { setCancelErr(e.message); }
    setCancelBusy(false);
  };

  return (
    <div className="space-y-4">
      <Hero title="Expenses & Payments" icon={Wallet}
        subtitle="Vendor and expense payments — every voucher posts to the books, with revision and cancellation trails"
        action={<div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={FileDown} onClick={() => setExportsOpen(true)}>Accountant exports</Button>
          <Button size="sm" variant="outline" icon={BookOpen} onClick={() => setHeadsOpen(true)}>Expense heads</Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => { setEditing(null); setFormOpen(true); }}>New payment</Button>
        </div>} />
      {msg && <Banner tone="success">{msg}</Banner>}
      <Panel title="Payment vouchers" subtitle={`${data?.total ?? 0} voucher(s) total`}
        actions={<>
          <input type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(1); }} aria-label="From date" className={cn(inputCls, "w-[140px]")} />
          <input type="date" value={to} onChange={e => { setTo(e.target.value); setPage(1); }} aria-label="To date" className={cn(inputCls, "w-[140px]")} />
          <Select value={headId} onChange={v => { setHeadId(v); setPage(1); }} placeholder="All heads"
            options={heads.map(h => ({ value: String(h.id), label: h.name }))} />
          <Select value={mode} onChange={v => { setMode(v); setPage(1); }} placeholder="All modes"
            options={(data?.modes || PAY_MODES).map((m: string) => ({ value: m, label: m }))} />
          <Select value={status} onChange={v => { setStatus(v); setPage(1); }} placeholder="All statuses"
            options={["posted", "revised", "cancelled"].map(s => ({ value: s, label: cap(s) }))} />
          <SearchInput value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Party, voucher, narration…" className="w-52" />
        </>}>
        {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
          <>
            <DataTable rows={expenses} rowKey={e => e.id} columns={[
              {
                key: "voucher_no", label: "Voucher", render: e => (
                  <span className="block whitespace-nowrap">
                    <span className="font-mono text-[11.5px] font-semibold text-lx-navy">{e.voucher_no}</span>
                    {e.revision > 1 && <span className="ml-1 rounded border border-amber-300 bg-amber-50 px-1 text-[9.5px] font-bold text-amber-700">R{e.revision}</span>}
                    <span className="mt-0.5 block text-[11.5px] tabular-nums text-[#64748B]">{e.expense_date}</span>
                  </span>
                ),
              },
              { key: "party_name", label: "Paid to", render: e => (
                <span className="block max-w-[260px]"><span className="block truncate font-medium" title={e.party_name}>{e.party_name}</span>
                  <span className="block truncate text-[11.5px] text-[#64748B]">{e.head_name || "—"}</span></span>) },
              { key: "mode", label: "Mode", render: e => (
                <span className="block max-w-[150px]"><span className="block whitespace-nowrap">{e.mode}</span>
                  {e.reference_no && <span className="block truncate font-mono text-[10.5px] text-[#64748B]" title={e.reference_no}>{e.reference_no}</span>}</span>) },
              { key: "amount", label: "Amount", className: "text-right", render: e => <span className="font-semibold tabular-nums">{INR(e.amount)}</span> },
              { key: "approved_by_text", label: "Approved by", render: e => <span className="whitespace-nowrap">{e.approved_by_text || "—"}</span> },
              { key: "status", label: "Status", render: e => <StatusChip status={cap(e.status)} /> },
              {
                key: "act", label: "Actions", className: "text-right", render: e => (
                  <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                    <PreviewDocButton type="expense_voucher" id={e.id} compact />
                    {e.status !== "cancelled" && <button title="Edit voucher" aria-label="Edit voucher" onClick={() => { setEditing(e); setFormOpen(true); }} className="rounded-lg p-1.5 text-lx-primary hover:bg-lx-soft"><Pencil className="h-4 w-4" /></button>}
                    {e.status !== "cancelled" && <button title="Cancel voucher" aria-label="Cancel voucher" onClick={() => { setCancelRow(e); setCancelReason(""); setCancelErr(""); }} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"><XCircle className="h-4 w-4" /></button>}
                  </div>
                ),
              },
            ]} empty={<EmptyState title="No payment vouchers match" description="Record a vendor payment with New payment — cash or bank, always balanced." icon={Wallet} />} />
            <div className="mt-3"><Pager page={page} total={data?.total || 0} limit={data?.limit || 15} onPage={setPage} unit="vouchers" /></div>
          </>
        )}
      </Panel>

      <BnrExpenseFormModal open={formOpen} onClose={() => setFormOpen(false)} onDone={m => { setMsg(m); reload(); }}
        heads={heads} bankAccounts={bankAccounts} vendors={vendors} editing={editing} />
      <ExpenseHeadsModal open={headsOpen} onClose={() => setHeadsOpen(false)} onDone={reload} />
      <AccountantExportsModal open={exportsOpen} onClose={() => setExportsOpen(false)} />

      {/* cancel expense — reason lives in the body, sticky footer carries the actions */}
      <Modal open={!!cancelRow} onClose={() => setCancelRow(null)} eyebrow="Cancel with reason"
        title={cancelRow ? `Cancel voucher ${cancelRow.voucher_no}` : "Cancel voucher"}
        footer={<>
          <Button variant="outline" onClick={() => setCancelRow(null)}>Keep voucher</Button>
          <Button variant="danger" icon={XCircle} disabled={cancelReason.trim().length < 5 || cancelBusy} onClick={doCancelExpense}>
            {cancelBusy ? "Cancelling…" : "Cancel voucher"}
          </Button>
        </>}>
        {cancelErr && <Banner tone="danger" title="Could not cancel">{cancelErr}</Banner>}
        <Banner tone="warn" title="Exact reversal — the voucher number is retained">
          Cancelling reverses the posted payment voucher. This cannot be undone; record a new payment if needed.
        </Banner>
        <div className="mt-3">
          <Field label="Cancellation reason" required hint="Minimum 5 characters — recorded on the audit trail."
            error={cancelReason && cancelReason.trim().length < 5 ? "At least 5 characters" : undefined}>
            <textarea className={cn(inputCls, "min-h-[64px] py-2")} value={cancelReason} onChange={e => setCancelReason(e.target.value)}
              placeholder="e.g. Duplicate bill — cancelled" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
