// Paper Studio — question engine.
// Builds question papers, quizzes and homework from the chosen chapters. Sources, in order of trust:
//   1. generators (maths, numerical science, English and Hindi grammar) — answers computed, always correct;
//   2. the concept libraries (facts, statements, short/long questions, labelled diagrams);
//   3. the school's own question bank (ps_bank) and the approved registry bank (studio_questions);
//   4. a topic prompt the teacher reviews (only when nothing else covers the chapter — flagged).
// Sets A, B and C never share a question (by signature) unless the chapters run out of material,
// and the overlap report says exactly how many repeated.
import crypto from "node:crypto";
import { GENERATORS } from "./ps-math.js";
import { EN_GENERATORS } from "./ps-english.js";
import { HI_GENERATORS } from "./ps-hindi.js";
import { conceptsFor, CONCEPTS } from "./ps-concepts.js";
import { drawDiagram, labelledInfo } from "./ps-diagrams.js";
import { GEN_META, band } from "./ps-syllabus.js";
import { q } from "./db.js";

const ALL_GENS = { ...GENERATORS, ...EN_GENERATORS, ...HI_GENERATORS };
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

/* ---------------- RNG ---------------- */
export function seedOf(...parts) { return parseInt(crypto.createHash("md5").update(parts.join("|")).digest("hex").slice(0, 8), 16); }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (R, a) => a[Math.floor(R() * a.length)];
const shuffle = (R, a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const core = (term) => term.replace(/^(a|an|the)\s+/i, "");
const lc = (s) => (/^[A-Z][a-z]/.test(s) && !/^(Newton|Ohm|Mendel|Faraday|Lenz|Archimedes|Hooke|Raoult|Gauss|Coulomb|Kepler|Hund|Pauli|Fleming|Le |Hess|Bernoulli|Aufbau|Kirchhoff|Biot|Avogadro|Gross|Indian|Mughal|Delhi|Harappa|Great|Gram|Prime|Equator|Tropic|Constitution|Treaty|French|Bolshevik|Revolt|Doctrine|Vedas|Himalayas|Peninsular|Tripitaka|Bhakti|Calvin|Krebs|SN2|PCR|RAM)/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
function contrastPair(R, facts) {
  const last = (t) => core(t).toLowerCase().split(/\s+/).pop().replace(/s$/, "");
  const head = (d) => d.toLowerCase().split(/\s+/).slice(0, 3).join(" ");
  const pairs = [];
  for (let i = 0; i < facts.length; i++) for (let j = i + 1; j < facts.length; j++) {
    const a = facts[i], b = facts[j];
    if (last(a.term) === last(b.term) || head(a.def) === head(b.def)) pairs.push([a, b]);
  }
  return pairs.length ? pick(R, pairs) : null;
}
const sigOf = (s) => crypto.createHash("md5").update(String(s).toLowerCase().replace(/\s+/g, " ").trim()).digest("hex").slice(0, 12);
let _uid = 0;
const uid = () => `q${Date.now().toString(36)}${(++_uid).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/* ---------------- question types ---------------- */
export const QTYPES = {
  mcq: { label: "Multiple choice (MCQ)", short: "MCQ", objective: true, marks: 1, instruction: "Choose the correct option." },
  fill: { label: "Fill in the blanks", short: "Fill", objective: true, marks: 1, instruction: "Fill in the blanks." },
  tf: { label: "True or False", short: "T/F", objective: true, marks: 1, instruction: "Write True or False. Correct the false statements." },
  match: { label: "Match the following", short: "Match", objective: true, marks: 4, instruction: "Match Column A with Column B." },
  assertion: { label: "Assertion – Reason", short: "A–R", objective: true, marks: 1, instruction: "Read the Assertion (A) and Reason (R) and choose the correct option." },
  picture: { label: "Picture-based (tick / circle)", short: "Picture", objective: true, marks: 1, instruction: "Look at the picture and answer." },
  label: { label: "Label the diagram", short: "Label", objective: false, marks: 2, instruction: "Label the parts of the diagram." },
  vshort: { label: "Very short answer", short: "VSA", objective: false, marks: 2, instruction: "Answer in one word or one sentence." },
  short: { label: "Short answer", short: "SA", objective: false, marks: 3, instruction: "Answer in 30–50 words." },
  long: { label: "Long answer", short: "LA", objective: false, marks: 5, instruction: "Answer in 80–120 words." },
  numerical: { label: "Numerical / problem solving", short: "Num", objective: false, marks: 3, instruction: "Solve. Show all the steps." },
  case: { label: "Case / source-based", short: "Case", objective: false, marks: 4, instruction: "Read the passage or case carefully and answer the questions that follow." },
};
const AR_OPTIONS = ["Both A and R are true, and R is the correct explanation of A.", "Both A and R are true, but R is not the correct explanation of A.", "A is true, but R is false.", "A is false, but R is true."];
const LEVEL = { easy: 0, medium: 1, hard: 2 };
const DIFFS = ["easy", "medium", "hard"];

/* ---------------- registry and school bank ---------------- */
const BAD = /identify the topic under which|learners are taught|in the syllabus|this chapter|which topic|according to the syllabus|the strand|sub-strand|learning outcome|the textbook|is studied under/i;
const BANK_TYPE = { MCQ: "mcq", "Fill in the Blanks": "fill", "True / False": "tf", "Long Answer": "long", Numerical: "numerical" };
const bankCache = new Map();
function bankRows(where, args) {
  try { return q(`SELECT id, question_type, question_text, options_json, answer_key, difficulty, marks, source_type FROM studio_questions WHERE status='Approved' AND ${where} LIMIT 600`, ...args); } catch { return []; }
}
function bankToItem(r) {
  const text = String(r.question_text || "").trim();
  if (!text || BAD.test(text) || text.length < 8) return null;
  let type = BANK_TYPE[r.question_type] || (r.question_type === "Short Answer" ? ((+r.marks || 2) <= 2 ? "vshort" : "short") : null);
  if (!type) return null;
  const ans = String(r.answer_key || "").replace(/^\(?[A-D][).]\s*/, "").trim();
  const item = { type, text, answer: ans, difficulty: String(r.difficulty || "medium").toLowerCase(), source: "bank", bankId: r.id, origin: r.source_type || "Question bank", bankMarks: +r.marks || null, bloom: type === "mcq" || type === "fill" || type === "tf" ? "Remember" : "Understand" };
  if (!DIFFS.includes(item.difficulty)) item.difficulty = "medium";
  if (type === "mcq") {
    const opts = J(r.options_json, []);
    if (!Array.isArray(opts) || opts.length < 4) return null;
    const idx = opts.findIndex((o) => String(o).trim().toLowerCase() === ans.toLowerCase());
    if (idx < 0) return null;
    item.options = opts.map(String); item.answer = opts[idx];
  }
  if (type === "tf" && !/^(true|false)/i.test(ans)) return null;
  return item;
}
/** Bank questions for a chapter: registry chapters by node, catalogue chapters by keyword match. */
export function bankForChapter(ch, ctx) {
  const key = ch.registryId ? `r${ch.registryId}` : `c${ctx.bankGrade}|${ctx.bankSubject}|${ch.id}`;
  if (bankCache.has(key)) return bankCache.get(key);
  let rows = [];
  if (ch.registryId) rows = bankRows("node_id IN (SELECT id FROM studio_syllabus_nodes WHERE parent_id=? OR id=?)", [ch.registryId, ch.registryId]);
  else if (ctx.bankGrade && ctx.bankSubject) {
    const all = bankForSubject(ctx.bankGrade, ctx.bankSubject);
    const words = chapterWords(ch);
    rows = all.filter((r) => { const t = ` ${String(r.question_text).toLowerCase()} ${String(r.answer_key || "").toLowerCase()} `; let s = 0; for (const w of words) if (t.includes(w)) s += w.includes(" ") ? 2 : 1; return s >= 2; });
    // The registry files questions under its own chapter and topic nodes: match those by title too.
    const nodes = registryNodesFor(ch, ctx.bankGrade, ctx.bankSubject);
    if (nodes.length) {
      const have = new Set(rows.map((r) => r.id));
      for (const r of bankRows(`node_id IN (${nodes.map(() => "?").join(",")})`, nodes)) if (!have.has(r.id)) { have.add(r.id); rows.push(r); }
    }
  }
  const items = rows.map(bankToItem).filter(Boolean);
  bankCache.set(key, items);
  return items;
}
const tnorm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function registryNodesFor(ch, g, sub) {
  let nodes = [];
  try { nodes = q("SELECT id, parent_id, node_type, title FROM studio_syllabus_nodes WHERE grade_id=? AND subject_id=?", g, sub); } catch { return []; }
  const t = tnorm(ch.title), topics = new Set((ch.topics || []).map(tnorm));
  const chapIds = nodes.filter((n) => n.node_type === "CHAPTER" && (() => { const n2 = tnorm(n.title); return n2 === t || (n2.length >= 6 && (t.startsWith(n2) || n2.startsWith(t))); })()).map((n) => n.id);
  const set = new Set(chapIds);
  for (const n of nodes) if (set.has(n.parent_id) || (n.node_type === "TOPIC" && topics.has(tnorm(n.title)))) set.add(n.id);
  return [...set];
}
const subjCache = new Map();
function bankForSubject(g, s) { const k = `${g}|${s}`; if (!subjCache.has(k)) subjCache.set(k, bankRows("grade_id=? AND subject_id=?", [g, s])); return subjCache.get(k); }
const STOP = new Set("about after their there these those which while where with from into some other under within without class chapter introduction basic concepts general".split(" "));
function chapterWords(ch) {
  const w = new Set();
  for (const s of [ch.title, ...(ch.topics || [])]) for (const x of String(s).toLowerCase().split(/[^a-z0-9']+/)) if (x.length >= 6 && !STOP.has(x)) w.add(x);
  for (const c of conceptsFor(ch.concepts)) { for (const t of c.tags) if (t.length >= 6) w.add(t); for (const f of c.facts) { const t = core(f.term).toLowerCase(); if (t.length >= 6) w.add(t); } }
  return [...w];
}
export function schoolBank(ctx, ch) {
  try {
    return q("SELECT id, item_json FROM ps_bank WHERE board=? AND grade=? AND subject=? AND (chapter_id=? OR chapter_title=?) ORDER BY id DESC LIMIT 200", ctx.board, ctx.grade, ctx.subject, ch.id, ch.title)
      .map((r) => ({ ...J(r.item_json, {}), source: "school-bank", schoolBankId: r.id })).filter((x) => x.text);
  } catch { return []; }
}

/* ---------------- producers: each returns a finished item or null ---------------- */
function genItem(key, R, lvl, ctx) {
  const f = ALL_GENS[key];
  if (!f) return null;
  let g; try { g = f(R, lvl, { cur: ctx.currency || "₹" }); } catch { return null; }
  if (!g || g.q == null || g.a == null) return null;
  return g;
}
const numeric = (s) => /^-?\d+(\.\d+)?$/.test(String(s).trim());
function padWrong(R, a, wrong) {
  const w = [...new Set(wrong.map(String))].filter((x) => x !== String(a));
  if (w.length >= 3) return w.slice(0, 3);
  if (numeric(a)) { const n = +a; let g = 0; while (w.length < 3 && g++ < 30) { const d = (Number.isInteger(n) ? 1 : 0.5) * (1 + Math.floor(R() * 5)) * (R() < 0.5 ? -1 : 1); const v = String(Number.isInteger(n) ? n + d : Math.round((n + d) * 100) / 100); if (v !== String(a) && !w.includes(v)) w.push(v); } }
  return w.length >= 3 ? w.slice(0, 3) : null;
}
function mcqFrom(R, text, correct, wrong) { const opts = shuffle(R, [String(correct), ...wrong.slice(0, 3).map(String)]); return { options: opts, answer: String(correct), text }; }
const bloomGen = (lvl) => (lvl >= 2 ? "Analyse" : "Apply");

function fromGenerator(type, ch, R, lvl, ctx) {
  const keys = ch.gens || [];
  if (!keys.length) return null;
  const key = pick(R, keys);
  const g = genItem(key, R, lvl, ctx);
  if (!g) return null;
  const base = { source: "generator", gen: key, difficulty: DIFFS[lvl], bloom: bloomGen(lvl), explanation: g.steps || "" };
  const fig = g.svg ? { kind: "library", svg: g.svg, caption: "" } : null;
  if (type === "mcq" || type === "picture") {
    const w = padWrong(R, g.a, g.wrong || []); if (!w) return null;
    if (type === "picture" && !fig) return null;
    return { ...base, type, ...mcqFrom(R, g.q, g.a, w), figure: fig };
  }
  if (type === "fill") {
    if (g.fill) return { ...base, type, text: g.fill, prompt: g.q, answer: g.a, figure: fig };
    if (String(g.a).length <= 24) return { ...base, type, text: `${g.q.replace(/[.?]\s*$/, "")}: ______`, answer: g.a, figure: fig };
    return null;
  }
  if (type === "tf") { const truth = R() < 0.5; const v = truth ? g.a : (g.wrong || [])[0]; if (!g.stmt || v == null) return null; return { ...base, type, text: g.stmt(v), answer: truth ? "True" : "False", correction: truth ? "" : g.stmt(g.a), figure: fig, bloom: "Understand" }; }
  if (type === "vshort" || type === "numerical" || type === "short") return { ...base, type, text: type === "vshort" ? g.q : `${g.q}${/[.?]$/.test(g.q) ? "" : "."} Show your working.`, answer: g.a, explanation: g.steps || "", figure: fig };
  if (type === "long") {
    const g2 = genItem(pick(R, keys), R, Math.min(2, lvl + 1), ctx);
    if (!g2 || g2.q === g.q) return null;
    return { ...base, type, text: `(a) ${g.q}\n(b) ${g2.q}`, answer: `(a) ${g.a}\n(b) ${g2.a}`, explanation: `(a) ${g.steps || ""}\n(b) ${g2.steps || ""}`, figure: fig || (g2.svg ? { kind: "library", svg: g2.svg } : null), bloom: "Analyse" };
  }
  return null;
}

function fromConcept(type, ch, R, ctx, pools) {
  const cs = conceptsFor(ch.concepts);
  if (!cs.length) return null;
  const c = pick(R, cs);
  const facts = c.facts, stmts = c.stmts;
  const other = pools.factsAll;
  switch (type) {
    case "mcq": {
      if (stmts.length && (R() < 0.6 || facts.length < 1)) { const s = pick(R, stmts); return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", ...mcqFrom(R, `${s.pre}______${s.post}`.trim(), s.correct, s.wrong), explanation: `${s.pre}${s.correct}${s.post}`.trim() }; }
      if (!facts.length) return null;
      const f = pick(R, facts);
      const near = [...shuffle(R, facts.filter((x) => x.term !== f.term)), ...shuffle(R, other.filter((x) => x.term !== f.term && !facts.includes(x)))];
      const wrong = [...new Set(near.map((x) => cap(core(x.term))))].filter((x) => x !== cap(core(f.term))).slice(0, 3);
      if (wrong.length < 3) return null;
      return { type, source: "concept", concept: c.key, difficulty: "medium", bloom: "Remember", ...mcqFrom(R, `Which term is described here: “${cap(f.def)}”?`, cap(core(f.term)), wrong), explanation: `${cap(f.term)} is ${f.def}.` };
    }
    case "fill": {
      if (stmts.length && (R() < 0.65 || !facts.length)) { const s = pick(R, stmts); return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", text: `${s.pre}______${s.post}`.trim(), answer: s.correct }; }
      if (!facts.length) return null;
      const f = pick(R, facts);
      return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", text: `______ is ${f.def}.`, answer: core(f.term) };
    }
    case "tf": {
      if (!stmts.length) { if (!facts.length) return null; const f = pick(R, facts); const truth = R() < 0.5; const o = pick(R, other.filter((x) => x.term !== f.term)); if (!o) return null; const t = truth ? f.def : o.def; return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Understand", text: `${cap(f.term)} is ${t}.`, answer: truth ? "True" : "False", correction: truth ? "" : `${cap(f.term)} is ${f.def}.` }; }
      const s = pick(R, stmts); const truth = R() < 0.5; const v = truth ? s.correct : pick(R, s.wrong);
      return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Understand", text: `${s.pre}${v}${s.post}`.trim(), answer: truth ? "True" : "False", correction: truth ? "" : `${s.pre}${s.correct}${s.post}`.trim() };
    }
    case "vshort": {
      if (!facts.length) { if (!stmts.length) return null; const s = pick(R, stmts); return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", text: `Complete the statement: ${s.pre}______${s.post}`.trim(), answer: s.correct }; }
      const f = pick(R, facts);
      return R() < 0.5
        ? { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", text: `Define ${core(f.term).replace(/^[A-Z](?![A-Z])/, (m) => m.toLowerCase())}.`, answer: `${cap(f.term)} is ${f.def}.` }
        : { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", text: `Name the term: ${cap(f.def)}.`, answer: core(f.term) };
    }
    case "short": {
      if (c.qs.length && (R() < 0.65 || facts.length < 2)) { const x = pick(R, c.qs); return { type, source: "concept", concept: c.key, difficulty: "medium", bloom: "Understand", text: x.q, answer: x.points.join("; "), marking: x.points }; }
      const pair = contrastPair(R, facts);
      if (pair) { const [a, b] = pair; return { type, source: "concept", concept: c.key, difficulty: "medium", bloom: "Understand", text: `Distinguish between ${lc(core(a.term))} and ${lc(core(b.term))}.`, answer: `${cap(a.term)} is ${a.def}. ${cap(b.term)} is ${b.def}.`, marking: [`${core(a.term)} explained`, `${core(b.term)} explained`, "clear difference stated"] }; }
      if (facts.length) { const f = pick(R, facts); return { type, source: "concept", concept: c.key, difficulty: "medium", bloom: "Understand", text: `What is meant by ${lc(core(f.term))}? Give one example.`, answer: `${cap(f.term)} is ${f.def}. Any one correct example.`, marking: ["correct meaning", "correct example"] }; }
      return null;
    }
    case "long": {
      if (c.longs.length) { const x = pick(R, c.longs); return { type, source: "concept", concept: c.key, difficulty: "hard", bloom: "Analyse", text: x.q, answer: x.points.join("; "), marking: x.points }; }
      if (c.qs.length >= 2) { const [a, b] = shuffle(R, c.qs); return { type, source: "concept", concept: c.key, difficulty: "hard", bloom: "Analyse", text: `(a) ${a.q}\n(b) ${b.q}`, answer: `(a) ${a.points.join("; ")}\n(b) ${b.points.join("; ")}`, marking: [...a.points, ...b.points] }; }
      if (facts.length >= 2) {
        const fs = shuffle(R, facts); const parts = [], ans = [];
        const pair = contrastPair(R, facts);
        if (pair) { parts.push(`Distinguish between ${lc(core(pair[0].term))} and ${lc(core(pair[1].term))}.`); ans.push(`${cap(pair[0].term)} is ${pair[0].def}. ${cap(pair[1].term)} is ${pair[1].def}.`); }
        else { parts.push(`Define ${lc(core(fs[0].term))} and ${lc(core(fs[1].term))}.`); ans.push(`${cap(fs[0].term)} is ${fs[0].def}. ${cap(fs[1].term)} is ${fs[1].def}.`); }
        if (c.qs.length) { const x = pick(R, c.qs); parts.push(x.q); ans.push(x.points.join("; ")); }
        else if (stmts.length) { const s2 = pick(R, stmts); parts.push(`Complete the statement: ${s2.pre}______${s2.post}`.trim()); ans.push(`${s2.pre}${s2.correct}${s2.post}`.trim()); }
        const f3 = fs.find((f) => !(pair || fs.slice(0, 2)).includes(f));
        if (f3) { parts.push(`What is meant by ${lc(core(f3.term))}? Give one example.`); ans.push(`${cap(f3.term)} is ${f3.def}. Any one correct example.`); }
        if (parts.length < 2) return null;
        return { type, source: "concept", concept: c.key, difficulty: "hard", bloom: "Analyse", text: parts.map((p, i) => `(${"abc"[i]}) ${p}`).join("\n"), answer: ans.map((p, i) => `(${"abc"[i]}) ${p}`).join("\n"), marking: ans };
      }
      return null;
    }
    case "label": {
      const id = c.diagrams[0]; if (!id) return null;
      const d = drawDiagram(id, {}), info = labelledInfo(id);
      return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", text: `Study the diagram of the ${info.name.toLowerCase()}. Label the parts marked A, B, C and D.`, answer: Object.entries(info.labels).map(([k, v]) => `${k} – ${v}`).join("; "), figure: { kind: "library", id, svg: d.svg, caption: info.name } };
    }
    case "picture": {
      const id = c.diagrams[0];
      if (!id) { if (!stmts.length) return null; const s = pick(R, stmts); return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", ...mcqFrom(R, `${s.pre}______${s.post}`.trim(), s.correct, s.wrong) }; }
      const d = drawDiagram(id, {}), info = labelledInfo(id); const keys = Object.keys(info.labels); const k = pick(R, keys);
      return { type, source: "concept", concept: c.key, difficulty: "easy", bloom: "Remember", ...mcqFrom(R, `Look at the picture of the ${info.name.toLowerCase()}. What is the part marked ${k}?`, info.labels[k], keys.filter((x) => x !== k).map((x) => info.labels[x])), figure: { kind: "library", id, svg: d.svg, caption: info.name } };
    }
    case "assertion": {
      if (!stmts.length || !facts.length) return null;
      const s = pick(R, stmts), f = pick(R, facts);
      const mode = pick(R, ["c", "d", "b"]);
      const aTrue = mode !== "d", rTrue = mode !== "c";
      const A = `${s.pre}${aTrue ? s.correct : pick(R, s.wrong)}${s.post}`.trim();
      let Rs;
      if (mode === "b") { const o = pick(R, other.filter((x) => !facts.includes(x))); if (!o) return null; Rs = `${cap(o.term)} is ${o.def}.`; }
      else if (rTrue) Rs = `${cap(f.term)} is ${f.def}.`;
      else { const o = pick(R, other.filter((x) => x.term !== f.term)); if (!o) return null; Rs = `${cap(f.term)} is ${o.def}.`; }
      const ans = AR_OPTIONS[{ b: 1, c: 2, d: 3 }[mode]];
      return { type, source: "concept", concept: c.key, difficulty: "medium", bloom: "Analyse", text: `Assertion (A): ${A}\nReason (R): ${Rs}`, options: AR_OPTIONS, answer: ans, explanation: mode === "c" ? `A is true. R is false — correct statement: ${cap(f.term)} is ${f.def}.` : mode === "d" ? `A is false — correct statement: ${s.pre}${s.correct}${s.post}`.trim() : "Both statements are true, but R is about a different idea, so it does not explain A." };
    }
    case "case": {
      if (c.passage) {
        const subs = [];
        for (const s of shuffle(R, stmts).slice(0, 2)) subs.push({ type: "mcq", ...mcqFrom(R, `${s.pre}______${s.post}`.trim(), s.correct, s.wrong), marks: 1 });
        const qx = c.qs[0]; if (qx) subs.push({ type: "short", text: qx.q, answer: qx.points.join("; "), marks: 2 });
        if (subs.length < 2) return null;
        return { type, source: "concept", concept: c.key, difficulty: "medium", bloom: "Analyse", text: "Read the passage given below and answer the questions that follow.", passage: c.passage, sub: subs };
      }
      if (facts.length < 2 || stmts.length < 2) return null;
      const fs = shuffle(R, facts).slice(0, 3);
      const passage = fs.map((f) => `${cap(f.term)} is ${f.def}.`).join(" ");
      const subs = shuffle(R, stmts).slice(0, 2).map((s) => ({ type: "mcq", ...mcqFrom(R, `${s.pre}______${s.post}`.trim(), s.correct, s.wrong), marks: 1 }));
      const qx = c.qs.length ? pick(R, c.qs) : null;
      subs.push(qx ? { type: "short", text: qx.q, answer: qx.points.join("; "), marks: 2 } : { type: "short", text: `Explain, with one example from daily life, what is meant by ${core(fs[0].term).toLowerCase()}.`, answer: `${cap(fs[0].term)} is ${fs[0].def}; a suitable everyday example.`, marks: 2 });
      return { type, source: "concept", concept: c.key, difficulty: "medium", bloom: "Analyse", text: `Read the following and answer the questions that follow.`, passage, sub: subs };
    }
    case "match": return null; // built at section level
    default: return null;
  }
}

function fromBank(type, ch, R, ctx, diff) {
  const all = [...schoolBank(ctx, ch), ...bankForChapter(ch, ctx)].filter((x) => x.type === type || (type === "numerical" && x.type === "short" && /\d/.test(x.text)));
  if (!all.length) return null;
  const pref = all.filter((x) => x.difficulty === diff);
  const x = pick(R, pref.length ? pref : all);
  const it = { ...x };
  if (it.options) { const o = shuffle(R, it.options); it.options = o; }
  return it;
}

function fromTopic(type, ch, R) {
  const t = (ch.topics || []).length ? pick(R, ch.topics) : ch.title;
  const topic = t === ch.title ? `“${ch.title}”` : `${t} (${ch.title})`;
  const lit = /prose|poetry|play|poem/i.test(t);
  const texts = {
    vshort: lit ? `Who is the central character in “${ch.title}”? Describe them in one sentence.` : `State one important point about ${topic}.`,
    short: lit ? `What is the central idea of “${ch.title}”? Answer in 40–50 words.` : `Explain ${topic} briefly with an example.`,
    long: lit ? `“${ch.title}” — discuss the theme of the lesson and how the writer develops it. Support your answer with details from the text.` : `Write a detailed note on ${topic}. Give suitable examples.`,
    numerical: null,
  };
  const text = texts[type];
  if (!text) return null;
  return { type, source: "topic", difficulty: type === "long" ? "hard" : "medium", bloom: type === "long" ? "Evaluate" : "Understand", text, answer: "Teacher to evaluate — value-points based on the lesson.", needsReview: true };
}

/* ---------------- one question for a slot ---------------- */
function produce(type, ch, R, diff, ctx, pools) {
  const lvl = LEVEL[diff] ?? 1;
  const order = {
    mcq: ["gen", "concept", "bank"], fill: ["gen", "concept", "bank"], tf: ["concept", "gen", "bank"], assertion: ["concept"], picture: ["gen", "concept"],
    label: ["concept"], vshort: ["concept", "gen", "bank"], short: ["concept", "gen", "bank", "topic"], numerical: ["gen", "bank"], long: ["concept", "gen", "bank", "topic"], case: ["concept", "gencase"],
  }[type] || ["concept"];
  // Rotate the first choice so a chapter with several sources mixes them.
  const start = Math.floor(R() * order.length);
  const tries = [...order.slice(start), ...order.slice(0, start)].filter((s) => s !== "topic").concat(order.includes("topic") ? ["topic"] : []);
  for (const src of tries) {
    let it = null;
    if (src === "gen") it = fromGenerator(type, ch, R, lvl, ctx);
    else if (src === "concept") it = fromConcept(type, ch, R, ctx, pools);
    else if (src === "bank") it = fromBank(type, ch, R, ctx, diff);
    else if (src === "topic") it = fromTopic(type, ch, R);
    else if (src === "gencase") it = genCase(ch, R, lvl, ctx);
    if (it && !it.skip && it.text) return it;
  }
  return null;
}
function genCase(ch, R, lvl, ctx) {
  if (!(ch.gens || []).length) return null;
  const subs = [];
  for (let i = 0; i < 3; i++) { const g = genItem(pick(R, ch.gens), R, Math.min(2, lvl + (i === 2 ? 1 : 0)), ctx); if (!g) continue; const w = i < 2 ? padWrong(R, g.a, g.wrong || []) : null; subs.push(w ? { type: "mcq", ...mcqFrom(R, g.q, g.a, w), marks: 1, explanation: g.steps } : { type: "short", text: g.q, answer: g.a, explanation: g.steps, marks: 2, figure: g.svg ? { kind: "library", svg: g.svg } : null }); }
  if (subs.length < 3) return null;
  return { type: "case", source: "generator", difficulty: DIFFS[lvl], bloom: "Analyse", text: `Competency-based question: answer the parts below on “${ch.title}”.`, sub: subs };
}

/* ---------------- match the following (section level) ---------------- */
function buildMatch(chs, R, n, ctx, pools) {
  const pairs = [], seen = new Set(), rights = new Set();
  const add = (l, r) => { const k = String(l).toLowerCase(); if (seen.has(k) || rights.has(String(r).toLowerCase()) || String(l).length > 90) return; seen.add(k); rights.add(String(r).toLowerCase()); pairs.push([l, r]); };
  const cs = chs.flatMap((ch) => conceptsFor(ch.concepts));
  for (const f of shuffle(R, cs.flatMap((c) => c.facts))) { if (pairs.length >= n) break; add(cap(core(f.term)), cap(f.def)); }
  if (pairs.length < n) for (const st of shuffle(R, cs.flatMap((c) => c.stmts))) { if (pairs.length >= n) break; if (st.correct.length <= 30) add(`${st.pre}______${st.post}`.trim(), st.correct); }
  if (pairs.length < n) {
    const gens = shuffle(R, [...new Set(chs.flatMap((ch) => ch.gens || []))]);
    for (const key of gens) {
      let g = 0;
      while (pairs.length < n && g++ < 12) { const x = genItem(key, R, 0, ctx); if (!x) continue; add(x.fill || x.q, x.a); }
      if (pairs.length >= n) break;
    }
  }
  if (pairs.length < Math.min(n, 3)) return null;
  const right = shuffle(R, pairs.map((p) => p[1]));
  return { type: "match", source: "concept", difficulty: "easy", bloom: "Remember", text: "Match the items in Column A with those in Column B.", pairs: pairs.map(([l], i) => ({ left: l, right: right[i] })), answer: pairs.map(([l, r], i) => `${i + 1} → ${String.fromCharCode(97 + right.indexOf(r))}`).join(", "), key: pairs.map(([l, r]) => ({ left: l, right: r })) };
}

/* ---------------- templates ---------------- */
const S = (key, type, count, marks, diff, extra = {}) => ({ key, type, count, marks, easy: diff[0], medium: diff[1], hard: diff[2], title: extra.title || QTYPES[type].label, instruction: extra.instruction || QTYPES[type].instruction, attempt: extra.attempt || null, orChoice: !!extra.orChoice });
const split = (n, a, b) => { const e = Math.round(n * a), m = Math.round(n * b); return [e, m, Math.max(0, n - e - m)]; };
export function templatesFor(level, kind, subjectKind) {
  const b = band(level);
  const T = [];
  const sci = subjectKind === "sci" || subjectKind === "evs";
  if (b === "kg") {
    T.push({ id: "kg-picture", name: "Picture test", kind: "paper", marks: 20, duration: 45, sections: [S("A", "picture", 5, 1, [5, 0, 0], { title: "Look and tick the right answer" }), S("B", "fill", 5, 1, [5, 0, 0], { title: "Fill in the blanks" }), S("C", "match", 1, 5, [1, 0, 0], { title: "Match the following" }), S("D", "vshort", 5, 1, [5, 0, 0], { title: "Answer these", instruction: "Answer in one word." })] });
    T.push({ id: "kg-worksheet", name: "Activity worksheet", kind: "homework", marks: 10, duration: 20, sections: [S("A", "picture", 5, 1, [5, 0, 0], { title: "Look and answer" }), S("B", "fill", 5, 1, [5, 0, 0], { title: "Fill in the blanks" })] });
  } else if (b === "lower" || b === "primary") {
    const lower = b === "lower";
    T.push({ id: "pr-unit", name: "Unit test", kind: "paper", marks: lower ? 25 : 40, duration: lower ? 60 : 90, sections: lower
      ? [S("A", "mcq", 5, 1, [4, 1, 0]), S("B", "fill", 5, 1, [4, 1, 0]), S("C", "tf", 5, 1, [4, 1, 0]), S("D", "match", 1, 5, [1, 0, 0]), S("E", "vshort", 5, 1, [3, 2, 0], { title: "Answer in one word or one sentence" })]
      : [S("A", "mcq", 10, 1, [6, 3, 1]), S("B", "fill", 6, 1, [4, 2, 0]), S("C", "tf", 5, 1, [3, 2, 0]), S("D", "match", 1, 5, [1, 0, 0]), S("E", sci ? "label" : "vshort", sci ? 1 : 5, sci ? 5 : 1, sci ? [1, 0, 0] : [3, 2, 0], sci ? { title: "Diagram" } : {}), S("F", "short", 3, 3, [1, 2, 0])] });
    T.push({ id: "pr-term", name: "Term / annual exam", kind: "paper", marks: lower ? 50 : 80, duration: lower ? 120 : 150, sections: lower
      ? [S("A", "picture", 5, 1, [4, 1, 0]), S("B", "mcq", 10, 1, [6, 3, 1]), S("C", "fill", 5, 1, [3, 2, 0]), S("D", "tf", 5, 1, [3, 2, 0]), S("E", "match", 1, 5, [1, 0, 0]), S("F", "vshort", 5, 2, [2, 2, 1]), S("G", "short", 2, 5, [1, 1, 0], { title: "Answer the following" })]
      : (sci
        ? [S("A", "mcq", 15, 1, [8, 5, 2]), S("B", "fill", 5, 1, [3, 2, 0]), S("C", "tf", 5, 1, [3, 2, 0]), S("D", "match", 1, 5, [1, 0, 0]), S("E", "vshort", 5, 2, [2, 2, 1]), S("F", "label", 1, 5, [1, 0, 0], { title: "Diagram" }), S("G", "short", 5, 3, [1, 3, 1]), S("H", "long", 4, 5, [0, 2, 2], { orChoice: true })]
        : [S("A", "mcq", 15, 1, [8, 5, 2]), S("B", "fill", 6, 1, [4, 2, 0]), S("C", "tf", 6, 1, [4, 2, 0]), S("D", "match", 1, 5, [1, 0, 0]), S("E", "vshort", 5, 2, [2, 2, 1]), S("G", "short", 6, 3, [2, 3, 1]), S("H", "long", 4, 5, [0, 2, 2], { orChoice: true })]) });
  } else if (b === "middle") {
    T.push({ id: "mid-periodic", name: "Periodic test", kind: "paper", marks: 40, duration: 90, sections: [S("A", "mcq", 10, 1, [5, 4, 1]), S("B", "assertion", 2, 1, [0, 2, 0]), S("C", "vshort", 4, 2, [2, 2, 0]), S("D", "short", 4, 3, [1, 2, 1]), S("E", "long", 1, 5, [0, 0, 1], { orChoice: true }), S("F", "case", 1, 3, [0, 1, 0])] });
    T.push({ id: "mid-term", name: "Half-yearly / annual exam", kind: "paper", marks: 80, duration: 180, sections: [S("A", "mcq", 15, 1, [8, 5, 2]), S("B", "fill", 5, 1, [3, 2, 0]), S("C", "vshort", 5, 2, [2, 2, 1]), S("D", "short", 6, 3, [2, 3, 1]), S("E", "long", 4, 5, [0, 2, 2], { orChoice: true }), S("F", "case", 3, 4, [0, 2, 1])] });
  } else if (b === "secondary") {
    T.push({ id: "sec-board", name: "Board pattern (80 marks)", kind: "paper", marks: 80, duration: 180, sections: [S("A", "mcq", 18, 1, split(18, 0.45, 0.4)), S("A2", "assertion", 2, 1, [0, 2, 0], { title: "Assertion – Reason" }), S("B", "vshort", 5, 2, [2, 2, 1], { title: "Very short answer" }), S("C", "short", 6, 3, [1, 3, 2]), S("D", "long", 4, 5, [0, 2, 2], { orChoice: true }), S("E", "case", 3, 4, [0, 2, 1], { title: "Case / source-based" })] });
    T.push({ id: "sec-periodic", name: "Periodic test (40 marks)", kind: "paper", marks: 40, duration: 90, sections: [S("A", "mcq", 10, 1, [4, 4, 2]), S("B", "vshort", 5, 2, [2, 3, 0]), S("C", "short", 4, 3, [1, 2, 1]), S("D", "long", 1, 5, [0, 0, 1], { orChoice: true }), S("E", "case", 1, 3, [0, 1, 0])] });
  } else {
    T.push({ id: "sen-board", name: "Board pattern (70 marks)", kind: "paper", marks: 70, duration: 180, sections: [S("A", "mcq", 12, 1, [5, 5, 2]), S("A2", "assertion", 4, 1, [0, 3, 1], { title: "Assertion – Reason" }), S("B", "vshort", 5, 2, [2, 2, 1]), S("C", "short", 7, 3, [1, 4, 2]), S("D", "case", 2, 4, [0, 1, 1]), S("E", "long", 3, 5, [0, 1, 2], { orChoice: true })] });
    T.push({ id: "sen-unit", name: "Unit test (25 marks)", kind: "paper", marks: 25, duration: 60, sections: [S("A", "mcq", 5, 1, [2, 2, 1]), S("B", "vshort", 3, 2, [1, 2, 0]), S("C", "short", 3, 3, [1, 1, 1]), S("D", "long", 1, 5, [0, 0, 1])] });
  }
  if (b !== "kg") {
    T.push({ id: "quiz", name: "Quick quiz", kind: "quiz", marks: 10, duration: 15, sections: [S("A", b === "lower" ? "picture" : "mcq", 6, 1, [3, 2, 1], { title: "Choose the correct answer" }), S("B", "tf", 4, 1, [2, 2, 0])] });
    T.push({ id: "homework", name: "Homework", kind: "homework", marks: 0, duration: 40, sections: [S("A", "fill", 5, 1, [3, 2, 0]), S("B", "vshort", 4, 2, [2, 2, 0]), S("C", b === "lower" || b === "primary" ? "short" : "numerical", 3, 3, [1, 1, 1]), ...(b === "lower" || b === "primary" ? [] : [S("D", "long", 1, 5, [0, 0, 1])])] });
  }
  if (subjectKind === "math") for (const t of T) for (const s of t.sections) { if (s.type === "short" && t.kind !== "homework") s.type = "numerical", s.title = QTYPES.numerical.label, s.instruction = QTYPES.numerical.instruction; if (s.type === "label") s.type = "vshort", s.title = QTYPES.vshort.label; if (s.type === "assertion") s.type = "mcq", s.title = "Multiple choice (MCQ)", s.instruction = QTYPES.mcq.instruction; }
  if (subjectKind === "lang" || subjectKind === "hindi") for (const t of T) for (const s of t.sections) { if (s.type === "label") s.type = "vshort", s.title = QTYPES.vshort.label; if (s.type === "assertion") s.type = "mcq", s.title = "Multiple choice (MCQ)", s.instruction = QTYPES.mcq.instruction; }
  return T;
}
export const totalMarks = (sections) => sections.reduce((a, s) => a + (s.attempt || s.count) * s.marks, 0);

/* ---------------- building ---------------- */
function shiftDiff(d, by) { return DIFFS[Math.max(0, Math.min(2, LEVEL[d] + by))]; }
function slotsFor(sec, shift) {
  const out = [];
  for (const d of DIFFS) for (let i = 0; i < (sec[d] || 0); i++) out.push(shiftDiff(d, shift));
  while (out.length < sec.count) out.push(shiftDiff("medium", shift));
  return out.slice(0, sec.count);
}
function finish(it, sec, ch) {
  const item = { ...it, id: uid(), marks: sec.marks, chapterId: ch?.id || null, chapter: ch?.title || "" };
  delete item.skip;
  if (item.type === "case" && item.sub) {
    const total = sec.marks, n = item.sub.length;
    const base = Math.max(1, Math.floor(total / n));
    let left = total;
    item.sub = item.sub.map((s, i) => { const m = i === n - 1 ? Math.max(1, left) : base; left -= m; return { ...s, marks: m }; });
  }
  if (item.type === "case" && item.sub) item.answer = item.sub.map((s, i) => `(${["i", "ii", "iii", "iv", "v"][i]}) ${s.answer}`).join("\n");
  item.sig = sigOf(`${item.text}|${item.passage || ""}|${(item.pairs || []).map((p) => p.left).join(",")}|${(item.sub || []).map((s) => s.text).join(",")}`);
  return item;
}

/** Build one set's sections. used = Set of signatures already used (shared across sets). */
/** Keys that make two questions "the same" for a teacher: the full text, plus the opening sentence of each
 *  part, so "(a) Distinguish X and Y. (b) …" or the same calculation with a different data list count as repeats. */
function keysOf(f) {
  const keys = [f.sig];
  if (f.type === "case" || f.type === "match" || f.placeholder) return keys;
  for (const part of String(f.text || "").split(/\n?\([a-e]\)\s*/)) {
    const core = part.split(/(?<=[.?!])\s|\s\(/)[0].trim();
    if (core.length >= 25) keys.push("c:" + sigOf(core));
  }
  return keys;
}
const isUsed = (used, f) => keysOf(f).some((k) => used.has(k));
const markUsed = (used, f) => { for (const k of keysOf(f)) used.add(k); };

function buildSet(spec, setCode, R, used, ctx, shift = 0) {
  const chs = spec.chapters;
  const pools = { factsAll: chs.flatMap((ch) => conceptsFor(ch.concepts).flatMap((c) => c.facts)).concat(CONCEPTS.filter((c) => c.level[0] <= ctx.level + 1 && c.level[1] >= ctx.level - 1 && c.kind !== "lang").flatMap((c) => c.facts).slice(0, 0)) };
  // Fallback distractor pool: facts from concepts of the same subject family when the chapters have few.
  if (pools.factsAll.length < 6) pools.factsAll = pools.factsAll.concat(CONCEPTS.filter((c) => c.level[0] <= ctx.level + 1 && c.level[1] >= ctx.level - 1 && c.kind === (ctx.kind === "evs" ? "evs" : ctx.kind)).flatMap((c) => c.facts));
  let rot = Math.floor(R() * Math.max(1, chs.length));
  const sections = [];
  const stats = { reused: 0, review: 0, missing: 0 };
  for (const sec of spec.sections) {
    const items = [];
    if (sec.type === "match") {
      for (let i = 0; i < sec.count; i++) {
        let it = null;
        for (let t = 0; t < 6 && !it; t++) { const m = buildMatch(shuffle(R, chs), R, Math.max(4, Math.min(6, sec.marks >= 4 ? sec.marks : 4)), ctx, pools); if (m && !used.has(finish(m, sec).sig)) it = m; else if (t === 5) it = m; }
        if (it) { const f = finish(it, sec, null); used.add(f.sig); items.push(f); } else stats.missing++;
      }
      sections.push({ ...sec, items });
      continue;
    }
    for (const diff of slotsFor(sec, shift)) {
      let best = null, dup = null;
      const tries = Math.max(16, chs.length * 2);
      for (let t = 0; t < tries; t++) {
        const ch = chs[(rot + t) % chs.length];
        const it = produce(sec.type, ch, R, diff, ctx, pools);
        if (!it) continue;
        const f = finish(it, sec, ch);
        if (!isUsed(used, f) && !items.some((x) => x.sig === f.sig)) { best = f; break; }
        if (!dup && !items.some((x) => x.sig === f.sig)) dup = { ...f, reused: true };
      }
      if (!best && dup) best = dup;
      rot++;
      if (!best) { stats.missing++; best = finish({ type: sec.type, source: "teacher", text: "", answer: "", difficulty: diff, bloom: "Understand", needsReview: true, placeholder: true }, sec, chs[rot % chs.length]); }
      if (best.reused) stats.reused++;
      if (best.needsReview) stats.review++;
      if (sec.orChoice && !best.placeholder) {
        for (let t = 0; t < 10; t++) { const ch = chs[(rot + t + 1) % chs.length]; const it = produce(sec.type, ch, R, diff, ctx, pools); if (!it) continue; const f = finish(it, sec, ch); if (!isUsed(used, f) && f.sig !== best.sig) { markUsed(used, f); best.alt = f; break; } }
      }
      markUsed(used, best);
      items.push(best);
    }
    sections.push({ ...sec, items });
  }
  return { code: setCode, sections, stats };
}

function shuffleSet(base, code, R) {
  const sections = base.sections.map((s) => ({ ...s, items: shuffle(R, s.items).map((it) => { const x = { ...it, id: uid() }; if (x.options && x.type !== "assertion") x.options = shuffle(R, x.options); if (x.sub) x.sub = x.sub.map((s2) => (s2.options ? { ...s2, options: shuffle(R, s2.options) } : s2)); return x; }) }));
  return { code, sections, stats: { ...base.stats, shuffledFrom: base.code } };
}

export function analyse(set, chapters) {
  const items = set.sections.flatMap((s) => s.items.map((it) => ({ ...it, secMarks: s.marks })));
  const by = (f) => items.reduce((a, it) => { const k = f(it); a[k] = (a[k] || 0) + (it.marks || 0); return a; }, {});
  return {
    questions: items.length,
    marks: set.sections.reduce((a, s) => a + (s.attempt || s.items.length) * s.marks, 0),
    difficulty: by((it) => it.difficulty || "medium"),
    bloom: by((it) => it.bloom || "Understand"),
    sources: by((it) => it.source || "teacher"),
    chapters: (chapters || []).map((c) => ({ id: c.id, title: c.title, marks: items.filter((it) => it.chapterId === c.id).reduce((a, it) => a + it.marks, 0), questions: items.filter((it) => it.chapterId === c.id).length })),
    review: items.filter((it) => it.needsReview).length,
    empty: items.filter((it) => it.placeholder).length,
  };
}

/** Build a whole paper (all sets). spec = { chapters[], sections[], sets: ['A','B','C'], setMode, seed } */
export function buildPaper(spec, ctx) {
  const seed = spec.seed || seedOf(Date.now(), Math.random());
  const used = new Set(spec.exclude || []);
  const codes = spec.sets?.length ? spec.sets : ["A"];
  const mode = spec.setMode || "parallel";
  const sets = {};
  codes.forEach((code, i) => {
    const R = rng(seedOf(seed, code));
    if (mode === "shuffle" && i > 0) sets[code] = shuffleSet(sets[codes[0]], code, R);
    else sets[code] = buildSet(spec, code, R, used, ctx, mode === "graded" ? [0, 1, -1][i] || 0 : 0);
  });
  // Overlap between sets.
  const sigs = Object.fromEntries(codes.map((c) => [c, new Set(sets[c].sections.flatMap((s) => s.items.map((x) => x.sig)))]));
  const overlap = [];
  for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) overlap.push({ a: codes[i], b: codes[j], shared: [...sigs[codes[i]]].filter((x) => sigs[codes[j]].has(x)).length });
  for (const c of codes) sets[c].analysis = analyse(sets[c], spec.chapters);
  return { seed, sets, overlap, mode };
}

/** One replacement question for a slot (regenerate), avoiding every signature in the paper. */
export function oneQuestion(spec, ctx, { type, marks, difficulty, chapterId, exclude = [], seed }) {
  const R = rng(seed || seedOf(Date.now(), Math.random()));
  const sec = { type, marks, count: 1 };
  const used = new Set(exclude);
  const chs = chapterId ? [spec.chapters.find((c) => c.id === chapterId), ...spec.chapters.filter((c) => c.id !== chapterId)].filter(Boolean) : spec.chapters;
  const pools = { factsAll: spec.chapters.flatMap((ch) => conceptsFor(ch.concepts).flatMap((c) => c.facts)) };
  if (pools.factsAll.length < 6) pools.factsAll = pools.factsAll.concat(CONCEPTS.filter((c) => c.level[0] <= ctx.level + 1 && c.level[1] >= ctx.level - 1).flatMap((c) => c.facts));
  if (type === "match") { for (let t = 0; t < 8; t++) { const m = buildMatch(shuffle(R, chs), R, Math.max(4, Math.min(6, marks)), ctx, pools); if (m) { const f = finish(m, sec, null); if (!used.has(f.sig)) return f; } } return null; }
  for (let t = 0; t < 24; t++) {
    const ch = t < 12 ? chs[0] : chs[t % chs.length];
    const it = produce(type, ch, R, difficulty || "medium", ctx, pools);
    if (!it) continue;
    const f = finish(it, sec, ch);
    if (!used.has(f.sig)) return f;
  }
  return null;
}
/** Several alternatives for "Replace" — different sources and chapters. */
export function alternatives(spec, ctx, slot, n = 8) {
  const out = [], seen = new Set(slot.exclude || []);
  for (let i = 0; i < n * 3 && out.length < n; i++) {
    const it = oneQuestion(spec, ctx, { ...slot, exclude: [...seen], seed: seedOf(slot.seed || Date.now(), i, Math.random()) });
    if (it && !seen.has(it.sig)) { seen.add(it.sig); out.push(it); }
  }
  return out;
}
/** Question-bank browser: every question the studio can offer for one chapter and type — the board
 *  registry (textbook exercises, exemplar, sample and previous papers), the school bank, the chapter's
 *  concept notes and the worked generators. Each item says where it came from (origin). */
const ORIGIN = { concept: "Textbook concept notes", generator: "Practice generator (fresh numbers)" };
export function poolForChapter(ch, ctx, types, perType = 6) {
  const out = [];
  const seen = new Set();
  const add = (it, type, marks) => {
    if (!it || !it.text || it.skip || it.placeholder) return;
    const f = finish({ ...it, origin: it.origin || ORIGIN[it.source] || "Question bank" }, { type: it.type || type, marks: marks || it.bankMarks || QTYPES[it.type || type]?.marks || 1 }, ch);
    if (seen.has(f.sig)) return;
    seen.add(f.sig); out.push(f);
  };
  for (const it of schoolBank(ctx, ch)) if (!types.length || types.includes(it.type)) add({ ...it, origin: "School question bank" }, it.type, it.marks);
  for (const it of bankForChapter(ch, ctx)) if (!types.length || types.includes(it.type)) add(it, it.type, it.bankMarks);
  const pools = { factsAll: conceptsFor(ch.concepts).flatMap((c) => c.facts) };
  if (pools.factsAll.length < 6) pools.factsAll = pools.factsAll.concat(CONCEPTS.filter((c) => c.level[0] <= ctx.level + 1 && c.level[1] >= ctx.level - 1 && c.kind === (ctx.kind === "evs" ? "evs" : ctx.kind)).flatMap((c) => c.facts));
  const want = types.length ? types : Object.keys(QTYPES);
  for (const type of want) {
    if (type === "match") { for (let i = 0; i < 2; i++) { const R = rng(seedOf(ch.id, type, i)); add(buildMatch([ch], R, 4, ctx, pools), "match", 4); } continue; }
    for (let i = 0; i < perType * 2; i++) {
      const R = rng(seedOf(ch.id, type, i, ctx.grade));
      const diff = DIFFS[i % 3];
      let it = null;
      if (type === "case") it = i % 2 ? fromConcept(type, ch, R, ctx, pools) : genCase(ch, R, LEVEL[diff], ctx);
      else it = i % 2 ? fromGenerator(type, ch, R, LEVEL[diff], ctx) || fromConcept(type, ch, R, ctx, pools) : fromConcept(type, ch, R, ctx, pools) || fromGenerator(type, ch, R, LEVEL[diff], ctx);
      if (it) { if (!it.difficulty) it.difficulty = diff; add({ ...it, type }, type); }
      if (out.filter((x) => x.type === type && (x.source === "concept" || x.source === "generator")).length >= perType) break;
    }
  }
  return out;
}
export { QTYPES as QUESTION_TYPES, AR_OPTIONS, finish as finishItem, sigOf };
