"use client";
// Public ID-card verification — deliberately outside the authenticated ERP shell.
// Mirrors the transcript verification contract: minimum data to confirm a card is
// genuine (valid/invalid, name, admission no, grade at issue, validity, school).
import * as React from "react";
import { use } from "react";
import { CheckCircle2, XCircle, ShieldCheck, Loader2 } from "lucide-react";

export default function VerifyIdCardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = React.useState<any>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    fetch(`/api/public/idcard-verification/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(r => r.json())
      .then(d => setData(d))
      .catch(() => setError("Verification service is unreachable. Please retry in a moment."));
  }, [token]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F6FB] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-5 flex items-center justify-center gap-2.5">
          <img src="/learnx-logo.png" alt="LearnX" height={34} className="w-auto" style={{ height: 34 }} />
        </div>
        <div className="overflow-hidden rounded-2xl border border-[#D7DFED] bg-white shadow-[0_20px_60px_rgba(23,43,85,0.10)]">
          <div className="border-b border-[#D7DFED] bg-gradient-to-br from-[#EDF1FD] to-[#F3F0FB] px-6 py-4">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#3048B8]">
              <ShieldCheck className="h-4 w-4" /> ID Card Verification
            </div>
            <p className="mt-1 text-[12px] text-[#667388]">Scan-verify a Silver Oak High School student ID card.</p>
          </div>
          <div className="px-6 py-6">
            {error ? (
              <div className="flex items-center gap-2 text-[13px] text-red-600"><XCircle className="h-5 w-5" />{error}</div>
            ) : !data ? (
              <div className="flex items-center justify-center gap-2 py-4 text-[13px] text-[#3D4A6B]"><Loader2 className="h-4 w-4 animate-spin text-[#3048B8]" />Verifying card…</div>
            ) : data.valid ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                  <div>
                    <div className="text-[14px] font-bold text-emerald-800">Genuine card</div>
                    <div className="text-[12px] text-emerald-700">Issued by {data.school}</div>
                  </div>
                </div>
                <dl className="space-y-2 text-[12.5px]">
                  {[["Student", data.student_name], ["Admission no.", data.admission_no], ["Grade at issue", data.grade_at_issue],
                    ["Valid till", data.valid_till || "—"], ["Issued at", data.issued_at?.replace("T", " ").slice(0, 16) || "—"],
                    ["Student status", data.student_status]].map(([k, v]) => (
                    <div key={k as string} className="flex justify-between gap-3 border-b border-[#EEF1F7] pb-1.5 last:border-0">
                      <dt className="text-[#667085]">{k}</dt><dd className="font-semibold text-[#17213A]">{v || "—"}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-[11px] leading-relaxed text-[#98A2B3]">This page intentionally shows the minimum needed to confirm authenticity — no contact details, marks or other personal data.</p>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                <XCircle className="h-6 w-6 shrink-0 text-red-500" />
                <div>
                  <div className="text-[14px] font-bold text-red-700">Card not recognised</div>
                  <div className="text-[12px] text-red-600">This code does not match any issued ID card. Contact the school office.</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
