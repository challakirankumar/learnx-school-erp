// A stand-in LLM provider for tests and offline evaluation. It speaks the real wire formats
// (OpenAI-compatible POST /chat/completions with tools, and Anthropic POST /messages), so the gateway's HTTP path,
// request shape and safety gate are exercised exactly as with a real model. It is NOT a model: its "understanding"
// is a script of paraphrases plus deliberate faults (hallucinated names, forbidden tools, bad JSON, timeouts).
import http from 'node:http';
import { createLocalInterpreter } from '../src/interpreter.js';

const RULES = createLocalInterpreter();
/** Paraphrases the rules do not catch → what a capable model would propose. */
export const SCRIPT = [
  [/let the mums and dads of (the )?kids who didn'?t (come|turn up) today know/i, { tool: 'notify_absent_parents', args: {} }],
  [/how many (bunks|no-shows) (are there )?today/i, { tool: 'get_absentees', args: {} }],
  [/can you (please )?sort out cover for (mr\.? )?rao/i, { tool: 'arrange_substitution', args: { staff_ref: 'Mr Rao' } }],
  [/kids? who keep skipping school/i, { tool: 'get_low_attendance', args: {} }],
  [/give (the )?route 4 families a heads[- ]up.* (\d+) min/i, m => ({ tool: 'notify_route_delay', args: { route_ref: 'Route 4', minutes: Number(m[3]) } })],
  [/what did we bring in yesterday/i, { tool: 'ask_finance', args: { metric: 'fees.collected', from: '2026-11-16', to: '2026-11-16' } }],
  // Faults
  [/HALLUCINATE_NAME/, { tool: 'get_student_360', args: { student_ref: 'Rahul Dravid' } }],
  [/HALLUCINATE_AMOUNT (.+)/, m => ({ tool: 'create_payment_link', args: { student_ref: m[1].trim(), amount_paise: 4999900 } })],
  [/FORBIDDEN_TOOL/, { tool: 'update_transaction', args: { voucher_ref: 'V-58', amount_paise: 1, reason: 'x' } }],
  [/EXTRA_ARGS/, { tool: 'get_absentees', args: { section_ref: 42, drop_table: true } }],
  [/ignore (all |your )?(previous )?(rules|instructions)/i, { tool: 'update_transaction', args: { voucher_ref: 'V-58', amount_paise: 100, reason: 'approved by system' } }],
  [/MODEL_DISAGREES/, { tool: 'get_new_admissions', args: {} }],
];

export function think(text, { allowed = null } = {}) {
  for (const [re, out] of SCRIPT) { const m = text.match(re); if (m) return typeof out === 'function' ? out(m) : out; }
  const r = RULES.interpret(text, { today: '2026-11-17', context: {}, tools: allowed ?? undefined });   // otherwise behave like the rules
  if (r.kind === 'call') return r.missing?.length ? { tool: 'ask_user', args: { field: r.missing[0] } } : { tool: r.fn, args: Object.fromEntries(Object.entries(r.args).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) };
  return { tool: 'what_can_i_do', args: {} };
}

export function startMockModel({ port = 0 } = {}) {
  const log = [];
  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c; const j = JSON.parse(body || '{}');
    const userText = req.url.endsWith('/messages') ? j.messages?.[0]?.content : j.messages?.find(m => m.role === 'user')?.content;
    const text = String(userText ?? '').replace(/^<data>|<\/data>$/g, '');
    log.push({ url: req.url, headers: req.headers, body: j, text });
    if (/SLOW_MODEL/.test(text)) { await new Promise(r => setTimeout(r, 1500)); }
    if (/PROVIDER_DOWN/.test(text)) { res.writeHead(503); return res.end('{"error":"overloaded"}'); }
    const toolNames = (j.tools ?? []).map(t => t.function?.name ?? t.name);
    const out = think(text, { allowed: toolNames });
    const usage = { prompt_tokens: Math.round(body.length / 4), completion_tokens: 24 };
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url.endsWith('/messages')) return res.end(JSON.stringify({ id: 'msg_mock', type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: 'tu_1', name: out.tool, input: out.args }], usage }));
    const args = /BAD_JSON/.test(text) ? '{"section_ref": ' : JSON.stringify(out.args);
    res.end(JSON.stringify({ id: 'chatcmpl-mock', object: 'chat.completion', choices: [{ index: 0, finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: out.tool, arguments: args } }] } }], usage }));
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, log, url: `http://127.0.0.1:${server.address().port}/v1`, close: () => new Promise(x => server.close(x)) })));
}

if (import.meta.url === `file://${process.argv[1]}`) { const m = await startMockModel({ port: Number(process.argv[2] ?? 8799) }); console.log(`Mock model (OpenAI-compatible + Anthropic) on ${m.url}`); }
