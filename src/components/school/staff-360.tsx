"use client";
import { NLOC } from "@/lib/school/locale";
// Staff 360 extensions — Payroll & Payslips (detailed, printable), Timetable &
// Workload, Promotions & Role history (with the Promote dialog), and the staff
// Attendance register for the employee profile.
import * as React from "react";
import {
  Banknote, Printer, ArrowUpCircle, CalendarCheck, Briefcase, Wallet, TrendingUp, ShieldCheck,
} from "lucide-react";
import { Panel, Button, StatusChip, DataTable, EmptyState, useApi, KpiCard, Select, Modal, Field, inputCls, Banner } from "./shared";
import { api, INR } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { DocPage, DocPreview, DocKV, amountInWords } from "./doc-preview";
import { WeeklyTimetableGrid } from "./students/student-reports";

type Any = Record<string, any>;

/* ---------- Detailed payslip (modal preview + print) ---------- */
export function PayslipDoc({ slip, onClose, user }: { slip: Any; onClose: () => void; user: Any }) {
  const c = slip.components || {};
  const att = c.attendance || {};
  const earnings = c.earnings || [];
  const deductions = c.deductions || [];
  const reimbs = c.reimbursements || [];
  return (
    <DocPreview open onClose={onClose} title={`Payslip — ${slip.period}`}
      meta={[user.name, slip.period, `Net ${INR(slip.net)}`]}
      footerNote="Computer-generated payslip · Silver Oak High School · LearnX"
      pages={[
        <DocPage key="payslip">
          <div className="flex items-start justify-between border-b-2 border-[#1D2C83] pb-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#3048B8]">Silver Oak High School</div>
              <div className="mt-1 text-[22px] font-black text-[#172B55]">Payslip — {slip.period}</div>
              <div className="mt-0.5 text-[11.5px] text-slate-500">Salary for the month of {slip.period}{att.register_days ? ` · register ${att.register_days} day(s)` : ""}</div>
            </div>
            <div className="text-right text-[11px] text-slate-600">
              <div className="font-bold text-[#172B55]">{user.name}</div>
              <div>{user.employee_id}</div>
              <div>{user.designation || user.role}{user.department ? ` · ${user.department}` : ""}</div>
              <div>PAN: {c.pan || user.pan || "—"}</div>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
            <b className="text-[#172B55]">Attendance basis:</b>{" "}
            Present {att.Present ?? "—"} · Approved leave {att.Leave ?? "—"} · Half-day {att["Half Day"] ?? "—"} · Absent {att.Absent ?? "—"} · Late {att.Late ?? "—"}
            {" — "}<b className="text-[#172B55]">paid {att.paid_days ?? slip.days_paid} of {att.register_days ?? "—"} day(s)</b>
            {(att.lop_days || 0) > 0 ? ` · loss of pay ${att.lop_days} day(s) @ ${INR(c.per_day || 0)}/day` : " · no loss of pay"}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-6">
            <div>
              <div className="mb-1.5 rounded-md bg-[#EDF3FF] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#3048B8]">Earnings</div>
              {earnings.map((e: Any) => <DocKV key={e.code} k={e.label} v={INR(e.amount)} />)}
              <div className="mt-1 border-t-2 border-[#1D2C83] pt-1"><DocKV k="Gross earnings" v={<b>{INR(slip.gross)}</b>} /></div>
            </div>
            <div>
              <div className="mb-1.5 rounded-md bg-[#FDEEEE] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#B23A48]">Deductions</div>
              {deductions.length ? deductions.map((d: Any) => <DocKV key={d.code + d.label} k={d.label} v={INR(d.amount)} />)
                : <div className="py-2 text-[11px] text-slate-400">No deductions</div>}
              <div className="mt-1 border-t-2 border-[#B23A48] pt-1"><DocKV k="Total deductions" v={<b>{INR(slip.deductions)}</b>} /></div>
            </div>
          </div>

          {reimbs.length ? (
            <div className="mt-4">
              <div className="mb-1.5 rounded-md bg-[#E9F8F0] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#149a4e]">Reimbursements (school expenses repaid)</div>
              {reimbs.map((r: Any, i: number) => <DocKV key={i} k={`${r.category} — ${r.description}`} v={INR(r.amount)} />)}
              <div className="mt-1 border-t-2 border-[#149a4e] pt-1"><DocKV k="Total reimbursements" v={<b>{INR(c.reimbursement_total || 0)}</b>} /></div>
            </div>
          ) : null}

          <div className="mt-5 flex items-center justify-between rounded-xl bg-[#1D2C83] px-5 py-4 text-white">
            <div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-white/70">Net pay for {slip.period}</div>
              <div className="text-[24px] font-black">{INR(slip.net)}</div>
              <div className="text-[10px] text-white/60">{amountInWords(slip.net)}</div>
            </div>
            <div className="text-right text-[10.5px] text-white/70">
              <div>Bank: {c.bank_name || user.bank_name || "—"}</div>
              <div>A/C: {c.bank_account || user.bank_account || "—"}</div>
              <div>Employer PF (info): {INR(c.employer_pf || 0)}</div>
              <div>CTC band: {c.band || "—"}</div>
            </div>
          </div>
          <div className="mt-3 flex justify-between text-[10px] text-slate-400">
            <span>Generated by LearnX · {new Date().toLocaleString(NLOC())}</span>
            <span>Run #{slip.run_id} · {slip.run_status}{c.flags?.length ? ` · ${c.flags.length} flag(s)` : ""}</span>
          </div>
        </DocPage>,
      ]} />
  );
}

export function StaffPayrollTab({ id, user }: { id: number; user: Any }) {
  const { data, loading, error, reload } = useApi<Any>(`/api/staff/employees/${id}/360`);
  const [openSlip, setOpenSlip] = React.useState<Any | null>(null);
  if (loading && !data) return <div className="py-6 text-center text-[12.5px] text-slate-400">Loading payroll history…</div>;
  if (error) return <EmptyState icon={Wallet} title="Could not load payroll" description={error} />;
  if (!data?.payroll_visible) return <EmptyState icon={Wallet} title="Payroll restricted" description="Compensation details require elevated permission (Admin / Principal / Accounts / HR) or the employee's own login." />;
  const payroll = data.payroll || [];
  const ytd = payroll.reduce((a: number, p: Any) => a + p.net, 0);
  return (
    <>
      <div className="grid gap-3.5 sm:grid-cols-3">
        <KpiCard label="Payslips on record" value={payroll.length} icon={Banknote} />
        <KpiCard label="Total net paid" value={INR(ytd)} icon={TrendingUp} tone="bg-emerald-50 text-lx-positive" context="Across all runs on file" />
        <KpiCard label="Latest period" value={payroll[0]?.period || "—"} icon={CalendarCheck} tone="bg-violet-50 text-lx-ai"
          context={payroll[0] ? `Net ${INR(payroll[0].net)} · ${payroll[0].days_paid} paid day(s)${payroll[0].lop_days ? ` · ${payroll[0].lop_days} LOP` : ""}` : undefined} />
      </div>
      <div className="mt-3">
        <DataTable rows={payroll} onRowClick={r => setOpenSlip(r)} columns={[
          { key: "period", label: "Period", render: r => <span className="font-semibold text-lx-navy">{r.period}</span> },
          { key: "run_status", label: "Run", render: r => <StatusChip status={r.run_status} /> },
          { key: "days_paid", label: "Days Paid" },
          { key: "lop_days", label: "LOP", render: r => r.lop_days ? <span className="font-semibold text-red-600">{r.lop_days}</span> : <span className="text-slate-300">0</span> },
          { key: "gross", label: "Gross", render: r => INR(r.gross) },
          { key: "deductions", label: "Deductions", render: r => INR(r.deductions) },
          { key: "net", label: "Net Pay", render: r => <b className="text-lx-navy">{INR(r.net)}</b> },
          { key: "act", label: "", className: "text-right", render: r => <Button size="sm" variant="ghost" icon={Printer} onClick={e => { e.stopPropagation(); setOpenSlip(r); }}>Payslip</Button> },
        ]} empty={<EmptyState icon={Banknote} title="No payslips yet" description="Payslips appear when a payroll run includes this employee." />} />
      </div>
      {(data.reimbursements || []).length > 0 && (
        <Panel title="Reimbursements" subtitle="Approved school-expense claims repaid with salary" className="mt-3">
          <DataTable rows={data.reimbursements} columns={[
            { key: "period", label: "Period" }, { key: "category", label: "Category" },
            { key: "description", label: "Description" },
            { key: "amount", label: "Amount", render: r => INR(r.amount) },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          ]} />
        </Panel>
      )}
      {openSlip && <PayslipDoc slip={openSlip} user={user} onClose={() => setOpenSlip(null)} />}
    </>
  );
}

export function StaffTimetableTab({ id }: { id: number }) {
  const { data, loading, error } = useApi<Any>(`/api/staff/employees/${id}/360`);
  if (loading && !data) return <div className="py-6 text-center text-[12.5px] text-slate-400">Loading timetable…</div>;
  if (error) return <EmptyState icon={CalendarCheck} title="Could not load timetable" description={error} />;
  const w = data?.workload || {};
  const tt = data?.timetable;
  return (
    <>
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Periods / week" value={w.periods_per_week ?? 0} icon={CalendarCheck} tone="bg-violet-50 text-lx-ai" context={w.load_label} />
        <KpiCard label="Teaching days" value={w.teaching_days ?? 0} icon={CalendarCheck} tone="bg-blue-50 text-lx-primary" />
        <KpiCard label="Classes" value={w.classes_count ?? 0} icon={Briefcase} tone="bg-cyan-50 text-cyan-700" context={(w.classes || []).slice(0, 3).join(" · ")} />
        <KpiCard label="Substitutions (30d)" value={w.substitutions_last_30d ?? 0} icon={ShieldCheck} tone="bg-amber-50 text-lx-attention" context="Cover taken for absent colleagues" />
      </div>
      <Panel title="Weekly teaching timetable" subtitle="From the published section timetables" className="mt-3">
        <WeeklyTimetableGrid timetable={tt} />
        {w.subjects?.length ? <div className="mt-2 text-[11.5px] text-slate-500">Subjects taught: <b className="text-lx-navy">{w.subjects.join(" · ")}</b></div> : null}
      </Panel>
    </>
  );
}

export function StaffPromotionsTab({ id, onPromoted }: { id: number; onPromoted: () => void }) {
  const { data, loading, error, reload } = useApi<Any>(`/api/staff/employees/${id}/360`);
  const { data: desigs } = useApi<Any>("/api/staff/designations");
  const [open, setOpen] = React.useState(false);
  if (loading && !data) return <div className="py-6 text-center text-[12.5px] text-slate-400">Loading history…</div>;
  if (error) return <EmptyState icon={ArrowUpCircle} title="Could not load history" description={error} />;
  const promos = data?.promotions || [];
  const ctc = data?.ctc_history || [];
  return (
    <>
      <Panel title="Promotion & Role History" subtitle="Every role and designation change — audited"
        actions={<Button size="sm" variant="primary" icon={ArrowUpCircle} onClick={() => setOpen(true)}>Promote / Change Role</Button>}>
        {promos.length ? (
          <div className="space-y-2">
            {promos.map((p: Any) => (
              <div key={p.id} className="rounded-xl border border-lx-border bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-lx-navy">{p.from_role}{p.from_role !== p.to_role ? ` → ${p.to_role}` : ""}</span>
                  <span className="flex items-center gap-2 text-[11px] text-slate-400">effective {p.effective_date} · by {p.created_by}</span>
                </div>
                {p.from_designation && p.to_designation && p.from_designation !== p.to_designation && (
                  <div className="mt-0.5 text-[12px] text-lx-ink">Designation: {p.from_designation} → <b className="text-lx-navy">{p.to_designation}</b></div>
                )}
                {p.note && <div className="mt-1 text-[12px] leading-relaxed text-slate-500">{p.note}</div>}
              </div>
            ))}
          </div>
        ) : <EmptyState icon={ArrowUpCircle} title="No promotions on record" description="When this employee is promoted or their role changes, the full history appears here." />}
      </Panel>
      {ctc.length > 0 && (
        <Panel title="Compensation History" subtitle="CTC assignments over time" className="mt-3">
          <DataTable rows={ctc} columns={[
            { key: "effective_from", label: "Effective from" },
            { key: "template", label: "Template", render: r => r.template || "—" },
            { key: "grade_band", label: "Band", render: r => r.grade_band || "—" },
            { key: "annual_ctc", label: "Annual CTC", render: r => INR(r.annual_ctc) },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
          ]} />
        </Panel>
      )}
      <PromoteDialog open={open} onClose={() => setOpen(false)} id={id} current={data?.user || {}} designations={(desigs?.designations || [])} onDone={() => { reload(); onPromoted(); }} />
    </>
  );
}

export function PromoteDialog({ open, onClose, id, current, designations, onDone }: { open: boolean; onClose: () => void; id: number; current: Any; designations: Any[]; onDone: () => void }) {
  const [form, setForm] = React.useState<Any>({ to_role: "", to_designation_id: "", effective_date: "", note: "" });
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setForm({ to_role: "", to_designation_id: "", effective_date: new Date().toISOString().slice(0, 10), note: "" }); setErr(""); } }, [open]);
  const ROLES = ["Teacher", "HOD", "School Admin", "Principal", "Registrar", "Accounts", "HR Manager", "Transport Manager"];
  const save = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<any>(`/api/staff/employees/${id}/promote`, { method: "POST", body: JSON.stringify(form) });
      toast({ title: "Role updated", description: `${current.name} → ${r.to_role}${r.designation && r.designation !== "—" ? ` · ${r.designation}` : ""}. Employee notified.` });
      onDone(); onClose();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="HR action" title={`Promote / change role — ${current.name || ""}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" icon={ArrowUpCircle} onClick={save} disabled={busy}>Confirm promotion</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <p className="mt-1 text-[12.5px] leading-relaxed text-lx-ink">
        Current role <b className="text-lx-navy">{current.role || "—"}</b>{current.designation ? ` · ${current.designation}` : ""}.
        The change is recorded in the promotion history, audited, and the employee is notified in-app.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="New role privilege" hint="Leave blank to keep the current role">
          <select className={inputCls} value={form.to_role} onChange={e => setForm({ ...form, to_role: e.target.value })}>
            <option value="">— keep current ({current.role || "—"}) —</option>
            {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="New designation" hint="Org-structure title (optional)">
          <select className={inputCls} value={form.to_designation_id} onChange={e => setForm({ ...form, to_designation_id: e.target.value })}>
            <option value="">— keep current —</option>
            {designations.map((d: Any) => <option key={d.id} value={d.id}>{d.name} ({d.department})</option>)}
          </select>
        </Field>
        <Field label="Effective date" required>
          <input type="date" className={inputCls} value={form.effective_date} onChange={e => setForm({ ...form, effective_date: e.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Promotion note" required hint="Recorded permanently on the employee's history">
            <textarea className="h-[70px] w-full rounded-lg border border-lx-border bg-white px-3 py-2 text-[12.5px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none"
              placeholder="e.g. Promoted to Head of Department for exemplary board results and mentoring." value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Staff attendance tab: month matrix + summary ---------- */
const MONTHS = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
export function StaffAttendanceTab({ id }: { id: number }) {
  const [month, setMonth] = React.useState(new Date().toISOString().slice(0, 7));
  const { data, loading, error } = useApi<Any>(`/api/staff/employees/${id}/360?month=${month}`, [month]);
  if (loading && !data) return <div className="py-6 text-center text-[12.5px] text-slate-400">Loading attendance…</div>;
  if (error) return <EmptyState icon={CalendarCheck} title="Could not load attendance" description={error} />;
  const att = data?.attendance || {};
  const s = att.summary;
  const monthsAvailable = (att.months || []).map((m: Any) => m.month);
  const options = [...new Set([...MONTHS.filter(m => monthsAvailable.includes(m)), month])].sort().reverse();
  return (
    <Panel title="Staff Attendance" subtitle={`Daily register — ${month}`}
      actions={<Select value={month} onChange={setMonth} options={options.map(m => ({ value: m, label: m }))} />}>
      {s ? (
        <>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {[["Rate", `${s.rate}%`, "text-lx-positive"], ["Present", s.Present, "text-lx-navy"], ["Leave", s.Leave, "text-amber-600"], ["Half Day", s["Half Day"], "text-slate-600"], ["Absent", s.Absent, "text-red-600"], ["Late", s.Late, "text-blue-600"]].map(([l, v, c]) => (
              <div key={l as string} className="rounded-xl border border-lx-border bg-white px-3 py-2.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{l}</div>
                <div className={`text-[16px] font-bold ${c as string}`}>{v as string}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-[11px]">
              <thead>
                <tr className="bg-lx-soft text-left text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="border border-lx-border px-2 py-1.5">Date</th>
                  <th className="border border-lx-border px-2 py-1.5">Status</th>
                  <th className="border border-lx-border px-2 py-1.5">Remark</th>
                  <th className="border border-lx-border px-2 py-1.5">Source</th>
                </tr>
              </thead>
              <tbody>
                {[...(att.days || [])].reverse().map((d: Any) => (
                  <tr key={d.date} className="odd:bg-slate-50/40">
                    <td className="border border-lx-border px-2 py-1.5 font-medium text-lx-navy">{d.date}</td>
                    <td className="border border-lx-border px-2 py-1.5">
                      <StatusChip status={d.status === "Present" ? "Present" : d.status === "Leave" ? "On Leave" : d.status} />
                    </td>
                    <td className="border border-lx-border px-2 py-1.5 text-lx-ink">{d.remark || "—"}</td>
                    <td className="border border-lx-border px-2 py-1.5 text-slate-400">{d.source}</td>
                  </tr>
                ))}
                {!(att.days || []).length && <tr><td colSpan={4} className="border border-lx-border px-2 py-6 text-center text-slate-400">No register for {month}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      ) : <EmptyState icon={CalendarCheck} title={`No attendance marked for ${month}`} description="The daily staff register feeds payroll loss-of-pay computation." />}
    </Panel>
  );
}
