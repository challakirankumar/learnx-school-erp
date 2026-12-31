// Year-end promotion — move whole grades up at once (or a chosen few), with per-student exceptions.
//
// Preview → each chosen grade moves to the next grade; sections map by name (8 B → 9 B, otherwise the
// first section of the next grade); the top grade graduates. Exceptions (repeat the year, keep out of
// this run) start from the results workspace's promotion decisions ("Repeat class"). Run → one
// transaction, roll numbers renumbered by name in every class that received students, a lifecycle
// event per student, an audit entry and a note to each class teacher. Every run stores each student's
// previous grade/section/roll/status so it can be undone while nothing has changed since.
import { Router } from "express";
import { db, q, q1, run, requireAuth, audit, logActivity } from "../lib/db.js";

const r = Router();
const ROLES = ["Super Admin", "School Super Admin", "School Admin", "Principal", "Registrar"];
const bad = (msg, code = 400) => Object.assign(new Error(msg), { status: code });
const wrap = (fn) => (req, res) => {
  try { const out = fn(req, res); if (out !== undefined) res.json(out); }
  catch (e) { res.status(e.status || 500).json({ ok: false, error: e.status ? e.message : "Something went wrong. Please try again.", code: e.status || 500 }); if (!e.status) console.error("[promotion]", e); }
};
const fullName = "st.first_name || ' ' || COALESCE(st.last_name,'')";
const J = (s, d) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
let ready = false;
function ensure() {
  if (ready) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS promotion_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT DEFAULT (datetime('now')), by_id INTEGER, by_name TEXT,
      note TEXT, grades_json TEXT, promoted INTEGER, graduated INTEGER, repeated INTEGER, skipped INTEGER, undone_at TEXT, undone_by TEXT);
    CREATE TABLE IF NOT EXISTS promotion_items (run_id INTEGER NOT NULL, student_id INTEGER NOT NULL, action TEXT NOT NULL,
      from_grade INTEGER, from_section INTEGER, from_roll INTEGER, from_status TEXT,
      to_grade INTEGER, to_section INTEGER, to_roll INTEGER, to_status TEXT, PRIMARY KEY (run_id, student_id));
  `);
  ready = true;
}
r.use("/api/students/promotion", requireAuth(ROLES), (req, res, next) => { try { ensure(); next(); } catch (e) { next(e); } });

function plan(gradeIds) {
  const grades = q("SELECT id, name, order_no FROM grades ORDER BY order_no");
  const sections = q(`SELECT s.id, s.name, s.grade_id, u.name class_teacher, (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students
    FROM sections s LEFT JOIN users u ON u.id=s.class_teacher_id ORDER BY s.name`);
  const chosen = new Set(gradeIds.length ? gradeIds : grades.map((g) => g.id));
  // the latest promotion decision recorded in the results workspace, per student
  let decisions = new Map();
  try { decisions = new Map(q("SELECT student_id, decision, note FROM rw_promotion ORDER BY at").map((x) => [x.student_id, x])); } catch { /* results workspace not used yet */ }
  const out = [];
  grades.forEach((g, i) => {
    if (!chosen.has(g.id)) return;
    const next = grades[i + 1] || null;
    const mySecs = sections.filter((s) => s.grade_id === g.id);
    const nextSecs = next ? sections.filter((s) => s.grade_id === next.id) : [];
    const mapping = mySecs.map((s) => {
      const to = next ? (nextSecs.find((n) => n.name.toLowerCase() === s.name.toLowerCase()) || nextSecs[0] || null) : null;
      return { from: s.id, from_label: `${g.name} ${s.name}`, to: to?.id || null, to_label: to ? `${next.name} ${to.name}` : next ? "No section" : "Graduate", students: s.students, same_name: !!to && to.name === s.name };
    });
    const students = q(`SELECT st.id, ${fullName} name, st.admission_no, st.roll_no, st.section_id, s.name section FROM students st JOIN sections s ON s.id=st.section_id
      WHERE st.grade_id=? AND st.status='Active' ORDER BY s.name, st.roll_no`, g.id).map((s) => {
      const d = decisions.get(s.id);
      return { ...s, recommendation: d?.decision || null, rec_note: d?.note || null, default_action: d && /repeat/i.test(d.decision) ? "repeat" : next ? "promote" : "graduate" };
    });
    out.push({ id: g.id, name: g.name, next: next ? { id: next.id, name: next.name, sections: nextSecs.map((n) => ({ id: n.id, label: `${next.name} ${n.name}` })) } : null,
      final: !next, mapping, students, count: students.length,
      next_occupied: next && !chosen.has(next.id) ? sections.filter((s) => s.grade_id === next.id).reduce((a, s) => a + s.students, 0) : 0 });
  });
  return out;
}

r.get("/api/students/promotion/preview", wrap((req) => {
  if (req.query.grades_only) return { ok: true, all_grades: q("SELECT id, name FROM grades ORDER BY order_no") };
  const ids = String(req.query.grade_ids || "").split(",").map(Number).filter(Boolean);
  const grades = plan(ids);
  const ay = q1("SELECT name FROM academic_years WHERE is_current=1")?.name || "";
  const nextAy = q1("SELECT name FROM academic_years WHERE start_date > (SELECT start_date FROM academic_years WHERE is_current=1) ORDER BY start_date LIMIT 1")?.name || null;
  return { ok: true, session: ay, next_session: nextAy, grades, all_grades: q("SELECT id, name FROM grades ORDER BY order_no"),
    totals: { students: grades.reduce((a, g) => a + g.count, 0), repeat_suggested: grades.reduce((a, g) => a + g.students.filter((s) => s.default_action === "repeat").length, 0) } };
}));

r.post("/api/students/promotion/run", wrap((req) => {
  const u = req.user; const b = req.body || {};
  const ids = (Array.isArray(b.grade_ids) ? b.grade_ids : []).map(Number).filter(Boolean);
  if (!ids.length) throw bad("Choose at least one grade to promote.");
  if (String(b.confirm || "").trim().toUpperCase() !== "PROMOTE") throw bad("Type PROMOTE to confirm.");
  const actions = b.actions && typeof b.actions === "object" ? b.actions : {};
  const secMap = b.section_map && typeof b.section_map === "object" ? b.section_map : {};
  const grades = plan(ids);
  const note = String(b.note || "").trim().slice(0, 300) || null;
  const counts = { promoted: 0, graduated: 0, repeated: 0, skipped: 0 };
  const touched = new Set();
  const items = [];
  for (const g of grades) {
    for (const s of g.students) {
      let act = actions[s.id] || s.default_action;
      if (!["promote", "graduate", "repeat", "skip"].includes(act)) act = s.default_action;
      if (act === "promote" && !g.next) act = "graduate";
      if (act === "graduate" && g.next && !actions[s.id]) act = "promote";
      if (act === "promote") {
        const m = g.mapping.find((x) => x.from === s.section_id);
        const to = Number(secMap[s.section_id]) || m?.to;
        if (!to || !g.next.sections.some((x) => x.id === to)) throw bad(`${g.name} ${s.section} has no target section in ${g.next.name}. Add a section or choose one.`);
        items.push({ s, g, act, to_grade: g.next.id, to_section: to, to_status: "Active" }); touched.add(to);
      } else if (act === "graduate") items.push({ s, g, act, to_grade: g.id, to_section: s.section_id, to_status: "Graduated" });
      else items.push({ s, g, act, to_grade: g.id, to_section: s.section_id, to_status: "Active" });
      counts[act === "promote" ? "promoted" : act === "graduate" ? "graduated" : act === "repeat" ? "repeated" : "skipped"]++;
    }
  }
  const runId = db.transaction(() => {
    const id = Number(run("INSERT INTO promotion_runs (by_id, by_name, note, grades_json, promoted, graduated, repeated, skipped) VALUES (?,?,?,?,?,?,?,?)",
      u.id, u.name, note, JSON.stringify(grades.map((g) => ({ id: g.id, name: g.name, to: g.next?.name || "Graduated" }))), counts.promoted, counts.graduated, counts.repeated, counts.skipped).lastInsertRowid);
    const prev = new Map(q(`SELECT id, grade_id, section_id, roll_no, status FROM students WHERE id IN (${items.map(() => "?").join(",") || "NULL"})`, ...items.map((x) => x.s.id)).map((x) => [x.id, x]));
    const leaving = new Date().toISOString().slice(0, 10);
    for (const it of items) {
      if (it.act === "promote") run("UPDATE students SET grade_id=?, section_id=? WHERE id=?", it.to_grade, it.to_section, it.s.id);
      if (it.act === "graduate") run("UPDATE students SET status='Graduated', leaving_date=COALESCE(leaving_date, ?) WHERE id=?", leaving, it.s.id);
      if (it.act === "repeat") touched.add(it.s.section_id);
    }
    // renumber roll numbers by name in every class that received students
    if (b.renumber !== false) for (const sid of touched) {
      const list = q(`SELECT st.id FROM students st WHERE st.section_id=? AND st.status='Active' ORDER BY st.first_name, st.last_name`, sid);
      list.forEach((x, i) => run("UPDATE students SET roll_no=? WHERE id=?", i + 1, x.id));
    }
    const ins = db.prepare(`INSERT INTO promotion_items (run_id, student_id, action, from_grade, from_section, from_roll, from_status, to_grade, to_section, to_roll, to_status) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    const life = db.prepare("INSERT INTO student_lifecycle_events (student_id, event_type, title, detail, actor_name, source_module, related_id) VALUES (?,?,?,?,?,?,?)");
    const now = new Map(q(`SELECT st.id, st.roll_no, g.name grade, s.name section FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id WHERE st.id IN (${items.map(() => "?").join(",") || "NULL"})`, ...items.map((x) => x.s.id)).map((x) => [x.id, x]));
    for (const it of items) {
      const p = prev.get(it.s.id); const n = now.get(it.s.id);
      ins.run(id, it.s.id, it.act, p.grade_id, p.section_id, p.roll_no, p.status, it.to_grade, it.to_section, n?.roll_no ?? null, it.to_status);
      if (it.act === "skip") continue;
      const title = it.act === "promote" ? "Promoted" : it.act === "graduate" ? "Graduated" : "Repeating the year";
      const detail = it.act === "promote" ? `${it.g.name} · ${it.s.section} → ${n.grade} · ${n.section}, roll ${n.roll_no} (year-end promotion)`
        : it.act === "graduate" ? `Completed ${it.g.name} — marked Graduated (year-end promotion)` : `Stays in ${it.g.name} · ${it.s.section} for the next session`;
      life.run(it.s.id, it.act === "promote" ? "promoted" : it.act === "graduate" ? "graduated" : "repeat_year", title, detail + (note ? ` — ${note}` : ""), u.name, "students", id);
    }
    for (const sid of touched) {
      const ct = q1("SELECT s.class_teacher_id, g.name grade, s.name FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.id=?", sid);
      if (ct?.class_teacher_id) run("INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)", ct.class_teacher_id,
        `Your class list changed — ${ct.grade} ${ct.name}`, `Year-end promotion by ${u.name}: ${ct.grade} ${ct.name} now has its new learners and roll numbers.`, "students",
        JSON.stringify({ module: "students", view: "directory", params: { section_id: sid } }));
    }
    return id;
  })();
  audit(u, "BULK_PROMOTION", "promotion_run", runId, { grades: grades.map((g) => g.name), ...counts });
  logActivity(u.name, "ran year-end promotion", "STUDENTS", `${counts.promoted} promoted · ${counts.graduated} graduated · ${counts.repeated} repeating`);
  return { ok: true, run_id: runId, ...counts };
}));

r.get("/api/students/promotion/runs", wrap(() => ({ ok: true, runs: q("SELECT * FROM promotion_runs ORDER BY id DESC LIMIT 20").map((x) => ({ ...x, grades: J(x.grades_json, []) })) })));

r.post("/api/students/promotion/runs/:id/undo", wrap((req) => {
  const u = req.user; const id = Number(req.params.id);
  const runRow = q1("SELECT * FROM promotion_runs WHERE id=?", id); if (!runRow) throw bad("Promotion run not found.", 404);
  if (runRow.undone_at) throw bad("This run was already undone.", 409);
  const later = q1("SELECT id FROM promotion_runs WHERE id>? AND undone_at IS NULL", id);
  if (later) throw bad("Undo the later promotion run first.", 409);
  const items = q("SELECT * FROM promotion_items WHERE run_id=?", id);
  let restored = 0, changed = 0;
  db.transaction(() => {
    for (const it of items) {
      if (it.action === "skip") continue;
      const st = q1("SELECT grade_id, section_id, status FROM students WHERE id=?", it.student_id); if (!st) continue;
      if (st.grade_id !== it.to_grade || st.section_id !== it.to_section || st.status !== it.to_status) { changed++; continue; }
      run("UPDATE students SET grade_id=?, section_id=?, roll_no=?, status=?, leaving_date=CASE WHEN ?='Graduated' THEN NULL ELSE leaving_date END WHERE id=?",
        it.from_grade, it.from_section, it.from_roll, it.from_status, it.to_status, it.student_id);
      run("INSERT INTO student_lifecycle_events (student_id, event_type, title, detail, actor_name, source_module, related_id) VALUES (?,?,?,?,?,?,?)",
        it.student_id, "promotion_undone", "Promotion undone", `Year-end promotion run #${id} was reversed`, u.name, "students", id);
      restored++;
    }
    run("UPDATE promotion_runs SET undone_at=datetime('now'), undone_by=? WHERE id=?", u.name, id);
  })();
  audit(u, "BULK_PROMOTION_UNDO", "promotion_run", id, { restored, changed });
  return { ok: true, restored, changed };
}));

export default r;
