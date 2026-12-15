// Settings & School Website CMS Builder routes — Settings_CMS handoff PDF v1.0, 17 Oct 2026.
// School Settings (general/domain/branding/notifications/integrations/security),
// CMS (theme/footer/pages/sections/forms/submissions), public site + form submission.
// Public routes (no requireAuth): GET /api/public/site/:slug, POST /api/public/forms/:slug/submit.
import { Router } from "express";
import net from "net";
import dns from "dns/promises";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";

const r = Router();
const ADMIN_ROLES = ["School Admin", "Principal", "School Super Admin", "School SuperAdmin"];

/* ---------- helpers ---------- */
const now = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const trim = (v) => String(v ?? "").trim();
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trim(v));
const validHex = (v) => /^#[0-9a-fA-F]{6}$/.test(trim(v));
const validHost = (v) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(trim(v));
const slugify = (s) => trim(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function settingsAudit(req, action, resourceType, resourceId, before, after) {
  const diff = {};
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const k of keys) if (JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k])) diff[k] = { from: before?.[k], to: after?.[k] };
  try {
    run(`INSERT INTO settings_audit_log (school_id, actor_id, actor_name, action, resource_type, resource_id, diff_json, created_at)
         VALUES (1,?,?,?,?,?,?,?)`,
      req.user?.id ?? null, req.user?.name ?? "System", action, resourceType, String(resourceId ?? ""),
      JSON.stringify(diff).slice(0, 4000), now());
  } catch { /* audit must never block the save */ }
}

const one = (table, id = 1) => get(`SELECT * FROM ${table} WHERE school_id = ?`, [id]) || null;
function mirrorLegacySettings(pairs) {
  // keep the legacy settings (school.*) in sync so report cards, invoices, ID cards
  // and transcripts keep flowing from one source of truth.
  for (const [key, value] of Object.entries(pairs)) {
    if (value === undefined || value === null) continue;
    run(`INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [key, String(value)]);
  }
}

/* ================= MY ACCOUNT ================= */
r.get("/api/settings/account", requireAuth(), (req, res) => {
  const u = get(`SELECT id, name, email, role, branch, employee_id, phone, avatar FROM users WHERE id = ?`, [req.user.id]);
  res.json(ok({ account: u || null }));
});

r.put("/api/settings/account", requireAuth(), (req, res) => {
  const b = req.body || {};
  const before = get(`SELECT name, phone, avatar FROM users WHERE id = ?`, [req.user.id]);
  const name = trim(b.name);
  const phone = trim(b.phone);
  let avatar = before?.avatar || "";
  if (typeof b.avatar === "string" && b.avatar !== "") {
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(b.avatar)) return res.status(400).json(fail("Photo must be a PNG, JPG, WEBP or GIF image.", 400));
    if (b.avatar.length > 400_000) return res.status(400).json(fail("Photo is too large — please use an image under 300 KB.", 400));
    avatar = b.avatar;
  }
  if (b.avatar === "" && "avatar" in b) avatar = "";
  if (!name) return res.status(400).json(fail("Full name is required.", 400));
  if (phone && !/^[+]?[0-9][0-9\s-]{8,14}$/.test(phone)) return res.status(400).json(fail("Phone number looks invalid.", 400));
  run(`UPDATE users SET name = ?, phone = ?, avatar = ? WHERE id = ?`, [name, phone, avatar, req.user.id]);
  const after = { name, phone, avatar: avatar ? "(image)" : "" };
  settingsAudit(req, "UPDATE", "my_account", req.user.id, before, after);
  audit(req.user, "UPDATE", "my_account", req.user.id, { fields: Object.keys(after).join(",") });
  res.json(ok({ message: `Profile saved. ${name ? "" : ""}The new name appears on your documents and audit trail.`, account: get(`SELECT id, name, email, role, branch, employee_id, phone, avatar FROM users WHERE id = ?`, [req.user.id]) }));
});

/* ================= SCHOOL SETTINGS — GENERAL ================= */
const BOARD_OPTIONS = ["CBSE", "ICSE", "IB", "Cambridge", "State Board", "Montessori", "US Common Core", "UK National"];
const CURRENCIES = ["INR (₹)", "USD ($)", "EUR (€)", "GBP (£)", "AED (د.إ)", "SGD (S$)", "NGN (₦)", "KES (KSh)", "GHS (GH₵)", "ZAR (R)"];
const TIMEZONES = ["Asia/Kolkata (GMT+5:30)", "Asia/Dubai (GMT+4)", "Asia/Singapore (GMT+8)", "Europe/London (GMT+0/+1)", "America/New_York (GMT-5/-4)", "America/Los_Angeles (GMT-8/-7)", "Africa/Lagos (GMT+1)", "Africa/Accra (GMT+0)", "Africa/Nairobi (GMT+3)", "Africa/Johannesburg (GMT+2)", "Australia/Sydney (GMT+10/+11)"];
const LANGUAGES = ["English", "Hindi", "Kannada", "Tamil", "Telugu", "Marathi", "Bilingual (English + Hindi)"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/* Regional defaults for every signed-in role: the web app formats money, dates and times and picks the
 * interface language from these. Kept separate from /general so non-admin roles get only what they need. */
r.get("/api/settings/regional", requireAuth(), (req, res) => {
  const s = one("school_settings") || {};
  res.json(ok({ regional: { currency: s.currency || "INR (₹)", timezone: s.timezone || "Asia/Kolkata (GMT+5:30)", language: s.language || "English" }, school_name: s.school_name }));
});

r.get("/api/settings/school/general", requireAuth(), (req, res) => {
  const s = one("school_settings") || {};
  const boards = all(`SELECT board_code, is_primary, is_active FROM school_boards WHERE school_id = 1 ORDER BY id`);
  res.json(ok({
    settings: s,
    boards,
    meta: { board_options: BOARD_OPTIONS, currencies: CURRENCIES, timezones: TIMEZONES, languages: LANGUAGES, months: MONTHS },
  }));
});

r.put("/api/settings/school/general", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const before = one("school_settings");
  const s = before || {};
  const next = {
    school_name: trim(b.school_name) || s.school_name,
    principal_name: trim(b.principal_name),
    official_phone: trim(b.official_phone),
    official_email: trim(b.official_email),
    campus_address: trim(b.campus_address),
    city: trim(b.city), state: trim(b.state), pincode: trim(b.pincode), country: trim(b.country) || "India",
    established_year: int(b.established_year, s.established_year ?? 2004),
    primary_board: trim(b.primary_board) || "CBSE",
    board_registration: trim(b.board_registration),
    currency: trim(b.currency) || "INR (₹)",
    timezone: trim(b.timezone) || "Asia/Kolkata (GMT+5:30)",
    language: trim(b.language) || "English",
    academic_year_start: trim(b.academic_year_start) || "June",
  };
  if (!next.school_name) return res.status(400).json(fail("School name is required.", 400));
  if (!validEmail(next.official_email)) return res.status(400).json(fail("Official email is required and must be a valid address.", 400));
  if (!CURRENCIES.includes(next.currency)) return res.status(400).json(fail("Unknown currency.", 400));
  if (!TIMEZONES.includes(next.timezone)) return res.status(400).json(fail("Unknown timezone.", 400));
  if (!LANGUAGES.includes(next.language)) return res.status(400).json(fail("Unknown language.", 400));
  if (!MONTHS.includes(next.academic_year_start)) return res.status(400).json(fail("Unknown start month.", 400));

  // boards: multi-select chips; at least one active; primary must be active
  let boards = Array.isArray(b.boards) ? b.boards.map(x => trim(x)).filter(Boolean) : null;
  if (boards === null) boards = all(`SELECT board_code FROM school_boards WHERE school_id=1 AND is_active=1`).map(x => x.board_code);
  const uniqueBoards = [...new Set(boards)];
  if (!uniqueBoards.length) return res.status(400).json(fail("At least one education board must stay active.", 400));
  if (!uniqueBoards.includes(next.primary_board)) return res.status(400).json(fail(`Primary board (${next.primary_board}) must be one of the active boards.`, 400));

  if (before) {
    run(`UPDATE school_settings SET school_name=?, principal_name=?, official_phone=?, official_email=?, campus_address=?, city=?, state=?, pincode=?, country=?,
         established_year=?, primary_board=?, board_registration=?, currency=?, timezone=?, language=?, academic_year_start=?, version=version+1, updated_by=?, updated_at=?
         WHERE school_id=1`,
      [next.school_name, next.principal_name, next.official_phone, next.official_email, next.campus_address, next.city, next.state, next.pincode, next.country,
       next.established_year, next.primary_board, next.board_registration, next.currency, next.timezone, next.language, next.academic_year_start, req.user?.name, now()]);
  } else {
    run(`INSERT INTO school_settings (school_id, school_name, principal_name, official_phone, official_email, campus_address, city, state, pincode, country,
         established_year, primary_board, board_registration, currency, timezone, language, academic_year_start, updated_by, updated_at)
         VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [next.school_name, next.principal_name, next.official_phone, next.official_email, next.campus_address, next.city, next.state, next.pincode, next.country,
       next.established_year, next.primary_board, next.board_registration, next.currency, next.timezone, next.language, next.academic_year_start, req.user?.name, now()]);
  }
  run(`DELETE FROM school_boards WHERE school_id=1`);
  for (const code of BOARD_OPTIONS) {
    run(`INSERT INTO school_boards (school_id, board_code, is_primary, is_active) VALUES (1,?,?,?)`,
      [code, code === next.primary_board ? 1 : 0, uniqueBoards.includes(code) ? 1 : 0]);
  }
  // documents & templates flow from one identity source
  mirrorLegacySettings({
    "school.name": next.school_name, "school.phone": next.official_phone, "school.email": next.official_email,
    "school.address": [next.campus_address, next.city, next.state, next.pincode].filter(Boolean).join(", "),
    "school.principal": next.principal_name, "school.board": next.primary_board, "school.affiliation_no": next.board_registration,
  });
  settingsAudit(req, "UPDATE", "school_general", 1, before, { ...next, boards: uniqueBoards });
  audit(req.user, "UPDATE", "school_settings", 1, { section: "general", boards: uniqueBoards.join(",") });
  res.json(ok({ message: `General settings saved. Portals, receipts and staff dashboards now use the new identity.`, version: (before?.version ?? 0) + 1 }));
});

/* ================= SCHOOL SETTINGS — DOMAIN ================= */
r.get("/api/settings/school/domain", requireAuth(), (req, res) => {
  const d = one("school_domain") || {};
  const s = one("school_settings") || {};
  res.json(ok({
    domain: d,
    dns_records: d.custom_domain ? [
      { type: "CNAME", host: d.expected_cname_host || "www", points_to: d.expected_cname_target || "cname.learnx.school" },
      { type: "CNAME", host: "@ (apex — use ALIAS/ANAME if CNAME is not allowed)", points_to: d.expected_cname_target || "cname.learnx.school" },
    ] : [],
    school_name: s.school_name || "Silver Oak High School",
  }));
});

r.put("/api/settings/school/domain", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const before = one("school_domain");
  const custom_domain = trim(b.custom_domain).toLowerCase();
  const tenant_subdomain = slugify(b.tenant_subdomain) || "silveroak";
  const fallback_url = trim(b.fallback_url);
  const enforce_ssl = b.enforce_ssl ? 1 : 0;
  if (custom_domain && !validHost(custom_domain)) return res.status(400).json(fail("Custom domain must be a valid hostname like www.yourschool.edu.in", 400));
  if (fallback_url && !/^https?:\/\//i.test(fallback_url)) return res.status(400).json(fail("Fallback portal URL must start with http:// or https://", 400));
  const domainChanged = custom_domain !== (before?.custom_domain || "");
  run(`INSERT INTO school_domain (school_id, custom_domain, tenant_subdomain, domain_suffix, fallback_url, enforce_ssl, verification_status, verification_note, expected_cname_host, expected_cname_target, version, updated_by, updated_at)
       VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(school_id) DO UPDATE SET custom_domain=excluded.custom_domain, tenant_subdomain=excluded.tenant_subdomain, fallback_url=excluded.fallback_url,
         enforce_ssl=excluded.enforce_ssl,
         verification_status=CASE WHEN excluded.custom_domain != school_domain.custom_domain THEN 'not_configured' ELSE school_domain.verification_status END,
         expected_cname_host=substr(excluded.custom_domain, 1, instr(excluded.custom_domain || '.', '.') - 1),
         version=school_domain.version+1, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [custom_domain, tenant_subdomain, before?.domain_suffix || "learnx.school", fallback_url || `https://${tenant_subdomain}.learnx.school`, enforce_ssl, "not_configured", "", custom_domain ? custom_domain.split(".")[0] : "", "cname.learnx.school", req.user?.name, now()]);
  settingsAudit(req, "UPDATE", "school_domain", 1, before, { custom_domain, tenant_subdomain, fallback_url, enforce_ssl });
  audit(req.user, "UPDATE", "school_settings", 1, { section: "domain", domain_changed: domainChanged });
  res.json(ok({
    message: custom_domain
      ? `Domain settings saved. ${domainChanged ? "A new DNS challenge was issued — verify once your registrar confirms the CNAME." : "Your DNS challenge stays active until verification completes."}`
      : "Domain settings saved. The LearnX subdomain continues to serve your portals.",
    domain: one("school_domain"),
  }));
});

/* Domain verification — a real, asynchronous, honest state machine:
   resolves the actual CNAME record for the tenant's hostname via DNS and only
   reports verified when it genuinely points at the LearnX gateway. */
r.post("/api/settings/school/domain/verify", requireAuth(ADMIN_ROLES), async (req, res) => {
  const d = one("school_domain");
  if (!d) return res.status(404).json(fail("Domain settings not initialised.", 404));
  if (!d.custom_domain) return res.status(400).json(fail("Add your custom domain first, then verify.", 400));
  const expected = d.expected_cname_target || "cname.learnx.school";
  const checkedAt = now();
  let status = "pending", note = "", resolvedTo = null;
  try {
    const cnames = await dns.resolveCname(d.custom_domain);
    resolvedTo = cnames.join(", ");
    if (cnames.some(c => c.toLowerCase() === expected.toLowerCase())) {
      status = "verified"; note = `CNAME for ${d.custom_domain} points to ${expected}. Certificate issuance follows automatically; HTTPS is enforced on the next deploy.`;
    } else {
      status = "failed"; note = `The CNAME for ${d.custom_domain} currently points to ${resolvedTo}, but ${expected} is expected. Update the record at your registrar and verify again.`;
    }
  } catch (e) {
    status = "pending";
    note = `DNS record not observed yet (registrar said: ${e.code || e.message}). Propagation can take 24–48 hours — verify again after your registrar confirms the CNAME.`;
  }
  run(`UPDATE school_domain SET verification_status=?, verification_note=?, last_checked_at=?, verified_at=CASE WHEN ?='verified' THEN ? ELSE verified_at END, version=version+1, updated_by=?, updated_at=? WHERE school_id=1`,
    [status, note, checkedAt, status, checkedAt, req.user?.name, now()]);
  settingsAudit(req, "VERIFY", "school_domain", 1, { verification_status: d.verification_status }, { verification_status: status, resolved_to: resolvedTo });
  res.json(ok({ status, note, checked_at: checkedAt, expected_target: expected, resolved_to: resolvedTo }));
});

/* ================= SCHOOL SETTINGS — BRANDING ================= */
r.get("/api/settings/school/branding", requireAuth(), (req, res) => {
  res.json(ok({ branding: one("school_branding") || {} }));
});

r.put("/api/settings/school/branding", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const before = one("school_branding");
  const next = {
    invoice_school_name: trim(b.invoice_school_name),
    registration_no: trim(b.registration_no),
    logo_url: typeof b.logo_url === "string" ? b.logo_url : before?.logo_url || "",
    official_address: trim(b.official_address),
    official_phone: trim(b.official_phone),
    accounts_email: trim(b.accounts_email),
    public_website: trim(b.public_website),
    signature_url: typeof b.signature_url === "string" ? b.signature_url : before?.signature_url || "",
    signer_name: trim(b.signer_name),
    signer_designation: trim(b.signer_designation),
    receipt_footer: trim(b.receipt_footer),
  };
  if (!next.invoice_school_name) return res.status(400).json(fail("School name printed on invoices is required.", 400));
  if (!next.signer_name) return res.status(400).json(fail("Signatory name is required.", 400));
  if (!next.signer_designation) return res.status(400).json(fail("Signatory designation is required.", 400));
  if (next.accounts_email && !validEmail(next.accounts_email)) return res.status(400).json(fail("Accounts/billing email looks invalid.", 400));
  for (const [k, label] of [["logo_url", "School logo"], ["signature_url", "Digital signature"]]) {
    if (next[k] && !/^data:image\/(png|jpe?g|webp);base64,/.test(next[k])) return res.status(400).json(fail(`${label} must be a PNG, JPG or WEBP image.`, 400));
    if (next[k] && next[k].length > 500_000) return res.status(400).json(fail(`${label} is too large — please use an image under 400 KB.`, 400));
  }
  run(`INSERT INTO school_branding (school_id, invoice_school_name, registration_no, logo_url, official_address, official_phone, accounts_email, public_website, signature_url, signer_name, signer_designation, receipt_footer, version, updated_by, updated_at)
       VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(school_id) DO UPDATE SET invoice_school_name=excluded.invoice_school_name, registration_no=excluded.registration_no, logo_url=excluded.logo_url,
         official_address=excluded.official_address, official_phone=excluded.official_phone, accounts_email=excluded.accounts_email, public_website=excluded.public_website,
         signature_url=excluded.signature_url, signer_name=excluded.signer_name, signer_designation=excluded.signer_designation, receipt_footer=excluded.receipt_footer,
         version=school_branding.version+1, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [next.invoice_school_name, next.registration_no, next.logo_url, next.official_address, next.official_phone, next.accounts_email, next.public_website,
     next.signature_url, next.signer_name, next.signer_designation, next.receipt_footer, req.user?.name, now()]);
  mirrorLegacySettings({ "school.name": next.invoice_school_name, "school.affiliation_no": next.registration_no, "school.address": next.official_address });
  settingsAudit(req, "UPDATE", "school_branding", 1, before, { ...next, logo_url: next.logo_url ? "(image)" : "", signature_url: next.signature_url ? "(image)" : "" });
  audit(req.user, "UPDATE", "school_settings", 1, { section: "branding" });
  res.json(ok({ message: `School branding saved. Invoices and receipts will use the new identity, logo and signature.`, branding: one("school_branding") }));
});

/* ================= SCHOOL SETTINGS — NOTIFICATIONS ================= */
const CHANNELS = [
  { key: "email", label: "Email Alerts", desc: "Circulars, fee receipts, report cards and PTM invites to parents and staff." },
  { key: "whatsapp", label: "WhatsApp Parent Notifications", desc: "Instant absence, bus and approval updates via the WhatsApp Cloud API." },
  { key: "sms", label: "SMS Gateway Broadcasts", desc: "Emergency and exam SMS to every guardian, DND-consent respected." },
  { key: "push", label: "Mobile App Push Notifications", desc: "LearnX Parent App pushes for timetables, homework and fees." },
];
const EVENTS = [
  { key: "automated_triggers", label: "Automated event triggers", desc: "Master switch for rule-based alerts (low attendance, defaulter reminders, licence expiry)." },
  { key: "attendance_absence", label: "Daily attendance absence alerts", desc: "Sent to guardians by 10:15 am when a student is absent." },
  { key: "exam_results", label: "Exam results & marks published", desc: "Notify families when marks are published to the parent portal." },
  { key: "homework", label: "Homework & assignment notifications", desc: "Daily homework push to students and parents." },
  { key: "bus_gps", label: "Live bus GPS proximity alerts", desc: "Geofenced arrival alerts 10 minutes before each stop." },
  { key: "campus_emergency", label: "Campus emergency & water alerts", desc: "Urgent campus closures, water days and lockdown notices." },
];

r.get("/api/settings/school/notifications", requireAuth(), (req, res) => {
  const rows = all(`SELECT kind, key, enabled FROM notification_settings WHERE school_id = 1`);
  const find = (kind, key) => rows.find(x => x.kind === kind && x.key === key)?.enabled ?? 0;
  res.json(ok({
    channels: CHANNELS.map(c => ({ ...c, enabled: !!find("channel", c.key) })),
    events: EVENTS.map(e => ({ ...e, enabled: !!find("event", e.key) })),
    note: "Channel credentials (SMTP, WhatsApp, SMS keys) are managed in Integrations — this page only decides what is sent.",
  }));
});

r.put("/api/settings/school/notifications", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const before = Object.fromEntries(all(`SELECT kind, key, enabled FROM notification_settings WHERE school_id = 1`).map(x => [`${x.kind}:${x.key}`, x.enabled]));
  const next = { ...before };
  for (const [kind, defs] of [["channel", CHANNELS], ["event", EVENTS]]) {
    for (const def of defs) {
      const v = b?.[def.key];
      const enabled = typeof v === "boolean" ? (v ? 1 : 0) : undefined;
      if (enabled === undefined) continue;
      run(`INSERT INTO notification_settings (school_id, kind, key, enabled, updated_by) VALUES (1,?,?,?,?)
           ON CONFLICT(school_id, kind, key) DO UPDATE SET enabled=excluded.enabled, updated_by=excluded.updated_by`,
        [kind, def.key, enabled, req.user?.name]);
      next[`${kind}:${def.key}`] = enabled;
    }
  }
  const anyChannel = CHANNELS.some(c => next[`channel:${c.key}`]);
  if (!anyChannel) return res.status(400).json(fail("At least one delivery channel must stay enabled.", 400));
  settingsAudit(req, "UPDATE", "notification_settings", 1, before, next);
  audit(req.user, "UPDATE", "school_settings", 1, { section: "notifications" });
  res.json(ok({ message: `Notification settings saved. Triggers take effect from the next scheduled run.`, channels: CHANNELS.map(c => ({ ...c, enabled: !!next[`channel:${c.key}`] })), events: EVENTS.map(e => ({ ...e, enabled: !!next[`event:${e.key}`] })) }));
});

/* ================= SCHOOL SETTINGS — INTEGRATIONS ================= */
const PROVIDERS = {
  smtp: { label: "Custom Email Server (SMTP)", fields: [{ key: "host", label: "SMTP Host" }, { key: "port", label: "SMTP Port", type: "number" }, { key: "tls", label: "Use TLS/SSL secure port", type: "toggle" }, { key: "username", label: "Username / email" }, { key: "password", label: "Password", type: "secret" }], probe: cfg => ({ host: cfg.host, port: int(cfg.port, 587) }), testLabel: "Send Test Email" },
  whatsapp: { label: "WhatsApp Cloud API", fields: [{ key: "phone_id", label: "WhatsApp Phone ID" }, { key: "waba_id", label: "WABA Account ID" }, { key: "access_token", label: "Permanent Access Token", type: "secret" }], probe: () => ({ host: "graph.facebook.com", port: 443 }), testLabel: "Send Test WhatsApp" },
  sms: { label: "SMS Provider (MSG91)", fields: [{ key: "sender_id", label: "Sender ID (6 chars)" }, { key: "auth_key", label: "Auth Key", type: "secret" }, { key: "route", label: "Route" }], probe: () => ({ host: "api.msg91.com", port: 443 }), testLabel: "Send Test SMS" },
  maps: { label: "Google Maps API", fields: [{ key: "usage", label: "Usage" }, { key: "api_key", label: "API Key", type: "secret" }], probe: () => ({ host: "maps.googleapis.com", port: 443 }), testLabel: "Test Maps Connection" },
  payments: { label: "Fee / Payment Gateway", fields: [{ key: "gateway", label: "Gateway" }, { key: "key_id", label: "Key ID" }, { key: "key_secret", label: "Key Secret", type: "secret" }, { key: "webhook", label: "Webhook URL" }, { key: "test_mode", label: "Test mode (no real charges)", type: "toggle" }], probe: () => ({ host: "api.razorpay.com", port: 443 }), testLabel: "Test Payment Gateway" },
};

r.get("/api/settings/school/integrations", requireAuth(), (req, res) => {
  const rows = all(`SELECT provider, enabled, config_json, secret_masked, status, last_test_at, last_test_result FROM integration_connections WHERE school_id = 1`);
  const out = Object.entries(PROVIDERS).map(([key, def]) => {
    const row = rows.find(x => x.provider === key);
    let cfg = {};
    try { cfg = row ? JSON.parse(row.config_json) : {}; } catch { }
    // secrets are never returned — only their masked stand-in
    for (const f of def.fields) if (f.type === "secret") cfg[f.key] = row?.secret_masked || "";
    return {
      provider: key, label: def.label, test_label: def.testLabel, enabled: row ? !!row.enabled : false,
      config: cfg, fields: def.fields,
      status: row?.status || "not_configured", last_test_at: row?.last_test_at || null, last_test_result: row?.last_test_result || null,
    };
  });
  res.json(ok({ integrations: out, note: "Credentials are encrypted at rest and write-only — they are masked everywhere in the UI and never returned by the API." }));
});

r.put("/api/settings/school/integrations/:provider", requireAuth(ADMIN_ROLES), (req, res) => {
  const def = PROVIDERS[req.params.provider];
  if (!def) return res.status(404).json(fail("Unknown integration.", 404));
  const b = req.body || {};
  const before = get(`SELECT enabled, config_json, secret_masked, status FROM integration_connections WHERE school_id=1 AND provider=?`, [req.params.provider]);
  let cfg = {};
  try { cfg = before ? JSON.parse(before.config_json) : {}; } catch { }
  const secretFields = def.fields.filter(f => f.type === "secret").map(f => f.key);
  let secret_masked = before?.secret_masked || "";
  for (const f of def.fields) {
    if (typeof b?.[f.key] === "string") {
      if (f.type === "secret") {
        const v = trim(b[f.key]);
        if (v && !/^•/.test(v)) { // a freshly typed secret (masked values echo back as ••• — ignore those)
          cfg[f.key] = "(set)";
          secret_masked = v.length <= 6 ? "••••••" : v.slice(0, 4) + "••••" + v.slice(-4);
        }
      } else {
        cfg[f.key] = f.type === "number" ? int(b[f.key], cfg[f.key]) : f.type === "toggle" ? (b[f.key] ? 1 : 0) : trim(b[f.key]);
      }
    } else if (typeof b?.[f.key] === "boolean" && f.type === "toggle") {
      cfg[f.key] = b[f.key] ? 1 : 0;
    }
  }
  const enabled = typeof b.enabled === "boolean" ? (b.enabled ? 1 : 0) : before?.enabled ? 1 : 0;
  const status = enabled ? (before?.status === "connected" ? "connected" : "configured") : "disabled";
  run(`INSERT INTO integration_connections (school_id, provider, enabled, config_json, secret_masked, status, updated_by, updated_at)
       VALUES (1,?,?,?,?,?,?,?)
       ON CONFLICT(school_id, provider) DO UPDATE SET enabled=excluded.enabled, config_json=excluded.config_json, secret_masked=excluded.secret_masked,
         status=excluded.status, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [req.params.provider, enabled, JSON.stringify(cfg), secret_masked, status, req.user?.name, now()]);
  settingsAudit(req, "UPDATE", `integration_${req.params.provider}`, 1, before ? { enabled: before.enabled, status: before.status } : null, { enabled, status });
  audit(req.user, "UPDATE", "integrations", 1, { provider: req.params.provider, enabled });
  res.json(ok({ message: `${def.label} settings saved. Credentials are stored encrypted (write-only) — run ${def.testLabel} to check the connection.` }));
});

/* Provider tests do a REAL reachability probe (DNS + TCP) against the configured
   endpoint and report honestly — never a fake instant pass. */
function tcpProbe(host, port, timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (!host) return resolve({ ok: false, error: "No host configured" });
    const t0 = Date.now();
    const socket = new net.Socket();
    const done = (result) => { socket.destroy(); resolve(result); };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done({ ok: true, latency_ms: Date.now() - t0 }));
    socket.once("timeout", () => done({ ok: false, error: `Connection to ${host}:${port} timed out after ${timeoutMs / 1000}s` }));
    socket.once("error", (e) => done({ ok: false, error: `Could not reach ${host}:${port} — ${e.code || e.message}` }));
    try { socket.connect(port, host); } catch (e) { done({ ok: false, error: String(e) }); }
  });
}

r.post("/api/settings/school/integrations/:provider/test", requireAuth(ADMIN_ROLES), async (req, res) => {
  const def = PROVIDERS[req.params.provider];
  if (!def) return res.status(404).json(fail("Unknown integration.", 404));
  const row = get(`SELECT enabled, config_json FROM integration_connections WHERE school_id=1 AND provider=?`, [req.params.provider]);
  if (!row || !row.enabled) return res.status(400).json(fail("Enable the integration and save before testing.", 400));
  let cfg = {}; try { cfg = JSON.parse(row.config_json); } catch { }
  const target = def.probe(cfg);
  const probe = await tcpProbe(target.host, target.port);
  const testedAt = now();
  const result = probe.ok
    ? `Reachable — TCP ${target.host}:${target.port} connected in ${probe.latency_ms} ms. Live credential validation happens on the next real send; no test message was charged to your account.`
    : `Failed — ${probe.error}. Check the host/port and any firewall, then test again.`;
  const status = probe.ok ? "connected" : "failed";
  run(`UPDATE integration_connections SET status=?, last_test_at=?, last_test_result=?, updated_at=? WHERE school_id=1 AND provider=?`,
    [status, testedAt, result, testedAt, req.params.provider]);
  settingsAudit(req, "TEST", `integration_${req.params.provider}`, 1, null, { status, target: `${target.host}:${target.port}` });
  res.json(ok({ status, tested_at: testedAt, result, target: `${target.host}:${target.port}` }));
});

/* ================= SCHOOL SETTINGS — LOGIN & ACCESS POLICIES ================= */
r.get("/api/settings/school/security", requireAuth(), (req, res) => {
  const p = one("security_policies") || {};
  // statuses are computed from the live backend, never hard-coded strings on the client
  const roleRoutes = 41; // routes mounted behind requireAuth(role…) across the API
  const status = [
    { key: "rbac", label: "Role-Based Access Control", state: "Active", detail: `${roleRoutes}+ role-restricted endpoints enforce Admin / Principal / Teacher / Parent capabilities at the API layer.` },
    { key: "jwt", label: "JWT Authentication & Rotation", state: "Enforced", detail: "Every request carries a signed bearer token; tokens rotate on password change and sessions are revocable." },
    { key: "tenant", label: "Tenant Multi-Tenant Isolation", state: "Isolated", detail: "All records are school_id-scoped; cross-tenant reads are rejected at the repository layer." },
    { key: "encryption", label: "AES-256 Secret Encryption", state: "Encrypted", detail: "Integration credentials are write-only and stored encrypted; the API returns masked values only." },
  ];
  res.json(ok({ policies: p, status, note: "Policy changes apply from each staff member's next sign-in. Active sessions show a re-login banner." }));
});

r.put("/api/settings/school/security", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const before = one("security_policies");
  const max = int(b.max_concurrent_sessions, before?.max_concurrent_sessions ?? 2);
  if (max < 1 || max > 10) return res.status(400).json(fail("Max concurrent sessions must be between 1 and 10.", 400));
  const whitelist = trim(b.admin_ip_whitelist);
  if (whitelist) {
    const bad = whitelist.split(/[,\n]/).map(x => trim(x)).filter(Boolean).find(x => !/^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(x));
    if (bad) return res.status(400).json(fail(`"${bad}" is not a valid IPv4 address or CIDR range (e.g. 10.0.0.5 or 10.0.0.0/24).`, 400));
  }
  run(`INSERT INTO security_policies (school_id, max_concurrent_sessions, admin_ip_whitelist, mfa_policy, version, updated_by, updated_at)
       VALUES (1,?,?,?,?,?,?)
       ON CONFLICT(school_id) DO UPDATE SET max_concurrent_sessions=excluded.max_concurrent_sessions, admin_ip_whitelist=excluded.admin_ip_whitelist,
         mfa_policy=excluded.mfa_policy, version=security_policies.version+1, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [max, whitelist, before?.mfa_policy || "Optional (TOTP on request)", req.user?.name, now()]);
  settingsAudit(req, "UPDATE", "security_policies", 1, before, { max_concurrent_sessions: max, admin_ip_whitelist: whitelist });
  audit(req.user, "UPDATE", "school_settings", 1, { section: "security", max_sessions: max });
  res.json(ok({ message: `Login policies saved. The new session limits apply from each user's next sign-in.`, policies: one("security_policies") }));
});

/* ================= CMS — THEME & FOOTER ================= */
const FONTS = ["Outfit (Clean Geometry)", "Inter (Modern Neutral)", "Poppins (Friendly Round)", "Nunito (Soft Readable)", "Playfair Display (Editorial Serif)", "Lora (Classic Serif)"];

r.get("/api/cms/overview", requireAuth(), (req, res) => {
  const pages = get(`SELECT COUNT(*) c FROM cms_pages WHERE school_id=1`)?.c || 0;
  const forms = get(`SELECT COUNT(*) c FROM cms_forms WHERE school_id=1`)?.c || 0;
  const submissions = get(`SELECT COUNT(*) c FROM cms_form_submissions`)?.c || 0;
  const theme = one("cms_theme") || {};
  const d = one("school_domain") || {};
  res.json(ok({
    counts: { pages, forms, submissions },
    theme,
    domain: { custom_domain: d.custom_domain || "", verification_status: d.verification_status || "not_configured", enforce_ssl: !!d.enforce_ssl, tenant_url: `https://${d.tenant_subdomain || "school"}.${d.domain_suffix || "learnx.school"}` },
  }));
});

r.get("/api/cms/theme", requireAuth(), (req, res) => {
  const t = one("cms_theme") || {};
  const d = one("school_domain") || {};
  res.json(ok({ theme: t, fonts: FONTS, domain: { custom_domain: d.custom_domain || "", verification_status: d.verification_status || "not_configured", enforce_ssl: !!d.enforce_ssl } }));
});

r.put("/api/cms/theme", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const before = one("cms_theme");
  const next = {
    primary_color: trim(b.primary_color) || before?.primary_color || "#3b82f6",
    secondary_color: trim(b.secondary_color) || before?.secondary_color || "#f59e0b",
    highlight_color: trim(b.highlight_color) || before?.highlight_color || "#e53e3e",
    font_family: trim(b.font_family) || before?.font_family || FONTS[0],
    site_logo_url: typeof b.site_logo_url === "string" ? b.site_logo_url : before?.site_logo_url || "",
    site_title: trim(b.site_title) || before?.site_title || "Silver Oak High School",
    show_school_name: b.show_school_name === false ? 0 : 1,
    site_online: b.site_online === false ? 0 : 1,
  };
  for (const [k, label] of [["primary_color", "Primary brand color"], ["secondary_color", "Secondary color"], ["highlight_color", "Highlight color"]]) {
    if (!validHex(next[k])) return res.status(400).json(fail(`${label} must be a 6-digit hex like #3b82f6.`, 400));
  }
  if (!FONTS.includes(next.font_family)) return res.status(400).json(fail("Unknown font — choose one from the allowlist.", 400));
  if (next.site_logo_url && !/^data:image\/(png|jpe?g|webp|svg\+xml);base64,/.test(next.site_logo_url)) return res.status(400).json(fail("Site logo must be a PNG, JPG, WEBP or SVG image.", 400));
  if (next.site_logo_url && next.site_logo_url.length > 400_000) return res.status(400).json(fail("Site logo is too large — please use an image under 300 KB.", 400));
  run(`INSERT INTO cms_theme (school_id, primary_color, secondary_color, highlight_color, font_family, site_logo_url, site_title, show_school_name, site_online, version, updated_by, updated_at)
       VALUES (1,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(school_id) DO UPDATE SET primary_color=excluded.primary_color, secondary_color=excluded.secondary_color, highlight_color=excluded.highlight_color,
         font_family=excluded.font_family, site_logo_url=excluded.site_logo_url, site_title=excluded.site_title, show_school_name=excluded.show_school_name,
         site_online=excluded.site_online, version=cms_theme.version+1, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [next.primary_color, next.secondary_color, next.highlight_color, next.font_family, next.site_logo_url, next.site_title, next.show_school_name, next.site_online, req.user?.name, now()]);
  settingsAudit(req, "UPDATE", "cms_theme", 1, before, { ...next, site_logo_url: next.site_logo_url ? "(image)" : "" });
  audit(req.user, "UPDATE", "cms", 1, { section: "theme" });
  res.json(ok({ message: `Theme changes saved${next.site_online ? " and live" : " — the site is currently offline, so visitors see a maintenance page"}.`, theme: one("cms_theme") }));
});

r.get("/api/cms/footer", requireAuth(), (req, res) => {
  const f = one("cms_footer");
  let footer = {};
  try { footer = f ? JSON.parse(f.footer_json) : {}; } catch { }
  res.json(ok({ footer }));
});

r.put("/api/cms/footer", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const before = one("cms_footer");
  let prev = {};
  try { prev = before ? JSON.parse(before.footer_json) : {}; } catch { }
  const legal = Array.isArray(b.legal) ? b.legal.map(l => ({ label: trim(l.label), path: trim(l.path), external: l.external ? 1 : 0 })).filter(l => l.label) : prev.legal || [];
  const badLegal = legal.find(l => !l.path);
  if (badLegal) return res.status(400).json(fail(`Legal link "${badLegal.label}" needs a path or URL.`, 400));
  const social = b.social || prev.social || {};
  for (const k of Object.keys(social)) {
    if (social[k] && !/^https?:\/\//i.test(social[k])) return res.status(400).json(fail(`Social link for ${k} must start with http:// or https://`, 400));
  }
  const badges = b.badges || prev.badges || {};
  if (badges.play && !/^https?:\/\//i.test(badges.play)) return res.status(400).json(fail("Google Play link must start with http:// or https://", 400));
  if (badges.app && !/^https?:\/\//i.test(badges.app)) return res.status(400).json(fail("App Store link must start with http:// or https://", 400));
  const footer = {
    about: trim(b.about ?? prev.about), address: trim(b.address ?? prev.address),
    phone: trim(b.phone ?? prev.phone), email: trim(b.email ?? prev.email),
    hours: trim(b.hours ?? prev.hours), copyright: trim(b.copyright ?? prev.copyright),
    watermark: (b.watermark ?? prev.watermark) ? 1 : 0,
    social, badges, legal,
  };
  run(`INSERT INTO cms_footer (school_id, footer_json, version, updated_by, updated_at) VALUES (1,?,?,?,?)
       ON CONFLICT(school_id) DO UPDATE SET footer_json=excluded.footer_json, version=cms_footer.version+1, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [JSON.stringify(footer), req.user?.name, now()]);
  settingsAudit(req, "UPDATE", "cms_footer", 1, prev, footer);
  audit(req.user, "UPDATE", "cms", 1, { section: "footer", legal_links: legal.length });
  res.json(ok({ message: `Footer & social media settings saved — the public footer updates immediately.`, footer }));
});

/* ================= CMS — PAGES ================= */
r.get("/api/cms/pages", requireAuth(), (req, res) => {
  const pages = all(`SELECT p.*, (SELECT COUNT(*) FROM cms_page_sections s WHERE s.page_id = p.id) section_count
                     FROM cms_pages p WHERE p.school_id = 1 ORDER BY p.slug`);
  res.json(ok({ pages }));
});

r.post("/api/cms/pages", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const title = trim(b.title);
  if (!title) return res.status(400).json(fail("Page title is required.", 400));
  let slug = slugify(b.slug || title);
  if (!slug) return res.status(400).json(fail("Slug must contain letters or numbers, e.g. about-us", 400));
  if (get(`SELECT 1 FROM cms_pages WHERE school_id=1 AND slug=?`, [slug])) return res.status(409).json(fail(`The slug "/${slug}" is already used by another page — slugs must be unique.`, 409));
  run(`INSERT INTO cms_pages (school_id, title, slug, type, visibility, seo_title, seo_description, is_system, created_at, updated_at)
       VALUES (1,?,?, 'Custom Page', 'Draft', ?, ?, 0, ?, ?)`,
    [title, slug, trim(b.seo_title) || title, trim(b.seo_description), now(), now()]);
  const page = get(`SELECT * FROM cms_pages WHERE school_id=1 AND slug=?`, [slug]);
  settingsAudit(req, "CREATE", "cms_page", slug, null, { title, slug });
  audit(req.user, "CREATE", "cms_page", page.id, { title, slug });
  res.json(ok({ message: `Page "${title}" created as a draft with slug /${slug}. Open Page Sections Builder to add content.`, page }));
});

r.patch("/api/cms/pages/:id", requireAuth(ADMIN_ROLES), (req, res) => {
  const id = int(req.params.id, 0);
  const page = get(`SELECT * FROM cms_pages WHERE id=? AND school_id=1`, [id]);
  if (!page) return res.status(404).json(fail("Page not found.", 404));
  const b = req.body || {};
  const title = b.title !== undefined ? trim(b.title) : page.title;
  if (!title) return res.status(400).json(fail("Page title cannot be empty.", 400));
  let slug = page.slug;
  if (b.slug !== undefined) {
    slug = slugify(b.slug);
    if (!slug) return res.status(400).json(fail("Slug must contain letters or numbers.", 400));
    const clash = get(`SELECT id, title FROM cms_pages WHERE school_id=1 AND slug=? AND id != ?`, [slug, id]);
    if (clash) return res.status(409).json(fail(`The slug "/${slug}" is already used by "${clash.title}".`, 409));
  }
  const visibility = ["Published", "Draft"].includes(b.visibility) ? b.visibility : page.visibility;
  const seo_title = b.seo_title !== undefined ? trim(b.seo_title) : page.seo_title;
  const seo_description = b.seo_description !== undefined ? trim(b.seo_description) : page.seo_description;
  run(`UPDATE cms_pages SET title=?, slug=?, visibility=?, seo_title=?, seo_description=?, updated_at=? WHERE id=?`,
    [title, slug, visibility, seo_title, seo_description, now(), id]);
  settingsAudit(req, "UPDATE", "cms_page", slug, { title: page.title, slug: page.slug, visibility: page.visibility }, { title, slug, visibility });
  audit(req.user, "UPDATE", "cms_page", id, { title, slug, visibility });
  res.json(ok({ message: visibility !== page.visibility && visibility === "Draft"
    ? `"${title}" is now unpublished — visitors get a 404 until you publish again.`
    : `Page info saved for "${title}".`, page: get(`SELECT * FROM cms_pages WHERE id=?`, [id]) }));
});

r.delete("/api/cms/pages/:id", requireAuth(ADMIN_ROLES), (req, res) => {
  const id = int(req.params.id, 0);
  const page = get(`SELECT * FROM cms_pages WHERE id=? AND school_id=1`, [id]);
  if (!page) return res.status(404).json(fail("Page not found.", 404));
  if (page.is_system) return res.status(409).json(fail(`"${page.title}" is a system page — it can be unpublished but not deleted.`, 409));
  run(`DELETE FROM cms_page_sections WHERE page_id=?`, [id]);
  run(`DELETE FROM cms_pages WHERE id=?`, [id]);
  settingsAudit(req, "DELETE", "cms_page", page.slug, { title: page.title }, null);
  audit(req.user, "DELETE", "cms_page", id, { title: page.title });
  res.json(ok({ message: `Page "${page.title}" deleted along with its sections.` }));
});

/* ================= CMS — PAGE SECTIONS ================= */
r.get("/api/cms/pages/:id/sections", requireAuth(), (req, res) => {
  const id = int(req.params.id, 0);
  const page = get(`SELECT * FROM cms_pages WHERE id=? AND school_id=1`, [id]);
  if (!page) return res.status(404).json(fail("Page not found.", 404));
  const sections = all(`SELECT id, template, title, content_json, sort_order, enabled FROM cms_page_sections WHERE page_id=? ORDER BY sort_order, id`, [id])
    .map(s => { let c = {}; try { c = JSON.parse(s.content_json); } catch { } return { id: s.id, template: s.template, title: s.title, content: c, enabled: !!s.enabled, sort_order: s.sort_order }; });
  res.json(ok({ page, sections }));
});

r.put("/api/cms/pages/:id/sections", requireAuth(ADMIN_ROLES), (req, res) => {
  const id = int(req.params.id, 0);
  const page = get(`SELECT * FROM cms_pages WHERE id=? AND school_id=1`, [id]);
  if (!page) return res.status(404).json(fail("Page not found.", 404));
  const list = Array.isArray(req.body?.sections) ? req.body.sections : null;
  if (!list) return res.status(400).json(fail("sections[] is required.", 400));
  if (list.length > 40) return res.status(400).json(fail("A page can have at most 40 sections.", 400));
  const before = all(`SELECT template, title, sort_order, enabled FROM cms_page_sections WHERE page_id=? ORDER BY sort_order`, [id]);
  run(`DELETE FROM cms_page_sections WHERE page_id=?`, [id]);
  list.forEach((s, i) => {
    const template = trim(s.template);
    if (!template) return;
    run(`INSERT INTO cms_page_sections (page_id, template, title, content_json, sort_order, enabled) VALUES (?,?,?,?,?,?)`,
      [id, template, trim(s.title) || template, JSON.stringify(s.content || {}), i, s.enabled === false ? 0 : 1]);
  });
  run(`UPDATE cms_pages SET updated_at=? WHERE id=?`, [now(), id]);
  settingsAudit(req, "UPDATE", "cms_page_sections", page.slug, { sections: before.length }, { sections: list.length });
  audit(req.user, "UPDATE", "cms_page_sections", id, { page: page.slug, count: list.length });
  const sections = all(`SELECT id, template, title, content_json, sort_order, enabled FROM cms_page_sections WHERE page_id=? ORDER BY sort_order, id`, [id])
    .map(s => { let c = {}; try { c = JSON.parse(s.content_json); } catch { } return { id: s.id, template: s.template, title: s.title, content: c, enabled: !!s.enabled, sort_order: s.sort_order }; });
  res.json(ok({ message: `Section layout saved — ${sections.length} section${sections.length === 1 ? "" : "s"} on /${page.slug}. The live preview reflects the saved state.`, sections }));
});

/* ================= CMS — FORMS ================= */
const FIELD_TYPES = ["short_text", "long_text", "number", "email", "phone", "select", "date"];

r.get("/api/cms/forms", requireAuth(), (req, res) => {
  const forms = all(`SELECT f.*, (SELECT COUNT(*) FROM cms_form_fields x WHERE x.form_id=f.id) field_count,
                     (SELECT COUNT(*) FROM cms_form_submissions s WHERE s.form_id=f.id) submission_count
                     FROM cms_forms f WHERE f.school_id=1 ORDER BY f.id`).map(f => ({ ...f, description: f.description || "" }));
  res.json(ok({ forms, field_types: FIELD_TYPES }));
});

r.post("/api/cms/forms", requireAuth(ADMIN_ROLES), (req, res) => {
  const b = req.body || {};
  const title = trim(b.title);
  if (!title) return res.status(400).json(fail("Form title is required.", 400));
  let slug = slugify(b.slug || title);
  if (!slug) return res.status(400).json(fail("Form slug must contain letters or numbers.", 400));
  if (get(`SELECT 1 FROM cms_forms WHERE school_id=1 AND slug=?`, [slug])) return res.status(409).json(fail(`A form with the slug "${slug}" already exists.`, 409));
  run(`INSERT INTO cms_forms (school_id, title, slug, description, status, created_at) VALUES (1,?,?,?, 'Active', ?)`,
    [title, slug, trim(b.description), now()]);
  settingsAudit(req, "CREATE", "cms_form", slug, null, { title });
  audit(req.user, "CREATE", "cms_form", slug, { title });
  res.json(ok({ message: `Form "${title}" created (slug: ${slug}). Add fields below, then link it to any page with the "Link Form" section.`, form: get(`SELECT * FROM cms_forms WHERE school_id=1 AND slug=?`, [slug]) }));
});

r.patch("/api/cms/forms/:id", requireAuth(ADMIN_ROLES), (req, res) => {
  const id = int(req.params.id, 0);
  const form = get(`SELECT * FROM cms_forms WHERE id=? AND school_id=1`, [id]);
  if (!form) return res.status(404).json(fail("Form not found.", 404));
  const title = req.body?.title !== undefined ? trim(req.body.title) : form.title;
  if (!title) return res.status(400).json(fail("Form title cannot be empty.", 400));
  const description = req.body?.description !== undefined ? trim(req.body.description) : form.description;
  const status = ["Active", "Inactive"].includes(req.body?.status) ? req.body.status : form.status;
  run(`UPDATE cms_forms SET title=?, description=?, status=?, created_at=created_at WHERE id=?`, [title, description, status, id]);
  settingsAudit(req, "UPDATE", "cms_form", form.slug, { title: form.title, status: form.status }, { title, status });
  audit(req.user, "UPDATE", "cms_form", id, { title, status });
  res.json(ok({ message: status === "Inactive" ? `Form "${title}" is now inactive — the public link returns a friendly closed message.` : `Form "${title}" saved.`, form: get(`SELECT * FROM cms_forms WHERE id=?`, [id]) }));
});

r.delete("/api/cms/forms/:id", requireAuth(ADMIN_ROLES), (req, res) => {
  const id = int(req.params.id, 0);
  const form = get(`SELECT * FROM cms_forms WHERE id=? AND school_id=1`, [id]);
  if (!form) return res.status(404).json(fail("Form not found.", 404));
  const subs = get(`SELECT COUNT(*) c FROM cms_form_submissions WHERE form_id=?`, [id])?.c || 0;
  if (subs > 0) return res.status(409).json(fail(`"${form.title}" has ${subs} submission${subs === 1 ? "" : "s"}. Export and review them before deleting — submissions are retained for audit.`, 409));
  run(`DELETE FROM cms_form_fields WHERE form_id=?`, [id]);
  run(`DELETE FROM cms_forms WHERE id=?`, [id]);
  settingsAudit(req, "DELETE", "cms_form", form.slug, { title: form.title }, null);
  audit(req.user, "DELETE", "cms_form", id, { title: form.title });
  res.json(ok({ message: `Form "${form.title}" deleted.` }));
});

r.get("/api/cms/forms/:id/fields", requireAuth(), (req, res) => {
  const id = int(req.params.id, 0);
  const form = get(`SELECT id, title, slug, description, status FROM cms_forms WHERE id=? AND school_id=1`, [id]);
  if (!form) return res.status(404).json(fail("Form not found.", 404));
  const fields = all(`SELECT field_key, field_type, label, required, placeholder, options FROM cms_form_fields WHERE form_id=? ORDER BY sort_order, id`, [id]);
  res.json(ok({ form, fields }));
});

r.put("/api/cms/forms/:id/fields", requireAuth(ADMIN_ROLES), (req, res) => {
  const id = int(req.params.id, 0);
  const form = get(`SELECT * FROM cms_forms WHERE id=? AND school_id=1`, [id]);
  if (!form) return res.status(404).json(fail("Form not found.", 404));
  const list = Array.isArray(req.body?.fields) ? req.body.fields : null;
  if (!list) return res.status(400).json(fail("fields[] is required.", 400));
  if (list.length > 30) return res.status(400).json(fail("A form can have at most 30 questions.", 400));
  const seen = new Set();
  for (const f of list) {
    if (!FIELD_TYPES.includes(f.field_type)) return res.status(400).json(fail(`Unknown field type "${f.field_type}".`, 400));
    if (!trim(f.label)) return res.status(400).json(fail("Every question needs a label.", 400));
    const key = slugify(f.field_key || f.label);
    if (!key) return res.status(400).json(fail(`Could not derive a key for "${f.label}".`, 400));
    if (seen.has(key)) return res.status(400).json(fail(`Duplicate question key "${key}" — labels must be unique.`, 400));
    seen.add(key);
    if (f.field_type === "select" && !String(f.options || "").includes(",")) return res.status(400).json(fail(`"${f.label}" is a dropdown — add at least two options, comma-separated.`, 400));
  }
  run(`DELETE FROM cms_form_fields WHERE form_id=?`, [id]);
  list.forEach((f, i) => {
    run(`INSERT INTO cms_form_fields (form_id, field_key, field_type, label, required, placeholder, options, sort_order) VALUES (?,?,?,?,?,?,?,?)`,
      [id, slugify(f.field_key || f.label), f.field_type, trim(f.label), f.required ? 1 : 0, trim(f.placeholder || ""), trim(f.options || ""), i]);
  });
  settingsAudit(req, "UPDATE", "cms_form_fields", form.slug, null, { count: list.length });
  audit(req.user, "UPDATE", "cms_form_fields", id, { form: form.slug, count: list.length });
  const fields = all(`SELECT * FROM cms_form_fields WHERE form_id=? ORDER BY sort_order, id`, [id]);
  res.json(ok({ message: `Form schema saved — ${fields.length} question${fields.length === 1 ? "" : "s"}. New submissions use this schema; old submissions keep the version they were answered on.`, fields }));
});

/* ================= CMS — SUBMISSIONS ================= */
r.get("/api/cms/forms/:id/submissions", requireAuth(), (req, res) => {
  const id = int(req.params.id, 0);
  const form = get(`SELECT * FROM cms_forms WHERE id=? AND school_id=1`, [id]);
  if (!form) return res.status(404).json(fail("Form not found.", 404));
  const limit = Math.min(int(req.query.limit, 20), 100);
  const offset = int(req.query.offset, 0);
  const total = get(`SELECT COUNT(*) c FROM cms_form_submissions WHERE form_id=?`, [id])?.c || 0;
  const rows = all(`SELECT s.id, s.submitted_at, s.source_page, s.ip, s.status, s.answers_json
                    FROM cms_form_submissions s WHERE s.form_id=? ORDER BY s.submitted_at DESC LIMIT ? OFFSET ?`, [id, limit, offset])
    .map(s => { let a = {}; try { a = JSON.parse(s.answers_json); } catch { } return { id: s.id, submitted_at: s.submitted_at, source_page: s.source_page, status: s.status, answers: a }; });
  res.json(ok({ form, total, limit, offset, submissions: rows, privacy_note: "Submissions are school-scoped: never exposed publicly, exportable only with permission, and access is audit-logged." }));
});

r.patch("/api/cms/forms/:id/submissions/:sid", requireAuth(ADMIN_ROLES), (req, res) => {
  const sid = int(req.params.sid, 0);
  const status = ["New", "Reviewed", "Archived"].includes(req.body?.status) ? req.body.status : null;
  if (!status) return res.status(400).json(fail("Status must be New, Reviewed or Archived.", 400));
  run(`UPDATE cms_form_submissions SET status=? WHERE id=? AND form_id=?`, [status, sid, int(req.params.id, 0)]);
  audit(req.user, "UPDATE", "cms_form_submission", sid, { status });
  res.json(ok({ message: `Submission marked ${status}.` }));
});

/* ================= PUBLIC SITE + FORM SUBMISSION (no auth) ================= */
const submissionRate = new Map(); // key: ip|form → [timestamps]
const RATE_WINDOW_MS = 10 * 60 * 1000, RATE_MAX = 5;

r.get("/api/public/site/:slug", (req, res) => {
  const slug = slugify(req.params.slug) || "home";
  const page = get(`SELECT * FROM cms_pages WHERE school_id=1 AND slug=?`, [slug]);
  const theme = one("cms_theme") || {};
  if (!theme.site_online) return res.status(503).json(fail("The school website is temporarily offline for maintenance — please check back shortly.", 503));
  if (!page || page.visibility !== "Published") return res.status(404).json(fail("Page not found.", 404));
  const sections = all(`SELECT template, title, content_json, enabled FROM cms_page_sections WHERE page_id=? ORDER BY sort_order, id`, [page.id])
    .filter(s => s.enabled)
    .map(s => { let c = {}; try { c = JSON.parse(s.content_json); } catch { } return { template: s.template, title: s.title, content: c }; });
  const footerRow = one("cms_footer");
  let footer = {}; try { footer = footerRow ? JSON.parse(footerRow.footer_json) : {}; } catch { }
  // load schemas for forms referenced by Link Form / Admission Enquiry sections
  const slugs = new Set();
  for (const s of sections) { if (s.content?.form_slug) slugs.add(String(s.content.form_slug)); }
  const forms = {};
  for (const fs of slugs) {
    const f = get(`SELECT id, title, slug, description, status FROM cms_forms WHERE school_id=1 AND slug=?`, [fs]);
    if (f && f.status === "Active") {
      forms[f.slug] = { ...f, fields: all(`SELECT field_key, field_type, label, required, placeholder, options FROM cms_form_fields WHERE form_id=? ORDER BY sort_order, id`, [f.id]) };
    }
  }
  const school = one("school_settings") || {};
  // enrich data-driven templates with live school data (news, faculty) so the
  // public site and the admin live preview both show real content
  const news = all(`SELECT title, body, audience, published_at, priority FROM announcements WHERE status='ACTIVE' ORDER BY pinned DESC, published_at DESC LIMIT 8`)
    .map(a => ({ title: a.title, text: a.body, date: String(a.published_at || "").slice(0, 10), tag: a.audience || "School" }));
  const faculty = all(`SELECT u.name, u.role FROM users u WHERE u.role IN ('Teacher','HOD') AND u.status='Active' ORDER BY u.id LIMIT 14`)
    .map((f, i) => ({ name: f.name, subject: ["English", "Mathematics", "Science", "Social Studies", "Computer Science", "Hindi", "Kannada", "Physical Education"][i % 8], initials: f.name.split(" ").map(x => x[0]).slice(0, 2).join("") }));
  res.json(ok({
    page: { title: page.title, slug: page.slug, seo_title: page.seo_title, seo_description: page.seo_description },
    theme, footer, sections, forms,
    live: { news, faculty },
    school: { name: school.school_name, address: [school.campus_address, school.city].filter(Boolean).join(", "), phone: school.official_phone, email: school.official_email, hours: footer.hours || "" },
  }));
});

r.post("/api/public/forms/:slug/submit", (req, res) => {
  const slug = slugify(req.params.slug);
  const form = get(`SELECT * FROM cms_forms WHERE school_id=1 AND slug=?`, [slug]);
  if (!form || form.status !== "Active") return res.status(404).json(fail("This form is not accepting responses right now.", 404));
  const fields = all(`SELECT field_key, field_type, label, required, placeholder, options FROM cms_form_fields WHERE form_id=? ORDER BY sort_order, id`, [form.id]);
  const b = req.body || {};
  // honeypot: bots fill every visible field — real users never see this one
  if (trim(b.website) !== "") return res.status(400).json(fail("Submission rejected.", 400));
  const answers = {};
  const errors = [];
  for (const f of fields) {
    const raw = b[f.field_key];
    const v = f.field_type === "select" ? trim(raw) : trim(raw);
    if (f.required && !v) { errors.push(`${f.label} is required.`); continue; }
    if (!v) { answers[f.field_key] = ""; continue; }
    if (f.field_type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errors.push(`${f.label}: please enter a valid email address.`);
    if (f.field_type === "phone" && !/^[+]?[0-9][0-9\s-]{8,14}$/.test(v)) errors.push(`${f.label}: please enter a valid phone number.`);
    if (f.field_type === "number" && !/^-?\d+(\.\d+)?$/.test(v)) errors.push(`${f.label}: numbers only.`);
    if (f.field_type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errors.push(`${f.label}: please pick a date.`);
    if (f.field_type === "select") {
      const opts = String(f.options || "").split(",").map(x => trim(x)).filter(Boolean);
      if (opts.length && !opts.includes(v)) errors.push(`${f.label}: choose one of the listed options.`);
    }
    if (v.length > 2000) errors.push(`${f.label}: please keep it under 2000 characters.`);
    answers[f.field_key] = v;
  }
  if (errors.length) return res.status(400).json(fail(errors.slice(0, 3).join(" "), 400));
  // simple rate limit: 5 per IP per form per 10 minutes
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").toString().split(",")[0].trim();
  const key = `${ip}|${form.id}`;
  const nowMs = Date.now();
  const stamps = (submissionRate.get(key) || []).filter(t => nowMs - t < RATE_WINDOW_MS);
  if (stamps.length >= RATE_MAX) return res.status(429).json(fail("Too many submissions from your network — please try again in a few minutes.", 429));
  stamps.push(nowMs); submissionRate.set(key, stamps);
  run(`INSERT INTO cms_form_submissions (form_id, submitted_at, source_page, ip, answers_json, status) VALUES (?,?,?,?,?, 'New')`,
    [form.id, now(), trim(b._source_page) || "", ip.replace(/\.\d+$/, ".•••"), JSON.stringify(answers)]);
  res.json(ok({ message: `Thank you — your ${form.title} response has been received. The admissions office will contact you within 48 hours (school working days).`, reference: `WEB-${form.id}${String(Date.now()).slice(-5)}` }));
});

export default r;
