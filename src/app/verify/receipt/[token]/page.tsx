"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Public BNR receipt verification page (QR / link target on printed receipts).
// Mirrors the voucher verify page: outside the ERP shell, no login — masked
// facts only (receipt no, date, amount, student first+last, status).
import { use, useEffect, useState } from "react";

type Data = {
  status?: string; receipt_no?: string; revision?: number; date?: string;
  amount?: number; student?: string | null;
};
type Body = Data & { ok?: boolean; error?: string };

const STATUS_TONE: Record<string, { cls: string; label: string }> = {
  VALID: { cls: "border-emerald-300 bg-emerald-50 text-emerald-800", label: "Valid receipt" },
  REVISED: { cls: "border-amber-300 bg-amber-50 text-amber-800", label: "Revised receipt" },
  CANCELLED: { cls: "border-red-300 bg-red-50 text-red-700", label: "Cancelled receipt" },
};

export default function VerifyReceiptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<Body | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/bnr/receipts/verify/${encodeURIComponent(token)}`)
      .then(async r => ({ ok: r.ok, body: (await r.json().catch(() => null)) as Body | null }))
      .then(({ ok, body }) => { if (!ok || !body) throw new Error(body?.error || "Invalid verification code"); setData(body); })
      .catch(e => setError(e.message || "Verification failed"));
  }, [token]);

  const tone = STATUS_TONE[data?.status || ""] || { cls: "border-slate-300 bg-slate-50 text-slate-700", label: "Receipt" };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EEF1F7] px-4 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-[#D8E0EF] bg-white p-8 shadow-[0_10px_40px_rgba(23,43,85,0.10)]">
        <div className="flex items-center gap-4 border-b border-[#D8E0EF] pb-5">
          <img src="/learnx-x.png" alt="" width={52} height={52} className="h-[52px] w-[52px]" />
          <div>
            <div className="text-[19px] font-bold tracking-wide text-[#172B55]">Silver Oak High School</div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5B6B8C]">Receipt verification · LearnX ERP</div>
          </div>
        </div>

        {error ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-5 text-center">
            <div className="text-[15px] font-bold text-red-700">Could not verify</div>
            <p className="mt-1 text-[12.5px] text-red-600">{error}</p>
            <p className="mt-3 text-[11.5px] text-slate-500">Check the QR code or link, or contact the school office with the receipt number.</p>
          </div>
        ) : !data ? (
          <div className="mt-8 text-center text-[13px] text-slate-400">Verifying…</div>
        ) : (
          <div className="mt-6 space-y-4">
            <div className={`rounded-2xl border p-4 text-center ${tone.cls}`}>
              <div className="text-[11px] font-bold uppercase tracking-widest">{tone.label}</div>
              <div className="mt-1 text-[22px] font-extrabold tracking-wide">{data.receipt_no || "—"}</div>
              {data.revision ? <div className="mt-1 text-[11.5px] font-medium opacity-80">Revision {data.revision}</div> : null}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
              {[
                ["Status", data.status || "—"],
                ["Date", data.date || "—"],
                ["Amount", data.amount != null ? `${CUR()}${Number(data.amount).toLocaleString(NLOC(), { minimumFractionDigits: 2 })}` : "—"],
                ["Student", data.student ? `${data.student} (name only)` : "—"],
              ].map(([k, v]) => (
                <div key={k as string} className="rounded-xl border border-[#D8E0EF] px-3 py-2">
                  <dt className="text-[10px] font-bold uppercase text-slate-400">{k}</dt>
                  <dd className="font-semibold text-[#172B55]">{String(v ?? "—")}</dd>
                </div>
              ))}
            </dl>
            {data.status === "REVISED" && (
              <p className="text-[11.5px] leading-relaxed text-amber-800">
                This receipt has been revised — a newer revision exists in the school's records. The latest figures are
                with the school office; this link still proves the receipt number is genuine.
              </p>
            )}
            {data.status === "CANCELLED" && (
              <p className="text-[11.5px] leading-relaxed text-red-700">
                This receipt has been cancelled and is not valid for any claim. Please contact the school office.
              </p>
            )}
          </div>
        )}

        <div className="mt-6 border-t border-[#D8E0EF] pt-3 text-center text-[10.5px] text-[#5B6B8C]">
          This page confirms the receipt exists in the school's records. Full details are available to authorised users only.
        </div>
      </div>
    </main>
  );
}
