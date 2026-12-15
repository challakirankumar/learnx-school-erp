"use client";
import { DLOC } from "@/lib/school/locale";
// Staff 360+ — the full record of a staff member or bus driver: personal bio,
// contacts and emergency details, today's classes, workload, attendance, leave,
// documents checklist (with verification), login management (reset password,
// change login email / role, sign out everywhere) and, for transport staff,
// licence + vehicle compliance, route, stops, riders and trips.
import * as React from "react";
import {
  Phone, Mail, KeyRound, Pencil, ShieldCheck, Ban, LogOut, UserCog, FileCheck2, FileX2, CalendarCheck, Clock,
  BookOpen, Users, Bus, MapPin, AlertTriangle, CheckCircle2, Save, Copy, IdCard, Briefcase, HeartPulse, Route,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api, INR } from "@/lib/school/api";
import { Panel, Button, Modal, Field, inputCls, EmptyState, KpiCard, StatusChip, Banner, useApi, LoadingSkeleton, ErrorState, TabBar, DataTable } from "../shared";
import { cn } from "@/lib/utils";
import { EditableCard, BLOOD } from "../edit-kit";

type Any = Record<string, any>;
const initials = (n?: string) => (n || "?").split(" ").map(x => x[0]).slice(0, 2).join("").toUpperCase();
const fmtD = (d?: string | null) => (d ? new Date(d.replace(" ", "T")).toLocaleDateString(DLOC(), { day: "numeric", month: "short", year: "numeric" }) : "—");

/* ---------- hero with actions (used by EmployeeProfile) ---------- */
export function StaffHero({ id, onChanged }: { id: number; onChanged?: () => void }) {
  const q = useApi<Any>(`/api/staff/${id}/profile360`, [id]);
  const [dlg, setDlg] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<{ tone: "success" | "danger"; t: string } | null>(null);
  const [secret, setSecret] = React.useState<string | null>(null);
  if (q.loading && !q.data) return <LoadingSkeleton rows={3} />;
  if (q.error && !q.data) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data!, u = d.user, ex = d.extras || {};
  const login = async (body: Any, ok: string) => {
    setMsg(null);
    try { const r = await api<Any>(`/api/staff/${id}/login`, { method: "POST", body: JSON.stringify(body) }); if (r.temp_password) setSecret(r.temp_password); setMsg({ tone: "success", t: ok }); q.reload(); onChanged?.(); }
    catch (e: any) { setMsg({ tone: "danger", t: e.message }); }
  };
  const status = async (s: string) => {
    try { await api(`/api/staff/users/${id}/status`, { method: "POST", body: JSON.stringify({ status: s }) }); setMsg({ tone: "success", t: `Account ${s.toLowerCase()}.` }); q.reload(); onChanged?.(); }
    catch (e: any) { setMsg({ tone: "danger", t: e.message }); }
  };
  const docsOk = d.documents.filter((x: Any) => x.on_file).length;
  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-[20px] bg-gradient-to-r from-[#0B1020] via-[#1B2B6E] to-[#263FA8] px-5 py-5 text-white shadow-[0_14px_36px_rgba(11,16,32,0.30)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            {ex.photo ? <img src={ex.photo} alt={u.name} className="h-16 w-16 rounded-full border-2 border-white/40 object-cover" />
              : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15 text-[20px] font-bold">{initials(u.name)}</span>}
            <div>
              <h1 className="text-[22px] font-bold leading-tight">{u.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-white/85">
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold">{u.employee_code || u.employee_id || `#${u.id}`}</span>
                <span>{u.designation || u.role}{u.department ? ` · ${u.department}` : ""}</span><span className="text-white/60">{u.branch}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-[11.5px] text-white/70">
                <span>{u.email}</span>{u.phone && <span>{u.phone}</span>}{u.joined_at && <span>Joined {fmtD(u.joined_at)}{d.service_years != null ? ` · ${d.service_years} yrs` : ""}</span>}
              </div>
            </div>
          </div>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-bold", u.status === "Active" ? "bg-[#18A957]" : "bg-red-500")}><span className="h-2 w-2 rounded-full bg-white" />{String(u.status).toUpperCase()}</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/20 pt-4">
          {u.phone && <a href={`tel:${u.phone.replace(/\s/g, "")}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/95 px-3 text-[12.5px] font-semibold text-lx-navy"><Phone className="h-4 w-4" />Call</a>}
          <a href={`mailto:${u.email}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><Mail className="h-4 w-4" />Email</a>
          <button onClick={() => setDlg("edit")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><Pencil className="h-4 w-4" />Edit bio data</button>
          <button onClick={() => login({ mode: "reset" }, "Password reset — signed out of all devices.")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><KeyRound className="h-4 w-4" />Reset password</button>
          <button onClick={() => setDlg("login")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><UserCog className="h-4 w-4" />Login email & role</button>
          <button onClick={() => login({ mode: "signout" }, "Signed out of all devices.")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><LogOut className="h-4 w-4" />Sign out everywhere</button>
          {u.status === "Active"
            ? <button onClick={() => status("Suspended")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#D65E6A]/25 px-3 text-[12.5px] font-semibold text-[#ffd0d6] hover:bg-[#D65E6A]/40"><Ban className="h-4 w-4" />Suspend</button>
            : <button onClick={() => status("Active")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><ShieldCheck className="h-4 w-4" />Re-activate</button>}
        </div>
      </div>
      {msg && <Banner tone={msg.tone}>{msg.t}</Banner>}
      {secret && <Banner tone="info" title="One-time password — share securely; it will not be shown again">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">Login <b>{u.email}</b> · Password <code className="rounded bg-white px-2 py-0.5 font-bold">{secret}</code>
          <Button size="sm" variant="outline" icon={Copy} onClick={() => navigator.clipboard?.writeText(secret)}>Copy</Button><Button size="sm" variant="ghost" onClick={() => setSecret(null)}>Hide</Button></div></Banner>}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <KpiCard label="Attendance this month" value={d.attendance.total ? `${d.attendance.rate}%` : "—"} icon={CalendarCheck} tone="bg-emerald-50 text-lx-positive" context={d.attendance.total ? `${d.attendance.present} present · ${d.attendance.leave || 0} leave · ${d.attendance.absent || 0} absent` : "No register yet"} />
        <KpiCard label="Periods / week" value={d.periods_per_week} icon={BookOpen} context={d.subjects.length ? d.subjects.join(", ") : "Non-teaching"} />
        <KpiCard label="Class teacher of" value={d.class_teacher_of.length ? d.class_teacher_of.map((c: Any) => `${c.grade} ${c.section}`).join(", ") : "—"} icon={Users} tone="bg-cyan-50 text-cyan-700" context={d.class_teacher_of.length ? `${d.class_teacher_of.reduce((t: number, c: Any) => t + c.students, 0)} students` : "No homeroom"} />
        <KpiCard label="Leave available" value={d.leave_balances.length ? d.leave_balances.reduce((t: number, b: Any) => t + (b.entitled - b.used), 0) : "—"} icon={Clock} tone="bg-amber-50 text-lx-attention" context={d.leave_balances.map((b: Any) => `${b.code} ${b.entitled - b.used}`).join(" · ") || "No balances"} />
        <KpiCard label="Documents" value={`${docsOk}/${d.documents.length}`} icon={FileCheck2} tone="bg-violet-50 text-lx-ai" context={docsOk < d.documents.length ? `${d.documents.length - docsOk} missing` : "All on file"} />
      </div>
      {dlg === "edit" && <EditStaffDialog d={d} id={id} onClose={() => setDlg(null)} onDone={() => { setDlg(null); setMsg({ tone: "success", t: "Bio data saved." }); q.reload(); onChanged?.(); }} />}
      {dlg === "login" && <LoginDialog u={u} onClose={() => setDlg(null)} onSubmit={async (b, t) => { await login(b, t); setDlg(null); }} />}
    </div>
  );
}

/* ---------- full bio + today (Overview tab) ---------- */
const STAFF_EDITORS = ["School Admin", "Principal", "Registrar", "HR Manager"];
const sel = (xs: string[]) => xs.map(v => ({ value: v, label: v }));

// Bio data edits in place: personal details live in staff_extras, employment in
// employee_profiles and name/phone/branch on the login — HR, payroll, timetable and
// the staff directory all read those rows, so a change shows up everywhere.
export function StaffBio({ id }: { id: number }) {
  const q = useApi<Any>(`/api/staff/${id}/profile360`, [id]);
  const me = useApp(s => s.user) as any;
  if (q.loading && !q.data) return <LoadingSkeleton rows={4} />;
  if (!q.data) return null;
  const d = q.data, u = d.user, ex = d.extras || {};
  const canEdit = STAFF_EDITORS.includes(me?.role) && d.private_visible;
  const patch = (body: Any) => api(`/api/staff/${id}/profile360`, { method: "PATCH", body: JSON.stringify(body) }).then(q.reload);
  return (
    <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr] lg:col-span-2">
      <div className="space-y-4">
        <EditableCard title="Personal details" canEdit={canEdit} values={{ ...ex, phone: u.phone, name: u.name }}
          onSave={c => { const { name, phone, ...rest } = c; return patch({ ...(name !== undefined ? { name } : {}), ...(phone !== undefined ? { phone } : {}), extras: rest }); }} fields={[
            { key: "name", label: "Full name", required: true }, { key: "dob", label: "Date of birth", type: "date", render: v => v ? fmtD(v) : "—" },
            { key: "gender", label: "Gender", type: "select", options: sel(["Male", "Female", "Other"]) }, { key: "blood_group", label: "Blood group", type: "select", options: BLOOD },
            { key: "marital_status", label: "Marital status", type: "select", options: sel(["Single", "Married", "Widowed", "Divorced"]) },
            { key: "phone", label: "Mobile", type: "tel" }, { key: "personal_email", label: "Personal email", type: "email" },
            { key: "languages", label: "Languages" }, { key: "skills", label: "Skills" },
            { key: "aadhaar", label: "Aadhaar", hidden: !d.private_visible, render: v => v ? "•••• " + String(v).slice(-4) : "—" },
          ]} />
        <EditableCard title="Address & emergency contact" canEdit={canEdit} values={{ ...ex, address: ex.address || u.p_address }}
          onSave={c => patch({ extras: c })} fields={[
            { key: "address", label: "Address", type: "textarea", full: true }, { key: "city", label: "City" },
            { key: "emergency_name", label: "Emergency contact" }, { key: "emergency_relation", label: "Relation" }, { key: "emergency_phone", label: "Emergency phone", type: "tel" },
          ]} />
        <EditableCard title="Employment" canEdit={canEdit} values={{ ...u }}
          onSave={c => { const { branch, ...rest } = c; return patch({ ...(branch !== undefined ? { branch } : {}), profile: rest }); }} fields={[
            { key: "employee_code", label: "Employee code", readOnly: true, render: (v, all) => v || all.employee_id || "—" },
            { key: "department", label: "Department", readOnly: true }, { key: "designation", label: "Designation", readOnly: true, hint: "Change through Promotions & Role" },
            { key: "role", label: "Role (login)", readOnly: true }, { key: "branch", label: "Branch" },
            { key: "employment_type", label: "Employment type", type: "select", options: sel(["Permanent", "Probation", "Contract", "Part-time", "Visiting", "Intern"]) },
            { key: "joined_at", label: "Joined", type: "date", render: v => v ? fmtD(v) : "—" }, { key: "qualification", label: "Qualification" },
            { key: "experience_years", label: "Experience (years)", type: "number" },
            { key: "onboarding_stage", label: "Onboarding", readOnly: true },
            { key: "last_pay", label: "Last payslip", readOnly: true, render: () => d.last_pay ? `${d.last_pay.period} · ${INR(d.last_pay.net)} net` : d.private_visible ? "—" : "Restricted" },
          ]} />
      </div>
      <div className="space-y-4">
        <Panel title={`Today · ${d.today.day}`} subtitle="Classes on the timetable">
          {d.today.classes.length ? <ul className="space-y-1.5">{d.today.classes.map((c: Any) => (
            <li key={c.period} className="flex items-center gap-2 rounded-lg border border-lx-border px-3 py-1.5 text-[12px]"><span className="w-20 shrink-0 font-bold tabular-nums text-lx-primary">{c.start_time}–{c.end_time}</span><span className="font-semibold text-lx-navy">{c.subject}</span><span className="ml-auto text-slate-500">{c.grade} {c.section} · P{c.period}</span></li>))}</ul>
            : <EmptyState title="No classes today" icon={BookOpen} />}
        </Panel>
        <Panel title="Recent activity in LearnX">
          {d.activity.length ? <ul className="space-y-1 text-[11.5px]">{d.activity.map((a: Any, i: number) => <li key={i} className="flex justify-between gap-2"><span className="text-lx-navy">{a.action.replace(/_/g, " ").toLowerCase()} <span className="text-slate-400">{a.entity}</span></span><span className="shrink-0 text-slate-400">{fmtD(a.created_at)}</span></li>)}</ul>
            : <EmptyState title="No recorded activity" icon={Clock} />}
          {d.logins?.length > 0 && <div className="mt-2 text-[11px] text-slate-500">Last sign-in {fmtD(d.logins[0].created_at)}</div>}
        </Panel>
      </div>
    </div>
  );
}

/* ---------- documents checklist ---------- */
export function StaffDocuments({ id }: { id: number }) {
  const q = useApi<Any>(`/api/staff/${id}/profile360`, [id]);
  const [edit, setEdit] = React.useState<Any | null>(null);
  if (q.loading && !q.data) return <LoadingSkeleton rows={4} />;
  if (!q.data) return null;
  const docs: Any[] = q.data.documents;
  return (
    <Panel title="Document vault" subtitle="Checklist of what HR must hold — tap to record or verify" className="lg:col-span-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {docs.map(doc => {
          const exp = doc.expiry && doc.expiry < new Date().toISOString().slice(0, 10);
          return (
            <button key={doc.doc_type} onClick={() => setEdit(doc)} className="flex items-center justify-between rounded-xl border border-lx-border px-3.5 py-2.5 text-left hover:border-[#B9C8EA]">
              <span className="flex items-center gap-2 text-[12.5px] font-medium text-lx-navy">{doc.on_file ? <FileCheck2 className="h-4 w-4 text-emerald-600" /> : <FileX2 className="h-4 w-4 text-red-500" />}{doc.doc_type}</span>
              <span className={cn("text-[11.5px] font-semibold", !doc.on_file ? "text-red-600" : exp ? "text-red-600" : doc.verified ? "text-emerald-700" : "text-amber-700")}>
                {!doc.on_file ? "Missing" : exp ? `Expired ${fmtD(doc.expiry)}` : doc.verified ? "Verified" : "On file · not verified"}{doc.on_file && doc.expiry && !exp ? ` · till ${fmtD(doc.expiry)}` : ""}
              </span>
            </button>
          );
        })}
      </div>
      {edit && <DocDialog id={id} doc={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); q.reload(); }} />}
    </Panel>
  );
}
function DocDialog({ id, doc, onClose, onDone }: { id: number; doc: Any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = React.useState<Any>({ doc_type: doc.doc_type, number: "", expiry: doc.expiry || "", verified: !!doc.verified, note: "" });
  const [err, setErr] = React.useState("");
  const save = async () => { try { await api(`/api/staff/${id}/documents`, { method: "POST", body: JSON.stringify(f) }); onDone(); } catch (e: any) { setErr(e.message); } };
  return (
    <Modal open onClose={onClose} title={doc.doc_type} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Save} onClick={save}>Save</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Document number"><input className={inputCls} value={f.number} onChange={e => setF({ ...f, number: e.target.value })} /></Field>
        <Field label="Valid till"><input type="date" className={inputCls} value={f.expiry} onChange={e => setF({ ...f, expiry: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Note"><input className={inputCls} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field></div>
        <label className="flex items-center gap-2 text-[12.5px]"><input type="checkbox" checked={f.verified} onChange={e => setF({ ...f, verified: e.target.checked })} /> Original seen and verified</label>
      </div>
    </Modal>
  );
}

function EditStaffDialog({ d, id, onClose, onDone }: { d: Any; id: number; onClose: () => void; onDone: () => void }) {
  const u = d.user, ex = d.extras || {};
  const [b, setB] = React.useState<Any>({ name: u.name || "", phone: u.phone || "", branch: u.branch || "" });
  const [p, setP] = React.useState<Any>({ qualification: u.qualification || "", experience_years: u.experience_years ?? "", employment_type: u.employment_type || "", joined_at: u.joined_at || "" });
  const [e, setE] = React.useState<Any>({ dob: ex.dob || "", gender: ex.gender || "", blood_group: ex.blood_group || "", marital_status: ex.marital_status || "", personal_email: ex.personal_email || "",
    address: ex.address || u.p_address || "", city: ex.city || "", emergency_name: ex.emergency_name || "", emergency_relation: ex.emergency_relation || "", emergency_phone: ex.emergency_phone || "",
    aadhaar: ex.aadhaar || "", languages: ex.languages || "", skills: ex.skills || "" });
  const [err, setErr] = React.useState("");
  const save = async () => { setErr(""); try { await api(`/api/staff/${id}/profile360`, { method: "PATCH", body: JSON.stringify({ ...b, profile: p, extras: e }) }); onDone(); } catch (x: any) { setErr(x.message); } };
  const I = (o: Any, set: (v: Any) => void, k: string, l: string, type = "text") => <Field label={l}><input type={type} className={inputCls} value={o[k]} onChange={ev => set({ ...o, [k]: ev.target.value })} /></Field>;
  const S = (o: Any, set: (v: Any) => void, k: string, l: string, opts: string[]) => <Field label={l}><select className={inputCls} value={o[k]} onChange={ev => set({ ...o, [k]: ev.target.value })}><option value="">—</option>{opts.map(x => <option key={x}>{x}</option>)}</select></Field>;
  return (
    <Modal open onClose={onClose} title={`Edit bio data — ${u.name}`} wide footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Save} onClick={save}>Save</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <h4 className="mt-1 text-[12px] font-bold uppercase tracking-wide text-slate-400">Identity & contact</h4>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        {I(b, setB, "name", "Full name")}{I(b, setB, "phone", "Mobile")}{I(e, setE, "personal_email", "Personal email")}
        {I(e, setE, "dob", "Date of birth", "date")}{S(e, setE, "gender", "Gender", ["Female", "Male", "Other"])}{S(e, setE, "blood_group", "Blood group", ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])}
        {S(e, setE, "marital_status", "Marital status", ["Single", "Married", "Other"])}{I(e, setE, "aadhaar", "Aadhaar")}{I(e, setE, "languages", "Languages")}
        <div className="sm:col-span-2">{I(e, setE, "address", "Address")}</div>{I(e, setE, "city", "City")}
        {I(e, setE, "emergency_name", "Emergency contact")}{I(e, setE, "emergency_relation", "Relation")}{I(e, setE, "emergency_phone", "Emergency phone")}
      </div>
      <h4 className="mt-4 text-[12px] font-bold uppercase tracking-wide text-slate-400">Employment</h4>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        {I(p, setP, "qualification", "Qualification")}{I(p, setP, "experience_years", "Experience (years)", "number")}{S(p, setP, "employment_type", "Employment type", ["Permanent", "Contract", "Probation", "Part-time", "Visiting"])}
        {I(p, setP, "joined_at", "Joined on", "date")}{S(b, setB, "branch", "Branch", ["All HQ", "HQ", "North Campus"])}{I(e, setE, "skills", "Skills")}
      </div>
    </Modal>
  );
}

function LoginDialog({ u, onClose, onSubmit }: { u: Any; onClose: () => void; onSubmit: (b: Any, t: string) => void }) {
  const [email, setEmail] = React.useState(u.email);
  const [role, setRole] = React.useState(u.role);
  const ROLES = ["Teacher", "HOD", "School Admin", "Principal", "Registrar", "Accounts", "HR Manager", "Transport Manager", "Auditor", "Co-ordinator", "Nurse", "Librarian"];
  return (
    <Modal open onClose={onClose} title="Login email & role" eyebrow="Changing the role signs the person out" footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        <div className="flex items-end gap-2"><div className="flex-1"><Field label="Login email"><input className={inputCls} value={email} onChange={e => setEmail(e.target.value)} /></Field></div>
          <Button variant="soft" onClick={() => onSubmit({ mode: "email", email }, "Login email changed.")} disabled={email === u.email}>Save email</Button></div>
        <div className="flex items-end gap-2"><div className="flex-1"><Field label="Role (what they can access)"><select className={inputCls} value={role} onChange={e => setRole(e.target.value)}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></Field></div>
          <Button variant="soft" onClick={() => onSubmit({ mode: "role", role }, `Role changed to ${role}.`)} disabled={role === u.role}>Save role</Button></div>
      </div>
    </Modal>
  );
}

/* ================= transport staff list + driver 360 ================= */
export function TransportStaffList() {
  const navigate = useApp(s => s.navigate);
  const q = useApi<Any>("/api/staff/drivers");
  if (q.loading && !q.data) return <LoadingSkeleton rows={5} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data!;
  return (
    <div className="space-y-4">
      <DataTable rows={d.drivers} rowKey={r => r.id} onRowClick={r => navigate("staff", "driver", { id: r.id }, r.name)} columns={[
        { key: "name", label: "Driver", render: r => <span className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-50 text-[10px] font-bold text-amber-700">{initials(r.name)}</span><span><span className="font-medium">{r.name}</span><span className="block text-[11px] text-slate-400">{r.employee_code} · {r.mobile}</span></span></span> },
        { key: "route", label: "Route", render: r => <span>{r.route || "—"}<span className="block text-[11px] text-slate-400">{r.bus_no || ""} {r.vehicle_reg ? `· ${r.vehicle_reg}` : ""}</span></span> },
        { key: "licence_expiry", label: "Licence till", render: r => fmtD(r.licence_expiry) },
        { key: "alerts", label: "Compliance", render: r => r.alerts?.length ? <span className="text-[11.5px] font-semibold text-red-600">{r.alerts.join(" · ")}</span> : <span className="text-[11.5px] text-emerald-700">All valid</span> },
        { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
      ]} empty={<EmptyState title="No drivers on record" icon={Bus} />} />
      {d.attendants.length > 0 && (
        <Panel title="Bus attendants">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{d.attendants.map((a: Any, i: number) => (
            <div key={i} className="rounded-lg border border-lx-border px-3 py-2 text-[12px]"><b className="text-lx-navy">{a.name}</b><div className="text-[11px] text-slate-500">{a.code} · {a.route} · {a.bus_no}{a.phone ? ` · ${a.phone}` : ""}</div></div>))}</div>
        </Panel>
      )}
    </div>
  );
}

export function DriverProfile({ id }: { id: number }) {
  const q = useApi<Any>(`/api/staff/drivers/${id}`, [id]);
  const navigate = useApp(s => s.navigate);
  const [tab, setTab] = React.useState("overview");
  const [edit, setEdit] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  if (q.loading && !q.data) return <LoadingSkeleton rows={6} />;
  if (q.error && !q.data) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data!, dr = d.driver, x = d.extras || {};
  const bad = d.compliance.filter((c: Any) => c.state !== "ok");
  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-[20px] bg-gradient-to-r from-[#0B1020] via-[#1B2B6E] to-[#263FA8] px-5 py-5 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-400/25 text-[20px] font-bold">{initials(dr.name)}</span>
            <div>
              <h1 className="text-[22px] font-bold">{dr.name}</h1>
              <div className="mt-1 flex flex-wrap gap-2 text-[12.5px] text-white/85"><span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold">{dr.employee_code}</span><span>Bus driver · {d.route ? `${d.route.code} ${d.route.name}` : "No route"}</span></div>
              <div className="mt-1 text-[11.5px] text-white/70">{dr.mobile} · {dr.vehicle_type || ""} {dr.vehicle_reg ? `· ${dr.vehicle_reg}` : ""}{x.experience_years ? ` · ${x.experience_years} yrs driving` : ""}</div>
            </div>
          </div>
          <span className={cn("rounded-full px-3 py-1 text-[11.5px] font-bold", bad.some((c: Any) => c.state === "expired") ? "bg-red-500" : bad.length ? "bg-amber-500" : "bg-[#18A957]")}>{bad.some((c: Any) => c.state === "expired") ? "COMPLIANCE EXPIRED" : bad.length ? "RENEWAL DUE" : "FULLY COMPLIANT"}</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/20 pt-4">
          {dr.mobile && <a href={`tel:${dr.mobile.replace(/\s/g, "")}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/95 px-3 text-[12.5px] font-semibold text-lx-navy"><Phone className="h-4 w-4" />Call</a>}
          <button onClick={() => setEdit(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><Pencil className="h-4 w-4" />Edit details</button>
          <button onClick={() => navigate("operations", "transport", undefined, "Transport")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><Route className="h-4 w-4" />Open transport</button>
        </div>
      </div>
      {msg && <Banner tone="success">{msg}</Banner>}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label="Students on route" value={d.riders.length} icon={Users} />
        <KpiCard label="Stops" value={d.stops.length} icon={MapPin} tone="bg-cyan-50 text-cyan-700" context={d.route ? `${d.route.start_time || ""}–${d.route.end_time || ""}` : ""} />
        <KpiCard label="Licence valid till" value={<span className="text-[15px]">{fmtD(x.licence_expiry)}</span>} icon={IdCard} tone="bg-violet-50 text-lx-ai" context={x.licence_no || ""} />
        <KpiCard label="Last fuel fill" value={<span className="text-[15px]">{dr.last_fill_litres ? `${dr.last_fill_litres} L` : "—"}</span>} icon={Bus} tone="bg-amber-50 text-lx-attention" context={dr.last_fill_date ? `${fmtD(dr.last_fill_date)} · odo ${dr.last_odometer}` : ""} />
      </div>
      <TabBar value={tab} onChange={setTab} tabs={[{ key: "overview", label: "Bio data & compliance" }, { key: "route", label: "Route & stops" }, { key: "riders", label: "Students", count: d.riders.length }, { key: "trips", label: "Trips & incidents" }]} />
      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Driver bio data">
            <dl className="grid grid-cols-2 gap-3 text-[12.5px]">
              {[["Employee code", dr.employee_code], ["Mobile", dr.mobile], ["Date of birth", x.dob ? fmtD(x.dob) : null], ["Joined", x.joined_at ? fmtD(x.joined_at) : null], ["Experience", x.experience_years ? `${x.experience_years} years` : null],
                ["Licence no.", x.licence_no], ["Licence class", x.licence_class], ["Badge no.", x.badge_no], ["Police verification", x.police_verified_on ? fmtD(x.police_verified_on) : null], ["Emergency phone", x.emergency_phone], ["Training", x.training], ["Address", x.address]].map(([k, v]) => (
                <div key={k as string}><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</dt><dd className="mt-0.5 font-medium text-lx-navy">{(v as string) || "—"}</dd></div>))}
            </dl>
          </Panel>
          <Panel title="Licence & vehicle compliance" subtitle={d.vehicle ? `${d.vehicle.code || ""} · ${d.vehicle.reg} · ${d.vehicle.capacity || "—"} seats` : "No vehicle linked"}>
            <ul className="space-y-1.5">{d.compliance.map((c: Any) => (
              <li key={c.item} className={cn("flex items-center justify-between rounded-lg border px-3 py-2 text-[12.5px]", c.state === "expired" || c.state === "missing" ? "border-red-200 bg-red-50" : c.state === "due" ? "border-amber-200 bg-amber-50" : "border-lx-border")}>
                <span className="flex items-center gap-2 font-medium text-lx-navy">{c.state === "ok" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}{c.item}</span>
                <span className={cn("text-[11.5px] font-semibold", c.state === "ok" ? "text-emerald-700" : c.state === "due" ? "text-amber-700" : "text-red-600")}>{c.state === "missing" ? "Not recorded" : `${c.state === "expired" ? "Expired" : c.state === "due" ? "Renew by" : "Valid till"} ${fmtD(c.date)}`}</span>
              </li>))}</ul>
          </Panel>
        </div>
      )}
      {tab === "route" && (
        <Panel title={d.route ? `${d.route.code} · ${d.route.name}` : "Route"} subtitle={d.route ? `${d.route.start_point || ""} → ${d.route.destination || ""} · attendant ${d.route.attendant_name || "—"}` : undefined}>
          {d.stops.length ? <ol className="relative ml-2 border-l-2 border-dashed border-[#C8D2EA] pl-4">{d.stops.map((s: Any) => (
            <li key={s.id} className="relative mb-2"><span className="absolute -left-[25px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-lx-primary text-[8px] font-bold text-white">{s.seq}</span>
              <div className="flex flex-wrap items-baseline gap-2 text-[12.5px]"><b className="text-lx-navy">{s.name}</b><span className="text-slate-500">{s.landmark || ""}</span><span className="ml-auto tabular-nums text-lx-primary">{s.pickup_time || "—"} / {s.drop_time || "—"}</span></div></li>))}</ol>
            : <EmptyState title="No stops recorded" icon={MapPin} />}
        </Panel>
      )}
      {tab === "riders" && (
        <Panel title="Students on this route">
          <DataTable rows={d.riders} rowKey={r => r.id} onRowClick={r => navigate("students", "profile", { id: r.id }, r.name)} columns={[
            { key: "name", label: "Student" }, { key: "grade", label: "Class", render: r => `${r.grade} ${r.section}` }, { key: "stop", label: "Stop" }, { key: "direction", label: "Direction" },
          ]} empty={<EmptyState title="No students allotted" icon={Users} />} />
        </Panel>
      )}
      {tab === "trips" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Recent trips">
            {d.trips.length ? <ul className="space-y-1.5 text-[12px]">{d.trips.map((t: Any) => <li key={t.id} className="flex justify-between rounded-lg border border-lx-border px-3 py-1.5"><span className="font-semibold text-lx-navy">{t.kind} trip</span><span className="text-slate-500">{fmtD(t.started_at)} · {t.status}</span></li>)}</ul>
              : <EmptyState title="No trips logged" icon={Bus} />}
          </Panel>
          <Panel title="Incidents">
            {d.incidents.length ? <ul className="space-y-1.5 text-[12px]">{d.incidents.map((i: Any) => <li key={i.id} className="rounded-lg border border-lx-border px-3 py-1.5"><b className="text-lx-navy">{i.kind}</b> <span className="text-slate-500">· {i.severity} · {i.status} · {fmtD(i.created_at)}</span><div className="text-lx-ink">{i.description}</div></li>)}</ul>
              : <EmptyState title="No incidents on record" icon={ShieldCheck} />}
          </Panel>
        </div>
      )}
      {edit && <EditDriverDialog d={d} onClose={() => setEdit(false)} onDone={() => { setEdit(false); setMsg("Driver details saved."); q.reload(); }} />}
    </div>
  );
}
function EditDriverDialog({ d, onClose, onDone }: { d: Any; onClose: () => void; onDone: () => void }) {
  const dr = d.driver, x = d.extras || {};
  const [b, setB] = React.useState<Any>({ name: dr.name || "", mobile: dr.mobile || "", vehicle_reg: dr.vehicle_reg || "", vehicle_type: dr.vehicle_type || "", status: dr.status || "Active" });
  const [e, setE] = React.useState<Any>({ licence_no: x.licence_no || "", licence_class: x.licence_class || "", licence_expiry: x.licence_expiry || "", badge_no: x.badge_no || "", police_verified_on: x.police_verified_on || "",
    medical_fit_until: x.medical_fit_until || "", dob: x.dob || "", address: x.address || "", emergency_phone: x.emergency_phone || "", joined_at: x.joined_at || "", experience_years: x.experience_years ?? "", training: x.training || "" });
  const [err, setErr] = React.useState("");
  const save = async () => { try { await api(`/api/staff/drivers/${dr.id}`, { method: "PATCH", body: JSON.stringify({ ...b, extras: e }) }); onDone(); } catch (x2: any) { setErr(x2.message); } };
  const I = (o: Any, set: (v: Any) => void, k: string, l: string, type = "text") => <Field label={l}><input type={type} className={inputCls} value={o[k]} onChange={ev => set({ ...o, [k]: ev.target.value })} /></Field>;
  return (
    <Modal open onClose={onClose} title={`Edit driver — ${dr.name}`} wide footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Save} onClick={save}>Save</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        {I(b, setB, "name", "Name")}{I(b, setB, "mobile", "Mobile")}{I(e, setE, "dob", "Date of birth", "date")}
        {I(b, setB, "vehicle_reg", "Vehicle reg.")}{I(b, setB, "vehicle_type", "Vehicle type")}
        <Field label="Status"><select className={inputCls} value={b.status} onChange={ev => setB({ ...b, status: ev.target.value })}>{["Active", "On leave", "Inactive"].map(s => <option key={s}>{s}</option>)}</select></Field>
        {I(e, setE, "licence_no", "Licence no.")}{I(e, setE, "licence_class", "Licence class")}{I(e, setE, "licence_expiry", "Licence valid till", "date")}
        {I(e, setE, "badge_no", "Badge no.")}{I(e, setE, "police_verified_on", "Police verified on", "date")}{I(e, setE, "medical_fit_until", "Medically fit until", "date")}
        {I(e, setE, "joined_at", "Joined on", "date")}{I(e, setE, "experience_years", "Experience (years)", "number")}{I(e, setE, "emergency_phone", "Emergency phone")}
        <div className="sm:col-span-2">{I(e, setE, "address", "Address")}</div>{I(e, setE, "training", "Training")}
      </div>
    </Modal>
  );
}


