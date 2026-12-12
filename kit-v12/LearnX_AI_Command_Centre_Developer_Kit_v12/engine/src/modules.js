// Stand-ins for the EXISTING LearnX module services (Finance, Communication, Transport).
// In production these are the real module APIs, called by adapters with the user's own token.
import { CCError } from './core.js';
import * as F from './fixtures.js';
import { buildNgClasses, NG_SCHOOL, NG_LEVELS, NG_TERMS, NEXT_CLASS } from './ng-fixtures.js';
import { PRESETS, computeTerm, checks as rcChecks, cardCodes } from './reportcards.js';
import { createOps } from './ops-service.js';

export function createModules() {
  const db = {
    receipts: structuredClone(F.RECEIPTS), expenses: structuredClone(F.EXPENSES), students: structuredClone(F.STUDENTS),
    accounts: structuredClone(F.ACCOUNTS), ledger: [], outbox: [], documents: [], attendance: [], automations: [], enquiries: [], writes: 0, failNextWrite: false,
    rc: (() => { const classes = buildNgClasses(); for (const c of classes) c.next = NEXT_CLASS[c.name]; return { classes, configs: Object.fromEntries(classes.map(c => [c.id, structuredClone(PRESETS[c.preset])])), batches: [], history: [], school: structuredClone(NG_SCHOOL), terms: structuredClone(NG_TERMS) }; })(),
  };
  const inCampus = (c, ids) => ids.includes(c);

  const finance = {
    feeCollection({ from, to, campusIds }) {
      const rows = db.receipts.filter(r => r.date >= from && r.date <= to && inCampus(r.campus, campusIds));
      const by = (k) => rows.reduce((m, r) => (m[r[k]] = (m[r[k]] ?? 0) + r.amount_paise, m), {});
      return { total_paise: rows.reduce((s, r) => s + r.amount_paise, 0), receipts: rows.reduce((s, r) => s + r.count, 0), by_campus: by('campus'), by_mode: by('mode'), rows };
    },
    feeBalance({ gradeId, section, minDue = 0, campusIds }) {
      const list = db.students.filter(s => s.grade === gradeId && inCampus(s.campus, campusIds) && (!section || s.section === section) && s.due_paise > minDue);
      return { count: list.length, total_paise: list.reduce((s, x) => s + x.due_paise, 0), students: list };
    },
    findExpense(ref, campusIds) {
      const exact = /^V\/\d{4}-\d{2}\/\d{6}$/i.test(String(ref).trim());
      const suffix = String(ref).replace(/\D/g, '').padStart(6, '0');
      const hit = db.expenses.find(e => (exact ? e.voucher_no === String(ref).trim().toUpperCase() : e.voucher_no.endsWith(suffix)) && inCampus(e.campus, campusIds));
      const near = db.expenses.filter(e => e !== hit && inCampus(e.campus, campusIds)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 6).map(e => ({ value: e.voucher_no, label: `${e.voucher_no} · ${e.party} · ₹${(e.amount_paise / 100).toLocaleString('en-IN')} · ${e.date} · ${F.CAMPUSES.find(c => c.id === e.campus).name}` }));
      return { hit, near };
    },
    validateExpense(a) {
      const errs = [];
      const acc = db.accounts.find(x => x.id === a.account_id);
      if (!acc || !acc.active) errs.push('Account is inactive or missing');
      if (a.date > F.TODAY) errs.push('Expenses cannot be dated in the future');
      if (acc && acc.campus !== a.campus_id && !acc.id.startsWith('acc-cash')) errs.push(`${acc.name} does not belong to this campus`);
      const dup = db.expenses.find(e => e.party === a.party_name && e.amount_paise === a.amount_paise && e.date >= '2026-11-10');
      return { ok: errs.length === 0, errors: errs, duplicate: dup ? dup.voucher_no : null,
        effects: acc ? [`${acc.name} −₹${(a.amount_paise / 100).toLocaleString('en-IN')}`, `${a.head_name} +₹${(a.amount_paise / 100).toLocaleString('en-IN')}`] : [],
        balance_after_paise: acc ? acc.balance_paise - a.amount_paise : null };
    },
    createExpense(a) {
      if (db.failNextWrite) { db.failNextWrite = false; throw new CCError('CC-MODULE-ERROR', "Finance didn't respond."); }
      const n = 59 + db.expenses.filter(e => e.id.startsWith('exp-new')).length;
      const rec = { id: `exp-new-${n}`, voucher_no: `V/2026-27/0000${n}`, campus: a.campus_id, party: a.party_name, head: a.head_name, amount_paise: a.amount_paise, date: a.date, account: a.account_name, revision: 1 };
      db.expenses.push(rec); db.writes++;
      db.ledger.push({ ref: rec.id, dr: a.head_name, cr: a.account_name, amount_paise: a.amount_paise });
      db.accounts.find(x => x.id === a.account_id).balance_paise -= a.amount_paise;
      return rec;
    },
    reviseExpense({ expense_id, amount_paise, reason }) {
      if (db.failNextWrite) { db.failNextWrite = false; throw new CCError('CC-MODULE-ERROR', "Finance didn't respond."); }
      const e = db.expenses.find(x => x.id === expense_id);
      if (!e) throw new CCError('CC-RECORD-NOT-FOUND', 'Expense no longer exists');
      db.ledger.push({ ref: e.id, reverse: e.amount_paise }, { ref: e.id, dr: e.head, cr: e.account, amount_paise });
      Object.assign(e, { amount_paise, revision: e.revision + 1, last_reason: reason }); db.writes++;
      return e;
    },
    expensesTotal({ from, to, campusIds }) {
      const rows = db.expenses.filter(e => e.date >= from && e.date <= to && inCampus(e.campus, campusIds) && !e.cancelled);
      const by = k => rows.reduce((m, r) => (m[r[k]] = (m[r[k]] ?? 0) + r.amount_paise, m), {});
      return { total_paise: rows.reduce((s, r) => s + r.amount_paise, 0), count: rows.length, by_campus: by('campus'), by_head: by('head'), rows };
    },
    outstanding({ campusIds }) {
      const list = db.students.filter(s => inCampus(s.campus, campusIds) && s.due_paise > 0);
      const by = list.reduce((m, r) => (m[r.campus] = (m[r.campus] ?? 0) + r.due_paise, m), {});
      return { total_paise: list.reduce((s, x) => s + x.due_paise, 0), students: list.length, by_campus: by };
    },
    reverseExpense(id) {
      const e = db.expenses.find(x => x.id === id);
      if (!e) throw new CCError('CC-RECORD-NOT-FOUND', 'Expense no longer exists');
      e.cancelled = true; db.ledger.push({ ref: e.id, reverse: e.amount_paise }); db.writes++;
      const acc = db.accounts.find(a => a.name === e.account); if (acc) acc.balance_paise += e.amount_paise;
      return e;
    },
    ledgerBalanced(ref) { return db.ledger.some(l => l.ref === ref); },
  };

  const comms = {
    audience(studentIds, channel) {
      const list = db.students.filter(s => studentIds.includes(s.id));
      const ok = list.filter(s => channel !== 'WHATSAPP' || s.guardian.whatsapp_consent);
      return { selected: list.length, recipients: ok.length, excluded: list.filter(s => !ok.includes(s)).map(s => ({ id: s.id, reason: 'no WhatsApp consent' })), sample: ok[0] };
    },
    queue(studentIds, channel) {
      const a = comms.audience(studentIds, channel);
      db.outbox.push({ channel, count: a.recipients }); db.writes++;
      return { queued: a.recipients, excluded: a.excluded.length };
    },
  };

  const documents = {
    nextNo: () => `BNR/CIR/2026-27/${String(46 + db.documents.length).padStart(3, '0')}`,
    families(gradeIds, campusIds) { return gradeIds.reduce((s, g) => s + campusIds.reduce((t, c) => t + (F.ENROLMENT[g]?.[c === 'main' ? 0 : 1] ?? 0), 0), 0); },
    publish(doc) {
      if (db.failNextWrite) { db.failNextWrite = false; throw new CCError('CC-MODULE-ERROR', "Documents didn't respond."); }
      const rec = { ...doc, id: `doc-${46 + db.documents.length}`, doc_no: documents.nextNo() }; db.documents.push(rec); db.writes++;
      if (doc.recipients) db.outbox.push({ channel: 'APP+WHATSAPP', count: doc.recipients, doc: rec.doc_no });
      return rec;
    },
  };

  const attendance = {
    roster: () => F.ROSTER_9A,
    alreadyMarked: (section, date) => db.attendance.some(a => a.section === section && a.date === date),
    mark({ section, date, absent }) {
      const rec = { id: `att-${section}-${date}`, section, date, absent, present: F.ROSTER_9A.length - absent.length };
      db.attendance.push(rec); db.writes++; return rec;
    },
  };

  const automations = {
    save(rule) { const rec = { ...rule, id: `auto-${db.automations.length + 1}`, enabled: true }; db.automations.push(rec); db.writes++; return rec; },
    list: () => db.automations,
  };

  const admissions = {
    info: () => F.ADMISSIONS,
    enquiries: () => db.enquiries,
    createEnquiry(e) {
      if (db.failNextWrite) { db.failNextWrite = false; throw new CCError('CC-MODULE-ERROR', "Admissions didn't respond."); }
      const rec = { ...e, id: `enq-${43 + db.enquiries.length}`, enquiry_no: `ENQ-2027-${String(43 + db.enquiries.length).padStart(4, '0')}`, stage: 'NEW', source: 'Command Centre (Visitor)' };
      db.enquiries.push(rec); db.writes++; return rec;
    },
  };

  // Results (Report Card Studio) service — stands in for the LearnX Results / Exams module.
  const norm = x => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const results = {
    get school() { return db.rc.school; }, levels: NG_LEVELS, get terms() { return (db.rc.terms ??= structuredClone(NG_TERMS)); }, presets: PRESETS,
    classes: campusIds => campusIds.includes('ngb') ? db.rc.classes : [],
    cls: id => db.rc.classes.find(c => c.id === id),
    config: id => db.rc.configs[id],
    currentTerm(cls) { return [3, 2, 1].find(t => Object.keys(cls.scores[cls.session]?.[t] ?? {}).length) ?? 1; },
    findClass(ref, campusIds) {
      const list = results.classes(campusIds); const q = norm(ref);
      const hit = list.find(c => norm(c.arm) === q || norm(c.id) === q) ?? list.find(c => norm(c.name) === q) ?? list.find(c => norm(c.arm).startsWith(q) || q.startsWith(norm(c.name)));
      if (!hit) throw new CCError('CC-RECORD-NOT-FOUND', `I couldn't find class "${ref}".`, { field: 'class_ref', suggestions: list.map(c => ({ value: c.arm, label: `${c.arm} (${c.level})` })) });
      return hit;
    },
    findSubject(cls, ref) {
      const q = norm(ref).replace(/^maths?$/, 'mathematics');
      const hit = cls.subjects.find(s => norm(s.name) === q || s.id === q) ?? cls.subjects.find(s => norm(s.name).startsWith(q) || norm(s.name).includes(q));
      if (!hit) throw new CCError('CC-RECORD-NOT-FOUND', `${cls.arm} has no subject "${ref}".`, { field: 'subject_ref', suggestions: cls.subjects.map(s => ({ value: s.name, label: s.name })) });
      return hit;
    },
    findStudent(cls, ref) {
      const q = norm(ref); const list = cls ? cls.students : db.rc.classes.flatMap(c => c.students);
      const hit = list.find(s => norm(s.id) === q || norm(s.name) === q) ?? list.find(s => norm(s.name).includes(q) || q.includes(norm(s.name.split(' ')[0])) && q.includes(norm(s.name.split(' ').at(-1))));
      return hit ?? null;
    },
    classOfStudent: sid => db.rc.classes.find(c => c.students.some(s => s.id === sid)),
    compute: (cls, session, term, mode) => computeTerm(cls, db.rc.configs[cls.id], session, term, { mode }),
    check: (cls, session, term, res) => rcChecks(cls, db.rc.configs[cls.id], session, term, results.terms[session]?.[term], res),
    saveScores(cls, session, term, subjectId, entries) {
      if (db.failNextWrite) { db.failNextWrite = false; throw new CCError('CC-MODULE-ERROR', "Results didn't respond."); }
      const T = (cls.scores[session] ??= {}); const S = (T[term] ??= {});
      for (const e of entries) { const row = ((S[e.student_id] ??= {})[subjectId] ??= {}); Object.assign(row, e.values); }
      db.writes++; db.rc.history.push({ at: Date.now(), cls: cls.id, term, subjectId, n: entries.length });
      return { saved: entries.length };
    },
    setConfig(cls, cfg) { const before = db.rc.configs[cls.id]; db.rc.configs[cls.id] = cfg; db.writes++; return { before }; },
    createBatch(b) { const rec = { ...b, snapshot: structuredClone(b.snapshot), id: `rcb-${db.rc.batches.length + 1}`, batch_no: `RC/${b.session.slice(0, 4)}-${b.session.slice(7)}/T${b.term}/${b.class_id.toUpperCase().replace(/-/g, '')}/${String(db.rc.batches.filter(x => x.class_id === b.class_id && x.session === b.session && x.term === b.term).length + 1).padStart(3, '0')}`, status: 'GENERATED' }; db.rc.batches.push(rec); db.writes++; return rec; },
    setRemarks(cls, session, term, entries) { const T = ((cls.remarks[session] ??= {})[term] ??= {}); for (const e of entries) T[e.student_id] = { ...(T[e.student_id] ?? {}), ...e.values }; db.writes++; },
    setDomains(cls, session, term, entries) { const T = ((cls.domains[session] ??= {})[term] ??= {}); for (const e of entries) { const cur = T[e.student_id] ?? { affective: {}, psychomotor: {} }; T[e.student_id] = { affective: { ...cur.affective, ...(e.affective ?? {}) }, psychomotor: { ...cur.psychomotor, ...(e.psychomotor ?? {}) } }; } db.writes++; },
    setBranding(patch) { const before = structuredClone(db.rc.school); Object.assign(db.rc.school, patch); db.writes++; return before; },
    setPhoto(st, photo) { const before = st.photo ?? null; st.photo = photo; db.writes++; return before; },
    /** Public check of a printed card: only cards from PUBLISHED batches verify. */
    verify(code) {
      const c = String(code ?? '').toUpperCase().replace(/[^0-9A-F]/g, '').match(/.{1,4}/g)?.join('-') ?? '';
      for (const b of db.rc.batches) for (const [sid, v] of Object.entries(b.codes ?? {})) if (v === c) {
        const r = b.snapshot.rows.find(x => x.student.id === sid); const cls = results.cls(b.class_id);
        return { code: c, status: b.status, batch: b, row: r, cls };
      }
      return { code: c, status: 'UNKNOWN' };
    },
    cardsForStudent: sid => db.rc.batches.filter(b => b.status === 'PUBLISHED' && b.cards.includes(sid)),
    latestBatch: (clsId, session, term) => [...db.rc.batches].reverse().find(b => b.class_id === clsId && b.session === session && b.term === term),
    publish(batch) { batch.status = 'PUBLISHED'; batch.published_at = Date.now(); db.writes++; db.outbox.push({ channel: 'PORTAL+SMS', count: batch.cards.length, doc: batch.batch_no }); return batch; },
  };

  // Transport route API is NOT built yet → its connector contract test fails → command hidden (Edition 4, F1/H2).
  const transport = { routeVehicles() { throw new CCError('CC-NOT-CONNECTED', 'Transport route API not available'); } };

  // Demo history: KG 1-Gold's First and Second Term cards were generated and published earlier in the session,
  // so parents can open them and anyone can verify their codes. (Third Term is generated in the demo.)
  for (const t of [1, 2]) {
    const c = db.rc.classes[0]; const cfg = db.rc.configs[c.id]; const res = results.compute(c, c.session, t);
    results.publish(results.createBatch({ class_id: c.id, session: c.session, term: t, mode: cfg.term_modes[t], snapshot: res, config: structuredClone(cfg), school: structuredClone(db.rc.school), codes: cardCodes(res, c.id, c.session, t), cards: res.rows.map(r => r.student.id), by: NG_SCHOOL.head, seeded: true }));
  }
  db.writes = 0; db.outbox.length = 0;

  const ops = createOps(db); db.writes = 0;
  return { db, finance, comms, transport, documents, attendance, automations, admissions, results, ops };
}
