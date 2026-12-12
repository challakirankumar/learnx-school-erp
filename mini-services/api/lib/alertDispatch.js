// Alert dispatch — REAL outbound delivery of LearnX alerts (SMS + Email).
// Providers are configurable at runtime (Settings → School Settings → Alert Delivery);
// secrets are encrypted at rest (AES-256-GCM, key kept in db/.alert_gateway.key) and
// never returned by the API. Every attempt is recorded in alert_deliveries with the
// honest outcome: sent / failed / pending_gateway.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { all, get, run } from "./db.js";
import { dataDir } from "./runtime.js";

/* ---------------- encryption at rest ---------------- */
const KEY_FILE = process.env.LEARNX_ALERT_KEY_FILE
  || (dataDir() ? path.join(dataDir(), ".alert_gateway.key") : path.resolve(process.cwd(), "db/.alert_gateway.key"));
function keyBuf() {
  try {
    if (fs.existsSync(KEY_FILE)) return Buffer.from(fs.readFileSync(KEY_FILE, "utf8").trim(), "hex");
    const k = crypto.randomBytes(32);
    fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
    fs.writeFileSync(KEY_FILE, k.toString("hex"), { mode: 0o600 });
    return k;
  } catch {
    return crypto.createHash("sha256").update("learnx-local-fallback-key").digest();
  }
}
export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", keyBuf(), iv);
  const enc = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return `${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${enc.toString("base64")}`;
}
export function decryptSecret(stored) {
  try {
    const [iv, tag, data] = String(stored).split(":");
    const d = crypto.createDecipheriv("aes-256-gcm", keyBuf(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  } catch {
    return "";
  }
}
const mask = (v) => (!v ? "" : String(v).length <= 6 ? "••••••" : String(v).slice(0, 4) + "••••" + String(v).slice(-4));

/* ---------------- tables (idempotent) ---------------- */
export function ensureAlertTables() {
  run(`CREATE TABLE IF NOT EXISTS alert_gateway_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_id INTEGER DEFAULT 1,
    channel TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'none',
    enabled INTEGER DEFAULT 0,
    from_label TEXT DEFAULT '',
    config_json TEXT DEFAULT '{}',
    secrets_enc TEXT DEFAULT '{}',
    secrets_masked_json TEXT DEFAULT '{}',
    status TEXT DEFAULT 'not_configured',
    last_test_at TEXT, last_test_result TEXT,
    updated_by TEXT, updated_at TEXT,
    UNIQUE(school_id, channel)
  )`);
  run(`CREATE TABLE IF NOT EXISTS alert_deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_table TEXT, message_id INTEGER,
    kind TEXT, channel TEXT, target TEXT, recipient_name TEXT,
    subject TEXT, preview TEXT,
    status TEXT, provider TEXT, provider_ref TEXT, error TEXT,
    attempts INTEGER DEFAULT 1, created_at TEXT, sent_at TEXT
  )`);
}
ensureAlertTables();

/* ---------------- config access ---------------- */
export function gatewayConfig(channel) {
  const row = get(`SELECT * FROM alert_gateway_config WHERE school_id=1 AND channel=?`, [channel]);
  let cfg = {}, secrets = {};
  try { cfg = row ? JSON.parse(row.config_json) : {}; } catch { cfg = {}; }
  if (row?.secrets_enc) { try { secrets = JSON.parse(row.secrets_enc); } catch { secrets = {}; } }
  const out = {};
  for (const [k, v] of Object.entries(secrets)) out[k] = decryptSecret(v);
  return {
    channel, provider: row?.provider || "none", enabled: !!(row && row.enabled),
    from_label: row?.from_label || "", config: cfg, secrets: out,
    status: row?.status || "not_configured", last_test_at: row?.last_test_at || null,
    last_test_result: row?.last_test_result || null,
  };
}
export function channelToggleOn(channel) {
  // Settings → Notifications decides WHAT is sent; gateways decide HOW.
  try {
    const row = get(`SELECT enabled FROM notification_settings WHERE school_id=1 AND kind='channel' AND key=?`, [channel]);
    return row ? !!row.enabled : true; // default on when untouched
  } catch { return true; }
}

/* ---------------- provider transports ---------------- */
const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const FETCH_TIMEOUT = 15000;

async function sendViaMsg91(gw, to, body) {
  const res = await fetch("https://api.msg91.com/api/v2/sendsms", {
    method: "POST", signal: AbortSignal.timeout(FETCH_TIMEOUT),
    headers: { "authkey": gw.secrets.auth_key || "", "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: gw.from_label || gw.config.sender_id || "SOHSCH", route: gw.config.route || "4",
      sms: [{ message: body, to: [String(to).replace(/[^\d+]/g, "")] }] }),
  });
  const txt = await res.text();
  let ref = null; try { const j = JSON.parse(txt); ref = j.message || j.request_id || ("HTTP " + res.status); } catch { ref = "HTTP " + res.status; }
  if (!res.ok) throw new Error(`MSG91 rejected the send (HTTP ${res.status}): ${txt.slice(0, 200)}`);
  return { ref };
}

async function sendViaTwilio(gw, to, body) {
  const sid = gw.secrets.account_sid || gw.config.account_sid || "";
  const token = gw.secrets.auth_token || "";
  const from = gw.from_label || gw.config.from_number || "";
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST", signal: AbortSignal.timeout(FETCH_TIMEOUT),
    headers: { authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"),
      "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: String(to), From: from, Body: body }),
  });
  const txt = await res.text();
  let ref = null; try { const j = JSON.parse(txt); ref = j.sid || ("HTTP " + res.status); } catch { ref = "HTTP " + res.status; }
  if (!res.ok) throw new Error(`Twilio rejected the send (HTTP ${res.status}): ${txt.slice(0, 200)}`);
  return { ref };
}

async function sendViaTextlocal(gw, to, body) {
  const res = await fetch("https://api.textlocal.in/send/", {
    method: "POST", signal: AbortSignal.timeout(FETCH_TIMEOUT),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ apikey: gw.secrets.api_key || "", numbers: String(to).replace(/[^\d]/g, ""),
      message: body, sender: gw.from_label || "SOHSCH" }),
  });
  const txt = await res.text();
  let ref = null; try { const j = JSON.parse(txt); ref = (j.messages || [{}])[0]?.id || ("HTTP " + res.status); } catch { ref = "HTTP " + res.status; }
  if (!res.ok) throw new Error(`Textlocal rejected the send (HTTP ${res.status}): ${txt.slice(0, 200)}`);
  return { ref };
}

async function sendViaWebhook(gw, payload) {
  const url = gw.config.url || "";
  if (!/^https?:\/\//i.test(url)) throw new Error("Webhook URL must start with http:// or https://");
  const headers = { "content-type": "application/json", "x-learnx-alert": payload.kind || "alert" };
  if (gw.secrets.token) headers.authorization = `Bearer ${gw.secrets.token}`;
  const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(FETCH_TIMEOUT), headers, body: JSON.stringify(payload) });
  const txt = await res.text();
  if (!res.ok) throw new Error(`Webhook endpoint replied HTTP ${res.status}: ${txt.slice(0, 200)}`);
  let ref = "HTTP " + res.status; try { const j = JSON.parse(txt); ref = j.ref || j.id || ref; } catch { }
  return { ref };
}

async function sendViaSmtp(gw, to, subject, text) {
  const nodemailer = await import("nodemailer");
  const port = Number(gw.config.port || 587);
  const transport = nodemailer.createTransport({
    host: gw.config.host || "", port,
    secure: port === 465 || !!gw.config.secure,
    auth: (gw.secrets.username || gw.config.username) ? { user: gw.secrets.username || gw.config.username, pass: gw.secrets.password || "" } : undefined,
    connectionTimeout: FETCH_TIMEOUT,
  });
  const info = await transport.sendMail({ from: gw.from_label || gw.secrets.username || gw.config.username || "learnx@localhost", to, subject, text });
  return { ref: info.messageId || info.response || "smtp-accepted" };
}

async function sendViaResend(gw, to, subject, text) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(FETCH_TIMEOUT),
    headers: { authorization: `Bearer ${gw.secrets.api_key || ""}`, "content-type": "application/json" },
    body: JSON.stringify({ from: gw.from_label || "LearnX <onboarding@resend.dev>", to: [to], subject, text }),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`Resend rejected the send (HTTP ${res.status}): ${txt.slice(0, 200)}`);
  let ref = "HTTP " + res.status; try { const j = JSON.parse(txt); ref = j.id || ref; } catch { }
  return { ref };
}

/* ---------------- single-channel send ---------------- */
export async function sendOne(channel, gw, { to, subject, body, name, kind }) {
  if (!gw.enabled || gw.provider === "none") throw new Error("Gateway not enabled");
  if (channel === "sms") {
    if (gw.provider === "msg91") return sendViaMsg91(gw, to, body);
    if (gw.provider === "twilio") return sendViaTwilio(gw, to, body);
    if (gw.provider === "textlocal") return sendViaTextlocal(gw, to, body);
    if (gw.provider === "webhook") return sendViaWebhook(gw, { kind, channel, to, name, subject, message: body });
    throw new Error(`Unknown SMS provider "${gw.provider}"`);
  }
  if (channel === "email") {
    if (gw.provider === "smtp") return sendViaSmtp(gw, to, subject, body);
    if (gw.provider === "resend") return sendViaResend(gw, to, subject, body);
    if (gw.provider === "webhook") return sendViaWebhook(gw, { kind, channel, to, name, subject, message: body });
    throw new Error(`Unknown email provider "${gw.provider}"`);
  }
  throw new Error(`Unknown channel "${channel}"`);
}

/* ---------------- dispatch (fire-and-forget safe) ---------------- */
function recordDelivery(row) {
  try {
    const info = run(`INSERT INTO alert_deliveries (message_table, message_id, kind, channel, target, recipient_name, subject, preview, status, provider, provider_ref, error, attempts, created_at, sent_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
      [row.message_table || null, row.message_id || null, row.kind || "alert", row.channel, row.target || "—", row.recipient_name || null,
        row.subject || null, row.preview || null, row.status, row.provider || null, row.provider_ref || null, row.error || null,
        row.created_at || nowStr(), row.status === "sent" ? nowStr() : null]);
    return Number(info.lastInsertRowid);
  } catch (e) { console.error("[alertDispatch] recordDelivery failed:", e.message); return null; }
}

export async function dispatchAlert({ kind, messageTable, messageId, name, phone, email, subject, body, commLogId }) {
  const summary = { sms: "skipped", email: "skipped", rows: [] };
  const preview = String(body || "").replace(/\s+/g, " ").slice(0, 140);
  const syncCommLog = (channel, status, detail) => {
    // keeps the Communication module's delivery log honest (was 'Queued' at insert time)
    if (!commLogId || channel !== "sms") return;
    try {
      const map = { sent: ["Delivered", null], pending_gateway: ["Pending gateway", "Waiting for SMS gateway configuration"], failed: ["Failed", detail || "Send failed"] };
      const [st, err] = map[status] || [status, null];
      run(`UPDATE comm_delivery_logs SET status=? WHERE id=?`, [st, commLogId]);
    } catch { }
  };
  for (const channel of ["sms", "email"]) {
    const target = channel === "sms" ? phone : email;
    if (!target) { summary[channel] = "no_target"; continue; }
    if (!channelToggleOn(channel)) { summary[channel] = "channel_off"; syncCommLog(channel, "pending_gateway", "SMS channel disabled in Settings → Notifications"); continue; }
    const gw = gatewayConfig(channel);
    if (!gw.enabled || gw.provider === "none") {
      summary[channel] = "pending_gateway";
      syncCommLog(channel, "pending_gateway");
      summary.rows.push(recordDelivery({ message_table: messageTable, message_id: messageId, kind, channel, target, recipient_name: name,
        subject, preview, status: "pending_gateway", provider: "none", error: "Gateway not configured — release via Settings → Alert Delivery (or Retry) once live." }));
      continue;
    }
    try {
      const { ref } = await sendOne(channel, gw, { to: target, subject, body, name, kind });
      summary[channel] = "sent";
      syncCommLog(channel, "sent");
      summary.rows.push(recordDelivery({ message_table: messageTable, message_id: messageId, kind, channel, target, recipient_name: name,
        subject, preview, status: "sent", provider: gw.provider, provider_ref: ref }));
    } catch (e) {
      summary[channel] = "failed";
      syncCommLog(channel, "failed", e.message);
      summary.rows.push(recordDelivery({ message_table: messageTable, message_id: messageId, kind, channel, target, recipient_name: name,
        subject, preview, status: "failed", provider: gw.provider, error: e.message }));
    }
  }
  return summary;
}

/** Retry a recorded delivery (admin action) — re-runs the send with the CURRENT gateway config. */
export async function retryDelivery(id) {
  const row = get(`SELECT * FROM alert_deliveries WHERE id=?`, [id]);
  if (!row) return { ok: false, error: "Delivery not found" };
  if (row.status === "sent") return { ok: false, error: "Already sent" };
  // Rebuild the full body from the source message when available.
  let body = null, subject = row.subject;
  if (row.message_table === "attendance_parent_messages") {
    const m = get(`SELECT title, message FROM attendance_parent_messages WHERE id=?`, [row.message_id]);
    if (m) { body = m.message; subject = subject || m.title; }
  }
  if (!body) body = `${row.subject || "LearnX alert"}\n\n${row.preview || ""}`;
  const gw = gatewayConfig(row.channel);
  if (!gw.enabled || gw.provider === "none") return { ok: false, error: "Gateway is not configured/enabled for this channel yet." };
  try {
    const { ref } = await sendOne(row.channel, gw, { to: row.target, subject: subject || "LearnX alert", body, name: row.recipient_name, kind: row.kind });
    run(`UPDATE alert_deliveries SET status='sent', provider=?, provider_ref=?, error=NULL, attempts=attempts+1, sent_at=? WHERE id=?`,
      [gw.provider, ref, nowStr(), id]);
    return { ok: true, status: "sent", provider_ref: ref };
  } catch (e) {
    run(`UPDATE alert_deliveries SET status='failed', provider=?, error=?, attempts=attempts+1 WHERE id=?`, [gw.provider, e.message, id]);
    return { ok: false, error: e.message };
  }
}

/* ---------------- config save (used by the route) ---------------- */
export function saveGatewayConfig(channel, patch, actor) {
  const PROVIDER_FIELDS = {
    sms: {
      msg91: [{ key: "route", label: "Route", placeholder: "4 (transactional)" }],
      twilio: [{ key: "account_sid", label: "Account SID" }],
      textlocal: [],
      webhook: [],
    },
    email: { smtp: [{ key: "host", label: "Host" }, { key: "port", label: "Port", type: "number" }], resend: [], webhook: [] },
  };
  const before = get(`SELECT * FROM alert_gateway_config WHERE school_id=1 AND channel=?`, [channel]);
  let cfg = {}, secretsEnc = {}, masked = {};
  try { cfg = before ? JSON.parse(before.config_json) : {}; } catch { cfg = {}; }
  try { secretsEnc = before ? JSON.parse(before.secrets_enc) : {}; } catch { secretsEnc = {}; }
  try { masked = before ? JSON.parse(before.secrets_masked_json) : {}; } catch { masked = {}; }

  const provider = patch.provider && PROVIDER_FIELDS[channel]?.[patch.provider] ? patch.provider : before?.provider || (channel === "sms" ? "msg91" : "smtp");
  if (patch.provider && !PROVIDER_FIELDS[channel]?.[patch.provider]) throw new Error(`Unknown provider "${patch.provider}" for ${channel}`);
  // provider switch wipes stale config (clean slate per provider)
  if (before && before.provider !== provider) { cfg = {}; secretsEnc = {}; masked = {}; }

  for (const [k, v] of Object.entries(patch.config || {})) {
    if (typeof v === "string" || typeof v === "number") cfg[k] = typeof v === "number" ? v : String(v).trim();
  }
  for (const [k, v] of Object.entries(patch.secrets || {})) {
    const val = String(v || "").trim();
    if (val && !/^•/.test(val)) { secretsEnc[k] = encryptSecret(val); masked[k] = mask(val); }
  }
  if (patch.clear_secrets) { for (const k of patch.clear_secrets) { delete secretsEnc[k]; delete masked[k]; } }

  const enabled = typeof patch.enabled === "boolean" ? (patch.enabled ? 1 : 0) : before?.enabled ? 1 : 0;
  const from_label = typeof patch.from_label === "string" ? patch.from_label.trim() : before?.from_label || "";
  const hasSecrets = Object.keys(secretsEnc).length > 0;
  const status = enabled ? (before?.status === "connected" ? "connected" : "configured") : "disabled";
  run(`INSERT INTO alert_gateway_config (school_id, channel, provider, enabled, from_label, config_json, secrets_enc, secrets_masked_json, status, updated_by, updated_at)
    VALUES (1,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(school_id, channel) DO UPDATE SET provider=excluded.provider, enabled=excluded.enabled, from_label=excluded.from_label,
      config_json=excluded.config_json, secrets_enc=excluded.secrets_enc, secrets_masked_json=excluded.secrets_masked_json,
      status=excluded.status, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [channel, provider, enabled, from_label, JSON.stringify(cfg), JSON.stringify(secretsEnc), JSON.stringify(masked), status, actor || null, nowStr()]);
  return { channel, provider, enabled, from_label, has_secrets: hasSecrets, status };
}

const SMS_MSG91_EXTRA = [{ key: "route", label: "Route (4 = transactional)", secret: false }];
export const PROVIDER_CATALOG = {
  sms: [
    { id: "msg91", label: "MSG91 (India)", fields: [
      { key: "sender_id", label: "Sender ID (6 chars)", secret: false },
      { key: "auth_key", label: "Auth Key", secret: true }, ...SMS_MSG91_EXTRA ] },
    { id: "twilio", label: "Twilio", fields: [
      { key: "account_sid", label: "Account SID", secret: false },
      { key: "auth_token", label: "Auth Token", secret: true },
      { key: "from_number", label: "From number (E.164)", secret: false } ] },
    { id: "textlocal", label: "Textlocal (India)", fields: [{ key: "api_key", label: "API Key", secret: true }] },
    { id: "webhook", label: "Custom webhook / local test sink", fields: [
      { key: "url", label: "Webhook URL", secret: false },
      { key: "token", label: "Bearer token (optional)", secret: true } ] },
  ],
  email: [
    { id: "smtp", label: "SMTP server (Gmail, Zoho, school mail…)", fields: [
      { key: "host", label: "SMTP Host", secret: false },
      { key: "port", label: "Port (587 or 465)", secret: false, type: "number" },
      { key: "username", label: "Username", secret: false },
      { key: "password", label: "Password / app password", secret: true } ] },
    { id: "resend", label: "Resend (API)", fields: [{ key: "api_key", label: "API Key", secret: true }] },
    { id: "webhook", label: "Custom webhook / local test sink", fields: [
      { key: "url", label: "Webhook URL", secret: false },
      { key: "token", label: "Bearer token (optional)", secret: true } ] },
  ],
};
