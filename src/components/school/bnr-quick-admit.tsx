"use client";
// B10 (BNR v3 P2) — Quick Admit: a short walk-in form (name, DOB, grade,
// guardian phone, optional fee structure) creating the canonical student with
// status "Profile incomplete" plus a checklist to finish the 7 steps later.
// The Duplicate Guard and the Seat Matrix both apply (BT1).
import * as React from "react";
import { Zap, CheckCircle2, Circle, AlertTriangle } from "lucide-react";
import { api, INR } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Modal, Field, Button, Select, Banner, inputCls, useApi } from "./shared";

const phoneOk = (p: string) => /^[6-9]\d{9}$/.test(p.replace(/\D/g, "").slice(-10));

export function QuickAdmitModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useApp(s => s.navigate);
  const facetsQ = useApi<any>("/api/students/facets");
  const [f, setF] = React.useState({ student_name: "", family_name: "", dob: "", grade_id: "", guardian_phone: "", apply_structure: true });
  const [dupes, setDupes] = React.useState<any[] | null>(null);
  const [reason, setReason] = React.useState("");
  const [done, setDone] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setF({ student_name: "", family_name: "", dob: "", grade_id: "", guardian_phone: "", apply_structure: true }); setDupes(null); setDone(null); setErr(""); setReason(""); } }, [open]);
  const valid = f.student_name.trim() && f.grade_id && phoneOk(f.guardian_phone);
  const grades: any[] = facetsQ.data?.grades || [];

  const submit = async (force = false) => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/api/bnr/students/quick-admit", {
        method: "POST",
        body: JSON.stringify({
          ...f, grade_id: Number(f.grade_id),
          ...(force ? { force: true, duplicate_reason: reason.trim() } : {}),
        }),
      });
      if (r && r.created === false && Array.isArray(r.duplicates)) { setDupes(r.duplicates); setBusy(false); return; }
      setDone(r); setDupes(null);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  const goProfile = () => {
    onClose();
    navigate("students", "profile", { id: done.student.id }, done.student.first_name);
  };

  return (
    <Modal open={open} onClose={onClose} title="Quick Admit — walk-in" eyebrow="B10 · short form, finish the 7 steps later"
      footer={done ? (
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-[12px] text-slate-400">Profile incomplete — fees are already collectable at the desk.</span>
          <Button variant="primary" onClick={goProfile}>Open profile</Button>
        </div>
      ) : (<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Zap} disabled={busy || !valid} onClick={() => submit(false)}>{busy ? "Checking…" : "Quick Admit"}</Button>
      </>)}>
      {err && <Banner tone="danger">{err}</Banner>}
      {done ? (
        <div className="space-y-3">
          <Banner tone="success" title={`${done.student.admission_no} — ${done.student.first_name} ${done.student.last_name || ""}`}>
            {done.grade} · Section {done.section} · profile status <b>Profile incomplete</b>
            {done.structure_applied ? ` · ${done.structure_applied} fee line(s) applied` : " · no fee structure applied yet"}.
          </Banner>
          <div className="rounded-xl border border-lx-border bg-lx-soft/40 p-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Finish the 7 steps (checklist)</p>
            <ul className="mt-1.5 space-y-1">
              {done.checklist.map((c: any, i: number) => (
                <li key={i} className="flex items-start gap-2 text-[12px] text-lx-ink">
                  {c.done ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" />}
                  <span><b className="text-lx-navy">{c.step}</b> — {c.note}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : dupes ? (
        <div className="space-y-3">
          <Banner tone="warn" title="Possible duplicates found (Duplicate Guard)">
            {dupes.length} match(es) on phone / name / grade. Link to an existing student from their profile, or create a
            new record with a reason.
          </Banner>
          <div className="space-y-1.5">
            {dupes.map((d: any, i: number) => (
              <div key={i} className="rounded-xl border border-lx-border bg-white px-3 py-2 text-[12px]">
                <b className="text-lx-navy">{d.name}</b> · {d.admission_no || d.enquiry_no || d.application_no || ""} · score {Math.round((d.score || 0) * 100)}%
              </div>
            ))}
          </div>
          <Field label="Reason for creating a new record despite the matches" required>
            <input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. confirmed a different child on the phone" />
          </Field>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setDupes(null)}>Back</Button>
            <Button variant="primary" disabled={busy || reason.trim().length < 5} onClick={() => submit(true)}>Create new (reason logged)</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Student name" required>
            <input className={inputCls} value={f.student_name} onChange={e => setF(p => ({ ...p, student_name: e.target.value }))} placeholder="e.g. Aarav Mehta" />
          </Field>
          <Field label="Family name">
            <input className={inputCls} value={f.family_name} onChange={e => setF(p => ({ ...p, family_name: e.target.value }))} placeholder="e.g. Mehta" />
          </Field>
          <Field label="Date of birth">
            <input type="date" className={inputCls} value={f.dob} onChange={e => setF(p => ({ ...p, dob: e.target.value }))} />
          </Field>
          <Field label="Grade" required>
            <Select value={f.grade_id} onChange={v => setF(p => ({ ...p, grade_id: v }))} className="w-full" placeholder="Select grade…"
              options={grades.map(g => ({ value: String(g.id), label: g.name }))} />
          </Field>
          <Field label="Guardian phone" required hint="10 digits starting 6–9">
            <input className={inputCls} value={f.guardian_phone} onChange={e => setF(p => ({ ...p, guardian_phone: e.target.value }))} placeholder="e.g. 98765 43210" />
          </Field>
          <Field label="Apply fee structure">
            <label className="flex h-9 items-center gap-2 text-[12.5px] text-lx-ink">
              <input type="checkbox" checked={f.apply_structure} onChange={e => setF(p => ({ ...p, apply_structure: e.target.checked }))} className="h-4 w-4 accent-[#3048B8]" />
              Assign the grade&apos;s fee structure now (fees collectable immediately)
            </label>
          </Field>
          <p className="sm:col-span-2 text-[11.5px] text-slate-400">
            <AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-amber-500" />
            The Duplicate Guard and Seat Matrix run on every Quick Admit. The student is created as
            “Profile incomplete” with a checklist — the 7-step wizard can be finished later from the profile.
          </p>
        </div>
      )}
    </Modal>
  );
}
