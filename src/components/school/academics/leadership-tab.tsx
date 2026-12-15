"use client";
/* Smart Timetable → Class teachers & HODs. Admin and Principal allot a class teacher (and co-class teacher) to
 * each grade-section, a head of department (and deputy) to each subject, and a head to each school department.
 * Everyone else sees who leads what. */
import * as React from "react";
import { UserCheck, Crown, Building2, History, Wand2, Search, Check, AlertTriangle, Loader2 } from "lucide-react";
import { api } from "@/lib/school/api";
import { KpiCard, Panel, EmptyState, ErrorState, LoadingSkeleton, useApi } from "@/components/school/shared";
import { cn } from "@/lib/utils";

type P = { id: number; name: string; role: string; subjects: string[]; class_of: string[]; hod_of: string[]; periods: number };

function PersonSelect({ value, people, onChange, disabled, placeholder = "— Not assigned —", hint, label }:
  { value: number | null; people: P[]; onChange: (id: number | null) => void; disabled?: boolean; placeholder?: string; hint?: (p: P) => string; label: string }) {
  const teachers = people.filter(p => p.role === "Teacher" || p.role === "HOD"); const others = people.filter(p => !(p.role === "Teacher" || p.role === "HOD"));
  const opt = (p: P) => <option key={p.id} value={p.id}>{p.name}{hint ? ` · ${hint(p)}` : ""}</option>;
  return (
    <select aria-label={label} disabled={disabled} value={value ?? ""} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
      className="h-9 w-full min-w-0 rounded-lg border border-lx-border bg-white px-2 text-[12.5px] text-lx-navy focus:border-lx-primary focus:outline-none disabled:bg-slate-50 disabled:text-slate-500">
      <option value="">{placeholder}</option>
      <optgroup label="Teaching staff">{teachers.map(opt)}</optgroup>
      {others.length > 0 && <optgroup label="Leadership & office">{others.map(opt)}</optgroup>}
    </select>
  );
}

export function LeadershipTab({ flash }: { flash: (m: string) => void }) {
  const Q = useApi<any>("/api/academics/leadership");
  const [view, setView] = React.useState<"ct" | "hod" | "dept" | "log">("ct");
  const [grade, setGrade] = React.useState("All"); const [q, setQ] = React.useState("");
  const [busy, setBusy] = React.useState<string>("");
  if (Q.loading && !Q.data) return <LoadingSkeleton rows={8} />;
  if (Q.error) return <ErrorState message={Q.error} onRetry={Q.reload} />;
  const d = Q.data; const people: P[] = d.people; const st = d.stats; const edit = d.can_edit;
  const grades = ["All", ...Array.from(new Set<string>(d.sections.map((s: any) => s.grade)))];

  const call = async (key: string, path: string, body: any, method = "PUT") => {
    setBusy(key);
    try { const r = await api<any>(path, { method, body: JSON.stringify(body) }); flash(r.message); Q.reload(); }
    catch (e: any) {
      if (/already class teacher/i.test(e.message) && confirm(e.message)) { try { const r = await api<any>(path, { method, body: JSON.stringify({ ...body, move: true }) }); flash(r.message); Q.reload(); } catch (e2: any) { flash(e2.message); } }
      else flash(e.message);
    } finally { setBusy(""); }
  };
  const ql = q.trim().toLowerCase();
  const sections = d.sections.filter((s: any) => (grade === "All" || s.grade === grade) && (!ql || `${s.grade} ${s.section} ${s.class_teacher || ""} ${s.co_teacher || ""}`.toLowerCase().includes(ql)));
  const byGrade: Record<string, any[]> = {}; for (const s of sections) (byGrade[s.grade] ||= []).push(s);
  const subjects = d.subjects.filter((s: any) => !ql || `${s.name} ${s.hod || ""} ${s.category}`.toLowerCase().includes(ql));
  const cats: Record<string, any[]> = {}; for (const s of subjects) (cats[s.category || "Other"] ||= []).push(s);

  const VIEWS = [
    { k: "ct", label: "Class teachers", icon: UserCheck, n: `${st.with_ct}/${st.sections}` },
    { k: "hod", label: "Subject HODs", icon: Crown, n: `${st.with_hod}/${st.subjects}` },
    { k: "dept", label: "Department heads", icon: Building2, n: `${st.with_head}/${st.departments}` },
    { k: "log", label: "Change log", icon: History, n: String(d.history.length) },
  ] as const;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Sections with a class teacher" value={`${st.with_ct} / ${st.sections}`} icon={UserCheck} context={st.with_ct < st.sections ? `${st.sections - st.with_ct} need one` : "All covered"} />
        <KpiCard label="Subjects with an HOD" value={`${st.with_hod} / ${st.subjects}`} icon={Crown} tone="text-amber-700 bg-amber-50" context={st.with_hod < st.subjects ? `${st.subjects - st.with_hod} without a head` : "All covered"} />
        <KpiCard label="Departments with a head" value={`${st.with_head} / ${st.departments}`} icon={Building2} tone="text-emerald-700 bg-emerald-50" />
        <KpiCard label="Teachers leading two classes" value={st.double_ct} icon={AlertTriangle} tone={st.double_ct ? "text-red-700 bg-red-50" : "text-slate-600 bg-slate-100"} context="Should be 0" />
      </div>

      <Panel className="[&>div]:p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-lx-border px-4 py-3">
          {VIEWS.map(v => (
            <button key={v.k} onClick={() => { setView(v.k); setQ(""); }} className={cn("inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold", view === v.k ? "bg-[#6D28D9] text-white" : "text-slate-600 hover:bg-slate-100")}>
              <v.icon className="h-4 w-4" />{v.label}<span className={cn("rounded-full px-1.5 text-[10.5px]", view === v.k ? "bg-white/20" : "bg-slate-100")}>{v.n}</span></button>))}
          <span className="flex-1" />
          {view !== "log" && view !== "dept" && <label className="relative"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={view === "ct" ? "Search class or teacher" : "Search subject or head"} className="h-9 w-56 rounded-lg border border-lx-border pl-8 pr-2 text-[12.5px] focus:border-lx-primary focus:outline-none" /></label>}
        </div>
        {!edit && <div className="border-b border-lx-border bg-slate-50 px-4 py-2 text-[12px] text-slate-500">Only the Admin or Principal can change these allotments. You can see who leads each class and subject.</div>}

        {view === "ct" && <div className="p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1">{grades.map(g => <button key={g} onClick={() => setGrade(g)} className={cn("rounded-lg px-2.5 py-1 text-[12px] font-semibold", grade === g ? "bg-lx-navy text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>{g}</button>)}</div>
            <span className="flex-1" />
            {edit && <button disabled={busy === "auto"} onClick={() => call("auto", "/api/academics/leadership/auto-class-teachers", {}, "POST")} className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-[12.5px] font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-60">
              {busy === "auto" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}Auto-fill empty sections</button>}
          </div>
          {!sections.length ? <EmptyState title="No sections match" /> : Object.entries(byGrade).map(([g, rows]) => (
            <div key={g} className="mb-4">
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">{g}</div>
              <div className="overflow-x-auto rounded-xl border border-lx-border">
                <table className="w-full min-w-[720px] text-[12.5px]">
                  <thead><tr className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Section</th><th className="px-3 py-2">Students</th><th className="px-3 py-2">Class teacher</th><th className="px-3 py-2">Co-class teacher</th><th className="px-3 py-2">Teaches this class</th></tr></thead>
                  <tbody>{rows.map((s: any) => (
                    <tr key={s.id} className="border-t border-lx-border">
                      <td className="px-3 py-2 font-semibold text-lx-navy">{s.grade} {s.section}</td>
                      <td className="px-3 py-2 tabular-nums text-slate-600">{s.students}</td>
                      <td className="px-3 py-2"><div className="flex items-center gap-1.5"><PersonSelect label={`Class teacher of ${s.grade} ${s.section}`} disabled={!edit || !!busy} value={s.class_teacher_id} people={people}
                        hint={p => p.class_of.length ? `CT of ${p.class_of.join(", ")}` : p.subjects.slice(0, 2).join(", ") || p.role}
                        onChange={id => call(`ct${s.id}`, "/api/academics/leadership/class-teacher", { section_id: s.id, teacher_id: id })} />{busy === `ct${s.id}` && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}</div></td>
                      <td className="px-3 py-2"><PersonSelect label={`Co-class teacher of ${s.grade} ${s.section}`} disabled={!edit || !!busy} value={s.co_teacher_id} people={people} placeholder="— Optional —"
                        onChange={id => call(`co${s.id}`, "/api/academics/leadership/class-teacher", { section_id: s.id, teacher_id: s.class_teacher_id, co_teacher_id: id })} /></td>
                      <td className="px-3 py-2 text-[12px]">{!s.class_teacher_id ? <span className="font-semibold text-amber-700">Needs a class teacher</span> : s.ct_periods ? <span className="text-emerald-700"><Check className="mr-1 inline h-3.5 w-3.5" />{s.ct_periods} periods / week</span> : <span className="text-slate-500">No periods in this class yet</span>}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            </div>))}
        </div>}

        {view === "hod" && <div className="p-4">{Object.entries(cats).map(([c, rows]) => (
          <div key={c} className="mb-4">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">{c}</div>
            <div className="grid gap-2.5 md:grid-cols-2">{rows.map((s: any) => (
              <div key={s.id} className="rounded-xl border border-lx-border p-3">
                <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[13.5px] font-bold text-lx-navy">{s.name}</span>
                  <span className="text-[11.5px] text-slate-500">{s.periods} periods / week{s.teachers ? ` · ${s.teachers} teachers` : ""}</span></div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block"><span className="mb-0.5 block text-[11px] font-semibold text-slate-500">Head of department</span>
                    <PersonSelect label={`Head of ${s.name}`} disabled={!edit || !!busy} value={s.hod_id} people={people} hint={p => p.hod_of.length ? `HOD ${p.hod_of.join(", ")}` : p.subjects.slice(0, 2).join(", ") || p.role}
                      onChange={id => call(`h${s.id}`, "/api/academics/leadership/subject-hod", { subject_id: s.id, user_id: id, deputy_id: s.deputy_id })} /></label>
                  <label className="block"><span className="mb-0.5 block text-[11px] font-semibold text-slate-500">Deputy (optional)</span>
                    <PersonSelect label={`Deputy head of ${s.name}`} disabled={!edit || !!busy} value={s.deputy_id} people={people} placeholder="— Optional —"
                      onChange={id => call(`d${s.id}`, "/api/academics/leadership/subject-hod", { subject_id: s.id, user_id: s.hod_id, deputy_id: id })} /></label>
                </div>
              </div>))}</div>
          </div>))}</div>}

        {view === "dept" && <div className="grid gap-2.5 p-4 md:grid-cols-2 xl:grid-cols-3">{d.departments.map((x: any) => (
          <div key={x.id} className="rounded-xl border border-lx-border p-3">
            <div className="mb-2 flex items-center justify-between"><span className="text-[13.5px] font-bold text-lx-navy">{x.name}</span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{x.code} · {x.staff} staff</span></div>
            <PersonSelect label={`Head of ${x.name} department`} disabled={!edit || !!busy} value={x.head_id} people={people} hint={p => p.role}
              onChange={id => call(`dep${x.id}`, "/api/academics/leadership/department-head", { department_id: x.id, user_id: id })} />
          </div>))}</div>}

        {view === "log" && <div className="p-4">{!d.history.length ? <EmptyState title="No changes yet" description="Every allotment change is recorded here." /> :
          <table className="w-full text-[12.5px]"><thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1.5">When</th><th>Role</th><th>For</th><th>From</th><th>To</th><th>By</th></tr></thead>
            <tbody>{d.history.map((h: any) => <tr key={h.id} className="border-t border-lx-border"><td className="py-1.5 text-slate-500">{String(h.at).slice(0, 16)}</td><td>{({ class_teacher: "Class teacher", co_class_teacher: "Co-class teacher", subject_hod: "Subject HOD", department_head: "Department head" } as any)[h.kind] || h.kind}</td><td className="font-semibold text-lx-navy">{h.target}</td><td className="text-slate-500">{h.from_name}</td><td>{h.to_name}</td><td className="text-slate-500">{h.by_name}</td></tr>)}</tbody></table>}</div>}
      </Panel>
    </div>
  );
}
