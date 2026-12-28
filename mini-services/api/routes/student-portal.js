// Student portal — everything a student can see about their own school life, read-only:
// today's classes and the weekly timetable, homework, attendance, exams & results, fees, library,
// transport, clubs & events, notices, and their profile. Scoped to the signed-in student only
// (familyStudentIds), and only while the student is enrolled: once a student leaves the school their
// sign-in stops working, while the school keeps the records.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth } from "../lib/db.js";
import { familyStudentIds } from "../lib/family.js";

const r = Router();
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const safe = (fn, d) => { try { return fn(); } catch { return d; } };
const today = () => safe(() => get("SELECT value FROM settings WHERE key='school_today'")?.value, null) || new Date().toISOString().slice(0, 10);
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const levelOf = (g) => { const m = /(\d+)/.exec(String(g || "")); return m ? Number(m[1]) : 0; };

function me(req, res) {
  if (req.user?.role !== "Student") { res.status(403).json(fail("The student portal is for student accounts", 403)); return null; }
  const id = familyStudentIds(req.user)[0];
  if (!id) { res.status(403).json(fail("Your LearnX access is active only while you are enrolled at the school.", 403)); return null; }
  return get(`SELECT s.*, g.name grade, g.order_no, sec.name section, sec.class_teacher_id, h.name house, h.color house_color, gu.full_name guardian, gu.relation guardian_relation, gu.phone guardian_phone
    FROM students s JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id LEFT JOIN houses h ON h.id=s.house_id LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.id=?`, [id]);
}
const userName = (id) => (id ? safe(() => get("SELECT name FROM users WHERE id=?", [id])?.name, null) : null);
const session = () => safe(() => get("SELECT name, start_date, end_date FROM academic_years WHERE is_current=1"), null);

/* ------------------------------------------------------------------ pieces */
function access(st) {
  const ses = session();
  const level = levelOf(st.grade);
  const finalYear = ses ? Number(String(ses.end_date).slice(0, 4)) + Math.max(0, 12 - level) : null;
  return {
    status: st.status, since: st.admission_date, session: ses?.name || null, sessionEnds: ses?.end_date || null,
    level, yearsLeft: Math.max(0, 12 - level), expectedLastDay: finalYear ? `${finalYear}-03-31` : null,
    policy: "Your LearnX account is active only while you study at the school. When you leave, sign-in stops and the school keeps your records — so download your career portfolio and report before your last day.",
  };
}
function timetable(st) {
  const rows = all(`SELECT t.day, t.period, t.start_time, t.end_time, sb.name subject, u.name teacher FROM timetable_slots t LEFT JOIN subjects sb ON sb.id=t.subject_id
    LEFT JOIN users u ON u.id=t.teacher_id WHERE t.section_id=? ORDER BY t.period`, [st.section_id]);
  const week = DAYS.map((d) => ({ day: d, periods: rows.filter((x) => x.day === d) })).filter((d) => d.periods.length);
  return { week, periods: Math.max(0, ...rows.map((x) => x.period)) };
}
function todayClasses(tt) {
  const d = new Date(`${today()}T12:00:00`);
  const name = ["Sunday", ...DAYS][d.getDay()];
  const day = tt.week.find((x) => x.day === name) || null;
  const next = day ? null : tt.week.find((x) => DAYS.indexOf(x.day) > DAYS.indexOf(name)) || tt.week[0] || null;
  return { day: name, periods: day?.periods || [], nextDay: next ? next.day : null, nextPeriods: next?.periods || [] };
}
function homework(st) {
  const t = today();
  return all(`SELECT h.id, h.title, h.description, h.assigned_date, h.due_date, sb.name subject, u.name teacher, hs.status sub_status, hs.submitted_at, hs.score
    FROM homework h LEFT JOIN subjects sb ON sb.id=h.subject_id LEFT JOIN users u ON u.id=h.teacher_id
    LEFT JOIN homework_submissions hs ON hs.homework_id=h.id AND hs.student_id=? WHERE h.section_id=? AND h.status='Published' ORDER BY h.due_date DESC LIMIT 60`, [st.id, st.section_id])
    .map((h) => ({ ...h, state: h.sub_status ? (h.sub_status === "Graded" ? "Graded" : "Submitted") : h.due_date < t ? "Missed" : "Pending", daysLeft: Math.round((new Date(h.due_date) - new Date(t)) / 86400000) }));
}
function attendance(st) {
  const recs = all(`SELECT s.date, ar.status, ar.remark FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id WHERE ar.student_id=? ORDER BY s.date DESC`, [st.id]);
  const count = (f) => recs.filter((x) => f.test(x.status || "")).length;
  const present = count(/present/i), late = count(/late/i), half = count(/half/i), absent = count(/absent/i);
  const total = recs.length;
  const rate = total ? r1((100 * (present + late + half * 0.5)) / total) : null;
  const months = {};
  for (const x of recs) { const k = String(x.date).slice(0, 7); const m = (months[k] = months[k] || { month: k, present: 0, absent: 0, late: 0, half: 0, total: 0 }); m.total++; if (/present/i.test(x.status)) m.present++; else if (/late/i.test(x.status)) m.late++; else if (/half/i.test(x.status)) m.half++; else m.absent++; }
  const years = all(`SELECT y.name year, a.present, a.absent, a.late, a.half_day, a.total, g.name grade FROM student_attendance_summary a LEFT JOIN academic_years y ON y.id=a.academic_year_id LEFT JOIN grades g ON g.id=a.grade_id WHERE a.student_id=? ORDER BY y.start_date DESC`, [st.id])
    .map((y) => ({ ...y, rate: y.total ? r1((100 * (y.present + (y.late || 0))) / y.total) : null }));
  return { rate, present, late, half, absent, total, months: Object.values(months).sort((a, b) => (a.month < b.month ? 1 : -1)).map((m) => ({ ...m, rate: m.total ? r1((100 * (m.present + m.late + m.half * 0.5)) / m.total) : null })), recent: recs.slice(0, 20), years };
}
function results(st) {
  const exams = all(`SELECT e.id, e.name, e.term, e.exam_date, COUNT(m.id) n, SUM(m.score) score, SUM(m.max_score) max FROM marks m JOIN exams e ON e.id=m.exam_id
    WHERE m.student_id=? AND m.score IS NOT NULL AND COALESCE(e.published,1)=1 GROUP BY e.id ORDER BY e.exam_date DESC`, [st.id]).map((e) => ({ ...e, pct: e.max ? r1((100 * e.score) / e.max) : null }));
  const detail = (id) => all(`SELECT sb.name subject, m.score, m.max_score, m.grade, m.remark FROM marks m JOIN subjects sb ON sb.id=m.subject_id WHERE m.student_id=? AND m.exam_id=? ORDER BY sb.name`, [st.id, id])
    .map((m) => ({ ...m, pct: m.max_score ? r1((100 * m.score) / m.max_score) : null }));
  const cards = all(`SELECT rc.term, rc.percent, rc.grade, rc.published_at, e.name exam FROM report_cards rc LEFT JOIN exams e ON e.id=rc.exam_id WHERE rc.student_id=? AND rc.published=1 ORDER BY rc.published_at DESC`, [st.id]);
  const latest = exams[0] ? { ...exams[0], subjects: detail(exams[0].id) } : null;
  const prev = exams[1] ? { ...exams[1], subjects: detail(exams[1].id) } : null;
  if (latest && prev) for (const s of latest.subjects) { const p = prev.subjects.find((x) => x.subject === s.subject); s.change = p && s.pct != null && p.pct != null ? r1(s.pct - p.pct) : null; }
  return { exams: exams.map((e) => ({ ...e, subjects: detail(e.id) })), latest, cards };
}
function fees(st) {
  const inv = all(`SELECT id, invoice_no, term, issue_date, due_date, net_amount, paid_amount, balance, status FROM invoices WHERE student_id=? ORDER BY due_date DESC`, [st.id]);
  const lines = (id) => all("SELECT label, kind, amount FROM invoice_lines WHERE invoice_id=? ORDER BY id", [id]);
  const pays = all(`SELECT receipt_no, amount, mode, paid_at, invoice_id FROM payments WHERE student_id=? AND COALESCE(status,'Success')='Success' ORDER BY paid_at DESC LIMIT 20`, [st.id]);
  const due = inv.reduce((a, b) => a + (b.balance || 0), 0);
  const next = inv.filter((i) => (i.balance || 0) > 0).sort((a, b) => (a.due_date < b.due_date ? -1 : 1))[0] || null;
  return { invoices: inv.map((i) => ({ ...i, lines: lines(i.id) })), payments: pays, outstanding: Math.round(due), next, paidThisYear: Math.round(inv.filter((i) => !/^Annual 20(1|2[0-5])/.test(i.term || "")).reduce((a, b) => a + (b.paid_amount || 0), 0)) };
}
function library(st) {
  const t = today();
  const loans = all(`SELECT l.issued_at, l.due_at, l.returned_at, l.fine, b.title, b.author, b.category FROM ops_library_loans l JOIN ops_library_books b ON b.id=l.book_id WHERE l.student_id=? ORDER BY l.issued_at DESC`, [st.id])
    .map((l) => ({ ...l, state: l.returned_at ? "Returned" : String(l.due_at).slice(0, 10) < t ? "Overdue" : "Issued" }));
  return { loans, out: loans.filter((l) => !l.returned_at).length, overdue: loans.filter((l) => l.state === "Overdue").length };
}
function transport(st) {
  const a = safe(() => get(`SELECT a.stop, a.mode, a.start_month, a.fee_amount, a.status, r.name route FROM bnr_transport_assignments a JOIN bnr_transport_routes r ON r.id=a.route_id WHERE a.student_id=? AND COALESCE(a.status,'Assigned')<>'Stopped' ORDER BY a.id DESC LIMIT 1`, [st.id]), null);
  if (a) return { route: a.route, stop: a.stop, mode: a.mode, since: a.start_month, fee: a.fee_amount, status: a.status };
  const b = st.transport_route_id ? safe(() => get("SELECT code, name, distance_km FROM bus_routes WHERE id=?", [st.transport_route_id]), null) : null;
  return b ? { route: `${b.code ? b.code + " · " : ""}${b.name}`, stop: null, mode: "Both ways", since: null, fee: null, status: "Assigned" } : null;
}
function activities(st) {
  const t = today();
  const clubs = [
    ...safe(() => all(`SELECT a.name, a.category, a.group_label, a.days, a.start_time, a.end_time, a.venue, a.coach, e.status FROM eca_enrollments e JOIN eca_activities a ON a.id=e.activity_id WHERE e.student_id=? ORDER BY e.id DESC`, [st.id]), []),
    ...safe(() => all(`SELECT a.name, a.category, NULL group_label, a.schedule days, NULL start_time, NULL end_time, NULL venue, u.name coach, e.status FROM activity_enrollments e JOIN extracurricular_activities a ON a.id=e.activity_id LEFT JOIN users u ON u.id=a.incharge_id WHERE e.student_id=?`, [st.id]), []),
  ];
  const events = safe(() => all(`SELECT title, kind, start_date, end_date, venue, description FROM school_events WHERE COALESCE(status,'Planned')<>'Cancelled' AND COALESCE(end_date,start_date) >= ? ORDER BY start_date LIMIT 12`, [t]), []);
  const past = safe(() => all(`SELECT title, kind, start_date, venue FROM school_events WHERE COALESCE(end_date,start_date) < ? ORDER BY start_date DESC LIMIT 6`, [t]), []);
  return { clubs, events, past };
}
const notices = () => safe(() => all("SELECT id, title, body, published_at, priority, pinned FROM announcements WHERE COALESCE(UPPER(status),'ACTIVE') IN ('ACTIVE','PUBLISHED') ORDER BY pinned DESC, published_at DESC LIMIT 12"), []);
function profile(st) {
  return {
    name: `${st.first_name} ${st.middle_name ? st.middle_name + " " : ""}${st.last_name || ""}`.trim(), first_name: st.first_name, admission_no: st.admission_no,
    grade: st.grade, section: st.section, className: `${st.grade} ${st.section || ""}`.trim(), roll_no: st.roll_no, house: st.house, house_color: st.house_color,
    dob: st.dob, gender: st.gender, blood_group: st.blood_group, admission_date: st.admission_date, status: st.status, board: safe(() => get("SELECT value FROM settings WHERE key='school.board'")?.value, null) || "CBSE",
    class_teacher: userName(st.class_teacher_id), guardian: st.guardian, guardian_relation: st.guardian_relation, guardian_phone: st.guardian_phone,
  };
}
function counsellor(st) {
  const a = safe(() => get("SELECT id, band, completed_at, result FROM cs_attempts WHERE student_id=? AND status='completed' ORDER BY id DESC LIMIT 1", [st.id]), null);
  if (!a) return { eligible: levelOf(st.grade) >= 5, taken: false };
  const p = safe(() => JSON.parse(a.result), {});
  return { eligible: true, taken: true, id: a.id, completed_at: a.completed_at, code: p.code, top: (p.careers || p.someday || []).slice(0, 3).map((c) => c.title), stream: p.streams?.[0]?.name || null };
}

/* ------------------------------------------------------------------ routes */
r.get("/api/my/overview", requireAuth(), (req, res) => {
  const st = me(req, res); if (!st) return;
  const tt = timetable(st);
  const hw = homework(st);
  const att = attendance(st);
  const rs = results(st);
  const fe = fees(st);
  const lib = library(st);
  const act = activities(st);
  res.json(ok({
    today: today(), profile: profile(st), access: access(st), classes: todayClasses(tt),
    homework: { pending: hw.filter((h) => h.state === "Pending").sort((a, b) => (a.due_date < b.due_date ? -1 : 1)).slice(0, 6), pendingCount: hw.filter((h) => h.state === "Pending").length, done: hw.filter((h) => /Submitted|Graded/.test(h.state)).length, missed: hw.filter((h) => h.state === "Missed").length, total: hw.length },
    attendance: { rate: att.rate, present: att.present, absent: att.absent, late: att.late, total: att.total, months: att.months.slice(0, 4) },
    results: rs.latest ? { exam: rs.latest.name, pct: rs.latest.pct, date: rs.latest.exam_date, subjects: rs.latest.subjects, trend: rs.exams.slice(0, 6).reverse().map((e) => ({ name: e.name, pct: e.pct })) } : null,
    fees: { outstanding: fe.outstanding, next: fe.next }, library: { out: lib.out, overdue: lib.overdue, loans: lib.loans.filter((l) => !l.returned_at).slice(0, 3) },
    transport: transport(st), clubs: act.clubs.slice(0, 4), events: act.events.slice(0, 5), notices: notices().slice(0, 5), counsellor: counsellor(st),
  }));
});
const SECTIONS = {
  timetable: (st) => ({ ...timetable(st), today: todayClasses(timetable(st)) }),
  homework: (st) => ({ items: homework(st) }),
  attendance, results, fees, library,
  transport: (st) => ({ transport: transport(st) }),
  activities,
  notices: () => ({ items: notices() }),
  profile: (st) => ({ profile: profile(st), access: access(st), counsellor: counsellor(st) }),
};
r.get("/api/my/:section", requireAuth(), (req, res) => {
  const fn = SECTIONS[req.params.section];
  if (!fn) return res.status(404).json(fail("Unknown section", 404));
  const st = me(req, res); if (!st) return;
  res.json(ok({ today: today(), ...fn(st) }));
});

/* ------------------------------------------------------------------ demo content for the two demo students (once) */
export function seedStudentDemo() {
  try {
    if (get("SELECT value FROM settings WHERE key='my_seed_v1'")) return;
    const t = today();
    const add = (n) => { const d = new Date(`${t}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
    const demo = all("SELECT id, section_id, grade_id FROM students WHERE admission_no IN ('SOHS20262751','SOHS20263272') AND status='Active'");
    const TASK = [
      [/math/i, "Practice set — chapter exercise", "Solve the exercise questions in your notebook and show all working."],
      [/english/i, "Book review (250 words)", "Write a review of a book you read this term: plot, characters and what you learned."],
      [/science|physics|chemistry|biology/i, "Lab record — observations", "Complete the observation table and conclusion for this week's experiment."],
      [/social|history|geography|civics|political/i, "Map work", "Mark the places listed in class on the outline map and add a legend."],
      [/hindi/i, "निबंध लेखन", "Write a short essay on ‘मेरा प्रिय त्योहार’ (150–200 words)."],
      [/kannada/i, "ಪ್ರಬಂಧ ಬರವಣಿಗೆ", "Write a short essay (150 words) on your favourite festival."],
      [/computer|it\b|information/i, "Coding exercise", "Write and test the program discussed in class; paste the output in your notebook."],
    ];
    const SCHED = [[-6, -1, true], [-3, 2, false], [-2, 4, false], [-1, 6, false], [0, 9, false]];
    for (const s of demo) {
      if (get("SELECT id FROM homework WHERE section_id=? AND due_date >= ?", [s.section_id, t])) continue;
      const subs = all(`SELECT t.subject_id id, sb.name, MIN(t.teacher_id) teacher_id, COUNT(*) n FROM timetable_slots t JOIN subjects sb ON sb.id=t.subject_id WHERE t.section_id=? GROUP BY t.subject_id ORDER BY n DESC`, [s.section_id]);
      const picked = [];
      for (const [rx, title, desc] of TASK) { const sb = subs.find((x) => rx.test(x.name) && !picked.some((p) => p.sb.id === x.id)); if (sb) picked.push({ sb, title, desc }); if (picked.length === SCHED.length) break; }
      picked.forEach(({ sb, title, desc }, i) => {
        const [a, d, done] = SCHED[i];
        const id = run("INSERT INTO homework (section_id, subject_id, teacher_id, title, description, assigned_date, due_date, status) VALUES (?,?,?,?,?,?,?, 'Published')", [s.section_id, sb.id, sb.teacher_id || null, title, desc, add(a), add(d)]).lastInsertRowid;
        if (done) run("INSERT INTO homework_submissions (homework_id, student_id, submitted_at, status, score) VALUES (?,?,?, 'Submitted', NULL)", [id, s.id, `${add(d - 1)} 19:30:00`]);
      });
    }
    for (const s of demo) {
      if (!get("SELECT id FROM ops_library_loans WHERE student_id=?", [s.id])) {
        const books = all("SELECT id FROM ops_library_books WHERE active=1 ORDER BY id LIMIT 2");
        books.forEach((b, i) => run("INSERT INTO ops_library_loans (book_id, student_id, issued_at, due_at, returned_at, fine) VALUES (?,?,?,?,?,0)", [b.id, s.id, add(i ? -30 : -5), add(i ? -16 : 9), i ? add(-17) : null]));
      }
      if (!get("SELECT id FROM eca_enrollments WHERE student_id=?", [s.id]) && !get("SELECT id FROM activity_enrollments WHERE student_id=?", [s.id])) {
        const acts = all("SELECT id FROM eca_activities WHERE status='Active' ORDER BY id LIMIT 12");
        const pickA = s.grade_id % 2 ? [acts[2], acts[7]] : [acts[4], acts[9]];
        for (const a of pickA.filter(Boolean)) run("INSERT INTO eca_enrollments (student_id, activity_id, status, requested_at, allotted_at) VALUES (?,?, 'Allotted', ?, ?)", [s.id, a.id, add(-40), add(-35)]);
      }
      if (!get("SELECT id FROM bnr_transport_assignments WHERE student_id=?", [s.id])) {
        const rt = get("SELECT id, stops_json FROM bnr_transport_routes WHERE active=1 ORDER BY id LIMIT 1");
        if (rt) { const stop = safe(() => JSON.parse(rt.stops_json)[0], null); run("INSERT INTO bnr_transport_assignments (student_id, route_id, stop, mode, start_month, fee_amount, status) VALUES (?,?,?, 'both', ?, ?, 'Assigned')", [s.id, rt.id, stop?.name || null, String(add(-120)).slice(0, 7), stop?.both || null]); }
      }
    }
    run("INSERT OR REPLACE INTO settings (key, value) VALUES ('my_seed_v1', ?)", [new Date().toISOString()]);
  } catch (e) { console.error("[student-portal seed]", e.message); }
}

export default r;
