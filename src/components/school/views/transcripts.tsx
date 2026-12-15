"use client";
import { NLOC } from "@/lib/school/locale";
// Module A (Developer Handoff PDF): Student Transcript Generator — governed
// 8-step wizard (select student → grade years → validation → template/options →
// preview/remarks → approval chain → generate & issue → register & distribute)
// + Transcript Issue Register. Official content = final published marks only.
import * as React from "react";
import {
  ScrollText, Search, ChevronRight, ChevronLeft, CheckCircle2, AlertTriangle, XCircle, FileText,
  ShieldCheck, Printer, Send, Stamp, QrCode, ExternalLink, RefreshCw, Ban, ListChecks, Loader2, Save,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import {
  Hero, Panel, Button, StatusChip, SearchInput, Modal, Field, inputCls, EmptyState, Banner,
  LoadingSkeleton, ErrorState, Select, DataTable, useApi,
} from "../shared";
import { DocPage, DocPreview } from "../doc-preview";

/* ---------- A4 transcript document (user request: proper preview + print of ONLY the document) ----------
   Renders the same calculation snapshot as the in-page preview, as a real A4 page.
   Unissued drafts carry a DRAFT watermark; issued copies show the serial + verify URL. */
function TranscriptBody({ preview, doc, compact }: { preview: any; doc: any; compact?: boolean }) {
  return (
    <>
      <div className="mb-3 flex items-start justify-between border-b border-lx-border pb-3">
        <div>
          <div className="text-[15px] font-bold text-lx-navy">Silver Oak High School</div>
          <div className="text-[12px] text-slate-500">Official Transcript of {preview.student?.name} · {preview.student?.grade} · Admission {preview.student?.admission_no}</div>
        </div>
        <div className="text-right text-[11px] text-slate-400">{doc.template.name} v{doc.template.version}<br />{doc.language} · {doc.orientation}</div>
      </div>
      {preview.years.map((y: any) => (
        <div key={y.year_id} className="mb-4">
          <div className="mb-1.5 text-[12.5px] font-bold uppercase tracking-wide text-lx-primary">{y.year}</div>
          {y.terms.map((t: any, ti: number) => (
            <table key={ti} className="mb-2 w-full text-left text-[12px]">
              <thead><tr className="border-b border-lx-border text-[10.5px] uppercase text-slate-400">
                <th className="py-1.5">Subject</th><th className="py-1.5 text-right">Marks</th><th className="py-1.5 text-right">Max</th><th className="py-1.5 text-right">%</th><th className="py-1.5 text-right">Grade</th>
              </tr></thead>
              <tbody>
                {t.subjects.map((s: any, si: number) => (
                  <tr key={si} className="border-b border-lx-border/40">
                    <td className="py-1.5 font-medium text-lx-navy">{s.subject}</td>
                    <td className="py-1.5 text-right">{s.score}</td><td className="py-1.5 text-right">{s.max_score}</td>
                    <td className="py-1.5 text-right font-semibold text-lx-primary">{Math.round(s.score / s.max_score * 1000) / 10}%</td>
                    <td className="py-1.5 text-right">{s.grade}</td>
                  </tr>
                ))}
                <tr className="font-semibold text-lx-navy"><td className="py-1.5">Total ({t.term})</td><td className="py-1.5 text-right">{t.total}</td><td className="py-1.5 text-right">{t.max}</td><td className="py-1.5 text-right">{t.percent}%</td><td /></tr>
              </tbody>
            </table>
          ))}
          {y.published_terms === 0 && <div className="rounded-lg bg-amber-50 px-3 py-1.5 text-[11.5px] text-amber-700">No published terms in {y.year} — excluded from the official document.</div>}
        </div>
      ))}
      <div className="mt-3 flex items-center justify-between rounded-lg bg-lx-soft px-3.5 py-2.5 text-[13px]">
        <span className="font-medium text-lx-navy">Cumulative average (published marks only)</span>
        <span className="text-lg font-bold text-lx-primary">{preview.computed.cumulative_average}%</span>
      </div>
      {doc.remarks && <div className="mt-3 text-[12px] italic text-lx-ink">Remarks: {doc.remarks}</div>}
      <div className="mt-4 border-t border-dashed border-lx-border pt-3 text-[11px] text-slate-400">{preview.template_boundary}</div>
    </>
  );
}
function TranscriptDoc({ preview, doc }: { preview: any; doc: any }) {
  const issued = doc.status === "Issued" && doc.issue;
  return (
    <DocPage className="relative">
      {!issued && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="-rotate-[24deg] rounded-xl border-4 border-slate-300/70 px-8 py-3 text-[28px] font-black tracking-[0.3em] text-slate-300/80">DRAFT</div>
        </div>
      )}
      <div className="flex items-start gap-4">
        <img src="/learnx-logo.png" alt="" className="h-10 w-auto" />
        <div className="flex-1 text-center">
          <div className="text-[19px] font-bold tracking-tight text-[#172B55]">Silver Oak High School</div>
          <div className="mx-auto mt-1.5 w-fit rounded-full bg-[#3048B8] px-6 py-1 text-[12px] font-bold tracking-[0.14em] text-white">OFFICIAL ACADEMIC TRANSCRIPT</div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-x-6 text-[12px]">
        {[["Student", preview.student?.name], ["Grade", preview.student?.grade], ["Admission No.", preview.student?.admission_no],
          ["Purpose", doc.purpose], ["Copy type", doc.copy_type], ["Language", doc.language]].map(([k, v]) => (
          <div key={k as string} className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">{k}</span><span className="font-medium text-[#172B55]">{v || "—"}</span></div>
        ))}
      </div>
      <div className="mt-4"><TranscriptBody preview={preview} doc={doc} compact /></div>
      {issued ? (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-[12px] text-emerald-900">
          <div className="flex justify-between"><span>Serial</span><b className="font-mono">{doc.issue.serial}</b></div>
          <div className="mt-1 flex justify-between"><span>Issued</span><span>{doc.issue.issued_at} · {doc.issue.issued_by_name}</span></div>
          <div className="mt-1 flex justify-between"><span>Verification</span><b className="font-medium">{doc.issue.verify_url}</b></div>
        </div>
      ) : (
        <div className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800">Draft — not valid for official use. Serial and QR verification are allocated only at issue time.</div>
      )}
      <div className="mt-8 flex items-end justify-between gap-6 text-[11px] text-slate-500">
        <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">Registrar</div>
        <div className="w-28 text-center text-[10px] italic text-slate-400">school seal</div>
        <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">Principal</div>
      </div>
      <div className="mt-5 text-center text-[9.5px] text-slate-400">Computer-generated transcript · final published marks only · generated {new Date().toLocaleString(NLOC())}</div>
    </DocPage>
  );
}

const STEPS = ["Select student", "Grade years", "Validation", "Template & options", "Preview & remarks", "Approval chain", "Generate & issue", "Register & distribute"];

/* ============ Student Transcript Generator (8-step wizard) ============ */
export function TranscriptGeneratorView({ prefillStudent, openDoc }: { prefillStudent?: number; openDoc?: number }) {
  const navigate = useApp(s => s.navigate);
  const [step, setStep] = React.useState(1);
  const [student, setStudent] = React.useState<any>(null);
  const [history, setHistory] = React.useState<any>(null);
  const [years, setYears] = React.useState<number[]>([]);
  const [validation, setValidation] = React.useState<any>(null);
  const [templates, setTemplates] = React.useState<any[]>([]);
  const [tpl, setTpl] = React.useState<number | null>(null);
  const [options, setOptions] = React.useState({ purpose: "University Admission", copy_type: "Official", language: "English", marks_display: "Marks + Percentage + Grade" });
  const [doc, setDoc] = React.useState<any>(null);
  const [preview, setPreview] = React.useState<any>(null);
  const [remarks, setRemarks] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string>("");
  const [err, setErr] = React.useState<string>("");
  const [att, setAtt] = React.useState({ attested_by: "", reference_no: "", notes: "" });
  const [delivery, setDelivery] = React.useState({ recipient: "Parent", channel: "Email" });
  const [rejectModal, setRejectModal] = React.useState<null | "reject" | "send_back">(null);
  const [decisionComment, setDecisionComment] = React.useState("");
  const [printOpen, setPrintOpen] = React.useState(false);
  const [reissueModal, setReissueModal] = React.useState(false);
  const [reissueReason, setReissueReason] = React.useState("");

  React.useEffect(() => { api<any>("/api/transcripts/templates").then(r => setTemplates(r.templates || [])).catch(() => { }); }, []);
  React.useEffect(() => {
    if (!prefillStudent || student) return;
    api<any>(`/api/students/${prefillStudent}/academic-history`).then(r => { setStudent(r.student); setHistory(r.history); setStep(2); }).catch(() => { });
  }, [prefillStudent, student]);
  // Reopen an existing document from the issue register.
  React.useEffect(() => {
    if (!openDoc || doc) return;
    api<any>(`/api/transcripts/${openDoc}`).then(r => {
      const d = r.document;
      setDoc(d); setStudent({ ...d.student, admission_no: d.student.admission_no, grade: d.student.grade, section: d.student.section });
      setTpl(d.template.id); setYears(d.grade_years || []);
      setOptions({ purpose: d.purpose, copy_type: d.copy_type, language: d.language, marks_display: d.marks_display });
      setRemarks(d.remarks || "");
      api<any>(`/api/transcripts/${d.id}/preview`, { method: "POST" }).then(p => setPreview(p.preview)).catch(() => { });
      setStep(d.status === "Issued" ? 8 : d.status === "Pending Approval" || d.status === "Approved" ? 6 : 5);
    }).catch(() => { });
  }, [openDoc, doc]);

  const pickStudent = (s: any) => {
    setStudent(s); setHistory(null); setYears([]); setValidation(null); setDoc(null); setPreview(null);
    api<any>(`/api/students/${s.id}/academic-history`).then(r => setHistory(r.history)).catch(e => setErr(e.message));
    setStep(2);
  };

  const runValidation = async (next = true) => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/transcripts/validate", { method: "POST", body: JSON.stringify({ student_id: student.id, grade_years: years, template_id: tpl }) });
      setValidation(r);
      if (next) setStep(3);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const createDraft = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/transcripts/drafts", { method: "POST", body: JSON.stringify({ student_id: student.id, grade_years: years, template_id: tpl, ...options, remarks }) });
      setDoc(r.document);
      const p = await api<any>(`/api/transcripts/${r.document.id}/preview`, { method: "POST" });
      setPreview(p.preview);
      setStep(5);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const saveOptions = async () => {
    if (!doc) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/transcripts/${doc.id}/options`, { method: "POST", body: JSON.stringify({ ...options, template_id: tpl, remarks }) });
      setDoc(r.document);
      const p = await api<any>(`/api/transcripts/${doc.id}/preview`, { method: "POST" });
      setPreview(p.preview);
      setMsg("Template, options and remarks saved.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const approvalAction = async (action: string, comment?: string) => {
    if (!doc) return;
    setBusy(true); setErr(""); setRejectModal(null);
    try {
      const r = await api<any>(`/api/transcripts/${doc.id}/approvals`, { method: "POST", body: JSON.stringify({ action, comment }) });
      setDoc(r.document);
      setDecisionComment("");
      if (action === "submit") setMsg("Submitted for approval — Class Teacher → Registrar/Admin → Principal.");
      if (action === "approve" && r.document.status === "Approved") setMsg("All approvals complete — ready to issue.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const issue = async () => {
    if (!doc) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/transcripts/${doc.id}/issue`, { method: "POST" });
      setDoc(r.document);
      setMsg(`Issued with serial ${r.issued.serial}. The QR verification code is embedded in the PDF.`);
      setStep(8);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const sendDelivery = async () => {
    if (!doc) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/transcripts/${doc.id}/deliveries`, { method: "POST", body: JSON.stringify(delivery) });
      setDoc(r.document);
      setMsg(`Sent to ${delivery.recipient} via ${delivery.channel} — recorded in the distribution log.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const saveAttestation = async () => {
    if (!doc) return;
    setBusy(true); setErr("");
    try {
      await api<any>(`/api/transcripts/${doc.id}/attestation`, { method: "POST", body: JSON.stringify(att) });
      const r = await api<any>(`/api/transcripts/${doc.id}`);
      setDoc(r.document);
      setMsg("Ministry attestation recorded.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const reissue = async () => {
    if (!doc) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/transcripts/${doc.id}/reissue`, { method: "POST", body: JSON.stringify({ reason: reissueReason }) });
      setDoc(r.document); setReissueModal(false); setReissueReason(""); setStep(4);
      setMsg("Correction draft created — the previous issue is superseded, never silently changed.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const tplObj = templates.find(t => t.id === tpl);

  return (
    <div className="space-y-4">
      <Hero title="Student Transcript Generator" subtitle="Template-driven official transcript · approval chain · unique serial · QR verification · issue register" icon={ScrollText}
        action={<Button variant="outline" size="sm" icon={ListChecks} onClick={() => navigate("academics", "transcript-register", undefined, ["Transcripts & Certificates", "Transcript Issue Register"])}>Issue register</Button>} />

      {/* Consistent 8-step progress indicator (normalized per handoff note) */}
      <div className="rounded-2xl border border-lx-border bg-white p-4 shadow-sm">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-lx-navy">Step {step} / 8 — {STEPS[step - 1]}</span>
          {student && <span className="text-[12px] text-slate-500">{student.name} · {student.grade} {student.section} · {student.admission_no}</span>}
        </div>
        <ol className="flex flex-wrap items-center gap-1" aria-label="Wizard progress">
          {STEPS.map((s, i) => {
            const n = i + 1;
            const state = n < step ? "done" : n === step ? "current" : "todo";
            return (
              <li key={s} className="flex items-center">
                <button disabled={n > step || (!doc && n >= 5)} onClick={() => setStep(n)}
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed
                    ${state === "done" ? "bg-lx-selected text-lx-primary" : state === "current" ? "bg-lx-primary text-white shadow-sm" : "bg-slate-50 text-slate-400"}`}>
                  {state === "done" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span className="flex h-4 w-4 items-center justify-center rounded-full border text-[9px] font-bold">{n}</span>}
                  {s}
                </button>
                {i < 7 && <ChevronRight className="h-3 w-3 text-slate-300" aria-hidden />}
              </li>
            );
          })}
        </ol>
      </div>

      {msg && <Banner tone="success" title={msg}>{<button className="ml-auto shrink-0 text-[12px] font-semibold" onClick={() => setMsg("")}>Dismiss</button>}</Banner>}
      {err && <Banner tone="danger" title={err}>{<button className="ml-auto shrink-0 text-[12px] font-semibold" onClick={() => setErr("")}>Dismiss</button>}</Banner>}

      {/* STEP 1 — Select student */}
      {step === 1 && (
        <Panel title="Select student" subtitle="Search by name, admission number or class/section — identity fields are visible to authorized staff only">
          <StudentSearch onPick={pickStudent} />
        </Panel>
      )}

      {/* STEP 2 — Grade years */}
      {step === 2 && (
        <Panel title="Select grades / academic years" subtitle="Only years with published marks can be included in an official transcript">
          {!history ? <LoadingSkeleton rows={3} /> : (
            <>
              <div className="space-y-2">
                {history.years.map((y: any) => {
                  const on = years.includes(y.id);
                  return (
                    <button key={y.id} disabled={!y.published_rows}
                      onClick={() => setYears(on ? years.filter(x => x !== y.id) : [...years, y.id])}
                      className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors
                        ${!y.published_rows ? "cursor-not-allowed border-slate-100 bg-slate-50 opacity-70" : on ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                      <span>
                        <span className="block text-[13.5px] font-semibold text-lx-navy">{y.name} {y.is_current ? "(current)" : ""}</span>
                        <span className="block text-[12px] text-slate-500">
                          {y.published_rows > 0 ? `${y.published_rows} published mark records` : "No published marks on record"}
                          {y.has_unpublished ? " · some terms not yet published" : ""}
                        </span>
                      </span>
                      <StatusChip status={y.published_rows > 0 ? (y.has_unpublished ? "Partially complete" : "Complete") : "No published marks"} />
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <Button variant="outline" icon={ChevronLeft} onClick={() => setStep(1)}>Back</Button>
                <Button disabled={!years.length} onClick={() => { setStep(3); runValidation(false); }}>Continue →</Button>
              </div>
            </>
          )}
        </Panel>
      )}

      {/* STEP 3 — Validation */}
      {step === 3 && (
        <Panel title="Validation" subtitle="Published/final marks, enrolment continuity and identity checks — blocking errors must be resolved">
          {!validation ? <div className="flex items-center gap-2 py-6 text-lx-ink"><Loader2 className="h-4 w-4 animate-spin text-lx-primary" />Validating against published marks…</div> : (
            <>
              {(validation.errors || []).map((e: any, i: number) => (
                <div key={i} className="mb-2 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                  <div><div className="text-[13px] font-semibold text-red-700">{e.message}</div><div className="text-[11px] text-red-500">{e.code} · field: {e.field}</div></div>
                </div>
              ))}
              {(validation.warnings || []).map((w: any, i: number) => (
                <div key={i} className="mb-2 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div className="text-[12.5px] text-amber-800">{w.message}</div>
                </div>
              ))}
              {validation.valid && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" />Validation passed — ready to choose a template.</div>}
              <div className="mt-4 flex items-center justify-between">
                <Button variant="outline" icon={ChevronLeft} onClick={() => setStep(2)}>Back</Button>
                <Button disabled={!validation.valid} onClick={() => setStep(4)}>Continue →</Button>
              </div>
            </>
          )}
        </Panel>
      )}

      {/* STEP 4 — Template & options */}
      {step === 4 && (
        <div className="space-y-4">
          <Panel title="Template and options" subtitle="Versioned templates · language · layout · marks display · copy type · purpose">
            <div className="grid gap-3 sm:grid-cols-3">
              {templates.map(t => (
                <button key={t.id} onClick={() => { setTpl(t.id); setOptions(o => ({ ...o, language: t.languages.split(",")[0], marks_display: t.marks_display })); }}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${tpl === t.id ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-lx-navy">{t.name}</span>
                    <StatusChip status={`v${t.version}`} />
                  </div>
                  <div className="mt-1.5 text-[11.5px] text-slate-500">{t.code} · {t.orientation} · {t.languages}</div>
                  <div className="mt-1 text-[11.5px] text-slate-400">Copies: {t.copy_types}</div>
                </button>
              ))}
            </div>
            {tplObj && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Language"><Select value={options.language} onChange={v => setOptions(o => ({ ...o, language: v }))} options={tplObj.languages.split(",").map((x: string) => ({ value: x, label: x }))} /></Field>
                <Field label="Copy type"><Select value={options.copy_type} onChange={v => setOptions(o => ({ ...o, copy_type: v }))} options={tplObj.copy_types.split(",").map((x: string) => ({ value: x, label: x }))} /></Field>
                <Field label="Purpose"><Select value={options.purpose} onChange={v => setOptions(o => ({ ...o, purpose: v }))} options={tplObj.purposes.split(",").map((x: string) => ({ value: x, label: x }))} /></Field>
                <Field label="Marks display"><Select value={options.marks_display} onChange={v => setOptions(o => ({ ...o, marks_display: v }))} options={["Marks + Percentage + Grade", "Percentage + Grade", "Marks only"].map(x => ({ value: x, label: x }))} /></Field>
              </div>
            )}
            {doc && <div className="mt-4"><Field label="Administrative remarks (editable where allowed)"><textarea value={remarks} onChange={e => setRemarks(e.target.value)} rows={2} className={inputCls + " h-auto py-2"} placeholder="Optional administrative remarks printed on the transcript" /></Field></div>}
          </Panel>
          <div className="flex items-center justify-between">
            <Button variant="outline" icon={ChevronLeft} onClick={() => setStep(3)}>Back</Button>
            {doc ? <Button icon={Save} disabled={busy} onClick={saveOptions}>Save options & preview</Button>
              : <Button icon={FileText} disabled={!tpl || busy} onClick={createDraft}>{busy ? "Creating draft…" : "Create draft & preview"}</Button>}
          </div>
        </div>
      )}

      {/* STEP 5 — Preview & remarks */}
      {step === 5 && doc && preview && (
        <div className="space-y-4">
          <Panel title="Preview" subtitle="Faithful preview — rendered only from the calculation snapshot of final published marks. No issuance side effects."
            actions={<Button variant="outline" size="sm" icon={Printer} onClick={() => setPrintOpen(true)}>A4 print preview</Button>}>
            <div className="rounded-xl border border-lx-border bg-white p-4">
              <TranscriptBody preview={preview} doc={doc} />
            </div>
          </Panel>
          <div className="flex items-center justify-between">
            <Button variant="outline" icon={ChevronLeft} onClick={() => setStep(4)}>Back — edit template & remarks</Button>
            <Button icon={ShieldCheck} onClick={() => setStep(6)}>Approval chain →</Button>
          </div>
        </div>
      )}

      {/* STEP 6 — Approval chain */}
      {step === 6 && doc && (
        <Panel title="Approval chain" subtitle="Class Teacher → Registrar/Admin → Principal · decisions, comments and timestamps are recorded">
          <div className="space-y-2.5">
            {(doc.approvals || []).length === 0 && <Banner tone="info" title="Not submitted yet">Submit this transcript to start the configured approval chain. Issuance stays blocked until every required approval is complete.</Banner>}
            {(doc.approvals || []).map((a: any, i: number) => (
              <div key={a.id} className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 ${a.decision === "Approved" ? "border-emerald-200 bg-emerald-50/60" : a.decision === "Pending" ? "border-lx-border bg-white" : "border-red-200 bg-red-50/60"}`}>
                <div className="flex items-start gap-3">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${a.decision === "Approved" ? "bg-emerald-100 text-emerald-700" : a.decision === "Pending" ? "bg-lx-selected text-lx-primary" : "bg-red-100 text-red-600"}`}>{i + 1}</span>
                  <div>
                    <div className="text-[13px] font-semibold text-lx-navy">{a.stage}</div>
                    {a.approver_name && <div className="text-[11.5px] text-slate-500">{a.approver_name} · {a.decided_at}</div>}
                    {a.comment && <div className="mt-1 text-[12px] italic text-lx-ink">“{a.comment}”</div>}
                  </div>
                </div>
                <StatusChip status={a.decision} />
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {(doc.status === "Draft" || doc.status === "Rejected") && <Button icon={Send} disabled={busy} onClick={() => approvalAction("submit")}>Submit for approval</Button>}
            {doc.status === "Pending Approval" && (
              <>
                <Button icon={ShieldCheck} disabled={busy} onClick={() => approvalAction("approve", "Marks verified against published results.")}>Approve current stage</Button>
                <Button variant="outline" icon={RefreshCw} disabled={busy} onClick={() => setRejectModal("send_back")}>Send back for correction</Button>
                <Button variant="dangerOutline" icon={XCircle} disabled={busy} onClick={() => setRejectModal("reject")}>Reject</Button>
              </>
            )}
            {doc.status === "Approved" && <Banner tone="success" title="All approvals complete">This transcript is cleared for issuance. The serial is allocated once, at issue time.</Banner>}
          </div>
          <div className="mt-4 flex items-center justify-between">
            <Button variant="outline" icon={ChevronLeft} onClick={() => setStep(5)}>Back</Button>
            {doc.status === "Approved" && <Button icon={QrCode} onClick={() => setStep(7)}>Generate & issue →</Button>}
          </div>
        </Panel>
      )}

      {/* STEP 7 — Generate & issue */}
      {step === 7 && doc && (
        <Panel title="Generate and issue" subtitle="Creates the single unique serial, persists the immutable PDF/A record and embeds the QR verification token">
          <div className="space-y-3">
            <div className="rounded-xl border border-lx-border bg-white p-4">
              <div className="grid gap-2 text-[12.5px] sm:grid-cols-2">
                <div className="flex justify-between border-b border-lx-border/50 py-1.5"><span className="text-slate-500">Student</span><span className="font-medium text-lx-navy">{doc.student.name}</span></div>
                <div className="flex justify-between border-b border-lx-border/50 py-1.5"><span className="text-slate-500">Copy type</span><span className="font-medium text-lx-navy">{doc.copy_type}</span></div>
                <div className="flex justify-between border-b border-lx-border/50 py-1.5"><span className="text-slate-500">Purpose</span><span className="font-medium text-lx-navy">{doc.purpose}</span></div>
                <div className="flex justify-between border-b border-lx-border/50 py-1.5"><span className="text-slate-500">Template</span><span className="font-medium text-lx-navy">{doc.template.code} v{doc.template.version}</span></div>
              </div>
              <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800"><AlertTriangle className="h-3.5 w-3.5" />Issuance re-checks every approval and re-verifies the source marks inside the issue transaction.</div>
            </div>
            {doc.status !== "Issued" ? (
              <div className="flex items-center justify-between">
                <Button variant="outline" icon={ChevronLeft} onClick={() => setStep(6)}>Back</Button>
                <Button icon={QrCode} disabled={busy || doc.status !== "Approved"} onClick={issue}>{busy ? "Issuing…" : "Confirm & issue transcript"}</Button>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />Issued — serial <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[12.5px]">{doc.issue.serial}</span>
                <a href={doc.issue.verify_url} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-[12px] font-semibold text-lx-primary underline">Verify page <ExternalLink className="h-3 w-3" /></a>
              </div>
            )}
          </div>
        </Panel>
      )}

      {/* STEP 8 — Register & distribute */}
      {step === 8 && doc && doc.status === "Issued" && (
        <div className="space-y-4">
          <Panel title="Register and distribute" subtitle="Print/download · send to permitted recipients · record ministry attestation — every action is logged">
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-lx-border bg-white p-4">
                <div className="mb-2 text-[12.5px] font-bold uppercase tracking-wide text-slate-400">Issue record</div>
                <div className="space-y-1.5 text-[12.5px]">
                  <div className="flex justify-between"><span className="text-slate-500">Serial</span><span className="font-mono font-semibold text-lx-navy">{doc.issue.serial}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Issued</span><span className="text-lx-navy">{doc.issue.issued_at} · {doc.issue.issued_by_name}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">QR status</span><StatusChip status={doc.issue.status} /></div>
                  <div className="flex justify-between"><span className="text-slate-500">Verification</span><a className="font-medium text-lx-primary underline" href={doc.issue.verify_url} target="_blank" rel="noreferrer">{doc.issue.verify_url}</a></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" icon={Printer} onClick={() => setPrintOpen(true)}>Print / Download PDF</Button>
                  <Button variant="dangerOutline" size="sm" icon={RefreshCw} onClick={() => setReissueModal(true)}>Correction / reissue</Button>
                  {doc.issue.status === "Active" && <Button variant="dangerOutline" size="sm" icon={Ban} onClick={async () => { const reason = prompt("Revocation reason (required):"); if (reason) { try { await api(`/api/transcripts/${doc.id}/revoke`, { method: "POST", body: JSON.stringify({ reason }) }); const r = await api(`/api/transcripts/${doc.id}`); setDoc(r.document); setMsg("Transcript revoked — the QR page now validates as revoked."); } catch (e: any) { setErr(e.message); } } }}>Revoke</Button>}
                </div>
              </div>
              <div className="rounded-xl border border-lx-border bg-white p-4">
                <div className="mb-2 text-[12.5px] font-bold uppercase tracking-wide text-slate-400">Send</div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Field label="Recipient"><Select value={delivery.recipient} onChange={v => setDelivery(d => ({ ...d, recipient: v }))} options={["Parent", "Class Teacher", "Principal", "Student"].map(x => ({ value: x, label: x }))} /></Field>
                  <Field label="Channel"><Select value={delivery.channel} onChange={v => setDelivery(d => ({ ...d, channel: v }))} options={["Email", "Parent Portal", "Print", "Internal Mail"].map(x => ({ value: x, label: x }))} /></Field>
                </div>
                <Button className="mt-3" size="sm" icon={Send} disabled={busy} onClick={sendDelivery}>Send & log delivery</Button>
                {(doc.deliveries || []).length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {doc.deliveries.map((d: any) => (
                      <div key={d.id} className="flex items-center justify-between rounded-lg bg-lx-soft px-3 py-1.5 text-[12px]">
                        <span className="text-lx-navy">{d.recipient} · {d.channel}</span>
                        <span className="text-slate-400">{d.created_at}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-lx-border bg-white p-4">
              <div className="mb-2 text-[12.5px] font-bold uppercase tracking-wide text-slate-400">Ministry attestation record</div>
              {doc.issue.attestation ? (
                <div className="grid gap-1.5 text-[12.5px] sm:grid-cols-2">
                  <div className="flex justify-between"><span className="text-slate-500">Attested by</span><span className="text-lx-navy">{doc.issue.attestation.attested_by}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Reference</span><span className="font-mono text-lx-navy">{doc.issue.attestation.reference_no}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Date</span><span className="text-lx-navy">{doc.issue.attestation.attestation_date}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Recorded by</span><span className="text-lx-navy">{doc.issue.attestation.recorded_by}</span></div>
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <Field label="Attested by" required><input className={inputCls} value={att.attested_by} onChange={e => setAtt(a => ({ ...a, attested_by: e.target.value }))} placeholder="Ministry of Education — attestation desk" /></Field>
                  <Field label="Reference no." required><input className={inputCls} value={att.reference_no} onChange={e => setAtt(a => ({ ...a, reference_no: e.target.value }))} placeholder="MOE/ATT/2026/…" /></Field>
                  <Field label="Notes"><input className={inputCls} value={att.notes} onChange={e => setAtt(a => ({ ...a, notes: e.target.value }))} /></Field>
                  <div><Button size="sm" icon={Stamp} disabled={busy || !att.attested_by || !att.reference_no} onClick={saveAttestation}>Record attestation</Button></div>
                </div>
              )}
            </div>
          </Panel>
          <div className="flex items-center justify-between">
            <Button variant="outline" icon={ChevronLeft} onClick={() => setStep(7)}>Back</Button>
            <Button variant="outline" icon={ListChecks} onClick={() => navigate("academics", "transcript-register", undefined, ["Transcripts & Certificates", "Transcript Issue Register"])}>Open issue register →</Button>
          </div>
        </div>
      )}

      {/* Decision modal (reject / send back) */}
      <Modal open={!!rejectModal} onClose={() => setRejectModal(null)} eyebrow="Approval decision"
        title={rejectModal === "reject" ? "Reject transcript" : "Send back for correction"}
        footer={<>
          <Button variant="outline" onClick={() => setRejectModal(null)}>Cancel</Button>
          <Button variant={rejectModal === "reject" ? "danger" : "primary"} disabled={!decisionComment.trim()} onClick={() => approvalAction(rejectModal === "reject" ? "reject" : "send_back", decisionComment)}>
            {rejectModal === "reject" ? "Reject" : "Send back"}
          </Button>
        </>}>
        <Field label="Reason / comment" required hint="Recorded with your name and timestamp in the approval history.">
          <textarea value={decisionComment} onChange={e => setDecisionComment(e.target.value)} rows={3} className={inputCls + " h-auto py-2"} placeholder="Explain what must be corrected…" />
        </Field>
      </Modal>

      {/* Reissue modal */}
      <Modal open={reissueModal} onClose={() => setReissueModal(false)} eyebrow="Correction"
        title="Reissue transcript" footer={<>
          <Button variant="outline" onClick={() => setReissueModal(false)}>Cancel</Button>
          <Button disabled={!reissueReason.trim()} onClick={reissue}>Create correction draft</Button>
        </>}>
        <Banner tone="warn" title="Issued files are immutable">Corrections create a new version that supersedes this record — the original PDF is never silently changed.</Banner>
        <div className="mt-3"><Field label="Correction reason" required>
          <textarea value={reissueReason} onChange={e => setReissueReason(e.target.value)} rows={3} className={inputCls + " h-auto py-2"} placeholder="e.g. Name spelling correction after guardian request" />
        </Field></div>
      </Modal>

      {/* A4 print preview — prints ONLY the transcript document (user request) */}
      <DocPreview open={printOpen && !!preview && !!doc} onClose={() => setPrintOpen(false)}
        title={`Official transcript — ${preview?.student?.name || ""} · ${doc?.template?.code || ""}`}
        meta={[`${doc?.template?.name || ""} v${doc?.template?.version || ""}`, doc?.language || "", doc?.status || ""]}
        pages={preview && doc ? [<TranscriptDoc key={doc.id} preview={preview} doc={doc} />] : []}
        footerNote="Unissued drafts print with a DRAFT watermark; issued copies carry the serial and verification URL. Print / Save as PDF outputs ONLY this document." />
    </div>
  );
}

function StudentSearch({ onPick }: { onPick: (s: any) => void }) {
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<any[]>([]);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    setBusy(true);
    const t = setTimeout(() => api<any>(`/api/academics/students?search=${encodeURIComponent(q)}`)
      .then(r => setResults(r.students || [])).catch(() => setResults([])).finally(() => setBusy(false)), 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div>
      <SearchInput value={q} onChange={setQ} placeholder="Search by name, admission number, grade or section…" className="max-w-md" />
      {busy && <div className="mt-2 flex items-center gap-2 text-[12px] text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" />Searching…</div>}
      {results.length > 0 && (
        <div className="mt-3 divide-y divide-lx-border/60 overflow-hidden rounded-xl border border-lx-border">
          {results.map(s => (
            <button key={s.id} onClick={() => onPick(s)} className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-lx-selected/50">
              <span>
                <span className="block text-[13px] font-semibold text-lx-navy">{s.name}</span>
                <span className="block text-[11.5px] text-slate-400">{s.admission_no} · {s.grade} {s.section} · Guardian: {s.guardian || "—"}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-slate-300" />
            </button>
          ))}
        </div>
      )}
      {q.trim().length >= 2 && !busy && results.length === 0 && <div className="mt-3"><EmptyState title="No students found" description="Try a different name, admission number or section." icon={Search} /></div>}
    </div>
  );
}

/* ============ Transcript Issue Register ============ */
export function TranscriptRegisterView() {
  const navigate = useApp(s => s.navigate);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState("");
  const q = useApi<any>(`/api/transcripts?search=${encodeURIComponent(search)}${status ? `&status=${encodeURIComponent(status)}` : ""}`, [search, status]);
  const rows = q.data?.register || [];
  return (
    <div className="space-y-4">
      <Hero title="Transcript Issue Register" subtitle="Every issued, pending and superseded transcript · unique serials · QR status · reissue history" icon={ListChecks}
        action={<Button size="sm" icon={FileText} onClick={() => navigate("academics", "transcript-generator", undefined, ["Transcripts & Certificates", "Student Transcript Generator", "New Transcript"])}>New transcript</Button>} />
      <Panel title="Register" subtitle={`Generated ${q.data?.generated_at?.replace("T", " ").slice(0, 16) || "…"}`}
        actions={<div className="flex items-center gap-2">
          <SearchInput value={search} onChange={setSearch} placeholder="Search student, admission no, serial…" />
          <Select value={status} onChange={setStatus} placeholder="All statuses" options={["Draft", "Pending Approval", "Approved", "Issued", "Rejected", "Superseded"].map(x => ({ value: x, label: x }))} />
        </div>}>
        {q.loading ? <LoadingSkeleton rows={5} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : rows.length === 0 ? (
          <EmptyState title="No transcripts yet" description="Issued transcripts appear here with their serial, QR verification status and delivery history." icon={ScrollText}
            action={<Button size="sm" icon={FileText} onClick={() => navigate("academics", "transcript-generator", undefined, ["Transcripts & Certificates", "Student Transcript Generator", "New Transcript"])}>Start a transcript</Button>} />
        ) : (
          <DataTable rows={rows} onRowClick={r => navigate("academics", "transcript-generator", { id: r.id, reopen: 1 }, ["Transcripts & Certificates", "Student Transcript Generator", r.serial || `Draft #${r.id}`])} columns={[
            { key: "serial", label: "Serial", render: r => r.serial ? <span className="font-mono text-[12px] font-semibold text-lx-navy">{r.serial}</span> : <span className="text-slate-400">— not issued —</span> },
            { key: "student_name", label: "Student", render: r => <span><span className="block font-medium text-lx-navy">{r.student_name}</span><span className="block text-[11px] text-slate-400">{r.admission_no} · {r.grade} {r.section}</span></span> },
            { key: "copy_type", label: "Type", render: r => <span className="text-[12px]">{r.copy_type} · {r.purpose}</span> },
            { key: "status", label: "Document", render: r => <StatusChip status={r.status} /> },
            { key: "issue_status", label: "QR / Issue", render: r => r.issue_status ? <StatusChip status={r.issue_status === "Active" ? "Valid" : r.issue_status} /> : <span className="text-slate-400">—</span> },
            { key: "issued_at", label: "Issued", render: r => r.issued_at ? <span className="text-[12px]">{r.issued_at?.slice(0, 16)}</span> : "—" },
            { key: "deliveries", label: "Sent", render: r => <span className="text-[12px] text-lx-navy">{r.deliveries > 0 ? `${r.deliveries} delivery${r.deliveries > 1 ? "s" : ""}` : "—"}</span> },
            { key: "attestation", label: "Attestation", render: r => r.attestation ? <StatusChip status="Attested" /> : <span className="text-slate-400">—</span> },
          ]} />
        )}
      </Panel>
    </div>
  );
}
