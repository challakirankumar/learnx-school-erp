// LearnX AI Command Centre · general commands. Shape of a command: see cc-commands.js.
/* eslint-disable no-unused-vars */
import { TN, ALL, STAFF, FIN, ACAD, ADM, SRC, sum, pct, addDays, titleCase, weekdays, askClass, askStudent, askTerm, rcCtx, latestTerm, modeFor, missingList,
  computeTerm, rcChecks, renderCards, renderBroadsheet, cardCodes, PRESETS, SCALES, TERM_MODES, scaleOf, NG_LEVELS, NEXT_CLASS, FORMATS, LEVEL_SUBJECTS, LEVEL_PRESET, subjectIds, docShell, docTable, esc, fmtDate, inWords, currencyWord } from './cc-cmd-shared.js';

export const GENERAL = [
  // ════════════ EVERYONE ════════════
  { name: 'help', title: 'What I can do', area: 'General', kind: 'READ', roles: ALL, words: ['help', 'menu', 'commands', 'options', 'start', 'hi', 'hello', 'hey'],
    match: [[/what can (you|i) do|how do i|help me|show (me )?(the )?commands/, 6]],
    async run(a, X) {
      const list = X.commands();
      const byArea = {}; for (const c of list) (byArea[c.area] ??= []).push(c);
      return { title: 'What you can ask', headline: `${list.length} things you can do`, summary: `Type or say any of these — one word is enough for most. Anything that saves or sends shows a preview first and waits for your approval.`,
        table: { columns: ['area', 'say', 'does'], rows: list.map(c => ({ area: c.area, say: [c.words?.[0], c.example].filter(Boolean).join('  ·  '), does: c.title })) },
        next: list.filter(c => c.words?.length).slice(0, 6).map(c => c.words[0]) };
    } },

  // ════════════ OVERVIEW ════════════
  { name: 'dashboard', title: 'Today at a glance', area: 'Overview', kind: 'READ', roles: STAFF, words: ['summary', 'today', 'brief', 'dashboard', 'overview', 'home', 'status'],
    example: 'how is the school today', match: [[/how is (the )?school|today'?s summary|daily brief|good morning|what'?s happening/, 8]],
    async run(a, X) {
      const tiles = []; const insights = []; const next = [];
      const stu = await X.students(); const ids = new Set(stu.map(s => s.id));
      if (X.can('fees_collected')) {
        const pays = await X.store.list('payments'); const today = pays.filter(p => p.date === X.today);
        const month = pays.filter(p => p.date.slice(0, 7) === X.today.slice(0, 7));
        const owing = []; for (const s of stu) { const b = await X.balanceOf(s.id); if (b > 0) owing.push(b); }
        tiles.push({ label: 'Collected today', value: X.money(sum(today, p => p.amount)), sub: `${today.length} receipts` }, { label: 'This month', value: X.money(sum(month, p => p.amount)) },
          { label: 'Outstanding fees', value: X.money(sum(owing)), sub: `${owing.length} pupils owe`, tone: owing.length ? 'warn' : 'good' });
        if (owing.length) { insights.push(`${owing.length} pupils still owe ${X.money(sum(owing))}. Say “remind” to send each parent their balance.`); next.push('remind'); }
      }
      const att = (await X.store.list('attendance', { date: X.today })).filter(r => ids.has(r.studentId));
      if (att.length) { const ab = att.filter(r => r.status === 'A'); tiles.push({ label: 'Attendance today', value: `${pct(att.length - ab.length, att.length)}%`, sub: `${ab.length} absent`, tone: ab.length ? 'warn' : 'good' });
        if (ab.length) { insights.push(`${ab.length} pupils are absent today. Say “absent” for the list, or “notify absentees” to message their parents.`); next.push('absent'); } }
      else tiles.push({ label: 'Attendance today', value: 'Not marked', tone: 'warn' });
      if (X.can('broadsheet')) for (const c of await X.classes()) {
        const { cfg, term, T } = await rcCtx(X, c.id); const r = await rcCtx(X, c.id, term); const chk = rcChecks(c, cfg, c.session, term, T?.[term], r.res);
        if (!chk.ok) { insights.push(`${c.arm} ${TN[term]}: ${missingList(chk)[0]}. Say “enter scores ${c.arm}” to complete it.`); next.push(`broadsheet ${c.arm}`); }
      }
      if (X.can('expenses_summary')) { const ex = (await X.store.list('expenses')).filter(e => e.date.slice(0, 7) === X.today.slice(0, 7)); tiles.push({ label: 'Spent this month', value: X.money(sum(ex, e => e.amount)) }); }
      const pend = X.pendingCount(); if (pend) { tiles.push({ label: 'Waiting for approval', value: String(pend), tone: 'warn' }); }
      return { title: `Today · ${fmtDate(X.today)}`, headline: X.school.name, summary: insights.length ? `${insights.length} thing${insights.length === 1 ? '' : 's'} need attention today.` : 'Nothing needs attention right now.', tiles, insights, next: [...new Set([...next, 'collection', 'defaulters'])].slice(0, 5) };
    } },

  // ════════════ ONE-COMMAND WORKFLOWS ════════════
  { name: 'close_term', title: 'Close the term for a class: check → generate cards → broadsheet → publish → tell parents', area: 'Workflows', kind: 'FLOW', roles: ADM, words: ['closeterm', 'endterm'],
    example: 'close term KG 1', match: [[/\bclose (the )?term\b|\bend of term\b|\bend (the )?term\b|\bfinish (the )?term\b|\bterm end\b/, 10]], args: e => ({ classId: e.classId, term: e.term, kind: e.kind }), need: [askClass],
    async plan(a, X) {
      const cls = await X.cls(a.classId); const cfg = await X.cfg(cls.id); a.term ??= latestTerm(cls); a.kind ??= a.term === 3 ? 'cumulative' : undefined; const mode = modeFor(cfg, a.term, a.kind); a._mode = mode;
      const { res, termInfo } = await rcCtx(X, cls.id, a.term, mode); const chk = rcChecks(cls, cfg, cls.session, a.term, termInfo, res); const miss = missingList(chk);
      const steps = [['1', 'Check every score, rating and remark', miss.length ? `${miss.length} problem${miss.length === 1 ? '' : 's'}` : 'All complete'], ['2', `Generate ${res.rows.length} ${TN[a.term]} report cards (${TERM_MODES[mode].toLowerCase()})`, 'with verification codes'], ['3', 'Class broadsheet', `class average ${res.summary.class_average ?? '—'}%`], ['4', 'Publish to the parent portal', `${cls.students.length} parents`], ['5', 'SMS every parent that the card is ready', `${cls.students.length} messages`]];
      return { title: `Close ${TN[a.term]} · ${cls.arm}`, fields: [['Class', cls.arm], ['Term', `${TN[a.term]} ${cls.session}`], ['Report type', TERM_MODES[mode]]], table: { columns: ['step', 'what', 'result'], rows: steps.map(([step, what, result]) => ({ step, what, result })) },
        checks: { errors: miss, warnings: chk.items.filter(i => i.severity === 'warn').map(i => i.text) }, effects: ['One approval runs all five steps; each is verified'], doc: renderCards(res, [...res.rows].sort((x, y) => (x.position ?? 99) - (y.position ?? 99)).slice(0, 1), cfg, X.school, termInfo, { draft: true }) };
    },
    async execute(a, X) {
      const gen = await X.command('generate_report_cards').execute({ classId: a.classId, term: a.term, _mode: a._mode }, X);
      const pub = await X.command('publish_report_cards').execute({ classId: a.classId, term: a.term }, X);
      return { summary: `Term closed for ${(await X.cls(a.classId)).arm}: ${gen.summary.split(' Print them')[0]} ${pub.summary}`, records: [...gen.records, ...pub.records], docs: gen.docs, undo: async () => { await pub.undo(); await gen.undo(); return 'Term re-opened: cards withdrawn and unpublished.'; }, next: [] };
    } },

  { name: 'daily_close', title: 'Close the day: day book, attendance, absentee messages', area: 'Workflows', kind: 'FLOW', roles: ['super_admin', 'head', 'accountant'], words: ['closeday', 'dayend', 'daybook'],
    example: 'close the day', match: [[/\bclose (the )?day\b|\bend of (the )?day\b|\bday ?book\b|\bday end\b/, 10]], args: () => ({}),
    async plan(a, X) {
      const stu = new Map((await X.store.list('students')).map(s => [s.id, s])); const pays = await X.store.list('payments', { date: X.today }); const ex = await X.store.list('expenses', { date: X.today });
      const ab = (await X.store.list('attendance', { date: X.today, status: 'A' })).filter(r => stu.has(r.studentId)); a._ab = ab.map(r => r.studentId);
      const inn = sum(pays, p => p.amount), out = sum(ex, e => e.amount);
      const body = `<h3>Money received</h3>${docTable([['r', 'Receipt'], ['p', 'Pupil'], ['m', 'Mode'], ['a', 'Amount', 'n']], pays.map(p => ({ r: p.receipt_no, p: stu.get(p.studentId)?.name, m: p.mode, a: X.money(p.amount) })), { r: 'Total in', a: X.money(inn) })}
        <h3>Money paid out</h3>${docTable([['v', 'Voucher'], ['h', 'For'], ['m', 'Mode'], ['a', 'Amount', 'n']], ex.map(e => ({ v: e.voucher_no, h: e.head, m: e.mode, a: X.money(e.amount) })), { v: 'Total out', a: X.money(out) })}
        <div class="words"><b>Net for the day: ${esc(X.money(inn - out))}</b></div><h3>Absent today (${ab.length})</h3>${docTable([['p', 'Pupil'], ['c', 'Class'], ['ph', 'Parent phone']], ab.map(r => ({ p: stu.get(r.studentId).name, c: stu.get(r.studentId).arm, ph: stu.get(r.studentId).parent_phone })))}`;
      a._body = body;
      return { title: `Close the day · ${fmtDate(X.today)}`, fields: [['Received', `${X.money(inn)} (${pays.length} receipts)`], ['Paid out', `${X.money(out)} (${ex.length} vouchers)`], ['Net', X.money(inn - out)], ['Absent', `${ab.length} pupils`]],
        table: { columns: ['step', 'what'], rows: [{ step: '1', what: 'File the day book (receipts, vouchers, net)' }, { step: '2', what: `SMS ${ab.length} parents of absent pupils` }] }, checks: { errors: [], warnings: pays.length ? [] : ['No receipts today.'] }, effects: ['Day book filed in Documents', `${ab.length} absentee messages`],
        doc: docShell(X.school, { title: 'Day Book', subtitle: fmtDate(X.today), draft: true, body }) };
    },
    async execute(a, X) {
      const n = await X.next('doc'); const docId = `BH/DB/${X.today}`; const html = docShell(X.school, { title: 'Day Book', subtitle: fmtDate(X.today), proof: X.proof(), body: a._body });
      const old = await X.store.get('documents', docId); if (old) await X.store.update('documents', docId, { html, run_no: X.run_no }); else await X.store.insert('documents', { id: docId, doc_no: docId, kind: 'day_book', title: `Day book ${fmtDate(X.today)}`, html, run_no: X.run_no, date: X.today, n });
      let msgs = { records: [] }; if (a._ab.length) { const m = X.command('send_message'); const ma = m.args({}, 'notify absentees'); await m.plan(ma, X); msgs = await m.execute(ma, X); }
      return { summary: `Day closed: day book ${docId} filed${a._ab.length ? `; ${a._ab.length} absentee messages` : ''}.`, records: [{ col: 'documents', id: docId, label: 'Day book' }, ...msgs.records], docs: [{ title: 'Day book', html }], next: [] };
    } },

  { name: 'audit_log', title: 'What the Command Centre has done (proof)', area: 'General', kind: 'READ', roles: ['super_admin', 'head', 'accountant'], words: ['history', 'log', 'audit', 'proof'], example: 'history',
    match: [[/\b(history|audit|log|proof|what (have you|did you) do)\b/, 7]],
    async run(a, X) { const r = (await X.store.list('audit')).sort((x, y) => y.at.localeCompare(x.at)).slice(0, 30);
      return { title: 'Command Centre history', headline: `${r.length} recent actions`, summary: 'Every action: who asked, what was said, who approved, what was saved, and a tamper-evident hash.', table: { columns: ['run', 'command', 'said', 'by', 'approved_by', 'status', 'at'], rows: r.map(x => ({ run: x.run_no, command: x.command, said: x.said, by: x.by, approved_by: x.approved_by ?? '—', status: x.status, at: x.at.replace('T', ' ').slice(0, 16) })) } }; } },
];
