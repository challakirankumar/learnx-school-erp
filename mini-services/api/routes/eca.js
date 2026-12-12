// Extracurricular Activities (ECA) — user request (Task 65).
// Six main categories (Athletics & Sports, Arts & Performance, STEM & Academic
// Clubs, Leadership & Student Government, Volunteering & Community Service,
// Work & Independent Projects) with a priced activity catalogue, per-student
// enrolment ("Applied" → parent pays → "Allotted" to the activity and its
// group), a separate ECA timetable, and the income side: every ECA fee taken
// at the collection desk or the Payout Desk lands in the SAME Other Activities
// Income register (activity_income_entries) — so it appears in Report Centre →
// Other Activities Income and, by design, NEVER in the regular reports
// submitted to the government (Task 64 register; no ledger/voucher posting).
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts"];
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const clean = (v) => String(v ?? "").trim();
const today = () => new Date().toISOString().slice(0, 10);

/* ---------- six main categories (exactly as specified by the user) ---------- */
const CATEGORIES = [
  { key: "athletics_sports", label: "Athletics & Sports", description: "Team sports (like football or basketball) and individual sports (like swimming, tennis, or martial arts) build teamwork, health, and discipline." },
  { key: "arts_performance", label: "Arts & Performance", description: "Music, theater, dance, choir, drawing, photography, and creative writing foster self-expression and creativity." },
  { key: "stem_academic", label: "STEM & Academic Clubs", description: "Robotics teams, math leagues, coding clubs, chess clubs, and debate teams sharpen problem-solving and critical thinking." },
  { key: "leadership_government", label: "Leadership & Student Government", description: "Student council, school newspaper/media, or peer mentoring build communication and civic responsibility." },
  { key: "volunteering_service", label: "Volunteering & Community Service", description: "Helping at animal shelters, local food banks, or environmental cleanups teaches empathy and social impact." },
  { key: "work_projects", label: "Work & Independent Projects", description: "Part-time jobs, internships, coding a website, or starting a small community initiative show real-world maturity and initiative." },
];
const CATEGORY_LABELS = CATEGORIES.map(c => c.label);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MODES = ["Cash", "UPI", "Bank Transfer", "Cheque", "Card", "Online"];

/* ---------- tables (idempotent) ---------- */
try {
  run(`CREATE TABLE IF NOT EXISTS eca_activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, category TEXT NOT NULL, group_label TEXT,
    fee REAL NOT NULL DEFAULT 0, days TEXT, start_time TEXT, end_time TEXT,
    venue TEXT, coach TEXT, capacity INTEGER, description TEXT,
    status TEXT DEFAULT 'Active', created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS eca_enrollments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL, activity_id INTEGER NOT NULL,
    status TEXT DEFAULT 'Applied', group_label TEXT, fee_amount REAL,
    paid_amount REAL DEFAULT 0, paid_at TEXT, mode TEXT, entry_no TEXT,
    requested_at TEXT DEFAULT (datetime('now')), allotted_at TEXT)`);
  try { run("CREATE UNIQUE INDEX IF NOT EXISTS ux_eca_enr ON eca_enrollments(student_id, activity_id)"); } catch { }
} catch (e) { console.warn("[eca] boot:", e.message); }

/* activity_income_entries gains the per-student link (idempotent migration —
   the register already exists from Task 64 with its 18 seeded entries). */
for (const col of ["student_id INTEGER", "enrollment_id INTEGER"]) {
  try { run(`ALTER TABLE activity_income_entries ADD COLUMN ${col}`); } catch { }
}

/* ---------- seed: the priced activity catalogue, once ---------- */
if (!get("SELECT COUNT(*) c FROM eca_activities").c) {
  // [name, category, group, fee, days, start, end, venue, coach, capacity]
  const SEED = [
    ["Football", "Athletics & Sports", "Under 14", 800, "Tuesday, Thursday", "16:00", "17:30", "Main Ground", "Ritesh Kapoor", 30],
    ["Football", "Athletics & Sports", "Under 19", 900, "Wednesday, Friday", "16:00", "17:30", "Main Ground", "Ritesh Kapoor", 30],
    ["Basketball", "Athletics & Sports", "Junior", 800, "Monday, Thursday", "15:30", "17:00", "Indoor Court", "Ritesh Kapoor", 24],
    ["Cricket", "Athletics & Sports", "Under 14", 1000, "Saturday", "09:00", "12:00", "Cricket Ground", "Sunil Yadav", 26],
    ["Karate", "Athletics & Sports", "Beginners", 500, "Monday, Wednesday", "15:30", "16:30", "Activity Hall 1", "Sanjay Menon", 24],
    ["Karate", "Athletics & Sports", "Advanced", 700, "Tuesday, Friday", "15:30", "16:45", "Activity Hall 1", "Sanjay Menon", 20],
    ["Swimming", "Athletics & Sports", "Junior Squad", 1200, "Saturday", "07:00", "09:00", "Aqua Centre", "Priya Nair", 20],
    ["Tennis", "Athletics & Sports", "Senior Squad", 1500, "Saturday", "08:00", "10:00", "Tennis Courts", "Priya Nair", 16],
    ["Classical Dance", "Arts & Performance", "Junior", 800, "Monday, Wednesday", "15:30", "17:00", "Dance Studio", "Pihu Gupta", 21],
    ["Folk Dance Troupe", "Arts & Performance", "Open", 700, "Thursday", "15:30", "17:00", "Dance Studio", "Pihu Gupta", 18],
    ["Carnatic Music", "Arts & Performance", "Vocal", 900, "Tuesday, Friday", "15:30", "16:30", "Music Room 1", "Sunita Rao", 15],
    ["Keyboard", "Arts & Performance", "Music", 900, "Wednesday", "15:30", "16:30", "Music Room 2", "Sunita Rao", 12],
    ["Theatre & Drama Club", "Arts & Performance", "Open", 600, "Saturday", "10:00", "12:00", "Auditorium", "Arjun Desai", 20],
    ["Drawing & Fine Arts", "Arts & Performance", "Open", 600, "Saturday", "10:00", "12:00", "Art Studio", "Meera Krishnan", 25],
    ["Photography Club", "Arts & Performance", "Open", 750, "Saturday", "13:00", "15:00", "AV Room", "Meera Krishnan", 15],
    ["Robotics Club", "STEM & Academic Clubs", "League", 1500, "Saturday", "09:30", "12:00", "Robotics Lab", "Sai Bose", 26],
    ["Coding Club", "STEM & Academic Clubs", "Open", 1000, "Friday", "15:30", "17:00", "Computer Lab 2", "Sai Bose", 24],
    ["Chess Club", "STEM & Academic Clubs", "Open", 400, "Thursday", "15:30", "16:30", "Library Annex", "Devika Pillai", 20],
    ["Math League", "STEM & Academic Clubs", "Open", 500, "Wednesday", "15:30", "16:30", "Room 204", "Devika Pillai", 20],
    ["Debate Team", "STEM & Academic Clubs", "Open", 500, "Tuesday", "15:30", "17:00", "Room 108", "Nayana Sharma", 18],
    ["Student Council", "Leadership & Student Government", "Office Bearers", 300, "Monday", "15:30", "16:30", "Conference Room", "Anjali Menon", 12],
    ["School Newspaper & Media", "Leadership & Student Government", "Editorial", 500, "Wednesday", "15:45", "17:00", "Media Room", "Nayana Sharma", 15],
    ["Peer Mentoring", "Leadership & Student Government", "Seniors", 250, "Tuesday", "15:30", "16:30", "Counselling Room", "Anjali Menon", 12],
    ["Community Kitchen Volunteers", "Volunteering & Community Service", "Rotating", 200, "Saturday", "09:00", "11:00", "Off-site", "Community Cell", 20],
    ["Animal Shelter Care", "Volunteering & Community Service", "Rotating", 250, "Saturday", "10:00", "12:00", "Off-site", "Animal Welfare Cell", 15],
    ["Environmental Cleanup Crew", "Volunteering & Community Service", "Open", 200, "Sunday", "08:00", "10:00", "Off-site", "Eco Club", 25],
    ["Food Bank Support", "Volunteering & Community Service", "Rotating", 250, "Saturday", "14:00", "16:00", "Off-site", "Community Cell", 18],
    ["Internship Programme", "Work & Independent Projects", "Grades 9-12", 500, "Saturday", "11:00", "12:30", "Career Cell", "Career Counsellor", 15],
    ["Web Development Studio", "Work & Independent Projects", "Open", 1200, "Sunday", "10:00", "12:30", "Computer Lab 1", "Sai Bose", 14],
    ["Community Initiative Incubator", "Work & Independent Projects", "Open", 400, "Saturday", "15:00", "16:30", "Incubation Room", "Anjali Menon", 12],
  ];
  for (const s of SEED)
    run(`INSERT INTO eca_activities (name, category, group_label, fee, days, start_time, end_time, venue, coach, capacity, status)
      VALUES (?,?,?,?,?,?,?,?,?,?, 'Active')`, s);
}

/* ---------- seed: a few live enrolments so profiles show real state ---------- */
if (!get("SELECT COUNT(*) c FROM eca_enrollments").c) {
  // [student_id, activity_id, status, mode, days_ago] — Allotted rows are ones
  // whose fee was already taken (they carry a matching register entry below).
  const ENR = [
    [101, 9, "Allotted", "UPI", 6], [101, 16, "Allotted", "Bank Transfer", 6],
    [202, 1, "Allotted", "Cash", 5], [202, 12, "Applied", null, 2],
    [303, 5, "Allotted", "UPI", 4], [303, 24, "Applied", null, 1],
    [404, 4, "Allotted", "Cheque", 9], [404, 22, "Applied", null, 3],
    [505, 17, "Allotted", "UPI", 3], [505, 8, "Applied", null, 2],
    [606, 23, "Allotted", "Cash", 7], [606, 10, "Applied", null, 4],
    [707, 2, "Allotted", "Bank Transfer", 8], [707, 19, "Applied", null, 2],
    [808, 28, "Allotted", "UPI", 5], [808, 25, "Applied", null, 1],
  ];
  const iso = (daysAgo) => {
    const d = new Date(); d.setDate(d.getDate() - daysAgo);
    return d.toISOString().slice(0, 10);
  };
  for (const [sid, aid, status, mode, daysAgo] of ENR) {
    const act = get("SELECT * FROM eca_activities WHERE id=?", [aid]);
    if (!act) continue;
    const paidAt = status === "Allotted" ? iso(daysAgo) : null;
    let entryNo = null;
    if (status === "Allotted") {
      // Allotted = parent already paid: one register entry per student (the
      // money lands in the SAME Other Activities Income register).
      entryNo = nextEntryNo();
      run(`INSERT INTO activity_income_entries (entry_no, activity, category, income_date, particulars, students, amount, mode, collected_by, created_at, student_id, enrollment_id)
        VALUES (?,?,?,?,?,?,?,?,?,datetime('now'),?,NULL)`,
        [entryNo, act.name, act.category, paidAt,
          `ECA fee — ${act.name}${act.group_label ? ` (${act.group_label})` : ""} — student #${sid}`,
          1, act.fee, mode || "Cash", "Front Office", sid]);
    }
    const enrId = run(`INSERT INTO eca_enrollments (student_id, activity_id, status, group_label, fee_amount, paid_amount, paid_at, mode, entry_no, requested_at, allotted_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [sid, aid, status, act.group_label, act.fee, status === "Allotted" ? act.fee : 0, paidAt, mode, entryNo,
        status === "Allotted" ? paidAt : iso(daysAgo), paidAt]).lastInsertRowid;
    if (entryNo) run("UPDATE activity_income_entries SET enrollment_id=? WHERE entry_no=?", [enrId, entryNo]);
  }
}

/* ---------- entry_no generator: ACT-YYYY-#### collision-proof ---------- */
function nextEntryNo() {
  const y = new Date().getFullYear();
  const like = `ACT-${y}-%`;
  let max = 0;
  for (const row of all("SELECT entry_no FROM activity_income_entries WHERE entry_no LIKE ?", [like])) {
    const n = parseInt(String(row.entry_no || "").split("-").pop(), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  for (let i = max + 1; i < max + 500; i++) {
    const cand = `ACT-${y}-${String(i).padStart(4, "0")}`;
    if (!get("SELECT 1 FROM activity_income_entries WHERE entry_no=?", [cand])) return cand;
  }
  return `ACT-${y}-${Date.now()}`; // unreachable safety valve
}

const activityRow = (a) => ({
  ...a,
  enrolled: get("SELECT COUNT(*) c FROM eca_enrollments WHERE activity_id=? AND status='Applied'", [a.id]).c,
  allotted: get("SELECT COUNT(*) c FROM eca_enrollments WHERE activity_id=? AND status='Allotted'", [a.id]).c,
});

/* ---------- catalogue ---------- */
r.get("/api/eca/activities", requireAuth(), (req, res) => {
  const activities = all("SELECT * FROM eca_activities ORDER BY category, name, group_label").map(activityRow);
  res.json(ok({ categories: CATEGORIES, modes: MODES, days: DAYS, activities }));
});

r.post("/api/eca/activities", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const name = clean(b.name);
  const category = clean(b.category);
  const fee = Number(b.fee);
  if (!name) return res.status(400).json(fail("Activity name is required"));
  if (!CATEGORY_LABELS.includes(category)) return res.status(400).json(fail(`Category must be one of: ${CATEGORY_LABELS.join(", ")}`));
  if (!(fee >= 0)) return res.status(400).json(fail("A price (₹) is required for the activity — it can be 0 for a free activity"));
  const days = (Array.isArray(b.days) ? b.days : clean(b.days).split(",")).map(clean).filter(Boolean);
  const badDay = days.find(d => !DAYS.includes(d));
  if (badDay) return res.status(400).json(fail(`Unknown day "${badDay}" — use: ${DAYS.join(", ")}`));
  if (days.length && (!clean(b.start_time) || !clean(b.end_time)))
    return res.status(400).json(fail("Scheduled days need a start and end time"));
  const dup = get("SELECT 1 FROM eca_activities WHERE lower(name)=lower(?) AND lower(COALESCE(group_label,''))=lower(?) AND status='Active'", [name, clean(b.group_label)]);
  if (dup) return res.status(400).json(fail("An active activity with this name and group already exists"));
  const id = run(`INSERT INTO eca_activities (name, category, group_label, fee, days, start_time, end_time, venue, coach, capacity, description)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [name, category, clean(b.group_label), fee, days.join(", "), clean(b.start_time), clean(b.end_time),
      clean(b.venue), clean(b.coach), int(b.capacity, 0) || null, clean(b.description)]).lastInsertRowid;
  audit(req.user, "ECA_ACTIVITY_ADDED", "eca_activity", id, { name, category, fee });
  res.json(ok({ activity: activityRow(get("SELECT * FROM eca_activities WHERE id=?", [id])) }));
});

/* Fixing / revising the price of an activity (and its schedule facts). */
r.patch("/api/eca/activities/:id(\\d+)", requireAuth(FIN), (req, res) => {
  const a = get("SELECT * FROM eca_activities WHERE id=?", [int(req.params.id)]);
  if (!a) return res.status(404).json(fail("Activity not found", 404));
  const b = req.body || {};
  const fee = b.fee != null ? Number(b.fee) : a.fee;
  if (!(fee >= 0)) return res.status(400).json(fail("Fee must be zero or more"));
  const days = b.days != null
    ? (Array.isArray(b.days) ? b.days : clean(b.days).split(",")).map(clean).filter(Boolean)
    : String(a.days || "").split(",").map(clean).filter(Boolean);
  run("UPDATE eca_activities SET fee=?, group_label=?, days=?, start_time=?, end_time=?, venue=?, coach=?, capacity=?, status=? WHERE id=?",
    [fee,
      b.group_label != null ? clean(b.group_label) : a.group_label,
      days.join(", "),
      b.start_time != null ? clean(b.start_time) : a.start_time,
      b.end_time != null ? clean(b.end_time) : a.end_time,
      b.venue != null ? clean(b.venue) : a.venue,
      b.coach != null ? clean(b.coach) : a.coach,
      b.capacity != null ? (int(b.capacity, 0) || null) : a.capacity,
      b.status != null ? clean(b.status) : a.status,
      a.id]);
  audit(req.user, "ECA_ACTIVITY_UPDATED", "eca_activity", a.id, { fee, from: a.fee });
  res.json(ok({ activity: activityRow(get("SELECT * FROM eca_activities WHERE id=?", [a.id])) }));
});

/* ---------- a student's ECA profile: enrolments + separate ECA timetable ---------- */
r.get("/api/eca/students/:id(\\d+)", requireAuth(), (req, res) => {
  const st = get(`SELECT st.id, st.first_name||' '||st.last_name name, st.admission_no FROM students st WHERE st.id=?`, [int(req.params.id)]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const enrollments = all(`SELECT e.id, e.status, e.group_label, e.fee_amount, e.paid_amount, e.paid_at, e.mode, e.entry_no, e.requested_at,
      a.id activity_id, a.name activity, a.category, a.fee current_fee, a.days, a.start_time, a.end_time, a.venue, a.coach
    FROM eca_enrollments e JOIN eca_activities a ON a.id=e.activity_id
    WHERE e.student_id=? ORDER BY e.status DESC, a.category, a.name`, [st.id]);
  // Separate ECA timetable (outside regular school hours): one slot per
  // scheduled day of every activity the student is applied/allotted to.
  const slots = [];
  for (const e of enrollments) {
    for (const day of String(e.days || "").split(",").map(clean).filter(Boolean)) {
      slots.push({ day, start_time: e.start_time, end_time: e.end_time, activity: e.activity, group_label: e.group_label, category: e.category, venue: e.venue, coach: e.coach, status: e.status });
    }
  }
  const order = {}; DAYS.forEach((d, i) => order[d] = i);
  slots.sort((a, b) => (order[a.day] ?? 9) - (order[b.day] ?? 9) || String(a.start_time).localeCompare(String(b.start_time)));
  const timetable = {
    days: DAYS.filter(d => slots.some(s => s.day === d)),
    slots,
  };
  const summary = {
    applied: enrollments.filter(e => e.status === "Applied").length,
    allotted: enrollments.filter(e => e.status === "Allotted").length,
    paid_total: r2(enrollments.reduce((a, e) => a + (e.paid_amount || 0), 0)),
  };
  res.json(ok({ student: st, enrollments, timetable, summary }));
});

/* ---------- apply (record interest; fee still due) ---------- */
r.post("/api/eca/enroll", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const act = get("SELECT * FROM eca_activities WHERE id=?", [int(b.activity_id)]);
  if (!act || act.status !== "Active") return res.status(400).json(fail("Activity not found or not active"));
  const st = get("SELECT id, first_name||' '||last_name name FROM students WHERE id=?", [int(b.student_id)]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  let e = get("SELECT * FROM eca_enrollments WHERE student_id=? AND activity_id=?", [st.id, act.id]);
  if (e) {
    if (e.status === "Allotted") return res.status(400).json(fail(`${st.name} is already allotted to ${act.name}${e.group_label ? ` (${e.group_label})` : ""}`));
    return res.json(ok({ enrollment: e, note: "Already applied — collect the fee to allot the student." }));
  }
  const id = run(`INSERT INTO eca_enrollments (student_id, activity_id, status, group_label, fee_amount, requested_at)
    VALUES (?,?, 'Applied', ?, ?, datetime('now'))`, [st.id, act.id, act.group_label, act.fee]).lastInsertRowid;
  audit(req.user, "ECA_APPLIED", "eca_enrollment", id, { student: st.name, activity: act.name });
  res.json(ok({ enrollment: get("SELECT * FROM eca_enrollments WHERE id=?", [id]), note: "Applied. The fee can be collected at any time to allot the student." }));
});

/* ---------- collect the fee at the student's collection desk ----------
   Parent pays → the money lands in the Other Activities Income register
   (NEVER in the govt-submitted regular reports) and the student is allotted
   to the activity and its group in the same transaction. */
r.post("/api/eca/collect", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const act = get("SELECT * FROM eca_activities WHERE id=?", [int(b.activity_id)]);
  if (!act || act.status !== "Active") return res.status(400).json(fail("Activity not found or not active"));
  const st = get(`SELECT st.id, st.first_name||' '||st.last_name name, st.admission_no FROM students st WHERE st.id=?`, [int(b.student_id)]);
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const amount = b.amount != null ? Number(b.amount) : act.fee;
  if (!(amount > 0)) return res.status(400).json(fail("Collection amount must be positive"));
  const mode = clean(b.mode) || "Cash"; // any channel is accepted — Cash, UPI, Bank Transfer/NEFT, Cheque, Card, Online…

  let e = get("SELECT * FROM eca_enrollments WHERE student_id=? AND activity_id=?", [st.id, act.id]);
  if (e && e.status === "Allotted") return res.status(400).json(fail(`Already allotted and paid (${e.entry_no || "paid"}) — nothing to collect`));

  const entryNo = nextEntryNo();
  const paidAt = clean(b.paid_at) || today();
  let enrollmentId;
  if (e) {
    enrollmentId = e.id;
    run(`UPDATE eca_enrollments SET status='Allotted', group_label=?, fee_amount=?, paid_amount=?, paid_at=?, mode=?, entry_no=?, allotted_at=datetime('now') WHERE id=?`,
      [act.group_label, act.fee, amount, paidAt, mode, entryNo, e.id]);
  } else {
    enrollmentId = run(`INSERT INTO eca_enrollments (student_id, activity_id, status, group_label, fee_amount, paid_amount, paid_at, mode, entry_no, requested_at, allotted_at)
      VALUES (?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))`,
      [st.id, act.id, "Allotted", act.group_label, act.fee, amount, paidAt, mode, entryNo]).lastInsertRowid;
  }
  run(`INSERT INTO activity_income_entries (entry_no, activity, category, income_date, particulars, students, amount, mode, collected_by, created_at, student_id, enrollment_id)
    VALUES (?,?,?,?,?,?,?,?,?,datetime('now'),?,?)`,
    [entryNo, act.name, act.category, paidAt,
      `ECA fee — ${act.name}${act.group_label ? ` (${act.group_label})` : ""} — ${st.name} (${st.admission_no})`,
      1, amount, mode, clean(b.collected_by) || req.user.name, st.id, enrollmentId]);
  audit(req.user, "ECA_FEE_COLLECTED", "eca_enrollment", enrollmentId, { student: st.name, activity: act.name, amount, mode, entry: entryNo });
  res.json(ok({
    entry_no: entryNo, amount: r2(amount), mode,
    enrollment: get("SELECT * FROM eca_enrollments WHERE id=?", [enrollmentId]),
    note: `Collected ${amount} by ${mode}. The student is allotted to ${act.name}${act.group_label ? ` (${act.group_label})` : ""} and the amount is reflected in Report Centre → Other Activities Income (never in the govt-submitted regular reports).`,
  }));
});

/* ---------- Payout Desk: money taken in ANY channel for the activities ----------
   General takings (batch coaching fees, material charges, grading fees…):
   goes to the same register; appears when the Other Activities Income report
   is run. No student link, no enrolment change. */
r.post("/api/eca/income", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  let name = clean(b.activity), category = clean(b.category);
  const act = b.activity_id ? get("SELECT * FROM eca_activities WHERE id=?", [int(b.activity_id)]) : null;
  if (act) { name = name || act.name; category = category || act.category; }
  if (!name) return res.status(400).json(fail("Activity is required"));
  if (!category) return res.status(400).json(fail("Category is required"));
  const amount = Number(b.amount);
  if (!(amount > 0)) return res.status(400).json(fail("Amount must be positive"));
  const students = int(b.students, 0);
  if (students < 0) return res.status(400).json(fail("Student count cannot be negative"));
  const mode = clean(b.mode) || "Cash";
  const particulars = clean(b.particulars) || `Activity income — ${name}`;
  const entryNo = nextEntryNo();
  run(`INSERT INTO activity_income_entries (entry_no, activity, category, income_date, particulars, students, amount, mode, collected_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,datetime('now'))`,
    [entryNo, name, category, clean(b.income_date) || today(), particulars, students, amount, mode,
      clean(b.collected_by) || req.user.name]);
  audit(req.user, "ECA_INCOME_RECORDED", "activity_income", entryNo, { activity: name, amount, mode });
  res.json(ok({
    entry_no: entryNo, amount: r2(amount), mode,
    note: `Recorded in the Other Activities Income register — it appears when the report is run in the Report Centre and never in the govt-submitted regular reports.`,
  }));
});

r.get("/api/eca/income", requireAuth(FIN), (req, res) => {
  const limit = Math.min(50, Math.max(1, int(req.query.limit, 8)));
  const entries = all(`SELECT entry_no, activity, category, income_date, particulars, students, amount, mode, collected_by
    FROM activity_income_entries ORDER BY id DESC LIMIT ?`, [limit]);
  const monthStart = today().slice(0, 7) + "-01";
  const totals = get(`SELECT COUNT(*) entries, COALESCE(SUM(amount),0) amount FROM activity_income_entries WHERE income_date >= ?`, [monthStart]);
  res.json(ok({ entries, month: totals }));
});

export default r;
