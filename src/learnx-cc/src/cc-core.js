// LearnX AI Command Centre · core.
//   const cc = createCommandCentre({ store, userId: 'admin' });
//   await cc.ask('collection')            → an answer (READ) — or a question if something is missing
//   await cc.ask('collect 25000 from Tobi Adeyemi by transfer') → a plan with a full preview; NOTHING is saved yet
//   await cc.approve(planId)              → saved, verified, proof recorded, documents ready to print
//   await cc.undo(runNo)                  → reversed where the command allows it
// Every reply has the same shape (see REPLY in the Master Build) so any screen — this one, the live LearnX app, a
// WhatsApp bot or an MCP server — can show it.
import { COMMANDS } from './cc-commands.js';
import { normalize, entities, rankCommands } from './cc-understand.js';
import { sha256 } from './cc-hash.js';
import { fmtDate } from './cc-docs.js';
import { pickEntity } from './cc-query.js';
import { makeFile, findClass } from './cc-cmd-exams.js';

const genCls = c => ({ id: c.id, name: /^\d+$/.test(String(c.grade)) ? `Grade ${c.grade}` : c.grade, arm: c.name, grade: String(c.grade), section: c.section, teacher: c.class_teacher, level: c.level, subjects: c.subjects ?? [] });
const ROLE_LABEL = { super_admin: 'Super Admin', head: 'Head teacher', accountant: 'Bursar', teacher: 'Class teacher', parent: 'Parent', visitor: 'Visitor' };
const KEYS = { classId: 'Class', studentId: 'Pupil', amount: 'Amount', mode: 'Paid by', period: 'Period', term: 'Term', kind: 'Report', subject: 'Subject', component: 'Part', head: 'For', vendor: 'To', className: 'Class', arm: 'Arm', teacher: 'Teacher', audience: 'To', date: 'Date', reason: 'Reason', child_name: 'Child', class_wanted: 'Class wanted', phone: 'Phone', session: 'Session' };

export function createCommandCentre({ store, userId = 'admin', today = null, sendMessages = false, commands = COMMANDS, onEvent = () => {} } = {}) {
  let user = null; let school = null; let TODAY = today;
  const plans = new Map(); const undos = new Map(); let question = null; let last = null;
  const byName = Object.fromEntries(commands.map(c => [c.name, c])); let off = new Set();

  async function boot(id = userId) {
    user = (await store.get('users', id)) ?? { id, name: 'Guest', role: 'visitor', classIds: [], childIds: [] };
    school = (await store.list('school'))[0] ?? { name: 'School', currency: '' };
    TODAY ??= (await store.get('_meta', 'meta'))?.today ?? new Date().toISOString().slice(0, 10);
    question = null; last = null;
    off = new Set(); for (const c of commands) if (c.available && !(await c.available(store))) off.add(c.name);   // e.g. Nigerian report-card commands only where those classes exist
  }
  const can = name => !!byName[name]?.roles.includes(user.role) && !off.has(name);
  const money = n => `${school.currency ?? ''}${Math.round(n).toLocaleString('en-NG')}`;

  /** The context every command receives: data access already limited to what this person may see. */
  async function ctx(extra = {}) {
    const visibleStudent = s => user.role === 'parent' ? user.childIds.includes(s.id) : user.role === 'teacher' ? user.classIds.includes(s.classId) : !['visitor'].includes(user.role);
    const X = {
      store, user, school, today: TODAY, cur: school.currency ?? '', money, can, sendMessages,
      commands: () => commands.filter(c => c.roles.includes(user.role) && !off.has(c.name)),
      command: n => byName[n], pendingCount: () => [...plans.values()].filter(p => p.status === 'PENDING').length,
      // On the roll = Active, exactly as the app's class lists, registers and fee screens count them.
      async students(filter) { return (await store.list('students', filter)).filter(visibleStudent).filter(s => !s.status || s.status === 'Active'); },
      async allStudents(filter) { return (await store.list('students', filter)).filter(visibleStudent); },
      async student(id) { const s = await store.get('students', id); if (!s || !visibleStudent(s)) throw new Error('You can only see your own pupils.'); return s; },
      // Report-card classes (Nigeria) where they exist; otherwise the school's own Classes & Sections, in the same shape.
      async classes() { const rc = await store.list('rc_classes'); const list = rc.length ? rc : (await store.list('classes')).map(genCls); return list.filter(c => user.role !== 'teacher' || user.classIds.includes(c.id)); },
      async cls(id) { const c = (await store.get('rc_classes', id)) ?? ((g => g && genCls(g))(await store.get('classes', id))); if (c && user.role === 'teacher' && !user.classIds.includes(c.id)) throw new Error('That is not your class.'); if (c && !c.students) c.students = (await store.list('students', s => s.classId === c.id)).map(s => ({ id: s.id, name: s.name, gender: s.gender, dob: s.dob })); return c; },
      async cfg(id) { return store.get('rc_configs', id); },
      async terms(session) { return store.get('terms', session); },
      // a store whose invoices carry their own balance (the school ERP) is the source of truth; otherwise billed − paid
      async balanceOf(id) { const inv = await store.list('fee_invoices', { studentId: id }); if (inv.length && inv.every(x => typeof x.balance === 'number')) return Math.round(inv.reduce((s, x) => s + x.balance, 0) * 100) / 100; const pay = await store.list('payments', { studentId: id }); return inv.reduce((s, x) => s + x.amount, 0) - pay.reduce((s, x) => s + x.amount, 0); },
      async next(counter) { const m = (await store.get('_meta', 'meta')) ?? { id: 'meta', counters: {} }; const c = { ...(m.counters ?? {}) }; c[counter] = (c[counter] ?? 0) + 1; if (await store.get('_meta', 'meta')) await store.update('_meta', 'meta', { counters: c }); else await store.insert('_meta', { id: 'meta', counters: c }); return c[counter]; },
      proof: () => ({ run_no: X.run_no, by: X.approver ?? user.name }),
      ...extra,
    };
    return X;
  }
  async function lexicon() {
    const X = await ctx(); const students = user.role === 'visitor' ? [] : await X.students(); const rcs = user.role === 'visitor' ? [] : await X.classes();
    const gen = user.role === 'visitor' ? [] : (await store.list('classes')).filter(c => !rcs.some(r => r.id === c.id) && (user.role !== 'teacher' || user.classIds.includes(c.id))).map(c => ({ id: c.id, name: /^\d+$/.test(String(c.grade)) ? `Grade ${c.grade}` : c.grade, arm: c.name, grade: String(c.grade), section: c.section, subjects: c.subjects ?? [] }));
    const classes = [...rcs, ...gen];
    return { students, classes, subjects: [...new Map(classes.flatMap(c => c.subjects).map(s => [s.name, s])).values()] };
  }
  async function describe(a, lex) {
    const chips = [];
    for (const [k, v] of Object.entries(a)) { if (v == null || k.startsWith('_') || (Array.isArray(v) && !v.length) || typeof v === 'object' && !Array.isArray(v) && k !== 'period') continue;
      const label = KEYS[k]; if (!label) continue;
      const val = k === 'classId' ? lex.classes.find(c => c.id === v)?.arm ?? v : k === 'studentId' ? lex.students.find(s => s.id === v)?.name ?? v : k === 'amount' ? money(v) : k === 'period' ? v.label : k === 'term' ? ['', 'First Term', 'Second Term', 'Third Term'][v] : Array.isArray(v) ? `${v.length}` : String(v);
      chips.push([label, val]); }
    return chips;
  }
  const say = (r) => { onEvent(r); return r; };

  async function runCommand(cmd, a, meta) {
    const X = await ctx({ said: meta.said }); const lex = meta.lex ?? await lexicon();
    // defaults from who is asking: a parent with one child, a teacher with one class
    if ('studentId' in a || cmd.need?.some(n => n.key === 'studentId')) if (!a.studentId && user.role === 'parent' && user.childIds.length === 1) a.studentId = user.childIds[0];
    if ((cmd.need?.some(n => n.key === 'classId')) && !a.classId && user.role === 'teacher' && user.classIds.length === 1) a.classId = user.classIds[0];
    for (const n of cmd.need ?? []) {
      if (n.when && !n.when(a)) continue;
      const v = a[n.key]; if (v != null && !(Array.isArray(v) && !v.length)) continue;
      const options = n.options ? await n.options(X, a, meta.e) : [];
      question = { cmd: cmd.name, args: a, key: n.key, options, said: meta.said, understood: meta.understood };
      return say({ kind: 'question', title: cmd.title, question: n.ask, options: options.map(o => ({ label: o.label, value: o.value })), understood: { ...meta.understood, chips: await describe(a, lex) } });
    }
    question = null;
    try {
      if (cmd.kind === 'READ') {
        const ans = await cmd.run(a, X); last = { cmd: cmd.name, args: a };
        return say({ kind: 'answer', command: cmd.name, understood: { ...meta.understood, chips: ans.chips ?? await describe(a, lex) }, ...ans });
      }
      const p = await cmd.plan(a, X); const id = `P${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const n = await X.next('run'); const run_no = `CC-${TODAY.slice(0, 4)}-${String(n).padStart(6, '0')}`;
      plans.set(id, { id, cmd: cmd.name, args: a, plan: p, said: meta.said, by: user.name, role: user.role, run_no, status: 'PENDING', at: new Date().toISOString() });
      return say({ kind: 'plan', planId: id, run_no, command: cmd.name, workflow: cmd.kind === 'FLOW', understood: { ...meta.understood, chips: await describe(a, lex) }, ...p,
        canApprove: !(p.checks?.errors?.length), summary: p.checks?.errors?.length ? `Can't go ahead yet: ${p.checks.errors[0]}` : `Nothing is saved yet. Check the preview, then approve.` });
    } catch (err) { return say({ kind: 'error', title: cmd.title, summary: err.message }); }
  }

  const api = {
    get user() { return user; }, get school() { return school; }, get today() { return TODAY; }, get store() { return store; }, roleLabel: r => ROLE_LABEL[r ?? user.role],
    boot, async switchUser(id) { await boot(id); return user; },
    commandsFor: () => commands.filter(c => c.roles.includes(user.role) && !off.has(c.name)).map(c => ({ name: c.name, title: c.title, area: c.area, kind: c.kind, words: c.words ?? [], example: c.example })),
    pending: () => [...plans.values()].filter(p => p.status === 'PENDING'),

    /** Anything typed or spoken: one word, a sentence, an answer to the last question. */
    async ask(raw) {
      if (!user) await boot();
      const lex = await lexicon();
      const words = [...lex.students.flatMap(s => s.name.toLowerCase().split(' ')), ...lex.subjects.flatMap(s => s.name.toLowerCase().split(' ')), 'gold', 'diesel', 'bursary'];
      const n = normalize(raw, words); const e = entities(n.text, raw, lex, TODAY);
      if (!e.classId) { const c = findClass(n.text, lex.classes.map(c => ({ id: c.id, grade: c.grade ?? c.name, section: c.section ?? String(c.arm).replace(c.name, '').replace(/^[-\s]+/, ''), name: c.arm }))); if (c) e.classId = c.id; }
      // the same name in several classes: the class said in the request picks one, otherwise ask which
      if (!e.studentId && e.studentChoices && e.classId) { const inCls = e.studentChoices.filter(c => c.classId === e.classId); if (inCls.length === 1) { e.studentId = inCls[0].id; delete e.studentChoices; } else if (inCls.length) e.studentChoices = inCls; }
      const understood = { said: raw, read: n.text, corrections: n.corrections, hinglish: n.hinglish };
      const allowed = commands.filter(c => c.roles.includes(user.role) && !off.has(c.name));
      let ranked = rankCommands(n.text, commands.filter(c => !off.has(c.name)));
      // An answer to the question just asked ("JSS 1-A", "Transfer", "25000", a name)
      const isOption = question?.options?.some(o => String(o.label).toLowerCase() === n.text || String(o.value).toLowerCase() === n.text || String(o.label).toLowerCase().startsWith(n.text));
      if (question && (isOption || ((!ranked.length || ranked[0].score < 6) && n.text.split(' ').length <= 6 && !(pickEntity(n.text) && n.text.split(' ').length > 1)))) {
        const q = question; const cmd = byName[q.cmd]; const a = { ...q.args };
        const opt = q.options?.find(o => String(o.label).toLowerCase() === n.text || String(o.value).toLowerCase() === n.text || String(o.label).toLowerCase().startsWith(n.text));
        const fromE = { classId: e.classId, studentId: e.studentId, amount: e.amount, mode: e.mode, term: e.term, subject: e.subject, component: e.component, scores: e.scores, className: e.className, phone: e.phone }[q.key];
        a[q.key] = opt ? opt.value : fromE ?? (q.key === 'scores' ? e.scores : q.key === 'amount' ? e.amount : raw.trim());
        if (q.key === 'classId' && a.classId === 'ALL') a.classId = 'ALL';
        return runCommand(cmd, a, { said: `${q.said} → ${raw}`, understood: { ...q.understood, answered: raw }, lex, e });
      }
      question = null;
      // refining the last list: "only girls", "with phone numbers", "sorted by name", "top 10"
      if (last?.cmd === 'find' && can('find') && /^(only|just|with|without|and|also|sort(ed)?|order(ed)?|by|top|bottom|show only|but|now|same|alphabetical|filter)\b/.test(n.text) && !/\b(students?|pupils?|staff|teachers?|employees?|payments?|receipts?|expenses?|vouchers?|enquir\w*|classes|messages?)\b/.test(n.text)) return runCommand(byName.find, byName.find.args(e, n.text, raw, lex, { last }), { said: raw, understood: { ...understood, followOn: true }, lex, e });
      ranked = ranked.filter(r => byName[r.name].roles.includes(user.role) || r.score >= 8);
      let top = ranked[0] ? byName[ranked[0].name] : null;
      if (top && !top.roles.includes(user.role)) {
        const alt = ranked.find(r => byName[r.name].roles.includes(user.role) && r.score >= ranked[0].score * 0.5);
        if (alt) top = byName[alt.name];
        else return say({ kind: 'refuse', title: top.title, summary: `${ROLE_LABEL[user.role]}s can't do this here (“${top.title}”). It needs: ${top.roles.filter(r => r !== 'visitor').map(r => ROLE_LABEL[r]).join(', ')}.`, next: allowed.filter(c => c.words?.length).slice(0, 4).map(c => c.words[0]), understood });
      }
      if (!top) {
        // a follow-on ("yesterday", "JSS 1-A", "third term") reuses the last question
        if (last && last.cmd !== 'find' && (e.period || e.classId || e.term) && n.text.split(' ').length <= 4) { const a = { ...last.args, ...(e.period ? { period: e.period } : {}), ...(e.classId ? { classId: e.classId } : {}), ...(e.term ? { term: e.term } : {}) };
          return runCommand(byName[last.cmd], a, { said: raw, understood: { ...understood, followOn: true }, lex, e }); }
        if (can('find') && pickEntity(n.text)) top = byName.find; else if (last?.cmd === 'find' && can('find') && n.text.split(' ').length <= 7) top = byName.find; else if (e.studentId && can('student_profile')) top = byName.student_profile; else if (e.classId && can('broadsheet')) top = byName.broadsheet; else if (e.classId && can('attendance_today')) top = byName.attendance_today;
      }
      if (!top) {
        const words = new Set(n.text.split(/\W+/).filter(w => w.length > 2));
        const sugg = allowed.map(c => ({ c, s: [c.title, c.example ?? '', ...(c.words ?? [])].join(' ').toLowerCase().split(/\W+/).filter(w => words.has(w)).length })).filter(x => x.s).sort((x, y) => y.s - x.s).slice(0, 4);
        const opts = (sugg.length ? sugg.map(x => x.c) : allowed.filter(c => c.words?.length).slice(0, 6)).map(c => ({ label: c.title, value: c.words?.[0] ?? c.example }));
        return say({ kind: 'suggest', title: 'Did you mean…', summary: `I didn't catch “${raw}”. Tap one, or type “help” to see everything you can do.`, options: opts, understood });
      }
      const a = top.args ? top.args(e, n.text, raw, lex, { last }) : {};
      for (const k of Object.keys(a)) if (a[k] === undefined) delete a[k];
      return runCommand(top, a, { said: raw, understood, lex, e });
    },

    /** The person approved the preview. Runs, verifies, records proof. */
    async approve(planId) {
      const p = plans.get(planId); if (!p || p.status !== 'PENDING') return say({ kind: 'error', summary: 'This plan is no longer waiting for approval.' });
      if (p.plan.checks?.errors?.length) return say({ kind: 'error', summary: `Can't approve: ${p.plan.checks.errors[0]}` });
      const cmd = byName[p.cmd]; const X = await ctx({ run_no: p.run_no, said: p.said, approver: user.name });
      try {
        const res = await cmd.execute(p.args, X);
        const verified = []; for (const r of res.records ?? []) { const ok = !!(await store.get(r.col, r.id)) || r.col === 'attendance' || r.col === 'messages'; verified.push({ ...r, ok }); }
        const allOk = verified.every(v => v.ok);
        const entry = { id: p.run_no, run_no: p.run_no, command: p.cmd, said: p.said, by: p.by, role: p.role, approved_by: user.name, at: new Date().toISOString(), status: allOk ? 'DONE' : 'CHECK', records: verified.map(v => `${v.col}/${v.id}`), source: 'AI Command Centre' };
        entry.hash = sha256(JSON.stringify(entry)).slice(0, 16); await store.insert('audit', entry);
        p.status = 'DONE'; if (res.undo) undos.set(p.run_no, { fn: res.undo, cmd: p.cmd, until: Date.now() + 30 * 60 * 1000 });
        return say({ kind: 'done', run_no: p.run_no, command: p.cmd, title: cmd.title, summary: res.summary, verified: allOk, records: verified, proof: { run_no: p.run_no, hash: entry.hash, by: p.by, approved_by: user.name, at: entry.at }, docs: res.docs ?? [], canUndo: !!res.undo, next: res.next ?? [] });
      } catch (err) { p.status = 'FAILED'; return say({ kind: 'error', title: cmd.title, summary: `Not saved: ${err.message}` }); }
    },
    async cancel(planId) { const p = plans.get(planId); if (p) p.status = 'CANCELLED'; return say({ kind: 'note', summary: 'Cancelled — nothing was saved.' }); },
    async undo(runNo) { const u = undos.get(runNo); if (!u || u.until < Date.now()) return say({ kind: 'error', summary: 'This can no longer be undone here.' }); const msg = await u.fn(); undos.delete(runNo); await store.insert('audit', { id: `${runNo}-UNDO`, run_no: `${runNo}-UNDO`, command: `undo ${u.cmd}`, said: 'undo', by: user.name, role: user.role, approved_by: user.name, at: new Date().toISOString(), status: 'UNDONE', records: [], source: 'AI Command Centre' }); return say({ kind: 'note', summary: msg }); },
    fmtDate,
    /** A file a reply offers (reply.files[].make) — Excel workbooks, ZIPs. → { name, bytes, mime } */
    async file(make) { if (!user) await boot(); return makeFile(await ctx(), make); },
  };
  return api;
}
