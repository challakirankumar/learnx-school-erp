"use client";
import { DLOC } from "@/lib/school/locale";
// Admission Settings — PDF handoff screens 9-11: working year control, Manage years,
// session banner, six KPI cards, three-column grade cards with intake toggles,
// Add Grade modal and Seat Quota modal. Vacancies derive from confirmed enrolments.
import * as React from "react";
import {
  SlidersHorizontal, Plus, Trash2, X, CheckCircle2, AlertTriangle, Settings2, CalendarRange, Users, GraduationCap,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import {
  Hero, KpiCard, Panel, Button, Modal, Field, inputCls, Banner, StatusChip, EmptyState,
  InlineLoader, ErrorState, useApi, LoadingSkeleton,
} from "../shared";

export function AdmissionsSettingsView() {
  const [yearId, setYearId] = React.useState<number | null>(null);
  const capQ = useApi<any>(yearId ? `/api/admissions/capacity?year_id=${yearId}` : "/api/admissions/capacity", [yearId]);
  const [addOpen, setAddOpen] = React.useState(false);
  const [yearsOpen, setYearsOpen] = React.useState(false);
  const [quotaGrade, setQuotaGrade] = React.useState<any>(null);
  const [trashGrade, setTrashGrade] = React.useState<any>(null);
  const [notice, setNotice] = React.useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);

  if (capQ.loading) return <LoadingSkeleton rows={6} />;
  if (capQ.error) return <ErrorState message={capQ.error} onRetry={capQ.reload} />;
  const d = capQ.data;
  const k = d?.kpis || {};
  const grades: any[] = d?.grades || [];
  const year = d?.year || {};
  const years: any[] = d?.years || [];
  const fmtD = (s: string) => s ? new Date(s).toLocaleDateString(DLOC(), { day: "numeric", month: "short", year: "numeric" }) : "—";

  const toggleIntake = async (g: any) => {
    setNotice(null);
    try {
      const r = await api<any>(`/api/admissions/grades/${g.id}/intake`, { method: "PATCH", body: JSON.stringify({ open: !g.intake_open }) });
      setNotice({ tone: "success", text: r.message });
      capQ.reload();
    } catch (e: any) { setNotice({ tone: "danger", text: e.message }); }
  };
  const doTrash = async () => {
    try {
      const r = await api<any>(`/api/admissions/grades/${trashGrade.id}`, { method: "DELETE" });
      setNotice({ tone: "success", text: `${r.deleted} removed — no records referenced it.` });
      setTrashGrade(null);
      capQ.reload();
    } catch (e: any) { /* modal shows the block reason */ }
  };

  return (
    <div className="space-y-4">
      <Hero title="Admission settings" subtitle="Choose the working academic year, set seats per grade, and open or close applications — vacancies are derived from confirmed enrolments." icon={SlidersHorizontal} />

      {/* Top-right controls: year dropdown · Manage years · Add grade */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[12px] font-semibold text-slate-500">Working year</span>
          <select value={year?.id || ""} onChange={e => setYearId(Number(e.target.value))}
            className="h-9 rounded-xl border border-lx-border bg-white px-3 pr-8 text-[13px] font-semibold text-lx-navy shadow-sm">
            {years.map(y => <option key={y.id} value={y.id}>{y.name}{y.is_current ? " · Current" : ""}</option>)}
          </select>
        </div>
        <Button variant="outline" size="sm" icon={CalendarRange} onClick={() => setYearsOpen(true)}>Manage years</Button>
        <Button variant="primary" size="sm" icon={Plus} onClick={() => setAddOpen(true)}>Add grade</Button>
      </div>

      {notice && <Banner tone={notice.tone === "danger" ? "danger" : notice.tone === "success" ? "success" : "info"}>{notice.text}</Banner>}

      {/* Session banner */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-5 py-4">
        <span className="rounded-xl bg-emerald-600 px-3 py-1.5 text-[12px] font-bold text-white">Working session: {year.name}</span>
        <span className="text-[13px] font-semibold text-lx-navy">{fmtD(year.start_date)} → {fmtD(year.end_date)}</span>
        {year.is_current ? <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">Current</span>
          : <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-500">Not current</span>}
        <span className="ml-auto text-[11.5px] text-emerald-800/80">{k.grades} grades configured · switch the year above to edit another session</span>
      </div>

      {/* Six KPI cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Grades" value={k.grades ?? "—"} icon={GraduationCap} context="configured levels" />
        <KpiCard label="Intake open" value={k.intakeOpen ?? "—"} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" context="accepting applications" />
        <KpiCard label="Quotas set" value={k.quotasSet ?? "—"} icon={Settings2} context="grades with seat quotas" />
        <KpiCard label="Total seats" value={k.totalSeats ?? "—"} icon={Users} context="across quota grades" />
        <KpiCard label="Enrolled" value={k.enrolled ?? "—"} icon={GraduationCap} tone="bg-emerald-50 text-lx-positive" context="confirmed enrolments" />
        <KpiCard label="Vacancies" value={k.vacancies ?? "—"} icon={AlertTriangle} tone="bg-amber-50 text-lx-attention" context="derived: seats − enrolled" />
      </div>

      {/* Grade cards — three-column grid */}
      <div className="grid gap-4 lg:grid-cols-3">
        {grades.map(g => (
          <article key={g.id} className="flex flex-col rounded-2xl border border-lx-border bg-white p-4 shadow-sm">
            <header className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-bold text-lx-navy">{g.name}</h3>
                <p className="text-[11.5px] text-slate-400">{g.code || "—"} · {g.board} · sort {g.sort_order}</p>
              </div>
              <button aria-label={`Delete ${g.name}`} title={`Remove ${g.name} (blocked if records exist)`} onClick={() => setTrashGrade(g)}
                className="rounded-md border border-lx-border bg-white p-1.5 text-red-500 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
            </header>
            <button onClick={() => toggleIntake(g)}
              className={`mt-3 inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-bold transition-colors ${g.intake_open
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "bg-slate-200 text-slate-600 hover:bg-slate-300"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${g.intake_open ? "bg-white" : "bg-slate-500"}`} />
              {g.intake_open ? "Admissions open — click to close" : "Admissions closed — click to open"}
            </button>
            <p className="mt-2 text-[11.5px] leading-snug text-lx-ink">
              {g.has_quota
                ? (g.intake_open ? "Open for applications — vacancies update as families enrol." : "Intake closed — the public form hides this grade.")
                : "No seat quota yet — set seats to open admissions for this grade."}
            </p>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {([["Seats", g.has_quota ? g.seats : "—"], ["Enrolled", g.enrolled], ["Vacant", g.has_quota ? g.vacant : "—"], ["Waitlist", g.has_quota ? g.waitlist : "—"]] as const).map(([label, v]) => (
                <div key={label} className="rounded-xl border border-lx-border bg-lx-soft/40 px-2 py-2 text-center">
                  <div className={`text-[15px] font-bold text-lx-navy ${v === 0 && label === "Vacant" ? "text-lx-attention" : ""}`}>{v ?? "—"}</div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-lx-border pt-3">
              <span className="text-[11.5px] text-slate-400">{g.applications} application{g.applications === 1 ? "" : "s"} on file</span>
              <Button size="sm" variant="outline" onClick={() => setQuotaGrade(g)}>{g.has_quota ? "Edit seats" : "Set seats"}</Button>
            </div>
          </article>
        ))}
      </div>
      {grades.length === 0 && <EmptyState title="No grades configured" description="Add your first grade to start setting seat quotas." icon={GraduationCap} />}

      <AddGradeModal open={addOpen} onClose={() => setAddOpen(false)} boards={d?.boards || []} nextSort={(grades[grades.length - 1]?.sort_order || 0) + 1}
        onCreated={msg => { setNotice({ tone: "success", text: msg }); setAddOpen(false); capQ.reload(); }} />
      <ManageYearsModal open={yearsOpen} onClose={() => setYearsOpen(false)} years={years} fmtD={fmtD}
        onChanged={msg => { setNotice({ tone: msg.bad ? "danger" : "success", text: msg.text }); if (!msg.bad) { setYearsOpen(false); capQ.reload(); } }} />
      {quotaGrade && (
        <SeatQuotaModal grade={quotaGrade} year={year} onClose={() => setQuotaGrade(null)}
          onSaved={msg => { setNotice({ tone: "success", text: msg }); setQuotaGrade(null); capQ.reload(); }} />
      )}
      {trashGrade && (
        <TrashGradeModal grade={trashGrade} onClose={() => setTrashGrade(null)}
          onDeleted={msg => { setNotice({ tone: "success", text: msg }); capQ.reload(); }} />
      )}
    </div>
  );
}

/* Remove-grade modal — blocked (with the reason) when records reference the grade (PDF §18C) */
function TrashGradeModal({ grade, onClose, onDeleted }: { grade: any; onClose: () => void; onDeleted: (msg: string) => void }) {
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { setErr(""); }, [grade?.id]);
  const remove = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<any>(`/api/admissions/grades/${grade.id}`, { method: "DELETE" });
      onDeleted(`${r.deleted} removed — no records referenced it.`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally { setBusy(false); }
  };
  return (
    <Modal open={!!grade} onClose={onClose} title={`Remove ${grade?.name}?`} eyebrow="Destructive action"
      footer={<>
        <Button variant="outline" onClick={onClose}>Close</Button>
        <Button variant="danger" disabled={busy} onClick={remove}>{busy ? "Checking…" : "Remove grade"}</Button>
      </>}>
      <p className="text-[13px] text-lx-ink">Grades with existing applications or student records cannot be deleted — the school data must stay intact. Closing intake hides the grade from the public form instead.</p>
      {err && <div className="mt-3"><Banner tone="danger" title="Deletion blocked">{err}</Banner></div>}
    </Modal>
  );
}

/* SCREEN 10 — Add Grade modal */
function AddGradeModal({ open, onClose, boards, nextSort, onCreated }: any) {
  const PREDEF = ["Nursery", "LKG", "UKG", "KG 1", "KG 2", "Montessori 1", "Montessori 2", "Grade 11", "Grade 12"];
  const [level, setLevel] = React.useState("");
  const [custom, setCustom] = React.useState(false);
  const [boardId, setBoardId] = React.useState<number | "">("");
  const [code, setCode] = React.useState("");
  const [sort, setSort] = React.useState<number | "">("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setLevel(""); setCustom(false); setBoardId(""); setCode(""); setSort(nextSort); setErr(""); } }, [open, nextSort]);
  const save = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<any>("/api/admissions/grades", {
        method: "POST",
        body: JSON.stringify({ level: custom ? level : level, board_id: Number(boardId), code: code.trim().toUpperCase(), sort_order: Number(sort) }),
      });
      onCreated(`${r.level} added with code ${r.code} — set its seat quota next.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add grade" eyebrow="Grade Setup"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy || !level || !boardId || !code.trim() || !sort} onClick={save}>Save Grade</Button>
      </>}>
      <p className="text-[12.5px] text-lx-ink">Select a predefined class or enter a custom grade level. Codes must be unique; the sort order controls listing across the module.</p>
      {err && <div className="mt-3"><Banner tone="danger">{err}</Banner></div>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Grade level" required>
          {custom ? (
            <div className="flex gap-2">
              <input className={inputCls} value={level} onChange={e => setLevel(e.target.value)} placeholder="e.g. Pre-Primary" autoFocus />
              <Button variant="ghost" size="sm" onClick={() => { setCustom(false); setLevel(""); }}>Pick list</Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <select className={inputCls} value={level} onChange={e => e.target.value === "__custom" ? (setCustom(true), setLevel("")) : setLevel(e.target.value)}>
                <option value="">Select grade level…</option>
                {PREDEF.map(p => <option key={p} value={p}>{p}</option>)}
                <option value="__custom">Custom level…</option>
              </select>
            </div>
          )}
        </Field>
        <Field label="Educational board" required>
          <select className={inputCls} value={boardId} onChange={e => setBoardId(Number(e.target.value))}>
            <option value="">Select board…</option>
            {(boards || []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>
        <Field label="Code" required hint="Short unique code, e.g. NUR">
          <input className={inputCls} value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="NUR" maxLength={6} />
        </Field>
        <Field label="Sort order" required hint="Controls the grade list order (stable IDs never change).">
          <input type="number" min={1} className={inputCls} value={sort} onChange={e => setSort(Number(e.target.value))} />
        </Field>
      </div>
    </Modal>
  );
}

/* SCREEN 11 — Seat quota modal */
function SeatQuotaModal({ grade, year, onClose, onSaved }: { grade: any; year: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const [seats, setSeats] = React.useState<number | "">(grade.has_quota ? grade.seats : "");
  const [open, setOpen] = React.useState(grade.intake_open);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setErr(""); setBusy(true);
    try {
      await api(`/api/admissions/grades/${grade.id}/quota`, {
        method: "PUT",
        body: JSON.stringify({ total_seats: Number(seats), waitlist_limit: 10, intake_open: open }),
      });
      onSaved(`Seat quota saved for ${grade.name}: ${seats} seats · ${grade.enrolled} enrolled · ${Math.max(0, Number(seats) - grade.enrolled)} vacant. Intake ${open ? "open" : "closed"}.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!grade} onClose={onClose} title={`Seat quota · ${grade.name}`} eyebrow={`${year.name} · Grade Setup`}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy || !seats} onClick={save}>Save quota</Button>
      </>}>
      <p className="text-[12.5px] text-lx-ink">Vacancies follow the configured number as applications convert to enrollment — {grade.enrolled} confirmed enrolment{grade.enrolled === 1 ? "" : "s"} already count against the seats.</p>
      {err && <div className="mt-3"><Banner tone="danger">{err}</Banner></div>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Total seats" required hint="Cannot go below confirmed enrolments without an override.">
          <input type="number" min={1} className={inputCls} value={seats} onChange={e => setSeats(Number(e.target.value))} placeholder="e.g. 40" />
        </Field>
        <div className="flex items-end">
          <label className="flex w-fit items-center gap-2 rounded-xl border border-lx-border bg-lx-soft/40 px-3.5 py-2.5 text-[13px] font-semibold text-lx-navy">
            <input type="checkbox" checked={open} onChange={e => setOpen(e.target.checked)} className="h-4 w-4 accent-[#3048B8]" />
            Open this grade for applications
          </label>
        </div>
      </div>
      <p className="mt-3 text-[11.5px] text-slate-400">Opening requires a valid quota — the public family form shows open grades only. Waitlist limit stays at 10 by policy.</p>
    </Modal>
  );
}

/* Manage years modal — one current session, switching is blocked while another is active */
function ManageYearsModal({ open, onClose, years, fmtD, onChanged }: any) {
  const [err, setErr] = React.useState("");
  const [busyId, setBusyId] = React.useState<number | null>(null);
  const makeCurrent = async (y: any) => {
    setErr(""); setBusyId(y.id);
    try {
      const r = await api<any>(`/api/admissions/years/${y.id}/current`, { method: "PATCH" });
      onChanged({ text: r.message, bad: false });
    } catch (e: any) { setErr(e.message); } finally { setBusyId(null); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Manage years" eyebrow="Academic Sessions"
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <p className="text-[12.5px] text-lx-ink">One working session per school — overlapping current years are blocked by design. Finish or archive the active year before switching.</p>
      {err && <div className="mt-3"><Banner tone="danger">{err}</Banner></div>}
      <div className="mt-3 divide-y divide-lx-border">
        {(years || []).map((y: any) => (
          <div key={y.id} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-bold text-lx-navy">{y.name}</span>
                {y.is_current && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10.5px] font-bold text-white">Current</span>}
              </div>
              <div className="text-[11.5px] text-slate-400">{fmtD(y.start_date)} → {fmtD(y.end_date)}</div>
            </div>
            {y.is_current
              ? <span className="text-[11.5px] font-semibold text-lx-positive">Working session</span>
              : <Button size="sm" variant="soft" disabled={busyId === y.id} onClick={() => makeCurrent(y)}>{busyId === y.id ? "Switching…" : "Make working year"}</Button>}
          </div>
        ))}
      </div>
    </Modal>
  );
}
