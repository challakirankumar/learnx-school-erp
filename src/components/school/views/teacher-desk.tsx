"use client";
/* Teacher desk — the teacher's working day, limited to the classes and subjects they teach.
 *   PeriodAttendanceView: mark the class you are teaching this period → send it to the class teacher.
 *     Class teachers combine every period report into one day report for the Principal and the
 *     attendance office; leaders see which classes have reported.
 *   TeachingPlanView: syllabus per class and subject — covered, behind, and next week's topics.
 *   AllClassesTimetable: every class's timetable on one screen (a Smart Timetable tab). */
import * as React from "react";
import { CalendarCheck2, Send, Save, Users, CheckCircle2, Clock, Printer, Inbox, Building2, ChevronLeft, ChevronRight, Search, BookOpenCheck, Pencil, Plus, NotebookPen, AlertTriangle, CalendarRange, LayoutGrid, Rows3 } from "lucide-react";
import { Hero, Panel, Button, Modal, Field, inputCls, Banner, StatusChip, EmptyState, LoadingSkeleton, UnderlineTabs, KpiCard, ErrorState, useApi } from "@/components/school/shared";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { printDocumentHtml } from "@/lib/school/print";
import { cn } from "@/lib/utils";

const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const shift = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const nice = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

const ST = [
  { k: "Present", short: "P", on: "bg-emerald-600 text-white border-emerald-600", dot: "bg-emerald-500", cell: "bg-emerald-50 text-emerald-700" },
  { k: "Absent", short: "A", on: "bg-red-600 text-white border-red-600", dot: "bg-red-500", cell: "bg-red-50 text-red-700" },
  { k: "Late", short: "L", on: "bg-amber-500 text-white border-amber-500", dot: "bg-amber-500", cell: "bg-amber-50 text-amber-800" },
  { k: "Leave", short: "LV", on: "bg-sky-600 text-white border-sky-600", dot: "bg-sky-500", cell: "bg-sky-50 text-sky-700" },
] as const;
const stOf = (k?: string | null) => ST.find((x) => x.k === k);

function DatePick({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border border-lx-border bg-white p-1">
      <button aria-label="Previous day" onClick={() => setDate(shift(date, -1))} className="rounded-md p-1 text-slate-500 hover:bg-slate-100"><ChevronLeft className="h-4 w-4" /></button>
      <input type="date" value={date} max={localToday()} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-7 rounded border-0 px-1 text-[12.5px] font-semibold text-lx-navy focus:outline-none" aria-label="Date" />
      <button aria-label="Next day" disabled={date >= localToday()} onClick={() => setDate(shift(date, 1))} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
      {date !== localToday() && <button onClick={() => setDate(localToday())} className="rounded-md px-2 py-0.5 text-[11.5px] font-semibold text-lx-primary hover:bg-lx-soft">Today</button>}
    </div>
  );
}

/* ═══════════════════════ Period attendance ═══════════════════════ */
export function PeriodAttendanceView({ prefill }: { prefill?: any }) {
  const user = useApp((s) => s.user);
  const leader = ["School Admin", "Principal", "Registrar", "HOD", "Super Admin", "Vice Principal", "Academic Coordinator"].includes(user?.role || "");
  const [date, setDate] = React.useState<string>(prefill?.date || localToday());
  const day = useApi<any>(`/api/academics/desk/day?date=${date}`, [date]);
  const ct = (day.data?.class_teacher_of || []) as { id: number; label: string }[];
  const tabs = [{ key: "mine", label: "My periods" }, ...(ct.length || leader ? [{ key: "class", label: "My class · day report" }] : []), ...(leader ? [{ key: "office", label: "Day reports received" }] : [])];
  const [tab, setTab] = React.useState<string>(prefill?.tab || "mine");
  const [open, setOpen] = React.useState<any | null>(null);
  return (
    <div className="space-y-4">
      <Hero title="Period Attendance" icon={CalendarCheck2}
        subtitle="Mark the class you are teaching this period and send it to the class teacher. Class teachers combine the day and submit it to the Principal."
        action={<DatePick date={date} setDate={setDate} />} />
      <UnderlineTabs label="Period attendance" value={tab} onChange={setTab} tabs={tabs} />
      {tab === "mine" && (
        day.loading && !day.data ? <LoadingSkeleton rows={5} /> : day.error ? <ErrorState message={day.error} onRetry={day.reload} /> : (
          <MyPeriods data={day.data} onOpen={setOpen} />
        ))}
      {tab === "class" && <ClassDay date={date} sections={ct} leader={leader} prefillSection={prefill?.section_id ? Number(prefill.section_id) : undefined} />}
      {tab === "office" && leader && <OfficeReports date={date} />}
      {open && <RosterModal slot={open} date={date} onClose={() => setOpen(null)} onSaved={() => { day.reload(); }} />}
    </div>
  );
}

function MyPeriods({ data, onOpen }: { data: any; onOpen: (s: any) => void }) {
  const periods: any[] = data?.periods || [];
  const sent = periods.filter((p) => p.status === "Sent").length;
  if (!periods.length) return <Panel title={`${data?.day || ""} · ${nice(data?.date || localToday())}`}><EmptyState icon={Clock} title={data?.weekend ? "No school today" : "No periods on your timetable for this day"} description="Periods come from the Smart Timetable. Pick another date above to mark a past period." /></Panel>;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <KpiCard label="Periods today" value={periods.length} context={data.day} icon={Clock} />
        <KpiCard label="Sent to class teachers" value={sent} context={`${periods.length - sent} to go`} icon={Send} tone="text-emerald-700 bg-emerald-50" />
        <KpiCard label="Learners taught" value={periods.reduce((a, p) => a + (p.students || 0), 0)} context="across your periods" icon={Users} />
        <KpiCard label="Absences you marked" value={periods.reduce((a, p) => a + (p.counts?.absent || 0), 0)} context="sent today" icon={AlertTriangle} tone="text-red-700 bg-red-50" />
      </div>
      <Panel title={`Your timetable · ${nice(data.date)}`} subtitle="Open a period to mark it. Sending it notifies that class's class teacher.">
        <ol className="divide-y divide-lx-border">
          {periods.map((p) => (
            <li key={`${p.section_id}-${p.period}`} className="flex flex-wrap items-center gap-3 py-3">
              <div className="flex w-20 shrink-0 flex-col items-center rounded-xl bg-lx-soft py-1.5"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Period</span><span className="text-[18px] font-bold leading-tight text-lx-navy">{p.period}</span><span className="text-[10.5px] text-slate-500">{p.start_time}–{p.end_time}</span></div>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-bold text-lx-navy">{p.label} · {p.subject}</div>
                <div className="text-[12px] text-slate-500">{p.students} learners · class teacher {p.class_teacher || "not set"}{p.topic ? ` · topic: ${p.topic}` : ""}</div>
                {p.counts && <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] font-semibold"><span className="rounded bg-emerald-50 px-1.5 text-emerald-700">{p.counts.present} present</span><span className="rounded bg-red-50 px-1.5 text-red-700">{p.counts.absent} absent</span>{p.counts.late ? <span className="rounded bg-amber-50 px-1.5 text-amber-800">{p.counts.late} late</span> : null}{p.counts.leave ? <span className="rounded bg-sky-50 px-1.5 text-sky-700">{p.counts.leave} leave</span> : null}</div>}
              </div>
              <StatusChip status={p.status === "Sent" ? "Sent" : p.status === "Draft" ? "Draft" : "Pending"} />
              <Button size="sm" variant={p.status === "Sent" ? "outline" : "primary"} icon={CalendarCheck2} onClick={() => onOpen(p)}>{p.status === "Sent" ? "View / correct" : p.status === "Draft" ? "Continue" : "Take attendance"}</Button>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}

function RosterModal({ slot, date, onClose, onSaved }: { slot: any; date: string; onClose: () => void; onSaved: () => void }) {
  const R = useApi<any>(`/api/academics/desk/period?section_id=${slot.section_id}&subject_id=${slot.subject_id}&period=${slot.period}&date=${date}`, [slot.section_id, slot.period, date]);
  const [marks, setMarks] = React.useState<Record<number, string>>({});
  const [topic, setTopic] = React.useState("");
  const [q, setQ] = React.useState(""); const [busy, setBusy] = React.useState<string | null>(null); const [msg, setMsg] = React.useState<{ tone: "success" | "danger"; text: string } | null>(null);
  React.useEffect(() => {
    if (!R.data) return;
    const m: Record<number, string> = {};
    for (const s of R.data.students) m[s.id] = s.status || (s.register && /absent|leave/i.test(s.register) ? (/leave/i.test(s.register) ? "Leave" : "Absent") : "Present");
    setMarks(m); setTopic(R.data.record?.topic || "");
  }, [R.data]);
  const d = R.data; const students: any[] = d?.students || [];
  const shown = students.filter((s) => !q || `${s.name} ${s.roll_no}`.toLowerCase().includes(q.toLowerCase()));
  const c = { Present: 0, Absent: 0, Late: 0, Leave: 0 } as Record<string, number>; for (const v of Object.values(marks)) c[v] = (c[v] || 0) + 1;
  const save = async (send: boolean) => {
    setBusy(send ? "send" : "save"); setMsg(null);
    try {
      const r = await api<any>("/api/academics/desk/period", { method: "POST", body: JSON.stringify({ section_id: slot.section_id, subject_id: slot.subject_id, period: slot.period, date, topic, send, records: Object.entries(marks).map(([id, status]) => ({ student_id: Number(id), status })) }) });
      setMsg({ tone: "success", text: send ? `Sent to ${r.sent_to || "the class teacher"}: ${r.counts.present} present, ${r.counts.absent} absent.` : "Saved as a draft. Send it when you are ready." });
      onSaved(); R.reload();
      if (send) setTimeout(onClose, 900);
    } catch (e: any) { setMsg({ tone: "danger", text: e.message }); } finally { setBusy(null); }
  };
  return (
    <Modal open onClose={onClose} wide eyebrow={`Period ${slot.period} · ${slot.start_time}–${slot.end_time} · ${nice(date)}`} title={`${slot.label} · ${slot.subject}`}
      footer={<><span className="mr-auto text-[12px] text-slate-500">{d?.record?.sent_at ? `Sent ${d.record.sent_at.slice(11, 16)} by ${d.record.teacher}` : `Goes to ${d?.section?.class_teacher || "the class teacher"}`}</span>
        <Button variant="outline" icon={Save} disabled={!!busy || !students.length} onClick={() => save(false)}>{busy === "save" ? "Saving…" : "Save draft"}</Button>
        <Button icon={Send} disabled={!!busy || !students.length} onClick={() => save(true)}>{busy === "send" ? "Sending…" : d?.record?.sent_at ? "Send correction" : "Send to class teacher"}</Button></>}>
      {msg && <div className="mb-3"><Banner tone={msg.tone}>{msg.text}</Banner></div>}
      {R.loading && !d ? <LoadingSkeleton rows={8} /> : R.error ? <ErrorState message={R.error} onRetry={R.reload} /> : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {ST.map((s) => <span key={s.k} className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", s.cell)}>{c[s.k] || 0} {s.k.toLowerCase()}</span>)}
            <div className="relative ml-auto w-48"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input className={cn(inputCls, "h-8 pl-8 text-[12.5px]")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a learner" /></div>
            <Button size="sm" variant="outline" onClick={() => setMarks(Object.fromEntries(students.map((s) => [s.id, "Present"])))}>All present</Button>
          </div>
          {d.register_marked && <p className="text-[11.5px] text-slate-500">The class teacher has marked today&apos;s register; learners absent there start as absent here. Change any of them if they came in.</p>}
          <Field label="Topic taught (optional)"><input className={inputCls} value={topic} onChange={(e) => setTopic(e.target.value.slice(0, 200))} placeholder="e.g. The Revolt of 1857 — causes" /></Field>
          <ul className="divide-y divide-lx-border rounded-xl border border-lx-border">
            {shown.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2">
                <span className="w-7 text-right text-[12px] font-bold tabular-nums text-slate-500">{s.roll_no}</span>
                <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold text-lx-navy">{s.name}</div>{s.register && <div className="text-[11px] text-slate-500">Register: {s.register}</div>}</div>
                <div className="flex gap-1" role="radiogroup" aria-label={`${s.name} attendance`}>
                  {ST.map((x) => <button key={x.k} role="radio" aria-checked={marks[s.id] === x.k} aria-label={x.k} onClick={() => setMarks((m) => ({ ...m, [s.id]: x.k }))}
                    className={cn("h-8 min-w-[34px] rounded-md border px-1.5 text-[12px] font-bold", marks[s.id] === x.k ? x.on : "border-lx-border bg-white text-slate-500 hover:border-slate-300")}>{x.short}</button>)}
                </div>
              </li>))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

function dayReportHtml(d: any, rep: any, note: string) {
  const per = d.periods as any[];
  const head = per.map((p) => `<th>P${p.period}<br><small>${esc(p.subject)}</small></th>`).join("");
  const body = d.students.map((s: any) => `<tr><td>${esc(s.roll_no)}</td><td style="text-align:left">${esc(s.name)}</td>${per.map((p) => `<td>${esc(stOf(s.periods[p.period])?.short || "–")}</td>`).join("")}<td><b>${esc(s.day)}</b></td></tr>`).join("");
  const t = d.tally;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Day attendance</title><style>body{font-family:Inter,Arial,sans-serif;color:#0B1020;margin:28px}h1{font-size:18px;margin:0}p{margin:4px 0;font-size:12px;color:#3D4A6B}table{border-collapse:collapse;width:100%;margin-top:14px;font-size:11px}th,td{border:1px solid #CBD3E1;padding:4px 6px;text-align:center}th{background:#EEF1F8}.k{display:inline-block;margin-right:14px;font-size:12px}</style></head><body>
  <h1>Day attendance report — ${esc(d.section.label)}</h1><p>${esc(nice(d.date))} · class teacher ${esc(d.section.class_teacher || "—")} · ${d.received} of ${d.expected} period reports received${rep?.submitted_at ? ` · submitted ${esc(rep.submitted_at)}` : ""}</p>
  <p><span class="k">Present ${t.present}</span><span class="k">Absent ${t.absent}</span><span class="k">Half day ${t.half_day}</span><span class="k">Missed periods ${t.partial}</span><span class="k">Late ${t.late}</span><span class="k">Leave ${t.leave}</span><span class="k">Not marked ${t.not_marked}</span></p>
  <table><thead><tr><th>Roll</th><th style="text-align:left">Learner</th>${head}<th>Day</th></tr></thead><tbody>${body}</tbody></table>
  ${note ? `<p style="margin-top:12px"><b>Class teacher&#39;s note:</b> ${esc(note)}</p>` : ""}
  <p style="margin-top:30px">P present · A absent · L late · LV leave · – not marked</p></body></html>`;
}

function ClassDay({ date, sections, leader, prefillSection }: { date: string; sections: { id: number; label: string }[]; leader: boolean; prefillSection?: number }) {
  const [sec, setSec] = React.useState<number | null>(prefillSection || null);
  const scope = useApi<any>(leader ? "/api/academics/desk/scope" : null);
  const list = leader ? (scope.data?.sections || []).map((s: any) => ({ id: s.id, label: s.label })) : sections;
  const sid = sec || list[0]?.id || null;
  const Q = useApi<any>(sid ? `/api/academics/desk/class-day?date=${date}&section_id=${sid}` : null, [sid, date]);
  const [note, setNote] = React.useState(""); const [fill, setFill] = React.useState(true); const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ tone: "success" | "danger" | "warn"; text: string } | null>(null);
  React.useEffect(() => { setNote(Q.data?.report?.note || ""); setMsg(null); }, [Q.data]);
  if (!list.length) return <Panel title="My class"><EmptyState icon={Users} title="You are not a class teacher" description="Class teachers see every period report for their class here and send one day report to the Principal." /></Panel>;
  const d = Q.data?.data; const rep = Q.data?.report;
  const submit = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<any>("/api/academics/desk/class-day/submit", { method: "POST", body: JSON.stringify({ section_id: sid, date, note, fill_register: fill }) });
      setMsg({ tone: r.register_note ? "warn" : "success", text: `Submitted to ${r.notified.map((x: any) => `${x.name} (${x.role})`).join(", ")}.${r.register_filled ? ` The daily register was filled for ${r.register_filled} learners.` : ""}${r.register_note ? ` ${r.register_note}` : ""}` });
      Q.reload();
    } catch (e: any) { setMsg({ tone: "danger", text: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-64"><span className="mb-1 block text-[11px] font-semibold text-slate-500">Class</span>
          <select className={inputCls} value={sid ?? ""} onChange={(e) => setSec(Number(e.target.value))}>{list.map((s: any) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
        {d && <Button variant="outline" size="sm" icon={Printer} onClick={() => printDocumentHtml(dayReportHtml(d, rep, note), `Day attendance ${d.section.label} ${date}`)}>Print day report</Button>}
      </div>
      {Q.loading && !d ? <LoadingSkeleton rows={6} /> : Q.error ? <ErrorState message={Q.error} onRetry={Q.reload} /> : d && <>
        <div className="grid gap-3 sm:grid-cols-5">
          <KpiCard label="Period reports" value={`${d.received}/${d.expected}`} context="received today" icon={Inbox} />
          <KpiCard label="Present all day" value={d.tally.present + d.tally.late} context={`${d.tally.late} late`} icon={CheckCircle2} tone="text-emerald-700 bg-emerald-50" />
          <KpiCard label="Absent" value={d.tally.absent} context={`${d.tally.half_day} half day`} icon={AlertTriangle} tone="text-red-700 bg-red-50" />
          <KpiCard label="Missed some periods" value={d.tally.partial} context="present but skipped" icon={Clock} tone="text-amber-800 bg-amber-50" />
          <KpiCard label="Not marked" value={d.tally.not_marked} context={`of ${d.students.length}`} icon={Users} />
        </div>
        <Panel title={`${d.section.label} · ${nice(d.date)}`} subtitle="Each column is one period's report from the subject teacher. The day column combines them.">
          <div className="lx-scroll max-h-[58vh] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-[12px]">
              <thead className="sticky top-0 z-[2] bg-white">
                <tr className="text-left text-[10.5px] font-bold uppercase tracking-[0.05em] text-slate-500">
                  <th className="sticky left-0 z-[3] min-w-[200px] border-b border-lx-border bg-white px-2 py-2">Learner</th>
                  {d.periods.map((p: any) => <th key={p.period} className="min-w-[92px] border-b border-lx-border px-1.5 py-2 text-center">
                    <div className="text-lx-navy">P{p.period} · {p.subject}</div><div className="font-medium normal-case text-slate-500">{p.teacher}</div>
                    <div className={cn("mt-1 inline-block rounded px-1.5 py-[1px] text-[10px] normal-case", p.status === "Sent" ? "bg-emerald-50 text-emerald-700" : p.status === "Draft" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-500")}>{p.status === "Sent" ? `received ${p.sent_at?.slice(11, 16) || ""}` : p.status === "Draft" ? "draft" : "not received"}</div></th>)}
                  <th className="min-w-[120px] border-b border-lx-border px-2 py-2">Day</th>
                </tr>
              </thead>
              <tbody>{d.students.map((s: any) => (
                <tr key={s.id}>
                  <td className="sticky left-0 z-[1] border-b border-lx-border bg-white px-2 py-1.5"><span className="mr-2 inline-block w-6 text-right font-bold tabular-nums text-slate-400">{s.roll_no}</span><span className="font-semibold text-lx-navy">{s.name}</span></td>
                  {d.periods.map((p: any) => { const x = stOf(s.periods[p.period]); return <td key={p.period} className="border-b border-lx-border px-1 py-1 text-center">{x ? <span className={cn("inline-flex h-6 min-w-[28px] items-center justify-center rounded text-[11px] font-bold", x.cell)}>{x.short}</span> : <span className="text-slate-300">–</span>}</td>; })}
                  <td className={cn("border-b border-lx-border px-2 py-1.5 font-semibold", s.day === "Absent" ? "text-red-700" : s.day === "Half-day" ? "text-orange-700" : s.day.startsWith("Present (") ? "text-amber-800" : s.day === "Not marked" ? "text-slate-400" : "text-emerald-700")}>{s.day}{s.missed.length ? <div className="text-[10.5px] font-normal">missed P{s.missed.join(", P")}</div> : null}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Submit the day report" subtitle="Goes to the Principal and the attendance office, end of the school day.">
          {msg && <div className="mb-3"><Banner tone={msg.tone}>{msg.text}</Banner></div>}
          {rep && <div className="mb-3"><Banner tone="success">Submitted {rep.submitted_at} by {rep.class_teacher_name}{rep.register_filled ? " · daily register filled" : ""}. You can submit again after a late period report — it replaces this one.</Banner></div>}
          <Field label="Note for the Principal (optional)"><textarea className={cn(inputCls, "h-20 py-2")} value={note} onChange={(e) => setNote(e.target.value.slice(0, 1000))} placeholder="e.g. Two learners left early for a district sports trial (P6–P7)." /></Field>
          <label className="mt-2 flex items-start gap-2 text-[12.5px] text-lx-navy"><input type="checkbox" className="mt-0.5" checked={fill} onChange={(e) => setFill(e.target.checked)} />
            <span>Also fill today&apos;s daily class register from these reports{d.register_marked ? " — it is already marked, so it will be left as it is" : " (only when every learner is marked in at least one period)"}.</span></label>
          <div className="mt-3 flex justify-end"><Button icon={Send} disabled={busy || !d.received} onClick={submit}>{busy ? "Submitting…" : rep ? "Submit again" : "Submit to Principal & attendance office"}</Button></div>
        </Panel>
      </>}
    </div>
  );
}

function OfficeReports({ date }: { date: string }) {
  const Q = useApi<any>(`/api/academics/desk/office?date=${date}`, [date]);
  const [open, setOpen] = React.useState<any | null>(null);
  const d = Q.data;
  if (Q.loading && !d) return <LoadingSkeleton rows={6} />;
  if (Q.error) return <ErrorState message={Q.error} onRetry={Q.reload} />;
  const rows: any[] = d?.rows || [];
  const sum = rows.reduce((a, r) => { const t = r.summary?.tally; if (t) { a.p += t.present + t.late; a.a += t.absent; a.h += t.half_day; } return a; }, { p: 0, a: 0, h: 0 });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <KpiCard label="Classes reported" value={`${d.submitted}/${d.total}`} context={nice(date)} icon={Building2} />
        <KpiCard label="Present" value={sum.p} context="in reported classes" icon={CheckCircle2} tone="text-emerald-700 bg-emerald-50" />
        <KpiCard label="Absent" value={sum.a} context={`${sum.h} half day`} icon={AlertTriangle} tone="text-red-700 bg-red-50" />
        <KpiCard label="Waiting" value={d.total - d.submitted} context="no day report yet" icon={Clock} tone="text-amber-800 bg-amber-50" />
      </div>
      <Panel title="Day reports from class teachers">
        <div className="lx-scroll overflow-auto">
          <table className="w-full text-[12.5px]">
            <thead><tr className="border-b border-lx-border text-left text-[10.5px] font-bold uppercase tracking-[0.05em] text-slate-500"><th className="px-2 py-2">Class</th><th className="px-2 py-2">Class teacher</th><th className="px-2 py-2">Periods in</th><th className="px-2 py-2">Present</th><th className="px-2 py-2">Absent</th><th className="px-2 py-2">Half day</th><th className="px-2 py-2">Status</th><th /></tr></thead>
            <tbody>{rows.map((r) => { const t = r.summary?.tally; return (
              <tr key={r.id} className="border-b border-lx-border">
                <td className="px-2 py-2 font-semibold text-lx-navy">{r.label}</td><td className="px-2 py-2 text-slate-600">{r.class_teacher || "—"}</td><td className="px-2 py-2 tabular-nums">{r.periods_received}</td>
                <td className="px-2 py-2 tabular-nums">{t ? t.present + t.late : "—"}</td><td className="px-2 py-2 tabular-nums text-red-700">{t ? t.absent : "—"}</td><td className="px-2 py-2 tabular-nums">{t ? t.half_day : "—"}</td>
                <td className="px-2 py-2">{r.submitted ? <StatusChip status="Submitted" /> : <StatusChip status="Pending" />}</td>
                <td className="px-2 py-2 text-right">{r.submitted && <Button size="sm" variant="ghost" onClick={() => setOpen(r)}>View</Button>}</td>
              </tr>); })}</tbody>
          </table>
        </div>
      </Panel>
      {open && <Modal open onClose={() => setOpen(null)} eyebrow={`Submitted ${open.submitted_at} by ${open.by}`} title={`${open.label} · ${nice(date)}`}>
        {open.note && <Banner tone="info" title="Class teacher's note">{open.note}</Banner>}
        <div className="mt-3 text-[12.5px] font-semibold text-lx-navy">Absent, on leave or missed periods</div>
        <ul className="mt-1 divide-y divide-lx-border rounded-lg border border-lx-border text-[12.5px]">
          {(open.summary?.absentees || []).map((a: any) => <li key={a.id} className="flex justify-between px-3 py-1.5"><span>{a.roll_no}. {a.name}</span><span className="text-slate-500">{a.day}{a.missed?.length ? ` · missed P${a.missed.join(", P")}` : ""}</span></li>)}
          {!(open.summary?.absentees || []).length && <li className="px-3 py-2 text-slate-500">Everyone present.</li>}
        </ul>
        <div className="mt-3 text-[11.5px] text-slate-500">Periods: {(open.summary?.periods || []).map((p: any) => `P${p.period} ${p.subject} (${p.status === "Sent" ? "in" : "missing"})`).join(" · ")}</div>
      </Modal>}
    </div>
  );
}

/* ═══════════════════════ Teaching plan ═══════════════════════ */
const STATE_TONE: Record<string, string> = { Completed: "bg-emerald-50 text-emerald-700", "In progress": "bg-blue-50 text-blue-700", Behind: "bg-red-50 text-red-700", "Not started": "bg-slate-100 text-slate-600" };
export function TeachingPlanView() {
  const n = useApp((s) => s.navigate);
  const scope = useApi<any>("/api/academics/desk/scope");
  const subjects = useApi<any>(scope.data?.leader ? "/api/curriculum/teacher/sections" : null, [scope.data?.leader]);
  const [pair, setPair] = React.useState<string>("");
  const leader = !!scope.data?.leader;
  const pairs: { key: string; label: string; section_id: number; subject_id: number }[] = React.useMemo(() =>
    scope.data && !scope.data.leader ? scope.data.pairs.map((p: any) => ({ key: `${p.section_id}:${p.subject_id}`, label: p.label, section_id: p.section_id, subject_id: p.subject_id })) : [], [scope.data]);
  const [lSec, setLSec] = React.useState<number | null>(null); const [lSub, setLSub] = React.useState<number | null>(null);
  React.useEffect(() => { if (!pair && pairs.length) setPair(pairs[0].key); }, [pairs, pair]);
  React.useEffect(() => { if (leader && !lSec && scope.data?.sections?.length) { const g10 = scope.data.sections.find((x: any) => /Grade 8/.test(x.label)) || scope.data.sections[0]; setLSec(g10.id); } }, [leader, scope.data, lSec]);
  React.useEffect(() => { if (leader && !lSub && subjects.data?.subjects?.length) setLSub((subjects.data.subjects.find((x: any) => /social/i.test(x.name)) || subjects.data.subjects[0]).id); }, [leader, subjects.data, lSub]);
  const cur = leader ? (lSec && lSub ? { key: `${lSec}:${lSub}`, label: "", section_id: lSec, subject_id: lSub } : undefined) : pairs.find((p) => p.key === pair);
  const P = useApi<any>(cur ? `/api/academics/desk/plan?section_id=${cur.section_id}&subject_id=${cur.subject_id}` : null, [cur?.key]);
  const [upd, setUpd] = React.useState<any | null>(null); const [edit, setEdit] = React.useState<any | null>(null);
  const d = P.data;
  const print = () => {
    if (!d) return;
    const row = (t: any) => `<tr><td>${esc(t.term)}</td><td style="text-align:left">${esc(t.chapter)}</td><td style="text-align:left">${esc(t.title)}</td><td>${t.planned_periods}</td><td>${t.periods_used}</td><td>${esc(t.target_start || "")} – ${esc(t.target_end || "")}</td><td>${esc(t.state)}</td></tr>`;
    const nx = d.next_week.topics.map((t: any) => `<li><b>${esc(t.title)}</b> (${esc(t.chapter)}) — ${t.periods_next_week} period(s) · ${esc(t.reason)}</li>`).join("");
    printDocumentHtml(`<!doctype html><html><head><meta charset="utf-8"><title>Teaching plan</title><style>body{font-family:Inter,Arial,sans-serif;color:#0B1020;margin:28px}h1{font-size:18px;margin:0}h2{font-size:14px;margin:18px 0 6px}p,li{font-size:12px;color:#3D4A6B}table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #CBD3E1;padding:4px 6px;text-align:center}th{background:#EEF1F8}</style></head><body>
      <h1>Teaching plan — ${esc(d.section.label)} · ${esc(d.subject.name)}</h1><p>Session ${esc(d.academic_year)} · as of ${esc(nice(d.date))} · ${d.weekly_periods} periods a week</p>
      <p>Covered ${d.totals.coverage_pct}% of planned periods (expected by now ${d.totals.expected_pct}%) · ${d.totals.completed} completed · ${d.totals.in_progress} in progress · ${d.totals.behind} behind · ${d.totals.not_started} not started${d.totals.weeks_to_finish != null ? ` · about ${d.totals.weeks_to_finish} week(s) of teaching left` : ""}</p>
      <h2>Next week (${esc(nice(d.next_week.from))} – ${esc(nice(d.next_week.to))})</h2><ul>${nx || "<li>Nothing left to teach — revision and assessment.</li>"}</ul>
      <h2>Syllabus</h2><table><thead><tr><th>Term</th><th>Chapter</th><th>Topic</th><th>Planned</th><th>Used</th><th>Target</th><th>Status</th></tr></thead><tbody>${d.topics.map(row).join("")}</tbody></table></body></html>`, `Teaching plan ${d.section.label} ${d.subject.name}`);
  };
  return (
    <div className="space-y-4">
      <Hero title="My Teaching Plan" icon={BookOpenCheck} subtitle="The syllabus for each class you teach: what is covered, what is behind and what to prepare for next week."
        action={d && <Button variant="outline" size="sm" icon={Printer} onClick={print}>Print plan</Button>} />
      {scope.loading && !scope.data ? <LoadingSkeleton rows={4} /> : !pairs.length && !leader ? <Panel title="Teaching plan"><EmptyState title="No classes on your timetable" description="Your classes and subjects come from the Smart Timetable and subject allocation." /></Panel> : <>
        <div className="flex flex-wrap items-end gap-3">
          {leader ? <>
            <label className="w-48"><span className="mb-1 block text-[11px] font-semibold text-slate-500">Class</span>
              <select className={inputCls} value={lSec ?? ""} onChange={(e) => setLSec(Number(e.target.value))}>{(scope.data?.sections || []).map((x: any) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
            <label className="w-56"><span className="mb-1 block text-[11px] font-semibold text-slate-500">Subject</span>
              <select className={inputCls} value={lSub ?? ""} onChange={(e) => setLSub(Number(e.target.value))}>{(subjects.data?.subjects || []).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          </> : <label className="w-80"><span className="mb-1 block text-[11px] font-semibold text-slate-500">Class and subject</span>
            <select className={inputCls} value={pair} onChange={(e) => setPair(e.target.value)}>{pairs.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>}
          {d && <span className="pb-2 text-[12px] text-slate-500">{d.weekly_periods} period{d.weekly_periods === 1 ? "" : "s"} a week · session {d.academic_year}</span>}
        </div>
        {P.loading && !d ? <LoadingSkeleton rows={6} /> : P.error ? <ErrorState message={P.error} onRetry={P.reload} /> : d && <>
          {!d.topics.length ? <Panel title={`${d.section.label} · ${d.subject.name}`}><EmptyState title="No syllabus topics yet for this subject" description="Add the chapters and topics you will teach — they drive your weekly plan." action={<Button icon={Plus} onClick={() => setEdit({ new: true })}>Add a topic</Button>} /></Panel> : <>
            <div className="grid gap-3 sm:grid-cols-4">
              <KpiCard label="Covered" value={`${d.totals.coverage_pct}%`} context={`expected by now ${d.totals.expected_pct}%`} icon={CheckCircle2} tone={d.totals.coverage_pct >= d.totals.expected_pct - 5 ? "text-emerald-700 bg-emerald-50" : "text-red-700 bg-red-50"} />
              <KpiCard label="Topics completed" value={`${d.totals.completed}/${d.totals.topics}`} context={`${d.totals.in_progress} in progress`} icon={BookOpenCheck} />
              <KpiCard label="Behind schedule" value={d.totals.behind} context="past their target date" icon={AlertTriangle} tone={d.totals.behind ? "text-red-700 bg-red-50" : "text-emerald-700 bg-emerald-50"} />
              <KpiCard label="Teaching left" value={d.totals.weeks_to_finish != null ? `${d.totals.weeks_to_finish} wk` : "—"} context={`at ${d.weekly_periods} periods a week`} icon={CalendarRange} />
            </div>
            <Panel title={`Prepare for next week · ${nice(d.next_week.from)} – ${nice(d.next_week.to)}`} subtitle={`${d.next_week.periods} of ${d.weekly_periods} periods planned. Scheduled topics come first, then the earliest unfinished ones.`}
              actions={<Button size="sm" variant="soft" icon={NotebookPen} onClick={() => n("academics", "lesson-plan")}>Open Lesson Planning</Button>}>
              {d.next_week.topics.length ? <ol className="grid gap-2 md:grid-cols-2">{d.next_week.topics.map((t: any, i: number) => (
                <li key={t.id} className="flex gap-3 rounded-xl border border-lx-border p-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lx-soft text-[12px] font-bold text-lx-primary">{i + 1}</span>
                  <div className="min-w-0"><div className="text-[13.5px] font-bold text-lx-navy">{t.title}</div><div className="text-[12px] text-slate-500">{t.chapter} · {t.periods_next_week} period{t.periods_next_week === 1 ? "" : "s"} · {t.planned_periods - t.periods_used} left of {t.planned_periods}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5"><span className={cn("rounded px-1.5 py-[1px] text-[10.5px] font-bold", t.reason === "Catch-up" ? "bg-red-50 text-red-700" : t.reason === "Scheduled" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600")}>{t.reason}</span>
                      {t.lesson_plan ? <span className="rounded bg-emerald-50 px-1.5 py-[1px] text-[10.5px] font-bold text-emerald-700">Lesson plan ready</span> : <span className="rounded bg-amber-50 px-1.5 py-[1px] text-[10.5px] font-bold text-amber-800">No lesson plan yet</span>}</div></div>
                </li>))}</ol> : <EmptyState title="Every topic is complete" description="Use next week for revision, practice papers and assessment." />}
            </Panel>
          </>}
          {d.topics.length > 0 && <Panel title="Syllabus and coverage" subtitle="Update what you taught, or edit a topic's periods and target dates for your subject."
            actions={<Button size="sm" variant="outline" icon={Plus} onClick={() => setEdit({ new: true })}>Add topic</Button>}>
            <div className="lx-scroll overflow-auto">
              <table className="w-full text-[12.5px]">
                <thead><tr className="border-b border-lx-border text-left text-[10.5px] font-bold uppercase tracking-[0.05em] text-slate-500"><th className="px-2 py-2">Term</th><th className="px-2 py-2">Chapter · topic</th><th className="px-2 py-2 text-center">Periods</th><th className="px-2 py-2">Target</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Last update</th><th /></tr></thead>
                <tbody>{d.topics.map((t: any) => (
                  <tr key={t.id} className="border-b border-lx-border align-top">
                    <td className="px-2 py-2 text-slate-500">{t.term}</td>
                    <td className="px-2 py-2"><div className="font-semibold text-lx-navy">{t.title}</div><div className="text-[11.5px] text-slate-500">{t.chapter}</div></td>
                    <td className="px-2 py-2 text-center tabular-nums"><b>{t.periods_used}</b><span className="text-slate-400">/{t.planned_periods}</span><div className="mx-auto mt-1 h-1.5 w-16 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full", t.state === "Completed" ? "bg-emerald-500" : t.state === "Behind" ? "bg-red-500" : "bg-blue-500")} style={{ width: `${Math.min(100, (t.periods_used / Math.max(1, t.planned_periods)) * 100)}%` }} /></div></td>
                    <td className="whitespace-nowrap px-2 py-2 text-[11.5px] text-slate-600">{t.target_start ? `${t.target_start.slice(5)} → ${t.target_end?.slice(5) || ""}` : "—"}</td>
                    <td className="px-2 py-2"><span className={cn("rounded-full px-2 py-[2px] text-[11px] font-bold", STATE_TONE[t.state])}>{t.state}</span></td>
                    <td className="px-2 py-2 text-[11.5px] text-slate-500">{t.last_update || "—"}{t.remarks ? <div className="max-w-[200px] truncate" title={t.remarks}>{t.remarks}</div> : null}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right"><Button size="sm" variant="soft" onClick={() => setUpd(t)}>Update</Button> <Button size="sm" variant="ghost" icon={Pencil} aria-label={`Edit ${t.title}`} onClick={() => setEdit(t)} /></td>
                  </tr>))}</tbody>
              </table>
            </div>
          </Panel>}
        </>}
      </>}
      {upd && d && <ProgressModal t={upd} sectionId={d.section.id} onClose={() => setUpd(null)} onSaved={() => { setUpd(null); P.reload(); }} />}
      {edit && d && <TopicModal t={edit} gradeId={d.section.grade_id} subjectId={d.subject.id} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); P.reload(); }} />}
    </div>
  );
}

function ProgressModal({ t, sectionId, onClose, onSaved }: { t: any; sectionId: number; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = React.useState({ status: t.state === "Completed" ? "Completed" : "In Progress", periods_used: t.periods_used, remarks: "" });
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  return <Modal open onClose={onClose} eyebrow="Update coverage" title={t.title}
    footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} icon={Save} onClick={async () => { setBusy(true); setErr(""); try { await api("/api/academics/desk/plan/progress", { method: "POST", body: JSON.stringify({ topic_id: t.id, section_id: sectionId, ...f }) }); onSaved(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>Save</Button></>}>
    {err && <Banner tone="danger">{err}</Banner>}
    <div className="mt-2 grid gap-3 sm:grid-cols-2">
      <Field label="Status"><select className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{["In Progress", "Completed", "At Risk", "Delayed", "Planned"].map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label={`Periods used (planned ${t.planned_periods})`}><input type="number" min={0} max={99} className={inputCls} value={f.periods_used} onChange={(e) => setF({ ...f, periods_used: Number(e.target.value) })} /></Field>
    </div>
    <div className="mt-3"><Field label="Remarks"><textarea className={cn(inputCls, "h-20 py-2")} value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value.slice(0, 500) })} placeholder="e.g. Finished with a map activity; class test next week." /></Field></div>
  </Modal>;
}
function TopicModal({ t, gradeId, subjectId, onClose, onSaved }: { t: any; gradeId: number; subjectId: number; onClose: () => void; onSaved: () => void }) {
  const isNew = !!t.new;
  const [f, setF] = React.useState({ title: t.title || "", chapter: t.chapter || "", planned_periods: t.planned_periods || 4, target_start: t.target_start || "", target_end: t.target_end || "", term: t.term || "Term 1" });
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setBusy(true); setErr("");
    try {
      if (isNew) await api("/api/academics/desk/topics", { method: "POST", body: JSON.stringify({ ...f, grade_id: gradeId, subject_id: subjectId }) });
      else await api(`/api/academics/desk/topics/${t.id}`, { method: "PATCH", body: JSON.stringify(f) });
      onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return <Modal open onClose={onClose} eyebrow={isNew ? "Add to the syllabus" : "Edit topic"} title={isNew ? "New topic" : t.title}
    footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || f.title.trim().length < 2} icon={Save} onClick={save}>{isNew ? "Add topic" : "Save"}</Button></>}>
    {err && <Banner tone="danger">{err}</Banner>}
    <p className="mb-3 text-[12px] text-slate-500">This changes the syllabus for every section of this grade in your subject, so colleagues teaching the same subject see it too.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Topic" required><input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <Field label="Chapter"><input className={inputCls} value={f.chapter} onChange={(e) => setF({ ...f, chapter: e.target.value })} /></Field>
      {isNew && <Field label="Term"><select className={inputCls} value={f.term} onChange={(e) => setF({ ...f, term: e.target.value })}><option>Term 1</option><option>Term 2</option><option>Final</option></select></Field>}
      <Field label="Planned periods"><input type="number" min={1} max={60} className={inputCls} value={f.planned_periods} onChange={(e) => setF({ ...f, planned_periods: Number(e.target.value) })} /></Field>
      <Field label="Target start"><input type="date" className={inputCls} value={f.target_start} onChange={(e) => setF({ ...f, target_start: e.target.value })} /></Field>
      <Field label="Target end"><input type="date" className={inputCls} value={f.target_end} onChange={(e) => setF({ ...f, target_end: e.target.value })} /></Field>
    </div>
  </Modal>;
}

/* ═══════════════════════ All-classes timetable ═══════════════════════ */
const HUES = ["#EEF2FF:#3730A3", "#ECFDF5:#047857", "#FEF3C7:#92400E", "#FCE7F3:#9D174D", "#E0F2FE:#075985", "#F3E8FF:#6B21A8", "#FFE4E6:#9F1239", "#ECFCCB:#3F6212", "#FFEDD5:#9A3412", "#E2E8F0:#334155", "#CCFBF1:#115E59", "#FEF9C3:#854D0E"];
const hue = (id: number) => { const [bg, fg] = HUES[(id || 0) % HUES.length].split(":"); return { background: bg, color: fg }; };
const short = (s?: string) => { const x = String(s || ""); if (x.length <= 10) return x; const w = x.split(/[\s&]+/).filter(Boolean); return w.length > 1 ? w.map((y) => y[0]).join("").toUpperCase().slice(0, 4) : x.slice(0, 8); };
export function AllClassesTimetable() {
  const [grade, setGrade] = React.useState<string>("");
  const Q = useApi<any>(`/api/timetable/all-classes${grade ? `?grade_id=${grade}` : ""}`, [grade]);
  const [mode, setMode] = React.useState<"day" | "week">("day");
  const todayName = new Date().toLocaleDateString("en-GB", { weekday: "long" });
  const [day, setDay] = React.useState<string>("");
  const [teacher, setTeacher] = React.useState("");
  const d = Q.data;
  const days: string[] = d?.days || [];
  const theDay = day || (days.includes(todayName) ? todayName : days[0]) || "Monday";
  const periods: any[] = d?.periods || [];
  const tq = teacher.trim().toLowerCase();
  const hit = (s: any) => tq && String(s?.teacher || "").toLowerCase().includes(tq);
  const teacherLoad = tq && d ? d.sections.reduce((a: number, s: any) => a + s.slots.filter((x: any) => hit(x) && (mode === "week" || x.day === theDay)).length, 0) : 0;
  const printIt = () => {
    if (!d) return;
    const rows = d.sections.map((s: any) => `<tr><th style="text-align:left">${esc(s.label)}</th>${periods.map((p) => { const x = s.slots.find((y: any) => y.day === theDay && y.period === p.period); return `<td>${x ? `<b>${esc(x.subject)}</b><br><small>${esc(x.teacher || "")}</small>` : ""}</td>`; }).join("")}</tr>`).join("");
    printDocumentHtml(`<!doctype html><html><head><meta charset="utf-8"><title>All classes</title><style>body{font-family:Inter,Arial,sans-serif;margin:20px}h1{font-size:16px}table{border-collapse:collapse;width:100%;font-size:9.5px}th,td{border:1px solid #CBD3E1;padding:3px 4px;text-align:center;vertical-align:top}thead th{background:#EEF1F8}@page{size:landscape}</style></head><body><h1>All-classes timetable — ${esc(theDay)}</h1><table><thead><tr><th>Class</th>${periods.map((p) => `<th>P${p.period}<br><small>${esc(p.start_time)}–${esc(p.end_time)}</small></th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></body></html>`, `All-classes timetable ${theDay}`);
  };
  return (
    <Panel title="All classes at a glance" subtitle="Every class's timetable on one screen — for coordinators checking balance, cover and clashes."
      actions={<Button size="sm" variant="outline" icon={Printer} onClick={printIt} disabled={!d}>Print {theDay}</Button>}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select className={cn(inputCls, "h-8 w-40 text-[12.5px]")} value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="Grade"><option value="">All grades</option>{(d?.grades || []).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        <div className="inline-flex rounded-lg border border-lx-border p-0.5">
          <button onClick={() => setMode("day")} className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-semibold", mode === "day" ? "bg-lx-navy text-white" : "text-slate-600")}><Rows3 className="h-3.5 w-3.5" />One day, all classes</button>
          <button onClick={() => setMode("week")} className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-semibold", mode === "week" ? "bg-lx-navy text-white" : "text-slate-600")}><LayoutGrid className="h-3.5 w-3.5" />Whole week per class</button>
        </div>
        {mode === "day" && <div className="inline-flex flex-wrap gap-1">{days.map((x) => <button key={x} onClick={() => setDay(x)} className={cn("rounded-md border px-2 py-1 text-[12px] font-semibold", x === theDay ? "border-lx-primary bg-lx-soft text-lx-primary" : "border-lx-border text-slate-600")}>{x.slice(0, 3)}</button>)}</div>}
        <div className="relative ml-auto w-56"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input className={cn(inputCls, "h-8 pl-8 text-[12.5px]")} value={teacher} onChange={(e) => setTeacher(e.target.value)} placeholder="Highlight a teacher" /></div>
      </div>
      {tq && <div className="mb-2 text-[12px] text-slate-600">{teacherLoad} period{teacherLoad === 1 ? "" : "s"} for “{teacher}” {mode === "day" ? `on ${theDay}` : "this week"}.</div>}
      {d?.clashes?.length > 0 && <div className="mb-3"><Banner tone="warn" title={`${d.clashes.length} teacher clash${d.clashes.length === 1 ? "" : "es"}`}>{d.clashes.slice(0, 6).map((c: any) => `${c.teacher} · ${c.day} P${c.period}`).join(" · ")}</Banner></div>}
      {Q.loading && !d ? <LoadingSkeleton rows={8} /> : Q.error ? <ErrorState message={Q.error} onRetry={Q.reload} /> : !d?.sections.length ? <EmptyState title="No classes found" /> : mode === "day" ? (
        <div className="lx-scroll max-h-[70vh] overflow-auto rounded-xl border border-lx-border">
          <table className="w-full border-separate border-spacing-0 text-[11.5px]">
            <thead className="sticky top-0 z-[2]"><tr>
              <th className="sticky left-0 z-[3] min-w-[110px] border-b border-r border-lx-border bg-[#F6F8FC] px-2 py-2 text-left text-[10.5px] font-bold uppercase text-slate-500">Class</th>
              {periods.map((p) => <th key={p.period} className="min-w-[108px] border-b border-lx-border bg-[#F6F8FC] px-1.5 py-1.5 text-center"><div className="text-[11.5px] font-bold text-lx-navy">P{p.period}</div><div className="text-[10px] font-medium text-slate-500">{p.start_time}–{p.end_time}</div></th>)}
            </tr></thead>
            <tbody>{d.sections.map((s: any) => (
              <tr key={s.id}>
                <th className="sticky left-0 z-[1] border-b border-r border-lx-border bg-white px-2 py-1 text-left"><div className="text-[12px] font-bold text-lx-navy">{s.label}</div><div className="text-[10px] font-normal text-slate-500">{s.class_teacher || ""}</div></th>
                {periods.map((p) => { const x = s.slots.find((y: any) => y.day === theDay && y.period === p.period); return (
                  <td key={p.period} className="border-b border-lx-border p-0.5">{x ? <div className={cn("rounded-md px-1.5 py-1", tq && !hit(x) && "opacity-30", hit(x) && "ring-2 ring-lx-primary")} style={hue(x.subject_id)} title={`${x.subject} · ${x.teacher || "no teacher"}`}>
                    <div className="truncate font-bold">{short(x.subject)}</div><div className="truncate text-[10px] opacity-80">{x.teacher || "—"}</div></div> : <div className="h-9 rounded-md bg-slate-50" />}</td>); })}
              </tr>))}</tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {d.sections.map((s: any) => (
            <div key={s.id} className="rounded-xl border border-lx-border p-2.5">
              <div className="mb-1.5 flex items-baseline justify-between"><span className="text-[13px] font-bold text-lx-navy">{s.label}</span><span className="text-[11px] text-slate-500">{s.filled} periods · {s.class_teacher || "no class teacher"}</span></div>
              <table className="w-full table-fixed border-separate border-spacing-0.5 text-[10px]">
                <thead><tr><th className="w-9" />{periods.map((p) => <th key={p.period} className="font-semibold text-slate-500">P{p.period}</th>)}</tr></thead>
                <tbody>{days.map((dy) => <tr key={dy}><th className="text-left font-semibold text-slate-500">{dy.slice(0, 3)}</th>
                  {periods.map((p) => { const x = s.slots.find((y: any) => y.day === dy && y.period === p.period); return <td key={p.period} title={x ? `${x.subject} · ${x.teacher || ""}` : ""}>{x ? <div className={cn("truncate rounded px-0.5 py-0.5 text-center font-bold", tq && !hit(x) && "opacity-30", hit(x) && "ring-1 ring-lx-primary")} style={hue(x.subject_id)}>{short(x.subject).slice(0, 5)}</div> : <div className="h-4 rounded bg-slate-50" />}</td>; })}</tr>)}</tbody>
              </table>
            </div>))}
        </div>
      )}
    </Panel>
  );
}
