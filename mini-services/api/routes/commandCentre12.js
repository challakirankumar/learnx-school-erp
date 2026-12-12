// LearnX AI Command Centre — Edition 11.0 module (PDF §E1–E6 · prompts M37–M41).
// "Say it your way": the understanding layer (typos, short forms, Hinglish, follow-ons, steps,
// Did-you-mean — lib/cc-understand11.js), the Analyst (lib/cc-analyst.js), the parents' own
// commands and the class-teacher view, several things in one message (a step after an approval
// runs by itself), and one clear reply anatomy on every card. One added layer on the Edition
// 3–10 Command Centre; nothing existing is replaced:
//   • analyze (READ)            — totals, rankings, trends, comparisons and "why", computed from
//                                 the module ledgers, as a numbered document (PDF/Excel/CSV);
//   • my_child_overview (READ)  — a parent's own child only: attendance (75% rule), fees due,
//                                 last exam average, next exam, timetable, transport, advice;
//   • child_fee_statement(READ)— a FEE STATEMENT document: payments with receipt numbers,
//                                 balance due, amount in words;
//   • request_child_leave(EXEC) — a letter to the class teacher (warns about exams that day and
//                                 attendance below 75%), numbered LN/{AY}/{seq}, delivered to the
//                                 teacher's notifications inbox; same-day undo withdraws it;
//   • my_class_today (READ)     — the teacher's own class: on roll, attendance today (or the
//                                 sentence to mark it), students below 75%, parents' leave notes,
//                                 the teacher's own periods.
// Every parent command resolves the child ONLY from the account's linked children; a teacher's
// analysis never leaves their own sections and money is refused; the Analyst checks a permission
// per metric on top of the Capability Profile. This module also exposes the E11 hooks the
// gateway (cc9) and the conversation route (cc6) use, and the golden runner for
// golden/understanding_v11.jsonl (58 items, through the understanding layer).
import { Router } from "express";
import { readFileSync, readdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { all, get, run, ok, fail, requireAuth } from "../lib/db.js";
import { ccInternals } from "./commandCentre.js";
import { e5Internals } from "./commandCentre5.js";
import { e6Internals } from "./commandCentre6.js";
import { runAnalysis, parseAnalysis, insightsForSpec, ANALYTIC_CUE, METRICS } from "../lib/cc-analyst.js";
import { normalize11, routeEd11, suggestFor, nameCandidates, _setProtected, STEP_SPLIT, FOLLOW_HEAD } from "../lib/cc-understand11.js";
import { money, dateText, amountWords, sha256 } from "../lib/cc-docs.js";
import { parsePeriodE10, REPORTS as REPORTS10 } from "../lib/cc-reports.js";

const r = Router();
const HERE = dirname(fileURLToPath(import.meta.url));
const KIT_DIR = join(HERE, "..", "cc-kit");
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const today12 = () => nowLocal().slice(0, 10);
const clean = (v) => String(v ?? "").trim();
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const STUDENT = `s.first_name||' '||coalesce(s.last_name,'')`;

/* ── the leave notes parents inform (Edition 11 §E3): numbered, delivered to the class teacher ── */
run(`CREATE TABLE IF NOT EXISTS cc_leave_note (
  id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT NOT NULL UNIQUE, student_id INTEGER NOT NULL, section_id INTEGER NOT NULL,
  from_date TEXT NOT NULL, to_date TEXT NOT NULL, reason TEXT, by_user_id INTEGER, by_user_name TEXT,
  status TEXT NOT NULL DEFAULT 'INFORMED', created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
try { run("CREATE INDEX IF NOT EXISTS cc_leave_note_section ON cc_leave_note (section_id, from_date, to_date)"); } catch { }

/* Rollout item 2 (PDF): the school's own words — fee heads, expense heads, houses, campuses,
 * vendors, routes and every student/staff name — are never "corrected" by the spelling layer. */
try {
  const words = [];
  for (const q of ["SELECT name FROM fee_heads", "SELECT name FROM chart_of_accounts", "SELECT name FROM houses", "SELECT name FROM campuses", "SELECT DISTINCT party_name FROM bnr_expenses WHERE party_name IS NOT NULL ORDER BY id DESC LIMIT 200", "SELECT name FROM bus_routes"]) {
    try { for (const row of all(q)) if (row.name ?? row.party_name) words.push(String(row.name ?? row.party_name)); } catch { }
  }
  const names = [];
  for (const row of all("SELECT first_name fn, last_name ln FROM students")) { if (row.fn) names.push(row.fn); if (row.ln) names.push(row.ln); }
  for (const row of all("SELECT name FROM users WHERE name IS NOT NULL")) names.push(...row.name.split(/\s+/));
  _setProtected({ names: names.filter((w) => /^[A-Za-z]{3,}$/.test(w)), words: words.filter((w) => /^[A-Za-z]{3,}$/.test(w)).map((w) => w.toLowerCase()) });
} catch { /* the protection list is an extra guard only */ }

/* ── the parent's children and the teacher's sections (Edition 11 §E1 step 4 routing) ── */
function guardianIdsOf(user) {
  const byEmail = all("SELECT id FROM guardians WHERE lower(email)=lower(?)", [user.email]).map((g) => g.id);
  if (byEmail.length) return byEmail;
  const baseName = String(user.name || "").replace(/\s*\(Parent\)\s*$/i, "").trim();
  const emails = all("SELECT DISTINCT lower(email) e FROM guardians WHERE lower(full_name)=lower(?) AND email IS NOT NULL", [baseName]).map((x) => x.e);
  return emails.length ? all(`SELECT id FROM guardians WHERE lower(email) IN (${emails.map(() => "?").join(",")})`, emails).map((g) => g.id) : [];
}
function childIdsOf(user) {
  if (user.role !== "Parent") return [];
  const g = guardianIdsOf(user);
  return g.length ? all(`SELECT s.id FROM students s WHERE s.guardian_id IN (${g.map(() => "?").join(",")}) AND s.status='Active' ORDER BY s.id`, g).map((x) => x.id) : [];
}
function kidsOf(user) {
  const ids = childIdsOf(user);
  return ids.length ? all(`SELECT s.id, ${STUDENT} name, s.admission_no, s.grade_id, s.section_id, s.campus_id, s.house_id, s.transport_route_id, s.guardian_id, s.gender
    FROM students s WHERE s.id IN (${ids.map(() => "?").join(",")}) ORDER BY s.id`, ids) : [];
}
const childNamesOf = (user) => kidsOf(user).map((k) => k.name.split(" ")[0]);
/** "Which child?" for a parent with several children: each own child by name and class. */
const childOptionsOf = (user) => kidsOf(user).map((k) => ({ value: k.name.split(" ")[0], label: `${k.name} · ${classOf(k).label}`, gender: String(k.gender ?? "") }));
/** "9-A" style labels for the sections this user is the class teacher of. */
function sectionsOf(user) {
  if (!["Teacher", "School Admin", "Principal"].includes(user.role)) return [];
  const rows = all(`SELECT g.level, sec.name FROM sections sec JOIN grades g ON g.id=sec.grade_id WHERE sec.class_teacher_id=? ORDER BY g.level, sec.name`, [user.id]);
  return rows.map((s) => `${String(s.level).replace(/^G/, "")}-${s.name}`);
}

/* ── the five command definitions (product shape, as the E10 trio) + the schemas the gate uses ── */
const ANALYZE_EXAMPLES = ["which class has the highest fee dues", "compare fee collection this month with last month", "why did collection drop this month", "expenses trend month by month", "top 5 expense heads in October", "average attendance by section", "weakest subject in class 9"];
export const E11_SCHEMAS = {
  analyze: { type: "object", required: ["metric", "op"], properties: {
    metric: { type: "string", enum: Object.keys(METRICS) }, op: { type: "string", enum: ["total", "average", "top", "bottom", "breakdown", "trend", "compare", "why"] },
    by: { type: "string", enum: ["day", "week", "month", "campus", "mode", "head", "vendor", "class", "section", "house", "gender", "transport", "subject", "student", "stage"] },
    n: { type: "integer", minimum: 1, maximum: 50 }, from: { type: "string", format: "date" }, to: { type: "string", format: "date" }, period_said: { type: "string" },
    compare_from: { type: "string", format: "date" }, compare_to: { type: "string", format: "date" }, compare_said: { type: "string" },
    campus: { type: "string", enum: ["main", "north"] }, class_ref: { type: "string" }, section_ref: { type: "string" } } },
  my_child_overview: { type: "object", properties: { child_ref: { type: "string" }, focus: { type: "string", enum: ["all", "attendance", "fees", "marks", "exams", "timetable", "transport"] } } },
  child_fee_statement: { type: "object", properties: { child_ref: { type: "string" } } },
  request_child_leave: { type: "object", properties: { child_ref: { type: "string" }, from: { type: "string", format: "date" }, to: { type: "string", format: "date" }, reason: { type: "string", maxLength: 200 } } },
  my_class_today: { type: "object", properties: { section_ref: { type: "string" } } },
};
export const E11_DEFS = [
  { name: "analyze", version: "1.0", module: "Reports", action_class: "READ", connector: "reports.catalogue", kit: true, scope: "aggregate", input_schema: E11_SCHEMAS["analyze"],
    description: "Analyst: answer any question about school data — totals, averages, rankings (top/bottom N), shares, trends over time, comparisons with an earlier period or between campuses, and why something changed. Measures: fee collection, expenses, fee dues, attendance, students, marks, admission enquiries.",
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant", "Registrar", "Teacher"], editable: ["metric", "op", "by", "n", "from", "to", "campus", "class_ref", "section_ref"],
    examples: ANALYZE_EXAMPLES },
  { name: "my_child_overview", version: "1.0", module: "Core", action_class: "READ", connector: "ops.students", kit: true, scope: "aggregate", input_schema: E11_SCHEMAS["my_child_overview"],
    description: "Parent: how my child is doing — attendance, fees due, last exam results, next exam, today's timetable, transport (own children only).",
    required_permission: ["Parent"], editable: ["child_ref", "focus"], examples: ["how is my child doing", "my son's attendance", "when is the next exam", "my daughter's marks", "today's timetable for my child"] },
  { name: "child_fee_statement", version: "1.0", module: "Fees", action_class: "READ", connector: "ops.fees", kit: true, scope: "aggregate", input_schema: E11_SCHEMAS["child_fee_statement"],
    description: "Parent: fee statement for my child — payments made, receipts, balance due (downloadable).",
    required_permission: ["Parent"], editable: ["child_ref"], examples: ["fee statement", "how much fee have I paid", "show my fee receipts"] },
  { name: "request_child_leave", version: "1.0", module: "Core", action_class: "EXECUTE", connector: "ops.students", kit: true, scope: "aggregate", input_schema: E11_SCHEMAS["request_child_leave"],
    description: "Parent: inform the class teacher that my child will be absent (leave note), for one or more days, with a reason.",
    required_permission: ["Parent"], editable: ["from", "to", "reason"], locked: ["child_ref"], material: ["from", "to"],
    examples: ["my son will be absent tomorrow due to fever", "Aarav will not come to school on Friday", "leave for my daughter from 2 Dec to 4 Dec for a family function"] },
  { name: "my_class_today", version: "1.0", module: "Attendance", action_class: "READ", connector: "ops.students", kit: true, scope: "aggregate", input_schema: E11_SCHEMAS["my_class_today"],
    description: "Teacher: my class today — on roll, attendance marked or not, absentees, students below 75%, parents' leave notes, my periods today.",
    required_permission: ["Teacher", "School Admin", "Principal", "Registrar"], editable: ["section_ref"],
    examples: ["how is my class today", "my class", "9A today", "any leave notes for my class"] },
];
export const E11_FNS = E11_DEFS.map((d) => d.name);
const PARENT_FNS = ["my_child_overview", "child_fee_statement", "request_child_leave"];

/* ── data helpers shared by the adapters ── */
const duePaiseOf = (studentId) => Math.max(0, Math.round(Number(get(`SELECT COALESCE(SUM(fa.amount),0) - COALESCE((SELECT SUM(l.amount) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=? AND rc.status!='cancelled'),0) due
  FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=? AND fa.status='active'`, [studentId, studentId])?.due ?? 0) * 100));
// the register writes "Present", "PRESENT", "Half-day"… — a status is read without its case
const attendancePctOf = (studentId) => Number(get(`SELECT COALESCE((SELECT ROUND(100.0*SUM(CASE WHEN lower(ar.status)='present' THEN 1 ELSE 0 END)/COUNT(*),1)
  FROM attendance_records ar JOIN attendance_sessions ats ON ats.id=ar.session_id WHERE ar.student_id=?),100) pct`, [studentId])?.pct ?? 100);
const classOf = (student) => {
  const sec = get("SELECT g.name grade, sec.name section, sec.class_teacher_id FROM sections sec JOIN grades g ON g.id=sec.grade_id WHERE sec.id=?", [student.section_id]);
  const grade = sec ? String(sec.grade) : "—";
  const teacher = sec?.class_teacher_id ? get("SELECT name FROM users WHERE id=?", [sec.class_teacher_id])?.name ?? null : null;
  return { grade, section: sec?.section ?? "", label: `${grade}-${sec?.section ?? ""}`, teacher };
};
const routeNameOf = (id) => { if (!id) return null; const row = get("SELECT * FROM bus_routes WHERE id=?", [id]); return row ? (row.route_name ?? row.name ?? `Route ${id}`) : `Route ${id}`; };

const ownOnlyError = (own) => {
  const e = new Error(own.length ? `You can only see your own children (${own.map((k) => k.name).join(", ")}).` : "No child is linked to your account yet, so I can't show any child's information. Please ask the school office to link your child.");
  e.ccCode = "CC-PERMISSION"; e.status = 403; return e;
};
/** The parent's own child, and nobody else's: the child they name (first name, full name or
 *  number — a name that is not theirs is refused, PDF §E3 U16), else their only child; with
 *  several children, "my son" / "my daughter" picks by gender, else the first child. */
function childOf(user, ref, { utterance = "" } = {}) {
  const kids = kidsOf(user);
  if (!kids.length) throw ownOnlyError(kids);
  const r = ref == null ? "" : String(ref).trim().toLowerCase();
  if (r) {
    const parts = r.split(/\s+/);
    const k = kids.find((s) => { const p = s.name.toLowerCase().split(/\s+/); return p.join(" ") === r || String(s.id) === r || (p[0] === parts[0] && (parts.length < 2 || (p[1] ?? "") === parts[1])); });
    if (!k) throw ownOnlyError(kids);
    return k;
  }
  if (kids.length === 1) return kids[0];
  const t = String(utterance ?? "").toLowerCase();
  const g = /\b(son|boy|he|him|his)\b/.test(t) ? "m" : /\b(daughter|girl|she|her)\b/.test(t) ? "f" : null;
  return (g ? kids.find((x) => String(x.gender ?? "").toLowerCase().startsWith(g)) : null) ?? kids[0];
}
/** A kid's first name in the sentence names that child (multi-child parents can say which). */
function childRefFrom(text, user) {
  const kids = kidsOf(user);
  if (kids.length < 2) return null;
  const t = String(text ?? "").toLowerCase();
  const hit = kids.find((k) => t.includes(k.name.split(" ")[0].toLowerCase()));
  return hit ? hit.name.split(" ")[0] : null;
}
/** Edition 11 (§E3, U16): a parent who names a child that is NOT theirs is told so — a name of
 *  another family's child returns nothing about that child, whatever the phrasing ("Aarav will be
 *  absent tomorrow", "how is Aarav doing", "Aarav's report card"). The sentence's name-like
 *  words are read by lib/cc-understand11.js; here they are checked against the register. The
 *  calendar, festivals, the words every school sentence starts with and the names of staff are
 *  never taken for a child. */
function guardChildAccess(user, utterance) {
  const own = kidsOf(user);
  const ownFirst = new Set(own.map((k) => k.name.toLowerCase().split(" ")[0]));
  for (const cand of nameCandidates(utterance)) {
    const c = cand.toLowerCase(); const [first, ...rest] = c.split(" ");
    if (ownFirst.has(first) && (!rest.length || own.some((k) => k.name.toLowerCase() === c))) continue;
    if (String(user?.name ?? "").toLowerCase().split(/\s+/).includes(first)) continue;     // the parent speaking of themselves
    // a member of staff (a teacher may share a child's first name) — only when the sentence says so
    const staffWord = /\b(teachers?|sir|ma'?am|madam|miss|mr|mrs|ms|principal|office|accountant|clerk)\b/i.test(String(utterance ?? ""));
    if (staffWord && get("SELECT 1 FROM users WHERE lower(name) LIKE ? OR lower(name) LIKE ? LIMIT 1", [`${first} %`, `${c}%`])) continue;
    const anyStudent = get(`SELECT 1 FROM students WHERE status='Active' AND (lower(first_name)=? OR lower(first_name||' '||coalesce(last_name,''))=?) LIMIT 1`, [first, c]);
    if (anyStudent) throw ownOnlyError(own);
  }
}

/* ── the adapters (Edition 11 §E2/§E3) — the same execute/preview maps the E9 merge uses ── */
const OPS12 = (code, message, extra = {}, statusCode = 400) => Object.assign(new Error(message), { ccCode: code, extra, statusCode });

export const E11_EXECUTE = {
  /* the Analyst */
  async analyze({ req, runRow, args }) {
    const response = runAnalysis(req.user, args, { today: today12(), utterance: runRow.utterance ?? "", sections: sectionsOf(req.user) });
    return { status: 200, response };
  },
  /* a parent's own child */
  async my_child_overview({ req, runRow, args }) {
    guardChildAccess(req.user, runRow?.utterance ?? "");
    const said = runRow?.utterance ?? "";
    const s = childOf(req.user, args.child_ref ?? childRefFrom(said, req.user), { utterance: said });
    const others = kidsOf(req.user).filter((k) => k.id !== s.id);
    const cls = classOf(s);
    const today = today12();
    const att = attendancePctOf(s.id);
    const due = duePaiseOf(s.id);
    const mk = get(`SELECT e.name, ROUND(AVG(m.score*100.0/m.max_score),1) avg FROM marks m JOIN exams e ON e.id=m.exam_id WHERE m.student_id=? AND e.published=1 GROUP BY e.id ORDER BY MAX(e.exam_date) DESC LIMIT 1`, [s.id]);
    const avg = mk ? Number(mk.avg) : null;
    const subj = avg != null ? all(`SELECT sub.name, ROUND(AVG(m.score*100.0/m.max_score),1) pct FROM marks m JOIN subjects sub ON sub.id=m.subject_id WHERE m.student_id=? AND m.exam_id=(SELECT MAX(exam_id) FROM marks WHERE student_id=?) GROUP BY sub.id ORDER BY pct DESC`, [s.id, s.id]).map((x) => ({ subject: x.name, pct: Number(x.pct) })) : [];
    const best = subj[0] ?? null, weak = subj.at(-1) ?? null;
    const exams = all(`SELECT name, exam_date FROM exams WHERE (grade_id=? OR grade_id IS NULL) AND published=1 AND exam_date>=? ORDER BY exam_date LIMIT 3`, [s.grade_id, today]);
    const route = routeNameOf(s.transport_route_id);
    const day = DAY[new Date(today + "T00:00:00Z").getUTCDay()];
    const tt = all(`SELECT ts.period, ts.start_time, ts.end_time, sub.name subject, (SELECT t.full_name FROM teachers t WHERE t.id=ts.teacher_id) teacher
      FROM timetable_slots ts JOIN subjects sub ON sub.id=ts.subject_id WHERE ts.section_id=? AND ts.day=? ORDER BY ts.period`, [s.section_id, day]);
    const notes = all(`SELECT * FROM cc_leave_note WHERE student_id=? AND status='INFORMED' AND to_date>=? ORDER BY from_date`, [s.id, today]);
    const guardian = get("SELECT full_name FROM guardians WHERE id=?", [s.guardian_id]);
    // "Today": what the register says for this child today (the register writes statuses in mixed
    // case), a leave the parent informed, or that nothing is marked yet
    const st = String(get(`SELECT ar.status FROM attendance_records ar JOIN attendance_sessions ats ON ats.id=ar.session_id WHERE ar.student_id=? AND ats.date=? ORDER BY ats.id DESC LIMIT 1`, [s.id, today])?.status ?? "").toLowerCase();
    const onLeaveToday = notes.some((n) => n.from_date <= today && n.to_date >= today);
    const todayTile = onLeaveToday ? ["On informed leave", "info"] : st === "present" ? ["Present", "ok"] : st === "absent" ? ["Marked absent", "warn"] : st === "late" ? ["Came late", "warn"]
      : st === "half-day" || st === "half day" ? ["Half day", "idle"] : st ? [st[0].toUpperCase() + st.slice(1), "idle"] : ["Not marked yet", "idle"];
    const tiles = [
      { label: "Attendance", value: `${att}%`, sub: att < 75 ? "Below the 75% required" : "Term to date", tone: att < 75 ? "bad" : att < 80 ? "warn" : "ok" },
      { label: "Fees due", value: money(due), sub: due ? "Balance on the fee ledger" : "All paid", tone: due ? "warn" : "ok" },
      { label: "Last exam average", value: avg != null ? `${avg}%` : "—", sub: mk ? `${mk.name} · best ${best ? best.subject : "—"} ${best ? best.pct : ""}` : "No marks published yet", tone: avg == null ? "idle" : avg < 50 ? "bad" : "ok" },
      { label: "Next exam", value: exams[0] ? dateText(exams[0].exam_date) : "None scheduled", sub: exams[0] ? exams[0].name : "", tone: exams[0] ? "info" : "idle" },
      { label: "Today", value: todayTile[0], sub: cls.label, tone: todayTile[1] },
      { label: "Transport", value: route ?? "Own transport", sub: route ?? "", tone: "idle" },
    ];
    const insights = [];
    if (att < 75) insights.push(`${s.name.split(" ")[0]}'s attendance is ${att}%, under the 75% needed to sit the final exams. ${Math.ceil((75 - att) * 1.2)} more days of regular attendance would bring it back above 75%.`);
    else if (att < 80) insights.push(`Attendance is ${att}%: just above the 75% requirement, so please avoid further absences.`);
    if (weak && Number(weak.pct) < 50) insights.push(`${weak.subject} needs attention (${weak.pct}%). You can ask the class teacher for extra practice.`);
    if (due) insights.push(`${money(due)} of fees is due. Ask "send me a payment link" or pay at the office.`);
    if (exams[0]) insights.push(`Next: ${exams[0].name} on ${dateText(exams[0].exam_date)}.`);
    const focus = args.focus ?? "all";
    const head = { attendance: [`${s.name}'s attendance`, `${att}%`], fees: [`${s.name}'s fees due`, money(due)], marks: [`${s.name}'s last exam average`, avg != null ? `${avg}%` : "—"], exams: [`${s.name}'s next exam`, exams[0] ? `${exams[0].name} · ${dateText(exams[0].exam_date)}` : "None scheduled"], timetable: [`${s.name}'s timetable today`, `${tt.length} periods`], transport: [`${s.name}'s transport`, route ?? "Own transport"], all: [`How ${s.name.split(" ")[0]} is doing`, `${cls.label} · ${s.campus_id === 2 ? "North campus" : "Main campus"}`] }[focus] ?? [`How ${s.name.split(" ")[0]} is doing`, cls.label];
    const tables = focus === "timetable" ? { columns: ["period", "subject", "teacher"], rows: tt.map((p) => ({ period: p.period, subject: p.subject, teacher: p.teacher ?? "—" })) }
      : focus === "marks" || (focus === "all" && subj.length) ? { columns: ["subject", "marks", "result"], rows: subj.map((x) => ({ subject: x.subject, marks: `${x.pct}%`, result: x.pct >= 75 ? "Very good" : x.pct >= 50 ? "Good" : x.pct >= 35 ? "Needs practice" : "Below pass mark" })) }
      : focus === "exams" ? { columns: ["exam", "date"], rows: exams.map((e) => ({ exam: e.name, date: dateText(e.exam_date) })) } : { columns: [], rows: [] };
    const summary = focus === "all" ? `${s.name} (${cls.label}): attendance ${att}%${att < 75 ? " (below 75%)" : ""}, ${due ? `${money(due)} fees due` : "fees all paid"}, ${avg != null ? `last exam average ${avg}%` : "no exam marks published yet"}${exams[0] ? `; next exam ${dateText(exams[0].exam_date)}` : ""}.`
      : focus === "marks" && avg == null ? `No exam marks have been published for ${s.name} yet.` : `${head[0]}: ${head[1]}.`;
    return { status: 200, response: { kind: "CHILD", headline: { label: head[0], display: head[1] }, summary, tiles, insights,
      child: { name: s.name, class: cls.label, adm_no: s.admission_no, teacher: cls.teacher, guardian: guardian?.full_name ?? "—" },
      ...(tables.rows.length ? { columns: tables.columns, table: tables.rows, rows: tables.rows } : { columns: [], table: [], rows: [] }),
      lineage: { source: "Student register · attendance · exams · fees (own child only)", filters: {}, as_of: nowLocal() },
      // with several children the others are one tap away
      follow_ups: ["Fee statement", due ? "Send me a payment link" : "Today's timetable", `${s.name.split(" ")[0]} will be absent tomorrow`, ...others.slice(0, 2).map((o) => `How is ${o.name.split(" ")[0]} doing?`)] } };
  },
  /* the parent's fee statement as a document */
  async child_fee_statement({ req, runRow, args }) {
    guardChildAccess(req.user, runRow?.utterance ?? "");
    const s = childOf(req.user, args?.child_ref ?? (runRow ? childRefFrom(runRow.utterance, req.user) : null), { utterance: runRow?.utterance ?? "" });
    const cls = classOf(s);
    const today = today12();
    const paid = all(`SELECT rc.receipt_no, rc.receipt_date, rc.total, (SELECT mode FROM bnr_receipt_payments p WHERE p.receipt_id=rc.id LIMIT 1) mode,
        (SELECT fh.name FROM bnr_receipt_lines l JOIN fee_heads fh ON fh.id=l.fee_head_id WHERE l.receipt_id=rc.id AND l.revision=rc.revision LIMIT 1) head
      FROM bnr_receipts rc WHERE rc.holder_type='student' AND rc.holder_id=? AND rc.status!='cancelled' ORDER BY rc.receipt_date, rc.id`, [s.id]);
    const conc = all(`SELECT kind, value FROM concessions WHERE student_id=? AND status IN ('APPROVED','Approved')`, [s.id]);
    const paidSum = paid.reduce((x, rc) => x + Math.round(Number(rc.total) * 100), 0);
    const due = duePaiseOf(s.id);
    const rows = [...paid.map((rc) => ({ date: rc.receipt_date, particulars: `${rc.head ?? "Fees"} · ${rc.mode ?? "—"}`, ref: rc.receipt_no, charged: null, paid: Math.round(Number(rc.total) * 100) })),
      { date: today, particulars: "Balance due", ref: "—", charged: due, paid: null }];
    const guardian = get("SELECT full_name FROM guardians WHERE id=?", [s.guardian_id]);
    const spec = { kind: "record", title: "FEE STATEMENT", subtitle: `${s.name} · ${cls.label} · ${s.admission_no}`, number: `FS/${String(s.admission_no).replace(/\W/g, "")}/2026-27`, date: today,
      meta: [["Student", s.name], ["Class", cls.label], ["Parent", guardian?.full_name ?? "—"], ["Campus", s.campus_id === 2 ? "North" : "Main"], ["Paid this year", money(paidSum)], ["Balance due", money(due)]],
      sections: [
        { type: "table", columns: [{ key: "date", label: "Date", type: "date" }, { key: "particulars", label: "Particulars", type: "text" }, { key: "ref", label: "Receipt / ref.", type: "text" }, { key: "charged", label: "Due", type: "money" }, { key: "paid", label: "Paid", type: "money" }], rows, totals: { charged: due, paid: paidSum } },
        { type: "amount", paise: due, words: due ? `Balance due: ${amountWords(due)}` : "Nothing is due. Thank you." },
        ...(conc.length ? [{ type: "list", title: "Concessions", items: conc.map((c) => `${c.kind ?? "Concession"} ${c.value ?? ""}${/%/.test(String(c.value ?? "")) ? "" : ""}`.trim()) }] : []),
      ],
      notes: ["Receipts issued through the school office or the Command Centre appear here. For any difference, please contact the accounts office."],
      provenance: { source: "Fee Collection · own child only", as_of: nowLocal() } };
    return { status: 200, response: { kind: "STATEMENT", headline: { label: `Fee statement · ${s.name}`, display: due ? `${money(due)} due` : "All paid" },
      summary: `${paid.length} payment${paid.length === 1 ? "" : "s"} recorded this year (${money(paidSum)}). ${due ? `${money(due)} is due.` : "Nothing is due."}`,
      columns: ["date", "particulars", "ref", "charged", "paid"],
      table: rows.map((rw) => ({ date: dateText(rw.date), particulars: rw.particulars, ref: rw.ref, charged: rw.charged == null ? "—" : money(rw.charged), paid: rw.paid == null ? "—" : money(rw.paid) })),
      rows, spec, lineage: { source: "Fee Collection (bnr_receipts, own child only)", filters: {}, as_of: nowLocal() },
      follow_ups: ["Download as PDF", due ? "Send me a payment link" : "How is my child doing?"] } };
  },
  /* the class teacher's own class today */
  async my_class_today({ req, args }) {
    const sections = sectionsOf(req.user);
    if (!sections.length && !["School Admin", "Principal", "Registrar"].includes(req.user.role)) throw OPS12("CC-PERMISSION", "No class is linked to your account yet — you are not a class teacher.", {}, 403);
    const want = clean(args.section_ref ?? sections[0] ?? "").replace(/^Class\s*/i, "").replace(/[\s-]/g, "").toUpperCase();
    const secs = all(`SELECT sec.id, sec.name, g.name grade, g.level, sec.campus_id, sec.class_teacher_id FROM sections sec JOIN grades g ON g.id=sec.grade_id ORDER BY g.level, sec.name`);
    const sec = secs.find((x) => `${String(x.grade).replace(/^Grade\s*/i, "")}${x.name}`.replace(/\s/g, "").toUpperCase() === want) ?? null;
    if (!sec) { const e = new Error("Which class? For example \"9A\"."); e.ccCode = "CC-VALIDATION"; e.extra = { field: "section_ref" }; e.status = 422; throw e; }
    if (!["School Admin", "Principal", "Registrar"].includes(req.user.role) && !sections.includes(`${String(sec.level).replace(/^G/, "")}-${sec.name}`))
      throw OPS12("CC-PERMISSION", `You don't teach ${want}.`, {}, 403);
    const today = today12();
    const kids = all(`SELECT s.id, ${STUDENT} name, COALESCE((SELECT ROUND(100.0*SUM(CASE WHEN lower(ar.status)='present' THEN 1 ELSE 0 END)/COUNT(*),1)
      FROM attendance_records ar JOIN attendance_sessions ats ON ats.id=ar.session_id WHERE ar.student_id=s.id),100) pct
      FROM students s WHERE s.section_id=? AND s.status='Active' ORDER BY s.roll_no`, [sec.id]);
    const marked = !!get(`SELECT 1 FROM attendance_sessions WHERE section_id=? AND date=? AND status IN ('SUBMITTED','APPROVED','LOCKED','MARKED') LIMIT 1`, [sec.id, today]);
    const absent = marked ? all(`SELECT ${STUDENT} name FROM attendance_records ar JOIN attendance_sessions ats ON ats.id=ar.session_id JOIN students s ON s.id=ar.student_id
      WHERE ats.section_id=? AND ats.date=? AND lower(ar.status)='absent'`, [sec.id, today]).map((x) => x.name) : [];
    const informed = all(`SELECT n.*, ${STUDENT} name FROM cc_leave_note n JOIN students s ON s.id=n.student_id
      WHERE n.section_id=? AND n.status='INFORMED' AND n.to_date>=? AND n.from_date<=? ORDER BY n.from_date`, [sec.id, today, addDays(today, 7)]);
    const low = kids.filter((k) => Number(k.pct) < 75).sort((x, y) => x.pct - y.pct);
    const day = DAY[new Date(today + "T00:00:00Z").getUTCDay()];
    const mine = all(`SELECT ts.period, ts.start_time, sub.name subject, (SELECT g.name||'-'||sec2.name FROM sections sec2 JOIN grades g ON g.id=sec2.grade_id WHERE sec2.id=ts.section_id) class
      FROM timetable_slots ts JOIN subjects sub ON sub.id=ts.subject_id WHERE ts.teacher_id=? AND ts.day=? ORDER BY ts.period`, [req.user.id, day]);
    const label = `${String(sec.grade).replace(/^Grade\s*/i, "")}-${sec.name}`;
    const tiles = [
      { label: "On roll", value: String(kids.length), sub: label, tone: "idle" },
      { label: "Attendance today", value: marked ? `${kids.length - absent.length} present` : "Not marked yet", sub: marked ? `${absent.length} absent` : `Mark it now: "mark attendance for ${label}"`, tone: marked ? "ok" : "warn" },
      { label: "Below 75%", value: String(low.length), sub: low.slice(0, 2).map((k) => k.name.split(" ")[0]).join(", "), tone: low.length ? "warn" : "ok" },
      { label: "Leave notes", value: String(informed.length), sub: informed[0] ? `${informed[0].name} · ${dateText(informed[0].from_date)}` : "None this week", tone: informed.length ? "info" : "idle" },
      { label: "My periods today", value: String(mine.length), sub: mine[0] ? `First: P${mine[0].period} ${mine[0].class}` : "", tone: "idle" },
    ];
    const insights = [
      !marked ? `${label} attendance is not marked yet: ask "mark attendance for ${label}, all present except …".` : null,
      low.length ? `${low.length} student${low.length === 1 ? "" : "s"} below 75%: ${low.slice(0, 4).map((k) => `${k.name} (${k.pct}%)`).join(", ")}.` : null,
      informed.length ? `Parents informed leave: ${informed.map((n) => `${n.name} ${n.from_date === n.to_date ? dateText(n.from_date) : `${dateText(n.from_date)}–${dateText(n.to_date)}`}${n.reason ? ` (${n.reason})` : ""}`).join("; ")}.` : null,
    ].filter(Boolean);
    return { status: 200, response: { kind: "CLASS",
      headline: { label: `${label} today · ${dateText(today)}`, display: marked ? `${kids.length - absent.length}/${kids.length} present` : "Attendance not marked" },
      summary: `${label}: ${kids.length} on roll; ${marked ? `${absent.length} absent` : "attendance not marked yet"}; ${low.length} below 75%; ${informed.length} leave note${informed.length === 1 ? "" : "s"} from parents.`,
      tiles, insights, columns: ["period", "class", "subject"],
      table: mine.map((p) => ({ period: p.period, class: p.class, subject: p.subject })), rows: mine.map((p) => ({ period: p.period, class: p.class, subject: p.subject })),
      lineage: { source: "Attendance · timetable · parent leave notes", filters: { section: label }, as_of: nowLocal() },
      follow_ups: [marked ? "Inform parents of today's absentees" : `Mark attendance for ${label}`, "Students below 75% attendance this term"] } };
  },
};
function runRowUtterance(req) { return req?.utterance ?? ""; }

/* request_child_leave: a letter to the class teacher (EXECUTE) */
export const E11_PREVIEW = {
  async request_child_leave({ args, req, runRow }) {
    guardChildAccess(req.user, runRow?.utterance ?? req?.utterance ?? "");
    const s = childOf(req.user, args.child_ref ?? childRefFrom(runRow?.utterance ?? req?.utterance ?? "", req.user), { utterance: runRow?.utterance ?? req?.utterance ?? "" });
    const cls = classOf(s);
    const today = today12();
    const from = args.from ?? addDays(today, 1); const to = args.to && args.to >= from ? args.to : from;
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
    const exams = all(`SELECT name, exam_date FROM exams WHERE (grade_id=? OR grade_id IS NULL) AND published=1 AND exam_date>=? AND exam_date<=? ORDER BY exam_date`, [s.grade_id, from, to]);
    const errors = [], warnings = [];
    if (from < today) errors.push("Leave can be informed for today or later. For past days, please write to the class teacher.");
    if (days > 7) warnings.push("More than a week: the school may ask for a medical certificate.");
    if (exams.length) warnings.push(`${exams.map((e) => `${e.name} on ${dateText(e.exam_date)}`).join(", ")} falls in these dates. Please speak to the class teacher about a re-test.`);
    if (attendancePctOf(s.id) - days * 0.8 < 75) warnings.push(`Attendance is ${attendancePctOf(s.id)}%; these ${days} day${days === 1 ? "" : "s"} may take it under the required 75%.`);
    const body = `Dear ${cls.teacher ?? "Class Teacher"},\n\nThis is to inform you that ${s.name} of ${cls.label} will not be able to attend school ${days === 1 ? `on ${dateText(from)}` : `from ${dateText(from)} to ${dateText(to)}`}${args.reason ? ` because of ${String(args.reason).replace(/^(due to|because of)\s+/i, "")}` : ""}. Kindly grant leave.\n\nThank you,\n${req.user.name}`;
    const fields = [{ name: "from", value: from }, { name: "to", value: to }, { name: "reason", value: args.reason ?? "" }];
    return {
      valid: !errors.length, errors, warnings,
      effects: [`Sent to ${cls.teacher ?? "the class teacher"} in LearnX`, `Attendance for ${days === 1 ? dateText(from) : `${dateText(from)} – ${dateText(to)}`} shows "informed leave"`],
      fields: fields.map((f) => ({ name: f.name, label: { from: "From", to: "To", reason: "Reason" }[f.name], value: f.value, source: "typed/spoken", editable: true })),
      model: { type: "ops", function: "request_child_leave", title: `Leave note for ${s.name}`, sub: `${cls.label} · to ${cls.teacher ?? "class teacher"}`,
        fields: ["from", "to", "reason"], labels: { from: "From", to: "To", reason: "Reason" }, editable: ["from", "to", "reason"],
        from, to, reason: args.reason ?? "", days, note: body, student_name: s.name, class_label: cls.label, teacher_name: cls.teacher ?? "the class teacher", ...args },
      sha256: sha256(JSON.stringify({ t: `Leave note for ${s.name}`, a: { from, to, reason: args.reason ?? "" } })),
    };
  },
};
export const E11_WRITE = {
  async request_child_leave({ req, runRow, args, idemKey }) {
    guardChildAccess(req.user, runRow?.utterance ?? "");
    const s = childOf(req.user, args.child_ref ?? childRefFrom(runRow?.utterance ?? "", req.user), { utterance: runRow?.utterance ?? "" });
    const cls = classOf(s);
    const today = today12();
    const from = args.from ?? addDays(today, 1); const to = args.to && args.to >= from ? args.to : from;
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
    const count = get("SELECT COUNT(*) c FROM cc_leave_note")?.c ?? 0;
    const no = `LN/2026-27/${String(count + 101).padStart(5, "0")}`;
    run("INSERT INTO cc_leave_note (no, student_id, section_id, from_date, to_date, reason, by_user_id, by_user_name, status) VALUES (?,?,?,?,?,?,?,?, 'INFORMED')",
      [no, s.id, s.section_id, from, to, args.reason ?? null, req.user.id, req.user.name]);
    if (cls.teacher) {
      try {
        run("INSERT INTO notifications (user_id, title, body, kind, read, created_at, payload_json) VALUES (?,?,?,?,0,?,?)",
          [sectionTeacherUserId(s.section_id), `Leave note ${no} · ${s.name}`, `${s.name} (${cls.label}) will be absent ${days === 1 ? `on ${dateText(from)}` : `from ${dateText(from)} to ${dateText(to)}`}${args.reason ? ` — ${args.reason}` : ""}. Informed by ${req.user.name}.`,
            "cc_leave_note", nowLocal(), JSON.stringify({ no, student_id: s.id, from, to })]);
      } catch { /* the teacher is still told through the class view */ }
    }
    return { status: 200, response: { document: no, student: s.name, class: cls.label, from, to, days, reason: args.reason ?? null,
        note: `${no} sent to ${cls.teacher ?? "the class teacher"}; ${s.name}: informed leave ${from === to ? dateText(from) : `${dateText(from)} – ${dateText(to)}`}` },
      record_refs: [{ entity_type: "cc_leave_note", entity_id: no, action: "CREATED", label: no }] };
  },
};
const sectionTeacherUserId = (sectionId) => get("SELECT class_teacher_id FROM sections WHERE id=?", [sectionId])?.class_teacher_id ?? null;
export async function e11Undo({ req, runRow }) {
  if (runRow.function_name !== "request_child_leave") return null;
  const resp = (() => { try { return JSON.parse(get("SELECT response_json FROM cc_execution WHERE run_id=? ORDER BY id DESC LIMIT 1", [runRow.id])?.response_json || "null"); } catch { return null; } })();
  const no = resp?.document ?? resp?.records?.[0]?.id ?? null;
  if (!no) return null;
  run("UPDATE cc_leave_note SET status='WITHDRAWN' WHERE no=?", [no]);
  return { undone: true, note: `${no} withdrawn — the class teacher is told the leave no longer stands.` };
}

/* ── the hooks cc9 (gateway) and cc6 (conversation) call; late-bound to avoid import cycles ── */
// Did-you-mean scores against the registry the kit scores against: the kit definition's own
// examples and description (cc_registry_function), then the product mirrors.
const defOf11 = (name) => {
  const row = (() => { try { return get("SELECT definition_json FROM cc_registry_function WHERE name=? AND format='kit'", [name]); } catch { return null; } })();
  if (row) {
    const d = JSON.parse(row.definition_json);
    return { name: d.name, description: d.description, examples: d.examples ?? [], input_schema: d.input_schema, editable: d.preview?.editable ?? [] };
  }
  // run_report is the E10 report engine (not a registry row): the Did-you-mean catalogue needs
  // its def so the report titles can be offered as runnable examples.
  if (name === "run_report") {
    return { name: "run_report", description: "Reports: run one of the school's standard reports (day book, expense register, dues by class…)",
      examples: ["day book for October"], input_schema: { properties: { report: {}, from: {}, to: {}, class_ref: {} } }, editable: [] };
  }
  return ccInternals.fnDef(name) || e5Internals.e5Def(name) || E11_DEFS.find((d) => d.name === name);
};
function route11(user, raw, { context, tools, today }) {
  const toolsList = tools ?? [];
  const said = String(raw ?? "");
  // Edition 11 (§E3, U16): a parent who names another family's child is told so — a name of
  // another child returns nothing about that child, whatever the phrasing
  if (user?.role === "Parent") {
    try { guardChildAccess(user, said); } catch (e) { return { kind: "refuse", reason: "CC-PERMISSION", message: e.message, source: "understanding@11" }; }
  }
  // "my class" is the class this teacher is the class teacher of; a teacher linked to no class is
  // told so instead of being shown somebody else's class (a class named in the sentence still works)
  if (user?.role === "Teacher" && toolsList.includes("my_class_today") && !sectionsOf(user).length && /\b(my class|my section|my students|class today)\b/.test(said.toLowerCase()) && !ANALYTIC_CUE.test(said.toLowerCase()))
    return { kind: "refuse", reason: "CC-PERMISSION", message: 'No class is linked to your account as class teacher yet, so there is no "my class" to show. Ask about a class by name, for example "attendance of 9A", or ask the school office to link you as class teacher.', source: "understanding@11" };
  const r = routeEd11(said, { childIds: childIdsOf(user), childNames: childNamesOf(user), childOptions: childOptionsOf(user), sections: sectionsOf(user), tools: toolsList, today, parsePeriod: (t, d) => parsePeriodE10(String(t).toLowerCase(), d) });
  // a follow-on keeps the child last spoken about ("my son's attendance" → "when is the next
  // exam", "he will be absent tomorrow") unless it names another of the parent's own children
  const last = context?.lastCall;
  const low = said.toLowerCase();
  if (r?.kind === "call" && !r.args?.child_ref && last?.args?.child_ref && PARENT_FNS.includes(last.fn) && !childNamesOf(user).some((n) => new RegExp(`\\b${n.toLowerCase()}\\b`).test(low))) {
    r.args = { ...(r.args ?? {}), child_ref: last.args.child_ref };
    if ((r.missing ?? []).length === 1 && r.missing[0] === "child_ref") { r.missing = []; delete r.ask; }
  }
  return r;
}
/** The Analyst decision for the gateway: → { args } when the sentence should go to analyze, →
 *  { refuse } when "my class" is asked by a teacher linked to no class, else null. */
function analyzeFor(user, raw, { tools, today, rules }) {
  const n = normalize11(raw); const t = n.text.toLowerCase();
  const strong = ANALYTIC_CUE.test(t) && !/\b(report card|broadsheet|hall ticket|remind|send|notify|create|add|record|collect \d|mark attendance|schedule)\b/.test(t);
  const unknownish = !rules || !rules.kind || rules.kind === "unknown";
  if (!tools.includes("analyze") || !(strong || unknownish) || rules?.kind === "refuse") return null;
  const plan = parseAnalysis(n.text, { today, period: (s) => parsePeriodE10(String(s).toLowerCase(), today) });
  if (!plan) return null;
  const vague = unknownish && !strong && plan.op === "total" && !/\b(how much|how many|total|sum|what|show|list|give|tell)\b/.test(t);
  if (vague) return null;
  // routing rule (PDF §E2): existing reports keep their questions unless the wording is clearly
  // analytical (why, which … highest, trend, A vs B campus)
  const keepBase = rules?.kind === "call" && ["build_report", "run_report", "ask_finance", "result_analysis", "get_low_attendance"].includes(rules.fn)
    && !/\b(compare|versus|why|trend|top|bottom|highest|lowest|average|which|most|least|rank|growth)\b/.test(t)
    && !/\b(main|north)\b.*\b(vs|versus)\b.*\b(main|north)\b/.test(t);
  if (keepBase) return null;
  if (/\bmy (class|section|students)\b/.test(t)) {
    const sections = sectionsOf(user);
    if (!sections[0] && user?.role === "Teacher") return { refuse: { reason: "CC-PERMISSION", message: 'No class is linked to your account as class teacher yet, so "my class" could be any class. Name the class — "lowest attendance in 9A" — or ask the school office to link you.' } };
    if (sections[0] && !plan.section_ref) { plan.section_ref = `Class ${sections[0].replace(/^Class\s*/i, "")}`; plan.class_ref = `Class ${String(sections[0]).replace(/^Class\s*/i, "").split("-")[0]}`; }
  }
  return { args: Object.fromEntries(Object.entries(plan).filter(([, v]) => v != null && v !== "")) };
}

export const e11Internals = {
  E11_DEFS, E11_SCHEMAS, E11_FNS, E11_EXECUTE, E11_PREVIEW, E11_WRITE, e11Undo,
  normalize: normalize11, route: route11, analyzeFor,
  // the Did-you-mean index: this person's commands with the kit definitions' examples, the report
  // catalogue's titles, and parent-only commands only for a parent with linked children
  suggestFor: (raw, tools, user) => suggestFor(raw, tools, defOf11, { reports: REPORTS10, role: user?.role, childIds: user?.role === "Parent" ? childIdsOf(user) : [] }),
  childIdsOf, childNamesOf, childOptionsOf, sectionsOf, childOf, guardChildAccess, duePaiseOf, attendancePctOf, insightsForSpec,
};
ccInternals.e11 = e11Internals;

/* ============================== golden runner v11 (58 items, through the layer) ==============================
 * Faithful port of kit/engine/scripts/golden.mjs for golden/understanding_v11.jsonl: the rules
 * run wrapped in the understanding layer exactly as the say route uses them (route → clean →
 * rules → Analyst → Did-you-mean; steps split first). as_user: parent (own children) and the
 * class teacher (own sections). Gate ≥ 95%. */
r.post("/api/v1/cc/kit/golden/run11", requireAuth(["School Admin", "Principal"]), async (req, res) => {
  try {
    const KIT_TODAY = e5Internals.KIT_TODAY;
    const lines = readFileSync(join(KIT_DIR, "golden", "understanding_v11.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const admin = { id: 1, name: "Golden Admin", role: "School Admin", email: "admin@silveroak.edu.in" };
    const parentRow = get("SELECT id, name, role, email FROM users WHERE role='Parent' ORDER BY id LIMIT 1") ?? { id: 152, name: "Rahul Mehta (Parent)", email: "parent@silveroak.edu.in" };
    const parent = { ...parentRow, role: "Parent" };
    // the golden teacher is the class teacher of 9A, as the kit's "rao" is (T11-03 expects Class 9-A)
    const teacherRow = get(`SELECT u.id, u.name, u.role, u.email FROM users u WHERE u.id=(SELECT s.class_teacher_id FROM sections s JOIN grades g ON g.id=s.grade_id WHERE g.level='G9' AND s.name='A' AND s.class_teacher_id IS NOT NULL LIMIT 1)`)
      ?? get(`SELECT u.id, u.name, u.role, u.email FROM users u WHERE u.id IN (SELECT class_teacher_id FROM sections WHERE class_teacher_id IS NOT NULL) LIMIT 1`);
    const teacher = teacherRow ? { ...teacherRow, role: "Teacher" } : { id: 12, name: "Golden Teacher", role: "Teacher", email: "tarun.malhotra0@silveroak.edu.in" };
    const USER_BY = { parent, rao: teacher, admin };
    const toolsOf = (u) => e5Internals.toolsFor(u).tools;
    const rules11 = (t, ctx) => {
      const e9r = ccInternals.e6xInterpret?.();
      const rr = e9r ? e9r(t, ctx) : null;
      if (rr && rr.kind && rr.kind !== "unknown") return rr;
      return e6Internals.interpret6(t, ctx);
    };
    const followHead11 = (t) => {
      const s = String(t ?? "").toLowerCase().replace(/[.!?]+$/, "").trim();
      if (/remind|reminder|payment link|circular|notify|absentees|fee(s)? to|marks|scores/.test(s)) return null;
      const fmt = [[/\b(excel|xlsx|xls|spreadsheet|sheet)\b/, "xlsx"], [/\bpdf\b/, "pdf"], [/\bcsv\b/, "csv"], [/\b(print|printout|hard ?copy)\b/, "html"]].find(([re]) => re.test(s))?.[1] ?? null;
      const ref = /\b(this|it|that|these|them|the (report|receipt|voucher|document|list|result|file|table|answer|circular|certificate|preview))\b/.test(s) || /^(as|in|to|into) (pdf|excel|csv|xlsx)$/.test(s);
      if (/^(please |pls |can you |could you )?(print|print out|print preview)\b/.test(s) && (ref || /^(please |pls )?print( out| preview)?( please)?$/.test(s))) return { action: "print", format: "html" };
      if (/\b(download|export|save|convert|give me|get me|send me|generate)\b/.test(s) && (ref || fmt) && !/\b(report|register|book|list) (for|of|by)\b/.test(s.replace(/the (report|list)/, ""))) return { action: "download", format: fmt === "html" ? "pdf" : fmt ?? "pdf" };
      if (/^(as|in|to|into) (pdf|excel|csv|xlsx)$/.test(s)) return { action: "download", format: fmt };
      if (/\b(share|email|e-mail|whatsapp|forward|mail)\b/.test(s) && ref) return { action: "share", format: fmt === "html" ? "pdf" : fmt ?? "pdf" };
      return null;
    };
    /** interpretOne through the product's full chain — the same order the say route uses. */
    const interpretOne = (text, user, ctxBase) => {
      const ctx = { ...ctxBase, tools: toolsOf(user), childIds: user.childIds ?? [], sections: user.sections ?? [] };
      const routed = route11(user, text, { context: ctxBase.context, tools: ctx.tools, today: KIT_TODAY });
      if (routed) return routed;
      const n = normalize11(text);
      let rules = rules11(n.text, ctx);
      if ((!rules?.kind || rules.kind === "unknown") && n.text !== String(text).trim()) {
        const raw = rules11(String(text).trim(), ctx);
        if (raw?.kind && raw.kind !== "unknown") rules = raw;
      }
      const an = analyzeFor(user, text, { tools: ctx.tools, today: KIT_TODAY, rules });
      if (an?.refuse) return { kind: "refuse", reason: an.refuse.reason, message: an.refuse.message, source: "understanding@11", understood: { corrections: n.corrections, expanded: n.expanded } };
      if (an) return { kind: "call", fn: "analyze", args: an.args, missing: [], lang: "en", source: "analyst@11", understood: { corrections: n.corrections, expanded: n.expanded, analysis: true } };
      if (rules?.kind && rules.kind !== "unknown") return { ...rules, understood: { corrections: n.corrections, expanded: n.expanded } };
      const candidates = suggestFor(text, ctx.tools, defOf11, { reports: REPORTS10, role: user.role, childIds: user.role === "Parent" ? childIdsOf(user) : [] });
      return { kind: candidates.length ? "suggest" : "unknown", candidates, message: candidates.length ? "I'm not completely sure what you need. Did you mean one of these?" : "I didn't catch which task that is.", understood: { corrections: n.corrections, expanded: n.expanded } };
    };
    const interpret11 = (text, user, ctxBase) => {
      const parts = String(text).split(STEP_SPLIT).map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2 && parts.length <= 4) {
        const steps = [];
        for (const [i, p] of parts.entries()) {
          const pc = p.replace(/^(also|then)\s+/i, "");
          if (i > 0 && FOLLOW_HEAD.test(pc) && followHead11(pc)) { steps.push({ kind: "followup", text: pc }); continue; }
          let rr = interpretOne(i > 0 ? pc : p, user, { ...ctxBase, context: i ? {} : ctxBase.context });
          if (i > 0 && (!rr?.kind || rr.kind === "unknown" || rr.kind === "suggest")) {
            const r2 = interpretOne(`${pc} ${parts[i - 1]}`, user, { ...ctxBase, context: {} });   // a pronoun step borrows the step before it
            if (r2?.kind === "call") rr = r2;
          }
          if (!rr || rr.kind !== "call") { steps.length = 0; break; }
          steps.push(rr);
        }
        if (steps.length >= 2) return { kind: "multi", steps, lang: "en", source: "understanding@11", understood: { steps: steps.length, text } };
      }
      return interpretOne(text, user, ctxBase);
    };
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const lc = (v) => (typeof v === "string" ? v.toLowerCase() : v);
    const ctxBase = { today: KIT_TODAY, context: { lastResultSet: { type: "students", ids: ["s-main-1"] }, lastChannel: "WHATSAPP" }, campus: "ALL" };
    const failures = []; const byLang = {};
    let exact = 0;
    for (const g of lines) {
      const u = g.as_user ? { ...(USER_BY[g.as_user] ?? admin), childIds: g.as_user === "parent" ? childIdsOf(parent) : [], sections: g.as_user === "rao" ? sectionsOf(teacher) : [] } : admin;
      const r2 = interpret11(g.utterance, u, ctxBase);
      const x = g.expect ?? {};
      let bad = null;
      if (x.steps) {
        if (r2.kind !== "multi") bad = `expected ${x.steps.length} steps, got ${r2.kind} ${r2.fn ?? ""}`;
        else { const got = r2.steps.map((s) => (s.kind === "followup" ? "followup" : s.fn)); if (!eq(got, x.steps)) bad = `steps ${got.join(" → ")}`; }
      } else if (x.suggest) {
        if (!(r2.kind === "suggest" && (r2.candidates ?? []).some((c) => [].concat(x.suggest).includes(c.fn)))) bad = `expected did-you-mean ${x.suggest}, got ${r2.kind} ${r2.fn ?? ""} ${JSON.stringify((r2.candidates ?? []).map((c) => c.fn))}`;
      } else if (x.refuse) { if (r2.kind !== "refuse") bad = `expected refusal, got ${r2.kind} ${r2.fn ?? ""}`; }
      else if (r2.kind !== "call" || r2.fn !== x.function) bad = `fn ${r2.fn ?? r2.kind} ≠ ${x.function}`;
      else {
        for (const [k, v] of Object.entries(x.args ?? {})) {
          const got = (r2.args ?? {})[k];
          if (v === null) { if (got !== undefined && got !== null) bad = `${k} should be asked, got ${got}`; else if (!(r2.missing ?? []).includes(k)) bad = `${k} not flagged missing`; continue; }
          if (k === "reason") { if (!got) bad = "reason missing"; continue; }
          if (Array.isArray(v)) { if (!eq([...(got ?? [])].sort(), [...v].sort())) bad = `${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`; continue; }
          if (typeof v === "object" ? !eq(got, v) : lc(got) !== lc(v)) bad = `${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`;
        }
      }
      byLang[g.lang] = byLang[g.lang] ?? [0, 0]; byLang[g.lang][1]++;
      if (!bad) { exact++; byLang[g.lang][0]++; } else failures.push({ id: g.id, utterance: g.utterance, problems: bad });
    }
    const rate = exact / lines.length;
    res.json(ok({ interpreter: "understanding@11 + product rules", total: lines.length, exact, byLang: Object.fromEntries(Object.entries(byLang).map(([k, [a, b]]) => [k, `${a}/${b}`])),
      rate: +(rate * 100).toFixed(1), gate: { required: ">= 95%", passed: rate >= 0.95 }, failures: failures.slice(0, 25) }));
  } catch (e) {
    res.status(500).json(fail(`golden run11 failed: ${e.message}`, 500));
  }
});

/* model evaluation through the understanding layer (PDF §E6): the kit's eval scores the model
 * behind the layer; the product's POST /kit/golden/eval-model (cc9) already runs the mock model
 * through the live gateway, which since Edition 11 carries this layer. This route reports it. */
r.get("/api/v1/cc/kit/golden/understanding-files", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const files = readdirSync(join(KIT_DIR, "golden")).filter((f) => f.endsWith(".jsonl"));
  res.json(ok({ files, note: "golden/run11 replays understanding_v11.jsonl through the understanding layer; eval-model scores the (mock) model behind the same layer." }));
});

export default r;
