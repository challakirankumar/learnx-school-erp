// Paper Studio — boards, grades, subjects and chapters.
// • CBSE: the NCERT catalogue in ps-syllabus-data.js (Nursery – Grade 12).
// • CISCE, Cambridge, Karnataka, American and the African boards: the verified syllabus registry
//   already in the database (studio_syllabus_nodes), for the grades it covers.
// • Any grade a board's registry does not cover, and "School's own syllabus": a core outline taken
//   from the grade-level catalogue, clearly labelled, which the exam cell can edit for its school.
// Every chapter is linked to concept libraries (@) and question generators (!); registry chapters
// are linked by matching their titles and topics against concept tags and generator keywords.
import crypto from "node:crypto";
import data from "./ps-syllabus-data.js";
import { CONCEPTS } from "./ps-concepts.js";
import { q, q1, run } from "./db.js";

const h = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 10);
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

/* ---------------- grade levels ---------------- */
export const CORE_GRADES = ["Nursery", "LKG", "UKG", ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)];
export function gradeLevel(name) {
  const n = String(name || "").trim();
  if (/^nursery|pre-?kg|playgroup/i.test(n)) return -2;
  if (/^lkg|kg ?1|pp ?1/i.test(n)) return -1;
  if (/^ukg|kg ?2|pp ?2/i.test(n)) return 0;
  let m = n.match(/^(?:grade|class|year|std\.?)\s*(\d+)/i); if (m) return +m[1];
  m = n.match(/^form\s*(\d)/i); if (m) return 8 + +m[1];      // Kenya 8-4-4 Form 1 ≈ Grade 9
  m = n.match(/^s\s*(\d)/i); if (m) return 7 + +m[1];          // Uganda S1 ≈ Grade 8
  m = n.match(/^jss\s*(\d)/i); if (m) return 6 + +m[1];        // Nigeria JSS1 ≈ Grade 7
  m = n.match(/^sss\s*(\d)/i); if (m) return 9 + +m[1];        // Nigeria SSS1 ≈ Grade 10
  m = n.match(/^b\s*(\d)/i); if (m) return +m[1];              // Ghana B6 ≈ Grade 6
  m = n.match(/^shs\s*(\d)/i); if (m) return 9 + +m[1];
  m = n.match(/^p\s*(\d)/i); if (m) return +m[1];
  m = n.match(/(\d+)/); return m ? +m[1] : 6;
}
export const band = (lvl) => (lvl <= 0 ? "kg" : lvl <= 2 ? "lower" : lvl <= 5 ? "primary" : lvl <= 8 ? "middle" : lvl <= 10 ? "secondary" : "senior");

/* ---------------- generator metadata: grade range + keywords for registry matching ---------------- */
const GM = (lo, hi, kind, keys) => ({ lo, hi, kind, keys: keys.split(",").map((s) => s.trim()) });
export const GEN_META = {
  count: GM(-2, 1, "math", "counting,count,numbers 1"), more_less: GM(-2, 1, "math", "more and less,compare"), before_after: GM(-2, 2, "math", "before,after,between,number names"), missing_seq: GM(-2, 6, "math", "pattern,sequence,skip count"),
  compare_sign: GM(-1, 4, "math", "compar,greater,smaller,ordering"), add_pictures: GM(-1, 1, "math", "addition"), add: GM(0, 4, "math", "addition,add"), sub: GM(0, 4, "math", "subtraction,subtract"),
  word_add_sub: GM(1, 4, "math", "addition,subtraction,word problem"), place_value: GM(1, 7, "math", "place value,numbers up to,large numbers,number sense,whole numbers"), expanded: GM(1, 5, "math", "expanded form,place value"),
  mult_table: GM(2, 4, "math", "multiplication,tables"), mult: GM(2, 6, "math", "multiplication,multiply"), divide: GM(2, 6, "math", "division,divide"), word_mult_div: GM(3, 6, "math", "multiplication,division"),
  even_odd: GM(1, 5, "math", "even,odd"), shape_name: GM(-2, 3, "math", "shapes,shape"), shape_sides: GM(0, 5, "math", "shapes,polygon,geometry"), clock_read: GM(0, 5, "math", "time,clock"), money: GM(0, 5, "math", "money,coins"),
  fraction_shaded: GM(2, 6, "math", "fraction"), measure_convert: GM(2, 6, "math", "measurement,length,mass,capacity,units"), perimeter_rect: GM(3, 7, "math", "perimeter"), area_grid: GM(3, 6, "math", "area"), area_rect: GM(4, 8, "math", "area,mensuration"),
  bar_graph_read: GM(1, 8, "math", "data,graph,pictograph,statistics"), roman: GM(3, 7, "math", "roman"), factors: GM(4, 8, "math", "factor,multiple,prime,divisib"), hcf_lcm: GM(4, 10, "math", "hcf,lcm,common factor,real numbers"),
  integers: GM(6, 8, "math", "integer,negative numbers,directed numbers"), fraction_ops: GM(5, 8, "math", "fraction,rational numbers"), decimals: GM(5, 8, "math", "decimal"), percent: GM(6, 9, "math", "percent,comparing quantities"),
  ratio: GM(6, 9, "math", "ratio,proportion"), profit_loss: GM(7, 9, "math", "profit,loss,discount,commercial"), simple_interest: GM(7, 9, "math", "interest,banking"), compound_interest: GM(8, 10, "math", "compound interest,growth and decay,banking"),
  linear_eq: GM(7, 10, "math", "linear equation,simple equation,inequation,equations"), algebra_eval: GM(6, 9, "math", "algebra,expression"), exponents: GM(7, 9, "math", "exponent,power,indices"), squares_roots: GM(7, 9, "math", "square,cube,root,surd"),
  angles_pair: GM(5, 9, "math", "angle,lines,parallel,transversal,quadrilateral"), triangle_angle: GM(6, 9, "math", "triangle,congruen"), pythagoras: GM(7, 10, "math", "pythagoras,right triangle,similar"), circle_measure: GM(7, 10, "math", "circle,circumference,sector,arc"),
  volume_cuboid: GM(5, 9, "math", "volume,cuboid,mensuration,surface area"), volume_cylinder: GM(8, 10, "math", "cylinder,volume,mensuration,solids"), mean_median: GM(5, 12, "math", "mean,median,mode,statistics,data,average,central tendency"), probability: GM(7, 12, "math", "probability,chance"),
  coordinates: GM(6, 9, "math", "coordinate,cartesian,graph"), identity: GM(7, 9, "math", "identit,factoris,polynomial"), quadratic_roots: GM(9, 11, "math", "quadratic"), linear_pair: GM(9, 10, "math", "simultaneous,pair of linear,systems of equations"),
  ap_nth: GM(9, 11, "math", "arithmetic progression,progression,sequence"), distance: GM(9, 12, "math", "distance,coordinate geometry,straight line,vector"), section_mid: GM(9, 10, "math", "section formula,midpoint,coordinate geometry"),
  trig_values: GM(9, 12, "math", "trigonometr"), trig_expr: GM(9, 11, "math", "trigonometr,identit"), heights: GM(10, 10, "math", "heights and distances,applications of trigonometry"), surface_volume: GM(9, 10, "math", "surface area,volume,cone,sphere,solids"),
  herons: GM(9, 9, "math", "heron,area of triangle"), polynomial_zero: GM(9, 10, "math", "polynomial,remainder,factor theorem"), real_numbers: GM(9, 10, "math", "real number,irrational,rational number,number system"),
  derivative: GM(11, 12, "math", "derivative,differentia,calculus,rate of change"), integral: GM(12, 12, "math", "integra"), limit: GM(11, 12, "math", "limit"), matrix_det: GM(10, 12, "math", "matri,determinant"), sets: GM(11, 12, "math", "sets,venn,relations"),
  perm_comb: GM(11, 12, "math", "permutation,combination,binomial,counting"), gp: GM(10, 12, "math", "geometric progression,series"), slope: GM(10, 12, "math", "slope,gradient,straight line,linear function"), complex_mod: GM(11, 12, "math", "complex number"),
  speed: GM(6, 11, "sci", "speed,motion,velocity"), kinematics: GM(9, 11, "sci", "motion,acceleration,kinematics,equations of motion"), force: GM(8, 11, "sci", "force,laws of motion,newton,momentum"), work_power: GM(9, 11, "sci", "work,power,energy"),
  energy: GM(9, 11, "sci", "energy,work"), ohm: GM(10, 12, "sci", "electricity,current,ohm,resistance,circuit"), resistors: GM(10, 12, "sci", "resistance,series,parallel,electricity,circuit"), elec_power: GM(10, 12, "sci", "electric power,electricity,energy"),
  density: GM(8, 10, "sci", "density,matter,floatation"), pressure: GM(8, 11, "sci", "pressure,fluids"), lens_mirror: GM(10, 12, "sci", "lens,mirror,light,refraction,optics"), wave: GM(9, 11, "sci", "wave,sound"), heat: GM(9, 11, "sci", "heat,thermal,calorimetry,specific heat"),
  moles: GM(9, 11, "sci", "mole,stoichiometry,atoms and molecules"), molar_mass: GM(9, 11, "sci", "molar mass,mole,molecular mass,language of chemistry"), ph: GM(10, 12, "sci", "ph,acids,bases"),
  acc_equation: GM(11, 12, "com", "accounting equation,theory base,recording,introduction to accounting"), depreciation_slm: GM(11, 12, "com", "depreciation"), depreciation_wdv: GM(11, 12, "com", "depreciation"), goodwill_avg: GM(12, 12, "com", "goodwill,admission,retirement,profit-sharing"), interest_capital: GM(12, 12, "com", "partnership,interest on capital,fundamentals"), profit_share: GM(11, 12, "com", "partnership,profit-sharing,admission,dissolution"),
  letter_next: GM(-2, 1, "lang", "alphabet,letters"), letter_case: GM(-2, 1, "lang", "capital,small letters"), first_letter: GM(-2, 1, "lang", "phonics,sounds"), missing_letter: GM(-2, 2, "lang", "spelling,words"),
  opposites: GM(-1, 6, "lang", "opposite,antonym,vocabulary"), plurals: GM(0, 4, "lang", "plural,singular,nouns"), gender: GM(1, 5, "lang", "gender,nouns"), rhyming: GM(-1, 3, "lang", "rhym"), articles: GM(0, 5, "lang", "article,determiner"),
  synonyms: GM(2, 9, "lang", "synonym,vocabulary,word power"), past_tense: GM(1, 5, "lang", "past tense,verbs,tense"), find_noun: GM(0, 5, "lang", "noun,naming"), find_verb: GM(0, 5, "lang", "verb,action"), find_adj: GM(1, 6, "lang", "adjective,describing"),
  prepositions: GM(2, 10, "lang", "preposition,grammar"), conjunctions: GM(3, 10, "lang", "conjunction,connector,grammar"), pronouns: GM(1, 6, "lang", "pronoun"), sva: GM(4, 10, "lang", "agreement,concord,grammar"), tenses: GM(4, 10, "lang", "tense,grammar"),
  collective: GM(3, 7, "lang", "collective noun,nouns"), degrees: GM(3, 7, "lang", "degree,comparison,adjective"), voice: GM(6, 12, "lang", "voice,passive,grammar"), speech: GM(7, 12, "lang", "reported speech,narration,indirect speech,grammar"),
  one_word: GM(5, 10, "lang", "one-word,vocabulary,word power"), homophones: GM(3, 8, "lang", "homophone,vocabulary"), jumbled: GM(0, 4, "lang", "sentence,word order"), punctuation: GM(1, 6, "lang", "punctuation"),
  hi_vilom: GM(1, 10, "hindi", "विलोम"), hi_vachan: GM(1, 8, "hindi", "वचन"), hi_ling: GM(1, 8, "hindi", "लिंग"), hi_paryay: GM(3, 10, "hindi", "पर्यायवाची"), hi_varna: GM(-1, 2, "hindi", "वर्णमाला,व्यंजन"), hi_svar: GM(-1, 2, "hindi", "स्वर"), hi_sangya: GM(1, 8, "hindi", "संज्ञा"), hi_kriya: GM(2, 8, "hindi", "क्रिया"),
};

/* ---------------- subject kind ---------------- */
export function subjectKind(name) {
  const n = String(name || "").toLowerCase();
  if (/math|numeracy/.test(n)) return "math";
  if (/hindi|हिन्दी/.test(n)) return "hindi";
  if (/physics|chemistry|biology|science|scientific|nature|natural sciences|basic science/.test(n)) return "sci";
  if (/evs|environment|general awareness|world around/.test(n)) return "evs";
  if (/social|history|geograph|civic|political|government|life orientation/.test(n)) return "sst";
  if (/account|business|commerce|economic|entrepreneur|management/.test(n)) return "com";
  if (/computer|ict|computing|information technology|technolog/.test(n)) return "cs";
  if (/english|literacy|language|french|german|kiswahili|kannada|arabic|mandarin|afrikaans|spanish/.test(n)) return "lang";
  return "gen";
}
const isEnglish = (name) => /english|literacy/i.test(name);

/* ---------------- CBSE catalogue ---------------- */
function parseCatalogue(src) {
  const grades = {};
  let g = null, s = null;
  for (const raw of src.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("== ")) { g = line.slice(3).trim(); grades[g] = []; s = null; continue; }
    if (line.startsWith("## ")) {
      const [name, kind, source, status] = line.slice(3).split("|").map((x) => x.trim());
      s = { name, kind, source, status: status || "toc", chapters: [] };
      grades[g].push(s);
      continue;
    }
    if (!s) continue;
    const [head, tps] = line.split(" : ");
    const mC = head.match(/@([\w.,]+)/), mG = head.match(/!([\w,]+)/);
    const title = head.replace(/@[\w.,]+/, "").replace(/![\w,]+/, "").trim();
    s.chapters.push({ title, topics: (tps || "").split(";").map((t) => t.trim()).filter(Boolean), concepts: mC ? mC[1].split(",") : [], gens: mG ? mG[1].split(",") : [] });
  }
  return grades;
}
export const CATALOGUE = parseCatalogue(data);

/* ---------------- boards ---------------- */
const REGISTRY_BOARDS = { 101: "CISCE", 102: "CAMBRIDGE", 104: "KARNATAKA", 105: "AMERICAN" };
const BOARD_META = {
  CBSE: { name: "CBSE", full: "Central Board of Secondary Education (NCERT textbooks)", region: "India", exam: "AISSE (Class X) · AISSCE (Class XII)" },
  CISCE: { name: "ICSE / ISC", full: "Council for the Indian School Certificate Examinations", region: "India", exam: "ICSE (Class X) · ISC (Class XII)" },
  KARNATAKA: { name: "Karnataka State", full: "Karnataka School Examination & Assessment Board (KTBS textbooks)", region: "India", exam: "SSLC · PUC" },
  CAMBRIDGE: { name: "Cambridge", full: "Cambridge International (Primary, Lower Secondary, IGCSE, AS & A Level)", region: "International", exam: "Checkpoint · IGCSE · A Level" },
  AMERICAN: { name: "American (CCSS / NGSS)", full: "Common Core State Standards + Next Generation Science Standards", region: "International", exam: "School assessments · SAT / AP" },
  SCHOOL: { name: "School's own syllabus", full: "A syllabus your exam cell maintains — start from a grade-level outline and edit the chapters", region: "Any", exam: "School examinations" },
};

let _boards = null;
export function listBoards() {
  if (_boards) return _boards;
  const boards = [];
  boards.push({ code: "CBSE", ...BOARD_META.CBSE, grades: CORE_GRADES.map((g) => ({ name: g, level: gradeLevel(g), source: "catalogue" })) });
  for (const [id, code] of Object.entries(REGISTRY_BOARDS)) {
    const reg = registryGrades(+id);
    boards.push({ code, studioBoardId: +id, ...BOARD_META[code], grades: CORE_GRADES.map((g) => ({ name: g, level: gradeLevel(g), source: reg.find((r) => r.name === g) ? "registry" : "outline", registryGradeId: reg.find((r) => r.name === g)?.id })) });
  }
  // African boards: only the grades their registry covers (their grade names differ).
  let african = [];
  try { african = q("SELECT id, code, name, hint FROM studio_boards WHERE id BETWEEN 201 AND 211 ORDER BY order_no"); } catch {}
  for (const b of african) {
    const reg = registryGrades(b.id);
    if (!reg.length) continue;
    const country = { KE: "Kenya", UG: "Uganda", TZ: "Tanzania", GH: "Ghana", NG: "Nigeria", ZA: "South Africa" }[b.code.slice(0, 2)] || "Africa";
    boards.push({ code: b.code, studioBoardId: b.id, name: b.name.split(" — ")[0], full: b.name, region: country, exam: b.hint, grades: reg.map((r) => ({ name: r.name, level: gradeLevel(r.name), source: "registry", registryGradeId: r.id })) });
  }
  boards.push({ code: "SCHOOL", ...BOARD_META.SCHOOL, grades: CORE_GRADES.map((g) => ({ name: g, level: gradeLevel(g), source: "outline" })) });
  _boards = boards;
  return boards;
}
function registryGrades(boardId) {
  try {
    return q(`SELECT g.id, g.name FROM studio_grades g WHERE g.board_id=? AND EXISTS (SELECT 1 FROM studio_syllabus_nodes n WHERE n.grade_id=g.id AND n.node_type='CHAPTER') ORDER BY g.order_no, g.id`, boardId);
  } catch { return []; }
}

/* ---------------- matching registry chapters to concepts and generators ---------------- */
const PHY = new Set("sci.magnets sci.measure sci.temperature sci.circuits sci.heat sci.motion_time sci.light_basic sci.elec_effects sci.force8 sci.pressure_wind sci.mirrors sci.space sci.earth_moon sci.sky_time sci9.motion sci9.force sci9.gravitation sci9.work sci9.sound sci10.light sci10.eye sci10.electricity sci10.magnetic".split(" "));
const CHEM = new Set("sci.materials sci.water_states sci.separation sci.acids_basic sci.metals sci.changes sci.particles sci.elements sci.solutions sci9.matter sci9.mixtures sci9.atoms sci9.atom_structure sci10.reactions sci10.acids sci10.metals sci10.carbon".split(" "));
const discOf = (k) => (k.startsWith("phy") || PHY.has(k) ? "phy" : k.startsWith("chem") || CHEM.has(k) ? "chem" : "bio");
const subjDisc = (name) => (/physics/i.test(name) ? "phy" : /chemistry/i.test(name) ? "chem" : /biology|life science/i.test(name) ? "bio" : null);
function linkChapter(title, topics, kind, lvl, subject = "") {
  const sd = subjDisc(subject);
  const text = ` ${[title, ...topics].join(" ").toLowerCase()} `;
  const concepts = [], gens = [];
  if (kind !== "math" && kind !== "hindi") {
    const scored = [];
    for (const c of CONCEPTS) {
      if (lvl < c.level[0] - 1 || lvl > c.level[1] + 1) continue;
      if (kind === "lang" ? c.kind !== "lang" : c.kind === "lang") continue;
      if (kind === "sci" && c.kind !== "sci" && c.kind !== "evs") continue;
      if (kind === "sci" && sd && c.kind === "sci" && discOf(c.key) !== sd) continue;
      if (kind === "gen" && c.kind !== "sci" && c.kind !== "sst") continue;
      if (kind === "sst" && c.kind !== "sst") continue;
      if (kind === "com" && c.kind !== "com" && c.kind !== "sst") continue;
      if (kind === "cs" && c.kind !== "cs") continue;
      let s = 0;
      for (const t of c.tags) if (t.length > 3 && text.includes(t)) s += t.split(" ").length;
      if (s >= (kind === "gen" ? 2 : 1)) scored.push([s, c.key]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    concepts.push(...scored.slice(0, 3).map((x) => x[1]));
  }
  const gk = kind === "math" ? "math" : kind === "sci" ? "sci" : kind === "lang" ? "lang" : kind === "hindi" ? "hindi" : kind === "com" ? "com" : null;
  if (gk) {
    const scored = [];
    for (const [k, m] of Object.entries(GEN_META)) {
      if (m.kind !== gk || lvl < m.lo - 1 || lvl > m.hi + 1) continue;
      let s = 0;
      for (const w of m.keys) if (text.includes(w)) s += 1;
      if (s) scored.push([s, k]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    gens.push(...scored.slice(0, 4).map((x) => x[1]));
    if (!gens.length && gk === "math") {
      const BROAD = [[/number|arithmetic|integer|fraction|decimal|whole/, "place_value integers fraction_ops decimals factors hcf_lcm squares_roots exponents percent real_numbers add sub mult divide"], [/measure|mensuration|area|volume|length/, "measure_convert perimeter_rect area_rect volume_cuboid volume_cylinder circle_measure surface_volume"], [/geometr|shape|angle|construction/, "shape_sides angles_pair triangle_angle pythagoras coordinates circle_measure"], [/algebra|equation|pattern|function/, "algebra_eval linear_eq identity exponents quadratic_roots linear_pair missing_seq"], [/data|statistic|probabilit|graph/, "mean_median bar_graph_read probability"], [/money|commercial|financ|consumer/, "money percent profit_loss simple_interest compound_interest"]];
      for (const [re, list] of BROAD) if (re.test(text)) for (const k of list.split(" ")) { const m = GEN_META[k]; if (m && lvl >= m.lo - 1 && lvl <= m.hi + 1 && !gens.includes(k)) gens.push(k); }
      if (!gens.length) for (const [k, m] of Object.entries(GEN_META)) if (m.kind === "math" && lvl >= m.lo && lvl <= m.hi && gens.length < 6) gens.push(k);
      gens.splice(6);
    }
  }
  return { concepts, gens };
}

/* ---------------- school overrides ---------------- */
export function bootSyllabus() {
  run(`CREATE TABLE IF NOT EXISTS ps_chapter_overrides (id INTEGER PRIMARY KEY AUTOINCREMENT, board TEXT, grade TEXT, subject TEXT, chapters_json TEXT, updated_by TEXT, updated_at TEXT DEFAULT (datetime('now')), UNIQUE(board, grade, subject))`);
  try { run("CREATE INDEX IF NOT EXISTS ix_ps_sq_node ON studio_questions(node_id)"); } catch {}
  try { run("CREATE INDEX IF NOT EXISTS ix_ps_sq_grade ON studio_questions(grade_id, subject_id)"); } catch {}
}
export function saveOverride(board, grade, subject, chapters, user) {
  const clean = (chapters || []).map((c) => ({ title: String(c.title || "").trim().slice(0, 160), topics: (c.topics || []).map((t) => String(t).trim()).filter(Boolean).slice(0, 20), concepts: c.concepts || [], gens: c.gens || [], registryId: c.registryId || null })).filter((c) => c.title);
  run(`INSERT INTO ps_chapter_overrides (board, grade, subject, chapters_json, updated_by) VALUES (?,?,?,?,?)
       ON CONFLICT(board, grade, subject) DO UPDATE SET chapters_json=excluded.chapters_json, updated_by=excluded.updated_by, updated_at=datetime('now')`, board, grade, subject, JSON.stringify(clean), user || "");
  return clean;
}
export function clearOverride(board, grade, subject) { run("DELETE FROM ps_chapter_overrides WHERE board=? AND grade=? AND subject=?", board, grade, subject); }

/* ---------------- syllabus for a board + grade ---------------- */
function outlineFor(gradeName) {
  const lvl = gradeLevel(gradeName);
  const key = lvl <= -2 ? "Nursery" : lvl === -1 ? "LKG" : lvl === 0 ? "UKG" : `Grade ${Math.min(12, Math.max(1, lvl))}`;
  return CATALOGUE[key] || [];
}
const chapterId = (board, grade, subject, title) => "ch_" + h(`${board}|${grade}|${subject}|${title}`);

export function getSyllabus(boardCode, gradeName) {
  const board = listBoards().find((b) => b.code === boardCode) || listBoards()[0];
  const grade = board.grades.find((g) => g.name === gradeName) || board.grades.find((g) => g.level >= 6) || board.grades[0];
  const lvl = grade.level;
  let subjects = [];
  if (board.code === "CBSE") {
    subjects = (CATALOGUE[grade.name] || []).map((s) => ({ ...s, chapters: s.chapters.map((c) => ({ ...c })) }));
  } else if (grade.source === "registry") {
    const rows = q(`SELECT s.name subj, n.id, n.title, n.source_name src, n.source_url url, n.academic_year_id ay,
                     (SELECT group_concat(t.title, '||') FROM studio_syllabus_nodes t WHERE t.parent_id=n.id) tp
                    FROM studio_syllabus_nodes n JOIN (SELECT id,name FROM subjects UNION ALL SELECT id,name FROM studio_subjects) s ON s.id=n.subject_id
                    WHERE n.node_type='CHAPTER' AND n.grade_id=? ORDER BY s.name, n.academic_year_id DESC, n.order_no, n.id`, grade.registryGradeId);
    const by = new Map();
    for (const r of rows) {
      if (!by.has(r.subj)) by.set(r.subj, { name: r.subj, kind: subjectKind(r.subj), source: r.src || board.full, sourceUrl: r.url || null, status: "registry", ay: r.ay, chapters: [], seen: new Set() });
      const s = by.get(r.subj);
      if (r.ay !== s.ay || s.seen.has(r.title)) continue; // newest academic year only, no duplicates
      s.seen.add(r.title);
      const topics = (r.tp || "").split("||").filter(Boolean);
      s.chapters.push({ title: r.title, topics, registryId: r.id, ...linkChapter(r.title, topics, s.kind, lvl, r.subj) });
    }
    subjects = [...by.values()].map(({ seen, ay, ...s }) => s);
  }
  if (!subjects.length || board.code === "SCHOOL" || grade.source === "outline") {
    const outline = outlineFor(grade.name).map((s) => ({ ...s, status: "outline", source: board.code === "CBSE" ? s.source : `Core grade-level outline (from the NCERT sequence) — edit the chapters to match your ${board.code === "SCHOOL" ? "school's" : board.name} textbooks`, chapters: s.chapters.map((c) => ({ ...c })) }));
    const have = new Set(subjects.map((s) => s.name.toLowerCase()));
    subjects = [...subjects, ...outline.filter((s) => !have.has(s.name.toLowerCase()))];
  }
  // School overrides replace a subject's chapter list.
  let overrides = [];
  try { overrides = q("SELECT subject, chapters_json, updated_by, updated_at FROM ps_chapter_overrides WHERE board=? AND grade=?", board.code, grade.name); } catch {}
  for (const o of overrides) {
    const chs = J(o.chapters_json, []);
    const s = subjects.find((x) => x.name === o.subject);
    const kind = s?.kind || subjectKind(o.subject);
    const linked = chs.map((c) => (c.concepts?.length || c.gens?.length ? c : { ...c, ...linkChapter(c.title, c.topics || [], kind, lvl, o.subject) }));
    if (s) { s.chapters = linked; s.edited = { by: o.updated_by, at: o.updated_at }; }
    else subjects.push({ name: o.subject, kind, source: "Added by the school", status: "school", chapters: linked, edited: { by: o.updated_by, at: o.updated_at } });
  }
  for (const s of subjects) {
    s.kind = s.kind || subjectKind(s.name);
    s.english = isEnglish(s.name);
    s.chapters = s.chapters.map((c, i) => ({ ...c, id: chapterId(board.code, grade.name, s.name, c.title), order: i + 1 }));
  }
  return { board: { code: board.code, name: board.name, full: board.full, region: board.region, exam: board.exam }, grade: { name: grade.name, level: lvl, band: band(lvl), source: grade.source }, subjects };
}
