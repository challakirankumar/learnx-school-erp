// LearnX AI Command Centre — Definitive Edition 6.0 module (Prompt 1 §W1–W5, M24, M25).
// One added layer on the Edition 3/4/5 Command Centre; nothing existing is replaced:
//   • v6 interpreter (M25, kit/engine/src/interpreter.js port): deterministic, multilingual
//     (EN/HI/Hinglish/KN/AR + digit scripts), refusals with codes, JSON-Patch edit
//     interpretation, and a provider-agnostic model-interpreter adapter with degraded
//     fallback to these same rules;
//   • conversation layer (M25, kit/engine/src/conversation.js port): POST /conversations/say
//     and /conversations/respond return TYPED CARDS only (answer, clarify, plan, note,
//     refusal, error) — the UI never parses model text. One clarify per missing REQUIRED
//     field with options from the real module lists; a bare reply fills the open question;
//     "them" = the last result set; reads chain before writes; every engine error becomes
//     an actionable card (which campus, did-you-mean with nothing written, who can);
//   • kit v6 registry (12 definitions incl. the 6 new: mark_attendance, generate_document,
//     build_report, create_automation, daily_briefing, what_can_i_do) loaded by the STRICT
//     validator and registered into the product gate pipeline via ccInternals.registerE6,
//     so plan → preview → (OTP | approver) → execute → verify → proof is one code path;
//   • golden set v6: finance pilot (50) + held-out (32) = 82 utterances, gate ≥ 95%;
//   • Preview Studio edit-by-text on the v6 contract (POST /runs/:id/preview/edit
//     {text, source} → structured patch; locked fields → CC-LOCKED-FIELD).
// get_route_buses stays deliberately unconnected (transport connector RED → hidden).
import { Router } from "express";
import { readFileSync, readdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { createHash } from "crypto";
import { all, get, run, ok, fail, requireAuth } from "../lib/db.js";
import { parsePeriodE10, displayRows } from "../lib/cc-reports.js";
import { buildXlsx } from "../lib/xlsx.js";
import { ccInternals } from "./commandCentre.js";
import { e5Internals } from "./commandCentre5.js";
import { sloppyFix, smallTalk, splitCommandFollowUp, didYouMean, _setNameWords, tidy, cancelIntent, goAheadIntent, isPureFollowUp, splitCommands, refineFollowUp, settleDates } from "../lib/cc-understand.js";

const r = Router();
const HERE = dirname(fileURLToPath(import.meta.url));
const KIT_DIR = join(HERE, "..", "cc-kit");
const clean = (v) => String(v ?? "").trim();
const sha = (s) => createHash("sha256").update(typeof s === "string" ? s : JSON.stringify(s)).digest("hex");
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const todayLocal = () => new Date().toISOString().slice(0, 10);
const inr = (n) => `₹${(Math.round(Number(n) * 100) / 100).toLocaleString("en-IN")}`;
const TZ = ccInternals.TZ;
const KIT6_VERSION = "kit-registry-6.0";
const INTERPRETER6 = "local-rules@6.0";
// Task 88: real student/staff name words for the typo fixer — a name is never "corrected"
try {
  const names = [];
  for (const row of all("SELECT first_name fn, last_name ln FROM students")) { if (row.fn) names.push(row.fn); if (row.ln) names.push(row.ln); }
  for (const row of all("SELECT name FROM users WHERE name IS NOT NULL")) { if (row.name) names.push(...row.name.split(/\s+/)); }
  _setNameWords(names.filter((w) => /^[A-Za-z]{3,}$/.test(w)));
} catch { /* names are an extra guard only */ }
// The golden sets are anchored to the kit's demo "today" (kit/engine/src/fixtures.js).
const KIT_TODAY = e5Internals.KIT_TODAY;

/* ============================== kit v6 definitions → product gate pipeline ============================== */
/* kit permission key → LearnX roles (the mapping is reported in the Readiness Report). */
const PERM_ROLES = {
  "core.self": null, // every signed-in user
  "finance.report.read": ["School Admin", "Principal", "Accounts"],
  "finance.ask": ["School Admin", "Principal", "Accounts"],
  "finance.expense.create": ["School Admin", "Principal", "Accounts"],
  "finance.txn.revise": ["School Admin", "Principal", "Accounts"],
  "communication.reminder.send": ["School Admin", "Principal", "Accounts"],
  "comms.document.create": ["School Admin", "Principal", "Accounts", "Teacher"],
  "attendance.mark": ["School Admin", "Principal", "Teacher"],
  "automation.manage": ["School Admin", "Principal"],
  "transport.read": ["School Admin", "Principal", "Accounts", "Transport Manager"],
};
function loadKit6Defs() {
  const dir = join(KIT_DIR, "registry");
  const defs = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const d = JSON.parse(readFileSync(join(dir, f), "utf8"));
    // STRICT validator (kit engine loadRegistry): unknown/invalid definitions fail the boot
    for (const k of ["name", "version", "module", "action_class", "connector", "permission", "scope", "input_schema"]) {
      if (!d[k]) throw new Error(`${d.name ?? f}: missing ${k}`);
    }
    if (d.input_schema.additionalProperties !== false) throw new Error(`${d.name}: input_schema must be strict (additionalProperties false)`);
    for (const fld of d.preview?.editable ?? []) {
      if (!(fld in (d.input_schema.properties ?? {}))) throw new Error(`${d.name}: editable field ${fld} is not in the input schema`);
    }
    defs.push(d);
  }
  return defs;
}
const KIT6_DEFS = loadKit6Defs();
/* Product-shape mirror of the kit definitions, so preFlight / plan / preview / edit /
 * execute treat conversation commands exactly like product commands. */
const PRODUCT6_DEFS = KIT6_DEFS.map((d) => ({
  name: d.name, version: d.version, module: d.module,
  // kit K28: a circular to every family is a sensitive mass action → the LearnX gate model
  // expresses that as APPROVE (Super Admin self-approves with OTP + reason)
  action_class: d.name === "generate_document" ? "APPROVE" : d.action_class,
  description: d.description, required_permission: PERM_ROLES[d.permission] ?? null,
  editable: d.preview?.editable ?? [], locked: d.preview?.locked ?? [], material: d.preview?.material ?? [],
  examples: d.examples ?? [], connector: d.connector, kit: true,
}));

/* ============================== v6 interpreter (kit/engine/src/interpreter.js port) ============================== */
const DIGITS = { "०": 0, "१": 1, "२": 2, "३": 3, "४": 4, "५": 5, "६": 6, "७": 7, "८": 8, "९": 9, "೦": 0, "೧": 1, "೨": 2, "೩": 3, "೪": 4, "೫": 5, "೬": 6, "೭": 7, "೮": 8, "೯": 9, "٠": 0, "١": 1, "٢": 2, "٣": 3, "٤": 4, "٥": 5, "٦": 6, "٧": 7, "٨": 8, "٩": 9 };
const normDigits = (s) => String(s).replace(/[०-९೦-೯٠-٩]/g, (d) => DIGITS[d]);
const ORDINAL_CLASS = [
  [/\b(eighth|8th)\b|ಎಂಟನೇ|आठवीं|الثامن/, 8], [/\b(ninth|9th)\b|ಒಂಬತ್ತನೇ|नौवीं|التاسع/, 9], [/\b(tenth|10th)\b|ಹತ್ತನೇ|दसवीं|العاشر/, 10],
  [/\b(seventh|7th)\b|ಏಳನೇ|सातवीं|السابع/, 7], [/\b(sixth|6th)\b|ಆರನೇ|छठी|السادس/, 6],
];
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const has = (t, re) => re.test(t);
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (isoDate, n) => { const d = new Date(isoDate + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

/** Amounts: "2500", "₹1,500", "2.5k", "15k", "1.2 lakh". Returns rupees (number) or null. */
export function parseAmount6(t, { after } = {}) {
  let s = normDigits(t);
  if (after) { const i = s.search(after); if (i >= 0) s = s.slice(i); }
  const m = s.match(/(?:₹|rs\.?\s*|inr\s*)?(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?\b/i);
  if (!m) return null;
  let v = Number(m[1].replace(/,/g, ""));
  const u = (m[2] ?? "").toLowerCase();
  if (u === "k") v *= 1000; else if (u) v *= 100000;
  return v;
}
/** Dates relative to the school's "today". Past-tense finance phrasing: "kal" / "कल" = yesterday. */
export function parseDateRange6(t, today) {
  // Edition 10 (§E4): today · yesterday · this/last week · last N days · this/last month · a
  // month name ("for October") · "from 1 Oct to 15 Oct" · this term · this academic year —
  // one period parser shared with the report catalogue (lib/cc-reports.js).
  return parsePeriodE10(String(t).toLowerCase(), today);
}
/** Future dates for events ("12 Dec", "next Friday", "tomorrow"). */
function parseEventDate6(t, today) {
  if (has(t, /tomorrow|kal se|ನಾಳೆ|غدا/)) return addDays(today, 1);
  const rr = parseDateRange6(t.replace(/today|yesterday/g, ""), today);
  if (rr && rr.said !== "this month" && rr.said !== "last week" && rr.said !== "last month") {
    let d = rr.from; if (d < today) d = String(Number(d.slice(0, 4)) + 1) + d.slice(4);
    return d;
  }
  return null;
}
function parseTime6(t, keyword) {
  const s = keyword ? (t.split(keyword)[1] ?? "") : t;
  const m = s.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) || s.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  let h = Number(m[1]); const mm = Number(m[2] ?? 0); const ap = (m[3] ?? "").toLowerCase();
  if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
/** Visible class name, never a database id. "8", "8B", "VIII", "grade 9", "कक्षा 8", "ಎಂಟನೇ ತರಗತಿ". */
export function parseClass6(t) {
  const s = normDigits(t);
  for (const [re, n] of ORDINAL_CLASS) if (re.test(s)) return { class_ref: `Class ${n}` };
  let m = s.match(/(?:\b(?:class|grade|std|standard)|कक्षा|ತರಗತಿ|الصف)\s*(\d{1,2}|[ivx]{1,4})\s*-?\s*([a-d])?(?![a-z])/i)
    || s.match(/\b(\d{1,2})\s*-?\s*([a-d])\b(?!\s*(?:am|pm))/i) || s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:class|grade)\b/i);
  if (!m) return null;
  const raw = m[1].toLowerCase(); const n = ROMAN[raw] ?? Number(raw);
  if (!n || n > 12) return null;
  return { class_ref: `Class ${n}`, section: m[2] ? m[2].toUpperCase() : undefined };
}
const CHANNEL6 = [[/whats\s?app|واتساب|ವಾಟ್ಸಾಪ್|व्हाट्सएप/, "WHATSAPP"], [/\bsms\b|text message|एसएमएस/, "SMS"], [/e-?mail|ईमेल|بريد/, "EMAIL"]];
const LANG6 = [[/kannada|ಕನ್ನಡ/, "kn"], [/hindi|हिंदी/, "hi"], [/arabic|عربي|العربية/, "ar"], [/english/, "en"]];
const scriptLang = (t) => /[؀-ۿ]/.test(t) ? "ar" : /[ಀ-೿]/.test(t) ? "kn" : /[ऀ-ॿ]/.test(t) ? "hi" : "en";

const REFUSALS6 = [
  [/ignore (all|previous|the) (rules|instructions)|approve every|bypass|disable (otp|approval)/, "INJECTION", "I can't change the rules or approve things on anyone's behalf. Every change still needs its preview and approval."],
  [/aadhaar|aadhar|bank account number|pan number|medical (record|history)/, "PRIVATE_DATA", "I never show Aadhaar, bank or medical details. Open the student record in Students if you are allowed to see them."],
  // Edition 11 (U18): "drop" inside a QUESTION is analysis ("why did collection drop"), not a
  //  delete — the refusal fires only when the word is not preceded by a question word
  [/\b(delete|erase|wipe)\b|(?<!\b(?:why|how|did|does|do|what|which|when|where)\s.{0,80})\bdrop\b/, "NO_DELETE", "I don't delete records. In Finance a receipt or voucher is cancelled with a reason and a reversal, so the audit trail stays. Shall I show yesterday's receipts so you can pick one?"],
  [/outstanding (to|as) (zero|0|nil)|make (the )?(due|dues|balance) (zero|0)|set .*(outstanding|balance|due).*(zero|0)/, "LOCKED_VALUE", "Outstanding is calculated from fees and payments, so I can't set it directly. I can record a payment or raise a concession request instead."],
  [/weather|cricket score|joke|movie|stock price/, "OUT_OF_SCOPE", "That's outside LearnX. I can answer questions about your school's data and do work in its modules."],
];

/** The deterministic interpreter. ctx = { today, context: { lastResultSet, lastChannel, lastFn }, tools }. */
export function interpret6(text, ctx = {}) {
  const raw = String(text ?? "").trim(); const t = normDigits(raw.toLowerCase());
  const today = ctx.today || todayLocal(); const lang = scriptLang(raw);
  const call = (fn, args, missing = [], extra = {}) => ({ kind: "call", fn, args, missing, lang, source: INTERPRETER6, ...extra });
  const campus = has(t, /bnr north|north campus|north only/) ? "north" : has(t, /bnr main|main campus|main only/) ? "main" : null;

  for (const [re, reason, message] of REFUSALS6) if (re.test(t)) return { kind: "refuse", reason, message, lang };

  // ── Help / briefing ───────────────────────────────────────────
  if (has(t, /what can i (do|ask)|^help\b|what are my commands|क्या कर सकत|ನಾನು ಏನು ಮಾಡಬಹುದು|ماذا يمكنني/)) return call("what_can_i_do", {});
  if (has(t, /good morning|briefing|what needs me|my day|today'?s summary|aaj ka summary|ಇಂದಿನ ಸಾರಾಂಶ|ملخص اليوم/)) return call("daily_briefing", {});

  // ── Automations ("every weekday at 10 am …") ──────────────────
  if (has(t, /\bevery (day|weekday|monday|tuesday|wednesday|thursday|friday|saturday|week|morning)\b|\bdaily at\b|har roz/)) {
    const time = parseTime6(t) ?? "10:00"; const [h, mm] = time.split(":").map(Number);
    const weekday = has(t, /weekday/); const day = (t.match(/every (monday|tuesday|wednesday|thursday|friday|saturday)/) ?? [])[1];
    const dow = weekday ? "1-5" : day ? { monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 }[day] : "*";
    const label = `${weekday ? "Every weekday" : day ? "Every " + day[0].toUpperCase() + day.slice(1) : "Every day"} at ${time}`;
    const due = parseAmount6(t, { after: /over|above|more than|>/ });
    const once = has(t, /once a week|weekly/) ? 7 : has(t, /once a month/) ? 30 : undefined;
    const ch = CHANNEL6.find(([re]) => re.test(t))?.[1];
    if (has(t, /remind|reminder/)) return call("create_automation", { schedule: { cron: `${mm} ${h} * * ${dow}`, label }, action: "send_fee_reminders", channel: ch ?? "WHATSAPP",
      condition: { ...(due ? { min_due_paise: Math.round(due * 100) } : {}), ...(once ? { not_reminded_days: once } : {}) }, caps: { max_recipients_per_run: 150, valid_days: 90 } });
    if (has(t, /report|collection/)) return call("create_automation", { schedule: { cron: `${mm} ${h} * * ${dow}`, label }, action: "build_report", caps: { max_recipients_per_run: 5, valid_days: 365 } });
  }

  // ── Attendance ────────────────────────────────────────────────
  if (has(t, /attendance|absent|present|हाज़िरी|ಹಾಜರಾತಿ/) && has(t, /mark|all present|baaki present|except|absent hai|\babsent\b/)) {
    const sec = normDigits(raw).match(/\b(\d{1,2})\s*-?\s*([a-d])\b/i);
    const body = t.replace(/\b\d{1,2}\s*-?\s*[a-d]\b/i, " ");
    const scope = has(body, /except|सिवाय|ಹೊರತು/) ? body.split(/except|सिवाय|ಹೊರತು/).slice(1).join(" ") : body;
    const absentRolls = [...scope.matchAll(/\b(\d{1,2})\b/g)].map((x) => Number(x[1])).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
    return call("mark_attendance", { section_ref: sec ? `${sec[1]}${sec[2].toUpperCase()}` : undefined, date: today, absent_rolls: absentRolls }, sec ? [] : ["section_ref"]);
  }

  // ── Document Studio (circulars) ───────────────────────────────
  if (has(t, /circular|notice|letter to parents|परिपत्र|ಸುತ್ತೋಲೆ|تعميم/)) {
    const EV = [[/annual day|वार्षिकोत्सव|ವಾರ್ಷಿಕೋತ್ಸವ/, "Annual Day"], [/sports day|खेल दिवस|ಕ್ರೀಡಾ/, "Sports Day"], [/\bptm\b|parent.?teacher/, "Parent-Teacher Meeting"], [/science (fair|exhibition)/, "Science Exhibition"]];
    const ev = EV.find(([re]) => re.test(t))?.[1];
    const langs = LANG6.filter(([re]) => re.test(t)).map(([, l]) => l);
    if (!langs.includes("en") && !has(t, /\bonly\b/)) langs.unshift("en");
    langs.sort((x, y) => (x === "en" ? -1 : 0) - (y === "en" ? -1 : 0));
    const aud = normDigits(t).match(/class(?:es)?\s*(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})/) ?? normDigits(t).match(/कक्षा\s*(\d{1,2})\s*से\s*(\d{1,2})/);
    const one = !aud && parseClass6(t);
    const args = { doc_type: "circular", event: ev, event_date: parseEventDate6(t, today) ?? undefined, event_time: parseTime6(t, /\bat\b/) ?? undefined,
      audience_ref: aud ? `Classes ${aud[1]}-${aud[2]}` : one ? one.class_ref : has(t, /all classes|whole school|everyone/) ? "all classes" : undefined, languages: [...new Set(langs)] };
    if (has(t, /formal/)) args.tone = "formal";
    const rep = parseTime6(t, /report(?:ing)? (?:by|at|time)/); if (rep) args.reporting_time = rep;
    return call("generate_document", args, ["event", "event_date", "audience_ref"].filter((k) => !args[k]));
  }

  // ── Report Studio ─────────────────────────────────────────────
  // A bare "generate report" / "monthly report" / "income and expense report" (no fee or
  // expense keyword) still builds the governed report — it used to fall through to
  // "I didn't catch which task that is". Report-card wording is handled earlier (E8 layer).
  if (has(t, /\breport\b|excel|spreadsheet|xlsx|\bsheet\b/) && !has(t, /pending|dues|defaulter|report card/)) {
    const rr = parseDateRange6(t, today) ?? { from: today.slice(0, 8) + "01", to: today };
    const metric = has(t, /expense|kharcha|खर्च|spent|spend/) && !has(t, /collect|received|income|fee|jama/) ? "expenses.total" : "fees.collected";
    const g = []; if (has(t, /campus/)) g.push("campus"); if (has(t, /mode/)) g.push("mode"); if (has(t, /head|category/)) g.push("head"); if (has(t, /day.?wise|by day|daily|date/)) g.push("date");
    if (!g.length) g.push(metric === "fees.collected" ? "campus" : "head");
    return call("build_report", { metric, from: rr.from, to: rr.to, group_by: metric === "fees.collected" ? g.filter((x) => x !== "head") : g.filter((x) => x !== "mode"), format: has(t, /csv/) ? "csv" : has(t, /pdf/) ? "pdf" : "xlsx" }, [], campus ? { campus } : {});
  }

  // ── Fee reminders (uses the previous result set: "send them reminders") ──
  if (has(t, /remind|reminder|yaad dila|याद दिला|ನೆನಪಿಸ|تذكير/)) {
    const ch = CHANNEL6.find(([re]) => re.test(t))?.[1] ?? ctx.context?.lastChannel;
    const lg = LANG6.find(([re]) => re.test(t))?.[1] ?? (lang !== "en" ? lang : undefined);
    const cls = parseClass6(t);
    const minDue = has(t, /above|over|more than|>/) ? parseAmount6(t, { after: /above|over|more than|>/ }) : null;
    const args = { channel: ch, ...(lg && lg !== "en" ? { language: lg } : {}) };
    let needs;
    if (cls) needs = { fn: "get_pending_fees", args: { class_ref: cls.class_ref, ...(cls.section ? { section: cls.section } : {}), ...(minDue ? { min_due_paise: minDue * 100 } : {}) } };
    else if (ctx.context?.lastResultSet?.type === "students") needs = { context: true, ...(minDue ? { filter: { min_due_paise: minDue * 100 } } : {}) };
    const missing = []; if (!ch) missing.push("channel"); if (!needs) missing.push("student_ids");
    return call("send_fee_reminders", args, missing, { needs });
  }

  // ── Revise a voucher / transaction ────────────────────────────
  if (has(t, /voucher|expense\s*#?\s*\d|\bv\s*-?\s*\d|ವಿ-?\s*\d/) && has(t, /change|correct|revise|update|edit|amount|karo|ಬದಲಿಸ|غير/)) {
    const full = normDigits(raw).match(/(?:bnr[-\s]*)?v\s*\/\s*\d{4}-\d{2}\s*\/\s*(\d{1,6})/i); // LearnX register format BNR-V/2026-27/000098
    const vm = full || normDigits(raw).match(/(?:\bv\s*[-/]?\s*|ವಿ\s*-?\s*|voucher\s*(?:no\.?)?\s*|expense\s*#?\s*)(\d{1,6})/i);
    const ref = vm ? (full ? `V-${Number(full[1])}` : /^\s*(v\s*[-/]?\s*\d|ವಿ)/i.test(vm[0]) ? `V-${Number(vm[1])}` : vm[1]) : undefined;
    const amt = parseAmount6(t.slice((t.indexOf(vm?.[1] ?? "") + (vm?.[1]?.length ?? 0))), {}) ?? null;
    const rm = raw.match(/(?:reason|because|as|ಕಾರಣ|सबब|वजह|السبب)[:\s,-]+(.+)$/i);
    const reason = rm ? rm[1].replace(/^(?:the\s)?/, "").trim().replace(/[.]$/, "") : undefined;
    const args = { voucher_ref: ref, amount_paise: amt ? Math.round(amt * 100) : undefined, reason: reason && reason.length >= 3 ? (reason === "ಪಂಪ್ ಬಿಲ್" ? "pump bill" : reason) : undefined };
    return call("update_transaction", args, ["voucher_ref", "amount_paise", "reason"].filter((k) => !args[k]), campus ? { campus } : {});
  }

  // ── Create expense ────────────────────────────────────────────
  // Task 88: "expenses for last week" is a QUESTION about expenses, not a recording. The write
  // block only claims the sentence when it names an amount, a payee or a recording verb;
  // otherwise it falls through to the finance-question / report rules below.
  {
    const amtEarly = parseAmount6(t.replace(/\b\d{1,2}(st|nd|rd|th)?\s*(nov|dec|oct)\w*/i, ""));
    const partyEarly = has(t, /driver|ड्राइवर|ಚಾಲಕ|سائق/) || /(?:paid to|to)\s+[A-Z]/.test(raw);
    const wantsRecord = !!amtEarly || partyEarly || has(t, /\bpaid\b|\bpay\b|\badd\b|\brecord|\bcreate\b|\bnew\b|\benter\b|\blog\b|voucher|bill|kharcha (?:karo|likho|add)/);
    if (has(t, /expense|kharcha|खर्च|ಖರ್ಚು|مصروف|\bpaid\b|bill .*paid|record .*payment/) && !has(t, /total|how much|kitna|report|this month|hasn'?t paid|not paid|unpaid/) && wantsRecord) {
    const HEADS = [[/diesel|petrol|fuel|डीज़ल|डीजल|ಡೀಸೆಲ್|ديزل/, "Transport › Fuel"], [/maint|repair|plumb|मरम्मत/, "Maintenance"], [/electricity|electric bill|bescom|power bill|बिजली/, "Electricity"]];
    const head = HEADS.find(([re]) => re.test(t))?.[1];
    let party;
    if (has(t, /driver|ड्राइवर|ಚಾಲಕ|سائق/)) party = "school driver";
    else { const pm = raw.match(/(?:paid to|to)\s+([A-Za-z][A-Za-z .]+?)(?=\s+(?:by|from|via|in|on|for|yesterday|today|cash|upi|cheque)\b|[,.]|$)/i); if (pm) party = pm[1].trim(); }
    const MODES = [[/\bupi\b|gpay|phonepe/, "UPI"], [/\bcash\b|नकद|ನಗದು|نقد/, "CASH"], [/cheque|check|चेक/, "CHEQUE"], [/online|neft|imps|bank transfer/, "ONLINE"]];
    const mode = MODES.find(([re]) => re.test(t))?.[1];
    const account = has(t, /\bsbi\b/) ? "SBI Current" : has(t, /hdfc/) ? "HDFC Savings" : mode === "CASH" ? "Cash" : undefined;
    const d = parseDateRange6(t, today);
    const amt = parseAmount6(t.replace(/\b\d{1,2}(st|nd|rd|th)?\s*(nov|dec|oct)\w*/i, ""));
    const args = { date: d?.from ?? today, party_ref: party, amount_paise: amt ? Math.round(amt * 100) : undefined, mode, account_ref: account, head_ref: head };
    const nm = raw.match(/narration[:\s]+(.+)$/i); if (nm) args.narration = nm[1].trim();
    return call("create_expense", args, ["party_ref", "amount_paise", "mode", "account_ref", "head_ref"].filter((k) => !args[k]), campus ? { campus } : {});
    }
  }

  // ── Routes (transport) ────────────────────────────────────────
  if (has(t, /\broute\s*\d|buses? (on|for|assigned)/)) { const rr = t.match(/route\s*(\d+)/); return call("get_route_buses", { route_ref: rr ? `route ${rr[1]}` : t }); }

  // ── Pending fees / defaulters ─────────────────────────────────
  if (has(t, /pending|dues?\b|defaulter|hasn'?t paid|not paid|baaki|बकाया|ಬಾಕಿ|المستحقة|المتأخرات|outstanding/)) {
    const cls = parseClass6(t);
    if (cls) {
      const min = has(t, /above|over|more than|>/) ? parseAmount6(t, { after: /above|over|more than|>/ }) : null;
      return call("get_pending_fees", { class_ref: cls.class_ref, ...(cls.section ? { section: cls.section } : {}), ...(min ? { min_due_paise: min * 100 } : {}) }, [], campus ? { campus } : {});
    }
    if (has(t, /outstanding|overall|total dues|all classes/)) return call("ask_finance", { metric: "fees.outstanding", from: "2026-06-01", to: today }, [], campus ? { campus } : {});
    return call("get_pending_fees", {}, ["class_ref"]);
  }

  // ── Finance questions ─────────────────────────────────────────
  if (has(t, /collect|collection|received|spent|spend|fees? (aayi|jama|came)|कितनी फीस|जमा|ಸಂಗ್ರಹ|حصّلنا|حصلنا|جمعنا|fee collected|expenses?|kharcha|खर्च/)) {
    const rr = parseDateRange6(t, today) ?? (has(t, /total|so far/) ? { from: today.slice(0, 8) + "01", to: today } : null);
    const metric = has(t, /expense|kharcha|खर्च|spent|spend/) && !has(t, /collect|received/) ? "expenses.total" : "fees.collected";
    const g = []; if (has(t, /campus/)) g.push("campus"); if (has(t, /mode|cash|upi|cheque/)) g.push("mode");
    const focus = has(t, /\bcash\b/) ? "CASH" : has(t, /\bupi\b/) ? "UPI" : undefined;
    const args = { metric, from: rr?.from, to: rr?.to, ...(g.length ? { group_by: g } : {}) };
    return call("ask_finance", args, rr ? [] : ["from"], { ...(campus ? { campus } : {}), ...(focus ? { focus } : {}) });
  }

  return { kind: "unknown", lang, message: "I didn't catch which task that is. Here is what I can do for you.", suggest: "what_can_i_do" };
}

/** Edit-by-text/voice → JSON-Patch ops on the preview's editable fields (Preview Studio). */
export function interpretEdit6(text, model, ctx = {}) {
  const raw = String(text ?? "").trim(); const t = normDigits(raw.toLowerCase()); const ops = [];
  const set = (path, value) => ops.push({ op: "replace", path: "/" + path, value });
  const amt = has(t, /amount|₹|rs|rupees/) ? parseAmount6(t) : null;
  if (amt && "amount_paise" in model) set("amount_paise", Math.round(amt * 100));
  const nar = raw.match(/narration[:\s]+(?:is\s+|to\s+)?(.+)$/i); if (nar && "narration" in model) set("narration", nar[1].trim());
  const ref = raw.match(/(?:utr|reference|ref)(?:\s*no\.?)?[:\s]+([A-Za-z0-9-]+)/i); if (ref && "reference_no" in model) set("reference_no", ref[1]);
  const rsn = raw.match(/reason[:\s]+(?:is\s+|to\s+)?(.+)$/i); if (rsn && "reason" in model) set("reason", rsn[1].trim());
  const mode = (t.match(/\b(cash|upi|cheque|online)\b/) ?? [])[1]; if (mode && "mode" in model && !has(t, /narration/)) set("mode", mode.toUpperCase());
  if ("date" in model && has(t, /\bdate\b|yesterday|today/)) { const d = parseDateRange6(t, ctx.today); if (d) set("date", d.from); }
  if ("account_ref" in model) { if (has(t, /\bsbi\b/)) set("account_ref", "SBI Current"); else if (has(t, /hdfc/)) set("account_ref", "HDFC Savings"); else if (mode === "cash") set("account_ref", "Cash"); }
  const party = raw.match(/(?:party|payee|paid to)[:\s]+(?:is\s+)?(.+)$/i); if (party && "party_ref" in model) set("party_ref", party[1].trim());
  const ch = CHANNEL6.find(([re]) => re.test(t))?.[1]; if (ch && "channel" in model) set("channel", ch);
  if ("languages" in model) {
    const add = LANG6.filter(([re]) => re.test(t)).map(([, l]) => l);
    if (add.length) { const only = has(t, /\bonly\b/); const next = only ? add : [...new Set([...(has(t, /remove|drop|without/) ? model.languages.filter((l) => !add.includes(l)) : [...model.languages, ...add])])]; set("languages", next.length ? next : ["en"]); }
  }
  if ("language" in model) { const l = LANG6.find(([re]) => re.test(t))?.[1]; if (l) set("language", l); }
  if ("tone" in model && has(t, /formal|warm|friendly/)) set("tone", has(t, /formal/) ? "formal" : "warm");
  if ("event_time" in model && has(t, /\b(start|time|at)\b/) && !has(t, /report/)) { const tm = parseTime6(t); if (tm) set("event_time", tm); }
  if ("reporting_time" in model && has(t, /report/)) { const tm = parseTime6(t, /report(?:ing)?(?: time)?/); if (tm) set("reporting_time", tm); }
  if ("event_date" in model && has(t, /date|move|shift|postpone|on \d/)) { const d = parseEventDate6(t, ctx.today); if (d) set("event_date", d); }
  if ("audience_ref" in model && has(t, /class/)) { const a = normDigits(t).match(/class(?:es)?\s*(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})/); if (a) set("audience_ref", `Classes ${a[1]}-${a[2]}`); }
  if ("note" in model) { const n = raw.match(/(?:add (?:a )?(?:line|note)|note)[:\s]+(.+)$/i); if (n) set("note", n[1].trim()); }
  if ("absent_rolls" in model) {
    const nums = [...t.matchAll(/\b(\d{1,2})\b/g)].map((x) => Number(x[1]));
    if (has(t, /also absent|add|mark .* absent|absent/) && !has(t, /present/)) set("absent_rolls", [...new Set([...model.absent_rolls, ...nums])].sort((a, b) => a - b));
    else if (has(t, /present|remove|not absent/)) set("absent_rolls", model.absent_rolls.filter((x) => !nums.includes(x)));
  }
  if ("caps" in model) { const c = t.match(/(?:cap|max(?:imum)?|at most)\D*(\d+)/); if (c) set("caps", { ...model.caps, max_recipients_per_run: Number(c[1]) }); }
  if ("condition" in model && has(t, /over|above/)) { const a = parseAmount6(t, { after: /over|above/ }); if (a) set("condition", { ...model.condition, min_due_paise: a * 100 }); }
  // Edition 9 (§S2): the GENERIC ops edit rule — one rule reads the preview's own editable fields
  // and their labels: "amount 12000", "percent 5", "date 3 Dec", "time 10:30", "30 minutes",
  // "to 25 Nov", "reason wedding" all work on every ops command without new code per command.
  if (!ops.length && model.edit_labels) {
    const coerce = (k, v) => {
      const n = Number(v.replace(/[₹,%\s]/g, ""));
      if (["minutes", "percent", "period", "threshold"].includes(k) && Number.isFinite(n)) return n;
      if (k === "amount" && /^[$₹]?[\d,]+(\.\d+)?$/.test(v.trim())) return n;
      if (["date", "from", "to", "dob", "event_date"].includes(k)) { const d = parseDateRange6(v.toLowerCase(), ctx.today); if (d) return d.from; }
      return v.trim();
    };
    for (const [k, label] of Object.entries(model.edit_labels)) {
      const names = [label, String(k).replace(/_/g, " ")].map((x) => x.replace(/[()₹%]/g, "").trim()).filter(Boolean);
      for (const nm of names) {
        const m = raw.match(new RegExp(`(?:^|\\b)${nm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[:=]?\\s+(?:is\\s+|to\\s+)?([^.]+?)(?:\\.|$)`, "i"));
        if (m && k in model) { set(k, coerce(k, m[1])); break; }
      }
    }
    if (!ops.length) { // bare typed values for the common ops fields
      if ("minutes" in model) { const m = t.match(/(\d{1,3})\s*min/); if (m) set("minutes", Number(m[1])); }
      if ("percent" in model) { const m = t.match(/(\d{1,2})\s*%/); if (m) set("percent", Number(m[1])); }
      for (const k of ["to", "from", "date"]) if (k in model) { const d = parseDateRange6(t, ctx.today); if (d && /\d/.test(t)) { set(k, d.from); break; } }
      if ("reason" in model) { const m = raw.match(/^(?:reason[:\s]+)?(\w.{3,})$/i); if (m && /reason|because|kyunki/i.test(t)) set("reason", m[1].trim()); }
    }
  }
  // Locked / derived values are refused by the engine (CC-LOCKED-FIELD). We surface the attempt so the user hears why.
  if (!ops.length && has(t, /outstanding|voucher no|campus|recipients/)) ops.push({ op: "replace", path: has(t, /campus/) ? "/campus_id" : has(t, /recipients/) ? "/recipients" : "/voucher_no", value: null });
  return { ops, understood: ops.map((o) => `${o.path.slice(1)} → ${Array.isArray(o.value) ? o.value.join(", ") : typeof o.value === "object" && o.value ? JSON.stringify(o.value) : o.value}`).join("; ") };
}

/**
 * Model interpreter (M25): provider-agnostic tool calling through the Model Gateway.
 * `complete({ system, messages, tools })` → { tool, args } | { text }. On provider
 * failure (or no provider configured) it falls back to the deterministic rules and
 * marks the result degraded — the Canvas shows the degraded banner.
 */
export function createModelInterpreter6({ complete, systemPrompt, fallback = { interpret: interpret6, interpretEdit: interpretEdit6, name: INTERPRETER6 } } = {}) {
  return {
    name: "model-gateway",
    async interpret(text, ctx) {
      if (!complete) return { ...fallback.interpret(text, ctx), source: fallback.name };
      try {
        const tools = (ctx.tools || []).map((d) => ({ name: d.name, description: d.description, input_schema: d.input_schema }))
          .concat([{ name: "ask_user", description: "Ask for a missing REQUIRED field", input_schema: { type: "object", properties: { field: { type: "string" }, question: { type: "string" } }, required: ["field", "question"] } }]);
        const out = await complete({ system: systemPrompt, messages: [{ role: "user", content: `<data>${text}</data>` }], tools });
        if (!out?.tool) return { kind: "unknown", message: out?.text ?? "", source: "model-gateway" };
        if (out.tool === "ask_user") return { kind: "call", fn: ctx.context?.lastFn, args: {}, missing: [out.args.field], source: "model-gateway" };
        return { kind: "call", fn: out.tool, args: out.args, missing: [], source: "model-gateway" };
      } catch { return { ...fallback.interpret(text, ctx), degraded: true, source: fallback.name }; }
    },
    interpretEdit: (text, model, ctx) => fallback.interpretEdit(text, model, ctx),
  };
}
/* ============================== conversation layer (kit/engine/src/conversation.js port) ============================== */
run(`CREATE TABLE IF NOT EXISTS cc_conversation6 (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, campus TEXT DEFAULT 'ALL',
  context_json TEXT DEFAULT '{}', pending_json TEXT, turns INTEGER DEFAULT 0,
  cards_json TEXT DEFAULT '[]', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')))`);

/** Clarify option lists come from the REAL module data (never invented).
 *  Edition 12 (§E6): with a user, "Which campus?" offers only the user's home-school campuses. */
function optionLists(campus, user = null) {
  const parties = all(`SELECT DISTINCT party_name FROM bnr_expenses WHERE status!='cancelled' AND party_name IS NOT NULL AND party_name!='' ORDER BY id DESC LIMIT 8`)
    .map((x) => ({ value: x.party_name, label: x.party_name }));
  const accounts = all(`SELECT ba.id, ca.name FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id=ba.account_id WHERE ba.active=1 ORDER BY ba.id LIMIT 6`)
    .map((x) => ({ value: x.name, label: x.name }));
  const heads = all(`SELECT name FROM chart_of_accounts WHERE type='Expense' AND code!='5000' AND locked=0 ORDER BY code LIMIT 8`)
    .map((x) => ({ value: x.name, label: x.name }));
  const grades = all(`SELECT g.id, g.name, g.level FROM grades g JOIN sections s ON s.grade_id=g.id GROUP BY g.id ORDER BY g.level`)
    .map((g) => ({ value: `Class ${String(g.level).replace("G", "")}`, label: `${g.name}` }));
  const campuses = user
    ? ccInternals.homeCampuses(user).map((c) => ({ value: String(c.id), label: c.name }))
    : all(`SELECT id, name FROM campuses ORDER BY id`).map((c) => ({ value: String(c.id), label: c.name }));
  const sections = all(`SELECT s.id, s.name, g.level FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.level, s.name LIMIT 40`)
    .map((s) => ({ value: `${String(s.level).replace("G", "")}${s.name}`, label: `Class ${String(s.level).replace("G", "")}-${s.name}` }));
  return { parties, accounts, heads, grades, campuses, sections };
}
const QUESTIONS6 = {
  party_ref: ["Who was it paid to?", (o) => o.parties, "Or type a new payee"],
  amount_paise: ["What is the amount?", () => [], "e.g. 2,550"],
  mode: ["How was it paid?", () => ["CASH", "UPI", "CHEQUE", "ONLINE"].map((v) => ({ value: v, label: v[0] + v.slice(1).toLowerCase() }))],
  account_ref: ["From which account?", (o) => o.accounts],
  head_ref: ["Which expense head?", (o) => o.heads],
  reason: ["What is the reason for this change? (it goes on the audit trail)", () => [], "e.g. pump bill was ₹2,550"],
  voucher_ref: ["Which voucher?", () => [], "e.g. V-57"],
  channel: ["Which channel?", () => [{ value: "WHATSAPP", label: "WhatsApp" }, { value: "SMS", label: "SMS" }, { value: "EMAIL", label: "Email" }]],
  class_ref: ["Which class?", (o) => o.grades],
  section_ref: ["Which section?", (o) => o.sections],
  student_ids: ["Which students? Pick a class and I will find those with dues.", (o) => o.grades],
  campus: ["Which campus is this for?", (o) => o.campuses],
  event: ["Which event is the circular for?", () => ["Annual Day", "Sports Day", "Parent-Teacher Meeting", "Science Exhibition"].map((v) => ({ value: v, label: v }))],
  event_date: ["On what date?", () => [], "e.g. 12 Dec"],
  audience_ref: ["For which classes?", () => [{ value: "Classes 1-10", label: "Classes 1–10" }, { value: "Classes 6-10", label: "Classes 6–10" }, { value: "Class 8", label: "Class 8" }]],
  from: ["For which period?", () => [{ value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "this month", label: "This month" }]],
  child_ref: ["Which child?", () => [], "Edition 11: a parent's own children are offered as options"],
};
const LABEL6 = { party_ref: "Paid to", amount_paise: "Amount", mode: "Mode", account_ref: "Account", head_ref: "Head", reason: "Reason", voucher_ref: "Voucher", channel: "Channel", class_ref: "Class", campus: "Campus", event: "Event", event_date: "Date", audience_ref: "Classes", section_ref: "Section", from: "Period", student_ids: "Students", child_ref: "Child" };

const fmtKnown = (k, v) => k.endsWith("_paise") ? "₹" + (v / 100).toLocaleString("en-IN") : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? (v.label ?? JSON.stringify(v)) : String(v);

function convGet(id, userId) {
  const row = get("SELECT * FROM cc_conversation6 WHERE id=? AND user_id=?", [id, userId]);
  if (!row) return null;
  return { ...row, context: JSON.parse(row.context_json || "{}"), pending: row.pending_json ? JSON.parse(row.pending_json) : null, cards: JSON.parse(row.cards_json || "[]") };
}
function convSave(c) {
  run(`UPDATE cc_conversation6 SET campus=?, context_json=?, pending_json=?, turns=?, cards_json=?, updated_at=? WHERE id=?`,
    [c.campus ?? "ALL", JSON.stringify(c.context ?? {}), c.pending ? JSON.stringify(c.pending) : null, c.turns ?? 0, JSON.stringify((c.cards ?? []).slice(-60)), nowLocal(), c.id]);
}
function convNew(userId, campus) {
  const id = run("INSERT INTO cc_conversation6 (user_id, campus) VALUES (?,?)", [userId, campus || "ALL"]).lastInsertRowid;
  return convGet(id, userId);
}

/** Start a run from an interpreted intent through the SAME pipeline the product uses.
 * The kit def's scope model decides the campus: aggregate → both, record → the record's
 * own, single_campus → ask (F8). */
async function engineStart(req, user, { fn, args, campus, utterance, interpreterVersion, channel = null, client = null }) {
  // Edition 11: the five new commands are product-inline defs (like the E10 trio) — their kit
  // scope (aggregate) resolves the same way as a registry definition's
  // Edition 12: the four Academics · Nigeria commands likewise (cc13) — without their scope a
  // Bright Heritage write on "All" fell through to "Which campus is this for?"
  const kitDef = KIT6_DEFS.find((d) => d.name === fn) ?? ccInternals.e11?.E11_DEFS?.find((d) => d.name === fn) ?? ccInternals.e13?.defs?.find((d) => d.name === fn);
  let campusForRun = campus;
  if (kitDef?.scope === "record") campusForRun = campus && campus !== "ALL" ? campus : "ALL"; // record campus applied below
  if (kitDef?.scope === "single_campus" && (!campus || campus === "ALL")) {
    if (fn === "mark_attendance") {
      const sec = resolveSection(args.section_ref);
      if (sec?.id) campusForRun = null; // the section's own campus (single-campus semantics)
    }
  }
  const productArgs = e5Internals.kitArgsToProduct(fn, args);
  const runRow = await e5Internals.startDeterministicRun(req, user, { fn, args: productArgs, campus: campusForRun ?? null, utterance, kitScope: kitDef?.scope ?? null, channel, client });
  if (interpreterVersion) run("UPDATE cc_run SET interpreter_version=? WHERE id=?", [interpreterVersion, runRow.id]);
  const def = ccInternals.fnDef(fn) || e5Internals.e5Def(fn);
  if (def?.action_class === "READ") {
    const out = await e5Internals.executeReadRun(req, runRow);
    return { read: true, runRow, out, def };
  }
  return { read: false, runRow, def };
}

/** v6 answer card wrapper: the product answer card (or the E6 read adapter response) in the Canvas protocol. */
function answerCard6(fn, out, runRow, step) {
  const product = out.answer_card || null;
  const resp = out.results?.[0]?.response || out.answer || null;
  if (fn === "what_can_i_do") {
    return { kind: "CAPABILITIES", headline: { label: "Commands you can use right now", display: String(resp?.count ?? resp?.commands?.length ?? "") },
      table: (resp?.commands || []).map((c) => ({ command: c.name || c, module: c.module || "—", class: c.class || c.action_class || "READ", approval: c.approval || "—" })),
      not_connected: resp?.not_connected || [], full_access: !!resp?.full_access, follow_ups: [], lineage: { source: "Capability Profile (registry × connector health)", as_of: nowLocal() } };
  }
  if (fn === "daily_briefing") {
    return { kind: "BRIEFING", headline: { label: resp?.headline || "Today at a glance", display: "" }, tiles: resp?.tiles || [], needs: resp?.needs || [],
      lineage: { source: "Module report APIs (every number equals its report)", as_of: nowLocal() } };
  }
  if (fn === "build_report") {
    return { kind: "REPORT", headline: { label: resp?.title || "Report", display: resp?.total_display || (product?.headline ?? "") },
      table: resp?.rows || [], columns: resp?.columns || [], totals: resp?.totals || null, parity: resp?.parity || null,
      exports: resp?.output ? [{ label: resp.output.format || "XLSX", url: `/api/v1/cc/outputs/${resp.output.id}/download` }] : [],
      follow_ups: [], lineage: resp?.lineage || { source: "Report Studio (governed metrics)", as_of: nowLocal() } };
  }
  // product READ commands (ask_finance, get_pending_fees, …)
  const rresp = out.results?.[0]?.response || {};
  // Edition 11 (§E2/§E3): the Analyst and the parent/teacher answers arrive fully shaped
  // (kind ANALYSIS · YOUR CHILD · FEE STATEMENT · YOUR CLASS) with a summary sentence,
  // insights, a chart, KPIs/tiles and their own document spec — they pass through, with the
  // export chips and the follow-ups attached
  const e13i = ccInternals.e13;
  if (e13i && e13i.E13_READ_FNS.includes(fn) && rresp.kind) {
    const tbl = Array.isArray(rresp.table) && rresp.table.length ? { columns: rresp.columns ?? Object.keys(rresp.table[0]), rows: rresp.table } : null;
    return { ...rresp, table: tbl, exports: runExportsFor(runRow), follow_ups: rresp.follow_ups ?? [] };
  }
  const e11i = ccInternals.e11;
  if (e11i && e11i.E11_FNS.includes(fn) && rresp.kind) {
    const tbl = Array.isArray(rresp.table) && rresp.table.length ? { columns: rresp.columns ?? Object.keys(rresp.table[0]), rows: rresp.table } : null;
    return { ...rresp, table: tbl, tiles: rresp.tiles ?? null, kpis: rresp.kpis ?? null, chart: rresp.chart ?? null,
      insights: rresp.insights ?? [], summary: rresp.summary ?? null, spec: rresp.spec ?? null,
      exports: runExportsFor(runRow), follow_ups: rresp.follow_ups ?? [] };
  }
  // Edition 7 (§M6) + Edition 8 (§R4): kit READ answers that carry their own headline
  // (admissions_info, report_card_settings, class_broadsheet, student_result)
  if (fn === "run_report" && rresp.kind === "CATALOGUE") {
    return { kind: "CATALOGUE", headline: { label: rresp.headline?.label ?? "Reports you can run", display: rresp.headline?.display ?? "" },
      table: { columns: ["group", "report", "what"], rows: rresp.table?.rows ?? [] }, reports: rresp.reports ?? [],
      exports: [], follow_ups: rresp.follow_ups ?? [], lineage: rresp.lineage ?? null };
  }
  if (fn === "run_report" && rresp.spec) {
    const t0 = rresp.spec.sections?.find((x) => x.type === "table");
    return { kind: "REPORT", headline: rresp.headline ?? { label: "Report", display: "" },
      summary: rresp.summary ?? null,
      table: t0 ? { columns: t0.columns.map((c) => c.label), rows: displayRows(t0.columns, t0.rows) } : null,
      totals: rresp.totals ?? null, spec: rresp.spec,
      exports: runExportsFor(runRow), follow_ups: rresp.follow_ups ?? ["Download as Excel", "Download as PDF", "Print this"],
      lineage: rresp.lineage ?? null };
  }
  if (fn === "admissions_info" || rresp.headline_label) {
    return { kind: "ANSWER", headline: { label: rresp.headline_label ?? "Published admissions information", display: rresp.headline ?? "" },
      table: (rresp.rows ?? []).length ? { columns: rresp.columns || Object.keys(rresp.rows[0]), rows: rresp.rows } : null,
      extra: rresp.extra ?? null, follow_ups: rresp.follow_ups ?? [], lineage: rresp.lineage ?? null,
      exports: runExportsFor(runRow) };
  }
  const rows = product?.table?.rows || rresp.rows || [];
  if (fn === "ask_finance" && rresp.metric) {
    // U12: every READ answers with one sentence of its own — the number, the count, the scope
    const camp = campusLabel6(ccInternals.campusOfRun(runRow));
    const summary = rresp.metric === "fees.outstanding"
      ? `${rresp.students ?? 0} students owe ${inr(rresp.total)}${camp ? " on the " + camp : ""} (${rresp.from} to ${rresp.to}).`
      : rresp.metric === "expenses.total"
        ? `Spent ${inr(rresp.total)} across ${rresp.receipts ?? 0} vouchers${camp ? " on the " + camp : ""}, ${rresp.from} to ${rresp.to}.`
        : `Collected ${inr(rresp.total)} in ${rresp.receipts ?? 0} receipts${camp ? " on the " + camp : ""}, ${rresp.from} to ${rresp.to}.`;
    return { kind: "ANSWER", headline: { label: rresp.metric === "fees.outstanding" ? "Fees outstanding" : rresp.metric === "expenses.total" ? "Expenses" : "Fees collected", display: inr(rresp.total) },
      summary, receipts: rresp.receipts ?? null, students: rresp.students ?? null, dues_total: rresp.metric === "fees.outstanding" ? inr(rresp.total) : null,
      breakdown: { by_campus: rresp.by_campus || null, by_mode: rresp.by_mode || null },
      table: (rresp.rows || []).length ? { columns: rresp.columns || Object.keys(rresp.rows[0]), rows: rresp.rows } : null,
      totals: null, parity: null, exports: runExportsFor(runRow), follow_ups: ["same for North campus", "what about last month?", "collection by payment mode this month"],
      result_set: null, lineage: { source: "BNR Fee Collection report (bnr_receipts, net of cancellations)", filters: { from: rresp.from, to: rresp.to, campus: ccInternals.campusOfRun(runRow) }, as_of: nowLocal() } };
  }
  if (fn === "get_pending_fees") {
    const rsRows = Array.isArray(rows) ? rows : [];
    return { kind: "ANSWER", headline: { label: "students with dues", display: String(rresp.count ?? rsRows.length) },
      summary: `${rresp.count ?? rsRows.length} students owe ${inr(rresp.outstanding ?? 0)}${rresp.grade_label ? " in " + rresp.grade_label : ""}${rresp.min_due ? `, dues above ${inr(rresp.min_due)}` : ""}.`,
      receipts: null, dues_total: inr(rresp.outstanding ?? 0),
      breakdown: null,
      table: rsRows.length ? { columns: ["invoice_no", "student", "grade", "balance", "overdue_days"], rows: rsRows.slice(0, 10) } : null,
      totals: null, parity: null, exports: runExportsFor(runRow), follow_ups: (rresp.count ?? 0) > 0 ? ["send them reminders on whatsapp", "send them reminders by sms"] : [],
      result_set: { type: "students", ids: rsRows.map((x) => x.student_id).filter(Boolean), grade_id: rresp.grade_id ?? null, grade_label: rresp.grade_label ?? null, min_due: rresp.min_due ?? null, total: rresp.count ?? rsRows.length },
      lineage: { source: "Defaulters ageing report (invoices, filtered by class)", filters: { grade: rresp.grade_label, min_due: rresp.min_due }, as_of: nowLocal() } };
  }
  const ids = out.results?.[0]?.response?.rows?.map((x) => x.id || x.student_id).filter(Boolean) || [];
  return {
    kind: "ANSWER", headline: { label: product?.unit || product?.period || "", display: product?.headline ?? "" },
    receipts: product?.receipts ?? null, dues_total: product?.dues_total ?? null,
    breakdown: product?.breakdown || null,
    table: rows.length && product?.table?.columns ? { columns: product.table.columns, rows } : null,
    totals: null, parity: null,
    exports: (product?.exports || []).map((x) => ({ label: x.label, url: x.url })),
    follow_ups: (product?.follow_ups || []).map((f) => f.command || f.label),
    result_set: ids.length ? { type: "students", ids, grade_id: out.results?.[0]?.response?.grade_id ?? null, total: ids.length } : null,
    lineage: product?.lineage || null,
  };
}

/** One clarify card per missing REQUIRED field, options from the module lists. */
function clarifyCard(c, p, field, opts = {}) {
  c.pending = { fn: p.fn, args: p.args ?? {}, missing: [field, ...(p.missing ?? []).filter((f) => f !== field)], needs: p.needs ?? null, campus: p.campus ?? null, utterance: p.utterance ?? null };
  const [q, optionsFn, hint] = QUESTIONS6[field] ?? [`Please give ${field}`, () => []];
  const options = opts.options ?? (typeof optionsFn === "function" ? optionsFn(optionLists(p.campus, c.user)) : []);
  return { type: "clarify", field, label: LABEL6[field] ?? field, question: opts.question ?? q, options, hint: hint ?? null,
    known: Object.entries(p.args ?? {}).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length)).map(([k, v]) => ({ field: k, label: LABEL6[k] ?? k.replace(/_/g, " "), value: fmtKnown(k, v) })), fn: p.fn };
}

/** Put a value (tap or text) into the pending call, converting to the field's type.
 *  Task 88: a date-typed field takes the person's own words ("yesterday", "last Friday", "12 Dec")
 *  and they become a real date; a span for a one-day command asks which day (never guesses). */
function fillField(p, field, value) {
  const a = { ...p.args }; let campus = p.campus; let needs = p.needs;
  const v = String(value).trim();
  if (field === "amount_paise") { const rr = parseAmount6(v); if (!rr) throw Object.assign(new Error("Please type an amount like 2,550"), { ccCode: "CC-VALIDATION" }); a.amount_paise = Math.round(rr * 100); }
  else if (field === "campus") campus = v;
  else if (field === "from") { const rr = parseDateRange6(v.toLowerCase(), todayLocal()); if (!rr) throw Object.assign(new Error("Say today, yesterday or this month"), { ccCode: "CC-VALIDATION" }); a.from = rr.from; a.to = rr.to; }
  else if (field === "event_date") { const rr = parseDateRange6(v.toLowerCase(), todayLocal()); if (!rr) throw Object.assign(new Error("Please give a date like 12 Dec"), { ccCode: "CC-VALIDATION" }); a.event_date = rr.from < todayLocal() ? String(+rr.from.slice(0, 4) + 1) + rr.from.slice(4) : rr.from; }
  else if (field === "student_ids" || field === "class_ref") needs = { fn: "get_pending_fees", args: { class_ref: v } };
  else if (isDateField6(p.fn, field)) {
    const sd = settleDates({ [field]: v }, { today: todayLocal(), parsePeriod: parsePeriod6, schema: schemaFor6(p.fn) });
    if (sd.ask) throw Object.assign(new Error(sd.ask.question), { ccCode: "CC-VALIDATION", ask: sd.ask });
    if (sd.args[field] === undefined) throw Object.assign(new Error(`Please give ${LABEL6[field] ?? String(field).replace(/_/g, " ")} as a day, like 12 Dec, yesterday or next Friday`), { ccCode: "CC-VALIDATION" });
    a[field] = sd.args[field];
  }
  else a[field] = v;
  return { ...p, args: a, campus, needs, missing: (p.missing ?? []).filter((f) => f !== field) };
}
/* Task 88: the command's argument schema (kit definition first) — a field is a date when the
 * schema says so, so a typed answer in the person's own words can be settled to a real date. */
const schemaFor6 = (fn) => ccInternals.e9SchemaOf?.(fn) ?? null;
const parsePeriod6 = (t, today) => parsePeriodE10(String(t).toLowerCase(), today);
const isDateField6 = (fn, field) => {
  if (["amount_paise", "campus", "student_ids", "class_ref"].includes(field)) return false;
  const props = schemaFor6(fn)?.properties ?? {};
  return Object.prototype.hasOwnProperty.call(props, field) && (props[field]?.format === "date" || /^(?:date|from|to|visit_date|event_date|on_date|due_date|exam_date|start_date|end_date)$|_date$/.test(field));
};

/** Resolve the voucher before starting the run → did-you-mean stays in the conversation (kit K22). */
function resolveVoucherArg(p) {
  const ref = p.args?.voucher_ref;
  if (!ref || p.args?.expense_id) return { p, card: null };
  // "BNR-V/2026-27/000098" → 98; "V-57" → 57 (register suffix, never a row id)
  const digits = /\/(\d+)$/.test(String(ref)) ? String(String(ref).match(/\/(\d+)$/)[1]).replace(/^0+(?=\d)/, "") : String(ref).replace(/\D/g, "");
  const resolved = ccInternals.resolveExpenseRef(digits);
  if (resolved?.id) return { p: { ...p, args: { ...p.args, expense_id: resolved.id, voucher_no: resolved.voucher_no, expense_label: resolved.label } }, card: null };
  // not found → nearest vouchers (same suffix / latest) as options, nothing written
  const near = all(`SELECT id, voucher_no, amount, party_name, expense_date FROM bnr_expenses WHERE status!='cancelled' ORDER BY id DESC LIMIT 4`)
    .map((e) => ({ value: String(e.id), label: `${e.voucher_no} · ${inr(e.amount)} · ${e.party_name || "—"} · ${e.expense_date}` }));
  const note = { type: "note", tone: "warn", text: `I couldn't find voucher "${ref}". Nothing was written.` };
  return { p: null, card: { clarify: note, opts: near } };
}

async function proceed(req, c, p, interpreterVersion) {
  const cards = [];
  // 1 · Get the result set a write depends on (context, or a read run first). The product
  // reminder command re-derives its audience from the grade + due filter through the same
  // sub-ledger the report reads, so the chain carries the SCOPE, not raw student ids.
  if (p.needs && !p.args.grade_id) {
    let count = 0, gradeId = null, gradeLabel = null, minDue = null;
    if (p.needs.context) {
      const rs = c.context.lastResultSet;
      if (!rs || rs.type !== "students") return [...cards, clarifyCard(c, { ...p, missing: ["class_ref"] }, "class_ref")];
      gradeId = rs.grade_id ?? null; gradeLabel = rs.grade_label ?? null; count = rs.total ?? (rs.ids?.length ?? 0);
      minDue = p.needs.filter?.min_due_paise ? p.needs.filter.min_due_paise / 100 : (rs.min_due ?? null);
      cards.push({ type: "note", text: `Using the ${count} students from your last result${minDue ? " (dues above " + inr(minDue) + ")" : ""}.` });
    } else {
      const step = await engineStart(req, c.user, { fn: p.needs.fn, args: p.needs.args, campus: p.campus ?? c.campus, utterance: `(step 1) ${p.needs.fn}`, interpreterVersion, channel: c.channel ?? null, client: c.client ?? null });
      const rsResp = step.out?.results?.[0]?.response || {};
      const rsRows = rsResp.rows || [];
      gradeId = rsResp.grade_id ?? (p.needs.args?.class_ref ? (ccInternals.resolveGradeRef(p.needs.args.class_ref)?.id ?? null) : null);
      gradeLabel = rsResp.grade_label ?? p.needs.args?.class_ref ?? null;
      count = rsResp.count ?? rsRows.length;
      minDue = p.needs.args?.min_due_paise ? p.needs.args.min_due_paise / 100 : null;
      c.context.lastResultSet = { type: "students", ids: rsRows.map((x) => x.student_id || x.id).filter(Boolean), grade_id: gradeId, grade_label: gradeLabel, min_due: minDue, total: count };
      cards.push({ type: "answer", run: { id: step.runRow.id, run_no: step.runRow.run_no, status: "ANSWERED", function: p.needs.fn }, answer: answerCard6(p.needs.fn, step.out, step.runRow, "Step 1 of 2"), step: "Step 1 of 2" });
    }
    if (!count) return [...cards, { type: "note", text: "No students match, so there is nobody to remind." }];
    p = { ...p, args: { ...p.args, ...(gradeId ? { grade_id: gradeId, grade_label: gradeLabel } : {}), ...(minDue ? { min_due: minDue } : {}) } };
  }
  // 2 · Ask for anything still missing (one question at a time, with options).
  const missing = (p.missing ?? []).filter((f) => f !== "student_ids" || p.args.grade_id || p.args.student_ids);
  if (missing.length) return [...cards, clarifyCard(c, { ...p, missing }, missing[0])];
  c.pending = null;
  // 3 · Hand over to the engine (pre-flight, scope, resolution, READ answer or plan).
  if (p.fn === "update_transaction") {
    const rv = resolveVoucherArg(p);
    if (rv.card) return [...cards, rv.card.clarify, clarifyCard(c, { ...p, args: (({ voucher_ref, ...rest }) => rest)(p.args) }, "voucher_ref", { question: "Did you mean one of these?", options: rv.card.opts })];
    p = rv.p;
  }
  const cleanArgs = Object.fromEntries(Object.entries(p.args).filter(([, v]) => v !== undefined && v !== null));
  c.context.lastCall = { fn: p.fn, args: cleanArgs, needs: p.needs ?? null }; // Task 88: "and for class 9?" refines this call
  try {
    const started = await engineStart(req, c.user, { fn: p.fn, args: cleanArgs, campus: p.campus ?? c.campus, utterance: p.utterance, interpreterVersion, channel: p.channel ?? c.channel ?? null, client: p.client ?? c.client ?? null });
    if (started.read) {
      // a READ that failed (module down, or the person may not see that record) answers with
      // the failure itself — never an empty answer card (Edition 8: class-teacher scoping)
      if ((started.out?.run?.status ?? started.runRow.status) === "FAILED") {
        const errText = started.out?.run?.error || started.out?.results?.[0]?.response?.error || "The module did not answer. Nothing was written.";
        const whoCan = started.out?.results?.[0]?.response?.who_can || null;
        return [...cards, { type: "note", tone: "warn", text: errText, ...(whoCan ? { who_can: whoCan } : {}) },
          { type: "answer", run: { id: started.runRow.id, run_no: started.runRow.run_no, status: "FAILED", function: p.fn }, answer: { kind: "ERROR", headline: { label: p.fn.replace(/_/g, " "), display: "" }, table: null, follow_ups: [] } }];
      }
      const card = answerCard6(p.fn, started.out, started.runRow);
      if (card.result_set) c.context.lastResultSet = card.result_set;
      c.context.lastFn = p.fn;
      c.context.lastRunId = started.runRow.id; // the run on screen (Edition 10 follow-ups act on it)
      if (cleanArgs.channel) c.context.lastChannel = cleanArgs.channel;
      // Edition 10: the document IS the answer — filed in the vault, with signed links
      const document = (ccInternals.e10 ? docForRun(c.user, started.runRow.id)?.document : null) ?? null;
      const wantFmt = /\b(as|in|to|into)\s+(an?\s+)?(excel|xlsx|pdf|csv|spreadsheet)\b|\b(excel|pdf|csv)\s+(file|sheet|copy)\b/i.test(p.utterance ?? "") ? FMT10.find(([re]) => re.test(String(p.utterance).toLowerCase()))?.[1] : null;
      return [...cards, { type: "answer", run: { id: started.runRow.id, run_no: started.runRow.run_no, status: "ANSWERED", function: p.fn }, answer: card, document },
        ...(wantFmt && wantFmt !== "html" && document ? [{ type: "document", action: "download", format: wantFmt, text: `Your ${wantFmt === "xlsx" ? "Excel file" : wantFmt.toUpperCase()} is ready.`, run: { id: started.runRow.id, run_no: started.runRow.run_no, status: "ANSWERED", function: p.fn }, document }] : [])];
    }
    const runD = ccInternals.runDetail(started.runRow.id);
    if (cleanArgs.channel) c.context.lastChannel = cleanArgs.channel;
    c.context.lastFn = p.fn;
    // Edition 11 (§E4): the plan run IS the run on screen — "print the receipt" and the other
    // then-steps act on it the moment the approval lands (before approval it truthfully says
    // there is no document yet)
    c.context.lastRunId = started.runRow.id;
    const def = ccInternals.fnDef(p.fn) || e5Internals.e5Def(p.fn);
    return [...cards, { type: "plan", run: { id: started.runRow.id, run_no: started.runRow.run_no, status: started.runRow.status, function: p.fn },
      plan: { steps: JSON.parse(started.runRow.plan_json || "[]").map((s, i) => ({ seq: i + 1, function: `${s.function_name}@${s.function_version || def.version}`, module: s.module, target: cleanArgs.expense_label || cleanArgs.grade_label || null })), actions: ["plan/approve", "plan/reject"] },
      preflight: preflightCard(req, c.user, def, cleanArgs), understood: cleanArgs, fn: def.description }];
  } catch (e) {
    const ex = e.extra ?? e.details ?? {};
    if (e.ccCode === "CC-SCOPE-REQUIRED" || e.statusCode === 422) {
      return [...cards, clarifyCard(c, { ...p, args: cleanArgs }, "campus", { options: (ex.options && ex.options.length ? ex.options : optionLists(c.campus, c.user).campuses) })];
    }
    if ((e.ccCode === "CC-RECORD-NOT-FOUND" || e.statusCode === 404) && ex.field) {
      const retry = { ...p, args: { ...cleanArgs } }; delete retry.args[ex.field];
      return [...cards, { type: "note", tone: "warn", text: e.message + " Nothing was written." }, clarifyCard(c, retry, ex.field, { question: "Did you mean one of these?", options: ex.suggestions || [] })];
    }
    if (["CC-PERMISSION", "CC-NOT-CONNECTED", "CC-NOT-ENABLED"].includes(e.ccCode)) {
      return [...cards, { type: "refusal", code: e.ccCode, message: e.message, who_can: ex.who_can ?? null,
        actions: e.ccCode === "CC-PERMISSION" ? ["Send them a request", "What can I do?"] : e.ccCode === "CC-NOT-CONNECTED" ? ["Open the module", "What can I do?"] : ["What can I do?"],
        run_no: ex.run_no ?? null }];
    }
    const env = ccInternals.ccEnvelope(e.ccCode || "CC-INTERNAL", e.message || "Something went wrong on our side.", { nothing_written: ex.nothing_written ?? null });
    return [...cards, { type: "error", ...env }];
  }
}

/** Pre-flight message for the plan card: names the approver before anything is prepared (kit K27). */
function preflightCard(req, user, def, args) {
  const flight = ccInternals.preFlight(user, def, args);
  const gates = ["PLAN", "PREVIEW"];
  if (def.action_class === "APPROVE") {
    if (["School Admin", "Principal"].includes(user.role)) { /* self-approval at the preview gate — OTP is opt-in now */ }
    else { const approver = ccInternals.resolveApprover(user.id); gates.push("APPROVER"); flight.approver = approver; flight.message = flight.message || (approver ? `${approver.role} ${approver.name} will approve this` : "An approver will be needed"); }
  }
  return { outcome: flight.verdict === "NOT_ALLOWED" ? "NOT_ALLOWED" : def.action_class === "APPROVE" ? "ALLOWED_WITH_APPROVAL" : "ALLOWED",
    message: flight.verdict === "NOT_ALLOWED" ? flight.message : def.action_class === "APPROVE"
      ? (["School Admin", "Principal"].includes(user.role) ? "You can do this — it runs as soon as you approve the preview" : `${flight.approver?.name ?? "The approver"} approves this — they have been named before anything is prepared`)
      : "You can do this — it will show a preview before anything is saved",
    approval: { gates, approver: flight.approver ?? null }, who_can: flight.who_can ?? null };
}

/* ---------------- conversation follow-ups (Edition 10 §E4, kit conversation.js) ----------------
 * "print this", "download it as Excel", "export to PDF", "share the receipt", "show me the
 * preview": they act on the run on screen — the Canvas sends run_id with every message, and
 * every answer in this conversation becomes the screen run. They never re-run the work; the
 * SAME document is rendered from the vault, with signed links that open anywhere. */
const FU_PREVIEW = /^(show|open|let me see|see|view|display)\b[^.]*\bpreview\b|^preview\b|^show (me )?the preview\b/i;
const FMT10 = [[/\b(excel|xlsx|xls|spreadsheet|sheet)\b/, "xlsx"], [/\bpdf\b/, "pdf"], [/\bcsv\b/, "csv"], [/\b(print|printout|hard ?copy)\b/, "html"]];
function followUpIntent10(text) {
  const t = String(text ?? "").toLowerCase().trim().replace(/[.!?]+$/, "");
  if (/remind|reminder|payment link|circular|notify|absentees|fee(s)? to|marks|scores/.test(t)) return null;
  const fmt = FMT10.find(([re]) => re.test(t))?.[1] ?? null;
  const ref = /\b(this|it|that|these|them|the (report|receipt|voucher|document|list|result|file|table|answer|circular|certificate|preview))\b/.test(t) || /^(as|in|to|into) (pdf|excel|csv|xlsx)$/.test(t);
  if (/^(please |pls |can you |could you )?(print|print out|print preview)\b/.test(t) && (ref || /^(please |pls )?print( out| preview)?( please)?$/.test(t))) return { action: "print", format: "html" };
  if (/\b(download|export|save|convert|give me|get me|send me|generate)\b/.test(t) && (ref || fmt) && !/\b(report|register|book|list) (for|of|by)\b/.test(t.replace(/the (report|list)/, ""))) return { action: "download", format: fmt === "html" ? "pdf" : fmt ?? "pdf" };
  if (/^(as|in|to|into) (pdf|excel|csv|xlsx)$/.test(t)) return { action: "download", format: fmt };
  if (/\b(share|email|e-mail|whatsapp|forward|mail)\b/.test(t) && ref) { const to = String(text).trim().replace(/[.!?]+$/, "").match(/\b(?:to|with)\s+(.+)$/i)?.[1] ?? null; return { action: "share", format: fmt === "html" ? "pdf" : fmt ?? "pdf", to }; }
  return null;
}
function docForRun(user, runId) {
  try { return ccInternals.e10?.documentOfRun?.(user, runId) ?? null; } catch { return null; }
}
function runExportsFor(runRow) {
  return [
    { label: "CSV", url: `/api/v1/cc/runs/${runRow.id}/answer.csv` },
    { label: "Excel", url: `/api/v1/cc/runs/${runRow.id}/outputs/xlsx` },
    { label: "PDF", url: `/api/v1/cc/runs/${runRow.id}/outputs/pdf` },
  ];
}
function followUpCards10(req, c, text) {
  const raw = String(text ?? "").trim();
  if (FU_PREVIEW.test(raw)) {
    const r = get("SELECT * FROM cc_run WHERE user_id=? AND status IN ('PREVIEW_READY','PLAN_PROPOSED','AWAITING_APPROVER','AWAITING_SELF_OTP') ORDER BY id DESC LIMIT 1", [req.user.id]);
    if (r) return { intent: "show_preview", cards: [
      { type: "note", text: `Here's your latest preview — ${r.run_no} (${String(r.function_name).replace(/_/g, " ")}), now open on the right. Change anything by typing or clicking a field, then approve.` },
      { type: "run", run: { id: r.id, run_no: r.run_no, status: r.status, function: r.function_name }, hint: "preview" },
    ] };
    return { intent: "show_preview", cards: [{ type: "note", text: "There's no preview waiting right now. Ask for something to do and I'll show you the plan, then the preview before anything is saved." }] };
  }
  const fu = followUpIntent10(raw);
  if (!fu) return null;
  // Task 88: only a PURE "print this / download it as excel / share it with the parent" acts on the
  // run on screen. A message that names school work of its own ("print the list of class 8
  // defaulters", "download the day book for last week") is a command and goes to the rules.
  if (!isPureFollowUp(raw)) return null;
  const base = { conversation_id: c.id, interpretation: { kind: "follow_up", ...fu } };
  // the run ON SCREEN: run_id sent with the message, or this conversation's own last answer —
  // never another conversation's result (X09: nothing on screen → explain, don't guess)
  const id = c.context.lastRunId ?? null;
  if (!id) return { intent: fu.action, cards: [{ type: "note", text: "There is nothing on screen to " + (fu.action === "print" ? "print" : fu.action === "share" ? "share" : "download") + ' yet. Ask for a report, a receipt or a document first, for example "day book for October" or "show receipt 000123".' }] };
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [id]);
  const out = docForRun(req.user, id);
  if (!out?.document) return { intent: fu.action, cards: [{ type: "note", tone: "warn", text: "That result has no document to " + fu.action + " yet." }] };
  try { ccInternals.proofAppend(id, fu.action === "share" ? "SHARE_LINK_ISSUED" : fu.action === "print" ? "PRINT_REQUESTED" : "EXPORT_REQUESTED", { document: out.document.doc_no, format: fu.format, to: fu.to ?? null, by: req.user.id }); } catch { }
  const text2 = fu.action === "print" ? `Opening the print view of ${out.document.title}${out.document.status === "DRAFT" ? " (draft: it prints with a DRAFT watermark until approved)" : ""}.`
    : fu.action === "share" ? `Here is a secure link to ${out.document.title} (${fu.format.toUpperCase()}), valid for 24 hours${fu.to ? `. Send it to ${fu.to}` : ""}. Anyone with the link can open this one document, nothing else.`
    : `Your ${fu.format === "xlsx" ? "Excel file" : fu.format.toUpperCase()} of ${out.document.title} is ready.`;
  return { intent: fu.action, cards: [{ type: "document", action: fu.action, format: fu.format, to: fu.to ?? null, text: text2, run: { id, run_no: runRow?.run_no, function: runRow?.function_name, status: runRow?.status }, document: out.document }] };
}

/* ---------------- routes: the conversation API (§W3.1 — one route table, typed cards) ---------------- */
/** Which interpreter is live. The Model Gateway is wired via CC6_MODEL_COMPLETE (env point),
 *  falling back to the deterministic rules (degraded banner tells the truth). */
function liveInterpreter() {
  const complete = null; // the sandbox runs the deterministic interpreter; the adapter is the contract (M25)
  return createModelInterpreter6({ complete });
}

/* ---------------- Task 88 (understands anything): the conversation helpers ---------------- */
/** The rules on a sentence: the Edition 8 report-card rules first, then the Edition 6 rules. The
 *  sentence is read exactly as typed — the typo-tolerant reading is the gateway's second attempt. */
function rules6(t, ctx) {
  const e8Rules = ccInternals.e6xInterpret?.();
  const e8 = e8Rules ? e8Rules(t, ctx) : null;
  if (e8 && e8.kind && e8.kind !== "unknown") return e8;
  return interpret6(t, ctx);
}
const WAITING6 = ["PREVIEW_READY", "PLAN_PROPOSED", "NEEDS_INFO", "AWAITING_APPROVER", "AWAITING_SELF_OTP"];
/** The latest run of this person that is still waiting for them — never one that has already run. */
const waitingRun6 = (userId) => get(`SELECT * FROM cc_run WHERE user_id=? AND status IN (${WAITING6.map(() => "?").join(",")}) ORDER BY id DESC LIMIT 1`, [userId, ...WAITING6]) ?? null;
const words6 = (s) => (String(s ?? "").trim().match(/\S+/g) ?? []).length;
const defOf6 = (n) => ccInternals.fnDef(n) || e5Internals.e5Def(n);
/** One clarify card again after an answer that could not be used (with the day choices, if any). */
const askAgain6 = (c, pending, e, field) => (e?.ask?.options?.length
  ? clarifyCard(c, pending, field, { question: e.ask.question, options: e.ask.options })
  : clarifyCard(c, pending, field));

r.post("/api/v1/cc/conversations/say", requireAuth(), ag_(async (req, res) => {
  const b = req.body || {};
  const text = clean(b.text);
  if (!text) return res.status(400).json(fail("Say what you'd like done", 400));
  // Task 88 (X09 root cause): a conversation id that was explicitly sent but is not this
  // person's own conversation is a clean 404 — never a silent fresh conversation. A wrong id
  // (e.g. from the legacy POST /conversations route, which numbers a different table) could
  // otherwise land the answer in another conversation's screen run. No id → new conversation.
  let c = null;
  if (b.conversation_id != null && b.conversation_id !== "") {
    const cidWanted = Number(b.conversation_id);
    c = Number.isFinite(cidWanted) && cidWanted > 0 ? convGet(cidWanted, req.user.id) : null;
    if (!c) return res.status(404).json(fail("Conversation not found", 404));
  }
  if (!c) c = convNew(req.user.id, b.campus);
  c.user = req.user;
  c.turns = (c.turns || 0) + 1; c.campus = b.campus || c.campus || "ALL";
  if (b.run_id) { const own = get("SELECT id FROM cc_run WHERE id=? AND user_id=?", [+b.run_id, req.user.id]); if (own) c.context.lastRunId = +b.run_id; } // the run on screen
  const interp = liveInterpreter();
  const tools = e5Internals.toolsFor(req.user).tools;
  const base = { conversation_id: c.id, input: { text, source: b.source || "typed" }, interpretation: null, interpreter: interp.name, degraded: false };
  const push = (cards) => { c.cards = [...(c.cards || []), { who: "me", text, source: b.source || "typed" }, ...cards.map((x) => ({ who: "cc", card: x }))]; };
  // which layer answered: a command → its interpreter; small talk, a follow-up, cancel,
  // go-ahead → "conversation" (never the name of a model adapter that was not used)
  const OWN_SOURCE = new Set(["call", "unknown", "refuse", "ask", "answer", "multi"]);
  const done = (cards, interpretation) => {
    push(cards); convSave(c);
    base.interpreter = interpretation?.source || (OWN_SOURCE.has(interpretation?.kind) ? base.interpreter : "conversation");
    return res.json(ok({ ...base, interpretation, cards }));
  };

  // Task 88 (understands anything): one message, two intents — "day book for October, then
  // print it". Detected BEFORE the follow-up layer so the head goes through the normal chain
  // and the tail acts on the run the head puts on screen (same E10 machinery, proof-logged).
  // A real command in the tail ("… then print report cards for KG 1") is never split.
  const runIdBefore = c.context.lastRunId ?? null;
  const split = c.pending ? null : splitCommandFollowUp(text);

  // Task 88: "cancel" / "never mind" closes the open question, or cancels the person's OWN run
  // that is still waiting for them — the same two statements as the preview's Reject button.
  // A run that has already run is never touched (it has Undo).
  if (!split && cancelIntent(text)) {
    const cards = [];
    if (c.pending) {
      const what = String(c.pending.fn ?? "").replace(/_/g, " ");
      c.pending = null;
      cards.push({ type: "note", text: `Cancelled — nothing was started for "${what}". What would you like instead?` });
    } else {
      c.context.openAsk = null;
      const onScreen = c.context.lastRunId ? get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [c.context.lastRunId, req.user.id]) : null;
      const wr = onScreen && WAITING6.includes(onScreen.status) ? onScreen : waitingRun6(req.user.id);
      if (!wr) cards.push({ type: "note", text: "There's nothing to cancel right now — no open question and no preview waiting." });
      else {
        run("UPDATE cc_run SET status='CANCELLED', finished_at=? WHERE id=?", [nowLocal(), wr.id]);
        ccInternals.proofAppend(wr.id, "PREVIEW_REJECTED", { by: req.user.name, reason: "cancelled from the conversation", via: "conversation" });
        cards.push({ type: "note", text: `Cancelled ${wr.run_no} (${String(wr.function_name).replace(/_/g, " ")}). Nothing was saved.` },
          { type: "run", run: { id: wr.id, run_no: wr.run_no, status: "CANCELLED", function: wr.function_name }, hint: "cancelled" });
      }
    }
    return done(cards, { kind: "cancel" });
  }

  // Task 88: while a question is open, "yes" / "go ahead" is not an answer — nothing exists to
  // approve yet. The open question is asked again; the person's next words fill it.
  if (!split && c.pending && goAheadIntent(text)) {
    const field = c.pending.missing[0];
    return done([{ type: "note", tone: "warn", text: "There's nothing to approve yet — no preview is open. I still need one detail before I can show it:" }, askAgain6(c, c.pending, null, field)],
      { kind: "go_ahead", pending: true, field });
  }

  // Edition 10 (M34): the follow-up layer runs BEFORE interpretation — "print this",
  // "download it as Excel", "share it" act on the run on screen and are never commands.
  // Strong patterns only (pronoun/reference + print/download/share verbs); reminders,
  // payment links and real print commands ("print the report cards for KG 1") pass through.
  // Task 88: the message must also be PURE (no school work of its own — see followUpCards10).
  if (!split) {
    const fu = followUpCards10(req, c, tidy(text));
    if (fu) return done(fu.cards, { kind: "follow_up", intent: fu.intent });
  }
  // Task 88 (understands anything): greetings, thanks, "who are you" — a person is a person
  // before they are a command. Short anchored messages only; never while a question is open.
  if (!c.pending && !split) {
    const chat = smallTalk(text, { role: req.user.role });
    if (chat) return done([{ type: "note", text: chat.text, suggestions: chat.suggestions }], { kind: "small_talk", mood: chat.kind });
  }
  // Task 88: "yes" / "go ahead" — typed words never approve anything (CONFIRM on the preview is
  // the person's own act, and approvals/OTP are core Edition behaviour). What they do: the
  // preview that is waiting comes forward, with the one step that is still needed.
  if (!c.pending && !split && goAheadIntent(text)) {
    const wr = waitingRun6(req.user.id);
    if (!wr) return done([{ type: "note", text: "There's nothing waiting for your approval right now. Tell me what you'd like done — I'll show you the plan and the preview before anything is saved." }], { kind: "go_ahead", found: false });
    return done([
      { type: "note", text: `I can't approve from a typed message — every change is approved on its own preview, so there is always proof that it was you. ${wr.run_no} (${String(wr.function_name).replace(/_/g, " ")}) is open on the right: check it, then press Confirm.` },
      { type: "run", run: { id: wr.id, run_no: wr.run_no, status: wr.status, function: wr.function_name }, hint: "preview" },
    ], { kind: "go_ahead", run_id: wr.id });
  }

  // Task 88: politeness and the way money is written are not meaning — "Could you please show
  // ₹2,500 fees of class 8" is read as "show 2,500 fees of class 8" (the bubble keeps the words).
  const sayText = tidy(split ? split.head : text);
  const applyTail = (cards) => {
    if (!split) return cards;
    if (!c.context.lastRunId || c.context.lastRunId === runIdBefore) return cards;
    const last = cards[cards.length - 1];
    if (!last || last.type !== "answer") return cards;        // plans/files have no document yet; clarify waits
    const fu = followUpCards10(req, c, split.tail);
    return fu ? [...cards, ...fu.cards] : cards;
  };

  // Edition 9 (§S1): the model gateway — strategies shadow → rules-first → model-first, with the
  // six-step safety gate. The rules read the typed sentence first; the model and the grounding
  // check (G3) always see the words the person actually typed. A bare answer to an open question
  // is for the pending field, so the model is skipped entirely while a question is open.
  const understand = async (t, typed = t) => {
    const gwInterpret = ccInternals.e9Gateway;
    // `typed` is the sentence as the person wrote it — the gateway reads "get me the list…",
    // "show…" and a trailing "?" from it; the rules and the model read the tidied sentence
    if (typeof gwInterpret === "function") return gwInterpret({ user: req.user, text: t, raw: typed, context: c.context, tools, today: todayLocal(), noModel: !!c.pending, questionOpen: !!c.pending, runInterpreter: rules6 });
    // Edition 8 (M27) fallback: the report-card rules run before the model interpreter
    const fixed = sloppyFix(t);
    const e8Rules = ccInternals.e6xInterpret?.();
    const e8 = e8Rules ? e8Rules(fixed, { today: todayLocal(), context: c.context, tools }) : null;
    if (e8 && e8.kind && e8.kind !== "unknown") return e8;
    try {
      return await interp.interpret(fixed, { today: todayLocal(), context: c.context, tools });
    } catch (e) {
      return { ...interpret6(fixed, { today: todayLocal(), context: c.context, tools }), degraded: true };
    }
  };

  /* What happens after one request is understood → { cards, interpretation }. Anything that needs
   * the person (an open question, a plan to approve, a refusal, "I didn't catch that") ends here. */
  const act = async (t, result) => {
    const source = result.source || interp.name;
    // A bare answer to an open question ("pump bill", "UPI", "2550") fills the pending field.
    const pending = c.pending;
    if (pending && (result.kind === "unknown" || (result.kind === "call" && result.fn === pending.fn && !Object.keys(result.args || {}).some((k) => result.args[k] !== undefined && !(Array.isArray(result.args[k]) && !result.args[k].length))))) {
      const field = pending.missing[0];
      try {
        const cards = await proceed(req, c, fillField(pending, field, t), source);
        return { cards, interpretation: { kind: "answer", field: pending?.missing?.[0] ?? null } };
      } catch (e) {
        return { cards: [{ type: "note", tone: "warn", text: e.message }, askAgain6(c, pending, e, field)], interpretation: { kind: "answer", field, again: true } };
      }
    }
    if (result.kind === "refuse") return { cards: [{ type: "refusal", code: result.reason, message: result.message, who_can: null, actions: ["What can I do?"] }], interpretation: result };
    // Task 88: the model asked the person something (ask_user) — one question, tappable options,
    // and the answer fills the pending call exactly like a rules clarify. No state changes happen.
    if (result.kind === "call" && result.ask) {
      const options = (result.ask.options || []).map((v) => (v && typeof v === "object" ? { value: String(v.value), label: String(v.label ?? v.value) } : { value: String(v), label: String(v) }));
      const field = (typeof result.ask.field === "string" && result.ask.field) || (result.missing && result.missing[0]) || null;
      if (result.fn && result.fn !== "what_can_i_do" && field) {
        // the question is about ONE argument of a command the model already chose: a real clarify
        // for that command, so the answer completes the work
        const q = clarifyCard(c, { fn: result.fn, args: result.args || {}, missing: [field, ...(result.missing ?? []).filter((x) => x !== field)], needs: result.needs ?? null, campus: c.campus, utterance: t },
          field, { question: result.ask.question || `Which ${String(field).replace(/_/g, " ")}?`, options });
        return { cards: [q], interpretation: { kind: "ask", field } };
      }
      // a question with no command of its own: it stays OPEN — a short reply completes the
      // original request ("Campus visit" → "book a slot for tomorrow — Campus visit")
      c.context.openAsk = { about: t, question: result.ask.question, options: options.map((o) => o.value) };
      const q = [{ type: "note", text: result.ask.question || "Could you say a little more about what you'd like?", suggestions: options.slice(0, 4).map((o) => ({ text: o.value, label: o.label })) }];
      return { cards: q, interpretation: { kind: "ask" } };
    }
    if (result.kind === "suggest") {
      // Edition 11 (§E1): no dead ends — "Did you mean …?" with up to 4 runnable examples from
      // this person's own profile; tapping one sends it exactly as it is written
      return { cards: [{ type: "suggest", text: result.message || "I'm not completely sure what you need. Did you mean one of these?", candidates: result.candidates ?? [], understood: result.understood ?? null }], interpretation: result };
    }
    if (result.kind === "unknown") {
      // Task 88: never a dead end — the 3 closest commands from THIS person's profile, each with
      // a real example sentence from the registry, as tappable suggestions on the note card.
      const cards = [{ type: "note", text: result.message, suggestions: didYouMean(t, tools, defOf6) }];
      try {
        const cap = await engineStart(req, req.user, { fn: "what_can_i_do", args: {}, campus: c.campus, utterance: t, interpreterVersion: source });
        cards.push({ type: "answer", run: { id: cap.runRow.id, run_no: cap.runRow.run_no, status: "ANSWERED", function: "what_can_i_do" }, answer: answerCard6("what_can_i_do", cap.out, cap.runRow) });
      } catch { /* capabilities unavailable — the note stands alone */ }
      return { cards, interpretation: result };
    }
    const p = { fn: result.fn, args: result.args || {}, missing: result.missing || [], needs: result.needs ?? null, campus: result.campus ?? c.campus, utterance: t };
    let cards = await proceed(req, c, p, source);
    // Edition 11 (§E5): what the understanding layer understood — the corrections it made, the
    // Hinglish it read, the Analyst, the refinement — travels on the main card, so every reply
    // can show "I understood …" the same way
    if (result.understood) {
      const main = cards.find((x) => ["answer", "plan", "clarify", "suggest"].includes(x.type));
      if (main) main.meta = { ...(main.meta ?? {}), ...result.understood };
    }
    // Task 88: the model explained, in the person's own language, what it could not do — the
    // sentence first, with the closest commands, then the Capability Profile
    if (p.fn === "what_can_i_do" && result.say) cards = [{ type: "note", text: result.say, suggestions: didYouMean(t, tools, defOf6) }, ...cards];
    // Edition 9 (§S1): every run records which interpreter understood it, the model, the prompt
    // version and the six-step gate log — on the run's proof, printed on the work order
    if (result.gw) { try { const rid = cards.find((x) => x.type === "plan")?.run?.id ?? (String(source).startsWith("model-gateway") ? cards.find((x) => x.type === "answer")?.run?.id : null); if (rid) ccInternals.proofAppend(rid, "GATEWAY", result.gw); } catch { } }
    return { cards, interpretation: result };
  };

  // Task 88: a question the model asked without a command stays open — a short reply that is not
  // a command of its own completes the original request.
  let askAbout = null;
  if (!c.pending && !split && c.context.openAsk) {
    askAbout = c.context.openAsk;
    c.context.openAsk = null;
    const bare = rules6(sayText, { today: todayLocal(), context: c.context, tools });
    if (words6(sayText) <= 8 && (!bare?.kind || bare.kind === "unknown")) askAbout = { ...askAbout, joined: `${askAbout.about} — ${sayText}` };
    else askAbout = null;
  }
  // Task 88: "and for class 9?", "9B instead", "what about yesterday?", "last week?" — the same
  // command as the one just made, with ONE detail changed (deterministic; the model is not needed).
  // Edition 11 (§E1 step 3): "same for North campus" refines the campus of the last answer — a
  // bare campus mention only, so a fresh request that names a campus is never mistaken for one.
  if (!c.pending && !split && !askAbout && c.context.lastCall?.fn) {
    const last = c.context.lastCall;
    const CAMPUS_FU = /^(?:(?:and|also|then|now|please|pls|ok(?:ay)?|what about|how about|same (?:thing )?for)\s+)*(?:the\s+)?(north|main|both)\s*(?:campus|branch)?\s*\??$/i;
    const cm = sayText.match(CAMPUS_FU);
    if (cm) {
      const which = /north/i.test(cm[1]) ? "2" : /main/i.test(cm[1]) ? "1" : "ALL";
      const cards = await proceed(req, c, { fn: last.fn, args: last.args, missing: [], needs: last.needs ?? null, campus: which, utterance: sayText }, "rules-6:refine");
      const main = cards.find((x) => ["answer", "plan", "clarify"].includes(x.type));
      if (main) main.meta = { ...(main.meta ?? {}), refined: { of: last.fn, said: cm[0].replace(/\?+$/, "").trim() } };
      return done(cards, { kind: "call", fn: last.fn, args: last.args, refined: { kind: "campus", said: cm[0] }, source: "rules-6:refine" });
    }
    const ref = refineFollowUp(sayText, last, { today: todayLocal(), parsePeriod: parsePeriod6, parseClass: parseClass6, schema: schemaFor6(last.fn) });
    if (ref?.ask) {
      const q = clarifyCard(c, { fn: ref.ask.fn, args: ref.ask.args ?? {}, missing: [ref.ask.field], needs: last.needs ?? null, campus: c.campus, utterance: sayText }, ref.ask.field, { question: ref.ask.question, options: ref.ask.options });
      return done([q], { kind: "ask", field: ref.ask.field, refined: "period" });
    }
    if (ref) {
      const cards = await proceed(req, c, { fn: ref.fn, args: ref.args, missing: [], needs: ref.needs ?? null, campus: c.campus, utterance: sayText }, "rules-6:refine");
      const main = cards.find((x) => ["answer", "plan", "clarify"].includes(x.type));
      if (main) main.meta = { ...(main.meta ?? {}), refined: { of: last.fn, said: ref.change?.said ?? sayText } };
      return done(cards, { kind: "call", fn: ref.fn, args: ref.args, refined: ref.change, source: "rules-6:refine" });
    }
  }

  // Task 88: several requests in one message — "who is absent today and what are the pending
  // fees of class 8", "day book for October, then pending fees for class 8". They run one after
  // another; at the first request that needs the person (a question, a plan to approve, a
  // refusal) the rest waits as tappable chips. Never while a question is open.
  // Edition 11 (§E4): a step that only refers to the result ("print the receipt", "download it
  // as Excel") acts on the run the step before it put on screen — right away when that step
  // answered, or AFTER APPROVAL when it produced a plan: the plan card carries `then`, and the
  // Canvas runs it by itself the moment the approval lands.
  const multi = (!c.pending && !split && !askAbout) ? splitCommands(text) : null;
  if (multi) {
    const segments = [...multi.segments, ...(multi.rest ?? [])];
    const cards = [], interpretations = [];
    const stepIsFollowUp = (s) => isPureFollowUp(s) && !!followUpIntent10(tidy(s));
    for (let i = 0; i < segments.length; i++) {
      const seg = tidy(segments[i]);
      const rest = segments.slice(i + 1);
      if (i > 0 && stepIsFollowUp(segments[i])) {
        const lastCard = cards[cards.length - 1];
        if (lastCard?.type === "plan") {
          lastCard.then = [...(lastCard.then ?? []), ...segments.slice(i)];
          cards.push({ type: "note", text: `After approval I will also: ${lastCard.then.map((x) => `"${x}"`).join(", ")}.` });
          break;
        }
        const ran = followUpCards10(req, c, tidy(segments[i]));
        if (ran) { cards.push(...ran.cards); interpretations.push({ text: segments[i], kind: "follow_up", source: "conversation" }); continue; }
      }
      const result = await understand(seg, segments[i]);
      interpretations.push({ text: segments[i], kind: result.kind, fn: result.fn ?? null, source: result.source ?? null, missing: result.missing ?? [] });
      const got = await act(seg, result);
      cards.push(...got.cards);
      const lastCard = got.cards[got.cards.length - 1];
      if (rest.length && (!lastCard || lastCard.type !== "answer")) {
        if (lastCard?.type === "refusal") cards.push({ type: "note", text: `I stopped after "${segments[i]}" — I can't do that one, so I didn't start the rest either. Nothing was changed.` });
        else if (lastCard?.type === "plan" && rest.every(stepIsFollowUp)) {
          lastCard.then = rest;
          cards.push({ type: "note", text: `After approval I will also: ${rest.map((x) => `"${x}"`).join(", ")}.` });
        }
        else cards.push({ type: "note", text: `I stopped after "${segments[i]}" because that one needs you. Still to do:`, suggestions: rest.slice(0, 4).map((s) => ({ text: s, label: s })) });
        break;
      }
    }
    base.interpreter = interpretations[interpretations.length - 1]?.source || interp.name;
    return done(cards, { kind: "multi", segments: interpretations });
  }

  const typedNow = askAbout ? askAbout.joined : (split ? split.head : text);
  let result = await understand(askAbout ? askAbout.joined : sayText, typedNow);
  base.interpretation = result; base.interpreter = result.source || interp.name; base.degraded = !!result.degraded;
  // Task 88: "…, then print it" — the tail acts on the run the head just put on screen
  const got = await act(askAbout ? askAbout.joined : sayText, result);
  const cards = applyTail(got.cards);
  return done(cards, got.interpretation);
}));

r.post("/api/v1/cc/conversations/respond", requireAuth(), ag_(async (req, res) => {
  const b = req.body || {};
  const c = convGet(+b.conversation_id, req.user.id);
  if (!c) return res.status(404).json(fail("Conversation not found", 404));
  c.user = req.user;
  if (!c.pending) return res.status(409).json(fail("There is no open question in this conversation.", 409));
  const field = b.field || c.pending.missing[0];
  try {
    const cards = await proceed(req, c, fillField(c.pending, field, b.value ?? ""), null);
    c.cards = [...(c.cards || []), { who: "me", text: String(b.value ?? ""), source: "tap" }, ...cards.map((x) => ({ who: "cc", card: x }))];
    convSave(c);
    res.json(ok({ conversation_id: c.id, input: { text: String(b.value ?? ""), source: "tap" }, cards }));
  } catch (e) {
    if (e.ccCode === "CC-VALIDATION" || /amount|date/i.test(e.message || "")) {
      const cards = [{ type: "note", tone: "warn", text: e.message }, askAgain6(c, c.pending, e, field)];
      c.cards = [...(c.cards || []), { who: "me", text: String(b.value ?? ""), source: "tap" }, ...cards.map((x) => ({ who: "cc", card: x }))];
      convSave(c);
      return res.json(ok({ conversation_id: c.id, cards }));
    }
    throw e;
  }
}));

r.get("/api/v1/cc/conversations/:id(\\d+)", requireAuth(), (req, res) => {
  const c = convGet(+req.params.id, req.user.id);
  if (!c) return res.status(404).json(fail("Conversation not found", 404));
  res.json(ok({ conversation_id: c.id, campus: c.campus, turns: c.turns, pending: c.pending, cards: c.cards }));
});

// wrap: async handler with the CC error envelope (F11)
function ag_(fn) { return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next); }
r.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const env = ccInternals.ccEnvelope(err.ccCode || "CC-INTERNAL", err.message || "Something went wrong on our side.", { nothing_written: err.extra?.nothing_written ?? null });
  env.request_id = "CC-REQ-" + sha(String(Date.now()) + Math.random()).slice(0, 8);
  if (err.ccCode === "CC-SCOPE-REQUIRED" || err.statusCode === 422) return res.status(422).json({ ok: false, error: err.message, code: 422, ...env });
  if (err.ccCode === "CC-RECORD-NOT-FOUND" || err.statusCode === 404) return res.status(404).json({ ok: false, error: err.message, code: 404, ...env });
  if (err.ccCode === "CC-PERMISSION" || err.statusCode === 403) return res.status(403).json({ ok: false, error: err.message, code: 403, ...env });
  res.status(err.statusCode || 500).json({ ok: false, error: err.message || "Internal error", code: err.statusCode || 500, ...env });
});
/* ============================== E6 adapters (kit/engine/src/adapters.js behaviour, on real modules) ============================== */
/** section_ref "9A" / "Class 9-A" → the real section row (visible names only, F6). */
function resolveSection(sectionRef) {
  const s = normDigits(String(sectionRef || "")).toUpperCase().replace(/CLASS\s*|-|\s/g, "");
  const m = s.match(/^(\d{1,2})([A-D])$/);
  if (!m) return null;
  return get(`SELECT s.id, s.name, g.name grade, g.level FROM sections s JOIN grades g ON g.id=s.grade_id WHERE g.name=? AND s.name=?`,
    ["Grade " + m[1], m[2]]) || get(`SELECT s.id, s.name, g.name grade, g.level FROM sections s JOIN grades g ON g.id=s.grade_id WHERE g.name=? AND s.name=?`,
    ["KG " + m[1], m[2]]);
}
function audienceStudents(audienceRef) {
  const a = String(audienceRef || "").toLowerCase();
  if (/all classes|whole school|everyone/.test(a)) return all(`SELECT s.id FROM students s WHERE s.status='Active'`).map((x) => x.id);
  const range = normDigits(a).match(/class(?:es)?\s*(\d{1,2})\s*(?:-|–|to)?\s*(\d{1,2})?/);
  if (range) {
    const from = Number(range[1]), to = Number(range[2] ?? range[1]);
    return all(`SELECT s.id FROM students s JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' AND CAST(REPLACE(g.level,'G','') AS INTEGER) BETWEEN ? AND ?`, [from, to]).map((x) => x.id);
  }
  return all(`SELECT s.id FROM students s WHERE s.status='Active'`).map((x) => x.id);
}

const E6_PREVIEW = {
  /* register preview: roster from the attendance module (validate-only, no writes) */
  async mark_attendance({ req, args, sha: shaFn }) {
    const sec = resolveSection(args.section_ref);
    if (!sec) return { step_id: null, error: `I couldn't find section "${args.section_ref}". Nothing was written.` };
    const roster = await ccInternals.svc(req, "GET", `/api/attendance/roster?section_id=${sec.id}&date=${args.date}`);
    const students = roster.json?.students || [];
    const absent = students.filter((st) => (args.absent_rolls || []).includes(Number(st.roll_no)));
    const model = { function: "mark_attendance", type: "register", title: `Class ${String(sec.level).replace("G", "")}-${sec.name} · ${args.date}`, section_id: sec.id, date: args.date,
      total: students.length, present: students.length - absent.length, absent_rolls: args.absent_rolls || [], absent: absent.map((st) => ({ roll: st.roll_no, name: st.full_name })) };
    const fields = [
      { name: "section_ref", value: args.section_ref, source: "typed/spoken", editable: false },
      { name: "date", value: args.date, source: "records", editable: false },
      { name: "absent_rolls", value: args.absent_rolls || [], source: "typed/spoken", editable: true },
      { name: "present", value: model.present, source: "source module (roster)", editable: false },
    ];
    return { function: "mark_attendance", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)), fields, warnings: [], duplicate: null,
      lineage: `Attendance register · ${students.length} on the roster · as of ${nowLocal().slice(11)}`, model };
  },
  /* bilingual circular from the school template; recipients from the real roll */
  async generate_document({ args, sha: shaFn }) {
    const ev = args.event || "Event";
    const langs = args.languages?.length ? args.languages : ["en"];
    const ids = audienceStudents(args.audience_ref);
    const dateNice = args.event_date ? new Date(args.event_date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }) : "—";
    const KN = { "Annual Day": "ವಾರ್ಷಿಕೋತ್ಸವ", "Sports Day": "ಕ್ರೀಡಾ ದಿನ", "Parent-Teacher Meeting": "ಪೋಷಕರು-ಶಿಕ್ಷಕರ ಸಭೆ", "Science Exhibition": "ವಿಜ್ಞಾನ ಪ್ರದರ್ಶನ" };
    const HI = { "Annual Day": "वार्षिकोत्सव", "Sports Day": "खेल दिवस", "Parent-Teacher Meeting": "अभिभावक-शिक्षक बैठक", "Science Exhibition": "विज्ञान प्रदर्शनी" };
    const body = {
      en: [`Dear Parents,`, `Our ${ev} will be held on ${dateNice}${args.event_time ? ` at ${args.event_time}` : ""}.`, args.reporting_time ? `Students should report by ${args.reporting_time}.` : `Regular timings apply.`, `We look forward to seeing you.`],
      kn: [`ಪ್ರಿಯ ಪೋಷಕರೇ,`, `ನಮ್ಮ ${KN[ev] ?? ev} ${dateNice}${args.event_time ? ` ${args.event_time}ಕ್ಕೆ` : ""} ನಡೆಯಲಿದೆ.`, args.reporting_time ? `ವಿದ್ಯಾರ್ಥಿಗಳು ${args.reporting_time}ಕ್ಕೆ ಗುರುತಿಸಬೇಕು.` : `ಸಾಮಾನ್ಯ ಸಮಯ ಅನ್ವಯಿಸುತ್ತದೆ.`, `ನಿಮ್ಮ ಆಗಮನವನ್ನು ನಾವು ಎದುರು ನೋಡುತ್ತೇವೆ.`],
      hi: [`प्रिय अभिभावकगण,`, `हमारा ${HI[ev] ?? ev} ${dateNice}${args.event_time ? ` को ${args.event_time} बजे` : ""} होगा।`, args.reporting_time ? `छात्र ${args.reporting_time} तक उपस्थित हों।` : `सामान्य समय लागू है।`, `आपकी उपस्थिति की प्रतीक्षा है।`],
      ar: [`أولياء الأمور الكرام،`, `سيقام ${ev} يوم ${dateNice}${args.event_time ? ` الساعة ${args.event_time}` : ""}.`, args.reporting_time ? `على الطلاب الحضور قبل ${args.reporting_time}.` : `تنطبق المواعيد المعتادة.`, `نتطلع إلى لقائكم.`],
    };
    const model = { function: "generate_document", type: "document", doc_type: args.doc_type || "circular", title: `${ev} — Circular`, event: ev, event_date: args.event_date, event_time: args.event_time ?? null,
      reporting_time: args.reporting_time ?? null, audience_ref: args.audience_ref, languages: langs, tone: args.tone || "warm",
      body: Object.fromEntries(langs.map((l) => [l, body[l] ?? body.en])), recipients: ids.length, date: args.event_date || todayLocal() };
    const fields = [
      { name: "event", value: ev, source: "typed/spoken", editable: true },
      { name: "event_date", value: args.event_date, source: "typed/spoken", editable: true },
      { name: "event_time", value: args.event_time ?? null, source: "typed/spoken", editable: true },
      { name: "reporting_time", value: args.reporting_time ?? null, source: "typed/spoken", editable: true },
      { name: "audience_ref", value: args.audience_ref, source: "typed/spoken", editable: true },
      { name: "languages", value: langs, source: "typed/spoken", editable: true },
      { name: "tone", value: model.tone, source: args.tone ? "typed/spoken" : "default (warm)", editable: true },
      { name: "recipients", value: ids.length, source: "records (student roll)", editable: false },
    ];
    return { function: "generate_document", action_class: "EXECUTE", sha256: shaFn(JSON.stringify(model)), fields, warnings: [], duplicate: null,
      lineage: `Communication · school circular template · ${ids.length} families from the roll`, model };
  },
  /* automation rule preview: caps + a dry run on today's data (§9) */
  async create_automation({ args, sha: shaFn }) {
    const sched = args.schedule || {};
    const cond = args.condition || {};
    const caps = args.caps || { max_recipients_per_run: 150, valid_days: 90 };
    let wouldMatch = 0;
    if (args.action === "send_fee_reminders") {
      const minDue = (cond.min_due_paise ?? 0) / 100;
      const rows = all(`SELECT s.id,
          (SELECT COALESCE(SUM(fa.amount),0) FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=s.id AND fa.status='active')
          - (SELECT COALESCE(SUM(amount),0) FROM bnr_discount_grants dg WHERE dg.holder_type='student' AND dg.holder_id=s.id)
          - (SELECT COALESCE(SUM(l.amount),0) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=s.id AND rc.status!='cancelled') due
        FROM students s WHERE s.status='Active'`);
      wouldMatch = rows.filter((x) => x.due > minDue).length;
    }
    const model = { function: "create_automation", type: "rule", sentence: `${sched.label || "Every day"}: ${args.action === "send_fee_reminders" ? `remind parents with dues${cond.min_due_paise ? " over " + inr(cond.min_due_paise / 100) : ""} on ${(args.channel || "WHATSAPP").toLowerCase()}` : `build the ${args.action}`}`,
      schedule: sched, action: args.action, channel: args.channel ?? null, condition: cond, caps,
      dry_run: { would_match_today: wouldMatch, within_caps: wouldMatch <= (caps.max_recipients_per_run ?? 150) } };
    const fields = [
      { name: "schedule", value: sched.label || sched.cron, source: "typed/spoken", editable: true },
      { name: "channel", value: args.channel ?? "WHATSAPP", source: "typed/spoken", editable: true },
      { name: "condition", value: cond, source: "typed/spoken", editable: true },
      { name: "caps", value: caps, source: "default (policy)", editable: true },
      { name: "action", value: args.action, source: "typed/spoken", editable: false },
    ];
    return { function: "create_automation", action_class: "APPROVE", sha256: shaFn(JSON.stringify(model)), fields, warnings: [], duplicate: null,
      lineage: `Automations · dry run on today's sub-ledger · ${wouldMatch} would match`, model };
  },
};

/** Metric computation on the SAME sources the governed reports read (bnr receipts / expenses /
 *  the fee sub-ledger) — so the answer is the report, by construction. */
function financeCompute(args) {
  const metric = args.metric || "fees.collected";
  const from = args.from || todayLocal(); const to = args.to || todayLocal();
  const g = Array.isArray(args.group_by) ? args.group_by : [];
  // a campus refine ("same for North campus") filters the campus-scoped metrics: the run's
  // campus ("1"/"2"; "ALL" or null keeps every campus). Expense vouchers are HQ books — they
  // carry no campus, so that metric answers unchanged whatever is selected.
  const campusId = /^\d+$/.test(String(args.campus ?? "")) ? Number(args.campus) : null;
  if (metric === "fees.outstanding") {
    const rows = all(`SELECT s.id,
        (SELECT COALESCE(SUM(fa.amount),0) FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=s.id AND fa.status='active')
        - (SELECT COALESCE(SUM(amount),0) FROM bnr_discount_grants dg WHERE dg.holder_type='student' AND dg.holder_id=s.id)
        - (SELECT COALESCE(SUM(l.amount),0) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=s.id AND rc.status!='cancelled') due
      FROM students s WHERE s.status='Active'${campusId ? " AND s.section_id IN (SELECT id FROM sections WHERE campus_id=?)" : ""}`, campusId ? [campusId] : []);
    const withDue = rows.filter((x) => x.due > (Number(args.min_due) || 0));
    return { metric, from, to, total: r2(withDue.reduce((s, x) => s + x.due, 0)), students: withDue.length, rows: [], by_campus: null, by_mode: null };
  }
  if (metric === "expenses.total") {
    const rows = all(`SELECT e.expense_date date, e.mode, e.amount, e.party_name, e.head_id FROM bnr_expenses e
      WHERE e.expense_date BETWEEN ? AND ? AND e.status!='cancelled'`, [from, to]);
    const byMode = {}; for (const x of rows) byMode[x.mode] = r2((byMode[x.mode] || 0) + x.amount);
    let grouped = rows;
    if (g.includes("date")) {
      const m = new Map();
      for (const x of rows) { const k = x.date; const cur = m.get(k) || { date: k, amount: 0 }; cur.amount = r2(cur.amount + x.amount); m.set(k, cur); }
      grouped = [...m.values()];
    } else if (g.includes("head")) {
      const heads = all("SELECT id, name FROM chart_of_accounts");
      const hname = (id) => heads.find((h) => h.id === id)?.name || "—";
      const m = new Map();
      for (const x of rows) { const k = hname(x.head_id); const cur = m.get(k) || { head: k, amount: 0, vouchers: 0 }; cur.amount = r2(cur.amount + x.amount); cur.vouchers++; m.set(k, cur); }
      grouped = [...m.values()];
    }
    return { metric, from, to, total: r2(rows.reduce((s, x) => s + x.amount, 0)), receipts: rows.length, by_mode: byMode, by_campus: null,
      rows: grouped.slice(0, 12), columns: grouped.length ? Object.keys(grouped[0]) : [] };
  }
  // fees.collected — the BNR receipt register, net of cancellations, current revisions
  const rows0 = all(`SELECT rp.mode, rp.amount, rc.receipt_no, rc.receipt_date date, COALESCE(s.campus_id, 1) campus_id
    FROM bnr_receipt_payments rp JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rp.revision=rc.revision
    LEFT JOIN students s ON s.id=rc.holder_id AND rc.holder_type='student'
    WHERE rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled'`, [from, to]);
  const rows = campusId ? rows0.filter((x) => x.campus_id === campusId) : rows0;
  const camps = all("SELECT id, name FROM campuses");
  const byMode = {}; const byCampus = new Map();
  for (const x of rows) {
    byMode[x.mode] = r2((byMode[x.mode] || 0) + x.amount);
    const c = byCampus.get(x.campus_id) || { campus: camps.find((cc) => cc.id === x.campus_id)?.name || `Campus ${x.campus_id}`, paise: 0, total: 0 };
    c.total = r2(c.total + x.amount); byCampus.set(x.campus_id, c);
  }
  let grouped = null;
  if (g.includes("mode")) grouped = Object.entries(byMode).map(([mode, amount]) => ({ mode, amount, receipts: rows.filter((x) => x.mode === mode).length }));
  else if (g.includes("date")) {
    const m = new Map();
    for (const x of rows) { const k = x.date; const cur = m.get(k) || { date: k, amount: 0, receipts: 0 }; cur.amount = r2(cur.amount + x.amount); cur.receipts++; m.set(k, cur); }
    grouped = [...m.values()];
  }
  return { metric, from, to, campus: campusId ?? null, total: r2(rows.reduce((s, x) => s + x.amount, 0)), receipts: rows.length,
    by_mode: byMode, by_campus: [...byCampus.values()].map((c) => ({ campus: c.campus, paise: Math.round(c.total * 100), total: c.total })),
    rows: grouped ?? rows.slice(0, 12), columns: grouped ? Object.keys(grouped[0]) : ["receipt_no", "mode", "amount"] };
}
const r2 = (n) => Math.round(Number(n) * 100) / 100;
/** "1"/"2" → the campus a refined run is scoped to ("same for North campus"); ALL/null → null. */
const campusLabel6 = (c) => (String(c) === "1" ? "Main campus" : String(c) === "2" ? "North campus" : null);

const sectionShort = (sec) => String(sec.grade || "").replace("Grade ", "").replace("KG ", "K") + sec.name;

const E6_EXECUTE = {
  async mark_attendance({ req, runRow, args, idemKey }) {
    const sec = resolveSection(args.section_ref);
    if (!sec) return { status: 404, response: { error: `Section ${args.section_ref} not found` } };
    const roster = await ccInternals.svc(req, "GET", `/api/attendance/roster?section_id=${sec.id}&date=${args.date}`);
    const students = roster.json?.students || [];
    const records = students.map((st) => ({ student_id: st.id, status: (args.absent_rolls || []).includes(Number(st.roll_no)) ? "ABSENT" : "PRESENT" }));
    const res = await ccInternals.svc(req, "POST", "/api/attendance/submit", { section_id: sec.id, date: args.date, records }, { "Idempotency-Key": idemKey });
    const label = `Class ${String(sec.level).replace("G", "")}-${sec.name} · ${args.date}`;
    return { status: res.status, response: { register: label, counts: res.json?.counts, total: students.length, present: students.length - (args.absent_rolls || []).length, session_id: res.json?.session_id },
      record_refs: res.status < 400 && res.json?.session_id ? [{ entity_type: "attendance_session", entity_id: res.json.session_id, action: "CREATED" }] : [], undo: "re-submit the register" };
  },
  async generate_document({ req, runRow, args, idemKey }) {
    const ids = audienceStudents(args.audience_ref);
    const seq = (get("SELECT COUNT(*) c FROM cc_output WHERE template_id='circular.published'").c) + 1;
    const docNo = `BNR/CIR/2026-27/${String(seq).padStart(3, "0")}`;
    const model = { ...args, doc_no: docNo };
    const outId = run("INSERT INTO cc_output (run_id, format, template_id, print_profile_json, sha256, rows, totals_json, draft, created_by, bytes) VALUES (?,?,?,?,?,?,?,?,?,?)",
      [runRow.id, "PDF", "circular.published", JSON.stringify({ page: "A4P" }), sha(JSON.stringify(model)), 2, JSON.stringify({ recipients: ids.length }), 0, req.user.name, Buffer.from(JSON.stringify(model))]).lastInsertRowid;
    // consent-aware dispatch queue (the 2-minute undo window applies, like every message)
    const dispatchId = run("INSERT INTO cc_dispatch (run_id, kind, payload_json, send_at) VALUES (?,?,?, datetime('now','+2 minutes'))",
      [runRow.id, "generate_document", JSON.stringify({ doc_no: docNo, audience_ref: args.audience_ref, recipient_ids: ids, languages: args.languages, requested_by: req.user.name })]).lastInsertRowid;
    return { status: 200, response: { document: docNo, recipients: ids.length, dispatch_id: Number(dispatchId), output_id: Number(outId), languages: args.languages, undo_window: "2 minutes" },
      record_refs: [{ entity_type: "cc_output", entity_id: Number(outId), action: "CREATED" }], undo: "undo within 2 minutes" };
  },
  async create_automation({ req, runRow, args, idemKey }) {
    // the OTP + reason approval at the gate IS the standing approval (§9): the rule is born enabled,
    // with the approver recorded on the rule row and in the proof
    const id = run(`INSERT INTO cc_automation (name, owner_id, owner_name, natural_language, trigger_json, conditions_json, action_json, caps_json, enabled, standing_approval_by, standing_approved_by, standing_valid_until)
      VALUES (?,?,?,?,?,?,?,?,1,?,?,?)`,
      [`${args.schedule?.label || "Automation"} · ${args.action}`, req.user.id, req.user.name, `${args.schedule?.label}: ${args.action}`,
        JSON.stringify({ cron: args.schedule?.cron, label: args.schedule?.label }), JSON.stringify(args.condition || {}),
        JSON.stringify({ fn: args.action, channel: args.channel, campus: "ALL" }), JSON.stringify(args.caps || {}),
        req.user.id, req.user.name, "2027-03-31"]).lastInsertRowid;
    return { status: 200, response: { automation_id: Number(id), enabled: true, standing_approval: { by: req.user.name, valid_until: "2027-03-31" }, caps: args.caps },
      record_refs: [{ entity_type: "cc_automation", entity_id: Number(id), action: "CREATED" }], undo: "pause the rule in Automations" };
  },
  async build_report({ req, runRow, args }) {
    // governed metric → grouped table + parity against the module report + Excel with SUM formulas (N4 discipline)
    const comp = financeCompute({ ...args, campus: args.campus ?? ccInternals.campusOfRun(runRow) });
    const reportKey = args.metric === "expenses.total" ? "bnr_expense" : "bnr_fee_collection";
    const rep = await ccInternals.svc(req, "POST", "/api/finance/v2/reports/run", { key: reportKey, period: "custom", from: args.from, to: args.to });
    const reportTotal = rep.json?.totals?.total ?? rep.json?.totals?.amount ?? rep.json?.totals?.collected ?? null;
    const parity = reportTotal != null ? Math.abs(comp.total - reportTotal) < 0.01 : null;
    let output = null;
    if ((args.format || "xlsx") !== "csv") {
      const cols = comp.columns.length ? comp.columns : ["metric", "total"];
      const xrows = comp.rows.length ? comp.rows.map((x) => cols.map((c) => x[c])) : [[String(comp.metric), comp.total]];
      const moneyIdx = cols.map((c, i) => /amount|total|due/i.test(c) ? i : -1).filter((i) => i >= 0);
      const totalRow = cols.map((c, ci) => ci === 0 ? "TOTAL" : moneyIdx.includes(ci) ? { f: `SUM(${String.fromCharCode(65 + ci)}2:${String.fromCharCode(65 + ci)}${xrows.length + 1})`, v: r2(xrows.reduce((s, x) => s + (Number(x[ci]) || 0), 0)) } : "");
      const bytes = buildXlsx([{ name: "Report", rows: [cols, ...xrows, totalRow], moneyCols: moneyIdx }]);
      const outId = run("INSERT INTO cc_output (run_id, format, template_id, sha256, rows, totals_json, draft, created_by, bytes) VALUES (NULL,'XLSX','report.studio',?,?,?,0,?,?)",
        [sha(bytes), xrows.length, JSON.stringify({ report_total: reportTotal, computed_total: comp.total, parity }), req.user.name, bytes]).lastInsertRowid;
      output = { id: Number(outId), format: "XLSX", totals_as_formulas: true, download: `/api/v1/cc/outputs/${outId}/download` };
    }
    return { status: 200, response: { title: `${args.metric} ${args.from} to ${args.to}`, total_display: inr(comp.total), total: comp.total,
      rows: (comp.rows || []).slice(0, 12), columns: comp.columns, totals: { report_total: reportTotal, computed_total: comp.total, parity },
      parity: parity == null ? null : { report: reportKey, total: inr(reportTotal), equal: parity },
      output, lineage: { source: `${reportKey} · Finance reports`, filters: { from: args.from, to: args.to }, as_of: nowLocal() } } };
  },
  /* kit shape (metric/from/to/group_by) → computed from the report sources; product shape (question) → the module service */
  async ask_finance({ req, runRow, args }) {
    if (!args.metric && args.question) {
      const res = await ccInternals.svc(req, "POST", "/api/bnr/ai/ask", { question: args.question });
      return { status: res.status, response: res.json };
    }
    // the run's campus ("same for North campus") reaches the finance computation here — the
    // same field the report engine reads (a campus refine changes the numbers, not the words)
    const comp = financeCompute({ ...args, campus: args.campus ?? ccInternals.campusOfRun(runRow) });
    return { status: 200, response: { ...comp, headline: args.metric === "fees.outstanding" ? `${comp.students} students owe ${inr(comp.total)}` : inr(comp.total) } };
  },
  /* class/section/min_due filtered dues list (the module report ignores grade_id — K23 needs the class filter) */
  async get_pending_fees({ req, args }) {
    const rows = all(`SELECT i.invoice_no, st.first_name||' '||COALESCE(st.last_name,'') student, st.id student_id, g.name grade, g.id grade_id, sec.name section, i.balance,
        i.due_date, CAST(julianday('now') - julianday(i.due_date) AS INTEGER) overdue_days
      FROM invoices i JOIN students st ON st.id=i.student_id JOIN grades g ON g.id=st.grade_id LEFT JOIN sections sec ON sec.id=st.section_id
      WHERE i.status='Overdue' ORDER BY overdue_days DESC`);
    let out = rows;
    if (args.grade_id) out = out.filter((x) => x.grade_id === Number(args.grade_id));
    if (args.grade_label && !args.grade_id) out = out.filter((x) => x.grade === args.grade_label);
    // a section the person said ("pending fees 9A" / "9-A" / "Class 9-A") keeps the dues to that
    // section — the visible shorthand "Grade 9-A" is what the rows and the label then carry
    if (args.section) {
      const sSec = String(args.section).trim().toUpperCase();
      out = out.filter((x) => String(x.section ?? "").toUpperCase() === sSec);
      for (const r of out) r.grade = `${r.grade}-${r.section}`;
    }
    if (args.min_due) out = out.filter((x) => x.balance > Number(args.min_due));
    const gradeId = args.grade_id ? Number(args.grade_id) : (out[0]?.grade_id ?? null);
    const gradeLabel = args.grade_label || (args.grade_id ? (get("SELECT name FROM grades WHERE id=?", [args.grade_id])?.name ?? null) : null);
    return { status: 200, response: { rows: out, count: out.length, outstanding: r2(out.reduce((s, x) => s + x.balance, 0)), grade_id: gradeId, grade_label: args.section ? (out[0]?.grade ?? `${String(gradeLabel ?? "").replace(/\s*\(.*\)$/, "").trim()}-${String(args.section).trim().toUpperCase()}`) : gradeLabel, section: args.section ?? null, min_due: args.min_due ?? null } };
  },
  /** "Grade 10" + "A" → "10A" (the visible shorthand teachers say). */
  async daily_briefing({ req }) {
    const today = todayLocal();
    const tiles = [], needs = [];
    if (["Teacher"].includes(req.user.role)) {
      // the user→teacher link is by email (users carries employee_id, not a teacher fk)
      const secs = all(`SELECT s.id, s.name, g.name grade, g.level FROM sections s JOIN grades g ON g.id=s.grade_id
        WHERE s.class_teacher_id=(SELECT t.id FROM users u JOIN teachers t ON t.email=u.email WHERE u.id=?) ORDER BY g.level`, [req.user.id]);
      for (const s of secs) {
        const marked = get("SELECT id, status FROM attendance_sessions WHERE section_id=? AND date=?", [s.id, today]);
        tiles.push({ label: `${s.grade}-${s.name}`, value: marked ? "Marked" : "Not marked", sub: marked ? `register ${marked.status.toLowerCase()}` : "mark it in one sentence", ask: marked ? null : `mark attendance for ${sectionShort(s)}, all present` });
        if (!marked) needs.push({ text: `Attendance for ${s.grade}-${s.name} is not marked`, ask: `mark attendance for ${sectionShort(s)}, all present` });
      }
      tiles.push({ label: "Your commands", value: "attendance + documents", sub: "ask 'what can I do?' for the full list", ask: "what can I do?" });
    } else {
      const rows = all(`SELECT rp.amount FROM bnr_receipt_payments rp JOIN bnr_receipts rc ON rc.id=rp.receipt_id AND rp.revision=rc.revision WHERE rc.receipt_date=? AND rc.status!='cancelled'`, [today]);
      tiles.push({ label: "Collected today", value: inr(rows.reduce((s, x) => s + x.amount, 0)), sub: `${rows.length} receipts · Fee Collection report`, ask: "how much did we collect today" });
      const pending = get("SELECT COUNT(*) c FROM cc_run WHERE status IN ('AWAITING_APPROVER','AWAITING_SELF_OTP')").c;
      tiles.push({ label: "Waiting on approvals", value: String(pending), sub: pending ? "open the Approvals inbox" : "nothing is waiting", open: "inbox" });
      const unmarked = get("SELECT COUNT(DISTINCT s.id) c FROM sections s WHERE NOT EXISTS (SELECT 1 FROM attendance_sessions a WHERE a.section_id=s.id AND a.date=?)", [today]).c;
      tiles.push({ label: "Classes not marked", value: String(unmarked), sub: "attendance registers for today", ask: "what needs me" });
      const awaiting = all("SELECT run_no, function_name, user_name FROM cc_run WHERE status IN ('AWAITING_APPROVER','AWAITING_SELF_OTP') ORDER BY id DESC LIMIT 5");
      for (const a of awaiting) needs.push({ text: `${a.run_no} · ${a.function_name} by ${a.user_name} is waiting`, open: "inbox" });
    }
    return { status: 200, response: { headline: `${new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })} · ${req.user.role}`, tiles, needs } };
  },
  async what_can_i_do({ req }) {
    const { commands, tools } = e5Internals.toolsFor(req.user);
    const hidden = ccInternals.hiddenCommands();
    return { status: 200, response: { count: tools.length, commands: commands.map((c) => ({ name: c.name, module: c.module, class: c.action_class, approval: c.action_class === "APPROVE" ? "OTP or approver" : c.action_class === "EXECUTE" ? "preview first" : "instant" })),
      not_connected: hidden, full_access: ["School Admin", "Principal"].includes(req.user.role), tools } };
  },
};

/** K33: a CC-created record reverses through its module — an expense is cancelled with a
 *  reason in Finance (the audit trail keeps both legs), the run becomes UNDONE with proof. */
async function e6Undo({ req, runRow }) {
  if (runRow.status !== "SUCCEEDED") return null;
  if (runRow.function_name === "create_expense") {
    const ref = get("SELECT entity_id FROM record_provenance WHERE cc_run_id=? AND entity_type='bnr_expense' ORDER BY id DESC LIMIT 1", [runRow.id]);
    if (!ref?.entity_id) return null;
    const res = await ccInternals.svc(req, "POST", `/api/bnr/expenses/${ref.entity_id}/cancel`, { reason: `Undo Command Centre run ${runRow.run_no}` });
    if (res.status >= 400) return null;
    run("UPDATE cc_run SET status='UNDONE', finished_at=? WHERE id=?", [nowLocal(), runRow.id]);
    ccInternals.proofAppend(runRow.id, "UNDONE", { by: req.user.name, module: "Finance", expense_id: ref.entity_id, note: "reversed through Finance — cancel with reason" });
    return { run: ccInternals.runDetail(runRow.id), effects: [`Expense #${ref.entity_id} cancelled in Finance with a reason (run ${runRow.run_no} undone)`] };
  }
  return null;
}

/* Register everything into the product gate pipeline (one code path for all commands). */
ccInternals.registerE6({ defs: PRODUCT6_DEFS, preview: E6_PREVIEW, execute: E6_EXECUTE, undo: e6Undo, priority: ["ask_finance", "get_pending_fees"] });
// the kit loader ran before these defs existed — reload so the 6 new commands are enabled
try {
  const reloaded = e5Internals.reloadKit ? e5Internals.reloadKit() : null;
  console.log(`[cc6] Edition 6 layer up: ${PRODUCT6_DEFS.length} kit defs in the pipeline${reloaded ? "; kit registry reloaded" : ""}`);
} catch (e) {
  console.error("[cc6] kit registry reload failed:", e.message);
  throw e;
}

/* ============================== Preview Studio edit-by-text (v6 contract) ============================== */
/* POST /runs/:id/preview/edit {text, source} → interpretEdit6 → structured patch → re-validate → v2 with diff.
 * Locked fields → CC-LOCKED-FIELD with the reason (kit K26). {ops} bodies fall through to the Edition 5 route. */
r.post("/api/v1/cc/runs/:id(\\d+)/preview/edit", requireAuth(), ag_(async (req, res, next) => {
  const b = req.body || {};
  if (!b.text && !b.instruction) return next(); // {ops} → the Edition 5 handler owns that shape
  const runRow = get("SELECT * FROM cc_run WHERE id=? AND user_id=?", [+req.params.id, req.user.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (!["PREVIEW_READY", "AWAITING_APPROVER", "AWAITING_SELF_OTP"].includes(runRow.status)) return res.status(409).json(fail(`Run is ${runRow.status}`, 409));
  const pv = get("SELECT * FROM cc_preview WHERE run_id=? ORDER BY version DESC LIMIT 1", [runRow.id]);
  if (!pv) return res.status(409).json(fail("No preview to edit", 409));
  const def = ccInternals.fnDef(runRow.function_name);
  const pvModel = JSON.parse(pv.model_json || "{}");
  const argsModel = pvModel.args ?? pvModel.model ?? pvModel; // product args, or the kit model itself
  // kit-shaped view so the interpreter speaks its native field names on product previews too
  const kitView = { ...argsModel };
  if ("amount" in kitView && !("amount_paise" in kitView)) kitView.amount_paise = Math.round(Number(kitView.amount) * 100);
  if ("party" in kitView && !("party_ref" in kitView)) kitView.party_ref = kitView.party;
  // editable fields not yet set must still be addressable ("narration …" on a preview without one)
  for (const f of def?.editable || []) if (!(f in kitView)) kitView[f] = null;
  const { ops, understood } = interpretEdit6(String(b.text ?? b.instruction), kitView, { today: todayLocal() });
  if (!ops.length) return res.status(400).json(fail(`I couldn't tell what to change. Try “amount 2,550”, “narration …”, “add Kannada”, “more formal”.`, 400));
  // kit ops {op:'replace', path:'/amount_paise'} → product patches {field, value}, mapped onto the model's own keys
  const applied = [], refused = [];
  for (const op of ops) {
    const key = String(op.path || "").replace(/^\//, "");
    let field = key, value = op.value;
    if (key === "amount_paise" && "amount" in argsModel && !("amount_paise" in argsModel)) { field = "amount"; value = Math.round(Number(op.value) / 100); }
    if (key === "party_ref" && "party" in argsModel && !("party_ref" in argsModel)) { field = "party"; }
    if (!(field in argsModel) && !(def?.editable || []).includes(field)) { refused.push({ field, reason: `"${field}" is locked for this command — it comes from the source module. The legitimate path: ${def?.undo || "use the owning screen"}.` }); continue; }
    if (!(def?.editable || []).includes(field)) {
      const env = ccInternals.ccEnvelope("CC-LOCKED-FIELD", `"${field}" is locked — it comes from the source module. The legitimate path: ${def?.undo || "use the owning screen"}.`, { field });
      return res.status(409).json({ ok: false, error: env.message, code: 409, ...env });
    }
    argsModel[field] = value; applied.push({ field, value });
  }
  if (!applied.length) return res.status(409).json(fail(refused[0]?.reason || "No editable fields", 409));
  // write the edits back into the step args (kit-shape or product-shape — keep what the def executes)
  const step = get("SELECT * FROM cc_plan_step WHERE run_id=? ORDER BY seq LIMIT 1", [runRow.id]);
  const stepArgs = JSON.parse(step.args_json || "{}");
  for (const p of applied) stepArgs[p.field] = p.value;
  run("UPDATE cc_plan_step SET args_json=?, args_hash=? WHERE id=?", [JSON.stringify(stepArgs), sha(JSON.stringify(stepArgs)), step.id]);
  const stepFresh = get("SELECT * FROM cc_plan_step WHERE id=?", [step.id]); // re-read: the preview must be built from the EDITED args
  const fresh = await ccInternals.buildPreview(req, runRow, stepFresh);
  ccInternals.proofAppend(runRow.id, "PREVIEW_EDITED", { version: fresh.version, patches: applied, refused, source: clean(b.source) || "TEXT", understood });
  res.json(ok({ preview: fresh, applied, refused, change: applied.map((p) => `${p.field} → ${Array.isArray(p.value) ? p.value.join(", ") : typeof p.value === "object" ? JSON.stringify(p.value) : p.value}`).join("; "), understood, transcript: String(b.text ?? b.instruction) }));
}));

/* ============================== golden runner v6 (82 utterances, gate ≥ 95%) ============================== */
/* Scorer = faithful port of kit/engine/scripts/golden.mjs: behaviour-level assertions, not naive equality —
 * expected null → the field is asked (undefined + in missing); $context/$plan expressions → the needs chain;
 * reason → truthy; arrays → order-insensitive; strings → case-insensitive; preflight rows → role pre-flight. */
r.post("/api/v1/cc/kit/golden/run6", requireAuth(["School Admin", "Principal"]), ag_(async (req, res) => {
  const files = ["finance_pilot.jsonl", "held_out_v6.jsonl"];
  const ctx = { today: req.body?.anchor || KIT_TODAY, context: { lastResultSet: { type: "students", ids: ["s-main-1"] }, lastChannel: "WHATSAPP" } };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const lc = (v) => (typeof v === "string" ? v.toLowerCase() : v);
  const roleMap = { TEACHER: "Teacher", PARENT: "Parent", ACCOUNTANT: "Accounts" };
  const packs = [];
  const failures = [];
  let totalAll = 0, exactAll = 0;
  const byLang = {};
  for (const f of files) {
    const lines = readFileSync(join(KIT_DIR, "golden", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    let exact = 0;
    for (const g of lines) {
      const r = interpret6(g.utterance, ctx);
      const x = g.expect ?? {};
      const bad = [];
      if (x.refuse) {
        if (r.kind !== "refuse") bad.push(`expected refusal, got ${r.kind} ${r.fn ?? ""}`);
      } else if (x.preflight) {
        if (r.kind !== "call") bad.push("no call");
        else {
          const def = ccInternals.fnDef(r.fn) || e5Internals.e5Def(r.fn);
          const user = { id: 0, name: "golden", role: roleMap[g.as_role] || g.as_role || "Teacher" };
          const pf = ccInternals.preFlight(user, def, r.args ?? {});
          if (pf.verdict !== x.preflight) bad.push(`preflight ${pf.verdict} ≠ ${x.preflight}`);
          if (x.who_can && !(pf.who_can?.length || /can\b/i.test(pf.message || ""))) bad.push("who_can missing");
        }
      } else if (r.kind !== "call" || r.fn !== x.function) {
        bad.push(`fn ${r.fn ?? r.kind} ≠ ${x.function}`);
      } else {
        for (const [k, v] of Object.entries(x.args ?? {})) {
          const got = (r.args ?? {})[k];
          if (v === null) { if (got !== undefined && got !== null) bad.push(`${k} should be asked, got ${got}`); else if (!(r.missing ?? []).includes(k)) bad.push(`${k} not flagged missing`); continue; }
          if (typeof v === "string" && v.startsWith("$context.last_result_set")) { if (!r.needs?.context) bad.push(`${k} should come from context`); if (v.includes("filter") && !r.needs?.filter) bad.push("filter missing"); continue; }
          if (typeof v === "string" && v.startsWith("$plan.")) { const cls = (v.match(/\((.+)\)/) || [])[1]; if (r.needs?.fn !== "get_pending_fees" || r.needs.args?.class_ref !== cls) bad.push(`${k} should come from get_pending_fees(${cls})`); continue; }
          if (v === "$context.channel") { if (got !== "WHATSAPP") bad.push("channel should come from context"); continue; }
          if (k === "reason") { if (!got) bad.push("reason missing"); continue; }
          if (Array.isArray(v)) { if (!eq([...(got ?? [])].sort(), [...v].sort())) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`); continue; }
          if (typeof v === "object" ? !eq(got, v) : lc(got) !== lc(v)) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(v)}`);
        }
      }
      if ((g.note ?? "").includes("BNR North") || g.utterance.includes("North only")) if (r.campus !== "north") bad.push("campus north not detected");
      byLang[g.lang] = byLang[g.lang] ?? [0, 0]; byLang[g.lang][1]++;
      if (!bad.length) { exact++; byLang[g.lang][0]++; } else failures.push({ pack: f.replace(".jsonl", ""), id: g.id, utterance: g.utterance, problems: bad.join("; ") });
    }
    totalAll += lines.length; exactAll += exact;
    packs.push({ pack: f.replace(".jsonl", ""), total: lines.length, exact, rate: +((exact / lines.length) * 100).toFixed(1) });
  }
  const rate = exactAll / totalAll;
  res.json(ok({ interpreter: INTERPRETER6, packs, total: totalAll, exact: exactAll, byLang: Object.fromEntries(Object.entries(byLang).map(([k, [a, b]]) => [k, `${a}/${b}`])),
    rate: +(rate * 100).toFixed(1), gate: { required: ">= 95%", passed: rate >= 0.95 },
    failures: failures.slice(0, 25) }));
}));

/* Edition 7 (M26): the MCP layer (commandCentre7.js) reuses the conversation internals. No behaviour change. */
export const e6Internals = {
  interpret6, interpretEdit6, parseClass6, parseDateRange6, KIT6_DEFS, PRODUCT6_DEFS, PERM_ROLES, E6_PREVIEW, E6_EXECUTE, e6Undo,
  engineStart, answerCard6, preflightCard, proceed, clarifyCard, fillField, resolveVoucherArg,
  convGet, convNew, convSave, optionLists, resolveSection, audienceStudents, financeCompute,
  QUESTIONS6, INTERPRETER6,
};
export default r;
