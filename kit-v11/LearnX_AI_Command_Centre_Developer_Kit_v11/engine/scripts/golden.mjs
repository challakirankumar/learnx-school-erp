// Golden-set runner: replays kit/golden/*.jsonl through an interpreter and scores exact function + arguments.
// Usage: node scripts/golden.mjs [--json] [--raw]   (exit code 1 if below the 95% gate)
// Edition 11: by default the rules run inside the understanding layer (as in the product); --raw scores the bare rules.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalInterpreter } from '../src/interpreter.js';
import { createUnderstanding } from '../src/understand.js';
import { createEngine } from '../src/engine.js';
import { preflight } from '../src/access.js';
import { TODAY } from '../src/fixtures.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'golden');
const items = readdirSync(dir).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(dir, f), 'utf8').trim().split('\n').map(l => JSON.parse(l)));
const e = createEngine(); const RAW = createLocalInterpreter();
const I = process.argv.includes('--raw') ? RAW : createUnderstanding(RAW, { defs: e.registry.list() });
const TOOLS = e.capabilities(e.user('admin')).tools;
const ctx = { today: TODAY, tools: TOOLS, context: { lastResultSet: { type: 'students', ids: ['s-main-1'] }, lastChannel: 'WHATSAPP' } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lc = v => typeof v === 'string' ? v.toLowerCase() : v;

async function score(g) {
  const u = g.as_user ? e.user(g.as_user) : null;
  const r = await I.interpret(g.utterance, { ...ctx, tools: u ? e.capabilities(u).tools : TOOLS, childIds: u?.childIds ?? [], sections: u?.sections ?? [] }); const x = g.expect;
  if (x.steps) { if (r.kind !== 'multi') return [false, `expected ${x.steps.length} steps, got ${r.kind} ${r.fn ?? ''}`]; const got = r.steps.map(s => s.kind === 'followup' ? 'followup' : s.fn); return eq(got, x.steps) ? [true] : [false, `steps ${got.join(' → ')}`]; }
  if (x.suggest) return r.kind === 'suggest' && r.candidates.some(c => [].concat(x.suggest).includes(c.fn)) ? [true] : [false, `expected did-you-mean ${x.suggest}, got ${r.kind} ${r.fn ?? ''} ${JSON.stringify(r.candidates?.map(c => c.fn) ?? [])}`];
  if (x.refuse) return r.kind === 'refuse' ? [true] : [false, `expected refusal, got ${r.kind} ${r.fn ?? ''}`];
  if (x.preflight) {
    if (r.kind !== 'call') return [false, 'no call'];
    const user = e.user(g.as_role === 'TEACHER' ? 'rao' : 'parent');
    const pf = preflight(user, e.registry.get(r.fn), e.connectors, e.policy);
    return pf.outcome === x.preflight && (!x.who_can || pf.whoCan?.length) ? [true] : [false, `preflight ${pf.outcome}`];
  }
  if (r.kind !== 'call' || r.fn !== x.function) return [false, `fn ${r.fn ?? r.kind} ≠ ${x.function}`];
  const bad = [];
  for (const [k, v] of Object.entries(x.args ?? {})) {
    const got = r.args[k];
    if (v === null) { if (got !== undefined && got !== null) bad.push(`${k} should be asked, got ${got}`); else if (!r.missing.includes(k)) bad.push(`${k} not flagged missing`); continue; }
    if (typeof v === 'string' && v.startsWith('$context.last_result_set')) { if (!r.needs?.context) bad.push(`${k} should come from context`); if (v.includes('filter') && !r.needs?.filter) bad.push('filter missing'); continue; }
    if (typeof v === 'string' && v.startsWith('$plan.')) { const cls = v.match(/\((.+)\)/)[1]; if (r.needs?.fn !== 'get_pending_fees' || r.needs.args.class_ref !== cls) bad.push(`${k} should come from get_pending_fees(${cls})`); continue; }
    if (v === '$context.channel') { if (got !== 'WHATSAPP') bad.push('channel should come from context'); continue; }
    if (k === 'reason') { if (!got) bad.push('reason missing'); continue; }
    if (Array.isArray(v)) { if (!eq([...(got ?? [])].sort(), [...v].sort())) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`); continue; }
    if (typeof v === 'object' ? !eq(got, v) : lc(got) !== lc(v)) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`);
  }
  if (g.note?.includes('BNR North') || g.utterance.includes('North only')) if (r.campus !== 'north') bad.push('campus north not detected');
  return bad.length ? [false, bad.join('; ')] : [true];
}

const res = []; for (const g of items) { if (g.understanding_only && I === RAW) continue; res.push({ id: g.id, lang: g.lang, utterance: g.utterance, ok: await score(g) }); }
const pass = res.filter(r => r.ok[0]).length;
const byLang = {}; for (const r of res) { byLang[r.lang] = byLang[r.lang] ?? [0, 0]; byLang[r.lang][1]++; if (r.ok[0]) byLang[r.lang][0]++; }
if (process.argv.includes('--json')) console.log(JSON.stringify({ interpreter: I.name, total: res.length, pass, byLang, failures: res.filter(r => !r.ok[0]) }, null, 1));
else {
  for (const r of res.filter(r => !r.ok[0])) console.log(`✗ ${r.id} [${r.lang}] ${r.utterance}\n    ${r.ok[1]}`);
  console.log(`\nInterpreter ${I.name}: ${pass}/${res.length} exact (${(pass * 100 / res.length).toFixed(1)}%) · ` + Object.entries(byLang).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(' · '));
}
process.exitCode = pass / res.length >= 0.95 ? 0 : 1;
