// Golden-set runner: replays kit/golden/*.jsonl through an interpreter and scores exact function + arguments.
// Usage: node scripts/golden.mjs [--json]   (exit code 1 if below the 95% gate)
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalInterpreter } from '../src/interpreter.js';
import { createEngine } from '../src/engine.js';
import { preflight } from '../src/access.js';
import { TODAY } from '../src/fixtures.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'golden');
const items = readdirSync(dir).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(dir, f), 'utf8').trim().split('\n').map(l => JSON.parse(l)));
const I = createLocalInterpreter(); const e = createEngine();
const ctx = { today: TODAY, context: { lastResultSet: { type: 'students', ids: ['s-main-1'] }, lastChannel: 'WHATSAPP' } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lc = v => typeof v === 'string' ? v.toLowerCase() : v;

function score(g) {
  const r = I.interpret(g.utterance, ctx); const x = g.expect;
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

const res = items.map(g => ({ id: g.id, lang: g.lang, utterance: g.utterance, ok: score(g) }));
const pass = res.filter(r => r.ok[0]).length;
const byLang = {}; for (const r of res) { byLang[r.lang] = byLang[r.lang] ?? [0, 0]; byLang[r.lang][1]++; if (r.ok[0]) byLang[r.lang][0]++; }
if (process.argv.includes('--json')) console.log(JSON.stringify({ interpreter: I.name, total: res.length, pass, byLang, failures: res.filter(r => !r.ok[0]) }, null, 1));
else {
  for (const r of res.filter(r => !r.ok[0])) console.log(`✗ ${r.id} [${r.lang}] ${r.utterance}\n    ${r.ok[1]}`);
  console.log(`\nInterpreter ${I.name}: ${pass}/${res.length} exact (${(pass * 100 / res.length).toFixed(1)}%) · ` + Object.entries(byLang).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(' · '));
}
process.exitCode = pass / res.length >= 0.95 ? 0 : 1;
