// LearnX AI Command Centre — Edition 12 module (Prompts M42/M43, §E1–§E4): Academics · Nigeria.
// Nigerian schools inside the SAME command pipeline (READ answers; EXECUTE resolve → preview →
// approval → execute → verify → undo), on the Report Card Studio's SQLite tables:
//   • school_structure (READ): Early Childhood (Creche, Nursery 1–2, KG 1–2), Primary 1–6, JSS 1–3,
//     SSS 1–3 = 17 classes; every arm in use with pupils, class teacher and report card format;
//     the session's three terms (term calendar, days opened, next-term date).
//   • report_card_formats (READ): the 7 formats (term-only · with previous · cumulative · weighted),
//     each shown with a real pupil's figures (69.40 B3 · 75.00 A1 · 73.87 B2) and previewable.
//   • create_class_arm (EXECUTE): a new arm with class teacher, pupils, the level's default subjects
//     and a report card format; undo until scores are entered.
//   • set_term_calendar (EXECUTE): a term's dates — prints on every report card of that term.
//   • The school's own grading (configure_report_card: scale CUSTOM + bands) lives in rc-engine.js.
//   • Terms are per tenant now (rc_term), so the calendar a head teacher sets is what cards print.
//   • Routes: GET /rc/sample (a real pupil's card in any format, a draft — nothing is saved) ·
//     golden run12 (academics_v12, 26 utterances, gate ≥ 95%).
import { Router } from "express";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { all, get, run, ok, fail, requireAuth } from "../lib/db.js";
import { ccInternals } from "./commandCentre.js";
import { e6Internals } from "./commandCentre6.js";
import * as RC from "../lib/rc-engine.js";
import { e8Internals } from "./commandCentre8.js";
import { hash as pwdHash } from "../lib/crypto.js";
import { attachStudioToSchool, allowedCampusIds, isSuperAdmin, schoolOfUser } from "../lib/cc-schools.js";

const r = Router();
const HERE = dirname(fileURLToPath(import.meta.url));
const KIT_DIR = join(HERE, "..", "cc-kit");
const clean = (v) => String(v ?? "").trim();
const J = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const nowIso = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const { R8 } = e8Internals;
const TN = { 1: "First Term", 2: "Second Term", 3: "Third Term" };
const INTERPRETER12 = "local-rules@12.0";
const NGB_CAMPUS = 3;                       // Bright Heritage, Ibadan (lib/cc-schools.js)
const SAMPLE_PUPIL = "BH93168";             // the sample pupil behind the three supplied cards (KG 1-Gold)
const CC13 = (code, message, extra = {}, statusCode = 400) => Object.assign(new Error(message), { ccCode: code, extra, statusCode });

/* ============================== ng-structure (kit port: data only) ============================== */
/** Default subjects when a new class arm is created, by level (starting points a school edits). */
const LEVEL_SUBJECTS = {
  "Early Childhood": ["English Language", "Mathematics", "Bible Knowledge", "Social Habit", "Basic Science", "Speech Training", "Health Habit", "Rhymes", "Physical Health Education", "Colouring"],
  Primary: ["English Studies", "Mathematics", "Basic Science and Technology", "Social Studies", "Civic Education", "Christian Religious Studies", "Cultural and Creative Arts", "Physical and Health Education", "Yoruba Language", "Computer Studies", "Verbal Reasoning", "Quantitative Reasoning"],
  "Junior Secondary": ["English Studies", "Mathematics", "Basic Science", "Basic Technology", "Social Studies", "Civic Education", "Business Studies", "Computer Studies", "Yoruba Language"],
  "Senior Secondary": ["English Language", "Mathematics", "Civic Education", "Biology", "Physics", "Chemistry", "Economics", "Government", "Literature in English", "Agricultural Science", "Data Processing"],
};
/** The format a new class starts from, by level (every field stays editable). */
const LEVEL_PRESET = { "Early Childhood": "ng-sample-tae", Primary: "ng-primary-30-70", "Junior Secondary": "ng-jss-40-60", "Senior Secondary": "ng-jss-40-60" };
/** Short subject keys: first letters, unique within the class. */
function subjectIds(names) {
  const used = new Set();
  return names.map((name) => {
    const w = name.toLowerCase().replace(/[^a-z ]/g, "").split(" ").filter((x) => x && !["and", "of", "in"].includes(x));
    let id = (w.length > 1 ? w.map((x) => x[0]).join("") : w[0].slice(0, 3)).slice(0, 4);
    for (let i = 2; used.has(id); i++) id = id.slice(0, 3) + i;
    used.add(id); return { id, name };
  });
}
/** The report card formats Nigerian schools use, as LearnX produces them — the same three settings
 *  (assessment components, grading scale, how the term is calculated), picked one per term. */
const FORMATS = [
  { id: "first-term", term: 1, mode: "TERM_ONLY", title: "First Term · this term only",
    columns: "Subject · Test · Assignment · Exam · Total · Remark · Grade", when: "Every school, First Term. Continuous assessment and the exam for this term only.", matches: "Sample card 1 (First Term)" },
  { id: "second-term-with-first", term: 2, mode: "TERM_WITH_PREVIOUS", title: "Second Term · with the First Term total shown",
    columns: "Subject · 1st Term Total · Test · Assignment · Exam · 2nd Term Total · Remark · Grade", when: "Schools that grade Second Term on its own but print the First Term total for reference.", matches: "Sample card 2 (Second Term)" },
  { id: "second-term-only", term: 2, mode: "TERM_ONLY", title: "Second Term · this term only",
    columns: "Subject · Test · Assignment · Exam · Total · Remark · Grade", when: "Schools whose Second Term report is based solely on Second Term work." },
  { id: "second-term-cumulative", term: 2, mode: "CUMULATIVE_AVERAGE", title: "Second Term · cumulative (First + Second)",
    columns: "Subject · 1st Term Total · this term · 2nd Term Total · Cumulative average · Remark · Grade", when: "Schools that report a running result from the First and Second Terms." },
  { id: "third-term-cumulative", term: 3, mode: "CUMULATIVE_AVERAGE", title: "Third Term · cumulative end-of-session report",
    columns: "Subject · 1st Term Total · 2nd Term Total · Test · Assignment · Exam · 3rd Term Total · Cumulative · Remark · Grade", when: "The end-of-session report used for promotion: each subject averaged over the three terms, session average, position and promotion decision.", matches: "Sample card 3 (Third Term)" },
  { id: "third-term-only", term: 3, mode: "TERM_ONLY", title: "Third Term · this term only",
    columns: "Subject · Test · Assignment · Exam · Total · Remark · Grade", when: "Schools that issue a term-only Third Term card (often alongside a separate session report)." },
  { id: "weighted-session", term: 3, mode: "WEIGHTED", title: "Third Term · weighted session (e.g. 30/30/40)",
    columns: "Subject · 1st · 2nd · 3rd Term Totals · Weighted average · Remark · Grade", when: "Schools that weight the terms differently, e.g. Third Term counts 40%." },
];
const NEXT_CLASS = Object.fromEntries(R8.levels.flatMap((l) => l.classes).map((c, i, a) => [c, a[i + 1] ?? "Graduated"]));
const ALL_CLASSES = R8.levels.flatMap((l) => l.classes.map((c) => ({ name: c, level: l.group })));
const norm = (x) => String(x ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const fmtDate = (d) => { if (!d) return "—"; const [y, m, day] = d.split("-").map(Number); return `${day} ${MONTHS[m - 1].slice(0, m === 9 ? 4 : 3)} ${y}`; };
const weekdays = (a, b) => { let n = 0; for (let d = new Date(a + "T00:00:00Z"); d <= new Date(b + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) n++; return n; };
const titleCase = (s) => String(s).trim().replace(/\s+/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/ (And|Of|In|The|For) /g, (w) => w.toLowerCase());
/** "primary 4", "Pry 4", "JSS1" → { name: 'Primary 4', level: 'Primary' }; an arm may follow ("Primary 4-A", "KG 2 Gold"). */
export function parseClassName(ref) {
  const m = String(ref ?? "").trim().match(/^(creche|nursery|kg|primary|pry|jss|js|sss|ss)\s*-?\s*(\d)?\s*(?:-|\s)?\s*([a-z]+)?$/i);
  if (!m) return null;
  const lv = { creche: "Creche", nursery: "Nursery", kg: "KG", primary: "Primary", pry: "Primary", jss: "JSS", js: "JSS", sss: "SSS", ss: "SSS" }[m[1].toLowerCase()];
  const name = lv === "Creche" ? "Creche" : `${lv} ${m[2] ?? ""}`.trim();
  const hit = ALL_CLASSES.find((c) => c.name === name); if (!hit) return null;
  return { ...hit, arm: m[3] ? (m[3].length <= 2 ? m[3].toUpperCase() : titleCase(m[3])) : null };
}
// "Current" is a matter of dates, never of name order (the kit's rule took the last name): a later
// session whose calendar is not dated yet — set up ahead of time, or only half-set — must not become
// the session the structure opens on, nor the session a new class arm or an undated term lands in.
const termCovers = (row, day) => !!row?.start && row.start <= day && (!row.end || day <= row.end);
const currentSession = () => {
  const S = R8.terms; const keys = Object.keys(S).sort(); const day = new Date().toISOString().slice(0, 10);
  return keys.find((s) => [1, 2, 3].some((t) => termCovers(S[s]?.[t], day)))       // the session whose term contains today
    ?? [...keys].reverse().find((s) => [1, 2, 3].some((t) => S[s]?.[t]?.start))   // else the latest session that has a dated term
    ?? keys.at(-1);                                                               // else the last by name (nothing is dated)
};
const campusIdsOf = (runRow) => { try { return JSON.parse(runRow?.campus_ids ?? "[]").map(Number); } catch { return []; } };
const ngClasses = (ids) => R8.classes().filter((c) => ids.includes(Number(c.campus_id)));
const ensureNg = (ids) => { if (!ids.includes(NGB_CAMPUS) && !ngClasses(ids).length) throw CC13("CC-PERMISSION", "Nigerian school structure and report cards are set up for Bright Heritage. Choose that school (campus) first.", { who_can: null }, 403); };
const shortName = () => R8.school.name.split(" ").slice(0, 2).join(" ");
function visibleClasses13(user) {
  const list = R8.classes().filter((row) => Number(row.campus_id ?? NGB_CAMPUS) === NGB_CAMPUS).map((row) => R8.cls(row.id));
  return user.role === "Teacher" ? list.filter((c) => c.teacher_user_id === user.id) : list;
}

/* ============================== definitions (kit mirror, permission-mapped) ============================== */
const PERM_ROLES13 = { "results.view": ["School Admin", "Principal", "Teacher"], "results.config": ["School Admin", "Principal"] };
const KIT13_FILES = ["school_structure", "report_card_formats", "create_class_arm", "set_term_calendar"];
const KIT13_DEFS = KIT13_FILES.map((n) => JSON.parse(readFileSync(join(KIT_DIR, "registry", `${n}.json`), "utf-8")));
const PRODUCT13_DEFS = KIT13_DEFS.map((d) => ({
  name: d.name, version: d.version, module: d.module, action_class: d.action_class,
  description: d.description, required_permission: PERM_ROLES13[d.permission] ?? null,
  editable: d.preview?.editable ?? [], locked: d.preview?.locked ?? [], material: d.preview?.material ?? [],
  examples: d.examples ?? [], connector: d.connector, kit: true,
  scope: d.scope ?? "aggregate", kit_scope: d.scope ?? "aggregate", approval: d.approval ?? {}, verify: d.verify ?? [], undo: d.undo ?? null,
  schools: ["ngb"],   // Edition 12 (§E6): Bright Heritage's commands — the Super Admin sees them across schools
}));

/* ============================== the four commands on the product pipeline ============================== */
const E13_EXECUTE = {
  async school_structure({ runRow }) {
    const ids = campusIdsOf(runRow); ensureNg(ids);
    const classes = ngClasses(ids).map((c) => R8.cls(c.id));
    const rows = []; const tree = [];
    for (const lv of R8.levels) {
      const node = { group: lv.group, note: lv.note, classes: [] };
      for (const name of lv.classes) {
        const arms = classes.filter((c) => c.name === name);
        node.classes.push({ name, arms: arms.map((c) => ({ id: c.dbid, arm: c.arm, students: c.students.length, teacher: c.teacher, format: R8.config(c).name, session: c.session })) });
        if (arms.length) for (const c of arms) rows.push({ level: lv.group, class: name, arm: c.arm, students: c.students.length, class_teacher: c.teacher, report_card: R8.config(c).name, status: "In use" });
        else rows.push({ level: lv.group, class: name, arm: "—", students: "", class_teacher: "", report_card: RC.PRESETS[LEVEL_PRESET[lv.group]].name + " (default)", status: "Not set up yet" });
      }
      tree.push(node);
    }
    const s = currentSession(); const T = R8.terms[s]; const now = new Date().toISOString().slice(0, 10);
    // a session whose term rows carry no dates yet (a calendar half-set then undone) must not
    // crash the structure — the current term falls back to the first term with a start date
    const cur = [1, 2, 3].find((t) => T[t]?.start && T[t].start <= now && (!T[t].end || now <= T[t].end))
      ?? [1, 2, 3].find((t) => T[t]?.start) ?? 1;
    const inUse = rows.filter((x) => x.status === "In use");
    const nxt = T[cur === 3 ? 1 : cur + 1];
    return { status: 200, response: { kind: "STRUCTURE",
      headline: { label: `${R8.school.name} · school structure`, display: `${R8.levels.length} levels · ${ALL_CLASSES.length} classes · ${inUse.length} arms in use` },
      summary: `${shortName()} runs ${R8.levels.map((l) => l.group).join(", ")} (${ALL_CLASSES.length} classes); ${inUse.length} class arm${inUse.length === 1 ? " is" : "s are"} set up, with ${inUse.reduce((n, x) => n + x.students, 0)} pupils. Session ${s}: ${TN[cur]} runs ${fmtDate(T[cur].start)} – ${fmtDate(T[cur].end)}.`,
      insights: [
        "Three terms per session. Each term has its own report card; a school chooses per term whether it is term-only or cumulative.",
        "Exams outside school: BECE at the end of JSS 3; WASSCE / NECO SSCE at the end of SSS 3.",
        T[cur].next_term_begins ? `${TN[cur]} cards will print "Next term begins ${fmtDate(T[cur].next_term_begins)}"${T[cur].days_opened ? ` and "Days school opened ${T[cur].days_opened}"` : ""}.` : `${TN[cur]}: the next-term date is not set yet — it prints on every card. Say "next term begins …" to set it.`,
      ],
      columns: ["level", "class", "arm", "students", "class_teacher", "report_card", "status"], table: rows,
      structure: { levels: tree, sessions: R8.terms, current: { session: s, term: cur } },
      lineage: { source: `Results · ${R8.school.name} · school structure`, filters: {}, as_of: nowIso() },
      follow_ups: ["Show the report card formats", "Create Primary 4-A with class teacher Mrs. Ngozi Eze", `Set ${TN[cur === 3 ? 1 : cur + 1].toLowerCase()} ${s} to begin ${fmtDate(nxt?.start)}`] } };
  },
  async report_card_formats({ runRow, args }) {
    const a = args ?? {}; const ids = campusIdsOf(runRow); ensureNg(ids);
    const classes = ngClasses(ids).map((c) => R8.cls(c.id));
    const cls = a.class_ref ? R8.findClass(a.class_ref) : classes.find((c) => c.students.some((s) => s.id === SAMPLE_PUPIL)) ?? classes[0];
    if (!cls) throw CC13("CC-RECORD-NOT-FOUND", 'No class is set up yet. Create one first ("create KG 1-Gold …").', { field: "class_ref" }, 404);
    const st = cls.students.find((s) => s.id === SAMPLE_PUPIL) ?? cls.students[0];
    const cfg = R8.config(cls);
    const list = FORMATS.filter((f) => !a.term || f.term === Number(a.term)).map((f) => {
      const res = R8.compute(cls, cls.session, f.term, f.mode); const x = res.rows.find((y) => y.student.id === st.id);
      return { ...f, mode_label: RC.TERM_MODES[f.mode], in_use: cfg.term_modes[f.term] === f.mode, example: x?.average != null ? `${x.average.toFixed(2)}% · ${x.grade} ${x.remark}` : "scores incomplete", preview: { class_id: cls.dbid, term: f.term, mode: f.mode, student: st.id } };
    });
    return { status: 200, response: { kind: "FORMATS",
      headline: { label: `Report card formats · shown with ${st.name}'s real figures (${cls.arm})`, display: `${list.length} formats` },
      summary: `Every format is the same three settings — assessment components (${cfg.components.map((c) => `${c.label} ${c.max}`).join(", ")} here), the grading scale (${RC.scaleOf(cfg).name}) and how each term is calculated. ${cls.arm} uses: ${[1, 2, 3].map((t) => `${TN[t]} — ${RC.TERM_MODES[cfg.term_modes[t]].toLowerCase()}`).join("; ")}.`,
      insights: [
        "The three sample cards from the Africa team are reproduced exactly: First Term 69.40 / B3, Second Term 75.00 / A1, Third Term cumulative 73.87 / B2.",
        'Second and Third Term can each be term-only or cumulative. Choose per class: "make KG 1 second term cumulative".',
        "Any format can be previewed with real figures before it is used; nothing changes until the set-up is approved.",
      ],
      columns: ["format", "term", "columns_on_the_card", "when_to_use", "example", "in_use"],
      table: list.map((f) => ({ format: f.title, term: TN[f.term], columns_on_the_card: f.columns, when_to_use: f.when, example: f.example, in_use: f.in_use ? "Yes" : "" })),
      formats: list, rc: { class_id: cls.dbid, session: cls.session, term: list[0]?.term ?? 1, mode: list[0]?.mode, student: st.id }, student_card: true,
      lineage: { source: `Results · ${cls.arm} · Report Card Studio`, filters: { class: cls.arm }, as_of: nowIso() },
      follow_ups: [`Make ${cls.name} second term cumulative`, `Generate third term cumulative report cards for ${cls.name}`, `How is the ${cls.name} report card calculated?`] } };
  },

  /* ── writes ── */
  async create_class_arm({ req, runRow, args }) {
    const A = resolve13("create_class_arm", args ?? {}, req.user, runRow);
    const dbid = run("INSERT INTO rc_class (key, level, name, arm, teacher, next_class, session, preset, campus_id) VALUES (?,?,?,?,?,?,?,?,?)",
      [A.class_id, A.level, A.class_name, A.arm, A.teacher, NEXT_CLASS[A.class_name] ?? null, A.session, A.preset, NGB_CAMPUS]).lastInsertRowid;
    for (const s of A.subjects) run("INSERT INTO rc_subject (class_id, key, name) VALUES (?,?,?)", [dbid, s.id, s.name]);
    run("INSERT INTO rc_config (class_id, version, config_json, created_by, run_no) VALUES (?,1,?,?,?)", [dbid, JSON.stringify(structuredClone(RC.PRESETS[A.preset])), req.user.name, runRow.run_no]);
    A.students.forEach((name, i) => run("INSERT INTO rc_student (id, class_id, name) VALUES (?,?,?)", [`${A.code}/${String(i + 1).padStart(3, "0")}`, dbid, name]));
    ccInternals.proofAppend(runRow.id, "SAVING", { module: "Results", record: A.arm, by: req.user.name, note: "class arm + subjects + the level's report card format; scores start empty" });
    return { status: 200, response: { class: A.arm, class_key: A.class_id, level: A.level, session: A.session, pupils: A.students.length, subjects: A.subjects.length, class_teacher: A.teacher, report_card: A.preset_name },
      record_refs: [{ entity_type: "rc_class", entity_id: Number(dbid), action: "CREATED", label: `${A.arm} · ${A.level}` }],
      effects: [`${A.arm} created with ${A.students.length} pupils and ${A.subjects.length} subjects`, `${A.subjects.length} default ${A.level} subjects · report card format: ${A.preset_name}`, "Scores start empty for all three terms"],
      undo: "class arm removed (until scores are entered)" };
  },
  async set_term_calendar({ req, runRow, args }) {
    const A = resolve13("set_term_calendar", args ?? {}, req.user, runRow);
    run("UPDATE rc_term SET start=?, end=?, days_opened=?, next_term_begins=? WHERE session=? AND term=?", [A.next.start ?? null, A.next.end ?? null, A.next.days_opened ?? null, A.next.next_term_begins ?? null, A.session, A.term]);
    ccInternals.proofAppend(runRow.id, "SAVING", { module: "Results", record: `${TN[A.term]} ${A.session}`, by: req.user.name, note: "term calendar — prints on every report card of the term" });
    const termRowId = get("SELECT rowid x FROM rc_term WHERE session=? AND term=?", [A.session, A.term])?.x ?? null;
    return { status: 200, response: { term: A.term, session: A.session, before: A.before, calendar: A.next },
      record_refs: [{ entity_type: "rc_term", entity_id: termRowId, action: "UPDATED", label: `${TN[A.term]} ${A.session}` }],
      effects: [`${TN[A.term]} ${A.session}: ${fmtDate(A.next.start)} – ${fmtDate(A.next.end)}${A.next.next_term_begins ? `; next term begins ${fmtDate(A.next.next_term_begins)}` : ""}`, "The dates print on every report card generated for this term from now on"],
      undo: "previous term dates restored" };
  },
};

const E13_PREVIEW = {
  async create_class_arm({ req, runRow, args, sha: shaFn }) {
    const A = resolve13("create_class_arm", args ?? {}, req.user, runRow);
    const n = A.students.length;
    const pupilRows = A.students.map((s, i) => ({ no: i + 1, pupil: s, admission_no: `${A.code}/${String(i + 1).padStart(3, "0")}` }));
    const fields = [
      { name: "class_name", label: "Class", value: A.arm, source: "typed/spoken", editable: false },
      { name: "arm", label: "Arm", value: A.arm_name, source: "typed/spoken", editable: true },
      { name: "level", label: "Level", value: A.level, source: "the Nigerian structure", editable: false },
      { name: "session", label: "Session", value: A.session, source: "the current session", editable: false },
      { name: "teacher", label: "Class teacher", value: A.teacher ?? "Not assigned yet", source: "typed/spoken", editable: true },
      { name: "preset", label: "Report card format", value: A.preset_name, source: "the level's default", editable: true },
      { name: "promotes_to", label: "Promotes to", value: NEXT_CLASS[A.class_name] ?? "—", source: "the Nigerian structure", editable: false },
      { name: "students", label: "Pupils", value: n ? `${n} — ${A.students.join(", ")}` : "0 — add them now or later", source: "typed/spoken", editable: true },
      { name: "subjects", label: "Subjects", value: `${A.subjects.length} — ${A.subjects.map((s) => s.name).join(", ")}`, source: `the ${A.level} list`, editable: true },
    ];
    const model = { function: "create_class_arm", type: "ops", title: `New class arm · ${A.arm}`, sub: `${R8.school.name} · ${A.level} · session ${A.session}`,
      fields: ["class", "arm", "level", "session", "class_teacher", "report_card", "promotes_to", "pupils", "subjects"],
      labels: { class: "Class", arm: "Arm", level: "Level", session: "Session", class_teacher: "Class teacher", report_card: "Report card format", promotes_to: "Promotes to", pupils: "Pupils", subjects: "Subjects" },
      class: A.class_name, arm: A.arm, level: A.level, session: A.session, class_teacher: A.teacher ?? "Not assigned yet", report_card: A.preset_name, promotes_to: NEXT_CLASS[A.class_name], pupils: String(n), subjects: `${A.subjects.length} — the ${A.level} list (editable)`,
      table: n ? { columns: ["no", "pupil", "admission_no"], rows: pupilRows } : null, rows: n ? pupilRows : [], columns: n ? ["no", "pupil", "admission_no"] : [],
      note: `Subjects: ${A.subjects.map((s) => s.name).join(" · ")}. The format, subjects and grading can be changed later in Report Card Studio. Scores start empty for all three terms.`,
      editable: ["arm", "teacher", "preset", "students", "subjects"], edit_labels: { arm: "Arm", teacher: "Class teacher", preset: "Report card format", students: "Pupils", subjects: "Subjects" } };
    const warnings = [!A.teacher ? "No class teacher named — remarks and the class teacher's view need one." : null, !n ? "No pupils yet — add them now or later." : null].filter(Boolean);
    return { function: "create_class_arm", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)), fields, warnings,
      effects: [`${A.arm} appears in Report Card Studio and the school structure`, `${A.subjects.length} subjects · ${n} pupil${n === 1 ? "" : "s"} · ${A.preset_name}`], valid: true, errors: [], model };
  },
  async set_term_calendar({ req, runRow, args, sha: shaFn }) {
    const A = resolve13("set_term_calendar", args ?? {}, req.user, runRow);
    const F = [["start", "Term begins", fmtDate], ["end", "Term ends", fmtDate], ["days_opened", "Days school opened (prints on cards)", (v) => v ?? "—"], ["next_term_begins", "Next term begins (prints on cards)", fmtDate]];
    const rows = F.map(([k, l, f]) => ({ item: l, now: f(A.before[k]), new: f(A.next[k]), changed: A.before[k] !== A.next[k] ? "changed" : "" }));
    const errors = []; const warnings = [];
    if (A.next.start && A.next.end && A.next.end < A.next.start) errors.push("The term ends before it begins.");
    if (A.next.end && A.next.next_term_begins && A.next.next_term_begins <= A.next.end) errors.push('"Next term begins" must be after the term ends.');
    // Many Nigerian schools count attendance twice a day (morning and afternoon), so "days opened" can be up to twice the weekdays.
    const wd = A.next.start && A.next.end ? weekdays(A.next.start, A.next.end) : null;
    if (wd && A.next.days_opened > 2 * wd) errors.push(`${A.next.days_opened} is more than twice the ${wd} weekdays in the term.`);
    else if (wd && A.next.days_opened > wd && A.next.days_opened !== A.before.days_opened) warnings.push(`${A.next.days_opened} is more than the ${wd} weekdays in the term — right if attendance is marked twice a day.`);
    if (A.next.start && A.next.end && !A.next.days_opened) warnings.push(`Days school opened is not set; the term has ${weekdays(A.next.start, A.next.end)} weekdays before holidays.`);
    const cards = all("SELECT id FROM rc_batch WHERE session=? AND term=? AND status='PUBLISHED'", [A.session, A.term]).length;
    if (cards) warnings.push(`${cards} published batch${cards === 1 ? "" : "es"} for this term keep the dates they were printed with; regenerate to print the new dates.`);
    const changed = rows.filter((x) => x.changed).length;
    const fields = [{ name: "term", label: "Term", value: `${TN[A.term]} ${A.session}`, source: "typed/spoken", editable: false },
      ...F.map(([k, l, f]) => ({ name: k, label: l.replace(" (prints on cards)", ""), value: `${f(A.before[k])} → ${f(A.next[k])}`, source: "typed/spoken", editable: true }))];
    const model = { function: "set_term_calendar", type: "ops", title: `Term calendar · ${TN[A.term]} ${A.session}`, sub: `${R8.school.name} · prints on every ${TN[A.term]} report card`,
      fields: [], table: { columns: ["item", "now", "new", "changed"], rows }, rows, columns: ["item", "now", "new", "changed"],
      note: 'Attendance percentages on cards use "Days school opened"', editable: ["start", "end", "days_opened", "next_term_begins"],
      edit_labels: { start: "Term begins", end: "Term ends", days_opened: "Days school opened", next_term_begins: "Next term begins" } };
    return { function: "set_term_calendar", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)), fields, warnings,
      effects: [`${changed} item${changed === 1 ? "" : "s"} change for ${TN[A.term]} ${A.session}`, 'Attendance percentages on cards use "Days school opened"'], valid: !errors.length, errors, model };
  },
};

/** resolve(): kit args → product args (the kit's ed12-adapters resolve, verbatim rules). */
function resolve13(fn, a, user, runRow) {
  // The Super Admin may reach Bright Heritage from any scope: resolve against the campuses they are allowed, not only the one chosen.
  const scopeIds = campusIdsOf(runRow);
  const ids = scopeIds.includes(NGB_CAMPUS) ? scopeIds : [...scopeIds, ...(allowedCampusIds(user).includes(NGB_CAMPUS) ? [NGB_CAMPUS] : [])];
  ensureNg(ids);
  if (fn === "create_class_arm") {
    const p = parseClassName(a.class_name ?? a.class_ref);
    if (!p) throw CC13("CC-RECORD-NOT-FOUND", `"${a.class_name ?? a.class_ref}" is not a class in the Nigerian structure.`, { field: "class_name", suggestions: ALL_CLASSES.filter((c) => /Primary|JSS 1|SSS 1|KG/.test(c.name)).slice(0, 8).map((c) => ({ value: c.name, label: `${c.name} (${c.level})` })) }, 404);
    const armName = a.arm ? (String(a.arm).length <= 2 ? String(a.arm).toUpperCase() : titleCase(a.arm)) : p.arm ?? "A";
    const arm = `${p.name}-${armName}`;
    const code = `BH/${p.name.split(" ")[0][0]}${p.name.split(" ")[1] ?? ""}${armName.slice(0, 3)}`.toUpperCase();
    const id = norm(arm).replace(/^(.*?)(\d)(.*)$/, "$1$2-$3");
    if (R8.classes().some((c) => norm(c.arm) === norm(arm))) throw CC13("CC-VALIDATION", `${arm} already exists.`, { field: "arm" }, 422);
    const preset = a.preset ?? LEVEL_PRESET[p.level];
    const subjects = subjectIds((a.subjects?.length ? a.subjects : LEVEL_SUBJECTS[p.level]).map(titleCase));
    const session = a.session ?? currentSession();
    const students = (a.students ?? []).map((x) => titleCase(x)).filter(Boolean);
    return { ...a, code, class_name: p.name, level: p.level, arm_name: armName, arm, class_id: id, preset, preset_name: RC.PRESETS[preset].name, subjects, session, students, teacher: a.teacher ? titleCase(a.teacher).replace(/^(Mr|Mrs|Ms|Miss|Dr)\b\.?/, "$1.") : null, label: `New class arm · ${arm}` };
  }
  if (fn === "set_term_calendar") {
    const session = a.session ?? currentSession(); const T = R8.terms[session];
    if (!T) throw CC13("CC-RECORD-NOT-FOUND", `Session ${session} is not set up.`, { field: "session", suggestions: Object.keys(R8.terms).map((s) => ({ value: s, label: s })) }, 404);
    if (![1, 2, 3].includes(Number(a.term))) throw CC13("CC-VALIDATION", "Which term?", { field: "term", suggestions: [1, 2, 3].map((t) => ({ value: t, label: TN[t] })) }, 422);
    const term = Number(a.term);
    const before = { ...T[term] }; const next = { ...before };
    for (const k of ["start", "end", "days_opened", "next_term_begins"]) if (a[k] != null && a[k] !== "") next[k] = k === "days_opened" ? Number(a[k]) : String(a[k]);
    if (a.start && !a.end && term < 3 && before.end && before.end < a.start) next.end = null;
    return { ...a, term, session, before, next, label: `Term calendar · ${TN[term]} ${session}` };
  }
  return a;
}

async function e13Undo({ req, runRow }) {
  // the Canvas sends an Idempotency-Key on preview/approve, which stores a run-level row AFTER the
  // step's own row: prefer the step row (it carries `before` / `class_key`), else the run-level one
  const ex = get("SELECT response_json FROM cc_execution WHERE run_id=? AND step_id IS NOT NULL ORDER BY id DESC LIMIT 1", [runRow.id])
    ?? get("SELECT response_json FROM cc_execution WHERE run_id=? ORDER BY id DESC LIMIT 1", [runRow.id]);
  const body = J(ex?.response_json, {});
  if (runRow.function_name === "create_class_arm") {
    const cls = body?.class_key ? R8.cls(body.class_key) : null;
    if (!cls) return { undone: true, note: "Class arm already removed" };
    // "has scores" = at least one component value; empty shells (a score entered then undone) don't count
    const has = Object.values(cls.scores[cls.session] ?? {}).some((t) => Object.values(t).some((subs) => Object.values(subs).some((c) => c && typeof c === "object" && Object.keys(c).length)));
    if (has) throw CC13("CC-UNDO-BLOCKED", `${cls.arm} already has scores; remove them before removing the class.`, {}, 409);
    for (const t of ["rc_student", "rc_subject", "rc_config"]) run(`DELETE FROM ${t} WHERE class_id=?`, [cls.dbid]);
    run("DELETE FROM rc_class WHERE id=?", [cls.dbid]);
    return { undone: true, note: `${cls.arm} removed`, effects: [`${cls.arm} removed`] };
  }
  if (runRow.function_name === "set_term_calendar") {
    const b = body?.before; if (!b) return null;
    run("UPDATE rc_term SET start=?, end=?, days_opened=?, next_term_begins=? WHERE session=? AND term=?", [b.start ?? null, b.end ?? null, b.days_opened ?? null, b.next_term_begins ?? null, body.session, body.term]);
    return { undone: true, note: "Previous term dates restored", effects: ["Previous term dates restored"] };
  }
  return null;
}

/* ============================== the interpreter (kit interpreter.js, Edition 12 block) ============================== */
/** Academics · Nigeria phrasings. Runs FIRST in the chain (before interpret8 and the ops rules). */
export function interpret13(text, ctx = {}) {
  const raw = String(text ?? "");
  const t = raw.toLowerCase();
  const call = (fn, args, missing = [], extra = {}) => ({ kind: "call", fn, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null && v !== "")), missing, ...extra });
  const ngc = raw.match(/\b(creche|nursery|kg|primary|pry|jss|js|sss|ss)\s*-?\s*(\d)\s*-?\s*([a-z]+)?\b/i);
  const ngClass = ngc ? (() => { const lv = { kg: "KG", primary: "Primary", pry: "Primary", jss: "JSS", js: "JSS", sss: "SSS", ss: "SSS", nursery: "Nursery", creche: "Creche" }[ngc[1].toLowerCase()]; const arm = ngc[3] && !/^(report|first|second|third|term|result|broadsheet|maths?|english|exam|test|scores?|class|for|and|the|in|on|to|at|with|from|by|as|is|of|report|card|cards|set|setup|use|scores?)$/i.test(ngc[3]) ? `-${ngc[3].length <= 2 ? ngc[3].toUpperCase() : ngc[3][0].toUpperCase() + ngc[3].slice(1).toLowerCase()}` : ""; return `${lv} ${ngc[2]}${arm}`; })() : undefined;
  const termN = /first term|1st term|term 1(?!\d)|term one/.test(t) ? 1 : /second term|2nd term|term 2(?!\d)|term two/.test(t) ? 2 : /third term|3rd term|term 3(?!\d)|term three|end of (the )?session|session report/.test(t) ? 3 : undefined;
  if (/school structure|class structure|levels? and classes|(which|what|list|show)( all)?( the| our)? (classes|levels|class arms|arms)\b|class arms\b/.test(t) && !/fee|due|attendance|timetable/.test(t)) return call("school_structure", {});
  if (/report ?card (formats?|templates?|types?|layouts?|samples?|options)|(which|what) (report ?card )?formats?|sample report ?cards?|types? of report ?cards?|formats? (of|for) (the )?report ?cards?/.test(t)) return call("report_card_formats", { term: termN, class_ref: ngClass });
  if (ngc && /\b(create|add|open|new|start|set ?up)\b/.test(t) && !/report ?card|grading|components?|scores?|marks|remarks?|photo|rate|exam/.test(t) && /\b(class|arm|section|with|pupils?|students?|teacher)\b|^(create|add|open|start|set ?up)\b/.test(t)) {
    const teacher = raw.match(/(?:class teacher|form teacher|teacher)\s*(?:is|:|=)?\s*((?:Mr|Mrs|Miss|Ms|Dr)\.?\s+[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/)?.[1];
    const list = raw.match(/(?:pupils?|students?|children)\s*(?::|are|-)?\s*(.+)$/i)?.[1];
    const students = list ? list.split(/\s*,\s*|\s+and\s+/).map((x) => x.replace(/[.;]+$/, "").trim()).filter((x) => /^[A-Z][a-z]+(\s[A-Z][a-z'-]+){1,2}$/.test(x)) : undefined;
    const armWord = raw.match(/\barm\s+([A-Za-z]{1,8})\b(?!\s*-?\d)/i)?.[1];
    const cn = ngClass ?? raw.match(/\b((?:creche|nursery|kg|primary|jss|sss)\s*\d?)/i)?.[1];
    const preset = /40 ?\/ ?60/.test(t) ? "ng-jss-40-60" : /30 ?\/ ?70/.test(t) ? "ng-primary-30-70" : /test.*assignment.*exam/.test(t) ? "ng-sample-tae" : undefined;
    return call("create_class_arm", { class_name: cn, arm: armWord, teacher, students: students?.length ? students : undefined, preset }, cn ? [] : ["class_name"]);
  }
  if (/(term|session) (calendar|dates?)|next term (begins|starts|resumes)|resumption|days? (school )?opened|days of school|term (begins|starts|ends|closes)|\b(begins?|starts?|resumes?|ends?|closes?)\b( on)? \d{1,2}(st|nd|rd|th)? [a-z]{3,9} 20\d\d/.test(t) && (termN || /next term|days/.test(t)) && !/exam|holiday|event|ptm|meeting/.test(t)) {
    const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const iso = (d, mo, y) => `${y}-${String(MON[mo.slice(0, 3)]).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const DATE = String.raw`(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(20\d\d)`;
    let rest = t; const out = {};
    const nx = rest.match(new RegExp(String.raw`next term (?:begins|starts|resumes|resumption)?\s*(?:on|is|:)?\s*` + DATE)); if (nx) { out.next_term_begins = iso(nx[1], nx[2], nx[3]); rest = rest.replace(nx[0], " "); }
    const st = rest.match(new RegExp(String.raw`(?:begins?|starts?|opens?|resumes?|from)\s*(?:on|:)?\s*` + DATE)); if (st) { out.start = iso(st[1], st[2], st[3]); rest = rest.replace(st[0], " "); }
    const en = rest.match(new RegExp(String.raw`(?:ends?|closes?|to|until|till)\s*(?:on|:)?\s*` + DATE)); if (en) out.end = iso(en[1], en[2], en[3]);
    const dy = t.match(/(\d{2,3})\s*days|days (?:school )?opened\b.*?(?:to|is|=|:|as)\s*(\d{2,3})\b/); if (dy) out.days_opened = Number(dy[1] ?? dy[2]);
    const ses = t.match(/(20\d\d)\s*\/\s*(20\d\d)/);
    return call("set_term_calendar", { term: termN, session: ses ? `${ses[1]}/${ses[2]}` : undefined, ...out }, termN ? [] : ["term"]);
  }
  return null;
}

/* ============================== routes ============================== */
/** A real pupil's card in any format — a draft preview, nothing is saved (the format gallery). */
r.get("/rc/sample", requireAuth(), (req, res) => {
  if (req.user.role === "Parent") return res.status(403).json(fail("Sample report cards are for school staff.", 403));
  if (!isSuperAdmin(req.user) && schoolOfUser(req.user) !== "ngb") return res.status(403).json(fail("You cannot open that class.", 403));
  const q = req.query ?? {};
  const list = visibleClasses13(req.user);
  const cls = list.find((c) => String(c.dbid) === String(q.class_id ?? "") || c.id === q.class_id) ?? list[0];
  if (!cls) return res.status(404).json(fail("No class is set up yet. Create one first.", 404));
  const term = Number(q.term ?? 1); const mode = q.mode && RC.TERM_MODES[q.mode] ? q.mode : undefined;
  const computed = R8.compute(cls, cls.session, term, mode);
  const sid = clean(q.student) || cls.students.find((s) => s.id === SAMPLE_PUPIL)?.id || cls.students[0]?.id;
  const rows = computed.rows.filter((x) => x.student.id === sid);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `inline; filename="${cls.arm}-${TN[term]}-sample.html"`);
  res.send(RC.renderCards(computed, rows, R8.config(cls), R8.school, R8.terms[cls.session]?.[term], { draft: true }));
});

/* ============================== golden runner v12 (academics_v12: 26 utterances, gate ≥ 95%) ============================== */
r.post("/api/v1/cc/kit/golden/run12", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const ctx = { today: req.body?.anchor || "2026-11-17", context: { lastResultSet: { type: "students", ids: ["s-main-1"] }, lastChannel: "WHATSAPP" } };
  const lines = readFileSync(join(KIT_DIR, "golden", "academics_v12.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const interpret = ccInternals.e6xInterpret?.() ?? ((t, c) => e6Internals.interpret6(t, c));
  const lc = (v) => (typeof v === "string" ? v.toLowerCase() : v);
  const normList = (x) => JSON.stringify([...(x ?? [])].map((y) => (y && typeof y === "object" ? y.student_ref ?? JSON.stringify(y) : y)));
  const failures = []; let exact = 0;
  for (const g of lines) {
    const rr = interpret(g.utterance, ctx) ?? { kind: "unknown" }; const x = g.expect ?? {}; const bad = [];
    if (rr.kind !== "call" || rr.fn !== x.function) bad.push(`fn ${rr.fn ?? rr.kind} ≠ ${x.function}`);
    else for (const [k, v] of Object.entries(x.args ?? {})) {
      const got = (rr.args ?? {})[k];
      if (v === null) { if (got !== undefined && got !== null) bad.push(`${k} should be asked, got ${JSON.stringify(got)}`); else if (!(rr.missing ?? []).includes(k)) bad.push(`${k} not flagged missing`); continue; }
      if (Array.isArray(v)) { if (normList(got) !== normList(v)) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`); continue; }
      if (typeof v === "object" ? JSON.stringify(got) !== JSON.stringify(v) : lc(got) !== lc(v)) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`);
    }
    if (!bad.length) exact++; else failures.push({ id: g.id, utterance: g.utterance, problems: bad.join("; ") });
  }
  const rate = exact / lines.length;
  res.json(ok({ interpreter: INTERPRETER12, packs: [{ pack: "academics_v12", total: lines.length, exact, rate: +((exact / lines.length) * 100).toFixed(1) }],
    total: lines.length, exact, rate: +(rate * 100).toFixed(1), gate: { required: ">= 95%", passed: rate >= 0.95 }, failures }));
});

/* ============================== boot: the Studio belongs to Bright Heritage; the head teacher demo account ============================== */
function demoUser13(email, name, role) {
  let u = get("SELECT * FROM users WHERE email=?", [email]);
  if (!u) { run(`INSERT INTO users (name, email, password_hash, role, branch, status) VALUES (?,?,?,?, 'All HQ', 'Active')`, [name, email, pwdHash("demo123"), role]); u = get("SELECT * FROM users WHERE email=?", [email]); }
  return u;
}
export const e13Internals = { defs: PRODUCT13_DEFS, E13_FNS: KIT13_FILES, E13_READ_FNS: ["school_structure", "report_card_formats"], E13_WRITE_FNS: ["create_class_arm", "set_term_calendar"], preview: E13_PREVIEW, execute: E13_EXECUTE, undo: e13Undo, interpret13, resolve13 };
ccInternals.e13 = e13Internals;
try {
  const moved = attachStudioToSchool();
  const head = demoUser13("funmilayo.adebayo@brightheritage.example", "Mrs. Funmilayo Adebayo", "Principal");
  run("UPDATE users SET school='ngb' WHERE email LIKE '%@brightheritage.example' AND school<>'ngb'");
  const kg = R8.cls("kg1-gold");
  const r1 = R8.compute(kg, "2025/2026", 1).rows.find((x) => x.student.id === SAMPLE_PUPIL);
  if (r1?.term_total !== 694 || r1?.average !== 69.4) throw new Error(`anchor mismatch: ${r1?.term_total}/${r1?.average}`);
  console.log(`[cc13] Edition 12 layer up: ${PRODUCT13_DEFS.length} definitions · Studio classes attached to Bright Heritage (${moved}) · head teacher ${head.email} · anchors verified (694 · 69.40 · B3)`);
} catch (e) { console.error("[cc13] boot:", e.message); }

export default r;
