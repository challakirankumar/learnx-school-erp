// LearnX identity hardening (Edition 9 §S3, Prompt M30).
// scrypt passwords · TOTP authenticator codes (RFC 6238) for sign-in AND OTP approval gates ·
// session expiry (idle + absolute) · replay-protected one-time codes.
// The platform's identity stays in the users/auth_tokens tables; these helpers add the guarantees.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual, createCipheriv, createDecipheriv } from "crypto";
import { get, run, all } from "./db.js";

/* ── scrypt passwords (N 2^15 · r 8 · p 1), salted; legacy sha256 hashes verify and upgrade on sign-in ── */
const SCRYPT = { N: 1 << 15, r: 8, p: 1, keyLen: 32 };
export function scryptHash(password) {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(String(password), salt, SCRYPT.keyLen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 96 * 1024 * 1024 }).toString("hex");
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${key}`;
}
export function scryptVerify(password, stored) {
  try {
    const [scheme, N, r, p, salt, key] = String(stored).split("$");
    if (scheme !== "scrypt") return false;
    const calc = scryptSync(String(password), salt, SCRYPT.keyLen, { N: Number(N), r: Number(r), p: Number(p), maxmem: 96 * 1024 * 1024 });
    const want = Buffer.from(key, "hex");
    return calc.length === want.length && timingSafeEqual(calc, want); // constant time
  } catch { return false; }
}
const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
/** Verify a password against either hash scheme; returns { ok, upgrade } — upgrade = the scrypt hash to store. */
export function verifyPassword(password, stored) {
  if (String(stored).startsWith("scrypt$")) return { ok: scryptVerify(password, stored), upgrade: null };
  const ok = sha256(password) === stored; // legacy demo hashes
  return { ok, upgrade: ok ? scryptHash(password) : null }; // upgrade on first successful sign-in
}

/* ── the server key (settings or LEARNX_SECRET_KEY) for encrypting TOTP secrets at rest ── */
function serverKey() {
  const env = process.env.LEARNX_SECRET_KEY;
  const material = env && env.length >= 32 ? env : get("SELECT value v FROM settings WHERE key='cc.secret_key'")?.v;
  if (material && material.length >= 32) return Buffer.from(sha256(material), "hex"); // AES-256 key from any 32+ char secret
  // first boot: create and persist a random key (go-live checklist item 2: move it to a secrets manager)
  const fresh = randomBytes(32).toString("hex");
  run("INSERT OR REPLACE INTO settings (key, value) VALUES ('cc.secret_key', ?)", [fresh]);
  return Buffer.from(sha256(fresh), "hex");
}
function aesEncrypt(plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", serverKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return `${iv.toString("hex")}.${cipher.getAuthTag().toString("hex")}.${enc.toString("hex")}`;
}
function aesDecrypt(blob) {
  const [iv, tag, data] = String(blob).split(".");
  const decipher = createDecipheriv("aes-256-gcm", serverKey(), Buffer.from(iv, "hex"));
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(data, "hex")), decipher.final()]).toString("utf8");
}

/* ── TOTP (RFC 6238): SHA-1, 30 s, 6 digits, ±1 step window, replay-protected ── */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(buf) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s) {
  let bits = 0, value = 0; const out = [];
  for (const c of String(s).toUpperCase().replace(/=+$/, "").replace(/\s/g, "")) {
    const idx = B32.indexOf(c); if (idx < 0) continue;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
/** RFC 6238 test vector check (A02): the reference code for secret 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' at time 59 is 94287082. */
export function totpAt(secretBase32, unixTime, step = 30, digits = 6) {
  const counter = Math.floor(unixTime / step);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0); buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = createHmac("sha1", base32Decode(secretBase32)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24 | hmac[offset + 1] << 16 | hmac[offset + 2] << 8 | hmac[offset + 3]) % 10 ** digits;
  return String(code).padStart(digits, "0");
}
export const totpNow = (secret) => totpAt(secret, Math.floor(Date.now() / 1000));

/* ── enrollment + replay protection (a used code cannot be replayed; 5 wrong attempts lock the attempt) ── */
try {
  run(`CREATE TABLE IF NOT EXISTS cc_totp (user_id INTEGER PRIMARY KEY, secret_enc TEXT, enrolled_at TEXT DEFAULT (datetime('now')), active INTEGER DEFAULT 0, last_step INTEGER DEFAULT 0, wrong INTEGER DEFAULT 0)`);
} catch { }
export function totpEnroll(userId) {
  const secret = base32Encode(randomBytes(20));
  run("INSERT OR REPLACE INTO cc_totp (user_id, secret_enc, active, last_step, wrong) VALUES (?,?,0,0,0)", [userId, aesEncrypt(secret)]);
  const user = get("SELECT name, email FROM users WHERE id=?", [userId]);
  const issuer = encodeURIComponent(get("SELECT value v FROM settings WHERE key='school.name'")?.v ?? "LearnX");
  return { secret, otpauth_url: `otpauth://totp/${issuer}:${encodeURIComponent(user?.email ?? String(userId))}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30` };
}
export function totpActive(userId) { return !!get("SELECT 1 FROM cc_totp WHERE user_id=? AND active=1", [userId]); }
/** Verify a 6-digit code against the user's enrolled secret. ±1 step window; a step already used is refused (replay). */
export function totpVerify(userId, code) {
  const row = get("SELECT * FROM cc_totp WHERE user_id=? AND active=1", [userId]);
  if (!row) return { ok: false, reason: "not enrolled" };
  if (row.wrong >= 5) return { ok: false, reason: "too many wrong codes — start the sign-in again" };
  const secret = aesDecrypt(row.secret_enc);
  const nowStep = Math.floor(Date.now() / 30000);
  for (const step of [nowStep, nowStep - 1, nowStep + 1]) {
    if (step <= row.last_step) continue; // replay: this step (or an earlier one) was already used
    if (totpAt(secret, step * 30) === String(code).trim()) {
      run("UPDATE cc_totp SET last_step=?, wrong=0 WHERE user_id=?", [step, userId]);
      return { ok: true };
    }
  }
  run("UPDATE cc_totp SET wrong=wrong+1 WHERE user_id=?", [userId]);
  return { ok: false, reason: "wrong code" };
}
export function totpActivate(userId, code) {
  const row = get("SELECT * FROM cc_totp WHERE user_id=? AND active=0", [userId]);
  if (!row) return { ok: false, reason: "already active" };
  const secret = aesDecrypt(row.secret_enc);
  const nowStep = Math.floor(Date.now() / 30000);
  const ok = [nowStep, nowStep - 1, nowStep + 1].some((s) => totpAt(secret, s * 30) === String(code).trim());
  if (!ok) return { ok: false, reason: "wrong code — check the authenticator app and try again" };
  run("UPDATE cc_totp SET active=1, last_step=?, wrong=0 WHERE user_id=?", [nowStep, userId]);
  return { ok: true };
}

/* ── session hardening: idle (2 h) + absolute (12 h) expiry on the platform's Bearer tokens ──
 * The API is header-Bearer based (no cookies), so browser CSRF does not apply; changes still
 * require the session token, and the MCP OAuth tokens are audience-bound (see commandCentre10). */
try {
  run(`CREATE TABLE IF NOT EXISTS cc_signin_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, email TEXT, ok INTEGER, reason TEXT, at TEXT DEFAULT (datetime('now')))`);
} catch { }
export function noteSignin(userId, email, ok, reason) { try { run("INSERT INTO cc_signin_log (user_id, email, ok, reason) VALUES (?,?,?,?)", [userId ?? 0, email ?? "", ok ? 1 : 0, reason ?? null]); } catch { } }
export function sessionValid(row) {
  if (!row) return false;
  if (row.expires_at && new Date(String(row.expires_at).replace(" ", "T") + "Z").getTime() <= Date.now()) return false; // revoked/expired (sign-out sets this) — timestamps, not string compare ('Z' > '.')
  const created = new Date(String(row.created_at).replace(" ", "T") + "Z").getTime();
  const now = Date.now();
  if (now - created > 12 * 3600 * 1000) return false; // absolute expiry
  const seen = new Date(String(row.last_used_at ?? row.created_at).replace(" ", "T") + "Z").getTime();
  return now - seen <= 2 * 3600 * 1000; // idle expiry
}
export function touchSession(token) { try { run("UPDATE auth_tokens SET last_used_at=datetime('now') WHERE token=?", [token]); } catch { } }
/** Sign-in with lockout: 5 wrong passwords lock the account for 15 minutes (A06). */
export function loginGuard(email) {
  const rows = all("SELECT ok, at FROM cc_signin_log WHERE email=? AND ok=0 ORDER BY id DESC LIMIT 5", [String(email).toLowerCase()]);
  if (rows.length === 5) {
    const last = new Date(String(rows[0].at).replace(" ", "T") + "Z").getTime();
    if (Date.now() - last < 15 * 60 * 1000) return { locked: true, until: new Date(last + 15 * 60 * 1000).toISOString() };
  }
  return { locked: false };
}
