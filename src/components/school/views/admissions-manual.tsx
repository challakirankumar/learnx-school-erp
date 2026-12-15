"use client";
import { CUR } from "@/lib/school/locale";
// Manual Admission Entry — full-page 7-step form (PDF §2: "Open Full Page").
// Supports prefill from the AI paper-form scanner: fields extracted with lower
// confidence carry a verify hint; nothing is saved until Submit.
import * as React from "react";
import {
  ArrowLeft, ArrowRight, X, CheckCircle2, ScanLine, Sparkles, ChevronRight, Inbox,
} from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api, INR } from "@/lib/school/api";
import {
  Button, Field, inputCls, Modal, Banner, EmptyState, InlineLoader, useApi,
} from "../shared";
import { identifierFormatError } from "../bnr-admissions";
import { BnrPaymentLinkModal } from "../bnr-finance"; // W13: application-fee payment link (preview before send)

const WIZARD_STEPS = ["Student", "Family", "Address", "Old school", "Medical", "Fees", "Documents"];

export function ManualAdmissionView({ jobId, enquiryId }: { jobId?: number | string; enquiryId?: number }) {
  const navigate = useApp(s => s.navigate);
  const [step, setStep] = React.useState(1);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<any>(null);
  const [dirty, setDirty] = React.useState(false);
  const [confirmExit, setConfirmExit] = React.useState(false);
  const [scan, setScan] = React.useState<any>(null); // { job_no, fields, confidence, warnings } | "loading" | null
  const [enquiryPrefill, setEnquiryPrefill] = React.useState<{ no: string; name: string } | null>(null);
  const [linkOpen, setLinkOpen] = React.useState(false); // W13: send payment link on the success card
  const gradesQ = useApi<any>("/api/academics/grades");
  const [form, setForm] = React.useState<any>({
    student_name: "", dob: "", gender: "", blood_group: "", mother_tongue: "", social_category: "", religion: "",
    guardian_name: "", relation: "Father", guardian_phone: "", guardian_email: "", guardian_occupation: "",
    address_line: "", city: "", state: "Karnataka", district: "", pincode: "",
    previous_school: "", previous_grade: "", transfer_certificate: false,
    previous_school_address: "", previous_class: "", remarks: "",
    identifiers: { PEN: "", AADHAAR: "", APAAR: "", SACSID: "" },
    allergies: "", conditions: "", medications: "",
    fee_plan: "Term-wise", registration_fee: "2500",
    after_submit: "later",
    documents: { birth_certificate: false, aadhaar: false, transfer_certificate_doc: false, photos: false },
    grade_applied_id: "", source: "Manual Entry",
  });
  const set = (k: string, v: any) => { setForm((f: any) => ({ ...f, [k]: v })); setDirty(true); };
  const setSub = (k: string, sk: string, v: any) => { setForm((f: any) => ({ ...f, [k]: { ...f[k], [sk]: v } })); setDirty(true); };

  // Prefill from an AI scan job (paper-form extraction) — jobId comes from the route params.
  React.useEffect(() => {
    if (!jobId) return;
    setScan("loading");
    api<any>(`/api/admissions/jobs/${jobId}`).then(j => {
      const ex = j.job?.extracted;
      if (!ex || j.job.status !== "Extracted") { setScan(null); return; }
      const f = ex.fields || {};
      const grades = gradesQ.data?.grades || [];
      const matchGrade = (g: any) => grades.find((x: any) => String(x.name).toLowerCase() === String(g).toLowerCase().trim())
        || grades.find((x: any) => String(x.name).toLowerCase().includes(String(g || "").toLowerCase().replace("grade ", "grade ").trim() || "___"));
      setScan({ job_no: j.job.job_no, fields: f, confidence: ex.confidence || {}, warnings: ex.warnings || [] });
      setForm((prev: any) => ({
        ...prev,
        student_name: f.student_name || prev.student_name,
        dob: f.dob || prev.dob,
        gender: f.gender || prev.gender,
        guardian_name: f.guardian_name || prev.guardian_name,
        guardian_phone: f.phone || prev.guardian_phone,
        guardian_email: f.email || prev.guardian_email,
        address_line: f.address || prev.address_line,
        grade_applied_id: f.grade ? String(matchGrade(f.grade)?.id ?? "") : prev.grade_applied_id,
        source: "Paper scan",
      }));
    }).catch(() => setScan(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, gradesQ.data]);

  // Prefill from a converted BNR enquiry (enquiries tab → Convert →). Same pattern
  // as the AI-scan prefill: values land in the form; nothing is saved until Submit.
  const enqQ = useApi<any>(enquiryId ? `/api/bnr/enquiries/${enquiryId}` : null, [enquiryId]);
  const bnrSetQ = useApi<any>("/api/bnr/settings");
  React.useEffect(() => {
    if (!enquiryId) return;
    const e = enqQ.data?.enquiry;
    if (!e) return;
    setEnquiryPrefill({ no: e.enquiry_no, name: e.student_name });
    setForm((prev: any) => ({
      ...prev,
      student_name: e.student_name || "",
      // Enquiries carry no guardian name — family name is the closest desk value;
      // " (guardian)" marks it for verification on the Family step.
      guardian_name: e.family_name || (e.student_name ? `${e.student_name} (guardian)` : prev.guardian_name),
      guardian_phone: e.guardian_phone || "",
      grade_applied_id: e.grade_id ? String(e.grade_id) : "",
      previous_school: e.current_school || "",
      remarks: e.remarks || "",
      source: `Converted from ${e.enquiry_no}`,
    }));
    setDone(null); setErr(""); setDirty(false);
  }, [enquiryId, enqQ.data]);

  const discardPrefill = () => {
    setEnquiryPrefill(null);
    setForm((prev: any) => ({
      ...prev,
      student_name: "", guardian_name: "", guardian_phone: "", grade_applied_id: "",
      previous_school: "", remarks: "", source: "Manual Entry",
    }));
  };

  const scanHint = (key: string, label: string) => {
    if (!scan || scan === "loading" || !scan.fields?.[key]) return undefined;
    const conf = scan.confidence?.[key] ?? 0;
    return conf >= 80
      ? `AI-extracted from the paper form (${conf}% confidence) — verify before continuing`
      : `AI-extracted with LOW confidence (${conf}%) — please verify this field`;
  };
  const lowConf = (key: string) => !!scan && scan !== "loading" && !!scan.fields?.[key] && (scan.confidence?.[key] ?? 0) < 80;

  const closePage = () => navigate("admissions", "pipeline");
  const stepValid = (s: number) => {
    if (s === 1) return form.student_name.trim() && form.dob && form.gender && form.grade_applied_id;
    if (s === 2) return form.guardian_name.trim() && form.guardian_phone.trim();
    if (s === 3) return form.address_line.trim() && form.city.trim();
    return true;
  };
  const stepError = (s: number) => {
    if (s === 1) return !form.student_name.trim() ? "Student name is required" : !form.dob ? "Date of birth is required" : !form.gender ? "Gender is required" : !form.grade_applied_id ? "Grade applying for is required" : "";
    if (s === 2) return !form.guardian_name.trim() ? "Primary guardian name is required" : !form.guardian_phone.trim() ? "Guardian phone is required" : "";
    if (s === 3) return !form.address_line.trim() ? "Address line is required" : !form.city.trim() ? "City is required" : "";
    return "";
  };

  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const ids = Object.fromEntries(
        Object.entries(form.identifiers || {}).map(([k, v]) => [k, String(v || "").trim()]).filter(([, v]) => !!v),
      );
      const r = await api<any>("/api/admissions/applications", {
        method: "POST",
        body: JSON.stringify({
          ...form, grade_applied_id: Number(form.grade_applied_id), source: form.source || "Manual Entry",
          enquiry_id: enquiryId || undefined,
          identifiers: Object.keys(ids).length ? ids : undefined,
          family: { guardian_name: form.guardian_name, relation: form.relation, phone: form.guardian_phone, email: form.guardian_email, occupation: form.guardian_occupation },
          address: { line: form.address_line, city: form.city, state: form.state, district: form.district, pincode: form.pincode },
          old_school: { name: form.previous_school, address: form.previous_school_address, previous_class: form.previous_class, grade: form.previous_grade, tc: form.transfer_certificate },
          medical: { allergies: form.allergies, conditions: form.conditions, medications: form.medications },
          fees: { plan: form.fee_plan, registration: form.registration_fee },
          documents: form.documents,
          remarks: form.remarks || undefined,
        }),
      });
      setDone(r); setDirty(false);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-lx-primary">Admissions Desk · Full 7 Steps</div>
          <h1 className="text-xl font-bold text-lx-navy">Manual Admission Entry</h1>
          <p className="text-[13px] text-lx-ink">Enter a walk-in or phone enquiry end-to-end — student, family, address, school history, medical, fees and documents.</p>
        </div>
        <Button variant="outline" size="sm" icon={ArrowLeft} onClick={() => (dirty && !done ? setConfirmExit(true) : closePage())}>Back · Admissions</Button>
      </div>

      {scan === "loading" && <Banner tone="ai"><InlineLoader label="Loading extracted fields from the scan" /></Banner>}
      {scan && scan !== "loading" && (
        <Banner tone="ai" title={`Prefilled from ${scan.job_no} — verify before submitting`}>
          {Object.keys(scan.fields || {}).filter((k: string) => scan.fields[k]).length} fields were read by the AI scanner.
          {(scan.warnings || []).length > 0 && ` Warnings: ${scan.warnings.join("; ")}.`} Fields extracted with lower confidence show a verify hint — correct anything that looks wrong; nothing is saved until you submit.
        </Banner>
      )}
      {enquiryId && enqQ.loading && <Banner tone="info"><InlineLoader label="Loading the converted enquiry" /></Banner>}
      {enquiryId && enqQ.error && (
        <Banner tone="warn" title="Prefill unavailable">
          Could not load enquiry #{enquiryId} ({enqQ.error}) — fill the form manually; submit still works.
        </Banner>
      )}
      {enquiryPrefill && (
        <Banner tone="info" title={`Prefilled from ${enquiryPrefill.no} — verify before submitting`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Student, guardian, grade, previous school and remarks were carried from the converted enquiry — the source is recorded as “{`Converted from ${enquiryPrefill.no}`}”. Editing here never changes the enquiry record.
            </span>
            <Button variant="ghost" size="sm" onClick={discardPrefill}>Discard prefill</Button>
          </div>
        </Banner>
      )}
      {err && <Banner tone="danger">{err}</Banner>}

      {/* step pills */}
      <ol className="flex flex-wrap items-center gap-1.5">
        {WIZARD_STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-1.5">
            <button onClick={() => i + 1 <= step && setStep(i + 1)}
              className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${i + 1 === step ? "bg-lx-primary text-white" : i + 1 < step ? "bg-lx-selected text-lx-primary" : "bg-slate-100 text-slate-400"}`}>
              {i + 1} {s}
            </button>
            {i < WIZARD_STEPS.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
          </li>
        ))}
      </ol>

      {done ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-lx-positive" />
          <div className="mt-2 text-[15px] font-bold text-emerald-700">Application created — {done.application_no}</div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-emerald-700/80">
            Saved at the Application stage.{done.application_fee != null ? " The application fee was charged on submit — visible immediately in Fee Management → Collect Fee." : ""} The family will be contacted for documents next.
          </p>
          {(done.identifier_errors || []).length > 0 && (
            <div className="mx-auto mt-3 max-w-xl text-left">
              <Banner tone="warn" title="Identifiers not saved — review these">
                <ul className="ml-4 list-disc space-y-0.5">
                  {done.identifier_errors.map((x: string, i: number) => <li key={i}>{x}</li>)}
                </ul>
                <p className="mt-1">Correct them on the application later — the values above were NOT stored.</p>
              </Banner>
            </div>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {form.after_submit === "collect" && (
              <Button variant="primary" size="sm" icon={ArrowRight}
                onClick={() => navigate("finance", "fee", { tab: "collect", holder_type: "application", holder_id: done.id }, "Collect Fee")}>
                Collect fee now →
              </Button>
            )}
            {form.after_submit === "link" && (
              <Button variant="primary" size="sm" icon={ArrowRight} onClick={() => setLinkOpen(true)}>
                Send payment link →
              </Button>
            )}
            <Button variant={form.after_submit === "collect" || form.after_submit === "link" ? "outline" : "primary"} size="sm" onClick={() => navigate("admissions", "application", { id: done.id }, done.application_no)}>Open the application</Button>
            <Button variant="outline" size="sm" onClick={() => navigate("admissions", "pipeline")}>Back to Applications</Button>
          </div>
          {form.after_submit === "link" && (
            <BnrPaymentLinkModal open={linkOpen} onClose={() => setLinkOpen(false)}
              holder={{ type: "application", id: done.id, name: done.student_name || done.application_no }} />
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-[11.5px] text-slate-400">Fields marked <span className="text-red-500">*</span> are required. Your input is preserved when moving between steps.</p>
          {step === 1 && (
            <>
              <fieldset className="rounded-xl border border-lx-border p-4">
                <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Student identity</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Student Full Name" required error={lowConf("student_name") ? "" : ""} hint={scanHint("student_name", "name")}>
                    <input className={`${inputCls} ${lowConf("student_name") ? "border-amber-300 bg-amber-50/60" : ""}`} value={form.student_name} onChange={e => set("student_name", e.target.value)} placeholder="e.g. Aarav Mehta" />
                  </Field>
                  <Field label="Date of Birth" required hint={scanHint("dob", "dob")}>
                    <input type="date" className={`${inputCls} ${lowConf("dob") ? "border-amber-300 bg-amber-50/60" : ""}`} value={form.dob} onChange={e => set("dob", e.target.value)} />
                  </Field>
                  <Field label="Gender" required hint={scanHint("gender", "gender")}>
                    <select className={`${inputCls} ${lowConf("gender") ? "border-amber-300 bg-amber-50/60" : ""}`} value={form.gender} onChange={e => set("gender", e.target.value)}>
                      <option value="">Select…</option><option>Male</option><option>Female</option><option>Other</option>
                    </select>
                  </Field>
                  <Field label="Blood Group"><input className={inputCls} value={form.blood_group} onChange={e => set("blood_group", e.target.value)} placeholder="e.g. O+" /></Field>
                  <Field label="Mother Tongue"><input className={inputCls} value={form.mother_tongue} onChange={e => set("mother_tongue", e.target.value)} placeholder="e.g. Kannada" /></Field>
                  <Field label="Social Category / Caste"><input className={inputCls} value={form.social_category} onChange={e => set("social_category", e.target.value)} placeholder="e.g. General" /></Field>
                  <Field label="Religion"><input className={inputCls} value={form.religion} onChange={e => set("religion", e.target.value)} placeholder="e.g. Hinduism" /></Field>
                </div>
              </fieldset>
              <fieldset className="rounded-xl border border-lx-border p-4">
                <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Country &amp; ID</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Country"><select className={inputCls} defaultValue="India"><option>India</option><option>Kuwait</option><option>UAE</option><option>Other</option></select></Field>
                  <Field label="Aadhaar Number" hint="12 digits, not starting 0/1 — checksum verified on submit."
                    error={identifierFormatError("AADHAAR", form.identifiers.AADHAAR) || ""}>
                    <input className={inputCls} inputMode="numeric" maxLength={12} placeholder="XXXX XXXX XXXX"
                      value={form.identifiers.AADHAAR} onChange={e => setSub("identifiers", "AADHAAR", e.target.value.replace(/\D/g, ""))} />
                  </Field>
                  <Field label="PEN" hint="11 digits — required at admission (Admission Settings)."
                    error={identifierFormatError("PEN", form.identifiers.PEN) || ""}>
                    <input className={inputCls} inputMode="numeric" maxLength={11} placeholder="11-digit PEN"
                      value={form.identifiers.PEN} onChange={e => setSub("identifiers", "PEN", e.target.value.replace(/\D/g, ""))} />
                  </Field>
                  <Field label="APAAR ID" hint="12 digits (ABC / One-Stop ID)."
                    error={identifierFormatError("APAAR", form.identifiers.APAAR) || ""}>
                    <input className={inputCls} inputMode="numeric" maxLength={12} placeholder="12-digit APAAR"
                      value={form.identifiers.APAAR} onChange={e => setSub("identifiers", "APAAR", e.target.value.replace(/\D/g, ""))} />
                  </Field>
                  <Field label="SACSID" hint="1-30 letters/digits — format pending CNF-01."
                    error={identifierFormatError("SACSID", form.identifiers.SACSID) || ""}>
                    <input className={inputCls} placeholder="Alphanumeric ID"
                      value={form.identifiers.SACSID} onChange={e => setSub("identifiers", "SACSID", e.target.value.trim())} />
                  </Field>
                  <Field label="PAN (optional)"><input className={inputCls} placeholder="ABCDE1234F" /></Field>
                </div>
                <p className="mt-2 text-[11.5px] text-slate-400">India selected — identifiers are validated on submit (Aadhaar checksum included); problems are reported back for review, never silently dropped.</p>
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Grade Applying For" required error={!form.grade_applied_id && step === 1 ? "" : ""} hint={scanHint("grade", "grade")}>
                  <select className={`${inputCls} ${lowConf("grade") ? "border-amber-300 bg-amber-50/60" : ""}`} value={form.grade_applied_id} onChange={e => set("grade_applied_id", e.target.value)}>
                    <option value="">Select grade…</option>
                    {(gradesQ.data?.grades || []).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </Field>
                <Field label="Academic Year"><input className={inputCls} value="2026-27" disabled /></Field>
              </div>
            </>
          )}
          {step === 2 && (
            <fieldset className="rounded-xl border border-lx-border p-4">
              <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Family / Guardian</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Primary Guardian Name" required hint={scanHint("guardian_name", "guardian")}>
                  <input className={`${inputCls} ${lowConf("guardian_name") ? "border-amber-300 bg-amber-50/60" : ""}`} value={form.guardian_name} onChange={e => set("guardian_name", e.target.value)} placeholder="e.g. Rahul Mehta" />
                </Field>
                <Field label="Relation"><select className={inputCls} value={form.relation} onChange={e => set("relation", e.target.value)}><option>Father</option><option>Mother</option><option>Guardian</option></select></Field>
                <Field label="Phone" required hint={scanHint("phone", "phone")}>
                  <input className={`${inputCls} ${lowConf("phone") ? "border-amber-300 bg-amber-50/60" : ""}`} value={form.guardian_phone} onChange={e => set("guardian_phone", e.target.value)} placeholder="+91 98xxx xxxxx" />
                </Field>
                <Field label="Email" hint={scanHint("email", "email")}>
                  <input type="email" className={`${inputCls} ${lowConf("email") ? "border-amber-300 bg-amber-50/60" : ""}`} value={form.guardian_email} onChange={e => set("guardian_email", e.target.value)} placeholder="family@example.com" />
                </Field>
                <Field label="Occupation"><input className={inputCls} value={form.guardian_occupation} onChange={e => set("guardian_occupation", e.target.value)} placeholder="e.g. Engineer" /></Field>
              </div>
            </fieldset>
          )}
          {step === 3 && (
            <fieldset className="rounded-xl border border-lx-border p-4">
              <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Residential address</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field label="Address Line" required hint={scanHint("address", "address")}>
                    <input className={`${inputCls} ${lowConf("address") ? "border-amber-300 bg-amber-50/60" : ""}`} value={form.address_line} onChange={e => set("address_line", e.target.value)} placeholder="House / street / landmark" />
                  </Field>
                </div>
                <Field label="City" required><input className={inputCls} value={form.city} onChange={e => set("city", e.target.value)} placeholder="e.g. Bengaluru" /></Field>
                <Field label="State"><input className={inputCls} value={form.state} onChange={e => set("state", e.target.value)} /></Field>
                <Field label="District"><input className={inputCls} value={form.district} onChange={e => set("district", e.target.value)} placeholder="e.g. Bengaluru Urban" /></Field>
                <Field label="PIN Code"><input className={inputCls} value={form.pincode} onChange={e => set("pincode", e.target.value)} placeholder="560001" /></Field>
              </div>
            </fieldset>
          )}
          {step === 4 && (
            <fieldset className="rounded-xl border border-lx-border p-4">
              <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Previous school</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Previous School Name" hint={enquiryPrefill ? "Carried from the enquiry's current school." : undefined}>
                  <input className={inputCls} value={form.previous_school} onChange={e => set("previous_school", e.target.value)} placeholder="e.g. Sunrise Public School" />
                </Field>
                <Field label="Last Grade Completed">
                  <input className={inputCls} value={form.previous_grade} onChange={e => set("previous_grade", e.target.value)} placeholder="e.g. Grade 3" />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Previous School Address" hint="Street address of the last school — carried into the student record at Admit.">
                    <textarea rows={2} className={inputCls} value={form.previous_school_address} onChange={e => set("previous_school_address", e.target.value)} placeholder="e.g. 12 MG Road, Bengaluru 560001" />
                  </Field>
                </div>
                <Field label="Previous Class" hint="Class last attended as printed on the TC.">
                  <input className={inputCls} value={form.previous_class} onChange={e => set("previous_class", e.target.value)} placeholder="e.g. Grade 4" />
                </Field>
                <label className="flex items-center gap-2 text-[13px] text-lx-navy">
                  <input type="checkbox" checked={form.transfer_certificate} onChange={e => set("transfer_certificate", e.target.checked)} className="h-4 w-4 accent-[#3048B8]" />
                  Transfer certificate attached / applied for
                </label>
                <div className="sm:col-span-2">
                  <Field label="Remarks" hint={enquiryPrefill ? "Carried from the enquiry — desk notes." : "Optional desk notes for the application file."}>
                    <textarea rows={2} className={inputCls} value={form.remarks} onChange={e => set("remarks", e.target.value)} placeholder="Context for the admissions desk…" />
                  </Field>
                </div>
              </div>
            </fieldset>
          )}
          {step === 5 && (
            <fieldset className="rounded-xl border border-lx-border p-4">
              <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Medical information</legend>
              <div className="grid gap-3">
                <Field label="Known Allergies"><input className={inputCls} value={form.allergies} onChange={e => set("allergies", e.target.value)} placeholder="e.g. Peanut allergy" /></Field>
                <Field label="Medical Conditions"><input className={inputCls} value={form.conditions} onChange={e => set("conditions", e.target.value)} placeholder="e.g. Asthma" /></Field>
                <Field label="Current Medications"><input className={inputCls} value={form.medications} onChange={e => set("medications", e.target.value)} placeholder="e.g. Inhaler as needed" /></Field>
              </div>
              <p className="mt-2 text-[11.5px] text-slate-400">Medical data is visible only to authorised staff and the school nurse.</p>
            </fieldset>
          )}
          {step === 6 && (
            <fieldset className="rounded-xl border border-lx-border p-4">
              <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Fees</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Fee Plan"><select className={inputCls} value={form.fee_plan} onChange={e => set("fee_plan", e.target.value)}><option>Term-wise</option><option>Annual</option><option>Monthly</option></select></Field>
                <Field label={`Registration Fee (${CUR()})`}><input className={inputCls} value={form.registration_fee} onChange={e => set("registration_fee", e.target.value)} /></Field>
              </div>
              <div className="mt-3 rounded-xl border border-lx-border bg-lx-soft/40 p-3.5">
                <div className="text-[13px] font-semibold text-lx-navy">Application Fee</div>
                <p className="mt-0.5 text-[12px] leading-relaxed text-lx-ink">
                  {bnrSetQ.loading ? "…" : bnrSetQ.data?.settings ? `${INR(bnrSetQ.data.settings.application_fee)} · charged on submit` : "— · charged on submit"}
                  — visible immediately in Fee Management → Collect Fee.
                </p>
                <p className="mb-1.5 mt-3 text-[12px] font-bold uppercase tracking-wide text-slate-500">After submit</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="After submit">
                  {[
                    { key: "later", label: "Later", title: "Just submit — collect at the desk another time" },
                    { key: "collect", label: "Collect fee now", title: "Jump straight to the collection desk with this application preloaded" },
                    { key: "link", label: "Send payment link", title: "Create an online payment link for the application fee — preview before sending (W13)" },
                  ].map(o => (
                    <button key={o.key} role="radio" aria-checked={form.after_submit === o.key} title={o.title}
                      onClick={() => set("after_submit", o.key)}
                      className={`rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${
                        form.after_submit === o.key ? "border-lx-primary bg-lx-primary text-white shadow-sm"
                          : "border-lx-border bg-white text-lx-navy hover:bg-lx-selected/60"}`}>
                      {o.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11.5px] text-slate-400">
                  {form.after_submit === "collect"
                    ? "Right after submit, the success card gets a “Collect fee now →” button that opens the collection desk with this application preloaded."
                    : form.after_submit === "link"
                      ? "Right after submit, the success card gets a “Send payment link →” button — the message is previewed before sending, and settling the paid link issues exactly one receipt (G16 rules)."
                      : "Just submit — the fee is already charged on submit and visible in Fee Management → Collect Fee."}
                </p>
              </div>
              <p className="mt-2 text-[11.5px] text-slate-400">Invoices are generated from the approved fee structure after the Offer stage — nothing else is charged now.</p>
            </fieldset>
          )}
          {step === 7 && (
            <fieldset className="rounded-xl border border-lx-border p-4">
              <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-slate-500">Documents</legend>
              <div className="space-y-2">
                {[
                  ["birth_certificate", "Birth Certificate"], ["aadhaar", "Aadhaar / ID Copy"], ["transfer_certificate_doc", "Transfer Certificate (if applicable)"], ["photos", "Passport Photos (2)"],
                ].map(([k, label]) => (
                  <label key={k} className="flex items-center justify-between gap-2 rounded-lg border border-lx-border px-3 py-2.5 text-[13px] text-lx-navy">
                    <span className="flex items-center gap-2"><input type="checkbox" checked={form.documents[k]} onChange={e => setSub("documents", k, e.target.checked)} className="h-4 w-4 accent-[#3048B8]" />{label}</span>
                    <span className="text-[11px] text-slate-400">{form.documents[k] ? "Collected" : "Pending"}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11.5px] text-slate-400">Documents can also be collected later at the Document stage; flag what the family brought today.</p>
            </fieldset>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-lx-border pt-4">
            <Button variant="outline" icon={step === 1 ? X : ArrowLeft} onClick={() => (step === 1 ? (dirty ? setConfirmExit(true) : closePage()) : setStep(step - 1))}>
              {step === 1 ? "Cancel" : "Back"}
            </Button>
            <div className="flex items-center gap-3">
              <span className="hidden text-[12px] font-medium text-lx-ink sm:inline">Step {step} of 7: {WIZARD_STEPS[step - 1]}</span>
              {step < 7
                ? <Button variant="primary" icon={ArrowRight} disabled={!stepValid(step)} onClick={() => { setErr(stepError(step)); setStep(step + 1); }}>Next: {WIZARD_STEPS[step]} →</Button>
                : <Button variant="primary" icon={CheckCircle2} disabled={busy} onClick={submit}>{busy ? "Submitting…" : "Submit application"}</Button>}
            </div>
          </div>
        </div>
      )}

      <Modal open={confirmExit} onClose={() => setConfirmExit(false)} title="Discard unsaved application?" eyebrow="Confirm"
        footer={<>
          <Button variant="outline" onClick={() => setConfirmExit(false)}>Keep editing</Button>
          <Button variant="danger" onClick={() => { setConfirmExit(false); closePage(); }}>Discard</Button>
        </>}>
        <p className="text-[13px] text-lx-ink">You have entered data across {step} step(s). Leaving now discards this draft — nothing has been saved to the admissions desk.</p>
      </Modal>
    </div>
  );
}
