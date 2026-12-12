// Report Card Studio — configurable report cards for Nigerian (and other three-term) schools.
// Pure JavaScript: runs in the server and in the browser demo. Everything a school varies is configuration:
// assessment components and maxima, grading scale, how each term is computed (term only, with previous-term columns,
// cumulative average, weighted cumulative), positions, class statistics, domains, promotion rules, remarks and layout.

import { sha256 } from './cc-hash.js';

/** One verification code per card: derived from the card's own figures + its batch, so a changed card no longer matches. */
export const cardCodes = (res, classId, session, term) => Object.fromEntries(res.rows.map(r => [r.student.id, sha256(JSON.stringify({ s: r.student.id, a: r.average, t: r.term_total, sub: r.subjects.map(x => x.score), b: classId + session + term })).slice(0, 12).toUpperCase().match(/.{4}/g).join('-')]));

export const SCALES = {
  WAEC: { name: 'WAEC / NECO (A1–F9)', bands: [['A1', 75, 'Excellent'], ['B2', 70, 'Very Good'], ['B3', 65, 'Good'], ['C4', 60, 'Credit'], ['C5', 55, 'Credit'], ['C6', 50, 'Credit'], ['D7', 45, 'Pass'], ['E8', 40, 'Pass'], ['F9', 0, 'Fail']] },
  PRIMARY_AF: { name: 'Primary (A–F)', bands: [['A', 70, 'Excellent'], ['B', 60, 'Very Good'], ['C', 50, 'Good'], ['D', 45, 'Fair'], ['E', 40, 'Poor'], ['F', 0, 'Fail']] },
  EARLY_YEARS: { name: 'Early years (descriptive)', bands: [['A', 80, 'Outstanding'], ['B', 65, 'Very Good'], ['C', 50, 'Good'], ['D', 40, 'Fair'], ['E', 0, 'Needs support']] },
};
export const TERM_MODES = {
  TERM_ONLY: 'This term only',
  TERM_WITH_PREVIOUS: 'This term, with earlier term totals shown for reference',
  CUMULATIVE_AVERAGE: 'Cumulative: average of the term totals so far',
  WEIGHTED: 'Cumulative: weighted average of the term totals (e.g. 30/30/40)',
};
const DOMAIN_SCALE = [[5, 'Excellent'], [4, 'Very Good'], [3, 'Good'], [2, 'Poor'], [1, 'Very Poor']];

const base = {
  total_max: 100, decimals: 2, ranking: 'competition', scale: 'WAEC',
  show: { position: true, number_in_class: true, subject_position: false, class_stats: false, grading_key: true, domains: true, photo: true, attendance: true, age: true },
  domains: { affective: true, psychomotor: true, scale: DOMAIN_SCALE },
  promotion: { enabled: true, basis: 'cumulative', pass_mark: 50, trial_mark: 40, required: [] },
  absent_counts_as_zero: true, theme: '#12A834', layout: 'classic',
};
/** Ready-made setups a school starts from. Every field stays editable. */
export const PRESETS = {
  'ng-sample-tae': { ...base, name: 'Test · Assignment · Exam (matches the supplied sample)', level_hint: 'Nursery / KG / Primary',
    components: [{ key: 'test', label: 'Test', max: 30 }, { key: 'assignment', label: 'Assignment', max: 20 }, { key: 'exam', label: 'Exam', max: 70 }],
    term_modes: { 1: 'TERM_ONLY', 2: 'TERM_WITH_PREVIOUS', 3: 'CUMULATIVE_AVERAGE' }, weights: { 1: 1, 2: 1, 3: 1 },
    note: 'Fits every score on the sample cards: Test up to 30, Assignment up to 20, Exam up to 70, total capped at 100.' },
  'ng-jss-40-60': { ...base, name: 'CA1 20 · CA2 20 · Exam 60 (secondary 40/60)', level_hint: 'JSS / SSS', theme: '#1F4E9C',
    components: [{ key: 'ca1', label: '1st CA', max: 20 }, { key: 'ca2', label: '2nd CA', max: 20 }, { key: 'exam', label: 'Exam', max: 60 }],
    term_modes: { 1: 'TERM_ONLY', 2: 'TERM_ONLY', 3: 'CUMULATIVE_AVERAGE' }, weights: { 1: 1, 2: 1, 3: 1 },
    show: { ...base.show, subject_position: true, class_stats: true },
    promotion: { enabled: true, basis: 'cumulative', pass_mark: 50, trial_mark: 40, required: [{ subject: 'eng', min: 40 }, { subject: 'mth', min: 40 }] } },
  'ng-primary-30-70': { ...base, name: 'CA1 15 · CA2 15 · Exam 70 (primary 30/70)', level_hint: 'Primary', scale: 'PRIMARY_AF', theme: '#7A3FB8',
    components: [{ key: 'ca1', label: '1st CA', max: 15 }, { key: 'ca2', label: '2nd CA', max: 15 }, { key: 'exam', label: 'Exam', max: 70 }],
    term_modes: { 1: 'TERM_ONLY', 2: 'TERM_ONLY', 3: 'CUMULATIVE_AVERAGE' }, weights: { 1: 1, 2: 1, 3: 1 } },
  'ng-weighted-session': { ...base, name: 'CA 40 · Exam 60, weighted session (30/30/40)', level_hint: 'Any', theme: '#B5541C',
    components: [{ key: 'ca', label: 'CA', max: 40 }, { key: 'exam', label: 'Exam', max: 60 }],
    term_modes: { 1: 'TERM_ONLY', 2: 'CUMULATIVE_AVERAGE', 3: 'WEIGHTED' }, weights: { 1: 30, 2: 30, 3: 40 } },
};

const r2 = (v, d = 2) => Math.round((v + Number.EPSILON) * 10 ** d) / 10 ** d;
export const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
/** The grading scale a set-up uses: a named one, or the school's own bands (scale 'CUSTOM'). */
export const scaleOf = cfg => cfg.scale === 'CUSTOM' && cfg.custom_scale ? cfg.custom_scale : SCALES[cfg.scale] ?? SCALES.WAEC;
export function gradeOf(scale, score) {
  const sc = typeof scale === 'string' ? SCALES[scale] : scale;
  const b = sc.bands.find(([, min]) => score >= min) ?? sc.bands.at(-1);
  return { grade: b[0], remark: b[2] };
}
/** Competition ranking ("1, 2, 2, 4"): tied scores share a position; the next position is skipped. */
export function rank(entries) {
  const sorted = [...entries].filter(e => e.value != null).sort((a, b) => b.value - a.value);
  const pos = {}; sorted.forEach((e, i) => { pos[e.id] = i > 0 && sorted[i - 1].value === e.value ? pos[sorted[i - 1].id] : i + 1; });
  return pos;
}
export const ageOn = (dob, date) => { if (!dob || !date) return null; const a = new Date(dob), b = new Date(date); let y = b.getUTCFullYear() - a.getUTCFullYear(); if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) y--; return y; };

/** Total for one student in one subject for one term. Missing component → null (incomplete). 'ABS' → 0 if configured. 'EX' → exempt. */
export function subjectTotal(cfg, row) {
  if (!row) return { total: null, missing: cfg.components.map(c => c.key) };
  if (Object.values(row).includes('EX')) return { total: null, exempt: true, missing: [] };
  const missing = cfg.components.filter(c => row[c.key] == null || row[c.key] === '').map(c => c.key);
  if (missing.length) return { total: null, missing };
  const vals = cfg.components.map(c => row[c.key] === 'ABS' ? (cfg.absent_counts_as_zero ? 0 : null) : Number(row[c.key]));
  if (vals.some(v => v == null)) return { total: null, missing: [] };
  return { total: vals.reduce((s, v) => s + v, 0), missing: [], absent: Object.values(row).includes('ABS') };
}

/** Compute one class's results for a term in a given mode. Returns per-student results + class statistics. */
export function computeTerm(cls, cfg, session, term, { mode } = {}) {
  mode = mode ?? cfg.term_modes[term] ?? 'TERM_ONLY';
  const S = cls.scores[session] ?? {}; const subjects = cls.subjects; const terms = [1, 2, 3].filter(t => t <= term);
  const tot = (t, sid, subj) => subjectTotal(cfg, S[t]?.[sid]?.[subj]);
  const cumulative = mode === 'CUMULATIVE_AVERAGE' || mode === 'WEIGHTED';
  const rows = cls.students.map(st => {
    const subjRows = subjects.map(sub => {
      const cur = tot(term, st.id, sub.id);
      const prev = terms.filter(t => t < term).map(t => ({ term: t, total: tot(t, st.id, sub.id).total }));
      let score = cur.total;
      if (cumulative && cur.total != null) {
        const all = [...prev.filter(p => p.total != null), { term, total: cur.total }];
        if (mode === 'WEIGHTED') { const w = all.reduce((s, p) => s + (cfg.weights?.[p.term] ?? 1), 0); score = all.reduce((s, p) => s + p.total * (cfg.weights?.[p.term] ?? 1), 0) / w; }
        else score = all.reduce((s, p) => s + p.total, 0) / all.length;
      }
      const g = score != null ? gradeOf(scaleOf(cfg), r2(score, cfg.decimals)) : null;
      return { subject: sub.id, name: sub.name, components: S[term]?.[st.id]?.[sub.id] ?? {}, term_total: cur.total, previous: prev, score: score != null ? r2(score, cfg.decimals) : null, exempt: !!cur.exempt, missing: cur.missing ?? [], ...(g ?? {}) };
    });
    const taken = subjRows.filter(r => !r.exempt);
    const complete = taken.every(r => r.score != null);
    const termSum = taken.reduce((s, r) => s + (r.term_total ?? 0), 0);
    const average = complete && taken.length ? r2(taken.reduce((s, r) => s + r.score, 0) / taken.length, cfg.decimals) : null;
    const prevSums = terms.filter(t => t < term).map(t => ({ term: t, sum: taken.reduce((s, r) => s + (r.previous.find(p => p.term === t)?.total ?? 0), 0) }));
    return { student: st, subjects: subjRows, complete, term_total: termSum, previous_totals: prevSums, average, ...(average != null ? gradeOf(scaleOf(cfg), average) : {}),
      present: cls.present[session]?.[term]?.[st.id] ?? null, domains: cls.domains[session]?.[term]?.[st.id] ?? null, remarks: cls.remarks[session]?.[term]?.[st.id] ?? {} };
  });
  // Positions, subject positions and class statistics (only over complete results).
  const pos = rank(rows.map(r => ({ id: r.student.id, value: r.average })));
  const stats = {};
  for (const sub of subjects) {
    const vals = rows.map(r => ({ id: r.student.id, value: r.subjects.find(x => x.subject === sub.id).score })).filter(v => v.value != null);
    const sp = rank(vals);
    stats[sub.id] = vals.length ? { highest: Math.max(...vals.map(v => v.value)), lowest: Math.min(...vals.map(v => v.value)), average: r2(vals.reduce((s, v) => s + v.value, 0) / vals.length), entered: vals.length } : { entered: 0 };
    for (const r of rows) { const x = r.subjects.find(y => y.subject === sub.id); x.position = sp[r.student.id] ?? null; x.stats = stats[sub.id]; }
  }
  const ranked = rows.filter(r => r.average != null);
  for (const r of rows) {
    r.position = pos[r.student.id] ?? null; r.in_class = ranked.length;
    r.promotion = (term === 3 && cfg.promotion?.enabled && r.average != null) ? promotionOf(cfg, cls, r) : null;
    r.suggested = suggestRemarks(r, rows, cfg, cls, session, term);
  }
  const avgs = ranked.map(r => r.average);
  return { class: { id: cls.id, name: cls.name, arm: cls.arm, teacher: cls.teacher, level: cls.level }, session, term, mode, mode_label: TERM_MODES[mode], cumulative,
    rows, stats, summary: { students: rows.length, complete: ranked.length, class_average: avgs.length ? r2(avgs.reduce((a, b) => a + b, 0) / avgs.length) : null, highest: avgs.length ? Math.max(...avgs) : null, lowest: avgs.length ? Math.min(...avgs) : null,
      passed: ranked.filter(r => r.average >= (cfg.promotion?.pass_mark ?? 50)).length } };
}

export function promotionOf(cfg, cls, r) {
  const p = cfg.promotion; const next = cls.next ?? null;
  const failedReq = (p.required ?? []).filter(q => (r.subjects.find(s => s.subject === q.subject)?.score ?? 0) < q.min).map(q => cls.subjects.find(s => s.id === q.subject)?.name);
  if (r.average >= p.pass_mark && !failedReq.length) return { status: 'PROMOTED', text: `Promoted to ${next}` };
  if (r.average >= p.trial_mark) return { status: 'TRIAL', text: `Promoted on trial to ${next}${failedReq.length ? ` (below ${p.required[0]?.min}% in ${failedReq.join(', ')})` : ''}` };
  return { status: 'REPEAT', text: `Advised to repeat ${cls.name}` };
}

// ── Remarks: suggested from performance and trend; teachers can always overwrite ─────────────────────────────
const BANK = {
  class: [[75, ['An excellent result. {first} works with real dedication. Keep it up!', 'Outstanding performance this term. Well done, {first}!']],
    [65, ['A very good result. {first} is attentive and hardworking.', 'Very good work. With a little more effort {first} can reach excellence.']],
    [50, ['A fair result. {first} should pay more attention to {weak}.', 'Good effort. More practice in {weak} will help.']],
    [40, ['{first} needs closer attention, especially in {weak}. We will work together on this.']],
    [0, ['{first} needs much more support in {weak}. Please see the class teacher.']]],
  head: [[75, ['Excellent result. Keep it up.', 'An outstanding result. Well done.']], [65, ['A very good result. Aim higher.', 'Very good. Keep working hard.']],
    [50, ['A fair result. There is room for improvement.']], [40, ['Below expectation. Extra support is advised.']], [0, ['Poor result. Parents should see the Head Teacher.']]],
};
export function suggestRemarks(r, rows, cfg, cls, session, term) {
  if (r.average == null) return { class_teacher: '', head_teacher: '' };
  const first = r.student.name.split(' ')[0];
  const weak = [...r.subjects].filter(s => s.score != null).sort((a, b) => a.score - b.score).slice(0, 2).map(s => s.name).join(' and ');
  const pick = (bank, i) => { const opts = bank.find(([min]) => r.average >= min)[1]; return opts[i % opts.length]; };
  const i = r.student.name.length;
  let trend = '';
  const prevSum = r.previous_totals.at(-1);
  if (prevSum && !['CUMULATIVE_AVERAGE', 'WEIGHTED'].includes(cfg.term_modes[term])) {
    const n = r.subjects.filter(s => !s.exempt).length; const pAvg = prevSum.sum / n;
    if (r.average - pAvg >= 3) trend = ` Improved from ${r2(pAvg).toFixed(2)}% last term.`; else if (pAvg - r.average >= 3) trend = ` Dropped from ${r2(pAvg).toFixed(2)}% last term; let us work on this.`;
  }
  return { class_teacher: pick(BANK.class, i).replace('{first}', first).replace('{first}', first).replace('{weak}', weak) + trend, head_teacher: pick(BANK.head, i) };
}

// ── Data checks before generating ─────────────────────────────────────────────────────────────────────────────
const KNOWN_SUBJECTS = ['English Language', 'English Studies', 'Mathematics', 'Basic Science', 'Basic Technology', 'Social Studies', 'Civic Education', 'Colouring', 'Rhymes', 'Speech Training', 'Health Habit', 'Social Habit', 'Bible Knowledge', 'Physical Health Education', 'Business Studies', 'Computer Studies', 'Yoruba Language', 'Igbo Language', 'Hausa Language', 'Christian Religious Studies', 'Islamic Religious Studies', 'Agricultural Science', 'Home Economics', 'French', 'Cultural and Creative Arts', 'Physics', 'Chemistry', 'Biology', 'Economics', 'Government', 'Literature in English', 'Geography', 'Further Mathematics', 'Handwriting', 'Quantitative Reasoning', 'Verbal Reasoning'];
const lev = (a, b) => { a = a.toLowerCase(); b = b.toLowerCase(); const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
export function spellSuggest(name) { if (KNOWN_SUBJECTS.some(k => k.toLowerCase() === name.toLowerCase())) return null; const best = KNOWN_SUBJECTS.map(k => [k, lev(k, name)]).sort((x, y) => x[1] - y[1])[0]; return best && best[1] <= 2 ? best[0] : null; }

export function checks(cls, cfg, session, term, termInfo, res) {
  const out = []; const add = (severity, code, text, where) => out.push({ severity, code, text, where });
  const S = cls.scores[session]?.[term] ?? {};
  for (const sub of cls.subjects) {
    const sug = spellSuggest(sub.name); if (sug) add('info', 'SPELLING', `Subject "${sub.name}" — did you mean "${sug}"?`, sub.name);
    const missing = []; const over = [];
    for (const st of cls.students) {
      const row = S[st.id]?.[sub.id];
      for (const c of cfg.components) {
        const v = row?.[c.key];
        if (v == null || v === '') missing.push(`${st.name} (${c.label})`);
        else if (!['ABS', 'EX'].includes(v) && (isNaN(Number(v)) || Number(v) < 0 || Number(v) > c.max)) over.push(`${st.name}: ${c.label} ${v} (max ${c.max})`);
      }
      const t = subjectTotal(cfg, row).total; if (t != null && t > cfg.total_max) over.push(`${st.name}: total ${t} > ${cfg.total_max}`);
    }
    if (missing.length) add('error', 'MISSING_SCORES', `${sub.name}: ${missing.length} score${missing.length > 1 ? 's' : ''} not entered`, missing.slice(0, 6).join(', ') + (missing.length > 6 ? ` … +${missing.length - 6}` : ''));
    if (over.length) add('error', 'OUT_OF_RANGE', `${sub.name}: ${over.length} score${over.length > 1 ? 's' : ''} above the maximum`, over.slice(0, 4).join('; '));
  }
  if (!termInfo?.days_opened) add('warn', 'DAYS_OPENED', 'Days school opened is not set for this term', 'Term setup');
  if (!termInfo?.next_term_begins) add('warn', 'NEXT_TERM', 'Next term resumption date is not set', 'Term setup');
  const pres = cls.present[session]?.[term] ?? {};
  const noAtt = cls.students.filter(s => pres[s.id] == null); if (noAtt.length) add('warn', 'ATTENDANCE', `${noAtt.length} students have no attendance count`, noAtt.slice(0, 5).map(s => s.name).join(', '));
  const bad = cls.students.filter(s => pres[s.id] != null && termInfo?.days_opened && pres[s.id] > termInfo.days_opened); if (bad.length) add('error', 'ATTENDANCE_RANGE', `${bad.length} students attended more days than the school opened`, bad.map(s => s.name).join(', '));
  const dom = cls.domains[session]?.[term] ?? {}; const noDom = cls.students.filter(s => !dom[s.id]); if (cfg.show.domains && noDom.length) add('warn', 'DOMAINS', `${noDom.length} students have no affective/psychomotor ratings`, noDom.slice(0, 5).map(s => s.name).join(', '));
  const noDob = cls.students.filter(s => !s.dob); if (cfg.show.age && noDob.length) add('warn', 'AGE', `${noDob.length} students have no date of birth, so age will be blank`, noDob.slice(0, 5).map(s => s.name).join(', '));
  const rem = cls.remarks[session]?.[term] ?? {}; const custom = Object.values(rem).map(x => x.class_teacher).filter(Boolean);
  if (custom.length > 3 && new Set(custom).size === 1) add('info', 'SAME_REMARK', 'Every student has the same class teacher remark; suggested remarks reflect each result', 'Remarks');
  const notRemarked = cls.students.filter(s => !rem[s.id]?.class_teacher).length;
  if (notRemarked) add('info', 'REMARKS', `${notRemarked} students will use the suggested remarks (editable before publishing)`, 'Remarks');
  return { ok: !out.some(x => x.severity === 'error'), errors: out.filter(x => x.severity === 'error').length, warnings: out.filter(x => x.severity === 'warn').length, items: out };
}

// ── Rendering: the printed report card (A4), the class broadsheet (A4 landscape) and the print pack ───────────
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtD = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const f2 = v => v == null ? '' : Number(v).toFixed(2);
const initials = n => n.split(/\s+/).filter(w => /^[A-Z]/.test(w)).map(w => w[0]).join('').slice(0, 3);
function logoSvg(school, color) {
  return `<svg viewBox="0 0 100 100" width="74" height="74" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="#fff" stroke="${color}" stroke-width="5"/><circle cx="50" cy="50" r="36" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="3 3"/><text x="50" y="58" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="24" fill="${color}">${esc(initials(school.name))}</text></svg>`;
}
const sigSvg = color => `<svg viewBox="0 0 160 46" width="130" height="38" aria-hidden="true"><path d="M6 32 C 20 6, 28 40, 40 22 S 58 10, 66 28 S 84 38, 96 18 C 104 8, 112 34, 124 26 S 146 20, 154 24" fill="none" stroke="#1d2c5a" stroke-width="2.2" stroke-linecap="round"/></svg>`;

export const CARD_CSS = c => `@page{size:A4;margin:9mm}*{box-sizing:border-box}body{margin:0;font-family:Poppins,Inter,"Segoe UI",system-ui,sans-serif;color:#1c2238;font-size:9.4pt}
.card{border:3mm solid ${c};border-radius:3mm;padding:4mm 5.5mm 3mm;position:relative;height:278mm;break-after:page;overflow:hidden}.card:last-child{break-after:auto}
.wmk{position:absolute;left:50%;top:52%;transform:translate(-50%,-50%);opacity:.06;pointer-events:none}
.hd{display:grid;grid-template-columns:22mm 1fr 24mm;gap:3mm;align-items:center}.hd h1{margin:0;text-align:center;font-size:14.5pt;line-height:1.15;letter-spacing:.02em;color:#2b3250}.hd .ad{text-align:center;font-size:8.6pt;color:#4a5170}.hd .mt{text-align:center;font-size:8pt;color:${c};font-weight:600;letter-spacing:.06em;text-transform:uppercase;margin-top:1mm}
.ph{width:23mm;height:26mm;border:1.2mm solid ${c};border-radius:2.5mm;display:grid;place-items:center;font-size:16pt;font-weight:700;color:${c};background:#f2fbf3;overflow:hidden}.ph img{width:100%;height:100%;object-fit:cover}.hd img.logo{width:20mm;height:20mm;object-fit:contain}img.sig{max-height:11mm;max-width:45mm;object-fit:contain}
.title{margin:2mm 0 1.2mm;text-align:center;font-weight:700;font-size:10.5pt;letter-spacing:.08em;color:#fff;background:${c};border-radius:1.5mm;padding:1.2mm}
.info{display:grid;grid-template-columns:1fr 1fr;column-gap:8mm;row-gap:0;margin-bottom:2mm}.info div{display:grid;grid-template-columns:35mm 1fr;border-bottom:.25mm solid #cfd3de;padding:.75mm 0;white-space:nowrap}.info span{color:#4a5170}.info b{font-weight:600}
table{width:100%;border-collapse:collapse}.sc th{background:${c};color:#fff;font-size:7.6pt;font-weight:600;padding:1.1mm .8mm;border:.25mm solid #fff;line-height:1.15}.sc td{border:.25mm solid #cfd3de;padding:.75mm 1.1mm;text-align:center;font-size:8.4pt}.sc td:first-child{text-align:left;font-weight:500;text-transform:uppercase;font-size:8pt}
.sc tfoot td{font-weight:700;background:#f3f5f9}.sc .cum{font-weight:700}.sc th small{display:block;font-weight:400;opacity:.85;font-size:6.8pt}
.low{color:#c0392b;font-weight:600}.bot{display:grid;grid-template-columns:1.05fr .75fr 1.25fr 1.15fr;gap:2.2mm;margin-top:2mm;align-items:start}
.k th{background:${c};color:#fff;font-size:7.2pt;padding:.8mm;font-weight:600}.k td{border:.25mm solid #cfd3de;font-size:7.2pt;padding:.5mm 1.1mm}.k td.t{text-align:center;width:4.2mm}
.rem{display:grid;grid-template-columns:1fr 1fr;gap:6mm;margin-top:2mm}.rem div span{display:block;color:#4a5170;font-size:8pt}.rem div p{margin:.6mm 0 0;border-bottom:.25mm solid #9aa1b5;padding-bottom:.8mm;min-height:8mm;font-size:8.8pt}
.ft{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6mm;margin-top:2mm;align-items:end}.ft span{color:#4a5170;font-size:8pt;display:block}.ft .ln{border-bottom:.25mm solid #9aa1b5;min-height:10mm;display:flex;align-items:flex-end}
.promo{margin-top:1.8mm;border:.5mm solid ${c};border-radius:1.5mm;padding:1.6mm 3mm;font-weight:700;display:flex;justify-content:space-between;background:#f2fbf3}
.prov{position:absolute;left:5.5mm;right:5.5mm;bottom:2.5mm;font-size:6.9pt;color:#6b7290;display:flex;justify-content:space-between;border-top:.25mm dashed #cfd3de;padding-top:1.2mm}
.draft{position:absolute;top:40%;left:0;right:0;text-align:center;font-size:44pt;font-weight:800;color:rgba(192,57,43,.11);transform:rotate(-24deg)}`;

export function renderCard(res, r, cfg, school, termInfo, { draft = false, verification = null, docNo = null, issued = null } = {}) {
  const c = cfg.theme ?? school.theme; const comps = cfg.components; const cum = res.cumulative;
  const prevCols = (res.mode !== 'TERM_ONLY') ? [1, 2].filter(t => t < res.term) : [];
  const tn = ['', '1st', '2nd', '3rd'];
  const head = `<tr><th style="width:26%">Subjects</th>${prevCols.map(t => `<th>${tn[t]} Term<br>Total</th>`).join('')}${comps.map(k => `<th>${esc(k.label)}<small>/${k.max}</small></th>`).join('')}<th>${prevCols.length ? `${tn[res.term]} Term<br>Total` : 'Total'}<small>/${cfg.total_max}</small></th>${cum ? `<th>Cumulative${res.mode === 'WEIGHTED' ? '<small>weighted</small>' : ''}</th>` : ''}${cfg.show.class_stats ? '<th>Class<br>Avg</th><th>High</th><th>Low</th>' : ''}${cfg.show.subject_position ? '<th>Pos.</th>' : ''}<th>Remark</th><th>Grade</th></tr>`;
  const body = r.subjects.map(s => `<tr><td>${esc(s.name)}</td>${prevCols.map(t => `<td>${s.previous.find(p => p.term === t)?.total ?? '–'}</td>`).join('')}${comps.map(k => `<td>${s.exempt ? '–' : esc(s.components[k.key] ?? '')}</td>`).join('')}<td>${s.term_total ?? (s.exempt ? 'EX' : '')}</td>${cum ? `<td class="cum">${s.score != null ? f2(s.score) + ' %' : ''}</td>` : ''}${cfg.show.class_stats ? `<td>${f2(s.stats.average)}</td><td>${s.stats.highest ?? ''}</td><td>${s.stats.lowest ?? ''}</td>` : ''}${cfg.show.subject_position ? `<td>${s.position ? ordinal(s.position) : ''}</td>` : ''}<td class="${s.grade && /F|E8|E$/.test(s.grade) ? 'low' : ''}">${esc(s.remark ?? '')}</td><td class="${s.grade && /^F/.test(s.grade) ? 'low' : ''}"><b>${esc(s.grade ?? '')}</b></td></tr>`).join('');
  const span = 1 + prevCols.length + comps.length;
  const foot = `<tr><td>TOTAL</td>${prevCols.map(t => `<td>${r.previous_totals.find(p => p.term === t)?.sum ?? ''}</td>`).join('')}${comps.map(() => '<td></td>').join('')}<td>${r.term_total}</td>${cum ? `<td class="cum">${f2(r.average)} %</td>` : ''}${cfg.show.class_stats ? '<td></td><td></td><td></td>' : ''}${cfg.show.subject_position ? '<td></td>' : ''}<td></td><td></td></tr>`;
  const scale = scaleOf(cfg).bands.map((b, i, a) => `<tr><td><b>${b[0]}</b></td><td>${b[1]} – ${i === 0 ? 100 : a[i - 1][1] - 1}</td><td>${b[2]}</td></tr>`).join('');
  const dom = (list, vals) => list.map(([k, l]) => `<tr><td>${l}</td>${[1, 2, 3, 4, 5].map(n => `<td class="t">${vals?.[k] === n ? '✓' : ''}</td>`).join('')}</tr>`).join('');
  const age = cfg.show.age ? ageOn(r.student.dob, termInfo?.end) : null;
  const rem = { class_teacher: r.remarks.class_teacher || r.suggested.class_teacher, head_teacher: r.remarks.head_teacher || r.suggested.head_teacher };
  return `<section class="card">${draft ? '<div class="draft">DRAFT · NOT PUBLISHED</div>' : ''}<div class="wmk">${school.logo ? `<img src="${esc(school.logo)}" alt="" style="width:420px;height:420px;object-fit:contain">` : logoSvg(school, c).replace('width="74" height="74"', 'width="420" height="420"')}</div>
  <div class="hd"><div>${school.logo ? `<img class="logo" src="${esc(school.logo)}" alt="">` : logoSvg(school, c)}</div><div><h1>${esc(school.name.toUpperCase())}</h1><div class="ad">${esc(school.address)}</div><div class="mt">“${esc(school.motto)}”</div></div><div class="ph">${r.student.photo ? `<img src="${esc(r.student.photo)}" alt="">` : esc(initials(r.student.name))}</div></div>
  <div class="title">${esc(termInfo?.name?.toUpperCase() ?? '')} ${cum ? 'CUMULATIVE ' : ''}REPORT CARD · ${esc(res.session)} SESSION</div>
  <div class="info"><div><span>Name of Student:</span><b>${esc(r.student.name)}</b></div><div><span>Age:</span><b>${age != null ? age + ' years' : ''}</b></div>
  <div><span>Session:</span><b>${esc(res.session.replace('/', ' / '))}</b></div><div><span>Gender:</span><b>${esc(r.student.gender)}</b></div>
  <div><span>Student ID #:</span><b>${esc(r.student.id)}</b></div><div><span>Term:</span><b>${esc(termInfo?.name ?? '')}</b></div>
  <div><span>Class / Arm:</span><b>${esc(res.class.name)} / ${esc(res.class.arm)}</b></div><div><span>Days school opened:</span><b>${termInfo?.days_opened ?? ''}</b></div>
  <div><span>Overall (%) / Grade:</span><b>${r.average != null ? `${f2(r.average)} / ${r.grade} – ${r.remark}` : 'Incomplete'}</b></div><div><span>Days attended:</span><b>${r.present ?? ''}</b></div>
  <div><span>Position:</span><b>${cfg.show.position && r.position ? `${ordinal(r.position)}${cfg.show.number_in_class ? ` out of ${r.in_class}` : ''}` : ''}</b></div><div><span>Next term begins:</span><b>${fmtD(termInfo?.next_term_begins)}</b></div></div>
  <table class="sc"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table>
  ${r.promotion ? `<div class="promo"><span>${esc(r.promotion.text)}</span><span>Session average ${f2(r.average)} %</span></div>` : ''}
  <div class="bot"><table class="k"><tr><th colspan="3">Grading System</th></tr>${scale}</table>
  <table class="k"><tr><th>Scale</th></tr>${cfg.domains.scale.map(([n, l]) => `<tr><td>${n} – ${l}</td></tr>`).join('')}</table>
  ${cfg.show.domains ? `<table class="k"><tr><th>${esc(cfg.domains.lists?.affective?.title ?? 'Affective Areas')}</th>${[1, 2, 3, 4, 5].map(n => `<th>${n}</th>`).join('')}</tr>${dom(cfg.domains.lists?.affective?.items ?? AFF, r.domains?.affective)}</table><table class="k"><tr><th>${esc(cfg.domains.lists?.psychomotor?.title ?? 'Psychomotor Skills')}</th>${[1, 2, 3, 4, 5].map(n => `<th>${n}</th>`).join('')}</tr>${dom(cfg.domains.lists?.psychomotor?.items ?? PSY, r.domains?.psychomotor)}</table>` : ''}</div>
  <div class="rem"><div><span>Class Teacher's Remarks (${esc(res.class.teacher)}):</span><p>${esc(rem.class_teacher)}</p></div><div><span>${esc(cfg.labels?.head ?? 'Head Teacher')}'s Remarks:</span><p>${esc(rem.head_teacher)}</p></div></div>
  <div class="ft"><div><span>${esc(cfg.labels?.head ?? 'Head Teacher')}'s Signature:</span><div class="ln">${draft ? '' : school.signature ? `<img class="sig" src="${esc(school.signature)}" alt="">` : sigSvg(c)}</div></div><div><span>Date of issue:</span><div class="ln">${fmtD(issued ?? termInfo?.issue_date)}</div></div><div><span>School stamp:</span><div class="ln"></div></div></div>
  <div class="prov"><span>Generated by LearnX Report Card Studio${docNo ? ' · ' + esc(docNo) : ''}</span><span style="white-space:nowrap">${verification ? 'Verification code ' + esc(verification) : 'Draft · not published'}</span></div></section>`;
}
const AFF = [['honesty', 'Honesty'], ['leadership', 'Leadership'], ['punctuality', 'Punctuality'], ['cleanliness', 'Cleanliness'], ['attentiveness', 'Attentiveness']];
const PSY = [['maturity', 'Maturity'], ['attendance', 'Attendance'], ['politeness', 'Politeness']];

export function renderCards(res, rows, cfg, school, termInfo, opts = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(res.class.arm)} · ${esc(termInfo?.name)} · report cards</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap"><style>${CARD_CSS(cfg.theme ?? school.theme)}</style></head><body>${rows.map(r => renderCard(res, r, cfg, school, termInfo, { ...opts, docNo: opts.docNo ? `${opts.docNo}/${r.student.id}` : null, verification: opts.verify ? opts.verify(r) : null })).join('')}</body></html>`;
}

export function renderBroadsheet(res, cfg, school, termInfo, { draft = true } = {}) {
  const c = cfg.theme ?? school.theme; const subs = res.rows[0]?.subjects ?? [];
  const sorted = [...res.rows].sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
  return `<!doctype html><html><head><meta charset="utf-8"><title>Broadsheet ${esc(res.class.arm)} ${esc(termInfo?.name)}</title><style>@page{size:A4 landscape;margin:8mm}body{font-family:Inter,system-ui,sans-serif;color:#1c2238;font-size:8pt;margin:0}
h1{font-size:13pt;margin:0}.sub{color:#4a5170;margin:1mm 0 3mm}table{border-collapse:collapse;width:100%}th{background:${c};color:#fff;font-size:7pt;padding:1.2mm .8mm;border:.2mm solid #fff;writing-mode:horizontal-tb}td{border:.2mm solid #cfd3de;padding:.9mm 1mm;text-align:center}td.n{text-align:left;white-space:nowrap}tfoot td{background:#f3f5f9;font-weight:600}.low{color:#c0392b;font-weight:600}tr:nth-child(even) td{background:#fafbfd}
.draft{position:fixed;top:40%;left:0;right:0;text-align:center;font-size:40pt;font-weight:800;color:rgba(192,57,43,.09);transform:rotate(-14deg)}</style></head><body>${draft ? '<div class="draft">DRAFT</div>' : ''}
<h1>${esc(school.name)} · Broadsheet</h1><div class="sub">${esc(res.class.name)} / ${esc(res.class.arm)} · ${esc(termInfo?.name)} · ${esc(res.session)} · ${esc(TERM_MODES[res.mode])} · class teacher ${esc(res.class.teacher)}</div>
<table><thead><tr><th>Pos.</th><th>Student</th><th>ID</th>${subs.map(s => `<th>${esc(s.name)}</th>`).join('')}<th>Total</th><th>Average</th><th>Grade</th>${res.term === 3 ? '<th>Promotion</th>' : ''}</tr></thead>
<tbody>${sorted.map(r => `<tr><td>${r.position ? ordinal(r.position) : '–'}</td><td class="n">${esc(r.student.name)}</td><td>${esc(r.student.id)}</td>${r.subjects.map(s => `<td class="${s.score != null && s.score < 40 ? 'low' : ''}">${s.score == null ? (s.missing?.length ? '<span class="low">–</span>' : '') : res.cumulative ? f2(s.score) : s.score}</td>`).join('')}<td>${r.term_total}</td><td><b>${f2(r.average)}</b></td><td>${r.grade ?? ''}</td>${res.term === 3 ? `<td>${esc(r.promotion?.status ?? '')}</td>` : ''}</tr>`).join('')}</tbody>
<tfoot><tr><td></td><td class="n">Subject average</td><td></td>${subs.map(s => `<td>${f2(res.stats[s.subject].average)}</td>`).join('')}<td></td><td>${f2(res.summary.class_average)}</td><td></td>${res.term === 3 ? '<td></td>' : ''}</tr>
<tr><td></td><td class="n">Highest / lowest</td><td></td>${subs.map(s => `<td>${res.stats[s.subject].highest ?? ''} / ${res.stats[s.subject].lowest ?? ''}</td>`).join('')}<td></td><td>${f2(res.summary.highest)} / ${f2(res.summary.lowest)}</td><td></td>${res.term === 3 ? '<td></td>' : ''}</tr></tfoot></table>
<p class="sub">${res.summary.complete} of ${res.summary.students} results complete · ${res.summary.passed} at or above the pass mark · Generated by LearnX Report Card Studio</p></body></html>`;
}

export function broadsheetCsv(res) {
  const subs = res.rows[0]?.subjects ?? []; const q = v => /[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
  const lines = [['Position', 'Student', 'ID', ...subs.map(s => s.name), 'Total', 'Average', 'Grade'].map(q).join(',')];
  for (const r of [...res.rows].sort((a, b) => (a.position ?? 999) - (b.position ?? 999))) lines.push([r.position ? ordinal(r.position) : '', r.student.name, r.student.id, ...r.subjects.map(s => s.score ?? ''), r.term_total, f2(r.average), r.grade ?? ''].map(q).join(','));
  return '﻿' + lines.join('\n');
}
