// Edition 11 · Understanding layer. Wraps any interpreter (rules or language model) so the Command Centre copes with
// the way people actually type and talk:
//   1. cleans the text: typos ("collction", "attendence", "recipt"), short forms ("amt", "yday", "rcpt"), Hinglish
//      ("aaj kitna collection hua", "kal ka kharcha", "pichhle mahine") and polite padding ("can you please …");
//   2. follow-on questions reuse the last answer: "what about last month?", "same for North campus", "and class 9?";
//   3. analytical questions go to the Analyst: compare / trend / top N / highest / average / why / which class …;
//   4. two things in one message become ordered steps: "collect 12000 from Saanvi Nair by UPI and print the receipt";
//   5. never a dead end: when nothing matches, it offers the closest things it can do ("Did you mean …?").
// Every change it makes is reported back (understood.corrections / expanded / refined) and shown to the person.
import { parseDateRange } from './interpreter.js';
import { REGISTER, STAFF } from './ops-fixtures.js';
import { ANALYTIC_CUE, parseAnalysis } from './analyst.js';
import { REPORTS } from './reports.js';
import { followUpIntent } from './conversation.js';

const DOMAIN = `collection collections collected attendance absent absentees present defaulters defaulter receipt receipts voucher vouchers expense expenses expenditure
register report reports statement students student teacher teachers timetable enquiry enquiries admission admissions certificate certificates salary salaries transport library
overdue circular payment payments cheque concession reminder reminders outstanding pending balance monthly yesterday today tomorrow january february march april june july august
september october november december compare comparison average highest lowest trend analysis analyse analyze schedule examination exams tickets seating substitute substitutes
leave approve generate download excel print statement campus section class classes marks subject subjects mathematics science english kannada hindi electricity diesel maintenance
vendor vendors fees summary overview performance percentage previous quarter academic morning payment amount please collect record transaction transfer route routes bus available
seats document documents principal accountant parents parent daughter children notify inform message whatsapp briefing weakest strongest increase decrease dropped growth
yesterday's today's week weekly daily month`.split(/\s+/);
// Real words that sit one letter away from a school term: never “corrected”.
const SAFE = 'preset presets electrician electricians technician connect connected connection expanse resort camps selection massage recent resent prevent dally assent patent'.split(' ');
const VOCAB = new Set([...DOMAIN, ...SAFE]);
const NAMES = new Set([...REGISTER.flatMap(s => s.name.toLowerCase().split(' ')), ...STAFF.flatMap(s => s.name.toLowerCase().replace(/\./g, '').split(' '))]);
const SHORT = { amt: 'amount', rcpt: 'receipt', rcp: 'receipt', coll: 'collection', colln: 'collection', att: 'attendance', attnd: 'attendance', attn: 'attendance', yday: 'yesterday', yest: 'yesterday', ystrdy: 'yesterday',
  tmrw: 'tomorrow', tmr: 'tomorrow', tomo: 'tomorrow', tdy: 'today', pls: 'please', plz: 'please', cls: 'class', stud: 'students', stds: 'students', tchr: 'teacher', mth: 'month', rpt: 'report', xls: 'excel', xl: 'excel',
  txn: 'transaction', avg: 'average', yr: 'year', wk: 'week', bal: 'balance', exp: 'expenses', '&': 'and', vs: 'vs', u: 'you', r: 'are', ur: 'your', hw: 'how', wat: 'what', wht: 'what', abt: 'about', shw: 'show' };
// Hinglish → English (whole phrases first). Kept small and explicit; the model gateway handles the long tail.
const HINGLISH = [[/\bpichhle (mahine|month)\b/g, 'last month'], [/\bis (mahine|month)\b/g, 'this month'], [/\bpichhle hafte\b/g, 'last week'], [/\baaj\b/g, 'today'],
  [/\bkal\b(?=.*\b(hua|hui|tha|thi|the|mila|mili|aaya|aayi|aaye|aai|gaya|gayi|collect|collected|jama|kharcha|spent|absent)\b)/g, 'yesterday'], [/\bkal\b/g, 'tomorrow'], [/\b(kitna|kitne|kitni)\b/g, 'how much'], [/\b(fees? )?jama( hua| hui| kiya)?\b/g, 'collected'],
  [/\bkharcha\b/g, 'expenses'], [/\b(baki|baaki|bakaya)\b/g, 'dues'], [/\b(bachche|bacchon|bachchon|vidyarthi)\b/g, 'students'], [/\b(gair ?hazir|ghair ?haazir|anupasthit)\b/g, 'absent'], [/\bchutti\b/g, 'leave'],
  [/\b(dikhao|dikha do|batao|bata do|bataiye|dikhaiye)\b/g, 'show'], [/\brasid\b/g, 'receipt'], [/\bhisab\b/g, 'statement'], [/\bkaun\b/g, 'which'], [/\bsabse (zyada|jyada)\b/g, 'highest'], [/\bsabse kam\b/g, 'lowest'], [/\bka\b|\bki\b|\bke\b|\bhua\b|\bhai\b|\bthe\b(?= \?|$)/g, ' ']];
const POLITE = /^(hi|hello|hey|ok(ay)?|so|please|pls|kindly|can you( please)?|could you( please)?|would you( please)?|i (want|would like|need) to (know|see|check)|i want|i need|tell me|let me know|show me)[\s,]+/i;

function damerau(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
/** Clean the text. Returns { text, corrections:[[from,to]], expanded:boolean }. Names, numbers and codes are never touched. */
export function normalizeText(input) {
  let text = String(input ?? '').replace(/\s+/g, ' ').trim(); const corrections = [];
  const before = text;
  for (let i = 0; i < 3 && POLITE.test(text); i++) text = text.replace(POLITE, '');
  if (/[a-z]/i.test(text) && !/[ऀ-෿؀-ۿ]/.test(text)) {
    let lower = ' ' + text.toLowerCase() + ' ';
    if (/\b(aaj|kal|kitna|kitne|kitni|kharcha|jama|baki|baaki|dikhao|batao|bachche|chutti|pichhle|rasid|hisab|kaun|sabse)\b/.test(lower)) { for (const [re, to] of HINGLISH) lower = lower.replace(re, to); text = lower.replace(/\s+/g, ' ').trim(); corrections.push(['Hinglish', 'English']); }
  }
  text = text.replace(/[A-Za-z][A-Za-z']*/g, (w, off) => {
    const lw = w.toLowerCase();
    if (SHORT[lw] && !(lw === 'exp' && /\d/.test(text.slice(off, off + 12)))) { if (SHORT[lw] !== lw) corrections.push([w, SHORT[lw]]); return SHORT[lw]; }
    if (lw.length < 5 || VOCAB.has(lw) || NAMES.has(lw) || /^[A-Z][a-z]/.test(w) && off > 0) return w;
    const max = lw.length >= 10 ? 2 : 1; let best = null;
    for (const v of DOMAIN) { if (v.length < 5) continue; if (v[0] !== lw[0]) continue; const dd = damerau(lw, v, max); if (dd <= max && (!best || dd < best.d)) best = { v, d: dd }; }
    if (best) { corrections.push([w, best.v]); return best.v; }
    return w;
  });
  return { text, corrections: corrections.filter(([a, b]) => a.toLowerCase() !== b), expanded: text !== before };
}

const REFINE = /^(what about|how about|and( for| in)?|same( thing)?( for| in)?|now( for| show)?|also( for)?|ok(ay)?,? (now|and)|then( for)?|for|in)\b/i;
const STEP_SPLIT = /\s*(?:,?\s*(?:and then|then|after that|afterwards|and also)\s+|\s+and\s+(?=(?:print|download|send|share|export|email|whatsapp|remind|inform|notify|mark|show|create|add|collect|record|generate|make|issue|schedule|tell|give|compare|open|also)\b)|;\s*)/i;
const FOLLOW = /^(print|download|export|share|send|email|whatsapp|forward|save|as (pdf|excel|csv))\b/i;

/** Wrap an interpreter with the understanding layer. */
export function createUnderstanding(inner, { defs = [] } = {}) {
  const examples = defs.flatMap(d => [...(d.examples ?? []).map(x => ({ fn: d.name, text: x })), { fn: d.name, text: d.description.split(/[:.—]/)[0], say: (d.examples ?? [])[0] }]);
  for (const r of REPORTS) examples.push({ fn: 'run_report', text: r.title, say: r.title + (r.period === 'month' ? ' this month' : '') });
  const stem = w => w.replace(/(ies|es|s|ing|ed)$/, '');
  const STOP = new Set('the a an of for to in on at by and or my me i is are was were what how show please can you all this that it with from today about something thing things stuff info details detail some any want need know tell give'.split(' '));
  const toks = s => new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)).map(stem));
  const indexed = examples.map(e => ({ ...e, t: toks(e.text) }));

  async function interpretOne(text, ctx) {
    const n = normalizeText(text); const today = ctx.today; const tools = ctx.tools ?? [];
    const understood = { corrections: n.corrections, expanded: n.expanded, text: n.text };
    const t = n.text.toLowerCase();
    // 2. Follow-on refinements of the last answer.
    const last = ctx.context?.lastCall;
    const rest = t.replace(/[?.!,]/g, ' ').replace(/\b(last|this|next|previous|past|month|months|week|weeks|year|term|academic|today|yesterday|tomorrow|for|in|of|the|and|only|campus|main|north|both|all|class|grade|from|to|till|until|days?|same|now|ok|okay|then|also|what|how|about|please|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|\d+(st|nd|rd|th)?|[ab])\b/g, ' ').trim();
    if (last && !ctx.pending && (REFINE.test(t) || !rest) && !ANALYTIC_CUE.test(t.replace(/^what about|^how about/, ''))) {
      const p = parseDateRange(t, today); const campus = /\bnorth\b/.test(t) ? 'north' : /\bmain\b/.test(t) ? 'main' : /\b(both|all) campus/.test(t) ? 'ALL' : null;
      const cls = t.match(/\b(?:class|grade)\s*(\d{1,2})\b/)?.[1]; const sec = t.match(/\b(\d{1,2})\s*-?\s*([ab])\b/);
      const timedLast = !!defs.find(d => d.name === last.fn)?.input_schema?.properties?.from;
      if ((p && timedLast) || campus || cls || sec) {
        const args = { ...last.args };
        const timed = !!defs.find(d => d.name === last.fn)?.input_schema?.properties?.from;
        if (p && !timed && !campus && !cls && !sec) { /* the last answer does not depend on a period: interpret afresh */ }
        else if (p) { if ('from' in args || last.fn === 'run_report' || last.fn === 'analyze' || last.fn === 'ask_finance' || last.fn === 'build_report') { args.from = p.from; args.to = p.to; if (last.fn === 'analyze') { args.period_said = p.said; if (args.compare_from) { const { previousPeriod } = await import('./analyst.js'); const pp = previousPeriod(p); args.compare_from = pp.from; args.compare_to = pp.to; args.compare_said = pp.said; } } } }
        if (last.fn === 'analyze' && campus) args.campus = campus === 'ALL' ? undefined : campus;
        if (cls) { if (last.fn === 'analyze') args.class_ref = `Class ${Number(cls)}`; else if ('class_ref' in args || last.fn === 'get_pending_fees' || last.fn === 'run_report') args.class_ref = `Class ${Number(cls)}`; }
        if (sec && last.fn === 'analyze') { args.section_ref = `Class ${Number(sec[1])}-${sec[2].toUpperCase()}`; args.class_ref = `Class ${Number(sec[1])}`; }
        if (args.campus === undefined) delete args.campus;
        return { kind: 'call', fn: last.fn, args, missing: [], campus: last.fn === 'analyze' ? undefined : (campus ?? last.campus ?? undefined), lang: 'en', source: 'understanding@11', understood: { ...understood, refined: { of: last.fn, said: p?.said ?? campus ?? cls ?? sec?.[0] } } };
      }
    }
    // Role routing: parents' own child, teachers' own class (Edition 11 commands).
    const kidIds = (ctx.childIds ?? []).filter(id => REGISTER.some(s => s.id === id));
    if (kidIds.length && tools.includes('my_child_overview') && !/report ?cards?|verify|admission|fees? for class/.test(t)) {
      const kid = REGISTER.find(s => s.id === kidIds[0]); const first = kid.name.split(' ')[0].toLowerCase();
      const aboutKid = new RegExp(`\\b(my (child|son|daughter|kid|ward|boy|girl)|${first}|he|she|his|her)\\b`).test(t) || /\b(child|son|daughter)\b/.test(t);
      if (/\b(fee statement|statement|receipts?|how much (fee|fees)? ?(have i|did i|i have)? ?paid|paid so far|payment history)\b/.test(t)) return { kind: 'call', fn: 'child_fee_statement', args: {}, missing: [], lang: 'en', source: 'understanding@11', understood };
      if (aboutKid && /\b(absent|leave|won'?t (come|be)|will not (come|be)|not (come|coming)|cannot come|can'?t come|not be able|sick|fever|unwell|ill|function|wedding|travel(ling)?|out of station)\b/.test(t)) {
        const p = parseDateRange(t.replace(/\btomorrow\b/, 'tomorrow'), today); const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
        const dayN = { monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 }; const dn = Object.keys(dayN).find(d => t.includes(d));
        let from = /\btomorrow\b/.test(t) ? tomorrow : /\btoday\b/.test(t) ? today : dn ? (() => { const cur = new Date(today + 'T00:00:00Z').getUTCDay(); const add = ((dayN[dn] - cur + 7) % 7) || 7; return new Date(Date.parse(today + 'T00:00:00Z') + add * 864e5).toISOString().slice(0, 10); })() : p?.from && p.from >= today ? p.from : undefined;
        let to = p?.to && p.to >= (from ?? today) && p.from !== p.to ? p.to : from;
        const span = t.match(/\b(?:for|next)\s+(\d|two|three|four|five)\s+days?\b/); if (span && from) { const n = { two: 2, three: 3, four: 4, five: 5 }[span[1]] ?? Number(span[1]); to = new Date(Date.parse(from + 'T00:00:00Z') + (n - 1) * 864e5).toISOString().slice(0, 10); }
        const reason = String(text).match(/\b(?:due to|because of|because|as (?:he|she) (?:has|is)|for (?:a |the )?)\s*([^.,;]{3,60})/i)?.[1]?.trim().replace(/\s+(from|on|till|until)\s.*$/i, '');
        return { kind: 'call', fn: 'request_child_leave', args: Object.fromEntries(Object.entries({ from, to, reason }).filter(([, v]) => v)), missing: [], lang: 'en', source: 'understanding@11', understood };
      }
      const focus = /\battendance|absent|present\b/.test(t) ? 'attendance' : /\b(fees?|dues?|pay|payment)\b/.test(t) ? 'fees' : /\b(marks|results?|scores?|grades?|performance|report)\b/.test(t) ? 'marks' : /\b(exams?|tests?)\b/.test(t) ? 'exams' : /\b(timetable|time table|periods?|classes today|schedule)\b/.test(t) ? 'timetable' : /\b(bus|transport|route|van)\b/.test(t) ? 'transport' : 'all';
      if (aboutKid || focus !== 'all' || /\b(how is|how'?s|doing|progress|overview|update)\b/.test(t)) return { kind: 'call', fn: 'my_child_overview', args: focus === 'all' ? {} : { focus }, missing: [], lang: 'en', source: 'understanding@11', understood };
    }
    if (tools.includes('my_class_today') && (ctx.sections ?? []).length && /\b(my class|my section|my students|class today|leave notes?)\b/.test(t) && !ANALYTIC_CUE.test(t) && !/\bmark\b/.test(t))
      return { kind: 'call', fn: 'my_class_today', args: {}, missing: [], lang: 'en', source: 'understanding@11', understood };
    // 3. Analytical questions → the Analyst (staff with the analyze tool).
    let r = await inner.interpret(n.text, ctx);
    if (r.kind !== 'call' && r.kind !== 'refuse' && n.text !== String(text).trim()) {   // never let cleaning make things worse
      const r0 = await inner.interpret(text, ctx); if (r0.kind === 'call' || r0.kind === 'refuse') { r = r0; understood.corrections = []; understood.expanded = false; }
    }
    const strong = ANALYTIC_CUE.test(t) && !/\b(report card|broadsheet|hall ticket|remind|send|notify|create|add|record|collect \d|mark attendance|schedule)\b/.test(t);
    if (tools.includes('analyze') && (strong || r.kind === 'unknown') && r.kind !== 'refuse') {
      const plan = parseAnalysis(n.text, { today, period: s => parseDateRange(s, today) });
      const vague = r.kind === 'unknown' && !strong && plan?.op === 'total' && !/\b(how much|how many|total|sum|what|show|list|give|tell)\b/.test(t);
      if (plan && !vague && (strong || r.kind === 'unknown')) {
        const keepBase = r.kind === 'call' && ['build_report', 'run_report', 'ask_finance', 'result_analysis', 'get_low_attendance'].includes(r.fn) && !/\b(compare|versus|why|trend|top|bottom|highest|lowest|average|which|most|least|rank|growth)\b/.test(t) && !/\b(main|north)\b.*\b(vs|versus)\b.*\b(main|north)\b/.test(t);
        if (/\bmy (class|section|students)\b/.test(t) && (ctx.sections ?? [])[0] && !plan.section_ref) { plan.section_ref = ctx.sections[0]; plan.class_ref = ctx.sections[0].split('-')[0]; }
        if (!keepBase) return { kind: 'call', fn: 'analyze', args: Object.fromEntries(Object.entries(plan).filter(([, v]) => v != null)), missing: [], lang: r.lang ?? 'en', source: 'analyst@11', understood: { ...understood, analysis: true } };
      }
    }
    if (r.kind !== 'unknown') return { ...r, understood };
    // 5. No dead ends: the closest things this person can do.
    const q = toks(n.text); const scored = new Map();
    const hasClass = /\b(class|grade)\s*\d|\b\d{1,2}\s*-?\s*[ab]\b/.test(t);
    const parentOnly = fn => /^portal\.own/.test(defs.find(d => d.name === fn)?.permission ?? '');
    for (const e of indexed) { if (!tools.includes(e.fn) || (parentOnly(e.fn) && !(ctx.childIds ?? []).length)) continue; let s = 0; for (const w of q) if (e.t.has(w)) s += 1; if (!s) continue; const props = defs.find(d => d.name === e.fn)?.input_schema?.properties ?? {}; const score = s / Math.sqrt(q.size * e.t.size) + (hasClass && (props.class_ref || props.section_ref) ? 0.3 : 0); const prev = scored.get(e.fn); if (!prev || score > prev.score) scored.set(e.fn, { fn: e.fn, score, say: e.say ?? e.text }); }
    const cands = [...scored.values()].sort((a, b) => b.score - a.score).filter(c => c.score >= 0.2).slice(0, 4).map(c => ({ fn: c.fn, say: c.say, label: (defs.find(d => d.name === c.fn)?.description ?? c.fn).split(/[:—]/)[0].replace(/\s*\(.*$/, '') }));
    return { ...r, understood, candidates: cands, kind: cands.length ? 'suggest' : 'unknown', message: cands.length ? 'I’m not completely sure what you need. Did you mean one of these?' : r.message };
  }

  return {
    name: `understanding@11 + ${inner.name ?? 'interpreter'}`,
    async interpret(text, ctx) {
      const parts = String(text).split(STEP_SPLIT).map(s => s.trim()).filter(Boolean);
      if (parts.length >= 2 && parts.length <= 4) {
        const steps = [];
        for (const [i, p] of parts.entries()) {
          const pc = p.replace(/^(also|then)\s+/i, '');
          if (i > 0 && FOLLOW.test(pc) && followUpIntent(pc)) { steps.push({ kind: 'followup', text: pc }); continue; }
          let r = await interpretOne(i > 0 ? pc : p, { ...ctx, context: i ? {} : ctx.context });
          if (i > 0 && r.kind !== 'call') { const r2 = await interpretOne(`${pc} ${parts[i - 1]}`, { ...ctx, context: {} }); if (r2.kind === 'call') r = { ...r2, understood: { ...r2.understood, text: pc } }; }
          if (r.kind !== 'call') { steps.length = 0; break; }
          steps.push(r);
        }
        if (steps.length >= 2) return { kind: 'multi', steps, lang: 'en', source: 'understanding@11', understood: { steps: steps.length, text } };
      }
      return interpretOne(text, ctx);
    },
    interpretEdit: (...a) => inner.interpretEdit(...a),
    get gate() { return inner.gate; },
  };
}
