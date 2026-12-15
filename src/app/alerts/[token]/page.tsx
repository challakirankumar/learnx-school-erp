"use client";
import { DLOC } from "@/lib/school/locale";
// Parent secure alert view — the page a guardian lands on from the link inside
// their SMS / email attendance alert. Outside the ERP shell (like /verify/*).
//
// Security: the 48-char token in the URL is a capability secret unique to this
// alert. When the school provisions Clerk keys (clerk.com), this route is also
// protected by Clerk sign-in (middleware) and the API releases the full record
// only after verifying the session and matching it to the guardian on record.
import * as React from "react";
import { use } from "react";
import { useAuth, SignOutButton } from "@clerk/nextjs";
import { CheckCircle2, XCircle, ShieldCheck, Loader2, Printer, Phone, Mail, User, ExternalLink } from "lucide-react";

const CLERK_ON =
  (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "").startsWith("pk_") &&
  (process.env.CLERK_SECRET_KEY || "").startsWith("sk_");

const KEY_STYLE: Record<string, { bg: string; text: string; label: string; short: string }> = {
  present: { bg: "bg-emerald-100", text: "text-emerald-700", label: "Present", short: "P" },
  late: { bg: "bg-blue-100", text: "text-blue-700", label: "Late", short: "L" },
  half_day: { bg: "bg-amber-100", text: "text-amber-700", label: "Half day", short: "HD" },
  leave: { bg: "bg-violet-100", text: "text-violet-700", label: "Leave", short: "LV" },
  absent: { bg: "bg-red-100", text: "text-red-700", label: "Absent", short: "A" },
};

const fmtDate = (d: string) => {
  try { return new Date(d + "T00:00:00").toLocaleDateString(DLOC(), { day: "numeric", month: "short", year: "numeric" }); }
  catch { return d; }
};
const fmtStamp = (s: string) => String(s || "").replace("T", " ").slice(0, 16);

type Meta = { clerk_required: boolean; school: any; alert: any };
type Full = { clerk_protected: boolean; signed_in_as: string | null; school: any; academic_year: any; alert: any; stats: any; last5: any[]; day_log: any[] };

/* ---------- shared shell ---------- */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="lx-doc-print-root min-h-screen bg-[#F4F6FB] px-3 py-6 print:bg-white sm:px-6">
      <div className="mx-auto w-full max-w-[860px]">
        <div className="lx-doc-noprint mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/learnx-logo.png" alt="LearnX" height={30} className="w-auto" style={{ height: 30 }} />
            <span className="text-[12px] text-slate-400">Silver Oak High School · Parent Portal</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D7DFED] bg-white px-3 py-1 text-[11px] font-semibold text-[#172B55]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#3048B8]" /> Secured by Clerk
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

function InvalidCard({ title, message }: { title: string; message: string }) {
  return (
    <Shell>
      <div className="overflow-hidden rounded-2xl border border-[#D7DFED] bg-white shadow-[0_20px_60px_rgba(23,43,85,0.10)]">
        <div className="flex items-start gap-3 border-b border-[#D7DFED] bg-gradient-to-br from-[#EDF1FD] to-[#F3F0FB] px-6 py-4">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
          <div>
            <div className="text-[14px] font-semibold text-[#172B55]">{title}</div>
            <div className="mt-0.5 text-[11.5px] text-slate-500">Attendance alert link — Silver Oak High School</div>
          </div>
        </div>
        <div className="px-6 py-5 text-[13px] leading-relaxed text-slate-600">{message}</div>
      </div>
    </Shell>
  );
}

function LoadingCard() {
  return (
    <Shell>
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#D7DFED] bg-white py-16 text-[13px] text-slate-400 shadow-[0_20px_60px_rgba(23,43,85,0.10)]">
        <Loader2 className="h-4 w-4 animate-spin text-[#3048B8]" /> Opening your attendance alert…
      </div>
    </Shell>
  );
}

/* ---------- pre-auth / sign-in gate ---------- */
function SignInGate({ meta, reason, onRetry }: { meta: Meta; reason?: string; onRetry: () => void }) {
  const here = typeof window !== "undefined" ? window.location.href : "/alerts";
  return (
    <Shell>
      <div className="overflow-hidden rounded-2xl border border-[#D7DFED] bg-white shadow-[0_20px_60px_rgba(23,43,85,0.10)]">
        <div className="border-b border-[#D7DFED] bg-gradient-to-br from-[#EDF1FD] to-[#F3F0FB] px-6 py-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#172B55]">
            <ShieldCheck className="h-4 w-4 text-[#3048B8]" /> Verify your identity to continue
          </div>
          <div className="mt-0.5 text-[11.5px] text-slate-500">
            {meta.school?.name} · attendance alert for {meta.alert?.student_masked} · {fmtDate(meta.alert?.register_date || "")}
          </div>
        </div>
        <div className="px-6 py-6 text-[13px] leading-relaxed text-slate-600">
          <p>
            Dear {meta.alert?.guardian_first_name}, this attendance record is protected. Sign in with the
            <b> phone number or email address the school has on record for your ward</b> — a one-time code or
            magic link will be sent to you.
          </p>
          {reason ? (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-800">{reason}</div>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <a href={`/sign-in?redirect_url=${encodeURIComponent(here)}`}
              className="inline-flex items-center gap-2 rounded-xl bg-[#3048B8] px-4 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#28399c]">
              Continue to secure sign-in <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button onClick={onRetry} className="rounded-xl border border-[#D7DFED] px-4 py-2.5 text-[12.5px] font-medium text-slate-600 hover:bg-[#F4F6FB]">
              I have signed in — retry
            </button>
          </div>
          <p className="mt-4 text-[11.5px] text-slate-400">
            Sign-in is powered by <a href="https://clerk.com/" target="_blank" rel="noreferrer" className="font-medium text-[#3048B8] hover:underline">Clerk</a>.
            The link in your SMS/email is personal — do not forward it.
          </p>
        </div>
      </div>
    </Shell>
  );
}

/* ---------- full record view ---------- */
function FullView({ full, onPrint }: { full: Full; onPrint: () => void }) {
  const a = full.alert, s = full.stats, school = full.school;
  const kindAbsent = a.kind === "absent";
  const belowLine = s.rate !== null && s.rate < 75;
  const riskTone: Record<string, string> = {
    critical: "bg-red-50 text-red-700 border-red-200", at_risk: "bg-orange-50 text-orange-700 border-orange-200",
    watch: "bg-amber-50 text-amber-700 border-amber-200", good: "bg-lime-50 text-lime-700 border-lime-200",
    on_track: "bg-emerald-50 text-emerald-700 border-emerald-200", new: "bg-slate-50 text-slate-600 border-slate-200",
  };
  return (
    <Shell>
      {/* action bar (screen only) */}
      <div className="lx-doc-noprint mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11.5px] text-slate-500">
          {full.clerk_protected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Verified{full.signed_in_as ? ` · ${full.signed_in_as}` : ""}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Protected by unique secure link code
            </span>
          )}
          <span>opened {a.view_count}×</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onPrint}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#3048B8] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#28399c]">
            <Printer className="h-3.5 w-3.5" /> Print / Save as PDF
          </button>
          {CLERK_ON && full.clerk_protected ? (
            <SignOutButton>
              <button className="rounded-xl border border-[#D7DFED] bg-white px-3.5 py-2 text-[12.5px] font-medium text-slate-600 hover:bg-[#F4F6FB]">Sign out</button>
            </SignOutButton>
          ) : null}
        </div>
      </div>

      {!full.clerk_protected ? (
        <div className="lx-doc-noprint mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11.5px] leading-relaxed text-amber-800">
          This record is guarded by the link&apos;s unique 48-character secure code. Additional school-wide sign-in
          (phone code / magic link via <a href="https://clerk.com/" target="_blank" rel="noreferrer" className="font-semibold underline">Clerk</a>)
          activates as soon as the school adds its Clerk keys — administrators: Settings → School Settings → Alert Delivery.
        </div>
      ) : null}

      {/* A4 document */}
      <div className="lx-doc-page mx-auto rounded-xl px-8 py-9 shadow-[0_18px_50px_rgba(23,43,85,0.13)] sm:px-10">
        {/* letterhead */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#172B55] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#172B55] text-[15px] font-extrabold text-white">SO</div>
            <div>
              <div className="text-[17px] font-extrabold tracking-tight text-[#172B55]">{school.school_name}</div>
              <div className="text-[10.5px] text-slate-500">{school.campus_address}, {school.city} · {school.primary_board} affiliated</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#3048B8]">Parent attendance alert</div>
            <div className="mt-0.5 text-[11px] text-slate-500">Session {full.academic_year?.name}</div>
            <div className="text-[11px] text-slate-500">Issued {fmtStamp(a.sent_at)}</div>
          </div>
        </div>

        {/* headline */}
        <div className={`mt-5 rounded-xl border px-4 py-3 ${kindAbsent ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={`text-[14px] font-extrabold ${kindAbsent ? "text-red-700" : "text-amber-700"}`}>
              {kindAbsent ? "MARKED ABSENT" : "MARKED HALF DAY"} — {fmtDate(a.register_date)} ({a.weekday})
            </div>
            <div className="text-[11.5px] font-semibold text-slate-600">{a.grade} · Section {a.section}</div>
          </div>
          <div className="mt-1 text-[11.5px] text-slate-500">
            Daily class register, submitted by the class teacher and delivered to {a.guardian_name || "the guardian"} by SMS / email.
          </div>
        </div>

        {/* student identity */}
        <div className="mt-4 grid grid-cols-2 gap-2 text-[11.5px] sm:grid-cols-4">
          {[
            ["Student", a.student_name], ["Admission No.", a.admission_no || "—"],
            ["Class", `${a.grade} · ${a.section}`], ["Class teacher", a.class_teacher || "—"],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-lg bg-[#F4F6FB] px-3 py-2">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">{k}</div>
              <div className="mt-0.5 font-semibold text-[#172B55]">{v}</div>
            </div>
          ))}
        </div>

        {/* stats */}
        <div className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Attendance record till date</div>
        <div className="mt-2 flex flex-wrap items-stretch gap-2.5">
          <div className="flex min-w-[150px] flex-col justify-center rounded-xl border border-[#D7DFED] bg-gradient-to-br from-[#EDF1FD] to-white px-4 py-3">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">Attendance rate</div>
            <div className={`text-[26px] font-extrabold leading-tight ${belowLine ? "text-red-600" : "text-emerald-600"}`}>
              {s.rate === null ? "—" : `${s.rate}%`}
            </div>
            <div className="text-[10px] text-slate-500">class average {s.class_average === null ? "—" : `${s.class_average}%`}</div>
          </div>
          <div className={`flex items-center rounded-xl border px-4 py-3 text-[12px] font-semibold ${riskTone[s.risk?.level] || riskTone.new}`}>
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-wider opacity-70">CBSE 75% eligibility</div>
              <div className="mt-0.5">{belowLine ? `Below the line (${s.rate}%) — urgent` : "Above the line"}</div>
              <div className="mt-0.5 text-[10.5px] font-medium opacity-80">{s.risk?.label || ""}</div>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-3 gap-1.5 sm:grid-cols-6">
            {[
              ["Days", s.days], ["Present", s.present], ["Absent", s.absent],
              ["Half day", s.half_day], ["Late", s.late], ["Leave", s.leave],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-lg bg-[#F4F6FB] px-2 py-1.5 text-center">
                <div className="text-[15px] font-extrabold tabular-nums text-[#172B55]">{v as number ?? 0}</div>
                <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{k}</div>
              </div>
            ))}
          </div>
        </div>

        {/* last 5 + day log */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Last 5 school days</span>
          {(full.last5 || []).map((d, i) => {
            const st = KEY_STYLE[d.key] || KEY_STYLE.absent;
            return (
              <span key={i} className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-bold ${st.bg} ${st.text}`}>
                {st.short} · {d.date.slice(5)}
              </span>
            );
          })}
          {!(full.last5 || []).length ? <span className="text-[11px] text-slate-400">no prior record</span> : null}
        </div>
        <div className="mt-3">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Day log — last {full.day_log?.length || 0} recorded days</div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {(full.day_log || []).map((d, i) => {
              const dot: Record<string, string> = { present: "bg-emerald-400", late: "bg-blue-400", half_day: "bg-amber-400", leave: "bg-violet-400", absent: "bg-red-400" };
              return <span key={i} title={`${fmtDate(d.date)} — ${KEY_STYLE[d.key]?.label || d.key}`} className={`h-3.5 w-3.5 rounded-[4px] ${dot[d.key] || "bg-slate-300"}`} />;
            })}
            {!(full.day_log || []).length ? <span className="text-[11px] text-slate-400">—</span> : null}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-3 text-[9.5px] text-slate-400">
            {Object.entries(KEY_STYLE).map(([k, v]) => (
              <span key={k} className="inline-flex items-center gap-1">
                <span className={`inline-block h-2.5 w-2.5 rounded-[3px] ${v.bg.replace("100", "400")}`} /> {v.label}
              </span>
            ))}
          </div>
        </div>

        {/* the exact message delivered */}
        <div className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Message delivered to the guardian</div>
        <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-[#D7DFED] bg-[#FAFBFE] px-4 py-3.5 font-sans text-[11.5px] leading-relaxed text-[#172B55]">{a.message}</pre>

        {/* contacts */}
        <div className="mt-4 grid gap-2 text-[11.5px] sm:grid-cols-3">
          <div className="flex items-center gap-2 rounded-lg bg-[#F4F6FB] px-3 py-2">
            <User className="h-3.5 w-3.5 text-[#3048B8]" /><div><b>Class teacher</b><div className="text-slate-500">{a.class_teacher || "—"}</div></div>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-[#F4F6FB] px-3 py-2">
            <Phone className="h-3.5 w-3.5 text-[#3048B8]" /><div><b>School office</b><div className="text-slate-500">{school.official_phone}</div></div>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-[#F4F6FB] px-3 py-2">
            <Mail className="h-3.5 w-3.5 text-[#3048B8]" /><div><b>Email</b><div className="text-slate-500">{school.official_email}</div></div>
          </div>
        </div>

        {/* signatures */}
        <div className="mt-8 grid grid-cols-3 gap-6 text-center text-[10.5px] text-slate-500">
          <div className="border-t border-slate-300 pt-1.5">Class teacher</div>
          <div className="border-t border-slate-300 pt-1.5">School seal</div>
          <div className="border-t border-slate-300 pt-1.5">Principal</div>
        </div>

        <div className="mt-5 border-t border-[#E5EAF3] pt-3 text-center text-[9.5px] leading-relaxed text-slate-400">
          Computer-generated parent alert from {school.school_name} · delivered via SMS gateway / email · link personal to {a.guardian_name || "the guardian"}<br />
          Opened {a.view_count} time(s) · first opened {a.viewed_at ? fmtStamp(a.viewed_at) : "just now"} · authentication by Clerk (clerk.com)
        </div>
      </div>
    </Shell>
  );
}

/* ---------- data flow ---------- */
async function fetchJson(url: string, authorization?: string) {
  const headers: Record<string, string> = {};
  if (authorization) headers.authorization = authorization;
  const res = await fetch(url, { headers, cache: "no-store" });
  let data: any = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data: data && typeof data === "object" ? data : { ok: false } };
}

function AlertBody({ token }: { token: string }) {
  // Clerk-aware body — mounted only when CLERK_ON (useAuth needs the provider).
  const { isLoaded, getToken } = useAuth();
  const [meta, setMeta] = React.useState<Meta | null>(null);
  const [full, setFull] = React.useState<Full | null>(null);
  const [state, setState] = React.useState<"loading" | "need_signin" | "wrong_guardian" | "invalid" | "error">("loading");
  const [reason, setReason] = React.useState<string>("");
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const m = await fetchJson(`/api/class-attendance/public/alert/${encodeURIComponent(token)}`);
      if (cancelled) return;
      if (m.status === 404) { setState("invalid"); return; }
      if (!m.data?.ok) { setState("error"); return; }
      setMeta(m.data as Meta);
    })();
    return () => { cancelled = true; };
  }, [token]);

  React.useEffect(() => {
    if (!meta) return;
    let cancelled = false;
    (async () => {
      setState("loading"); setReason("");
      const auth = CLERK_ON && isLoaded ? `Bearer ${await getToken()}` : undefined;
      const f = await fetchJson(`/api/class-attendance/public/alert/${encodeURIComponent(token)}/full`, auth);
      if (cancelled) return;
      if (f.status === 401) { setState("need_signin"); return; }
      if (f.status === 403) { setState("wrong_guardian"); setReason(f.data?.error || ""); return; }
      if (f.status === 404) { setState("invalid"); return; }
      if (!f.data?.ok) { setState("error"); setReason(f.data?.error || ""); return; }
      setFull(f.data as Full); setState("done" as any);
    })();
    return () => { cancelled = true; };
  }, [meta, isLoaded, token, nonce]);

  const onPrint = () => {
    document.body.classList.add("lx-doc-printing");
    const cleanup = () => { document.body.classList.remove("lx-doc-printing"); window.removeEventListener("afterprint", cleanup); };
    window.addEventListener("afterprint", cleanup);
    window.print();
    setTimeout(cleanup, 2000);
  };

  if (state === "invalid") return <InvalidCard title="Alert link not recognised"
    message="This alert link is invalid, has been withdrawn, or was copied incompletely. Please use the exact link from the SMS or email you received, or contact the school office for a fresh copy." />;
  if (state === "error") return <InvalidCard title="Could not open the alert"
    message={reason || "The attendance service is briefly unavailable. Please refresh in a moment."} />;
  if (state === "wrong_guardian" && meta) return <SignInGate meta={meta} reason={reason || "This alert is addressed to a different guardian."} onRetry={() => setNonce((n) => n + 1)} />;
  if (state === "need_signin" && meta) return <SignInGate meta={meta} reason={CLERK_ON && !isLoaded ? "Finishing the secure session check…" : undefined} onRetry={() => setNonce((n) => n + 1)} />;
  if (state === "loading" || !full) return <LoadingCard />;
  return <FullView full={full} onPrint={onPrint} />;
}

function PlainBody({ token }: { token: string }) {
  // No Clerk keys yet — the token itself guards access.
  const [full, setFull] = React.useState<Full | null>(null);
  const [state, setState] = React.useState<"loading" | "invalid" | "error">("loading");
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const f = await fetchJson(`/api/class-attendance/public/alert/${encodeURIComponent(token)}/full`);
      if (cancelled) return;
      if (f.status === 404) { setState("invalid"); return; }
      if (!f.data?.ok) { setState("error"); setReason(f.data?.error || ""); return; }
      setFull(f.data as Full);
    })();
    return () => { cancelled = true; };
  }, [token]);

  const onPrint = () => {
    document.body.classList.add("lx-doc-printing");
    const cleanup = () => { document.body.classList.remove("lx-doc-printing"); window.removeEventListener("afterprint", cleanup); };
    window.addEventListener("afterprint", cleanup);
    window.print();
    setTimeout(cleanup, 2000);
  };

  if (state === "invalid") return <InvalidCard title="Alert link not recognised"
    message="This alert link is invalid, has been withdrawn, or was copied incompletely. Please use the exact link from the SMS or email you received, or contact the school office for a fresh copy." />;
  if (state === "error") return <InvalidCard title="Could not open the alert" message={reason || "The attendance service is briefly unavailable. Please refresh in a moment."} />;
  if (!full) return <LoadingCard />;
  return <FullView full={full} onPrint={onPrint} />;
}

export default function ParentAlertPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return CLERK_ON ? <AlertBody token={token} /> : <PlainBody token={token} />;
}
