// LearnX AI Command Centre · academics commands. Shape of a command: see cc-commands.js.
/* eslint-disable no-unused-vars */
import { TN, ALL, STAFF, FIN, ACAD, ADM, SRC, sum, pct, addDays, titleCase, weekdays, askClass, askStudent, askTerm, rcCtx, latestTerm, modeFor, missingList,
  computeTerm, rcChecks, renderCards, renderBroadsheet, cardCodes, PRESETS, SCALES, TERM_MODES, scaleOf, NG_LEVELS, NEXT_CLASS, FORMATS, LEVEL_SUBJECTS, LEVEL_PRESET, subjectIds, docShell, docTable, esc, fmtDate, inWords, currencyWord } from './cc-cmd-shared.js';

export const ACADEMICS = [
  // ════════════ ACADEMICS · NIGERIA ════════════
  { name: 'school_structure', title: 'School structure, classes and term dates', area: 'Academics', kind: 'READ', roles: [...STAFF, 'visitor'], words: ['structure', 'classes', 'levels', 'arms', 'calendar', 'about'],
    example: 'show the school structure', match: [[/school structure|class structure|levels and classes|(which|what) classes|term (dates|calendar)|about the school/, 8]],
    async run(a, X) {
      const classes = await X.store.list('rc_classes'); const sessions = await X.store.list('terms'); const cur = sessions.map(s => s.id).sort().at(-1); const T = sessions.find(s => s.id === cur);
      const rows = NG_LEVELS.flatMap(l => l.classes.map(name => { const arms = classes.filter(c => c.name === name); return { level: l.group, class: name, arms: arms.map(c => `${c.arm} (${c.students.length})`).join(', ') || '—', teacher: arms.map(c => c.teacher).join(', ') }; }));
      return { title: 'School structure', headline: `${NG_LEVELS.length} levels · ${rows.length} classes · ${classes.length} arms in use`,
        summary: `${X.school.name}: Early Childhood (Creche, Nursery, KG), Primary 1–6, Junior Secondary (JSS 1–3) and Senior Secondary (SSS 1–3). Session ${cur}: ${[1, 2, 3].map(t => `${TN[t]} ${fmtDate(T[t].start)} – ${fmtDate(T[t].end)}`).join('; ')}.`,
        insights: ['Three terms per session; each term has its own report card, term-only or cumulative.', 'BECE at the end of JSS 3; WASSCE / NECO at the end of SSS 3.'],
        table: { columns: ['level', 'class', 'arms', 'teacher'], rows }, next: X.can('create_class_arm') ? ['create Primary 4-A with class teacher Mrs. Ngozi Eze and pupils Ada Obi, Musa Bello', 'formats'] : ['formats'] };
    } },

  { name: 'create_class_arm', title: 'Open a new class arm with its pupils', area: 'Academics', kind: 'WRITE', roles: ADM, words: [], example: 'create Primary 4-A with class teacher Mrs. Ngozi Eze and pupils Ada Obi, Musa Bello',
    match: [[/\b(create|add|open|new|set ?up|start)\b.*\b(creche|nursery|kg|primary|pry|jss|sss)\s*\d/, 8]], not: /report ?card|grading|scores?|result|broadsheet|remark/,
    args: e => ({ className: e.className, arm: e.armName ?? 'A', teacher: e.teacher ?? null, pupils: e.pupils ?? [] }), need: [{ key: 'className', ask: 'Which class (e.g. Primary 4)?' }],
    async plan(a, X) {
      const lv = NG_LEVELS.find(l => l.classes.includes(a.className)); const errors = [];
      if (!lv) errors.push(`"${a.className}" is not a class in the Nigerian structure.`);
      const arm = `${a.className}-${a.arm}`; if ((await X.store.list('rc_classes')).some(c => c.arm.toLowerCase() === arm.toLowerCase())) errors.push(`${arm} already exists.`);
      const subjects = lv ? subjectIds(LEVEL_SUBJECTS[lv.group]) : []; const preset = lv ? LEVEL_PRESET[lv.group] : 'ng-sample-tae'; Object.assign(a, { _arm: arm, _level: lv?.group, _subjects: subjects, _preset: preset });
      return { title: `New class arm · ${arm}`, fields: [['Class', a.className], ['Arm', arm], ['Level', lv?.group ?? '—'], ['Class teacher', a.teacher ?? 'Not assigned yet'], ['Report card format', PRESETS[preset].name], ['Promotes to', NEXT_CLASS[a.className] ?? '—'], ['Subjects', subjects.map(s => s.name).join(' · ')]],
        table: a.pupils.length ? { columns: ['no', 'pupil'], rows: a.pupils.map((p, i) => ({ no: i + 1, pupil: titleCase(p) })) } : null,
        checks: { errors, warnings: [!a.teacher ? 'No class teacher named yet.' : null, !a.pupils.length ? 'No pupils yet — you can add them later.' : null].filter(Boolean) }, effects: [`${arm} with ${a.pupils.length} pupils and ${subjects.length} subjects`] };
    },
    async execute(a, X) {
      const id = a._arm.toLowerCase().replace(/[^a-z0-9]+/g, '-'); const terms = (await X.store.list('terms')).map(s => s.id).sort(); const session = terms.at(-1); const code = a._arm.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const students = a.pupils.map((n, i) => ({ id: `BH/${code}/${String(i + 1).padStart(3, '0')}`, name: titleCase(n), gender: '', dob: null, arm: a._arm }));
      const empty = () => ({ [session]: { 1: {}, 2: {}, 3: {} } });
      await X.store.insert('rc_classes', { id, name: a.className, arm: a._arm, level: a._level, session, teacher: a.teacher ?? '—', preset: a._preset, subjects: a._subjects, students, next: NEXT_CLASS[a.className], scores: empty(), domains: empty(), present: empty(), remarks: empty(), run_no: X.run_no, source: SRC });
      await X.store.insert('rc_configs', { id, ...structuredClone(PRESETS[a._preset]) });
      for (const s of students) await X.store.insert('students', { id: s.id, name: s.name, gender: '', dob: null, classId: id, arm: a._arm, parent_name: '', parent_phone: '', status: 'Active', run_no: X.run_no, source: SRC });
      return { summary: `${a._arm} created with ${students.length} pupils and ${a._subjects.length} subjects.`, records: [{ col: 'rc_classes', id, label: a._arm }],
        undo: async () => { await X.store.remove('rc_classes', id); await X.store.remove('rc_configs', id); for (const s of students) await X.store.remove('students', s.id); return `${a._arm} removed.`; }, next: ['structure', `enter ${a._arm} first term mathematics exam scores: ${students.slice(0, 2).map((s, i) => `${s.name} ${50 + i * 7}`).join(', ')}`] };
    } },

  { name: 'set_term_dates', title: 'Set term dates (printed on every card)', area: 'Academics', kind: 'WRITE', roles: ADM, words: [], example: 'second term 2026/2027 begins 4 January 2027 and ends 1 April 2027, 60 days, next term begins 26 April 2027',
    match: [[/next term (begins|starts|resumes)|days (school )?opened|term (begins|starts|ends|calendar|dates)|resumption|\b(begins?|starts?|ends?)\b( on)? \d{1,2}(st|nd|rd|th)? [a-z]+ 20\d\d/, 9]],
    args: (e, t) => { const a = { term: e.term, session: e.session, days: e.days }; for (const d of e.dates ?? []) { const before = t.slice(Math.max(0, d.at - 28), d.at); if (/next term/.test(before)) a.next_term_begins = d.iso; else if (/(end|close|to|until)s?\b[^,]*$/.test(before)) a.end = d.iso; else a.start = d.iso; } return a; },
    need: [askTerm],
    async plan(a, X) {
      const sessions = await X.store.list('terms'); a.session ??= sessions.map(s => s.id).sort().at(-1); const S = sessions.find(s => s.id === a.session);
      const before = { ...S[a.term] }; const next = { ...before, ...(a.start ? { start: a.start } : {}), ...(a.end ? { end: a.end } : {}), ...(a.days ? { days_opened: a.days } : {}), ...(a.next_term_begins ? { next_term_begins: a.next_term_begins } : {}) }; a._next = next; a._before = before;
      const errors = []; const warnings = []; const wd = next.start && next.end ? weekdays(next.start, next.end) : null;
      if (next.start && next.end && next.end < next.start) errors.push('The term ends before it begins.'); if (next.end && next.next_term_begins && next.next_term_begins <= next.end) errors.push('“Next term begins” must be after the term ends.');
      if (wd && next.days_opened > 2 * wd) errors.push(`${next.days_opened} days is more than twice the ${wd} weekdays in the term.`); else if (wd && next.days_opened > wd) warnings.push(`${next.days_opened} is more than the ${wd} weekdays — right if attendance is taken twice a day.`);
      const rows = [['start', 'Term begins'], ['end', 'Term ends'], ['days_opened', 'Days school opened'], ['next_term_begins', 'Next term begins']].map(([k, l]) => ({ item: l, now: k === 'days_opened' ? before[k] ?? '—' : fmtDate(before[k]), new: k === 'days_opened' ? next[k] ?? '—' : fmtDate(next[k]), change: before[k] !== next[k] ? '●' : '' }));
      return { title: `${TN[a.term]} ${a.session} · dates`, fields: [['Session', a.session], ['Term', TN[a.term]]], table: { columns: ['item', 'now', 'new', 'change'], rows }, checks: { errors, warnings }, effects: [`Prints on every ${TN[a.term]} report card`] };
    },
    async execute(a, X) { await X.store.update('terms', a.session, { [a.term]: a._next }); return { summary: `${TN[a.term]} ${a.session} dates saved.`, records: [{ col: 'terms', id: a.session, label: TN[a.term] }], undo: async () => { await X.store.update('terms', a.session, { [a.term]: a._before }); return 'Previous dates restored.'; }, next: ['structure'] }; } },

  { name: 'report_card_formats', title: 'Report card formats (with real examples)', area: 'Academics', kind: 'READ', roles: ACAD, words: ['formats', 'templates'], example: 'which report card formats can we use for second term',
    match: [[/report ?card (formats?|templates?|types?|layouts?|samples?|options)|(which|what) formats?|sample report ?cards?/, 9]], args: e => ({ term: e.term }),
    async run(a, X) {
      const cls = (await X.store.list('rc_classes')).find(c => c.students.some(s => s.sample)) ?? (await X.classes())[0]; const st = cls.students.find(s => s.sample) ?? cls.students[0]; const cfg = await X.cfg(cls.id); const T = await X.terms(cls.session);
      const list = FORMATS.filter(f => !a.term || f.term === a.term).map(f => { const res = computeTerm(cls, cfg, cls.session, f.term, { mode: f.mode }); const r = res.rows.find(x => x.student.id === st.id); return { f, r, res }; });
      return { title: 'Report card formats', headline: `${list.length} formats · shown with ${st.name}'s real scores`,
        summary: 'Every report card is three settings: the assessment parts (e.g. Test 30 · Assignment 20 · Exam 70), the grading scale, and how each term is calculated (term only, with earlier totals shown, cumulative, or weighted). Choose per class and per term.',
        table: { columns: ['format', 'term', 'columns', 'example'], rows: list.map(({ f, r }) => ({ format: f.title, term: TN[f.term], columns: f.columns, example: r?.average != null ? `${r.average.toFixed(2)}% · ${r.grade} ${r.remark}` : '—' })) },
        docs: list.map(({ f, r, res }) => ({ title: f.title, html: renderCards(res, [r], cfg, X.school, T?.[f.term], { draft: true }) })),
        insights: ['The three sample cards from the Africa team are reproduced exactly: First Term 69.40 / B3, Second Term 75.00 / A1, Third Term cumulative 73.87 / B2.'], next: [`make ${cls.arm} second term cumulative`, `broadsheet ${cls.arm}`] };
    } },

  { name: 'configure_report_card', title: 'Set up a class report card', area: 'Academics', kind: 'WRITE', roles: ADM, words: ['configure', 'setup'], example: 'set up JSS 1-A report card with CA1 20, CA2 20 and exam 60, WAEC grading, third term cumulative',
    match: [[/\b(set ?up|configure|make|use|change)\b.*\b(report ?card|grading|cumulative|term only|components?|ca1|40 ?\/ ?60|30 ?\/ ?70|waec)\b/, 8], [/our own grading/, 9]],
    args: (e, t) => { const a = { classId: e.classId, bands: e.bands }; if (/40 ?\/ ?60|ca1 20|ca 20/.test(t)) a.preset = 'ng-jss-40-60'; else if (/30 ?\/ ?70|ca1 15/.test(t)) a.preset = 'ng-primary-30-70'; else if (/test.*assignment.*exam/.test(t)) a.preset = 'ng-sample-tae'; else if (/weighted/.test(t)) a.preset = 'ng-weighted-session';
      if (/waec|neco|a1/.test(t)) a.scale = 'WAEC'; else if (/a ?[–-] ?f|primary grading/.test(t)) a.scale = 'PRIMARY_AF'; else if (/early years|descriptive/.test(t)) a.scale = 'EARLY_YEARS';
      for (const [w, n] of [['first', 1], ['second', 2], ['third', 3]]) { const m = t.match(new RegExp(`${w} term (cumulative|term only|this term only|with (the )?(first|previous|earlier) (term )?totals?|weighted)`)); if (m) a[`term${n}`] = /cumulative/.test(m[1]) ? 'CUMULATIVE_AVERAGE' : /with/.test(m[1]) ? 'TERM_WITH_PREVIOUS' : /weighted/.test(m[1]) ? 'WEIGHTED' : 'TERM_ONLY'; }
      return a; },
    need: [askClass],
    async plan(a, X) {
      const cls = await X.cls(a.classId); const now = await X.cfg(a.classId); const nx = structuredClone(a.preset ? { ...PRESETS[a.preset], id: a.classId } : now);
      if (a.scale) { nx.scale = a.scale; delete nx.custom_scale; }
      if (a.bands?.length) { const b = [...a.bands].sort((x, y) => y.min - x.min); if (b.at(-1).min !== 0) b.push({ grade: 'F', min: 0 }); const R = ['Excellent', 'Very Good', 'Good', 'Credit', 'Fair', 'Pass']; nx.scale = 'CUSTOM'; nx.custom_scale = { name: "School's own scale", bands: b.map((x, i) => [x.grade, x.min, i === b.length - 1 ? 'Fail' : R[Math.min(i, R.length - 1)]]) }; }
      for (const n of [1, 2, 3]) if (a[`term${n}`]) nx.term_modes = { ...nx.term_modes, [n]: a[`term${n}`] };
      a._next = nx; a._before = now;
      const show = c => ({ comps: c.components.map(x => `${x.label} ${x.max}`).join(' · '), scale: `${scaleOf(c).name}: ${scaleOf(c).bands.map(b => `${b[0]} ≥${b[1]}`).join(', ')}`, t1: TERM_MODES[c.term_modes[1]], t2: TERM_MODES[c.term_modes[2]], t3: TERM_MODES[c.term_modes[3]] });
      const A = show(now), B = show(nx); const L = { comps: 'Assessment parts', scale: 'Grading', t1: 'First Term', t2: 'Second Term', t3: 'Third Term' };
      const rows = Object.keys(L).map(k => ({ setting: L[k], now: A[k], after: B[k], change: A[k] !== B[k] ? '●' : '' }));
      const total = sum(nx.components, c => c.max);
      return { title: `Report card set-up · ${cls.arm}`, fields: [['Class', cls.arm], ['Parts add up to', `${total} (score capped at ${nx.total_max ?? 100})`]], table: { columns: ['setting', 'now', 'after', 'change'], rows }, checks: { errors: total < 100 ? [`The parts only add up to ${total}; they must reach 100.`] : [], warnings: rows.some(r => r.change) ? [] : ['Nothing changes.'] }, effects: [`${rows.filter(r => r.change).length} settings change for ${cls.arm}`] };
    },
    async execute(a, X) { await X.store.update('rc_configs', a.classId, a._next); const cls = await X.cls(a.classId); return { summary: `${cls.arm} report card set-up saved.`, records: [{ col: 'rc_configs', id: a.classId, label: cls.arm }], undo: async () => { await X.store.update('rc_configs', a.classId, a._before); return 'Previous set-up restored.'; }, next: [`broadsheet ${cls.arm}`, 'formats'] }; } },

  { name: 'enter_scores', title: 'Enter or correct scores', area: 'Academics', kind: 'WRITE', roles: ACAD, words: ['scores', 'enter'], example: 'enter JSS 1-A first term mathematics exam scores: Abdullahi Yakubu 44, Blessing Okafor 51',
    match: [[/\b(enter|record|input|add|put|update|correct|change)\b.*\b(scores?|marks?|exam|test|assignment|ca\d?)\b/, 8], [/\b[A-Z]?[a-z]+ [A-Z]?[a-z]+ \d{1,3}\s*,/, 2]],
    args: e => ({ classId: e.classId, term: e.term, subject: e.subject, component: e.component, scores: e.scores ?? [] }),
    need: [askClass, { key: 'subject', ask: 'Which subject?', options: async (X, a) => a.classId ? (await X.cls(a.classId)).subjects.map(s => ({ label: s.name, value: s.name })) : [] },
      { key: 'component', ask: 'Which part?', options: async (X, a) => a.classId ? (await X.cfg(a.classId)).components.map(c => ({ label: `${c.label} (out of ${c.max})`, value: c.key })) : [] },
      { key: 'scores', ask: 'Type the scores, e.g. “Ada Obi 44, Musa Bello 51”', when: a => !a.scores?.length }],
    async plan(a, X) {
      const cls = await X.cls(a.classId); const cfg = await X.cfg(a.classId); a.term ??= latestTerm(cls); const sub = cls.subjects.find(s => s.name.toLowerCase() === String(a.subject).toLowerCase()) ?? cls.subjects.find(s => s.name.toLowerCase().startsWith(String(a.subject).toLowerCase().split(' ')[0]));
      let comp = cfg.components.find(c => c.key === a.component) ?? (a.component === 'ca' ? cfg.components.find(c => /ca/.test(c.key)) : null); const errors = []; const warnings = [];
      if (!sub) errors.push(`${a.subject} is not a subject in ${cls.arm}.`); if (!comp) errors.push(`${cls.arm} has no “${a.component}” part (it has ${cfg.components.map(c => c.label).join(', ')}).`);
      const cur = cls.scores[cls.session]?.[a.term] ?? {}; const rows = [];
      for (const x of a.scores) { const hits = cls.students.filter(s => s.name.toLowerCase() === x.name.toLowerCase() || s.name.toLowerCase().split(' ').includes(x.name.toLowerCase()));
        if (hits.length !== 1) { errors.push(hits.length ? `“${x.name}” matches more than one pupil.` : `“${x.name}” is not in ${cls.arm}.`); continue; }
        const st = hits[0]; const old = cur[st.id]?.[sub?.id]?.[comp?.key]; const bad = x.score !== 'ABS' && (x.score < 0 || x.score > (comp?.max ?? 100));
        if (bad) errors.push(`${st.name}: ${x.score} is more than the maximum ${comp?.max}.`);
        rows.push({ pupil: st.name, now: old ?? '—', new: x.score, flag: bad ? 'over max' : old != null && old !== x.score ? 'changed' : '', _id: st.id }); }
      Object.assign(a, { _sub: sub?.id, _comp: comp?.key, _rows: rows });
      const left = sub && comp ? cls.students.filter(s => cur[s.id]?.[sub.id]?.[comp.key] == null && !rows.some(r => r._id === s.id)).length : 0;
      if (left) warnings.push(`${left} pupils in ${cls.arm} still have no ${sub.name} ${comp.label} score.`);
      return { title: `${cls.arm} · ${TN[a.term]} · ${sub?.name ?? a.subject} · ${comp?.label ?? a.component} (out of ${comp?.max ?? '?'})`, fields: [['Class', cls.arm], ['Term', `${TN[a.term]} ${cls.session}`], ['Subject', sub?.name ?? a.subject], ['Part', comp ? `${comp.label} (max ${comp.max})` : a.component]], table: { columns: ['pupil', 'now', 'new', 'flag'], rows }, checks: { errors, warnings }, effects: [`${rows.length} scores saved`] };
    },
    async execute(a, X) {
      const cls = await X.cls(a.classId); const S = structuredClone(cls.scores); const before = structuredClone(cls.scores); const T = ((S[cls.session] ??= {})[a.term] ??= {});
      for (const r of a._rows) ((T[r._id] ??= {})[a._sub] ??= {})[a._comp] = r.new;
      await X.store.update('rc_classes', cls.id, { scores: S });
      return { summary: `${a._rows.length} scores saved for ${cls.arm} (${TN[a.term]}).`, records: [{ col: 'rc_classes', id: cls.id, label: `${a._rows.length} scores` }], undo: async () => { await X.store.update('rc_classes', cls.id, { scores: before }); return 'Scores restored.'; }, next: [`broadsheet ${cls.arm}`] };
    } },

  { name: 'add_remark', title: 'Teacher or head teacher remark', area: 'Academics', kind: 'WRITE', roles: ACAD, words: ['remark'], example: 'remark for Tobi Adeyemi: A cheerful pupil who must read more at home.',
    match: [[/\b(remark|comment)s?\b.*\bfor\b|\bremark\b.*:/, 8]], args: (e, t) => ({ studentId: e.studentId, text: e.text, by: /head/.test(t) ? 'head_teacher' : 'class_teacher', term: e.term }), need: [askStudent, { key: 'text', ask: 'What should the remark say?' }],
    async plan(a, X) { const s = await X.student(a.studentId); const cls = await X.cls(s.classId); a.term ??= latestTerm(cls); return { title: `Remark · ${s.name}`, fields: [['Pupil', s.name], ['Term', `${TN[a.term]} ${cls.session}`], ['From', a.by === 'head_teacher' ? 'Head teacher' : 'Class teacher'], ['Remark', a.text]], checks: { errors: [], warnings: [] }, effects: ['Prints on the report card'] }; },
    async execute(a, X) { const s = await X.student(a.studentId); const cls = await X.cls(s.classId); const R = structuredClone(cls.remarks); const before = structuredClone(cls.remarks); ((R[cls.session] ??= {})[a.term] ??= {})[s.id] = { ...(R[cls.session][a.term][s.id] ?? {}), [a.by]: a.text }; await X.store.update('rc_classes', cls.id, { remarks: R }); return { summary: `Remark saved for ${s.name}.`, records: [{ col: 'rc_classes', id: cls.id, label: 'remark' }], undo: async () => { await X.store.update('rc_classes', cls.id, { remarks: before }); return 'Remark removed.'; }, next: [`result ${s.name}`] }; } },

  { name: 'broadsheet', title: 'Class broadsheet (all pupils, all subjects)', area: 'Academics', kind: 'READ', roles: ACAD, words: ['broadsheet', 'masterlist', 'mastersheet'], example: 'broadsheet KG 1-Gold third term',
    match: [[/\b(broad ?sheet|master ?(list|sheet)|class results?|positions?)\b/, 8]], args: e => ({ classId: e.classId, term: e.term, kind: e.kind }), need: [askClass],
    async run(a, X) {
      const { cls, cfg, term, res, termInfo } = await rcCtx(X, a.classId, a.term, a.kind ? modeFor(await X.cfg(a.classId), a.term ?? latestTerm(await X.cls(a.classId)), a.kind) : undefined);
      const chk = rcChecks(cls, cfg, cls.session, term, termInfo, res); const miss = missingList(chk);
      return { title: `Broadsheet · ${cls.arm} · ${TN[term]} ${cls.session}`, headline: res.summary.class_average != null ? `Class average ${res.summary.class_average}%` : 'Results incomplete',
        summary: `${res.summary.complete} of ${res.summary.students} pupils have complete results (${res.mode_label.toLowerCase()}).${miss.length ? ` Not ready: ${miss[0]}.` : ' Ready to generate report cards.'}`,
        tiles: [{ label: 'Class average', value: res.summary.class_average != null ? `${res.summary.class_average}%` : '—' }, { label: 'Highest', value: res.summary.highest != null ? `${res.summary.highest}%` : '—' }, { label: 'Passed', value: `${res.summary.passed} of ${res.summary.complete}` }, { label: 'Problems', value: String(chk.errors), tone: chk.errors ? 'bad' : 'good' }],
        insights: miss.slice(0, 3), table: { columns: ['pos', 'pupil', 'average', 'grade'], rows: [...res.rows].sort((x, y) => (x.position ?? 999) - (y.position ?? 999)).map(r => ({ pos: r.position ?? '—', pupil: r.student.name, average: r.average != null ? r.average.toFixed(2) : 'incomplete', grade: r.grade ?? '' })) },
        docs: [{ title: 'Broadsheet', html: renderBroadsheet(res, cfg, X.school, termInfo, { draft: true }) }], next: miss.length ? [`enter scores ${cls.arm}`] : [`close term ${cls.arm}`, `report cards ${cls.arm}`] };
    } },

  { name: 'student_result', title: "A pupil's result and report card", area: 'Academics', kind: 'READ', roles: [...ACAD, 'parent'], words: ['result', 'results', 'grades', 'position'], example: "Tobi Adeyemi's first term result",
    match: [[/\b(result|results|grades?|position|report ?card|performance|scores?) (of|for)\b|'s ((first|second|third) )?(term )?(result|report ?card|grades?)|how did .* do/, 8], [/\b(result|results|grades|report ?card)\b/, 4]], not: /\b(enter|record|generate|publish|close)\b/,
    args: e => ({ studentId: e.studentId, term: e.term, kind: e.kind }), need: [askStudent],
    async run(a, X) {
      const s = await X.student(a.studentId); const cls = await X.cls(s.classId); const cfg = await X.cfg(cls.id); const term = a.term ?? latestTerm(cls);
      if (X.user.role === 'parent' && !(await X.store.list('rc_batches', { classId: cls.id, term, status: 'PUBLISHED' })).length) return { title: `${s.name} · ${TN[term]}`, headline: 'Not published yet', summary: `The school has not published ${TN[term]} report cards for ${cls.arm} yet. You will get a message when they are ready.` };
      const { res, termInfo } = await rcCtx(X, cls.id, term, a.kind ? modeFor(cfg, term, a.kind) : undefined); const r = res.rows.find(x => x.student.id === s.id);
      return { title: `${s.name} · ${TN[term]} ${cls.session}`, headline: r.average != null ? `${r.average.toFixed(2)}% · ${r.grade} ${r.remark}` : 'Incomplete', summary: r.average != null ? `${s.name} scored an average of ${r.average.toFixed(2)}% (${r.grade}, ${r.remark}) — position ${r.position} of ${r.in_class} in ${cls.arm}.${r.promotion ? ' ' + r.promotion.text + '.' : ''}` : `${s.name}'s ${TN[term]} scores are not complete yet.`,
        tiles: [{ label: 'Average', value: r.average != null ? `${r.average.toFixed(2)}%` : '—' }, { label: 'Grade', value: r.grade ?? '—' }, { label: 'Position', value: r.position ? `${r.position} of ${r.in_class}` : '—' }],
        table: { columns: ['subject', 'total', 'grade'], rows: r.subjects.map(x => ({ subject: x.name, total: x.score ?? '—', grade: x.grade ?? '' })) },
        docs: [{ title: `Report card · ${s.name}`, html: renderCards(res, [r], cfg, X.school, termInfo, { draft: true }) }], next: [`broadsheet ${cls.arm}`] };
    } },

  { name: 'generate_report_cards', title: 'Generate report cards for a class (termly or cumulative)', area: 'Academics', kind: 'WRITE', roles: ACAD, words: ['reportcards', 'cards', 'generate'],
    example: 'generate third term cumulative report cards for KG 1', match: [[/\b(generate|prepare|make|create|produce|print|issue)\b.*\breport ?cards?\b|^report ?cards?\b/, 9]], not: /\bpublish\b|\bformats?\b|\btemplates?\b/,
    args: e => ({ classId: e.classId, term: e.term, kind: e.kind }), need: [askClass],
    async plan(a, X) {
      const cls = await X.cls(a.classId); const cfg = await X.cfg(cls.id); a.term ??= latestTerm(cls); const mode = modeFor(cfg, a.term, a.kind); a._mode = mode;
      const { res, termInfo } = await rcCtx(X, cls.id, a.term, mode); const chk = rcChecks(cls, cfg, cls.session, a.term, termInfo, res);
      const top = [...res.rows].sort((x, y) => (x.position ?? 999) - (y.position ?? 999));
      return { title: `${TN[a.term]} report cards · ${cls.arm}`, fields: [['Class', cls.arm], ['Term', `${TN[a.term]} ${cls.session}`], ['Calculated as', TERM_MODES[mode]], ['Cards', String(res.rows.length)], ['Class average', res.summary.class_average != null ? `${res.summary.class_average}%` : '—']],
        table: { columns: ['pos', 'pupil', 'average', 'grade'], rows: top.map(r => ({ pos: r.position ?? '—', pupil: r.student.name, average: r.average?.toFixed(2) ?? 'incomplete', grade: r.grade ?? '' })) },
        checks: { errors: missingList(chk), warnings: chk.items.filter(i => i.severity === 'warn').map(i => i.text) }, effects: [`${res.rows.length} report cards with verification codes`, 'A class broadsheet'],
        doc: renderCards(res, top.slice(0, 2), cfg, X.school, termInfo, { draft: true }) };
    },
    async execute(a, X) {
      const cls = await X.cls(a.classId); const cfg = await X.cfg(cls.id); const { res, termInfo } = await rcCtx(X, cls.id, a.term, a._mode); const codes = cardCodes(res, cls.id, cls.session, a.term);
      const id = `RCB-${cls.id}-${cls.session.replace('/', '')}-T${a.term}`; const old = await X.store.get('rc_batches', id);
      const batch = { id, classId: cls.id, session: cls.session, term: a.term, mode: a._mode, status: 'GENERATED', cards: res.rows.length, codes, run_no: X.run_no, source: SRC, date: X.today };
      if (old) await X.store.update('rc_batches', id, batch); else await X.store.insert('rc_batches', batch);
      const html = renderCards(res, res.rows, cfg, X.school, termInfo, { verification: codes, docNo: id });
      return { summary: `${res.rows.length} ${TN[a.term]} report cards generated for ${cls.arm} (class average ${res.summary.class_average}%). Print them, or say “publish ${cls.arm} ${TN[a.term].toLowerCase()}” to send them to parents.`,
        records: [{ col: 'rc_batches', id, label: `${res.rows.length} cards` }], docs: [{ title: `All ${res.rows.length} report cards`, html }, { title: 'Broadsheet', html: renderBroadsheet(res, cfg, X.school, termInfo, { draft: false }) }],
        undo: async () => { if (old) await X.store.update('rc_batches', id, old); else await X.store.remove('rc_batches', id); return 'Report card batch withdrawn.'; }, next: [`publish ${cls.arm} ${TN[a.term].toLowerCase()} report cards`] };
    } },

  { name: 'publish_report_cards', title: 'Publish report cards to parents', area: 'Academics', kind: 'WRITE', roles: ADM, words: ['publish'], example: 'publish KG 1 third term report cards',
    match: [[/\bpublish\b|\brelease\b.*\b(results?|report ?cards?)\b|\bsend\b.*\breport ?cards?\b/, 9]], args: e => ({ classId: e.classId, term: e.term }), need: [askClass],
    async plan(a, X) {
      const cls = await X.cls(a.classId); a.term ??= latestTerm(cls); const b = await X.store.get('rc_batches', `RCB-${cls.id}-${cls.session.replace('/', '')}-T${a.term}`); const n = cls.students.length;
      return { title: `Publish ${TN[a.term]} report cards · ${cls.arm}`, fields: [['Class', cls.arm], ['Term', `${TN[a.term]} ${cls.session}`], ['Cards', b ? String(b.cards) : 'not generated'], ['Parents told by', 'SMS']], checks: { errors: b ? [] : [`${TN[a.term]} cards for ${cls.arm} have not been generated yet. Say “generate ${TN[a.term].toLowerCase()} report cards for ${cls.arm}”, or “close term ${cls.arm}” to do both.`], warnings: b?.status === 'PUBLISHED' ? ['Already published — parents will be told again.'] : [] },
        effects: [`${n} parents can see the card in the parent portal`, `${n} SMS: “${cls.arm} ${TN[a.term]} report card is ready”`] };
    },
    async execute(a, X) {
      const cls = await X.cls(a.classId); const id = `RCB-${cls.id}-${cls.session.replace('/', '')}-T${a.term}`; await X.store.update('rc_batches', id, { status: 'PUBLISHED', published_at: X.today, published_by: X.user.name });
      const studs = await X.students({ classId: cls.id }); for (const s of studs) { const n = await X.next('message'); await X.store.insert('messages', { id: `MSG-${n}`, to: s.parent_name, phone: s.parent_phone, studentId: s.id, channel: 'SMS', text: `Dear ${s.parent_name || 'Parent'}, ${s.name}'s ${TN[a.term]} report card is ready in the LearnX parent portal. — ${X.school.short}`, status: X.sendMessages ? 'Sent' : 'Queued', date: X.today, run_no: X.run_no, source: SRC }); }
      return { summary: `${TN[a.term]} report cards for ${cls.arm} published; ${studs.length} parents told.`, records: [{ col: 'rc_batches', id, label: 'Published' }], undo: async () => { await X.store.update('rc_batches', id, { status: 'GENERATED' }); return 'Unpublished.'; }, next: [] };
    } },

];
