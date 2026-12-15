"use client";
import { NLOC } from "@/lib/school/locale";
// Class Attendance — staff register. Filter by department / subject taught / role,
// mark each employee, save the live register and submit to the HR team (LOP /
// payroll view). Every mark lands in staff_attendance and reflects instantly in
// the Staff module 360° Attendance tab and in Attendance Management.
import * as React from "react";
import {
  Users, UserCog, Save, Send, FileText, Loader2, CheckCircle2, AlertTriangle, Download, Wallet, Building2,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import {
  KpiCard, Panel, Button, Select, Modal, useApi, Banner, LoadingSkeleton, ErrorState, StatusChip,
} from "../shared";
import { DocPage, DocPreview } from "../doc-preview";
import {
  TODAY, MARKS, STAFF_LABEL, MarkButtons, MarkChip, downloadCsv, ReportLetterhead, SignatureRow,
} from "./class-attendance";
import type { MarkKey } from "./class-attendance";

export function StaffRegister({ prefill }: { prefill?: any } = {}) {
  const [date, setDate] = React.useState<string>(typeof prefill?.date === "string" ? prefill.date : TODAY());
  const [dept, setDept] = React.useState<string>(prefill?.department_id ? String(prefill.department_id) : "");
  const [subj, setSubj] = React.useState<string>(prefill?.subject_id ? String(prefill.subject_id) : "");
  const [role, setRole] = React.useState<string>(prefill?.designation_id ? String(prefill.designation_id) : "");
  const ctx = useApi<any>(`/api/class-attendance/staff/context?date=${date}`, [date]);
  const qs = [date && `date=${date}`, dept && `department_id=${dept}`, subj && `subject_id=${subj}`, role && `designation_id=${role}`].filter(Boolean).join("&");
  const rosterQ = useApi<any>(`/api/class-attendance/staff/roster?${qs}`, [date, dept, subj, role]);
  const [marks, setMarks] = React.useState<Record<number, { key: string; remark: string }>>({});
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [submitOpen, setSubmitOpen] = React.useState(false);
  const [report, setReport] = React.useState<any>(null);
  const [reportOpen, setReportOpen] = React.useState(false);

  React.useEffect(() => {
    if (rosterQ.data?.rows) {
      const m: Record<number, { key: string; remark: string }> = {};
      for (const r of rosterQ.data.rows) if (r.mark?.key) m[r.id] = { key: r.mark.key, remark: r.mark.remark || "" };
      setMarks(m);
    }
  }, [rosterQ.data]);

  const rows: any[] = rosterQ.data?.rows || [];
  const k = ctx.data?.kpis || {};
  const counts = MARKS.reduce((acc, m) => { acc[m.key] = rows.filter((r) => marks[r.id]?.key === m.key).length; return acc; }, {} as Record<string, number>);
  const markedCount = Object.keys(marks).length;
  const lopRows = rows.filter((r) => (r.month?.lop_days || 0) > 0);

  const setMark = (id: number, mk: MarkKey | null, remark?: string) => {
    setMarks((prev) => {
      const next = { ...prev };
      if (mk === null) delete next[id];
      else next[id] = { key: mk, remark: remark !== undefined ? remark : (prev[id]?.remark || "") };
      return next;
    });
  };
  const markAllPresent = () => { const n: Record<number, { key: string; remark: string }> = {}; for (const r of rows) n[r.id] = { key: "present", remark: "" }; setMarks(n); };
  const records = () => rows.filter((r) => marks[r.id]).map((r) => ({ employee_id: r.id, status: STAFF_LABEL[marks[r.id].key], remark: marks[r.id].remark || undefined }));

  const saveLive = async () => {
    if (!markedCount) return;
    setBusy(true);
    try {
      const res = await api<any>("/api/class-attendance/staff/save", { method: "POST", body: JSON.stringify({ date, records: records() }) });
      setToast({ tone: "success", text: `Staff register saved (${res.counts.Present} present · ${res.counts.Absent} absent · ${res.counts["Half Day"]} half day) — reflects instantly in the Staff module.` });
      rosterQ.reload();
    } catch (e: any) { setToast({ tone: "danger", text: e.message || "Save failed" }); }
    finally { setBusy(false); }
  };

  const openReport = async () => {
    try {
      const d = await api<any>(`/api/class-attendance/staff/report?${qs}`);
      setReport(d); setReportOpen(true);
    } catch (e: any) { setToast({ tone: "danger", text: e.message || "Could not load report" }); }
  };

  const downloadCsvNow = async () => {
    try {
      const d = await api<any>(`/api/class-attendance/staff/report?${qs}`);
      const out: (string | number | null)[][] = [["Code", "Employee", "Department", "Designation", "Status", "Month rate %", "P", "A", "HD", "L", "LV", "LOP days", "Remark"]];
      for (const r of d.rows || [])
        out.push([r.employee_code, r.name, r.department || "", r.designation || "", r.status, r.month?.rate ?? "", r.month?.present ?? 0, r.month?.absent ?? 0, r.month?.half_day ?? 0, r.month?.late ?? 0, r.month?.leave ?? 0, r.month?.lop_days ?? 0, r.remark || ""]);
      downloadCsv(`staff-register-${d.date}.csv`, out);
    } catch (e: any) { setToast({ tone: "danger", text: e.message || "CSV export failed" }); }
  };

  const doSubmit = async (hrIds: number[]) => {
    setBusy(true);
    try {
      const res = await api<any>("/api/class-attendance/staff/submit", {
        method: "POST",
        body: JSON.stringify({ date, records: records(), department_id: dept || undefined, subject_id: subj || undefined, designation_id: role || undefined, submit_to: hrIds.length ? hrIds : undefined }),
      });
      setSubmitOpen(false);
      setToast({ tone: "success", text: `Staff register submitted to ${res.notified.map((h: any) => `${h.name} (${h.role})`).join(", ")} — LOP estimate included for payroll.` });
      rosterQ.reload(); ctx.reload();
      const d = await api<any>(`/api/class-attendance/staff/report?${qs}`);
      setReport(d); setReportOpen(true);
    } catch (e: any) { setToast({ tone: "danger", text: e.message || "Submit failed" }); }
    finally { setBusy(false); }
  };

  if (ctx.loading) return <LoadingSkeleton rows={6} />;
  if (ctx.error) return <ErrorState message={ctx.error} onRetry={ctx.reload} />;

  return (
    <div className="space-y-4">
      {toast && <Banner tone={toast.tone}>{toast.text}</Banner>}
      {toast && <ToastClear onDone={() => setToast(null)} />}

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Employees (active)" value={k.staff_total ?? "—"} icon={Users} />
        <KpiCard label="Marked today" value={k.staff_marked ?? 0} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" context={`${k.staff_pending ?? 0} pending`} />
        <KpiCard label="Absent today" value={k.by_status?.Absent ?? 0} icon={AlertTriangle} tone="bg-red-50 text-red-600" context={`Half day: ${k.by_status?.["Half Day"] ?? 0} · Leave: ${k.by_status?.Leave ?? 0}`} />
        <KpiCard label="Present today" value={k.by_status?.Present ?? 0} icon={UserCog} tone="bg-cyan-50 text-cyan-700" context={`Late: ${k.by_status?.Late ?? 0}`} />
      </div>

      <Panel title="Staff daily register" subtitle="Filter by department, subject taught or role — then mark each employee"
        actions={
          <label className="flex items-center gap-2 text-[12px] font-medium text-slate-500">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
              className="h-9 rounded-lg border border-lx-border bg-white px-3 text-[13px] text-lx-navy shadow-sm focus:border-lx-primary focus:outline-none" />
          </label>
        }>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <Select value={dept} onChange={(v) => setDept(v)} placeholder="All departments"
            options={(ctx.data?.departments || []).map((d: any) => ({ value: String(d.id), label: `${d.name} (${d.staff})` }))} />
          <Select value={subj} onChange={(v) => setSubj(v)} placeholder="All subjects (taught by)"
            options={(ctx.data?.subjects || []).map((s: any) => ({ value: String(s.id), label: `${s.name} (${s.teachers})` }))} />
          <Select value={role} onChange={(v) => setRole(v)} placeholder="All roles"
            options={(ctx.data?.designations || []).map((d: any) => ({ value: String(d.id), label: `${d.name} (${d.staff})` }))} />
        </div>
        <div className="mt-2 text-[12px] text-slate-500">
          Scope: <b className="text-lx-navy">{rosterQ.data?.scope_label || "All staff (school-wide)"}</b>
        </div>
      </Panel>

      {rosterQ.error && <ErrorState message={rosterQ.error} onRetry={rosterQ.reload} />}
      {rosterQ.loading && <LoadingSkeleton rows={6} />}
      {!rosterQ.loading && rosterQ.data && (
        <>
          {rows.length === 0 ? (
            <EmptyStateSearch scope={rosterQ.data?.scope_label} onReset={() => { setDept(""); setSubj(""); setRole(""); }} />
          ) : (
            <Panel title={`Register — ${rosterQ.data?.weekday || ""}, ${date}`} subtitle={`${rows.length} employees · marks feed LOP / payroll automatically`}
              actions={
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={markAllPresent}>All present</Button>
                  <Button size="sm" variant="outline" icon={Download} onClick={downloadCsvNow}>CSV</Button>
                  <Button size="sm" variant="outline" icon={FileText} onClick={openReport}>Report</Button>
                </div>
              }>
              <div className="max-h-[540px] overflow-y-auto lx-scroll">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#E5EAF3]">
                    <tr className="text-left text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                      <th className="px-2 py-2">Code</th>
                      <th className="px-2 py-2">Employee</th>
                      <th className="px-2 py-2">Department / Role</th>
                      <th className="px-2 py-2">This month</th>
                      <th className="px-2 py-2 text-right">Mark</th>
                      <th className="px-2 py-2 w-[140px]">Remark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const mk = marks[r.id]?.key || null;
                      const m = r.month || {};
                      return (
                        <tr key={r.id} className={cn("border-b border-slate-50 last:border-0", mk === "absent" && "bg-red-50/40", mk === "half_day" && "bg-slate-50/60")}>
                          <td className="px-2 py-1.5 text-[11.5px] tabular-nums text-slate-400">{r.employee_code}</td>
                          <td className="px-2 py-1.5">
                            <div className="text-[13px] font-semibold leading-tight text-lx-navy">{r.name}</div>
                            <div className="text-[10.5px] text-slate-400">{r.employment_type} · {r.role}</div>
                          </td>
                          <td className="px-2 py-1.5">
                            <div className="text-[12px] font-medium text-lx-ink">{r.department || "—"}</div>
                            <div className="text-[10.5px] text-slate-400">{r.designation || "—"}</div>
                          </td>
                          <td className="px-2 py-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={cn("text-[12px] font-bold tabular-nums", m.rate === null ? "text-slate-300" : m.rate < 85 ? "text-orange-600" : "text-emerald-600")}>{m.rate === null || m.rate === undefined ? "—" : `${m.rate}%`}</span>
                              <span className="text-[10.5px] text-slate-400">{m.days ?? 0}d</span>
                              {(m.lop_days || 0) > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-[9.5px] font-bold text-red-600" title="Loss of pay days this month">
                                  <Wallet className="h-2.5 w-2.5" />{m.lop_days} LOP
                                </span>
                              )}
                              {r.mark && !mk && <span className="text-[10px] text-slate-400">marked: {r.mark.status}</span>}
                            </div>
                          </td>
                          <td className="px-2 py-1.5 text-right"><div className="flex justify-end"><MarkButtons value={mk} onChange={(v) => setMark(r.id, v)} /></div></td>
                          <td className="px-2 py-1.5">
                            {mk && mk !== "present" ? (
                              <input value={marks[r.id]?.remark || ""} onChange={(e) => setMark(r.id, mk as MarkKey, e.target.value)} placeholder="reason / note…"
                                className="h-8 w-full rounded-lg border border-lx-border bg-white px-2 text-[11.5px] focus:border-lx-primary focus:outline-none" />
                            ) : <span className="text-[11px] text-slate-300">{mk ? "—" : "not marked"}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-lx-border bg-lx-soft/60 px-3 py-2.5">
                <span className="text-[12px] font-semibold text-lx-ink">{markedCount} / {rows.length} marked</span>
                {MARKS.map((m) => (
                  <span key={m.key} className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    {m.short}: <b className="tabular-nums">{counts[m.key]}</b>
                  </span>
                ))}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" icon={busy ? Loader2 : Save} disabled={busy || !markedCount} onClick={saveLive}>Save live register</Button>
                  <Button size="sm" icon={busy ? Loader2 : Send} disabled={busy || !markedCount} onClick={() => setSubmitOpen(true)}>Submit to HR team</Button>
                </div>
              </div>
            </Panel>
          )}

          {(ctx.data?.recent_submissions || []).length > 0 && (
            <Panel title="Recent staff register submissions" subtitle="Audit trail across departments">
              <div className="overflow-x-auto lx-scroll">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="text-left text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                      <th className="px-2 py-1.5">Date</th><th className="px-2 py-1.5">Scope</th><th className="px-2 py-1.5">Employees</th>
                      <th className="px-2 py-1.5">Submitted by</th><th className="px-2 py-1.5">At</th><th className="px-2 py-1.5"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {ctx.data.recent_submissions.map((s: any) => (
                      <tr key={s.id} className="border-b border-slate-50 last:border-0">
                        <td className="px-2 py-1.5 text-lx-ink">{s.register_date}</td>
                        <td className="px-2 py-1.5 font-semibold text-lx-navy">{s.scope_label}</td>
                        <td className="px-2 py-1.5 tabular-nums text-lx-ink">{s.employees}</td>
                        <td className="px-2 py-1.5 text-lx-ink">{s.submitted_by_name}</td>
                        <td className="px-2 py-1.5 text-slate-500">{String(s.submitted_at || "").slice(0, 16).replace("T", " ")}</td>
                        <td className="px-2 py-1.5 text-right">
                          <button className="text-[11.5px] font-semibold text-lx-primary hover:underline" onClick={() => { setDate(s.register_date); }}>open</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}

      {/* HR submit modal */}
      <HrSubmitModal open={submitOpen} onClose={() => setSubmitOpen(false)} hrUsers={ctx.data?.hr_users || []}
        scopeLabel={rosterQ.data?.scope_label || "All staff"} date={date} counts={counts} marked={markedCount} total={rows.length}
        lop={lopRows.length} busy={busy} onConfirm={doSubmit} />

      <DocPreview open={reportOpen} onClose={() => setReportOpen(false)}
        title={`Staff Attendance Register — ${report?.scope_label} · ${report?.date}`}
        meta={[`${report?.weekday || ""} ${report?.date || ""}`, report?.submission ? `Submitted by ${report.submission.submitted_by_name}` : "Not submitted", `${report?.counts?.Present ?? 0} present · ${report?.counts?.Absent ?? 0} absent`]}
        pages={report ? buildStaffReportPages(report) : []}
        footerNote="Print / Save as PDF prints ONLY this staff register — no menus, no app chrome." />
    </div>
  );
}

function EmptyStateSearch({ scope, onReset }: { scope?: string; onReset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-lx-border bg-lx-soft/50 px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-lx-primary shadow-sm"><Building2 className="h-5 w-5" /></div>
      <div className="text-[14px] font-semibold text-lx-navy">No employees match this filter</div>
      <div className="max-w-md text-[12.5px] text-lx-ink">{scope} has no active employees. Try a different department, subject or role.</div>
      <Button size="sm" variant="outline" onClick={onReset}>Clear filters</Button>
    </div>
  );
}

function ToastClear({ onDone }: { onDone: () => void }) {
  React.useEffect(() => { const t = setTimeout(onDone, 9000); return () => clearTimeout(t); }, [onDone]);
  return null;
}

function HrSubmitModal({ open, onClose, hrUsers, scopeLabel, date, counts, marked, total, lop, busy, onConfirm }:
  { open: boolean; onClose: () => void; hrUsers: any[]; scopeLabel: string; date: string; counts: Record<string, number>; marked: number; total: number; lop: number; busy: boolean; onConfirm: (ids: number[]) => void }) {
  const [sel, setSel] = React.useState<number[]>([]);
  React.useEffect(() => { if (open) setSel(hrUsers.map((h) => h.id)); }, [open, hrUsers]);
  return (
    <Modal open={open} onClose={onClose} title="Submit staff register to HR" eyebrow={`${scopeLabel} · ${date}`}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11.5px] text-slate-500">{marked} of {total} marked{lop ? ` · ${lop} employee(s) carry LOP` : ""}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button size="sm" icon={busy ? Loader2 : Send} disabled={busy} onClick={() => onConfirm(sel)}>Submit register</Button>
          </div>
        </div>
      }>
      <div className="space-y-3">
        <div className="rounded-xl border border-lx-border bg-lx-soft/50 px-3.5 py-3 text-[12.5px] leading-relaxed text-lx-ink">
          On submit: every mark is written to each employee's attendance record (visible in their Staff 360° profile immediately),
          and the HR team receives the register with counts and the <b>loss-of-pay estimate</b> used for payslip processing.
        </div>
        <div className="flex flex-wrap gap-1.5">
          {MARKS.map((m) => (
            <span key={m.key} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-600">{m.label}: <b className="tabular-nums">{counts[m.key]}</b></span>
          ))}
        </div>
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Send to (HR team)</div>
          {hrUsers.length ? hrUsers.map((h) => {
            const on = sel.includes(h.id);
            return (
              <button key={h.id} onClick={() => setSel((s) => (on ? s.filter((x) => x !== h.id) : [...s, h.id]))}
                className={cn("flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all", on ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white")}>
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-md border", on ? "border-lx-primary bg-lx-primary text-white" : "border-slate-300")}>
                  {on && <CheckCircle2 className="h-3.5 w-3.5" />}
                </span>
                <span className="text-[13px] font-semibold text-lx-navy">{h.name}</span>
                <StatusChip status={h.role} />
              </button>
            );
          }) : <div className="rounded-xl border border-dashed border-lx-border px-3 py-3 text-center text-[12px] text-slate-400">No HR Manager / School Admin users — the register will still be recorded.</div>}
        </div>
      </div>
    </Modal>
  );
}

/* ---------- printable A4 staff report ---------- */
function buildStaffReportPages(d: any) {
  const c = d.counts || {};
  return [
    <DocPage key="staff">
      <ReportLetterhead school={d.school} right={<><div className="font-bold text-[#172B55]">STAFF ATTENDANCE REGISTER</div><div>{d.weekday}, {d.date}</div><div>{d.scope_label}</div></>} />
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[11.5px] text-slate-700">
        {[["Register date", `${d.weekday}, ${d.date}`], ["Scope", d.scope_label],
        ["Submitted by", d.submission?.submitted_by_name || "—"], ["Submitted at", d.submission?.submitted_at ? String(d.submission.submitted_at).slice(0, 16).replace("T", " ") : "—"],
        ["Employees in scope", String(d.rows?.length || 0)], ["Notified", (d.submission?.notified || []).map((n: any) => `${n.name} (${n.role})`).join(", ") || "—"]].map(([l, v]) => (
          <div key={l} className="flex gap-2"><span className="w-32 shrink-0 font-semibold text-slate-500">{l}</span><span className="font-medium text-[#172B55]">{v}</span></div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2.5 lg:grid-cols-6">
        {[["Present", c.Present, "text-emerald-700 bg-emerald-50"], ["Absent", c.Absent, "text-red-700 bg-red-50"], ["Half day", c["Half Day"], "text-slate-700 bg-slate-100"],
        ["Late", c.Late, "text-amber-700 bg-amber-50"], ["Leave", c.Leave, "text-violet-700 bg-violet-50"], ["Not marked", c.not_marked, "text-slate-500 bg-slate-50"]].map(([l, v, cls]) => (
          <div key={l as string} className={cn("rounded-lg border border-slate-200 px-2.5 py-2 text-center", cls as string)}>
            <div className="text-[9.5px] font-bold uppercase tracking-wide opacity-70">{l}</div>
            <div className="text-[18px] font-black tabular-nums">{v as number}</div>
          </div>
        ))}
      </div>

      {(d.by_department || []).length > 1 && (
        <div className="mt-4">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">By department</div>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#F1F4F9] text-[9.5px] uppercase tracking-wide text-slate-600">
                <th className="border border-slate-200 px-2 py-1 text-left">Department</th>
                <th className="border border-slate-200 px-2 py-1 text-right">Employees</th>
                <th className="border border-slate-200 px-2 py-1 text-right">Present</th>
                <th className="border border-slate-200 px-2 py-1 text-right">Absent</th>
                <th className="border border-slate-200 px-2 py-1 text-right">Half day</th>
                <th className="border border-slate-200 px-2 py-1 text-right">Leave</th>
                <th className="border border-slate-200 px-2 py-1 text-right">Not marked</th>
              </tr>
            </thead>
            <tbody>
              {d.by_department.map((x: any) => (
                <tr key={x.name}>
                  <td className="border border-slate-200 px-2 py-1 font-semibold text-[#172B55]">{x.name}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">{x.total}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-emerald-700">{x.Present}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-red-600">{x.Absent}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">{x["Half Day"]}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums">{x.Leave}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right tabular-nums text-slate-400">{x.not_marked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4">
        <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Employee register</div>
        <table className="w-full border-collapse text-[10.5px]">
          <thead>
            <tr className="bg-[#F1F4F9] text-[9px] uppercase tracking-wide text-slate-600">
              <th className="border border-slate-200 px-1.5 py-1 text-left">Code</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Employee</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Department</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Status</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">Month %</th>
              <th className="border border-slate-200 px-1.5 py-1 text-right">LOP</th>
              <th className="border border-slate-200 px-1.5 py-1 text-left">Remark</th>
            </tr>
          </thead>
          <tbody>
            {d.rows.map((r: any) => (
              <tr key={r.id}>
                <td className="border border-slate-200 px-1.5 py-1 text-slate-500">{r.employee_code}</td>
                <td className="border border-slate-200 px-1.5 py-1 font-semibold text-[#172B55]">{r.name}</td>
                <td className="border border-slate-200 px-1.5 py-1 text-slate-600">{r.department || "—"}</td>
                <td className="border border-slate-200 px-1.5 py-1"><MarkChip k={r.status_key || "not_marked"} label={r.status_key === "half_day" ? "Half Day" : undefined} /></td>
                <td className={cn("border border-slate-200 px-1.5 py-1 text-right font-bold tabular-nums", r.month?.rate < 85 ? "text-orange-600" : "text-[#172B55]")}>{r.month?.rate ?? "—"}</td>
                <td className="border border-slate-200 px-1.5 py-1 text-right tabular-nums text-red-600">{r.month?.lop_days || 0}</td>
                <td className="border border-slate-200 px-1.5 py-1 text-slate-600">{r.remark || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {(d.lop_watchlist || []).length > 0 && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50/60 p-2.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-red-700">LOP watchlist (this month)</div>
          <div className="mt-1 text-[10.5px] leading-relaxed text-red-800">
            {d.lop_watchlist.map((x: any) => `${x.name} (${x.employee_code}) — ${x.lop_days} day(s)`).join(" · ")}
          </div>
        </div>
      )}
      <div className="mt-3 rounded-lg bg-[#F8FAFE] p-2.5 text-[10.5px] leading-relaxed text-slate-600">{d.payroll_note}</div>
      <SignatureRow left="Register Marker" mid="HR Manager" right="Principal" />
      <div className="mt-4 text-center text-[9px] text-slate-400">Computer-generated staff register · {d.school?.school_name} · generated {new Date().toLocaleString(NLOC())}</div>
    </DocPage>,
  ];
}
