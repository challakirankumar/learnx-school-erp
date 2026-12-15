"use client";
import { CUR } from "@/lib/school/locale";
// Extracurricular Activities (ECA) — Task 65 (user request).
// Six main categories (Athletics & Sports, Arts & Performance, STEM & Academic
// Clubs, Leadership & Student Government, Volunteering & Community Service,
// Work & Independent Projects) with a priced activity catalogue.
// Three surfaces, one backing API (/api/eca/*):
//   1. EcaCollectModal — the "Collect for Extracurricular Activities" button on
//      the student collection desk (Collect Fee module): apply → parent pays →
//      the student is allotted to the activity and its group; the fee lands in
//      the Other Activities Income register (Report Centre — never the govt
//      reports). Includes "Add activity" with a fixed price for each.
//   2. EcaIncomePanel — the Payout Desk option where finance staff take money
//      in any channel for the activities; reflects when the report is run.
//   3. StudentEcaSection — the student's profile: what they applied for / paid
//      for, plus the separate ECA timetable shown below the academic timetable.
import * as React from "react";
import {
  Plus, CalendarCheck, Loader2, Wallet, Activity,
} from "lucide-react";
import { api, INR } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import {
  Panel, DataTable, StatusChip, Button, Modal, Field, inputCls, EmptyState, useApi,
  Banner, LoadingSkeleton, Select,
} from "./shared";

type Any = Record<string, any>;
const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const INCOME_MODES = ["Cash", "UPI", "Bank Transfer", "Cheque", "Card", "Online"];

/* ============================ shared catalogue hook ============================ */
function useEcaCatalogue() {
  const { data, loading, error, reload } = useApi<Any>("/api/eca/activities");
  return { cat: data, loading, error, reload };
}

function CategoryChip({ label }: { label: string }) {
  const tone: Record<string, string> = {
    "Athletics & Sports": "bg-emerald-50 text-lx-positive",
    "Arts & Performance": "bg-violet-50 text-lx-ai",
    "STEM & Academic Clubs": "bg-cyan-50 text-cyan-700",
    "Leadership & Student Government": "bg-amber-50 text-lx-attention",
    "Volunteering & Community Service": "bg-rose-50 text-rose-600",
    "Work & Independent Projects": "bg-slate-100 text-slate-600",
  };
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-bold", tone[label] || "bg-lx-selected text-lx-primary")}>{label}</span>;
}

function scheduleText(a: Any) {
  if (!a.days) return null;
  const days = String(a.days).split(",").map((d: string) => d.trim()).filter(Boolean);
  const short = (d: string) => d.slice(0, 3);
  const daysTxt = days.length === 7 ? "Daily" : days.map(short).join(" & ");
  return `${daysTxt} · ${a.start_time || "—"}–${a.end_time || "—"}`;
}

/* ============================ 1. collection desk modal ============================ */
export function EcaCollectModal({ studentId, open, onClose, onDone }: { studentId: number; open: boolean; onClose: () => void; onDone?: (msg?: string) => void }) {
  const { cat, reload: reloadCat } = useEcaCatalogue();
  const deskQ = useApi<Any>(open ? `/api/eca/students/${studentId}` : null, [studentId, open]);
  const [openAdd, setOpenAdd] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [picked, setPicked] = React.useState<number | null>(null); // activity chosen in the "collect" row
  const [mode, setMode] = React.useState("UPI");
  const [amount, setAmount] = React.useState("");
  const enrollments = deskQ.data?.enrollments || [];
  const activities: Any[] = cat?.activities || [];
  const categories: Any[] = cat?.categories || [];
  const student = deskQ.data?.student;
  const byId = new Map(activities.map(a => [a.id, a]));

  const refresh = () => { reloadCat(); deskQ.reload(); };

  const apply = async (activityId: number) => {
    setErr(""); setBusy(true);
    try {
      const r = await api<Any>("/api/eca/enroll", { method: "POST", body: JSON.stringify({ student_id: studentId, activity_id: activityId }) });
      setMsg(r.note || "Applied — the fee can be collected any time to allot the student."); refresh();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  const collect = async (activityId: number) => {
    const act = byId.get(activityId); if (!act) return;
    const amt = Number(amount) || act.fee;
    setErr(""); setBusy(true);
    try {
      const r = await api<Any>("/api/eca/collect", { method: "POST", body: JSON.stringify({ student_id: studentId, activity_id: activityId, amount: amt, mode }) });
      setMsg(r.note || "Collected.");
      setPicked(null); setAmount("");
      refresh(); onDone?.(`Collected ${INR(r.amount)} by ${r.mode} — ${r.entry_no}. Reflected in Report Centre → Other Activities Income.`);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  const AddForm = openAdd ? (
    <AddActivityForm
      categories={categories}
      onDone={() => { setOpenAdd(false); reloadCat(); setMsg("Activity added — it is now bookable with its fixed price."); }}
      onCancel={() => setOpenAdd(false)} />
  ) : null;

  return (
    <Modal open={open} onClose={() => { onClose(); setMsg(""); setErr(""); setPicked(null); }} wide
      title="Extracurricular Activities" eyebrow={student ? `${student.name} · ${student.admission_no}` : "Collection desk"}>
      {err && <Banner tone="danger">{err}</Banner>}
      {msg && <Banner tone="success">{msg}</Banner>}
      {deskQ.loading && !deskQ.data ? <LoadingSkeleton rows={4} /> : (
        <div className="space-y-4">
          {/* the student's applications: what they applied for / paid for */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <div className="text-[12px] font-bold text-lx-navy">My activities</div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-lx-attention">{deskQ.data?.summary?.applied || 0} applied (fee due)</span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-lx-positive">{deskQ.data?.summary?.allotted || 0} allotted (paid)</span>
              </div>
            </div>
            {enrollments.length ? (
              <div className="overflow-x-auto rounded-xl border border-lx-border">
                <table className="w-full text-[11.5px]">
                  <thead><tr className="bg-lx-soft/70 uppercase text-slate-500">
                    {["Activity", "Category", "Fee", "Status / payment", ""].map(h => <th key={h} className="px-2.5 py-2 text-left font-bold">{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {enrollments.map((e: Any) => {
                      const collecting = picked === e.activity_id;
                      return (
                        <tr key={e.id} className="border-t border-lx-border/60">
                          <td className="px-2.5 py-1.5 font-semibold text-lx-navy">{e.activity}
                            <span className="block text-[10.5px] font-normal text-slate-400">{e.group_label || "—"} group</span></td>
                          <td className="px-2.5 py-1.5"><CategoryChip label={e.category} /></td>
                          <td className="px-2.5 py-1.5">{INR(e.fee_amount)}</td>
                          <td className="px-2.5 py-1.5">{e.status === "Allotted"
                            ? <span><StatusChip status="Paid" /> <span className="ml-1 text-slate-500">{e.mode} · {e.paid_at}{e.entry_no ? <span className="block text-[10.5px] text-slate-400">{e.entry_no}</span> : null}</span></span>
                            : <span><StatusChip status="Pending" /> <span className="ml-1 text-lx-attention">fee due</span></span>}</td>
                          <td className="px-2.5 py-1.5 text-right">
                            {e.status === "Applied" && (collecting ? (
                              <span className="flex items-center justify-end gap-1.5">
                                <input type="number" className="h-7 w-20 rounded-md border border-lx-border px-1.5 text-[11.5px]" value={amount}
                                  onChange={ev => setAmount(ev.target.value)} placeholder={String(e.fee_amount)} aria-label="Amount" />
                                <Select value={mode} onChange={setMode} className="h-7 text-[11.5px]" options={INCOME_MODES.map(m => ({ value: m, label: m }))} />
                                <Button size="sm" variant="primary" disabled={busy} onClick={() => collect(e.activity_id)}>{busy ? "…" : "Collect & allot"}</Button>
                                <Button size="sm" variant="ghost" onClick={() => { setPicked(null); setAmount(""); }}>✕</Button>
                              </span>
                            ) : (
                              <Button size="sm" variant="primary" onClick={() => { setPicked(e.activity_id); setAmount(String(e.fee_amount)); }}>Collect fee</Button>
                            ))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-lx-border bg-lx-soft/30 px-4 py-3 text-[12px] text-slate-500">
                No activities yet — pick from the catalogue below. Applying records the interest; collecting the fee allots the student to the activity and its group.
              </div>
            )}
            <p className="mt-1.5 text-[11px] text-slate-400">Collected fees land in the Other Activities Income register (Report Centre) — never in the govt-submitted regular reports.</p>
          </div>

          {/* catalogue by the six main categories */}
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[12px] font-bold text-lx-navy">Activity catalogue — pick to apply or collect</div>
              <Button size="sm" variant="outline" icon={Plus} onClick={() => setOpenAdd(v => !v)}>{openAdd ? "Close" : "Add activity"}</Button>
            </div>
            {AddForm}
            {/* six-category legend — the grouping is visible at a glance, before scrolling */}
            <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              {categories.map(c => {
                const n = activities.filter(a => a.category === c.label && a.status === "Active").length;
                return n ? <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-lx-soft px-2 py-0.5"><CategoryChip label={c.label} /><b className="text-lx-navy">{n}</b></span> : null;
              })}
            </div>
            <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
              {categories.map(c => {
                const list = activities.filter(a => a.category === c.label && a.status === "Active");
                if (!list.length) return null;
                const mine = new Set(enrollments.map(e => e.activity_id));
                return (
                  <div key={c.key}>
                    <div className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      <CategoryChip label={c.label} />
                      <span className="font-medium normal-case tracking-normal">{c.description}</span>
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {list.map(a => {
                        const enrolled = mine.has(a.id);
                        const e = enrollments.find(x => x.activity_id === a.id);
                        const collecting = picked === a.id;
                        return (
                          <div key={a.id} className={cn("rounded-xl border px-3 py-2", enrolled ? "border-lx-primary/50 bg-lx-selected/30" : "border-lx-border bg-white")}>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[12.5px] font-semibold text-lx-navy">{a.name}{a.group_label ? <span className="font-normal text-slate-500"> · {a.group_label}</span> : null}</div>
                                <div className="text-[11px] text-slate-400">{INR(a.fee)}{a.fee === 0 ? " (free)" : ""}{scheduleText(a) ? ` · ${scheduleText(a)}` : ""}</div>
                                <div className="text-[10.5px] text-slate-400">{[a.venue, a.coach].filter(Boolean).join(" · ") || "—"}</div>
                              </div>
                              <div className="shrink-0 text-right">
                                <div className="text-[10.5px] text-slate-400">{a.allotted} allotted / {a.enrolled} applied{a.capacity ? ` · cap ${a.capacity}` : ""}</div>
                                {!enrolled ? (
                                  <div className="mt-1 flex justify-end gap-1.5">
                                    <Button size="sm" variant="outline" disabled={busy} onClick={() => apply(a.id)}>Apply</Button>
                                    <Button size="sm" variant="soft" disabled={busy} onClick={() => { setPicked(a.id); setAmount(String(a.fee)); setMode("UPI"); }}>Collect & allot</Button>
                                  </div>
                                ) : (
                                  <div className="mt-1 flex justify-end">
                                    {e?.status === "Applied" && (collecting ? (
                                      <span className="flex items-center gap-1.5">
                                        <input type="number" className="h-7 w-20 rounded-md border border-lx-border px-1.5 text-[11.5px]" value={amount} onChange={ev => setAmount(ev.target.value)} placeholder={String(a.fee)} aria-label="Amount" />
                                        <Select value={mode} onChange={setMode} className="h-7 text-[11.5px]" options={INCOME_MODES.map(m => ({ value: m, label: m }))} />
                                        <Button size="sm" variant="primary" disabled={busy} onClick={() => collect(a.id)}>{busy ? "…" : "Collect & allot"}</Button>
                                        <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>✕</Button>
                                      </span>
                                    ) : (
                                      <span className="flex items-center gap-1.5"><StatusChip status="Pending" /><Button size="sm" variant="primary" onClick={() => { setPicked(a.id); setAmount(String(a.fee)); }}>Collect fee</Button></span>
                                    ))}
                                    {e?.status === "Allotted" && <StatusChip status="Paid" />}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-1 text-center text-[10.5px] text-slate-400">All six main categories with their activities — scroll the catalogue ↓</div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* add / price an activity (the "add an activity and fix a price for each" option) */
export function AddActivityForm({ categories, onDone, onCancel, edit }: { categories: Any[]; onDone: (msg?: string) => void; onCancel?: () => void; edit?: Any }) {
  const [form, setForm] = React.useState<Any>(edit ? { ...edit, days: String(edit.days || "").split(",").map((d: string) => d.trim()).filter(Boolean) } : {
    name: "", category: "", group_label: "", fee: "", days: [] as string[], start_time: "15:30", end_time: "17:00", venue: "", coach: "", capacity: "",
  });
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const toggleDay = (d: string) => setForm((f: Any) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x: string) => x !== d) : [...f.days, d] }));
  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      const payload = { ...form, fee: Number(form.fee) || 0, capacity: Number(form.capacity) || 0 };
      const r = edit
        ? await api<Any>(`/api/eca/activities/${edit.id}`, { method: "PATCH", body: JSON.stringify(payload) })
        : await api<Any>("/api/eca/activities", { method: "POST", body: JSON.stringify(payload) });
      onDone(r.note || (edit ? "Activity updated." : "Activity added."));
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="mb-2.5 rounded-xl border border-lx-border bg-lx-soft/40 p-3">
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-1 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Activity name" required><input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Archery" /></Field>
        <Field label="Category" required>
          <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
            <option value="">Select…</option>
            {(categories || []).map((c: Any) => <option key={c.key} value={c.label}>{c.label}</option>)}
          </select></Field>
        <Field label="Group" hint="The group within the activity (e.g. Under 14, Beginners)"><input className={inputCls} value={form.group_label} onChange={e => setForm({ ...form, group_label: e.target.value })} placeholder="Under 14" /></Field>
        <Field label={`Price / fee (${CUR()})`} required hint="The fixed amount collected for this activity"><input type="number" className={inputCls} value={form.fee} onChange={e => setForm({ ...form, fee: e.target.value })} placeholder="800" /></Field>
        <Field label="Venue"><input className={inputCls} value={form.venue} onChange={e => setForm({ ...form, venue: e.target.value })} placeholder="Main Ground" /></Field>
        <Field label="Coach / in-charge"><input className={inputCls} value={form.coach} onChange={e => setForm({ ...form, coach: e.target.value })} placeholder="Ritesh Kapoor" /></Field>
        <Field label="Start time"><input type="time" className={inputCls} value={form.start_time} onChange={e => setForm({ ...form, start_time: e.target.value })} /></Field>
        <Field label="End time"><input type="time" className={inputCls} value={form.end_time} onChange={e => setForm({ ...form, end_time: e.target.value })} /></Field>
        <Field label="Capacity"><input type="number" className={inputCls} value={form.capacity} onChange={e => setForm({ ...form, capacity: e.target.value })} placeholder="24" /></Field>
      </div>
      <div className="mt-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Days (the separate ECA timetable)</div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {DAY_ORDER.map(d => (
            <button key={d} type="button" onClick={() => toggleDay(d)}
              className={cn("rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
                form.days.includes(d) ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:border-lx-primary")}>
              {d.slice(0, 3)}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="primary" icon={busy ? Loader2 : Plus} disabled={busy} onClick={submit}>{edit ? "Save activity" : "Add activity"}</Button>
        {onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}
      </div>
    </div>
  );
}

/* ============================ 2. Payout Desk income panel ============================ */
export function EcaIncomePanel() {
  const { cat } = useEcaCatalogue();
  const recentQ = useApi<Any>("/api/eca/income?limit=8");
  const user = useApp(s => s.user);
  const [form, setForm] = React.useState<Any>({ activity_id: "", activity: "", category: "", particulars: "", students: "", amount: "", mode: "UPI" });
  const [err, setErr] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const activities: Any[] = cat?.activities || [];
  const recent = recentQ.data?.entries || [];
  const pickActivity = (v: string) => {
    const a = activities.find(x => String(x.id) === v);
    if (a) setForm((f: Any) => ({ ...f, activity_id: a.id, activity: a.name, category: a.category, students: f.students || "" }));
    else setForm((f: Any) => ({ ...f, activity_id: "", activity: "", category: "" })); // "custom" cleared below
  };
  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<Any>("/api/eca/income", {
        method: "POST",
        body: JSON.stringify({
          activity_id: form.activity_id || null,
          activity: form.activity_id ? undefined : form.activity,
          category: form.category,
          particulars: form.particulars,
          students: Number(form.students) || 0,
          amount: Number(form.amount),
          mode: form.mode,
          collected_by: user?.name,
        }),
      });
      setMsg(`${r.note} Entry ${r.entry_no} · ${INR(r.amount)} by ${r.mode}.`);
      setForm({ activity_id: "", activity: "", category: "", particulars: "", students: "", amount: "", mode: "UPI" });
      recentQ.reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const custom = form.activity_id === "custom";
  const ready = (form.activity_id || (custom && form.activity.trim())) && form.category.trim() && Number(form.amount) > 0;
  return (
    <Panel title="Extracurricular activity income" subtitle="Money taken in any channel for the activities — dance, music, arts, karate, basketball, cricket, football…"
      actions={<span className="rounded-full bg-lx-selected px-2.5 py-1 text-[11px] font-bold text-lx-primary">This month: {INR(recentQ.data?.month?.amount || 0)} · {recentQ.data?.month?.entries || 0} entries</span>}>
      {err && <Banner tone="danger">{err}</Banner>}
      {msg && <Banner tone="success">{msg}</Banner>}
      <div className="mt-1 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Activity" required>
          <select className={inputCls} value={custom ? "custom" : String(form.activity_id || "")} onChange={e => e.target.value === "custom" ? setForm({ ...form, activity_id: "custom", activity: "", category: "" }) : pickActivity(e.target.value)}>
            <option value="">Select…</option>
            {activities.filter(a => a.status === "Active").map(a => <option key={a.id} value={a.id}>{a.name}{a.group_label ? ` — ${a.group_label}` : ""} ({INR(a.fee)})</option>)}
            <option value="custom">Other / ad-hoc activity…</option>
          </select></Field>
        {custom && <Field label="Activity name" required><input className={inputCls} value={form.activity} onChange={e => setForm({ ...form, activity: e.target.value })} placeholder="e.g. Summer camp" /></Field>}
        <Field label="Category" required hint={custom ? undefined : "Auto-filled from the activity"}>
          <input className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} placeholder="Arts & Performance" /></Field>
        <Field label="Particulars" hint="What the money is for — shown in the report">
          <input className={inputCls} value={form.particulars} onChange={e => setForm({ ...form, particulars: e.target.value })} placeholder={`Quarter 2 coaching fees — 18 students @ ${CUR()}800`} /></Field>
        <Field label="Students" hint="Count of students covered"><input type="number" className={inputCls} value={form.students} onChange={e => setForm({ ...form, students: e.target.value })} placeholder="18" /></Field>
        <Field label={`Amount (${CUR()})`} required><input type="number" className={inputCls} value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="14400" /></Field>
        <Field label="Channel" required hint="Any channel the money arrived in">
          <select className={inputCls} value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })}>
            {INCOME_MODES.map(m => <option key={m}>{m}</option>)}
          </select></Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={busy ? Loader2 : Wallet} disabled={busy || !ready} onClick={submit}>{busy ? "Recording…" : "Record income"}</Button>
        <span className="text-[11px] text-slate-400">Recorded by {user?.name || "finance staff"} · lands in the Other Activities Income register — excluded from the govt-submitted regular reports by design.</span>
      </div>
      <div className="mt-3">
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Latest register entries</div>
        <DataTable rows={recent} columns={[
          { key: "entry_no", label: "Entry", render: r => <span className="font-mono text-[11px]">{r.entry_no}</span> },
          { key: "activity", label: "Activity", render: r => <span className="font-medium">{r.activity}<span className="block text-[10.5px] text-slate-400">{r.category}</span></span> },
          { key: "particulars", label: "Particulars", render: r => <span className="line-clamp-1 max-w-[260px] text-[11px]">{r.particulars}</span> },
          { key: "students", label: "Students" },
          { key: "amount", label: "Amount", render: r => INR(r.amount) },
          { key: "mode", label: "Channel" },
          { key: "income_date", label: "Date" },
        ]} empty={<EmptyState title="No entries yet" description="Record money taken for the activities — it appears when the Other Activities Income report is run in the Report Centre." />} />
      </div>
    </Panel>
  );
}

/* ============================ 3. student profile section ============================ */
export function StudentEcaSection({ id }: { id: number }) {
  const navigate = useApp(s => s.navigate);
  const { data, loading, error, reload } = useApi<Any>(`/api/eca/students/${id}`, [id]);
  if (loading && !data) return <LoadingSkeleton rows={3} />;
  if (error) return null; // ECA is optional context on the profile — never block it
  const enrollments = data?.enrollments || [];
  const tt = data?.timetable;
  const days = DAY_ORDER.filter(d => tt?.days?.includes(d));
  const byDay = (d: string) => (tt?.slots || []).filter((s: Any) => s.day === d);

  return (
    <div className="space-y-4">
      {/* what the student applied for / paid for */}
      <Panel title="Extracurricular Activities" subtitle="What the student has applied for or paid for — allotted to the activity and its group on payment"
        actions={<div className="flex items-center gap-2">
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-lx-attention">{data?.summary?.applied || 0} applied (fee due)</span>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-lx-positive">{data?.summary?.allotted || 0} allotted (paid)</span>
          <Button size="sm" variant="primary" onClick={() => navigate("finance", "collect-student", { id }, ["Fee Management", `Collection desk — ${data?.student?.name || ""}`])}>Open collection desk</Button>
        </div>}>
        {enrollments.length ? (
          <DataTable rows={enrollments} columns={[
            { key: "activity", label: "Activity", render: r => <span className="font-semibold text-lx-navy">{r.activity}</span> },
            { key: "category", label: "Category", render: r => <CategoryChip label={r.category} /> },
            { key: "group_label", label: "Group", render: r => r.group_label || "—" },
            { key: "fee_amount", label: "Fee", render: r => INR(r.fee_amount) },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status === "Allotted" ? "Paid" : "Pending"} /> },
            { key: "payment", label: "Payment", render: r => r.status === "Allotted" ? <span>{r.mode} · {r.paid_at}<span className="block text-[10.5px] text-slate-400">{r.entry_no}</span></span> : <span className="text-[11px] text-lx-attention">Fee due</span> },
            { key: "schedule", label: "Schedule", render: r => <span className="text-[11px] text-slate-500">{scheduleText(r) || "—"}{r.venue ? ` · ${r.venue}` : ""}</span> },
          ]} />
        ) : (
          <EmptyState icon={Activity} title="No extracurricular activities yet"
            description="When the parent pays the fee for an activity at the collection desk, the student is allotted to that activity and its group — and it appears here with the separate ECA timetable." />
        )}
      </Panel>

      {/* the separate ECA timetable — below the actual academic timetable */}
      <Panel title="Extracurricular Activities Timetable" subtitle="Outside regular school hours — separate from the academic timetable">
        {tt?.slots?.length ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {days.map(d => (
              <div key={d} className="rounded-xl border border-lx-border bg-white p-2">
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-lx-primary">{d}</div>
                <div className="space-y-1.5">
                  {byDay(d).map((s: Any, i: number) => (
                    <div key={i} className={cn("rounded-lg px-2 py-1.5", s.status === "Allotted" ? "bg-lx-selected/60" : "bg-lx-soft/60")}>
                      <div className="flex items-center justify-between gap-1 text-[11.5px] font-semibold text-lx-navy">
                        <span className="min-w-0 break-words">{s.activity}</span>
                        <span className="shrink-0 text-[10.5px] font-medium text-slate-500">{s.start_time}–{s.end_time}</span>
                      </div>
                      <div className="text-[10.5px] text-slate-400">
                        {s.group_label ? `${s.group_label} · ` : ""}{s.venue || "—"}{s.coach ? ` · ${s.coach}` : ""}
                      </div>
                      <div className="mt-0.5"><StatusChip status={s.status === "Allotted" ? "Paid" : "Pending"} /></div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={CalendarCheck} title="No ECA timetable yet" description="Sessions appear here as soon as the student is applied or allotted to a scheduled activity." />
        )}
      </Panel>
    </div>
  );
}
