// Alert Delivery gateway — runtime configuration, REAL provider tests, delivery log.
// Mounted at /api/alert-gateway. Settings → School Settings → Alert Delivery uses this.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit } from "../lib/db.js";
import {
  gatewayConfig, saveGatewayConfig, sendOne, retryDelivery, PROVIDER_CATALOG, channelToggleOn,
} from "../lib/alertDispatch.js";
import { clerkKeys } from "../lib/clerkVerify.js";

const r = Router();
const ADMIN_ROLES = ["School Admin", "Principal"];
const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");

function publicGateway(channel) {
  const gw = gatewayConfig(channel);
  const cat = PROVIDER_CATALOG[channel].find((p) => p.id === gw.provider) || PROVIDER_CATALOG[channel][0];
  let masked = {};
  try { const row = get(`SELECT secrets_masked_json FROM alert_gateway_config WHERE school_id=1 AND channel=?`, [channel]); masked = row ? JSON.parse(row.secrets_masked_json) : {}; } catch { masked = {}; }
  const config = { ...gw.config };
  for (const f of cat.fields) if (f.secret && !Object.prototype.hasOwnProperty.call(config, f.key)) config[f.key] = "";
  return {
    channel, provider: gw.provider, provider_label: cat.label, enabled: gw.enabled,
    from_label: gw.from_label, status: gw.status, last_test_at: gw.last_test_at, last_test_result: gw.last_test_result,
    has_secrets: Object.keys(masked).length > 0, secrets_masked: masked,
    config, fields: cat.fields, catalog: PROVIDER_CATALOG[channel],
    channel_toggle: channelToggleOn(channel),
  };
}

/* ---------- config ---------- */
r.get("/", requireAuth(), (req, res) => {
  const stats = {
    sent: get(`SELECT COUNT(*) c FROM alert_deliveries WHERE status='sent'`).c,
    failed: get(`SELECT COUNT(*) c FROM alert_deliveries WHERE status='failed'`).c,
    pending: get(`SELECT COUNT(*) c FROM alert_deliveries WHERE status='pending_gateway'`).c,
  };
  const deliveries = all(`SELECT d.*, CASE WHEN d.message_table='attendance_parent_messages' THEN
      (SELECT student_name FROM attendance_parent_messages m WHERE m.id=d.message_id) ELSE NULL END AS context
    FROM alert_deliveries d ORDER BY d.id DESC LIMIT 60`);
  // Clerk authentication status for secure parent links (keys live in .env — never returned)
  const ck = clerkKeys();
  const clerk = {
    configured: ck.configured,
    publishable_preview: ck.configured ? ck.publishable.slice(0, 11) + "…" : "",
    instance: ck.configured ? (ck.publishable.match(/_(test|live)_/)?.[1] || "unknown") + " instance" : "",
    setup_url: "https://clerk.com/",
    note: ck.configured
      ? "Parent alert links are protected by Clerk sign-in (phone code / magic link); the API verifies each session and matches it to the guardian on record."
      : "Add NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY to .env (from clerk.com → API keys), then restart the services. Until then, alert links are protected by their unique 48-character secure code only.",
  };
  res.json(ok({
    sms: publicGateway("sms"), email: publicGateway("email"), stats, deliveries, clerk,
    note: "Gateways deliver parent absence alerts and staff submission notices over SMS / email. Secrets are AES-256-GCM encrypted at rest and write-only. Delivery channels (SMS/Email on/off) are governed in Settings → Notifications.",
  }));
});

r.put("/:channel", requireAuth(ADMIN_ROLES), (req, res) => {
  const channel = req.params.channel;
  if (channel !== "sms" && channel !== "email") return res.status(404).json(fail("Unknown channel", 404));
  try {
    const saved = saveGatewayConfig(channel, req.body || {}, req.user?.name);
    audit(req.user, "UPDATE", "alert_gateway", channel, { provider: saved.provider, enabled: saved.enabled });
    res.json(ok({ ...saved, message: `${channel.toUpperCase()} gateway saved (${saved.provider}). Run "Send test" to verify the connection for real.` }));
  } catch (e) {
    return res.status(400).json(fail(e.message || "Could not save gateway", 400));
  }
});

/* ---------- REAL provider test — performs an actual send through the gateway ---------- */
r.post("/:channel/test", requireAuth(ADMIN_ROLES), async (req, res) => {
  const channel = req.params.channel;
  if (channel !== "sms" && channel !== "email") return res.status(404).json(fail("Unknown channel", 404));
  const gw = gatewayConfig(channel);
  if (!gw.enabled || gw.provider === "none") return res.status(400).json(fail("Enable the gateway and save before testing.", 400));
  const to = String(req.body?.to || "").trim();
  if (!to) return res.status(400).json(fail("A test recipient is required (phone for SMS, email address for email).", 400));
  const school = get(`SELECT school_name FROM school_settings WHERE school_id=1`) || { school_name: "Silver Oak High School" };
  const subject = `LearnX test — ${channel === "sms" ? "SMS" : "Email"} gateway check`;
  const body = channel === "sms"
    ? `TEST SMS from ${school.school_name} (LearnX ERP). If you received this, the SMS gateway is live. ${nowStr()}`
    : `TEST EMAIL from ${school.school_name} (LearnX ERP).\n\nIf you received this message, the email gateway is correctly configured and authenticated.\nSent at ${nowStr()} by ${req.user?.name}.\n\nNo action needed.`;
  const t0 = Date.now();
  let result, status, ref = null;
  try {
    const out = await sendOne(channel, gw, { to, subject, body, name: req.user?.name, kind: "gateway_test" });
    status = "connected"; ref = out.ref;
    result = `Sent — real ${channel} delivered to ${to} via ${gw.provider} in ${Date.now() - t0} ms (ref ${ref}).`;
  } catch (e) {
    status = "failed";
    result = `Failed — ${e.message}`;
  }
  run(`UPDATE alert_gateway_config SET status=?, last_test_at=?, last_test_result=? WHERE school_id=1 AND channel=?`,
    [status, nowStr(), result, channel]);
  run(`INSERT INTO alert_deliveries (message_table, message_id, kind, channel, target, recipient_name, subject, preview, status, provider, provider_ref, error, attempts, created_at, sent_at)
    VALUES(NULL, NULL, 'gateway_test', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [channel, to, req.user?.name, subject, body.replace(/\s+/g, " ").slice(0, 140), status === "connected" ? "sent" : "failed",
      gw.provider, ref, status === "connected" ? null : result, nowStr(), status === "connected" ? nowStr() : null]);
  res.json(ok({ status, result, target: to, provider: gw.provider }));
});

/* ---------- delivery log + retry ---------- */
r.post("/retry/:id", requireAuth(ADMIN_ROLES), async (req, res) => {
  const out = await retryDelivery(Number(req.params.id));
  if (!out.ok) return res.status(400).json(fail(out.error, 400));
  audit(req.user, "RETRY", "alert_delivery", Number(req.params.id), { status: out.status });
  res.json(ok({ status: out.status, provider_ref: out.provider_ref, message: `Delivery retried — ${out.status} (ref ${out.provider_ref}).` }));
});

/* ---------- local pipeline sink (development verification) ----------
   Point the "webhook" provider at this endpoint to verify the ENTIRE dispatch
   pipeline for real (HTTP POST out → parse → provider ref recorded) without
   an external account. Clearly labelled in the UI as a local test aid. */
r.post("/sink", (req, res) => {
  const ref = `SINK-${Date.now().toString(36).toUpperCase()}`;
  console.log(`[alert-gateway:_sink] received:`, JSON.stringify(req.body || {}).slice(0, 400));
  res.json({ ok: true, ref, received_at: new Date().toISOString(), note: "Local LearnX pipeline sink — message received end-to-end." });
});

export default r;
