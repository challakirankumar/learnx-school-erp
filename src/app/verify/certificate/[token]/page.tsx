"use client";
// Public BNR certificate verification page (QR / link target on printed
// Study / Bonafide / Transfer certificates). Mirrors the voucher verify page:
// outside the ERP shell, no login — serial, type, dates, class and AY only.
import { use, useEffect, useState } from "react";

type Data = {
  valid?: boolean; status?: string; serial_no?: string; type?: string; issued_at?: string;
  student?: string | null; class?: string | null; academic_year?: string | null;
};
type Body = Data & { ok?: boolean; error?: string };

const TYPE_TITLES: Record<string, string> = {
  STUDY: "Study Certificate", BONAFCIDE: "Bonafide Certificate", TC: "Transfer Certificate",
};

export default function VerifyCertificatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<Body | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/bnr/certificates/verify/${encodeURIComponent(token)}`)
      .then(async r => ({ ok: r.ok, body: (await r.json().catch(() => null)) as Body | null }))
      .then(({ ok, body }) => { if (!ok || !body) throw new Error(body?.error || "Invalid verification code"); setData(body); })
      .catch(e => setError(e.message || "Verification failed"));
  }, [token]);

  const isValid = data?.status === "VALID" || data?.valid === true;
  const tone = isValid
    ? { cls: "border-emerald-300 bg-emerald-50 text-emerald-800", label: "Valid certificate" }
    : { cls: "border-red-300 bg-red-50 text-red-700", label: "Revoked certificate" };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EEF1F7] px-4 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-[#D8E0EF] bg-white p-8 shadow-[0_10px_40px_rgba(23,43,85,0.10)]">
        <div className="flex items-center gap-4 border-b border-[#D8E0EF] pb-5">
          <img src="/learnx-x.png" alt="" width={52} height={52} className="h-[52px] w-[52px]" />
          <div>
            <div className="text-[19px] font-bold tracking-wide text-[#172B55]">Silver Oak High School</div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5B6B8C]">Certificate verification · LearnX ERP</div>
          </div>
        </div>

        {error ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-5 text-center">
            <div className="text-[15px] font-bold text-red-700">Could not verify</div>
            <p className="mt-1 text-[12.5px] text-red-600">{error}</p>
            <p className="mt-3 text-[11.5px] text-slate-500">Check the QR code or link, or contact the school office with the certificate serial number.</p>
          </div>
        ) : !data ? (
          <div className="mt-8 text-center text-[13px] text-slate-400">Verifying…</div>
        ) : (
          <div className="mt-6 space-y-4">
            <div className={`rounded-2xl border p-4 text-center ${tone.cls}`}>
              <div className="text-[11px] font-bold uppercase tracking-widest">{tone.label}</div>
              <div className="mt-1 text-[22px] font-extrabold tracking-wide">{data.serial_no || "—"}</div>
              <div className="mt-1 text-[11.5px] font-medium opacity-80">{TYPE_TITLES[data.type || ""] || data.type || "Certificate"}</div>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
              {[
                ["Type", TYPE_TITLES[data.type || ""] || data.type || "—"],
                ["Issued on", data.issued_at ? String(data.issued_at).slice(0, 10) : "—"],
                ["Student", data.student ? `${data.student} (name only)` : "—"],
                ["Class", data.class || "—"],
                ["Academic year", data.academic_year || "—"],
                ["Status", data.status || "—"],
              ].map(([k, v]) => (
                <div key={k as string} className="rounded-xl border border-[#D8E0EF] px-3 py-2">
                  <dt className="text-[10px] font-bold uppercase text-slate-400">{k}</dt>
                  <dd className="font-semibold text-[#172B55]">{String(v ?? "—")}</dd>
                </div>
              ))}
            </dl>
            {!isValid && (
              <p className="text-[11.5px] leading-relaxed text-red-700">
                This certificate is not currently valid — it may have been revoked by the school. Please contact the school office before relying on it.
              </p>
            )}
          </div>
        )}

        <div className="mt-6 border-t border-[#D8E0EF] pt-3 text-center text-[10.5px] text-[#5B6B8C]">
          This page confirms the certificate exists in the school's records. Full details are available to authorised users only.
        </div>
      </div>
    </main>
  );
}
