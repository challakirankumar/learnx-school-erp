// Edition 9: stand-ins for the EXISTING LearnX operational modules (Attendance, Admissions, Exams, HR & leave, Timetable,
// Transport, Library, Fees, Student records, Certificates). In production each method is the module's own API, called
// by the adapters with the user's token. Every write bumps db.writes so the engine can prove "nothing was written".
import { CCError } from './core.js';
import * as O from './ops-fixtures.js';

const norm = x => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function createOps(db) {
  db.ops = {
    register: structuredClone(O.REGISTER), absences: O.todaysAbsences(), staff: structuredClone(O.STAFF), leave: structuredClone(O.LEAVE_REQUESTS),
    timetable: O.buildTimetable(), enquiries: structuredClone(O.ENQUIRIES), admissions: structuredClone(O.NEW_ADMISSIONS), applications: [],
    marks: O.buildMarks(), exams: structuredClone(O.EXAMS), loans: O.buildLoans(), books: structuredClone(O.BOOKS), receipts: structuredClone(O.RECEIPTS_LIST),
    links: [], concessions: [], certificates: [], seating: [], hall_tickets: [], substitutions: [], messages: [], transfers: [], seq: { adm: 2400, cert: 17, link: 51, app: 9, conc: 4 },
  };
  const D = db.ops; const write = () => { if (db.failNextWrite) { db.failNextWrite = false; throw new CCError('CC-MODULE-ERROR', "The module didn't respond. Nothing was saved."); } db.writes++; };
  const inScope = (campus, ids) => ids.includes(campus);

  const ops = {
    D, O, today: O.TODAY,
    section(ref, campusIds) {
      const q = norm(ref).replace(/^class/, '').replace(/^grade/, '');
      const hit = O.SECTIONS.find(s => norm(s.id) === q) ?? O.SECTIONS.find(s => q === norm(s.grade.split(' ')[1] + s.section));
      if (!hit || !inScope(hit.campus, campusIds)) throw new CCError('CC-RECORD-NOT-FOUND', `I couldn't find section "${ref}".`, { field: 'section_ref', suggestions: O.SECTIONS.filter(s => inScope(s.campus, campusIds)).map(s => ({ value: s.id, label: `${s.grade}-${s.section}` })) });
      return hit;
    },
    grade(ref) { const n = String(ref ?? '').match(/\d{1,2}/)?.[0]; return n ? `Class ${Number(n)}` : null; },
    /** Students by name / admission no / id; ambiguous names ask which one (with class), never guess. */
    student(ref, campusIds, field = 'student_ref') {
      const q = norm(ref); const list = D.register.filter(s => inScope(s.campus, campusIds));
      const sec = String(ref).match(/\b(\d{1,2})\s*-?\s*([ab])\b/i); const secId = sec ? `${sec[1]}${sec[2].toUpperCase()}` : null;
      const base = secId ? norm(String(ref).replace(sec[0], '')) : q;
      let hits = list.filter(s => norm(s.adm_no) === q || norm(s.id) === q);
      if (!hits.length) hits = list.filter(s => norm(s.name) === base && (!secId || s.section_id === secId));
      if (!hits.length) hits = list.filter(s => norm(s.name).startsWith(base) && (!secId || s.section_id === secId));
      if (hits.length === 1) return hits[0];
      if (hits.length > 1) throw new CCError('CC-RECORD-NOT-FOUND', `There are ${hits.length} students called ${hits[0].name}. Which one?`, { field, suggestions: hits.map(s => ({ value: `${s.name} ${s.section_id}`, label: `${s.name} · ${s.grade}-${s.section} · ${s.adm_no}` })) });
      const near = list.filter(s => base && (norm(s.name).includes(base.slice(0, 4)) || norm(s.name.split(' ')[0]) === base.slice(0, norm(s.name.split(' ')[0]).length))).slice(0, 5);
      throw new CCError('CC-RECORD-NOT-FOUND', `I couldn't find a student "${ref}".`, { field, suggestions: near.map(s => ({ value: `${s.name} ${s.section_id}`, label: `${s.name} · ${s.grade}-${s.section}` })) });
    },
    staffer(ref, field = 'staff_ref') {
      const q = norm(String(ref).replace(/^(mr|mrs|ms|dr)\.?\s+/i, ''));
      const bare = s => norm(s.name.replace(/^(Mr|Mrs|Ms|Dr)\.?\s+/, ''));
      const exact = D.staff.filter(s => bare(s) === q || norm(s.name) === norm(ref) || norm(s.name.split(' ').at(-1)) === q && /^(mr|mrs|ms|dr)/i.test(String(ref).trim()) && s.name.split(' ').length === 2);
      const hits = exact.length ? exact : D.staff.filter(s => bare(s).includes(q) || norm(s.name.split(' ')[1] ?? '') === q);
      if (hits.length === 1) return hits[0];
      throw new CCError('CC-RECORD-NOT-FOUND', hits.length ? `Which ${ref}?` : `I couldn't find staff member "${ref}".`, { field, suggestions: (hits.length ? hits : D.staff).slice(0, 6).map(s => ({ value: s.name, label: `${s.name} · ${s.role}${s.subjects.length ? ' · ' + s.subjects.join(', ') : ''}` })) });
    },
    sectionOf: s => O.SECTIONS.find(x => x.id === s.section_id),
    // Attendance
    absentToday(campusIds) { return Object.entries(D.absences).flatMap(([sec, ids]) => ids.map(id => D.register.find(s => s.id === id))).filter(s => inScope(s.campus, campusIds)); },
    unmarkedSections(campusIds) { return O.SECTIONS.filter(s => inScope(s.campus, campusIds) && !D.absences[s.id] && !db.attendance.some(a => a.section === `${s.grade}-${s.section}` && a.date === O.TODAY)); },
    // Messages (consent checked; WhatsApp falls back to SMS)
    send(kind, recipients, text) { write(); const rec = { id: `msg-${D.messages.length + 1}`, kind, count: recipients.length, text, at: O.TODAY }; D.messages.push(rec); db.outbox.push({ channel: 'WHATSAPP/SMS', count: recipients.length, doc: kind }); return rec; },
    // Admissions
    seats: () => db.admissionsInfo?.grades ?? null,
    convert(enq) { write(); enq.stage = 'APPLICATION'; const app = { id: `app-${++D.seq.app}`, application_no: `APP-2027-${String(D.seq.app).padStart(4, '0')}`, enquiry_no: enq.enquiry_no, child_name: enq.child_name, grade: enq.grade_ref, campus: enq.campus_id, status: 'FORM_SENT' }; D.applications.push(app); return app; },
    register(s) { write(); const adm = `BNR/${++D.seq.adm}`; const rec = { ...s, id: `stu-new-${D.seq.adm}`, adm_no: adm, docs: { birth_certificate: false, transfer_certificate: false, photo: false, aadhaar_apaar: false }, attendance_pct: null, fee_due_paise: 0 }; D.register.push(rec); D.admissions.push({ adm_no: adm, name: s.name, grade: s.grade, campus: s.campus, date: O.TODAY, source: 'Command Centre' }); return rec; },
    // Exams
    addExam(e) { write(); const rec = { ...e, id: `ex-${D.exams.length + 1}`, status: 'SCHEDULED' }; D.exams.push(rec); return rec; },
    hallTickets(t) { write(); const rec = { ...t, id: `ht-${D.hall_tickets.length + 1}` }; D.hall_tickets.push(rec); return rec; },
    seatingPlan(p) { write(); const rec = { ...p, id: `sp-${D.seating.length + 1}` }; D.seating.push(rec); return rec; },
    publishResults(exam) { write(); exam.results = 'PUBLISHED'; db.outbox.push({ channel: 'PORTAL+SMS', count: Object.keys(D.marks).length, doc: exam.name }); return exam; },
    // HR
    applyLeave(l) { write(); const rec = { ...l, id: `LV-${String(453 + D.leave.length - 2).padStart(4, '0')}`, status: 'APPROVED_ON_ENTRY' }; D.leave.push(rec); const st = D.staff.find(x => x.id === l.staff); st.leave[l.type] -= l.days; return rec; },
    decideLeave(ids, decision) { write(); const out = []; for (const id of ids) { const l = D.leave.find(x => x.id === id); l.status = decision; if (decision === 'APPROVED') D.staff.find(x => x.id === l.staff).leave[l.type] -= l.days; out.push(l); } return out; },
    substitute(s) { write(); const rec = { ...s, id: `sub-${D.substitutions.length + 1}` }; D.substitutions.push(rec); return rec; },
    // Transport
    assignRoute(st, route, mode) { write(); const before = { route: st.route, transport: st.transport }; st.route = route; st.transport = mode; return before; },
    riders: (routeId) => D.register.filter(s => s.route === routeId),
    // Library
    issueBook(book, st, due) { write(); const rec = { id: `LN-${306 + D.loans.length - 5}`, book: book.id, student: st.id, issued: O.TODAY, due, returned: null }; D.loans.push(rec); return rec; },
    available: book => book.copies - D.loans.filter(l => l.book === book.id && !l.returned).length,
    // Fees
    paymentLink(l) { write(); const rec = { ...l, id: `PL-${++D.seq.link}`, link_no: `PAY/2026-27/${String(D.seq.link).padStart(5, '0')}`, url: `https://pay.bnrschool.example/l/${(D.seq.link * 7919).toString(36)}`, expires: '2026-11-24', status: 'SENT' }; D.links.push(rec); db.outbox.push({ channel: 'SMS+WHATSAPP', count: 1, doc: rec.link_no }); return rec; },
    concession(c) { write(); const rec = { ...c, id: `CON-${++D.seq.conc}`, status: 'APPLIED' }; D.concessions.push(rec); const st = D.register.find(x => x.id === c.student); st.fee_due_paise = Math.max(0, st.fee_due_paise - c.amount_paise); return rec; },
    // Student records
    transfer(st, toSec) { write(); const before = { section: st.section, section_id: st.section_id, roll: st.roll }; st.section = toSec.section; st.section_id = toSec.id; st.roll = D.register.filter(x => x.section_id === toSec.id).length; return before; },
    certificate(c) { write(); const rec = { ...c, id: `cert-${++D.seq.cert}`, cert_no: `BNR/CERT/2026-27/${String(D.seq.cert).padStart(4, '0')}` }; D.certificates.push(rec); return rec; },
  };
  return ops;
}
