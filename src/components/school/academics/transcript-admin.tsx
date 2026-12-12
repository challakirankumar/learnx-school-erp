"use client";
// Module B (part 2) — Transcript hub (entry), Issue Register, Templates admin,
// Send dialog (print/email/class teacher/parent/principal/anyone), public verify screen.
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  FileText, Plus, Search, Printer, Download, Send, Copy, Ban, Eye, Mail, Users2, Stamp,
  ShieldCheck, QrCode, CheckCircle2, XCircle, LayoutTemplate, RefreshCw, ExternalLink,
} from "lucide-react";
import { api, fmtDate, fmtDateTime } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, EmptyState, Avatar } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "./module-shared";
import { cn } from "@/lib/utils";
import { printDocumentHtml, downloadFromUrl } from "@/lib/school/print";

/* ============================== Hub ============================== */
export function TranscriptsHub() {
  const { drill, user } = useApp();
  const [tab, setTab] = useState<"new" | "register" | "templates">("new");
  const canManage = user?.role === "SUPER_ADMIN" || user?.role === "PRINCIPAL" || user?.role === "REGISTRAR";
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="Transcripts"
        description="Kuwait MOE-aligned, template-driven student transcripts. Consolidate finalized report cards into one official document with serial number, QR verification and approval workflow."
      />
      <div className="flex gap-2">
        {[
          ["new", "New transcript", Plus],
          ["register", "Issue register", FileText],
          ...(canManage ? [["templates", "Templates", LayoutTemplate]] : []),
        ].map(([k, label, Icon]: any) => (
          <button key={k} onClick={() => setTab(k)}
            className={cn("inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-semibold border transition-colors",
              tab === k ? "bg-indigo-800 text-white border-indigo-800" : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300")}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      {tab === "new" && <NewTranscriptEntry />}
      {tab === "register" && <IssueRegister />}
      {tab === "templates" && <TemplatesAdmin />}
    </div>
  );
}

function NewTranscriptEntry() {
  const { drill } = useApp();
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <button onClick={() => drill({ module: "academics", view: "transcript-wizard" }, { label: "New Transcript", route: { module: "academics", view: "transcript-wizard" } })}
        className="rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 p-6 text-left hover:border-indigo-400 transition-colors group">
        <div className="w-11 h-11 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center"><Plus className="h-5 w-5" /></div>
        <p className="mt-3 text-[15px] font-bold text-slate-800 group-hover:text-indigo-800">Start the 8-step wizard</p>
        <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">Select student → grades → validation → template → preview → approvals → issue → attestation.</p>
      </button>
      <div className="rounded-2xl border border-slate-100 bg-white p-6">
        <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><QrCode className="h-5 w-5" /></div>
        <p className="mt-3 text-[15px] font-bold text-slate-800">Verify a transcript</p>
        <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">Scan the QR on any issued transcript or enter its serial number to check validity publicly.</p>
        <VerifyLookup compact />
      </div>
      <div className="rounded-2xl border border-slate-100 bg-white p-6">
        <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center"><Stamp className="h-5 w-5" /></div>
        <p className="mt-3 text-[15px] font-bold text-slate-800">Only final, locked marks</p>
        <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">Transcripts pull finalized report cards only. Later corrections flag the transcript “Outdated” and require regeneration.</p>
      </div>
    </div>
  );
}

/* ============================== Issue register ============================== */
export function IssueRegister() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState<number | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["transcript-register", q, status, page],
    queryFn: () => api<any>(`/transcripts/issues?page=${page}&limit=15${q ? `&q=${encodeURIComponent(q)}` : ""}${status ? `&status=${encodeURIComponent(status)}` : ""}`),
  });
  const reissue = useMutation({
    mutationFn: (id: number) => api<any>(`/transcripts/issues/${id}/reissue`, { method: "POST", body: { reason: "Duplicate copy requested" } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["transcript-register"] }),
  });
  const revoke = useMutation({
    mutationFn: (id: number) => api<any>(`/transcripts/issues/${id}/revoke`, { method: "POST", body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["transcript-register"] }),
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        {["", "Pending Approval", "Approved", "Issued", "Attested", "Revoked"].map((s) => (
          <button key={s} onClick={() => { setStatus(s); setPage(1); }}
            className={cn("px-3.5 py-1.5 rounded-xl text-[12.5px] font-semibold border",
              status === s ? "bg-indigo-800 text-white border-indigo-800" : "bg-white text-slate-600 border-slate-200")}>
            {s || "All"}
          </button>
        ))}
        <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search serial or student…"
          className="ml-auto rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
      </div>
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-left">
              {["Serial", "Student", "Copy", "Status", "Purpose", "Created", "Issued", "Actions"].map((h) => (
                <th key={h} className="px-4 py-3 text-[11.5px] font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={8} className="p-4"><Skeleton className="h-6 w-full" /></td></tr>}
            {(data?.rows || []).map((r: any) => (
              <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                <td className="px-4 py-3 font-mono text-[12px] text-indigo-700">{r.serial_no}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-800 text-[13px]">{r.full_name}</p>
                  <p className="text-[11px] text-slate-400">{r.grade} {r.section ? `- ${r.section}` : ""} · {r.admission_no}</p>
                </td>
                <td className="px-4 py-3 text-[12px]">{r.copy_type}{r.outdated ? " · OUTDATED" : ""}</td>
                <td className="px-4 py-3"><StatusChip status={r.status} /></td>
                <td className="px-4 py-3 text-[12px] text-slate-500">{r.purpose || "—"}</td>
                <td className="px-4 py-3 text-[12px] text-slate-500">{fmtDate(r.created_at)}</td>
                <td className="px-4 py-3 text-[12px] text-slate-500">{r.issued_at ? fmtDate(r.issued_at) : "—"}</td>
                <td className="px-4 py-3">
                  <div className="flex gap-1.5">
                    <button title="View / print / send" onClick={() => setDetailId(r.id)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><Eye className="h-3.5 w-3.5" /></button>
                    <button title="Download PDF"
                      onClick={() => downloadFromUrl(`/transcripts/issues/${r.id}/pdf`, 3001, `transcript-${r.serial_no.replace(/\//g, "-")}.pdf`)}
                      className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100"><Download className="h-3.5 w-3.5" /></button>
                    {(r.status === "Issued" || r.status === "Attested") && (
                      <>
                        <button title="Re-issue as Duplicate (keeps the original)"
                          onClick={() => confirm(`Re-issue ${r.serial_no} as a Duplicate? The original stays on record.`) && reissue.mutate(r.id)}
                          className="p-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100"><Copy className="h-3.5 w-3.5" /></button>
                        <button title="Revoke"
                          onClick={() => confirm(`Revoke ${r.serial_no}?`) && revoke.mutate(r.id)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><Ban className="h-3.5 w-3.5" /></button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!isLoading && (data?.rows || []).length === 0 && (
          <EmptyState icon={<FileText className="h-6 w-6" />} title="No transcripts issued yet" description="Run the wizard to issue the first official transcript." />
        )}
      </div>
      {data && data.total > data.limit && (
        <div className="flex items-center justify-center gap-2">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold disabled:opacity-40">Prev</button>
          <span className="text-[12px] text-slate-500">Page {page} · {data.total} total</span>
          <button disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold disabled:opacity-40">Next</button>
        </div>
      )}
      {detailId && <TranscriptDetail id={detailId} onClose={() => setDetailId(null)} />}
    </div>
  );
}

/* ============================== detail + send ============================== */
export function TranscriptDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { data, isLoading } = useQuery({ queryKey: ["transcript-detail", id], queryFn: () => api<any>(`/transcripts/issues/${id}`) });
  const [sendOpen, setSendOpen] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  useQuery({
    queryKey: ["transcript-preview", id],
    queryFn: async () => {
      const token = localStorage.getItem("learnx_token");
      const res = await fetch(`/api/transcripts/issues/${id}/preview.html?XTransformPort=3001`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const t = await res.text();
      setHtml(t);
      return t;
    },
  });
  if (isLoading || !data) return <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center"><Skeleton className="h-96 w-[900px] rounded-2xl" /></div>;
  const issue = data.issue;
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 p-4 flex items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
          <Avatar name={issue.full_name} size={36} />
          <div>
            <p className="text-[14px] font-bold text-slate-900">{issue.full_name} <span className="font-mono text-[12px] text-indigo-600">{issue.serial_no}</span></p>
            <p className="text-[11.5px] text-slate-400">{issue.template_name} · {issue.language} · {issue.display_mode} · {issue.purpose || "—"}</p>
          </div>
          <StatusChip status={issue.status} className="ml-2" />
          <div className="ml-auto flex gap-2">
            <button onClick={() => html && printDocumentHtml(html, `Transcript ${issue.serial_no}`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50">
              <Printer className="h-4 w-4" /> Print
            </button>
            <button onClick={() => downloadFromUrl(`/transcripts/issues/${id}/pdf`, 3001, `transcript-${issue.serial_no.replace(/\//g, "-")}.pdf`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-[12.5px] font-semibold hover:bg-red-100">
              <Download className="h-4 w-4" /> PDF
            </button>
            <button onClick={() => setSendOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-800 text-white text-[12.5px] font-semibold hover:bg-indigo-900">
              <Send className="h-4 w-4" /> Send to…
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto learnx-scroll bg-slate-100">
          {html ? <iframe title="preview" srcDoc={html} className="w-full h-full min-h-[480px] bg-slate-200 border-0" /> : <div className="p-8"><Skeleton className="h-96 w-full" /></div>}
        </div>
        {(data.approvals || []).length > 0 && (
          <div className="px-5 py-3 border-t border-slate-100 flex flex-wrap gap-3 items-center">
            <span className="text-[11.5px] font-bold text-slate-400 uppercase tracking-wide">Approvals</span>
            {data.approvals.map((a: any) => (
              <span key={a.id} className="inline-flex items-center gap-1.5 text-[12px] text-slate-600">
                {a.status === "APPROVED" ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : a.status === "REJECTED" ? <XCircle className="h-3.5 w-3.5 text-red-500" /> : <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-300" />}
                {a.role}{a.approver_name ? ` (${a.approver_name})` : ""}
              </span>
            ))}
            {(data.shares || []).length > 0 && (
              <span className="ml-auto text-[11.5px] text-slate-400">
                {data.shares.length} share record(s) · latest {fmtDateTime(data.shares[0].sent_at)} via {data.shares[0].channel.toLowerCase()}
              </span>
            )}
          </div>
        )}
      </div>
      {sendOpen && <SendDialog entity="TRANSCRIPT" issueId={id} studentName={issue.full_name} serial={issue.serial_no} onClose={() => setSendOpen(false)} />}
    </div>
  );
}

export function SendDialog({ entity, issueId, studentName, serial, reportId, onClose }: {
  entity: "TRANSCRIPT" | "PROGRESS_REPORT"; issueId?: number; reportId?: number;
  studentName?: string; serial?: string; onClose: () => void;
}) {
  const [toEmail, setToEmail] = useState("");
  const [toName, setToName] = useState("");
  const [message, setMessage] = useState("");
  const [toClassTeacher, setToClassTeacher] = useState(false);
  const [toParent, setToParent] = useState(false);
  const [toPrincipal, setToPrincipal] = useState(false);
  const [result, setResult] = useState<any[] | null>(null);
  const send = useMutation({
    mutationFn: () => api<any>(entity === "TRANSCRIPT" ? `/transcripts/issues/${issueId}/share` : `/progress/reports/${reportId}/share`, {
      method: "POST",
      body: { channel: "EMAIL", message, to_email: toEmail || undefined, to_name: toName || undefined, to_class_teacher: toClassTeacher, to_parent: toParent, to_principal: toPrincipal },
    }),
    onSuccess: (r: any) => setResult(r.results || []),
  });
  const id = entity === "TRANSCRIPT" ? issueId : reportId;
  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/60 p-4 flex items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto learnx-scroll" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
          <Send className="h-4 w-4 text-indigo-600" />
          <h3 className="font-bold text-slate-900 text-[14.5px]">Send {entity === "TRANSCRIPT" ? "transcript" : "progress report"} {serial}</h3>
        </div>
        <div className="p-5 space-y-4">
          {result ? (
            <div className="space-y-2">
              {result.map((r: any, i: number) => (
                <div key={i} className={cn("rounded-xl border px-4 py-3",
                  r.status === "SENT" ? "border-emerald-200 bg-emerald-50" : r.status === "QUEUED" ? "border-amber-200 bg-amber-50" : "border-red-200 bg-red-50")}>
                  <p className="text-[13px] font-semibold text-slate-800">{r.to}</p>
                  <p className="text-[12px] text-slate-600">{r.message}</p>
                </div>
              ))}
              <p className="text-[11.5px] text-slate-400">Every send is recorded in the share register and audit log. Configure SMTP in Settings → Email to deliver externally.</p>
              <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold">Done</button>
            </div>
          ) : (
            <>
              <p className="text-[12.5px] text-slate-500">Send “{studentName}”&apos;s document as a PDF attachment with an optional message.</p>
              <div className="space-y-2">
                {[
                  ["Class teacher", toClassTeacher, setToClassTeacher],
                  ["Parent / guardian", toParent, setToParent],
                  ["Principal", toPrincipal, setToPrincipal],
                ].map(([label, val, set]: any) => (
                  <button key={label} onClick={() => set(!val)}
                    className={cn("w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                      val ? "border-indigo-300 bg-indigo-50/60" : "border-slate-200 hover:border-indigo-200")}>
                    <Users2 className="h-4 w-4 text-slate-400" />
                    <span className="flex-1 text-[13px] font-semibold text-slate-700">{label}</span>
                    <span className={cn("w-5 h-5 rounded-md border flex items-center justify-center", val ? "bg-indigo-700 border-indigo-700 text-white" : "border-slate-300")}>
                      {val && <CheckCircle2 className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input value={toEmail} onChange={(e) => setToEmail(e.target.value)} placeholder="anyone@example.com"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
                <input value={toName} onChange={(e) => setToName(e.target.value)} placeholder="Recipient name (optional)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
              </div>
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3}
                placeholder="Optional message…"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
              <button onClick={() => send.mutate()} disabled={send.isPending || (!toEmail && !toClassTeacher && !toParent && !toPrincipal)}
                className="w-full py-2.5 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900 disabled:opacity-50">
                {send.isPending ? "Sending…" : "Send now"}
              </button>
              {send.isError && <p className="text-[12.5px] text-red-600">{(send.error as any)?.message}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================== Templates admin ============================== */
export function TemplatesAdmin() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["wiz-templates"], queryFn: () => api<any>("/transcripts/templates") });
  const clone = useMutation({
    mutationFn: (id: number) => api<any>(`/transcripts/templates/${id}/clone`, { method: "POST", body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wiz-templates"] }),
  });
  const activate = useMutation({
    mutationFn: ({ id, status }: any) => api<any>(`/transcripts/templates/${id}`, { method: "POST", body: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wiz-templates"] }),
  });
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-[12.5px] text-amber-800">
        <b>Template Mapper notice:</b> presets carry the Ministry&apos;s own wording quirks — verify labels against the current MOE/Private Education circular before use. Clone a preset to edit labels; edits create a new version.
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {isLoading && [1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
        {(data?.rows || []).map((t: any) => (
          <div key={t.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><LayoutTemplate className="h-5 w-5" /></div>
              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-bold text-slate-800">{t.name} <span className="text-[11px] font-normal text-slate-400">v{t.version}</span></p>
                <p className="text-[11.5px] text-slate-400">{t.code} · {t.orientation}</p>
              </div>
              <StatusChip status={t.status} />
            </div>
            <p className="text-[12px] text-slate-500 mt-2.5 leading-relaxed">{t.description}</p>
            {(t.weights || []).length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {t.weights.sort((a: any, b: any) => a.level - b.level).map((w: any) => (
                  <span key={w.level} className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600">Grade {w.level}: {w.weight}%</span>
                ))}
              </div>
            )}
            <p className="text-[10.5px] text-amber-600 mt-2">⚠ {t.verify_notice}</p>
            <div className="mt-3 flex gap-2">
              <button onClick={() => clone.mutate(t.id)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold text-slate-600 hover:bg-slate-50">Clone &amp; edit</button>
              {t.status === "DRAFT" && (
                <button onClick={() => activate.mutate({ id: t.id, status: "ACTIVE" })}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[12px] font-semibold hover:bg-emerald-700">Activate</button>
              )}
              {t.status === "ACTIVE" && (
                <button onClick={() => activate.mutate({ id: t.id, status: "ARCHIVED" })}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold text-slate-500 hover:bg-slate-50">Archive</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================== Public verify (also used standalone) ============================== */
export function VerifyLookup({ compact = false }: { compact?: boolean }) {
  const [serial, setSerial] = useState("");
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const check = async () => {
    if (!serial.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/transcripts/verify?serial=${encodeURIComponent(serial.trim())}&XTransformPort=3001`);
      setResult(await res.json());
    } catch {
      setResult({ valid: false, message: "Verification service unreachable." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={compact ? "mt-3" : "w-full max-w-md mx-auto"}>
      <div className="flex gap-2">
        <input value={serial} onChange={(e) => setSerial(e.target.value)} onKeyDown={(e) => e.key === "Enter" && check()}
          placeholder="e.g. SOHS/TR/2025-26/00001"
          className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-200" />
        <button onClick={check} disabled={busy}
          className="px-4 py-2.5 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900 disabled:opacity-50">
          {busy ? "…" : "Verify"}
        </button>
      </div>
      {result && (
        <div className={cn("mt-3 rounded-xl border px-4 py-3.5",
          result.valid ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50")}>
          <div className="flex items-center gap-2">
            {result.valid ? <ShieldCheck className="h-5 w-5 text-emerald-600" /> : <XCircle className="h-5 w-5 text-red-500" />}
            <p className={cn("text-[14px] font-bold", result.valid ? "text-emerald-700" : "text-red-600")}>
              {result.valid ? "Valid transcript" : "Not valid"}
            </p>
          </div>
          {result.valid && (
            <div className="mt-2 space-y-0.5 text-[12.5px] text-slate-600">
              <p><b>{result.name}</b></p>
              <p>Serial: <span className="font-mono">{result.serial_no}</span></p>
              <p>Issue date: {result.issue_date} · copy: {result.copy_type}</p>
            </div>
          )}
          {!result.valid && <p className="mt-1 text-[12.5px] text-slate-600">{result.message || result.detail}</p>}
        </div>
      )}
    </div>
  );
}
