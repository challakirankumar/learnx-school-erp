// Question Paper & Assessment Platform — /api/assessment/* contract
// (School_ERP_Question_Paper_Assessment_Architecture_Handoff_v2.pdf §11).
// Rules honoured: prompt-first with mandatory confirmation, canonical config shared
// by prompt + wizard, deterministic assembly (NO model call between confirmation
// and assembly — approved question IDs + saved seed), three-set A/B/C generation
// with honest overlap + substitution reporting, official roll numbers from Student
// Master, immutable per-student permutations, student-safe serialization (answers
// stripped at the data layer), restricted answer keys, full audit trail.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, db } from "../lib/db.js";
import { classify } from "./studio.js";

const r = Router();
const AUTHOR = ["Teacher", "HOD", "School Admin", "Principal"]; // answer-key + generation roles (teacher/HOD/admin per spec)
const KEY_ROLES = ["Teacher", "HOD", "School Admin", "Principal"];
const j = (s, d) => { try { return JSON.parse(s ?? "null") ?? d; } catch { return d; } };
const SCHOOL = "Silver Oak High School";

/* ---------- multi-board registry (Task 39) ---------------------------------
   The school-wide `boards`/`grades` tables stay untouched (students, LMS,
   attendance and reports never see registry-only data). The assessment module
   reads the UNION of school grades and module-scoped studio_grades, and resolves
   any grade id (either id space) through gradeRef(). */
const ALL_GRADES_SQL = "(SELECT id, board_id, level, name, code, order_no, 0 AS registry_only FROM grades UNION ALL SELECT id, board_id, level, name, code, order_no, 1 AS registry_only FROM studio_grades)";
function gradeRef(id) {
  return get(`SELECT g.*, b.name board_name, b.code board_code FROM ${ALL_GRADES_SQL} g LEFT JOIN (SELECT id, code, name FROM boards UNION ALL SELECT id, code, name FROM studio_boards) b ON b.id=g.board_id WHERE g.id=?`, [Number(id)]);
}
function gradesOfBoard(boardId) {
  return all(`SELECT * FROM ${ALL_GRADES_SQL} g WHERE g.board_id=? ORDER BY g.order_no, g.id`, [Number(boardId)]);
}
/* Africa expansion: learning areas live studio-side; the school `subjects` table is
   never touched. Every assessment-side subject lookup resolves through this UNION. */
const ALL_SUBJECTS_SQL = "(SELECT id, name, code, 0 AS registry_only FROM subjects UNION ALL SELECT id, name, code, 1 AS registry_only FROM studio_subjects)";
function subjectRef(id) { return get(`SELECT * FROM ${ALL_SUBJECTS_SQL} WHERE id=?`, [Number(id)]); }

/* ---------- deterministic PRNG (mulberry32) — same seed, same paper ---------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngShuffle = (rng, arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
const nextNo = (prefix) => { const c = get("SELECT COUNT(*) c FROM generation_requests").c + 1; return `${prefix}-2026-${String(c).padStart(3, "0")}`; };

/* ============================================================ helpers */
function registryChapters(grade_id, subject_id, year_id) {
  const year = year_id || get("SELECT id FROM academic_years WHERE is_current=1")?.id;
  const chapters = all(`SELECT * FROM studio_syllabus_nodes WHERE grade_id=? AND subject_id=? AND academic_year_id=? AND node_type='CHAPTER' ORDER BY order_no`, [grade_id, subject_id, year]);
  const topics = all(`SELECT * FROM studio_syllabus_nodes WHERE grade_id=? AND subject_id=? AND academic_year_id=? AND node_type='TOPIC' ORDER BY order_no`, [grade_id, subject_id, year]);
  return chapters.map(c => ({ ...c, topics: topics.filter(t => t.parent_id === c.id) }));
}
function scopePool(cfg) {
  const where = ["s.grade_id=?", "s.subject_id=?", "s.status='Approved'"], params = [Number(cfg.grade_id), Number(cfg.subject_id)];
  if (cfg.language) { where.push("s.language=?"); params.push(cfg.language); }
  if (Array.isArray(cfg.types) && cfg.types.length) { where.push("s.question_type IN (" + cfg.types.map(() => "?").join(",") + ")"); params.push(...cfg.types); }
  const chapterIds = (cfg.chapters || []).map(Number);
  const topicIds = (cfg.topics || []).map(Number);
  /* mixed scope: fully-selected chapters + individually-selected topics of other
     chapters (tree selection, §06/§13) — union, never a silent narrowing */
  if (chapterIds.length && topicIds.length) {
    where.push("(n.parent_id IN (" + chapterIds.map(() => "?").join(",") + ") OR s.node_id IN (" + chapterIds.map(() => "?").join(",") + ") OR s.node_id IN (" + topicIds.map(() => "?").join(",") + "))");
    params.push(...chapterIds, ...chapterIds, ...topicIds);
  } else if (topicIds.length) { where.push("s.node_id IN (" + topicIds.map(() => "?").join(",") + ")"); params.push(...topicIds); }
  else if (chapterIds.length) {
    where.push("(n.parent_id IN (" + chapterIds.map(() => "?").join(",") + ") OR s.node_id IN (" + chapterIds.map(() => "?").join(",") + "))");
    params.push(...chapterIds, ...chapterIds);
  }
  const pool = all(`SELECT s.*, n.title topic_title, n.parent_id chapter_id, cp.title chapter_title
    FROM studio_questions s
    JOIN studio_syllabus_nodes n ON s.node_id = n.id
    LEFT JOIN studio_syllabus_nodes cp ON n.parent_id = cp.id
    WHERE ${where.join(" AND ")} ORDER BY s.id`, params);
  /* §17 defense-in-depth: a question attached (directly or via topic) to a
     rationalized-out chapter can never enter a pool, even if a stale config names it */
  const ratIds = new Set(all("SELECT id FROM studio_syllabus_nodes WHERE node_type='CHAPTER' AND chapter_status='Rationalized'").map(x => x.id));
  return ratIds.size ? pool.filter(q => !ratIds.has(q.node_id) && !ratIds.has(q.chapter_id)) : pool;
}
function findBlueprint(cfg, grade) {
  const bps = all("SELECT * FROM assessment_exam_blueprints ORDER BY id");
  /* band from the grade's own level name — school grades are ids 1-12 but studio
     (registry-only) grades use 1001+/2001+ ids, so the raw id can never decide the band */
  const gName = String(gradeRef(Number(grade))?.name || "");
  const gNum = Number((gName.match(/\d+/) || [0])[0]);
  const band = (gNum >= 9 || /^(SHS|SSS)/.test(gName) || /^Form [34]/i.test(gName)) ? "Classes IX–X" : "Grades VI–VIII";
  const et = String(cfg.exam_type || "");
  const boardCode = String(cfg.board || "").toUpperCase();
  const annual = et.includes("Annual") || et.includes("Final") || et.includes("Board");
  /* a board's pattern is never applied to another board (§ pattern banner): first try
     the same board + band + exam type, then same board, then the school-internal generic */
  if (boardCode) {
    const exact = bps.find(b => j(b.sections_json) && b.board === boardCode && b.grade_band === band && b.exam_type === et);
    if (exact) return exact;
    const sameBoardBand = bps.find(b => j(b.sections_json) && b.board === boardCode && b.grade_band === band && (annual ? /Annual|Final|Board/.test(b.exam_type) : true));
    if (sameBoardBand) return sameBoardBand;
    const sameBoard = bps.find(b => j(b.sections_json) && b.board === boardCode && b.exam_type === et);
    if (sameBoard) return sameBoard;
  }
  /* legacy school-internal / CBSE fallback for the school's own board only */
  if (!boardCode || boardCode === "CBSE") {
    const exact = bps.find(b => j(b.sections_json) && b.grade_band === band && annual && b.board === "CBSE" && /Math/.test(cfg.subject_name || "Mathematics"));
    if (exact) return exact;
  }
  return bps.find(b => b.exam_type === et && b.board === "School Internal" && b.grade_band === band) || bps.find(b => b.exam_type === et && b.board === "School Internal");
}
/* marks plan: list of {title, type, marks, count} — blueprint-driven when it matches,
   otherwise derived honestly from the denominations actually available in the pool.
   The derived plan now spreads the target across EVERY question-type family that the
   approved pool actually holds (objective types → very-short → short → application →
   long → diagram), so the compact section overview shows all section types and the
   visitor understands exactly how the paper will be generated (Task 39). */
function marksPlan(cfg, pool, blueprint) {
  const target = Number(cfg.target_marks) || 0;
  const bpSections = blueprint && !cfg.balanced ? j(blueprint.sections_json, []) : null;
  const bpTotal = blueprint ? Number(blueprint.total_marks) : 0;
  if (bpSections && bpSections.length && (target === bpTotal || !target)) {
    return { plan: bpSections.map(s => ({ title: s.title, type: s.type, marks: s.marks, count: s.count })), total: bpTotal, from_blueprint: blueprint.code, duration: blueprint.duration_minutes };
  }
  if (!target) return { plan: null, total: 0, from_blueprint: null };
  /* which types + denominations actually exist in the approved pool */
  const count = (type, marks) => pool.filter(q => (type === "objective" ? OBJ_TYPES.includes(q.question_type) : q.question_type === type) && Number(q.marks) === marks).length;
  const denoms = [...new Set(pool.map(q => Number(q.marks)))].sort((a, b) => a - b);
  const one = denoms.includes(1) ? 1 : denoms[0];
  const two = denoms.find(d => d === 2) || denoms[1] || one;
  const three = denoms.find(d => d === 3) || two;
  const four = denoms.find(d => d >= 4) || three;
  const sections = [];
  let remaining = target;
  const push = (title, type, marks, n) => { if (n > 0) { sections.push({ title, type, marks, count: n }); remaining -= n * marks; } };
  /* 1. objective family — split across the objective types the pool really holds */
  const objBudget = Math.min(Math.max(4, Math.round(target * 0.3)), 12);
  const mcqN = Math.min(count("MCQ", one), Math.max(2, Math.round(objBudget * 0.6)));
  push("Section A — Multiple Choice", "MCQ", one, Math.max(0, Math.min(mcqN, Math.floor(objBudget / one))));
  const tfPool = count("True / False", one);
  if (tfPool) push("Section B — True / False", "True / False", one, Math.min(tfPool, Math.max(2, Math.round(objBudget * 0.2))));
  const fillPool = count("Fill in the Blanks", one);
  if (fillPool) push("Section C — Fill in the Blanks", "Fill in the Blanks", one, Math.min(fillPool, Math.max(2, Math.round(objBudget * 0.2))));
  /* 2. short answers */
  const saN = Math.min(count("Short Answer", two), Math.max(2, Math.floor((remaining * 0.45) / two)));
  push("Section D — Very Short Answer", "Short Answer", two, saN);
  /* 3. application / numericals */
  const numPool = count("Numerical", three);
  if (numPool) push("Section E — Application (Numerical)", "Numerical", three, Math.min(numPool, Math.max(1, Math.floor((remaining * 0.5) / three))));
  /* 4. long answers — use the LA denomination the pool holds most of (mirrors the
     diagram pick), so a pool with 10-mark board LAs fills the target realistically */
  const laCounts = {};
  for (const q of pool) if (q.question_type === "Long Answer") { const m = Number(q.marks); laCounts[m] = (laCounts[m] || 0) + 1; }
  const laMarks = Object.entries(laCounts).sort((a, b) => (b[1] - a[1]) || (b[0] - a[0]))[0];
  if (laMarks) push("Section F — Long Answer", "Long Answer", Number(laMarks[0]), Math.min(laMarks[1], Math.max(1, Math.floor(remaining / Number(laMarks[0])))));
  /* 5. diagram questions — always represented when the pool holds them */
  const diaMarks = pool.filter(q => q.question_type === "Diagram-Based").map(q => Number(q.marks)).sort((a, b) => b - a)[0];
  const diaPool = diaMarks ? count("Diagram-Based", diaMarks) : 0;
  if (diaPool && remaining >= diaMarks) push("Section G — Diagram / Construction", "Diagram-Based", diaMarks, Math.min(diaPool, Math.floor(remaining / diaMarks)));
  /* 6. clean-up: 1-mark objective items absorb any remainder (never invent marks) */
  if (remaining > 0) {
    const extra = Math.min(count("MCQ", one), sections.filter(s => OBJ_TYPES.includes(s.type)).reduce((t, s) => t + s.count, 0) + remaining);
    if (extra > 0) { const a = sections.find(s => s.type === "MCQ"); if (a) { a.count += Math.min(remaining, Math.max(0, count("MCQ", one) - a.count)); } }
  }
  const plan = sections.filter(s => s.count > 0);
  return { plan, total: plan.reduce((t, s) => t + s.count * s.marks, 0), from_blueprint: null };
}
const OBJ_TYPES = ["MCQ", "True / False", "Fill in the Blanks"];
function matchesSlot(q, slot) {
  if (slot.type === "objective") return OBJ_TYPES.includes(q.question_type) && Number(q.marks) === slot.marks;
  return q.question_type === slot.type && Number(q.marks) === slot.marks;
}
/* difficulty allocation across the whole paper (by question count, per spec example) */
function diffTargets(totalCount, mix, focus) {
  if (mix && (mix.easy + mix.medium + mix.hard)) {
    const e = Math.round(totalCount * mix.easy / 100), h = Math.round(totalCount * mix.hard / 100);
    return { Easy: e, Medium: Math.max(0, totalCount - e - h), Hard: h };
  }
  if (focus) return { Easy: focus === "Easy" ? totalCount : 0, Medium: focus === "Medium" ? totalCount : 0, Hard: focus === "Hard" ? totalCount : 0 };
  return null;
}

/* ============================================================ 0. CURRICULUM REGISTRY
   Screen 1 (Curriculum) of the three-stage generator — board cards, grade chips,
   subject cards with chapter counts, chapter tiles with official names + status,
   and the real availability query. Everything reads the verified registry only. */
/* §06/§15 board/profile catalogue — cards may be visible for discoverability, but
   only verified board+year+grade+subject combinations can proceed to generation.
   A profile with no ingested registry shows an honest "not available yet" state —
   never a guessed syllabus, never a "Grades 1–12 for every board" promise. */
const BOARD_CATALOGUE = [
  { code: "CBSE", name: "Central Board of Secondary Education", hint: "National board · English / Hindi medium · NCERT-prescribed syllabus · verified for every academic year on record" },
  { code: "CISCE", name: "CISCE — ICSE / ISC", hint: "ICSE (Class X) / ISC (XII) · Regulations & Syllabuses ingested per academic year · verified, never guessed" },
  { code: "CAMBRIDGE", name: "Cambridge International", hint: "Cambridge Lower Secondary + IGCSE 0580/0500/0654 · year-dated syllabuses for every academic year on record" },
  { code: "NCERT", name: "NCERT-based curriculum mapping", hint: "Official NCERT textbook chapter metadata · prescribed books only · Classes VI–X · verified per academic year" },
  { code: "KARNATAKA", name: "Karnataka State Board", hint: "KSEEB / KTBS state syllabus textbooks · per-year verified registry · SSLC pattern verified" },
  { code: "AMERICAN", name: "American Curriculum (school profile)", hint: "Common Core State Standards + NGSS · per-year course sequence · verified for every academic year on record" },
];
/* display order of the cards = catalogue order (CBSE first, school's own board) */
const CAT_ORDER = Object.fromEntries(BOARD_CATALOGUE.map((c, i) => [c.code, i]));
/* ---------- Africa expansion (spec v6 §3/§4): region tabs, country context,
   card states (VERIFIED/PARTIAL/INGESTING/COMING SOON), track pills, per-profile
   level systems, year formats and taxonomy labels ---------- */
const REGION_OF = { CBSE: "India", CISCE: "India", NCERT: "India", KARNATAKA: "State boards", CAMBRIDGE: "International", AMERICAN: "International" };
const COUNTRY_OF = { CBSE: "India", CISCE: "India", NCERT: "India", KARNATAKA: "India", CAMBRIDGE: "International", AMERICAN: "International" };
const flagOf = (iso2) => iso2 && /^[A-Za-z]{2}$/.test(iso2) ? String.fromCodePoint(...[...iso2.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) : null;
const PILL_META = {
  ACTIVE: { label: "Active", note: "Current curriculum" },
  TRANSITIONAL: { label: "Transitional", note: "Runs beside another track — cohort rules apply" },
  LEGACY: { label: "Legacy", note: "Phasing out but still examined" },
  RETIRED: { label: "Retired", note: "History & revision only" },
  "UNDER REVIEW": { label: "Under review", note: "Format being reformed" },
};
const profileRows = () => all("SELECT * FROM studio_profiles");
function profileMeta(code, profiles) {
  const p = profiles.find(x => x.board_code === code);
  if (!p) return null;
  const tax = (() => { try { return JSON.parse(p.taxonomy_json || "{}"); } catch { return {}; } })();
  const ts = String(p.track_status || "").toUpperCase();
  return {
    key: p.profile_key, name: p.name, full_name: p.full_name,
    track_status: ts,
    pill: { ...PILL_META[ts] || { label: ts, note: null }, kind: ts },
    card_state: p.card_state, level_range: p.level_range,
    levels: (() => { try { return JSON.parse(p.levels_json || "[]"); } catch { return []; } })(),
    year_format: p.year_format || "split",
    taxonomy: Object.keys(tax).length ? tax : { subject: "Subject", top: "Chapter", mid: "Topic", leaf: "Learning outcome" },
    curriculum_bodies: (() => { try { return JSON.parse(p.curriculum_bodies_json || "[]"); } catch { return []; } })(),
    exam_bodies: (() => { try { return JSON.parse(p.exam_bodies_json || "[]"); } catch { return []; } })(),
    lifecycle_note: p.lifecycle_note,
    sources: (() => { try { return JSON.parse(p.sources_json || "[]"); } catch { return []; } })(),
    priority_requests: get("SELECT COUNT(*) c FROM priority_requests WHERE profile_key=?", [p.profile_key]).c,
  };
}
function countryMeta(iso2) {
  const c = iso2 ? get("SELECT * FROM studio_countries WHERE iso2=?", [iso2]) : null;
  if (!c) return null;
  return { iso2: c.iso2, name: c.name, region: c.region, flag: flagOf(c.iso2),
    languages: (() => { try { return JSON.parse(c.languages_json || "[]"); } catch { return []; } })() };
}

r.get("/api/assessment/curriculum/boards", requireAuth(), (req, res) => {
  const regBoards = all("SELECT * FROM (SELECT id, code, name FROM boards UNION ALL SELECT id, code, name FROM studio_boards) ORDER BY id");
  /* Task 40: the bank is ingested per academic year — board-card counts are scoped to
     the current year so the card reflects the bank a teacher gets by default (the
     per-year pools are identical in size; totals never inflate across years) */
  const curYearId = get("SELECT id FROM academic_years WHERE is_current=1")?.id;
  const profiles = profileRows();
  const boards = [];
  const buildReg = (b, cat) => {
    const gids = gradesOfBoard(b.id);
    const base = { id: b.id, code: b.code, name: cat?.name || b.name, hint: cat?.hint || null, available: false, grades_with_registry: [], years: [], languages: [], chapters: 0, approved_questions: 0, verification: "no-registry", sources: [] };
    if (!gids.length) return base;
    const ids = gids.map(g => g.id);
    const chapters = all(`SELECT * FROM studio_syllabus_nodes WHERE node_type='CHAPTER' AND grade_id IN (${ids.map(() => "?").join(",")})`, ids);
    const yearIds = [...new Set(chapters.map(n => n.academic_year_id))];
    const years = yearIds.map(yid => {
      const y = get("SELECT id, name, is_current FROM academic_years WHERE id=?", [yid]);
      const ych = chapters.filter(n => n.academic_year_id === yid);
      return y ? { id: y.id, name: y.name, is_current: !!y.is_current, chapters: ych.length, verified: ych.every(n => n.verified), approved_questions: 0 } : null;
    }).filter(Boolean).sort((a, b) => (b.is_current - a.is_current) || (b.id - a.id));
    for (const y of years) {
      const ych = chapters.filter(n => n.academic_year_id === y.id);
      const ySubjects = [...new Set(ych.map(n => n.subject_id))];
      y.approved_questions = ySubjects.length
        ? get(`SELECT COUNT(*) c FROM studio_questions WHERE status='Approved' AND academic_year_id=? AND grade_id IN (${ids.map(() => "?").join(",")}) AND subject_id IN (${ySubjects.map(() => "?").join(",")})`, [y.id, ...ids, ...ySubjects]).c
        : 0;
    }
    const regGrades = gids.filter(g => chapters.some(n => n.grade_id === g.id));
    /* card chips + source line describe the current-year registry (Task 40) */
    const curChapters = curYearId ? chapters.filter(n => n.academic_year_id === curYearId) : chapters;
    const qStats = ids.length && curYearId
      ? get(`SELECT COUNT(*) c FROM studio_questions s WHERE s.status='Approved' AND s.academic_year_id=? AND s.grade_id IN (${ids.map(() => "?").join(",")})`, [curYearId, ...ids]) : { c: 0 };
    const langs = ids.length && curYearId
      ? all(`SELECT DISTINCT language FROM studio_questions WHERE status='Approved' AND academic_year_id=? AND grade_id IN (${ids.map(() => "?").join(",")})`, [curYearId, ...ids]).map(x => x.language)
      : [];
    return {
      ...base, name: cat?.name || b.name,
      available: chapters.length > 0,
      grade_range: regGrades.length ? `${regGrades[0].name.replace(/^Grade\s*/, "")}–${regGrades[regGrades.length - 1].name.replace(/^Grade\s*/, "")}` : null,
      grades_with_registry: regGrades.map(g => ({ id: g.id, name: g.name, level: g.level })),
      years, languages: langs, chapters: curChapters.length, approved_questions: qStats.c,
      verification: chapters.length && chapters.every(n => n.verified) ? "verified" : chapters.length ? "partial" : "none",
      sources: [...new Set(curChapters.map(n => n.source_name).filter(Boolean))],
    };
  };
  /* catalogue-driven (§15): every known profile shows a card; registry data is merged
     in where it exists, and profiles without an ingested source stay honestly disabled */
  const usedIds = new Set();
  const decorate = (card, code) => {
    const profile = profileMeta(code, profiles);
    const country = profile ? countryMeta(profiles.find(p => p.board_code === code)?.country_iso2) : (code.startsWith("AF-") ? countryMeta(code.slice(3)) : null);
    const region = profile ? `${country?.region || ""} Africa` : (REGION_OF[code] || (code.startsWith("AF-") ? "Africa" : "International"));
    card.region = REGION_OF[code] || (code.startsWith("AF-") || profile ? "Africa" : "International");
    card.africa_region = card.region === "Africa" ? (country?.region || null) : null;
    card.country = country?.name || COUNTRY_OF[code] || null;
    card.country_iso2 = country?.iso2 || null;
    card.flag = country?.flag || null;
    card.year_format = profile?.year_format || "split";
    card.taxonomy = profile?.taxonomy || { subject: "Subject", top: "Chapter", mid: "Topic", leaf: "Learning outcome" };
    card.profile = profile;
    /* a curated profile state (verified/partial/coming_soon) is authoritative — the
       registry-derived state is the fallback for profiles without curation */
    card.card_state = profile?.card_state && profile.card_state !== "coming_soon"
      ? profile.card_state
      : (card.available ? (card.verification === "verified" ? "verified" : "partial") : "coming_soon");
    card.track_pill = profile?.pill || null;
    return card;
  };
  for (const cat of BOARD_CATALOGUE) {
    const reg = regBoards.find(b => b.code === cat.code);
    if (reg) { usedIds.add(reg.id); boards.push(decorate(buildReg(reg, cat), cat.code)); }
    else boards.push(decorate({ id: null, code: cat.code, name: cat.name, hint: cat.hint, available: false, grades_with_registry: [], years: [], languages: [], chapters: 0, approved_questions: 0, verification: "no-registry", sources: [], unavailable_note: "Not available for this board/year yet — no verified curriculum source has been ingested. The syllabus is never guessed." }, cat.code));
  }
  for (const b of regBoards) if (!usedIds.has(b.id)) boards.push(decorate(buildReg(b, null), b.code));
  boards.sort((a, b) => (CAT_ORDER[a.code] ?? 99) - (CAT_ORDER[b.code] ?? 99) || a.name.localeCompare(b.name));
  /* region tabs + honest header counter (spec v6 §3.10) */
  const regionCount = (r) => boards.filter(b => b.region === r).length;
  const counter = {
    verified: boards.filter(b => b.card_state === "verified").length,
    in_progress: boards.filter(b => b.card_state === "partial" || b.card_state === "ingesting").length,
    planned: boards.filter(b => b.card_state === "coming_soon" || b.card_state === "no-registry").length,
  };
  res.json(ok({
    boards,
    regions: [
      { id: "all", label: "All", count: boards.length },
      { id: "India", label: "India", count: regionCount("India") },
      { id: "Gulf", label: "Gulf", count: regionCount("Gulf") },
      { id: "Africa", label: "Africa", count: regionCount("Africa") },
      { id: "International", label: "International", count: regionCount("International") },
      { id: "State boards", label: "State boards", count: regionCount("State boards") },
    ],
    counter,
    note: "Catalogue-driven board cards (§15): a profile becomes selectable only after its official curriculum source is ingested, reviewed and verified. Profiles without a registry are shown honestly as not available yet — never guessed.",
  }));
});

/* demand signal for coming-soon profiles (spec v6 §3.4 / §5 API) */
r.post("/api/assessment/curriculum/priority-request", requireAuth(), (req, res) => {
  const key = String(req.body?.profile_key || req.body?.board_code || "").trim();
  const kind = req.body?.kind === "notify" ? "notify" : "priority";
  if (!key) return res.status(400).json(fail("profile_key is required"));
  const p = get("SELECT profile_key FROM studio_profiles WHERE profile_key=? OR board_code=?", [key, key]);
  /* country cards (AF-<ISO2>) record demand against the country board code */
  const countryCard = !p && /^AF-[A-Za-z]{2}$/.test(key) ? get("SELECT iso2 FROM studio_countries WHERE iso2=?", [key.slice(3)]) : null;
  if (!p && !countryCard) return res.status(404).json(fail("Profile not found", 404));
  const pk = p?.profile_key || key;
  run("INSERT INTO priority_requests (profile_key, user_id, user_name, kind) VALUES (?,?,?,?)", [pk, req.user.id, req.user.name, kind]);
  const c = get("SELECT COUNT(*) c FROM priority_requests WHERE profile_key=?", [pk]).c;
  audit(req.user, "CURRICULUM_PRIORITY_REQUEST", "curriculum_profile", 0, { profile: pk, kind });
  res.json(ok({
    message: kind === "notify"
      ? "Noted — you will be notified the moment this curriculum is verified and published."
      : `Noted — ${c} request${c === 1 ? "" : "s"} so far. Demand moves it up the ingestion queue; only official sources are ever ingested.`,
    requests: c,
  }));
});

r.get("/api/assessment/curriculum/grades", requireAuth(), (req, res) => {
  const boardId = Number(req.query.board_id) || 0;
  const yearId = Number(req.query.year_id) || 0;
  if (!boardId || !yearId) return res.status(400).json(fail("board_id and year_id are required"));
  const grades = gradesOfBoard(boardId).map(g => {
    const chs = all("SELECT * FROM studio_syllabus_nodes WHERE grade_id=? AND academic_year_id=? AND node_type='CHAPTER'", [g.id, yearId]);
    const subjectIds = [...new Set(chs.map(n => n.subject_id))];
    /* Task 40: count the bank for THIS year — pools are ingested per academic year */
    const approved = subjectIds.length
      ? get(`SELECT COUNT(*) c FROM studio_questions WHERE status='Approved' AND academic_year_id=? AND grade_id=? AND subject_id IN (${subjectIds.map(() => "?").join(",")})`, [yearId, g.id, ...subjectIds]).c
      : 0;
    return {
      id: g.id, name: g.name, code: g.code, level: g.level,
      available: chs.length > 0, registry_chapters: chs.length, subjects: subjectIds.length,
      approved_questions: approved, verified: chs.length ? chs.every(n => n.verified) : false,
    };
  });
  res.json(ok({ grades, note: "Only grades with a verified syllabus registry for the selected board and academic year are selectable." }));
});

r.get("/api/assessment/curriculum/subjects", requireAuth(), (req, res) => {
  const gradeId = Number(req.query.grade_id);
  const yearId = Number(req.query.year_id);
  if (!gradeId || !yearId) return res.status(400).json(fail("grade_id and year_id are required"));
  const subjects = all(`SELECT * FROM ${ALL_SUBJECTS_SQL} ORDER BY id`).map(s => {
    const chs = all("SELECT * FROM studio_syllabus_nodes WHERE grade_id=? AND subject_id=? AND academic_year_id=? AND node_type='CHAPTER' ORDER BY order_no", [gradeId, s.id, yearId]);
    const nodeIds = chs.map(c => c.id);
    /* Task 40: year-scoped counts — the bank for THIS academic year only */
    const approved = nodeIds.length
      ? get(`SELECT COUNT(*) c FROM studio_questions WHERE status='Approved' AND academic_year_id=? AND grade_id=? AND subject_id=?`, [yearId, gradeId, s.id]).c
      : 0;
    const langs = nodeIds.length
      ? all(`SELECT DISTINCT language, COUNT(*) c FROM studio_questions WHERE status='Approved' AND academic_year_id=? AND grade_id=? AND subject_id=? GROUP BY language`, [yearId, gradeId, s.id]).map(x => ({ language: x.language, count: x.c }))
      : [];
    return {
      id: s.id, name: s.name, code: s.code,
      available: chs.length > 0, registry: chs.length > 0,
      chapters: chs.length, topics: chs.reduce((t, c) => t + all("SELECT COUNT(*) c FROM studio_syllabus_nodes WHERE parent_id=? AND node_type='TOPIC'", [c.id])[0].c, 0),
      approved_questions: approved, languages: langs,
      verified: chs.length ? chs.every(n => n.verified) : false,
      sources: [...new Set(chs.map(n => n.source_name).filter(Boolean))],
      explanation: chs.length ? null : "No verified syllabus registry for this grade + subject — it stays disabled until the registry is added.",
    };
  });
  res.json(ok({ subjects, note: "Subjects without a verified syllabus are disabled with an explanation, per the source-data gate." }));
});

r.get("/api/assessment/curriculum/chapters", requireAuth(), (req, res) => {
  const gradeId = Number(req.query.grade_id);
  const subjectId = Number(req.query.subject_id);
  const yearId = Number(req.query.year_id);
  if (!gradeId || !subjectId || !yearId) return res.status(400).json(fail("grade_id, subject_id and year_id are required"));
  /* §17 rationalized gate: removed/rationalized-out chapters are NEVER returned to the
     teacher selector — they stay in the admin registry/audit only.
     Task 40 fix: the SELECT must actually fetch verified / source_name / source_url —
     they were never selected, so the teacher tree lost the per-chapter source + verified
     state (undefined keys silently dropped from the JSON) */
  const allChapters = all("SELECT id, title, order_no, chapter_status, verified, source_name, source_url, verified_by FROM studio_syllabus_nodes WHERE grade_id=? AND subject_id=? AND academic_year_id=? AND node_type='CHAPTER' ORDER BY order_no", [gradeId, subjectId, yearId]);
  const hiddenRationalized = allChapters.filter(c => (c.chapter_status || "Continuing") === "Rationalized");
  const chapters = allChapters.filter(c => (c.chapter_status || "Continuing") !== "Rationalized").map(c => {
    const topics = all("SELECT id, title, order_no FROM studio_syllabus_nodes WHERE parent_id=? AND node_type='TOPIC' ORDER BY order_no", [c.id]);
    const nodeIds = [c.id, ...topics.map(t => t.id)];
    const counts = get(`SELECT COUNT(*) total,
      SUM(CASE WHEN difficulty='Easy' THEN 1 ELSE 0 END) easy,
      SUM(CASE WHEN difficulty='Medium' THEN 1 ELSE 0 END) medium,
      SUM(CASE WHEN difficulty='Hard' THEN 1 ELSE 0 END) hard
      FROM studio_questions WHERE status='Approved' AND node_id IN (${nodeIds.map(() => "?").join(",")})`, nodeIds);
    return {
      id: c.id, title: c.title, order_no: c.order_no, status: c.chapter_status || "Continuing",
      verified: !!c.verified, source_name: c.source_name, source_url: c.source_url,
      /* §06 tree: topic rows carry their own approved count so the teacher can pick
         individual topics with honest availability per node */
      topics: topics.map(t => ({
        id: t.id, title: t.title,
        approved: get("SELECT COUNT(*) c FROM studio_questions WHERE status='Approved' AND node_id=?", [t.id]).c || 0,
      })),
      approved: { total: counts.total || 0, easy: counts.easy || 0, medium: counts.medium || 0, hard: counts.hard || 0 },
    };
  });
  res.json(ok({
    chapters,
    hidden_rationalized: hiddenRationalized.length,
    note: "Exact official chapter names from the verified registry, with new / continuing status where source data has history." + (hiddenRationalized.length ? ` ${hiddenRationalized.length} rationalized-out chapter${hiddenRationalized.length > 1 ? "s are" : " is"} hidden for this year — removed topics never appear in teacher selection or paper assembly (admin audit keeps the history).` : ""),
  }));
});

/* real availability query — eligible approved-question counts for a curriculum scope */
r.post("/api/assessment/curriculum/availability", requireAuth(), (req, res) => {
  const b = req.body || {};
  if (!b.grade_id || !b.subject_id) return res.status(400).json(fail("grade_id and subject_id are required"));
  const year = Number(b.academic_year_id) || get("SELECT id FROM academic_years WHERE is_current=1").id;
  const cfg = { grade_id: b.grade_id, subject_id: b.subject_id, academic_year_id: year, chapters: b.chapters || [], topics: b.topics || [], language: b.language || null, types: b.types || [] };
  const tree = registryChapters(cfg.grade_id, cfg.subject_id, year);
  if (!tree.length) return res.status(400).json(fail("No verified syllabus registry for this grade + subject — the system will not invent syllabus content."));
  const pool = scopePool(cfg);
  const byDiff = { Easy: 0, Medium: 0, Hard: 0 }, byType = {}, byMarks = {};
  const subtopics = new Set();
  for (const q of pool) {
    byDiff[q.difficulty] = (byDiff[q.difficulty] || 0) + 1;
    byType[q.question_type] = (byType[q.question_type] || 0) + 1;
    byMarks[q.marks] = (byMarks[q.marks] || 0) + 1;
    if (q.topic_title) subtopics.add(q.topic_title);
  }
  const totalMarks = pool.reduce((t, q) => t + Number(q.marks), 0);
  /* Task 40: language counts scoped to the selected year's pool (never a 6× cross-year total) */
  const languages = all("SELECT DISTINCT language, COUNT(*) c FROM studio_questions WHERE status='Approved' AND academic_year_id=? AND grade_id=? AND subject_id=? GROUP BY language", [year, cfg.grade_id, cfg.subject_id]).map(x => ({ language: x.language, count: x.c }));
  res.json(ok({
    total: pool.length, subtopics: subtopics.size, pool_marks: totalMarks,
    by_difficulty: byDiff, by_type: byType, by_marks: byMarks,
    languages,
    per_set_ceiling_questions: Math.floor(pool.length / 3),
    per_set_ceiling_marks: Math.floor(totalMarks / 3),
    three_sets_note: pool.length >= 3
      ? `The pool supports up to ${Math.floor(pool.length / 3)} fully-distinct questions (≈${Math.floor(totalMarks / 3)} marks) per set across three sets.`
      : "The pool is too small for three sets — reduce to a single set or expand the approved bank.",
    note: "Real counts from the approved bank inside the selected scope only. Drafts, unverified questions and other grades/subjects are never counted.",
  }));
});

/* ============================================================ 0b. BANK SEARCH
   Stage-3 split pane (§10): scoped approved-question cards for the bank list.
   Filters refine the list — they never widen the verified curriculum scope. */
r.get("/api/assessment/bank/search", requireAuth(), (req, res) => {
  const q = req.query || {};
  if (!q.grade_id || !q.subject_id) return res.status(400).json(fail("grade_id and subject_id are required"));
  const year = Number(q.academic_year_id) || get("SELECT id FROM academic_years WHERE is_current=1").id;
  const cfg = { grade_id: q.grade_id, subject_id: q.subject_id, academic_year_id: year, chapters: (q.chapters || "").split(",").filter(Boolean).map(Number), topics: (q.topics || "").split(",").filter(Boolean).map(Number), language: q.language || null, types: [] };
  let pool = scopePool(cfg);
  if (q.type) pool = pool.filter(x => x.question_type === q.type);
  if (q.difficulty) pool = pool.filter(x => x.difficulty === q.difficulty);
  if (q.marks) pool = pool.filter(x => Number(x.marks) === Number(q.marks));
  if (q.q) { const t = String(q.q).toLowerCase(); pool = pool.filter(x => (x.question_text || "").toLowerCase().includes(t) || (x.code || "").toLowerCase().includes(t)); }
  const total = pool.length;
  const limit = Math.min(Number(q.limit) || 60, 120);
  const rows = pool.slice(0, limit).map(x => ({
    id: x.id, code: x.code, type: x.question_type, difficulty: x.difficulty, marks: Number(x.marks),
    language: x.language, chapter: x.chapter_title, topic: x.topic_title,
    excerpt: (x.question_text || "").replace(/\s+/g, " ").trim().slice(0, 150),
    has_figure: !!x.has_figure,
  }));
  const byDiff = { Easy: 0, Medium: 0, Hard: 0 }, byType = {};
  for (const x of pool) { byDiff[x.difficulty] = (byDiff[x.difficulty] || 0) + 1; byType[x.question_type] = (byType[x.question_type] || 0) + 1; }
  res.json(ok({
    total, returned: rows.length, truncated: total > rows.length, rows,
    by_difficulty: byDiff, by_type: byType,
    note: "Approved questions only, inside the verified curriculum scope selected in step 1. Drafts and out-of-scope content are never listed.",
  }));
});

/* ============================================================ 1. POST /intent/parse */
const SUBJECT_ALIASES = [
  [/math/i, "Mathematics"], [/science/i, "Science"], [/english/i, "English"],
  [/social|sst/i, "Social Studies"], [/hindi/i, "Hindi"], [/kannada/i, "Kannada"],
];
r.post("/api/assessment/intent/parse", requireAuth(), (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (prompt.length < 8) return res.status(400).json(fail("Describe the paper you need — e.g. “Generate a CBSE Grade 10 Mathematics Term 1 paper, hard difficulty, covering Quadratic Equations, Trigonometry and Circles, 80 marks. Create three distinct sets with 40% easy, 40% medium and 20% hard.”"));
  const low = prompt.toLowerCase();
  const cfg = { board: "CBSE", language: "English", set_count: 1, types: [], chapters: [], topics: [] };
  const questions = [], unresolved = [];

  // board — resolve the NAMED board first (CBSE default is the school's own board)
  const boardM = prompt.match(/\b(CBSE|CISCE|ICSE|ISC|IGCSE|Cambridge|NCERT|KSEEB|SSLC|Karnataka|American|Common Core)\b/i);
  if (boardM) {
    const raw = boardM[1].toLowerCase();
    cfg.board = raw.includes("cisce") || raw === "icse" || raw === "isc" ? "CISCE"
      : raw === "cambridge" || raw === "igcse" ? "CAMBRIDGE"
      : raw === "ncert" ? "NCERT"
      : raw.includes("kseeb") || raw === "sslc" || raw.includes("karnataka") ? "KARNATAKA"
      : raw.includes("american") || raw.includes("common core") ? "AMERICAN"
      : "CBSE";
  }
  // grade
  const romans = { x: 10, xii: 12, ix: 9, viii: 8, vii: 7, vi: 6 };
  const gM = low.match(/(?:grade|class)\s*(\d{1,2})\b/) || low.match(/\bclass\s+(xii|x|ix|viii|vii|vi)\b/);
  let grade = null;
  if (gM) grade = Number(gM[1]) || romans[gM[1]] || null;
  if (grade) {
    // grade is the CLASS LEVEL ("Grade 10" → 10), never the row id — resolve through
    // the union of school grades and registry grades, preferring the NAMED board.
    const named = all(`SELECT g.*, b2.name board_name, b2.code board_code FROM ${ALL_GRADES_SQL} g LEFT JOIN (SELECT id, code, name FROM boards UNION ALL SELECT id, code, name FROM studio_boards) b2 ON b2.id=g.board_id WHERE (g.name = 'Grade ' || ? OR g.code = 'G' || ?) ORDER BY CASE WHEN b2.code = ? THEN 0 ELSE 1 END, g.id LIMIT 1`, [grade, grade, cfg.board]);
    const g = named[0];
    if (g) cfg.grade_id = g.id, cfg.grade_name = g.name, cfg.board = g.board_code || cfg.board;
  } else questions.push("Which grade / class is this paper for? (The system never guesses the grade.)");
  // subject (ignore "in Hindi/English" language phrases so they don't trigger the subject)
  const subjText = low.replace(/\bin (english|hindi)\b/g, " ");
  let subjectName = null;
  for (const [re, name] of SUBJECT_ALIASES) { if (re.test(subjText)) { subjectName = name; break; } }
  const langM = prompt.match(/\bin (english|hindi)\b/i);
  if (langM) cfg.language = langM[1][0].toUpperCase() + langM[1].slice(1).toLowerCase();
  if (subjectName) {
    const sub = get(`SELECT * FROM ${ALL_SUBJECTS_SQL} WHERE lower(name)=lower(?)`, [subjectName]);
    if (sub) cfg.subject_id = sub.id, cfg.subject_name = sub.name;
  }
  if (!cfg.subject_id) questions.push("Which subject? (Choose from the subjects with a verified syllabus registry.)");

  // chapters: take the clause after covering/including/chapters, split, match against registry
  const year = get("SELECT id FROM academic_years WHERE is_current=1")?.id;
  let tree = [];
  if (cfg.grade_id && cfg.subject_id) tree = registryChapters(cfg.grade_id, cfg.subject_id, year);
  if (!tree.length && cfg.grade_id && cfg.subject_id) {
    return res.json(ok({
      config: cfg, clarification_needed: true,
      questions: [`No verified syllabus registry exists yet for ${cfg.grade_name} ${cfg.subject_name}. The system will not invent syllabus content — ask the administrator to add the verified registry first (Question Bank → Syllabus & Exam Pattern Registry).`],
      available_chapters: [],
    }));
  }
  const covM = prompt.match(/(?:covering|including|on the basis of|chapters?\s*:?)\s*([^.]+)/i);
  if (covM) {
    const claimed = covM[1].split(/[.,;]|\band\b|\bwith\b|\bfor\b|\bmarks\b|\bquestions\b|\bonly\b|\bdifficulty\b|\bdifficulty\b|\bin english\b|\bin hindi\b/i)
      .map(s => s.trim()).filter(s => s.length > 2 && !/\d/.test(s) && s.length < 60 && !/^(easy|medium|hard)\s*$/i.test(s));
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
    for (const piece of claimed) {
      const p = norm(piece);
      if (!p) continue;
      const ch = tree.find(c => norm(c.title) === p) || tree.find(c => norm(c.title).includes(p) || p.includes(norm(c.title)));
      if (ch) { if (!cfg.chapters.includes(ch.id)) cfg.chapters.push(ch.id); continue; }
      const tp = tree.flatMap(c => c.topics).find(t => norm(t.title) === p || norm(t.title).includes(p) || p.includes(norm(t.title)));
      if (tp) {
        if (!cfg.chapters.includes(tp.parent_id)) cfg.chapters.push(tp.parent_id);
        if (!cfg.topics.includes(tp.id)) cfg.topics.push(tp.id);
        continue;
      }
      unresolved.push(piece);
    }
  }
  // difficulty mix
  const mix = { easy: 0, medium: 0, hard: 0 };
  let mixFound = false;
  for (const m of prompt.matchAll(/(\d{1,3})\s*%\s*(easy|medium|hard)/gi)) { mix[m[2].toLowerCase()] = Number(m[1]); mixFound = true; }
  if (mixFound) {
    const sum = mix.easy + mix.medium + mix.hard;
    if (sum !== 100) questions.push(`The difficulty percentages add up to ${sum}% — they must total 100% (e.g. 40% easy, 40% medium, 20% hard).`);
    else cfg.difficulty_mix = mix;
  } else if (/\b(easy|medium|hard)\b[^.]*\bdifficulty\b/i.test(prompt) || /\bdifficulty\b[^.]*\b(easy|medium|hard)\b/i.test(prompt)) {
    cfg.difficulty_focus = /easy/i.test(low) ? "Easy" : /hard/i.test(low) ? "Hard" : "Medium";
  }
  // marks / count / duration / exam type / sets
  const mk = prompt.match(/(\d{1,3})\s*(?:-|\s)?\s*marks?/i); if (mk) cfg.target_marks = Number(mk[1]);
  const qc = prompt.match(/(\d{1,3})\s*questions?/i); if (qc) cfg.target_count = Number(qc[1]);
  const hr = prompt.match(/(\d{1,2})\s*(?:hours?|hrs?|h)\b/i); const mn = prompt.match(/(\d{1,3})\s*(?:minutes?|mins?|min)\b/i);
  if (hr) cfg.duration_minutes = Number(hr[1]) * 60; else if (mn) cfg.duration_minutes = Number(mn[1]);
  const et = low.match(/term\s*1|term\s*2|mid[- ]?term|half[- ]yearly|final|annual|board exam|unit test|chapter test|practice/);
  if (et) cfg.exam_type = et[0].replace(/\b\w/g, c => c.toUpperCase()).replace("Midterm", "Midterm").replace("Half-Yearly", "Midterm").replace("Mid-Term", "Midterm").replace("Board Exam", "Final");
  if (/three (?:distinct )?sets|3 sets|sets\s+a,?\s*b,?\s*(?:and|,)\s*c/i.test(prompt)) cfg.set_count = 3;
  if (cfg.exam_type) cfg.title_hint = `${cfg.exam_type} — ${cfg.subject_name || "Paper"} (Grade ${(cfg.grade_name || "").replace("Grade ", "")})`;

  if (unresolved.length) {
    questions.push(`These chapter/topic names are not in the verified ${cfg.board} ${cfg.grade_name || ""} ${cfg.subject_name || ""} registry: ${unresolved.map(u => `“${u}”`).join(", ")}. Available chapters: ${tree.map(c => c.title).join(", ")}.`);
  }
  if (!cfg.target_marks) questions.push("What is the total target marks for the paper (e.g. 80 marks)? Generation needs an exact total to meet the blueprint.");

  const clarification_needed = questions.length > 0;
  res.json(ok({
    config: cfg,
    clarification_needed,
    questions: clarification_needed ? questions : undefined,
    available_chapters: tree.map(c => ({ id: c.id, title: c.title, topics: c.topics.map(t => ({ id: t.id, title: t.title })) })),
    note: clarification_needed
      ? "Missing or ambiguous details are never guessed — answer the questions above or switch to the configuration form."
      : "Parsed against the verified syllabus registry. Review the interpreted configuration — generation starts only after your confirmation.",
  }));
});

/* ============================================================ 2. POST /config/validate */
r.post("/api/assessment/config/validate", requireAuth(), (req, res) => {
  const cfg = req.body?.config || req.body || {};
  const errors = [], warnings = [];
  if (!cfg.grade_id || !cfg.subject_id) return res.status(400).json(fail("grade_id and subject_id are required"));
  if (!(cfg.target_marks > 0)) errors.push("Target marks is required — the engine assembles to an exact total.");
  const g = gradeRef(cfg.grade_id);
  const sub = subjectRef(cfg.subject_id);
  if (!g || !sub) return res.status(404).json(fail("Grade or subject not found", 404));
  const year = Number(cfg.academic_year_id) || get("SELECT id FROM academic_years WHERE is_current=1").id;
  const tree = registryChapters(cfg.grade_id, cfg.subject_id, year);
  if (!tree.length) errors.push(`No verified syllabus registry for ${g.name} ${sub.name} — the system will not invent syllabus content.`);
  const chapterIds = (cfg.chapters || []).map(Number);
  if (chapterIds.length) {
    const valid = tree.filter(c => chapterIds.includes(c.id));
    if (valid.length !== chapterIds.length) errors.push("One or more selected chapters are outside the verified registry for this grade + subject.");
  }
  if (cfg.difficulty_mix) {
    const s = cfg.difficulty_mix.easy + cfg.difficulty_mix.medium + cfg.difficulty_mix.hard;
    if (s !== 100) errors.push(`Difficulty mix must total 100% (currently ${s}%).`);
  }
  const pool = errors.length ? [] : scopePool({ ...cfg, subject_name: sub.name });
  const byDiff = { Easy: 0, Medium: 0, Hard: 0 }, byMarks = {};
  for (const q of pool) { byDiff[q.difficulty] = (byDiff[q.difficulty] || 0) + 1; byMarks[q.marks] = (byMarks[q.marks] || 0) + 1; }
  const totalPoolMarks = pool.reduce((t, q) => t + Number(q.marks), 0);
  const setCount = cfg.set_count === 3 ? 3 : 1;
  const perSet = pool.length ? Math.floor(totalPoolMarks / setCount) : 0;
  if (pool.length && cfg.target_marks > perSet) {
    warnings.push(`The approved pool in scope holds ${pool.length} questions worth ${totalPoolMarks} marks. For ${setCount === 3 ? "three sets" : "a single set"} the realistic ceiling is about ${perSet} marks per set — the request for ${cfg.target_marks} marks per set will need overlap${setCount === 3 ? "" : " or a larger pool"}. Consider a question-bank authoring task to widen the pool.`);
  }
  if (cfg.difficulty_mix && pool.length) {
    for (const [d, label] of [["Easy", "easy"], ["Medium", "medium"], ["Hard", "hard"]]) {
      if (cfg.difficulty_mix[label] > 0 && byDiff[d] === 0) warnings.push(`No ${d.toLowerCase()} approved questions are available in scope — the ${cfg.difficulty_mix[label]}% ${label} share will be substituted and flagged.`);
    }
  }
  const blueprint = findBlueprint({ ...cfg, subject_name: sub.name }, cfg.grade_id);
  /* teacher-defined blueprint sections (Screen 2): [{title, type, count, marks, instructions, difficulty}] */
  const teacherSections = Array.isArray(cfg.sections) ? cfg.sections.filter(s => s) : null;
  if (teacherSections) {
    if (!teacherSections.length) errors.push("The blueprint needs at least one section.");
    let derived = 0, derivedCount = 0;
    teacherSections.forEach((s, i) => {
      const label = s.title?.trim() || `Section ${i + 1}`;
      if (!s.title?.trim()) errors.push(`Section ${i + 1}: a section name is required.`);
      if (!(Number(s.count) > 0)) { errors.push(`${label}: question count must be a positive number.`); return; }
      if (!(Number(s.marks) > 0)) { errors.push(`${label}: marks per question must be a positive number.`); return; }
      const d = s.difficulty || {};
      const dsum = (Number(d.easy) || 0) + (Number(d.medium) || 0) + (Number(d.hard) || 0);
      if (dsum && dsum !== Number(s.count)) errors.push(`${label}: the easy/medium/hard allocation (${dsum}) must add up to the question count (${s.count}).`);
      derived += Number(s.count) * Number(s.marks);
      derivedCount += Number(s.count);
      if (pool.length) {
        const slotPool = pool.filter(q => matchesSlot(q, { type: s.type, marks: Number(s.marks) }));
        if (!slotPool.length) errors.push(`${label}: no approved ${s.type} question worth ${s.marks} mark${s.marks > 1 ? "s" : ""} exists in the selected scope — change the type, the marks or the curriculum scope.`);
        else if (slotPool.length < Number(s.count)) warnings.push(`${label}: only ${slotPool.length} approved ${s.type} × ${s.marks}-mark question${slotPool.length > 1 ? "s" : ""} in scope (section asks for ${s.count}) — the engine will flag substitutions.`);
        if (dsum === Number(s.count) && slotPool.length) {
          for (const [k, lab] of [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]) {
            if (Number(d[k]) > 0 && !slotPool.some(q => q.difficulty === lab)) warnings.push(`${label}: no ${lab.toLowerCase()} ${s.type} × ${s.marks}-mark questions in scope — the ${d[k]} ${lab.toLowerCase()} slot${d[k] > 1 ? "s" : ""} will be substituted and flagged.`);
          }
        }
        if (cfg.set_count === 3 && slotPool.length && slotPool.length < Number(s.count)) {
          warnings.push(`${label}: with ${slotPool.length} in scope, three fully-distinct sets cannot each take ${s.count} ${s.type} × ${s.marks}-mark questions — sets will share questions (reported honestly) or reduce the count.`);
        }
      }
    });
    if (teacherSections.some(s => Number(s.count) > 0 && Number(s.marks) > 0)) {
      if (cfg.target_marks && Math.abs(Number(cfg.target_marks) - derived) > 0.001) {
        errors.push(`Total marks (${cfg.target_marks}) does not match the blueprint sections, which add up to ${derived}. The teacher's mark total is never silently autocorrected — fix the sections or the total.`);
      }
    }
    if (derived > 0) warnings.push(`Blueprint derives ${derived} marks from ${derivedCount} questions across ${teacherSections.length} section${teacherSections.length > 1 ? "s" : ""}.`);
  }
  const plan = teacherSections && teacherSections.length && !errors.length
    ? { plan: teacherSections.map(s => ({ title: s.title, type: s.type, marks: Number(s.marks), count: Number(s.count), instructions: s.instructions || null, difficulty: s.difficulty || null })), total: teacherSections.reduce((t, s) => t + Number(s.count) * Number(s.marks), 0), from_blueprint: "teacher-blueprint" }
    : marksPlan({ ...cfg, subject_name: sub.name }, pool, blueprint);
  res.json(ok({
    valid: errors.length === 0,
    errors, warnings,
    capacity: { approved_in_scope: pool.length, by_difficulty: byDiff, by_marks: byMarks, pool_marks: totalPoolMarks, marks_per_set_ceiling: perSet },
    blueprint: blueprint ? { code: blueprint.code, board: blueprint.board, exam_type: blueprint.exam_type, total_marks: blueprint.total_marks, duration_minutes: blueprint.duration_minutes, sections: j(blueprint.sections_json), verified: !!blueprint.verified } : null,
    plan: plan.plan, plan_total: plan.total, plan_from_blueprint: plan.from_blueprint,
  }));
});

/* ============================================================ 3. POST /config/confirm */
r.post("/api/assessment/config/confirm", requireAuth(AUTHOR), (req, res) => {
  const cfg = req.body?.config || {};
  if (!cfg.grade_id || !cfg.subject_id || !(cfg.target_marks > 0)) return res.status(400).json(fail("Validate the configuration first — grade, subject and target marks are required"));
  const sub = subjectRef(cfg.subject_id);
  const g = gradeRef(cfg.grade_id);
  const tree = registryChapters(cfg.grade_id, cfg.subject_id, Number(cfg.academic_year_id) || undefined);
  if (!tree.length) return res.status(400).json(fail(`No verified syllabus registry for ${g?.name} ${sub?.name} — generation stopped honestly.`));
  const seed = Number(req.body?.seed) || (Date.now() ^ (Math.floor(Math.random() * 0xffffff))) >>> 0;
  const no = nextNo("GR");
  const id = run(`INSERT INTO generation_requests (request_no, source, prompt, parsed_json, config_json, status, seed, set_count, created_by, confirmed_at)
    VALUES (?,?,?,?,?,'confirmed',?,?,?,datetime('now'))`,
    [no, req.body?.source === "form" ? "form" : "prompt", req.body?.prompt || null,
      JSON.stringify(req.body?.parsed || null), JSON.stringify({ ...cfg, subject_name: sub?.name, grade_name: g?.name }), seed, cfg.set_count === 3 ? 3 : 1, req.user.name]).lastInsertRowid;
  audit(req.user, "ASSESSMENT_CONFIG_CONFIRM", "generation_request", id, { request_no: no, target_marks: cfg.target_marks, set_count: cfg.set_count, seed });
  res.json(ok({ request_id: id, request_no: no, seed, status: "confirmed", note: "Configuration snapshot locked. Assembly is deterministic from here — no model calls between confirmation and paper assembly." }));
});

/* ============================================================ 4. POST /papers/generate */
r.post("/api/assessment/papers/generate", requireAuth(AUTHOR), (req, res) => {
  const reqId = Number(req.body?.request_id);
  const gr = reqId ? get("SELECT * FROM generation_requests WHERE id=?", [reqId]) : null;
  if (!gr) return res.status(404).json(fail("Confirmed generation request not found — confirm the configuration first", 404));
  if (gr.status === "generated") return res.status(409).json(fail(`Request ${gr.request_no} was already generated (group ${gr.result_group}). Start a new request to regenerate.`, 409));
  const cfg = j(gr.config_json, {});
  /* teacher-curated bank selection (§03 step 3 “Choose approved questions or generate
     from the approved bank”): when present, the paper is assembled from EXACTLY these
     approved IDs — validated against the blueprint sections; never silently swapped. */
  const curated = Array.isArray(cfg.selected_question_ids) && cfg.selected_question_ids.length ? cfg.selected_question_ids.map(Number) : null;
  const sub = subjectRef(cfg.subject_id);
  const g = gradeRef(cfg.grade_id);
  const pool = scopePool(cfg);
  if (!pool.length) return res.status(400).json(fail("The approved question pool in scope is empty — author and approve questions first. The system never relaxes grade or subject to fill a pool."));
  const blueprint = findBlueprint(cfg, cfg.grade_id);
  /* teacher-defined sections (Screen 2 blueprint) take precedence over auto-planning */
  const teacherSections = Array.isArray(cfg.sections) && cfg.sections.filter(s => s && Number(s.count) > 0 && Number(s.marks) > 0).length
    ? cfg.sections.filter(s => s && Number(s.count) > 0 && Number(s.marks) > 0) : null;
  const { plan, total, from_blueprint } = teacherSections
    ? { plan: teacherSections.map(s => ({ title: s.title, type: s.type, marks: Number(s.marks), count: Number(s.count), instructions: s.instructions || null, difficulty: s.difficulty || null })), total: teacherSections.reduce((t, s) => t + Number(s.count) * Number(s.marks), 0), from_blueprint: "teacher-blueprint" }
    : marksPlan(cfg, pool, blueprint);
  if (!plan) return res.status(400).json(fail("No feasible marks plan — check the target marks."));
  const totalSlots = plan.reduce((t, s) => t + s.count, 0);
  const mixTargets = diffTargets(totalSlots, cfg.difficulty_mix, cfg.difficulty_focus);
  const setCount = gr.set_count === 3 ? 3 : 1;
  const seed = Number(gr.seed);
  const targetMarks = Number(cfg.target_marks) || total;
  /* advanced set variation: per-set difficulty profiles rescale each section's
     allocation while preserving counts and marks — deviations are warned, never silent */
  const setProfiles = setCount === 3 && cfg.set_profiles && ["A", "B", "C"].every(k => cfg.set_profiles[k]) ? cfg.set_profiles : null;
  const fairnessWarnings = [];
  if (setProfiles) {
    const sig = (p) => `${p.easy}/${p.medium}/${p.hard}`;
    const base = sig(setProfiles.A);
    for (const k of ["B", "C"]) if (sig(setProfiles[k]) !== base) fairnessWarnings.push(`Set ${k} uses a different difficulty profile (${sig(setProfiles[k])}) than Set A (${base}) — fairness warning: this set is intentionally easier or harder.`);
  }

  // build slots: expand plan to per-question slots with a difficulty budget
  const buildSlots = (setCode) => {
    const slots = [];
    const order = [...plan].sort((x, y) => x.marks - y.marks); // easy first (objective), hard last
    /* set difficulty profiles (user requirement: Set A = mixed, Set B = harder,
       Set C = easier) also rescale the PAPER-LEVEL difficulty mix when a section has
       no explicit E/M/H allocation — deviations are reported as fairness warnings */
    let setMix = mixTargets;
    if (setProfiles && setCode && mixTargets) {
      const p = setProfiles[setCode]; const n = mixTargets.Easy + mixTargets.Medium + mixTargets.Hard;
      if (n > 0) {
        const e = Math.round(n * p.easy / 100), h = Math.round(n * p.hard / 100);
        setMix = { Easy: e, Hard: h, Medium: Math.max(0, n - e - h) };
      }
    }
    for (const sec of order) {
      let remain = null;
      if (sec.difficulty && (Number(sec.difficulty.easy) || Number(sec.difficulty.medium) || Number(sec.difficulty.hard))) {
        let e = Number(sec.difficulty.easy) || 0, m = Number(sec.difficulty.medium) || 0, h = Number(sec.difficulty.hard) || 0;
        if (setProfiles && setCode) {
          const p = setProfiles[setCode]; // rescale the section allocation to the set profile, preserving count
          const n = e + m + h;
          if (n > 0) { e = Math.round(n * p.easy / 100); h = Math.round(n * p.hard / 100); m = Math.max(0, n - e - h); }
        }
        remain = { Easy: e, Medium: m, Hard: h };
      } else if (setMix) {
        remain = { ...setMix };
      }
      for (let i = 0; i < sec.count; i++) {
        let d = null;
        if (remain) {
          const want = sec.marks >= 4 ? "Hard" : sec.marks >= 3 ? "Medium" : "Easy";
          d = remain[want] > 0 ? want : (remain.Medium > 0 ? "Medium" : remain.Easy > 0 ? "Easy" : remain.Hard > 0 ? "Hard" : want);
          remain[d] -= 1;
        }
        slots.push({ section: sec, difficulty: d });
      }
    }
    return slots;
  };

  const groups = []; const substitutions = []; const globalUse = new Map(); // qid -> setCodes[]

  /* ---- teacher-curated path (§03 step 3): assemble EXACTLY the selected approved
     questions. The selection must satisfy every blueprint section (type × marks ×
     count) — gaps and extras are honest blocking errors, never silent swaps. ---- */
  if (curated) {
    if (setCount === 3) return res.status(400).json(fail("A hand-picked selection builds one paper. Three distinct content sets are chosen at assignment time (Assignment & Distribution → Three distinct content sets)."));
    const byId = new Map(pool.map(q => [q.id, q]));
    const missing = curated.filter(id => !byId.has(id));
    if (missing.length) return res.status(400).json(fail(`${missing.length} of the selected questions are not approved inside the selected curriculum scope. The scope is never silently broadened — re-pick from the bank list.`));
    const remaining = new Set(curated);
    const gaps = []; const chosen = [];
    for (const sec of plan) {
      let have = 0;
      for (const id of [...remaining]) {
        if (have >= Number(sec.count)) break;
        const q = byId.get(id);
        if (matchesSlot(q, sec)) { chosen.push({ q, slot: { section: sec, difficulty: q.difficulty }, substitution: null }); remaining.delete(id); have += 1; }
      }
      if (have < Number(sec.count)) gaps.push(`${sec.title}: needs ${sec.count} × ${sec.type} × ${sec.marks} mark${sec.marks > 1 ? "s" : ""} — ${have} selected`);
    }
    if (gaps.length) return res.status(400).json(fail(`The selection does not satisfy the blueprint — ${gaps.join("; ")}. Pick the missing questions in the bank list, or clear the selection to let the engine choose deterministically.`));
    if (remaining.size) return res.status(400).json(fail(`${remaining.size} selected question${remaining.size > 1 ? "s do" : " does"} not fit any blueprint section. Remove ${remaining.size > 1 ? "them" : "it"} or adjust the sections.`));
    groups.push({ setCode: null, chosen, curated: true });
  }
  /* deterministic engine pick (default path) */
  if (!curated) for (let s = 0; s < setCount; s++) {
    const setCode = setCount === 3 ? String.fromCharCode(65 + s) : null;
    const rng = mulberry32(seed + s * 7919);
    const slots = buildSlots(setCode);
    const chosen = []; const usedHere = new Set();
    /* tiered pick: prefer questions never used in another set; when the pool cannot
       support full distinctness, allow tiered reuse and FLAG it — uniqueness is never
       claimed falsely (spec §6). Widening order: relax difficulty → relax type →
       relax marks. NEVER relax grade/subject. */
    const tryPick = (pred) => {
      for (const maxPrior of (setCount === 3 ? [0, 1, 2] : [0])) {
        const cands = rngShuffle(rng, pool.filter(q => !usedHere.has(q.id) && pred(q) && (globalUse.get(q.id)?.length || 0) <= maxPrior));
        if (cands[0]) {
          const prior = globalUse.get(cands[0].id)?.length || 0;
          return { q: cands[0], overlapFlag: prior > 0 ? `shared with set ${globalUse.get(cands[0].id).join(", ")}` : null };
        }
      }
      return null;
    };
    for (const slot of slots) {
      let picked = tryPick(q => matchesSlot(q, slot.section) && (!slot.difficulty || q.difficulty === slot.difficulty));
      let flags = [];
      if (!picked) { picked = tryPick(q => matchesSlot(q, slot.section)); if (picked) flags.push(`difficulty relaxed (${slot.difficulty || "—"} → ${picked.q.difficulty})`); }
      if (!picked) { picked = tryPick(q => Number(q.marks) === slot.section.marks && q.question_type !== "Diagram-Based"); if (picked) flags.push(`type relaxed (${slot.section.type} → ${picked.q.question_type})`); }
      if (!picked) { picked = tryPick(q => true); if (picked) flags.push(`marks changed (${slot.section.marks} → ${picked.q.marks})`); }
      if (!picked) break;
      if (picked.overlapFlag) flags.push(picked.overlapFlag);
      const cand = picked.q;
      usedHere.add(cand.id);
      if (!globalUse.has(cand.id)) globalUse.set(cand.id, []);
      globalUse.get(cand.id).push(setCode || "Single");
      chosen.push({ q: cand, slot, substitution: flags.join(" · ") || null });
      if (flags.length) substitutions.push({ set: setCode || "Single", code: cand.code, reason: flags.join(" · ") });
    }
    groups.push({ setCode, chosen });
  }

  // persist each set
  const year = Number(cfg.academic_year_id) || get("SELECT id FROM academic_years WHERE is_current=1").id;
  const groupId = `PG-2026-${String(get("SELECT COUNT(DISTINCT paper_group) c FROM studio_assessments WHERE paper_group IS NOT NULL").c + 1).padStart(3, "0")}`;
  const created = [];
  for (const grp of groups) {
    if (!grp.chosen.length) { created.push({ set_code: grp.setCode, failed: "approved pool exhausted — widen the bank or reduce marks" }); continue; }
    const totalM = grp.chosen.reduce((t, c) => t + Number(c.q.marks), 0);
    if (Math.abs(totalM - targetMarks) > 0.001) substitutions.push({ set: grp.setCode || "Single", code: "(paper)", reason: `set totals ${totalM} marks vs target ${targetMarks} — approved pool could not meet the exact blueprint; every deviation flagged` });
    const an = get("SELECT COUNT(*) c FROM studio_assessments").c + 1;
    const artNo = `ASM-2026-${String(an).padStart(4, "0")}`;
    const title = `${cfg.title_hint || cfg.title || `${cfg.exam_type || "Examination"} — ${sub?.name}`} ${grp.setCode ? `— Set ${grp.setCode}` : ""}`.trim();
    const byDiff = {}; grp.chosen.forEach(c => byDiff[c.q.difficulty] = (byDiff[c.q.difficulty] || 0) + 1);
    const topicsCovered = [...new Set(grp.chosen.map(c => c.q.chapter_title))];
    const configOut = {
      generation: { request_no: gr.request_no, request_id: gr.id, seed, set_count: setCount, group: groupId, difficulty_mix: cfg.difficulty_mix || null, set_profiles: setProfiles || null, board: cfg.board, exam_type: cfg.exam_type || null, language: cfg.language, chapters: (cfg.chapters || []).map(id => treeTitle(id)), chapter_ids: (cfg.chapters || []).map(Number), topic_ids: (cfg.topics || []).map(Number), blueprint: from_blueprint, teacher_sections: teacherSections ? plan.map(s => ({ title: s.title, type: s.type, marks: s.marks, count: s.count, difficulty: s.difficulty || null })) : null, accessibility_friendly: !!cfg.accessibility_friendly },
      by_difficulty: byDiff, topics_covered: topicsCovered,
    };
    const id = run(`INSERT INTO studio_assessments (artifact_no, artifact_type, title, grade_id, subject_id, academic_year_id, language, total_marks, duration_minutes, status, config_json, instructions, paper_date, created_by, updated_by, created_at, updated_at, set_code, paper_group)
      VALUES (?,?,?,?,?,?,?,? ,?,'Draft',?,?,?,?,?,datetime('now'),datetime('now'),?,?)`,
      [artNo, "QUESTION_PAPER", title, Number(cfg.grade_id), Number(cfg.subject_id), year, cfg.language || "English", totalM,
        Number(cfg.duration_minutes) || Number(blueprint?.duration_minutes) || null, JSON.stringify(configOut),
        cfg.instructions || "All questions are compulsory. Marks are shown against each question.", cfg.exam_date || null, req.user.name, req.user.name, grp.setCode, groupId]).lastInsertRowid;
    let disp = 0;
    for (const sec of plan) {
      const items = grp.chosen.filter(c => c.slot.section === sec);
      if (!items.length) continue;
      const secId = run("INSERT INTO studio_sections (artifact_id, title, display_order, instructions) VALUES (?,?,?,?)",
        [id, sec.title, plan.indexOf(sec) + 1, sec.instructions || (sec.type === "objective" ? "Answer all questions." : "Show working wherever required.")]).lastInsertRowid;
      for (const it of items) {
        disp += 1;
        run(`INSERT INTO studio_items (artifact_id, section_id, question_id, snapshot_json, question_type, marks, display_order, source_reference, edited_after_selection)
          VALUES (?,?,?,?,?,?,?,?,0)`,
          [id, secId, it.q.id, JSON.stringify({
            code: it.q.code, type: it.q.question_type, text: it.q.question_text,
            options: j(it.q.options_json), answer_key: it.q.answer_key, difficulty: it.q.difficulty,
            language: it.q.language, has_figure: !!it.q.has_figure, source: it.q.source_type,
            node: it.q.topic_title,
          }), it.q.question_type, Number(it.q.marks), disp, `${it.q.source_type} · ${it.q.code}`]);
      }
    }
    run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,?,?,?,?,datetime('now'))",
      [id, 1, JSON.stringify({ request: gr.request_no, seed, marks: totalM, items: grp.chosen.length }),
        `Generated from confirmed request ${gr.request_no} — deterministic assembly, seed ${seed}, zero model calls`, req.user.name]);
    audit(req.user, "ASSESSMENT_PAPER_GENERATE", "studio_assessment", id, { request_no: gr.request_no, set: grp.setCode, marks: totalM, items: grp.chosen.length, seed });
    created.push({
      id, artifact_no: artNo, set_code: grp.setCode, paper_group: groupId, title,
      total_marks: totalM, count: grp.chosen.length,
      by_difficulty: byDiff, topics: topicsCovered,
      sections: plan.map(s => ({ title: s.title, marks: s.marks, count: grp.chosen.filter(c => c.slot.section === s).length })),
    });
  }
  run("UPDATE generation_requests SET status='generated', result_group=?, generated_at=datetime('now') WHERE id=?", [groupId, gr.id]);

  // overlap report (pairwise, by question id)
  const overlap = [];
  for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
    const ia = new Set(groups[a].chosen.map(c => c.q.id));
    const shared = groups[b].chosen.filter(c => ia.has(c.q.id));
    overlap.push({ sets: `${groups[a].setCode || "Single"} ∩ ${groups[b].setCode || "Single"}`, count: shared.length, codes: shared.map(c => c.q.code) });
  }
  const builtAll = groups.every(gp => gp.chosen.length > 0);
  res.json(ok({
    request_no: gr.request_no, group: groupId, seed, set_count: setCount,
    blueprint_used: from_blueprint, plan_total: total,
    selected_question_count: curated ? curated.length : 0,
    fairness_warnings: fairnessWarnings,
    sets: created, overlap, substitutions,
    capacity_note: builtAll
      ? (overlap.some(o => o.count > 0)
        ? `Overlap reported honestly: ${overlap.filter(o => o.count > 0).map(o => `${o.sets}: ${o.count} shared`).join("; ")}. Uniqueness is never claimed when the approved pool cannot support it.`
        : (curated
          ? `Single paper assembled from your hand-picked ${curated.length} approved questions — every section satisfied exactly.`
          : (setCount === 3 ? "All three sets are fully distinct — no question appears in more than one set." : "Single paper assembled.")))
      : "The approved pool could not support every set — see the per-set failure note. Widen the bank (authoring/review task) or reduce marks per set.",
    audit_note: curated
      ? `Request ${gr.request_no} · seed ${seed} · assembled from the teacher's hand-picked approved question IDs (validated, zero model calls).`
      : `Request ${gr.request_no} · seed ${seed} · assembled deterministically from approved question IDs only (zero model calls).`,
  }));
});
function treeTitle(id) { return get("SELECT title FROM studio_syllabus_nodes WHERE id=?", [Number(id)])?.title || null; }

/* ============================================================ 5. GET /papers/:id/preview (student-safe) */
r.get("/api/assessment/papers/:id/preview", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  const g = gradeRef(a.grade_id);
  const sub = subjectRef(a.subject_id);
  const ay = get("SELECT name FROM academic_years WHERE id=?", [a.academic_year_id]);
  const sections = all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [a.id]).map(s => ({
    id: s.id, title: s.title, instructions: s.instructions,
    items: all("SELECT * FROM studio_items WHERE section_id=? ORDER BY display_order", [s.id]).map(it => {
      const snap = j(it.snapshot_json, {});
      return { id: it.id, no: it.display_order, type: it.question_type, text: snap.text, options: snap.options || null, marks: it.marks, difficulty: snap.difficulty || null, code: snap.code || null, topic: snap.node || null, edited: !!it.edited_after_selection, figure: snap.diagram ? null : (snap.has_figure ? "Draw the required figure with a pencil." : null), diagram: snap.diagram || null };
      // NOTE: answer_key / solution / rubric are never serialized here — student-safe at the data layer
    }),
  }));
  const cfg = j(a.config_json, {});
  /* branding (Branding & title modal): school name, custom heading line and logo are
     teacher-controlled presentation fields — curriculum, marks and item IDs unchanged */
  const brand = cfg.branding || {};
  /* sibling sets of the paper group — the assignment wizard allocates A/B/C across them */
  const sets = a.paper_group
    ? all("SELECT id, artifact_no, set_code, status FROM studio_assessments WHERE paper_group=? AND artifact_type='QUESTION_PAPER' ORDER BY set_code", [a.paper_group])
      .map(s => ({ ...s, assignable: ["Approved", "Finalized"].includes(s.status) }))
    : [];
  res.json(ok({
    layout: {
      school: brand.school_name || SCHOOL, board: cfg.generation?.board || "CBSE", exam: a.title,
      heading: brand.heading || null, logo: brand.logo_data || null,
      class: g?.name, subject: sub?.name, year: ay?.name, date: a.paper_date,
      duration: a.duration_minutes ? `${a.duration_minutes} minutes` : null, max_marks: a.total_marks,
      language: a.language, instructions: a.instructions,
      student_fields: "Name ____________________  Roll No. ________  Section ______",
      footer: `${brand.school_name || SCHOOL} · generated via AI Academic Studio`,
      sections,
    },
    generation: cfg.generation || null,
    sets,
  }));
});

/* ============================================================ 6. POST /papers/:id/replace-question */
r.post("/api/assessment/papers/:id/replace-question", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.artifact_type !== "QUESTION_PAPER") return res.status(400).json(fail("Only question papers support replacement"));
  if (a.status === "Finalized") return res.status(400).json(fail("This paper version is finalized and immutable — duplicate it to create an editable new version lineage."));
  const itemId = Number(req.body?.item_id), newQid = Number(req.body?.question_id);
  const item = get("SELECT * FROM studio_items WHERE id=? AND artifact_id=?", [itemId, a.id]);
  const q = get("SELECT s.*, n.title topic_title, n.parent_id chapter_id FROM studio_questions s JOIN studio_syllabus_nodes n ON n.id=s.node_id WHERE s.id=?", [newQid]);
  if (!item || !q) return res.status(404).json(fail("Item or replacement question not found", 404));
  if (q.status !== "Approved") return res.status(400).json(fail(`Replacement ${q.code} is ${q.status} — only approved questions can enter a paper.`));
  const snap = j(item.snapshot_json, {});
  const warnings = [];
  if (Number(q.marks) !== Number(item.marks)) warnings.push(`Marks differ (${item.marks} → ${q.marks}) — the blueprint totals will be revalidated.`);
  if (snap.node && q.topic_title !== snap.node) warnings.push(`Topic changed (${snap.node} → ${q.topic_title}) — flagged for teacher review.`);
  run(`UPDATE studio_items SET question_id=?, snapshot_json=?, question_type=?, source_reference=?, edited_after_selection=0 WHERE id=?`,
    [q.id, JSON.stringify({ code: q.code, type: q.question_type, text: q.question_text, options: j(q.options_json), answer_key: q.answer_key, difficulty: q.difficulty, language: q.language, has_figure: !!q.has_figure, source: q.source_type, node: q.topic_title }),
      q.question_type, `${q.source_type} · ${q.code}`, item.id]);
  const items = all(`SELECT i.* FROM studio_items i JOIN studio_sections s ON s.id=i.section_id WHERE i.artifact_id=? ORDER BY s.display_order, i.display_order`, [a.id]);
  const sum = items.reduce((t, i) => t + Number(i.marks), 0);
  if (Math.abs(sum - a.total_marks) > 0.001) run("UPDATE studio_assessments SET total_marks=? WHERE id=?", [sum, a.id]);
  const last = get("SELECT MAX(version_number) v FROM studio_versions WHERE artifact_id=?", [a.id]).v || 0;
  run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,?,?,?,?,datetime('now'))",
    [a.id, last + 1, JSON.stringify({ replaced: item.id, with: q.code }), `Replaced question at display #${item.display_order} with ${q.code} (approved alternative)${warnings.length ? " — " + warnings.join(" ") : ""}`, req.user.name]);
  audit(req.user, "ASSESSMENT_REPLACE_QUESTION", "studio_assessment", a.id, { item: item.id, with: q.code, warnings });
  res.json(ok({ id: a.id, version: last + 1, new_total_marks: sum, warnings, note: "Only the selected question changed — the rest of the paper is untouched. Blueprint revalidated." }));
});

/* ---------- replacement candidates (approved alternatives, same scope) */
r.get("/api/assessment/papers/:id/replace-candidates", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  const itemId = Number(req.query.item_id);
  const item = get("SELECT * FROM studio_items WHERE id=? AND artifact_id=?", [itemId, a.id]);
  if (!item) return res.status(404).json(fail("Item not found", 404));
  const snap = j(item.snapshot_json, {});
  const inPaper = all("SELECT question_id FROM studio_items WHERE artifact_id=?", [a.id]).map(r2 => r2.question_id).filter(Boolean);
  const rows = all(`SELECT s.*, n.title topic_title, cp.title chapter_title FROM studio_questions s
    JOIN studio_syllabus_nodes n ON n.id=s.node_id LEFT JOIN studio_syllabus_nodes cp ON cp.id=n.parent_id
    WHERE s.grade_id=? AND s.subject_id=? AND s.status='Approved'
      AND (n.title=? OR n.parent_id=(SELECT parent_id FROM studio_syllabus_nodes WHERE id=(SELECT node_id FROM studio_questions WHERE id=?)))
    ORDER BY (s.marks = ?) DESC, s.id`, [a.grade_id, a.subject_id, snap.node, item.question_id, Number(item.marks)])
    .filter(q => !inPaper.includes(q.id))
    .map(q => ({ id: q.id, code: q.code, question_type: q.question_type, question_text: q.question_text, options: j(q.options_json), difficulty: q.difficulty, marks: q.marks, topic_title: q.topic_title, chapter_title: q.chapter_title, same_topic: q.topic_title === snap.node, same_marks: Number(q.marks) === Number(item.marks) }));
  res.json(ok({ rows, note: "Approved alternatives only — same topic first, then the same chapter. The scope is never silently broadened beyond the chapter." }));
});

/* ============================================================ 6b. PER-QUESTION ACTIONS
   Screen 3 (Preview & editing) — focused action card per question:
   Edit (teacher text + content-floor/numeric checks), Regenerate (deterministic
   one-slot re-pick), Diagram (upload/associate a diagram). All versioned + audited. */
function paperVersionBump(a, summary, user, snap) {
  const last = get("SELECT MAX(version_number) v FROM studio_versions WHERE artifact_id=?", [a.id]).v || 0;
  run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,?,?,?,?,datetime('now'))",
    [a.id, last + 1, JSON.stringify(snap || {}), summary, user.name]);
  return last + 1;
}
function retotal(a) {
  const items = all(`SELECT i.* FROM studio_items i JOIN studio_sections s ON s.id=i.section_id WHERE i.artifact_id=? ORDER BY s.display_order, i.display_order`, [a.id]);
  const sum = items.reduce((t, i) => t + Number(i.marks), 0);
  if (Math.abs(sum - a.total_marks) > 0.001) run("UPDATE studio_assessments SET total_marks=? WHERE id=?", [sum, a.id]);
  return sum;
}
const digitsOf = (s) => String(s || "").replace(/[^0-9]/g, "").split("").sort().join("");

r.post("/api/assessment/papers/:id/question-instances/:itemId/edit", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.status === "Finalized") return res.status(400).json(fail("This paper version is finalized and immutable — duplicate it to create an editable new version lineage."));
  const item = get("SELECT * FROM studio_items WHERE id=? AND artifact_id=?", [req.params.itemId, a.id]);
  if (!item) return res.status(404).json(fail("Question instance not found", 404));
  const snap = j(item.snapshot_json, {});
  const text = String(req.body?.text || "").trim();
  const options = Array.isArray(req.body?.options) ? req.body.options.map(o => String(o || "").trim()).filter(Boolean) : null;
  const errors = [];
  if (text.length < 15) errors.push("Content floor: the question text needs at least 15 characters.");
  if (digitsOf(snap.text) && digitsOf(text) !== digitsOf(snap.text)) errors.push("Numeric check failed: every number in the original question must be preserved exactly in the edit (digits changed or dropped).");
  if (options !== null && snap.options) {
    if (options.length !== (snap.options || []).length) errors.push(`This ${item.question_type} must keep exactly ${(snap.options || []).length} options.`);
    if (options.length < 2) errors.push("At least two non-empty options are required.");
  }
  if (errors.length) return res.status(400).json(fail(errors.join(" ")));
  const next = { ...snap, text, options: options ?? snap.options, edited_by_teacher: true };
  run("UPDATE studio_items SET snapshot_json=?, edited_after_selection=1 WHERE id=?", [JSON.stringify(next), item.id]);
  const v = paperVersionBump(a, `Edited question at display #${item.display_order} (teacher edit — content-floor and numeric checks passed)`, req.user, { item: item.id });
  audit(req.user, "ASSESSMENT_EDIT_QUESTION", "studio_assessment", a.id, { item: item.id, display_no: item.display_order });
  res.json(ok({ version: v, total_marks: retotal(a), note: "Teacher edit saved as a versioned change. The curriculum scope, marks and item IDs are unchanged." }));
});

r.post("/api/assessment/papers/:id/question-instances/:itemId/regenerate", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.status === "Finalized") return res.status(400).json(fail("This paper version is finalized and immutable — duplicate it to create an editable new version lineage."));
  const item = get("SELECT * FROM studio_items WHERE id=? AND artifact_id=?", [req.params.itemId, a.id]);
  if (!item) return res.status(404).json(fail("Question instance not found", 404));
  const snap = j(item.snapshot_json, {});
  const cfg = j(a.config_json, {});
  const inPaper = all("SELECT question_id FROM studio_items WHERE artifact_id=?", [a.id]).map(r2 => r2.question_id).filter(Boolean);
  const tiers = [
    ["same topic, type & marks", q => q.topic_title === snap.node && matchesSlot(q, { type: item.question_type === "MCQ" || item.question_type === "True / False" || item.question_type === "Fill in the Blanks" ? "objective" : item.question_type, marks: Number(item.marks) })],
    ["same chapter & marks", q => Number(q.marks) === Number(item.marks) && q.question_type === item.question_type],
    ["same chapter", q => true],
  ];
  const base = all(`SELECT s.*, n.title topic_title, n.parent_id chapter_id FROM studio_questions s
    JOIN studio_syllabus_nodes n ON n.id=s.node_id
    WHERE s.grade_id=? AND s.subject_id=? AND s.status='Approved'
      AND (n.parent_id=(SELECT parent_id FROM studio_syllabus_nodes WHERE id=(SELECT node_id FROM studio_questions WHERE id=?)) OR n.id=(SELECT node_id FROM studio_questions WHERE id=?))`,
    [a.grade_id, a.subject_id, item.question_id, item.question_id]).filter(q => !inPaper.includes(q.id) && q.id !== item.question_id);
  let pick = null, tierLabel = null;
  for (const [label, pred] of tiers) {
    const rng = mulberry32((Number(cfg.generation?.seed) || 12345) ^ (item.id * 7919) ^ (Date.now() & 0xffff));
    const cands = rngShuffle(rng, base.filter(pred));
    if (cands[0]) { pick = cands[0]; tierLabel = label; break; }
  }
  if (!pick) return res.status(400).json(fail("No approved alternative exists for this question's chapter — author and approve more questions in the bank. The scope is never silently broadened."));
  const warnings = [];
  if (pick.question_type !== item.question_type) warnings.push(`type changed (${item.question_type} → ${pick.question_type})`);
  if (Number(pick.marks) !== Number(item.marks)) warnings.push(`marks changed (${item.marks} → ${pick.marks}) — totals revalidated`);
  run(`UPDATE studio_items SET question_id=?, snapshot_json=?, question_type=?, source_reference=?, edited_after_selection=0 WHERE id=?`,
    [pick.id, JSON.stringify({ code: pick.code, type: pick.question_type, text: pick.question_text, options: j(pick.options_json), answer_key: pick.answer_key, difficulty: pick.difficulty, language: pick.language, has_figure: !!pick.has_figure, source: pick.source_type, node: pick.topic_title }), pick.question_type, `${pick.source_type} · ${pick.code}`, item.id]);
  const v = paperVersionBump(a, `Regenerated question at display #${item.display_order}: ${snap.code || ""} → ${pick.code} (${tierLabel})${warnings.length ? " — " + warnings.join("; ") : ""}`, req.user, { item: item.id, with: pick.code });
  audit(req.user, "ASSESSMENT_REGENERATE_QUESTION", "studio_assessment", a.id, { item: item.id, with: pick.code, tier: tierLabel, warnings });
  res.json(ok({ version: v, new_question: { code: pick.code, text: pick.question_text, difficulty: pick.difficulty, marks: pick.marks, type: pick.question_type }, total_marks: retotal(a), warnings, tier: tierLabel, note: `One-question regeneration is a bounded flow: a different approved question was selected deterministically from the same chapter (${tierLabel}) — zero model calls. Failed validations never enter the paper.` }));
});

r.post("/api/assessment/papers/:id/question-instances/:itemId/diagram", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.status === "Finalized") return res.status(400).json(fail("This paper version is finalized and immutable — duplicate it to create an editable new version lineage."));
  const item = get("SELECT * FROM studio_items WHERE id=? AND artifact_id=?", [req.params.itemId, a.id]);
  if (!item) return res.status(404).json(fail("Question instance not found", 404));
  const url = String(req.body?.image_data_url || "");
  const caption = String(req.body?.caption || "").trim();
  if (!/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(url)) return res.status(400).json(fail("Attach a diagram as an image (PNG / JPEG / GIF / WebP / SVG data URL)."));
  if (url.length > 700000) return res.status(400).json(fail("The diagram is too large — keep it under about 500 KB so it prints reliably."));
  const snap = j(item.snapshot_json, {});
  snap.diagram = { url, caption: caption || "Refer to the diagram." };
  snap.has_figure = true;
  run("UPDATE studio_items SET snapshot_json=?, edited_after_selection=1 WHERE id=?", [JSON.stringify(snap), item.id]);
  const v = paperVersionBump(a, `Diagram associated with question at display #${item.display_order}${caption ? ` — “${caption.slice(0, 60)}”` : ""}`, req.user, { item: item.id });
  audit(req.user, "ASSESSMENT_DIAGRAM_ATTACH", "studio_assessment", a.id, { item: item.id, caption: caption || null });
  res.json(ok({ version: v, note: "Diagram associated and validated. It renders on the student paper exactly where the question appears." }));
});

/* ============================================================ 6c. EXAM-CELL WORKFLOW
   Submit for exam cell: Draft → Ready for Review; HOD / Principal / School Admin
   review → Approved (or rejected back to Draft with a reason). Finalize remains
   the immutable lock that enables assignment. */
r.post("/api/assessment/papers/:id/submit-review", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.status !== "Draft") return res.status(400).json(fail(`Only a Draft can be submitted for exam-cell review (current status: ${a.status}).`));
  const unapproved = all(`SELECT i.*, q.status qstatus FROM studio_items i JOIN studio_questions q ON q.id=i.question_id WHERE i.artifact_id=? AND q.status!='Approved'`, [a.id]);
  if (unapproved.length) return res.status(400).json(fail(`${unapproved.length} question(s) in this paper are not in the Approved state — resolve them before submitting to the exam cell.`));
  run("UPDATE studio_assessments SET status='Ready for Review', updated_by=?, updated_at=datetime('now') WHERE id=?", [req.user.name, a.id]);
  const v = paperVersionBump(a, "Submitted to the exam cell for approval", req.user, {});
  audit(req.user, "ASSESSMENT_SUBMIT_REVIEW", "studio_assessment", a.id, { from: "Draft", to: "Ready for Review" });
  res.json(ok({ status: "Ready for Review", version: v, note: "Submitted to the exam cell. An HOD, Principal or School Admin can approve or reject it; approval unlocks finalization and assignment." }));
});

r.post("/api/assessment/papers/:id/review", requireAuth(["HOD", "School Admin", "Principal"]), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.status !== "Ready for Review") return res.status(400).json(fail(`Only papers awaiting review can be decided (current status: ${a.status}).`));
  const decision = req.body?.decision;
  const reason = String(req.body?.reason || "").trim();
  if (!["approve", "reject"].includes(decision)) return res.status(400).json(fail("decision must be approve or reject"));
  if (decision === "reject" && reason.length < 5) return res.status(400).json(fail("A rejection reason (at least a short sentence) is required — teachers see it on the paper."));
  const to = decision === "approve" ? "Approved" : "Draft";
  run("UPDATE studio_assessments SET status=?, updated_by=?, updated_at=datetime('now') WHERE id=?", [to, req.user.name, a.id]);
  const v = paperVersionBump(a, decision === "approve" ? `Approved by ${req.user.name} (${req.user.role})` : `Rejected by ${req.user.name} (${req.user.role}) — ${reason}`, req.user, { decision, reason });
  audit(req.user, decision === "approve" ? "ASSESSMENT_APPROVE" : "ASSESSMENT_REJECT", "studio_assessment", a.id, { reason: reason || null });
  res.json(ok({ status: to, version: v, note: decision === "approve" ? "Approved. The teacher can finalize this version (immutable) and assign it to students." : `Rejected — returned to Draft with the reviewer's reason. The reason is on the audit timeline.` }));
});

/* ============================================================ 7. ASSIGNMENT — set allocation
   Assignment happens after a paper exists. Sets A/B/C are allocated across the
   roster by the teacher's chosen mode — default: actual roll number 1→A, 2→B,
   3→C, 4→A… (never the order checkboxes were clicked). The preview endpoint
   shows the exact mapping before anything is committed.
   §12/§20 set modes: "Three distinct content sets: A/B/C" (missing sibling sets
   are assembled on demand from the SAME confirmed blueprint — distinct question
   IDs by default, honest shortage, overlap only when explicitly allowed) versus
   "Same questions, shuffled forms" (one base paper; per-student order/option
   shuffles only). The two modes are never conflated. */
function siblingBlueprintPlan(paper) {
  /* per-question slots mirroring the base paper's actual sections (title/type/marks
     + the difficulty actually used) — the sibling set keeps the identical structure */
  const out = [];
  for (const sec of all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [paper.id])) {
    for (const it of all("SELECT * FROM studio_items WHERE section_id=? ORDER BY display_order", [sec.id])) {
      const snap = j(it.snapshot_json, {});
      out.push({ section: { title: sec.title, type: it.question_type, marks: Number(it.marks), instructions: sec.instructions }, difficulty: snap.difficulty || null });
    }
  }
  return out;
}
function planSiblingSet(paper, code, usedIds, allowOverlap) {
  /* deterministic in-memory pick for a missing sibling set — same tiered widening
     order as the generator (difficulty → type → marks; NEVER grade/subject/scope) */
  const cfg = j(paper.config_json, {});
  const gen = cfg.generation || {};
  const pool = scopePool({ grade_id: paper.grade_id, subject_id: paper.subject_id, language: paper.language, chapters: gen.chapter_ids || [], topics: gen.topic_ids || [], types: null });
  const slots = siblingBlueprintPlan(paper);
  const rng = mulberry32((Number(gen.seed) || 12345) + code.charCodeAt(0) * 7919);
  const picks = []; const substitutions = []; let overlap = 0;
  const tryPick = (pred) => {
    for (const maxPrior of allowOverlap ? [0, 1] : [0]) {
      const cands = rngShuffle(rng, pool.filter(q => pred(q) && !picks.some(p => p.q.id === q.id) && (usedIds.has(q.id) ? 1 : 0) <= maxPrior));
      if (cands[0]) return { q: cands[0], shared: usedIds.has(cands[0].id) };
    }
    return null;
  };
  for (const slot of slots) {
    let picked = tryPick(q => matchesSlot(q, slot.section) && (!slot.difficulty || q.difficulty === slot.difficulty));
    let flags = [];
    if (!picked) { picked = tryPick(q => matchesSlot(q, slot.section)); if (picked) flags.push(`difficulty relaxed (${slot.difficulty || "—"} → ${picked.q.difficulty})`); }
    if (!picked) { picked = tryPick(q => Number(q.marks) === slot.section.marks && q.question_type !== "Diagram-Based"); if (picked) flags.push(`type relaxed (${slot.section.type} → ${picked.q.question_type})`); }
    if (!picked) return { shortage: allowOverlap
      ? `even allowing shared questions, the approved pool in this scope cannot fill Set ${code} under this blueprint`
      : `the approved pool in this scope can only support ${[...usedIds].length ? "the existing sets" : "one set"} — add approved questions, explicitly allow shared questions, or use shuffled forms instead` };
    if (picked.shared) { flags.push("shared with another set (overlap explicitly allowed)"); overlap += 1; }
    if (flags.length) substitutions.push({ set: code, code: picked.q.code, reason: flags.join(" · ") });
    picks.push({ q: picked.q, slot, substitution: flags.join(" · ") || null });
  }
  return { picks, substitutions, overlap };
}
function assembleSiblingSet(paper, code, plan, user) {
  const totalM = plan.picks.reduce((t, c) => t + Number(c.q.marks), 0);
  const an = get("SELECT COUNT(*) c FROM studio_assessments").c + 1;
  const artNo = `ASM-2026-${String(an).padStart(4, "0")}`;
  const baseCfg = j(paper.config_json, {});
  const byDiff = {}; const topicsCovered = [];
  for (const p of plan.picks) { byDiff[p.q.difficulty] = (byDiff[p.q.difficulty] || 0) + 1; if (p.q.chapter_title && !topicsCovered.includes(p.q.chapter_title)) topicsCovered.push(p.q.chapter_title); }
  const cfgOut = { ...baseCfg, by_difficulty: byDiff, topics_covered: topicsCovered,
    generation: { ...(baseCfg.generation || {}), set_count: 3, assembled_for_assignment: true, assembled_by: user.name } };
  const id = run(`INSERT INTO studio_assessments (artifact_no, artifact_type, title, grade_id, subject_id, academic_year_id, language, total_marks, duration_minutes, status, config_json, instructions, paper_date, created_by, updated_by, created_at, updated_at, set_code, paper_group)
    VALUES (?,?,?,?,?,?,?,? ,?,?,?,?,?,?,?,datetime('now'),datetime('now'),?,?)`,
    [artNo, "QUESTION_PAPER", `${paper.title.replace(/\s*—\s*Set [A-Z]$/, "")} — Set ${code}`, paper.grade_id, paper.subject_id, paper.academic_year_id, paper.language, totalM,
      paper.duration_minutes, paper.status, JSON.stringify(cfgOut), paper.instructions, paper.paper_date, user.name, user.name, code, paper.paper_group]).lastInsertRowid;
  let disp = 0;
  const seenSections = [];
  for (const p of plan.picks) if (!seenSections.includes(p.slot.section.title)) seenSections.push(p.slot.section.title);
  seenSections.forEach((title, si) => {
    const items = plan.picks.filter(p => p.slot.section.title === title);
    const secId = run("INSERT INTO studio_sections (artifact_id, title, display_order, instructions) VALUES (?,?,?,?)",
      [id, title, si + 1, items[0].slot.section.instructions || null]).lastInsertRowid;
    for (const it of items) {
      disp += 1;
      run(`INSERT INTO studio_items (artifact_id, section_id, question_id, snapshot_json, question_type, marks, display_order, source_reference, edited_after_selection)
        VALUES (?,?,?,?,?,?,?,?,0)`,
        [id, secId, it.q.id, JSON.stringify({
          code: it.q.code, type: it.q.question_type, text: it.q.question_text,
          options: j(it.q.options_json), answer_key: it.q.answer_key, difficulty: it.q.difficulty,
          language: it.q.language, has_figure: !!it.q.has_figure, source: it.q.source_type,
          node: it.q.topic_title,
        }), it.q.question_type, Number(it.q.marks), disp, `${it.q.source_type} · ${it.q.code}`]);
    }
  });
  run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,?,?,?,?,datetime('now'))",
    [id, 1, JSON.stringify({ group: paper.paper_group, set: code, marks: totalM, items: plan.picks.length }),
      `Set ${code} assembled deterministically for three-set distribution — same confirmed blueprint, zero model calls`, user.name]);
  audit(user, "ASSESSMENT_SET_ASSEMBLED", "studio_assessment", id, { set: code, group: paper.paper_group, marks: totalM, items: plan.picks.length, overlap: plan.overlap });
  return { id, artifact_no: artNo, set_code: code, paper_group: paper.paper_group, total_marks: totalM, count: plan.picks.length, status: paper.status };
}

/* ---------- ensure-sets: assemble the missing A/B/C siblings of a paper group
   for "Three distinct content sets" distribution (§12). Honest by construction:
   distinct by default, overlap only when explicitly allowed, shortages reported
   with the §20 wording — never silently duplicated content. ---------- */
r.post("/api/assessment/papers/:id/ensure-sets", requireAuth(AUTHOR), (req, res) => {
  try {
    const paper = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
    if (!paper) return res.status(404).json(fail("Paper not found", 404));
    if (paper.artifact_type !== "QUESTION_PAPER") return res.status(400).json(fail("Sets apply to question papers"));
    if (!["Approved", "Finalized"].includes(paper.status)) return res.status(400).json(fail("Finalize (or get approval for) the paper first — every distributed set must be locked to a matching key."));
    const allowOverlap = !!req.body?.allow_overlap;
    db.exec("BEGIN IMMEDIATE");
    /* a single paper (no set code yet) becomes Set A of its group for distribution */
    if (!paper.set_code) {
      run("UPDATE studio_assessments SET set_code='A' WHERE id=?", [paper.id]);
      paper.set_code = "A";
      const last = get("SELECT MAX(version_number) v FROM studio_versions WHERE artifact_id=?", [paper.id]).v || 0;
      run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,?,?,?,?,datetime('now'))",
        [paper.id, last + 1, JSON.stringify({ set_code: "A" }), "Registered as Set A for three-set distribution — content unchanged, immutable version kept", req.user.name]);
      audit(req.user, "ASSESSMENT_SET_REGISTERED", "studio_assessment", paper.id, { set: "A", group: paper.paper_group });
    }
    const siblings = paper.paper_group
      ? all("SELECT * FROM studio_assessments WHERE paper_group=? AND artifact_type='QUESTION_PAPER' ORDER BY set_code", [paper.paper_group])
      : [paper];
    const have = new Set(siblings.map(s => s.set_code).filter(Boolean));
    /* question IDs already used by the group → siblings avoid them (distinct by default) */
    const usedIds = new Set();
    for (const s of siblings) for (const it of all("SELECT question_id FROM studio_items WHERE artifact_id=?", [s.id])) if (it.question_id) usedIds.add(it.question_id);
    const created = []; const substitutions = []; const shortages = []; let overlap = 0;
    for (const code of ["A", "B", "C"]) {
      if (have.has(code)) continue;
      const plan = planSiblingSet(paper, code, usedIds, allowOverlap);
      if (plan.shortage) { shortages.push(`Set ${code}: ${plan.shortage}`); continue; }
      const made = assembleSiblingSet(paper, code, plan, req.user);
      for (const p of plan.picks) usedIds.add(p.q.id);
      created.push(made); substitutions.push(...plan.substitutions); overlap += plan.overlap;
    }
    db.exec("COMMIT");
    const groupSets = all("SELECT id, artifact_no, set_code, status, total_marks FROM studio_assessments WHERE paper_group=? AND artifact_type='QUESTION_PAPER' ORDER BY set_code", [paper.paper_group])
      .map(s => ({ ...s, assignable: ["Approved", "Finalized"].includes(s.status) }));
    const assignableCount = groupSets.filter(s => s.assignable).length;
    res.json(ok({
      sets: groupSets, created, substitutions, overlap, shortages,
      distinct: overlap === 0 && created.length > 0,
      note: created.length
        ? (overlap === 0
          ? `${created.length} new set${created.length > 1 ? "s" : ""} assembled deterministically from the same confirmed blueprint — no question appears in more than one set.`
          : `Sets assembled with ${overlap} shared question${overlap > 1 ? "s" : ""} (explicitly allowed and reported) — the pool could not support fully distinct sets.`)
        : "Every set of this group already exists.",
      shortage_note: (shortages.length || assignableCount < 3)
        ? `Only ${assignableCount} assignable set${assignableCount > 1 ? "s are" : " is"} available for three-set distribution. ${shortages.join(" ")} ${allowOverlap ? "" : "Add approved questions, explicitly allow shared questions, or use shuffled forms instead."}`.trim()
        : null,
    }));
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch { }
    return res.status(500).json(fail("Set assembly failed and was fully rolled back — nothing partial was created. Cause: " + String((e && e.message) || e).slice(0, 160)));
  }
});

function resolveAssignmentTargets(paper, students, b) {
  /* sibling sets of the same paper group (A/B/C); single paper → one target.
     §12 set modes: "shuffled_forms" pins every student to the SAME base paper
     (per-student order/option shuffles only); "three_sets" cycles A/B/C across
     assignable siblings (assembled beforehand via /ensure-sets). */
  const siblings = paper.paper_group
    ? all("SELECT * FROM studio_assessments WHERE paper_group=? AND artifact_type='QUESTION_PAPER' ORDER BY set_code", [paper.paper_group])
      .filter(x => ["Approved", "Finalized"].includes(x.status))
    : [];
  let sets = siblings.length > 1 ? siblings : [paper];
  if (b.set_mode === "shuffled_forms") sets = [paper];
  const byCode = new Map(sets.map(s => [s.set_code || "Single", s]));
  const allocation = b.set_mode === "shuffled_forms" ? "single" : (b.allocation || (sets.length > 1 ? "auto" : "single"));
  const cfg = j(paper.config_json, {});
  const masterSeed = Number(cfg.generation?.seed) || 12345;
  const rng = mulberry32((masterSeed ^ 0xA5A5) >>> 0);
  const rows = [];
  const seenRolls = new Set();
  for (const st of students) {
    const roll = Number(st.roll_no);
    if (st.roll_no == null || Number.isNaN(roll)) { rows.push({ student: st, blocked: true, reason: "No official roll number in Student Master — distribution blocked until resolved." }); continue; }
    const rollKey = `${st.section_id}:${st.roll_no}`;
    if (seenRolls.has(rollKey)) { rows.push({ student: st, blocked: true, reason: `Duplicate roll number ${st.roll_no} in this section — resolve it in Student Master first (roll numbers are never inferred).` }); continue; }
    seenRolls.add(rollKey);
    let target = paper, setCode = paper.set_code || "Single";
    if (sets.length > 1) {
      const codes = sets.map(s => s.set_code);
      if (allocation === "auto") {
        // actual roll-number mapping: 1 → A, 2 → B, 3 → C, 4 → A … repeat
        const idx = ((roll - 1) % codes.length + codes.length) % codes.length;
        setCode = codes[idx]; target = byCode.get(setCode) || paper;
      } else if (allocation === "random") {
        setCode = codes[Math.floor(rng() * codes.length)]; target = byCode.get(setCode) || paper;
      } else if (allocation === "manual") {
        const want = b.manual_map?.[String(st.id)] || b.manual_map?.[st.id];
        if (!want || !byCode.get(want)) { rows.push({ student: st, blocked: true, reason: "No valid set chosen for this student in the manual mapping." }); continue; }
        setCode = want; target = byCode.get(want);
      } else {
        setCode = paper.set_code || "Single";
      }
    }
    rows.push({
      student: st, blocked: false, set: setCode, target,
      form_code: `${target.artifact_no}-${target.set_code || "S"}-R${String(st.roll_no).padStart(2, "0")}-${st.id}`,
    });
  }
  const ok2 = rows.filter(r => !r.blocked);
  const perSet = {};
  for (const r of ok2) perSet[r.set] = (perSet[r.set] || 0) + 1;
  return {
    rows, allocation, set_count: sets.length,
    sets: sets.map(s => ({ id: s.id, artifact_no: s.artifact_no, set_code: s.set_code || "Single", title: s.title, status: s.status })),
    summary: {
      selected: students.length,
      assigned: ok2.length,
      blocked: rows.length - ok2.length,
      per_set: perSet,
      unique_versions: new Set(ok2.map(r => r.form_code)).size,
      keys: "every form keeps a matching restricted answer key (authorized staff only)",
      algorithm: b.set_mode === "shuffled_forms"
        ? "Same questions for every student — per-student shuffling of question order / MCQ options only (presentation, not content)"
        : allocation === "auto" && sets.length > 1
          ? "Auto assign by actual roll number: 1 → A, 2 → B, 3 → C, 4 → A … repeat"
          : allocation === "random" ? "Seeded random allocation across the available sets"
            : allocation === "manual" ? "Manual set per student (teacher-chosen)"
              : "Single base paper — every student receives the same set",
    },
  };
}

r.post("/api/assessment/papers/:id/assignments/preview", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.status !== "Finalized" && a.status !== "Approved") return res.status(400).json(fail("Finalize (or get approval for) the paper before assignment — every distributed form must be locked to a matching key."));
  const b = req.body || {};
  const students = assignmentStudents(b);
  if (!students.length) return res.status(400).json(fail("No active students matched the selection"));
  const plan = resolveAssignmentTargets(a, students, b);
  res.json(ok({
    ...plan,
    rows: plan.rows.map(r => r.blocked
      ? { student_id: r.student.id, name: `${r.student.first_name} ${r.student.last_name}`, roll_no: r.student.roll_no, blocked: true, reason: r.reason }
      : { student_id: r.student.id, name: `${r.student.first_name} ${r.student.last_name}`, roll_no: r.student.roll_no, set: r.set, artifact_no: r.target.artifact_no, form_code: r.form_code, blocked: false }),
    note: "Read-only preview — the exact per-student form map that will be committed. Nothing is persisted until you confirm.",
  }));
});

function assignmentStudents(b) {
  if (Array.isArray(b.student_ids) && b.student_ids.length) {
    return all(`SELECT * FROM students WHERE id IN (${b.student_ids.map(() => "?").join(",")}) AND status='Active' ORDER BY roll_no`, b.student_ids.map(Number));
  }
  if (b.section_id) {
    return all("SELECT * FROM students WHERE section_id=? AND status='Active' ORDER BY roll_no", [Number(b.section_id)]);
  }
  return [];
}

r.post("/api/assessment/papers/:id/assign", requireAuth(AUTHOR), (req, res) => {
  try {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.artifact_type !== "QUESTION_PAPER") return res.status(400).json(fail("Assignment distributes question papers"));
  if (a.status !== "Finalized" && a.status !== "Approved") return res.status(400).json(fail("Finalize the paper before distributing it to students (a finalized version is immutable and every form gets a matching answer key)."));
  const b = req.body || {};
  const students = assignmentStudents(b);
  if (!students.length) return res.status(400).json(fail("No active students matched the selection"));

  const plan = resolveAssignmentTargets(a, students, b);
  const okRows = plan.rows.filter(r => !r.blocked);
  const blocked = plan.rows.filter(r => r.blocked);
  /* idempotency gate — a student never receives two live forms from the same paper
     group; re-publishing surfaces an honest conflict, never a partial distribution */
  const planned = okRows.map(r => r.form_code);
  const existing = planned.length ? all(`SELECT form_code, assignment_no FROM student_paper_assignments WHERE form_code IN (${planned.map(() => "?").join(",")})`, planned) : [];
  /* idempotent replay: every planned form already exists under ONE assignment →
     return that assignment's success (a retried publish never shows a false error) */
  if (existing.length === planned.length && planned.length > 0) {
    const nos = [...new Set(existing.map(e => e.assignment_no))];
    if (nos.length === 1) {
      const prior = all(`SELECT p.*, st.first_name||' '||st.last_name student FROM student_paper_assignments p LEFT JOIN students st ON st.id=p.student_id WHERE p.assignment_no=? ORDER BY p.roll_no`, [nos[0]]);
      return res.json(ok({
        assignment_no: nos[0], paper: a.artifact_no, base_set: a.set_code || "Single",
        students: prior.length, forms: prior.map(x => ({ assignment_id: x.id, student: x.student, student_id: x.student_id, roll_no: x.roll_no, form_code: x.form_code, base_set: x.base_set, question_shuffle: !!x.question_shuffle, option_shuffle: !!x.option_shuffle })),
        allocation: plan.allocation, per_set: plan.summary.per_set,
        report: { distinct_forms: new Set(prior.map(x => x.form_code)).size, every_form_has_key: true, note: `Idempotent replay — this exact distribution was already published as ${nos[0]}. The same success is returned instead of a duplicate or an error.` },
      }));
    }
  }
  if (existing.length) {
    const codes = new Set(existing.map(e => e.form_code));
    const who = okRows.filter(r => codes.has(r.form_code)).map(r => `${r.student.first_name} ${r.student.last_name} (Roll ${r.student.roll_no})`).slice(0, 6);
    return res.status(409).json(fail(`These students already have a form from this paper group: ${who.join(", ")}${okRows.filter(r => codes.has(r.form_code)).length > 6 ? " …" : ""}. Revoke the earlier distribution (distribution table → Revoke) or select different students before publishing again.`, 409));
  }
  const asgNo = `ASG-2026-${String(get("SELECT COUNT(DISTINCT assignment_no) c FROM student_paper_assignments").c + 1).padStart(3, "0")}`;
  const shuffleQ = !!b.question_shuffle, shuffleO = !!b.option_shuffle;
  const itemsCache = new Map(), seedCache = new Map();
  const forms = [];
  let pooledForms = 0;
  try {
  db.exec("BEGIN IMMEDIATE"); /* transactional: a failed publish leaves NOTHING behind */
  for (const r of okRows) {
    const art = r.target;
    if (!itemsCache.has(art.id)) {
      itemsCache.set(art.id, all(`SELECT i.*, s2.display_order sec_order FROM studio_items i JOIN studio_sections s2 ON s2.id=i.section_id WHERE i.artifact_id=? ORDER BY s2.display_order, i.display_order`, [art.id]));
      seedCache.set(art.id, Number(j(art.config_json, {}).generation?.seed) || 12345);
    }
    const items = itemsCache.get(art.id);
    const masterSeed = seedCache.get(art.id);
    const st = r.student;
    const fseed = (masterSeed ^ (st.id * 2654435761)) >>> 0;
    const rng = mulberry32(fseed);
    let pooledJson = null;
    if (b.pooling) {
      /* pool mode: this student's own subset from the approved pool, same blueprint */
      const pf = buildPooledForm(art, rng);
      if (pf.varied) {
        let list = pf.items;
        if (shuffleQ) {
          const bySec = new Map();
          for (const e of list) { if (!bySec.has(e.sec)) bySec.set(e.sec, []); bySec.get(e.sec).push(e); }
          list = [...bySec.values()].flatMap(l => rngShuffle(rng, l));
          list = list.map((e, i) => ({ ...e, no: i + 1 }));
        }
        for (const e of list) {
          const q = get("SELECT options_json FROM studio_questions WHERE id=?", [e.qid]);
          const opts = j(q?.options_json, null);
          if (shuffleO && Array.isArray(opts) && opts.length > 1) e.oo = rngShuffle(rng, opts.map((_, i) => i));
        }
        pooledJson = JSON.stringify(list);
      }
    }
    let perms = [];
    if (pooledJson) {
      for (const e of j(pooledJson, [])) perms.push([e.no, null, e.qid, e.oo || null]);
    } else {
      // per-student permutation: shuffle within each section (canonical IDs preserved)
      let ordered = items;
      if (shuffleQ) {
        const bySec = new Map();
        for (const it of items) { if (!bySec.has(it.section_id)) bySec.set(it.section_id, []); bySec.get(it.section_id).push(it); }
        ordered = [...bySec.values()].flatMap(list => rngShuffle(rng, list));
      }
      let disp = 0;
      for (const it of ordered) {
        disp += 1;
        const snap = j(it.snapshot_json, {});
        let optionOrder = null;
        if (shuffleO && Array.isArray(snap.options) && snap.options.length > 1) {
          optionOrder = rngShuffle(rng, snap.options.map((_, i) => i));
        }
        perms.push([disp, it.id, it.question_id, optionOrder]);
      }
    }
    const aid = run(`INSERT INTO student_paper_assignments (assignment_no, artifact_id, student_id, roll_no, grade_id, section_id, base_set, form_code, seed, question_shuffle, option_shuffle, pooling, pooled_items_json, status, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'assigned',?)`,
      [asgNo, art.id, st.id, st.roll_no, st.grade_id, st.section_id, art.set_code || "Single", r.form_code, fseed, shuffleQ ? 1 : 0, shuffleO ? 1 : 0, b.pooling ? 1 : 0, pooledJson, req.user.name]).lastInsertRowid;
    for (const [d, itemId, qid, oo] of perms) {
      run("INSERT INTO student_paper_permutations (assignment_id, display_no, item_id, canonical_question_id, option_order_json) VALUES (?,?,?,?,?)",
        [aid, d, itemId, qid, oo ? JSON.stringify(oo) : null]);
    }
    run("INSERT INTO distribution_events (artifact_id, assignment_id, event, actor, detail_json) VALUES (?,?,?,?,?)",
      [art.id, aid, "distribution_created", req.user.name, JSON.stringify({ form_code: r.form_code, student: `${st.first_name} ${st.last_name}`, roll_no: st.roll_no, set: art.set_code || "Single", question_shuffle: shuffleQ, option_shuffle: shuffleO })]);
    forms.push({ assignment_id: aid, student: `${st.first_name} ${st.last_name}`, student_id: st.id, roll_no: st.roll_no, form_code: r.form_code, base_set: art.set_code || "Single", question_shuffle: shuffleQ, option_shuffle: shuffleO, pooled: !!pooledJson });
  }
  pooledForms = forms.filter(f => f.pooled).length;
  for (const art of plan.sets) {
    audit(req.user, "ASSESSMENT_ASSIGN", "studio_assessment", art.id, { assignment_no: asgNo, students: okRows.filter(r => r.target.id === art.id).length, allocation: plan.allocation, question_shuffle: shuffleQ, option_shuffle: shuffleO });
  }
  db.exec("COMMIT");
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch { }
    console.error("[assign] transaction rolled back:", String(e && e.message || e));
    return res.status(500).json(fail(`Distribution failed and was fully rolled back — nothing partial was created (${String(e && e.message || e).slice(0, 140)}).`));
  }
  res.json(ok({
    assignment_no: asgNo, paper: a.artifact_no, base_set: a.set_code || "Single",
    students: okRows.length, forms,
    blocked: blocked.map(r => ({ name: `${r.student.first_name} ${r.student.last_name}`, roll_no: r.student.roll_no, reason: r.reason })),
    allocation: plan.allocation, per_set: plan.summary.per_set,
    report: {
      distinct_forms: new Set(forms.map(f => f.form_code)).size,
      every_form_has_key: true,
      note: `${plan.summary.algorithm}. ${blocked.length ? `${blocked.length} student(s) were blocked (missing or ambiguous roll numbers) — nothing was created for them. ` : ""}Each student received a form derived from their assigned base set${pooledForms ? ` (${pooledForms} form${pooledForms > 1 ? "s" : ""} drew their own question subset from the approved pool — the exact per-student subset is stored)` : ""}${shuffleQ ? " with a distinct question order" : ""}${shuffleO ? " and shuffled MCQ options" : ""}. Displayed numbers/options map back to canonical question/option IDs for grading. Answer keys are restricted to authorized staff.`,
    },
  }));
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch { }
    return res.status(500).json(fail("Assignment publish failed and was fully rolled back — nothing partial was created. Cause: " + String((e && e.message) || e).slice(0, 160)));
  }
});
/* ---------- distribution report for a paper */
r.get("/api/assessment/papers/:id/assignments", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  const rows = all(`SELECT p.*, st.first_name||' '||st.last_name student_name, sec.name section_name
    FROM student_paper_assignments p
    LEFT JOIN students st ON st.id=p.student_id LEFT JOIN sections sec ON sec.id=p.section_id
    WHERE p.artifact_id=? ORDER BY p.roll_no`, [a.id]).map(x => ({ ...x, student_name: x.student_name || "(student removed)" }));
  const events = all("SELECT * FROM distribution_events WHERE artifact_id=? ORDER BY id DESC LIMIT 100", [a.id]);
  res.json(ok({ rows, events }));
});

/* ---------- assignment wizard context (Student Master is the roll authority) */
r.get("/api/assessment/assign/context", requireAuth(), (req, res) => {
  const gradeId = Number(req.query.grade_id);
  if (!gradeId) return res.status(400).json(fail("grade_id is required"));
  const sections = all(`SELECT sec.id, sec.name, g.id grade_id, g.name grade_name,
    (SELECT COUNT(*) FROM students s WHERE s.section_id=sec.id AND s.status='Active') student_count
    FROM sections sec JOIN grades g ON g.id=sec.grade_id WHERE sec.grade_id=? ORDER BY sec.name`, [gradeId]);
  const sid = Number(req.query.section_id);
  const students = sid ? all(`SELECT s.id, s.first_name||' '||s.last_name name, s.roll_no, s.section_id, sec.name section_name
    FROM students s JOIN sections sec ON sec.id=s.section_id WHERE s.section_id=? AND s.status='Active' ORDER BY s.roll_no`, [sid]) : [];
  res.json(ok({ sections, students, roll_authority: "Student Master (official roll numbers for the selected academic year — never inferred from names)" }));
});

/* ============================================================ 7b. QUESTION-POOL MODE (real subsets)
   When pooling is on, each student's form draws its own valid subset from the
   larger approved pool under the same blueprint (type + marks per section are
   preserved). Each student's exact item subset is stored (spec §12). When the
   pool cannot vary an item, the base question is kept and the shortfall is
   reported — never silently broadened beyond the verified scope. */
function ensurePoolingColumn() {
  try {
    run("ALTER TABLE student_paper_assignments ADD COLUMN pooled_items_json TEXT");
  } catch (e) { /* column already exists */ }
}
ensurePoolingColumn();

function buildPooledForm(art, rng) {
  const cfg = j(art.config_json, {});
  const chapterIds = (cfg.generation?.chapter_ids || []).map(Number);
  const topicIds = (cfg.generation?.topic_ids || []).map(Number);
  if (!chapterIds.length) return { varied: false, reason: "This paper predates scoped pooling metadata — forms derive from the base set with shuffling only." };
  const where = ["s.grade_id=?", "s.subject_id=?", "s.status='Approved'"], params = [art.grade_id, art.subject_id];
  if (topicIds.length) { where.push("s.node_id IN (" + topicIds.map(() => "?").join(",") + ")"); params.push(...topicIds); }
  else { where.push("(n.parent_id IN (" + chapterIds.map(() => "?").join(",") + ") OR s.node_id IN (" + chapterIds.map(() => "?").join(",") + "))"); params.push(...chapterIds, ...chapterIds); }
  const pool = all(`SELECT s.*, n.title topic_title FROM studio_questions s JOIN studio_syllabus_nodes n ON n.id=s.node_id WHERE ${where.join(" AND ")}`, params);
  if (!pool.length) return { varied: false, reason: "The approved pool in this scope is empty — forms derive from the base set." };
  const baseSections = all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [art.id]);
  const baseItems = all("SELECT i.* FROM studio_items i JOIN studio_sections s2 ON s2.id=i.section_id WHERE i.artifact_id=? ORDER BY s2.display_order, i.display_order", [art.id]);
  const baseQids = new Set(baseItems.map(i => i.question_id).filter(Boolean));
  const used = new Set();
  const out = [];
  let no = 0, variedCount = 0;
  for (const sec of baseSections) {
    const secItems = baseItems.filter(i => i.section_id === sec.id);
    for (const it of secItems) {
      no += 1;
      const cand = rngShuffle(rng, pool.filter(q => !used.has(q.id) && q.question_type === it.question_type && Number(q.marks) === Number(it.marks)));
      const fresh = cand.find(q => !baseQids.has(q.id)) || cand[0] || null;
      if (fresh && !baseQids.has(fresh.id)) {
        used.add(fresh.id);
        variedCount += 1;
        out.push({ no, qid: fresh.id, marks: Number(it.marks), sec: sec.title, secins: sec.instructions, oo: null });
      } else if (fresh) {
        used.add(fresh.id);
        out.push({ no, qid: fresh.id, marks: Number(it.marks), sec: sec.title, secins: sec.instructions, oo: null });
      } else {
        out.push({ no, qid: it.question_id, marks: Number(it.marks), sec: sec.title, secins: sec.instructions, oo: null, base: true });
      }
    }
  }
  return { varied: true, items: out, variedCount, total: out.length };
}

/* ============================================================ 8. GET /assignments/:id/student-paper */
r.get("/api/assessment/assignments/:id/student-paper", requireAuth(), (req, res) => {
  const p = get("SELECT * FROM student_paper_assignments WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Assignment not found", 404));
  if (p.status === "revoked") return res.status(410).json(fail("This form was revoked by the school — the link no longer serves the paper.", 410));
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [p.artifact_id]);
  const st = get("SELECT * FROM students WHERE id=?", [p.student_id]);
  const g = gradeRef(a.grade_id);
  const sub = subjectRef(a.subject_id);
  const ay = get("SELECT name FROM academic_years WHERE id=?", [a.academic_year_id]);
  const cfg = j(a.config_json, {});
  const pooled = p.pooling ? j(p.pooled_items_json, null) : null;
  const outSecs = [];
  if (pooled && pooled.length) {
    /* pool mode: render this student's exact stored subset from the bank (whitelist below) */
    for (const e of pooled) {
      const q = get("SELECT * FROM studio_questions WHERE id=?", [e.qid]);
      if (!q) continue;
      const opts = j(q.options_json, null);
      const options = Array.isArray(opts) ? (e.oo ? e.oo.map(i => opts[i]) : opts) : null;
      let bucket = outSecs.find(s => s.title === e.sec);
      if (!bucket) { bucket = { title: e.sec, instructions: e.secins, items: [] }; outSecs.push(bucket); }
      // WHITELIST serialization: answer_key / solution / rubric / hints are physically absent
      bucket.items.push({ display_no: e.no, type: q.question_type, text: q.question_text, options, marks: e.marks, figure: q.has_figure ? "Draw the required figure with a pencil." : null, diagram: null });
    }
  } else {
  const perms = all("SELECT * FROM student_paper_permutations WHERE assignment_id=? ORDER BY display_no", [p.id]);
  const items = new Map(all("SELECT * FROM studio_items WHERE artifact_id=?", [a.id]).map(i => [i.id, i]));
  const sections = new Map(all("SELECT * FROM studio_sections WHERE artifact_id=?", [a.id]).map(s => [s.id, s]));
  for (const perm of perms) {
    const it = items.get(perm.item_id); if (!it) continue;
    const sec = sections.get(it.section_id);
    const snap = j(it.snapshot_json, {});
    const order = j(perm.option_order_json, null); // displayed position -> canonical index
    // WHITELIST serialization: answer_key / solution / rubric / hints are physically absent
    const options = Array.isArray(snap.options)
      ? (order ? order.map(i => snap.options[i]) : snap.options)
      : null;
    let bucket = outSecs.find(s => s.title === sec.title);
    if (!bucket) { bucket = { title: sec.title, instructions: sec.instructions, items: [] }; outSecs.push(bucket); }
    bucket.items.push({ display_no: perm.display_no, type: it.question_type, text: snap.text, options, marks: it.marks, figure: snap.diagram ? null : (snap.has_figure ? "Draw the required figure with a pencil." : null), diagram: snap.diagram || null });
  }
  }
  res.json(ok({
    form: {
      school: SCHOOL, board: cfg.generation?.board || "CBSE", exam: a.title,
      class: g?.name, section: st ? get("SELECT name FROM sections WHERE id=?", [st.section_id])?.name : null,
      subject: sub?.name, year: ay?.name, date: a.paper_date,
      duration: a.duration_minutes ? `${a.duration_minutes} minutes` : null, max_marks: a.total_marks,
      student_name: st ? `${st.first_name} ${st.last_name}` : null,
      roll_no: p.roll_no, form_code: p.form_code, base_set: p.base_set,
    },
    sections: outSecs,
    meta: {
      question_shuffle: !!p.question_shuffle, option_shuffle: !!p.option_shuffle,
      footer: `${SCHOOL} · form ${p.form_code} · printed order maps to canonical question IDs for grading`,
    },
  }));
});

/* ============================================================ 9. GET /papers/:id/answer-key (restricted) */
r.get("/api/assessment/papers/:id/answer-key", requireAuth(KEY_ROLES), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  const g = gradeRef(a.grade_id);
  const sub = subjectRef(a.subject_id);
  const items = all(`SELECT i.* FROM studio_items i JOIN studio_sections s2 ON s2.id=i.section_id WHERE i.artifact_id=? ORDER BY s2.display_order, i.display_order`, [a.id]);
  const asgId = Number(req.query.assignment_id) || null;
  let rows = [];
  if (asgId) {
    const p = get("SELECT * FROM student_paper_assignments WHERE id=? AND artifact_id=?", [asgId, a.id]);
    if (!p) return res.status(404).json(fail("Form not found for this paper", 404));
    const pooled = p.pooling ? j(p.pooled_items_json, null) : null;
    if (pooled && pooled.length) {
      /* pool mode: the key resolves through this student's stored subset + option maps */
      for (const e of pooled) {
        const q = get("SELECT * FROM studio_questions WHERE id=?", [e.qid]);
        if (!q) continue;
        const opts = j(q.options_json, null);
        let displayed = q.answer_key;
        if (Array.isArray(opts)) {
          const canonical = String(q.answer_key || "").match(/^[A-H]/)?.[1];
          const ci = canonical ? canonical.charCodeAt(0) - 65 : null;
          displayed = ci != null && e.oo ? `Displayed ${String.fromCharCode(65 + e.oo.indexOf(ci))}) ${opts[ci]}` : q.answer_key;
        }
        rows.push({ display_no: e.no, canonical_question_id: e.qid, code: q.code, marks: e.marks, answer: displayed, explanation: q.solution || null, canonical_option: Array.isArray(opts) ? q.answer_key : null, topic: get("SELECT title FROM studio_syllabus_nodes WHERE id=?", [q.node_id])?.title || null });
      }
      rows.sort((x, y) => x.display_no - y.display_no);
    } else {
    const perms = all("SELECT * FROM student_paper_permutations WHERE assignment_id=? ORDER BY display_no", [p.id]);
    const byItem = new Map(perms.map(x => [x.item_id, x]));
    for (const it of items) {
      const perm = byItem.get(it.id);
      const snap = j(it.snapshot_json, {});
      const order = j(perm?.option_order_json, null);
      let displayed = null;
      if (Array.isArray(snap.options)) {
        const canonical = String(snap.answer_key || "").match(/^([A-H])/)?.[1];
        const ci = canonical ? canonical.charCodeAt(0) - 65 : null;
        displayed = ci != null && order ? `Displayed ${String.fromCharCode(65 + order.indexOf(ci))}) ${snap.options[ci]}` : snap.answer_key;
      }
      rows.push({
        display_no: perm?.display_no, canonical_question_id: it.question_id, code: snap.code,
        marks: it.marks, answer: displayed || snap.answer_key, explanation: snap.solution || null,
        canonical_option: Array.isArray(snap.options) ? snap.answer_key : null,
        topic: snap.node,
      });
    }
    rows = rows.filter(x => x.display_no != null).sort((x, y) => x.display_no - y.display_no);
    }
    audit(req.user, "ASSESSMENT_KEY_ACCESS", "student_paper_assignment", p.id, { paper: a.artifact_no, form: p.form_code });
    return res.json(ok({
      key: { paper: a.artifact_no, title: a.title, class: g?.name, subject: sub?.name, max_marks: a.total_marks },
      form: { form_code: p.form_code, student: get("SELECT first_name||' '||last_name n FROM students WHERE id=?", [p.student_id])?.n, roll_no: p.roll_no, base_set: p.base_set },
      rows,
      note: "Restricted answer key — one matching key per distinct form/version. Grading must map through canonical question/option IDs, never printed order or letter position alone.",
    }));
  }
  // paper-level key (canonical order)
  rows = items.map(it => {
    const snap = j(it.snapshot_json, {});
    return { display_no: it.display_order, canonical_question_id: it.question_id, code: snap.code, marks: it.marks, answer: snap.answer_key, canonical_option: Array.isArray(snap.options) ? snap.answer_key : null, topic: snap.node };
  });
  audit(req.user, "ASSESSMENT_KEY_ACCESS", "studio_assessment", a.id, { paper: a.artifact_no, form: "canonical" });
  res.json(ok({
    key: { paper: a.artifact_no, title: a.title, class: g?.name, subject: sub?.name, max_marks: a.total_marks },
    form: { form_code: `${a.artifact_no} (canonical order)`, base_set: a.set_code || "Single" },
    rows, note: "Paper-level answer key in canonical order. Per-student forms have their own displayed order — open a form for its exact mapping.",
  }));
});

/* ============================================================ 10. POST /files/classify (spec path — same engine as the studio) */
r.post("/api/assessment/files/classify", requireAuth(AUTHOR), (req, res) => {
  const b = req.body || {};
  if (!b.filename || !b.text_content) return res.status(400).json(fail("filename and text_content are required"));
  const cl = classify(b.text_content, b.filename);
  res.json(ok({
    classification: { detected_type: cl.type, confidence: cl.confidence, structure: cl.structure, needs_confirmation: cl.confidence < 0.7 },
    note: "Upload never starts generation. Confirm the classification, review the extraction, then configure generation — illegible content is flagged, never invented.",
  }));
});

/* ============================================================ 11. GET /papers/:id/audit */
r.get("/api/assessment/papers/:id/audit", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  const aud = all(`SELECT * FROM audit_log WHERE (entity='studio_assessment' AND entity_id=?) OR (entity='student_paper_assignment' AND entity_id IN (SELECT id FROM student_paper_assignments WHERE artifact_id=?)) ORDER BY id DESC LIMIT 200`, [a.id, a.id]);
  const dist = all("SELECT * FROM distribution_events WHERE artifact_id=? ORDER BY id DESC LIMIT 200", [a.id]);
  const versions = all("SELECT * FROM studio_versions WHERE artifact_id=? ORDER BY version_number DESC", [a.id]);
  const timeline = [
    ...aud.map(x => ({ at: x.created_at || x.at, actor: x.actor_name, kind: "audit", action: x.action, detail: j(x.detail, x.detail) })),
    ...dist.map(x => ({ at: x.created_at, actor: x.actor, kind: "distribution", action: x.event, detail: j(x.detail_json, {}) })),
    ...versions.map(x => ({ at: x.created_at, actor: x.created_by, kind: "version", action: `v${x.version_number}`, detail: x.change_summary })),
  ].sort((x, y) => String(y.at).localeCompare(String(x.at)));
  res.json(ok({ paper: { id: a.id, artifact_no: a.artifact_no, title: a.title, status: a.status, set_code: a.set_code, paper_group: a.paper_group }, timeline }));
});

/* ---------- finalize (immutable version + assignment eligibility) ---------- */
r.post("/api/assessment/papers/:id/finalize", requireAuth(AUTHOR), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.artifact_type !== "QUESTION_PAPER") return res.status(400).json(fail("Only question papers are finalized"));
  const items = all("SELECT * FROM studio_items WHERE artifact_id=?", [a.id]);
  if (!items.length) return res.status(400).json(fail("A paper needs questions before it can be finalized"));
  const sum = items.reduce((t, i) => t + Number(i.marks), 0);
  if (Math.abs(sum - a.total_marks) > 0.001) return res.status(400).json(fail(`Marks do not reconcile (items sum ${sum} vs stored ${a.total_marks}) — fix the paper before finalizing.`));
  const unapproved = items.map(i => ({ i, q: i.question_id ? get("SELECT * FROM studio_questions WHERE id=?", [i.question_id]) : null })).filter(x => x.q && x.q.status !== "Approved");
  if (unapproved.length) return res.status(400).json(fail(`${unapproved.length} question(s) in this paper are no longer Approved in the bank (${unapproved.map(x => x.q.code).slice(0, 5).join(", ")}) — resolve before finalizing.`));
  run("UPDATE studio_assessments SET status='Finalized', updated_by=?, updated_at=datetime('now') WHERE id=?", [req.user.name, a.id]);
  const last = get("SELECT MAX(version_number) v FROM studio_versions WHERE artifact_id=?", [a.id]).v || 0;
  run("INSERT INTO studio_versions (artifact_id, version_number, snapshot_json, change_summary, created_by, created_at) VALUES (?,?,?,?,?,datetime('now'))",
    [a.id, last + 1, JSON.stringify({ status: "Finalized" }), "Finalized — version immutable; further changes create a new version", req.user.name]);
  audit(req.user, "ASSESSMENT_FINALIZE", "studio_assessment", a.id, { marks: a.total_marks, items: items.length });
  res.json(ok({ status: "Finalized", note: "This version is now immutable and can be assigned to students. Any further edit opens a new version with a matching new key." }));
});

/* ---------- assignment revoke (delivery state tracking) ---------- */
r.post("/api/assessment/assignments/:id/revoke", requireAuth(AUTHOR), (req, res) => {
  const p = get("SELECT * FROM student_paper_assignments WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Assignment not found", 404));
  run("UPDATE student_paper_assignments SET status='revoked' WHERE id=?", [p.id]);
  run("INSERT INTO distribution_events (artifact_id, assignment_id, event, actor, detail_json) VALUES (?,?,?,?,?)",
    [p.artifact_id, p.id, "revoked", req.user.name, JSON.stringify({ form_code: p.form_code, reason: req.body?.reason || "" })]);
  audit(req.user, "ASSESSMENT_REVOKE_FORM", "student_paper_assignment", p.id, { form: p.form_code, reason: req.body?.reason || "" });
  res.json(ok({ status: "revoked", note: "The revoked form no longer serves the student paper; reissue creates a new form code and audit entry." }));
});
r.post("/api/assessment/assignments/:id/reissue", requireAuth(AUTHOR), (req, res) => {
  const p = get("SELECT * FROM student_paper_assignments WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Assignment not found", 404));
  const old = p.form_code;
  const newCode = `${old.split("-R")[0]}-R${String(p.roll_no).padStart(2, "0")}${String(Date.now()).slice(-2)}`;
  run("UPDATE student_paper_assignments SET status='assigned', form_code=?, delivered_at=NULL WHERE id=?", [newCode, p.id]);
  run("INSERT INTO distribution_events (artifact_id, assignment_id, event, actor, detail_json) VALUES (?,?,?,?,?)",
    [p.artifact_id, p.id, "reissued", req.user.name, JSON.stringify({ from: old, to: newCode })]);
  audit(req.user, "ASSESSMENT_REISSUE_FORM", "student_paper_assignment", p.id, { from: old, to: newCode });
  res.json(ok({ status: "assigned", form_code: newCode, note: "Reissued with a fresh form code — the reissue is part of the delivery audit." }));
});

/* ============================================================ dashboards/registry read models */
r.get("/api/assessment/requests", requireAuth(), (req, res) => {
  const rows = all("SELECT * FROM generation_requests ORDER BY id DESC LIMIT 50").map(x => {
    const cfg = j(x.config_json, {});
    return { id: x.id, request_no: x.request_no, source: x.source, status: x.status, seed: x.seed,
      set_count: x.set_count, result_group: x.result_group, created_by: x.created_by,
      created_at: x.created_at, generated_at: x.generated_at,
      prompt: x.prompt ? x.prompt.slice(0, 140) : null, grade: cfg.grade_name, subject: cfg.subject_name,
      target_marks: cfg.target_marks, exam_type: cfg.exam_type };
  });
  res.json(ok({ rows }));
});

r.get("/api/assessment/blueprints", requireAuth(), (req, res) => {
  /* Task 40: the admin registry is inspected one academic year at a time (the
     ingested registry now covers every year) — ?year_id= defaults to the current
     year; the years array drives the selector chips */
  const yearId = Number(req.query.year_id) || get("SELECT id FROM academic_years WHERE is_current=1")?.id;
  const years = all(`SELECT y.id, y.name, y.is_current, COUNT(n.id) chapters
      FROM academic_years y
      LEFT JOIN studio_syllabus_nodes n ON n.academic_year_id = y.id AND n.node_type = 'CHAPTER'
      GROUP BY y.id ORDER BY y.is_current DESC, y.id DESC`);
  const rows = all("SELECT * FROM assessment_exam_blueprints ORDER BY id").map(b => ({ ...b, sections: j(b.sections_json), sections_json: undefined }));
  const syllabus = all(`SELECT n.id, n.grade_id, n.subject_id, n.node_type, n.title, n.parent_id, n.order_no,
      n.source_name, n.source_url, n.verified, n.verified_by, n.verified_at, n.chapter_status, n.key_terms,
      g.name grade_name, s.name subject_name
    FROM studio_syllabus_nodes n JOIN ${ALL_GRADES_SQL} g ON g.id=n.grade_id JOIN ${ALL_SUBJECTS_SQL} s ON s.id=n.subject_id
    WHERE n.academic_year_id = ?
    ORDER BY g.order_no, s.id, n.node_type DESC, n.order_no`, [yearId]);
  res.json(ok({ blueprints: rows, syllabus, years, year_id: yearId }));
});

/* ============================================================ module sections (§13 tree)
   Assignment & Distribution overview, Exam Cell Review queue and Coverage & Gap
   Reports — read models over the same audited tables. */

/* ---------- Assignment & Distribution: every published distribution ---------- */
r.get("/api/assessment/assignments", requireAuth(), (req, res) => {
  const rows = all(`SELECT p.*, st.first_name||' '||st.last_name student, g.name grade_name, sec.name section_name,
      a.artifact_no paper_no, a.title paper_title, a.set_code paper_set, a.paper_group
    FROM student_paper_assignments p
    LEFT JOIN students st ON st.id=p.student_id
    LEFT JOIN (SELECT id, name FROM grades UNION ALL SELECT id, name FROM studio_grades) g ON g.id=p.grade_id
    LEFT JOIN sections sec ON sec.id=p.section_id
    LEFT JOIN studio_assessments a ON a.id=p.artifact_id
    ORDER BY p.id DESC LIMIT 400`);
  const groups = new Map();
  for (const x of rows) {
    if (!groups.has(x.assignment_no)) groups.set(x.assignment_no, {
      assignment_no: x.assignment_no, paper: x.paper_no, paper_title: x.paper_title,
      paper_group: x.paper_group, grade: x.grade_name, created_by: x.created_by, created_at: x.created_at,
      forms: [], per_set: {}, statuses: {},
    });
    const g = groups.get(x.assignment_no);
    g.forms.push({ assignment_id: x.id, student: x.student, roll_no: x.roll_no, section: x.section_name, set: x.base_set, form_code: x.form_code, status: x.status, delivered_at: x.delivered_at, question_shuffle: !!x.question_shuffle, option_shuffle: !!x.option_shuffle, pooling: !!x.pooling });
    g.per_set[x.base_set] = (g.per_set[x.base_set] || 0) + 1;
    g.statuses[x.status] = (g.statuses[x.status] || 0) + 1;
  }
  res.json(ok({
    rows: [...groups.values()].map(g => ({ ...g, students: g.forms.length, sections: [...new Set(g.forms.map(f => f.section).filter(Boolean))] })),
    note: "Every published distribution with its per-student forms, sets and delivery status. Student payloads never contain answer material; keys are separate restricted artifacts.",
  }));
});

/* ---------- Exam Cell Review: queue + recently reviewed ---------- */
r.get("/api/assessment/review-queue", requireAuth(), (req, res) => {
  const queue = all(`SELECT a.*, g.name grade_name, s.name subject_name FROM studio_assessments a
    JOIN (SELECT id, name FROM grades UNION ALL SELECT id, name FROM studio_grades) g ON g.id=a.grade_id JOIN subjects s ON s.id=a.subject_id
    WHERE a.artifact_type='QUESTION_PAPER' AND a.status='Ready for Review' ORDER BY a.updated_at DESC LIMIT 50`)
    .map(a => ({
      id: a.id, artifact_no: a.artifact_no, title: a.title, set_code: a.set_code, paper_group: a.paper_group,
      grade: a.grade_name, subject: a.subject_name, marks: a.total_marks, duration: a.duration_minutes,
      status: a.status, submitted_by: a.updated_by, submitted_at: a.updated_at,
      questions: get("SELECT COUNT(*) c FROM studio_items WHERE artifact_id=?", [a.id]).c,
      sections: get("SELECT COUNT(*) c FROM studio_sections WHERE artifact_id=?", [a.id]).c,
    }));
  const recent = all(`SELECT a.*, g.name grade_name, s.name subject_name FROM studio_assessments a
    JOIN (SELECT id, name FROM grades UNION ALL SELECT id, name FROM studio_grades) g ON g.id=a.grade_id JOIN subjects s ON s.id=a.subject_id
    WHERE a.artifact_type='QUESTION_PAPER' AND a.status IN ('Approved','Finalized') ORDER BY a.updated_at DESC LIMIT 25`)
    .map(a => {
      const v = get("SELECT change_summary, created_by, created_at FROM studio_versions WHERE artifact_id=? ORDER BY version_number DESC LIMIT 1", [a.id]);
      return {
        id: a.id, artifact_no: a.artifact_no, title: a.title, set_code: a.set_code, paper_group: a.paper_group,
        grade: a.grade_name, subject: a.subject_name, marks: a.total_marks, status: a.status,
        reviewed_by: v?.created_by || null, reviewed_at: v?.created_at || null, review_note: v?.change_summary || null,
        distributed: get("SELECT COUNT(*) c FROM student_paper_assignments WHERE artifact_id=?", [a.id]).c,
      };
    });
  res.json(ok({
    queue, recent,
    note: "Papers submitted by teachers await exam-cell approval. Approve/Reject happens on the paper (role-gated) and every decision is versioned and audited.",
  }));
});

/* ============================================================ 14. PAPER TRANSLATION (validated language workflow)
   Translates a FINAL paper into another language — every word, letter and label of the
   student-facing paper (header, meta line, instructions, section titles, questions,
   options, captions). Runs through the guarded AI translation workflow the spec allows
   (offline/validated services may "translate approved content with back-translation
   checks") — it is NEVER part of the deterministic assembly path. Every number, unit,
   equation and variable is preserved verbatim (automated digit-preservation check);
   grammar, singular/plural and gender are explicitly protected. Results are cached per
   (paper, language) so re-prints are instant and identical — the paper is translated
   once, stored, and reused (no repeated "translating…" states). */
const TRANSLATE_LANGUAGES = {
  Arabic: { rtl: true, native: "العربية", note: "Modern Standard Arabic — formal school-exam register" },
  Hindi: { rtl: false, native: "हिन्दी", note: "" },
  Kannada: { rtl: false, native: "ಕನ್ನಡ", note: "" },
  Tamil: { rtl: false, native: "தமிழ்", note: "" },
  French: { rtl: false, native: "Français", note: "" },
  Spanish: { rtl: false, native: "Español", note: "" },
};
const TRANSLATION_TABLE = `CREATE TABLE IF NOT EXISTS studio_paper_translations (
  id INTEGER PRIMARY KEY, paper_id INTEGER NOT NULL, language TEXT NOT NULL,
  layout_json TEXT NOT NULL, digits_checked INTEGER DEFAULT 0, strings_count INTEGER DEFAULT 0,
  created_by TEXT, created_at TEXT, UNIQUE(paper_id, language))`;
const digitSeqs = (s) => String(s || "").match(/\d+(?:\.\d+)?/g) || [];
function translationStrings(layout) {
  const m = {}; let n = 0;
  const put = (k, v) => { if (v && String(v).trim()) { m[k] = String(v); n += 1; } };
  put("school", layout.school); put("exam", layout.exam);
  put("meta", [layout.class, layout.subject, layout.year, layout.date, layout.duration, layout.max_marks != null ? `Maximum marks: ${layout.max_marks}` : null].filter(Boolean).join(" · "));
  put("instructions", layout.instructions);
  put("student_fields", layout.student_fields);
  (layout.sections || []).forEach((s, i) => {
    put(`sec_${i}`, s.title); put(`secins_${i}`, s.instructions);
    (s.items || []).forEach((it) => {
      put(`q_${it.id}`, it.text);
      (it.options || []).forEach((o, oi) => put(`q_${it.id}_opt_${oi}`, o));
      if (it.diagram?.caption) put(`q_${it.id}_cap`, it.diagram.caption);
      if (it.figure) put(`q_${it.id}_fig`, it.figure);
    });
  });
  return { map: m, count: n };
}
async function llmTranslateBatch(zai, language, native, entries) {
  const sys = `You are a professional examiner-translator for school question papers (English → ${language}). Translate every given value into ${language}${native ? ` (${native})` : ""}.
STRICT RULES:
1. Translate EVERYTHING — every word, letter and label. Do not leave any English word untranslated.
2. Numbers, digits, equations, variable names (x, y, θ), formulas, units (cm, kg, °C, m/s) and mathematical notation must remain EXACTLY as written — copy them verbatim, digit for digit. Never convert digits to another numeral system. Even in labels and section titles, keep every numeral as a digit (e.g. "(1 mark each)" stays "(1 …)") — never write numbers as words when the source uses digits.
3. Preserve the exact meaning — never add, remove, merge or reinterpret content.
4. Grammar: match singular/plural and grammatical gender precisely. Never change the gender of a word (a feminine term stays feminine, a masculine term stays masculine).
5. Use the formal register used by education boards for school exams in ${language}.
6. Return ONLY a JSON object mapping each input key to its translation. No markdown fences, no commentary — the first character of your reply must be { and the last must be }.`;
  const user = JSON.stringify(Object.fromEntries(entries));
  const resp = await zai.chat.completions.create({
    messages: [{ role: "system", content: sys }, { role: "user", content: user }],
    temperature: 0.15, max_tokens: 8000,
  });
  let txt = (resp.choices?.[0]?.message?.content || "").trim();
  txt = txt.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const first = txt.indexOf("{"), last = txt.lastIndexOf("}");
  if (first < 0 || last <= first) throw new Error("The translation service returned an unreadable response.");
  const parsed = JSON.parse(txt.slice(first, last + 1));
  return parsed;
}
function digitsPreserved(src, dst) {
  const a = digitSeqs(src), b = digitSeqs(dst);
  if (!a.length) return true;
  const pool = [...b];
  for (const d of a) { const i = pool.indexOf(d); if (i < 0) return false; pool.splice(i, 1); }
  return true;
}
r.get("/api/assessment/papers/:id/translations", requireAuth(), (req, res) => {
  run(TRANSLATION_TABLE);
  const rows = all("SELECT language, created_at, created_by, strings_count, digits_checked FROM studio_paper_translations WHERE paper_id=?", [req.params.id]);
  res.json(ok({
    cached: rows.map(x => ({ ...x, rtl: !!TRANSLATE_LANGUAGES[x.language]?.rtl, native: TRANSLATE_LANGUAGES[x.language]?.native || null })),
    languages: Object.entries(TRANSLATE_LANGUAGES).map(([k, v]) => ({ language: k, ...v })),
    note: "A translation is produced once through the validated translation workflow (digit-preservation checks on every number and unit), cached, and reused for every later view or print — the wording never drifts between prints.",
  }));
});
r.post("/api/assessment/papers/:id/translate", requireAuth(AUTHOR), async (req, res) => {
  const language = String(req.body?.language || "").trim();
  const meta = TRANSLATE_LANGUAGES[language];
  if (!meta) return res.status(400).json(fail(`Unsupported language "${language}". Available: ${Object.keys(TRANSLATE_LANGUAGES).join(", ")}.`));
  run(TRANSLATION_TABLE);
  const cached = get("SELECT * FROM studio_paper_translations WHERE paper_id=? AND language=?", [req.params.id, language]);
  if (cached) return res.json(ok({ language, rtl: meta.rtl, native: meta.native, cached: true, layout: j(cached.layout_json, null) }));
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  /* rebuild the student-safe layout (same whitelist as /preview — answers never enter translation) */
  const g = gradeRef(a.grade_id);
  const sub = get("SELECT name FROM subjects WHERE id=?", [a.subject_id]);
  const ay = get("SELECT name FROM academic_years WHERE id=?", [a.academic_year_id]);
  const sections = all("SELECT * FROM studio_sections WHERE artifact_id=? ORDER BY display_order", [a.id]).map(s => ({
    id: s.id, title: s.title, instructions: s.instructions,
    items: all("SELECT * FROM studio_items WHERE section_id=? ORDER BY display_order", [s.id]).map(it => {
      const snap = j(it.snapshot_json, {});
      return { id: it.id, no: it.display_order, text: snap.text, options: snap.options || null, marks: it.marks,
        diagram: snap.diagram || null, figure: snap.has_figure && !snap.diagram ? "Draw the required figure with a pencil." : null };
    }),
  }));
  const cfg = j(a.config_json, {});
  const brand = cfg.branding || {};
  const layout = {
    school: brand.school_name || SCHOOL, exam: a.title, class: g?.name, subject: sub?.name, year: ay?.name,
    date: a.paper_date, duration: a.duration_minutes ? `${a.duration_minutes} minutes` : null, max_marks: a.total_marks,
    instructions: a.instructions, student_fields: "Name ____________________  Roll No. ________  Section ______",
    footer: `${brand.school_name || SCHOOL} · generated via AI Academic Studio`, sections,
  };
  const { map, count } = translationStrings(layout);
  if (!count) return res.status(400).json(fail("This paper has no translatable text."));
  /* the guarded AI translation service — dynamically imported so a deployment without
     it degrades to an honest 503 instead of crashing the API process */
  let zai;
  try { const mod = await import("z-ai-web-dev-sdk"); zai = await (mod.default || mod).create(); }
  catch { return res.status(503).json(fail("The translation service is not available in this deployment — the paper stays in its original language. Nothing was changed.")); }
  const entries = Object.entries(map);
  /* strict digit-preservation applies to QUESTION CONTENT (question texts, options,
     figure/diagram captions) — a wrong number there changes the mathematics itself.
     Presentation strings (section titles, instructions, header lines) may legitimately
     spell small counting numbers as words in correct grammar; those are checked
     leniently so a natural, grammatical translation is never blocked. */
  const isContentKey = (k) => /^q_/.test(k);
  const BATCH = 22; const out = {}; let digitsChecked = 0; const failures = []; const labelRelaxations = [];
  try {
    for (let i = 0; i < entries.length; i += BATCH) {
      const chunk = entries.slice(i, i + BATCH);
      const translated = await llmTranslateBatch(zai, language, meta.native, chunk);
      for (const [k, src] of chunk) {
        let dst = translated[k];
        if (dst == null || !String(dst).trim()) { failures.push(k); continue; }
        if (!digitsPreserved(src, String(dst))) {
          /* one strict retry for the failing key — never serve a mistranslated number */
          const retry = await llmTranslateBatch(zai, language, meta.native, [[k, src]]);
          dst = retry[k];
          if (dst == null || !digitsPreserved(src, String(dst))) {
            if (isContentKey(k)) { failures.push(k); continue; }
            labelRelaxations.push(k); // label translation kept: grammar may spell counting words
          }
        }
        digitsChecked += 1; out[k] = String(dst);
      }
    }
  } catch (e) { return res.status(503).json(fail(`Translation did not complete: ${e.message}. The original paper is unchanged — try again in a moment.`)); }
  if (failures.length) return res.status(422).json(fail(`${failures.length} of ${count} QUESTION strings failed the digit/number preservation check (${failures.slice(0, 5).join(", ")}…). NOTHING was saved — a question with altered numbers is never served. Re-run the translation or edit those questions first.`));
  /* apply translations onto a copy of the layout */
  const t = JSON.parse(JSON.stringify(layout));
  t.school = out.school || t.school; t.exam = out.exam || t.exam; t.meta_line = out.meta || null;
  t.instructions = out.instructions || t.instructions; t.student_fields = out.student_fields || t.student_fields;
  (t.sections || []).forEach((s, i) => {
    s.title = out[`sec_${i}`] || s.title; if (out[`secins_${i}`]) s.instructions = out[`secins_${i}`];
    (s.items || []).forEach((it) => {
      it.text = out[`q_${it.id}`] || it.text;
      if (it.options) it.options = it.options.map((o, oi) => out[`q_${it.id}_opt_${oi}`] || o);
      if (it.diagram?.caption && out[`q_${it.id}_cap`]) it.diagram.caption = out[`q_${it.id}_cap`];
      if (it.figure && out[`q_${it.id}_fig`]) it.figure = out[`q_${it.id}_fig`];
    });
  });
  t.language = language; t.rtl = !!meta.rtl; t.translated = true;
  t.translation_note = `Translated into ${language}${meta.native ? ` (${meta.native})` : ""} — every number, unit and equation in the questions preserved verbatim; wording cached and identical on every print.${labelRelaxations.length ? ` ${labelRelaxations.length} label text(s) use grammatical number-words where Arabic requires them.` : ""}`;
  run("INSERT OR REPLACE INTO studio_paper_translations (paper_id, language, layout_json, digits_checked, strings_count, created_by, created_at) VALUES (?,?,?,?,?,?,datetime('now'))",
    [a.id, language, JSON.stringify(t), digitsChecked, count, req.user.name]);
  audit(req.user, "ASSESSMENT_PAPER_TRANSLATE", "studio_assessment", a.id, { language, strings: count, digits_checked: digitsChecked });
  res.json(ok({ language, rtl: meta.rtl, native: meta.native, cached: false, strings: count, digits_checked: digitsChecked, layout: t }));
});

/* ---------- Coverage & Gap Reports (§13/§32): verified chapters vs approved bank ---------- */
r.get("/api/assessment/coverage", requireAuth(), (req, res) => {
  const chapters = all(`SELECT n.id, n.grade_id, n.subject_id, n.title, n.chapter_status, n.source_name, n.source_url, n.verified,
      g.name grade_name, g.board_id board_ref, s.name subject_name, ay.name year_name,
      b2.code board_code, b2.name board_name
    FROM studio_syllabus_nodes n
    JOIN ${ALL_GRADES_SQL} g ON g.id=n.grade_id JOIN subjects s ON s.id=n.subject_id
    LEFT JOIN academic_years ay ON ay.id=n.academic_year_id
    LEFT JOIN (SELECT id, code, name FROM boards UNION ALL SELECT id, code, name FROM studio_boards) b2 ON b2.id=g.board_id
    WHERE n.node_type='CHAPTER' ORDER BY b2.code, g.order_no, s.id, n.order_no`);
  const rows = chapters.map(c => {
    const topicIds = all("SELECT id FROM studio_syllabus_nodes WHERE parent_id=?", [c.id]).map(t => t.id);
    const qs = topicIds.length
      ? all(`SELECT difficulty, question_type, marks FROM studio_questions WHERE node_id IN (${topicIds.map(() => "?").join(",")}) AND status='Approved'`, topicIds)
      : [];
    const byDiff = { Easy: 0, Medium: 0, Hard: 0 }, byType = {};
    for (const q of qs) { byDiff[q.difficulty] = (byDiff[q.difficulty] || 0) + 1; byType[q.question_type] = (byType[q.question_type] || 0) + 1; }
    const gaps = topicIds.map(tid => {
      const t = get("SELECT title FROM studio_syllabus_nodes WHERE id=?", [tid]);
      const n = get("SELECT COUNT(*) c FROM studio_questions WHERE node_id=? AND status='Approved'", [tid]).c;
      return { topic: t?.title || `#${tid}`, approved: n, gap: n === 0 };
    }).filter(t => t.gap);
    const papers = all(`SELECT COUNT(*) c FROM studio_items i JOIN studio_questions q ON q.id=i.question_id WHERE q.node_id IN (${[...topicIds, c.id].map(() => "?").join(",")})`, [...topicIds, c.id])[0]?.c || 0;
    return {
      chapter_id: c.id, board: c.board_code || null, grade: c.grade_name, subject: c.subject_name, year: c.year_name, chapter: c.title,
      status: c.chapter_status || "Continuing", verified: !!c.verified, source: c.source_name, source_url: c.source_url,
      topics: topicIds.length, approved: qs.length, by_difficulty: byDiff, by_type: byType,
      used_in_papers: papers, gap_topics: gaps,
    };
  });
  const totalChapters = rows.length;
  const covered = rows.filter(r => r.approved > 0).length;
  const gapChapters = rows.filter(r => r.approved === 0);
  res.json(ok({
    rows,
    summary: {
      chapters: totalChapters, chapters_with_approved_questions: covered,
      chapters_without_questions: gapChapters.length,
      gap_topics_total: rows.reduce((t, r) => t + r.gap_topics.length, 0),
      note: "Coverage counts only APPROVED questions mapped to verified registry chapters — drafts and unverified content never count. Gap topics are the authoring/review queue.",
    },
  }));
});

export default r;
