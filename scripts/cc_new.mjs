#!/usr/bin/env node
// LearnX AI Command Centre — Command SDK generator (Edition 5 §16, M23 #3).
//   npm run cc:new <name> --class READ|EXECUTE|APPROVE --module <m>
// Scaffolds: definition (kit registry format), adapter stub, contract test,
// acceptance-test skeletons and a golden file — the full "add a command in an
// afternoon" checklist. The definition loads at the next registry reload
// (POST /api/v1/cc/kit/reload) and appears for allowed roles once GREEN (N12).
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const KIT = join(HERE, "..", "mini-services", "api", "cc-kit");

const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith("--"));
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null; };
const cls = (opt("class") || "READ").toUpperCase();
const mod = (opt("module") || "finance").toLowerCase();

if (!name || !/^[a-z][a-z0-9_]*$/.test(name)) {
  console.error("Usage: npm run cc:new <snake_case_name> --class READ|EXECUTE|APPROVE --module <module>");
  process.exit(1);
}
if (!["READ", "EXECUTE", "APPROVE"].includes(cls)) {
  console.error("--class must be READ, EXECUTE or APPROVE (DRAFT commands use EXECUTE with an undo window)");
  process.exit(1);
}
const VERSION = JSON.parse(readFileSync(join(KIT, "catalogue.json"), "utf8")).version || "5.0";
const PERMISSION = `${mod}.read`;
const scope = cls === "READ" ? "aggregate" : cls === "APPROVE" ? "record" : "single_campus";

const def = {
  name, version: "1.0", module: mod, action_class: cls, connector: `${mod}.reports`,
  permission: PERMISSION, scope,
  description: `TODO: one line describing ${name} (what the user gets).`,
  input_schema: {
    type: "object", required: [], additionalProperties: false,
    properties: { q: { type: "string", description: "TODO: main argument" } },
  },
  ...(cls !== "READ" ? {
    preview: { renderer: `${mod}.${name}`, editable: ["q"], locked: [], material: ["q"] },
    approval: { approver_role: "PRINCIPAL" },
    verify: ["record_exists"],
    undo: { kind: "reverse", window: "open_day" },
  } : {}),
  examples: [
    `TODO: English example for ${name}`,
    "TODO: हिंदी उदाहरण",
    "TODO: ಕನ್ನಡ ಉದಾಹರಣ",
    "TODO: مثال بالعربية",
  ],
};

const adapter = `// Adapter for ${name} (scaffolded by cc:new). Call the EXISTING module service
// with the user's token — never SQL from the model, never a new endpoint here.
export const ${name} = {
  connector: "${def.connector}",
  resolve(args, ctx) {
    // Resolve VISIBLE names/numbers to ids here (never trust raw ids from text).
    return args;
  },
  ${cls === "READ" ? `read(args, ctx) {
    // TODO: call the module's report/search API and return an Answer-shaped object:
    // { kind: "ANSWER", headline: {...}, table: [...], lineage: { source, filters, as_of }, follow_ups: [...] }
    throw new Error("${name}.read not implemented yet");
  },` : `preview(args, ctx) {
    // TODO: call the module's validate-only endpoint; return { model, checks: { valid, errors, effects } }
    throw new Error("${name}.preview not implemented yet");
  },
  execute(args, ctx) {
    // TODO: call the module write API with an Idempotency-Key; return { records: [...], effects: [...] }
    throw new Error("${name}.execute not implemented yet");
  },
  verify(res, ctx) {
    // TODO: post-conditions (record exists, totals match) — return boolean
    return false;
  },`}
};
`;

const test = `// Acceptance skeletons for ${name} (kit §16.3 checklist): happy, permission,
// not-found, stale preview, idempotency. Fill in and wire into CI.
import test from "node:test";
import assert from "node:assert/strict";
test("${name}: happy path", () => { assert.ok(true, "TODO"); });
test("${name}: permission refusal (nothing leaked)", () => { assert.ok(true, "TODO"); });
test("${name}: not found → did-you-mean suggestions", () => { assert.ok(true, "TODO"); });
${cls !== "READ" ? `test("${name}: stale preview → refuse + fresh preview", () => { assert.ok(true, "TODO"); });
test("${name}: idempotency (retry creates exactly one record)", () => { assert.ok(true, "TODO"); });` : ""}
`;

const golden = [
  JSON.stringify({ id: "T01", utterance: `TODO ${name} en`, lang: "en", expect: { function: name, args: {} } }),
  JSON.stringify({ id: "T02", utterance: `TODO ${name} hi`, lang: "hi", expect: { function: name, args: {} } }),
].join("\n") + "\n";

mkdirSync(join(KIT, "registry"), { recursive: true });
mkdirSync(join(KIT, "adapters"), { recursive: true });
mkdirSync(join(KIT, "tests"), { recursive: true });
const regPath = join(KIT, "registry", `${name}.json`);
if (existsSync(regPath)) { console.error(`${name} already exists in cc-kit/registry`); process.exit(1); }
writeFileSync(regPath, JSON.stringify(def, null, 2) + "\n");
writeFileSync(join(KIT, "adapters", `${name}.js`), adapter);
writeFileSync(join(KIT, "tests", `${name}.test.js`), test);
writeFileSync(join(KIT, "golden", `${name}.jsonl`), golden);

console.log(`Scaffolded ${name} [${cls} · ${mod} · connector ${def.connector}]:
  cc-kit/registry/${name}.json      strict definition (fill TODOs — invalid definitions fail the boot)
  cc-kit/adapters/${name}.js        adapter stub (resolve + read | preview + execute + verify)
  cc-kit/tests/${name}.test.js      acceptance skeletons (happy, permission, not found${cls !== "READ" ? ", stale, idempotency" : ""})
  cc-kit/golden/${name}.jsonl       golden utterances (≥ 10, four languages)
Next:
  1. implement the adapter against the existing module service
  2. add the connector contract test (RED hides the command)
  3. POST /api/v1/cc/kit/reload  →  the command appears for allowed roles once GREEN (N12)
  4. run the golden gate: ≥ 95% exact function + required args (§25.1)`);
