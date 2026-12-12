// Nigerian school demo tenant for Report Card Studio.
// "Bright Heritage Nursery & Primary School, Ibadan" is FICTIONAL. Student "Tobi Adeyemi" carries exactly the scores,
// attendance and domain ratings of the sample report cards supplied by the LearnX Africa sales team (name, school, photo and
// branding replaced for privacy), so the demo shows LearnX reproducing a real Nigerian school's First, Second and Third
// Term cards to the decimal: 69.40 / B3, 75.00 / A1, 73.87 / B2.

export const NG_SCHOOL = {
  id: 'ngb', name: 'Bright Heritage Nursery & Primary School', short: 'Bright Heritage', address: 'Off Ring Road, Challenge, Ibadan, Oyo State',
  motto: 'Learning with Integrity', phone: '+234 803 000 0000', email: 'info@brightheritage.example', country: 'NG', currency: '₦',
  head: 'Mrs. Funmilayo Adebayo', theme: '#12A834',
};

/** Nigerian structure for primary and secondary schools (Early Childhood, Basic Education, Senior Secondary). */
export const NG_LEVELS = [
  { group: 'Early Childhood', note: 'Pre-primary', classes: ['Creche', 'Nursery 1', 'Nursery 2', 'KG 1', 'KG 2'] },
  { group: 'Primary', note: 'Basic Education, lower and middle basic', classes: ['Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6'] },
  { group: 'Junior Secondary', note: 'Basic Education, upper basic (BECE at JSS 3)', classes: ['JSS 1', 'JSS 2', 'JSS 3'] },
  { group: 'Senior Secondary', note: 'WASSCE / NECO SSCE at SSS 3', classes: ['SSS 1', 'SSS 2', 'SSS 3'] },
];
export const NEXT_CLASS = Object.fromEntries(NG_LEVELS.flatMap(l => l.classes).map((c, i, a) => [c, a[i + 1] ?? 'Graduated']));

export const NG_TERMS = {
  '2025/2026': {
    1: { name: 'First Term', start: '2025-09-15', end: '2025-12-12', days_opened: 122, next_term_begins: '2026-01-05', issue_date: '2025-12-12' },
    2: { name: 'Second Term', start: '2026-01-05', end: '2026-04-02', days_opened: 112, next_term_begins: '2026-04-27', issue_date: '2026-04-02' },
    3: { name: 'Third Term', start: '2026-04-27', end: '2026-07-24', days_opened: 126, next_term_begins: '2026-09-14', issue_date: '2026-07-24' },
  },
  '2026/2027': {
    1: { name: 'First Term', start: '2026-09-14', end: '2026-12-11', days_opened: 61, next_term_begins: '2027-01-04', issue_date: '2026-12-11' },
    2: { name: 'Second Term', start: '2027-01-04', end: '2027-04-01', days_opened: null, next_term_begins: null, issue_date: null },
    3: { name: 'Third Term', start: '2027-04-26', end: '2027-07-23', days_opened: null, next_term_begins: null, issue_date: null },
  },
};

const KG_SUBJECTS = [['eng', 'English Language'], ['mth', 'Mathematics'], ['bib', 'Bible Knowledge'], ['soc', 'Social Habit'], ['bsc', 'Basic Science'],
  ['spt', 'Speech Training'], ['hlh', 'Health Habit'], ['rhy', 'Rhymes'], ['phe', 'Physical Health Education'], ['col', 'Colouring']].map(([id, name]) => ({ id, name }));
const JSS_SUBJECTS = [['eng', 'English Studies'], ['mth', 'Mathematics'], ['bsc', 'Basic Science'], ['btc', 'Basic Technology'], ['sst', 'Social Studies'],
  ['civ', 'Civic Education'], ['bus', 'Business Studies'], ['cmp', 'Computer Studies'], ['yor', 'Yoruba Language']].map(([id, name]) => ({ id, name }));

// ── Deterministic generator (same data on every run) ──────────────────────────────────────────────────────────
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
let R = rng(20251215);
const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** n integer totals whose mean is exactly `avg` (pairs of ± offsets), clamped away from the edges. */
function totalsAround(avg, n, spread = 10) { const half = []; for (let i = 0; i < n / 2; i++) half.push(ri(0, spread)); return shuffle([...half.map(d => avg + d), ...half.map(d => avg - d)]); }
const splitTAE = t => { const test = Math.min(30, Math.round(t * 0.18)); const assignment = Math.min(20, Math.round(t * 0.12)); return { test, assignment, exam: t - test - assignment }; };
const split40_60 = t => { const ca1 = Math.min(20, Math.round(t * 0.2)); const ca2 = Math.max(0, Math.min(20, Math.round(t * 0.2) + ri(-1, 1))); return { ca1, ca2, exam: t - ca1 - ca2 }; };

const KG_NAMES = ['Adaeze Okonkwo', 'Ibrahim Musa', 'Chidinma Eze', 'Oluwaseun Bakare', 'Fatima Bello', 'Emeka Nwosu', 'Zainab Abubakar', 'Chukwuemeka Obi', 'Funke Ajayi', 'Yusuf Danjuma',
  'Ngozi Uche', 'Ayomide Ogunleye', 'Halima Sani', 'Kelechi Onyeka', 'Bisola Ogundipe', 'Musa Garba', 'Ifeoma Okeke', 'Damilare Afolabi', 'Amina Lawal', 'Obinna Chukwu', 'Precious Etim', 'Samuel Okoro', 'Grace Akpan', 'Toluwani Fashola'];
const JSS_NAMES = ['Abdullahi Yakubu', 'Blessing Okafor', 'Chiamaka Nnadi', 'David Oyelaran', 'Esther Bassey', 'Farouk Aliyu', 'Gift Ekanem', 'Hassan Idris', 'Ijeoma Anyanwu', 'Joseph Adewale',
  'Kemi Olatunji', 'Lukman Salami', 'Mercy Johnson', 'Nnamdi Eze', 'Opeyemi Alade', 'Peace Udoh', 'Rasheed Bello', 'Sade Akinola', 'Tunde Ogunbiyi', 'Uchenna Nwachukwu'];

// ── The sample student: scores exactly as on the supplied First, Second and Third Term cards ───────────────────
const T = (test, assignment, exam) => ({ test, assignment, exam });
const SAMPLE = {
  1: { eng: T(5, 3, 38), mth: T(6, 4, 27), bib: T(7, 5, 55), soc: T(10, 8, 61), bsc: T(15, 10, 67), spt: T(12, 5, 65), hlh: T(16, 5, 63), rhy: T(10, 5, 56), phe: T(26, 10, 34), col: T(10, 6, 50) },
  2: { eng: T(6, 10, 51), mth: T(8, 10, 49), bib: T(10, 13, 47), soc: T(10, 15, 60), bsc: T(8, 12, 55), spt: T(8, 12, 70), hlh: T(5, 10, 54), rhy: T(10, 15, 60), phe: T(10, 15, 50), col: T(6, 10, 51) },
  3: { eng: T(8, 10, 55), mth: T(10, 10, 70), bib: T(5, 10, 35), soc: T(9, 10, 57), bsc: T(10, 10, 56), spt: T(10, 17, 53), hlh: T(8, 10, 70), rhy: T(10, 14, 60), phe: T(10, 20, 60), col: T(10, 15, 40) },
};
const SAMPLE_DOMAINS = {
  1: { affective: { honesty: 3, leadership: 2, punctuality: 5, cleanliness: 4, attentiveness: 3 }, psychomotor: { maturity: 2, attendance: 5, politeness: 3 } },
  2: { affective: { honesty: 4, leadership: 4, punctuality: 2, cleanliness: 3, attentiveness: 1 }, psychomotor: { maturity: 3, attendance: 3, politeness: 3 } },
  3: { affective: { honesty: 4, leadership: 3, punctuality: 2, cleanliness: 2, attentiveness: 4 }, psychomotor: { maturity: 3, attendance: 2, politeness: 2 } },
};
const SAMPLE_PRESENT = { 1: 118, 2: 108, 3: 124 };

export const AFFECTIVE = [['honesty', 'Honesty'], ['leadership', 'Leadership'], ['punctuality', 'Punctuality'], ['cleanliness', 'Cleanliness'], ['attentiveness', 'Attentiveness']];
export const PSYCHOMOTOR = [['maturity', 'Maturity'], ['attendance', 'Attendance'], ['politeness', 'Politeness']];

function buildKG() {
  const students = [{ id: 'BH93168', name: 'Tobi Adeyemi', gender: 'Male', dob: '2021-03-14', arm: 'KG 1-Gold', sample: true },
    ...KG_NAMES.map((name, i) => ({ id: `BH9${String(3200 + i * 7)}`, name, gender: /Adaeze|Chidinma|Fatima|Zainab|Funke|Ngozi|Ayomide|Halima|Bisola|Ifeoma|Amina|Precious|Grace|Toluwani/.test(name) ? 'Female' : 'Male', dob: `2021-${String(ri(1, 12)).padStart(2, '0')}-${String(ri(1, 28)).padStart(2, '0')}`, arm: 'KG 1-Gold' }))];
  // First-term targets: 16 classmates above the sample student's 69.40 % (so he is 17th), 8 below; two share 80 to show tied positions.
  const above = shuffle([80, 80, 72, 73, 74, 75, 76, 77, 78, 81, 82, 83, 84, 85, 86, 79]);
  const below = shuffle([48, 52, 55, 58, 61, 63, 65, 67]);
  const t1Target = Object.fromEntries(students.slice(1).map((s, i) => [s.id, i < 16 ? above[i] : below[i - 16]]));
  const scores = { 1: {}, 2: {}, 3: {} }; const domains = { 1: {}, 2: {}, 3: {} }; const present = { 1: {}, 2: {}, 3: {} };
  for (const term of [1, 2, 3]) {
    for (const s of students) {
      if (s.sample) { scores[term][s.id] = structuredClone(SAMPLE[term]); domains[term][s.id] = structuredClone(SAMPLE_DOMAINS[term]); present[term][s.id] = SAMPLE_PRESENT[term]; continue; }
      const target = Math.max(45, Math.min(86, t1Target[s.id] + (term === 1 ? 0 : ri(-7, 7))));
      const totals = totalsAround(target, 10);
      scores[term][s.id] = Object.fromEntries(KG_SUBJECTS.map((sub, k) => [sub.id, splitTAE(totals[k])]));
      domains[term][s.id] = { affective: Object.fromEntries(AFFECTIVE.map(([k]) => [k, ri(2, 5)])), psychomotor: Object.fromEntries(PSYCHOMOTOR.map(([k]) => [k, ri(2, 5)])) };
      present[term][s.id] = NG_TERMS['2025/2026'][term].days_opened - ri(0, 9);
    }
  }
  return { id: 'kg1-gold', name: 'KG 1', arm: 'KG 1-Gold', level: 'Early Childhood', session: '2025/2026', teacher: 'Mrs. Bisi Okoro', preset: 'ng-sample-tae', subjects: KG_SUBJECTS, students,
    scores: { '2025/2026': scores }, domains: { '2025/2026': domains }, present: { '2025/2026': present }, remarks: { '2025/2026': { 1: {}, 2: {}, 3: {} } } };
}

function buildJSS() {
  const students = JSS_NAMES.map((name, i) => ({ id: `BHJ${String(4100 + i * 3)}`, name, gender: /Blessing|Chiamaka|Esther|Gift|Ijeoma|Kemi|Mercy|Opeyemi|Peace|Sade/.test(name) ? 'Female' : 'Male', dob: `2014-${String(ri(1, 12)).padStart(2, '0')}-${String(ri(1, 28)).padStart(2, '0')}`, arm: 'JSS 1-A' }));
  const scores = {}; const domains = {}; const present = {};
  for (const s of students) {
    const totals = totalsAround(ri(42, 84), 10).slice(0, 9);
    scores[s.id] = Object.fromEntries(JSS_SUBJECTS.map((sub, k) => [sub.id, split40_60(Math.max(25, Math.min(96, totals[k])))]));
    // Work in progress, as on a real school day: Mathematics exam not entered yet; two Yoruba CA2 scores missing.
    delete scores[s.id].mth.exam;
    domains[s.id] = { affective: Object.fromEntries(AFFECTIVE.map(([k]) => [k, ri(2, 5)])), psychomotor: Object.fromEntries(PSYCHOMOTOR.map(([k]) => [k, ri(2, 5)])) };
    present[s.id] = 61 - ri(0, 6);
  }
  delete scores[students[3].id].yor.ca2; delete scores[students[11].id].yor.ca2;
  return { id: 'jss1-a', name: 'JSS 1', arm: 'JSS 1-A', level: 'Junior Secondary', session: '2026/2027', teacher: 'Mr. Emeka Obi', preset: 'ng-jss-40-60', subjects: JSS_SUBJECTS, students,
    scores: { '2026/2027': { 1: scores, 2: {}, 3: {} } }, domains: { '2026/2027': { 1: domains, 2: {}, 3: {} } }, present: { '2026/2027': { 1: present, 2: {}, 3: {} } }, remarks: { '2026/2027': { 1: {}, 2: {}, 3: {} } } };
}

/** Mathematics exam scores the JSS 1-A teacher will "enter" in the demo (out of 60), keyed by student name. */
export const JSS_MATH_EXAM_TO_ENTER = Object.fromEntries(JSS_NAMES.map((n, i) => [n, [44, 51, 38, 29, 47, 55, 33, 41, 58, 36, 49, 27, 52, 45, 39, 50, 31, 43, 54, 40][i]]));

export function buildNgClasses() { R = rng(20251215); const kg = buildKG(); R = rng(20261005); return [kg, buildJSS()]; }
