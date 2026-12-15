// Paper Studio — parses the concept libraries into { key, title, tags[], level, facts[], stmts[], qs[], longs[], diagrams[], passage }.
import foundation from "./ps-content-foundation.js";
import science from "./ps-content-science.js";
import sst from "./ps-content-sst.js";
import english from "./ps-content-english.js";

// Grade range each concept family is written for (Nursery = -2, LKG = -1, UKG = 0).
const LEVELS = { kg: [-2, 2], evs: [1, 5], sci: [6, 8], sci9: [8, 10], sci10: [9, 11], phy11: [11, 12], chem11: [11, 12], bio11: [11, 12], phy12: [11, 12], chem12: [11, 12], bio12: [11, 12], geo: [5, 10], hist: [5, 10], civ: [5, 10], eco: [6, 12], com: [11, 12], cs: [3, 12], eng: [2, 12], eng9: [8, 10], eng10: [9, 11], eng11: [10, 12], eng12: [11, 12] };
const KINDS = { kg: "evs", evs: "evs", sci: "sci", sci9: "sci", sci10: "sci", phy11: "sci", chem11: "sci", bio11: "sci", phy12: "sci", chem12: "sci", bio12: "sci", geo: "sst", hist: "sst", civ: "sst", eco: "sst", com: "com", cs: "cs", eng: "lang", eng9: "lang", eng10: "lang", eng11: "lang", eng12: "lang" };

function parse(src) {
  const out = [];
  let c = null;
  for (const raw of src.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("# ")) {
      const [key, title, tags] = line.slice(2).split("|").map((s) => s.trim());
      const fam = key.split(".")[0];
      c = { key, title, tags: (tags || "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean), level: LEVELS[fam] || [1, 12], kind: KINDS[fam] || "gen", facts: [], stmts: [], qs: [], longs: [], diagrams: [], passage: null };
      out.push(c);
      continue;
    }
    if (!c) continue;
    const tag = line[0], body = line.slice(2).trim();
    if (tag === "F") { const [term, def] = body.split("|").map((s) => s.trim()); if (term && def) c.facts.push({ term, def }); }
    else if (tag === "S") {
      const m = body.match(/^(.*)\[([^\]]+)\](.*)$/);
      if (m) { const opts = m[2].split("|").map((s) => s.trim()); c.stmts.push({ pre: m[1], post: m[3], correct: opts[0], wrong: opts.slice(1) }); }
    } else if (tag === "Q" || tag === "L") {
      const [q, pts] = body.split(" | ");
      const item = { q: q.trim(), points: (pts || "").split(";").map((s) => s.trim()).filter(Boolean) };
      (tag === "Q" ? c.qs : c.longs).push(item);
    } else if (tag === "D") c.diagrams.push(body);
    else if (tag === "P") c.passage = body;
  }
  return out;
}

export const CONCEPTS = [...parse(foundation), ...parse(science), ...parse(sst), ...parse(english)];
export const CONCEPT_MAP = Object.fromEntries(CONCEPTS.map((c) => [c.key, c]));
export const conceptsFor = (keys) => (keys || []).map((k) => CONCEPT_MAP[k]).filter(Boolean);
