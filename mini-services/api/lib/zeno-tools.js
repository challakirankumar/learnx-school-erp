// ZENO — the school's own answers. Every tool reads the same tables, with the same rules, as the
// screen it links to (attendance = the class registers, fees = the fee desk's own feeDashboard
// rules, leave = the staff leave desk), so ZENO and the app never disagree.
// A tool returns { text, checked, links?, actions? }:
//   text    — markdown (bold, bullets, numbered lists, simple tables); money as {{m:123.45}} tokens
//             that the panel formats in the school's own currency
//   checked — what was looked at ("Attendance"), shown as small chips under the answer
//   links   — "Open …" buttons to the screen where the work is done
//   actions — changes ZENO proposes; nothing is written until the person confirms in the panel
import { all, get } from "./db.js";

/* ---------------------------------------------------------------- roles */
export const LEAD = ["School Admin", "Principal"];
const OFFICE = [...LEAD, "Registrar", "Accounts", "HR Manager", "Auditor"];
const FEES = [...LEAD, "Accounts", "Auditor", "Registrar"];
const LEAVE_DECIDE = [...LEAD, "HOD"];
const LEAVE_VIEW = [...LEAVE_DECIDE, "HR Manager"];
const STAFF_ROLES = [...OFFICE, "HOD", "Teacher", "Transport Manager"];
export const NOTICE_PUBLISH = LEAD;
export const can = {
  fees: (r) => FEES.includes(r),
  leaveView: (r) => LEAVE_VIEW.includes(r),
  leaveDecide: (r) => LEAVE_DECIDE.includes(r),
  students: (r) => STAFF_ROLES.includes(r),
  staff: (r) => [...OFFICE, "HOD"].includes(r),
  admissions: (r) => [...LEAD, "Registrar"].includes(r),
  notices: (r) => NOTICE_PUBLISH.includes(r),
};

/* ---------------------------------------------------------------- small helpers */
const one = (fn, d = null) => { try { return fn(); } catch { return d; } };
export const todayISO = () => new Date().toISOString().slice(0, 10);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtD = (iso) => { if (!iso) return "—"; const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number); return `${d} ${MON[m - 1]} ${y}`; };
const fmtDay = (iso) => { const d = new Date(iso + "T00:00:00Z"); return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()]; };
const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const nf = (n) => Number(n || 0).toLocaleString("en-IN");
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const m = (v) => `{{m:${Math.round(Number(v || 0) * 100) / 100}}}`;
const plural = (n, w, p = w + "s") => `${nf(n)} ${n === 1 ? w : p}`;
const nav = (module, view, params, label) => ({ module, view, params, label });
const link = (label, n) => ({ label, nav: n });
const studentName = "TRIM(st.first_name||' '||COALESCE(st.middle_name||' ','')||COALESCE(st.last_name,''))";
const classOf = "g.name||COALESCE(' · '||sec.name,'')";

/* ---------------------------------------------------------------- understanding a sentence */
let gradeCache = null;
function grades() {
  if (!gradeCache) gradeCache = one(() => all("SELECT id, name, level FROM grades ORDER BY order_no"), []);
  return gradeCache;
}
/** Date, grade, section, gender and a period out of plain words. */
export function entities(text, base = todayISO()) {
  const t = ` ${String(text || "").toLowerCase()} `;
  const e = {};
  if (/\byesterday\b/.test(t)) e.date = addDays(base, -1);
  else if (/\btomorrow\b/.test(t)) e.date = addDays(base, 1);
  else if (/\btoday\b|\bnow\b/.test(t)) e.date = base;
  const iso = t.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (iso) e.date = `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dm = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/) || t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (dm) {
    const [d, mo] = /\d/.test(dm[1]) ? [dm[1], dm[2]] : [dm[2], dm[1]];
    const mi = MON.findIndex((x) => x.toLowerCase() === mo.slice(0, 3));
    let y = Number(base.slice(0, 4));
    const cand = `${y}-${String(mi + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    e.date = cand; e.dateSaid = true;
  }
  if (/\bthis month\b|\bmonth\b/.test(t)) e.period = "month";
  if (/\bthis week\b|\bweek\b/.test(t)) e.period = e.period || "week";
  // grade / class / section: "grade 8", "class 8-B", "8B", "8th b", "KG 1", "UKG"
  let gname = null, sec = null;
  const kg = t.match(/\b(?:kg|k\.g\.)\s*-?\s*([12])\b/) || (t.match(/\blkg\b/) ? [0, "1"] : t.match(/\bukg\b/) ? [0, "2"] : null);
  if (kg) gname = `KG ${kg[1]}`;
  const gm = t.match(/\b(?:grade|class|std|standard)\s*(\d{1,2})(?:st|nd|rd|th)?(?:\s*[- ]?\s*([a-e])\b)?/) || t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*-\s*([a-e])\b/) || t.match(/\b(\d{1,2})([a-e])\b/) || t.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+([a-e])\b/) || t.match(/\b(1[0-2]|[1-9])\s+([a-e])\b(?!\s*(?:week|day|month|year|period|student|teacher|minute|hour)s?\b)/);
  if (!gname && gm) { gname = `Grade ${Number(gm[1])}`; if (gm[2]) sec = gm[2].toUpperCase(); }
  const sm = t.match(/\bsection\s*([a-e])\b/) || (gname && t.match(/\bkg\s*-?\s*[12]\s*-?\s*([a-e])\b/));
  if (sm) sec = sm[1].toUpperCase();
  if (gname) {
    const g = grades().find((x) => x.name.toLowerCase() === gname.toLowerCase());
    if (g) {
      e.gradeId = g.id; e.grade = g.name;
      if (sec) { const s = one(() => get("SELECT id, name FROM sections WHERE grade_id=? AND UPPER(name)=?", [g.id, sec])); if (s) { e.sectionId = s.id; e.section = s.name; } }
    }
  }
  const wd = t.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (wd) e.weekday = wd[1][0].toUpperCase() + wd[1].slice(1);
  if (/\b(girls?|female)\b/.test(t)) e.gender = "Female";
  else if (/\b(boys?|male)\b/.test(t)) e.gender = "Male";
  return e;
}
const scopeLabel = (e) => e.sectionId ? `${e.grade} · ${e.section}` : e.grade || "the school";
function scopeWhere(e, alias = "st") {
  const w = [], p = [];
  if (e.sectionId) { w.push(`${alias}.section_id=?`); p.push(e.sectionId); }
  else if (e.gradeId) { w.push(`${alias}.grade_id=?`); p.push(e.gradeId); }
  return { w: w.length ? " AND " + w.join(" AND ") : "", p };
}

/* ---------------------------------------------------------------- tools */
const PRESENTISH = "('PRESENT','LATE','HALF-DAY','HALF DAY','HALF_DAY')";

/** Student attendance for one day (the class registers). */
export function attendance(e = {}, user) {
  const date = e.date || todayISO();
  const sc = scopeWhere(e);
  const active = one(() => get(`SELECT COUNT(*) c FROM students st WHERE st.status='Active'${sc.w}${e.gender ? " AND UPPER(SUBSTR(st.gender,1,1))=?" : ""}`, [...sc.p, ...(e.gender ? [e.gender[0]] : [])]).c, 0);
  let secW = e.sectionId ? " AND s.section_id=?" : e.gradeId ? " AND s.section_id IN (SELECT id FROM sections WHERE grade_id=?)" : "";
  const secP = e.sectionId ? [e.sectionId] : e.gradeId ? [e.gradeId] : [];
  if (e.gender) { secW += " AND r.student_id IN (SELECT id FROM students WHERE UPPER(SUBSTR(gender,1,1))=?)"; secP.push(e.gender[0]); }
  const totalSections = one(() => get(`SELECT COUNT(*) c FROM sections s2 WHERE 1=1${e.sectionId ? " AND s2.id=?" : e.gradeId ? " AND s2.grade_id=?" : ""}`, e.sectionId ? [e.sectionId] : e.gradeId ? [e.gradeId] : []).c, 0);
  const row = one(() => get(`SELECT COUNT(DISTINCT s.section_id) secs,
      COUNT(DISTINCT CASE WHEN UPPER(r.status) IN ${PRESENTISH} THEN r.student_id END) present,
      COUNT(DISTINCT CASE WHEN UPPER(r.status)='ABSENT' THEN r.student_id END) absent,
      COUNT(DISTINCT CASE WHEN UPPER(r.status)='LATE' THEN r.student_id END) late,
      COUNT(DISTINCT CASE WHEN UPPER(r.status)='LEAVE' THEN r.student_id END) on_leave,
      COUNT(DISTINCT r.student_id) marked
    FROM attendance_sessions s JOIN attendance_records r ON r.session_id=s.id WHERE s.date=?${secW}`, [date, ...secP]), {});
  const when = date === todayISO() ? "today" : `on ${fmtDay(date)}, ${fmtD(date)}`;
  const links = [link("Open Class Attendance", nav("academics", "class-attendance", undefined, "Class Attendance"))];
  const where = (e.gender ? ` (${e.gender === "Female" ? "girls" : "boys"})` : "") + (e.grade ? ` in ${scopeLabel(e)}` : "");
  if (!row?.marked) {
    const last = one(() => get(`SELECT s.date d, COUNT(DISTINCT CASE WHEN UPPER(r.status) IN ${PRESENTISH} THEN r.student_id END) p, COUNT(DISTINCT r.student_id) n
      FROM attendance_sessions s JOIN attendance_records r ON r.session_id=s.id WHERE s.date < ?${secW} GROUP BY s.date ORDER BY s.date DESC LIMIT 1`, [date, ...secP]));
    let text = `No attendance has been marked${where} ${when} yet — **all ${nf(active)} active students** are still unmarked (0 of ${plural(totalSections, "section")} submitted).`;
    if (last) text += `\n\nThe most recent register was on **${fmtD(last.d)}**: ${nf(last.p)} of ${nf(last.n)} marked students were present (${pct(last.p, last.n)}%).`;
    return { text, checked: ["Attendance"], links };
  }
  const unmarked = Math.max(0, active - row.marked);
  let text = `**${nf(row.present)} of ${nf(row.marked)}** students marked${where} ${when} are present (**${pct(row.present, row.marked)}%**).`;
  const bits = [`- Absent: **${nf(row.absent)}**`];
  if (row.late) bits.push(`- Late: ${nf(row.late)} (counted as present)`);
  if (row.on_leave) bits.push(`- On leave: ${nf(row.on_leave)}`);
  bits.push(`- Sections submitted: ${nf(row.secs)} of ${nf(totalSections)}`);
  if (unmarked) bits.push(`- Not yet marked: ${nf(unmarked)} of ${nf(active)} active students`);
  text += "\n\n" + bits.join("\n");
  if (can.students(user?.role) && row.absent && (e.wantNames || row.absent <= 12)) {
    const abs = one(() => all(`SELECT DISTINCT ${studentName} name, ${classOf} cls FROM attendance_sessions s JOIN attendance_records r ON r.session_id=s.id
      JOIN students st ON st.id=r.student_id LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id
      WHERE s.date=? AND UPPER(r.status)='ABSENT'${secW} ORDER BY g.order_no, sec.name, name LIMIT 15`, [date, ...secP]), []);
    if (abs.length) text += `\n\n**Absent${row.absent > abs.length ? ` (first ${abs.length})` : ""}:**\n` + abs.map((a) => `- ${a.name} — ${a.cls}`).join("\n");
  }
  return { text, checked: ["Attendance"], links };
}

/** Staff attendance for one day (the staff register). */
export function staffAttendance(e = {}) {
  const date = e.date || todayISO();
  const total = one(() => get("SELECT COUNT(*) c FROM users WHERE status='Active' AND role NOT IN ('Parent','Student','Visitor')").c, 0);
  const r = one(() => get(`SELECT COUNT(DISTINCT employee_id) marked,
      COUNT(DISTINCT CASE WHEN UPPER(status) IN ('PRESENT','LATE','HALF DAY','HALF-DAY') THEN employee_id END) present,
      COUNT(DISTINCT CASE WHEN UPPER(status)='ABSENT' THEN employee_id END) absent,
      COUNT(DISTINCT CASE WHEN UPPER(status)='LEAVE' THEN employee_id END) leave
    FROM staff_attendance WHERE date=?`, [date]), {});
  const when = date === todayISO() ? "today" : `on ${fmtD(date)}`;
  const links = [link("Open Staff register", nav("academics", "class-attendance", undefined, "Class Attendance"))];
  const onLeave = one(() => all(`SELECT u.name, lt.name type FROM leave_requests lr JOIN users u ON u.id=lr.employee_id LEFT JOIN leave_types lt ON lt.id=lr.leave_type_id
    WHERE lr.status='Approved' AND ? BETWEEN lr.from_date AND lr.to_date ORDER BY u.name LIMIT 10`, [date]), []);
  let text;
  if (!r?.marked) text = `The staff register has not been marked ${when} yet (${plural(total, "staff member")} on the roll).`;
  else text = `**${nf(r.present)} of ${nf(r.marked)}** staff marked ${when} are present (${pct(r.present, r.marked)}%) — ${nf(r.absent)} absent, ${nf(r.leave)} on leave.`;
  if (onLeave.length) text += `\n\n**On approved leave ${when}:**\n` + onLeave.map((x) => `- ${x.name} — ${x.type || "Leave"}`).join("\n");
  else {
    text += `\n\nNobody is on approved leave ${when}.`;
    const next = one(() => get(`SELECT u.name, lr.from_date, lr.to_date FROM leave_requests lr JOIN users u ON u.id=lr.employee_id
      WHERE lr.status='Approved' AND lr.from_date > ? ORDER BY lr.from_date LIMIT 1`, [date]));
    const pend = one(() => get("SELECT COUNT(*) c FROM leave_requests WHERE status='Pending'").c, 0);
    if (next) text += ` The next approved leave is **${next.name}**, ${fmtD(next.from_date)} to ${fmtD(next.to_date)}.`;
    if (pend) text += ` ${plural(pend, "request")} ${pend === 1 ? "is" : "are"} waiting for a decision.`;
  }
  return { text, checked: ["Staff attendance", "Leave"], links, followups: onLeave.length ? [] : ["Show pending leave requests"] };
}

/** Leave requests waiting for a decision (with Approve / Reject proposals for those who decide). */
export function pendingLeave(e = {}, user, { name } = {}) {
  const p = [];
  let w = "lr.status='Pending'";
  if (name) { w += " AND LOWER(u.name) LIKE ?"; p.push(`%${name.toLowerCase()}%`); }
  const rows = one(() => all(`SELECT lr.id, u.name, lt.name type, lr.from_date, lr.to_date, lr.days, lr.reason, lr.applied_at
    FROM leave_requests lr JOIN users u ON u.id=lr.employee_id LEFT JOIN leave_types lt ON lt.id=lr.leave_type_id
    WHERE ${w} ORDER BY lr.from_date, lr.id`, p), []);
  const links = [link("Open Leave desk", nav("staff", "leave", undefined, "Leave Management"))];
  if (!rows.length) return { text: name ? `There is no pending leave request from anyone named “${name}”.` : "There are **no pending leave requests** — every request has a decision.", checked: ["Pending leave requests"], links };
  const shown = rows.slice(0, 6);
  let text = `There ${rows.length === 1 ? "is **one** pending leave request" : `are **${nf(rows.length)} pending leave requests**`}${rows.length > shown.length ? ` — the ${shown.length} starting soonest:` : ":"}\n\n`;
  text += shown.map((r, i) => `${i + 1}. **${r.name}** — ${r.type || "Leave"}, ${fmtD(r.from_date)}${r.to_date !== r.from_date ? ` to ${fmtD(r.to_date)}` : ""} (${plural(r.days, "day")})${r.reason ? `\n   Reason: ${String(r.reason).slice(0, 120)}` : ""}`).join("\n");
  const actions = [];
  if (can.leaveDecide(user?.role)) {
    for (const r of shown.slice(0, 3)) {
      const what = `${r.name}'s ${(r.type || "leave").toLowerCase()} (${plural(r.days, "day")}, ${fmtD(r.from_date)})`;
      actions.push({ kind: "leave_decide", label: `Approve ${r.name.split(" ").slice(-1)[0]}`, tone: "good", args: { id: r.id, decision: "approve" }, person: r.name, detail: `${r.type || "Leave"} · ${plural(r.days, "day")} from ${fmtD(r.from_date)}`, summary: `Approve ${what}` });
      actions.push({ kind: "leave_decide", label: `Reject ${r.name.split(" ").slice(-1)[0]}`, tone: "bad", needsNote: true, args: { id: r.id, decision: "reject" }, person: r.name, detail: `${r.type || "Leave"} · ${plural(r.days, "day")} from ${fmtD(r.from_date)}`, summary: `Reject ${what}` });
    }
    text += `\n\nWould you like to approve or reject ${rows.length === 1 ? "it" : "any of them"}? Nothing changes until you confirm.`;
  }
  return { text, checked: ["Pending leave requests"], links, actions };
}

/** Overdue fees — the fee desk's own rule: balance left after the due date, cancelled bills left out. */
export function overdueFees(e = {}) {
  const t = todayISO();
  const sc = scopeWhere(e);
  const k = one(() => get(`SELECT COUNT(*) n, COALESCE(SUM(i.balance),0) amt, COUNT(DISTINCT i.student_id) students
    FROM invoices i JOIN students st ON st.id=i.student_id WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date<?${sc.w}`, [t, ...sc.p]), {});
  const links = [link("Open Recover dues", nav("finance", "section", { s: "fees" }, "Fees"))];
  if (!k?.n) return { text: `No fees are overdue${e.grade ? ` in ${scopeLabel(e)}` : ""} — every bill past its due date is fully paid.`, checked: ["Overdue fees"], links };
  const top = one(() => all(`SELECT ${studentName} name, ${classOf} cls, SUM(i.balance) bal, MIN(i.due_date) oldest
    FROM invoices i JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id
    WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date<?${sc.w} GROUP BY st.id ORDER BY bal DESC LIMIT 8`, [t, ...sc.p]), []);
  const age = one(() => get(`SELECT
      COALESCE(SUM(CASE WHEN julianday(?)-julianday(i.due_date) <= 30 THEN i.balance END),0) a30,
      COALESCE(SUM(CASE WHEN julianday(?)-julianday(i.due_date) BETWEEN 31 AND 90 THEN i.balance END),0) a90,
      COALESCE(SUM(CASE WHEN julianday(?)-julianday(i.due_date) > 90 THEN i.balance END),0) a90p
    FROM invoices i JOIN students st ON st.id=i.student_id WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date<?${sc.w}`, [t, t, t, t, ...sc.p]), {});
  let text = `**${m(k.amt)}** is overdue${e.grade ? ` in ${scopeLabel(e)}` : ""} across **${plural(k.n, "invoice")}** from **${plural(k.students, "student")}**.\n\n`;
  text += `- Up to 30 days late: ${m(age.a30)}\n- 31–90 days late: ${m(age.a90)}\n- More than 90 days late: ${m(age.a90p)}`;
  if (top.length) text += `\n\n**Largest overdue balances:**\n\n| Student | Class | Overdue | Due since |\n|---|---|---|---|\n` + top.map((x) => `| ${x.name} | ${x.cls} | ${m(x.bal)} | ${fmtD(x.oldest)} |`).join("\n");
  if (!e.grade) {
    const byG = one(() => all(`SELECT g.name grade, SUM(i.balance) amt FROM invoices i JOIN students st ON st.id=i.student_id JOIN grades g ON g.id=st.grade_id
      WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date<? GROUP BY g.id ORDER BY amt DESC LIMIT 3`, [t]), []);
    if (byG.length) text += `\n\nMost overdue by grade: ${byG.map((g) => `${g.grade} (${m(g.amt)})`).join(", ")}.`;
  }
  return { text, checked: ["Overdue fees"], links };
}

/** Fee money received — payments and counter receipts, exactly as the fee desk counts them. */
export function feeCollection(e = {}) {
  const t = todayISO();
  const COLL = `SELECT paid_at, amount, mode FROM payments WHERE status='Success'
    UNION ALL SELECT receipt_date paid_at, total amount, 'Counter' mode FROM bnr_receipts WHERE status IN ('issued','revised')`;
  const month = e.period === "month";
  const where = month ? "substr(paid_at,1,7)=?" : "substr(paid_at,1,10)=?";
  const key = month ? t.slice(0, 7) : (e.date || t);
  const r = one(() => get(`SELECT COALESCE(SUM(amount),0) v, COUNT(*) n FROM (${COLL}) WHERE ${where}`, [key]), { v: 0, n: 0 });
  const modes = one(() => all(`SELECT mode, SUM(amount) v, COUNT(*) n FROM (${COLL}) WHERE ${where} GROUP BY mode ORDER BY v DESC`, [key]), []);
  const when = month ? `this month (${MON[Number(t.slice(5, 7)) - 1]} ${t.slice(0, 4)})` : key === t ? "today" : `on ${fmtD(key)}`;
  let text = r.n ? `**${m(r.v)}** in fees was received ${when} across **${plural(r.n, "receipt")}**.` : `No fee money has been received ${when} yet.`;
  if (modes.length > 1) text += "\n\n" + modes.map((x) => `- ${x.mode || "Other"}: ${m(x.v)} (${plural(x.n, "receipt")})`).join("\n");
  return { text, checked: ["Fee collections"], links: [link("Open Fees", nav("finance", "section", { s: "fees" }, "Fees"))] };
}

/** Student numbers, optionally for one grade / section / gender. */
export function studentCount(e = {}) {
  const sc = scopeWhere(e);
  // gender is stored as F / M / Female / Male — match on the first letter
  const gw = e.gender ? " AND UPPER(SUBSTR(st.gender,1,1))=?" : "", gp = e.gender ? [e.gender[0]] : [];
  const n = one(() => get(`SELECT COUNT(*) c FROM students st WHERE st.status='Active'${sc.w}${gw}`, [...sc.p, ...gp]).c, 0);
  const who = e.gender === "Female" ? "girls" : e.gender === "Male" ? "boys" : "active students";
  let text = `There are **${nf(n)} ${who}** in ${scopeLabel(e)}.`;
  if (!e.sectionId) {
    const by = e.gradeId
      ? one(() => all(`SELECT sec.name k, COUNT(*) c FROM students st JOIN sections sec ON sec.id=st.section_id WHERE st.status='Active' AND st.grade_id=?${gw} GROUP BY sec.id ORDER BY sec.name`, [e.gradeId, ...gp]), [])
      : one(() => all(`SELECT g.name k, COUNT(*) c FROM students st JOIN grades g ON g.id=st.grade_id WHERE st.status='Active'${gw} GROUP BY g.id ORDER BY g.order_no`, gp), []);
    if (by.length) text += "\n\n" + by.map((x) => `- ${e.gradeId ? "Section " : ""}${x.k}: ${nf(x.c)}`).join("\n");
  }
  if (!e.gender) {
    const gd = one(() => all(`SELECT gender k, COUNT(*) c FROM students st WHERE st.status='Active'${sc.w} GROUP BY gender`, sc.p), []);
    const girls = gd.find((x) => /^f/i.test(x.k || ""))?.c || 0, boys = gd.find((x) => /^m/i.test(x.k || ""))?.c || 0;
    if (girls || boys) text += `\n\nGirls: ${nf(girls)} · Boys: ${nf(boys)}`;
  }
  return { text, checked: ["Students"], links: [link("Open Student Directory", nav("students", "directory", undefined, "Student Directory"))] };
}

/** Staff numbers by role. */
export function staffCount() {
  const rows = one(() => all("SELECT role k, COUNT(*) c FROM users WHERE status='Active' AND role NOT IN ('Parent','Student','Visitor') GROUP BY role ORDER BY c DESC"), []);
  const total = rows.reduce((s, x) => s + x.c, 0);
  return { text: `There are **${nf(total)} active staff accounts**:\n\n` + rows.map((x) => `- ${x.k}: ${nf(x.c)}`).join("\n"), checked: ["Staff"], links: [link("Open Staff", nav("staff", undefined, undefined, "Staff"))] };
}

/** One student (or a short list to choose from) by name or admission number. */
export function findStudent(q, user) {
  const s = String(q || "").trim();
  if (s.length < 2) return null;
  const like = `%${s.toLowerCase()}%`;
  const rows = one(() => all(`SELECT st.id, st.admission_no, ${studentName} name, ${classOf} cls, st.roll_no, st.gender, st.dob, st.status, st.admission_date,
      gu.full_name guardian, gu.phone FROM students st LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id
      LEFT JOIN guardians gu ON gu.id=st.guardian_id
      WHERE LOWER(${studentName}) LIKE ? OR LOWER(st.admission_no)=? ORDER BY st.status='Active' DESC, name LIMIT 9`, [like, s.toLowerCase()]), []);
  if (!rows.length) return null;
  const exact = rows.filter((r) => r.name.toLowerCase() === s.toLowerCase() || String(r.admission_no).toLowerCase() === s.toLowerCase());
  if (rows.length > 1 && exact.length !== 1) {
    return { text: `I found **${rows.length === 9 ? "several" : rows.length} students** matching “${s}”. Which one do you mean?\n\n` + rows.slice(0, 8).map((r) => `- **${r.name}** — ${r.cls} (${r.admission_no})`).join("\n"),
      checked: ["Students"], followups: rows.slice(0, 4).map((r) => `Show ${r.name} (${r.admission_no})`) };
  }
  const r = exact[0] || rows[0];
  const att = one(() => get(`SELECT COUNT(*) n, SUM(CASE WHEN UPPER(r.status) IN ${PRESENTISH} THEN 1 ELSE 0 END) p FROM attendance_records r JOIN attendance_sessions s ON s.id=r.session_id WHERE r.student_id=? AND s.date >= date(?, '-365 day')`, [r.id, todayISO()]), {});
  let text = `**${r.name}** — ${r.cls}${r.roll_no ? `, roll ${r.roll_no}` : ""}\n\n- Admission no: ${r.admission_no}\n- Status: ${r.status}${r.admission_date ? ` (admitted ${fmtD(r.admission_date)})` : ""}`;
  if (r.guardian) text += `\n- Guardian: ${r.guardian}${r.phone && can.students(user?.role) ? ` · ${OFFICE.includes(user?.role) ? r.phone : "•••• " + String(r.phone).slice(-4)}` : ""}`;
  if (att?.n) text += `\n- Attendance (last 12 months): ${pct(att.p, att.n)}% of ${nf(att.n)} marked days`;
  const checked = ["Students", ...(att?.n ? ["Attendance"] : [])];
  if (can.fees(user?.role)) {
    const f = one(() => get(`SELECT COALESCE(SUM(balance),0) bal, COALESCE(SUM(CASE WHEN due_date<? THEN balance END),0) od FROM invoices WHERE student_id=? AND status<>'Cancelled' AND balance>0.009`, [todayISO(), r.id]), {});
    text += `\n- Fee balance: ${m(f.bal)}${f.od > 0.009 ? ` (**${m(f.od)} overdue**)` : ""}`;
    checked.push("Fees");
  }
  return { text, checked, links: [link("Open student profile", nav("students", "profile", { id: r.id }, r.name))] };
}

/** Admissions pipeline at a glance (the Admissions home's own figures). */
export function admissionsSummary(builders) {
  const a = one(() => builders.admissions(), null);
  if (!a) return { text: "I couldn't read the admissions figures just now.", checked: ["Admissions"] };
  const c = a.cards;
  let text = `**${nf(c.management?.value)} active applicants** in the pipeline · ${nf(c.kg?.value)} for KG · ${nf(c.visits?.value)} campus visits scheduled · ${nf(c.settings?.value)} grades open for intake${c.settings?.hint ? ` (${c.settings.hint})` : ""}.`;
  if (a.attention?.length) text += "\n\n**Needs attention:**\n" + a.attention.map((x) => `- ${x.text}`).join("\n");
  return { text, checked: ["Admissions"], links: [link("Open Admission Management", nav("admissions", "pipeline", undefined, "Admission Management"))] };
}

/** Upcoming events (and the most recent one when nothing is ahead). */
export function events() {
  const t = todayISO();
  const ahead = one(() => all("SELECT title, kind, start_date, end_date, venue FROM school_events WHERE COALESCE(end_date,start_date) >= ? ORDER BY start_date LIMIT 6", [t]), []);
  const links = [link("Open Events", nav("communication", "events", undefined, "Events"))];
  if (ahead.length) return { text: "**Coming up:**\n\n" + ahead.map((x) => `- **${x.title}** — ${fmtD(x.start_date)}${x.end_date && x.end_date !== x.start_date ? ` to ${fmtD(x.end_date)}` : ""}${x.venue ? `, ${x.venue}` : ""} (${x.kind})`).join("\n"), checked: ["School calendar"], links };
  const last = one(() => get("SELECT title, start_date FROM school_events ORDER BY start_date DESC LIMIT 1"));
  return { text: `There are no upcoming events on the school calendar.${last ? ` The last one was **${last.title}** on ${fmtD(last.start_date)}.` : ""}`, checked: ["School calendar"], links };
}

/** The latest notices on the notice board. */
export function notices() {
  const rows = one(() => all("SELECT title, audience, COALESCE(published_at,'') at FROM announcements WHERE COALESCE(status,'ACTIVE')='ACTIVE' ORDER BY COALESCE(published_at,'') DESC, id DESC LIMIT 5"), []);
  if (!rows.length) return { text: "The notice board is empty.", checked: ["Notice board"] };
  return { text: "**Latest notices:**\n\n" + rows.map((x) => `- **${x.title}**${x.audience ? ` — for ${x.audience}` : ""}${x.at ? ` (${fmtD(x.at)})` : ""}`).join("\n"), checked: ["Notice board"],
    links: [link("Open Notice board", nav("communication", "alerts", undefined, "Notifications & Alerts"))] };
}

/** Birthdays today among active students and staff. */
export function birthdays() {
  const md = todayISO().slice(5);
  const st = one(() => all(`SELECT ${studentName} name, ${classOf} cls FROM students st LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id WHERE st.status='Active' AND substr(st.dob,6,5)=? ORDER BY g.order_no LIMIT 20`, [md]), []);
  if (!st.length) return { text: "No student has a birthday today.", checked: ["Students"] };
  return { text: `🎂 **${plural(st.length, "student")}** ${st.length === 1 ? "has a birthday" : "have birthdays"} today:\n\n` + st.map((x) => `- ${x.name} — ${x.cls}`).join("\n"), checked: ["Students"] };
}

/** What needs attention today, across the modules this person can see. */
export function attentionToday(user, builders) {
  const role = user?.role;
  const items = [];
  const checked = [];
  const t = todayISO();
  const regs = one(() => get("SELECT COUNT(DISTINCT section_id) c FROM attendance_sessions WHERE date=?", [t]).c, 0);
  const secs = one(() => get("SELECT COUNT(*) c FROM sections").c, 0);
  if (can.students(role) && secs && regs < secs) { items.push(regs ? `**${nf(secs - regs)} of ${nf(secs)}** class registers not submitted yet` : `**No class register** submitted yet today (${nf(secs)} sections)`); checked.push("Attendance"); }
  if (can.leaveView(role)) { const n = one(() => get("SELECT COUNT(*) c FROM leave_requests WHERE status='Pending'").c, 0); if (n) items.push(`**${plural(n, "leave request")}** waiting for a decision`); checked.push("Leave"); }
  if (can.fees(role)) {
    const k = one(() => get("SELECT COUNT(*) n, COALESCE(SUM(balance),0) amt FROM invoices WHERE balance>0.009 AND status<>'Cancelled' AND due_date<?", [t]), {});
    if (k?.n) items.push(`**${m(k.amt)}** overdue across ${plural(k.n, "invoice")}`); checked.push("Fees");
  }
  if (can.admissions(role)) { const a = one(() => builders.admissions(), null); for (const x of (a?.attention || []).slice(0, 3)) items.push(x.text); checked.push("Admissions"); }
  if (can.students(role)) { const s = one(() => builders.students(), null); for (const x of (s?.attention || []).filter((x) => !/register/.test(x.text)).slice(0, 2)) items.push(x.text); }
  const ev = one(() => get("SELECT title, start_date FROM school_events WHERE start_date BETWEEN ? AND date(?, '+7 day') ORDER BY start_date LIMIT 1", [t, t]));
  if (ev) items.push(`Coming up: **${ev.title}** on ${fmtD(ev.start_date)}`);
  if (!items.length) return { text: "Nothing needs your attention right now — all clear. ✅", checked: checked.length ? checked : ["Overview"] };
  return { text: `Here's what needs attention today (${fmtDay(t)}, ${fmtD(t)}):\n\n` + items.map((x) => `- ${x}`).join("\n"), checked: [...new Set(checked)] };
}

/* ---------------------------------------------------------------- drafting a notice */
const FIXED_HOLIDAYS = [["new year", "01-01"], ["republic day", "01-26"], ["independence day", "08-15"], ["gandhi jayanti", "10-02"], ["christmas", "12-25"]];
const OCCASIONS = ["christmas", "new year", "diwali", "deepavali", "holi", "eid", "pongal", "sankranti", "dussehra", "onam", "republic day", "independence day", "gandhi jayanti", "good friday", "ganesh chaturthi", "ugadi", "winter break", "summer vacation", "rain"];
/* ---------------------------------------------------------------- timetable (the Smart Timetable's own slots) */
const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SHORT_SUBJ = { "mathematics": "Maths", "english": "Eng", "science": "Sci", "social studies": "SSt", "computer science": "Comp", "physical education": "PE", "environmental studies": "EVS", "general knowledge": "GK", "art & craft": "Art", "art and craft": "Art", "moral science": "Moral", "hindi": "Hin", "kannada": "Kan", "sanskrit": "Skt", "french": "Fre", "physics": "Phy", "chemistry": "Chem", "biology": "Bio", "history": "Hist", "geography": "Geo", "economics": "Eco", "accountancy": "Acc", "business studies": "BSt", "political science": "Pol", "music": "Music", "dance": "Dance" };
const shortSubj = (n) => SHORT_SUBJ[String(n || "").toLowerCase()] || String(n || "—");
const hm = (t) => String(t || "").slice(0, 5);
const toMin = (t) => { const [h, mi] = String(t || "0:0").split(":").map(Number); return h * 60 + (mi || 0); };
const secLabel = (g, s) => `${g}-${s}`;
/** Which day the person means: a weekday they named, today/tomorrow, else today (Sunday → Monday). */
function dayFor(e, text) {
  if (e.weekday) return { day: e.weekday, said: true };
  const base = /\btomorrow\b/i.test(text) ? addDays(todayISO(), 1) : todayISO();
  const d = fmtDay(base);
  return { day: d, said: /\b(today|tomorrow)\b/i.test(text), iso: base };
}
function dayRows(slots, { withClass = false } = {}) {
  const rows = [];
  slots.forEach((t, i) => {
    const prev = slots[i - 1];
    if (prev && !withClass && toMin(t.start_time) - toMin(prev.end_time) >= 10) rows.push(`| — | ${hm(prev.end_time)}–${hm(t.start_time)} | ${toMin(t.start_time) - toMin(prev.end_time) >= 25 ? "Lunch break" : "Short break"} | |`);
    rows.push(withClass ? `| ${t.period} | ${hm(t.start_time)}–${hm(t.end_time)} | **${t.cls}** | ${t.subject} |` : `| ${t.period} | ${hm(t.start_time)}–${hm(t.end_time)} | **${t.subject}** | ${t.teacher || "—"} |`);
  });
  return rows;
}
function staffByName(text) {
  const t = ` ${String(text || "").toLowerCase().replace(/[^a-z\s.]/g, " ").replace(/\s+/g, " ")} `;
  const staff = one(() => all("SELECT id, name, role FROM users WHERE role NOT IN ('Parent','Student','Visitor') AND name IS NOT NULL"), []);
  const full = staff.filter((u) => t.includes(` ${u.name.toLowerCase()} `));
  if (full.length) return full.sort((a, b) => b.name.length - a.name.length).slice(0, 1);
  const tokens = t.trim().split(" ").filter((w) => w.length > 2);
  const hits = staff.filter((u) => { const parts = u.name.toLowerCase().split(/\s+/); return parts.length > 1 && parts.every((p) => tokens.includes(p)); });
  return hits.slice(0, 3);
}
export function timetable(e = {}, text = "", user = {}) {
  const checked = ["Timetable"];
  const ttLink = (secId, label = "Open Smart Timetable") => link(label, nav("academics", "timetable", secId ? { section_id: secId } : undefined, "Smart Timetable"));
  const subjects = one(() => all("SELECT id, name FROM subjects"), []);
  const subj = subjects.filter((x) => new RegExp(`\\b${x.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(String(text).toLowerCase()) || (x.name === "Mathematics" && /\bmaths?\b/i.test(text)))
    .sort((a, b) => b.name.length - a.name.length)[0];
  const { day, said } = dayFor(e, text);

  // "class teacher of 7-B"
  if (/\bclass\s*teacher\b/i.test(text) && e.sectionId) {
    const s = get(`SELECT s.name, g.name grade, u.name teacher FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?`, [e.sectionId]);
    return { text: s?.teacher ? `The class teacher of **${secLabel(s.grade, s.name)}** is **${s.teacher}**.` : `**${secLabel(e.grade, e.section)}** has no class teacher assigned yet — you can allot one in Smart Timetable.`, checked: ["Sections"], links: [ttLink(e.sectionId)], followups: [`Timetable of ${secLabel(e.grade, e.section)}`] };
  }
  // "who teaches maths in 7-B"
  if (/\b(who|which teacher)\b[\w\s]{0,20}\b(teach|teaches|takes?|handles?)\b|\bteacher (for|of)\b/i.test(text) && subj && e.sectionId) {
    const rows = all(`SELECT u.name, COUNT(*) n FROM timetable_slots t LEFT JOIN users u ON u.id=t.teacher_id WHERE t.section_id=? AND t.subject_id=? GROUP BY t.teacher_id ORDER BY n DESC`, [e.sectionId, subj.id]);
    const lbl = secLabel(e.grade, e.section);
    if (!rows.length) return { text: `**${subj.name}** isn't on **${lbl}**'s timetable.`, checked, links: [ttLink(e.sectionId)] };
    return { text: `**${rows[0].name || "No teacher yet"}** teaches **${subj.name}** in **${lbl}** — ${plural(rows[0].n, "period")} a week.${rows.length > 1 ? `\n\nAlso: ${rows.slice(1).map((r) => `${r.name} (${plural(r.n, "period")})`).join(", ")}.` : ""}`, checked, links: [ttLink(e.sectionId)], followups: [`Timetable of ${lbl}`] };
  }

  // a section's timetable
  if (e.sectionId) {
    const lbl = secLabel(e.grade, e.section);
    const slots = all(`SELECT t.day, t.period, t.start_time, t.end_time, sub.name subject, u.name teacher
      FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id LEFT JOIN users u ON u.id=t.teacher_id WHERE t.section_id=? ORDER BY t.period`, [e.sectionId]);
    if (!slots.length) return { text: `**${lbl}** has no timetable yet. It can be generated in Smart Timetable.`, checked, links: [ttLink(e.sectionId)] };
    const days = WEEK.filter((d) => slots.some((x) => x.day === d));
    const ct = one(() => get("SELECT u.name FROM sections s LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.id=?", [e.sectionId])?.name);
    const wantWeek = /\b(week(ly)?|full|whole|entire|all days)\b/i.test(text);
    let showDay = days.includes(day) ? day : days[(WEEK.indexOf(day) + 1) % days.length] || days[0];
    const lines = [`**${lbl}** timetable${ct ? ` · Class teacher: **${ct}**` : ""}`];
    if (!wantWeek) {
      const ds = slots.filter((x) => x.day === showDay);
      const note = showDay !== day ? ` (${day} is not a school day — showing ${showDay})` : "";
      lines.push("", `### ${showDay}${showDay === fmtDay(todayISO()) ? " · today" : showDay === fmtDay(addDays(todayISO(), 1)) && /\btomorrow\b/i.test(text) ? " · tomorrow" : ""}${note}`, "", "| # | Time | Subject | Teacher |", "|---|---|---|---|", ...dayRows(ds));
    }
    // the whole week, compact
    const maxP = Math.max(...slots.map((x) => x.period));
    const head = `| # | ${days.map((d) => d.slice(0, 3)).join(" | ")} |`;
    const grid = [head, `|${"---|".repeat(days.length + 1)}`];
    for (let pn = 1; pn <= maxP; pn++) {
      const anyRow = slots.find((x) => x.period === pn);
      if (!anyRow) continue;
      grid.push(`| ${pn} | ${days.map((d) => shortSubj(slots.find((x) => x.day === d && x.period === pn)?.subject) || "—").join(" | ")} |`);
    }
    const used = [...new Set(slots.map((x) => x.subject))].filter((n) => shortSubj(n) !== n).sort();
    lines.push("", "### Whole week", "", ...grid);
    if (used.length) lines.push("", `*${used.map((n) => `${shortSubj(n)} = ${n}`).join(" · ")}*`);
    const others = days.filter((d) => d !== showDay).slice(0, 2);
    return { text: lines.join("\n"), checked, links: [ttLink(e.sectionId)],
      followups: [...others.map((d) => `${d} timetable of ${lbl}`), `Class teacher of ${lbl}`].slice(0, 3) };
  }

  // a teacher's timetable: "my timetable", "timetable of Tara Kapoor"
  const mine = /\b(my|mine)\b/i.test(text) && !["Parent", "Student"].includes(user.role);
  const who = mine ? [{ id: user.id, name: user.name }] : staffByName(text);
  if (who.length === 1) {
    const tch = who[0];
    const slots = all(`SELECT t.day, t.period, t.start_time, t.end_time, sub.name subject, u.name teacher, g.name||'-'||s.name cls
      FROM timetable_slots t JOIN subjects sub ON sub.id=t.subject_id LEFT JOIN users u ON u.id=t.teacher_id
      JOIN sections s ON s.id=t.section_id JOIN grades g ON g.id=s.grade_id WHERE t.teacher_id=? ORDER BY t.period`, [tch.id]);
    if (!slots.length) return { text: `${mine ? "You have" : `**${tch.name}** has`} no periods on the timetable.`, checked, links: [ttLink()] };
    const days = WEEK.filter((d) => slots.some((x) => x.day === d));
    // the day asked for; if it has no periods, say so and show the next day that has
    const nextDay = days.find((d) => WEEK.indexOf(d) > WEEK.indexOf(day)) || days[0];
    const showDay = days.includes(day) ? day : nextDay;
    const ds = slots.filter((x) => x.day === showDay);
    const classes = [...new Set(slots.map((x) => x.cls))];
    const gap = showDay !== day ? `${mine ? "You have" : `${tch.name.split(" ")[0]} has`} no periods on **${day}**${said ? "" : " (today)"}. Next: **${showDay}**.` : "";
    const lines = [`${mine ? "You teach" : `**${tch.name}** teaches`} **${plural(slots.length, "period")}** a week across ${plural(classes.length, "class", "classes")}.`, ...(gap ? ["", gap] : []), "",
      `### ${showDay}${showDay === fmtDay(todayISO()) ? " · today" : ""} — ${plural(ds.length, "period")}`, "",
      ...(ds.length ? ["| # | Time | Class | Subject |", "|---|---|---|---|", ...dayRows(ds, { withClass: true })] : ["No periods that day."]),
      "", "### Periods per day", "", `| ${days.map((d) => d.slice(0, 3)).join(" | ")} |`, `|${"---|".repeat(days.length)}`, `| ${days.map((d) => slots.filter((x) => x.day === d).length).join(" | ")} |`];
    return { text: lines.join("\n"), checked, links: [ttLink()], followups: days.filter((d) => d !== showDay).slice(0, 2).map((d) => `${mine ? "My" : `${tch.name}'s`} ${d} timetable`) };
  }
  if (who.length > 1) return { text: `Which teacher do you mean?`, checked: ["Staff"], followups: who.map((u) => `Timetable of ${u.name}`) };

  // only a grade: pick the section
  if (e.gradeId) {
    const secs = all(`SELECT s.id, s.name, u.name teacher FROM sections s LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.grade_id=? ORDER BY s.name`, [e.gradeId]);
    return { text: `**${e.grade}** has ${plural(secs.length, "section")}. Which one?\n\n${secs.map((x) => `- **${e.grade}-${x.name}**${x.teacher ? ` — class teacher ${x.teacher}` : ""}`).join("\n")}`, checked, links: [ttLink()], followups: secs.slice(0, 5).map((x) => `Timetable of ${e.grade}-${x.name}`) };
  }
  return { text: `Which class or teacher? For example **“timetable of Grade 7-B”**, **“Monday timetable of 8-A”**, **“my timetable”** or **“who teaches Maths in 7-B”**.`, checked: [], links: [ttLink()],
    followups: ["Timetable of Grade 7-B", "My timetable", "Who teaches Mathematics in Grade 7-B?"] };
}

/** Exam dates (the exams table the Examinations screens use): upcoming first, optionally one grade. */
export function examSchedule(e = {}) {
  const today = todayISO();
  const w = e.gradeId ? " AND x.grade_id=?" : "", p = e.gradeId ? [e.gradeId] : [];
  const up = one(() => all(`SELECT x.name, x.term, x.exam_date, g.name grade FROM exams x LEFT JOIN grades g ON g.id=x.grade_id
    WHERE x.exam_date >= ?${w} ORDER BY x.exam_date, g.order_no LIMIT 40`, [today, ...p]), []);
  const scope = e.grade || "the school";
  const examsLink = link("Open Examinations", nav("academics", "exams", undefined, "Examinations"));
  if (!up.length) {
    const last = one(() => get(`SELECT x.name, x.exam_date, g.name grade FROM exams x LEFT JOIN grades g ON g.id=x.grade_id WHERE x.exam_date < ?${w} ORDER BY x.exam_date DESC LIMIT 1`, [today, ...p]));
    return { text: `No upcoming exams are scheduled for ${scope}.${last ? ` The last one was **${last.name}**${last.grade ? ` (${last.grade})` : ""} on ${fmtD(last.exam_date)}.` : ""}`, checked: ["Exams"], links: [examsLink] };
  }
  const rows = up.map((x) => `| ${fmtD(x.exam_date)} | ${fmtDay(x.exam_date).slice(0, 3)} | **${x.name}** | ${x.grade || "All"} |`);
  const first = up[0];
  return { text: [`The next exam for ${scope} is **${first.name}**${first.grade && !e.gradeId ? ` (${first.grade})` : ""} on **${fmtDay(first.exam_date)}, ${fmtD(first.exam_date)}**.`, "",
    `### Upcoming exams${e.grade ? ` · ${e.grade}` : ""}`, "", "| Date | Day | Exam | Grade |", "|---|---|---|---|", ...rows].join("\n"), checked: ["Exams"], links: [examsLink] };
}

export function schoolName() { return one(() => get("SELECT invoice_school_name n FROM school_branding LIMIT 1")?.n, null) || "the school"; }
/** A ready-to-publish notice from a short request ("draft a holiday notice for Christmas on 25 Dec"). */
export function draftNotice(text, user) {
  const t = String(text || "").toLowerCase();
  const e = entities(text);
  const school = schoolName();
  let occasion = OCCASIONS.find((o) => new RegExp(`\\b${o}\\b`).test(t));
  let assumed = null;
  let kind = /holiday|closed|vacation|break|off\b/.test(t) || occasion ? "holiday" : /\bptm\b|parent[- ]teacher/.test(t) ? "ptm" : /\bfee|dues?\b|payment/.test(t) ? "fee" : /\bexam|test|assessment/.test(t) ? "exam" : "general";
  let date = e.date || null;
  // "for Monday" / "next Friday": the next such day from today ("this Monday" when today is Monday means today)
  if (!date && e.weekday) {
    const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const cur = names.indexOf(fmtDay(todayISO())), want = names.indexOf(e.weekday);
    let k = (want - cur + 7) % 7; if (k === 0 && !/\b(today|this)\b/.test(t)) k = 7;
    date = addDays(todayISO(), k);
  }
  const fixed = FIXED_HOLIDAYS.map(([o, md]) => { const y = Number(todayISO().slice(0, 4)); let d = `${y}-${md}`; if (d < todayISO()) d = `${y + 1}-${md}`; return { o, d }; });
  if (!date && occasion) date = fixed.find((x) => x.o === occasion)?.d || null;
  // "Draft a holiday notice" with no day or occasion: take the next fixed holiday within three weeks, and say so
  if (kind === "holiday" && !date && !occasion) {
    const next = fixed.filter((x) => x.d <= addDays(todayISO(), 21)).sort((a, b) => a.d.localeCompare(b.d))[0];
    if (next) { occasion = next.o; date = next.d; assumed = next; }
  }
  const Occ = occasion ? occasion.replace(/\b\w/g, (c) => c.toUpperCase()) : null;
  const dayTxt = date ? `${fmtDay(date)}, ${fmtD(date)}` : "[date]";
  const sign = `Principal\n${school}`;
  let title, body, audience = "All";
  if (kind === "holiday") {
    title = `Holiday Notice${Occ ? ` — ${Occ}` : ""}`;
    const reopen = date ? `${fmtDay(addDays(date, fmtDay(date) === "Saturday" ? 2 : 1))}, ${fmtD(addDays(date, fmtDay(date) === "Saturday" ? 2 : 1))}` : "[reopening date]";
    body = `Dear Parents, Students and Staff,\n\nThis is to inform you that the school will remain closed on ${dayTxt}${Occ ? ` on account of ${Occ}` : ""}. Classes will resume as usual on ${reopen}.\n\nTransport and office services will also be closed on the holiday. ${Occ ? `We wish all our families a joyful ${Occ}!` : "We wish everyone a restful day."}\n\nRegards,\n${sign}`;
  } else if (kind === "ptm") {
    title = "Parent-Teacher Meeting";
    audience = "Parents";
    body = `Dear Parents,\n\nA Parent-Teacher Meeting${e.grade ? ` for ${scopeLabel(e)}` : ""} will be held on ${dayTxt} from 9:00 AM to 1:00 PM in the respective classrooms. Class teachers will share each child's progress and the next steps for the term.\n\nPlease book your slot in the parent app and bring the report card. Your presence is important to us.\n\nRegards,\n${sign}`;
  } else if (kind === "fee") {
    title = "Fee Payment Reminder";
    audience = "Parents";
    body = `Dear Parents,\n\nThis is a gentle reminder that the school fee for the current term is due${date ? ` by ${dayTxt}` : ""}. Parents who have not yet paid are requested to clear the dues at the earliest through the parent app, online payment or at the accounts office (9:00 AM – 3:00 PM).\n\nPlease ignore this notice if you have already paid. For any questions, contact the accounts office.\n\nRegards,\n${sign}`;
  } else if (kind === "exam") {
    title = "Examination Notice";
    body = `Dear Parents and Students,\n\nThe examinations${e.grade ? ` for ${scopeLabel(e)}` : ""} will begin on ${dayTxt}. The detailed timetable and syllabus will be shared by the class teachers. Students must carry their admit cards and reach school by 8:30 AM on exam days.\n\nWe wish all students the very best.\n\nRegards,\n${sign}`;
  } else {
    title = "Notice";
    body = `Dear Parents, Students and Staff,\n\n[Write the message here.]${date ? `\n\nDate: ${dayTxt}` : ""}\n\nRegards,\n${sign}`;
  }
  const missing = assumed ? `\n\nYou didn't give a date, so I used the next holiday — **${Occ}, ${fmtDay(date)} ${fmtD(date)}**. Tell me if you meant a different day.` : !date ? "\n\nI didn't find a date in your request, so I left **[date]** in the draft — tell me the date and I'll fill it in." : "";
  const res = { text: `Here's a draft${Occ ? ` for ${Occ}` : ""}. You can edit it before publishing.${missing}`, checked: ["Notice board"], draft: { title, body, audience } };
  res.actions = can.notices(user?.role)
    ? [{ kind: "notice_publish", label: "Publish to notice board", tone: "primary", editable: true, args: { title, body, audience }, summary: `Publish “${title}” to the notice board for ${audience === "All" ? "everyone" : audience.toLowerCase()}` }]
    : [];
  if (!res.actions.length) res.text += "\n\nOnly the Principal or School Admin can publish to the notice board — copy the draft and send it to them.";
  return res;
}

/* ---------------------------------------------------------------- files the person attaches */
export function readAttachment(att) {
  if (!att?.text) return { text: att?.name ? `I can read text files (CSV, TXT, JSON, Markdown). **${att.name}** isn't a text file, so I couldn't read it.` : null, checked: ["Attachment"] };
  const name = att.name || "the file";
  const raw = String(att.text).slice(0, 200000);
  if (/\.(csv|tsv)$/i.test(name) || (raw.split("\n")[0] || "").split(",").length > 2) {
    const sep = /\.tsv$/i.test(name) ? "\t" : ",";
    const lines = raw.split(/\r?\n/).filter((l) => l.trim());
    const head = (lines[0] || "").split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    const rows = lines.slice(1).map((l) => l.split(sep).map((x) => x.trim().replace(/^"|"$/g, "")));
    const nums = head.map((h, i) => {
      const vals = rows.map((r) => Number(String(r[i] ?? "").replace(/[,₹$\s]/g, ""))).filter((v) => Number.isFinite(v) && String(v) !== "");
      return vals.length >= Math.max(1, rows.length * 0.6) ? { h, sum: vals.reduce((a, b) => a + b, 0), avg: vals.reduce((a, b) => a + b, 0) / vals.length, n: vals.length } : null;
    }).filter(Boolean).slice(0, 5);
    let text = `**${name}** has **${nf(rows.length)} rows** and **${head.length} columns**: ${head.slice(0, 12).join(", ")}${head.length > 12 ? "…" : ""}.`;
    if (nums.length) text += "\n\n**Number columns:**\n" + nums.map((c) => `- ${c.h}: total ${nf(Math.round(c.sum * 100) / 100)}, average ${nf(Math.round(c.avg * 100) / 100)}`).join("\n");
    if (rows.length) text += `\n\n**First rows:**\n\n| ${head.slice(0, 5).join(" | ")} |\n|${head.slice(0, 5).map(() => "---").join("|")}|\n` + rows.slice(0, 3).map((r) => `| ${head.slice(0, 5).map((_, i) => r[i] ?? "").join(" | ")} |`).join("\n");
    return { text, checked: ["Attachment"] };
  }
  const words = raw.split(/\s+/).filter(Boolean).length;
  const sentences = raw.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+/g) || [raw.slice(0, 300)];
  return { text: `**${name}** — ${nf(words)} words. It begins:\n\n> ${sentences.slice(0, 3).join(" ").trim().slice(0, 500)}`, checked: ["Attachment"] };
}
