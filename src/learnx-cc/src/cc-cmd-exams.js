// LearnX AI Command Centre · Examinations commands (marks entry, review, results, broadsheet, publish, report cards).
// All of them work through the Examinations engine (cc-exams.js), so the chat, the workspace and MCP agree.
import { createExams, SCHEMES, GRADE_SCALES, STATUS } from './cc-exams.js';
import { fmtDate, esc } from './cc-cmd-shared.js';

const ADM = ['super_admin', 'head']; const ACAD = ['super_admin', 'head', 'teacher'];
const cache = new WeakMap();
async function EX(X) { let m = cache.get(X.store); if (!m) { m = new Map(); cache.set(X.store, m); } let ex = m.get(X.user.id); if (!ex) { ex = createExams({ store: X.store, user: X.user, today: X.today }); m.set(X.user.id, ex); await ex.init(); } else ex.setUser(X.user); return ex; }

// "8-B", "8b", "grade 8 section b", "8th b", "class viii-c", "jss 1-a", "jss1a", "kg 1 gold"
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
export function findClass(t, classes) {
  t = ` ${t.toLowerCase().replace(/\b(viii|vii|vi|iv|ix|xii|xi|x|v|iii|ii)\b(?=\s*[-\s]?[a-d]\b)/g, m => ROMAN[m])} `;
  const hits = [];
  for (const c of classes) {
    const g = String(c.grade).toLowerCase(), s = String(c.section).toLowerCase(); const gEsc = g.replace(/\s+/g, '\\s*');
    const gRe = /^\d+$/.test(g) ? `(?:grade|class|std\\.?|standard|gr\\.?)?\\s*${g}(?:st|nd|rd|th)?` : gEsc;
    const re = new RegExp(`(^|[^a-z0-9])${gRe}\\s*(?:-|\\s|section|sec\\.?|arm)*\\s*${s.replace(/\s+/g, '\\s*')}(?=$|[^a-z0-9])`);
    if (re.test(t)) hits.push({ c, score: 3 }); else if (t.includes(` ${c.name.toLowerCase()} `)) hits.push({ c, score: 2 });
  }
  if (hits.length) return hits.sort((a, b) => b.score - a.score)[0].c;
  return null;
}
export function findGrade(t, classes) { // "grade 8", "jss 1", "kg 1" → every arm of it
  for (const g of [...new Set(classes.map(c => String(c.grade)))]) { const re = /^\d+$/.test(g) ? new RegExp(`\\b(grade|class|std)\\s*${g}(st|nd|rd|th)?\\b`) : new RegExp(`\\b${g.toLowerCase().replace(/\s+/g, '\\s*')}\\b`); if (re.test(t)) return g; }
  return null;
}
const ALIAS = { maths: 'mathematics', math: 'mathematics', mths: 'mathematics', eng: 'english', sci: 'science', sst: 'social', 'social studies': 'social', computers: 'computer', it: 'computer', ict: 'computer', bsc: 'basic science', bst: 'basic technology', civic: 'civic', yoruba: 'yoruba', igbo: 'igbo', hausa: 'hausa', crs: 'religious', irs: 'islamic', phe: 'physical' };
export function findSubject(t, subjects) {
  t = t.toLowerCase(); if (/\bgeneral sheet\b|\btraits?\b|\bdays present\b|\bclass teacher'?s? comments?\b/.test(t)) return { id: '_general', name: 'General sheet' };
  const full = subjects.filter(s => t.includes(s.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0]; if (full) return full;
  for (const [k, v] of Object.entries(ALIAS)) if (new RegExp(`\\b${k}\\b`).test(t)) { const s = subjects.find(x => x.name.toLowerCase().includes(v)); if (s) return s; }
  return subjects.find(s => s.name.split(/\s+/)[0].length >= 5 && t.includes(s.name.split(/\s+/)[0].toLowerCase())) ?? null;
}
const TERMRE = /\b(first|second|third|1st|2nd|3rd)\s+term\b|\bterm\s*([123])\b/;
function termOf(t) { const m = t.match(TERMRE); if (!m) return undefined; return m[2] ? Number(m[2]) : { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3 }[m[1]]; }

async function classArg(X, t) { const all = await X.store.list('classes'); const vis = X.user.role === 'teacher' ? all.filter(c => X.user.classIds?.includes(c.id) || c.class_teacher === X.user.name) : all; return findClass(t, all) ?? (vis.length === 1 ? vis[0] : null); }
const askClassX = { key: 'classId', ask: 'Which class?', options: async X => { const ex = await EX(X); return (await ex.classes()).map(c => ({ label: c.name, value: c.id })); } };
const lexClasses = lex => (lex?.classes ?? []).map(c => ({ id: c.id, grade: c.grade ?? c.name, section: c.section ?? String(c.arm).replace(c.name, '').replace(/^[-\s]+/, ''), name: c.arm }));
const base = (e, t, raw, lex) => ({ t, raw, term: termOf(t), classId: e.classId ?? findClass(t, lexClasses(lex))?.id });
async function resolve(a, X) { const ex = await EX(X); if (!a.classId) { const c = await classArg(X, a.t ?? ''); if (c) a.classId = c.id; } return ex; }
const pctBar = p => `${'▰'.repeat(Math.round(p / 10))}${'▱'.repeat(10 - Math.round(p / 10))} ${p}%`;
const ctxOf = a => (a.term ? { term: a.term } : {});
const tn = (ex, term) => ex.termInfo(undefined, term ?? ex.settings.term).then(T => T.name);

export const EXAMS = [
  { name: 'exam_workspace', title: 'Examinations — marks entry, review and results at a glance', area: 'Examinations', kind: 'READ', roles: [...ACAD, 'accountant'], words: ['exams', 'examinations', 'results', 'marks'],
    example: 'examinations',
    match: [[/\b(examinations?|exam (workspace|dashboard|centre|center|status|progress|overview)|results? (workspace|status|progress|dashboard|overview|period)|marks? entry|score entry|result sheets?|teacher result sheets|end of term (environment|status))\b/, 8], [/^(exams?|results?|marks)$/, 7]],
    args: base,
    async run(a, X) {
      const ex = await EX(X); const o = await ex.overview(ctxOf(a)); const T = await ex.termInfo(o.ctx.session, o.ctx.term);
      return { title: `Examinations · ${T.name} ${o.ctx.session}`, headline: `${o.approved} of ${o.sheets} sheets approved`, summary: `${o.toComplete} sheet${o.toComplete === 1 ? '' : 's'} still being completed, ${o.submitted} waiting for review. Open a class to enter marks in one grid — every part, the total and the grade on one screen.`,
        tiles: [{ label: 'Sheets', value: String(o.sheets) }, { label: 'To complete', value: String(o.toComplete) }, { label: 'Submitted', value: String(o.submitted) }, { label: 'Approved', value: String(o.approved) }],
        table: { columns: ['class', 'scheme', 'approved', 'marks entered', 'results'], rows: o.classes.map(c => ({ class: c.class.name, scheme: c.scheme.split(' · ')[0], approved: `${c.approved}/${c.subjects}`, 'marks entered': pctBar(c.progress), results: c.result })) },
        open: { view: 'exams' }, next: [`my result tasks`, 'review queue', `calculate results for ${o.classes.find(c => c.approved === c.subjects)?.class.name ?? o.classes[0]?.class.name ?? ''}`, 'marking schemes'] };
    } },

  { name: 'score_sheet', title: 'Open a score sheet (class + subject → every student, every part, live total and grade)', area: 'Examinations', kind: 'READ', roles: ACAD, words: ['scoresheet', 'marksheet', 'scores', 'sheet', 'sheets'],
    example: 'enter marks for 8-B mathematics',
    match: [[/\b(enter|entry|input|type|fill|open|show|update|edit|put)\b.*\b(scores?|marks?|results?|grades?|score ?sheet|mark ?sheet)\b/, 8], [/\b(score|mark|result|grade) ?sheets? (for|of)\b/, 9], [/\bgeneral sheet\b|\bdays present\b|\btraits\b/, 7], [/\bsheets?\b/, 6]],
    not: /\b\w+ \d{1,3}\s*,\s*\w+ \d{1,3}\b|\b(publish|calculate|approve|submit|return)\b/,
    args: base, need: [askClassX],
    async run(a, X) {
      const ex = await resolve(a, X); const cls = await X.store.get('classes', a.classId); const subj = findSubject(a.t ?? '', [...cls.subjects]);
      const { sheets, scheme, ctx } = await ex.sheetsFor(cls.id, ctxOf(a)); const T = await ex.termInfo(ctx.session, ctx.term);
      if (!subj) return { title: `${cls.name} · ${T.name} sheets`, headline: `${sheets.filter(s => s.status === 'approved').length} of ${sheets.length} approved`, summary: `Pick a sheet. Marking scheme: ${scheme.name}.`,
        table: { columns: ['sheet', 'teacher', 'status', 'entered'], rows: sheets.map(s => ({ sheet: s.subject, teacher: s.teacher, status: STATUS[s.status], entered: pctBar(s.progress.pct) })) },
        open: { view: 'exams', classId: cls.id }, next: sheets.filter(s => s.status !== 'approved').slice(0, 3).map(s => `${s.subject.toLowerCase()} sheet ${cls.name}`) };
      const sh = sheets.find(s => s.subjectId === subj.id); const v = await ex.view(sh.id);
      const cols = v.sheet.kind === 'subject' ? ['student', ...scheme.components.map(c => `${c.short} /${c.max}`), 'total', 'grade'] : ['student', 'days present', 'ratings', "class teacher's comment"];
      const rows = v.rows.map(r => v.sheet.kind === 'subject' ? { student: r.student.name, ...Object.fromEntries(scheme.components.map(c => [`${c.short} /${c.max}`, r.scores[c.key] ?? '·'])), total: r.total ?? '·', grade: r.grade || '·' } : { student: r.student.name, 'days present': r.days_present ?? '·', ratings: `${Object.keys(r.traits ?? {}).length} of ${scheme.traits.affective.items.length + scheme.traits.psychomotor.items.length}`, "class teacher's comment": r.ct_comment ?? '·' });
      const empty = v.progress.total - v.progress.done;
      return { title: `${cls.name} · ${sh.subject} · ${T.name}`, headline: `${STATUS[sh.status]} · ${v.progress.pct}% entered`, summary: `${v.rows.length} students. ${empty ? `${empty} ${v.sheet.kind === 'subject' ? 'marks' : 'items'} still empty.` : 'Everything is entered.'} ${v.canEdit ? 'Open the sheet to type marks — totals and grades work themselves out as you type.' : sh.status === 'submitted' ? 'Locked: waiting for review.' : sh.status === 'approved' ? 'Locked: approved.' : 'You can view this sheet but not edit it.'}`,
        tiles: [{ label: 'Students', value: String(v.rows.length) }, { label: 'Entered', value: `${v.progress.pct}%` }, { label: 'Status', value: STATUS[sh.status] }, { label: 'Teacher', value: sh.teacher }],
        table: { columns: cols, rows }, open: { view: 'sheet', sheetId: sh.id, classId: cls.id }, files: [{ label: 'Excel workbook', kind: 'xlsx', make: { fn: 'exportSheet', id: sh.id } }],
        next: v.canEdit && !empty ? [`submit ${sh.subject.toLowerCase()} sheet ${cls.name}`] : v.canApprove ? [`approve ${sh.subject.toLowerCase()} sheet ${cls.name}`] : [`results progress ${cls.name}`] };
    } },

  { name: 'exam_enter', title: 'Enter marks by typing them (e.g. “8-B maths exam: Rahul 62, Navya 71, Ishaan ABS”)', area: 'Examinations', kind: 'WRITE', roles: ACAD, words: [],
    example: '8-B maths exam: Aarav Deshmukh 62, Navya Verma 71',
    match: [[/\b(enter|record|put|add|update|correct|give|set|mark)\b.*\b(scores?|marks?|exam|test|assignment|ca ?1|ca ?2|periodic test|notebook|internal|pt)\b/, 6], [/\b(scores?|marks?|exam|test|assignment|ca1|ca2|pt|notebook)\b\s*[:\-]\s*[a-z]+ [a-z]*\s*\d/, 10], [/[a-z]+ \d{1,3}\s*,\s*[a-z]+ [a-z]* ?\d{1,3}/, 4]],
    args: (e, t, raw, lex) => ({ ...base(e, t, raw, lex), pairs: [...raw.matchAll(/([A-Z][a-zA-Z'’-]+(?:\s[A-Z][a-zA-Z'’-]+){0,2})\s*[:=-]?\s*(\d{1,3}(?:\.\d{1,2})?|ABS|abs|EX|ex|absent|exempt)\b/g)].map(m => ({ name: m[1].trim(), value: m[2] })).filter(p => !/^(Grade|Class|Term|JSS|SSS|KG|Primary|CA|Exam|Test|PT|Section|Maths?|Mathematics|English|Science|Hindi|Marathi)$/i.test(p.name.split(' ')[0])) }),
    need: [askClassX, { key: 'pairs', ask: 'Type the marks as “Name mark”, separated by commas (ABS for absent, EX for exempt).', when: a => !a.pairs?.length }],
    async plan(a, X) {
      const ex = await resolve(a, X); const cls = await X.store.get('classes', a.classId); const subj = findSubject(a.t, cls.subjects); if (!subj) throw new Error(`Which subject? ${cls.name} has ${cls.subjects.map(s => s.name).join(', ')}.`);
      const scheme = await ex.schemeFor(cls.id); const t = a.t.toLowerCase();
      const comp = scheme.components.find(c => new RegExp(`\\b(${c.key}|${c.label.toLowerCase()}|${c.short.toLowerCase()})\\b`).test(t) || (c.key.startsWith('ca') && t.includes(c.key.replace('ca', 'ca ')))) ?? (/\bexam/.test(t) ? scheme.components.find(c => /exam|written/i.test(c.label)) : /\btest\b/.test(t) ? scheme.components.find(c => /test/i.test(c.label)) : null);
      if (!comp) throw new Error(`Which part? ${scheme.components.map(c => `${c.label} (/${c.max})`).join(', ')}.`);
      const ctx = await ex.context(ctxOf(a), a.classId); await ex.sheetsFor(cls.id, ctx); const id = ex.sheetId(ctx.session, ctx.term, cls.id, subj.id); const v = await ex.view(id);
      const rows = []; const changes = {}; const errors = [];
      for (const p of a.pairs) {
        const l = p.name.toLowerCase(); const m = v.rows.filter(r => r.student.name.toLowerCase() === l || r.student.name.toLowerCase().split(' ').includes(l) || r.student.name.toLowerCase().startsWith(l + ' '));
        if (m.length !== 1) { errors.push(m.length ? `“${p.name}” matches ${m.length} students — use the full name` : `No student called “${p.name}” in ${cls.name}`); continue; }
        const pc = ex.parseCell(p.value, comp.max); if (pc.error) { errors.push(`${m[0].student.name}: ${pc.error}`); continue; }
        changes[m[0].student.id] = { [comp.key]: pc.value ?? '' }; const was = m[0].scores?.[comp.key];
        const after = { ...m[0].scores, [comp.key]: pc.value }; const tot = scheme.components.every(c => after[c.key] != null) ? scheme.components.reduce((s, c) => s + (after[c.key] === 'ABS' ? 0 : Number(after[c.key]) || 0), 0) : null;
        rows.push({ student: m[0].student.name, [comp.label]: `${was ?? '—'} → ${pc.value}`, total: tot ?? '·' });
      }
      if (!v.canEdit) errors.unshift(v.sheet.status === 'submitted' || v.sheet.status === 'approved' ? `The ${subj.name} sheet is ${STATUS[v.sheet.status].toLowerCase()} and locked` : `You are not assigned to the ${subj.name} sheet`);
      a._id = id; a._changes = changes; a._label = `${cls.name} · ${subj.name} · ${comp.label}`;
      return { title: `Enter ${comp.label} · ${cls.name} ${subj.name}`, fields: [['Sheet', `${subj.name} (${STATUS[v.sheet.status]})`], ['Part', `${comp.label} — out of ${comp.max}`], ['Marks', String(rows.length)]], table: { columns: ['student', comp.label, 'total'], rows }, checks: { errors, warnings: [] }, effects: [`${rows.length} mark${rows.length === 1 ? '' : 's'} saved to the ${subj.name} sheet (still a draft until submitted)`] };
    },
    async execute(a, X) { const ex = await EX(X); const r = await ex.save(a._id, { scores: a._changes }); if (r.errors.length) throw new Error(r.errors[0].text); return { summary: `${r.changed} mark${r.changed === 1 ? '' : 's'} saved · ${a._label}.`, records: [{ col: 'exam_sheets', id: a._id, label: a._label }], next: [`${a._label.split(' · ')[1].toLowerCase()} sheet ${a._label.split(' · ')[0]}`] }; } },

  { name: 'exam_tasks', title: 'My result tasks (sheets I have to complete)', area: 'Examinations', kind: 'READ', roles: ACAD, words: ['tasks', 'mysheets'],
    example: 'my result tasks', match: [[/\b(my|pending|assigned|outstanding) (result |score |mark )?(tasks?|sheets?|work)\b|\bwhat (do i|should i) (enter|complete|finish)\b|\bmy assigned sheets\b/, 9]], args: base,
    async run(a, X) {
      const ex = await EX(X); const list = await ex.myTasks(ctxOf(a)); const T = await ex.termInfo(undefined, a.term);
      return { title: `Your result tasks · ${T.name}`, headline: list.length ? `${list.length} sheet${list.length > 1 ? 's' : ''} to complete` : 'Nothing waiting for you', summary: list.length ? `Least complete first. Open one to enter marks; submit it when every mark is in.` : 'Every sheet assigned to you is submitted or approved.',
        table: { columns: ['class', 'sheet', 'status', 'entered'], rows: list.map(s => ({ class: s.className, sheet: s.subject, status: STATUS[s.status], entered: pctBar(s.progress.pct) })) }, open: { view: 'exams', tab: 'tasks' },
        next: list.slice(0, 3).map(s => `${s.subject.toLowerCase()} sheet ${s.className}`) };
    } },

  { name: 'exam_review', title: 'Review queue (submitted sheets waiting for approval)', area: 'Examinations', kind: 'READ', roles: ADM, words: ['review', 'queue'],
    example: 'review queue', match: [[/\breview (queue|sheets?)\b|\b(sheets?|marks?|scores?) (waiting|pending|submitted|to (review|approve))\b|\bwhat (is|needs) (waiting|approval)\b|\bpending approvals?\b/, 9]], args: base,
    async run(a, X) {
      const ex = await EX(X); const q = await ex.reviewQueue(ctxOf(a)); const ready = q.filter(x => x.ready);
      return { title: 'Review queue', headline: `${q.length} submitted · ${ready.length} ready`, summary: q.length ? `Open a sheet to check it, return it with a note, or approve every ready sheet at once.` : 'Nothing is waiting for review.',
        table: { columns: ['class', 'sheet', 'teacher', 'revision', 'ready'], rows: q.map(x => ({ class: x.className, sheet: x.subject, teacher: x.teacher, revision: x.revision, ready: x.ready ? 'Yes' : 'Marks missing' })) }, open: { view: 'exams', tab: 'review' },
        next: ready.length ? [`approve all ready sheets`] : [] };
    } },

  { name: 'exam_approve', title: 'Approve submitted sheets (one, a class, or every ready sheet)', area: 'Examinations', kind: 'WRITE', roles: ADM, words: ['approve'],
    example: 'approve all ready sheets', match: [[/\bapprove\b/, 8]], not: /\b(leave|expense|payment)\b/, args: base,
    async plan(a, X) {
      const ex = await resolve(a, X); let q = (await ex.reviewQueue(ctxOf(a))); if (a.classId) q = q.filter(x => x.classId === a.classId);
      const cls = a.classId ? await X.store.get('classes', a.classId) : null; const subj = cls ? findSubject(a.t, cls.subjects) : null; if (subj) q = q.filter(x => x.subjectId === subj.id);
      const go = q.filter(x => x.ready && x.canApprove); const skip = q.filter(x => !x.ready || !x.canApprove);
      a._ids = go.map(x => x.id);
      return { title: `Approve ${go.length} sheet${go.length === 1 ? '' : 's'}`, fields: [['Scope', cls ? `${cls.name}${subj ? ' · ' + subj.name : ''}` : 'Whole school']], table: { columns: ['class', 'sheet', 'teacher', 'action'], rows: [...go.map(x => ({ class: x.className, sheet: x.subject, teacher: x.teacher, action: 'Approve & lock' })), ...skip.map(x => ({ class: x.className, sheet: x.subject, teacher: x.teacher, action: !x.ready ? 'Skip — marks missing' : 'Skip — you submitted it' }))] },
        checks: { errors: go.length ? [] : ['There is no ready, submitted sheet to approve'], warnings: [] }, effects: ['Approved sheets are locked; they can still be returned for correction'] };
    },
    async execute(a, X) { const ex = await EX(X); for (const id of a._ids) await ex.approve(id); return { summary: `${a._ids.length} sheet${a._ids.length === 1 ? '' : 's'} approved and locked.`, records: a._ids.map(id => ({ col: 'exam_sheets', id, label: id.split('|').slice(2).join(' · ') })), undo: async () => { for (const id of a._ids) await ex.returnSheet(id, 'Approval undone'); return 'Approval undone — sheets returned to their teachers.'; }, next: ['review queue'] }; } },

  { name: 'exam_submit', title: 'Submit a sheet for review (locks it)', area: 'Examinations', kind: 'WRITE', roles: ACAD, words: ['submit'],
    example: 'submit 8-B mathematics sheet', match: [[/\bsubmit\b.*\b(sheet|marks?|scores?|results?)\b|\bsubmit\b/, 8]], not: /\b(leave|enquiry|payment)\b/, args: base, need: [askClassX],
    async plan(a, X) {
      const ex = await resolve(a, X); const cls = await X.store.get('classes', a.classId); const subj = findSubject(a.t, cls.subjects); if (!subj) throw new Error(`Which sheet? ${[...cls.subjects.map(s => s.name), 'General sheet'].join(', ')}.`);
      const ctx = await ex.context(ctxOf(a), a.classId); await ex.sheetsFor(cls.id, ctx); const id = ex.sheetId(ctx.session, ctx.term, cls.id, subj.id); const v = await ex.view(id); a._id = id;
      const empty = v.progress.total - v.progress.done; const errors = [];
      if (!v.canEdit) errors.push(`This sheet is ${STATUS[v.sheet.status].toLowerCase()} — you cannot submit it`); if (v.sheet.kind === 'subject' && empty) errors.push(`${empty} mark${empty > 1 ? 's are' : ' is'} still empty (type ABS or EX where it applies)`);
      return { title: `Submit ${subj.name} · ${cls.name}`, fields: [['Sheet', subj.name], ['Entered', `${v.progress.pct}%`], ['Revision', String((v.sheet.revision ?? 0) + 1)]], checks: { errors, warnings: [] }, effects: ['The sheet is locked and goes to the review queue', 'The reviewer can approve it or return it with a note'] };
    },
    async execute(a, X) { const ex = await EX(X); const s = await ex.submit(a._id); return { summary: `${s.subject} · ${a._id.split('|')[2]} submitted for review (revision ${s.revision}).`, records: [{ col: 'exam_sheets', id: a._id, label: 'Submitted' }], next: ['my result tasks'] }; } },

  { name: 'exam_return', title: 'Return a sheet to its teacher for correction', area: 'Examinations', kind: 'WRITE', roles: ADM, words: [],
    example: 'return 8-B science sheet: check the practical marks', match: [[/\b(return|send back|reject|unlock|reopen)\b.*\b(sheet|marks?|scores?)\b/, 9]], args: (e, t, raw, lex) => ({ ...base(e, t, raw, lex), note: raw.split(/[:—-]\s*/).slice(1).join(' ').trim() || '' }), need: [askClassX],
    async plan(a, X) {
      const ex = await resolve(a, X); const cls = await X.store.get('classes', a.classId); const subj = findSubject(a.t, cls.subjects); if (!subj) throw new Error('Which sheet should go back?');
      const ctx = await ex.context(ctxOf(a), a.classId); const id = ex.sheetId(ctx.session, ctx.term, cls.id, subj.id); const v = await ex.view(id); a._id = id;
      return { title: `Return ${subj.name} · ${cls.name}`, fields: [['Teacher', v.sheet.teacher], ['Note', a.note || '(none)']], checks: { errors: ['submitted', 'approved'].includes(v.sheet.status) ? [] : [`The sheet is ${STATUS[v.sheet.status]}, not submitted`], warnings: a.note ? [] : ['Add a note after a colon so the teacher knows what to fix'] }, effects: ['The sheet unlocks for the teacher, marked “Returned”'] };
    },
    async execute(a, X) { const ex = await EX(X); await ex.returnSheet(a._id, a.note); return { summary: `Returned to the teacher${a.note ? `: “${a.note}”` : ''}.`, records: [{ col: 'exam_sheets', id: a._id, label: 'Returned' }] }; } },

  { name: 'exam_calculate', title: 'Calculate results (totals, averages, grades, positions)', area: 'Examinations', kind: 'WRITE', roles: ADM, words: ['calculate'],
    example: 'calculate results for 8-B', match: [[/\b(calculate|compute|process|work out|generate)\b.*\b(results?|positions?|averages?|grades?|totals?)\b/, 10]], args: base, need: [askClassX],
    async plan(a, X) {
      const ex = await resolve(a, X); const cls = await X.store.get('classes', a.classId); const rd = await ex.readiness(cls.id, ctxOf(a)); const T = await ex.termInfo(rd.ctx.session, rd.ctx.term);
      return { title: `Calculate ${T.name} results · ${cls.name}`, fields: [['Marking scheme', rd.scheme.name], ['Grading', (GRADE_SCALES[rd.scheme.scale] ?? { name: rd.scheme.scale }).name ?? 'class set-up'], ['Approved', `${rd.approved} of ${rd.subjects} subjects`]],
        table: { columns: ['check', 'result'], rows: rd.items.length ? rd.items.map(i => ({ check: i.severity === 'error' ? '✗ ' + i.where : i.severity === 'warn' ? '! ' + i.where : 'i ' + i.where, result: i.text })) : [{ check: '✓', result: 'Every sheet approved, every mark in' }] },
        checks: { errors: [], warnings: rd.items.filter(i => i.severity !== 'info').map(i => i.text) }, effects: [rd.ready ? 'Results are calculated and saved — ready to publish' : 'Results are calculated as a DRAFT (incomplete subjects are marked); recalculate after the last sheet is approved'] };
    },
    async execute(a, X) {
      const ex = await EX(X); const { res, insights, result } = await ex.calculate(a.classId, ctxOf(a)); const b = await ex.broadsheet(a.classId, ctxOf(a));
      return { summary: `${res.summary.complete} of ${res.summary.students} results complete · class average ${res.summary.class_average ?? '—'}%. ${insights.lines[0] ?? ''}`, records: [{ col: 'exam_results', id: result.id, label: 'Results' }], docs: [{ title: 'Broadsheet', html: b.html }], next: [`publish results ${res.class.arm}`, `report cards ${res.class.arm}`, `broadsheet ${res.class.arm}`] };
    } },

  { name: 'exam_broadsheet', title: 'Broadsheet with subject insights (Excel download)', area: 'Examinations', kind: 'READ', roles: ACAD, words: ['broadsheet', 'mastersheet'],
    example: 'broadsheet 8-B', match: [[/\b(broad ?sheet|master ?(list|sheet)|class results?|class positions?|result analysis|subject (insights|analysis|performance))\b/, 9]], args: base, need: [askClassX],
    async run(a, X) {
      const ex = await resolve(a, X); const b = await ex.broadsheet(a.classId, ctxOf(a)); const res = b.res; const T = await ex.termInfo(res.session, res.term);
      return { title: `Broadsheet · ${res.class.arm} · ${T.name}`, headline: res.summary.class_average != null ? `Class average ${res.summary.class_average}%` : 'Results incomplete', summary: `${res.summary.complete} of ${res.summary.students} complete · ${b.status}${b.stale && b.status !== 'not calculated' ? ' (marks changed since — recalculate)' : ''}.`,
        tiles: [{ label: 'Class average', value: res.summary.class_average != null ? `${res.summary.class_average}%` : '—' }, { label: 'Highest', value: res.summary.highest != null ? `${res.summary.highest}%` : '—' }, { label: 'Lowest', value: res.summary.lowest != null ? `${res.summary.lowest}%` : '—' }, { label: 'Passed', value: `${res.summary.passed} of ${res.summary.complete}` }],
        insights: b.insights.lines, chart: { labels: b.insights.subjects.map(s => s.subject), values: b.insights.subjects.map(s => s.average ?? 0) },
        table: { columns: ['pos', 'student', 'average', 'grade'], rows: [...res.rows].sort((x, y) => (x.position ?? 999) - (y.position ?? 999)).map(r => ({ pos: r.position ?? '—', student: r.student.name, average: r.average != null ? r.average.toFixed(2) : 'incomplete', grade: r.grade ?? '' })) },
        docs: [{ title: 'Broadsheet', html: b.html }], files: [{ label: 'Broadsheet (Excel)', kind: 'xlsx', make: { fn: 'broadsheet', classId: a.classId, term: a.term } }], next: [`report cards ${res.class.arm}`, `publish results ${res.class.arm}`] };
    } },

  { name: 'exam_cards', title: 'Prepare report cards (print-ready PDF pack or ZIP of individual cards)', area: 'Examinations', kind: 'READ', roles: ACAD, words: ['reportcards', 'cards'],
    example: 'report cards for 8-B', match: [[/\b(report ?cards?|result ?cards?|terminal reports?|progress reports?|mark ?sheets? for parents)\b/, 8], [/\b(prepare|print|generate|make|download)\b.*\b(cards?|reports?)\b/, 9]], not: /\bpublish\b|\bset ?up\b|\bconfigure\b|\bformats?\b/, args: base, need: [askClassX],
    async run(a, X) {
      const ex = await resolve(a, X); const order = /\bby name|alphabetical/.test(a.t) ? 'name' : /admission/.test(a.t) ? 'admission' : 'position';
      const c = await ex.prepareCards(a.classId, { order, includeHeld: /\binclud\w* held\b/.test(a.t), ...ctxOf(a) });
      return { title: c.title, headline: `${c.count} card${c.count === 1 ? '' : 's'}${c.published ? '' : ' · DRAFT'}`, summary: `${c.published ? 'Published results.' : 'Not published yet — every page carries a DRAFT mark.'} Ordered by ${order}. Each card has a verification code.${c.held ? ` ${c.held} held card${c.held > 1 ? 's' : ''} left out.` : ''} Use Print → Save as PDF for one PDF of the class, or download the ZIP of individual cards.`,
        docs: [{ title: 'Report cards', html: c.html }], files: [{ label: 'ZIP of individual cards', kind: 'zip', make: { fn: 'prepareCards', classId: a.classId, term: a.term, order } }], next: c.published ? [] : [`publish results ${c.title.split(' · ')[0]}`] };
    } },

  { name: 'exam_publish', title: 'Publish results to parents (with release checks, holds and scheduling)', area: 'Examinations', kind: 'WRITE', roles: ADM, words: ['publish'],
    example: 'publish results for 8-B', match: [[/\b(publish|release)\b/, 9], [/\bsend\b.*\b(results?|report ?cards?)\b/, 8]], not: /\b(unpublish|withdraw)\b/, args: base, need: [askClassX],
    async plan(a, X) {
      const ex = await resolve(a, X); const cls = await X.store.get('classes', a.classId); const chk = await ex.releaseChecks(cls.id, ctxOf(a)); const T = await ex.termInfo(chk.ctx.session, chk.ctx.term);
      const date = (a.t.match(/\b(on|from)\s+(\d{1,2}\s+[a-z]+(?:\s+20\d\d)?|20\d\d-\d\d-\d\d)/) ?? [])[2]; let at = null; if (date) { const d = new Date(/\d{4}/.test(date) ? date : `${date} ${X.today.slice(0, 4)}`); if (!isNaN(d)) at = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10); }
      let holds = []; if (/\bhold\b.*\b(fees?|owing|debtors?|defaulters?)\b/.test(a.t)) { for (const s of await X.store.list('students', s => s.classId === cls.id)) if ((await X.balanceOf(s.id)) > 0) holds.push(s.id); }
      a._at = at; a._holds = holds; const studs = await X.store.list('students', s => s.classId === cls.id);
      return { title: `Publish ${T.name} results · ${cls.name}`, fields: [['When', at ? `Scheduled for ${fmtDate(at)}` : 'Now'], ['Held back', holds.length ? `${holds.length} (fees owing)` : 'None'], ['Parents told by', 'SMS / WhatsApp']],
        table: { columns: ['check', 'result'], rows: chk.items.map(i => ({ check: i.severity === 'error' ? '✗ ' + i.where : '! ' + i.where, result: i.text })) },
        checks: { errors: chk.items.filter(i => i.severity === 'error').map(i => i.text), warnings: chk.items.filter(i => i.severity === 'warn').map(i => i.text) },
        effects: [`${studs.length - holds.length} parents can see the result and download the card`, `${studs.length - holds.length} messages: “${cls.name} ${T.name} results are ready”`, ...(holds.length ? [`${holds.length} cards held until fees are cleared`] : [])] };
    },
    async execute(a, X) {
      const ex = await EX(X); const doc = await ex.publish(a.classId, { holds: a._holds, at: a._at, ...ctxOf(a) }); const cls = await X.store.get('classes', a.classId); const T = await ex.termInfo(doc.session, doc.term); const recs = [{ col: 'exam_results', id: doc.id, label: doc.status }];
      if (doc.status === 'published') for (const s of await X.store.list('students', s => s.classId === a.classId && !a._holds.includes(s.id))) { const n = await X.next('message'); await X.store.insert('messages', { id: `MSG-${n}`, to: s.parent_name, phone: s.parent_phone, studentId: s.id, channel: 'SMS', text: `Dear ${s.parent_name || 'Parent'}, ${s.name}'s ${T.name} result is ready in the LearnX parent app. — ${X.school.short ?? X.school.name}`, status: X.sendMessages ? 'Sent' : 'Queued', date: X.today, run_no: X.run_no, source: 'AI Command Centre' }); }
      return { summary: doc.status === 'scheduled' ? `${cls.name} results scheduled for ${fmtDate(doc.publish_at)}.` : `${cls.name} ${T.name} results published; parents told.`, records: recs, undo: async () => { await ex.unpublish(a.classId, ctxOf(a)); return 'Results withdrawn from parents.'; }, next: [`report cards ${cls.name}`] };
    } },

  { name: 'exam_schemes', title: 'Board templates, marking schemes and grading', area: 'Examinations', kind: 'READ', roles: [...ACAD, 'accountant'], words: ['schemes', 'grading'],
    example: 'marking schemes', match: [[/\b(marking schemes?|board templates?|grading (system|scale|scheme)|grade (scale|bands)|assessment (structure|scheme)|how (are|is) (marks|grades?|results?) (calculated|worked out))\b/, 9]], not: /\b(use|set|change|switch|apply)\b/, args: base,
    async run(a, X) {
      const ex = await EX(X); const all = await ex.schemes(); const classes = await ex.classes(); const using = {}; for (const c of classes) { const s = await ex.schemeFor(c.id); (using[s.id] ??= []).push(c.name); }
      const shown = all.filter(s => using[s.id] || s.region === (X.school.country === 'IN' ? 'IN' : 'NG') || s.region === 'INTL');
      return { title: 'Marking schemes and grading', summary: `Pick a board template, or make your own (parts must add up to 100). Say “use <scheme> for <class or level>”.`,
        table: { columns: ['scheme', 'parts', 'grading', 'pass', 'used by'], rows: shown.map(s => ({ scheme: s.name.split(' · ')[0].replace(/ \(this.*$/, ''), parts: s.components.map(c => `${c.short ?? c.label} ${c.max}`).join(' · '), grading: (GRADE_SCALES[s.scale]?.bands ?? s.custom_scale?.bands ?? []).map(b => `${b[0]} ${b[1]}+`).join(', ') || s.scale, pass: `${s.pass_mark}%`, 'used by': (using[s.id] ?? []).join(', ') || '—' })) },
        open: { view: 'exams', tab: 'setup' }, next: X.school.country === 'IN' ? ['use ICSE scheme for grade 9', 'use CBSE 9–10 scheme for grade 10'] : ['use assignment test exam scheme for JSS 1', 'use CA1 CA2 exam scheme for all classes'] };
    } },

  { name: 'exam_set_scheme', title: 'Change the marking scheme for a class, a level or the whole school', area: 'Examinations', kind: 'WRITE', roles: ADM, words: [],
    example: 'use assignment 10 test 30 exam 60 for JSS 1', match: [[/\b(use|set|change|switch|apply|make)\b.*\b(scheme|template|grading|marking|cbse|icse|state board|cambridge|igcse|ca1|assignment)\b/, 9]], args: base,
    async plan(a, X) {
      const ex = await EX(X); const all = await ex.schemes(); const t = a.t;
      const parts = [...t.matchAll(/\b(assignment|test|exam|examination|ca ?1|ca ?2|ca|periodic test|pt|notebook|enrichment|internal|project|practical|written|coursework)\s*(?:of|=|:)?\s*(\d{1,2})\b/g)].map(m => ({ key: m[1].replace(/\s+/g, '').replace('examination', 'exam').replace('periodictest', 'pt'), label: m[1].replace(/\b\w/g, c => c.toUpperCase()).replace(/^Ca ?(\d)/, 'CA$1').replace(/^Ca$/, 'CA').replace(/^Pt$/, 'PT'), max: Number(m[2]) }));
      let scheme = null, custom = null;
      if (parts.length >= 2) { const same = all.find(s => s.components.length === parts.length && s.components.every((c, i) => c.max === parts[i].max && (c.key === parts[i].key || c.label.toLowerCase().includes(parts[i].key)))); if (same) scheme = same; else custom = { name: parts.map(p => `${p.label} ${p.max}`).join(' · '), components: parts.map(p => ({ ...p, short: p.label })), scale: X.school.country === 'IN' ? 'CBSE8' : 'WAEC', pass_mark: X.school.country === 'IN' ? 33 : 50, trial_mark: X.school.country === 'IN' ? 28 : 40, final_term: X.school.country === 'IN' ? 2 : 3, terms: X.school.country === 'IN' ? 2 : 3, traits: all[0].traits }; }
      if (!scheme && !custom) { const keys = [['cbse-ia20', /cbse (9|class 9|9.10|board)|internal 20/], ['cbse-term', /cbse/], ['icse', /icse/], ['state', /state/], ['igcse', /cambridge|igcse/], ['ng-ate', /assignment/], ['ng-primary', /primary/], ['ng-ca-40-60', /ca1|ca 1|40.?60|waec/]]; const k = keys.find(([, re]) => re.test(t)); scheme = k ? all.find(s => s.id === k[0]) : null; }
      if (!scheme && !custom) throw new Error('Which scheme? Say e.g. “use ICSE for grade 9” or “use assignment 10 test 30 exam 60 for JSS 1”.');
      const total = (scheme ?? custom).components.reduce((s, c) => s + c.max, 0); const classes = await X.store.list('classes');
      const cls = findClass(t, classes); const grade = cls ? null : findGrade(t, classes); const target = /\b(all|every|whole school)\b/.test(t) ? 'all' : cls?.id ?? grade ?? null;
      if (!target) throw new Error('For which class, level or “all classes”?');
      const affected = target === 'all' ? classes : classes.filter(c => c.id === target || c.grade === target);
      a._target = target; a._scheme = scheme?.id; a._custom = custom;
      return { title: `Marking scheme → ${(scheme ?? custom).name}`, fields: [['Applies to', target === 'all' ? 'Every class' : affected.map(c => c.name).join(', ')], ['Parts', (scheme ?? custom).components.map(c => `${c.label} /${c.max}`).join(' + ') + ` = ${total}`], ['Grading', (GRADE_SCALES[(scheme ?? custom).scale]?.name) ?? 'class set-up']],
        checks: { errors: total === 100 ? [] : [`The parts add up to ${total}, not 100`], warnings: [] }, effects: [`New score sheets for ${affected.length} class${affected.length === 1 ? '' : 'es'} use these columns`, 'Marks already typed are kept'] };
    },
    async execute(a, X) { const ex = await EX(X); const r = await ex.setScheme(a._target, a._scheme, { custom: a._custom }); return { summary: `${r.classes.length} class${r.classes.length === 1 ? '' : 'es'} now use “${r.scheme.name}”.${r.warning ? ' ' + r.warning : ''}`, records: [{ col: 'exam_settings', id: 'settings', label: 'Marking scheme' }], next: ['marking schemes'] }; } },

  { name: 'exam_promotion', title: 'Promotion decisions (promote, on trial, repeat)', area: 'Examinations', kind: 'READ', roles: ADM, words: ['promotion'],
    example: 'promotion list 8-B', match: [[/\b(promotion|promoted|who (will )?repeat|repeaters?|on trial)\b/, 9]], args: base, need: [askClassX],
    async run(a, X) {
      const ex = await resolve(a, X); const p = await ex.promotions(a.classId, ctxOf(a)); const cls = await X.store.get('classes', a.classId);
      const count = k => p.rows.filter(r => r.decision === k).length;
      return { title: `Promotion · ${cls.name}`, headline: p.final ? `${count('PROMOTED')} promoted · ${count('TRIAL')} on trial · ${count('REPEAT')} repeat` : 'Not the final term', summary: p.final ? 'Decisions follow the pass mark and required subjects; the head can change any of them in the workspace before publishing.' : 'Promotion is decided in the final term of the session. This shows each average so far.',
        table: { columns: ['student', 'average', 'decision'], rows: p.rows.map(r => ({ student: r.student.name, average: r.average ?? 'incomplete', decision: r.decision ?? '—' })) }, open: { view: 'exams', classId: a.classId, tab: 'results' } };
    } },

  { name: 'exam_result', title: "A student's result (parents see published results only)", area: 'Examinations', kind: 'READ', roles: [...ACAD, 'parent'], words: ['result'],
    example: "Rahul Bhat's result", match: [[/\b(result|results|grades?|position|report ?card|performance|scores?|marks) (of|for)\b|'s ((first|second|third|term \d) )?(term )?(result|report ?card|grades?|marks)|how did .* do|\bmy (child'?s?|son'?s?|daughter'?s?|ward'?s?) (result|report|grades?|marks)/, 9], [/^(result|my result|results)$/, 5]],
    not: /\b(enter|record|calculate|publish|close|broadsheet)\b/, args: (e, t, raw, lex) => ({ ...base(e, t, raw, lex), studentId: e.studentId }), need: [{ key: 'studentId', ask: 'Which student?', options: async (X, a, e) => (e?.studentChoices ?? (await X.students()).slice(0, 8)).map(s => ({ label: s.name, value: s.id })) }],
    async run(a, X) {
      const ex = await EX(X); const st = await X.student(a.studentId); const r = await ex.resultFor(st.id, ctxOf(a)); const T = r.res ? await ex.termInfo(r.res.session, r.res.term) : await ex.termInfo(undefined, a.term);
      if (!r.published && X.user.role === 'parent') return { title: `${st.name} · ${T.name}`, headline: 'Not published yet', summary: `${T.name} results are not published yet. You'll get a message the moment they are.` };
      const row = r.row; if (!row) return { title: st.name, summary: 'No result yet.' };
      const c = await ex.prepareCards(st.classId, { studentIds: [st.id], includeHeld: X.user.role !== 'parent', ...ctxOf(a) });
      return { title: `${st.name} · ${T.name}`, headline: row.average != null ? `${row.average.toFixed(2)}% · ${row.grade} ${row.remark ?? ''}`.trim() : 'Incomplete',
        summary: `${row.subjects.filter(s => s.score != null).length} subjects${row.position ? `, position ${row.position} of ${row.in_class}` : ''}; best: ${[...row.subjects].filter(s => s.score != null).sort((x, y) => y.score - x.score)[0]?.name ?? '—'}.${row.promotion ? ` ${row.promotion.text}.` : ''}${r.published ? '' : ' (not yet published to parents)'}`,
        table: { columns: ['subject', 'score', 'grade', 'class avg'], rows: row.subjects.map(s => ({ subject: s.name, score: s.exempt ? 'EX' : s.score ?? '—', grade: s.grade ?? '', 'class avg': s.stats?.average ?? '' })) }, docs: [{ title: 'Report card', html: c.html }] };
    } },

  { name: 'exam_close_term', title: 'Close the term for a class in one go: approve ready sheets → attendance → comments → calculate → publish → cards → tell parents', area: 'Workflows', kind: 'FLOW', roles: ADM, words: ['closeterm', 'endterm'],
    example: 'close term for 8-B', match: [[/\bclose (the )?term\b|\bend of term\b|\bend (the )?term\b|\bfinish (the )?term\b|\bterm end\b|\bclose results?\b/, 11]], args: base, need: [askClassX],
    async plan(a, X) {
      const ex = await resolve(a, X); const cls = await X.store.get('classes', a.classId); const ctx = await ex.context(ctxOf(a), a.classId); const T = await ex.termInfo(ctx.session, ctx.term);
      const { sheets } = await ex.sheetsFor(cls.id, ctx); const q = sheets.filter(s => s.status === 'submitted' && (s.progress.done >= s.progress.total || s.kind === 'general'));
      const gen = sheets.find(s => s.kind === 'general'); const notDone = sheets.filter(s => s.kind === 'subject' && !['approved', 'submitted'].includes(s.status));
      const empty = sheets.filter(s => s.kind === 'subject' && s.progress.done < s.progress.total);
      const steps = [['1', `Approve ${q.length} ready submitted sheet${q.length === 1 ? '' : 's'}`, q.map(s => s.subject).join(', ') || 'none waiting'], ['2', 'Days present from the register', gen.status === 'approved' ? 'general sheet already approved' : 'fills the general sheet'], ['3', 'Suggested comments for empty comments', 'class teacher + principal, editable'], ['4', 'Calculate results, positions and promotion', ''], ['5', 'Publish to parents + SMS', ''], ['6', 'Report cards (print pack + ZIP)', '']];
      const errors = []; if (empty.length) errors.push(`Marks still missing in ${empty.map(s => `${s.subject} (${s.progress.total - s.progress.done})`).join(', ')}`); if (notDone.filter(s => !empty.includes(s)).length) errors.push(`Not yet submitted: ${notDone.filter(s => !empty.includes(s)).map(s => s.subject).join(', ')}`);
      return { title: `Close ${T.name} · ${cls.name}`, fields: [['Class', cls.name], ['Term', `${T.name} ${ctx.session}`], ['Sheets', `${sheets.filter(s => s.status === 'approved').length} of ${sheets.length} approved`]], table: { columns: ['step', 'what', 'detail'], rows: steps.map(([step, what, detail]) => ({ step, what, detail })) }, checks: { errors, warnings: [] }, effects: ['Each step is recorded with this run number; publishing can be undone'] };
    },
    async execute(a, X) {
      const ex = await EX(X); const ctx = await ex.context(ctxOf(a), a.classId); const cls = await X.store.get('classes', a.classId); const log = [];
      const done = await ex.approveAllReady({ classId: cls.id, ...ctx }); log.push(`${done.length} sheets approved`);
      const gid = ex.sheetId(ctx.session, ctx.term, cls.id, ex.GENERAL); let g = await ex.view(gid);
      if (g.canEdit) { const f = await ex.fillAttendance(gid); log.push(`days present for ${f.filled}`); const s = await ex.suggestComments(cls.id, ctx); log.push(`${s.applied} comments suggested`); await ex.submit(gid).catch(() => {}); }
      g = await ex.view(gid); if (g.sheet.status === 'submitted') { await ex.approve(gid).catch(() => {}); }
      const c = await ex.calculate(cls.id, ctx); log.push(`results: class average ${c.res.summary.class_average}%`);
      const chk = await ex.releaseChecks(cls.id, ctx); let published = false;
      if (chk.ok) { await ex.publish(cls.id, ctx); published = true; const T = await ex.termInfo(ctx.session, ctx.term); for (const s of await X.store.list('students', s => s.classId === cls.id)) { const n = await X.next('message'); await X.store.insert('messages', { id: `MSG-${n}`, to: s.parent_name, phone: s.parent_phone, studentId: s.id, channel: 'SMS', text: `Dear ${s.parent_name || 'Parent'}, ${s.name}'s ${T.name} result is ready in the LearnX parent app. — ${X.school.short ?? X.school.name}`, status: X.sendMessages ? 'Sent' : 'Queued', date: X.today, run_no: X.run_no, source: 'AI Command Centre' }); } log.push('published, parents told'); }
      else log.push(`not published: ${chk.items.find(i => i.severity === 'error')?.text}`);
      const cards = await ex.prepareCards(cls.id, ctx); const b = await ex.broadsheet(cls.id, ctx);
      return { summary: `${cls.name}: ${log.join(' · ')}.`, records: [{ col: 'exam_results', id: c.result.id, label: published ? 'Published' : 'Calculated' }], docs: [{ title: 'Report cards', html: cards.html }, { title: 'Broadsheet', html: b.html }], undo: published ? async () => { await ex.unpublish(cls.id, ctx); return 'Results withdrawn from parents (sheets stay approved).'; } : null, next: [`broadsheet ${cls.name}`] };
    } },
];
export { EX as examsFor };

/** Files a reply offers ({ make }) are produced on demand, so replies stay plain JSON (chat, app, MCP alike). */
export async function makeFile(X, make) {
  const ex = await EX(X);
  if (make.fn === 'exportSheet') { const f = await ex.exportSheet(make.id); return { name: f.name, bytes: f.bytes, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }; }
  if (make.fn === 'broadsheet') { const b = await ex.broadsheet(make.classId, make.term ? { term: make.term } : {}); return { name: b.xlsx.name, bytes: b.xlsx.bytes, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }; }
  if (make.fn === 'prepareCards') { const c = await ex.prepareCards(make.classId, { format: 'zip', order: make.order, ...(make.term ? { term: make.term } : {}) }); return { name: c.zip.name, bytes: c.zip.bytes, mime: 'application/zip' }; }
  throw new Error('Unknown file.');
}
