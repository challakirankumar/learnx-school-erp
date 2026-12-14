// Enrolment & Section Allotment desk.
// After an applicant clears every pipeline stage and the family pays the admission
// fee, the admissions team allots a grade section and a house here. The engine
// scores every section of the grade against the school's own criteria:
//   · previous-grade results, admission interview and entrance-test scores
//     (weighted into one composite, weights set by the school),
//   · per-section profiles (score band such as "Section A = high achievers",
//     second language, learning-support section, capacity),
//   · per-grade policy (banded streaming vs mixed-ability balancing, gender
//     balance, twins/siblings together or apart, house allotment rule).
// It explains every suggestion, lets the team override with a reason, and the
// final "Enrol" runs the canonical Admit flow (seat matrix, identifiers, fee
// structure) so there is still only one way a student record is created.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
import { admitApplication, bnrSettings, rawIdentifiers, validateIdentifier, ID_TYPES } from "./bnrAdmissions.js";
import { sendStageChangeAlert } from "../lib/admissionAlerts.js";
const r = Router();
const WRITE = ["School Admin", "Registrar", "Principal"];

/* ---------------- schema (idempotent) ---------------- */
run(`CREATE TABLE IF NOT EXISTS adm_assessments (
  admission_id INTEGER PRIMARY KEY, prev_school TEXT, prev_grade TEXT, prev_percent REAL,
  interview_score REAL, entrance_score REAL, interviewer TEXT, interview_on TEXT, interview_notes TEXT,
  strengths TEXT, language TEXT, stream_pref TEXT, needs_support INTEGER DEFAULT 0,
  updated_by TEXT, updated_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS adm_section_profiles (
  section_id INTEGER PRIMARY KEY, label TEXT, min_score REAL, max_score REAL, language TEXT,
  stream TEXT, support INTEGER DEFAULT 0, notes TEXT, updated_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS adm_grade_policy (
  grade_id INTEGER PRIMARY KEY, mode TEXT DEFAULT 'bands', gender_balance INTEGER DEFAULT 1,
  sibling_policy TEXT DEFAULT 'separate', house_policy TEXT DEFAULT 'sibling', updated_at TEXT)`);
run(`CREATE TABLE IF NOT EXISTS adm_allotments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, admission_id INTEGER, student_id INTEGER, grade_id INTEGER,
  section_id INTEGER, house_id INTEGER, composite REAL, recommended_section_id INTEGER,
  overridden INTEGER DEFAULT 0, reason TEXT, method TEXT DEFAULT 'desk', by_name TEXT,
  created_at TEXT DEFAULT (datetime('now')))`);
run("CREATE TABLE IF NOT EXISTS admission_settings (key TEXT PRIMARY KEY, value TEXT)");
run("CREATE TABLE IF NOT EXISTS houses (id INTEGER PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL)");

const setting = (k, d) => { const x = get("SELECT value FROM admission_settings WHERE key=?", [k]); return x ? x.value : d; };
const putSetting = (k, v) => run("INSERT INTO admission_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [k, String(v)]);
const r1 = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n * 10) / 10);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

export function weights() {
  try { const w = JSON.parse(setting("enrol_weights", "")); if (w && typeof w === "object") return { prev: +w.prev || 0, interview: +w.interview || 0, entrance: +w.entrance || 0 }; } catch { /* default */ }
  return { prev: 40, interview: 35, entrance: 25 };
}
const requireFee = () => setting("enrol_require_fee", "1") === "1";

/* Default criteria: banded sections (A strongest) for Grade 1+, mixed ability in KG. */
function defaultBands(n) {
  if (n >= 5) return [[85, 100, "Advanced — high achievers"], [72, 85, "Strong"], [60, 72, "Developing"], [48, 60, "Building confidence"], [0, 48, "Foundation & learning support"], ...Array(n - 5).fill([null, null, "Mixed ability (open)"])];
  if (n >= 4) return [[85, 100, "Advanced — high achievers"], [70, 85, "Strong"], [55, 70, "Developing"], [0, 55, "Foundation & learning support"]];
  if (n === 3) return [[80, 100, "Advanced — high achievers"], [60, 80, "Strong"], [0, 60, "Developing & support"]];
  if (n === 2) return [[70, 100, "Advanced"], [0, 70, "Developing"]];
  return [[0, 100, "All learners"]];
}
function ensureDefaults(gradeId) {
  const g = get("SELECT id, order_no FROM grades WHERE id=?", [gradeId]);
  if (!g) return;
  if (!get("SELECT 1 FROM adm_grade_policy WHERE grade_id=?", [gradeId]))
    run("INSERT INTO adm_grade_policy (grade_id, mode, gender_balance, sibling_policy, house_policy, updated_at) VALUES (?,?,?,?,?,datetime('now'))",
      [gradeId, (g.order_no || 0) <= 2 ? "balanced" : "bands", 1, "separate", "sibling"]);
  const secs = all("SELECT id FROM sections WHERE grade_id=? ORDER BY name, id", [gradeId]);
  const bands = defaultBands(secs.length);
  secs.forEach((s, i) => {
    if (get("SELECT 1 FROM adm_section_profiles WHERE section_id=?", [s.id])) return;
    const b = bands[Math.min(i, bands.length - 1)];
    run("INSERT INTO adm_section_profiles (section_id, label, min_score, max_score, support) VALUES (?,?,?,?,?)",
      [s.id, b[2], b[0], b[1], i === secs.length - 1 && secs.length >= 3 ? 1 : 0]);
  });
}

/* Deterministic demo data (once): assessments for applicants that have been
   interviewed, and a few fee-paid applicants waiting at the desk. */
function seedOnce() {
  if (setting("enrol_desk_seeded", "0") === "1") return;
  try {
    for (const g of all("SELECT id FROM grades")) ensureDefaults(g.id);
    const langs = ["Hindi", "Kannada", "French", "Hindi", "Sanskrit"];
    const notes = ["Confident speaker, strong reasoning", "Quiet but thorough; good number sense", "Curious, asks good questions", "Needs support with reading fluency", "Excellent in mathematics, average language skills"];
    for (const a of all("SELECT id, stage FROM admissions WHERE stage IN ('Interview','Offer','Fee','Enrolment')")) {
      if (get("SELECT 1 FROM adm_assessments WHERE admission_id=?", [a.id])) continue;
      const k = (a.id * 37) % 41;
      const prev = 48 + ((a.id * 53) % 50);
      const interview = a.stage === "Interview" && a.id % 3 === 0 ? null : clamp(prev + (k - 20) * 0.6, 35, 99);
      const entrance = a.id % 4 === 0 ? null : clamp(prev + ((a.id * 7) % 21) - 10, 30, 99);
      run(`INSERT INTO adm_assessments (admission_id, prev_school, prev_grade, prev_percent, interview_score, entrance_score,
          interviewer, interview_on, interview_notes, language, needs_support, updated_by)
        VALUES (?,?,?,?,?,?,?,date('now', ?),?,?,?,?)`,
        [a.id, ["Little Flower School", "DPS East", "Kendriya Vidyalaya", "Bishop Cotton", "Home schooled"][a.id % 5], null, r1(prev),
          interview == null ? null : r1(interview), entrance == null ? null : r1(entrance),
          interview == null ? null : "Admissions Panel", `-${(a.id % 20) + 3} day`, interview == null ? null : notes[a.id % notes.length],
          langs[a.id % langs.length], prev < 58 ? 1 : 0, "Admissions Panel"]);
    }
    // a handful of fee-paid applicants in grades whose intake is open
    const open = all("SELECT grade_id FROM grade_quotas WHERE intake_open=1").map(x => x.grade_id);
    if (open.length) {
      const cands = all(`SELECT id, stage FROM admissions WHERE stage IN ('Offer','Fee') AND grade_applied_id IN (${open.map(() => "?").join(",")}) ORDER BY id LIMIT 7`, open);
      cands.forEach((a, i) => {
        const paid = i < 5;
        if (a.stage === "Offer") {
          run("UPDATE admissions SET stage='Fee', updated_at=datetime('now') WHERE id=?", [a.id]);
          run("INSERT INTO admission_stage_history (admission_id,from_stage,to_stage,changed_by,note) VALUES (?,?,?,NULL,?)", [a.id, "Offer", "Fee", "Offer accepted by family"]);
        }
        if (paid) run("UPDATE admissions SET fee_status='Paid' WHERE id=?", [a.id]);
      });
    }
    putSetting("enrol_desk_seeded", "1");
  } catch (e) { console.warn("[enrol-desk] seed:", e.message); }
}

/* ---------------- engine ---------------- */
export function compositeOf(asmt, w = weights()) {
  if (!asmt) return null;
  const parts = [["prev", asmt.prev_percent], ["interview", asmt.interview_score], ["entrance", asmt.entrance_score]]
    .filter(([, v]) => v != null && v !== "");
  const tw = parts.reduce((t, [k]) => t + (w[k] || 0), 0);
  if (!parts.length || !tw) return null;
  return r1(parts.reduce((t, [k, v]) => t + (w[k] || 0) * Number(v), 0) / tw);
}

function sectionStats(gradeId) {
  return all(`SELECT s.id, s.name, s.capacity, s.class_teacher_id, u.name class_teacher,
      p.label, p.min_score, p.max_score, p.language, p.stream, p.support, p.notes,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') strength,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active' AND st.gender IN ('M','Male')) boys,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active' AND st.gender IN ('F','Female')) girls,
      (SELECT ROUND(AVG(rc.percent),1) FROM report_cards rc JOIN students st ON st.id=rc.student_id WHERE st.section_id=s.id) avg_percent
    FROM sections s LEFT JOIN adm_section_profiles p ON p.section_id=s.id LEFT JOIN users u ON u.id=s.class_teacher_id
    WHERE s.grade_id=? ORDER BY s.name, s.id`, [gradeId]).map(s => ({
    ...s, seats_left: s.capacity == null ? null : s.capacity - s.strength, full: s.capacity != null && s.strength >= s.capacity,
  }));
}
const policyOf = (gradeId) => { ensureDefaults(gradeId); return get("SELECT * FROM adm_grade_policy WHERE grade_id=?", [gradeId]); };
const isBoy = (g) => ["M", "Male", "male", "m"].includes(g || "");
const isGirl = (g) => ["F", "Female", "female", "f"].includes(g || "");

function siblingsOf(a) {
  if (!a.guardian_phone) return [];
  return all(`SELECT st.id, st.first_name||' '||COALESCE(st.last_name,'') name, st.grade_id, st.section_id, st.house_id,
      g.name grade, s.name section, h.name house
    FROM students st JOIN guardians gu ON gu.id=st.guardian_id JOIN grades g ON g.id=st.grade_id
    JOIN sections s ON s.id=st.section_id LEFT JOIN houses h ON h.id=st.house_id
    WHERE gu.phone=? AND st.status='Active' AND COALESCE(st.application_id,0)<>?`, [a.guardian_phone, a.id]);
}

/** Rank every section of the applicant's grade. `extra` lets the planner pass simulated fills. */
export function rankSections(a, asmt, opts = {}) {
  const pol = policyOf(a.grade_applied_id);
  const comp = compositeOf(asmt);
  const secs = (opts.sections || sectionStats(a.grade_applied_id)).map(s => ({ ...s }));
  const sim = opts.sim || {};
  for (const s of secs) {
    const add = sim[s.id] || { n: 0, boys: 0, girls: 0 };
    s.strength += add.n; s.boys += add.boys; s.girls += add.girls;
    s.seats_left = s.capacity == null ? null : s.capacity - s.strength; s.full = s.capacity != null && s.strength >= s.capacity;
  }
  const sibs = siblingsOf(a);
  const gradeAvg = (() => { const v = secs.filter(s => s.avg_percent != null); return v.length ? v.reduce((t, s) => t + s.avg_percent, 0) / v.length : null; })();
  const ranked = secs.map(s => {
    const reasons = []; let score = 0;
    if (s.full) reasons.push({ t: `Full — ${s.strength}/${s.capacity} seats taken`, w: "bad" });
    if (pol.mode === "bands") {
      if (comp == null) { score += 8; reasons.push({ t: "No scores recorded yet — band could not be checked", w: "warn" }); }
      else if (s.min_score == null && s.max_score == null) { score += 25; reasons.push({ t: "Section has no score band — open to all", w: "info" }); }
      else {
        const lo = s.min_score ?? 0, hi = s.max_score ?? 100;
        if (comp >= lo && comp <= hi) { score += 50; reasons.push({ t: `Composite ${comp} fits the ${lo}–${hi} band${s.label ? ` (${s.label})` : ""}`, w: "good" }); }
        else { const d = comp < lo ? lo - comp : comp - hi; score += Math.max(0, 50 - d * 3); reasons.push({ t: `Composite ${comp} is ${r1(d)} ${comp < lo ? "below" : "above"} the ${lo}–${hi} band`, w: "warn" }); }
      }
    } else if (pol.mode === "balanced") {
      if (comp != null && s.avg_percent != null && gradeAvg != null) {
        const before = Math.abs(s.avg_percent - gradeAvg);
        const after = Math.abs((s.avg_percent * Math.max(1, s.strength) + comp) / (Math.max(1, s.strength) + 1) - gradeAvg);
        const gain = clamp((before - after) * 60, -15, 25);
        score += 20 + gain;
        reasons.push({ t: gain >= 0 ? `Mixed-ability: keeps section average (${s.avg_percent}%) close to grade average (${r1(gradeAvg)}%)` : `Mixed-ability: would pull section average away from the grade average`, w: gain >= 0 ? "good" : "warn" });
      } else { score += 20; reasons.push({ t: "Mixed-ability grade — placed by seats and balance", w: "info" }); }
    } else { score += 20; reasons.push({ t: "Manual allotment grade — no automatic band", w: "info" }); }
    // seats / fill balance
    if (!s.full) {
      if (s.capacity == null) { score += 10; reasons.push({ t: `No capacity cap · ${s.strength} students`, w: "info" }); }
      else { const ratio = s.seats_left / s.capacity; score += 20 * ratio; reasons.push({ t: `${s.seats_left} of ${s.capacity} seats free`, w: ratio > 0.1 ? "good" : "warn" }); }
    }
    // gender balance
    if (pol.gender_balance && (isBoy(a.gender) || isGirl(a.gender)) && s.boys + s.girls > 0) {
      const share = (isBoy(a.gender) ? s.boys : s.girls) / (s.boys + s.girls);
      const pts = clamp((0.5 - share) * 40, -8, 10); score += pts;
      reasons.push({ t: `${s.boys} boys / ${s.girls} girls — ${pts >= 0 ? "adding helps balance" : "already more " + (isBoy(a.gender) ? "boys" : "girls")}`, w: pts >= 0 ? "good" : "info" });
    }
    // second language
    if (asmt?.language && s.language) {
      const match = s.language.toLowerCase().split(/[,/ ]+/).includes(asmt.language.toLowerCase());
      score += match ? 12 : -12;
      reasons.push({ t: match ? `Offers ${asmt.language} as second language` : `Second language here is ${s.language}, applicant chose ${asmt.language}`, w: match ? "good" : "bad" });
    }
    // learning support
    if (asmt?.needs_support) {
      if (s.support) { score += 15; reasons.push({ t: "Has a learning-support teacher — applicant flagged for support", w: "good" }); }
      else { score -= 5; reasons.push({ t: "No learning support in this section", w: "warn" }); }
    }
    // siblings / twins in the same grade
    const twin = sibs.filter(x => x.grade_id === a.grade_applied_id);
    if (twin.length && pol.sibling_policy !== "ignore") {
      const here = twin.some(x => x.section_id === s.id);
      if (pol.sibling_policy === "separate") { if (here) { score -= 25; reasons.push({ t: `Sibling ${twin[0].name} is here — school keeps siblings apart`, w: "bad" }); } }
      else if (here) { score += 25; reasons.push({ t: `Sibling ${twin[0].name} is here — school keeps siblings together`, w: "good" }); }
    }
    return { ...s, score: r1(score), eligible: !s.full, reasons };
  });
  ranked.sort((x, y) => (y.eligible - x.eligible) || (y.score - x.score));
  return { composite: comp, policy: pol, sections: ranked, recommended: ranked.find(s => s.eligible) || null, siblings: sibs };
}

export function suggestHouse(a, pol, sibs, hsim) {
  const houses = all(`SELECT h.id, h.name, h.color,
      (SELECT COUNT(*) FROM students st WHERE st.house_id=h.id AND st.status='Active' AND st.grade_id=?) in_grade,
      (SELECT COUNT(*) FROM students st WHERE st.house_id=h.id AND st.status='Active') total
    FROM houses h WHERE COALESCE(h.active,1)=1 ORDER BY h.id`, [a.grade_applied_id]).map(h => ({ ...h, in_grade: h.in_grade + ((hsim || {})[h.id] || 0) }));
  if (!houses.length) return { houses, suggested: null, reason: "No houses set up" };
  if (pol?.house_policy === "sibling") {
    const s = (sibs || []).find(x => x.house_id);
    if (s) return { houses, suggested: s.house_id, reason: `Same house as sibling ${s.name} (${s.house})` };
  }
  if (pol?.house_policy === "manual") return { houses, suggested: null, reason: "School allots houses manually" };
  const low = [...houses].sort((x, y) => x.in_grade - y.in_grade || x.total - y.total)[0];
  return { houses, suggested: low.id, reason: `${low.name} has the fewest students in this grade (${low.in_grade})` };
}

function appRow(id) {
  return get(`SELECT a.*, g.name grade_name FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id WHERE a.id=?`, [id]);
}
/** Identifiers the school requires at admission that this application still lacks. */
function missingIds(appId) {
  let rules = {}; try { rules = bnrSettings().identifier_rules || {}; } catch { /* optional module */ }
  let have = {}; try { have = rawIdentifiers("application", appId); } catch { /* none */ }
  return ID_TYPES.filter(t => rules[t]?.required_at === "admission" && !String(have[t] || "").trim());
}
const asmtOf = (id) => get("SELECT * FROM adm_assessments WHERE admission_id=?", [id]) || null;

/* ---------------- endpoints ---------------- */
r.get("/api/admissions/enrolment", requireAuth(), (req, res) => {
  seedOnce();
  const gradeFilter = int(req.query.grade_id, 0);
  const where = gradeFilter ? " AND a.grade_applied_id=" + gradeFilter : "";
  const w = weights();
  const shape = (a) => {
    const asmt = asmtOf(a.id);
    return { id: a.id, application_no: a.application_no, student_name: a.student_name, gender: a.gender, dob: a.dob,
      grade_id: a.grade_applied_id, grade: a.grade_name, guardian_name: a.guardian_name, guardian_phone: a.guardian_phone,
      fee_status: a.fee_status, stage: a.stage, updated_at: a.updated_at,
      assessment: asmt, composite: compositeOf(asmt, w), missing_ids: missingIds(a.id), scored: !!(asmt && (asmt.prev_percent != null || asmt.interview_score != null || asmt.entrance_score != null)) };
  };
  const rows = all(`SELECT a.*, g.name grade_name FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id WHERE a.stage='Fee'${where} ORDER BY a.updated_at DESC`).map(shape);
  const ready = rows.filter(x => x.fee_status === "Paid" || !requireFee());
  const awaiting = rows.filter(x => !(x.fee_status === "Paid" || !requireFee()));
  const incoming = get(`SELECT COUNT(*) c FROM admissions a WHERE a.stage='Offer'${where}`).c;
  const recent = all(`SELECT al.*, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') student, g.name grade, s.name section, h.name house, h.color house_color,
      rs.name recommended_section
    FROM adm_allotments al LEFT JOIN students st ON st.id=al.student_id LEFT JOIN grades g ON g.id=al.grade_id
    LEFT JOIN sections s ON s.id=al.section_id LEFT JOIN sections rs ON rs.id=al.recommended_section_id LEFT JOIN houses h ON h.id=al.house_id
    ORDER BY al.id DESC LIMIT 25`);
  const gradeIds = [...new Set([...rows.map(x => x.grade_id), ...(gradeFilter ? [gradeFilter] : [])])];
  const allGrades = all("SELECT g.id, g.name, q.total_seats, q.intake_open FROM grades g LEFT JOIN grade_quotas q ON q.grade_id=g.id AND q.academic_year_id=2 ORDER BY g.order_no");
  const grades = allGrades.map(g => {
    const enrolled = get("SELECT COUNT(*) c FROM admissions WHERE grade_applied_id=? AND stage='Enrolment'", [g.id]).c;
    return { ...g, intake_open: g.intake_open == null ? null : !!g.intake_open, enrolled,
      quota_left: g.total_seats == null ? null : Math.max(0, g.total_seats - enrolled),
      waiting: rows.filter(x => x.grade_id === g.id).length };
  });
  const capacity = gradeIds.map(gid => ({ grade_id: gid, grade: (allGrades.find(g => g.id === gid) || {}).name, policy: policyOf(gid), sections: sectionStats(gid) }));
  res.json(ok({
    ready, awaiting_fee: awaiting, recent, grades, capacity, weights: w, require_fee: requireFee(),
    kpis: { ready: ready.length, awaiting_fee: awaiting.length, incoming_offers: incoming,
      unscored: ready.filter(x => !x.scored).length, allotted: get("SELECT COUNT(*) c FROM adm_allotments").c,
      overrides: get("SELECT COUNT(*) c FROM adm_allotments WHERE overridden=1").c },
  }));
});

r.get("/api/admissions/enrolment/:id(\\d+)", requireAuth(), (req, res) => {
  const a = appRow(req.params.id);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  const asmt = asmtOf(a.id);
  const rank = rankSections(a, asmt);
  const house = suggestHouse(a, rank.policy, rank.siblings);
  const history = all("SELECT h.from_stage, h.to_stage, h.note, h.changed_at, u.name actor FROM admission_stage_history h LEFT JOIN users u ON u.id=h.changed_by WHERE h.admission_id=? ORDER BY h.id", [a.id]);
  const old = (() => { try { return JSON.parse(a.old_school_json || "{}"); } catch { return {}; } })();
  const quota = get("SELECT total_seats, intake_open FROM grade_quotas WHERE grade_id=? AND academic_year_id=2", [a.grade_applied_id]);
  let fee = null;
  try { fee = get("SELECT request_no, amount, status, paid_amount, paid_mode, paid_ref, paid_at, invoice_no FROM admission_fee_requests WHERE application_id=? ORDER BY id DESC", [a.id]); } catch { /* table created by Admission Fee */ }
  res.json(ok({
    application: a, assessment: asmt, old_school: old, weights: weights(), ...rank, house,
    history, quota, fee_record: fee || null, missing_ids: missingIds(a.id), fee_ok: a.fee_status === "Paid" || !requireFee(),
    allotment: get("SELECT al.*, s.name section, h.name house FROM adm_allotments al LEFT JOIN sections s ON s.id=al.section_id LEFT JOIN houses h ON h.id=al.house_id WHERE al.admission_id=? ORDER BY al.id DESC", [a.id]) || null,
  }));
});

r.put("/api/admissions/enrolment/:id(\\d+)/assessment", requireAuth(WRITE), (req, res) => {
  const a = appRow(req.params.id);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  const b = req.body || {};
  const num = (v, label) => {
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error(`${label} must be a number from 0 to 100`);
    return n;
  };
  let vals;
  try {
    vals = { prev_percent: num(b.prev_percent, "Previous grade %"), interview_score: num(b.interview_score, "Interview score"), entrance_score: num(b.entrance_score, "Entrance test score") };
  } catch (e) { return res.status(400).json(fail(e.message)); }
  const cur = asmtOf(a.id) || {};
  const next = {
    prev_school: b.prev_school ?? cur.prev_school ?? null, prev_grade: b.prev_grade ?? cur.prev_grade ?? null,
    prev_percent: vals.prev_percent !== undefined ? vals.prev_percent : cur.prev_percent ?? null,
    interview_score: vals.interview_score !== undefined ? vals.interview_score : cur.interview_score ?? null,
    entrance_score: vals.entrance_score !== undefined ? vals.entrance_score : cur.entrance_score ?? null,
    interviewer: b.interviewer ?? cur.interviewer ?? null, interview_on: b.interview_on ?? cur.interview_on ?? null,
    interview_notes: b.interview_notes ?? cur.interview_notes ?? null, strengths: b.strengths ?? cur.strengths ?? null,
    language: b.language ?? cur.language ?? null, stream_pref: b.stream_pref ?? cur.stream_pref ?? null,
    needs_support: b.needs_support !== undefined ? (b.needs_support ? 1 : 0) : cur.needs_support ?? 0,
  };
  run(`INSERT INTO adm_assessments (admission_id, prev_school, prev_grade, prev_percent, interview_score, entrance_score, interviewer,
      interview_on, interview_notes, strengths, language, stream_pref, needs_support, updated_by, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(admission_id) DO UPDATE SET prev_school=excluded.prev_school, prev_grade=excluded.prev_grade, prev_percent=excluded.prev_percent,
      interview_score=excluded.interview_score, entrance_score=excluded.entrance_score, interviewer=excluded.interviewer,
      interview_on=excluded.interview_on, interview_notes=excluded.interview_notes, strengths=excluded.strengths,
      language=excluded.language, stream_pref=excluded.stream_pref, needs_support=excluded.needs_support,
      updated_by=excluded.updated_by, updated_at=datetime('now')`,
    [a.id, next.prev_school, next.prev_grade, next.prev_percent, next.interview_score, next.entrance_score, next.interviewer,
      next.interview_on, next.interview_notes, next.strengths, next.language, next.stream_pref, next.needs_support, req.user.name]);
  audit(req.user, "ADM_ASSESSMENT", "admission", a.id, { prev: next.prev_percent, interview: next.interview_score, entrance: next.entrance_score });
  res.json(ok({ assessment: asmtOf(a.id), composite: compositeOf(asmtOf(a.id)) }));
});

r.put("/api/admissions/enrolment/sections/:sid(\\d+)", requireAuth(WRITE), (req, res) => {
  const s = get("SELECT * FROM sections WHERE id=?", [req.params.sid]);
  if (!s) return res.status(404).json(fail("Section not found", 404));
  const b = req.body || {};
  const mn = b.min_score === "" || b.min_score == null ? null : Number(b.min_score);
  const mx = b.max_score === "" || b.max_score == null ? null : Number(b.max_score);
  if ((mn != null && (!Number.isFinite(mn) || mn < 0 || mn > 100)) || (mx != null && (!Number.isFinite(mx) || mx < 0 || mx > 100)))
    return res.status(400).json(fail("Score band must be between 0 and 100"));
  if (mn != null && mx != null && mn > mx) return res.status(400).json(fail("Band minimum cannot be above the maximum"));
  if (b.capacity !== undefined) {
    const cap = b.capacity === "" || b.capacity == null ? null : int(b.capacity, -1);
    if (cap != null && cap < 1) return res.status(400).json(fail("Capacity must be a positive number (or empty for no cap)"));
    run("UPDATE sections SET capacity=? WHERE id=?", [cap, s.id]);
  }
  run(`INSERT INTO adm_section_profiles (section_id, label, min_score, max_score, language, stream, support, notes, updated_at)
    VALUES (?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(section_id) DO UPDATE SET label=excluded.label, min_score=excluded.min_score,
      max_score=excluded.max_score, language=excluded.language, stream=excluded.stream, support=excluded.support, notes=excluded.notes, updated_at=datetime('now')`,
    [s.id, b.label || null, mn, mx, b.language || null, b.stream || null, b.support ? 1 : 0, b.notes || null]);
  audit(req.user, "SECTION_CRITERIA", "section", s.id, b);
  res.json(ok({ sections: sectionStats(s.grade_id) }));
});

r.put("/api/admissions/enrolment/policy/:gid(\\d+)", requireAuth(WRITE), (req, res) => {
  const b = req.body || {};
  const pol = policyOf(+req.params.gid);
  if (!pol) return res.status(404).json(fail("Grade not found", 404));
  const mode = ["bands", "balanced", "manual"].includes(b.mode) ? b.mode : pol.mode;
  const sib = ["separate", "together", "ignore"].includes(b.sibling_policy) ? b.sibling_policy : pol.sibling_policy;
  const hp = ["sibling", "balance", "manual"].includes(b.house_policy) ? b.house_policy : pol.house_policy;
  const gb = b.gender_balance === undefined ? pol.gender_balance : (b.gender_balance ? 1 : 0);
  run("UPDATE adm_grade_policy SET mode=?, sibling_policy=?, house_policy=?, gender_balance=?, updated_at=datetime('now') WHERE grade_id=?", [mode, sib, hp, gb, pol.grade_id]);
  audit(req.user, "GRADE_ALLOT_POLICY", "grade", pol.grade_id, { mode, sib, hp, gb });
  res.json(ok({ policy: policyOf(pol.grade_id) }));
});

r.put("/api/admissions/enrolment/weights", requireAuth(WRITE), (req, res) => {
  const b = req.body || {};
  const w = { prev: int(b.prev, 0), interview: int(b.interview, 0), entrance: int(b.entrance, 0) };
  if (w.prev + w.interview + w.entrance <= 0) return res.status(400).json(fail("At least one weight must be above zero"));
  if ([w.prev, w.interview, w.entrance].some(x => x < 0 || x > 100)) return res.status(400).json(fail("Weights must be between 0 and 100"));
  putSetting("enrol_weights", JSON.stringify(w));
  if (b.require_fee !== undefined) putSetting("enrol_require_fee", b.require_fee ? "1" : "0");
  audit(req.user, "ENROL_WEIGHTS", "admission_settings", "enrol_weights", { ...w, require_fee: b.require_fee });
  res.json(ok({ weights: weights(), require_fee: requireFee() }));
});

/** Enrol one applicant into a section (+ house). Shared by the desk and the bulk plan. */
function enrolOne(a, b, user, method) {
  if (a.stage === "Enrolment") return { status: 409, body: fail("Already enrolled", 409) };
  if (a.stage !== "Fee") return { status: 409, body: fail(`Enrolment opens after the Fee Payment stage — ${a.student_name} is at ${a.stage}`, 409) };
  const waiver = String(b.fee_waiver_reason || "").trim();
  if (requireFee() && a.fee_status !== "Paid" && waiver.length < 5)
    return { status: 409, body: fail("The admission fee is not paid yet — collect it in Admission Fee, or record a fee-waiver reason", 409) };
  const asmt = asmtOf(a.id);
  const rank = rankSections(a, asmt);
  const sectionId = int(b.section_id, 0) || rank.recommended?.id;
  const sec = rank.sections.find(s => s.id === sectionId);
  if (!sec) return { status: 400, body: fail("Choose a section that belongs to the applied grade") };
  const overridden = rank.recommended && rank.recommended.id !== sec.id ? 1 : 0;
  const reason = String(b.override_reason || "").trim();
  if (overridden && reason.length < 5 && method === "desk")
    return { status: 400, body: fail(`Section ${rank.recommended.name} is the suggestion — give a reason (5+ characters) to place in ${sec.name}`) };
  const hs = suggestHouse(a, rank.policy, rank.siblings);
  const houseId = b.house_id === null ? null : (int(b.house_id, 0) || hs.suggested || null);
  const ids = {};
  for (const [t, v] of Object.entries(b.identifiers || {})) {
    if (!ID_TYPES.includes(t) || !String(v || "").trim()) continue;
    const err = validateIdentifier(t, v);
    if (err) return { status: 400, body: fail(`${t}: ${err}`) };
    ids[t] = String(v).trim();
  }
  const out = admitApplication(a.id, { identifiers: ids, section_id: sec.id, apply_structure: b.apply_structure !== false, admission_no: b.admission_no, admission_date: b.admission_date }, user);
  if (out.status !== 200) return out;
  const sid = out.body.student_id;
  if (houseId) run("UPDATE students SET house_id=? WHERE id=?", [houseId, sid]);
  if (a.fee_status !== "Paid" && waiver) run("UPDATE admissions SET fee_status='Waived' WHERE id=?", [a.id]);
  run(`INSERT INTO adm_allotments (admission_id, student_id, grade_id, section_id, house_id, composite, recommended_section_id, overridden, reason, method, by_name)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [a.id, sid, a.grade_applied_id, sec.id, houseId, rank.composite, rank.recommended?.id || null, overridden,
      overridden ? (reason || "Bulk plan") : (waiver ? `Fee waived: ${waiver}` : null), method, user.name]);
  try {
    run("INSERT INTO student_lifecycle_events (student_id, event_type, title, detail, actor_name, source_module) VALUES (?,?,?,?,?,?)",
      [sid, "allotted", "Section & house allotted",
        `${a.grade_name || "Grade"} · Section ${sec.name}${houseId ? ` · ${(hs.houses.find(h => h.id === houseId) || {}).name || "House"}` : ""}${rank.composite != null ? ` · composite ${rank.composite}` : ""}${overridden ? ` · override: ${reason || "bulk plan"}` : ""}`,
        user.name, "admissions"]);
  } catch { /* students module owns the table */ }
  let alert = null;
  try { alert = sendStageChangeAlert({ ...a, stage: "Enrolment" }, "Fee", "Enrolment", user.name); } catch { /* best effort */ }
  audit(user, "ENROL_ALLOT", "admission", a.id, { student_id: sid, section: sec.name, house_id: houseId, overridden, method });
  return { status: 200, body: ok({ student_id: sid, admission_no: out.body.admission_no, section: sec.name, section_id: sec.id,
    house_id: houseId, house: houseId ? (hs.houses.find(h => h.id === houseId) || {}).name : null, overridden: !!overridden,
    structure_applied: out.body.structure_applied, guardian_alert: alert }) };
}

r.post("/api/admissions/enrolment/:id(\\d+)/enrol", requireAuth(WRITE), (req, res) => {
  const a = appRow(req.params.id);
  if (!a) return res.status(404).json(fail("Application not found", 404));
  const out = enrolOne(a, req.body || {}, req.user, "desk");
  res.status(out.status).json(out.body);
});

/* Auto-plan: rank every ready applicant (strongest composite first) and simulate
   seats filling, so the whole batch is balanced — nothing is written. */
function buildPlan(gradeId) {
  const where = gradeId ? " AND a.grade_applied_id=" + int(gradeId, 0) : "";
  const apps = all(`SELECT a.*, g.name grade_name FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id WHERE a.stage='Fee'${where}`)
    .filter(a => a.fee_status === "Paid" || !requireFee())
    .map(a => ({ a, asmt: asmtOf(a.id) })).map(x => ({ ...x, comp: compositeOf(x.asmt) }))
    .sort((x, y) => (y.comp ?? -1) - (x.comp ?? -1));
  const sims = {}; const secCache = {}; const hsims = {}; const plan = [];
  for (const { a, asmt, comp } of apps) {
    const gid = a.grade_applied_id;
    secCache[gid] = secCache[gid] || sectionStats(gid);
    sims[gid] = sims[gid] || {};
    const rank = rankSections(a, asmt, { sections: secCache[gid], sim: sims[gid] });
    const pick = rank.recommended;
    hsims[gid] = hsims[gid] || {};
    const hs = suggestHouse(a, rank.policy, rank.siblings, hsims[gid]);
    if (hs.suggested) hsims[gid][hs.suggested] = (hsims[gid][hs.suggested] || 0) + 1;
    if (pick) {
      const s = sims[gid][pick.id] || { n: 0, boys: 0, girls: 0 };
      s.n++; if (isBoy(a.gender)) s.boys++; if (isGirl(a.gender)) s.girls++;
      sims[gid][pick.id] = s;
    }
    plan.push({ id: a.id, student_name: a.student_name, application_no: a.application_no, grade: a.grade_name, grade_id: gid, gender: a.gender,
      composite: comp, section_id: pick?.id || null, section: pick?.name || null, section_label: pick?.label || null,
      why: pick ? pick.reasons.filter(x => x.w === "good").map(x => x.t).slice(0, 2) : ["No section with free seats"],
      house_id: hs.suggested, house: hs.suggested ? (hs.houses.find(h => h.id === hs.suggested) || {}).name : null });
  }
  return plan;
}
r.get("/api/admissions/enrolment/plan", requireAuth(), (req, res) => res.json(ok({ plan: buildPlan(req.query.grade_id) })));

r.post("/api/admissions/enrolment/bulk", requireAuth(WRITE), (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [];
  if (!items.length) return res.status(400).json(fail("Nothing to enrol"));
  const results = [];
  for (const it of items) {
    const a = appRow(it.id);
    if (!a) { results.push({ id: it.id, ok: false, error: "Application not found" }); continue; }
    const out = enrolOne(a, { section_id: it.section_id, house_id: it.house_id, identifiers: it.identifiers, override_reason: "Batch auto-plan" }, req.user, "plan");
    results.push(out.status === 200 ? { id: it.id, ok: true, student_name: a.student_name, ...out.body } : { id: it.id, ok: false, student_name: a.student_name, error: out.body?.error });
  }
  res.json(ok({ results, enrolled: results.filter(x => x.ok).length, failed: results.filter(x => !x.ok).length }));
});

/** Used by the legacy one-click stage move so it no longer drops everyone into section A. */
export function bestSectionFor(admissionId) {
  const a = appRow(admissionId);
  if (!a) return null;
  return rankSections(a, asmtOf(a.id)).recommended?.id || null;
}

export default r;
