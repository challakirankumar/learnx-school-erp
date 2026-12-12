"use client";
// Public family admission form — /admission-form/[token].
// Guardian-facing page bound to one secure, expiring invitation token (PDF §17/§21).
// Submitting moves the enquiry to the Application stage and sends the structured
// guardian alert (action taken + next step) via SMS/Email + in-app notification.
import * as React from "react";
import { useParams } from "next/navigation";
import { GraduationCap, CheckCircle2, Clock, ShieldCheck, Send, AlertTriangle, Loader2 } from "lucide-react";
import { api } from "@/lib/school/api";

export default function PublicAdmissionFormPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token || "");
  const [meta, setMeta] = React.useState<any>(null);
  const [state, setState] = React.useState<"loading" | "invalid" | "ready">("loading");
  const [reason, setReason] = React.useState("");
  const [form, setForm] = React.useState<any>({ student_name: "", dob: "", gender: "", grade_id: "", guardian_name: "", guardian_phone: "", guardian_email: "", address: "" });
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<any>(null);

  React.useEffect(() => {
    api<any>(`/api/admissions/invitations/${token}`)
      .then(m => {
        setMeta(m);
        if (!m.valid) { setReason(m.reason); setState("invalid"); }
        else {
          setForm((f: any) => ({
            ...f,
            guardian_name: m.parent_name || "",
            guardian_phone: m.prefill_phone || "",
            guardian_email: m.prefill_email || "",
          }));
          setState("ready");
        }
      })
      .catch(e => { setReason(e.message); setState("invalid"); });
  }, [token]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<any>(`/api/admissions/invitations/${token}/submit`, { method: "POST", body: JSON.stringify(form) });
      setDone(r);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F3F6FB] px-4 py-10">
      <div className="w-full max-w-xl">
        {/* Brand header */}
        <div className="mb-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lx-primary shadow-lg shadow-lx-primary/20">
            <GraduationCap className="h-7 w-7 text-white" />
          </div>
          <h1 className="mt-3 text-[20px] font-extrabold text-lx-navy">{meta?.school || "Silver Oak High School"}</h1>
          <p className="text-[13px] text-lx-ink">Online Admission Form · Academic Year {meta?.year || "2026-27"}</p>
        </div>

        {state === "loading" && (
          <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-lx-border bg-white p-10 text-[13px] text-lx-ink shadow-sm">
            <Loader2 className="h-4 w-4 animate-spin text-lx-primary" /> Opening your secure form…
          </div>
        )}

        {state === "invalid" && (
          <div className="rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
            <AlertTriangle className="mx-auto h-8 w-8 text-lx-attention" />
            <h2 className="mt-3 text-[16px] font-bold text-lx-navy">
              {reason === "submitted" ? "This form was already submitted" : reason === "expired" ? "This form link has expired" : "Form link not recognised"}
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-lx-ink">
              {reason === "submitted"
                ? "We have already received this application — our admissions team will be in touch with the next steps. No need to submit again."
                : "Secure family links expire after 7 days. Please contact the admissions office and we will send a fresh link."}
            </p>
            <p className="mt-4 text-[12px] text-slate-400">Admissions office · +91 1800 202 4444 · admissions@silveroak.edu.in</p>
          </div>
        )}

        {state === "ready" && !done && (
          <div className="rounded-2xl border border-lx-border bg-white p-6 shadow-sm sm:p-7">
            <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-lx-selected/60 px-4 py-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-lx-primary" />
              <p className="text-[12.5px] leading-snug text-lx-navy">
                This secure link is bound to your family only{meta?.parent_name ? ` (${meta.parent_name})` : ""} and expires on {meta?.expires_at?.slice(0, 10) || "—"}.
                Only you can complete this form — no other family can see or use it.
              </p>
            </div>
            {err && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-medium text-red-700">{err}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[12.5px] font-semibold text-lx-navy">Student full name <span className="text-red-500">*</span></span>
                <input value={form.student_name} onChange={e => set("student_name", e.target.value)} placeholder="e.g. Aarav Mehta"
                  className="h-10 w-full rounded-xl border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12.5px] font-semibold text-lx-navy">Date of birth <span className="text-red-500">*</span></span>
                <input type="date" value={form.dob} onChange={e => set("dob", e.target.value)}
                  className="h-10 w-full rounded-xl border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12.5px] font-semibold text-lx-navy">Gender <span className="text-red-500">*</span></span>
                <select value={form.gender} onChange={e => set("gender", e.target.value)}
                  className="h-10 w-full rounded-xl border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none">
                  <option value="">Select…</option><option>Male</option><option>Female</option><option>Other</option>
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[12.5px] font-semibold text-lx-navy">Grade applying for <span className="text-red-500">*</span></span>
                <select value={form.grade_id} onChange={e => set("grade_id", e.target.value)}
                  className="h-10 w-full rounded-xl border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none">
                  <option value="">Select grade…</option>
                  {(meta?.grades || []).map((g: any) => (
                    <option key={g.id} value={g.id}>{g.name} — {g.seats_left > 0 ? `${g.seats_left} seats available` : "waitlist"}</option>
                  ))}
                </select>
                <span className="mt-0.5 block text-[11px] text-slate-400">Only grades with open intake are listed.</span>
              </label>
              <label className="block">
                <span className="mb-1 block text-[12.5px] font-semibold text-lx-navy">Parent / guardian name</span>
                <input value={form.guardian_name} onChange={e => set("guardian_name", e.target.value)} placeholder="e.g. Rahul Mehta"
                  className="h-10 w-full rounded-xl border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12.5px] font-semibold text-lx-navy">Mobile number <span className="text-red-500">*</span></span>
                <input value={form.guardian_phone} onChange={e => set("guardian_phone", e.target.value)} placeholder="+91 98765 43210" inputMode="tel"
                  className="h-10 w-full rounded-xl border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none" />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[12.5px] font-semibold text-lx-navy">Email (optional)</span>
                <input value={form.guardian_email} onChange={e => set("guardian_email", e.target.value)} placeholder="family@example.com" inputMode="email"
                  className="h-10 w-full rounded-xl border border-lx-border bg-white px-3 text-[13.5px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none" />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[12.5px] font-semibold text-lx-navy">Residential address</span>
                <textarea rows={2} value={form.address} onChange={e => set("address", e.target.value)} placeholder="House / street / city"
                  className="w-full rounded-xl border border-lx-border bg-white px-3 py-2 text-[13.5px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none" />
              </label>
            </div>
            <button onClick={submit} disabled={busy || !form.student_name || !form.dob || !form.gender || !form.grade_id || !form.guardian_phone}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-lx-primary px-4 py-3 text-[14px] font-bold text-white shadow-lg shadow-lx-primary/25 transition-colors hover:bg-lx-primary/90 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none">
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Submitting…</> : <><Send className="h-4 w-4" /> Submit application form</>}
            </button>
            <p className="mt-3 text-center text-[11px] text-slate-400">
              By submitting you consent to the school processing this data for admission purposes only.
            </p>
          </div>
        )}

        {state === "ready" && done && (
          <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
            <CheckCircle2 className="mx-auto h-10 w-10 text-lx-positive" />
            <h2 className="mt-3 text-[17px] font-bold text-lx-navy">Application submitted — {done.application_no}</h2>
            <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-lx-ink">
              Your child&apos;s application has been received and formally registered. Our admissions team will verify the
              documents over the next 2–3 working days and contact you on your registered mobile number to schedule the interaction.
            </p>
            {done.guardian_alert?.message && (
              <div className="mx-auto mt-5 max-w-md rounded-xl border border-emerald-100 bg-emerald-50/70 p-4 text-left">
                <p className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wide text-emerald-700">
                  <Clock className="h-3 w-3" /> Confirmation sent to you ({done.guardian_alert.channels?.join(" + ") || "in-app"}):
                </p>
                <pre className="whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-slate-700">{done.guardian_alert.message}</pre>
              </div>
            )}
            <p className="mt-5 text-[12px] text-slate-400">Silver Oak High School · Admissions office · +91 1800 202 4444</p>
          </div>
        )}

        <p className="mt-6 text-center text-[11px] text-slate-400">
          Powered by LearnX School ERP · this link is private and expires automatically
        </p>
      </div>
    </main>
  );
}
