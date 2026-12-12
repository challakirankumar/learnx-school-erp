// Edition 11 · The understanding layer (PDF §E1, prompt M37) — pure functions that wrap whatever
// interpreter sits behind them (the deterministic rules or the model gateway), so the Command
// Centre copes with the way people actually type:
//   1 · Clean   — short forms ("amt", "yday", "attnd"), Hinglish ("aaj kitna collection hua",
//                 "kal ka kharcha", "pichhle mahine") and spelling ("collction", "attendence",
//                 "recipt") fixed against the command vocabulary. Names, numbers and the school's
//                 own words (fee heads, vendors, houses) are never touched. Every correction is
//                 reported back and shown to the person.
//   2 · Route   — parents reach only their own children's commands; a teacher's "my class"
//                 resolves to their own sections; analytical questions go to the Analyst.
//   3 · Suggest — when nothing matched: up to 4 runnable example sentences from the person's own
//                 Capability Profile ("Did you mean …?"). Vague text never becomes a total.
// Same contract as kit-v11 engine/src/understand.js; the DB-touched parts (childIds, sections,
// the school word list) are injected by routes/commandCentre12.js, so this file stays pure.
import { parseAnalysis, ANALYTIC_CUE } from "./cc-analyst.js";

/* ── the command vocabulary (what a typo may become) and the words that are never "corrected" ── */
const DOMAIN = `collection collections collected attendance absent absentees present defaulters defaulter receipt receipts voucher vouchers expense expenses expenditure
register report reports statement students student teacher teachers timetable enquiry enquiries admission admissions certificate certificates salary salaries transport library
overdue circular payment payments cheque concession reminder reminders outstanding pending balance monthly yesterday today tomorrow january february march april june july august
september october november december compare comparison average highest lowest trend analysis analyse analyze schedule examination exams tickets seating substitute substitutes
leave approve generate download excel print statement campus section class classes marks subject subjects mathematics science english kannada hindi electricity diesel maintenance
vendor vendors fees summary overview performance percentage previous quarter academic morning payment amount please collect record transaction transfer route routes bus available
seats document documents principal accountant parents parent daughter children notify inform message whatsapp briefing weakest strongest increase decrease dropped growth
yesterday's today's week weekly daily month timetable analysis briefing absentees defaulters excel spreadsheet`.split(/\s+/);
// Real words that sit one letter away from a school term: never "corrected" (kit SAFE list) —
// the school's own words are added at boot (fee heads, vendors, house names, local terms).
const SAFE = new Set("preset presets electrician electricians technician connect connected connection expanse resort camps selection massage recent resent prevent dally assent patent".split(" "));
const NAMES = new Set(); // fed from the DB at boot — a name is never "corrected"
export function _setProtected({ names = [], words = [] } = {}) {
  for (const n of names) if (/^[A-Za-z]{3,}$/.test(n)) NAMES.add(n.toLowerCase());
  for (const w of words) SAFE.add(String(w).toLowerCase());
}

/* short forms → the word the commands use (about 50, as in the kit) */
const SHORT = { amt: "amount", rcpt: "receipt", rcp: "receipt", coll: "collection", colln: "collection", att: "attendance", attnd: "attendance", attn: "attendance", yday: "yesterday", yest: "yesterday", ystrdy: "yesterday",
  tmrw: "tomorrow", tmr: "tomorrow", tomo: "tomorrow", tdy: "today", pls: "please", plz: "please", cls: "class", stud: "students", stds: "students", tchr: "teacher", mth: "month", rpt: "report", xls: "excel", xl: "excel",
  txn: "transaction", avg: "average", yr: "year", wk: "week", bal: "balance", "&": "and", u: "you", r: "are", ur: "your", hw: "how", wat: "what", wht: "what", abt: "about", shw: "show" };
// Hinglish → English (whole phrases first; "kal" is read by the verb's tense, never guessed).
// Kept small and explicit; the model gateway handles the long tail.
const HINGLISH = [[/\bpichhle (mahine|month)\b/g, "last month"], [/\bis (mahine|month)\b/g, "this month"], [/\bpichhle hafte\b/g, "last week"], [/\baaj\b/g, "today"],
  [/\bkal\b(?=.*\b(hua|hui|tha|thi|the|mila|mili|aaya|aayi|aaye|aai|gaya|gayi|collect|collected|jama|kharcha|spent|absent)\b)/g, "yesterday"], [/\bkal\b/g, "tomorrow"], [/\b(kitna|kitne|kitni)\b/g, "how much"], [/\b(fees? )?jama( hua| hui| kiya)?\b/g, "collected"],
  [/\bkharcha\b/g, "expenses"], [/\b(baki|baaki|bakaya)\b/g, "dues"], [/\b(bachche|bacchon|bachchon|vidyarthi)\b/g, "students"], [/\b(gair ?hazir|ghair ?haazir|anupasthit)\b/g, "absent"], [/\bchutti\b/g, "leave"],
  [/\b(dikhao|dikha do|batao|bata do|bataiye|dikhaiye)\b/g, "show"], [/\brasid\b/g, "receipt"], [/\bhisab\b/g, "statement"], [/\bkaun\b/g, "which"], [/\bsabse (zyada|jyada)\b/g, "highest"], [/\bsabse kam\b/g, "lowest"], [/\bka\b|\bki\b|\bke\b|\bhua\b|\bhai\b|\bthe\b(?= \?|$)/g, " "]];
const POLITE = /^(hi|hello|hey|ok(ay)?|so|please|pls|kindly|can you( please)?|could you( please)?|would you( please)?|i (want|would like|need) to (know|see|check)|i want|i need|tell me|let me know|show me)[\s,]+/i;

function damerau(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/** Clean the text → { text, corrections: [[from, to]], expanded }. Names, numbers, codes, other
 *  scripts and capitalised words (mid-sentence) are never touched. */
export function normalize11(input) {
  let text = String(input ?? "").replace(/\s+/g, " ").trim(); const corrections = [];
  const before = text;
  for (let i = 0; i < 3 && POLITE.test(text); i++) text = text.replace(POLITE, "");
  if (/[a-z]/i.test(text) && !/[ऀ-ॿಀ-೿؀-ۿ]/.test(text)) {
    let lower = " " + text.toLowerCase() + " ";
    if (/\b(aaj|kal|kitna|kitne|kitni|kharcha|jama|baki|baaki|dikhao|batao|bachche|chutti|pichhle|rasid|hisab|kaun|sabse)\b/.test(lower)) {
      for (const [re, to] of HINGLISH) lower = lower.replace(re, to);
      text = lower.replace(/\s+/g, " ").trim(); corrections.push(["Hinglish", "English"]);
    }
  }
  text = text.replace(/[A-Za-z][A-Za-z']*/g, (w, off) => {
    const lw = w.toLowerCase();
    if (SHORT[lw] && lw !== "exp") { if (SHORT[lw] !== lw) corrections.push([w, SHORT[lw]]); return SHORT[lw]; }
    if (lw.length < 5 || DOMAIN.includes(lw) || SAFE.has(lw) || NAMES.has(lw) || (/^[A-Z][a-z]/.test(w) && off > 0)) return w;
    const max = lw.length >= 10 ? 2 : 1; let best = null;
    for (const v of DOMAIN) { if (v.length < 5) continue; if (v[0] !== lw[0]) continue; const dd = damerau(lw, v, max); if (dd <= max && (!best || dd < best.d)) best = { v, d: dd }; }
    if (best) { corrections.push([w, best.v]); return best.v; }
    return w;
  });
  return { text: text.trim(), corrections: corrections.filter(([a, b]) => String(a).toLowerCase() !== String(b)), expanded: text.trim() !== before };
}

/* ── role routing (Edition 11 §E1 step 4): parents → own child, teachers → own sections ── */
const DAY_WORD = { monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
// what a parent says when a child will not be in school (strong), and the occasions that count
// as leave only together with a child ("leave for my daughter from 2 Dec to 4 Dec")
const ABSENT_CUE = /\b(absent|won'?t (come|be)|will not (come|be)|not (come|coming)|cannot come|can'?t come|not be able|sick|fever|unwell|ill|out of station)\b/;
const LEAVE_CUE = /\b(leave|function|wedding|travel(ling)?)\b/;

/** A parent's / teacher's own scope. ctx: { childIds: [student ids], childNames: [first names],
 *  sections: ["9A", …], tools: [...], today, parsePeriod }. Returns an E11 call or null. */
export function routeEd11(raw, ctx) {
  const n = normalize11(raw);
  const t = n.text.toLowerCase();
  const today = ctx.today;
  const tools = ctx.tools ?? [];
  const understood = { corrections: n.corrections, expanded: n.expanded, text: n.text };

  // parents: only their own children (my_child_overview · child_fee_statement · request_child_leave).
  // With more than one child, naming one of them picks that child (a name that is not theirs
  // is refused by the adapter — a parent never reaches another family's child).
  const kidIds = ctx.childIds ?? [];
  if (kidIds.length && tools.includes("my_child_overview") && !/report ?cards?|verify|admission|fees? for class/.test(t)) {
    const rawNames = (ctx.childNames ?? []).map((x) => String(x));
    const namedIdx = rawNames.findIndex((x) => x && new RegExp(`\\b${x.toLowerCase()}\\b`).test(t));
    const named = namedIdx >= 0 ? rawNames[namedIdx] : null;
    const child_ref = named ?? null;
    const first = rawNames[0]?.toLowerCase() ?? "";
    const aboutKid = new RegExp(`\\b(my (child|son|daughter|kid|ward|boy|girl)|${first}|he|she|his|her)\\b`).test(t) || /\b(child|son|daughter)\b/.test(t) || !!named;
    // Edition 11 (§E3): with more than one child and none named, a leave note asks which child
    // first (never a note for the wrong child); "my son" / "my daughter" narrows the question to
    // the sons / the daughters, and to the one child when only one is left
    const allOptions = ctx.childOptions ?? rawNames.map((n) => ({ value: n, label: n }));
    const gender = /\b(son|boy)\b/.test(t) ? "M" : /\b(daughter|girl)\b/.test(t) ? "F" : null;
    const narrowed = gender ? allOptions.filter((o) => String(o.gender ?? "").toUpperCase().startsWith(gender)) : allOptions;
    const options = (narrowed.length ? narrowed : allOptions).map(({ value, label }) => ({ value: String(value), label: String(label ?? value) }));
    const whichChild = !named && kidIds.length > 1
      ? narrowed.length === 1 ? { child_ref: String(narrowed[0].value) }
        : { missing: ["child_ref"], ask: { field: "child_ref", question: `Which ${gender === "M" ? "son" : gender === "F" ? "daughter" : "child"}?`, options } }
      : {};
    const pick = child_ref ?? whichChild.child_ref ?? null;
    if (/\b(fee statement|statement|receipts?|how much (fee|fees)? ?(have i|did i|i have)? ?paid|paid so far|payment history)\b/.test(t))
      return { kind: "call", fn: "child_fee_statement", args: pick ? { child_ref: pick } : {}, missing: [], lang: "en", source: "understanding@11", understood };
    // a leave note: "Aarav will be absent tomorrow", "my son is sick today", "leave for my daughter
    // from 2 Dec to 4 Dec" — a sentence about a child's absence, whether or not it says "my child"
    // (the adapter has already refused a name that is not this parent's own child, PDF §E3 U16).
    // "function", "wedding", "travel" alone are not an absence: they count with a child's days.
    const dated = /\b(tomorrow|today|next (?:week|monday|tuesday|wednesday|thursday|friday|saturday)|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|from \d)/.test(t);
    const absence = ABSENT_CUE.test(t) && (aboutKid || dated || /\b(will|is|has|was|won'?t|can'?t)\b/.test(t));
    if (absence || (LEAVE_CUE.test(t) && (aboutKid || (/\bleave\b/.test(t) && dated)))) {
      const p = ctx.parsePeriod ? ctx.parsePeriod(t, today) : null;
      const tomorrow = addDays(today, 1);
      const dn = Object.keys(DAY_WORD).find((d) => t.includes(d));
      let from = /\btomorrow\b/.test(t) ? tomorrow : /\btoday\b/.test(t) ? today : dn ? (() => { const cur = new Date(today + "T00:00:00Z").getUTCDay(); const add = ((DAY_WORD[dn] - cur + 7) % 7) || 7; return addDays(today, add); })() : (p?.from && p.from >= today ? p.from : undefined);
      let to = p?.to && p.to >= (from ?? today) && p.from !== p.to ? p.to : from;
      const span = t.match(/\b(?:for|next)\s+(\d|two|three|four|five)\s+days?\b/);
      if (span && from) { const k = { two: 2, three: 3, four: 4, five: 5 }[span[1]] ?? Number(span[1]); to = addDays(from, k - 1); }
      const reason = String(raw).match(/\b(?:due to|because of|because|as (?:he|she) (?:has|is)|for (?:a |the )?)\s*([^.,;]{3,60})/i)?.[1]?.trim().replace(/\s+(from|on|till|until)\s.*$/i, "");
      return { kind: "call", fn: "request_child_leave", args: Object.fromEntries(Object.entries({ from, to, ...(reason ? { reason } : {}), ...(pick ? { child_ref: pick } : {}) }).filter(([, v]) => v)), missing: whichChild.missing ?? [], ...(whichChild.ask ? { ask: whichChild.ask } : {}), lang: "en", source: "understanding@11", understood };
    }
    const focus = /\battendance|absent|present\b/.test(t) ? "attendance" : /\b(fees?|dues?|pay|payment)\b/.test(t) ? "fees" : /\b(marks|results?|scores?|grades?|performance|report)\b/.test(t) ? "marks" : /\b(exams?|tests?)\b/.test(t) ? "exams" : /\b(timetable|time table|periods?|classes today|schedule)\b/.test(t) ? "timetable" : /\b(bus|transport|route|van)\b/.test(t) ? "transport" : "all";
    if (aboutKid || focus !== "all" || /\b(how is|how'?s|doing|progress|overview|update)\b/.test(t))
      return { kind: "call", fn: "my_child_overview", args: focus === "all" ? (pick ? { child_ref: pick } : {}) : { focus, ...(pick ? { child_ref: pick } : {}) }, missing: [], lang: "en", source: "understanding@11", understood };
  }
  // a class teacher's own class today (my_class_today)
  if (tools.includes("my_class_today") && (ctx.sections ?? []).length && /\b(my class|my section|my students|class today|leave notes?)\b/.test(t) && !ANALYTIC_CUE.test(t) && !/\bmark\b/.test(t))
    return { kind: "call", fn: "my_class_today", args: {}, missing: [], lang: "en", source: "understanding@11", understood };
  return null;
}

/** An analytical question → the analyze plan (staff with the analyze tool only). Returns null
 *  when the sentence is not analytical. `keepBase` lists report commands that keep their own
 *  question unless the wording is clearly analytical (the routing rule, PDF §E2). */
export function analyzeRoute(raw, ctx) {
  const n = normalize11(raw);
  const t = n.text.toLowerCase();
  const tools = ctx.tools ?? [];
  const strong = ANALYTIC_CUE.test(t) && !/\b(report card|broadsheet|hall ticket|remind|send|notify|create|add|record|collect \d|mark attendance|schedule)\b/.test(t);
  if (!tools.includes("analyze") || !strong) return { strong, plan: null };
  const plan = parseAnalysis(n.text, { today: ctx.today, period: ctx.period });
  if (!plan) return { strong, plan: null };
  if (/\bmy (class|section|students)\b/.test(t) && (ctx.sections ?? [])[0] && !plan.section_ref) { plan.section_ref = `Class ${ctx.sections[0].replace(/^Class\s*/i, "")}`; plan.class_ref = `Class ${String(ctx.sections[0]).replace(/^Class\s*/i, "").split("-")[0]}`; }
  const keepBase = /\b(build_report|run_report|ask_finance|result_analysis|get_low_attendance|get_pending_fees)\b/.test(ctx.rulesFn ?? "") && !/\b(compare|versus|why|trend|top|bottom|highest|lowest|average|which|most|least|rank|growth)\b/.test(t) && !/\b(main|north)\b.*\b(vs|versus)\b.*\b(main|north)\b/.test(t);
  return { strong, plan, keepBase: ctx.keepBase ?? false, args: Object.fromEntries(Object.entries(plan).filter(([, v]) => v != null && v !== "")) };
}

/* ── "Did you mean": the closest commands from this person's own profile (up to 4) ──
 * The kit's index (engine/src/understand.js): every example sentence of a command the person may
 * use, the first clause of its description (offered as the command's first example) and the titles
 * of the report catalogue (for run_report). Words are stemmed the same way on both sides, stop
 * words are ignored, a class mention lifts the commands that take a class, a score of 0.2 or more
 * is kept and the best 4 are offered. The sentence the person named a class in also carries that
 * class into the example ("pending fees class 8" → "pending fees for 9A", PDF §E1).
 *  opts.childIds — parent-only commands are offered only to a parent with linked children;
 *  opts.reports  — [{ title, period }] of the report catalogue, for run_report. */
const STOP = new Set("the a an of for to in on at by and or my me i is are was were what how show please can you all this that it with from today about something thing things stuff info details detail some any want need know tell give".split(" "));
// a stem that keeps "fee" and "fees", "due" and "dues" together — the same transform on both sides
const stem = (w) => (/[^s]ies$/.test(w) ? w.slice(0, -3) + "y" : w.length > 3 && /[^s]s$/.test(w) && !/us$/.test(w) ? w.slice(0, -1) : w.length > 5 && /(ing|ed)$/.test(w) ? w.replace(/(ing|ed)$/, "") : w);
const toks = (s) => new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map(stem));
// a class ("class 8", "Grade 9", "KG 1") or a section ("9A", "9-A", "class 9b") as written
const SEC_IN = /\b(?:class\s+|grade\s+)?(\d{1,2})\s*-?\s*([a-z])\b/i;
const CLASS_IN = /\b(?:class|grade)\s*((?:kg\s*)?\d{1,2})\b/i;
const CLASS_TOKEN = /\b(?:(fees?|dues?|collection|students?|attendance|marks?|defaulters?|results?)\s+)?(class|grade)\s*((?:kg\s*)?\d{1,2})\b|\b(\d{1,2})\s*-?\s*([a-z])\b/gi;
const tidySay = (s) => String(s).replace(/\s+/g, " ").trim();
/** The class/section a sentence names, as the example will say it ("9A", "class 9", "KG 1"). */
export function classSaid11(text) {
  const s = String(text ?? "");
  const sec = s.match(SEC_IN);
  if (sec && !/^class\s+\d+$|^grade\s+\d+$/i.test(sec[0])) return { said: `${sec[1]}${sec[2].toUpperCase()}`, section: true };
  const cls = s.match(CLASS_IN);
  return cls ? { said: /^kg/i.test(cls[1]) ? `KG ${cls[1].replace(/\D/g, "")}` : `class ${cls[1]}`, section: false } : null;
}
/** Carry the class the person named into an example sentence of a command that takes a class. */
function withClass(say, cls) {
  if (!cls) return tidySay(say);
  return tidySay(String(say).replace(CLASS_TOKEN, (all, noun, word, num, sNum, sLtr) => {
    if (sNum) return `${sNum}${sLtr.toUpperCase()}`;
    return `${noun ? `${noun} for ` : ""}${cls.said}`;
  }));
}
// an example that is itself about a class ("pending fees class 8", "fee dues by class", "low
// attendance in 8B") — the ones a class mention lifts
const ABOUT_CLASS = /\b(class|grade|section)\b|\b\d{1,2}\s*-?\s*[a-z]\b/i;
const PARENT_ONLY = ["my_child_overview", "child_fee_statement", "request_child_leave"];
/** → up to 4 { fn, say, label }: a REAL example sentence from the registry (tapping it works),
 *  ranked by word overlap; a class mention boosts class commands; parent-only commands are never
 *  shown to staff; only commands the person may use. */
export function suggestFor(raw, tools, defOf, opts = {}) {
  const n = normalize11(raw);
  const q = toks(n.text);
  const t = String(raw ?? "").toLowerCase();
  if (!q.size) return [];
  const hasClass = /\b(class|grade)\s*\d|\b\d{1,2}\s*-?\s*[ab]\b/.test(t);
  const cls = hasClass ? classSaid11(n.text) ?? classSaid11(t) : null;
  const childIds = opts.childIds ?? [];
  const role = String(opts.role ?? "");
  // the report catalogue entries this role may run (every report carries its own perm; a missing
  // role — a direct test — keeps the list unfiltered). run_report is the E10 report engine, not
  // a registry row: it is allowed whenever at least one catalogue report is permitted.
  const reportReps = (opts.reports ?? []).filter((r) => r?.title && (!role || !r.perm?.length || r.perm.includes(role) || role === "Super Admin"));
  const parentOnly = (fn) => PARENT_ONLY.includes(fn) || /^portal\.own/.test(String(defOf?.(fn)?.permission ?? ""));
  const defs = new Map();
  const defOfCache = (name) => { if (!defs.has(name)) defs.set(name, (() => { try { return defOf?.(name); } catch { return null; } })()); return defs.get(name); };
  const scored = new Map();
  const add = (name, text, say) => {
    if (!(tools ?? []).includes(name) && !(name === "run_report" && reportReps.length)) return;
    const def = defOfCache(name);
    if (!def || (parentOnly(name) && !childIds.length)) return;
    const et = toks(text);
    let s = 0; for (const w of q) if (et.has(w)) s += 1;
    if (!s) return;
    const props = def.input_schema?.properties ?? {};
    const takesClass = !!(props.class_ref || props.section_ref || def.editable?.includes("class_ref") || def.editable?.includes("section_ref"));
    const score = s / Math.sqrt(q.size * et.size) + (hasClass && takesClass && ABOUT_CLASS.test(text) ? 0.3 : 0);
    const prev = scored.get(name);
    if (!prev || score > prev.score) scored.set(name, { fn: name, score, say: withClass(say, takesClass ? cls : null) });
  };
  for (const name of tools ?? []) {
    const def = defOfCache(name);
    if (!def) continue;
    const examples = (def.examples ?? []).filter((x) => typeof x === "string" && x.trim());
    for (const ex of examples) add(name, ex, ex);
    if (def.description) add(name, def.description.split(/[:.—]/)[0], examples[0] ?? def.description.split(/[:.—]/)[0]);
  }
  // the report catalogue: each title, and the phrases the rules know the report by ("voucher register")
  for (const rep of reportReps) {
    if (!rep?.title) continue;
    const say = `${rep.title}${rep.period === "month" ? " this month" : ""}`;
    add("run_report", rep.title, say);
    for (const w of rep.words ?? []) add("run_report", w, say);
  }
  return [...scored.values()].sort((a, b) => b.score - a.score || a.fn.localeCompare(b.fn)).filter((c) => c.score >= 0.2).slice(0, 4)
    .map((c) => ({ fn: c.fn, say: c.say, label: String(defOfCache(c.fn)?.description ?? c.fn).split(/[:—]/)[0].replace(/\s*\(.*$/, "").slice(0, 60) || c.fn }));
}

/* ── vague text (PDF §E1 step 3): "fee thing for 9a", "something about vouchers" carry no task ──
 * — no question word, no task verb, nothing analytical and no number. Such a sentence never
 * becomes a command (the model is not asked to guess): it gets "Did you mean …?" at once. */
const VAGUE_NOUN = /\b(something|anything|stuff|things?|whatever)\b|\bsome (info|information|details?|data|help)\b/i;
const TASK_WORD = new RegExp(`\\b(what|which|who|whose|whom|when|where|why|how|show|list|give|tell|get|find|download|print|send|collect|add|create|mark|record|make|generate|compare|analyse|analyze|check|see|view|open|bring|export|share|remind|approve|cancel|update|edit|delete|book|schedule|pay|run|search|apply|issue|request|inform|notify|calculate|compute|count|prepare|draft|write|upload|verify|assign|publish|total|trend|top|bottom|average|highest|lowest|most|least)\\b|${ANALYTIC_CUE.source}`, "i");
export function isVague11(text) {
  const s = normalize11(text).text;
  if (!VAGUE_NOUN.test(s)) return false;
  // a class is not a task ("fee thing for 9a"); an amount or any other number is
  const noClass = s.replace(/\b(?:class\s+|grade\s+)?\d{1,2}\s*-?\s*[a-z]\b/gi, "").replace(/\b(?:class|grade)\s*\d{1,2}\b/gi, "");
  if (/\d/.test(noClass) || TASK_WORD.test(s)) return false;
  return true;
}

/* ── U16 (§E3): the names a parent's sentence may be about — the pure part; the adapter looks
 *  them up in the register. A capitalised word (or two) at the start of the sentence, after a
 *  cue ("for", "about", "how is", "is", "will"…) or before a verb ("Aarav will be absent"); the
 *  calendar, festivals and the words every school sentence starts with are never a child's name. ── */
const NOT_A_NAME = new Set([...DOMAIN, ..."jan feb mar apr may jun jul aug sep sept oct nov dec monday tues tue wed thu thurs fri sat sun diwali deepavali holi eid bakrid ramzan moharram christmas xmas dussehra dasara navratri onam pongal ugadi sankranti ganesh good independence republic gandhi ambedkar annual sports fee's school's class's student's child's son's daughter's ms mr mrs dr sir madam ma'am please kindly hello hi hey dear thanks thank welcome sorry yes no ok okay also and or but so then now there here this that these those what which who whom whose how when where why show see view find list tell give get send bring take make check open run apply print download export share inform notify remind book schedule pay write upload draft prepare verify assign publish count cancel approve collect create add mark do does did done doing have having need needing want wanting let lets makes made takes took gives given getting go goes went come comes came know knows known think thinks say says said sees seen look looks looking finds found checks checked opens opened sends sent brings brought runs applies approved cancels cancelled collects collected adds added creates created marks marked records recorded generates generated downloads printed prints notifies notified informs informed reminds reminded shares shared exports exported updates updated edits edited deletes deleted books booked schedules scheduled pays paid needs needed writes written uploads uploaded verifies verified assigns assigned publishes published prepares prepared drafts drafted counts counted totals trends average averages pending statement balance teacher teachers parent parents kid kids ward school term session period morning evening afternoon english hindi kannada maths mathematics science social drawing craft art music yoga dance karate taekwondo swimming summer vacation holiday holidays exam examination unit test quarterly half yearly annual".split(/\s+/)].map((w) => w.replace(/'s$/, "").toLowerCase()).filter(Boolean));
/** → every name-like phrase in the sentence (lowercase is the adapter's job): "Aarav", "Aarav Sharma". */
export function nameCandidates(text) {
  const s = String(text ?? "").replace(/^(?:hi|hello|hey|dear|please|pls|kindly)[,!\s]+/i, "").replace(/^(?:can you|could you|would you|i want to|i need to|i would like to)\s+/i, "").trim();
  const out = [];
  const CAP = "([A-Z][a-z]{2,}(?:\\s+[A-Z][a-z]{2,})?)";
  const END = "(?=\\s|$|,|;|'s\\b|’s\\b|\\?|\\.|!|:)";
  const lead = s.match(new RegExp(`^${CAP}${END}`));
  if (lead) out.push(lead[1]);
  // typed without the capital: "aarav will be absent tomorrow" — a word that is no school word,
  // at the start, followed by a verb
  const lower = s.match(/^([a-z]{3,})\s+(?=(?:will|was|is|has|have|had|needs?|won|can|did|does|didn|doesn|'s\b|’s\b))/);
  if (lower) out.push(lower[1]);
  const cues = new RegExp(String.raw`\b(?:how(?:'|’)?s|how is|for|about|of|is|will|was|has|have|had|needs?|did|does|where is|named|called)\s+${CAP}(?=\s|$|,|;|'s\b|’s\b|\?|\.|!)`, "g");
  for (const m of s.matchAll(cues)) out.push(m[1]);
  const beforeVerb = new RegExp(String.raw`\b${CAP}\s+(?=(?:will|was|is|has|have|had|needs?|won|can|did|does|didn|doesn|'s\b|’s\b))`, "g");
  for (const m of s.matchAll(beforeVerb)) out.push(m[1]);
  return [...new Set(out)].filter((x) => x && !NOT_A_NAME.has(x.split(" ")[0].toLowerCase()));
}

/* ── a step split that keeps the E11 "two things in one message" contract: the boundary word
 *  must be followed by a command verb, and a step that only refers to the result ("print the
 *  receipt") is a follow-up of the step before it. "income vs expense" and "Saanvi and Aarav"
 *  stay one request (the product's splitCommands already guards those). */
export const STEP_SPLIT = /\s*(?:,?\s*(?:and then|then|after that|afterwards|and also)\s+|\s+and\s+(?=(?:print|download|send|share|export|email|whatsapp|remind|inform|notify|mark|show|create|add|collect|record|generate|make|issue|schedule|tell|give|compare|open|also)\b)|;\s*)/i;
export const FOLLOW_HEAD = /^(print|download|export|share|send|email|whatsapp|forward|save|as (pdf|excel|csv))\b/i;
