// Command adapters for Report Card Studio (Results module). Same contract as every other adapter:
// READ → read(); writes → resolve() → preview() (validate-only) → execute() → verify(); outputs for printing.
import { CCError, sha256 } from './core.js';
import { AFFECTIVE, PSYCHOMOTOR } from './ng-fixtures.js';
import { PRESETS, SCALES, scaleOf, TERM_MODES, ordinal, renderCards, renderBroadsheet, broadsheetCsv, subjectTotal, cardCodes, suggestRemarks } from './reportcards.js';

const f2 = v => v == null ? '—' : Number(v).toFixed(2);
const TN = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };
const MODE_FOR_KIND = { termly: t => (t > 1 ? 'TERM_WITH_PREVIOUS' : 'TERM_ONLY'), cumulative: () => 'CUMULATIVE_AVERAGE' };

export function buildNext(cfg, a) {
  let next = structuredClone(a.preset ? PRESETS[a.preset] : cfg);
  const ALIAS = { '1stca': 'ca1', firstca: 'ca1', ca1: 'ca1', '2ndca': 'ca2', secondca: 'ca2', ca2: 'ca2', '3rdca': 'ca3', ca3: 'ca3', exam: 'exam', examination: 'exam', test: 'test', assignment: 'assignment', ca: 'ca', project: 'project', classwork: 'classwork', homework: 'homework' };
  if (a.components) next.components = a.components.map((c, i) => { const n = c.label.toLowerCase().replace(/[^a-z0-9]+/g, ''); const existing = cfg.components.find(x => x.label.toLowerCase().replace(/[^a-z0-9]+/g, '') === n); return { key: existing?.key ?? ALIAS[n] ?? (n || `c${i + 1}`), label: c.label, max: c.max }; });
  if (a.scale) next.scale = a.scale;
  // Edition 12: the school's own grading bands, e.g. A 70 · B 60 · C 50 · D 45 · E 40 · F 0 (highest first; the last band starts at 0).
  if (a.bands?.length) { const b = [...a.bands].sort((x, y) => y.min - x.min); if (b.at(-1).min !== 0) b.push({ grade: 'F', min: 0, remark: 'Fail' });
    next.scale = 'CUSTOM'; next.custom_scale = { name: 'School scale (' + b.map(x => x.grade).join('–').replace(/–(?=[^–]*$)/, '–') + ')', bands: b.map((x, i) => [x.grade, x.min, x.remark || (i === b.length - 1 ? 'Fail' : ['Excellent', 'Very Good', 'Good', 'Credit', 'Fair', 'Pass', 'Pass', 'Pass', 'Pass', 'Pass', 'Pass'][Math.round(i * 5 / Math.max(1, b.length - 2))] ?? 'Pass')]) }; }
  else if (a.scale && a.scale !== 'CUSTOM') delete next.custom_scale;
  for (const t of [1, 2, 3]) if (a[`term${t}_mode`]) next.term_modes = { ...next.term_modes, [t]: a[`term${t}_mode`] };
  if (a.weights) next.weights = { 1: a.weights[0], 2: a.weights[1], 3: a.weights[2] };
  next.show = { ...next.show, ...(a.show_position != null ? { position: a.show_position } : {}), ...(a.show_subject_position != null ? { subject_position: a.show_subject_position } : {}), ...(a.show_class_stats != null ? { class_stats: a.show_class_stats } : {}) };
  if (a.pass_mark != null) next.promotion = { ...next.promotion, pass_mark: a.pass_mark, trial_mark: Math.min(next.promotion.trial_mark, a.pass_mark - 1) };
  if (a.theme) next.theme = a.theme;
  if (a.preset) next.name = PRESETS[a.preset].name; else if (a.components) next.name = next.components.map(c => `${c.label} ${c.max}`).join(' · ');
  return next;
}

export function rcAdapters(m) {
  const R = m.results;
  const ctxClass = (a, ctx) => {
    let cls = a.class_ref ? R.findClass(a.class_ref, ctx.scope.campusIds) : null;
    const sref = a.student_ref ?? a.remarks?.[0]?.student_ref ?? a.ratings?.[0]?.student_ref;
    if (!cls && sref) { const st = R.findStudent(null, sref); cls = st ? R.classOfStudent(st.id) : null; }
    if (!cls) { const list = R.classes(ctx.scope.campusIds); if (list.length === 1) cls = list[0]; else throw new CCError('CC-RECORD-NOT-FOUND', 'Which class?', { field: 'class_ref', suggestions: list.map(c => ({ value: c.arm, label: c.arm })) }); }
    if (ctx.user.classIds && !ctx.user.classIds.includes(cls.id)) throw new CCError('CC-PERMISSION', `You are not the teacher of ${cls.arm}. ${R.school.head} or that class's teacher can do this.`, { whoCan: [R.school.head] });
    const session = a.session ?? cls.session; const term = a.term ?? R.currentTerm(cls);
    return { cls, session, term, cfg: R.config(cls.id), info: R.terms[session]?.[term] };
  };
  const lineage = (ctx, cls, session, term) => ({ source: `Results · ${cls.arm} · ${TN[term]} ${session}`, filters: { class: cls.arm, term: TN[term], session }, as_of: ctx.clock.iso() });

  const settingsRows = (cfg) => [
    { setting: 'Assessment components', value: cfg.components.map(c => `${c.label} /${c.max}`).join(' · ') + ` (total capped at ${cfg.total_max})` },
    { setting: 'Grading scale', value: `${scaleOf(cfg).name}: ` + scaleOf(cfg).bands.map(b => `${b[0]} ≥${b[1]}`).join(', ') },
    { setting: 'First Term', value: TERM_MODES[cfg.term_modes[1]] }, { setting: 'Second Term', value: TERM_MODES[cfg.term_modes[2]] },
    { setting: 'Third Term', value: TERM_MODES[cfg.term_modes[3]] + (cfg.term_modes[3] === 'WEIGHTED' ? ` (${[1, 2, 3].map(t => cfg.weights[t]).join('/')})` : '') },
    { setting: 'Positions', value: [cfg.show.position ? 'class position (ties share)' : null, cfg.show.subject_position ? 'subject position' : null].filter(Boolean).join(' · ') || 'not shown' },
    { setting: 'Class statistics', value: cfg.show.class_stats ? 'class average, highest, lowest per subject' : 'not shown' },
    { setting: 'Promotion (Third Term)', value: cfg.promotion.enabled ? `average ≥ ${cfg.promotion.pass_mark}% promoted; ${cfg.promotion.trial_mark}–${cfg.promotion.pass_mark - 1}% on trial${cfg.promotion.required?.length ? `; needs ≥ ${cfg.promotion.required[0].min}% in ${cfg.promotion.required.map(r => r.subject).join(', ')}` : ''}` : 'off' },
    { setting: 'Also on the card', value: ['attendance', 'age from date of birth', 'affective and psychomotor ratings (1–5)', 'class teacher and head teacher remarks', 'next term date', 'signature, stamp, verification code'].join(' · ') },
  ];

  function batchOutput(run, format, q = {}) {
    const a = run.resolved; const batch = run.result ? m.db.rc.batches.find(b => b.id === run.result.records[0].id) : null;
    return fileFor(a, batch, format, q);
  }
  function fileFor(a, batch, format, q = {}) {
    const cls = R.cls(a.class_id); const school = batch?.school ?? R.school; const info = R.terms[a.session][a.term];
    const res = batch?.snapshot ?? R.compute(cls, a.session, a.term, a.mode); const cfg = batch?.config ?? R.config(cls.id);
    const draft = !batch || false;
    if (format === 'broadsheet') return { contentType: 'text/html; charset=utf-8', filename: `${cls.arm}-${TN[a.term]}-broadsheet.html`, body: renderBroadsheet(res, cfg, school, info, { draft: !batch }) };
    if (format === 'broadsheet_csv') return { contentType: 'text/csv; charset=utf-8', filename: `${cls.arm}-${TN[a.term]}-broadsheet.csv`, body: broadsheetCsv(res) };
    const rows = q.student ? res.rows.filter(r => r.student.id === q.student || r.student.name === q.student) : res.rows;
    return { contentType: 'text/html; charset=utf-8', filename: `${cls.arm}-${TN[a.term]}-report-cards${q.student ? '-' + q.student : ''}.html`,
      body: renderCards(res, rows, cfg, school, info, { draft, docNo: batch?.batch_no ?? null, verify: batch ? r => batch.codes[r.student.id] : null, issued: info?.issue_date }) };
  }

  function answerOutput(run, format, q = {}) {
    const rc = run.answer?.rc; if (!rc) return null; const cls = R.cls(rc.class_id); const info = R.terms[rc.session][rc.term];
    const res = R.compute(cls, rc.session, rc.term, rc.mode); const cfg = R.config(cls.id);
    if (format === 'broadsheet') return { contentType: 'text/html; charset=utf-8', filename: `${cls.arm}-${TN[rc.term]}-broadsheet-draft.html`, body: renderBroadsheet(res, cfg, R.school, info, { draft: true }) };
    if (format === 'broadsheet_csv') return { contentType: 'text/csv; charset=utf-8', filename: `${cls.arm}-${TN[rc.term]}-broadsheet.csv`, body: broadsheetCsv(res) };
    const sid = q.student ?? rc.student; const rows = sid ? res.rows.filter(r => r.student.id === sid || r.student.name === sid) : res.rows;
    return { contentType: 'text/html; charset=utf-8', filename: `${cls.arm}-${TN[rc.term]}-${sid ?? 'class'}-draft.html`, body: renderCards(res, rows, cfg, R.school, info, { draft: true }) };
  }

  // Read-only facade for the Report Card Studio screen (class list, score grid, batches, batch prints).
  // Same scoping rules as the commands: the user's campus, and a class teacher only sees their own classes.
  const studio = {
    visible: user => R.classes(user.campusIds).filter(c => !user.classIds || user.classIds.includes(c.id)),
    own(user, id) { const c = studio.visible(user).find(x => x.id === id); if (!c) throw new CCError('CC-PERMISSION', 'You cannot open that class.'); return c; },
    classes(user) {
      return studio.visible(user).map(c => { const cfg = R.config(c.id); const t = R.currentTerm(c); return { id: c.id, arm: c.arm, level: c.level, teacher: c.teacher, session: c.session, current_term: t, students: c.students.length,
        subjects: c.subjects.map(s => ({ id: s.id, name: s.name })), config: { name: cfg.name, components: cfg.components, total_max: cfg.total_max, scale: cfg.scale, scale_name: scaleOf(cfg).name, term_modes: cfg.term_modes, term_mode_labels: Object.fromEntries([1, 2, 3].map(x => [x, TERM_MODES[cfg.term_modes[x]]])) },
        settings: settingsRows(cfg), batches: m.db.rc.batches.filter(b => b.class_id === c.id).map(b => ({ id: b.id, batch_no: b.batch_no, term: b.term, session: b.session, mode: b.mode, mode_label: TERM_MODES[b.mode], status: b.status, cards: b.cards.length, by: b.by })) }; });
    },
    presets: () => Object.entries(PRESETS).map(([id, p]) => ({ id, name: p.name, components: p.components, scale: p.scale, term_modes: p.term_modes, note: p.note ?? '' })),
    grid(user, q) {
      const c = studio.own(user, q.class_id); const cfg = R.config(c.id); const session = q.session ?? c.session; const term = Number(q.term ?? R.currentTerm(c)); const sub = c.subjects.find(s => s.id === q.subject_id) ?? c.subjects[0];
      const S = c.scores[session]?.[term] ?? {};
      return { class_id: c.id, arm: c.arm, session, term, subject: sub, components: cfg.components, total_max: cfg.total_max,
        students: c.students.map(st => { const row = S[st.id]?.[sub.id] ?? {}; const t = subjectTotal(cfg, row); return { id: st.id, name: st.name, values: Object.fromEntries(cfg.components.map(k => [k.key, row[k.key] ?? null])), total: t.total, missing: t.missing ?? [] }; }),
        progress: c.subjects.map(s => ({ id: s.id, name: s.name, complete: c.students.filter(st => { const t = subjectTotal(cfg, S[st.id]?.[s.id]); return t.total != null || t.exempt; }).length, of: c.students.length })) };
    },
    remarks(user, q) {
      const c = studio.own(user, q.class_id); const session = q.session ?? c.session; const term = Number(q.term ?? R.currentTerm(c));
      const res = R.compute(c, session, term); const rem = c.remarks[session]?.[term] ?? {}; const dom = c.domains[session]?.[term] ?? {};
      return { class_id: c.id, arm: c.arm, session, term, affective: AFFECTIVE, psychomotor: PSYCHOMOTOR,
        students: res.rows.map(r => ({ id: r.student.id, name: r.student.name, photo: r.student.photo ?? null, average: r.average, grade: r.grade ?? null, position: r.position ?? null,
          suggested: r.suggested, remarks: rem[r.student.id] ?? {}, domains: dom[r.student.id] ?? { affective: {}, psychomotor: {} } })) };
    },
    school: () => ({ ...R.school }),
    verify: code => { const v = R.verify(code); if (v.status !== 'PUBLISHED') return { code: v.code, status: v.status };
      return { code: v.code, status: v.status, school: (v.batch.school ?? R.school).name, pupil: v.row.student.name, class: v.cls.arm, term: TN[v.batch.term], session: v.batch.session, report: TERM_MODES[v.batch.mode], overall: v.row.average, grade: v.row.grade, remark: v.row.remark, position: v.row.position, in_class: v.row.in_class, batch_no: v.batch.batch_no }; },
    batchFile(user, id, format, q) { const b = m.db.rc.batches.find(x => x.id === id); if (!b) throw new CCError('CC-RECORD-NOT-FOUND', 'No such batch'); studio.own(user, b.class_id); return fileFor(b, b, format, q); },
  };
  m.rcStudio = studio;

  return {
    report_card_settings: {
      connector: 'results.engine',
      read(a, ctx) {
        const { cls, cfg } = ctxClass(a, ctx);
        return { kind: 'ANSWER', headline: { label: `${cls.arm} report card set-up (${cls.level})`, display: cfg.name }, columns: ['setting', 'value'], table: settingsRows(cfg),
          lineage: lineage(ctx, cls, cls.session, R.currentTerm(cls)), follow_ups: [`Show the ${cls.arm} broadsheet`, `Generate report cards for ${cls.arm}`], exports: ['csv'] };
      },
    },

    class_broadsheet: {
      connector: 'results.engine', output: answerOutput,
      read(a, ctx) {
        const { cls, session, term, info } = ctxClass(a, ctx);
        const res = R.compute(cls, session, term, a.mode); const ck = R.check(cls, session, term, res);
        const sorted = [...res.rows].sort((x, y) => (x.position ?? 999) - (y.position ?? 999));
        const subs = cls.subjects.map(s => s.name.split(' ')[0].slice(0, 7));
        return { kind: 'ANSWER', headline: { label: `${cls.arm} · ${TN[term]} ${session} · ${res.mode_label}`, display: res.summary.class_average != null ? `Class average ${f2(res.summary.class_average)}%` : `${res.summary.complete} of ${res.summary.students} results complete` },
          receipts: res.summary.students,
          columns: ['pos', 'student', ...subs, 'average', 'grade'],
          table: sorted.map(r => ({ pos: r.position ? ordinal(r.position) : '—', student: r.student.name, ...Object.fromEntries(r.subjects.map((s, i) => [subs[i], s.score == null ? (s.missing?.length ? 'missing' : '') : res.cumulative ? f2(s.score) : s.score])), average: f2(r.average), grade: r.grade ?? '' })),
          checks: ck, rc: { class_id: cls.id, session, term, mode: res.mode },
          lineage: lineage(ctx, cls, session, term), exports: ['csv', 'pdf'], rc_outputs: ['broadsheet', 'reportcards'],
          follow_ups: ck.ok ? [`Generate ${TN[term].toLowerCase()} report cards for ${cls.arm}`] : ck.items.filter(i => i.severity === 'error').slice(0, 2).map(i => `Enter ${cls.arm} ${i.text.split(':')[0]} scores`) };
      },
    },

    student_result: {
      connector: 'results.engine', output: answerOutput,
      read(a, ctx) {
        const { cls, session, term, cfg } = ctxClass(a, ctx);
        const st = R.findStudent(cls, a.student_ref);
        if (!st) throw new CCError('CC-RECORD-NOT-FOUND', `No student "${a.student_ref}" in ${cls.arm}.`, { field: 'student_ref', suggestions: cls.students.slice(0, 6).map(s => ({ value: s.name, label: s.name })) });
        const res = R.compute(cls, session, term, a.mode); const r = res.rows.find(x => x.student.id === st.id);
        return { kind: 'ANSWER', headline: { label: `${st.name} · ${cls.arm} · ${TN[term]} ${session}${res.cumulative ? ' (cumulative)' : ''}`, display: r.average != null ? `${f2(r.average)}% · ${r.grade} ${r.remark} · ${r.position ? ordinal(r.position) + ' of ' + r.in_class : ''}` : 'Result incomplete' },
          columns: ['subject', ...(res.mode !== 'TERM_ONLY' ? [1, 2].filter(t => t < term).map(t => `term ${t}`) : []), ...cfg.components.map(c => c.label.toLowerCase()), 'total', ...(res.cumulative ? ['cumulative'] : []), 'grade', 'remark'],
          table: r.subjects.map(s => ({ subject: s.name, ...Object.fromEntries(s.previous.map(p => [`term ${p.term}`, p.total ?? '—'])), ...Object.fromEntries(cfg.components.map(c => [c.label.toLowerCase(), s.components[c.key] ?? '—'])), total: s.term_total ?? '—', ...(res.cumulative ? { cumulative: f2(s.score) } : {}), grade: s.grade ?? '', remark: s.remark ?? '' })),
          totals: { amount: `${r.term_total}` }, rc: { class_id: cls.id, session, term, mode: res.mode, student: st.id }, student_card: true,
          extra: { attendance: `${r.present ?? '—'} of ${R.terms[session]?.[term]?.days_opened ?? '—'} days`, promotion: r.promotion?.text ?? null, remarks: r.remarks.class_teacher || r.suggested.class_teacher },
          lineage: lineage(ctx, cls, session, term), exports: ['csv', 'pdf'], rc_outputs: ['reportcards'], follow_ups: [`Show the ${cls.arm} broadsheet`, term > 1 ? `How did ${st.name} do in ${TN[term - 1].toLowerCase()}?` : null].filter(Boolean) };
      },
    },

    configure_report_card: {
      connector: 'results.engine',
      resolve(a, ctx) { const { cls, cfg } = ctxClass(a, ctx); return { ...a, class_id: cls.id, class_ref: cls.arm, label: `Report card set-up · ${cls.arm}`, next: buildNext(cfg, a) }; },
      applyEdits(a, e) { const n = { ...a, ...e }; n.next = buildNext(R.config(a.class_id), n); return n; },
      preview(a) {
        const cls = R.cls(a.class_id); const cur = R.config(cls.id); const next = a.next;
        const sum = next.components.reduce((s, c) => s + c.max, 0);
        // Effect on scores already entered (this session): anything above the new maxima.
        const over = []; for (const [t, byStudent] of Object.entries(cls.scores[cls.session] ?? {})) for (const [sid, subs] of Object.entries(byStudent)) for (const [subId, row] of Object.entries(subs))
          for (const c of next.components) if (row[c.key] != null && Number(row[c.key]) > c.max) over.push(`T${t} ${cls.students.find(s => s.id === sid)?.name} · ${cls.subjects.find(s => s.id === subId)?.name} ${c.label} ${row[c.key]}`);
        const keysChanged = next.components.map(c => c.key).join() !== cur.components.map(c => c.key).join();
        const rows = settingsRows(cur).map((r, i) => ({ setting: r.setting, now: r.value, new: settingsRows(next)[i].value, changed: r.value !== settingsRows(next)[i].value }));
        return { model: { type: 'rc_config', title: `Report card set-up · ${cls.arm}`, class_ref: cls.arm, rows, preset: a.preset ?? null, components: next.components, scale: next.scale, term1_mode: next.term_modes[1], term2_mode: next.term_modes[2], term3_mode: next.term_modes[3], theme: next.theme },
          checks: { valid: true, errors: [],
            warnings: [sum !== next.total_max ? `Components add up to ${sum}; the total will be capped at ${next.total_max} and any total above it is flagged.` : null,
              over.length ? `${over.length} scores already entered are above the new maxima (e.g. ${over.slice(0, 2).join('; ')}). They will be flagged before report cards can be generated.` : null,
              keysChanged ? 'Component names change: scores already entered under the old components stay stored but are not used by this set-up.' : null].filter(Boolean),
            effects: [`${rows.filter(r => r.changed).length} setting${rows.filter(r => r.changed).length === 1 ? '' : 's'} change for ${cls.arm}`, 'Report cards already published are not changed; the next generation uses the new set-up'] } };
      },
      execute(a) { const cls = R.cls(a.class_id); R.setConfig(cls, a.next); return { records: [{ entity: 'report_card_config', id: cls.id, label: `${cls.arm} report card set-up` }], effects: [`${cls.arm} now uses: ${a.next.name}`] }; },
      verify(res, a) { return true; },
    },

    enter_scores: {
      connector: 'results.engine',
      resolve(a, ctx) {
        const { cls, session, term, cfg } = ctxClass(a, ctx);
        const sub = R.findSubject(cls, a.subject_ref);
        let comp = null;
        if (a.component) { const q = String(a.component).toLowerCase().replace(/[^a-z0-9]/g, ''); comp = cfg.components.find(c => c.key === q || c.label.toLowerCase().replace(/[^a-z0-9]/g, '') === q || (q.includes('1') && c.key.includes('1')) || (q.includes('2') && c.key.includes('2')) || c.label.toLowerCase().startsWith(q.slice(0, 4)));
          if (!comp) throw new CCError('CC-RECORD-NOT-FOUND', `${cls.arm} report cards have no component "${a.component}".`, { field: 'component', suggestions: cfg.components.map(c => ({ value: c.label, label: `${c.label} (/${c.max})` })) }); }
        const unknown = []; const entries = [];
        for (const s of a.scores) {
          const st = R.findStudent(cls, s.student_ref); if (!st) { unknown.push(s.student_ref); continue; }
          const values = comp ? { [comp.key]: s.value } : Object.fromEntries(Object.entries(s.values ?? {}).map(([k, v]) => [cfg.components.find(c => c.key === k || c.label.toLowerCase() === k.toLowerCase())?.key ?? k, v]));
          entries.push({ student_id: st.id, student: st.name, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, /^(abs|ex)$/i.test(String(v)) ? String(v).toUpperCase() : Number(v)])) });
        }
        if (unknown.length && !entries.length) throw new CCError('CC-RECORD-NOT-FOUND', `No student "${unknown[0]}" in ${cls.arm}.`, { field: 'scores', suggestions: cls.students.slice(0, 6).map(x => ({ value: x.name, label: x.name })) });
        return { ...a, class_id: cls.id, class_ref: cls.arm, session, term, subject_id: sub.id, subject: sub.name, component_key: comp?.key ?? null, component_label: comp?.label ?? 'all components', entries, unknown, label: `${sub.name} ${comp ? comp.label + ' ' : ''}scores · ${cls.arm} · ${TN[term]}` };
      },
      preview(a) {
        const cls = R.cls(a.class_id); const cfg = R.config(cls.id); const S = cls.scores[a.session]?.[a.term] ?? {};
        const errors = []; const changes = [];
        for (const e of a.entries) for (const [k, v] of Object.entries(e.values)) {
          const c = cfg.components.find(x => x.key === k); const old = S[e.student_id]?.[a.subject_id]?.[k];
          if (!c) errors.push(`${e.student}: unknown component ${k}`);
          else if (!['ABS', 'EX'].includes(v) && (Number.isNaN(v) || v < 0 || v > c.max)) errors.push(`${e.student}: ${c.label} ${v} is above the maximum of ${c.max}`);
          changes.push({ student: e.student, component: c?.label ?? k, old: old ?? '—', new: v, changed: old !== v });
        }
        for (const e of a.entries) { const merged = { ...(S[e.student_id]?.[a.subject_id] ?? {}), ...e.values }; const t = subjectTotal(cfg, merged).total; if (t != null && t > cfg.total_max) errors.push(`${e.student}: total ${t} would exceed ${cfg.total_max}`); }
        const after = cls.students.filter(st => { const merged = { ...(S[st.id]?.[a.subject_id] ?? {}), ...(a.entries.find(e => e.student_id === st.id)?.values ?? {}) }; return subjectTotal(cfg, merged).total != null || subjectTotal(cfg, merged).exempt; }).length;
        return { model: { type: 'rc_scores', title: `${a.subject} · ${a.component_label} · ${cls.arm} · ${TN[a.term]} ${a.session}`, class_ref: cls.arm, subject_ref: a.subject, term: a.term, scores: changes, max: a.component_key ? cfg.components.find(c => c.key === a.component_key).max : null },
          checks: { valid: errors.length === 0, errors, warnings: a.unknown.length ? [`Not found in ${cls.arm}: ${a.unknown.join(', ')}`] : [],
            effects: [`${changes.filter(c => c.changed).length} score${changes.filter(c => c.changed).length === 1 ? '' : 's'} saved for ${a.subject} (${a.component_label})`, `${a.subject}: ${after} of ${cls.students.length} students complete after saving`] } };
      },
      execute(a) {
        const cls = R.cls(a.class_id); const S = cls.scores[a.session]?.[a.term] ?? {};
        a._before = a.entries.map(e => ({ student_id: e.student_id, values: Object.fromEntries(Object.keys(e.values).map(k => [k, S[e.student_id]?.[a.subject_id]?.[k] ?? null])) }));
        R.saveScores(cls, a.session, a.term, a.subject_id, a.entries);
        return { records: [{ entity: 'scores', id: `${cls.id}:${a.session}:${a.term}:${a.subject_id}`, label: `${a.entries.length} ${a.subject} score${a.entries.length === 1 ? '' : 's'} · ${cls.arm}` }], effects: [`${a.subject} ${a.component_label} saved for ${a.entries.length} students`] };
      },
      verify(res, a) { return true; },
      undo(res, a) { const cls = R.cls(a.class_id); R.saveScores(cls, a.session, a.term, a.subject_id, (a._before ?? []).map(b => ({ student_id: b.student_id, values: Object.fromEntries(Object.entries(b.values).map(([k, v]) => [k, v ?? undefined])) }))); return { effects: ['Previous scores restored'] }; },
    },

    generate_report_cards: {
      connector: 'results.engine',
      resolve(a, ctx) {
        const { cls, session, term, cfg } = ctxClass(a, ctx);
        const kind = a.kind ?? 'auto'; const mode = kind === 'auto' ? cfg.term_modes[term] : MODE_FOR_KIND[kind](term);
        return { ...a, class_id: cls.id, class_ref: cls.arm, session, term, kind, mode, label: `${TN[term]} ${['CUMULATIVE_AVERAGE', 'WEIGHTED'].includes(mode) ? 'cumulative ' : ''}report cards · ${cls.arm}` };
      },
      applyEdits(a, e) { const n = { ...a, ...e }; const cfg = R.config(a.class_id); n.mode = n.kind === 'auto' ? cfg.term_modes[n.term] : MODE_FOR_KIND[n.kind](n.term); n.label = `${TN[n.term]} ${['CUMULATIVE_AVERAGE', 'WEIGHTED'].includes(n.mode) ? 'cumulative ' : ''}report cards · ${n.class_ref}`; return n; },
      preview(a) {
        const cls = R.cls(a.class_id); const res = R.compute(cls, a.session, a.term, a.mode); const ck = R.check(cls, a.session, a.term, res);
        const sorted = [...res.rows].sort((x, y) => (x.position ?? 999) - (y.position ?? 999));
        return { model: { type: 'rc_batch', title: a.label, class_ref: cls.arm, term: a.term, session: a.session, kind: a.kind, mode: a.mode, mode_label: TERM_MODES[a.mode], cards: res.rows.length,
            summary: res.summary, students: sorted.map(r => ({ id: r.student.id, name: r.student.name, average: r.average, grade: r.grade, position: r.position ? ordinal(r.position) : '—', promotion: r.promotion?.status ?? null, complete: r.complete })),
            checks_list: ck.items, sample_student: sorted[0]?.student.id },
          checks: { valid: ck.ok, errors: ck.items.filter(i => i.severity === 'error').map(i => `${i.text}${i.where ? ' — ' + i.where : ''}`), warnings: ck.items.filter(i => i.severity !== 'error').map(i => i.text),
            effects: ck.ok ? [`${res.rows.length} report cards for ${cls.arm} (${TERM_MODES[a.mode]})`, `Class average ${f2(res.summary.class_average)}% · highest ${f2(res.summary.highest)}% · ${res.summary.passed} at or above the pass mark`, 'Print pack and broadsheet produced from a frozen snapshot; publishing to parents is a separate step'] : ['Fix the errors above, then generate again'] } };
      },
      execute(a, ctx, model) {
        const cls = R.cls(a.class_id); const res = R.compute(cls, a.session, a.term, a.mode); const cfg = structuredClone(R.config(cls.id));
        const codes = cardCodes(res, a.class_id, a.session, a.term);
        const b = R.createBatch({ class_id: cls.id, session: a.session, term: a.term, mode: a.mode, snapshot: res, config: cfg, school: structuredClone(R.school), codes, cards: res.rows.map(r => r.student.id), by: ctx.user.name });
        return { records: [{ entity: 'report_card_batch', id: b.id, label: b.batch_no }], effects: [`${res.rows.length} report cards generated for ${cls.arm}`, 'Print pack and broadsheet ready', 'Not yet visible to parents: publish when checked'] };
      },
      verify(res) { return m.db.rc.batches.some(b => b.id === res.records[0].id); },
      output: batchOutput,
    },

    enter_remarks: {
      connector: 'results.engine',
      resolve(a, ctx) {
        const { cls, session, term } = ctxClass(a, ctx);
        const isHead = ctx.capabilities().tools.includes('publish_report_cards');
        const res = R.compute(cls, session, term); const cur = cls.remarks[session]?.[term] ?? {};
        const entries = []; const unknown = [];
        for (const x of a.remarks ?? []) {
          const st = R.findStudent(cls, x.student_ref); if (!st) { unknown.push(x.student_ref); continue; }
          if (x.head_teacher != null && !isHead) throw new CCError('CC-PERMISSION', `Head teacher remarks are written by ${R.school.head}. You can write the class teacher remark.`, { whoCan: [R.school.head] });
          const values = {}; if (x.class_teacher != null) values.class_teacher = x.class_teacher.trim(); if (x.head_teacher != null) values.head_teacher = x.head_teacher.trim();
          entries.push({ student_id: st.id, student: st.name, values });
        }
        if (a.use_suggested) for (const r of res.rows) {
          if (entries.some(e => e.student_id === r.student.id)) continue;
          const values = {}; if (!cur[r.student.id]?.class_teacher && r.suggested.class_teacher) values.class_teacher = r.suggested.class_teacher;
          if (isHead && !cur[r.student.id]?.head_teacher && r.suggested.head_teacher) values.head_teacher = r.suggested.head_teacher;
          if (Object.keys(values).length) entries.push({ student_id: r.student.id, student: r.student.name, values, suggested: true });
        }
        if (!entries.length) throw new CCError(unknown.length ? 'CC-RECORD-NOT-FOUND' : 'CC-VALIDATION', unknown.length ? `No pupil "${unknown[0]}" in ${cls.arm}.` : `Every pupil in ${cls.arm} already has a remark for ${TN[term]}. Name a pupil to change one.`, { field: 'remarks', suggestions: cls.students.slice(0, 6).map(x => ({ value: x.name, label: x.name })) });
        return { ...a, class_id: cls.id, class_ref: cls.arm, session, term, entries, unknown, label: `Remarks · ${cls.arm} · ${TN[term]}` };
      },
      applyEdits(a, e) { return { ...a, ...e }; },
      preview(a) {
        const cls = R.cls(a.class_id); const cur = cls.remarks[a.session]?.[a.term] ?? {};
        const rows = a.entries.flatMap(e => Object.entries(e.values).map(([k, v]) => ({ student: e.student, who: k === 'head_teacher' ? 'Head teacher' : 'Class teacher', old: cur[e.student_id]?.[k] ?? '(suggested on the card)', new: v, suggested: !!e.suggested })));
        const long = rows.filter(r => r.new.length > 220);
        return { model: { type: 'rc_remarks', title: `Remarks · ${cls.arm} · ${TN[a.term]} ${a.session}`, class_ref: cls.arm, term: a.term, rows },
          checks: { valid: true, errors: [], warnings: [...(a.unknown.length ? [`Not found in ${cls.arm}: ${a.unknown.join(', ')}`] : []), ...(long.length ? [`${long.length} remark(s) are long and may wrap to three lines on the card`] : [])],
            effects: [`${rows.length} remark${rows.length === 1 ? '' : 's'} saved for ${a.entries.length} pupil${a.entries.length === 1 ? '' : 's'}`, 'Printed on the next report cards generated; published cards are not changed'] } };
      },
      execute(a) { const cls = R.cls(a.class_id); const T = cls.remarks[a.session]?.[a.term] ?? {}; a._before = a.entries.map(e => ({ student_id: e.student_id, values: Object.fromEntries(Object.keys(e.values).map(k => [k, T[e.student_id]?.[k] ?? ''])) }));
        R.setRemarks(cls, a.session, a.term, a.entries); return { records: [{ entity: 'remarks', id: `${cls.id}:${a.session}:${a.term}`, label: `Remarks for ${a.entries.length} pupil${a.entries.length === 1 ? '' : 's'} · ${cls.arm}` }], effects: [`Remarks saved for ${a.entries.length} pupil${a.entries.length === 1 ? '' : 's'} in ${cls.arm}`] }; },
      verify(res, _ctx, a) { const cls = R.cls(a.class_id); return a.entries.every(e => Object.entries(e.values).every(([k, v]) => cls.remarks[a.session][a.term][e.student_id][k] === v)); },
      undo(res, a) { R.setRemarks(R.cls(a.class_id), a.session, a.term, a._before ?? []); return { effects: ['Previous remarks restored'] }; },
    },

    rate_domains: {
      connector: 'results.engine',
      resolve(a, ctx) {
        const { cls, session, term } = ctxClass(a, ctx); const entries = []; const unknown = [];
        for (const x of a.ratings) { const st = R.findStudent(cls, x.student_ref); if (!st) { unknown.push(x.student_ref); continue; } entries.push({ student_id: st.id, student: st.name, affective: x.affective ?? {}, psychomotor: x.psychomotor ?? {} }); }
        if (!entries.length) throw new CCError('CC-RECORD-NOT-FOUND', `No pupil "${unknown[0]}" in ${cls.arm}.`, { field: 'ratings', suggestions: cls.students.slice(0, 6).map(x => ({ value: x.name, label: x.name })) });
        return { ...a, class_id: cls.id, class_ref: cls.arm, session, term, entries, unknown, label: `Ratings · ${cls.arm} · ${TN[term]}` };
      },
      applyEdits(a, e) { return { ...a, ...e }; },
      preview(a) {
        const cls = R.cls(a.class_id); const cur = cls.domains[a.session]?.[a.term] ?? {}; const L = Object.fromEntries([...AFFECTIVE, ...PSYCHOMOTOR]);
        const rows = a.entries.flatMap(e => [...Object.entries(e.affective).map(([k, v]) => ['affective', k, v]), ...Object.entries(e.psychomotor).map(([k, v]) => ['psychomotor', k, v])].map(([g, k, v]) => ({ student: e.student, area: L[k] ?? k, old: cur[e.student_id]?.[g]?.[k] ?? '—', new: v })));
        const bad = rows.filter(r => !Number.isInteger(r.new) || r.new < 1 || r.new > 5);
        return { model: { type: 'rc_domains', title: `Affective and psychomotor ratings · ${cls.arm} · ${TN[a.term]} ${a.session}`, class_ref: cls.arm, term: a.term, rows },
          checks: { valid: !bad.length, errors: bad.map(r => `${r.student}: ${r.area} must be 1 to 5`), warnings: a.unknown.length ? [`Not found in ${cls.arm}: ${a.unknown.join(', ')}`] : [], effects: [`${rows.length} rating${rows.length === 1 ? '' : 's'} saved for ${a.entries.length} pupil${a.entries.length === 1 ? '' : 's'} (1 = very poor … 5 = excellent)`] } };
      },
      execute(a) { const cls = R.cls(a.class_id); const T = cls.domains[a.session]?.[a.term] ?? {}; a._before = a.entries.map(e => structuredClone({ student_id: e.student_id, affective: T[e.student_id]?.affective ?? {}, psychomotor: T[e.student_id]?.psychomotor ?? {} }));
        R.setDomains(cls, a.session, a.term, a.entries); return { records: [{ entity: 'domain_ratings', id: `${cls.id}:${a.session}:${a.term}`, label: `Ratings for ${a.entries.length} pupil${a.entries.length === 1 ? '' : 's'} · ${cls.arm}` }], effects: [`Ratings saved for ${a.entries.length} pupil${a.entries.length === 1 ? '' : 's'} in ${cls.arm}`] }; },
      verify(res, _ctx, a) { const T = R.cls(a.class_id).domains[a.session][a.term]; return a.entries.every(e => Object.entries(e.affective).every(([k, v]) => T[e.student_id].affective[k] === v)); },
      undo(res, a) { const cls = R.cls(a.class_id); const T = cls.domains[a.session][a.term]; for (const b of a._before ?? []) T[b.student_id] = { affective: b.affective, psychomotor: b.psychomotor }; return { effects: ['Previous ratings restored'] }; },
    },

    update_school_branding: {
      connector: 'results.engine',
      resolve(a, ctx) {
        if (!R.classes(ctx.scope.campusIds).length) throw new CCError('CC-PERMISSION', 'Report card branding is set by each school\'s Head Teacher.');
        const patch = {}; for (const k of ['motto', 'address', 'phone', 'email', 'theme', 'logo', 'signature']) if (a[k] != null) patch[k] = typeof a[k] === 'string' ? a[k].trim() : a[k];
        if (a.remove_logo) patch.logo = null; if (a.remove_signature) patch.signature = null;
        if (!Object.keys(patch).length) throw new CCError('CC-VALIDATION', 'Say what to change: logo, signature, motto, address, phone, email or colour.', { field: 'motto' });
        return { ...a, patch, label: `Report card branding · ${R.school.short}` };
      },
      applyEdits(a, e) { return { ...a, ...e, patch: { ...a.patch, ...Object.fromEntries(Object.entries(e).filter(([k]) => ['motto', 'address', 'phone', 'email', 'theme'].includes(k))) } }; },
      preview(a) {
        const cur = R.school; const L = { motto: 'Motto', address: 'Address', phone: 'Phone', email: 'Email', theme: 'Colour', logo: 'Logo', signature: "Head Teacher's signature" };
        const errors = []; for (const k of ['logo', 'signature']) { const v = a.patch[k]; if (v && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) errors.push(`${L[k]} must be a PNG, JPEG or WebP image`); if (v && v.length > 400000) errors.push(`${L[k]} is larger than 300 KB; use a smaller image`); }
        const rows = Object.entries(a.patch).map(([k, v]) => ({ setting: L[k], key: k, now: ['logo', 'signature'].includes(k) ? (cur[k] ? 'current image' : k === 'logo' ? 'initials emblem' : 'drawn line') : cur[k] ?? '—', new: ['logo', 'signature'].includes(k) ? (v ? 'new image' : 'removed') : v, image: ['logo', 'signature'].includes(k) ? v : null }));
        return { model: { type: 'rc_branding', title: `Report card branding · ${cur.name}`, rows, school: { ...cur, ...a.patch } },
          checks: { valid: !errors.length, errors, warnings: [], effects: ['Prints on every report card generated from now on', 'Cards already generated or published keep the branding they were printed with'] } };
      },
      execute(a) { a._before = Object.fromEntries(Object.keys(a.patch).map(k => [k, R.school[k] ?? null])); R.setBranding(a.patch); return { records: [{ entity: 'school_branding', id: R.school.id, label: `${R.school.short} report card branding` }], effects: [`Updated: ${Object.keys(a.patch).join(', ')}`] }; },
      verify(res, _ctx, a) { return Object.entries(a.patch).every(([k, v]) => R.school[k] === v); },
      undo(res, a) { R.setBranding(a._before ?? {}); return { effects: ['Previous branding restored'] }; },
    },

    set_student_photo: {
      connector: 'results.engine',
      resolve(a, ctx) {
        const { cls } = ctxClass({ ...a, class_ref: a.class_ref ?? R.classOfStudent(R.findStudent(null, a.student_ref)?.id)?.arm }, ctx);
        const st = R.findStudent(cls, a.student_ref); if (!st) throw new CCError('CC-RECORD-NOT-FOUND', `No pupil "${a.student_ref}" in ${cls.arm}.`, { field: 'student_ref', suggestions: cls.students.slice(0, 6).map(x => ({ value: x.name, label: x.name })) });
        return { ...a, class_id: cls.id, class_ref: cls.arm, student_id: st.id, student: st.name, label: `Photo · ${st.name}` };
      },
      preview(a) {
        const ok = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(a.photo);
        return { model: { type: 'rc_photo', title: `Report card photo · ${a.student} · ${a.class_ref}`, student: a.student, photo: a.photo, old: R.cls(a.class_id).students.find(s => s.id === a.student_id).photo ?? null },
          checks: { valid: ok && a.photo.length <= 400000, errors: [...(ok ? [] : ['The photo must be a PNG, JPEG or WebP image']), ...(a.photo.length > 400000 ? ['The photo is larger than 300 KB'] : [])], warnings: [], effects: [`Prints on ${a.student}'s next report cards`] } };
      },
      execute(a) { const st = R.cls(a.class_id).students.find(s => s.id === a.student_id); a._before = R.setPhoto(st, a.photo); return { records: [{ entity: 'student_photo', id: st.id, label: `${st.name} · photo` }], effects: [`Photo set for ${st.name}`] }; },
      verify(res, _ctx, a) { return R.cls(a.class_id).students.find(s => s.id === a.student_id).photo === a.photo; },
      undo(res, a) { R.setPhoto(R.cls(a.class_id).students.find(s => s.id === a.student_id), a._before ?? null); return { effects: ['Previous photo restored'] }; },
    },

    child_report_cards: {
      connector: 'results.engine',
      output(run, format, q = {}) {
        const x = run.answer?.rc_child; if (!x) return null; const b = m.db.rc.batches.find(y => y.id === (q.batch ?? x.latest));
        if (!b || b.status !== 'PUBLISHED' || !b.cards.includes(x.student)) throw new CCError('CC-PERMISSION', 'That report card is not published for your child.');
        return fileFor(b, b, 'reportcards', { student: x.student });
      },
      read(a, ctx) {
        const kids = (ctx.user.childIds ?? []).map(id => R.findStudent(null, id)).filter(Boolean);
        if (!kids.length) return { kind: 'ANSWER', headline: { label: 'Report cards', display: 'No report cards published for your child yet' }, table: [], lineage: { source: 'Parent portal', filters: {}, as_of: ctx.clock.iso() } };
        const st = a.student_ref ? kids.find(k => k.name.toLowerCase().includes(String(a.student_ref).toLowerCase().split(' ')[0])) ?? kids[0] : kids[0];
        const list = R.cardsForStudent(st.id).filter(b => !a.term || b.term === a.term).sort((x, y) => (x.session + x.term).localeCompare(y.session + y.term));
        const rows = list.map(b => { const r = b.snapshot.rows.find(z => z.student.id === st.id); return { batch: b.id, term: `${TN[b.term]} ${b.session}`, report: TERM_MODES[b.mode], overall: r.average != null ? `${f2(r.average)}%` : '—', grade: r.grade ? `${r.grade} ${r.remark}` : '—', position: r.position ? `${ordinal(r.position)} of ${r.in_class}` : '—', code: b.codes[st.id] }; });
        const last = rows.at(-1); const cls = R.classOfStudent(st.id);
        return { kind: 'ANSWER', headline: { label: `${st.name} · ${cls.arm} · published report cards`, display: last ? `${last.term}: ${last.overall} · ${last.grade}` : 'No report cards published yet' },
          columns: ['term', 'report', 'overall', 'grade', 'position', 'code'], table: rows, rc_child: { student: st.id, latest: last?.batch ?? null }, rc_parent: true,
          lineage: { source: `Parent portal · ${R.school.short}`, filters: { child: st.name }, as_of: ctx.clock.iso() }, follow_ups: last ? [`Verify report card ${last.code}`] : [] };
      },
    },

    verify_report_card: {
      connector: 'results.engine',
      read(a, ctx) {
        const v = R.verify(a.code);
        if (v.status === 'UNKNOWN') return { kind: 'ANSWER', verify: { ok: false, code: v.code }, headline: { label: `Verification code ${v.code}`, display: 'Not recognised' }, table: [{ check: 'Result', value: 'This code does not match any report card issued through LearnX. Check the code, or contact the school.' }], columns: ['check', 'value'], lineage: { source: 'LearnX report card register', filters: { code: v.code }, as_of: ctx.clock.iso() } };
        if (v.status !== 'PUBLISHED') return { kind: 'ANSWER', verify: { ok: false, code: v.code }, headline: { label: `Verification code ${v.code}`, display: 'Not issued yet' }, table: [{ check: 'Result', value: 'This card was generated but the school has not issued it to parents yet.' }], columns: ['check', 'value'], lineage: { source: 'LearnX report card register', filters: { code: v.code }, as_of: ctx.clock.iso() } };
        const { row: r, batch: b, cls } = v; const school = b.school ?? R.school;
        return { kind: 'ANSWER', verify: { ok: true, code: v.code }, headline: { label: `Verification code ${v.code}`, display: 'Genuine · issued by the school' },
          columns: ['check', 'value'], table: [{ check: 'School', value: school.name }, { check: 'Pupil', value: r.student.name }, { check: 'Class', value: cls.arm }, { check: 'Term', value: `${TN[b.term]} ${b.session}` },
            { check: 'Report', value: TERM_MODES[b.mode] }, { check: 'Overall', value: r.average != null ? `${f2(r.average)}% · ${r.grade} ${r.remark}` : '—' }, { check: 'Position', value: r.position ? `${ordinal(r.position)} of ${r.in_class}` : '—' }, { check: 'Batch', value: b.batch_no }],
          lineage: { source: 'LearnX report card register', filters: { code: v.code }, as_of: ctx.clock.iso() } };
      },
    },

    publish_report_cards: {
      connector: 'results.engine', output: (run, f, q) => batchOutput({ ...run, resolved: { ...run.resolved, mode: m.db.rc.batches.find(b => b.id === run.resolved.batch_id).mode }, result: { records: [{ id: run.resolved.batch_id }] } }, f, q),
      resolve(a, ctx) {
        const { cls, session, term } = ctxClass(a, ctx);
        const b = R.latestBatch(cls.id, session, term);
        if (!b) throw new CCError('CC-VALIDATION', `No ${TN[term]} report cards have been generated for ${cls.arm} yet. Generate them first.`, { field: 'class_ref' });
        return { ...a, class_id: cls.id, class_ref: cls.arm, session, term, batch_id: b.id, label: `Publish ${b.batch_no}` };
      },
      preview(a) {
        const b = m.db.rc.batches.find(x => x.id === a.batch_id);
        return { model: { type: 'rc_publish', title: `Publish ${TN[a.term]} report cards · ${a.class_ref}`, class_ref: a.class_ref, term: a.term, session: a.session, batch_no: b.batch_no, cards: b.cards.length, generated_by: b.by, status: b.status },
          checks: { valid: b.status !== 'PUBLISHED', errors: b.status === 'PUBLISHED' ? ['Already published'] : [], warnings: [], effects: [`${b.cards.length} report cards visible in the parent portal`, `${b.cards.length} parents notified by SMS and app`, 'Each card carries a verification code that anyone can check'] } };
      },
      execute(a) { const b = R.publish(m.db.rc.batches.find(x => x.id === a.batch_id)); return { records: [{ entity: 'report_card_batch', id: b.id, label: `${b.batch_no} · published` }], effects: [`${b.cards.length} report cards published to parents`] }; },
      verify(res) { return m.db.rc.batches.find(b => b.id === res.records[0].id)?.status === 'PUBLISHED'; },
    },
  };
}
export { renderCards, renderBroadsheet };
