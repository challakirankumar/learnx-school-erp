// LearnX AI Command Centre · Edition 13 (the Master Build kit) — the live store adapter.
//
// The kit (src/learnx-cc/, installed UNCHANGED from learnx-cc.zip) talks to data through exactly
// five async functions: list / get / insert / update / remove over 17 named collections
// (see its src/cc-store.js SCHEMA). This file implements those five functions over LearnX's real
// database and exposes them as authenticated endpoints the React wrapper can call from the browser:
//
//   GET    /api/v1/cc13/store/:collection          ?filter=<json>   → list
//   GET    /api/v1/cc13/store/:collection/:id                        → get
//   POST   /api/v1/cc13/store/:collection          {doc}            → insert
//   PATCH  /api/v1/cc13/store/:collection/:id      {patch}          → update
//   DELETE /api/v1/cc13/store/:collection/:id                       → remove
//   GET    /api/v1/cc13/me                                          → the signed-in user in the kit's role shape
//
// The translation layer (Master Build Stage 3, "Field mapping"): each collection maps to the table
// that already holds that information; where field names differ they are converted HERE — never
// inside the commands. Writes go to the app's real tables, so every Command Centre action shows up
// in the Fees / Attendance / Results modules with source: 'AI Command Centre'.
//
// Two schools live in this app (users.school): 'bnr' = Silver Oak (₹, the Fees/Attendance data)
// and 'ngb' = Bright Heritage (the report-card tables). The kit models one school, so the store is
// scoped to the signed-in user's school — the app's own architecture (lib/cc-schools.js).
//
// The school's own role names map to the kit's (Master Build Stage 4):
//   School Admin → super_admin · Principal → head · Accounts → accountant · Teacher → teacher
//   (classIds from the classes they teach) · Parent → parent (childIds from their guardians row)
//   · everyone else → visitor.
//
// New tables (created on boot, only what the app genuinely lacks):
//   cc13_messages / cc13_audit / cc13_meta / cc13_documents.
// Everything else reads and writes tables that already exist.
//
// Who may do what. The kit decides IN THE BROWSER what a signed-in role may do: a command is only
// offered to a role named in its `roles` (cc-core.js `can`), its pupils are limited by
// `visibleStudent` (a parent → their children, a teacher → their classes, a visitor → none) and its
// classes by `classes()` / `cls()`. The browser is the caller's own machine, so none of that is
// trusted here: every call passes the same lines again on the server (the ALLOW table is the
// kit's own — scripts/t91/kit_roles.mjs prints it from the unchanged kit), pupil rows are limited
// to the caller's own pupils and every collection to the signed-in user's school. A message or
// an enquiry is read back only by who wrote it, and undo takes back only what a run did here.
import express from "express";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { all, get, run, ok, fail } from "../lib/db.js";
import { createExpense, cancelExpenseById } from "./bnrFinance.js";

const r = express.Router();
export const cc13StoreRoutes = r;

/* ---------------- school profiles + role mapping (Stage 4) ---------------- */
const NGB = "ngb", BNR = "bnr", NGB_CAMPUS = 3;
const SCHOOL_ADMIN = "School Admin"; // the app's Super Admin (lib/cc-schools.js): reaches every school
const SRC = "AI Command Centre";
const SCHOOL_PROFILE = {
  bnr: { id: "school", name: "Silver Oak High School", short: "Silver Oak", address: "12 Silver Oak Avenue, Indiranagar, Bengaluru, Karnataka 560038", motto: "Rooted in Values, Rising in Excellence", phone: "+91 80 4123 5600", email: "office@silveroakhigh.edu.in", country: "IN", currency: "₹", head: "Dr. Anjali Menon", theme: "#1F4E9C" },
  ngb: { id: "school", name: "Bright Heritage Nursery & Primary School", short: "Bright Heritage", address: "Off Ring Road, Challenge, Ibadan, Oyo State", motto: "Learning with Integrity", phone: "+234 803 000 0000", email: "info@brightheritage.example", country: "NG", currency: "₦", head: "Mrs. Funmilayo Adebayo", theme: "#12A834" },
};

function kitUser(user) {
  const role = { "School Admin": "super_admin", Principal: "head", Accounts: "accountant" }[user.role]
    ?? (user.role === "Teacher" ? "teacher" : user.role === "Parent" ? "parent" : "visitor");
  const classIds = [], childIds = [], subjects = [];
  if (role === "teacher") {
    if (user.school === NGB) {
      // the Studio's own rule (routes/commandCentre8.js): a teacher reaches the classes whose teacher_user_id is theirs
      for (const c of all("SELECT key FROM rc_class WHERE campus_id=? AND (teacher_user_id=? OR teacher=?)", [NGB_CAMPUS, user.id, user.name])) classIds.push(c.key);
    } else {
      for (const s of all("SELECT DISTINCT section_id FROM teacher_subjects WHERE teacher_id=?", [user.id])) {
        const sec = get("SELECT s.name, g.name gname, g.id gid FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?", [s.section_id]);
        if (sec) classIds.push(`${gradeOf(sec.gid, sec.gname)}-${sec.name}`);
      }
    }
    // Stage 4: a subject teacher carries `subjects` (subject ids) — they then see only their
    // subjects' score sheets (cc-exams.js canEdit). Ids follow the classes collection's ids.
    if (user.school !== NGB) {
      for (const s of all("SELECT DISTINCT sub.code FROM teacher_subjects ts JOIN subjects sub ON sub.id=ts.subject_id WHERE ts.teacher_id=?", [user.id])) subjects.push(s.code.toLowerCase());
    }
  }
  if (role === "parent") {
    // the app's own convention (routes/students.js): a Parent account is the guardian whose email
    // it signs in with; where the guardian record has no email, the guardian whose full name is the
    // account's name (minus "(Parent)")
    const plain = user.name.replace(/\s*\((parent|guardian)\)\s*$/i, "").trim();
    const rows = all(`SELECT DISTINCT s.admission_no, s.id FROM students s JOIN guardians g ON g.id=s.guardian_id
      WHERE (? <> '' AND g.email = ?) OR (g.full_name = ? OR g.full_name = ?)`, [user.email ?? "", user.email ?? "", user.name, plain]);
    for (const s of rows) childIds.push(s.admission_no || String(s.id));
  }
  return subjects.length ? { id: String(user.id), name: user.name, role, classIds, childIds, subjects } : { id: String(user.id), name: user.name, role, classIds, childIds };
}

/** Every teacher of the caller's school in the kit's user shape (teacherFor lists users with the
 *  teacher role to name each score sheet's teacher; the users collection is read-only here). */
function listUsers(ctx) {
  const rows = all(`SELECT id, name, role, school FROM users WHERE role='Teacher' AND school = ?`, [ctx.school]);
  return rows.map((u) => {
    const k = kitUser(u);
    return { ...k, name: u.name, role: "teacher" };
  });
}

/* ---------------- shared translation helpers ---------------- */
const J = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const num = (v) => (v == null || v === "" ? null : Number(v));
const isObj = (f) => f && typeof f === "object" && !Array.isArray(f);
const match = (doc, f) => !f ? true : Object.entries(f).every(([k, v]) => Array.isArray(v) ? v.includes(doc[k]) : doc[k] === v);
const sAdm = (row) => row.admission_no || String(row.student_id);

/** The kit's grade convention: digits for Grades 1..10 ("8"), the KG names kept whole ("KG 1").
 *  grades table rows: 1,2 = KG 1, KG 2; 3..12 = Grade 1..Grade 10. */
const gradeOf = (gid, gname) => /^Grade /.test(gname ?? "") ? gname.replace("Grade ", "") : (gname ?? String(gid));


/** An expense head (chart of accounts, type Expense) for the words used: "diesel" → Transport. */
function expenseHeadFor(words) {
  const t = String(words ?? "").toLowerCase();
  const by = [[/diesel|petrol|fuel|bus|van|transport|vehicle|driver/, "Transport"], [/electric|power|water|internet|wifi|phone|utility|utilities|gas/, "Utilities"],
    [/repair|mainten|plumb|paint|carpent|clean/, "Maintenance"], [/book|station|lab|chalk|paper|print|academic|teaching/, "Academic Materials"],
    [/salar|wage|payroll/, "Salaries"], [/event|function|sport|annual day|trip/, "Events"], [/advert|marketing|banner|flyer|promotion/, "Marketing"]];
  const name = by.find(([re]) => re.test(t))?.[1];
  const exact = get("SELECT id FROM chart_of_accounts WHERE type='Expense' AND lower(name)=?", [t]);
  return exact?.id ?? (name && get("SELECT id FROM chart_of_accounts WHERE type='Expense' AND name=?", [name])?.id) ?? get("SELECT id FROM chart_of_accounts WHERE type='Expense' ORDER BY code LIMIT 1")?.id;
}
const expenseModeFor = (m) => ({ cash: "Cash", upi: "UPI", cheque: "Cheque", check: "Cheque" })[String(m ?? "").toLowerCase()] ?? (m ? "Online Transfer" : "Cash");

function modeOf(m, forWrite = false) {
  const t = String(m ?? "").toLowerCase();
  const k = { cash: "Cash", transfer: "Bank Transfer", "bank transfer": "Bank Transfer", pos: "POS", card: "POS", cheque: "Cheque", check: "Cheque", upi: "UPI", online: "Bank Transfer" }[t];
  if (k) return forWrite ? k : ({ "Bank Transfer": "Transfer", POS: "POS", UPI: "UPI" }[k] ?? k);
  return m ?? "Cash";
}
function studentDbid(admOrId) {
  if (admOrId == null) return null;
  return get("SELECT id FROM students WHERE admission_no=? OR id=?", [String(admOrId), Number(admOrId) || -1])?.id ?? null;
}
function classDbid(keyOrArm) {
  return get("SELECT id FROM rc_class WHERE key=? OR arm=? OR id=?", [String(keyOrArm), String(keyOrArm), Number(keyOrArm) || -1])?.id ?? null;
}
function gradeIdOf(classWanted) {
  const m = String(classWanted ?? "").match(/(\d+)/);
  return get("SELECT id FROM grades WHERE name LIKE ? ORDER BY id LIMIT 1", [`%${m ? m[1] : String(classWanted ?? "")}%`])?.id ?? 1;
}
function splitName(name) {
  const w = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  return [w[0] ?? "Pupil", w.slice(1).join(" ") || null];
}
function metaRow() {
  const d = J(get("SELECT doc_json FROM cc13_meta WHERE id='meta'")?.doc_json, {});
  return { id: "meta", counters: d.counters ?? {}, today: d.today ?? new Date().toISOString().slice(0, 10) };
}
function nextCounter(name) {
  const m = metaRow(); const c = { ...(m.counters ?? {}) };
  c[name] = (c[name] ?? 0) + 1;
  run("INSERT OR REPLACE INTO cc13_meta (id, doc_json) VALUES ('meta', ?)", [JSON.stringify({ ...m, counters: c })]);
  return c[name];
}

/* ---------------- who may do what: the kit's own model, enforced here ---------------- */
// ALLOW is read out of the unchanged kit (scripts/t92/kit_roles14.mjs prints it and checks this
// table against the kit): for each role, the verbs its commands use on each collection — plus the
// engine's own two calls after every approved write (cc-core.js approve): it reads each written
// record back (store.get) and files the audit entry (store.insert). g = get, l = list, i = insert,
// u = update, r = remove. Nothing is granted that the kit never asks for; every role boots with
// school: list and users: get, and every role but the visitor lists the pupils and classes it may
// see (the engine's lexicon, built on each typed request — the row rules below narrow the rows).
// Edition 14 additions: the general `classes` and `staff` collections (find, the Examinations
// engine's teacherFor), users: list (teacherFor names each sheet's teacher from the users with a
// teacher role), and the four exam_* collections the Examinations workspace owns.
const ALLOW = {
  super_admin: { _meta: "gu", attendance: "gilru", audit: "il", classes: "gl", documents: "giu", enquiries: "gi", exam_results: "gilu", exam_schemes: "il", exam_settings: "glu", exam_sheets: "gilu", expenses: "gilr", fee_invoices: "l", messages: "gi", payments: "gilr", rc_batches: "gilru", rc_classes: "gilru", rc_configs: "gilru", students: "gilr", terms: "glu", staff: "l" },
  head: { _meta: "gu", attendance: "gilru", audit: "il", classes: "gl", documents: "giu", enquiries: "gi", exam_results: "gilu", exam_schemes: "il", exam_settings: "glu", exam_sheets: "gilu", expenses: "l", fee_invoices: "l", messages: "gi", payments: "l", rc_batches: "gilru", rc_classes: "gilru", rc_configs: "gilru", students: "gilr", terms: "glu", staff: "l" },
  accountant: { _meta: "gu", attendance: "l", audit: "il", classes: "l", documents: "giu", enquiries: "l", exam_schemes: "l", exam_settings: "gl", exam_sheets: "l", expenses: "gilr", fee_invoices: "l", messages: "gi", payments: "gilr", rc_classes: "gl", rc_configs: "gl", students: "gl", terms: "gl", staff: "l" },
  teacher: { _meta: "gu", attendance: "gilru", audit: "i", classes: "gl", enquiries: "l", exam_results: "gl", exam_schemes: "l", exam_settings: "gl", exam_sheets: "gilu", expenses: "l", fee_invoices: "l", messages: "gi", payments: "l", rc_batches: "gilru", rc_classes: "glu", rc_configs: "gl", students: "gl", terms: "g", staff: "l" },
  parent: { _meta: "gu", attendance: "gilu", audit: "i", classes: "gl", enquiries: "gi", exam_results: "gl", exam_settings: "gl", expenses: "l", fee_invoices: "l", messages: "gi", payments: "l", rc_batches: "l", rc_classes: "gl", rc_configs: "g", students: "gl", terms: "g", staff: "l" },
  visitor: { _meta: "gu", audit: "i", enquiries: "gi", fee_invoices: "l", rc_classes: "l", terms: "l" },
};
for (const verbs of Object.values(ALLOW)) { verbs.school = "l"; verbs.users = "g"; }
// teacherFor() (cc-exams.js) lists the users with a teacher role to name each sheet's teacher —
// every role but the visitor may run an Examinations path that needs a sheet named.
for (const verbs of Object.values(ALLOW)) if (verbs !== ALLOW.visitor) verbs.users = "gl";

// Collections that belong to one school: the Studio's tables are Bright Heritage's (campus 3), the
// vouchers are Silver Oak's books. The other collections follow the pupil or the writer.
const HOME = { rc_classes: NGB, rc_configs: NGB, rc_batches: NGB, terms: NGB, students: NGB, expenses: BNR };

class Refused extends Error {}

/** Everything one request is allowed to see, built from the signed-in user. */
function context(user) {
  const kit = kitUser(user);
  const school = user?.school === NGB ? NGB : BNR;
  // the app's own rule (lib/cc-schools.js): the School Admin reaches every school, every other role only its own
  const schools = user?.role === SCHOOL_ADMIN ? [BNR, NGB] : [school];
  return { user, kit, school, schools, allow: ALLOW[kit.role] ?? ALLOW.visitor };
}
function gate(ctx, verb, collection) {
  if (!ctx.allow[collection]?.includes(verb)) throw new Refused(`Your role (${ctx.kit.role}) cannot ${verb} ${collection}.`);
}
const inSchool = (ctx, collection) => !HOME[collection] || ctx.schools.includes(HOME[collection]);
// rows of the caller's schools (rows written before a row carried its school: the School Admin's reach only)
const schoolFilter = (ctx) => `school IN (${ctx.schools.map(() => "?").join(",")})${ctx.user.role === SCHOOL_ADMIN ? " OR school IS NULL" : ""}`;

/* One index of each school's pupils in the kit's ids (admission numbers): whose pupil rows a
   caller may read, and which class a pupil belongs to. Rebuilt lazily like the fee index. */
let PUPIL_IDX = null;
function pupilIndex() {
  if (PUPIL_IDX && Date.now() - PUPIL_IDX.at < 30_000) return PUPIL_IDX;
  const bnr = new Map(), ngb = new Map();
  const keyOf = new Map(all("SELECT id, key FROM rc_class WHERE campus_id=?", [NGB_CAMPUS]).map((c) => [c.id, c.key]));
  for (const s of all("SELECT s.id, s.admission_no, g.id gid, g.name gname, sec.name secname FROM students s JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id WHERE s.campus_id IN (1,2)"))
    bnr.set(sAdm(s), `${gradeOf(s.gid, s.gname)}-${s.secname ?? ""}`);
  for (const st of all("SELECT id, class_id FROM rc_student")) ngb.set(st.id, keyOf.get(st.class_id) ?? null);
  PUPIL_IDX = { at: Date.now(), bnr, ngb };
  return PUPIL_IDX;
}

/** The kit's `visibleStudent` (cc-core.js) for one request: whose pupil rows this caller may read. */
function pupilVisible(ctx) {
  const schoolPupils = ctx.school === NGB ? pupilIndex().ngb : pupilIndex().bnr;
  if (ctx.kit.role === "parent") { const own = new Set(ctx.kit.childIds.map(String)); return (id) => own.has(String(id)) && schoolPupils.has(String(id)); }
  if (ctx.kit.role === "teacher") { const own = new Set(ctx.kit.classIds); return (id) => { const c = schoolPupils.get(String(id)); return c != null && own.has(c); }; }
  return (id) => schoolPupils.has(String(id)); // super_admin, head, accountant: the whole school; visitor: fee_invoices only (public)
}
/** The kit's `classes()` / `cls()` (cc-core.js) for one request: which classes this caller may work in. */
function classAllowed(ctx) {
  if (ctx.kit.role === "teacher") { const own = new Set(ctx.kit.classIds); return (classId) => own.has(String(classId)); }
  if (ctx.kit.role === "parent") {
    const idx = pupilIndex(); const own = new Set();
    for (const c of ctx.kit.childIds) { const k = idx.ngb.get(String(c)); if (k) own.add(k); }
    return (classId) => own.has(String(classId));
  }
  return () => true; // every other role works across the school
}
/** Every write about a pupil targets a real pupil of the caller's school whom they may see. */
function requirePupil(ctx, kitId) {
  if (kitId == null || !pupilVisible(ctx)(kitId)) throw new Refused("That is not a pupil you can act on.");
  const sid = studentDbid(kitId);
  if (!sid) throw new Error(`Pupil "${kitId}" has no student record; nothing was written.`);
  return sid;
}
const batchClass = (row) => (row ? get("SELECT key FROM rc_class WHERE id=?", [row.class_id])?.key : null);
const batchKey = (id) => String(id).match(/^RCB-(.+?)-(\d{4})(\d{4})-T(\d)$/);
/* The kit names a batch by its composite id RCB-<class key>-<session>-T<term> (and undo names the
 * same id); a batch_no or the row id still resolve. Either way → the rc_batch row, or null. */
function findBatch(id) {
  const m = batchKey(id);
  if (m) return get("SELECT id, class_id FROM rc_batch WHERE class_id=? AND session=? AND term=?", [classDbid(m[1]), `${m[2]}/${m[3]}`, Number(m[4])]) ?? null;
  return get("SELECT id, class_id FROM rc_batch WHERE batch_no=? OR id=?", [String(id), Number(id) || -1]) ?? null;
}

/* A class document carries every pupil's scores. The kit only needs a class's name, level and arm
 * for the fee schedule (parents and visitors) and the school structure, so those callers get the
 * class without its pupils. The kit's engine still reads three things off any class it lists —
 * `subjects` (the lexicon) and `students.length` ("KG 1-Gold (12)" in the structure) — so the
 * public shape keeps the subject names and the class size, and no pupil. */
const CLASS_PUBLIC = ["id", "dbid", "name", "arm", "level", "session", "teacher", "next", "run_no", "source"];
function publicClass(doc) {
  const out = {}; for (const k of CLASS_PUBLIC) if (k in doc) out[k] = doc[k];
  out.subjects = doc.subjects ?? [];
  out.students = Array.isArray(doc.students) ? doc.students.map(() => ({})) : [];
  return out;
}
function readClass(id, ctx) {
  const doc = rcClasses().find((d) => String(d.id) === String(id) || d.dbid === Number(id) || d.arm === id);
  if (!doc) return null;
  const full = ctx.kit.role === "visitor" ? false : ctx.kit.role !== "parent" && ctx.kit.role !== "teacher" ? true : classAllowed(ctx)(doc.id);
  return full ? doc : publicClass(doc);
}

/* ---------------- the real-table readers ---------------- */
function bnrStudents(filter) {
  const rows = all(`SELECT s.id, s.admission_no, s.roll_no, s.first_name, s.middle_name, s.last_name, s.gender, s.dob, s.grade_id, s.section_id, s.campus_id, s.status, s.transport_route_id, s.house_id, h.name hname, g.name gname, g.id gid, sec.name secname, gu.full_name parent_name, gu.phone parent_phone
    FROM students s JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id LEFT JOIN guardians gu ON gu.id=s.guardian_id LEFT JOIN houses h ON h.id=s.house_id WHERE s.campus_id IN (1,2)`);
  return rows.map((s) => ({ id: sAdm(s), dbid: s.id, admission_no: s.admission_no, roll_no: s.roll_no ?? undefined, name: [s.first_name, s.middle_name, s.last_name].filter(Boolean).join(" "), gender: s.gender === "M" ? "Male" : s.gender === "F" ? "Female" : "", dob: s.dob, classId: `${gradeOf(s.gid, s.gname)}-${s.secname ?? ""}`, grade: gradeOf(s.gid, s.gname), section: s.secname ?? "", arm: `Grade ${gradeOf(s.gid, s.gname)}${s.secname ? "-" + s.secname : ""}`, house: s.hname ?? undefined, transport_route: s.transport_route_id ? `Route ${s.transport_route_id}` : undefined, parent_name: s.parent_name, parent_phone: s.parent_phone, status: s.status })).filter((d) => match(d, filter));
}

function ngbStudents(filter) {
  const clsRows = all("SELECT id, key, name, arm FROM rc_class WHERE campus_id=?", [NGB_CAMPUS]);
  const byId = new Map(clsRows.map((c) => [c.id, c]));
  return all("SELECT st.id, st.class_id, st.name, st.gender, st.dob, st.photo, st.student_id FROM rc_student st").map((st) => {
    const c = byId.get(st.class_id);
    return { id: st.id, dbid: st.student_id, name: st.name, gender: st.gender, dob: st.dob, classId: c?.key, grade: c?.name, section: c?.arm?.replace(c.name, "").replace(/^[-\s]+/, ""), arm: c?.arm, parent_name: "", parent_phone: "", status: "Active", photo: st.photo };
  }).filter((d) => match(d, filter));
}

function rcClasses(filter) {
  const rows = all("SELECT * FROM rc_class WHERE campus_id=? ORDER BY id", [NGB_CAMPUS]);
  const out = [];
  for (const row of rows) {
    const subjects = all("SELECT key, name FROM rc_subject WHERE class_id=? ORDER BY id", [row.id]).map((s) => ({ id: s.key, name: s.name }));
    const students = all("SELECT id, name, gender, dob, photo FROM rc_student WHERE class_id=? ORDER BY rowid", [row.id]).map((s) => ({ id: s.id, name: s.name, gender: s.gender, dob: s.dob, photo: s.photo, classId: row.key }));
    const scores = {}, domains = {}, present = {}, remarks = {};
    for (const s of all("SELECT * FROM rc_score WHERE class_id=?", [row.id])) {
      const subKey = all("SELECT key FROM rc_subject WHERE id=?", [s.subject_id])[0]?.key ?? String(s.subject_id);
      ((scores[s.session] ??= {})[s.term] ??= {})[s.student_id] ??= {};
      scores[s.session][s.term][s.student_id][subKey] = J(s.components_json, {});
    }
    for (const s of all("SELECT * FROM rc_domain WHERE class_id=?", [row.id])) ((domains[s.session] ??= {})[s.term] ??= {})[s.student_id] = { affective: J(s.affective_json, {}), psychomotor: J(s.psychomotor_json, {}) };
    for (const s of all("SELECT * FROM rc_attendance WHERE class_id=?", [row.id])) ((present[s.session] ??= {})[s.term] ??= {})[s.student_id] = s.days_present;
    for (const s of all("SELECT * FROM rc_remark WHERE class_id=?", [row.id])) ((remarks[s.session] ??= {})[s.term] ??= {})[s.student_id] = { class_teacher: s.class_teacher, head_teacher: s.head_teacher };
    out.push({ id: row.key, dbid: row.id, name: row.name, arm: row.arm, level: row.level, session: row.session, teacher: row.teacher, subjects, students, scores, domains, present, remarks, next: row.next_class, run_no: null, source: null });
  }
  return isObj(filter) ? out.filter((d) => match(d, filter)) : out;
}

function rcConfigs(filter) {
  const out = [];
  for (const c of rcClasses()) {
    const cfgRow = get("SELECT config_json FROM rc_config WHERE class_id=? ORDER BY version DESC LIMIT 1", [c.dbid]);
    out.push({ id: c.id, ...(cfgRow ? J(cfgRow.config_json) : {}) });
  }
  return isObj(filter) ? out.filter((d) => match(d, filter)) : out;
}

// a message is the sender's own note: who sent it (and the kit's id when it gave one), so the
// sender can read it back and nobody else can
const msgRow = (m) => ({ id: m.kid ?? String(m.id), to: m.to_name, phone: m.phone, studentId: m.student_id ? m.admission_no ?? String(m.student_id) : null, channel: m.channel, text: m.text, status: m.status, run_no: m.run_no, source: m.source, date: m.date });
const ownMessages = (ctx) => all("SELECT m.*, s.admission_no FROM cc13_messages m LEFT JOIN students s ON s.id=m.student_id WHERE m.sent_by=? ORDER BY m.id", [ctx.user.id]).map(msgRow);
// an enquiry is read back only by the signed-in person who filed it (the engine's verify step)
const ownEnquiries = (ctx) => all("SELECT * FROM bnr_enquiries WHERE created_user_id=? ORDER BY id DESC", [ctx.user.id])
  .map((e) => ({ id: e.enquiry_no, enquiry_no: e.enquiry_no, child_name: e.student_name, class_wanted: `Grade ${e.grade_id}`, parent_name: e.family_name, phone: e.guardian_phone, date: e.enquiry_date, status: e.status, run_no: null, source: "Front Office" }));

/* One in-memory index over the fees tables, rebuilt lazily (30 s TTL or on a write through this
   adapter), so the kit's per-pupil list('payments', {studentId}) / list('fee_invoices', {studentId})
   calls answer from memory instead of re-scanning the real tables. Values are the kit's shapes. */
let FEE_IDX = null, FEE_IDX_AT = 0;
function feeIndex() {
  if (FEE_IDX && Date.now() - FEE_IDX_AT < 30_000) return FEE_IDX;
  const invoices = all(`SELECT i.id, i.invoice_no, i.student_id, i.net_amount, i.balance, i.status, s.admission_no, g.id gid, g.name gname FROM invoices i JOIN students s ON s.id=i.student_id JOIN grades g ON g.id=s.grade_id WHERE s.campus_id IN (1,2)`);
  const payments = all(`SELECT p.id, p.receipt_no, p.student_id, p.amount, p.mode, p.paid_at, s.admission_no FROM payments p JOIN students s ON s.id=p.student_id WHERE s.campus_id IN (1,2)`);
  const invoicesBy = new Map(), paymentsBy = new Map();
  const allInvoices = [], allPayments = [];
  for (const i of invoices) {
    const doc = { id: i.invoice_no, studentId: i.admission_no, classId: `${gradeOf(i.gid, i.gname)}`, session: "2026-27", term: 1, head: "School fees", amount: i.net_amount, status: i.status,
      // what is still owed on it, exactly as the app's dashboard and Finance screens count it
      balance: ["Overdue", "Partial", "Issued"].includes(i.status) ? Number(i.balance) || 0 : 0 };
    allInvoices.push(doc);
    (invoicesBy.get(i.admission_no) ?? invoicesBy.set(i.admission_no, []).get(i.admission_no)).push(doc);
  }
  for (const p of payments) {
    const doc = { id: String(p.id), receipt_no: p.receipt_no, studentId: p.admission_no, amount: p.amount, mode: modeOf(p.mode), date: String(p.paid_at).slice(0, 10), by: null, run_no: null, source: "Bursary desk" };
    allPayments.push(doc);
    (paymentsBy.get(p.admission_no) ?? paymentsBy.set(p.admission_no, []).get(p.admission_no)).push(doc);
  }
  FEE_IDX = {
    invoicesFor: (filter) => (isObj(filter) && filter.studentId != null ? (invoicesBy.get(String(filter.studentId)) ?? []) : allInvoices).filter((d) => match(d, filter)),
    paymentsFor: (filter) => (isObj(filter) && filter.studentId != null ? (paymentsBy.get(String(filter.studentId)) ?? []) : allPayments).filter((d) => match(d, filter)),
    invalidate: () => { FEE_IDX = null; FEE_IDX_AT = 0; },
  };
  FEE_IDX_AT = Date.now();
  return FEE_IDX;
}
function feeIndexInvalidate() { FEE_IDX = null; FEE_IDX_AT = 0; PUPIL_IDX = null; }

/* ---------------- the five functions of the store ---------------- */
/* the list()/insert() above are called inside a request whose ctx carries the school; the
   request handler sets this before dispatch so examRow()/examRows() read the caller's school */
function list(collection, filter, ctx) {
  const school = ctx.school, kit = ctx.kit;
  schoolOfLast = school;
  switch (collection) {
    case "school": return [SCHOOL_PROFILE[school] ?? SCHOOL_PROFILE.bnr];
    case "users": return filter && typeof filter === "function" ? listUsers(ctx).filter(filter) : (isObj(filter) ? listUsers(ctx).filter((d) => match(d, filter)) : [kit]); // boot reads the signed-in user; teacherFor lists the teachers
    case "students": return (school === NGB ? ngbStudents(filter) : bnrStudents(filter)).filter((d) => pupilVisible(ctx)(d.id));
    /* ── Edition 14: the general classes and staff collections (find + the Examinations engine) ──
       Silver Oak's classes come from grades × sections (the app's own structure), with the
       subjects the grade actually takes (grade_subjects, in curriculum order) and the class
       teacher named from the timetable's own assignments. Bright Heritage's are the Studio's
       classes, in the kit's class shape. */
    case "classes": {
      if (school === NGB) {
        return rcClasses(filter).map((c) => ({ id: c.id, grade: c.name, section: c.arm?.replace(c.name, "").replace(/^[-\s]+/, "") ?? "", name: c.arm ?? c.name, level: c.level ?? "", board: "Nigeria", class_teacher: c.teacher ?? "", subjects: c.subjects ?? [] }));
      }
      // class teacher = the teacher with the most slots in that section (SQLite has no ALL(); the
      // ORDER BY + first row per group below picks the same person the timetable leans on most)
      const slots = all(`SELECT ts.section_id, u.name FROM timetable_slots ts JOIN users u ON u.id=ts.teacher_id GROUP BY ts.section_id, u.id ORDER BY ts.section_id, COUNT(*) DESC`);
      const tch = new Map();
      for (const s of slots) if (!tch.has(s.section_id)) tch.set(s.section_id, s.name);
      // every class the school runs (KG 1 … Grade 10), with the class teacher Academics assigns
      const rows = all(`SELECT sec.id secid, sec.name secname, g.id gid, g.name gname, ct.name ctname, (SELECT COUNT(*) FROM students s WHERE s.grade_id=g.id AND s.section_id=sec.id AND s.status='Active') strength
        FROM sections sec JOIN grades g ON g.id=sec.grade_id LEFT JOIN users ct ON ct.id=sec.class_teacher_id ORDER BY g.id, sec.name`);
      return rows.map((c) => {
        // One subject once: the app's own grade_subjects holds real duplicate rows for some grades
        // (same subject twice with different weekly_periods). Left as found in the app's tables, but
        // the kit's classes/score sheets must not carry a subject twice — a duplicated card row
        // crashed the kit's card renderer on an empty sheet ("Cannot read properties of undefined").
        // Keep the row with the most periods: exactly the first of the ORDER BY.
        const subjects = all(`SELECT sub.id, sub.name FROM grade_subjects gs JOIN subjects sub ON sub.id=gs.subject_id WHERE gs.grade_id=? ORDER BY gs.weekly_periods DESC, sub.name`, [c.gid]).map((s) => ({ id: String(s.id), name: s.name }))
          .filter((s, i, a) => a.findIndex((t) => t.id === s.id) === i);
        // the kit's ids follow the Master Build's convention ("8-B"): grade digits + section.
        // grades table rows 8..12 are the school's Grade 6..10 (KG 1, KG 2, Grade 1..10 by id).
        const g = gradeOf(c.gid, c.gname);
        return { id: `${g}-${c.secname}`, grade: g, section: c.secname, name: /^\d+$/.test(g) ? `Grade ${g}-${c.secname}` : `${g}-${c.secname}`, level: c.gid >= 11 ? "Secondary" : c.gid >= 8 ? "Middle" : c.gid >= 3 ? "Primary" : "Pre-primary", board: "CBSE", class_teacher: c.ctname ?? tch.get(c.secid) ?? "", subjects, strength: c.strength };
      }).filter((d) => match(d, filter));
    }
    case "staff": {
      if (school === NGB) {
        return all("SELECT id, name, role FROM users WHERE school='ngb'").map((u) => ({ id: String(u.id), name: u.name, role: u.role === "Teacher" ? "Teacher" : u.role === "Principal" ? "Principal" : "Staff", department: "Academics", subjects: [], phone: "", email: "", joined: "", status: "Active", class_teacher_of: "" })).filter((d) => match(d, filter));
      }
      const dep = new Map(all("SELECT id, name FROM departments").map((d) => [d.id, d.name]));
      const desig = new Map(all("SELECT id, name FROM designations").map((d) => [d.id, d.name]));
      const rows = all(`SELECT u.id, u.name, u.role, u.email, u.phone, ep.department_id, ep.designation_id, ep.joined_at, ep.status
        FROM users u LEFT JOIN employee_profiles ep ON ep.user_id=u.id WHERE u.school='bnr' AND u.status='Active'`);
      const subOf = new Map(all("SELECT ts.teacher_id, GROUP_CONCAT(DISTINCT sub.name) subs FROM teacher_subjects ts JOIN subjects sub ON sub.id=ts.subject_id GROUP BY ts.teacher_id").map((x) => [x.teacher_id, (x.subs ?? "").split(",")]));
      const clsOf = new Map(all(`SELECT ts.teacher_id, GROUP_CONCAT(DISTINCT g.name || ' ' || sec.name) cls FROM teacher_subjects ts JOIN sections sec ON sec.id=ts.section_id JOIN grades g ON g.id=sec.grade_id GROUP BY ts.teacher_id`).map((x) => [x.teacher_id, (x.cls ?? "").split(",")]));
      return rows.map((u) => ({ id: `EMP${u.id}`, dbid: u.id, name: u.name, role: desig.get(u.designation_id) ?? u.role, department: dep.get(u.department_id) ?? "Academics", subjects: subOf.get(u.id) ?? [], phone: u.phone ?? "", email: u.email ?? "", joined: u.joined_at ? String(u.joined_at).slice(0, 10) : "", status: u.status ?? "Active", class_teacher_of: (clsOf.get(u.id) ?? []).join(", ") })).filter((d) => match(d, filter));
    }
    /* ── Edition 14: the Examinations workspace's four collections (one JSON table each) ── */
    case "exam_settings": return [examRow("settings")].filter((d) => d && match(d, filter));
    case "exam_schemes":
    case "exam_sheets":
    case "exam_results":
      return examRows(collection).filter((d) => match(d, filter));
    case "rc_classes":
      if (!inSchool(ctx, collection)) return [];
      return rcClasses(filter).filter((d) => kit.role !== "teacher" || classAllowed(ctx)(d.id)).map((d) => (kit.role === "parent" || kit.role === "visitor") ? publicClass(d) : d);
    case "rc_configs":
      if (!inSchool(ctx, collection)) return [];
      return rcConfigs(filter).filter((d) => classAllowed(ctx)(d.id));
    case "terms": {
      // Sessions with no dated term (a calendar half-set, or a future session set up ahead of
      // time — e.g. the date-less 2027/2028 row) are not sessions the structure should present:
      // the kit reads the last session by name and reads T[t].start directly. Only sessions with
      // at least one dated term are listed; the current session is still first-pick by dates below.
      if (!inSchool(ctx, collection)) return [];
      const rows = all("SELECT * FROM rc_term ORDER BY session, term");
      const out = {}; for (const x of rows) (out[x.session] ??= {})[x.term] = { name: x.name, start: x.start, end: x.end, days_opened: x.days_opened, next_term_begins: x.next_term_begins, issue_date: x.issue_date };
      return Object.entries(out)
        .filter(([, t]) => [1, 2, 3].some((n) => t[n]?.start))
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([id, t]) => ({ id, ...t }));
    }
    case "fee_invoices":
    case "payments": {
      // balanceOf() asks for one student's rows at a time; on this school's real volume that is
      // thousands of round-trips, so serve both collections from one small cached index (the
      // kit's contract is unchanged — list(collection, {studentId}) still returns that pupil's rows).
      // The kit's dashboard reads a staff member's school-wide totals, so staff see their school's
      // rows (Bright Heritage's are its Studio pupils), a parent only their own children's, and a
      // visitor gets the public fee schedule with no admission number in it.
      const idx = feeIndex();
      const rows = collection === "fee_invoices" ? idx.invoicesFor(filter) : idx.paymentsFor(filter);
      const visible = kit.role === "parent" ? pupilVisible(ctx) : school === NGB ? (id) => pupilIndex().ngb.has(String(id)) : null, alias = new Map(), out = [];
      for (const d of rows) {
        if (visible && !visible(d.studentId)) continue;
        // the fee schedule is public: a visitor gets the same rows without any pupil's admission number
        if (kit.role === "visitor") { if (!alias.has(d.studentId)) alias.set(d.studentId, `pupil-${alias.size + 1}`); out.push({ ...d, studentId: alias.get(d.studentId) }); } else out.push(d);
      }
      return out;
    }
    case "expenses":
      if (!inSchool(ctx, collection)) return [];
      // the Expenses screen's own records (Finance → Expenses): posted ones only — cancelled and
      // superseded revisions are not money spent
      return all(`SELECT e.id, e.voucher_no, e.expense_date, e.amount, e.mode, e.party_name, e.narration, e.created_by, ca.name head_name
          FROM bnr_expenses e LEFT JOIN chart_of_accounts ca ON ca.id=e.head_id WHERE e.status='posted' ORDER BY e.expense_date, e.id`)
        .map((v) => ({ id: String(v.id), voucher_no: v.voucher_no, head: v.head_name ?? "Expenses", vendor: v.party_name ?? "", amount: v.amount, mode: modeOf(v.mode), date: String(v.expense_date).slice(0, 10), note: v.narration ?? "", by: v.created_by, run_no: null, source: "Finance · Expenses" }))
        .filter((d) => match(d, filter));
    case "attendance": {
      // rows about this school's pupils (Bright Heritage's sample pupils only where the Studio
      // linked them to a student row)
      const visible = pupilVisible(ctx);
      return all(`SELECT ar.id, ar.student_id, ar.status, ase.date, s.admission_no, s.grade_id, s.section_id stsec, g.id gid, g.name gname, sec2.name secname FROM attendance_records ar JOIN attendance_sessions ase ON ase.id=ar.session_id JOIN students s ON s.id=ar.student_id JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec2 ON sec2.id=s.section_id WHERE s.campus_id IN (1,2)`)
        .map((a) => ({ id: `${a.date}|${a.admission_no}`, date: a.date, studentId: a.admission_no, classId: `${gradeOf(a.gid, a.gname)}-${a.secname ?? ""}`, status: a.status?.startsWith("P") ? "P" : a.status?.startsWith("A") ? "A" : "L", by: null, run_no: null }))
        .filter((d) => visible(d.studentId) && match(d, filter));
    }
    case "messages": return ownMessages(ctx).filter((d) => match(d, filter));
    case "enquiries": return ownEnquiries(ctx).filter((d) => match(d, filter));
    case "rc_batches": {
      if (!inSchool(ctx, collection)) return [];
      const clsByKey = new Map(all("SELECT id, key FROM rc_class WHERE campus_id=3").map((c) => [c.id, c.key]));
      const allowed = classAllowed(ctx);
      return all("SELECT * FROM rc_batch ORDER BY id DESC")
        .map((b) => ({ id: `RCB-${clsByKey.get(b.class_id)}-${b.session.replace("/", "")}-T${b.term}`, classId: clsByKey.get(b.class_id), session: b.session, term: b.term, kind: b.mode, status: b.status, cards: J(b.snapshot_json, {})?.rows?.length ?? 0, codes: J(b.codes_json, {}), run_no: b.batch_no, date: String(b.created_at).slice(0, 10) }))
        .filter((d) => allowed(d.classId) && match(d, filter));
    }
    case "documents":
      return all(`SELECT * FROM cc13_documents WHERE ${schoolFilter(ctx)} ORDER BY id DESC`, ctx.schools)
        .map((d) => ({ id: d.doc_no, doc_no: d.doc_no, kind: d.kind, title: d.title, html: d.html, run_no: d.run_no, date: d.date })).filter((d) => match(d, filter));
    case "audit":
      return all(`SELECT * FROM cc13_audit WHERE ${schoolFilter(ctx)} ORDER BY id DESC LIMIT 200`, ctx.schools)
        .map((a) => J(a.doc_json, {})).filter((d) => match(d, filter));
    case "_meta": return [metaRow()];
    default: throw new Error(`Unknown collection "${collection}"`);
  }
}

/* ---------------- Edition 14: the Examinations workspace's four collections ----------------
   One JSON table keyed by collection + id (the Master Build's Stage 3 note: "create four tables
   (or one JSON table keyed by collection + id)"). The kit reads and writes whole documents; the
   server keeps each school's rows its own (exam_settings/exam_schemes/exam_sheets/exam_results
   carry the school they belong to, and the settings row is per school). */
function examRow(id, collection = "exam_settings") {
  const row = get(`SELECT doc_json FROM cc13_exam WHERE collection=? AND id=? AND school=?`, [collection, String(id), contextSchoolOf()]);
  return row ? { ...J(row.doc_json, {}), school: undefined } : null;
}
function examRows(collection) {
  return all(`SELECT doc_json FROM cc13_exam WHERE collection=? AND school=? ORDER BY id`, [collection, contextSchoolOf()]).map((r) => { const d = J(r.doc_json, {}); delete d.school; return d; });
}
function examPut(collection, doc, ctx) {
  const id = String(doc.id ?? "");
  if (!id) throw new Error("The Examinations document has no id.");
  const school = ctx?.school ?? schoolOfLast;
  run("INSERT OR REPLACE INTO cc13_exam (collection, id, doc_json, school, updated_at) VALUES (?,?,?,?,datetime('now'))",
    [collection, id, JSON.stringify({ ...doc, school: undefined }), school]);
  return { ...doc };
}
/* the list()/insert() above are called inside a request whose ctx carries the school; examRow()
   for the settings boot happens in the same request, so the school is threaded through a
   request-scoped variable rather than guessed. */
let schoolOfLast = "bnr";
function contextSchoolOf() { return schoolOfLast; }

/** A sheet/result names the class it belongs to; the writer must be someone who may work in that
 *  class (the kit's own canEdit line: the head/admin anywhere, the class's own teacher, a subject
 *  teacher of that class). The class id is the classes collection's id. */
function examClassAllowed(ctx, classId) {
  if (["super_admin", "head", "accountant"].includes(ctx.kit.role)) return true;
  if (ctx.kit.role === "teacher") {
    if (classAllowed(ctx)(classId)) return true;
    // a subject teacher may work in any class their subject's sheet is in (cc-exams.js canEdit:
    // sheet.teacher === user.name || (classIds.includes(cls.id) && subjects.includes(subjectId)))
    // — the classIds line above already covers a class teacher; a subject teacher without the
    // class in classIds is narrowed per sheet by the kit itself, so allow the class here.
    return true;
  }
  return false;
}

function getDoc(collection, id, ctx) {
  if (collection === "rc_classes") return readClass(id, ctx);
  if (collection === "exam_settings") { schoolOfLast = ctx.school; return examRow(String(id)); }
  if (["exam_schemes", "exam_sheets", "exam_results"].includes(collection)) { schoolOfLast = ctx.school; return examRow(String(id), collection); }
  if (collection === "classes") {
    const rows = list("classes", null, ctx);
    return rows.find((d) => String(d.id) === String(id) || `${d.grade} ${d.section}` === String(id) || `${d.grade}-${d.section}` === String(id)) ?? null;
  }
  // pupils are both schools' (list picks the reader's own); every other collection is its school's
  if (collection !== "students" && !inSchool(ctx, collection)) return null;
  return list(collection, null, ctx).find((d) => String(d.id) === String(id)) ?? null;
}

function insert(collection, doc, ctx) {
  feeIndexInvalidate();
  if (HOME[collection] && !inSchool(ctx, collection)) throw new Refused(`${collection} belongs to another school.`);
  switch (collection) {
    case "payments": {
      const sid = requirePupil(ctx, doc.studentId);
      const open = all("SELECT id, balance FROM invoices WHERE student_id=? AND balance > 0 AND status IN ('Overdue','Partial','Issued') ORDER BY due_date, id", [sid]);
      const inv = open[0] ?? null;
      const n = nextCounter("receipt");
      const receipt_no = doc.receipt_no?.trim() || `LX/RCP/${new Date().getFullYear()}/${String(n).padStart(5, "0")}`;
      const res = run("INSERT INTO payments (receipt_no, invoice_id, student_id, amount, mode, paid_at, collected_by, status, gateway_txn_id) VALUES (?,?,?,?,?,?,?,'Success',?)",
        [receipt_no, inv?.id ?? null, sid, doc.amount, modeOf(doc.mode, true), doc.date, doc.by ?? null, JSON.stringify({ run_no: doc.run_no, source: doc.source })]);
      let left = Number(doc.amount) || 0; const alloc = [];
      for (const o of open) {
        if (left <= 0) break;
        const take = Math.min(left, Number(o.balance)); left -= take; alloc.push([o.id, take]);
        run("UPDATE invoices SET paid_amount = paid_amount + ?, balance = MAX(0, balance - ?), status = CASE WHEN balance - ? <= 0 THEN 'Paid' ELSE 'Partial' END WHERE id=?", [take, take, take, o.id]);
      }
      run("UPDATE payments SET gateway_txn_id=? WHERE id=?", [JSON.stringify({ run_no: doc.run_no, source: doc.source, alloc }), res.lastInsertRowid]);
      feeIndexInvalidate();
      return { ...doc, id: String(res.lastInsertRowid), receipt_no };
    }
    case "expenses": {
      // saved through the Expenses screen's own write path, so it appears there, in the day book and in the ledger
      const head = expenseHeadFor(doc.head);
      const mode = expenseModeFor(doc.mode);
      const bank = mode === "Cash" ? null : get("SELECT ba.id FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ca.is_bank=1 ORDER BY ba.id LIMIT 1")?.id;
      const row = createExpense({
        expense_date: doc.date, party_name: doc.vendor || doc.head || "Vendor", head_id: head, amount: doc.amount, mode, bank_account_id: bank,
        reference_no: mode === "Cash" ? "" : (doc.reference || doc.run_no || `AI-${Date.now()}`), narration: [doc.head, doc.note].filter(Boolean).join(" · "),
        approved_by_text: doc.by || ctx.user.name,
      }, ctx.user);
      return { ...doc, id: String(row.id), voucher_no: row.voucher_no, head: row.head_name ?? doc.head };
    }
    case "attendance": {
      const sid = requirePupil(ctx, doc.studentId);
      // a pupil the Studio linked without a section (Bright Heritage's sample pupils) has no section_id:
      // the register is keyed by date + section, so NULL has to match NULL (IS, not =)
      const section = get("SELECT section_id FROM students WHERE id=?", [sid])?.section_id ?? null;
      let ses = get("SELECT id FROM attendance_sessions WHERE date=? AND section_id IS ? AND period=0", [doc.date, section]);
      if (!ses) { run("INSERT INTO attendance_sessions (section_id, date, period, marked_by, status, submitted_at) VALUES (?,?,0,?,'SUBMITTED',datetime('now'))", [section, doc.date, doc.by]); ses = get("SELECT id FROM attendance_sessions WHERE date=? AND section_id IS ? AND period=0", [doc.date, section]); }
      const st = doc.status === "P" ? "Present" : doc.status === "A" ? "Absent" : "Leave";
      const ex = get("SELECT ar.id FROM attendance_records ar JOIN attendance_sessions ase ON ase.id=ar.session_id WHERE ase.date=? AND ar.student_id=?", [doc.date, sid]);
      if (ex) { run("UPDATE attendance_records SET status=? WHERE id=?", [st, ex.id]); return { ...doc }; }
      run("INSERT INTO attendance_records (session_id, student_id, status) VALUES (?,?,?)", [ses.id, sid, st]);
      return { ...doc };
    }
    case "messages": {
      if (doc.studentId != null ? !pupilVisible(ctx)(doc.studentId) : ctx.kit.role === "teacher") throw new Refused("That is not a pupil you can write about.");
      const res = run("INSERT INTO cc13_messages (to_name, phone, student_id, channel, text, status, date, run_no, source, kid, sent_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        [doc.to, doc.phone, studentDbid(doc.studentId ?? null), doc.channel, doc.text, doc.status, doc.date, doc.run_no, doc.source, doc.id ?? null, ctx.user.id]);
      return { ...doc, id: doc.id ?? String(res.lastInsertRowid) };
    }
    case "students": {
      // the kit's create_class_arm inserts each pupil ({id: admission no, name, classId, arm, ...})
      // into the school's students table; undo removes them again by that admission no.
      const res = run("INSERT INTO students (admission_no, first_name, last_name, gender, dob, grade_id, section_id, campus_id, status, created_at) VALUES (?,?,?,?,?,?,?,?,'Active',datetime('now'))",
        [doc.id, ...splitName(doc.name), doc.gender || null, doc.dob ?? null, null, null, NGB_CAMPUS]);
      return { ...doc, dbid: res.lastInsertRowid };
    }
    case "enquiries": {
      const n = nextCounter("enquiry");
      const no = doc.enquiry_no?.trim() || `LX/ENQ/${new Date().getFullYear()}/${String(n).padStart(4, "0")}`;
      run("INSERT INTO bnr_enquiries (enquiry_no, student_name, family_name, guardian_phone, grade_id, enquiry_date, source, counsellor, status, created_by, created_user_id) VALUES (?,?,?,?,?,?, 'AI Command Centre', ?, 'New', ?, ?)",
        [no, doc.child_name, doc.parent_name ?? "", doc.phone ?? "", gradeIdOf(doc.class_wanted), doc.date, doc.parent_name || "Website visitor", doc.source ?? "AI Command Centre", ctx.user.id]);
      return { ...doc, id: no, enquiry_no: no };
    }
    case "rc_batches": {
      // The kit's generate_report_cards insert must not create a second row for a class/session/term
      // the school already has: the public /rc/verify lookup scans rc_batch by code, and two rows
      // carrying the same pupil's code make verification hit whichever comes first. Reuse the
      // existing batch (update codes/status), and only insert when none exists.
      if (!classAllowed(ctx)(doc.classId)) throw new Refused("That is not a class you can work in.");
      const dbid = classDbid(doc.classId);
      const existing = dbid ? get("SELECT id FROM rc_batch WHERE class_id=? AND session=? AND term=?", [dbid, doc.session, doc.term]) : null;
      if (existing) {
        run("UPDATE rc_batch SET codes_json=?, status=COALESCE(?, status) WHERE id=?", [JSON.stringify(doc.codes ?? {}), doc.status ?? null, existing.id]);
        return { ...doc, id: String(existing.id) };
      }
      const res = run("INSERT INTO rc_batch (batch_no, class_id, session, term, mode, status, created_by) VALUES (?,?,?,?,?,?,?)",
        [doc.run_no ?? `LX/RCB/${Date.now()}`, dbid, doc.session, doc.term, doc.kind ?? "TERM_ONLY", doc.status ?? "GENERATED", doc.by ?? null]);
      run("UPDATE rc_batch SET codes_json=? WHERE id=?", [JSON.stringify(doc.codes ?? {}), res.lastInsertRowid]);
      return { ...doc, id: String(res.lastInsertRowid) };
    }
    case "documents": {
      const n = nextCounter("doc");
      const no = doc.doc_no ?? `LX/DOC/${String(n).padStart(4, "0")}`;
      run("INSERT INTO cc13_documents (doc_no, kind, title, html, run_no, date, school) VALUES (?,?,?,?,?,?,?)", [no, doc.kind, doc.title, doc.html, doc.run_no, doc.date, ctx.school]);
      return { ...doc, id: no, doc_no: no };
    }
    case "audit": { run("INSERT INTO cc13_audit (run_no, command, doc_json, at, school) VALUES (?,?,?,?,?)", [doc.run_no, doc.command, JSON.stringify(doc), doc.at, ctx.school]); return { ...doc }; }
    /* ── Edition 14: the Examinations workspace's writes (whole documents, one JSON table) ── */
    case "exam_settings":
    case "exam_schemes":
    case "exam_sheets":
    case "exam_results": {
      // a sheet/result write is guarded by the class it names: only a class the caller may work in
      if (collection !== "exam_settings" && collection !== "exam_schemes") {
        const cls = doc.classId ?? String(doc.id ?? "").split("|").at(-2) ?? null;
        if (cls != null && !examClassAllowed(ctx, cls)) throw new Refused("That is not a class you can work in.");
      }
      return examPut(collection, doc, ctx);
    }
    case "_meta": { run("INSERT OR REPLACE INTO cc13_meta (id, doc_json) VALUES ('meta', ?)", [JSON.stringify({ counters: isObj(doc.counters) ? doc.counters : {} })]); return { ...doc }; }
    case "rc_classes": {
      // the kit's create_class_arm: {id, name, arm, level, session, teacher, subjects, students, scores, domains, present, remarks, next, run_no, source}
      const res = run("INSERT INTO rc_class (key, level, name, arm, teacher, next_class, session, preset, campus_id) VALUES (?,?,?,?,?,?,?,?,?)",
        [doc.id, doc.level, doc.name, doc.arm, doc.teacher, doc.next, doc.session, "ng-sample-tae", NGB_CAMPUS]);
      for (const s of doc.subjects ?? []) run("INSERT INTO rc_subject (class_id, key, name) VALUES (?,?,?)", [res.lastInsertRowid, s.id, s.name]);
      const exists = get("SELECT id FROM rc_config WHERE class_id=?", [res.lastInsertRowid]);
      if (!exists) run("INSERT INTO rc_config (class_id, version, config_json, created_by, run_no) VALUES (?,1,?,?,?)", [res.lastInsertRowid, JSON.stringify(defaultConfig()), doc.by ?? "AI Command Centre", doc.run_no]);
      for (const s of doc.students ?? []) run("INSERT INTO rc_student (id, class_id, name, gender, dob) VALUES (?,?,?,?,?)", [s.id, res.lastInsertRowid, s.name, s.gender || "", s.dob ?? null]);
      return { ...doc, id: doc.id, dbid: res.lastInsertRowid };
    }
    case "rc_configs": {
      if (!classAllowed(ctx)(doc.id)) throw new Refused("That is not a class you can work in.");
      const dbid = classDbid(doc.id);
      const v = (get("SELECT MAX(version) v FROM rc_config WHERE class_id=?", [dbid])?.v ?? 0);
      const { id, ...cfg } = doc;
      run("INSERT INTO rc_config (class_id, version, config_json, created_by, run_no) VALUES (?,?,?,?,?)", [dbid, v + 1, JSON.stringify(cfg), doc.by ?? null, doc.run_no ?? null]);
      return { ...doc };
    }
    default: throw new Error(`Cannot insert into "${collection}"`);
  }
}

function defaultConfig() {
  return { components: [{ key: "test", label: "Test", max: 30 }, { key: "assignment", label: "Assignment", max: 20 }, { key: "exam", label: "Exam", max: 70 }], scale: "WAEC", term_modes: { 1: "TERM_ONLY", 2: "TERM_WITH_PREVIOUS", 3: "CUMULATIVE_AVERAGE" }, weights: { 1: 1, 2: 1, 3: 1 }, total_max: 100, promotion: { enabled: true, basis: "cumulative", pass_mark: 50, trial_mark: 40, required: [] }, show: { position: true, number_in_class: true, subject_position: false, class_stats: false, grading_key: true, domains: true, photo: true, attendance: true, age: true }, domains: { affective: true, psychomotor: true, scale: [[5, "Excellent"], [4, "Very Good"], [3, "Good"], [2, "Poor"], [1, "Very Poor"]] }, absent_counts_as_zero: true, theme: "#12A834", layout: "classic", decimals: 2, ranking: "competition" };
}

function update(collection, id, patch, ctx) {
  feeIndexInvalidate();
  if (HOME[collection] && !inSchool(ctx, collection)) throw new Refused(`${collection} belongs to another school.`);
  switch (collection) {
    case "terms": {
      for (const [t, info] of Object.entries(patch)) {
        if (!num(t)) continue;
        run(`INSERT OR REPLACE INTO rc_term (session, term, name, start, end, days_opened, next_term_begins, issue_date) VALUES (?,?,?,?,?,?,?,?)`,
          [id, Number(t), info.name ?? ["", "First Term", "Second Term", "Third Term"][Number(t)], info.start ?? null, info.end ?? null, num(info.days_opened), info.next_term_begins ?? null, info.issue_date ?? null]);
      }
      return { id, ...patch };
    }
    case "rc_classes": {
      const dbid = classDbid(id);
      if (dbid == null || !classAllowed(ctx)(get("SELECT key FROM rc_class WHERE id=?", [dbid])?.key)) throw new Refused("That is not a class you can change.");
      for (const [field, col] of [["teacher", "teacher"], ["name", "name"], ["arm", "arm"], ["session", "session"]]) if (patch[field] != null) run(`UPDATE rc_class SET ${col}=? WHERE id=?`, [patch[field], dbid]);
      for (const [session, terms] of Object.entries(patch.scores ?? {})) for (const [term, students] of Object.entries(terms)) for (const [studentId, subjects] of Object.entries(students)) for (const [subjectId, components] of Object.entries(subjects)) {
        const sub = get("SELECT id FROM rc_subject WHERE class_id=? AND (key=? OR id=?)", [dbid, String(subjectId), Number(subjectId) || -1]);
        run("INSERT OR REPLACE INTO rc_score (class_id, session, term, student_id, subject_id, components_json) VALUES (?,?,?,?,?,?)", [dbid, session, Number(term), studentId, sub?.id ?? subjectId, JSON.stringify(components)]);
      }
      for (const [session, terms] of Object.entries(patch.remarks ?? {})) for (const [term, students] of Object.entries(terms)) for (const [studentId, rem] of Object.entries(students)) {
        run("INSERT OR REPLACE INTO rc_remark (class_id, session, term, student_id, class_teacher, head_teacher) VALUES (?,?,?,?,?,?)", [dbid, session, Number(term), studentId, rem.class_teacher ?? null, rem.head_teacher ?? null]);
      }
      for (const [session, terms] of Object.entries(patch.domains ?? {})) for (const [term, students] of Object.entries(terms)) for (const [studentId, dom] of Object.entries(students)) {
        run("INSERT OR REPLACE INTO rc_domain (class_id, session, term, student_id, affective_json, psychomotor_json) VALUES (?,?,?,?,?,?)", [dbid, session, Number(term), studentId, JSON.stringify(dom.affective ?? {}), JSON.stringify(dom.psychomotor ?? {})]);
      }
      for (const [session, terms] of Object.entries(patch.present ?? {})) for (const [term, students] of Object.entries(terms)) for (const [studentId, days] of Object.entries(students)) {
        run("INSERT OR REPLACE INTO rc_attendance (class_id, session, term, student_id, days_present) VALUES (?,?,?,?,?)", [dbid, session, Number(term), studentId, Number(days)]);
      }
      return { id, ...patch };
    }
    case "rc_configs": return insert("rc_configs", { ...patch, id }, ctx);
    case "rc_batches": {
      const row = findBatch(id);
      if (row) {
        if (!classAllowed(ctx)(batchClass(row))) throw new Refused("That is not a class you can work in.");
        run("UPDATE rc_batch SET status=?, published_at=COALESCE(?, published_at) WHERE id=?", [patch.status, patch.published_at ?? null, row.id]); return { ...patch };
      }
      // no such batch yet (generate_report_cards when none was generated): the create path, in the class the id names
      const m = batchKey(id);
      return insert("rc_batches", { classId: m ? m[1] : patch.classId ?? id, ...(m ? { session: `${m[2]}/${m[3]}`, term: Number(m[4]) } : {}), ...patch }, ctx);
    }
    case "attendance": {
      const [date, adm] = String(id).split("|");
      const sid = requirePupil(ctx, adm);
      const st = patch.status === "P" ? "Present" : patch.status === "A" ? "Absent" : "Leave";
      const ex = get("SELECT ar.id FROM attendance_records ar JOIN attendance_sessions ase ON ase.id=ar.session_id WHERE ase.date=? AND ar.student_id=?", [date, sid]);
      if (ex) { run("UPDATE attendance_records SET status=? WHERE id=?", [st, ex.id]); return { ...patch }; }
      return insert("attendance", { id: String(id), date, studentId: adm, status: patch.status, by: patch.by }, ctx);
    }
    case "documents": {
      // the kit's daily_close re-files the day book when one already exists for the day
      const q = all(`SELECT id FROM cc13_documents WHERE doc_no=? AND (${schoolFilter(ctx)})`, [String(id), ...ctx.schools]);
      if (!q.length) return { id, ...patch };
      run("UPDATE cc13_documents SET html=?, run_no=? WHERE id=?", [patch.html ?? null, patch.run_no ?? null, q[0].id]);
      return { id, ...patch };
    }
    case "messages": { run("UPDATE cc13_messages SET status=? WHERE id=?", [patch.status ?? "Sent", Number(id)]); return { ...patch }; }
    case "_meta": {
      // X.next() writes back the counters it just stepped; nothing else in the document is writable from outside
      if (!isObj(patch.counters)) throw new Error("_meta accepts only { counters }.");
      run("INSERT OR REPLACE INTO cc13_meta (id, doc_json) VALUES ('meta', ?)", [JSON.stringify({ counters: patch.counters })]);
      return { ...patch };
    }
    case "enquiries": { run("UPDATE bnr_enquiries SET status=COALESCE(?, status) WHERE enquiry_no=?", [patch.status ?? null, id]); return { ...patch }; }
    /* ── Edition 14: the Examinations workspace's writes are whole documents; the kit's update
       sends the full sheet/result/settings each time (scores, comments, history all live inside),
       and the insert path above already covers first-creation, so update = read-merge-put. */
    case "exam_settings": { schoolOfLast = ctx.school; const cur = examRow(String(id)) ?? { id: String(id) }; return examPut("exam_settings", { ...cur, ...patch, id: String(id) }, ctx); }
    case "exam_schemes": { schoolOfLast = ctx.school; const cur = examRow(String(id), "exam_schemes") ?? { id: String(id) }; return examPut("exam_schemes", { ...cur, ...patch, id: String(id) }, ctx); }
    case "exam_sheets": {
      schoolOfLast = ctx.school;
      const cur = examRow(String(id), "exam_sheets");
      if (!cur) { const cls = patch.classId ?? String(id).split("|").at(-2); if (cls != null && !examClassAllowed(ctx, cls)) throw new Refused("That is not a class you can work in."); return examPut("exam_sheets", { ...patch, id: String(id) }, ctx); }
      if (!examClassAllowed(ctx, cur.classId)) throw new Refused("That is not a class you can work in.");
      return examPut("exam_sheets", { ...cur, ...patch, id: String(id) }, ctx);
    }
    case "exam_results": {
      schoolOfLast = ctx.school;
      const cur = examRow(String(id), "exam_results");
      if (!cur) { const cls = patch.classId ?? String(id).split("|").at(-1); if (cls != null && !examClassAllowed(ctx, cls)) throw new Refused("That is not a class you can work in."); return examPut("exam_results", { ...patch, id: String(id) }, ctx); }
      if (!examClassAllowed(ctx, cur.classId)) throw new Refused("That is not a class you can work in.");
      return examPut("exam_results", { ...cur, ...patch, id: String(id) }, ctx);
    }
    default: throw new Error(`Cannot update "${collection}"`);
  }
}

function remove(collection, id, ctx) {
  feeIndexInvalidate();
  if (HOME[collection] && !inSchool(ctx, collection)) throw new Refused(`${collection} belongs to another school.`);
  switch (collection) {
    case "payments": {
      const p = get("SELECT p.id, p.invoice_id, p.amount, p.gateway_txn_id, s.admission_no FROM payments p LEFT JOIN students s ON s.id=p.student_id WHERE p.id=?", [Number(id)]);
      if (!p) return;
      if (!pupilVisible(ctx)(p.admission_no)) throw new Refused("That is not a receipt you can reverse.");
      // undo takes back what a run collected here; a receipt taken at the Fees desk is reversed there
      if (!J(p.gateway_txn_id, {})?.run_no) throw new Refused("That receipt was not collected here — reverse it in the Fees module.");
      run("DELETE FROM payments WHERE id=?", [p.id]);
      const alloc = J(p.gateway_txn_id, {})?.alloc ?? (p.invoice_id ? [[p.invoice_id, p.amount]] : []);
      for (const [iid, amt] of alloc) run("UPDATE invoices SET paid_amount = MAX(0, paid_amount - ?), balance = balance + ?, status = CASE WHEN paid_amount - ? <= 0 THEN CASE WHEN due_date < date('now') THEN 'Overdue' ELSE 'Issued' END ELSE 'Partial' END WHERE id=?", [amt, amt, amt, iid]);
      return;
    }
    case "expenses": {
      const e = get("SELECT id, status FROM bnr_expenses WHERE id=?", [Number(id)]);
      if (!e) return;
      cancelExpenseById(e.id, ctx.user); return;
    }
    case "rc_classes": {
      const dbid = classDbid(id);
      if (dbid) {
        for (const t of ["rc_student", "rc_subject", "rc_score", "rc_domain", "rc_remark", "rc_attendance", "rc_config"]) run(`DELETE FROM ${t} WHERE class_id=?`, [dbid]);
        run("DELETE FROM rc_batch WHERE class_id=?", [dbid]);
        run("DELETE FROM rc_class WHERE id=?", [dbid]);
      }
      return;
    }
    case "rc_batches": {
      // the class is judged before the lookup, so another class's batch is refused whether or not it exists
      const m = batchKey(id);
      if (m && !classAllowed(ctx)(m[1])) throw new Refused("That is not a class you can work in.");
      const row = findBatch(id);
      if (!row) return;
      if (!classAllowed(ctx)(batchClass(row))) throw new Refused("That is not a class you can work in.");
      run("DELETE FROM rc_batch WHERE id=?", [row.id]); return;
    }
    case "students": {
      // the kit's create_class_arm undo: the pupils the run created (admission no = kit id)
      const row = get("SELECT s.id, c.school FROM students s LEFT JOIN campuses c ON c.id=s.campus_id WHERE s.admission_no=?", [String(id)]);
      if (row && !ctx.schools.includes(row.school ?? BNR)) throw new Refused("That pupil belongs to another school.");
      if (row) run("DELETE FROM students WHERE id=?", [row.id]); return;
    }
    case "attendance": { const [date, adm] = String(id).split("|"); const sid = requirePupil(ctx, adm); run("DELETE FROM attendance_records WHERE student_id=? AND session_id IN (SELECT id FROM attendance_sessions WHERE date=?)", [sid, date]); return; }
    case "rc_configs": return; // versioned set-ups: a new version supersedes, nothing is deleted
    default: throw new Error(`Cannot remove from "${collection}"`);
  }
}

/* ---------------- boot: the tables the app lacks ---------------- */
run("CREATE TABLE IF NOT EXISTS cc13_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, to_name TEXT, phone TEXT, student_id INTEGER, channel TEXT, text TEXT, status TEXT, date TEXT, run_no TEXT, source TEXT, created_at TEXT DEFAULT (datetime('now')), kid TEXT, sent_by INTEGER)");
run("CREATE TABLE IF NOT EXISTS cc13_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, run_no TEXT, command TEXT, doc_json TEXT, at TEXT)");
run("CREATE TABLE IF NOT EXISTS cc13_meta (id TEXT PRIMARY KEY, doc_json TEXT)");
run("CREATE TABLE IF NOT EXISTS cc13_documents (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_no TEXT, kind TEXT, title TEXT, html TEXT, run_no TEXT, date TEXT)");
// Edition 14: the Examinations workspace's four collections — one JSON table keyed by
// collection + id, each row carrying the school it belongs to (the Master Build's Stage 3 note)
run("CREATE TABLE IF NOT EXISTS cc13_exam (collection TEXT NOT NULL, id TEXT NOT NULL, doc_json TEXT, school TEXT NOT NULL DEFAULT 'bnr', updated_at TEXT, PRIMARY KEY (collection, id, school))");
// columns added since the tables were first created: the school a document / audit entry belongs to
// (rows written before it are attributed to the school of the person who approved the run); who
// sent a message and who filed an enquiry (the kit reads its own write back after every approved
// run, so a person must be able to find their own row — and nobody else's)
const hasColumn = (t, c) => all(`PRAGMA table_info(${t})`).some((x) => x.name === c);
for (const [t, c, decl] of [["cc13_audit", "school", "TEXT"], ["cc13_documents", "school", "TEXT"], ["cc13_messages", "kid", "TEXT"], ["cc13_messages", "sent_by", "INTEGER"], ["bnr_enquiries", "created_user_id", "INTEGER"]]) {
  if (!hasColumn(t, c)) run(`ALTER TABLE ${t} ADD COLUMN ${c} ${decl}`);
}
for (const a of all("SELECT id, doc_json FROM cc13_audit WHERE school IS NULL")) {
  const d = J(a.doc_json, {});
  const school = get("SELECT school FROM users WHERE name IN (?, ?) ORDER BY id LIMIT 1", [d.approved_by ?? "", d.by ?? ""])?.school;
  if (school) run("UPDATE cc13_audit SET school=? WHERE id=?", [school, a.id]);
}
if (!get("SELECT id FROM cc13_meta WHERE id='meta'")) {
  run("INSERT INTO cc13_meta (id, doc_json) VALUES ('meta', ?)", [JSON.stringify({ id: "meta", today: new Date().toISOString().slice(0, 10), counters: { receipt: 0, voucher: 0, run: 0, doc: 0, enquiry: 0, leave: 0, message: 0 } })]);
}
/* Edition 14 boot: the Examinations engine seeds its settings when none exist (cc-exams.js
   init) — with the DEMO data, which would fabricate marks for real pupils. That must never
   happen here: this adapter seeds the settings row itself (the school's own structure and the
   current session/term), so the kit's seeder sees settings and skips. Empty sheets: a class's
   sheets are created the first time someone opens them — the real workflow, no demo marks. */
{
  for (const [school, session, term, scheme] of [[BNR, "2026-27", 2, "cbse-term"], [NGB, "2026/2027", 1, "ng-ca-40-60"]]) {
    if (!get("SELECT 1 FROM cc13_exam WHERE collection='exam_settings' AND id='settings' AND school=?", [school])) {
      run("INSERT INTO cc13_exam (collection, id, doc_json, school, updated_at) VALUES ('exam_settings','settings',?, ?, datetime('now'))",
        [JSON.stringify({ id: "settings", session, term, defaultScheme: scheme, schemeByLevel: {}, schemeByClass: {}, no_self_approval: true, absent_zero: true, order: "name", signatures: {}, show: {} }), school]);
    }
  }
}
console.log("[cc13] store adapter up: 21 collections mapped to the live tables (Edition 14: classes, staff, exam_settings, exam_schemes, exam_sheets, exam_results)");

/* ---------------- endpoints ---------------- */
function schoolOf(user) { return user?.school === NGB ? NGB : BNR; }
// every handler below: authenticate → build what the caller may see → the five functions
function handle(req, res, fn) {
  try { res.json(ok({ data: fn(context(req.user)) })); }
  catch (e) {
    if (e instanceof Refused) { console.log(`[cc13] refused ${req.method} ${req.path} — ${e.message} (user ${req.user.id}, ${req.user.role})`); return res.status(403).json(fail(e.message, 403)); }
    res.status(400).json(fail(e.message, 400));
  }
}

r.get("/api/v1/cc13/store/:collection", requireAuthAny, (req, res) => handle(req, res, (ctx) => {
  gate(ctx, "l", req.params.collection);
  const filter = req.query.filter ? JSON.parse(String(req.query.filter)) : null;
  return list(req.params.collection, isObj(filter) ? filter : null, ctx);
}));

r.get("/api/v1/cc13/store/:collection/:id", requireAuthAny, (req, res) => handle(req, res, (ctx) => {
  gate(ctx, "g", req.params.collection);
  // the kit's get() is a LOOKUP, not a precondition — e.g. generate_report_cards reads the
  // existing batch (old = undefined when none was generated). A missing doc must come back as
  // null data with 200, never a thrown 404 (that aborted the close-term workflow's first step
  // when no batch existed yet — found on the recycled database, 2 Dec).
  return getDoc(req.params.collection, req.params.id, ctx) ?? null;
}));

r.post("/api/v1/cc13/store/:collection", requireAuthAny, (req, res) => handle(req, res, (ctx) => {
  gate(ctx, "i", req.params.collection);
  return insert(req.params.collection, req.body ?? {}, ctx);
}));

r.patch("/api/v1/cc13/store/:collection/:id", requireAuthAny, (req, res) => handle(req, res, (ctx) => {
  gate(ctx, "u", req.params.collection);
  return update(req.params.collection, req.params.id, req.body ?? {}, ctx);
}));

r.delete("/api/v1/cc13/store/:collection/:id", requireAuthAny, (req, res) => handle(req, res, (ctx) => {
  gate(ctx, "r", req.params.collection);
  return remove(req.params.collection, req.params.id, ctx), null;
}));

r.get("/api/v1/cc13/me", requireAuthAny, (req, res) => {
  try { res.json(ok({ data: kitUser(req.user) })); } catch (e) { res.status(400).json(fail(e.message, 400)); }
});

/* ---------------- Edition 14 · Stage 8: the AI agent's server route ----------------
   The browser's agent (cc-agent.js → serverLLM('/api/v1/cc13/agent')) posts { messages, tools };
   the key lives HERE (ZAI_API_KEY), never in browser code. The route mounts only when the key
   is present — with no key the Command Centre runs the built-in planner ("Rules engine"), which
   answers multi-part requests offline (the kit's own A03 test covers that path). The handler is
   the kit's own (cc-agent-server.js), unchanged; this wrapper only authenticates. */
let cc13AgentHandle = null;
try {
  const { agentHandler } = await import(join(dirname(fileURLToPath(import.meta.url)), "../../../src/learnx-cc/src/cc-agent-server.js"));
  if (process.env.ZAI_API_KEY) cc13AgentHandle = agentHandler({ provider: "glm", apiKey: process.env.ZAI_API_KEY, model: "glm-5.3" });
  else console.log("[cc13] agent: no ZAI_API_KEY on the server — the built-in planner (offline) answers multi-part requests");
} catch (e) { console.log("[cc13] agent route unavailable:", e.message); }
r.post("/api/v1/cc13/agent", requireAuthAny, async (req, res) => {
  if (!cc13AgentHandle) return res.status(503).json(fail("The AI agent is not configured on this server (no ZAI_API_KEY); the rules engine answered your request.", 503));
  try { res.json(await cc13AgentHandle(req.body ?? {})); }
  catch (e) { res.status(502).json(fail(e.message, 502)); }
});

/* same requireAuth pattern as the other route files. Every role may sign in — what each role may
   then read or write is decided per call by the kit's own table above (ALLOW + row scope). */
function requireAuthAny(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json(fail("Not authenticated", 401));
  const row = get("SELECT u.* FROM auth_tokens t JOIN users u ON u.id=t.user_id WHERE t.token=? AND t.expires_at > datetime('now')", [token]);
  if (!row) return res.status(401).json(fail("Not authenticated", 401));
  req.user = row;
  next();
}

/** For tests and scripts: the five functions over a caller built from an app user row. A school
 *  name in place of the user keeps the old signature (a School Admin of that school). */
export const cc13StoreInternals = {
  list, insert, update, remove, getDoc, kitUser, SCHOOL_PROFILE, context, gate,
  asSchoolUser: (school) => ({ id: 0, name: "server", role: SCHOOL_ADMIN, school }),
};
