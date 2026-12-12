// Edition 12 — Nigerian schools in Academics: school structure, new class arms, the term calendar printed on every card,
// and the catalogue of report card formats (each previewable with real figures). Same contract as every adapter:
// READ answers; EXECUTE resolve → preview (nothing saved) → approval → execute → verify → undo.
import { CCError } from './core.js';
import { NG_LEVELS, NEXT_CLASS } from './ng-fixtures.js';
import { PRESETS, TERM_MODES, scaleOf, renderCards } from './reportcards.js';
import { LEVEL_SUBJECTS, LEVEL_PRESET, FORMATS, subjectIds } from './ng-structure.js';

const TN = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };
const ALL_CLASSES = NG_LEVELS.flatMap(l => l.classes.map(c => ({ name: c, level: l.group })));
const norm = x => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const fmtDate = d => { if (!d) return '—'; const [y, m, day] = d.split('-').map(Number); return `${day} ${MONTHS[m - 1].slice(0, m === 9 ? 4 : 3)} ${y}`; };
const weekdays = (a, b) => { let n = 0; for (let d = new Date(a + 'T00:00:00Z'); d <= new Date(b + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) n++; return n; };
const titleCase = s => String(s).trim().replace(/\s+/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/ (And|Of|In|The|For) /g, w => w.toLowerCase());

/** "primary 4", "Pry 4", "JSS1" → { name: 'Primary 4', level: 'Primary' }; an arm may follow ("Primary 4-A", "KG 2 Gold"). */
export function parseClassName(ref) {
  const m = String(ref ?? '').trim().match(/^(creche|nursery|kg|primary|pry|jss|js|sss|ss)\s*-?\s*(\d)?\s*(?:-|\s)?\s*([a-z]+)?$/i);
  if (!m) return null;
  const lv = { creche: 'Creche', nursery: 'Nursery', kg: 'KG', primary: 'Primary', pry: 'Primary', jss: 'JSS', js: 'JSS', sss: 'SSS', ss: 'SSS' }[m[1].toLowerCase()];
  const name = lv === 'Creche' ? 'Creche' : `${lv} ${m[2] ?? ''}`.trim();
  const hit = ALL_CLASSES.find(c => c.name === name); if (!hit) return null;
  return { ...hit, arm: m[3] ? (m[3].length <= 2 ? m[3].toUpperCase() : titleCase(m[3])) : null };
}

export function ed12Adapters(m) {
  const R = m.results;
  const currentSession = () => Object.keys(R.terms).sort().at(-1);
  const lineage = ctx => ({ source: `Results · ${R.school.name} · school structure`, filters: {}, as_of: ctx.clock.iso() });
  const ensureNg = ctx => { if (!ctx.scope.campusIds.includes('ngb') && !R.classes(ctx.scope.campusIds).length) throw new CCError('CC-PERMISSION', 'Nigerian school structure and report cards are set up for Bright Heritage. Choose that school (campus) first.'); };

  // Gallery previews: one real pupil's card in any format (a draft — nothing is saved).
  m.rcStudio.sample = (user, q) => {
    const cls = m.rcStudio.own(user, q.class_id ?? m.rcStudio.visible(user)[0]?.id);
    const term = Number(q.term ?? 1); const mode = q.mode && TERM_MODES[q.mode] ? q.mode : undefined;
    const res = R.compute(cls, cls.session, term, mode); const sid = q.student ?? cls.students.find(s => s.sample)?.id ?? cls.students[0]?.id;
    const rows = res.rows.filter(r => r.student.id === sid);
    return { contentType: 'text/html; charset=utf-8', filename: `${cls.arm} · ${TN[term]} · ${mode ? TERM_MODES[mode] : 'as set up'} (sample, not saved).html`, body: renderCards(res, rows, R.config(cls.id), R.school, R.terms[cls.session]?.[term], { draft: true }) };
  };

  return {
    school_structure: {
      connector: 'results.engine',
      read(a, ctx) {
        ensureNg(ctx);
        const classes = R.classes(ctx.scope.campusIds);
        const rows = []; const tree = [];
        for (const lv of NG_LEVELS) {
          const node = { group: lv.group, note: lv.note, classes: [] };
          for (const name of lv.classes) {
            const arms = classes.filter(c => c.name === name);
            node.classes.push({ name, arms: arms.map(c => ({ id: c.id, arm: c.arm, students: c.students.length, teacher: c.teacher, format: R.config(c.id).name, session: c.session })) });
            if (arms.length) for (const c of arms) rows.push({ level: lv.group, class: name, arm: c.arm, students: c.students.length, class_teacher: c.teacher, report_card: R.config(c.id).name, status: 'In use' });
            else rows.push({ level: lv.group, class: name, arm: '—', students: '', class_teacher: '', report_card: PRESETS[LEVEL_PRESET[lv.group]].name + ' (default)', status: 'Not set up yet' });
          }
          tree.push(node);
        }
        const s = currentSession(); const T = R.terms[s]; const now = ctx.clock.iso().slice(0, 10);
        const cur = [1, 2, 3].find(t => T[t].start <= now && (!T[t].end || now <= T[t].end)) ?? 1;
        const inUse = rows.filter(r => r.status === 'In use');
        return { kind: 'STRUCTURE', headline: { label: `${R.school.name} · school structure`, display: `${NG_LEVELS.length} levels · ${ALL_CLASSES.length} classes · ${inUse.length} arms in use` },
          summary: `${R.school.short ?? R.school.name} runs ${NG_LEVELS.map(l => l.group).join(', ')} (${ALL_CLASSES.length} classes); ${inUse.length} class arm${inUse.length === 1 ? ' is' : 's are'} set up, with ${inUse.reduce((n, r) => n + r.students, 0)} pupils. Session ${s}: ${TN[cur]} runs ${fmtDate(T[cur].start)} – ${fmtDate(T[cur].end)}.`,
          insights: [
            `Three terms per session. Each term has its own report card; a school chooses per term whether it is term-only or cumulative.`,
            `Exams outside school: BECE at the end of JSS 3; WASSCE / NECO SSCE at the end of SSS 3.`,
            T[cur].next_term_begins ? `${TN[cur]} cards will print "Next term begins ${fmtDate(T[cur].next_term_begins)}"${T[cur].days_opened ? ` and "Days school opened ${T[cur].days_opened}"` : ''}.` : `${TN[cur]}: the next-term date is not set yet — it prints on every card. Say "next term begins …" to set it.`,
          ],
          columns: ['level', 'class', 'arm', 'students', 'class_teacher', 'report_card', 'status'], table: rows,
          structure: { levels: tree, sessions: R.terms, current: { session: s, term: cur } },
          lineage: lineage(ctx), exports: ['csv', 'pdf'],
          follow_ups: ['Show the report card formats', 'Create Primary 4-A with class teacher Mrs. Ngozi Eze', `Set ${TN[cur === 3 ? 1 : cur + 1].toLowerCase()} ${s} to begin ${fmtDate(T[cur === 3 ? 1 : cur + 1]?.start)}`] };
      },
    },

    report_card_formats: {
      connector: 'results.engine',
      read(a, ctx) {
        ensureNg(ctx);
        const classes = R.classes(ctx.scope.campusIds); const cls = a.class_ref ? R.findClass(a.class_ref, ctx.scope.campusIds) : classes.find(c => c.students.some(s => s.sample)) ?? classes[0];
        if (!cls) throw new CCError('CC-RECORD-NOT-FOUND', 'No class is set up yet. Create one first ("create KG 1-Gold …").');
        const st = cls.students.find(s => s.sample) ?? cls.students[0]; const cfg = R.config(cls.id);
        const list = FORMATS.filter(f => !a.term || f.term === a.term).map(f => {
          const res = R.compute(cls, cls.session, f.term, f.mode); const r = res.rows.find(x => x.student.id === st.id);
          return { ...f, mode_label: TERM_MODES[f.mode], in_use: cfg.term_modes[f.term] === f.mode, example: r?.average != null ? `${r.average.toFixed(2)}% · ${r.grade} ${r.remark}` : 'scores incomplete', preview: { class_id: cls.id, term: f.term, mode: f.mode, student: st.id } };
        });
        return { kind: 'FORMATS', headline: { label: `Report card formats · shown with ${st.name}'s real figures (${cls.arm})`, display: `${list.length} formats` },
          summary: `Every format is the same three settings — assessment components (${cfg.components.map(c => `${c.label} ${c.max}`).join(', ')} here), the grading scale (${scaleOf(cfg).name}) and how each term is calculated. ${cls.arm} uses: ${[1, 2, 3].map(t => `${TN[t]} — ${TERM_MODES[cfg.term_modes[t]].toLowerCase()}`).join('; ')}.`,
          insights: [`The three sample cards from the Africa team are reproduced exactly: First Term 69.40 / B3, Second Term 75.00 / A1, Third Term cumulative 73.87 / B2.`,
            `Second and Third Term can each be term-only or cumulative. Choose per class: "make KG 1 second term cumulative".`,
            `Any format can be previewed with real figures before it is used; nothing changes until the set-up is approved.`],
          columns: ['format', 'term', 'columns_on_the_card', 'when_to_use', 'example', 'in_use'],
          table: list.map(f => ({ format: f.title, term: TN[f.term], columns_on_the_card: f.columns, when_to_use: f.when, example: f.example, in_use: f.in_use ? 'Yes' : '' })),
          formats: list, rc: { class_id: cls.id, session: cls.session, term: list[0]?.term ?? 1, mode: list[0]?.mode, student: st.id }, student_card: true,
          lineage: { source: `Results · ${cls.arm} · Report Card Studio`, filters: { class: cls.arm }, as_of: ctx.clock.iso() },
          follow_ups: [`Make ${cls.name} second term cumulative`, `Generate third term cumulative report cards for ${cls.name}`, `How is the ${cls.name} report card calculated?`] };
      },
      output(run, format, q = {}) { const f = run.answer?.formats?.find(x => x.id === q.format) ?? run.answer?.formats?.[0]; if (!f) return null;
        return m.rcStudio.sample({ campusIds: ['ngb'], id: 'system' }, f.preview); },
    },

    create_class_arm: {
      connector: 'results.engine',
      resolve(a, ctx) {
        ensureNg(ctx);
        const p = parseClassName(a.class_name ?? a.class_ref);
        if (!p) throw new CCError('CC-RECORD-NOT-FOUND', `"${a.class_name ?? a.class_ref}" is not a class in the Nigerian structure.`, { field: 'class_name', suggestions: ALL_CLASSES.filter(c => /Primary|JSS 1|SSS 1|KG/.test(c.name)).slice(0, 8).map(c => ({ value: c.name, label: `${c.name} (${c.level})` })) });
        const armName = a.arm ? (String(a.arm).length <= 2 ? String(a.arm).toUpperCase() : titleCase(a.arm)) : p.arm ?? 'A';
        const arm = `${p.name}-${armName}`; const code = `BH/${p.name.split(' ')[0][0]}${p.name.split(' ')[1] ?? ''}${armName.slice(0, 3)}`.toUpperCase(); const id = norm(arm).replace(/^(.*?)(\d)(.*)$/, '$1$2-$3');
        if (R.classes(['ngb']).some(c => norm(c.arm) === norm(arm))) throw new CCError('CC-VALIDATION', `${arm} already exists.`, { field: 'arm' });
        const preset = a.preset ?? LEVEL_PRESET[p.level];
        const subjects = subjectIds((a.subjects?.length ? a.subjects : LEVEL_SUBJECTS[p.level]).map(titleCase));
        const session = a.session ?? currentSession();
        const students = (a.students ?? []).map(x => titleCase(x)).filter(Boolean);
        return { ...a, code, class_name: p.name, level: p.level, arm_name: armName, arm, class_id: id, preset, preset_name: PRESETS[preset].name, subjects, session, students, teacher: a.teacher ? titleCase(a.teacher).replace(/^(Mr|Mrs|Ms|Miss|Dr)\b\.?/, '$1.') : null, label: `New class arm · ${arm}` };
      },
      preview(a) {
        const n = a.students.length;
        return { model: { type: 'ops', title: `New class arm · ${a.arm}`, sub: `${R.school.name} · ${a.level} · session ${a.session}`,
          fields: ['class', 'arm', 'level', 'session', 'class_teacher', 'report_card', 'promotes_to', 'pupils', 'subjects'],
          labels: { class: 'Class', arm: 'Arm', level: 'Level', session: 'Session', class_teacher: 'Class teacher', report_card: 'Report card format', promotes_to: 'Promotes to', pupils: 'Pupils', subjects: 'Subjects' },
          class: a.class_name, arm: a.arm, level: a.level, session: a.session, class_teacher: a.teacher ?? 'Not assigned yet', report_card: a.preset_name, promotes_to: NEXT_CLASS[a.class_name], pupils: String(n), subjects: `${a.subjects.length} — the ${a.level} list (editable)`,
          table: n ? { columns: ['no', 'pupil', 'admission_no'], rows: a.students.map((s, i) => ({ no: i + 1, pupil: s, admission_no: `${a.code}/${String(i + 1).padStart(3, '0')}` })) } : null,
          note: `Subjects: ${a.subjects.map(s => s.name).join(' · ')}. The format, subjects and grading can be changed later in Report Card Studio. Scores start empty for all three terms.` },
          checks: { valid: true, errors: [], warnings: [!a.teacher ? 'No class teacher named — remarks and the class teacher\'s view need one.' : null, !n ? 'No pupils yet — add them now or later.' : null].filter(Boolean),
            effects: [`${a.arm} appears in Report Card Studio and the school structure`, `${a.subjects.length} subjects · ${n} pupil${n === 1 ? '' : 's'} · ${a.preset_name}`] } };
      },
      execute(a) {
        const db = m.db.rc;
        const students = a.students.map((name, i) => ({ id: `${a.code}/${String(i + 1).padStart(3, '0')}`, name, gender: '', dob: null, arm: a.arm }));
        const cls = { id: a.class_id, name: a.class_name, arm: a.arm, level: a.level, session: a.session, teacher: a.teacher ?? '—', preset: a.preset, subjects: a.subjects, students, next: NEXT_CLASS[a.class_name],
          scores: { [a.session]: { 1: {}, 2: {}, 3: {} } }, domains: { [a.session]: { 1: {}, 2: {}, 3: {} } }, present: { [a.session]: { 1: {}, 2: {}, 3: {} } }, remarks: { [a.session]: { 1: {}, 2: {}, 3: {} } }, created_by_cc: true };
        db.classes.push(cls); db.configs[cls.id] = structuredClone(PRESETS[a.preset]); m.db.writes++;
        return { records: [{ entity: 'class_arm', id: cls.id, label: cls.arm }], effects: [`${cls.arm} created with ${students.length} pupils and ${a.subjects.length} subjects`] };
      },
      verify(res, _ctx, a) { return !!R.cls(a.class_id); },
      undo(res, a) {
        const cls = R.cls(a.class_id); const has = Object.values(cls.scores[a.session] ?? {}).some(t => Object.keys(t).length);
        if (has) throw new CCError('CC-UNDO-BLOCKED', `${a.arm} already has scores; remove them before removing the class.`);
        m.db.rc.classes.splice(m.db.rc.classes.indexOf(cls), 1); delete m.db.rc.configs[a.class_id]; m.db.writes++; return { effects: [`${a.arm} removed`] };
      },
    },

    set_term_calendar: {
      connector: 'results.engine',
      resolve(a, ctx) {
        ensureNg(ctx);
        const session = a.session ?? currentSession(); const T = R.terms[session];
        if (!T) throw new CCError('CC-RECORD-NOT-FOUND', `Session ${session} is not set up.`, { field: 'session', suggestions: Object.keys(R.terms).map(s => ({ value: s, label: s })) });
        if (![1, 2, 3].includes(a.term)) throw new CCError('CC-VALIDATION', 'Which term?', { field: 'term', suggestions: [1, 2, 3].map(t => ({ value: t, label: TN[t] })) });
        const before = { ...T[a.term] }; const next = { ...before };
        for (const k of ['start', 'end', 'days_opened', 'next_term_begins']) if (a[k] != null) next[k] = a[k];
        if (a.start && !a.end && a.term < 3 && before.end && before.end < a.start) next.end = null;
        return { ...a, session, before, next, label: `Term calendar · ${TN[a.term]} ${session}` };
      },
      preview(a) {
        const F = [['start', 'Term begins', fmtDate], ['end', 'Term ends', fmtDate], ['days_opened', 'Days school opened (prints on cards)', v => v ?? '—'], ['next_term_begins', 'Next term begins (prints on cards)', fmtDate]];
        const rows = F.map(([k, l, f]) => ({ item: l, now: f(a.before[k]), new: f(a.next[k]), changed: a.before[k] !== a.next[k] ? 'changed' : '' }));
        const errors = []; const warnings = [];
        if (a.next.start && a.next.end && a.next.end < a.next.start) errors.push('The term ends before it begins.');
        if (a.next.end && a.next.next_term_begins && a.next.next_term_begins <= a.next.end) errors.push('"Next term begins" must be after the term ends.');
        // Many Nigerian schools count attendance twice a day (morning and afternoon), so "days opened" can be up to twice the weekdays.
        const wd = a.next.start && a.next.end ? weekdays(a.next.start, a.next.end) : null;
        if (wd && a.next.days_opened > 2 * wd) errors.push(`${a.next.days_opened} is more than twice the ${wd} weekdays in the term.`);
        else if (wd && a.next.days_opened > wd && a.next.days_opened !== a.before.days_opened) warnings.push(`${a.next.days_opened} is more than the ${wd} weekdays in the term — right if attendance is marked twice a day.`);
        if (a.next.start && a.next.end && !a.next.days_opened) warnings.push(`Days school opened is not set; the term has ${weekdays(a.next.start, a.next.end)} weekdays before holidays.`);
        const cards = m.db.rc.batches.filter(b => b.session === a.session && b.term === a.term && b.status === 'PUBLISHED').length;
        if (cards) warnings.push(`${cards} published batch${cards === 1 ? '' : 'es'} for this term keep the dates they were printed with; regenerate to print the new dates.`);
        return { model: { type: 'ops', title: `Term calendar · ${TN[a.term]} ${a.session}`, sub: `${R.school.name} · prints on every ${TN[a.term]} report card`, fields: [], table: { columns: ['item', 'now', 'new', 'changed'], rows } },
          checks: { valid: !errors.length, errors, warnings, effects: [`${rows.filter(r => r.changed).length} item${rows.filter(r => r.changed).length === 1 ? '' : 's'} change for ${TN[a.term]} ${a.session}`, 'Attendance percentages on cards use "Days school opened"'] } };
      },
      execute(a) { Object.assign(R.terms[a.session][a.term], a.next); m.db.writes++; return { records: [{ entity: 'term_calendar', id: `${a.session}-T${a.term}`, label: `${TN[a.term]} ${a.session}` }], effects: [`${TN[a.term]} ${a.session}: ${fmtDate(a.next.start)} – ${fmtDate(a.next.end)}${a.next.next_term_begins ? `; next term begins ${fmtDate(a.next.next_term_begins)}` : ''}`] }; },
      verify(res, _ctx, a) { const t = R.terms[a.session][a.term]; return ['start', 'end', 'days_opened', 'next_term_begins'].every(k => t[k] === a.next[k]); },
      undo(res, a) { Object.assign(R.terms[a.session][a.term], a.before); m.db.writes++; return { effects: ['Previous term dates restored'] }; },
    },
  };
}
