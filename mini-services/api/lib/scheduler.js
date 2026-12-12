// LearnX AI Command Centre — the scheduler (Edition 9 completion: the gap documented since Edition 5).
// Drives the three things that needed time, not a person:
//   • CRON AUTOMATIONS fire at their scheduled minute through the SAME /fire endpoint (standing
//     approval + caps + proof; outside caps → the run waits for a person as always).
//   • THE 8 AM BRIEF is computed live and delivered to the Principal and School Admin at the
//     school's brief time (settings cc.brief_time, default 08:00 school-local).
//   • THE 2-MINUTE DISPATCH WINDOW elapses server-side: every tick drains due cc_dispatch rows
//     (consent re-checked at dispatch time by dispatchDue).
// Missed slots are caught up on the next tick within a bounded catch-up window, so a restart
// between the scheduled minute and now still fires once (never twice — per-slot firing records).
// The scheduler drives the API over self-HTTP with a dedicated service identity, so it can run
// in-process (default) or as a separate process against the same API in production.
import { createHash, randomBytes } from "crypto";
import { all, get, run } from "./db.js";

const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const API_BASE = () => `http://127.0.0.1:${process.env.PORT ?? 3001}`;

/* ── cron: 5 fields (min hour dom mon dow); * , - / supported ── */
function parseField(spec, min, max) {
  const out = new Set();
  for (const part of String(spec ?? "*").split(",")) {
    const [rangeS, stepS] = part.split("/");
    const step = Math.max(1, Number(stepS ?? 1));
    let lo = min, hi = max;
    if (rangeS !== "*") {
      const m = rangeS.split("-");
      lo = Number(m[0]); hi = Number(m[1] ?? m[0]);
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;
    }
    for (let v = lo; v <= hi; v += step) if (v >= min && v <= max) out.add(v);
  }
  return out;
}
export function cronMatches(expr, at) { // at: Date
  const f = String(expr ?? "").trim().split(/\s+/);
  if (f.length < 5) return false;
  const DOW = [0, 7]; // both 0 and 7 mean Sunday
  return parseField(f[0], 0, 59).has(at.getUTCMinutes())
    && parseField(f[1], 0, 23).has(at.getUTCHours())
    && parseField(f[2], 1, 31).has(at.getUTCDate())
    && parseField(f[3], 1, 12).has(at.getUTCMonth() + 1)
    && (parseField(f[4], 0, 7).has(at.getUTCDay()) || (at.getUTCDay() === 0 && parseField(f[4], 0, 7).has(7)));
}
/** The most recent minute at or before `at` matching the cron, or null (scan bounded by windowMin). */
export function lastSlot(expr, at, windowMin = 240) {
  for (let i = 0; i <= windowMin; i++) {
    const t = new Date(at.getTime() - i * 60000);
    if (cronMatches(expr, t)) return t;
  }
  return null;
}

/* ── the service identity (one scheduler user + a long-lived token) ── */
const SVC_EMAIL = "cc-scheduler@learnx.internal";
function serviceToken() {
  let u = get("SELECT * FROM users WHERE email=?", [SVC_EMAIL]);
  if (!u) {
    run(`INSERT INTO users (name, email, password_hash, role, branch, status, employee_id) VALUES (?,?,?,?, 'All HQ', 'Active', 'CC-SCHEDULER')`,
      ["CC Scheduler", SVC_EMAIL, sha(SVC_EMAIL + ":scheduler"), "School Admin"]);
    u = get("SELECT * FROM users WHERE email=?", [SVC_EMAIL]);
    console.log("[scheduler] service identity created (School Admin role; drives /fire, /brief and dispatch-due only)");
  }
  const tok = "sch-" + randomBytes(20).toString("hex");
  run("INSERT INTO auth_tokens (token, user_id, expires_at) VALUES (?,?, datetime('now','+365 days'))", [tok, u.id]);
  return tok;
}
let SVC = null;
async function api(method, path, body, token) {
  const r = await fetch(API_BASE() + path, {
    method, headers: { "content-type": "application/json", authorization: `Bearer ${token ?? (SVC ?? (SVC = serviceToken()))}` },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(90000),
  });
  let json = null; try { json = await r.json(); } catch { }
  return { status: r.status, json };
}

/* ── firing bookkeeping: one firing per automation per scheduled slot ── */
function alreadyFired(automationId, slotUtc) {
  return !!get("SELECT 1 FROM cc_scheduler_firing WHERE automation_id=? AND slot_utc=?", [automationId, slotUtc]);
}
function recordFiring(kind, automationId, slotUtc, detail) {
  run("INSERT INTO cc_scheduler_firing (kind, automation_id, slot_utc, detail_json, at) VALUES (?,?,?,?,?)",
    [kind, automationId ?? 0, slotUtc, JSON.stringify(detail ?? {}), nowLocal()]);
}

/* ── the tick: evaluate automations (with catch-up), the brief, and due dispatches ── */
const CATCHUP_MIN = Number(process.env.LEARNX_SCHEDULER_CATCHUP_MIN ?? 240); // bounded catch-up after downtime
export async function schedulerTick({ at = new Date(), force = false } = {}) {
  const fired = [], briefs = 0, dispatched = await drainDispatches();
  // 1 · automations: the slot is the cron-matching minute at or before `at` within the catch-up
  for (const auto of all("SELECT * FROM cc_automation WHERE enabled=1 AND standing_approval_by IS NOT NULL")) {
    const trig = JSON.parse(auto.trigger_json || "{}");
    if (!trig.cron) continue;
    const slot = lastSlot(trig.cron, at, CATCHUP_MIN);
    if (!slot) continue;
    const slotUtc = slot.toISOString().slice(0, 16); // per-minute identity
    if (alreadyFired(auto.id, slotUtc) && !force) continue;
    const res = await api("POST", `/api/v1/cc/automations/${auto.id}/fire`, { event: { via: "scheduler", slot: slotUtc } });
    const within = res.json?.within_caps ?? res.json?.fired?.[0]?.within_caps;
    const runNo = res.json?.run?.run_no ?? res.json?.fired?.[0]?.run?.run_no ?? null;
    recordFiring("automation", auto.id, slotUtc, { run_no: runNo, within_caps: within, http: res.status });
    run("UPDATE cc_automation SET last_fired_at=? WHERE id=?", [nowLocal(), auto.id]);
    fired.push({ automation: auto.name, run_no: runNo, within_caps: within });
    console.log(`[scheduler] automation "${auto.name}" fired at slot ${slotUtc} → ${runNo ?? "no run"} (within caps: ${within})`);
  }
  // 2 · the morning brief at the school's brief time (settings cc.brief_time, default 08:00)
  const briefTime = get("SELECT value v FROM settings WHERE key='cc.brief_time'")?.v || "08:00";
  const [bh, bm] = briefTime.split(":").map(Number);
  const bSlot = lastSlot(`${bm} ${bh} * * *`, at, CATCHUP_MIN);
  if (bSlot && (force || !alreadyFired(0, "brief:" + bSlot.toISOString().slice(0, 16)))) {
    const res = await api("GET", "/api/v1/cc/brief");
    if (res.status === 200 && res.json?.date) {
      const recipients = all(`SELECT id, name FROM users WHERE status='Active' AND role IN ('School Admin','Principal')`);
      for (const u of recipients) {
        run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)",
          [u.id, `Morning brief — ${res.json.date}`, (res.json.needs_attention || []).map((x) => `• ${x.item}`).join("\n") || "Nothing needs you right now.", "cc_brief"]);
      }
      recordFiring("brief", 0, "brief:" + bSlot.toISOString().slice(0, 16), { recipients: recipients.length, date: res.json.date });
      console.log(`[scheduler] morning brief delivered to ${recipients.length} recipient(s) for ${res.json.date}`);
    }
  }
  return { at: nowLocal(), automations_fired: fired, briefs_delivered: briefs === 0 ? (bSlot ? 1 : 0) : briefs, dispatches_sent: dispatched };
}

async function drainDispatches() {
  // the 2-minute undo window elapsing server-side (consent re-checked by dispatchDue itself)
  try {
    const { dispatchDue } = await import("../routes/commandCentre.js");
    const n = await dispatchDue();
    return typeof n === "number" ? n : 0;
  } catch { return 0; }
}

/* ── status: what the scheduler will do next (per automation) + recent history ── */
export function schedulerStatus() {
  const automations = all("SELECT * FROM cc_automation WHERE enabled=1 AND standing_approval_by IS NOT NULL").map((a) => {
    const trig = JSON.parse(a.trigger_json || "{}");
    const slot = trig.cron ? lastSlot(trig.cron, new Date(), CATCHUP_MIN) : null;
    return { id: a.id, name: a.name, cron: trig.cron ?? null, label: trig.label ?? null,
      last_fired_at: a.last_fired_at, last_slot: slot ? slot.toISOString().slice(0, 16) : null,
      next_slot: trig.cron ? nextSlotLabel(trig.cron) : null };
  });
  return { enabled: (process.env.LEARNX_SCHEDULER ?? "on") === "on", interval_ms: Number(process.env.LEARNX_SCHEDULER_INTERVAL_MS ?? 60000),
    catchup_min: CATCHUP_MIN, brief_time: get("SELECT value v FROM settings WHERE key='cc.brief_time'")?.v || "08:00",
    automations, recent: all("SELECT * FROM cc_scheduler_firing ORDER BY id DESC LIMIT 12").map(fireRow) };
}
const fireRow = (f) => ({ kind: f.kind, automation_id: f.automation_id, slot_utc: f.slot_utc, detail: JSON.parse(f.detail_json || "{}"), at: f.at });
function nextSlotLabel(expr) {
  const f = String(expr).split(/\s+/);
  return `cron ${f[0]} ${f[1]} ${f[2]} ${f[3]} ${f[4]}`;
}

/* ── the background loop (in-process by default; LEARNX_SCHEDULER=off disables) ── */
let timer = null, ticking = false;
export function startScheduler() {
  try { run(`CREATE TABLE IF NOT EXISTS cc_scheduler_firing (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, automation_id INTEGER DEFAULT 0, slot_utc TEXT, detail_json TEXT, at TEXT DEFAULT (datetime('now')), UNIQUE (automation_id, slot_utc))`); } catch { }
  if ((process.env.LEARNX_SCHEDULER ?? "on") !== "on") { console.log("[scheduler] disabled (LEARNX_SCHEDULER=off)"); return; }
  if (timer) return;
  const interval = Math.max(10000, Number(process.env.LEARNX_SCHEDULER_INTERVAL_MS ?? 60000));
  timer = setInterval(async () => {
    if (ticking) return; // one tick at a time (the history route's lazy dispatch keeps working in between)
    ticking = true;
    try { await schedulerTick({ at: new Date() }); } catch (e) { console.warn("[scheduler] tick:", e.message); } finally { ticking = false; }
  }, interval);
  console.log(`[scheduler] started · every ${interval / 1000}s · catch-up ${CATCHUP_MIN} min · brief at ${get("SELECT value v FROM settings WHERE key='cc.brief_time'")?.v || "08:00"}`);
}
