"use client";
// Module B — Student Transcript Generator (Kuwait MOE-aligned) — 8-step wizard.
// Steps: 1 Select Student → 2 Select Grades/Years → 3 Validation → 4 Template & Options
// → 5 Preview & Remarks → 6 Approvals → 7 Generate & Issue (print/PDF/share) → 8 Ministry Attestation.
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search, GraduationCap, Lock, AlertTriangle, CheckCircle2, XCircle, ArrowRight, ArrowLeft,
  FileText, Printer, Mail, Send, Stamp, QrCode, Copy, Download, Eye, ShieldCheck, UserRound,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader, Avatar } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "./module-shared";
import { cn } from "@/lib/utils";
import { printDocumentHtml, downloadFromUrl } from "@/lib/school/print";
import { SendDialog } from "./transcript-admin";

const STEPS = ["Select student", "Select grades", "Validation", "Template & options", "Preview", "Approvals", "Generate & issue", "Attestation"];

export function TranscriptWizard() {
  const qc = useQueryClient();
  const { route } = useApp();
  const preselect = route?.extra?.studentId as number | undefined;
  const [step, setStep] = useState(preselect ? 1 : 0);
  // step 1
  const [q, setQ] = useState("");
  const [studentId, setStudentId] = useState<number | null>(preselect ?? null);
  // step 2
  const [grades, setGrades] = useState<any[]>([]);
  const [selected, setSelected] = useState<any[]>([]);
  // step 4
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [language, setLanguage] = useState("en");
  const [displayMode, setDisplayMode] = useState("percentage");
  const [numerals, setNumerals] = useState("western");
  const [copyType, setCopyType] = useState("Draft");
  const [purpose, setPurpose] = useState("university admission");
  // step 5
  const [remarks, setRemarks] = useState("");
  const [conferDate, setConferDate] = useState("");
  // create result
  const [issueId, setIssueId] = useState<number | null>(null);
  const [issueDetail, setIssueDetail] = useState<any>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [printHtml, setPrintHtml] = useState<string | null>(null);

  const students = useQuery({
    queryKey: ["wiz-students", q],
    queryFn: () => api<any>(`/transcripts/wizard/students?q=${encodeURIComponent(q)}`),
    enabled: step === 0 && q.length > 1,
  });
  const student = grades?.[0] ? grades : null;
  const gradeList = useQuery({
    queryKey: ["wiz-grades", studentId, templateId],
    queryFn: () => api<any>(`/transcripts/wizard/students/${studentId}/grades${templateId ? `?template_id=${templateId}` : ""}`),
    enabled: !!studentId && step >= 1,
  });
  const templates = useQuery({
    queryKey: ["wiz-templates"],
    queryFn: () => api<any>("/transcripts/templates"),
    enabled: step >= 3,
  });
  const validation = useMutation({
    mutationFn: () => api<any>("/transcripts/validate", {
      method: "POST",
      body: { student_id: studentId, selected: selected.map((g) => ({ level: g.level, academic_year_id: g.academic_year_id, exam_id: g.exam_id })), template_id: templateId },
    }),
  });
  const compute = useMutation({
    mutationFn: () => api<any>("/transcripts/compute", {
      method: "POST",
      body: {
        student_id: studentId, language, display_mode: displayMode, numerals,
        template_id: templateId, copy_type: copyType, remarks, confer_date: conferDate,
        selected: selected.map((g) => ({ level: g.level, grade_id: g.grade_id, academic_year_id: g.academic_year_id, exam_id: g.exam_id })),
      },
    }),
  });
  const create = useMutation({
    mutationFn: () => api<any>("/transcripts/create", {
      method: "POST",
      body: {
        student_id: studentId, language, display_mode: displayMode, numerals, copy_type: copyType,
        purpose, remarks, confer_date: conferDate, template_id: templateId,
        selected: selected.map((g) => ({ level: g.level, grade_id: g.grade_id, academic_year_id: g.academic_year_id, exam_id: g.exam_id })),
      },
    }),
    onSuccess: (r: any) => { setIssueId(r.id); loadDetail(r.id); },
  });
  const approve = useMutation({
    mutationFn: () => api<any>(`/transcripts/issues/${issueId}/approve`, { method: "POST", body: { action: "APPROVED", comment: "Approved." } }),
    onSuccess: () => loadDetail(issueId!),
  });
  const issue = useMutation({
    mutationFn: () => api<any>(`/transcripts/issues/${issueId}/issue`, { method: "POST", body: {} }),
    onSuccess: () => { loadDetail(issueId!); qc.invalidateQueries({ queryKey: ["transcript-register"] }); },
  });
  const attest = useMutation({
    mutationFn: (body: any) => api<any>(`/transcripts/issues/${issueId}/attest`, { method: "POST", body }),
    onSuccess: () => loadDetail(issueId!),
  });
  const loadDetail = (id: number) => {
    api<any>(`/transcripts/issues/${id}`).then((d) => setIssueDetail(d));
  };

  const st = gradeList.data?.student;
  const canNext = [
    !!studentId,                                  // 0
    selected.length > 0,                          // 1
    true,                                         // 2 (validation shown)
    !!templateId,                                 // 3
    true,                                         // 4
    true,                                         // 5
    true,                                         // 6
    true,                                         // 7
  ][step];

  const next = () => {
    if (step === 2) { /* validation runs on entry */ }
    if (step === 4) compute.mutate();
    // approvals may have been actioned elsewhere (other roles / issue register) — refresh status
    if (issueId && (step === 5 || step === 6)) loadDetail(issueId);
    setStep(Math.min(7, step + 1));
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader
        title="New transcript"
        description="Consolidate finalized report cards into one official transcript, laid out per the selected government/board template."
        actions={
          <button onClick={() => { setStep(0); setStudentId(null); setSelected([]); setIssueId(null); setIssueDetail(null); }}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
            Reset
          </button>
        }
      />

      {/* stepper */}
      <div className="flex items-center gap-1 overflow-x-auto learnx-scroll pb-1">
        {STEPS.map((s, i) => (
          <button key={s} onClick={() => (i <= step || (issueId && i >= 5)) && setStep(i)} disabled={i > step && !issueId}
            className={cn("flex items-center gap-1.5 px-3 py-2 rounded-xl text-[12px] font-semibold whitespace-nowrap border transition-colors",
              i === step ? "bg-indigo-800 text-white border-indigo-800"
                : i < step || (issueId && i >= 5) ? "bg-white border-slate-200 text-slate-500 hover:border-indigo-300"
                  : "bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed")}>
            <span className={cn("w-4.5 h-4.5 w-[18px] h-[18px] rounded-full flex items-center justify-center text-[10px] font-bold",
              i === step ? "bg-white text-indigo-800" : i < step ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-400")}>
              {i < step ? "✓" : i + 1}
            </span>
            {s}
          </button>
        ))}
      </div>

      {/* ---------------- step 1: student ---------------- */}
      {step === 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="relative max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name, admission no., Civil ID, seat no…"
              className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-indigo-200" />
          </div>
          <div className="mt-4 divide-y divide-slate-50">
            {students.isLoading && <Skeleton className="h-12 w-full" />}
            {(students.data?.rows || []).map((s: any) => (
              <button key={s.id} onClick={() => { setStudentId(s.id); setStep(1); }}
                className={cn("w-full flex items-center gap-3 py-3 px-2 text-left hover:bg-indigo-50/50 rounded-lg transition-colors",
                  studentId === s.id && "bg-indigo-50/70")}>
                <Avatar name={s.full_name} size={36} />
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-semibold text-slate-800">{s.full_name} <span className="font-normal text-slate-400">· {s.admission_no}</span></p>
                  <p className="text-[11.5px] text-slate-400">{s.grade || "Alumni"} {s.section ? `- ${s.section}` : ""} · Civil ID {s.civil_id || "—"} · {s.nationality}</p>
                </div>
                {s.status !== "ACTIVE" && <StatusChip status={s.status === "ALUMNI" ? "Alumni" : s.status} />}
                <ArrowRight className="h-4 w-4 text-slate-300" />
              </button>
            ))}
            {q.length > 1 && !students.isLoading && (students.data?.rows || []).length === 0 && (
              <p className="py-4 text-[13px] text-slate-400">No students match “{q}”.</p>
            )}
          </div>
        </div>
      )}

      {/* ---------------- step 2: grades ---------------- */}
      {step === 1 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          {st && (
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
              <Avatar name={st.full_name} size={40} />
              <div>
                <p className="text-[14px] font-bold text-slate-900">{st.full_name}</p>
                <p className="text-[11.5px] text-slate-400">{st.admission_no} · {st.grade} {st.section ? `- ${st.section}` : ""} · {st.academic_track} · DOB {fmtDate(st.dob)} · {st.place_of_birth}</p>
              </div>
            </div>
          )}
          <div className="p-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[12.5px] text-slate-500">Only grades with <b>published &amp; finalized</b> report cards can be included. Locked grades show the reason.</p>
              <button onClick={() => setSelected(gradeList.data?.grades?.filter((g: any) => g.selectable) || [])}
                className="text-[12px] font-semibold text-indigo-600 hover:underline">Select all available</button>
            </div>
            {gradeList.isLoading ? <Skeleton className="h-40 w-full" /> : (
              <div className="space-y-2">
                {(gradeList.data?.grades || []).map((g: any) => {
                  const on = selected.some((x) => x.level === g.level);
                  return (
                    <button key={g.level} disabled={!g.selectable}
                      onClick={() => setSelected(on ? selected.filter((x) => x.level !== g.level) : [...selected, g])}
                      className={cn("w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                        on ? "border-indigo-300 bg-indigo-50/60" : g.selectable ? "border-slate-200 hover:border-indigo-200" : "border-slate-100 opacity-70 cursor-not-allowed")}>
                      <span className={cn("w-5 h-5 rounded-md border flex items-center justify-center shrink-0",
                        on ? "bg-indigo-700 border-indigo-700 text-white" : "border-slate-300 bg-white")}>
                        {on && <CheckCircle2 className="h-3.5 w-3.5" />}
                      </span>
                      <div className="flex-1">
                        <p className="text-[13.5px] font-semibold text-slate-800">Grade {g.level} <span className="font-normal text-slate-400">· AY {g.academic_year} · {g.exam_name}</span></p>
                        <p className="text-[11.5px] text-slate-400">{g.marks} subject marks {g.publish_status ? `· report card ${g.publish_status.toLowerCase()}` : ""}</p>
                      </div>
                      {!g.selectable && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400"><Lock className="h-3 w-3" /> {g.lock_reason}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- step 3: validation ---------------- */}
      {step === 2 && (
        <div className="space-y-4">
          <button onClick={() => validation.mutate()} className="px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900">
            Run validation
          </button>
          {validation.data && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className={cn("rounded-2xl border p-5", validation.data.blocking.length ? "border-red-200 bg-red-50/50" : "border-emerald-200 bg-emerald-50/50")}>
                <div className="flex items-center gap-2">
                  {validation.data.blocking.length ? <XCircle className="h-5 w-5 text-red-600" /> : <CheckCircle2 className="h-5 w-5 text-emerald-600" />}
                  <h3 className="text-[14px] font-bold text-slate-800">{validation.data.blocking.length ? `${validation.data.blocking.length} blocking issue(s)` : "No blocking issues"}</h3>
                </div>
                <ul className="mt-3 space-y-1.5">
                  {validation.data.blocking.map((b: string, i: number) => (
                    <li key={i} className="text-[12.5px] text-red-700 flex gap-2"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />{b}</li>
                  ))}
                </ul>
                {validation.data.blocking.length > 0 && (
                  <p className="mt-3 text-[12px] text-red-600 font-semibold">Blocking issues stop generation — resolve them or go back and change the selection.</p>
                )}
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-amber-600" />
                  <h3 className="text-[14px] font-bold text-slate-800">{validation.data.warnings.length} warning(s)</h3>
                </div>
                <ul className="mt-3 space-y-1.5">
                  {validation.data.warnings.map((w: string, i: number) => (
                    <li key={i} className="text-[12.5px] text-amber-800">• {w}</li>
                  ))}
                  {validation.data.warnings.length === 0 && <li className="text-[12.5px] text-slate-500">No warnings.</li>}
                </ul>
                <p className="mt-3 text-[12px] text-amber-700 font-semibold">Warnings do not stop generation.</p>
              </div>
            </div>
          )}
          {!validation.data && <p className="text-[13px] text-slate-400">Click “Run validation” to check marks, published report cards, student data, subject mapping and grade weights.</p>}
        </div>
      )}

      {/* ---------------- step 4: template & options ---------------- */}
      {step === 3 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <h3 className="text-[14px] font-semibold text-slate-800">Template</h3>
            {templates.isLoading ? <Skeleton className="h-24 w-full mt-3" /> : (templates.data?.rows || []).map((t: any) => (
              <button key={t.id} onClick={() => setTemplateId(t.id)}
                className={cn("mt-3 w-full rounded-xl border p-4 text-left transition-colors",
                  templateId === t.id ? "border-indigo-300 bg-indigo-50/60" : "border-slate-200 hover:border-indigo-200")}>
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-indigo-500" />
                  <p className="text-[13.5px] font-bold text-slate-800">{t.name}</p>
                  <StatusChip status={t.status} className="ml-auto" />
                </div>
                <p className="text-[11.5px] text-slate-400 mt-1">{t.description}</p>
                <p className="text-[10.5px] text-amber-600 mt-1.5">⚠ {t.verify_notice}</p>
              </button>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
            <h3 className="text-[14px] font-semibold text-slate-800">Options</h3>
            {[
              { label: "Language", value: language, set: setLanguage, options: [["en", "English"], ["ar", "Arabic (RTL)"], ["bilingual", "Bilingual"]] },
              { label: "Display", value: displayMode, set: setDisplayMode, options: [["percentage", "Percentage"], ["letter", "Letter grade"], ["gpa", "GPA (4.00)"]] },
              { label: "Numerals", value: numerals, set: setNumerals, options: [["western", "Western (123)"], ["arabic-indic", "Arabic-Indic (١٢٣)"]] },
              { label: "Copy type", value: copyType, set: setCopyType, options: [["Draft", "Draft"], ["Confirmed Copy", "Confirmed Copy"]] },
              { label: "Purpose", value: purpose, set: setPurpose, options: [["university admission", "University admission"], ["transfer", "Transfer"], ["scholarship", "Scholarship"], ["other", "Other"]] },
            ].map((f) => (
              <div key={f.label}>
                <label className="text-[12px] font-semibold text-slate-600">{f.label}</label>
                <select value={f.value} onChange={(e) => f.set(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
                  {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------------- step 5: preview ---------------- */}
      {step === 4 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Audited remarks (printed on the transcript)</label>
              <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={3}
                placeholder="Optional remarks from the office of the Registrar…"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Confer date</label>
              <input type="date" value={conferDate} onChange={(e) => setConferDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
              <p className="text-[11px] text-slate-400 mt-1.5">The live A4 preview regenerates automatically with your template options.</p>
            </div>
          </div>
          <button onClick={() => compute.mutate()} disabled={compute.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900 disabled:opacity-60">
            {compute.isPending ? "Rendering…" : "Refresh live preview"}
          </button>
          {compute.data && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {compute.data.calc.grades.map((g: any) => (
                  <div key={g.grade} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                    <p className="text-[11.5px] text-slate-500 font-medium">Grade {g.grade} · {g.academic_year}</p>
                    <p className="text-xl font-bold text-slate-900">{g.obtained}/{g.max}</p>
                    <p className="text-[11.5px] text-slate-400">{g.percentage}% · weighted {g.weighted} · {g.passed ? "pass" : "fail"}</p>
                  </div>
                ))}
                <div className="bg-indigo-800 rounded-2xl p-4 text-white shadow-sm">
                  <p className="text-[11.5px] text-indigo-200 font-medium">Final cumulative average</p>
                  <p className="text-xl font-bold">{compute.data.calc.final_cumulative_average}%</p>
                  <p className="text-[11.5px] text-indigo-300">weights {Object.entries(compute.data.weights).map(([k, v]) => `G${k}: ${v}%`).join(" · ")}</p>
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
                  <Eye className="h-4 w-4 text-indigo-500" />
                  <h3 className="text-[14px] font-semibold text-slate-800">Live A4 preview</h3>
                  <span className="text-[11px] text-slate-400">(exact layout of the final PDF)</span>
                </div>
                <iframe title="Transcript preview" srcDoc={compute.data.preview_html}
                  className="w-full h-[560px] bg-slate-100 border-0" />
              </div>
            </>
          )}
        </div>
      )}

      {/* ---------------- step 6: approvals ---------------- */}
      {step === 5 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          {!issueId ? (
            <>
              <h3 className="text-[14px] font-semibold text-slate-800">Create the transcript to start approvals</h3>
              <p className="text-[12.5px] text-slate-500 mt-1">The approval chain (Class Teacher → Registrar → Principal) is configurable. Creating now saves a draft with serial number {`SOHS/TR/…`}.</p>
              <button onClick={() => create.mutate()} disabled={create.isPending}
                className="mt-4 px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900 disabled:opacity-60">
                {create.isPending ? "Creating…" : "Create transcript"}
              </button>
              {create.isError && <p className="mt-2 text-[12.5px] text-red-600">{(create.error as any)?.message}</p>}
            </>
          ) : (
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-[14px] font-semibold text-slate-800">Approval chain</h3>
                {issueDetail?.issue?.serial_no && <span className="font-mono text-[12px] text-indigo-600 bg-indigo-50 rounded-md px-2 py-0.5">{issueDetail.issue.serial_no}</span>}
                <StatusChip status={issueDetail?.issue?.status} className="ml-auto" />
              </div>
              <div className="mt-4 space-y-2.5">
                {(issueDetail?.approvals || []).map((a: any, i: number) => (
                  <div key={a.id} className="flex items-center gap-3 rounded-xl border border-slate-100 px-4 py-3">
                    <span className={cn("w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold",
                      a.status === "APPROVED" ? "bg-emerald-100 text-emerald-700" : a.status === "REJECTED" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-400")}>
                      {i + 1}
                    </span>
                    <div className="flex-1">
                      <p className="text-[13px] font-semibold text-slate-800">{a.role}</p>
                      <p className="text-[11.5px] text-slate-400">{a.approver_name ? `${a.approver_name} · ${fmtDate(a.acted_at)}` : "awaiting action"}</p>
                    </div>
                    <StatusChip status={a.status} />
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[12px] text-slate-400">
                Sign in as the matching role to action each step (demo: teacher → registrar@… → principal@…). Admin can action all steps.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ---------------- step 7: generate & issue ---------------- */}
      {step === 6 && (
        <div className="space-y-4">
          {issueDetail?.issue?.status === "Approved" || issueDetail?.issue?.status === "Draft" ? (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 text-center">
              <QrCode className="h-8 w-8 text-indigo-500 mx-auto" />
              <h3 className="mt-2 text-[15px] font-bold text-slate-900">Ready to issue</h3>
              <p className="text-[12.5px] text-slate-500 mt-1">Generating produces the official PDF/A with serial number, QR verification, watermark and digital seal.</p>
              <button onClick={() => issue.mutate()} disabled={issue.isPending}
                className="mt-4 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-[13.5px] font-semibold hover:bg-emerald-700 disabled:opacity-60">
                {issue.isPending ? "Generating PDF…" : "Generate & issue transcript"}
              </button>
            </div>
          ) : issueDetail?.issue?.status === "Issued" || issueDetail?.issue?.status === "Attested" ? (
            <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-5">
              <div className="flex flex-wrap items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                <div className="flex-1">
                  <h3 className="text-[15px] font-bold text-slate-900">Issued — {issueDetail.issue.serial_no}</h3>
                  <p className="text-[12px] text-slate-500">Copy type: {issueDetail.issue.copy_type} · purpose: {issueDetail.issue.purpose} · final average {issueDetail.issue.final_cumulative}%</p>
                </div>
                <StatusChip status={issueDetail.issue.status} />
              </div>
              <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button onClick={() => printDocumentHtml(compute.data?.preview_html || "", `Transcript ${issueDetail.issue.serial_no}`)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50">
                  <Printer className="h-4 w-4" /> Print (clean view)
                </button>
                <button onClick={() => downloadFromUrl(`/transcripts/issues/${issueId}/pdf`, 3001, `transcript-${issueDetail.issue.serial_no.replace(/\//g, "-")}.pdf`)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-red-200 bg-red-50 text-red-700 text-[12.5px] font-semibold hover:bg-red-100">
                  <Download className="h-4 w-4" /> Download PDF/A
                </button>
                <button onClick={() => setSendOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-indigo-800 text-white text-[12.5px] font-semibold hover:bg-indigo-900">
                  <Send className="h-4 w-4" /> Send to…
                </button>
                <button onClick={() => setStep(7)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-teal-200 bg-teal-50 text-teal-700 text-[12.5px] font-semibold hover:bg-teal-100">
                  <Stamp className="h-4 w-4" /> Ministry attestation
                </button>
              </div>
              <p className="mt-3 text-[11.5px] text-slate-400">Printing opens a window containing just the transcript — nothing else. The QR code on the transcript links to the public verification page.</p>
            </div>
          ) : (
            <p className="text-[13px] text-slate-400">Complete the approvals step first.</p>
          )}
        </div>
      )}

      {/* ---------------- step 8: attestation ---------------- */}
      {step === 7 && (
        <AttestationPanel issueId={issueId} detail={issueDetail} attest={attest} />
      )}

      {/* nav */}
      <div className="flex items-center justify-between">
        <button onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        {step < 7 && !(step === 2 && validation.data && !validation.data.can_generate) && (
          <button onClick={next} disabled={!canNext}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold hover:bg-indigo-900 disabled:opacity-40">
            Next <ArrowRight className="h-4 w-4" />
          </button>
        )}
        {step === 2 && validation.data && !validation.data.can_generate && (
          <span className="text-[12.5px] font-semibold text-red-600">Resolve blocking issues to continue (or go back and change the selection)</span>
        )}
      </div>

      {sendOpen && issueId && issueDetail && (
        <SendDialog
          entity="TRANSCRIPT" issueId={issueId}
          studentName={issueDetail.issue?.full_name}
          serial={issueDetail.issue?.serial_no}
          onClose={() => setSendOpen(false)} />
      )}
    </div>
  );
}

function AttestationPanel({ issueId, detail, attest }: { issueId: number | null; detail: any; attest: any }) {
  const [attNo, setAttNo] = useState("");
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [file, setFile] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  if (!issueId) return <p className="text-[13px] text-slate-400">Create and issue the transcript first.</p>;
  const issue = detail?.issue;
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Stamp className="h-5 w-5 text-teal-600" />
        <h3 className="text-[14px] font-bold text-slate-800">Ministry attestation</h3>
        {issue?.status === "Attested" && <StatusChip status="Attested" className="ml-auto" />}
      </div>
      {issue?.status === "Attested" ? (
        <div className="rounded-xl bg-teal-50 border border-teal-100 p-4">
          <p className="text-[13px] text-teal-800">Attestation No. <b>{issue.ministry_attestation_no}</b> · recorded {fmtDate(issue.attested_on)}</p>
          {issue.attestation_file && <p className="text-[12px] text-teal-700 mt-1">Scanned stamped copy on record: {issue.attestation_file}</p>}
        </div>
      ) : (
        <>
          <p className="text-[12.5px] text-slate-500">After the Ministry stamps the printed copy, record the attestation number and upload the scan. Status becomes <b>Attested</b>.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Attestation number</label>
              <input value={attNo} onChange={(e) => setAttNo(e.target.value)} placeholder="MOE-2026-…"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] font-semibold text-slate-600">Attestation date</label>
              <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
            </div>
          </div>
          <div>
            <label className="text-[12px] font-semibold text-slate-600">Scanned stamped copy (image)</label>
            <input type="file" accept="image/*" onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setFileName(f.name);
              const r = new FileReader();
              r.onload = () => setFile(String(r.result));
              r.readAsDataURL(f);
            }} className="mt-1 block w-full text-[12.5px] text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold" />
            {fileName && <p className="text-[11.5px] text-emerald-600 mt-1">✓ {fileName}</p>}
          </div>
          <button onClick={() => attest.mutate({ attestation_no: attNo, attested_on: attDate, file_base64: file || undefined })}
            disabled={!attNo || attest.isPending}
            className="px-4 py-2 rounded-xl bg-teal-600 text-white text-[13px] font-semibold hover:bg-teal-700 disabled:opacity-50">
            {attest.isPending ? "Recording…" : "Record attestation"}
          </button>
          {attest.isError && <p className="text-[12.5px] text-red-600">{(attest.error as any)?.message}</p>}
        </>
      )}
    </div>
  );
}
