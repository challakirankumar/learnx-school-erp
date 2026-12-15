"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Public payout-advice verification — deliberately outside the authenticated ERP
// shell (the QR on every payout advice encodes this page's URL). Shows the
// MINIMUM needed to validate authenticity: valid/invalid, advice number, payee,
// amount, status, issuing school. No budget lines, no vouchers, no documents.
import * as React from "react";
import { use } from "react";
import { CheckCircle2, XCircle, ShieldCheck, Loader2 } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";

export default function VerifyPayoutPage({ params }: { params: Promise<{ advice: string }> }) {
  const { advice } = use(params);
  const [data, setData] = React.useState<any>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    fetch(`/api/public/payout-verification/${encodeURIComponent(advice)}?XTransformPort=3001&_=${Date.now()}`, { cache: "no-store" })
      .then(r => r.json())
      .then(d => setData(d))
      .catch(() => setError("Verification service is unreachable. Please retry in a moment."));
  }, [advice]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F6FB] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-5 flex items-center justify-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/learnx-logo.png" alt="LearnX" height={34} className="w-auto" style={{ height: 34 }} />
        </div>
        <div className="overflow-hidden rounded-2xl border border-[#D7DFED] bg-white shadow-[0_20px_60px_rgba(23,43,85,0.10)]">
          <div className="border-b border-[#D7DFED] bg-gradient-to-br from-[#EDF1FD] to-[#F3F0FB] px-6 py-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#172B55]">
              <ShieldCheck className="h-4 w-4 text-[#3048B8]" />
              Public Payout Advice Verification
            </div>
            <div className="mt-0.5 text-[11.5px] text-slate-500">Authenticity check — Silver Oak High School finance desk</div>
          </div>
          <div className="px-6 py-6">
            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">{error}</div>
            ) : !data ? (
              <div className="flex items-center justify-center gap-2 py-8 text-[13px] text-slate-400"><Loader2 className="h-4 w-4 animate-spin text-[#3048B8]" />Verifying advice…</div>
            ) : data.valid ? (
              <>
                <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <div className="text-[14px] font-semibold text-emerald-800">Valid payout advice</div>
                    <div className="mt-0.5 text-[12.5px] text-emerald-700">{data.message}</div>
                  </div>
                </div>
                <dl className="mt-4 space-y-2 text-[13px]">
                  {[["Advice number", data.advice_no], ["Request", data.request_code], ["Payee", data.payee],
                    ["Category", data.category], ["Amount", `${CUR()}${Number(data.amount ?? 0).toLocaleString(NLOC(), { minimumFractionDigits: 2 })}`],
                    ["Issued on", data.issued_on], ["Issued by", data.issued_by], ["Current state", data.status], ["School", data.school]].map(([k, v]) => (
                    <div key={k as string} className="flex items-center justify-between rounded-lg bg-[#F4F6FB] px-3.5 py-2">
                      <dt className="text-slate-500">{k}</dt>
                      <dd className="font-semibold text-[#172B55]">{(v as string) || "—"}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-3 flex items-center justify-center gap-1.5 text-[10.5px] text-slate-400">
                  <IndianRupee className="h-3 w-3" /> Document hash {data.sha256}
                </div>
              </>
            ) : (
              <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
                <div>
                  <div className="text-[14px] font-semibold text-red-700">No matching payout advice</div>
                  <div className="mt-0.5 text-[12.5px] text-red-600">{data.message}</div>
                </div>
              </div>
            )}
            <p className="mt-4 text-center text-[11px] text-slate-400">
              This page proves authenticity only. Full payout records (budget lines, vouchers, receipts) are permission-controlled — contact the school finance office for certified copies.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
