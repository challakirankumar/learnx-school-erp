// The application facade + route table. Pure JavaScript (no Node APIs) so the SAME routes serve:
//   · the Node HTTP server (src/server.js) for the real deployment shape, and
//   · the in-browser "local" transport used by the live demo (web/ runs the engine in the page).
// Route shapes use plain sub-resources: /runs/:id/preview/approve — never "/preview:approve" (Edition 4, H1).
import { createEngine } from './engine.js';
import { createLocalInterpreter } from './interpreter.js';
import { createModelInterpreter } from './model-gateway.js';
import { createUnderstanding } from './understand.js';
import { createConversations } from './conversation.js';
import { createAutomations } from './automations.js';
import { CCError, envelope, uuid } from './core.js';
import { USERS, CAMPUSES, TODAY } from './fixtures.js';
import { REPORTS } from './reports.js';

export function createApp(opts = {}) {
  // opts.auth (auth.js) switches on real sign-in: the demo header and persona switcher are ignored and /demo routes vanish.
  const engine = opts.engine ?? createEngine(opts);
  const base = opts.interpreter ?? (opts.model ? createModelInterpreter({ config: opts.model, defs: engine.registry.list(), complete: opts.complete }) : createLocalInterpreter());
  // Edition 11: every interpreter (rules or model) runs inside the understanding layer (typos, Hinglish, follow-ons, analysis, steps, did-you-mean).
  const interpreter = opts.rawInterpreter ? base : createUnderstanding(base, { defs: engine.registry.list() });
  const conversations = createConversations(engine, interpreter);
  const automations = createAutomations(engine);
  return { engine, interpreter, conversations, automations, auth: opts.auth ?? null, demo: !opts.auth };
}

const P = '/api/v1/cc';
export const ROUTES = [
  ['GET', `${P}/server/info`, (a) => ({ mode: 'http', auth: !!a.auth, demo: a.demo, persistence: a.engine.store?.kind ?? 'memory', interpreter: a.interpreter.name }), { public: true }],
  ['POST', `${P}/auth/login`, async (a, u, b, p, h) => { if (!a.auth) throw new CCError('CC-NOT-ENABLED', 'Sign-in is off in demo mode.', { status: 404 }); limit(h, a); const r = await a.auth.login(b, meta(h)); return r.session ? withSession(r) : r; }, { public: true }],
  ['POST', `${P}/auth/verify`, async (a, u, b, p, h) => { if (!a.auth) throw new CCError('CC-NOT-ENABLED', 'Sign-in is off in demo mode.', { status: 404 }); limit(h, a); return withSession(await a.auth.verify(b, meta(h))); }, { public: true }],
  ['POST', `${P}/auth/logout`, async (a, u, b, p, h) => { await a.auth?.logout(cookies(h).lx_session); return { ok: true, $cookies: ['lx_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'] }; }, { public: true }],
  ['GET', `${P}/auth/me`, (a, u) => ({ user: { id: u.id, name: u.name, roles: u.roles, campuses: u.campusIds }, auth: !!a.auth })],
  ['GET', `${P}/demo/users`, (a) => { if (a.auth) throw new CCError('CC-RECORD-NOT-FOUND', 'No such Command Centre route', { status: 404 }); return Object.entries(USERS).map(([key, u]) => ({ key, name: u.name, roles: u.roles, campuses: u.campusIds })); }, { public: true }],
  ['GET', `${P}/me/capabilities`, (a, u) => ({ ...a.engine.capabilities(u), campuses: CAMPUSES.filter(c => u.campusIds.includes(c.id)), today: TODAY, interpreter: a.interpreter.name })],
  ['POST', `${P}/conversations/say`, (a, u, b) => a.conversations.say(u, b)],
  ['POST', `${P}/conversations/respond`, (a, u, b) => a.conversations.respond(u, b)],
  ['POST', `${P}/runs`, (a, u, b) => a.engine.start(u, b)],
  ['GET', `${P}/runs`, (a, u) => a.engine.runs(u)],
  ['GET', `${P}/runs/:id`, (a, u, b, p) => a.engine.runDetail(p.id)],
  ['POST', `${P}/runs/:id/plan/approve`, (a, u, b, p) => a.engine.approvePlan(u, p.id)],
  ['POST', `${P}/runs/:id/plan/reject`, (a, u, b, p) => a.engine.rejectPlan(u, p.id)],
  ['POST', `${P}/runs/:id/preview/edit`, (a, u, b, p) => b.text ? a.conversations.editByText(u, p.id, b.text, b.source ?? 'TEXT') : a.engine.editPreview(u, p.id, b.ops, b.source ?? 'CLICK')],
  ['POST', `${P}/runs/:id/preview/approve`, (a, u, b, p, h) => a.engine.approvePreview(u, p.id, { ...b, idempotencyKey: h['idempotency-key'] })],
  ['POST', `${P}/runs/:id/approver/decide`, (a, u, b, p) => a.engine.approverDecision(u, p.id, b)],
  ['POST', `${P}/runs/:id/cancel`, (a, u, b, p) => a.engine.cancel(u, p.id)],
  ['POST', `${P}/runs/:id/undo`, (a, u, b, p) => a.engine.undo(u, p.id)],
  ['GET', `${P}/runs/:id/proof`, (a, u, b, p) => a.engine.proof(p.id)],
  ['GET', `${P}/runs/:id/outputs/:format`, (a, u, b, p, h, q) => ({ $file: a.engine.output(p.id, p.format, q) })],
  ['GET', `${P}/inbox`, (a, u) => a.engine.inbox(u)],
  ['GET', `${P}/notifications`, (a, u) => a.engine.notificationsFor(u)],
  ['GET', `${P}/automations`, (a) => a.engine.modules.automations.list()],
  ['POST', `${P}/runs/:id/approval-link`, (a, u, b, p) => ({ token: a.engine.issueApprovalToken(u, p.id, b.kind ?? 'preview') })],
  ['GET', `${P}/approvals/:token`, (a, u, b, p) => a.engine.approvalByToken(p.token)],
  ['POST', `${P}/approvals/:token/decide`, (a, u, b, p) => a.engine.decideByToken(p.token, b)],
  ['GET', `${P}/rc/classes`, (a, u) => a.engine.modules.rcStudio.classes(u)],
  ['GET', `${P}/rc/remarks`, (a, u, b, p, h, q) => a.engine.modules.rcStudio.remarks(u, q)],
  ['GET', `${P}/rc/school`, (a) => a.engine.modules.rcStudio.school()],
  ['GET', `${P}/public/verify/:code`, (a, u, b, p) => a.engine.modules.rcStudio.verify(p.code), { public: true }],
  ['GET', `${P}/rc/presets`, (a) => a.engine.modules.rcStudio.presets()],
  ['GET', `${P}/rc/sample`, (a, u, b, p, h, q) => ({ $file: a.engine.modules.rcStudio.sample(u, q) })],
  ['GET', `${P}/rc/grid`, (a, u, b, p, h, q) => a.engine.modules.rcStudio.grid(u, q)],
  ['GET', `${P}/rc/batches/:id/outputs/:format`, (a, u, b, p, h, q) => ({ $file: a.engine.modules.rcStudio.batchFile(u, p.id, p.format, q) })],
  // ── Edition 10 · documents, exports, reports, approval settings ──
  ['GET', `${P}/runs/:id/document`, (a, u, b, p) => a.engine.document(p.id)],
  ['GET', `${P}/runs/:id/export/:format`, (a, u, b, p) => ({ $file: a.engine.exportRun(p.id, p.format) })],
  ['GET', `${P}/documents`, (a, u, b, p, h, q) => a.engine.documents(u, q)],
  ['GET', `${P}/documents/:id`, (a, u, b, p) => a.engine.documentById(u, p.id)],
  ['GET', `${P}/documents/:id/file/:format`, (a, u, b, p) => ({ $file: a.engine.documentFile(u, p.id, p.format) })],
  ['GET', `${P}/files/:id/download/:format`, (a, u, b, p, h, q) => ({ $file: { ...a.engine.download(p.id, p.format, q), disposition: q.dl === '1' ? 'attachment' : null } }), { public: true }],
  ['GET', `${P}/reports`, (a) => ({ reports: REPORTS.map(r => ({ id: r.id, title: r.title, group: r.group, desc: r.desc, period: r.period, permission: r.perm })) })],
  ['GET', `${P}/settings/approvals`, (a) => a.engine.settings()],
  ['POST', `${P}/settings/approvals`, (a, u, b) => a.engine.updateSettings(u, b)],
  ['GET', `${P}/health/commands`, (a) => ({ connectors: a.engine.connectors.board(), commands: a.engine.registry.list().map(f => ({ name: f.name, module: f.module, connector: f.connector, status: a.engine.connectors.status(f.connector) })) })],
];

export function matchRoute(method, url) {
  const path = url.split('?')[0];
  for (const [m, pattern, handler, opts = {}] of ROUTES) {
    if (m !== method) continue;
    const ps = pattern.split('/'), us = path.split('/');
    if (ps.length !== us.length) continue;
    const params = {}; let ok = true;
    ps.forEach((seg, i) => { if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(us[i]); else if (seg !== us[i]) ok = false; });
    if (ok) return { handler, params, opts };
  }
  return null;
}

export const cookies = h => Object.fromEntries(String(h.cookie ?? '').split(';').map(x => x.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const meta = h => ({ ip: String(h['x-forwarded-for'] ?? h['x-real-ip'] ?? '').split(',')[0].trim() || null, ua: h['user-agent'] ?? null });
const withSession = r => ({ user: { name: r.user.name, roles: r.user.roles }, $cookies: [`lx_session=${r.session}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${r.max_age}${process.env.LEARNX_COOKIE_SECURE === '0' ? '' : '; Secure'}`] });
// Sign-in attempts per IP per minute (per app, in memory; put a shared limiter in front in production).
function limit(h, a) { const hits = (a.limits ??= new Map()); const k = meta(h).ip ?? 'local'; const m = Math.floor(Date.now() / 60000); const v = hits.get(k); const n = v?.m === m ? v.n + 1 : 1; hits.set(k, { m, n }); if (n > 20) throw new CCError('CC-RATE-LIMIT', 'Too many sign-in attempts. Wait a minute and try again.', { status: 429 }); }
/** Who is calling: the session cookie (sign-in on), or the demo header (demo mode). */
async function identify(app, h, method) {
  if (!app.auth) return app.engine.user(h['x-demo-user'] ?? 'admin');
  const c = cookies(h).lx_session; const u = await app.auth.userForSession(c);
  if (u && method !== 'GET' && h['x-requested-with'] !== 'learnx') throw new CCError('CC-PERMISSION', 'Cross-site request refused.', { status: 403 });
  return u;
}

/** One dispatcher for both transports. Returns { status, body, headers }. */
export async function dispatch(app, { method, url, headers = {}, body }) {
  const requestId = 'CC-REQ-' + uuid().slice(0, 6);
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const r = matchRoute(method, url);
  if (!r) return { status: 404, body: envelope(new CCError('CC-RECORD-NOT-FOUND', 'No such Command Centre route', { detail: `${method} ${url}` }), { requestId }), requestId };
  let user = null;
  try { user = r.opts.public ? null : await identify(app, h, method); } catch (e) { return { status: e.status ?? 403, body: envelope(e, { requestId }), requestId }; }
  if (!user && !r.opts.public) return { status: 401, body: envelope(new CCError('CC-AUTH', app.auth ? 'Please sign in.' : 'Unknown user', { status: 401 }), { requestId }), requestId };
  try {
    const query = Object.fromEntries(new URLSearchParams(url.split('?')[1] ?? ''));
    const out = await r.handler(app, user, typeof body === 'string' && body ? JSON.parse(body) : body ?? {}, r.params, h, query);
    await app.engine.persist?.();                      // stored before the person sees the answer
    const setCookie = out?.$cookies; if (setCookie) delete out.$cookies;
    return { status: 200, body: out, requestId, ...(setCookie ? { headers: { 'set-cookie': setCookie } } : {}) };
  } catch (e) {
    try { await app.engine.persist?.(); } catch { /* the original error is what the person needs */ }
    return { status: e.status ?? e.extra?.status ?? 500, body: envelope(e, { requestId, run: e.run, nothingWritten: e.extra?.nothingWritten ?? null }), requestId };
  }
}
