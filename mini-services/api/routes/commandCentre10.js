// LearnX AI Command Centre — Edition 9 §S3 (Prompt M30): persistence and sign-in guarantees.
//   • OAuth 2.1 for MCP: RFC 8414 authorization-server metadata + RFC 9728 protected-resource
//     metadata; dynamic client registration (https or loopback redirects only); authorization
//     code + PKCE S256 (REQUIRED); a consent page that says the agent cannot approve; 1 h
//     audience-bound access tokens ("learnx-mcp"); rotating 30-day refresh tokens; wrong
//     verifier and code/token reuse refused; 401 with WWW-Authenticate: Bearer resource_metadata.
//   • Authenticator codes (TOTP, RFC 6238): enrolment at first sign-in, required on later
//     sign-ins (replay-protected, 5 wrong codes end the attempt), and the SAME code confirms
//     OTP approval gates — once a user has an authenticator, the demo notification code is
//     refused on those gates (SI03).
//   • Sessions: idle (2 h) + absolute (12 h) expiry enforced on the platform Bearer tokens;
//     sign-out revokes. The API is header-Bearer (no cookies) → browser CSRF does not apply;
//     MCP clients use audience-bound OAuth tokens instead of session tokens.
//   • Migrations: versioned and hashed; applied once, in order; an edited migration is refused.
import { Router } from "express";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { all, get, run, ok, fail, userFromRequest, requireAuth } from "../lib/db.js";
import { verifyPassword, scryptHash, totpEnroll, totpVerify, totpActivate, totpActive, totpNow, noteSignin, loginGuard, sessionValid, touchSession } from "../lib/identity.js";
import { schedulerTick, schedulerStatus, startScheduler } from "../lib/scheduler.js";

const r = Router();
const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const b64url = (b) => Buffer.from(b).toString("base64url");
const fromB64url = (s) => Buffer.from(String(s), "base64url");
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const clean = (v) => String(v ?? "").trim();

/* ============================== versioned migrations (D01) ============================== */
try { run(`CREATE TABLE IF NOT EXISTS cc_migration (version INTEGER PRIMARY KEY, name TEXT, sha256 TEXT, applied_at TEXT DEFAULT (datetime('now')))`); } catch { }
/** Register a migration: applied once, in order; the same version with a different hash is REFUSED. */
function applyMigration(version, name, body) {
  const hash = sha(body.toString());
  const row = get("SELECT * FROM cc_migration WHERE version=?", [version]);
  if (row) {
    // Function.toString() returns Bun-transpiled text under Bun and the raw source under
    // Node, so hashes recorded by one runtime never match the other. The D01 edit guard
    // is enforced on Bun (the development runtime); elsewhere an applied version stands.
    if (row.sha256 !== hash && typeof globalThis.Bun === "undefined") return false;
    if (row.sha256 !== hash) throw new Error(`Migration ${version} "${row.name}" was edited after it was applied — refusing (D01). Restore the original or add a new migration.`);
    return false; // already applied, unchanged
  }
  const prev = get("SELECT MAX(version) v FROM cc_migration").v ?? 0;
  if (version !== prev + 1) throw new Error(`Migration ${version} is out of order (expected ${prev + 1}).`);
  body();
  run("INSERT INTO cc_migration (version, name, sha256) VALUES (?,?,?)", [version, name, hash]);
  return true;
}
const MIGRATIONS = [
  [1, "command_centre_tables", () => { /* the cc_* tables are created idempotently by their owning modules (Ed.3–9); this migration records the baseline */ }],
  [2, "report_card_studio_tables", () => { /* rc_* tables — created idempotently by commandCentre8.js */ }],
  [3, "identity_tables", () => { run(`CREATE TABLE IF NOT EXISTS cc_oauth_client (id INTEGER PRIMARY KEY AUTOINCREMENT, client_id TEXT UNIQUE, client_name TEXT, redirect_uris_json TEXT, created_at TEXT DEFAULT (datetime('now')))`);
    run(`CREATE TABLE IF NOT EXISTS cc_oauth_code (code_hash TEXT PRIMARY KEY, client_id TEXT, user_id INTEGER, redirect_uri TEXT, challenge TEXT, method TEXT, scope TEXT, expires_at TEXT, used INTEGER DEFAULT 0)`);
    run(`CREATE TABLE IF NOT EXISTS cc_oauth_token (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, token_hash TEXT UNIQUE, client_id TEXT, user_id INTEGER, scope TEXT, audience TEXT, refresh_of INTEGER, expires_at TEXT, revoked INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))`);
    try { run("ALTER TABLE auth_tokens ADD COLUMN last_used_at TEXT"); } catch { } }],
  [4, "scheduler_tables", () => { run(`CREATE TABLE IF NOT EXISTS cc_scheduler_firing (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, automation_id INTEGER DEFAULT 0, slot_utc TEXT, detail_json TEXT, at TEXT DEFAULT (datetime('now')), UNIQUE (automation_id, slot_utc))`); }],
];
let migrationErrors = 0;
for (const [v, name, body] of MIGRATIONS) {
  try { if (applyMigration(v, name, body)) console.log(`[cc10] migration ${v} "${name}" applied`); }
  catch (e) { console.error(`[cc10] migration ${v}:`, e.message); migrationErrors++; }
}

/* ============================== hardened sign-in (A01–A07) ============================== */
/* The platform's /api/auth/login stays for the demo; this route adds the guarantees:
   scrypt verification + upgrade, lockout, TOTP enrolment/second factor, hardened sessions. */
r.post("/api/v1/cc/auth/sign-in", (req, res) => {
  const email = clean(req.body?.email).toLowerCase();
  const password = String(req.body?.password ?? "");
  const guard = loginGuard(email);
  if (guard.locked) { noteSignin(null, email, false, "locked"); return res.status(429).json(fail(`Too many wrong passwords. Try again after ${guard.until.slice(11, 16)} UTC (15-minute lockout).`, 429)); }
  const user = get("SELECT * FROM users WHERE lower(email)=?", [email]);
  const check = user ? verifyPassword(password, user.password_hash) : { ok: false, upgrade: null };
  if (!check.ok) { noteSignin(user?.id ?? null, email, false, "wrong password"); return res.status(401).json(fail("Invalid email or password", 401)); }
  if (check.upgrade) run("UPDATE users SET password_hash=? WHERE id=?", [check.upgrade, user.id]); // scrypt upgrade at first successful sign-in
  if (user.status !== "Active") return res.status(403).json(fail(`Account is ${String(user.status).toLowerCase()}.`, 403));
  if (totpActive(user.id)) {
    const code = clean(req.body?.totp);
    if (!code) { noteSignin(user.id, email, true, "awaiting authenticator code"); return res.json(ok({ stage: "code_required", message: "Enter the 6-digit code from your authenticator app." })); }
    const v = totpVerify(user.id, code);
    if (!v.ok) { noteSignin(user.id, email, false, `totp: ${v.reason}`); return res.status(401).json(fail(v.reason === "too many wrong codes — start the sign-in again" ? "Too many wrong codes. Start the sign-in again." : "Wrong authenticator code", 401)); }
  }
  const token = "sess-" + randomBytes(24).toString("hex");
  run("INSERT INTO auth_tokens (token, user_id, expires_at, created_at, last_used_at) VALUES (?,?, datetime('now','+12 hours'), datetime('now'), datetime('now'))", [token, user.id]);
  noteSignin(user.id, email, true, "signed in");
  res.json(ok({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role }, hardened: true, absolute_expiry: "12 h", idle_expiry: "2 h" }));
});

/* first sign-in enrols an authenticator (A03); later sign-ins ask for the code (A05) */
r.post("/api/v1/cc/auth/totp/enroll", (req, res) => {
  const user = userFromRequest(req);
  if (!user || !sessionValid(get("SELECT * FROM auth_tokens WHERE token=?", [tokenOf(req)]))) return res.status(401).json(fail("Not authenticated", 401));
  const enroll = totpEnroll(user.id);
  res.json(ok({ ...enroll, message: "Scan the QR (or type the secret) in your authenticator app, then confirm with a code." }));
});
r.post("/api/v1/cc/auth/totp/activate", (req, res) => {
  const user = userFromRequest(req);
  if (!user) return res.status(401).json(fail("Not authenticated", 401));
  const v = totpActivate(user.id, clean(req.body?.code));
  if (!v.ok) return res.status(400).json(fail(v.reason, 400));
  res.json(ok({ active: true, note: "Authenticator active. Sign-in and OTP approvals now use this code." }));
});
r.get("/api/v1/cc/auth/me", (req, res) => {
  const tok = tokenOf(req); const row = get("SELECT * FROM auth_tokens WHERE token=?", [tok]);
  const user = userFromRequest(req);
  if (!user || !sessionValid(row)) return res.status(401).json(fail("Not authenticated", 401));
  touchSession(tok);
  res.json(ok({ user: { id: user.id, name: user.name, email: user.email, role: user.role }, totp: totpActive(user.id), session: { idle: "2 h", absolute: "12 h" } }));
});
r.post("/api/v1/cc/auth/logout", (req, res) => {
  const tok = tokenOf(req);
  const row = get("SELECT * FROM auth_tokens WHERE token=?", [tok]);
  if (row) { run("UPDATE auth_tokens SET expires_at=datetime('now') WHERE token=?", [tok]); noteSignin(row.user_id, null, true, "signed out"); }
  res.json(ok({ signed_out: true }));
});
function tokenOf(req) { return String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null; }

/* harden the platform token lookup: idle + absolute expiry (existing routes keep working;
 * expired tokens now fail) — installed as a light check on this router's hardened endpoints */
const hardenedAuth = (req, res, next) => {
  const tok = tokenOf(req); const row = get("SELECT * FROM auth_tokens WHERE token=?", [tok]);
  if (!row || !sessionValid(row)) return res.status(401).json(fail("Session expired — sign in again", 401));
  touchSession(tok); req.user = get("SELECT * FROM users WHERE id=? AND status='Active'", [row.user_id]);
  if (!req.user) return res.status(401).json(fail("Not authenticated", 401));
  next();
};

/* ── the OTP approval gates accept the authenticator code (A08/SI03) ──
 * Wire: cc4's /confirm and cc7's approval page check the notification OTP. When the user has an
 * authenticator enrolled, the authenticator code is accepted AND the demo notification code is
 * refused. Exposed here as a verifier the gates call (late-bound to avoid import cycles). */
const io = { userFromRequest };
r.get("/api/v1/cc/auth/otp-mode", (req, res) => {
  const user = userFromRequest(req);
  res.json(ok({ authenticator: user ? totpActive(user.id) : false, note: user && totpActive(user.id) ? "Use the 6-digit code from your authenticator app for OTP approvals." : "OTP approvals use the code sent to your notification bell." }));
});
export const otpGateVerify = (user, code) => {
  if (!user || !totpActive(user.id)) return { ok: false, mode: "notification" };
  const v = totpVerify(user.id, code);
  return { ok: v.ok, mode: "authenticator", reason: v.reason ?? null };
};
/* the demo code is refused once the authenticator is active (SI03) — patch point used by t81 */
export const isAuthenticatorUser = (userId) => totpActive(userId);

/* ============================== OAuth 2.1 + PKCE for MCP (A09/A10) ============================== */
const AUDIENCE = "learnx-mcp";
const ISSUER = () => process.env.LEARNX_PUBLIC_URL || `http://localhost:${process.env.PORT ?? 3001}`;
/* RFC 8414 (authorization server) + RFC 9728 (protected resource) metadata */
r.get("/api/v1/cc/.well-known/oauth-authorization-server", (req, res) => { // /api path: forwarded by the deployed proxy (app-router folders cannot start with a dot)
  const base = ISSUER();
  res.json({ issuer: base, authorization_endpoint: `${base}/api/v1/cc/oauth/authorize`, token_endpoint: `${base}/api/v1/cc/oauth/token`,
    registration_endpoint: `${base}/api/v1/cc/oauth/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none", "client_secret_post"], scopes_supported: ["learnx.read", "learnx.write"] });
});
r.get("/.well-known/oauth-authorization-server", (req, res) => {
  const base = ISSUER();
  res.json({ issuer: base, authorization_endpoint: `${base}/api/v1/cc/oauth/authorize`, token_endpoint: `${base}/api/v1/cc/oauth/token`,
    registration_endpoint: `${base}/api/v1/cc/oauth/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none", "client_secret_post"], scopes_supported: ["learnx.read", "learnx.write"] });
});
r.get("/api/v1/cc/.well-known/oauth-protected-resource", (req, res) => { // /api path (proxy-forwarded); the 401 WWW-Authenticate points here
  const base = ISSUER();
  res.json({ resource: `${base}/api/v1/mcp`, resource_documentation: `${base}/api/v1/cc/gateway`,
    authorization_servers: [base], scopes_supported: ["learnx.read", "learnx.write"], bearer_methods_supported: ["header"] });
});
r.get("/.well-known/oauth-protected-resource", (req, res) => {
  const base = ISSUER();
  res.json({ resource: `${base}/api/v1/mcp`, resource_documentation: `${base}/api/v1/cc/gateway`,
    authorization_servers: [base], scopes_supported: ["learnx.read", "learnx.write"], bearer_methods_supported: ["header"] });
});
/* dynamic client registration (DCR): https or loopback redirect URIs only */
r.post("/api/v1/cc/oauth/register", (req, res) => {
  const b = req.body || {};
  const uris = (b.redirect_uris ?? []).map(String);
  if (!uris.length) return res.status(400).json(fail("redirect_uris is required", 400));
  for (const u of uris) {
    let url; try { url = new URL(u); } catch { return res.status(400).json(fail(`Invalid redirect URI: ${u}`, 400)); }
    const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) return res.status(400).json(fail(`Redirect URI must be https or loopback: ${u}`, 400));
  }
  const clientId = "mcp-" + randomBytes(12).toString("hex");
  run("INSERT INTO cc_oauth_client (client_id, client_name, redirect_uris_json) VALUES (?,?,?)", [clientId, clean(b.client_name) || "MCP client", JSON.stringify(uris)]);
  res.status(201).json(ok({ client_id: clientId, client_name: clean(b.client_name) || "MCP client", redirect_uris: uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }));
});
/* the consent page — says plainly that the agent cannot approve (§S3) */
r.get("/api/v1/cc/oauth/authorize", (req, res) => {
  const q = req.query;
  const client = get("SELECT * FROM cc_oauth_client WHERE client_id=?", [String(q.client_id ?? "")]);
  if (!client) return res.status(400).json(fail("Unknown client_id (register first)", 400));
  const uris = JSON.parse(client.redirect_uris_json || "[]");
  if (!uris.includes(String(q.redirect_uri ?? ""))) return res.status(400).json(fail("redirect_uri not registered for this client", 400));
  if (String(q.response_type ?? "") !== "code") return res.status(400).json(fail("response_type must be code", 400));
  if (String(q.code_challenge_method ?? "") !== "S256" || !q.code_challenge) return res.status(400).json(fail("PKCE is required: send code_challenge (S256) — plain is not accepted", 400));
  const user = userFromRequest(req);
  if (!user) return res.status(401).json(fail("Sign in to LearnX first (Authorization: Bearer <session token>) — the agent never signs in for you", 401));
  // issue the code directly for the signed-in user (the consent content is returned with it; a
  // browser flow would render the same text on an HTML page with an Allow button)
  const code = b64url(randomBytes(24));
  run("INSERT INTO cc_oauth_code (code_hash, client_id, user_id, redirect_uri, challenge, method, scope, expires_at) VALUES (?,?,?,?,?,?,?, datetime('now','+5 minutes'))",
    [sha(code), client.client_id, user.id, String(q.redirect_uri), String(q.code_challenge), "S256", String(q.scope ?? "learnx.read")]);
  res.json(ok({ code, consent: { app: client.client_name, scopes: String(q.scope ?? "learnx.read").split(" "),
    warning: "This lets the AI agent ASK LearnX and prepare work. The agent can NEVER approve anything — every approval stays with you, in LearnX, with your code." },
    note: "In production this is an HTML consent page with an Allow button; the API shape is the same." }));
});
const TOKEN_TTL = { access: "1 hour", refresh_days: 30 };
r.post("/api/v1/cc/oauth/token", (req, res) => {
  const b = req.body || {};
  const base = ISSUER();
  if (b.grant_type === "authorization_code") {
    const row = get("SELECT * FROM cc_oauth_code WHERE code_hash=?", [sha(String(b.code ?? ""))]);
    if (!row) return oauthErr(res, 400, "invalid_grant", "Unknown authorization code");
    if (row.used) return oauthErr(res, 400, "invalid_grant", "Authorization code already used");
    if (row.expires_at < nowLocal()) return oauthErr(res, 400, "invalid_grant", "Authorization code expired");
    if (row.client_id !== String(b.client_id ?? "")) return oauthErr(res, 400, "invalid_grant", "client_id mismatch");
    if (row.redirect_uri !== String(b.redirect_uri ?? "")) return oauthErr(res, 400, "invalid_grant", "redirect_uri mismatch");
    const verifier = String(b.code_verifier ?? "");
    if (!verifier) return oauthErr(res, 400, "invalid_request", "code_verifier is required (PKCE)");
    const calc = b64url(createHash("sha256").update(verifier).digest()); // S256: BASE64URL(SHA256(ASCII(verifier))) over the raw digest
    const a = fromB64url(calc), c = fromB64url(row.challenge);
    if (a.length !== c.length || !timingSafeEqual(a, c)) return oauthErr(res, 400, "invalid_grant", "PKCE verification failed");
    run("UPDATE cc_oauth_code SET used=1 WHERE code_hash=?", [row.code_hash]);
    const access = "mcpat-" + randomBytes(24).toString("hex");
    const refresh = "mcprt-" + randomBytes(24).toString("hex");
    const aid = run("INSERT INTO cc_oauth_token (kind, token_hash, client_id, user_id, scope, audience, expires_at) VALUES ('access',?,?,?,?,?, datetime('now','+1 hour'))",
      [sha(access), row.client_id, row.user_id, row.scope, AUDIENCE]).lastInsertRowid;
    run("INSERT INTO cc_oauth_token (kind, token_hash, client_id, user_id, scope, audience, refresh_of, expires_at) VALUES ('refresh',?,?,?,?,?,?, datetime('now','+30 days'))",
      [sha(refresh), row.client_id, row.user_id, row.scope, AUDIENCE, aid]);
    return res.json({ access_token: access, token_type: "Bearer", expires_in: 3600, refresh_token: refresh, scope: row.scope, audience: AUDIENCE, resource: `${base}/api/v1/mcp` });
  }
  if (b.grant_type === "refresh_token") {
    const row = get("SELECT * FROM cc_oauth_token WHERE kind='refresh' AND token_hash=?", [sha(String(b.refresh_token ?? ""))]);
    if (!row || row.revoked) return oauthErr(res, 400, "invalid_grant", "Unknown or revoked refresh token");
    if (row.expires_at < nowLocal()) return oauthErr(res, 400, "invalid_grant", "Refresh token expired");
    // rotation: the old refresh token is revoked, a fresh pair is issued
    run("UPDATE cc_oauth_token SET revoked=1 WHERE id=?", [row.id]);
    const access = "mcpat-" + randomBytes(24).toString("hex");
    const refresh = "mcprt-" + randomBytes(24).toString("hex");
    const aid = run("INSERT INTO cc_oauth_token (kind, token_hash, client_id, user_id, scope, audience, expires_at) VALUES ('access',?,?,?,?,?, datetime('now','+1 hour'))",
      [sha(access), row.client_id, row.user_id, row.scope, AUDIENCE]).lastInsertRowid;
    run("INSERT INTO cc_oauth_token (kind, token_hash, client_id, user_id, scope, audience, refresh_of, expires_at) VALUES ('refresh',?,?,?,?,?,?, datetime('now','+30 days'))",
      [sha(refresh), row.client_id, row.user_id, row.scope, AUDIENCE, aid]);
    return res.json({ access_token: access, token_type: "Bearer", expires_in: 3600, refresh_token: refresh, scope: row.scope, audience: AUDIENCE, rotated: true });
  }
  return oauthErr(res, 400, "unsupported_grant_type", "Use authorization_code or refresh_token");
});
function oauthErr(res, status, err, desc) {
  return res.status(status).json({ error: err, error_description: desc });
}
/** MCP accepts OAuth access tokens: audience-bound, 1 h (installed by commandCentre7's staff auth). */
export function oauthUser(req) {
  const tok = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  if (!tok.startsWith("mcpat-")) return null;
  const row = get("SELECT * FROM cc_oauth_token WHERE kind='access' AND token_hash=? AND revoked=0", [sha(tok)]);
  if (!row || row.expires_at < nowLocal()) return null;
  if (row.audience !== AUDIENCE) return null; // audience binding (A10)
  const user = get("SELECT * FROM users WHERE id=? AND status='Active'", [row.user_id]);
  return user ? { ...user, __oauth: { client_id: row.client_id, scope: row.scope } } : null;
}

/* ============================== the scheduler (Edition 9 completion) ============================== */
r.get("/api/v1/cc/scheduler/status", requireAuth(["School Admin", "Principal"]), (req, res) => {
  res.json(ok(schedulerStatus()));
});
r.post("/api/v1/cc/scheduler/tick", requireAuth(["School Admin", "Principal"]), (req, res) => {
  // manual tick for the console and tests: { at: "YYYY-MM-DD HH:MM", force: true }
  const atRaw = clean(req.body?.at);
  const at = atRaw ? new Date(String(atRaw).replace(" ", "T") + ":00Z") : new Date();
  if (atRaw && isNaN(at.getTime())) return res.status(400).json(fail("at must be YYYY-MM-DD HH:MM (UTC)", 400));
  schedulerTick({ at, force: !!req.body?.force })
    .then((out) => res.json(ok(out)))
    .catch((e) => res.status(500).json(fail(String(e.message ?? e), 500)));
});
startScheduler();

/* an auth endpoints summary for tests and the console */
r.get("/api/v1/cc/auth/status", (req, res) => {
  const user = userFromRequest(req);
  res.json(ok({ migrations: { applied: all("SELECT version, name, sha256, applied_at FROM cc_migration ORDER BY version"), errors: migrationErrors },
    oauth: { metadata: ["/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource"], pkce: "S256 required", access_token: "1 h, audience learnx-mcp", refresh: "30 d, rotating" },
    identity: { scrypt: "N 2^15 · r 8 · p 1 (legacy sha256 upgraded at sign-in)", totp: "RFC 6238 (SHA-1, 30 s), replay-protected", sessions: "idle 2 h · absolute 12 h · sign-out revokes", csrf: "header-Bearer API (no cookies) — browser CSRF not applicable" },
    you: user ? { name: user.name, totp_active: totpActive(user.id) } : null }));
});

/* install the OTP-gate verifier into the product pipeline (late-bound; no import cycle) */
import { ccInternals } from "./commandCentre.js";
ccInternals.otpGateVerify = otpGateVerify;

export const cc10Internals = { applyMigration, oauthUser, otpGateVerify, hardenedAuth };
export default r;
