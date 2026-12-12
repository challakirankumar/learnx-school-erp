// LearnX AI Command Centre · people commands. Shape of a command: see cc-commands.js.
/* eslint-disable no-unused-vars */
import { TN, ALL, STAFF, FIN, ACAD, ADM, SRC, sum, pct, addDays, titleCase, weekdays, askClass, askStudent, askTerm, rcCtx, latestTerm, modeFor, missingList,
  computeTerm, rcChecks, renderCards, renderBroadsheet, cardCodes, PRESETS, SCALES, TERM_MODES, scaleOf, NG_LEVELS, NEXT_CLASS, FORMATS, LEVEL_SUBJECTS, LEVEL_PRESET, subjectIds, docShell, docTable, esc, fmtDate, inWords, currencyWord } from './cc-cmd-shared.js';

export const PEOPLE = [
  // ════════════ ATTENDANCE ════════════
  { name: 'attendance_today', title: 'Attendance and absentees', area: 'Attendance', kind: 'READ', roles: STAFF, words: ['attendance', 'absent', 'absentees', 'register', 'present'],
    example: 'who is absent today in JSS 1-A', match: [[/\b(absent|absentees|attendance|register|who (is|was) (not )?(in|here|present))\b/, 5]], not: /\bmark|\bnotify|\bmessage|\bsms|\binform|will be absent|\btomorrow\b/,
    args: e => ({ classId: e.classId, date: e.period?.from }),
    async run(a, X) {
      const d = a.date ?? X.today; const stu = await X.students(a.classId ? { classId: a.classId } : undefined); const ids = new Map(stu.map(s => [s.id, s]));
      const recs = (await X.store.list('attendance', { date: d })).filter(r => ids.has(r.studentId)); const ab = recs.filter(r => r.status === 'A'); const lv = recs.filter(r => r.status === 'L');
      const byClass = {}; for (const r of recs) { const k = ids.get(r.studentId).arm; byClass[k] ??= { p: 0, n: 0 }; byClass[k].n++; if (r.status === 'P') byClass[k].p++; }
      return { title: `Attendance · ${fmtDate(d)}`, headline: recs.length ? `${pct(recs.length - ab.length - lv.length, recs.length)}% present` : 'Not marked yet',
        summary: recs.length ? `${recs.length - ab.length - lv.length} of ${recs.length} present; ${ab.length} absent${lv.length ? `, ${lv.length} on leave` : ''}.` : `No attendance has been marked for ${fmtDate(d)}. Say “mark all present ${stu[0]?.arm ?? ''}”.`,
        tiles: Object.entries(byClass).map(([k, v]) => ({ label: k, value: `${pct(v.p, v.n)}%`, sub: `${v.n - v.p} absent`, tone: v.p < v.n ? 'warn' : 'good' })),
        table: { columns: ['pupil', 'class', 'status', 'parent', 'phone'], rows: [...ab, ...lv].map(r => { const s = ids.get(r.studentId); return { pupil: s.name, class: s.arm, status: r.status === 'A' ? 'Absent' : 'On leave', parent: s.parent_name, phone: s.parent_phone }; }) },
        next: ab.length ? ['notify absentees', 'attendance this week'] : [] };
    } },

  { name: 'mark_attendance', title: 'Mark attendance', area: 'Attendance', kind: 'WRITE', roles: ACAD, words: ['mark'], example: 'mark all present JSS 1-A, Tobi Adeyemi absent',
    match: [[/\bmark\b.*\b(present|absent|late|leave|attendance)\b/, 9]],
    args: (e, t, raw, lex) => {
      const absentNames = []; for (const s of lex.students) if (new RegExp(`${s.name.toLowerCase()}[^,;.]*\\b(absent|late)\\b|\\b(absent|late)\\b[^,;.]*${s.name.toLowerCase()}`).test(t)) absentNames.push(s.id);
      return { classId: e.classId ?? (e.studentId ? lex.students.find(s => s.id === e.studentId)?.classId : null), all: /\ball\b|\bwhole\b|\beveryone\b|\bclass\b/.test(t) && /present/.test(t), absent: absentNames.length ? absentNames : e.studentId && /absent/.test(t) ? [e.studentId] : [], date: e.period?.from ?? null };
    },
    need: [askClass],
    async plan(a, X) {
      const d = a.date ?? X.today; const stu = await X.students({ classId: a.classId }); const old = new Map((await X.store.list('attendance', { date: d })).map(r => [r.studentId, r.status]));
      const rows = stu.map(s => { const nw = a.absent.includes(s.id) ? 'A' : (a.all ? 'P' : old.get(s.id) ?? 'P'); return { pupil: s.name, now: { P: 'Present', A: 'Absent', L: 'Leave' }[old.get(s.id)] ?? 'Not marked', new: { P: 'Present', A: 'Absent', L: 'Leave' }[nw], change: old.get(s.id) !== nw ? '●' : '', _id: s.id, _s: nw }; });
      a._rows = rows.map(r => [r._id, r._s]);
      const cls = await X.cls(a.classId);
      return { title: `Attendance · ${cls.arm} · ${fmtDate(d)}`, fields: [['Class', cls.arm], ['Date', fmtDate(d)], ['Present', String(rows.filter(r => r._s === 'P').length)], ['Absent', String(rows.filter(r => r._s === 'A').length)]],
        table: { columns: ['pupil', 'now', 'new', 'change'], rows }, checks: { errors: d > X.today ? ['Attendance cannot be marked for a future date (use leave instead).'] : [], warnings: [] }, effects: [`${rows.filter(r => r.change).length} pupils change`] };
    },
    async execute(a, X) {
      const d = a.date ?? X.today; const before = []; let n = 0;
      for (const [id, st] of a._rows) { const key = `${d}|${id}`; const old = await X.store.get('attendance', key); before.push([key, old]);
        if (old) { if (old.status !== st) { await X.store.update('attendance', key, { status: st, by: X.user.name, run_no: X.run_no, source: SRC }); n++; } } else { await X.store.insert('attendance', { id: key, date: d, studentId: id, classId: a.classId, status: st, by: X.user.name, run_no: X.run_no, source: SRC }); n++; } }
      return { summary: `Attendance saved for ${(await X.cls(a.classId)).arm}, ${fmtDate(d)}: ${a._rows.filter(r => r[1] === 'A').length} absent.`, records: [{ col: 'attendance', id: `${d}|${a.classId}`, label: `${n} marks` }],
        undo: async () => { for (const [key, old] of before) { if (old) await X.store.update('attendance', key, old); else await X.store.remove('attendance', key); } return 'Attendance restored.'; }, next: ['notify absentees', 'attendance'] };
    } },

  // ════════════ MESSAGES ════════════
  { name: 'send_message', title: 'Message parents (SMS / WhatsApp)', area: 'Communication', kind: 'WRITE', roles: ['super_admin', 'head', 'accountant', 'teacher'], words: ['remind', 'reminders', 'chase', 'notify', 'announce', 'message', 'sms'],
    example: 'remind defaulters  ·  notify absentees  ·  message JSS 1-A parents: PTA meeting on Friday', match: [[/\b(remind|reminders?|chase|notify|inform|message|sms|text|whatsapp|announce|tell)\b/, 6], [/\b(parents?|defaulters?|absentees?)\b/, 3]],
    args: (e, t) => ({ audience: /defaulter|owing|debtor|fees?|balance|chase|remind(?!.*(meeting|pta|event))/.test(t) ? 'defaulters' : /absent/.test(t) ? 'absentees' : e.studentId ? 'one' : 'class', classId: e.classId, studentId: e.studentId, text: e.text ?? null, channel: /whatsapp/.test(t) ? 'WhatsApp' : 'SMS' }),
    need: [{ key: 'classId', ask: 'Which parents?', when: a => a.audience === 'class', options: async X => [{ label: 'All parents', value: 'ALL' }, ...(await X.classes()).map(c => ({ label: `${c.arm} parents`, value: c.id }))] },
      { key: 'text', ask: 'What should the message say?', when: a => a.audience === 'class' || a.audience === 'one' }],
    async plan(a, X) {
      let to = [];
      if (a.audience === 'defaulters') { for (const s of await X.students(a.classId ? { classId: a.classId } : undefined)) { const b = await X.balanceOf(s.id); if (b > 0) to.push({ s, text: a.text ?? `Dear ${s.parent_name}, ${s.name}'s school fees balance for First Term is ${X.money(b)}. Kindly pay at the bursary or by transfer. Thank you. — ${X.school.short ?? X.school.name}` }); } }
      else if (a.audience === 'absentees') { const ab = new Set((await X.store.list('attendance', { date: X.today, status: 'A' })).map(r => r.studentId)); for (const s of await X.students(a.classId ? { classId: a.classId } : undefined)) if (ab.has(s.id)) to.push({ s, text: a.text ?? `Dear ${s.parent_name}, ${s.name} was absent from school today (${fmtDate(X.today)}). Please let the class teacher know the reason. — ${X.school.short ?? X.school.name}` }); }
      else if (a.audience === 'one') { const s = await X.student(a.studentId); to.push({ s, text: a.text }); }
      else for (const s of await X.students(a.classId && a.classId !== 'ALL' ? { classId: a.classId } : undefined)) to.push({ s, text: a.text });
      a._to = to.map(x => ({ id: x.s.id, name: x.s.parent_name, phone: x.s.parent_phone, text: x.text }));
      const who = { defaulters: 'parents of pupils who owe fees', absentees: 'parents of pupils absent today', one: `${to[0]?.s.parent_name}`, class: a.classId && a.classId !== 'ALL' ? `${(await X.cls(a.classId)).arm} parents` : 'all parents' }[a.audience];
      return { title: `${a.channel} to ${who}`, fields: [['To', `${to.length} ${who}`], ['Channel', a.channel], ['Example', to[0]?.text ?? '—']], table: { columns: ['parent', 'phone', 'message'], rows: a._to.map(x => ({ parent: x.name, phone: x.phone, message: x.text })) },
        checks: { errors: to.length ? [] : ['Nobody to send to.'], warnings: to.some(x => !x.s.parent_phone) ? ['Some parents have no phone number.'] : [] }, effects: [`${to.length} messages queued to send`],
        doc: docShell(X.school, { title: `${a.channel} messages`, subtitle: `${to.length} recipients`, draft: true, body: a._to.map(x => `<div class="msg"><b>${esc(x.name)} · ${esc(x.phone)}</b>${esc(x.text)}</div>`).join('') }) };
    },
    async execute(a, X) {
      const ids = []; for (const m of a._to) { const n = await X.next('message'); const id = `MSG-${n}`; ids.push(id); await X.store.insert('messages', { id, to: m.name, phone: m.phone, studentId: m.id, channel: a.channel, text: m.text, status: X.sendMessages ? 'Sent' : 'Queued', date: X.today, run_no: X.run_no, source: SRC }); }
      return { summary: `${ids.length} ${a.channel} messages ${X.sendMessages ? 'sent' : 'queued for sending'}.`, records: [{ col: 'messages', id: ids[0], label: `${ids.length} messages` }],
        docs: [{ title: 'Messages sent', html: docShell(X.school, { title: `${a.channel} messages`, subtitle: `${ids.length} recipients · ${fmtDate(X.today)}`, proof: X.proof(), body: a._to.map(x => `<div class="msg"><b>${esc(x.name)} · ${esc(x.phone)}</b>${esc(x.text)}</div>`).join('') }) }], next: [] };
    } },

  // ════════════ PUPILS ════════════
  { name: 'student_profile', title: 'A pupil at a glance', area: 'Pupils', kind: 'READ', roles: [...STAFF, 'parent'], words: ['profile', 'child', 'pupil'], example: 'Tobi Adeyemi  ·  how is my child doing',
    match: [[/\b(profile|about|details|how is .* doing|my child|my son|my daughter|my ward)\b/, 6]], args: e => ({ studentId: e.studentId }), need: [askStudent],
    async run(a, X) {
      const s = await X.student(a.studentId); const bal = await X.balanceOf(s.id); const att = await X.store.list('attendance', { studentId: s.id });
      const pres = att.filter(r => r.status !== 'A').length; const cls = await X.cls(s.classId); let res = null;
      if (cls) { const r = await rcCtx(X, cls.id); res = r.res.rows.find(x => x.student.id === s.id); res = res && { term: r.term, ...res, session: cls.session }; }
      const insights = []; if (att.length && pct(pres, att.length) < 90) insights.push(`Attendance ${pct(pres, att.length)}% this term — below 90%.`); if (bal > 0) insights.push(`${X.money(bal)} school fees still due.`);
      if (res?.average != null) insights.push(`${TN[res.term]} ${res.session}: ${res.average.toFixed(2)}% (${res.grade} ${res.remark}), ${res.position ? `position ${res.position} of ${res.in_class}` : ''}.`);
      return { title: s.name, headline: `${s.arm} · ${s.id}`, summary: `${s.name} is in ${s.arm}${cls ? ` (class teacher ${cls.teacher})` : ''}. Parent: ${s.parent_name}, ${s.parent_phone}.`,
        tiles: [{ label: 'Attendance (term)', value: att.length ? `${pct(pres, att.length)}%` : '—', tone: att.length && pct(pres, att.length) < 90 ? 'warn' : 'good' }, ...(X.can('fee_statement') ? [{ label: 'Fees due', value: X.money(bal), tone: bal > 0 ? 'warn' : 'good' }] : []), ...(res?.average != null ? [{ label: `Last result (${TN[res.term]})`, value: `${res.average.toFixed(2)}% ${res.grade}` }] : [])],
        insights, next: [`result ${s.name}`, ...(X.can('fee_statement') ? [`statement ${s.name}`] : [])] };
    } },

  { name: 'admission_enquiry', title: 'Admission enquiry', area: 'Admissions', kind: 'WRITE', roles: ['super_admin', 'head', 'visitor', 'parent'], words: ['admission', 'enquiry', 'apply', 'enrol', 'enroll'],
    example: 'admission for my daughter Ada Obi in Primary 2, phone 08031234567', match: [[/\b(admission|admit|enquiry|inquiry|apply|enrol|enroll|register my)\b/, 7]], not: /\bmark\b/,
    args: (e, t, raw) => { const n = raw.match(/\b(?:son|daughter|child|ward|for)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){1,2})/); return { child_name: n?.[1] ?? null, class_wanted: e.className ?? null, phone: e.phone ?? null, parent_name: null }; },
    need: [{ key: 'child_name', ask: "What is the child's full name?" }, { key: 'class_wanted', ask: 'Which class?', options: async () => NG_LEVELS.flatMap(l => l.classes).map(c => ({ label: c, value: c })) }, { key: 'phone', ask: 'A phone number to call you back on?' }],
    async plan(a, X) {
      const meta = [['Child', a.child_name], ['Class wanted', a.class_wanted], ['Contact phone', a.phone], ['Enquiry by', X.user.role === 'visitor' ? 'Website visitor' : X.user.name], ['Date', fmtDate(X.today)]];
      return { title: `Admission enquiry · ${a.child_name}`, fields: meta, checks: { errors: [], warnings: [] }, effects: ['Saves the enquiry; the admissions office will call back', 'You get an enquiry number'],
        doc: docShell(X.school, { title: 'Admission Enquiry', subtitle: 'Number given on submission', meta, draft: true, body: '<p>Thank you for your interest. Our admissions office will call you within two working days to arrange a visit and an entrance assessment.</p>' }) };
    },
    async execute(a, X) {
      const n = await X.next('enquiry'); const no = `BH/ENQ/2026/${String(n).padStart(4, '0')}`;
      await X.store.insert('enquiries', { id: no, enquiry_no: no, child_name: a.child_name, class_wanted: a.class_wanted, parent_name: X.user.role === 'visitor' ? '' : X.user.name, phone: a.phone, date: X.today, status: 'New', run_no: X.run_no, source: SRC });
      const meta = [['Enquiry no.', no], ['Child', a.child_name], ['Class wanted', a.class_wanted], ['Contact phone', a.phone], ['Date', fmtDate(X.today)]];
      return { summary: `Enquiry ${no} saved for ${a.child_name} (${a.class_wanted}). The admissions office will call ${a.phone}.`, records: [{ col: 'enquiries', id: no, label: no }],
        docs: [{ title: `Enquiry ${no}`, html: docShell(X.school, { title: 'Admission Enquiry', subtitle: no, meta, proof: X.proof(), body: '<p>Thank you. Our admissions office will call you within two working days.</p>' }) }], next: [] };
    } },

  { name: 'request_leave', title: 'Tell the school your child will be absent', area: 'Pupils', kind: 'WRITE', roles: ['parent', 'super_admin', 'head'], words: ['leave'],
    example: 'Tobi will be absent tomorrow due to fever', match: [[/\b(will be|would be|is going to be) (absent|away|off)|\bleave (for|on|tomorrow)|\bsick leave|\bcannot come\b/, 9]],
    args: (e, t) => ({ studentId: e.studentId, date: e.dates?.[0]?.iso ?? (/tomorrow/.test(t) ? null : e.period?.from), tomorrow: /tomorrow/.test(t), reason: t.match(/\b(?:due to|because of|because|for|with)\s+(.+)$/)?.[1]?.replace(/[.]+$/, '') ?? null }),
    need: [askStudent, { key: 'reason', ask: 'What is the reason?', options: async () => ['illness', 'a family event', 'a medical appointment', 'travel'].map(v => ({ label: v, value: v })) }],
    async plan(a, X) {
      const s = await X.student(a.studentId); const d = a.date ?? addDays(X.today, a.tomorrow ? 1 : 0); a._date = d; const cls = await X.cls(s.classId);
      const letter = `Dear ${cls?.teacher ?? 'Class Teacher'},\n\nPlease excuse ${s.name} (${s.arm}) from school on ${fmtDate(d)} due to ${a.reason}.\n\nYours faithfully,\n${X.user.name}`;
      return { title: `Leave note · ${s.name}`, fields: [['Pupil', s.name], ['Date', fmtDate(d)], ['Reason', a.reason], ['To', cls?.teacher ?? 'Class teacher']], checks: { errors: [], warnings: [] }, effects: ['The class teacher receives the note', `${fmtDate(d)} is marked “on leave” in the register`],
        doc: docShell(X.school, { title: 'Leave Note', draft: true, body: `<pre style="font:inherit;white-space:pre-wrap">${esc(letter)}</pre>` }), _letter: letter };
    },
    async execute(a, X) {
      const s = await X.student(a.studentId); const cls = await X.cls(s.classId); const key = `${a._date}|${s.id}`; const old = await X.store.get('attendance', key);
      if (old) await X.store.update('attendance', key, { status: 'L', run_no: X.run_no, source: SRC }); else await X.store.insert('attendance', { id: key, date: a._date, studentId: s.id, classId: s.classId, status: 'L', by: X.user.name, run_no: X.run_no, source: SRC });
      const n = await X.next('message'); await X.store.insert('messages', { id: `MSG-${n}`, to: cls?.teacher, channel: 'In-app', text: `Leave note: ${s.name} absent on ${fmtDate(a._date)} due to ${a.reason} (from ${X.user.name}).`, status: 'Delivered', date: X.today, run_no: X.run_no, source: SRC });
      return { summary: `Leave note sent to ${cls?.teacher}; ${s.name} is marked on leave for ${fmtDate(a._date)}.`, records: [{ col: 'attendance', id: key, label: 'Leave' }, { col: 'messages', id: `MSG-${n}`, label: 'Note to teacher' }], next: [] };
    } },

];
