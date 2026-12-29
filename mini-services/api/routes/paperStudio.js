// Paper Studio (Academics → AI Academic Studio): question papers, quizzes and homework for every grade
// from Nursery to Grade 12, for CBSE / ICSE / Cambridge / State / American / African boards.
//   catalogue → syllabus (chapters per board + grade + subject, editable by the exam cell)
//   → blueprint (templates, sections, marks, difficulty, internal choice, sets A/B/C)
//   → paper (generate, regenerate / replace / edit / diagram per question, answer key, analysis)
//   → review (draft → submitted → approved / returned → final) → print, convert to quiz / homework,
//   allot sets to students, school question bank.
import { Router } from "express";
import { q, q1, run, requireAuth, audit, fail, getSetting } from "../lib/db.js";
const okd = (data) => ({ ok: true, data });
import { listBoards, getSyllabus, saveOverride, clearOverride, bootSyllabus, band, subjectKind } from "../lib/ps-syllabus.js";
import { buildPaper, oneQuestion, alternatives, templatesFor, totalMarks, analyse, QUESTION_TYPES, seedOf, rng, finishItem, sigOf, poolForChapter } from "../lib/ps-engine.js";
import { DIAGRAM_LIBRARY, drawDiagram, labelledInfo } from "../lib/ps-diagrams.js";

const r = Router();
const STAFF = ["School Admin", "Principal", "HOD", "Teacher", "Registrar"];
const CELL = ["School Admin", "Principal", "HOD"]; // exam cell: approve, edit chapters
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const today = () => new Date().toISOString().slice(0, 10);

let booted = false;
function boot() {
  if (booted) return;
  bootSyllabus();
  run(`CREATE TABLE IF NOT EXISTS ps_papers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, kind TEXT DEFAULT 'paper', title TEXT, board TEXT, grade TEXT, subject TEXT, year TEXT,
       status TEXT DEFAULT 'Draft', data_json TEXT, total_marks INTEGER, sets TEXT, created_by TEXT, created_by_id INTEGER, review_note TEXT, reviewed_by TEXT, reviewed_at TEXT,
       parent_id INTEGER, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS ps_allotments (id INTEGER PRIMARY KEY AUTOINCREMENT, paper_id INTEGER, student_id INTEGER, section_id INTEGER, set_code TEXT, seat_no INTEGER,
       created_at TEXT DEFAULT (datetime('now')), UNIQUE(paper_id, student_id))`);
  run(`CREATE TABLE IF NOT EXISTS ps_bank (id INTEGER PRIMARY KEY AUTOINCREMENT, board TEXT, grade TEXT, subject TEXT, chapter_id TEXT, chapter_title TEXT, type TEXT, difficulty TEXT,
       marks INTEGER, text TEXT, item_json TEXT, created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS ps_events (id INTEGER PRIMARY KEY AUTOINCREMENT, paper_id INTEGER, action TEXT, note TEXT, by_user TEXT, at TEXT DEFAULT (datetime('now')))`);
  booted = true;
}
try { boot(); } catch (e) { console.warn("[paper-studio] boot deferred:", e.message); }
r.use("/api/ps", (req, res, next) => { try { boot(); } catch {} next(); });

/* ---------------- helpers ---------------- */
const CUR = { INR: "₹", USD: "$", GBP: "£", EUR: "€", KES: "KSh ", NGN: "₦", ZAR: "R", GHS: "GH₵", UGX: "USh ", TZS: "TSh ", AED: "AED ", SGD: "S$" };
function school() {
  return {
    name: getSetting("school.name") || "School", code: getSetting("school.code") || "", address: getSetting("school.address") || "",
    board: getSetting("school.board") || "CBSE", affiliation: getSetting("school.affiliation_no") || "", session: getSetting("school.session") || "",
    logo: getSetting("school.logo") || getSetting("school.logo_url") || "", currency: CUR[getSetting("school.currency")] || "₹",
  };
}
export function ctxFor(board, gradeName, subject, level) {
  let bankGrade = null, bankSubject = null;
  if (board === "CBSE" && level >= 6 && level <= 10) {
    bankGrade = q1("SELECT id FROM grades WHERE name=?", gradeName)?.id || null;
    const sn = /social/i.test(subject.name) ? "Social Studies" : subject.name;
    bankSubject = q1("SELECT id FROM subjects WHERE name=?", sn)?.id || null;
  }
  return { board, grade: gradeName, subject: subject.name, level, kind: subject.kind, bankGrade, bankSubject, currency: school().currency };
}
function defaultInstructions(level, kind, hasChoice) {
  const b = band(level);
  if (kind === "quiz") return ["Answer all the questions.", "Each question carries the marks shown against it."];
  if (kind === "homework") return ["Complete the work neatly in your notebook.", "Show all your working for numerical questions.", "Ask your parent to sign after you finish."];
  if (b === "kg") return ["Listen carefully as the teacher reads each question.", "Tick (✓) or colour the right answer.", "Write neatly."];
  if (b === "lower" || b === "primary") return ["All questions are compulsory.", "Read each question carefully before answering.", "Write neatly and legibly.", "Marks are shown against each question."];
  return ["This question paper has the sections shown below. All questions are compulsory.", hasChoice ? "Internal choice is given in some questions. Attempt only one of the alternatives." : "There is no overall choice.", "Marks for each question are indicated against it.", "Write the serial number of the question before attempting it.", "Use of calculators is not permitted."].filter(Boolean);
}
const KIND_PREFIX = { paper: "QP", quiz: "QZ", homework: "HW" };
function nextCode(kind, grade, subject) {
  const n = (q1("SELECT COUNT(*) n FROM ps_papers")?.n || 0) + 1;
  const g = String(grade).replace(/grade\s*/i, "G").replace(/\s+/g, "").toUpperCase().slice(0, 4);
  const s = String(subject).replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "GEN";
  return `${KIND_PREFIX[kind] || "QP"}-${g}-${s}-${String(n).padStart(4, "0")}`;
}
function loadPaper(id) {
  const row = q1("SELECT * FROM ps_papers WHERE id=?", id);
  if (!row) return null;
  const data = J(row.data_json, {});
  return { ...data, id: row.id, code: row.code, status: row.status, reviewNote: row.review_note, reviewedBy: row.reviewed_by, reviewedAt: row.reviewed_at, createdBy: row.created_by, createdAt: row.created_at, updatedAt: row.updated_at, parentId: row.parent_id };
}
function savePaper(p, user, isNew) {
  const sets = Object.keys(p.sets || {});
  for (const c of sets) p.sets[c].analysis = analyse(p.sets[c], p.chapters);
  p.totalMarks = totalMarks(p.sections || []);
  const { id, code, status, reviewNote, reviewedBy, reviewedAt, createdBy, createdAt, updatedAt, parentId, ...data } = p;
  if (isNew) {
    const info = run(`INSERT INTO ps_papers (code, kind, title, board, grade, subject, year, status, data_json, total_marks, sets, created_by, created_by_id, parent_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      code, p.kind, p.title, p.board, p.grade, p.subject, p.year || "", "Draft", JSON.stringify(data), p.totalMarks, sets.join(","), user?.name || "", user?.id || null, parentId || null);
    return Number(info.lastInsertRowid);
  }
  run("UPDATE ps_papers SET title=?, data_json=?, total_marks=?, sets=?, updated_at=datetime('now') WHERE id=?", p.title, JSON.stringify(data), p.totalMarks, sets.join(","), id);
  return id;
}
const event = (paperId, action, note, user) => { try { run("INSERT INTO ps_events (paper_id, action, note, by_user) VALUES (?,?,?,?)", paperId, action, note || "", user?.name || ""); } catch {} };
function specFromPaper(p) { return { chapters: p.chaptersFull || [], sections: p.sections || [] }; }
function ctxFromPaper(p) { return ctxFor(p.board, p.grade, { name: p.subject, kind: p.subjectKind || subjectKind(p.subject) }, p.level ?? 6); }
function allSigs(p) { return Object.values(p.sets || {}).flatMap((s) => s.sections.flatMap((x) => x.items.flatMap((i) => [i.sig, i.alt?.sig].filter(Boolean)))); }
function richness(ch) {
  const n = (ch.gens?.length || 0) * 6 + (ch.concepts?.length || 0) * 8 + (ch.registryId ? 4 : 0);
  return n >= 12 ? "rich" : n >= 6 ? "good" : "basic";
}

/* ---------------- catalogue ---------------- */
r.get("/api/ps/catalog", requireAuth(STAFF), (req, res) => {
  const sc = school();
  const boards = listBoards().map((b) => ({ code: b.code, name: b.name, full: b.full, region: b.region, exam: b.exam, grades: b.grades.map((g) => ({ name: g.name, level: g.level, source: g.source })) }));
  let years = [];
  try { years = q("SELECT name, is_current FROM academic_years ORDER BY is_current DESC, name DESC"); } catch {}
  const schoolBoard = boards.find((b) => b.code === String(sc.board).toUpperCase() || b.name.toUpperCase() === String(sc.board).toUpperCase())?.code || "CBSE";
  res.json(okd({ boards, years: years.map((y) => y.name), currentYear: years.find((y) => y.is_current)?.name || sc.session, school: sc, schoolBoard, types: QUESTION_TYPES, diagrams: DIAGRAM_LIBRARY.map(({ id, name, group, params, labels }) => ({ id, name, group, params, labels })) }));
});

r.get("/api/ps/syllabus", requireAuth(STAFF), (req, res) => {
  try {
    const s = getSyllabus(String(req.query.board || "CBSE"), String(req.query.grade || "Grade 6"));
    s.subjects = s.subjects.map((x) => ({ ...x, chapters: x.chapters.map((c) => ({ id: c.id, order: c.order, title: c.title, topics: c.topics, richness: richness(c), sources: { generators: (c.gens || []).length, concepts: (c.concepts || []).length, registry: !!c.registryId } })) }));
    res.json(okd(s));
  } catch (e) { res.status(500).json(fail(e.message, 500)); }
});

r.put("/api/ps/syllabus/chapters", requireAuth(CELL), (req, res) => {
  const { board, grade, subject, chapters } = req.body || {};
  if (!board || !grade || !subject) return res.status(400).json(fail("board, grade and subject are required"));
  if (!Array.isArray(chapters) || !chapters.length) return res.status(400).json(fail("Add at least one chapter"));
  // Keep the concept/generator links of chapters whose title did not change.
  const cur = getSyllabus(board, grade).subjects.find((s) => s.name === subject);
  const byTitle = new Map((cur?.chapters || []).map((c) => [c.title, c]));
  const merged = chapters.map((c) => { const old = byTitle.get(String(c.title).trim()); return old ? { ...old, topics: c.topics ?? old.topics } : { title: c.title, topics: c.topics || [] }; });
  saveOverride(board, grade, subject, merged, req.user.name);
  audit(req.user, "ps.syllabus.edit", "ps_chapter_overrides", null, { board, grade, subject, chapters: merged.length });
  res.json(okd({ saved: merged.length }));
});
r.delete("/api/ps/syllabus/chapters", requireAuth(CELL), (req, res) => {
  const { board, grade, subject } = req.query;
  clearOverride(board, grade, subject);
  res.json(okd({ reset: true }));
});

r.get("/api/ps/templates", requireAuth(STAFF), (req, res) => {
  const s = getSyllabus(String(req.query.board || "CBSE"), String(req.query.grade || "Grade 6"));
  const subj = s.subjects.find((x) => x.name === req.query.subject) || s.subjects[0];
  res.json(okd({ level: s.grade.level, band: s.grade.band, templates: templatesFor(s.grade.level, "paper", subj?.kind || "gen") }));
});

/* ---------------- generate ---------------- */
function buildFromRequest(body, user) {
  const { board = "CBSE", grade, subject: subjectName, year, chapterIds = [], kind = "paper", sections, sets = ["A"], setMode = "parallel", title, examDate, duration, instructions, header = {}, settings = {}, homework = {}, quiz = {} } = body || {};
  const syl = getSyllabus(board, grade);
  const subject = syl.subjects.find((s) => s.name === subjectName);
  if (!subject) throw new Error("Choose a subject");
  const chapters = subject.chapters.filter((c) => chapterIds.includes(c.id));
  if (!chapters.length) throw new Error("Choose at least one chapter");
  const secs = (sections || []).filter((s) => s && s.type && QUESTION_TYPES[s.type] && +s.count > 0).map((s, i) => ({
    key: String(s.key || String.fromCharCode(65 + i)).slice(0, 4), type: s.type, title: String(s.title || QUESTION_TYPES[s.type].label).slice(0, 120), instruction: String(s.instruction ?? QUESTION_TYPES[s.type].instruction).slice(0, 300),
    count: Math.min(60, Math.max(1, +s.count)), marks: Math.min(20, Math.max(1, +s.marks || 1)), easy: Math.max(0, +s.easy || 0), medium: Math.max(0, +s.medium || 0), hard: Math.max(0, +s.hard || 0),
    attempt: s.attempt && +s.attempt < +s.count ? +s.attempt : null, orChoice: !!s.orChoice,
  }));
  if (!secs.length) throw new Error("Add at least one section");
  const codes = ["A", "B", "C", "D"].filter((c) => sets.includes(c));
  const level = syl.grade.level;
  const ctx = ctxFor(board, syl.grade.name, subject, level);
  const t0 = Date.now();
  const built = buildPaper({ chapters, sections: secs, sets: codes.length ? codes : ["A"], setMode }, ctx);
  const sc = school();
  const hasChoice = secs.some((s) => s.orChoice || s.attempt);
  const paper = {
    kind, title: title || `${kind === "quiz" ? "Quiz" : kind === "homework" ? "Homework" : "Examination"} — ${subject.name}`, board, boardName: syl.board.name, boardFull: syl.board.full,
    grade: syl.grade.name, level, band: syl.grade.band, subject: subject.name, subjectKind: subject.kind, year: year || sc.session, examDate: examDate || "", duration: +duration || 60,
    chapters: chapters.map((c) => ({ id: c.id, title: c.title })), chaptersFull: chapters.map(({ id, title, topics, concepts, gens, registryId }) => ({ id, title, topics, concepts, gens, registryId })),
    syllabusSource: subject.source, syllabusStatus: subject.status,
    sections: secs, setMode, seed: built.seed, sets: built.sets, overlap: built.overlap,
    instructions: Array.isArray(instructions) && instructions.length ? instructions.map(String) : defaultInstructions(level, kind, hasChoice),
    header: { school: sc.name, address: sc.address, logo: sc.logo, affiliation: sc.affiliation, examName: header.examName || "", showRollBox: header.showRollBox !== false, showNameBox: header.showNameBox !== false, ...header },
    settings: { fontSize: 14, answerLines: kind !== "quiz", showMarks: true, showChapter: false, dyslexiaFont: false, ...settings },
    homework: kind === "homework" ? { dueDays: 3, estMinutes: +duration || 40, parentNote: "", ...homework } : undefined,
    quiz: kind === "quiz" ? { showAnswersAfter: true, ...quiz } : undefined,
    generatedMs: Date.now() - t0,
  };
  paper.code = nextCode(kind, paper.grade, paper.subject);
  return paper;
}

r.post("/api/ps/generate", requireAuth(STAFF), (req, res) => {
  try {
    const paper = buildFromRequest(req.body, req.user);
    const id = savePaper(paper, req.user, true);
    event(id, "generated", `${Object.keys(paper.sets).join(", ")} · ${paper.totalMarks} marks`, req.user);
    audit(req.user, "ps.generate", "ps_papers", id, { code: paper.code, kind: paper.kind });
    res.json(okd(loadPaper(id)));
  } catch (e) { res.status(400).json(fail(e.message)); }
});

/* ---------------- papers ---------------- */
r.get("/api/ps/papers", requireAuth(STAFF), (req, res) => {
  const where = [], args = [];
  if (req.query.kind) { where.push("kind=?"); args.push(req.query.kind); }
  if (req.query.status) { where.push("status=?"); args.push(req.query.status); }
  if (req.query.grade) { where.push("grade=?"); args.push(req.query.grade); }
  if (req.query.subject) { where.push("subject=?"); args.push(req.query.subject); }
  if (req.query.q) { where.push("(title LIKE ? OR code LIKE ? OR subject LIKE ?)"); args.push(...Array(3).fill(`%${req.query.q}%`)); }
  if (req.query.mine === "1") { where.push("created_by_id=?"); args.push(req.user.id); }
  const rows = q(`SELECT id, code, kind, title, board, grade, subject, year, status, total_marks, sets, created_by, created_at, updated_at, review_note,
                  (SELECT COUNT(*) FROM ps_allotments a WHERE a.paper_id=ps_papers.id) allotted
                  FROM ps_papers ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY updated_at DESC, id DESC LIMIT 300`, ...args);
  const counts = q("SELECT kind, status, COUNT(*) n FROM ps_papers GROUP BY kind, status");
  res.json(okd({ rows, counts }));
});
r.get("/api/ps/papers/:id", requireAuth(STAFF), (req, res) => {
  const p = loadPaper(+req.params.id);
  if (!p) return res.status(404).json(fail("Paper not found", 404));
  p.events = q("SELECT action, note, by_user, at FROM ps_events WHERE paper_id=? ORDER BY id DESC LIMIT 40", p.id);
  res.json(okd(p));
});
r.put("/api/ps/papers/:id", requireAuth(STAFF), (req, res) => {
  const cur = loadPaper(+req.params.id);
  if (!cur) return res.status(404).json(fail("Paper not found", 404));
  if (cur.status === "Final") return res.status(409).json(fail("This paper is final. Reopen it before making changes."));
  if (cur.status === "Approved" && !CELL.includes(req.user.role)) return res.status(409).json(fail("This paper is approved. Only the exam cell can change it."));
  const b = req.body || {};
  const next = { ...cur };
  for (const k of ["title", "examDate", "duration", "instructions", "header", "settings", "homework", "quiz"]) if (b[k] !== undefined) next[k] = b[k];
  if (b.sets && typeof b.sets === "object") {
    // Accept edited items; keep the section specs in step with the edited counts.
    for (const [code, set] of Object.entries(b.sets)) if (next.sets[code] && Array.isArray(set.sections)) next.sets[code] = { ...next.sets[code], sections: set.sections.map((s) => ({ ...s, items: (s.items || []).map((it) => ({ ...it, sig: it.sig || sigOf(`${it.text}|${it.passage || ""}`) })) })) };
  }
  if (Array.isArray(b.sections)) next.sections = b.sections;
  if (JSON.stringify(next).length > 12 * 1024 * 1024) return res.status(413).json(fail("The paper is too large — use smaller images."));
  savePaper(next, req.user, false);
  event(cur.id, "saved", b.note || "", req.user);
  res.json(okd(loadPaper(cur.id)));
});
r.delete("/api/ps/papers/:id", requireAuth(STAFF), (req, res) => {
  const p = loadPaper(+req.params.id);
  if (!p) return res.status(404).json(fail("Paper not found", 404));
  if (p.status === "Final" || p.status === "Approved") return res.status(409).json(fail("Approved or final papers cannot be deleted."));
  run("DELETE FROM ps_allotments WHERE paper_id=?", p.id);
  run("DELETE FROM ps_papers WHERE id=?", p.id);
  audit(req.user, "ps.delete", "ps_papers", p.id, { code: p.code });
  res.json(okd({ deleted: true }));
});
r.post("/api/ps/papers/:id/duplicate", requireAuth(STAFF), (req, res) => {
  const p = loadPaper(+req.params.id);
  if (!p) return res.status(404).json(fail("Paper not found", 404));
  const copy = { ...p, title: `${p.title} (copy)`, code: nextCode(p.kind, p.grade, p.subject), parentId: p.id };
  const id = savePaper(copy, req.user, true);
  event(id, "duplicated", `from ${p.code}`, req.user);
  res.json(okd(loadPaper(id)));
});

/* Regenerate the whole paper (all sets) with the same blueprint. */
r.post("/api/ps/papers/:id/regenerate", requireAuth(STAFF), (req, res) => {
  const p = loadPaper(+req.params.id);
  if (!p) return res.status(404).json(fail("Paper not found", 404));
  if (p.status === "Final") return res.status(409).json(fail("This paper is final."));
  if (p.status === "Approved" && !CELL.includes(req.user.role)) return res.status(409).json(fail("This paper is approved. Only the exam cell can change it."));
  const built = buildPaper({ ...specFromPaper(p), sets: Object.keys(p.sets), setMode: p.setMode, exclude: req.body?.fresh ? allSigs(p) : [] }, ctxFromPaper(p));
  p.sets = built.sets; p.overlap = built.overlap; p.seed = built.seed;
  savePaper(p, req.user, false);
  event(p.id, "regenerated", "", req.user);
  res.json(okd(loadPaper(p.id)));
});

/* One new question for a slot, or a list of alternatives (Replace). Nothing is saved. */
r.post("/api/ps/papers/:id/question", requireAuth(STAFF), (req, res) => {
  const p = loadPaper(+req.params.id);
  if (!p) return res.status(404).json(fail("Paper not found", 404));
  const { type, marks = 1, difficulty = "medium", chapterId, count } = req.body || {};
  if (!QUESTION_TYPES[type]) return res.status(400).json(fail("Unknown question type"));
  const spec = specFromPaper(p), ctx = ctxFromPaper(p), exclude = allSigs(p);
  if (count) return res.json(okd({ items: alternatives(spec, ctx, { type, marks: +marks, difficulty, chapterId, exclude }, Math.min(12, +count)) }));
  const it = oneQuestion(spec, ctx, { type, marks: +marks, difficulty, chapterId, exclude });
  if (!it) return res.status(404).json(fail("No new question is available for this slot — edit it by hand or choose another chapter."));
  res.json(okd({ item: it }));
});

/* Review workflow. */
const FLOW = { submit: ["Draft", "Returned"], approve: ["Submitted"], return: ["Submitted", "Approved"], finalise: ["Approved", "Draft"], reopen: ["Final", "Approved"] };
r.post("/api/ps/papers/:id/status", requireAuth(STAFF), (req, res) => {
  const p = loadPaper(+req.params.id);
  if (!p) return res.status(404).json(fail("Paper not found", 404));
  const { action, note } = req.body || {};
  if (!FLOW[action]) return res.status(400).json(fail("Unknown action"));
  if (["approve", "return", "reopen"].includes(action) && !CELL.includes(req.user.role)) return res.status(403).json(fail("Only the exam cell (HOD, Principal or Admin) can do this."));
  if (action === "finalise" && p.status === "Draft" && !CELL.includes(req.user.role) && p.kind === "paper") return res.status(403).json(fail("Submit the paper to the exam cell for approval first."));
  if (!FLOW[action].includes(p.status)) return res.status(409).json(fail(`Cannot ${action} a paper that is ${p.status}.`));
  const status = { submit: "Submitted", approve: "Approved", return: "Returned", finalise: "Final", reopen: "Draft" }[action];
  run("UPDATE ps_papers SET status=?, review_note=COALESCE(?, review_note), reviewed_by=?, reviewed_at=datetime('now'), updated_at=datetime('now') WHERE id=?", status, note || null, ["approve", "return"].includes(action) ? req.user.name : p.reviewedBy || null, p.id);
  event(p.id, action, note, req.user);
  audit(req.user, `ps.${action}`, "ps_papers", p.id, { code: p.code, note });
  res.json(okd(loadPaper(p.id)));
});

/* Convert a paper into a quiz or homework (new document, linked to the paper). */
r.post("/api/ps/papers/:id/convert", requireAuth(STAFF), (req, res) => {
  const p = loadPaper(+req.params.id);
  if (!p) return res.status(404).json(fail("Paper not found", 404));
  const b = req.body || {};
  const kind = b.kind === "homework" ? "homework" : "quiz";
  const n = Math.min(40, Math.max(3, +b.count || (kind === "quiz" ? 10 : 8)));
  const diff = ["easy", "medium", "hard"].includes(b.difficulty) ? b.difficulty : null;
  const split = (k) => (diff ? { easy: diff === "easy" ? k : 0, medium: diff === "medium" ? k : 0, hard: diff === "hard" ? k : 0 } : { easy: Math.round(k * 0.4), medium: Math.round(k * 0.4), hard: k - Math.round(k * 0.4) * 2 });
  let sections;
  if (kind === "quiz") {
    const types = (b.types && b.types.length ? b.types : ["mcq"]).filter((t) => QUESTION_TYPES[t]?.objective);
    const per = Math.floor(n / types.length);
    sections = types.map((t, i) => ({ key: String.fromCharCode(65 + i), type: t, title: QUESTION_TYPES[t].label, instruction: QUESTION_TYPES[t].instruction, count: i === types.length - 1 ? n - per * (types.length - 1) : per, marks: t === "match" ? 4 : 1, ...split(i === types.length - 1 ? n - per * (types.length - 1) : per) }));
  } else {
    const a = Math.max(1, Math.round(n * 0.4)), bb = Math.max(1, Math.round(n * 0.35)), c = Math.max(1, n - a - bb);
    const num = ["math", "sci"].includes(p.subjectKind);
    sections = [{ key: "A", type: "fill", title: "Fill in the blanks", instruction: QUESTION_TYPES.fill.instruction, count: a, marks: 1, ...split(a) }, { key: "B", type: "vshort", title: "Answer briefly", instruction: QUESTION_TYPES.vshort.instruction, count: bb, marks: 2, ...split(bb) }, { key: "C", type: num ? "numerical" : "short", title: num ? "Practice problems" : "Answer in detail", instruction: num ? QUESTION_TYPES.numerical.instruction : QUESTION_TYPES.short.instruction, count: c, marks: 3, ...split(c) }];
  }
  const spec = { ...specFromPaper(p), sections, sets: ["A"], setMode: "parallel", exclude: b.fresh ? allSigs(p) : [] };
  const built = buildPaper(spec, ctxFromPaper(p));
  const doc = {
    ...p, kind, parentId: p.id, code: nextCode(kind, p.grade, p.subject), title: b.title || `${kind === "quiz" ? "Quiz" : "Homework"} — ${p.subject} (${p.chapters.map((c) => c.title).slice(0, 2).join(", ")}${p.chapters.length > 2 ? "…" : ""})`,
    sections, sets: built.sets, overlap: built.overlap, seed: built.seed, duration: +b.duration || (kind === "quiz" ? 15 : 40), instructions: defaultInstructions(p.level, kind, false),
    quiz: kind === "quiz" ? { showAnswersAfter: b.answerKey !== false } : undefined,
    homework: kind === "homework" ? { dueDays: +b.dueDays || 3, estMinutes: +b.duration || 40, parentNote: String(b.parentNote || "").slice(0, 600) } : undefined,
    settings: { ...p.settings, answerLines: kind === "homework" },
  };
  delete doc.id; delete doc.status;
  const id = savePaper(doc, req.user, true);
  event(id, "converted", `${kind} from ${p.code}`, req.user);
  res.json(okd(loadPaper(id)));
});

/* ---------------- allot sets to students ---------------- */
r.get("/api/ps/sections", requireAuth(STAFF), (req, res) => {
  const rows = q(`SELECT s.id, s.name section, g.name grade, g.id grade_id, (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students
                  FROM sections s JOIN grades g ON g.id=s.grade_id ORDER BY g.id, s.name`);
  res.json(okd(rows));
});
r.post("/api/ps/papers/:id/allot", requireAuth(STAFF), (req, res) => {
  const p = loadPaper(+req.params.id);
  if (!p) return res.status(404).json(fail("Paper not found", 404));
  const codes = Object.keys(p.sets);
  const { sectionIds = [], pattern = "roll" } = req.body || {};
  if (!sectionIds.length) return res.status(400).json(fail("Choose at least one class section"));
  const R = rng(seedOf(p.id, Date.now()));
  let total = 0;
  run("DELETE FROM ps_allotments WHERE paper_id=? AND section_id IN (" + sectionIds.map(() => "?").join(",") + ")", p.id, ...sectionIds.map(Number));
  for (const sid of sectionIds.map(Number)) {
    let st = q("SELECT id, roll_no FROM students WHERE section_id=? AND status='Active' ORDER BY COALESCE(roll_no, 9999), first_name, id", sid);
    if (pattern === "random") st = st.map((x) => [R(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    st.forEach((s, i) => {
      // roll: A, B, C, A, B, C… down the roll list; bench: neighbours on a two-seat bench never share a set.
      const k = pattern === "bench" ? (Math.floor(i / 2) + (i % 2)) % codes.length : i % codes.length;
      run("INSERT OR REPLACE INTO ps_allotments (paper_id, student_id, section_id, set_code, seat_no) VALUES (?,?,?,?,?)", p.id, s.id, sid, codes[k], i + 1);
      total++;
    });
  }
  event(p.id, "allotted", `${total} students · ${pattern}`, req.user);
  audit(req.user, "ps.allot", "ps_papers", p.id, { sections: sectionIds, total, pattern });
  res.json(okd({ allotted: total }));
});
r.get("/api/ps/papers/:id/allotments", requireAuth(STAFF), (req, res) => {
  const rows = q(`SELECT a.set_code, a.seat_no, a.section_id, st.id student_id, st.admission_no, st.roll_no, TRIM(st.first_name || ' ' || COALESCE(st.last_name,'')) name, g.name grade, s.name section
                  FROM ps_allotments a JOIN students st ON st.id=a.student_id JOIN sections s ON s.id=a.section_id JOIN grades g ON g.id=s.grade_id
                  WHERE a.paper_id=? ORDER BY g.id, s.name, a.seat_no`, +req.params.id);
  const summary = {};
  for (const x of rows) summary[x.set_code] = (summary[x.set_code] || 0) + 1;
  res.json(okd({ rows, summary }));
});
r.delete("/api/ps/papers/:id/allotments", requireAuth(STAFF), (req, res) => { run("DELETE FROM ps_allotments WHERE paper_id=?", +req.params.id); res.json(okd({ cleared: true })); });

/* ---------------- diagrams ---------------- */
r.get("/api/ps/diagrams", requireAuth(STAFF), (req, res) => res.json(okd(DIAGRAM_LIBRARY.map(({ id, name, group, params, labels }) => ({ id, name, group, params, labels, svg: drawDiagram(id, params)?.svg || "" })))));
r.post("/api/ps/diagrams/render", requireAuth(STAFF), (req, res) => {
  const { id, params } = req.body || {};
  const d = drawDiagram(String(id), params || {});
  if (!d) return res.status(404).json(fail("Unknown diagram"));
  res.json(okd(d));
});
/** Question drafts for a figure: labelled diagrams get exact keys; other figures get editable templates. */
r.post("/api/ps/diagrams/drafts", requireAuth(STAFF), (req, res) => {
  const { id, params, caption = "the figure" } = req.body || {};
  const info = id ? labelledInfo(String(id)) : null;
  const drafts = [];
  if (info) {
    const labels = info.labels, keys = Object.keys(labels);
    drafts.push({ type: "label", text: `Study the diagram of the ${info.name.toLowerCase()}. Label the parts marked ${keys.join(", ").replace(/, ([^,]*)$/, " and $1")}.`, answer: keys.map((k) => `${k} – ${labels[k]}`).join("; "), marks: Math.min(keys.length, 4) });
    for (const k of keys.slice(0, 2)) drafts.push({ type: "mcq", text: `In the diagram, the part marked ${k} is:`, options: [labels[k], ...keys.filter((x) => x !== k).map((x) => labels[x])].slice(0, 4), answer: labels[k], marks: 1 });
    drafts.push({ type: "short", text: `Name the part marked ${keys[0]} in the diagram and state its function.`, answer: `${labels[keys[0]]} — function as taught in the lesson (teacher to verify).`, marks: 2, needsReview: true });
  } else {
    const name = String(caption || "the figure");
    drafts.push({ type: "short", text: `Observe ${name} carefully and answer: (a) What does it show? (b) Name any two parts or features you can see.`, answer: "Teacher to write the expected answer.", marks: 3, needsReview: true });
    drafts.push({ type: "vshort", text: `Look at ${name}. Identify what is shown.`, answer: "Teacher to write the expected answer.", marks: 1, needsReview: true });
    drafts.push({ type: "label", text: `Label the parts marked in ${name}.`, answer: "Teacher to write the labels.", marks: 2, needsReview: true });
    drafts.push({ type: "picture", text: `Look at the picture and tick (✓) the correct answer.`, options: ["Option 1", "Option 2", "Option 3", "Option 4"], answer: "Option 1", marks: 1, needsReview: true });
  }
  res.json(okd({ drafts }));
});

/* ---------------- question bank ---------------- */
r.get("/api/ps/bank", requireAuth(STAFF), (req, res) => {
  const where = [], args = [];
  for (const k of ["board", "grade", "subject", "type", "difficulty"]) if (req.query[k]) { where.push(`${k}=?`); args.push(req.query[k]); }
  if (req.query.chapter) { where.push("(chapter_id=? OR chapter_title=?)"); args.push(req.query.chapter, req.query.chapter); }
  if (req.query.q) { where.push("text LIKE ?"); args.push(`%${req.query.q}%`); }
  const rows = q(`SELECT id, board, grade, subject, chapter_id, chapter_title, type, difficulty, marks, text, item_json, created_by, created_at FROM ps_bank ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT 400`, ...args)
    .map((r2) => ({ ...r2, item: J(r2.item_json, {}), item_json: undefined }));
  res.json(okd(rows));
});
/** Browse the generator/library/registry pool for a chapter (bank page "Explore"). */
r.post("/api/ps/bank/explore", requireAuth(STAFF), (req, res) => {
  try {
    const { board = "CBSE", grade, subject: sn, chapterId, type = "mcq", difficulty = "medium", count = 10 } = req.body || {};
    const syl = getSyllabus(board, grade);
    const subject = syl.subjects.find((s) => s.name === sn);
    if (!subject) return res.status(400).json(fail("Choose a subject"));
    const chapters = chapterId ? subject.chapters.filter((c) => c.id === chapterId) : subject.chapters;
    const items = alternatives({ chapters, sections: [] }, ctxFor(board, syl.grade.name, subject, syl.grade.level), { type, marks: QUESTION_TYPES[type]?.marks || 1, difficulty, chapterId }, Math.min(20, +count || 10));
    res.json(okd({ items }));
  } catch (e) { res.status(400).json(fail(e.message)); }
});
/* ---------------- build a paper from the bank (pick on the left, preview on the right) ---------------- */
const TYPE_ORDER = ["mcq", "assertion", "fill", "tf", "match", "picture", "vshort", "short", "numerical", "label", "long", "case"];
const KIND_ORIGIN = { paper: "School exam paper", quiz: "Class quiz", homework: "Worksheet / homework" };
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function subjectIdsFor(name) {
  const n = /social/i.test(name) ? "Social" : String(name).split(" ")[0];
  try { return q("SELECT id FROM subjects WHERE name LIKE ?", `${n}%`).map((r2) => r2.id); } catch { return []; }
}
function chapterOf(text, chapters) {
  const t = ` ${norm(text)} `;
  let best = null, bs = 0;
  for (const ch of chapters) {
    const words = norm([ch.title, ...(ch.topics || [])].join(" ")).split(" ").filter((w) => w.length >= 5);
    const sc = words.reduce((a, w) => a + (t.includes(` ${w}`) ? 1 : 0), 0);
    if (sc > bs) { bs = sc; best = ch; }
  }
  return bs >= 1 ? best : null;
}
/** Questions already used in this school's papers, quizzes, worksheets and class assessments. */
function schoolHistory(board, syl, subject, chapters) {
  const out = [];
  const ids = new Set(chapters.map((c) => c.id));
  for (const row of q("SELECT id, code, kind, title, year, status, data_json FROM ps_papers WHERE board=? AND grade=? AND subject=? ORDER BY id DESC LIMIT 60", board, syl.grade.name, subject.name)) {
    const d = J(row.data_json, {});
    const origin = `${KIND_ORIGIN[row.kind] || "School paper"} · ${row.title}${row.year ? ` (${row.year})` : ""}`;
    for (const set of Object.values(d.sets || {})) for (const sec of set.sections || []) for (const it of sec.items || []) {
      if (!it.text || it.placeholder || !ids.has(it.chapterId)) continue;
      out.push({ ...it, origin, originKind: row.kind, paperCode: row.code });
    }
  }
  // Online class assessments set in the LMS for this grade and subject.
  try {
    const g = q1("SELECT id FROM grades WHERE name=?", syl.grade.name)?.id;
    const subs = subjectIdsFor(subject.name);
    if (g && subs.length) {
      for (const a of q(`SELECT id, title FROM lms_assessments WHERE grade_id=? AND subject_id IN (${subs.map(() => "?").join(",")}) ORDER BY id DESC LIMIT 40`, g, ...subs)) {
        const aCh = chapterOf(a.title, chapters);
        for (const x of q("SELECT prompt, options, answer_index, marks, explanation FROM lms_assessment_questions WHERE assessment_id=? ORDER BY order_no", a.id)) {
          const opts = J(x.options, []);
          const ch = chapterOf(x.prompt, chapters) || aCh;
          if (!ch || opts.length < 2) continue;
          out.push(finishItem({ type: "mcq", text: x.prompt, options: opts.map(String), answer: String(opts[x.answer_index] ?? ""), explanation: x.explanation || "", difficulty: "medium", bloom: "Understand", source: "assessment", origin: `Class assessment · ${a.title}` }, { type: "mcq", marks: +x.marks || 1 }, ch));
        }
      }
    }
  } catch { /* LMS tables may not exist yet */ }
  return out;
}
const originGroup = (o) => {
  const s = String(o || "");
  if (/previous|board paper|sslc|past paper/i.test(s)) return "Previous year papers";
  if (/sample|specimen|released|checkpoint/i.test(s)) return "Sample & specimen papers";
  if (/exemplar/i.test(s)) return "Exemplar problems";
  if (/textbook/i.test(s) && !/concept/i.test(s)) return "Textbook exercises";
  if (/concept notes/i.test(s)) return "Textbook concept notes";
  if (/^school exam paper/i.test(s)) return "School exam papers";
  if (/worksheet|homework|quiz/i.test(s)) return "Worksheets & quizzes";
  if (/class assessment/i.test(s)) return "Class assessments";
  if (/generator/i.test(s)) return "Practice generator";
  return "Question banks";
};
r.post("/api/ps/bank/browse", requireAuth(STAFF), (req, res) => {
  try {
    const { board = "CBSE", grade, subject: sn, chapterIds = [], types = [], difficulty = [], groups = [], q: needle = "" } = req.body || {};
    const syl = getSyllabus(board, grade);
    const subject = syl.subjects.find((s) => s.name === sn);
    if (!subject) return res.status(400).json(fail("Choose a subject"));
    const chapters = chapterIds.length ? subject.chapters.filter((c) => chapterIds.includes(c.id)) : subject.chapters;
    if (!chapters.length) return res.status(400).json(fail("Choose at least one chapter"));
    const ctx = ctxFor(board, syl.grade.name, subject, syl.grade.level);
    const T = (Array.isArray(types) ? types : []).filter((t) => QUESTION_TYPES[t]);
    const per = Math.max(3, Math.min(8, Math.round(48 / chapters.length)));
    const all = [], seen = new Set();
    const push = (it) => { if (!it?.sig || seen.has(it.sig)) return; seen.add(it.sig); all.push({ ...it, group: originGroup(it.origin) }); };
    for (const it of schoolHistory(board, syl, subject, chapters)) if (!T.length || T.includes(it.type)) push(it);
    for (const ch of chapters) for (const it of poolForChapter(ch, ctx, T, per)) push(it);
    const order = new Map(subject.chapters.map((c, i) => [c.id, i]));
    all.sort((a, b) => (order.get(a.chapterId) ?? 99) - (order.get(b.chapterId) ?? 99) || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
    const count = (f) => all.reduce((m, it) => { const k = f(it); m[k] = (m[k] || 0) + 1; return m; }, {});
    const facets = { groups: count((it) => it.group), types: count((it) => it.type), difficulty: count((it) => it.difficulty || "medium"), chapters: count((it) => it.chapterId) };
    const n = norm(needle);
    const items = all.filter((it) => (!difficulty.length || difficulty.includes(it.difficulty || "medium")) && (!groups.length || groups.includes(it.group)) && (!n || norm(`${it.text} ${it.passage || ""} ${it.answer || ""}`).includes(n)));
    res.json(okd({ items: items.slice(0, 600), total: items.length, pool: all.length, facets, chapters: subject.chapters.map((c) => ({ id: c.id, title: c.title, order: c.order })) }));
  } catch (e) { res.status(400).json(fail(e.message)); }
});
r.post("/api/ps/bank/compose", requireAuth(STAFF), (req, res) => {
  try { res.json(okd(composePaper(req.body || {}, req.user))); } catch (e) { res.status(400).json(fail(e.message)); }
});
/** Lay chosen questions out as a Paper Studio paper (sections by type and marks) and save it.
 *  Used by the bank builder and by lesson-plan conversions. Returns the saved paper. */
export function composePaper(body, user) {
    const { board = "CBSE", grade, subject: sn, items = [], kind = "paper", title, examName, duration, examDate, instructions, groupBy = "type", note } = body;
    const syl = getSyllabus(board, grade);
    const subject = syl.subjects.find((s) => s.name === sn);
    if (!subject) throw new Error("Choose a subject");
    const picked = (Array.isArray(items) ? items : []).filter((it) => it && it.text && QUESTION_TYPES[it.type]).slice(0, 120);
    if (!picked.length) throw new Error("Pick at least one question");
    const byId = new Map(subject.chapters.map((c) => [c.id, c]));
    // Sections: one per question type and marks, in the board's usual order (objective first, case-based last).
    const groups = [];
    for (const it of picked) {
      const marks = Math.max(1, Math.min(20, Math.round(+it.marks || QUESTION_TYPES[it.type].marks || 1)));
      const key = groupBy === "asis" ? "all" : `${it.type}|${marks}`;
      let g = groups.find((x) => x.key === key);
      if (!g) groups.push(g = { key, type: it.type, marks, items: [] });
      g.items.push(finishItem({ ...it, marks }, { type: it.type, marks }, byId.get(it.chapterId) || { id: it.chapterId, title: it.chapter }));
    }
    if (groupBy !== "asis") groups.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.marks - b.marks);
    const sections = groups.map((g, i) => {
      const t = QUESTION_TYPES[g.type];
      const dc = (d) => g.items.filter((x) => (x.difficulty || "medium") === d).length;
      const mixed = groupBy === "asis";
      return { key: String.fromCharCode(65 + i), type: g.type, title: mixed ? "Questions" : `${t.label}${g.items.length > 1 ? ` — ${g.marks} mark${g.marks > 1 ? "s" : ""} each` : ""}`, instruction: mixed ? "Answer all the questions." : t.instruction,
        count: g.items.length, marks: g.marks, easy: dc("easy"), medium: dc("medium"), hard: dc("hard"), attempt: null, orChoice: false, items: g.items };
    });
    const chapterIds = [...new Set(picked.map((it) => it.chapterId).filter(Boolean))];
    const chapters = chapterIds.map((id) => byId.get(id)).filter(Boolean);
    const sc = school();
    const spec = sections.map(({ items: _i, ...x }) => x);
    const set = { code: "A", sections, stats: { reused: 0, review: picked.filter((x) => x.needsReview).length, missing: 0, fromBank: true } };
    const paper = {
      kind, title: title || `${kind === "quiz" ? "Quiz" : kind === "homework" ? "Worksheet" : "Examination"} — ${subject.name}`, board, boardName: syl.board.name, boardFull: syl.board.full,
      grade: syl.grade.name, level: syl.grade.level, band: syl.grade.band, subject: subject.name, subjectKind: subject.kind, year: sc.session, examDate: examDate || "", duration: +duration || 60,
      chapters: chapters.map((c) => ({ id: c.id, title: c.title })), chaptersFull: chapters.map(({ id, title, topics, concepts, gens, registryId }) => ({ id, title, topics, concepts, gens, registryId })),
      syllabusSource: subject.source, syllabusStatus: subject.status, sections: spec, setMode: "parallel", seed: seedOf(Date.now()), sets: { A: set }, overlap: [],
      instructions: Array.isArray(instructions) && instructions.length ? instructions.map(String) : defaultInstructions(syl.grade.level, kind, false),
      header: { school: sc.name, address: sc.address, logo: sc.logo, affiliation: sc.affiliation, examName: examName || "", showRollBox: true, showNameBox: true },
      settings: { fontSize: 14, answerLines: kind !== "quiz", showMarks: true, showChapter: false, dyslexiaFont: false },
      homework: kind === "homework" ? { dueDays: 3, estMinutes: +duration || 40, parentNote: "" } : undefined, quiz: kind === "quiz" ? { showAnswersAfter: true } : undefined,
      builtFrom: { bank: true, sources: [...new Set(picked.map((x) => x.origin).filter(Boolean))].slice(0, 20) },
    };
    paper.code = nextCode(kind, paper.grade, paper.subject);
    const id = savePaper(paper, user, true);
    event(id, "generated", note || `Built from the question bank · ${picked.length} questions`, user);
    audit(user, "ps.compose", "ps_papers", id, { code: paper.code, questions: picked.length });
    return loadPaper(id);
}
r.post("/api/ps/bank", requireAuth(STAFF), (req, res) => {
  const { board, grade, subject, chapterId, chapterTitle, item } = req.body || {};
  if (!item?.text || !item?.type) return res.status(400).json(fail("A question needs text and a type"));
  const clean = { ...item }; delete clean.id; delete clean.reused;
  const info = run("INSERT INTO ps_bank (board, grade, subject, chapter_id, chapter_title, type, difficulty, marks, text, item_json, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    board || "", grade || "", subject || "", chapterId || item.chapterId || "", chapterTitle || item.chapter || "", item.type, item.difficulty || "medium", +item.marks || 1, String(item.text).slice(0, 4000), JSON.stringify(clean), req.user.name);
  res.json(okd({ id: Number(info.lastInsertRowid) }));
});
r.delete("/api/ps/bank/:id", requireAuth(STAFF), (req, res) => { run("DELETE FROM ps_bank WHERE id=?", +req.params.id); res.json(okd({ deleted: true })); });

/* ---------------- dashboard ---------------- */
r.get("/api/ps/stats", requireAuth(STAFF), (req, res) => {
  const by = q("SELECT kind, status, COUNT(*) n FROM ps_papers GROUP BY kind, status");
  const recent = q("SELECT id, code, kind, title, grade, subject, status, total_marks, sets, updated_at FROM ps_papers ORDER BY updated_at DESC, id DESC LIMIT 8");
  const pending = q("SELECT id, code, kind, title, grade, subject, created_by, updated_at FROM ps_papers WHERE status='Submitted' ORDER BY updated_at LIMIT 20");
  const bank = q1("SELECT COUNT(*) n FROM ps_bank")?.n || 0;
  const allotted = q1("SELECT COUNT(DISTINCT paper_id) n FROM ps_allotments")?.n || 0;
  const sum = (f) => by.filter(f).reduce((a, x) => a + x.n, 0);
  res.json(okd({ papers: sum((x) => x.kind === "paper"), quizzes: sum((x) => x.kind === "quiz"), homework: sum((x) => x.kind === "homework"), submitted: sum((x) => x.status === "Submitted"), final: sum((x) => x.status === "Final" || x.status === "Approved"), bank, allotted, recent, pending }));
});

export default r;
