"use client";
// BNR Admissions — campus-visit enquiry desk (ADM-01..04) for the existing LearnX
// Admissions module: enquiry list with status pills, follow-ups, close-as-lost,
// Smart Duplicate Guard (inline while typing + decision dialog on save),
// Convert → prefilled 7-step wizard hand-off, and the Admit dialog
// (ADM-07/08: section, admission number, identifiers with masked reveal,
// fee structure preview, services reminder). All numbers come from the live API.
import * as React from "react";
import {
  Plus, Phone, Ban, Eye, Loader2, CheckCircle2, AlertTriangle, ArrowRight, GraduationCap, Sparkles,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api, INR } from "@/lib/school/api";
import {
  Button, Select, SearchInput, DataTable, Pager, StatusChip, Modal, Field, inputCls,
  EmptyState, LoadingSkeleton, ErrorState, useApi, Banner, Panel,
} from "./shared";

const ID_TYPES = ["PEN", "AADHAAR", "APAAR", "SACSID"] as const;
const ENQ_SOURCES = ["Campus Visit", "Walk-in", "Website", "Referral", "Phone"];
const FOLLOWUP_OUTCOMES = ["Called", "Visited", "Email", "WhatsApp"];
const TODAY = () => new Date().toISOString().slice(0, 10);
const CONVERTIBLE = ["New", "Follow-up", "Visit Scheduled", "Visited"];

/* BNR enquiry statuses get the same chip palette family as the LearnX STATUS_STYLE map. */
const ENQ_STATUS_CLS: Record<string, string> = {
  "New": "bg-blue-50 text-blue-700 border-blue-200",
  "Follow-up": "bg-amber-50 text-amber-700 border-amber-200",
  "Visit Scheduled": "bg-cyan-50 text-cyan-700 border-cyan-200",
  "Visited": "bg-blue-50 text-blue-700 border-blue-200",
  "Converted": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Closed-Lost": "bg-red-50 text-red-700 border-red-200",
};
const EnqChip = ({ s }: { s?: string | null }) => <StatusChip status={s || undefined} className={ENQ_STATUS_CLS[s || ""] || undefined} />;

/* Identifier format rules (ADM-08) — mirrored from the server so the UI can warn
   before submit. The checksum (Verhoeff) stays server-side; errors come back in
   identifier_errors / the admit 400 message. */
export function identifierFormatError(type: string, value: string | null | undefined): string | null {
  const v = String(value ?? "").trim();
  if (!v) return null;
  if (type === "AADHAAR") { if (!/^[2-9]\d{11}$/.test(v)) return "Aadhaar must be 12 digits and not start with 0 or 1"; }
  else if (type === "APAAR") { if (!/^\d{12}$/.test(v)) return "APAAR ID must be 12 digits"; }
  else if (type === "PEN") { if (!/^\d{11}$/.test(v)) return "PEN must be 11 digits"; }
  else if (type === "SACSID") { if (!/^[A-Za-z0-9]{1,30}$/.test(v)) return "SACSID must be 1-30 letters/digits"; }
  return null;
}

/* Guardian phones render masked in duplicate cards (the API returns the raw number). */
function maskPhone(p: string | null | undefined): string {
  const v = String(p ?? "").trim();
  if (!v) return "—";
  if (/[^0-9]/.test(v)) return v; // already masked / formatted upstream
  return v.length <= 4 ? v : `${"•".repeat(Math.max(3, v.length - 4))}${v.slice(-4)}`;
}

/* ============================ A. ENQUIRIES TAB ============================ */

export function BnrEnquiriesTab({
  search, onSearch, newOpen, onNewOpen, onNotice, initialGradeId, presetNonce,
}: {
  search: string;
  onSearch: (v: string) => void;
  newOpen: boolean;
  onNewOpen: (v: boolean) => void;
  onNotice?: (n: { tone: "info" | "success" | "danger" | "ai"; text: string } | null) => void;
  initialGradeId?: string;   // ADM-02: the KG Campus Visits card opens this list pre-filtered (grade = KG)
  presetNonce?: number;      // bump to re-apply the preset (clicking the card again after clearing)
}) {
  const navigate = useApp(s => s.navigate);
  const [status, setStatus] = React.useState("");
  const [gradeId, setGradeId] = React.useState(String(initialGradeId || ""));
  const [page, setPage] = React.useState(1);
  const [fuTarget, setFuTarget] = React.useState<any>(null);
  const [closeTarget, setCloseTarget] = React.useState<any>(null);
  const [busy, setBusy] = React.useState<number | null>(null);
  React.useEffect(() => { if (presetNonce) { setGradeId(String(initialGradeId || "")); setPage(1); } }, [presetNonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const facetsQ = useApi<any>("/api/students/facets");
  const listQ = useApi<any>(
    `/api/bnr/enquiries?q=${encodeURIComponent(search || "")}&status=${encodeURIComponent(status)}&grade_id=${encodeURIComponent(gradeId)}&page=${page}&limit=15`,
    [search, status, gradeId, page],
  );

  const grades: any[] = facetsQ.data?.grades || [];
  const counts: Record<string, number> = listQ.data?.counts || {};
  const statuses: string[] = listQ.data?.statuses || [];
  const allCount = statuses.reduce((t, s) => t + (counts[s] || 0), 0);

  const convert = async (row: any) => {
    setBusy(row.id);
    try {
      const r = await api<any>(`/api/bnr/enquiries/${row.id}/convert`, { method: "POST" });
      // Spec contract: navigate with the draft's enquiry_id, titled "Application — <student>".
      const enqId = r.draft?.enquiry_id ?? r.enquiry?.id ?? row.id;
      navigate("admissions", "manual", { enquiry_id: enqId }, `Application — ${r.enquiry?.student_name || row.student_name}`);
    } catch (e: any) {
      onNotice?.({ tone: "danger", text: `Convert failed for ${row.enquiry_no}: ${e.message}` });
      listQ.reload();
    } finally { setBusy(null); }
  };

  const onCreated = (enquiry: any, forced: boolean) => {
    onNewOpen(false);
    listQ.reload();
    onNotice?.({
      tone: "success",
      text: `${enquiry.enquiry_no} created — ${enquiry.student_name} · ${enquiry.grade || "grade pending"}${forced ? " (new record despite duplicate matches — reason logged on the follow-up trail)" : ""}. Next follow-up ${enquiry.next_followup_on || "not set"}.`,
    });
  };
  const onLinked = (message: string) => {
    onNewOpen(false);
    onNotice?.({ tone: "info", text: message });
  };

  const rows: any[] = listQ.data?.enquiries || [];
  const pillCls = (on: boolean) => `rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
    on ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA] hover:text-lx-navy"}`;

  return (
    <Panel
      title="Enquiry desk"
      subtitle="Campus visits, calls and walk-ins — follow up, then convert to an application"
    >
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={v => { onSearch(v); setPage(1); }}
          placeholder="Search name, phone, enquiry no…"
          className="w-full sm:w-64"
        />
        <Select
          value={gradeId}
          onChange={v => { setGradeId(v); setPage(1); }}
          placeholder="All grades"
          className="w-40"
          options={[{ value: "kg", label: "KG (all)" }, ...grades.map(g => ({ value: String(g.id), label: g.name }))]}
        />
        <Button variant="primary" size="sm" icon={Plus} className="sm:ml-auto" onClick={() => onNewOpen(true)}>New Enquiry</Button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        <button className={pillCls(status === "")} onClick={() => { setStatus(""); setPage(1); }}>
          All <span className="ml-1 text-[11px] font-bold text-slate-400">{allCount}</span>
        </button>
        {statuses.map(s => (
          <button key={s} className={pillCls(status === s)} onClick={() => { setStatus(s); setPage(1); }}>
            {s} <span className="ml-1 text-[11px] font-bold text-slate-400">{counts[s] || 0}</span>
          </button>
        ))}
      </div>

      <div className="mt-3">
        {listQ.error ? (
          <ErrorState message={listQ.error} onRetry={listQ.reload} />
        ) : listQ.loading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <>
            <DataTable
              rows={rows}
              rowKey={r => r.id}
              columns={[
                { key: "enquiry_no", label: "Enquiry", render: r => (
                  <div>
                    <div className="font-semibold text-lx-navy">{r.enquiry_no}</div>
                    <div className="text-[11px] text-slate-400">{r.enquiry_date || "—"}</div>
                  </div>) },
                { key: "student_name", label: "Student / Family", render: r => (
                  <div>
                    <div className="font-medium">{r.student_name}</div>
                    <div className="text-[11px] text-slate-400">{r.family_name || "—"}</div>
                  </div>) },
                { key: "guardian_phone", label: "Phone", render: r => r.guardian_phone || "—" },
                { key: "grade", label: "Grade", render: r => (
                  <div>
                    <div>{r.grade || "—"}</div>
                    {r.current_school && <div className="max-w-[200px] truncate text-[11px] text-slate-400" title={r.current_school}>{r.current_school}</div>}
                  </div>) },
                { key: "status", label: "Status", render: r => (
                  <div>
                    <EnqChip s={r.status} />
                    {r.status === "Closed-Lost" && r.close_reason && (
                      <div className="mt-0.5 max-w-[220px] truncate text-[11px] text-slate-400" title={r.close_reason}>{r.close_reason}</div>
                    )}
                  </div>) },
                { key: "next_followup_on", label: "Next follow-up", render: r => {
                  if (!r.next_followup_on) return <span className="text-slate-400">—</span>;
                  const overdue = r.next_followup_on < TODAY();
                  return (
                    <span className={overdue ? "font-semibold text-red-600" : ""} title={overdue ? "Follow-up is overdue" : undefined}>
                      {r.next_followup_on}{overdue ? " · overdue" : ""}
                    </span>
                  );
                } },
                { key: "actions", label: "Actions", className: "text-right", render: r => {
                  if (r.status === "Converted") return <ConvertedAppLink id={r.converted_application_id} />;
                  return (
                    <div className="flex items-center justify-end gap-1.5">
                      <Button size="sm" variant="outline" icon={Phone} onClick={() => setFuTarget(r)}>Follow-up</Button>
                      {CONVERTIBLE.includes(r.status) && (
                        <Button size="sm" variant="primary" disabled={busy === r.id} onClick={() => convert(r)}
                          title="Creates a prefilled application from this enquiry">
                          {busy === r.id ? "Converting…" : "Convert →"}
                        </Button>
                      )}
                      {r.status !== "Closed-Lost" && (
                        <button aria-label={`Close ${r.student_name} as lost`} title="Close as lost (reason required)"
                          onClick={() => setCloseTarget(r)}
                          className="rounded-md border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50">
                          <Ban className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                } },
              ]}
              empty={<EmptyState title="No enquiries match your filters" description="Clear the search or status pills — or log the first campus-visit enquiry." icon={Phone} />}
            />
            <div className="mt-3">
              <Pager page={page} total={listQ.data?.total || 0} limit={15} onPage={setPage} unit="enquiries" />
            </div>
          </>
        )}
      </div>

      <NewEnquiryModal
        open={newOpen}
        onClose={() => onNewOpen(false)}
        grades={grades}
        onCreated={onCreated}
        onLinked={onLinked}
      />
      <FollowUpModal
        target={fuTarget}
        onClose={() => setFuTarget(null)}
        onSaved={msg => { setFuTarget(null); listQ.reload(); onNotice?.({ tone: "success", text: msg }); }}
      />
      <CloseEnquiryModal
        target={closeTarget}
        onClose={() => setCloseTarget(null)}
        onSaved={msg => { setCloseTarget(null); listQ.reload(); onNotice?.({ tone: "success", text: msg }); }}
      />
    </Panel>
  );
}

/* Converted rows link straight to the existing application detail; the number is
   lazy-loaded (the enquiry payload carries only converted_application_id). */
function ConvertedAppLink({ id }: { id: number | null }) {
  const navigate = useApp(s => s.navigate);
  const q = useApi<any>(id ? `/api/admissions/applications/${id}` : null, [id]);
  if (!id) return <span className="text-[11.5px] text-slate-400">—</span>;
  const no = q.data?.application?.application_no;
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="text-[11.5px] text-slate-400">{q.loading ? "…" : no ? `→ ${no}` : `→ #${id}`}</span>
      <Button size="sm" variant="soft" icon={ArrowRight} onClick={() => navigate("admissions", "application", { id }, no || `Application ${id}`)}>
        View application
      </Button>
    </div>
  );
}

/* ---------- Follow-up modal (logs via POST followups; reloads the list) ---------- */
function FollowUpModal({ target, onClose, onSaved }: { target: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const [note, setNote] = React.useState("");
  const [outcome, setOutcome] = React.useState("");
  const [nextOn, setNextOn] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const histQ = useApi<any>(target ? `/api/bnr/enquiries/${target.id}` : null, [target?.id]);
  // R3 #5 — Enquiry assistant (advisory only): suggested next follow-up, a call
  // script and conversion likelihood with stated factors. Never posts or sends.
  const [assist, setAssist] = React.useState<any>(null);
  const [assistBusy, setAssistBusy] = React.useState(false);
  const loadAssist = async () => {
    setAssistBusy(true);
    try { setAssist(await api<any>(`/api/bnr/enquiries/${target.id}/assistant`)); } catch { setAssist(null); }
    setAssistBusy(false);
  };

  React.useEffect(() => { setNote(""); setOutcome(""); setNextOn(""); setErr(""); setAssist(null); }, [target]);

  const save = async () => {
    if (!note.trim()) { setErr("A follow-up note is required"); return; }
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/bnr/enquiries/${target.id}/followups`, {
        method: "POST",
        body: JSON.stringify({ note: note.trim(), outcome: outcome || undefined, next_followup_on: nextOn || undefined }),
      });
      onSaved(`Follow-up logged on ${r.enquiry.enquiry_no} — status ${r.enquiry.status}${r.enquiry.next_followup_on ? ` · next ${r.enquiry.next_followup_on}` : ""}.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open={!!target} onClose={onClose} title="Log follow-up" eyebrow="ADMISSIONS DESK"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Phone} disabled={busy} onClick={save}>{busy ? "Saving…" : "Save follow-up"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <p className="text-[13px] text-lx-ink">
        Logging a touchpoint for <b className="text-lx-navy">{target?.student_name}</b> ({target?.enquiry_no} · {target?.grade || "—"}).
        A visit date in the note moves the enquiry to “Visit Scheduled” automatically; a first follow-up moves “New” to “Follow-up”.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Note" required error={!note.trim() && err ? "A follow-up note is required" : ""} hint="What happened — visible on the enquiry trail with your name.">
            <textarea rows={3} className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Parents visited the Grade 5 wing; fee structure shared." />
          </Field>
        </div>
        <Field label="Outcome">
          <select className={inputCls} value={outcome} onChange={e => setOutcome(e.target.value)}>
            <option value="">Select…</option>
            {FOLLOWUP_OUTCOMES.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </Field>
        <Field label="Next follow-up date" hint="Sets the next due date on the enquiry.">
          <input type="date" className={inputCls} value={nextOn} onChange={e => setNextOn(e.target.value)} />
        </Field>
      </div>

      {/* R3 #5 — Enquiry assistant, advisory only */}
      <div className="mt-3 rounded-xl border border-[#D9DCF5] bg-[#F6F6FE] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[12px] font-bold text-lx-navy"><Sparkles className="h-3.5 w-3.5 text-lx-primary" /> Enquiry assistant <span className="font-normal text-slate-400">— suggests the next step, never acts</span></span>
          <Button size="sm" variant="outline" disabled={assistBusy || !target} onClick={loadAssist}>{assistBusy ? "Thinking…" : assist ? "Refresh" : "Suggest"}</Button>
        </div>
        {assist && (
          <div className="mt-2 space-y-2 text-[12px] text-lx-ink">
            <div className="flex flex-wrap items-center gap-2">
              <span>Suggested next follow-up: <b className="text-lx-navy">{assist.suggested_next_followup}</b></span>
              <Button size="sm" variant="outline" onClick={() => setNextOn(assist.suggested_next_followup)}>Use date</Button>
              <span className="text-slate-500">{assist.rationale}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span>Conversion likelihood: <b className={assist.likelihood.score >= 70 ? "text-emerald-700" : assist.likelihood.score >= 40 ? "text-amber-600" : "text-red-600"}>{assist.likelihood.score}% {assist.likelihood.band}</b></span>
              {assist.likelihood.factors.map((f: any, i: number) => (
                <span key={i} className="rounded-md border border-lx-border bg-white px-1.5 py-px text-[10.5px]" title={f.note}>{f.factor} {f.points > 0 ? `+${f.points}` : f.points}</span>
              ))}
            </div>
            <details className="rounded-lg border border-lx-border bg-white p-2">
              <summary className="cursor-pointer text-[11.5px] font-semibold text-lx-navy">Call script</summary>
              <ul className="mt-1.5 space-y-1">
                {assist.call_script.map((line: string, i: number) => <li key={i} className="text-[11.5px] leading-snug">{line}</li>)}
              </ul>
            </details>
            <p className="text-[10.5px] text-slate-400">{assist.guardrail}</p>
          </div>
        )}
      </div>

      {histQ.data?.followups?.length ? (
        <div className="mt-3 rounded-xl border border-lx-border bg-lx-soft/50 p-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Recent follow-ups ({histQ.data.followups.length})</p>
          <ul className="learnx-scroll mt-1.5 max-h-36 space-y-1.5 overflow-y-auto">
            {histQ.data.followups.slice(0, 8).map((h: any) => (
              <li key={h.id} className="text-[11.5px] leading-snug text-lx-ink">
                <span className="font-semibold text-lx-navy">{h.outcome || "Note"}</span> — {h.note}
                <span className="text-slate-400"> · {h.user_name || "desk"} · {String(h.at || "").slice(0, 16)}{h.next_followup_on ? ` · next ${h.next_followup_on}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Modal>
  );
}

/* ---------- Close-as-lost modal (PATCH status Closed-Lost + reason) ---------- */
function CloseEnquiryModal({ target, onClose, onSaved }: { target: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => { setReason(""); setErr(""); }, [target]);

  const save = async () => {
    if (reason.trim().length < 5) { setErr("A close reason is required (min 5 characters)"); return; }
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/bnr/enquiries/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Closed-Lost", close_reason: reason.trim() }),
      });
      onSaved(`${r.enquiry.enquiry_no} closed as lost — the reason is recorded on the enquiry.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open={!!target} onClose={onClose} title="Close enquiry as lost" eyebrow="ADMISSIONS DESK"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={busy || reason.trim().length < 5} onClick={save}>{busy ? "Closing…" : "Close as lost"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <p className="text-[13px] text-lx-ink">
        Closing <b className="text-lx-navy">{target?.student_name}</b> ({target?.enquiry_no}). The reason is stored on the record —
        closed enquiries stay searchable but are skipped by the duplicate guard.
      </p>
      <div className="mt-3">
        <Field label="Close reason" required error={err && reason.trim().length < 5 ? err : ""} hint="e.g. Chose another school / not reachable / deferred to next year.">
          <textarea rows={3} className={inputCls} value={reason} onChange={e => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------- New Enquiry modal (ADM-01) + Smart Duplicate Guard ---------- */
function NewEnquiryModal({
  open, onClose, grades, onCreated, onLinked,
}: {
  open: boolean;
  onClose: () => void;
  grades: any[];
  onCreated: (enquiry: any, forced: boolean) => void;
  onLinked: (message: string) => void;
}) {
  const blank = () => ({
    student_name: "", family_name: "", guardian_phone: "", grade_id: "",
    current_school: "", enquiry_date: TODAY(), visit_at: "",
    source: "Campus Visit", counsellor: "", remarks: "", next_followup_on: "",
  });
  const [f, setF] = React.useState<any>(blank());
  const [showErrors, setShowErrors] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [checking, setChecking] = React.useState(false);
  const [dupes, setDupes] = React.useState<any[] | null>(null);
  const [decision, setDecision] = React.useState<any[] | null>(null);
  const [reason, setReason] = React.useState("");
  const [linking, setLinking] = React.useState(false);

  React.useEffect(() => {
    if (open) { setF(blank()); setShowErrors(false); setErr(""); setDupes(null); setDecision(null); setReason(""); }
  }, [open]);

  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));

  /* Inline duplicate guard — debounced while name + phone are being typed. */
  React.useEffect(() => {
    const name = f.student_name.trim();
    const phone = f.guardian_phone.trim();
    if (name.length < 3 || phone.length < 3) { setDupes(null); setChecking(false); return; }
    setChecking(true);
    const t = setTimeout(() => {
      api<any>("/api/bnr/duplicates/check", {
        method: "POST",
        body: JSON.stringify({ name, phone, ...(f.grade_id ? { grade_id: Number(f.grade_id) } : {}) }),
      }).then(r => { setDupes(r.candidates || []); setChecking(false); })
        .catch(() => { setDupes(null); setChecking(false); });
    }, 600);
    return () => clearTimeout(t);
  }, [f.student_name, f.guardian_phone, f.grade_id]);

  const phoneOk = /^\d{10}$/.test(f.guardian_phone.trim());
  const valid = f.student_name.trim() && f.family_name.trim() && phoneOk && f.grade_id && f.enquiry_date;
  const errs = {
    student_name: showErrors && !f.student_name.trim() ? "Student name is required" : "",
    family_name: showErrors && !f.family_name.trim() ? "Family name is required" : "",
    guardian_phone: showErrors ? (!f.guardian_phone.trim() ? "Parent/guardian phone is required" : !phoneOk ? "Enter the 10-digit mobile number" : "") : "",
    grade_id: showErrors && !f.grade_id ? "Grade interested is required" : "",
    enquiry_date: showErrors && !f.enquiry_date ? "Enquiry date is required" : "",
  };

  const save = async (force = false, why = "") => {
    if (!valid) { setShowErrors(true); return; }
    setBusy(true); setErr("");
    try {
      const body: any = {
        student_name: f.student_name.trim(),
        family_name: f.family_name.trim(),
        guardian_phone: f.guardian_phone.trim(),
        grade_id: Number(f.grade_id),
        current_school: f.current_school.trim() || undefined,
        enquiry_date: f.enquiry_date || undefined,
        visit_at: f.visit_at || undefined,
        source: f.source || undefined,
        counsellor: f.counsellor.trim() || undefined,
        remarks: f.remarks.trim() || undefined,
        next_followup_on: f.next_followup_on || undefined,
      };
      if (force) { body.force = true; body.duplicate_reason = why.trim(); }
      const r = await api<any>("/api/bnr/enquiries", { method: "POST", body: JSON.stringify(body) });
      if (r.created === false && Array.isArray(r.duplicates) && r.duplicates.length) { setDecision(r.duplicates); return; }
      onCreated(r.enquiry, force);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  /* “Link to existing” — no new record is created; resolve a human label for the banner. */
  const linkExisting = async () => {
    if (!decision?.length) return;
    const top = decision[0];
    setLinking(true);
    let label = `existing ${top.record_type} #${top.id}`;
    try {
      if (top.record_type === "enquiry") {
        const r = await api<any>(`/api/bnr/enquiries/${top.id}`);
        label = r.enquiry?.enquiry_no || label;
      } else if (top.record_type === "applicant") {
        const r = await api<any>(`/api/admissions/applications/${top.id}`);
        label = r.application?.application_no || label;
      }
    } catch { /* keep the generic label */ }
    setLinking(false);
    onLinked(`Linked to ${label} — no new record created.`);
  };

  const shownDupes: any[] = decision || dupes || [];

  return (
    <Modal open={open} onClose={onClose} title="New Enquiry" eyebrow="ADMISSIONS DESK · ADM-01" wide
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Plus} disabled={busy} onClick={() => save()}>
          {busy ? "Saving…" : "Save Enquiry"}
        </Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}

      {decision ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-[13px] font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4" /> Duplicate matches found — choose what to do
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-amber-900">
            The guard matched this name/phone against existing records (shown below). Nothing is saved yet:
            link to the existing record, or create a new one with a reason (audit-logged on the follow-up trail).
          </p>
          <div className="mt-3">
            <Field label="Reason for creating a new record" required
              error={reason.trim() && reason.trim().length < 3 ? "A short reason is required" : ""}
              hint="e.g. Sibling of the matched student — separate admission.">
              <input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="Why a new record despite the match?" />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => { setDecision(null); setReason(""); }}>Keep editing</Button>
            <Button variant="outline" disabled={linking} onClick={linkExisting}>{linking ? "Linking…" : "Link to existing record"}</Button>
            <Button variant="primary" disabled={busy || reason.trim().length < 3} onClick={() => save(true, reason)}>
              {busy ? "Creating…" : "Create new record"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-[12.5px] text-lx-ink">
            Log a campus-visit, walk-in or phone enquiry. The duplicate guard runs while you type —
            it checks enquiries, in-flight applications and active students by phone and name.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Student Name" required error={errs.student_name}>
              <input className={inputCls} value={f.student_name} onChange={e => set("student_name", e.target.value)} placeholder="e.g. Aarav Shetty" />
            </Field>
            <Field label="Family Name" required error={errs.family_name}>
              <input className={inputCls} value={f.family_name} onChange={e => set("family_name", e.target.value)} placeholder="e.g. Shetty family" />
            </Field>
            <Field label="Parent / Guardian Phone" required error={errs.guardian_phone} hint="10 digits — used by the duplicate guard.">
              <input className={inputCls} inputMode="numeric" maxLength={10} value={f.guardian_phone}
                onChange={e => set("guardian_phone", e.target.value.replace(/\D/g, ""))} placeholder="98450 12331" />
            </Field>
            <Field label="Grade Interested" required error={errs.grade_id}>
              <select className={inputCls} value={f.grade_id} onChange={e => set("grade_id", e.target.value)}>
                <option value="">Select grade…</option>
                {grades.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </Field>
            <Field label="Current School Name / Board">
              <input className={inputCls} value={f.current_school} onChange={e => set("current_school", e.target.value)} placeholder="e.g. St. Mary's (ICSE)" />
            </Field>
            <Field label="Enquiry Date" required error={errs.enquiry_date}>
              <input type="date" className={inputCls} value={f.enquiry_date} onChange={e => set("enquiry_date", e.target.value)} />
            </Field>
            <Field label="Visit Date / Time" hint="Optional — schedules a campus visit.">
              <input type="datetime-local" className={inputCls} value={f.visit_at} onChange={e => set("visit_at", e.target.value)} />
            </Field>
            <Field label="Source">
              <select className={inputCls} value={f.source} onChange={e => set("source", e.target.value)}>
                {ENQ_SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Counsellor">
              <input className={inputCls} value={f.counsellor} onChange={e => set("counsellor", e.target.value)} placeholder="e.g. Meera Krishnan (Registrar)" />
            </Field>
            <Field label="Next Follow-up Date">
              <input type="date" className={inputCls} value={f.next_followup_on} onChange={e => set("next_followup_on", e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Remarks" hint="Desk notes — carried into the application when converted.">
                <textarea rows={2} className={inputCls} value={f.remarks} onChange={e => set("remarks", e.target.value)} placeholder="e.g. Interested in Grade 5; asked about transport." />
              </Field>
            </div>
          </div>
        </>
      )}

      {checking && shownDupes.length === 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-slate-400"><Loader2 className="h-3 w-3 animate-spin" /> Checking for duplicates…</p>
      )}
      {shownDupes.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4" /> Possible duplicates found ({shownDupes.length})
            {checking && <span className="flex items-center gap-1 font-normal text-amber-700"><Loader2 className="h-3 w-3 animate-spin" /> re-checking…</span>}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {shownDupes.map(c => <DuplicateCard key={`${c.record_type}-${c.id}`} c={c} />)}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-amber-800">
            The guard runs automatically while you type. On save, if the server still sees a match you choose:
            link to the existing record, or create a new one with a reason.
          </p>
        </div>
      )}
    </Modal>
  );
}

function DuplicateCard({ c }: { c: any }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-white p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-semibold text-lx-navy">{c.name || "—"}</div>
          <div className="text-[11px] text-slate-500">{maskPhone(c.phone)} · {c.grade || "—"} · {c.status || "—"}</div>
        </div>
        <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-800" title="Match score">{c.score}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {(c.reasons || []).map((r: string, i: number) => (
          <span key={i} className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-px text-[10.5px] text-amber-800">{r}</span>
        ))}
        <span className="rounded-full border border-lx-border bg-lx-soft px-1.5 py-px text-[10.5px] text-slate-500">{c.record_type}</span>
      </div>
    </div>
  );
}

/* ============================ C. ADMIT DIALOG ============================ */

export function BnrAdmitDialog({
  open, onClose, application, onAdmitted,
}: {
  open: boolean;
  onClose: () => void;
  application: any;
  onAdmitted: () => void;
}) {
  const navigate = useApp(s => s.navigate);
  const prevQ = useApi<any>(open && application?.id ? `/api/bnr/applications/${application.id}/admit-preview` : null, [open, application?.id]);
  const setQ = useApi<any>(open ? "/api/bnr/settings" : null, [open]);
  const [admNo, setAdmNo] = React.useState("");
  const [sectionId, setSectionId] = React.useState("");
  const [admDate, setAdmDate] = React.useState(TODAY());
  const [ids, setIds] = React.useState<Record<string, string>>({ PEN: "", AADHAAR: "", APAAR: "", SACSID: "" });
  const [applyStructure, setApplyStructure] = React.useState(true);
  const [services, setServices] = React.useState<Record<string, boolean>>({ Transport: false, Uniform: false, Books: false });
  const [revealed, setRevealed] = React.useState<Record<string, string>>({});
  const [showErrs, setShowErrs] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<any>(null);

  React.useEffect(() => {
    if (!open) return;
    setAdmNo(""); setSectionId(""); setAdmDate(TODAY());
    setIds({ PEN: "", AADHAAR: "", APAAR: "", SACSID: "" });
    setApplyStructure(true);
    setServices({ Transport: false, Uniform: false, Books: false });
    setRevealed({}); setShowErrs(false); setErr(""); setDone(null);
  }, [open]);

  React.useEffect(() => {
    if (prevQ.data?.next_admission_no) { setAdmNo(prevQ.data.next_admission_no); setSectionId(""); }
  }, [prevQ.data]);

  const preview = prevQ.data;
  const rules: any = setQ.data?.settings?.identifier_rules || {};
  const requiredAtAdmit = ID_TYPES.filter(t => rules[t]?.required_at === "admission" && !(preview?.identifiers?.[t]));

  const reveal = async (t: string) => {
    try {
      const r = await api<any>(`/api/bnr/holders/application/${application.id}/identifiers?reveal=1`);
      const rec = r?.identifiers?.[t];
      if (rec && !rec.masked) setRevealed(p => ({ ...p, [t]: String(rec.value) }));
      else if (r?.can_reveal === false) setErr("Reveal requires School Admin / Principal / Registrar.");
    } catch (e: any) { setErr(e.message); }
  };

  const submit = async () => {
    setErr(""); setShowErrs(true);
    if (!sectionId) { setErr("Class section is required"); return; }
    if (!admDate) { setErr("Admission date is required"); return; }
    for (const t of ID_TYPES) {
      const fe = identifierFormatError(t, ids[t]);
      if (fe) { setErr(`${t}: ${fe}`); return; }
    }
    for (const t of requiredAtAdmit) {
      if (!ids[t]) { setErr(`${t} is required at admission (Admission Settings › Identifiers)`); return; }
    }
    setBusy(true);
    try {
      const cleanIds = Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => !!v));
      const payload: any = {
        section_id: Number(sectionId),
        admission_no: admNo.trim() || undefined,
        admission_date: admDate,
        apply_structure: applyStructure,
      };
      if (Object.keys(cleanIds).length) payload.identifiers = cleanIds;
      const r = await api<any>(`/api/bnr/applications/${application.id}/admit`, { method: "POST", body: JSON.stringify(payload) });
      setDone(r);
      onAdmitted();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const svcWanted = Object.entries(services).filter(([, v]) => v).map(([k]) => k);

  return (
    <Modal open={open} onClose={onClose} title="Admit student" eyebrow="BNR ADMISSIONS · ADM-07" wide
      footer={done ? (
        <Button variant="outline" onClick={onClose}>Done</Button>
      ) : (<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={GraduationCap} disabled={busy} onClick={submit}>{busy ? "Admitting…" : "Admit student"}</Button>
      </>)}>
      {prevQ.error ? (
        <ErrorState message={prevQ.error} onRetry={prevQ.reload} />
      ) : prevQ.loading || !preview ? (
        <LoadingSkeleton rows={6} />
      ) : done ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-lx-positive" />
          <div className="mt-2 text-[15px] font-bold text-emerald-800">Student {done.admission_no} created — linked to this application</div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-emerald-800/80">
            Section {done.section} · stage Enrolment{done.structure_applied ? ` · ${done.structure_applied} structure term(s) applied` : " · no structure applied"}.
            {svcWanted.length ? ` Remember to assign ${svcWanted.join(", ")} from the student's Profile → Services.` : ""}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button variant="primary" size="sm" icon={ArrowRight} onClick={() => navigate("students", "profile", { id: done.student_id }, `Student ${done.admission_no}`)}>Open profile</Button>
            <Button variant="outline" size="sm" onClick={() => navigate("finance", "fee", { tab: "collect", holder_type: "student", holder_id: done.student_id }, "Collect fee")}>Collect fee</Button>
            <Button variant="ghost" size="sm" onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {err && <Banner tone="danger">{err}</Banner>}
          <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3.5 py-2.5 text-[12.5px] leading-snug text-lx-ink">
            <b className="text-lx-navy">{application.application_no}</b> · {application.student_name} · {preview.application?.grade_name || "—"} —
            admitting creates the canonical student record once and moves this application to Enrolment.
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Admission number" hint="Auto from the series — editable by Admin.">
              <input className={`${inputCls} font-mono`} value={admNo} onChange={e => setAdmNo(e.target.value)} />
            </Field>
            <Field label="Class section" required error={showErrs && !sectionId ? "Class section is required" : ""}>
              <select className={inputCls} value={sectionId} onChange={e => setSectionId(e.target.value)}>
                <option value="">Select section…</option>
                {(preview.sections || []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Academic year"><input className={inputCls} value={preview.ay?.name || "—"} disabled /></Field>
            <Field label="Admission date" required>
              <input type="date" className={inputCls} value={admDate} onChange={e => setAdmDate(e.target.value)} />
            </Field>
          </div>

          <div>
            <p className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-slate-500">
              Identifiers {requiredAtAdmit.length > 0 && <span className="font-normal normal-case text-slate-400">— {requiredAtAdmit.join(", ")} required at admission</span>}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {ID_TYPES.map(t => {
                const existing = preview.identifiers?.[t];
                const shown = revealed[t] || existing?.value;
                const fmtErr = identifierFormatError(t, ids[t]);
                const req = requiredAtAdmit.includes(t);
                return (
                  <div key={t} className={`rounded-lg border p-2.5 ${fmtErr ? "border-red-200 bg-red-50/40" : "border-lx-border bg-white"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {t}{req && <span className="text-red-500" aria-hidden>*</span>}
                      </span>
                      {existing ? (
                        <span className="flex items-center gap-1.5">
                          <span className="font-mono text-[11.5px] text-lx-navy" title="Current value on file (masked until revealed)">{shown}</span>
                          <button aria-label={`Reveal ${t}`} title="Reveal the full value (audited — School Admin / Principal / Registrar)"
                            onClick={() => reveal(t)}
                            className="rounded-md border border-lx-border bg-white p-1 text-lx-primary hover:bg-lx-selected">
                            <Eye className="h-3 w-3" />
                          </button>
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">not on file</span>
                      )}
                    </div>
                    <input className={`${inputCls} mt-1.5`} value={ids[t]}
                      onChange={e => setIds(p => ({ ...p, [t]: e.target.value }))}
                      placeholder={existing ? `Correct ${t} (optional)` : `Enter ${t}${req ? " (required)" : ""}`} />
                    {fmtErr && <p className="mt-1 text-[11px] font-medium text-red-600">{fmtErr}</p>}
                    {req && !ids[t] && <p className="mt-1 text-[11px] text-amber-700">Required at admission per Admission Settings — add it now or the admit will be rejected.</p>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-lx-border bg-lx-soft/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wide text-slate-500">Fee structure preview</span>
              <span className="text-[13px] font-bold text-lx-navy">Total {INR(preview.structure_total)}</span>
            </div>
            <table className="mt-2 w-full text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-lx-border text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="py-1.5 pr-3 font-semibold">Term</th>
                  <th className="py-1.5 pr-3 font-semibold">Structure</th>
                  <th className="py-1.5 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(preview.fee_structure_preview || []).map((x: any) => (
                  <tr key={x.id} className="border-b border-lx-border/50 last:border-0">
                    <td className="py-1.5 pr-3 text-lx-navy">{x.term || "—"}</td>
                    <td className="py-1.5 pr-3 text-slate-500">{x.name}</td>
                    <td className="py-1.5 text-right font-semibold text-lx-navy">{INR(x.total)}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={2} className="py-2 pr-3 text-right text-[11px] font-bold uppercase tracking-wide text-slate-500">Grand total</td>
                  <td className="py-2 text-right text-[13px] font-bold text-lx-navy">{INR(preview.structure_total)}</td>
                </tr>
              </tbody>
            </table>
            <label className="mt-2.5 flex items-start gap-2 text-[12.5px] text-lx-navy">
              <input type="checkbox" checked={applyStructure} onChange={e => setApplyStructure(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#3048B8]" />
              <span>Apply fee structure at Admit <span className="text-slate-400">— term dues with due dates are assigned to the new student</span></span>
            </label>
            {!applyStructure && <p className="mt-1 text-[11px] text-slate-400">Unchecked: no term fees assigned now — add them later from Fee Management.</p>}
          </div>

          <div className="rounded-xl border border-lx-border p-3.5">
            <p className="text-[12px] font-bold uppercase tracking-wide text-slate-500">Services quick-assign</p>
            <div className="mt-2 flex flex-wrap gap-4">
              {Object.keys(services).map(s => (
                <label key={s} className="flex items-center gap-2 text-[12.5px] text-lx-navy">
                  <input type="checkbox" checked={services[s]} onChange={e => setServices(p => ({ ...p, [s]: e.target.checked }))} className="h-4 w-4 accent-[#3048B8]" />
                  {s}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">Assign after admit from the student's Profile → Services (charges post under service fee heads).</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
