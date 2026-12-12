// LearnX AI Command Centre · fictional demo data for an Indian CBSE school (Grades 6–10, sections A–C).
// Same collections as the Nigerian demo (see SCHEMA in cc-store.js) plus classes and staff, so every command and the
// Examinations workspace work on either school.
const FIRST_B = ['Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan', 'Shaurya', 'Atharv', 'Kabir', 'Dhruv', 'Rohan', 'Aryan', 'Karthik', 'Nikhil', 'Rahul', 'Yash', 'Pranav', 'Siddharth', 'Varun', 'Harsh', 'Om', 'Tanish', 'Laksh', 'Rudra'];
const FIRST_G = ['Aadhya', 'Ananya', 'Diya', 'Saanvi', 'Pari', 'Anika', 'Navya', 'Myra', 'Sara', 'Kiara', 'Ira', 'Riya', 'Aanya', 'Meera', 'Ishita', 'Tara', 'Avni', 'Kavya', 'Nisha', 'Pooja', 'Sneha', 'Shreya', 'Tanvi', 'Isha', 'Neha', 'Prisha', 'Anvi', 'Zara'];
const LAST = ['Sharma', 'Verma', 'Patel', 'Reddy', 'Iyer', 'Nair', 'Gupta', 'Mehta', 'Joshi', 'Kulkarni', 'Deshmukh', 'Rao', 'Menon', 'Singh', 'Kapoor', 'Chopra', 'Bose', 'Das', 'Pillai', 'Shetty', 'Agarwal', 'Bhat', 'Kaur', 'Malhotra', 'Saxena', 'Tiwari', 'Pandey', 'Mishra'];
const HOUSES = ['Ganga', 'Yamuna', 'Kaveri', 'Narmada'];
const ROUTES = ['Route 1 · Baner', 'Route 2 · Aundh', 'Route 3 · Kothrud', 'Route 4 · Wakad', null, null];
export const CBSE_SUBJECTS = { 6: ['English', 'Hindi', 'Marathi', 'Mathematics', 'Science', 'Social Science', 'Computer Science'], 9: ['English', 'Hindi', 'Mathematics', 'Science', 'Social Science', 'Information Technology'] };
const subjectsFor = g => (g >= 9 ? CBSE_SUBJECTS[9] : CBSE_SUBJECTS[6]).map(n => ({ id: n.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-+$/, ''), name: n }));

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const iso = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const schoolDay = d => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6; };

export function demoSeedIndia(today = iso(new Date())) {
  const R = rng(20261204); const ri = (a, b) => a + Math.floor(R() * (b - a + 1)); const pick = a => a[Math.floor(R() * a.length)];
  const TEACHERS = ['Mrs. Anita Rao', 'Mr. Suresh Iyer', 'Ms. Kavita Menon', 'Mr. Rakesh Gupta', 'Mrs. Lata Kulkarni', 'Mr. Vikram Singh', 'Ms. Deepa Nair', 'Mr. Arun Joshi', 'Mrs. Sunita Patel', 'Mr. Manoj Tiwari', 'Ms. Priya Deshmukh', 'Mr. Kiran Shetty', 'Mrs. Rekha Bhat', 'Mr. Ajay Saxena', 'Ms. Farah Khan'];
  const classes = []; const students = []; const staff = []; const invoices = []; const payments = []; const attendance = []; const expenses = [];
  let t = 0;
  for (const g of [6, 7, 8, 9, 10]) for (const s of ['A', 'B', 'C']) classes.push({ id: `${g}-${s}`, grade: String(g), section: s, name: `Grade ${g}-${s}`, level: g >= 9 ? 'Secondary' : 'Middle', board: 'CBSE', class_teacher: TEACHERS[t++ % TEACHERS.length], subjects: subjectsFor(g), room: `${g}0${'ABC'.indexOf(s) + 1}` });
  const days = []; for (let i = 27; i >= 0; i--) { const d = addDays(today, -i); if (schoolDay(d)) days.push(d); }
  let adm = 2400, rcp = 8810, vch = 540;
  for (const c of classes) {
    const n = ri(26, 32); const names = new Set();
    for (let r = 1; r <= n; r++) {
      const girl = R() < 0.48; let nm; do nm = `${pick(girl ? FIRST_G : FIRST_B)} ${pick(LAST)}`; while (names.has(nm)); names.add(nm);
      const id = `GPS${++adm}`; const last = nm.split(' ')[1]; const route = pick(ROUTES);
      students.push({ id, admission_no: id, roll_no: r, name: nm, gender: girl ? 'Female' : 'Male', dob: `${2026 - Number(c.grade) - 6}-${String(ri(1, 12)).padStart(2, '0')}-${String(ri(1, 28)).padStart(2, '0')}`, classId: c.id, grade: c.grade, section: c.section, arm: c.name,
        house: pick(HOUSES), transport_route: route ?? 'Own transport', blood_group: pick(['A+', 'B+', 'O+', 'AB+', 'O-', 'B-']), parent_name: R() < 0.6 ? `Mr. ${pick(['Rajesh', 'Sunil', 'Amit', 'Prakash', 'Sanjay', 'Anil', 'Vinod', 'Mahesh'])} ${last}` : `Mrs. ${pick(['Neha', 'Kavita', 'Meena', 'Pooja', 'Asha', 'Rekha', 'Smita'])} ${last}`,
        parent_phone: `+91 98${ri(10, 99)} ${ri(100, 999)} ${ri(100, 999)}`, city: 'Pune', status: 'Active', admitted: `20${ri(18, 26)}-0${ri(4, 6)}-${String(ri(1, 28)).padStart(2, '0')}` });
      const fee = [['Tuition', 16000 + Number(c.grade) * 500], ['Activity & lab', 2000], ...(route ? [['Transport', 4500]] : [])];
      fee.forEach(([head, amount], k) => invoices.push({ id: `INV-${id}-${k}`, studentId: id, classId: c.id, session: '2026-27', term: 2, head, amount }));
      const total = fee.reduce((x, [, a]) => x + a, 0); const p = R(); const paid = p < 0.55 ? total : p < 0.82 ? Math.round(total * (0.3 + R() * 0.5) / 500) * 500 : 0;
      let left = paid; let k = paid ? (R() < 0.6 ? 1 : 2) : 0;
      while (left > 0 && k > 0) { const amt = k === 1 ? left : Math.round(left * 0.5 / 500) * 500; left -= amt; k--; payments.push({ id: `PAY-${rcp}`, receipt_no: `GPS/RCP/26/${String(++rcp).padStart(5, '0')}`, studentId: id, amount: amt, mode: pick(['UPI', 'UPI', 'Cash', 'Cheque', 'Online']), date: pick(days), by: 'Mr. Dinesh Kale', source: 'Fees counter' }); }
      for (const d of days) attendance.push({ id: `${d}|${id}`, date: d, studentId: id, classId: c.id, status: R() < 0.06 ? 'A' : 'P', by: c.class_teacher });
    }
  }
  for (const s of students.filter((_, i) => i % 37 === 3).slice(0, 5)) payments.push({ id: `PAY-${rcp}`, receipt_no: `GPS/RCP/26/${String(++rcp).padStart(5, '0')}`, studentId: s.id, amount: 6000, mode: 'UPI', date: today, by: 'Mr. Dinesh Kale', source: 'Fees counter' });
  const DEPTS = [['Mathematics', 'Mathematics'], ['Science', 'Science'], ['English', 'English'], ['Languages', 'Hindi'], ['Languages', 'Marathi'], ['Social Science', 'Social Science'], ['Computer Science', 'Computer Science']];
  TEACHERS.forEach((nm, i) => { const [dep, sub] = DEPTS[i % DEPTS.length]; staff.push({ id: `EMP${100 + i}`, name: nm, role: 'Teacher', department: dep, subjects: [sub], phone: `+91 97${ri(10, 99)} ${ri(100, 999)} ${ri(100, 999)}`, email: `${nm.split(' ').slice(1).join('.').toLowerCase()}@greenfield.example`, joined: `20${ri(10, 25)}-06-01`, status: 'Active', class_teacher_of: classes.find(c => c.class_teacher === nm)?.name ?? '' }); });
  [['Dr. Meenakshi Sharma', 'Principal', 'Administration'], ['Mr. Dinesh Kale', 'Accountant', 'Accounts'], ['Mrs. Shalini Rao', 'Office Administrator', 'Administration'], ['Mr. Ramesh Pawar', 'Transport In-charge', 'Transport'], ['Ms. Sonal Jain', 'Librarian', 'Library'], ['Mr. Ganesh More', 'Lab Assistant', 'Science']].forEach(([nm, role, dep], i) => staff.push({ id: `EMP${200 + i}`, name: nm, role, department: dep, subjects: [], phone: `+91 96${ri(10, 99)} ${ri(100, 999)} ${ri(100, 999)}`, email: `${nm.split(' ').slice(1).join('.').toLowerCase()}@greenfield.example`, joined: `20${ri(8, 24)}-04-01`, status: 'Active', class_teacher_of: '' }));
  const HEADS = [['Electricity', 'MSEDCL'], ['Stationery', 'Navneet Stores'], ['Repairs', 'Sai Electricals'], ['Housekeeping', 'CleanPro Services'], ['Diesel (bus)', 'HP Petrol Pump'], ['Internet', 'Airtel Business'], ['Lab consumables', 'Scientific Traders']];
  for (let i = 0; i < 26; i++) { const [head, vendor] = pick(HEADS); expenses.push({ id: `EXP-${vch}`, voucher_no: `GPS/PV/26/${String(++vch).padStart(4, '0')}`, head, vendor, amount: ri(5, 120) * 250, mode: pick(['UPI', 'Cheque', 'Cash', 'NEFT']), date: pick(days), note: '', by: 'Mr. Dinesh Kale', source: 'Accounts' }); }
  const users = [
    { id: 'admin', name: 'School Admin', role: 'super_admin', classIds: [], childIds: [] },
    { id: 'head', name: 'Dr. Meenakshi Sharma', role: 'head', classIds: [], childIds: [] },
    { id: 'bursar', name: 'Mr. Dinesh Kale', role: 'accountant', classIds: [], childIds: [] },
    { id: 'teacher8b', name: classes.find(c => c.id === '8-B').class_teacher, role: 'teacher', classIds: ['8-B'], childIds: [] },
    { id: 'mathsteacher', name: 'Mr. Suresh Iyer', role: 'teacher', classIds: ['8-A', '8-B', '8-C'], childIds: [], subjects: ['mathematics'] },
    { id: 'parent', name: students.find(s => s.classId === '8-B').parent_name, role: 'parent', classIds: [], childIds: [students.find(s => s.classId === '8-B').id] },
    { id: 'visitor', name: 'Visitor', role: 'visitor', classIds: [], childIds: [] },
  ];
  return {
    school: [{ id: 'school', name: 'Greenfield Public School', short: 'GPS', address: 'Baner Road, Pune 411045', motto: 'Learn · Lead · Serve', phone: '+91 20 5555 0100', email: 'office@greenfield.example', country: 'IN', currency: '₹', board: 'CBSE', head: 'Dr. Meenakshi Sharma', theme: '#1F4FA8' }],
    users, classes, students, staff, fee_invoices: invoices, payments, expenses, attendance,
    terms: [{ id: '2026-27', 1: { name: 'Term 1', start: '2026-04-01', end: '2026-09-30', days_opened: 118, next_term_begins: '2026-10-05' }, 2: { name: 'Term 2', start: '2026-10-05', end: '2027-03-15', days_opened: null, next_term_begins: '2027-04-01' }, 3: { name: '—', start: null, end: null } }],
    rc_classes: [], rc_configs: [], messages: [], enquiries: [], rc_batches: [], documents: [], audit: [],
    _meta: [{ id: 'meta', today, seeded_at: new Date().toISOString(), counters: { receipt: rcp, voucher: vch, run: 0, doc: 0, enquiry: 0, message: 0 } }],
  };
}
