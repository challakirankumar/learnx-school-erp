// Node HTTP server (zero dependencies): the API under /api/v1/cc and the Command Canvas web app at /.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, dispatch, ROUTES, cookies } from './app.js';
import { USERS } from './fixtures.js';
import { createEngine } from './engine.js';
import { modelConfigFromEnv } from './model-gateway.js';
import { createMcpHttp } from '../../mcp/src/http.js';
export { ROUTES };

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOTS = { '/': join(HERE, '..', '..', 'web'), '/engine/': join(HERE, '..') };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

export function createServer(engineOrApp) {
  const app = engineOrApp?.conversations ? engineOrApp : createApp({ engine: engineOrApp ?? createEngine({ start: '2026-11-17T04:50:00Z', liveClock: true, policy: process.env.LEARNX_STEP_UP ? { stepUp: process.env.LEARNX_STEP_UP } : {} }), model: modelConfigFromEnv() });
  const mcpHttp = createMcpHttp(app, { approvalBaseUrl: process.env.LEARNX_APPROVAL_BASE ?? null, auth: app.auth, demoTokens: app.demo });
  const server = http.createServer(async (req, res) => {
    const path0 = req.url.split('?')[0];
    if (path0 === '/mcp' || path0 === '/mcp/public') {
      return mcpHttp(req, res, path0);
    }
    if (app.auth && (await oauth(app, req, res, path0))) return;
    if (path0 === '/approve') {   // the LearnX approval page opened from MCP URL elicitation or an approval link
      const html = await readFile(join(ROOTS['/'], 'approve.html'), 'utf8');
      res.writeHead(200, { 'content-type': TYPES['.html'] }); return res.end(html);
    }
    if (req.url.startsWith('/api/')) {
      let body = ''; for await (const c of req) body += c;
      const out = await dispatch(app, { method: req.method, url: req.url, headers: req.headers, body });
      if (out.body?.$file) {   // Edition 10: binary PDF / XLSX bodies, inline view for HTML and PDF unless ?dl=1
        const f = out.body.$file; const inline = f.disposition ? f.disposition === 'inline' : /^(text\/html|application\/pdf)/.test(f.contentType);
        const ascii = String(f.filename).replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
        res.writeHead(200, { 'content-type': f.contentType, 'content-length': typeof f.body === 'string' ? Buffer.byteLength(f.body) : f.body.length, 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`, 'x-request-id': out.requestId, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
        return res.end(typeof f.body === 'string' ? f.body : Buffer.from(f.body));
      }
      res.writeHead(out.status, { 'content-type': 'application/json', 'x-request-id': out.requestId, 'cache-control': 'no-store', ...(out.headers ?? {}) }); return res.end(JSON.stringify(out.body));
    }
    // Static: web app at /, engine sources at /engine/ (the page can also run the engine locally).
    const base = req.url.startsWith('/engine/') ? '/engine/' : '/';
    let rel = decodeURIComponent(req.url.split('?')[0].slice(base.length)) || 'index.html';
    const file = normalize(join(ROOTS[base], rel));
    if (!file.startsWith(ROOTS[base])) { res.writeHead(403); return res.end(); }
    if (rel === 'index.html') {   // the page is authored as a fragment (canvas.html) so it can also be published as-is
      const frag = await readFile(join(ROOTS['/'], 'canvas.html'), 'utf8');
      res.writeHead(200, { 'content-type': TYPES['.html'] });
      return res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body>${frag}</body></html>`);
    }
    try { const data = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(data); }
    catch { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); }
  });
  server.app = app;
  return server;
}

// ── OAuth 2.1 for MCP clients (only when sign-in is on) ─────────────────────────────────────────────────────────
const page = (title, inner) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>:root{--bg:#F4F6FB;--s:#fff;--i:#14244A;--m:#6A7899;--l:#E3E8F2;--b:#2F57E4}@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0B1328;--s:#121C36;--i:#E8EDFA;--m:#8E9BBD;--l:#24304F;--b:#7C9BFF;color-scheme:dark}}:root[data-theme=dark]{--bg:#0B1328;--s:#121C36;--i:#E8EDFA;--m:#8E9BBD;--l:#24304F;--b:#7C9BFF;color-scheme:dark}body{margin:0;background:var(--bg);color:var(--i);font:15px/1.5 Inter,system-ui,sans-serif}main{max-width:460px;margin:8vh auto;padding:0 16px}.c{background:var(--s);border:1px solid var(--l);border-radius:14px;padding:22px}h1{font-size:21px;margin:0 0 6px}p{color:var(--m)}button{font:600 15px system-ui;padding:10px 18px;border-radius:10px;border:1px solid var(--l);background:var(--s);color:var(--i);cursor:pointer}button.p{background:var(--b);border-color:var(--b);color:#fff}.row{display:flex;gap:8px;margin-top:16px}.logo{font:800 22px system-ui;margin-bottom:14px}.logo b{color:#E8833A}</style></head><body><main><div class="logo">learn<b>X</b></div><div class="c">${inner}</div></main></body></html>`;
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
async function readBody(req) { let b = ''; for await (const c of req) b += c; return (req.headers['content-type'] ?? '').includes('json') ? JSON.parse(b || '{}') : Object.fromEntries(new URLSearchParams(b)); }
async function oauth(app, req, res, path) {
  const A = app.auth; const send = (s, body, h = {}) => { res.writeHead(s, { 'content-type': 'application/json', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(body)); return true; };
  const resource = `${A.issuer}/mcp`;
  try {
    if (path === '/.well-known/oauth-authorization-server') return send(200, A.metadata(resource));
    if (path === '/.well-known/oauth-protected-resource' || path === '/.well-known/oauth-protected-resource/mcp') return send(200, A.resourceMetadata(resource));
    if (path === '/oauth/register' && req.method === 'POST') return send(201, await A.register(await readBody(req)));
    if (path === '/oauth/token' && req.method === 'POST') return send(200, await A.token(await readBody(req)));
    if (path === '/oauth/authorize') {
      const q = req.method === 'POST' ? await readBody(req) : Object.fromEntries(new URL(req.url, 'http://x').searchParams);
      const client = await A.checkAuthorizeRequest(q);
      const user = await A.userForSession(cookies(req.headers).lx_session);
      if (!user) { res.writeHead(302, { location: `/login.html?next=${encodeURIComponent(req.url)}` }); res.end(); return true; }
      if (req.method === 'POST') {
        if (q.decision !== 'allow' || req.headers.origin && !req.headers.origin.endsWith(req.headers.host)) { const u = new URL(q.redirect_uri); u.searchParams.set('error', 'access_denied'); if (q.state) u.searchParams.set('state', q.state); res.writeHead(302, { location: u.toString() }); res.end(); return true; }
        res.writeHead(302, { location: await A.issueCode(user, q) }); res.end(); return true;
      }
      const hidden = Object.entries(q).map(([k, v]) => `<input type="hidden" name="${escH(k)}" value="${escH(v)}">`).join('');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
      res.end(page('Allow access', `<h1>Allow ${escH(client.client_name)} to work in LearnX?</h1><p>Signed in as <b>${escH(user.name)}</b>. It can answer questions and prepare work with your permissions. It cannot approve anything: approvals and OTPs always come back to you on LearnX.</p><form method="post" action="/oauth/authorize">${hidden}<div class="row"><button class="p" name="decision" value="allow">Allow</button><button name="decision" value="deny">Deny</button></div></form>`));
      return true;
    }
  } catch (e) { return send(e.status ?? 400, { error: e.extra?.oauth ?? (e.status === 401 ? 'invalid_grant' : 'invalid_request'), error_description: e.message }); }
  return false;
}

/** Production start: PostgreSQL persistence when LEARNX_DATABASE_URL is set; real sign-in when LEARNX_AUTH=on; a model when LEARNX_MODEL_* is set. */
export async function createServerFromEnv(env = process.env) {
  const { createPool } = await import('./pg.js'); const { migrate, createPgStore } = await import('./store.js'); const { createAuth, memoryAuthRepo, pgAuthRepo } = await import('./auth.js');
  let pool = null, store = null;
  if (env.LEARNX_DATABASE_URL) { pool = createPool(env.LEARNX_DATABASE_URL, { max: Number(env.LEARNX_DB_POOL ?? 8) }); const applied = await migrate(pool); if (applied.length) console.log(`Migrations applied: ${applied.join(', ')}`); store = createPgStore({ pool }); }
  let auth = null;
  if (env.LEARNX_AUTH === 'on') {
    auth = createAuth({ repo: pool ? pgAuthRepo(pool, store.tenantId) : memoryAuthRepo(), directory: USERS, secretKey: env.LEARNX_SECRET_KEY, issuer: env.LEARNX_PUBLIC_URL ?? `http://localhost:${env.PORT ?? 8787}` });
    if (env.LEARNX_SEED_PASSWORD) await auth.seed(() => env.LEARNX_SEED_PASSWORD);
  }
  // Edition 10: signed download links use LEARNX_SECRET_KEY (derived key); approvals default to typed confirmation unless LEARNX_STEP_UP says otherwise.
  const vaultSecret = env.LEARNX_SECRET_KEY ? (await import('node:crypto')).createHmac('sha256', env.LEARNX_SECRET_KEY).update('learnx-document-links').digest('hex') : null;
  const policy = env.LEARNX_STEP_UP ? { stepUp: env.LEARNX_STEP_UP } : {};
  const engine = createEngine({ start: '2026-11-17T04:50:00Z', liveClock: true, store, policy, vaultSecret, verifyOtp: auth ? (u, c) => auth.verifyActionCode(u, c) : null });
  const restored = await engine.restore();
  const app = createApp({ engine, model: modelConfigFromEnv(env), auth });
  const server = createServer(app); server.pool = pool; server.restored = restored; return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 8787);
  const server = await createServerFromEnv();
  server.listen(port, () => console.log(`LearnX AI Command Centre · http://localhost:${port}  · ${server.app.auth ? 'sign-in ON' : 'demo mode (no sign-in)'} · ${server.app.engine.store ? `PostgreSQL (${server.restored.runs} runs restored)` : 'in-memory'} · interpreter ${server.app.interpreter.name}`));
}
