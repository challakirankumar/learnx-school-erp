// Edition 9 demo data for the operational modules (BNR School, Bengaluru; fictional people).
// Deterministic: the same register, timetable, staff, routes and library on every start, so tests and demos repeat.
import { ROSTER_9A, TODAY } from './fixtures.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// Edition 11: parents get adult names that match their title (same random draws, so every other record is unchanged).
const DADS = ['Rajesh', 'Suresh', 'Vikram', 'Anil', 'Prakash', 'Manoj', 'Sanjay', 'Ravi', 'Deepak', 'Arun', 'Naveen', 'Kiran', 'Mahesh', 'Ashok', 'Girish', 'Harish', 'Venkatesh', 'Sunil'];
const MOMS = ['Priya', 'Anjali', 'Kavya', 'Meena', 'Sunita', 'Lakshmi', 'Divya', 'Rekha', 'Pooja', 'Shalini', 'Swathi', 'Asha', 'Nandini', 'Radha', 'Geetha', 'Vidya', 'Sangeetha', 'Usha'];
const parentName = (title, first, surname) => { const i = FIRST.indexOf(first); return `${title} ${(title === 'Mr.' ? DADS : MOMS)[(i < 0 ? first.length : i) % 18]} ${surname}`; };
const FIRST = ['Aarav', 'Aditi', 'Advik', 'Anika', 'Arnav', 'Avni', 'Dhruv', 'Diya', 'Eshan', 'Gauri', 'Hrithik', 'Isha', 'Ishaan', 'Jiya', 'Kabir', 'Kiara', 'Krish', 'Lavanya', 'Manan', 'Myra', 'Neel', 'Nitya', 'Ojas', 'Pari', 'Pranav', 'Riya', 'Rohan', 'Saanvi', 'Shaurya', 'Siya', 'Tanish', 'Tara', 'Udit', 'Vanya', 'Vivaan', 'Yash', 'Zoya', 'Reyansh', 'Anvi', 'Atharv'];
const LAST = ['Sharma', 'Rao', 'Nair', 'Iyer', 'Gupta', 'Reddy', 'Menon', 'Pillai', 'Joshi', 'Hegde', 'Verma', 'Kulkarni', 'Das', 'Patel', 'Khan', 'Bhat', 'Shetty', 'Prasad', 'Mehta', 'Ali', 'Kamath', 'Malhotra', 'Desai', 'Agarwal', 'Banerjee', 'Singh', 'Gowda', 'Jain', 'Thomas', 'Kapoor'];
export const SECTIONS = [
  { id: '8A', grade: 'Class 8', section: 'A', campus: 'main', teacher: 'Ms. Lakshmi Iyer', room: 'R-201' },
  { id: '8B', grade: 'Class 8', section: 'B', campus: 'main', teacher: 'Mr. Suresh Kumar', room: 'R-202' },
  { id: '9A', grade: 'Class 9', section: 'A', campus: 'main', teacher: 'Mr Rao', room: 'R-301' },
  { id: '9B', grade: 'Class 9', section: 'B', campus: 'north', teacher: 'Ms. Fatima Sheikh', room: 'N-104' },
  { id: '10A', grade: 'Class 10', section: 'A', campus: 'main', teacher: 'Dr. Anand Bhat', room: 'R-401' },
];
export const ROUTES = [
  { id: 'R1', name: 'Route 1 · Jayanagar', vehicle: 'KA-01-AB-1101', driver: 'Ramesh K.', capacity: 40, campus: 'main', permit: '2027-03-31', fitness: '2026-12-05', insurance: '2027-01-14', puc: '2026-11-28' },
  { id: 'R2', name: 'Route 2 · JP Nagar', vehicle: 'KA-01-AB-1102', driver: 'Manjunath S.', capacity: 40, campus: 'main', permit: '2026-11-30', fitness: '2027-04-10', insurance: '2027-05-01', puc: '2027-02-15' },
  { id: 'R3', name: 'Route 3 · Banashankari', vehicle: 'KA-01-AB-1103', driver: 'Venkatesh R.', capacity: 32, campus: 'main', permit: '2027-06-30', fitness: '2027-06-30', insurance: '2026-12-20', puc: '2027-01-30' },
  { id: 'R4', name: 'Route 4 · Hebbal', vehicle: 'KA-04-CD-2204', driver: 'Imran P.', capacity: 40, campus: 'north', permit: '2027-08-31', fitness: '2027-02-28', insurance: '2027-03-31', puc: '2026-12-01' },
  { id: 'R5', name: 'Route 5 · Yelahanka', vehicle: 'KA-04-CD-2205', driver: 'Prakash N.', capacity: 32, campus: 'north', permit: '2027-09-30', fitness: '2027-09-30', insurance: '2027-07-31', puc: '2027-03-31' },
];
export const SUBJECTS = ['English', 'Mathematics', 'Science', 'Social Science', 'Kannada', 'Hindi', 'Computer Science', 'Physical Education'];

function buildRegister() {
  const R = rng(20261117); const ri = (a, b) => a + Math.floor(R() * (b - a + 1)); const pick = a => a[Math.floor(R() * a.length)];
  const out = []; let adm = 2301;
  for (const sec of SECTIONS) {
    const n = sec.id === '9A' ? ROSTER_9A.length : 28 + ri(0, 4);
    for (let i = 0; i < n; i++) {
      const name = sec.id === '9A' ? ROSTER_9A[i].name : `${pick(FIRST)} ${pick(LAST)}`;
      const g = 2026 - (Number(sec.grade.split(' ')[1]) + 5);
      const route = R() < 0.55 ? ROUTES.filter(r => r.campus === sec.campus)[ri(0, ROUTES.filter(r => r.campus === sec.campus).length - 1)].id : null;
      out.push({ id: `stu-${sec.id}-${i + 1}`, adm_no: `BNR/${adm++}`, roll: i + 1, name, grade: sec.grade, section: sec.section, section_id: sec.id, campus: sec.campus,
        dob: `${g}-${String(ri(1, 12)).padStart(2, '0')}-${String(ri(1, 28)).padStart(2, '0')}`, gender: R() < 0.5 ? 'F' : 'M', house: pick(['Kaveri', 'Tunga', 'Sharavati', 'Netravati']),
        guardian: { name: parentName(pick(['Mr.', 'Mrs.']), pick(FIRST), name.split(' ')[1]), phone: `98${String(45000000 + adm * 37).slice(-8)}`, whatsapp_consent: R() > 0.08 },
        address: `${ri(1, 220)}, ${pick(['4th Cross', '11th Main', '2nd Stage', '6th Block', 'Ring Road'])}, ${pick(['Jayanagar', 'JP Nagar', 'Banashankari', 'Hebbal', 'Yelahanka', 'BTM Layout'])}, Bengaluru`,
        route, transport: route ? pick(['both ways', 'both ways', 'pickup only']) : null,
        attendance_pct: Math.round((72 + R() * 27) * 10) / 10, docs: { birth_certificate: R() > 0.12, transfer_certificate: R() > 0.2, photo: R() > 0.05, aadhaar_apaar: R() > 0.1 },
        fee_due_paise: R() < 0.35 ? ri(3, 18) * 100000 : 0, medical: R() < 0.07 ? pick(['Peanut allergy', 'Asthma (inhaler)', 'Lactose intolerance']) : null });
    }
  }
  return out;
}
export const REGISTER = buildRegister();

// Today's attendance (9A is left unmarked: the class teacher marks it in the demo).
export function todaysAbsences() {
  const R = rng(1117); const out = {};
  for (const sec of SECTIONS.filter(s => s.id !== '9A')) { const list = REGISTER.filter(s => s.section_id === sec.id); out[sec.id] = list.filter(() => R() < 0.09).map(s => s.id); }
  return out;
}

export const STAFF = [
  { id: 'st-rao', name: 'Mr Rao', role: 'Teacher', subjects: ['Mathematics'], sections: ['9A', '9B', '10A'], campus: 'main', phone: '9845011001', joined: '2016-06-01', leave: { CL: 5, SL: 6, EL: 12 }, police_verification: '2027-02-10', marked_today: false },
  { id: 'st-lakshmi', name: 'Ms. Lakshmi Iyer', role: 'Teacher', subjects: ['English'], sections: ['8A', '8B', '9A'], campus: 'main', phone: '9845011002', joined: '2018-06-01', leave: { CL: 7, SL: 8, EL: 15 }, police_verification: '2026-12-09', marked_today: true },
  { id: 'st-suresh', name: 'Mr. Suresh Kumar', role: 'Teacher', subjects: ['Science'], sections: ['8A', '8B', '9A'], campus: 'main', phone: '9845011003', joined: '2015-06-01', leave: { CL: 2, SL: 9, EL: 20 }, police_verification: '2027-07-01', marked_today: true },
  { id: 'st-meera', name: 'Ms. Meera Pillai', role: 'Teacher', subjects: ['Social Science'], sections: ['8A', '9A', '10A'], campus: 'main', phone: '9845011004', joined: '2020-06-01', leave: { CL: 8, SL: 10, EL: 6 }, police_verification: '2026-11-30', marked_today: false },
  { id: 'st-anand', name: 'Dr. Anand Bhat', role: 'Teacher', subjects: ['Science'], sections: ['10A'], campus: 'main', phone: '9845011005', joined: '2012-06-01', leave: { CL: 4, SL: 12, EL: 24 }, police_verification: '2027-09-15', marked_today: true },
  { id: 'st-kavya', name: 'Ms. Kavya Gowda', role: 'Teacher', subjects: ['Kannada'], sections: ['8A', '8B', '9A', '10A'], campus: 'main', phone: '9845011006', joined: '2019-06-01', leave: { CL: 6, SL: 7, EL: 9 }, police_verification: '2027-01-20', marked_today: true },
  { id: 'st-pooja', name: 'Ms. Pooja Sharma', role: 'Teacher', subjects: ['Hindi'], sections: ['8A', '8B', '9A', '10A'], campus: 'main', phone: '9845011007', joined: '2021-06-01', leave: { CL: 8, SL: 10, EL: 4 }, police_verification: '2027-04-30', marked_today: true },
  { id: 'st-arjun', name: 'Mr. Arjun Nair', role: 'Teacher', subjects: ['Computer Science'], sections: ['8A', '8B', '9A', '10A'], campus: 'main', phone: '9845011008', joined: '2022-06-01', leave: { CL: 8, SL: 10, EL: 2 }, police_verification: '2027-06-01', marked_today: false },
  { id: 'st-vikram', name: 'Mr. Vikram Singh', role: 'Teacher', subjects: ['Physical Education'], sections: ['8A', '8B', '9A', '10A'], campus: 'main', phone: '9845011009', joined: '2017-06-01', leave: { CL: 3, SL: 10, EL: 18 }, police_verification: '2027-03-15', marked_today: true },
  { id: 'st-fatima', name: 'Ms. Fatima Sheikh', role: 'Teacher', subjects: ['English', 'Social Science'], sections: ['9B'], campus: 'north', phone: '9845011010', joined: '2019-06-01', leave: { CL: 6, SL: 9, EL: 11 }, police_verification: '2027-05-05', marked_today: true },
  { id: 'st-ravi', name: 'Mr. Ravi Shankar', role: 'Teacher', subjects: ['Mathematics', 'Science'], sections: ['9B'], campus: 'north', phone: '9845011011', joined: '2018-06-01', leave: { CL: 5, SL: 8, EL: 14 }, police_verification: '2026-12-31', marked_today: false },
  { id: 'st-priya-lib', name: 'Mrs. Shobha Rao', role: 'Librarian', subjects: [], sections: [], campus: 'main', phone: '9845011012', joined: '2014-06-01', leave: { CL: 7, SL: 10, EL: 22 }, police_verification: '2027-08-01', marked_today: true },
];
export const LEAVE_REQUESTS = [
  { id: 'LV-0451', staff: 'st-meera', type: 'CL', from: '2026-11-19', to: '2026-11-20', days: 2, reason: 'Family function', status: 'PENDING', applied: '2026-11-15' },
  { id: 'LV-0452', staff: 'st-arjun', type: 'EL', from: '2026-11-24', to: '2026-11-28', days: 5, reason: 'Travel', status: 'PENDING', applied: '2026-11-16' },
];

// Timetable: 7 periods, Mon–Sat; periods 1–7 at 8:40, 9:25, 10:10, (break) 10:50, 11:35, (lunch) 12:50, 1:35.
export const PERIOD_TIMES = ['8:40', '9:25', '10:10', '10:50', '11:35', '12:50', '1:35'];
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function buildTimetable() {
  const tt = {};
  for (const sec of SECTIONS.filter(s => s.campus === 'main')) {
    const teachers = STAFF.filter(t => t.sections.includes(sec.id) && t.role === 'Teacher');
    tt[sec.id] = Object.fromEntries(DAYS.map((d, di) => [d, PERIOD_TIMES.map((_, p) => { const per = d === 'Sat' && p > 3 ? null : (di * 7 + p + SECTIONS.indexOf(sec) * 3) % teachers.length; return per == null ? null : { subject: teachers[per].subjects.find(s => true), teacher: teachers[per].id }; })]));
  }
  // Remove clashes (a teacher in two sections in one period): the later section gets a study period.
  for (const d of DAYS) for (let p = 0; p < 7; p++) { const seen = new Set(); for (const sec of Object.keys(tt)) { const c = tt[sec][d][p]; if (!c) continue; if (seen.has(c.teacher)) tt[sec][d][p] = { subject: 'Library / study', teacher: 'st-priya-lib' }; else seen.add(c.teacher); } }
  return tt;
}

export const ENQUIRIES = [
  { id: 'enq-40', enquiry_no: 'ENQ-2027-0040', child_name: 'Isha Kulkarni', grade_ref: 'Class 2', parent_name: 'Mrs. Neha Kulkarni', phone: '9876500040', campus_id: 'main', stage: 'VISITED', at: '2026-11-08' },
  { id: 'enq-41', enquiry_no: 'ENQ-2027-0041', child_name: 'Vihaan Reddy', grade_ref: 'Class 5', parent_name: 'Mr. Kiran Reddy', phone: '9876500041', campus_id: 'north', stage: 'NEW', at: '2026-11-12' },
  { id: 'enq-42', enquiry_no: 'ENQ-2027-0042', child_name: 'Anaya Thomas', grade_ref: 'Class 1', parent_name: 'Mrs. Rachel Thomas', phone: '9876500042', campus_id: 'main', stage: 'VISITED', at: '2026-11-14' },
];
export const NEW_ADMISSIONS = [
  { adm_no: 'BNR/2290', name: 'Rehan Kapoor', grade: 'Class 3', campus: 'main', date: '2026-11-03', source: 'Walk-in' },
  { adm_no: 'BNR/2291', name: 'Mira Desai', grade: 'Class 1', campus: 'main', date: '2026-11-06', source: 'Website' },
  { adm_no: 'BNR/2292', name: 'Arush Jain', grade: 'Class 6', campus: 'north', date: '2026-11-10', source: 'Referral' },
  { adm_no: 'BNR/2293', name: 'Sara Ali', grade: 'Class 2', campus: 'north', date: '2026-11-13', source: 'Website' },
];

// Class 9 Term 1 marks (out of 100) — for analysis, re-exam lists and publishing results.
export function buildMarks() {
  const R = rng(9001); const out = {};
  for (const s of REGISTER.filter(x => x.grade === 'Class 9')) out[s.id] = Object.fromEntries(['English', 'Mathematics', 'Science', 'Social Science', 'Kannada'].map(sub => [sub, Math.min(100, Math.max(18, Math.round(38 + R() * 55 - (sub === 'Mathematics' ? 8 : 0))))]));
  return out;
}
export const EXAMS = [
  { id: 'ex-1', name: 'Term 1 Examination', grade: 'Class 9', subject: 'All', date: '2026-10-06', time: '9:30', status: 'COMPLETED', results: 'NOT_PUBLISHED' },
  { id: 'ex-2', name: 'Unit Test 3', grade: 'Class 10', subject: 'Mathematics', date: '2026-11-25', time: '9:30', status: 'SCHEDULED' },
  { id: 'ex-3', name: 'Unit Test 3', grade: 'Class 10', subject: 'Science', date: '2026-11-27', time: '9:30', status: 'SCHEDULED' },
];
export const HOLIDAYS = [{ date: '2026-11-21', name: 'Kanakadasa Jayanti' }, { date: '2026-12-25', name: 'Christmas' }];
export const ROOMS = [{ id: 'Hall A', capacity: 60 }, { id: 'Hall B', capacity: 48 }, { id: 'R-301', capacity: 30 }, { id: 'R-302', capacity: 30 }, { id: 'R-401', capacity: 30 }];

export const BOOKS = [
  { id: 'B-1001', title: 'Wings of Fire', author: 'A. P. J. Abdul Kalam', copies: 4 }, { id: 'B-1002', title: 'The Story of My Experiments with Truth', author: 'M. K. Gandhi', copies: 2 },
  { id: 'B-1003', title: 'Malgudi Days', author: 'R. K. Narayan', copies: 3 }, { id: 'B-1004', title: 'The Jungle Book', author: 'Rudyard Kipling', copies: 3 },
  { id: 'B-1005', title: 'A Brief History of Time', author: 'Stephen Hawking', copies: 1 }, { id: 'B-1006', title: 'Panchatantra Tales', author: 'Vishnu Sharma', copies: 5 },
];
export function buildLoans() {
  const nine = REGISTER.filter(s => s.grade === 'Class 8');
  return [
    { id: 'LN-301', book: 'B-1001', student: nine[2].id, issued: '2026-10-20', due: '2026-11-03', returned: null }, { id: 'LN-302', book: 'B-1003', student: nine[5].id, issued: '2026-10-28', due: '2026-11-11', returned: null },
    { id: 'LN-303', book: 'B-1004', student: nine[9].id, issued: '2026-11-05', due: '2026-11-19', returned: null }, { id: 'LN-304', book: 'B-1005', student: nine[11].id, issued: '2026-10-25', due: '2026-11-08', returned: null },
    { id: 'LN-305', book: 'B-1001', student: nine[14].id, issued: '2026-11-10', due: '2026-11-24', returned: null },
  ];
}
export const RECEIPTS_LIST = Array.from({ length: 8 }, (_, i) => { const s = REGISTER[i * 7]; return { no: `RCP/2026-27/${String(118 + i).padStart(6, '0')}`, student: s.id, amount_paise: (12000 + i * 1500) * 100, mode: ['UPI', 'CASH', 'CHEQUE', 'ONLINE'][i % 4], date: i < 5 ? '2026-11-16' : '2026-11-14', head: 'Term 2 tuition', campus: s.campus, by: 'Priya S.' }; });
export const CONCESSION_POLICY = { sibling: { max_pct: 10, label: 'Sibling' }, merit: { max_pct: 25, label: 'Merit' }, staff_ward: { max_pct: 50, label: 'Staff ward' }, hardship: { max_pct: 100, label: 'Hardship (case by case)' } };
export { TODAY };
