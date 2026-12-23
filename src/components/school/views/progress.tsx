"use client";
// Module C (Developer Handoff PDF): Student Longitudinal Progress Report —
// trends, flags with teacher confirm/dismiss (reason required), AI narrative
// draft (teacher-reviewed, DRAFT only), build/share/history, and the optional
// Convert-to-Leaving-Transcript launch into the exit workflow.
// Analytical output is NEVER part of an official transcript.
import * as React from "react";
import {
  LineChart, Search, ChevronRight, CheckCircle2, XCircle, ThumbsDown, Sparkles, Eye, Send,
  LogOut, ClipboardCheck, Loader2, TrendingUp, TrendingDown, HeartPulse, FileText,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import {
  Hero, Panel, KpiCard, Button, StatusChip, SearchInput, Modal, Field, inputCls, EmptyState,
  Banner, LoadingSkeleton, ErrorState, Select, DataTable, FeaturePill, useApi,
} from "../shared";

/* ============ Student Longitudinal Progress Report ============ */
export function LongitudinalProgressView({ prefillStudent }: { prefillStudent?: number }) {
  const navigate = useApp(s => s.navigate);
  const [student, setStudent] = React.useState<any>(null);
  const [metrics, setMetrics] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [flagModal, setFlagModal] = React.useState<any>(null); // {flag, decision}
  const [reason, setReason] = React.useState("");
  const [report, setReport] = React.useState<any>(null);
  const [reports, setReports] = React.useState<any[]>([]);
  const [shareModal, setShareModal] = React.useState(false);
  const [recipients, setRecipients] = React.useState<string[]>(["Parent"]);
  const [convertModal, setConvertModal] = React.useState(false);
  const [convert, setConvert] = React.useState({ last_day: "", reason: "", destination: "" });
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");

  const loadStudent = (s: any) => {
    setStudent(s); setMetrics(null); setReport(null); setReports([]); setErr(""); setMsg("");
    setLoading(true);
    api<any>(`/api/students/${s.id}/longitudinal-metrics`).then(r => setMetrics(r.metrics)).catch(e => setErr(e.message)).finally(() => setLoading(false));
    api<any>(`/api/students/${s.id}/progress-reports`).then(r => setReports(r.reports || [])).catch(() => { });
  };

  React.useEffect(() => {
    if (!prefillStudent || student) return;
    api<any>(`/api/students/${prefillStudent}/academic-history`).then(r => loadStudent(r.student)).catch(() => { });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillStudent, student]);

  const decideFlag = async () => {
    if (!flagModal || !student) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/progress-flags/decision", { method: "POST", body: JSON.stringify({ student_id: student.id, flag_type: flagModal.flag.flag_type, subject_id: flagModal.flag.subject_id, decision: flagModal.decision, reason }) });
      setMetrics(m => ({ ...m, flags: r.flags, decisions: r.decisions }));
      setFlagModal(null); setReason("");
      setMsg(`Flag ${flagModal.decision === "confirm" ? "confirmed" : "dismissed"} — reason recorded. Dismissed flags are excluded from shared reports.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const generateDraft = async () => {
    if (!student) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/progress-reports", { method: "POST", body: JSON.stringify({ student_id: student.id, year_from: "2025-26", year_to: "2026-27", audience: "Parent", language: "English" }) });
      setReport(r.report);
      api<any>(`/api/students/${student.id}/progress-reports`).then(x => setReports(x.reports || [])).catch(() => { });
      setMsg("AI narrative draft generated (DRAFT status) — a teacher must review and approve before sharing.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const reviewReport = async () => {
    if (!report) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/progress-reports/${report.id}/review`, { method: "POST", body: JSON.stringify({ narrative: report.ai_draft }) });
      setReport(x => ({ ...x, ...r.report }));
      setMsg("Report reviewed and approved — ready to share with authorized recipients.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const shareReport = async () => {
    if (!report) return;
    setBusy(true); setErr("");
    try {
      await api<any>(`/api/progress-reports/${report.id}/share`, { method: "POST", body: JSON.stringify({ recipients }) });
      setReport(x => ({ ...x, status: "Shared", shared_with: recipients }));
      setShareModal(false);
      api<any>(`/api/students/${student.id}/progress-reports`).then(x => setReports(x.reports || [])).catch(() => { });
      setMsg("Shared with authorized recipients — delivery is logged.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const convertToExit = async () => {
    if (!student) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/students/${student.id}/exit-cases`, { method: "POST", body: JSON.stringify(convert) });
      setConvertModal(false);
      navigate("students", "lifecycle", { id: r.case.id }, ["Student Lifecycle", "Exit / Leaving Workflow", student.name]);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const openFlags = (metrics?.flags || []).filter((f: any) => f.status === "Open" || f.status === "Confirmed");

  return (
    <div className="space-y-4">
      <Hero title="Student Longitudinal Progress Report" subtitle="Grades and subjects over time · improvements and support areas · teacher-reviewed flags and AI narrative" icon={LineChart} />

      {!student ? (
        <Panel title="Select student and grade range" subtitle="Search by name, admission number or class/section">
          <StudentPicker onPick={loadStudent} />
        </Panel>
      ) : (
        <>
          <Panel title="Student & data window" subtitle={`${student.name} · ${student.grade} ${student.section} · ${student.admission_no}`}
            actions={<Button size="sm" variant="outline" onClick={() => { setStudent(null); setMetrics(null); }}>Change student</Button>}>
            {loading ? <LoadingSkeleton rows={3} /> : !metrics ? <ErrorState message={err || "Could not load metrics"} onRetry={() => loadStudent(student)} /> : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
                  <KpiCard label="Cumulative average" value={`${metrics.average}%`} context="all recorded terms" icon={TrendingUp} />
                  {metrics.overall.map((o: any) => (
                    <KpiCard key={o.term} label={`${o.term} overall`} value={`${o.percent}%`} context={o.published ? "published" : "provisional — not yet published"} icon={o.published ? CheckCircle2 : Loader2} tone={o.published ? "bg-emerald-50 text-lx-positive" : "bg-amber-50 text-lx-attention"} />
                  ))}
                  <KpiCard label="Attendance" value={metrics.engagement.attendance_rate != null ? `${metrics.engagement.attendance_rate}%` : "—"} context={`engagement threshold ${metrics.engagement.threshold}%`} icon={HeartPulse} tone="bg-rose-50 text-rose-600" />
                </div>
                <div className="rounded-xl border border-lx-border bg-white px-4 py-3">
                  <div className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-slate-400">Data window</div>
                  <div className="flex flex-wrap gap-2">
                    {metrics.data_window.exams.map((e: any) => (
                      <span key={e.name} className="rounded-lg border border-lx-border bg-lx-soft px-2.5 py-1 text-[11.5px] text-lx-navy">{e.name} · {e.date} <span className={e.published ? "text-lx-positive" : "text-lx-attention"}>· {e.published ? "published" : "provisional"}</span></span>
                    ))}
                  </div>
                  {metrics.data_window.missing_data.map((m: string, i: number) => (
                    <div key={i} className="mt-1.5 text-[11.5px] text-slate-400">• {m}</div>
                  ))}
                  <div className="mt-2 text-[11.5px] italic text-slate-400">{metrics.engagement.disclaimer}</div>
                </div>
              </div>
            )}
          </Panel>

          {metrics && (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Subject × term trends" subtitle="Percentage per subject per term with change">
                  <div className="overflow-x-auto lx-scroll">
                    <table className="w-full min-w-[420px] text-left text-[12px]">
                      <thead><tr className="border-b border-lx-border text-[10.5px] uppercase text-slate-400">
                        <th className="py-2">Subject</th>{metrics.overall.map((o: any) => <th key={o.term} className="py-2 text-right">{o.term}</th>)}<th className="py-2 text-right">Avg</th><th className="py-2 text-right">Δ</th>
                      </tr></thead>
                      <tbody>
                        {metrics.matrix.map((m: any) => (
                          <tr key={m.subject_id} className="border-b border-lx-border/40">
                            <td className="py-2 font-medium text-lx-navy">{m.subject}</td>
                            {m.cells.map((c: any, i: number) => <td key={i} className={`py-2 text-right ${c.published ? "" : "text-amber-600"}`}>{c.pct}%</td>)}
                            <td className="py-2 text-right font-semibold text-lx-primary">{m.average}%</td>
                            <td className={`py-2 text-right font-semibold ${m.change > 0 ? "text-emerald-600" : m.change < 0 ? "text-red-500" : "text-slate-400"}`}>{m.change != null ? (m.change > 0 ? "+" : "") + m.change : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
                <Panel title="Improved areas & support areas" subtitle="Explainable thresholds relative to the student's own average">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-emerald-600"><TrendingUp className="h-3.5 w-3.5" />Improved</div>
                      {metrics.improved_areas.length === 0 ? <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-400">No subject is significantly above the student's own average.</div> :
                        metrics.improved_areas.map((x: any) => <div key={x.subject} className="mb-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-800">{x.subject} · {x.average}%</div>)}
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-amber-600"><TrendingDown className="h-3.5 w-3.5" />Needs support</div>
                      {metrics.support_areas.length === 0 ? <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-400">No subject is significantly below the student's own average.</div> :
                        metrics.support_areas.map((x: any) => <div key={x.subject} className="mb-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">{x.subject} · {x.average}%</div>)}
                    </div>
                  </div>
                </Panel>
              </div>

              <Panel title="Teacher flag review" subtitle="Every confirm/dismiss requires a reason · decisions are audited · dismissed flags leave shared reports">
                {openFlags.length === 0 ? <EmptyState title="No open flags" description="No support, improvement or engagement signals for this student — or all flags have been reviewed." icon={CheckCircle2} /> : (
                  <div className="space-y-2">
                    {openFlags.map((f: any) => (
                      <div key={f.key} className={`flex flex-wrap items-start justify-between gap-2 rounded-xl border px-4 py-3 ${f.status === "Confirmed" ? "border-lx-border bg-lx-selected/40" : "border-lx-border bg-white"}`}>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <StatusChip status={f.flag_type} />
                            {f.subject_id && <span className="text-[12px] font-medium text-lx-navy">{metrics.matrix.find((m: any) => m.subject_id === f.subject_id)?.subject}</span>}
                            <StatusChip status={f.status} />
                          </div>
                          <div className="mt-1 text-[11.5px] text-slate-500">{f.evidence.rule} — {Object.entries(f.evidence).filter(([k]) => k !== "rule").map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
                          {f.reason && <div className="mt-1 text-[11.5px] italic text-lx-ink">“{f.reason}” — {f.decided_by_name}, {f.decided_at}</div>}
                        </div>
                        {f.status === "Open" && (
                          <div className="flex gap-2">
                            <Button size="sm" icon={CheckCircle2} onClick={() => { setFlagModal({ flag: f, decision: "confirm" }); setReason(""); }}>Confirm</Button>
                            <Button size="sm" variant="outline" icon={ThumbsDown} onClick={() => { setFlagModal({ flag: f, decision: "dismiss" }); setReason(""); }}>Dismiss</Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel title="AI narrative draft & report" subtitle="AI drafts from approved aggregates only · teacher review required · never part of an official transcript"
                actions={<div className="flex items-center gap-2">
                  {!report && <Button size="sm" icon={Sparkles} disabled={busy} onClick={generateDraft}>Generate draft report</Button>}
                  {report?.status === "Draft" && <Button size="sm" icon={Eye} disabled={busy} onClick={reviewReport}>Review & approve</Button>}
                  {report?.status === "Reviewed" && <Button size="sm" icon={Send} disabled={busy} onClick={() => setShareModal(true)}>Share…</Button>}
                </div>}>
                {!report ? (
                  <div className="flex flex-col items-center gap-2 py-6 text-center">
                    <FeaturePill kind="AI" />
                    <div className="max-w-md text-[12.5px] text-slate-500">Generates a draft analytical narrative from this student's aggregates — executive summary, strengths, support areas, suggested teacher actions, data gaps and evidence references. Status stays DRAFT until a teacher approves it.</div>
                    <Button variant="soft" icon={Sparkles} disabled={busy} onClick={generateDraft}>Generate draft</Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Banner tone="ai" title={`${report.status} · ${report.audience} version · ${report.language}`}>
                      {report.ai_draft.meta.model} — AI output is a drafting aid for educator review. It can never enter the official transcript engine.
                    </Banner>
                    <div className="rounded-xl border border-lx-border bg-white p-4">
                      <div className="text-[12px] font-bold uppercase tracking-wide text-slate-400">Executive summary</div>
                      <p className="mt-1 text-[13px] leading-relaxed text-lx-navy">{report.ai_draft.executive_summary}</p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div>
                          <div className="text-[11.5px] font-bold uppercase tracking-wide text-emerald-600">Strengths</div>
                          {report.ai_draft.evidence_based_strengths.map((s: any, i: number) => <div key={i} className="mt-1 text-[12px] text-lx-ink">• {s.point} <span className="text-slate-400">({s.evidence})</span></div>)}
                        </div>
                        <div>
                          <div className="text-[11.5px] font-bold uppercase tracking-wide text-amber-600">Support areas</div>
                          {report.ai_draft.areas_for_support.map((s: any, i: number) => <div key={i} className="mt-1 text-[12px] text-lx-ink">• {s.point} <span className="text-slate-400">({s.evidence})</span></div>)}
                        </div>
                      </div>
                      <div className="mt-3">
                        <div className="text-[11.5px] font-bold uppercase tracking-wide text-lx-primary">Suggested teacher actions</div>
                        {report.ai_draft.suggested_teacher_actions.map((s: string, i: number) => <div key={i} className="mt-1 text-[12px] text-lx-ink">• {s}</div>)}
                      </div>
                      <div className="mt-3 text-[11.5px] text-slate-400">Evidence refs: {report.ai_draft.evidence_refs.join(" · ")}</div>
                    </div>
                  </div>
                )}
              </Panel>

              <Panel title="Report history" subtitle="Versions, audiences and share records">
                {reports.length === 0 ? <EmptyState title="No reports yet" description="Generated reports appear here with their review and share history." icon={FileText} /> : (
                  <DataTable rows={reports} onRowClick={r => setReport(r)} columns={[
                    { key: "id", label: "#", render: r => <span className="font-semibold text-lx-navy">RPT-{String(r.id).padStart(4, "0")}</span> },
                    { key: "audience", label: "Audience", render: r => <span className="text-[12px]">{r.audience} · {r.language}</span> },
                    { key: "window", label: "Window", render: r => <span className="text-[12px]">{r.year_from} → {r.year_to}</span> },
                    { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                    { key: "reviewer", label: "Reviewer", render: r => <span className="text-[12px]">{r.reviewer_name || "—"}</span> },
                    { key: "shared", label: "Shared", render: r => <span className="text-[12px]">{r.shared_with ? JSON.parse(r.shared_with).join(", ") : "—"}</span> },
                  ]} />
                )}
              </Panel>

              <Panel title="Convert to Leaving Transcript" subtitle="Starts the controlled exit workflow · the official leaving transcript is issued later from final published marks only">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="max-w-xl text-[12.5px] text-slate-500">Collects last day, leaving reason, destination (optional) and the clearance checklist (fees, library, lab, textbooks, devices). AI narrative, trend flags and engagement signals are excluded from the official document by enforced design.</div>
                  <Button variant="outline" icon={LogOut} onClick={() => { setConvert({ last_day: "", reason: "", destination: "" }); setConvertModal(true); }}>Start exit workflow…</Button>
                </div>
              </Panel>
            </>
          )}
        </>
      )}

      {msg && <Banner tone="success" title={msg}>{null}</Banner>}
      {err && <Banner tone="danger" title={err}>{null}</Banner>}

      {/* Flag decision modal — reason required */}
      <Modal open={!!flagModal} onClose={() => setFlagModal(null)} eyebrow="Flag review"
        title={flagModal ? `${flagModal.decision === "confirm" ? "Confirm" : "Dismiss"} ${flagModal.flag.flag_type}${flagModal.flag.subject_id ? " flag" : ""}` : ""}
        footer={<>
          <Button variant="outline" onClick={() => setFlagModal(null)}>Cancel</Button>
          <Button variant={flagModal?.decision === "dismiss" ? "outline" : "primary"} disabled={!reason.trim() || busy} onClick={decideFlag}>
            {flagModal?.decision === "confirm" ? "Confirm with reason" : "Dismiss with reason"}
          </Button>
        </>}>
        {flagModal && <div className="space-y-3">
          <div className="rounded-lg bg-lx-soft px-3 py-2 text-[12px] text-lx-ink">{flagModal.flag.evidence.rule} — {Object.entries(flagModal.flag.evidence).filter(([k]) => k !== "rule").map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
          <Field label="Reason (required)" required hint="Recorded with your name and timestamp. Dismissed flags are excluded from shared reports, with audit history retained.">
            <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} className={inputCls + " h-auto py-2"} placeholder="e.g. Discussed with guardian — absences were medical; support already scheduled." />
          </Field>
        </div>}
      </Modal>

      {/* Share modal */}
      <Modal open={shareModal} onClose={() => setShareModal(false)} eyebrow="Share report" title="Share with authorized recipients"
        footer={<><Button variant="outline" onClick={() => setShareModal(false)}>Cancel</Button><Button icon={Send} disabled={busy || !recipients.length} onClick={shareReport}>Share</Button></>}>
        <div className="space-y-2">
          {["Parent", "Class Teacher", "Student"].map(rcp => (
            <label key={rcp} className="flex items-center gap-2.5 rounded-lg border border-lx-border px-3.5 py-2.5 text-[13px] text-lx-navy">
              <input type="checkbox" checked={recipients.includes(rcp)} onChange={e => setRecipients(p => e.target.checked ? [...p, rcp] : p.filter(x => x !== rcp))} />
              {rcp}
            </label>
          ))}
          <div className="text-[11.5px] text-slate-400">Only recipients permitted for this audience can receive the report. Delivery is logged.</div>
        </div>
      </Modal>

      {/* Convert to leaving transcript */}
      <Modal open={convertModal} onClose={() => setConvertModal(false)} eyebrow="Exit workflow" title="Convert to Leaving Transcript"
        footer={<><Button variant="outline" onClick={() => setConvertModal(false)}>Cancel</Button><Button icon={LogOut} disabled={busy || !convert.last_day || !convert.reason} onClick={convertToExit}>Start exit workflow</Button></>}>
        <Banner tone="warn" title="The official leaving transcript uses final published marks only">AI narrative, trend flags and engagement watch are never included in the official document.</Banner>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Last day" required><input type="date" className={inputCls} value={convert.last_day} onChange={e => setConvert(c => ({ ...c, last_day: e.target.value }))} /></Field>
          <Field label="Destination school (optional)"><input className={inputCls} value={convert.destination} onChange={e => setConvert(c => ({ ...c, destination: e.target.value }))} placeholder="e.g. Delhi Public School" /></Field>
          <div className="sm:col-span-2"><Field label="Leaving reason" required><textarea value={convert.reason} onChange={e => setConvert(c => ({ ...c, reason: e.target.value }))} rows={2} className={inputCls + " h-auto py-2"} placeholder="e.g. Family relocation" /></Field></div>
        </div>
      </Modal>
    </div>
  );
}

function StudentPicker({ onPick }: { onPick: (s: any) => void }) {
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
                <span className="block text-[11.5px] text-slate-400">{s.admission_no} · {s.grade} {s.section}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-slate-300" />
            </button>
          ))}
        </div>
      )}
      {q.trim().length >= 2 && !busy && results.length === 0 && <div className="mt-3"><EmptyState title="No students found" description="Try a different name or admission number." icon={Search} /></div>}
    </div>
  );
}

/* ============ Exit / Leaving Workflow (Students > Student Lifecycle) ============ */
export function ExitWorkflowView({ openCase }: { openCase?: number }) {
  const navigate = useApp(s => s.navigate);
  const [status, setStatus] = React.useState("");
  const [search, setSearch] = React.useState("");
  const listQ = useApi<any>(`/api/exit-cases?${status ? `status=${encodeURIComponent(status)}&` : ""}search=${encodeURIComponent(search)}`, [status, search]);
  const [detail, setDetail] = React.useState<any>(null);
  const [newModal, setNewModal] = React.useState(false);
  const [nu, setNu] = React.useState({ student: null as any, last_day: "", reason: "", destination: "" });
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");

  const open = (id: number) => api<any>(`/api/exit-cases/${id}`).then(r => setDetail(r.case)).catch(e => setErr(e.message));
  React.useEffect(() => { if (openCase) open(openCase); }, [openCase]);

  const startCase = async () => {
    if (!nu.student) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/students/${nu.student.id}/exit-cases`, { method: "POST", body: JSON.stringify({ last_day: nu.last_day, reason: nu.reason, destination: nu.destination }) });
      setNewModal(false); setDetail(r.case); setMsg("Exit case opened — clearance checklist initialised from live fee and inventory state.");
      listQ.reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const toggleItem = (i: number) => {
    if (!detail) return;
    const cl = detail.clearance.map((x: any, idx: number) => idx === i ? { ...x, state: x.state === "Cleared" ? "Pending" : "Cleared" } : x);
    setDetail({ ...detail, clearance: cl });
  };

  const saveCase = async (newStatus?: string) => {
    if (!detail) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/exit-cases/${detail.id}`, { method: "POST", body: JSON.stringify({ clearance: detail.clearance, status: newStatus || detail.status }) });
      setDetail(r.case); listQ.reload();
      setMsg(newStatus === "Closed" ? "Exit case closed — clearance complete." : "Clearance checklist saved.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const generateLeavingTranscript = async () => {
    if (!detail) return;
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/exit-cases/${detail.id}/transcript`, { method: "POST" });
      navigate("academics", "transcript-generator", { student_id: r.student_id, years: r.years.join(","), template_id: r.template_id, purpose: "Leaving" },
        ["Transcripts & Certificates", "Student Transcript Generator", "New Leaving Transcript"]);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <Hero title="Student Lifecycle · Exit / Leaving Workflow" subtitle="Last day, leaving reason, destination, clearance checklist and the official leaving transcript" icon={LogOut}
        action={<Button size="sm" icon={ClipboardCheck} onClick={() => { setNu({ student: null, last_day: "", reason: "", destination: "" }); setNewModal(true); }}>Start exit case</Button>} />
      {msg && <Banner tone="success" title={msg}>{null}</Banner>}
      {err && <Banner tone="danger" title={err}>{null}</Banner>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.1fr] [&>*]:min-w-0">
        <Panel title="Exit cases" subtitle={`${listQ.data?.cases?.length ?? 0} records`}
          actions={<div className="flex items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Student or admission no…" />
            <Select value={status} onChange={setStatus} placeholder="All" options={["Open", "In Clearance", "Ready", "Closed"].map(x => ({ value: x, label: x }))} />
          </div>}>
          {listQ.loading ? <LoadingSkeleton rows={4} /> : listQ.error ? <ErrorState message={listQ.error} onRetry={listQ.reload} /> : (listQ.data?.cases || []).length === 0 ? (
            <EmptyState title="No exit cases" description="Start a case when a student confirms leaving — the clearance checklist initialises from live fee dues." icon={LogOut} action={<Button size="sm" onClick={() => setNewModal(true)}>Start exit case</Button>} />
          ) : (
            <DataTable rows={listQ.data.cases} onRowClick={r => open(r.id)} columns={[
              { key: "student_name", label: "Student", render: r => <span><span className="block font-medium text-lx-navy">{r.student_name}</span><span className="block text-[11px] text-slate-400">{r.admission_no} · {r.grade} {r.section}</span></span> },
              { key: "last_day", label: "Last day", render: (r: any) => <span className="whitespace-nowrap">{r.last_day}</span> },
              { key: "reason", label: "Reason", render: r => <span className="text-[12px]">{r.reason}{r.destination ? ` → ${r.destination}` : ""}</span> },
              { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            ]} />
          )}
        </Panel>
        <Panel title="Case detail" subtitle={detail ? `${detail.student_name} · ${detail.grade} ${detail.section} · ${detail.admission_no}` : "Select a case"}>
          {!detail ? <EmptyState title="No case selected" description="Pick an exit case from the list to manage its clearance checklist and final documents." icon={ClipboardCheck} /> : (
            <div className="space-y-3">
              <div className="grid gap-2 text-[12.5px] sm:grid-cols-2">
                <div className="flex justify-between rounded-lg bg-lx-soft px-3 py-2"><span className="text-slate-500">Last day</span><span className="font-medium text-lx-navy">{detail.last_day}</span></div>
                <div className="flex justify-between rounded-lg bg-lx-soft px-3 py-2"><span className="text-slate-500">Status</span><StatusChip status={detail.status} /></div>
                <div className="flex justify-between rounded-lg bg-lx-soft px-3 py-2"><span className="text-slate-500">Reason</span><span className="font-medium text-lx-navy">{detail.reason}</span></div>
                <div className="flex justify-between rounded-lg bg-lx-soft px-3 py-2"><span className="text-slate-500">Destination</span><span className="font-medium text-lx-navy">{detail.destination || "—"}</span></div>
                {detail.guardian && <div className="flex justify-between rounded-lg bg-lx-soft px-3 py-2"><span className="text-slate-500">Guardian</span><span className="font-medium text-lx-navy">{detail.guardian}</span></div>}
                <div className="flex justify-between rounded-lg bg-lx-soft px-3 py-2"><span className="text-slate-500">Student status</span><span className="font-medium text-lx-navy">{detail.student_status}</span></div>
              </div>
              <div>
                <div className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-slate-400">Clearance checklist</div>
                <div className="space-y-1.5">
                  {detail.clearance.map((c: any, i: number) => (
                    <button key={c.item} onClick={() => toggleItem(i)} className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-[12.5px] transition-colors ${c.state === "Cleared" ? "border-emerald-200 bg-emerald-50" : "border-lx-border bg-white hover:border-[#B9C8EA]"}`}>
                      <span className="flex items-center gap-2.5">
                        <span className={`flex h-5 w-5 items-center justify-center rounded-md border ${c.state === "Cleared" ? "border-emerald-400 bg-emerald-400 text-white" : "border-slate-300"}`}>{c.state === "Cleared" && <CheckCircle2 className="h-3.5 w-3.5" />}</span>
                        <span className="text-lx-navy">{c.item}</span>
                        {c.detail && <span className="text-[11px] text-slate-400">{c.detail}</span>}
                      </span>
                      <StatusChip status={c.state} />
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busy} onClick={() => saveCase()}>Save checklist</Button>
                {detail.status !== "Closed" && <>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => saveCase(detail.clearance.every((c: any) => c.state === "Cleared") ? "Ready" : "In Clearance")}>Mark {detail.clearance.every((c: any) => c.state === "Cleared") ? "ready" : "in clearance"}</Button>
                  <Button size="sm" disabled={busy} onClick={() => saveCase("Closed")}>Close case</Button>
                </>}
                <Button size="sm" variant="soft" icon={FileText} disabled={busy} onClick={generateLeavingTranscript}>Generate leaving transcript →</Button>
              </div>
              {(detail.transcripts || []).length > 0 && (
                <div className="rounded-xl border border-lx-border bg-white p-3">
                  <div className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Transcripts for this student</div>
                  {detail.transcripts.map((t: any) => (
                    <div key={t.id} className="flex items-center justify-between py-1 text-[12.5px]">
                      <span className="font-mono text-lx-navy">{t.serial || `Draft #${t.id}`}</span>
                      <span className="flex items-center gap-2"><StatusChip status={t.status} />{t.qr_token && <button className="text-[11.5px] font-semibold text-lx-primary underline" onClick={() => window.open(`/verify/transcript/${t.qr_token}`, "_blank")}>Verify page</button>}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>

      <Modal open={newModal} onClose={() => setNewModal(false)} eyebrow="Exit workflow" title="Start exit case" wide
        footer={<><Button variant="outline" onClick={() => setNewModal(false)}>Cancel</Button><Button icon={LogOut} disabled={busy || !nu.student || !nu.last_day || !nu.reason} onClick={startCase}>Open case</Button></>}>
        <div className="space-y-3">
          <Field label="Student" required>{nu.student
            ? <div className="flex items-center justify-between rounded-lg border border-lx-primary bg-lx-selected px-3 py-2 text-[13px] text-lx-navy">{nu.student.name} · {nu.student.grade} {nu.student.section} · {nu.student.admission_no}<button className="text-[11.5px] font-semibold text-lx-primary" onClick={() => setNu(n => ({ ...n, student: null }))}>change</button></div>
            : <StudentPicker onPick={s => setNu(n => ({ ...n, student: s }))} />}</Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Last day" required><input type="date" className={inputCls} value={nu.last_day} onChange={e => setNu(n => ({ ...n, last_day: e.target.value }))} /></Field>
            <Field label="Destination school (optional)"><input className={inputCls} value={nu.destination} onChange={e => setNu(n => ({ ...n, destination: e.target.value }))} /></Field>
          </div>
          <Field label="Leaving reason" required><textarea value={nu.reason} onChange={e => setNu(n => ({ ...n, reason: e.target.value }))} rows={2} className={inputCls + " h-auto py-2"} placeholder="e.g. Relocating abroad" /></Field>
          <Banner tone="info" title="Clearance initialises from live records">Fee dues are checked against outstanding invoices when the case opens. The official leaving transcript is generated only from final published marks.</Banner>
        </div>
      </Modal>
    </div>
  );
}
