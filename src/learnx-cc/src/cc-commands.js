// LearnX AI Command Centre · the commands.
// Each command: { name, title, area, kind: READ | WRITE | FLOW, roles, words (one-word shortcuts), match ([regex, weight]),
//   args(e, t, raw, lex) → arguments from the words (e = entities found, t = cleaned text, raw = as typed), need (questions when something is missing),
//   READ:  run(a, X) → an answer
//   WRITE / FLOW: plan(a, X) → a preview (nothing saved) · execute(a, X) → saved records + documents (after approval) }
// Every saved record carries source: 'AI Command Centre' and the run number, so the school can always see what the
// Command Centre did, who asked, and who approved it.
import { GENERAL } from './cc-cmd-general.js';
import { FINANCE } from './cc-cmd-finance.js';
import { PEOPLE } from './cc-cmd-people.js';
import { ACADEMICS } from './cc-cmd-academics.js';
import { QUERY } from './cc-cmd-query.js';
import { EXAMS } from './cc-cmd-exams.js';
import { OPERATIONS } from './cc-cmd-operations.js';

// The Examinations workspace (cc-exams.js) now owns marks entry, results, broadsheet, publishing and cards for every
// school; the older Nigerian report-card commands that did the same jobs are replaced by it (same data underneath).
const REPLACED = new Set(['enter_scores', 'broadsheet', 'generate_report_cards', 'publish_report_cards', 'student_result', 'close_term']);

/** All commands. To add one: write it in the right file (same shape) — the screen, help, permissions and proof pick it up. */
export const COMMANDS = [...GENERAL.slice(0, 2), ...FINANCE, ...PEOPLE, ...ACADEMICS.filter(c => !REPLACED.has(c.name)).map(c => ({ ...c, available: c.available ?? (async store => (await store.list('rc_classes')).length > 0) })), ...EXAMS, ...OPERATIONS, ...GENERAL.slice(2).filter(c => !REPLACED.has(c.name)), ...QUERY];
