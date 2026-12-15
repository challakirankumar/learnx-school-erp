"use client";
import { NLOC, DLOC } from "@/lib/school/locale";
// Student 360 dialogs — Student_Directory_Student360_Architecture.pdf §9–10:
// portal password & access, tabbed profile edit, promote, link sibling, issue TC,
// schedule PTM, issue commendation, message parent/class teacher, behaviour add/edit,
// log incident, documents, transport, duplicate review, bulk import.
import * as React from "react";
import {
  KeyRound, Send, ArrowUpCircle, Link2, FileWarning, CalendarClock, Award, MessageSquare,
  Upload, FileSpreadsheet, AlertTriangle, Copy, Check, ShieldAlert, Loader2, FileText, Phone,
} from "lucide-react";
import { Modal, Button, Field, inputCls, Select, TabBar, Banner, EmptyState, StatusChip } from "../shared";
import { DocPage, DocPreview } from "../doc-preview";
import { api, INR } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { useApp } from "@/lib/school/store";

type Any = Record<string, any>;

function useBusy() {
  const [busy, setBusy] = React.useState(false);
  const wrap = async (fn: () => Promise<any>, done?: string) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r && r.ok === false) throw new Error(r.error || "Request failed");
      if (done) toast({ title: done, description: r?.message || "" });
      return r;
    } catch (e: any) {
      toast({ title: "Something went wrong", description: e.message || "Please try again." });
      return null;
    } finally { setBusy(false); }
  };
  return { busy, wrap };
}

/* ============ Student Portal Password & Access (§9) ============ */
export function PortalAccessDialog({ open, onClose, student, portal, onDone }: { open: boolean; onClose: () => void; student: Any; portal?: Any; onDone: () => void }) {
  const [tab, setTab] = React.useState("link");
  const [pw, setPw] = React.useState(""); const [pw2, setPw2] = React.useState("");
  const [link, setLink] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const { busy, wrap } = useBusy();
  // portal is read via ref: onDone() reloads the 360 (new portal object identity)
  // which must NOT reset the just-generated link.
  const portalRef = React.useRef(portal);
  portalRef.current = portal;
  React.useEffect(() => { if (open) { setPw(""); setPw2(""); setLink(null); setTab(portalRef.current?.account ? "direct" : "link"); } }, [open]);
  const sendLink = async () => {
    const r = await wrap(() => api(`/api/students/${student.id}/portal-access`, { method: "POST", body: JSON.stringify({ mode: "send_link" }) }));
    if (r) { setLink(r.setup_path); onDone(); }
  };
  const setDirect = async () => {
    if (pw.length < 8) return toast({ title: "Password too short", description: "Use at least 8 characters." });
    if (pw !== pw2) return toast({ title: "Passwords do not match" });
    const r = await wrap(() => api(`/api/students/${student.id}/portal-access`, { method: "POST", body: JSON.stringify({ mode: "set_password", password: pw }) }), "Portal password set");
    if (r) { onClose(); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Portal access" title="Student Portal Password & Access"
      footer={tab === "link"
        ? <><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button icon={Send} onClick={sendLink} disabled={busy || !!link}>{link ? "Link generated" : "Send Invite Link"}</Button></>
        : <><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button icon={KeyRound} onClick={setDirect} disabled={busy}>Set Password</Button></>}>
      <div className="space-y-4">
        <div className="rounded-xl border border-lx-border bg-lx-soft/60 px-4 py-3 text-[12.5px] leading-relaxed">
          <div className="mb-1 font-semibold text-lx-navy">Guardian contact on file</div>
          <div className="text-lx-ink">{student.guardian || "—"} ({student.relation || "—"}) · {student.guardian_phone || "no phone"} · {student.guardian_email || "no email"}</div>
          <div className="mt-1.5 text-[11.5px] text-slate-500">
            {portal?.account
              ? <>Student portal account exists: <span className="font-medium text-lx-navy">{portal.account.email}</span></>
              : "No student portal account yet — a setup link lets the family create access securely."}
          </div>
        </div>
        <TabBar tabs={[{ key: "link", label: "Send Setup Link" }, { key: "direct", label: "Set Password Directly" }]} value={tab} onChange={setTab} />
        {tab === "link" ? (
          <div className="space-y-3 text-[12.5px] leading-relaxed text-lx-ink">
            <p>LearnX sends the guardian a <b>single-use setup link that expires in 48 hours</b>. The link is never displayed in logs and can be used only once.</p>
            {link && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-emerald-800"><Check className="h-3.5 w-3.5" />Setup link ready — share it with the guardian now</div>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] text-emerald-900">{link}</code>
                  <Button size="sm" variant="outline" icon={copied ? Check : Copy} onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy"}</Button>
                </div>
                <p className="mt-1.5 text-[11px] text-emerald-700">Delivery to the guardian email is logged in Communication · expires in 48 hours.</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <Banner tone="warn">Direct set needs elevated permission. The password is hashed server-side — it is never logged or shown again.</Banner>
            <Field label="New password" required hint="Minimum 8 characters. Hashed (SHA-256) before storage.">
              <input type="password" className={inputCls} value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" />
            </Field>
            <Field label="Confirm password" required error={pw2 && pw !== pw2 ? "Passwords do not match" : undefined}>
              <input type="password" className={inputCls} value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" />
            </Field>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ============ Edit Student Details — 6-tab wide modal (§9) ============ */
const EDIT_TABS = [
  { key: "identity", label: "Identity & Profile" }, { key: "academic", label: "Class & Academic" },
  { key: "family", label: "Parents & Family" }, { key: "address", label: "Address Details" },
  { key: "oldschool", label: "Old School" }, { key: "medical", label: "Medical / Health" },
];
export function EditStudentDialog({ open, onClose, student, extras, facets, initialTab, onDone }:
  { open: boolean; onClose: () => void; student: Any; extras?: Any | null; facets: Any; initialTab?: string; onDone: () => void }) {
  const [tab, setTab] = React.useState("identity");
  const [d, setD] = React.useState<Any>({});
  const { busy, wrap } = useBusy();
  React.useEffect(() => {
    if (open && student?.id) {
      setTab(initialTab && EDIT_TABS.some(t => t.key === initialTab) ? initialTab : "identity");
      setD({
        first_name: student.first_name ?? "", middle_name: student.middle_name ?? "", last_name: student.last_name ?? "",
        gender: student.gender ?? "", dob: student.dob ?? "", blood_group: student.blood_group ?? "",
        social_category: student.social_category ?? "", religion: student.religion ?? "", nationality: student.nationality ?? "Indian",
        mother_tongue: student.mother_tongue ?? "", aadhaar_no: student.aadhaar_no ?? "",
        grade_id: String(student.grade_id ?? ""), section_id: String(student.section_id ?? ""), roll_no: student.roll_no ?? "",
        admission_date: student.admission_date ?? "",
        guardian: student.guardian ?? "", relation: student.relation ?? "", phone: student.guardian_phone ?? "",
        email: student.guardian_email ?? "", occupation: student.guardian_occupation ?? "",
        house_address: extras?.house_address ?? "", old_school: extras?.old_school ?? "",
        allergies: extras?.allergies ?? "", emergency_contact: extras?.emergency_contact ?? "",
      });
    }
  }, [open, student, extras]);
  const set = (k: string, v: any) => setD(p => ({ ...p, [k]: v }));
  const sections = (facets?.sections || []).filter((s: Any) => String(s.grade_id) === d.grade_id);
  const guard = () => {
    if (Object.keys(d).length && !confirm("Close without saving? Your edits will be lost.")) return false;
    return true;
  };
  const save = async () => {
    if (!d.first_name?.trim() || !d.last_name?.trim() || !d.dob || !d.guardian?.trim() || !d.phone?.trim())
      return toast({ title: "Required fields missing", description: "First & last name, DOB, guardian name and phone are required." });
    const r = await wrap(() => api(`/api/students/${student.id}/profile`, {
      method: "PATCH",
      body: JSON.stringify({
        student: { first_name: d.first_name, middle_name: d.middle_name, last_name: d.last_name, gender: d.gender, dob: d.dob,
          blood_group: d.blood_group, social_category: d.social_category, religion: d.religion, nationality: d.nationality,
          mother_tongue: d.mother_tongue, aadhaar_no: d.aadhaar_no, admission_date: d.admission_date,
          grade_id: Number(d.grade_id), section_id: Number(d.section_id), roll_no: d.roll_no === "" ? null : Number(d.roll_no) },
        guardian: { full_name: d.guardian, relation: d.relation, phone: d.phone, email: d.email, occupation: d.occupation },
        extras: { house_address: d.house_address, old_school: d.old_school, allergies: d.allergies, emergency_contact: d.emergency_contact },
      }),
    }), "Student details saved");
    if (r) { onClose(); onDone(); }
  };
  const F = (k: string, label: string, opts?: { required?: boolean; type?: string }) => (
    <Field label={label} required={opts?.required}>
      <input type={opts?.type || "text"} className={inputCls} value={d[k] ?? ""} onChange={e => set(k, e.target.value)} />
    </Field>
  );
  return (
    <Modal open={open} onClose={() => { if (guard()) onClose(); }} wide eyebrow="Edit student" title={`Edit Student Details — ${student?.name || ""}`}
      footer={<><Button variant="outline" onClick={() => { if (guard()) onClose(); }} disabled={busy}>Cancel</Button>
        <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save Student Details"}</Button></>}>
      <div className="space-y-4">
        <TabBar tabs={EDIT_TABS} value={tab} onChange={setTab} />
        {tab === "identity" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {F("first_name", "First name", { required: true, })}{F("middle_name", "Middle name")}{F("last_name", "Last name", { required: true, })}
            <Field label="Gender" required><Select value={d.gender ?? ""} onChange={v => set("gender", v)} placeholder="Select" options={[{ value: "M", label: "Male" }, { value: "F", label: "Female" }, { value: "O", label: "Other" }]} /></Field>
            {F("dob", "Date of birth", { required: true, type: "date", })}{F("blood_group", "Blood group")}
            <Field label="Social category"><Select value={d.social_category ?? ""} onChange={v => set("social_category", v)} placeholder="Select" options={["General", "OBC", "SC", "ST", "EWS"].map(x => ({ value: x, label: x }))} /></Field>
            {F("religion", "Religion")}{F("mother_tongue", "Mother tongue")}
            {F("nationality", "Nationality")}{F("aadhaar_no", "Aadhaar number")}
          </div>
        )}
        {tab === "academic" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Grade" required>
              <Select value={d.grade_id ?? ""} onChange={v => { set("grade_id", v); set("section_id", ""); }}
                placeholder="Select grade" options={(facets?.grades || []).map((g: Any) => ({ value: String(g.id), label: g.name }))} />
            </Field>
            <Field label="Section" hint="Must belong to the selected grade">
              <Select value={d.section_id ?? ""} onChange={v => set("section_id", v)} placeholder="Select section" options={sections.map((s: Any) => ({ value: String(s.id), label: s.name }))} />
            </Field>
            {F("roll_no", "Roll number", { type: "number", })}
            {F("admission_date", "Admission date", { type: "date", })}
            <div className="rounded-lg border border-lx-border bg-lx-soft/60 px-3 py-2 text-[12px] text-lx-ink sm:col-span-2">
              Admission number <span className="font-semibold text-lx-navy">{student?.admission_no}</span> is permanent — it never changes on edit.
            </div>
          </div>
        )}
        {tab === "family" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {F("guardian", "Guardian full name", { required: true, })}
            <Field label="Relation"><Select value={d.relation ?? ""} onChange={v => set("relation", v)} placeholder="Select" options={["Father", "Mother", "Guardian", "Grandparent", "Sibling", "Other"].map(x => ({ value: x, label: x }))} /></Field>
            {F("phone", "Guardian phone", { required: true, })}{F("email", "Guardian email")}
            {F("occupation", "Occupation")}
          </div>
        )}
        {tab === "address" && (
          <div className="space-y-3">
            <Field label="House / residential address" hint="Printed on the ID card as House Address">
              <textarea className={inputCls + " min-h-[72px]"} value={d.house_address ?? ""} onChange={e => set("house_address", e.target.value)} />
            </Field>
            <div className="rounded-lg border border-lx-border bg-lx-soft/60 px-3 py-2 text-[12px] text-lx-ink">Campus: <b className="text-lx-navy">{student?.campus}</b></div>
          </div>
        )}
        {tab === "oldschool" && (
          <Field label="Previous school (name · year · board)" hint="Shown on transfer documents">
            <textarea className={inputCls + " min-h-[72px]"} value={d.old_school ?? ""} onChange={e => set("old_school", e.target.value)} placeholder="e.g. Bright Valley School, Pune · 2022 · CBSE" />
          </Field>
        )}
        {tab === "medical" && (
          <div className="space-y-3">
            <Banner tone="warn">Medical details are access-controlled: visible to office staff and the class teacher only. Factual notes — LearnX never diagnoses.</Banner>
            <Field label="Allergies" hint="Printed on the ID card back"><input className={inputCls} value={d.allergies ?? ""} onChange={e => set("allergies", e.target.value)} placeholder="e.g. Peanut allergy" /></Field>
            <Field label="Emergency contact"><input className={inputCls} value={d.emergency_contact ?? ""} onChange={e => set("emergency_contact", e.target.value)} placeholder="Name · phone" /></Field>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ============ Promote Student to Next Grade (§9) ============ */
export function PromoteDialog({ open, onClose, student, facets, onDone }: { open: boolean; onClose: () => void; student: Any; facets: Any; onDone: () => void }) {
  const [gradeId, setGradeId] = React.useState("");
  const [sectionId, setSectionId] = React.useState("");
  const [note, setNote] = React.useState("");
  const { busy, wrap } = useBusy();
  React.useEffect(() => { if (open) { setGradeId(""); setSectionId(""); setNote(""); } }, [open]);
  const grades = (facets?.grades || []).filter((g: Any) => g.id !== student?.grade_id);
  const sections = (facets?.sections || []).filter((s: Any) => String(s.grade_id) === gradeId);
  const go = async () => {
    if (!gradeId) return toast({ title: "Target grade is required" });
    const r = await wrap(() => api(`/api/students/${student.id}/promote`, { method: "POST", body: JSON.stringify({ target_grade_id: Number(gradeId), target_section_id: sectionId ? Number(sectionId) : null, note }) }), "Promotion confirmed");
    if (r) { onClose(); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Lifecycle" title="Promote Student to Next Grade"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button icon={ArrowUpCircle} onClick={go} disabled={busy}>Confirm Promotion</Button></>}>
      <div className="space-y-3.5">
        <div className="rounded-xl border border-lx-border bg-lx-soft/60 px-4 py-3 text-[12.5px] text-lx-ink">
          Current enrollment: <b className="text-lx-navy">{student?.grade} · {student?.section}</b> · Roll {student?.roll_no ?? "—"}. Previous enrollment is preserved in the lifecycle history.
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Target grade" required>
            <Select value={gradeId} onChange={v => { setGradeId(v); setSectionId(""); }} placeholder="Select target grade" options={grades.map((g: Any) => ({ value: String(g.id), label: g.name }))} />
          </Field>
          <Field label="Target section" hint="Leave empty for the default section (assign later)">
            <Select value={sectionId} onChange={setSectionId} placeholder="Assign Later / Default Section" options={sections.map((s: Any) => ({ value: String(s.id), label: `${s.name} · ${s.grade}` }))} />
          </Field>
        </div>
        <Field label="Promotion note"><textarea className={inputCls + " min-h-[64px]"} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional note recorded on the timeline" /></Field>
      </div>
    </Modal>
  );
}

/* ============ Link Enrolled Sibling (§9) ============ */
export function SiblingDialog({ open, onClose, student, existing, onDone }: { open: boolean; onClose: () => void; student: Any; existing: Any[]; onDone: () => void }) {
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<Any[]>([]);
  const [sel, setSel] = React.useState<Any | null>(null);
  const { busy, wrap } = useBusy();
  // reset once per open (separate from the search effect so typing isn't wiped)
  React.useEffect(() => { if (open) { setQ(""); setSel(null); setResults([]); } }, [open]);
  React.useEffect(() => {
    if (!open) return;
    let live = true;
    if (q.trim().length >= 2) {
      const t = setTimeout(() => api<any>(`/api/students?search=${encodeURIComponent(q)}&limit=10&status=Active`)
        .then(r => { if (live) setResults((r.students || []).filter((s: Any) => s.id !== student?.id && !existing.some(x => x.id === s.id))); })
        .catch(() => { }), 250);
      return () => { live = false; clearTimeout(t); };
    }
    setResults([]);
    return () => { live = false; };
  }, [q, open, student, existing]);
  const link = async () => {
    if (!sel) return toast({ title: "Select an enrolled student first" });
    const r = await wrap(() => api(`/api/students/${student.id}/siblings`, { method: "POST", body: JSON.stringify({ sibling_id: sel.id }) }), "Sibling linked");
    if (r) { onClose(); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Family" title="Link Enrolled Sibling"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button icon={Link2} onClick={link} disabled={busy}>Link Sibling</Button></>}>
      <div className="space-y-3">
        <p className="text-[12.5px] leading-relaxed text-lx-ink">Select an enrolled student to link with <b className="text-lx-navy">{student?.name}</b> ({student?.admission_no}). The relationship appears on both profiles. Self-links and duplicates are rejected.</p>
        <input className={inputCls} placeholder="Search by student name or admission number…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="max-h-[240px] space-y-1.5 overflow-y-auto lx-scroll">
          {results.map(s => (
            <button key={s.id} onClick={() => setSel(s)}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-[12.5px] transition-colors ${sel?.id === s.id ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white hover:bg-lx-soft"}`}>
              <span className="min-w-0"><span className="font-semibold text-lx-navy">{s.name}</span>
                <span className="block text-[11px] text-slate-500">{s.admission_no} · {s.grade} · {s.section}</span></span>
              {sel?.id === s.id && <Check className="h-4 w-4 text-lx-primary" />}
            </button>
          ))}
          {q.length >= 2 && !results.length && <EmptyState title="No students match" description="Self and already-linked students are excluded." />}
        </div>
      </div>
    </Modal>
  );
}

/* ============ Issue Transfer Certificate (§9) ============ */
export function TcDialog({ open, onClose, student, onDone }: { open: boolean; onClose: () => void; student: Any; onDone: () => void }) {
  const [reason, setReason] = React.useState("");
  const [lastDay, setLastDay] = React.useState(new Date().toISOString().slice(0, 10));
  const [cert, setCert] = React.useState<Any | null>(null);
  const { busy, wrap } = useBusy();
  React.useEffect(() => { if (open) { setReason(""); setLastDay(new Date().toISOString().slice(0, 10)); setCert(null); } }, [open]);
  const issue = async () => {
    if (reason.trim().length < 3) return toast({ title: "TC issue reason is required" });
    const r = await wrap(() => api(`/api/students/${student.id}/tc`, { method: "POST", body: JSON.stringify({ reason, last_day: lastDay }) }), "Transfer Certificate issued");
    if (r) { setCert({ ...r.tc, tc_no: r.tc_no }); onDone(); }
  };
  const school = { name: "Silver Oak High School", line: "Affiliated to CBSE · Bengaluru" };
  return (<>
    <Modal open={open && !cert} onClose={onClose} eyebrow="Lifecycle" title="Issue Transfer Certificate (TC)"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="danger" icon={FileWarning} onClick={issue} disabled={busy}>Issue TC Certificate</Button></>}>
      <div className="space-y-3.5">
        <Banner tone="danger" title="This action is official">
          {student?.name} ({student?.admission_no}) will be marked <b>transferred</b> and an official Transfer Certificate will be generated. The request is idempotent — a second attempt is rejected.
        </Banner>
        <Field label="TC issue reason" required>
          <textarea className={inputCls + " min-h-[72px]"} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Family relocating to Pune" />
        </Field>
        <Field label="Last day of attendance"><input type="date" className={inputCls} value={lastDay} onChange={e => setLastDay(e.target.value)} /></Field>
      </div>
    </Modal>
    <DocPreview open={!!cert} onClose={() => { setCert(null); onClose(); }} title="Transfer Certificate"
      meta={[cert?.tc_no, `Issued ${new Date(cert?.issued_at || Date.now()).toLocaleDateString(DLOC())}`]}
      pages={[
        <DocPage key="tc">
          <div className="mx-auto max-w-[620px] px-6 py-2 text-center">
            <div className="text-[17px] font-bold text-[#172B55]">{school.name}</div>
            <div className="text-[10.5px] text-slate-500">{school.line}</div>
            <div className="my-3 border-y-2 border-[#172B55] py-1.5 text-[13px] font-bold tracking-[0.18em] text-[#172B55]">TRANSFER CERTIFICATE</div>
            <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-left text-[11.5px] text-slate-700">
              {[["Certificate no.", cert?.tc_no], ["Student", cert?.student], ["Admission no.", cert?.admission_no],
                ["Class at leaving", `${cert?.grade} · ${cert?.section}`], ["Date of birth", cert?.dob],
                ["Guardian", cert?.guardian], ["Last day of attendance", cert?.last_day],
                ["Reason for leaving", cert?.reason]].map(([k, v]) => (
                <div key={k as string} className="flex gap-2"><span className="w-[170px] font-semibold text-slate-500">{k}</span><span className="flex-1 font-medium text-[#172B55]">{v || "—"}</span></div>
              ))}
            </div>
            <div className="mt-4 flex items-end justify-between px-2 text-[10.5px] text-slate-600">
              <div>Issued by<br /><b className="text-[#172B55]">{cert?.issued_by}</b><br />{cert?.issued_at ? new Date(cert.issued_at).toLocaleString(NLOC()) : ""}</div>
              <div className="text-center">_____________________<br />Principal</div>
            </div>
            <p className="mt-3 text-[9px] text-slate-400">Computer-generated certificate · Silver Oak High School ERP · verify at /verify/idcard or with the school office.</p>
          </div>
        </DocPage>,
      ]}
      footerNote="Print / Save as PDF outputs ONLY the certificate. The student is already marked transferred and the lifecycle timeline carries this event." />
  </>);
}

/* ============ Schedule PTM (§10) ============ */
export function PtmDialog({ open, onClose, student, onDone }: { open: boolean; onClose: () => void; student: Any; onDone: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = React.useState({ date: "", time: "10:00", duration: "15", mode: "In-person", reason: "", venue: "School office" });
  const [outcomes, setOutcomes] = React.useState<Any[] | null>(null);
  const { busy, wrap } = useBusy();
  React.useEffect(() => { if (open) { setF({ date: "", time: "10:00", duration: "15", mode: "In-person", reason: "", venue: "School office" }); setOutcomes(null); } }, [open]);
  const book = async () => {
    if (!f.date || !f.time || f.reason.trim().length < 3) return toast({ title: "Date, time and reason are required" });
    const r = await wrap(() => api(`/api/students/${student.id}/ptm`, { method: "POST", body: JSON.stringify({ ...f, duration: Number(f.duration) }) }), "Meeting booked");
    if (r) { setOutcomes(r.outcomes); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Quick action" title="Schedule parent-teacher meeting"
      footer={outcomes ? <Button onClick={onClose}>Done</Button> : <><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button icon={CalendarClock} onClick={book} disabled={busy}>Book Meeting</Button></>}>
      {outcomes ? (
        <div className="space-y-2.5">
          <Banner tone="success" title="Meeting confirmed">A confirmed meeting is booked on the PTM calendar; a message went to the parent and class teacher, and a reminder is queued for the meeting day.</Banner>
          <div className="space-y-1.5">
            {outcomes.map((o, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                <span className="font-medium text-lx-navy">{o.to === "class_teacher" ? "Class teacher" : "Parent"} · {o.channel}</span>
                <StatusChip status={o.status === "sent" ? "Delivered" : o.status === "skipped" ? "Skipped" : o.status} />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          <p className="text-[12.5px] leading-relaxed text-lx-ink">A confirmed meeting is booked on the PTM calendar, a message goes to the parent and class teacher, and a reminder is sent on the meeting day.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" required><input type="date" min={today} className={inputCls} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field>
            <Field label="Time" required><input type="time" className={inputCls} value={f.time} onChange={e => setF({ ...f, time: e.target.value })} /></Field>
            <Field label="Duration"><Select value={f.duration} onChange={v => setF({ ...f, duration: v })} options={["10", "15", "20", "30", "45", "60"].map(x => ({ value: x, label: `${x} minutes` }))} /></Field>
            <Field label="Mode"><Select value={f.mode} onChange={v => setF({ ...f, mode: v })} options={["In-person", "Online", "Phone"].map(x => ({ value: x, label: x }))} /></Field>
          </div>
          <Field label="Reason" required><input className={inputCls} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="e.g. Term 1 progress discussion" /></Field>
          <Field label="Venue"><input className={inputCls} value={f.venue} onChange={e => setF({ ...f, venue: e.target.value })} /></Field>
        </div>
      )}
    </Modal>
  );
}

/* ============ Issue Commendation (§10) ============ */
export function CommendationDialog({ open, onClose, student, onDone }: { open: boolean; onClose: () => void; student: Any; onDone: () => void }) {
  const [f, setF] = React.useState({ points: "5", category: "Leadership", badge_title: "", note: "" });
  const { busy, wrap } = useBusy();
  React.useEffect(() => { if (open) setF({ points: "5", category: "Leadership", badge_title: "", note: "" }); }, [open]);
  const issue = async () => {
    const r = await wrap(() => api(`/api/students/${student.id}/commendation`, { method: "POST", body: JSON.stringify({ ...f, points: Number(f.points) }) }), "Commendation issued");
    if (r) { onClose(); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Quick action" title="Issue Commendation"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button icon={Award} onClick={issue} disabled={busy}>Issue Commendation</Button></>}>
      <div className="space-y-3.5">
        <p className="text-[12.5px] leading-relaxed text-lx-ink">This adds <b className="text-lx-navy">house points</b> for {student?.name} ({student?.house} house) and notifies the parent — and the class teacher when the requester is not the class teacher.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Points" required><Select value={f.points} onChange={v => setF({ ...f, points: v })} options={Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} point${i ? "s" : ""}` }))} /></Field>
          <Field label="Category" required><Select value={f.category} onChange={v => setF({ ...f, category: v })} options={["Leadership", "Academics", "Sports", "Arts", "Community Service", "Kindness", "Discipline"].map(x => ({ value: x, label: x }))} /></Field>
        </div>
        <Field label="Badge title" hint="Optional — e.g. Young Leader"><input className={inputCls} value={f.badge_title} onChange={e => setF({ ...f, badge_title: e.target.value })} /></Field>
        <Field label="Note"><textarea className={inputCls + " min-h-[56px]"} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/* ============ Behaviour note / discipline record (add + edit) ============ */
export function BehaviourDialog({ open, onClose, student, record, onDone }:
  { open: boolean; onClose: () => void; student: Any; record?: Any | null; onDone: () => void }) {
  const [f, setF] = React.useState({ kind: "behaviour", date: new Date().toISOString().slice(0, 10), description: "", action: "" });
  const { busy, wrap } = useBusy();
  React.useEffect(() => {
    if (open) setF(record
      ? { kind: "behaviour", date: record.date, description: record.description, action: record.action || "" }
      : { kind: "behaviour", date: new Date().toISOString().slice(0, 10), description: "", action: "" });
  }, [open, record]);
  const save = async () => {
    if (f.description.trim().length < 3) return toast({ title: "A description is required" });
    const r = record
      ? await wrap(() => api(`/api/students/${student.id}/discipline/${record.id}`, { method: "PUT", body: JSON.stringify(f) }), "Behaviour record updated")
      : await wrap(() => api(`/api/students/${student.id}/discipline`, { method: "POST", body: JSON.stringify(f) }), "Behaviour note added");
    if (r) { onClose(); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Behaviour records" title={record ? "Edit observation" : "Add staff observation"}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button icon={FileText} onClick={save} disabled={busy}>{record ? "Save changes" : "Add note"}</Button></>}>
      <div className="space-y-3.5">
        <Field label="Date"><input type="date" className={inputCls} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Observation" required><textarea className={inputCls + " min-h-[84px]"} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} placeholder="Factual staff observation — persisted to the student's record and timeline" /></Field>
        <Field label="Action taken" hint="Optional"><input className={inputCls} value={f.action} onChange={e => setF({ ...f, action: e.target.value })} placeholder="e.g. Spoke with the student" /></Field>
      </div>
    </Modal>
  );
}

export function IncidentDialog({ open, onClose, student, onDone }: { open: boolean; onClose: () => void; student: Any; onDone: () => void }) {
  const [f, setF] = React.useState({ kind: "incident", date: new Date().toISOString().slice(0, 10), description: "", action: "" });
  const { busy, wrap } = useBusy();
  React.useEffect(() => { if (open) setF({ kind: "incident", date: new Date().toISOString().slice(0, 10), description: "", action: "" }); }, [open]);
  const save = async () => {
    if (f.description.trim().length < 3) return toast({ title: "A description is required" });
    const r = await wrap(() => api(`/api/students/${student.id}/discipline`, { method: "POST", body: JSON.stringify(f) }), "Logged");
    if (r) { onClose(); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Discipline, Uniform & House Points" title="Log incident / uniform check"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="danger" icon={ShieldAlert} onClick={save} disabled={busy}>Save record</Button></>}>
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type" required><Select value={f.kind} onChange={v => setF({ ...f, kind: v })} options={[{ value: "incident", label: "Incident" }, { value: "uniform", label: "Uniform check" }]} /></Field>
          <Field label="Date"><input type="date" className={inputCls} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field>
        </div>
        <Field label="What happened" required><textarea className={inputCls + " min-h-[84px]"} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Action"><input className={inputCls} value={f.action} onChange={e => setF({ ...f, action: e.target.value })} placeholder="e.g. Verbal warning, note to guardian" /></Field>
      </div>
    </Modal>
  );
}

/* ============ Documents / Transport ============ */
export function DocumentDialog({ open, onClose, student, onDone }: { open: boolean; onClose: () => void; student: Any; onDone: () => void }) {
  const [f, setF] = React.useState({ doc_type: "Birth Certificate", name: "", expiry: "", note: "" });
  const { busy, wrap } = useBusy();
  React.useEffect(() => { if (open) setF({ doc_type: "Birth Certificate", name: "", expiry: "", note: "" }); }, [open]);
  const save = async () => {
    if (!f.name.trim()) return toast({ title: "Document name is required" });
    const r = await wrap(() => api(`/api/students/${student.id}/documents`, { method: "POST", body: JSON.stringify(f) }), "Document added");
    if (r) { onClose(); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Documents" title="Add student document"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button icon={FileText} onClick={save} disabled={busy}>Add document</Button></>}>
      <div className="space-y-3.5">
        <Field label="Document type" required><Select value={f.doc_type} onChange={v => setF({ ...f, doc_type: v })} options={["Birth Certificate", "Aadhaar", "Medical Report", "Previous Report Card", "Transfer Certificate", "Other"].map(x => ({ value: x, label: x }))} /></Field>
        <Field label="Name / description" required><input className={inputCls} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="e.g. Municipal birth certificate" /></Field>
        <Field label="Expiry" hint="Optional"><input type="date" className={inputCls} value={f.expiry} onChange={e => setF({ ...f, expiry: e.target.value })} /></Field>
        <Field label="Note"><input className={inputCls} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="Where the original is filed" /></Field>
      </div>
    </Modal>
  );
}

export function TransportDialog({ open, onClose, student, onDone }: { open: boolean; onClose: () => void; student: Any; onDone: () => void }) {
  const { data } = useRoutes();
  const [routeId, setRouteId] = React.useState("");
  const { busy, wrap } = useBusy();
  React.useEffect(() => { if (open) setRouteId(""); }, [open]);
  const save = async () => {
    const r = await wrap(() => api(`/api/students/${student.id}/transport`, { method: "POST", body: JSON.stringify({ route_id: routeId ? Number(routeId) : null }) }),
      routeId ? "Assigned to bus route" : "Removed from transport");
    if (r) { onClose(); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Transport" title="Edit transport allocation"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} disabled={busy}>Save allocation</Button></>}>
      <div className="space-y-3.5">
        <p className="text-[12.5px] text-lx-ink">Current: <b className="text-lx-navy">{student?.transport?.assigned ? student.transport.route : "Not assigned"}</b></p>
        <Field label="Bus route" hint="Choose “Not assigned” to remove transport">
          <Select value={routeId} onChange={setRouteId} placeholder="Not assigned" options={(data?.routes || []).map((r: Any) => ({ value: String(r.id), label: `${r.code} · ${r.name}` }))} />
        </Field>
      </div>
    </Modal>
  );
}
function useRoutes() {
  const [data, setData] = React.useState<Any | null>(null);
  React.useEffect(() => { api<any>("/api/operations/transport").then(setData).catch(() => { }); }, []);
  return { data };
}

/* ============ Duplicate review (Python analytics) ============ */
export function DuplicateReviewDialog({ open, onClose, duplicates }: { open: boolean; onClose: () => void; duplicates: Any }) {
  const navigate = useApp(s => s.navigate);
  return (
    <Modal open={open} onClose={onClose} wide eyebrow="Data quality" title="Review potential duplicates"
      footer={<Button onClick={onClose}>Close</Button>}>
      <div className="space-y-3">
        <Banner tone="warn">{duplicates?.count || 0} group(s) detected by Python analytics (same guardian phone + first name). Review before any action — records are never merged automatically.</Banner>
        {(duplicates?.duplicate_groups || []).map((g: Any, i: number) => (
          <div key={i} className="rounded-xl border border-lx-border p-3">
            <div className="mb-2 text-[12px] font-semibold text-lx-navy">{g.first_name} · guardian phone {g.phone} · {g.count} students</div>
            <div className="space-y-1.5">
              {g.students.map((s: Any) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg bg-lx-soft/60 px-3 py-2 text-[12px]">
                  <span className="min-w-0"><b className="text-lx-navy">{s.name}</b> <span className="text-slate-500">· {s.admission_no} · {s.grade} {s.section} · Roll {s.roll_no} · DOB {s.dob}</span></span>
                  <Button size="sm" variant="outline" onClick={() => navigate("students", "profile", { id: s.id }, ["Student Directory", s.name])}>Open</Button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ============ Bulk Import — template → preview → explicit commit (§5) ============ */
export function ImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [csv, setCsv] = React.useState("");
  const [preview, setPreview] = React.useState<Any | null>(null);
  const [summary, setSummary] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const { busy, wrap } = useBusy();
  React.useEffect(() => { if (open) { setCsv(""); setPreview(null); setSummary(null); } }, [open]);
  const onFile = (f: File | null) => {
    if (!f) return;
    if (!f.name.endsWith(".csv")) return toast({ title: "Please upload a .csv file" });
    const reader = new FileReader();
    reader.onload = () => { setCsv(String(reader.result || "")); setPreview(null); };
    reader.readAsText(f);
  };
  const doPreview = async () => {
    if (!csv.trim()) return toast({ title: "Upload a CSV first" });
    const r = await wrap(() => api("/api/students/import/preview", { method: "POST", body: JSON.stringify({ csv }) }));
    if (r?.ok) setPreview(r);
  };
  const doCommit = async () => {
    if (!preview) return;
    const rows = preview.rows.filter((x: Any) => x.status !== "error").map((x: Any) => x.data);
    const r = await wrap(() => api("/api/students/import/commit", { method: "POST", body: JSON.stringify({ rows }) }));
    if (r?.ok) { setSummary(r.message); setPreview(null); setCsv(""); onDone(); }
  };
  return (
    <Modal open={open} onClose={onClose} wide eyebrow="Bulk import" title="Bulk Import Students"
      footer={summary ? <Button onClick={onClose}>Done</Button> : !preview ? <>
        <a href="/api/students/import/template" download className="inline-flex"><Button variant="outline" icon={FileSpreadsheet} type="button">Download template</Button></a>
        <Button icon={Upload} onClick={doPreview} disabled={!csv || busy}>Validate & preview</Button></> : <>
        <Button variant="outline" onClick={() => setPreview(null)} disabled={busy}>Back</Button>
        <Button icon={Check} onClick={doCommit} disabled={busy || preview.summary.valid + preview.summary.warnings === 0}>
          Import {preview.summary.valid + preview.summary.warnings} student(s)</Button></>}>
      {summary ? (
        <Banner tone="success" title="Import complete">{summary}</Banner>
      ) : !preview ? (
        <div className="space-y-4">
          <p className="text-[12.5px] leading-relaxed text-lx-ink">Upload a CSV using the template columns. The preview validates every row (required fields, grade/section existence, admission-number uniqueness) and flags possible duplicates — nothing is saved until you explicitly commit.</p>
          <button onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-lx-border bg-lx-soft/50 px-6 py-10 text-center transition-colors hover:border-[#B9C8EA] hover:bg-lx-soft">
            <Upload className="h-6 w-6 text-lx-primary" />
            <span className="text-[13px] font-semibold text-lx-navy">{csv ? "Replace CSV file" : "Choose a .csv file"}</span>
            <span className="text-[11.5px] text-slate-500">{csv ? `${csv.split("\n").filter(Boolean).length - 1} data row(s) loaded — ready to validate` : "Required: first & last name, gender, dob, guardian name & phone, grade"}</span>
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={e => onFile(e.target.files?.[0] || null)} />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-[12px]">
            <StatusChip status={`${preview.summary.total} rows`} />
            <StatusChip status={`${preview.summary.valid} valid`} />
            <StatusChip status={`${preview.summary.warnings} warnings`} />
            <StatusChip status={`${preview.summary.errors} errors`} />
          </div>
          <div className="max-h-[380px] space-y-1.5 overflow-y-auto lx-scroll">
            {preview.rows.map((row: Any) => (
              <div key={row.line} className={`rounded-xl border px-3 py-2 text-[12px] ${row.status === "error" ? "border-red-200 bg-red-50/60" : row.status === "warning" ? "border-amber-200 bg-amber-50/60" : "border-emerald-200 bg-emerald-50/40"}`}>
                <div className="flex items-center justify-between gap-2">
                  <b className="text-lx-navy">Line {row.line}: {row.data.first_name || "?"} {row.data.last_name || ""}</b>
                  <StatusChip status={row.status === "valid" ? "Valid" : row.status === "warning" ? "Warning" : "Error"} />
                </div>
                {(row.errors || []).map((e: string, i: number) => <div key={i} className="mt-1 flex items-center gap-1 text-[11.5px] text-red-700"><AlertTriangle className="h-3 w-3" />{e}</div>)}
                {(row.warnings || []).map((w: string, i: number) => <div key={i} className="mt-1 text-[11.5px] text-amber-800">• {w}</div>)}
              </div>
            ))}
          </div>
          {preview.summary.errors > 0 && <p className="text-[11.5px] text-slate-500">Rows with errors are excluded from the import — fix them in the CSV and re-run.</p>}
        </div>
      )}
    </Modal>
  );
}
