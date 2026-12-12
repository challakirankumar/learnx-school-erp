// LearnX AI Command Centre · server side of the AI agent. Keeps the AI key on your server.
// The browser's agent (cc-agent.js → serverLLM('/api/cc/agent')) posts { messages, tools }; this calls the AI provider
// and returns { content, tool_calls }. It never runs school actions itself — those stay in the Command Centre, with the
// signed-in person's permissions and approvals.
//
//   import { agentHandler } from './cc-agent-server.js';
//   const handle = agentHandler({ provider: 'glm', apiKey: process.env.ZAI_API_KEY });   // or 'openai' / 'anthropic'
//   app.post('/api/cc/agent', requireLogin, async (req, res) => res.json(await handle(req.body)));   // Express / Next.js / Fastify
import { openAICompatible, anthropic, GLM, ANTHROPIC, AGENT_TOOLS } from './cc-agent.js';

const PROVIDERS = { glm: GLM, openai: { url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-5' }, anthropic: ANTHROPIC };
export function agentHandler({ provider = 'glm', apiKey, model = null, url = null, maxMessages = 40 } = {}) {
  if (!apiKey) throw new Error('Set the AI key on the server (e.g. ZAI_API_KEY).');
  const p = PROVIDERS[provider] ?? PROVIDERS.glm;
  const llm = provider === 'anthropic' ? anthropic({ apiKey, url: url ?? p.url, model: model ?? p.model }) : openAICompatible({ apiKey, url: url ?? p.url, model: model ?? p.model });
  const allowed = new Set(AGENT_TOOLS.map(t => t.name));
  return async function handle(body = {}) {
    const messages = Array.isArray(body.messages) ? body.messages.slice(-maxMessages) : [];
    const tools = AGENT_TOOLS.filter(t => (body.tools ?? []).some(x => x.name === t.name));   // only the Command Centre's own tools, as defined here
    const out = await llm(messages, tools.length ? tools : AGENT_TOOLS);
    out.tool_calls = (out.tool_calls ?? []).filter(c => allowed.has(c.name));
    return out;
  };
}
