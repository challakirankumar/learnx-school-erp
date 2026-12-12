// Scope + entity resolution. Fixes Edition 4 findings F6 (class 8 → grade_id 10), F7 (voucher 58 vs row 57), F8 (All HQ).
import { CCError } from './core.js';
import { GRADES, PARTIES, ACCOUNTS, HEADS, CAMPUSES } from './fixtures.js';

/** Header scope "ALL" never becomes campus_id = "ALL". READ aggregates; writes need exactly one campus. */
export function resolveScope(fn, headerCampus, profile) {
  const allowed = profile.campusIds;
  // "ALL" = every campus of the user's home school (the first campus's school). Record-scoped commands (a named class,
  // student or voucher) may reach any campus the user is allowed, so a Super Admin over two schools finds records in both;
  // Results (three-term report cards) are found by class, so they also search every allowed campus.
  const schoolOf = id => CAMPUSES.find(c => c.id === id)?.school;
  const home = allowed.filter(c => schoolOf(c) === schoolOf(allowed[0]));
  const chosen = headerCampus === 'ALL' ? (fn.scope === 'record' || fn.module === 'results' ? allowed : home) : allowed.filter(c => c === headerCampus);
  if (!chosen.length) throw new CCError('CC-PERMISSION', 'That campus is outside your access.');
  if (fn.scope === 'aggregate') return { campusIds: chosen, aggregate: chosen.length > 1 };
  if (fn.scope === 'record') return { campusIds: chosen, aggregate: false };   // campus taken from the resolved record
  if (chosen.length === 1) return { campusIds: chosen, campusId: chosen[0], aggregate: false };
  throw new CCError('CC-SCOPE-REQUIRED', 'Which campus is this for?', {
    options: chosen.map(id => ({ value: id, label: CAMPUSES.find(c => c.id === id).name })) });
}

const norm = s => String(s).toLowerCase().replace(/[^a-z0-9ऀ-෿؀-ۿ ]/g, ' ').replace(/\s+/g, ' ').trim();

function match(list, text, kind, field) {
  const q = norm(text);
  const hits = list.filter(x => norm(x.name) === q || (x.aliases ?? []).some(a => norm(a) === q));
  if (hits.length === 1) return { id: hits[0].id, label: hits[0].name, item: hits[0] };
  const near = list.filter(x => norm(x.name).includes(q) || q.includes(norm(x.name)) || (x.aliases ?? []).some(a => q.includes(norm(a))));
  if (near.length === 1) return { id: near[0].id, label: near[0].name, item: near[0] };
  throw new CCError('CC-RECORD-NOT-FOUND', `I couldn't find ${kind} "${text}".`, { field,
    suggestions: (near.length ? near : list).slice(0, 5).map(x => ({ value: x.name, label: x.name })) });
}
export const resolveGrade = t => match(GRADES, t, 'class', 'class_ref');
export const resolveParty = t => match(PARTIES, t, 'party', 'party_ref');
export const resolveAccount = t => match(ACCOUNTS, t, 'account', 'account_ref');
export const resolveHead = t => match(HEADS, t, 'expense head', 'head_ref');
