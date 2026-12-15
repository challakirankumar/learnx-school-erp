"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// BNR v2 — Exam department desk (W9/A22 + G21 board export + G09 80C certificate).
// Inform-only by default: fee status + the CBSE 75% attendance line per student;
// nothing ever auto-blocks a student from an exam — a Principal override needs a reason.
import React from "react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import {
  Hero, Panel, TabBar, DataTable, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls,
  EmptyState, ErrorState, useApi, Banner, KpiCard, LoadingSkeleton,
} from "./shared";
import { ClipboardCheck, Download, FileText, Printer, ShieldCheck } from "lucide-react";

const INR = (n: any) => `${CUR()}${Number(n || 0).toLocaleString(NLOC(), { minimumFractionDigits: 2 })}`;
const cap = (s: string) => String(s || "").replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

/* ---------- W9 · Exam Clearance Desk ---------- */
export function ExamClearanceView() {
  const { user } = useApp();
  const [session, setSession] = React.useState("");
  const [gradeId, setGradeId] = React.useState("");
  const [q, setQ] = React.useState("");
  const grades = useApi<any>("/api/academics/grades");
  const clear = useApi<any>(`/api/bnr/exam/clearance?${new URLSearchParams({
    ...(session ? { session } : {}), ...(gradeId ? { grade_id: gradeId } : {}), ...(q ? { q } : {}),
  }).toString()}`);
  const [overrideFor, setOverrideFor] = React.useState<any>(null);
  const [ovStatus, setOvStatus] = React.useState("promise_to_pay");
  const [ovReason, setOvReason] = React.useState("");
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const rows: any[] = clear.data?.rows || [];
  const s = clear.data?.summary || {};
  const setOverride = async () => {
    setErr("");
    try {
      await api("/api/bnr/exam/overrides", { method: "POST", body: JSON.stringify({
        student_id: overrideFor.student_id, session: clear.data?.session, status: ovStatus, reason: ovReason.trim(),
      }) });
      setMsg(`${overrideFor.student}: recorded as ${ovStatus === "promise_to_pay" ? "Promise-to-pay" : "Principal override"} — the reason is on the audit trail.`);
      setOverrideFor(null); setOvReason(""); clear.reload();
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="space-y-4">
      <Hero title="Exam Clearance Desk" subtitle="Fee status + the 75% attendance eligibility line, per exam session — inform-only by default (W9)"
        icon={ClipboardCheck} />
      {msg && <Banner tone="success">{msg}</Banner>}
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-5">
        <KpiCard label="Students listed" value={s.total ?? "—"} icon={ClipboardCheck} />
        <KpiCard label="Clear" value={s.clear ?? "—"} tone="bg-emerald-50 text-lx-positive" icon={ShieldCheck} />
        <KpiCard label="Fee due" value={s.due ?? "—"} tone="bg-amber-50 text-lx-attention" icon={FileText} />
        <KpiCard label="Promise-to-pay" value={s.promise ?? "—"} tone="bg-blue-50 text-blue-700" icon={ClipboardCheck} />
        <KpiCard label="Overrides" value={s.override ?? "—"} tone="bg-red-50 text-red-600" icon={ShieldCheck} />
      </div>
      <Panel title="Clearance list" subtitle={clear.data?.policy}
        actions={<>
          <input className={inputCls + " w-44"} placeholder="Exam session name (optional)" value={session}
            onChange={e => setSession(e.target.value)} />
          <Select value={gradeId} onChange={setGradeId} placeholder="All grades"
            options={(grades.data?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
          <SearchInput value={q} onChange={setQ} placeholder="Student…" className="w-44" />
          <Button size="sm" variant="outline" icon={clear.loading ? undefined : undefined} onClick={clear.reload}>Refresh</Button>
        </>}>
        {clear.loading ? <LoadingSkeleton rows={6} /> : clear.error ? <ErrorState message={clear.error} onRetry={clear.reload} /> : (
          <DataTable rows={rows} rowKey={r => r.student_id} columns={[
            { key: "student", label: "Student", render: r => (
              <div><div className="font-semibold text-lx-navy">{r.student}</div>
                <div className="text-[11px] text-slate-400">{r.admission_no} · {r.class}</div></div>) },
            { key: "outstanding", label: "Outstanding", render: r => r.outstanding > 0.01 ? <span className="font-semibold text-red-600">{INR(r.outstanding)}</span> : <span className="text-lx-positive">—</span> },
            { key: "fee_status", label: "Fee status", render: r => <StatusChip status={r.fee_status === "Clear" ? "Approved" : "Pending"} /> },
            { key: "attendance_rate", label: "Attendance", render: r => (
              <span className={r.attendance_rate == null ? "text-slate-400" : r.attendance_rate < 75 ? "font-semibold text-red-600" : "text-lx-ink"}>
                {r.attendance_rate == null ? "No register" : `${r.attendance_rate}%`}
                <span className="block text-[10.5px] text-slate-400">{r.attendance_flag}</span>
              </span>) },
            { key: "status", label: "Clearance", render: r => (
              <StatusChip status={r.status === "Clear" ? "Approved" : r.status === "Due" ? "Pending"
                : r.status === "Promise-to-pay" ? "Reviewed" : "Override"} />) },
            { key: "override_reason", label: "Note", render: r => (r.override_reason ? (
              <span className="block max-w-[220px] truncate text-[11.5px] text-slate-500" title={r.override_reason}>{r.override_reason} — {r.override_by}</span>
            ) : "—") },
            { key: "act", label: "Actions", className: "text-right", render: r => r.status !== "Clear" && (
              <Button size="sm" variant="outline" disabled={!["School Admin", "Principal"].includes(user?.role)}
                title={["School Admin", "Principal"].includes(user?.role) ? "Record a promise-to-pay or a Principal override (reason logged)" : "Principal / School Admin only"}
                onClick={() => { setOverrideFor(r); setOvStatus("promise_to_pay"); setOvReason(""); }}>Set status…</Button>) },
          ]} empty={<EmptyState title="No students match" description="Clear the filters or choose another session." />} />
        )}
      </Panel>
      <Modal open={!!overrideFor} onClose={() => setOverrideFor(null)} title={`Clearance status — ${overrideFor?.student || ""}`}
        eyebrow={`${clear.data?.session || ""} · inform-only, never blocks an exam`}
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setOverrideFor(null)}>Cancel</Button>
          <Button variant="primary" size="sm" disabled={ovReason.trim().length < 10} onClick={setOverride}>Record with reason</Button>
        </>}>
        <Field label="Status" required>
          <select className={inputCls} value={ovStatus} onChange={e => setOvStatus(e.target.value)}>
            <option value="promise_to_pay">Promise-to-pay</option>
            <option value="override">Principal override</option>
          </select>
        </Field>
        <div className="mt-3"><Field label="Reason" required hint="Minimum 10 characters — stored on the audit trail.">
          <textarea rows={2} className={inputCls} value={ovReason} onChange={e => setOvReason(e.target.value)}
            placeholder="e.g. Parents promised settlement by Friday; exam hall ticket issued" />
        </Field></div>
      </Modal>
    </div>
  );
}

/* ---------- G21 · board registration export ---------- */
export function BoardExportView() {
  const [gradeId, setGradeId] = React.useState("");
  const grades = useApi<any>("/api/academics/grades");
  const exp = useApi<any>(`/api/bnr/exam/board-export${gradeId ? `?grade_id=${gradeId}` : ""}`);
  const s = exp.data?.summary || {};
  const rows: any[] = exp.data?.rows || [];
  return (
    <div className="space-y-4">
      <Hero title="Board Registration Export" subtitle="PEN, APAAR and masked Aadhaar per student, with a completeness check (G21)" icon={Download} />
      <div className="grid grid-cols-3 gap-3.5">
        <KpiCard label="Students" value={s.students ?? "—"} icon={ClipboardCheck} />
        <KpiCard label="Registration complete" value={s.complete ?? "—"} tone="bg-emerald-50 text-lx-positive" icon={ShieldCheck} />
        <KpiCard label="Incomplete" value={s.incomplete ?? "—"} tone="bg-red-50 text-red-600" icon={FileText} />
      </div>
      <Panel title="Registration data" subtitle="Aadhaar is always masked in exports; identifiers are captured at Admit (ADM-08)"
        actions={<>
          <Select value={gradeId} onChange={setGradeId} placeholder="All grades"
            options={(grades.data?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
          <Button size="sm" variant="outline" icon={Download}
            onClick={() => { window.location.href = `/api/bnr/exam/board-export?format=csv${gradeId ? `&grade_id=${gradeId}` : ""}`; }}>Export CSV</Button>
        </>}>
        {exp.loading ? <LoadingSkeleton rows={6} /> : exp.error ? <ErrorState message={exp.error} onRetry={exp.reload} /> : (
          <DataTable rows={rows.slice(0, 100)} rowKey={r => r.id} columns={[
            { key: "student", label: "Student" },
            { key: "admission_no", label: "Adm. No." },
            { key: "class", label: "Class" },
            { key: "dob", label: "DOB" },
            { key: "pen", label: "PEN", render: r => r.pen || <span className="text-red-500">missing</span> },
            { key: "apaar", label: "APAAR", render: r => r.apaar || <span className="text-red-500">missing</span> },
            { key: "aadhaar", label: "Aadhaar (masked)", render: r => r.aadhaar || <span className="text-red-500">missing</span> },
            { key: "registration_complete", label: "Complete", render: r => <StatusChip status={r.registration_complete ? "Approved" : "Pending"} /> },
          ]} empty={<EmptyState title="No students" />} />
        )}
      </Panel>
    </div>
  );
}

/* ---------- G09 · 80C tuition-fee certificate ---------- */
export function Certificate80CView() {
  const [studentId, setStudentId] = React.useState("");
  const [fy, setFy] = React.useState("2026-27");
  const [q, setQ] = React.useState("");
  const search = useApi<any>(q ? `/api/bnr/desk/search?q=${encodeURIComponent(q)}` : null);
  const cert = useApi<any>(studentId ? `/api/bnr/certificates/80c?student_id=${studentId}&fy=${fy}` : null);
  return (
    <div className="space-y-4">
      <Hero title="Tuition Fee Certificate (Income Tax 80C)" subtitle="Tuition head only, per financial year — transport and other heads excluded by design (G09)" icon={FileText} />
      <Panel title="Choose student and financial year" subtitle="Parents ask for this every year — one click per student per FY">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Search student" required>
            <SearchInput value={q} onChange={setQ} placeholder="Name / admission no…" />
            {q && (
              <div className="mt-1 max-h-40 overflow-auto rounded-lg border border-lx-border">
                {(search.data?.results || []).filter((r: any) => r.type === "student").slice(0, 8).map((r: any) => (
                  <button key={r.id} onClick={() => { setStudentId(r.id); setQ(r.name); }}
                    className="block w-full px-3 py-1.5 text-left text-[12.5px] hover:bg-lx-selected/50">
                    <b className="text-lx-navy">{r.name}</b> <span className="text-slate-400">{r.code} · {r.klass}</span>
                  </button>
                ))}
              </div>
            )}
          </Field>
          <Field label="Financial year" required>
            <select className={inputCls} value={fy} onChange={e => setFy(e.target.value)}>
              {["2024-25", "2025-26", "2026-27", "2027-28"].map(y => <option key={y}>{y}</option>)}
            </select>
          </Field>
        </div>
        {cert.data && (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <KpiCard label="Tuition paid" value={INR(cert.data.paid)} icon={FileText} />
              <KpiCard label="Refunds" value={INR(cert.data.refunded)} tone="bg-red-50 text-red-600" />
              <KpiCard label="Net (80C eligible)" value={INR(cert.data.net)} tone="bg-emerald-50 text-lx-positive" />
              <KpiCard label="Head" value={cert.data.head} icon={ShieldCheck} />
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="primary" icon={Printer}
                onClick={() => window.open(`/api/bnr/certificates/80c?student_id=${studentId}&fy=${fy}&print=1`, "_blank")}>Print certificate</Button>
              <span className="text-[11.5px] text-slate-400">{cert.data.student?.name} · {cert.data.student?.class} · FY {cert.data.financial_year} ({cert.data.from} to {cert.data.to})</span>
            </div>
          </div>
        )}
        {cert.error && <Banner tone="danger">{cert.error}</Banner>}
      </Panel>
    </div>
  );
}
