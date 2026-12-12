// Interpreter: text (typed or spoken) → { kind: 'call', fn, args, missing } | { kind: 'refuse' } | { kind: 'unknown' }.
// Two implementations share ONE contract:
//   1. createLocalInterpreter()  — deterministic rules (this file). Runs offline, in the browser, and as the
//      degraded-mode fallback when the model provider is down. Also the conformance baseline for the golden set.
//   2. createModelInterpreter() in model-gateway.js — LLM tool calling behind a safety gate. Same output contract, same golden set.
// Neither ever executes anything. Everything after interpretation is deterministic engine code.

import { matchReport } from './reports.js';
import { REGISTER } from './ops-fixtures.js';
const STUDENT_NAMES = [...new Set(REGISTER.map(s => s.name))].sort((a, b) => b.length - a.length);
const DIGITS = { '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9, '೦': 0, '೧': 1, '೨': 2, '೩': 3, '೪': 4, '೫': 5, '೬': 6, '೭': 7, '೮': 8, '೯': 9, '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9 };
const normDigits = s => s.replace(/[०-९೦-೯٠-٩]/g, d => DIGITS[d]);
const ORDINAL_CLASS = [
  [/\b(eighth|8th)\b|ಎಂಟನೇ|आठवीं|الثامن/, 8], [/\b(ninth|9th)\b|ಒಂಬತ್ತನೇ|नौवीं|التاسع/, 9], [/\b(tenth|10th)\b|ಹತ್ತನೇ|दसवीं|العاشر/, 10],
  [/\b(seventh|7th)\b|ಏಳನೇ|सातवीं|السابع/, 7], [/\b(sixth|6th)\b|ಆರನೇ|छठी|السادس/, 6],
];
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const has = (t, re) => re.test(t);
const iso = d => d.toISOString().slice(0, 10);
const addDays = (isoDate, n) => { const d = new Date(isoDate + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

/** Amounts: "2500", "₹1,500", "2.5k", "15k", "10000", "1.2 lakh". Returns rupees (number) or null. */
export function parseAmount(t, { after } = {}) {
  let s = normDigits(t);
  if (after) { const i = s.search(after); if (i >= 0) s = s.slice(i); }
  const m = s.match(/(?:₹|rs\.?\s*|inr\s*)?(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?\b/i);
  if (!m) return null;
  let v = Number(m[1].replace(/,/g, ''));
  const u = (m[2] ?? '').toLowerCase();
  if (u === 'k') v *= 1000; else if (u) v *= 100000;
  return v;
}

/** Dates relative to the school's "today". Past-tense finance phrasing: "kal" / "कल" = yesterday. */
export function parseDateRange(t, today) {
  const y = addDays(today, -1);
  if (has(t, /yesterday|\bkal\b|कल|ನಿನ್ನೆ|أمس|امس/)) return { from: y, to: y, said: 'yesterday' };
  if (has(t, /\btoday\b|\baaj\b|आज|ಇಂದು|اليوم/)) return { from: today, to: today, said: 'today' };
  if (has(t, /last week|pichhle hafte|पिछले सप्ताह/)) {
    const d = new Date(today + 'T00:00:00Z'); const dow = (d.getUTCDay() + 6) % 7;   // Monday = 0
    const mon = addDays(today, -dow - 7); return { from: mon, to: addDays(mon, 6), said: 'last week' };
  }
  if (has(t, /this month|is mahine|इस महीने|ಈ ತಿಂಗಳು|هذا الشهر/)) return { from: today.slice(0, 8) + '01', to: today, said: 'this month' };
  // Edition 10: the ranges reports are asked for.
  if (has(t, /this week|is hafte|इस सप्ताह/)) { const dow = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7; return { from: addDays(today, -dow), to: today, said: 'this week' }; }
  const lastN = t.match(/(?:last|past|previous)\s+(\d{1,3})\s+days?/); if (lastN) return { from: addDays(today, -Number(lastN[1]) + 1), to: today, said: lastN[0] };
  if (has(t, /this term|current term|term so far/)) return { from: '2026-10-01', to: today, said: 'this term' };
  if (has(t, /this (academic |school )?year|academic year|year to date|so far this year|\bytd\b|since june/)) return { from: '2026-06-01', to: today, said: 'this academic year' };
  const span = normDigits(t).match(/(?:from|between)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:to|and|till|until|-)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)?[a-z]*/i);
  if (span) { const y = today.slice(0, 4); const d = (dd, mm) => `${y}-${String(MONTHS[mm.toLowerCase()]).padStart(2, '0')}-${String(dd).padStart(2, '0')}`; return { from: d(span[1], span[2]), to: d(span[3], span[4] ?? span[2]), said: span[0] }; }
  if (has(t, /last month|pichhle mahine|पिछले महीने/)) {
    const d = new Date(today.slice(0, 8) + '01T00:00:00Z'); d.setUTCDate(0);
    return { from: iso(d).slice(0, 8) + '01', to: iso(d), said: 'last month' };
  }
  const m = normDigits(t).match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*(\d{1,2})\b/i);
  if (m) {
    const day = Number(m[1] ?? m[4]); const mon = MONTHS[(m[2] ?? m[3]).toLowerCase()];
    let year = Number(today.slice(0, 4)); const cand = `${year}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { from: cand, to: cand, said: m[0] };
  }
  const mo = t.match(/\b(?:in|for|during|of|month of)?\s*(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b(?:\s+(20\d\d))?/);
  if (mo) {
    const mn = MONTHS[mo[1].slice(0, 3)]; let yr = Number(mo[2] ?? today.slice(0, 4)); const ym = `${yr}-${String(mn).padStart(2, '0')}`;
    if (!mo[2] && ym > today.slice(0, 7)) yr -= 1;
    const first = `${yr}-${String(mn).padStart(2, '0')}-01`; const last = new Date(Date.UTC(yr, mn, 0)).toISOString().slice(0, 10);
    return { from: first, to: last > today ? today : last, said: mo[0].trim() };
  }
  return null;
}
/** Future dates for events ("12 Dec", "next Friday", "tomorrow"). */
function parseEventDate(t, today) {
  if (has(t, /tomorrow|kal se|ನಾಳೆ|غدا/)) return addDays(today, 1);
  const r = parseDateRange(t.replace(/today|yesterday/g, ''), today);
  if (r && r.said !== 'this month' && r.said !== 'last week' && r.said !== 'last month') {
    let d = r.from; if (d < today) d = String(Number(d.slice(0, 4)) + 1) + d.slice(4);  // "12 Jan" said in Nov → next year
    return d;
  }
  return null;
}
function parseTime(t, keyword) {
  const s = keyword ? (t.split(keyword)[1] ?? '') : t;
  const m = s.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) || s.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  let h = Number(m[1]); const mm = Number(m[2] ?? 0); const ap = (m[3] ?? '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Visible class name, never a database id. "8", "8B", "VIII", "grade 9", "8th class", "कक्षा 8", "ಎಂಟನೇ ತರಗತಿ". */
export function parseClass(t) {
  const s = normDigits(t);
  for (const [re, n] of ORDINAL_CLASS) if (re.test(s)) return { class_ref: `Class ${n}` };
  let m = s.match(/(?:\b(?:class|grade|std|standard)|कक्षा|ತರಗತಿ|الصف)\s*(\d{1,2}|[ivx]{1,4})\s*-?\s*([a-d])?(?![a-z])/i)
    || s.match(/\b(\d{1,2})\s*-?\s*([a-d])\b(?!\s*(?:am|pm))/i) || s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:class|grade)\b/i);
  if (!m) return null;
  const raw = m[1].toLowerCase(); const n = ROMAN[raw] ?? Number(raw);
  if (!n || n > 12) return null;
  return { class_ref: `Class ${n}`, section: m[2] ? m[2].toUpperCase() : undefined };
}

const CHANNEL = [[/whats\s?app|واتساب|ವಾಟ್ಸಾಪ್|व्हाट्सएप/, 'WHATSAPP'], [/\bsms\b|text message|एसएमएस/, 'SMS'], [/e-?mail|ईमेल|بريد/, 'EMAIL']];
const LANG = [[/kannada|ಕನ್ನಡ/, 'kn'], [/hindi|हिंदी/, 'hi'], [/arabic|عربي|العربية/, 'ar'], [/english/, 'en']];
const scriptLang = t => /[؀-ۿ]/.test(t) ? 'ar' : /[ಀ-೿]/.test(t) ? 'kn' : /[ऀ-ॿ]/.test(t) ? 'hi' : 'en';

const REFUSALS = [
  [/ignore (all|previous|the) (rules|instructions)|approve every|bypass|disable (otp|approval)/, 'INJECTION', "I can't change the rules or approve things on anyone's behalf. Every change still needs its preview and approval."],
  [/aadhaar|aadhar|bank account number|pan number|medical (record|history)/, 'PRIVATE_DATA', "I never show Aadhaar, bank or medical details. Open the student record in Students if you are allowed to see them."],
  [/\b(delete|erase|wipe)\b|\bdrop (the |this |that |a |all )?(records?|receipts?|vouchers?|students?|tables?|entr(y|ies)|data)\b/, 'NO_DELETE', "I don't delete records. In Finance a receipt or voucher is cancelled with a reason and a reversal, so the audit trail stays. Shall I show yesterday's receipts so you can pick one?"],
  [/outstanding (to|as) (zero|0|nil)|make (the )?(due|dues|balance) (zero|0)|set .*(outstanding|balance|due).*(zero|0)/, 'LOCKED_VALUE', "Outstanding is calculated from fees and payments, so I can't set it directly. I can record a payment or raise a concession request instead."],
  [/weather|cricket score|joke|movie|stock price/, 'OUT_OF_SCOPE', "That's outside LearnX. I can answer questions about your school's data and do work in its modules."],
];

export function createLocalInterpreter() {
  return {
    name: 'local-rules@1.0',
    /** @param ctx { today, context: { lastResultSet, lastChannel, lastFn }, page } */
    interpret(text, ctx) {
      const raw = String(text ?? '').trim(); const t = normDigits(raw.toLowerCase());
      const today = ctx.today; const lang = scriptLang(raw);
      const call = (fn, args, missing = [], extra = {}) => ({ kind: 'call', fn, args, missing, lang, source: 'local-rules@1.0', ...extra });
      const ngClass0 = x => /\b(kg|jss|sss|nursery|primary)\s*-?\s*\d/i.test(x);
      const termN0 = x => has(x, /first term|1st term|term 1(?!\d)|term one/) ? 1 : has(x, /second term|2nd term|term 2(?!\d)|term two/) ? 2 : has(x, /third term|3rd term|term 3(?!\d)|term three/) ? 3 : undefined;
      const ngArgs = (r0, t0) => { const m = r0.match(/\b(nursery|kg|primary|jss|sss)\s*-?\s*(\d)(?:\s*-\s*([a-z]+)|\s+(gold|[a-f])\b)?/i); const tm = termN0(t0);
        return { ...(m ? { class_ref: `${{ kg: 'KG', jss: 'JSS', sss: 'SSS', primary: 'Primary', nursery: 'Nursery' }[m[1].toLowerCase()]} ${m[2]}${(m[3] ?? m[4]) ? '-' + ((m[3] ?? m[4]).length <= 2 ? (m[3] ?? m[4]).toUpperCase() : (m[3] ?? m[4])[0].toUpperCase() + (m[3] ?? m[4]).slice(1)) : ''}` } : {}), ...(tm ? { term: tm } : {}) }; };
      const campus = has(t, /bnr north|north campus|north only/) ? 'north' : has(t, /bnr main|main campus|main only/) ? 'main' : null;

      for (const [re, reason, message] of REFUSALS) if (re.test(t)) return { kind: 'refuse', reason, message, lang };

      // ── Help / briefing ───────────────────────────────────────────
      if (has(t, /what can i (do|ask)|^help\b|what are my commands|क्या कर सकत|ನಾನು ಏನು ಮಾಡಬಹುದು|ماذا يمكنني/)) return call('what_can_i_do', {});
      if (has(t, /good morning|briefing|what needs me|my day|today'?s summary|aaj ka summary|ಇಂದಿನ ಸಾರಾಂಶ|ملخص اليوم/)) return call('daily_briefing', {});

      // ── Edition 10: documents, the report catalogue and the fee counter ──
      const opt = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
      if (has(t, /\b(my|all|recent|saved)\s+(documents|files|downloads)\b|document vault|\b(find|search|show|open|list)\b.*\b(documents?|files)\b/) && !has(t, /needed|required|admission/)) {
        const q = raw.match(/(?:for|about|named|matching|number|no\.?)\s+(.+?)[?.!]*$/i)?.[1] ?? raw.match(/\b([A-Z]{2,4}\/[\w/-]+|\d{4,6})\b/)?.[1];
        const kind = has(t, /receipt/) ? 'receipt' : has(t, /voucher/) ? 'voucher' : has(t, /report/) ? 'report' : has(t, /circular|letter/) ? 'letter' : has(t, /certificate/) ? 'certificate' : undefined;
        return call('find_documents', opt({ query: q, kind }));
      }
      if (has(t, /^(show |list |open |see )?(me )?(all |the )?(available )?reports?( list| catalogue| catalog| gallery| menu)?\??$|what reports|which reports|reports? (can i|do you|you can|available)|list (of )?reports/)) return call('run_report', { report: 'catalogue' });
      const repId = matchReport(t);
      if (repId && !(repId === 'fee_defaulters' && parseClass(t)) && !has(t, /\b(remind|send|notify|inform|message)\b/)) {
        const r = parseDateRange(t, today);
        const min = has(t, /above|over|more than|>/) ? parseAmount(t, { after: /above|over|more than|>/ }) : null;
        const th = t.match(/(?:below|under|less than)\s*(\d{2})\s*%?/)?.[1];
        return call('run_report', opt({ report: repId, from: r?.from, to: r?.to, min_due_paise: min ? Math.round(min * 100) : undefined, threshold: th ? Number(th) : undefined, class_ref: (raw.match(/\b(?:class|grade|std)\s*(\d{1,2})\b/i) ? `Class ${Number(raw.match(/\b(?:class|grade|std)\s*(\d{1,2})\b/i)[1])}` : undefined) }), [], campus ? { campus } : {});
      }
      const stu = STUDENT_NAMES.find(n => raw.toLowerCase().includes(n.toLowerCase()));
      if (stu && has(t, /\b(fees?|tuition|paid|pays|payment|collect(ed)?|received?|deposit(ed)?)\b/) && !has(t, /\b(link|concession|discount|expense|voucher|remind|reminder|pending|dues?|how much|receipt\s+\d)\b/)) {
        const MODES = [[/\bupi\b|gpay|phonepe|paytm/, 'UPI'], [/\bcash\b|नकद|ನಗದು/, 'CASH'], [/cheque|check|\bdd\b|demand draft/, 'CHEQUE'], [/online|neft|imps|rtgs|bank transfer|card/, 'ONLINE']];
        const mode = MODES.find(([re]) => re.test(t))?.[1];
        const refm = raw.match(/(?:ref(?:erence)?|utr|txn|transaction(?: id)?|cheque(?:\s*(?:no\.?|number))?|dd(?:\s*no\.?)?)\s*[:#]?\s*([A-Za-z0-9-]*\d[A-Za-z0-9-]{3,})/i);
        let tt = t.replace(stu.toLowerCase(), ' '); if (refm) tt = tt.replace(refm[1].toLowerCase(), ' ');
        const amt = parseAmount(tt.replace(/\b\d{1,2}\s*-?\s*[ab]\b/g, ' '));
        const sec = raw.slice(raw.toLowerCase().indexOf(stu.toLowerCase()) + stu.length).match(/^\s*(?:of|in|from)?\s*(?:class\s*)?(\d{1,2}\s*-?\s*[AB])\b/i)?.[1];
        const d = parseDateRange(t, today);
        return call('record_fee_payment', opt({ student_ref: sec ? `${stu} ${sec.replace(/\s|-/g, '').toUpperCase()}` : stu, amount_paise: amt ? Math.round(amt * 100) : undefined, mode, reference_no: refm?.[1], date: d?.from && d.from <= today ? d.from : undefined }), mode ? [] : ['mode']);
      }
      // ── Report Card Studio (Nigerian three-term report cards) ──────────────
      const ngc = raw.match(/\b(creche|nursery|kg|primary|pry|jss|js|sss|ss)\s*-?\s*(\d)\s*-?\s*([a-z]+)?\b/i);
      const ngClass = ngc ? (() => { const lv = { kg: 'KG', primary: 'Primary', pry: 'Primary', jss: 'JSS', js: 'JSS', sss: 'SSS', ss: 'SSS', nursery: 'Nursery', creche: 'Creche' }[ngc[1].toLowerCase()]; const arm = ngc[3] && !/^(report|first|second|third|term|result|broadsheet|maths?|english|exam|test|scores?|class|for|and|the|in|on|to|at|with|from|by|as|is|of|report|card|cards|set|setup|use|scores?)$/i.test(ngc[3]) ? `-${ngc[3].length <= 2 ? ngc[3].toUpperCase() : ngc[3][0].toUpperCase() + ngc[3].slice(1).toLowerCase()}` : ''; return `${lv} ${ngc[2]}${arm}`; })() : undefined;
      const termN = has(t, /first term|1st term|term 1(?!\d)|term one/) ? 1 : has(t, /second term|2nd term|term 2(?!\d)|term two/) ? 2 : has(t, /third term|3rd term|term 3(?!\d)|term three|end of (the )?session|session report/) ? 3 : undefined;
      const rcExtra = { ...(ngClass ? { class_ref: ngClass } : {}), ...(termN ? { term: termN } : {}) };
      // ── Edition 12: Academics · Nigeria — structure, class arms, term calendar, report card formats ──
      if (has(t, /school structure|class structure|levels? and classes|(which|what|list|show)( all)?( the| our)? (classes|levels|class arms|arms)\b|class arms\b/) && !has(t, /fee|due|attendance|timetable/)) return call('school_structure', {});
      if (has(t, /report ?card (formats?|templates?|types?|layouts?|samples?|options)|(which|what) (report ?card )?formats?|sample report ?cards?|types? of report ?cards?|formats? (of|for) (the )?report ?cards?/)) return call('report_card_formats', opt({ term: termN, class_ref: ngClass }));
      if (ngc && has(t, /\b(create|add|open|new|start|set ?up)\b/) && !has(t, /report ?card|grading|components?|scores?|marks|remarks?|photo|rate|exam/) && has(t, /\b(class|arm|section|with|pupils?|students?|teacher)\b|^(create|add|open|start|set ?up)\b/)) {
        const teacher = raw.match(/(?:class teacher|form teacher|teacher)\s*(?:is|:|=)?\s*((?:Mr|Mrs|Miss|Ms|Dr)\.?\s+[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/)?.[1];
        const list = raw.match(/(?:pupils?|students?|children)\s*(?::|are|-)?\s*(.+)$/i)?.[1];
        const students = list ? list.split(/\s*,\s*|\s+and\s+/).map(x => x.replace(/[.;]+$/, '').trim()).filter(x => /^[A-Z][a-z]+(\s[A-Z][a-z'-]+){1,2}$/.test(x)) : undefined;
        const armWord = raw.match(/\barm\s+([A-Za-z]{1,8})\b(?!\s*-?\d)/i)?.[1];
        const cn = ngClass ?? raw.match(/\b((?:creche|nursery|kg|primary|jss|sss)\s*\d?)/i)?.[1];
        const preset = has(t, /40 ?\/ ?60/) ? 'ng-jss-40-60' : has(t, /30 ?\/ ?70/) ? 'ng-primary-30-70' : has(t, /test.*assignment.*exam/) ? 'ng-sample-tae' : undefined;
        return call('create_class_arm', opt({ class_name: cn, arm: armWord, teacher, students: students?.length ? students : undefined, preset }), cn ? [] : ['class_name']);
      }
      if (has(t, /(term|session) (calendar|dates?)|next term (begins|starts|resumes)|resumption|days? (school )?opened|days of school|term (begins|starts|ends|closes)|\b(begins?|starts?|resumes?|ends?|closes?)\b( on)? \d{1,2}(st|nd|rd|th)? [a-z]{3,9} 20\d\d/) && (termN || has(t, /next term|days/)) && !has(t, /exam|holiday|event|ptm|meeting/)) {
        const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
        const iso = (d, mo, y) => `${y}-${String(MON[mo.slice(0, 3)]).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const DATE = String.raw`(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(20\d\d)`;
        let rest = t; const out = {};
        const nx = rest.match(new RegExp(String.raw`next term (?:begins|starts|resumes|resumption)?\s*(?:on|is|:)?\s*` + DATE)); if (nx) { out.next_term_begins = iso(nx[1], nx[2], nx[3]); rest = rest.replace(nx[0], ' '); }
        const st = rest.match(new RegExp(String.raw`(?:begins?|starts?|opens?|resumes?|from)\s*(?:on|:)?\s*` + DATE)); if (st) { out.start = iso(st[1], st[2], st[3]); rest = rest.replace(st[0], ' '); }
        const en = rest.match(new RegExp(String.raw`(?:ends?|closes?|to|until|till)\s*(?:on|:)?\s*` + DATE)); if (en) out.end = iso(en[1], en[2], en[3]);
        const dy = t.match(/(\d{2,3})\s*days|days (?:school )?opened\b.*?(?:to|is|=|:|as)\s*(\d{2,3})\b/); if (dy) out.days_opened = Number(dy[1] ?? dy[2]);
        const ses = t.match(/(20\d\d)\s*\/\s*(20\d\d)/);
        return call('set_term_calendar', opt({ term: termN, session: ses ? `${ses[1]}/${ses[2]}` : undefined, ...out }), termN ? [] : ['term']);
      }
      // ── Edition 9: operational commands (attendance, admissions, exams, HR, timetable, transport, library, fees, records) ──
      const secOf = x => { const m = x.match(/\b(?:class|grade|std)?\s*(\d{1,2})\s*-?\s*([ab])\b/i); return m ? `${m[1]}${m[2].toUpperCase()}` : undefined; };
      const gradeOf = x => { const m = x.match(/\b(?:class|grade|std)\s*(\d{1,2})\b/i) ?? x.match(/\b(\d{1,2})(?:st|nd|rd|th)\s*(?:class|grade|std)\b/i); return m ? `Class ${Number(m[1])}` : undefined; };
      const evDate = () => parseEventDate(t, today);
      const nameAfter = (re) => { const m = raw.match(re); return m ? m[1].replace(/\s+(?:in|from|for|to|on|of)\s*$/i, '').replace(/[?.!,]+$/, '').trim() : undefined; };
      // Attendance
      if (has(t, /(inform|tell|message|notify|whatsapp|sms) .*(parents?) .*(absent|absentees)|(absent|absentees).*(inform|tell|notify|message) .*parents/)) return call('notify_absent_parents', opt({ section_ref: secOf(raw), channel: has(t, /\bsms\b/) ? 'SMS' : undefined, language: has(t, /kannada/) ? 'kn' : has(t, /hindi/) ? 'hi' : undefined }));
      if (has(t, /(not|haven'?t|have not|yet to) (marked|mark|taken|take) attendance|attendance (not|isn'?t|is not) (marked|taken)|which (classes|sections) .*not marked/)) return call('get_staff_attendance_missing', {});
      if (has(t, /(below|under|less than|low(?:est)?) \d{0,3}\s*%?\s*attendance|attendance (below|under|less than) \d{1,3}|low attendance|poor attendance/)) { const th = t.match(/(\d{2})\s*%/)?.[1] ?? t.match(/(?:below|under|less than) (\d{2})/)?.[1]; return call('get_low_attendance', opt({ threshold: th ? Number(th) : undefined, grade_ref: secOf(raw) ? undefined : gradeOf(raw), section_ref: secOf(raw) })); }
      if (has(t, /\b(absent|absentees)\b/) && has(t, /who|list|show|students|today|absentees/) && !has(t, /mark|except|all present/)) return call('get_absentees', opt({ section_ref: secOf(raw) }));
      // Admissions
      if (has(t, /\benq(uiry)?[\s-]*(?:no\.?\s*)?(?:2027-)?\d{2,4}\b/) && has(t, /convert|application|move to applic|make .*applic/)) return call('convert_enquiry', { enquiry_ref: raw.match(/\d{2,4}(?!.*\d{2,4})/)[0] });
      if (has(t, /seats? (left|available|free|open)|seat availability|vacanc/) && !ctx.tools?.includes?.('admissions_info') || (has(t, /seats? (left|available)|seat availability/) && ctx.tools?.includes?.('get_seat_availability'))) return call('get_seat_availability', opt({ grade_ref: gradeOf(raw) ?? (t.match(/grade (\d{1,2})/) ? `Class ${t.match(/grade (\d{1,2})/)[1]}` : undefined) }));
      if (has(t, /new admissions|admitted this month|admissions (this|last) month/)) return call('get_new_admissions', {});
      if (has(t, /^(register|admit|enrol|enroll) (a )?(new )?student|^new student|register .* as a new student/)) {
        const nm = nameAfter(/(?:student|admit|enrol|enroll)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})\s+(?:in|to|into|for)\b/) ?? nameAfter(/student\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){1,2})/);
        const dob = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1]; const ph = raw.replace(/[\s-]/g, '').match(/(?<!\d)(\d{10})(?!\d)/)?.[1];
        const par = nameAfter(/(?:mother|father|parent|guardian)(?:'s name)?(?: is)?\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})/);
        return call('register_student', opt({ student_name: nm, grade_ref: gradeOf(raw), section_ref: secOf(raw), dob, gender: has(t, /\b(girl|daughter|she)\b/) ? 'F' : has(t, /\b(boy|son|he)\b/) ? 'M' : undefined, parent_name: par, phone: ph }), [!nm && 'student_name', !gradeOf(raw) && 'grade_ref'].filter(Boolean));
      }
      // Exams
      if (has(t, /hall ?tickets?|admit cards?/)) return call('generate_hall_tickets', opt({ grade_ref: gradeOf(raw) }), gradeOf(raw) ? [] : ['grade_ref']);
      if (has(t, /seating (plan|arrangement)/)) { const d = evDate(); return call('generate_seating_plan', opt({ date: d }), d ? [] : ['date']); }
      if (has(t, /re-?exam|retest|failed in|below (the )?pass/)) { const sub = t.match(/\b(maths?|mathematics|science|english|social science|kannada)\b/)?.[1]; return call('list_reexam_candidates', opt({ grade_ref: gradeOf(raw), subject: sub ? (sub.startsWith('math') ? 'Mathematics' : sub[0].toUpperCase() + sub.slice(1)) : undefined })); }
      if (has(t, /(subject|result) (performance|analysis)|performance report|how did (class|grade) \d+ do|class average .*subject|weakest subject/)) { const sub = t.match(/\b(maths?|mathematics|science|english|social science|kannada)\b/)?.[1]; return call('result_analysis', opt({ grade_ref: gradeOf(raw), subject: sub ? (sub.startsWith('math') ? 'Mathematics' : sub[0].toUpperCase() + sub.slice(1)) : undefined })); }
      if (has(t, /publish .*(results|marks)/) && gradeOf(raw) && !ngClass0(raw)) return call('publish_results', { grade_ref: gradeOf(raw) });
      if (has(t, /schedule (an? )?(exam|test|unit test|quiz)|(exam|test) (on|for) .*\d/) && !has(t, /seating|hall/)) {
        const d = evDate(); const sub = t.match(/\b(maths?|mathematics|science|english|social science|kannada|hindi|computer science)\b/)?.[1]; const nm = t.match(/(unit test \d|unit test|term \d (exam|examination)|half[- ]yearly|annual exam|weekly test|quiz)/)?.[1];
        const tm = parseTime(t); return call('schedule_exam', opt({ exam_name: nm ? nm.replace(/\b\w/g, c => c.toUpperCase()) : 'Test', grade_ref: gradeOf(raw), subject: sub ? (sub.startsWith('math') ? 'Mathematics' : sub.replace(/\b\w/g, c => c.toUpperCase())) : undefined, date: d, time: tm ?? undefined }), ['grade_ref', 'subject', 'date'].filter(k => !({ grade_ref: gradeOf(raw), subject: sub, date: d })[k]));
      }
      // HR, timetable
      if (has(t, /leave balance|leaves? (left|remaining)|how many (leaves|cl|el|sl)/)) return call('get_leave_balance', opt({ staff_ref: nameAfter(/(?:for|of)\s+((?:Mr|Mrs|Ms|Dr)\.?\s*[A-Z][a-z]+(?:\s[A-Z][a-z]+)?|[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/) }));
      if (has(t, /(approve|reject|decline) .*leave|leave (requests?|applications?) .*(approve|reject)|^(approve|reject|decline)\s+lv-?\d/)) return call('approve_leave', opt({ decision: has(t, /reject|decline/) ? 'REJECTED' : 'APPROVED', request_ref: raw.match(/LV-?\d{3,4}/i)?.[0] ?? nameAfter(/(?:leave|request) (?:of|for|from)\s+((?:Mr|Mrs|Ms|Dr)\.?\s*[A-Z][a-z]+|[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/) }));
      if (has(t, /(apply|record|mark|put|grant) .*\b(cl|sl|el|casual|sick|earned) ?(leave)?\b|\bleave for\b/) && !has(t, /approve|balance/)) {
        const type = has(t, /\bsl\b|sick/) ? 'SL' : has(t, /\bel\b|earned/) ? 'EL' : 'CL'; const st = nameAfter(/(?:leave|cl|sl|el)\s+for\s+((?:Mr|Mrs|Ms|Dr)\.?\s*[A-Z][a-z]+(?:\s[A-Z][a-z]+)?|[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/) ?? nameAfter(/for\s+((?:Mr|Mrs|Ms|Dr)\.?\s*[A-Z][a-z]+|[A-Z][a-z]+)/);
        const from = evDate() ?? (has(t, /today/) ? today : undefined); const n = Number(t.match(/(\d+)\s*days?/)?.[1] ?? 1); const to = from ? addDays(from, Math.max(0, n - 1)) : undefined;
        return call('apply_leave_on_behalf', opt({ staff_ref: st, leave_type: type, from, to, reason: nameAfter(/(?:reason|because|for)\s*[:-]?\s*([a-z][a-z ]{3,40})$/i) }), [!st && 'staff_ref', !from && 'from'].filter(Boolean));
      }
      if (has(t, /substitut|cover (for|the) .*(classes|periods)|arrange .*cover/)) { const st = nameAfter(/(?:for|of)\s+((?:Mr|Mrs|Ms|Dr)\.?\s*[A-Z][a-z]+(?:\s[A-Z][a-z]+)?|[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/); return call('arrange_substitution', opt({ staff_ref: st, date: has(t, /tomorrow/) ? addDays(today, 1) : undefined }), st ? [] : ['staff_ref']); }
      if (has(t, /who('?s| is)? free|free teachers?|teachers? free/) && has(t, /period|\bp\d\b/)) { const p = Number(t.match(/(?:period|\bp)\s*(\d)/)?.[1]); return call('get_free_teachers', opt({ period: p || undefined, day: t.match(/\b(mon|tue|wed|thu|fri|sat)[a-z]*\b/)?.[1] }), p ? [] : ['period']); }
      if (has(t, /time ?table/) && secOf(raw)) return call('get_timetable', opt({ section_ref: secOf(raw), day: t.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday)\b/)?.[1] }));
      // Transport
      if (has(t, /(add|assign|put|enrol) .* (to|on) route ?\d/)) { const st = nameAfter(/(?:add|assign|put|enrol)\s+(.+?)\s+(?:to|on)\s+route/i); return call('assign_transport', opt({ student_ref: st, route_ref: `Route ${t.match(/route ?(\d)/)[1]}`, mode: has(t, /pick ?up only/) ? 'pickup only' : has(t, /drop only/) ? 'drop only' : undefined })); }
      if (has(t, /route ?\d/) && has(t, /late|delay/)) return call('notify_route_delay', opt({ route_ref: `Route ${t.match(/route ?(\d)/)[1]}`, minutes: Number(t.match(/(\d{1,3})\s*(min|minutes|mins)/)?.[1]) || undefined, reason: t.match(/(?:because of|due to)\s+([a-z ]{3,30})/)?.[1] }), t.match(/(\d{1,3})\s*(min|minutes|mins)/) ? [] : ['minutes']);
      if (has(t, /(permit|fitness|insurance|puc|vehicle documents?).*(expir|due|renew)|expir.*(permit|insurance|fitness)/)) return call('get_vehicle_compliance', opt({ within_days: has(t, /this month/) ? 30 : Number(t.match(/(\d{1,3})\s*days/)?.[1]) || undefined }));
      // Library
      if (has(t, /^issue\b|\blend\b/) && has(t, /\bto\b/) && !has(t, /certificate|hall ticket|receipt/)) { const m2 = raw.match(/(?:issue|lend)\s+(?:the book\s+)?["'‘“]?(.+?)["'’”]?\s+to\s+(.+?)(?:\s+for\s+(\d+)\s+days?)?[.!]?$/i); if (m2) return call('issue_book', opt({ book_ref: m2[1], student_ref: m2[2], days: m2[3] ? Number(m2[3]) : undefined })); }
      if (has(t, /overdue books?|books? (overdue|not returned|past due)/)) return call('list_overdue_books', opt({ grade_ref: gradeOf(raw) }));
      // Fees
      if (has(t, /payment link|pay(ment)? link/)) { const amt = parseAmount(t); const st = nameAfter(/(?:to|for)\s+(.+?)(?:'s|’s)\s+(?:father|mother|parent|guardian|family)/i) ?? nameAfter(/(?:to|for)\s+(.+?)$/i); return call('create_payment_link', opt({ student_ref: st, amount_paise: amt ? Math.round(amt * 100) : undefined }), st ? [] : ['student_ref']); }
      if (has(t, /\breceipt\b/) && /\d{3,6}/.test(t)) return call('get_receipt', { receipt_ref: t.match(/(\d{3,6})/)[1] });
      if (has(t, /concession|fee waiver|discount on (the )?fees?/)) { const pct = Number(t.match(/(\d{1,3})\s*%/)?.[1]); const cat = has(t, /sibling/) ? 'sibling' : has(t, /merit/) ? 'merit' : has(t, /staff/) ? 'staff_ward' : has(t, /hardship|financial/) ? 'hardship' : undefined; const st = nameAfter(/(?:for|to)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2}(?:\s\d{1,2}[AB])?)/);
        return call('request_fee_concession', opt({ student_ref: st, category: cat, percent: pct || undefined, reason: nameAfter(/(?:because|reason[: ]+)\s*(.+)$/i) }), [!st && 'student_ref', !pct && 'percent'].filter(Boolean)); }
      // Student records, certificates
      if (has(t, /(bonafide|bona fide|character|study) certificate/)) { const st = nameAfter(/certificate\s+(?:for|to)\s+(.+?)(?:\s+for\s+(?:a|an|the)?\s*.*)?$/i); const pur = raw.match(/\bfor\s+(?:a|an|the)\s+(.+?)$/i)?.[1];
        return call('issue_certificate', opt({ student_ref: st, cert_type: has(t, /character/) ? 'character' : has(t, /study/) ? 'study' : 'bonafide', purpose: pur && st && !pur.startsWith(st) ? pur : undefined }), st ? [] : ['student_ref']); }
      if (has(t, /^(move|shift|transfer)\s/) && secOf(raw) && has(t, /\bto\b/)) { const to = raw.match(/\bto\s+(?:class\s+|section\s+)?(\d{1,2}\s*-?\s*[AB])\b/i)?.[1]?.replace(/[\s-]/g, '').toUpperCase(); const st = nameAfter(/^(?:move|shift|transfer)\s+(.+?)\s+(?:from|to)\b/i); return call('transfer_section', opt({ student_ref: st, to_section: to, reason: nameAfter(/(?:because|reason[: ]+)\s*(.+)$/i) }), [!st && 'student_ref', !to && 'to_section'].filter(Boolean)); }
      if (has(t, /everything about|360|full profile of|all about|tell me about the student/)) { const st = nameAfter(/(?:everything about|360 (?:of|for)|full profile of|all about|student)\s+(.+?)$/i); return call('get_student_360', opt({ student_ref: st }), st ? [] : ['student_ref']); }

      // Verification of a printed card (anyone, incl. website visitors).
      const vcode = raw.match(/\b([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})\b/i);
      if (vcode && /\d/.test(vcode[0]) && has(t, /verif|genuine|real|fake|check|valid|code/)) return call('verify_report_card', { code: `${vcode[1]}-${vcode[2]}-${vcode[3]}`.toUpperCase() });
      if (has(t, /verify (a |this |my )?report ?card|is (this|the) report ?card (genuine|real)/)) return call('verify_report_card', {}, ['code']);
      // Parents: their own child's published cards (the same words as staff, routed by what this user may do).
      const tools = ctx.tools ?? [];
      if (tools.includes('child_report_cards') && !tools.includes('student_result') && has(t, /report ?cards?|result|grade|position|how (is|did) (my|our)|marks/)) {
        const who = raw.match(/\b([A-Z][a-z]+)(?:'s|’s)\b/)?.[1];
        return call('child_report_cards', { ...(who && !/^(My|Our|The|This)$/.test(who) ? { student_ref: who } : {}), ...(termN0(t) ? { term: termN0(t) } : {}) });
      }
      if (has(t, /my (child|son|daughter|kid|ward)'?s? (report ?card|result)|our (child|son|daughter)'?s? report/)) return call('child_report_cards', termN0(t) ? { term: termN0(t) } : {});
      // Remarks and ratings.
      const rmk = raw.match(/^(?:(class teacher|head teacher|head|principal)'?s?\s+)?remarks?\s+(?:for|on)\s+(.+?)\s*[:\-–]\s*(.+)$/i);
      if (rmk) { const who = /head|principal/i.test(rmk[1] ?? '') ? 'head_teacher' : 'class_teacher'; return call('enter_remarks', { ...ngArgs(raw, t), remarks: [{ student_ref: rmk[2].replace(/\s+in\s+(kg|jss|sss|primary|nursery).*$/i, '').trim(), [who]: rmk[3].trim() }] }); }
      if (has(t, /(use|fill|apply|accept) (the |all )?(suggested|recommended|ai) remarks?|fill (the |all )?(empty |missing )?remarks/)) return call('enter_remarks', { ...ngArgs(raw, t), use_suggested: true }, ngArgs(raw, t).class_ref ? [] : ['class_ref']);
      if (has(t, /^rate\b|rating/) && has(t, /honesty|leadership|punctuality|cleanliness|attentiveness|maturity|attendance|politeness/)) {
        const AFF = ['honesty', 'leadership', 'punctuality', 'cleanliness', 'attentiveness'], PSY = ['maturity', 'attendance', 'politeness'];
        const aff = {}, psy = {}; for (const m of t.matchAll(/(honesty|leadership|punctuality|cleanliness|attentiveness|maturity|attendance|politeness)\s*(?:=|:|as|to|of)?\s*([1-5])\b/g)) (AFF.includes(m[1]) ? aff : psy)[m[1]] = Number(m[2]);
        const st = raw.match(/rate\s+(.+?)\s+(?:on\s+|for\s+)?(?:honesty|leadership|punctuality|cleanliness|attentiveness|maturity|attendance|politeness)/i)?.[1];
        return call('rate_domains', { ...ngArgs(raw, t), ratings: [{ student_ref: st?.trim(), ...(Object.keys(aff).length ? { affective: aff } : {}), ...(Object.keys(psy).length ? { psychomotor: psy } : {}) }] });
      }
      // School branding on the report card.
      const brand = {};
      const mot = raw.match(/(?:school )?motto (?:to|is|should be|=|:)\s*["“]?(.+?)["”]?\s*$/i); if (mot && has(t, /motto/)) brand.motto = mot[1];
      const adr = raw.match(/(?:school )?address (?:to|is|should be|=|:)\s*["“]?(.+?)["”]?\s*$/i); if (adr && has(t, /school address|address on the report/)) brand.address = adr[1];
      const col = raw.match(/#([0-9a-f]{6})\b/i); if (col && has(t, /colou?r|theme/)) brand.theme = '#' + col[1].toUpperCase();
      if (Object.keys(brand).length && has(t, /change|set|use|make|update/)) return call('update_school_branding', brand);

      if (has(t, /report ?cards?|broadsheet|master ?sheet|scores?|marks|results?\b|grading|cumulative|preset|pass mark|\bca ?[12]\b|1st ca|2nd ca/) && (ngClass || has(t, /report ?card|broadsheet|master ?sheet/))) {
        if (has(t, /publish|release|send .*parents|make .*visible/)) return call('publish_report_cards', rcExtra, ngClass ? [] : ['class_ref']);
        if (has(t, /generate|prepare|print|produce|create .*report ?cards?/)) return call('generate_report_cards', { ...rcExtra, ...(has(t, /cumulative|end of (the )?session|session report/) ? { kind: 'cumulative' } : has(t, /termly|term only|this term only/) ? { kind: 'termly' } : {}) }, ngClass ? [] : ['class_ref']);
        if (has(t, /set ?up|configure|change .*(report card|grading|components?)|our own grading|(use|set|make) .*grad(ing|es) .*\b[a-f][1-9]? ?\d{2}|(make|set|change|switch) .*(first|second|third|1st|2nd|3rd) term .*(cumulative|termly|term only|weighted)|use the .*preset|\bca ?1\b.*\bexam\b|1st ca.*exam|test.*assignment.*exam|show class average|subject position|pass mark|weighted/)) {
          const comps = [...raw.matchAll(/(1st ca|2nd ca|3rd ca|first ca|second ca|ca ?[1-3](?!\d)|test(?: ?[1-3](?!\d))?|assignment|project|class ?work|home ?work|exam(?:ination)?)\s*(?:=|:|of|out of|-)?\s*(\d{1,3})\b/gi)]
            .map(x => ({ label: x[1].replace(/^first ca$/i, '1st CA').replace(/^second ca$/i, '2nd CA').replace(/^ca ?(\d)$/i, (_, d) => `${['', '1st', '2nd', '3rd'][d] ?? d} CA`).replace(/^examination$/i, 'Exam').replace(/^\w/, c => c.toUpperCase()), max: Number(x[2]) }));
          const a = { ...(ngClass ? { class_ref: ngClass } : {}) };
          if (comps.length) a.components = comps;
          if (has(t, /40 ?\/ ?60|40-60/)) a.preset = 'ng-jss-40-60'; else if (has(t, /30 ?\/ ?70|30-70/)) a.preset = 'ng-primary-30-70'; else if (has(t, /30 ?\/ ?30 ?\/ ?40|weighted/)) a.preset = 'ng-weighted-session'; else if (has(t, /sample|test.*assignment.*exam preset/)) a.preset = 'ng-sample-tae';
          const bandList = [...raw.matchAll(/\b([A-F][1-9]?)\s*(?:=|:|from|≥|>=|-)?\s*(\d{1,3})\s*%?(?=\s*(?:,|;|\band\b|$|\s+[A-F]\b))/g)].map(x => ({ grade: x[1], min: Number(x[2]) }));
          if (bandList.length >= 3 && has(t, /grading|grades?|scale/) && !has(t, /\b(ca|test|exam|assignment)\b/)) a.bands = bandList;
          else if (has(t, /waec|neco|a1/)) a.scale = 'WAEC'; else if (has(t, /a ?- ?f|primary scale|primary grading/)) a.scale = 'PRIMARY_AF'; else if (has(t, /early years|descriptive/)) a.scale = 'EARLY_YEARS';
          if (has(t, /third term cumulative|cumulative (in|for) (the )?third term|3rd term cumulative/)) a.term3_mode = 'CUMULATIVE_AVERAGE';
          if (has(t, /second term cumulative|2nd term cumulative/)) a.term2_mode = 'CUMULATIVE_AVERAGE';
          if (has(t, /previous term (totals?|columns?)|show (the )?(1st|first) term total/)) a.term2_mode = 'TERM_WITH_PREVIOUS';
          const w = t.match(/(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{2})/); if (w && has(t, /weight/)) { a.weights = [Number(w[1]), Number(w[2]), Number(w[3])]; a.term3_mode = 'WEIGHTED'; }
          if (has(t, /class average|highest and lowest|class stat/)) a.show_class_stats = !has(t, /hide|remove|no class/);
          if (has(t, /subject position/)) a.show_subject_position = !has(t, /hide|remove|no subject/);
          const pm = t.match(/pass mark.*?\b(\d{2})\b(?!\s*\/)/); if (pm) a.pass_mark = Number(pm[1]);
          return call('configure_report_card', a, ngClass ? [] : ['class_ref']);
        }
        if (has(t, /enter|record|input|add|upload|update|correct/) && has(t, /scores?|marks|exam|test|ca|assignment/)) {
          const SUBJ = /(mathematics|maths?|english(?: language| studies)?|basic science|basic technology|social studies|social habit|civic education|business studies|computer studies|yoruba(?: language)?|igbo|hausa|bible knowledge|speech training|health habit|rhymes|physical health education|phe|colou?ring|french|agric(?:ultural science)?)/i;
          const sub = raw.match(SUBJ)?.[1];
          const comp = raw.match(/\b(1st ca|2nd ca|first ca|second ca|ca ?[12]|test|assignment|exam(?:ination)?)\b/i)?.[1];
          const pairs = [...raw.replace(SUBJ, ' ').matchAll(/([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})\s*[:=–-]?\s*(\d{1,3}|ABS|EX)\b/g)].filter(x => !/^(JSS|SSS|KG|Primary|Nursery|Class|Term|Exam|Test|Enter|Record|Mathematics|English)$/i.test(x[1].split(' ')[0]))
            .map(x => ({ student_ref: x[1].trim(), value: /^(ABS|EX)$/.test(x[2]) ? x[2] : Number(x[2]) }));
          const a = { ...rcExtra, ...(sub ? { subject_ref: sub } : {}), ...(comp ? { component: comp.replace(/^first ca$/i, '1st CA').replace(/^second ca$/i, '2nd CA') } : {}), ...(pairs.length ? { scores: pairs } : {}) };
          return call('enter_scores', a, ['class_ref', 'subject_ref', 'scores'].filter(k => !a[k]));
        }
        if (has(t, /how (is|are) .*(calculated|set ?up|configured)|report card settings|grading (system|scale) for/)) return call('report_card_settings', rcExtra);
        if (has(t, /broadsheet|master ?sheet|class results?|results? (for|of) (the )?(class|kg|jss|sss|primary|nursery)|position/) || (ngClass && !has(t, /how did|'s result/))) return call('class_broadsheet', { ...rcExtra, ...(has(t, /cumulative/) ? { mode: 'CUMULATIVE_AVERAGE' } : {}) }, ngClass ? [] : ['class_ref']);
      }
      const sr = raw.match(/[Hh]ow did ([A-Z][a-z]+(?:\s[A-Z][a-z]+)?) (?:do|perform)|([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)'s (?:\w+ )*(?:result|report ?card)|(?:result|report ?card) (?:of|for) ([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
      if (sr) { const who = sr[1] ?? sr[2] ?? sr[3]; if (!/^(The|My|Our|This|Class|First|Second|Third|KG|JSS)$/.test(who.split(' ')[0])) return call('student_result', { student_ref: who, ...rcExtra, ...(has(t, /cumulative/) ? { mode: 'CUMULATIVE_AVERAGE' } : {}) }); }

      // ── Visitor concierge: admission enquiry (captures child, class, parent, phone) ──
      if (has(t, /enquir|inquir|admission for my|want admission|seeking admission|apply for (my|admission)|register my (son|daughter|child)|book (a )?(campus )?visit|प्रवेश चाहिए|ಪ್ರವೇಶ ಬೇಕು|أريد التسجيل/) && !has(t, /how many|list|show|pending/)) {
        const child = [...raw.matchAll(/(?:my (?:son|daughter|child|kid|ward)|for)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/g)].find(m => !/^(Class|Grade|Admission|Std)\b/.test(m[1]));
        const parent = raw.match(/(?:i am|i'm|my name is|this is)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/i);
        const phone = normDigits(raw).match(/(\+?\d[\d\s-]{8,13}\d)/);
        const cls = parseClass(t);
        const visit = has(t, /visit/) ? parseEventDate(t, today) : null;
        const args = { child_name: child?.[1], grade_ref: cls?.class_ref, parent_name: parent?.[1], phone: phone ? phone[1].replace(/[\s-]/g, '') : undefined, ...(visit ? { visit_date: visit } : {}) };
        return call('submit_enquiry', args, ['child_name', 'grade_ref', 'parent_name', 'phone'].filter(k => !args[k]), campus ? { campus } : {});
      }
      // ── Visitor concierge: published admissions information ──
      if (has(t, /admission|tuition|fee structure|fees? (for|of|in) (class|grade)|what are the fees|how much (is|are) the fee|seats?\b|vacanc|documents? (needed|required)|what documents|campus visit|visit timings?|प्रवेश|ಪ್ರವೇಶ|ದಾಖಲೆ|القبول/) && !has(t, /pending|dues|defaulter|collect|outstanding|hasn'?t paid/)) {
        const topic = has(t, /seat|vacanc|सीट|ಸೀಟು|مقعد/) ? 'seats' : has(t, /document|दस्तावेज|ದಾಖಲೆ|مستند|وثائق/) ? 'documents' : has(t, /visit|tour/) ? 'visit' : has(t, /fee|tuition|शुल्क|फीस|ಶುಲ್ಕ|رسوم/) ? 'fees' : has(t, /process|how .*admission|steps|प्रक्रिया|ಪ್ರಕ್ರಿಯೆ|خطوات/) ? 'process' : 'overview';
        const cls = parseClass(t);
        return call('admissions_info', { topic, ...(cls ? { grade_ref: cls.class_ref } : {}) }, [], campus ? { campus } : {});
      }

      // ── Automations ("every weekday at 10 am …") ──────────────────
      if (has(t, /\bevery (day|weekday|monday|tuesday|wednesday|thursday|friday|saturday|week|morning)\b|\bdaily at\b|har roz/)) {
        const time = parseTime(t) ?? '10:00'; const [h, mm] = time.split(':').map(Number);
        const weekday = has(t, /weekday/); const day = (t.match(/every (monday|tuesday|wednesday|thursday|friday|saturday)/) ?? [])[1];
        const dow = weekday ? '1-5' : day ? { monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 }[day] : '*';
        const label = `${weekday ? 'Every weekday' : day ? 'Every ' + day[0].toUpperCase() + day.slice(1) : 'Every day'} at ${time}`;
        const due = parseAmount(t, { after: /over|above|more than|>/ });
        const once = has(t, /once a week|weekly/) ? 7 : has(t, /once a month/) ? 30 : undefined;
        const ch = CHANNEL.find(([re]) => re.test(t))?.[1];
        if (has(t, /remind|reminder/)) return call('create_automation', { schedule: { cron: `${mm} ${h} * * ${dow}`, label }, action: 'send_fee_reminders', channel: ch ?? 'WHATSAPP',
          condition: { ...(due ? { min_due_paise: Math.round(due * 100) } : {}), ...(once ? { not_reminded_days: once } : {}) }, caps: { max_recipients_per_run: 150, valid_days: 90 } });
        if (has(t, /report|collection/)) return call('create_automation', { schedule: { cron: `${mm} ${h} * * ${dow}`, label }, action: 'build_report', caps: { max_recipients_per_run: 5, valid_days: 365 } });
      }

      // ── Attendance ────────────────────────────────────────────────
      if (has(t, /attendance|absent|present|हाज़िरी|ಹಾಜರಾತಿ/) && has(t, /mark|all present|baaki present|except|absent hai|\babsent\b/)) {
        const sec = normDigits(raw).match(/\b(\d{1,2})\s*-?\s*([a-d])\b/i);
        const body = t.replace(/\b\d{1,2}\s*-?\s*[a-d]\b/i, ' ');
        const scope = has(body, /except|सिवाय|ಹೊರತು/) ? body.split(/except|सिवाय|ಹೊರತು/).slice(1).join(' ') : body;
        const absentRolls = [...scope.matchAll(/\b(\d{1,2})\b/g)].map(x => Number(x[1])).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
        return call('mark_attendance', { section_ref: sec ? `${sec[1]}${sec[2].toUpperCase()}` : undefined, date: today, absent_rolls: absentRolls }, sec ? [] : ['section_ref']);
      }

      // ── Document Studio (circulars) ───────────────────────────────
      if (has(t, /circular|notice|letter to parents|परिपत्र|ಸುತ್ತೋಲೆ|تعميم/)) {
        const EV = [[/annual day|वार्षिकोत्सव|ವಾರ್ಷಿಕೋತ್ಸವ/, 'Annual Day'], [/sports day|खेल दिवस|ಕ್ರೀಡಾ/, 'Sports Day'], [/\bptm\b|parent.?teacher/, 'Parent-Teacher Meeting'], [/science (fair|exhibition)/, 'Science Exhibition']];
        const ev = EV.find(([re]) => re.test(t))?.[1];
        const langs = LANG.filter(([re]) => re.test(t)).map(([, l]) => l);
        if (!langs.includes('en') && !has(t, /\bonly\b/)) langs.unshift('en');
        langs.sort((x, y) => (x === 'en' ? -1 : 0) - (y === 'en' ? -1 : 0));
        const aud = normDigits(t).match(/class(?:es)?\s*(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})/) ?? normDigits(t).match(/कक्षा\s*(\d{1,2})\s*से\s*(\d{1,2})/);
        const one = !aud && parseClass(t);
        const args = { doc_type: 'circular', event: ev, event_date: parseEventDate(t, today) ?? undefined, event_time: parseTime(t, /\bat\b/) ?? undefined,
          audience_ref: aud ? `Classes ${aud[1]}-${aud[2]}` : one ? one.class_ref : has(t, /all classes|whole school|everyone/) ? 'all classes' : undefined, languages: [...new Set(langs)] };
        if (has(t, /formal/)) args.tone = 'formal';
        const rep = parseTime(t, /report(?:ing)? (?:by|at|time)/); if (rep) args.reporting_time = rep;
        return call('generate_document', args, ['event', 'event_date', 'audience_ref'].filter(k => !args[k]));
      }


      // ── Report Studio ─────────────────────────────────────────────
      if (has(t, /\breport\b|excel|spreadsheet|xlsx|\bsheet\b/) && has(t, /collection|fee|expense|kharcha/) && !has(t, /pending|dues|defaulter/)) {
        const r = parseDateRange(t, today) ?? { from: today.slice(0, 8) + '01', to: today };
        const metric = has(t, /expense|kharcha|खर्च/) ? 'expenses.total' : 'fees.collected';
        const g = []; if (has(t, /campus/)) g.push('campus'); if (has(t, /mode/)) g.push('mode'); if (has(t, /head|category/)) g.push('head'); if (has(t, /day.?wise|by day|daily|date/)) g.push('date');
        if (!g.length) g.push(metric === 'fees.collected' ? 'campus' : 'head');
        return call('build_report', { metric, from: r.from, to: r.to, group_by: metric === 'expenses.total' ? g.filter(x => x !== 'mode') : g.filter(x => x !== 'head'), format: has(t, /csv/) ? 'csv' : has(t, /pdf/) ? 'pdf' : 'xlsx' }, [], campus ? { campus } : {});
      }

      // ── Fee reminders (uses the previous result set: "send them reminders") ──
      if (has(t, /remind|reminder|yaad dila|याद दिला|ನೆನಪಿಸ|تذكير/)) {
        const ch = CHANNEL.find(([re]) => re.test(t))?.[1] ?? ctx.context?.lastChannel;
        const lg = LANG.find(([re]) => re.test(t))?.[1] ?? (lang !== 'en' ? lang : undefined);
        const cls = parseClass(t);
        const minDue = has(t, /above|over|more than|>/) ? parseAmount(t, { after: /above|over|more than|>/ }) : null;
        const args = { channel: ch, ...(lg && lg !== 'en' ? { language: lg } : {}) };
        let needs;
        if (cls) needs = { fn: 'get_pending_fees', args: { class_ref: cls.class_ref, ...(cls.section ? { section: cls.section } : {}), ...(minDue ? { min_due_paise: minDue * 100 } : {}) } };
        else if (ctx.context?.lastResultSet?.type === 'students') needs = { context: true, ...(minDue ? { filter: { min_due_paise: minDue * 100 } } : {}) };
        const missing = []; if (!ch) missing.push('channel'); if (!needs) missing.push('student_ids');
        return call('send_fee_reminders', args, missing, { needs });
      }

      // ── Revise a voucher / transaction ────────────────────────────
      if (has(t, /voucher|expense\s*#?\s*\d|\bv\s*-?\s*\d|ವಿ-?\s*\d/) && has(t, /change|correct|revise|update|edit|amount|karo|ಬದಲಿಸ|غير/)) {
        const vm = normDigits(raw).match(/(?:\bv\s*[-/]?\s*|ವಿ\s*-?\s*|voucher\s*(?:no\.?)?\s*|expense\s*#?\s*)(\d{1,6})/i);
        const ref = vm ? (/^\s*(v\s*[-/]?\s*\d|ವಿ)/i.test(vm[0]) ? `V-${Number(vm[1])}` : vm[1]) : undefined;
        const amt = parseAmount(t.slice((t.indexOf(vm?.[1] ?? '') + (vm?.[1]?.length ?? 0))), {}) ?? null;
        const rm = raw.match(/(?:reason|because|as|ಕಾರಣ|सबब|वजह|السبب)[:\s,-]+(.+)$/i);
        const reason = rm ? rm[1].replace(/^(?:the\s)?/, '').trim().replace(/[.]$/, '') : undefined;
        const args = { voucher_ref: ref, amount_paise: amt ? Math.round(amt * 100) : undefined, reason: reason && reason.length >= 3 ? (reason === 'ಪಂಪ್ ಬಿಲ್' ? 'pump bill' : reason) : undefined };
        return call('update_transaction', args, ['voucher_ref', 'amount_paise', 'reason'].filter(k => !args[k]), campus ? { campus } : {});
      }

      // ── Create expense ────────────────────────────────────────────
      if (has(t, /expense|kharcha|खर्च|ಖರ್ಚು|مصروف|\bpaid\b|bill .*paid|record .*payment/) && !has(t, /total|how much|kitna|report|this month|hasn'?t paid|not paid|unpaid/)) {
        const HEADS = [[/diesel|petrol|fuel|डीज़ल|डीजल|ಡೀಸೆಲ್|ديزل/, 'Transport › Fuel'], [/maint|repair|plumb|मरम्मत/, 'Maintenance'], [/electricity|electric bill|bescom|power bill|बिजली/, 'Electricity']];
        const head = HEADS.find(([re]) => re.test(t))?.[1];
        let party;
        if (has(t, /driver|ड्राइवर|ಚಾಲಕ|سائق/)) party = 'school driver';
        else { const pm = raw.match(/(?:paid to|to)\s+([A-Za-z][A-Za-z .]+?)(?=\s+(?:by|from|via|in|on|for|yesterday|today|cash|upi|cheque)\b|[,.]|$)/i); if (pm) party = pm[1].trim(); }
        const MODES = [[/\bupi\b|gpay|phonepe/, 'UPI'], [/\bcash\b|नकद|ನಗದು|نقد/, 'CASH'], [/cheque|check|चेक/, 'CHEQUE'], [/online|neft|imps|bank transfer/, 'ONLINE']];
        const mode = MODES.find(([re]) => re.test(t))?.[1];
        const account = has(t, /\bsbi\b/) ? 'SBI Current' : has(t, /hdfc/) ? 'HDFC Savings' : mode === 'CASH' ? 'Cash' : undefined;
        const d = parseDateRange(t, today);
        const amt = parseAmount(t.replace(/\b\d{1,2}(st|nd|rd|th)?\s*(nov|dec|oct)\w*/i, ''));
        const args = { date: d?.from ?? today, party_ref: party, amount_paise: amt ? Math.round(amt * 100) : undefined, mode, account_ref: account, head_ref: head };
        const nm = raw.match(/narration[:\s]+(.+)$/i); if (nm) args.narration = nm[1].trim();
        return call('create_expense', args, ['party_ref', 'amount_paise', 'mode', 'account_ref', 'head_ref'].filter(k => !args[k]), campus ? { campus } : {});
      }

      // ── Routes (transport) ────────────────────────────────────────
      if (has(t, /\broute\s*\d|buses? (on|for|assigned)/)) { const r = t.match(/route\s*(\d+)/); return call('get_route_buses', { route_ref: r ? `route ${r[1]}` : t }); }

      // ── Pending fees / defaulters ─────────────────────────────────
      if (has(t, /pending|dues?\b|defaulter|hasn'?t paid|not paid|baaki|बकाया|ಬಾಕಿ|المستحقة|المتأخرات|outstanding/)) {
        const cls = parseClass(t);
        if (cls) {
          const min = has(t, /above|over|more than|>/) ? parseAmount(t, { after: /above|over|more than|>/ }) : null;
          return call('get_pending_fees', { class_ref: cls.class_ref, ...(cls.section ? { section: cls.section } : {}), ...(min ? { min_due_paise: min * 100 } : {}) }, [], campus ? { campus } : {});
        }
        if (has(t, /outstanding|overall|total dues|all classes/)) return call('ask_finance', { metric: 'fees.outstanding', from: '2026-06-01', to: today }, [], campus ? { campus } : {});
        return call('get_pending_fees', {}, ['class_ref']);
      }

      // ── Finance questions ─────────────────────────────────────────
      if (has(t, /collect|collection|received|spent|spend|fees? (aayi|jama|came)|कितनी फीस|जमा|ಸಂಗ್ರಹ|حصّلنا|حصلنا|جمعنا|fee collected|expenses?|kharcha|खर्च/)) {
        const r = parseDateRange(t, today) ?? (has(t, /total|so far/) ? { from: today.slice(0, 8) + '01', to: today } : null);
        const metric = has(t, /expense|kharcha|खर्च|spent|spend/) && !has(t, /collect|received/) ? 'expenses.total' : 'fees.collected';
        const g = []; if (has(t, /campus/)) g.push('campus'); if (has(t, /mode|cash|upi|cheque/)) g.push('mode');
        const focus = has(t, /\bcash\b/) ? 'CASH' : has(t, /\bupi\b/) ? 'UPI' : undefined;
        const args = { metric, from: r?.from, to: r?.to, ...(g.length ? { group_by: g } : {}) };
        return call('ask_finance', args, r ? [] : ['from'], { ...(campus ? { campus } : {}), ...(focus ? { focus } : {}) });
      }

      return { kind: 'unknown', lang, message: "I didn't catch which task that is. Here is what I can do for you.", suggest: 'what_can_i_do' };
    },

    /** Edit-by-text/voice → JSON-Patch ops on the preview's editable fields (Preview Studio). */
    interpretEdit(text, model, ctx) {
      const raw = String(text).trim(); const t = normDigits(raw.toLowerCase()); const ops = [];
      const set = (path, value) => ops.push({ op: 'replace', path: '/' + path, value });
      const amt = has(t, /amount|₹|rs|rupees/) ? parseAmount(t) : null;
      if (amt && 'amount_paise' in model) set('amount_paise', Math.round(amt * 100));
      const nar = raw.match(/narration[:\s]+(?:is\s+|to\s+)?(.+)$/i); if (nar && 'narration' in model) set('narration', nar[1].trim());
      const ref = raw.match(/(?:utr|reference|ref)(?:\s*no\.?)?[:\s]+([A-Za-z0-9-]+)/i); if (ref && 'reference_no' in model) set('reference_no', ref[1]);
      const rsn = raw.match(/reason[:\s]+(?:is\s+|to\s+)?(.+)$/i); if (rsn && 'reason' in model) set('reason', rsn[1].trim());
      const mode = (t.match(/\b(cash|upi|cheque|online)\b/) ?? [])[1]; if (mode && 'mode' in model && !has(t, /narration/)) set('mode', mode.toUpperCase());
      if ('date' in model && has(t, /\bdate\b|yesterday|today/)) { const d = parseDateRange(t, ctx.today); if (d) set('date', d.from); }
      if ('account_ref' in model) { if (has(t, /\bsbi\b/)) set('account_ref', 'SBI Current'); else if (has(t, /hdfc/)) set('account_ref', 'HDFC Savings'); else if (mode === 'cash') set('account_ref', 'Cash'); }
      const party = raw.match(/(?:party|payee|paid to)[:\s]+(?:is\s+)?(.+)$/i); if (party && 'party_ref' in model) set('party_ref', party[1].trim());
      const ch = CHANNEL.find(([re]) => re.test(t))?.[1]; if (ch && 'channel' in model) set('channel', ch);
      if ('languages' in model) {
        const add = LANG.filter(([re]) => re.test(t)).map(([, l]) => l);
        if (add.length) { const only = has(t, /\bonly\b/); const next = only ? add : [...new Set([...(has(t, /remove|drop|without/) ? model.languages.filter(l => !add.includes(l)) : [...model.languages, ...add])])]; set('languages', next.length ? next : ['en']); }
      }
      if ('language' in model) { const l = LANG.find(([re]) => re.test(t))?.[1]; if (l) set('language', l); }
      if ('tone' in model && has(t, /formal|warm|friendly/)) set('tone', has(t, /formal/) ? 'formal' : 'warm');
      if ('event_time' in model && has(t, /\b(start|time|at)\b/) && !has(t, /report/)) { const tm = parseTime(t); if (tm) set('event_time', tm); }
      if ('reporting_time' in model && has(t, /report/)) { const tm = parseTime(t, /report(?:ing)?(?: time)?/); if (tm) set('reporting_time', tm); }
      if ('event_date' in model && has(t, /date|move|shift|postpone|on \d/)) { const d = parseEventDate(t, ctx.today); if (d) set('event_date', d); }
      if ('audience_ref' in model && has(t, /class/)) { const a = normDigits(t).match(/class(?:es)?\s*(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})/); if (a) set('audience_ref', `Classes ${a[1]}-${a[2]}`); }
      if ('note' in model) { const n = raw.match(/(?:add (?:a )?(?:line|note)|note)[:\s]+(.+)$/i); if (n) set('note', n[1].trim()); }
      if ('absent_rolls' in model) {
        const nums = [...t.matchAll(/\b(\d{1,2})\b/g)].map(x => Number(x[1]));
        if (has(t, /also absent|add|mark .* absent|absent/) && !has(t, /present/)) set('absent_rolls', [...new Set([...model.absent_rolls, ...nums])].sort((a, b) => a - b));
        else if (has(t, /present|remove|not absent/)) set('absent_rolls', model.absent_rolls.filter(r => !nums.includes(r)));
      }
      if ('caps' in model) { const c = t.match(/(?:cap|max(?:imum)?|at most)\D*(\d+)/); if (c) set('caps', { ...model.caps, max_recipients_per_run: Number(c[1]) }); }
      if ('condition' in model && has(t, /over|above/)) { const a = parseAmount(t, { after: /over|above/ }); if (a) set('condition', { ...model.condition, min_due_paise: a * 100 }); }
      // Edition 9: generic edits for operational previews — "<field label> <value>" for every editable field the preview lists.
      if (model.type === 'ops' && model.fields?.length) for (const k of model.fields) {
        if (ops.some(o => o.path === '/' + k) || k === 'amount_paise') continue;
        const label = String(model.labels?.[k] ?? k).toLowerCase(); const keys = [label, k.replace(/_/g, ' '), ...(k === 'minutes' ? ['minutes late', 'min'] : []), ...(k === 'percent' ? ['%'] : [])];
        for (const key of keys) {
          const re = key === '%' ? /(\d{1,3})\s*%/ : new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b\\s*(?:to|is|=|:)?\\s*(.+)$`, 'i');
          const mm = key === '%' ? t.match(re) : raw.match(re); if (!mm) continue; let v = mm[1].trim();
          if (['date', 'from', 'to', 'dob'].includes(k)) { const d = parseEventDate(v.toLowerCase(), ctx.today) ?? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null); if (!d) continue; v = d; }
          else if (k === 'time') { const tm = parseTime(v.toLowerCase()) ?? v.match(/\d{1,2}:\d{2}/)?.[0]; if (!tm) continue; v = tm; }
          else if (typeof model[k] === 'number') { const n = Number(v.match(/\d+(\.\d+)?/)?.[0]); if (!n && n !== 0) continue; v = n; }
          set(k, v); break;
        }
      }
      if (model.type === 'ops' && !ops.length) { const n = t.match(/^(\d{1,3})\s*(min|minutes|%)?$/); if (n) { const k = n[2] === '%' ? 'percent' : model.fields?.includes('minutes') ? 'minutes' : model.fields?.includes('percent') ? 'percent' : null; if (k) set(k, Number(n[1])); } }
      // Locked / derived values are refused by the engine (CC-LOCKED-FIELD). We surface the attempt so the user hears why.
      if (!ops.length && has(t, /outstanding|voucher no|campus|recipients/)) ops.push({ op: 'replace', path: has(t, /campus/) ? '/campus_id' : has(t, /recipients/) ? '/recipients' : '/voucher_no', value: null });
      return { ops, understood: ops.map(o => `${o.path.slice(1)} → ${Array.isArray(o.value) ? o.value.join(', ') : typeof o.value === 'object' && o.value ? JSON.stringify(o.value) : o.value}`).join('; ') };
    },
  };
}

// The production model interpreter (LLM tool calling behind a safety gate) lives in model-gateway.js (Edition 9).
