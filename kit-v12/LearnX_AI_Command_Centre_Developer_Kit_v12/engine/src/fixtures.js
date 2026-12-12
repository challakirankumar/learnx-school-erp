// Demo school "BNR" with two campuses. Mirrors the situation in the 17 Nov recording (scope "All HQ").
export const TODAY = '2026-11-17';
export const YESTERDAY = '2026-11-16';

// Edition 12: campuses belong to a school. KICCPA's Super Admin reaches both schools; "All" means all campuses of the home school.
export const CAMPUSES = [{ id: 'main', name: 'BNR Main', school: 'bnr' }, { id: 'north', name: 'BNR North', school: 'bnr' }, { id: 'ngb', name: 'Bright Heritage, Ibadan', country: 'NG', school: 'ngb' }];

export const USERS = {
  admin: { id: 'u-admin', name: 'School Admin', roles: ['SUPER_ADMIN'], campusIds: ['main', 'north', 'ngb'], otp: '482910' },
  principal: { id: 'u-principal', name: 'Dr. Kavitha Menon', roles: ['PRINCIPAL'], campusIds: ['main', 'north'], otp: '111222' },
  priya: { id: 'u-priya', name: 'Priya S.', roles: ['ACCOUNTANT'], campusIds: ['main'], otp: '246810' },
  office: { id: 'u-office', name: 'Ms. Deepa Nair', roles: ['OFFICE_ADMIN'], campusIds: ['main', 'north'], otp: '112233' },
  rao: { id: 'u-rao', name: 'Mr Rao', roles: ['TEACHER'], campusIds: ['main'], classIds: ['g9'], sections: ['Class 9-A'], otp: '135790' },
  parent: { id: 'u-parent', name: 'Mrs. Shalini Mehta', roles: ['PARENT'], campusIds: ['main'], childIds: ['stu-10A-4'], otp: '864200' },
  // Edition 11: a BNR parent linked to a real record in the student register (Aarav Sharma, 9A).
  sharma: { id: 'u-sharma', name: 'Mrs. Divya Sharma', roles: ['PARENT'], campusIds: ['main'], childIds: ['stu-9A-1'], otp: '864211' },
  nghead: { id: 'u-nghead', name: 'Mrs. Funmilayo Adebayo', roles: ['HEAD_TEACHER'], campusIds: ['ngb'], otp: '555123' },
  ngteacher: { id: 'u-ngteacher', name: 'Mr. Emeka Obi', roles: ['CLASS_TEACHER'], campusIds: ['ngb'], classIds: ['jss1-a'], otp: '555456' },
  ngparent: { id: 'u-ngparent', name: 'Mrs. Kemi Adeyemi', roles: ['PARENT'], campusIds: ['ngb'], childIds: ['BH93168'], otp: '555789' },
  visitor: { id: 'u-visitor', name: 'Website visitor', roles: ['VISITOR'], campusIds: ['main', 'north'], otp: '777777', public: true },
};

export const ROLES = {
  SUPER_ADMIN: { all: true },
  PRINCIPAL: { all: true },
  ACCOUNTANT: { permissions: ['core.self', 'reports.read', 'fees.collect', 'finance.report.read', 'finance.expense.create', 'finance.expense.revise', 'comms.message.send', 'transport.read', 'fees.read', 'fees.link', 'fees.concession', 'students.read'] },
  TEACHER: { permissions: ['core.self', 'reports.read', 'attendance.mark', 'lms.assignment.create', 'attendance.read', 'timetable.read', 'exams.read', 'students.read', 'library.read'] },
  OFFICE_ADMIN: { permissions: ['core.self', 'reports.read', 'fees.read', 'attendance.read', 'attendance.notify', 'admissions.read', 'admissions.manage', 'exams.read', 'exams.manage', 'hr.read', 'hr.leave.apply', 'timetable.read', 'timetable.manage', 'transport.read', 'transport.manage', 'transport.compliance', 'library.read', 'library.manage', 'fees.read', 'students.read', 'students.transfer', 'certificates.issue'] },
  PARENT: { permissions: ['core.self', 'portal.own.read', 'portal.own.leave', 'public.read'] },
  HEAD_TEACHER: { permissions: ['core.self', 'results.view', 'results.config', 'results.scores.enter', 'results.generate', 'results.publish', 'results.remarks', 'results.branding'] },
  CLASS_TEACHER: { permissions: ['core.self', 'results.view', 'results.scores.enter', 'results.generate', 'results.remarks'] },
  VISITOR: { permissions: ['core.self', 'public.read', 'public.enquiry'] },
};

export const GRADES = [{ id: 'g8', name: 'Class 8', aliases: ['8', 'class 8', 'viii', 'grade 8'] },
  { id: 'g9', name: 'Class 9', aliases: ['9', 'class 9', 'ix'] }, { id: 'g10', name: 'Class 10', aliases: ['10', 'class 10', 'x'] }];

// Yesterday's receipts (paise). Totals: Main 2,35,750 · North 1,07,000 · All 3,42,750.
const R = (campus, mode, rupees, n) => ({ campus, mode, amount_paise: rupees * 100, date: YESTERDAY, count: n });
export const RECEIPTS = [
  R('main', 'CASH', 58500, 31), R('main', 'UPI', 112000, 44), R('main', 'CHEQUE', 24000, 5), R('main', 'ONLINE', 41250, 9),
  R('north', 'CASH', 31000, 14), R('north', 'UPI', 52000, 9), R('north', 'CHEQUE', 8000, 2), R('north', 'ONLINE', 16000, 4),
  ...financeHistory().receipts,
];

// 32 Class 8 students with dues (20 Main, 12 North); 3 without WhatsApp consent.
export const STUDENTS = Array.from({ length: 32 }, (_, i) => ({
  id: `s-${i < 20 ? 'main' : 'north'}-${i + 1}`, name: `Student ${i + 1}`, grade: 'g8', section: i % 2 ? 'B' : 'A',
  campus: i < 20 ? 'main' : 'north', due_paise: (8000 + (i % 7) * 1500) * 100,
  guardian: { name: `Guardian ${i + 1}`, whatsapp_consent: ![3, 11, 27].includes(i), phone: `98${String(10000000 + i).slice(0, 8)}` },
}));

export const EXPENSES = [
  { id: 'exp-57', voucher_no: 'V/2026-27/000057', campus: 'main', party: 'Ramesh K. (Driver)', head: 'Transport › Fuel', amount_paise: 250000, date: YESTERDAY, account: 'SBI Current', revision: 1 },
  { id: 'exp-58n', voucher_no: 'V/2026-27/000058', campus: 'north', party: 'BESCOM', head: 'Electricity', amount_paise: 420000, date: '2026-11-15', account: 'HDFC Savings', revision: 1 },
  ...financeHistory().expenses,
];

// Edition 10 · a realistic finance history (1 Jun – 17 Nov 2026) so reports for "last week", "October" or "this term"
// have real numbers. Deterministic; 16 Nov stays exactly as above (golden tests), today (17 Nov) has the morning's receipts.
function financeHistory() {
  if (financeHistory.cache) return financeHistory.cache;
  let s = 20261017 >>> 0; const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const receipts = []; const expenses = [];
  const holidays = new Set(['2026-08-15', '2026-08-27', '2026-10-02', '2026-10-20', '2026-10-21', '2026-11-01']);
  const peak = d => { const day = Number(d.slice(8)); const m = d.slice(5, 7); return (day <= 10 ? 1.9 : day <= 15 ? 1.2 : 0.8) * (['06', '10'].includes(m) ? 1.5 : 1); };   // fees fall due on the 10th; terms start in June and October
  for (let t = Date.UTC(2026, 5, 1); t <= Date.UTC(2026, 10, 17); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10); const dow = new Date(t).getUTCDay();
    if (dow === 0 || holidays.has(d) || d === '2026-11-16') continue;
    const k = (dow === 6 ? 0.45 : 1) * peak(d) * (d === '2026-11-17' ? 0.35 : 1);
    for (const [campus, size] of [['main', 1], ['north', 0.48]]) for (const [mode, share, avg] of [['CASH', 0.22, 2600], ['UPI', 0.47, 3900], ['CHEQUE', 0.11, 6800], ['ONLINE', 0.2, 5200]]) {
      const n = Math.max(0, Math.round(18 * size * share * k * (0.6 + R() * 0.8))); if (!n) continue;
      receipts.push({ campus, mode, amount_paise: Math.round(n * avg * (0.75 + R() * 0.5) / 50) * 50 * 100, date: d, count: n });
    }
  }
  const vendors = [['Ramesh K. (Driver)', 'Transport › Fuel', 'SBI Current', 'main', 1800, 3200], ['Imran P. (Driver)', 'Transport › Fuel', 'HDFC Savings', 'north', 1600, 2900], ['BESCOM', 'Electricity', 'SBI Current', 'main', 28000, 46000], ['BESCOM', 'Electricity', 'HDFC Savings', 'north', 14000, 22000],
    ['Sri Lakshmi Stationers', 'Stationery', 'Cash · BNR Main', 'main', 900, 6400], ['CleanPro Services', 'Housekeeping', 'SBI Current', 'main', 18000, 18000], ['CleanPro Services', 'Housekeeping', 'HDFC Savings', 'north', 9500, 9500], ['Kumar Electricals', 'Maintenance', 'SBI Current', 'main', 1200, 14500], ['BWSSB', 'Water', 'SBI Current', 'main', 3200, 5200], ['Airtel Business', 'Internet & phone', 'SBI Current', 'main', 4720, 4720]];
  let no = 1; let next = Date.UTC(2026, 5, 3); let month = '';
  const push = (d, party, head, account, campus, rupees) => { expenses.push({ id: `exp-${no}`, voucher_no: `V/2026-27/${String(no).padStart(6, '0')}`, campus, party, head, amount_paise: rupees * 100, date: d, account, revision: 1 }); no++; };
  for (let t = Date.UTC(2026, 5, 1); t <= Date.UTC(2026, 10, 14) && no <= 56; t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10); if (new Date(t).getUTCDay() === 0) continue;
    if (d.slice(0, 7) !== month && Number(d.slice(8)) >= 1) { month = d.slice(0, 7); push(d, 'Staff salaries · BNR Main', 'Salaries', 'SBI Current', 'main', 1864000); push(d, 'Staff salaries · BNR North', 'Salaries', 'HDFC Savings', 'north', 842000); continue; }
    if (t < next) continue; next = t + 864e5 * (3 + Math.floor(R() * 2));
    const [party, head, account, campus, lo, hi] = vendors[Math.floor(R() * vendors.length)];
    push(d, party, head, account, campus, Math.round((lo + R() * (hi - lo)) / 10) * 10);
  }
  return (financeHistory.cache = { receipts, expenses });
}

export const PARTIES = [{ id: 'p-ramesh', name: 'Ramesh K. (Driver)', aliases: ['school driver', 'driver', 'ramesh'] }, { id: 'p-bescom', name: 'BESCOM', aliases: ['electricity board'] }];
export const ACCOUNTS = [{ id: 'acc-sbi', name: 'SBI Current', campus: 'main', active: true, balance_paise: 24450000 }, { id: 'acc-hdfc', name: 'HDFC Savings', campus: 'north', active: true, balance_paise: 9400000 }, { id: 'acc-cash-main', name: 'Cash · BNR Main', campus: 'main', active: true, balance_paise: 1100000 }];
export const HEADS = [{ id: 'h-fuel', name: 'Transport › Fuel' }, { id: 'h-elec', name: 'Electricity' }, { id: 'h-maint', name: 'Maintenance' }];

export const SCHOOL_POLICY = {
  timezone: 'Asia/Kolkata',
  readRequiresPlan: false,          // READ answers instantly (Edition 4 fix F4)
  bulkMessageThreshold: 50,         // ≥ 50 recipients → APPROVE class
  dualControl: [],                  // e.g. ['update_transaction'] → Super Admin also needs a second admin/principal
  previewTtlMs: 15 * 60 * 1000, planTtlMs: 30 * 60 * 1000, stuckRunMs: 5 * 60 * 1000,
  enabledModules: ['core', 'reports', 'results', 'admissions', 'finance', 'communication', 'transport', 'attendance', 'lms', 'exams', 'automation', 'hr', 'timetable', 'library', 'students', 'certificates'],
};

// Families per class (both campuses) — used by Document Studio audiences. Classes 1–10 = 1,186 families.
export const ENROLMENT = { g1: [82, 48], g2: [80, 50], g3: [84, 46], g4: [78, 51], g5: [81, 49], g6: [73, 37], g7: [69, 42], g8: [70, 38], g9: [72, 41], g10: [65, 30] };

// Class 9-A (BNR Main) roster for attendance. Roll numbers are what teachers say aloud.
const N9 = ['Aarav Sharma', 'Ananya Rao', 'Arjun Nair', 'Diya Iyer', 'Ishaan Gupta', 'Kavya Reddy', 'Krishna Menon', 'Meera Pillai', 'Nikhil Joshi', 'Pooja Hegde',
  'Rahul Verma', 'Riya Kulkarni', 'Rohan Das', 'Saanvi Patel', 'Sahil Khan', 'Sneha Bhat', 'Tanvi Shetty', 'Varun Prasad', 'Vihaan Mehta', 'Zara Ali',
  'Aditi Kamath', 'Dev Malhotra', 'Farhan Shaikh', 'Gauri Desai', 'Harsh Agarwal', 'Ira Banerjee', 'Kabir Singh', 'Lavanya Gowda', 'Manav Jain', 'Nisha Thomas'];
export const ROSTER_9A = N9.map((name, i) => ({ id: `s9a-${i + 1}`, roll: i + 1, name, guardian_phone: `97${String(40000000 + i)}` }));
export const TODAY_ATTENDANCE_MARKED = new Set();
export const UNMATCHED_UPI = [{ utr: '431266790012', amount_paise: 1250000, at: '2026-11-16T10:12:00Z' }, { utr: '431266791880', amount_paise: 800000, at: '2026-11-16T12:40:00Z' }, { utr: '431266795541', amount_paise: 1500000, at: '2026-11-16T15:05:00Z' }];

// Published admissions content (what a website visitor may see). Annual tuition in ₹, seats for 2027-28.
export const ADMISSIONS = {
  year: '2027-28', grades: Array.from({ length: 10 }, (_, i) => ({ grade: `Class ${i + 1}`, tuition: 62000 + i * 4500, admission_fee: 15000, seats: { main: [6, 4, 9, 3, 5, 2, 7, 0, 4, 1][i], north: [8, 5, 3, 6, 2, 4, 1, 3, 0, 2][i] } })),
  process: ['Submit an enquiry (online or at the office)', 'Campus visit and interaction (Classes 1–2: parent meeting; Classes 3–10: short assessment)', 'Offer letter within 3 working days', 'Pay the admission fee to confirm the seat', 'Submit documents and receive the student login'],
  documents: ['Birth certificate', 'Transfer certificate (Class 2 and above)', 'Previous report card', 'Aadhaar or APAAR ID of the child', '2 passport photos', 'Address proof of a parent'],
  visit_slots: ['Mon–Fri 10:00–12:00', 'Sat 10:00–13:00'],
  contact: { phone: '+91 80 4000 1234', email: 'admissions@bnrschool.example' },
};
