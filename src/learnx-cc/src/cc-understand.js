// LearnX AI Command Centre · understanding.
// Turns what a person types or says — one word, a short form, a typo, Hinglish or Nigerian English, or a full sentence —
// into a command name plus arguments, using the school's own names (classes, pupils, subjects) from the store.
// Deterministic: the same words always give the same result, so it can be tested and trusted.

const SHORT = { yday: 'yesterday', ytd: 'yesterday', tmrw: 'tomorrow', tmr: 'tomorrow', tdy: 'today', amt: 'amount', attnd: 'attendance', attd: 'attendance', rcpt: 'receipt',
  avg: 'average', msg: 'message', pls: '', plz: '', govt: 'government', maths: 'mathematics', math: 'mathematics', eng: 'english', bsc: 'basic science', '1st': 'first', '2nd': 'second', '3rd': 'third',
  rc: 'report cards', reportcard: 'report card', reportcards: 'report cards', 'report-cards': 'report cards', closeterm: 'close term', endterm: 'end of term', closeday: 'close the day', dayend: 'end of day', ca: 'ca' };
const HINGLISH = [[/\baaj\b/g, 'today'], [/\bkal\b(?=.*\b(tha|thi|the|hua|hui|aaya|aayi|aaye|gaya|gayi|diya|kiya|mila)\b)/g, 'yesterday'], [/\bkal\b/g, 'tomorrow'],
  [/\bkitna\b|\bkitni\b|\bkitne\b/g, 'how much'], [/\bkharcha\b|\bkharche\b/g, 'expenses'], [/\bbaaki\b|\bbaki\b/g, 'dues'], [/\bbachche\b|\bbacche\b|\bbaccha\b/g, 'students'],
  [/\bchutti\b/g, 'leave'], [/\bdikhao\b|\bbatao\b/g, 'show'], [/\bsabse zyada\b/g, 'highest'], [/\bfees? jama\b/g, 'collect fee'], [/\bgair ?haazir\b|\babsent hai\b/g, 'absent']];
const POLITE = /^(please|pls|kindly|can you|could you|would you|i want to|i want|i need to|i need|i would like to|help me|let'?s|abeg|oya|biko)\s+/;
const VOCAB = 'student teacher class section staff grade house route girls boys pupils department enquiry voucher message today yesterday tomorrow collection collected payment receipt expense expenses attendance absent absentees present defaulters outstanding balance statement report cards broadsheet cumulative termly session result results position remark remarks publish generate structure formats subjects mathematics english science teacher parents message reminder reminders summary dashboard enquiry admission history audit structure calendar complete assignment examination exam scores components grading transfer cheque'.split(' ');

function dist(a, b) { // Damerau–Levenshtein (optimal string alignment)
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/** Clean the words; return the clean text and what was changed (shown to the person). */
export function normalize(raw, extraWords = []) {
  let t = ` ${String(raw ?? '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()} `;
  const corrections = []; let hinglish = false;
  for (const [re, to] of HINGLISH) if (re.test(t)) { hinglish = true; t = t.replace(re, to); }
  t = t.trim().replace(POLITE, '').replace(POLITE, '');
  const keep = new Set([...VOCAB, ...extraWords.map(w => w.toLowerCase())]);
  t = t.split(' ').map(w => {
    const bare = w.replace(/[^a-z0-9'-]/g, ''); if (!bare) return w;
    if (SHORT[bare] !== undefined) { if (SHORT[bare] && SHORT[bare] !== bare) corrections.push([bare, SHORT[bare]]); return w.replace(bare, SHORT[bare]); }
    if (bare.length < 5 || keep.has(bare) || /\d/.test(bare) || keep.has(bare.replace(/(es|s)$/, '')) || keep.has(bare.replace(/ies$/, 'y'))) return w;
    let best = null; for (const v of keep) { if (v[0] !== bare[0] || Math.abs(v.length - bare.length) > 2) continue; const k = dist(bare, v); if (k <= (bare.length >= 10 ? 2 : 1) && (!best || k < best[1])) best = [v, k]; }
    if (best && best[0] !== bare) { corrections.push([bare, best[0]]); return w.replace(bare, best[0]); }
    return w;
  }).join(' ').replace(/\s+/g, ' ').trim();
  return { text: t, corrections, hinglish };
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const iso = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const DATE_RE = /(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(20\d\d)/;
const toIso = m => `${m[3]}-${String(MONTHS[m[2]]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;

/** Period words → { from, to, label }. */
export function periodOf(t, today) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const monthStart = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}-01`; const monthEnd = (yy, mm) => iso(new Date(Date.UTC(yy, mm, 0)));
  const dow = new Date(today + 'T00:00:00Z').getUTCDay() || 7; const monday = addDays(today, 1 - dow);
  if (/\byesterday\b/.test(t)) { const d = addDays(today, -1); return { from: d, to: d, label: 'yesterday' }; }
  if (/\blast week\b/.test(t)) return { from: addDays(monday, -7), to: addDays(monday, -1), label: 'last week' };
  if (/\bthis week\b|\bweek\b/.test(t)) return { from: monday, to: today, label: 'this week' };
  if (/\blast month\b/.test(t)) { const mm = m === 1 ? 12 : m - 1, yy = m === 1 ? y - 1 : y; return { from: monthStart(yy, mm), to: monthEnd(yy, mm), label: 'last month' }; }
  if (/\bthis month\b|\bmonth\b|\bmtd\b/.test(t)) return { from: monthStart(y, m), to: today, label: 'this month' };
  if (/\bthis term\b|\bterm to date\b|\bso far\b|\bterm\b(?! (begins|ends|dates))/.test(t) && !/(first|second|third) term/.test(t)) return { from: addDays(today, -40), to: today, label: 'this term so far' };
  const one = t.match(DATE_RE); if (one) { const d = toIso(one); return { from: d, to: d, label: d }; }
  if (/\btoday\b/.test(t)) return { from: today, to: today, label: 'today' };
  return null;
}

/** Everything the commands might need, found in the words. lex = { classes, students, subjects } from the store. */
export function entities(t, raw, lex, today) {
  const e = {};
  const money = t.match(/(?:₦|ngn|n|rs\.?|₹|inr)?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k|thousand|lakh|m|million)?\b/g);
  const amt = t.replace(/20\d\d\/20\d\d|\d{1,2}(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+20\d\d|\b(jss|sss|kg|primary|nursery|pry)\s*\d(-[a-z]+)?|\b(ca|ca1|ca2)\b|\bterm\s*\d/g, ' ').match(/(?:₦|rs\.?\s?|₹|\bn)?\s?(\d{1,3}(?:,\d{3})+|\d{3,}(?:\.\d+)?|\d+(?:\.\d+)?\s?(?:k|thousand|lakh|million)\b)/);
  void money;
  if (amt) { let v = amt[0].replace(/[^\d.kthousandlakmilon]/g, ''); let n = parseFloat(v.replace(/[a-z]/g, '')); if (/k|thousand/.test(v)) n *= 1000; if (/lakh/.test(v)) n *= 100000; if (/million/.test(v)) n *= 1e6; e.amount = Math.round(n); }
  const mode = t.match(/\b(cash|transfer|bank transfer|pos|card|cheque|check|upi|online)\b/); if (mode) e.mode = { cash: 'Cash', transfer: 'Transfer', 'bank transfer': 'Transfer', pos: 'POS', card: 'POS', cheque: 'Cheque', check: 'Cheque', upi: 'UPI', online: 'Transfer' }[mode[1]];
  const p = periodOf(t, today); if (p) e.period = p;
  // class: "kg 1", "kg1 gold", "jss 1-a", "jss1a", "primary 4-a"
  for (const c of lex.classes) {
    const arm = c.arm.toLowerCase(), base = c.name.toLowerCase(); const armOnly = arm.replace(base, '').replace(/^[-\s]+/, '');
    const reArm = new RegExp(`\\b${base.replace(' ', '\\s*')}\\s*-?\\s*${armOnly}\\b`); const reBase = new RegExp(`\\b${base.replace(' ', '\\s*')}\\b(?!\\s*\\d)`);
    if (reArm.test(t)) { e.classId = c.id; break; }
    if (!e.classId && reBase.test(t) && lex.classes.filter(x => x.name.toLowerCase() === base).length === 1) e.classId = c.id;
  }
  const newClass = raw.match(/\b(creche|nursery\s*\d|kg\s*\d|primary\s*\d|pry\s*\d|jss\s*\d|sss\s*\d)\s*-?\s*([a-z]+)?\b/i);
  if (newClass) { e.className = newClass[1].replace(/\s*(\d)/, ' $1').replace(/^pry/i, 'Primary').replace(/^\w/, c => c.toUpperCase()).replace(/^(Kg|Jss|Sss)/i, s => s.toUpperCase()); if (newClass[2] && !/^(with|and|for|to|class|term|first|second|third|report|scores?|the|exam|test|ca\d?)$/i.test(newClass[2])) e.armName = newClass[2].length <= 2 ? newClass[2].toUpperCase() : newClass[2][0].toUpperCase() + newClass[2].slice(1).toLowerCase(); }
  // pupil: full name, or a first/last name that is unique
  const names = lex.students.map(s => ({ ...s, l: s.name.toLowerCase() }));
  const fulls = names.filter(s => t.includes(s.l)).sort((a, b) => b.l.length - a.l.length); const full = fulls[0];
  const same = full ? fulls.filter(s => s.l === full.l) : [];
  if (same.length > 1) { e.studentName = full.name; e.studentChoices = same.slice(0, 8).map(s => ({ id: s.id, name: `${s.name} · ${s.arm ?? ''}`.replace(/ · $/, ''), classId: s.classId })); }
  else if (full) { e.studentId = full.id; e.studentName = full.name; }
  else { const words = t.split(/[^a-z]+/).filter(w => w.length >= 3); for (const w of words) { const hit = names.filter(s => s.l.split(' ').includes(w)); if (hit.length === 1 && !VOCAB.includes(w)) { e.studentId = hit[0].id; e.studentName = hit[0].name; break; } if (hit.length > 1 && !e.studentChoices && !VOCAB.includes(w)) e.studentChoices = hit.slice(0, 6).map(s => ({ id: s.id, name: s.name })); } }
  const term = t.match(/\b(first|second|third)\s+term\b|\bterm\s*([123])(?!\d)/); if (term) e.term = term[1] ? { first: 1, second: 2, third: 3 }[term[1]] : Number(term[2]);
  const ses = t.match(/(20\d\d)\s*\/\s*(20\d\d)/); if (ses) e.session = `${ses[1]}/${ses[2]}`;
  if (/cumulative|end[- ]of[- ]session|session report|all three terms|promotion/.test(t)) e.kind = 'cumulative'; else if (/\btermly\b|term only|this term only/.test(t)) e.kind = 'termly';
  const comp = t.match(/\b(test|assignment|exam|examination|ca1|ca2|ca 1|ca 2|first ca|second ca|1st ca|2nd ca|ca)\b/); if (comp) e.component = { test: 'test', assignment: 'assignment', exam: 'exam', examination: 'exam', ca1: 'ca1', 'ca 1': 'ca1', 'first ca': 'ca1', '1st ca': 'ca1', ca2: 'ca2', 'ca 2': 'ca2', 'second ca': 'ca2', '2nd ca': 'ca2', ca: 'ca' }[comp[1]];
  const subj = lex.subjects.map(s => ({ ...s, l: s.name.toLowerCase() })).find(s => t.includes(s.l) || t.includes(s.l.split(' ')[0]) && s.l.split(' ')[0].length >= 5);
  if (subj) e.subject = subj.name;
  // "Name 44, Name 51" score lists
  const pairs = [...raw.matchAll(/([A-Z][a-z'-]+(?:\s[A-Z][a-z'-]+){0,2})\s*[:=-]?\s*(\d{1,3}(?:\.\d)?|ABS|abs)\b/g)].map(m => ({ name: m[1], score: /abs/i.test(m[2]) ? 'ABS' : Number(m[2]) }))
    .filter(x => !/^(Term|Class|Primary|Jss|JSS|Sss|SSS|KG|Nursery|Exam|Test|Assignment|Mathematics|English|Ca)$/.test(x.name.split(' ')[0]));
  if (pairs.length) e.scores = pairs;
  const dates = []; let rest = t; let m; const re = new RegExp(DATE_RE.source, 'g'); while ((m = re.exec(t))) dates.push({ at: m.index, iso: toIso(m) }); void rest;
  if (dates.length) e.dates = dates;
  const days = t.match(/(\d{2,3})\s*days\b|days (?:school )?opened\b.*?(?:to|is|=|:|as)\s*(\d{2,3})\b/); if (days) e.days = Number(days[1] ?? days[2]);
  const teacher = raw.match(/(?:class teacher|form teacher|teacher)\s*(?:is|:|=)?\s*((?:Mr|Mrs|Miss|Ms|Dr)\.?\s+[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/); if (teacher) e.teacher = teacher[1].replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?/, '$1.');
  const pupils = raw.match(/(?:pupils?|students?|children)\s*(?::|are|-)?\s+([A-Z].+)$/); if (pupils) { const list = pupils[1].split(/\s*,\s*|\s+and\s+/).map(x => x.replace(/[.;]+$/, '').trim()).filter(x => /^[A-Z][a-z'-]+(\s[A-Z][a-z'-]+){1,2}$/.test(x)); if (list.length) e.pupils = list; }
  const after = raw.match(/:\s*(.{3,})$/); if (after) e.text = after[1].trim();
  const bands = [...raw.matchAll(/\b([A-F][1-9]?)\s*(?:=|:|from|≥|>=|-)?\s*(\d{1,3})\s*%?(?=\s*(?:,|;|\band\b|$|\s+[A-F]\b))/g)].map(x => ({ grade: x[1], min: Number(x[2]) }));
  if (bands.length >= 3 && /grad|scale/.test(t)) e.bands = bands;
  const pct = t.match(/\b(\d{2})\s*\/\s*(\d{2})\b/); if (pct && Number(pct[1]) + Number(pct[2]) === 100) e.split = [Number(pct[1]), Number(pct[2])];
  const phone = raw.match(/(\+?\d[\d\s-]{8,}\d)/); if (phone && !e.scores) e.phone = phone[1].replace(/\s+/g, ' ');
  return e;
}

/**
 * Pick the command. COMMANDS carry { words: [single-word shortcuts], match: [[regex, weight]], not?: regex }.
 * A single word goes straight to its shortcut; a sentence is scored. Returns candidates best first.
 */
export function rankCommands(t, commands) {
  const one = t.replace(/[^a-z0-9 ]/g, '').trim();
  const scored = [];
  for (const c of commands) {
    let s = 0;
    if (c.words?.includes(one)) s += 100;
    for (const [re, w] of c.match ?? []) if (re.test(t)) s += w;
    if (c.not?.test(t)) s -= 50;
    if (s > 0) scored.push({ name: c.name, score: s });
  }
  return scored.sort((a, b) => b.score - a.score);
}
