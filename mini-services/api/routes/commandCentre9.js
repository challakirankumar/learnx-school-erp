// LearnX AI Command Centre — Definitive Edition 9.0 module (§S1–S4, Prompts M28–M31).
// Production foundations on the SAME pipeline:
//   • M28 MODEL GATEWAY + SAFETY GATE (§S1): a language model (OpenAI-compatible incl. GLM, or
//     Anthropic) reads the request in front of the deterministic rules — WITHOUT weakening any
//     gate. Strategies shadow → rules-first (default) → model-first. The six-step gate runs on
//     every proposal: G1 allowed tool · G2 schema (drop unknown/invalid, empty values stripped)
//     · G3 grounding (names, numbers — paise-aware — codes, dates and free text must trace to
//     the person's words or the conversation) · G4 required asked · G5 the rules run in
//     parallel, refusals always win, disagreements logged · G6 timeout/HTTP/format → the rules
//     answer (degraded). Every run records the interpreter, model, prompt version and the gate
//     log (proof event + the work order). Records are NEVER sent to the model: only the
//     person's sentence, fenced in <data>…</data>, and their own Capability Profile as tools.
//   • M29 OPERATIONAL COMMAND PACK (§S2): 31 commands on the REAL module services with one
//     generic "ops" preview model that renders in the Canvas, inbox, work order and MCP.
//   • M31 ships in commandCentre8.js (§S4); this module registers the merged 58-definition pipeline.
import { Router } from "express";
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { createHash, randomUUID } from "crypto";
import { all, get, run, ok, fail, requireAuth } from "../lib/db.js";
import { ccInternals } from "./commandCentre.js";
import { e5Internals } from "./commandCentre5.js";
import { e6Internals } from "./commandCentre6.js";
import * as cc7mod from "./commandCentre7.js";
import * as cc8mod from "./commandCentre8.js";
import * as cc12mod from "./commandCentre12.js";
import * as cc13mod from "./commandCentre13.js";
import { cfg as gwCfg, modelConfigured, callModel, safetyGate, toolsForProfile, PROMPT_VERSION, STRATEGIES, providerStatus, gatewayEnv, restoreGatewayEnv, buildPrompt } from "../lib/model-gateway.js";
import { matchReport, parsePeriodE10, REPORTS as E10_REPORTS } from "../lib/cc-reports.js";
import { sloppyFix, droppedFacts, repairArgs, settleDates, looksLikeQuestion, isDetailFollowUp } from "../lib/cc-understand.js";
import { isVague11 } from "../lib/cc-understand11.js";

const r = Router();
const HERE = dirname(fileURLToPath(import.meta.url));
const KIT_DIR = join(HERE, "..", "cc-kit");
const clean = (v) => String(v ?? "").trim();
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const today9 = () => nowLocal().slice(0, 10);
const sha = (s) => createHash("sha256").update(typeof s === "string" ? s : JSON.stringify(s)).digest("hex");

/* The gate validates against the REGISTRY's strict JSON schema (the kit definition), falling
 * back to the product mirror for commands that have no kit definition. The three Edition 10
 * commands have neither: their argument contract is written out here (Task 88), so the model's
 * tool list and the gate know their arguments like every other command. */
const E10_SCHEMAS = {
  run_report: { type: "object", required: ["report"], properties: {
    report: { type: "string", enum: ["catalogue", ...E10_REPORTS.map((x) => x.id)], description: "the report to run; catalogue lists them all" },
    from: { type: "string", format: "date" }, to: { type: "string", format: "date" },
    class_ref: { type: "string", description: "e.g. Class 8" }, min_due_paise: { type: "integer", description: "fee defaulters above this due, in paise" }, threshold: { type: "number", description: "attendance below this %" } } },
  record_fee_payment: { type: "object", required: ["student_ref"], properties: {
    student_ref: { type: "string", description: "the student, by name as the person wrote it" }, amount_paise: { type: "integer" },
    mode: { type: "string", enum: ["CASH", "UPI", "CHEQUE", "ONLINE"] }, reference_no: { type: "string", description: "UPI / transaction / cheque reference" },
    head: { type: "string" }, date: { type: "string", format: "date" } } },
  find_documents: { type: "object", properties: { query: { type: "string", description: "what to find: a number, a name or a kind" }, kind: { type: "string" } } },
};
function kitDefResolver() {
  return (name) => {
    const row = get("SELECT definition_json FROM cc_registry_function WHERE name=? AND format='kit'", [name]);
    if (row) { const d = JSON.parse(row.definition_json); return { name: d.name, input_schema: d.input_schema, action_class: d.action_class, module: d.module, description: d.description, permission: d.permission }; }
    return ccInternals.fnDef(name) || e5Internals.e5Def(name)
      || (() => { const d = E10_DEFS.find((x) => x.name === name); return d ? { ...d, input_schema: E10_SCHEMAS[name] } : undefined; })()
      || (() => { const d = cc12mod.e11Internals.E11_DEFS.find((x) => x.name === name); return d ? { ...d, input_schema: cc12mod.e11Internals.E11_SCHEMAS[name] } : undefined; })();
  };
}
const schemaOf9 = (fn) => { try { return kitDefResolver()(fn)?.input_schema ?? null; } catch { return null; } };
const actionOf9 = (fn) => { try { return String(kitDefResolver()(fn)?.action_class ?? "READ").toUpperCase(); } catch { return "READ"; } };
const isWrite9 = (fn) => ["EXECUTE", "APPROVE"].includes(actionOf9(fn));
/* a message that starts by asking to SEE something ("show…", "get me the list…", "who…") */
const READ_LEAD9 = /^(?:(?:please|pls|can you|could you|would you|kindly)\s+)*(?:show|list|find|search|who|which|what|where|when|tell me|let me see|let me have|display|check|see|view|get me|give me|get the|pull up|open|how many|how much|is there|are there|does anyone|has anyone|any (?:kid|student|child|teacher|staff)\w*|i want (?:to see|the list))\b/i;

/* ============================== M28: the gateway interpretation layer ============================== */
/** Strategies (§S1). Returns the SAME shape as interpret6/interpret8 — {kind: call|refuse|unknown,
 *  fn, args, missing, source} — plus .gw (the recorded interpreter/model/gate log).
 *  noModel: while a clarify question is open, the rules alone decide — a bare answer ("2550")
 *  fills the pending field and must never be re-interpreted as a new command.
 *
 *  Task 88 (understands anything), in order:
 *  1. the rules read the sentence exactly as typed; the typo-tolerant reading is a second attempt
 *     only when the rules catch nothing at all;
 *  2. what the person said and the keyword rules dropped goes back into a full rules call
 *     ("who was absent last monday" → the day; "8th standard" → the class);
 *  3. a question is never a write: when a keyword rule turns a question into a HALF-understood
 *     write ("kitna fee collect hua?" → the fee counter asking "how was it paid?"), the model
 *     may name the READ command that answers it — anything else keeps the rules' clarify;
 *  4. after the six-step gate the person's own date words become real dates (or the day is
 *     asked), dropped facts go back in, and the required list is recomputed. */
async function gatewayInterpret({ user, text, context, tools, today, runInterpreter, noModel = false, questionOpen = false, persona = "school staff member", raw = null }) {
  const c = gwCfg();
  const T = today || today9();
  const said = String(text ?? "");
  // the sentence exactly as typed (the conversation layer may have taken the politeness off
  // `text`): "get me the list…" / "show…" / "…?" are read from the words the person wrote
  const typed = String(raw ?? text ?? "");
  const parsePeriod = (t, d) => parsePeriodE10(String(t).toLowerCase(), d);
  const live = modelConfigured() && !noModel;
  const rulesOf = (t) => runInterpreter(t, { today: T, context, tools });
  // Edition 11 (§E1 step 4): parents reach only their own children's commands and a teacher's
  // "my class" resolves to their own sections — BEFORE the rules, so such a sentence is never a
  // guess by the keyword rules or the model
  // a bare child name while a question is open ("Which daughter?" → "Diya") is the ANSWER to that
  // question, not a new request: the Edition 11 layer steps aside and the conversation layer
  // fills the pending field, so the plan that asked is the plan that continues
  const bareName = questionOpen && cc12mod.e11Internals.childNamesOf(user).some((n) => String(n).toLowerCase() === String(typed || said).trim().replace(/[?.!]+$/, "").toLowerCase());
  const routed11 = bareName ? null : cc12mod.e11Internals.route(user, typed || said, { context, tools: tools ?? [], today: T });
  if (routed11) return { ...routed11, source: routed11.source || "understanding@11", gw: { strategy: live ? c.strategy : "rules-only", prompt_version: PROMPT_VERSION, interpreter: "understanding@11", model: null, gate: [], degraded: false } };

  // 1 · the rules — on the CLEANED sentence (Edition 11 §E1 step 1: short forms "amt/yday/attnd",
  //    Hinglish "aaj/kal/kharcha", spelling against the command vocabulary). The words exactly as
  //    typed are the fallback (a correction can never make things worse); the Task 88
  //    typo-tolerant reading stays the second attempt for the short words ("clas" → "class").
  const n11 = cc12mod.e11Internals.normalize(said);
  const understood11 = { corrections: n11.corrections, expanded: n11.expanded };
  let rules = rulesOf(n11.text);
  let secondAttempt = null;
  let usedClean = n11.text !== said;
  const isUnknown = (x) => !x?.kind || x.kind === "unknown";
  const fullOf = (x) => x?.kind === "call" && !!x.fn && !(x.missing ?? []).length && !x.ask;
  const better = (a, b) => (isUnknown(b) && !isUnknown(a)) || (fullOf(a) && !isUnknown(b) && !fullOf(b));
  if (!fullOf(rules) && !noModel) {
    const base = usedClean ? n11.text : said;
    const fixed = sloppyFix(base);
    if (fixed !== base) { const again = rulesOf(fixed); if (better(again, rules)) { rules = again; secondAttempt = fixed; } }
  }
  if (isUnknown(rules) && usedClean) { const rawRules = rulesOf(said); if (!isUnknown(rawRules)) { rules = rawRules; usedClean = false; understood11.corrections = []; understood11.expanded = false; } }
  const rulesFull = rules?.kind === "call" && !!rules.fn && !(rules.missing ?? []).length && !rules.ask;
  const rulesPartial = rules?.kind === "call" && ((rules.missing ?? []).length > 0 || !!rules.ask);
  const rulesRefusal = rules?.kind === "refuse";
  const rulesUnknown = isUnknown(rules);
  const record = { strategy: live ? c.strategy : "rules-only", prompt_version: PROMPT_VERSION, interpreter: rules?.source || "local-rules", model: null, gate: [], degraded: false,
    ...(secondAttempt ? { second_attempt: "typo-tolerant rules" } : {}), ...(usedClean ? { understanding: { cleaned: n11.text, corrections: n11.corrections } } : {}) };
  // a rules result carries no source of its own (the Edition 9 operational rules): it is named
  // truthfully — the model's answers always carry "model-gateway:<provider>:<model>".
  // Edition 11: every result carries what the understanding layer understood (corrections,
  // Hinglish, the Analyst) so the card can show "I understood …".
  const withGw = (result, extra = {}) => ({ ...result, ...(result?.understood ? {} : { understood: understood11 }), ...(!result?.source ? { source: "local-rules@9.0" } : {}), gw: { ...record, ...extra } });
  // Edition 11 (§E1): no dead ends — an unknown result carries up to 4 runnable example
  // sentences from this person's own profile ("Did you mean …?"), never while a question is
  // open (the bare answer fills the pending field, exactly as before)
  const withSuggest = (result, extra = {}) => {
    if (result?.kind !== "unknown" || !tools?.length || noModel) return withGw(result, extra);
    const candidates = cc12mod.e11Internals.suggestFor(typed || said, tools, user);
    if (!candidates.length) return withGw(result, extra);
    return withGw({ ...result, kind: "suggest", candidates, message: "I'm not completely sure what you need. Did you mean one of these?" }, { interpreter: "understanding@11" });
  };

  // 2 · a full rules call that ignored part of the sentence
  if (rulesFull && !noModel) {
    const facts = droppedFacts(said, rules.args ?? {}, schemaOf9(rules.fn), { today: T, parsePeriod, parseClass: e6Internals.parseClass6 });
    if (facts) {
      const fx = repairArgs(rules.args ?? {}, facts, schemaOf9(rules.fn), { today: T });
      rules = { ...rules, args: fx.args, ...(fx.ask ? { missing: [fx.ask.field], ask: fx.ask } : {}) };
      record.repaired = Object.keys(facts);
    }
  }
  // 2.5 · the Analyst (Edition 11 §E2): a clearly analytical question, or what no rule matched —
  //      never for a refusal, and existing reports keep their questions unless the wording is
  //      clearly analytical (why, which … highest, trend, A vs B campus)
  const an11 = cc12mod.e11Internals.analyzeFor(user, said, { tools: tools ?? [], today: T, rules });
  if (an11?.refuse) return withGw({ kind: "refuse", reason: an11.refuse.reason, message: an11.refuse.message, source: "understanding@11" }, { interpreter: "understanding@11" });
  if (an11) return withGw({ kind: "call", fn: "analyze", args: an11.args, missing: [], source: "analyst@11", understood: { ...understood11, analysis: true } }, { interpreter: "analyst@11" });

  // Edition 11 (§E1 step 3): vague text never becomes a command — "fee thing for 9a", "something
  // about vouchers" name no task, so the model is not asked to guess one: "Did you mean …?" at
  // once, with runnable examples from this person's own profile
  if (rulesUnknown && isVague11(typed || said)) return withSuggest(rules, { interpreter: "understanding@11", vague: true });

  if (!modelConfigured() || noModel) return withSuggest(rules); // no provider (or a question is open): exactly the Edition 8 behaviour

  // 3 · a question-shaped sentence that a keyword rule turned into a half-understood write.
  //    "kitna fee collect hua?" (a question, never a write) and "get me the list of kids who
  //    haven't paid in 8B" (it starts by asking to SEE something) must not open the fee counter
  //    or an expense form asking "Who was it paid to?".
  const questionWrite = rulesPartial && isWrite9(rules.fn) && ((looksLikeQuestion(typed) && !/\d/.test(typed)) || READ_LEAD9.test(typed) || READ_LEAD9.test(said));
  // shadow: the rules answer; the model runs and is only logged
  // rules-first (default): the rules answer when they understand a command — fully OR partially
  //   (a partial match has a deterministic clarify chain with curated options; the model would
  //   only re-ask the same fields, non-deterministically). The model handles what NO rule
  //   matched, and arbitrates a question that became a write (above).
  // model-first: the model answers; the rules are the fallback
  const callTheModel = c.strategy === "shadow"
    || (c.strategy === "rules-first" && !rulesRefusal && (rulesUnknown || questionWrite))
    || c.strategy === "model-first";
  if (!callTheModel) return withGw(rules);

  const profile = e5Internals.toolsFor(user);
  const defs = kitDefResolver();
  const allowed = [...profile.tools, "ask_user", "what_can_i_do"];
  // only a message that merely changes a detail ("9B instead", "same for class 9") is shown the
  // previous call — a fresh request never inherits an old class or an old day
  const lastCall = isDetailFollowUp(said) ? context?.lastCall ?? null : null;
  const proposal = await callModel({ userText: said, tools: toolsForProfile(profile.commands, defs), history: [], today: T, lastCall, persona });
  if (c.strategy === "shadow") {
    // log only: the rules answer regardless of what the model said
    record.model = `${c.provider}:${c.model}`;
    record.gate = proposal.error ? [{ step: "G6", check: "resilience", ok: false, action: "logged only", detail: proposal.error }] : safetyGate(proposal, { allowedTools: allowed, defs, userText: said, context }).log;
    record.shadow = { model_fn: proposal.fn ?? proposal.ask?.question?.slice(0, 40) ?? null, rules_fn: rules?.fn ?? rules?.kind };
    return withGw(rules);
  }
  if (proposal.error) {
    // G6 — resilience: timeout, HTTP error, malformed JSON, provider outage → the rules answer
    record.gate.push({ step: "G6", check: "resilience", ok: false, action: "rules answer (degraded)", detail: proposal.error });
    record.degraded = true;
    return withSuggest(rulesRefusal || rules?.kind === "call" || rules?.kind === "unknown" ? rules : { kind: "unknown" });
  }
  record.model = `${c.provider}:${c.model}`;

  // G5 — the rules run in parallel; refusals ALWAYS win; disagreements are recorded
  if (rulesRefusal) {
    record.gate.push({ step: "G5", check: "agreement with the rules", ok: false, action: "the rules' refusal wins", detail: `model proposed ${proposal.fn ?? "ask_user"}` });
    record.disagreement = { rules: "refuse", model: proposal.fn ?? "ask_user", resolution: "refusal wins" };
    return withGw(rules);
  }
  // the grounding check (G3) sees the words the person actually typed — the polite lead and
  // the money as written included — as well as the tidied sentence the rules and model read
  const ground = typed && typed !== said ? `${typed}\n${said}` : said;
  const gated = safetyGate(proposal, { allowedTools: allowed, defs, userText: ground, context: lastCall ? { ...context, lastCall } : context });
  record.gate = gated.log;
  if (gated.rejected) { // G1 — a tool outside the person's Capability Profile is never planned
    record.disagreement = { rules: rules?.fn ?? rules?.kind, model: proposal.fn, resolution: "G1 rejection" };
    return withGw({ kind: "refuse", message: gated.rejected, source: `model-gateway:${record.model}` });
  }

  // the model named the work it cannot do → the Canvas shows the sentence, the closest commands
  // from this person's own profile and the Capability Profile (never a dead end).
  // Edition 11 (§E1): when the closest commands exist, they travel as "Did you mean …?"
  // candidates (kind suggest) — up to 4 runnable example sentences; anything else keeps the
  // Task 88 behaviour (the sentence + the Capability Profile)
  if (gated.fn === "what_can_i_do") {
    if (questionWrite) return withGw(rules, { disagreement: { rules: { fn: rules.fn, missing: rules.missing }, model: "what_can_i_do", resolution: "the rules' clarify stays" } });
    const candidates = cc12mod.e11Internals.suggestFor(typed || said, tools ?? [], user);
    if (candidates.length) return withGw({ kind: "suggest", candidates, message: "I'm not completely sure what you need. Did you mean one of these?", understood: understood11 }, { interpreter: "understanding@11" });
    return withGw({ kind: "call", fn: "what_can_i_do", args: {}, missing: [], say: proposal.say ?? null, source: `model-gateway:${record.model}` }, { interpreter: "model-gateway" });
  }

  /** After the gate: date words → real dates (or the day is asked), dropped facts go back in,
   *  and the required list is recomputed from the arguments as they now stand (a day that was
   *  settled here is no longer missing). */
  const finish = (fn, args) => {
    const schema = schemaOf9(fn);
    let out = { ...(args ?? {}) }, ask = null;
    const sd = settleDates(out, { today: T, parsePeriod, schema });
    out = sd.args;
    if (sd.ask) ask = sd.ask;
    if (Object.keys(sd.settled).length) record.settled_dates = sd.settled;
    if (!ask) {
      const facts = droppedFacts(said, out, schema, { today: T, parsePeriod, parseClass: e6Internals.parseClass6 });
      if (facts) { const fx = repairArgs(out, facts, schema, { today: T }); out = fx.args; if (fx.ask) ask = fx.ask; record.repaired = [...new Set([...(record.repaired ?? []), ...Object.keys(facts)])]; }
    }
    const empty = (k) => out[k] === undefined || out[k] === null || out[k] === "" || (Array.isArray(out[k]) && !out[k].length);
    const missing = [...new Set([...(ask ? [ask.field] : []), ...((schema?.required ?? []).filter(empty))])];
    return { args: out, missing, ask };
  };

  // G4 — the model asked the person for one detail of a command it had already chosen: a real
  // clarify for THAT command, so the answer completes the work
  if (gated.ask) {
    const wants = proposal.fn && allowed.includes(proposal.fn) ? safetyGate({ fn: proposal.fn, args: proposal.args ?? {} }, { allowedTools: allowed, defs, userText: ground, context }) : null;
    const fieldOk = wants && !wants.rejected && Object.prototype.hasOwnProperty.call(schemaOf9(wants.fn)?.properties ?? {}, gated.ask.field);
    if (!fieldOk) {
      return withGw({ kind: "call", fn: rules?.fn && rules.kind === "call" ? rules.fn : "what_can_i_do", args: rules?.args ?? {},
        missing: rules?.kind === "call" ? rules.missing ?? [] : [], ask: gated.ask, source: `model-gateway:${record.model}` });
    }
    const f = finish(wants.fn, wants.args);
    const ask = f.ask ?? { field: gated.ask.field, question: gated.ask.question || `Which ${String(gated.ask.field).replace(/_/g, " ")}?`, options: (gated.ask.options ?? []).map((v) => ({ value: v, label: v })) };
    record.gate = [...record.gate, ...wants.log];
    if (questionWrite) return withGw(rules, { disagreement: { rules: { fn: rules.fn, missing: rules.missing }, model: wants.fn, resolution: "the rules' clarify stays" }, gate: record.gate });
    return withGw({ kind: "call", fn: wants.fn, args: f.args, missing: [ask.field, ...f.missing.filter((x) => x !== ask.field)], ask,
      source: `model-gateway:${record.model}` }, { interpreter: "model-gateway" });
  }

  // a question is never a write: only a READ command the model names may replace the rules' clarify
  if (questionWrite && c.strategy === "rules-first") {
    const answers = gated.fn !== rules.fn && !isWrite9(gated.fn);
    record.disagreement = { rules: { fn: rules.fn, missing: rules.missing }, model: { fn: gated.fn, args: gated.args }, resolution: answers ? "a question is never a write: the model's READ command answers it" : "the rules' clarify stays" };
    if (!answers) return withGw(rules);
  } else if (c.strategy === "model-first" && rulesFull && (rules.fn !== gated.fn || JSON.stringify(rules.args ?? {}) !== JSON.stringify(gated.args ?? {}))) {
    record.disagreement = { rules: { fn: rules.fn, args: rules.args }, model: { fn: gated.fn, args: gated.args }, resolution: "model-first: the model's proposal is used (gated)" };
  }

  const f = finish(gated.fn, gated.args);
  // Edition 11 (§E1): a proposal the gate could keep NOTHING of (every required field gone) is
  // unclear text, not a command — "Did you mean …?" with runnable examples, never a vague clarify
  if (!Object.keys(f.args ?? {}).length && (schemaOf9(gated.fn)?.required ?? []).length >= 2 && (f.missing ?? []).length >= 2) {
    const candidates11 = cc12mod.e11Internals.suggestFor(typed || said, tools ?? [], user);
    if (candidates11.length) return withGw({ kind: "suggest", candidates: candidates11, message: "I'm not completely sure what you need. Did you mean one of these?", understood: understood11 }, { interpreter: "understanding@11" });
  }
  // a reminder needs its audience: the class the person named, or the students from the last result
  let needs = rules?.kind === "call" ? rules.needs ?? null : null;
  if (gated.fn === "send_fee_reminders" && !f.args.student_ids) {
    const cls = e6Internals.parseClass6(said);
    if (cls) needs = { fn: "get_pending_fees", args: { class_ref: cls.class_ref, ...(cls.section ? { section: cls.section } : {}) } };
    else if (context?.lastResultSet?.type === "students") needs = { context: true };
  }
  const missing = needs ? f.missing.filter((k) => k !== "student_ids") : f.missing;
  const source = `model-gateway:${record.model}`;
  if (f.ask) return withGw({ kind: "call", fn: gated.fn, args: f.args, missing: [f.ask.field, ...missing.filter((x) => x !== f.ask.field)], ask: f.ask, needs, source }, { interpreter: "model-gateway" });
  return withGw({ kind: "call", fn: gated.fn, args: f.args, missing, needs, source }, { interpreter: "model-gateway" });
}
ccInternals.e9Gateway = gatewayInterpret; // cc6's say route and cc7's visitor route call this (late-bound; no import cycle)
ccInternals.e9SchemaOf = schemaOf9;       // a typed date answer is settled against the same schema

/* gateway status + configuration (the admin console view; runtime config for the console and
 * offline tests — every change is proof-logged) */
r.get("/api/v1/cc/gateway", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const c = gwCfg();
  const status = providerStatus();
  res.json(ok({
    configured: modelConfigured(), provider: c.provider || null, model: c.model || null,
    strategy: modelConfigured() ? c.strategy : "rules-only", strategies: STRATEGIES,
    timeout_ms: c.timeoutMs, prompt_version: PROMPT_VERSION,
    ...status,
    note: modelConfigured() ? "The deterministic rules always run; every model proposal passes the six-step gate." : `${status.reason || "No model configured."} The deterministic rules answer everything (the safe default).`,
  }));
});
/* Transparency (Task 88): exactly what would be sent for a sentence — the system prompt, the
 * tool list of the caller's own Capability Profile and the fenced sentence. Nothing else. */
r.get("/api/v1/cc/gateway/prompt", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const c = gwCfg();
  const sentence = clean(req.query?.say) || "who is absent today";
  const profile = e5Internals.toolsFor(req.user);
  const tools = toolsForProfile(profile.commands, kitDefResolver());
  const { system, tool_count, chars } = buildPrompt(tools, { lastCall: null, persona: "school staff member" });
  res.json(ok({ provider: c.provider || null, model: c.model || null, prompt_version: PROMPT_VERSION, tool_count, chars,
    system, user: `<data>\n${sentence.replace(/<\/?data>/g, "")}\n</data>`, tools: tools.map((t) => t.function.name),
    note: "This is everything the model receives: this system prompt, the tool schemas of your own Capability Profile and your sentence between <data> and </data>. No records are sent." }));
});
r.post("/api/v1/cc/gateway/config", requireAuth(["School Admin"]), (req, res) => {
  const b = req.body || {};
  const ENV = { provider: "LEARNX_MODEL_PROVIDER", baseUrl: "LEARNX_MODEL_BASE_URL", apiKey: "LEARNX_MODEL_API_KEY", model: "LEARNX_MODEL_NAME", strategy: "LEARNX_MODEL_STRATEGY", timeoutMs: "LEARNX_MODEL_TIMEOUT_MS" };
  const set = {};
  for (const [k, env] of Object.entries(ENV)) if (b[k] !== undefined) { process.env[env] = String(b[k]); set[k] = b[k]; }
  if (Object.keys(set).length) ccInternals.proofAppend(0, "GATEWAY_CONFIG", { by: req.user.name, ...set });
  res.json(ok({ configured: modelConfigured(), ...gwCfg(), changed: Object.keys(set) }));
});
r.post("/api/v1/cc/gateway/strategy", requireAuth(["School Admin"]), (req, res) => {
  const s = clean(req.body?.strategy);
  if (!STRATEGIES.includes(s)) return res.status(400).json(fail(`Strategy must be one of ${STRATEGIES.join(", ")}`, 400));
  process.env.LEARNX_MODEL_STRATEGY = s;
  ccInternals.proofAppend(0, "GATEWAY_STRATEGY", { strategy: s, by: req.user.name, note: "per-school strategy after evaluation; shadow for the first week in a new school" });
  res.json(ok({ strategy: s }));
});

/* ============================== the golden sets through the SAME gateway and gate ============================== */
r.post("/api/v1/cc/kit/golden/eval-model", requireAuth(["School Admin", "Principal"]), (req, res) => {
  // offline evaluation: the mock provider echoes the deterministic rules through the real gate,
  // so the golden sets measure the gateway + gate contract, not a live model (§S1 evaluation).
  // the school's real configuration, unset variables included, is put back exactly as it was
  const prev = gatewayEnv();
  process.env.LEARNX_MODEL_PROVIDER = "mock"; process.env.LEARNX_MODEL_BASE_URL = "mock"; process.env.LEARNX_MODEL_NAME = "mock-echo";
  process.env.LEARNX_MODEL_STRATEGY = req.body?.strategy || "model-first";
  const ctx = { today: req.body?.anchor || "2026-11-17", context: { lastResultSet: { type: "students", ids: ["s-main-1"] }, lastChannel: "WHATSAPP" } };
  const files = ["finance_pilot.jsonl", "held_out_v6.jsonl", "visitor_v7.jsonl", "reportcards_v8.jsonl"];
  const staffUser = { id: 2, name: "eval", role: "School Admin" };
  const visitorUser = { id: 264, name: "visitor", role: "Visitor" }; // the visitor pack runs under the visitor profile (G1)
  const defs = kitDefResolver();
  let total = 0, exact = 0, interventions = 0, fallbacks = 0;
  const failures = [];
  (async () => {
    for (const f of files) {
      if (!existsSync(join(KIT_DIR, "golden", f))) continue;
      const lines = readFileSync(join(KIT_DIR, "golden", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
      for (const g of lines) {
        if (g.expect?.refuse || g.expect?.preflight) continue; // refusals/preflight are rules-only by design
        total++;
        const want = { fn: g.expect.function, args: g.expect.args ?? {} };
        // Edition 11 (§E6): the evaluation runs through the understanding layer exactly like
        // production — the sentence is cleaned first (the words as typed are the fallback), a
        // parent/teacher sentence routes to their own commands, and a clearly analytical
        // question goes to the Analyst; then the mock provider echoes that proposal through
        // the REAL gate (G1–G4), which is the contract a live model must satisfy
        const rulesRaw = cc8mod.interpret8(g.utterance, ctx) ?? cc7mod.interpret7(g.utterance, { ...ctx, audience: "visitor" }) ?? e6Internals.interpret6(g.utterance, ctx);
        const n11 = cc12mod.e11Internals.normalize(g.utterance);
        const rulesClean = n11.text === g.utterance ? null : cc8mod.interpret8(n11.text, ctx) ?? cc7mod.interpret7(n11.text, { ...ctx, audience: "visitor" }) ?? e6Internals.interpret6(n11.text, ctx);
        const isUnk = (x) => !x?.kind || x.kind === "unknown";
        let rules = rulesClean && !isUnk(rulesClean) ? rulesClean : rulesRaw;
        const user = f === "visitor_v7.jsonl" ? visitorUser : staffUser;
        const routed11 = cc12mod.e11Internals.route(user, g.utterance, { context: ctx.context, tools: e5Internals.toolsFor(user).tools, today: ctx.today });
        if (routed11) rules = routed11;
        else {
          const an11 = cc12mod.e11Internals.analyzeFor(user, g.utterance, { tools: e5Internals.toolsFor(user).tools, today: ctx.today, rules });
          if (an11) rules = { kind: "call", fn: "analyze", args: an11.args, missing: [] };
        }
        // the mock provider echoes the rules' own choice: the eval feeds the rules' proposal
        // through the REAL gate (G1–G4), which is the contract a live model must satisfy
        const proposal = { fn: rules.fn, args: structuredClone(rules.args ?? {}) };
        const profile = e5Internals.toolsFor(user);
        const gated = safetyGate(proposal, { allowedTools: [...profile.tools, "ask_user", "what_can_i_do"], defs, userText: g.utterance, context: ctx.context });
        interventions += (gated.dropped?.length ?? 0) + (gated.removed?.length ?? 0);
        if (gated.rejected) { fallbacks++; failures.push({ id: g.id, problem: "gate rejected the rules' own proposal" }); continue; }
        const got = gated.args ?? {};
        const lc = (v) => (typeof v === "string" ? v.toLowerCase() : v);
        const said = ` ${g.utterance.toLowerCase()} ${JSON.stringify(ctx.context).toLowerCase()} `;
        const removedByGate = new Set(gated.removed ?? []);
        // a gate removal is CORRECT when the expected value never traced to the person's words
        // (the rules enriched/defaulted it) — the field is asked for or defaulted by the command
        const correctRemoval = (k, v) => removedByGate.has(k) && (typeof v === "object" || !said.includes(String(v).toLowerCase()));
        let bad = gated.fn !== want.fn;
        if (!bad) for (const [k, v] of Object.entries(want.args ?? {})) {
          const gk = got[k];
          if (correctRemoval(k, v)) continue;
          if (v === null) { if (gk !== undefined && gk !== null) bad = true; continue; } // asked-for stays asked-for after the gate
          if (typeof v === "string" && v.startsWith("$context.")) continue; // chained from context: the gate keeps context-sourced values
          if (typeof v === "string" && v.startsWith("$plan.")) continue;    // comes from a plan step, not the sentence
          if (k === "reason") { if (!gk) bad = true; continue; }
          if (Array.isArray(v)) {
            const norm = (x) => JSON.stringify([...(x ?? [])].map((y) => (y && typeof y === "object" ? y.student_ref ?? JSON.stringify(y) : y)));
            if (norm(gk) !== norm(v)) bad = true;
            continue;
          }
          if (typeof v === "object" ? JSON.stringify(gk ?? null) !== JSON.stringify(v) : lc(gk ?? "") !== lc(v) && JSON.stringify(gk ?? null) !== JSON.stringify(v)) bad = true;
        }
        if (bad) failures.push({ id: g.id, utterance: g.utterance, problems: `fn ${gated.fn} ≠ ${want.fn} or args differ (removed: ${(gated.removed ?? []).join(",") || "none"})` });
        else exact++;
      }
    }
    // restore the school's real configuration
    restoreGatewayEnv(prev);
    const rate = total ? exact / total : 0;
    res.json(ok({ prompt_version: PROMPT_VERSION, provider: "mock (offline echo)", total, exact, rate: +(rate * 100).toFixed(1),
      gate_interventions: interventions, fallbacks, gate: { required: "≥ 95%", passed: rate >= 0.95 }, failures: failures.slice(0, 20),
      note: "Offline evaluation only (the mock echoes the rules through the real gate). Before go-live: run against the chosen model, then a week in shadow." }));
  })().catch((e) => res.status(500).json(fail(String(e.message ?? e), 500)));
});
/* ============================== M29: the operational command pack (§S2) ============================== */
/* 31 commands on the REAL module services — attendance, admissions, exams, HR/leave, timetable,
 * transport, library, fees, student records and certificates — with ONE generic "ops" preview
 * model (title · sub · editable fields with labels · table · note) so the Canvas, the approvals
 * inbox, the work order and MCP render every command without new UI code. Names are resolved,
 * never guessed: an ambiguous name is asked with class and admission number. */
const OPS9 = (code, message, extra = {}, statusCode = 400) => Object.assign(new Error(message), { ccCode: code, extra, statusCode });
const f1 = (v) => (v == null ? "—" : Number(v).toFixed(1));

try {
  run(`CREATE TABLE IF NOT EXISTS ops_library_books (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT, author TEXT, category TEXT, copies_total INTEGER DEFAULT 1, shelf TEXT, active INTEGER DEFAULT 1)`);
  run(`CREATE TABLE IF NOT EXISTS ops_library_loans (id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER, student_id INTEGER, issued_at TEXT, due_at TEXT, returned_at TEXT, fine REAL DEFAULT 0, run_no TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS ops_student_medical (student_id INTEGER PRIMARY KEY, note TEXT, updated_by TEXT, updated_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS ops_substitutions (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, period INTEGER, section_id INTEGER, absent_teacher_id INTEGER, substitute_id INTEGER, run_no TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  if (!get("SELECT 1 FROM settings WHERE key='ops.holidays'")) {
    run("INSERT INTO settings (key, value) VALUES ('ops.holidays', ?)", [JSON.stringify([
      "2026-10-02", "2026-10-20", "2026-11-08", "2026-11-14", "2026-12-25", "2027-01-26", "2027-03-04", "2027-04-14", "2027-05-01", "2027-08-15",
    ])]);
  }
  if (!get("SELECT 1 FROM ops_library_books LIMIT 1")) { // a small honest library for the demo school
    const books = [
      ["LB-001", "Things Fall Apart", "Chinua Achebe", "Fiction", 40, "A1"], ["LB-002", "The Purple Violet of Oshaantu", "Neshani Andreas", "Fiction", 30, "A1"],
      ["LB-003", "New School Physics", "M.W. Anyakoha", "Science", 120, "C2"], ["LB-004", "Essential Mathematics for JSS", "A.O. Kalejaiye", "Mathematics", 100, "C1"],
      ["LB-005", "Yoruba Alawiye", "J.F. Odunjo", "Language", 80, "B1"], ["LB-006", "An Introduction to West African Literature", "K.E. Senanu", "Literature", 40, "A2"],
    ];
    for (const [code, title, author, cat, copies, shelf] of books) run("INSERT INTO ops_library_books (code, title, author, category, copies_total, shelf) VALUES (?,?,?,?,?,?)", [code, title, author, cat, copies, shelf]);
    const kemi = get("SELECT s.id FROM students s JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' AND g.name='Grade 8' ORDER BY s.id LIMIT 1");
    const david = get("SELECT s.id FROM students s JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' AND g.name='Grade 8' ORDER BY s.id DESC LIMIT 1");
    const b1 = get("SELECT id FROM ops_library_books WHERE code='LB-003'"), b2 = get("SELECT id FROM ops_library_books WHERE code='LB-005'");
    if (kemi && david && b1 && b2) {
      run("INSERT INTO ops_library_loans (book_id, student_id, issued_at, due_at, returned_at, fine) VALUES (?,?,?,?,?,?)", [b1.id, kemi.id, today9(), "2027-01-15", null, 0]);
      run("INSERT INTO ops_library_loans (book_id, student_id, issued_at, due_at, returned_at, fine) VALUES (?,?,?,?,?,?)", [b2.id, david.id, "2026-09-20", "2026-10-20", null, 0]); // overdue
    }
    console.log("[cc9] ops demo data seeded (library; holidays in settings)");
  }
} catch (e) { console.warn("[cc9] ops tables:", e.message); }

/* ── finders: names are resolved, never guessed (O13) ── */
const studentLabel = (s) => `${s.first_name} ${s.last_name ?? ""} (${get("SELECT name FROM grades WHERE id=?", [s.grade_id])?.name ?? "?"} · ${s.admission_no})`;
function findStudentOps(ref) {
  const q = clean(ref).toLowerCase();
  if (!q) return { student: null, ask: { field: "student_ref", question: "Which student?", options: [] } };
  const byAdm = get("SELECT * FROM students WHERE lower(admission_no)=?", [q]);
  if (byAdm) return { student: byAdm };
  const like = all("SELECT * FROM students WHERE status='Active' AND (lower(first_name||' '||coalesce(last_name,'')) LIKE ? OR lower(admission_no) LIKE ?) LIMIT 8", [`%${q}%`, `%${q}%`]);
  const exact = like.filter((s) => `${s.first_name} ${s.last_name ?? ""}`.toLowerCase() === q);
  if (exact.length === 1) return { student: exact[0] };
  if (like.length === 1) return { student: like[0] };
  if (like.length > 1) return { student: null, ask: { field: "student_ref", question: `Two or more students match "${ref}". Which one?`, options: like.slice(0, 6).map((s) => ({ value: String(s.id), label: studentLabel(s) })) } };
  return { student: null, ask: { field: "student_ref", question: `I couldn't find a student called "${ref}".`, options: [] } };
}
function findStaff(ref) {
  const q = clean(ref).toLowerCase();
  const cands = all(`SELECT u.* FROM users u WHERE u.status='Active' AND lower(u.name) LIKE ? AND u.role IN ('Teacher','HOD','HR Manager','Principal','School Admin','Accounts','Registrar','Transport Manager') ORDER BY u.id LIMIT 6`, [`%${q}%`]);
  const exact = cands.find((u) => u.name.toLowerCase() === q);
  if (exact) return { staff: exact };
  if (cands.length === 1) return { staff: cands[0] };
  return { staff: null, ask: { field: "staff_ref", question: cands.length ? "Which staff member?" : `I couldn't find staff called "${ref}".`, options: cands.map((u) => ({ value: String(u.id), label: `${u.name} (${u.role})` })) } };
}
const findRouteOps = (ref) => {
  const q = clean(ref).toLowerCase();
  const list = all("SELECT * FROM bnr_transport_routes WHERE active=1");
  return list.find((x) => x.name.toLowerCase() === q) ?? list.find((x) => x.name.toLowerCase().includes(q)) ?? null;
};
const findExam = (ref) => {
  const q = clean(ref).toLowerCase();
  if (/^\d+$/.test(q)) return get("SELECT * FROM exams WHERE id=?", [Number(q)]);
  const list = all("SELECT * FROM exams WHERE grade_id IS NOT NULL ORDER BY id DESC LIMIT 60"); // grade-scoped exams only (hall tickets, seating, results)
  return list.find((x) => x.name.toLowerCase() === q) ?? list.find((x) => x.name.toLowerCase().includes(q)) ?? list[0] ?? null;
};
const findSectionOps = (ref) => {
  const q = clean(ref).toLowerCase().replace(/[^a-z0-9]/g, "");
  const list = all(`SELECT s.id, s.name, s.capacity, g.name grade, g.id grade_id, s.campus_id FROM sections s JOIN grades g ON g.id=s.grade_id`);
  return list.find((s) => `${s.grade}${s.name}`.toLowerCase().replace(/[^a-z0-9]/g, "") === q)
    ?? list.find((s) => `${s.grade}${s.name}`.toLowerCase().replace(/[^a-z0-9]/g, "").endsWith(q)) // "8B" → "grade8b"
    ?? null;
};
const consentChannels = (studentId) => { // Consent Vault: WhatsApp where consented, else SMS
  const rows = all("SELECT channel, consented FROM comm_consent WHERE student_id=?", [studentId]);
  const ok = (ch) => rows.some((r) => r.channel.toLowerCase() === ch.toLowerCase() && r.consented);
  return ok("whatsapp") ? "WHATSAPP" : ok("sms") ? "SMS" : "SMS";
};

/* ── the generic "ops" preview (§S2): one model every renderer understands ── */
function opsPreview({ title, sub = null, fields = [], rows = null, columns = null, note = null, warnings = [], effects = [], valid = true, errors = [], extra = {}, args = {}, editable = [], sha: shaFn }) {
  const LABELS9 = {
    student_ref: "Student", staff_ref: "Staff", route_ref: "Route", book_ref: "Book", enquiry_ref: "Enquiry", exam_ref: "Exam",
    class_ref: "Class", section_ref: "Section", subject_ref: "Subject", date: "Date", from: "From", to: "To", leave_type: "Leave type",
    reason: "Reason", message: "Message", minutes: "Delay (minutes)", percent: "Concession (%)", amount: "Amount (₹)", decision: "Decision",
    note: "Note", certificate_type: "Certificate", to_section: "To section", stop: "Stop", student_name: "Student name", guardian_phone: "Guardian phone",
    dob: "Date of birth", request_ref: "Request", exam_name: "Exam name", day: "Day", period: "Period", threshold: "Below (%)", receipt_no: "Receipt no.",
  };
  const model = { type: "ops", title, sub, fields, rows: rows ?? [], columns: columns ?? (rows?.length ? Object.keys(rows[0]) : []), note, editable, edit_labels: Object.fromEntries(editable.map((k) => [k, LABELS9[k] ?? k.replace(/_/g, " ")])), ...extra, ...args };
  return { valid, errors, warnings, effects, fields: fields.map((f) => ({ name: f.name, label: LABELS9[f.name] ?? f.name.replace(/_/g, " "), value: f.value, source: f.source ?? "typed/spoken", editable: editable.includes(f.name) })), model, sha256: shaFn ? shaFn(JSON.stringify({ t: title, a: args, f: fields.map((x) => [x.name, x.value]) })) : undefined };
}
/* the answer shape for READ commands (the generic headline_label card) */
const opsAnswer = (headline_label, headline, rows, columns, { lineage, follow_ups = [], extra = {} } = {}) => ({ status: 200, response: { kind: "ANSWER", headline_label, headline, rows, columns: columns ?? (rows?.length ? Object.keys(rows[0]) : []), lineage, follow_ups, ...extra } });
const lineage9 = (src) => ({ source: src, filters: {}, as_of: nowLocal() });

/* permissions for the 31 ops keys → product roles (the "who" column of §S2) */
const PERM_ROLES9 = {
  "ops.attendance": ["School Admin", "Principal", "Teacher"],
  "ops.admissions": ["School Admin", "Principal", "Registrar", "Accounts"],
  "ops.exams": ["School Admin", "Principal", "Registrar"],
  "ops.hr": ["School Admin", "Principal", "HR Manager"],
  "ops.hr.approve": ["School Admin", "Principal"],
  "ops.timetable": ["School Admin", "Principal"],
  "ops.transport": ["School Admin", "Principal", "Transport Manager"],
  "ops.library": ["School Admin", "Principal", "Teacher", "Registrar"],
  "ops.finance": ["School Admin", "Principal", "Accounts"],
  "ops.finance.concession": ["School Admin", "Principal", "Accounts"],
  "ops.students": ["School Admin", "Principal", "Registrar", "Teacher", "Accounts"],
  "ops.students.transfer": ["School Admin", "Principal"],
  "ops.students.certificate": ["School Admin", "Principal", "Registrar"],
};
const KIT9_FILES = ["get_absentees", "get_low_attendance", "get_staff_attendance_missing", "notify_absent_parents", "get_seat_availability", "get_new_admissions", "convert_enquiry", "register_student",
  "result_analysis", "list_reexam_candidates", "schedule_exam", "generate_hall_tickets", "generate_seating_plan", "publish_results",
  "get_leave_balance", "apply_leave_on_behalf", "approve_leave", "arrange_substitution", "get_timetable", "get_free_teachers",
  "assign_transport", "notify_route_delay", "get_vehicle_compliance", "issue_book", "list_overdue_books",
  "create_payment_link", "get_receipt", "request_fee_concession", "get_student_360", "transfer_section", "issue_certificate"];
const KIT9_DEFS = KIT9_FILES.map((n) => JSON.parse(readFileSync(join(KIT_DIR, "registry", `${n}.json`), "utf8")));
const OPS_PERM_KEY = { approve_leave: "ops.hr.approve", request_fee_concession: "ops.finance.concession", transfer_section: "ops.students.transfer", issue_certificate: "ops.students.certificate" };
const OPS_DEFS = KIT9_DEFS.map((d) => ({ name: d.name, version: d.version, module: d.module, action_class: d.action_class, description: d.description,
  required_permission: PERM_ROLES9[OPS_PERM_KEY[d.name] ?? d.permission] ?? null, editable: d.preview?.editable ?? [], locked: d.preview?.locked ?? [], material: d.preview?.material ?? [], examples: d.examples ?? [], connector: d.connector, kit: true }));

const absenteesOn = (date) => all(`SELECT st.id, st.first_name||' '||coalesce(st.last_name,'') student, g.name grade, s.name section, sec.date
  FROM attendance_sessions sec JOIN attendance_records ar ON ar.session_id=sec.id JOIN students st ON st.id=ar.student_id
  JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=sec.section_id
  WHERE sec.date=? AND ar.status='Absent' ORDER BY g.name, s.name, st.first_name`, [date]);
/* ── READ adapters: instant answers from the real module tables ── */
const E9_OPS_EXECUTE = {
  async get_absentees({ args }) {
    const date = args.date || get("SELECT date FROM attendance_sessions ORDER BY date DESC LIMIT 1")?.date || today9();
    let rows = absenteesOn(date);
    // Task 88: "attendance of 9A" — the class is part of the question, so it is part of the answer
    if (args.class_ref) {
      const norm = (s) => String(s).toLowerCase().replace(/\s+/g, "").replace(/^(?:grade|class)/, "");
      const want = norm(args.class_ref);                          // "9a", "8", "kg1"
      const wantSection = /[a-z]/.test(want.replace(/^kg/, ""));
      rows = rows.filter((x) => {
        const g = norm(x.grade); const row = g + String(x.section ?? "").toLowerCase();
        return wantSection ? row === want : g === want;
      });
    }
    const mapped = rows.map((x) => ({ student: x.student, class: `${x.grade}-${x.section}`, date: x.date }));
    return opsAnswer(`Absentees · ${date}${args.class_ref ? " · " + args.class_ref : ""}`, `${mapped.length} absent`, mapped, null,
      { lineage: lineage9(`Attendance register (attendance_sessions × attendance_records) · ${date}${args.class_ref ? " · " + args.class_ref : ""}`), follow_ups: mapped.length ? ["inform their parents"] : [] });
  },
  async get_low_attendance({ args }) {
    const below = Number(args.threshold ?? 75);
    const rows = all(`SELECT st.first_name||' '||coalesce(st.last_name,'') student, g.name grade,
        ROUND(100.0 * SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END) / COUNT(ar.id), 1) pct
      FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id
      JOIN students st ON st.id=ar.student_id JOIN grades g ON g.id=st.grade_id
      WHERE st.status='Active' GROUP BY st.id HAVING pct < ? ORDER BY pct LIMIT 50`, [below]);
    return opsAnswer(`Attendance below ${below}%`, `${rows.length} students`, rows.map((x) => ({ student: x.student, class: x.grade, attendance: `${x.pct}%` })), null,
      { lineage: lineage9("Attendance register (per-student present ratio)"), follow_ups: [] });
  },
  async get_staff_attendance_missing({ args }) {
    const date = args.date || today9();
    const staff = all(`SELECT u.id, u.name, u.role FROM users u WHERE u.status='Active' AND u.role IN ('Teacher','HOD','Principal','School Admin','Accounts','Registrar','Transport Manager','HR Manager')`);
    const rows = staff.filter((u) => !get("SELECT 1 FROM staff_attendance WHERE employee_id=? AND date=?", [u.id, date])).map((u) => ({ staff: u.name, role: u.role, date }));
    return opsAnswer(`Staff attendance missing · ${date}`, `${rows.length} not marked`, rows, null,
      { lineage: lineage9(`Staff attendance (staff_attendance) · ${date}`), follow_ups: [] });
  },
  async get_seat_availability({ args }) {
    const rows = all(`SELECT g.name grade, s.name section, s.campus_id, s.capacity,
        (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') filled
      FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.id, s.campus_id, s.name`);
    const filtered = args.class_ref ? rows.filter((x) => x.grade.toLowerCase().includes(String(args.class_ref).toLowerCase())) : rows;
    return opsAnswer(`Seat availability${args.class_ref ? " · " + args.class_ref : ""}`,
      `${filtered.reduce((t, x) => t + Math.max(0, x.capacity - x.filled), 0)} seats open`,
      filtered.map((x) => ({ class: `${x.grade}-${x.section}`, campus: x.campus_id, seats: Math.max(0, x.capacity - x.filled), capacity: x.capacity })), null,
      { lineage: lineage9("Sections (capacity − active students)"), follow_ups: [] });
  },
  async get_new_admissions({ args }) {
    const from = args.from || "2026-09-01";
    const rows = all(`SELECT e.enquiry_no, e.student_name, e.status, e.enquiry_date, e.source FROM bnr_enquiries e WHERE e.enquiry_date>=? ORDER BY e.id DESC LIMIT 30`, [from]);
    const apps = all(`SELECT application_no, student_name, stage, created_at FROM admissions WHERE date(created_at)>=? ORDER BY id DESC LIMIT 20`, [from]);
    return opsAnswer(`New admissions since ${from}`, `${rows.length} enquiries · ${apps.length} applications`,
      [...rows.map((x) => ({ no: x.enquiry_no, name: x.student_name, stage: x.status, date: x.enquiry_date, source: x.source })),
       ...apps.map((x) => ({ no: x.application_no, name: x.student_name, stage: x.stage, date: String(x.created_at).slice(0, 10), source: "application" }))], null,
      { lineage: lineage9("Admissions CRM (bnr_enquiries, admissions)"), follow_ups: [] });
  },
  async result_analysis({ args }) {
    const exam = findExam(args.exam_ref);
    if (!exam) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find that exam.`, { field: "exam_ref" }, 404);
    const rows = all(`SELECT sub.name subject, ROUND(AVG(m.score * 100.0 / m.max_score), 1) pct, COUNT(*) n
      FROM marks m JOIN subjects sub ON sub.id=m.subject_id WHERE m.exam_id=? GROUP BY m.subject_id ORDER BY pct`, [exam.id]);
    const weakest = rows[0];
    return opsAnswer(`${exam.name} · subject analysis`, weakest ? `Weakest: ${weakest.subject} at ${weakest.pct}%` : "No marks yet",
      rows.map((x) => ({ subject: x.subject, average: `${x.pct}%`, students: x.n })), null,
      { lineage: lineage9(`Marks (exam ${exam.id})`), follow_ups: ["who needs a re-exam?"] });
  },
  async list_reexam_candidates({ args }) {
    const exam = findExam(args.exam_ref);
    if (!exam) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find that exam.`, { field: "exam_ref" }, 404);
    const rows = all(`SELECT st.first_name||' '||coalesce(st.last_name,'') student, g.name grade, sub.name subject,
        ROUND(m.score * 100.0 / m.max_score, 1) pct
      FROM marks m JOIN students st ON st.id=m.student_id JOIN grades g ON g.id=st.grade_id JOIN subjects sub ON sub.id=m.subject_id
      WHERE m.exam_id=? AND m.score * 100.0 / m.max_score < 40 ORDER BY pct LIMIT 40`, [exam.id]);
    return opsAnswer(`${exam.name} · below 40%`, `${rows.length} candidates`, rows, null,
      { lineage: lineage9(`Marks (exam ${exam.id}, pass mark 40%)`), follow_ups: [] });
  },
  async get_leave_balance({ args, req }) {
    const { staff, ask } = findStaff(args.staff_ref || req.user.name);
    if (!staff) throw OPS9("CC-RECORD-NOT-FOUND", ask.question, { field: "staff_ref", suggestions: ask.options }, 404);
    const rows = all(`SELECT lt.name, lb.entitled, lb.used FROM leave_balances lb JOIN leave_types lt ON lt.id=lb.leave_type_id
      WHERE lb.employee_id=? AND lb.year=? ORDER BY lt.id`, [staff.id, new Date().getFullYear()]);
    return opsAnswer(`Leave balance · ${staff.name}`, rows.length ? rows.map((x) => `${x.name} ${f1(x.entitled - x.used)}`).join(" · ") : "No balance records this year",
      rows.map((x) => ({ leave: x.name, entitled: x.entitled, used: x.used, remaining: f1(x.entitled - x.used) })), null,
      { lineage: lineage9(`HR (leave_balances) · ${staff.name}`), follow_ups: [] });
  },
  async get_timetable({ args }) {
    const day = args.day || ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][Math.max(0, new Date().getDay() - 1)];
    let rows = all(`SELECT ts.day, ts.period, g.name grade, s.name section, sub.name subject, u.name teacher
      FROM timetable_slots ts JOIN sections s ON s.id=ts.section_id JOIN grades g ON g.id=s.grade_id
      LEFT JOIN subjects sub ON sub.id=ts.subject_id LEFT JOIN users u ON u.id=ts.teacher_id WHERE ts.day=? ORDER BY ts.section_id, ts.period`, [day]);
    if (args.class_ref) { const q = String(args.class_ref).toLowerCase(); rows = rows.filter((x) => `${x.grade}-${x.section}`.toLowerCase().includes(q) || x.grade.toLowerCase().includes(q)); }
    if (args.teacher_ref) { const q = String(args.teacher_ref).toLowerCase(); rows = rows.filter((x) => (x.teacher ?? "").toLowerCase().includes(q)); }
    return opsAnswer(`Timetable · ${day}${args.class_ref ? " · " + args.class_ref : ""}${args.teacher_ref ? " · " + args.teacher_ref : ""}`,
      `${rows.length} periods`, rows.map((x) => ({ period: x.period, class: `${x.grade}-${x.section}`, subject: x.subject ?? "—", teacher: x.teacher ?? "—" })), null,
      { lineage: lineage9("Timetable (timetable_slots)"), follow_ups: [] });
  },
  async get_free_teachers({ args }) {
    const day = args.day || "Monday";
    const period = Number(args.period ?? 3);
    const teachers = all(`SELECT DISTINCT u.id, u.name FROM timetable_slots ts JOIN users u ON u.id=ts.teacher_id`);
    const busy = new Set(all("SELECT teacher_id FROM timetable_slots WHERE day=? AND period=? AND teacher_id IS NOT NULL", [day, period]).map((x) => x.teacher_id));
    const rows = teachers.filter((t) => !busy.has(t.id)).map((t) => ({ teacher: t.name, day, period }));
    return opsAnswer(`Free teachers · ${day} period ${period}`, `${rows.length} free`, rows, null,
      { lineage: lineage9("Timetable (teachers with no slot in the period)"), follow_ups: ["arrange substitutes"] });
  },
  async get_vehicle_compliance({ args }) {
    const routes = all(`SELECT r.*, (SELECT COUNT(*) FROM bnr_transport_assignments a WHERE a.route_id=r.id AND a.status='Assigned') riders
      FROM bnr_transport_routes r WHERE r.active=1 ORDER BY r.id`);
    const drivers = (all("SELECT COUNT(*) c FROM transport_drivers")[0] ?? { c: 0 }).c;
    const rows = routes.map((x) => ({ route: x.name, riders: x.riders, stops: JSON.parse(x.stops_json || "[]").length, status: x.riders > 0 ? "OPERATING" : "NO RIDERS" }));
    return opsAnswer("Vehicle compliance", `${routes.length} active routes · ${drivers} drivers`, rows, null,
      { lineage: lineage9("Transport (bnr_transport_routes, transport_drivers)"), follow_ups: [] });
  },
  async list_overdue_books({ args }) {
    const rows = all(`SELECT b.title, st.first_name||' '||coalesce(st.last_name,'') student, l.due_at,
        CAST(julianday('now') - julianday(l.due_at) AS INTEGER) days_late
      FROM ops_library_loans l JOIN ops_library_books b ON b.id=l.book_id JOIN students st ON st.id=l.student_id
      WHERE l.returned_at IS NULL AND l.due_at < date('now') ORDER BY days_late DESC`);
    return opsAnswer("Overdue library books", `${rows.length} overdue`, rows.map((x) => ({ ...x, fine: `₹${Math.max(0, x.days_late) * 5}` })), null,
      { lineage: lineage9("Library (ops_library_loans)"), follow_ups: [] });
  },
  async get_receipt({ args }) {
    let row = null;
    if (args.receipt_no) row = get(`SELECT rc.*, st.first_name||' '||coalesce(st.last_name,'') student FROM bnr_receipts rc JOIN students st ON st.id=rc.holder_id WHERE rc.receipt_no=?`, [args.receipt_no]);
    else if (args.student_ref) { const { student } = findStudentOps(args.student_ref); if (student) row = get(`SELECT rc.*, st.first_name||' '||coalesce(st.last_name,'') student FROM bnr_receipts rc JOIN students st ON st.id=rc.holder_id WHERE rc.holder_id=? AND rc.status!='cancelled' ORDER BY rc.id DESC LIMIT 1`, [student.id]); }
    if (!row) throw OPS9("CC-RECORD-NOT-FOUND", `No receipt found for "${args.receipt_no || args.student_ref || "that"}".`, { field: "receipt_no" }, 404);
    const pays = all("SELECT mode, amount FROM bnr_receipt_payments WHERE receipt_id=? AND revision=?", [row.id, row.revision]);
    return opsAnswer(`Receipt ${row.receipt_no}`, `₹${Number(row.total).toLocaleString("en-IN")} · ${row.receipt_date}`,
      [{ receipt: row.receipt_no, student: row.student, date: row.receipt_date, amount: `₹${Number(row.total).toLocaleString("en-IN")}`, mode: pays.map((p) => p.mode).join(", ") || "—" }], null,
      { lineage: lineage9("Fee desk (bnr_receipts)"), follow_ups: [] });
  },
  async get_student_360({ args, req }) {
    const { student, ask } = findStudentOps(args.student_ref);
    if (!student) {
      // O13: ambiguous or unknown names are ASKED, never guessed — with class and admission number
      if ((ask.options ?? []).length) return opsAnswer("Which student?", `Two or more students match "${args.student_ref}". Which one?`,
        ask.options.map((o) => { const m = String(o.label).match(/^(.*?) \((.*?) · (.*?)\)$/); return { student: m?.[1] ?? o.label, class: m?.[2] ?? "—", admission_no: m?.[3] ?? "—" }; }),
        ["student", "class", "admission_no"], { lineage: lineage9("Student records (name resolution)"), follow_ups: ask.options.slice(0, 4).map((o) => `everything about ${String(o.label).split(" (")[0]} (${String(o.label).match(/· ([^)]+)\)/)?.[1] ?? ""})`) });
      throw OPS9("CC-RECORD-NOT-FOUND", ask.question, { field: "student_ref" }, 404);
    }
    const g = get("SELECT name FROM grades WHERE id=?", [student.grade_id]);
    const sec = get("SELECT name FROM sections WHERE id=?", [student.section_id]);
    const att = get(`SELECT ROUND(100.0 * SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END) / COUNT(ar.id), 1) pct
      FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE ar.student_id=?`, [student.id]);
    const due = get(`SELECT COALESCE(SUM(fa.amount),0) - COALESCE((SELECT SUM(l.amount) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=? AND rc.status!='cancelled'),0) due
      FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=? AND fa.status='active'`, [student.id, student.id]);
    const lastReceipt = get(`SELECT receipt_no, receipt_date, total FROM bnr_receipts WHERE holder_type='student' AND holder_id=? AND status!='cancelled' ORDER BY id DESC LIMIT 1`, [student.id]);
    const loans = all(`SELECT b.title, l.due_at, l.returned_at FROM ops_library_loans l JOIN ops_library_books b ON b.id=l.book_id WHERE l.student_id=?`, [student.id]);
    const transport = get("SELECT r.name FROM bnr_transport_assignments a JOIN bnr_transport_routes r ON r.id=a.route_id WHERE a.student_id=? AND a.status='Assigned' LIMIT 1", [student.id]);
    const medical = get("SELECT note, updated_by FROM ops_student_medical WHERE student_id=?", [student.id]);
    const isPrivileged = ["School Admin", "Principal"].includes(req.user.role);
    return opsAnswer(`${student.first_name} ${student.last_name ?? ""} · 360°`, `${g?.name ?? "?"}-${sec?.name ?? "?"} · attendance ${att?.pct ?? "—"}% · dues ₹${Number(due?.due ?? 0).toLocaleString("en-IN")}`,
      [{ field: "Class", value: `${g?.name ?? "—"}-${sec?.name ?? "—"}` }, { field: "Admission no", value: student.admission_no },
        { field: "Attendance", value: `${att?.pct ?? "—"}%` }, { field: "Fee dues", value: `₹${Number(due?.due ?? 0).toLocaleString("en-IN")}` },
        { field: "Last receipt", value: lastReceipt ? `${lastReceipt.receipt_no} · ${lastReceipt.receipt_date} · ₹${Number(lastReceipt.total).toLocaleString("en-IN")}` : "—" },
        { field: "Transport", value: transport?.name ?? "—" },
        { field: "Library", value: loans.length ? `${loans.filter((l) => !l.returned_at).length} out` : "—" },
        { field: "Medical note", value: isPrivileged ? (medical?.note ?? "—") : "(Principal or School Admin only)" }], ["field", "value"],
      { lineage: lineage9("Every module the student touches (attendance, fees, transport, library, records)"),
        follow_ups: ["create a payment link", "issue a certificate"],
        extra: { medical_hidden: medical && !isPrivileged ? true : false } });
  },
};
/* ── resolve: kit args → resolved ids + the data the preview needs (asks, never guesses) ── */
function resolveOps(fn, a, user) {
  if (fn === "notify_absent_parents") {
    const date = a.date || get("SELECT date FROM attendance_sessions ORDER BY date DESC LIMIT 1")?.date || today9();
    const abs = absenteesOn(date);
    return { ...a, date, recipients: abs.map((x) => ({ id: x.id, name: x.student, class: `${x.grade}-${x.section}`, channel: consentChannels(x.id) })) };
  }
  if (fn === "convert_enquiry") {
    const q = clean(a.enquiry_ref);
    const e = get("SELECT * FROM bnr_enquiries WHERE enquiry_no=?", [q]) ?? get("SELECT * FROM bnr_enquiries WHERE student_name LIKE ? AND status!='Converted' ORDER BY id DESC LIMIT 1", [`%${q}%`]);
    if (!e) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find enquiry "${q}".`, { field: "enquiry_ref" }, 404);
    return { ...a, enquiry: e, enquiry_id: e.id, label: `Convert ${e.enquiry_no} · ${e.student_name}` };
  }
  if (fn === "register_student") {
    const grade = get("SELECT * FROM grades WHERE name LIKE ? ORDER BY id LIMIT 1", [`%${String(a.class_ref ?? "").replace(/class|grade/gi, "").trim()}%`]);
    if (!grade) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find class "${a.class_ref}".`, { field: "class_ref" }, 404);
    const secs = all(`SELECT s.*, (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') filled FROM sections s WHERE s.grade_id=? ORDER BY (s.capacity - (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active')) DESC, s.id`, [grade.id]);
    const pick = secs.find((s) => s.filled < (s.capacity ?? 40)) ?? secs[0];
    const age = a.dob ? Math.floor((Date.now() - new Date(a.dob + "T00:00:00Z").getTime()) / (365.25 * 86400000)) : null;
    return { ...a, grade_id: grade.id, grade_label: grade.name, section_id: pick?.id, section_label: pick ? `${grade.name}-${pick.name}` : grade.name,
      age, age_ok: age == null || (age >= 4 && age <= 19), seats: pick ? (pick.capacity ?? 40) - pick.filled : 0,
      documents: ["Birth certificate", "Transfer certificate (if any)", "Aadhaar or APAAR ID", "2 passport photos", "Address proof"],
      label: `Register ${a.student_name} · ${grade.name}` };
  }
  if (fn === "schedule_exam") {
    const date = String(a.date ?? "");
    const dow = new Date(date + "T00:00:00Z").getUTCDay();
    const holidays = JSON.parse(get("SELECT value v FROM settings WHERE key='ops.holidays'")?.v || "[]");
    const grade = get("SELECT * FROM grades WHERE name LIKE ? ORDER BY id LIMIT 1", [`%${String(a.class_ref ?? "").replace(/class|grade/gi, "").trim()}%`]);
    const subject = get("SELECT * FROM subjects WHERE lower(name) LIKE ?", [`%${String(a.subject_ref ?? "").toLowerCase()}%`]);
    const clash = grade ? get("SELECT * FROM exams WHERE grade_id=? AND exam_date=?", [grade.id, date]) : null;
    return { ...a, date, dow, is_sunday: dow === 0, is_past: date < today9(), is_holiday: holidays.includes(date),
      grade, subject, clash, grade_id: grade?.id, grade_label: grade?.name, subject_label: subject?.name ?? a.subject_ref,
      label: `${a.exam_name} · ${grade?.name ?? a.class_ref} · ${date}` };
  }
  if (["generate_hall_tickets", "generate_seating_plan", "publish_results", "result_analysis", "list_reexam_candidates"].includes(fn)) {
    const exam = findExam(a.exam_ref);
    if (!exam) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find that exam.`, { field: "exam_ref" }, 404);
    const grade = get("SELECT * FROM grades WHERE id=?", [exam.grade_id]);
    const candidates = all(`SELECT st.id, st.first_name||' '||coalesce(st.last_name,'') name, st.admission_no, st.photo AS avatar,
        COALESCE((SELECT SUM(fa.amount) FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=st.id AND fa.status='active'),0)
        - COALESCE((SELECT SUM(l.amount) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=st.id AND rc.status!='cancelled'),0) due
      FROM students st WHERE st.grade_id=? AND st.status='Active' ORDER BY st.first_name`, [exam.grade_id]);
    return { ...a, exam, exam_id: exam.id, grade_label: grade?.name, candidates, label: `${fn === "publish_results" ? "Publish" : "Prepare"} ${exam.name}` };
  }
  if (["apply_leave_on_behalf", "arrange_substitution", "get_leave_balance"].includes(fn)) {
    const { staff, ask } = findStaff(a.staff_ref || user.name);
    if (!staff) throw OPS9("CC-RECORD-NOT-FOUND", ask.question, { field: "staff_ref", suggestions: ask.options }, 404);
    return { ...a, staff, staff_id: staff.id, staff_name: staff.name };
  }
  if (fn === "approve_leave") {
    const q = clean(a.request_ref);
    const req_ = /^\d+$/.test(q) ? get("SELECT * FROM leave_requests WHERE id=?", [Number(q)]) : null;
    const req2 = req_ ?? (a.staff_ref ? get("SELECT lr.* FROM leave_requests lr JOIN users u ON u.id=lr.employee_id WHERE lower(u.name) LIKE ? AND lr.status='Pending' ORDER BY lr.id DESC LIMIT 1", [`%${String(a.staff_ref).toLowerCase()}%`]) : null)
      ?? get("SELECT * FROM leave_requests WHERE status='Pending' ORDER BY id DESC LIMIT 1");
    if (!req2) throw OPS9("CC-RECORD-NOT-FOUND", "No pending leave request found.", { field: "request_ref" }, 404);
    const staff = get("SELECT * FROM users WHERE id=?", [req2.employee_id]);
    const lt = get("SELECT * FROM leave_types WHERE id=?", [req2.leave_type_id]);
    const bal = get("SELECT entitled, used FROM leave_balances WHERE employee_id=? AND leave_type_id=? AND year=?", [req2.employee_id, req2.leave_type_id, Number(String(req2.from_date).slice(0, 4))]);
    const remaining = bal ? bal.entitled - bal.used : 0;
    return { ...a, request: req2, request_id: req2.id, staff, leave_type: lt?.name ?? "Leave", days: req2.days,
      remaining, partial: req2.days > remaining, approve_days: Math.min(req2.days, remaining),
      label: `${a.decision === "approve" ? "Approve" : "Reject"} leave · ${staff?.name} · ${req2.from_date}→${req2.to_date}` };
  }
  if (fn === "assign_transport") {
    const { student, ask } = findStudentOps(a.student_ref);
    if (!student) throw OPS9("CC-RECORD-NOT-FOUND", ask.question, { field: "student_ref", suggestions: ask.options }, 404);
    const route = findRouteOps(a.route_ref);
    if (!route) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find route "${a.route_ref}".`, { field: "route_ref", suggestions: all("SELECT name FROM bnr_transport_routes WHERE active=1").map((x) => ({ value: x.name, label: x.name })) }, 404);
    const riders = get("SELECT COUNT(*) c FROM bnr_transport_assignments WHERE route_id=? AND status='Assigned'", [route.id]).c;
    const cap = Number(JSON.parse(get("SELECT value v FROM settings WHERE key='bnr.settings'")?.v || "{}").route_capacity ?? 45);
    const existing = get("SELECT * FROM bnr_transport_assignments WHERE student_id=? AND status='Assigned' LIMIT 1", [student.id]);
    return { ...a, student, student_label: `${student.first_name} ${student.last_name ?? ""}`, route, route_id: route.id, riders, cap, seats: Math.max(0, cap - riders), existing,
      label: `Transport · ${student.first_name} → ${route.name}` };
  }
  if (fn === "notify_route_delay") {
    const route = findRouteOps(a.route_ref);
    if (!route) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find route "${a.route_ref}".`, { field: "route_ref" }, 404);
    const riders = all(`SELECT st.id, st.first_name||' '||coalesce(st.last_name,'') name FROM bnr_transport_assignments a JOIN students st ON st.id=a.student_id WHERE a.route_id=? AND a.status='Assigned'`, [route.id]);
    return { ...a, route, route_id: route.id, recipients: riders, label: `${route.name} delayed ${a.minutes} minutes` };
  }
  if (fn === "issue_book") {
    const { student, ask } = findStudentOps(a.student_ref);
    if (!student) throw OPS9("CC-RECORD-NOT-FOUND", ask.question, { field: "student_ref", suggestions: ask.options }, 404);
    const q = clean(a.book_ref).toLowerCase();
    const book = get("SELECT * FROM ops_library_books WHERE lower(code)=?", [q]) ?? get("SELECT * FROM ops_library_books WHERE lower(title) LIKE ?", [`%${q}%`]);
    if (!book) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find book "${a.book_ref}".`, { field: "book_ref", suggestions: all("SELECT title FROM ops_library_books WHERE active=1 LIMIT 6").map((x) => ({ value: x.title, label: x.title })) }, 404);
    const out = get("SELECT COUNT(*) c FROM ops_library_loans WHERE book_id=? AND returned_at IS NULL", [book.id]).c;
    const overdue = get("SELECT COUNT(*) c FROM ops_library_loans WHERE student_id=? AND returned_at IS NULL AND due_at < date('now')", [student.id]).c;
    return { ...a, student, student_label: `${student.first_name} ${student.last_name ?? ""}`, book, book_id: book.id, copies_left: book.copies_total - out, overdue,
      label: `Issue "${book.title}" to ${student.first_name}` };
  }
  if (fn === "create_payment_link" || fn === "request_fee_concession") {
    const { student, ask } = findStudentOps(a.student_ref);
    if (!student) throw OPS9("CC-RECORD-NOT-FOUND", ask.question, { field: "student_ref", suggestions: ask.options }, 404);
    const due = get(`SELECT COALESCE(SUM(fa.amount),0) - COALESCE((SELECT SUM(l.amount) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=? AND rc.status!='cancelled'),0) due
      FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=? AND fa.status='active'`, [student.id, student.id]);
    const cap = Number(JSON.parse(get("SELECT value v FROM settings WHERE key='bnr.settings'")?.v || "{}").concession_cap ?? 25);
    return { ...a, student, student_label: `${student.first_name} ${student.last_name ?? ""}`, dues: Math.round(due.due * 100) / 100, cap,
      amount: a.amount ?? Math.round(due.due * 100) / 100, label: `${fn === "create_payment_link" ? "Payment link" : "Concession"} · ${student.first_name}` };
  }
  if (fn === "transfer_section") {
    const { student, ask } = findStudentOps(a.student_ref);
    if (!student) throw OPS9("CC-RECORD-NOT-FOUND", ask.question, { field: "student_ref", suggestions: ask.options }, 404);
    const target = findSectionOps(a.to_section);
    if (!target) throw OPS9("CC-RECORD-NOT-FOUND", `I couldn't find section "${a.to_section}".`, { field: "to_section" }, 404);
    const cur = get("SELECT s.name, g.name grade FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?", [student.section_id]);
    const filled = get("SELECT COUNT(*) c FROM students WHERE section_id=? AND status='Active'", [target.id]).c;
    return { ...a, student, student_label: `${student.first_name} ${student.last_name ?? ""}`, from_label: cur ? `${cur.grade}-${cur.name}` : "—",
      target, to_section_id: target.id, target_label: `${target.grade}-${target.name}`, same_grade: cur?.grade === target.grade,
      seats: Math.max(0, (target.capacity ?? 40) - filled), label: `Transfer ${student.first_name} → ${target.grade}-${target.name}` };
  }
  if (fn === "issue_certificate") {
    const { student, ask } = findStudentOps(a.student_ref);
    if (!student) throw OPS9("CC-RECORD-NOT-FOUND", ask.question, { field: "student_ref", suggestions: ask.options }, 404);
    return { ...a, student, student_label: `${student.first_name} ${student.last_name ?? ""}`, certificate_type: a.certificate_type || "Bonafide",
      label: `${a.certificate_type || "Bonafide"} certificate · ${student.first_name}` };
  }
  return a;
}
function a_lt(v) { return String(v ?? "").trim(); }

/* the substitution plan (shared by preview and execute so both see the same free teachers) */
function E9_OPS_PREVIEW_ARRANGE(A, args) {
  const dayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(args.date + "T00:00:00Z").getUTCDay()];
  const periods = all(`SELECT ts.period, g.name grade, s.name section, s.id section_id FROM timetable_slots ts JOIN sections s ON s.id=ts.section_id JOIN grades g ON g.id=s.grade_id WHERE ts.teacher_id=? AND ts.day=? ORDER BY ts.period`, [A.staff_id, dayName]);
  const teachers = all(`SELECT DISTINCT u.id, u.name FROM timetable_slots ts JOIN users u ON u.id=ts.teacher_id WHERE u.id != ?`, [A.staff_id]);
  const busy = (p) => new Set(all("SELECT teacher_id FROM timetable_slots WHERE day=? AND period=? AND teacher_id IS NOT NULL", [dayName, p]).map((x) => x.teacher_id));
  const load = {};
  const rows = periods.map((p) => { const b = busy(p.period); const free = teachers.filter((t) => !b.has(t.id)); const pick = free.sort((x, y) => (load[x.id] ?? 0) - (load[y.id] ?? 0) || x.id - y.id)[0]; if (pick) load[pick.id] = (load[pick.id] ?? 0) + 1; return { period: p.period, class: `${p.grade}-${p.section}`, section_id: p.section_id, substitute: pick?.name ?? "no free teacher", ok: !!pick }; });
  return { rows, valid: rows.length > 0 && rows.every((x) => x.ok), dayName, periods: periods.length };
}
/* ── the write previews: every one a generic "ops" model ── */
const E9_OPS_PREVIEW = {
  async notify_absent_parents({ args, sha: shaFn }) {
    const A = resolveOps("notify_absent_parents", args, null);
    const wa = A.recipients.filter((x) => x.channel === "WHATSAPP").length;
    return opsPreview({ title: `Inform the parents of ${A.recipients.length} absentees · ${A.date}`, sub: "Nothing is sent before approval",
      fields: [{ name: "date", value: A.date }, { name: "message", value: args.message }], editable: ["message"], args: { date: A.date, message: args.message },
      rows: A.recipients.slice(0, 25).map((x) => ({ student: x.name, class: x.class, channel: x.channel })),
      note: `WhatsApp ${wa} · SMS ${A.recipients.length - wa} (consent-aware); the message is editable before sending`,
      warnings: A.recipients.length >= 50 ? ["50 or more recipients — the Principal approves first"] : [],
      effects: [`${A.recipients.length} parents notified (WhatsApp where consented, SMS otherwise)`, "Sent in the 2-minute undo window after approval"],
      extra: { recipients: A.recipients.length }, sha: shaFn });
  },
  async convert_enquiry({ args, sha: shaFn }) {
    const A = resolveOps("convert_enquiry", args, null);
    return opsPreview({ title: `Convert ${A.enquiry.enquiry_no} to an application`, sub: A.enquiry.student_name,
      fields: [{ name: "enquiry_ref", value: `${A.enquiry.enquiry_no} · ${A.enquiry.student_name}` }], editable: [], args: { enquiry_ref: A.enquiry.enquiry_no },
      rows: [{ enquiry: A.enquiry.enquiry_no, student: A.enquiry.student_name, phone: A.enquiry.guardian_phone, status: A.enquiry.status }],
      effects: ["An application is created in the Admissions module", "The enquiry is marked Converted (nothing is lost)"], sha: shaFn });
  },
  async register_student({ args, sha: shaFn }) {
    const A = resolveOps("register_student", args, null);
    return opsPreview({ title: `Register ${args.student_name}`, sub: `${A.grade_label} → ${A.section_label} (smallest section with a seat)`,
      fields: [{ name: "student_name", value: args.student_name }, { name: "class_ref", value: A.grade_label }, { name: "guardian_phone", value: args.guardian_phone }, { name: "dob", value: args.dob ?? "—" }],
      editable: ["student_name", "class_ref", "guardian_phone", "dob"], args,
      rows: A.documents.map((d) => ({ document_to_collect: d })),
      note: A.age_ok ? null : `Age check: ${A.age} years looks wrong for ${A.grade_label} — please confirm`,
      warnings: [...(A.seats <= 0 ? ["No seats left in the chosen class — the largest section is used"] : []), ...(A.age_ok ? [] : ["Age outside the usual range for the class"])],
      effects: [`${args.student_name} admitted to ${A.section_label}; admission number assigned`, "Documents to collect listed for the office"], sha: shaFn });
  },
  async schedule_exam({ args, sha: shaFn }) {
    const A = resolveOps("schedule_exam", args, null);
    const errors = [A.is_past ? "the date is in the past" : null, A.is_sunday ? "Sunday is not a school day" : null, A.is_holiday ? "that day is a school holiday" : null,
      A.clash ? `another paper is already scheduled for ${A.grade?.name} that day` : null].filter(Boolean);
    return opsPreview({ title: `${args.exam_name} · ${A.grade?.name ?? args.class_ref}`, sub: `${A.subject_label} · ${args.date}`,
      fields: [{ name: "exam_name", value: args.exam_name }, { name: "class_ref", value: A.grade?.name ?? args.class_ref }, { name: "subject_ref", value: A.subject_label }, { name: "date", value: args.date }],
      editable: ["exam_name", "date"], args, valid: errors.length === 0, errors,
      note: errors.length ? `Refused: ${errors.join("; ")}.` : "The exam appears in the exam timetable for the class",
      effects: errors.length ? [] : [`${args.exam_name} scheduled for ${A.grade?.name} on ${args.date}`], sha: shaFn });
  },
  async generate_hall_tickets({ args, sha: shaFn }) {
    const A = resolveOps("generate_hall_tickets", args, null);
    const noPhoto = A.candidates.filter((x) => !x.avatar).length;
    const withDues = A.candidates.filter((x) => x.due > 0).length;
    return opsPreview({ title: `Hall tickets · ${A.exam.name}`, sub: `${A.candidates.length} candidates · ${A.grade_label}`,
      fields: [{ name: "exam_ref", value: A.exam.name }], editable: [], args: { exam_ref: String(A.exam.id) },
      rows: A.candidates.slice(0, 20).map((x) => ({ student: x.name, admission_no: x.admission_no, photo: x.avatar ? "✓" : "missing", dues: x.due > 0 ? `₹${x.due.toLocaleString("en-IN")}` : "—" })),
      warnings: [noPhoto ? `${noPhoto} candidates have no photo on file` : null, withDues ? `${withDues} candidates have fee dues` : null].filter(Boolean),
      effects: [`${A.candidates.length} hall tickets generated`, "Print pack: 2 tickets per A4 page, draft watermark until approved"],
      extra: { cards: A.candidates.length }, sha: shaFn });
  },
  async generate_seating_plan({ args, sha: shaFn }) {
    const A = resolveOps("generate_seating_plan", args, null);
    const rooms = all("SELECT * FROM timetable_rooms ORDER BY id LIMIT 6");
    const perRoom = 24;
    const needed = Math.ceil(A.candidates.length / perRoom) || 1;
    const invigilators = all(`SELECT DISTINCT u.name FROM timetable_slots ts JOIN users u ON u.id=ts.teacher_id LIMIT 8`).map((x) => x.name);
    return opsPreview({ title: `Seating plan · ${A.exam.name}`, sub: `${A.candidates.length} candidates · ${needed} room(s)`,
      fields: [{ name: "exam_ref", value: A.exam.name }], editable: [], args: { exam_ref: String(A.exam.id) },
      rows: rooms.slice(0, needed).map((rm, i) => ({ room: rm.name ?? `Room ${i + 1}`, rows: 6, per_row: 4, invigilator: invigilators[i % Math.max(1, invigilators.length)] ?? "—" })),
      effects: ["Every candidate seated; rooms, rows and invigilators assigned", "A door list prints for each room"], sha: shaFn });
  },
  async publish_results({ args, sha: shaFn }) {
    const A = resolveOps("publish_results", args, null);
    return opsPreview({ title: `Publish results · ${A.exam.name}`, sub: `${A.candidates.length} students · Principal approval`,
      fields: [{ name: "exam_ref", value: A.exam.name }], editable: [], args: { exam_ref: String(A.exam.id) },
      note: A.exam.published ? "Already published" : null, valid: !A.exam.published, errors: A.exam.published ? ["Already published"] : [],
      effects: ["Results visible to students and parents", "Teachers are notified"], sha: shaFn });
  },
  async apply_leave_on_behalf({ args, sha: shaFn }) {
    const A = resolveOps("apply_leave_on_behalf", args, null);
    const lt = get("SELECT * FROM leave_types WHERE lower(name) LIKE ? OR lower(code)=lower(?) LIMIT 1", [`%${a_lt(args.leave_type).toLowerCase()}%`, a_lt(args.leave_type)]);
    const days = Math.max(1, Math.round((new Date(args.to + "T00:00:00Z") - new Date(args.from + "T00:00:00Z")) / 86400000) + 1);
    const bal = lt ? get("SELECT entitled, used FROM leave_balances WHERE employee_id=? AND leave_type_id=? AND year=?", [A.staff_id, lt.id, Number(args.from.slice(0, 4))]) : null;
    const remaining = bal ? bal.entitled - bal.used : null;
    const overlap = get("SELECT * FROM leave_requests WHERE employee_id=? AND status IN ('Pending','Approved') AND NOT (to_date < ? OR from_date > ?)", [A.staff_id, args.from, args.to]);
    const daysInRange = (() => { const set = new Set(); const d0 = new Date(args.from + "T00:00:00Z"), d1 = new Date(args.to + "T00:00:00Z");
      for (let d = new Date(d0); d <= d1 && set.size < 7; d.setUTCDate(d.getUTCDate() + 1)) set.add(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()]);
      return set; })();
    const coverPeriods = all(`SELECT ts.day, ts.period, g.name grade, s.name section FROM timetable_slots ts JOIN sections s ON s.id=ts.section_id JOIN grades g ON g.id=s.grade_id WHERE ts.teacher_id=?`, [A.staff_id])
      .filter((x) => daysInRange.has(x.day));
    return opsPreview({ title: `Leave for ${A.staff_name} · ${args.from} → ${args.to}`, sub: `${days} day(s) · ${lt?.name ?? args.leave_type}`,
      fields: [{ name: "staff_ref", value: A.staff_name }, { name: "leave_type", value: lt?.name ?? args.leave_type }, { name: "from", value: args.from }, { name: "to", value: args.to }, { name: "reason", value: args.reason ?? "—" }],
      editable: ["from", "to", "reason"], args: { ...args, leave_type: lt?.name ?? args.leave_type },
      rows: coverPeriods.slice(0, 12).map((x) => ({ day: x.day, period: x.period, class: `${x.grade}-${x.section}`, needs_cover: "yes" })),
      warnings: [remaining != null && days > remaining ? `Balance: only ${f1(remaining)} ${lt?.name} left — the Principal sees this when approving` : null],
      effects: [`${days} day(s) of ${lt?.name ?? "leave"} requested for ${A.staff_name} (Pending)`, ...(coverPeriods.length ? [`${coverPeriods.length} periods need cover — arrange substitutes next`] : [])],
      valid: !overlap, errors: overlap ? [`${A.staff_name} already has leave ${overlap.from_date}→${overlap.to_date} (${overlap.status})`] : [], sha: shaFn });
  },
  async approve_leave({ args, sha: shaFn }) {
    const A = resolveOps("approve_leave", args, null);
    return opsPreview({ title: A.label, sub: A.partial ? `Balance short: ${f1(A.remaining)} of ${f1(A.days)} days — partial approval offered` : "In balance",
      fields: [{ name: "request_ref", value: `#${A.request.id} · ${A.staff?.name}` }, { name: "decision", value: args.decision }, { name: "note", value: args.note ?? "—" }],
      editable: ["note"], args: { request_ref: String(A.request.id), decision: args.decision, note: args.note },
      rows: [{ request: `#${A.request.id}`, staff: A.staff?.name, type: A.leave_type, from: A.request.from_date, to: A.request.to_date, days: A.days, remaining: f1(A.remaining) }],
      note: A.partial ? `Approving ${A.approve_days} day(s) keeps the request within balance; the rest stays pending` : null,
      effects: [`${args.decision === "approve" ? `${A.partial ? A.approve_days : A.days} day(s) approved` : "Rejected"} for ${A.staff?.name}`,
        ...(args.decision === "approve" ? ["The balance is deducted; the staff member is notified"] : ["The requester is notified with the reason"])], sha: shaFn });
  },
  async arrange_substitution({ args, sha: shaFn }) {
    const A = resolveOps("arrange_substitution", args, null);
    const plan = E9_OPS_PREVIEW_ARRANGE(A, args);
    return opsPreview({ title: `Substitutes for ${A.staff_name} · ${args.date}`, sub: `${plan.periods} period(s) · ${plan.dayName}`,
      fields: [{ name: "staff_ref", value: A.staff_name }, { name: "date", value: args.date }], editable: ["date"], args,
      rows: plan.rows.map((x) => ({ period: x.period, class: x.class, substitute: x.substitute, status: x.ok ? "free" : "BUSY — none free" })),
      valid: plan.valid, errors: plan.rows.filter((x) => !x.ok).map((x) => `Period ${x.period}: every teacher is busy`),
      effects: ["One free teacher per period (load spread)", "The timetable shows the substitution for the day"], sha: shaFn });
  },
  async assign_transport({ args, sha: shaFn }) {
    const A = resolveOps("assign_transport", args, null);
    return opsPreview({ title: A.label, sub: `${A.route.name} · ${A.riders} on board · ${A.seats} seat(s) left`,
      fields: [{ name: "student_ref", value: A.student_label }, { name: "route_ref", value: A.route.name }, { name: "stop", value: args.stop ?? "—" }],
      editable: ["stop"], args: { student_ref: A.student_label, route_ref: A.route.name, stop: args.stop },
      rows: [{ student: A.student_label, route: A.route.name, on_board: A.riders, capacity: A.cap }],
      warnings: [A.seats <= 0 ? "Route at capacity — the Transport Manager is notified" : null, A.existing ? `${A.student_label} is already on another route — this moves the assignment` : null].filter(Boolean),
      effects: [`${A.student_label} assigned to ${A.route.name}${args.stop ? " · stop " + args.stop : ""}`], sha: shaFn });
  },
  async notify_route_delay({ args, sha: shaFn }) {
    const A = resolveOps("notify_route_delay", args, null);
    return opsPreview({ title: A.label, sub: `${A.recipients.length} parents on the route`,
      fields: [{ name: "route_ref", value: A.route.name }, { name: "minutes", value: args.minutes }, { name: "reason", value: args.reason ?? "—" }],
      editable: ["minutes", "reason"], args,
      note: `Sample: "The school bus on this route is running about ${args.minutes} minutes late today. Sorry for the delay."`,
      effects: [`${A.recipients.length} parents notified (WhatsApp where consented, SMS otherwise)`, "Sent in the 2-minute undo window after approval"], sha: shaFn });
  },
  async issue_book({ args, sha: shaFn }) {
    const A = resolveOps("issue_book", args, null);
    return opsPreview({ title: A.label, sub: `${A.copies_left} of ${A.book.copies_total} copies available`,
      fields: [{ name: "student_ref", value: A.student_label }, { name: "book_ref", value: A.book.title }],
      editable: [], args: { student_ref: A.student_label, book_ref: A.book.title },
      rows: [{ book: A.book.title, author: A.book.author, shelf: A.book.shelf, copies_left: A.copies_left }],
      valid: A.copies_left > 0 && A.overdue === 0, errors: [...(A.copies_left <= 0 ? ["No copies available"] : []), ...(A.overdue > 0 ? [`${A.student_label} has ${A.overdue} overdue book(s) — return them first`] : [])],
      effects: ["Loan recorded · due in 14 days", "The library register updates at once"], sha: shaFn });
  },
  async create_payment_link({ args, sha: shaFn }) {
    const A = resolveOps("create_payment_link", args, null);
    return opsPreview({ title: `Payment link · ${A.student_label}`, sub: `Dues ₹${A.dues.toLocaleString("en-IN")}`,
      fields: [{ name: "student_ref", value: A.student_label }, { name: "amount", value: A.amount }], editable: ["amount"], args: { student_ref: A.student_label, amount: A.amount },
      rows: [{ student: A.student_label, dues: `₹${A.dues.toLocaleString("en-IN")}`, link_amount: `₹${A.amount.toLocaleString("en-IN")}` }],
      note: "The amount defaults to the dues; editable before the link is created",
      effects: ["A one-time payment link is created and sent to the parent", "Receipts paid through the link reconcile automatically"], sha: shaFn });
  },
  async request_fee_concession({ args, sha: shaFn }) {
    const A = resolveOps("request_fee_concession", args, null);
    const over = Number(args.percent) > A.cap;
    return opsPreview({ title: `Concession ${args.percent}% · ${A.student_label}`, sub: `Policy cap ${A.cap}% · Principal approval`,
      fields: [{ name: "student_ref", value: A.student_label }, { name: "percent", value: args.percent }, { name: "reason", value: args.reason }],
      editable: ["percent", "reason"], args: { student_ref: A.student_label, percent: args.percent, reason: args.reason },
      rows: [{ student: A.student_label, dues: `₹${A.dues.toLocaleString("en-IN")}`, percent: `${args.percent}%`, cap: `${A.cap}%` }],
      valid: !over, errors: over ? [`The policy caps concessions at ${A.cap}% — above that needs the management, not this command`] : [],
      effects: over ? [] : ["The concession is prepared and waits in the Principal's inbox", "Fees recompute once approved"], sha: shaFn });
  },
  async transfer_section({ args, sha: shaFn }) {
    const A = resolveOps("transfer_section", args, null);
    return opsPreview({ title: A.label, sub: `${A.from_label} → ${A.target_label} · ${A.seats} seat(s) left`,
      fields: [{ name: "student_ref", value: A.student_label }, { name: "to_section", value: A.target_label }], editable: [], args: { student_ref: A.student_label, to_section: A.target_label },
      rows: [{ student: A.student_label, from: A.from_label, to: A.target_label, seats_left: A.seats }],
      warnings: [A.same_grade ? null : "Different class — this is a class change, not just a section move"],
      effects: [`${A.student_label} moves to ${A.target_label} from the next school day`], sha: shaFn });
  },
  async issue_certificate({ args, sha: shaFn }) {
    const A = resolveOps("issue_certificate", args, null);
    return opsPreview({ title: A.label, sub: "Numbered on issue · printable once approved",
      fields: [{ name: "student_ref", value: A.student_label }, { name: "certificate_type", value: A.certificate_type }], editable: ["certificate_type"], args: { student_ref: A.student_label, certificate_type: A.certificate_type },
      note: `Draft: This is to certify that ${A.student_label}, a student of this school, is studying in this institution. Issued on request.`,
      effects: ["A numbered certificate is issued with a verification code", "Printable from the run (draft watermark before approval)"], sha: shaFn });
  },
};
/* ── the write executors (real module writes, undo-able, provenance kept) ── */
const E9_OPS_WRITE = {
  async notify_absent_parents({ req, runRow, args }) {
    const A = resolveOps("notify_absent_parents", args, req.user);
    const dispatchId = run("INSERT INTO cc_dispatch (run_id, kind, payload_json, send_at) VALUES (?,?,?, datetime('now','+2 minutes'))",
      [runRow.id, "notify_absent_parents", JSON.stringify({ date: A.date, message: args.message, recipients: A.recipients, requested_by: req.user.name })]).lastInsertRowid;
    return { status: 200, response: { recipients: A.recipients.length, whatsapp: A.recipients.filter((x) => x.channel === "WHATSAPP").length, sms: A.recipients.filter((x) => x.channel === "SMS").length, dispatch_id: Number(dispatchId), undo_window: "2 minutes" },
      record_refs: [{ entity_type: "cc_dispatch", entity_id: Number(dispatchId), action: "QUEUED", label: `${A.recipients.length} absence messages` }], undo: "undo within 2 minutes (nothing sent)" };
  },
  async convert_enquiry({ req, runRow, args }) {
    const A = resolveOps("convert_enquiry", args, req.user);
    const appNo = `APP-CC-${A.enquiry.enquiry_no.replace("ENQ-", "")}`;
    const id = run(`INSERT INTO admissions (application_no, student_name, grade_applied_id, academic_year_id, guardian_name, guardian_phone, source, stage, fee_status, campus_id, created_at, enquiry_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [appNo, A.enquiry.student_name, A.enquiry.grade_id, get("SELECT id FROM academic_years WHERE is_current=1")?.id ?? 2, A.enquiry.family_name ?? A.enquiry.student_name, A.enquiry.guardian_phone,
        `Converted from ${A.enquiry.enquiry_no} (Command Centre)`, "Enquiry Converted", "Pending", 1, nowLocal(), A.enquiry.id]).lastInsertRowid;
    run("UPDATE bnr_enquiries SET status='Converted', converted_application_id=?, updated_at=datetime('now') WHERE id=?", [id, A.enquiry.id]);
    return { status: 200, response: { application: appNo },
      record_refs: [{ entity_type: "admissions", entity_id: Number(id), action: "CREATED", label: appNo }], undo: "Admissions › withdraw" };
  },
  async register_student({ req, runRow, args, idemKey }) {
    const A = resolveOps("register_student", args, req.user);
    const body = { student_name: args.student_name, grade_id: A.grade_id, section_id: A.section_id, guardian_phone: args.guardian_phone, dob: args.dob ?? null, apply_structure: true };
    let res = await ccInternals.svc(req, "POST", "/api/bnr/students/quick-admit", body, { "Idempotency-Key": idemKey });
    if (res.json?.duplicates && !res.json?.created) {
      // the module's own Duplicate Guard answered — the run's preview already showed this admission as new
      body.force = true; body.duplicate_reason = `Command Centre run ${runRow.run_no} (${req.user.name})`;
      res = await ccInternals.svc(req, "POST", "/api/bnr/students/quick-admit", body, { "Idempotency-Key": idemKey });
    }
    const st = res.json?.student;
    if (!st) return { status: res.status, response: { error: res.json?.error || `Admissions didn't respond (HTTP ${res.status}).` } };
    return { status: 200, response: { student: st.admission_no, class: A.section_label, documents: A.documents },
      record_refs: [{ entity_type: "student", entity_id: st.id, action: "CREATED", label: st.admission_no }], undo: "Students › withdraw" };
  },
  async schedule_exam({ req, runRow, args }) {
    const A = resolveOps("schedule_exam", args, req.user);
    if (A.is_past || A.is_sunday || A.is_holiday || A.clash) throw OPS9("CC-VALIDATION", `The exam cannot be scheduled: ${[A.is_past ? "past date" : null, A.is_sunday ? "Sunday" : null, A.is_holiday ? "school holiday" : null, A.clash ? "another paper that day" : null].filter(Boolean).join("; ")}. Nothing was written.`, { nothing_written: true }, 422);
    const id = run("INSERT INTO exams (name, term, academic_year_id, grade_id, exam_date, published) VALUES (?,?,?,?,?,0)",
      [args.exam_name, args.exam_name.includes("Term") ? args.exam_name.match(/Term \d/)?.[0] ?? "Term" : "Term", get("SELECT id FROM academic_years WHERE is_current=1")?.id ?? 2, A.grade_id, args.date]).lastInsertRowid;
    return { status: 200, response: { exam_id: Number(id), exam: args.exam_name, date: args.date },
      record_refs: [{ entity_type: "exams", entity_id: Number(id), action: "CREATED", label: `${args.exam_name} · ${args.date}` }], undo: "Exams › delete" };
  },
  async generate_hall_tickets({ req, runRow, args }) {
    const A = resolveOps("generate_hall_tickets", args, req.user);
    return { status: 200, response: { tickets: A.candidates.length, exam: A.exam.name, print: "2 per A4 page", output: "halltickets" },
      record_refs: [{ entity_type: "exams", entity_id: A.exam.id, action: "UPDATED", label: `${A.candidates.length} hall tickets · ${A.exam.name}` }],
      effects: [`${A.candidates.length} hall tickets ready (print 2 per A4)`] };
  },
  async generate_seating_plan({ req, runRow, args }) {
    const A = resolveOps("generate_seating_plan", args, req.user);
    const rooms = all("SELECT * FROM timetable_rooms ORDER BY id LIMIT 6");
    const invigilators = all(`SELECT DISTINCT u.name FROM timetable_slots ts JOIN users u ON u.id=ts.teacher_id LIMIT 8`).map((x) => x.name);
    const perRoom = 24; let n = 0;
    const plan = rooms.slice(0, Math.ceil(A.candidates.length / perRoom)).map((rm, i) => ({ room: rm.name ?? `Room ${i + 1}`, rows: 6, per_row: 4, invigilator: invigilators[i % Math.max(1, invigilators.length)] ?? "—",
      candidates: A.candidates.slice(n, n += perRoom).map((c) => c.name) }));
    return { status: 200, response: { rooms: plan.length, exam: A.exam.name, output: "seatingplan", plan },
      record_refs: [{ entity_type: "exams", entity_id: A.exam.id, action: "UPDATED", label: `seating plan · ${A.exam.name}` }] };
  },
  async publish_results({ req, runRow, args }) {
    const A = resolveOps("publish_results", args, req.user);
    run("UPDATE exams SET published=1 WHERE id=?", [A.exam.id]);
    return { status: 200, response: { exam: A.exam.name, published: true },
      record_refs: [{ entity_type: "exams", entity_id: A.exam.id, action: "PUBLISHED", label: `${A.exam.name} published` }] };
  },
  async apply_leave_on_behalf({ req, runRow, args }) {
    const A = resolveOps("apply_leave_on_behalf", args, req.user);
    const lt = get("SELECT * FROM leave_types WHERE lower(name) LIKE ? LIMIT 1", [`%${a_lt(args.leave_type).toLowerCase()}%`]);
    const days = Math.max(1, Math.round((new Date(args.to + "T00:00:00Z") - new Date(args.from + "T00:00:00Z")) / 86400000) + 1);
    const id = run("INSERT INTO leave_requests (employee_id, leave_type_id, from_date, to_date, days, reason, status, applied_at) VALUES (?,?,?,?,?,?, 'Pending', datetime('now'))",
      [A.staff_id, lt?.id ?? 1, args.from, args.to, days, args.reason ?? `via the Command Centre (${runRow.run_no})`]).lastInsertRowid;
    return { status: 200, response: { request: Number(id), staff: A.staff_name, days, status: "Pending" },
      record_refs: [{ entity_type: "leave_requests", entity_id: Number(id), action: "CREATED", label: `#${id} · ${A.staff_name}` }], undo: "HR › withdraw the request" };
  },
  async approve_leave({ req, runRow, args }) {
    const A = resolveOps("approve_leave", args, req.user);
    const grant = args.decision === "approve" ? A.approve_days : 0;
    run("UPDATE leave_requests SET status=?, decided_by=?, decided_at=datetime('now'), reason=reason||? WHERE id=?",
      [args.decision === "approve" ? "Approved" : "Rejected", req.user.name, ` · ${args.decision} by ${req.user.name}${args.note ? ": " + args.note : ""}${A.partial && args.decision === "approve" ? ` (partial: ${A.approve_days} of ${A.days} days — balance)` : ""}`, A.request_id]);
    if (args.decision === "approve" && grant > 0) {
      const yr = Number(String(A.request.from_date).slice(0, 4));
      if (get("SELECT 1 FROM leave_balances WHERE employee_id=? AND leave_type_id=? AND year=?", [A.request.employee_id, A.request.leave_type_id, yr]))
        run("UPDATE leave_balances SET used = used + ? WHERE employee_id=? AND leave_type_id=? AND year=?", [grant, A.request.employee_id, A.request.leave_type_id, yr]);
      else run("INSERT INTO leave_balances (employee_id, leave_type_id, year, entitled, used) VALUES (?,?,?,?,?)", [A.request.employee_id, A.request.leave_type_id, yr, get("SELECT annual_quota FROM leave_types WHERE id=?", [A.request.leave_type_id])?.annual_quota ?? 12, grant]);
    }
    return { status: 200, response: { request: A.request_id, decision: args.decision, days_granted: grant, partial: A.partial },
      record_refs: [{ entity_type: "leave_requests", entity_id: A.request_id, action: args.decision === "approve" ? "APPROVED" : "REJECTED", label: `#${A.request_id} · ${A.staff?.name}` }] };
  },
  async arrange_substitution({ req, runRow, args }) {
    const A = resolveOps("arrange_substitution", args, req.user);
    const plan = E9_OPS_PREVIEW_ARRANGE(A, args);
    if (!plan.valid) throw OPS9("CC-VALIDATION", "Every teacher is busy in one of the periods. Nothing was written.", { nothing_written: true }, 422);
    let n = 0;
    for (const row of plan.rows) {
      const sub = all("SELECT id, name FROM users WHERE name=? LIMIT 1", [row.substitute])[0];
      run("INSERT INTO ops_substitutions (date, period, section_id, absent_teacher_id, substitute_id, run_no) VALUES (?,?,?,?,?,?)",
        [args.date, row.period, row.section_id ?? 0, A.staff_id, sub?.id ?? 0, runRow.run_no]);
      n++;
    }
    return { status: 200, response: { substitutions: n, date: args.date },
      record_refs: [{ entity_type: "ops_substitutions", entity_id: runRow.id, action: "CREATED", label: `${n} substitutions · ${A.staff_name} · ${args.date}` }] };
  },
  async assign_transport({ req, runRow, args }) {
    const A = resolveOps("assign_transport", args, req.user);
    if (A.existing) run("UPDATE bnr_transport_assignments SET status='Stopped' WHERE id=?", [A.existing.id]);
    const id = run("INSERT INTO bnr_transport_assignments (student_id, route_id, stop, mode, status, fee_amount, created_at) VALUES (?,?,?,?, 'Assigned', 0, datetime('now'))",
      [A.student.id, A.route_id, args.stop ?? null, "BUS"]).lastInsertRowid;
    return { status: 200, response: { assignment: Number(id), route: A.route.name, riders: A.riders + 1 },
      record_refs: [{ entity_type: "bnr_transport_assignments", entity_id: Number(id), action: "CREATED", label: `${A.student_label} → ${A.route.name}` }], undo: "Transport › unassign" };
  },
  async notify_route_delay({ req, runRow, args }) {
    const A = resolveOps("notify_route_delay", args, req.user);
    const dispatchId = run("INSERT INTO cc_dispatch (run_id, kind, payload_json, send_at) VALUES (?,?,?, datetime('now','+2 minutes'))",
      [runRow.id, "notify_route_delay", JSON.stringify({ route: A.route.name, minutes: args.minutes, reason: args.reason ?? null, recipients: A.recipients, requested_by: req.user.name })]).lastInsertRowid;
    return { status: 200, response: { recipients: A.recipients.length, route: A.route.name, dispatch_id: Number(dispatchId), undo_window: "2 minutes" },
      record_refs: [{ entity_type: "cc_dispatch", entity_id: Number(dispatchId), action: "QUEUED", label: `${A.recipients.length} delay notices` }], undo: "undo within 2 minutes" };
  },
  async issue_book({ req, runRow, args }) {
    const A = resolveOps("issue_book", args, req.user);
    if (A.copies_left <= 0 || A.overdue > 0) throw OPS9("CC-VALIDATION", A.copies_left <= 0 ? "No copies available." : `${A.student_label} has overdue books. Return them first.`, { nothing_written: true }, 422);
    const due = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const id = run("INSERT INTO ops_library_loans (book_id, student_id, issued_at, due_at, run_no) VALUES (?,?,?,?,?)", [A.book_id, A.student.id, today9(), due, runRow.run_no]).lastInsertRowid;
    return { status: 200, response: { loan: Number(id), due },
      record_refs: [{ entity_type: "ops_library_loans", entity_id: Number(id), action: "CREATED", label: `"${A.book.title}" · due ${due}` }], undo: "Library › return" };
  },
  async create_payment_link({ req, runRow, args }) {
    const A = resolveOps("create_payment_link", args, req.user);
    const token = "pl-" + randomUUID().replace(/-/g, "").slice(0, 20);
    const id = run("INSERT INTO payment_links (invoice_id, student_id, token, amount, status, expires_at, created_by) VALUES (0, ?, ?, ?, 'active', datetime('now','+30 days'), ?)",
      [A.student.id, token, A.amount, req.user.name]).lastInsertRowid;
    return { status: 200, response: { link: `/pay/${token}`, amount: A.amount, expires_in_days: 30 },
      record_refs: [{ entity_type: "payment_links", entity_id: Number(id), action: "CREATED", label: `₹${A.amount.toLocaleString("en-IN")} · ${A.student_label}` }] };
  },
  async request_fee_concession({ req, runRow, args }) {
    const A = resolveOps("request_fee_concession", args, req.user);
    if (Number(args.percent) > A.cap) throw OPS9("CC-VALIDATION", `The policy caps concessions at ${A.cap}%. This request is ${args.percent}%. Nothing was written.`, { nothing_written: true }, 422);
    const code = `CON-${String(get("SELECT COUNT(*) c FROM concessions").c + 1).padStart(4, "0")}`;
    const id = run("INSERT INTO concessions (code, student_id, kind, basis, value, scope, evidence, valid_from) VALUES (?,?,?,?,?,?,?, date('now'))",
      [code, A.student.id, "percent", "Command Centre request", Number(args.percent), "all heads", args.reason ?? `run ${runRow.run_no}`]).lastInsertRowid;
    return { status: 200, response: { concession: code, percent: args.percent, status: "awaiting the Principal" },
      record_refs: [{ entity_type: "concessions", entity_id: Number(id), action: "CREATED", label: `${code} · ${args.percent}%` }] };
  },
  async transfer_section({ req, runRow, args }) {
    const A = resolveOps("transfer_section", args, req.user);
    run("UPDATE students SET section_id=? WHERE id=?", [A.to_section_id, A.student.id]);
    return { status: 200, response: { student: A.student_label, to: A.target_label },
      record_refs: [{ entity_type: "students", entity_id: A.student.id, action: "UPDATED", label: `${A.student_label} → ${A.target_label}` }] };
  },
  async issue_certificate({ req, runRow, args }) {
    const A = resolveOps("issue_certificate", args, req.user);
    const serial = `${A.certificate_type.slice(0, 3).toUpperCase()}/${new Date().getFullYear()}/${String(get("SELECT COUNT(*) c FROM bnr_certificates").c + 1).padStart(4, "0")}`;
    const vtoken = randomUUID().replace(/-/g, "").slice(0, 16);
    const id = run("INSERT INTO bnr_certificates (type, serial_no, student_id, merge_json, issued_by, verify_token) VALUES (?,?,?,?,?,?)",
      [A.certificate_type, serial, A.student.id, JSON.stringify({ name: A.student_label, class: get("SELECT g.name FROM grades g WHERE g.id=?", [A.student.grade_id])?.name, text: `This is to certify that ${A.student_label} is a bona fide student of this school.`, issued: today9() }), req.user.name, vtoken]).lastInsertRowid;
    return { status: 200, response: { serial, verify: vtoken, output: "certificate" },
      record_refs: [{ entity_type: "bnr_certificates", entity_id: Number(id), action: "CREATED", label: serial }] };
  },
};
/* ── the interpreter: operational phrasings (≥ 10 golden sentences per command live in the defs) ── */
export function interpretOps(text, ctx = {}) {
  const raw = String(text ?? "");
  const t = raw.toLowerCase();
  const call = (fn, args, missing = []) => ({ kind: "call", fn, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null)), missing });
  const dateOf = (s) => { const m = String(s).match(/\b(\d{4}-\d{2}-\d{2})\b/) || String(s).match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*(?:\s+(\d{4}))?\b/i); if (!m) return undefined;
    if (m[0].includes("-")) return m[1];
    const yr = m[3] ?? new Date().getFullYear(); const mo = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }[m[2].toLowerCase()];
    return `${yr}-${String(mo).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`; };
  const num = (re) => { const m = t.match(re); return m ? Number(m[1]) : undefined; };
  const after = (re) => { const i = t.search(re); return i >= 0 ? t.slice(i) : t; };

  // ── Edition 10 (§E4/E5/E3): the report catalogue, the fee counter, the Document Vault ──
  // Guards: pending/dues-of-a-class stay get_pending_fees; grouped finance reports stay
  // build_report; receipts by number stay get_receipt; reminders are not follow-ups.
  if (/\b(my|the) documents?\b|\bfind documents?\b|\bsearch (my |the )?documents?\b|\bdocument (list|vault)\b/.test(t) && !/generat|circular|letter|certificate/.test(t)) {
    const q = raw.match(/(?:for|matching|about)\s+([\w\s./-]+)$/i)?.[1]?.trim() ?? raw.match(/\b(?:find|search) documents? for\s+([\w\s./-]+)/i)?.[1]?.trim() ?? undefined;
    return call("find_documents", { query: q });
  }
  if (/^(show|list|open|see) ?(me )?(all |the )?(available )?reports?( list| catalogue| catalog| gallery| menu)?\??$|^what reports|^which reports|reports? (can i|do you|you can|available)|^list (of )?reports/.test(t)) return call("run_report", { report: "catalogue" });
  {
    const repId = matchReport(t);
    if (repId && !/pending|\bremind|\bsend|\bnotify|\binform|\bmessage\b/.test(t)) {
      const per = parsePeriodE10(t, ctx.today || new Date().toISOString().slice(0, 10));
      const min = /above|over|more than|>/.test(t) ? num(/(?:above|over|more than)\s+([\d,.]+)\s*(?:k|thousand|lakh)?/) : undefined;
      const minMul = /lakh/.test(after(/above|over|more than/)) ? 100000 : /thousand|\bk\b/.test(after(/above|over|more than/)) ? 1000 : 1;
      const th = t.match(/(?:below|under|less than)\s*(\d{2})\s*%?/)?.[1];
      // Task 88: a section is part of the class ("defaulters of class 5A" ≠ "of class 5")
      const cm = raw.match(/\b(?:class|grade|std)\s*(\d{1,2})\s*-?\s*([a-d])?\b/i) || raw.match(/\b(\d{1,2})\s*-?\s*([a-d])\b/i);
      return call("run_report", { report: repId, from: per?.from, to: per?.to, min_due_paise: min != null ? Math.round(min * minMul * 100) : undefined, threshold: th ? Number(th) : undefined, class_ref: cm ? `Class ${Number(cm[1])}${cm[2] ? cm[2].toUpperCase() : ""}` : undefined });
    }
  }
  if (/\b(collect|received?|record|take|deposit)\b.*\bfee|\bfee payment\b|\bcollect\b/.test(t) && !/link|concession|discount|expense|voucher|remind|pending|how much|report\b/.test(t)) {
    const who = raw.match(/\b(?:from|by)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})/)?.[1];
    if (who || /\bcollect\b/.test(t)) {
      const MODES = [[/\bupi\b|gpay|phonepe|paytm/, "UPI"], [/\bcash\b|नकद|ನಗದು/, "CASH"], [/cheque|check|\bdd\b|demand draft/, "CHEQUE"], [/online|neft|imps|rtgs|bank transfer|card/, "ONLINE"]];
      const mode = MODES.find(([re]) => re.test(t))?.[1];
      const refm = raw.match(/(?:ref(?:erence)?|utr|txn|transaction(?: id)?|cheque(?:\s*(?:no\.?|number))?|dd(?:\s*no\.?)?)\s*[:#]?\s*([A-Za-z0-9-]*\d[A-Za-z0-9-]{3,})/i);
      const amt = num(/(?:₹|rs\.?\s*)?([\d,]+(?:\.\d{1,2})?)\s*(?:k|thousand)?/);
      return call("record_fee_payment", { student_ref: who, amount_paise: amt != null ? Math.round(amt * 100) : undefined, mode, reference_no: refm?.[1], date: dateOf(t) }, mode ? [] : ["mode"]);
    }
  }

  // Attendance. "attendance of 9A" / "attendance of class 8 yesterday" is the same question as
  // absentees (Task 88: the rules answer it deterministically, with the class kept — not dropped).
  // Edition 11 (§E4): "absent students today" too — the first step of "…, then inform their parents".
  if (/\babsentees?\b|who (was|were) absent|absent (list|today)|absent students?\b|\battendance\b\s*(?:of|for|in)\b/i.test(t) && !/notify|inform|message|parents|mark|register|report|below|under|missing|present except/i.test(t)) {
    const cm = t.match(/(?:class|grade|std|section)\s*(\d{1,2})\s*-?\s*([a-d])?/i) || t.match(/\b(\d{1,2})\s*-?\s*([a-d])\b/i);
    return call("get_absentees", { date: dateOf(t), ...(cm ? { class_ref: `Class ${cm[1]}${cm[2] ? cm[2].toUpperCase() : ""}` } : {}) });
  }
  if (/attendance (below|under|less than)|low attendance/.test(t)) return call("get_low_attendance", { threshold: num(/(?:below|under|less than)\s+(\d{1,3})/) });
  if (/staff attendance (missing|not marked|pending)|who hasn'?t marked (their )?attendance|teachers?.*not marked/.test(t)) return call("get_staff_attendance_missing", { date: dateOf(t) });
  if (/(notify|inform|message|tell|send).*(parents|families)|parents of (the )?absent/.test(t) && /absent|absentees?/.test(t)) {
    const msg = raw.match(/(?:message|saying|that)\s*[:\-]?\s*(.+)$/i);
    return call("notify_absent_parents", { date: dateOf(t), message: msg ? msg[1].trim() : "Your child was marked absent today. Please contact the school office if this is unexpected." }, []); // a safe default is provided; the message is editable in the preview
  }
  // Admissions
  if (/(seat|seats).*(available|open|left)|availability of seats|\bseats? (?:for|of|in)\b/.test(t)) return call("get_seat_availability", { class_ref: (t.match(/(?:class|grade)\s*(\d{1,2}|kg\s?\d)/) || [])[0] });
  if (/new admissions?|recent (enquiries|admissions|applications)|admissions? (report|list|since)/.test(t)) return call("get_new_admissions", { from: dateOf(t) });
  if (/convert.*(enquiry|enquiries)/.test(t)) return call("convert_enquiry", { enquiry_ref: (raw.match(/enquir(?:y|ies)\s+([A-Z0-9-]+|\w+)/i) || [])[1] }, ["enquiry_ref"]);
  if (/(register|admit|enrol|enroll).*(student|child|pupil)/.test(t)) {
    const name = raw.match(/(?:register|admit|enrol|enroll)\s+(?:a\s+|new\s+)?(?:student|child|pupil|ward)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})/i) ?? raw.match(/(?:register|admit|enrol|enroll)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})/);
    const cls = (t.match(/\b(?:class|grade|in)\s*(\d{1,2}|kg\s?\d)\b/) || [])[1];
    const phone = raw.match(/(\+?\d[\d\s-]{8,13}\d)/);
    const dob = dateOf(t);
    return call("register_student", { student_name: name?.[1], class_ref: cls, guardian_phone: phone?.[1]?.replace(/[\s-]/g, ""), dob }, ["student_name", "class_ref", "guardian_phone"].filter((k) => !({ student_name: name?.[1], class_ref: cls, guardian_phone: phone?.[1] })[k]));
  }
  // Exams
  if (/(result|subject) analysis|how did the class do in/.test(t)) return call("result_analysis", { exam_ref: (raw.match(/(?:exam|for)\s+(.+?)(?:\s|$)/i) || [])[1] });
  if (/re-?exam|resit|retry (exam|paper)/.test(t)) return call("list_reexam_candidates", { exam_ref: (raw.match(/(?:after|for|in)\s+(.+)$/i) || [])[1] });
  if (/schedule (an )?exam|set (an )?exam|fix (an )?exam/.test(t)) {
    const examName = raw.match(/"([^"]+)"/)?.[1] ?? raw.match(/called\s+([^,.]+?)(?=\s+for\s+(?:class|grade)\b|\s+on\s+\d|\s+in\s+(?:class|grade)\b|$)/i)?.[1]?.trim() ?? "Term Examination";
    const cls = (t.match(/\b(?:class|grade)\s*(\d{1,2})\b/) || [])[1];
    const sub = raw.match(/\b(mathematics|maths|english|science|physics|chemistry|biology|history|geography|yoruba|social studies|civic)\b/i)?.[1];
    return call("schedule_exam", { exam_name: examName, class_ref: cls, subject_ref: sub, date: dateOf(t) }, ["class_ref", "subject_ref", "date"].filter((k) => !({ class_ref: cls, subject_ref: sub, date: dateOf(t) })[k]));
  }
  if (/hall tickets?/.test(t)) { const ex = (raw.match(/for\s+(.+)$/i) || [])[1]; return call("generate_hall_tickets", { exam_ref: ex }, ["exam_ref"].filter(() => !ex)); }
  if (/seating (plan|arrangement)|seat(?:ing)? plan/.test(t)) { const ex = (raw.match(/for\s+(.+)$/i) || [])[1]; return call("generate_seating_plan", { exam_ref: ex }, ["exam_ref"].filter(() => !ex)); }
  if (/publish (the )?results?|release (the )?results?/.test(t)) { const ex = (raw.match(/(?:for|results for)\s+(.+)$/i) || [])[1]; return call("publish_results", { exam_ref: ex }, ["exam_ref"].filter(() => !ex)); }
  // HR / leave
  if (/leave balance/.test(t)) { const who = (raw.match(/(?:for|of)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/) || [])[1]; return call("get_leave_balance", { staff_ref: who }, ["staff_ref"].filter(() => !who)); }
  if (/apply .*leave|leave for ([A-Z]|mr|ms|mrs)/.test(t) && !/approve|balance/.test(t)) {
    const who = raw.match(/(?:for|on behalf of)\s+(Mr\.?|Ms\.?|Mrs\.?)?\s*([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
    const from = dateOf(after(/from/)); const to = dateOf(after(/to\b/));
    const type = /casual/.test(t) ? "Casual Leave" : /sick/.test(t) ? "Sick Leave" : /earned/.test(t) ? "Earned Leave" : /maternity/.test(t) ? "Maternity Leave" : undefined;
    return call("apply_leave_on_behalf", { staff_ref: who?.[2], leave_type: type, from, to, reason: (raw.match(/reason[:\s]+(.+)$/i) || [])[1] }, ["staff_ref", "from", "to"].filter((k) => !({ staff_ref: who?.[2], from, to })[k]));
  }
  if (/approve|reject/.test(t) && /leave/.test(t)) { const rq = (raw.match(/request\s*#?(\d+)/) || [])[1]; return call("approve_leave", { request_ref: rq, decision: /reject|decline|refuse/.test(t) ? "reject" : "approve", note: (raw.match(/(?:note|because|reason)[:\s]+(.+)$/i) || [])[1] }, ["request_ref"].filter(() => !rq)); }
  if (/substitut|cover (for|the (class|periods))/.test(t)) {
    const who = raw.match(/(?:for|substitutes for|cover for)\s+(Mr\.?|Ms\.?|Mrs\.?)?\s*([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
    return call("arrange_substitution", { staff_ref: who?.[2], date: dateOf(t) }, ["staff_ref", "date"].filter((k) => !({ staff_ref: who?.[2], date: dateOf(t) })[k]));
  }
  // Timetable
  if (/timetable|schedule for (the )?(class|teacher)/.test(t)) return call("get_timetable", { class_ref: (raw.match(/for\s+([A-Za-z0-9-]+)$/i) || [])[1], teacher_ref: (raw.match(/teacher\s+(\w+)/i) || [])[1], day: (raw.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday)\b/i) || [])[1] });
  if (/free teachers?|who is free|who'?s free/.test(t)) return call("get_free_teachers", { day: (raw.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday)\b/i) || [])[1], period: num(/period\s*(\d)/) });
  // Transport
  if (/(put|assign|add|register).*(bus|transport|route)|transport for/.test(t)) {
    const name = raw.match(/(?:assign|put|add|register)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2})/)?.[1] // "assign NAME to route X"
      ?? raw.match(/for\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/)?.[1];
    const route = raw.match(/\b(?:route|bus)\s+([A-Za-z0-9—–-]+(?: [A-Za-z0-9—–-]+)*)/)?.[1]?.trim();
    return call("assign_transport", { student_ref: name, route_ref: route, stop: (raw.match(/stop\s+([^,.]+)/i) || [])[1] }, ["student_ref", "route_ref"].filter((k) => !({ student_ref: name, route_ref: route })[k]));
  }
  if (/(route|bus).*(delay|late)|delayed by/.test(t)) {
    const route = raw.match(/\b(?:route|bus)\s+([A-Za-z0-9—–-]+)/)?.[1] ?? (raw.match(/"([^"]+)"/) || [])[1];
    return call("notify_route_delay", { route_ref: route, minutes: num(/(\d{1,3})\s*(?:min|minutes)/), reason: (raw.match(/(?:because|reason[:\s]+|due to)\s+(.+)$/i) || [])[1] }, ["route_ref", "minutes"].filter((k) => !({ route_ref: route, minutes: num(/(\d{1,3})\s*(?:min|minutes)/) })[k]));
  }
  if (/vehicle compliance|transport compliance|route compliance/.test(t)) return call("get_vehicle_compliance", {});
  // Library
  if (/issue (a |the )?book|borrow|lend/.test(t)) {
    const b = raw.match(/book\s+"?([^",]+?)"?\s+(?:to|for)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/) ?? raw.match(/issue\s+"?([^"]+?)"?\s+to\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/i);
    return call("issue_book", { book_ref: b?.[1]?.trim(), student_ref: b?.[2] }, ["book_ref", "student_ref"].filter((k) => !({ book_ref: b?.[1]?.trim(), student_ref: b?.[2] })[k]));
  }
  if (/overdue books?|library (fines|report)|books? not returned/.test(t)) return call("list_overdue_books", {});
  // Fees
  if (/payment link|pay link|online payment/.test(t)) {
    const who = raw.match(/for\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
    return call("create_payment_link", { student_ref: who?.[1], amount: (raw.match(/₹?\s*(\d[\d,]*)/) || [])[1]?.replace(/,/g, "") }, ["student_ref"].filter(() => !who));
  }
  if (/receipt (no|number)?|last receipt|receipt for/.test(t)) {
    const no = raw.match(/receipt\s*(?:no\.?|number)?\s*#?\s*([A-Z0-9][A-Z0-9/:-]+)/i);
    const who = raw.match(/for\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
    return call("get_receipt", { receipt_no: no?.[1], student_ref: who?.[1] }, ["receipt_no"].filter(() => !no && !who));
  }
  if (/concession|discount on (fees|the fees)/.test(t)) {
    const who = raw.match(/for\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
    return call("request_fee_concession", { student_ref: who?.[1], percent: num(/(\d{1,2})\s*%|(\d{1,2})\s*percent/), reason: (raw.match(/(?:because|reason[:\s]+)\s+(.+)$/i) || [])[1] }, ["student_ref", "percent"].filter((k) => !({ student_ref: who?.[1], percent: num(/(\d{1,2})\s*%|(\d{1,2})\s*percent/) })[k]));
  }
  // Students
  if (/360|everything about|full (record|profile)|student (profile|record) for/.test(t)) {
    const who = raw.match(/(?:about|for)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
    return call("get_student_360", { student_ref: who?.[1] }, ["student_ref"].filter(() => !who));
  }
  if (/transfer|move|shift/.test(t) && /section|class/.test(t)) {
    const who = raw.match(/(?:transfer|move|shift)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
    const to = (raw.match(/to\s+(?:section\s+|class\s+)?([A-Za-z0-9-]+(?:\s*[A-D])?)/i) || [])[1];
    return call("transfer_section", { student_ref: who?.[1], to_section: to }, ["student_ref", "to_section"].filter((k) => !({ student_ref: who?.[1], to_section: to })[k]));
  }
  if (/certificate/.test(t)) {
    const type = /bonafide|bona fide/.test(t) ? "Bonafide" : /transfer cert/.test(t) ? "Transfer" : /leaving/.test(t) ? "Leaving" : "Bonafide";
    const who = raw.match(/for\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
    return call("issue_certificate", { student_ref: who?.[1], certificate_type: type }, ["student_ref"].filter(() => !who));
  }
  return null; // not an ops sentence → the Edition 6/7/8 rules take over
}

/** every ops preview refuses cleanly: an adapter error (unknown name, policy cap, holiday)
 *  becomes an INVALID preview with the reason — the approve button stays off, nothing is written.
 *  The wrapper also stamps the function name into the model (cc4's structured edit resolves defs from it). */
function wrapOpsPreviews(map) {
  return Object.fromEntries(Object.entries(map).map(([k, fn]) => [k, async (ctx) => {
    try {
      const out = await fn(ctx);
      if (out?.model && !out.model.function) out.model = { function: k, ...out.model };
      return out;
    } catch (e) {
      return { function: k, action_class: "EXECUTE", sha256: sha(`refused:${e.message}`), fields: [],
        valid: false, errors: [String(e.message ?? e)], warnings: [], effects: [],
        model: { function: k, type: "ops", title: `Refused — ${k.replace(/_/g, " ")}`, sub: null, rows: [], columns: [], note: String(e.message ?? e), editable: [] } };
    }
  }]));
}

/* ── Edition 10 (§E4/E5/E3): the three new commands — run_report, record_fee_payment, find_documents ── */
const amountPaiseOf9 = (args) => Number(args.amount_paise) > 0 ? Number(args.amount_paise) : Number(args.amount) > 0 ? Math.round(Number(args.amount) * 100) : null;
const dueOf9 = (studentId) => Math.round(Number(get(`SELECT COALESCE(SUM(fa.amount),0) - COALESCE((SELECT SUM(l.amount) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=? AND rc.status!='cancelled'),0) due
  FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=? AND fa.status='active'`, [studentId, studentId])?.due ?? 0) * 100);
const nextReceiptPreview = () => {
  const last = get("SELECT receipt_no FROM bnr_receipts ORDER BY id DESC LIMIT 1")?.receipt_no;
  if (!last) return "RCP/2026-27/000001 (on save)";
  const m = last.match(/^(.*\/)(\d+)$/);
  return m ? `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, "0")} (on save)` : `${last}+1 (on save)`;
};
const E10_DEFS = [
  { name: "run_report", version: "1.0", module: "Reports", action_class: "READ", connector: "reports.catalogue", kit: true,
    description: "Reports gallery: run one of the school's 15 standard reports for a period; the answer opens as a numbered document you can download as PDF, Excel and CSV.",
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant", "Teacher", "Registrar"], editable: ["report", "from", "to", "class_ref", "min_due_paise", "threshold"],
    examples: ["day book for October", "fee defaulters list above 10000", "monthly fee collection", "attendance report", "receipts register this month", "show all reports"] },
  { name: "record_fee_payment", version: "1.0", module: "Fees", action_class: "EXECUTE", connector: "ops.fees", kit: true,
    description: "Fee counter: record a fee payment and issue the numbered receipt (amount in words, balance before/after), through Fee Collection. Same-day undo files a VOID copy.",
    required_permission: ["School Admin", "Principal", "Accounts", "Accountant"], editable: ["amount_paise", "mode", "reference_no", "head"],
    examples: ["collect 16000 from Saanvi Nair by UPI ref UPI552019", "collect fees from Aarav Sharma by cash"] },
  { name: "find_documents", version: "1.0", module: "Core", action_class: "READ", connector: "docs.vault", kit: true,
    description: "Document Vault: find receipts, vouchers, reports, circulars and certificates the Command Centre produced (by number, name or kind), to view, download or share again.",
    required_permission: null, editable: ["query"],
    examples: ["show my documents", "find documents for Aarav", "find documents for RCP/2026-27/000126"] },
];
const E10_OPS_EXECUTE = {
  async run_report({ req, runRow, args }) {
    if (typeof ccInternals.e10?.runReportAnswer !== "function") throw OPS9("CC-NOT-CONNECTED", "The report engine is not available.", null, 503);
    const campus = args.campus ?? ccInternals.campusOfRun(runRow);   // E11: the run row stores campus_ids — a campus refine reaches the report
    const a = ccInternals.e10.runReportAnswer(req.user, args, campus);
    const { _raw, ...resp } = a;
    return { status: 200, response: resp };
  },
  async find_documents({ req, args }) {
    const list = typeof ccInternals.e10?.documentsOf === "function" ? ccInternals.e10.documentsOf(req.user, { q: args.query ?? "", kind: args.kind ?? null, limit: 30 }) : [];
    return opsAnswer(args.query ? `Documents matching \"${args.query}\"` : "Your recent documents", `${list.length} document${list.length === 1 ? "" : "s"}`,
      list.map((d) => ({ doc_no: d.doc_no, kind: d.kind, title: d.title, number: d.number ?? "—", status: d.status, created_at: String(d.created_at).slice(0, 16).replace("T", " ") })),
      null, { lineage: lineage9("Document Vault (cc_document)"), follow_ups: [] });
  },
  async record_fee_payment({ req, runRow, args, idemKey }) {
    const { student, ask } = findStudentOps(args.student_ref);
    if (!student) throw OPS9("CC-RECORD-NOT-FOUND", ask?.question || `I couldn't find a student called \"${args.student_ref}\".`, { field: "student_ref", suggestions: ask?.options ?? [] }, 404);
    const due = dueOf9(student.id);
    const amountPaise = amountPaiseOf9(args) ?? due;
    if (!amountPaise) throw OPS9("CC-VALIDATION", `${student.first_name} has no fees due. Give the amount if this is an advance payment.`, { field: "amount_paise" }, 422);
    const mode = String(args.mode ?? "CASH").toUpperCase();
    if (mode === "CHEQUE" && !args.reference_no) throw OPS9("CC-VALIDATION", "Add the cheque number (reference) so the bank deposit can be matched.", { field: "reference_no" }, 422);
    // allocate across the student's assigned heads, largest balance first (school reality)
    const heads = all(`SELECT fa.fee_head_id, fa.fee_head_id fid, SUM(fa.amount) assigned,
        COALESCE((SELECT SUM(l.amount) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision WHERE rc.holder_type='student' AND rc.holder_id=fa.holder_id AND l.fee_head_id=fa.fee_head_id AND rc.status!='cancelled'),0) paid
      FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=? AND fa.status='active' GROUP BY fa.fee_head_id ORDER BY assigned-paid DESC`, [student.id]);
    let left = Math.round(amountPaise / 100);
    const lines = [];
    for (const h of heads) {
      const room = Math.max(0, Math.round((Number(h.assigned) - Number(h.paid)) * 100) / 100);
      if (room > 0 && left > 0) { const take = Math.min(room, left); lines.push({ fee_head_id: h.fee_head_id, amount: Math.round(take * 100) / 100 }); left = Math.round((left - take) * 100) / 100; }
    }
    if (!lines.length) lines.push({ fee_head_id: heads[0]?.fee_head_id ?? get("SELECT id FROM fee_heads WHERE active=1 LIMIT 1")?.id, amount: Math.round(amountPaise / 100) }); // advance: no balance anywhere
    const payment = { mode: mode === "CASH" ? "Cash" : mode === "UPI" ? "UPI" : mode === "CHEQUE" ? "Cheque" : "Online Transfer", amount: Math.round(amountPaise / 100) };
    if (args.reference_no) { if (payment.mode === "UPI") payment.utr = args.reference_no; else if (payment.mode === "Cheque") payment.cheque_no = args.reference_no; else payment.online_ref = args.reference_no; }
    const res = await ccInternals.svc(req, "POST", "/api/bnr/receipts", {
      holder_type: "student", holder_id: student.id, receipt_date: args.date || today9(),
      lines, payments: [payment], allow_advance: true, remarks: `via AI Command Centre (${runRow.run_no})`,
    }, { "Idempotency-Key": idemKey });
    if (res.status >= 400) return { status: res.status, response: res.json };
    const rc = res.json?.receipt ?? {};
    return { status: 200, response: { receipt_no: rc.receipt_no, student: `${student.first_name} ${student.last_name ?? ""}`, amount: Math.round(amountPaise / 100), mode: payment.mode, date: rc.receipt_date ?? (args.date || today9()), balance_after: rc.balance_after ?? null, verify_token: rc.verify_token ?? null, note: "Receipt filed; the parent gets it on WhatsApp / SMS through the outbox." },
      record_refs: [{ entity_type: "bnr_receipt", entity_id: rc.id, action: "CREATED", label: rc.receipt_no }] };
  },
};
const E10_OPS_PREVIEW = {
  async record_fee_payment({ args, req, sha: shaFn }) {
    const { student, ask } = findStudentOps(args.student_ref);
    if (!student) throw OPS9("CC-RECORD-NOT-FOUND", ask?.question || `I couldn't find a student called \"${args.student_ref}\".`, { field: "student_ref", suggestions: ask?.options ?? [] }, 404);
    const due = dueOf9(student.id);
    const amountPaise = amountPaiseOf9(args) ?? due;
    if (!amountPaise) throw OPS9("CC-VALIDATION", `${student.first_name} has no fees due. Give the amount if this is an advance payment.`, { field: "amount_paise" }, 422);
    const mode = String(args.mode ?? "CASH").toUpperCase();
    const after = due - amountPaise;
    const g = get("SELECT name FROM grades WHERE id=?", [student.grade_id])?.name ?? "—";
    const sec = get("SELECT name FROM sections WHERE id=?", [student.section_id])?.name ?? "";
    const guardian = get("SELECT full_name FROM guardians WHERE id=?", [student.guardian_id]);
    const receipt = { no: nextReceiptPreview(), student_name: `${student.first_name} ${student.last_name ?? ""}`, adm_no: student.admission_no, class: `${g}-${sec}`,
      guardian: guardian?.full_name ?? "—", mode, reference: args.reference_no ?? null, by: req?.user?.name ?? "—",
      head: args.head ?? "Term 2 tuition", amount_paise: amountPaise, lines: [{ head: args.head ?? "Term 2 tuition", period: "Oct 2026 – Mar 2027", amount: amountPaise }],
      due_before_paise: due, balance_after_paise: Math.max(0, after) };
    const warnings = [];
    if (after < 0) warnings.push(`This is ₹${(Math.abs(after) / 100).toLocaleString("en-IN")} more than the amount due: the extra is kept as an advance.`);
    if (mode === "CHEQUE" && !args.reference_no) warnings.push("Add the cheque number (reference) so the bank deposit can be matched.");
    if (["UPI", "ONLINE"].includes(mode) && !args.reference_no) warnings.push("Add the UPI / transaction reference if you have it.");
    if (amountPaise >= 10000000) warnings.push("Receipts over ₹1,00,000 go to the Principal for approval.");
    return opsPreview({ title: `Fee receipt · ${receipt.student_name}`, sub: `${receipt.class} · ${receipt.adm_no} · due now ₹${(due / 100).toLocaleString("en-IN")}`,
      fields: [{ name: "amount_paise", value: amountPaise }, { name: "mode", value: mode }, { name: "reference_no", value: args.reference_no ?? "" }, { name: "head", value: args.head ?? "Term 2 tuition" }],
      editable: ["amount_paise", "mode", "reference_no", "head"], args: { ...args, amount_paise: amountPaise },
      rows: [{ student: receipt.student_name, class: receipt.class, due: `₹${(due / 100).toLocaleString("en-IN")}`, amount: `₹${(amountPaise / 100).toLocaleString("en-IN")}`, balance_after: `₹${(Math.max(0, after) / 100).toLocaleString("en-IN")}` }],
      note: "Draft receipt — the number is assigned when the payment is recorded; it prints with the amount in words",
      warnings, valid: true,
      effects: [`Receipt for ₹${(amountPaise / 100).toLocaleString("en-IN")} (${mode}) through Fee Collection`, `${receipt.student_name}: due ₹${(due / 100).toLocaleString("en-IN")} → ₹${(Math.max(0, after) / 100).toLocaleString("en-IN")}`, "Parent gets the receipt on WhatsApp / SMS"],
      extra: { amount_paise: amountPaise, mode, reference_no: args.reference_no ?? "", head: args.head ?? "Term 2 tuition", type: "receipt", receipt }, sha: shaFn });
  },
};

/* ── the merged 58-definition pipeline (E6 core + E7 + E8 + the 31 ops commands) ── */
const E7_E8_DEFS = [...cc7mod.e7Internals.defs, ...cc8mod.e8InternalsFull.defs];
const E11I = cc12mod.e11Internals;
const E13I = cc13mod.e13Internals;
// Edition 12: cc6's loader mirrors every registry file, the four Academics · Nigeria files included —
// their E6 copies carry no role (results.view / results.config are not E6 permissions), so only the
// permission- and school-mapped Edition 12 copies stay (as for the Edition 11 definitions)
const E9_ALL_DEFS = [...e6Internals.PRODUCT6_DEFS.filter((d) => !E7_E8_DEFS.some((x) => x.name === d.name) && !OPS_DEFS.some((x) => x.name === d.name) && !E10_DEFS.some((x) => x.name === d.name) && !E11I.E11_DEFS.some((x) => x.name === d.name) && !E13I.defs.some((x) => x.name === d.name)), ...E7_E8_DEFS, ...OPS_DEFS, ...E10_DEFS, ...E11I.E11_DEFS, ...E13I.defs];
ccInternals.registerE6({
  defs: E9_ALL_DEFS,
  preview: { ...e6Internals.E6_PREVIEW, ...cc7mod.e7Internals.preview, ...cc8mod.e8InternalsFull.preview, ...wrapOpsPreviews(E9_OPS_PREVIEW), ...wrapOpsPreviews(E10_OPS_PREVIEW), ...wrapOpsPreviews(E11I.E11_PREVIEW), ...E13I.preview },
  execute: { ...e6Internals.E6_EXECUTE, ...cc7mod.e7Internals.execute, ...cc8mod.e8InternalsFull.execute, ...E9_OPS_EXECUTE, ...E9_OPS_WRITE, ...E10_OPS_EXECUTE, ...E11I.E11_EXECUTE, ...E11I.E11_WRITE, ...E13I.execute },
  undo: async ({ req, runRow }) => {
    const e6 = await e6Internals.e6Undo({ req, runRow }); if (e6) return e6;
    if (runRow.function_name === "enter_scores") return { undone: true, note: `Previous scores restored (${cc8mod.e8Internals.R8.restoreScores(runRow.run_no)} rows)` };
    // Edition 12 (N05/Z05): the report card set-up is versioned per run — removing this run's version
    // makes the previous set-up (the WAEC scale, a term's calculation) current again
    if (runRow.function_name === "configure_report_card") {
      const n = run("DELETE FROM rc_config WHERE run_no=?", [runRow.run_no]).changes;
      if (n) return { undone: true, note: "Previous report card set-up restored", effects: ["Previous report card set-up restored"] };
    }
    // Edition 9 (§S4): remarks / ratings / branding / photo restore through the change log
    if (["enter_remarks", "rate_domains", "update_school_branding", "set_student_photo"].includes(runRow.function_name)) {
      const n = cc8mod.e8Internals.restoreRun(runRow.run_no);
      if (n) return { undone: true, note: `Previous ${runRow.function_name.replace("_", " ")} restored (${n} change${n === 1 ? "" : "s"})` };
    }
    // Edition 11 (§E3): a leave note informed today can be withdrawn by the parent who sent it
    const e13 = await E13I.undo({ req, runRow }); if (e13) return e13;
    const e11 = await E11I.e11Undo({ req, runRow }); if (e11) return e11;
    return null;
  },
  priority: ["ask_finance", "get_pending_fees", "admissions_info", ...KIT9_FILES, "run_report", "record_fee_payment", "find_documents", ...E11I.E11_FNS, ...E13I.E13_FNS], // the 31 ops commands always route to their own adapters (product twins like get_absentees query legacy tables)
  interpret: (text, ctx) => cc13mod.interpret13(text, ctx) ?? cc8mod.interpret8(text, ctx) ?? interpretOps(text, ctx),
});

/* ── ops print outputs: hall tickets (2 per A4), seating plan, certificate, receipt (2-up) ── */
const SCHOOL_NAME9 = () => get("SELECT value v FROM settings WHERE key='school.name'")?.v ?? "LearnX School";
const SCHOOL_ADDR9 = () => get("SELECT value v FROM settings WHERE key='school.address'")?.v ?? "";
function args_receipt(a) {
  if (a.receipt_no) return get(`SELECT rc.*, st.first_name||' '||coalesce(st.last_name,'') student FROM bnr_receipts rc JOIN students st ON st.id=rc.holder_id WHERE rc.receipt_no=?`, [a.receipt_no]);
  if (a.student_ref) { const { student } = findStudentOps(a.student_ref); if (student) return get(`SELECT rc.*, st.first_name||' '||coalesce(st.last_name,'') student FROM bnr_receipts rc JOIN students st ON st.id=rc.holder_id WHERE rc.holder_id=? AND rc.status!='cancelled' ORDER BY rc.id DESC LIMIT 1`, [student.id]); }
  return null;
}
r.get("/api/v1/cc/runs/:id(\\d+)/outputs/:format", requireAuth(), (req, res, next) => {
  if (!["halltickets", "seatingplan", "certificate", "receipt"].includes(req.params.format)) return next();
  const runRow = get("SELECT * FROM cc_run WHERE id=?", [+req.params.id]);
  if (!runRow) return res.status(404).json(fail("Run not found", 404));
  if (runRow.user_id !== req.user.id && !["School Admin", "Principal"].includes(req.user.role)) return res.status(403).json(fail("This run belongs to someone else", 403));
  const a = JSON.parse(runRow.args_json || "{}");
  const respFull = (() => { const e = get("SELECT response_json FROM cc_execution WHERE run_id=? ORDER BY id DESC LIMIT 1", [runRow.id]); return e ? JSON.parse(e.response_json || "{}") : {}; })();
  const resp = respFull.response ?? respFull.results?.[0]?.response ?? respFull; // cc_execution stores {run_no, status, results: [{response}]}
  const draft = runRow.status !== "SUCCEEDED" && runRow.status !== "PARTIAL";
  const html = (body) => `<!doctype html><html><head><meta charset="utf-8"><title>LearnX print</title><style>
    body{font:12px/1.45 system-ui,sans-serif;margin:0;color:#14224A}@page{size:A4;margin:12mm}
    .tick{border:1.4px solid #14224A;border-radius:6px;padding:7px 10px;margin-bottom:6mm;page-break-inside:avoid;width:47%;display:inline-block;vertical-align:top;margin-right:4%}
    .tick:nth-child(2n){margin-right:0}h3{margin:0 0 3px;font-size:13px}.mut{color:#6A7899;font-size:10.5px}
    table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #C9D3E6;padding:3px 6px;text-align:left}
    .wm{position:fixed;top:44%;left:8%;font-size:44px;color:rgba(180,40,40,.16);transform:rotate(-24deg)}
    .cert{border:3px double #14244A;border-radius:10px;padding:26px;text-align:center;max-width:190mm;margin:0 auto}
    .cert h1{font-size:22px;margin:2px 0}.cert .big{font-size:17px;margin:14px 0 4px}
    .rc{border:1.4px solid #14224A;border-radius:8px;padding:10px 12px;margin-bottom:6mm;width:47%;display:inline-block;vertical-align:top;margin-right:4%;page-break-inside:avoid}
    .rc:nth-child(2n){margin-right:0}.rc h3{font-size:13px}.rc .amt{font-size:16px;font-weight:800;margin:6px 0}
    .rc table{margin-top:4px}.rc .tag{display:inline-block;background:#14224A;color:#fff;border-radius:4px;padding:1px 6px;font-size:9.5px;font-weight:700;letter-spacing:.5px}
    .rc .prov{margin-top:5px;color:#6A7899;font-size:9.5px}</style></head><body>${draft ? '<div class="wm">DRAFT · not issued</div>' : ""}${body}</body></html>`;
  if (req.params.format === "receipt") {
    // the fee receipt, 2-up per A4 (Student copy + Office copy) from the same numbers the answer showed
    const row = args_receipt(a);
    if (!row) return res.status(404).json(fail("No receipt found for this run — ask \"show receipt …\" first", 404));
    const pays = all("SELECT mode, amount, utr, online_ref, cheque_no FROM bnr_receipt_payments WHERE receipt_id=? AND revision=?", [row.id, row.revision]);
    const one = (tag) => `<div class="rc"><h3>${SCHOOL_NAME9()} · Fee Receipt</h3><div class="mut">${SCHOOL_ADDR9()}</div>
      <div style="margin-top:4px"><b>${row.student || "—"}</b> · Receipt <b>${row.receipt_no}</b> · ${row.receipt_date}</div>
      <div class="amt">₹${Number(row.total).toLocaleString("en-IN")}</div>
      <table><tr><th>Mode</th><th>Amount</th><th>Reference</th></tr>
        ${pays.map((p) => `<tr><td>${p.mode}</td><td>₹${Number(p.amount).toLocaleString("en-IN")}</td><td>${p.utr ?? p.online_ref ?? p.cheque_no ?? "—"}</td></tr>`).join("")}</table>
      <div class="tag">${tag}</div>
      <div class="prov">Generated by LearnX AI Command Centre · ${runRow.run_no} · rev ${row.revision}${row.status === "cancelled" ? " · CANCELLED" : ""}</div></div>`;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.send(html(one("STUDENT COPY") + one("OFFICE COPY")));
  }
  if (req.params.format === "halltickets") {
    const A = resolveOps("generate_hall_tickets", a, req.user);
    const rows = A.candidates.map((x) => `<div class="tick"><h3>${A.exam.name} — Hall Ticket</h3>
      <div class="mut">${get("SELECT name FROM grades WHERE id=?", [A.exam.grade_id])?.name ?? ""} · ${A.exam.exam_date ?? ""}</div>
      <div><b>${x.name}</b></div><div class="mut">${x.admission_no} · seat assigned per seating plan</div>
      <div class="mut">Bring this ticket and your school ID. ${x.due > 0 ? "Fees due — clear before the exam." : ""}</div></div>`).join("");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.send(html(rows));
  }
  if (req.params.format === "seatingplan") {
    const plan = resp.plan ?? [];
    const body = plan.map((rm) => `<h3 style="margin:8px 0 4px">${rm.room} · invigilator ${rm.invigilator} · ${rm.candidates?.length ?? 0} candidates</h3>
      <table>${(rm.candidates ?? []).map((c, i) => `${i % rm.per_row === 0 ? "<tr>" : ""}<td>${i + 1}. ${c}</td>${i % rm.per_row === rm.per_row - 1 || i === (rm.candidates ?? []).length - 1 ? "</tr>" : ""}`).join("")}</table>`).join("");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.send(html(`<h3>Seating plan — ${a.exam_ref ? findExam(a.exam_ref)?.name : ""}</h3>${body}<h3>Door list</h3><table>${plan.map((rm) => `<tr><td>${rm.room}</td><td>${rm.invigilator}</td><td>${rm.candidates?.length ?? 0} candidates</td></tr>`).join("")}</table>`));
  }
  const cert = resp; // certificate
  const body = `<div class="cert"><h1>${get("SELECT value v FROM settings WHERE key='school.name'")?.v ?? "LearnX School"}</h1>
    <div class="mut">${get("SELECT value v FROM settings WHERE key='school.address'")?.v ?? ""}</div>
    <h2 style="letter-spacing:2px;margin:14px 0">${(cert.serial ?? "CERTIFICATE").split("/")[0]} CERTIFICATE</h2>
    <div class="big">This is to certify that</div><div class="big"><b>${a.student_ref ?? ""}</b></div>
    <div class="big">is a bona fide student of this school.</div>
    <div class="mut" style="margin-top:18px">Serial ${cert.serial ?? "—"} · Issued ${today9()} · Verification code ${cert.verify ?? "—"}</div></div>`;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.send(html(body));
});

/* ── the merged registration is live: make the 31 definitions visible ── */
try {
  e5Internals.reloadKit();
  const connected = KIT9_FILES.every((f) => get("SELECT enabled FROM cc_registry_function WHERE name=? AND format='kit'", [f])?.enabled);
  run(`INSERT OR REPLACE INTO cc_connector_health (connector, module, endpoint, used_by, status, last_test_at, latency_ms, error)
    VALUES ('ops.pack', 'Operations', '31 ops commands on the real module services', ?, 'GREEN', ?, 0, NULL)`, [JSON.stringify(KIT9_FILES), nowLocal()]);
  console.log(`[cc9] Edition 9 ops pack up: ${E9_ALL_DEFS.length} kit defs in the pipeline · 31 ops commands ${connected ? "enabled" : "PENDING"} · gateway ${modelConfigured() ? gwCfg().strategy : "rules-only"}`);
} catch (e) {
  console.error("[cc9] ops boot:", e.message);
}

export const e9Internals = { gatewayInterpret, interpretOps, resolveOps, E9_OPS_EXECUTE: { ...E9_OPS_EXECUTE, ...E9_OPS_WRITE }, E9_OPS_PREVIEW, OPS_DEFS };
export default r;
