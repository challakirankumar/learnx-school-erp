// Role home — one endpoint that gives every non-admin role a home page built from its own live work:
// four headline figures for the hero, two worklists ("what needs me now"), and what is coming up.
// Admins keep the full school dashboard (/api/dashboard). Mounted at /api/home.
import { Router } from "express";
import { q, q1, requireAuth } from "../lib/db.js";
import { myMarks } from "./resultsWorkspace.js";
import { familyStudentIds } from "../lib/family.js";

const r = Router();
const KIND = {
  Teacher: "teacher", HOD: "teacher", "Academic Coordinator": "teacher",
  Accounts: "finance", Registrar: "admissions", "HR Manager": "hr", "Transport Manager": "transport", Auditor: "auditor",
  Parent: "family", Student: "family", Visitor: "visitor",
};
const ADMIN = ["Super Admin", "School Admin", "Principal", "Vice Principal"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const fullName = "TRIM(COALESCE(st.first_name,'')||' '||COALESCE(st.last_name,''))";
const nav = (module, view, params) => ({ module, view, params });
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fd = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : v ? String(v) : ""; };
const n = (v) => Number(v || 0);
const safe = (fn, d) => { try { return fn(); } catch { return d; } };
const tableHas = (t) => !!q1("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", t);

/** Coming up: school events, PTM evenings and exam windows in the next 60 days (exams grouped per sitting). */
function upcoming(limit = 6) {
  const items = [
    ...safe(() => q(`SELECT title, kind, start_date date, venue FROM school_events WHERE start_date BETWEEN date('now') AND date('now','+60 days')`), []),
    ...safe(() => q(`SELECT title, 'PTM' kind, event_date date, NULL venue FROM ptm_events WHERE event_date BETWEEN date('now') AND date('now','+60 days') AND status<>'Cancelled'`), []),
    ...safe(() => q(`SELECT name title, MIN(exam_date) date, COUNT(DISTINCT grade_id) gc, MIN(grade_id) gid FROM exams
      WHERE exam_date BETWEEN date('now') AND date('now','+90 days') GROUP BY name`), []).map((e) => ({ title: e.title, kind: "Exam", date: e.date,
      venue: e.gc === 1 ? q1("SELECT name FROM grades WHERE id=?", e.gid)?.name : `${e.gc} grades` })),
  ];
  return items.sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, limit);
}

function teacher(u) {
  const day = DAYS[new Date().getDay()];
  const periods = n(q1("SELECT COUNT(*) c FROM timetable_slots WHERE teacher_id=? AND day=?", u.id, day)?.c);
  const classes = q(`SELECT DISTINCT x.section_id id, g.name||' '||s.name label, g.order_no FROM (
      SELECT section_id FROM teacher_subjects WHERE teacher_id=? UNION SELECT section_id FROM timetable_slots WHERE teacher_id=?) x
    JOIN sections s ON s.id=x.section_id JOIN grades g ON g.id=s.grade_id ORDER BY g.order_no, s.name`, u.id, u.id);
  const own = q1("SELECT g.name||' '||s.name label FROM sections s JOIN grades g ON g.id=s.grade_id WHERE s.class_teacher_id=?", u.id)?.label || null;
  const marks = safe(() => myMarks(u), { sheets: [] });
  const open = marks.sheets.filter((s) => s.status === "Draft" || s.status === "Returned");
  const hw = q(`SELECT h.id, h.title, h.due_date, g.name||' '||s.name class, sub.name subject,
      (SELECT COUNT(*) FROM homework_submissions x WHERE x.homework_id=h.id AND x.status IN ('Submitted','Late')) to_check,
      (SELECT COUNT(*) FROM homework_submissions x WHERE x.homework_id=h.id) received
    FROM homework h JOIN sections s ON s.id=h.section_id JOIN grades g ON g.id=s.grade_id LEFT JOIN subjects sub ON sub.id=h.subject_id
    WHERE h.teacher_id=? AND h.status<>'Archived' ORDER BY to_check DESC, h.due_date DESC LIMIT 6`, u.id);
  const toCheck = n(q1(`SELECT COUNT(*) c FROM homework_submissions x JOIN homework h ON h.id=x.homework_id WHERE h.teacher_id=? AND h.status<>'Archived' AND x.status IN ('Submitted','Late')`, u.id)?.c);
  return {
    context: own ? `Class teacher of ${own}` : classes.length ? `Teaching ${classes.length} classes` : null,
    stats: [
      { label: "Periods today", value: periods, hint: day, nav: nav("academics", "timetable") },
      { label: "My classes", value: classes.length, hint: own ? `Class teacher · ${own}` : "Across the timetable" },
      { label: "Mark sheets open", value: open.length, hint: `${marks.sheets.length} this term`, nav: nav("academics", "results-workspace"), tone: open.length ? "warn" : "good" },
      { label: "Work to check", value: toCheck, hint: "Submitted, not marked", nav: nav("lms", "assignments"), tone: toCheck ? "warn" : "good" },
    ],
    panels: [
      { key: "marks", title: "Marks to finish", subtitle: marks.term ? `${marks.term.name} · least complete first` : "Current term",
        action: { label: "Open results", ...nav("academics", "results-workspace") }, empty: "Every mark sheet is complete. Well done.",
        items: marks.sheets.slice(0, 6).map((s) => ({ title: s.subject, sub: `${s.class} · ${s.students} learners`, progress: s.pct,
          badge: { text: s.status === "Draft" ? (s.pct >= 100 ? "Ready to submit" : "In progress") : s.status, tone: s.status === "Returned" ? "bad" : s.status === "Approved" ? "good" : s.status === "Submitted" ? "info" : s.pct >= 100 ? "good" : "warn" },
          nav: nav("academics", "results-workspace", { section_id: s.section_id, sheet_id: s.id }) })) },
      { key: "homework", title: "Homework to check", subtitle: "Your assignments with work waiting", action: { label: "Assignment Studio", ...nav("lms", "assignments") },
        empty: "Nothing waiting. Set new work from the Assignment Studio.",
        items: hw.map((h) => ({ title: h.title, sub: `${h.class} · ${h.subject || ""}`, meta: h.due_date ? `Due ${fd(h.due_date)}` : null,
          badge: h.to_check ? { text: `${h.to_check} to check`, tone: "warn" } : { text: "All checked", tone: "good" }, nav: nav("lms", "assignments", { id: h.id }) })) },
    ],
    chips: classes.map((c) => c.label),
  };
}

function finance() {
  const today = q1(`SELECT COALESCE(SUM(amount),0) v, COUNT(*) c FROM payments WHERE status='Success' AND date(paid_at)=date('now')`);
  const month = q1(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE status='Success' AND paid_at >= date('now','start of month')`).v;
  const due = q1(`SELECT COALESCE(SUM(balance),0) v, COUNT(*) c FROM invoices WHERE status IN ('Overdue','Partial','Issued')`);
  const overdue = q1(`SELECT COALESCE(SUM(balance),0) v, COUNT(*) c FROM invoices WHERE status='Overdue'`);
  const approvals = n(safe(() => q1("SELECT COUNT(*) c FROM suite_approvals WHERE status='pending'").c, 0));
  const recent = q(`SELECT p.receipt_no, p.amount, p.mode, p.paid_at, ${fullName} name, g.name||' '||s.name class, p.student_id
    FROM payments p LEFT JOIN students st ON st.id=p.student_id LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN grades g ON g.id=s.grade_id
    WHERE p.status='Success' ORDER BY p.paid_at DESC, p.id DESC LIMIT 6`);
  const top = q(`SELECT i.student_id, SUM(i.balance) bal, MIN(i.due_date) since, COUNT(*) inv, ${fullName} name, g.name||' '||s.name class
    FROM invoices i JOIN students st ON st.id=i.student_id LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN grades g ON g.id=s.grade_id
    WHERE i.status='Overdue' GROUP BY i.student_id ORDER BY bal DESC LIMIT 6`);
  return {
    stats: [
      { label: "Collected today", value: n(today.v), money: true, hint: `${n(today.c)} receipts`, nav: nav("finance", "fee", { tab: "collect" }) },
      { label: "This month", value: n(month), money: true, hint: new Date().toLocaleString("en-US", { month: "long" }) },
      { label: "Outstanding dues", value: n(due.v), money: true, hint: `${n(due.c)} invoices open`, nav: nav("finance", "fee"), tone: "warn" },
      { label: "Awaiting approval", value: approvals, hint: `${n(overdue.c)} invoices overdue`, nav: nav("finance", "approvals"), tone: approvals ? "warn" : "good" },
    ],
    panels: [
      { key: "receipts", title: "Latest receipts", subtitle: "Most recent payments received", action: { label: "Collect fee", ...nav("finance", "fee", { tab: "collect" }) },
        empty: "No payments yet.", items: recent.map((p) => ({ title: p.name || "—", sub: `${p.receipt_no} · ${p.class || ""} · ${p.mode}`, meta: fd(p.paid_at),
          amount: n(p.amount), nav: p.student_id ? nav("students", "profile", { id: p.student_id }) : null })) },
      { key: "overdue", title: "Largest overdue balances", subtitle: `${n(overdue.c)} overdue invoices in total`, action: { label: "Fee management", ...nav("finance", "fee") },
        empty: "No overdue balances.", items: top.map((t) => ({ title: t.name, sub: `${t.class || ""} · ${t.inv} invoice${t.inv > 1 ? "s" : ""} · due since ${fd(t.since)}`,
          amount: n(t.bal), tone: "bad", nav: nav("students", "profile", { id: t.student_id }) })) },
    ],
  };
}

function admissions() {
  const stage = Object.fromEntries(q("SELECT stage, COUNT(*) c FROM admissions GROUP BY stage").map((x) => [x.stage, x.c]));
  const openEnq = n(safe(() => q1("SELECT COUNT(*) c FROM bnr_enquiries WHERE status NOT IN ('Converted','Closed-Lost')").c, 0));
  const ready = q(`SELECT a.id, a.student_name, a.application_no, g.name grade, a.updated_at FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id
    WHERE a.stage='Fee' AND a.fee_status='Paid' ORDER BY a.updated_at DESC LIMIT 6`);
  const awaiting = n(q1("SELECT COUNT(*) c FROM admissions WHERE stage IN ('Offer','Fee') AND fee_status<>'Paid'").c);
  const stale = q(`SELECT a.id, a.student_name, a.application_no, a.stage, g.name grade, CAST(julianday('now')-julianday(COALESCE(a.updated_at,a.created_at)) AS INT) days
    FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id WHERE a.stage NOT IN ('Enrolment','Rejected')
    ORDER BY days DESC LIMIT 6`);
  return {
    stats: [
      { label: "Open enquiries", value: openEnq, hint: "Not yet converted", nav: nav("admissions", "pipeline", { tab: "enquiries" }) },
      { label: "In the pipeline", value: ["Application", "Document", "Interview", "Offer", "Fee"].reduce((a, k) => a + n(stage[k]), 0), hint: "Application to fee", nav: nav("admissions", "board") },
      { label: "Awaiting fee", value: awaiting, hint: "Offers not yet paid", nav: nav("admissions", "board"), tone: awaiting ? "warn" : "good" },
      { label: "Ready to enrol", value: ready.length, hint: "Fee paid", nav: nav("admissions", "enrolment"), tone: ready.length ? "info" : "good" },
    ],
    panels: [
      { key: "ready", title: "Ready to enrol", subtitle: "Admission fee paid — allot a section", action: { label: "Enrolment & Allotment", ...nav("admissions", "enrolment") },
        empty: "No paid applicants waiting.", items: ready.map((a) => ({ title: a.student_name, sub: `${a.application_no} · ${a.grade || ""}`, badge: { text: "Fee paid", tone: "good" }, nav: nav("admissions", "enrolment", { id: a.id }) })) },
      { key: "stale", title: "Waiting longest", subtitle: "Applicants with no movement — follow up", action: { label: "Admission Pipeline", ...nav("admissions", "board") },
        empty: "Every applicant moved recently.", items: stale.map((a) => ({ title: a.student_name, sub: `${a.application_no} · ${a.grade || ""} · ${a.stage}`,
          badge: { text: `${Math.max(0, n(a.days))} days`, tone: n(a.days) >= 14 ? "bad" : n(a.days) >= 7 ? "warn" : "neutral" }, nav: nav("admissions", "application", { id: a.id }) })) },
    ],
  };
}

function hr() {
  const staff = n(q1("SELECT COUNT(*) c FROM employee_profiles WHERE status='Active'").c);
  const onLeave = n(q1("SELECT COUNT(*) c FROM leave_requests WHERE status='Approved' AND date('now') BETWEEN from_date AND to_date").c);
  const pending = q(`SELECT lr.id, u.name, lt.name type, lr.from_date, lr.to_date, lr.days, lr.reason FROM leave_requests lr
    JOIN employee_profiles e ON e.id=lr.employee_id JOIN users u ON u.id=e.user_id LEFT JOIN leave_types lt ON lt.id=lr.leave_type_id
    WHERE lr.status='Pending' ORDER BY lr.from_date LIMIT 6`);
  const pendingN = n(q1("SELECT COUNT(*) c FROM leave_requests WHERE status='Pending'").c);
  const openings = tableHas("hr_requisitions") ? n(q1("SELECT COALESCE(SUM(positions),0) c FROM hr_requisitions WHERE status='Open'").c) : 0;
  const cands = tableHas("hr_candidates") ? q(`SELECT c.id, c.name, c.stage, r.title FROM hr_candidates c LEFT JOIN hr_requisitions r ON r.id=c.requisition_id
    WHERE c.stage NOT IN ('Hired','Rejected') ORDER BY CASE c.stage WHEN 'Offer' THEN 0 WHEN 'Interview' THEN 1 ELSE 2 END, c.updated_at DESC LIMIT 6`) : [];
  return {
    stats: [
      { label: "Active staff", value: staff, hint: "On the rolls", nav: nav("staff", "employee") },
      { label: "On leave today", value: onLeave, hint: "Approved leave" },
      { label: "Leave to decide", value: pendingN, hint: "Pending requests", nav: nav("staff", "leave"), tone: pendingN ? "warn" : "good" },
      { label: "Open positions", value: openings, hint: `${cands.length} candidates in progress`, nav: nav("staff", "hiring") },
    ],
    panels: [
      { key: "leave", title: "Leave requests to decide", subtitle: "Earliest start first", action: { label: "Leave desk", ...nav("staff", "leave") }, empty: "No pending leave requests.",
        items: pending.map((l) => ({ title: l.name, sub: `${l.type || "Leave"} · ${fd(l.from_date)} → ${fd(l.to_date)}`, badge: { text: `${l.days} day${l.days > 1 ? "s" : ""}`, tone: "warn" }, nav: nav("staff", "leave") })) },
      { key: "hiring", title: "Candidates in progress", subtitle: "Offers and interviews first", action: { label: "Hiring", ...nav("staff", "hiring") }, empty: "No candidates in progress.",
        items: cands.map((c) => ({ title: c.name, sub: c.title || "Open role", badge: { text: c.stage, tone: c.stage === "Offer" ? "good" : c.stage === "Interview" ? "info" : "neutral" }, nav: nav("staff", "hiring") })) },
    ],
  };
}

function transport() {
  const routes = n(q1("SELECT COUNT(*) c FROM bus_routes").c);
  const fleet = q1("SELECT COUNT(*) c, SUM(status='active') a, SUM(status='maintenance') m FROM fleet_vehicles");
  const trips = q(`SELECT t.id, t.kind, t.status, t.driver, t.vehicle, t.eta, t.on_time, r.name route FROM bus_trips t LEFT JOIN bus_routes r ON r.id=t.route_id
    ORDER BY CASE t.status WHEN 'En route' THEN 0 WHEN 'On Time' THEN 1 ELSE 2 END, t.id DESC LIMIT 6`);
  const enroute = n(q1("SELECT COUNT(*) c FROM bus_trips WHERE status='En route'").c);
  const late = n(q1("SELECT COUNT(*) c FROM bus_trips WHERE on_time=0").c);
  const vehicles = q(`SELECT v.reg_no, v.vehicle_type, v.seats, v.status, r.name route FROM fleet_vehicles v LEFT JOIN bus_routes r ON r.id=v.route_id ORDER BY v.status DESC, v.reg_no LIMIT 6`);
  return {
    stats: [
      { label: "Routes", value: routes, hint: "Active bus routes", nav: nav("operations", "transport") },
      { label: "Trips en route", value: enroute, hint: "Live right now", tone: "info" },
      { label: "Fleet ready", value: `${n(fleet.a)}/${n(fleet.c)}`, hint: `${n(fleet.m)} in maintenance`, nav: nav("operations", "fleet"), tone: n(fleet.m) ? "warn" : "good" },
      { label: "Late trips", value: late, hint: "Behind schedule", tone: late ? "bad" : "good" },
    ],
    panels: [
      { key: "trips", title: "Trips", subtitle: "Live first", action: { label: "Transport", ...nav("operations", "transport") }, empty: "No trips today.",
        items: trips.map((t) => ({ title: `${t.route || "Route"} · ${t.kind}`, sub: `${t.vehicle} · ${t.driver}`, badge: { text: t.on_time ? t.status : "Delayed", tone: !t.on_time ? "bad" : t.status === "En route" ? "info" : "good" }, nav: nav("operations", "transport") })) },
      { key: "fleet", title: "Fleet", subtitle: "Vehicles and their routes", action: { label: "Fleet", ...nav("operations", "fleet") }, empty: "No vehicles.",
        items: vehicles.map((v) => ({ title: v.reg_no, sub: `${v.vehicle_type || "Bus"} · ${v.seats || "—"} seats · ${v.route || "No route"}`, badge: { text: v.status === "active" ? "Ready" : "Maintenance", tone: v.status === "active" ? "good" : "warn" }, nav: nav("operations", "fleet") })) },
    ],
  };
}

function auditor() {
  const v = q1("SELECT COUNT(*) c, SUM(status='posted') p, SUM(status='reversed') rv, COALESCE(SUM(CASE WHEN status='posted' THEN amount END),0) amt FROM vouchers");
  const ev = n(safe(() => q1("SELECT COUNT(*) c FROM audit_events").c, 0));
  const reversals = q("SELECT voucher_no, kind, date, amount, narration FROM vouchers WHERE status='reversed' ORDER BY date DESC, id DESC LIMIT 6");
  const events = safe(() => q("SELECT actor, action, entity, entity_id, created_at FROM audit_events ORDER BY id DESC LIMIT 6"), []);
  return {
    stats: [
      { label: "Vouchers posted", value: n(v.p), hint: `${n(v.c)} in the books`, nav: nav("finance", "accounting") },
      { label: "Value posted", value: n(v.amt), money: true, hint: "All posted vouchers" },
      { label: "Reversals", value: n(v.rv), hint: "Review each reason", tone: n(v.rv) ? "warn" : "good" },
      { label: "Audit events", value: ev, hint: "Tamper-checked chain", nav: nav("finance", "audit") },
    ],
    panels: [
      { key: "reversals", title: "Recent reversals", subtitle: "Every reversal should carry a reason", action: { label: "Accounting", ...nav("finance", "accounting") }, empty: "No reversals.",
        items: reversals.map((x) => ({ title: x.voucher_no, sub: `${x.kind} · ${x.narration || "—"}`, meta: fd(x.date), amount: n(x.amount), nav: nav("finance", "accounting") })) },
      { key: "trail", title: "Latest audit trail", subtitle: "Who changed what", action: { label: "Audit trail", ...nav("finance", "audit") }, empty: "No audit events.",
        items: events.map((x) => ({ title: String(x.action || "").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), sub: `${x.actor || "System"} · ${x.entity || ""}${x.entity_id ? " #" + x.entity_id : ""}`, meta: fd(x.created_at), nav: nav("finance", "audit") })) },
    ],
  };
}

function family(u) {
  const ids = familyStudentIds(u);
  const kids = ids.length ? q(`SELECT st.id, ${fullName} name, st.section_id, g.name||' '||s.name class FROM students st LEFT JOIN sections s ON s.id=st.section_id
      LEFT JOIN grades g ON g.id=s.grade_id WHERE st.id IN (${ids.map(() => "?").join(",")})`, ...ids) : [];
  const secs = kids.map((k) => k.section_id).filter(Boolean);
  const ph = secs.map(() => "?").join(",") || "NULL";
  const hw = secs.length ? q(`SELECT h.id, h.title, h.due_date, sub.name subject, g.name||' '||s.name class FROM homework h JOIN sections s ON s.id=h.section_id JOIN grades g ON g.id=s.grade_id
      LEFT JOIN subjects sub ON sub.id=h.subject_id WHERE h.section_id IN (${ph}) AND h.status='Published' ORDER BY h.due_date DESC LIMIT 6`, ...secs) : [];
  const dueSoon = secs.length ? n(q1(`SELECT COUNT(*) c FROM homework WHERE section_id IN (${ph}) AND status='Published' AND due_date BETWEEN date('now') AND date('now','+7 days')`, ...secs).c) : 0;
  const att = ids.length ? safe(() => q1(`SELECT ROUND(100.0*SUM(ar.status IN ('Present','Late'))/COUNT(*),1) v FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id
      WHERE ar.student_id IN (${ids.map(() => "?").join(",")})`, ...ids)?.v, null) : null;
  const notices = safe(() => q("SELECT title, published_at, priority FROM announcements WHERE COALESCE(UPPER(status),'ACTIVE') IN ('ACTIVE','PUBLISHED') ORDER BY pinned DESC, published_at DESC LIMIT 6"), []);
  return {
    context: kids.length ? kids.map((k) => `${k.name} · ${k.class}`).join("  ·  ") : null,
    stats: [
      { label: kids.length > 1 ? "Children" : "Class", value: kids.length > 1 ? kids.length : kids[0]?.class || "—", hint: kids[0]?.name || "No learner linked" },
      { label: "Homework set", value: hw.length, hint: "Latest assignments", nav: nav("lms", "assignments") },
      { label: "Due this week", value: dueSoon, hint: "Next 7 days", tone: dueSoon ? "warn" : "good" },
      { label: "Attendance", value: att == null ? "—" : `${att}%`, hint: "This academic year", tone: att != null && att < 85 ? "bad" : "good" },
    ],
    panels: [
      { key: "homework", title: "Homework", subtitle: "Newest first", action: { label: "All homework", ...nav("lms", "assignments") }, empty: "No homework set yet.",
        items: hw.map((h) => ({ title: h.title, sub: `${h.subject || ""} · ${h.class}`, meta: h.due_date ? `Due ${fd(h.due_date)}` : null, nav: nav("lms", "assignments", { id: h.id }) })) },
      { key: "notices", title: "Notices from school", subtitle: "Pinned first", action: { label: "Notice board", ...nav("communication", "center") }, empty: "No notices.",
        items: notices.map((x) => ({ title: x.title, meta: fd(x.published_at), badge: x.priority && /high|urgent/i.test(x.priority) ? { text: "Important", tone: "bad" } : null, nav: nav("communication", "center") })) },
    ],
  };
}

r.get("/api/home", requireAuth(), (req, res) => {
  const u = req.user;
  if (ADMIN.includes(u.role)) return res.json({ ok: true, kind: "admin" });
  const kind = KIND[u.role] || "visitor";
  try {
    const body = kind === "teacher" ? teacher(u) : kind === "finance" ? finance() : kind === "admissions" ? admissions() : kind === "hr" ? hr()
      : kind === "transport" ? transport() : kind === "auditor" ? auditor() : kind === "family" ? family(u) : { stats: [], panels: [] };
    res.json({ ok: true, kind, school: "Silver Oak High School", upcoming: upcoming(), ...body });
  } catch (e) {
    console.error("[home]", e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

export default r;
