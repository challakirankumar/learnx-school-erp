// Lesson Planner v2 — composes a period-by-period plan a teacher can teach from.
// Everything comes from the selected chapter: the board syllabus topics, the concept notes
// (key terms, key statements, questions with value points, diagrams), the maths teaching notes
// (hook, rules, common mistakes, real-life links, activity), worked examples with calculated
// answers, and practice questions with answers from the question registry. No model is needed,
// so the same configuration always gives the same plan; every card stays editable.
import { conceptsFor } from "./ps-concepts.js";
import { poolForChapter, rng, seedOf } from "./ps-engine.js";
import { gen } from "./ps-math.js";
import { drawDiagram, labelledInfo } from "./ps-diagrams.js";
import MATH_NOTES from "./lp-notes-math.js";

/* ---------------- maths teaching notes ---------------- */
const NOTES = (() => {
  const m = new Map();
  let cur = null;
  for (const raw of MATH_NOTES.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("# ")) {
      const [g, t] = line.slice(2).split("|").map((s) => s.trim());
      cur = { hook: "", keys: [], rules: [], mistakes: [], real: [], acts: [] };
      m.set(`${g}|${t.toLowerCase()}`, cur);
      continue;
    }
    if (!cur) continue;
    const tag = line[0], body = line.slice(2).trim();
    if (tag === "H") cur.hook = body;
    else if (tag === "K") { const [term, def] = body.split("|").map((s) => s.trim()); cur.keys.push({ term, def }); }
    else if (tag === "R") cur.rules.push(body);
    else if (tag === "M") { const [wrong, fix] = body.split("=>").map((s) => s.trim()); cur.mistakes.push({ wrong, fix }); }
    else if (tag === "X") cur.real.push(body);
    else if (tag === "A") cur.acts.push(body);
  }
  return m;
})();
export const notesFor = (grade, title) => NOTES.get(`${grade}|${String(title).toLowerCase()}`) || null;

/* ---------------- options ---------------- */
export const LEVELS = {
  support: { label: "Support — below grade level", diffs: ["easy", "easy", "medium"], bloom: ["Recall", "Explain", "Apply"] },
  core: { label: "Core — at grade level", diffs: ["easy", "medium", "medium", "hard"], bloom: ["Explain", "Apply", "Analyse"] },
  stretch: { label: "Stretch — above grade level", diffs: ["medium", "hard", "hard"], bloom: ["Apply", "Analyse", "Evaluate"] },
};
export function levelOf(v) {
  const s = String(v || "").toLowerCase();
  if (s.startsWith("support") || s.startsWith("easy")) return "support";
  if (s.startsWith("stretch") || s.startsWith("hard")) return "stretch";
  return "core";
}
// Each approach is five stages; role says what the stage does, weight its share of the period.
export const APPROACHES = {
  "5e": { label: "5E inquiry (Engage → Evaluate)", stages: [["Engage", "starter", 0.12], ["Explore", "activity", 0.2], ["Explain", "teach", 0.28], ["Elaborate", "apply", 0.25], ["Evaluate", "check", 0.15]] },
  gradual: { label: "I do · We do · You do (explicit teaching)", stages: [["Warm-up", "starter", 0.12], ["I do — teacher models", "teach", 0.26], ["We do — guided practice", "guided", 0.2], ["You do — independent practice", "practice", 0.27], ["Plenary & exit ticket", "check", 0.15]] },
  inquiry: { label: "Inquiry & activity based", stages: [["Big question", "starter", 0.1], ["Investigate", "activity", 0.28], ["Make sense", "teach", 0.24], ["Apply", "apply", 0.23], ["Reflect", "check", 0.15]] },
  reading: { label: "Reading lesson (pre · while · post)", stages: [["Pre-reading", "starter", 0.14], ["While-reading", "reading", 0.28], ["Comprehension", "teach", 0.22], ["Language focus", "practice", 0.21], ["Response & exit", "check", 0.15]] },
};
export function defaultApproach(subjectName, kind, chapter) {
  if (kind === "math") return "gradual";
  if (kind === "lang" && !/grammar|vocabulary|writing|tense|voice|speech|शब्द|व्याकरण|वचन|संज्ञा/i.test(`${chapter?.title} ${(chapter?.topics || []).join(" ")}`)) return "reading";
  return "5e";
}

/* ---------------- small text helpers ---------------- */
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const sentence = (st) => clean(`${st.pre}${st.correct}${st.post}`);
const wrongSentence = (st) => clean(`${st.pre}${st.wrong[0]}${st.post}`);
const def = (k) => (/^(a|an|the)\s/i.test(k.term) || k.def.length > 70 ? `${cap(k.term)} is ${k.def.replace(/\.$/, "")}.` : `${cap(k.term)} — ${k.def.replace(/\.$/, "")}.`);
const words = (s) => clean(s).toLowerCase().split(/[^a-z0-9\u0900-\u097f]+/).filter((w) => w.length >= 4);
const overlap = (a, b) => { const B = new Set(words(b)); return words(a).filter((w) => B.has(w)).length; };
const splitSteps = (s) => String(s || "").split(/(?<=\.)\s+(?=[A-Z(])|\s*→\s*|;\s+/).map(clean).filter(Boolean);
function dist(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (w / sum) * total), out = raw.map((x) => Math.max(1, Math.floor(x)));
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length][1]]++;
  for (let k = out.length - 1; left < 0 && k >= 0; k--) { while (out[k] > 1 && left < 0) { out[k]--; left++; } }
  return out;
}
const CFU = [
  "Mini whiteboards — everyone writes the answer and shows it on the count of three",
  "Cold call — ask three students by name (no hands up), then ask a fourth to agree or improve",
  "Think–pair–share — 30 seconds alone, 1 minute with a partner, then share",
  "Finger voting — students show 1, 2, 3 or 4 fingers for options A–D at the same time",
  "Traffic lights — green (I can do it), amber (nearly), red (I need help); support the reds first",
];
const KIND_MATERIALS = {
  math: ["Textbook and notebook", "Geometry box", "Mini whiteboards and markers", "Graph / squared paper"],
  sci: ["Textbook and notebook", "Materials for the demonstration (see Explore)", "Chart or model of the main diagram", "Mini whiteboards"],
  sst: ["Textbook and atlas", "Wall map or projected map", "Timeline strip / picture sources", "Chart paper for group work"],
  lang: ["Textbook (reader)", "Vocabulary cards", "Notebook", "Audio of the text (optional)"],
  evs: ["Real objects or picture cards", "Chart paper and crayons", "Textbook"],
  cs: ["Computer lab or projector", "Notebook", "Printed activity cards"],
  gen: ["Textbook and notebook", "Chart paper", "Mini whiteboards"],
};
function realLifeFallback(kind, topic) {
  return {
    sci: `Ask: where do we see "${topic}" at home, in the kitchen, on the road or in our bodies? Collect three examples on the board and link each to today's idea.`,
    sst: `Link "${topic}" to today: ask what it means for our town, our state or the news this week. Note two connections on the board.`,
    lang: `Ask students when they have felt like the character or faced a similar situation; link it to the theme of the lesson.`,
    evs: `Ask children to name things around them, at home or in school, that show "${topic}".`,
    cs: `Show where "${topic}" is used in an app or device students use every day.`,
  }[kind] || `Ask students where they meet "${topic}" outside the classroom and collect two examples.`;
}
function activityFallback(kind, topic, terms) {
  return {
    sci: `Observe–predict–explain: show a quick demonstration, picture or short video clip about "${topic}". Pairs write what they observe, predict what will happen next and give a reason. Take three predictions before explaining.`,
    sst: `Source detective: give pairs a map, picture or short extract about "${topic}". They answer five prompts — What? Where? When? Why? So what? — and share one finding with the class.`,
    lang: `Role read: students read the passage in roles. Pairs note the main event, one important line and how a character feels, with a reason from the text.`,
    evs: `Sort and say: give groups picture cards about "${topic}". Children sort them into two groups and say why they put each card there.`,
    cs: `Unplugged task: pairs act out the steps of "${topic}" on paper first, then try it on the computer.`,
  }[kind] || `Card match: give pairs cards with the key terms (${terms.slice(0, 4).join(", ")}) and their meanings to match, then explain one match to another pair.`;
}

/* ---------------- gather what the chapter offers ---------------- */
export function chapterKnowledge(ch, ctx, level = "core") {
  const notes = ctx.kind === "math" ? notesFor(ctx.grade, ch.title) : null;
  const concepts = conceptsFor(ch.concepts);
  const vocab = [], ideas = [], misconceptions = [], discuss = [], figures = [];
  const seenTerm = new Set();
  const addVocab = (term, d) => { const k = clean(term).toLowerCase(); if (!term || !d || seenTerm.has(k)) return; seenTerm.add(k); vocab.push({ term: clean(term), meaning: clean(d) }); };
  if (notes) {
    for (const k of notes.keys) addVocab(k.term, k.def);
    for (const r of notes.rules) ideas.push(r);
    for (const m of notes.mistakes) misconceptions.push({ wrong: m.wrong, fix: m.fix });
  }
  for (const c of concepts) {
    for (const f of c.facts) addVocab(f.term, f.def);
    for (const s of c.stmts) { ideas.push(sentence(s)); if (s.wrong?.length) misconceptions.push({ wrong: `Saying: ${wrongSentence(s)}`, fix: `Correct: ${sentence(s)}` }); }
    for (const q of [...c.qs, ...c.longs]) discuss.push({ question: q.q, expected: q.points.join("; ") });
    for (const id of c.diagrams) {
      const d = drawDiagram(id, {}), info = labelledInfo(id);
      if (d?.svg && figures.length < 3) figures.push({ id, svg: d.svg, caption: info?.name || d.name || cap(c.title), labels: info?.labels || null });
    }
  }
  // Worked examples: maths generators give calculated answers with steps; other subjects get model answers.
  const examples = [];
  const lvl = level === "support" ? 0 : level === "stretch" ? 2 : 1;
  for (const key of ch.gens || []) {
    for (let i = 0; i < 4; i++) {
      const g = gen(key, rng(seedOf(ch.id, key, i, level)), Math.max(0, Math.min(2, lvl + (i % 2))), ctx);
      if (!g?.q || examples.some((e) => e.question === g.q)) continue;
      examples.push({ question: clean(g.q), steps: splitSteps(g.steps || ""), answer: clean(String(g.a)), svg: g.svg || null });
    }
  }
  if (ctx.kind !== "math") for (const d of discuss.slice(0, 3)) examples.push({ question: d.question, steps: d.expected.split(";").map(clean).filter(Boolean), answer: "Model answer — one mark for each point above", model: true });
  // Practice and exit questions with answers (registry, school bank, concept notes, generators).
  const diffs = LEVELS[level].diffs;
  const types = ctx.kind === "math" ? ["mcq", "fill", "vshort", "short", "numerical", "long", "case", "assertion"] : ctx.kind === "lang" ? ["mcq", "fill", "tf", "vshort", "short", "long"] : ["mcq", "fill", "tf", "assertion", "vshort", "short", "long", "picture", "label", "case"];
  let pool = [];
  try { pool = poolForChapter(ch, ctx, types, 5); } catch { pool = []; }
  // Concept-made assertion items pair a true statement with an unrelated reason: fine in a paper, confusing in a lesson.
  pool = pool.filter((x) => x.text && x.answer && !x.needsReview && x.type !== "match" && !(x.type === "assertion" && x.source === "concept"));
  const rank = (x) => (diffs.includes(x.difficulty) ? 0 : 1) + (x.origin && /Previous|Sample|Exemplar|NCERT|Textbook/i.test(x.origin) ? -0.5 : 0);
  pool.sort((a, b) => rank(a) - rank(b));
  return { notes, concepts, vocab: vocab.slice(0, 12), ideas, misconceptions: misconceptions.slice(0, 6), discuss, figures, examples, pool };
}

const QT = (it) => ({ question: it.text, options: it.options || null, answer: it.type === "case" ? it.answer : String(it.answer || ""), type: it.type, difficulty: it.difficulty || "medium", marks: it.marks || 1, origin: it.origin || "", figure: it.figure?.svg || null, sub: it.sub?.map((s) => ({ text: s.text, answer: s.answer })) || null });

/* ---------------- compose ---------------- */
/**
 * ctx: { board, boardName, grade, level (numeric grade level), subject, kind, bankGrade, bankSubject }
 * opts: { chapter, subtopics[], periods, period_minutes, level: support|core|stretch, approach, prevChapter, owner_name, school_year, includeRealLife, includeActivity, includeHomework }
 */
export function composeLesson(ch, ctx, opts) {
  const level = LEVELS[opts.level] ? opts.level : "core";
  const approachKey = APPROACHES[opts.approach] ? opts.approach : defaultApproach(ctx.subject, ctx.kind, ch);
  const approach = APPROACHES[approachKey];
  const P = Math.max(1, Math.min(8, +opts.periods || 2)), M = Math.max(20, Math.min(90, +opts.period_minutes || 40));
  const K = chapterKnowledge(ch, ctx, level);
  const GENRE = /^(prose|poem|poetry|play|drama|supplementary|story|reader|footprints|first flight|beehive|moments|honeydew|it so happened)$/i;
  let topics = (opts.subtopics?.length ? opts.subtopics : ch.topics?.length ? ch.topics : [ch.title]).map(clean);
  const genre = topics.every((t) => GENRE.test(t)) ? topics[0].toLowerCase() : null;
  if (genre) topics = [ch.title];
  const textKind = genre === "poem" || genre === "poetry" ? "poem" : genre === "play" || genre === "drama" ? "play" : "story";
  const terms = K.vocab.map((v) => v.term);
  const kindKey = KIND_MATERIALS[ctx.kind] ? ctx.kind : ctx.level <= 2 ? "evs" : "gen";

  // Topics per period: spread the chosen topics; extra periods become practice and application.
  const teachP = Math.max(1, Math.min(P, topics.length > 1 ? Math.min(topics.length, P - (P >= 3 ? 1 : 0)) : Math.max(1, P - (P >= 3 ? 1 : 0))));
  // Fewer topics than teaching periods: a topic runs over several periods (part 1, part 2 …).
  const split = topics.length < teachP;
  const periodTopics = Array.from({ length: P }, (_, i) => (i >= teachP ? [] : split ? [topics.length === 1 ? `${topics[0]}${teachP > 1 ? ` (part ${i + 1})` : ""}` : topics[i % topics.length]] : topics.filter((_, j) => j % teachP === i)));
  // Key ideas and terms go to the period whose topic they match, else round-robin over teaching periods.
  const assign = (list, text) => { const out = Array.from({ length: P }, () => []); list.forEach((x, j) => { if (split) { out[j % teachP].push(x); return; } const t = text(x); let best = -1, bs = 0; periodTopics.forEach((pt, i) => { const s = overlap(pt.join(" "), t); if (s > bs) { bs = s; best = i; } }); out[best >= 0 ? best : j % teachP].push(x); }); return out; };
  const ideasBy = assign(K.ideas, (x) => x), vocabBy = assign(K.vocab, (v) => `${v.term} ${v.meaning}`);
  const exQueue = [...K.examples], poolQueue = [...K.pool];
  const takeEx = () => exQueue.shift() || null;
  const takeQ = (n, pref) => { const out = []; for (let i = 0; i < poolQueue.length && out.length < n; i++) { if (!pref || pref.includes(poolQueue[i].type)) { out.push(poolQueue.splice(i, 1)[0]); i--; } } if (out.length < n && pref) out.push(...poolQueue.splice(0, n - out.length)); return out.map(QT); };
  const quick = ["mcq", "fill", "tf", "vshort", "numerical"], longer = ["short", "numerical", "long", "case", "assertion"];
  const real = K.notes?.real || [];
  const acts = K.notes?.acts || [];
  const chapterRef = ctx.board === "CBSE" ? `NCERT ${ctx.subject} textbook, ${ctx.grade} — Chapter ${ch.order || ""}: ${ch.title}` : `${ctx.boardName || ctx.board} ${ctx.subject} textbook — ${ch.title}`;

  const blocks = [], periods = [];
  let prevExit = [];
  for (let p = 0; p < P; p++) {
    const isFirst = p === 0, isLast = p === P - 1, consolidation = !periodTopics[p].length;
    const focusTopics = consolidation ? topics : periodTopics[p];
    const focus = consolidation ? (isLast ? `Practice, application and check — ${ch.title}` : `Practice and application — ${focusTopics.slice(0, 2).join(", ")}`) : focusTopics.join(", ");
    let ideas = ideasBy[p].slice(0, level === "support" ? 3 : 5), vocab = vocabBy[p].slice(0, 5);
    if (!ideas.length && !consolidation) ideas = K.ideas.filter((_, j) => j % P === p).slice(0, 3);
    if (!vocab.length && isFirst) vocab = K.vocab.slice(0, 4);
    const mins = dist(M, approach.stages.map((s) => s[2]));
    const periodBlocks = [];
    approach.stages.forEach(([phase, role], si) => {
      const b = { period: p + 1, phase: phase.toUpperCase(), role, title: "", duration_minutes: mins[si], say_aloud: "", analogy: "", board_work: "", teacher_does: [], students_do: [], worked_examples: [], discussion_questions: [], practice: [], check: null, figure: null, textbook_reference: chapterRef, differentiation: { support: "", extension: "" } };
      const t0 = focusTopics[0] || ch.title;
      if (role === "starter") {
        if (isFirst) {
          const probe = K.concepts.flatMap((c) => c.stmts).find((st) => st.wrong?.length);
          const hook = K.notes?.hook || (genre ? `Look at the title "${ch.title}". What do you think this ${textKind} will be about? Who might be in it?` : probe ? `True or false: "${wrongSentence(probe)}" Hands up if you agree — and tell me why.` : K.discuss[0] ? K.discuss[0].question : `What do you already know about ${t0.toLowerCase()}?`);
          b.title = "Hook and prior knowledge";
          b.say_aloud = `"${hook}" Give students 30 seconds to think, then take three answers without saying which is right — we will come back to them at the end of the lesson.${opts.prevChapter ? ` Connect to what they learnt in "${opts.prevChapter}".` : ""}`;
          b.teacher_does = ["Write the hook question on the board before students settle", "Take three answers and note them in a corner of the board", `Share today's learning goal: ${focus}`];
          b.students_do = ["Think alone, then share with a partner", "Give one answer or example", "Copy the date, chapter and goal into the notebook"];
          b.discussion_questions = [{ question: hook, expected: !K.notes?.hook && !genre && probe ? `False — ${sentence(probe)}` : K.vocab[0] ? `Accept ideas; aim towards: ${def({ term: K.vocab[0].term, def: K.vocab[0].meaning })}` : "Accept all reasonable ideas; revisit at the end." }];
          if (opts.prevChapter) b.discussion_questions.push({ question: `What do you remember from "${opts.prevChapter}" that could help us today?`, expected: "Recall of the key terms and rules from the previous chapter." });
        } else {
          b.title = "Recall — what we learnt last period";
          const rec = prevExit.length ? prevExit : takeQ(3, quick);
          b.say_aloud = `"Books closed. Three quick questions from last period — write the answers on your whiteboard." Go through the answers straight away and re-teach anything that more than a third of the class got wrong.`;
          b.practice = rec;
          b.teacher_does = ["Display three recall questions", "Check every whiteboard", "Re-teach the most common error in one minute"];
          b.students_do = ["Answer from memory", "Correct the answer in a different colour"];
        }
        b.analogy = isFirst ? (real[0] || realLifeFallback(ctx.kind, t0)) : "";
        b.check = { technique: CFU[p % CFU.length], question: "Can everyone tell me one thing they already know about today's topic?" };
        b.differentiation = { support: "Pair less confident students with a supportive partner and give them a sentence starter: \"I think … because …\".", extension: "Ask early finishers to write a question they hope today's lesson will answer." };
      } else if (role === "activity" || role === "reading") {
        if (role === "reading") {
          b.title = teachP > 1 ? `Read ${textKind === "poem" ? "the poem" : `part ${p + 1}`}: ${ch.title}` : `Read: ${ch.title}`;
          b.say_aloud = textKind === "poem" ? `Read the poem aloud twice — first for the feeling, then slowly for meaning. Students follow, then read a stanza each in pairs. Ask what picture each stanza paints in their mind.` : `Read the ${teachP > 1 ? `section for this period` : "text"} aloud with expression for the first paragraph, then let students continue in pairs or in roles. Stop at two points to ask: what do you think will happen next, and why?`;
          b.teacher_does = ["Model reading aloud for the first paragraph", "Stop twice to ask: what do you think will happen next?", "Write new words on the board as they appear"];
          b.students_do = ["Follow the text and read in turn", "Underline unfamiliar words", "Note the main event of each part"];
          b.discussion_questions = K.discuss.slice(0, 1);
        } else {
          const act = acts[p % Math.max(1, acts.length)] || activityFallback(ctx.kind, t0, terms);
          b.title = consolidation ? "Group challenge" : `Activity: explore ${t0.toLowerCase()}`;
          b.say_aloud = act;
          b.teacher_does = ["Give clear, numbered instructions and a time limit", "Circulate and listen; note good ideas and misconceptions", "Pick two groups to share"];
          b.students_do = ["Work in pairs or groups of four with assigned roles (reader, writer, checker, speaker)", "Record observations or answers", "Share one finding with the class"];
          b.discussion_questions = K.discuss.slice(p, p + 1);
        }
        b.check = { technique: CFU[(p + 2) % CFU.length], question: "What did you notice? What surprised you?" };
        b.differentiation = { support: "Give a partly filled recording table and pair with a stronger reader.", extension: "Ask the group to explain why the pattern or result happens, not just what happens." };
      } else if (role === "teach") {
        const fig = K.figures[p % Math.max(1, K.figures.length)] || null;
        const ex = ctx.kind === "math" || approachKey === "gradual" ? takeEx() : null;
        const ideaText = ideas.length ? ideas : consolidation ? K.ideas.slice(0, 4) : [];
        b.title = consolidation ? "Pull the ideas together" : genre ? `Discuss and understand${teachP > 1 ? ` — part ${p + 1}` : ""}` : approachKey === "gradual" ? `Teacher models: ${t0.toLowerCase()}` : `Explain: ${t0.toLowerCase()}`;
        const vText = vocab.map((v) => def({ term: v.term, def: v.meaning }));
        b.say_aloud = [vText.length ? `Key words: ${vText.join(" ")}` : "", ideaText.length ? `Key ideas: ${ideaText.map((x) => x.replace(/\.?$/, ".")).join(" ")}` : "", ex ? `Then think aloud through the worked example, saying why you do each step, not only what you do.` : ""].filter(Boolean).join(" ") || `Explain ${t0} using the textbook section, one idea at a time, checking understanding after each idea.`;
        b.board_work = [`Title: ${focus}`, ...vocab.map((v) => `${v.term} = ${v.meaning}`), ...ideaText.slice(0, 4).map((x) => `• ${x}`), fig ? `Draw and label: ${fig.caption}` : ""].filter(Boolean).join("\n");
        if (fig) b.figure = { svg: fig.svg, caption: fig.caption };
        if (ex) b.worked_examples.push(ex);
        b.analogy = real[p % Math.max(1, real.length)] || realLifeFallback(ctx.kind, t0);
        b.teacher_does = ["Explain one idea at a time and write it on the board", fig ? `Draw the ${fig.caption.toLowerCase()} step by step and label it` : "Use the textbook example or picture", ex ? "Model the worked example aloud" : "Ask a check question after each idea"];
        b.students_do = ["Copy the board summary in the notebook", "Answer the check questions", "Ask about anything unclear"];
        b.discussion_questions = K.discuss.slice(p + 1, p + 2);
        b.check = { technique: CFU[(p + 1) % CFU.length], ...(() => { const q = takeQ(1, ["mcq", "tf", "fill"])[0]; return q ? { question: q.question, options: q.options, answer: q.answer } : { question: "Explain today's key idea to your partner in one sentence." }; })() };
        b.differentiation = { support: vocab.length ? `Give a vocabulary card: ${vocab.slice(0, 3).map((v) => `${v.term} — ${v.meaning}`).join("; ")}.` : "Use a picture or concrete example before the abstract idea.", extension: K.misconceptions[p] ? `Ask: "Why is this wrong — ${K.misconceptions[p].wrong}?"` : "Ask students to make up their own example and explain it." };
      } else if (role === "guided") {
        const ex = takeEx();
        b.title = "Solve together";
        b.say_aloud = ex ? `"Let's do this one together. You tell me each step." Take each step from a different student and write it on the board.` : `Work through a textbook question together, taking each step from a different student.`;
        if (ex) b.worked_examples.push(ex);
        b.practice = takeQ(1, longer);
        b.teacher_does = ["Ask students for each step", "Ask 'how do you know?' after each step", "Point out the common mistake as it comes up"];
        b.students_do = ["Suggest the next step", "Solve the second example in pairs", "Compare with the board"];
        b.check = { technique: CFU[(p + 3) % CFU.length], question: "Which step is the easiest to get wrong, and why?" };
        b.differentiation = { support: "Give a step frame with the first line done.", extension: "Change one number or condition and ask what changes in the answer." };
      } else if (role === "practice" || role === "apply") {
        const ex = role === "apply" && (ctx.kind === "math") ? takeEx() : null;
        const n = level === "support" ? 3 : level === "stretch" ? 4 : 4;
        b.title = role === "apply" ? (consolidation ? "Apply to new problems" : "Apply and connect") : approachKey === "reading" ? "Vocabulary and language practice" : "Independent practice";
        b.practice = takeQ(n, role === "practice" ? [...quick, "short"] : longer);
        if (ex) b.worked_examples.push(ex);
        b.say_aloud = role === "apply" ? clean(`Set the application questions. ${real[p + 1] ? `Connect it: ${real[p + 1]}` : ""} Students work in pairs first, then on their own.`) : `Students answer the questions on their own in the notebook. Circulate, mark as you go, and stop the class if the same mistake shows up three times.`;
        b.analogy = role === "apply" ? (real[(p + 1) % Math.max(1, real.length)] || realLifeFallback(ctx.kind, t0)) : "";
        b.teacher_does = ["Display the questions", "Circulate and mark live", "Note students who need a re-teach"];
        b.students_do = ["Answer in the notebook, showing working", "Check answers with a partner", "Correct mistakes in a different colour"];
        b.discussion_questions = K.discuss.slice(p + 2, p + 3);
        b.check = { technique: CFU[(p + 4) % CFU.length], question: "Swap books and check one answer with the marking points." };
        const hard = K.pool.find((x) => x.difficulty === "hard");
        b.differentiation = { support: "Start with the first two questions only; use the board example as a model.", extension: hard ? `Challenge: ${hard.text}` : "Write and solve a harder question of your own." };
      } else if (role === "check") {
        const exit = takeQ(level === "support" ? 2 : 3, quick);
        b.title = isLast ? "Exit ticket and lesson summary" : "Exit ticket";
        b.practice = exit;
        b.say_aloud = `"On a slip of paper, answer these ${exit.length} questions on your own." Collect the slips at the door.${isFirst && P > 1 ? " Use them to plan the recall at the start of next period." : ""} ${isLast && K.notes?.hook ? `Return to the opening question: "${K.notes.hook}"` : ""}`.trim();
        b.board_work = `Summary:\n${(ideas.length ? ideas : K.ideas).slice(0, 4).map((x) => `• ${x}`).join("\n")}`;
        b.teacher_does = ["Collect exit slips", "Sort them: got it / nearly / not yet", "Plan the next starter from the 'not yet' pile"];
        b.students_do = ["Answer on their own", "Rate their confidence 1–3", "Note the homework"];
        b.check = { technique: "Exit slips sorted into three piles", question: "What is one thing you learnt today and one question you still have?" };
        b.differentiation = { support: "Read the questions aloud for students who need it.", extension: "Add: explain why one of the wrong options is wrong." };
        prevExit = exit;
      }
      periodBlocks.push(b);
    });
    blocks.push(...periodBlocks);
    periods.push({ n: p + 1, focus, topics: focusTopics, minutes: M, objective: ideas[0] || (vocab[0] ? def({ term: vocab[0].term, def: vocab[0].meaning }) : `Understand and apply ${focus}`) });
  }

  // Objectives and success criteria from the topics, terms and level.
  const objectives = [], criteria = [];
  const topicVerb = { support: "Describe", core: "Explain", stretch: "Analyse" }[level];
  const topicTail = { support: "with the help of examples", core: "and apply it to examples", stretch: "and apply it to unfamiliar situations" }[level];
  const termList = terms.slice(0, 4).map((t) => t.replace(/^(a|an|the)\s/i, ""));
  if (genre) {
    objectives.push(`Read the ${textKind} "${ch.title}" with understanding and identify the main ${textKind === "poem" ? "ideas and images" : "events and characters"}.`);
    objectives.push(`${topicVerb} the theme and message of the ${textKind}${level === "stretch" ? ", supporting every point with evidence from the text" : ""}.`);
    objectives.push(`Answer extract-based and short-answer questions on the ${textKind} in complete sentences.`);
    objectives.push(`Use new words and expressions from the ${textKind} in sentences of their own.`);
    criteria.push(`I can retell the ${textKind === "poem" ? "poem's main idea" : "story in order"} in my own words.`, `I can explain the message of the ${textKind} with one example from the text.`, "I can answer a comprehension question in full sentences.", "I can use two new words from the lesson correctly.");
  } else {
    if (termList.length) objectives.push(`Define and correctly use the key terms: ${termList.join(", ")}.`);
    for (const t of topics.slice(0, 3)) objectives.push(`${topicVerb} ${t.toLowerCase()} ${topicTail}.`);
    objectives.push(ctx.kind === "math" ? `Solve ${level === "stretch" ? "multi-step and word problems" : "problems"} on ${ch.title.toLowerCase()}, showing every step and checking the answer.` : `Answer board-style questions on ${ch.title} using the key terms${level === "stretch" ? " and link the ideas to real situations" : ""}.`);
    if (termList.length) criteria.push(`I can say what ${termList.slice(0, 3).join(", ")} mean${termList.length === 1 ? "s" : ""}.`);
    for (const t of topics.slice(0, 3)) criteria.push(`I can explain ${t.toLowerCase()} and give an example.`);
    criteria.push(ctx.kind === "math" ? "I can solve a new question on my own and check my answer." : "I can answer a short question in full sentences using the key words.");
  }
  if (K.misconceptions[0]) criteria.push(`I can spot and correct this mistake: ${K.misconceptions[0].wrong.replace(/^Saying: /, "")}`);

  const hwItems = takeQ(level === "support" ? 4 : 5, null);
  const hwMinutes = Math.min(45, Math.max(15, hwItems.length * 6));
  const realLife = (real.length ? real : [realLifeFallback(ctx.kind, topics[0] || ch.title)]).slice(0, 3);
  const materials = [...KIND_MATERIALS[kindKey], ...(K.figures.length ? [`Chart: ${K.figures[0].caption}`] : []), "Slides from this plan for the smart board", "Exit slips (one per student)"];

  return {
    version: 2,
    title: `${ch.title}${topics.length && topics[0] !== ch.title ? ` — ${topics.slice(0, 3).join(", ")}` : ""}`,
    board: ctx.boardName || ctx.board, grade: ctx.grade, subject: ctx.subject, chapter: ch.title, chapter_id: ch.id, chapter_order: ch.order || null,
    subtopics: topics, academic_year: opts.school_year || "2026-27",
    level, level_label: LEVELS[level].label, approach: approachKey, approach_label: approach.label,
    periods_count: P, period_minutes: M, periods,
    learning_objectives: objectives, success_criteria: criteria,
    prior_knowledge: [opts.prevChapter ? `Previous chapter: ${opts.prevChapter}` : null, ...(K.vocab.slice(0, 2).map((v) => `Everyday idea of "${v.term.replace(/^(a|an|the)\s/i, "")}"`))].filter(Boolean),
    key_vocabulary: K.vocab,
    key_ideas: K.ideas.slice(0, 10),
    materials_required: materials,
    blocks, total_minutes: P * M,
    worked_examples_bank: exQueue.slice(0, 3),
    misconceptions: K.misconceptions.map((m) => `${m.wrong} → ${m.fix}`),
    real_life: realLife,
    figures: K.figures.map((f) => ({ svg: f.svg, caption: f.caption })),
    homework: { task: `Answer the ${hwItems.length} questions below in your notebook, showing your working. ${ctx.kind === "math" ? "Check each answer by substituting or estimating." : "Use the key words from the lesson in your answers."}`, estimated_minutes: hwMinutes, format: "Notebook", items: hwItems },
    assessment_for_learning: {
      strategy: `Check understanding at the end of every stage (${CFU.slice(0, 3).map((c) => c.split(" — ")[0]).join(", ")}); collect exit slips each period and start the next period with a recall of what was missed.`,
      exit_ticket: (prevExit.length ? prevExit : hwItems.slice(0, 2)).map((q) => q.question),
      exit_answers: (prevExit.length ? prevExit : hwItems.slice(0, 2)).map((q) => q.answer),
    },
    board_summary: (K.ideas.length ? K.ideas : K.vocab.map((v) => def({ term: v.term, def: v.meaning }))).slice(0, 6),
    sources: [...new Set(K.pool.map((x) => x.origin).filter(Boolean))].slice(0, 8),
    generation: {
      engine: "LearnX lesson composer", mode: `${approach.label} · ${LEVELS[level].label}`,
      note: `Built from the ${ctx.boardName || ctx.board} ${ctx.grade} ${ctx.subject} syllabus for this chapter: its topics, the platform's concept notes${K.notes ? " and maths teaching notes" : ""}, worked examples and questions with answers from the question registry. Review and adapt it for your class before teaching.`,
      generated_at: new Date().toISOString(),
      provenance: { source: chapterRef, board_integrity: "Chapter taken from the selected board's syllabus" },
    },
  };
}

/* ---------------- slides for the smart board ---------------- */
export function buildDeck(c, { size = "standard", school = "" } = {}) {
  const S = [];
  const notes = (...x) => x.filter(Boolean).join("\n\n");
  const blocks = c.blocks || [];
  const say = (role) => blocks.filter((b) => b.role === role).map((b) => b.say_aloud).filter(Boolean)[0] || "";
  S.push({ layout: "title", title: c.chapter, subtitle: c.subtopics?.join(" · ") || "", meta: `${c.grade} · ${c.subject} · ${c.board}`, school, notes: notes(`Lesson: ${c.title}.`, `${c.periods_count || 1} period(s) of ${c.period_minutes || c.total_minutes} minutes.`) });
  S.push({ layout: "bullets", kicker: "Today", title: "Learning objectives", bullets: c.learning_objectives.slice(0, 5), notes: "Read the objectives aloud. Ask a student to say them back in their own words." });
  const hookB = blocks.find((b) => b.role === "starter");
  if (hookB?.discussion_questions?.[0]) S.push({ layout: "question", kicker: "Let's think", title: hookB.discussion_questions[0].question, notes: notes(hookB.say_aloud, `Expected: ${hookB.discussion_questions[0].expected}`) });
  if (c.key_vocabulary?.length) {
    for (let i = 0; i < Math.min(c.key_vocabulary.length, size === "compact" ? 4 : 8); i += 4) S.push({ layout: "vocab", kicker: "Key words", title: i ? "Key words (continued)" : "Key words", rows: c.key_vocabulary.slice(i, i + 4), notes: "Say each word, have the class repeat it, then give an example." });
  }
  const ideas = c.key_ideas?.length ? c.key_ideas : c.board_summary || [];
  const perSlide = 3, maxIdeaSlides = size === "compact" ? 1 : size === "detailed" ? 4 : 2;
  const figs = [...(c.figures || [])];
  for (let i = 0, k = 0; i < ideas.length && k < maxIdeaSlides; i += perSlide, k++) {
    const fig = figs.shift();
    S.push({ layout: fig ? "figure" : "bullets", kicker: "Key ideas", title: k ? `Key ideas (${k + 1})` : `Key ideas — ${c.chapter}`, bullets: ideas.slice(i, i + perSlide), figure: fig || null, notes: notes(say("teach"), fig ? `Draw and label the ${fig.caption} on the board as you explain.` : "") });
  }
  for (const f of figs.slice(0, size === "compact" ? 0 : 1)) S.push({ layout: "figure", kicker: "Diagram", title: f.caption, bullets: [], figure: f, notes: "Ask students to label each part before revealing the labels." });
  const exs = blocks.flatMap((b) => b.worked_examples || []).slice(0, size === "compact" ? 1 : size === "detailed" ? 4 : 2);
  for (const e of exs) S.push({ layout: "example", kicker: e.model ? "Model answer" : "Worked example", title: e.question, steps: e.steps, answer: e.answer, figure: e.svg ? { svg: e.svg, caption: "" } : null, notes: "Reveal one step at a time. Ask the class for the next step before showing it." });
  const act = blocks.find((b) => b.role === "activity" || b.role === "reading");
  if (act && size !== "compact") S.push({ layout: "activity", kicker: "Activity", title: act.title, body: act.say_aloud, bullets: act.students_do, minutes: act.duration_minutes, notes: notes(...act.teacher_does) });
  const tryQs = blocks.filter((b) => b.role === "practice" || b.role === "apply" || b.role === "guided").flatMap((b) => b.practice || []).slice(0, size === "detailed" ? 8 : 4);
  for (let i = 0; i < tryQs.length; i += 2) S.push({ layout: "questions", kicker: "Your turn", title: "Try these", questions: tryQs.slice(i, i + 2), notes: `Answers: ${tryQs.slice(i, i + 2).map((q, j) => `Q${i + j + 1}: ${q.answer}`).join(" | ")}` });
  if (c.real_life?.length && size !== "compact") S.push({ layout: "bullets", kicker: "In real life", title: "Where do we see this?", bullets: c.real_life.slice(0, 3), notes: "Ask students to add one example of their own." });
  if (c.misconceptions?.length) S.push({ layout: "mistakes", kicker: "Watch out", title: "Common mistakes", rows: c.misconceptions.slice(0, 3).map((m) => { const [w, f] = m.split(" → "); return { wrong: w, fix: f || "" }; }), notes: "Show the wrong version first and ask: what is wrong here?" });
  const exitB = [...blocks].reverse().find((b) => b.role === "check");
  if (exitB?.practice?.length) S.push({ layout: "questions", kicker: "Exit ticket", title: "Before you leave", questions: exitB.practice.slice(0, 3), notes: `Answers: ${exitB.practice.slice(0, 3).map((q, j) => `${j + 1}) ${q.answer}`).join(" | ")}` });
  S.push({ layout: "bullets", kicker: "Summary", title: "What we learnt today", bullets: (c.board_summary || []).slice(0, 5), notes: "Ask students to rate their confidence with each point: 1, 2 or 3 fingers." });
  if (c.homework?.task) S.push({ layout: "homework", kicker: "Homework", title: "Homework", body: c.homework.task, questions: (c.homework.items || []).slice(0, 4), minutes: c.homework.estimated_minutes, notes: "Read the homework aloud and check everyone has noted it." });
  return S.map((s, i) => ({ ...s, n: i + 1 }));
}

/* ---------------- conversions: questions for a paper, worksheet, assessment or homework ---------------- */
/** mix: [{ type, n, marks }]. Prefers questions on the plan's topics, at the plan's level, from board
 *  sources; the rest is shuffled so each conversion gives a fresh selection. */
export function pickForPlan(ch, ctx, content, mix) {
  let pool = [];
  try { pool = poolForChapter(ch, ctx, [...new Set(mix.map((m) => m.type))], 8); } catch { pool = []; }
  pool = pool.filter((x) => x.text && !x.needsReview && (x.answer || x.type === "match" || x.type === "case"));
  const want = LEVELS[content.level || "core"]?.diffs || LEVELS.core.diffs;
  const topics = (content.subtopics || []).join(" ");
  const R = rng(seedOf(Date.now(), ch.id));
  const score = (x) => (want.includes(x.difficulty) ? 2 : 0) + Math.min(2, overlap(x.text, topics)) + (/Previous|Sample|Specimen|Exemplar|NCERT|Textbook/i.test(x.origin || "") ? 1 : 0) + R();
  const used = new Set(), items = [], missing = [];
  for (const m of mix) {
    const cands = pool.filter((x) => x.type === m.type && !used.has(x.sig)).map((x) => [score(x), x]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    const got = cands.slice(0, m.n);
    for (const x of got) { used.add(x.sig); items.push({ ...x, marks: m.marks }); }
    if (got.length < m.n) missing.push({ type: m.type, wanted: m.n, got: got.length });
  }
  return { items, missing };
}
