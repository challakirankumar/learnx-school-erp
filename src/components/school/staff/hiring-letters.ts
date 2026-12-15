/* Letters for the hiring desk — offer, relieving and experience letters as printable HTML.
 * The same HTML is shown in the on-screen preview and sent to print / Save as PDF. */
import { money, fmtDay } from "@/lib/school/locale";

const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const CSS = `<style>
  .lx-letter{font-family:Georgia,'Times New Roman',serif;color:#1f2937;font-size:13.5px;line-height:1.6;max-width:760px;margin:0 auto;background:#fff;padding:36px 44px}
  .lx-letter h1{font-family:Helvetica,Arial,sans-serif;font-size:19px;color:#0F1E45;margin:0}
  .lx-letter .hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0F1E45;padding-bottom:12px;margin-bottom:18px}
  .lx-letter .hd small{display:block;font-family:Helvetica,Arial,sans-serif;font-size:11px;color:#64748b}
  .lx-letter .logo{width:52px;height:52px;border-radius:12px;background:#0F1E45;color:#fff;display:flex;align-items:center;justify-content:center;font:700 17px Helvetica,Arial,sans-serif}
  .lx-letter .meta{display:flex;justify-content:space-between;font-family:Helvetica,Arial,sans-serif;font-size:12px;color:#475569;margin-bottom:14px}
  .lx-letter h2{font-family:Helvetica,Arial,sans-serif;font-size:14px;letter-spacing:.06em;text-transform:uppercase;color:#0F1E45;margin:20px 0 6px}
  .lx-letter table{width:100%;border-collapse:collapse;font-family:Helvetica,Arial,sans-serif;font-size:12.5px;margin:6px 0}
  .lx-letter td,.lx-letter th{border:1px solid #e2e8f0;padding:6px 9px;text-align:left}.lx-letter th{background:#f1f5f9}
  .lx-letter td.r{text-align:right;font-variant-numeric:tabular-nums}
  .lx-letter ol,.lx-letter ul{margin:4px 0 4px 20px;padding:0}
  .lx-letter .sig{display:flex;justify-content:space-between;margin-top:40px;font-family:Helvetica,Arial,sans-serif;font-size:12.5px}
  .lx-letter .sig div{width:44%;border-top:1px solid #334155;padding-top:6px}
  .lx-letter .ft{margin-top:26px;border-top:1px solid #e2e8f0;padding-top:8px;font-family:Helvetica,Arial,sans-serif;font-size:10.5px;color:#94a3b8;text-align:center}
  @media print{.lx-letter{padding:0}}
</style>`;
function head(school: any, title: string, ref: string, date: string) {
  const s = school || {};
  const addr = [s.campus_address, s.city, s.state, s.pincode].filter(Boolean).join(", ");
  return `<div class="hd"><div><h1>${esc(s.school_name || "Silver Oak High School")}</h1><small>${esc(addr)}</small><small>${esc([s.official_phone, s.official_email].filter(Boolean).join(" · "))}</small></div>
    <div class="logo">${esc((s.school_name || "SO").split(/\s+/).map((w: string) => w[0]).join("").slice(0, 2).toUpperCase())}</div></div>
    <div class="meta"><span>Ref: ${esc(ref)}</span><span>${esc(date)}</span></div><h2 style="text-align:center;margin-top:4px">${esc(title)}</h2>`;
}

export function offerLetterHtml(o: any, c: any, school: any) {
  const A = Number(o.annual_ctc) || 0, M = A / 12; const sp = o.split || {};
  const b = M * (sp.BASIC ?? 0.45), h = M * (sp.HRA ?? 0.2), d = M * (sp.DA ?? 0.1), s = Math.max(0, M - b - h - d);
  const pf = Math.min(1800, Math.round(b * 0.12));
  const rows = [["Basic salary", b], ["House rent allowance (HRA)", h], ["Dearness allowance (DA)", d], ["Special allowance", s]];
  const duties: string[] = o.duties || []; const clauses: string[] = o.clauses || [];
  return `${CSS}<div class="lx-letter">${head(school, "Letter of Offer", o.letter_no || "Draft", fmtDay(o.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10), { day: "numeric", month: "long", year: "numeric" }))}
  <p><b>${esc(c.name)}</b>${c.email ? `<br/>${esc(c.email)}` : ""}${c.phone ? `<br/>${esc(c.phone)}` : ""}</p>
  <p>Dear ${esc(String(c.name).split(" ")[0])},</p>
  <p>We are pleased to offer you the position of <b>${esc(o.designation)}</b> in the ${esc(o.department)} department of ${esc(school?.school_name || "the school")}, reporting to the <b>${esc(o.reporting_to)}</b>. This is a ${esc(String(o.employment_type || "full-time").toLowerCase())} appointment and your date of joining will be <b>${fmtDay(o.joining_date, { day: "numeric", month: "long", year: "numeric" })}</b>.</p>
  <h2>1. Compensation</h2>
  <p>Your annual cost to the school (CTC) will be <b>${money(A, 0)}</b>, paid monthly as below. Statutory deductions apply as per law.</p>
  <table><tr><th>Component</th><th style="text-align:right">Monthly</th><th style="text-align:right">Annual</th></tr>
  ${rows.map(([k, v]) => `<tr><td>${k}</td><td class="r">${money(Math.round(v as number), 0)}</td><td class="r">${money(Math.round((v as number) * 12), 0)}</td></tr>`).join("")}
  <tr><th>Gross salary</th><th style="text-align:right">${money(Math.round(M), 0)}</th><th style="text-align:right">${money(Math.round(A), 0)}</th></tr>
  <tr><td>Employee provident fund (approx.)</td><td class="r">− ${money(pf, 0)}</td><td class="r">− ${money(pf * 12, 0)}</td></tr></table>
  ${o.benefits ? `<p><b>Benefits:</b> ${esc(o.benefits)}.</p>` : ""}
  <h2>2. Role and responsibilities</h2><ol>${duties.map(x => `<li>${esc(x)}</li>`).join("")}</ol>
  <h2>3. Working hours</h2><p>${esc(o.hours)}.</p>
  <h2>4. Probation and confirmation</h2><p>You will be on probation for <b>${esc(o.probation_months)} months</b> from your date of joining. On satisfactory review your appointment will be confirmed in writing. During probation either party may end the appointment with 15 days' notice.</p>
  <h2>5. Notice period</h2><p>After confirmation, either party may end this appointment by giving <b>${esc(o.notice_days)} days'</b> written notice, or salary in lieu of notice.</p>
  <h2>6. Conditions of this offer</h2><ul>${[...clauses, "Your appointment is subject to verification of your documents and references, and a satisfactory police verification and medical fitness report", "You will follow the school's service rules, code of conduct, child-safeguarding (POCSO) and PoSH policies as amended from time to time"].map(x => `<li>${esc(x)}</li>`).join("")}</ul>
  ${o.special_terms ? `<h2>7. Special terms</h2><p>${esc(o.special_terms)}</p>` : ""}
  <p style="margin-top:16px">Please sign and return a copy of this letter by <b>${fmtDay(o.valid_until, { day: "numeric", month: "long", year: "numeric" })}</b> to confirm your acceptance; the offer lapses after that date. On your first day, please bring the original documents listed in the joining checklist.</p>
  <p>We look forward to welcoming you to the school family.</p>
  <div class="sig"><div><b>${esc(o.signatory_name)}</b><br/>${esc(o.signatory_title)}<br/>${esc(school?.school_name || "")}</div><div><b>Accepted by</b><br/>${esc(c.name)}<br/>Signature &amp; date</div></div>
  <div class="ft">This letter is confidential and intended only for the addressee.</div></div>`;
}

export function relievingLetterHtml(e: any, school: any) {
  return `${CSS}<div class="lx-letter">${head(school, "Relieving Letter", `SOHS/HR/RL/${e.id}`, fmtDay(e.closed_at?.slice(0, 10) || e.last_working_day, { day: "numeric", month: "long", year: "numeric" }))}
  <p><b>To whom it may concern</b></p>
  <p>This is to certify that <b>${esc(e.name)}</b> (Employee ID ${esc(e.employee_id || "—")}), ${esc(e.role)}, has been relieved from the services of ${esc(school?.school_name || "the school")} at the close of working hours on <b>${fmtDay(e.last_working_day, { day: "numeric", month: "long", year: "numeric" })}</b>, following ${esc(String(e.type).toLowerCase())}.</p>
  <p>All dues have been settled and the school clearance is complete. We wish ${esc(String(e.name).split(" ")[0])} the very best in the future.</p>
  <div class="sig"><div><b>${esc(school?.principal_name || "Principal")}</b><br/>Principal</div><div><b>HR Department</b><br/>${esc(school?.school_name || "")}</div></div></div>`;
}
export function experienceLetterHtml(e: any, school: any, joined?: string | null) {
  return `${CSS}<div class="lx-letter">${head(school, "Experience Certificate", `SOHS/HR/EC/${e.id}`, fmtDay(e.closed_at?.slice(0, 10) || e.last_working_day, { day: "numeric", month: "long", year: "numeric" }))}
  <p><b>To whom it may concern</b></p>
  <p>This is to certify that <b>${esc(e.name)}</b> worked with ${esc(school?.school_name || "the school")} as <b>${esc(e.role)}</b>${joined ? ` from <b>${fmtDay(joined, { day: "numeric", month: "long", year: "numeric" })}</b>` : ""} to <b>${fmtDay(e.last_working_day, { day: "numeric", month: "long", year: "numeric" })}</b>.</p>
  <p>During this period we found ${esc(String(e.name).split(" ")[0])} sincere, punctual and committed to the students and the school. We wish them success in all future endeavours.</p>
  <div class="sig"><div><b>${esc(school?.principal_name || "Principal")}</b><br/>Principal</div><div></div></div></div>`;
}
