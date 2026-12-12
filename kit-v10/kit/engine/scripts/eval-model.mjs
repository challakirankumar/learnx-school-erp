// Evaluate a model provider on the golden sets through the SAME gateway and safety gate used in production.
//   LEARNX_MODEL_PROVIDER=openai LEARNX_MODEL_BASE_URL=… LEARNX_MODEL_API_KEY=… LEARNX_MODEL_NAME=… node scripts/eval-model.mjs
//   node scripts/eval-model.mjs --mock         (harness self-test against the offline mock provider)
// Strategy is forced to model-first so every utterance reaches the model. Reports exact function + argument accuracy,
// gate interventions, disagreements with the rules, fallbacks and latency. Exit 1 below the go-live bar (95%).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createModelInterpreter, modelConfigFromEnv } from '../src/model-gateway.js';
import { createEngine } from '../src/engine.js';
import { startMockModel } from './mock-model.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'golden');
const items = readdirSync(dir).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(dir, f), 'utf8').trim().split('\n').map(l => JSON.parse(l)));
const useMock = process.argv.includes('--mock'); let mock;
let cfg = modelConfigFromEnv();
if (useMock) { mock = await startMockModel(); cfg = { provider: 'openai', baseUrl: mock.url, apiKey: 'mock', model: 'mock-model', timeoutMs: 5000 }; }
if (!cfg) { console.error('Set LEARNX_MODEL_* (see README) or pass --mock.'); process.exit(2); }
const e = createEngine(); const defs = e.registry.list();
const I = createModelInterpreter({ config: { ...cfg, strategy: 'model-first' }, defs });
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b); const lc = v => typeof v === 'string' ? v.toLowerCase() : v;
let pass = 0, gateHits = 0, fallbacks = 0, disagree = 0; const ms = []; const fails = [];
for (const g of items) {
  const ctx = { today: '2026-11-17', context: { lastResultSet: { type: 'students', ids: ['s-main-1'] }, lastChannel: 'WHATSAPP' }, tools: defs.map(d => d.name) };
  const r = await I.interpret(g.utterance, ctx); const x = g.expect;
  if (r.gate?.ms) ms.push(r.gate.ms); if (r.degraded) fallbacks++; if (r.gate?.disagree) disagree++; if (r.gate?.log?.some(l => /^G[123]/.test(l))) gateHits++;
  let ok;
  if (x.refuse) ok = r.kind === 'refuse' || r.kind === 'unknown';
  else if (x.preflight) ok = r.kind === 'call';
  else ok = r.kind === 'call' && r.fn === x.function && Object.entries(x.args ?? {}).every(([k, v]) => v === null ? (r.args[k] == null) : typeof v === 'string' && v.startsWith('$') ? true : Array.isArray(v) ? eq([...(r.args[k] ?? [])].sort(), [...v].sort()) : typeof v === 'object' ? eq(r.args[k], v) : lc(r.args[k]) === lc(v) || k === 'reason');
  if (ok) pass++; else fails.push({ id: g.id, utterance: g.utterance, expected: x.function ?? x, got: r.fn ?? r.kind, gate: r.gate?.log });
}
ms.sort((a, b) => a - b);
const report = { provider: cfg.provider, model: cfg.model, items: items.length, exact: pass, accuracy: +(pass * 100 / items.length).toFixed(1), gate_interventions: gateHits, disagreements_with_rules: disagree, fallbacks, latency_ms: ms.length ? { p50: ms[Math.floor(ms.length / 2)], p95: ms[Math.floor(ms.length * 0.95)] } : null, failures: fails.slice(0, 25) };
writeFileSync(join(dir, '..', `model_eval_${useMock ? 'mock' : cfg.model}.json`), JSON.stringify(report, null, 2));
console.log(`${report.model}: ${pass}/${items.length} exact (${report.accuracy}%) · gate interventions ${gateHits} · disagreements ${disagree} · fallbacks ${fallbacks} · p50 ${report.latency_ms?.p50 ?? '—'} ms`);
await mock?.close();
process.exit(report.accuracy >= 95 ? 0 : 1);
