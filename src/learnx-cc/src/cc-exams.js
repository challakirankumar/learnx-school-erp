// LearnX · Examinations engine — board templates, marking schemes, grading, unified score sheets, review workflow,
// results, broadsheet, promotion, publishing and report cards. Zero dependencies; works on the same 5-function store.
//
//   const ex = createExams({ store, user, today });  await ex.init();
//   await ex.sheetsFor('8-B')                         → every sheet of the class for the active session/term, with progress
//   await ex.view(sheetId)                            → the unified grid: students × parts, live total and grade
//   await ex.save(sheetId, { scores, comments, general })  → validated, saved, history recorded
//   await ex.submit(id) · ex.approve(id) · ex.returnSheet(id, note) · ex.approveAllReady({ classId })
//   await ex.readiness('8-B') → ex.calculate('8-B') → ex.broadsheet('8-B') → ex.publish('8-B') → ex.prepareCards('8-B')
//
// Scores for a Nigerian class with a report-card set-up (rc_classes) are read from and written to that record, so
// the Report Card Studio, the chat commands and this workspace always show the same numbers.
import { computeTerm, checks as rcChecks, renderCards, renderBroadsheet, cardCodes, SCALES, PRESETS, promotionOf, ordinal } from './cc-reportcards.js';
import { NEXT_CLASS } from './cc-ng-data.js';
import { sha256 } from './cc-hash.js';
import { esc, fmtDate } from './cc-docs.js';
import { writeXlsx, readTable, writeZip, toCsv } from './cc-xlsx.js';

// ── Grading scales and board templates ───────────────────────────────────────────────────────────────────────
export const GRADE_SCALES = {
  CBSE8: { name: 'CBSE 8-point (A1–E)', bands: [['A1', 91, 'Outstanding'], ['A2', 81, 'Excellent'], ['B1', 71, 'Very Good'], ['B2', 61, 'Good'], ['C1', 51, 'Above Average'], ['C2', 41, 'Average'], ['D', 33, 'Pass'], ['E', 0, 'Needs Improvement']] },
  ICSE: { name: 'ICSE (A+–E)', bands: [['A+', 90, 'Outstanding'], ['A', 75, 'Excellent'], ['B', 60, 'Very Good'], ['C', 45, 'Good'], ['D', 35, 'Pass'], ['E', 0, 'Needs Improvement']] },
  STATE: { name: 'State board (Distinction–Fail)', bands: [['O', 75, 'Distinction'], ['I', 60, 'First Class'], ['II', 45, 'Second Class'], ['P', 35, 'Pass'], ['F', 0, 'Fail']] },
  IGCSE: { name: 'Cambridge (A*–U)', bands: [['A*', 90, 'Outstanding'], ['A', 80, 'Excellent'], ['B', 70, 'Very Good'], ['C', 60, 'Good'], ['D', 50, 'Satisfactory'], ['E', 40, 'Pass'], ['U', 0, 'Ungraded']] },
  WAEC: SCALES.WAEC, PRIMARY_AF: SCALES.PRIMARY_AF, EARLY_YEARS: SCALES.EARLY_YEARS,
};
export const TRAIT_SCALE = [[5, 'Excellent'], [4, 'Very Good'], [3, 'Good'], [2, 'Fair'], [1, 'Poor']];
const NG_TRAITS = { affective: { title: 'Affective Areas', items: [['punctuality', 'Punctuality'], ['neatness', 'Neatness'], ['politeness', 'Politeness'], ['attentiveness', 'Attentiveness'], ['honesty', 'Honesty']] }, psychomotor: { title: 'Psychomotor Skills', items: [['handwriting', 'Handwriting'], ['sports', 'Sports & Games'], ['creativity', 'Creative Arts']] } };
const RC_TRAITS = { affective: { title: 'Affective Areas', items: [['honesty', 'Honesty'], ['leadership', 'Leadership'], ['punctuality', 'Punctuality'], ['cleanliness', 'Cleanliness'], ['attentiveness', 'Attentiveness']] }, psychomotor: { title: 'Psychomotor Skills', items: [['maturity', 'Maturity'], ['attendance', 'Attendance'], ['politeness', 'Politeness']] } };
const CBSE_TRAITS = { affective: { title: 'Co-scholastic Areas', items: [['work_education', 'Work Education'], ['art_education', 'Art Education'], ['health_pe', 'Health & Physical Ed.']] }, psychomotor: { title: 'Discipline & Values', items: [['discipline', 'Discipline'], ['punctuality', 'Punctuality'], ['neatness', 'Neatness'], ['politeness', 'Politeness']] } };
const C = (key, label, max, short = label) => ({ key, label, max, short });

/** Board templates. Every one can be copied and edited (parts, maximums, grading, pass mark, final term). */
export const SCHEMES = [
  { id: 'cbse-term', board: 'CBSE', region: 'IN', name: 'CBSE · PT 10 · Notebook 5 · Enrichment 5 · Term exam 80', level_hint: 'Classes 6–10', components: [C('pt', 'Periodic Test', 10, 'PT'), C('nb', 'Notebook', 5, 'NB'), C('se', 'Subject Enrichment', 5, 'SE'), C('exam', 'Term Exam', 80, 'Exam')], scale: 'CBSE8', pass_mark: 33, trial_mark: 28, final_term: 2, terms: 2, term_modes: { 1: 'TERM_ONLY', 2: 'TERM_WITH_PREVIOUS' }, traits: CBSE_TRAITS, head: 'Principal' },
  { id: 'cbse-ia20', board: 'CBSE', region: 'IN', name: 'CBSE Class 9–10 · Internal 20 · Board-pattern exam 80', level_hint: 'Classes 9–10', components: [C('ia', 'Internal Assessment', 20, 'IA'), C('exam', 'Exam', 80, 'Exam')], scale: 'CBSE8', pass_mark: 33, trial_mark: 28, final_term: 2, terms: 2, term_modes: { 1: 'TERM_ONLY', 2: 'TERM_WITH_PREVIOUS' }, traits: CBSE_TRAITS, head: 'Principal' },
  { id: 'icse', board: 'ICSE', region: 'IN', name: 'ICSE · Internal 20 · Exam 80', level_hint: 'Classes 1–10', components: [C('internal', 'Internal', 20, 'Int'), C('exam', 'Exam', 80, 'Exam')], scale: 'ICSE', pass_mark: 35, trial_mark: 30, final_term: 2, terms: 2, term_modes: { 1: 'TERM_ONLY', 2: 'TERM_WITH_PREVIOUS' }, traits: CBSE_TRAITS, head: 'Principal' },
  { id: 'state', board: 'State Board', region: 'IN', name: 'State Board · Internal 20 · Written 80', level_hint: 'Classes 1–10', components: [C('internal', 'Internal', 20, 'Int'), C('written', 'Written', 80, 'Written')], scale: 'STATE', pass_mark: 35, trial_mark: 30, final_term: 2, terms: 2, term_modes: { 1: 'TERM_ONLY', 2: 'TERM_WITH_PREVIOUS' }, traits: CBSE_TRAITS, head: 'Principal' },
  { id: 'igcse', board: 'Cambridge', region: 'INTL', name: 'Cambridge · Coursework 30 · Exam 70', level_hint: 'IGCSE / Checkpoint', components: [C('cw', 'Coursework', 30, 'CW'), C('exam', 'Exam', 70, 'Exam')], scale: 'IGCSE', pass_mark: 40, trial_mark: 35, final_term: 3, terms: 3, traits: CBSE_TRAITS, head: 'Principal' },
  { id: 'ng-ca-40-60', board: 'Nigeria', region: 'NG', name: 'Nigeria · CA1 20 · CA2 20 · Exam 60', level_hint: 'JSS / SSS', components: [C('ca1', '1st CA', 20, 'CA1'), C('ca2', '2nd CA', 20, 'CA2'), C('exam', 'Exam', 60, 'Exam')], scale: 'WAEC', pass_mark: 50, trial_mark: 40, final_term: 3, terms: 3, traits: NG_TRAITS, head: 'Principal' },
  { id: 'ng-ate', board: 'Nigeria', region: 'NG', name: 'Nigeria · Assignment 10 · Test 30 · Exam 60', level_hint: 'Primary / JSS — the one-screen layout teachers asked for', components: [C('assignment', 'Assignment', 10, 'Assign.'), C('test', 'Test', 30, 'Test'), C('exam', 'Exam', 60, 'Exam')], scale: 'WAEC', pass_mark: 50, trial_mark: 40, final_term: 3, terms: 3, traits: NG_TRAITS, head: 'Head Teacher' },
  { id: 'ng-primary', board: 'Nigeria', region: 'NG', name: 'Nigeria Primary · CA1 15 · CA2 15 · Exam 70', level_hint: 'Primary 1–6', components: [C('ca1', '1st CA', 15, 'CA1'), C('ca2', '2nd CA', 15, 'CA2'), C('exam', 'Exam', 70, 'Exam')], scale: 'PRIMARY_AF', pass_mark: 50, trial_mark: 40, final_term: 3, terms: 3, traits: NG_TRAITS, head: 'Head Teacher' },
];

const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const TERMWORD = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };
export const STATUS = { draft: 'Draft', submitted: 'Submitted', approved: 'Approved', returned: 'Returned', empty: 'Not started' };
const sheetId = (session, term, classId, subjectId) => `${session}|${term}|${classId}|${subjectId}`;
const GENERAL = '_general';

export function createExams({ store, user, today = null }) {
  let school = null; let settings = null; let TODAY = today; const rcCache = new Map();
  const isAdmin = () => ['super_admin', 'head'].includes(user?.role);

  async function init() {
    school = (await store.list('school'))[0] ?? { name: 'School', theme: '#1F4FA8' };
    TODAY ??= (await store.get('_meta', 'meta'))?.today ?? new Date().toISOString().slice(0, 10);
    settings = await store.get('exam_settings', 'settings');
    if (!settings) { await seedExams(store, school, TODAY); settings = await store.get('exam_settings', 'settings'); }
    return api;
  }
  const setUser = u => { user = u; };
  const rc = async id => (await store.get('rc_classes', id));

  // ── schemes ─────────────────────────────────────────────────────────────────
  async function schemes() {
    const custom = await store.list('exam_schemes');
    const fromRc = (await store.list('rc_configs')).map(c => ({ id: `rc:${c.id}`, board: 'Report Card Studio', region: 'NG', name: `${c.name} (this class's report-card set-up)`, components: c.components.map(k => ({ ...k, short: k.short ?? k.label })), scale: c.scale, custom_scale: c.custom_scale, pass_mark: c.promotion?.pass_mark ?? 50, trial_mark: c.promotion?.trial_mark ?? 40, final_term: 3, terms: 3, term_modes: c.term_modes, weights: c.weights, traits: RC_TRAITS, head: 'Head Teacher', rc: c, cap: c.total_max }));
    return [...SCHEMES, ...custom, ...fromRc];
  }
  async function schemeFor(classId) {
    const all = await schemes(); const cls = await store.get('classes', classId);
    const id = settings.schemeByClass?.[classId] ?? (all.some(s => s.id === `rc:${classId}`) ? `rc:${classId}` : settings.schemeByLevel?.[cls?.level] ?? settings.defaultScheme);
    return all.find(s => s.id === id) ?? all[0];
  }
  async function setScheme(target, schemeId, { custom = null } = {}) {
    if (!isAdmin()) throw new Error('Only the head or an administrator can change the marking scheme.');
    let id = schemeId;
    if (custom) { const total = custom.components.reduce((s, c) => s + Number(c.max), 0); if (total !== 100) throw new Error(`The parts add up to ${total}; they must add up to 100.`); id = custom.id ?? `custom-${(await store.list('exam_schemes')).length + 1}`; await store.insert('exam_schemes', { ...custom, id, board: custom.board ?? 'Custom', region: school.country ?? '' }); }
    const all = await schemes(); if (!all.some(s => s.id === id)) throw new Error('Unknown marking scheme.');
    const classes = await store.list('classes'); const targets = target === 'all' ? classes : classes.filter(c => c.id === target || c.level === target || c.grade === target);
    if (!targets.length) throw new Error(`No class matches “${target}”.`);
    const locked = []; for (const c of targets) { const sh = await store.list('exam_sheets', s => s.classId === c.id && s.session === settings.session && s.term === settings.term && s.subjectId !== GENERAL && hasAny(s)); if (sh.length) locked.push(c.name); }
    const map = { ...(settings.schemeByClass ?? {}) }; for (const c of targets) map[c.id] = id;
    settings = await store.update('exam_settings', 'settings', { schemeByClass: map });
    return { scheme: all.find(s => s.id === id), classes: targets.map(c => c.name), warning: locked.length ? `${locked.join(', ')} already ${locked.length > 1 ? 'have' : 'has'} scores this term; parts that no longer exist are kept but not counted.` : null };
  }
  function cfgOf(sc) {
    const base = sc.rc ? structuredClone(sc.rc) : {};
    return { ...base, name: sc.name, components: sc.components, total_max: sc.cap ?? 100, decimals: 2, ranking: 'competition', scale: sc.rc ? base.scale : 'CUSTOM', custom_scale: sc.rc ? base.custom_scale : (GRADE_SCALES[sc.scale] ?? sc.custom_scale ?? GRADE_SCALES.WAEC),
      term_modes: sc.term_modes ?? { 1: 'TERM_ONLY', 2: 'TERM_ONLY', 3: 'CUMULATIVE_AVERAGE' }, weights: sc.weights ?? { 1: 1, 2: 1, 3: 1 },
      show: { position: true, number_in_class: true, subject_position: true, class_stats: true, grading_key: true, domains: true, photo: true, attendance: true, age: true, ...(base.show ?? {}), ...(settings.show ?? {}) },
      domains: { affective: true, psychomotor: true, scale: TRAIT_SCALE, lists: sc.traits ?? NG_TRAITS },
      promotion: { enabled: true, basis: 'cumulative', pass_mark: sc.pass_mark ?? 50, trial_mark: sc.trial_mark ?? 40, required: base.promotion?.required ?? [] },
      absent_counts_as_zero: settings.absent_zero ?? true, theme: base.theme ?? school.theme, labels: { head: sc.head ?? (school.country === 'IN' ? 'Principal' : 'Head Teacher') } };
  }

  // ── classes, students, term information ─────────────────────────────────────
  async function classes() {
    const all = await store.list('classes');
    if (isAdmin() || user.role === 'accountant') return all;
    if (user.role === 'teacher') return all.filter(c => user.classIds?.includes(c.id) || c.class_teacher === user.name);
    return [];
  }
  const nameOf = c => /^\d+$/.test(String(c.grade)) ? `Grade ${c.grade}` : c.grade;
  async function studentsOf(classId) {
    const R = await rc(classId); const order = settings.order ?? 'name';
    let list = R ? R.students.map(s => ({ ...s })) : await store.list('students', s => s.classId === classId && (s.status ?? 'Active') === 'Active');
    const gen = await store.list('students', s => s.classId === classId); const by = Object.fromEntries(gen.map(s => [s.id, s]));
    list = list.map(s => ({ id: s.id, name: s.name, gender: s.gender, dob: s.dob, admission_no: s.admission_no ?? by[s.id]?.admission_no ?? s.id, roll_no: s.roll_no ?? by[s.id]?.roll_no ?? null, photo: s.photo ?? null }));
    const key = { name: s => s.name, roll: s => String(s.roll_no ?? 999).padStart(4, '0'), admission: s => s.admission_no }[order] ?? (s => s.name);
    return list.sort((a, b) => key(a).localeCompare(key(b), undefined, { numeric: true }));
  }
  async function termInfo(session = settings.session, term = settings.term) { const T = await store.get('terms', session); return { ...(T?.[term] ?? {}), name: T?.[term]?.name ?? TERMWORD[term] }; }
  async function setTermInfo(patch, session = settings.session, term = settings.term) {
    if (!isAdmin()) throw new Error('Only the head or an administrator can change term information.');
    const T = await store.get('terms', session); const cur = T?.[term] ?? {};
    for (const k of ['start', 'end', 'issue_date', 'next_term_begins']) if (patch[k] && !/^\d{4}-\d{2}-\d{2}$/.test(patch[k])) throw new Error(`${k.replace(/_/g, ' ')} must be a date.`);
    if (patch.days_opened != null && patch.days_opened !== '' && !(Number(patch.days_opened) > 0 && Number(patch.days_opened) < 200)) throw new Error('Days school opened must be between 1 and 199.');
    if (patch.fees_notice && patch.fees_notice.length > 2000) throw new Error('Fees notice is limited to 2000 characters.');
    const next = { ...cur, ...patch, days_opened: patch.days_opened === '' ? null : patch.days_opened != null ? Number(patch.days_opened) : cur.days_opened };
    if (T) await store.update('terms', session, { [term]: next }); else await store.insert('terms', { id: session, [term]: next });
    return next;
  }
  /** Which session/term a class is in. A Nigerian class whose report-card record belongs to another session (e.g. last
   *  session's KG 1-Gold) opens on its own session and latest term with marks, unless a term/session is named. */
  async function context(s = {}, classId = null) {
    let session = s.session ?? null, term = s.term != null ? Number(s.term) : null;
    if (classId && !s.session) { const R = await rc(classId); if (R && R.session && R.session !== settings.session) { session = R.session; if (term == null) term = [3, 2, 1].find(t => Object.keys(R.scores?.[R.session]?.[t] ?? {}).length) ?? 1; } }
    return { session: session ?? settings.session, term: term ?? Number(settings.term) };
  }
  const sessions = async () => (await store.list('terms')).map(t => t.id).sort();

  // ── sheets ──────────────────────────────────────────────────────────────────
  function hasAny(s) { return Object.values(s.scores ?? {}).some(r => Object.keys(r ?? {}).length) || Object.keys(s.general ?? {}).length; }
  async function teacherFor(cls, subjectId) {
    const users = await store.list('users', u => u.role === 'teacher');
    const sub = users.find(u => u.subjects?.includes(subjectId) && u.classIds?.includes(cls.id)); if (sub) return sub.name;
    if (subjectId === GENERAL) return cls.class_teacher;
    const subj = cls.subjects.find(s => s.id === subjectId)?.name;
    const staff = (await store.list('staff', s => (s.subjects ?? []).includes(subj))).sort((a, b) => a.id.localeCompare(b.id));
    return staff.length ? staff[(Number(String(cls.grade).replace(/\D/g, '')) + cls.section.charCodeAt(0)) % staff.length].name : cls.class_teacher;
  }
  async function ensureSheets(classId, ctx) {
    const cls = await store.get('classes', classId); if (!cls) throw new Error(`Unknown class ${classId}.`);
    const out = [];
    for (const sub of [...cls.subjects, { id: GENERAL, name: 'General sheet' }]) {
      const id = sheetId(ctx.session, ctx.term, classId, sub.id);
      let s = await store.get('exam_sheets', id);
      if (!s) s = await store.insert('exam_sheets', { id, session: ctx.session, term: ctx.term, classId, subjectId: sub.id, subject: sub.name, kind: sub.id === GENERAL ? 'general' : 'subject', status: 'draft', revision: 0, scores: {}, comments: {}, general: {}, teacher: await teacherFor(cls, sub.id), history: [], updated_at: null, updated_by: null });
      out.push(s);
    }
    return out;
  }
  async function readScores(sheet) {
    const R = await rc(sheet.classId); if (!R) return sheet;
    const S = R.scores?.[sheet.session]?.[sheet.term] ?? {};
    if (sheet.kind === 'subject') return { ...sheet, scores: Object.fromEntries(Object.entries(S).map(([sid, row]) => [sid, row?.[sheet.subjectId] ?? {}]).filter(([, r]) => Object.keys(r).length)) };
    const P = R.present?.[sheet.session]?.[sheet.term] ?? {}, D = R.domains?.[sheet.session]?.[sheet.term] ?? {}, M = R.remarks?.[sheet.session]?.[sheet.term] ?? {};
    const general = {}; for (const st of R.students) { const g = {}; if (P[st.id] != null) g.days_present = P[st.id]; if (D[st.id]) g.traits = { ...(D[st.id].affective ?? {}), ...(D[st.id].psychomotor ?? {}) }; if (M[st.id]?.class_teacher) g.ct_comment = M[st.id].class_teacher; if (M[st.id]?.head_teacher) g.principal_comment = M[st.id].head_teacher; if (Object.keys(g).length) general[st.id] = g; }
    return { ...sheet, general: { ...general, ...Object.fromEntries(Object.entries(sheet.general ?? {}).map(([k, v]) => [k, { ...(general[k] ?? {}), ...v }])) } };
  }
  async function writeScores(sheet, scheme) {
    const R = await rc(sheet.classId); if (!R) return;
    const scores = structuredClone(R.scores ?? {}); const T = ((scores[sheet.session] ??= {})[sheet.term] ??= {});
    if (sheet.kind === 'subject') { for (const st of R.students) { const row = sheet.scores[st.id]; if (row && Object.keys(row).length) (T[st.id] ??= {})[sheet.subjectId] = { ...row }; else if (T[st.id]) delete T[st.id][sheet.subjectId]; } return store.update('rc_classes', R.id, { scores }); }
    const present = structuredClone(R.present ?? {}), domains = structuredClone(R.domains ?? {}), remarks = structuredClone(R.remarks ?? {});
    const P = ((present[sheet.session] ??= {})[sheet.term] ??= {}), D = ((domains[sheet.session] ??= {})[sheet.term] ??= {}), M = ((remarks[sheet.session] ??= {})[sheet.term] ??= {});
    const lists = scheme.traits ?? RC_TRAITS;
    for (const [sid, g] of Object.entries(sheet.general)) {
      if (g.days_present != null) P[sid] = g.days_present; else delete P[sid];
      if (g.traits) D[sid] = { affective: Object.fromEntries(lists.affective.items.map(([k]) => [k, g.traits[k]]).filter(x => x[1] != null)), psychomotor: Object.fromEntries(lists.psychomotor.items.map(([k]) => [k, g.traits[k]]).filter(x => x[1] != null)) };
      M[sid] = { ...(M[sid] ?? {}), class_teacher: g.ct_comment ?? '', head_teacher: g.principal_comment ?? '' };
    }
    return store.update('rc_classes', R.id, { present, domains, remarks });
  }
  async function getSheet(id) { const s = await store.get('exam_sheets', id); if (!s) throw new Error('That sheet does not exist.'); return readScores(s); }

  function progressOf(sheet, scheme, students, termDays) {
    if (sheet.kind === 'general') {
      const items = (scheme.traits?.affective.items.length ?? 0) + (scheme.traits?.psychomotor.items.length ?? 0) + 2;
      let done = 0; for (const st of students) { const g = sheet.general[st.id] ?? {}; done += Object.values(g.traits ?? {}).filter(v => v != null && v !== '').length + (g.days_present != null || g.days_present_ex ? 1 : 0) + (g.ct_comment ? 1 : 0); }
      return { done, total: students.length * items, pct: students.length ? Math.round(done * 100 / (students.length * items)) : 0 };
    }
    let done = 0, total = 0;
    for (const st of students) { const row = sheet.scores[st.id] ?? {}; if (Object.values(row).includes('EX')) continue; for (const c of scheme.components) { total++; if (row[c.key] != null && row[c.key] !== '') done++; } }
    return { done, total, pct: total ? Math.round(done * 100 / total) : 0 };
  }
  function canEdit(sheet, cls) {
    if (['submitted', 'approved'].includes(sheet.status)) return false;
    if (isAdmin()) return true;
    if (user.role !== 'teacher') return false;
    if (sheet.kind === 'general') return cls.class_teacher === user.name || user.classIds?.includes(cls.id) && !user.subjects;
    return sheet.teacher === user.name || (user.classIds?.includes(cls.id) && (!user.subjects || user.subjects.includes(sheet.subjectId)));
  }
  const canApprove = sheet => isAdmin() && !(settings.no_self_approval && sheet.submitted_by === user.name && user.role !== 'super_admin');

  async function sheetsFor(classId, s = {}) {
    const ctx = await context(s, classId); const cls = await store.get('classes', classId); const scheme = await schemeFor(classId);
    const students = await studentsOf(classId); const list = await ensureSheets(classId, ctx);
    const out = []; for (const raw of list) { const sh = await readScores(raw); out.push({ id: sh.id, subject: sh.subject, subjectId: sh.subjectId, kind: sh.kind, status: sh.status, revision: sh.revision, teacher: sh.teacher, updated_at: sh.updated_at, progress: progressOf(sh, scheme, students), canEdit: canEdit(sh, cls), canApprove: canApprove(sh) && sh.status === 'submitted', note: sh.history.at(-1)?.note ?? '' }); }
    return { class: cls, scheme, ctx, students: students.length, sheets: out };
  }

  /** The unified grid for one sheet: every student, every part, live total, grade, comment. */
  async function view(id) {
    const sh = await getSheet(id); const cls = await store.get('classes', sh.classId); const scheme = await schemeFor(sh.classId); const cfg = cfgOf(scheme);
    const students = await studentsOf(sh.classId); const T = await termInfo(sh.session, sh.term);
    const rows = students.map(st => {
      if (sh.kind === 'general') return { student: st, ...(sh.general[st.id] ?? {}) };
      const row = sh.scores[st.id] ?? {}; const t = totalOf(scheme, row, cfg);
      return { student: st, scores: row, comment: sh.comments?.[st.id] ?? '', ...t };
    });
    return { sheet: { ...sh, scores: undefined, general: undefined }, class: cls, scheme, cfg, term: T, rows, progress: progressOf(sh, scheme, students), canEdit: canEdit(sh, cls), canApprove: canApprove(sh) && sh.status === 'submitted', traitScale: TRAIT_SCALE, maxComment: sh.kind === 'general' ? 500 : 300 };
  }
  function totalOf(scheme, row, cfg) {
    const vals = Object.values(row ?? {}); if (vals.includes('EX')) return { total: null, grade: 'EX', remark: 'Exempt', complete: true };
    const parts = scheme.components.map(c => row?.[c.key]); const entered = parts.filter(v => v != null && v !== '');
    if (!entered.length) return { total: null, grade: '', remark: '', complete: false };
    const total = r2(parts.reduce((s, v) => s + (v === 'ABS' || v == null || v === '' ? 0 : Number(v)), 0));
    const complete = entered.length === parts.length;
    const bands = (cfg.custom_scale ?? SCALES[cfg.scale] ?? GRADE_SCALES.WAEC).bands; const b = bands.find(x => total >= x[1]) ?? bands.at(-1);
    return { total, grade: complete ? b[0] : '', remark: complete ? b[2] : 'Incomplete', complete, pass: complete ? total >= (scheme.pass_mark ?? 50) : null };
  }
  /** Turns whatever a teacher typed into a stored value, or explains what is wrong. */
  function parseCell(raw, max) {
    if (raw == null) return { value: null }; const s = String(raw).trim().toUpperCase();
    if (s === '') return { value: null }; if (['ABS', 'AB', 'A', 'ABSENT'].includes(s)) return { value: 'ABS' }; if (['EX', 'EXEMPT', 'E'].includes(s)) return { value: 'EX' };
    const n = Number(s); if (!isFinite(n)) return { error: `“${raw}” is not a mark. Type a number, ABS or EX.` };
    if (n < 0) return { error: 'A mark cannot be negative.' }; if (n > max) return { error: `${n} is above the maximum of ${max}.` };
    if (Math.round(n * 100) !== n * 100) return { error: 'Use at most two decimal places.' };
    return { value: n };
  }
  async function log(sh, action, note = '') { return [...(sh.history ?? []), { at: new Date().toISOString(), date: TODAY, by: user.name, role: user.role, action, note, revision: sh.revision }]; }

  /** changes: { scores: {sid:{part:raw}}, comments: {sid:text}, general: {sid:{traits:{k:n}, days_present, ct_comment, principal_comment}} } */
  async function save(id, changes = {}) {
    const sh = await getSheet(id); const cls = await store.get('classes', sh.classId); const scheme = await schemeFor(sh.classId);
    if (!canEdit(sh, cls)) throw new Error(sh.status === 'submitted' ? 'This sheet is submitted and locked. The reviewer can return it for correction.' : sh.status === 'approved' ? 'This sheet is approved and locked.' : 'You are not assigned to this sheet.');
    const students = new Set((await studentsOf(sh.classId)).map(s => s.id)); const errors = []; let changed = 0;
    const T = await termInfo(sh.session, sh.term);
    const scores = structuredClone(sh.scores ?? {}), comments = { ...(sh.comments ?? {}) }, general = structuredClone(sh.general ?? {});
    for (const [sid, row] of Object.entries(changes.scores ?? {})) {
      if (!students.has(sid)) { errors.push({ sid, text: 'Not in this class' }); continue; }
      for (const [k, raw] of Object.entries(row)) {
        const comp = scheme.components.find(c => c.key === k); if (!comp) { errors.push({ sid, part: k, text: `Unknown part ${k}` }); continue; }
        const p = parseCell(raw, comp.max); if (p.error) { errors.push({ sid, part: k, text: p.error }); continue; }
        const cur = scores[sid]?.[k] ?? null; if (cur === p.value) continue;
        if (p.value === 'EX') { scores[sid] = Object.fromEntries(scheme.components.map(c => [c.key, 'EX'])); changed++; continue; }
        if (p.value == null) { if (scores[sid]) delete scores[sid][k]; } else { (scores[sid] ??= {}); if (Object.values(scores[sid]).includes('EX')) scores[sid] = {}; scores[sid][k] = p.value; }
        changed++;
      }
    }
    for (const [sid, text] of Object.entries(changes.comments ?? {})) { const t = String(text ?? '').trim(); if (t.length > 300) { errors.push({ sid, part: 'comment', text: 'Comments are limited to 300 characters.' }); continue; } if ((comments[sid] ?? '') !== t) { if (t) comments[sid] = t; else delete comments[sid]; changed++; } }
    const traitKeys = new Set([...(scheme.traits?.affective.items ?? []), ...(scheme.traits?.psychomotor.items ?? [])].map(x => x[0]));
    for (const [sid, g] of Object.entries(changes.general ?? {})) {
      if (!students.has(sid)) { errors.push({ sid, text: 'Not in this class' }); continue; }
      const cur = (general[sid] ??= {});
      for (const [k, v] of Object.entries(g.traits ?? {})) { if (!traitKeys.has(k)) continue; const n = v === '' || v == null ? null : Number(v); if (n != null && !(n >= 1 && n <= 5)) { errors.push({ sid, part: k, text: 'Rate 1–5.' }); continue; } if ((cur.traits?.[k] ?? null) !== n) { cur.traits = { ...(cur.traits ?? {}), [k]: n }; if (n == null) delete cur.traits[k]; changed++; } }
      if ('days_present' in g) { const raw = g.days_present; const n = raw === '' || raw == null ? null : Number(raw); if (n != null && (!Number.isInteger(n) || n < 0 || (T.days_opened && n > T.days_opened))) errors.push({ sid, part: 'days_present', text: T.days_opened ? `Between 0 and ${T.days_opened} (days school opened).` : 'A whole number of days.' }); else if ((cur.days_present ?? null) !== n) { cur.days_present = n; if (n == null) delete cur.days_present; changed++; } }
      for (const k of ['ct_comment', 'principal_comment']) if (k in g) { const t = String(g[k] ?? '').trim(); if (t.length > 500) errors.push({ sid, part: k, text: 'Up to 500 characters.' }); else if ((cur[k] ?? '') !== t) { if (k === 'principal_comment' && !isAdmin()) { errors.push({ sid, part: k, text: 'Only the principal / head can write this comment.' }); continue; } cur[k] = t; if (!t) delete cur[k]; changed++; } }
    }
    if (!changed) return { ok: !errors.length, changed: 0, errors, sheet: sh };
    const next = { scores, comments, general, status: sh.status === 'returned' ? 'returned' : 'draft', updated_at: new Date().toISOString(), updated_by: user.name };
    next.history = await log({ ...sh, ...next }, 'saved', `${changed} change${changed > 1 ? 's' : ''}`);
    const saved = await store.update('exam_sheets', id, next);
    await writeScores({ ...saved }, scheme);
    return { ok: !errors.length, changed, errors, sheet: saved };
  }

  /** "Write once, apply to many": one comment into every empty comment (or every comment, if replace). */
  async function applyComment(id, field, text, { replace = false, studentIds = null } = {}) {
    const sh = await getSheet(id); const students = await studentsOf(sh.classId); const targets = students.filter(s => !studentIds || studentIds.includes(s.id));
    if (sh.kind === 'subject') { const comments = {}; for (const s of targets) if (replace || !sh.comments?.[s.id]) comments[s.id] = text; return { ...(await save(id, { comments })), applied: Object.keys(comments).length }; }
    const general = {}; for (const s of targets) if (replace || !sh.general?.[s.id]?.[field]) general[s.id] = { [field]: text };
    return { ...(await save(id, { general })), applied: Object.keys(general).length };
  }
  /** Days present from the attendance register for the term. */
  async function fillAttendance(id) {
    const sh = await getSheet(id); const T = await termInfo(sh.session, sh.term); const students = await studentsOf(sh.classId);
    const from = T.start ?? '0000', to = [T.end, TODAY].filter(Boolean).sort()[0];
    const reg = await store.list('attendance', a => a.classId === sh.classId && a.date >= from && a.date <= to);
    const general = {}; let fromRegister = 0;
    const regDays = new Set(reg.map(a => a.date)).size; const opened = T.days_opened ?? regDays;
    if (reg.length) { for (const s of students) { const absent = reg.filter(a => a.studentId === s.id && a.status !== 'P').length; general[s.id] = { days_present: Math.max(0, opened - absent) }; fromRegister++; } }
    const res = await save(id, { general });
    return { ...res, filled: fromRegister, days: new Set(reg.map(a => a.date)).size, note: reg.length ? `Days present = ${opened} days school opened − days marked absent in the register (${regDays} register days, ${fmtDate(from)} – ${fmtDate(to)}).` : 'No register entries in this term yet.' };
  }
  /** Suggested comments from each result (uses the same wording engine as the report cards). Fills empty only. */
  async function suggestComments(classId, s = {}) {
    const ctx = await context(s, classId); const { res } = await compute(classId, ctx); const id = sheetId(ctx.session, ctx.term, classId, GENERAL);
    const general = {}; const sh = await getSheet(id);
    for (const r of res.rows) { const g = sh.general?.[r.student.id] ?? {}; const add = {}; if (!g.ct_comment && r.suggested?.class_teacher) add.ct_comment = r.suggested.class_teacher; if (isAdmin() && !g.principal_comment && r.suggested?.head_teacher) add.principal_comment = r.suggested.head_teacher; if (Object.keys(add).length) general[r.student.id] = add; }
    return { ...(await save(id, { general })), applied: Object.keys(general).length };
  }

  // ── workflow ────────────────────────────────────────────────────────────────
  async function submit(id) {
    const sh = await getSheet(id); const cls = await store.get('classes', sh.classId); const scheme = await schemeFor(sh.classId); const students = await studentsOf(sh.classId);
    if (!canEdit(sh, cls)) throw new Error('This sheet cannot be submitted by you right now.');
    const p = progressOf(sh, scheme, students); if (sh.kind === 'subject' && p.done < p.total) throw new Error(`${p.total - p.done} mark${p.total - p.done > 1 ? 's are' : ' is'} still empty. Enter them, or mark ABS / EX.`);
    const next = { status: 'submitted', revision: (sh.revision ?? 0) + 1, submitted_by: user.name, submitted_at: new Date().toISOString() };
    return store.update('exam_sheets', id, { ...next, history: await log({ ...sh, ...next }, 'submitted') });
  }
  async function approve(id) {
    const sh = await getSheet(id); if (sh.status !== 'submitted') throw new Error(`Only submitted sheets can be approved (this one is ${STATUS[sh.status]}).`);
    if (!canApprove(sh)) throw new Error(isAdmin() ? 'You submitted this sheet, so someone else must approve it.' : 'Only the head or an administrator can approve sheets.');
    const next = { status: 'approved', approved_by: user.name, approved_at: new Date().toISOString() };
    return store.update('exam_sheets', id, { ...next, history: await log(sh, 'approved') });
  }
  async function returnSheet(id, note = '') {
    const sh = await getSheet(id); if (!isAdmin()) throw new Error('Only the head or an administrator can return a sheet.');
    if (!['submitted', 'approved'].includes(sh.status)) throw new Error('Only submitted or approved sheets can be returned.');
    return store.update('exam_sheets', id, { status: 'returned', returned_note: note, history: await log(sh, 'returned for correction', note) });
  }
  async function reviewQueue(s = {}) {
    const ctx = await context(s); const out = [];
    for (const c of await classes()) { const { sheets } = await sheetsFor(c.id, s); for (const x of sheets) if (x.status === 'submitted') out.push({ ...x, classId: c.id, className: c.name, ready: x.progress.done >= x.progress.total || x.kind === 'general' }); }
    return out;
  }
  async function approveAllReady({ classId = null, ...s } = {}) {
    const q = (await reviewQueue(s)).filter(x => (!classId || x.classId === classId) && x.ready && x.canApprove);
    const done = []; for (const x of q) { await approve(x.id); done.push(`${x.className} · ${x.subject}`); } return done;
  }
  /** What the signed-in teacher has to do. */
  async function myTasks(s = {}) {
    const ctx = await context(s); const out = [];
    for (const c of await classes()) { const { sheets } = await sheetsFor(c.id, s); for (const x of sheets) if (x.canEdit && (user.role !== 'teacher' || x.teacher === user.name || (x.kind === 'general' && c.class_teacher === user.name) || (!user.subjects && user.classIds?.includes(c.id)))) out.push({ ...x, classId: c.id, className: c.name }); }
    return out.sort((a, b) => a.progress.pct - b.progress.pct);
  }

  // ── Excel: download the sheet, fill it offline, import the same file ─────────
  async function exportSheet(id) {
    const v = await view(id); const sc = v.scheme;
    const header = v.sheet.kind === 'subject' ? ['Student ID', 'Name', 'Admission no.', ...sc.components.map(c => `${c.label} (/${c.max})`), 'Subject teacher\'s comment'] : ['Student ID', 'Name', 'Admission no.', ...[...sc.traits.affective.items, ...sc.traits.psychomotor.items].map(([, l]) => `${l} (1–5)`), `Days present (of ${v.term.days_opened ?? '?'})`, "Class teacher's comment", "Principal's comment"];
    const rows = v.rows.map(r => v.sheet.kind === 'subject' ? [{ v: r.student.id, style: 2 }, { v: r.student.name, style: 2 }, { v: r.student.admission_no, style: 2 }, ...sc.components.map(c => ({ v: r.scores[c.key] ?? null, style: 3 })), { v: r.comment, style: 3 }]
      : [{ v: r.student.id, style: 2 }, { v: r.student.name, style: 2 }, { v: r.student.admission_no, style: 2 }, ...[...sc.traits.affective.items, ...sc.traits.psychomotor.items].map(([k]) => ({ v: r.traits?.[k] ?? null, style: 3 })), { v: r.days_present ?? null, style: 3 }, { v: r.ct_comment ?? '', style: 3 }, { v: r.principal_comment ?? '', style: 3 }]);
    const note = [{ v: `${school.name} · ${v.class.name} · ${v.sheet.subject} · ${v.term.name} ${v.sheet.session}. Type a mark, ABS for absent or EX for exempt. Leave a cell blank to keep what is saved. Do not add or remove rows or columns. Sheet ${v.sheet.id} · revision ${v.sheet.revision}.`, style: 4 }];
    const name = `${v.class.name} ${v.sheet.subject} ${v.term.name}`.replace(/[^\w\- ]+/g, '');
    const bytes = writeXlsx([{ name: 'Scores', rows: [header, ...rows, [], note], widths: [13, 26, 15, ...header.slice(3).map(h => Math.max(12, Math.min(40, h.length + 2)))], locked: true }, { name: 'About', header: false, rows: [['Sheet id', v.sheet.id], ['School', school.name], ['Class', v.class.name], ['Subject', v.sheet.subject], ['Term', `${v.term.name} ${v.sheet.session}`], ['Marking scheme', sc.name], ['Status', STATUS[v.sheet.status]], ['Downloaded', fmtDate(TODAY)], ['Downloaded by', user.name]] }], { title: name });
    return { name: `${name}.xlsx`, bytes, csv: toCsv([header, ...rows]) };
  }
  /** Accepts the downloaded .xlsx (or a CSV with the same columns). Blank cells keep what is saved. */
  async function importSheet(id, input) {
    const v = await view(id); const rows = (await readTable(input)).filter(r => r?.length); if (!rows.length) throw new Error('The file is empty.');
    const head = rows[0].map(h => String(h ?? '').toLowerCase());
    if (!head[0]?.startsWith('student id')) throw new Error('This is not a LearnX score workbook (the first column must be “Student ID”). Download the workbook again and fill that one.');
    const ids = new Set(v.rows.map(r => r.student.id)); const changes = v.sheet.kind === 'subject' ? { scores: {}, comments: {} } : { general: {} }; const unknown = [];
    const sc = v.scheme; const traitKeys = [...sc.traits.affective.items, ...sc.traits.psychomotor.items].map(x => x[0]);
    for (const r of rows.slice(1)) {
      const sid = r[0] != null ? String(r[0]).trim() : ''; if (!sid || sid.startsWith(school.name)) continue; if (!ids.has(sid)) { unknown.push(sid); continue; }
      if (v.sheet.kind === 'subject') { const row = {}; sc.components.forEach((c, i) => { const x = r[3 + i]; if (x != null && x !== '') row[c.key] = x; }); if (Object.keys(row).length) changes.scores[sid] = row; const cm = r[3 + sc.components.length]; if (cm != null && cm !== '') changes.comments[sid] = String(cm); }
      else { const g = { traits: {} }; traitKeys.forEach((k, i) => { const x = r[3 + i]; if (x != null && x !== '') g.traits[k] = x; }); const n = 3 + traitKeys.length; if (r[n] != null && r[n] !== '') g.days_present = r[n]; if (r[n + 1]) g.ct_comment = r[n + 1]; if (r[n + 2] && isAdmin()) g.principal_comment = r[n + 2]; changes.general[sid] = g; }
    }
    const res = await save(id, changes);
    return { ...res, unknown, rows: rows.length - 1 };
  }

  // ── results ─────────────────────────────────────────────────────────────────
  async function vclass(classId, session) {
    const R = await rc(classId); if (R) return { ...R, session: R.session ?? session };
    const g = await store.get('classes', classId); const students = await studentsOf(classId);
    const sheets = await store.list('exam_sheets', s => s.classId === classId && s.session === session);
    const scores = { [session]: {} }, present = { [session]: {} }, domains = { [session]: {} }, remarks = { [session]: {} };
    const sc = await schemeFor(classId); const lists = sc.traits ?? CBSE_TRAITS;
    for (const s of sheets) {
      if (s.kind === 'subject') { const T = (scores[session][s.term] ??= {}); for (const [sid, row] of Object.entries(s.scores ?? {})) if (Object.keys(row).length) (T[sid] ??= {})[s.subjectId] = row; }
      else { const P = (present[session][s.term] ??= {}), D = (domains[session][s.term] ??= {}), M = (remarks[session][s.term] ??= {}); for (const [sid, x] of Object.entries(s.general ?? {})) { if (x.days_present != null) P[sid] = x.days_present; if (x.traits) D[sid] = { affective: Object.fromEntries(lists.affective.items.map(([k]) => [k, x.traits[k]])), psychomotor: Object.fromEntries(lists.psychomotor.items.map(([k]) => [k, x.traits[k]])) }; M[sid] = { class_teacher: x.ct_comment ?? '', head_teacher: x.principal_comment ?? '' }; } }
    }
    const n = Number(g.grade);
    return { id: classId, name: nameOf(g), arm: g.name, teacher: g.class_teacher, level: g.level, subjects: g.subjects, students, scores, present, domains, remarks, session, next: Number.isFinite(n) ? `Grade ${n + 1}` : NEXT_CLASS[g.grade] ?? 'next class' };
  }
  async function compute(classId, ctx) {
    const scheme = await schemeFor(classId); const cfg = cfgOf(scheme); const cls = await vclass(classId, ctx.session);
    const R = await rc(classId); if (R) cls.students = cls.students.slice().sort((a, b) => a.name.localeCompare(b.name));
    const res = computeTerm(cls, cfg, ctx.session, ctx.term);
    if (ctx.term === (scheme.final_term ?? 3)) for (const r of res.rows) if (r.average != null) r.promotion = promotionOf(cfg, cls, r);
    return { scheme, cfg, cls, res };
  }
  const fingerprint = res => sha256(JSON.stringify(res.rows.map(r => [r.student.id, r.subjects.map(s => s.score), r.average])));

  async function readiness(classId, s = {}) {
    const ctx = await context(s, classId); const { sheets, scheme } = await sheetsFor(classId, ctx); const T = await termInfo(ctx.session, ctx.term);
    const { cls, cfg, res } = await compute(classId, ctx); const items = [];
    const add = (severity, text, where = '') => items.push({ severity, text, where });
    for (const x of sheets) {
      if (x.kind === 'general') { if (x.status !== 'approved') add('warn', `General sheet is ${STATUS[x.status]} (${x.progress.pct}% filled)`, 'General sheet'); continue; }
      const empty = x.progress.total - x.progress.done;
      if (empty > 0) add('error', `${x.subject}: ${empty} mark${empty > 1 ? 's' : ''} empty (${STATUS[x.status]})`, x.subject);
      else if (x.status !== 'approved') add(x.status === 'submitted' ? 'warn' : 'error', `${x.subject}: ${STATUS[x.status]} — needs approval`, x.subject);
    }
    const rcItems = rcChecks(cls, cfg, ctx.session, ctx.term, T, res).items.filter(i => i.code !== 'MISSING_SCORES' && i.code !== 'SPELLING');
    for (const i of rcItems) add(i.severity, i.text, i.where);
    if (!T.issue_date) add('warn', 'Closing date (date on the cards) is not set', 'Term information');
    const errors = items.filter(i => i.severity === 'error').length;
    return { ctx, ready: !errors, errors, warnings: items.filter(i => i.severity === 'warn').length, items, approved: sheets.filter(x => x.kind === 'subject' && x.status === 'approved').length, subjects: sheets.filter(x => x.kind === 'subject').length, scheme };
  }
  async function calculate(classId, s = {}) {
    if (!isAdmin()) throw new Error('Only the head or an administrator can calculate results.');
    const ctx = await context(s, classId); const rd = await readiness(classId, ctx); const { res, scheme } = await compute(classId, ctx);
    const id = `${ctx.session}|${ctx.term}|${classId}`; const prev = await store.get('exam_results', id);
    const doc = { id, classId, session: ctx.session, term: ctx.term, calculated_at: new Date().toISOString(), calculated_by: user.name, fingerprint: fingerprint(res), summary: res.summary, complete: rd.ready, scheme: scheme.id, status: prev?.status === 'published' ? 'published' : 'calculated', holds: prev?.holds ?? [], promotion_overrides: prev?.promotion_overrides ?? {}, publish_at: prev?.publish_at ?? null, published_at: prev?.published_at ?? null };
    if (prev) await store.update('exam_results', id, doc); else await store.insert('exam_results', doc);
    return { res, readiness: rd, result: doc, insights: insights(res, scheme) };
  }
  function insights(res, scheme) {
    const subs = (res.rows[0]?.subjects ?? []).map(s => { const vals = res.rows.map(r => r.subjects.find(x => x.subject === s.subject)?.score).filter(v => v != null); const pass = vals.filter(v => v >= (scheme.pass_mark ?? 50)).length;
      const top = res.rows.filter(r => r.subjects.find(x => x.subject === s.subject)?.score === Math.max(...vals)).map(r => r.student.name);
      return { subject: s.name, entered: vals.length, average: vals.length ? r2(vals.reduce((a, b) => a + b, 0) / vals.length) : null, highest: vals.length ? Math.max(...vals) : null, lowest: vals.length ? Math.min(...vals) : null, pass_rate: vals.length ? Math.round(pass * 100 / vals.length) : null, top: top.slice(0, 2) }; });
    const done = subs.filter(s => s.average != null).sort((a, b) => b.average - a.average);
    const ranked = res.rows.filter(r => r.position).sort((a, b) => a.position - b.position);
    const lines = [];
    if (ranked.length) lines.push(`Top of the class: ${ranked.slice(0, 3).map(r => `${r.student.name} (${r.average})`).join(', ')}.`);
    if (done.length) lines.push(`Strongest subject: ${done[0].subject} (average ${done[0].average}); weakest: ${done.at(-1).subject} (average ${done.at(-1).average}, ${done.at(-1).pass_rate}% passed).`);
    const atRisk = ranked.filter(r => r.average < (scheme.pass_mark ?? 50)); if (atRisk.length) lines.push(`${atRisk.length} student${atRisk.length > 1 ? 's are' : ' is'} below the pass mark of ${scheme.pass_mark}: ${atRisk.slice(0, 4).map(r => r.student.name).join(', ')}${atRisk.length > 4 ? '…' : ''}.`);
    const fails = subs.filter(s => s.pass_rate != null && s.pass_rate < 70); if (fails.length) lines.push(`Needs attention: ${fails.map(s => `${s.subject} (${s.pass_rate}% passed)`).join(', ')}.`);
    return { subjects: subs, lines };
  }
  async function broadsheet(classId, s = {}) {
    const ctx = await context(s, classId); const { res, cfg, scheme } = await compute(classId, ctx); const T = await termInfo(ctx.session, ctx.term);
    const R = await store.get('exam_results', `${ctx.session}|${ctx.term}|${classId}`);
    const html = renderBroadsheet(res, cfg, school, T, { draft: R?.status !== 'published' });
    const subs = res.rows[0]?.subjects ?? []; const sorted = [...res.rows].sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
    const rows = [['Position', 'Student', 'ID', ...subs.map(x => x.name), 'Total', 'Average', 'Grade', ...(res.rows.some(r => r.promotion) ? ['Promotion'] : [])], ...sorted.map(r => [r.position ? ordinal(r.position) : '', r.student.name, r.student.id, ...r.subjects.map(x => x.exempt ? 'EX' : x.score ?? ''), r.term_total, r.average ?? '', r.grade ?? '', ...(r.promotion ? [r.promotion.text] : [])])];
    const ins = insights(res, scheme);
    const bytes = writeXlsx([{ name: 'Broadsheet', rows, widths: [9, 26, 13, ...subs.map(() => 11), 9, 9, 8, 30] }, { name: 'Subject insights', rows: [['Subject', 'Entered', 'Average', 'Highest', 'Lowest', 'Pass rate %', 'Top'], ...ins.subjects.map(x => [x.subject, x.entered, x.average, x.highest, x.lowest, x.pass_rate, x.top.join(', ')])], widths: [28, 9, 9, 9, 9, 11, 40] }]);
    return { res, html, xlsx: { name: `Broadsheet ${res.class.arm} ${T.name}.xlsx`, bytes }, csv: toCsv(rows), insights: ins, status: R?.status ?? 'not calculated', stale: R ? R.fingerprint !== fingerprint(res) : true };
  }
  async function promotions(classId, s = {}) {
    const ctx = await context(s, classId); const { res, scheme } = await compute(classId, ctx); const R = await store.get('exam_results', `${ctx.session}|${ctx.term}|${classId}`);
    const final = ctx.term === (scheme.final_term ?? 3);
    return { final, rows: res.rows.map(r => ({ student: r.student, average: r.average, auto: r.promotion?.status ?? null, text: r.promotion?.text ?? '', decision: R?.promotion_overrides?.[r.student.id] ?? r.promotion?.status ?? null })) };
  }
  async function setPromotion(classId, studentId, decision, s = {}) {
    if (!isAdmin()) throw new Error('Only the head or an administrator can change promotion decisions.');
    const ctx = await context(s, classId); const id = `${ctx.session}|${ctx.term}|${classId}`; const R = await store.get('exam_results', id); if (!R) throw new Error('Calculate the results first.');
    if (!['PROMOTED', 'TRIAL', 'REPEAT', null].includes(decision)) throw new Error('Decision must be PROMOTED, TRIAL or REPEAT.');
    return store.update('exam_results', id, { promotion_overrides: { ...R.promotion_overrides, [studentId]: decision } });
  }

  // ── publishing and report cards ─────────────────────────────────────────────
  async function releaseChecks(classId, s = {}) {
    const ctx = await context(s, classId); const rd = await readiness(classId, ctx); const id = `${ctx.session}|${ctx.term}|${classId}`; const R = await store.get('exam_results', id);
    const { res } = await compute(classId, ctx); const items = [...rd.items];
    if (!R) items.unshift({ severity: 'error', text: 'Results have not been calculated', where: 'Calculate' });
    else if (R.fingerprint !== fingerprint(res)) items.unshift({ severity: 'error', text: 'Marks changed after the last calculation — calculate again', where: 'Calculate' });
    const T = await termInfo(ctx.session, ctx.term); if (!T.next_term_begins) items.push({ severity: 'error', text: 'Next term begins is not set', where: 'Term information' });
    if (!(settings.signatures?.principal)) items.push({ severity: 'warn', text: 'No principal signature uploaded — a drawn mark is printed instead', where: 'Settings & signatures' });
    return { ctx, ok: !items.some(i => i.severity === 'error'), items, result: R };
  }
  async function publish(classId, { holds = [], at = null, ...s } = {}) {
    if (!isAdmin()) throw new Error('Only the head or an administrator can publish results.');
    const chk = await releaseChecks(classId, s); if (!chk.ok) throw new Error(`Not ready to publish: ${chk.items.filter(i => i.severity === 'error').map(i => i.text).join('; ')}.`);
    const scheduled = at && at > TODAY;
    const doc = await store.update('exam_results', chk.result.id, { status: scheduled ? 'scheduled' : 'published', holds, publish_at: at ?? TODAY, published_at: scheduled ? null : new Date().toISOString(), published_by: user.name });
    return doc;
  }
  async function unpublish(classId, s = {}) { if (!isAdmin()) throw new Error('Only the head or an administrator can withdraw results.'); const ctx = await context(s, classId); return store.update('exam_results', `${ctx.session}|${ctx.term}|${classId}`, { status: 'calculated', published_at: null, publish_at: null }); }
  async function prepareCards(classId, { order = 'position', includeHeld = false, format = 'pdf', studentIds = null, ...s } = {}) {
    const ctx = await context(s, classId); const { res, cfg } = await compute(classId, ctx); const T = await termInfo(ctx.session, ctx.term);
    const R = await store.get('exam_results', `${ctx.session}|${ctx.term}|${classId}`); const published = R?.status === 'published';
    let rows = res.rows.filter(r => !studentIds || studentIds.includes(r.student.id)).filter(r => includeHeld || !R?.holds?.includes(r.student.id));
    const key = { position: r => String(r.position ?? 999).padStart(4, '0') + r.student.name, name: r => r.student.name, admission: r => String(r.student.admission_no ?? r.student.id) }[order] ?? (r => r.student.name);
    rows = rows.sort((a, b) => key(a).localeCompare(key(b), undefined, { numeric: true }));
    for (const r of rows) if (R?.promotion_overrides?.[r.student.id]) { const d = R.promotion_overrides[r.student.id]; r.promotion = { status: d, text: d === 'PROMOTED' ? `Promoted to ${res.class.next ?? 'next class'}` : d === 'TRIAL' ? `Promoted on trial` : 'To repeat the class' }; }
    const codes = cardCodes(res, classId, ctx.session, ctx.term); const sch = { ...school, signature: settings.signatures?.principal ?? school.signature };
    const termI = { ...T, end: T.end ?? T.issue_date };
    const opts = { draft: !published, verify: r => codes[r.student.id], docNo: `${school.short ?? 'LX'}/RC/${ctx.session}/T${ctx.term}/${classId}`, issued: T.issue_date };
    const fees = T.fees_notice ? `<div style="max-width:190mm;margin:0 auto 4mm;padding:2.5mm 4mm;border:.3mm dashed #999;font:9pt Poppins,system-ui"><b>Fees notice:</b> ${esc(T.fees_notice)}</div>` : '';
    const html = renderCards(res, rows, cfg, sch, termI, opts).replace(/<\/section>/g, `${fees}</section>`);
    const out = { html, count: rows.length, held: R?.holds?.length ?? 0, published, title: `${res.class.arm} · ${T.name} report cards` };
    if (format === 'zip') out.zip = { name: `${res.class.arm} ${T.name} report cards.zip`, bytes: writeZip(rows.map(r => ({ name: `${String(r.position ?? 0).padStart(2, '0')} ${r.student.name.replace(/[^\w\- ]+/g, '')}.html`, data: renderCards(res, [r], cfg, sch, termI, opts).replace(/<\/section>/g, `${fees}</section>`) }))) };
    return out;
  }
  /** What a parent sees: only published results for their own children. */
  async function resultFor(studentId, s = {}) {
    const st = await store.get('students', studentId); if (!st) throw new Error('Unknown student.'); const ctx = await context(s, st.classId);
    if (user.role === 'parent' && !user.childIds?.includes(studentId)) throw new Error('You can only see your own child’s results.');
    const R = await store.get('exam_results', `${ctx.session}|${ctx.term}|${st.classId}`);
    if (!isAdmin() && user.role !== 'teacher' && (R?.status !== 'published' || R.holds?.includes(studentId))) return { published: false };
    const { res } = await compute(st.classId, ctx); return { published: R?.status === 'published', row: res.rows.find(r => r.student.id === studentId), res };
  }
  async function updateSettings(patch) { if (!isAdmin()) throw new Error('Only the head or an administrator can change these settings.'); settings = await store.update('exam_settings', 'settings', patch); return settings; }
  async function overview(s = {}) {
    const ctx = await context(s); const list = []; let sheets = 0, toComplete = 0, approved = 0, submitted = 0;
    for (const c of await classes()) { const x = await sheetsFor(c.id, s); const R = await store.get('exam_results', `${x.ctx.session}|${x.ctx.term}|${c.id}`); const subj = x.sheets.filter(y => y.kind === 'subject');
      sheets += x.sheets.length; approved += x.sheets.filter(y => y.status === 'approved').length; submitted += x.sheets.filter(y => y.status === 'submitted').length; toComplete += x.sheets.filter(y => ['draft', 'returned'].includes(y.status)).length;
      list.push({ class: c, ctx: x.ctx, scheme: x.scheme.name, approved: subj.filter(y => y.status === 'approved').length, subjects: subj.length, submitted: subj.filter(y => y.status === 'submitted').length, progress: Math.round(subj.reduce((a, y) => a + y.progress.pct, 0) / Math.max(1, subj.length)), result: R?.status ?? 'not calculated' }); }
    return { ctx, sheets, toComplete, approved, submitted, classes: list };
  }

  async function feesOwing(classId) {
    const studs = await store.list('students', s => s.classId === classId); const out = [];
    for (const s of studs) { const inv = (await store.list('fee_invoices', { studentId: s.id })).reduce((a, x) => a + x.amount, 0); const paid = (await store.list('payments', { studentId: s.id })).reduce((a, x) => a + x.amount, 0); if (inv - paid > 0) out.push({ id: s.id, name: s.name, due: inv - paid }); }
    return out;
  }
  const api = { init, feesOwing, setUser, schemes, schemeFor, setScheme, cfgOf, classes, studentsOf, termInfo, setTermInfo, context, sessions, sheetsFor, view, save, parseCell, applyComment, fillAttendance, suggestComments,
    submit, approve, returnSheet, reviewQueue, approveAllReady, myTasks, exportSheet, importSheet, readiness, calculate, broadsheet, promotions, setPromotion, releaseChecks, publish, unpublish, prepareCards, resultFor,
    updateSettings, overview, get settings() { return settings; }, get school() { return school; }, get user() { return user; }, GENERAL, sheetId };
  return api;
}

// ── Demo data: a believable mid-results-period state for both demo schools ─────────────────────────────────────
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export async function seedExams(store, school, today) {
  const R = rng(4242); const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const ng = !!(await store.list('rc_classes')).length;
  const session = ng ? '2026/2027' : '2026-27'; const term = ng ? 1 : 2;
  await store.insert('exam_settings', { id: 'settings', session, term, defaultScheme: ng ? 'ng-ca-40-60' : 'cbse-term', schemeByLevel: ng ? {} : { Middle: 'cbse-term', Secondary: 'cbse-term' }, schemeByClass: {}, no_self_approval: true, absent_zero: true, order: 'name', signatures: {}, show: {} });
  const T = await store.get('terms', session);
  if (T) await store.update('terms', session, { [term]: { ...T[term], fees_notice: ng ? 'Please pay second term school fees on or before 8th January 2027. Pay at the bursary or by transfer to the school account.' : 'Term 2 fees are due by 10 January 2027. Pay online through the parent app or at the school office.', ...(ng ? {} : { issue_date: '2026-12-05' }) } });
  const ability = id => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return 0.45 + (h % 100) / 200; };
  const ins = (doc) => store.insert('exam_sheets', { scores: {}, comments: {}, general: {}, history: [], revision: 0, updated_at: null, updated_by: null, ...doc });
  const mk = (sc, sid) => { const a = ability(sid); const row = Object.fromEntries(sc.components.map(c => [c.key, Math.max(0, Math.min(c.max, Math.round(c.max * (a + (R() - 0.5) * 0.3))))])); const cap = sc.total_max ?? 100; const last = sc.components.at(-1).key; const tot = Object.values(row).reduce((x, y) => x + y, 0); if (tot > cap) row[last] = Math.max(0, row[last] - (tot - cap) - ri(0, 6)); return row; };
  const H = (by, action, date) => [{ at: `${date}T10:00:00.000Z`, date, by, role: 'teacher', action, note: '', revision: 1 }];
  if (!ng) {
    const classes = await store.list('classes'); const users = await store.list('users'); const staff = (await store.list('staff')).sort((a, b) => a.id.localeCompare(b.id));
    if (T) { const days = new Set((await store.list('attendance', a => a.date >= T[2].start && a.date <= today)).map(a => a.date)).size; if (days) await store.update('terms', session, { 2: { ...(await store.get('terms', session))[2], days_opened: days } }); }
    for (const c of classes) {
      const students = await store.list('students', s => s.classId === c.id); const sc = SCHEMES[0];
      for (const t of [1, 2]) {
        for (const sub of c.subjects) {
          const id = sheetId(session, t, c.id, sub.id); const pool = staff.filter(x => (x.subjects ?? []).includes(sub.name)); const teacher = users.find(u => u.subjects?.includes(sub.id) && u.classIds?.includes(c.id))?.name ?? (pool.length ? pool[(Number(c.grade) + c.section.charCodeAt(0)) % pool.length].name : c.class_teacher);
          let status = 'draft', scores = {};
          if (t === 1) { status = 'approved'; for (const s of students) scores[s.id] = mk(sc, s.id); }
          else if (c.id === '8-B') {
            const plan = { english: 'approved', hindi: 'approved', marathi: 'submitted', science: 'submitted', 'social-science': 'submitted', 'computer-science': 'draft', mathematics: 'draft' }; status = plan[sub.id] ?? 'draft';
            for (const s of students) { scores[s.id] = mk(sc, s.id); if (sub.id === 'mathematics') delete scores[s.id].exam; }
            if (sub.id === 'computer-science') { scores[students[3].id] = { pt: 'ABS', nb: 4, se: 4, exam: 'ABS' }; }
          } else if (['8-A', '8-C'].includes(c.id) && sub.id === 'mathematics') { for (const s of students.slice(0, 12)) scores[s.id] = { pt: mk(sc, s.id).pt, nb: mk(sc, s.id).nb }; }
          await ins({ id, session, term: t, classId: c.id, subjectId: sub.id, subject: sub.name, kind: 'subject', status, scores, teacher, revision: status === 'draft' ? 0 : 1, submitted_by: status !== 'draft' ? teacher : undefined, history: status !== 'draft' ? H(teacher, status === 'approved' ? 'approved' : 'submitted', t === 1 ? '2026-10-03' : '2026-12-02') : [] });
        }
        const gid = sheetId(session, t, c.id, '_general'); const general = {};
        if (t === 1 || c.id === '8-B') for (const [i, s] of students.entries()) { const a = ability(s.id); const tr = () => Math.max(1, Math.min(5, Math.round(1 + a * 4 + (R() - 0.5)))); general[s.id] = { traits: Object.fromEntries([...CBSE_TRAITS.affective.items, ...CBSE_TRAITS.psychomotor.items].map(([k]) => [k, t === 2 && i > 20 ? null : tr()]).filter(x => x[1] != null)) }; if (t === 1) { general[s.id].days_present = Math.min(118, 100 + ri(0, 18)); general[s.id].ct_comment = a > 0.8 ? 'An excellent term. Keep it up!' : a > 0.6 ? 'Good, steady effort this term.' : 'Can do better with more regular revision.'; } }
        await ins({ id: gid, session, term: t, classId: c.id, subjectId: '_general', subject: 'General sheet', kind: 'general', status: t === 1 ? 'approved' : 'draft', general, teacher: c.class_teacher });
      }
      // Term 1 results are out.
      await store.insert('exam_results', { id: `${session}|1|${c.id}`, classId: c.id, session, term: 1, calculated_at: '2026-10-05T09:00:00.000Z', calculated_by: 'Dr. Meenakshi Sharma', fingerprint: 'seed', summary: {}, complete: true, scheme: 'cbse-term', status: 'published', holds: [], promotion_overrides: {}, publish_at: '2026-10-06', published_at: '2026-10-06T09:00:00.000Z' });
    }
  } else {
    // Nigeria: JSS 1-A's marks already live in the Report Card Studio record (Mathematics exam still to enter).
    const rcs = await store.list('rc_classes');
    for (const c of rcs) {
      const cls = await store.get('classes', c.id); const kg = /kg/i.test(c.id);
      const plan = kg ? {} : { eng: 'approved', bsc: 'approved', btc: 'approved', sst: 'approved', civ: 'submitted', bus: 'submitted', cmp: 'submitted', yor: 'draft', mth: 'draft' };
      // KG 1-Gold is last session's class (2025/2026, all three terms marked) — the Nigerian sample cards.
      const terms = kg ? [1, 2, 3] : [term]; const ses = kg ? c.session : session;
      for (const t of terms) {
        for (const sub of c.subjects) { const status = kg ? 'approved' : plan[sub.id] ?? 'draft'; await ins({ id: sheetId(ses, t, c.id, sub.id), session: ses, term: t, classId: c.id, subjectId: sub.id, subject: sub.name, kind: 'subject', status, teacher: c.teacher, revision: status === 'draft' ? 0 : 1, submitted_by: status !== 'draft' ? c.teacher : undefined, history: status !== 'draft' ? H(c.teacher, status, kg ? '2026-07-20' : '2026-12-02') : [] }); }
        await ins({ id: sheetId(ses, t, c.id, '_general'), session: ses, term: t, classId: c.id, subjectId: '_general', subject: 'General sheet', kind: 'general', status: kg && t < 3 ? 'approved' : 'draft', teacher: cls?.class_teacher ?? c.teacher });
      }
    }
  }
}
