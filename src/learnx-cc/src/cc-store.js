// LearnX AI Command Centre · data store.
//
// THE ONLY PLACE THAT TOUCHES DATA. Every command reads and writes through these five async functions:
//   list(collection, filter?) · get(collection, id) · insert(collection, doc) · update(collection, id, patch) · remove(collection, id)
// In the live LearnX app, implement the same five functions over the app's own database / API (see the Master Build,
// Stage 2) and pass that object as `store`. Nothing else needs to change.
//
// createMemoryStore() is a complete working store with fictional demo data, kept in memory and (optionally) in the
// browser's localStorage so the demo survives a reload.
import { buildNgClasses, NG_SCHOOL, NG_TERMS, NEXT_CLASS } from './cc-ng-data.js';
import { PRESETS } from './cc-reportcards.js';

/** Collections the commands use, and their fields. Map each to the live app's tables in Stage 2 of the Master Build. */
export const SCHEMA = {
  school: 'id, name, short, address, motto, phone, email, country, currency, head, theme',
  users: 'id, name, role (super_admin | head | accountant | teacher | parent | visitor), classIds[], childIds[]',
  students: 'id, admission_no, roll_no, name, gender, dob, classId, grade, section, arm, house, transport_route, parent_name, parent_phone, status (any other field is also searchable)',
  classes: 'id, grade, section, name, level, board, class_teacher, subjects[{id,name}]',
  staff: 'id, name, role, department, subjects[], phone, email, joined, status, class_teacher_of',
  rc_classes: 'id, name, arm, level, session, teacher, subjects[{id,name}], students[], scores{session:{term:{studentId:{subjectId:{component:score}}}}}, domains, present, remarks, next',
  rc_configs: 'id (= class id), the report card set-up: components[], scale, term_modes, weights, show, promotion …',
  terms: 'id (= session, e.g. 2026/2027), 1|2|3: { name, start, end, days_opened, next_term_begins, issue_date }',
  fee_invoices: 'id, studentId, classId, session, term, head, amount',
  payments: 'id, receipt_no, studentId, amount, mode (Cash | Transfer | POS | Cheque | UPI), date, by, run_no, source',
  expenses: 'id, voucher_no, head, vendor, amount, mode, date, note, by, run_no, source',
  attendance: 'id (= date|studentId), date, studentId, classId, status (P | A | L), by, run_no',
  messages: 'id, to, phone, channel (SMS | WhatsApp | Email), text, status, run_no, source, date',
  enquiries: 'id, enquiry_no, child_name, class_wanted, parent_name, phone, date, status, run_no, source',
  rc_batches: 'id, classId, session, term, kind, status (GENERATED | PUBLISHED), cards, codes{studentId:code}, run_no',
  documents: 'id, doc_no, kind, title, html, run_no, date',
  audit: 'id, run_no, command, said, by, role, approved_by, at, status, records[], hash, source',
};

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const iso = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const isSchoolDay = d => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6; };

/** Fictional demo data for one Nigerian school, generated the same way every time for a given "today". */
export function demoSeed(today = iso(new Date())) {
  const R = rng(20261202); const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const classes = buildNgClasses().map(c => ({ ...c, next: NEXT_CLASS[c.name] }));
  const students = []; const invoices = []; const payments = []; const attendance = []; const expenses = [];
  const FEES = { 'kg1-gold': [['Tuition', 65000], ['Development levy', 10000], ['Books & materials', 10000]], 'jss1-a': [['Tuition', 95000], ['Development levy', 15000], ['Laboratory & ICT', 10000]] };
  const DADS = ['Mr. Adeyemi', 'Mr. Okonkwo', 'Mr. Musa', 'Mr. Eze', 'Mr. Bakare', 'Mr. Bello', 'Mr. Nwosu', 'Mr. Abubakar', 'Mr. Obi', 'Mr. Ajayi'];
  let rcp = 1040, vch = 310;
  // school days of the current term so far (last 25 calendar days)
  const days = []; for (let i = 24; i >= 0; i--) { const d = addDays(today, -i); if (isSchoolDay(d)) days.push(d); }
  for (const c of classes) for (const s of c.students) {
    const last = s.name.split(' ').at(-1);
    const parent = s.sample ? 'Mrs. Kemi Adeyemi' : (R() < 0.5 ? 'Mrs. ' : 'Mr. ') + last; void DADS;
    students.push({ id: s.id, admission_no: s.id, roll_no: c.students.indexOf(s) + 1, name: s.name, gender: s.gender, dob: s.dob, classId: c.id, arm: c.arm, grade: c.name, section: c.arm.replace(c.name, '').replace(/^[-\s]+/, ''), parent_name: parent, parent_phone: `+234 80${ri(1, 9)} ${ri(100, 999)} ${ri(1000, 9999)}`, status: 'Active' });
    const fee = FEES[c.id]; const total = fee.reduce((n, [, a]) => n + a, 0);
    fee.forEach(([head, amount], k) => invoices.push({ id: `INV-${s.id}-${k}`, studentId: s.id, classId: c.id, session: '2026/2027', term: 1, head, amount }));
    // payment behaviour: 45% paid in full, 35% part-paid, 20% nothing yet
    const p = R(); const paid = s.sample ? total - 25000 : p < 0.45 ? total : p < 0.8 ? Math.round(total * (0.3 + R() * 0.4) / 1000) * 1000 : 0;
    let left = paid; let n = paid ? (paid === total && R() < 0.5 ? 1 : 2) : 0;
    while (left > 0 && n > 0) {
      const amt = n === 1 ? left : Math.round(left * 0.6 / 1000) * 1000; left -= amt; n--;
      const date = days[ri(0, days.length - 1)];
      payments.push({ id: `PAY-${rcp}`, receipt_no: `BH/RCP/2026/${String(++rcp).padStart(5, '0')}`, studentId: s.id, amount: amt, mode: ['Transfer', 'Cash', 'POS', 'Transfer'][ri(0, 3)], date, by: 'Mr. Tunde Bakare', source: 'Bursary desk' });
    }
    for (const d of days) attendance.push({ id: `${d}|${s.id}`, date: d, studentId: s.id, classId: c.id, status: R() < (d === today ? 0.07 : 0.05) ? 'A' : 'P', by: c.teacher });
  }
  // today's collection: guarantee a few receipts today (if today is a school day)
  const paidBy = id => payments.filter(x => x.studentId === id).reduce((n, x) => n + x.amount, 0);
  const billOf = id => invoices.filter(x => x.studentId === id).reduce((n, x) => n + x.amount, 0);
  for (const s of students.filter(x => billOf(x.id) - paidBy(x.id) >= 25000 && !x.id.startsWith('BH93168')).slice(2, 6)) payments.push({ id: `PAY-${rcp}`, receipt_no: `BH/RCP/2026/${String(++rcp).padStart(5, '0')}`, studentId: s.id, amount: [15000, 20000, 10000, 25000][students.indexOf(s) % 4], mode: 'Transfer', date: today, by: 'Mr. Tunde Bakare', source: 'Bursary desk' });
  const HEADS = [['Diesel (generator)', 'Total Energies, Ring Road'], ['Stationery', 'Bookworld Ibadan'], ['Repairs', 'Kunle Electricals'], ['Cleaning', 'Sparkle Services'], ['Water', 'Aqua Rapha'], ['Internet', 'Spectranet'], ['Transport (bus fuel)', 'NNPC Challenge']];
  for (let i = 0; i < 22; i++) { const [head, vendor] = HEADS[ri(0, HEADS.length - 1)]; expenses.push({ id: `EXP-${vch}`, voucher_no: `BH/PV/2026/${String(++vch).padStart(4, '0')}`, head, vendor, amount: ri(4, 60) * 500, mode: ['Cash', 'Transfer'][ri(0, 1)], date: days[ri(0, days.length - 1)], note: '', by: 'Mr. Tunde Bakare', source: 'Bursary desk' }); }
  const users = [
    { id: 'admin', name: 'School Admin', role: 'super_admin', classIds: [], childIds: [] },
    { id: 'head', name: 'Mrs. Funmilayo Adebayo', role: 'head', classIds: [], childIds: [] },
    { id: 'bursar', name: 'Mr. Tunde Bakare', role: 'accountant', classIds: [], childIds: [] },
    { id: 'kgteacher', name: 'Mrs. Bisi Okoro', role: 'teacher', classIds: ['kg1-gold'], childIds: [] },
    { id: 'jssteacher', name: 'Mr. Emeka Obi', role: 'teacher', classIds: ['jss1-a'], childIds: [] },
    { id: 'parent', name: 'Mrs. Kemi Adeyemi', role: 'parent', classIds: [], childIds: ['BH93168'] },
    { id: 'visitor', name: 'Visitor', role: 'visitor', classIds: [], childIds: [] },
  ];
  return {
    school: [{ id: 'school', ...NG_SCHOOL, board: 'Nigeria (WAEC style)' }], users, students,
    classes: classes.map(c => ({ id: c.id, grade: c.name, section: c.arm.replace(c.name, '').replace(/^[-\s]+/, ''), name: c.arm, level: c.level ?? (/KG|Nursery|Creche/.test(c.name) ? 'Early Childhood' : 'Junior Secondary'), board: 'Nigeria', class_teacher: c.teacher, subjects: c.subjects })),
    staff: [...new Set(classes.map(c => c.teacher))].map((n, i) => ({ id: `BHS${10 + i}`, name: n, role: 'Teacher', department: classes.find(c => c.teacher === n).name.startsWith('KG') ? 'Early Childhood' : 'Junior Secondary', subjects: [], phone: `+234 803 555 01${10 + i}`, email: '', joined: '2019-09-01', status: 'Active', class_teacher_of: classes.find(c => c.teacher === n).arm }))
      .concat([{ id: 'BHS01', name: 'Mrs. Funmilayo Adebayo', role: 'Head teacher', department: 'Administration', subjects: [], phone: '+234 803 555 0101', email: '', joined: '2012-09-01', status: 'Active', class_teacher_of: '' }, { id: 'BHS02', name: 'Mr. Tunde Bakare', role: 'Bursar', department: 'Accounts', subjects: [], phone: '+234 803 555 0102', email: '', joined: '2015-01-10', status: 'Active', class_teacher_of: '' }]),
    rc_classes: classes, rc_configs: classes.map(c => ({ id: c.id, ...structuredClone(PRESETS[c.preset]) })),
    terms: Object.entries(structuredClone(NG_TERMS)).map(([id, t]) => ({ id, ...t })),
    fee_invoices: invoices, payments, expenses, attendance, messages: [], enquiries: [], rc_batches: [], documents: [], audit: [],
    _meta: [{ id: 'meta', today, seeded_at: new Date().toISOString(), counters: { receipt: rcp, voucher: vch, run: 0, doc: 0, enquiry: 0, leave: 0 } }],
  };
}

/** A complete in-memory store. persistKey: keep it in localStorage (browser) so a reload keeps the work. */
export function createMemoryStore(seed = demoSeed(), { persistKey = null } = {}) {
  let db = null;
  try { if (persistKey && globalThis.localStorage) db = JSON.parse(localStorage.getItem(persistKey) ?? 'null'); } catch { db = null; }
  db ??= structuredClone(seed);
  const save = () => { try { if (persistKey && globalThis.localStorage) localStorage.setItem(persistKey, JSON.stringify(db)); } catch { /* full or blocked: keep in memory */ } };
  const col = c => (db[c] ??= []);
  const match = (doc, f) => !f ? true : typeof f === 'function' ? f(doc) : Object.entries(f).every(([k, v]) => Array.isArray(v) ? v.includes(doc[k]) : doc[k] === v);
  return {
    kind: 'memory',
    async list(c, filter) { return col(c).filter(d => match(d, filter)).map(d => structuredClone(d)); },
    async get(c, id) { const d = col(c).find(x => x.id === id); return d ? structuredClone(d) : null; },
    async insert(c, doc) { if (col(c).some(x => x.id === doc.id)) throw new Error(`${c}/${doc.id} already exists`); col(c).push(structuredClone(doc)); save(); return structuredClone(doc); },
    async update(c, id, patch) { const d = col(c).find(x => x.id === id); if (!d) throw new Error(`${c}/${id} not found`); Object.assign(d, structuredClone(patch)); save(); return structuredClone(d); },
    async remove(c, id) { const i = col(c).findIndex(x => x.id === id); if (i >= 0) col(c).splice(i, 1); save(); },
    reset() { db = structuredClone(seed); save(); },
    dump() { return structuredClone(db); },
  };
}
