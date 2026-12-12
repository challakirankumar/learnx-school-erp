// Streamable HTTP transport for the MCP endpoint(s), mounted by kit/engine/src/server.js.
//   POST /mcp         staff endpoint   (Authorization: Bearer <token> → user; demo tokens below)
//   POST /mcp/public  website visitor endpoint (no login; phone OTP before anything is saved)
// Handshake era: initialize returns Mcp-Session-Id; a tool call that needs elicitation upgrades its response to
// text/event-stream, sends elicitation/create, waits for the client's POSTed response, then sends the result.
// Stateless era (2026-07-28): plain JSON responses; elicitation travels as InputRequiredResult.
import { createMcpServer } from './mcp-server.js';
import { uuid } from '../../engine/src/core.js';
import { USERS } from '../../engine/src/fixtures.js';

export const DEMO_TOKENS = { 'demo-admin': 'admin', 'demo-principal': 'principal', 'demo-priya': 'priya', 'demo-rao': 'rao', 'demo-parent': 'parent' };

export function createMcpHttp(app, { approvalBaseUrl, auth = null, demoTokens = true } = {}) {
  const servers = new Map(); const sessions = new Map(); const pending = new Map();
  const mcpFor = (userKey, audience, host) => { const k = `${audience}:${userKey}`; if (!servers.has(k)) servers.set(k, createMcpServer({ app, userKey, audience, approvalBaseUrl: approvalBaseUrl ?? `http://${host}` })); return servers.get(k); };
  const json = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(body === undefined ? '' : JSON.stringify(body)); };

  return async function handle(req, res, path) {
    const visitor = path === '/mcp/public';
    let userKey = 'visitor';
    if (!visitor) {
      const tok = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (auth) { const u = await auth.userForBearer(tok, `${auth.issuer}/mcp`); userKey = u ? Object.keys(USERS).find(k => USERS[k].id === u.id) : null; }
      else userKey = demoTokens ? (DEMO_TOKENS[tok] ?? req.headers['x-learnx-user']) : null;
      if (!userKey || !app.engine.user(userKey)) return json(res, 401, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Sign in to LearnX: send Authorization: Bearer <token>' } }, { 'www-authenticate': auth ? `Bearer resource_metadata="${auth.issuer}/.well-known/oauth-protected-resource/mcp", scope="learnx.commands"` : 'Bearer realm="learnx"' });
    }
    if (req.method === 'GET') return json(res, 405, undefined, { allow: 'POST, DELETE' });
    if (req.method === 'DELETE') { sessions.delete(req.headers['mcp-session-id']); return json(res, 200, undefined); }
    if (req.method !== 'POST') return json(res, 405, undefined, { allow: 'POST, DELETE' });
    let raw = ''; for await (const c of req) raw += c;
    let msg; try { msg = JSON.parse(raw); } catch { return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    if (Array.isArray(msg)) return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batching is not supported' } });
    // A client's answer to our server→client request (elicitation).
    if (!msg.method && msg.id !== undefined) { const p = pending.get(msg.id); if (p) { pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result); } return json(res, 202, undefined); }
    const mcp = mcpFor(userKey, visitor ? 'visitor' : 'staff', req.headers.host ?? 'localhost:8787');
    const modern = msg.method === 'server/discover' || !!msg.params?._meta?.['io.modelcontextprotocol/protocolVersion'];
    if (modern) {
      const hv = req.headers['mcp-protocol-version']; const mv = msg.params?._meta?.['io.modelcontextprotocol/protocolVersion'];
      if (hv && mv && hv !== mv) return json(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32600, message: 'MCP-Protocol-Version header does not match _meta' } });
      const out = await mcp.handle(msg, {}); await app.engine.persist?.();
      return out ? json(res, 200, out) : json(res, 202, undefined);
    }
    let sid = req.headers['mcp-session-id'];
    if (msg.method === 'initialize') { sid = uuid(); sessions.set(sid, { userKey }); }
    else if (!sid) return json(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32600, message: 'Missing Mcp-Session-Id header' } });
    else if (!sessions.has(sid)) return json(res, 404, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32001, message: 'Session not found; initialize again' } });
    if (msg.id === undefined) { await mcp.handle(msg, { sessionId: sid }); return json(res, 202, undefined, { 'mcp-session-id': sid }); }
    let sse = false;
    const canSse = (req.headers.accept ?? '').includes('text/event-stream');
    const sendRequest = canSse ? (method, params) => new Promise((resolve, reject) => {
      if (!sse) { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'mcp-session-id': sid }); sse = true; }
      const id = `learnx-${uuid().slice(0, 8)}`; pending.set(id, { resolve, reject });
      res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n\n`);
    }) : undefined;
    const out = await mcp.handle(msg, { sessionId: sid, sendRequest }); await app.engine.persist?.();
    if (sse) { res.write(`event: message\ndata: ${JSON.stringify(out)}\n\n`); return res.end(); }
    return json(res, 200, out, { 'mcp-session-id': sid });
  };
}
