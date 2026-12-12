// Edition 9 · Sign-in for the Command Centre and MCP.
//   Passwords   scrypt (N=2^15, r=8, p=1, 16-byte salt), constant-time compare, lockout after 5 failures for 15 minutes.
//   2nd factor  authenticator app codes (TOTP, RFC 6238: HMAC-SHA1, 6 digits, 30 s, ±1 step), replay-protected, secret
//               stored AES-256-GCM-encrypted with the server key. The same code confirms sensitive approvals (OTP gate).
//   Sessions    32 random bytes in an HttpOnly SameSite=Lax cookie; only the SHA-256 is stored; 12 h absolute, 2 h idle.
//   OAuth 2.1   for MCP clients: dynamic client registration, authorization code + PKCE S256 (required), audience-bound
//               opaque access tokens (1 h) and rotating refresh tokens (30 days); RFC 8414 + RFC 9728 metadata.
// Identity (who someone is, their roles and campuses) comes from the directory (LearnX users); this module only proves it.
import crypto from 'node:crypto';
import { CCError } from './core.js';

const H = s => crypto.createHash('sha256').update(s).digest('hex');
const rnd = (n = 32) => crypto.randomBytes(n).toString('base64url');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const b32encode = buf => { let bits = 0, val = 0, out = ''; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(val << (5 - bits)) & 31]; return out; };
export const b32decode = s => { let bits = 0, val = 0; const out = []; for (const c of s.replace(/=+$/, '').toUpperCase()) { const i = B32.indexOf(c); if (i < 0) continue; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };

export function hashPassword(pw) { const salt = crypto.randomBytes(16); const h = crypto.scryptSync(pw, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }); return `scrypt$32768$8$1$${salt.toString('base64url')}$${h.toString('base64url')}`; }
export function verifyPassword(pw, stored) {
  if (!stored?.startsWith('scrypt$')) { crypto.scryptSync('x', 'y', 32); return false; }       // same cost when the account has no password
  const [, N, r, p, salt, h] = stored.split('$'); const got = crypto.scryptSync(pw, Buffer.from(salt, 'base64url'), 32, { N: +N, r: +r, p: +p, maxmem: 64 * 1024 * 1024 });
  return crypto.timingSafeEqual(got, Buffer.from(h, 'base64url'));
}
export function totp(secretB32, step = Math.floor(Date.now() / 30000)) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', b32decode(secretB32)).update(c).digest();
  const o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}
function sealer(key) {
  const k = crypto.createHash('sha256').update(key).digest();
  return { seal: s => { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', k, iv); const e = Buffer.concat([c.update(s, 'utf8'), c.final()]); return [iv, c.getAuthTag(), e].map(b => b.toString('base64url')).join('.'); },
    open: s => { const [iv, tag, e] = s.split('.').map(x => Buffer.from(x, 'base64url')); const d = crypto.createDecipheriv('aes-256-gcm', k, iv); d.setAuthTag(tag); return Buffer.concat([d.update(e), d.final()]).toString('utf8'); } };
}

// ── Repositories (same interface; memory for tests and the demo, PostgreSQL for deployments) ──────────────────────
export function memoryAuthRepo() {
  const A = new Map(), S = new Map(), C = new Map(), E = [], OC = new Map(), CO = new Map(), T = new Map();
  return {
    kind: 'memory',
    async getAccount(login) { return [...A.values()].find(a => a.login === login) ?? null; }, async getAccountById(id) { return A.get(id) ?? null; },
    async getAccountByDirectory(d) { return [...A.values()].find(a => a.directory_id === d) ?? null; },
    async upsertAccount(a) { const cur = [...A.values()].find(x => x.login === a.login); const rec = { failed_attempts: 0, locked_until: null, totp_secret_enc: null, totp_last_step: null, mfa_required: true, ...cur, ...a, id: cur?.id ?? crypto.randomUUID() }; A.set(rec.id, rec); return rec; },
    async updateAccount(id, patch) { Object.assign(A.get(id), patch); },
    async createSession(s) { S.set(s.id_hash, { ...s, last_seen_at: new Date().toISOString(), revoked_at: null }); }, async getSession(h) { return S.get(h) ?? null; },
    async touchSession(h) { const s = S.get(h); if (s) s.last_seen_at = new Date().toISOString(); }, async revokeSession(h) { const s = S.get(h); if (s) s.revoked_at = new Date().toISOString(); },
    async createChallenge(c) { const id = crypto.randomUUID(); C.set(id, { id, attempts: 0, consumed_at: null, ...c }); return id; }, async getChallenge(id) { return C.get(id) ?? null; },
    async updateChallenge(id, p) { Object.assign(C.get(id), p); }, async logEvent(e) { E.push({ ...e, at: new Date().toISOString() }); }, events: E,
    async createClient(c) { OC.set(c.client_id, c); }, async getClient(id) { return OC.get(id) ?? null; },
    async createCode(c) { CO.set(c.code_hash, { ...c, consumed_at: null }); }, async getCode(h) { return CO.get(h) ?? null; }, async consumeCode(h) { const c = CO.get(h); if (!c || c.consumed_at) return false; c.consumed_at = new Date().toISOString(); return true; },
    async createToken(t) { T.set(t.token_hash, { ...t, revoked_at: null }); }, async getToken(h) { return T.get(h) ?? null; }, async revokeToken(h) { const t = T.get(h); if (t) t.revoked_at = new Date().toISOString(); },
  };
}
export function pgAuthRepo(pool, tenantId) {
  const one = async (sql, p) => (await pool.query(sql, p)).rows[0] ?? null;
  return {
    kind: 'postgres',
    getAccount: login => one('SELECT * FROM cc_user_account WHERE tenant_id = $1 AND login = $2', [tenantId, login]),
    getAccountById: id => one('SELECT * FROM cc_user_account WHERE id = $1', [id]),
    getAccountByDirectory: d => one('SELECT * FROM cc_user_account WHERE tenant_id = $1 AND directory_id = $2', [tenantId, d]),
    upsertAccount: a => one(`INSERT INTO cc_user_account (tenant_id, login, directory_id, display_name, password_hash, mfa_required) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (tenant_id, login) DO UPDATE SET display_name = EXCLUDED.display_name, directory_id = EXCLUDED.directory_id, mfa_required = EXCLUDED.mfa_required,
      password_hash = COALESCE(cc_user_account.password_hash, EXCLUDED.password_hash) RETURNING *`, [tenantId, a.login, a.directory_id, a.display_name, a.password_hash ?? null, a.mfa_required ?? true]),
    async updateAccount(id, p) { const k = Object.keys(p); await pool.query(`UPDATE cc_user_account SET ${k.map((x, i) => `${x} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...k.map(x => p[x])]); },
    createSession: s => pool.query('INSERT INTO cc_session (id_hash, user_id, expires_at, ip, user_agent) VALUES ($1,$2,$3,$4,$5)', [s.id_hash, s.user_id, s.expires_at, s.ip ?? null, s.user_agent ?? null]),
    getSession: h => one('SELECT * FROM cc_session WHERE id_hash = $1', [h]),
    touchSession: h => pool.query('UPDATE cc_session SET last_seen_at = now() WHERE id_hash = $1', [h]),
    revokeSession: h => pool.query('UPDATE cc_session SET revoked_at = now() WHERE id_hash = $1', [h]),
    async createChallenge(c) { return (await one('INSERT INTO cc_login_challenge (user_id, purpose, pending_secret_enc, expires_at) VALUES ($1,$2,$3,$4) RETURNING id', [c.user_id, c.purpose, c.pending_secret_enc ?? null, c.expires_at])).id; },
    getChallenge: id => /^[0-9a-f-]{36}$/.test(id) ? one('SELECT * FROM cc_login_challenge WHERE id = $1', [id]) : null,
    async updateChallenge(id, p) { const k = Object.keys(p); await pool.query(`UPDATE cc_login_challenge SET ${k.map((x, i) => `${x} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...k.map(x => p[x])]); },
    logEvent: e => pool.query('INSERT INTO cc_login_event (tenant_id, login, ok, reason, ip) VALUES ($1,$2,$3,$4,$5)', [tenantId, e.login, e.ok, e.reason ?? null, e.ip ?? null]),
    createClient: c => pool.query('INSERT INTO cc_oauth_client (client_id, client_name, redirect_uris) VALUES ($1,$2,$3)', [c.client_id, c.client_name, `{${c.redirect_uris.map(u => '"' + u.replace(/"/g, '') + '"').join(',')}}`]),
    async getClient(id) { const r = await one('SELECT client_id, client_name, redirect_uris::text AS r FROM cc_oauth_client WHERE client_id = $1', [id]); return r && { client_id: r.client_id, client_name: r.client_name, redirect_uris: r.r.replace(/^\{|\}$/g, '').split(',').map(x => x.replace(/^"|"$/g, '')).filter(Boolean) }; },
    createCode: c => pool.query('INSERT INTO cc_oauth_code (code_hash, client_id, user_id, redirect_uri, code_challenge, scope, resource, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [c.code_hash, c.client_id, c.user_id, c.redirect_uri, c.code_challenge, c.scope, c.resource, c.expires_at]),
    getCode: h => one('SELECT * FROM cc_oauth_code WHERE code_hash = $1', [h]),
    async consumeCode(h) { return (await pool.query('UPDATE cc_oauth_code SET consumed_at = now() WHERE code_hash = $1 AND consumed_at IS NULL', [h])).rowCount === 1; },
    createToken: t => pool.query('INSERT INTO cc_oauth_token (token_hash, kind, client_id, user_id, scope, resource, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [t.token_hash, t.kind, t.client_id, t.user_id, t.scope, t.resource, t.expires_at]),
    getToken: h => one('SELECT * FROM cc_oauth_token WHERE token_hash = $1', [h]),
    revokeToken: h => pool.query('UPDATE cc_oauth_token SET revoked_at = now() WHERE token_hash = $1', [h]),
  };
}

// ── The service ─────────────────────────────────────────────────────────────────────────────────────────────────
export function createAuth({ repo = memoryAuthRepo(), directory, secretKey, issuer = 'http://localhost:8787', now = () => Date.now(), sessionHours = 12, idleHours = 2 }) {
  if (!secretKey || secretKey.length < 16) throw new Error('LEARNX_SECRET_KEY must be set (at least 16 characters) when sign-in is on.');
  const box = sealer(secretKey); const iso = ms => new Date(ms).toISOString();
  const dirUser = id => Object.values(directory).find(u => u.id === id) ?? null;
  const fail = async (login, reason, ip) => { await repo.logEvent({ login, ok: false, reason, ip }); return new CCError('CC-AUTH', 'Wrong sign-in details, or the account is locked. Try again or ask the school office.', { status: 401 }); };
  async function newSession(acc, meta = {}) {
    const raw = rnd(32); await repo.createSession({ id_hash: H(raw), user_id: acc.id, expires_at: iso(now() + sessionHours * 3600e3), ip: meta.ip, user_agent: meta.ua });
    await repo.updateAccount(acc.id, { last_login_at: iso(now()), failed_attempts: 0, locked_until: null }); await repo.logEvent({ login: acc.login, ok: true, ip: meta.ip });
    return { session: raw, user: dirUser(acc.directory_id), max_age: sessionHours * 3600 };
  }
  function checkTotp(acc, code, secretB32 = null) {
    const secret = secretB32 ?? (acc.totp_secret_enc ? box.open(acc.totp_secret_enc) : null); if (!secret || !/^\d{6}$/.test(String(code ?? ''))) return null;
    const step = Math.floor(now() / 30000);
    for (const s of [step, step - 1, step + 1]) if (totp(secret, s) === code && (acc.totp_last_step == null || s > Number(acc.totp_last_step))) return s;
    return null;
  }
  const svc = {
    repo, issuer,
    /** Create accounts for directory users (first deployment / demo). Existing passwords are kept. */
    async seed(passwordFor) { for (const [login, u] of Object.entries(directory)) if (!u.public) await repo.upsertAccount({ login, directory_id: u.id, display_name: u.name, password_hash: hashPassword(passwordFor(login, u)), mfa_required: true }); },
    async setPassword(login, pw) { if (String(pw).length < 10) throw new CCError('CC-VALIDATION', 'Use at least 10 characters.'); const a = await repo.getAccount(login); await repo.updateAccount(a.id, { password_hash: hashPassword(pw) }); },
    /** Step 1: login + password → a challenge for the authenticator code (or enrolment on first sign-in). */
    async login({ login, password }, meta = {}) {
      const acc = await repo.getAccount(String(login ?? '').trim().toLowerCase());
      if (!acc) { verifyPassword(String(password), null); throw await fail(String(login), 'unknown login', meta.ip); }
      if (acc.locked_until && new Date(acc.locked_until).getTime() > now()) throw await fail(acc.login, 'locked', meta.ip);
      if (!verifyPassword(String(password ?? ''), acc.password_hash)) {
        const n = (acc.failed_attempts ?? 0) + 1; await repo.updateAccount(acc.id, { failed_attempts: n, ...(n >= 5 ? { locked_until: iso(now() + 15 * 60e3) } : {}) });
        throw await fail(acc.login, n >= 5 ? 'locked after 5 failures' : 'wrong password', meta.ip);
      }
      if (!acc.mfa_required) return newSession(acc, meta);
      if (!acc.totp_secret_enc) {   // first sign-in: enrol an authenticator app
        const secret = b32encode(crypto.randomBytes(20)); const id = await repo.createChallenge({ user_id: acc.id, purpose: 'ENROL', pending_secret_enc: box.seal(secret), expires_at: iso(now() + 10 * 60e3) });
        return { challenge: id, step: 'ENROL', secret, otpauth: `otpauth://totp/LearnX:${encodeURIComponent(acc.login)}?secret=${secret}&issuer=LearnX&algorithm=SHA1&digits=6&period=30` };
      }
      return { challenge: await repo.createChallenge({ user_id: acc.id, purpose: 'LOGIN', expires_at: iso(now() + 5 * 60e3) }), step: 'CODE' };
    },
    /** Step 2: the 6-digit code from the authenticator app → session. */
    async verify({ challenge, code }, meta = {}) {
      const c = await repo.getChallenge(String(challenge ?? '')); if (!c || c.consumed_at || new Date(c.expires_at).getTime() < now() || c.attempts >= 5) throw new CCError('CC-AUTH', 'This sign-in has expired. Start again.', { status: 401 });
      const acc = await repo.getAccountById(c.user_id);
      const secret = c.purpose === 'ENROL' ? box.open(c.pending_secret_enc) : null; const step = checkTotp(acc, String(code ?? '').replace(/\s/g, ''), secret);
      if (step == null) { await repo.updateChallenge(c.id, { attempts: c.attempts + 1 }); throw await fail(acc.login, 'wrong code', meta.ip); }
      await repo.updateChallenge(c.id, { consumed_at: iso(now()) });
      await repo.updateAccount(acc.id, { totp_last_step: step, ...(c.purpose === 'ENROL' ? { totp_secret_enc: c.pending_secret_enc } : {}) });
      return newSession({ ...acc, totp_last_step: step }, meta);
    },
    /** Cookie value → directory user (or null). Enforces absolute expiry, idle timeout and revocation. */
    async userForSession(raw) {
      if (!raw) return null; const s = await repo.getSession(H(raw)); if (!s || s.revoked_at || new Date(s.expires_at).getTime() < now() || new Date(s.last_seen_at).getTime() < now() - idleHours * 3600e3) return null;
      await repo.touchSession(H(raw)); const acc = await repo.getAccountById(s.user_id); return acc ? dirUser(acc.directory_id) : null;
    },
    logout: raw => raw ? repo.revokeSession(H(raw)) : null,
    /** OTP gate for sensitive approvals: the authenticator code of the approving user (replay-protected). */
    async verifyActionCode(user, code) { const acc = await repo.getAccountByDirectory(user.id); if (!acc) return false; const s = checkTotp(acc, String(code ?? '')); if (s == null) return false; await repo.updateAccount(acc.id, { totp_last_step: s }); return true; },

    // ── OAuth 2.1 for MCP ──
    metadata: resource => ({ issuer, authorization_endpoint: `${issuer}/oauth/authorize`, token_endpoint: `${issuer}/oauth/token`, registration_endpoint: `${issuer}/oauth/register`,
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['learnx.commands'] }),
    resourceMetadata: resource => ({ resource, authorization_servers: [issuer], scopes_supported: ['learnx.commands'], bearer_methods_supported: ['header'], resource_name: 'LearnX AI Command Centre (MCP)' }),
    async register({ client_name, redirect_uris }) {
      if (!Array.isArray(redirect_uris) || !redirect_uris.length) throw new CCError('CC-VALIDATION', 'redirect_uris is required', { status: 400 });
      for (const u of redirect_uris) { const x = new URL(u); if (!(x.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname)) || x.hash) throw new CCError('CC-VALIDATION', `redirect_uri must be https or loopback: ${u}`, { status: 400 }); }
      const client = { client_id: 'lxc_' + rnd(12), client_name: String(client_name ?? 'MCP client').slice(0, 80), redirect_uris }; await repo.createClient(client);
      return { ...client, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] };
    },
    async checkAuthorizeRequest(q) {
      const client = await repo.getClient(q.client_id ?? ''); if (!client) throw new CCError('CC-VALIDATION', 'Unknown client', { status: 400 });
      if (!client.redirect_uris.includes(q.redirect_uri)) throw new CCError('CC-VALIDATION', 'redirect_uri is not registered for this client', { status: 400 });
      if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(q.code_challenge ?? '')) throw new CCError('CC-VALIDATION', 'PKCE S256 and response_type=code are required', { status: 400 });
      return client;
    },
    async issueCode(user, q) {
      await svc.checkAuthorizeRequest(q); const acc = await repo.getAccountByDirectory(user.id); const code = rnd(32);
      await repo.createCode({ code_hash: H(code), client_id: q.client_id, user_id: acc.id, redirect_uri: q.redirect_uri, code_challenge: q.code_challenge, scope: q.scope || 'learnx.commands', resource: q.resource || `${issuer}/mcp`, expires_at: iso(now() + 10 * 60e3) });
      const u = new URL(q.redirect_uri); u.searchParams.set('code', code); if (q.state) u.searchParams.set('state', q.state); return u.toString();
    },
    async token(b) {
      const bad = m => new CCError('CC-AUTH', m, { status: 400, oauth: 'invalid_grant' });
      let acc, client_id, scope, resource;
      if (b.grant_type === 'authorization_code') {
        const c = await repo.getCode(H(String(b.code ?? ''))); if (!c || c.consumed_at || new Date(c.expires_at).getTime() < now()) throw bad('Code expired or already used');
        if (c.client_id !== b.client_id || c.redirect_uri !== b.redirect_uri) throw bad('Client or redirect_uri does not match');
        if (crypto.createHash('sha256').update(String(b.code_verifier ?? '')).digest('base64url') !== c.code_challenge) throw bad('PKCE verification failed');
        if (!(await repo.consumeCode(c.code_hash))) throw bad('Code already used');
        acc = await repo.getAccountById(c.user_id); ({ client_id, scope, resource } = c);
      } else if (b.grant_type === 'refresh_token') {
        const t = await repo.getToken(H(String(b.refresh_token ?? ''))); if (!t || t.kind !== 'refresh' || t.revoked_at || new Date(t.expires_at).getTime() < now() || t.client_id !== b.client_id) throw bad('Refresh token is not valid');
        await repo.revokeToken(t.token_hash); acc = await repo.getAccountById(t.user_id); ({ client_id, scope, resource } = t);   // rotation
      } else throw new CCError('CC-VALIDATION', 'unsupported_grant_type', { status: 400, oauth: 'unsupported_grant_type' });
      const access = rnd(32), refresh = rnd(32);
      await repo.createToken({ token_hash: H(access), kind: 'access', client_id, user_id: acc.id, scope, resource, expires_at: iso(now() + 3600e3) });
      await repo.createToken({ token_hash: H(refresh), kind: 'refresh', client_id, user_id: acc.id, scope, resource, expires_at: iso(now() + 30 * 86400e3) });
      return { access_token: access, token_type: 'Bearer', expires_in: 3600, refresh_token: refresh, scope };
    },
    /** Bearer → directory user, only if the token was issued for THIS resource (audience binding). */
    async userForBearer(token, resource) {
      if (!token) return null; const t = await repo.getToken(H(token)); if (!t || t.kind !== 'access' || t.revoked_at || new Date(t.expires_at).getTime() < now()) return null;
      if (resource && t.resource !== resource) return null;
      const acc = await repo.getAccountById(t.user_id); return acc ? dirUser(acc.directory_id) : null;
    },
  };
  return svc;
}
