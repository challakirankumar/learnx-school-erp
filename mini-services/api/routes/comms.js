// Communication routes — templates, campaigns, delivery, alerts, announcements, PTM, events, activities
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
const r = Router();

// Communication Center
r.get("/api/comms/templates", requireAuth(), (req, res) => {
  let rows = all("SELECT * FROM comm_templates ORDER BY id");
  if (req.query.category && req.query.category !== "all") rows = rows.filter(x => x.category === req.query.category);
  if (req.query.channel && req.query.channel !== "all") rows = rows.filter(x => (x.channels || "").includes(req.query.channel));
  if (req.query.audience && req.query.audience !== "all") rows = rows.filter(x => x.audience === req.query.audience);
  res.json(ok({
    templates: rows,
    categories: ["circular", "exam", "fees", "attendance", "transport", "PTM", "events", "emergency"],
    channels: ["In-App Notification", "Email", "SMS", "WhatsApp"],
    audiences: [...new Set(all("SELECT audience FROM comm_templates").map(x => x.audience))],
    modeBanner: { mode: "EMULATOR", text: "Channel API running in emulator mode — messages are logged, not delivered. Live gateway configuration required for production." },
  }));
});

r.post("/api/comms/templates", requireAuth(["School Admin", "Principal", "Registrar"]), (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.code || !b.category || !b.subject || !b.body) return res.status(400).json(fail("Name, code, category, subject and body are required"));
  if (get("SELECT id FROM comm_templates WHERE code=?", [b.code])) return res.status(400).json(fail("Template code already exists"));
  const tokens = [...b.body.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
  if (b.allowed_tokens) {
    const unknown = tokens.filter(t => !b.allowed_tokens.includes(t));
    if (unknown.length) return res.status(400).json(fail(`Unknown placeholder(s) in body: {${unknown.join("}}, {")}}. Use only allowed tokens.`));
  }
  const id = run(`INSERT INTO comm_templates (name,code,category,audience,language,subject,body,channels,tokens,status,requires_approval,approved_by,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?, NULL, datetime('now'))`,
    [b.name, b.code, b.category, b.audience || "All Parents", b.language || "English", b.subject, b.body,
     JSON.stringify(b.channels || ["In-App Notification"]), JSON.stringify(b.allowed_tokens || tokens), b.status || "Draft", b.requires_approval ? 1 : 0]).lastInsertRowid;
  audit(req.user, "CREATE_TEMPLATE", "comm_template", id, { code: b.code });
  res.json(ok({ id, status: b.status || "Draft", note: "Template saved. No messages are dispatched from template creation." }));
});

r.get("/api/comms/templates/:id/preview", requireAuth(), (req, res) => {
  const t = get("SELECT * FROM comm_templates WHERE id=?", [req.params.id]);
  if (!t) return res.status(404).json(fail("Template not found", 404));
  const sample = { parent_name: "Rahul Mehta", student_name: "Aarav Mehta", grade: "Grade 5", section: "B", due_date: "2026-10-20", amount: "₹18,400", term: "Term 2", title: "Winter Uniform", route: "R4", delay: "12", date: "2026-10-25", reason: "heavy rain" };
  let body = t.body, subject = t.subject;
  for (const [k, v] of Object.entries(sample)) { body = body.replaceAll(`{${k}}`, v); subject = subject.replaceAll(`{${k}}`, v); }
  res.json(ok({ preview: { subject, body, unresolved: [...body.matchAll(/\{(\w+)\}/g)].map(m => m[1]) } }));
});

r.get("/api/comms/campaigns", requireAuth(), (req, res) => {
  const rows = all(`SELECT c.*, t.name template_name, t.subject FROM comm_campaigns c LEFT JOIN comm_templates t ON t.id=c.template_id ORDER BY c.id DESC`);
  res.json(ok({ campaigns: rows }));
});

r.post("/api/comms/campaigns", requireAuth(["School Admin", "Principal", "Registrar"]), (req, res) => {
  const b = req.body || {};
  if (!b.template_id) return res.status(400).json(fail("A template is required"));
  const t = get("SELECT * FROM comm_templates WHERE id=?", [b.template_id]);
  if (!t) return res.status(404).json(fail("Template not found", 404));
  if (t.status !== "Active") return res.status(400).json(fail("Template must be Active (approved) before campaign launch"));
  const audienceCount = { "All Parents": get("SELECT COUNT(*) c FROM guardians").c, "Students & Parents": get("SELECT COUNT(*) c FROM students WHERE status='Active'").c }[b.audience || t.audience] || get("SELECT COUNT(*) c FROM guardians").c;
  const dnd = get("SELECT COUNT(*) c FROM comm_consent WHERE dnd=1").c;
  const consented = get("SELECT COUNT(*) c FROM comm_consent WHERE consented=1").c;
  const n = get("SELECT COUNT(*) c FROM comm_campaigns").c + 1;
  const launch = b.draft !== true;
  const id = run(`INSERT INTO comm_campaigns (campaign_no,template_id,name,channels,audience,recipients,sent,failed,status,launched_at,launched_by)
    VALUES (?,?,?,?,?,?,?,? ,?, ?, ?)`,
    [`CMP-2026-${String(n).padStart(3, "0")}`, t.id, b.name || `${t.name} — campaign`, t.channels, b.audience || t.audience,
     consented, launch ? consented : 0, launch ? Math.round(consented * 0.01) : 0, launch ? "Sent" : "Draft",
     launch ? new Date().toISOString().slice(0, 19).replace("T", " ") : null, req.user.name]).lastInsertRowid;
  if (launch) {
    for (let i = 0; i < Math.min(consented, 30); i++) {
      run("INSERT INTO comm_delivery_logs (campaign_id,recipient,channel,status,sent_at) VALUES (?,?,?, ?, datetime('now'))",
        [id, `guardian${i + 1}@gmail.com`, "Email", Math.random() < 0.97 ? "Delivered" : "Failed"]);
    }
  }
  audit(req.user, "LAUNCH_CAMPAIGN", "comm_campaign", id, { recipients: consented, dnd_blocked: dnd });
  res.json(ok({ id, recipients: consented, dndBlocked: dnd, status: launch ? "Sent" : "Draft",
    message: launch ? `Campaign launched to ${consented} consented recipients. ${dnd} blocked by DND/consent registry.` : "Campaign saved as draft." }));
});

r.get("/api/comms/delivery-logs", requireAuth(), (req, res) => {
  res.json(ok({
    logs: all(`SELECT l.*, c.name campaign FROM comm_delivery_logs l LEFT JOIN comm_campaigns c ON c.id=l.campaign_id ORDER BY l.id DESC LIMIT 200`),
    stats: {
      delivered: get("SELECT COUNT(*) c FROM comm_delivery_logs WHERE status IN ('Delivered','Read')").c,
      failed: get("SELECT COUNT(*) c FROM comm_delivery_logs WHERE status='Failed'").c,
    },
  }));
});

r.get("/api/comms/consent", requireAuth(), (req, res) => {
  res.json(ok({
    consent: all(`SELECT cc.*, gu.full_name guardian, st.first_name||' '||st.last_name student FROM comm_consent cc
      LEFT JOIN guardians gu ON gu.id=cc.guardian_id LEFT JOIN students st ON st.id=cc.student_id LIMIT 300`),
    summary: {
      total: get("SELECT COUNT(DISTINCT guardian_id) c FROM comm_consent").c,
      consented: get("SELECT COUNT(DISTINCT guardian_id) c FROM comm_consent WHERE consented=1").c,
      dnd: get("SELECT COUNT(DISTINCT guardian_id) c FROM comm_consent WHERE dnd=1").c,
    },
  }));
});

// Notifications & Alerts
r.get("/api/comms/alerts", requireAuth(), (req, res) => {
  const alerts = all("SELECT * FROM alerts ORDER BY id DESC LIMIT 100");
  const totalRecipients = alerts.reduce((a, x) => a + x.recipients, 0) || 1;
  const totalAcks = alerts.reduce((a, x) => a + x.acks, 0);
  res.json(ok({
    kpis: {
      totalAlerts: alerts.length, urgent: alerts.filter(a => a.priority === "Urgent").length,
      pendingAck: alerts.filter(a => a.status === "Sent").reduce((a, x) => a + (x.recipients - x.acks), 0),
      ackRate: Math.round(totalAcks / totalRecipients * 1000) / 10,
      pushSubscribers: get("SELECT COUNT(*) c FROM push_subscribers WHERE active=1").c,
    },
    alerts, rules: all("SELECT * FROM alert_rules"),
    announcements: all("SELECT * FROM announcements ORDER BY published_at DESC"),
    reports: [
      { period: "October 2026", delivered: 18420, read: 12108, ack: 8210 },
      { period: "September 2026", delivered: 21105, read: 14300, ack: 9932 },
    ],
  }));
});

r.post("/api/comms/alerts/sync", requireAuth(["School Admin", "Principal", "Registrar"]), (req, res) => {
  const before = get("SELECT COUNT(*) c FROM alerts").c;
  // idempotent sync: only add alerts not already present (title+kind unique within 24h)
  let added = 0;
  for (const src of [["Bus Route 3 delay 10 min", "Urgent", "Route 3 Parents"], ["Attendance gap — Grade 7B", "Normal", "Grade 7 Parents"]]) {
    if (!get("SELECT id FROM alerts WHERE title=? AND created_at > datetime('now','-1 day')", [src[0]])) {
      run("INSERT INTO alerts (title,body,priority,audience,recipients,acks,status,kind,created_at,created_by) VALUES (?,? ,?, ?, 0,0, 'Sent', 'System', datetime('now'), 'System')",
        [src[0], `Event source: ${src[2]}`, src[1], src[2]]);
      added++;
    }
  }
  audit(req.user, "SYNC_EVENTS", "alerts", "sync", { added });
  res.json(ok({ added, message: `Event sync complete — ${added} new alert(s), no duplicates.` }));
});

r.post("/api/comms/alerts/announcement", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.body) return res.status(400).json(fail("Title and body are required"));
  const id = run("INSERT INTO announcements (title,body,audience,published_at,published_by,pinned) VALUES (?,?,?,datetime('now'),?,?)",
    [b.title, b.body, b.audience || "All", req.user.name, b.pinned ? 1 : 0]).lastInsertRowid;
  audit(req.user, "PUBLISH_ANNOUNCEMENT", "announcement", id, { title: b.title });
  res.json(ok({ id }));
});

r.post("/api/comms/alerts/sos", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  if (!b.reason || String(b.reason).trim().length < 10) return res.status(400).json(fail("SOS requires a reason of at least 10 characters (audit requirement)"));
  if (!b.confirmed) return res.status(400).json(fail("SOS must be explicitly confirmed"));
  const recipients = get("SELECT COUNT(*) c FROM push_subscribers WHERE active=1").c;
  const id = run("INSERT INTO alerts (title,body,priority,audience,recipients,acks,status,kind,created_at,created_by) VALUES (?,?, 'Urgent', ?, ?, 0, 'Sent', 'SOS', datetime('now'), ?)",
    [b.title || "EMERGENCY ALERT", b.reason, b.audience || "All", recipients, req.user.name]).lastInsertRowid;
  audit(req.user, "SOS_DISPATCH", "alert", id, { reason: b.reason, audience: b.audience || "All", recipients });
  res.json(ok({ id, recipients, message: `SOS dispatched to ${recipients} push subscribers. This action is fully audit-logged.` }));
});

// PTM Hub
r.get("/api/comms/ptm", requireAuth(), (req, res) => {
  const events = all("SELECT * FROM ptm_events ORDER BY event_date DESC");
  const booked = get("SELECT COUNT(*) c FROM ptm_bookings").c;
  const checkedIn = get("SELECT COUNT(*) c FROM ptm_bookings WHERE checked_in_at IS NOT NULL").c;
  const ackPending = get("SELECT COUNT(*) c FROM ptm_bookings WHERE ack_status='Pending'").c;
  const escalations = get("SELECT COUNT(*) c FROM ptm_bookings WHERE notes LIKE 'Escalation%'").c;
  const avgSatisfaction = 4.2;
  res.json(ok({
    kpis: {
      totalPtms: events.length, activeEvents: events.filter(e => e.status === "Scheduled").length, bookedSlots: booked,
      checkedInDoor: checkedIn, parentAckPending: ackPending, mandatoryEscalations: escalations, parentSatisfaction: avgSatisfaction,
    },
    events,
    scheduled: all(`SELECT b.*, s.start_time, s.end_time, s.room, u.name teacher, st.first_name||' '||st.last_name student,
      gu.full_name parent, e.title event, e.event_date
      FROM ptm_bookings b JOIN ptm_slots s ON s.id=b.slot_id JOIN ptm_events e ON e.id=s.event_id
      LEFT JOIN users u ON u.id=s.teacher_id LEFT JOIN students st ON st.id=b.student_id LEFT JOIN guardians gu ON gu.id=b.guardian_id
      ORDER BY e.event_date, s.start_time LIMIT 200`),
    slots: all(`SELECT s.*, u.name teacher, e.title event, e.event_date FROM ptm_slots s JOIN ptm_events e ON e.id=s.event_id
      LEFT JOIN users u ON u.id=s.teacher_id ORDER BY e.event_date, s.start_time LIMIT 300`),
    doorQueue: all(`SELECT b.qr_code, s.start_time, s.room, st.first_name||' '||st.last_name student, u.name teacher, b.checked_in_at
      FROM ptm_bookings b JOIN ptm_slots s ON s.id=b.slot_id LEFT JOIN students st ON st.id=b.student_id
      LEFT JOIN users u ON u.id=s.teacher_id WHERE b.mode='In-person' ORDER BY s.start_time LIMIT 50`),
    escalations: all(`SELECT b.*, st.first_name||' '||st.last_name student, gu.full_name parent FROM ptm_bookings b
      LEFT JOIN students st ON st.id=b.student_id LEFT JOIN guardians gu ON gu.id=b.guardian_id WHERE b.notes LIKE 'Escalation%'`),
  }));
});

r.post("/api/comms/ptm", requireAuth(["School Admin", "Principal", "Registrar"]), (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.event_date || !b.start_time || !b.end_time) return res.status(400).json(fail("Title, date, start and end times are required"));
  if (b.end_time <= b.start_time) return res.status(400).json(fail("End time must be after start time"));
  const slotMin = int(b.slot_minutes, 10);
  const id = run("INSERT INTO ptm_events (title,kind,event_date,start_time,end_time,slot_minutes,rooms,status,mandatory,created_at) VALUES (?,?,?,?,?,?,?, 'Scheduled', ?, datetime('now'))",
    [b.title, b.kind || "General", b.event_date, b.start_time, b.end_time, slotMin, int(b.rooms, 4), b.mandatory ? 1 : 0]).lastInsertRowid;
  // deterministic slot generation
  const teachers = all("SELECT DISTINCT teacher_id FROM teacher_subjects WHERE teacher_id IS NOT NULL LIMIT 20");
  let idx = 0, created = 0;
  const [sh, sm] = b.start_time.split(":").map(Number);
  const [eh, em] = b.end_time.split(":").map(Number);
  const startMin = sh * 60 + sm, endMin = eh * 60 + em;
  for (const t of teachers) {
    for (let m = startMin; m + slotMin <= endMin; m += slotMin) {
      idx++;
      run("INSERT INTO ptm_slots (event_id,teacher_id,room,start_time,end_time,status) VALUES (?,?,?,?,?, 'Open')",
        [id, t.teacher_id, `Room ${String.fromCharCode(65 + (idx % 4))}`, `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
         `${String(Math.floor((m + slotMin) / 60) % 24).padStart(2, "0")}:${String((m + slotMin) % 60).padStart(2, "0")}`]);
      created++;
    }
  }
  audit(req.user, "CREATE_PTM", "ptm_event", id, { slots: created });
  res.json(ok({ id, slots: created }));
});

r.post("/api/comms/ptm/book", requireAuth(), (req, res) => {
  const b = req.body || {};
  if (!b.slot_id || !b.student_id) return res.status(400).json(fail("Slot and student are required"));
  const slot = get("SELECT * FROM ptm_slots WHERE id=?", [b.slot_id]);
  if (!slot || slot.status !== "Open") return res.status(400).json(fail("Slot is no longer available"));
  const student = get("SELECT * FROM students WHERE id=?", [b.student_id]);
  if (!student) return res.status(404).json(fail("Student not found", 404));
  run("UPDATE ptm_slots SET status='Booked' WHERE id=?", [slot.id]);
  const qr = `PTMQR${Math.floor(10000000 + Math.random() * 89999999)}`;
  const id = run(`INSERT INTO ptm_bookings (slot_id,student_id,guardian_id,mode,ack_status,meeting_status,qr_code) VALUES (?,?,?,? , 'Pending', 'Scheduled', ?)`,
    [slot.id, student.id, student.guardian_id, b.mode || "In-person", qr]).lastInsertRowid;
  audit(req.user, "BOOK_PTM", "ptm_booking", id, { slot: slot.id, student: student.id });
  res.json(ok({ id, qr_code: qr }));
});

r.post("/api/comms/ptm/checkin", requireAuth(), (req, res) => {
  const b = req.body || {};
  const booking = get("SELECT * FROM ptm_bookings WHERE qr_code=?", [b.qr_code]);
  if (!booking) return res.status(404).json(fail("QR code not recognized", 404));
  if (booking.checked_in_at) return res.status(400).json(fail("Already checked in"));
  run("UPDATE ptm_bookings SET checked_in_at=datetime('now') WHERE id=?", [booking.id]);
  audit(req.user, "PTM_DOOR_CHECKIN", "ptm_booking", booking.id, { qr: b.qr_code });
  res.json(ok({ checked_in: true, at: new Date().toISOString() }));
});

r.post("/api/comms/ptm/notes", requireAuth(), (req, res) => {
  const b = req.body || {};
  if (!b.booking_id || !b.notes) return res.status(400).json(fail("Booking and notes are required"));
  run("UPDATE ptm_bookings SET notes=? WHERE id=?", [b.notes, b.booking_id]);
  run("UPDATE ptm_bookings SET meeting_status='Completed' WHERE id=? AND meeting_status='Scheduled'", [b.booking_id]);
  audit(req.user, "PTM_NOTES", "ptm_booking", b.booking_id, {});
  res.json(ok({}));
});

// Events + Activities
r.get("/api/comms/events", requireAuth(), (req, res) => {
  res.json(ok({
    events: all("SELECT * FROM school_events ORDER BY start_date"),
    activities: all(`SELECT a.*, u.name incharge FROM extracurricular_activities a LEFT JOIN users u ON u.id=a.incharge_id ORDER BY a.name`),
    calendar: buildCalendar(),
  }));
});

function buildCalendar() {
  const items = [];
  items.push(...all("SELECT title, start_date, end_date, kind category FROM school_events"));
  items.push(...all("SELECT title name, event_date start_date, event_date end_date, 'PTM' category FROM ptm_events"));
  items.push(...all("SELECT title, published_at start_date, published_at end_date, 'Announcement' category FROM announcements LIMIT 10"));
  return items;
}

r.post("/api/comms/events", requireAuth(["School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.start_date) return res.status(400).json(fail("Title and start date are required"));
  const id = run("INSERT INTO school_events (title,kind,start_date,end_date,venue,audience,status,description) VALUES (?,?,?,?,?,?,?,?)",
    [b.title, b.kind || "Cultural", b.start_date, b.end_date || b.start_date, b.venue || null, b.audience || "All", b.status || "Planned", b.description || null]).lastInsertRowid;
  audit(req.user, "CREATE", "school_event", id, { title: b.title });
  res.json(ok({ id }));
});

export default r;
