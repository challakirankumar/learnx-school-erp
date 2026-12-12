// LearnX AI Command Centre · shared helpers for the command files.
import { computeTerm, checks as rcChecks, renderCards, renderBroadsheet, cardCodes, PRESETS, SCALES, TERM_MODES, scaleOf } from './cc-reportcards.js';
import { NG_LEVELS, NEXT_CLASS } from './cc-ng-data.js';
import { FORMATS, LEVEL_SUBJECTS, LEVEL_PRESET, subjectIds } from './cc-ng-structure.js';
import { docShell, docTable, esc, fmtDate, inWords, currencyWord } from './cc-docs.js';

export const TN = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };
export const ALL = ['super_admin', 'head', 'accountant', 'teacher', 'parent', 'visitor'];
export const STAFF = ['super_admin', 'head', 'accountant', 'teacher'];
export const FIN = ['super_admin', 'head', 'accountant'];
export const ACAD = ['super_admin', 'head', 'teacher'];
export const ADM = ['super_admin', 'head'];
export const SRC = 'AI Command Centre';
export const sum = (a, f = x => x) => a.reduce((s, x) => s + (f(x) || 0), 0);
export const pct = (a, b) => b ? Math.round(a * 1000 / b) / 10 : 0;
export const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const titleCase = s => String(s).trim().replace(/\s+/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/ (And|Of|In|The|For) /g, w => w.toLowerCase());
export const weekdays = (a, b) => { let n = 0; for (let d = a; d <= b; d = addDays(d, 1)) { const w = new Date(d + 'T00:00:00Z').getUTCDay(); if (w % 6) n++; } return n; };

// ── shared questions ──────────────────────────────────────────────────────────
export const askClass = { key: 'classId', ask: 'Which class?', options: async X => (await X.classes()).map(c => ({ label: c.arm, value: c.id })) };
export const askStudent = { key: 'studentId', ask: 'Which pupil?', options: async (X, a, e) => (e?.studentChoices ?? (await X.students()).slice(0, 8)).map(s => ({ label: s.name, value: s.id })) };
export const askTerm = { key: 'term', ask: 'Which term?', options: async () => [1, 2, 3].map(t => ({ label: TN[t], value: t })) };

// ── report card helpers ───────────────────────────────────────────────────────
export async function rcCtx(X, classId, term, mode) {
  const cls = await X.cls(classId); const cfg = await X.cfg(classId); const T = await X.terms(cls.session);
  const t = term ?? latestTerm(cls); const res = computeTerm(cls, cfg, cls.session, t, mode ? { mode } : {});
  return { cls, cfg, T, term: t, res, termInfo: T?.[t] ?? {} };
}
export function latestTerm(cls) { const S = cls.scores[cls.session] ?? {}; return [3, 2, 1].find(t => Object.keys(S[t] ?? {}).length) ?? 1; }
export function modeFor(cfg, term, kind) { if (kind === 'cumulative') return term === 1 ? 'TERM_ONLY' : (cfg.term_modes[term] === 'WEIGHTED' ? 'WEIGHTED' : 'CUMULATIVE_AVERAGE'); if (kind === 'termly') return 'TERM_ONLY'; return cfg.term_modes[term]; }
export const missingList = chk => chk.items.filter(i => i.severity === 'error').map(i => i.text);

export { computeTerm, rcChecks, renderCards, renderBroadsheet, cardCodes, PRESETS, SCALES, TERM_MODES, scaleOf, NG_LEVELS, NEXT_CLASS, FORMATS, LEVEL_SUBJECTS, LEVEL_PRESET, subjectIds, docShell, docTable, esc, fmtDate, inWords, currencyWord };
