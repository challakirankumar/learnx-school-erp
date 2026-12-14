// People 360 — the complete record of a student, a parent and a staff member.
//   · Student 360+: section & house moves (with history), houses/groups the school
//     names itself, payment history with invoice lines, report cards, health,
//     canteen wallet + canteen/store purchases, library, transport (route, stop,
//     driver), hostel, weekly timetable, extra tuitions, "a day in the life",
//     a Student Pulse index and early-warning signals.
//   · Parent accounts: one family record (deduplicated by phone) with children,
//     fees across children, wallets, communication log, portal account actions
//     (create, reset password, change login email, suspend), contact edits.
//   · Staff 360: personal bio, documents checklist, login management; transport
//     staff (drivers) with vehicle compliance, route, students and trips.
import { Router } from "express";
import { randomBytes } from "crypto";
import { all, get, run, ok, fail, requireAuth, audit, int, ADMIN_ROLES } from "../lib/db.js";
import { scryptHash } from "../lib/identity.js";
const r = Router();
const OFFICE = [...ADMIN_ROLES, "School Super Admin", "Co-ordinator"];
const HEALTH = [...ADMIN_ROLES, "School Super Admin", "Co-ordinator", "Nurse"];
const HR = ["School Admin", "Principal", "Registrar", "HR Manager"];

const has = (t) => !!get("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", [t]);
const cols = (t) => new Set(all(`PRAGMA table_info(${t})`).map(c => c.name));
const safe = (fn, d) => { try { return fn(); } catch { return d; } };
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const tempPassword = () => "Lx-" + randomBytes(4).toString("hex") + "!" + (10 + (randomBytes(1)[0] % 89));

/* ---------------- schema (idempotent) ---------------- */
run("CREATE TABLE IF NOT EXISTS houses (id INTEGER PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL)");
for (const [c, t] of [["motto", "TEXT"], ["captain", "TEXT"], ["active", "INTEGER DEFAULT 1"]]) if (!cols("houses").has(c)) run(`ALTER TABLE houses ADD COLUMN ${c} ${t}`);
if (!cols("students").has("house_id")) run("ALTER TABLE students ADD COLUMN house_id INTEGER");
run(`CREATE TABLE IF NOT EXISTS student_section_history (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, kind TEXT,
  from_id INTEGER, to_id INTEGER, from_label TEXT, to_label TEXT, reason TEXT, by_name TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS student_tuitions (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, subject TEXT NOT NULL,
  tutor TEXT, provider TEXT DEFAULT 'In-school', mode TEXT DEFAULT 'Offline', days TEXT, start_time TEXT, end_time TEXT, venue TEXT,
  fee REAL DEFAULT 0, fee_cycle TEXT DEFAULT 'Monthly', start_date TEXT, end_date TEXT, status TEXT DEFAULT 'Active', goal TEXT, notes TEXT,
  created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS guardian_extras (guardian_id INTEGER PRIMARY KEY, address TEXT, alt_phone TEXT, whatsapp TEXT,
  second_name TEXT, second_relation TEXT, second_phone TEXT, second_email TEXT, second_occupation TEXT,
  preferred_channel TEXT DEFAULT 'WhatsApp', language TEXT, annual_income TEXT, notes TEXT, updated_at TEXT)`);
run(`CREATE TABLE IF NOT EXISTS staff_extras (user_id INTEGER PRIMARY KEY, dob TEXT, gender TEXT, blood_group TEXT, marital_status TEXT,
  personal_email TEXT, address TEXT, city TEXT, emergency_name TEXT, emergency_relation TEXT, emergency_phone TEXT, aadhaar TEXT,
  languages TEXT, skills TEXT, photo TEXT, updated_at TEXT)`);
run(`CREATE TABLE IF NOT EXISTS staff_documents (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, doc_type TEXT, number TEXT,
  expiry TEXT, verified INTEGER DEFAULT 0, note TEXT, uploaded_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS driver_extras (driver_id INTEGER PRIMARY KEY, licence_no TEXT, licence_class TEXT, licence_expiry TEXT,
  badge_no TEXT, police_verified_on TEXT, medical_fit_until TEXT, dob TEXT, address TEXT, emergency_phone TEXT, joined_at TEXT,
  experience_years REAL, training TEXT, notes TEXT, updated_at TEXT)`);

const DOC_CHECKLIST = ["Offer / appointment letter", "Aadhaar / ID proof", "PAN card", "Qualification certificates", "Experience letters", "Police verification", "Bank details (cancelled cheque)", "Medical fitness"];

function seedOnce() {
  if (get("SELECT 1 FROM settings WHERE key='people360.seeded'")) return;
  safe(() => {
    const subjects = [["Mathematics", "Mr. Ravi Iyer", "In-school", "Mon,Wed", "15:45", "16:45", 1800, "Board-exam confidence"],
      ["Abacus", "BrainGym Academy", "External", "Sat", "10:00", "11:00", 1200, "Mental arithmetic"],
      ["English Phonics", "Ms. Anita Rao", "In-school", "Tue,Thu", "15:45", "16:30", 1500, "Reading fluency"],
      ["Science Olympiad prep", "Olympiad Club", "In-school", "Fri", "15:45", "17:00", 2000, "NSO Level 2"],
      ["Hindi", "Mrs. Kavita Joshi", "External", "Sat", "16:00", "17:00", 1000, "Second-language support"]];
    for (let sid = 16; sid <= 40; sid++) {
      if (sid % 2) continue;
      const s = subjects[sid % subjects.length];
      run(`INSERT INTO student_tuitions (student_id, subject, tutor, provider, days, start_time, end_time, venue, fee, start_date, goal, created_by)
        VALUES (?,?,?,?,?,?,?,?,?,date('now','-60 day'),?, 'System')`, [sid, s[0], s[1], s[2], s[3], s[4], s[5], s[2] === "In-school" ? "Activity Room 2" : "Off-campus", s[6], s[7]]);
    }
    for (const u of all("SELECT id FROM users WHERE role NOT IN ('Parent','Student','Visitor') LIMIT 400")) {
      DOC_CHECKLIST.forEach((d, i) => {
        if ((u.id + i) % 5 === 0) return; // some gaps so the checklist shows what is missing
        run("INSERT INTO staff_documents (user_id, doc_type, verified, uploaded_by, expiry) VALUES (?,?,?,?,?)",
          [u.id, d, (u.id + i) % 3 ? 1 : 0, "HR Office", d === "Medical fitness" ? `2027-0${1 + (u.id % 8)}-15` : null]);
      });
    }
    if (has("transport_drivers")) for (const d of all("SELECT id FROM transport_drivers")) {
      run(`INSERT OR IGNORE INTO driver_extras (driver_id, licence_no, licence_class, licence_expiry, badge_no, police_verified_on, medical_fit_until, joined_at, experience_years, training)
        VALUES (?,?,?,?,?,?,?,?,?,?)`, [d.id, `KA01 2014${String(100000 + d.id * 7919).slice(-7)}`, "HTV / Transport", `202${7 + (d.id % 3)}-0${1 + (d.id % 9)}-20`,
          `BDG-${400 + d.id}`, `2026-0${1 + (d.id % 9)}-10`, d.id % 6 === 0 ? "2026-12-28" : `2027-0${1 + (d.id % 9)}-01`, `20${15 + (d.id % 9)}-06-01`, 4 + (d.id % 12),
          "Defensive driving, First aid, POCSO awareness"]);
    }
  }, null);
  run("INSERT OR REPLACE INTO settings (key, value) VALUES ('people360.seeded','1')");
}

/* ======================= HOUSES / GROUPS ======================= */
const groupLabel = () => (get("SELECT value FROM settings WHERE key='students.group_label'") || {}).value || "House";
r.get("/api/houses", requireAuth(), (req, res) => {
  const houses = all(`SELECT h.*, (SELECT COUNT(*) FROM students s WHERE s.house_id=h.id AND s.status='Active') students,
      (SELECT IFNULL(SUM(c.points),0) FROM student_commendations c JOIN students s ON s.id=c.student_id WHERE s.house_id=h.id) points
    FROM houses h WHERE COALESCE(h.active,1)=1 ORDER BY h.id`);
  res.json(ok({ houses, label: groupLabel() }));
});
r.post("/api/houses", requireAuth(OFFICE), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  if (!name) return res.status(400).json(fail("Give the house / group a name"));
  if (get("SELECT 1 FROM houses WHERE lower(name)=lower(?) AND COALESCE(active,1)=1", [name])) return res.status(409).json(fail(`${name} already exists`, 409));
  const id = run("INSERT INTO houses (name, color, motto, captain, active) VALUES (?,?,?,?,1)", [name, b.color || "#3048B8", b.motto || null, b.captain || null]).lastInsertRowid;
  audit(req.user, "HOUSE_CREATE", "house", id, { name });
  res.json(ok({ id }));
});
r.put("/api/houses/label", requireAuth(OFFICE), (req, res) => {
  const v = String(req.body?.label || "").trim().slice(0, 24) || "House";
  run("INSERT OR REPLACE INTO settings (key, value) VALUES ('students.group_label', ?)", [v]);
  res.json(ok({ label: v }));
});
r.put("/api/houses/:id(\\d+)", requireAuth(OFFICE), (req, res) => {
  const h = get("SELECT * FROM houses WHERE id=?", [req.params.id]);
  if (!h) return res.status(404).json(fail("House not found", 404));
  const b = req.body || {};
  run("UPDATE houses SET name=?, color=?, motto=?, captain=? WHERE id=?", [String(b.name ?? h.name).trim() || h.name, b.color ?? h.color, b.motto ?? h.motto, b.captain ?? h.captain, h.id]);
  audit(req.user, "HOUSE_UPDATE", "house", h.id, b);
  res.json(ok({}));
});
r.delete("/api/houses/:id(\\d+)", requireAuth(OFFICE), (req, res) => {
  const h = get("SELECT * FROM houses WHERE id=?", [req.params.id]);
  if (!h) return res.status(404).json(fail("House not found", 404));
  const n = get("SELECT COUNT(*) c FROM students WHERE house_id=? AND status='Active'", [h.id]).c;
  if (n) return res.status(409).json(fail(`${h.name} still has ${n} students — move them to another ${groupLabel().toLowerCase()} first`, 409));
  run("UPDATE houses SET active=0 WHERE id=?", [h.id]);
  audit(req.user, "HOUSE_ARCHIVE", "house", h.id, {});
  res.json(ok({}));
});

/* ======================= STUDENT: SECTION & HOUSE ======================= */
function lifeEvent(studentId, type, title, detail, actor) {
  safe(() => run("INSERT INTO student_lifecycle_events (student_id, event_type, title, detail, actor_name, source_module) VALUES (?,?,?,?,?,?)",
    [studentId, type, title, detail || null, actor || null, "students"]), null);
}
r.get("/api/students/:id(\\d+)/placement", requireAuth(), (req, res) => {
  const st = get("SELECT st.*, g.name grade FROM students st JOIN grades g ON g.id=st.grade_id WHERE st.id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const sections = all(`SELECT s.id, s.name, s.capacity, u.name class_teacher,
      (SELECT COUNT(*) FROM students x WHERE x.section_id=s.id AND x.status='Active') strength,
      (SELECT COUNT(*) FROM students x WHERE x.section_id=s.id AND x.status='Active' AND x.gender IN ('M','Male')) boys,
      (SELECT COUNT(*) FROM students x WHERE x.section_id=s.id AND x.status='Active' AND x.gender IN ('F','Female')) girls,
      (SELECT ROUND(AVG(rc.percent),1) FROM report_cards rc JOIN students x ON x.id=rc.student_id WHERE x.section_id=s.id) avg_percent,
      ${has("adm_section_profiles") ? "(SELECT label FROM adm_section_profiles p WHERE p.section_id=s.id)" : "NULL"} label
    FROM sections s LEFT JOIN users u ON u.id=s.class_teacher_id WHERE s.grade_id=? ORDER BY s.name`, [st.grade_id]);
  const houses = all(`SELECT h.id, h.name, h.color, h.motto, (SELECT COUNT(*) FROM students x WHERE x.house_id=h.id AND x.status='Active') students,
      (SELECT COUNT(*) FROM students x WHERE x.house_id=h.id AND x.status='Active' AND x.grade_id=?) in_grade
    FROM houses h WHERE COALESCE(h.active,1)=1 ORDER BY h.id`, [st.grade_id]);
  const mine = get("SELECT ROUND(AVG(percent),1) p FROM report_cards WHERE student_id=?", [st.id])?.p ?? null;
  const history = all("SELECT * FROM student_section_history WHERE student_id=? ORDER BY id DESC", [st.id]);
  res.json(ok({ student: { id: st.id, grade: st.grade, grade_id: st.grade_id, section_id: st.section_id, house_id: st.house_id, roll_no: st.roll_no, percent: mine },
    sections, houses, history, label: groupLabel() }));
});
r.post("/api/students/:id(\\d+)/section", requireAuth(OFFICE), (req, res) => {
  const st = get("SELECT st.*, s.name section FROM students st JOIN sections s ON s.id=st.section_id WHERE st.id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const to = get("SELECT * FROM sections WHERE id=? AND grade_id=?", [int(b.section_id), st.grade_id]);
  if (!to) return res.status(400).json(fail("Choose a section of the student's own grade (use Promote to change grade)"));
  if (to.id === st.section_id) return res.status(400).json(fail(`Already in section ${to.name}`));
  const reason = String(b.reason || "").trim();
  if (reason.length < 5) return res.status(400).json(fail("Give a reason for the section change (5+ characters) — it is kept on the record"));
  const strength = get("SELECT COUNT(*) c FROM students WHERE section_id=? AND status='Active'", [to.id]).c;
  if (to.capacity != null && strength >= to.capacity && !b.allow_over_capacity)
    return res.status(409).json(fail(`Section ${to.name} is full (${strength}/${to.capacity}). Tick "allow over capacity" to place anyway`, 409));
  const roll = b.roll === "keep" ? st.roll_no : (get("SELECT COALESCE(MAX(roll_no),0) m FROM students WHERE section_id=?", [to.id]).m + 1);
  run("UPDATE students SET section_id=?, roll_no=? WHERE id=?", [to.id, roll, st.id]);
  run("INSERT INTO student_section_history (student_id, kind, from_id, to_id, from_label, to_label, reason, by_name) VALUES (?,?,?,?,?,?,?,?)",
    [st.id, "section", st.section_id, to.id, `Section ${st.section}`, `Section ${to.name}`, reason, req.user.name]);
  lifeEvent(st.id, "section_change", "Section changed", `Section ${st.section} → ${to.name} · roll ${roll} · ${reason}`, req.user.name);
  audit(req.user, "STUDENT_SECTION_CHANGE", "student", st.id, { from: st.section_id, to: to.id, reason });
  res.json(ok({ section: to.name, roll_no: roll }));
});
r.post("/api/students/:id(\\d+)/house", requireAuth(OFFICE), (req, res) => {
  const st = get("SELECT st.*, h.name house FROM students st LEFT JOIN houses h ON h.id=st.house_id WHERE st.id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const to = get("SELECT * FROM houses WHERE id=? AND COALESCE(active,1)=1", [int(b.house_id)]);
  if (!to) return res.status(400).json(fail(`Choose a ${groupLabel().toLowerCase()}`));
  if (to.id === st.house_id) return res.status(400).json(fail(`Already in ${to.name}`));
  const reason = String(b.reason || "").trim() || "Reassigned by office";
  run("UPDATE students SET house_id=? WHERE id=?", [to.id, st.id]);
  run("INSERT INTO student_section_history (student_id, kind, from_id, to_id, from_label, to_label, reason, by_name) VALUES (?,?,?,?,?,?,?,?)",
    [st.id, "house", st.house_id, to.id, st.house || "—", to.name, reason, req.user.name]);
  lifeEvent(st.id, "house_change", `${groupLabel()} changed`, `${st.house || "None"} → ${to.name} · ${reason}`, req.user.name);
  audit(req.user, "STUDENT_HOUSE_CHANGE", "student", st.id, { from: st.house_id, to: to.id, reason });
  res.json(ok({ house: to.name }));
});

/* ======================= STUDENT 360+ ======================= */
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
r.get("/api/students/:id(\\d+)/360plus", requireAuth(), (req, res) => {
  seedOnce();
  const st = get(`SELECT st.*, g.name grade, s.name section, h.name house, h.color house_color, gu.full_name guardian, gu.phone guardian_phone, gu.email guardian_email
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN houses h ON h.id=st.house_id LEFT JOIN guardians gu ON gu.id=st.guardian_id WHERE st.id=?`, [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const id = st.id;

  // --- timetable for the section, with teacher names ---
  const slots = all(`SELECT ts.day, ts.period, ts.start_time, ts.end_time, sub.name subject, u.name teacher
    FROM timetable_slots ts LEFT JOIN subjects sub ON sub.id=ts.subject_id LEFT JOIN users u ON u.id=ts.teacher_id
    WHERE ts.section_id=? ORDER BY ts.period`, [st.section_id]);
  const periods = [...new Set(slots.map(s => s.period))].sort((a, b) => a - b).map(p => {
    const any = slots.find(s => s.period === p);
    return { period: p, start: any?.start_time, end: any?.end_time };
  });
  const days = DAYS.filter(d => slots.some(s => s.day === d));

  // --- fees: invoices with lines (structure heads) + payments ---
  const invoices = all(`SELECT i.*, fs.name structure FROM invoices i LEFT JOIN fee_structures fs ON fs.id=i.structure_id WHERE i.student_id=? ORDER BY i.issue_date DESC, i.id DESC`, [id])
    .map(i => ({ ...i, lines: safe(() => all(`SELECT fh.name head, fsh.amount FROM fee_structure_heads fsh JOIN fee_heads fh ON fh.id=fsh.head_id WHERE fsh.structure_id=?`, [i.structure_id]), []),
      payments: all("SELECT receipt_no, amount, mode, paid_at, status, gateway_txn_id FROM payments WHERE invoice_id=? ORDER BY paid_at", [i.id]) }));
  const payments = all(`SELECT p.*, i.invoice_no, u.name collected_by_name FROM payments p LEFT JOIN invoices i ON i.id=p.invoice_id LEFT JOIN users u ON u.id=p.collected_by
    WHERE p.student_id=? ORDER BY p.paid_at DESC`, [id]);
  const fee_totals = invoices.reduce((t, i) => ({ billed: t.billed + (i.net_amount || 0), paid: t.paid + (i.paid_amount || 0), due: t.due + (i.balance || 0) }), { billed: 0, paid: 0, due: 0 });
  const overdue = invoices.filter(i => i.balance > 0 && i.due_date && i.due_date < new Date().toISOString().slice(0, 10));

  // --- report cards ---
  const report_cards = all(`SELECT rc.*, e.name exam, e.exam_date FROM report_cards rc LEFT JOIN exams e ON e.id=rc.exam_id WHERE rc.student_id=? ORDER BY e.exam_date DESC`, [id])
    .map(rc => ({ ...rc, subjects: all(`SELECT sub.name subject, m.score, m.max_score, m.grade FROM marks m JOIN subjects sub ON sub.id=m.subject_id WHERE m.exam_id=? AND m.student_id=? ORDER BY sub.id`, [rc.exam_id, id]),
      class_size: get("SELECT COUNT(*) c FROM report_cards x JOIN students y ON y.id=x.student_id WHERE x.exam_id=? AND y.section_id=?", [rc.exam_id, st.section_id]).c }));

  // --- health ---
  const canHealth = HEALTH.includes(req.user.role);
  const health = canHealth ? {
    allowed: true,
    profile: has("ox_health_profile") ? get("SELECT * FROM ox_health_profile WHERE student_id=?", [id]) : null,
    extras: safe(() => get("SELECT allergies, emergency_contact FROM student_profile_extras WHERE student_id=?", [id]), null),
    visits: has("ox_health_visits") ? all("SELECT * FROM ox_health_visits WHERE student_id=? ORDER BY visited_at DESC LIMIT 25", [id]) : [],
    blood_group: st.blood_group,
  } : { allowed: false };

  // --- wallet + canteen + store ---
  const wallet = has("wallet_accounts") ? get("SELECT * FROM wallet_accounts WHERE student_id=?", [id]) : null;
  const wallet_txns = wallet ? all("SELECT * FROM wallet_txns WHERE wallet_id=? ORDER BY txn_date DESC, id DESC LIMIT 40", [wallet.id]) : [];
  const canteen = has("ox_orders") ? all("SELECT * FROM ox_orders WHERE student_id=? ORDER BY created_at DESC LIMIT 40", [id]).map(o => ({ ...o, items: J(o.items_json, []) })) : [];
  const store = has("ox_issues") ? all("SELECT * FROM ox_issues WHERE student_id=? ORDER BY created_at DESC LIMIT 40", [id]).map(o => ({ ...o, lines: J(o.lines_json, []) })) : [];
  const addons = has("fee_addon_sales") ? safe(() => all("SELECT * FROM fee_addon_sales WHERE student_id=? ORDER BY id DESC LIMIT 20", [id]), []) : [];
  const topItems = {};
  for (const o of canteen) for (const it of o.items) { topItems[it.name] = topItems[it.name] || { name: it.name, qty: 0, amount: 0 }; topItems[it.name].qty += it.qty || 1; topItems[it.name].amount += (it.qty || 1) * (it.price || 0); }
  const spend = { canteen: canteen.reduce((t, o) => t + (o.total || 0), 0), store: store.reduce((t, o) => t + (o.total || 0), 0),
    top_items: Object.values(topItems).sort((a, b) => b.qty - a.qty).slice(0, 5) };

  // --- library, transport, hostel, activities, tuitions ---
  const library = has("ox_loans") ? all(`SELECT l.*, b.title, b.author FROM ox_loans l LEFT JOIN ox_books b ON b.id=l.book_id WHERE l.member_type='student' AND l.member_id=? ORDER BY l.issued_at DESC LIMIT 20`, [id]) : [];
  const transport = has("ox_tr_alloc") ? get(`SELECT a.*, r.name route, r.code route_code, r.bus_no, r.driver_name, r.driver_phone, r.attendant_name, r.attendant_phone,
      r.start_time, r.end_time, s.name stop, s.pickup_time, s.drop_time, s.landmark
    FROM ox_tr_alloc a LEFT JOIN ox_routes r ON r.id=a.route_id LEFT JOIN ox_stops s ON s.id=a.stop_id WHERE a.student_id=? AND a.status='active' ORDER BY a.id DESC`, [id]) : null;
  const hostel = has("ox_h_alloc") ? get(`SELECT a.*, rm.room_no, rm.floor, b.name block FROM ox_h_alloc a LEFT JOIN ox_rooms rm ON rm.id=a.room_id LEFT JOIN ox_blocks b ON b.id=rm.block_id
    WHERE a.student_id=? AND a.status='active'`, [id]) : null;
  const activities = has("eca_enrollments") ? all(`SELECT e.status, e.group_label, e.fee_amount, e.paid_amount, a.name, a.category, a.days, a.start_time, a.end_time, a.venue, a.coach
    FROM eca_enrollments e JOIN eca_activities a ON a.id=e.activity_id WHERE e.student_id=? ORDER BY e.id DESC`, [id]) : [];
  const tuitions = all("SELECT * FROM student_tuitions WHERE student_id=? ORDER BY status, id DESC", [id]);
  const placement_history = all("SELECT * FROM student_section_history WHERE student_id=? ORDER BY id DESC", [id]);

  // --- attendance: 30 days + 90-day trend by week ---
  const att = get(`SELECT COUNT(*) total, SUM(ar.status='Present') present, SUM(ar.status='Absent') absent, SUM(ar.status='Late') late
    FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE ar.student_id=? AND s.date >= date('now','-30 day')`, [id]);
  const attRate = att?.total ? r1((att.present + (att.late || 0) * 0.5) / att.total * 100) : null;

  // --- today: a day in the life ---
  const today = DAYS[(new Date().getDay() + 6) % 7] || "Monday";
  const dayName = days.includes(today) ? today : days[0];
  const day = [];
  if (transport?.pickup_time) day.push({ time: transport.pickup_time, kind: "bus", title: `Bus pickup — ${transport.stop || "stop"}`, detail: `${transport.bus_no || ""} · ${transport.driver_name || ""}` });
  for (const s of slots.filter(x => x.day === dayName)) day.push({ time: s.start_time, kind: "class", title: s.subject || "Period", detail: `Period ${s.period}${s.teacher ? " · " + s.teacher : ""}` });
  const lastMeal = canteen[0];
  if (lastMeal) day.push({ time: (lastMeal.slot || "11:00").slice(0, 5), kind: "canteen", title: "Canteen", detail: `Usually buys ${spend.top_items[0]?.name || "snacks"}` });
  for (const t of tuitions.filter(t => t.status === "Active" && (t.days || "").includes(dayName.slice(0, 3)))) day.push({ time: t.start_time, kind: "tuition", title: `${t.subject} tuition`, detail: `${t.tutor || ""} · ${t.venue || ""}` });
  for (const a of activities.filter(a => (a.days || "").includes(dayName.slice(0, 3)))) day.push({ time: a.start_time, kind: "activity", title: a.name, detail: `${a.venue || ""} · ${a.coach || ""}` });
  if (transport?.drop_time) day.push({ time: transport.drop_time, kind: "bus", title: "Bus drop", detail: transport.stop || "" });
  day.sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")));

  // --- Student Pulse + early warnings ---
  const rcSorted = [...report_cards].filter(x => x.percent != null).sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)));
  const academic = rcSorted.length ? rcSorted[rcSorted.length - 1].percent : null;
  const trend = rcSorted.length >= 2 ? r1(rcSorted[rcSorted.length - 1].percent - rcSorted[rcSorted.length - 2].percent) : null;
  const incidents = safe(() => get("SELECT COUNT(*) c FROM discipline_records WHERE student_id=? AND date >= date('now','-90 day')", [id]).c, 0);
  const points = safe(() => get("SELECT IFNULL(SUM(points),0) p FROM student_commendations WHERE student_id=?", [id]).p, 0);
  const visits30 = health.allowed ? health.visits.filter(v => (v.visited_at || "") >= new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)).length
    : (has("ox_health_visits") ? get("SELECT COUNT(*) c FROM ox_health_visits WHERE student_id=? AND visited_at >= date('now','-30 day')", [id]).c : 0);
  const comp = [
    { k: "Attendance", v: attRate, w: 30 }, { k: "Academics", v: academic, w: 30 },
    { k: "Behaviour", v: Math.max(0, Math.min(100, 85 - incidents * 15 + Math.min(15, points))), w: 20 },
    { k: "Wellbeing", v: Math.max(0, 100 - visits30 * 20), w: 10 },
    { k: "Fees", v: fee_totals.billed ? (overdue.length ? 40 : fee_totals.due > 0 ? 75 : 100) : null, w: 10 },
  ].filter(x => x.v != null);
  const tw = comp.reduce((t, x) => t + x.w, 0);
  const pulse = tw ? Math.round(comp.reduce((t, x) => t + x.v * x.w, 0) / tw) : null;
  const flags = [];
  if (attRate != null && attRate < 85) flags.push({ tone: "danger", title: `Attendance ${attRate}% in the last 30 days`, hint: "Below the 85% threshold — call the family" });
  if (trend != null && trend <= -8) flags.push({ tone: "warn", title: `Marks dropped ${Math.abs(trend)} points since the last exam`, hint: "Talk to the class teacher about a support plan" });
  if (visits30 >= 3) flags.push({ tone: "warn", title: `${visits30} infirmary visits this month`, hint: "Check with the nurse and the family" });
  if (overdue.length) flags.push({ tone: "danger", title: `${overdue.length} overdue fee invoice(s)`, hint: `₹${Math.round(overdue.reduce((t, i) => t + i.balance, 0)).toLocaleString("en-IN")} past due` });
  if (wallet && wallet.balance < (wallet.low_balance_alert || 200)) flags.push({ tone: "warn", title: `Canteen wallet low (₹${Math.round(wallet.balance)})`, hint: "Parent will get a top-up reminder" });
  const lateBooks = library.filter(l => !l.returned_at && l.due_at && l.due_at < new Date().toISOString().slice(0, 10));
  if (lateBooks.length) flags.push({ tone: "info", title: `${lateBooks.length} library book(s) overdue`, hint: lateBooks.map(b => b.title).slice(0, 2).join(", ") });
  if (incidents >= 2) flags.push({ tone: "warn", title: `${incidents} behaviour incidents in 90 days`, hint: "Pattern worth a counsellor check-in" });

  const siblings = st.guardian_phone ? all(`SELECT x.id, x.first_name||' '||COALESCE(x.last_name,'') name, g.name grade, s.name section FROM students x
    JOIN guardians gu ON gu.id=x.guardian_id JOIN grades g ON g.id=x.grade_id JOIN sections s ON s.id=x.section_id WHERE gu.phone=? AND x.id<>? AND x.status='Active'`, [st.guardian_phone, id]) : [];

  res.json(ok({
    student: { id, name: `${st.first_name} ${st.last_name || ""}`.trim(), grade: st.grade, section: st.section, house: st.house, house_color: st.house_color, guardian: st.guardian, guardian_phone: st.guardian_phone },
    timetable: { days, periods, slots, today: dayName },
    fees: { invoices, payments, totals: fee_totals, overdue: overdue.length },
    report_cards, health, wallet, wallet_txns, canteen, store, addons, spend,
    library, transport, hostel, activities, tuitions, placement_history, siblings,
    day, pulse: { score: pulse, parts: comp, trend, attendance: attRate, academic, flags },
    group_label: groupLabel(),
  }));
});

/* ---- extra tuitions ---- */
r.post("/api/students/:id(\\d+)/tuitions", requireAuth(OFFICE.concat(["Teacher", "HOD"])), (req, res) => {
  const st = get("SELECT id FROM students WHERE id=?", [req.params.id]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  if (!String(b.subject || "").trim()) return res.status(400).json(fail("Subject is required"));
  const tid = run(`INSERT INTO student_tuitions (student_id, subject, tutor, provider, mode, days, start_time, end_time, venue, fee, fee_cycle, start_date, end_date, goal, notes, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [st.id, b.subject.trim(), b.tutor || null, b.provider || "In-school", b.mode || "Offline", b.days || null, b.start_time || null, b.end_time || null,
      b.venue || null, Number(b.fee) || 0, b.fee_cycle || "Monthly", b.start_date || null, b.end_date || null, b.goal || null, b.notes || null, req.user.name]).lastInsertRowid;
  lifeEvent(st.id, "tuition", "Extra tuition added", `${b.subject} · ${b.tutor || b.provider || ""}`, req.user.name);
  audit(req.user, "TUITION_ADD", "student", st.id, { subject: b.subject });
  res.json(ok({ id: tid }));
});
r.put("/api/students/tuitions/:tid(\\d+)", requireAuth(OFFICE.concat(["Teacher", "HOD"])), (req, res) => {
  const t = get("SELECT * FROM student_tuitions WHERE id=?", [req.params.tid]);
  if (!t) return res.status(404).json(fail("Tuition not found", 404));
  const b = req.body || {};
  const keys = ["subject", "tutor", "provider", "mode", "days", "start_time", "end_time", "venue", "fee", "fee_cycle", "start_date", "end_date", "status", "goal", "notes"].filter(k => b[k] !== undefined);
  if (keys.length) run(`UPDATE student_tuitions SET ${keys.map(k => `${k}=?`).join(", ")} WHERE id=?`, [...keys.map(k => b[k]), t.id]);
  audit(req.user, "TUITION_UPDATE", "student", t.student_id, b);
  res.json(ok({}));
});

/* ======================= PARENT ACCOUNTS ======================= */
// A family = guardians sharing a phone number (one row per child in the data).
const famKey = "COALESCE(NULLIF(g.phone,''), 'id:'||g.id)";
function familyRows(gid) {
  const g = get("SELECT * FROM guardians WHERE id=?", [gid]);
  if (!g) return null;
  const rows = g.phone ? all("SELECT * FROM guardians WHERE phone=?", [g.phone]) : [g];
  return { primary: g, rows, ids: rows.map(x => x.id) };
}
function portalFor(g) {
  if (!g.email && !g.phone) return null;
  return get("SELECT id, name, email, phone, status, created_at FROM users WHERE role='Parent' AND (lower(email)=lower(?) OR (phone IS NOT NULL AND phone=?)) ORDER BY id LIMIT 1", [g.email || "", g.phone || ""]) || null;
}
r.get("/api/parents", requireAuth(OFFICE.concat(["Teacher", "HOD"])), (req, res) => {
  const page = Math.max(1, int(req.query.page, 1)), limit = Math.min(50, Math.max(5, int(req.query.limit, 15)));
  const q = String(req.query.search || "").trim();
  const params = [];
  let where = "st.status='Active'";
  if (q) { where += " AND (g.full_name LIKE ? OR g.phone LIKE ? OR g.email LIKE ? OR st.first_name LIKE ? OR st.admission_no LIKE ?)"; const l = `%${q}%`; params.push(l, l, l, l, l); }
  if (req.query.grade_id) { where += " AND st.grade_id=?"; params.push(int(req.query.grade_id)); }
  const base = `FROM guardians g JOIN students st ON st.guardian_id=g.id
    LEFT JOIN (SELECT student_id, SUM(balance) bal FROM invoices GROUP BY student_id) ib ON ib.student_id=st.id WHERE ${where}`;
  let having = "";
  if (req.query.filter === "dues") having = " HAVING due > 0";
  if (req.query.filter === "multi") having = " HAVING children > 1";
  const grouped = `SELECT MIN(g.id) id, MAX(g.full_name) full_name, MAX(g.relation) relation, MAX(g.phone) phone, MAX(g.email) email, MAX(g.occupation) occupation,
      COUNT(DISTINCT st.id) children, GROUP_CONCAT(st.first_name, ', ') child_names, IFNULL(SUM(ib.bal),0) due
    ${base} GROUP BY ${famKey}${having}`;
  const total = get(`SELECT COUNT(*) c FROM (${grouped})`, params).c;
  const rows = all(`${grouped} ORDER BY full_name LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]).map(p => ({ ...p, portal: portalFor(p) }));
  const kpis = {
    families: get(`SELECT COUNT(*) c FROM (SELECT 1 FROM guardians g JOIN students st ON st.guardian_id=g.id WHERE st.status='Active' GROUP BY ${famKey})`).c,
    portal_active: get("SELECT COUNT(*) c FROM users WHERE role='Parent' AND status='Active'").c,
    multi_child: get(`SELECT COUNT(*) c FROM (SELECT COUNT(DISTINCT st.id) n FROM guardians g JOIN students st ON st.guardian_id=g.id WHERE st.status='Active' GROUP BY ${famKey} HAVING n > 1)`).c,
    with_dues: get("SELECT COUNT(DISTINCT st.guardian_id) c FROM invoices i JOIN students st ON st.id=i.student_id WHERE i.balance > 0").c,
  };
  res.json(ok({ parents: rows, total, page, limit, kpis }));
});
r.get("/api/parents/:id(\\d+)", requireAuth(OFFICE.concat(["Teacher", "HOD"])), (req, res) => {
  const fam = familyRows(req.params.id);
  if (!fam) return res.status(404).json(fail("Parent not found", 404));
  const g = fam.primary, ids = fam.ids, ph = ids.map(() => "?").join(",");
  const extras = get(`SELECT * FROM guardian_extras WHERE guardian_id IN (${ph}) ORDER BY updated_at DESC`, ids) || null;
  const children = all(`SELECT st.id, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') name, st.gender, st.dob, st.status, st.roll_no,
      g.name grade, s.name section, h.name house, h.color house_color, u.name class_teacher,
      (SELECT IFNULL(SUM(balance),0) FROM invoices i WHERE i.student_id=st.id) due,
      (SELECT IFNULL(SUM(paid_amount),0) FROM invoices i WHERE i.student_id=st.id) paid,
      (SELECT percent FROM report_cards rc WHERE rc.student_id=st.id ORDER BY rc.id DESC LIMIT 1) last_percent,
      ${has("wallet_accounts") ? "(SELECT balance FROM wallet_accounts w WHERE w.student_id=st.id)" : "NULL"} wallet,
      (SELECT ROUND(100.0*SUM(ar.status IN ('Present','Late'))/COUNT(*),1) FROM attendance_records ar JOIN attendance_sessions se ON se.id=ar.session_id WHERE ar.student_id=st.id AND se.date >= date('now','-30 day')) attendance
    FROM students st JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id LEFT JOIN houses h ON h.id=st.house_id LEFT JOIN users u ON u.id=s.class_teacher_id
    WHERE st.guardian_id IN (${ph}) ORDER BY g.order_no DESC`, ids);
  const sids = children.map(c => c.id);
  const sph = sids.map(() => "?").join(",") || "NULL";
  const invoices = sids.length ? all(`SELECT i.*, st.first_name child FROM invoices i JOIN students st ON st.id=i.student_id WHERE i.student_id IN (${sph}) ORDER BY i.issue_date DESC`, sids) : [];
  const payments = sids.length ? all(`SELECT p.*, st.first_name child, i.invoice_no FROM payments p JOIN students st ON st.id=p.student_id LEFT JOIN invoices i ON i.id=p.invoice_id WHERE p.student_id IN (${sph}) ORDER BY p.paid_at DESC LIMIT 30`, sids) : [];
  const recips = [g.phone, g.email, extras?.second_phone, extras?.second_email].filter(Boolean);
  const comms = recips.length ? all(`SELECT * FROM comm_delivery_logs WHERE recipient IN (${recips.map(() => "?").join(",")}) ORDER BY id DESC LIMIT 30`, recips) : [];
  const ptm = sids.length ? safe(() => all(`SELECT b.mode, b.meeting_status, e.event_date, e.start_time, st.first_name child FROM ptm_bookings b
    JOIN ptm_slots sl ON sl.id=b.slot_id JOIN ptm_events e ON e.id=sl.event_id JOIN students st ON st.id=b.student_id WHERE b.student_id IN (${sph}) ORDER BY e.event_date DESC LIMIT 10`, sids), []) : [];
  const consent = safe(() => all(`SELECT channel, consented, dnd, updated_at FROM comm_consent WHERE guardian_id IN (${ph}) OR student_id IN (${sph})`, [...ids, ...sids]), []);
  const portal = portalFor(g);
  const logins = portal ? all("SELECT created_at, last_used_at FROM auth_tokens WHERE user_id=? ORDER BY created_at DESC LIMIT 8", [portal.id]) : [];
  const auditRows = all(`SELECT actor_name, action, detail, created_at FROM audit_log WHERE entity='guardian' AND entity_id IN (${ph}) ORDER BY id DESC LIMIT 20`, ids.map(String));
  const totals = { due: children.reduce((t, c) => t + (c.due || 0), 0), paid: children.reduce((t, c) => t + (c.paid || 0), 0), wallet: children.reduce((t, c) => t + (c.wallet || 0), 0) };
  res.json(ok({ parent: g, guardian_ids: ids, extras, children, invoices, payments, comms, ptm, consent, portal, logins, audit: auditRows, totals }));
});
r.patch("/api/parents/:id(\\d+)", requireAuth(OFFICE), (req, res) => {
  const fam = familyRows(req.params.id);
  if (!fam) return res.status(404).json(fail("Parent not found", 404));
  const b = req.body || {}, g = fam.primary;
  if (b.full_name !== undefined && !String(b.full_name).trim()) return res.status(400).json(fail("Name cannot be empty"));
  if (b.phone !== undefined && !/^[+]?[0-9][0-9\s-]{8,14}$/.test(String(b.phone).trim())) return res.status(400).json(fail("Enter a valid phone number"));
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.email).trim())) return res.status(400).json(fail("Enter a valid email address"));
  const sets = [], vals = [];
  for (const k of ["full_name", "relation", "phone", "email", "occupation"]) if (b[k] !== undefined) { sets.push(`${k}=?`); vals.push(String(b[k]).trim() || null); }
  if (sets.length) run(`UPDATE guardians SET ${sets.join(", ")} WHERE id IN (${fam.ids.map(() => "?").join(",")})`, [...vals, ...fam.ids]);
  const ex = b.extras || {};
  const exKeys = ["address", "alt_phone", "whatsapp", "second_name", "second_relation", "second_phone", "second_email", "second_occupation", "preferred_channel", "language", "annual_income", "notes"].filter(k => ex[k] !== undefined);
  if (exKeys.length) {
    run(`INSERT INTO guardian_extras (guardian_id, ${exKeys.join(", ")}, updated_at) VALUES (?, ${exKeys.map(() => "?").join(", ")}, datetime('now'))
      ON CONFLICT(guardian_id) DO UPDATE SET ${exKeys.map(k => `${k}=excluded.${k}`).join(", ")}, updated_at=datetime('now')`, [g.id, ...exKeys.map(k => ex[k] || null)]);
  }
  // keep a linked portal login in step with a changed email/phone
  const portal = portalFor(g);
  if (portal && (b.email || b.phone)) {
    if (b.email && b.email !== portal.email && get("SELECT 1 FROM users WHERE lower(email)=lower(?) AND id<>?", [b.email, portal.id]))
      return res.status(409).json(fail("Another login already uses that email", 409));
    run("UPDATE users SET email=COALESCE(?, email), phone=COALESCE(?, phone), name=COALESCE(?, name) WHERE id=?", [b.email || null, b.phone || null, b.full_name || null, portal.id]);
  }
  audit(req.user, "PARENT_UPDATE", "guardian", g.id, { fields: [...sets.map(s => s.split("=")[0]), ...exKeys] });
  res.json(ok({ saved: true }));
});
r.post("/api/parents/:id(\\d+)/portal", requireAuth(OFFICE), (req, res) => {
  const fam = familyRows(req.params.id);
  if (!fam) return res.status(404).json(fail("Parent not found", 404));
  const g = fam.primary, b = req.body || {};
  let portal = portalFor(g);
  const mode = b.mode;
  if (mode === "create") {
    if (portal) return res.status(409).json(fail("This parent already has a portal login", 409));
    const email = String(b.email || g.email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json(fail("Add a valid email for the parent first — it is their login"));
    if (get("SELECT 1 FROM users WHERE lower(email)=lower(?)", [email])) return res.status(409).json(fail("That email is already used by another login", 409));
    const pw = String(b.password || "") || tempPassword();
    if (pw.length < 8) return res.status(400).json(fail("Password must be at least 8 characters"));
    const n = (get("SELECT COUNT(*) c FROM users WHERE employee_id LIKE 'PAR-%'").c || 0) + 1;
    const uid = run("INSERT INTO users (name, email, password_hash, role, phone, status, employee_id) VALUES (?,?,?,'Parent',?,'Active',?)",
      [g.full_name || "Parent", email, scryptHash(pw), g.phone, `PAR-${String(n).padStart(4, "0")}`]).lastInsertRowid;
    if (!g.email) run(`UPDATE guardians SET email=? WHERE id IN (${fam.ids.map(() => "?").join(",")})`, [email, ...fam.ids]);
    audit(req.user, "PARENT_PORTAL_CREATE", "guardian", g.id, { user_id: uid, email });
    return res.json(ok({ created: true, email, temp_password: b.password ? null : pw }));
  }
  if (!portal) return res.status(404).json(fail("No portal login yet — create one first", 404));
  if (mode === "reset") {
    const pw = String(b.password || "") || tempPassword();
    if (pw.length < 8) return res.status(400).json(fail("Password must be at least 8 characters"));
    run("UPDATE users SET password_hash=? WHERE id=?", [scryptHash(pw), portal.id]);
    run("DELETE FROM auth_tokens WHERE user_id=?", [portal.id]);
    if (b.notify !== false && (g.phone || g.email))
      run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (NULL,?,?, 'Delivered', datetime('now'), ?)",
        [g.phone || g.email, g.phone ? "SMS" : "Email", "Your LearnX parent-portal password was reset by the school office. Sign in and change it."]);
    audit(req.user, "PARENT_PORTAL_RESET", "guardian", g.id, { user_id: portal.id });
    return res.json(ok({ reset: true, temp_password: b.password ? null : pw, signed_out: true }));
  }
  if (mode === "email") {
    const email = String(b.email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json(fail("Enter a valid email address"));
    if (get("SELECT 1 FROM users WHERE lower(email)=lower(?) AND id<>?", [email, portal.id])) return res.status(409).json(fail("Another login already uses that email", 409));
    run("UPDATE users SET email=? WHERE id=?", [email, portal.id]);
    run(`UPDATE guardians SET email=? WHERE id IN (${fam.ids.map(() => "?").join(",")})`, [email, ...fam.ids]);
    audit(req.user, "PARENT_LOGIN_EMAIL", "guardian", g.id, { email });
    return res.json(ok({ email }));
  }
  if (mode === "suspend" || mode === "activate") {
    run("UPDATE users SET status=? WHERE id=?", [mode === "suspend" ? "Suspended" : "Active", portal.id]);
    if (mode === "suspend") run("DELETE FROM auth_tokens WHERE user_id=?", [portal.id]);
    audit(req.user, mode === "suspend" ? "PARENT_PORTAL_SUSPEND" : "PARENT_PORTAL_ACTIVATE", "guardian", g.id, {});
    return res.json(ok({ status: mode === "suspend" ? "Suspended" : "Active" }));
  }
  res.status(400).json(fail("mode must be create, reset, email, suspend or activate"));
});
r.post("/api/parents/:id(\\d+)/message", requireAuth(OFFICE.concat(["Teacher", "HOD"])), (req, res) => {
  const fam = familyRows(req.params.id);
  if (!fam) return res.status(404).json(fail("Parent not found", 404));
  const g = fam.primary, b = req.body || {};
  const body = String(b.body || "").trim();
  if (body.length < 3) return res.status(400).json(fail("Write a message"));
  const channel = ["SMS", "Email", "WhatsApp"].includes(b.channel) ? b.channel : "WhatsApp";
  const to = channel === "Email" ? g.email : g.phone;
  if (!to) return res.status(400).json(fail(`No ${channel === "Email" ? "email" : "phone"} on file`));
  run("INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at, detail) VALUES (NULL,?,?, 'Delivered', datetime('now'), ?)", [to, channel === "WhatsApp" ? "SMS" : channel, body.slice(0, 500)]);
  audit(req.user, "PARENT_MESSAGE", "guardian", g.id, { channel });
  res.json(ok({ sent: true, to, channel }));
});

/* ======================= STAFF 360 ======================= */
r.get("/api/staff/:id(\\d+)/profile360", requireAuth(), (req, res) => {
  seedOnce();
  const u = get(`SELECT u.id, u.name, u.email, u.role, u.branch, u.employee_id, u.phone, u.status, u.created_at,
      p.employee_code, p.joined_at, p.employment_type, p.qualification, p.experience_years, p.address p_address, p.emergency_contact,
      p.onboarding_stage, p.status hr_status, d.name department, des.name designation
    FROM users u LEFT JOIN employee_profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN designations des ON des.id=p.designation_id WHERE u.id=?`, [req.params.id]);
  if (!u) return res.status(404).json(fail("Staff member not found", 404));
  const priv = HR.includes(req.user.role) || req.user.id === u.id;
  const extras = get("SELECT * FROM staff_extras WHERE user_id=?", [u.id]) || {};
  const docs = all("SELECT * FROM staff_documents WHERE user_id=? ORDER BY id", [u.id]);
  const checklist = DOC_CHECKLIST.map(d => { const x = docs.find(y => y.doc_type === d); return { doc_type: d, on_file: !!x, verified: !!x?.verified, expiry: x?.expiry || null, id: x?.id || null }; });
  const month = new Date().toISOString().slice(0, 7);
  const att = get(`SELECT COUNT(*) total, SUM(status='Present') present, SUM(status='Absent') absent, SUM(status='Leave') leave, SUM(status='Late') late
    FROM staff_attendance WHERE employee_id=? AND date LIKE ?`, [u.id, `${month}%`]);
  const classTeacherOf = all("SELECT s.id, g.name grade, s.name section, (SELECT COUNT(*) FROM students x WHERE x.section_id=s.id AND x.status='Active') students FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.class_teacher_id=?", [u.id]);
  const periods = get("SELECT COUNT(*) c FROM timetable_slots WHERE teacher_id=?", [u.id]).c;
  const subjects = all("SELECT DISTINCT sub.name FROM timetable_slots ts JOIN subjects sub ON sub.id=ts.subject_id WHERE ts.teacher_id=?", [u.id]).map(x => x.name);
  const leaveBal = safe(() => all("SELECT lt.code, lt.name, lb.entitled, lb.used FROM leave_balances lb JOIN leave_types lt ON lt.id=lb.leave_type_id WHERE lb.employee_id=? AND lb.year=2026", [u.id]), []);
  const lastPay = priv ? safe(() => get("SELECT pr.period, ps.net, ps.gross FROM payslips ps JOIN payroll_runs pr ON pr.id=ps.run_id WHERE ps.employee_id=? ORDER BY pr.period DESC", [u.id]), null) : null;
  const logins = priv ? all("SELECT created_at, last_used_at FROM auth_tokens WHERE user_id=? ORDER BY created_at DESC LIMIT 8", [u.id]) : [];
  const activity = all("SELECT action, entity, created_at FROM audit_log WHERE actor_id=? ORDER BY id DESC LIMIT 12", [u.id]);
  const today = DAYS[(new Date().getDay() + 6) % 7] || "Monday";
  const todayClasses = all(`SELECT ts.period, ts.start_time, ts.end_time, sub.name subject, g.name grade, s.name section FROM timetable_slots ts
    JOIN subjects sub ON sub.id=ts.subject_id JOIN sections s ON s.id=ts.section_id JOIN grades g ON g.id=s.grade_id WHERE ts.teacher_id=? AND ts.day=? ORDER BY ts.period`, [u.id, today]);
  const years = u.joined_at ? r1((Date.now() - new Date(u.joined_at).getTime()) / (365.25 * 864e5)) : null;
  res.json(ok({
    user: u, extras: priv ? extras : { gender: extras.gender, languages: extras.languages, skills: extras.skills, photo: extras.photo }, private_visible: priv,
    documents: checklist, extra_documents: docs.filter(d => !DOC_CHECKLIST.includes(d.doc_type)),
    attendance: att?.total ? { ...att, rate: r1(((att.present || 0) + (att.late || 0) * 0.5) / att.total * 100), month } : { month, total: 0 },
    class_teacher_of: classTeacherOf, periods_per_week: periods, subjects, leave_balances: leaveBal, last_pay: lastPay,
    logins, activity, today: { day: today, classes: todayClasses }, service_years: years,
  }));
});
r.patch("/api/staff/:id(\\d+)/profile360", requireAuth(HR), (req, res) => {
  const u = get("SELECT * FROM users WHERE id=?", [req.params.id]);
  if (!u) return res.status(404).json(fail("Staff member not found", 404));
  const b = req.body || {};
  if (b.name !== undefined && !String(b.name).trim()) return res.status(400).json(fail("Name cannot be empty"));
  const us = ["name", "phone", "branch"].filter(k => b[k] !== undefined);
  if (us.length) run(`UPDATE users SET ${us.map(k => `${k}=?`).join(", ")} WHERE id=?`, [...us.map(k => String(b[k]).trim() || null), u.id]);
  const pk = ["qualification", "experience_years", "employment_type", "joined_at", "emergency_contact", "address"].filter(k => b.profile?.[k] !== undefined);
  if (pk.length) {
    if (!get("SELECT 1 FROM employee_profiles WHERE user_id=?", [u.id])) run("INSERT INTO employee_profiles (user_id, employee_code, status) VALUES (?,?, 'Active')", [u.id, u.employee_id || `EMP-${u.id}`]);
    run(`UPDATE employee_profiles SET ${pk.map(k => `${k}=?`).join(", ")} WHERE user_id=?`, [...pk.map(k => b.profile[k] === "" ? null : b.profile[k]), u.id]);
  }
  const ek = ["dob", "gender", "blood_group", "marital_status", "personal_email", "address", "city", "emergency_name", "emergency_relation", "emergency_phone", "aadhaar", "languages", "skills", "photo"].filter(k => b.extras?.[k] !== undefined);
  if (ek.length) run(`INSERT INTO staff_extras (user_id, ${ek.join(", ")}, updated_at) VALUES (?, ${ek.map(() => "?").join(", ")}, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET ${ek.map(k => `${k}=excluded.${k}`).join(", ")}, updated_at=datetime('now')`, [u.id, ...ek.map(k => b.extras[k] === "" ? null : b.extras[k])]);
  audit(req.user, "STAFF_PROFILE_UPDATE", "user", u.id, { fields: [...us, ...pk, ...ek] });
  res.json(ok({ saved: true }));
});
r.post("/api/staff/:id(\\d+)/login", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const u = get("SELECT * FROM users WHERE id=?", [req.params.id]);
  if (!u) return res.status(404).json(fail("Staff member not found", 404));
  const b = req.body || {};
  if (b.mode === "reset") {
    const pw = String(b.password || "") || tempPassword();
    if (pw.length < 8) return res.status(400).json(fail("Password must be at least 8 characters"));
    run("UPDATE users SET password_hash=? WHERE id=?", [scryptHash(pw), u.id]);
    run("DELETE FROM auth_tokens WHERE user_id=?", [u.id]);
    audit(req.user, "STAFF_PASSWORD_RESET", "user", u.id, {});
    return res.json(ok({ reset: true, temp_password: b.password ? null : pw }));
  }
  if (b.mode === "email") {
    const email = String(b.email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json(fail("Enter a valid email address"));
    if (get("SELECT 1 FROM users WHERE lower(email)=lower(?) AND id<>?", [email, u.id])) return res.status(409).json(fail("Another login already uses that email", 409));
    run("UPDATE users SET email=? WHERE id=?", [email, u.id]);
    audit(req.user, "STAFF_LOGIN_EMAIL", "user", u.id, { email });
    return res.json(ok({ email }));
  }
  if (b.mode === "role") {
    const role = String(b.role || "").trim();
    const allowed = ["Teacher", "HOD", "School Admin", "Principal", "Registrar", "Accounts", "HR Manager", "Transport Manager", "Auditor", "Co-ordinator", "Nurse", "Librarian"];
    if (!allowed.includes(role)) return res.status(400).json(fail("Pick a valid role"));
    if (u.id === req.user.id) return res.status(400).json(fail("You cannot change your own role"));
    run("UPDATE users SET role=? WHERE id=?", [role, u.id]);
    run("DELETE FROM auth_tokens WHERE user_id=?", [u.id]);
    audit(req.user, "STAFF_ROLE_CHANGE", "user", u.id, { from: u.role, to: role });
    return res.json(ok({ role }));
  }
  if (b.mode === "signout") {
    run("DELETE FROM auth_tokens WHERE user_id=?", [u.id]);
    audit(req.user, "STAFF_SIGNOUT_ALL", "user", u.id, {});
    return res.json(ok({ signed_out: true }));
  }
  res.status(400).json(fail("mode must be reset, email, role or signout"));
});
r.post("/api/staff/:id(\\d+)/documents", requireAuth(HR), (req, res) => {
  const u = get("SELECT id FROM users WHERE id=?", [req.params.id]);
  if (!u) return res.status(404).json(fail("Staff member not found", 404));
  const b = req.body || {};
  if (!String(b.doc_type || "").trim()) return res.status(400).json(fail("Document type is required"));
  const ex = get("SELECT id FROM staff_documents WHERE user_id=? AND doc_type=?", [u.id, b.doc_type]);
  if (ex) run("UPDATE staff_documents SET number=?, expiry=?, verified=?, note=?, uploaded_by=? WHERE id=?", [b.number || null, b.expiry || null, b.verified ? 1 : 0, b.note || null, req.user.name, ex.id]);
  else run("INSERT INTO staff_documents (user_id, doc_type, number, expiry, verified, note, uploaded_by) VALUES (?,?,?,?,?,?,?)", [u.id, b.doc_type, b.number || null, b.expiry || null, b.verified ? 1 : 0, b.note || null, req.user.name]);
  audit(req.user, "STAFF_DOCUMENT", "user", u.id, { doc_type: b.doc_type });
  res.json(ok({}));
});

/* ---- transport staff (drivers & attendants) ---- */
r.get("/api/staff/drivers", requireAuth(), (req, res) => {
  seedOnce();
  if (!has("transport_drivers")) return res.json(ok({ drivers: [], attendants: [] }));
  const routeCols = has("ox_routes") ? `(SELECT r.code||' · '||r.name FROM ox_routes r WHERE r.driver_name=d.name LIMIT 1) route,
      (SELECT r.bus_no FROM ox_routes r WHERE r.driver_name=d.name LIMIT 1) bus_no` : "NULL route, NULL bus_no";
  const drivers = all(`SELECT d.*, x.licence_no, x.licence_expiry, x.medical_fit_until, x.police_verified_on,
      ${routeCols}
    FROM transport_drivers d LEFT JOIN driver_extras x ON x.driver_id=d.id ORDER BY d.id`);
  const soon = new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10);
  for (const d of drivers) d.alerts = [["Licence", d.licence_expiry], ["Medical fitness", d.medical_fit_until]].filter(([, v]) => v && v <= soon).map(([k, v]) => `${k} ${v < new Date().toISOString().slice(0, 10) ? "expired" : "expires"} ${v}`);
  const attendants = has("ox_routes") ? all("SELECT code, name route, bus_no, attendant_name name, attendant_phone phone FROM ox_routes WHERE attendant_name IS NOT NULL ORDER BY id") : [];
  res.json(ok({ drivers, attendants }));
});
r.get("/api/staff/drivers/:id(\\d+)", requireAuth(), (req, res) => {
  seedOnce();
  const d = has("transport_drivers") ? get("SELECT * FROM transport_drivers WHERE id=?", [req.params.id]) : null;
  if (!d) return res.status(404).json(fail("Driver not found", 404));
  const x = get("SELECT * FROM driver_extras WHERE driver_id=?", [d.id]) || {};
  const route = has("ox_routes") ? get("SELECT * FROM ox_routes WHERE driver_name=? ORDER BY id LIMIT 1", [d.name]) : null;
  const vehicle = has("ox_vehicles") ? (get("SELECT * FROM ox_vehicles WHERE reg=? OR driver_name=? ORDER BY id LIMIT 1", [d.vehicle_reg || "", d.name]) || null) : null;
  const stops = route ? all("SELECT * FROM ox_stops WHERE route_id=? ORDER BY seq", [route.id]) : [];
  const riders = route ? all(`SELECT a.student_id id, st.first_name||' '||COALESCE(st.last_name,'') name, g.name grade, s.name section, sp.name stop, a.direction
    FROM ox_tr_alloc a JOIN students st ON st.id=a.student_id JOIN grades g ON g.id=st.grade_id JOIN sections s ON s.id=st.section_id
    LEFT JOIN ox_stops sp ON sp.id=a.stop_id WHERE a.route_id=? AND a.status='active' ORDER BY sp.seq, st.first_name LIMIT 300`, [route.id]) : [];
  const trips = route && has("ox_trips") ? all("SELECT * FROM ox_trips WHERE route_id=? ORDER BY id DESC LIMIT 15", [route.id]) : [];
  const incidents = has("ox_incidents") ? all("SELECT * FROM ox_incidents WHERE module IN ('transport','Transport') AND (description LIKE ? OR reporter LIKE ? OR ref LIKE ?) ORDER BY id DESC LIMIT 10",
    [`%${d.name}%`, `%${d.name}%`, `%${route?.code || "#none#"}%`]) : [];
  const today = new Date().toISOString().slice(0, 10), soon = new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10);
  const compliance = [["Driving licence", x.licence_expiry], ["Medical fitness", x.medical_fit_until], ["Vehicle fitness", vehicle?.fitness_exp],
    ["Insurance", vehicle?.insurance_exp], ["Permit", vehicle?.permit_exp], ["PUC", vehicle?.puc_exp]]
    .map(([k, v]) => ({ item: k, date: v || null, state: !v ? "missing" : v < today ? "expired" : v <= soon ? "due" : "ok" }));
  res.json(ok({ driver: d, extras: x, route, vehicle, stops, riders, trips, incidents, compliance }));
});
r.patch("/api/staff/drivers/:id(\\d+)", requireAuth(HR.concat(["Transport Manager"])), (req, res) => {
  const d = has("transport_drivers") ? get("SELECT * FROM transport_drivers WHERE id=?", [req.params.id]) : null;
  if (!d) return res.status(404).json(fail("Driver not found", 404));
  const b = req.body || {};
  const dk = ["name", "mobile", "vehicle_reg", "vehicle_type", "status"].filter(k => b[k] !== undefined);
  if (dk.length) run(`UPDATE transport_drivers SET ${dk.map(k => `${k}=?`).join(", ")} WHERE id=?`, [...dk.map(k => b[k]), d.id]);
  const ek = ["licence_no", "licence_class", "licence_expiry", "badge_no", "police_verified_on", "medical_fit_until", "dob", "address", "emergency_phone", "joined_at", "experience_years", "training", "notes"].filter(k => b.extras?.[k] !== undefined);
  if (ek.length) run(`INSERT INTO driver_extras (driver_id, ${ek.join(", ")}, updated_at) VALUES (?, ${ek.map(() => "?").join(", ")}, datetime('now'))
    ON CONFLICT(driver_id) DO UPDATE SET ${ek.map(k => `${k}=excluded.${k}`).join(", ")}, updated_at=datetime('now')`, [d.id, ...ek.map(k => b.extras[k] === "" ? null : b.extras[k])]);
  audit(req.user, "DRIVER_UPDATE", "transport_driver", d.id, { fields: [...dk, ...ek] });
  res.json(ok({ saved: true }));
});

export default r;
