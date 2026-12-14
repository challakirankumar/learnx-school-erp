// LearnX AI Command Centre · the AI agent layer.
//
// The rules engine (cc-core.js) answers most requests instantly, offline, with no AI key. The agent sits on top of it
// for requests the engine cannot take in one go — several jobs in one sentence, open questions, unusual wording.
// It plans with a language model (Z.ai GLM, OpenAI-compatible, or Anthropic) that may ONLY use the Command Centre's own
// tools, so every figure comes from the school's data, every permission check still applies, and every change is still
// a preview that a person approves. The model never approves anything.
//
//   const agent = createAgent({ cc, llm: serverLLM('/api/cc/agent') });   // browser: the key stays on your server
//   const agent = createAgent({ cc, llm: openAICompatible({ url, apiKey, model }) });   // server side / tests
//   await agent.ask('who owes fees in 8-B and remind their parents, then show me attendance') → one reply (+ parts)
//
// With llm = null the built-in planner still splits multi-part requests ("…, then …", "… and also …") into steps.

export const GLM = { url: 'https://api.z.ai/api/paas/v4/chat/completions', model: 'glm-5.3' };   // Z.ai (OpenAI-compatible)
export const ANTHROPIC = { url: 'https://api.anthropic.com/v1/messages', model: 'claude-sonnet-5-5' };

/** Any OpenAI-compatible chat-completions API (Z.ai GLM, OpenAI, Azure OpenAI, OpenRouter, a local model). */
export function openAICompatible({ url = GLM.url, apiKey, model = GLM.model, headers = {}, fetchImpl = globalThis.fetch } = {}) {
  const fn = async (messages, tools) => {
    const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}`, ...headers },
      body: JSON.stringify({ model, messages, tools: tools.map(t => ({ type: 'function', function: t })), tool_choice: 'auto', temperature: 0.2 }) });
    if (!r.ok) throw new Error(`AI service ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const m = (await r.json()).choices?.[0]?.message ?? {};
    return { content: m.content ?? '', tool_calls: (m.tool_calls ?? []).map(c => ({ id: c.id, name: c.function.name, arguments: safeJson(c.function.arguments) })) };
  };
  fn.model = model; return fn;
}
/** Anthropic Messages API. */
export function anthropic({ url = ANTHROPIC.url, apiKey, model = ANTHROPIC.model, fetchImpl = globalThis.fetch } = {}) {
  const fn = async (messages, tools) => {
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
    const msgs = []; for (const m of messages.filter(m => m.role !== 'system')) {
      if (m.role === 'tool') { const last = msgs.at(-1); const block = { type: 'tool_result', tool_use_id: m.tool_call_id, content: m.content }; if (last?.role === 'user' && Array.isArray(last.content) && last.content[0]?.type === 'tool_result') last.content.push(block); else msgs.push({ role: 'user', content: [block] }); }
      else if (m.role === 'assistant' && m.tool_calls?.length) msgs.push({ role: 'assistant', content: [...(m.content ? [{ type: 'text', text: m.content }] : []), ...m.tool_calls.map(c => ({ type: 'tool_use', id: c.id, name: c.function.name, input: safeJson(c.function.arguments) }))] });
      else msgs.push({ role: m.role, content: m.content });
    }
    const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, system, max_tokens: 1500, messages: msgs, tools: tools.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters })) }) });
    if (!r.ok) throw new Error(`AI service ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    return { content: j.content.filter(b => b.type === 'text').map(b => b.text).join('\n'), tool_calls: j.content.filter(b => b.type === 'tool_use').map(b => ({ id: b.id, name: b.name, arguments: b.input })) };
  };
  fn.model = model; return fn;
}
/** Browser → your server (which holds the key and calls one of the adapters above). See cc-agent-server.js. */
export function serverLLM(url, { model = 'school AI', headers = {} } = {}) {
  const fn = async (messages, tools) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ messages, tools }) }); if (!r.ok) throw new Error(`AI service ${r.status}`); return r.json(); };
  fn.model = model; return fn;
}
const safeJson = s => { if (s && typeof s === 'object') return s; try { return JSON.parse(s || '{}'); } catch { return {}; } };

// ── the tools the model may use (the same ones the MCP server offers) ─────────────────────────────────────────────
export const AGENT_TOOLS = [
  { name: 'ask_school', description: 'Run ONE plain request through the LearnX Command Centre and get its reply. Use short school language, one job per call, e.g. "list of students of grade 8 section B", "how many girls in 8-B", "fees collected this month by mode", "who owes fees in JSS 1-A", "attendance today", "8-B maths sheet", "broadsheet 8-B", "remind parents of 8-B who owe fees", "operations today", "who is on campus now", "open complaints", "overdue books", "transport status", "pre-register visitor <name> <mobile> to meet <host> tomorrow 11am", "log complaint from <name> about <issue>", "open visitor entry" (opens any screen of the app by name). Reads come back with the data. Anything that changes records comes back as a PLAN that a person must approve on screen — you cannot approve it.',
    parameters: { type: 'object', properties: { request: { type: 'string', description: 'The request, in plain words' } }, required: ['request'] } },
  { name: 'list_capabilities', description: 'List what the Command Centre can do for the signed-in person (titles and an example for each).', parameters: { type: 'object', properties: {} } },
];

/** A compact, model-friendly view of a reply (no HTML). */
export function compact(r, rows = 40) {
  const o = { kind: r.kind, title: r.title, headline: r.headline, summary: r.summary ?? r.question };
  if (r.tiles?.length) o.figures = Object.fromEntries(r.tiles.map(t => [t.label, t.value]));
  if (r.fields?.length) o.fields = Object.fromEntries(r.fields);
  if (r.insights?.length) o.insights = r.insights;
  if (r.table?.rows?.length) { o.columns = r.table.columns; o.rows = r.table.rows.slice(0, rows); if (r.table.rows.length > rows) o.more_rows = r.table.rows.length - rows; }
  if (r.options?.length) o.options = r.options.map(x => x.label);
  if (r.kind === 'plan') { o.plan = { checks: r.checks, effects: r.effects, needs_human_approval: true, can_approve: r.canApprove }; }
  return o;
}

const SPLIT = /\s*(?:;|\.\s+(?=[A-Z])|,?\s+(?:and )?then\s+|,?\s+after that\s+|,?\s+and also\s+|,?\s+also\s+|\s+as well as\s+|,\s*and\s+(?=(?:show|list|tell|give|send|remind|mark|collect|record|enter|open|calculate|publish|print|approve|how|who|what)\b))/i;
export function splitSteps(text) { const parts = text.split(SPLIT).map(s => s.trim()).filter(s => s.length > 2); return parts.length > 1 ? parts : [text]; }

export function createAgent({ cc, llm = null, maxSteps = 8, alwaysAgent = false } = {}) {
  let history = [];
  const status = () => ({ online: !!llm, model: llm?.model ?? 'built-in planner' });
  const sys = () => `You are the LearnX AI agent inside ${cc.school.name}'s school ERP. Today is ${cc.today}. You are helping ${cc.user.name} (${cc.roleLabel()}). Currency ${cc.school.currency ?? ''}.
Rules: (1) Get every fact from tools — never invent names, numbers or dates. (2) One job per ask_school call; split complex requests into several calls. (3) Changes (payments, attendance, messages, marks, publishing) come back as plans; tell the person to review and approve the preview cards shown below your answer. (4) If a tool says the role cannot do something, say so plainly. (5) Answer in the person's language, briefly, with the key figures; the tables are shown to them separately.`;

  async function runTool(call, trace, parts, onStep) {
    if (call.name === 'list_capabilities') { trace.push({ tool: 'list_capabilities', summary: 'read what I can do for this role' }); return cc.commandsFor().map(c => ({ title: c.title, example: c.example, kind: c.kind })); }
    if (call.name !== 'ask_school') return { error: `Unknown tool ${call.name}` };
    const req = String(call.arguments?.request ?? '').slice(0, 400); onStep?.(`Asking the school records: “${req}”`);
    const r = await cc.ask(req); parts.push(r); trace.push({ tool: 'ask_school', summary: `“${req}” → ${r.kind}${r.title ? ': ' + r.title : ''}` });
    return compact(r);
  }

  async function withModel(text, onStep) {
    const trace = [], parts = []; const msgs = [{ role: 'system', content: sys() }, ...history.slice(-6), { role: 'user', content: text }];
    for (let i = 0; i < maxSteps; i++) {
      onStep?.(i ? 'Thinking about the next step…' : 'Planning…');
      const out = await llm(msgs, AGENT_TOOLS);
      if (!out.tool_calls?.length) { history.push({ role: 'user', content: text }, { role: 'assistant', content: out.content }); return finish(text, out.content, trace, parts); }
      msgs.push({ role: 'assistant', content: out.content ?? '', tool_calls: out.tool_calls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments ?? {}) } })) });
      for (const c of out.tool_calls) msgs.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(await runTool(c, trace, parts, onStep)).slice(0, 12000) });
    }
    return finish(text, 'I stopped after several steps — here is what I found so far.', trace, parts);
  }
  function finish(text, summary, trace, parts) {
    const shown = parts.filter(p => p.kind !== 'suggest');
    const plans = shown.filter(p => p.kind === 'plan').length;
    return { kind: 'answer', agent: true, command: 'agent', title: shown.length > 1 ? `Done in ${trace.length} steps` : shown[0]?.title ?? 'Answer', summary: summary + (plans ? `\n${plans} change${plans > 1 ? 's are' : ' is'} waiting for your approval below.` : ''), trace, parts: shown };
  }
  async function builtIn(text, onStep) {
    const steps = splitSteps(text); const trace = [], parts = [];
    for (const s of steps) { onStep?.(`Step ${parts.length + 1} of ${steps.length}: “${s}”`); const r = await cc.ask(s); parts.push(r); trace.push({ tool: 'ask_school', summary: `“${s}” → ${r.kind}${r.title ? ': ' + r.title : ''}` }); if (r.kind === 'question') break; }
    const ok = parts.filter(p => !['suggest', 'error', 'refuse'].includes(p.kind)).length; const plans = parts.filter(p => p.kind === 'plan').length;
    return { kind: 'answer', agent: true, command: 'agent', title: `Done in ${parts.length} steps`, summary: `I split your request into ${steps.length} step${steps.length > 1 ? 's' : ''}; ${ok} answered${plans ? `, ${plans} waiting for your approval` : ''}${parts.at(-1)?.kind === 'question' ? ' — one needs an answer from you' : ''}. Each result is below.`, trace, parts };
  }

  return {
    status, reset() { history = []; },
    /** One request in, one reply out (reply.parts holds the step replies the screen shows under it). */
    async ask(text, { onStep } = {}) {
      const multi = splitSteps(text).length > 1;
      const complex = multi || text.split(/\s+/).length > 16 || /\b(and|then|also|plus|after)\b.*\b(show|list|tell|give|send|remind|mark|collect|record|enter|open|calculate|publish|print|approve|get|prepare|make|draft|compare|check)\b/i.test(text);
      if (!(llm && complex) && !multi && !alwaysAgent) { const r = await cc.ask(text); if (r.kind !== 'suggest' || !llm) return r; }
      if (llm) { try { return await withModel(text, onStep); } catch (e) { const r = multi ? await builtIn(text, onStep) : await cc.ask(text); console.warn('[LearnX agent] AI service unavailable, answered by the rules engine:', e.message); return r; } }
      return builtIn(text, onStep);
    },
  };
}
